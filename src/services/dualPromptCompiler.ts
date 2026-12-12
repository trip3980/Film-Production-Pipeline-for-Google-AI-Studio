// SPDX-License-Identifier: Apache-2.0
import type {
  BlenderCamId,
  BlenderCameraRigMode,
  BlenderPrevizSections,
  BlenderSceneStageSpec,
  BoundFlowReferenceSlot,
  BubbleAuthorityMode,
  ChunkedDualCompileProgress,
  DialogueDeliveryType,
  DualCompiledScenePrompts,
  DualCompiledShotPrompts,
  LightingClock,
  PromptBubble,
  RenderSafetyIssue,
  RenderSafetyReport,
  ShotDialogueLine,
  ShotPlainStagingGuide,
  VoiceoverFlowMode,
} from '../types/promptBubbles';
import {
  ALL_CATALOG_BUBBLES,
  FILM_DISCIPLINE_REGISTRY,
  filmDisciplineToBubble,
  findFilmDiscipline,
  matchFilmDisciplinesForScene,
} from './bubbleCatalog';
import {
  assignSceneMasterCameraPoolAndTimeline,
  buildBlenderSceneStageSpec,
  formatFrameWindowLabel,
  normalizeWorldLocationIdentity,
  padFrame4,
  resolveCanonicalFocalMm,
  stripConflictingFocalLengths,
  stripHardcodedFrameBoilerplate,
} from './blenderPrevizCompiler';
import { buildMasterSheetViewSelectionClause } from './flowMasterSheetEngine';
import { prettifySlugLabelIfNeeded } from './plateAutoMatcher';
import { craftAiCore, Type } from '../craft/craftAiCore';
import {
  buildPopulationLockClause,
  buildTurnaroundAntiCloningClause,
  isPetCharacter,
  prefixCharacterNamesWithGenderAge,
  resolveCharacterGenderAgeProfile,
  resolveShotVisiblePopulation,
  rewriteBareHandInsertMentions,
  stripZeroPersonLipAndVisibleCharPhrases,
} from '../lib/characterIdentityRegistry';
import {
  pyLiteral,
  sanitizeBlenderIdent,
  sanitizePyDocComment,
} from '../utils/exportSafe';
import {
  secondsToFrames24,
  toWholeCutSeconds,
  toWholeTotalSeconds,
} from '../utils/rationalTime';

export { toWholeCutSeconds, toWholeTotalSeconds } from '../utils/rationalTime';

export type DualFlowGenerationMode = 'OMNI_FLASH_15S_720P' | 'VEO_31_8S_EXTEND';

export type DualSpeechMode = 'none' | 'onscreen_lip_sync' | 'offscreen_voiceover';

export interface DualCompileShotInput {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  title: string;
  slugline: string;
  era: string;
  locationName?: string;
  visualStylePreset?: string;
  cameraLockPreset?: string;
  customStyleNotes?: string;
  flowMode?: DualFlowGenerationMode;
  durationSec?: number;
  totalDurationSec?: number | null;
  lensMm: string;
  shotScaleLabel: string;
  compositionLabel: string;
  trackRole?: 'V1_PRIMARY' | 'V2_CUTAWAY';
  characterHandle?: `@${string}` | null;
  characterLabel?: string | null;
  characterKey?: string | null;
  characterVisualDescriptor?: string | null;
  isDrawingOrHandInsert?: boolean;
  fallbackHandOwner?: {
    handle?: `@${string}` | null;
    label?: string | null;
    characterKey?: string | null;
  } | null;
  sceneHandles?: `@${string}`[];
  sceneLabels?: string[];
  ensembleCastLabels?: string[];
  settleBeat0to2s: string;
  coreActionBeat2to13s: string;
  landingHold13to15s: string;
  speechMode: DualSpeechMode | string;
  deliveryType?: DialogueDeliveryType;
  voFlowMode?: VoiceoverFlowMode;
  dialogueLines?: ShotDialogueLine[];
  speakerHandle?: `@${string}` | null;
  speakerDisplayName?: string | null;
  spokenDialogue?: string | null;
  dialogueTone?: string | null;
  closedMouthOnVoiceover: boolean;
  voiceoverEditorialLine?: string | null;
  voiceoverSpeakerName?: string | null;
  isChairFreePov?: boolean;
  painterlyNonGibberishPrintLock?: boolean;
  eyelineLock?: 'looking screen-left' | 'looking screen-right' | null;
  freddieWatchAllowed?: boolean;
  hasFreddieInShot?: boolean;
  isNocturnal?: boolean;
  pacingMode?: string;
  bubbles?: PromptBubble[];
  hasArtistEdits?: boolean;
  flowReferenceSlots?: BoundFlowReferenceSlot[];
  stagingGuide?: ShotPlainStagingGuide;
  // Tier 2 & 3 3D Previz Assignment Metadata (populated deterministically when scene pool runs)
  blenderCamId?: BlenderCamId;
  canonicalFocalMm?: number;
  isReusedCam?: boolean;
  reusedCamFromShotId?: string | null;
  sceneTimelineStartFrame24?: number;
  sceneTimelineEndFrame24?: number;
  worldHandle?: `@${string}`;
  worldCollectionName?: string;
  worldLightingLabel?: string;
}

export interface SixShotBatchRange {
  batchIndex: number;
  startShotNumber: number; // 1-indexed inclusive
  endShotNumber: number;   // 1-indexed inclusive
  label: string;           // e.g. "Batch 1 (1–6)"
}

/**
 * Computes 6-shot continuity batches whenever a scene has > 7 shots.
 * Scenes with <= 7 shots fit cleanly in a single scene packet and return `[]`.
 */
export function computeSixShotBatchRanges(totalShots: number): SixShotBatchRange[] {
  if (totalShots <= 7) return [];
  const batches: SixShotBatchRange[] = [];
  let batchIndex = 1;
  for (let start = 1; start <= totalShots; start += 6) {
    const end = Math.min(totalShots, start + 5);
    batches.push({
      batchIndex,
      startShotNumber: start,
      endShotNumber: end,
      label: `Batch ${batchIndex} (${start}–${end})`,
    });
    batchIndex += 1;
  }
  return batches;
}

export interface CutMatchedShotTiming {
  editorialDurationSec: number;
  editorialFrames24: number;
  leadInSec: 1;
  leadOutSec: 1;
  leadInFrames24: 24;
  leadOutFrames24: 24;
  coreStartSec: 1;
  coreEndSec: number;
  dailyTotalDurationSec: number;
  dailyTotalFrames24: number;
  inFrame24: 24;
  outFrame24: number;
  needsVeoExtend: boolean;
  veoBaseDurationSec: number;
  veoExtendDurationSec: number;
}

/**
 * Formats seconds cleanly as whole integers for Flow prompts and headers (e.g. `1`, `5`, `7`, `8`).
 */
export function formatDurationSecCompact(sec: number): string {
  if (!Number.isFinite(sec)) return '5';
  if (Math.abs(sec - Math.round(sec)) < 1e-6) {
    return String(Math.round(sec));
  }
  return String(Number(sec.toFixed(2)));
}

/**
 * Computes whole-second cut-matched clip duration + 1s lead-in / 1s lead-out handles at 24.000 fps:
 * - `editorialDurationSec = toWholeCutSeconds(rawEditorialDurationSec, 2, 13)`
 * - `editorialFrames24 = editorialDurationSec * 24`
 * - `dailyTotalDurationSec = editorialDurationSec + 2`
 * - `dailyTotalFrames24 = (editorialDurationSec + 2) * 24`
 * - `inFrame24 = 24` (`1s`), `outFrame24 = 24 + editorialFrames24` (`1s + cutSec`)
 * - Credit-saving Veo Extend rule: `needsVeoExtend = dailyTotalDurationSec > 8`
 */
export function computeCutMatchedDurationTiming(
  rawEditorialDurationSec: number,
  rawTotalDurationSec?: number | null,
): CutMatchedShotTiming {
  const resolvedCutSec =
    typeof rawTotalDurationSec === 'number' &&
    Number.isFinite(rawTotalDurationSec) &&
    rawTotalDurationSec > 0
      ? toWholeTotalSeconds(rawTotalDurationSec, 4, 15) - 2
      : rawEditorialDurationSec;
  const editorialDurationSec = toWholeCutSeconds(resolvedCutSec, 2, 13);
  const editorialFrames24 = editorialDurationSec * 24;
  const leadInSec = 1 as const;
  const leadOutSec = 1 as const;
  const leadInFrames24 = 24 as const;
  const leadOutFrames24 = 24 as const;
  const coreEndSec = leadInSec + editorialDurationSec;
  const dailyTotalDurationSec = editorialDurationSec + leadInSec + leadOutSec;
  const dailyTotalFrames24 = editorialFrames24 + leadInFrames24 + leadOutFrames24;
  const inFrame24 = leadInFrames24;
  const outFrame24 = inFrame24 + editorialFrames24;
  const needsVeoExtend = dailyTotalDurationSec > 8;
  const veoBaseDurationSec = needsVeoExtend ? 8 : dailyTotalDurationSec;
  const veoExtendDurationSec = needsVeoExtend ? dailyTotalDurationSec - 8 : 0;

  return {
    editorialDurationSec,
    editorialFrames24,
    leadInSec,
    leadOutSec,
    leadInFrames24,
    leadOutFrames24,
    coreStartSec: 1,
    coreEndSec,
    dailyTotalDurationSec,
    dailyTotalFrames24,
    inFrame24,
    outFrame24,
    needsVeoExtend,
    veoBaseDurationSec,
    veoExtendDurationSec,
  };
}

/**
 * Formats an `@Handle` into its canonical Google Flow Image Plate filename (`.png` / `.jpg` / `.webp`).
 * Google Flow strictly accepts image files as Ingredients — never `.pdf` documents.
 */
export function handleToImagePlateFilename(
  handle: string,
  ext: 'png' | 'jpg' | 'webp' = 'png',
): string {
  const stem = handle.replace(/^@+/, '').replace(/[^A-Za-z0-9_-]/g, '').trim() || 'Reference_Plate_01';
  return `${stem}.${ext}`;
}

/**
 * Strips raw folder paths, `.png`/`.jpg`/`.webp` filenames, and `@Handle` code tokens from
 * prose so editable prompt boxes contain 100% pure plain-English filmmaking direction and dialogue.
 */
export function stripPlateFilenamesAndHandlesFromProse(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/Attach\s+Image\s+Plates\s*\([^)]*\)\s*:\s*/gi, '')
        .replace(/(?:[A-Za-z0-9_.-]+[/\\])+[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|pdf)\b/gi, '')
        .replace(/\b[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|pdf)\b/gi, '')
        .replace(/@[A-Za-z0-9_]+/g, '')
        .replace(/\bUse\s+(?:and\s+)*strictly\s+for\s+single-character\s+identity/gi, 'Use the attached character reference sheet strictly for single-character identity')
        .replace(/\(\s*,+\s*\)/g, '')
        .replace(/\(\s*\)/g, '')
        .replace(/\s+,/g, ',')
        .replace(/[ \t]{2,}/g, ' ')
        .trim(),
    )
    .filter((line) => line.length > 0)
    .join('\n');
}

/**
 * Deterministically formats the copy-time `@Plate` reference header line (`<= 3` slots + `#FAF5E8`
 * interior cabin window-compositing cue when applicable) with `0` AI calls.
 */
export function buildCopyTimePlateHeaderLine(
  slots: readonly BoundFlowReferenceSlot[],
  windowCompositingCue?: string | null,
): string {
  if (slots.length === 0) return '';
  const capped = slots.slice(0, 3);
  const slotItems = capped.map(
    (sl) =>
      `Slot ${sl.slotNumber} ${sl.handle} (${sl.humanDisplayBadge} — ${sl.resolvedAngleCue})`,
  );
  const winCue =
    windowCompositingCue ??
    capped.find((s) => s.windowCompositingCue)?.windowCompositingCue ??
    null;
  const winTail = winCue ? ` ${winCue}` : '';
  return `REFERENCE PLATES (MAX 3): ${slotItems.join(' · ')}.${winTail}`;
}

/**
 * Retired foley generator (Hard Rule 1 — `PURE_VIDEO_AND_DRY_DIALOGUE_ONLY`):
 * Kept exported for backward call-site compatibility, returning strict pure silent video discipline.
 */
export function deriveConcreteActionFoley(_actionText: string): string {
  return 'Pure silent video output only with zero sound effects and zero ambient foley';
}

export interface DualCompileSceneInput {
  sceneNumber: number;
  sceneCode: string;
  slugline: string;
  title: string;
  era: string;
  pacingMode?: string;
  flowMode?: DualFlowGenerationMode;
  sceneBubbles?: PromptBubble[];
  shots: DualCompileShotInput[];
}

const CONTRACTION_RULES: Array<[RegExp, string]> = [
  [/\bhe's\s+got\b/gi, 'he has got'],
  [/\bshe's\s+got\b/gi, 'she has got'],
  [/\bit's\s+got\b/gi, 'it has got'],
  [/\bwon't\b/gi, 'will not'],
  [/\bcan't\b/gi, 'cannot'],
  [/\bshan't\b/gi, 'shall not'],
  [/\bain't\b/gi, 'is not'],
  [/\blet's\b/gi, 'let us'],
  [/\bit's\b/gi, 'it is'],
  [/\bthat's\b/gi, 'that is'],
  [/\bthere's\b/gi, 'there is'],
  [/\bhere's\b/gi, 'here is'],
  [/\bwhat's\b/gi, 'what is'],
  [/\bwho's\b/gi, 'who is'],
  [/\bI'm\b/g, 'I am'],
  [/\bi'm\b/g, 'I am'],
  [/(\b[A-Za-z]+)n't\b/g, '$1 not'],
  [/(\b[A-Za-z]+)'re\b/g, '$1 are'],
  [/(\b[A-Za-z]+)'ve\b/g, '$1 have'],
  [/(\b[A-Za-z]+)'ll\b/g, '$1 will'],
  [/(\b[A-Za-z]+)'d\b/g, '$1 would'],
];

const SINGLE_COMMON_WORD_TITLES = new Set(['blow', 'casino', 'juno', 'memento']);

const COPYRIGHTED_FILM_TITLE_REGEXES: ReadonlyArray<RegExp> = FILM_DISCIPLINE_REGISTRY.map(
  (spec) => {
    const baseTitle = spec.filmTitleYear.replace(/\s*\(\d{4}\)\s*$/, '').trim();
    const escaped = baseTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (SINGLE_COMMON_WORD_TITLES.has(baseTitle.toLowerCase())) {
      return new RegExp(
        `(?:\\b${escaped}\\s*\\(\\d{4}\\)|\\b(?:like|style\\s+of|film|movie)\\s+${escaped}\\b)`,
        'gi',
      );
    }
    return new RegExp(`\\b${escaped}(?:\\s*\\(\\d{4}\\))?`, 'gi');
  },
);

export const BLENDER_3D_LEAK_REGEX =
  /(?:\b(?:blender|higgsfield|greybox|graybox|low-poly|low\s+poly|armature|bone[- ]rig|bone\s+socket|jaw\s+bone|fbx|glb|gltf|uv\s+bounding|mesh\s+collider|viewport|mannequin\s+rig|primitive\s+box|3d\s+blockout|f(?:0\d{2}|1\d{2}|2\d{2}|3\d{2}))\b[\s,]*)+/gi;

export const PAINT_2D_LEAK_REGEX =
  /\b(?:watercolor[- ]gouache|poster[- ]color|watercolor|gouache|cel[- ]shaded|cel\s+ink|dry[- ]brush|brushwork|2d\s+multiplane|2d\s+cel|hand[- ]drawn\s+2d|hand[- ]painted|ink\s+linework|tonal\s+charcoal\s+washes)\b/gi;

const MULTI_CAMERA_OR_SPEED_REGEX =
  /\b(?:cut\s+to\s+close[- ]?up|cut\s+to\s+wide|camera\s+jumps|whip[- ]?pan|slow[- ]?motion|0\.5x|0\.25x|2x\s+speed|4x\s+speed|timelapse|time[- ]lapse|split[- ]?screen|dolly\s+zoom)\b/gi;

const NEGATIVE_PHRASE_REWRITES: Array<[RegExp, string]> = [
  [
    /\b(?:no|without\s+a?|zero)\s+(?:wrist)?watch(?:es)?(?:\s+on\s+(?:his|her|the)?\s*wrist)?\b/gi,
    'bare watchless left wrist',
  ],
  [
    /\bdo(?:n't| not)\s+wear\s+a?\s*(?:wrist)?watch\b/gi,
    'bare watchless left wrist',
  ],
  [
    /\b(?:zero|no)\s+(?:legible\s+)?(?:printed\s+)?(?:text|words|letters|gibberish)(?:\s+on\s+(?:desk|paper|signs?))?\b/gi,
    'blank painterly tonal surfaces',
  ],
  [/\bdo(?:n't| not)\s+write\s+(?:words|text|letters)\b/gi, 'keep paper surfaces painterly and blank'],
  [/\b(?:do not|don't|never)\s+move\b/gi, 'poised in calm composed stillness'],
  [/\bwithout\s+smiling\b|\bno\s+smile\b|\bdo not\s+smile\b/gi, 'neutral serene facial expression'],
  [/\bno\s+crying\b|\bdo not\s+cry\b/gi, 'steady dry eyes in quiet composure'],
  [/\bno\s+slow[- ]?motion(?:\s+stretching)?\b|\bzero\s+slow[- ]?motion(?:\s+stretching)?\b/gi, 'steady 1.0x real-time motion'],
  [/\bno\s+(?:camera\s+)?pan\b|\bzero\s+pan\b/gi, 'locked horizon stand'],
  [/\bno\s+zoom\b|\bzero\s+zoom\b/gi, 'fixed prime focal length'],
  [/\bzero\s+(?:3d\s+)?parallax\b|\bzero\s+tilt\b|\bzero\s+rack\s+focus\b|\bzero\s+pixel\s+drift\b/gi, 'steady spatial alignment'],
  [/\bzero\s+background\s+(?:musical\s+)?score\b|\bno\s+background\s+musical\s+score\b/gi, 'pure dry isolated audio discipline'],
  [/\bzero\s+spoken\s+dialogue\b|\bno\s+spoken\s+dialogue\b/gi, 'silent closed-lip repose'],
  [/\bzero\s+human\s+(?:figures|characters)\s+in\s+frame\b/gi, 'empty architectural plate'],
  [/\bzero\s+empty[- ]chair\s+continuity\s+mismatch\b/gi, 'clear unobstructed sightline'],
  [/\bzero\s+frantic\s+scribbling\b|\bzero\s+prop\s+snap[- ]?back\b/gi, 'deliberate resting hand follow-through'],
  [/\bzero\s+unprompted\s+vocal\s+sighs\b/gi, 'relaxed silent breath'],
];

const CLOSED_LIP_CONFLICT_REGEX =
  /\b(?:mouth\s+opens?\s+to\s+speak|lips\s+part(?:ing)?\s+to\s+speak|speaking\s+aloud|speaks\s+aloud)\b/gi;

function findCatalogBubble(id: string): PromptBubble | undefined {
  return ALL_CATALOG_BUBBLES.find((b) => b.id === id);
}

export function countWords(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

export function extractEraYear(era: string): string {
  const m = /\b(18\d{2}|19\d{2}|20\d{2})\b/.exec(era);
  return m ? m[1] : '1981';
}

/**
 * Strips quotation marks and contractions cleanly so Google Flow never renders burned-in subtitle cards.
 */
export function sanitizeQuoteFreeDialogue(rawDialogue: string): {
  cleaned: string;
  hadQuotes: boolean;
} {
  const hadQuotes = /["'“”‘’]/.test(rawDialogue);
  let text = rawDialogue
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .trim();

  for (const [pat, rep] of CONTRACTION_RULES) {
    text = text.replace(pat, rep);
  }
  text = text
    .replace(/["'“”‘’{}\[\]`]/g, '')
    .replace(/\s+--\s+/g, ', ')
    .replace(/--/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  return { cleaned: text, hadQuotes };
}

/**
 * Splits over-length spoken dialogue into natural clause/sentence chunks capped at `maxWords`.
 */
export function splitSpokenDialogueForWordCap(
  cleanedDialogue: string,
  maxWords: number,
): string[] {
  const totalWords = countWords(cleanedDialogue);
  if (totalWords === 0) return [];
  if (totalWords <= maxWords) return [cleanedDialogue];

  const clauses =
    cleanedDialogue
      .match(/[^.!?;,]+[.!?;,]?(?:\s+|$)/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? [cleanedDialogue];

  const segments: string[] = [];
  let bucket: string[] = [];
  let bucketCount = 0;

  for (const clause of clauses) {
    const cw = countWords(clause);
    if (cw > maxWords) {
      if (bucket.length > 0) {
        segments.push(bucket.join(' ').trim());
        bucket = [];
        bucketCount = 0;
      }
      const words = clause.split(/\s+/);
      for (let i = 0; i < words.length; i += maxWords) {
        segments.push(words.slice(i, i + maxWords).join(' '));
      }
      continue;
    }

    if (bucketCount + cw > maxWords && bucket.length > 0) {
      segments.push(bucket.join(' ').trim());
      bucket = [clause];
      bucketCount = cw;
    } else {
      bucket.push(clause);
      bucketCount += cw;
    }
  }
  if (bucket.length > 0) {
    segments.push(bucket.join(' ').trim());
  }
  return segments;
}

export function stripFlowForbiddenTokens(raw: string): {
  text: string;
  removedTitle: boolean;
  removed3d: boolean;
} {
  let out = (raw ?? '').replace(/[{}\[\]`]/g, '');
  let removedTitle = false;
  let removed3d = false;

  for (const titleRx of COPYRIGHTED_FILM_TITLE_REGEXES) {
    titleRx.lastIndex = 0;
    if (titleRx.test(out)) {
      removedTitle = true;
      titleRx.lastIndex = 0;
      out = out.replace(titleRx, 'theatrical cinema discipline');
    }
  }

  BLENDER_3D_LEAK_REGEX.lastIndex = 0;
  if (BLENDER_3D_LEAK_REGEX.test(out)) {
    removed3d = true;
    BLENDER_3D_LEAK_REGEX.lastIndex = 0;
    out = out.replace(BLENDER_3D_LEAK_REGEX, 'architectural spatial blocking ');
  }

  return {
    text: out.replace(/\s+/g, ' ').trim(),
    removedTitle,
    removed3d,
  };
}

export function strip2DPaintForBlender(raw: string): string {
  PAINT_2D_LEAK_REGEX.lastIndex = 0;
  return raw
    .replace(PAINT_2D_LEAK_REGEX, 'clean matte primitive surface')
    .replace(/[{}\[\]`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function rewriteNegativeTokensAffirmatively(raw: string): {
  text: string;
  rewroteNegative: boolean;
} {
  let out = raw;
  let rewroteNegative = false;
  for (const [rx, rep] of NEGATIVE_PHRASE_REWRITES) {
    rx.lastIndex = 0;
    if (rx.test(out)) {
      rewroteNegative = true;
      rx.lastIndex = 0;
      out = out.replace(rx, rep);
    }
  }
  return { text: out.replace(/\s+/g, ' ').trim(), rewroteNegative };
}

function sanitizeSingleCameraAndSpeed(raw: string): {
  text: string;
  fixedDrift: boolean;
} {
  let out = raw;
  MULTI_CAMERA_OR_SPEED_REGEX.lastIndex = 0;
  const fixedDrift = MULTI_CAMERA_OR_SPEED_REGEX.test(out);
  if (fixedDrift) {
    MULTI_CAMERA_OR_SPEED_REGEX.lastIndex = 0;
    out = out.replace(MULTI_CAMERA_OR_SPEED_REGEX, 'steady single-setup 1.0x real-time motion');
  }
  return { text: out.replace(/\s+/g, ' ').trim(), fixedDrift };
}

function resolveBubbleContributionForFlow(bubble: PromptBubble): string {
  const mode: BubbleAuthorityMode = bubble.authorityMode ?? 'blend_both';
  if (mode === 'lock_exact_prompt') {
    return bubble.promptClause.trim();
  }
  if (mode === 'description_guides_ai') {
    const desc = bubble.artistDescription.trim();
    if (bubble.handleRef && !desc.includes(bubble.handleRef)) {
      return `${bubble.handleRef} (${desc})`;
    }
    return desc || bubble.promptClause.trim();
  }
  // blend_both
  const p = bubble.promptClause.trim();
  const d = bubble.artistDescription.trim();
  if (!d || p.length > 110) return p;
  const shortDesc = d.split(/[.!?]/)[0]?.trim();
  if (!shortDesc || p.toLowerCase().includes(shortDesc.toLowerCase().slice(0, 18))) {
    return p;
  }
  return `${p}; ${shortDesc}`;
}

function resolveBubbleContributionForBlender(
  bubble: PromptBubble,
  canonicalFocalMm?: number,
): string {
  const raw =
    bubble.blenderClause?.trim() ||
    (bubble.authorityMode === 'description_guides_ai'
      ? bubble.artistDescription.trim()
      : bubble.promptClause.trim());
  PAINT_2D_LEAK_REGEX.lastIndex = 0;
  const cleaned = raw
    .replace(PAINT_2D_LEAK_REGEX, 'clean matte surface')
    .replace(/[{}\[\]`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripConflictingFocalLengths(
    stripHardcodedFrameBoilerplate(cleaned),
    canonicalFocalMm,
  );
}

const DANGLING_TRAILING_WORD_RE =
  /^(?:with|in|on|at|to|for|of|by|from|into|onto|toward|towards|under|over|across|through|between|against|without|within|beneath|beside|around|beyond|near|along|past|among|and|or|but|nor|as|while|when|where|that|which|who|whom|whose|a|an|the|his|her|their|its|my|your|our|this|these|those|zero|one|two|three|four|five|both|all|every|each|single|some|any|none|neither|either|several|sweeping|clean|pure|dry|gentle|subtle|faint|sharp|crisp|brief|warm|soft|tight|smooth)$/i;

export function stripUiEllipses(text: string): string {
  return text
    .replace(/\u2026/g, '')
    .replace(/(?<=[A-Za-z0-9])\.\.\.(?=\s*(?:[,)\];—]|$))/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanCompleteSentenceClause(text: string, ensurePeriod = true): string {
  let cleaned = stripUiEllipses(text)
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/\s*,\s*(?:zero|one|two|both|each|every|all|single)\s*\.?$/i, '')
    .replace(/\s+\b(?:in|on|at|to|for|from|into|with)\s+(?:a|an|the)?\s*(?:sweeping|clean|pure|dry|warm|soft|quiet|steady)\s*\.?$/i, '')
    .trim();
  const hasBangOrQ = /[!?]$/.test(cleaned);
  const words = cleaned.replace(/[.!?]+$/, '').trim().split(/\s+/).filter(Boolean);
  while (
    words.length > 3 &&
    DANGLING_TRAILING_WORD_RE.test(words[words.length - 1]!.replace(/[^A-Za-z]/g, ''))
  ) {
    words.pop();
  }
  if (words.length === 0) return '';
  cleaned = words.join(' ').replace(/[,;:\-]+$/, '').trim();
  if (!ensurePeriod) return cleaned;
  return hasBangOrQ ? `${cleaned}${/[!?]$/.test(text.trim()) ? text.trim().slice(-1) : '.'}` : `${cleaned}.`;
}

function trimSentenceToWords(text: string, maxWords: number): string {
  const cleaned = cleanCompleteSentenceClause(text, false);
  if (!cleaned) return '';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) {
    return /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
  }
  const protectedCleaned = cleaned
    .replace(/\b(?:[A-Za-z]\.){2,}/g, (m) => m.replace(/\./g, '__DOT__'))
    .replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr)\.\s+/g, '$1__DOT__ ')
    .replace(/\b([A-HJ-Z])\.\s+/g, '$1__DOT__ ')
    .replace(/(\d)\.(\d)/g, '$1__DOT__$2');
  const sentences =
    protectedCleaned
      .match(/[^.!?;]+[.!?;]?/g)
      ?.map((s) => s.replace(/__DOT__/g, '.').trim())
      .filter(Boolean) ?? [];
  if (sentences.length > 1) {
    const picked: string[] = [];
    let running = 0;
    for (const s of sentences) {
      const wc = countWords(s);
      if (picked.length > 0 && running + wc > maxWords) break;
      picked.push(s);
      running += wc;
    }
    if (picked.length > 0) {
      return cleanCompleteSentenceClause(picked.join(' '), true);
    }
  }
  return cleanCompleteSentenceClause(cleaned, true);
}

export interface TrajectoryContinuityResult {
  settle: string;
  core: string;
  hold: string;
  doorLockClause: string;
  propLockClause: string;
}

const HELD_PROP_NOUN_REGEX =
  /\b((?:goggled\s+)?aviator\s+[Ss]noopy(?:\s+plush)?|plush\s+(?:aviator\s+)?[Ss]noopy(?:\s+doll|\s+plush)?|aviator\s+goggles|vine\s+charcoal(?:\s+stick)?|charcoal\s+stick|charcoal\s+pencil|pencil|sketchpad|newsprint\s+pad|notepad|pharmacy\s+bag|rosary\s+purse|leather\s+suitcase|suitcase|wrench|dipstick|ceramic\s+mug|coffee\s+cup|folder|envelope|letter|ledger|clipboard|flashlight|camera|paintbrush|book)\b/i;

export function applyTrajectoryDoorAndPropContinuity(params: {
  settle: string;
  core: string;
  hold: string;
  slugline: string;
  title: string;
  locationLabel?: string | null;
  activePropLabel?: string | null;
  eyelineLock?: string | null;
  visibleHumanCount: number;
  isHandOnlyInsert: boolean;
  subjectTag?: string | null;
}): TrajectoryContinuityResult {
  let settle = cleanCompleteSentenceClause(params.settle, true);
  let core = cleanCompleteSentenceClause(params.core, true);
  let hold = cleanCompleteSentenceClause(params.hold, true);

  const combined = `${settle} ${core} ${hold}`;
  const exitEdge = /screen-left|left\s+frame\s+(?:edge|border)|exits?\s+(?:to\s+the\s+)?left/i.test(
    `${combined} ${params.eyelineLock ?? ''}`,
  )
    ? 'left'
    : 'right';
  const enterEdge = /screen-right|right\s+frame\s+(?:edge|border)|from\s+(?:the\s+)?right/i.test(
    `${combined} ${params.eyelineLock ?? ''}`,
  )
    ? 'right'
    : 'left';

  if (
    /\b(?:enters?\s+(?:the\s+)?frame|steps?\s+into\s+frame|walks?\s+into\s+frame)\b/i.test(
      settle,
    ) &&
    !/\b(?:frame\s+edge|frame\s+border|screen-left|screen-right|doorway|threshold|hallway)\b/i.test(
      settle,
    )
  ) {
    settle = `${settle.replace(/[.!?]+$/, '')} from the ${enterEdge} frame edge.`;
  }

  const holdEndsEmptyAfterExit =
    /\b(?:empty|vacated|uninhabited|off-?screen|frame\s+holds?\s+still|hallway\s+holds?\s+still|room\s+holds?\s+still)\b/i.test(
      hold,
    ) &&
    /\b(?:exits?|leaves?|steps?\s+out|walks?\s+out|trots?\s+(?:briskly\s+)?(?:down|out|away)|disappears?)\b/i.test(
      `${core} ${hold}`,
    );

  if (holdEndsEmptyAfterExit) {
    if (
      !/\b(?:frame\s+edge|frame\s+border|past\s+the\s+(?:left|right)|without\s+pausing)\b/i.test(
        core,
      )
    ) {
      core = `${core.replace(/[.!?]+$/, '')}, walking completely out of frame past the ${exitEdge} frame edge without pausing, reversing, or re-entering.`;
    }
    if (
      !/\b(?:100%\s+off-?screen|past\s+the\s+(?:left|right)\s+frame\s+border)\b/i.test(hold)
    ) {
      const locShort =
        stripUiEllipses(params.locationLabel || 'space')
          .replace(/\([^)]*\)/g, '')
          .trim() || 'space';
      hold = `${hold.replace(/[.!?]+$/, '')}; subject stays 100% off-screen past the ${exitEdge} frame border while the empty ${locShort} holds still.`;
    }
  }

  const portalContext = `${combined} ${params.slugline} ${params.title}`;
  const hasPortalMention = /\b(?:doorway|door|threshold|window|cabinet)\b/i.test(portalContext);
  const hasExplicitPortalMotion =
    /\b(?:opens|opening|opened|pushes?\s+open|pulls?\s+open|closes|closing|shuts?|shutting|slams?|slammed|unlatches?|unlatched|latches?|latched)\s+(?:the\s+|a\s+|its\s+|his\s+|her\s+|their\s+)?(?:[a-z]+\s+){0,2}(?:door|doorway|window|cabinet|hatch)\b|\b(?:to|will|slowly|gently|quietly|carefully)\s+(?:open|close)\s+(?:the|a|its|his|her|their)\s+(?:[a-z]+\s+){0,2}(?:door|doorway|window|cabinet|hatch)\b|\b(?:eases?|pushes?|pulls?)\s+(?:the\s+|a\s+)?(?:[a-z]+\s+){0,2}(?:door|window|cabinet)\s+open\b|\b(?:door|window|cabinet)\s+(?:swings?|opens?|closes?|shuts?)\b/i.test(
      combined,
    );
  const doorLockClause =
    hasPortalMention && !hasExplicitPortalMotion
      ? 'DOOR & PROP LOCK: Every doorway, threshold, window, and cabinet in frame remains completely stationary at its initial angle across all frames with zero spontaneous swinging or drifting.'
      : '';

  let propLockClause = '';
  const hasExplicitTransitivePropVerb =
    /\b(?:holds?\s+(?:a|an|the|his|her|their|one|strictly|onto|out|up)\b|holding\s+(?:a|an|the|his|her|their|one|onto|out|up)\b|clutches?|clutching|banks?|banking|flies|flying|carries|carrying|sets?\s+down|places?\s+(?:a|an|the|his|her|their)\b|lifts?|reaches?\s+for|draws?\s+with|writes?\s+with|grips?|gripping|tucks?|hugs?|hugging)/i.test(
      combined,
    );
  const directNamedProp = HELD_PROP_NOUN_REGEX.exec(combined)?.[1] ?? null;
  if (params.visibleHumanCount >= 1 && (hasExplicitTransitivePropVerb || directNamedProp !== null)) {
    const allowFallbackWatch =
      /\bfreddie\b/i.test(params.subjectTag ?? '') || /\b(?:watch|wristwatch)\b/i.test(combined);
    const safeFallbackProp =
      hasExplicitTransitivePropVerb &&
      params.activePropLabel &&
      !/\bStudy\s+Sheet\b|Working-Forearm/i.test(params.activePropLabel) &&
      (!/\bwristwatch\b/i.test(params.activePropLabel) || allowFallbackWatch)
        ? params.activePropLabel
        : null;
    const matchedProp = directNamedProp ?? safeFallbackProp;
    if (matchedProp) {
      const rawMatchedProp = stripUiEllipses(matchedProp);
      const prettyProp = /^Canonical\s+Prop\s+Sheet/i.test(rawMatchedProp)
        ? prettifySlugLabelIfNeeded(rawMatchedProp).replace(/^[^—]+—\s*/, '').trim() ||
          prettifySlugLabelIfNeeded(rawMatchedProp)
        : rawMatchedProp;
      const cleanProp = prettyProp.replace(/\([^)]*\)/g, '').trim();
      if (cleanProp) {
        const exitsToEmptyHold =
          /\b(?:clearing\s+the\s+(?:corridor|room|frame)|empty|vacated|uninhabited|off-?screen|static\s+(?:hallway|room)\s+hold)\b/i.test(
            hold,
          );
        if (
          !exitsToEmptyHold &&
          !/\b(?:resting|rests|lowered|against|table|desk|pad|lap|chest|side|poised|held|still|shoulder|waist)\b/i.test(
            hold,
          )
        ) {
          hold = `${hold.replace(/[.!?]+$/, '')}; the ${cleanProp} settles cleanly at its final resting position in frame.`;
        }
        propLockClause = params.isHandOnlyInsert
          ? `PROP CONTINUITY LOCK: Onscreen hands handle strictly ONE ${cleanProp} continuously from Lead-In through Lead-Out with zero duplicate props or snap-back.`
          : `PROP CONTINUITY LOCK: ${params.subjectTag || 'Subject'} holds strictly ONE ${cleanProp} continuously from Lead-In through Lead-Out with zero duplicate props or snap-back.`;
      }
    }
  }

  return {
    settle,
    core,
    hold,
    doorLockClause,
    propLockClause,
  };
}

/**
 * Seeds baseline PromptBubble[] for any scene & shot across The Me Inside of Me (1..135)
 * or custom ProjectPack screenplays using era, location lighting, Freddie watch chronology,
 * Flores Cat / character handles, audio mode, and matched entries from the 24-Film Registry.
 */
export function resolveBubblesWithEditProtection(params: {
  editedBubbles?: PromptBubble[];
  hasArtistEdits?: boolean;
  baselineBubbles: PromptBubble[];
}): { bubbles: PromptBubble[]; hasArtistEdits: boolean } {
  if (params.hasArtistEdits && Array.isArray(params.editedBubbles)) {
    return {
      bubbles: params.editedBubbles,
      hasArtistEdits: true,
    };
  }
  if (params.editedBubbles && params.editedBubbles.length > 0) {
    return {
      bubbles: params.editedBubbles,
      hasArtistEdits: Boolean(params.hasArtistEdits),
    };
  }
  return {
    bubbles: params.baselineBubbles,
    hasArtistEdits: false,
  };
}

function handleTokenToPlainDescription(handle: string): string {
  const clean = handle
    .replace(/^@+/, '')
    .replace(/_\d+[a-z]?$/i, '')
    .replace(/_/g, ' ')
    .trim();
  return clean || 'background figure';
}

export function buildBaselineBubblesForShot(input: {
  sceneNumber: number;
  slugline: string;
  era: string;
  visualStylePreset?: string;
  cameraLockPreset?: string;
  pacingMode?: string;
  lensMm: string;
  speechMode: DualSpeechMode | string;
  deliveryType?: DialogueDeliveryType;
  closedMouthOnVoiceover: boolean;
  isChairFreePov?: boolean;
  painterlyNonGibberishPrintLock?: boolean;
  freddieWatchAllowed?: boolean;
  hasFreddieInShot?: boolean;
  characterHandle?: `@${string}` | null;
  sceneHandles?: `@${string}`[];
  combinedSceneText?: string;
  isNocturnal?: boolean;
  existingBubbles?: PromptBubble[];
  hasArtistEdits?: boolean;
}): PromptBubble[] {
  if (input.hasArtistEdits && Array.isArray(input.existingBubbles)) {
    return input.existingBubbles;
  }
  if (input.existingBubbles && input.existingBubbles.length > 0) {
    return input.existingBubbles;
  }

  const bubbles: PromptBubble[] = [];
  const pushBubble = (b: PromptBubble | undefined) => {
    if (b && !bubbles.some((existing) => existing.id === b.id)) {
      bubbles.push(b);
    }
  };

  // 1. Visual Style
  if (input.visualStylePreset === 'CUSTOM_LIVE_ACTION_STYLE') {
    pushBubble(findCatalogBubble('style_live_action_35mm'));
  } else if (input.visualStylePreset === 'MODERN_2D_ANIME') {
    pushBubble(findCatalogBubble('style_modern_2d_anime'));
  } else if (input.visualStylePreset === 'PAINTERLY_CINEMA') {
    pushBubble(findCatalogBubble('style_painterly_cinema'));
  } else {
    pushBubble(findCatalogBubble('style_ghibli_1980s_cel_gouache'));
  }

  // 2. Cutting Rhythm
  if (input.pacingMode === 'CONTEMPLATIVE_HOLD') {
    pushBubble(findCatalogBubble('rhythm_ma_stillness'));
  } else if (
    input.pacingMode === 'CRISIS_MONTAGE' ||
    input.pacingMode === 'SPREE_MONTAGE'
  ) {
    pushBubble(findCatalogBubble('rhythm_montage_acceleration'));
  } else {
    pushBubble(findCatalogBubble('rhythm_conversational_1x'));
  }

  // 3. Story Beat & Camera Motion
  if (input.lensMm === '24mm') {
    pushBubble(findCatalogBubble('beat_establishing_geography'));
  } else if (input.lensMm === '85mm') {
    pushBubble(findCatalogBubble('beat_tactile_say_dog_see_dog'));
  } else if (
    !input.isChairFreePov &&
    Boolean(input.characterHandle) &&
    !/^@Flores_Cat/i.test(input.characterHandle ?? '') &&
    (input.closedMouthOnVoiceover || input.speechMode === 'none') &&
    input.deliveryType !== 'vocal_nonverbal'
  ) {
    pushBubble(findCatalogBubble('beat_listener_reaction_ma'));
  }

  if (input.isChairFreePov) {
    pushBubble(findCatalogBubble('cam_chair_free_pov'));
  } else if (
    input.cameraLockPreset === 'LOCKED_TRIPOD_CINEMA' ||
    input.cameraLockPreset === 'MOTIVATED_CINEMA_PRIME'
  ) {
    pushBubble(findCatalogBubble('cam_locked_cinema_tripod'));
  } else {
    pushBubble(findCatalogBubble('cam_locked_2d_multiplane'));
  }

  // 4. Matched Film Discipline(s) from the 24-Film Registry
  const matchedFilms = matchFilmDisciplinesForScene({
    sceneNumber: input.sceneNumber,
    slugline: input.slugline,
    era: input.era,
    combinedText: input.combinedSceneText ?? '',
    pacingMode: input.pacingMode,
  });
  if (matchedFilms[0]) {
    pushBubble(filmDisciplineToBubble(matchedFilms[0]));
  }

  // 5. Chronological Character / Cat Locks
  const isFreddieShot =
    Boolean(input.hasFreddieInShot) ||
    Boolean(input.characterHandle?.startsWith('@Freddie_'));
  if (isFreddieShot) {
    if (input.freddieWatchAllowed === false || input.sceneNumber < 28) {
      pushBubble(findCatalogBubble('char_freddie_watchless_pre28'));
    } else {
      pushBubble(findCatalogBubble('char_freddie_scratched_watch_28plus'));
    }
  }
  if (input.characterHandle?.startsWith('@Flores_Cat')) {
    pushBubble(findCatalogBubble('char_flores_cat_day_or_night'));
  }

  // 6. Location Lighting Clock
  const nocturnalFlag =
    Boolean(input.isNocturnal) ||
    /\b(?:NIGHT|MIDNIGHT|12:28)\b/i.test(input.slugline);
  if (nocturnalFlag) {
    pushBubble(findCatalogBubble('loc_nocturnal_indigo_1228am'));
  } else if (/\b(?:VALVERDE|STUDIO|PALOS VERDES|COAST|SIERRA|RIDGE|NYC|VILLAGE)\b/i.test(input.slugline)) {
    pushBubble(findCatalogBubble('loc_neon_or_northlight'));
  } else {
    pushBubble(findCatalogBubble('loc_1981_warm_july_afternoon'));
  }

  // 7. Props & Print Lock
  if (input.painterlyNonGibberishPrintLock) {
    pushBubble(findCatalogBubble('prop_painterly_nongibberish_print'));
  }

  // 8. Audio / Lip State
  if (input.deliveryType === 'vocal_nonverbal') {
    pushBubble(findCatalogBubble('audio_vocal_nonverbal'));
  } else if (
    input.closedMouthOnVoiceover ||
    input.speechMode === 'offscreen_voiceover' ||
    input.deliveryType === 'voiceover_vo' ||
    input.deliveryType === 'offscreen_os'
  ) {
    pushBubble(findCatalogBubble('audio_vo_closed_lip_repose'));
  } else if (input.speechMode === 'onscreen_lip_sync' || input.deliveryType === 'onscreen') {
    pushBubble(findCatalogBubble('audio_onscreen_quote_free'));
  } else {
    pushBubble(findCatalogBubble('audio_silent_foley_only'));
  }

  // 9. Default Blender + Higgsfield 3D Previz Rig
  pushBubble(findCatalogBubble('previz_greybox_mannequin_default'));
  if (matchedFilms[0]?.blenderRigMode === 'handheld_phone_track') {
    pushBubble(findCatalogBubble('previz_higgsfield_phone_track'));
  } else {
    pushBubble(findCatalogBubble('previz_tripod_prime_grid'));
  }

  return bubbles;
}

export function buildBaselineBubblesForScene(input: {
  sceneNumber: number;
  slugline: string;
  era: string;
  pacingMode?: string;
  combinedSceneText?: string;
  freddieWatchAllowed?: boolean;
  isNocturnal?: boolean;
}): PromptBubble[] {
  const matchedFilms = matchFilmDisciplinesForScene({
    sceneNumber: input.sceneNumber,
    slugline: input.slugline,
    era: input.era,
    combinedText: input.combinedSceneText ?? '',
    pacingMode: input.pacingMode,
  });

  const out: PromptBubble[] = [
    findCatalogBubble('style_ghibli_1980s_cel_gouache')!,
    ...matchedFilms.map(filmDisciplineToBubble),
    findCatalogBubble(
      input.freddieWatchAllowed === false || input.sceneNumber < 28
        ? 'char_freddie_watchless_pre28'
        : 'char_freddie_scratched_watch_28plus',
    )!,
    findCatalogBubble(
      input.isNocturnal || /\b(?:NIGHT|MIDNIGHT|12:28)\b/i.test(input.slugline)
        ? 'loc_nocturnal_indigo_1228am'
        : 'loc_1981_warm_july_afternoon',
    )!,
    findCatalogBubble('previz_greybox_mannequin_default')!,
  ].filter(Boolean);

  return out;
}

/**
 * Compiles a Render-Safe Google Flow 2D Video Prompt + full RenderSafetyReport
 * enforcing all 7 Render-Safety Rules and the ~75–145 word sweet spot.
 */
export function compileFlowShotPrompt(rawInput: DualCompileShotInput): {
  compiledFlowPrompt: string;
  plainDirectionPrompt: string;
  renderSafetyReport: RenderSafetyReport;
  resolvedBubbles: PromptBubble[];
} {
  const flowMode: DualFlowGenerationMode = rawInput.flowMode ?? 'OMNI_FLASH_15S_720P';
  const timing = computeCutMatchedDurationTiming(
    rawInput.durationSec ?? 5,
    rawInput.totalDurationSec,
  );
  const tEditStr = formatDurationSecCompact(timing.editorialDurationSec);
  const tGenStr = formatDurationSecCompact(timing.dailyTotalDurationSec);
  const coreEndStr = formatDurationSecCompact(timing.coreEndSec);
  const isVeoSplitBase = flowMode === 'VEO_31_8S_EXTEND' && timing.needsVeoExtend;
  const durationLabel = isVeoSplitBase ? '8s' : `${tGenStr}s`;
  const spokenWordCap = flowMode === 'VEO_31_8S_EXTEND' ? 14 : 30;
  const eraYear = extractEraYear(rawInput.era);
  const voFlowMode: VoiceoverFlowMode = rawInput.voFlowMode ?? 'nle_track';
  const prePrimaryLine = rawInput.dialogueLines?.[0];
  const preDeliveryType: DialogueDeliveryType =
    rawInput.deliveryType ??
    prePrimaryLine?.deliveryType ??
    (rawInput.closedMouthOnVoiceover || rawInput.speechMode === 'offscreen_voiceover'
      ? 'voiceover_vo'
      : rawInput.speechMode === 'onscreen_lip_sync' && rawInput.spokenDialogue?.trim()
        ? 'onscreen'
        : 'silent');

  const resolvedBubbles = buildBaselineBubblesForShot({
    sceneNumber: rawInput.sceneNumber,
    slugline: rawInput.slugline,
    era: rawInput.era,
    visualStylePreset: rawInput.visualStylePreset,
    cameraLockPreset: rawInput.cameraLockPreset,
    pacingMode: rawInput.pacingMode,
    lensMm: rawInput.lensMm,
    speechMode: rawInput.speechMode,
    deliveryType: preDeliveryType,
    closedMouthOnVoiceover: rawInput.closedMouthOnVoiceover,
    isChairFreePov: rawInput.isChairFreePov,
    painterlyNonGibberishPrintLock: rawInput.painterlyNonGibberishPrintLock,
    freddieWatchAllowed: rawInput.freddieWatchAllowed,
    hasFreddieInShot: rawInput.hasFreddieInShot,
    characterHandle: rawInput.characterHandle,
    sceneHandles: rawInput.sceneHandles,
    combinedSceneText: `${rawInput.title} ${rawInput.settleBeat0to2s} ${rawInput.coreActionBeat2to13s}`,
    isNocturnal: rawInput.isNocturnal,
    existingBubbles: rawInput.bubbles,
    hasArtistEdits: rawInput.hasArtistEdits,
  });

  const issues: RenderSafetyIssue[] = [];
  const autoFixedRules: string[] = [];
  const registerFix = (
    code: RenderSafetyIssue['code'],
    message: string,
    target: RenderSafetyIssue['target'] = 'flow',
  ) => {
    autoFixedRules.push(message);
    if (!issues.some((i) => i.code === code && i.message === message)) {
      issues.push({ code, severity: 'fixed', target, message });
    }
  };

  // Partition custom/user locked exact prompt bubbles vs. blendable bubbles
  const slotHasFreddie = (rawInput.flowReferenceSlots ?? []).some((s) =>
    s.handle.startsWith('@Freddie_'),
  );
  const shotHasFreddie = Boolean(
    rawInput.hasFreddieInShot ||
      rawInput.characterHandle?.startsWith('@Freddie_') ||
      slotHasFreddie,
  );
  const filteredResolvedBubbles = resolvedBubbles.filter((b) => {
    if (b.authorityMode === 'lock_exact_prompt') return true;
    if (
      !shotHasFreddie &&
      (b.id === 'char_freddie_watchless_pre28' || b.id === 'char_freddie_scratched_watch_28plus')
    ) {
      return false;
    }
    return true;
  });

  const primaryLine = rawInput.dialogueLines?.[0];
  const effectiveDelivery: DialogueDeliveryType =
    rawInput.deliveryType ??
    primaryLine?.deliveryType ??
    (rawInput.closedMouthOnVoiceover || rawInput.speechMode === 'offscreen_voiceover'
      ? 'voiceover_vo'
      : rawInput.speechMode === 'onscreen_lip_sync' && rawInput.spokenDialogue?.trim()
        ? 'onscreen'
        : 'silent');

  const combinedLineText =
    rawInput.dialogueLines && rawInput.dialogueLines.length > 0
      ? rawInput.dialogueLines.map((l) => l.text).join(' ')
      : '';
  const rawSpokenCandidate =
    effectiveDelivery === 'voiceover_vo'
      ? (rawInput.voiceoverEditorialLine || combinedLineText || rawInput.spokenDialogue || '')
      : (combinedLineText || rawInput.spokenDialogue || '');

  const rawCombinedVisualAction = `${rawInput.settleBeat0to2s} ${rawInput.coreActionBeat2to13s} ${rawInput.landingHold13to15s}`;

  // Rule B: Never attach off-screen (O.S.) or (V.O.) human @Character plates when the frame is
  // unpopulated/pet-only/empty or when a slot belongs strictly to an off-screen speaker not visible in frame.
  const isEmptyOrPovComp =
    /\b(?:empty\s+architectural|subjective\s+eyeline|pov|distant\s+landscape)\b/i.test(
      rawInput.compositionLabel,
    );
  const offscreenSpeakerNameLower = (
    effectiveDelivery === 'offscreen_os' || effectiveDelivery === 'voiceover_vo'
      ? primaryLine?.speaker ||
        rawInput.voiceoverSpeakerName ||
        rawInput.speakerDisplayName ||
        ''
      : ''
  )
    .trim()
    .toLowerCase();
  const offscreenSpeakerFirst = offscreenSpeakerNameLower.split(/\s+/)[0] ?? '';

  const isOffscreenOnlyHuman = (handle?: string | null, label?: string | null): boolean => {
    if (!handle) return false;
    if (isPetCharacter({ handle, label })) return false;
    if (effectiveDelivery !== 'offscreen_os' && effectiveDelivery !== 'voiceover_vo') {
      return false;
    }
    const hasPetInSlotsOrAction =
      (rawInput.flowReferenceSlots ?? []).some((s) =>
        isPetCharacter({ handle: s.handle, label: s.label }),
      ) || /\b(?:calico|housecat|tabby|cat\s+pads|cat\s+walks|cat\s+turns)\b/i.test(rawCombinedVisualAction);
    const strippedVisual = rawCombinedVisualAction
      .replace(
        /\b(?:reacts?\s+to|hearing|listens?\s+to)[^.;,]*(?:off-?screen|\(o\.s\.\)|\(v\.o\.\))[^.;,]*/gi,
        '',
      )
      .toLowerCase();
    const labelFirst = (label ?? handle.replace(/^@/, '').replace(/_/g, ' '))
      .split(/[\s—-]+/)[0]
      ?.toLowerCase();
    const matchesOffscreenSpeaker =
      Boolean(offscreenSpeakerFirst && offscreenSpeakerFirst.length >= 3) &&
      ((labelFirst && labelFirst === offscreenSpeakerFirst) ||
        handle.toLowerCase().includes(offscreenSpeakerFirst) ||
        (label ?? '').toLowerCase().includes(offscreenSpeakerFirst));
    if (hasPetInSlotsOrAction && matchesOffscreenSpeaker) {
      return true;
    }
    if (
      isEmptyOrPovComp &&
      matchesOffscreenSpeaker &&
      (!labelFirst ||
        !new RegExp(`\\b${labelFirst.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(
          strippedVisual,
        ))
    ) {
      return true;
    }
    return false;
  };

  const filteredBoundSlots = (rawInput.flowReferenceSlots ?? []).filter(
    (s) =>
      !(
        (s.slotRole === 'character_primary_master' ||
          s.slotRole === 'character_secondary_master') &&
        isOffscreenOnlyHuman(s.handle, s.label)
      ),
  );
  const effectiveCharacterHandle: `@${string}` | null =
    rawInput.characterHandle &&
    isOffscreenOnlyHuman(rawInput.characterHandle, rawInput.characterLabel)
      ? null
      : (rawInput.characterHandle ?? null);

  // Compute exact visible human/pet population before building INGREDIENTS, ACTION, STYLE, and AUDIO
  const population = resolveShotVisiblePopulation({
    title: rawInput.title,
    shotScaleLabel: rawInput.shotScaleLabel,
    compositionLabel: rawInput.compositionLabel,
    actionText: rawCombinedVisualAction,
    isDrawingOrHandInsert: rawInput.isDrawingOrHandInsert,
    hasSpokenOnscreen: effectiveDelivery === 'onscreen' && Boolean(rawSpokenCandidate.trim()),
    boundSlots: filteredBoundSlots,
    characterHandle: effectiveCharacterHandle,
    characterLabel: rawInput.characterLabel,
    characterKey: rawInput.characterKey,
    sceneHandles: rawInput.sceneHandles,
    ensembleCastLabels: rawInput.ensembleCastLabels,
    fallbackHandOwner: rawInput.fallbackHandOwner,
  });

  // Rule A: Never keep closed-lips V.O. bubble on 0-person or hand-only insert shots
  const populationSafeBubbles =
    population.visibleHumanCount === 0 || population.isHandOnlyInsert
      ? filteredResolvedBubbles.filter((b) => b.id !== 'audio_vo_closed_lip_repose')
      : filteredResolvedBubbles;

  const lockedBubbles = populationSafeBubbles.filter(
    (b) => b.authorityMode === 'lock_exact_prompt',
  );
  const flexibleBubbles = populationSafeBubbles.filter(
    (b) => b.authorityMode !== 'lock_exact_prompt',
  );

  // Rule 4: Enforce <= 3 active @Handles per clip + Ensemble #4+ plain-text silhouette fallback
  const rawHandles: string[] = [];
  const pushHandle = (h?: string | null) => {
    if (!h) return;
    const norm = h.startsWith('@') ? h : `@${h}`;
    if (!rawHandles.includes(norm)) rawHandles.push(norm);
  };
  // Prioritize the shot's resolved Reference Sheet slots first so INGREDIENTS: and @Handles
  // match the Reference Sheet cards 1:1 (including manual Slot 1/2/3 plate overrides).
  if (filteredBoundSlots.length > 0) {
    for (const sl of filteredBoundSlots) pushHandle(sl.handle);
  }
  pushHandle(effectiveCharacterHandle);
  for (const sh of rawInput.sceneHandles ?? []) {
    if (isOffscreenOnlyHuman(sh, null)) continue;
    pushHandle(sh);
  }
  for (const b of populationSafeBubbles) {
    if (b.handleRef && !isOffscreenOnlyHuman(b.handleRef, b.label)) pushHandle(b.handleRef);
    const inlineMatches = b.promptClause.match(/@[A-Za-z0-9_]+/g) ?? [];
    for (const m of inlineMatches) {
      if (!isOffscreenOnlyHuman(m, null)) pushHandle(m);
    }
  }
  const activeHandles = rawHandles.slice(0, 3) as `@${string}`[];
  const droppedHandles = rawHandles.slice(3);

  const overflowPlainDescriptions: string[] = [];
  for (const dropped of droppedHandles) {
    const plain = handleTokenToPlainDescription(dropped);
    if (plain && !overflowPlainDescriptions.includes(plain)) {
      overflowPlainDescriptions.push(plain);
    }
  }
  const hasAnyHumanInSlotsOrInput = population.visibleHumanCount > 0 && !population.isHandOnlyInsert;
  const boundCharacterTextLower = [
    rawInput.characterLabel ?? '',
    ...filteredBoundSlots.map((s) => `${s.handle} ${s.label}`),
  ]
    .join(' ')
    .toLowerCase();
  if (hasAnyHumanInSlotsOrInput) {
    for (const castLabel of rawInput.ensembleCastLabels ?? []) {
      const trimmed = castLabel.replace(/@/g, '').trim();
      if (!trimmed) continue;
      const firstWord = trimmed.split(/[\s—-]+/)[0]?.toLowerCase() ?? '';
      if (
        boundCharacterTextLower &&
        firstWord &&
        firstWord.length >= 3 &&
        boundCharacterTextLower.includes(firstWord)
      ) {
        continue;
      }
      if (!overflowPlainDescriptions.includes(trimmed)) {
        overflowPlainDescriptions.push(trimmed);
      }
    }
  }

  if (droppedHandles.length > 0) {
    const dropped = droppedHandles.join(', ');
    registerFix(
      'TOO_MANY_HANDLES',
      `Enforced <= 3 @Handles per clip (kept ${activeHandles.join(' ')}; converted overflow ${dropped} to non-@ depth descriptions).`,
    );
  }

  // Helper to sanitize non-locked text
  const cleanFlexibleText = (txt: string, allowNegativeRewrite = true): string => {
    let working = txt;
    for (const overflowHandle of droppedHandles) {
      const esc = overflowHandle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      working = working.replace(new RegExp(esc, 'g'), '');
    }
    const step1 = stripFlowForbiddenTokens(working);
    if (step1.removedTitle) {
      registerFix(
        'COPYRIGHTED_TITLE_LEAK',
        'Replaced copyrighted movie title with pure visual & rhythmic discipline prose.',
      );
    }
    if (step1.removed3d) {
      registerFix(
        'MESH_OR_3D_WORD_LEAK',
        'Stripped 3D/Blender spatial rig terminology from Google Flow 2D video prompt.',
      );
    }
    const step2 = sanitizeSingleCameraAndSpeed(step1.text);
    if (step2.fixedDrift) {
      registerFix(
        'MULTI_CAMERA_OR_SPEED_DRIFT',
        'Unified multi-camera or non-1.0x speed token into a single stationary 1.0x real-time setup.',
      );
    }
    if (!allowNegativeRewrite) {
      return step2.text;
    }
    const step3 = rewriteNegativeTokensAffirmatively(step2.text);
    if (step3.rewroteNegative) {
      registerFix(
        'NEGATIVE_TOKEN_POISONING',
        'Converted negative phrasing into affirmative physical state descriptions.',
      );
    }
    return step3.text;
  };

  // Extract category-specific guidance
  const styleBubble =
    flexibleBubbles.find((b) => b.category === 'visual_style') ??
    populationSafeBubbles.find((b) => b.category === 'visual_style');
  const camBubble = flexibleBubbles.find((b) => b.category === 'camera_motion');
  const filmBubbles = flexibleBubbles.filter((b) => b.category === 'film_discipline');
  const rhythmBubble = flexibleBubbles.find((b) => b.category === 'cutting_rhythm');
  const charLookBubbles = flexibleBubbles.filter((b) => b.category === 'character_look');
  const locLightBubble = flexibleBubbles.find((b) => b.category === 'location_lighting');
  const propLockBubbles = flexibleBubbles.filter((b) => b.category === 'props_locks');
  const storyBeatBubbles = flexibleBubbles.filter((b) => b.category === 'story_beat');
  const primaryTakenIds = new Set(
    [
      styleBubble?.id,
      camBubble?.id,
      rhythmBubble?.id,
      locLightBubble?.id,
      filmBubbles[0]?.id,
      charLookBubbles[0]?.id,
      propLockBubbles[0]?.id,
      storyBeatBubbles[0]?.id,
    ].filter(Boolean),
  );
  const wildcardFlexible = flexibleBubbles.filter(
    (b) =>
      b.category === 'wildcard_custom' ||
      b.isNegativeOrContinuityLock ||
      (b.isCustomOther && !primaryTakenIds.has(b.id)),
  );

  // 1. CAMERA slot (exempt from negative-token rewriting & blind slicing so zero-drift locks output verbatim)
  const scaleShort = stripUiEllipses(rawInput.shotScaleLabel.replace(/\s*\(\d+mm\)/g, '').trim());
  const eyelineText = rawInput.eyelineLock ? ` ${rawInput.eyelineLock}` : '';
  const camBase = camBubble
    ? cleanCompleteSentenceClause(cleanFlexibleText(camBubble.promptClause, false), false)
    : 'on a locked 2D multiplane animation stand with level horizon and fixed prime focal length, zero 3D parallax, zero zoom, zero pan, zero tilt, zero rack focus, and zero pixel drift';
  const cameraLine = `CAMERA: Locked ${rawInput.lensMm} ${scaleShort} (${stripUiEllipses(rawInput.compositionLabel)}${eyelineText}) ${camBase}.`;

  // 2. INGREDIENTS slot (with explicit gender/age prefix on every human @Handle and zero ellipsis leaks)
  const charHandle = effectiveCharacterHandle;
  const charProfile = charHandle
    ? resolveCharacterGenderAgeProfile({
        characterKey: rawInput.characterKey,
        handle: charHandle,
        label: rawInput.characterLabel,
      })
    : null;
  const charGenderPrefix =
    charProfile && !charProfile.isPet ? `${charProfile.genderAgeTag} ` : '';
  const charBrief = rawInput.characterVisualDescriptor
    ? trimSentenceToWords(cleanFlexibleText(rawInput.characterVisualDescriptor), 18)
    : '';
  const roomHandle =
    activeHandles.find((h) => h !== charHandle) ?? activeHandles[0] ?? '@Scene_Plate_01';
  const propHandle = activeHandles.find((h) => h !== charHandle && h !== roomHandle);
  const ensembleSuffix =
    overflowPlainDescriptions.length > 0
      ? ` with additional ${overflowPlainDescriptions.slice(0, 3).join(', ')} softly visible in background depth`
      : '';
  const keptMasterSlots = filteredBoundSlots
    .filter((s) => activeHandles.includes(s.handle))
    .slice(0, 3);
  const buildIngLine = (withBrief: boolean): string => {
    if (keptMasterSlots.length > 0) {
      const masterClause = buildMasterSheetViewSelectionClause(keptMasterSlots, !withBrief);
      const briefTail =
        withBrief && charHandle && charBrief
          ? ` ${charGenderPrefix}${charHandle} (${charBrief})${ensembleSuffix}.`
          : ensembleSuffix
            ? ` Stage${ensembleSuffix}.`
            : '';
      const masterFiles = keptMasterSlots.map((s) => s.masterFilename).join(', ');
      const bodyOnly = stripUiEllipses(masterClause.replace(/^Attach Image Plates \([^)]*\):\s*/i, ''));
      return stripUiEllipses(
        `INGREDIENTS: Attach Image Plates (${masterFiles}): ${cleanFlexibleText(`${bodyOnly}${briefTail}`, false)}`,
      );
    }
    const plateList = (activeHandles.length > 0 ? activeHandles : [roomHandle])
      .map((h) => handleToImagePlateFilename(h, 'png'))
      .join(', ');
    const briefStr = withBrief && charBrief ? ` (${charBrief})` : '';
    let ingBody = '';
    if (charHandle && propHandle) {
      ingBody = `${charGenderPrefix}${charHandle}${briefStr} staged inside ${roomHandle} with ${propHandle}${ensembleSuffix}.`;
    } else if (charHandle) {
      ingBody = `${charGenderPrefix}${charHandle}${briefStr} staged inside ${roomHandle}${ensembleSuffix}.`;
    } else if (propHandle) {
      ingBody =
        population.isHandOnlyInsert && population.handOwner
          ? `Hand-insert close-up (${population.handOwner.profile.handAnatomyTag}) inside ${roomHandle} spotlighting tactile ${propHandle}${ensembleSuffix}.`
          : `Empty architectural plate inside ${roomHandle} spotlighting tactile ${propHandle}${ensembleSuffix}.`;
    } else {
      ingBody = `Architectural environment plate ${roomHandle} in clear natural light${ensembleSuffix}.`;
    }
    return stripUiEllipses(
      `INGREDIENTS: Attach Image Plates (${plateList}): ${cleanFlexibleText(ingBody, false)}`,
    );
  };
  const ingredientsLine = buildIngLine(true);

  // 3. ACTION slot (single continuous 1.0x real-time arc + Explicit Gender/Age & Hand Tags + Rule A + vocal_nonverbal)
  const isSilentOrVo =
    effectiveDelivery !== 'vocal_nonverbal' &&
    (effectiveDelivery === 'silent' ||
      effectiveDelivery === 'voiceover_vo' ||
      effectiveDelivery === 'offscreen_os' ||
      rawInput.closedMouthOnVoiceover ||
      rawInput.speechMode === 'offscreen_voiceover' ||
      rawInput.speechMode === 'none');

  let rawSettle = rawInput.settleBeat0to2s ?? 'Quiet pre-action settle holding the Frame 0 pose.';
  let rawCore = rawInput.coreActionBeat2to13s ?? 'Natural 1.0x real-time beat inside the locked frame.';
  let rawHold = rawInput.landingHold13to15s ?? 'Clean resting hold at the final frame.';

  if (population.visibleHumanCount === 0) {
    // Rule A: Strip any accidental "visible character", "lips", or "mouths" wording from 0-person action beats
    rawSettle = stripZeroPersonLipAndVisibleCharPhrases(rawSettle);
    rawCore = stripZeroPersonLipAndVisibleCharPhrases(rawCore);
    rawHold = stripZeroPersonLipAndVisibleCharPhrases(rawHold);
  } else if (isSilentOrVo && CLOSED_LIP_CONFLICT_REGEX.test(rawCore)) {
    CLOSED_LIP_CONFLICT_REGEX.lastIndex = 0;
    rawCore = rawCore.replace(
      CLOSED_LIP_CONFLICT_REGEX,
      population.isHandOnlyInsert
        ? 'steady silent hand motion'
        : 'lips stay relaxed and gently closed',
    );
    registerFix(
      'CLOSED_LIP_VO_VIOLATION',
      'Removed lip-opening / speaking action from silent or (V.O.) shot to preserve closed-lip repose.',
    );
  }

  let settleCleaned = cleanCompleteSentenceClause(cleanFlexibleText(rawSettle), true);
  let coreCleaned = cleanCompleteSentenceClause(cleanFlexibleText(rawCore), true);
  let holdCleaned = cleanCompleteSentenceClause(cleanFlexibleText(rawHold), true);

  const primaryPropLabel =
    rawInput.sceneLabels?.[1] ?? (propHandle ? handleTokenToPlainDescription(propHandle) : null);
  const primarySubjectTag =
    population.visibleHumans[0] && !population.visibleHumans[0].profile.isPet
      ? `${population.visibleHumans[0].profile.genderAgeTag} ${population.visibleHumans[0].displayName}`
      : charProfile && !charProfile.isPet
        ? `${charProfile.genderAgeTag} ${(rawInput.characterLabel ?? 'character').split('—')[0].trim()}`
        : null;

  const trajectoryContinuity = applyTrajectoryDoorAndPropContinuity({
    settle: settleCleaned,
    core: coreCleaned,
    hold: holdCleaned,
    slugline: rawInput.slugline,
    title: rawInput.title,
    locationLabel: rawInput.locationName ?? rawInput.sceneLabels?.[0] ?? null,
    activePropLabel: primaryPropLabel,
    eyelineLock: rawInput.eyelineLock,
    visibleHumanCount: population.visibleHumanCount,
    isHandOnlyInsert: population.isHandOnlyInsert,
    subjectTag: primarySubjectTag,
  });
  settleCleaned = trajectoryContinuity.settle;
  coreCleaned = trajectoryContinuity.core;
  holdCleaned = trajectoryContinuity.hold;

  // Prefix character names & disembodied hand inserts with explicit gender/age/hand anatomy tags
  if (population.isHandOnlyInsert && population.handOwner) {
    const handTag = population.handOwner.profile.handAnatomyTag;
    const ownerName = population.handOwner.displayName;
    settleCleaned = stripZeroPersonLipAndVisibleCharPhrases(
      rewriteBareHandInsertMentions(settleCleaned, handTag, ownerName),
    );
    coreCleaned = stripZeroPersonLipAndVisibleCharPhrases(
      rewriteBareHandInsertMentions(coreCleaned, handTag, ownerName),
    );
    holdCleaned = stripZeroPersonLipAndVisibleCharPhrases(
      rewriteBareHandInsertMentions(holdCleaned, handTag, ownerName),
    );
  } else if (population.visibleHumanCount >= 1) {
    settleCleaned = prefixCharacterNamesWithGenderAge(settleCleaned, population.visibleHumans);
    coreCleaned = prefixCharacterNamesWithGenderAge(coreCleaned, population.visibleHumans);
    holdCleaned = prefixCharacterNamesWithGenderAge(holdCleaned, population.visibleHumans);
    const primaryHuman = population.visibleHumans[0];
    if (primaryHuman && !primaryHuman.profile.isPet) {
      settleCleaned = rewriteBareHandInsertMentions(
        settleCleaned,
        primaryHuman.profile.handAnatomyTag,
        primaryHuman.displayName,
      );
      coreCleaned = rewriteBareHandInsertMentions(
        coreCleaned,
        primaryHuman.profile.handAnatomyTag,
        primaryHuman.displayName,
      );
      holdCleaned = rewriteBareHandInsertMentions(
        holdCleaned,
        primaryHuman.profile.handAnatomyTag,
        primaryHuman.displayName,
      );
    }
  }

  // Rule A: Closed-lips repose ONLY on populated face/body silent/VO shots (NEVER on 0-person, hand-only inserts, or vocal_nonverbal!)
  const coreAlreadyUnpopulated = /\bcompletely\s+(?:unpopulated|free\s+of\s+human)/i.test(
    coreCleaned,
  );
  const vocalSpeakerLabel =
    primarySubjectTag ??
    sanitizeQuoteFreeDialogue(
      primaryLine?.speaker || rawInput.speakerDisplayName || 'character',
    ).cleaned;
  const closedMouthActionNote =
    population.visibleHumanCount === 0
      ? coreAlreadyUnpopulated
        ? ''
        : population.isPetOnlyShot
          ? ' Completely free of human presence onscreen.'
          : ' Completely unpopulated frame with zero human presence onscreen.'
      : population.isHandOnlyInsert
        ? ''
        : effectiveDelivery === 'vocal_nonverbal'
          ? ` ${vocalSpeakerLabel} animates mouth naturally while making the playful vocal sound, then settles into quiet composure when finished.`
          : isSilentOrVo
            ? ' Visible character keeps lips comfortably closed in silent repose.'
            : '';

  const rhythmClause = rhythmBubble
    ? ` ${cleanCompleteSentenceClause(cleanFlexibleText(rhythmBubble.promptClause), true)}`
    : '';
  const actionHeader = isVeoSplitBase
    ? `ACTION (8s BASE OF ${tGenStr}s REAL-TIME 1.0x):`
    : `ACTION (${tGenStr}s REAL-TIME 1.0x):`;
  const actionLine = isVeoSplitBase
    ? `${actionHeader} Continuous 8-second base take of ${tGenStr}-second cut-matched clip at natural 1.0x real-time motion speed (${tEditStr}s cut + 2s handles) and steady unbroken cadence. From 0s to 1s (Lead-In Handle): Quiet 1s pre-action settle holding the starting pose from Frame 0 — ${settleCleaned} From 1s to 8s (Core Cut Action Part 1): ${coreCleaned}${closedMouthActionNote}${rhythmClause}`
    : `${actionHeader} Continuous ${tGenStr}-second take at natural 1.0x real-time motion speed (${tEditStr}s cut + 2s handles) and steady unbroken cadence. From 0s to 1s (Lead-In Handle): Quiet 1s pre-action settle holding the starting pose from Frame 0 — ${settleCleaned} From 1s to ${coreEndStr}s (Core Cut Action — ${tEditStr}s): ${coreCleaned}${closedMouthActionNote} From ${coreEndStr}s to ${tGenStr}s (Lead-Out Handle): Clean 1s resting hold at the end pose — ${holdCleaned}${rhythmClause}`;

  // 4. STYLE & CONTINUITY LOCK slot (complete untruncated clauses + Rule C POPULATION LOCK + Rule D Turnaround Guard + Door/Prop Locks)
  const styleCore = styleBubble
    ? cleanCompleteSentenceClause(cleanFlexibleText(resolveBubbleContributionForFlow(styleBubble)), true)
    : '1980s hand-drawn 2D cel animation over poster-color gouache backgrounds.';
  const filmClause =
    filmBubbles.length > 0
      ? cleanCompleteSentenceClause(cleanFlexibleText(filmBubbles[0].promptClause), true)
      : '';
  const locClause = locLightBubble
    ? cleanCompleteSentenceClause(cleanFlexibleText(locLightBubble.promptClause), true)
    : `${eraYear} period practical daylight.`;
  const hasFreddieVisiblyInShot =
    Boolean(rawInput.hasFreddieInShot) &&
    population.visibleHumans.some((h) =>
      Boolean(
        h.characterKey?.startsWith('freddie_') ||
          /\bfreddie\b/i.test(`${h.handle ?? ''} ${h.displayName}`),
      ),
    );
  const activeCharLookBubble =
    population.visibleHumanCount > 0
      ? charLookBubbles.find((b) => {
          const clause = b.promptClause || '';
          if (/\bfreddie\b/i.test(clause) && !hasFreddieVisiblyInShot) return false;
          return true;
        })
      : undefined;
  const charStateClause =
    population.visibleHumanCount === 0
      ? ''
      : activeCharLookBubble
        ? cleanCompleteSentenceClause(cleanFlexibleText(activeCharLookBubble.promptClause), true)
        : hasFreddieVisiblyInShot
          ? rawInput.freddieWatchAllowed
            ? '17-year-old teenage male boy Freddie wears his scratched 10th-birthday stainless wristwatch on his left wrist.'
            : '17-year-old teenage male boy Freddie has a bare watchless left wrist.'
          : '';
  const printStateClause =
    rawInput.painterlyNonGibberishPrintLock || propLockBubbles.length > 0
      ? 'Paper, folders, and signs stay painterly and blank.'
      : '';
  const customNotesClause = rawInput.customStyleNotes?.trim()
    ? cleanCompleteSentenceClause(cleanFlexibleText(rawInput.customStyleNotes), true)
    : '';
  const activeStoryBeatBubbles =
    population.visibleHumanCount === 0
      ? storyBeatBubbles.filter((b) => b.id !== 'beat_listener_reaction_ma')
      : storyBeatBubbles;
  const storyBeatClause =
    activeStoryBeatBubbles.length > 0
      ? cleanCompleteSentenceClause(
          cleanFlexibleText(resolveBubbleContributionForFlow(activeStoryBeatBubbles[0])),
          true,
        )
      : '';
  const wildcardClause =
    wildcardFlexible.length > 0
      ? cleanCompleteSentenceClause(
          cleanFlexibleText(
            wildcardFlexible.map((w) => resolveBubbleContributionForFlow(w)).join(' '),
          ),
          true,
        )
      : '';
  // Honor lock_exact_prompt verbatim (with code-bracket & ellipsis safety only)
  const lockedExactParts = lockedBubbles.map((lb) =>
    stripUiEllipses(lb.promptClause.replace(/[{}\[\]`]/g, '').trim()),
  );

  // Rule C, Rule D, and Door/Prop Continuity clauses are ALWAYS preserved verbatim (never passed through negative rewriter or compaction!)
  const populationLockClause = buildPopulationLockClause(population);
  const turnaroundGuardClause = buildTurnaroundAntiCloningClause(
    population.attachedHumanTurnaroundHandles,
  );

  const zeroPersonSafeClause = (clause: string): string =>
    population.visibleHumanCount === 0
      ? stripZeroPersonLipAndVisibleCharPhrases(clause)
      : clause;

  const styleParts = [
    zeroPersonSafeClause(styleCore),
    zeroPersonSafeClause(filmClause),
    zeroPersonSafeClause(storyBeatClause),
    zeroPersonSafeClause(locClause),
    zeroPersonSafeClause(charStateClause),
    zeroPersonSafeClause(printStateClause),
    zeroPersonSafeClause(customNotesClause),
    zeroPersonSafeClause(wildcardClause),
    ...lockedExactParts.map((lp) => zeroPersonSafeClause(lp)),
    trajectoryContinuity.doorLockClause,
    trajectoryContinuity.propLockClause,
    populationLockClause,
    turnaroundGuardClause,
  ]
    .map((p) => stripUiEllipses(p.trim()))
    .filter(Boolean);

  const styleLine = `STYLE & CONTINUITY LOCK: ${styleParts.join(' ')}`;

  // 5. AUDIO slot (5 distinct delivery states + Rule A zero-person hygiene + explicit gender/age onscreen speaker tag)
  let audioLine: string;
  let spokenWordCount = 0;
  let needsMultiClipSplit = false;
  let splitSegments: string[] = [];

  if (effectiveDelivery === 'vocal_nonverbal') {
    const { cleaned: rawVocalCleaned, hadQuotes: vocalHadQuotes } =
      sanitizeQuoteFreeDialogue(rawSpokenCandidate);
    if (vocalHadQuotes) {
      registerFix(
        'QUOTES_IN_DIALOGUE',
        'Removed quotation marks and contractions from vocal sound description to prevent burned-in Flow subtitles.',
      );
    }
    const cleanVocalSound = cleanFlexibleText(rawVocalCleaned, false);
    const speaker = sanitizeQuoteFreeDialogue(
      primaryLine?.speaker || rawInput.speakerDisplayName || 'Character',
    ).cleaned;
    const candidateHandle =
      primaryLine?.speakerHandle ??
      rawInput.speakerHandle ??
      effectiveCharacterHandle;
    const speakerProfile = resolveCharacterGenderAgeProfile({
      handle: candidateHandle,
      name: speaker,
      characterKey:
        candidateHandle === effectiveCharacterHandle ? rawInput.characterKey : undefined,
    });
    const speakerGenderPrefix = !speakerProfile.isPet
      ? `${speakerProfile.audioSafeGenderAgeTag} `
      : '';
    const speakerWithHandle =
      candidateHandle && activeHandles.includes(candidateHandle)
        ? `${speakerGenderPrefix}${candidateHandle} ${speaker}`
        : `${speakerGenderPrefix}${speaker}`;
    const rawVocalDesc = sanitizeQuoteFreeDialogue(
      primaryLine?.parenthetical || rawInput.dialogueTone || 'playful vocal sound',
    )
      .cleaned.replace(/^[(\s]+|[)\s]+$/g, '')
      .trim();
    const descPhrase = rawVocalDesc
      ? `${/^[aeiou]/i.test(rawVocalDesc) ? 'an' : 'a'} ${rawVocalDesc}`
      : 'a vocal sound';
    const soundTail = cleanVocalSound ? ` ${cleanVocalSound}` : '';
    if (population.visibleHumanCount === 0) {
      audioLine =
        'AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.';
    } else {
      audioLine = `AUDIO: Clean dry solo human voice of ${speakerWithHandle} making ${descPhrase}${soundTail} synced naturally to their mouth, settling into quiet silence when finished. Zero synthetic sound effects, zero other voices, and no background music.`;
    }
  } else if (
    (effectiveDelivery === 'onscreen' || effectiveDelivery === 'offscreen_os') &&
    rawSpokenCandidate.trim()
  ) {
    const { cleaned, hadQuotes } = sanitizeQuoteFreeDialogue(rawSpokenCandidate);
    if (hadQuotes) {
      registerFix(
        'QUOTES_IN_DIALOGUE',
        'Removed quotation marks and contractions from spoken dialogue to prevent burned-in Flow subtitles.',
      );
    }
    const cleanDialogueSafe = cleanFlexibleText(cleaned, false);
    spokenWordCount = countWords(cleanDialogueSafe);
    if (spokenWordCount > spokenWordCap) {
      needsMultiClipSplit = true;
      splitSegments = splitSpokenDialogueForWordCap(cleanDialogueSafe, spokenWordCap);
      issues.push({
        code: 'WORD_RATE_EXCEEDED',
        severity: 'warning',
        target: 'flow',
        message: `Spoken dialogue has ${spokenWordCount} words, exceeding the ${spokenWordCap}-word cap for ${durationLabel}; split into ${splitSegments.length} clips.`,
        splitSuggestion: splitSegments,
      });
    } else {
      splitSegments = [cleanDialogueSafe];
    }
    const speaker = sanitizeQuoteFreeDialogue(
      primaryLine?.speaker || rawInput.speakerDisplayName || 'Character',
    ).cleaned;
    const candidateHandle =
      primaryLine?.speakerHandle ??
      rawInput.speakerHandle ??
      (effectiveDelivery === 'onscreen' ? effectiveCharacterHandle : null);
    const speakerProfile = resolveCharacterGenderAgeProfile({
      handle: candidateHandle,
      name: speaker,
      characterKey:
        candidateHandle === effectiveCharacterHandle ? rawInput.characterKey : undefined,
    });
    const speakerGenderPrefix = !speakerProfile.isPet
      ? `${speakerProfile.audioSafeGenderAgeTag} `
      : '';
    const speakerWithHandle =
      candidateHandle && activeHandles.includes(candidateHandle)
        ? `${speakerGenderPrefix}${candidateHandle} ${speaker}`
        : `${speakerGenderPrefix}${speaker}`;
    const spokenForClip = needsMultiClipSplit ? splitSegments[0] : cleanDialogueSafe;

    if (effectiveDelivery === 'offscreen_os') {
      const cleanOsTone = sanitizeQuoteFreeDialogue(
        primaryLine?.parenthetical || rawInput.dialogueTone || '',
      )
        .cleaned.replace(/^[(\s]+|[)\s]+$/g, '')
        .trim();
      const osToneClause = cleanOsTone
        ? ` in ${/^[aeiou]/i.test(cleanOsTone) ? 'an' : 'a'} ${cleanOsTone} voice`
        : '';
      const osCallout = spokenForClip
        ? ` From off-screen, ${speaker} calls out${osToneClause}: ${spokenForClip}.`
        : '';
      const osGuide = spokenForClip
        ? ` NLE O.S. DIALOGUE TRACK — ${speaker.toUpperCase()} (O.S.): ${spokenForClip}`
        : '';
      audioLine =
        population.visibleHumanCount === 0 || population.isHandOnlyInsert
          ? `AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen.${osCallout} Zero sound effects, zero ambient foley, no background music.${osGuide}`
          : `AUDIO: Pure silent video output only, closed silent lips (zero onscreen lip-sync).${osCallout} Zero sound effects, zero ambient foley, no background music.${osGuide}`;
    } else {
      const cleanTone = sanitizeQuoteFreeDialogue(
        primaryLine?.parenthetical || rawInput.dialogueTone || '',
      )
        .cleaned.replace(/^[(\s]+|[)\s]+$/g, '')
        .trim();
      const toneClause = cleanTone
        ? ` in ${/^[aeiou]/i.test(cleanTone) ? 'an' : 'a'} ${cleanTone} voice`
        : ' in a clear natural voice';
      audioLine = `AUDIO: Dry isolated dialogue voice track only with zero sound effects and zero ambient foley; ${speakerWithHandle} says${toneClause}: ${spokenForClip}, no background music.`;
    }
  } else if (effectiveDelivery === 'voiceover_vo') {
    const { cleaned: voCleaned, hadQuotes: voHadQuotes } =
      sanitizeQuoteFreeDialogue(rawSpokenCandidate);
    if (voHadQuotes) {
      registerFix(
        'QUOTES_IN_DIALOGUE',
        'Removed quotation marks and contractions from voiceover line.',
      );
    }
    const voSafe = voCleaned ? cleanFlexibleText(voCleaned, false) : '';
    const voSpeaker = sanitizeQuoteFreeDialogue(
      primaryLine?.speaker ||
        rawInput.voiceoverSpeakerName ||
        rawInput.speakerDisplayName ||
        'Narrator',
    ).cleaned;

    if (voFlowMode === 'scratch_flow' && voSafe) {
      spokenWordCount = countWords(voSafe);
      if (spokenWordCount > spokenWordCap) {
        needsMultiClipSplit = true;
        splitSegments = splitSpokenDialogueForWordCap(voSafe, spokenWordCap);
        issues.push({
          code: 'WORD_RATE_EXCEEDED',
          severity: 'warning',
          target: 'flow',
          message: `Scratch voiceover has ${spokenWordCount} words, exceeding the ${spokenWordCap}-word cap for ${durationLabel}; split into ${splitSegments.length} clips.`,
          splitSuggestion: splitSegments,
        });
      } else {
        splitSegments = [voSafe];
      }
      const voForClip = needsMultiClipSplit ? splitSegments[0] : voSafe;
      const scratchVisualClause =
        population.visibleHumanCount === 0 || population.isHandOnlyInsert
          ? 'over a completely unpopulated frame with zero human presence onscreen'
          : 'while onscreen character keeps closed silent lips';
      audioLine = `AUDIO: Dry isolated dialogue voice track only with zero sound effects and zero ambient foley. Unseen off-camera narrator voiceover ${voSpeaker} says steadily: ${voForClip}, ${scratchVisualClause}, no background music.`;
    } else {
      const guideSuffix = voSafe
        ? ` NLE V.O. GUIDE TRACK — ${voSpeaker.toUpperCase()} (V.O.): ${voSafe}`
        : '';
      audioLine =
        population.visibleHumanCount === 0 || population.isHandOnlyInsert
          ? `AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.${guideSuffix}`
          : `AUDIO: Pure silent video output only, silent closed lips. Natural closed silent lips with zero onscreen lip-sync, zero sound effects, zero ambient foley, no background music.${guideSuffix}`;
    }
  } else {
    audioLine =
      population.visibleHumanCount === 0
        ? 'AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.'
        : population.isHandOnlyInsert
          ? 'AUDIO: Pure silent video output only on a hand-insert close-up with zero faces onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.'
          : 'AUDIO: Pure silent video output only, silent closed lips (natural closed silent lips). No spoken dialogue, zero sound effects, zero ambient foley, no background music.';
  }
  audioLine = audioLine.replace(/["'“”‘’{}\[\]`\u2026]/g, '');

  // Assemble full untruncated 5-slot prompt (never mid-sentence slice CAMERA, ACTION, STAGING, POPULATION LOCK, DOOR & PROP LOCK, or AUDIO)
  const lines = [cameraLine, ingredientsLine, actionLine, styleLine, audioLine];
  let compiledFlowPrompt = lines.join('\n');
  let flowWordCount = countWords(compiledFlowPrompt);

  if (flowWordCount < 75) {
    const padAnchor = `Architectural walls, natural ${eraYear} lighting temperature, grounded gravity physics, and steady single-frame eyeline remain locked cleanly across every frame of this take.`;
    lines[3] = `${lines[3]} ${padAnchor}`;
    compiledFlowPrompt = lines.join('\n');
    flowWordCount = countWords(compiledFlowPrompt);
  }

  if (flowWordCount < 70 || flowWordCount > 360) {
    issues.push({
      code: 'WORD_COUNT_OUT_OF_BAND',
      severity: 'warning',
      target: 'flow',
      message: `Flow prompt is ${flowWordCount} words (recommended range: 75-340 words including Cut-Matched Handles & Continuity Locks).`,
    });
  }

  const hasBlockers = issues.some((i) => i.severity === 'blocker');
  const renderSafetyReport: RenderSafetyReport = {
    isRenderSafe: !hasBlockers && !needsMultiClipSplit,
    flowWordCount,
    spokenWordCount,
    spokenWordCap,
    activeHandleCount: activeHandles.length,
    needsMultiClipSplit,
    splitSegments,
    autoFixedRules,
    issues,
  };

  // Pure plain-English direction & dialogue for the Inspector editable prompt box (zero filenames, zero @Handles, zero UI ellipses)
  const plainStagingBody = stripUiEllipses(
    rawInput.stagingGuide
      ? `${rawInput.stagingGuide.locationOrCabinLine}. ${rawInput.stagingGuide.charactersAndPropsLine}${ensembleSuffix}.`
      : stripPlateFilenamesAndHandlesFromProse(
          ingredientsLine.replace(/^INGREDIENTS:\s*/i, ''),
        ),
  );
  const plainDirectionPrompt = stripUiEllipses(
    stripPlateFilenamesAndHandlesFromProse(
      [
        lines[0],
        `STAGING: ${plainStagingBody}`,
        lines[2],
        lines[3],
        lines[4],
      ].join('\n'),
    ),
  );

  return {
    compiledFlowPrompt,
    plainDirectionPrompt,
    renderSafetyReport,
    resolvedBubbles,
  };
}

/**
 * Compiles Tier 3 per-shot 3D Previz sections (`worldSetRef` link, deduplicated `CAM_<X>` cut
 * with a single canonical focal length, and cumulative `24.000 fps` `F<Start>–F<End>` action slice)
 * alongside the combined shot copy string — zero per-shot Scene Builder duplication.
 */
export function compileBlenderHiggsfieldShotSections(
  rawInput: DualCompileShotInput,
  resolvedBubbles?: PromptBubble[],
): {
  compiledBlenderPrompt: string;
  blenderSections: BlenderPrevizSections;
} {
  const bubbles =
    resolvedBubbles ??
    buildBaselineBubblesForShot({
      sceneNumber: rawInput.sceneNumber,
      slugline: rawInput.slugline,
      era: rawInput.era,
      visualStylePreset: rawInput.visualStylePreset,
      cameraLockPreset: rawInput.cameraLockPreset,
      pacingMode: rawInput.pacingMode,
      lensMm: rawInput.lensMm,
      speechMode: rawInput.speechMode,
      closedMouthOnVoiceover: rawInput.closedMouthOnVoiceover,
      isChairFreePov: rawInput.isChairFreePov,
      painterlyNonGibberishPrintLock: rawInput.painterlyNonGibberishPrintLock,
      freddieWatchAllowed: rawInput.freddieWatchAllowed,
      hasFreddieInShot: rawInput.hasFreddieInShot,
      characterHandle: rawInput.characterHandle,
      sceneHandles: rawInput.sceneHandles,
      combinedSceneText: `${rawInput.title} ${rawInput.settleBeat0to2s} ${rawInput.coreActionBeat2to13s}`,
      isNocturnal: rawInput.isNocturnal,
      existingBubbles: rawInput.bubbles,
      hasArtistEdits: rawInput.hasArtistEdits,
    });

  const canonicalFocalMm =
    rawInput.canonicalFocalMm ??
    resolveCanonicalFocalMm(rawInput.lensMm, rawInput.shotScaleLabel, 35);

  const strip2DPaint = (txt: string): string => {
    PAINT_2D_LEAK_REGEX.lastIndex = 0;
    return stripConflictingFocalLengths(
      stripHardcodedFrameBoilerplate(
        txt
          .replace(PAINT_2D_LEAK_REGEX, 'clean matte primitive surface')
          .replace(/[{}\[\]`]/g, '')
          .replace(/\s+/g, ' ')
          .trim(),
      ),
      canonicalFocalMm,
    );
  };

  const flowMode: DualFlowGenerationMode = rawInput.flowMode ?? 'OMNI_FLASH_15S_720P';
  const durSec =
    typeof rawInput.durationSec === 'number' && rawInput.durationSec > 0
      ? rawInput.durationSec
      : flowMode === 'VEO_31_8S_EXTEND'
        ? 8
        : 15;
  const frames24 = Math.max(24, Math.round(durSec * 24));
  const startFrame = Math.max(1, rawInput.sceneTimelineStartFrame24 ?? 1);
  const endFrame = Math.max(
    startFrame,
    rawInput.sceneTimelineEndFrame24 ?? startFrame + frames24 - 1,
  );
  const midFrame = Math.round((startFrame + endFrame) / 2);
  const startSec = ((startFrame - 1) / 24).toFixed(1);
  const midSec = ((midFrame - 1) / 24).toFixed(1);
  const endSec = (endFrame / 24).toFixed(1);
  const frameWindowStr = formatFrameWindowLabel(startFrame, endFrame);

  const rawRoomHandle = rawInput.sceneHandles?.[0] ?? '@Scene_World_01';
  const roomName = rawInput.locationName || rawInput.slugline;
  const worldIdent = normalizeWorldLocationIdentity(rawRoomHandle, roomName);
  const worldHandle = rawInput.worldHandle ?? worldIdent.worldHandle;
  const worldCollectionName = rawInput.worldCollectionName ?? worldIdent.blenderCollectionName;

  const eraYear = extractEraYear(rawInput.era);
  const isNocturnal =
    Boolean(rawInput.isNocturnal) || /\b(?:NIGHT|MIDNIGHT|12:28)\b/i.test(rawInput.slugline);
  const lightingSummary =
    rawInput.worldLightingLabel ??
    (isNocturnal ? 'Night Rig (2400K Lamp)' : `Daylight Rig (3800K ${eraYear})`);
  const worldSetRef = `Inherited World: ${worldHandle} (${worldCollectionName}) · ${lightingSummary}`;

  const previzBubbles = bubbles.filter(
    (b) => b.category === 'previz_3d' && b.id !== 'previz_greybox_mannequin_default',
  );
  const custom3dNotes = bubbles.filter(
    (b) => b.category !== 'previz_3d' && Boolean(b.blenderClause?.trim()) && b.isCustomOther,
  );
  const filmBubble = bubbles.find((b) => b.category === 'film_discipline');

  const isCatShot = Boolean(rawInput.characterHandle?.startsWith('@Flores_Cat'));
  const charRigLabel = rawInput.characterHandle
    ? isCatShot
      ? `${rawInput.characterHandle} (14-inch quadruped feline armature)`
      : `${rawInput.characterHandle} (1.72m humanoid biped mannequin armature)`
    : 'Empty room / prop plate (zero character armature in frame)';

  const wristStateRig =
    rawInput.hasFreddieInShot || rawInput.characterHandle?.startsWith('@Freddie_')
      ? rawInput.freddieWatchAllowed === false || rawInput.sceneNumber < 28
        ? 'Left wrist bone: bare clean cylinder (zero watch socket)'
        : 'Left wrist bone: wristwatch torus prop attached to wrist socket'
      : 'Standard neutral limb sockets';

  const primaryLine3d = rawInput.dialogueLines?.[0];
  const effectiveDelivery3d: DialogueDeliveryType =
    rawInput.deliveryType ??
    primaryLine3d?.deliveryType ??
    (rawInput.closedMouthOnVoiceover || rawInput.speechMode === 'offscreen_voiceover'
      ? 'voiceover_vo'
      : rawInput.speechMode === 'onscreen_lip_sync' && rawInput.spokenDialogue?.trim()
        ? 'onscreen'
        : 'silent');

  const isSilentOrVo =
    effectiveDelivery3d === 'silent' ||
    effectiveDelivery3d === 'voiceover_vo' ||
    effectiveDelivery3d === 'offscreen_os' ||
    rawInput.closedMouthOnVoiceover ||
    rawInput.speechMode === 'offscreen_voiceover' ||
    rawInput.speechMode === 'none';
  const jawRigState =
    effectiveDelivery3d === 'onscreen' && !isSilentOrVo
      ? 'Jaw bone active across 1.0x dialogue phonemes (audio lane: A1_LIPSYNC)'
      : effectiveDelivery3d === 'offscreen_os'
        ? 'Jaw bone locked closed at 0.0 deg on onscreen listener (audio lane: A1_OFFSCREEN_OS)'
        : effectiveDelivery3d === 'voiceover_vo'
          ? `Jaw bone locked closed at 0.0 deg (audio lane: ${rawInput.voFlowMode === 'scratch_flow' ? 'A2_SCRATCH_VO' : 'A2_NLE_VO_GUIDE'})`
          : 'Jaw bone locked closed at 0.0 deg (audio lane: PURE_SILENT_VIDEO)';

  const s0 = strip2DPaint(rawInput.settleBeat0to2s);
  const s1 = strip2DPaint(rawInput.coreActionBeat2to13s);
  const s2 = strip2DPaint(rawInput.landingHold13to15s);

  const timelineMotionLine = `24fps Keyframes (${frameWindowStr} · ${frames24}f) -> ${padFrame4(startFrame)} (${startSec}s): ${s0} | ${padFrame4(midFrame)} (${midSec}s): ${s1} | ${padFrame4(endFrame)} (${endSec}s): ${s2}`;

  const rigLines = [
    `[ACTION / RIG SLICE — ${frameWindowStr} (24fps)]`,
    `- Active Rig: ${charRigLabel} · ${wristStateRig} · ${jawRigState}.`,
    `- ${timelineMotionLine}`,
    ...(previzBubbles.length > 0
      ? [
          `- Previz Constraint: ${previzBubbles.map((b) => resolveBubbleContributionForBlender(b, canonicalFocalMm)).join(' | ')}`,
        ]
      : []),
    ...(custom3dNotes.length > 0
      ? [
          `- Artist 3D Note: ${custom3dNotes.map((b) => resolveBubbleContributionForBlender(b, canonicalFocalMm)).join(' | ')}`,
        ]
      : []),
  ];

  const rigMode: BlenderCameraRigMode =
    bubbles.find((b) => b.blenderCameraRig)?.blenderCameraRig ?? 'tripod_locked';
  const rigLabel =
    rigMode === 'handheld_phone_track'
      ? 'Higgsfield Phone-Tracked Handheld Camera (natural subtle 2mm operator breathing on Z/pitch)'
      : rigMode === 'dolly_pan_track'
        ? 'Smooth Linear Dolly Track Rig (single continuous floor rail trajectory)'
        : 'Locked Stationary Tripod Prime (zero translation, zero pan, level horizon)';

  const camId: BlenderCamId = rawInput.blenderCamId ?? 'CAM_A';
  const reuseBanner =
    rawInput.isReusedCam && rawInput.reusedCamFromShotId
      ? ` · Same as ${camId} (Reused from ${rawInput.reusedCamFromShotId})`
      : '';

  const filmSpec = filmBubble?.filmDisciplineId
    ? findFilmDiscipline(filmBubble.filmDisciplineId)
    : undefined;
  const cleanScaleLabel =
    stripConflictingFocalLengths(rawInput.shotScaleLabel, canonicalFocalMm) ||
    rawInput.shotScaleLabel;
  const eyelineNote = rawInput.eyelineLock
    ? `Subject eyeline axis locked ${rawInput.eyelineLock}.`
    : 'Neutral centered subject eyeline axis.';
  const povNote = rawInput.isChairFreePov
    ? ' Camera placed cleanly ahead of chair collider at 48-inch eye height.'
    : '';
  const filmCamNote = filmSpec
    ? ` Rig Direction: ${strip2DPaint(filmSpec.blenderCameraTranslation)}`
    : '';

  const cameraLines = [
    `[CAMERA CUT — ${camId} · ${canonicalFocalMm}mm${reuseBanner}]`,
    `- Camera Rig & Lens: ${canonicalFocalMm}mm prime (${cleanScaleLabel} · ${rawInput.compositionLabel}) mounted on ${rigLabel}.${povNote}`,
    `- Tracking & Spatial Axis: 24.000 fps NDF sync (${rawInput.shotId} · ${frameWindowStr} · ${frames24}f). ${eyelineNote}${filmCamNote}`,
  ];

  const blenderSections: BlenderPrevizSections = {
    worldSetRef,
    cameraTrack: cameraLines.join('\n'),
    characterRig: rigLines.join('\n'),
  };

  return {
    compiledBlenderPrompt: [
      blenderSections.worldSetRef,
      blenderSections.cameraTrack,
      blenderSections.characterRig,
    ].join('\n'),
    blenderSections,
  };
}

/**
 * Compiles the Default Side-by-Side Blender + Higgsfield 3D Previz Prompt automatically
 * for every shot — producing low-poly greybox room geometry, 24fps rig timeline motion,
 * and Higgsfield phone/tripod camera tracking with ZERO 2D paint vocabulary leakage.
 */
export function compileBlenderHiggsfieldShotPrompt(
  rawInput: DualCompileShotInput,
  resolvedBubbles?: PromptBubble[],
): string {
  return compileBlenderHiggsfieldShotSections(rawInput, resolvedBubbles).compiledBlenderPrompt;
}

export function compileDualShotPrompts(
  rawInput: DualCompileShotInput,
): DualCompiledShotPrompts {
  const { compiledFlowPrompt, plainDirectionPrompt, renderSafetyReport, resolvedBubbles } =
    compileFlowShotPrompt(rawInput);
  const { compiledBlenderPrompt, blenderSections } =
    compileBlenderHiggsfieldShotSections(rawInput, resolvedBubbles);
  return {
    shotId: rawInput.shotId,
    bubbles: resolvedBubbles,
    compiledFlowPrompt,
    plainDirectionPrompt,
    compiledBlenderPrompt,
    blenderSections,
    renderSafetyReport,
    hasArtistEdits: Boolean(rawInput.hasArtistEdits),
  };
}

export function compileFlowScenePrompts(
  sceneInput: DualCompileSceneInput,
): {
  combinedFlowScenePrompt: string;
  shots: Array<{
    shotId: string;
    compiledFlowPrompt: string;
    renderSafetyReport: RenderSafetyReport;
    bubbles: PromptBubble[];
  }>;
} {
  const compiledShots = sceneInput.shots.map((s) => {
    const res = compileFlowShotPrompt(s);
    return {
      shotId: s.shotId,
      compiledFlowPrompt: res.compiledFlowPrompt,
      renderSafetyReport: res.renderSafetyReport,
      bubbles: res.resolvedBubbles,
    };
  });

  const header = [
    `RENDER-SAFE GOOGLE FLOW SCENE PACK — ${sceneInput.sceneCode} (${sceneInput.slugline})`,
    `Title: ${sceneInput.title} · Era: ${sceneInput.era} · Shots: ${compiledShots.length}`,
    '',
  ];
  const body = compiledShots.flatMap((cs) => [
    `=== ${cs.shotId} ===`,
    cs.compiledFlowPrompt,
    '',
  ]);

  return {
    combinedFlowScenePrompt: [...header, ...body].join('\n'),
    shots: compiledShots,
  };
}

export function compileBlenderHiggsfieldScenePrompts(
  sceneInput: DualCompileSceneInput,
): {
  combinedBlenderScenePrompt: string;
  blenderSceneStage: BlenderSceneStageSpec;
  shots: Array<{
    shotId: string;
    compiledBlenderPrompt: string;
    blenderSections: BlenderPrevizSections;
  }>;
} {
  const rawFirstHandle = (sceneInput.shots[0]?.sceneHandles?.[0] ?? '@Scene_World_01') as `@${string}`;
  const rawFirstLoc = sceneInput.shots[0]?.locationName ?? sceneInput.slugline;
  const worldIdent = normalizeWorldLocationIdentity(rawFirstHandle, rawFirstLoc);
  const isNocturnal = /\b(?:NIGHT|MIDNIGHT|12:28)\b/i.test(sceneInput.slugline);
  const lightingClock: LightingClock = isNocturnal ? 'NIGHT' : 'DAY';

  const poolResult = assignSceneMasterCameraPoolAndTimeline(
    sceneInput.shots.map((s) => ({
      shotId: s.shotId,
      shotNumber: s.shotNumber,
      title: s.title,
      lensMm: s.lensMm,
      shotScaleLabel: s.shotScaleLabel,
      compositionLabel: s.compositionLabel,
      rigMode:
        s.bubbles?.find((b) => b.blenderCameraRig)?.blenderCameraRig ?? 'tripod_locked',
      eyelineLock: s.eyelineLock,
      editorialDurationSec: toWholeCutSeconds(s.durationSec ?? 5, 2, 13),
      isChairFreePov: s.isChairFreePov,
      characterHandle: s.characterHandle,
      trackRole: s.trackRole,
    })),
  );

  const castMap = new Map<string, { handle: `@${string}`; label: string; isCat: boolean }>();
  const propMap = new Map<string, { handle: `@${string}`; label: string }>();
  for (const s of sceneInput.shots) {
    if (s.characterHandle && !castMap.has(s.characterHandle)) {
      castMap.set(s.characterHandle, {
        handle: s.characterHandle,
        label: s.characterLabel ?? s.characterHandle.replace(/^@/, '').replace(/_/g, ' '),
        isCat: s.characterHandle.startsWith('@Flores_Cat'),
      });
    }
    for (const ph of (s.sceneHandles ?? []).slice(1)) {
      if (!propMap.has(ph)) {
        propMap.set(ph, {
          handle: ph,
          label: ph.replace(/^@/, '').replace(/_/g, ' '),
        });
      }
    }
  }

  const blenderSceneStage = buildBlenderSceneStageSpec({
    sceneNumber: sceneInput.sceneNumber,
    sceneCode: sceneInput.sceneCode,
    slugline: sceneInput.slugline,
    era: sceneInput.era,
    lightingClock,
    primaryRoomHandle: worldIdent.worldHandle,
    primaryRoomLabel: worldIdent.cleanLocationName,
    sharedSceneNumbers: [sceneInput.sceneNumber],
    castRigs: Array.from(castMap.values()),
    propProxies: Array.from(propMap.values()),
    cameraPool: poolResult.cameraPool,
  });

  const compiledShots = sceneInput.shots.map((s, idx) => {
    const a = poolResult.assignments[idx];
    const enriched: DualCompileShotInput = a
      ? {
          ...s,
          blenderCamId: a.camId,
          canonicalFocalMm: a.canonicalFocalMm,
          isReusedCam: a.isReusedCam,
          reusedCamFromShotId: a.reusedCamFromShotId,
          sceneTimelineStartFrame24: a.sceneTimelineStartFrame24,
          sceneTimelineEndFrame24: a.sceneTimelineEndFrame24,
          worldHandle: blenderSceneStage.worldHandle,
          worldCollectionName: blenderSceneStage.worldCollectionName,
          worldLightingLabel: blenderSceneStage.lightingRigLabel,
        }
      : s;
    const { compiledBlenderPrompt, blenderSections } =
      compileBlenderHiggsfieldShotSections(enriched);
    return {
      shotId: s.shotId,
      compiledBlenderPrompt,
      blenderSections,
    };
  });

  const header = [
    `BLENDER + HIGGSFIELD 3D PREVIZ SCENE PACK — ${sceneInput.sceneCode} (${sceneInput.slugline})`,
    `FPS: 24.000 NDF · Shots: ${compiledShots.length} · Total Scene Frames: ${poolResult.totalSceneFrames24}f`,
    '',
    blenderSceneStage.worldSetPrompt,
    '',
    blenderSceneStage.stageLightingAndCastPrompt,
    '',
  ];
  const body = compiledShots.flatMap((cs) => [
    `=== ${cs.shotId} [3D PREVIZ] ===`,
    cs.compiledBlenderPrompt,
    '',
  ]);

  return {
    combinedBlenderScenePrompt: [...header, ...body].join('\n'),
    blenderSceneStage,
    shots: compiledShots,
  };
}

export function compileDualScenePrompts(
  sceneInput: DualCompileSceneInput,
): DualCompiledScenePrompts {
  const sceneBubbles =
    sceneInput.sceneBubbles && sceneInput.sceneBubbles.length > 0
      ? sceneInput.sceneBubbles
      : buildBaselineBubblesForScene({
          sceneNumber: sceneInput.sceneNumber,
          slugline: sceneInput.slugline,
          era: sceneInput.era,
          pacingMode: sceneInput.pacingMode,
        });

  const shots = sceneInput.shots.map((s) => compileDualShotPrompts(s));
  const safeShots = shots.filter((s) => s.renderSafetyReport.isRenderSafe).length;
  const splitWarningsCount = shots.filter(
    (s) => s.renderSafetyReport.needsMultiClipSplit,
  ).length;
  const totalAutoFixes = shots.reduce(
    (sum, s) => sum + s.renderSafetyReport.autoFixedRules.length,
    0,
  );
  const hasBlockers = shots.some((s) =>
    s.renderSafetyReport.issues.some((i) => i.severity === 'blocker'),
  );

  const combinedFlowScenePrompt = [
    `RENDER-SAFE GOOGLE FLOW SCENE PACK — ${sceneInput.sceneCode} (${sceneInput.slugline})`,
    `Title: ${sceneInput.title} · Era: ${sceneInput.era} · Shots: ${shots.length} · Safe: ${safeShots}/${shots.length}`,
    '',
    ...shots.flatMap((cs) => [`=== ${cs.shotId} ===`, cs.compiledFlowPrompt, '']),
  ].join('\n');

  const blenderStageOut = compileBlenderHiggsfieldScenePrompts(sceneInput);
  const combinedBlenderScenePrompt = blenderStageOut.combinedBlenderScenePrompt;

  return {
    sceneNumber: sceneInput.sceneNumber,
    sceneCode: sceneInput.sceneCode,
    sceneBubbles,
    combinedFlowScenePrompt,
    combinedBlenderScenePrompt,
    shots,
    sceneSafetySummary: {
      totalShots: shots.length,
      safeShots,
      splitWarningsCount,
      totalAutoFixes,
      hasBlockers,
    },
  };
}

export function yieldToIdleSlice(): Promise<void> {
  return new Promise<void>((resolve) => {
    const g = globalThis as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    };
    if (typeof g.requestIdleCallback === 'function') {
      g.requestIdleCallback(() => resolve(), { timeout: 32 });
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Non-blocking chunked batch compiler yielding via `requestIdleCallback` (with `setTimeout` fallback)
 * between 15-scene slices so full-film checks (~135 scenes / ~1,914+ shots) never drop frames.
 */
export async function compileAllScenesChunked<TOut = DualCompiledScenePrompts>(
  sceneInputs: readonly DualCompileSceneInput[],
  options: {
    chunkSize?: number;
    signal?: AbortSignal;
    onProgress?: (progress: ChunkedDualCompileProgress) => void;
    transform?: (compiled: DualCompiledScenePrompts) => TOut;
  } = {},
): Promise<TOut[]> {
  const chunkSize = Math.max(1, options.chunkSize ?? 15);
  const totalScenes = sceneInputs.length;
  const results: TOut[] = [];

  for (let i = 0; i < totalScenes; i += chunkSize) {
    if (options.signal?.aborted) {
      break;
    }
    const batch = sceneInputs.slice(i, i + chunkSize);
    for (const sc of batch) {
      const compiled = compileDualScenePrompts(sc);
      results.push(
        options.transform
          ? options.transform(compiled)
          : (compiled as unknown as TOut),
      );
    }
    const completedScenes = Math.min(totalScenes, i + batch.length);
    options.onProgress?.({
      completedScenes,
      totalScenes,
      percent: totalScenes === 0 ? 100 : Math.round((completedScenes / totalScenes) * 100),
    });
    if (completedScenes < totalScenes) {
      await yieldToIdleSlice();
    }
  }

  return results;
}

/**
 * Generates a clean, zero-dependency Blender 4.2+ / 5.1+ Python (`bpy`) 3-Tier greybox script
 * (`SC<NNN>_Blender_Blockout.py`):
 * 1. Checks & reuses `01_WORLD_SET_<LocationId>` from `bpy.data.collections` (zero duplicate walls)
 * 2. Builds `02_LIGHTING_<SceneId>`, `03_CAST_RIGS_<SceneId>`, `04_PROPS_<SceneId>`, `05_CAMERAS_<SceneId>`
 * 3. Spawns only deduplicated `CAM_A..CAM_E` cameras (`cam_data.lens`, `sensor_width = 36.0`)
 * 4. Sets `24.000 fps` timeline cuts and binds `marker.camera = cam_obj` on every timeline marker.
 */
export function buildSceneBlenderBlockoutPyScript(pkg: {
  sceneCode: string;
  slugline: string;
  title: string;
  era: string;
  roadmap?: {
    primarySceneIngredient?: { handle: string; label: string };
    propIngredients?: Array<{ handle: string; label: string }>;
    freddieWatchAllowed?: boolean;
  };
  blenderSceneStage?: BlenderSceneStageSpec;
  shots: Array<{
    shotId: string;
    shotNumber: number;
    title: string;
    lensMm: string;
    shotScaleLabel?: string;
    compositionLabel?: string;
    canonicalFocalMm?: number;
    blenderCamId?: BlenderCamId;
    sceneTimelineStartFrame24?: number;
    sceneTimelineEndFrame24?: number;
    editorialDurationSec: number;
    trackRole: string;
    characterIngredient?: {
      handle: string;
      label: string;
      characterKey?: string;
    } | null;
    sceneIngredients?: Array<{ handle: string; label: string; kind: string }>;
    bubbles?: PromptBubble[];
  }>;
}): string {
  const sceneCodeIdent = sanitizeBlenderIdent(pkg.sceneCode, 'SC001');
  const rawRoomHandle = pkg.roadmap?.primarySceneIngredient?.handle ?? '@Scene_World_01';
  const rawRoomLabel = pkg.roadmap?.primarySceneIngredient?.label ?? pkg.slugline;
  const worldIdent = normalizeWorldLocationIdentity(rawRoomHandle, rawRoomLabel);
  const worldColName = pkg.blenderSceneStage?.worldCollectionName ?? worldIdent.blenderCollectionName;
  const lightingColName = `02_LIGHTING_${sceneCodeIdent}`;
  const castColName = `03_CAST_RIGS_${sceneCodeIdent}`;
  const propsColName = `04_PROPS_${sceneCodeIdent}`;
  const camsColName = `05_CAMERAS_${sceneCodeIdent}`;

  const roomLabel = sanitizePyDocComment(pkg.blenderSceneStage?.worldHandle ?? worldIdent.worldHandle);
  const isNocturnal = /\b(?:NIGHT|MIDNIGHT|12:28)\b/i.test(pkg.slugline);

  const uniqueProps = new Map<string, string>();
  for (const s of pkg.shots) {
    for (const ing of s.sceneIngredients ?? []) {
      if (ing.kind === 'prop' && !uniqueProps.has(ing.handle)) {
        uniqueProps.set(ing.handle, ing.label);
      }
    }
  }
  const uniqueChars = new Map<string, { label: string; isCat: boolean }>();
  for (const s of pkg.shots) {
    const ch = s.characterIngredient;
    if (ch && !uniqueChars.has(ch.handle)) {
      uniqueChars.set(ch.handle, {
        label: ch.label,
        isCat: Boolean(ch.handle.startsWith('@Flores_Cat') || ch.characterKey?.includes('cat')),
      });
    }
  }

  // Fallback deduplicated camera pool when called directly without precomputed blenderSceneStage
  const fallbackPool = assignSceneMasterCameraPoolAndTimeline(
    pkg.shots.map((s) => ({
      shotId: s.shotId,
      shotNumber: s.shotNumber,
      title: s.title,
      lensMm: s.lensMm,
      shotScaleLabel: s.shotScaleLabel ?? 'Medium',
      compositionLabel: s.compositionLabel ?? 'Single',
      rigMode: s.bubbles?.some((b) => b.blenderCameraRig === 'handheld_phone_track')
        ? 'handheld_phone_track'
        : 'tripod_locked',
      editorialDurationSec: toWholeCutSeconds(s.editorialDurationSec || 5, 2, 13),
      characterHandle: (s.characterIngredient?.handle as `@${string}` | undefined) ?? null,
    })),
  );

  const cameraPool = pkg.blenderSceneStage?.cameraPool ?? fallbackPool.cameraPool;
  const effectiveCameraPool =
    cameraPool.length > 0
      ? cameraPool
      : [
          {
            camId: 'CAM_A' as BlenderCamId,
            roleLabel: 'Master Setup',
            canonicalFocalMm: 35,
            rigMode: 'tripod_locked' as const,
            eyelineAxis: 'Neutral centered axis',
            shotNumbers: [1],
            firstShotId: pkg.shots[0]?.shotId ?? `${sceneCodeIdent}_SH01`,
          },
        ];

  const camEntries = effectiveCameraPool.map((cam, idx) => {
    const angleDeg = -28 + idx * 14;
    const rigKind =
      cam.rigMode === 'handheld_phone_track'
        ? 'HANDHELD_PHONE'
        : cam.rigMode === 'dolly_pan_track'
          ? 'DOLLY_TRACK'
          : 'TRIPOD_LOCKED';
    return `    (${pyLiteral(cam.camId)}, ${pyLiteral(cam.roleLabel)}, ${cam.canonicalFocalMm.toFixed(1)}, ${angleDeg.toFixed(1)}, ${pyLiteral(rigKind)})`;
  });

  const shotsTuples: string[] = [];
  let maxEndFrame = 24;
  for (let i = 0; i < pkg.shots.length; i += 1) {
    const s = pkg.shots[i]!;
    const fallbackA = fallbackPool.assignments[i];
    const startF = s.sceneTimelineStartFrame24 ?? fallbackA?.sceneTimelineStartFrame24 ?? 1;
    const endF =
      s.sceneTimelineEndFrame24 ??
      fallbackA?.sceneTimelineEndFrame24 ??
      startF + secondsToFrames24(toWholeCutSeconds(s.editorialDurationSec || 5, 2, 13), 24) - 1;
    const camId = s.blenderCamId ?? fallbackA?.camId ?? 'CAM_A';
    const isHandheld = s.bubbles?.some((b) => b.blenderCameraRig === 'handheld_phone_track');
    const rigKind = isHandheld ? 'HANDHELD_PHONE' : 'TRIPOD_LOCKED';
    maxEndFrame = Math.max(maxEndFrame, endF);
    shotsTuples.push(
      `    (${pyLiteral(s.shotId)}, ${pyLiteral(camId)}, ${startF}, ${endF}, ${pyLiteral(rigKind)})`,
    );
  }

  const charEntries = Array.from(uniqueChars.entries()).map(
    ([h, info], idx) =>
      `    (${pyLiteral(sanitizeBlenderIdent(h, 'Subject'))}, ${pyLiteral(info.label)}, ${info.isCat ? 'True' : 'False'}, ${(idx * 1.4 - 0.7).toFixed(2)})`,
  );
  const propEntries = Array.from(uniqueProps.entries()).map(
    ([h, label], idx) =>
      `    (${pyLiteral(sanitizeBlenderIdent(h, 'Prop'))}, ${pyLiteral(label)}, ${(idx * 0.65 - 0.3).toFixed(2)})`,
  );

  return `#!/usr/bin/env python3
"""
Blender 4.2+ / 5.1+ 3-Tier Previz Blockout — ${sanitizePyDocComment(pkg.sceneCode)}
World Set: ${sanitizePyDocComment(worldColName)} (${roomLabel})
Slugline: ${sanitizePyDocComment(pkg.slugline)}
Title: ${sanitizePyDocComment(pkg.title)} (${sanitizePyDocComment(pkg.era)})
FPS: 24.000 NDF | Total Scene Frames: ${maxEndFrame}
"""
import bpy
import math


def ensure_collection(name, parent):
    if name in bpy.data.collections:
        col = bpy.data.collections[name]
    else:
        col = bpy.data.collections.new(name)
    if col.name not in parent.children:
        parent.children.link(col)
    return col


def link_exclusively(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def select_safe_render_engine(scene):
    available = {
        item.identifier
        for item in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items
    }
    for candidate in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE', 'CYCLES'):
        if candidate in available:
            scene.render.engine = candidate
            return candidate
    return scene.render.engine


def build_greybox_scene():
    scene = bpy.context.scene
    scene.render.fps = 24
    scene.render.fps_base = 1.0
    scene.frame_start = 1
    scene.frame_end = ${maxEndFrame}
    scene.timeline_markers.clear()
    select_safe_render_engine(scene)

    # Tier 1: Shared Location World Set (reused if already present in bpy.data.collections)
    world_col_name = ${pyLiteral(worldColName)}
    col_world = ensure_collection(world_col_name, scene.collection)

    if len(col_world.objects) == 0:
        bpy.ops.mesh.primitive_plane_add(size=6.0, location=(0.0, 0.0, 0.0))
        floor = bpy.context.active_object
        floor.name = ${pyLiteral(`Floor_1m_Grid_${worldIdent.locationId}`)}
        link_exclusively(floor, col_world)

        walls = [
            (${pyLiteral(`${worldIdent.locationId}_Wall_North`)}, (0.0, 2.6, 1.4), (6.0, 0.16, 2.8)),
            (${pyLiteral(`${worldIdent.locationId}_Wall_East`)}, (3.0, 0.0, 1.4), (0.16, 5.2, 2.8)),
            (${pyLiteral(`${worldIdent.locationId}_Wall_South`)}, (0.0, -2.6, 1.4), (6.0, 0.16, 2.8)),
            (${pyLiteral(`${worldIdent.locationId}_Wall_West`)}, (-3.0, 0.0, 1.4), (0.16, 5.2, 2.8)),
        ]
        for w_name, loc, dims in walls:
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
            w_obj = bpy.context.active_object
            w_obj.name = w_name
            w_obj.scale = dims
            link_exclusively(w_obj, col_world)

        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.4, 0.38))
        table = bpy.context.active_object
        table.name = ${pyLiteral(`${worldIdent.locationId}_Proxy_Table`)}
        table.scale = (1.4, 0.85, 0.76)
        link_exclusively(table, col_world)

    # Tier 2: Per-Scene Stage, Cast, Props & Master Cameras
    stage_root = ensure_collection(${pyLiteral(`${sceneCodeIdent}_Stage_Previz`)}, scene.collection)
    col_lights = ensure_collection(${pyLiteral(lightingColName)}, stage_root)
    col_chars = ensure_collection(${pyLiteral(castColName)}, stage_root)
    col_props = ensure_collection(${pyLiteral(propsColName)}, stage_root)
    col_cams = ensure_collection(${pyLiteral(camsColName)}, stage_root)

    # 2A. Scene Time-of-Day Lighting Rig
    light_name = ${pyLiteral(`Key_Light_${sceneCodeIdent}`)}
    light_data = bpy.data.lights.new(name=light_name, type=${isNocturnal ? "'POINT'" : "'AREA'"})
    light_data.energy = ${isNocturnal ? '140.0' : '260.0'}
    light_data.color = ${isNocturnal ? '(1.0, 0.78, 0.54)' : '(1.0, 0.94, 0.84)'}
    light_obj = bpy.data.objects.new(name=light_name, object_data=light_data)
    light_obj.location = (1.8, 1.8, 2.3)
    light_obj.rotation_euler = (math.radians(52.0), 0.0, math.radians(135.0))
    link_exclusively(light_obj, col_lights)

    # 2B. Cast Mannequin Rigs
    subjects = [
${charEntries.join(',\n')}
    ]
    for handle, label, is_cat, x_pos in subjects:
        height = 0.36 if is_cat else 1.72
        radius = 0.12 if is_cat else 0.24
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16,
            radius=radius,
            depth=height,
            location=(x_pos, 0.0, height / 2.0),
        )
        rig_obj = bpy.context.active_object
        rig_obj.name = f"Rig_{sceneCodeIdent}_{handle.lstrip('@')}"
        link_exclusively(rig_obj, col_chars)

    # 2C. Prop Bounding Boxes
    props = [
${propEntries.join(',\n')}
    ]
    for handle, label, x_off in props:
        bpy.ops.mesh.primitive_cube_add(size=0.22, location=(x_off, 0.4, 0.87))
        p_obj = bpy.context.active_object
        p_obj.name = f"Prop_{sceneCodeIdent}_{handle.lstrip('@')}"
        link_exclusively(p_obj, col_props)

    # 2D. Deduplicated Master Cameras (CAM_A..CAM_E, single canonical lens each)
    master_cameras = [
${camEntries.join(',\n')}
    ]
    cam_map = {}
    first_cam = None
    for cam_id, role_label, focal_mm, angle_deg, rig_kind in master_cameras:
        cam_data = bpy.data.cameras.new(name=f"${sceneCodeIdent}_{cam_id}")
        cam_data.lens = float(focal_mm)
        cam_data.sensor_width = 36.0
        cam_obj = bpy.data.objects.new(name=f"${sceneCodeIdent}_{cam_id}", object_data=cam_data)
        angle = math.radians(angle_deg)
        dist = 2.8 if focal_mm <= 35 else (2.1 if focal_mm <= 50 else 1.35)
        cam_obj.location = (math.sin(angle) * dist, -math.cos(angle) * dist, 1.48)
        cam_obj.rotation_euler = (math.radians(84.0), 0.0, angle)
        link_exclusively(cam_obj, col_cams)
        cam_map[cam_id] = cam_obj
        if first_cam is None:
            first_cam = cam_obj

    if first_cam is not None:
        scene.camera = first_cam

    # Tier 3: Cumulative 24.000 fps Timeline Cuts + Bind Camera to Markers
    shots = [
${shotsTuples.join(',\n')}
    ]
    for shot_id, cam_id, start_f, end_f, rig_kind in shots:
        marker = scene.timeline_markers.new(f"{shot_id}_{cam_id}", frame=start_f)
        if cam_id in cam_map:
            marker.camera = cam_map[cam_id]

    print(${pyLiteral(`Built ${sceneCodeIdent} 3-Tier previz scene`)} + f" (world={world_col_name}, cams={len(cam_map)}, shots={len(shots)}, end={scene.frame_end}f).")


if __name__ == "__main__":
    build_greybox_scene()
`;
}

/**
 * Optional `@google/genai` (`'gemini-4-hydrogen'`) assistant for polishing an artist's plain-English
 * bubble notes & 3D previz cues. Honors `lock_exact_prompt` by keeping exact prompt phrasing untouched,
 * and falls back cleanly when offline or when AI models are disabled.
 */
export async function polishBubbleDescriptionWithGemini(params: {
  bubble: PromptBubble;
  sceneContext: string;
  projectTitle: string;
  aiModelsEnabled: boolean;
  apiKey?: string | null;
  signal?: AbortSignal;
  customGenerator?: (prompt: string) => Promise<{
    promptClause?: string;
    artistDescription?: string;
    blenderClause?: string;
  }>;
}): Promise<{ bubble: PromptBubble; usedGemini: boolean; message: string }> {
  const { bubble } = params;
  const isLockedPrompt = bubble.authorityMode === 'lock_exact_prompt';

  if (params.customGenerator) {
    try {
      const patch = await params.customGenerator(
        `Project: ${params.projectTitle}\nScene: ${params.sceneContext}\nBubble: ${bubble.label}\nPrompt: ${bubble.promptClause}\nDescription: ${bubble.artistDescription}`,
      );
      const nextPrompt = isLockedPrompt
        ? bubble.promptClause
        : stripFlowForbiddenTokens(
            rewriteNegativeTokensAffirmatively(patch.promptClause ?? bubble.promptClause).text,
          ).text;
      return {
        bubble: {
          ...bubble,
          promptClause: nextPrompt || bubble.promptClause,
          artistDescription: (patch.artistDescription ?? bubble.artistDescription).trim(),
          blenderClause: (patch.blenderClause ?? bubble.blenderClause ?? '').trim() || bubble.blenderClause,
        },
        usedGemini: true,
        message: isLockedPrompt
          ? 'Polished artist description & 3D note with Gemini (locked exact prompt preserved).'
          : 'Polished prompt clause, description & 3D note with Gemini.',
      };
    } catch {
      return {
        bubble,
        usedGemini: false,
        message: 'Gemini polish failed; kept your current bubble text intact.',
      };
    }
  }

  const aiResult = await craftAiCore.requests.generateText({
    scopeKey: `bubble.polish.${bubble.id}`,
    aiModelsEnabled: params.aiModelsEnabled,
    apiKeyOverride: params.apiKey,
    externalSignal: params.signal,
    contents: `Refine this creative production bubble for "${params.projectTitle}" (${params.sceneContext}).
Bubble Label: ${bubble.label} (${bubble.category})
Prompt Authority Mode: ${bubble.authorityMode}
Current 2D Prompt Clause: ${bubble.promptClause}
Current Plain-English Artist Description: ${bubble.artistDescription}
Current 3D Blender / Higgsfield Note: ${bubble.blenderClause ?? ''}
Rules:
1. Convert any negative phrasing into clear affirmative visual phrasing.
2. NEVER mention copyrighted film titles inside promptClause.
3. Keep 2D paint vocabulary inside promptClause/artistDescription and 3D greybox/rig/camera vocabulary inside blenderClause.
4. Keep promptClause concise (under 24 words) and artistDescription clear and plain-English.`,
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        promptClause: { type: Type.STRING },
        artistDescription: { type: Type.STRING },
        blenderClause: { type: Type.STRING },
      },
    },
  });

  if (!aiResult.ok) {
    return {
      bubble,
      usedGemini: false,
      message: aiResult.reason ?? 'Unable to reach Gemini right now — kept your bubble text unchanged.',
    };
  }

  try {
    const parsed = JSON.parse(aiResult.text || '{}') as {
      promptClause?: string;
      artistDescription?: string;
      blenderClause?: string;
    };

    const nextPrompt = isLockedPrompt
      ? bubble.promptClause
      : stripFlowForbiddenTokens(
          rewriteNegativeTokensAffirmatively(parsed.promptClause ?? bubble.promptClause).text,
        ).text;

    return {
      bubble: {
        ...bubble,
        promptClause: nextPrompt || bubble.promptClause,
        artistDescription: (parsed.artistDescription ?? bubble.artistDescription).trim(),
        blenderClause: (parsed.blenderClause ?? bubble.blenderClause ?? '').trim() || bubble.blenderClause,
      },
      usedGemini: true,
      message: isLockedPrompt
        ? 'Polished artist description & 3D note with Gemini (locked exact prompt preserved).'
        : 'Polished prompt clause, description & 3D note with Gemini.',
    };
  } catch {
    return {
      bubble,
      usedGemini: false,
      message: 'Unable to parse Gemini response — kept your bubble text unchanged.',
    };
  }
}
