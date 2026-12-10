// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { canRestoreFocusedElement } from '../hooks/useModalFocusRestore';
import {
  CHARACTER_3COL_CENTER_WIDTH,
  CHARACTER_3COL_LEFT_WIDTH,
  CHARACTER_3COL_PANEL_HEIGHT,
  CHARACTER_3COL_RIGHT_WIDTH,
  FLOW_MASTER_HEIGHT,
  FLOW_MASTER_WIDTH,
  computeCellDrawPlacement,
  computeCharacter3ColRects,
} from './flowMasterLayout';
import { canUseOffscreenMasterWorker } from './flowMasterSheetEngine';

describe('flowMasterLayout & modal focus restoration', () => {
  it('computes exact 3-column human character geometry (72 + 1340 + 32 + 1052 + 32 + 1240 + 72 = 3840)', () => {
    const plan = computeCharacter3ColRects();
    expect(plan.gridLayout).toBe('character_3col');
    expect(plan.cols).toBe(3);
    expect(plan.rows).toBe(1);
    expect(plan.canvasWidth).toBe(FLOW_MASTER_WIDTH);
    expect(plan.canvasHeight).toBe(FLOW_MASTER_HEIGHT);
    expect(plan.cells).toHaveLength(3);

    expect(plan.cells[0]).toMatchObject({
      x: 72,
      y: 90,
      width: CHARACTER_3COL_LEFT_WIDTH,
      height: CHARACTER_3COL_PANEL_HEIGHT,
    });
    expect(plan.cells[1]).toMatchObject({
      x: 72 + 1340 + 32,
      y: 90,
      width: CHARACTER_3COL_CENTER_WIDTH,
      height: CHARACTER_3COL_PANEL_HEIGHT,
    });
    expect(plan.cells[2]).toMatchObject({
      x: 72 + 1340 + 32 + 1052 + 32,
      y: 90,
      width: CHARACTER_3COL_RIGHT_WIDTH,
      height: CHARACTER_3COL_PANEL_HEIGHT,
    });
  });

  it('centers source slices cleanly without distortion via computeCellDrawPlacement', () => {
    const cell = { x: 100, y: 200, width: 1000, height: 800 };

    // Wide source: constrained by cell width (scale = 0.5) -> 1000 x 500 centered vertically
    const wide = computeCellDrawPlacement(cell, 2000, 1000);
    expect(wide).toEqual({
      drawW: 1000,
      drawH: 500,
      drawX: 100,
      drawY: 350,
    });

    // Tall source: constrained by cell height (scale = 0.4) -> 400 x 800 centered horizontally
    const tall = computeCellDrawPlacement(cell, 1000, 2000);
    expect(tall).toEqual({
      drawW: 400,
      drawH: 800,
      drawX: 400,
      drawY: 200,
    });
  });

  it('reports OffscreenCanvas worker unavailable safely in non-DOM test runtimes', () => {
    expect(canUseOffscreenMasterWorker()).toBe(false);
  });

  it('guards focus restoration cleanly against missing or detached DOM elements', () => {
    expect(canRestoreFocusedElement(null)).toBe(false);
    expect(canRestoreFocusedElement(undefined)).toBe(false);
    expect(canRestoreFocusedElement({ isConnected: false, focus: () => {} })).toBe(false);
    expect(canRestoreFocusedElement({ isConnected: true, focus: () => {} })).toBe(true);
  });
});
