// SPDX-License-Identifier: Apache-2.0
/**
 * Canonical cross-OS export, escaping, clipboard, and prototype-safe JSON utilities.
 * Consolidates XML/Python/filename sanitization and safe browser/host download handling.
 */

const WINDOWS_RESERVED_BASENAMES = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\..*)?$/i;

const DANGEROUS_JSON_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

const SENSITIVE_EXPORT_KEY_PATTERN =
  /^(?:gemini[_-]?api[_-]?key|api[_-]?key|secret[_-]?key|access[_-]?token|refresh[_-]?token|private[_-]?key)$/i;

/**
 * Sanitizes filenames cleanly across Windows, macOS, and Linux:
 * - Strips control chars (`0x00..0x1f`, `0x7f`) and illegal path characters (`<>:"/\|?*`)
 * - Removes leading dots and trailing dots/spaces (Windows path hazard)
 * - Escapes Windows reserved DOS device names (`CON`, `PRN`, `AUX`, `NUL`, `COM1..9`, `LPT1..9`)
 */
export function sanitizeFileName(name: string, fallback = 'studio-export.txt'): string {
  const safeFallback =
    fallback && fallback.trim().length > 0 ? fallback.trim() : 'studio-export.txt';
  // eslint-disable-next-line no-control-regex
  let cleaned = String(name ?? '').replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_');
  cleaned = cleaned.replace(/^\.+/, '').replace(/[\s.]+$/g, '').trim();
  if (!cleaned) {
    return safeFallback;
  }
  if (WINDOWS_RESERVED_BASENAMES.test(cleaned)) {
    cleaned = `_${cleaned}`;
  }
  if (cleaned.length > 140) {
    const dotIdx = cleaned.lastIndexOf('.');
    if (dotIdx > 0 && cleaned.length - dotIdx <= 16) {
      const ext = cleaned.slice(dotIdx);
      cleaned = `${cleaned.slice(0, 140 - ext.length)}${ext}`;
    } else {
      cleaned = cleaned.slice(0, 140);
    }
  }
  return cleaned;
}

/**
 * Copies plain text to the system clipboard with an off-screen textarea fallback
 * for restricted iframes or older WebView contexts.
 */
export async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    document.body.removeChild(textarea);
    return Boolean(ok);
  } catch {
    return false;
  }
}

export interface DownloadBlobSafeOptions {
  filename: string;
  content: string | Uint8Array;
  mimeType: string;
  onParentHostNotify?: (meta: { filename: string; mimeType: string; byteLength: number }) => void;
}

/**
 * Triggers a cross-OS sanitized Blob file download and revokes its `blob:` URL asynchronously.
 */
export function downloadBlobSafe(options: DownloadBlobSafeOptions): string {
  const safeName = sanitizeFileName(options.filename);
  const blob =
    typeof options.content === 'string'
      ? new Blob([options.content], { type: options.mimeType })
      : new Blob([Uint8Array.from(options.content)], { type: options.mimeType });

  if (options.onParentHostNotify) {
    try {
      options.onParentHostNotify({
        filename: safeName,
        mimeType: options.mimeType,
        byteLength: blob.size,
      });
    } catch {
      // Never block user export if parent postMessage hook is unavailable
    }
  }

  if (typeof document !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safeName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return safeName;
}

/**
 * Convenience binary download helper supporting `(filename, bytes, mimeType)` or `(bytes, filename, mimeType)`.
 */
export function downloadBinaryBytes(
  filenameOrBytes: string | Uint8Array,
  bytesOrFilename: Uint8Array | string,
  mimeType = 'application/octet-stream',
): string {
  const filename =
    typeof filenameOrBytes === 'string'
      ? filenameOrBytes
      : typeof bytesOrFilename === 'string'
        ? bytesOrFilename
        : 'studio-export.bin';
  const content =
    filenameOrBytes instanceof Uint8Array
      ? filenameOrBytes
      : bytesOrFilename instanceof Uint8Array
        ? bytesOrFilename
        : new Uint8Array(0);
  return downloadBlobSafe({ filename, content, mimeType });
}

/**
 * XML 1.0 character escaping that strips illegal control characters before entity-encoding.
 */
export function escapeXml(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const xmlSafeChars = String(raw ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return xmlSafeChars
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Produces an injection-safe double-quoted Python 3 string literal via JSON.stringify,
 * eliminating triple-quote breakout, backslash escape, or newline injection hazards.
 */
export function pyLiteral(val: unknown): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = String(val ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return JSON.stringify(cleaned);
}

/**
 * Sanitizes text inserted inside a Python triple-quoted module docstring header so
 * embedded triple quotes (`"""` or `'''`) or newlines cannot close the docstring block.
 */
export function sanitizePyDocComment(val: unknown): string {
  // eslint-disable-next-line no-control-regex
  return String(val ?? '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/"""/g, '" " "')
    .replace(/'''/g, "' ' '")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sanitizes an `@Handle` or scene code for safe use in Blender Python object names.
 */
export function sanitizeBlenderIdent(val: unknown, fallback = 'Item'): string {
  const cleaned = String(val ?? '')
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

/**
 * Recursively strips `__proto__`, `constructor`, and `prototype` keys from parsed JSON data.
 */
export function stripDangerousJsonKeys<T>(val: T, seen = new WeakSet<object>()): T {
  if (val === null || typeof val !== 'object') {
    return val;
  }
  if (seen.has(val as object)) {
    throw new Error('Cyclic object reference rejected during JSON sanitization.');
  }
  seen.add(val as object);

  if (Array.isArray(val)) {
    return val.map((item) => stripDangerousJsonKeys(item, seen)) as unknown as T;
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (DANGEROUS_JSON_KEYS.has(k)) {
      continue;
    }
    Object.defineProperty(out, k, {
      value: stripDangerousJsonKeys(v, seen),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out as T;
}

/**
 * Recursively removes any accidental secret/API-key properties before portable JSON export.
 */
export function stripSensitiveExportKeys<T>(val: T): T {
  if (val === null || typeof val !== 'object') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => stripSensitiveExportKeys(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (DANGEROUS_JSON_KEYS.has(k) || SENSITIVE_EXPORT_KEY_PATTERN.test(k)) {
      continue;
    }
    Object.defineProperty(out, k, {
      value: stripSensitiveExportKeys(v),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out as T;
}

/**
 * Parses a JSON string and recursively strips prototype-pollution keys (`__proto__`,
 * `constructor`, `prototype`) across every nested object and array.
 */
export function parseJsonSafe<T = unknown>(rawJson: string): T {
  const parsed: unknown = JSON.parse(rawJson);
  return stripDangerousJsonKeys(parsed) as T;
}

const ALLOWED_FLOW_IMAGE_PLATE_MIMES = new Set<string>([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

/**
 * Validates that an image file intended as a Google Flow Reference Image Plate
 * uses one of Flow's accepted raster formats (`image/png`, `image/jpeg`, `image/webp`)
 * and rejects `.svg`, `.html`, `.xml`, or executable extensions.
 */
export function isAllowedFlowImagePlateFile(file: {
  name: string;
  type?: string;
}): boolean {
  const mime = (file.type ?? '').trim().toLowerCase();
  const lowerName = (file.name ?? '').trim().toLowerCase();
  const hasAllowedExt = /\.(?:png|jpe?g|webp)$/i.test(lowerName);
  if (!hasAllowedExt) {
    return false;
  }
  if (!mime) {
    return true;
  }
  return ALLOWED_FLOW_IMAGE_PLATE_MIMES.has(mime);
}

/**
 * Formats canonical 1:1 Google Flow / NLE clip identifiers (`SC<NNN>_SH<NN>`, e.g. `SC001_SH01`).
 */
export function formatCanonicalShotId(
  sceneNumberOrCode: number | string,
  shotNumber: number,
): string {
  const sceneCode =
    typeof sceneNumberOrCode === 'number'
      ? `SC${String(Math.max(1, Math.trunc(sceneNumberOrCode))).padStart(3, '0')}`
      : /^SC\d+$/i.test(sceneNumberOrCode.trim())
        ? sceneNumberOrCode.trim().toUpperCase()
        : `SC${String(Math.max(1, Number.parseInt(sceneNumberOrCode, 10) || 1)).padStart(3, '0')}`;
  const padShot = String(Math.max(1, Math.trunc(shotNumber))).padStart(2, '0');
  return `${sceneCode}_SH${padShot}`;
}

/**
 * Normalizes both canonical `SC001_SH01` and legacy `SC001_SHOT01` clip keys to `SC001_SH01`
 * so saved workspace checkpoints and custom overrides migrate losslessly.
 */
export function normalizeCanonicalShotId(rawShotId: string): string {
  const trimmed = String(rawShotId ?? '').trim();
  const match = /^SC(\d{3,})_(?:SH|SHOT)(\d{2,})$/i.exec(trimmed);
  if (!match) {
    return trimmed;
  }
  return `SC${match[1]}_SH${match[2]}`;
}

/**
 * Migrates any `Record<shotId, V>` map from legacy `SC001_SHOT01` keys to canonical `SC001_SH01` keys.
 */
export function migrateShotIdRecordKeys<V>(
  record: Record<string, V> | undefined,
): Record<string, V> {
  if (!record || typeof record !== 'object') {
    return {};
  }
  const out: Record<string, V> = {};
  for (const [key, val] of Object.entries(record)) {
    const normalizedKey = normalizeCanonicalShotId(key);
    if (!(normalizedKey in out) || normalizedKey === key) {
      out[normalizedKey] = val;
    }
  }
  return out;
}

/**
 * Produces a POSIX forward-slash media URI for `xmeml` v4, `FCPXML` v1.10, and `OTIO` (`./SC001_SH01.mp4`
 * by default so any downloaded dailies folder or Google Drive Stream directory relinks cross-OS without
 * machine-specific user paths, or `file://localhost/<posixBase>/<filename>` if a base folder is supplied).
 */
export function normalizePosixMediaUri(
  dailyFilename: string,
  optionalPosixBaseFolder?: string,
): string {
  const baseLeaf =
    String(dailyFilename ?? '')
      .trim()
      .replace(/\\/g, '/')
      .split('/')
      .filter(Boolean)
      .pop() ?? '';
  const canonicalLeaf = baseLeaf.replace(
    /^SC(\d{3,})_(?:SH|SHOT)(\d{2,})(?=\.|$)/i,
    (_m, sc, sh) => `SC${sc}_SH${sh}`,
  );
  const cleanFile = sanitizeFileName(canonicalLeaf, 'SC001_SH01.mp4');
  const rawBase = (optionalPosixBaseFolder ?? '').trim();
  if (!rawBase) {
    return `./${cleanFile}`;
  }
  const posixBase = rawBase
    .replace(/\\/g, '/')
    .replace(/\/+$/g, '')
    .replace(/^([A-Za-z]):\//, '/$1:/');
  const withLeadingSlash = posixBase.startsWith('/') ? posixBase : `/${posixBase}`;
  return `file://localhost${withLeadingSlash}/${encodeURI(cleanFile)}`;
}

