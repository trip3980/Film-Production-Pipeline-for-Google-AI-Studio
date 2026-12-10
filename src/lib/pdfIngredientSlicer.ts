// SPDX-License-Identifier: Apache-2.0
import type * as PdfJsTypes from 'pdfjs-dist';
import type { FlowIngredientSpec } from './sceneAutoResolver';

export interface ArtworkCropBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SlicedIngredientPng {
  handle: `@${string}`;
  filename: string; // e.g. Freddie_July_01.png
  pdfName: string;
  pdfPage: number;
  width: number;
  height: number;
  cropBox: ArtworkCropBox;
  pngBytes: Uint8Array;
  blob: Blob;
  objectUrl: string;
}

export interface PdfSliceBatchResult {
  sliced: SlicedIngredientPng[];
  missingPdfNames: string[];
  errors: string[];
}

let cachedPdfJsModule: typeof PdfJsTypes | null = null;

export async function loadBrowserPdfJs(): Promise<typeof PdfJsTypes> {
  if (cachedPdfJsModule) {
    return cachedPdfJsModule;
  }
  const mod = await import('pdfjs-dist');
  if (typeof window !== 'undefined') {
    mod.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
  }
  cachedPdfJsModule = mod;
  return mod;
}

/**
 * Releases HTML5 Canvas backing-store RAM immediately in Chromium/WebKit/Gecko
 * so batch multi-page PDF slicing never accumulates high-resolution framebuffers.
 */
export function releaseCanvasMemory(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Revokes any active `blob:` object URLs on sliced PNG records so callers never leak browser Blob memory.
 */
export function revokeSlicedIngredientUrls(
  items: ReadonlyArray<Pick<SlicedIngredientPng, 'objectUrl'>>,
): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
    return;
  }
  for (const item of items) {
    if (item.objectUrl && item.objectUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(item.objectUrl);
      } catch {
        // Ignore already-revoked object URLs
      }
    }
  }
}

/**
 * Strips the leading `@` from an ingredient handle to form a clean filesystem-safe PNG filename,
 * e.g. `@Freddie_July_01` -> `Freddie_July_01.png`.
 */
export function ingredientHandleToPngFilename(handle: `@${string}`): string {
  const clean = handle.replace(/^@+/, '').replace(/[^A-Za-z0-9_-]/g, '_');
  return `${clean}.png`;
}

/**
 * Pure pixel-buffer central artwork bounding-box detector.
 * Reference sheet PDFs place a white header block at top (~0-13%), the central `#FAF5E8` cream cel
 * turnaround or full-bleed gouache background artwork box in the center (~13-76%), and white-background
 * `Drawing Brief` / `Reference & Continuity Details` text boxes + footer at bottom (~76-100%).
 *
 * Detects and isolates ONLY the central `#FAF5E8` / gouache artwork rectangle, stripping headers,
 * caption boxes, and outer border hairlines.
 */
export function detectCentralArtworkCropBox(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): ArtworkCropBox {
  if (width < 16 || height < 16 || rgba.length < width * height * 4) {
    return { x: 0, y: 0, width: Math.max(1, width), height: Math.max(1, height) };
  }

  const xScanMin = Math.floor(width * 0.02);
  const xScanMax = Math.ceil(width * 0.98);
  const scanWidth = Math.max(1, xScanMax - xScanMin);

  const yScanMin = Math.floor(height * 0.07);
  const yScanMax = Math.ceil(height * 0.85);

  // A pixel counts as non-paper artwork/cel-cream if it is NOT pure white (#FFFFFF within tolerance >=251).
  // Note: #FAF5E8 cel cream is RGB(250, 245, 232), so G=245 and B=232 both trigger non-white cleanly!
  const isArtworkPixel = (px: number, py: number): boolean => {
    const offset = (py * width + px) * 4;
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];
    const a = rgba[offset + 3];
    if (a < 16) return false;
    return !(r >= 251 && g >= 251 && b >= 251);
  };

  // Compute horizontal fill ratio for each candidate row
  const rowFill = new Float32Array(height);
  for (let y = yScanMin; y < yScanMax; y += 1) {
    let nonWhite = 0;
    for (let x = xScanMin; x < xScanMax; x += 1) {
      if (isArtworkPixel(x, y)) {
        nonWhite += 1;
      }
    }
    rowFill[y] = nonWhite / scanWidth;
  }

  // Find longest contiguous vertical band where rowFill >= 0.42 (bridging tiny <=3px gaps)
  let bestTop = -1;
  let bestBottom = -1;
  let bestSpan = 0;

  let curTop = -1;
  let gapRun = 0;
  for (let y = yScanMin; y < yScanMax; y += 1) {
    if (rowFill[y] >= 0.42) {
      if (curTop < 0) {
        curTop = y;
      }
      gapRun = 0;
      const span = y - curTop + 1;
      if (span > bestSpan) {
        bestSpan = span;
        bestTop = curTop;
        bestBottom = y;
      }
    } else if (curTop >= 0) {
      gapRun += 1;
      if (gapRun > 4) {
        curTop = -1;
        gapRun = 0;
      }
    }
  }

  // Fallback window if a custom sheet lacks a filled cel/gouache rectangle
  if (bestSpan < Math.floor(height * 0.18) || bestTop < 0 || bestBottom <= bestTop) {
    const fx = Math.floor(width * 0.05);
    const fy = Math.floor(height * 0.13);
    const fw = Math.max(1, Math.floor(width * 0.9));
    const fh = Math.max(1, Math.floor(height * 0.6));
    return { x: fx, y: fy, width: fw, height: fh };
  }

  // Within [bestTop..bestBottom], find horizontal bounds where column fill >= 0.38
  const bandHeight = Math.max(1, bestBottom - bestTop + 1);
  let leftBound = xScanMin;
  let rightBound = xScanMax - 1;

  for (let x = xScanMin; x < xScanMax; x += 1) {
    let colCount = 0;
    for (let y = bestTop; y <= bestBottom; y += 1) {
      if (isArtworkPixel(x, y)) {
        colCount += 1;
      }
    }
    if (colCount / bandHeight >= 0.38) {
      leftBound = x;
      break;
    }
  }

  for (let x = xScanMax - 1; x >= leftBound; x -= 1) {
    let colCount = 0;
    for (let y = bestTop; y <= bestBottom; y += 1) {
      if (isArtworkPixel(x, y)) {
        colCount += 1;
      }
    }
    if (colCount / bandHeight >= 0.38) {
      rightBound = x;
      break;
    }
  }

  // Inset by 2px when large enough so dark 1px PDF frame rules around the artwork box are trimmed cleanly
  const inset = bestSpan > 40 && rightBound - leftBound > 40 ? 2 : 0;
  const finalX = Math.min(width - 1, Math.max(0, leftBound + inset));
  const finalY = Math.min(height - 1, Math.max(0, bestTop + inset));
  const finalW = Math.max(1, Math.min(width - finalX, rightBound - leftBound + 1 - inset * 2));
  const finalH = Math.max(1, Math.min(height - finalY, bestBottom - bestTop + 1 - inset * 2));

  return {
    x: finalX,
    y: finalY,
    width: finalW,
    height: finalH,
  };
}

function normalizePdfStem(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.pdf$/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function matchUploadedPdfForIngredient(
  targetPdfName: string,
  uploadedFiles: File[],
): File | null {
  if (uploadedFiles.length === 0) return null;
  const targetNorm = normalizePdfStem(targetPdfName);

  for (const file of uploadedFiles) {
    if (normalizePdfStem(file.name) === targetNorm) {
      return file;
    }
  }
  for (const file of uploadedFiles) {
    const fileNorm = normalizePdfStem(file.name);
    if (fileNorm.includes(targetNorm) || targetNorm.includes(fileNorm)) {
      return file;
    }
  }
  // Convenient single-PDF fallback if filmmaker drops one specific character/scene PDF directly
  if (uploadedFiles.length === 1) {
    return uploadedFiles[0];
  }
  return null;
}

async function canvasToPngBytesAndBlob(
  canvas: HTMLCanvasElement,
): Promise<{ blob: Blob; bytes: Uint8Array }> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Failed to encode cropped ingredient canvas as PNG.'));
    }, 'image/png');
  });
  const ab = await blob.arrayBuffer();
  return { blob, bytes: new Uint8Array(ab) };
}

/**
 * Browser-only PDF slicer: renders ONLY the active scene's required PDF pages via `pdfjs-dist`,
 * auto-crops the central `#FAF5E8` cel / gouache artwork rectangle, and returns ready-to-upload
 * `@Handle`-named PNGs completely in client memory (zero backend, zero API keys).
 */
export async function sliceActiveSceneIngredientsFromPdfs(
  ingredients: FlowIngredientSpec[],
  uploadedFiles: File[],
  renderScale = 1.5,
  signal?: AbortSignal,
  options?: { createObjectUrls?: boolean },
): Promise<PdfSliceBatchResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('PDF ingredient slicing runs strictly in the browser via HTML5 Canvas.');
  }
  const pdfjsLib = await loadBrowserPdfJs();

  const sliced: SlicedIngredientPng[] = [];
  const missingSet = new Set<string>();
  const errors: string[] = [];

  // Cache opened PDF documents by File reference so multi-page lookups only parse each PDF once
  const docCache = new Map<
    File,
    { doc: PdfJsTypes.PDFDocumentProxy; task: PdfJsTypes.PDFDocumentLoadingTask }
  >();

  try {
    // Process strictly sequentially ONE page at a time (never Promise.all across high-res canvases)
    for (const ing of ingredients) {
      if (signal?.aborted) {
        break;
      }
      const matchedFile = matchUploadedPdfForIngredient(ing.pdfName, uploadedFiles);
      if (!matchedFile) {
        missingSet.add(ing.pdfName);
        continue;
      }

      let fullCanvas: HTMLCanvasElement | null = null;
      let cropCanvas: HTMLCanvasElement | null = null;
      let page: PdfJsTypes.PDFPageProxy | null = null;

      try {
        let cached = docCache.get(matchedFile);
        if (!cached) {
          const buf = await matchedFile.arrayBuffer();
          const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buf) });
          const pdfDoc = await loadingTask.promise;
          cached = { doc: pdfDoc, task: loadingTask };
          docCache.set(matchedFile, cached);
        }
        const pdfDoc = cached.doc;

        const clampedPage = Math.max(1, Math.min(pdfDoc.numPages, ing.pdfPage));
        page = await pdfDoc.getPage(clampedPage);
        const viewport = page.getViewport({ scale: renderScale });

        fullCanvas = document.createElement('canvas');
        fullCanvas.width = Math.max(1, Math.floor(viewport.width));
        fullCanvas.height = Math.max(1, Math.floor(viewport.height));
        const fullCtx = fullCanvas.getContext('2d');
        if (!fullCtx) {
          throw new Error('2D canvas context unavailable.');
        }

        fullCtx.fillStyle = '#FFFFFF';
        fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);

        await page.render({
          canvasContext: fullCtx,
          canvas: fullCanvas,
          viewport,
        }).promise;

        const imgData = fullCtx.getImageData(0, 0, fullCanvas.width, fullCanvas.height);
        const cropBox = detectCentralArtworkCropBox(
          imgData.data,
          fullCanvas.width,
          fullCanvas.height,
        );

        cropCanvas = document.createElement('canvas');
        cropCanvas.width = cropBox.width;
        cropCanvas.height = cropBox.height;
        const cropCtx = cropCanvas.getContext('2d');
        if (!cropCtx) {
          throw new Error('2D crop canvas context unavailable.');
        }

        cropCtx.drawImage(
          fullCanvas,
          cropBox.x,
          cropBox.y,
          cropBox.width,
          cropBox.height,
          0,
          0,
          cropBox.width,
          cropBox.height,
        );

        // Immediately release full-page framebuffer before encoding crop PNG
        releaseCanvasMemory(fullCanvas);
        fullCanvas = null;

        const { blob, bytes } = await canvasToPngBytesAndBlob(cropCanvas);
        releaseCanvasMemory(cropCanvas);
        cropCanvas = null;

        const filename = ingredientHandleToPngFilename(ing.handle);
        const objectUrl =
          options?.createObjectUrls && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(blob)
            : '';

        sliced.push({
          handle: ing.handle,
          filename,
          pdfName: matchedFile.name,
          pdfPage: clampedPage,
          width: cropBox.width,
          height: cropBox.height,
          cropBox,
          pngBytes: bytes,
          blob,
          objectUrl,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${ing.handle} (${ing.pdfName} p.${ing.pdfPage}): ${msg}`);
      } finally {
        releaseCanvasMemory(fullCanvas);
        releaseCanvasMemory(cropCanvas);
        if (page) {
          try {
            page.cleanup();
          } catch {
            // Ignore individual page cleanup warnings
          }
        }
      }
    }
  } finally {
    for (const cached of docCache.values()) {
      try {
        await cached.doc.cleanup();
        const docWithDestroy = cached.doc as unknown as { destroy?: () => Promise<void> | void };
        if (typeof docWithDestroy.destroy === 'function') {
          await docWithDestroy.destroy();
        }
      } catch {
        // Ignore document cleanup warnings
      }
      try {
        await cached.task.destroy();
      } catch {
        // Ignore worker task destroy warnings
      }
    }
  }

  return {
    sliced,
    missingPdfNames: Array.from(missingSet),
    errors,
  };
}

// ============================================================================
// PURE-TYPESCRIPT CLIENT-SIDE PKZIP BUILDER (ZERO DEPENDENCIES, IEEE CRC-32)
// ============================================================================

const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntryInput {
  filename: string;
  data: Uint8Array;
}

/**
 * Confines ZIP entry filenames strictly to flat, safe basenames (preventing Zip-Slip
 * directory traversal such as `../../` or absolute paths when extracted on macOS/Windows/Linux).
 */
export function sanitizeZipEntryFilename(rawName: string, fallbackIndex = 1): string {
  const base = rawName
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .pop();
  const cleaned = (base ?? '')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/^\.+/, '');
  return cleaned.length > 0 ? cleaned : `ingredient_${fallbackIndex}.png`;
}

/**
 * Packages sliced `.png` ingredients (and optional scene manifest) into a standard
 * uncompressed PKZIP archive (`SC<NNN>_Flow_Ingredients.zip`) strictly in client RAM.
 */
export function buildFlowIngredientsZip(entries: ZipEntryInput[]): Uint8Array {
  const encoder = new TextEncoder();
  const prepared = entries.map((e, idx) => {
    const safeName = sanitizeZipEntryFilename(e.filename, idx + 1);
    const nameBytes = encoder.encode(safeName);
    const crc = computeCrc32(e.data);
    return {
      nameBytes,
      data: e.data,
      crc,
    };
  });

  let localTotalBytes = 0;
  let centralTotalBytes = 0;
  for (const item of prepared) {
    localTotalBytes += 30 + item.nameBytes.length + item.data.length;
    centralTotalBytes += 46 + item.nameBytes.length;
  }

  const totalSize = localTotalBytes + centralTotalBytes + 22;
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  const localOffsets: number[] = [];
  let offset = 0;

  // 1. Write Local File Headers + Stored File Payloads (PNGs are already DEFLATE-compressed)
  for (const item of prepared) {
    localOffsets.push(offset);
    view.setUint32(offset, 0x04034b50, true); // Local file header signature
    view.setUint16(offset + 4, 20, true); // Version needed to extract (2.0)
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(offset + 8, 0, true); // Compression method: 0 (STORE)
    view.setUint16(offset + 10, 0, true); // Mod time
    view.setUint16(offset + 12, 0x5821, true); // Mod date
    view.setUint32(offset + 14, item.crc, true); // CRC-32
    view.setUint32(offset + 18, item.data.length, true); // Compressed size
    view.setUint32(offset + 22, item.data.length, true); // Uncompressed size
    view.setUint16(offset + 26, item.nameBytes.length, true); // File name length
    view.setUint16(offset + 28, 0, true); // Extra field length
    out.set(item.nameBytes, offset + 30);
    out.set(item.data, offset + 30 + item.nameBytes.length);
    offset += 30 + item.nameBytes.length + item.data.length;
  }

  const centralDirStart = offset;

  // 2. Write Central Directory Headers
  for (let idx = 0; idx < prepared.length; idx += 1) {
    const item = prepared[idx];
    view.setUint32(offset, 0x02014b50, true); // Central file header signature
    view.setUint16(offset + 4, 20, true); // Version made by
    view.setUint16(offset + 6, 20, true); // Version needed
    view.setUint16(offset + 8, 0x0800, true); // UTF-8 flag
    view.setUint16(offset + 10, 0, true); // Compression: STORE
    view.setUint16(offset + 12, 0, true); // Mod time
    view.setUint16(offset + 14, 0x5821, true); // Mod date
    view.setUint32(offset + 16, item.crc, true); // CRC-32
    view.setUint32(offset + 20, item.data.length, true); // Compressed size
    view.setUint32(offset + 24, item.data.length, true); // Uncompressed size
    view.setUint16(offset + 28, item.nameBytes.length, true); // File name length
    view.setUint16(offset + 30, 0, true); // Extra field length
    view.setUint16(offset + 32, 0, true); // File comment length
    view.setUint16(offset + 34, 0, true); // Disk number start
    view.setUint16(offset + 36, 0, true); // Internal file attributes
    view.setUint32(offset + 38, 0, true); // External file attributes
    view.setUint32(offset + 42, localOffsets[idx], true); // Relative offset of local header
    out.set(item.nameBytes, offset + 46);
    offset += 46 + item.nameBytes.length;
  }

  const centralDirSize = offset - centralDirStart;

  // 3. Write End of Central Directory Record (EOCD)
  view.setUint32(offset, 0x06054b50, true); // EOCD signature
  view.setUint16(offset + 4, 0, true); // Number of this disk
  view.setUint16(offset + 6, 0, true); // Disk with central dir
  view.setUint16(offset + 8, prepared.length, true); // Entries on this disk
  view.setUint16(offset + 10, prepared.length, true); // Total entries
  view.setUint32(offset + 12, centralDirSize, true); // Size of central directory
  view.setUint32(offset + 16, centralDirStart, true); // Offset of central directory
  view.setUint16(offset + 20, 0, true); // Comment length

  return out;
}
