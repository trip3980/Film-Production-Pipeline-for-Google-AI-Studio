// SPDX-License-Identifier: Apache-2.0
/**
 * ScriptCraft Geometry & Metrics Layer (`NoJuanNobody/scriptcraft` discipline).
 * Pure US Letter 12pt Courier metrics (`10 cpi`, `6 lpi`, `54` body lines/page)
 * with zero React, DOM, or AI dependencies.
 */

export type ScriptElementType =
  | 'scene_heading'
  | 'action'
  | 'character'
  | 'parenthetical'
  | 'dialogue'
  | 'dual_dialogue'
  | 'transition'
  | 'shot'
  | 'note';

export const US_LETTER_PAGE_WIDTH_IN = 8.5;
export const US_LETTER_PAGE_HEIGHT_IN = 11.0;
export const COURIER_PT_SIZE = 12;
export const COURIER_CPI = 10;
export const COURIER_LPI = 6;
export const BODY_LINES_PER_PAGE = 54;
export const EIGHTHS_PER_PAGE = 8;

export interface ElementLayoutMetrics {
  type: ScriptElementType;
  leftInches: number;
  rightInches: number;
  widthInches: number;
  widthChars: number;
  uppercase: boolean;
  align: 'left' | 'right';
  spaceBeforeLines: number;
}

export const SCRIPT_ELEMENT_GEOMETRY: Readonly<Record<ScriptElementType, ElementLayoutMetrics>> = {
  scene_heading: {
    type: 'scene_heading',
    leftInches: 1.5,
    rightInches: 1.0,
    widthInches: 6.0,
    widthChars: 60,
    uppercase: true,
    align: 'left',
    spaceBeforeLines: 2,
  },
  shot: {
    type: 'shot',
    leftInches: 1.5,
    rightInches: 1.0,
    widthInches: 6.0,
    widthChars: 60,
    uppercase: true,
    align: 'left',
    spaceBeforeLines: 1,
  },
  action: {
    type: 'action',
    leftInches: 1.5,
    rightInches: 1.0,
    widthInches: 6.0,
    widthChars: 60,
    uppercase: false,
    align: 'left',
    spaceBeforeLines: 1,
  },
  character: {
    type: 'character',
    leftInches: 3.7,
    rightInches: 1.0,
    widthInches: 3.8,
    widthChars: 38,
    uppercase: true,
    align: 'left',
    spaceBeforeLines: 1,
  },
  parenthetical: {
    type: 'parenthetical',
    leftInches: 3.1,
    rightInches: 2.9,
    widthInches: 2.5,
    widthChars: 25,
    uppercase: false,
    align: 'left',
    spaceBeforeLines: 0,
  },
  dialogue: {
    type: 'dialogue',
    leftInches: 2.5,
    rightInches: 2.5,
    widthInches: 3.5,
    widthChars: 35,
    uppercase: false,
    align: 'left',
    spaceBeforeLines: 0,
  },
  dual_dialogue: {
    type: 'dual_dialogue',
    leftInches: 1.5,
    rightInches: 1.0,
    widthInches: 6.0,
    widthChars: 28, // per column width in 10 cpi
    uppercase: false,
    align: 'left',
    spaceBeforeLines: 1,
  },
  transition: {
    type: 'transition',
    leftInches: 5.5,
    rightInches: 1.0,
    widthInches: 2.0,
    widthChars: 20,
    uppercase: true,
    align: 'right',
    spaceBeforeLines: 1,
  },
  note: {
    type: 'note',
    leftInches: 1.5,
    rightInches: 1.0,
    widthInches: 6.0,
    widthChars: 60,
    uppercase: false,
    align: 'left',
    spaceBeforeLines: 1,
  },
};

/**
 * Deterministically wraps text at word boundaries to `maxChars` (`10 cpi` Courier width).
 */
export function wrapTextToCharWidth(rawText: string, maxChars: number): string[] {
  const safeWidth = Math.max(12, Math.floor(maxChars));
  const inputLines = rawText.replace(/\r\n/g, '\n').split('\n');
  const wrapped: string[] = [];

  for (const line of inputLines) {
    const trimmed = line.replace(/\s+/g, ' ').trim();
    if (!trimmed) {
      wrapped.push('');
      continue;
    }

    const words = trimmed.split(' ');
    let current = '';
    for (const word of words) {
      if (!current) {
        if (word.length <= safeWidth) {
          current = word;
        } else {
          for (let i = 0; i < word.length; i += safeWidth) {
            const chunk = word.slice(i, i + safeWidth);
            if (chunk.length === safeWidth && i + safeWidth < word.length) {
              wrapped.push(chunk);
            } else {
              current = chunk;
            }
          }
        }
        continue;
      }

      if (current.length + 1 + word.length <= safeWidth) {
        current = `${current} ${word}`;
      } else {
        wrapped.push(current);
        if (word.length <= safeWidth) {
          current = word;
        } else {
          current = '';
          for (let i = 0; i < word.length; i += safeWidth) {
            const chunk = word.slice(i, i + safeWidth);
            if (chunk.length === safeWidth && i + safeWidth < word.length) {
              wrapped.push(chunk);
            } else {
              current = chunk;
            }
          }
        }
      }
    }

    if (current) {
      wrapped.push(current);
    }
  }

  return wrapped.length > 0 ? wrapped : [''];
}

/**
 * Converts a total line count inside a scene into industry script length in eighths (`>= 1`).
 */
export function computeSceneEighths(totalBodyLines: number): number {
  const safeLines = Math.max(1, Math.round(totalBodyLines));
  return Math.max(1, Math.round((safeLines / BODY_LINES_PER_PAGE) * EIGHTHS_PER_PAGE));
}

/**
 * Formats integer eighths (`3` -> `3/8 pg`, `8` -> `1 pg`, `11` -> `1 3/8 pg`).
 */
export function formatSceneEighthsLabel(eighths: number): string {
  const safe = Math.max(1, Math.round(eighths));
  const wholePages = Math.floor(safe / EIGHTHS_PER_PAGE);
  const remEighths = safe % EIGHTHS_PER_PAGE;

  if (wholePages === 0) {
    return `${remEighths}/8 pg`;
  }
  if (remEighths === 0) {
    return `${wholePages} pg`;
  }
  return `${wholePages} ${remEighths}/8 pg`;
}

/**
 * Extracts a numeric start page from fields such as `"1"`, `"2-3"`, or `"p. 14"`,
 * defaulting cleanly when unavailable.
 */
export function parseNumericStartPage(
  rawPages: string | undefined | null,
  fallbackStartPage = 1,
): number {
  if (!rawPages) return Math.max(1, Math.round(fallbackStartPage));
  const match = /(\d{1,4})/.exec(rawPages);
  if (!match) return Math.max(1, Math.round(fallbackStartPage));
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : Math.max(1, Math.round(fallbackStartPage));
}
