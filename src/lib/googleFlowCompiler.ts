// SPDX-License-Identifier: Apache-2.0
import {
  SCREENPLAY_135_SCENES,
  type EditorialLens,
  type ScenePacingMode,
  type ScriptBeatSpec,
} from './movieBibleData';
import { ShotScale, SpeechMode, VOICE_PROFILES } from './pipelineRules';
import {
  buildPopulationLockClause,
  buildTurnaroundAntiCloningClause,
  isPetCharacter,
  prefixCharacterNamesWithGenderAge,
  resolveCharacterGenderAgeProfile,
  resolveShotVisiblePopulation,
  rewriteBareHandInsertMentions,
  stripOffscreenMentionClauses,
  stripZeroPersonLipAndVisibleCharPhrases,
} from './characterIdentityRegistry';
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
  CompositionType,
  FILM_LANGUAGE_TRIGGER_LABELS,
  type FilmLanguageTriggerId,
  SHOT_SCALE_LABELS,
  type TheatricalCutDescriptor,
  type TheatricalCutRole,
  decomposeSceneToTheatricalCuts,
} from './shotDecisionEngine';
import {
  type CameraLockPresetId,
  type FlowMasterSheetRecord,
  type LinkedReferencePlateRecord,
  type ManualSlotPlateLink,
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
  type CutMatchedShotTiming,
  type SixShotBatchRange,
  applyTrajectoryDoorAndPropContinuity,
  buildBaselineBubblesForScene,
  buildBaselineBubblesForShot,
  buildCopyTimePlateHeaderLine,
  cleanCompleteSentenceClause,
  compileDualShotPrompts,
  computeCutMatchedDurationTiming,
  computeSixShotBatchRanges,
  countWords,
  formatDurationSecCompact,
  handleToImagePlateFilename,
  sanitizeQuoteFreeDialogue,
  splitSpokenDialogueForWordCap,
  stripPlateFilenamesAndHandlesFromProse,
  stripUiEllipses,
  toWholeCutSeconds,
} from '../services/dualPromptCompiler';
import {
  parseSceneLightingClock,
  resolveShotFlowReferenceSlots,
} from '../services/flowMasterSheetEngine';
import {
  detectCoPresentCharactersInShot,
  isHeroVehicleSubject,
  isInteriorVehicleCabinShot,
} from '../services/plateAutoMatcher';
import {
  assignSceneMasterCameraPoolAndTimeline,
  buildBlenderSceneStageSpec,
  formatFrameWindowLabel,
  normalizeWorldLocationIdentity,
} from '../services/blenderPrevizCompiler';
import {
  classifyShotFlowVideoInputMode,
  compileLockedFrame0MotionOnlyFlowPrompt,
  lookupCanonicalBibleTransitionRole,
  resolveSpeakingCharacterVoiceCarryover,
} from './stagecraft/craftStageProductionEngine';
import type {
  FlowAssignedVoiceLockRecord,
  FlowVideoInputMode,
  LockedShotStageRecord,
  StageFrameApprovalTier,
  TwoShotNaturalTransitionBridge,
} from './stagecraft/stageTypes';
import type {
  BlenderCamId,
  BlenderCameraRigMode,
  BlenderPrevizSections,
  BlenderSceneStageSpec,
  BoundFlowReferenceSlot,
  DialogueDeliveryType,
  DualCompiledScenePrompts,
  FlowSlotTargetAngle,
  LightingClock,
  PromptBubble,
  RenderSafetyReport,
  ShotDialogueLine,
  ShotPlainStagingGuide,
  StudioPromptMode,
  VoiceoverFlowMode,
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
  shotId: string; // e.g. SC001_SH01
  legacyCutCode: string;
  dailyFilename: string; // e.g. SC001_SH01.mp4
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
  customBlenderPromptText: string | null;
  hasPromptOverrideEdits?: boolean;
  lightingClock: LightingClock;
  flowReferenceSlots: BoundFlowReferenceSlot[];
  stagingGuide: ShotPlainStagingGuide;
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
  // Premiere Pro / OTIO 24fps Dailies timing: Cut Duration + 2.0s handles (1.0s lead-in + 1.0s lead-out)
  leadInSec: number;
  leadOutSec: number;
  dailyTotalDurationSec: number;
  dailyTotalFrames24: number;
  inFrame24: number;
  outFrame24: number;
  editorialFrames24: number;
  editorialDurationSec: number;
  handleHeadFrames24: number;
  handleTailFrames24: number;
  speechMode: SpeechMode;
  voFlowMode: VoiceoverFlowMode;
  deliveryType: DialogueDeliveryType;
  dialogueLines: ShotDialogueLine[];
  hasDialogueEdits?: boolean;
  veoExtendSpokenContinuation: string | null;
  speakerDisplayName: string | null;
  sanitizedSpokenDialogue: string | null;
  screenplayBeatRef: string;
  // Phase 1 & 2 Dual Compiler & Cascading Prompt Bubbles
  bubbles: PromptBubble[];
  compiledFlowPrompt: string;
  plainDirectionPrompt: string;
  compiledBlenderPrompt: string;
  blenderSections: BlenderPrevizSections;
  canonicalFocalMm: number;
  blenderCamId: BlenderCamId;
  isReusedCam: boolean;
  reusedCamFromShotId: string | null;
  sceneTimelineStartFrame24: number;
  sceneTimelineEndFrame24: number;
  renderSafetyReport: RenderSafetyReport;
  hasArtistEdits?: boolean;
  // Carbon v2.3 StageCraft Frame-0, 2-Shot Threshold Transition Bridge & Voice-Lock Carryover
  stageFrameTier?: StageFrameApprovalTier;
  flowInputMode?: FlowVideoInputMode;
  transitionBridge?: TwoShotNaturalTransitionBridge | null;
  transitionBridgeRole?: 'departure' | 'arrival' | null;
  flowVoiceCarryoverHandles?: `@${string}`[];
  assignedFlowVoicePresetName?: string | null;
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
  lightingClock: LightingClock;
  editorialLens: EditorialLens;
  scenePacingMode: ScenePacingMode;
  flowMode: FlowGenerationMode;
  voFlowMode: VoiceoverFlowMode;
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
  sixShotBatches: SixShotBatchRange[];
  blenderSceneStage: BlenderSceneStageSpec;
  deduplicatedFlowScenePacket: string;
  standaloneFlowQueueList: string;
  deduplicatedBlenderScenePacket: string;
  combinedFlowScenePrompt: string;
  combinedBlenderScenePrompt: string;
  includeFlowAgentCollectionDirective: boolean;
  flowAgentCollectionDirectiveLine: string;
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

  // Rule B: Never attach an off-screen (O.S.) or (V.O.) human @Character plate to an empty/POV/cat-only shot
  const isEmptyOrPovComp =
    cut.composition === CompositionType.EMPTY_THRESHOLD_PILLOW ||
    cut.composition === CompositionType.POV_EYELINE ||
    cut.composition === CompositionType.DISTANT_LANDSCAPE;
  const isCatCue =
    cut.primarySpeakerId?.toLowerCase() === 'cat' ||
    /\b(?:cat\s+walk|calico\s+cat|housecat|tabby)\b/i.test(
      `${cut.title} ${cut.settleBeat0to2s} ${cut.coreActionBeat2to13s}`,
    );
  if (isCatCue) {
    if (cut.characterHandleOverride) {
      const overridePet = roadmap.characterIngredients.find(
        (c) =>
          c.handle === cut.characterHandleOverride &&
          isPetCharacter({ characterKey: c.characterKey, handle: c.handle, label: c.label }),
      );
      if (overridePet) return overridePet;
    }
    const catIng = roadmap.characterIngredients.find((c) =>
      isPetCharacter({ characterKey: c.characterKey, handle: c.handle, label: c.label }),
    );
    if (catIng) return catIng;
  }
  if (
    isEmptyOrPovComp &&
    !isCatCue &&
    (cut.deliveryType === 'offscreen_os' ||
      cut.deliveryType === 'voiceover_vo' ||
      cut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER)
  ) {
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
      (spk === 'cat' && c.characterKey?.startsWith('flores_cat')) ||
      (spk === 'tilda' && /matilda|tilda/i.test(`${c.characterKey ?? ''} ${c.label}`)) ||
      (spk === 'matilda' && /matilda|tilda/i.test(`${c.characterKey ?? ''} ${c.label}`)) ||
      (spk === 'mama' && /irene/i.test(`${c.characterKey ?? ''} ${c.label}`)) ||
      (spk === 'papa' && /jose/i.test(`${c.characterKey ?? ''} ${c.label}`)) ||
      new RegExp(`\\b${spk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(
        `${c.label.split('—')[0]} ${c.handle.replace(/^@/, '').replace(/_/g, ' ')}`,
      ),
  );
  if (direct) {
    return direct;
  }
  if (spk === 'ensemble' || roadmap.characterIngredients.length === 1) {
    return roadmap.characterIngredients[0] ?? null;
  }
  return null;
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
  timing?: CutMatchedShotTiming,
): FlowFiveSlotBreakdown {
  const tGenLabel = timing ? `${formatDurationSecCompact(timing.dailyTotalDurationSec)}s` : 'cut-matched';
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
        `ACTION (${tGenLabel} REAL-TIME 1.0x): ${line.replace(/^ACTION\b[^:]*:\s*/i, '')}`,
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
      `ACTION (${tGenLabel} REAL-TIME 1.0x): Continuous ${tGenLabel} take at natural 1.0x real-time motion speed. ${joined}`,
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

function resolveHandleForSpeaker(
  speakerIdOrName: string | null | undefined,
  roadmap: ChronologicalSceneRoadmap,
): `@${string}` | undefined {
  if (!speakerIdOrName) return undefined;
  const norm = speakerIdOrName.toLowerCase().trim();
  const firstToken = norm.split(/[\s—-]+/)[0] ?? norm;
  const matched = roadmap.characterIngredients.find((c) => {
    const spk = c.speakerId?.toLowerCase() ?? '';
    const key = c.characterKey?.toLowerCase() ?? '';
    const lbl = c.label.toLowerCase();
    return (
      spk === norm ||
      spk === firstToken ||
      key === norm ||
      key.startsWith(`${firstToken}_`) ||
      lbl.startsWith(firstToken)
    );
  });
  return matched?.handle;
}

interface HydratedDialogueCutEntry {
  cut: TheatricalCutDescriptor;
  hasDialogueEdits: boolean;
  veoBaseOverrideText: string | null;
  veoExtendContinuationText: string | null;
}

function hydrateAndSplitDialogueCutsForMode(params: {
  baseCuts: TheatricalCutDescriptor[];
  sceneNumber: number;
  sceneCode: string;
  roadmap: ChronologicalSceneRoadmap;
  flowMode: FlowGenerationMode;
  shotDialogueByShotId?: Record<string, ShotDialogueLine[]>;
  shotDialogueDirtyByShotId?: Record<string, boolean>;
}): HydratedDialogueCutEntry[] {
  const {
    baseCuts,
    sceneNumber,
    sceneCode,
    roadmap,
    flowMode,
    shotDialogueByShotId,
    shotDialogueDirtyByShotId,
  } = params;
  const maxClipWords = flowMode === 'VEO_31_8S_EXTEND' ? 14 : 30;
  const expanded: HydratedDialogueCutEntry[] = [];

  baseCuts.forEach((rawCut, idx) => {
    const canonicalNumber = idx + 1;
    const padNum = String(canonicalNumber).padStart(2, '0');
    const canonicalShotId = `${sceneCode}_SH${padNum}`;
    const legacyShotId = `${sceneCode}_SHOT${padNum}`;
    const hasCustomOverride = Boolean(
      shotDialogueDirtyByShotId?.[canonicalShotId] ||
        shotDialogueDirtyByShotId?.[legacyShotId] ||
        (shotDialogueByShotId &&
          (Object.prototype.hasOwnProperty.call(shotDialogueByShotId, canonicalShotId) ||
            Object.prototype.hasOwnProperty.call(shotDialogueByShotId, legacyShotId))),
    );
    const customLines =
      shotDialogueByShotId?.[canonicalShotId] ?? shotDialogueByShotId?.[legacyShotId];

    if (hasCustomOverride && Array.isArray(customLines)) {
      const nonEmptyLines = customLines.filter((l) => l.text.trim().length > 0);
      if (nonEmptyLines.length === 0) {
        expanded.push({
          cut: {
            ...rawCut,
            speechMode: SpeechMode.NONE,
            deliveryType: 'silent',
            closedMouthOnVoiceover: false,
            spokenLine: null,
            voiceoverEditorialLine: null,
            dialogueLines: [],
          },
          hasDialogueEdits: true,
          veoBaseOverrideText: null,
          veoExtendContinuationText: null,
        });
        return;
      }

      const first = nonEmptyLines[0];
      const delivery: ShotDialogueLine['deliveryType'] = first.deliveryType ?? 'onscreen';
      const combinedRaw = nonEmptyLines.map((l) => l.text.trim()).join(' ');
      const cleaned = sanitizeQuoteFreeDialogue(combinedRaw).cleaned;
      const resolvedHandle =
        first.speakerHandle ?? resolveHandleForSpeaker(first.speaker, roadmap);
      const segments =
        countWords(cleaned) > maxClipWords
          ? splitSpokenDialogueForWordCap(cleaned, maxClipWords)
          : [cleaned];

      segments.forEach((segText, segIdx) => {
        const partSuffix = segments.length > 1 ? ` (Part ${segIdx + 1}/${segments.length})` : '';
        const segWords = countWords(segText);
        const estDur = toWholeCutSeconds(
          Math.max(4, Math.min(flowMode === 'VEO_31_8S_EXTEND' ? 8 : 12, segWords / 2.4 + 1.5)),
          2,
          13,
        );
        const lineObj: ShotDialogueLine = {
          id: `${canonicalShotId}-edit-${segIdx + 1}`,
          speaker: first.speaker || 'Character',
          speakerHandle: resolvedHandle,
          parenthetical: first.parenthetical,
          text: segText,
          deliveryType: delivery,
        };
        expanded.push({
          cut: {
            ...rawCut,
            title: `${rawCut.title.replace(/\s*\(Part\s+\d+\/\d+\)$/i, '')}${partSuffix}`,
            editorialDurationSec: segments.length > 1 ? estDur : rawCut.editorialDurationSec,
            deliveryType: delivery,
            dialogueParenthetical: first.parenthetical ?? null,
            dialogueTone: first.parenthetical ?? rawCut.dialogueTone ?? null,
            speechMode:
              delivery === 'voiceover_vo'
                ? SpeechMode.OFFSCREEN_VOICEOVER
                : SpeechMode.ONSCREEN_LIP_SYNC,
            closedMouthOnVoiceover: delivery === 'voiceover_vo',
            spokenLine: delivery === 'voiceover_vo' ? null : segText,
            voiceoverEditorialLine: delivery === 'voiceover_vo' ? segText : null,
            dialogueLines: [lineObj],
          },
          hasDialogueEdits: true,
          veoBaseOverrideText: null,
          veoExtendContinuationText: null,
        });
      });
      return;
    }

    // Canonical cut hydration
    const delivery: DialogueDeliveryType =
      rawCut.deliveryType ??
      (rawCut.closedMouthOnVoiceover || rawCut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER
        ? 'voiceover_vo'
        : rawCut.spokenLine?.trim()
          ? 'onscreen'
          : 'silent');

    const charIng = resolveCharacterIngredientForCut(rawCut, roadmap);
    const spkDisplay = resolveSpeakerDisplayName(
      delivery === 'voiceover_vo'
        ? (rawCut.voiceoverSpeakerId ?? rawCut.primarySpeakerId ?? 'freddie')
        : rawCut.primarySpeakerId,
      charIng,
      roadmap,
    );
    const spkHandle =
      (delivery === 'onscreen' ? charIng?.handle : undefined) ??
      resolveHandleForSpeaker(
        delivery === 'voiceover_vo'
          ? (rawCut.voiceoverSpeakerId ?? rawCut.primarySpeakerId ?? spkDisplay)
          : (rawCut.primarySpeakerId ?? spkDisplay),
        roadmap,
      );

    const rawText =
      delivery === 'voiceover_vo'
        ? (rawCut.voiceoverEditorialLine ?? rawCut.spokenLine ?? '')
        : (rawCut.spokenLine ?? '');
    const cleanedCanonical = rawText ? sanitizeQuoteFreeDialogue(rawText).cleaned : '';

    const hydratedLines: ShotDialogueLine[] =
      rawCut.dialogueLines && rawCut.dialogueLines.length > 0
        ? rawCut.dialogueLines.map((l) => ({
            ...l,
            speaker:
              l.speaker === l.speaker.toUpperCase() && spkDisplay
                ? spkDisplay
                : l.speaker,
            speakerHandle: l.speakerHandle ?? spkHandle,
            text: sanitizeQuoteFreeDialogue(l.text).cleaned,
          }))
        : delivery !== 'silent' && cleanedCanonical
          ? [
              {
                id: `${sceneCode}-DLG-${canonicalNumber}`,
                speaker: spkDisplay,
                speakerHandle: spkHandle,
                parenthetical: rawCut.dialogueParenthetical ?? rawCut.dialogueTone ?? undefined,
                text: cleanedCanonical,
                deliveryType: delivery,
              },
            ]
          : [];

    let veoBaseOverrideText: string | null = null;
    let veoExtendContinuationText: string | null = null;
    if (
      flowMode === 'VEO_31_8S_EXTEND' &&
      cleanedCanonical &&
      countWords(cleanedCanonical) > 14
    ) {
      const veoParts = splitSpokenDialogueForWordCap(cleanedCanonical, 14);
      if (veoParts.length > 1) {
        veoBaseOverrideText = veoParts[0];
        veoExtendContinuationText = veoParts.slice(1).join(' ');
      }
    }

    expanded.push({
      cut: {
        ...rawCut,
        sceneNumber,
        deliveryType: delivery,
        dialogueLines: hydratedLines,
      },
      hasDialogueEdits: false,
      veoBaseOverrideText,
      veoExtendContinuationText,
    });
  });

  return expanded.map((entry, idx) => {
    const shotNumber = idx + 1;
    return {
      ...entry,
      cut: {
        ...entry.cut,
        sceneNumber,
        shotNumber,
        cutId: `${sceneCode}_SH${String(shotNumber).padStart(2, '0')}`,
      },
    };
  });
}

export function buildFlowAgentCollectionDirectiveLine(params: {
  sceneCode: string;
  slugline: string;
  startShotNumber: number;
  endShotNumber: number;
}): string {
  const startPad = String(Math.max(1, params.startShotNumber)).padStart(2, '0');
  const endPad = String(Math.max(params.startShotNumber, params.endShotNumber)).padStart(2, '0');
  const cleanSlug = params.slugline.replace(/"/g, "'").trim();
  return `After generating the clips above, rename each generated video ${params.sceneCode}_SH${startPad} through ${params.sceneCode}_SH${endPad} in chronological order and group them into Collection "${params.sceneCode} — ${cleanSlug}".`;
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
    voFlowMode?: VoiceoverFlowMode;
    shotDialogueByShotId?: Record<string, ShotDialogueLine[]>;
    shotDialogueDirtyByShotId?: Record<string, boolean>;
    includeFlowAgentCollectionDirective?: boolean;
    includePlateHandlesOnCopy?: boolean;
    flowMasterSheetsById?: Record<string, FlowMasterSheetRecord>;
    linkedPlatesById?: Record<string, LinkedReferencePlateRecord>;
    shotManualSlotLinksByShotId?: Record<string, Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>>;
    sceneManualSlotLinksByScene?: Record<number, Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>>;
    shotSlotTargetAnglesByShotId?: Record<string, Partial<Record<1 | 2 | 3, FlowSlotTargetAngle>>>;
    customFlowPromptByShotId?: Record<string, string>;
    customBlenderPromptByShotId?: Record<string, string>;
    sharedSceneNumbers?: number[];
    lockedStageShotsByShotId?: Record<string, LockedShotStageRecord>;
    twoShotTransitionBridgesByShotId?: Record<string, TwoShotNaturalTransitionBridge>;
    flowVoiceLocksByGroup?: Record<string, FlowAssignedVoiceLockRecord>;
    isGoldStandardProject?: boolean;
  } = {},
): CompiledSceneFlowPackage {
  const flowMode: FlowGenerationMode = options.flowMode ?? 'OMNI_FLASH_15S_720P';
  const voFlowMode: VoiceoverFlowMode = options.voFlowMode ?? 'nle_track';
  const includeFlowAgentCollectionDirective =
    options.includeFlowAgentCollectionDirective !== false;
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
  const sceneLightingClock = parseSceneLightingClock(
    scene.slugline,
    scene.era,
    roadmap.isNocturnalFloresHouse,
  );

  const hydratedEntries = hydrateAndSplitDialogueCutsForMode({
    baseCuts,
    sceneNumber,
    sceneCode,
    roadmap,
    flowMode,
    shotDialogueByShotId: options.shotDialogueByShotId,
    shotDialogueDirtyByShotId: options.shotDialogueDirtyByShotId,
  });
  const cuts: TheatricalCutDescriptor[] = hydratedEntries.map((e) => e.cut);

  const autoBaselineSceneBubbles = buildBaselineBubblesForScene({
    sceneNumber,
    slugline: scene.slugline,
    era: scene.era,
    pacingMode: cuts[0]?.scenePacingMode ?? 'STANDARD_DIALOGUE',
    combinedSceneText: `${scene.establishingBeat} ${scene.stagingActionBeat} ${scene.insertPropDetail}`,
    freddieWatchAllowed: roadmap.freddieWatchAllowed,
    isNocturnal: roadmap.isNocturnalFloresHouse,
  });

  const worldIdentity = normalizeWorldLocationIdentity(
    roadmap.primarySceneIngredient.handle,
    roadmap.primarySceneIngredient.label,
  );
  const worldLightingLabel =
    sceneLightingClock === 'NIGHT'
      ? 'NIGHT · 2400K practical lamp + 6500K moon fill'
      : sceneLightingClock === 'DUSK'
        ? 'DUSK · 3000K amber sun raking + cool interior fill'
        : `DAY · 3800K ${eraYear} sun portal`;

  const resolvedSharedSceneNumbers =
    options.sharedSceneNumbers && options.sharedSceneNumbers.length > 0
      ? options.sharedSceneNumbers
      : !isCustomProject
        ? SCREENPLAY_135_SCENES.filter((s) => s.locationKey === scene.locationKey).map(
            (s) => s.sceneNumber,
          )
        : [sceneNumber];

  const prePoolInputs = hydratedEntries.map((hydratedEntry) => {
    const cut = hydratedEntry.cut;
    const padShot = String(cut.shotNumber).padStart(2, '0');
    const shotId = `${sceneCode}_SH${padShot}`;
    const legacyShotId = `${sceneCode}_SHOT${padShot}`;
    const shotTimingPre = computeCutMatchedDurationTiming(
      cut.editorialDurationSec,
      cut.totalDurationSec,
    );
    const editorialDurationSec = shotTimingPre.editorialDurationSec;
    const shotCharIng = resolveCharacterIngredientForCut(cut, roadmap);
    const shotBubblesList =
      cut.bubbles && cut.bubbles.length > 0
        ? cut.bubbles
        : (options.shotBubblesByShotId?.[shotId] ??
          options.shotBubblesByShotId?.[legacyShotId] ??
          autoBaselineSceneBubbles);
    const activeRigBubble = shotBubblesList.find(
      (b) => b.blenderCameraRig && b.blenderCameraRig !== 'tripod_locked',
    );
    const rigMode: BlenderCameraRigMode =
      activeRigBubble?.blenderCameraRig ?? 'tripod_locked';

    return {
      shotId,
      shotNumber: cut.shotNumber,
      title: cut.title,
      lensMm: cut.lensMm,
      shotScaleLabel: SHOT_SCALE_LABELS[cut.shotSize],
      compositionLabel: COMPOSITION_LABELS[cut.composition],
      rigMode,
      eyelineLock: cut.eyelineLock ?? null,
      editorialDurationSec,
      isChairFreePov: cut.isChairFreePov,
      characterHandle: shotCharIng?.handle ?? null,
      trackRole: cut.trackRole,
    };
  });

  const sceneCameraPoolResult = assignSceneMasterCameraPoolAndTimeline(prePoolInputs);
  const cameraAssignmentByShotId = new Map(
    sceneCameraPoolResult.assignments.map((a) => [a.shotId, a]),
  );

  const usedIngredientsMap = new Map<string, FlowIngredientSpec>();
  let totalEditorialSec = 0;

  const shots: CompiledFlowShot[] = hydratedEntries.map((hydratedEntry) => {
    const {
      cut,
      hasDialogueEdits,
      veoBaseOverrideText,
      veoExtendContinuationText,
    } = hydratedEntry;
    const padShot = String(cut.shotNumber).padStart(2, '0');
    const shotId = `${sceneCode}_SH${padShot}`;
    const legacyShotId = `${sceneCode}_SHOT${padShot}`;
    const dailyFilename = `${shotId}.mp4`;

    const characterIngredient = resolveCharacterIngredientForCut(cut, roadmap);
    const sceneIngredients = resolveSceneAndPropIngredientsForCut(cut, roadmap);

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

    const scaleLabel = stripUiEllipses(sanitizeFlowNaturalProse(SHOT_SCALE_LABELS[cut.shotSize]));
    const scaleLabelWithoutMm = scaleLabel.replace(/\s*\(\d+mm\)/g, '').trim();
    const compLabel = stripUiEllipses(sanitizeFlowNaturalProse(COMPOSITION_LABELS[cut.composition]));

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
    const cameraLine = stripUiEllipses(
      sanitizeFlowNaturalProse(
        `CAMERA: Locked ${cut.lensMm} ${scaleLabelWithoutMm} (${compLabel}) ${cameraLockSpec.cameraStandClause}${chairFreeClause}${eyelineClause}${transitionClause}`,
      ),
    );

    // Pre-compute visible population for the 5-slot direct Flow prompt (Rules A, C, D + Gender/Age lock)
    const isVoClosedMouth =
      Boolean(cut.closedMouthOnVoiceover) || cut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER;
    const deliveryType: DialogueDeliveryType =
      cut.deliveryType ??
      (isVoClosedMouth
        ? 'voiceover_vo'
        : cut.spokenLine?.trim()
          ? 'onscreen'
          : 'silent');
    const shotDialogueLines: ShotDialogueLine[] = cut.dialogueLines ?? [];
    const firstDialogueLine = shotDialogueLines[0];

    let settleClean = cleanCompleteSentenceClause(sanitizeFlowNaturalProse(cut.settleBeat0to2s), true);
    let coreClean = cleanCompleteSentenceClause(sanitizeFlowNaturalProse(cut.coreActionBeat2to13s), true);
    let holdClean = cleanCompleteSentenceClause(sanitizeFlowNaturalProse(cut.landingHold13to15s), true);

    const primaryRoadmapHuman =
      roadmap.characterIngredients.find(
        (c) => !isPetCharacter({ characterKey: c.characterKey, handle: c.handle, label: c.label }),
      ) ?? null;

    const rawSlotPopulation = resolveShotVisiblePopulation({
      title: cut.title,
      shotScaleLabel: scaleLabel,
      compositionLabel: compLabel,
      actionText: `${settleClean} ${coreClean} ${holdClean}`,
      isDrawingOrHandInsert: Boolean(cut.isDrawingOrHandInsert),
      hasSpokenOnscreen:
        deliveryType === 'onscreen' &&
        Boolean((firstDialogueLine?.text ?? cut.spokenLine ?? '').trim()),
      characterHandle: characterIngredient?.handle ?? null,
      characterLabel: characterIngredient?.label ?? null,
      characterKey: characterIngredient?.characterKey ?? null,
      fallbackHandOwner: primaryRoadmapHuman
        ? {
            handle: null,
            label: primaryRoadmapHuman.label,
            characterKey: primaryRoadmapHuman.characterKey,
          }
        : null,
    });

    // 2. INGREDIENTS slot (with explicit gender/age prefix on human characters)
    const primaryRoom = sceneIngredients[0];
    const secondaryProp = sceneIngredients[1] ?? null;
    const charProfileForIng = characterIngredient
      ? resolveCharacterGenderAgeProfile({
          characterKey: characterIngredient.characterKey,
          handle: characterIngredient.handle,
          label: characterIngredient.label,
        })
      : null;
    const charGenderPrefixForIng =
      charProfileForIng && !charProfileForIng.isPet
        ? `${charProfileForIng.genderAgeTag} `
        : '';
    let ingredientsDesc: string;
    if (characterIngredient && secondaryProp) {
      ingredientsDesc = `${charGenderPrefixForIng}${characterIngredient.handle} (${characterIngredient.visualDescriptor}) staged inside ${primaryRoom.handle} (${primaryRoom.label}) with tactile prop ${secondaryProp.handle} (${secondaryProp.visualDescriptor}).`;
    } else if (characterIngredient) {
      ingredientsDesc = `${charGenderPrefixForIng}${characterIngredient.handle} (${characterIngredient.visualDescriptor}) staged inside ${primaryRoom.handle} (${primaryRoom.label}).`;
    } else if (secondaryProp) {
      ingredientsDesc = rawSlotPopulation.isHandOnlyInsert && rawSlotPopulation.handOwner
        ? `Hand-insert close-up (${rawSlotPopulation.handOwner.profile.handAnatomyTag}) with tactile ${secondaryProp.handle} (${secondaryProp.visualDescriptor}) anchored inside ${primaryRoom.handle} (${primaryRoom.label}).`
        : `Completely unpopulated frame with zero human figures; tactile close-up of ${secondaryProp.handle} (${secondaryProp.visualDescriptor}) anchored inside ${primaryRoom.handle} (${primaryRoom.label}).`;
    } else {
      ingredientsDesc = `Pure architectural environment plate ${primaryRoom.handle} (${primaryRoom.label}) with completely unpopulated frame and zero human characters.`;
    }
    const ingredientsLine = stripUiEllipses(
      sanitizeFlowNaturalProse(`INGREDIENTS: ${ingredientsDesc}`),
    );

    // 3. ACTION (15s REAL-TIME 1.0x) slot (Rule A + explicit gender/age & hand anatomy tags)
    if (rawSlotPopulation.visibleHumanCount === 0) {
      settleClean = stripZeroPersonLipAndVisibleCharPhrases(settleClean);
      coreClean = stripZeroPersonLipAndVisibleCharPhrases(coreClean);
      holdClean = stripZeroPersonLipAndVisibleCharPhrases(holdClean);
    } else if (rawSlotPopulation.isHandOnlyInsert && rawSlotPopulation.handOwner) {
      const handTag = rawSlotPopulation.handOwner.profile.handAnatomyTag;
      const ownerName = rawSlotPopulation.handOwner.displayName;
      settleClean = stripZeroPersonLipAndVisibleCharPhrases(
        rewriteBareHandInsertMentions(settleClean, handTag, ownerName),
      );
      coreClean = stripZeroPersonLipAndVisibleCharPhrases(
        rewriteBareHandInsertMentions(coreClean, handTag, ownerName),
      );
      holdClean = stripZeroPersonLipAndVisibleCharPhrases(
        rewriteBareHandInsertMentions(holdClean, handTag, ownerName),
      );
    } else if (rawSlotPopulation.visibleHumanCount >= 1) {
      settleClean = prefixCharacterNamesWithGenderAge(settleClean, rawSlotPopulation.visibleHumans);
      coreClean = prefixCharacterNamesWithGenderAge(coreClean, rawSlotPopulation.visibleHumans);
      holdClean = prefixCharacterNamesWithGenderAge(holdClean, rawSlotPopulation.visibleHumans);
      const firstHuman = rawSlotPopulation.visibleHumans[0];
      if (firstHuman && !firstHuman.profile.isPet) {
        settleClean = rewriteBareHandInsertMentions(
          settleClean,
          firstHuman.profile.handAnatomyTag,
          firstHuman.displayName,
        );
        coreClean = rewriteBareHandInsertMentions(
          coreClean,
          firstHuman.profile.handAnatomyTag,
          firstHuman.displayName,
        );
        holdClean = rewriteBareHandInsertMentions(
          holdClean,
          firstHuman.profile.handAnatomyTag,
          firstHuman.displayName,
        );
      }
    }

    const slotSubjectTag =
      rawSlotPopulation.visibleHumans[0] && !rawSlotPopulation.visibleHumans[0].profile.isPet
        ? `${rawSlotPopulation.visibleHumans[0].profile.genderAgeTag} ${rawSlotPopulation.visibleHumans[0].displayName}`
        : charProfileForIng && !charProfileForIng.isPet && characterIngredient
          ? `${charProfileForIng.genderAgeTag} ${characterIngredient.label.split('—')[0].trim()}`
          : null;
    const slotContinuity = applyTrajectoryDoorAndPropContinuity({
      settle: settleClean,
      core: coreClean,
      hold: holdClean,
      slugline: scene.slugline,
      title: cut.title,
      locationLabel: primaryRoom?.label ?? null,
      activePropLabel: secondaryProp?.label ?? null,
      eyelineLock: cut.eyelineLock ?? null,
      visibleHumanCount: rawSlotPopulation.visibleHumanCount,
      isHandOnlyInsert: rawSlotPopulation.isHandOnlyInsert,
      subjectTag: slotSubjectTag,
    });
    settleClean = slotContinuity.settle;
    coreClean = slotContinuity.core;
    holdClean = slotContinuity.hold;

    const microStrokeClause =
      cut.isDrawingOrHandInsert && rawSlotPopulation.visibleHumanCount > 0
        ? ' Enforce single micro-stroke choreography: one deliberate real-time hand contact and clean resting follow-through with zero frantic scribbling and zero prop snap-back.'
        : rawSlotPopulation.visibleHumanCount === 0
          ? ' Enforce crisp resting architectural and prop register with grounded gravity physics and zero floating drift.'
          : ' Enforce completed-movement physics: natural acceleration, real weight transfer, and clean resting settle.';
    const vocalSpeakerForAction =
      slotSubjectTag ??
      sanitizeFlowNaturalProse(
        firstDialogueLine?.speaker ??
          resolveSpeakerDisplayName(cut.primarySpeakerId, characterIngredient, roadmap),
      );
    const closedMouthActionClause =
      rawSlotPopulation.visibleHumanCount === 0
        ? ' Completely unpopulated frame with zero human presence onscreen.'
        : rawSlotPopulation.isHandOnlyInsert
          ? ''
          : deliveryType === 'vocal_nonverbal'
            ? ` ${vocalSpeakerForAction} animates mouth naturally while making the playful vocal sound, then settles into quiet composure when finished.`
            : isVoClosedMouth
              ? ' Visible character keeps mouth completely closed in silent non-speaking physical action throughout the take.'
              : '';

    const shotTiming = computeCutMatchedDurationTiming(
      cut.editorialDurationSec,
      cut.totalDurationSec,
    );
    const tEditStr = formatDurationSecCompact(shotTiming.editorialDurationSec);
    const tGenStr = formatDurationSecCompact(shotTiming.dailyTotalDurationSec);
    const coreEndStr = formatDurationSecCompact(shotTiming.coreEndSec);

    const actionLine = stripUiEllipses(
      sanitizeFlowNaturalProse(
        `ACTION (${tGenStr}s REAL-TIME 1.0x): Continuous ${tGenStr}-second take at natural 1.0x real-time motion speed (${tEditStr}s cut + 2s handles) and steady unbroken cadence. From 0s to 1s (Lead-In Handle): Quiet 1s pre-action settle holding the starting pose from Frame 0 — ${settleClean} From 1s to ${coreEndStr}s (Core Cut Action — ${tEditStr}s): ${coreClean}${closedMouthActionClause}${microStrokeClause} From ${coreEndStr}s to ${tGenStr}s (Lead-Out Handle): Clean 1s resting hold at the end pose — ${holdClean}`,
      ),
    );

    // 4. STYLE & CONTINUITY LOCK slot (Rule C POPULATION LOCK + Rule D Turnaround Anti-Cloning Guard + Door/Prop Locks)
    const hasFreddieInThisShot = rawSlotPopulation.visibleHumans.some((h) =>
      Boolean(
        h.characterKey?.startsWith('freddie_') ||
          /\bfreddie\b/i.test(`${h.handle ?? ''} ${h.displayName}`),
      ),
    );
    const watchContinuityLock =
      isCustomProject || !hasFreddieInThisShot
        ? ''
        : !roadmap.freddieWatchAllowed
          ? '17-year-old teenage male boy Freddie maintains a bare watchless left wrist with zero wristwatch prior to Scene 028;'
          : '17-year-old teenage male boy Freddie wears his small scratched stainless-steel wristwatch on his left wrist;';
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
    const rawPopLock = buildPopulationLockClause(rawSlotPopulation);
    const rawTurnaroundGuard = buildTurnaroundAntiCloningClause(
      rawSlotPopulation.attachedHumanTurnaroundHandles,
    );

    const styleContinuityLine = stripUiEllipses(
      sanitizeFlowNaturalProse(
        `STYLE & CONTINUITY LOCK: ${stylePresetSpec.stylePromptClause}, authentic ${eraYear} period color palette.${customNotesClause} ${watchContinuityLock} ${charNegative} ${roomNegatives}; ${printContinuityClause} ${slotContinuity.doorLockClause} ${slotContinuity.propLockClause} ${rawPopLock} ${rawTurnaroundGuard}`,
      ),
    );

    // 5. AUDIO slot (strictly ZERO " and ZERO ' quotation marks + Rule A zero-person lip hygiene)
    const rawVoiceoverText =
      cut.voiceoverEditorialLine ??
      (deliveryType === 'voiceover_vo'
        ? (firstDialogueLine?.text ?? cut.spokenLine ?? null)
        : null);
    const voiceoverEditorialLine = rawVoiceoverText
      ? sanitizeSpokenDialogueForFlowAudio(rawVoiceoverText)
      : null;
    const voiceoverSpeakerName = voiceoverEditorialLine
      ? sanitizeSpokenDialogueForFlowAudio(
          firstDialogueLine?.speaker ??
            resolveSpeakerDisplayName(
              cut.voiceoverSpeakerId ?? cut.primarySpeakerId ?? 'freddie',
              characterIngredient,
              roadmap,
            ),
        )
      : null;

    const hasSpokenOnOrOffscreen =
      (deliveryType === 'onscreen' ||
        deliveryType === 'offscreen_os' ||
        deliveryType === 'vocal_nonverbal') &&
      Boolean((firstDialogueLine?.text ?? cut.spokenLine ?? '').trim());
    const fullSpokenClean = hasSpokenOnOrOffscreen
      ? sanitizeSpokenDialogueForFlowAudio(firstDialogueLine?.text ?? cut.spokenLine ?? '')
      : null;
    const sanitizedSpoken =
      veoBaseOverrideText && hasSpokenOnOrOffscreen ? veoBaseOverrideText : fullSpokenClean;
    const speakerName = hasSpokenOnOrOffscreen
      ? sanitizeSpokenDialogueForFlowAudio(
          firstDialogueLine?.speaker ??
            resolveSpeakerDisplayName(cut.primarySpeakerId, characterIngredient, roadmap),
        )
      : null;
    const speakerIdentityProfile = speakerName
      ? resolveCharacterGenderAgeProfile({
          name: speakerName,
          characterKey: characterIngredient?.characterKey,
          handle: characterIngredient?.handle,
        })
      : null;
    const onscreenSpeakerWithGender =
      speakerName && speakerIdentityProfile && !speakerIdentityProfile.isPet
        ? `${speakerIdentityProfile.audioSafeGenderAgeTag} ${speakerName}`
        : speakerName;

    const hasVisibleHumanFace =
      rawSlotPopulation.visibleHumanCount > 0 && !rawSlotPopulation.isHandOnlyInsert;

    let audioLine: string;
    if (deliveryType === 'vocal_nonverbal') {
      const vocalDescRaw = sanitizeSpokenDialogueForFlowAudio(
        firstDialogueLine?.parenthetical ?? cut.dialogueTone ?? 'playful vocal sound',
      )
        .replace(/^[(\s]+|[)\s]+$/g, '')
        .trim();
      const descPhrase = vocalDescRaw
        ? `${/^[aeiou]/i.test(vocalDescRaw) ? 'an' : 'a'} ${vocalDescRaw}`
        : 'a vocal sound';
      const vocalTail = sanitizedSpoken ? ` ${sanitizedSpoken}` : '';
      audioLine =
        rawSlotPopulation.visibleHumanCount === 0
          ? 'AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.'
          : `AUDIO: Clean dry solo human voice of ${onscreenSpeakerWithGender ?? 'Character'} making ${descPhrase}${vocalTail} synced naturally to their mouth, settling into quiet silence when finished. Zero synthetic sound effects, zero other voices, and no background music.`;
    } else if (deliveryType === 'offscreen_os' && sanitizedSpoken && speakerName) {
      audioLine = hasVisibleHumanFace
        ? `AUDIO: Pure silent video output only, silent closed lips (natural closed silent lips). No spoken dialogue, zero sound effects, zero ambient foley, no background music. NLE O.S. DIALOGUE TRACK — ${speakerName.toUpperCase()} (O.S.): ${sanitizedSpoken}`
        : `AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music. NLE O.S. DIALOGUE TRACK — ${speakerName.toUpperCase()} (O.S.): ${sanitizedSpoken}`;
    } else if (deliveryType === 'onscreen' && sanitizedSpoken && onscreenSpeakerWithGender) {
      const rawTone = (firstDialogueLine?.parenthetical ?? cut.dialogueTone ?? '')
        .replace(/^[(\s]+|[)\s]+$/g, '')
        .trim();
      const toneClause = rawTone
        ? ` in ${/^[aeiou]/i.test(rawTone) ? 'an' : 'a'} ${rawTone} voice`
        : '';
      audioLine = `AUDIO: Dry isolated dialogue voice track only with zero sound effects and zero ambient foley; ${onscreenSpeakerWithGender} says${toneClause}: ${sanitizedSpoken}, no background music.`;
    } else if (deliveryType === 'voiceover_vo' && voiceoverEditorialLine) {
      if (voFlowMode === 'scratch_flow') {
        const scratchText = veoBaseOverrideText ?? voiceoverEditorialLine;
        const scratchVisualSuffix = hasVisibleHumanFace
          ? ', while onscreen character keeps silent closed lips'
          : ' over a completely unpopulated frame with zero human presence onscreen';
        audioLine = `AUDIO: Dry isolated dialogue voice track only with zero sound effects and zero ambient foley; unseen off-camera narrator ${voiceoverSpeakerName ?? 'Narrator'} says steadily: ${scratchText}${scratchVisualSuffix}, no background music.`;
      } else {
        audioLine = hasVisibleHumanFace
          ? `AUDIO: Pure silent video output only, silent closed lips (natural closed silent lips). No spoken dialogue, zero sound effects, zero ambient foley, no background music. NLE V.O. GUIDE TRACK — ${(voiceoverSpeakerName ?? 'Narrator').toUpperCase()} (V.O.): ${voiceoverEditorialLine}`
          : `AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music. NLE V.O. GUIDE TRACK — ${(voiceoverSpeakerName ?? 'Narrator').toUpperCase()} (V.O.): ${voiceoverEditorialLine}`;
      }
    } else {
      audioLine = hasVisibleHumanFace
        ? 'AUDIO: Pure silent video output only, silent closed lips (natural closed silent lips). No spoken dialogue, zero sound effects, zero ambient foley, no background music.'
        : rawSlotPopulation.isHandOnlyInsert
          ? 'AUDIO: Pure silent video output only on a hand-insert close-up with zero faces onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.'
          : 'AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.';
    }
    audioLine = audioLine.replace(/["'“”‘’\u2026]/g, '');

    const defaultSlots: FlowFiveSlotBreakdown = {
      cameraLine,
      ingredientsLine,
      actionLine,
      styleContinuityLine,
      audioLine,
    };

    const slots: FlowFiveSlotBreakdown =
      cut.customFlowPromptText && cut.customFlowPromptText.trim().length > 0
        ? applyCustomFlowPromptToFiveSlots(cut.customFlowPromptText, defaultSlots, shotTiming)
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
      if (!shotTiming.needsVeoExtend) {
        // Credit-saving Veo rule: T_gen <= 8s fits in a SINGLE base clip (veoExtend7sPrompt = null)
        veoBase8sPrompt = [
          cameraLine,
          ingredientsLine,
          sanitizeFlowNaturalProse(
            `ACTION (${tGenStr}s VEO 3.1 SINGLE-CLIP BASE AT 1.0x REAL-TIME): Continuous ${tGenStr}-second take at natural 1.0x real-time motion speed (${tEditStr}s cut + 2s handles). From 0s to 1s (Lead-In Handle): Quiet 1s pre-action settle holding the starting pose from Frame 0 — ${settleClean} From 1s to ${coreEndStr}s (Core Cut Action — ${tEditStr}s): ${coreClean}${closedMouthActionClause} From ${coreEndStr}s to ${tGenStr}s (Lead-Out Handle): Clean 1s resting hold at the end pose — ${holdClean}`,
          ),
          styleContinuityLine,
          audioLine,
        ].join('\n');
        veoExtend7sPrompt = null;
      } else {
        // T_gen > 8s: 8s base + exact remaining (T_gen - 8s) extend continuation
        const extSecStr = formatDurationSecCompact(shotTiming.veoExtendDurationSec);
        veoBase8sPrompt = [
          cameraLine,
          ingredientsLine,
          sanitizeFlowNaturalProse(
            `ACTION (8s VEO 3.1 BASE OF ${tGenStr}s AT 1.0x REAL-TIME): First 8s of ${tGenStr}-second take at natural 1.0x real-time motion speed (${tEditStr}s cut + 2s handles). From 0s to 1s (Lead-In Handle): Quiet 1s pre-action settle holding the starting pose from Frame 0 — ${settleClean} From 1s to 8s (Core Cut Action Part 1): ${coreClean}${closedMouthActionClause}`,
          ),
          styleContinuityLine,
          audioLine,
        ].join('\n');

        const extendSilentPrefix = hasVisibleHumanFace
          ? 'Pure silent video output only with closed silent lips'
          : 'Pure silent video output only on a completely unpopulated frame with zero human presence onscreen';
        const extendAudioTail = veoExtendContinuationText
          ? deliveryType === 'offscreen_os'
            ? `${extendSilentPrefix}, zero sound effects, zero ambient foley, no background music. NLE O.S. CONTINUATION: ${veoExtendContinuationText}`
            : deliveryType === 'voiceover_vo' && voFlowMode === 'scratch_flow'
              ? `Dry isolated dialogue voice track only with zero sound effects and zero ambient foley; unseen narrator ${voiceoverSpeakerName ?? 'Narrator'} finishes steadily: ${veoExtendContinuationText}${hasVisibleHumanFace ? ', while onscreen lips stay closed and silent' : ' over a completely unpopulated frame'}, no background music.`
              : deliveryType === 'voiceover_vo'
                ? `${extendSilentPrefix}, zero sound effects, zero ambient foley, no background music. NLE V.O. GUIDE CONTINUATION: ${veoExtendContinuationText}`
                : `Dry isolated dialogue voice track only with zero sound effects and zero ambient foley; ${onscreenSpeakerWithGender ?? speakerName ?? 'Speaker'} finishes speaking naturally at 1.0x pace: ${veoExtendContinuationText}, no background music.`
          : hasVisibleHumanFace
            ? 'Pure silent video output only with closed silent lips after final spoken syllable, zero sound effects, zero ambient foley, no background music.'
            : 'Pure silent video output only on a completely unpopulated frame with zero human presence onscreen, zero sound effects, zero ambient foley, no background music.';

        const remainingActionNote =
          shotTiming.coreEndSec > 8
            ? `From 8s to ${coreEndStr}s (Core Cut Action Finish): Complete follow-through (${microStrokeClause.trim()}) `
            : '';
        veoExtend7sPrompt = sanitizeFlowNaturalProse(
          `VEO 3.1 EXTEND (+${extSecStr}s TO ${tGenStr}s AT 1.0x REAL-TIME): Continue locked ${cut.lensMm} 2D multiplane cel frame seamlessly from 8s to ${tGenStr}s with zero camera drift or background shift. ${remainingActionNote}From ${coreEndStr}s to ${tGenStr}s (Lead-Out Handle): Clean 1s resting hold at the end pose — ${holdClean} ${rawPopLock} ${extendAudioTail}`,
        ).replace(/["'“”‘’]/g, '');
      }
    }

    const inFrame24 = shotTiming.inFrame24;
    const outFrame24 = shotTiming.outFrame24;
    const editorialFrames24 = shotTiming.editorialFrames24;
    const editorialDurationSec = shotTiming.editorialDurationSec;
    totalEditorialSec += editorialDurationSec;

    const triggerId: FilmLanguageTriggerId =
      cut.triggerId ?? 'STD_1_VO_ACTION_EXPANSION';
    const shotPurpose =
      cut.shotPurpose && cut.shotPurpose.trim().length > 0
        ? cut.shotPurpose.trim()
        : 'THEATRICAL_COVERAGE_BEAT';

    const shotBubblesEntry =
      options.shotBubblesByShotId?.[shotId] ?? options.shotBubblesByShotId?.[legacyShotId];
    const hasShotEdits = Boolean(
      options.shotBubbleDirtyByShotId?.[shotId] ||
        options.shotBubbleDirtyByShotId?.[legacyShotId] ||
        (shotBubblesEntry && shotBubblesEntry.length > 0),
    );
    const hasSceneEdits = Boolean(
      options.sceneBubbleDirtyByScene?.[sceneNumber] ||
        (options.sceneBubbles && options.sceneBubbles.length > 0),
    );

    const shotSpecificBubbles =
      cut.bubbles && cut.bubbles.length > 0
        ? cut.bubbles
        : hasShotEdits
          ? shotBubblesEntry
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
        deliveryType,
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

    const dialogueLinesForShot =
      cut.dialogueLines ??
      options.shotDialogueByShotId?.[shotId] ??
      options.shotDialogueByShotId?.[legacyShotId] ??
      [];
    // Pass ONLY onscreen speaker names (never spoken words inside quotes!) so mentioning
    // someone offscreen in dialogue never shoves them into the shot's Reference Sheet slots.
    const onscreenSpeakerHints = Array.from(
      new Set(
        dialogueLinesForShot
          .filter((d) => d.deliveryType === 'onscreen')
          .map((d) => d.speaker.trim())
          .filter(Boolean),
      ),
    ).join(' ');

    // Only allow a secondary co-present character on frames that physically stage human subjects
    // (NEVER on empty architectural pillows, tactile prop inserts, POV, landscapes, or cat-only cutaways).
    const isCatOnlyPrimary = Boolean(
      characterIngredient?.characterKey?.startsWith('flores_cat') ||
        (characterIngredient?.handle && /^@flores_cat/i.test(characterIngredient.handle)),
    );
    const isCharacterlessComposition =
      cut.composition === CompositionType.TACTILE_INSERT ||
      cut.composition === CompositionType.EMPTY_THRESHOLD_PILLOW ||
      cut.composition === CompositionType.POV_EYELINE ||
      cut.composition === CompositionType.DISTANT_LANDSCAPE;
    const isExplicitMultiCharacterComposition =
      cut.composition === CompositionType.TWO_SHOT ||
      cut.composition === CompositionType.OVER_THE_SHOULDER ||
      cut.composition === CompositionType.GROUP_TABLEAU;

    // Scan ONLY the shot's own onscreen visual action prose (never cut.title, never spoken dialogue quotes,
    // and strictly stripping off-screen "(O.S.)" / "(V.O.)" mentions so Rule B never attaches off-screen speakers).
    const visualActionOnlyText = stripOffscreenMentionClauses(
      `${settleClean} ${coreClean} ${holdClean}`,
    );
    const coPresentChar =
      characterIngredient && !isCatOnlyPrimary && !isCharacterlessComposition
        ? detectCoPresentCharactersInShot({
            actionText: visualActionOnlyText,
            dialogueText: onscreenSpeakerHints,
            characterIngredients: roadmap.characterIngredients,
            primaryCharacterHandle: characterIngredient.handle,
          })
        : null;

    const secondaryCharacterCandidate =
      characterIngredient !== null && !isCatOnlyPrimary && !isCharacterlessComposition
        ? coPresentChar
          ? (roadmap.characterIngredients.find((c) => c.handle === coPresentChar.handle) ?? null)
          : isExplicitMultiCharacterComposition
            ? (roadmap.characterIngredients
                .filter(
                  (c) =>
                    c.handle !== characterIngredient.handle &&
                    !c.characterKey?.startsWith('flores_cat') &&
                    !/^@flores_cat/i.test(c.handle),
                )[0] ?? null)
            : null
        : null;

    const slotTargetAngles =
      options.shotSlotTargetAnglesByShotId?.[shotId] ??
      options.shotSlotTargetAnglesByShotId?.[legacyShotId];
    const shotManualSlotLinks =
      options.shotManualSlotLinksByShotId?.[shotId] ??
      options.shotManualSlotLinksByShotId?.[legacyShotId];
    const sceneManualSlotLinks = options.sceneManualSlotLinksByScene?.[sceneNumber];

    const isSceneVehicleCabin = isInteriorVehicleCabinShot(scene.slugline, '');
    const isPortraitInsertCut = /\bframed\s+portrait\s+insert\b/i.test(cut.title);
    const sceneHeroVehicle = isSceneVehicleCabin && !isPortraitInsertCut
      ? roadmap.propIngredients.find((p) =>
          isHeroVehicleSubject(p.handle, p.label, p.visualDescriptor),
        )
      : undefined;
    const slotCandidateSceneAndProps =
      sceneHeroVehicle && !sceneIngredients.some((i) => i.handle === sceneHeroVehicle.handle)
        ? [...sceneIngredients, sceneHeroVehicle]
        : sceneIngredients;

    const { slots: flowReferenceSlots, stagingGuide } = resolveShotFlowReferenceSlots({
      sceneNumber,
      slugline: scene.slugline,
      era: scene.era,
      isNocturnalHint: roadmap.isNocturnalFloresHouse,
      shotScaleLabel: SHOT_SCALE_LABELS[cut.shotSize],
      compositionLabel: COMPOSITION_LABELS[cut.composition],
      isTactileInsert: Boolean(
        cut.composition === CompositionType.TACTILE_INSERT ||
          /Extreme\s+Close|Insert|Macro/i.test(SHOT_SCALE_LABELS[cut.shotSize]) ||
          Number.parseInt(String(cut.lensMm), 10) >= 85,
      ),
      actionText: `${settleClean} ${coreClean}`,
      primaryCharacter: characterIngredient,
      secondaryCharacter: secondaryCharacterCandidate,
      sceneAndPropIngredients: slotCandidateSceneAndProps,
      slotTargetAngles,
      availableMasterSheets: options.flowMasterSheetsById,
      linkedPlatesById: options.linkedPlatesById,
      shotManualSlotLinks,
      sceneManualSlotLinks,
    });

    // Synchronize the effective primary character strictly FROM `flowReferenceSlots` so
    // manually linked Slot 2 plates always drive the prompt's character handle, label, and continuity lock.
    const boundPrimaryCharSlot =
      flowReferenceSlots.find((s) => s.slotRole === 'character_primary_master') ?? null;
    const matchedBoundPrimaryIng = boundPrimaryCharSlot
      ? roadmap.characterIngredients.find((c) => c.handle === boundPrimaryCharSlot.handle) ?? null
      : null;
    const effectivePrimaryHandle =
      boundPrimaryCharSlot?.handle ?? characterIngredient?.handle ?? null;
    const effectivePrimaryLabel =
      matchedBoundPrimaryIng?.label ??
      boundPrimaryCharSlot?.label ??
      characterIngredient?.label ??
      null;
    const effectivePrimaryDescriptor = boundPrimaryCharSlot
      ? matchedBoundPrimaryIng?.visualDescriptor ??
        (boundPrimaryCharSlot.handle === characterIngredient?.handle
          ? characterIngredient.visualDescriptor
          : null)
      : characterIngredient?.visualDescriptor ?? null;

    const boundSlotHandleSet = new Set<string>(flowReferenceSlots.map((s) => s.handle));
    const hasFreddieInAnySlot =
      flowReferenceSlots.length > 0
        ? flowReferenceSlots.some((s) => s.handle.startsWith('@Freddie_'))
        : Boolean(characterIngredient?.characterKey?.startsWith('freddie_'));

    // Never leak auto-baseline Freddie wristwatch bubbles onto shots where Freddie is NOT bound in any slot
    if (mergedSceneOverlayBubbles && !hasFreddieInAnySlot) {
      mergedSceneOverlayBubbles = mergedSceneOverlayBubbles.filter(
        (b) =>
          b.authorityMode === 'lock_exact_prompt' ||
          !(
            b.id === 'char_freddie_watchless_pre28' ||
            b.id === 'char_freddie_scratched_watch_28plus'
          ),
      );
    }

    // Only mention overflow background cast on true multi-character ensemble tableaus (`GROUP_TABLEAU`),
    // strictly excluding every character already bound in `flowReferenceSlots` and excluding unmentioned pets.
    const ensembleCastLabels =
      effectivePrimaryHandle !== null &&
      !isCatOnlyPrimary &&
      cut.composition === CompositionType.GROUP_TABLEAU
        ? roadmap.characterIngredients
            .filter(
              (c) =>
                !boundSlotHandleSet.has(c.handle) &&
                c.handle !== effectivePrimaryHandle &&
                !c.characterKey?.startsWith('flores_cat') &&
                !/^@flores_cat/i.test(c.handle),
            )
            .map((c) => c.label.split('—')[0].trim())
        : [];

    const allHandlesWithSlots: `@${string}`[] =
      flowReferenceSlots.length > 0
        ? Array.from(new Set<`@${string}`>(flowReferenceSlots.map((s) => s.handle))).slice(0, 3)
        : allHandles.slice(0, 3);
    for (const sl of flowReferenceSlots) {
      if (!usedIngredientsMap.has(sl.handle)) {
        const matchedIng =
          roadmap.characterIngredients.find((c) => c.handle === sl.handle) ??
          (secondaryCharacterCandidate?.handle === sl.handle ? secondaryCharacterCandidate : null);
        if (matchedIng) {
          usedIngredientsMap.set(sl.handle, matchedIng);
        }
      }
    }

    const routedNonPrimaryHandles: `@${string}`[] =
      flowReferenceSlots.length > 0
        ? flowReferenceSlots
            .filter((s) => s.handle !== effectivePrimaryHandle)
            .map((s) => s.handle)
            .slice(0, effectivePrimaryHandle ? 2 : 3)
        : sceneIngredients.map((s) => s.handle);

    const effectiveSpeakerHandle =
      boundPrimaryCharSlot &&
      characterIngredient &&
      boundPrimaryCharSlot.handle !== characterIngredient.handle &&
      deliveryType === 'onscreen'
        ? boundPrimaryCharSlot.handle
        : firstDialogueLine?.speakerHandle ?? effectivePrimaryHandle;

    const boundCharacterSlotCount = flowReferenceSlots.filter(
      (s) =>
        s.slotRole === 'character_primary_master' ||
        s.slotRole === 'character_secondary_master',
    ).length;
    const effectiveCompositionLabel =
      cut.composition === CompositionType.SINGLE && boundCharacterSlotCount >= 2
        ? COMPOSITION_LABELS[CompositionType.TWO_SHOT]
        : COMPOSITION_LABELS[cut.composition];

    const camAssignment = cameraAssignmentByShotId.get(shotId);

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
      totalDurationSec: cut.totalDurationSec ?? null,
      lensMm: cut.lensMm,
      shotScaleLabel: SHOT_SCALE_LABELS[cut.shotSize],
      compositionLabel: effectiveCompositionLabel,
      trackRole: cut.trackRole,
      characterHandle: effectivePrimaryHandle,
      characterLabel: effectivePrimaryLabel,
      characterKey: matchedBoundPrimaryIng?.characterKey ?? characterIngredient?.characterKey ?? null,
      characterVisualDescriptor: effectivePrimaryDescriptor,
      isDrawingOrHandInsert: Boolean(cut.isDrawingOrHandInsert),
      fallbackHandOwner: primaryRoadmapHuman
        ? {
            handle: null,
            label: primaryRoadmapHuman.label,
            characterKey: primaryRoadmapHuman.characterKey,
          }
        : null,
      sceneHandles: routedNonPrimaryHandles,
      sceneLabels:
        flowReferenceSlots.length > 0
          ? flowReferenceSlots
              .filter(
                (s) =>
                  s.handle !== effectivePrimaryHandle &&
                  s.slotRole !== 'character_secondary_master',
              )
              .map((s) => s.label)
          : sceneIngredients.map((s) => s.label),
      ensembleCastLabels: ensembleCastLabels.length > 0 ? ensembleCastLabels : undefined,
      settleBeat0to2s: settleClean,
      coreActionBeat2to13s: coreClean,
      landingHold13to15s: holdClean,
      speechMode: cut.speechMode,
      deliveryType,
      voFlowMode,
      dialogueLines: veoBaseOverrideText
        ? shotDialogueLines.map((l, idx) =>
            idx === 0 ? { ...l, text: veoBaseOverrideText } : l,
          )
        : shotDialogueLines,
      speakerHandle: effectiveSpeakerHandle,
      speakerDisplayName: speakerName ?? (voiceoverSpeakerName ?? null),
      spokenDialogue: sanitizedSpoken ?? cut.spokenLine ?? null,
      dialogueTone: firstDialogueLine?.parenthetical ?? cut.dialogueTone ?? null,
      closedMouthOnVoiceover: isVoClosedMouth || deliveryType === 'voiceover_vo',
      voiceoverEditorialLine:
        deliveryType === 'voiceover_vo' && veoBaseOverrideText && voFlowMode === 'scratch_flow'
          ? veoBaseOverrideText
          : voiceoverEditorialLine,
      voiceoverSpeakerName,
      isChairFreePov: cut.isChairFreePov,
      painterlyNonGibberishPrintLock: Boolean(cut.painterlyNonGibberishPrintLock),
      eyelineLock: cut.eyelineLock ?? null,
      freddieWatchAllowed: roadmap.freddieWatchAllowed,
      hasFreddieInShot: hasFreddieInAnySlot,
      isNocturnal: roadmap.isNocturnalFloresHouse,
      pacingMode: cut.scenePacingMode,
      bubbles: shotSpecificBubbles ?? mergedSceneOverlayBubbles,
      hasArtistEdits: hasShotEdits || hasSceneEdits,
      flowReferenceSlots,
      stagingGuide,
      blenderCamId: camAssignment?.camId,
      canonicalFocalMm: camAssignment?.canonicalFocalMm,
      isReusedCam: camAssignment?.isReusedCam,
      reusedCamFromShotId: camAssignment?.reusedCamFromShotId,
      sceneTimelineStartFrame24: camAssignment?.sceneTimelineStartFrame24,
      sceneTimelineEndFrame24: camAssignment?.sceneTimelineEndFrame24,
      worldHandle: worldIdentity.worldHandle,
      worldCollectionName: worldIdentity.blenderCollectionName,
      worldLightingLabel,
    });

    const explicitFlowOverride =
      options.customFlowPromptByShotId?.[shotId] ??
      options.customFlowPromptByShotId?.[legacyShotId] ??
      null;
    const explicitBlenderOverride =
      options.customBlenderPromptByShotId?.[shotId] ??
      options.customBlenderPromptByShotId?.[legacyShotId] ??
      null;
    const hasPromptOverrideEdits = Boolean(
      explicitFlowOverride?.trim() ||
        explicitBlenderOverride?.trim() ||
        cut.customFlowPromptText?.trim(),
    );

    const lockedStageShot =
      options.lockedStageShotsByShotId?.[shotId] ??
      options.lockedStageShotsByShotId?.[legacyShotId];
    const stageFrameTier: StageFrameApprovalTier =
      lockedStageShot?.stageFrameTier ?? 'placeholder';
    const isBibleProject =
      options.isGoldStandardProject ?? !isCustomProject;
    const explicitBridgeCandidate =
      options.twoShotTransitionBridgesByShotId?.[shotId] ??
      lockedStageShot?.transitionBridge ??
      null;
    const modeCheck = classifyShotFlowVideoInputMode({
      shotId,
      candidateBridge: explicitBridgeCandidate,
      useCanonicalBibleRegistry: isBibleProject,
    });
    const canonicalRole = isBibleProject
      ? lookupCanonicalBibleTransitionRole(shotId)
      : null;
    const transitionBridgeRole: 'departure' | 'arrival' | null =
      modeCheck.validatedBridge
        ? 'departure'
        : canonicalRole?.role === 'arrival'
          ? 'arrival'
          : null;

    const candidateCharHandles: `@${string}`[] =
      flowReferenceSlots.length > 0
        ? flowReferenceSlots
            .filter(
              (s) =>
                s.slotRole === 'character_primary_master' ||
                s.slotRole === 'character_secondary_master',
            )
            .map((s) => s.handle)
        : effectivePrimaryHandle
          ? [effectivePrimaryHandle]
          : [];
    const voiceCarryover = resolveSpeakingCharacterVoiceCarryover({
      deliveryType,
      speakerName: speakerName ?? voiceoverSpeakerName,
      spokenText: sanitizedSpoken ?? cut.spokenLine ?? null,
      candidateCharacterHandles: candidateCharHandles,
      flowVoiceLocksByGroup: options.flowVoiceLocksByGroup,
    });

    const boundPopForFrame0 = resolveShotVisiblePopulation({
      title: cut.title,
      shotScaleLabel: SHOT_SCALE_LABELS[cut.shotSize],
      compositionLabel: effectiveCompositionLabel,
      actionText: `${settleClean} ${coreClean} ${holdClean}`,
      isDrawingOrHandInsert: Boolean(cut.isDrawingOrHandInsert),
      hasSpokenOnscreen: deliveryType === 'onscreen' && Boolean(sanitizedSpoken),
      boundSlots: flowReferenceSlots,
      characterHandle: effectivePrimaryHandle,
      characterLabel: effectivePrimaryLabel,
      characterKey: matchedBoundPrimaryIng?.characterKey ?? characterIngredient?.characterKey ?? null,
      ensembleCastLabels,
      fallbackHandOwner: primaryRoadmapHuman
        ? {
            handle: null,
            label: primaryRoadmapHuman.label,
            characterKey: primaryRoadmapHuman.characterKey,
          }
        : null,
    });
    const frame0SpeakerProfile =
      (deliveryType === 'onscreen' || deliveryType === 'vocal_nonverbal') &&
      (speakerName ?? voiceoverSpeakerName)
        ? resolveCharacterGenderAgeProfile({
            name: speakerName ?? voiceoverSpeakerName,
            handle: effectiveSpeakerHandle,
            characterKey: matchedBoundPrimaryIng?.characterKey ?? characterIngredient?.characterKey,
          })
        : null;

    const frame0MotionCompiled =
      stageFrameTier === 'approved_2d_keyframe' &&
      !explicitFlowOverride?.trim() &&
      !cut.customFlowPromptText?.trim()
        ? compileLockedFrame0MotionOnlyFlowPrompt({
            shotId,
            sceneNumber,
            durationSeconds: shotTiming.dailyTotalDurationSec,
            focalMm: camAssignment?.canonicalFocalMm ?? 35,
            cameraMoveClause: `${SHOT_SCALE_LABELS[cut.shotSize]} ${effectiveCompositionLabel}`,
            singleBeatActionClause:
              lockedStageShot?.plainStagingOverrideLine?.trim() ||
              `${settleClean} ${coreClean}`,
            involvesFreddie: hasFreddieInAnySlot,
            hasVisibleHumans:
              boundPopForFrame0.visibleHumanCount > 0 && !boundPopForFrame0.isHandOnlyInsert,
            populationLockClause: buildPopulationLockClause(boundPopForFrame0),
            turnaroundAntiCloningClause: buildTurnaroundAntiCloningClause(
              boundPopForFrame0.attachedHumanTurnaroundHandles,
            ),
            speakerGenderAgeTag:
              frame0SpeakerProfile && !frame0SpeakerProfile.isPet
                ? frame0SpeakerProfile.audioSafeGenderAgeTag
                : null,
            deliveryType,
            speakerName: speakerName ?? voiceoverSpeakerName,
            quoteFreeSpokenWords:
              deliveryType === 'voiceover_vo'
                ? (veoBaseOverrideText ?? voiceoverEditorialLine)
                : (sanitizedSpoken ?? cut.spokenLine ?? null),
            vocalDescriptor: firstDialogueLine?.parenthetical ?? cut.dialogueTone ?? null,
            voFlowMode,
            voiceLockedHandles: voiceCarryover.voiceLockedHandles,
            transitionBridge: modeCheck.validatedBridge,
          })
        : null;

    const finalCompiledFlowPrompt = explicitFlowOverride?.trim()
      ? explicitFlowOverride.trim()
      : cut.customFlowPromptText?.trim()
        ? flowPrompt
        : frame0MotionCompiled
          ? frame0MotionCompiled.compiledPrompt
          : dualResult.compiledFlowPrompt;
    const finalPlainDirectionPrompt = explicitFlowOverride?.trim()
      ? stripPlateFilenamesAndHandlesFromProse(explicitFlowOverride.trim())
      : cut.customFlowPromptText?.trim()
        ? stripPlateFilenamesAndHandlesFromProse(cut.customFlowPromptText.trim())
        : frame0MotionCompiled
          ? stripPlateFilenamesAndHandlesFromProse(frame0MotionCompiled.compiledPrompt)
          : (dualResult.plainDirectionPrompt ??
            stripPlateFilenamesAndHandlesFromProse(dualResult.compiledFlowPrompt));
    const finalCompiledBlenderPrompt = explicitBlenderOverride?.trim()
      ? explicitBlenderOverride.trim()
      : dualResult.compiledBlenderPrompt;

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
      compositionLabel: effectiveCompositionLabel,
      editorialLens: cut.editorialLens,
      scenePacingMode: cut.scenePacingMode,
      triggerId,
      triggerLabel: FILM_LANGUAGE_TRIGGER_LABELS[triggerId],
      shotPurpose,
      closedMouthOnVoiceover: isVoClosedMouth || deliveryType === 'voiceover_vo',
      voiceoverEditorialLine,
      voiceoverSpeakerName,
      painterlyNonGibberishPrintLock: Boolean(cut.painterlyNonGibberishPrintLock),
      eyelineLock: cut.eyelineLock ?? null,
      transitionLockNote: cut.transitionLockNote ?? null,
      isDirectorOverride: Boolean(cut.isDirectorOverride),
      customFlowPromptText: explicitFlowOverride?.trim() || cut.customFlowPromptText || null,
      customBlenderPromptText: explicitBlenderOverride?.trim() || null,
      hasPromptOverrideEdits,
      lightingClock: sceneLightingClock,
      flowReferenceSlots,
      stagingGuide,
      characterIngredient:
        matchedBoundPrimaryIng ??
        (boundPrimaryCharSlot &&
        characterIngredient &&
        boundPrimaryCharSlot.handle !== characterIngredient.handle
          ? {
              ...characterIngredient,
              handle: boundPrimaryCharSlot.handle,
              label: boundPrimaryCharSlot.label,
              refId: boundPrimaryCharSlot.linkedPlateId ?? characterIngredient.refId,
            }
          : characterIngredient),
      sceneIngredients,
      totalIngredientCount: (characterIngredient ? 1 : 0) + sceneIngredients.length,
      allHandles: allHandlesWithSlots,
      flowMode,
      voFlowMode,
      deliveryType,
      dialogueLines: shotDialogueLines,
      hasDialogueEdits,
      veoExtendSpokenContinuation: veoExtendContinuationText,
      slots,
      flowPrompt,
      veoBase8sPrompt,
      veoExtend7sPrompt,
      leadInSec: shotTiming.leadInSec,
      leadOutSec: shotTiming.leadOutSec,
      dailyTotalDurationSec: shotTiming.dailyTotalDurationSec,
      dailyTotalFrames24: shotTiming.dailyTotalFrames24,
      inFrame24,
      outFrame24,
      editorialFrames24,
      editorialDurationSec,
      handleHeadFrames24: shotTiming.leadInFrames24,
      handleTailFrames24: shotTiming.leadOutFrames24,
      speechMode: cut.speechMode,
      speakerDisplayName: speakerName ?? voiceoverSpeakerName,
      sanitizedSpokenDialogue: fullSpokenClean ?? sanitizedSpoken,
      screenplayBeatRef: cut.screenplayBeatRef,
      bubbles: dualResult.bubbles,
      compiledFlowPrompt: finalCompiledFlowPrompt,
      plainDirectionPrompt: finalPlainDirectionPrompt,
      compiledBlenderPrompt: finalCompiledBlenderPrompt,
      blenderSections: dualResult.blenderSections,
      canonicalFocalMm: camAssignment?.canonicalFocalMm ?? 35,
      blenderCamId: camAssignment?.camId ?? 'CAM_A',
      isReusedCam: Boolean(camAssignment?.isReusedCam),
      reusedCamFromShotId: camAssignment?.reusedCamFromShotId ?? null,
      sceneTimelineStartFrame24: camAssignment?.sceneTimelineStartFrame24 ?? 1,
      sceneTimelineEndFrame24: camAssignment?.sceneTimelineEndFrame24 ?? 108,
      renderSafetyReport: dualResult.renderSafetyReport,
      stageFrameTier,
      flowInputMode: modeCheck.flowInputMode,
      transitionBridge: modeCheck.validatedBridge ?? canonicalRole?.bridge ?? null,
      transitionBridgeRole,
      flowVoiceCarryoverHandles: voiceCarryover.voiceLockedHandles,
      assignedFlowVoicePresetName: voiceCarryover.primaryAssignedVoiceName,
      hasArtistEdits:
        hasShotEdits ||
        hasPromptOverrideEdits ||
        Boolean(shotManualSlotLinks && Object.keys(shotManualSlotLinks).length > 0) ||
        Boolean(slotTargetAngles && Object.values(slotTargetAngles).some((a) => a && a !== 'auto')),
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

  const activeIngredientsUsed = Array.from(usedIngredientsMap.values());
  const sixShotBatches = computeSixShotBatchRanges(shots.length);

  const castRigsForStage = activeIngredientsUsed
    .filter((ing) => ing.kind === 'character')
    .map((ing) => ({
      handle: ing.handle,
      label: ing.label,
      isCat: Boolean(ing.handle.startsWith('@Flores_Cat') || ing.characterKey?.includes('cat')),
    }));
  const propProxiesForStage = activeIngredientsUsed
    .filter((ing) => ing.kind === 'prop')
    .map((ing) => ({
      handle: ing.handle,
      label: ing.label,
    }));

  const blenderSceneStage = buildBlenderSceneStageSpec({
    sceneNumber,
    sceneCode,
    slugline: scene.slugline,
    era: scene.era,
    lightingClock: sceneLightingClock,
    primaryRoomHandle: roadmap.primarySceneIngredient.handle,
    primaryRoomLabel: roadmap.primarySceneIngredient.label,
    sharedSceneNumbers: resolvedSharedSceneNumbers,
    castRigs: castRigsForStage,
    propProxies: propProxiesForStage,
    cameraPool: sceneCameraPoolResult.cameraPool,
    negativeSurfaceLock: roadmap.primarySceneIngredient.negativeSurfaceLock,
  });

  const flowAgentCollectionDirectiveLine = buildFlowAgentCollectionDirectiveLine({
    sceneCode,
    slugline: scene.slugline,
    startShotNumber: 1,
    endShotNumber: Math.max(1, shots.length),
  });

  const partialPkgBase = {
    version: '2.0.0' as const,
    sceneNumber,
    sceneCode,
    act: scene.act,
    era: scene.era,
    pages: scene.pages,
    slugline: scene.slugline,
    title: scene.title,
    lightingClock: sceneLightingClock,
    editorialLens,
    scenePacingMode,
    flowMode,
    voFlowMode,
    hasCustomFountainBeats,
    hasDirectorOverrides,
    hasCustomDirectorCuts: hasDirectorOverrides,
    roadmap,
    activeIngredientsUsed,
    totalCuts: shots.length,
    estimatedEditorialDurationSec: Number(totalEditorialSec.toFixed(2)),
    rawCuts: cuts,
    shots,
    sceneBubbles,
    hasSceneBubbleEdits: Boolean(options.sceneBubbleDirtyByScene?.[sceneNumber]),
    sixShotBatches,
    blenderSceneStage,
    includeFlowAgentCollectionDirective,
    flowAgentCollectionDirectiveLine,
    sceneSafetySummary: {
      totalShots: shots.length,
      safeShots,
      splitWarningsCount,
      totalAutoFixes,
      hasBlockers,
    },
  };

  const deduplicatedFlowScenePacket = buildDeduplicatedSceneFlowPacketInternal(
    partialPkgBase,
    stylePresetSpec.stylePromptClause,
    cameraLockSpec.cameraStandClause,
    isCustomProject,
    undefined,
    includeFlowAgentCollectionDirective,
  );
  const standaloneFlowQueueList = buildStandaloneSceneFlowQueueListInternal(partialPkgBase);
  const deduplicatedBlenderScenePacket =
    buildDeduplicatedSceneBlenderPacketInternal(partialPkgBase);

  return {
    ...partialPkgBase,
    deduplicatedFlowScenePacket,
    standaloneFlowQueueList,
    deduplicatedBlenderScenePacket,
    combinedFlowScenePrompt: deduplicatedFlowScenePacket,
    combinedBlenderScenePrompt: deduplicatedBlenderScenePacket,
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
    `**Google Flow Mode:** ${pkg.flowMode === 'OMNI_FLASH_15S_720P' ? 'Cut-Matched Dailies (Cut + 1s Lead-In + 1s Lead-Out) · Omni Flash 1.2 · 16:9 · 1.0x Real-Time' : 'Cut-Matched Dailies (Cut + 1s Lead-In + 1s Lead-Out) · Veo 3.1 Single-Clip <=8s / Exact Extend >8s'}`,
    `**V.O. Mode:** ${pkg.voFlowMode === 'scratch_flow' ? 'Speak Scratch V.O. in Flow (Closed Onscreen Lips)' : 'NLE V.O. Track (Silent Closed Lips in Flow)'}`,
    '',
    `## Active Scene @Ingredients — Reference Image Plates (.png / .jpg / .webp for ${pkg.sceneCode})`,
    ...pkg.activeIngredientsUsed.map(
      (ing) =>
        `- **${ing.handle}** (${ing.kind.toUpperCase()}) — Image Plate \`${handleToImagePlateFilename(ing.handle)}\` — ${ing.label}`,
    ),
    '',
    `## Shot-by-Shot Google Flow Deck (${pkg.totalCuts} Cuts)`,
    '',
  ];

  for (const shot of pkg.shots) {
    const cutStr = formatDurationSecCompact(shot.editorialDurationSec);
    const genStr = formatDurationSecCompact(shot.dailyTotalDurationSec);
    lines.push(
      `### Shot ${String(shot.shotNumber).padStart(2, '0')} — ${shot.title} (${genStr}s Prompt [${cutStr}s Cut + 2s Handles])`,
    );
    lines.push(
      `- **Trigger Purpose:** \`${shot.shotPurpose}\` (${shot.triggerLabel})`,
    );
    lines.push(
      `- **Daily Filename:** \`${shot.dailyFilename}\` · **Track:** ${shot.trackRole} · **Flow Prompt:** ${genStr}s (${cutStr}s Cut + 2s Handles, ${shot.dailyTotalFrames24}f) · **Premiere Select:** Frame ${shot.inFrame24} -> ${shot.outFrame24}`,
    );
    if (shot.deliveryType === 'voiceover_vo' && shot.voiceoverEditorialLine) {
      lines.push(
        `- **Premiere A2 Voiceover Reference (Mouth Closed in Flow):** ${shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.): ${shot.voiceoverEditorialLine}`,
      );
    }
    lines.push(
      `- **1. Character Image Plate:** ${shot.characterIngredient ? `${shot.characterIngredient.handle} (\`${handleToImagePlateFilename(shot.characterIngredient.handle)}\`)` : 'None (Pure Room / Prop Plate)'}`,
    );
    lines.push(
      `- **2. Scene / Prop Image Plate(s):** ${shot.sceneIngredients.map((s) => `${s.handle} (\`${handleToImagePlateFilename(s.handle)}\`)`).join(' + ')}`,
    );
    lines.push(`- **3. Flow Prompt (${shot.totalIngredientCount}/3 @Ingredients):**`);
    lines.push('```text');
    lines.push(shot.veoBase8sPrompt ?? shot.compiledFlowPrompt);
    lines.push('```');
    if (shot.veoExtend7sPrompt) {
      const extStr = formatDurationSecCompact(Math.max(1, shot.dailyTotalDurationSec - 8));
      lines.push(`- **Veo 3.1 (+${extStr}s Extend Prompt):**`);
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
  options: {
    flowMode?: FlowGenerationMode;
    voFlowMode?: VoiceoverFlowMode;
    includeFlowAgentCollectionDirective?: boolean;
  } = {},
): CompiledSceneFlowPackage {
  const isGoldStandard =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
  const hasBubbleCustomization = hasBubbleCustomizationForScene(project, sceneNumber);
  const voFlowMode = options.voFlowMode ?? project.voFlowMode ?? 'nle_track';
  const includeFlowAgentCollectionDirective =
    options.includeFlowAgentCollectionDirective ??
    project.includeFlowAgentCollectionDirective ??
    true;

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
      voFlowMode,
      includeFlowAgentCollectionDirective,
      includePlateHandlesOnCopy: project.includePlateHandlesOnCopy,
      customFountainBeats: project.customFountainBeatsByScene[sceneNumber],
      customDirectorCuts: project.sceneShotOverrides[sceneNumber],
      sceneBubbles: projectSceneBubbles,
      shotBubblesByShotId: project.shotPromptBubblesByShotId,
      sceneBubbleDirtyByScene: project.sceneBubbleDirtyByScene,
      shotBubbleDirtyByShotId: project.shotBubbleDirtyByShotId,
      shotDialogueByShotId: project.shotDialogueByShotId,
      shotDialogueDirtyByShotId: project.shotDialogueDirtyByShotId,
      flowMasterSheetsById: project.flowMasterSheetsById,
      linkedPlatesById: project.linkedPlatesById,
      shotManualSlotLinksByShotId: project.shotManualSlotLinksByShotId,
      sceneManualSlotLinksByScene: project.sceneManualSlotLinksByScene,
      shotSlotTargetAnglesByShotId: project.shotSlotTargetAnglesByShotId,
      customFlowPromptByShotId: project.customFlowPromptByShotId,
      customBlenderPromptByShotId: project.customBlenderPromptByShotId,
      lockedStageShotsByShotId: project.lockedStageShotsByShotId,
      twoShotTransitionBridgesByShotId: project.twoShotTransitionBridgesByShotId,
      flowVoiceLocksByGroup: project.flowVoiceLocksByGroup,
      isGoldStandardProject: true,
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
      voFlowMode,
      includeFlowAgentCollectionDirective,
      includePlateHandlesOnCopy: project.includePlateHandlesOnCopy,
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
      shotDialogueByShotId: project.shotDialogueByShotId,
      shotDialogueDirtyByShotId: project.shotDialogueDirtyByShotId,
      flowMasterSheetsById: project.flowMasterSheetsById,
      linkedPlatesById: project.linkedPlatesById,
      shotManualSlotLinksByShotId: project.shotManualSlotLinksByShotId,
      sceneManualSlotLinksByScene: project.sceneManualSlotLinksByScene,
      shotSlotTargetAnglesByShotId: project.shotSlotTargetAnglesByShotId,
      customFlowPromptByShotId: project.customFlowPromptByShotId,
      customBlenderPromptByShotId: project.customBlenderPromptByShotId,
      lockedStageShotsByShotId: project.lockedStageShotsByShotId,
      twoShotTransitionBridgesByShotId: project.twoShotTransitionBridgesByShotId,
      flowVoiceLocksByGroup: project.flowVoiceLocksByGroup,
      isGoldStandardProject: true,
    });
  }

  const physicalState = buildProjectPhysicalSceneState(project, scene.sceneNumber);
  const customLocation = project.locationsByKey[scene.locationKey];
  const customSharedSceneNumbers = project.scenes
    .filter((s) => s.locationKey === scene.locationKey)
    .map((s) => s.sceneNumber);

  return compileSceneFlowPackage(scene.sceneNumber, {
    flowMode: options.flowMode,
    voFlowMode,
    includeFlowAgentCollectionDirective,
    includePlateHandlesOnCopy: project.includePlateHandlesOnCopy,
    customScene: scene,
    customRoadmap: roadmap,
    sharedSceneNumbers: customSharedSceneNumbers,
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
    shotDialogueByShotId: project.shotDialogueByShotId,
    shotDialogueDirtyByShotId: project.shotDialogueDirtyByShotId,
    flowMasterSheetsById: project.flowMasterSheetsById,
    linkedPlatesById: project.linkedPlatesById,
    shotManualSlotLinksByShotId: project.shotManualSlotLinksByShotId,
    sceneManualSlotLinksByScene: project.sceneManualSlotLinksByScene,
    shotSlotTargetAnglesByShotId: project.shotSlotTargetAnglesByShotId,
    customFlowPromptByShotId: project.customFlowPromptByShotId,
    customBlenderPromptByShotId: project.customBlenderPromptByShotId,
    lockedStageShotsByShotId: project.lockedStageShotsByShotId,
    twoShotTransitionBridgesByShotId: project.twoShotTransitionBridgesByShotId,
    flowVoiceLocksByGroup: project.flowVoiceLocksByGroup,
    isGoldStandardProject: false,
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
      ? 'Cut-Matched Dailies (Cut + 1s Lead-In + 1s Lead-Out) · Omni Flash 1.2 · Video -> Ingredients · 16:9 · 1.0x Real-Time · 720p Dailies'
      : 'Cut-Matched Dailies (Cut + 1s Lead-In + 1s Lead-Out) · Veo 3.1 Single-Clip <=8s / Exact Extend >8s · 16:9 · 720p Dailies';

  const lines: string[] = [
    `WHOLE-SCENE GOOGLE FLOW MASTER PROMPT — ${projectTitle.toUpperCase()}`,
    `SCENE: ${pkg.sceneCode} (Scene ${pkg.sceneNumber}) — ${pkg.slugline}`,
    `TITLE & ERA: ${pkg.title} · ${pkg.era} · ${pkg.act} · ${pkg.pages}`,
    `VISUAL STYLE LOCK: ${styleLabel}`,
    `CAMERA STAND LOCK: ${cameraLabel}`,
    `FLOW MODE & SPEED: ${flowModeBanner}`,
    `TOTAL THEATRICAL SHOTS IN SCENE: ${pkg.totalCuts} (${Math.round(pkg.estimatedEditorialDurationSec)}s Premiere 24fps Editorial Select Duration)`,
    '',
    `CONSOLIDATED SCENE @INGREDIENTS IMAGE PLATES (${pkg.activeIngredientsUsed.length} Active Image Plates for ${pkg.sceneCode} — .png / .jpg / .webp ONLY):`,
    ...pkg.activeIngredientsUsed.map(
      (ing, i) =>
        `${String(i + 1).padStart(2, '0')}. ${ing.handle} (${ing.kind.toUpperCase()}) — Image Plate ${handleToImagePlateFilename(ing.handle)} — ${ing.label}`,
    ),
    '',
    `SEQUENTIAL SHOT-BY-SHOT 5-SLOT GOOGLE FLOW BLUEPRINTS (SHOT 01 TO SHOT ${String(pkg.totalCuts).padStart(2, '0')}):`,
    '',
  ];

  for (const shot of pkg.shots) {
    const padShot = String(shot.shotNumber).padStart(2, '0');
    const customTag = shot.isDirectorOverride ? ' · CUSTOM DIRECTOR SHOT' : '';
    const cutStr = formatDurationSecCompact(shot.editorialDurationSec);
    const genStr = formatDurationSecCompact(shot.dailyTotalDurationSec);
    lines.push(
      `=== SHOT ${padShot} (${shot.dailyFilename}) — ${shot.title} · ${genStr}s Prompt [${cutStr}s Cut + 2s Handles]${customTag} ===`,
    );
    lines.push(
      `PURPOSE & TIMING: ${shot.shotPurpose} (${shot.triggerLabel}) · Track ${shot.trackRole} · ${genStr}s Prompt [${cutStr}s Cut + 2s Handles] (${shot.dailyTotalFrames24}f) · Premiere 24fps Frames ${shot.inFrame24}-${shot.outFrame24} · Attach Image Plates: ${shot.allHandles.map((h) => `${h} (${handleToImagePlateFilename(h)})`).join(', ')}`,
    );
    if (shot.deliveryType === 'voiceover_vo' && shot.voiceoverEditorialLine) {
      lines.push(
        `PREMIERE A2 VOICEOVER REFERENCE (KEEP MOUTH CLOSED IN FLOW): ${shot.voiceoverSpeakerName ?? 'Narrator'} VO: ${shot.voiceoverEditorialLine}`,
      );
    }
    lines.push(
      shot.veoBase8sPrompt ??
        (shot.customFlowPromptText ? shot.flowPrompt : shot.compiledFlowPrompt),
    );
    if (shot.veoExtend7sPrompt) {
      lines.push(shot.veoExtend7sPrompt);
    }
    lines.push('');
  }

  return lines.join('\n');
}

type PartialScenePacketSource = Omit<
  CompiledSceneFlowPackage,
  | 'deduplicatedFlowScenePacket'
  | 'standaloneFlowQueueList'
  | 'deduplicatedBlenderScenePacket'
  | 'combinedFlowScenePrompt'
  | 'combinedBlenderScenePrompt'
>;

function sliceShotsForBatch(
  shots: CompiledFlowShot[],
  batchRange?: SixShotBatchRange,
): CompiledFlowShot[] {
  if (!batchRange) return shots;
  return shots.filter(
    (s) =>
      s.shotNumber >= batchRange.startShotNumber &&
      s.shotNumber <= batchRange.endShotNumber,
  );
}

function buildDeduplicatedSceneFlowPacketInternal(
  pkg: PartialScenePacketSource,
  styleClause = '1980s hand-drawn 2D cel animation over poster-color gouache backgrounds',
  cameraClause = 'locked 2D multiplane animation stand with level horizon and fixed prime lens',
  isCustomProject = false,
  batchRange?: SixShotBatchRange,
  includeCollectionDirective?: boolean,
): string {
  const targetShots = sliceShotsForBatch(pkg.shots, batchRange);
  const shouldIncludeCollectionDirective =
    includeCollectionDirective ?? pkg.includeFlowAgentCollectionDirective ?? true;
  const batchHeaderTag = batchRange
    ? ` — CONTINUITY ${batchRange.label.toUpperCase()} OF ${pkg.totalCuts} SHOTS`
    : ` — ALL ${pkg.totalCuts} SHOTS`;
  const usedHandlesSet = new Set<string>();
  for (const sh of targetShots) {
    for (const h of sh.allHandles) usedHandlesSet.add(h);
  }
  const batchIngredients = pkg.activeIngredientsUsed.filter((ing) =>
    usedHandlesSet.has(ing.handle),
  );
  const batchHasFreddie = batchIngredients.some(
    (ing) => ing.characterKey?.startsWith('freddie_') || ing.handle.startsWith('@Freddie_'),
  );
  const watchRule =
    isCustomProject || !batchHasFreddie
      ? 'Maintain consistent character wardrobe and prop state across every cut in this scene.'
      : pkg.roadmap.freddieWatchAllowed
        ? 'Freddie wears his scratched 10th-birthday stainless wristwatch on his left wrist (Scene 28+).'
        : 'Freddie keeps a bare watchless left wrist (pre-Scene 28).';
  const voRule =
    pkg.voFlowMode === 'scratch_flow'
      ? 'Speak Scratch V.O. in Flow (unseen off-camera narrator speaks steadily while onscreen character keeps natural closed silent lips).'
      : 'NLE V.O. Track Default (onscreen characters keep natural closed silent lips; V.O. lines are listed on NLE guide track markers only).';

  const headerLines: string[] = [
    `=== SCENE ${pkg.sceneNumber} MASTER CONTINUITY LOCK (GOOGLE FLOW AGENT — ${pkg.sceneCode}${batchHeaderTag}) ===`,
    `SLUGLINE & ERA: ${pkg.slugline} · ${pkg.title} (${pkg.era})`,
    `FLOW MODE & SPEED: Cut-Matched Dailies (Cut + 1s Lead-In + 1s Lead-Out) · ${pkg.flowMode === 'VEO_31_8S_EXTEND' ? 'Veo 3.1 Single-Clip <=8s / Exact Extend >8s (<=14 spoken words per 8s base)' : 'Omni Flash 1.2 (<=30 spoken words per clip)'} · 1.0x real-time motion · 24.000 fps · clean uncaptioned frame, no background music.`,
    `MASTER VISUAL & CAMERA DISCIPLINE (APPLIES TO ALL SHOTS BELOW — DO NOT REPEAT): ${styleClause}; ${cameraClause}; paper and signs remain painterly and blank. ${watchRule}`,
    `VOICEOVER POLICY: ${voRule}`,
    `ATTACH REFERENCE IMAGE PLATES (.png / .jpg / .webp ONLY — MAX 3 PER SHOT):`,
    ...batchIngredients.map(
      (ing) =>
        `  • ${ing.handle} -> ${handleToImagePlateFilename(ing.handle)} (${ing.kind.toUpperCase()}: ${ing.label})`,
    ),
    '',
    `--- LEAN SHOT-BY-SHOT DELTAS (${targetShots.length} ${targetShots.length === 1 ? 'SHOT' : 'SHOTS'}) ---`,
  ];

  const shotDeltaLines: string[] = [];
  for (const sh of targetShots) {
    const pad2 = String(sh.shotNumber).padStart(2, '0');
    const rawCut = pkg.rawCuts[sh.shotNumber - 1];
    const scaleShort = sh.shotScaleLabel.replace(/\s*\(\d+mm\)/g, '').trim();
    const cutStr = formatDurationSecCompact(sh.editorialDurationSec);
    const genStr = formatDurationSecCompact(sh.dailyTotalDurationSec);
    const plateStr =
      sh.flowReferenceSlots.length > 0
        ? sh.flowReferenceSlots
            .slice(0, 3)
            .map((sl) => `Slot ${sl.slotNumber} ${sl.handle} (${sl.masterFilename} — ${sl.resolvedAngleCue})`)
            .join(' · ')
        : sh.allHandles
            .slice(0, 3)
            .map((h) => `${h} (${handleToImagePlateFilename(h)})`)
            .join(', ');
    const defaultActionDelta = rawCut
      ? `${sanitizeFlowNaturalProse(rawCut.settleBeat0to2s)} -> ${sanitizeFlowNaturalProse(rawCut.coreActionBeat2to13s)} -> ${sanitizeFlowNaturalProse(rawCut.landingHold13to15s)}`
      : sh.title;
    const editedPlainMatch = sh.customFlowPromptText?.trim()
      ? sh.plainDirectionPrompt.match(/^ACTION:\s*(.+)$/m)?.[1]?.trim() ||
        sh.plainDirectionPrompt.replace(/\n+/g, ' ').trim()
      : null;
    const actionDelta = editedPlainMatch || defaultActionDelta;
    const firstLine = sh.dialogueLines[0];

    let audioDelta: string;
    if (sh.deliveryType === 'vocal_nonverbal' && firstLine?.text) {
      const spk = firstLine.speakerHandle
        ? `${firstLine.speakerHandle} ${firstLine.speaker}`
        : firstLine.speaker;
      const tone = firstLine.parenthetical ? ` (${firstLine.parenthetical})` : '';
      audioDelta = `CLEAN DRY SOLO HUMAN VOCAL SOUND (ZERO SYNTHETIC SFX/MUSIC): ${spk}${tone} makes ${firstLine.text}`;
    } else if (sh.deliveryType === 'onscreen' && firstLine?.text) {
      const spk = firstLine.speakerHandle
        ? `${firstLine.speakerHandle} ${firstLine.speaker}`
        : firstLine.speaker;
      const tone = firstLine.parenthetical ? ` (${firstLine.parenthetical})` : '';
      audioDelta = `DRY ISOLATED DIALOGUE (1.0x, ZERO SFX/MUSIC): ${spk}${tone} says: ${firstLine.text}`;
    } else if (sh.deliveryType === 'offscreen_os' && firstLine?.text) {
      const spk = firstLine.speakerHandle
        ? `${firstLine.speakerHandle} ${firstLine.speaker}`
        : firstLine.speaker;
      audioDelta = `PURE SILENT VIDEO IN FLOW · [NLE O.S. DIALOGUE TRACK — ${spk.toUpperCase()} (O.S.)]: ${firstLine.text}`;
    } else if (sh.deliveryType === 'voiceover_vo') {
      const voText = firstLine?.text ?? sh.voiceoverEditorialLine ?? '';
      const voSpk = firstLine?.speaker ?? sh.voiceoverSpeakerName ?? 'Narrator';
      if (pkg.voFlowMode === 'scratch_flow' && voText) {
        audioDelta = `DRY SCRATCH V.O. IN FLOW (ZERO SFX/MUSIC): Closed silent lips onscreen; unseen narrator ${voSpk} says steadily: ${voText}`;
      } else {
        audioDelta = voText
          ? `PURE SILENT VIDEO IN FLOW · [NLE V.O. GUIDE TRACK — ${voSpk.toUpperCase()} (V.O.)]: ${voText}`
          : 'PURE SILENT VIDEO IN FLOW (zero sound effects, zero music).';
      }
    } else {
      audioDelta = 'PURE SILENT VIDEO OUTPUT (closed silent lips, zero sound effects, zero music).';
    }

    const extDurLabel = sh.veoExtend7sPrompt
      ? formatDurationSecCompact(Math.max(1, sh.dailyTotalDurationSec - 8))
      : null;

    shotDeltaLines.push(
      `SHOT ${pad2} (${sh.shotId} · ${genStr}s Prompt [${cutStr}s Cut + 2s Handles] · ${sh.lensMm} ${scaleShort} · ${sh.compositionLabel}${sh.eyelineLock ? ` ${sh.eyelineLock}` : ''})`,
      `  Plates: ${plateStr}`,
      `  Action: ${actionDelta}`,
      `  Audio: ${audioDelta}`,
      ...(sh.veoExtend7sPrompt && extDurLabel
        ? [`  Veo +${extDurLabel}s Extend: ${sh.veoExtend7sPrompt}`]
        : []),
      '',
    );
  }

  const startNum = targetShots[0]?.shotNumber ?? batchRange?.startShotNumber ?? 1;
  const endNum =
    targetShots[targetShots.length - 1]?.shotNumber ??
    batchRange?.endShotNumber ??
    Math.max(1, pkg.totalCuts);
  const footerLines = shouldIncludeCollectionDirective
    ? [
        buildFlowAgentCollectionDirectiveLine({
          sceneCode: pkg.sceneCode,
          slugline: pkg.slugline,
          startShotNumber: startNum,
          endShotNumber: endNum,
        }),
      ]
    : [];

  return [...headerLines, '', ...shotDeltaLines, ...footerLines].join('\n').trim();
}

function buildStandaloneSceneFlowQueueListInternal(
  pkg: PartialScenePacketSource,
  batchRange?: SixShotBatchRange,
  options?: { includePlateHandlesOnCopy?: boolean },
): string {
  const includeHandles = options?.includePlateHandlesOnCopy !== false;
  const targetShots = sliceShotsForBatch(pkg.shots, batchRange);
  return targetShots
    .map((sh) => {
      const cutStr = formatDurationSecCompact(sh.editorialDurationSec);
      const genStr = formatDurationSecCompact(sh.dailyTotalDurationSec);
      if (!includeHandles) {
        return [
          `--- ${sh.shotId} (${genStr}s Prompt [${cutStr}s Cut + 2s Handles]) ---`,
          formatShotPromptForCopy(sh, {
            promptMode: 'flow_2d',
            includePlateHandlesOnCopy: false,
          }),
        ].join('\n');
      }
      return [
        `--- ${sh.shotId} (${sh.dailyFilename} · ${genStr}s Prompt [${cutStr}s Cut + 2s Handles] · Attach Image Plates: ${sh.allHandles.map((h) => handleToImagePlateFilename(h)).join(', ')}) ---`,
        formatShotPromptForCopy(sh, {
          promptMode: 'flow_2d',
          includePlateHandlesOnCopy: true,
        }),
      ].join('\n');
    })
    .join('\n\n');
}

function buildDeduplicatedSceneBlenderPacketInternal(
  pkg: PartialScenePacketSource,
  batchRange?: SixShotBatchRange,
): string {
  const targetShots = sliceShotsForBatch(pkg.shots, batchRange);
  const batchHeaderTag = batchRange
    ? ` — CONTINUITY ${batchRange.label.toUpperCase()} OF ${pkg.totalCuts} SHOTS`
    : ` — ALL ${pkg.totalCuts} SHOTS`;
  const firstStart = targetShots[0]?.sceneTimelineStartFrame24 ?? 1;
  const lastEnd = targetShots[targetShots.length - 1]?.sceneTimelineEndFrame24 ?? 360;

  const headerLines = [
    `=== [3D PREVIZ — 3-TIER BLENDER + HIGGSFIELD] SCENE ${pkg.sceneNumber} (${pkg.sceneCode}${batchHeaderTag}) ===`,
    `SLUGLINE & SYNC: ${pkg.slugline} · 24.000 fps NDF · Cumulative Timeline ${formatFrameWindowLabel(firstStart, lastEnd)} · Metric 1.0m Grid`,
    '',
    pkg.blenderSceneStage.worldSetPrompt,
    '',
    pkg.blenderSceneStage.stageLightingAndCastPrompt,
    '',
    `--- TIER 3 PER-SHOT CAMERA CUTS & CUMULATIVE 24FPS ACTION SLICES (${targetShots.length} ${targetShots.length === 1 ? 'SHOT' : 'SHOTS'}) ---`,
  ];

  const shotLines: string[] = [];
  for (const sh of targetShots) {
    const pad2 = String(sh.shotNumber).padStart(2, '0');
    const reuseNote = sh.isReusedCam ? ` · Same as ${sh.blenderCamId} (Reused)` : '';
    const windowStr = formatFrameWindowLabel(
      sh.sceneTimelineStartFrame24,
      sh.sceneTimelineEndFrame24,
    );
    shotLines.push(
      `SHOT ${pad2} (${sh.shotId} · ${sh.blenderCamId} @ ${sh.canonicalFocalMm}mm${reuseNote} · ${windowStr} @ 24.000 fps · ${sh.trackRole})`,
      sh.blenderSections.cameraTrack,
      sh.blenderSections.characterRig,
      '',
    );
  }

  return [...headerLines, '', ...shotLines].join('\n').trim();
}

/**
 * Compiles the deduplicated "One-Per-Scene Master Continuity Lock + Lean Shot Deltas" packet
 * for Google Flow Agent (or a specific 6-Shot Continuity Batch when `batchRange` is supplied).
 */
export function compileDeduplicatedSceneFlowPacket(
  pkg: CompiledSceneFlowPackage,
  batchRange?: SixShotBatchRange,
  options?: { includeFlowAgentCollectionDirective?: boolean },
): string {
  const resolvedDirectiveFlag =
    options?.includeFlowAgentCollectionDirective ?? pkg.includeFlowAgentCollectionDirective ?? true;
  if (!batchRange && resolvedDirectiveFlag === pkg.includeFlowAgentCollectionDirective) {
    return pkg.deduplicatedFlowScenePacket;
  }
  return buildDeduplicatedSceneFlowPacketInternal(
    pkg,
    undefined,
    undefined,
    false,
    batchRange,
    resolvedDirectiveFlag,
  );
}

/**
 * Compiles standalone self-contained 5-slot Flow prompts for direct shot-by-shot queue pasting
 * (optionally scoped to a 6-Shot Continuity Batch).
 */
export function compileStandaloneSceneFlowQueueList(
  pkg: CompiledSceneFlowPackage,
  batchRange?: SixShotBatchRange,
  options?: { includePlateHandlesOnCopy?: boolean },
): string {
  const includeHandles = options?.includePlateHandlesOnCopy !== false;
  if (!batchRange && includeHandles) return pkg.standaloneFlowQueueList;
  return buildStandaloneSceneFlowQueueListInternal(pkg, batchRange, {
    includePlateHandlesOnCopy: includeHandles,
  });
}

/**
 * Compiles the deduplicated "Master 3D Room Shell, Props & Lights + Lean 24fps Rig/Camera Deltas"
 * packet for Blender + Higgsfield 3D Previz (or a specific 6-Shot Continuity Batch).
 */
export function compileDeduplicatedSceneBlenderPacket(
  pkg: CompiledSceneFlowPackage,
  batchRange?: SixShotBatchRange,
): string {
  if (!batchRange) return pkg.deduplicatedBlenderScenePacket;
  return buildDeduplicatedSceneBlenderPacketInternal(pkg, batchRange);
}

/**
 * Deterministically formats a single shot's prompt for clipboard copy (`0` AI calls):
 * - When `includePlateHandlesOnCopy === false`: copies pure filename-free, `@Handle`-free plain-English
 *   filmmaking direction + dialogue (`shot.plainDirectionPrompt`).
 * - When `includePlateHandlesOnCopy !== false` (`ON` by default): prepends the active linked
 *   `<= 3` `@Plate` / `Plate #NN` + target-panel cues (including Bucket A `INT. VEHICLE` `#FAF5E8`
 *   window-compositing instructions) above the plain-English direction while preserving 100% of
 *   artist `hasArtistEdits` prose!
 */
export function formatShotPromptForCopy(
  shot: Pick<
    CompiledFlowShot,
    | 'shotId'
    | 'plainDirectionPrompt'
    | 'compiledFlowPrompt'
    | 'compiledBlenderPrompt'
    | 'flowReferenceSlots'
    | 'stagingGuide'
    | 'veoExtend7sPrompt'
  >,
  options: {
    promptMode?: StudioPromptMode;
    includePlateHandlesOnCopy?: boolean;
  } = {},
): string {
  const promptMode = options.promptMode ?? 'flow_2d';
  const includeHandles = options.includePlateHandlesOnCopy !== false;

  if (promptMode === 'blender_3d') {
    return includeHandles
      ? shot.compiledBlenderPrompt
      : stripPlateFilenamesAndHandlesFromProse(shot.compiledBlenderPrompt);
  }

  const plainBody =
    shot.plainDirectionPrompt ||
    stripPlateFilenamesAndHandlesFromProse(shot.compiledFlowPrompt);
  const veoTail = shot.veoExtend7sPrompt
    ? `\n${includeHandles ? shot.veoExtend7sPrompt : stripPlateFilenamesAndHandlesFromProse(shot.veoExtend7sPrompt)}`
    : '';

  if (!includeHandles) {
    return `${plainBody}${veoTail}`;
  }

  const plateHeader = buildCopyTimePlateHeaderLine(
    shot.flowReferenceSlots,
    shot.stagingGuide?.windowCompositingCue,
  );
  return plateHeader ? `${plateHeader}\n${plainBody}${veoTail}` : `${plainBody}${veoTail}`;
}

/**
 * Deterministically formats a Full-Scene or 6-Shot Continuity Batch packet for clipboard copy (`0` AI calls),
 * honoring `includePlateHandlesOnCopy` (`ON` attaches `@Plate` / `Plate #NN` + panel cues; `OFF` copies pure
 * plain-English direction + dialogue with zero `.png` filenames or `@Handles`).
 */
export function formatScenePacketForCopy(
  pkg: CompiledSceneFlowPackage,
  options: {
    promptMode?: StudioPromptMode;
    batchRange?: SixShotBatchRange;
    includePlateHandlesOnCopy?: boolean;
    includeFlowAgentCollectionDirective?: boolean;
  } = {},
): string {
  const promptMode = options.promptMode ?? 'flow_2d';
  const includeHandles = options.includePlateHandlesOnCopy !== false;

  if (promptMode === 'blender_3d') {
    const raw3d = compileDeduplicatedSceneBlenderPacket(pkg, options.batchRange);
    return includeHandles ? raw3d : stripPlateFilenamesAndHandlesFromProse(raw3d);
  }

  if (includeHandles) {
    return compileDeduplicatedSceneFlowPacket(pkg, options.batchRange, {
      includeFlowAgentCollectionDirective: options.includeFlowAgentCollectionDirective,
    });
  }

  // Plain-English filename-free & @Handle-free scene/batch packet
  const targetShots = sliceShotsForBatch(pkg.shots, options.batchRange);
  const batchHeaderTag = options.batchRange
    ? ` — ${options.batchRange.label.toUpperCase()} OF ${pkg.totalCuts} SHOTS`
    : ` — ALL ${pkg.totalCuts} SHOTS`;
  const lines: string[] = [
    `=== SCENE ${pkg.sceneNumber} DIRECTION & DIALOGUE PACKET (${pkg.sceneCode}${batchHeaderTag}) ===`,
    `LOCATION & ERA: ${pkg.slugline} · ${pkg.title} (${pkg.era})`,
    '',
  ];
  for (const sh of targetShots) {
    const pad2 = String(sh.shotNumber).padStart(2, '0');
    const scaleShort = sh.shotScaleLabel.replace(/\s*\(\d+mm\)/g, '').trim();
    const veoTail = sh.veoExtend7sPrompt
      ? stripPlateFilenamesAndHandlesFromProse(sh.veoExtend7sPrompt)
      : null;
    lines.push(
      `SHOT ${pad2} (${sh.shotId} · ${scaleShort} · ${formatDurationSecCompact(sh.editorialDurationSec)}s)`,
      sh.plainDirectionPrompt,
      ...(veoTail ? [veoTail] : []),
      '',
    );
  }
  return lines.join('\n').trim();
}
