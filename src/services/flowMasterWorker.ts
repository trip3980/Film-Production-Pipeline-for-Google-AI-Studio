// SPDX-License-Identifier: Apache-2.0
import {
  FLOW_MASTER_BG_HEX,
  FLOW_MASTER_FALLBACK_GUTTER_PX,
  FLOW_MASTER_FALLBACK_HEIGHT,
  FLOW_MASTER_FALLBACK_WIDTH,
  FLOW_MASTER_GUTTER_PX,
  FLOW_MASTER_HARD_MAX_BYTES,
  FLOW_MASTER_HEIGHT,
  FLOW_MASTER_PNG_TARGET_MAX_BYTES,
  FLOW_MASTER_WIDTH,
  type MasterGridLayoutPlan,
  computeCellDrawPlacement,
  computeCharacter3ColRects,
  computeMasterGridCellRects,
  computeTallVerticalStripBandRects,
} from './flowMasterLayout';

export interface FlowMasterWorkerRequest {
  requestId: string;
  mode: 'grid' | 'repack';
  blobs: Blob[];
  forceCharacter3Col?: boolean;
  bandCount?: 4 | 6;
}

export interface FlowMasterWorkerSuccessResponse {
  requestId: string;
  ok: true;
  blob: Blob;
  mimeType: 'image/png' | 'image/webp';
  gridLayout: MasterGridLayoutPlan['gridLayout'];
  plateCount: number;
  width: number;
  height: number;
  byteSize: number;
}

export interface FlowMasterWorkerErrorResponse {
  requestId: string;
  ok: false;
  error: string;
}

export type FlowMasterWorkerResponse =
  | FlowMasterWorkerSuccessResponse
  | FlowMasterWorkerErrorResponse;

interface BitmapSlice {
  bitmap: ImageBitmap;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function renderSlicesOnOffscreenCanvas(params: {
  slices: readonly BitmapSlice[];
  canvasWidth: number;
  canvasHeight: number;
  gutterPx: number;
  forceCharacter3Col?: boolean;
}): {
  canvas: OffscreenCanvas;
  plan: MasterGridLayoutPlan;
} {
  const plan = params.forceCharacter3Col
    ? computeCharacter3ColRects(params.canvasWidth, params.canvasHeight)
    : computeMasterGridCellRects(
        params.slices.length,
        params.canvasWidth,
        params.canvasHeight,
        params.gutterPx,
      );

  const canvas = new OffscreenCanvas(params.canvasWidth, params.canvasHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to acquire 2D OffscreenCanvas context for 16:9 Flow Master stitcher.');
  }

  ctx.fillStyle = FLOW_MASTER_BG_HEX;
  ctx.fillRect(0, 0, params.canvasWidth, params.canvasHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const maxCells = plan.cells.length;
  params.slices.slice(0, maxCells).forEach((slice, idx) => {
    const cell = plan.cells[idx];
    if (!cell || slice.sw <= 0 || slice.sh <= 0) return;
    const { drawX, drawY, drawW, drawH } = computeCellDrawPlacement(cell, slice.sw, slice.sh);
    ctx.drawImage(
      slice.bitmap,
      slice.sx,
      slice.sy,
      slice.sw,
      slice.sh,
      drawX,
      drawY,
      drawW,
      drawH,
    );
  });

  return { canvas, plan };
}

async function encodeOffscreenMaster(params: {
  slices: readonly BitmapSlice[];
  forceCharacter3Col?: boolean;
}): Promise<Omit<FlowMasterWorkerSuccessResponse, 'requestId' | 'ok'>> {
  const maxPlates = params.forceCharacter3Col ? 3 : 6;
  const plateCount = Math.min(maxPlates, params.slices.length);

  let primaryCanvas: OffscreenCanvas | null = null;
  let fallbackCanvas: OffscreenCanvas | null = null;

  try {
    const primary = renderSlicesOnOffscreenCanvas({
      slices: params.slices,
      canvasWidth: FLOW_MASTER_WIDTH,
      canvasHeight: FLOW_MASTER_HEIGHT,
      gutterPx: FLOW_MASTER_GUTTER_PX,
      forceCharacter3Col: params.forceCharacter3Col,
    });
    primaryCanvas = primary.canvas;

    const png4k = await primaryCanvas.convertToBlob({ type: 'image/png' });
    if (png4k.size <= FLOW_MASTER_PNG_TARGET_MAX_BYTES) {
      return {
        blob: png4k,
        mimeType: 'image/png',
        gridLayout: primary.plan.gridLayout,
        plateCount,
        width: FLOW_MASTER_WIDTH,
        height: FLOW_MASTER_HEIGHT,
        byteSize: png4k.size,
      };
    }

    const fallback = renderSlicesOnOffscreenCanvas({
      slices: params.slices,
      canvasWidth: FLOW_MASTER_FALLBACK_WIDTH,
      canvasHeight: FLOW_MASTER_FALLBACK_HEIGHT,
      gutterPx: FLOW_MASTER_FALLBACK_GUTTER_PX,
      forceCharacter3Col: params.forceCharacter3Col,
    });
    fallbackCanvas = fallback.canvas;
    const png3200 = await fallbackCanvas.convertToBlob({ type: 'image/png' });
    if (png3200.size <= FLOW_MASTER_HARD_MAX_BYTES) {
      return {
        blob: png3200,
        mimeType: 'image/png',
        gridLayout: fallback.plan.gridLayout,
        plateCount,
        width: FLOW_MASTER_FALLBACK_WIDTH,
        height: FLOW_MASTER_FALLBACK_HEIGHT,
        byteSize: png3200.size,
      };
    }

    const webp4k = await primaryCanvas.convertToBlob({ type: 'image/webp', quality: 0.94 });
    return {
      blob: webp4k,
      mimeType: 'image/webp',
      gridLayout: primary.plan.gridLayout,
      plateCount,
      width: FLOW_MASTER_WIDTH,
      height: FLOW_MASTER_HEIGHT,
      byteSize: webp4k.size,
    };
  } finally {
    if (primaryCanvas) {
      primaryCanvas.width = 0;
      primaryCanvas.height = 0;
    }
    if (fallbackCanvas) {
      fallbackCanvas.width = 0;
      fallbackCanvas.height = 0;
    }
  }
}

self.onmessage = async (event: MessageEvent<FlowMasterWorkerRequest>) => {
  const req = event.data;
  const bitmapsToClose: ImageBitmap[] = [];

  try {
    if (req.mode === 'repack') {
      const stripBlob = req.blobs[0];
      if (!stripBlob) {
        throw new Error('Missing tall strip image blob for worker repack.');
      }
      const bitmap = await createImageBitmap(stripBlob);
      bitmapsToClose.push(bitmap);
      const bandRects = computeTallVerticalStripBandRects(
        bitmap.width,
        bitmap.height,
        req.bandCount,
      );
      const slices: BitmapSlice[] = bandRects.map((rect) => ({
        bitmap,
        sx: rect.sx,
        sy: rect.sy,
        sw: rect.sw,
        sh: rect.sh,
      }));
      const result = await encodeOffscreenMaster({ slices });
      const response: FlowMasterWorkerSuccessResponse = {
        requestId: req.requestId,
        ok: true,
        ...result,
      };
      self.postMessage(response);
      return;
    }

    const limit = req.forceCharacter3Col ? 3 : 6;
    const decoded = await Promise.all(
      req.blobs.slice(0, limit).map((blob) => createImageBitmap(blob)),
    );
    bitmapsToClose.push(...decoded);

    const slices: BitmapSlice[] = decoded.map((bitmap) => ({
      bitmap,
      sx: 0,
      sy: 0,
      sw: Math.max(1, bitmap.width),
      sh: Math.max(1, bitmap.height),
    }));
    const result = await encodeOffscreenMaster({
      slices,
      forceCharacter3Col: req.forceCharacter3Col,
    });
    const response: FlowMasterWorkerSuccessResponse = {
      requestId: req.requestId,
      ok: true,
      ...result,
    };
    self.postMessage(response);
  } catch (err) {
    const response: FlowMasterWorkerErrorResponse = {
      requestId: req.requestId,
      ok: false,
      error: err instanceof Error ? err.message : 'OffscreenCanvas Master PNG worker failed.',
    };
    self.postMessage(response);
  } finally {
    for (const bmp of bitmapsToClose) {
      try {
        bmp.close();
      } catch {
        // Ignore already-closed bitmaps
      }
    }
  }
};
