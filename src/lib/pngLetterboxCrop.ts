// SPDX-License-Identifier: Apache-2.0
import zlib from 'node:zlib';

export interface LetterboxCropResult {
  buffer: Buffer;
  width: number;
  height: number;
  croppedWidth: number;
  croppedHeight: number;
  originalWidth: number;
  originalHeight: number;
  croppedTopPx: number;
  croppedBottomPx: number;
  topRowsRemoved: number;
  bottomRowsRemoved: number;
  wasCropped: boolean;
  cropped: boolean;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function makeUnchangedResult(
  inputBuffer: Buffer,
  width: number,
  height: number,
): LetterboxCropResult {
  return {
    buffer: inputBuffer,
    width,
    height,
    croppedWidth: width,
    croppedHeight: height,
    originalWidth: width,
    originalHeight: height,
    croppedTopPx: 0,
    croppedBottomPx: 0,
    topRowsRemoved: 0,
    bottomRowsRemoved: 0,
    wasCropped: false,
    cropped: false,
  };
}

/**
 * Auto-crops thin horizontal black letterbox bars (average row luma < lumaThreshold,
 * default 28) from 8-bit RGB/RGBA PNG keyframes so Stage-2 Veo video generation
 * receives an edge-to-edge 16:9 Frame-0 reference image without baked-in bars.
 * Caps cropping at maxBarFractionPerEdge (default 0.16) so dark night interiors
 * are never accidentally trimmed.
 */
export function autoCropPngLetterboxBars(
  inputBuffer: Buffer,
  lumaThreshold = 28,
  maxBarFractionPerEdge = 0.16
): LetterboxCropResult {
  if (
    inputBuffer.length < 33 ||
    !inputBuffer.subarray(0, 8).equals(PNG_SIGNATURE)
  ) {
    return makeUnchangedResult(inputBuffer, 0, 0);
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatParts: Buffer[] = [];

  while (offset + 8 <= inputBuffer.length) {
    const length = inputBuffer.readUInt32BE(offset);
    const type = inputBuffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > inputBuffer.length) break;
    const chunkData = inputBuffer.subarray(dataStart, dataEnd);

    if (type === 'IHDR' && chunkData.length >= 13) {
      width = chunkData.readUInt32BE(0);
      height = chunkData.readUInt32BE(4);
      bitDepth = chunkData[8];
      colorType = chunkData[9];
      interlace = chunkData[12];
    } else if (type === 'IDAT') {
      idatParts.push(chunkData);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }

  const bytesPerPixel = colorType === 2 ? 3 : colorType === 6 ? 4 : 0;
  if (
    width <= 0 ||
    height <= 4 ||
    bitDepth !== 8 ||
    bytesPerPixel === 0 ||
    interlace !== 0 ||
    idatParts.length === 0
  ) {
    return makeUnchangedResult(inputBuffer, width, height);
  }

  let decompressed: Buffer;
  try {
    decompressed = zlib.inflateSync(Buffer.concat(idatParts));
  } catch {
    return makeUnchangedResult(inputBuffer, width, height);
  }

  const stride = width * bytesPerPixel;
  const expectedBytes = height * (1 + stride);
  if (decompressed.length < expectedBytes) {
    return makeUnchangedResult(inputBuffer, width, height);
  }

  const pixels = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y += 1) {
    const filterType = decompressed[y * (1 + stride)];
    const srcRowStart = y * (1 + stride) + 1;
    const dstRowStart = y * stride;
    const prevRowStart = (y - 1) * stride;

    for (let x = 0; x < stride; x += 1) {
      const raw = decompressed[srcRowStart + x];
      const left = x >= bytesPerPixel ? pixels[dstRowStart + x - bytesPerPixel] : 0;
      const up = y > 0 ? pixels[prevRowStart + x] : 0;
      const upLeft =
        y > 0 && x >= bytesPerPixel ? pixels[prevRowStart + x - bytesPerPixel] : 0;

      let recon = raw;
      if (filterType === 1) {
        recon = (raw + left) & 0xff;
      } else if (filterType === 2) {
        recon = (raw + up) & 0xff;
      } else if (filterType === 3) {
        recon = (raw + ((left + up) >> 1)) & 0xff;
      } else if (filterType === 4) {
        recon = (raw + paethPredictor(left, up, upLeft)) & 0xff;
      }
      pixels[dstRowStart + x] = recon;
    }
  }

  const isLetterboxRow = (y: number): boolean => {
    const rowOffset = y * stride;
    let lumaSum = 0;
    let brightPixels = 0;
    for (let i = 0; i < width; i += 1) {
      const p = rowOffset + i * bytesPerPixel;
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lumaSum += luma;
      if (luma >= lumaThreshold + 18) {
        brightPixels += 1;
      }
    }
    const meanLuma = lumaSum / width;
    return meanLuma < lumaThreshold && brightPixels / width < 0.02;
  };

  const maxCropRows = Math.max(1, Math.floor(height * maxBarFractionPerEdge));
  let croppedTopPx = 0;
  while (croppedTopPx < maxCropRows && isLetterboxRow(croppedTopPx)) {
    croppedTopPx += 1;
  }

  let croppedBottomPx = 0;
  while (
    croppedBottomPx < maxCropRows &&
    height - 1 - croppedBottomPx > croppedTopPx + 1 &&
    isLetterboxRow(height - 1 - croppedBottomPx)
  ) {
    croppedBottomPx += 1;
  }

  if (croppedTopPx === 0 && croppedBottomPx === 0) {
    return makeUnchangedResult(inputBuffer, width, height);
  }

  const newHeight = height - croppedTopPx - croppedBottomPx;
  const rawFiltered = Buffer.alloc(newHeight * (1 + stride));
  for (let y = 0; y < newHeight; y += 1) {
    const dstStart = y * (1 + stride);
    rawFiltered[dstStart] = 0; // Filter type 0 (None)
    const srcStart = (y + croppedTopPx) * stride;
    pixels.copy(rawFiltered, dstStart + 1, srcStart, srcStart + stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(newHeight, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressedIdat = zlib.deflateSync(rawFiltered);
  const outPng = Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressedIdat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);

  return {
    buffer: outPng,
    width,
    height: newHeight,
    croppedWidth: width,
    croppedHeight: newHeight,
    originalWidth: width,
    originalHeight: height,
    croppedTopPx,
    croppedBottomPx,
    topRowsRemoved: croppedTopPx,
    bottomRowsRemoved: croppedBottomPx,
    wasCropped: true,
    cropped: true,
  };
}

/**
 * Helper used for deterministic unit tests and placeholder reference plates.
 */
export function buildSolidOrLetterboxedPng(params: {
  width: number;
  height: number;
  topBarPx?: number;
  bottomBarPx?: number;
  topBarRows?: number;
  bottomBarRows?: number;
  barRgb?: [number, number, number];
  contentRgb?: [number, number, number];
  bodyRgb?: [number, number, number];
}): Buffer {
  const {
    width,
    height,
    barRgb = [8, 8, 10],
  } = params;
  const topBarPx = params.topBarPx ?? params.topBarRows ?? 0;
  const bottomBarPx = params.bottomBarPx ?? params.bottomBarRows ?? 0;
  const contentRgb = params.contentRgb ?? params.bodyRgb ?? [196, 148, 92];
  const stride = width * 3;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (1 + stride);
    raw[rowStart] = 0;
    const isBar = y < topBarPx || y >= height - bottomBarPx;
    const [r, g, b] = isBar ? barRgb : contentRgb;
    for (let x = 0; x < width; x += 1) {
      const p = rowStart + 1 + x * 3;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    PNG_SIGNATURE,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}
