// SPDX-License-Identifier: Apache-2.0
/**
 * Zero-dependency deterministic PKZIP inspector & extractor for client browsers, WebViews,
 * and Node 20+ tests. Reads the ZIP Central Directory (`0x02014b50`) via EOCD (`0x06054b50`)
 * so archives created with streaming Data Descriptors (macOS Finder, Python zipfile, etc.)
 * unpack reliably, supporting method `0` (STORE) and method `8` (DEFLATE via native
 * `DecompressionStream('deflate-raw')`).
 */

export interface ZipReadOptions {
  maxEntries?: number;
  maxSingleFileBytes?: number;
  maxTotalUncompressedBytes?: number;
}

export interface ExtractedZipEntry {
  /** Normalized relative archive path using forward slashes */
  path: string;
  /** Leaf filename */
  name: string;
  data: Uint8Array;
  mimeType: string;
}

export interface ZipReadResult {
  entries: ExtractedZipEntry[];
  skippedEntries: string[];
}

export interface ZipFileExtractionResult {
  files: File[];
  skippedEntries: string[];
}

const DEFAULT_MAX_ENTRIES = 2000;
const DEFAULT_MAX_SINGLE_FILE_BYTES = 150 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;

const utf8Decoder = new TextDecoder('utf-8', { fatal: false });

export function isZipArchiveFile(file: { name: string; type?: string }): boolean {
  const lowerName = (file.name ?? '').trim().toLowerCase();
  const mime = (file.type ?? '').trim().toLowerCase();
  if (lowerName.endsWith('.zip')) return true;
  return (
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed' ||
    mime === 'multipart/x-zip'
  );
}

export function inferMimeTypeFromExtension(filename: string): string {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (
    lower.endsWith('.fountain') ||
    lower.endsWith('.spmd') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md')
  ) {
    return 'text/plain';
  }
  if (lower.endsWith('.json')) return 'application/json';
  return 'application/octet-stream';
}

export function isJunkOrHiddenArchivePath(rawPath: string): boolean {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) return true;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return true;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    const lower = seg.toLowerCase();
    if (seg === '.' || seg === '..') return true;
    if (lower === '__macosx' || lower === '.git' || lower === 'node_modules') {
      return true;
    }
    if (lower === '.ds_store' || lower === 'thumbs.db' || lower === 'desktop.ini') {
      return true;
    }
    if (seg.startsWith('._')) {
      return true;
    }
    if (seg.startsWith('.') && i < segments.length - 1) {
      return true;
    }
  }
  const leaf = segments[segments.length - 1]!;
  if (leaf.startsWith('.')) return true;
  return false;
}

export function sanitizeArchiveEntryPath(rawPath: string): string | null {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.endsWith('/')) {
    return null;
  }
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  if (segments.some((seg) => seg === '..' || seg === '.' || seg.includes('\0'))) {
    return null;
  }
  return segments.join('/');
}

function findEocdOffset(bytes: Uint8Array): number {
  if (bytes.length < 22) return -1;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let pos = bytes.length - 22; pos >= minOffset; pos -= 1) {
    if (view.getUint32(pos, true) === EOCD_SIGNATURE) {
      const commentLen = view.getUint16(pos + 20, true);
      if (pos + 22 + commentLen <= bytes.length) {
        return pos;
      }
    }
  }
  return -1;
}

async function decompressDeflateRaw(
  compressed: Uint8Array,
  maxBytes: number,
  entryPath: string,
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error(
      `Browser/host cannot deflate compressed entry "${entryPath}" because native DecompressionStream is unavailable.`,
    );
  }
  const safeCopy = new Uint8Array(compressed.byteLength);
  safeCopy.set(compressed);
  const stream = new Blob([safeCopy])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        const limitMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
        throw new Error(
          `ZIP entry "${entryPath}" expanded beyond ${limitMb} MB safety limit.`,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Parses and extracts files from a raw PKZIP byte buffer without any third-party packages.
 */
export async function readZipEntries(
  bytes: Uint8Array,
  options?: ZipReadOptions,
): Promise<ZipReadResult> {
  const maxEntries = options?.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxSingleFileBytes = options?.maxSingleFileBytes ?? DEFAULT_MAX_SINGLE_FILE_BYTES;
  const maxTotalBytes =
    options?.maxTotalUncompressedBytes ?? DEFAULT_MAX_TOTAL_UNCOMPRESSED_BYTES;

  const eocdOffset = findEocdOffset(bytes);
  if (eocdOffset < 0) {
    throw new Error('Selected .zip file is missing a valid ZIP directory header.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const diskNum = view.getUint16(eocdOffset + 4, true);
  const cdDiskNum = view.getUint16(eocdOffset + 6, true);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  if (diskNum !== 0 || cdDiskNum !== 0) {
    throw new Error('Multi-disk split .zip archives are not supported.');
  }
  if (
    totalEntries === 0xffff ||
    centralDirSize === 0xffffffff ||
    centralDirOffset === 0xffffffff
  ) {
    throw new Error('ZIP64 archives larger than 4 GB are not supported.');
  }
  if (totalEntries > maxEntries) {
    throw new Error(
      `ZIP archive contains ${totalEntries} entries (max ${maxEntries} supported per import).`,
    );
  }
  if (centralDirOffset + centralDirSize > bytes.length) {
    throw new Error('ZIP Central Directory extends past end of file.');
  }

  const entries: ExtractedZipEntry[] = [];
  const skippedEntries: string[] = [];
  let cursor = centralDirOffset;
  let runningUncompressedBytes = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > bytes.length) {
      throw new Error('Truncated ZIP Central Directory entry.');
    }
    const sig = view.getUint32(cursor, true);
    if (sig !== CENTRAL_DIR_SIGNATURE) {
      throw new Error('Corrupted ZIP Central Directory signature.');
    }

    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const externalAttrs = view.getUint32(cursor + 38, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const headerEnd = cursor + 46 + nameLen + extraLen + commentLen;
    if (headerEnd > bytes.length) {
      throw new Error('Truncated ZIP Central Directory filename record.');
    }

    const rawName = utf8Decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor = headerEnd;

    const isDirectoryEntry = rawName.endsWith('/') || rawName.endsWith('\\') || (externalAttrs & 0x10) !== 0;
    if (isDirectoryEntry) {
      continue;
    }

    const safePath = sanitizeArchiveEntryPath(rawName);
    if (!safePath || isJunkOrHiddenArchivePath(safePath)) {
      skippedEntries.push(rawName);
      continue;
    }

    if ((flags & 0x0001) !== 0) {
      skippedEntries.push(`${safePath} (encrypted)`);
      continue;
    }

    if (method !== 0 && method !== 8) {
      skippedEntries.push(`${safePath} (unsupported ZIP compression method ${method})`);
      continue;
    }

    if (uncompressedSize > maxSingleFileBytes) {
      skippedEntries.push(`${safePath} (exceeds single file limit)`);
      continue;
    }
    if (runningUncompressedBytes + uncompressedSize > maxTotalBytes) {
      throw new Error(
        `ZIP archive payload exceeds ${Math.round(maxTotalBytes / (1024 * 1024))} MB safety cap.`,
      );
    }

    if (localHeaderOffset + 30 > bytes.length) {
      throw new Error(`ZIP local header out of bounds for "${safePath}".`);
    }
    if (view.getUint32(localHeaderOffset, true) !== LOCAL_FILE_SIGNATURE) {
      throw new Error(`Invalid ZIP local header signature for "${safePath}".`);
    }

    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > bytes.length) {
      throw new Error(`ZIP payload truncated for "${safePath}".`);
    }

    const compressedSlice = bytes.subarray(dataStart, dataEnd);
    const data =
      method === 0
        ? compressedSlice.slice()
        : await decompressDeflateRaw(compressedSlice, maxSingleFileBytes, safePath);

    runningUncompressedBytes += data.byteLength;
    if (runningUncompressedBytes > maxTotalBytes) {
      throw new Error(
        `ZIP archive payload exceeds ${Math.round(maxTotalBytes / (1024 * 1024))} MB safety cap.`,
      );
    }

    const leafName = safePath.split('/').pop() ?? safePath;
    entries.push({
      path: safePath,
      name: leafName,
      data,
      mimeType: inferMimeTypeFromExtension(leafName),
    });
  }

  return { entries, skippedEntries };
}

/**
 * Reads a browser `File` representing a `.zip` archive and returns standard `File` instances
 * with preserved `webkitRelativePath` properties (without modifying global state or disk).
 */
export async function inspectAndExtractZipFile(
  zipFile: File,
  options?: ZipReadOptions,
): Promise<ZipFileExtractionResult> {
  const ab = await zipFile.arrayBuffer();
  const { entries, skippedEntries } = await readZipEntries(new Uint8Array(ab), options);
  const files: File[] = entries.map((entry) => {
    const fileBytes = new Uint8Array(entry.data.byteLength);
    fileBytes.set(entry.data);
    const extracted = new File([fileBytes], entry.name, {
      type: entry.mimeType,
      lastModified: zipFile.lastModified || Date.now(),
    });
    try {
      Object.defineProperty(extracted, 'webkitRelativePath', {
        value: entry.path,
        configurable: true,
      });
    } catch {
      // Ignore if environment freezes webkitRelativePath
    }
    return extracted;
  });

  return { files, skippedEntries };
}
