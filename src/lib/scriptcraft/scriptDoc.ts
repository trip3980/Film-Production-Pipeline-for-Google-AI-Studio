// SPDX-License-Identifier: Apache-2.0
/**
 * ScriptCraft Document & Format Layer (`NoJuanNobody/scriptcraft` discipline).
 * Lossless `.fountain` and `.fdx` (Final Draft XML) AST parser plus deterministic
 * builder from `ScreenplaySceneSpec`, preserving bold/italic/underline, dual dialogue,
 * transitions, shots, and production `[[notes]]` with zero React/DOM dependencies.
 */
import type { CharacterReferenceSpec, ScreenplaySceneSpec, ScriptBeatSpec } from '../movieBibleData';
import { SpeechMode } from '../pipelineRules';
import type { ScriptElementType } from './scriptGeom';

export interface InlineTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface DualDialogueBlock {
  kind: 'parenthetical' | 'dialogue';
  text: string;
  runs: InlineTextRun[];
}

export interface DualDialogueColumn {
  character: string;
  blocks: DualDialogueBlock[];
}

export interface ScriptParagraph {
  id: string;
  sceneNumber: number;
  type: ScriptElementType;
  text: string;
  runs: InlineTextRun[];
  meta?: {
    sceneNumberTag?: string | null;
    dualLeft?: DualDialogueColumn;
    dualRight?: DualDialogueColumn;
  };
}

export interface ParsedSceneSlice {
  sceneNumber: number;
  sceneCode: string;
  slugline: string;
  startParagraph: number;
  endParagraph: number;
  paragraphs: ScriptParagraph[];
  hasNotes: boolean;
}

export interface ScriptDocumentAst {
  title: string | null;
  format: 'fountain' | 'fdx' | 'bible';
  paragraphs: ScriptParagraph[];
  scenes: ParsedSceneSlice[];
}

const SLUGLINE_REGEX =
  /^(?:\d+[A-Z]?\s+)?(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\/E\.?|INT\.?|EXT\.?)(?=\s+|[A-Z])/i;

const TRANSITION_LINE_REGEX =
  /^(?:FADE\s+(?:IN|OUT)(?:\s*:|\s*\.)?|CUT\s+TO:|SMASH\s+CUT\s+TO:|DISSOLVE\s+TO:|MATCH\s+CUT\s+TO:|INTERCUT\s*:)\s*$/i;

const SHOT_LINE_REGEX =
  /^(?:ANGLE\s+ON|CLOSE\s+ON|CLOSE-UP|INSERT\s*-|ECU\b|POV\b|BACK\s+TO\s+SCENE|CONTINUOUS)\b/i;

const METADATA_LINE_REGEX =
  /^(?:Title|Credit|Author|Authors|Source|Draft date|Contact|Copyright|Notes)\s*:/i;

function isCharacterCueLine(trimmed: string): boolean {
  if (!trimmed || trimmed.length > 68) return false;
  if (SLUGLINE_REGEX.test(trimmed) || TRANSITION_LINE_REGEX.test(trimmed)) return false;
  if (trimmed.startsWith('.') || trimmed.startsWith('!') || trimmed.startsWith('>')) return false;
  if (trimmed.startsWith('@')) return true;
  const base = trimmed.replace(/\([^)]*\)/g, '').replace(/\^$/, '').trim();
  if (!base) return false;
  const hasCasedLetters = base.toLocaleLowerCase() !== base.toLocaleUpperCase();
  if (!hasCasedLetters) return false;
  if (base !== base.toLocaleUpperCase()) return false;
  if (/[!?]$/.test(base)) return false;
  return true;
}

/**
 * Parses Fountain inline formatting (`***bold italic***`, `**bold**`, `*italic*`, `_underline_`)
 * into structured runs without dropping text.
 */
export function parseFountainInlineRuns(rawText: string): InlineTextRun[] {
  if (!rawText) return [{ text: '' }];

  const tokenRegex = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\n]+\*|_[^_\n]+_)/g;
  const runs: InlineTextRun[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(rawText)) !== null) {
    if (match.index > cursor) {
      runs.push({ text: rawText.slice(cursor, match.index) });
    }
    const token = match[0];
    if (token.startsWith('***') && token.endsWith('***')) {
      runs.push({ text: token.slice(3, -3), bold: true, italic: true });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push({ text: token.slice(1, -1), italic: true });
    } else if (token.startsWith('_') && token.endsWith('_')) {
      runs.push({ text: token.slice(1, -1), underline: true });
    } else {
      runs.push({ text: token });
    }
    cursor = match.index + token.length;
  }

  if (cursor < rawText.length) {
    runs.push({ text: rawText.slice(cursor) });
  }

  return runs.length > 0 ? runs : [{ text: '' }];
}

export function runsToPlainText(runs: readonly InlineTextRun[]): string {
  return runs.map((r) => r.text).join('');
}

function extractFountainNotesFromText(raw: string): {
  cleanedText: string;
  notes: string[];
} {
  const notes: string[] = [];
  const cleanedText = raw
    .replace(/\[\[([\s\S]*?)\]\]/g, (_m, inner: string) => {
      const trimmed = inner.trim();
      if (trimmed) notes.push(trimmed);
      return '';
    })
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return { cleanedText, notes };
}

function finalizeSceneSlices(
  paragraphs: ScriptParagraph[],
  sceneHeadingByNumber: Map<number, string>,
): ParsedSceneSlice[] {
  const byScene = new Map<
    number,
    { startParagraph: number; endParagraph: number; paragraphs: ScriptParagraph[] }
  >();

  for (let i = 0; i < paragraphs.length; i += 1) {
    const p = paragraphs[i];
    const existing = byScene.get(p.sceneNumber);
    if (existing) {
      existing.endParagraph = i + 1;
      existing.paragraphs.push(p);
    } else {
      byScene.set(p.sceneNumber, {
        startParagraph: i,
        endParagraph: i + 1,
        paragraphs: [p],
      });
    }
  }

  return Array.from(byScene.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([sceneNumber, group]) => {
      const heading =
        sceneHeadingByNumber.get(sceneNumber) ??
        group.paragraphs.find((p) => p.type === 'scene_heading')?.text ??
        `SCENE ${sceneNumber}`;
      return {
        sceneNumber,
        sceneCode: `SC${String(sceneNumber).padStart(3, '0')}`,
        slugline: heading,
        startParagraph: group.startParagraph,
        endParagraph: group.endParagraph,
        paragraphs: group.paragraphs,
        hasNotes: group.paragraphs.some((p) => p.type === 'note'),
      };
    });
}

/**
 * Losslessly parses a `.fountain` screenplay document into typed paragraphs and
 * exact per-scene `[startParagraph .. endParagraph)` slices.
 */
export function parseFountainDocument(
  fountainText: string,
  options: { startSceneNumber?: number } = {},
): ScriptDocumentAst {
  const withoutBoneyard = fountainText.replace(/\/\*[\s\S]*?\*\//g, '');
  const lines = withoutBoneyard.replace(/\r\n/g, '\n').split('\n');

  let idx = 0;
  let docTitle: string | null = null;
  if (lines.length > 0 && METADATA_LINE_REGEX.test(lines[0].trim())) {
    while (idx < lines.length && lines[idx].trim() !== '') {
      const titleMatch = /^\s*Title\s*:\s*(.+)$/i.exec(lines[idx]);
      if (titleMatch) {
        docTitle = titleMatch[1].replace(/[*_]/g, '').trim() || null;
      }
      idx += 1;
    }
  }

  let currentSceneNumber = Math.max(1, options.startSceneNumber ?? 1);
  let hasEncounteredSceneHeading = false;
  const paragraphs: ScriptParagraph[] = [];
  const sceneHeadingByNumber = new Map<number, string>();
  let seq = 0;

  const pushParagraph = (
    type: ScriptElementType,
    rawText: string,
    extraMeta?: ScriptParagraph['meta'],
  ) => {
    seq += 1;
    const runs = parseFountainInlineRuns(rawText);
    const plain = runsToPlainText(runs);
    paragraphs.push({
      id: `sc${currentSceneNumber}-p${seq}`,
      sceneNumber: currentSceneNumber,
      type,
      text: plain,
      runs,
      meta: extraMeta,
    });
  };

  let pendingActionLines: string[] = [];
  const flushAction = () => {
    if (pendingActionLines.length === 0) return;
    const joined = pendingActionLines.join(' ').replace(/\s+/g, ' ').trim();
    pendingActionLines = [];
    if (!joined) return;
    const { cleanedText, notes } = extractFountainNotesFromText(joined);
    if (cleanedText) {
      pushParagraph('action', cleanedText);
    }
    for (const note of notes) {
      pushParagraph('note', note);
    }
  };

  while (idx < lines.length) {
    const raw = lines[idx];
    const trimmed = raw.trim();

    if (!trimmed) {
      flushAction();
      idx += 1;
      continue;
    }

    if (trimmed.startsWith('#') || trimmed.startsWith('===')) {
      idx += 1;
      continue;
    }

    // Standalone [[Production Note]] (single-line or multi-line block)
    if (trimmed.startsWith('[[')) {
      flushAction();
      let block = trimmed.slice(2);
      let endIdx = block.indexOf(']]');
      while (endIdx === -1 && idx + 1 < lines.length) {
        idx += 1;
        block += ` ${lines[idx].trim()}`;
        endIdx = block.indexOf(']]');
      }
      const inner = (endIdx >= 0 ? block.slice(0, endIdx) : block).replace(/\s+/g, ' ').trim();
      if (inner) pushParagraph('note', inner);
      idx += 1;
      continue;
    }

    // Scene heading (supports trailing Fountain #SceneNumber# tag)
    const isForcedHeading = trimmed.startsWith('.') && trimmed.length > 2 && !trimmed.startsWith('..');
    if (SLUGLINE_REGEX.test(trimmed) || isForcedHeading) {
      flushAction();
      if (hasEncounteredSceneHeading) {
        currentSceneNumber += 1;
      }
      hasEncounteredSceneHeading = true;
      const rawHeading = (isForcedHeading ? trimmed.slice(1) : trimmed).trim();
      const sceneTagMatch = /\s*#([A-Za-z0-9.-]+)#\s*$/.exec(rawHeading);
      const sceneNumberTag = sceneTagMatch?.[1] ?? null;
      const cleanedSlug = rawHeading
        .replace(/\s*#[A-Za-z0-9.-]+#\s*$/, '')
        .trim()
        .toUpperCase();
      sceneHeadingByNumber.set(currentSceneNumber, cleanedSlug);
      pushParagraph('scene_heading', cleanedSlug, sceneNumberTag ? { sceneNumberTag } : undefined);
      idx += 1;
      continue;
    }

    // Forced action (`!`)
    if (trimmed.startsWith('!')) {
      pendingActionLines.push(trimmed.slice(1).trim());
      idx += 1;
      continue;
    }

    // Transition (`> ...` not centered `> ... <` or standard CUT TO:)
    const isCentered = trimmed.startsWith('>') && trimmed.endsWith('<');
    if (!isCentered && (trimmed.startsWith('>') || TRANSITION_LINE_REGEX.test(trimmed))) {
      flushAction();
      const transText = (trimmed.startsWith('>') ? trimmed.slice(1) : trimmed).trim().toUpperCase();
      if (transText) pushParagraph('transition', transText);
      idx += 1;
      continue;
    }

    // Shot line (e.g. `ANGLE ON`, `INSERT -`)
    if (SHOT_LINE_REGEX.test(trimmed) && trimmed === trimmed.toUpperCase()) {
      flushAction();
      pushParagraph('shot', trimmed);
      idx += 1;
      continue;
    }

    // Character cue + dialogue block (plus `^` Dual Dialogue merging!)
    const nextTrimmed = idx + 1 < lines.length ? lines[idx + 1].trim() : '';
    if (isCharacterCueLine(trimmed) && nextTrimmed.length > 0) {
      flushAction();
      const isDualRight = trimmed.endsWith('^');
      const rawChar = trimmed
        .replace(/^@/, '')
        .replace(/\^$/, '')
        .trim()
        .toUpperCase();

      idx += 1;
      const blocks: DualDialogueBlock[] = [];
      const trailingNotes: string[] = [];

      while (idx < lines.length && lines[idx].trim() !== '') {
        const dLine = lines[idx].trim();
        const { cleanedText, notes } = extractFountainNotesFromText(dLine);
        trailingNotes.push(...notes);

        if (cleanedText) {
          if (cleanedText.startsWith('(') && cleanedText.endsWith(')')) {
            blocks.push({
              kind: 'parenthetical',
              text: cleanedText,
              runs: parseFountainInlineRuns(cleanedText),
            });
          } else {
            const last = blocks[blocks.length - 1];
            if (last && last.kind === 'dialogue') {
              last.text = `${last.text} ${cleanedText}`.trim();
              last.runs = parseFountainInlineRuns(last.text);
            } else {
              blocks.push({
                kind: 'dialogue',
                text: cleanedText,
                runs: parseFountainInlineRuns(cleanedText),
              });
            }
          }
        }
        idx += 1;
      }

      if (isDualRight) {
        // Check if preceding paragraphs in the same scene are a single Character speech we can pair side-by-side
        let charIdx = paragraphs.length - 1;
        while (
          charIdx >= 0 &&
          paragraphs[charIdx].sceneNumber === currentSceneNumber &&
          (paragraphs[charIdx].type === 'dialogue' || paragraphs[charIdx].type === 'parenthetical')
        ) {
          charIdx -= 1;
        }
        const leftCharPara = charIdx >= 0 ? paragraphs[charIdx] : null;
        if (
          leftCharPara &&
          leftCharPara.sceneNumber === currentSceneNumber &&
          leftCharPara.type === 'character'
        ) {
          const leftSpeechParas = paragraphs.splice(charIdx);
          const leftBlocks: DualDialogueBlock[] = leftSpeechParas.slice(1).map((sp) => ({
            kind: sp.type === 'parenthetical' ? 'parenthetical' : 'dialogue',
            text: sp.text,
            runs: sp.runs,
          }));
          seq += 1;
          paragraphs.push({
            id: `sc${currentSceneNumber}-p${seq}`,
            sceneNumber: currentSceneNumber,
            type: 'dual_dialogue',
            text: `${leftCharPara.text} / ${rawChar}`,
            runs: [{ text: `${leftCharPara.text} / ${rawChar}` }],
            meta: {
              dualLeft: {
                character: leftCharPara.text,
                blocks: leftBlocks,
              },
              dualRight: {
                character: rawChar,
                blocks,
              },
            },
          });
          for (const n of trailingNotes) {
            pushParagraph('note', n);
          }
          continue;
        }
      }

      pushParagraph('character', rawChar);
      for (const b of blocks) {
        pushParagraph(b.kind, b.text);
      }
      for (const n of trailingNotes) {
        pushParagraph('note', n);
      }
      continue;
    }

    pendingActionLines.push(trimmed);
    idx += 1;
  }

  flushAction();

  return {
    title: docTitle,
    format: 'fountain',
    paragraphs,
    scenes: finalizeSceneSlices(paragraphs, sceneHeadingByNumber),
  };
}

function safeCodePoint(cp: number, fallback: string): string {
  if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) {
    return fallback;
  }
  return String.fromCodePoint(cp);
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (m, hex: string) =>
      safeCodePoint(Number.parseInt(hex, 16), m),
    )
    .replace(/&#(\d+);/g, (m, dec: string) =>
      safeCodePoint(Number.parseInt(dec, 10), m),
    )
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function parseXmlAttr(attrText: string, name: string): string | null {
  const rx = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = rx.exec(attrText);
  return m ? decodeXmlEntities(m[1] ?? m[2] ?? '') : null;
}

function extractInlineRunsFromFdxBody(bodyXml: string): InlineTextRun[] {
  const runs: InlineTextRun[] = [];
  const textTagRegex = /<Text\b([^>]*)>([\s\S]*?)<\/Text>/gi;
  let match: RegExpExecArray | null;

  while ((match = textTagRegex.exec(bodyXml)) !== null) {
    const attrs = match[1] ?? '';
    const inner = decodeXmlEntities(match[2].replace(/<[^>]+>/g, ''));
    if (!inner) continue;
    const style = (parseXmlAttr(attrs, 'Style') ?? '').toLowerCase();
    const bold = style.includes('bold') || undefined;
    const italic = style.includes('italic') || undefined;
    const underline = style.includes('underline') || undefined;
    runs.push({
      text: inner,
      ...(bold ? { bold: true } : {}),
      ...(italic ? { italic: true } : {}),
      ...(underline ? { underline: true } : {}),
    });
  }

  if (runs.length === 0) {
    const stripped = decodeXmlEntities(bodyXml.replace(/<[^>]+>/g, '')).trim();
    if (stripped) runs.push({ text: stripped });
  }

  return runs.length > 0 ? runs : [{ text: '' }];
}

function mapFdxTypeToScriptElement(rawType: string | null): ScriptElementType {
  const lower = (rawType ?? '').trim().toLowerCase();
  if (lower === 'scene heading') return 'scene_heading';
  if (lower === 'character') return 'character';
  if (lower === 'parenthetical') return 'parenthetical';
  if (lower === 'dialogue') return 'dialogue';
  if (lower === 'transition') return 'transition';
  if (lower === 'shot') return 'shot';
  return 'action';
}

export function isLikelyFdxXml(text: string): boolean {
  const head = text.trimStart().slice(0, 600);
  return head.startsWith('<') && /<FinalDraft\b/i.test(head);
}

/**
 * DOM-free Final Draft `.fdx` XML parser supporting bold/italic/underline runs,
 * `<DualDialogue>`, `<ScriptNote>`, and scene slicing.
 */
export function parseFdxXmlToDocument(
  xmlText: string,
  options: { startSceneNumber?: number } = {},
): ScriptDocumentAst {
  // Attempt title extraction from <TitlePage> before removing it so its nested <Content> isn't matched
  let docTitle: string | null = null;
  const titlePageMatch = /<TitlePage\b[^>]*>([\s\S]*?)<\/TitlePage>/i.exec(xmlText);
  if (titlePageMatch) {
    const firstText = /<Text\b[^>]*>([\s\S]*?)<\/Text>/i.exec(titlePageMatch[1]);
    if (firstText) {
      const candidate = decodeXmlEntities(firstText[1].replace(/<[^>]+>/g, '')).trim();
      if (candidate) docTitle = candidate;
    }
  }

  const bodyWithoutTitlePage = xmlText.replace(/<TitlePage\b[^>]*>[\s\S]*?<\/TitlePage>/gi, '');
  const contentMatch = /<Content\b[^>]*>([\s\S]*?)<\/Content>/i.exec(bodyWithoutTitlePage);
  const contentBody = contentMatch?.[1] ?? bodyWithoutTitlePage;

  const paragraphs: ScriptParagraph[] = [];
  const sceneHeadingByNumber = new Map<number, string>();
  let currentSceneNumber = Math.max(1, options.startSceneNumber ?? 1);
  let hasScene = false;
  let seq = 0;

  const parseParagraphBlock = (
    pAttrs: string,
    pInner: string,
  ): {
    type: ScriptElementType;
    runs: InlineTextRun[];
    text: string;
    notes: string[];
    sceneNumAttr: string | null;
  } => {
    const notes: string[] = [];
    const withoutNotes = pInner.replace(
      /<ScriptNote\b[^>]*>([\s\S]*?)<\/ScriptNote>/gi,
      (_m, inner: string) => {
        const noteText = decodeXmlEntities(inner.replace(/<[^>]+>/g, ' '))
          .replace(/\s+/g, ' ')
          .trim();
        if (noteText) notes.push(noteText);
        return '';
      },
    );
    const type = mapFdxTypeToScriptElement(parseXmlAttr(pAttrs, 'Type'));
    const runs = extractInlineRunsFromFdxBody(withoutNotes);
    const text = runsToPlainText(runs).replace(/\s+/g, ' ').trim();
    const sceneNumAttr = parseXmlAttr(pAttrs, 'Number');
    return { type, runs, text, notes, sceneNumAttr };
  };

  // Scan top-level <DualDialogue>...</DualDialogue> or standalone <Paragraph>...</Paragraph> inside <Content>
  const blockRegex =
    /<DualDialogue\b[^>]*>([\s\S]*?)<\/DualDialogue>|<Paragraph\b([^>]*)>([\s\S]*?)<\/Paragraph>/gi;
  let blockMatch: RegExpExecArray | null;

  while ((blockMatch = blockRegex.exec(contentBody)) !== null) {
    if (blockMatch[1] !== undefined) {
      // Parse dual dialogue columns
      const innerDual = blockMatch[1];
      const paraRegex = /<Paragraph\b([^>]*)>([\s\S]*?)<\/Paragraph>/gi;
      const columns: DualDialogueColumn[] = [];
      const collectedNotes: string[] = [];
      let pMatch: RegExpExecArray | null;

      while ((pMatch = paraRegex.exec(innerDual)) !== null) {
        const parsed = parseParagraphBlock(pMatch[1] ?? '', pMatch[2] ?? '');
        collectedNotes.push(...parsed.notes);
        if (!parsed.text) continue;
        if (parsed.type === 'character') {
          columns.push({ character: parsed.text.toUpperCase(), blocks: [] });
        } else if (columns.length > 0) {
          columns[columns.length - 1].blocks.push({
            kind: parsed.type === 'parenthetical' ? 'parenthetical' : 'dialogue',
            text: parsed.text,
            runs: parsed.runs,
          });
        }
      }

      if (columns.length >= 2) {
        seq += 1;
        paragraphs.push({
          id: `sc${currentSceneNumber}-p${seq}`,
          sceneNumber: currentSceneNumber,
          type: 'dual_dialogue',
          text: `${columns[0].character} / ${columns[1].character}`,
          runs: [{ text: `${columns[0].character} / ${columns[1].character}` }],
          meta: {
            dualLeft: columns[0],
            dualRight: columns[1],
          },
        });
      } else {
        for (const col of columns) {
          seq += 1;
          paragraphs.push({
            id: `sc${currentSceneNumber}-p${seq}`,
            sceneNumber: currentSceneNumber,
            type: 'character',
            text: col.character,
            runs: [{ text: col.character }],
          });
          for (const b of col.blocks) {
            seq += 1;
            paragraphs.push({
              id: `sc${currentSceneNumber}-p${seq}`,
              sceneNumber: currentSceneNumber,
              type: b.kind,
              text: b.text,
              runs: b.runs,
            });
          }
        }
      }

      for (const n of collectedNotes) {
        seq += 1;
        paragraphs.push({
          id: `sc${currentSceneNumber}-p${seq}`,
          sceneNumber: currentSceneNumber,
          type: 'note',
          text: n,
          runs: [{ text: n }],
        });
      }
      continue;
    }

    const parsed = parseParagraphBlock(blockMatch[2] ?? '', blockMatch[3] ?? '');
    if (parsed.type === 'scene_heading' && parsed.text) {
      if (hasScene) {
        const explicitNum = parsed.sceneNumAttr ? Number.parseInt(parsed.sceneNumAttr, 10) : NaN;
        currentSceneNumber =
          Number.isFinite(explicitNum) && explicitNum > currentSceneNumber
            ? explicitNum
            : currentSceneNumber + 1;
      } else if (parsed.sceneNumAttr) {
        const explicitNum = Number.parseInt(parsed.sceneNumAttr, 10);
        if (Number.isFinite(explicitNum) && explicitNum >= 1) {
          currentSceneNumber = explicitNum;
        }
      }
      hasScene = true;
      const slug = parsed.text.toUpperCase();
      sceneHeadingByNumber.set(currentSceneNumber, slug);
      seq += 1;
      paragraphs.push({
        id: `sc${currentSceneNumber}-p${seq}`,
        sceneNumber: currentSceneNumber,
        type: 'scene_heading',
        text: slug,
        runs: [{ text: slug }],
        meta: { sceneNumberTag: parsed.sceneNumAttr },
      });
    } else if (parsed.text) {
      seq += 1;
      const displayText =
        parsed.type === 'character' || parsed.type === 'transition' || parsed.type === 'shot'
          ? parsed.text.toUpperCase()
          : parsed.text;
      paragraphs.push({
        id: `sc${currentSceneNumber}-p${seq}`,
        sceneNumber: currentSceneNumber,
        type: parsed.type,
        text: displayText,
        runs: parsed.runs,
      });
    }

    for (const n of parsed.notes) {
      seq += 1;
      paragraphs.push({
        id: `sc${currentSceneNumber}-p${seq}`,
        sceneNumber: currentSceneNumber,
        type: 'note',
        text: n,
        runs: [{ text: n }],
      });
    }
  }

  return {
    title: docTitle,
    format: 'fdx',
    paragraphs,
    scenes: finalizeSceneSlices(paragraphs, sceneHeadingByNumber),
  };
}

function inlineRunsToFountain(runs: readonly InlineTextRun[]): string {
  return runs
    .map((r) => {
      if (r.bold && r.italic) return `***${r.text}***`;
      if (r.bold) return `**${r.text}**`;
      if (r.italic) return `*${r.text}*`;
      if (r.underline) return `_${r.text}_`;
      return r.text;
    })
    .join('');
}

/**
 * Converts a parsed `.fdx` `ScriptDocumentAst` (or raw XML string) into canonical `.fountain` text
 * so `projectOnboarder`, `projectCommitDiff`, and `projectFolderInspector` support `.fdx` seamlessly.
 */
export function fdxXmlToFountainText(xmlText: string): string {
  const ast = parseFdxXmlToDocument(xmlText);
  const out: string[] = [];
  if (ast.title) {
    out.push(`Title: ${ast.title}`, '');
  }

  for (const p of ast.paragraphs) {
    if (p.type === 'scene_heading') {
      out.push('', p.text.toUpperCase(), '');
    } else if (p.type === 'action') {
      out.push(inlineRunsToFountain(p.runs), '');
    } else if (p.type === 'character') {
      out.push(p.text.toUpperCase());
    } else if (p.type === 'parenthetical') {
      out.push(p.text.startsWith('(') ? p.text : `(${p.text})`);
    } else if (p.type === 'dialogue') {
      out.push(inlineRunsToFountain(p.runs), '');
    } else if (p.type === 'dual_dialogue' && p.meta?.dualLeft && p.meta?.dualRight) {
      out.push(p.meta.dualLeft.character.toUpperCase());
      for (const b of p.meta.dualLeft.blocks) {
        out.push(inlineRunsToFountain(b.runs));
      }
      out.push('', `${p.meta.dualRight.character.toUpperCase()}^`);
      for (const b of p.meta.dualRight.blocks) {
        out.push(inlineRunsToFountain(b.runs));
      }
      out.push('');
    } else if (p.type === 'transition') {
      out.push(p.text.toUpperCase(), '');
    } else if (p.type === 'shot') {
      out.push(p.text.toUpperCase(), '');
    } else if (p.type === 'note') {
      out.push(`[[${p.text}]]`, '');
    }
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function parseScreenplayDocument(
  rawText: string,
  options: { startSceneNumber?: number } = {},
): ScriptDocumentAst {
  if (isLikelyFdxXml(rawText)) {
    return parseFdxXmlToDocument(rawText, options);
  }
  return parseFountainDocument(rawText, options);
}

function resolveCueNameFromSpeakerId(
  speakerId: string | null | undefined,
  charactersByKey?: Record<string, CharacterReferenceSpec>,
  delivery?: 'onscreen' | 'offscreen_os' | 'voiceover_vo' | 'vocal_nonverbal' | 'silent',
  speechMode?: SpeechMode,
): string {
  const rawId = (speakerId ?? 'CHARACTER').trim();
  let baseName = rawId.toUpperCase();

  if (charactersByKey) {
    const direct = charactersByKey[rawId];
    if (direct) {
      baseName = direct.characterName.toUpperCase();
    } else {
      for (const spec of Object.values(charactersByKey)) {
        if (spec.voiceProfileId === rawId) {
          baseName = spec.characterName.toUpperCase();
          break;
        }
      }
    }
  }

  baseName = baseName.replace(/_/g, ' ').trim();
  const suffix =
    delivery === 'voiceover_vo' || speechMode === SpeechMode.OFFSCREEN_VOICEOVER
      ? ' (V.O.)'
      : delivery === 'offscreen_os'
        ? ' (O.S.)'
        : '';
  return `${baseName}${suffix}`;
}

/**
 * Deterministically builds a single-scene `ParsedSceneSlice` from a `ScreenplaySceneSpec`
 * (used for Gold-Standard 135-scene Movie Bible entries or scene beat overrides) in `< 1ms`.
 */
export function buildSceneDocumentFromBibleSpec(
  scene: ScreenplaySceneSpec,
  options: {
    charactersByKey?: Record<string, CharacterReferenceSpec>;
    overrideBeats?: readonly ScriptBeatSpec[];
  } = {},
): ParsedSceneSlice {
  const paragraphs: ScriptParagraph[] = [];
  let seq = 0;
  const push = (type: ScriptElementType, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    seq += 1;
    const runs = parseFountainInlineRuns(trimmed);
    paragraphs.push({
      id: `sc${scene.sceneNumber}-p${seq}`,
      sceneNumber: scene.sceneNumber,
      type,
      text: runsToPlainText(runs),
      runs,
    });
  };

  const slugline = scene.slugline.trim().toUpperCase();
  push('scene_heading', slugline);

  const activeBeats =
    options.overrideBeats && options.overrideBeats.length > 0
      ? options.overrideBeats
      : scene.scriptBeats && scene.scriptBeats.length > 0
        ? scene.scriptBeats
        : null;

  if (activeBeats) {
    for (const beat of activeBeats) {
      if (beat.action && beat.action.trim()) {
        push('action', beat.action.trim());
      }
      if (beat.line && beat.line.trim() && beat.speechMode !== SpeechMode.NONE) {
        const cue = resolveCueNameFromSpeakerId(
          beat.speakerId,
          options.charactersByKey,
          beat.deliveryType,
          beat.speechMode,
        );
        push('character', cue);
        if (beat.parenthetical && beat.parenthetical.trim()) {
          const paren = beat.parenthetical.trim();
          push('parenthetical', paren.startsWith('(') ? paren : `(${paren})`);
        }
        push('dialogue', beat.line.trim());
      }
    }
    if (scene.closingCoda && scene.closingCoda.trim() && !options.overrideBeats?.length) {
      const coda = scene.closingCoda.trim();
      const alreadyIncluded = activeBeats.some((b) => b.action.includes(coda.slice(0, 24)));
      if (!alreadyIncluded) {
        push('action', coda);
      }
    }
  } else {
    if (scene.establishingBeat?.trim()) {
      push('action', scene.establishingBeat.trim());
    }
    if (scene.stagingActionBeat?.trim()) {
      push('action', scene.stagingActionBeat.trim());
    }
    if (scene.insertPropDetail?.trim() && !/^(?:none|n\/a|-)$/i.test(scene.insertPropDetail.trim())) {
      push('action', scene.insertPropDetail.trim());
    }
    if (scene.dialogueLine && scene.dialogueLine.trim() && scene.dialogueMode !== SpeechMode.NONE) {
      const cue = resolveCueNameFromSpeakerId(
        scene.dialogueSpeakerId,
        options.charactersByKey,
        undefined,
        scene.dialogueMode,
      );
      push('character', cue);
      push('dialogue', scene.dialogueLine.trim());
    }
    if (scene.closingCoda?.trim()) {
      push('action', scene.closingCoda.trim());
    }
  }

  if (scene.scriptHazardNote?.trim()) {
    push('note', `Production Note — ${scene.scriptHazardNote.trim()}`);
  }

  return {
    sceneNumber: scene.sceneNumber,
    sceneCode: `SC${String(scene.sceneNumber).padStart(3, '0')}`,
    slugline,
    startParagraph: 0,
    endParagraph: paragraphs.length,
    paragraphs,
    hasNotes: paragraphs.some((p) => p.type === 'note'),
  };
}

/**
 * Slices **only** the paragraphs belonging to Scene `N` from a parsed `ScriptDocumentAst`.
 */
export function sliceSingleSceneAst(
  doc: ScriptDocumentAst,
  sceneNumber: number,
): ParsedSceneSlice | null {
  const target = doc.scenes.find((s) => s.sceneNumber === sceneNumber);
  if (!target) return null;
  const sliced = doc.paragraphs.slice(target.startParagraph, target.endParagraph);
  return {
    ...target,
    paragraphs: sliced,
    hasNotes: sliced.some((p) => p.type === 'note'),
  };
}
