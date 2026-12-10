// SPDX-License-Identifier: Apache-2.0
/**
 * ScriptCraft Pagination Slice Layer (`NoJuanNobody/scriptcraft` discipline).
 * Formats **strictly** Scene N (`[scene.startParagraph .. scene.endParagraph)`),
 * enforces no orphaned scene headings, side-by-side dual dialogue, and automatic
 * `(MORE)` / `(CONT'D)` dialogue splits across 54-line US Letter page boundaries.
 * Zero React/DOM/AI dependencies — runs in `< 1 ms`.
 */
import type { DualDialogueColumn, InlineTextRun, ParsedSceneSlice, ScriptParagraph } from './scriptDoc';
import {
  BODY_LINES_PER_PAGE,
  SCRIPT_ELEMENT_GEOMETRY,
  type ScriptElementType,
  computeSceneEighths,
  formatSceneEighthsLabel,
  wrapTextToCharWidth,
} from './scriptGeom';

export interface LaidOutScriptItem {
  id: string;
  type: ScriptElementType | 'more_marker';
  lines: string[];
  runs: InlineTextRun[];
  spaceBeforeLines: number;
  dualLeft?: {
    character: string;
    blocks: Array<{ kind: 'parenthetical' | 'dialogue'; lines: string[]; runs: InlineTextRun[] }>;
  };
  dualRight?: {
    character: string;
    blocks: Array<{ kind: 'parenthetical' | 'dialogue'; lines: string[]; runs: InlineTextRun[] }>;
  };
}

export interface PaginatedPreviewPage {
  pageNumber: number;
  lineCount: number;
  items: LaidOutScriptItem[];
}

export interface PaginatedScenePreview {
  sceneNumber: number;
  sceneCode: string;
  slugline: string;
  startPage: number;
  pageCount: number;
  totalBodyLines: number;
  eighths: number;
  eighthsLabel: string;
  hasNotes: boolean;
  pages: PaginatedPreviewPage[];
}

function measureDualColumnLines(col: DualDialogueColumn): {
  totalLines: number;
  blocks: Array<{ kind: 'parenthetical' | 'dialogue'; lines: string[]; runs: InlineTextRun[] }>;
} {
  let totalLines = 1; // character cue line
  const maxWidth = SCRIPT_ELEMENT_GEOMETRY.dual_dialogue.widthChars;
  const blocks = col.blocks.map((b) => {
    const wrapped = wrapTextToCharWidth(
      b.text,
      b.kind === 'parenthetical' ? Math.max(18, maxWidth - 4) : maxWidth,
    );
    totalLines += wrapped.length;
    return {
      kind: b.kind,
      lines: wrapped,
      runs: b.runs,
    };
  });
  return { totalLines, blocks };
}

function ensureContdSuffix(characterCue: string): string {
  const cleaned = characterCue.trim().toUpperCase();
  if (/\(CONT'?D\)/i.test(cleaned)) return cleaned;
  return `${cleaned} (CONT'D)`;
}

function buildWrappedItem(p: ScriptParagraph, forceNoSpaceBefore = false): LaidOutScriptItem {
  const geom = SCRIPT_ELEMENT_GEOMETRY[p.type];
  if (p.type === 'dual_dialogue' && p.meta?.dualLeft && p.meta?.dualRight) {
    const leftMeasured = measureDualColumnLines(p.meta.dualLeft);
    const rightMeasured = measureDualColumnLines(p.meta.dualRight);
    return {
      id: p.id,
      type: 'dual_dialogue',
      lines: [],
      runs: p.runs,
      spaceBeforeLines: forceNoSpaceBefore ? 0 : geom.spaceBeforeLines,
      dualLeft: {
        character: p.meta.dualLeft.character,
        blocks: leftMeasured.blocks,
      },
      dualRight: {
        character: p.meta.dualRight.character,
        blocks: rightMeasured.blocks,
      },
    };
  }

  return {
    id: p.id,
    type: p.type,
    lines: wrapTextToCharWidth(p.text, geom.widthChars),
    runs: p.runs,
    spaceBeforeLines: forceNoSpaceBefore ? 0 : geom.spaceBeforeLines,
  };
}

function measureItemHeightLines(item: LaidOutScriptItem, isFirstOnPage: boolean): number {
  const spaceBefore = isFirstOnPage ? 0 : item.spaceBeforeLines;
  if (item.type === 'dual_dialogue' && item.dualLeft && item.dualRight) {
    const leftCount =
      1 + item.dualLeft.blocks.reduce((sum, b) => sum + b.lines.length, 0);
    const rightCount =
      1 + item.dualRight.blocks.reduce((sum, b) => sum + b.lines.length, 0);
    return spaceBefore + Math.max(leftCount, rightCount);
  }
  return spaceBefore + Math.max(1, item.lines.length);
}

/**
 * Formats **strictly** a single scene (`sceneSlice.paragraphs`) onto US Letter 54-line pages
 * with `(MORE)` / `(CONT'D)` dialogue splits, orphaned-heading prevention, and optional production notes.
 */
export function paginateSingleScene(
  sceneSlice: ParsedSceneSlice,
  options: {
    startPage?: number;
    showNotes?: boolean;
    linesPerPage?: number;
  } = {},
): PaginatedScenePreview {
  const startPage = Math.max(1, Math.round(options.startPage ?? 1));
  const showNotes = Boolean(options.showNotes);
  const linesPerPage = Math.max(10, Math.round(options.linesPerPage ?? BODY_LINES_PER_PAGE));

  // Slice strictly `[startParagraph .. endParagraph)` of Scene N
  const scoped = sceneSlice.paragraphs
    .filter((p) => p.sceneNumber === sceneSlice.sceneNumber)
    .filter((p) => showNotes || p.type !== 'note');

  const pages: PaginatedPreviewPage[] = [];
  let currentPageItems: LaidOutScriptItem[] = [];
  let currentLines = 0;

  const startNewPage = () => {
    pages.push({
      pageNumber: startPage + pages.length,
      lineCount: currentLines,
      items: currentPageItems,
    });
    currentPageItems = [];
    currentLines = 0;
  };

  const pushToCurrentPage = (item: LaidOutScriptItem) => {
    const isFirst = currentPageItems.length === 0;
    const adjustedItem: LaidOutScriptItem = isFirst ? { ...item, spaceBeforeLines: 0 } : item;
    const needed = measureItemHeightLines(adjustedItem, isFirst);
    currentPageItems.push(adjustedItem);
    currentLines += needed;
  };

  let idx = 0;
  while (idx < scoped.length) {
    const p = scoped[idx];

    // 1. Orphan scene_heading guard: must keep heading + at least next block together
    if (p.type === 'scene_heading') {
      const headingItem = buildWrappedItem(p);
      const nextPara = scoped[idx + 1];
      const nextItem = nextPara ? buildWrappedItem(nextPara) : null;
      const neededHeading = measureItemHeightLines(headingItem, currentPageItems.length === 0);
      const neededNext = nextItem
        ? Math.min(3, measureItemHeightLines(nextItem, false))
        : 0;

      if (
        currentPageItems.length > 0 &&
        currentLines + neededHeading + neededNext > linesPerPage
      ) {
        startNewPage();
      }
      pushToCurrentPage(headingItem);
      idx += 1;
      continue;
    }

    // 2. Character speech group (`character` + following `parenthetical`/`dialogue` blocks)
    if (p.type === 'character') {
      const speechChildren: ScriptParagraph[] = [];
      let lookAhead = idx + 1;
      while (
        lookAhead < scoped.length &&
        (scoped[lookAhead].type === 'parenthetical' || scoped[lookAhead].type === 'dialogue')
      ) {
        speechChildren.push(scoped[lookAhead]);
        lookAhead += 1;
      }

      const charItem = buildWrappedItem(p);
      const childItems = speechChildren.map((c) => buildWrappedItem(c));
      const fullHeight =
        measureItemHeightLines(charItem, currentPageItems.length === 0) +
        childItems.reduce((sum, ci) => sum + measureItemHeightLines(ci, false), 0);

      if (currentLines + fullHeight <= linesPerPage) {
        pushToCurrentPage(charItem);
        for (const ci of childItems) {
          pushToCurrentPage(ci);
        }
        idx = lookAhead;
        continue;
      }

      // Speech crosses page break: reserve 1 line for `(MORE)` if we split mid-speech
      const charNeeded = measureItemHeightLines(charItem, currentPageItems.length === 0);
      const minFitForSplit = charNeeded + 2 + 1; // cue + at least 2 speech lines + (MORE)
      if (currentPageItems.length > 0 && currentLines + minFitForSplit > linesPerPage) {
        // Too close to bottom — push entire speech cue onto the next page cleanly
        startNewPage();
        if (measureItemHeightLines(charItem, true) + childItems.reduce((s, c) => s + measureItemHeightLines(c, false), 0) <= linesPerPage) {
          pushToCurrentPage(charItem);
          for (const ci of childItems) {
            pushToCurrentPage(ci);
          }
          idx = lookAhead;
          continue;
        }
      }

      // Split across 54-line boundary with `(MORE)` and `(CONT'D)`
      pushToCurrentPage(charItem);
      let firstChunkEmitted = true;
      for (const ci of childItems) {
        let remainingLines = [...ci.lines];
        while (remainingLines.length > 0) {
          const availableForSpeech = linesPerPage - currentLines - 1; // leave 1 line for (MORE)
          if (availableForSpeech >= remainingLines.length && currentLines + remainingLines.length <= linesPerPage) {
            pushToCurrentPage({
              ...ci,
              id: firstChunkEmitted ? ci.id : `${ci.id}-tail-${pages.length}`,
              lines: remainingLines,
              runs: firstChunkEmitted ? ci.runs : [{ text: remainingLines.join(' ') }],
              spaceBeforeLines: 0,
            });
            remainingLines = [];
            break;
          }

          if (availableForSpeech < 1) {
            // Emit `(MORE)` only if we have spoken lines on this page; start next page with `(CONT'D)`
            if (currentPageItems.some((it) => it.type === 'dialogue')) {
              pushToCurrentPage({
                id: `${p.id}-more-${pages.length}`,
                type: 'more_marker',
                lines: ['(MORE)'],
                runs: [{ text: '(MORE)' }],
                spaceBeforeLines: 0,
              });
            }
            startNewPage();
            pushToCurrentPage({
              id: `${p.id}-contd-${pages.length}`,
              type: 'character',
              lines: [ensureContdSuffix(p.text)],
              runs: [{ text: ensureContdSuffix(p.text) }],
              spaceBeforeLines: 0,
            });
            firstChunkEmitted = false;
            continue;
          }

          const headLines = remainingLines.slice(0, availableForSpeech);
          const tailLines = remainingLines.slice(availableForSpeech);
          pushToCurrentPage({
            ...ci,
            id: firstChunkEmitted ? ci.id : `${ci.id}-cont-${pages.length}`,
            lines: headLines,
            runs: [{ text: headLines.join(' ') }],
            spaceBeforeLines: 0,
          });
          if (tailLines.length > 0) {
            pushToCurrentPage({
              id: `${p.id}-more-${pages.length}`,
              type: 'more_marker',
              lines: ['(MORE)'],
              runs: [{ text: '(MORE)' }],
              spaceBeforeLines: 0,
            });
            startNewPage();
            pushToCurrentPage({
              id: `${p.id}-contd-${pages.length}`,
              type: 'character',
              lines: [ensureContdSuffix(p.text)],
              runs: [{ text: ensureContdSuffix(p.text) }],
              spaceBeforeLines: 0,
            });
          }
          remainingLines = tailLines;
          firstChunkEmitted = false;
        }
      }

      idx = lookAhead;
      continue;
    }

    // 3. Regular paragraph (`action`, `dual_dialogue`, `transition`, `shot`, `note`, orphan `dialogue`)
    const item = buildWrappedItem(p);
    const needed = measureItemHeightLines(item, currentPageItems.length === 0);
    if (currentPageItems.length > 0 && currentLines + needed > linesPerPage) {
      startNewPage();
    }
    pushToCurrentPage(item);
    idx += 1;
  }

  if (currentPageItems.length > 0 || pages.length === 0) {
    pages.push({
      pageNumber: startPage + pages.length,
      lineCount: currentLines,
      items: currentPageItems,
    });
  }

  const totalBodyLines = pages.reduce((sum, pg) => sum + pg.lineCount, 0);
  const eighths = computeSceneEighths(totalBodyLines);

  return {
    sceneNumber: sceneSlice.sceneNumber,
    sceneCode: sceneSlice.sceneCode,
    slugline: sceneSlice.slugline,
    startPage,
    pageCount: pages.length,
    totalBodyLines,
    eighths,
    eighthsLabel: formatSceneEighthsLabel(eighths),
    hasNotes: sceneSlice.hasNotes,
    pages,
  };
}

/**
 * Formats a paginated single-scene preview into clean US Letter Courier plain text
 * suitable for clipboard sides or voiceover scratch sheets.
 */
export function formatPaginatedScenePreviewAsText(preview: PaginatedScenePreview): string {
  const blocks: string[] = [];

  for (const page of preview.pages) {
    const pageLines: string[] = [`${preview.sceneCode} ONLY — p. ${page.pageNumber} (${preview.eighthsLabel})`, ''];
    for (let idx = 0; idx < page.items.length; idx += 1) {
      const item = page.items[idx]!;
      if (idx > 0 && item.spaceBeforeLines > 0) {
        for (let b = 0; b < item.spaceBeforeLines; b += 1) {
          pageLines.push('');
        }
      }

      if (item.type === 'scene_heading' || item.type === 'shot') {
        for (const l of item.lines) pageLines.push(l.toUpperCase());
      } else if (item.type === 'action') {
        for (const l of item.lines) pageLines.push(l);
      } else if (item.type === 'character') {
        for (const l of item.lines) pageLines.push(`${' '.repeat(22)}${l.toUpperCase()}`);
      } else if (item.type === 'parenthetical') {
        for (const l of item.lines) pageLines.push(`${' '.repeat(16)}${l}`);
      } else if (item.type === 'dialogue') {
        for (const l of item.lines) pageLines.push(`${' '.repeat(10)}${l}`);
      } else if (item.type === 'more_marker') {
        pageLines.push(`${' '.repeat(22)}(MORE)`);
      } else if (item.type === 'transition') {
        for (const l of item.lines) pageLines.push(`${' '.repeat(44)}${l.toUpperCase()}`);
      } else if (item.type === 'note') {
        pageLines.push(`[[${item.lines.join(' ')}]]`);
      } else if (item.type === 'dual_dialogue' && item.dualLeft && item.dualRight) {
        const formatCol = (col: NonNullable<typeof item.dualLeft>): string[] => {
          const colOut: string[] = [`      ${col.character.toUpperCase()}`];
          for (const b of col.blocks) {
            for (const l of b.lines) {
              colOut.push(b.kind === 'parenthetical' ? `  ${l}` : l);
            }
          }
          return colOut;
        };
        const leftCol = formatCol(item.dualLeft);
        const rightCol = formatCol(item.dualRight);
        const maxRows = Math.max(leftCol.length, rightCol.length);
        for (let r = 0; r < maxRows; r += 1) {
          const left = (leftCol[r] ?? '').padEnd(32, ' ');
          const right = rightCol[r] ?? '';
          pageLines.push(`${left}${right}`.trimEnd());
        }
      }
    }
    blocks.push(pageLines.join('\n').trimEnd());
  }

  return blocks.join('\n\n---\n\n');
}
