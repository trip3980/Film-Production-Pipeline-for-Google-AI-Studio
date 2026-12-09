// SPDX-License-Identifier: Apache-2.0
import {
  SCREENPLAY_135_SCENES,
  type EditorialLens,
  type ScenePacingMode,
  type ScriptBeatSpec,
} from './movieBibleData';
import { ShotScale, SpeechMode, VOICE_PROFILES } from './pipelineRules';
import {
  type ChronologicalSceneRoadmap,
  type FlowIngredientSpec,
  resolveChronologicalSceneRoadmap,
  resolvePropIngredient,
  resolveSceneRoomIngredient,
} from './sceneAutoResolver';
import {
  ALL_12_FILM_LANGUAGE_TRIGGER_IDS,
  COMPOSITION_LABELS,
  FILM_LANGUAGE_TRIGGER_LABELS,
  type FilmLanguageTriggerId,
  SHOT_SCALE_LABELS,
  type TheatricalCutDescriptor,
  type TheatricalCutRole,
  decomposeSceneToTheatricalCuts,
} from './shotDecisionEngine';
import {
  type CameraLockPresetId,
  type ProjectPack,
  type VisualStylePresetId,
  getCameraLockPresetSpec,
  getVisualStylePresetSpec,
} from '../types/projectPack';
import {
  DEFAULT_GOLD_STANDARD_PROJECT_ID,
  buildProjectPhysicalSceneState,
  hasBubbleCustomizationForScene,
  resolveProjectSceneRoadmap,
} from './projectOnboarder';
import {
  buildBaselineBubblesForScene,
  buildBaselineBubblesForShot,
  compileDualShotPrompts,
} from '../services/dualPromptCompiler';
import type {
  BlenderPrevizSections,
  DualCompiledScenePrompts,
  PromptBubble,
  RenderSafetyReport,
} from '../types/promptBubbles';

export type FlowGenerationMode = 'OMNI_FLASH_15S_720P' | 'VEO_31_8S_EXTEND';

export interface FlowFiveSlotBreakdown {
  cameraLine: string;
  ingredientsLine: string;
  actionLine: string;
  styleContinuityLine: string;
  audioLine: string;
}

export interface CompiledFlowShot {
  sceneNumber: number;
  shotNumber: number;
  shotId: string; // e.g. SC001_SHOT01
  legacyCutCode: string;
  dailyFilename: string; // e.g. SC001_SHOT01.mp4
  title: string;
  role: TheatricalCutRole;
  trackRole: 'V1_PRIMARY' | 'V2_CUTAWAY';
  lensMm: string;
  shotScale: ShotScale;
  shotScaleLabel: string;
  compositionLabel: string;
  editorialLens: EditorialLens;
  scenePacingMode: ScenePacingMode;
  // Film-Language Trigger & Director Purpose Badge (100% populated on every shot)
  triggerId: FilmLanguageTriggerId;
  triggerLabel: string;
  shotPurpose: string;
  closedMouthOnVoiceover: boolean;
  voiceoverEditorialLine: string | null;
  voiceoverSpeakerName: string | null;
  painterlyNonGibberishPrintLock: boolean;
  eyelineLock: 'looking screen-left' | 'looking screen-right' | null;
  transitionLockNote: string | null;
  isDirectorOverride: boolean;
  customFlowPromptText: string | null;
  // 1. Character Sheet (@Handle) — max 1 chronological character sheet (or null on room/prop plates)
  characterIngredient: FlowIngredientSpec | null;
  // 2. Scene / Prop Sheet(s) (@Handle) — 1-2 room/prop sheets (strictly <= 3 total ingredients per shot)
  sceneIngredients: FlowIngredientSpec[];
  totalIngredientCount: number;
  allHandles: `@${string}`[];
  // 3. Specialized 5-Slot Flow Prompt
  flowMode: FlowGenerationMode;
  slots: FlowFiveSlotBreakdown;
  flowPrompt: string;
  veoBase8sPrompt: string | null;
  veoExtend7sPrompt: string | null;
  // Premiere Pro 24fps Dailies timing inside 15.0s (360-frame) MP4 daily
  dailyTotalFrames24: 360;
  inFrame24: number;
  outFrame24: number;
  editorialFrames24: number;
  editorialDurationSec: number;
  handleHeadFrames24: number;
  handleTailFrames24: number;
  speechMode: SpeechMode;
  speakerDisplayName: string | null;
  sanitizedSpokenDialogue: string | null;
  screenplayBeatRef: string;
  // Phase 1 & 2 Dual Compiler & Cascading Prompt Bubbles
  bubbles: PromptBubble[];
  compiledFlowPrompt: string;
  compiledBlenderPrompt: string;
  blenderSections: BlenderPrevizSections;
  renderSafetyReport: RenderSafetyReport;
  hasArtistEdits?: boolean;
}

export interface CompiledSceneFlowPackage {
  version: '2.0.0';
  sceneNumber: number;
  sceneCode: string; // SC001..SC135
  act: string;
  era: string;
  pages: string;
  slugline: string;
  title: string;
  editorialLens: EditorialLens;
  scenePacingMode: ScenePacingMode;
  flowMode: FlowGenerationMode;
  hasCustomFountainBeats: boolean;
  hasDirectorOverrides: boolean;
  hasCustomDirectorCuts: boolean;
  roadmap: ChronologicalSceneRoadmap;
  activeIngredientsUsed: FlowIngredientSpec[];
  totalCuts: number;
  estimatedEditorialDurationSec: number;
  rawCuts: TheatricalCutDescriptor[];
  shots: CompiledFlowShot[];
  sceneBubbles: PromptBubble[];
  hasSceneBubbleEdits?: boolean;
  combinedFlowScenePrompt: string;
  combinedBlenderScenePrompt: string;
  sceneSafetySummary: DualCompiledScenePrompts['sceneSafetySummary'];
}

export interface GlobalFilmFlowSummary {
  version: '2.0.0';
  totalScenes: number;
  totalFilmCuts: number;
  averageCutsPerScene: number;
  minCutsInAnyScene: number;
  maxCutsInAnyScene: number;
  cutCountByScene: Record<number, number>;
  triggerDistribution: Record<FilmLanguageTriggerId, number>;
}

function preserveLeadingCase(matched: string, replacement: string): string {
  if (!matched || !replacement) return replacement;
  const first = matched[0];
  if (first >= 'A' && first <= 'Z') {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

const CONTRACTION_EXPANSIONS: Array<[RegExp, string]> = [
  [/\bhe's\s+got\b/gi, 'he has got'],
  [/\bshe's\s+got\b/gi, 'she has got'],
  [/\bit's\s+got\b/gi, 'it has got'],
  [/\bthat's\s+got\b/gi, 'that has got'],
  [/\bwho's\s+got\b/gi, 'who has got'],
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
  [/\bwhere's\b/gi, 'where is'],
  [/\bhow's\b/gi, 'how is'],
  [/\bnobody's\b/gi, 'nobody is'],
  [/\beverybody's\b/gi, 'everybody is'],
  [/\bsomebody's\b/gi, 'somebody is'],
  [/\bnothing's\b/gi, 'nothing is'],
  [/\beverything's\b/gi, 'everything is'],
  [/\bhe's\b/gi, 'he is'],
  [/\bshe's\b/gi, 'she is'],
];

const SUFFIX_CONTRACTION_EXPANSIONS: Array<[RegExp, string]> = [
  [/\bI'm\b/g, 'I am'],
  [/\bi'm\b/g, 'I am'],
  [/(\b[A-Za-z]+)n't\b/g, '$1 not'],
  [/(\b[A-Za-z]+)'re\b/g, '$1 are'],
  [/(\b[A-Za-z]+)'ve\b/g, '$1 have'],
  [/(\b[A-Za-z]+)'ll\b/g, '$1 will'],
  [/(\b[A-Za-z]+)'d\b/g, '$1 would'],
];

/**
 * Strips all code/JSON/Python syntax characters (`{`, `}`, `[`, `]`, backticks)
 * so Flow never interprets prompt tokens as structured code blocks.
 */
export function sanitizeFlowNaturalProse(raw: string): string {
  return raw
    .replace(/\[object Object\]/gi, '')
    .replace(/[{}\[\]`]/g, '')
    .replace(/\b(?:undefined|NaN)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sanitizes spoken dialogue for Flow's `AUDIO:` slot, expanding contractions and removing
 * 100% of double and single quotation marks (`"` and `'`) and curly quotes.
 */
export function sanitizeSpokenDialogueForFlowAudio(rawLine: string): string {
  let text = rawLine
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .trim();

  for (const [pattern, replacement] of CONTRACTION_EXPANSIONS) {
    text = text.replace(pattern, (matched) => preserveLeadingCase(matched, replacement));
  }
  for (const [pattern, replacement] of SUFFIX_CONTRACTION_EXPANSIONS) {
    text = text.replace(pattern, replacement);
  }

  text = text
    .replace(/["'“”‘’{}\[\]`]/g, '')
    .replace(/\s+--\s+/g, ', ')
    .replace(/--/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

function resolveCharacterIngredientForCut(
  cut: TheatricalCutDescriptor,
  roadmap: ChronologicalSceneRoadmap,
): FlowIngredientSpec | null {
  if (!cut.includeCharacterInFrame) {
    return null;
  }

  if (cut.characterHandleOverride) {
    const byHandle = roadmap.characterIngredients.find(
      (c) => c.handle === cut.characterHandleOverride,
    );
    if (byHandle) {
      return byHandle;
    }
  }

  if (!cut.primarySpeakerId) {
    return null;
  }

  const spk = cut.primarySpeakerId.toLowerCase();
  const direct = roadmap.characterIngredients.find(
    (c) =>
      c.speakerId?.toLowerCase() === spk ||
      c.characterKey?.toLowerCase() === spk ||
      (spk === 'freddie' && c.characterKey?.startsWith('freddie_')) ||
      (spk === 'lenny' && c.characterKey?.startsWith('lenny_')) ||
      (spk === 'cat' && c.characterKey?.startsWith('flores_cat')),
  );
  if (direct) {
    return direct;
  }
  return roadmap.characterIngredients[0] ?? null;
}

function resolveSceneAndPropIngredientsForCut(
  cut: TheatricalCutDescriptor,
  roadmap: ChronologicalSceneRoadmap,
): FlowIngredientSpec[] {
  let roomIngredient = roadmap.primarySceneIngredient;
  if (cut.roomRefOverride) {
    const matchedSub =
      [roadmap.primarySceneIngredient, ...roadmap.subRoomSceneIngredients].find(
        (r) => r.refId === cut.roomRefOverride,
      ) ?? resolveSceneRoomIngredient(cut.roomRefOverride);
    roomIngredient = matchedSub;
  }

  const out: FlowIngredientSpec[] = [roomIngredient];

  if (cut.propRefHint) {
    const matchedProp =
      roadmap.propIngredients.find((p) => p.refId === cut.propRefHint) ??
      (cut.propRefHint === 'prop-callen-10th-watch-01' && cut.sceneNumber < 28
        ? null
        : resolvePropIngredient(cut.propRefHint, 0));
    if (matchedProp && matchedProp.handle !== roomIngredient.handle) {
      out.push(matchedProp);
    }
  }

  // Strictly enforce at most 2 scene/prop ingredients so (0..1 char) + (1..2 scene/prop) <= 3 total
  return out.slice(0, 2);
}

function resolveSpeakerDisplayName(
  speakerId: string | null,
  charIngredient: FlowIngredientSpec | null,
  roadmap: ChronologicalSceneRoadmap,
): string {
  if (speakerId && VOICE_PROFILES[speakerId]) {
    return VOICE_PROFILES[speakerId].displayName.replace(/["'“”‘’]/g, '');
  }
  if (charIngredient) {
    return charIngredient.label.split('—')[0].trim().replace(/["'“”‘’]/g, '');
  }
  const matched = roadmap.characterIngredients.find((c) => c.speakerId === speakerId);
  if (matched) {
    return matched.label.split('—')[0].trim().replace(/["'“”‘’]/g, '');
  }
  return 'Freddie Flores';
}

function extractEraYearLabel(era: string): string {
  const m = /\b(19\d{2})\b/.exec(era);
  return m ? m[1] : '1981';
}

function applyCustomFlowPromptToFiveSlots(
  customRaw: string,
  fallbackSlots: FlowFiveSlotBreakdown,
): FlowFiveSlotBreakdown {
  const lines = customRaw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let cam: string | null = null;
  let ing: string | null = null;
  let act: string | null = null;
  let sty: string | null = null;
  let aud: string | null = null;
  const freeLines: string[] = [];

  for (const line of lines) {
    if (/^CAMERA\s*:/i.test(line)) {
      cam = sanitizeFlowNaturalProse(`CAMERA: ${line.replace(/^CAMERA\s*:\s*/i, '')}`);
    } else if (/^INGREDIENTS\s*:/i.test(line)) {
      ing = sanitizeFlowNaturalProse(`INGREDIENTS: ${line.replace(/^INGREDIENTS\s*:\s*/i, '')}`);
    } else if (/^ACTION\b[^:]*:/i.test(line)) {
      act = sanitizeFlowNaturalProse(
        `ACTION (15s REAL-TIME 1.0x): ${line.replace(/^ACTION\b[^:]*:\s*/i, '')}`,
      );
    } else if (/^STYLE\b[^:]*:/i.test(line)) {
      sty = sanitizeFlowNaturalProse(
        `STYLE & CONTINUITY LOCK: ${line.replace(/^STYLE\b[^:]*:\s*/i, '')}`,
      );
    } else if (/^AUDIO\s*:/i.test(line)) {
      const rawAudioBody = line.replace(/^AUDIO\s*:\s*/i, '');
      aud = sanitizeFlowNaturalProse(
        `AUDIO: ${sanitizeSpokenDialogueForFlowAudio(rawAudioBody)}`,
      ).replace(/["'“”‘’]/g, '');
    } else {
      freeLines.push(line);
    }
  }

  if (!cam && !ing && !act && !sty && !aud && freeLines.length > 0) {
    const joined = sanitizeFlowNaturalProse(freeLines.join(' '));
    act = sanitizeFlowNaturalProse(
      `ACTION (15s REAL-TIME 1.0x): Continuous 15.0-second take at natural 1.0x real-time motion speed. ${joined}`,
    );
  }

  return {
    cameraLine: cam ?? fallbackSlots.cameraLine,
    ingredientsLine: ing ?? fallbackSlots.ingredientsLine,
    actionLine: act ?? fallbackSlots.actionLine,
    styleContinuityLine: sty ?? fallbackSlots.styleContinuityLine,
    audioLine: aud ?? fallbackSlots.audioLine,
  };
}

export function compileSceneFlowPackage(
  sceneNumber: number,
  options: {
    flowMode?: FlowGenerationMode;
    customFountainBeats?: ScriptBeatSpec[];
    customDirectorCuts?: TheatricalCutDescriptor[];
    customScene?: (typeof SCREENPLAY_135_SCENES)[number];
    customRoadmap?: ChronologicalSceneRoadmap;
    visualStylePreset?: VisualStylePresetId;
    customStyleNotes?: string;
    cameraLockPreset?: CameraLockPresetId;
    isCustomProject?: boolean;
    includeRoadmapIngredients?: boolean;
    triggerOptions?: import('./filmLanguageTriggers').DecomposeSceneTriggerOptions;
    sceneBubbles?: PromptBubble[];
    shotBubblesByShotId?: Record<string, PromptBubble[]>;
    sceneBubbleDirtyByScene?: Record<number, boolean>;
    shotBubbleDirtyByShotId?: Record<string, boolean>;
  } = {},
): CompiledSceneFlowPackage {
  const flowMode: FlowGenerationMode = options.flowMode ?? 'OMNI_FLASH_15S_720P';
  const roadmap = options.customRoadmap ?? resolveChronologicalSceneRoadmap(sceneNumber);
  const scene =
    options.customScene ?? SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === sceneNumber);
  if (!scene) {
    throw new Error(`Scene ${sceneNumber} not found in movie_bible_135.json (1..135).`);
  }

  const hasCustomFountainBeats = Boolean(
    options.customFountainBeats && options.customFountainBeats.length > 0,
  );
  const hasDirectorOverrides = Boolean(
    options.customDirectorCuts && options.customDirectorCuts.length > 0,
  );

  const baseCuts = hasDirectorOverrides
    ? options.customDirectorCuts!
    : decomposeSceneToTheatricalCuts(
        scene,
        options.customFountainBeats,
        options.triggerOptions,
      );

  const stylePresetSpec = getVisualStylePresetSpec(
    options.visualStylePreset ?? 'GHIBLI_1980S_2D_CEL_GOUACHE',
  );
  const cameraLockSpec = getCameraLockPresetSpec(
    options.cameraLockPreset ?? 'LOCKED_2D_MULTIPLANE',
  );
  const isCustomProject = Boolean(options.isCustomProject);

  const pad3 = String(sceneNumber).padStart(3, '0');
  const sceneCode = `SC${pad3}`;
  const eraYear = extractEraYearLabel(scene.era);

  // Normalize sequential shot numbering 1..NN on custom or auto cuts
  const cuts: TheatricalCutDescriptor[] = baseCuts.map((c, idx) => {
    const shotNumber = idx + 1;
    return {
      ...c,
      sceneNumber,
      shotNumber,
      cutId: `${sceneCode}_SHOT${String(shotNumber).padStart(2, '0')}`,
    };
  });

  const autoBaselineSceneBubbles = buildBaselineBubblesForScene({
    sceneNumber,
    slugline: scene.slugline,
    era: scene.era,
    pacingMode: cuts[0]?.scenePacingMode ?? 'STANDARD_DIALOGUE',
    combinedSceneText: `${scene.establishingBeat} ${scene.stagingActionBeat} ${scene.insertPropDetail}`,
    freddieWatchAllowed: roadmap.freddieWatchAllowed,
    isNocturnal: roadmap.isNocturnalFloresHouse,
  });

  const usedIngredientsMap = new Map<string, FlowIngredientSpec>();
  let totalEditorialSec = 0;

  const shots: CompiledFlowShot[] = cuts.map((cut) => {
    const padShot = String(cut.shotNumber).padStart(2, '0');
    const shotId = `${sceneCode}_SHOT${padShot}`;
    const dailyFilename = `${shotId}.mp4`;

    const characterIngredient = resolveCharacterIngredientForCut(cut, roadmap);
    const sceneIngredients = resolveSceneAndPropIngredientsForCut(cut, roadmap);
    const totalIngredientCount =
      (characterIngredient ? 1 : 0) + sceneIngredients.length;

    if (characterIngredient) {
      usedIngredientsMap.set(characterIngredient.handle, characterIngredient);
    }
    for (const sIng of sceneIngredients) {
      usedIngredientsMap.set(sIng.handle, sIng);
    }

    const allHandles: `@${string}`[] = [
      ...(characterIngredient ? [characterIngredient.handle] : []),
      ...sceneIngredients.map((s) => s.handle),
    ];

    const scaleLabel = sanitizeFlowNaturalProse(SHOT_SCALE_LABELS[cut.shotSize]);
    const scaleLabelWithoutMm = scaleLabel.replace(/\s*\(\d+mm\)/g, '').trim();
    const compLabel = sanitizeFlowNaturalProse(COMPOSITION_LABELS[cut.composition]);

    // 1. CAMERA slot (includes chair-free POV lock & screen-direction eyeline lock)
    const chairFreeClause = cut.isChairFreePov
      ? ' Strict chair-free POV sightline framed cleanly past any occupied seat so zero empty-chair continuity mismatch appears.'
      : '';
    const eyelineClause =
      cut.eyelineLock && characterIngredient
        ? ` Single-character screen-direction eyeline locked ${cut.eyelineLock}.`
        : '';
    const transitionClause = cut.transitionLockNote
      ? ` Editorial transition alignment: ${sanitizeFlowNaturalProse(cut.transitionLockNote)}.`
      : '';
    const cameraLine = sanitizeFlowNaturalProse(
      `CAMERA: Locked ${cut.lensMm} ${scaleLabelWithoutMm} (${compLabel}) ${cameraLockSpec.cameraStandClause}${chairFreeClause}${eyelineClause}${transitionClause}`,
    );

    // 2. INGREDIENTS slot
    const primaryRoom = sceneIngredients[0];
    const secondaryProp = sceneIngredients[1] ?? null;
    let ingredientsDesc: string;
    if (characterIngredient && secondaryProp) {
      ingredientsDesc = `${characterIngredient.handle} (${characterIngredient.visualDescriptor}) staged inside ${primaryRoom.handle} (${primaryRoom.label}) with tactile prop ${secondaryProp.handle} (${secondaryProp.visualDescriptor}).`;
    } else if (characterIngredient) {
      ingredientsDesc = `${characterIngredient.handle} (${characterIngredient.visualDescriptor}) staged inside ${primaryRoom.handle} (${primaryRoom.label}).`;
    } else if (secondaryProp) {
      ingredientsDesc = `Zero human figures in frame; tactile close-up of ${secondaryProp.handle} (${secondaryProp.visualDescriptor}) anchored inside ${primaryRoom.handle} (${primaryRoom.label}).`;
    } else {
      ingredientsDesc = `Pure architectural environment plate ${primaryRoom.handle} (${primaryRoom.label}) with zero human characters in frame.`;
    }
    const ingredientsLine = sanitizeFlowNaturalProse(`INGREDIENTS: ${ingredientsDesc}`);

    // 3. ACTION (15s REAL-TIME 1.0x) slot
    const isVoClosedMouth =
      Boolean(cut.closedMouthOnVoiceover) || cut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER;
    const microStrokeClause = cut.isDrawingOrHandInsert
      ? ' Enforce single micro-stroke choreography: one deliberate real-time hand contact and clean resting follow-through with zero frantic scribbling and zero prop snap-back.'
      : ' Enforce completed-movement physics: natural acceleration, real weight transfer, and clean resting settle.';
    const closedMouthActionClause =
      isVoClosedMouth && characterIngredient
        ? ' Visible character keeps mouth completely closed in silent non-speaking physical action throughout the take.'
        : '';
    const settleClean = sanitizeFlowNaturalProse(cut.settleBeat0to2s);
    const coreClean = sanitizeFlowNaturalProse(cut.coreActionBeat2to13s);
    const holdClean = sanitizeFlowNaturalProse(cut.landingHold13to15s);

    const actionLine = sanitizeFlowNaturalProse(
      `ACTION (15s REAL-TIME 1.0x): Continuous 15.0-second take at natural 1.0x real-time motion speed with zero slow-motion stretching. From 0.0s to 2.0s: ${settleClean} From 2.0s to 13.0s: ${coreClean}${closedMouthActionClause}${microStrokeClause} From 13.0s to 15.0s: ${holdClean}`,
    );

    // 4. STYLE & CONTINUITY LOCK slot
    const watchContinuityLock = isCustomProject
      ? ''
      : !roadmap.freddieWatchAllowed
        ? 'Freddie maintains a bare watchless left wrist with zero wristwatch prior to Scene 028;'
        : characterIngredient?.characterKey?.startsWith('freddie_')
          ? 'Freddie wears his small scratched stainless-steel wristwatch on his left wrist;'
          : '';
    const printContinuityClause = cut.painterlyNonGibberishPrintLock
      ? 'painterly non-gibberish print lock on paper, letters, folders, boards, and documents with zero readable English words;'
      : 'zero legible printed text on paper or signs;';
    const charNegative = characterIngredient
      ? `${characterIngredient.handle} lock (${characterIngredient.negativeSurfaceLock});`
      : '';
    const roomNegatives = sceneIngredients
      .map((s) => `${s.handle} lock (${s.negativeSurfaceLock})`)
      .join('; ');
    const customNotesClause =
      options.customStyleNotes && options.customStyleNotes.trim()
        ? ` ${sanitizeFlowNaturalProse(options.customStyleNotes)};`
        : '';

    const styleContinuityLine = sanitizeFlowNaturalProse(
      `STYLE & CONTINUITY LOCK: ${stylePresetSpec.stylePromptClause}, authentic ${eraYear} period color palette.${customNotesClause} ${watchContinuityLock} ${charNegative} ${roomNegatives}; ${printContinuityClause}`,
    );

    // 5. AUDIO slot (strictly ZERO " and ZERO ' quotation marks; `(V.O.)` emits `No spoken dialogue`!)
    const rawVoiceoverText =
      cut.voiceoverEditorialLine ??
      (isVoClosedMouth && cut.spokenLine ? cut.spokenLine : null);
    const voiceoverEditorialLine = rawVoiceoverText
      ? sanitizeSpokenDialogueForFlowAudio(rawVoiceoverText)
      : null;
    const voiceoverSpeakerName = voiceoverEditorialLine
      ? sanitizeSpokenDialogueForFlowAudio(
          resolveSpeakerDisplayName(
            cut.voiceoverSpeakerId ?? cut.primarySpeakerId ?? 'freddie',
            characterIngredient,
            roadmap,
          ),
        )
      : null;

    const hasOnscreenSpoken =
      !isVoClosedMouth &&
      cut.speechMode === SpeechMode.ONSCREEN_LIP_SYNC &&
      Boolean(cut.spokenLine && cut.spokenLine.trim());
    const sanitizedSpoken = hasOnscreenSpoken
      ? sanitizeSpokenDialogueForFlowAudio(cut.spokenLine!)
      : null;
    const speakerName = hasOnscreenSpoken
      ? sanitizeSpokenDialogueForFlowAudio(
          resolveSpeakerDisplayName(cut.primarySpeakerId, characterIngredient, roadmap),
        )
      : null;

    let audioBody: string;
    if (hasOnscreenSpoken && sanitizedSpoken && speakerName) {
      audioBody = `Diegetic ${eraYear} room tone and subtle natural foley only. No background musical score. ${speakerName} says: ${sanitizedSpoken}`;
    } else if (isVoClosedMouth && voiceoverEditorialLine) {
      audioBody = `Diegetic ${eraYear} room tone and subtle natural foley only. No background musical score. No spoken dialogue, visible mouths remain closed while inner voiceover is reserved for Premiere A2.`;
    } else {
      audioBody = `Diegetic ${eraYear} room tone and subtle natural foley only. No background musical score. No spoken dialogue, mouths remain closed with zero unprompted vocal sighs.`;
    }
    const audioLine = sanitizeFlowNaturalProse(`AUDIO: ${audioBody}`).replace(/["'“”‘’]/g, '');

    const defaultSlots: FlowFiveSlotBreakdown = {
      cameraLine,
      ingredientsLine,
      actionLine,
      styleContinuityLine,
      audioLine,
    };

    const slots: FlowFiveSlotBreakdown =
      cut.customFlowPromptText && cut.customFlowPromptText.trim().length > 0
        ? applyCustomFlowPromptToFiveSlots(cut.customFlowPromptText, defaultSlots)
        : defaultSlots;

    const flowPrompt = [
      slots.cameraLine,
      slots.ingredientsLine,
      slots.actionLine,
      slots.styleContinuityLine,
      slots.audioLine,
    ].join('\n');

    let veoBase8sPrompt: string | null = null;
    let veoExtend7sPrompt: string | null = null;
    if (flowMode === 'VEO_31_8S_EXTEND') {
      veoBase8sPrompt = [
        cameraLine,
        ingredientsLine,
        sanitizeFlowNaturalProse(
          `ACTION (8s VEO 3.1 BASE AT 1.0x REAL-TIME): First 8.0 seconds at natural 1.0x speed. From 0.0s to 2.0s: ${settleClean} From 2.0s to 8.0s: ${coreClean}${closedMouthActionClause}`,
        ),
        styleContinuityLine,
        audioLine,
      ].join('\n');

      veoExtend7sPrompt = sanitizeFlowNaturalProse(
        `VEO 3.1 EXTEND (+7.0s TO 15.0s AT 1.0x REAL-TIME): Continue locked ${cut.lensMm} 2D multiplane cel frame seamlessly from 8.0s to 15.0s with zero camera drift or background shift. Complete follow-through (${microStrokeClause.trim()}) and settle into ${holdClean} Diegetic ${eraYear} room tone only with zero musical score and mouths closed after final spoken syllable.`,
      ).replace(/["'“”‘’]/g, '');
    }

    const inFrame24 = 12;
    const desiredFrames = Math.max(36, Math.min(324, Math.round(cut.editorialDurationSec * 24)));
    const outFrame24 = Math.min(348, inFrame24 + desiredFrames);
    const editorialFrames24 = outFrame24 - inFrame24;
    const editorialDurationSec = Number((editorialFrames24 / 24).toFixed(4));
    totalEditorialSec += editorialDurationSec;

    const triggerId: FilmLanguageTriggerId =
      cut.triggerId ?? 'STD_1_VO_ACTION_EXPANSION';
    const shotPurpose =
      cut.shotPurpose && cut.shotPurpose.trim().length > 0
        ? cut.shotPurpose.trim()
        : 'THEATRICAL_COVERAGE_BEAT';

    const hasShotEdits = Boolean(
      options.shotBubbleDirtyByShotId?.[shotId] ||
        (options.shotBubblesByShotId?.[shotId] &&
          options.shotBubblesByShotId[shotId].length > 0),
    );
    const hasSceneEdits = Boolean(
      options.sceneBubbleDirtyByScene?.[sceneNumber] ||
        (options.sceneBubbles && options.sceneBubbles.length > 0),
    );

    const shotSpecificBubbles =
      cut.bubbles && cut.bubbles.length > 0
        ? cut.bubbles
        : hasShotEdits
          ? options.shotBubblesByShotId?.[shotId]
          : undefined;

    let mergedSceneOverlayBubbles: PromptBubble[] | undefined;
    if (!shotSpecificBubbles && hasSceneEdits && options.sceneBubbles) {
      const shotBaseline = buildBaselineBubblesForShot({
        sceneNumber,
        slugline: scene.slugline,
        era: scene.era,
        visualStylePreset: options.visualStylePreset ?? 'GHIBLI_1980S_2D_CEL_GOUACHE',
        cameraLockPreset: options.cameraLockPreset ?? 'LOCKED_2D_MULTIPLANE',
        pacingMode: cut.scenePacingMode,
        lensMm: cut.lensMm,
        speechMode: cut.speechMode,
        closedMouthOnVoiceover: isVoClosedMouth,
        isChairFreePov: cut.isChairFreePov,
        painterlyNonGibberishPrintLock: Boolean(cut.painterlyNonGibberishPrintLock),
        freddieWatchAllowed: roadmap.freddieWatchAllowed,
        hasFreddieInShot: Boolean(characterIngredient?.characterKey?.startsWith('freddie_')),
        characterHandle: characterIngredient?.handle ?? null,
        sceneHandles: sceneIngredients.map((s) => s.handle),
        combinedSceneText: `${cut.title} ${settleClean} ${coreClean}`,
        isNocturnal: roadmap.isNocturnalFloresHouse,
      });
      const sceneBubbleMap = new Map(options.sceneBubbles.map((b) => [b.id, b]));
      const removedBaselineIds = new Set(
        autoBaselineSceneBubbles
          .filter((b) => !sceneBubbleMap.has(b.id))
          .map((b) => b.id),
      );
      const merged: PromptBubble[] = [];
      const seenIds = new Set<string>();
      for (const b of shotBaseline) {
        if (removedBaselineIds.has(b.id)) continue;
        const nextB = sceneBubbleMap.get(b.id) ?? b;
        merged.push(nextB);
        seenIds.add(nextB.id);
      }
      for (const sb of options.sceneBubbles) {
        if (!seenIds.has(sb.id)) {
          merged.push(sb);
          seenIds.add(sb.id);
        }
      }
      mergedSceneOverlayBubbles = merged;
    }

    const ensembleCastLabels = roadmap.characterIngredients
      .filter((c) => c.handle !== characterIngredient?.handle)
      .map((c) => c.label.split('—')[0].trim());

    const dualResult = compileDualShotPrompts({
      shotId,
      sceneNumber,
      shotNumber: cut.shotNumber,
      title: cut.title,
      slugline: scene.slugline,
      era: scene.era,
      locationName: primaryRoom.label,
      visualStylePreset: options.visualStylePreset ?? 'GHIBLI_1980S_2D_CEL_GOUACHE',
      cameraLockPreset: options.cameraLockPreset ?? 'LOCKED_2D_MULTIPLANE',
      customStyleNotes: options.customStyleNotes,
      flowMode,
      durationSec: editorialDurationSec,
      lensMm: cut.lensMm,
      shotScaleLabel: SHOT_SCALE_LABELS[cut.shotSize],
      compositionLabel: COMPOSITION_LABELS[cut.composition],
      trackRole: cut.trackRole,
      characterHandle: characterIngredient?.handle ?? null,
      characterLabel: characterIngredient?.label ?? null,
      characterVisualDescriptor: characterIngredient?.visualDescriptor ?? null,
      sceneHandles: sceneIngredients.map((s) => s.handle),
      sceneLabels: sceneIngredients.map((s) => s.label),
      ensembleCastLabels:
        allHandles.length >= 3 || roadmap.characterIngredients.length >= 3
          ? ensembleCastLabels
          : undefined,
      settleBeat0to2s: settleClean,
      coreActionBeat2to13s: coreClean,
      landingHold13to15s: holdClean,
      speechMode: cut.speechMode,
      speakerDisplayName: speakerName ?? (voiceoverSpeakerName ?? null),
      spokenDialogue: sanitizedSpoken ?? cut.spokenLine ?? null,
      dialogueTone: cut.dialogueTone ?? null,
      closedMouthOnVoiceover: isVoClosedMouth,
      voiceoverEditorialLine,
      isChairFreePov: cut.isChairFreePov,
      painterlyNonGibberishPrintLock: Boolean(cut.painterlyNonGibberishPrintLock),
      eyelineLock: cut.eyelineLock ?? null,
      freddieWatchAllowed: roadmap.freddieWatchAllowed,
      hasFreddieInShot: Boolean(characterIngredient?.characterKey?.startsWith('freddie_')),
      isNocturnal: roadmap.isNocturnalFloresHouse,
      pacingMode: cut.scenePacingMode,
      bubbles: shotSpecificBubbles ?? mergedSceneOverlayBubbles,
      hasArtistEdits: hasShotEdits || hasSceneEdits,
    });

    return {
      sceneNumber,
      shotNumber: cut.shotNumber,
      shotId,
      legacyCutCode: cut.legacyCutCode,
      dailyFilename,
      title: cut.title,
      role: cut.role,
      trackRole: cut.trackRole,
      lensMm: cut.lensMm,
      shotScale: cut.shotSize,
      shotScaleLabel: SHOT_SCALE_LABELS[cut.shotSize],
      compositionLabel: COMPOSITION_LABELS[cut.composition],
      editorialLens: cut.editorialLens,
      scenePacingMode: cut.scenePacingMode,
      triggerId,
      triggerLabel: FILM_LANGUAGE_TRIGGER_LABELS[triggerId],
      shotPurpose,
      closedMouthOnVoiceover: isVoClosedMouth,
      voiceoverEditorialLine,
      voiceoverSpeakerName,
      painterlyNonGibberishPrintLock: Boolean(cut.painterlyNonGibberishPrintLock),
      eyelineLock: cut.eyelineLock ?? null,
      transitionLockNote: cut.transitionLockNote ?? null,
      isDirectorOverride: Boolean(cut.isDirectorOverride),
      customFlowPromptText: cut.customFlowPromptText ?? null,
      characterIngredient,
      sceneIngredients,
      totalIngredientCount,
      allHandles,
      flowMode,
      slots,
      flowPrompt,
      veoBase8sPrompt,
      veoExtend7sPrompt,
      dailyTotalFrames24: 360,
      inFrame24,
      outFrame24,
      editorialFrames24,
      editorialDurationSec,
      handleHeadFrames24: inFrame24,
      handleTailFrames24: 360 - outFrame24,
      speechMode: cut.speechMode,
      speakerDisplayName: speakerName,
      sanitizedSpokenDialogue: sanitizedSpoken,
      screenplayBeatRef: cut.screenplayBeatRef,
      bubbles: dualResult.bubbles,
      compiledFlowPrompt: dualResult.compiledFlowPrompt,
      compiledBlenderPrompt: dualResult.compiledBlenderPrompt,
      blenderSections: dualResult.blenderSections,
      renderSafetyReport: dualResult.renderSafetyReport,
      hasArtistEdits: hasShotEdits,
    };
  });

  const editorialLens = shots[0]?.editorialLens ?? 'JUNO';
  const scenePacingMode = shots[0]?.scenePacingMode ?? 'STANDARD_DIALOGUE';

  if (options.includeRoadmapIngredients) {
    for (const rIng of roadmap.allSceneIngredients) {
      if (!usedIngredientsMap.has(rIng.handle)) {
        usedIngredientsMap.set(rIng.handle, rIng);
      }
    }
  }

  const hasExplicitSceneDirty = Boolean(options.sceneBubbleDirtyByScene?.[sceneNumber]);
  const sceneBubbles =
    hasExplicitSceneDirty && Array.isArray(options.sceneBubbles)
      ? options.sceneBubbles
      : options.sceneBubbles && options.sceneBubbles.length > 0
        ? options.sceneBubbles
        : scene.bubbles && scene.bubbles.length > 0
          ? scene.bubbles
          : autoBaselineSceneBubbles;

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
    `RENDER-SAFE GOOGLE FLOW SCENE PACK — ${sceneCode} (${scene.slugline})`,
    `Title: ${scene.title} · Era: ${scene.era} · Shots: ${shots.length} · Safe: ${safeShots}/${shots.length}`,
    '',
    ...shots.flatMap((sh) => [`=== ${sh.shotId} ===`, sh.compiledFlowPrompt, '']),
  ].join('\n');

  const combinedBlenderScenePrompt = [
    `BLENDER + HIGGSFIELD 3D PREVIZ SCENE PACK — ${sceneCode} (${scene.slugline})`,
    `FPS: 24.000 NDF · Shots: ${shots.length} · Low-Poly Greybox + Mannequin Rigs`,
    '',
    ...shots.flatMap((sh) => [
      `=== ${sh.shotId} [3D PREVIZ] ===`,
      sh.compiledBlenderPrompt,
      '',
    ]),
  ].join('\n');

  return {
    version: '2.0.0',
    sceneNumber,
    sceneCode,
    act: scene.act,
    era: scene.era,
    pages: scene.pages,
    slugline: scene.slugline,
    title: scene.title,
    editorialLens,
    scenePacingMode,
    flowMode,
    hasCustomFountainBeats,
    hasDirectorOverrides,
    hasCustomDirectorCuts: hasDirectorOverrides,
    roadmap,
    activeIngredientsUsed: Array.from(usedIngredientsMap.values()),
    totalCuts: shots.length,
    estimatedEditorialDurationSec: Number(totalEditorialSec.toFixed(2)),
    rawCuts: cuts,
    shots,
    sceneBubbles,
    hasSceneBubbleEdits: Boolean(options.sceneBubbleDirtyByScene?.[sceneNumber]),
    combinedFlowScenePrompt,
    combinedBlenderScenePrompt,
    sceneSafetySummary: {
      totalShots: shots.length,
      safeShots,
      splitWarningsCount,
      totalAutoFixes,
      hasBlockers,
    },
  };
}

export function compileAll135SceneFlowSummary(
  customBeatsByScene: Record<number, ScriptBeatSpec[]> = {},
  customCutsByScene: Record<number, TheatricalCutDescriptor[]> = {},
): GlobalFilmFlowSummary {
  const cutCountByScene: Record<number, number> = {};
  const triggerDistribution = Object.fromEntries(
    ALL_12_FILM_LANGUAGE_TRIGGER_IDS.map((id) => [id, 0]),
  ) as Record<FilmLanguageTriggerId, number>;

  let totalFilmCuts = 0;
  let minCuts = Number.POSITIVE_INFINITY;
  let maxCuts = 0;

  for (const scene of SCREENPLAY_135_SCENES) {
    const overrideCuts = customCutsByScene[scene.sceneNumber];
    const cuts =
      overrideCuts && overrideCuts.length > 0
        ? overrideCuts
        : decomposeSceneToTheatricalCuts(
            scene,
            customBeatsByScene[scene.sceneNumber],
          );
    const cnt = cuts.length;
    cutCountByScene[scene.sceneNumber] = cnt;
    totalFilmCuts += cnt;
    if (cnt < minCuts) minCuts = cnt;
    if (cnt > maxCuts) maxCuts = cnt;

    for (const c of cuts) {
      const tid = c.triggerId ?? 'STD_1_VO_ACTION_EXPANSION';
      triggerDistribution[tid] = (triggerDistribution[tid] ?? 0) + 1;
    }
  }

  return {
    version: '2.0.0',
    totalScenes: SCREENPLAY_135_SCENES.length,
    totalFilmCuts,
    averageCutsPerScene: Number((totalFilmCuts / SCREENPLAY_135_SCENES.length).toFixed(1)),
    minCutsInAnyScene: minCuts,
    maxCutsInAnyScene: maxCuts,
    cutCountByScene,
    triggerDistribution,
  };
}

export function exportSceneFlowMarkdown(pkg: CompiledSceneFlowPackage): string {
  const lines: string[] = [
    `# ${pkg.sceneCode} — ${pkg.slugline}`,
    `**Title:** ${pkg.title} · **Era:** ${pkg.era} · **Act:** ${pkg.act} · **Pages:** ${pkg.pages}`,
    `**Total Theatrical Cuts:** ${pkg.totalCuts} · **Editorial Lens:** ${pkg.editorialLens} · **Pacing:** ${pkg.scenePacingMode}`,
    `**Google Flow Mode:** ${pkg.flowMode === 'OMNI_FLASH_15S_720P' ? 'Omni Flash 1.2 · Video -> Ingredients · 16:9 · 15s (1.0x) · 720p Dailies' : 'Veo 3.1 · 8s Base + 7s Extend'}`,
    '',
    `## Active Scene @Ingredients (Strictly Isolated to ${pkg.sceneCode})`,
    ...pkg.activeIngredientsUsed.map(
      (ing) =>
        `- **${ing.handle}** (${ing.kind.toUpperCase()}) — \`${ing.pdfName}\` · Page ${ing.pdfPage} — ${ing.label}`,
    ),
    '',
    `## Shot-by-Shot Google Flow Deck (${pkg.totalCuts} Cuts)`,
    '',
  ];

  for (const shot of pkg.shots) {
    lines.push(`### Shot ${String(shot.shotNumber).padStart(2, '0')} — ${shot.title}`);
    lines.push(
      `- **Trigger Purpose:** \`${shot.shotPurpose}\` (${shot.triggerLabel})`,
    );
    lines.push(
      `- **Daily Filename:** \`${shot.dailyFilename}\` · **Track:** ${shot.trackRole} · **Premiere Select:** Frame ${shot.inFrame24} -> ${shot.outFrame24} (${shot.editorialDurationSec.toFixed(2)}s)`,
    );
    if (shot.closedMouthOnVoiceover && shot.voiceoverEditorialLine) {
      lines.push(
        `- **Premiere A2 Voiceover Reference (Mouth Closed in Flow):** ${shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.): ${shot.voiceoverEditorialLine}`,
      );
    }
    lines.push(
      `- **1. Character Sheet:** ${shot.characterIngredient ? `${shot.characterIngredient.handle} (${shot.characterIngredient.pdfName} p. ${shot.characterIngredient.pdfPage})` : 'None (Pure Room / Prop Plate)'}`,
    );
    lines.push(
      `- **2. Scene / Prop Sheet(s):** ${shot.sceneIngredients.map((s) => `${s.handle} (${s.pdfName} p. ${s.pdfPage})`).join(' + ')}`,
    );
    lines.push(`- **3. Flow Prompt (${shot.totalIngredientCount}/3 @Ingredients):**`);
    lines.push('```text');
    lines.push(shot.veoBase8sPrompt ?? shot.flowPrompt);
    lines.push('```');
    if (shot.veoExtend7sPrompt) {
      lines.push('- **Veo 3.1 (+7s Extend Prompt):**');
      lines.push('```text');
      lines.push(shot.veoExtend7sPrompt);
      lines.push('```');
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function exportSceneFlowJson(pkg: CompiledSceneFlowPackage): string {
  return JSON.stringify(pkg, null, 2);
}

/**
 * Compiles a single scene (`1..N`) from any `ProjectPack` (delegating 100% unchanged to the
 * canonical Gold-Standard compiler on *The Me Inside of Me* when default style locks apply).
 */
export function compileProjectSceneFlowPackage(
  project: ProjectPack,
  sceneNumber: number,
  options: { flowMode?: FlowGenerationMode } = {},
): CompiledSceneFlowPackage {
  const isGoldStandard =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
  const hasBubbleCustomization = hasBubbleCustomizationForScene(project, sceneNumber);

  const projectSceneBubbles =
    project.scenePromptBubblesByScene?.[sceneNumber] ??
    project.scenes.find((s) => s.sceneNumber === sceneNumber)?.bubbles;

  if (
    isGoldStandard &&
    !hasBubbleCustomization &&
    project.visualStylePreset === 'GHIBLI_1980S_2D_CEL_GOUACHE' &&
    project.cameraLockPreset === 'LOCKED_2D_MULTIPLANE' &&
    !project.customStyleNotes
  ) {
    return compileSceneFlowPackage(sceneNumber, {
      flowMode: options.flowMode,
      customFountainBeats: project.customFountainBeatsByScene[sceneNumber],
      customDirectorCuts: project.sceneShotOverrides[sceneNumber],
      sceneBubbles: projectSceneBubbles,
      shotBubblesByShotId: project.shotPromptBubblesByShotId,
      sceneBubbleDirtyByScene: project.sceneBubbleDirtyByScene,
      shotBubbleDirtyByShotId: project.shotBubbleDirtyByShotId,
    });
  }

  const scene =
    project.scenes.find((s) => s.sceneNumber === sceneNumber) ?? project.scenes[0];
  if (!scene) {
    throw new Error(`Scene ${sceneNumber} not found in project '${project.projectTitle}'.`);
  }
  const roadmap = resolveProjectSceneRoadmap(project, scene.sceneNumber);

  if (isGoldStandard) {
    return compileSceneFlowPackage(scene.sceneNumber, {
      flowMode: options.flowMode,
      customScene: hasBubbleCustomization ? scene : undefined,
      customRoadmap: hasBubbleCustomization ? roadmap : undefined,
      includeRoadmapIngredients: hasBubbleCustomization,
      customFountainBeats: project.customFountainBeatsByScene[scene.sceneNumber],
      customDirectorCuts: project.sceneShotOverrides[scene.sceneNumber],
      visualStylePreset: project.visualStylePreset,
      customStyleNotes: project.customStyleNotes,
      cameraLockPreset: project.cameraLockPreset,
      sceneBubbles: projectSceneBubbles,
      shotBubblesByShotId: project.shotPromptBubblesByShotId,
      sceneBubbleDirtyByScene: project.sceneBubbleDirtyByScene,
      shotBubbleDirtyByShotId: project.shotBubbleDirtyByShotId,
    });
  }

  const physicalState = buildProjectPhysicalSceneState(project, scene.sceneNumber);
  const customLocation = project.locationsByKey[scene.locationKey];

  return compileSceneFlowPackage(scene.sceneNumber, {
    flowMode: options.flowMode,
    customScene: scene,
    customRoadmap: roadmap,
    includeRoadmapIngredients: hasBubbleCustomization,
    customFountainBeats: project.customFountainBeatsByScene[scene.sceneNumber],
    customDirectorCuts: project.sceneShotOverrides[scene.sceneNumber],
    visualStylePreset: project.visualStylePreset,
    customStyleNotes: project.customStyleNotes,
    cameraLockPreset: project.cameraLockPreset,
    isCustomProject: true,
    sceneBubbles: projectSceneBubbles,
    shotBubblesByShotId: project.shotPromptBubblesByShotId,
    sceneBubbleDirtyByScene: project.sceneBubbleDirtyByScene,
    shotBubbleDirtyByShotId: project.shotBubbleDirtyByShotId,
    triggerOptions: {
      isCustomProject: true,
      customPhysicalState: physicalState,
      customLocation,
      customCharactersByKey: project.charactersByKey,
      customSaySeeProps: project.customTriggerProps.map((p) => ({
        keywords: p.keywords,
        label: p.label,
        propRef: p.propId,
      })),
    },
  });
}

/**
 * Computes global film cut & 12-Trigger telemetry across all scenes `1..N` of any `ProjectPack`.
 */
export function compileProjectFlowSummary(project: ProjectPack): GlobalFilmFlowSummary {
  const isGoldStandard =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
  if (isGoldStandard) {
    return compileAll135SceneFlowSummary(
      project.customFountainBeatsByScene,
      project.sceneShotOverrides,
    );
  }

  const cutCountByScene: Record<number, number> = {};
  const triggerDistribution = Object.fromEntries(
    ALL_12_FILM_LANGUAGE_TRIGGER_IDS.map((id) => [id, 0]),
  ) as Record<FilmLanguageTriggerId, number>;

  let totalFilmCuts = 0;
  let minCuts = Number.POSITIVE_INFINITY;
  let maxCuts = 0;

  for (const scene of project.scenes) {
    const overrideCuts = project.sceneShotOverrides[scene.sceneNumber];
    const cuts =
      overrideCuts && overrideCuts.length > 0
        ? overrideCuts
        : decomposeSceneToTheatricalCuts(
            scene,
            project.customFountainBeatsByScene[scene.sceneNumber],
            {
              isCustomProject: true,
              customPhysicalState: buildProjectPhysicalSceneState(project, scene.sceneNumber),
              customLocation: project.locationsByKey[scene.locationKey],
              customCharactersByKey: project.charactersByKey,
              customSaySeeProps: project.customTriggerProps.map((p) => ({
                keywords: p.keywords,
                label: p.label,
                propRef: p.propId,
              })),
            },
          );
    const cnt = cuts.length;
    cutCountByScene[scene.sceneNumber] = cnt;
    totalFilmCuts += cnt;
    if (cnt < minCuts) minCuts = cnt;
    if (cnt > maxCuts) maxCuts = cnt;

    for (const c of cuts) {
      const tid = c.triggerId ?? 'STD_1_VO_ACTION_EXPANSION';
      triggerDistribution[tid] = (triggerDistribution[tid] ?? 0) + 1;
    }
  }

  const sceneTotal = Math.max(1, project.scenes.length);
  return {
    version: '2.0.0',
    totalScenes: project.scenes.length,
    totalFilmCuts,
    averageCutsPerScene: Number((totalFilmCuts / sceneTotal).toFixed(1)),
    minCutsInAnyScene: Number.isFinite(minCuts) ? minCuts : 0,
    maxCutsInAnyScene: maxCuts,
    cutCountByScene,
    triggerDistribution,
  };
}

/**
 * 1-Click "Whole Scene as One Combined Prompt" compiler (`v2.1.0+`).
 * Formats an entire scene (`1..N`)—including any user-added or edited custom shots—into one
 * clean, self-contained Master Scene Flow Prompt with Scene Header, Consolidated `@Ingredients`
 * Manifest, and sequential `SHOT 01` .. `SHOT NN` 5-Slot `@Handle` Flow Blueprints.
 */
export function compileCombinedSceneFlowPrompt(
  projectOrPkg: ProjectPack | CompiledSceneFlowPackage,
  sceneNumber?: number,
  options: {
    flowMode?: FlowGenerationMode;
    projectTitle?: string;
    visualStyleLabel?: string;
    cameraLockLabel?: string;
  } = {},
): string {
  const isProject = 'projectId' in projectOrPkg;
  const pkg: CompiledSceneFlowPackage = isProject
    ? compileProjectSceneFlowPackage(projectOrPkg, sceneNumber ?? 1, {
        flowMode: options.flowMode,
      })
    : projectOrPkg;

  const projectTitle = isProject
    ? projectOrPkg.projectTitle
    : (options.projectTitle ?? 'The Me Inside of Me');
  const styleLabel = isProject
    ? getVisualStylePresetSpec(projectOrPkg.visualStylePreset).label
    : (options.visualStyleLabel ??
      getVisualStylePresetSpec('GHIBLI_1980S_2D_CEL_GOUACHE').label);
  const cameraLabel = isProject
    ? getCameraLockPresetSpec(projectOrPkg.cameraLockPreset).label
    : (options.cameraLockLabel ?? getCameraLockPresetSpec('LOCKED_2D_MULTIPLANE').label);

  const flowModeBanner =
    pkg.flowMode === 'OMNI_FLASH_15S_720P'
      ? 'Google Flow · Omni Flash 1.2 · Video -> Ingredients · 16:9 · 15.0s (1.0x Real-Time) · 720p Dailies'
      : 'Google Flow · Veo 3.1 · 8.0s Base + 7.0s Seamless Extend · 16:9 · 720p Dailies';

  const lines: string[] = [
    `WHOLE-SCENE GOOGLE FLOW MASTER PROMPT — ${projectTitle.toUpperCase()}`,
    `SCENE: ${pkg.sceneCode} (Scene ${pkg.sceneNumber}) — ${pkg.slugline}`,
    `TITLE & ERA: ${pkg.title} · ${pkg.era} · ${pkg.act} · ${pkg.pages}`,
    `VISUAL STYLE LOCK: ${styleLabel}`,
    `CAMERA STAND LOCK: ${cameraLabel}`,
    `FLOW GENERATION MODE: ${flowModeBanner}`,
    `TOTAL THEATRICAL SHOTS IN SCENE: ${pkg.totalCuts} (${pkg.estimatedEditorialDurationSec.toFixed(1)}s Premiere 24fps Editorial Select Duration)`,
    '',
    `CONSOLIDATED SCENE @INGREDIENTS MANIFEST (${pkg.activeIngredientsUsed.length} Active Sheets for ${pkg.sceneCode}):`,
    ...pkg.activeIngredientsUsed.map(
      (ing, i) =>
        `${String(i + 1).padStart(2, '0')}. ${ing.handle} (${ing.kind.toUpperCase()}) — ${ing.pdfName} · Page ${ing.pdfPage} — ${ing.label}`,
    ),
    '',
    `SEQUENTIAL SHOT-BY-SHOT 5-SLOT GOOGLE FLOW BLUEPRINTS (SHOT 01 TO SHOT ${String(pkg.totalCuts).padStart(2, '0')}):`,
    '',
  ];

  for (const shot of pkg.shots) {
    const padShot = String(shot.shotNumber).padStart(2, '0');
    const customTag = shot.isDirectorOverride ? ' · CUSTOM DIRECTOR SHOT' : '';
    lines.push(
      `=== SHOT ${padShot} (${shot.dailyFilename}) — ${shot.title}${customTag} ===`,
    );
    lines.push(
      `PURPOSE & TIMING: ${shot.shotPurpose} (${shot.triggerLabel}) · Track ${shot.trackRole} · Premiere 24fps Frames ${shot.inFrame24}-${shot.outFrame24} (${shot.editorialDurationSec.toFixed(2)}s) · Attach ${shot.allHandles.join(' ')}`,
    );
    if (shot.closedMouthOnVoiceover && shot.voiceoverEditorialLine) {
      lines.push(
        `PREMIERE A2 VOICEOVER REFERENCE (KEEP MOUTH CLOSED IN FLOW): ${shot.voiceoverSpeakerName ?? 'Narrator'} VO: ${shot.voiceoverEditorialLine}`,
      );
    }
    lines.push(
      shot.veoBase8sPrompt ??
        (pkg.hasSceneBubbleEdits || shot.hasArtistEdits ? shot.compiledFlowPrompt : shot.flowPrompt),
    );
    if (shot.veoExtend7sPrompt) {
      lines.push(shot.veoExtend7sPrompt);
    }
    lines.push('');
  }

  return lines.join('\n');
}
