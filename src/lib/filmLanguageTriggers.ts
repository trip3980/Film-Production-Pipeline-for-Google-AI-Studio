// SPDX-License-Identifier: Apache-2.0
import {
  CHARACTER_REFERENCE_BIBLE,
  type CharacterReferenceSpec,
  type EditorialLens,
  MASTER_LOCATION_BIBLE,
  type MasterLocationSpec,
  SCREENPLAY_135_SCENES,
  type ScenePacingMode,
  type ScreenplaySceneSpec,
  type ScriptBeatSpec,
} from './movieBibleData';
import { ShotScale, SpeechMode, getScene01Cuts } from './pipelineRules';
import { toWholeCutSeconds } from '../utils/rationalTime';
import {
  resolveChronologicalSceneRoadmap,
  resolveMidSceneTransformationIngredients,
} from './sceneAutoResolver';
import {
  CompositionType,
  SHOT_SCALE_LENS,
  type TheatricalCutDescriptor,
  type TheatricalCutRole,
  countSpokenWords,
  resolveSceneEditorialLens,
  resolveScenePacingMode,
  sanitizeScreenplayTextForLocked2D,
} from './shotDecisionEngine';
import { sanitizeQuoteFreeDialogue } from '../services/dualPromptCompiler';
import type { DialogueDeliveryType, ShotDialogueLine } from '../types/promptBubbles';

export type FilmLanguageTriggerId =
  | 'STD_1_VO_ACTION_EXPANSION'
  | 'STD_2_CONVERSATIONAL_GRAMMAR_SPLITTER'
  | 'STD_3_THRESHOLD_CONTINUOUS_CHAIN'
  | 'STD_4_CAUSAL_VEHICLE_CHAIN'
  | 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG'
  | 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY'
  | 'STD_7_SCRIPTED_SILENCE_MA_HOLD'
  | 'SPEC_1_HARD_SCRIPTED_TRANSITION'
  | 'SPEC_2_FRAMED_PORTRAIT_MEMORY_TRIAD'
  | 'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION'
  | 'SPEC_4_ENSEMBLE_GEOGRAPHY_REANCHOR'
  | 'SPEC_5_WARDROBE_TRANSFORMATION_AND_JOURNEY';

export const ALL_12_FILM_LANGUAGE_TRIGGER_IDS: readonly FilmLanguageTriggerId[] = [
  'STD_1_VO_ACTION_EXPANSION',
  'STD_2_CONVERSATIONAL_GRAMMAR_SPLITTER',
  'STD_3_THRESHOLD_CONTINUOUS_CHAIN',
  'STD_4_CAUSAL_VEHICLE_CHAIN',
  'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
  'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
  'STD_7_SCRIPTED_SILENCE_MA_HOLD',
  'SPEC_1_HARD_SCRIPTED_TRANSITION',
  'SPEC_2_FRAMED_PORTRAIT_MEMORY_TRIAD',
  'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION',
  'SPEC_4_ENSEMBLE_GEOGRAPHY_REANCHOR',
  'SPEC_5_WARDROBE_TRANSFORMATION_AND_JOURNEY',
] as const;

export const FILM_LANGUAGE_TRIGGER_LABELS: Record<FilmLanguageTriggerId, string> = {
  STD_1_VO_ACTION_EXPANSION: 'Std Trigger 1 · Silent & (V.O.) Closed-Mouth Action Expansion',
  STD_2_CONVERSATIONAL_GRAMMAR_SPLITTER: 'Std Trigger 2 · Conversational Grammar & 12s Speech Splitter',
  STD_3_THRESHOLD_CONTINUOUS_CHAIN: 'Std Trigger 3 · Threshold Exit & Continuous Spatial Chain',
  STD_4_CAUSAL_VEHICLE_CHAIN: 'Std Trigger 4 · Causal Vehicle Approach, Door & Interior Chain',
  STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG: 'Std Trigger 5 · Table Rituals, Print Lock & Say-Dog-See-Dog',
  STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY: 'Std Trigger 6 · Artist Eye-to-Paper Triad & Mirror Identity',
  STD_7_SCRIPTED_SILENCE_MA_HOLD: 'Std Trigger 7 · Scripted Silence, Ma Hold & Living-World Motif',
  SPEC_1_HARD_SCRIPTED_TRANSITION: 'Special Trigger 1 · Hard Transition (Match Cut / Smash Cut / Dissolve)',
  SPEC_2_FRAMED_PORTRAIT_MEMORY_TRIAD: 'Special Trigger 2 · Framed Portrait & Ancestral Memory Triad',
  SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION: 'Special Trigger 3 · Era Flashback & Restrained Crash Montage',
  SPEC_4_ENSEMBLE_GEOGRAPHY_REANCHOR: 'Special Trigger 4 · 4+ Ensemble Geography Re-Anchor & Eyeline Lock',
  SPEC_5_WARDROBE_TRANSFORMATION_AND_JOURNEY: 'Special Trigger 5 · Wardrobe Transformation & Landscape Journey',
};

export type HardTransitionKind =
  | 'MATCH_CUT_OUT'
  | 'MATCH_CUT_IN'
  | 'SMASH_CUT_OUT'
  | 'SMASH_CUT_IN'
  | 'DISSOLVE_TO_FLASHBACK'
  | 'BACK_TO_PRESENT';

export interface HardTransitionSpec {
  kind: HardTransitionKind;
  pairedSceneNumber: number;
  lockedScale: ShotScale;
  lockedComposition: CompositionType;
  visualRhymeNote: string;
}

export interface PhysicalSceneState {
  sceneNumber: number;
  currentSubSpace: string;
  characterPosture: 'seated' | 'standing' | 'walking' | 'driving' | 'reclining' | 'environmental';
  inVehicle: boolean;
  vehiclePropRef: string | null;
  activeProps: string[];
  activeLookIds: `@${string}`[];
  incomingTransition: HardTransitionSpec | null;
  outgoingTransition: HardTransitionSpec | null;
  effectivePacingMode: ScenePacingMode;
  isEnsembleFourPlus: boolean;
  isArtistOrStudioScene: boolean;
  isMirrorIdentityScene: boolean;
  isThresholdOrContinuousScene: boolean;
  isLandscapeJourneyScene: boolean;
  framedPortraitPropRef: string | null;
  wardrobeProgressionHandles: `@${string}`[];
}

// 5 Canonical Match-Cut Scene Pairs across the 135-scene screenplay
function getMatchCutPairs(): ReadonlyArray<{
  fromScene: number;
  toScene: number;
  scale: ShotScale;
  comp: CompositionType;
  rhyme: string;
}> {
  return [
    {
      fromScene: 11,
      toScene: 12,
      scale: ShotScale.MEDIUM_CLOSE,
      comp: CompositionType.SINGLE,
      rhyme: 'Porch farewell embrace geometry match-cuts directly onto LAX Terminal 2 concourse departure posture',
    },
    {
      fromScene: 27,
      toScene: 28,
      scale: ShotScale.MEDIUM_CLOSE,
      comp: CompositionType.TACTILE_INSERT,
      rhyme: 'Mexico City mourning parlor stillness match-cuts directly onto Callen mahogany probate desk brass clock and folders',
    },
    {
      fromScene: 45,
      toScene: 46,
      scale: ShotScale.MEDIUM_WIDE,
      comp: CompositionType.SHARED_DEPTH_FRAME,
      rhyme: 'Canary-yellow Corvette Stingray nose rolling down Maple Street match-cuts onto Flores porch arrival',
    },
    {
      fromScene: 75,
      toScene: 76,
      scale: ShotScale.MEDIUM_CLOSE,
      comp: CompositionType.SINGLE,
      rhyme: 'Dove-gray Rodeo suede collar in tailor mirror match-cuts directly onto Le Bistro booth posture',
    },
    {
      fromScene: 120,
      toScene: 121,
      scale: ShotScale.MEDIUM_CLOSE,
      comp: CompositionType.SINGLE,
      rhyme: 'Hands resting calmly on Jose oak Captain Chair match-cut directly into Flores living-room resolve',
    },
  ];
}

// 4 Canonical Smash-Cut Transitions
const SMASH_CUT_IN_SCENES: Record<number, { fromScene: number; contrast: string }> = {
  14: {
    fromScene: 13,
    contrast: 'SMASH CUT from silent 12:28 A.M. Santa Amelia bedroom stillness into nocturnal Flight 245 cabin turbulence',
  },
  63: {
    fromScene: 62,
    contrast: 'SMASH CUT from quiet coastal twilight into Harbour House Room 208 night confrontation',
  },
  77: {
    fromScene: 76,
    contrast: 'SMASH CUT from sunlit 1981 Le Bistro booth into 1976 Bel-Air torch-lit conservatory flashback',
  },
  80: {
    fromScene: 79,
    contrast: 'SMASH CUT into 1977 San Diego Freeway nocturnal silver Jaguar XJS crisis montage',
  },
};

// 4 Canonical Dissolve / Back-To Flashback Boundaries (completing the 13 hard scripted transitions)
const DISSOLVE_FLASHBACK_IN_SCENES: Record<number, { fromScene: number; note: string }> = {
  2: {
    fromScene: 1,
    note: 'DISSOLVE / PRE-LAP V.O. from July 1981 bedroom charcoal sheet back to June 1981 Santa Amelia High Art Room',
  },
  7: {
    fromScene: 6,
    note: 'DISSOLVE from Flores kitchen Wilfredo sepia portrait into 1920s Mexico City memory tableau',
  },
  29: {
    fromScene: 28,
    note: 'DISSOLVE from Callen 10th-birthday scratched wristwatch into childhood watch memory',
  },
  113: {
    fromScene: 112,
    note: 'DISSOLVE from Eastern Sierra cabin silence into 1974 nocturnal Flores kitchen memory with Jose',
  },
};

const BACK_TO_PRESENT_SCENES: Record<number, { fromScene: number; note: string }> = {
  3: { fromScene: 2, note: 'BACK TO: July 1981 Santa Amelia present timeline from June art-room flashback' },
  10: { fromScene: 9, note: 'BACK TO: July 1981 Flores kitchen present timeline from 1969 Watts Towers memory' },
  30: { fromScene: 29, note: 'BACK TO: September 1981 Callen probate office from 10th-birthday memory' },
  82: { fromScene: 81, note: 'BACK TO: October 1981 present timeline from 1977 Westwood detox flashback' },
  114: { fromScene: 113, note: 'BACK TO: December 1981 High Sierras granite overlook from 1974 kitchen memory' },
};

const FRAMED_PORTRAIT_BY_SCENE: Record<number, { propRef: string; entityLabel: string }> = {
  1: { propRef: 'prop-portrait-flores-family-01', entityLabel: 'Flores Family Nightstand Portrait' },
  6: { propRef: 'prop-portrait-wilfredo-matilda-01', entityLabel: 'Abuelo Wilfredo & Tia Matilda Sepia Portrait' },
  12: { propRef: 'prop-portrait-flores-family-01', entityLabel: 'Flores Family Travel Keepsake Photo' },
  18: { propRef: 'prop-portrait-wilfredo-matilda-01', entityLabel: 'Kitchen Wall Sepia Ancestral Portrait' },
  20: { propRef: 'prop-portrait-flores-family-01', entityLabel: 'Parents Dresser Family Studio Portrait' },
  24: { propRef: 'prop-portrait-wilfredo-matilda-01', entityLabel: 'Wilfredo & Matilda Sepia Portrait' },
  27: { propRef: 'prop-portrait-wilfredo-matilda-01', entityLabel: 'Parlor Framed Portrait of Abuelo Wilfredo' },
  47: { propRef: 'prop-portrait-castillo-01', entityLabel: 'Official State Portrait of Generalissimo Castillo' },
  53: { propRef: 'prop-portrait-castillo-01', entityLabel: 'Dorm Wall Framed Generalissimo Castillo Portrait' },
  60: { propRef: 'prop-portrait-wilfredo-matilda-01', entityLabel: 'Pinned Reference Study & Ancestral Portrait Memory' },
  88: { propRef: 'prop-portrait-simpson-study-01', entityLabel: 'View Park Heirloom Family Portrait' },
  91: { propRef: 'prop-portrait-simpson-study-01', entityLabel: 'Arthur Simpson Mahogany Study Portrait Array' },
  120: { propRef: 'prop-portrait-wilfredo-matilda-01', entityLabel: 'Flores Kitchen Sepia Wilfredo-Matilda Portrait' },
  132: { propRef: 'prop-portrait-wilfredo-matilda-01', entityLabel: 'Greenwich Village Walk-Up Sepia Ancestral Photo' },
  135: { propRef: 'prop-portrait-wilfredo-matilda-01', entityLabel: 'Greenwich Village Desk Sepia Wilfredo-Matilda Photo' },
};

const LANDSCAPE_AND_TRANSFORMATION_SCENES = new Set<number>([
  36, 37, 38, 39, 42, 43, 44, 45, 73, 74, 75, 109, 110, 111, 112, 113, 114,
]);

const ARTIST_STUDIO_SCENES = new Set<number>([
  1, 2, 3, 25, 49, 60, 61, 67, 85, 95, 104, 122, 130, 132, 135,
]);

const MIRROR_IDENTITY_SCENES = new Set<number>([
  4, 22, 42, 43, 44, 74, 75, 124,
]);

const PRINTED_DOCUMENT_REGEX =
  /\b(?:paper|letter|stationery|manuscript|folder|probate|check|passbook|ledger|paste-up|board|newspaper|clipping|boarding\s+pass|ticket|menu|chalkboard|slate|roster|diploma|envelope|notebook|pad|card)\b/i;

const VEHICLE_KEYWORD_REGEX =
  /\b(?:corvette|stingray|jaguar|chevy|impala|sedan|cab|taxi|station\s+wagon|mercedes|limousine|truck|pickup|car\s+door|driveway|curb|freeway|highway\s+395|pch|pacific\s+coast\s+highway|parking\s+lot|steering\s+wheel|dashboard|headlights|taillights)\b/i;

const THRESHOLD_KEYWORD_REGEX =
  /\b(?:CONTINUOUS|MOMENTS\s+LATER|doorway|threshold|hallway|corridor|steps\s+into|enters|exits|walks\s+out|crosses\s+into|foyer|porch\s+door|elevator)\b/i;

const SAY_SEE_CATALOG: ReadonlyArray<{
  pattern: RegExp;
  label: string;
  propRef: string | null;
  minScene?: number;
}> = [
  { pattern: /\b(?:snoopy|pilot\s+one|beagle|goggles)\b/i, label: 'Pilot Snoopy', propRef: 'fh-aviator-snoopy-01' },
  { pattern: /\b(?:charcoal|sketch|forearm|drawing\s+paper|eraser)\b/i, label: 'Charcoal Forearm Sheet', propRef: 'fh-vine-charcoal-sketch-01' },
  { pattern: /\b(?:paste-up|sav-on|layout\s+board)\b/i, label: 'Paste-Up Layout Board', propRef: 'prop-savon-pasteup-board-01' },
  { pattern: /\b(?:captain'?s\s+chair|oak\s+arms|head\s+of\s+the\s+table)\b/i, label: 'Jose Oak Captain Chair', propRef: 'fh-captains-chair-01' },
  { pattern: /\b(?:milk|kraft|coffee\s+cake|tumbler|saucer)\b/i, label: 'Kraft Glass & Untouched Coffee Cake', propRef: 'fh-kraft-jar-glass-01' },
  { pattern: /\b(?:watch|wristwatch|tenth\s+birthday|crystal)\b/i, label: 'Scratched 10th-Birthday Watch', propRef: 'prop-callen-10th-watch-01', minScene: 28 },
  { pattern: /\b(?:probate|estate|folder|manila|trust|check)\b/i, label: 'Probate Estate Folders', propRef: 'prop-probate-folders-01' },
  { pattern: /\b(?:corvette|stingray|canary|yellow\s+car)\b/i, label: '1981 Yellow Corvette Stingray', propRef: 'prop-yellow-corvette-01' },
  { pattern: /\b(?:portfolio|pressboard|anatomy\s+studies)\b/i, label: 'Tied Charcoal Portfolio', propRef: 'prop-freddie-charcoal-portfolio-01' },
  { pattern: /\b(?:palette\s+knife|linseed|oil\s+tubes|pigment)\b/i, label: 'Steel Palette Knife & Oil Tubes', propRef: 'prop-palette-knife-01' },
  { pattern: /\b(?:oil\s+canvas|oil\s+painting|linen\s+canvas)\b/i, label: 'Captain Chair Oil Painting', propRef: 'prop-captains-chair-oil-canvas-01' },
  { pattern: /\b(?:letter|stationery|legal-pad|manuscript)\b/i, label: 'Cream Stationery Letter', propRef: 'prop-natalie-cream-letter-01' },
];

function deriveOrderedCastSpeakerIds(
  scene: ScreenplaySceneSpec,
  customCharactersByKey?: Record<string, CharacterReferenceSpec>,
): string[] {
  const ids: string[] = [];
  const pushUnique = (id: string) => {
    if (id && !ids.includes(id)) {
      ids.push(id);
    }
  };
  for (const ck of scene.characterKeys) {
    if (!customCharactersByKey && ck.startsWith('freddie_')) {
      pushUnique('freddie');
    } else if (!customCharactersByKey && ck.startsWith('lenny_')) {
      pushUnique('lenny');
    } else if (!customCharactersByKey && ck === 'ray_artie') {
      pushUnique('ray');
      pushUnique('artie');
    } else if (!customCharactersByKey && ck === 'simpson_parents') {
      pushUnique('arthur');
      pushUnique('eleanor');
    } else {
      const spec = customCharactersByKey?.[ck] ?? CHARACTER_REFERENCE_BIBLE[ck];
      pushUnique(spec?.voiceProfileId || ck);
    }
  }
  if (scene.dialogueSpeakerId && scene.dialogueSpeakerId !== 'ensemble') {
    pushUnique(scene.dialogueSpeakerId);
  }
  if (ids.length === 0 && scene.characterKeys.length > 0) {
    pushUnique(customCharactersByKey ? scene.characterKeys[0] : 'freddie');
  }
  return ids;
}

function protectDottedAbbreviations(raw: string): string {
  return raw
    .replace(/\b(?:[A-Za-z]\.){2,}/g, (m) => m.replace(/\./g, '__DOT__'))
    .replace(/\b(Mr|Mrs|Ms|Dr|St|Jr|Sr)\.\s+/g, '$1__DOT__ ')
    .replace(/\b([A-HJ-Z])\.\s+/g, '$1__DOT__ ')
    .replace(/(\d)\.(\d)/g, '$1__DOT__$2');
}

function splitProseSentences(raw: string): string[] {
  const cleaned = sanitizeScreenplayTextForLocked2D(raw || '');
  if (!cleaned) return [];
  const protectedProse = protectDottedAbbreviations(cleaned);
  const matches = protectedProse.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
  if (!matches) return [cleaned];
  return matches
    .map((s) => s.replace(/__DOT__/g, '.').trim())
    .filter((s) => s.length >= 5);
}

/**
 * Splits spoken dialogue according to Standard Trigger 2:
 * - Short lines (< 28 words): 1 clean phrase (or 2 natural sentence turns if multi-sentence >= 20 words)
 * - Medium speeches (28..54 words): 2 balanced dramatic halves so a 50mm SILENT_LISTENER_REACTION bridges Part 1 -> Part 2
 * - Long monologues (>= 55 words): 3 balanced dramatic parts with interleaved listener reactions & tactile prop beat
 */
export function countCleanSpokenWords(text: string): number {
  const clean = sanitizeQuoteFreeDialogue(text).cleaned;
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

export function splitSpeechAtClauseBoundaries(
  rawLine: string,
  maxWordsPerClip = 30,
  minTargetParts?: number,
): string[] {
  const trimmed = rawLine.replace(/\s+/g, ' ').trim();
  const safeCap = Math.max(4, Math.floor(maxWordsPerClip));
  const totalWords = countCleanSpokenWords(trimmed);
  if (!trimmed || totalWords === 0) return [];
  const desiredMinParts = Math.max(1, minTargetParts ?? 1);
  if (totalWords <= safeCap && desiredMinParts <= 1) return [trimmed];

  const hardCapTokens = (chunk: string): string[] => {
    if (countCleanSpokenWords(chunk) <= safeCap) return [chunk];
    const tokens = chunk.split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let curTokens: string[] = [];
    for (const tok of tokens) {
      const candidate = curTokens.length > 0 ? `${curTokens.join(' ')} ${tok}` : tok;
      if (curTokens.length > 0 && countCleanSpokenWords(candidate) > safeCap) {
        out.push(curTokens.join(' '));
        curTokens = [tok];
      } else {
        curTokens.push(tok);
      }
    }
    if (curTokens.length > 0) out.push(curTokens.join(' '));
    return out;
  };

  const breakOversizedUnit = (unit: string): string[] => {
    if (countCleanSpokenWords(unit) <= safeCap) return [unit];
    const subClauses =
      unit
        .split(/(?<=,|;|:|--|—)\s+|\s+(?=(?:and|but|while|because|before|after|when|though|until)\b)/i)
        .map((s) => s.trim())
        .filter(Boolean) ?? [unit];
    if (subClauses.length > 1) {
      const merged: string[] = [];
      let cur = '';
      for (const sc of subClauses) {
        const scWords = countCleanSpokenWords(sc);
        if (scWords > safeCap) {
          if (cur) {
            merged.push(cur);
            cur = '';
          }
          merged.push(...hardCapTokens(sc));
        } else if (!cur) {
          cur = sc;
        } else if (countCleanSpokenWords(`${cur} ${sc}`) <= safeCap) {
          cur = `${cur} ${sc}`;
        } else {
          merged.push(cur);
          cur = sc;
        }
      }
      if (cur) merged.push(cur);
      return merged;
    }
    return hardCapTokens(unit);
  };

  const protectedTrimmed = protectDottedAbbreviations(trimmed);
  const rawSentences =
    protectedTrimmed
      .match(/[^.!?;]+[.!?;]+(?:\s+|$)|[^.!?;]+$/g)
      ?.map((s) => s.replace(/__DOT__/g, '.').trim())
      .filter(Boolean) ?? [trimmed];

  const targetCount = Math.max(desiredMinParts, 2, Math.ceil(totalWords / safeCap));

  if (
    rawSentences.length === targetCount &&
    rawSentences.every((s) => countCleanSpokenWords(s) <= safeCap)
  ) {
    return rawSentences;
  }

  const atomicUnits = rawSentences.flatMap(breakOversizedUnit);
  const idealTarget = Math.min(safeCap, Math.ceil(totalWords / targetCount) + 3);

  const parts: string[] = [];
  let bucket: string[] = [];
  let bucketWords = 0;
  for (let i = 0; i < atomicUnits.length; i += 1) {
    const unit = atomicUnits[i];
    const uw = countCleanSpokenWords(unit);
    const remainingUnits = atomicUnits.length - i;
    const neededBucketsAfterCurrent = targetCount - (parts.length + 1);
    const mustFlushForMinParts =
      bucket.length > 0 && remainingUnits <= neededBucketsAfterCurrent;
    if (
      bucket.length > 0 &&
      (mustFlushForMinParts ||
        bucketWords + uw > safeCap ||
        (bucketWords + uw > idealTarget && parts.length + 1 < targetCount))
    ) {
      parts.push(bucket.join(' '));
      bucket = [unit];
      bucketWords = uw;
    } else {
      bucket.push(unit);
      bucketWords += uw;
    }
  }
  if (bucket.length > 0) {
    parts.push(bucket.join(' '));
  }
  return parts.flatMap(hardCapTokens);
}

export function splitDialogueBy12SecondRule(
  rawLine: string,
  maxWordsPerPart = 30,
): {
  parts: string[];
  totalWords: number;
  splitTier: 'SINGLE_TURN' | 'TWO_PART_OVER_12S' | 'THREE_PART_MONOLOGUE';
} {
  const trimmed = rawLine.replace(/\s+/g, ' ').trim();
  const rawTotalWords = countSpokenWords(trimmed);
  const cleanTotalWords = countCleanSpokenWords(trimmed);
  if (!trimmed || cleanTotalWords === 0) {
    return { parts: [], totalWords: 0, splitTier: 'SINGLE_TURN' };
  }

  const minTargetParts =
    maxWordsPerPart >= 28
      ? rawTotalWords >= 55
        ? 3
        : rawTotalWords >= 28 || cleanTotalWords > maxWordsPerPart
          ? 2
          : 1
      : Math.max(1, Math.ceil(cleanTotalWords / Math.max(4, maxWordsPerPart)));

  if (minTargetParts === 1 && cleanTotalWords <= maxWordsPerPart) {
    return { parts: [trimmed], totalWords: rawTotalWords, splitTier: 'SINGLE_TURN' };
  }

  const parts = splitSpeechAtClauseBoundaries(trimmed, maxWordsPerPart, minTargetParts);

  return {
    parts,
    totalWords: rawTotalWords,
    splitTier:
      parts.length >= 3
        ? 'THREE_PART_MONOLOGUE'
        : parts.length === 2
          ? 'TWO_PART_OVER_12S'
          : 'SINGLE_TURN',
  };
}

export interface CustomSaySeePropEntry {
  keywords: string[];
  label: string;
  propRef: string;
}

export interface DecomposeSceneTriggerOptions {
  isCustomProject?: boolean;
  customPhysicalState?: PhysicalSceneState;
  customLocation?: MasterLocationSpec;
  customCharactersByKey?: Record<string, CharacterReferenceSpec>;
  customSaySeeProps?: CustomSaySeePropEntry[];
  maxSpokenWordsPerClip?: number;
}

function detectSayDogSeeDogMatch(
  text: string,
  sceneNumber: number,
  canonicalProps: string[],
  options?: DecomposeSceneTriggerOptions,
): { label: string; propRef: string | null } | null {
  if (options?.isCustomProject) {
    const lowerText = text.toLowerCase();
    for (const customEntry of options.customSaySeeProps ?? []) {
      if (customEntry.keywords.some((kw) => kw && lowerText.includes(kw.toLowerCase()))) {
        return { label: customEntry.label, propRef: customEntry.propRef };
      }
    }
    if (
      /\b(?:cup|glass|fork|spoon|plate|tray|watch|ring|key|suitcase|bag|brush|pencil|book|photo|clock|sketchbook|letter|phone|mug)\b/i.test(
        text,
      )
    ) {
      return {
        label: 'Tactile Hand & Table Prop',
        propRef: canonicalProps[0] ?? null,
      };
    }
    return null;
  }

  for (const entry of SAY_SEE_CATALOG) {
    if (entry.minScene && sceneNumber < entry.minScene) continue;
    if (entry.pattern.test(text)) {
      const resolvedProp =
        sceneNumber === 14 && entry.propRef === 'fh-aviator-snoopy-01'
          ? 'look-aviator-snoopy-cabin-02'
          : entry.propRef;
      return { label: entry.label, propRef: resolvedProp };
    }
  }
  if (/\b(?:cup|glass|fork|spoon|plate|tray|watch|ring|key|suitcase|bag|brush|pencil|book|photo|clock)\b/i.test(text)) {
    return {
      label: 'Tactile Hand & Table Prop',
      propRef: canonicalProps[0] ?? null,
    };
  }
  return null;
}

let cached135States: Record<number, PhysicalSceneState> | null = null;

/**
 * Builds and caches the linear cross-scene physical continuity state machine across Scenes `1..135`.
 */
export function buildAll135PhysicalSceneStates(): Record<number, PhysicalSceneState> {
  if (cached135States) {
    return cached135States;
  }

  const states: Record<number, PhysicalSceneState> = {};

  for (const scene of SCREENPLAY_135_SCENES) {
    const n = scene.sceneNumber;
    const roadmap = resolveChronologicalSceneRoadmap(n);
    const loc = MASTER_LOCATION_BIBLE[scene.locationKey];
    const combinedProse = `${scene.slugline} ${scene.title} ${scene.establishingBeat} ${scene.stagingActionBeat} ${scene.insertPropDetail} ${scene.closingCoda ?? ''}`;
    const castSpeakers = deriveOrderedCastSpeakerIds(scene);

    let effectivePacingMode: ScenePacingMode = resolveScenePacingMode(scene);
    if (n === 14 || n === 15 || n === 80) {
      effectivePacingMode = 'CRISIS_MONTAGE';
    } else if (
      effectivePacingMode === 'STANDARD_DIALOGUE' &&
      (n === 109 || n === 110 || n === 114 || n === 36)
    ) {
      effectivePacingMode = 'CONTEMPLATIVE_HOLD';
    }

    const inVehicle =
      /\b(?:CORVETTE|JAGUAR|CAB|TAXI|CAR|HIGHWAY\s+395|FREEWAY|FLIGHT\s+245)\b/i.test(
        scene.slugline,
      ) || VEHICLE_KEYWORD_REGEX.test(`${scene.slugline} ${scene.establishingBeat}`);

    const vehiclePropRef =
      n >= 36 && /\b(?:corvette|stingray)\b/i.test(combinedProse)
        ? 'prop-yellow-corvette-01'
        : roadmap.propIngredients[0]?.refId ?? null;

    let characterPosture: PhysicalSceneState['characterPosture'] = 'standing';
    if (scene.characterKeys.length === 0) {
      characterPosture = 'environmental';
    } else if (inVehicle && /\b(?:INT\.|CABIN|JAGUAR|CORVETTE)\b/i.test(scene.slugline)) {
      characterPosture = 'driving';
    } else if (/\b(?:bed|pillow|mattress|asleep|lying)\b/i.test(combinedProse)) {
      characterPosture = 'reclining';
    } else if (/\b(?:desk|chair|booth|table|seated|sits|bench|stool)\b/i.test(combinedProse)) {
      characterPosture = 'seated';
    } else if (/\b(?:walks|strides|crosses|climbs|runs|strolls)\b/i.test(combinedProse)) {
      characterPosture = 'walking';
    }

    let incomingTransition: HardTransitionSpec | null = null;
    let outgoingTransition: HardTransitionSpec | null = null;

    for (const pair of getMatchCutPairs()) {
      if (pair.fromScene === n) {
        outgoingTransition = {
          kind: 'MATCH_CUT_OUT',
          pairedSceneNumber: pair.toScene,
          lockedScale: pair.scale,
          lockedComposition: pair.comp,
          visualRhymeNote: pair.rhyme,
        };
      }
      if (pair.toScene === n) {
        incomingTransition = {
          kind: 'MATCH_CUT_IN',
          pairedSceneNumber: pair.fromScene,
          lockedScale: pair.scale,
          lockedComposition: pair.comp,
          visualRhymeNote: pair.rhyme,
        };
      }
    }

    if (SMASH_CUT_IN_SCENES[n]) {
      const sm = SMASH_CUT_IN_SCENES[n];
      incomingTransition = {
        kind: 'SMASH_CUT_IN',
        pairedSceneNumber: sm.fromScene,
        lockedScale: ShotScale.MEDIUM_CLOSE,
        lockedComposition: CompositionType.SINGLE,
        visualRhymeNote: sm.contrast,
      };
    }
    if (SMASH_CUT_IN_SCENES[n + 1]) {
      const smNext = SMASH_CUT_IN_SCENES[n + 1];
      outgoingTransition = outgoingTransition ?? {
        kind: 'SMASH_CUT_OUT',
        pairedSceneNumber: n + 1,
        lockedScale: ShotScale.CLOSE_UP,
        lockedComposition: CompositionType.SINGLE,
        visualRhymeNote: smNext.contrast,
      };
    }

    if (!incomingTransition && DISSOLVE_FLASHBACK_IN_SCENES[n]) {
      const dis = DISSOLVE_FLASHBACK_IN_SCENES[n];
      incomingTransition = {
        kind: 'DISSOLVE_TO_FLASHBACK',
        pairedSceneNumber: dis.fromScene,
        lockedScale: ShotScale.WIDE,
        lockedComposition: CompositionType.SHARED_DEPTH_FRAME,
        visualRhymeNote: dis.note,
      };
    }
    if (!incomingTransition && BACK_TO_PRESENT_SCENES[n]) {
      const back = BACK_TO_PRESENT_SCENES[n];
      incomingTransition = {
        kind: 'BACK_TO_PRESENT',
        pairedSceneNumber: back.fromScene,
        lockedScale: ShotScale.MEDIUM_WIDE,
        lockedComposition: CompositionType.SHARED_DEPTH_FRAME,
        visualRhymeNote: back.note,
      };
    }

    const transChars = resolveMidSceneTransformationIngredients(n);
    const mainFreddie = roadmap.characterIngredients.find((c) =>
      c.characterKey?.startsWith('freddie_'),
    );
    let wardrobeProgressionHandles: `@${string}`[] = [];
    if (n === 42 && mainFreddie) {
      wardrobeProgressionHandles = ['@Freddie_Sept_Watch_08', mainFreddie.handle];
    } else if (n === 74) {
      wardrobeProgressionHandles = [
        '@Freddie_Valverde_Qiana_11',
        '@Freddie_Guido_Salon_16',
        '@Freddie_Rodeo_Suede_17',
      ];
    } else if (n === 75 && mainFreddie) {
      wardrobeProgressionHandles = ['@Freddie_Guido_Salon_16', mainFreddie.handle];
    } else if (n === 111 && mainFreddie) {
      wardrobeProgressionHandles = ['@Freddie_Barrio_Flannel_20', mainFreddie.handle];
    } else if (transChars.length > 0 && mainFreddie) {
      wardrobeProgressionHandles = [...transChars.map((c) => c.handle), mainFreddie.handle];
    }

    const isEnsembleFourPlus =
      castSpeakers.length >= 4 ||
      scene.dialogueSpeakerId === 'ensemble' ||
      n === 11 ||
      n === 12 ||
      n === 14 ||
      n === 33 ||
      n === 53 ||
      n === 55 ||
      n === 60 ||
      n === 88 ||
      n === 118 ||
      n === 128;

    const isArtistOrStudioScene =
      ARTIST_STUDIO_SCENES.has(n) ||
      /\b(?:easel|sketch|charcoal|canvas|palette\s+knife|life\s+drawing|art\s+room|art\s+students\s+league)\b/i.test(
        combinedProse,
      );

    const isMirrorIdentityScene =
      MIRROR_IDENTITY_SCENES.has(n) ||
      /\b(?:mirror|reflection|three-way\s+glass|barber\s+chair|washbasin\s+glass)\b/i.test(
        combinedProse,
      );

    const isThresholdOrContinuousScene = THRESHOLD_KEYWORD_REGEX.test(
      `${scene.slugline} ${scene.establishingBeat} ${scene.closingCoda ?? ''}`,
    );

    states[n] = {
      sceneNumber: n,
      currentSubSpace: loc?.name ?? scene.slugline,
      characterPosture,
      inVehicle,
      vehiclePropRef,
      activeProps: roadmap.propIngredients.map((p) => p.refId),
      activeLookIds: roadmap.characterIngredients.map((c) => c.handle),
      incomingTransition,
      outgoingTransition,
      effectivePacingMode,
      isEnsembleFourPlus,
      isArtistOrStudioScene,
      isMirrorIdentityScene,
      isThresholdOrContinuousScene,
      isLandscapeJourneyScene: LANDSCAPE_AND_TRANSFORMATION_SCENES.has(n),
      framedPortraitPropRef: FRAMED_PORTRAIT_BY_SCENE[n]?.propRef ?? null,
      wardrobeProgressionHandles,
    };
  }

  cached135States = states;
  return states;
}

export function getPhysicalSceneState(sceneNumber: number): PhysicalSceneState {
  const all = buildAll135PhysicalSceneStates();
  const st = all[sceneNumber];
  if (!st) {
    throw new Error(`No physical scene state for scene ${sceneNumber} (valid range 1..135).`);
  }
  return st;
}

function annotateScene001Pilot17Cuts(scene: ScreenplaySceneSpec): TheatricalCutDescriptor[] {
  const scene01Cuts = getScene01Cuts(true);
  const editorialLens = resolveSceneEditorialLens(scene);
  const pacingMode = resolveScenePacingMode(scene);

  const PILOT_TRIGGER_MAP: Record<
    string,
    {
      triggerId: FilmLanguageTriggerId;
      shotPurpose: string;
      eyelineLock: 'looking screen-left' | 'looking screen-right' | null;
      printLock?: boolean;
    }
  > = {
    '00': {
      triggerId: 'STD_1_VO_ACTION_EXPANSION',
      shotPurpose: 'OPENING_BEDROOM_GEOGRAPHY_MASTER',
      eyelineLock: 'looking screen-right',
    },
    '01': {
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'ARTIST_EYE_TO_PAPER_TRIAD: Single Micro-Stroke Charcoal Tip',
      eyelineLock: null,
      printLock: true,
    },
    '02': {
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'ARTIST_EYE_TO_PAPER_TRIAD: Working-Forearms Study Sheet',
      eyelineLock: null,
      printLock: true,
    },
    '03': {
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'HAND_IDENTITY_INSERT: Live Left Knuckles Reference Eyeline',
      eyelineLock: 'looking screen-left',
    },
    '04': {
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'ARTIST_EYE_TO_PAPER_TRIAD: Kneaded Putty Eraser Lift & Exit',
      eyelineLock: null,
      printLock: true,
    },
    '05': {
      triggerId: 'STD_1_VO_ACTION_EXPANSION',
      shotPurpose: 'SILENT_PHYSICAL_ACTION: Summer Head-Cold Sneeze & Tissue Pitch',
      eyelineLock: 'looking screen-right',
    },
    '06': {
      triggerId: 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
      shotPurpose: 'SAY_DOG_SEE_DOG: Kraft Floor Grocery Sack Ballistic Drop',
      eyelineLock: null,
    },
    '07': {
      triggerId: 'STD_1_VO_ACTION_EXPANSION',
      shotPurpose: 'CLOSED_MOUTH_VO_ACTION: Chair-Free July Window Heat Shimmer',
      eyelineLock: null,
    },
    '08': {
      triggerId: 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
      shotPurpose: 'SAY_DOG_SEE_DOG: Unplugged Wall A/C Cord & Empty Outlet under V.O.',
      eyelineLock: null,
    },
    '09': {
      triggerId: 'SPEC_2_FRAMED_PORTRAIT_MEMORY_TRIAD',
      shotPurpose: 'FRAMED_PORTRAIT_INSERT: Nightstand Sinus Meds & Flores Family Photo',
      eyelineLock: null,
    },
    '10A': {
      triggerId: 'STD_3_THRESHOLD_CONTINUOUS_CHAIN',
      shotPurpose: 'WIDE_ESTABLISHING_NEW_SPACE: Parents Bedroom Pre-Flight Packing',
      eyelineLock: 'looking screen-left',
    },
    '10B': {
      triggerId: 'STD_2_CONVERSATIONAL_GRAMMAR_SPLITTER',
      shotPurpose: 'DIALOGUE_SINGLE_50MM: Irene Hallway Warning on Pilot Snoopy',
      eyelineLock: 'looking screen-right',
    },
    '10C': {
      triggerId: 'STD_7_SCRIPTED_SILENCE_MA_HOLD',
      shotPurpose: 'LIVING_WORLD_MOTIF: Daytime Flores Calico Cat Hallway Threshold',
      eyelineLock: null,
    },
    '10D': {
      triggerId: 'STD_3_THRESHOLD_CONTINUOUS_CHAIN',
      shotPurpose: 'THRESHOLD_DOORWAY_CROSSING: Lorene Banking Single Aviator Snoopy',
      eyelineLock: 'looking screen-left',
    },
    '11A': {
      triggerId: 'STD_2_CONVERSATIONAL_GRAMMAR_SPLITTER',
      shotPurpose: 'DIALOGUE_MEDIUM: Lorene Defending Goggled Pilot Snoopy',
      eyelineLock: 'looking screen-left',
    },
    '11B': {
      triggerId: 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
      shotPurpose: 'SAY_DOG_SEE_DOG: Pilot Snoopy Scooped Cleanly from Red Suitcase',
      eyelineLock: null,
    },
    '12': {
      triggerId: 'SPEC_1_HARD_SCRIPTED_TRANSITION',
      shotPurpose: 'DISSOLVE_PRELAP_BRIDGE: Closed-Mouth Wry Smile -> June 1981 Flashback V.O.',
      eyelineLock: 'looking screen-right',
      printLock: true,
    },
  };

  const DURATIONS_BY_CUT: Record<string, number> = {
    '00': 5.5,
    '01': 4.8,
    '02': 5.2,
    '03': 5.8,
    '04': 5.0,
    '05': 6.2,
    '06': 4.0,
    '07': 9.5,
    '08': 4.5,
    '09': 7.0,
    '10A': 5.0,
    '10B': 7.5,
    '10C': 4.5,
    '10D': 6.0,
    '11A': 5.5,
    '11B': 4.4,
    '12': 9.5,
  };

  return scene01Cuts.map((cut, index) => {
    const shotNumber = index + 1;
    const lensMm = SHOT_SCALE_LENS[cut.shotScale] ?? '35mm';
    const trig = PILOT_TRIGGER_MAP[cut.cutId] ?? {
      triggerId: 'STD_1_VO_ACTION_EXPANSION' as FilmLanguageTriggerId,
      shotPurpose: 'THEATRICAL_ACTION_BEAT',
      eyelineLock: null,
    };

    let primarySpeakerId: string | null = 'freddie';
    let includeCharacterInFrame = true;
    let roomRefOverride: string | null = cut.canonicalRoomRef || null;
    let propRefHint: string | null = cut.canonicalPropRefs[0] ?? null;
    let role: TheatricalCutRole = 'CHARACTER_ACTION';
    let trackRole: 'V1_PRIMARY' | 'V2_CUTAWAY' = 'V1_PRIMARY';
    let composition = CompositionType.SINGLE;
    let isChairFreePov = false;
    let isDrawingOrHandInsert = false;
    let characterHandleOverride: `@${string}` | null = null;

    switch (cut.cutId) {
      case '00':
        role = 'ESTABLISHING_MASTER';
        composition = CompositionType.SHARED_DEPTH_FRAME;
        primarySpeakerId = 'freddie';
        propRefHint = 'fh-vine-charcoal-sketch-01';
        break;
      case '01':
      case '02':
      case '04':
        role = 'TACTILE_PROP_INSERT';
        composition = CompositionType.TACTILE_INSERT;
        primarySpeakerId = 'freddie';
        includeCharacterInFrame = cut.cutId !== '02';
        isDrawingOrHandInsert = true;
        propRefHint = 'fh-vine-charcoal-sketch-01';
        break;
      case '03':
      case '05':
        role = 'CHARACTER_ACTION';
        composition = CompositionType.SINGLE;
        primarySpeakerId = 'freddie';
        propRefHint = null;
        break;
      case '06':
      case '08':
        role = 'TACTILE_PROP_INSERT';
        composition = CompositionType.TACTILE_INSERT;
        primarySpeakerId = null;
        includeCharacterInFrame = false;
        propRefHint = null;
        break;
      case '09':
        role = 'TACTILE_PROP_INSERT';
        composition = CompositionType.TACTILE_INSERT;
        primarySpeakerId = null;
        includeCharacterInFrame = false;
        propRefHint = 'prop-portrait-flores-family-01';
        break;
      case '07':
        role = 'POV_SIGHTLINE';
        composition = CompositionType.POV_EYELINE;
        primarySpeakerId = null;
        includeCharacterInFrame = false;
        isChairFreePov = true;
        roomRefOverride = 'fh-window-pov-01';
        propRefHint = null;
        break;
      case '10A':
        role = 'ESTABLISHING_MASTER';
        composition = CompositionType.SINGLE;
        primarySpeakerId = 'irene';
        roomRefOverride = 'fh-mamas-bedroom-4walls-01';
        propRefHint = null;
        break;
      case '10B':
        role = 'SPOKEN_SINGLE';
        composition = CompositionType.SINGLE;
        primarySpeakerId = 'irene';
        roomRefOverride = 'fh-mamas-bedroom-4walls-01';
        propRefHint = null;
        break;
      case '10C':
        role = 'MOTIF_CUTAWAY';
        trackRole = 'V2_CUTAWAY';
        composition = CompositionType.EMPTY_THRESHOLD_PILLOW;
        primarySpeakerId = 'cat';
        characterHandleOverride = '@Flores_Cat_01';
        includeCharacterInFrame = true;
        roomRefOverride = 'fh-hallway-4walls-01';
        propRefHint = null;
        break;
      case '10D':
        role = 'CHARACTER_ACTION';
        composition = CompositionType.SINGLE;
        primarySpeakerId = 'lorene';
        roomRefOverride = 'fh-hallway-4walls-01';
        propRefHint = 'fh-aviator-snoopy-01';
        break;
      case '11A':
        role = 'SPOKEN_SINGLE';
        composition = CompositionType.SINGLE;
        primarySpeakerId = 'lorene';
        roomRefOverride = 'fh-sisters-bedroom-4walls-01';
        propRefHint = 'fh-aviator-snoopy-01';
        break;
      case '11B':
        role = 'TACTILE_PROP_INSERT';
        composition = CompositionType.TACTILE_INSERT;
        primarySpeakerId = null;
        includeCharacterInFrame = false;
        isDrawingOrHandInsert = true;
        roomRefOverride = 'fh-sisters-bedroom-4walls-01';
        propRefHint = 'fh-aviator-snoopy-01';
        break;
      case '12':
        role = 'MA_CODA_HOLD';
        composition = CompositionType.SINGLE;
        primarySpeakerId = 'freddie';
        isDrawingOrHandInsert = true;
        roomRefOverride = 'fh-freddie-bedroom-4walls-01';
        propRefHint = 'fh-vine-charcoal-sketch-01';
        break;
      default:
        break;
    }

    const isVo = cut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER && Boolean(cut.spokenLine);
    const tb0 = cut.timedBeats[0]?.instruction ?? 'Room light and initial posture settle cleanly.';
    const tb1 = cut.timedBeats[1]?.instruction ?? cut.actionPrompt;
    const tb2 = cut.timedBeats[2]?.instruction ?? 'Hold composed resting stillness through the 1s lead-out hold.';
    const dur = toWholeCutSeconds(DURATIONS_BY_CUT[cut.cutId] ?? 5, 2, 13);

    const cutId = `SC001_SH${String(shotNumber).padStart(2, '0')}`;
    const isVocalNonverbal10D = cut.cutId === '10D';
    const isLip = cut.speechMode === SpeechMode.ONSCREEN_LIP_SYNC && Boolean(cut.spokenLine);
    const resolvedDeliveryType: DialogueDeliveryType = isVo
      ? 'voiceover_vo'
      : isVocalNonverbal10D
        ? 'vocal_nonverbal'
        : isLip
          ? 'onscreen'
          : 'silent';
    const speakerKey = isVo
      ? cut.voiceProfileId || 'freddie'
      : primarySpeakerId || 'freddie';
    const speakerNameMap: Record<string, string> = {
      freddie: 'Freddie Flores',
      irene: 'Irene Flores',
      lorene: 'Lorene Flores',
    };
    const effectiveLineText = isVocalNonverbal10D
      ? 'Vrrrrmmm... neeeooow!'
      : cut.spokenLine?.trim() || '';
    const dialogueLines: ShotDialogueLine[] =
      resolvedDeliveryType !== 'silent' && effectiveLineText
        ? [
            {
              id: `${cutId}_DLG01`,
              speaker: speakerNameMap[speakerKey] ?? 'Freddie Flores',
              ...(isVocalNonverbal10D ? { parenthetical: 'playful airplane mouth sound' } : {}),
              text: effectiveLineText,
              deliveryType: resolvedDeliveryType,
            },
          ]
        : [];

    return {
      sceneNumber: 1,
      shotNumber,
      cutId,
      legacyCutCode: cut.cutId,
      title: cut.title,
      role,
      trackRole,
      shotSize: cut.shotScale,
      lensMm,
      composition,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: dur,
      totalDurationSec: dur + 2,
      primarySpeakerId,
      includeCharacterInFrame,
      isChairFreePov,
      isDrawingOrHandInsert,
      roomRefOverride,
      propRefHint,
      settleBeat0to2s: sanitizeScreenplayTextForLocked2D(tb0),
      coreActionBeat2to13s: isVo
        ? includeCharacterInFrame && primarySpeakerId !== 'cat'
          ? `${sanitizeScreenplayTextForLocked2D(tb1)} Visible character keeps lips relaxed and closed while inner voiceover plays on Premiere A2.`
          : `${sanitizeScreenplayTextForLocked2D(tb1)} Completely unpopulated frame with zero human presence onscreen.`
        : sanitizeScreenplayTextForLocked2D(tb1),
      landingHold13to15s: sanitizeScreenplayTextForLocked2D(tb2),
      spokenLine: isVocalNonverbal10D ? effectiveLineText : cut.spokenLine,
      speechMode: isVocalNonverbal10D ? SpeechMode.ONSCREEN_LIP_SYNC : cut.speechMode,
      deliveryType: resolvedDeliveryType,
      dialogueLines,
      screenplayBeatRef: cut.title,
      triggerId: trig.triggerId,
      shotPurpose: trig.shotPurpose,
      closedMouthOnVoiceover: isVo,
      voiceoverEditorialLine: isVo ? cut.spokenLine : null,
      voiceoverSpeakerId: isVo ? cut.voiceProfileId || 'freddie' : null,
      painterlyNonGibberishPrintLock: Boolean(trig.printLock),
      eyelineLock: trig.eyelineLock,
      characterHandleOverride,
      transitionLockNote:
        cut.cutId === '12'
          ? 'Pre-lap V.O. flashback dissolve bridge from July 1981 bedroom into Scene 002 June 1981 Art Room'
          : null,
    };
  });
}

function parsePageSpanWeight(pages: string): number {
  const cleaned = pages.replace(/[^0-9-]/g, '');
  if (!cleaned) return 1.0;
  const parts = cleaned
    .split('-')
    .map((n) => parseInt(n, 10))
    .filter((n) => !Number.isNaN(n));
  if (parts.length === 1) return 0.5;
  if (parts.length >= 2) {
    const diff = Math.max(0, parts[1] - parts[0]);
    return diff === 0 ? 0.5 : diff + 0.35;
  }
  return 1.0;
}

function resolveTargetBoundsFor12Triggers(
  scene: ScreenplaySceneSpec,
  state: PhysicalSceneState,
  hasCustomBeats: boolean,
  effectiveBeats: ScriptBeatSpec[],
  isCustomProject = false,
): { minCuts: number; maxCuts: number } {
  const n = scene.sceneNumber;
  const pageSpan = parsePageSpanWeight(scene.pages);

  if (!isCustomProject && n === 2 && !hasCustomBeats) {
    return { minCuts: 17, maxCuts: 17 };
  }
  if (hasCustomBeats && effectiveBeats.length >= 5) {
    const dynMin = Math.min(42, Math.max(16, effectiveBeats.length * 2 + 4));
    return { minCuts: dynMin, maxCuts: Math.max(dynMin + 8, 44) };
  }
  if (state.effectivePacingMode === 'CRISIS_MONTAGE') {
    return { minCuts: 22, maxCuts: 25 };
  }
  if (state.effectivePacingMode === 'SPREE_MONTAGE') {
    return { minCuts: 20, maxCuts: 23 };
  }
  if (state.isEnsembleFourPlus) {
    return { minCuts: 17, maxCuts: 21 };
  }
  if (state.wardrobeProgressionHandles.length >= 2) {
    return { minCuts: 15, maxCuts: 18 };
  }
  if (state.effectivePacingMode === 'CONTEMPLATIVE_HOLD') {
    return { minCuts: 10, maxCuts: 13 };
  }
  if (pageSpan >= 2.2 || effectiveBeats.length >= 6) {
    return { minCuts: 18, maxCuts: 22 };
  }
  if (pageSpan <= 0.6) {
    return { minCuts: 10, maxCuts: 12 };
  }
  return { minCuts: 13, maxCuts: 16 };
}

type DraftCut = Omit<TheatricalCutDescriptor, 'shotNumber' | 'cutId'>;

/**
 * Decomposes any screenplay scene (`1..135` or custom `ProjectPack` `1..N`) or `.fountain` draft
 * through the full 12-Trigger Theatrical Film-Language State Machine (`1,800–2,200` total film cuts).
 */
export function decomposeSceneWith12Triggers(
  scene: ScreenplaySceneSpec,
  customFountainBeats?: ScriptBeatSpec[],
  options?: DecomposeSceneTriggerOptions,
): TheatricalCutDescriptor[] {
  const isCustomProject = Boolean(options?.isCustomProject);
  const hasCustomBeats = Boolean(customFountainBeats && customFountainBeats.length > 0);
  if (!isCustomProject && scene.sceneNumber === 1 && !hasCustomBeats) {
    return annotateScene001Pilot17Cuts(scene);
  }

  const n = scene.sceneNumber;
  const pad3 = String(n).padStart(3, '0');
  const state = options?.customPhysicalState ?? getPhysicalSceneState(n);
  const loc = options?.customLocation ?? MASTER_LOCATION_BIBLE[scene.locationKey];
  const locName = loc?.name ?? scene.slugline;
  const pacingMode = state.effectivePacingMode;
  const editorialLens: EditorialLens =
    pacingMode === 'CRISIS_MONTAGE' || pacingMode === 'CONTEMPLATIVE_HOLD'
      ? 'GRAVE_OF_THE_FIREFLIES'
      : resolveSceneEditorialLens(scene);

  const isFloresHouse =
    !isCustomProject &&
    (scene.locationKey === 'fh_freddie_bedroom' ||
      scene.locationKey === 'fh_hallway_sisters' ||
      scene.locationKey === 'fh_kitchen' ||
      scene.locationKey === 'fh_living_porch_drive');
  const isNightFlores =
    isFloresHouse &&
    (n === 13 || (n >= 16 && n <= 21) || /\b(?:NIGHT|MIDNIGHT|12:28)\b/i.test(scene.slugline));

  const canonicalProps = state.activeProps;
  const castSpeakers = deriveOrderedCastSpeakerIds(scene, options?.customCharactersByKey);
  const hasHumanCast = scene.characterKeys.length > 0 && castSpeakers.length > 0;
  const leadSpeaker = hasHumanCast ? castSpeakers[0] : null;
  const counterSpeaker = hasHumanCast ? castSpeakers[1] ?? castSpeakers[0] : null;

  const speakerCharDict = options?.customCharactersByKey ?? CHARACTER_REFERENCE_BIBLE;
  const speakerAliasRegexesById = new Map<string, RegExp[]>();
  for (const spkId of castSpeakers) {
    const tokens = new Set<string>([spkId.toLowerCase()]);
    if (spkId === 'freddie') tokens.add('fred');
    if (spkId === 'irene') {
      tokens.add('mama');
      tokens.add('mom');
    }
    if (spkId === 'jose') {
      tokens.add('josé');
      tokens.add('papa');
      tokens.add('dad');
    }
    if (spkId === 'tilda' || spkId === 'matilda') {
      tokens.add('tilda');
      tokens.add('matilda');
    }
    if (spkId === 'wilfredo') tokens.add('abuelo');
    for (const spec of Object.values(speakerCharDict)) {
      if (spec.voiceProfileId === spkId || spec.key === spkId) {
        const namePart = (spec.characterName ?? '').split(/[—(]/)[0]?.trim() ?? '';
        for (const rawTok of namePart.toLowerCase().split(/[^a-z0-9áéíóúñ]+/)) {
          if (
            rawTok.length >= 3 &&
            ![
              'mr',
              'mrs',
              'ms',
              'dr',
              'aunt',
              'uncle',
              'the',
              'flores',
              'adult',
              'young',
              'teen',
              'boy',
              'girl',
            ].includes(rawTok)
          ) {
            tokens.add(rawTok);
          }
        }
      }
    }
    speakerAliasRegexesById.set(
      spkId,
      Array.from(tokens)
        .filter((t) => t.length >= 3)
        .map((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')),
    );
  }

  /**
   * Resolves which cast member from `castSpeakers` is actually named in a beat's visual prose
   * (stripping possessive location/prop references like "Freddie's Bedroom" or "Mama's doorway"),
   * picking the earliest-mentioned cast member so prompts match the reference sheet 1:1.
   */
  const resolveSpeakerMentionedInBeat = (
    beatText: string | null | undefined,
    fallback: string | null,
  ): string | null => {
    if (!hasHumanCast) return null;
    if (!beatText || castSpeakers.length <= 1) return fallback;
    const cleaned = beatText
      .replace(
        /\b[a-zA-Z]+(?:'s|’s)\s+(?!(?:forehead|chin|cheek|cheeks|shoulder|shoulders|arm|arms|hand|hands|wrist|wrists|sleeve|sleeves|collar|back|chest|face|lap|hair|neck|elbow|knee|fingers|palm|thumb)\b)[a-zA-Z]+\b/gi,
        ' ',
      )
      .replace(/\b(?:portrait|photo|photograph|picture|memory)\s+of\s+[a-zA-Z]+(?:\s+[a-zA-Z]+)?\b/gi, ' ')
      .toLowerCase();

    let bestSpeaker: string | null = null;
    let bestIndex = Number.POSITIVE_INFINITY;
    for (const spkId of castSpeakers) {
      const regexList = speakerAliasRegexesById.get(spkId);
      if (!regexList) continue;
      for (const re of regexList) {
        const m = re.exec(cleaned);
        if (m && m.index < bestIndex) {
          bestIndex = m.index;
          bestSpeaker = spkId;
        }
      }
    }
    return bestSpeaker ?? fallback;
  };

  const isFastMontage = pacingMode === 'CRISIS_MONTAGE' || pacingMode === 'SPREE_MONTAGE';
  const isContemplative = pacingMode === 'CONTEMPLATIVE_HOLD';
  const defaultActionDur = isFastMontage ? 1.875 : isContemplative ? 6.25 : 3.875;
  const defaultReactionDur = isFastMontage ? 1.625 : isContemplative ? 5.75 : 3.375;

  const effectiveBeats = hasCustomBeats
    ? customFountainBeats!
    : scene.scriptBeats && scene.scriptBeats.length > 0
      ? scene.scriptBeats
      : [];
  const bounds = resolveTargetBoundsFor12Triggers(
    scene,
    state,
    hasCustomBeats,
    effectiveBeats,
    isCustomProject,
  );

  const estSentences = splitProseSentences(scene.establishingBeat);
  const stgSentences = splitProseSentences(scene.stagingActionBeat);
  const propSentences = splitProseSentences(scene.insertPropDetail);
  const codaSentences = scene.closingCoda ? splitProseSentences(scene.closingCoda) : [];
  const fullSceneText = `${scene.slugline} ${scene.establishingBeat} ${scene.stagingActionBeat} ${scene.dialogueLine ?? ''} ${scene.insertPropDetail} ${scene.closingCoda ?? ''}`;

  const drafts: DraftCut[] = [];
  let motifCountInScene = 0;

  // Map each speaker to a consistent screen-direction eyeline (`looking screen-right` vs `looking screen-left`)
  const eyelineForSpeaker = (spk: string | null, idxHint = 0): 'looking screen-left' | 'looking screen-right' | null => {
    if (!spk || spk === 'cat') return null;
    const pos = castSpeakers.indexOf(spk);
    const parity = pos >= 0 ? pos : idxHint;
    return parity % 2 === 0 ? 'looking screen-right' : 'looking screen-left';
  };

  // Resolve wardrobe progression handle override (early / mid / late in transformation scenes)
  const wardrobeHandleAtStage = (
    spk: string | null,
    stage: 'early' | 'mid' | 'late',
  ): `@${string}` | null => {
    if (spk !== 'freddie' || state.wardrobeProgressionHandles.length < 2) {
      return null;
    }
    const list = state.wardrobeProgressionHandles;
    if (stage === 'early') return list[0];
    if (stage === 'mid') return list[Math.min(1, list.length - 1)];
    return list[list.length - 1];
  };

  const pushDraft = (draft: DraftCut) => {
    drafts.push(draft);
  };

  // ==========================================================================
  // 1. OPENING TRANSITION / SPATIAL ENTRY / VEHICLE APPROACH
  // ==========================================================================
  if (state.incomingTransition) {
    const tr = state.incomingTransition;
    const isMatchIn = tr.kind === 'MATCH_CUT_IN';
    const isSmashIn = tr.kind === 'SMASH_CUT_IN';
    const openScale = isMatchIn ? tr.lockedScale : isSmashIn ? ShotScale.MEDIUM_CLOSE : ShotScale.WIDE;
    const openComp = isMatchIn
      ? tr.lockedComposition
      : hasHumanCast
        ? CompositionType.SHARED_DEPTH_FRAME
        : CompositionType.DISTANT_LANDSCAPE;
    const purposePrefix =
      tr.kind === 'MATCH_CUT_IN'
        ? `MATCH_CUT_PAIR_LOCK (from SC${String(tr.pairedSceneNumber).padStart(3, '0')})`
        : tr.kind === 'SMASH_CUT_IN'
          ? `SMASH_CUT_CONTRAST (from SC${String(tr.pairedSceneNumber).padStart(3, '0')})`
          : tr.kind === 'DISSOLVE_TO_FLASHBACK'
            ? `DISSOLVE_FLASHBACK_OPEN (${scene.era})`
            : `BACK_TO_PRESENT_TIMELINE (${scene.era})`;

    const trInBeat = estSentences[0] ?? sanitizeScreenplayTextForLocked2D(scene.establishingBeat);
    const trInSpeaker =
      openComp === CompositionType.TACTILE_INSERT
        ? null
        : resolveSpeakerMentionedInBeat(trInBeat, leadSpeaker);

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'TR-IN',
      title: `${scene.title} — ${purposePrefix}`,
      role: isSmashIn && isFastMontage ? 'CRISIS_FRAGMENT' : 'ESTABLISHING_MASTER',
      trackRole: 'V1_PRIMARY',
      shotSize: openScale,
      lensMm: SHOT_SCALE_LENS[openScale],
      composition: openComp,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : 5, 2, 13),
      primarySpeakerId: trInSpeaker,
      includeCharacterInFrame: hasHumanCast && openComp !== CompositionType.TACTILE_INSERT,
      isChairFreePov: false,
      isDrawingOrHandInsert: openComp === CompositionType.TACTILE_INSERT,
      roomRefOverride: null,
      propRefHint: canonicalProps[0] ?? null,
      settleBeat0to2s: `Incoming ${tr.kind.replace(/_/g, ' ')} locks geometry cleanly inside ${locName}.`,
      coreActionBeat2to13s: trInBeat,
      landingHold13to15s: `Frame holds steady architectural alignment across the transition boundary.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: tr.visualRhymeNote,
      triggerId: 'SPEC_1_HARD_SCRIPTED_TRANSITION',
      shotPurpose: purposePrefix,
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(estSentences[0] ?? ''),
      eyelineLock: eyelineForSpeaker(trInSpeaker, 0),
      characterHandleOverride: wardrobeHandleAtStage(trInSpeaker, 'early'),
      transitionLockNote: tr.visualRhymeNote,
    });
  }

  // Always anchor wide architectural geography (`24mm Wide`) if opening transition wasn't already `24mm Wide`
  if (!state.incomingTransition || drafts[0]?.shotSize !== ShotScale.WIDE) {
    const isEraOrCrash =
      isFastMontage || /\b(?:192\d|1955|1969|1974|1976|1977|JUNE\s+1981)\b/i.test(scene.era + ' ' + scene.slugline);
    const m01Beat = estSentences[0] ?? sanitizeScreenplayTextForLocked2D(scene.establishingBeat);
    const m01Speaker = resolveSpeakerMentionedInBeat(m01Beat, leadSpeaker);
    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'M01',
      title: `${scene.title} — 24mm Architectural Geography Master`,
      role: 'ESTABLISHING_MASTER',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.WIDE,
      lensMm: '24mm',
      composition: hasHumanCast
        ? state.isEnsembleFourPlus
          ? CompositionType.GROUP_TABLEAU
          : CompositionType.SHARED_DEPTH_FRAME
        : CompositionType.DISTANT_LANDSCAPE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : isContemplative ? 8 : 5, 2, 13),
      primarySpeakerId: m01Speaker,
      includeCharacterInFrame: hasHumanCast,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: canonicalProps[0] ?? null,
      settleBeat0to2s: `Period ${scene.era} illumination and four-wall spatial depth settle across ${locName}.`,
      coreActionBeat2to13s: m01Beat,
      landingHold13to15s: `Hold steady 24mm geography across ${locName} before closer coverage.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.establishingBeat,
      triggerId: state.isEnsembleFourPlus
        ? 'SPEC_4_ENSEMBLE_GEOGRAPHY_REANCHOR'
        : isEraOrCrash
          ? 'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION'
          : state.isLandscapeJourneyScene
            ? 'SPEC_5_WARDROBE_TRANSFORMATION_AND_JOURNEY'
            : 'STD_3_THRESHOLD_CONTINUOUS_CHAIN',
      shotPurpose: state.isEnsembleFourPlus
        ? 'ENSEMBLE_GEOGRAPHY_MASTER: 4+ Party Spatial Anchor'
        : isFastMontage
          ? 'CRISIS_MONTAGE_GEOGRAPHY: Restrained Wide Anchor'
          : state.isLandscapeJourneyScene
            ? 'JOURNEY_LANDSCAPE_MASTER: Wide Horizon Anchor'
            : 'WIDE_ESTABLISHING_SPACE: Room Geography Anchor',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: eyelineForSpeaker(m01Speaker, 0),
      characterHandleOverride: wardrobeHandleAtStage(m01Speaker, 'early'),
      transitionLockNote: null,
    });
  }

  // ==========================================================================
  // 2. STANDARD TRIGGER 4: CAUSAL VEHICLE 3-STEP CHAIN (ON VEHICLE SCENES)
  // ==========================================================================
  if (state.inVehicle && (isCustomProject || n !== 15)) {
    const isFlightCabin = !isCustomProject && n === 14;
    const vehProp = isFlightCabin
      ? 'look-aviator-snoopy-cabin-02'
      : state.vehiclePropRef ?? canonicalProps[0] ?? null;
    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'VEH-01',
      title: `${scene.title} — ${isFlightCabin ? 'Dimmed Tri-Jet Aisle Row Geography' : 'Causal Vehicle Exterior Approach'}`,
      role: isFastMontage ? 'CRISIS_FRAGMENT' : 'CHARACTER_ACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_WIDE,
      lensMm: '28mm',
      composition: CompositionType.SHARED_DEPTH_FRAME,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : 4, 2, 13),
      primarySpeakerId: leadSpeaker,
      includeCharacterInFrame: hasHumanCast,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: vehProp,
      settleBeat0to2s: isFlightCabin
        ? `Nocturnal tri-jet cabin rows hold in amber reading-cone glow.`
        : `Exterior curb and vehicle silhouette hold crisp in ${locName}.`,
      coreActionBeat2to13s: isFlightCabin
        ? `Irene and Jose sit buckled beside Esperanza and Lorene as subtle high-altitude cabin tremor vibrates the armrest.`
        : `Subject approaches the parked period vehicle at natural 1.0x walking pace and reaches decisively toward the chrome door handle.`,
      landingHold13to15s: `Weight settles cleanly beside the vehicle frame.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.establishingBeat,
      triggerId: isFlightCabin ? 'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION' : 'STD_4_CAUSAL_VEHICLE_CHAIN',
      shotPurpose: isFlightCabin
        ? 'CRASH_RECONSTRUCTION_FRAGMENT: Nocturnal Cabin Row Anchor'
        : 'CAUSAL_VEHICLE_APPROACH_EXT',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: eyelineForSpeaker(leadSpeaker, 0),
      characterHandleOverride: wardrobeHandleAtStage(leadSpeaker, 'early'),
      transitionLockNote: null,
    });

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'VEH-02',
      title: `${scene.title} — ${isFlightCabin ? 'Seatbelt Latch & Gripped Hand Detail' : 'Causal Vehicle Door Handle & Entry'}`,
      role: 'TACTILE_PROP_INSERT',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.CLOSE_UP,
      lensMm: '65mm',
      composition: CompositionType.TACTILE_INSERT,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : 3, 2, 13),
      primarySpeakerId: hasHumanCast ? counterSpeaker ?? leadSpeaker : null,
      includeCharacterInFrame: hasHumanCast,
      isChairFreePov: false,
      isDrawingOrHandInsert: true,
      roomRefOverride: null,
      propRefHint: vehProp,
      settleBeat0to2s: `Close 65mm tactile plane locks on metal latch and knuckles.`,
      coreActionBeat2to13s: isFlightCabin
        ? `Jose oil-creased mechanic fingers close firmly around Irene hand over the buckled lap belt as the cabin shudders.`
        : `Hand pulls the heavy 1981 car door latch open, steps cleanly onto the sill, and pulls the door shut with solid weight.`,
      landingHold13to15s: `Latch rests secure with zero prop drift.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.stagingActionBeat,
      triggerId: isFlightCabin ? 'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION' : 'STD_4_CAUSAL_VEHICLE_CHAIN',
      shotPurpose: isFlightCabin
        ? 'CRASH_RECONSTRUCTION_FRAGMENT: Clasped Hands Over Lap Belt'
        : 'CAUSAL_VEHICLE_DOOR_ENTRY',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: null,
      characterHandleOverride: wardrobeHandleAtStage(counterSpeaker ?? leadSpeaker, 'early'),
      transitionLockNote: null,
    });

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'VEH-03',
      title: `${scene.title} — ${isFlightCabin ? 'Lorene Cabin 01b Hugging Aviator Snoopy 02' : 'Vehicle Interior Settle & Sightline'}`,
      role: isFastMontage ? 'CRISIS_FRAGMENT' : 'CHARACTER_ACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_CLOSE,
      lensMm: '50mm',
      composition: CompositionType.SINGLE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : 4, 2, 13),
      primarySpeakerId: isFlightCabin ? 'lorene' : leadSpeaker,
      includeCharacterInFrame: hasHumanCast,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: vehProp,
      settleBeat0to2s: isFlightCabin
        ? `Dim nocturnal cabin light catches Lorene braided hair and the single goggled plush beagle.`
        : `Interior vinyl seat and steering-column plane settle around the driver.`,
      coreActionBeat2to13s: isFlightCabin
        ? `Twelve-year-old Lorene hugs the single goggled Aviator Snoopy tightly against her collared travel dress while looking screen-left toward her mother.`
        : `Driver settles into the bucket seat, grips the wheel with both hands, and checks the mirror sightline before pull-out.`,
      landingHold13to15s: `Composed interior hold with mouths closed.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.insertPropDetail,
      triggerId: isFlightCabin ? 'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION' : 'STD_4_CAUSAL_VEHICLE_CHAIN',
      shotPurpose: isFlightCabin
        ? 'CRASH_RECONSTRUCTION_FRAGMENT: Lorene 01b & Aviator Snoopy 02'
        : 'CAUSAL_VEHICLE_INTERIOR_SETTLE',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: isFlightCabin ? 'looking screen-left' : eyelineForSpeaker(leadSpeaker, 0),
      characterHandleOverride: isFlightCabin
        ? '@Lorene_Cabin_01b'
        : wardrobeHandleAtStage(leadSpeaker, 'early'),
      transitionLockNote: null,
    });
  } else if (state.isThresholdOrContinuousScene) {
    // ========================================================================
    // 3. STANDARD TRIGGER 3: THRESHOLD / CONTINUOUS 3-STEP SPATIAL BRIDGE
    // ========================================================================
    const thrBeat =
      estSentences[1] ??
      stgSentences[0] ??
      `Subject crosses the doorway threshold into ${locName} and pauses to take in the room.`;
    const thrSpeaker = resolveSpeakerMentionedInBeat(thrBeat, leadSpeaker);
    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'THR-01',
      title: `${scene.title} — Threshold Doorway Crossing & Weight Shift`,
      role: 'CHARACTER_ACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_WIDE,
      lensMm: '28mm',
      composition: CompositionType.SINGLE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(defaultActionDur, 2, 13),
      primarySpeakerId: thrSpeaker,
      includeCharacterInFrame: hasHumanCast,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: null,
      settleBeat0to2s: `Doorframe threshold inside ${locName} anchors foreground geometry.`,
      coreActionBeat2to13s: thrBeat,
      landingHold13to15s: `Footsteps stop cleanly in balanced standing posture.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: estSentences[1] ?? scene.establishingBeat,
      triggerId: 'STD_3_THRESHOLD_CONTINUOUS_CHAIN',
      shotPurpose: 'THRESHOLD_EXIT -> WIDE_ESTABLISHING_NEW_SPACE',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: eyelineForSpeaker(thrSpeaker, 0),
      characterHandleOverride: wardrobeHandleAtStage(thrSpeaker, 'early'),
      transitionLockNote: null,
    });
  }

  // ==========================================================================
  // 4. BODY BEATS: STD TRIGGERS 1 (V.O. CLOSED-MOUTH & O.S.) & 2 (SPEECH SPLITTER)
  //    + SPEC TRIGGER 4 (4+ ENSEMBLE RE-ANCHOR EVERY 5 CUTS)
  // ==========================================================================
  let cutsSinceLastEnsembleReanchor = 0;

  const maybeInsertEnsembleReanchor = (beatContext: string) => {
    if (!state.isEnsembleFourPlus || cutsSinceLastEnsembleReanchor < 5) {
      return;
    }
    cutsSinceLastEnsembleReanchor = 0;
    pushDraft({
      sceneNumber: n,
      legacyCutCode: `ENS-${drafts.length + 1}`,
      title: `${scene.title} — 28mm Multi-Party Ensemble Geography Re-Anchor`,
      role: 'SPATIAL_AXIS_RESET',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_WIDE,
      lensMm: '28mm',
      composition: CompositionType.GROUP_TABLEAU,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : 4, 2, 13),
      primarySpeakerId: leadSpeaker,
      includeCharacterInFrame: hasHumanCast,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: canonicalProps[0] ?? null,
      settleBeat0to2s: `Wider 28mm architectural axis re-establishes spatial distance inside ${locName}.`,
      coreActionBeat2to13s: sanitizeScreenplayTextForLocked2D(beatContext),
      landingHold13to15s: `Room blocking settles cleanly before returning to eyeline-locked 1-character singles.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: beatContext,
      triggerId: 'SPEC_4_ENSEMBLE_GEOGRAPHY_REANCHOR',
      shotPurpose: 'ENSEMBLE_GEOGRAPHY_REANCHOR: 4+ Speaker Room Axis Reset',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: eyelineForSpeaker(leadSpeaker, 0),
      characterHandleOverride: wardrobeHandleAtStage(leadSpeaker, 'mid'),
      transitionLockNote: null,
    });
  };

  const clipWordCap = Math.max(8, Math.floor(options?.maxSpokenWordsPerClip ?? 30));

  const extractSpeechTagsAndCleanText = (
    rawLine: string,
    explicitDelivery?: Exclude<DialogueDeliveryType, 'silent'>,
    explicitParenthetical?: string | null,
    isVoMode = false,
  ): {
    cleanText: string;
    deliveryType: Exclude<DialogueDeliveryType, 'silent'>;
    parenthetical: string | null;
  } => {
    let working = rawLine.trim();
    let detectedOs = explicitDelivery === 'offscreen_os';
    let detectedVo = explicitDelivery === 'voiceover_vo' || isVoMode;

    // Strip leading SPEAKER (O.S.): or (O.S.) / (V.O.) prefixes if embedded in dialogueLine
    if (/^[A-Z][A-Z0-9 .'-]{1,28}\s*\(\s*O\.?S\.?\s*\)\s*:/i.test(working)) {
      detectedOs = true;
      detectedVo = false;
      working = working.replace(/^[A-Z][A-Z0-9 .'-]{1,28}\s*\(\s*O\.?S\.?\s*\)\s*:\s*/i, '');
    } else if (/^[A-Z][A-Z0-9 .'-]{1,28}\s*\(\s*V\.?O\.?\s*\)\s*:/i.test(working)) {
      detectedVo = true;
      working = working.replace(/^[A-Z][A-Z0-9 .'-]{1,28}\s*\(\s*V\.?O\.?\s*\)\s*:\s*/i, '');
    }
    if (/\(\s*(?:O\.?S\.?|OFF)\s*\)/i.test(working)) {
      detectedOs = true;
      detectedVo = false;
      working = working.replace(/\(\s*(?:O\.?S\.?|OFF)\s*\)/gi, ' ');
    }
    if (/\(\s*V\.?O\.?\s*\)/i.test(working)) {
      if (!detectedOs) detectedVo = true;
      working = working.replace(/\(\s*V\.?O\.?\s*\)/gi, ' ');
    }

    let paren = explicitParenthetical?.trim() || null;
    const leadingParen = working.match(/^\(\s*([^)]{2,48})\s*\)\s*/);
    if (leadingParen) {
      if (!paren) paren = leadingParen[1].trim();
      working = working.slice(leadingParen[0].length);
    }

    const deliveryType: Exclude<DialogueDeliveryType, 'silent'> = detectedOs
      ? 'offscreen_os'
      : detectedVo
        ? 'voiceover_vo'
        : 'onscreen';

    return {
      cleanText: working.replace(/\s+/g, ' ').trim(),
      deliveryType,
      parenthetical: paren,
    };
  };

  const emitSpokenOrVoSequence = (params: {
    codePrefix: string;
    speakerId: string;
    listenerId: string | null;
    rawLine: string;
    speechMode: SpeechMode;
    deliveryType?: Exclude<DialogueDeliveryType, 'silent'>;
    parenthetical?: string | null;
    actionContext: string;
    propHint: string | null;
    stageHint: 'early' | 'mid' | 'late';
  }) => {
    const parsedSpeech = extractSpeechTagsAndCleanText(
      params.rawLine,
      params.deliveryType,
      params.parenthetical,
      params.speechMode === SpeechMode.OFFSCREEN_VOICEOVER,
    );
    const isOffscreenOsDelivery = parsedSpeech.deliveryType === 'offscreen_os';
    const isVo = parsedSpeech.deliveryType === 'voiceover_vo';
    const cleanSpokenSource = parsedSpeech.cleanText || params.rawLine.trim();
    const extractedParenthetical = parsedSpeech.parenthetical;

    const osCueRegex =
      /\(O\.S\.\)|\b(?:calls\s+(?:from|briskly\s+out)|calling\s+to|ringing\s+(?:wall\s+|hall\s+|rotary\s+)?phone|bell\s+shrieks|knocks?\b|intercom|from\s+off-screen|voice\s+from)\b/i;
    const isOsCue =
      isOffscreenOsDelivery ||
      osCueRegex.test(params.rawLine) ||
      osCueRegex.test(params.actionContext);
    const osReactor = params.listenerId ?? params.speakerId ?? leadSpeaker;

    if (isOsCue && osReactor && !isOffscreenOsDelivery) {
      pushDraft({
        sceneNumber: n,
        legacyCutCode: `${params.codePrefix}-OS`,
        title: `${scene.title} — ${osReactor.toUpperCase()} Off-Screen Sound Head-Turn`,
        role: 'LISTENER_REACTION',
        trackRole: 'V1_PRIMARY',
        shotSize: ShotScale.MEDIUM_CLOSE,
        lensMm: '50mm',
        composition: CompositionType.SINGLE,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: toWholeCutSeconds(3, 2, 13),
        primarySpeakerId: osReactor,
        includeCharacterInFrame: hasHumanCast,
        isChairFreePov: false,
        isDrawingOrHandInsert: false,
        roomRefOverride: null,
        propRefHint: null,
        settleBeat0to2s: `Listener holds still inside ${locName} with closed mouth.`,
        coreActionBeat2to13s: `Hearing the off-screen sound cue, ${osReactor} turns ears and gaze briskly toward the doorway or phone sound source without speaking.`,
        landingHold13to15s: `Locked eyeline holds toward the off-screen sound source.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        screenplayBeatRef: params.rawLine,
        triggerId: 'STD_1_VO_ACTION_EXPANSION',
        shotPurpose: 'OS_EAR_EYELINE_TURN: Reaction to Off-Screen Cue',
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        voiceoverSpeakerId: null,
        painterlyNonGibberishPrintLock: false,
        eyelineLock: eyelineForSpeaker(osReactor, 1),
        characterHandleOverride: wardrobeHandleAtStage(osReactor, params.stageHint),
        transitionLockNote: null,
      });
      cutsSinceLastEnsembleReanchor += 1;
    }

    if (isVo) {
      // Standard Trigger 1: `(V.O.)` lines NEVER lip-sync onscreen — split into closed-mouth visual action shots per sentence
      const protectedVo = protectDottedAbbreviations(cleanSpokenSource);
      const rawVoSentences =
        protectedVo
          .match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g)
          ?.map((s) => s.replace(/__DOT__/g, '.').trim())
          .filter((s) => s.length >= 5) ?? [cleanSpokenSource];
      const voClauses = rawVoSentences.length > 0 ? rawVoSentences : [cleanSpokenSource];
      const actionSlices = splitProseSentences(params.actionContext);

      for (let vIdx = 0; vIdx < voClauses.length; vIdx += 1) {
        const voClause = voClauses[vIdx];
        const wc = countSpokenWords(voClause);
        const dur = toWholeCutSeconds(Math.min(11, Math.max(4, wc * 0.38 + 1)), 2, 13);
        const visualBeat =
          actionSlices[vIdx % Math.max(1, actionSlices.length)] ??
          sanitizeScreenplayTextForLocked2D(scene.stagingActionBeat);
        const visualSubject = hasHumanCast
          ? resolveSpeakerMentionedInBeat(
              visualBeat,
              castSpeakers[vIdx % castSpeakers.length],
            )
          : null;

        pushDraft({
          sceneNumber: n,
          legacyCutCode: `${params.codePrefix}-VO${vIdx + 1}`,
          title: `${scene.title} — Closed-Mouth Visual Beat Under V.O. (${vIdx + 1}/${voClauses.length})`,
          role: 'CHARACTER_ACTION',
          trackRole: 'V1_PRIMARY',
          shotSize: vIdx % 2 === 0 ? ShotScale.MEDIUM : ShotScale.MEDIUM_CLOSE,
          lensMm: vIdx % 2 === 0 ? '35mm' : '50mm',
          composition: hasHumanCast ? CompositionType.SINGLE : CompositionType.EMPTY_THRESHOLD_PILLOW,
          editorialLens,
          scenePacingMode: pacingMode,
          editorialDurationSec: dur,
          primarySpeakerId: visualSubject,
          includeCharacterInFrame: hasHumanCast,
          isChairFreePov: !hasHumanCast,
          isDrawingOrHandInsert: false,
          roomRefOverride: null,
          propRefHint: params.propHint,
          settleBeat0to2s: hasHumanCast
            ? `Silent physical posture settles inside ${locName} with lips completely closed.`
            : `Still unpopulated frame settles inside ${locName} with zero human presence onscreen.`,
          coreActionBeat2to13s: hasHumanCast
            ? `${visualBeat} Visible character keeps mouth completely closed in non-speaking physical action while inner narration is reserved for Premiere A2.`
            : `${visualBeat} Completely unpopulated frame with zero human presence onscreen while inner narration is reserved for Premiere A2.`,
          landingHold13to15s: hasHumanCast
            ? `Unbroken closed-mouth observational hold through the 1s lead-out hold.`
            : `Unbroken unpopulated environmental hold through the 1s lead-out hold.`,
          spokenLine: voClause,
          speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
          deliveryType: 'voiceover_vo',
          dialogueParenthetical: extractedParenthetical,
          dialogueTone: extractedParenthetical,
          screenplayBeatRef: voClause,
          triggerId: 'STD_1_VO_ACTION_EXPANSION',
          shotPurpose: `CLOSED_MOUTH_VO_ACTION (${vIdx + 1}/${voClauses.length} -> Premiere A2)`,
          closedMouthOnVoiceover: true,
          voiceoverEditorialLine: voClause,
          voiceoverSpeakerId: params.speakerId || 'freddie',
          painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(visualBeat + ' ' + voClause),
          eyelineLock: eyelineForSpeaker(visualSubject, vIdx),
          characterHandleOverride: wardrobeHandleAtStage(visualSubject, params.stageHint),
          transitionLockNote: null,
        });
        cutsSinceLastEnsembleReanchor += 1;
        maybeInsertEnsembleReanchor(visualBeat);
      }
      return;
    }

    // Standard Trigger 2: Onscreen Lip-Sync or Off-Screen (O.S.) Conversational Grammar & Speech Splitter
    const split = splitDialogueBy12SecondRule(cleanSpokenSource, clipWordCap);
    for (let pIdx = 0; pIdx < split.parts.length; pIdx += 1) {
      const partText = split.parts[pIdx];
      const wc = countSpokenWords(partText);
      const dur = toWholeCutSeconds(
        Math.min(12, Math.max(isFastMontage ? 2 : 4, wc * 0.38 + 0.85)),
        2,
        13,
      );
      const scale: ShotScale =
        pIdx === 0 ? ShotScale.MEDIUM : ShotScale.MEDIUM_CLOSE;
      const purposeTag = isOffscreenOsDelivery
        ? `OFFSCREEN_OS_CALLOUT_ON_LISTENER (${pIdx + 1}/${split.parts.length})`
        : split.splitTier === 'THREE_PART_MONOLOGUE'
          ? pIdx === 0
            ? 'MONOLOGUE_SPLIT_PART_1_35MM'
            : pIdx === 1
              ? 'MONOLOGUE_SPLIT_PART_2_50MM_TURN'
              : 'MONOLOGUE_SPLIT_PART_3_50MM_LANDING'
          : split.splitTier === 'TWO_PART_OVER_12S'
            ? pIdx === 0
              ? 'SPEECH_SPLIT_PART_1_DIALOGUE_MEDIUM'
              : 'SPEECH_SPLIT_PART_2_EMOTIONAL_TURN_MCU'
            : pIdx % 2 === 0
              ? 'DIALOGUE_MEDIUM_35MM_SINGLE'
              : 'DIALOGUE_TURN_50MM_MCU_SINGLE';

      const onscreenVisualSubject = isOffscreenOsDelivery
        ? params.listenerId ?? osReactor ?? params.speakerId
        : params.speakerId;

      pushDraft({
        sceneNumber: n,
        legacyCutCode: `${params.codePrefix}-T${pIdx + 1}`,
        title: isOffscreenOsDelivery
          ? `${scene.title} — ${params.speakerId.toUpperCase()} (O.S.) Over ${(onscreenVisualSubject ?? 'Room').toUpperCase()} (${pIdx + 1}/${split.parts.length})`
          : `${scene.title} — ${params.speakerId.toUpperCase()} Spoken Single (${pIdx + 1}/${split.parts.length})`,
        role: 'SPOKEN_SINGLE',
        trackRole: 'V1_PRIMARY',
        shotSize: scale,
        lensMm: SHOT_SCALE_LENS[scale],
        composition: CompositionType.SINGLE,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: dur,
        primarySpeakerId: onscreenVisualSubject,
        includeCharacterInFrame: hasHumanCast,
        isChairFreePov: false,
        isDrawingOrHandInsert: false,
        roomRefOverride: null,
        propRefHint: params.propHint,
        settleBeat0to2s: isOffscreenOsDelivery
          ? `Onscreen listener holds attentive frame inside ${locName} with closed silent lips as off-screen voice carries in.`
          : `12-frame listening breath and steady ${eyelineForSpeaker(params.speakerId, 0) ?? 'axis'} lock inside ${locName}.`,
        coreActionBeat2to13s: isOffscreenOsDelivery
          ? `${params.actionContext} Onscreen listener turns toward the off-screen voice with closed silent lips.`
          : params.actionContext,
        landingHold13to15s: isOffscreenOsDelivery
          ? `Listener holds composed silent reaction as off-screen line finishes.`
          : `Speaker closes lips cleanly after final syllable and holds subtext gaze.`,
        spokenLine: partText,
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        deliveryType: isOffscreenOsDelivery ? 'offscreen_os' : 'onscreen',
        dialogueParenthetical: extractedParenthetical,
        dialogueTone: extractedParenthetical,
        voiceoverSpeakerId: isOffscreenOsDelivery ? params.speakerId : null,
        screenplayBeatRef: partText,
        triggerId: 'STD_2_CONVERSATIONAL_GRAMMAR_SPLITTER',
        shotPurpose: purposeTag,
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(partText + ' ' + params.actionContext),
        eyelineLock: eyelineForSpeaker(onscreenVisualSubject, 0),
        characterHandleOverride: wardrobeHandleAtStage(onscreenVisualSubject, params.stageHint),
        transitionLockNote: null,
      });
      cutsSinceLastEnsembleReanchor += 1;

      // Interleave 50mm SILENT_LISTENER_REACTION between split parts and after turns
      const reactor = params.listenerId ?? counterSpeaker ?? leadSpeaker;
      if (hasHumanCast && reactor) {
        pushDraft({
          sceneNumber: n,
          legacyCutCode: `${params.codePrefix}-RX${pIdx + 1}`,
          title: `${scene.title} — ${reactor.toUpperCase()} 50mm Silent Listener Reaction`,
          role: 'LISTENER_REACTION',
          trackRole: 'V1_PRIMARY',
          shotSize: ShotScale.MEDIUM_CLOSE,
          lensMm: '50mm',
          composition: CompositionType.SINGLE,
          editorialLens,
          scenePacingMode: pacingMode,
          editorialDurationSec: toWholeCutSeconds(defaultReactionDur, 2, 13),
          primarySpeakerId: reactor,
          includeCharacterInFrame: true,
          isChairFreePov: false,
          isDrawingOrHandInsert: false,
          roomRefOverride: null,
          propRefHint: null,
          settleBeat0to2s: `Silent listener holds attentive axis posture with mouth completely closed.`,
          coreActionBeat2to13s:
            editorialLens === 'JUNO'
              ? `Measured deadpan reaction: subtle blink, dry brow shift, and guarded posture weighing the spoken line without speaking.`
              : `Restrained Grave of the Fireflies reaction: quiet swallow, micro-glance downward, and held breath with closed lips.`,
          landingHold13to15s: `Clean silent listening hold for Premiere L-cut / J-cut trim.`,
          spokenLine: null,
          speechMode: SpeechMode.NONE,
          screenplayBeatRef: `Silent reaction to: ${partText}`,
          triggerId: 'STD_2_CONVERSATIONAL_GRAMMAR_SPLITTER',
          shotPurpose: 'SILENT_LISTENER_REACTION',
          closedMouthOnVoiceover: false,
          voiceoverEditorialLine: null,
          voiceoverSpeakerId: null,
          painterlyNonGibberishPrintLock: false,
          eyelineLock: eyelineForSpeaker(reactor, 1),
          characterHandleOverride: wardrobeHandleAtStage(reactor, params.stageHint),
          transitionLockNote: null,
        });
        cutsSinceLastEnsembleReanchor += 1;
      }

      // On 3-part monologues (>= 55 words), also interleave a tactile prop/hand beat after Part 2
      if (split.splitTier === 'THREE_PART_MONOLOGUE' && pIdx === 1) {
        pushDraft({
          sceneNumber: n,
          legacyCutCode: `${params.codePrefix}-MONO-PROP`,
          title: `${scene.title} — Monologue Tactile Hand & Prop Punctuation`,
          role: 'TACTILE_PROP_INSERT',
          trackRole: 'V1_PRIMARY',
          shotSize: ShotScale.EXTREME_CLOSE,
          lensMm: '85mm',
          composition: CompositionType.TACTILE_INSERT,
          editorialLens,
          scenePacingMode: pacingMode,
          editorialDurationSec: toWholeCutSeconds(3, 2, 13),
          primarySpeakerId: null,
          includeCharacterInFrame: false,
          isChairFreePov: false,
          isDrawingOrHandInsert: true,
          roomRefOverride: null,
          propRefHint: params.propHint ?? canonicalProps[0] ?? null,
          settleBeat0to2s: `85mm tactile insert anchors resting prop texture mid-monologue.`,
          coreActionBeat2to13s: sanitizeScreenplayTextForLocked2D(scene.insertPropDetail),
          landingHold13to15s: `Motionless tactile settle ready for final monologue turn.`,
          spokenLine: null,
          speechMode: SpeechMode.NONE,
          screenplayBeatRef: scene.insertPropDetail,
          triggerId: 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
          shotPurpose: 'MONOLOGUE_TACTILE_PROP_BRIDGE',
          closedMouthOnVoiceover: false,
          voiceoverEditorialLine: null,
          voiceoverSpeakerId: null,
          painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(scene.insertPropDetail),
          eyelineLock: null,
          characterHandleOverride: null,
          transitionLockNote: null,
        });
        cutsSinceLastEnsembleReanchor += 1;
      }

      // Standard Trigger 5: Strict "Say Dog, See Dog" cut-in when spoken line explicitly names a concrete manifest prop
      const saySee = detectSayDogSeeDogMatch(partText, n, canonicalProps, options);
      if (saySee && pIdx === 0) {
        pushDraft({
          sceneNumber: n,
          legacyCutCode: `${params.codePrefix}-SDSD`,
          title: `${scene.title} — 85mm Say-Dog-See-Dog Insert (${saySee.label})`,
          role: 'TACTILE_PROP_INSERT',
          trackRole: 'V2_CUTAWAY',
          shotSize: ShotScale.EXTREME_CLOSE,
          lensMm: '85mm',
          composition: CompositionType.TACTILE_INSERT,
          editorialLens,
          scenePacingMode: pacingMode,
          editorialDurationSec: toWholeCutSeconds(3, 2, 13),
          primarySpeakerId: null,
          includeCharacterInFrame: false,
          isChairFreePov: false,
          isDrawingOrHandInsert: true,
          roomRefOverride: null,
          propRefHint: saySee.propRef,
          settleBeat0to2s: `Tight 85mm tactile insert isolates ${saySee.label} inside ${locName}.`,
          coreActionBeat2to13s: sanitizeScreenplayTextForLocked2D(
            propSentences[0] ?? scene.insertPropDetail,
          ),
          landingHold13to15s: `Prop holds crisp resting register with zero floating drift.`,
          spokenLine: null,
          speechMode: SpeechMode.NONE,
          screenplayBeatRef: partText,
          triggerId: 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
          shotPurpose: `SAY_DOG_SEE_DOG: ${saySee.label}`,
          closedMouthOnVoiceover: false,
          voiceoverEditorialLine: null,
          voiceoverSpeakerId: null,
          painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(partText + ' ' + scene.insertPropDetail),
          eyelineLock: null,
          characterHandleOverride: null,
          transitionLockNote: null,
        });
        cutsSinceLastEnsembleReanchor += 1;
      }

      maybeInsertEnsembleReanchor(params.actionContext);
    }
  };

  if (effectiveBeats.length > 0) {
    for (let bIdx = 0; bIdx < effectiveBeats.length; bIdx += 1) {
      const beat = effectiveBeats[bIdx];
      const stageHint: 'early' | 'mid' | 'late' =
        bIdx === 0 ? 'early' : bIdx >= effectiveBeats.length - 1 ? 'late' : 'mid';
      const cleanBeatAction = sanitizeScreenplayTextForLocked2D(
        beat.action || scene.stagingActionBeat,
      );

      if (beat.speakerId && beat.line?.trim() && beat.speechMode !== SpeechMode.NONE) {
        const spk = beat.speakerId;
        const listener =
          castSpeakers.find((id) => id !== spk) ??
          (spk === leadSpeaker ? counterSpeaker : leadSpeaker);
        emitSpokenOrVoSequence({
          codePrefix: beat.beatId,
          speakerId: spk,
          listenerId: listener,
          rawLine: beat.line,
          speechMode: beat.speechMode,
          deliveryType: beat.deliveryType,
          parenthetical: beat.parenthetical ?? null,
          actionContext: cleanBeatAction,
          propHint: beat.referenceHighlightRef ?? null,
          stageHint,
        });
      } else {
        // Silent physical / crisis / motif beat -> Standard Trigger 1 sentence-by-sentence decomposition
        const sentences = splitProseSentences(cleanBeatAction);
        const slices = sentences.length > 0 ? sentences : [cleanBeatAction];
        for (let sIdx = 0; sIdx < slices.length; sIdx += 1) {
          const sent = slices[sIdx];
          const isMotif = beat.cutawayTier === 'OPTIONAL_MOTIF' && motifCountInScene < 2;
          if (isMotif) motifCountInScene += 1;
          const saySee = detectSayDogSeeDogMatch(sent, n, canonicalProps, options);
          const isPropTouch = Boolean(saySee);
          const spk =
            isMotif && isFloresHouse
              ? 'cat'
              : hasHumanCast
                ? resolveSpeakerMentionedInBeat(
                    sent,
                    castSpeakers[(bIdx + sIdx) % castSpeakers.length],
                  )
                : null;
          const role: TheatricalCutRole = isMotif
            ? 'MOTIF_CUTAWAY'
            : isFastMontage
              ? 'CRISIS_FRAGMENT'
              : isPropTouch
                ? 'TACTILE_PROP_INSERT'
                : 'CHARACTER_ACTION';
          const scale: ShotScale = saySee
            ? ShotScale.EXTREME_CLOSE
            : isPropTouch
              ? ShotScale.CLOSE_UP
              : isFastMontage
                ? sIdx % 2 === 0
                  ? ShotScale.MEDIUM_CLOSE
                  : ShotScale.CLOSE_UP
                : sIdx % 2 === 0
                  ? ShotScale.MEDIUM
                  : ShotScale.MEDIUM_CLOSE;

          pushDraft({
            sceneNumber: n,
            legacyCutCode: `${beat.beatId}-S${sIdx + 1}`,
            title: `${scene.title} — ${isFastMontage ? 'Crisis Fragment' : isMotif ? 'Living-World Motif' : 'Silent Physical Beat'} (${bIdx + 1}.${sIdx + 1})`,
            role: saySee ? 'TACTILE_PROP_INSERT' : role,
            trackRole: isMotif || Boolean(saySee) ? 'V2_CUTAWAY' : 'V1_PRIMARY',
            shotSize: scale,
            lensMm: SHOT_SCALE_LENS[scale],
            composition:
              isPropTouch || Boolean(saySee)
                ? CompositionType.TACTILE_INSERT
                : isMotif
                  ? CompositionType.EMPTY_THRESHOLD_PILLOW
                  : hasHumanCast
                    ? CompositionType.SINGLE
                    : CompositionType.DISTANT_LANDSCAPE,
            editorialLens,
            scenePacingMode: pacingMode,
            editorialDurationSec: toWholeCutSeconds(
              isFastMontage ? 2 : defaultActionDur,
              2,
              13,
            ),
            primarySpeakerId: isPropTouch && !hasHumanCast ? null : spk,
            includeCharacterInFrame: Boolean(spk) && !(isMotif && !isFloresHouse),
            isChairFreePov: false,
            isDrawingOrHandInsert: isPropTouch,
            roomRefOverride: null,
            propRefHint:
              beat.referenceHighlightRef ??
              saySee?.propRef ??
              (!isCustomProject && n === 14 ? 'look-aviator-snoopy-cabin-02' : null),
            settleBeat0to2s: `Locked ${SHOT_SCALE_LENS[scale]} plane settles inside ${locName}.`,
            coreActionBeat2to13s: sent,
            landingHold13to15s:
              Boolean(spk) && !(isMotif && !isFloresHouse) && !isPropTouch
                ? `Physical movement completes cleanly with resting stillness and closed mouth.`
                : `Architectural frame settles cleanly in resting stillness.`,
            spokenLine: null,
            speechMode: SpeechMode.NONE,
            screenplayBeatRef: sent,
            triggerId: isFastMontage
              ? 'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION'
              : isMotif
                ? 'STD_7_SCRIPTED_SILENCE_MA_HOLD'
                : isPropTouch
                  ? 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG'
                  : 'STD_1_VO_ACTION_EXPANSION',
            shotPurpose: isFastMontage
              ? `CRASH_RECONSTRUCTION_FRAGMENT (${bIdx + 1}.${sIdx + 1})`
              : isMotif
                ? 'LIVING_WORLD_MOTIF'
                : saySee
                  ? `SAY_DOG_SEE_DOG: ${saySee.label}`
                  : 'SILENT_PHYSICAL_ACTION_BEAT',
            closedMouthOnVoiceover: false,
            voiceoverEditorialLine: null,
            voiceoverSpeakerId: null,
            painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(sent),
            eyelineLock: eyelineForSpeaker(spk, bIdx + sIdx),
            characterHandleOverride:
              spk === 'cat' && isFloresHouse && !isNightFlores
                ? '@Flores_Cat_01'
                : n === 14 && spk === 'lorene'
                  ? '@Lorene_Cabin_01b'
                  : wardrobeHandleAtStage(spk, stageHint),
            transitionLockNote: null,
          });
          cutsSinceLastEnsembleReanchor += 1;
          maybeInsertEnsembleReanchor(sent);
        }
      }
    }
    // Ensure scene.dialogueLine is NEVER dropped when both scriptBeats and an extra scene.dialogueLine exist (e.g., SC006, SC060)
    if (
      !hasCustomBeats &&
      scene.dialogueLine?.trim() &&
      scene.dialogueMode !== SpeechMode.NONE
    ) {
      const normDlg = scene.dialogueLine.replace(/\s+/g, ' ').trim().toLowerCase();
      const dlgWords = normDlg
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4);
      const alreadyInBeats = effectiveBeats.some((b) => {
        const bl = (b.line ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (!bl) return false;
        if (bl.includes(normDlg) || normDlg.includes(bl)) return true;
        if (dlgWords.length === 0) return false;
        const matchedWords = dlgWords.filter((w) => bl.includes(w)).length;
        return matchedWords / dlgWords.length >= 0.45;
      });
      if (!alreadyInBeats) {
        const spk =
          scene.dialogueSpeakerId && scene.dialogueSpeakerId !== 'ensemble'
            ? scene.dialogueSpeakerId
            : leadSpeaker ?? 'freddie';
        const cleanExtra = sanitizeQuoteFreeDialogue(scene.dialogueLine).cleaned;
        let attachedToExistingSilentCut = false;
        const isEligibleSilentCut = (cand: DraftCut): boolean =>
          !cand.spokenLine &&
          !cand.voiceoverEditorialLine &&
          cand.includeCharacterInFrame &&
          cand.primarySpeakerId !== 'cat' &&
          !cand.isChairFreePov;

        // Prefer a silent non-reaction cut already assigned to `spk`, then any non-reaction cut,
        // and only repurpose a listener reaction cut as last resort (updating its title & prose to match `spk`).
        let targetIdx = -1;
        for (let dIdx = drafts.length - 1; dIdx >= 0; dIdx -= 1) {
          const cand = drafts[dIdx];
          if (isEligibleSilentCut(cand) && cand.role !== 'LISTENER_REACTION' && cand.primarySpeakerId === spk) {
            targetIdx = dIdx;
            break;
          }
        }
        if (targetIdx < 0) {
          for (let dIdx = drafts.length - 1; dIdx >= 0; dIdx -= 1) {
            const cand = drafts[dIdx];
            if (isEligibleSilentCut(cand) && cand.role !== 'LISTENER_REACTION') {
              targetIdx = dIdx;
              break;
            }
          }
        }
        if (targetIdx < 0) {
          for (let dIdx = drafts.length - 1; dIdx >= 0; dIdx -= 1) {
            if (isEligibleSilentCut(drafts[dIdx])) {
              targetIdx = dIdx;
              break;
            }
          }
        }

        if (targetIdx >= 0) {
          const cand = drafts[targetIdx];
          const isExtraVo = scene.dialogueMode === SpeechMode.OFFSCREEN_VOICEOVER;
          const repurposedFromReaction =
            !isExtraVo && (cand.role === 'LISTENER_REACTION' || cand.primarySpeakerId !== spk);
          drafts[targetIdx] = {
            ...cand,
            role: isExtraVo ? cand.role : 'SPOKEN_SINGLE',
            title: repurposedFromReaction
              ? `${scene.title} — ${spk.toUpperCase()} Spoken Single`
              : cand.title,
            primarySpeakerId: spk,
            characterHandleOverride: wardrobeHandleAtStage(spk, 'late') ?? null,
            eyelineLock: repurposedFromReaction ? eyelineForSpeaker(spk, 0) : cand.eyelineLock,
            settleBeat0to2s: repurposedFromReaction
              ? `Speaker holds grounded ${cand.lensMm} axis posture inside ${locName} before speaking.`
              : cand.settleBeat0to2s,
            coreActionBeat2to13s: repurposedFromReaction
              ? sanitizeScreenplayTextForLocked2D(scene.stagingActionBeat)
              : cand.coreActionBeat2to13s,
            landingHold13to15s: repurposedFromReaction
              ? `Speaker closes lips cleanly after final syllable and holds subtext gaze.`
              : cand.landingHold13to15s,
            shotPurpose: repurposedFromReaction ? 'SPOKEN_SINGLE_DIALOGUE' : cand.shotPurpose,
            speechMode: isExtraVo
              ? SpeechMode.OFFSCREEN_VOICEOVER
              : SpeechMode.ONSCREEN_LIP_SYNC,
            deliveryType: isExtraVo ? 'voiceover_vo' : 'onscreen',
            closedMouthOnVoiceover: isExtraVo,
            spokenLine: isExtraVo ? null : cleanExtra,
            voiceoverEditorialLine: isExtraVo ? cleanExtra : null,
            voiceoverSpeakerId: isExtraVo ? spk : null,
          };
          attachedToExistingSilentCut = true;
        }
        if (!attachedToExistingSilentCut) {
          const listener = castSpeakers.find((id) => id !== spk) ?? counterSpeaker;
          emitSpokenOrVoSequence({
            codePrefix: 'DLG-EXTRA',
            speakerId: spk,
            listenerId: listener,
            rawLine: scene.dialogueLine,
            speechMode: scene.dialogueMode,
            actionContext: sanitizeScreenplayTextForLocked2D(scene.stagingActionBeat),
            propHint: canonicalProps[0] ?? null,
            stageHint: 'late',
          });
        }
      }
    }
  } else {
    // Summary-backed scene decomposition: sentence-by-sentence silent staging + V.O./dialogue splitter
    for (let sIdx = 0; sIdx < stgSentences.length; sIdx += 1) {
      const sent = stgSentences[sIdx];
      const spk = hasHumanCast
        ? resolveSpeakerMentionedInBeat(sent, castSpeakers[sIdx % castSpeakers.length])
        : null;
      const stageHint: 'early' | 'mid' | 'late' =
        sIdx === 0 ? 'early' : sIdx === stgSentences.length - 1 ? 'late' : 'mid';
      pushDraft({
        sceneNumber: n,
        legacyCutCode: `STG-${sIdx + 1}`,
        title: `${scene.title} — Silent Physical Staging (${sIdx + 1}/${stgSentences.length})`,
        role: isFastMontage ? 'CRISIS_FRAGMENT' : 'CHARACTER_ACTION',
        trackRole: 'V1_PRIMARY',
        shotSize: sIdx % 2 === 0 ? ShotScale.MEDIUM : ShotScale.MEDIUM_CLOSE,
        lensMm: sIdx % 2 === 0 ? '35mm' : '50mm',
        composition: hasHumanCast ? CompositionType.SINGLE : CompositionType.DISTANT_LANDSCAPE,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: toWholeCutSeconds(defaultActionDur, 2, 13),
        primarySpeakerId: spk,
        includeCharacterInFrame: Boolean(spk),
        isChairFreePov: false,
        isDrawingOrHandInsert: false,
        roomRefOverride: null,
        propRefHint: null,
        settleBeat0to2s: Boolean(spk)
          ? `Subject anchors ${sIdx % 2 === 0 ? '35mm' : '50mm'} plane inside ${locName}.`
          : `Locked ${sIdx % 2 === 0 ? '35mm' : '50mm'} architectural plane settles inside ${locName}.`,
        coreActionBeat2to13s: sent,
        landingHold13to15s: Boolean(spk)
          ? `Physical gesture lands cleanly with natural weight and closed mouth.`
          : `Architectural stillness holds cleanly across the frame.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        screenplayBeatRef: sent,
        triggerId: isFastMontage
          ? 'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION'
          : state.wardrobeProgressionHandles.length >= 2
            ? 'SPEC_5_WARDROBE_TRANSFORMATION_AND_JOURNEY'
            : 'STD_1_VO_ACTION_EXPANSION',
        shotPurpose: isFastMontage
          ? `CRASH_RECONSTRUCTION_FRAGMENT (${sIdx + 1})`
          : /\(O\.S\.\)|\b(?:ringing\s+(?:wall\s+|hall\s+|rotary\s+)?phone|bell\s+shrieks|knocks?\b|intercom|calling\s+to)\b/i.test(
                sent,
              )
            ? 'OS_EAR_EYELINE_TURN: Off-Screen Sound Cue'
            : state.wardrobeProgressionHandles.length >= 2
              ? `WARDROBE_TRANSFORMATION_STAGE (${stageHint.toUpperCase()})`
              : `SILENT_PHYSICAL_STAGING (${sIdx + 1})`,
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        voiceoverSpeakerId: null,
        painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(sent),
        eyelineLock: eyelineForSpeaker(spk, sIdx),
        characterHandleOverride: wardrobeHandleAtStage(spk, stageHint),
        transitionLockNote: null,
      });
      cutsSinceLastEnsembleReanchor += 1;
      maybeInsertEnsembleReanchor(sent);
    }

    if (scene.dialogueLine && scene.dialogueMode !== SpeechMode.NONE) {
      const spk =
        scene.dialogueSpeakerId && scene.dialogueSpeakerId !== 'ensemble'
          ? scene.dialogueSpeakerId
          : leadSpeaker ?? 'freddie';
      const listener =
        castSpeakers.find((id) => id !== spk) ?? counterSpeaker;
      emitSpokenOrVoSequence({
        codePrefix: 'DLG',
        speakerId: spk,
        listenerId: listener,
        rawLine: scene.dialogueLine,
        speechMode: scene.dialogueMode,
        actionContext: stgSentences[0] ?? sanitizeScreenplayTextForLocked2D(scene.stagingActionBeat),
        propHint: canonicalProps[0] ?? null,
        stageHint: 'mid',
      });
    }
  }

  // ==========================================================================
  // 5. STANDARD TRIGGER 6: ARTIST'S EYE-TO-PAPER 4-SHOT TRIAD & MIRROR PAIR
  // ==========================================================================
  if (state.isArtistOrStudioScene && hasHumanCast) {
    const artistSpeaker = castSpeakers.includes('freddie') ? 'freddie' : leadSpeaker;
    const isFreddieArtist = artistSpeaker === 'freddie';
    const artProp =
      canonicalProps.find((p) =>
        /\b(?:charcoal|canvas|palette|portfolio|pasteup)\b/i.test(p),
      ) ?? canonicalProps[0] ?? null;

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'ART-01',
      title: `${scene.title} — ${isFreddieArtist ? 'Artist Observant Eyeline' : 'Artwork Study Eyeline'} (50mm MCU)`,
      role: 'CHARACTER_ACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_CLOSE,
      lensMm: '50mm',
      composition: CompositionType.SINGLE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(4, 2, 13),
      primarySpeakerId: artistSpeaker,
      includeCharacterInFrame: true,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: artProp,
      settleBeat0to2s: isFreddieArtist
        ? `Artist locks observant dark eyes on the subject plane inside ${locName}.`
        : `Subject locks observant eyes on the charcoal artwork inside ${locName}.`,
      coreActionBeat2to13s: isFreddieArtist
        ? `Sighting proportion calmly with closed lips before committing a single mark.`
        : `Studying the charcoal linework calmly with closed lips in quiet focus.`,
      landingHold13to15s: `Eyes drop decisively toward the working surface.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.insertPropDetail,
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'ARTIST_EYE_TO_PAPER_TRIAD: 1/4 Artist Eyeline',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: 'looking screen-right',
      characterHandleOverride: wardrobeHandleAtStage(artistSpeaker, 'mid'),
      transitionLockNote: null,
    });

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'ART-02',
      title: `${scene.title} — ${isFreddieArtist ? 'Single Micro-Stroke Tool Contact' : 'Charcoal Page Handling Detail'} (85mm Insert)`,
      role: 'TACTILE_PROP_INSERT',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.EXTREME_CLOSE,
      lensMm: '85mm',
      composition: CompositionType.TACTILE_INSERT,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(3, 2, 13),
      primarySpeakerId: artistSpeaker,
      includeCharacterInFrame: true,
      isChairFreePov: false,
      isDrawingOrHandInsert: true,
      roomRefOverride: null,
      propRefHint: artProp,
      settleBeat0to2s: isFreddieArtist
        ? `85mm macro plane locks on drawing/painting tool tip above textured surface.`
        : `85mm macro plane locks on textured charcoal artwork surface.`,
      coreActionBeat2to13s: isFreddieArtist
        ? `Fingers pull one deliberate real-time tonal contour stroke across the surface with zero readable lettering and zero frantic scribbling.`
        : `Fingers steady the paper margin cleanly across the charcoal sheet with zero readable lettering.`,
      landingHold13to15s: isFreddieArtist
        ? `Tool tip lifts cleanly to rest.`
        : `Fingers settle lightly beside the paper edge.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.insertPropDetail,
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'ARTIST_EYE_TO_PAPER_TRIAD: 2/4 Single Micro-Stroke Insert',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: true,
      eyelineLock: null,
      characterHandleOverride: wardrobeHandleAtStage(artistSpeaker, 'mid'),
      transitionLockNote: null,
    });

    const art03Action = sanitizeScreenplayTextForLocked2D(scene.insertPropDetail);
    const art03Fallback = counterSpeaker !== artistSpeaker ? counterSpeaker : null;
    const art03Speaker = resolveSpeakerMentionedInBeat(art03Action, art03Fallback);

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'ART-03',
      title: `${scene.title} — Anatomical Reference Sightline (65mm CU)`,
      role: 'POV_SIGHTLINE',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.CLOSE_UP,
      lensMm: '65mm',
      composition: CompositionType.POV_EYELINE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(3, 2, 13),
      primarySpeakerId: art03Speaker,
      includeCharacterInFrame: Boolean(art03Speaker),
      isChairFreePov: !art03Speaker,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: artProp,
      settleBeat0to2s: `Subjective sightline isolates light and shadow across the observed form.`,
      coreActionBeat2to13s: art03Action,
      landingHold13to15s: `Form holds sculptural stillness in north light.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.insertPropDetail,
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'ARTIST_EYE_TO_PAPER_TRIAD: 3/4 Observed Subject Reference',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: true,
      eyelineLock: 'looking screen-left',
      characterHandleOverride: wardrobeHandleAtStage(art03Speaker, 'mid'),
      transitionLockNote: null,
    });

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'ART-04',
      title: `${scene.title} — ${isFreddieArtist ? 'Artist Assessment Reaction' : 'Artwork Assessment Reaction'} (50mm MCU)`,
      role: 'LISTENER_REACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_CLOSE,
      lensMm: '50mm',
      composition: CompositionType.SINGLE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(4, 2, 13),
      primarySpeakerId: artistSpeaker,
      includeCharacterInFrame: true,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: null,
      settleBeat0to2s: isFreddieArtist
        ? `50mm single catches the artist exhaling quietly through the nose.`
        : `50mm single catches a quiet breath through the nose while absorbing the artwork.`,
      coreActionBeat2to13s: isFreddieArtist
        ? `Observant eyes weigh the honesty of the line just placed with mouth closed.`
        : `Observant eyes weigh the honesty of the charcoal work with mouth closed.`,
      landingHold13to15s: `Steady self-possessed stillness.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.stagingActionBeat,
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'ARTIST_EYE_TO_PAPER_TRIAD: 4/4 Artist Appraisal Reaction',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: 'looking screen-right',
      characterHandleOverride: wardrobeHandleAtStage(artistSpeaker, 'late'),
      transitionLockNote: null,
    });
  }

  if (state.isMirrorIdentityScene && hasHumanCast) {
    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'MIR-01',
      title: `${scene.title} — Approach Mirror Over-the-Shoulder (35mm)`,
      role: 'CHARACTER_ACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM,
      lensMm: '35mm',
      composition: CompositionType.OVER_THE_SHOULDER,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(4, 2, 13),
      primarySpeakerId: leadSpeaker,
      includeCharacterInFrame: true,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: null,
      settleBeat0to2s: `35mm over-shoulder frame anchors the mirror frame inside ${locName}.`,
      coreActionBeat2to13s: `Subject steps into stillness before the glass, squaring shoulders to study the unfamiliar silhouette.`,
      landingHold13to15s: `Posture holds steady before the mirror plane.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.stagingActionBeat,
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'MIRROR_REFLECTION_PAIR: 1/2 Approach Over-Shoulder',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: eyelineForSpeaker(leadSpeaker, 0),
      characterHandleOverride: wardrobeHandleAtStage(leadSpeaker, 'mid'),
      transitionLockNote: null,
    });

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'MIR-02',
      title: `${scene.title} — Framed Mirror Reflection Identity MCU (50mm)`,
      role: 'LISTENER_REACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_CLOSE,
      lensMm: '50mm',
      composition: CompositionType.SINGLE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(4, 2, 13),
      primarySpeakerId: leadSpeaker,
      includeCharacterInFrame: true,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: null,
      settleBeat0to2s: `50mm reflection close-up frames face, hair silhouette, and collar inside the mirror border.`,
      coreActionBeat2to13s: `Quiet identity reckoning behind still eyes with closed mouth as the transformed reflection stares back.`,
      landingHold13to15s: `Unblinking mirror hold through the 1s lead-out hold.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: scene.insertPropDetail,
      triggerId: 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY',
      shotPurpose: 'MIRROR_REFLECTION_PAIR: 2/2 Framed Reflection Identity MCU',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: eyelineForSpeaker(leadSpeaker, 1),
      characterHandleOverride: wardrobeHandleAtStage(leadSpeaker, 'late'),
      transitionLockNote: null,
    });
  }

  // ==========================================================================
  // 6. SPECIAL TRIGGER 2: FRAMED PORTRAIT & ANCESTRAL MEMORY 3-SHOT TRIAD
  // ==========================================================================
  const portraitInfo = FRAMED_PORTRAIT_BY_SCENE[n];
  if (portraitInfo && hasHumanCast) {
    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'PRT-01',
      title: `${scene.title} — Eyeline Turn Toward ${portraitInfo.entityLabel}`,
      role: 'CHARACTER_ACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_CLOSE,
      lensMm: '50mm',
      composition: CompositionType.SINGLE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(3, 2, 13),
      primarySpeakerId: leadSpeaker,
      includeCharacterInFrame: true,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: null,
      settleBeat0to2s: `Subject pauses inside ${locName} as gaze catches the framed portrait wall/table plane.`,
      coreActionBeat2to13s: `Eyes lift and lock steadily toward ${portraitInfo.entityLabel} with closed lips.`,
      landingHold13to15s: `Still eyeline hold motivating the portrait insert.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: portraitInfo.entityLabel,
      triggerId: 'SPEC_2_FRAMED_PORTRAIT_MEMORY_TRIAD',
      shotPurpose: `PORTRAIT_MEMORY_TRIAD: 1/3 Eyeline to ${portraitInfo.entityLabel}`,
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: 'looking screen-right',
      characterHandleOverride: wardrobeHandleAtStage(leadSpeaker, 'mid'),
      transitionLockNote: null,
    });

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'PRT-02',
      title: `${scene.title} — 65mm Framed Portrait Insert (${portraitInfo.entityLabel})`,
      role: 'TACTILE_PROP_INSERT',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.CLOSE_UP,
      lensMm: '65mm',
      composition: CompositionType.TACTILE_INSERT,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(4, 2, 13),
      primarySpeakerId: null,
      includeCharacterInFrame: false,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: portraitInfo.propRef,
      settleBeat0to2s: `65mm insert frames ${portraitInfo.entityLabel} in period room light with zero readable caption text.`,
      coreActionBeat2to13s: `Warm glass reflection and painted portrait brushwork carry ancestral presence across the silence.`,
      landingHold13to15s: `Motionless portrait hold.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: portraitInfo.entityLabel,
      triggerId: 'SPEC_2_FRAMED_PORTRAIT_MEMORY_TRIAD',
      shotPurpose: `PORTRAIT_MEMORY_TRIAD: 2/3 Framed ${portraitInfo.entityLabel}`,
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: true,
      eyelineLock: null,
      characterHandleOverride: null,
      transitionLockNote: null,
    });

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'PRT-03',
      title: `${scene.title} — Memory Absorption Reaction MCU`,
      role: 'LISTENER_REACTION',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.MEDIUM_CLOSE,
      lensMm: '50mm',
      composition: CompositionType.SINGLE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(4, 2, 13),
      primarySpeakerId: leadSpeaker,
      includeCharacterInFrame: true,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: null,
      settleBeat0to2s: `Return 50mm single holds on ${leadSpeaker} absorbing the portrait memory.`,
      coreActionBeat2to13s: `Quiet chest breath and subtle softening around the eyes with mouth closed.`,
      landingHold13to15s: `Composed memory stillness.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: portraitInfo.entityLabel,
      triggerId: 'SPEC_2_FRAMED_PORTRAIT_MEMORY_TRIAD',
      shotPurpose: 'PORTRAIT_MEMORY_TRIAD: 3/3 Memory Reaction MCU',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: 'looking screen-right',
      characterHandleOverride: wardrobeHandleAtStage(leadSpeaker, 'late'),
      transitionLockNote: null,
    });
  }

  // ==========================================================================
  // 7. STANDARD TRIGGER 5: CANONICAL TACTILE PROP / TABLE RITUAL INSERTS
  // ==========================================================================
  const propList =
    propSentences.length > 0
      ? propSentences
      : [sanitizeScreenplayTextForLocked2D(scene.insertPropDetail)];
  for (let pIdx = 0; pIdx < propList.length; pIdx += 1) {
    const pText = propList[pIdx];
    const saySee = detectSayDogSeeDogMatch(pText, n, canonicalProps, options);
    const propRef =
      saySee?.propRef ?? canonicalProps[pIdx % Math.max(1, canonicalProps.length)] ?? null;
    const isHandIdentity = /\b(?:knuckles|forearm|wrist|watch|signet\s+ring|calloused\s+hands|palm)\b/i.test(
      pText,
    );

    const handIdentitySpeaker =
      isHandIdentity && hasHumanCast ? resolveSpeakerMentionedInBeat(pText, leadSpeaker) : null;

    pushDraft({
      sceneNumber: n,
      legacyCutCode: `PROP-${pIdx + 1}`,
      title: `${scene.title} — 85mm Tactile Prop & Hand Detail (${pIdx + 1})`,
      role: 'TACTILE_PROP_INSERT',
      trackRole: 'V1_PRIMARY',
      shotSize: ShotScale.EXTREME_CLOSE,
      lensMm: '85mm',
      composition: CompositionType.TACTILE_INSERT,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : 4, 2, 13),
      primarySpeakerId: handIdentitySpeaker,
      includeCharacterInFrame: Boolean(handIdentitySpeaker),
      isChairFreePov: false,
      isDrawingOrHandInsert: true,
      roomRefOverride: null,
      propRefHint: propRef,
      settleBeat0to2s: `85mm macro plane locks on authentic ${scene.era} cel prop and surface grain.`,
      coreActionBeat2to13s: pText,
      landingHold13to15s: `Object holds clean resting contact with zero snap-back or floating drift.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: pText,
      triggerId: isHandIdentity
        ? 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY'
        : 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
      shotPurpose: isHandIdentity
        ? 'HAND_IDENTITY_INSERT: Tactile Wrist & Knuckle Detail'
        : saySee
          ? `SAY_DOG_SEE_DOG: ${saySee.label}`
          : 'TABLE_RITUAL_PROP_INSERT',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(pText + ' ' + fullSceneText),
      eyelineLock: null,
      characterHandleOverride: handIdentitySpeaker
        ? wardrobeHandleAtStage(handIdentitySpeaker, 'late')
        : null,
      transitionLockNote: null,
    });
  }

  // ==========================================================================
  // 8. STANDARD TRIGGER 7: CHAIR-FREE SIGHTLINE & LIVING-WORLD MOTIF (MAX 1-2)
  // ==========================================================================
  const bgAnchorClean = sanitizeScreenplayTextForLocked2D(
    loc?.backgroundAnchor ?? 'Sunlit 1981 architectural horizon beyond window threshold',
  );
  pushDraft({
    sceneNumber: n,
    legacyCutCode: 'POV-01',
    title: `${scene.title} — Chair-Free Sightline & Architectural Clock`,
    role: 'POV_SIGHTLINE',
    trackRole: 'V1_PRIMARY',
    shotSize: state.isLandscapeJourneyScene ? ShotScale.WIDE : ShotScale.MEDIUM_CLOSE,
    lensMm: state.isLandscapeJourneyScene ? '24mm' : '50mm',
    composition: state.isLandscapeJourneyScene
      ? CompositionType.DISTANT_LANDSCAPE
      : CompositionType.POV_EYELINE,
    editorialLens,
    scenePacingMode: pacingMode,
    editorialDurationSec: toWholeCutSeconds(
      isFastMontage ? 2 : state.isLandscapeJourneyScene ? 6 : 4,
      2,
      13,
    ),
    primarySpeakerId: null,
    includeCharacterInFrame: false,
    isChairFreePov: true,
    isDrawingOrHandInsert: false,
    roomRefOverride: null,
    propRefHint: null,
    settleBeat0to2s: `Chair-free sightline frames cleanly past any occupied seat onto ${bgAnchorClean}.`,
    coreActionBeat2to13s: sanitizeScreenplayTextForLocked2D(
      loc?.environmentalClock ?? `Period light and quiet air hold steady across ${locName}.`,
    ),
    landingHold13to15s: `Observational Ma sightline stillness ready for editorial sound pre-lap.`,
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    screenplayBeatRef: bgAnchorClean,
    triggerId: state.isLandscapeJourneyScene
      ? 'SPEC_5_WARDROBE_TRANSFORMATION_AND_JOURNEY'
      : 'STD_7_SCRIPTED_SILENCE_MA_HOLD',
    shotPurpose: state.isLandscapeJourneyScene
      ? 'CONTEMPLATIVE_LANDSCAPE_PROGRESSION'
      : 'MA_SIGHTLINE_CLOCK_HOLD',
    closedMouthOnVoiceover: false,
    voiceoverEditorialLine: null,
    voiceoverSpeakerId: null,
    painterlyNonGibberishPrintLock: false,
    eyelineLock: null,
    characterHandleOverride: null,
    transitionLockNote: null,
  });

  if (motifCountInScene < 1) {
    motifCountInScene += 1;
    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'MOTIF-01',
      title: isFloresHouse
        ? `${scene.title} — Flores Family Calico Cat Living-World Cutaway`
        : `${scene.title} — Living-World Architectural Pillow Cutaway`,
      role: 'MOTIF_CUTAWAY',
      trackRole: 'V2_CUTAWAY',
      shotSize: ShotScale.MEDIUM_CLOSE,
      lensMm: '50mm',
      composition: CompositionType.EMPTY_THRESHOLD_PILLOW,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : 4, 2, 13),
      primarySpeakerId: isFloresHouse ? 'cat' : null,
      includeCharacterInFrame: isFloresHouse,
      isChairFreePov: !isFloresHouse,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: !isFloresHouse ? canonicalProps[1] ?? canonicalProps[0] ?? null : null,
      settleBeat0to2s: isFloresHouse
        ? `Low floor-level oak threshold inside ${locName} settles in ${isNightFlores ? 'cool nocturnal shadow' : 'warm Southern California daylight'}.`
        : `Empty architectural pillow framing settles on ${sanitizeScreenplayTextForLocked2D(loc?.foregroundAnchor ?? locName)}.`,
      coreActionBeat2to13s: isFloresHouse
        ? `The Flores family calico cat pads calmly across the floorboards in natural quadruped gait and sits attentively without indoor debris.`
        : `Quiet ${scene.era} living-world environmental detail (${sanitizeScreenplayTextForLocked2D(loc?.environmentalClock ?? 'dust motes and window light')}) breathes across the room.`,
      landingHold13to15s: `Ozu and Miyazaki Ma pillow stillness through the 1s lead-out hold.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: `Living-world motif in Scene ${pad3}`,
      triggerId: 'STD_7_SCRIPTED_SILENCE_MA_HOLD',
      shotPurpose: isFloresHouse
        ? isNightFlores
          ? 'LIVING_WORLD_MOTIF: Nocturnal Calico Cat 01b'
          : n % 2 === 0
            ? 'LIVING_WORLD_MOTIF: Daytime Calico Cat Poses 01'
            : 'LIVING_WORLD_MOTIF: Daytime Calico Cat 01'
        : 'LIVING_WORLD_MOTIF: Period Architectural Pillow',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: null,
      characterHandleOverride:
        isFloresHouse && !isNightFlores
          ? n % 2 === 0
            ? '@Flores_Cat_Poses_01'
            : '@Flores_Cat_01'
          : null,
      transitionLockNote: null,
    });
  }

  // ==========================================================================
  // 9. TRIGGER-GROUNDED COVERAGE EXPANSION TO MEET TARGET SCENE BOUNDS
  // ==========================================================================
  let fillIdx = 0;
  while (drafts.length + 1 < bounds.minCuts) {
    const patternSlot = fillIdx % 5;
    const spk = hasHumanCast ? castSpeakers[fillIdx % castSpeakers.length] : null;
    const propPick = canonicalProps.length > 0 ? canonicalProps[fillIdx % canonicalProps.length] : null;

    if (isFastMontage) {
      const fragSentence =
        stgSentences[fillIdx % Math.max(1, stgSentences.length)] ??
        propList[fillIdx % propList.length] ??
        estSentences[0] ??
        sanitizeScreenplayTextForLocked2D(scene.stagingActionBeat);
      const fragScale =
        patternSlot === 0
          ? ShotScale.EXTREME_CLOSE
          : patternSlot % 2 === 1
            ? ShotScale.MEDIUM_CLOSE
            : ShotScale.CLOSE_UP;
      const useChar = hasHumanCast && patternSlot !== 0;

      const fragSpk = useChar
        ? resolveSpeakerMentionedInBeat(fragSentence, spk)
        : null;

      pushDraft({
        sceneNumber: n,
        legacyCutCode: `FRAG-${String(fillIdx + 1).padStart(2, '0')}`,
        title: `${scene.title} — Restrained Montage Fragment (${fillIdx + 1})`,
        role: 'CRISIS_FRAGMENT',
        trackRole: 'V1_PRIMARY',
        shotSize: fragScale,
        lensMm: SHOT_SCALE_LENS[fragScale],
        composition: !useChar
          ? hasHumanCast
            ? CompositionType.TACTILE_INSERT
            : CompositionType.DISTANT_LANDSCAPE
          : CompositionType.SINGLE,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: toWholeCutSeconds(1.625 + (fillIdx % 4) * 0.25, 2, 13),
        primarySpeakerId: fragSpk,
        includeCharacterInFrame: useChar,
        isChairFreePov: !hasHumanCast,
        isDrawingOrHandInsert: patternSlot === 0 && hasHumanCast,
        roomRefOverride: null,
        propRefHint: !isCustomProject && n === 14 ? 'look-aviator-snoopy-cabin-02' : propPick,
        settleBeat0to2s: `Restrained ${SHOT_SCALE_LENS[fragScale]} crisis framing locks inside ${locName}.`,
        coreActionBeat2to13s: fragSentence,
        landingHold13to15s: `Sharp restrained stillness hold with zero sensational debris.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        screenplayBeatRef: fragSentence,
        triggerId: 'SPEC_3_ERA_SHIFT_AND_CRASH_RECONSTRUCTION',
        shotPurpose: `CRASH_RECONSTRUCTION_FRAGMENT (${fillIdx + 1})`,
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        voiceoverSpeakerId: null,
        painterlyNonGibberishPrintLock: false,
        eyelineLock: useChar ? eyelineForSpeaker(fragSpk, fillIdx) : null,
        characterHandleOverride:
          n === 14 && fragSpk === 'lorene' ? '@Lorene_Cabin_01b' : wardrobeHandleAtStage(fragSpk, 'mid'),
        transitionLockNote: null,
      });
    } else if (patternSlot === 0) {
      const rxAction =
        stgSentences[fillIdx % Math.max(1, stgSentences.length)] ??
        `Silent subtext absorption with closed lips and steady eyeline.`;
      const rxSpk = hasHumanCast ? resolveSpeakerMentionedInBeat(rxAction, spk) : null;
      pushDraft({
        sceneNumber: n,
        legacyCutCode: `RX-FILL-${fillIdx + 1}`,
        title: `${scene.title} — 50mm Subtext Listening Single`,
        role: 'LISTENER_REACTION',
        trackRole: 'V1_PRIMARY',
        shotSize: ShotScale.MEDIUM_CLOSE,
        lensMm: '50mm',
        composition: hasHumanCast ? CompositionType.SINGLE : CompositionType.DISTANT_LANDSCAPE,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: toWholeCutSeconds(defaultReactionDur, 2, 13),
        primarySpeakerId: rxSpk,
        includeCharacterInFrame: Boolean(rxSpk),
        isChairFreePov: !hasHumanCast,
        isDrawingOrHandInsert: false,
        roomRefOverride: null,
        propRefHint: null,
        settleBeat0to2s: `50mm single holds quiet breathing posture inside ${locName}.`,
        coreActionBeat2to13s: rxAction,
        landingHold13to15s: `Clean 12-frame tail handle hold.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        screenplayBeatRef: scene.stagingActionBeat,
        triggerId: 'STD_7_SCRIPTED_SILENCE_MA_HOLD',
        shotPurpose: 'MA_SILENCE_REACTION_HOLD',
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        voiceoverSpeakerId: null,
        painterlyNonGibberishPrintLock: false,
        eyelineLock: eyelineForSpeaker(rxSpk, fillIdx),
        characterHandleOverride: wardrobeHandleAtStage(rxSpk, 'mid'),
        transitionLockNote: null,
      });
    } else if (patternSlot === 1) {
      const axisAction =
        estSentences[fillIdx % Math.max(1, estSentences.length)] ??
        sanitizeScreenplayTextForLocked2D(scene.establishingBeat);
      const axisSpk = hasHumanCast ? resolveSpeakerMentionedInBeat(axisAction, spk) : null;
      pushDraft({
        sceneNumber: n,
        legacyCutCode: `AXIS-FILL-${fillIdx + 1}`,
        title: `${scene.title} — 28mm Reverse Room Geography & Posture Reset`,
        role: 'SPATIAL_AXIS_RESET',
        trackRole: 'V1_PRIMARY',
        shotSize: ShotScale.MEDIUM_WIDE,
        lensMm: '28mm',
        composition: state.isEnsembleFourPlus
          ? CompositionType.GROUP_TABLEAU
          : CompositionType.SHARED_DEPTH_FRAME,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: toWholeCutSeconds(defaultActionDur, 2, 13),
        primarySpeakerId: axisSpk,
        includeCharacterInFrame: Boolean(axisSpk),
        isChairFreePov: !hasHumanCast,
        isDrawingOrHandInsert: false,
        roomRefOverride: null,
        propRefHint: propPick,
        settleBeat0to2s: `Reverse 28mm architectural plane anchors room depth inside ${locName}.`,
        coreActionBeat2to13s: axisAction,
        landingHold13to15s: `Balanced room blocking settles cleanly.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        screenplayBeatRef: scene.establishingBeat,
        triggerId: state.isEnsembleFourPlus
          ? 'SPEC_4_ENSEMBLE_GEOGRAPHY_REANCHOR'
          : 'STD_3_THRESHOLD_CONTINUOUS_CHAIN',
        shotPurpose: state.isEnsembleFourPlus
          ? 'ENSEMBLE_GEOGRAPHY_REANCHOR'
          : 'SPATIAL_AXIS_REANCHOR_28MM',
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        voiceoverSpeakerId: null,
        painterlyNonGibberishPrintLock: false,
        eyelineLock: eyelineForSpeaker(axisSpk, fillIdx),
        characterHandleOverride: wardrobeHandleAtStage(axisSpk, 'mid'),
        transitionLockNote: null,
      });
    } else if (patternSlot === 2) {
      const pSentence = propList[fillIdx % propList.length];
      pushDraft({
        sceneNumber: n,
        legacyCutCode: `DET-FILL-${fillIdx + 1}`,
        title: `${scene.title} — 85mm Tactile Surface & Hand Micro-Insert`,
        role: 'TACTILE_PROP_INSERT',
        trackRole: 'V1_PRIMARY',
        shotSize: ShotScale.EXTREME_CLOSE,
        lensMm: '85mm',
        composition: CompositionType.TACTILE_INSERT,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: toWholeCutSeconds(3, 2, 13),
        primarySpeakerId: null,
        includeCharacterInFrame: false,
        isChairFreePov: false,
        isDrawingOrHandInsert: true,
        roomRefOverride: null,
        propRefHint: propPick,
        settleBeat0to2s: `85mm tactile detail isolates period surface patina inside ${locName}.`,
        coreActionBeat2to13s: pSentence,
        landingHold13to15s: `Motionless resting settle through the 1s lead-out hold.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        screenplayBeatRef: pSentence,
        triggerId: 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
        shotPurpose: 'TACTILE_SURFACE_PROP_INSERT_85MM',
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        voiceoverSpeakerId: null,
        painterlyNonGibberishPrintLock: PRINTED_DOCUMENT_REGEX.test(pSentence),
        eyelineLock: null,
        characterHandleOverride: null,
        transitionLockNote: null,
      });
    } else if (patternSlot === 3) {
      const actSentence =
        stgSentences[fillIdx % Math.max(1, stgSentences.length)] ??
        sanitizeScreenplayTextForLocked2D(scene.stagingActionBeat);
      const actSpk = hasHumanCast ? resolveSpeakerMentionedInBeat(actSentence, spk) : null;
      pushDraft({
        sceneNumber: n,
        legacyCutCode: `ACT-FILL-${fillIdx + 1}`,
        title: `${scene.title} — 35mm Medium Physical Follow-Through`,
        role: 'CHARACTER_ACTION',
        trackRole: 'V1_PRIMARY',
        shotSize: ShotScale.MEDIUM,
        lensMm: '35mm',
        composition: hasHumanCast ? CompositionType.SINGLE : CompositionType.DISTANT_LANDSCAPE,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: toWholeCutSeconds(defaultActionDur, 2, 13),
        primarySpeakerId: actSpk,
        includeCharacterInFrame: Boolean(actSpk),
        isChairFreePov: !hasHumanCast,
        isDrawingOrHandInsert: false,
        roomRefOverride: null,
        propRefHint: propPick,
        settleBeat0to2s: `35mm waist-up medium frame anchors natural posture inside ${locName}.`,
        coreActionBeat2to13s: actSentence,
        landingHold13to15s: `Completed weight transfer settles into quiet poise.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        screenplayBeatRef: scene.stagingActionBeat,
        triggerId:
          state.wardrobeProgressionHandles.length >= 2
            ? 'SPEC_5_WARDROBE_TRANSFORMATION_AND_JOURNEY'
            : 'STD_1_VO_ACTION_EXPANSION',
        shotPurpose:
          state.wardrobeProgressionHandles.length >= 2
            ? 'WARDROBE_TRANSFORMATION_PROGRESSION'
            : 'SILENT_MEDIUM_FOLLOW_THROUGH',
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        voiceoverSpeakerId: null,
        painterlyNonGibberishPrintLock: false,
        eyelineLock: eyelineForSpeaker(actSpk, fillIdx),
        characterHandleOverride: wardrobeHandleAtStage(actSpk, 'late'),
        transitionLockNote: null,
      });
    } else {
      pushDraft({
        sceneNumber: n,
        legacyCutCode: `CU-FILL-${fillIdx + 1}`,
        title: `${scene.title} — 65mm Silent Eyeline Counter-Reaction`,
        role: 'LISTENER_REACTION',
        trackRole: 'V1_PRIMARY',
        shotSize: ShotScale.CLOSE_UP,
        lensMm: '65mm',
        composition: hasHumanCast ? CompositionType.SINGLE : CompositionType.EMPTY_THRESHOLD_PILLOW,
        editorialLens,
        scenePacingMode: pacingMode,
        editorialDurationSec: toWholeCutSeconds(defaultReactionDur, 2, 13),
        primarySpeakerId: counterSpeaker ?? spk,
        includeCharacterInFrame: Boolean(counterSpeaker ?? spk),
        isChairFreePov: !hasHumanCast,
        isDrawingOrHandInsert: false,
        roomRefOverride: null,
        propRefHint: null,
        settleBeat0to2s: `65mm close-up locks on still eyes and closed mouth inside ${locName}.`,
        coreActionBeat2to13s:
          editorialLens === 'GRAVE_OF_THE_FIREFLIES'
            ? `Restrained emotional stillness holding unspoken memory behind calm eyes.`
            : `Observant deadpan micro-reaction registering the shift in power.`,
        landingHold13to15s: `Poised silent close-up hold.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        screenplayBeatRef: scene.closingCoda ?? scene.stagingActionBeat,
        triggerId: 'STD_7_SCRIPTED_SILENCE_MA_HOLD',
        shotPurpose: 'SCRIPTED_SILENCE_COUNTER_REACTION',
        closedMouthOnVoiceover: false,
        voiceoverEditorialLine: null,
        voiceoverSpeakerId: null,
        painterlyNonGibberishPrintLock: false,
        eyelineLock: eyelineForSpeaker(counterSpeaker ?? spk, fillIdx + 1),
        characterHandleOverride: wardrobeHandleAtStage(counterSpeaker ?? spk, 'late'),
        transitionLockNote: null,
      });
    }
    fillIdx += 1;
  }

  // Trim gently if non-custom scene exceeds bounds.maxCuts while preserving all spoken/VO cuts, opening masters, and special triads
  if (!hasCustomBeats && drafts.length + 1 > bounds.maxCuts) {
    const protectedItems: DraftCut[] = [];
    const trimmableIndices: number[] = [];
    drafts.forEach((d, idx) => {
      const isProtected =
        idx === 0 ||
        d.speechMode !== SpeechMode.NONE ||
        d.triggerId === 'SPEC_1_HARD_SCRIPTED_TRANSITION' ||
        d.triggerId === 'SPEC_2_FRAMED_PORTRAIT_MEMORY_TRIAD' ||
        d.triggerId === 'STD_6_ARTIST_EYE_AND_MIRROR_IDENTITY' ||
        d.triggerId === 'SPEC_4_ENSEMBLE_GEOGRAPHY_REANCHOR' ||
        d.triggerId === 'SPEC_5_WARDROBE_TRANSFORMATION_AND_JOURNEY';
      if (!isProtected) {
        trimmableIndices.push(idx);
      }
    });

    const excess = drafts.length + 1 - bounds.maxCuts;
    const dropSet = new Set<number>(trimmableIndices.slice(-Math.max(0, excess)));
    for (let i = 0; i < drafts.length; i += 1) {
      if (!dropSet.has(i)) {
        protectedItems.push(drafts[i]);
      }
    }
    drafts.length = 0;
    drafts.push(...protectedItems);
  }

  // ==========================================================================
  // 10. CLOSING CODA / OUTGOING MATCH-CUT OR SMASH-CUT BUTTON
  // ==========================================================================
  const outTr = state.outgoingTransition;
  const codaText =
    codaSentences.join(' ') ||
    `Final physical posture settles inside ${locName} as ambient ${scene.era} light holds steady.`;

  const codaSpeaker = resolveSpeakerMentionedInBeat(codaText, leadSpeaker);

  if (outTr) {
    const isMatchOut = outTr.kind === 'MATCH_CUT_OUT';
    const outScale = isMatchOut ? outTr.lockedScale : ShotScale.CLOSE_UP;
    const outComp = isMatchOut
      ? outTr.lockedComposition
      : hasHumanCast
        ? CompositionType.SINGLE
        : CompositionType.DISTANT_LANDSCAPE;
    const outPurpose = isMatchOut
      ? `MATCH_CUT_PAIR_LOCK (to SC${String(outTr.pairedSceneNumber).padStart(3, '0')})`
      : `SMASH_CUT_OUTGOING_HOLD (to SC${String(outTr.pairedSceneNumber).padStart(3, '0')})`;

    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'TR-OUT',
      title: `${scene.title} — ${outPurpose}`,
      role: 'MA_CODA_HOLD',
      trackRole: 'V1_PRIMARY',
      shotSize: outScale,
      lensMm: SHOT_SCALE_LENS[outScale],
      composition: outComp,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 2 : 5, 2, 13),
      primarySpeakerId: outComp === CompositionType.TACTILE_INSERT ? null : codaSpeaker,
      includeCharacterInFrame: hasHumanCast && outComp !== CompositionType.TACTILE_INSERT,
      isChairFreePov: false,
      isDrawingOrHandInsert: outComp === CompositionType.TACTILE_INSERT,
      roomRefOverride: null,
      propRefHint: canonicalProps[0] ?? null,
      settleBeat0to2s: `Outgoing ${outTr.kind.replace(/_/g, ' ')} aligns exact geometry inside ${locName}.`,
      coreActionBeat2to13s: codaText,
      landingHold13to15s: `${outTr.visualRhymeNote}.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: outTr.visualRhymeNote,
      triggerId: 'SPEC_1_HARD_SCRIPTED_TRANSITION',
      shotPurpose: outPurpose,
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: eyelineForSpeaker(codaSpeaker, 0),
      characterHandleOverride: wardrobeHandleAtStage(codaSpeaker, 'late'),
      transitionLockNote: outTr.visualRhymeNote,
    });
  } else {
    pushDraft({
      sceneNumber: n,
      legacyCutCode: 'CODA',
      title: `${scene.title} — Closing Ma Stillness Coda`,
      role: 'MA_CODA_HOLD',
      trackRole: 'V1_PRIMARY',
      shotSize: isContemplative || state.isLandscapeJourneyScene ? ShotScale.WIDE : ShotScale.MEDIUM_WIDE,
      lensMm: isContemplative || state.isLandscapeJourneyScene ? '24mm' : '28mm',
      composition: hasHumanCast
        ? CompositionType.SHARED_DEPTH_FRAME
        : CompositionType.DISTANT_LANDSCAPE,
      editorialLens,
      scenePacingMode: pacingMode,
      editorialDurationSec: toWholeCutSeconds(isFastMontage ? 3 : isContemplative ? 9 : 5, 2, 13),
      primarySpeakerId: codaSpeaker,
      includeCharacterInFrame: hasHumanCast,
      isChairFreePov: false,
      isDrawingOrHandInsert: false,
      roomRefOverride: null,
      propRefHint: canonicalProps[0] ?? null,
      settleBeat0to2s: `Closing room balance settles across ${locName}.`,
      coreActionBeat2to13s: codaText,
      landingHold13to15s: `Extended Studio Ghibli Ma stillness hold prior to straight editorial cut.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      screenplayBeatRef: codaText,
      triggerId:
        n === 2 || n === 9 || n === 29 || n === 81 || n === 113
          ? 'SPEC_1_HARD_SCRIPTED_TRANSITION'
          : 'STD_7_SCRIPTED_SILENCE_MA_HOLD',
      shotPurpose:
        n === 2 || n === 9 || n === 29 || n === 81 || n === 113
          ? 'FLASHBACK_EXIT_CODA_TO_PRESENT'
          : 'MA_CLOSING_STILLNESS_CODA',
      closedMouthOnVoiceover: false,
      voiceoverEditorialLine: null,
      voiceoverSpeakerId: null,
      painterlyNonGibberishPrintLock: false,
      eyelineLock: eyelineForSpeaker(codaSpeaker, 0),
      characterHandleOverride: wardrobeHandleAtStage(codaSpeaker, 'late'),
      transitionLockNote:
        n === 2 || n === 9 || n === 29 || n === 81 || n === 113
          ? `Flashback return boundary back to present timeline in Scene ${String(n + 1).padStart(3, '0')}`
          : null,
    });
  }

  const charDict = options?.customCharactersByKey ?? CHARACTER_REFERENCE_BIBLE;
  const resolveDisplaySpeakerName = (spkId: string | null): string => {
    if (!spkId) return 'Speaker';
    for (const spec of Object.values(charDict)) {
      if (spec.voiceProfileId === spkId || spec.key === spkId) {
        return spec.characterName;
      }
    }
    return spkId
      .split('_')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join(' ');
  };

  return drafts.map((draft, idx) => {
    const shotNumber = idx + 1;
    const cutId = `SC${pad3}_SH${String(shotNumber).padStart(2, '0')}`;
    const resolvedDeliveryType: DialogueDeliveryType =
      draft.deliveryType ??
      (draft.speechMode === SpeechMode.OFFSCREEN_VOICEOVER &&
      (draft.voiceoverEditorialLine || draft.spokenLine)
        ? 'voiceover_vo'
        : draft.speechMode === SpeechMode.ONSCREEN_LIP_SYNC && draft.spokenLine
          ? 'onscreen'
          : 'silent');
    const rawDialogueText =
      resolvedDeliveryType === 'voiceover_vo'
        ? (draft.voiceoverEditorialLine ?? draft.spokenLine ?? '').trim()
        : (draft.spokenLine ?? '').trim();
    const audioSpeakerId =
      resolvedDeliveryType === 'voiceover_vo' || resolvedDeliveryType === 'offscreen_os'
        ? draft.voiceoverSpeakerId ?? draft.primarySpeakerId
        : draft.primarySpeakerId;

    const dialogueLines: ShotDialogueLine[] =
      draft.dialogueLines ??
      (resolvedDeliveryType !== 'silent' && rawDialogueText
        ? [
            {
              id: `${cutId}_DLG01`,
              speaker: resolveDisplaySpeakerName(audioSpeakerId),
              ...(draft.characterHandleOverride && resolvedDeliveryType === 'onscreen'
                ? { speakerHandle: draft.characterHandleOverride }
                : {}),
              ...(draft.dialogueParenthetical ? { parenthetical: draft.dialogueParenthetical } : {}),
              text: rawDialogueText,
              deliveryType: resolvedDeliveryType,
            },
          ]
        : []);

    return {
      ...draft,
      editorialDurationSec: toWholeCutSeconds(draft.editorialDurationSec, 2, 13),
      shotNumber,
      cutId,
      deliveryType: resolvedDeliveryType,
      dialogueLines,
    };
  });
}
