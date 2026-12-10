// SPDX-License-Identifier: Apache-2.0
/**
 * Pure, DOM-free 3840x2160 (16:9) Google Flow Master Sheet geometry, sizing constants,
 * and proportional fit math shared cleanly between the main thread and `flowMasterWorker.ts`.
 */

export const FLOW_MASTER_BG_HEX = '#FAF5E8';
export const FLOW_MASTER_BG_RGB: readonly [number, number, number] = [250, 245, 232];
export const FLOW_MASTER_WIDTH = 3840;
export const FLOW_MASTER_HEIGHT = 2160;
export const FLOW_MASTER_FALLBACK_WIDTH = 3200;
export const FLOW_MASTER_FALLBACK_HEIGHT = 1800;
export const FLOW_MASTER_GUTTER_PX = 32;
export const FLOW_MASTER_FALLBACK_GUTTER_PX = 28;
export const FLOW_MASTER_PNG_TARGET_MAX_BYTES = 10 * 1024 * 1024; // 10 MB crisp PNG target
export const FLOW_MASTER_HARD_MAX_BYTES = 18 * 1024 * 1024; // < 20 MB Google Flow hard cap
export const FLOW_TALL_STRIP_ASPECT_THRESHOLD = 1.35; // height / width > 1.35

// Exact 3-Column Human Character Master Panel Geometry on 3840 x 2160 (#FAF5E8)
// 72 + 1340 + 32 + 1052 + 32 + 1240 + 72 = 3840; 90 + 1980 + 90 = 2160
export const CHARACTER_3COL_LEFT_WIDTH = 1340;
export const CHARACTER_3COL_CENTER_WIDTH = 1052;
export const CHARACTER_3COL_RIGHT_WIDTH = 1240;
export const CHARACTER_3COL_PANEL_HEIGHT = 1980;
export const CHARACTER_3COL_INNER_GUTTER = 32;

export interface MasterGridCellRect {
  index: number;
  col: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
  panelLabel?: string;
}

export interface MasterGridLayoutPlan {
  gridLayout: '2x2' | '3x2' | 'character_3col';
  cols: 2 | 3;
  rows: 1 | 2;
  canvasWidth: number;
  canvasHeight: number;
  gutterPx: number;
  cells: MasterGridCellRect[];
}

export interface StripSliceRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface CellDrawPlacement {
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
}

/**
 * Pure deterministic layout calculator for `3840x2160` (`16:9`) Human Character 3-Column Master PNGs:
 * - Left Panel (`1340 x 1980`): 4-View Matched-Scale Full-Body Turnaround
 * - Center Panel (`1052 x 1980`): `2x2` Facial Expression Busts (zero `+` cross-hairs)
 * - Right Panel (`1240 x 1980`): Mandatory Outfit-, Age-, Sleeve-, and Wrist-Locked 8-Pose Full-Arm & Hand Continuity Panel
 * Centered on `3840 x 2160` `#FAF5E8` (`72px` outer left/right margins, `32px` inner gutters, `90px` top/bottom margins).
 */
export function computeCharacter3ColRects(
  canvasWidth = FLOW_MASTER_WIDTH,
  canvasHeight = FLOW_MASTER_HEIGHT,
): MasterGridLayoutPlan {
  const scaleX = canvasWidth / FLOW_MASTER_WIDTH;
  const scaleY = canvasHeight / FLOW_MASTER_HEIGHT;

  const leftW = Math.round(CHARACTER_3COL_LEFT_WIDTH * scaleX);
  const centerW = Math.round(CHARACTER_3COL_CENTER_WIDTH * scaleX);
  const rightW = Math.round(CHARACTER_3COL_RIGHT_WIDTH * scaleX);
  const gutterPx = Math.round(CHARACTER_3COL_INNER_GUTTER * scaleX);
  const panelH = Math.round(CHARACTER_3COL_PANEL_HEIGHT * scaleY);

  const totalContentW = leftW + gutterPx + centerW + gutterPx + rightW;
  const marginX = Math.max(16, Math.floor((canvasWidth - totalContentW) / 2));
  const marginY = Math.max(16, Math.floor((canvasHeight - panelH) / 2));

  const x0 = marginX;
  const x1 = x0 + leftW + gutterPx;
  const x2 = x1 + centerW + gutterPx;

  return {
    gridLayout: 'character_3col',
    cols: 3,
    rows: 1,
    canvasWidth,
    canvasHeight,
    gutterPx,
    cells: [
      {
        index: 0,
        col: 0,
        row: 0,
        x: x0,
        y: marginY,
        width: leftW,
        height: panelH,
        panelLabel: 'Left (1340×1980) · 4-View Full-Body Turnaround',
      },
      {
        index: 1,
        col: 1,
        row: 0,
        x: x1,
        y: marginY,
        width: centerW,
        height: panelH,
        panelLabel: 'Center (1052×1980) · 2×2 Facial Expression Busts',
      },
      {
        index: 2,
        col: 2,
        row: 0,
        x: x2,
        y: marginY,
        width: rightW,
        height: panelH,
        panelLabel: 'Right (1240×1980) · 8-Pose Full-Arm, Sleeve & Wrist/Hand Panel',
      },
    ],
  };
}

/**
 * Pure deterministic layout calculator for `3840x2160` (`16:9`) Pure-Artwork Master PNG grids:
 * - `1..4` plates -> balanced `2x2` grid
 * - `5..6` plates -> balanced `3x2` grid
 * Uses clean `32px` `#FAF5E8` outer margins and breathing gutters with zero borders or divider lines.
 */
export function computeMasterGridCellRects(
  plateCount: number,
  canvasWidth = FLOW_MASTER_WIDTH,
  canvasHeight = FLOW_MASTER_HEIGHT,
  gutterPx = FLOW_MASTER_GUTTER_PX,
): MasterGridLayoutPlan {
  const clampedCount = Math.max(1, Math.min(6, Math.round(plateCount)));
  const cols: 2 | 3 = clampedCount <= 4 ? 2 : 3;
  const rows: 2 = 2;
  const gridLayout: '2x2' | '3x2' = cols === 2 ? '2x2' : '3x2';

  const usableW = Math.max(cols, canvasWidth - gutterPx * (cols + 1));
  const usableH = Math.max(rows, canvasHeight - gutterPx * (rows + 1));
  const cellW = Math.floor(usableW / cols);
  const cellH = Math.floor(usableH / rows);

  const cells: MasterGridCellRect[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const index = r * cols + c;
      cells.push({
        index,
        col: c,
        row: r,
        x: gutterPx + c * (cellW + gutterPx),
        y: gutterPx + r * (cellH + gutterPx),
        width: cellW,
        height: cellH,
      });
    }
  }

  return {
    gridLayout,
    cols,
    rows,
    canvasWidth,
    canvasHeight,
    gutterPx,
    cells,
  };
}

/**
 * Detects tall vertical composite strips (`height / width > 1.35`) that Google Flow would shrink/letterbox.
 */
export function detectTallVerticalStrip(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  return height / width > FLOW_TALL_STRIP_ASPECT_THRESHOLD;
}

/**
 * Pure slice geometry for repacking a tall vertical composite strip (`height / width > 1.35`)
 * into `4` or `6` horizontal crop bands without overlapping or repeating top bands.
 */
export function computeTallVerticalStripBandRects(
  totalW: number,
  totalH: number,
  bandCount?: 4 | 6,
): StripSliceRect[] {
  const safeW = Math.max(1, Math.round(totalW));
  const safeH = Math.max(1, Math.round(totalH));
  const ratio = safeH / safeW;
  const bands: 4 | 6 = bandCount ?? (ratio > 2.4 ? 6 : 4);
  const bandH = Math.max(1, Math.floor(safeH / bands));

  const rects: StripSliceRect[] = [];
  for (let i = 0; i < bands; i += 1) {
    const sy = Math.min(safeH - 1, i * bandH);
    const sh = i === bands - 1 ? Math.max(1, safeH - sy) : Math.min(bandH, safeH - sy);
    rects.push({
      sx: 0,
      sy,
      sw: safeW,
      sh,
    });
  }
  return rects;
}

/**
 * Computes aspect-preserving centered placement of a source slice inside a Master Grid cell.
 */
export function computeCellDrawPlacement(
  cell: Pick<MasterGridCellRect, 'x' | 'y' | 'width' | 'height'>,
  sliceWidth: number,
  sliceHeight: number,
): CellDrawPlacement {
  const scale = Math.min(cell.width / sliceWidth, cell.height / sliceHeight);
  const drawW = Math.max(1, Math.round(sliceWidth * scale));
  const drawH = Math.max(1, Math.round(sliceHeight * scale));
  return {
    drawX: cell.x + Math.floor((cell.width - drawW) / 2),
    drawY: cell.y + Math.floor((cell.height - drawH) / 2),
    drawW,
    drawH,
  };
}
