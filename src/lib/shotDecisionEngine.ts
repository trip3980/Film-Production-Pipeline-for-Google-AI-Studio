// SPDX-License-Identifier: Apache-2.0
import {
  CelCadence,
  CutAnimationSpec,
  PropTrajectoryMode,
  ShotScale,
  SpeechMode,
  VOICE_PROFILES,
  getScene01Cuts,
  snapToFrame24,
} from './pipelineRules';
import { toWholeCutSeconds } from '../utils/rationalTime';
import {
  CHARACTER_REFERENCE_BIBLE,
  type CutawayTier,
  type EditorialLens,
  MASTER_LOCATION_BIBLE,
  SCREENPLAY_135_SCENES,
  type ScenePacingMode,
  ScreenplaySceneSpec,
  type ScriptBeatSpec,
} from './movieBibleData';
import {
  type CoverageReelClipSpec,
  type CoverageReelSpec,
  type EdlEventSpec,
  type PlanMode,
  type SceneCoverageReelsPlan,
  type SceneEdlDocument,
  buildEdlFfmpegMasteringPreview,
  buildSceneCoverageReelsAndEdl,
  getDistinctBeatSpeakers,
  getPacingDurationBoundsSec,
  resolveDefaultPlanMode,
  resolveSceneEditorialLens,
  resolveScenePacingMode,
  synthesizeFallbackScriptBeats,
} from './coverageReelsPlanner';
import {
  ALL_12_FILM_LANGUAGE_TRIGGER_IDS,
  FILM_LANGUAGE_TRIGGER_LABELS,
  type FilmLanguageTriggerId,
  type PhysicalSceneState,
  buildAll135PhysicalSceneStates,
  decomposeSceneWith12Triggers,
  getPhysicalSceneState,
  splitDialogueBy12SecondRule,
} from './filmLanguageTriggers';
import type {
  DialogueDeliveryType,
  PromptBubble,
  ShotDialogueLine,
} from '../types/promptBubbles';

export {
  ALL_12_FILM_LANGUAGE_TRIGGER_IDS,
  FILM_LANGUAGE_TRIGGER_LABELS,
  buildAll135PhysicalSceneStates,
  buildEdlFfmpegMasteringPreview,
  buildSceneCoverageReelsAndEdl,
  getDistinctBeatSpeakers,
  getPacingDurationBoundsSec,
  getPhysicalSceneState,
  resolveDefaultPlanMode,
  resolveSceneEditorialLens,
  resolveScenePacingMode,
  splitDialogueBy12SecondRule,
  synthesizeFallbackScriptBeats,
};
export type {
  CoverageReelClipSpec,
  CoverageReelSpec,
  CutawayTier,
  EdlEventSpec,
  EditorialLens,
  FilmLanguageTriggerId,
  PhysicalSceneState,
  PlanMode,
  SceneCoverageReelsPlan,
  SceneEdlDocument,
  ScenePacingMode,
};

type MovieSceneSpec = ScreenplaySceneSpec;
const MOVIE_SCENES_135 = SCREENPLAY_135_SCENES;

const PAN_SANITIZE_REGEX =
  /\b(?<!no\s)(?:pan(?:s|ning|ned)?\s+(?:left|right|across|toward|to)|whip[- ]pan|truck(?:s|ing|ed)?\s+(?:left|right))\b/gi;
const TILT_SANITIZE_REGEX =
  /\b(?<!no\s)(?:tilt(?:s|ing|ed)?\s+(?:up|down)|pedestal\s+(?:up|down)|crane\s+(?:up|down))\b/gi;
const ZOOM_SANITIZE_REGEX =
  /\b(?<!no\s)(?:zoom(?:s|ing|ed)?|push[- ]in|pull[- ]back|dolly(?:\s+(?:in|out|forward|back))?)\b/gi;
const PAPER_TEXT_SANITIZE_REGEX =
  /\b(?<!no\s)(?<!without\sany\s)(?:lettering\s+['"A-Z]|writes?\s+the\s+words?|writing\s+text|penciling\s+block\s+letters|POWER\s+TO\s+THE\s+PEOPLE)\b/gi;
const TRANSITION_SANITIZE_REGEX =
  /\b(?<!no\s)(?:dissolves?\s+(?:to|into)|cross[- ]?fades?|fade\s+(?:in|out|to\s+black)|wipe\s+to)\b/gi;
const MULTI_SNOOPY_SANITIZE_REGEX =
  /\b(?:two|three|multiple|several|both|second|duplicate)\s+(?:goggled\s+)?(?:aviator\s+|pilot\s+)?snoop(?:y|ys|ies)\b/gi;
const INDOOR_DEBRIS_SANITIZE_REGEX =
  /\b(?<!no\s)(?<!zero\s)(?<!without\s)(?:leaves\s+blowing|blowing\s+leaves|autumn\s+leaves|falling\s+leaves|swirling\s+leaves|indoor\s+windstorm)\b/gi;

const DAMPING_REPLACEMENTS: [RegExp, string][] = [
  [/\bgently\b/gi, 'deftly'],
  [/\bcalmly\b/gi, 'composedly'],
  [/\bquietly\b/gi, 'hushed'],
  [/\bsteadily\b/gi, 'with measured pace'],
  [/\bslowly\b/gi, 'deliberately'],
  [/\bgradually\b/gi, 'progressively'],
  [/\bdreamy\b/gi, 'warm'],
  [/\bethereal\b/gi, 'luminous'],
  [/\bfloating\b/gi, 'suspended'],
  [/\bhovering\b/gi, 'poised'],
  [/\bunhurriedly\b/gi, 'with measured composure'],
];

export function sanitizeScreenplayTextForLocked2D(rawText: string): string {
  let cleaned = rawText;
  cleaned = cleaned.replace(PAN_SANITIZE_REGEX, 'locked tripod framing');
  cleaned = cleaned.replace(TILT_SANITIZE_REGEX, 'locked level horizon');
  cleaned = cleaned.replace(ZOOM_SANITIZE_REGEX, 'fixed focal length');
  cleaned = cleaned.replace(PAPER_TEXT_SANITIZE_REGEX, 'non-textual charcoal tonal shading');
  cleaned = cleaned.replace(TRANSITION_SANITIZE_REGEX, 'straight editorial cut');
  cleaned = cleaned.replace(MULTI_SNOOPY_SANITIZE_REGEX, 'the single Aviator Snoopy plush');
  cleaned = cleaned.replace(INDOOR_DEBRIS_SANITIZE_REGEX, 'dry sunlit dust motes');
  cleaned = cleaned.replace(/\bleaves blow\b/gi, 'dust motes hang');
  for (const [pattern, replacement] of DAMPING_REPLACEMENTS) {
    cleaned = cleaned.replace(pattern, replacement);
  }
  return cleaned.trim().replace(/\s+/g, ' ');
}

/**
 * Separate framing dimension from ShotScale (shot size).
 * A medium shot can be a single, a two-shot, an over-the-shoulder, or a shared depth frame.
 */
export enum CompositionType {
  SINGLE = 'single',
  TWO_SHOT = 'two_shot',
  OVER_THE_SHOULDER = 'over_the_shoulder',
  SHARED_DEPTH_FRAME = 'shared_depth_frame',
  GROUP_TABLEAU = 'group_tableau',
  TACTILE_INSERT = 'tactile_insert',
  POV_EYELINE = 'pov_eyeline',
  EMPTY_THRESHOLD_PILLOW = 'empty_threshold_pillow',
  DISTANT_LANDSCAPE = 'distant_landscape',
}

export enum EditTriggerType {
  ESTABLISHING_ANCHOR = 'establishing_anchor',
  SPEAKER_TURN = 'speaker_turn',
  LISTENER_REACTION_PRE_END = 'listener_reaction_pre_end',
  SHARED_FRAME_PAYOFF = 'shared_frame_payoff',
  ATTENTION_REVEAL_INSERT = 'attention_reveal_insert',
  CONTINUOUS_VO_BRIDGE = 'continuous_vo_bridge',
  PHYSICAL_EXIT_OR_ENTRY = 'physical_exit_or_entry',
  TOPIC_RESET_WIDER = 'topic_reset_wider',
  SMASH_CUT_CONTRAST = 'smash_cut_contrast',
  MA_CODA_HOLD = 'ma_coda_hold',
}

export const SHOT_SCALE_LABELS: Record<ShotScale, string> = {
  [ShotScale.WIDE]: 'Wide (24mm)',
  [ShotScale.MEDIUM_WIDE]: 'Medium-Wide (28mm)',
  [ShotScale.MEDIUM]: 'Medium (35mm)',
  [ShotScale.MEDIUM_CLOSE]: 'Medium Close-Up (50mm)',
  [ShotScale.CLOSE_UP]: 'Close-Up (65mm)',
  [ShotScale.EXTREME_CLOSE]: 'Extreme Close-Up (85mm)',
};

export const SHOT_SCALE_LENS: Record<ShotScale, string> = {
  [ShotScale.WIDE]: '24mm',
  [ShotScale.MEDIUM_WIDE]: '28mm',
  [ShotScale.MEDIUM]: '35mm',
  [ShotScale.MEDIUM_CLOSE]: '50mm',
  [ShotScale.CLOSE_UP]: '65mm',
  [ShotScale.EXTREME_CLOSE]: '85mm',
};

export const COMPOSITION_LABELS: Record<CompositionType, string> = {
  [CompositionType.SINGLE]: 'Isolated Single',
  [CompositionType.TWO_SHOT]: 'Shared Two-Shot',
  [CompositionType.OVER_THE_SHOULDER]: 'Over-the-Shoulder (OTS)',
  [CompositionType.SHARED_DEPTH_FRAME]: 'Shared FG/BG Depth Frame',
  [CompositionType.GROUP_TABLEAU]: 'Ensemble Group Tableau',
  [CompositionType.TACTILE_INSERT]: 'Tactile Prop / Hand Insert',
  [CompositionType.POV_EYELINE]: 'Subjective Eyeline / Sightline',
  [CompositionType.EMPTY_THRESHOLD_PILLOW]: 'Empty Architectural Pillow',
  [CompositionType.DISTANT_LANDSCAPE]: 'Locked Distant Landscape',
};

export const EDIT_TRIGGER_LABELS: Record<EditTriggerType, string> = {
  [EditTriggerType.ESTABLISHING_ANCHOR]: 'Geography & Room Temperature Anchor',
  [EditTriggerType.SPEAKER_TURN]: 'Speaker Turn / Verbal Counterpunch',
  [EditTriggerType.LISTENER_REACTION_PRE_END]: 'Pre-Lap Listener Reaction Before Line Ends',
  [EditTriggerType.SHARED_FRAME_PAYOFF]: 'Hold Shared Frame for Posture Payoff',
  [EditTriggerType.ATTENTION_REVEAL_INSERT]: 'Shift in Character Attention / Tactile Reveal',
  [EditTriggerType.CONTINUOUS_VO_BRIDGE]: 'Continuous VO Carried Across Picture Cut',
  [EditTriggerType.PHYSICAL_EXIT_OR_ENTRY]: 'Clean Frame Exit / Off-Screen Entry Cut',
  [EditTriggerType.TOPIC_RESET_WIDER]: 'Topic Shift / Return to Wider Geography',
  [EditTriggerType.SMASH_CUT_CONTRAST]: 'Acoustic / Scale Smash-Cut Contrast',
  [EditTriggerType.MA_CODA_HOLD]: 'Ozu / Miyazaki Ma Stillness Coda',
};

export const SPOKEN_WORDS_PER_MINUTE = 150;
export const SECONDS_PER_SPOKEN_WORD = 0.4;
export const TARGET_MOVIE_RUNTIME_SEC = 9000; // 150 minutes

export type EditorialActionType = 'CUT' | 'HOLD' | 'REFRAME';

export interface DirectingBookReference {
  id: string;
  bookTitle: string;
  author: string;
  decisionStage: string;
  plannerRule: string;
}

export const DIRECTING_LITERATURE_FRAMEWORK: DirectingBookReference[] = [
  {
    id: 'proferes',
    bookTitle: 'Film Directing Fundamentals',
    author: 'Nicholas T. Proferes',
    decisionStage: 'Decision 1 · Dramatic Beat & Turning Point',
    plannerRule:
      'Read what each character wants, pinpoint the exact word, silence, or physical action where power shifts, and locate the visible behavior carrying that change.',
  },
  {
    id: 'katz',
    bookTitle: 'Film Directing Shot by Shot',
    author: 'Steven D. Katz',
    decisionStage: 'Decisions 2–3 · Staging & Orthogonal Size vs. Composition',
    plannerRule:
      'Translate beats into camera setups while keeping Shot Size independent of Composition (a Medium Two-Shot or 50mm OTS can hold speaker and reactor together without ping-pong singles).',
  },
  {
    id: 'murch',
    bookTitle: 'In the Blink of an Eye',
    author: 'Walter Murch',
    decisionStage: 'Decision 4 · Cut / Hold Timing & Eye-Trace (Rule of Six)',
    plannerRule:
      'Cut or hold for emotion, story advancement, and rhythmic eye-trace — cutting onto a silent listener before a loaded noun finishes when the reaction carries more truth than the speaker’s lips.',
  },
  {
    id: 'glebas',
    bookTitle: 'Directing the Story',
    author: 'Francis Glebas',
    decisionStage: 'Decisions 2–3 · Storyboard Clarity & Anatomical Readability',
    plannerRule:
      'Verify eye direction and anatomical legibility before cutting: ensure the viewer can clearly read the decisive hand gesture, prop, glance, or collar/shoulder posture shift without distance loss or cropping.',
  },
];

export interface FourDecisionShotAnalysis {
  decision1TurningPoint: string;
  decision2BehaviorCarrier: string;
  decision3CurrentFrameSufficiency: string;
  decision4EditorialAction: EditorialActionType;
  decision4FramingAndTiming: string;
}

export interface ShotOverrideInput {
  shotScale?: ShotScale;
  composition?: CompositionType;
  propTrajectory?: PropTrajectoryMode;
}

export interface ShotDecisionRecord {
  cutId: string;
  shotIndex: number;
  sceneStartSec: number;
  movieStartSec: number;
  durationSec: number;
  spokenWordCount: number;
  speechDurationSec: number;
  pauseAndActionSec: number;
  voContinuityGroup: string | null;
  shotSize: ShotScale;
  composition: CompositionType;
  cameraSetupId: string;
  generatedClipIds: string[];
  subjectInFrame: string;
  screenplayCue: string;
  whatAudienceNeedsToSee: string;
  whySizeAndComposition: string;
  reasonToCutOrHold: string;
  editTrigger: EditTriggerType;
  editorialLens?: EditorialLens;
  cutawayTier?: CutawayTier;
  saySeeTrigger?: string | null;
  bridgePurpose?: string | null;
  referenceHighlightRef?: string | null;
  fourDecisions: FourDecisionShotAnalysis;
  cutSpec: CutAnimationSpec;
}

export interface SceneCoveragePlan {
  sceneNumber: number;
  legacyCutCount: number;
  cameraSetupsCount: number;
  generatedClipsCount: number;
  finishedShotsCount: number;
  editPointsCount: number;
  pageCountEstimate: number;
  spokenWordsTotal: number;
  speechTimeSec: number;
  pauseAndActionTimeSec: number;
  sceneDurationSec: number;
  movieStartSec: number;
  movieEndSec: number;
  durationUncertain: boolean;
  uncertaintyNote: string | null;
  framingPatternSummary: string;
  scenePacingMode: ScenePacingMode;
  editorialLens: EditorialLens;
  planMode: PlanMode;
  defaultPlanMode: PlanMode;
  coverageReelsPlan: SceneCoverageReelsPlan | null;
  shots: ShotDecisionRecord[];
}

export interface ScenePlanBuildOptions {
  planMode?: PlanMode;
  customScriptBeats?: ScriptBeatSpec[];
}

export interface LegacyCompilerAuditReport {
  legacyTotalCompiledCuts: number;
  formulaBreakdown: string;
  scene001CutCount: number;
  fourCutSceneCount: number;
  fiveCutSceneCount: number;
  screenplayFieldsReadByLegacy: {
    field: string;
    legacyUsage: string;
    limitation: string;
  }[];
  auditAnswers: {
    question: string;
    finding: string;
    codeEvidence: string;
  }[];
  decisionProvenance: {
    sourceCategory: 'Code-Derived Rule' | 'Hand-Authored Shot Sheet' | 'Previously Undocumented Heuristic';
    items: string[];
  }[];
  scene030Comparison: {
    legacyBehavior: string;
    revisedBehavior: string;
  };
}

export interface JunoEditorialReferenceReport {
  coverageAvailabilityStatement: string;
  audioAvailabilityStatement: string;
  shotSizeVsCompositionRule: string;
  editorialPatterns: {
    patternId: string;
    title: string;
    whenUsed: string;
    whatAudienceSees: string;
    editorialInterpretation: string;
    appliedScenesInMovie: string;
  }[];
}

export interface MovieCoverageAndRuntimeReport {
  legacyCompiledCuts: number;
  revisedCameraSetups: number;
  revisedGeneratedClips: number;
  revisedFinishedShots: number;
  revisedEditPoints: number;
  totalSpokenWords: number;
  totalSpeechSec: number;
  totalPauseAndActionSec: number;
  projectedRuntimeSec: number;
  projectedRuntimeFormatted: string;
  targetRuntimeSec: number;
  targetRuntimeFormatted: string;
  varianceFromTargetSec: number;
  actSummaries: {
    act: string;
    sceneRange: string;
    sceneCount: number;
    legacyCuts: number;
    cameraSetups: number;
    finishedShots: number;
    runtimeSec: number;
  }[];
  uncertainDurationScenes: {
    sceneNumber: number;
    slugline: string;
    pages: string;
    estimatedDurationSec: number;
    reason: string;
  }[];
}

function cleanActionText(raw: string): string {
  return sanitizeScreenplayTextForLocked2D(raw);
}

export function countSpokenWords(line: string | null): number {
  if (!line) return 0;
  const stripped = line.replace(/\([^)]*\)/g, ' ').trim();
  if (!stripped) return 0;
  return stripped.split(/\s+/).filter(Boolean).length;
}

export function formatTimecodeMMSS(totalSeconds: number): string {
  const rounded = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function resolveValidVoiceId(voiceId: string | undefined): string {
  if (voiceId && VOICE_PROFILES[voiceId]) {
    return voiceId;
  }
  return 'freddie';
}

function parseRawPageWeight(pages: string): number {
  const cleaned = pages.replace(/[^0-9-]/g, '');
  if (!cleaned) return 1.0;
  const parts = cleaned.split('-').map((n) => parseInt(n, 10)).filter((n) => !Number.isNaN(n));
  if (parts.length === 1) return 0.48;
  if (parts.length >= 2) {
    const diff = Math.max(0, parts[1] - parts[0]);
    return diff === 0 ? 0.48 : diff + 0.35;
  }
  return 1.0;
}

const TOTAL_RAW_PAGE_WEIGHT = MOVIE_SCENES_135.reduce(
  (acc, s) => acc + parseRawPageWeight(s.pages),
  0
);
const TOTAL_SCREENPLAY_DRAMATIC_PAGES = 149.0; // pp. 2-150

export function getNormalizedScenePages(scene: MovieSceneSpec): number {
  const raw = parseRawPageWeight(scene.pages);
  return Number(((raw / TOTAL_RAW_PAGE_WEIGHT) * TOTAL_SCREENPLAY_DRAMATIC_PAGES).toFixed(2));
}

function makeClipIds(cutId: string, durationSec: number): string[] {
  const clipCount = Math.max(1, Math.ceil(durationSec / 15));
  return Array.from({ length: clipCount }, (_, idx) =>
    clipCount === 1 ? `CLIP-${cutId}` : `CLIP-${cutId}-P${idx + 1}`
  );
}

interface BlueprintShotSeed {
  suffix: string;
  title: string;
  shotSize: ShotScale;
  composition: CompositionType;
  setupKey: string;
  subjectInFrame: string;
  screenplayCue: string;
  whatAudienceNeedsToSee: string;
  whySizeAndComposition: string;
  reasonToCutOrHold: string;
  editTrigger: EditTriggerType;
  actionBody: string;
  spokenLine: string | null;
  speechMode: SpeechMode;
  voiceProfileId: string;
  voContinuityGroup?: string | null;
  pauseHoldSec: number;
  minActionSec?: number;
  propTrajectory?: PropTrajectoryMode;
  exitOrEntryVector?: string | null;
  cadence?: CelCadence;
  cutawayTier?: CutawayTier;
  saySeeTrigger?: string | null;
  bridgePurpose?: string | null;
  referenceHighlightRef?: string | null;
  fourDecisions?: FourDecisionShotAnalysis;
}

function deriveFourDecisionAnalysis(params: {
  shotIndex: number;
  prevShotSize: ShotScale | null;
  prevComposition: CompositionType | null;
  prevSetupId: string | null;
  shotSize: ShotScale;
  composition: CompositionType;
  setupId: string;
  subjectInFrame: string;
  screenplayCue: string;
  whatAudienceNeedsToSee: string;
  whySizeAndComposition: string;
  reasonToCutOrHold: string;
  editTrigger: EditTriggerType;
  speechMode: SpeechMode;
  voiceProfileId: string;
}): FourDecisionShotAnalysis {
  const speakerLabel = VOICE_PROFILES[params.voiceProfileId]?.displayName ?? params.voiceProfileId;
  const decision1TurningPoint = `Beat shift on cue: ${params.screenplayCue}`;

  let carrierRolePrefix: string;
  if (params.editTrigger === EditTriggerType.LISTENER_REACTION_PRE_END) {
    carrierRolePrefix = `Non-speaking reactor / posture carrier (refuses blind speaker auto-framing on ${speakerLabel}): `;
  } else if (
    params.composition === CompositionType.TACTILE_INSERT ||
    params.composition === CompositionType.EMPTY_THRESHOLD_PILLOW ||
    params.composition === CompositionType.DISTANT_LANDSCAPE ||
    params.composition === CompositionType.POV_EYELINE
  ) {
    carrierRolePrefix =
      params.speechMode === SpeechMode.OFFSCREEN_VOICEOVER
        ? `Tactile prop / environmental carrier under ${speakerLabel}'s continuous V.O.: `
        : 'Tactile prop / spatial threshold carrier (zero dialogue lip-sync needed): ';
  } else if (
    params.composition === CompositionType.TWO_SHOT ||
    params.composition === CompositionType.SHARED_DEPTH_FRAME ||
    params.composition === CompositionType.GROUP_TABLEAU
  ) {
    carrierRolePrefix = `Shared multi-body posture carrier (${params.subjectInFrame}): `;
  } else if (params.speechMode === SpeechMode.ONSCREEN_LIP_SYNC) {
    carrierRolePrefix = `Active speaker & facial micro-acting carrier (${speakerLabel} — ${params.subjectInFrame}): `;
  } else {
    carrierRolePrefix = `Silent physical behavior carrier (${params.subjectInFrame}): `;
  }
  const decision2BehaviorCarrier = `${carrierRolePrefix}${params.whatAudienceNeedsToSee}`;

  let decision3CurrentFrameSufficiency: string;
  if (params.shotIndex === 1 || !params.prevShotSize || !params.prevComposition) {
    decision3CurrentFrameSufficiency = `Scene-opening setup (${params.setupId}): no prior active frame exists in this scene, so ${SHOT_SCALE_LABELS[params.shotSize]} · ${COMPOSITION_LABELS[params.composition]} must establish geography and eye-trace from Frame 0.`;
  } else if (
    params.editTrigger === EditTriggerType.SHARED_FRAME_PAYOFF ||
    params.editTrigger === EditTriggerType.MA_CODA_HOLD
  ) {
    decision3CurrentFrameSufficiency = `Prior ${SHOT_SCALE_LABELS[params.prevShotSize]} · ${COMPOSITION_LABELS[params.prevComposition]} (${params.prevSetupId}) transitions into ${SHOT_SCALE_LABELS[params.shotSize]} · ${COMPOSITION_LABELS[params.composition]}, which is sufficient to hold both spatial tension and resting stillness unbroken without unmotivated ping-pong cuts.`;
  } else if (params.prevSetupId === params.setupId) {
    decision3CurrentFrameSufficiency = `Reuses established camera axis ${params.setupId} at ${SHOT_SCALE_LABELS[params.shotSize]} · ${COMPOSITION_LABELS[params.composition]} after ${SHOT_SCALE_LABELS[params.prevShotSize]} because the prior tighter framing excluded room posture and spatial reset.`;
  } else {
    decision3CurrentFrameSufficiency = `Prior ${SHOT_SCALE_LABELS[params.prevShotSize]} · ${COMPOSITION_LABELS[params.prevComposition]} (${params.prevSetupId}) cannot show "${params.subjectInFrame}" with clear anatomical/prop readability without distance loss or sightline mismatch — motivating a clean switch to ${params.setupId}.`;
  }

  let decision4EditorialAction: EditorialActionType = 'CUT';
  if (
    params.editTrigger === EditTriggerType.SHARED_FRAME_PAYOFF ||
    params.editTrigger === EditTriggerType.MA_CODA_HOLD
  ) {
    decision4EditorialAction = 'HOLD';
  } else if (
    params.editTrigger === EditTriggerType.TOPIC_RESET_WIDER ||
    (params.prevSetupId !== null && params.prevSetupId === params.setupId)
  ) {
    decision4EditorialAction = 'REFRAME';
  }

  const decision4FramingAndTiming = `${decision4EditorialAction} -> ${SHOT_SCALE_LABELS[params.shotSize]} · ${COMPOSITION_LABELS[params.composition]} (${EDIT_TRIGGER_LABELS[params.editTrigger]}): ${params.whySizeAndComposition} ${params.reasonToCutOrHold}`;

  return {
    decision1TurningPoint,
    decision2BehaviorCarrier,
    decision3CurrentFrameSufficiency,
    decision4EditorialAction,
    decision4FramingAndTiming,
  };
}

function buildCutSpecFromSeed(
  scene: MovieSceneSpec,
  seed: BlueprintShotSeed,
  override?: ShotOverrideInput
): {
  cutSpec: CutAnimationSpec;
  finalScale: ShotScale;
  finalComposition: CompositionType;
  spokenWords: number;
  speechSec: number;
  pauseSec: number;
  durationSec: number;
} {
  const loc = MASTER_LOCATION_BIBLE[scene.locationKey];
  const isInterior = loc ? loc.isInterior : !scene.slugline.startsWith('EXT.');
  const scenePrefix = `S${String(scene.sceneNumber).padStart(3, '0')}`;
  const cutId = `${scenePrefix}-${seed.suffix}`;
  const finalScale = override?.shotScale ?? seed.shotSize;
  const finalComposition = override?.composition ?? seed.composition;
  const finalTrajectory =
    override?.propTrajectory ?? seed.propTrajectory ?? PropTrajectoryMode.STATIC_IN_PLACE;
  const lens = SHOT_SCALE_LENS[finalScale];

  const charDisplayNames = scene.characterKeys.map(
    (k) => CHARACTER_REFERENCE_BIBLE[k]?.characterName ?? k
  );
  const charTokens = scene.characterKeys
    .map((k) => CHARACTER_REFERENCE_BIBLE[k]?.lookRefId)
    .filter((id): id is string => Boolean(id));

  const safeAction = cleanActionText(seed.actionBody);
  const finalSpeechMode = seed.spokenLine ? seed.speechMode : SpeechMode.NONE;
  const finalSpokenLine = finalSpeechMode === SpeechMode.NONE ? null : seed.spokenLine;
  const voiceId = resolveValidVoiceId(seed.voiceProfileId);

  const spokenWords = countSpokenWords(finalSpokenLine);
  const speechSec = Number((spokenWords * SECONDS_PER_SPOKEN_WORD).toFixed(1));
  const rawDuration = Math.max(
    seed.minActionSec ?? 3.2,
    Number((speechSec + seed.pauseHoldSec).toFixed(1))
  );
  const durationSec = Number(rawDuration.toFixed(1));
  const pauseSec = Number(Math.max(0, durationSec - speechSec).toFixed(1));

  let resolvedVector = seed.exitOrEntryVector ?? '';
  let resolvedPlateRule = `Generate clean single Frame-0 keyframe for ${cutId} (${lens}, ${COMPOSITION_LABELS[finalComposition]}) locking ${loc?.name ?? scene.slugline} architecture and character wardrobe.`;
  const wholeDurSec = Math.max(2, Math.min(13, Math.ceil(rawDuration - 1e-9)));
  if (finalTrajectory === PropTrajectoryMode.EXIT_FRAME_CLEAN) {
    resolvedVector =
      resolvedVector ||
      'Prop or actor crosses cleanly past the frame border and remains 100% off-screen through the closing frame.';
    resolvedPlateRule =
      'Frame 0 anchors subject cleanly before irreversible exit past the frame border.';
  } else if (finalTrajectory === PropTrajectoryMode.ENTER_FROM_OFFSCREEN) {
    resolvedVector =
      resolvedVector ||
      'Frame 0 begins clear; prop enters briskly from off-screen on a real-time 9.8 m/s2 trajectory and settles.';
    resolvedPlateRule =
      'Frame 0 starts completely clear of any mid-air object prior to off-screen ballistic entry.';
  } else if (finalTrajectory === PropTrajectoryMode.HAND_PUPPETED_ARC) {
    resolvedVector =
      resolvedVector ||
      'Actor physically grips prop throughout banking arc and exits doorway cleanly without self-levitation.';
    resolvedPlateRule =
      'Frame 0 shows prop physically gripped in hand with zero detached floating.';
  } else if (override?.propTrajectory) {
    resolvedVector = '';
  }

  const fgClean = loc
    ? cleanActionText(loc.foregroundAnchor)
    : 'Practical foreground architectural frame edge';
  const bgClean = loc
    ? cleanActionText(loc.backgroundAnchor)
    : 'Period 1981 practical background architecture';
  const archClean = loc
    ? cleanActionText(loc.architectureAndLighting)
    : 'Naturalistic 1981 period cel lighting';
  const envClean = loc
    ? cleanActionText(loc.environmentalClock)
    : 'Practical shadows and ambient room tone hold steady.';

  const pad3 = String(scene.sceneNumber).padStart(3, '0');
  const cutSpec: CutAnimationSpec = {
    cutId,
    title: `Scene ${pad3} · ${seed.title}`,
    singleKeyframeRef: `production_drive/SC_${pad3}/02_KEYFRAMES/${cutId}.png`,
    actionPrompt: `Locked ${lens} ${finalScale.replace('_', '-')} (${COMPOSITION_LABELS[finalComposition]}) inside ${loc?.name ?? scene.slugline}. ${safeAction}`,
    spokenLine: finalSpokenLine,
    speechMode: finalSpeechMode,
    voiceProfileId: voiceId,
    framingLens: `${lens} (${COMPOSITION_LABELS[finalComposition]})`,
    shotScale: finalScale,
    isInterior,
    canonicalRoomRef: loc?.canonicalRoomRef ?? scene.locationKey,
    canonicalPropRefs: loc ? [...loc.canonicalProps] : [],
    characterLookRefs: charTokens,
    propTrajectory: finalTrajectory,
    frame0PlateRule: resolvedPlateRule,
    exitOrEntryVector: resolvedVector,
    cutawayTier: seed.cutawayTier ?? 'CORE',
    saySeeTrigger: seed.saySeeTrigger ?? null,
    bridgePurpose: seed.bridgePurpose ?? null,
    referenceHighlightRef: seed.referenceHighlightRef ?? null,
    editorialLens: resolveSceneEditorialLens(scene),
    depthStaging: {
      foreground:
        finalScale === ShotScale.CLOSE_UP || finalScale === ShotScale.EXTREME_CLOSE
          ? cleanActionText(`${seed.subjectInFrame} crisp in primary plane at ${lens}`)
          : fgClean,
      midground: cleanActionText(
        `${seed.subjectInFrame} (${charDisplayNames.slice(0, 2).join(' & ') || 'Environment'}) staged cleanly in ${loc?.name ?? scene.slugline}`
      ),
      background: bgClean,
      lightingAndDof: `${archClean}; locked ${lens} depth separation`,
      environmentalClock: envClean,
    },
    timedBeats: [
      {
        window: '0s-1s',
        phase: 'anticipation',
        instruction: cleanActionText(
          `Anchor ${COMPOSITION_LABELS[finalComposition]} on ${seed.subjectInFrame}; ${seed.screenplayCue.replace(/"/g, "'").slice(0, 90)}.`
        ),
      },
      {
        window: `1s-${Math.max(2, wholeDurSec - 1)}s`,
        phase:
          finalTrajectory === PropTrajectoryMode.EXIT_FRAME_CLEAN
            ? 'frame_exit'
            : 'real_time_action',
        instruction: safeAction,
      },
      {
        window: `${Math.max(2, wholeDurSec - 1)}s-${wholeDurSec}s`,
        phase: 'ma_hold',
        instruction: cleanActionText(seed.reasonToCutOrHold),
      },
    ],
    microActingNote: cleanActionText(
      `${seed.whatAudienceNeedsToSee} ${seed.whySizeAndComposition}`
    ),
    recommendedCelCadence: seed.cadence ?? CelCadence.TWOS_12IN24,
  };

  return {
    cutSpec,
    finalScale,
    finalComposition,
    spokenWords,
    speechSec,
    pauseSec,
    durationSec,
  };
}

// ============================================================================
// BESPOKE SCENE PLANS FOR BENCHMARK SCENES (001, 015, 030, 038, 120)
// ============================================================================

interface Scene001Annotation {
  cutId: string;
  composition: CompositionType;
  setupKey: string;
  subjectInFrame: string;
  screenplayCue: string;
  whatAudienceNeedsToSee: string;
  whySizeAndComposition: string;
  reasonToCutOrHold: string;
  editTrigger: EditTriggerType;
  voContinuityGroup: string | null;
  durationSec: number;
  fourDecisions?: FourDecisionShotAnalysis;
}

/**
 * Keyed by immutable cutId (inspired by setpixel/storyboard-fountain anchor IDs)
 * so annotations never drift positionally from SCENE_01_17_CUTS in pipelineRules.ts.
 */
const SCENE_001_ANNOTATIONS: Record<string, Scene001Annotation> = {
  '00': {
    cutId: '00',
    composition: CompositionType.SHARED_DEPTH_FRAME,
    setupKey: 'SETUP-S001-BEDROOM-W',
    subjectInFrame: 'Freddie Flores (17) sketching at sunlit oak desk under open car-free casement window in bedroom master',
    screenplayCue: 'FADE IN: INT. FLORES HOUSE - FREDDIE\'S BEDROOM - LATE AFTERNOON — Freddie hunches over drawing paper in warm July glare (p. 2).',
    whatAudienceNeedsToSee: 'Full four-wall 1981 Santa Amelia bedroom geography: Freddie anchored in his wooden chair, blue tissue box on desk, brown kraft grocery sack by bed, and car-free Maple Street outside.',
    whySizeAndComposition: '24mm Wide Shared FG/BG Depth Frame establishes every prop anchor (tissue box, floor sack, unplugged wall A/C, open window) before tactile inserts begin.',
    reasonToCutOrHold: 'Hold 5.5s on Freddie’s rhythmic drawing posture and summer dust motes, then cut straight to an 85mm macro insert of the vine charcoal tip.',
    editTrigger: EditTriggerType.ESTABLISHING_ANCHOR,
    voContinuityGroup: null,
    durationSec: 5.5,
  },
  '01': {
    cutId: '01',
    composition: CompositionType.TACTILE_INSERT,
    setupKey: 'SETUP-S001-CHARCOAL-ECU',
    subjectInFrame: 'Macro vine charcoal tip & Freddie’s right fingers pulling one dry black contour line across paper tooth',
    screenplayCue: '"A stick of vine charcoal hovers over heavy drawing paper." (p. 2)',
    whatAudienceNeedsToSee: 'The physical grain of dry vine charcoal biting heavy drawing paper and Freddie’s right hand lifting cleanly out of frame.',
    whySizeAndComposition: '85mm Extreme Close-Up Tactile Insert fills the screen with paper tooth and charcoal dust, contrasting sharply with Cut 00’s 24mm room wide.',
    reasonToCutOrHold: 'Cut on Freddie’s right hand and charcoal stick clearing the right frame border (EXIT_FRAME_CLEAN) to reveal the full sheet overhead.',
    editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
    voContinuityGroup: null,
    durationSec: 4.8,
  },
  '02': {
    cutId: '02',
    composition: CompositionType.TACTILE_INSERT,
    setupKey: 'SETUP-S001-DRAWING-CU',
    subjectInFrame: '90-degree overhead of crowded Rivera-style working-forearms charcoal sheet flat on oak desk (zero text)',
    screenplayCue: '"CLOSE ON THE PAPER: Dozens of muscular forearms and calloused hands crowd the sheet in stark black and white... Every set of knuckles looks slightly, maddeningly wrong." (p. 2)',
    whatAudienceNeedsToSee: 'Dozens of muscular forearms gripping wrenches and hoes with overworked knuckle joints — flanked by charcoal stick, gray kneaded eraser, and yellow pencil.',
    whySizeAndComposition: '50mm top-down Close-Up Tactile Insert lets the viewer read the anatomy obsession across the whole sheet without readable English typography.',
    reasonToCutOrHold: 'Cut after Freddie’s left fingertips flick charcoal crumbs off the corner and exit bottom-frame so we meet Freddie studying his own hand.',
    editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
    voContinuityGroup: null,
    durationSec: 5.2,
  },
  '03': {
    cutId: '03',
    composition: CompositionType.SINGLE,
    setupKey: 'SETUP-S001-REVERSE-MCU',
    subjectInFrame: 'Freddie (17, neat D.A. hair, pink summer-cold nose) flexing his raised left knuckles before squinting eyes',
    screenplayCue: '"ALFREDO \'FREDDIE\' FLORES, 17... nose pink from a ferocious summer head cold -- squints at his own left hand. He flexes his fingers." (p. 2)',
    whatAudienceNeedsToSee: 'Freddie’s observant artist eyes, congested pink nose, and live left knuckles held up together as his own anatomical reference.',
    whySizeAndComposition: '50mm reverse Medium Close-Up Single frames both his squinting gaze and flexed left knuckles simultaneously against the bedroom doorway behind him.',
    reasonToCutOrHold: 'Freddie frowns at the knuckle joint and reaches down toward the pad, motivating the 65mm kneaded-eraser insert.',
    editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
    voContinuityGroup: null,
    durationSec: 5.8,
  },
  '04': {
    cutId: '04',
    composition: CompositionType.TACTILE_INSERT,
    setupKey: 'SETUP-S001-ERASER-CU',
    subjectInFrame: 'Freddie’s right fingers pinching gray kneaded putty eraser, dabbing charcoal knuckles twice & exiting top-right',
    screenplayCue: '"Sketches a joint. Frowns. Rubs it out with a kneaded eraser." (p. 2)',
    whatAudienceNeedsToSee: 'Perfectionist erasing friction — with the putty kept pinched in Freddie’s fingers as hand+eraser exit top-right cleanly so zero eraser snap-back can occur.',
    whySizeAndComposition: '65mm 45-degree Close-Up Tactile Insert isolates paper smudges and putty lifting graphite cleanly before clearing the frame.',
    reasonToCutOrHold: 'Cut the instant hand and pinched putty clear the upper-right border and bare sketch paper holds still, right as a sneeze ambushes him.',
    editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
    voContinuityGroup: null,
    durationSec: 5.0,
  },
  '05': {
    cutId: '05',
    composition: CompositionType.SINGLE,
    setupKey: 'SETUP-S001-SNEEZE-MED',
    subjectInFrame: 'Freddie at desk ambushed by head-cold sneeze, snatching tissue from blue box & pitching ball downward off-frame',
    screenplayCue: '"A sudden SNEEZE ambushes him. He grabs a Kleenex from a box on his desk, misses, snags a second tissue, and tosses the crumpled ball..." (p. 2)',
    whatAudienceNeedsToSee: 'The ferocious summer head-cold sneeze that keeps Freddie off Flight 245, plus a brisk downward wrist flick sending the crumpled tissue 100% off-frame bottom-right.',
    whySizeAndComposition: '35mm Medium Single gives waist-up room for the sneeze recoil, tissue snatch, and clean downward throw vector without showing the floor sack yet.',
    reasonToCutOrHold: 'Cut on the tissue ball crossing 100% past bottom-right frame edge so Cut 06 can complete the ballistic drop at real 9.8 m/s² gravity.',
    editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
    voContinuityGroup: null,
    durationSec: 6.2,
  },
  '06': {
    cutId: '06',
    composition: CompositionType.TACTILE_INSERT,
    setupKey: 'SETUP-S001-SACK-CU',
    subjectInFrame: 'Low floor-level brown kraft grocery sack beside bed catching fast-dropping tissue ball from off-screen top-left',
    screenplayCue: '"...and tosses the crumpled ball toward a brown paper grocery sack beside his three-quarter bed." (p. 2)',
    whatAudienceNeedsToSee: 'Empty air above the sack at Frame 0 followed by a crisp 0.6s ballistic drop into the kraft sack — eliminating mid-air slow-motion hovering.',
    whySizeAndComposition: '35mm low floor-level Close-Up Tactile Insert isolates the upright paper grocery sack and oak floorboards for an unmistakable gravity payoff.',
    reasonToCutOrHold: 'Hold as the kraft rim settles still, then cut up to the sunlit window sill as Freddie’s wry voiceover begins.',
    editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
    voContinuityGroup: null,
    durationSec: 4.0,
  },
  '07': {
    cutId: '07',
    composition: CompositionType.POV_EYELINE,
    setupKey: 'SETUP-S001-WINDOW-MCU',
    subjectInFrame: 'Tight window-sill & desk-corner view (desk chair excluded behind camera) onto car-free Maple Street July heat shimmer',
    screenplayCue: '"July heat shimmers outside the open window." / FREDDIE (V.O.): "If you\'ve never spent July in Santa Amelia, California, with a summer head cold and the air conditioner unplugged..." (p. 2)',
    whatAudienceNeedsToSee: 'Oppressive July heat waves shimmering outside the open casement window while weighted sketch paper rustles on the desk corner — without showing an empty desk chair.',
    whySizeAndComposition: '50mm Medium Close-Up Eyeline Sill Framing excludes the desk chair behind the lens (fixing the empty-chair continuity bug) while pairing heat haze with VO.',
    reasonToCutOrHold: 'Carry continuous VO stem (S001-VO-SINUSES) across the picture cut to the unplugged wall A/C unit right on "Even healthy, air conditioning..."',
    editTrigger: EditTriggerType.CONTINUOUS_VO_BRIDGE,
    voContinuityGroup: 'S001-VO-SINUSES',
    durationSec: 13.6,
  },
  '08': {
    cutId: '08',
    composition: CompositionType.TACTILE_INSERT,
    setupKey: 'SETUP-S001-AC-ECU',
    subjectInFrame: 'Silent beige wall-mounted A/C switched OFF with coiled gray three-prong cord beside empty ivory outlet',
    screenplayCue: '"The wall-mounted air conditioner sits switched OFF, its cord coiled neatly around the plug." / FREDDIE (V.O.): "Even healthy, air conditioning stuffs me right up." (p. 2)',
    whatAudienceNeedsToSee: 'Concrete visual proof of the switched-OFF dial and unplugged three-prong cord hanging motionless beside the empty wall socket.',
    whySizeAndComposition: '85mm Extreme Close-Up Tactile Insert without people accentuates the dead appliance and open outlet while locking Freddie’s continuous VO timbre.',
    reasonToCutOrHold: 'Carry the same unbroken Freddie VO stem across the cut to his crowded nightstand medicine bottles on "Mom says bad sinuses..."',
    editTrigger: EditTriggerType.CONTINUOUS_VO_BRIDGE,
    voContinuityGroup: 'S001-VO-SINUSES',
    durationSec: 4.5,
  },
  '09': {
    cutId: '09',
    composition: CompositionType.TACTILE_INSERT,
    setupKey: 'SETUP-S001-NIGHTSTAND-CU',
    subjectInFrame: 'Three amber medicine bottles, two nasal sprays, foil blister sleeve & framed Flores family photo on nightstand',
    screenplayCue: 'FREDDIE (V.O.): "Mom says bad sinuses are the one heirloom the Flores family brought intact across the border." (p. 2)',
    whatAudienceNeedsToSee: 'Irene’s pharmacy arsenal sitting right beside the wood-framed Flores family photo — tying sinus medicine directly to family inheritance.',
    whySizeAndComposition: '50mm nightstand Close-Up Tactile Insert frames amber glass, nasal sprays, and the family portrait together under one continuous VO stem.',
    reasonToCutOrHold: 'As VO concludes and household packing noise erupts down the hall, cut wide into Mama’s bedroom.',
    editTrigger: EditTriggerType.CONTINUOUS_VO_BRIDGE,
    voContinuityGroup: 'S001-VO-SINUSES',
    durationSec: 7.2,
  },
  '10A': {
    cutId: '10A',
    composition: CompositionType.SINGLE,
    setupKey: 'SETUP-S001-MAMA-W',
    subjectInFrame: 'Irene Flores (early 40s, navy Sunday travel suit) folding pastel blouses into open leather suitcase on double bed',
    screenplayCue: '"From down the hall, the household is loud with life -- drawers slamming, Spanish and English colliding..." (p. 2)',
    whatAudienceNeedsToSee: 'Irene’s brisk pre-flight packing choreography inside the parents’ bedroom (establishing the crocheted bedspread and crucifix seen again in Scene 020).',
    whySizeAndComposition: '28mm Wide Single establishes Mama’s room geography and open hallway door before stepping in closer for her shouted warning.',
    reasonToCutOrHold: 'Cut closer to a 50mm Medium Close-Up right as Irene pauses with a blouse and turns her head toward the open hallway doorway.',
    editTrigger: EditTriggerType.ESTABLISHING_ANCHOR,
    voContinuityGroup: null,
    durationSec: 5.0,
  },
  '10B': {
    cutId: '10B',
    composition: CompositionType.SINGLE,
    setupKey: 'SETUP-S001-MAMA-MCU',
    subjectInFrame: 'Irene turning toward open hallway doorway calling out down the hall to Lorene',
    screenplayCue: 'IRENE: "Lorene! Leave the Snoopy! Your Aunt Matilda is dying, we\'re not opening a toy store in Mexico City!" (p. 2)',
    whatAudienceNeedsToSee: 'Irene’s warm maternal exasperation and crisp on-screen lip-sync projecting down the hallway.',
    whySizeAndComposition: '50mm Medium Close-Up Single steps cleanly in from Cut 10A’s 28mm wide, isolating Irene’s expressive face and navy travel lapel.',
    reasonToCutOrHold: 'Cut low to the sunny hallway threshold floor as Irene’s shout echoes down the corridor toward the sisters’ room.',
    editTrigger: EditTriggerType.SPEAKER_TURN,
    voContinuityGroup: null,
    durationSec: 8.0,
  },
  '10C': {
    cutId: '10C',
    composition: CompositionType.EMPTY_THRESHOLD_PILLOW,
    setupKey: 'SETUP-S001-CAT-FLOOR-MCU',
    subjectInFrame: 'Low floor-level calico housecat padding left-to-right across sunlit hallway runner & exiting right (zero leaves)',
    screenplayCue: 'Domestic hallway threshold beat bridging Mama’s doorway to the sisters’ doorway down the hall (p. 2).',
    whatAudienceNeedsToSee: 'Lived-in Flores household warmth at floor level — framed tightly on paws and woven runner with zero human legs and zero indoor leaves.',
    whySizeAndComposition: '50mm low floor-level Medium Close-Up Pillow Frame guides the viewer’s eye left-to-right across the threshold without awkward wide human framing.',
    reasonToCutOrHold: 'Cut on the calico cat’s tail clearing the right border to a 28mm one-point hallway view as Lorene bursts out puppet-flying Aviator Snoopy.',
    editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
    voContinuityGroup: null,
    durationSec: 4.5,
  },
  '10D': {
    cutId: '10D',
    composition: CompositionType.SINGLE,
    setupKey: 'SETUP-S001-HALL-SNOOPY-MW',
    subjectInFrame: 'Lorene (12) darting out sisters’ doorway holding & banking single goggled Aviator Snoopy plush in both hands',
    screenplayCue: '"...a portable stereo blasting Disco-era pop..." — Lorene pretend-flying her single Pilot Snoopy out into the sunlit corridor (p. 2).',
    whatAudienceNeedsToSee: 'Twelve-year-old Lorene’s playful airplane arc with the single goggled Aviator Snoopy gripped firmly in both hands (no self-levitation, zero indoor leaves).',
    whySizeAndComposition: '28mm Medium-Wide one-point hallway frame stages the silver boombox in foreground while giving Lorene full doorway arc room to bank and duck back inside.',
    reasonToCutOrHold: 'Cut into the sisters’ bedroom right as Lorene ducks cleanly back through the open doorway clutching Aviator Snoopy.',
    editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
    voContinuityGroup: null,
    durationSec: 6.2,
  },
  '11A': {
    cutId: '11A',
    composition: CompositionType.TWO_SHOT,
    setupKey: 'SETUP-S001-SISTERS-W',
    subjectInFrame: 'Esperanza (14) kneeling by suitcase left while Lorene (12) hugs single goggled Aviator Snoopy to her chest right',
    screenplayCue: 'LORENE: "Just the pilot one, Mama! He\'s got goggles, he likes airplanes!" (p. 2)',
    whatAudienceNeedsToSee: 'Both sisters alive and bantering in their shared room while Lorene retains the single goggled Pilot Snoopy hugged against her chest through the closing frame (no snap-back).',
    whySizeAndComposition: '28mm Wide Shared Two-Shot holds Esperanza’s packing posture and Lorene’s passionate defense of Aviator Snoopy in one balanced bedroom tableau.',
    reasonToCutOrHold: 'Cut to a 50mm suitcase insert of Lorene’s hands scooping the single goggled Snoopy cleanly out of the red suitcase.',
    editTrigger: EditTriggerType.SPEAKER_TURN,
    voContinuityGroup: null,
    durationSec: 5.6,
  },
  '11B': {
    cutId: '11B',
    composition: CompositionType.TACTILE_INSERT,
    setupKey: 'SETUP-S001-SUITCASE-CU',
    subjectInFrame: 'Single goggled Aviator Snoopy nestled atop folded dresses inside open red suitcase, scooped cleanly out top-right',
    screenplayCue: 'Tactile close-up of the single brown-goggled Pilot Snoopy plush that reappears on Flight 245 in Scene 014 (p. 2 / p. 13).',
    whatAudienceNeedsToSee: 'The stitched leatherette flight goggles and red scarf on the single Aviator Snoopy before Lorene’s hands lift him 100% out of frame.',
    whySizeAndComposition: '50mm Close-Up Tactile Insert plants the iconic Pilot Snoopy prop clearly in memory and ends on motionless folded dresses after exit.',
    reasonToCutOrHold: 'Once Lorene’s hands and Snoopy clear top-right frame border, cut back to Freddie’s bedroom desk for his wry reaction and June flashback VO.',
    editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
    voContinuityGroup: null,
    durationSec: 4.4,
  },
  '12': {
    cutId: '12',
    composition: CompositionType.SINGLE,
    setupKey: 'SETUP-S001-CODA-MCU',
    subjectInFrame: 'Freddie at oak desk offering a fond wry smile toward open doorway before shading charcoal knuckles (zero paper text)',
    screenplayCue: '"Freddie\'s mouth twitches. He turns back to his charcoal drawing..." / FREDDIE (V.O.): "Hands were my hangup. Back in June, before summer vacation let out over at Santa Amelia High..." (p. 3)',
    whatAudienceNeedsToSee: 'Freddie’s unsentimental big-brother smile at Lorene’s airplane line, settling back into tonal charcoal shading (zero English letters on paper) as VO bridges to June 1981.',
    whySizeAndComposition: '50mm over-shoulder Medium Close-Up Single catches both his wry cheek twitch and charcoal knuckle strokes while pre-lapping Scene 002.',
    reasonToCutOrHold: 'Hold steady through "...erasing the same set of knuckles six times..." and cut straight to Mr. Landesman’s flickering fluorescent art room in Scene 002.',
    editTrigger: EditTriggerType.MA_CODA_HOLD,
    voContinuityGroup: null,
    durationSec: 11.2,
  },
};

function buildScene001Plan(
  scene: MovieSceneSpec,
  movieStartSec: number,
  overrides?: Record<string, ShotOverrideInput>,
  allowCutIns = false,
  options?: ScenePlanBuildOptions,
): SceneCoveragePlan {
  let cursor = 0;
  let prevScale: ShotScale | null = null;
  let prevComp: CompositionType | null = null;
  let prevSetupId: string | null = null;

  const scene01Cuts = getScene01Cuts(allowCutIns);
  const shots: ShotDecisionRecord[] = scene01Cuts.map((baseCut, idx) => {
    const ann = SCENE_001_ANNOTATIONS[baseCut.cutId];
    if (!ann) {
      throw new Error(`Missing Scene 001 annotation for cutId "${baseCut.cutId}".`);
    }
    const ov = overrides?.[baseCut.cutId];
    const finalScale = ov?.shotScale ?? baseCut.shotScale;
    const rawComp = ov?.composition ?? ann.composition;
    const finalComp =
      !allowCutIns && !ov?.composition && rawComp === CompositionType.TACTILE_INSERT
        ? baseCut.characterLookRefs.length >= 2
          ? CompositionType.TWO_SHOT
          : baseCut.characterLookRefs.length === 1
            ? CompositionType.SINGLE
            : CompositionType.SHARED_DEPTH_FRAME
        : rawComp;
    const finalTraj = ov?.propTrajectory ?? baseCut.propTrajectory;
    let nextVector = baseCut.exitOrEntryVector;
    if (ov?.propTrajectory) {
      if (finalTraj === PropTrajectoryMode.EXIT_FRAME_CLEAN) {
        nextVector =
          nextVector ||
          'Prop or actor crosses cleanly past the frame border and remains 100% off-screen through the closing frame.';
      } else if (finalTraj === PropTrajectoryMode.ENTER_FROM_OFFSCREEN) {
        nextVector =
          nextVector ||
          'Frame 0 begins clear; prop enters briskly from off-screen on a real-time 9.8 m/s2 trajectory and settles.';
      } else if (finalTraj === PropTrajectoryMode.HAND_PUPPETED_ARC) {
        nextVector =
          nextVector ||
          'Actor physically grips prop throughout banking arc and exits doorway cleanly without self-levitation.';
      } else {
        nextVector = '';
      }
    }
    const cutSpec: CutAnimationSpec = {
      ...baseCut,
      shotScale: finalScale,
      propTrajectory: finalTraj,
      exitOrEntryVector: nextVector,
      framingLens:
        ov?.shotScale || ov?.composition
          ? `${SHOT_SCALE_LENS[finalScale]} (${COMPOSITION_LABELS[finalComp]})`
          : baseCut.framingLens,
    };
    const words = countSpokenWords(cutSpec.spokenLine);
    const speechSec = Number((words * SECONDS_PER_SPOKEN_WORD).toFixed(1));
    const durationSec = Math.max(speechSec, ann.durationSec);
    const pauseSec = Number(Math.max(0, durationSec - speechSec).toFixed(1));

    const fourDecisions =
      ann.fourDecisions ??
      deriveFourDecisionAnalysis({
        shotIndex: idx + 1,
        prevShotSize: prevScale,
        prevComposition: prevComp,
        prevSetupId,
        shotSize: finalScale,
        composition: finalComp,
        setupId: ann.setupKey,
        subjectInFrame: ann.subjectInFrame,
        screenplayCue: ann.screenplayCue,
        whatAudienceNeedsToSee: ann.whatAudienceNeedsToSee,
        whySizeAndComposition: ann.whySizeAndComposition,
        reasonToCutOrHold: ann.reasonToCutOrHold,
        editTrigger: ann.editTrigger,
        speechMode: cutSpec.speechMode,
        voiceProfileId: cutSpec.voiceProfileId,
      });

    prevScale = finalScale;
    prevComp = finalComp;
    prevSetupId = ann.setupKey;

    const rec: ShotDecisionRecord = {
      cutId: cutSpec.cutId,
      shotIndex: idx + 1,
      sceneStartSec: Number(cursor.toFixed(1)),
      movieStartSec: Number((movieStartSec + cursor).toFixed(1)),
      durationSec,
      spokenWordCount: words,
      speechDurationSec: speechSec,
      pauseAndActionSec: pauseSec,
      voContinuityGroup: ann.voContinuityGroup,
      shotSize: finalScale,
      composition: finalComp,
      cameraSetupId: ann.setupKey,
      generatedClipIds: makeClipIds(`S001-${cutSpec.cutId}`, durationSec),
      subjectInFrame: ann.subjectInFrame,
      screenplayCue: ann.screenplayCue,
      whatAudienceNeedsToSee: ann.whatAudienceNeedsToSee,
      whySizeAndComposition: ann.whySizeAndComposition,
      reasonToCutOrHold: ann.reasonToCutOrHold,
      editTrigger: ann.editTrigger,
      editorialLens: cutSpec.cutId === '09' ? 'GRAVE_OF_THE_FIREFLIES' : 'JUNO',
      cutawayTier: cutSpec.cutawayTier ?? 'CORE',
      saySeeTrigger: cutSpec.saySeeTrigger ?? null,
      bridgePurpose: cutSpec.bridgePurpose ?? null,
      referenceHighlightRef: cutSpec.referenceHighlightRef ?? null,
      fourDecisions,
      cutSpec,
    };
    cursor += durationSec;
    return rec;
  });

  const uniqueSetups = new Set(shots.map((s) => s.cameraSetupId)).size;
  const totalClips = shots.reduce((acc, s) => acc + s.generatedClipIds.length, 0);
  const totalWords = shots.reduce((acc, s) => acc + s.spokenWordCount, 0);
  const totalSpeech = Number(shots.reduce((acc, s) => acc + s.speechDurationSec, 0).toFixed(1));
  const totalDuration = Number(cursor.toFixed(1));

  const defaultPlanMode = resolveDefaultPlanMode(scene, options?.customScriptBeats);
  const effectivePlanMode = options?.planMode ?? defaultPlanMode;
  const coverageReelsPlan =
    effectivePlanMode === 'COVERAGE_REELS'
      ? buildSceneCoverageReelsAndEdl(scene, { customScriptBeats: options?.customScriptBeats })
      : null;

  return {
    sceneNumber: 1,
    legacyCutCount: 17,
    cameraSetupsCount: uniqueSetups,
    generatedClipsCount: totalClips,
    finishedShotsCount: 17,
    editPointsCount: 17,
    pageCountEstimate: getNormalizedScenePages(scene),
    spokenWordsTotal: totalWords,
    speechTimeSec: totalSpeech,
    pauseAndActionTimeSec: Number((totalDuration - totalSpeech).toFixed(1)),
    sceneDurationSec: totalDuration,
    movieStartSec: Number(movieStartSec.toFixed(1)),
    movieEndSec: Number((movieStartSec + totalDuration).toFixed(1)),
    durationUncertain: false,
    uncertaintyNote: null,
    framingPatternSummary:
      'Approved 17-cut opening (keyed 1:1 to SCENE_01_17_CUTS): 24mm bedroom master -> 85mm charcoal tip exit -> 50mm overhead forearm sheet -> 50mm reverse knuckle study -> 65mm kneaded eraser clean exit -> 35mm sneeze & downward toss -> 35mm floor-sack 9.8 m/s² drop -> continuous 3-cut sinus VO (window sill -> unplugged A/C -> nightstand meds) -> Mama packing & calling -> low floor calico housecat -> Lorene puppet-flying Pilot Snoopy -> sisters two-shot & suitcase scoop -> 50mm wry desk coda.',
    scenePacingMode: resolveScenePacingMode(scene),
    editorialLens: resolveSceneEditorialLens(scene),
    planMode: effectivePlanMode,
    defaultPlanMode,
    coverageReelsPlan,
    shots,
  };
}

function getBespokeSeedsForBenchmarkScene(sceneNumber: number): BlueprintShotSeed[] | null {
  if (sceneNumber === 14) {
    return [
      {
        suffix: '01',
        title: 'Dimmed Cabin Over Amber City Grid & Concentric Water Rings',
        shotSize: ShotScale.WIDE,
        composition: CompositionType.SHARED_DEPTH_FRAME,
        setupKey: 'SETUP-S014-CABIN-W',
        subjectInFrame: 'Dimmed Flight 245 cabin with soft-focus blurred passengers in background rows and tray-cup water trembling in tight concentric rings',
        screenplayCue: '"RESTRICTED FRAMING -- FRAGMENTS OF ORDINARY FLIGHT: Amber jewel-grid of Mexico City beyond oval glass; water in a plastic tray cup trembles in tight concentric rings." (p. 13)',
        whatAudienceNeedsToSee: 'Ordinary nocturnal air travel populated by soft-focus background passengers just before mechanical vibration invades the tray cup.',
        whySizeAndComposition: '24mm shared depth frame anchors the amber window grid, blurred fellow passengers, and shivering tray water without sensational crash heroics.',
        reasonToCutOrHold: 'Cut at 2.8s right as concentric rings tighten into a metallic airframe shudder, shifting to the flight attendant down the aisle.',
        editTrigger: EditTriggerType.ESTABLISHING_ANCHOR,
        actionBody: 'Dimmed night-flight cabin hums above the amber city grid outside the oval window with soft-focus blurred passengers seated in background rows as water in a plastic tray cup trembles in tight concentric rings.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.8,
        minActionSec: 2.8,
        cadence: CelCadence.ONES_24FPS,
      },
      {
        suffix: '02',
        title: 'Flight Attendant Three-Stage Turn — Routine Calm to Dread',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S014-AISLE-M',
        subjectInFrame: 'Uniformed flight attendant in dimmed aisle moving from routine calm -> sudden alarm -> silent dread',
        screenplayCue: '"Down the aisle, a stewardess pauses mid-step, hand snapping onto a seatback headrest as the floor drops." (p. 13)',
        whatAudienceNeedsToSee: 'A professional crew member registering that this drop is not ordinary turbulence — read through a 3-stage physical turn.',
        whySizeAndComposition: '35mm medium aisle single keeps her full arms, headrest grip, and soft-focus blurred passengers behind her legible in one restrained frame.',
        reasonToCutOrHold: 'Cut at 3.2s as her knuckles whiten on the headrest, jumping immediately to Esperanza and Lorene’s row.',
        editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
        actionBody: 'In the dimmed tri-jet aisle with soft-focus blurred passengers behind her, a uniformed flight attendant checks overhead latches in routine calm, freezes in sudden alarm at a sharp drop beneath the floorboards, and grips a seatback headrest in silent dread.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'freddie',
        pauseHoldSec: 3.2,
        minActionSec: 3.2,
        cadence: CelCadence.TWOS_12IN24,
      },
      {
        suffix: '03',
        title: 'Sisters Row — Shoes Above Vibrating Carpet & Protective Embrace',
        shotSize: ShotScale.MEDIUM_WIDE,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S014-SISTERS-MW',
        subjectInFrame: 'Esperanza & Lorene buckled side by side with shoes suspended above vibrating cabin carpet as Esperanza wraps Lorene tight',
        screenplayCue: '"Two pairs of children\'s shoes above vibrating cabin carpet; Esperanza wraps Lorene tight." (pp. 13-14)',
        whatAudienceNeedsToSee: 'Fourteen-year-old Esperanza instinctively shielding twelve-year-old Lorene while their feet dangle above the shuddering floorboards.',
        whySizeAndComposition: '28mm medium-wide two-shot preserves full body posture from shoulders to dangling ankle socks without an exploitative close-up.',
        reasonToCutOrHold: 'Cut at 2.4s as the cabin pitches and Lorene’s grip loosens on her plush pilot beagle.',
        editTrigger: EditTriggerType.SHARED_FRAME_PAYOFF,
        actionBody: 'In their window row, Esperanza and Lorene sit buckled side by side with their shoes suspended above the vibrating cabin carpet as Esperanza wraps both arms around Lorene’s shoulders.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'esperanza',
        pauseHoldSec: 2.4,
        minActionSec: 2.4,
        cadence: CelCadence.TWOS_12IN24,
      },
      {
        suffix: '04',
        title: 'Pilot Plush Beagle Slipping onto Vibrating Cabin Carpet',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.SHARED_DEPTH_FRAME,
        setupKey: 'SETUP-S014-PLUSH-MCU',
        subjectInFrame: 'Single goggled white plush pilot beagle slipping from Lorene’s lap onto vibrating cabin carpet beside her white ankle socks',
        screenplayCue: '"Pilot Snoopy slips from Lorene\'s lap and tumbles across the vibrating carpet between their shoes." (p. 14)',
        whatAudienceNeedsToSee: 'Grave of the Fireflies memory-carrying object: the exact goggled plush Lorene fought to bring in Scene 001 dropping abandoned onto the floor.',
        whySizeAndComposition: '50mm medium-close lower-row depth frame keeps Lorene’s lap, white ankle socks, and the single goggled plush beagle in one non-cut-in frame.',
        reasonToCutOrHold: 'Cut at 2.6s once the goggled plush settles against the metal seat rail, shifting to Jose and Irene’s hands.',
        editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
        actionBody: 'As the cabin pitches steeply, the single goggled white plush pilot beagle slips from Lorene’s lap, drops cleanly onto the vibrating cabin carpet beside her white ankle socks, and slides to rest against the metal seat track.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'lorene',
        pauseHoldSec: 2.6,
        minActionSec: 2.6,
        referenceHighlightRef: 'fh-aviator-snoopy-01',
        cadence: CelCadence.TWOS_12IN24,
      },
      {
        suffix: '05',
        title: 'Jose & Irene White-Knuckled Hands Locking as Cabin Lamps Snap Dark',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S014-PARENTS-M',
        subjectInFrame: 'Jose tapping Irene’s knuckles twice over her rosary purse before their fingers lock white-knuckled and cabin lamps snap dark',
        screenplayCue: '"Cabin lamps SNAP DARK in a hard metallic shudder; Jose and Irene\'s fingers lock white-knuckled." (p. 14)',
        whatAudienceNeedsToSee: 'Their lifelong twice-tapped-knuckle marriage ritual from Scene 011 transforming into an unbreakable white-knuckled grip.',
        whySizeAndComposition: '35mm waist-up two-shot keeps both parents’ torsos, corded mechanic forearms, rosary purse, and locked fingers together.',
        reasonToCutOrHold: 'Cut at 2.4s on the sudden blackout to the final emergency-lit brace.',
        editTrigger: EditTriggerType.SHARED_FRAME_PAYOFF,
        actionBody: 'Across the aisle row, Jose taps twice against Irene’s knuckles over her snapped rosary purse before their fingers lock white-knuckled together as the overhead cabin lamps snap dark.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'jose',
        pauseHoldSec: 2.4,
        minActionSec: 2.4,
        cadence: CelCadence.TWOS_12IN24,
      },
      {
        suffix: '06',
        title: 'Jose Bracing Forearm Across Irene in Silent Descent',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S014-BRACE-MCU',
        subjectInFrame: 'Jose bracing his corded mechanic forearm across Irene’s chest in amber emergency glow with blurred cabin silhouettes behind them',
        screenplayCue: '"Jose braces his corded forearm across Irene -- silence before the hard straight cut exterior." (p. 14)',
        whatAudienceNeedsToSee: 'Restrained Grave of the Fireflies crisis dignity: the working forearm Freddie spent July trying to draw now shielding Irene in silence.',
        whySizeAndComposition: '50mm medium-close two-shot frames Jose’s corded forearm and Irene’s hands pressed over his wrist without melodrama.',
        reasonToCutOrHold: 'Hold 3.0s in hushed airframe vibration, then cut straight out to Scene 015’s vast silent Valley of Mexico ridge.',
        editTrigger: EditTriggerType.SMASH_CUT_CONTRAST,
        actionBody: 'In amber emergency aisle glow with blurred cabin silhouettes behind them, Jose braces his corded mechanic forearm firmly across Irene’s chest and holds fast in silence into the steep descent.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'jose',
        pauseHoldSec: 3.0,
        minActionSec: 3.0,
        cadence: CelCadence.TWOS_12IN24,
      },
    ];
  }

  if (sceneNumber === 15) {
    return [
      {
        suffix: '01',
        title: 'Descending Wing Lights Over Dark Industrial Ridge',
        shotSize: ShotScale.WIDE,
        composition: CompositionType.DISTANT_LANDSCAPE,
        setupKey: 'SETUP-S015-VALLEY-W',
        subjectInFrame: 'Tiny descending aircraft wing lights against vast black Valley of Mexico industrial hills',
        screenplayCue: '"Wide, distant, terribly small against dark industrial hills: descending aircraft wing lights drop sharply behind the low ridge --" (p. 14)',
        whatAudienceNeedsToSee: 'Inhuman geographic scale: after restricted cabin fragments in Scene 014, Flight 245 becomes a tiny silent speck dropping behind dark hills.',
        whySizeAndComposition: '24mm locked distant landscape honors the screenplay’s explicit refusal of crash spectacle; keeping the aircraft tiny makes the drop chilling.',
        reasonToCutOrHold: 'Hold in dead night silence until the wing lights vanish behind the black ridge line, then step slightly closer on the cloud horizon.',
        editTrigger: EditTriggerType.ESTABLISHING_ANCHOR,
        actionBody: 'Tiny distant aircraft wing strobe lights descend steeply across black sky and drop out of sight behind the dark industrial ridge in total silence.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'freddie',
        pauseHoldSec: 6.2,
        minActionSec: 6.2,
        propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
        exitOrEntryVector: 'Wing lights drop cleanly below dark ridge line in lower third',
        cadence: CelCadence.ONES_24FPS,
      },
      {
        suffix: '02',
        title: 'Silent Sheet of Orange Flame & Smash-Cut Trigger',
        shotSize: ShotScale.MEDIUM_WIDE,
        composition: CompositionType.DISTANT_LANDSCAPE,
        setupKey: 'SETUP-S015-RIDGE-MW',
        subjectInFrame: 'Silent blinding sheet of orange flame blooming upward against low night clouds behind the ridge',
        screenplayCue: '"-- a silent, blinding SHEET OF ORANGE FLAME blooms against the low clouds -- SMASH CUT TO: INT. FLORES HOUSE - FREDDIE\'S BEDROOM - NIGHT" (p. 14)',
        whatAudienceNeedsToSee: 'A soundless sheet of orange fire lighting the underside of the clouds — confirming total catastrophe without debris or sound effects.',
        whySizeAndComposition: 'Stepping from 24mm Wide to 28mm Medium-Wide satisfies same-location scale progression while keeping the ridge silhouette vast and impersonal.',
        reasonToCutOrHold: 'Cut at peak silent orange cloud glare directly into Scene 016’s flat monochrome 13-inch CBS News Bulletin slide.',
        editTrigger: EditTriggerType.SMASH_CUT_CONTRAST,
        actionBody: 'Behind the black industrial ridge, a silent blinding sheet of orange flame blooms upward across the low night clouds with zero explosion sound.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'freddie',
        pauseHoldSec: 4.8,
        minActionSec: 4.8,
        cadence: CelCadence.ONES_24FPS,
      },
    ];
  }

  if (sceneNumber === 30) {
    return [
      {
        suffix: '01',
        title: 'Guardianship Appointment Across Mahogany Probate Desk',
        shotSize: ShotScale.WIDE,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S030-A-WIDE',
        subjectInFrame: 'John J. Callen behind stacked probate files & Freddie slouched across mahogany desk',
        screenplayCue: '"Callen clears his throat pointedly. Freddie blinks back into the room." / CALLEN: "I was saying that the court has appointed me your legal guardian..." (p. 27)',
        whatAudienceNeedsToSee: 'The institutional gulf of Callen’s fifty-year law suite and Freddie returning from his 1971 Abuelo flashback into legal guardianship.',
        whySizeAndComposition: '24mm wide two-shot establishes the mahogany desk barrier between Anglo probate authority and orphaned barrio teenager.',
        reasonToCutOrHold: 'Cut tight onto Freddie before Callen finishes "native-born Americans" so we catch Freddie’s dry snort igniting.',
        editTrigger: EditTriggerType.LISTENER_REACTION_PRE_END,
        actionBody: 'Callen clears his throat behind tall probate files while Freddie blinks back from the dusty window and shifts in the leather visitor chair.',
        spokenLine:
          'I was saying that the court has appointed me your legal guardian, with your Aunt Matilda\'s written consent. It simplifies international probate considerably, and since your parents were native-born Americans --',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.2,
      },
      {
        suffix: '02',
        title: 'Freddie Dry Snort — "Promoted to Native-Born Americans"',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S030-B-FREDDIE-MCU',
        subjectInFrame: 'Freddie Flores (thin in plain T-shirt) letting out a bitter dry snort',
        screenplayCue: 'FREDDIE: "That\'s a laugh. All their lives they got called Mexicans. Had to die in a plane crash to get promoted to native-born Americans, huh?" (p. 27)',
        whatAudienceNeedsToSee: 'Freddie’s grief-hardened street irony testing whether Callen will patronize him.',
        whySizeAndComposition: '50mm isolated single removes Callen from the frame so Freddie’s bitter barb lands directly on the audience.',
        reasonToCutOrHold: 'Cut to tactile blotter insert as Callen refuses the bait and taps the two massive claim folders.',
        editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
        actionBody: 'Freddie lets out a sharp dry snort, dark eyes fixing across the desk with defensive Santa Amelia edge.',
        spokenLine:
          'That\'s a laugh. All their lives they got called Mexicans. Had to die in a plane crash to get promoted to native-born Americans, huh? Yeah. I know.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.0,
      },
      {
        suffix: '03',
        title: 'Manila Folders Insert — $250,000 Paid & $15M Claim',
        shotSize: ShotScale.CLOSE_UP,
        composition: CompositionType.TACTILE_INSERT,
        setupKey: 'SETUP-S030-C-FILES-CU',
        subjectInFrame: 'Callen plump pink fingers tapping two thick manila probate folders on leather blotter',
        screenplayCue: '"Callen taps two thick manila folders on his blotter..." + FREDDIE (V.O.): "Quarter of a million cash right off the top from Mom\'s quarters..." (pp. 27-28)',
        whatAudienceNeedsToSee: 'The physical weight of the blood money replacing four human lives, paired with Freddie’s inward nausea.',
        whySizeAndComposition: '65mm tactile insert grounds the abstract millions in thick manila folders while Freddie’s VO contextualizes Irene’s airport quarters.',
        reasonToCutOrHold: 'Hold across Freddie’s full VO reflection, then step out to a medium OTS as Callen asks about Freddie’s weight and schooling.',
        editTrigger: EditTriggerType.CONTINUOUS_VO_BRIDGE,
        voContinuityGroup: 'S030-VO-CLAIM',
        actionBody: 'Callen’s plump pink fingers tap two thick manila folders stacked beside his brass desk clock.',
        spokenLine:
          'Quarter of a million cash right off the top from Mom\'s quarters in those airport machines, plus fifteen million Callen was suing West Coastal for -- at least a million-five guaranteed if we settled out of court. My old man could\'ve fixed molding presses for a thousand years and never touched what an airline paid for burning him to ashes.',
        speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
        voiceProfileId: 'freddie',
        pauseHoldSec: 1.8,
        cutawayTier: 'OPTIONAL_MOTIF',
        saySeeTrigger: "Mom's quarters in those airport machines / fifteen million Callen was suing West Coastal for",
        bridgePurpose: 'Purposeful say-see voiceover bridge anchoring probate and airline-claim folders on Callen mahogany blotter.',
        referenceHighlightRef: 'prop-probate-folders-watch-01',
      },
      {
        suffix: '04',
        title: 'Callen Palm Slap — "You Could Easily Be My Own Grandson!"',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.OVER_THE_SHOULDER,
        setupKey: 'SETUP-S030-D-CALLEN-OTS',
        subjectInFrame: 'Callen over Freddie’s shoulder slapping palm flat onto desk, pink scalp flushing crimson',
        screenplayCue: '"BAM! Callen slaps his palm flat onto the desk again, pink scalp flushing crimson." / CALLEN: "Dammit, boy! Mooning around that house..." (p. 28)',
        whatAudienceNeedsToSee: 'Callen’s paternalistic explosion inadvertently handing Freddie the "my own grandson" opening.',
        whySizeAndComposition: '35mm OTS past Freddie’s shoulder gives Callen’s palm slap full percussive impact while keeping Freddie’s listening silhouette in foreground.',
        reasonToCutOrHold: 'Cut immediately to tight close-up on Freddie as his eyes narrow and he sits up one inch to spring the trap.',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Callen slaps his open palm hard onto the mahogany blotter, pink scalp flushing crimson behind wire-rimmed bifocals.',
        spokenLine:
          'Worrying is part of my appointment for the next three years, Freddie. Dammit, boy! Mooning around that house won\'t bring your family back! I thought of your father almost as a son -- you could easily be my own grandson! How the devil am I supposed to guide your future if all you want to do is brood?',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 1.8,
        cadence: CelCadence.ONES_24FPS,
      },
      {
        suffix: '05',
        title: 'Freddie Traps the Bluff — "I Want Stanford"',
        shotSize: ShotScale.CLOSE_UP,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S030-E-FREDDIE-CU',
        subjectInFrame: 'Freddie dark eyes narrowing, sitting up one inch: "Where does your grandson go to school?" -> "I want Stanford."',
        screenplayCue: '"Freddie\'s dark eyes narrow. He sits up an inch." / FREDDIE: "Where does your grandson go to school?... Top twenty in my class. I want Stanford." (pp. 28-29)',
        whatAudienceNeedsToSee: 'The exact posture micro-shift where passive grief turns into sharp tactical testing of Anglo hypocrisy.',
        whySizeAndComposition: '65mm close-up single isolates the one-inch spine lift and deadpan challenge.',
        reasonToCutOrHold: 'Cut to Callen’s swivel chair squirm right on "I want Stanford" so we watch the lawyer hedge.',
        editTrigger: EditTriggerType.LISTENER_REACTION_PRE_END,
        actionBody: 'Freddie’s dark eyes narrow; he sits up one crisp inch in the leather chair and locks his stare across the blotter.',
        spokenLine:
          'Where does your grandson go to school? Top twenty in my class. B-pluses and A\'s. I want Stanford.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.2,
      },
      {
        suffix: '06',
        title: 'Callen Squirming & Freddie’s "Anglo A’s" Needle',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S030-F-DESK-2S',
        subjectInFrame: 'Callen shifting in leather swivel chair hedging on prerequisites vs. Freddie’s sharp counter',
        screenplayCue: 'CALLEN: "Stanford has remarkably rigid scholastic requirements..." / FREDDIE: "Meaning if a Chicano kid pulls A\'s in Santa Amelia, it\'s not the same kind of smart as Anglo A\'s?" (pp. 29-30)',
        whatAudienceNeedsToSee: 'Both men in tension as Callen puts on a genial state-college smile and Freddie accuses him of racial condescension.',
        whySizeAndComposition: '50mm compressed two-shot holds Callen’s uncomfortable swivel shift and Freddie’s verbal jab inside one frame.',
        reasonToCutOrHold: 'Callen’s silence and rising from the desk demand stepping out to a wide room frame as he paces the Oriental rug.',
        editTrigger: EditTriggerType.TOPIC_RESET_WIDER,
        actionBody: 'Callen shifts in his swivel chair with a hedged smile until Freddie’s remark freezes his expression behind his bifocals.',
        spokenLine:
          'Stanford. Though while Santa Amelia High is a perfectly respectable school, your curriculum may lack certain prerequisites --',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.4,
      },
      {
        suffix: '07',
        title: 'Callen Paces Oriental Rug — "Two Kinds of Public School Budgets"',
        shotSize: ShotScale.MEDIUM_WIDE,
        composition: CompositionType.SHARED_DEPTH_FRAME,
        setupKey: 'SETUP-S030-G-RUG-MW',
        subjectInFrame: 'Callen pacing worn Oriental rug ticking off fingers like a prosecutor; Freddie seated foreground',
        screenplayCue: '"Slowly, the lawyer pushes up from his desk and begins pacing the worn Oriental rug like a prosecutor addressing a jury." (p. 30)',
        whatAudienceNeedsToSee: 'Callen breaking the desk barrier and dismantling Freddie’s assumption by naming thirty years of Municipal Court reality.',
        whySizeAndComposition: '28mm medium-wide shared depth frame lets Callen pace the rug with courtroom authority while Freddie stays anchored in foreground.',
        reasonToCutOrHold: 'Cut to Freddie’s face mid-indictment ("caught completely off guard") before Callen finishes his second paragraph.',
        editTrigger: EditTriggerType.LISTENER_REACTION_PRE_END,
        actionBody: 'Callen rises from behind his desk and paces the worn Oriental rug, ticking off points on plump fingers like a trial prosecutor.',
        spokenLine:
          'No, young man, we are not talking about a different kind of smart. Have you finished trying to needle me because I\'m a gringo? Good. You attend a high school in a Spanish-speaking working-class district where half the faculty fears the students and passes bodies through to June to keep peace.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.0,
      },
      {
        suffix: '08',
        title: 'Freddie Caught Off Guard & Wilfredo’s Stubborn Chin Tilt',
        shotSize: ShotScale.CLOSE_UP,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S030-E-FREDDIE-CU',
        subjectInFrame: 'Freddie blinking off guard, then raising his chin in Wilfredo Flores’s exact stubborn tilt',
        screenplayCue: '"Freddie blinks, caught completely off guard." -> "Freddie holds Callen\'s gaze, chin coming up -- Wilfredo Flores\'s exact stubborn tilt." (pp. 30-31)',
        whatAudienceNeedsToSee: 'The pivotal character turn: Freddie drops victimized posturing, claims his inheritance agency, and asks "How do I get ready anyway?"',
        whySizeAndComposition: 'Reusing Setup E (65mm close-up single) lets the audience measure the change from cynical snort (Shot 05) to Wilfredo’s iron resolve.',
        reasonToCutOrHold: 'Hold on Freddie’s raised chin for 1.2s after "How do I get ready anyway?" so Callen’s silent 3-second appraisal motivates the next cut.',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Freddie blinks once in surprise, then lifts his chin in Wilfredo Flores’s exact stubborn tilt and holds Callen’s gaze.',
        spokenLine:
          'All right. I\'m helping myself. I\'ve got the money to go anywhere -- or drop out tomorrow and watch TV till I\'m eighty. You say my schooling won\'t get me through Stanford\'s front door. How do I get ready anyway?',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.5,
      },
      {
        suffix: '09',
        title: 'Callen Thumbs Intercom & Delivers Enormous Deliberate Wink',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S030-H-CALLEN-MCU',
        subjectInFrame: 'Callen on desk telephone to Dean Allen Schuler delivering an enormous deliberate wink to Freddie',
        screenplayCue: '"Callen looks straight at Freddie and delivers an enormous, deliberate WINK: ...Yes, Allen, he is." (pp. 31-32)',
        whatAudienceNeedsToSee: 'Grudging respect turning into instant old-boy leverage — and Callen openly acknowledging Valverde’s tokenism with a wink.',
        whySizeAndComposition: '50mm single frames Callen’s phone posture, leather address book, and the deliberate wink across the desk.',
        reasonToCutOrHold: 'Cut back to wider two-shot as Callen cradles the receiver and pivots to Valverde’s brutal weeding-out rules.',
        editTrigger: EditTriggerType.TOPIC_RESET_WIDER,
        actionBody: 'Callen thumbs the intercom, lifts the black receiver, pauses on Freddie’s last name, and delivers an enormous deliberate wink.',
        spokenLine:
          'Mrs. Cooper, get me Allen Schuler out at Valverde Academy. Hullo, Allen! Jack Callen. I have a bright young man here who has just become my ward. Name is Flores. Freddie Flores... Yes, Allen, he is. Meet me at the Pacific Club at twelve-thirty.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.0,
      },
      {
        suffix: '10',
        title: 'First Genuine Laugh in Eight Weeks — "Deadliest Bore"',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S030-I-WARM-2S',
        subjectInFrame: 'Callen smiling wryly & Freddie letting out his first genuine laugh in eight weeks — until house sale drops',
        screenplayCue: '"For the first time in eight weeks, a genuine laugh escapes Freddie. Callen smiles back, then turns practical... disposing of your parents\' house." (p. 33)',
        whatAudienceNeedsToSee: 'Brief human warmth over Allen Schuler being a bore — shattered in the same shared frame when Callen says "disposing of your parents\' house."',
        whySizeAndComposition: '35mm shared two-shot lets us feel temporary camaraderie and watch Freddie’s smile vanish instantly without an artificial cut.',
        reasonToCutOrHold: 'Cut hard to Freddie’s fierce close-up the instant his smile dies so his refusal to auction his sisters’ beds hits full force.',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Callen folds his hands across his vest with a wry smile; Freddie laughs genuinely until Callen turns practical and Freddie’s smile vanishes.',
        spokenLine:
          'Coeducational boarding prep school out on the Palos Verdes peninsula. Brutally demanding. I\'m the one who has to sit through lunch with Allen Schuler, and the man is the deadliest bore in Southern California. Now, there\'s the question of disposing of your parents\' house.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.2,
      },
      {
        suffix: '11',
        title: 'Fierce Refusal — "What Good’s Being Rich If I Gotta Auction Off My Sisters’ Beds?"',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S030-B-FREDDIE-MCU',
        subjectInFrame: 'Freddie leaning forward fiercely defending the Maple Street house & proposing Mrs. Fernandez as caretaker',
        screenplayCue: 'FREDDIE: "No way. Nobody\'s selling my house... Then Mrs. Fernandez moves in!... What good\'s being rich if I gotta auction off my sisters\' beds?" (pp. 33-34)',
        whatAudienceNeedsToSee: 'Freddie’s moral core: money means nothing if it erases Jose, Irene, Esperanza, and Lorene’s rooms or abandons Mrs. Fernandez.',
        whySizeAndComposition: 'Reusing Setup B (50mm single) isolates Freddie’s fierce jaw so Callen’s quiet concession is earned by Freddie’s conviction.',
        reasonToCutOrHold: 'Hold on Freddie’s set jaw until Callen yields with a nod, then cut to Callen’s OTS appraisal of Freddie’s faded clothes.',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Freddie leans forward in his chair, jaw locked fiercely as he refuses to lease the house and names Mrs. Fernandez as live-in caretaker.',
        spokenLine:
          'No way. Nobody\'s selling my house. Then Mrs. Fernandez moves in! She can have my bedroom and leave my family\'s rooms exactly how they left \'em. I went seventeen years with empty pockets, Mr. Callen. What good\'s being rich if I gotta auction off my sisters\' beds?',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.0,
      },
      {
        suffix: '12',
        title: 'Yardwork Wardrobe Assessment & Grober Chevrolet Card',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.OVER_THE_SHOULDER,
        setupKey: 'SETUP-S030-D-CALLEN-OTS',
        subjectInFrame: 'Callen eyeing Freddie’s faded T-shirt and canvas sneakers, sliding Andy Grober’s engraved card across desk',
        screenplayCue: '"Callen\'s eyes flick over Freddie\'s faded T-shirt, jeans, and worn canvas sneakers... sliding across an engraved card: Andy Grober owns Grober Chevrolet..." (p. 34)',
        whatAudienceNeedsToSee: 'Callen planting the exact engraved business card and class anxiety that will detonate at Grober Chevrolet in Scene 038.',
        whySizeAndComposition: '35mm OTS captures Callen’s downward wardrobe scan and the engraved card sliding across polished mahogany toward Freddie.',
        reasonToCutOrHold: 'Follow Freddie’s silent realization into close-up when Callen asks about the unspent $200 advance.',
        editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
        actionBody: 'Callen’s eyes flick over Freddie’s faded T-shirt and sneakers; he opens a desk drawer and slides Andy Grober’s engraved card across the blotter.',
        spokenLine:
          'Bring Mrs. Fernandez in to sign a caretaker\'s agreement. Valverde is populated by the wealthiest families in the West, Freddie. One doesn\'t roll onto campus in a twelve-year-old Oldsmobile dressed for Saturday yardwork. Andy Grober owns Grober Chevrolet down on Harbor.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.0,
        propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
      },
      {
        suffix: '13',
        title: 'Unspent Two Hundred Dollars — Daytime Reruns & Newspaper Price Tag',
        shotSize: ShotScale.CLOSE_UP,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S030-E-FREDDIE-CU',
        subjectInFrame: 'Freddie picking up Grober’s card quietly while VO admits why he stayed locked inside',
        screenplayCue: 'FREDDIE: "Almost every cent." + FREDDIE (V.O.): "I didn\'t have the heart to tell him why I hadn\'t spent ten bucks in a month..." (p. 35)',
        whatAudienceNeedsToSee: 'Behind Callen’s pleased assumption of thrift lies lonely siege: the Santa Amelia Register printed the $15M figure and turned Freddie into prey.',
        whySizeAndComposition: '65mm close-up separates Freddie’s polite surface face from his candid interior VO.',
        reasonToCutOrHold: 'Carry VO grief into a final wider coda frame bridging back two weeks to the parish church steps and mail-slot avalanche.',
        editTrigger: EditTriggerType.CONTINUOUS_VO_BRIDGE,
        voContinuityGroup: 'S030-VO-RERUNS',
        actionBody: 'Freddie picks up Andy Grober’s engraved business card between two fingers, eyes dropping toward his scratched wristwatch.',
        spokenLine:
          'I didn\'t have the heart to tell him why I hadn\'t spent ten bucks in a month. Staying locked inside watching daytime reruns is cheap. Especially after the newspapers printed how much my dead family was worth.',
        speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.0,
        propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
      },
      {
        suffix: '14',
        title: 'Office Window Coda — Crossing Into Flashback of Parish & Mail Slot',
        shotSize: ShotScale.WIDE,
        composition: CompositionType.SHARED_DEPTH_FRAME,
        setupKey: 'SETUP-S030-A-WIDE',
        subjectInFrame: 'Callen reviewing files while Freddie gazes toward downtown Santa Amelia pawn-shop window',
        screenplayCue: 'End of Scene 030 present-time beat before cutting to EXT. SANTA AMELIA PARISH CHURCH - DAY (WEEKS EARLIER) (p. 35)',
        whatAudienceNeedsToSee: 'Visual rest on the dusty second-story law office window before launching the flashback sequence (Scenes 031–033) culminating in Lara’s Drive-In.',
        whySizeAndComposition: 'Returning to Setup A (24mm wide) bookends the 9-page confrontation and signals a temporal transition.',
        reasonToCutOrHold: 'Hold 3.6s on dust motes in afternoon glare, then cut to black-clad parish women pressing casseroles into Freddie’s arms.',
        editTrigger: EditTriggerType.MA_CODA_HOLD,
        actionBody: 'Callen reaches for a probate folder while Freddie gazes silently out the tall dusty second-story window toward downtown Santa Amelia.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'freddie',
        pauseHoldSec: 3.8,
        minActionSec: 3.8,
      },
    ];
  }

  if (sceneNumber === 38) {
    return [
      {
        suffix: '01',
        title: 'Locked Chrome Door Button & George Fleischer Ambush',
        shotSize: ShotScale.MEDIUM_WIDE,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S038-A-CORVETTE-MW',
        subjectInFrame: 'Freddie squeezing locked canary-yellow Corvette door button as beefy George Fleischer looms two paces behind',
        screenplayCue: '"Grinning to himself, Freddie steps up to the driver\'s side and squeezes the chrome door button. Locked." / GEORGE: "What are you doing there?" (p. 41)',
        whatAudienceNeedsToSee: 'Freddie’s boyish Corvette daydream colliding immediately with George Fleischer’s hulking gatekeeping.',
        whySizeAndComposition: '28mm medium-wide two-shot anchors the gleaming yellow Stingray fender in foreground with George blocking Freddie two paces back.',
        reasonToCutOrHold: 'Cut to George’s OTS sneaker-to-haircut scan as George delivers his thin, sour smile.',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Freddie squeezes the locked chrome door button on the canary-yellow Corvette; beefy salesman George Fleischer steps up two paces behind him.',
        spokenLine: 'What are you doing there? The car is locked. Yes, I can. Are you going to buy it?',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'george',
        pauseHoldSec: 2.0,
      },
      {
        suffix: '02',
        title: 'Sneaker-to-D.A. Scan & Refusing the Anglo Permission Slip',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S038-B-FREDDIE-MCU',
        subjectInFrame: 'Freddie absorbing George’s sneer while VO weighs Jack Callen’s card in his pocket',
        screenplayCue: '"George\'s eyes flick deliberately from Freddie\'s scuffed canvas sneakers up his faded jeans..." + FREDDIE (V.O.): "Only why should I need an Anglo lawyer\'s permission slip..." (pp. 41-42)',
        whatAudienceNeedsToSee: 'Why Freddie does NOT flash Callen’s card right away: he refuses to need an Anglo permission slip to spend his dead family’s money.',
        whySizeAndComposition: '50mm single holds Freddie’s unblinking dark eyes while VO articulates the exact moral test George is failing.',
        reasonToCutOrHold: 'Cut onto George’s brick-red face as Freddie calmly insists on sitting inside before buying.',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Freddie stands his ground beside the locked Corvette door, fingers brushing his T-shirt pocket without pulling Callen’s card.',
        spokenLine:
          'One flash of Jack Callen\'s name and George\'d turn cartwheels. Only why should I need an Anglo lawyer\'s permission slip to spend my own dead family\'s money?',
        speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
        voiceProfileId: 'freddie',
        pauseHoldSec: 1.8,
      },
      {
        suffix: '03',
        title: 'George’s Brick-Red Tirade — "Kid, You Aren’t Worth My Time"',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.OVER_THE_SHOULDER,
        setupKey: 'SETUP-S038-C-GEORGE-OTS',
        subjectInFrame: 'George Fleischer brick-red in tight white dress shirt jabbing thumb toward back alley used cars',
        screenplayCue: 'GEORGE: "Used cars are out back by the alley... My time is worth money. And kid, you aren\'t worth my time." (p. 42)',
        whatAudienceNeedsToSee: 'Unfiltered prejudice on the showroom floor — giving full dramatic justification (and Callen’s later critique) for Freddie’s retaliation.',
        whySizeAndComposition: '35mm OTS past Freddie’s T-shirt shoulder frames George’s reddening jowls and plastic GEORGE pocket badge.',
        reasonToCutOrHold: 'Cut tight onto Freddie’s slow, dangerous smile and the five crisp $100 bills fanning beneath George’s nose.',
        editTrigger: EditTriggerType.LISTENER_REACTION_PRE_END,
        actionBody: 'George’s beefy face darkens to brick red; he jabs a thick thumb toward the rear service alley with undisguised contempt.',
        spokenLine:
          'Listen, kid. I watched the junker you chugged onto my lot in. Used cars are out back by the alley. My time is worth money. And kid, you aren\'t worth my time.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'george',
        pauseHoldSec: 1.8,
      },
      {
        suffix: '04',
        title: 'Tearing Benjamin Franklin Into Eighths — "Watch Close, George"',
        shotSize: ShotScale.CLOSE_UP,
        composition: CompositionType.TACTILE_INSERT,
        setupKey: 'SETUP-S038-D-BILLS-CU',
        subjectInFrame: 'Freddie hands fanning five crisp $100 bills & tearing one lengthwise into halves, quarters, and eighths',
        screenplayCue: '"RRRRIP. Slowly, methodically, loud in the hushed glass room, Freddie tears Benjamin Franklin lengthwise down the middle..." (pp. 42-43)',
        whatAudienceNeedsToSee: 'The tactile sacrilege of shredding a crisp $100 bill into eighths while showroom typewriters fall silent.',
        whySizeAndComposition: '65mm close-up keeps both Freddie’s tearing hands and George’s slack-jawed blur in depth so the eye contact + paper destruction fuse.',
        reasonToCutOrHold: 'Cut wider on the upward toss so the green hundred-dollar confetti rains across the yellow Corvette hood onto George’s shoes.',
        editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
        actionBody: 'Freddie fans five crisp hundred-dollar bills, plucks one out, and rips it deliberately into halves, quarters, and eighths.',
        spokenLine: 'Tell me something, George. What kind of commission do you clear on a Corvette like this? Watch close, George.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 3.2,
        propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
        cadence: CelCadence.ONES_24FPS,
      },
      {
        suffix: '05',
        title: 'Green Confetti Rain & Pressing Callen’s Card Into Slack Palm',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S038-E-CONFETTI-2S',
        subjectInFrame: 'Shredded $100 confetti fluttering onto George’s polished shoes as Freddie presses Callen’s card into his palm',
        screenplayCue: 'FREDDIE: "Confetti... Tell him I came in to buy this car and you wouldn\'t unlock the door. Oh, yeah -- tell him Mister Flores is waiting." (p. 43)',
        whatAudienceNeedsToSee: 'The full spatial humiliation: green paper fluttering past yellow fiberglass onto George’s shoes, followed immediately by Callen’s engraved card.',
        whySizeAndComposition: '35mm medium two-shot captures the vertical arc of falling confetti from headroom to floor plus the palm-to-palm card transfer.',
        reasonToCutOrHold: 'Hold until every ounce of bluster drains from George’s shoulders, then cut to his hushed walk to the sales intercom.',
        editTrigger: EditTriggerType.SHARED_FRAME_PAYOFF,
        actionBody:
          'Freddie tosses the shredded green confetti into the air above the Corvette hood so the green pieces flutter down onto George’s polished shoes and clear the lower frame edge, then presses Jack Callen’s engraved card into George’s slack palm.',
        spokenLine:
          'Confetti. Now you walk back there and get Mr. Grober. Tell him I came in to buy this car and you wouldn\'t unlock the door. Oh, yeah -- tell him Mister Flores is waiting.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.2,
        propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
        exitOrEntryVector: 'Shredded green paper flutters downward past Corvette fender onto showroom terrazzo',
      },
      {
        suffix: '06',
        title: 'Deflated Intercom Call — "Mr. Grober, Please"',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S038-F-PODIUM-MCU',
        subjectInFrame: 'George Fleischer slumped at sales podium stabbing intercom button in hushed voice',
        screenplayCue: '"Every ounce of bluster drains out of his shoulders... stabs an intercom button." / GEORGE: "Mr. Grober, please." (p. 43)',
        whatAudienceNeedsToSee: 'George summoning his own executioner in a hushed voice.',
        whySizeAndComposition: '50mm single isolates George’s drained shoulders at the podium before Grober bursts out of the frosted glass office.',
        reasonToCutOrHold: 'Cut wide on the frosted office door swinging open so we see tall, rail-thin Andy Grober walk right past George like a potted fern.',
        editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
        actionBody: 'With slumped shoulders, George steps to the sales podium, stabs the intercom key, and speaks hushed into the handset.',
        spokenLine: 'Mr. Grober, please.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'george',
        pauseHoldSec: 2.2,
      },
      {
        suffix: '07',
        title: 'Andy Grober Strides Past George — "What Seems to Be the Trouble Here, Mr. Flores?"',
        shotSize: ShotScale.WIDE,
        composition: CompositionType.GROUP_TABLEAU,
        setupKey: 'SETUP-S038-G-SHOWROOM-W',
        subjectInFrame: 'Six-foot-two Andy Grober striding past George like a potted fern to clasp Freddie’s hands beside Corvette',
        screenplayCue: '"He walks past George Fleischer as if George were a potted fern and extends both hands warmly to Freddie." / GROBER: "...what seems to be the trouble here, Mr. Flores?" (p. 43)',
        whatAudienceNeedsToSee: 'Grober bypassing his own salesman completely in wide choreography to greet the seventeen-year-old as "Mr. Flores."',
        whySizeAndComposition: '24mm wide 3-person tableau is mandatory for the physical "potted fern" bypass, YET at 24mm wide George stands 12 feet back — too small to read his collar-shrink clearly!',
        reasonToCutOrHold: 'Cut right on the words "Mr. Flores?" to a 50mm OTS reaction shot: the wide frame proved the bypass, now we need close optical reach to see George shrink two collar sizes.',
        editTrigger: EditTriggerType.LISTENER_REACTION_PRE_END,
        actionBody: 'Six-foot-two silver-haired Andy Grober strides across the terrazzo right past George Fleischer and extends both hands to Freddie.',
        spokenLine:
          'Hello, hello! You must be Freddie Flores! Jack Callen telephoned twenty minutes ago -- what seems to be the trouble here, Mr. Flores?',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'grober',
        pauseHoldSec: 1.6,
        fourDecisions: {
          decision1TurningPoint:
            'Proferes Turning Point: Andy Grober strides out of his frosted office, walks right past George Fleischer "as if George were a potted fern," and greets seventeen-year-old Freddie warmly as "Mr. Flores" (p. 43).',
          decision2BehaviorCarrier:
            'Full-body spatial hierarchy carrier: Grober’s 6-foot-2 stride bypassing George on the terrazzo while extending both hands to Freddie beside the yellow Corvette.',
          decision3CurrentFrameSufficiency:
            'Prior S038-06 50mm Single on George at the intercom podium excludes both the frosted office door and Freddie by the Corvette — insufficient for the three-body bypass.',
          decision4EditorialAction: 'CUT',
          decision4FramingAndTiming:
            'CUT -> Wide (24mm) · Ensemble Group Tableau: holds the showroom floor until the exact syllable "Mr. Flores?", when George’s 12-foot background distance becomes too far to read his collar collapse.',
        },
      },
      {
        suffix: '08',
        title: 'Over Grober’s Shoulder — George Shrinks Two Collar Sizes at "Mr. Flores"',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.OVER_THE_SHOULDER,
        setupKey: 'SETUP-S038-H-COLLAR-OTS',
        subjectInFrame: 'Sharp focus on George Fleischer past Andy Grober’s silver suit shoulder as Freddie’s sightline pins him',
        screenplayCue: '"Freddie looks right past Grober\'s shoulder at George. At the words Mister Flores, George seems to shrink two collar sizes inside his shirt." (p. 43)',
        whatAudienceNeedsToSee: 'George’s physical posture collapse inside his white dress-shirt collar at hearing his boss call the Chicano teenager "Mr. Flores."',
        whySizeAndComposition: 'Shot 07’s 24mm wide tableau cannot resolve George’s neck/collar collapse; a 50mm OTS past Grober’s shoulder aligns with Freddie’s exact eyeline ("right past Grober’s shoulder") so George’s two-collar-size shrink fills the frame.',
        reasonToCutOrHold: 'Hold 2.8s on George’s silent posture collapse before cutting to Freddie’s deadpan coup de grâce.',
        editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
        actionBody: 'Seen right past Andy Grober’s silver suit shoulder, George Fleischer swallows hard and shrinks visibly inside his white dress-shirt collar.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'george',
        pauseHoldSec: 3.2,
        minActionSec: 3.2,
        fourDecisions: {
          decision1TurningPoint:
            'Proferes Turning Point: The status reversal lands on Andy Grober’s respectful title "Mister Flores" as Freddie looks straight past Grober’s shoulder at George Fleischer (p. 43).',
          decision2BehaviorCarrier:
            'Non-speaking reactor carrier (George Fleischer, NOT speaker Andy Grober): George’s silent neck, shoulder, and white dress-shirt collar collapse ("seems to shrink two collar sizes inside his shirt"). Auto-framing the speaker (Grober) misses the dramatic payoff completely.',
          decision3CurrentFrameSufficiency:
            'All three naive alternatives fail Glebas/Katz readability: (1) staying on speaker Grober hides George; (2) holding S038-07’s 24mm Wide leaves George 12 feet back where a collar shrink is microscopic; (3) a tight 65mm face Close-Up on George crops out his shoulders and white dress-shirt collar, destroying the physical gag.',
          decision4EditorialAction: 'CUT',
          decision4FramingAndTiming:
            'CUT -> Medium Close-Up (50mm) · Over-the-Shoulder (OTS) right on "Mr. Flores?": anchors Grober’s silver suit shoulder in soft foreground along Freddie’s exact sightline while framing George chest-up so his collar and shoulder shrink read unmistakably for 3.2s.',
        },
      },
      {
        suffix: '09',
        title: 'Freddie’s Coup de Grâce — "How My Time Isn’t Worth His"',
        shotSize: ShotScale.CLOSE_UP,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S038-I-FREDDIE-CU',
        subjectInFrame: 'Freddie looking past Grober at George with cool, polite precision',
        screenplayCue: 'FREDDIE: "Mr. Fleischer here was just explaining how my time isn\'t worth his." -> SMASH TO EXT. HARBOR BOULEVARD VROOOOOM! (p. 44)',
        whatAudienceNeedsToSee: 'Freddie echoing George’s exact insult back word-for-word without raising his voice.',
        whySizeAndComposition: '65mm close-up single isolates Freddie’s cool composure, arming the smash cut to the roaring V8 Corvette rocket launch on Harbor Boulevard.',
        reasonToCutOrHold: 'Cut immediately after "...worth his" directly into Scene 039’s roaring yellow Corvette burst into sunlight.',
        editTrigger: EditTriggerType.SMASH_CUT_CONTRAST,
        actionBody: 'Freddie looks coolly past Grober’s shoulder and delivers his quiet reply without raising his voice a decibel.',
        spokenLine: 'Mr. Fleischer here was just explaining how my time isn\'t worth his.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 1.8,
        fourDecisions: {
          decision1TurningPoint:
            'Proferes Turning Point: Having watched George deflate inside his collar, Freddie delivers the quiet verbal checkmate quoting George’s own insult back verbatim (p. 44).',
          decision2BehaviorCarrier:
            'Active speaker & deadpan eye-precision carrier (Freddie Flores): unblinking composure without raising his voice a decibel.',
          decision3CurrentFrameSufficiency:
            'S038-08 faces George past Grober’s shoulder (away from Freddie’s eyes and mouth), so it cannot show Freddie’s deadpan delivery.',
          decision4EditorialAction: 'CUT',
          decision4FramingAndTiming:
            'CUT -> Close-Up (65mm) · Isolated Single: steps in one clean scale notch from S038-08’s 50mm MCU to arm the acoustic smash cut straight into Scene 039’s roaring V8 Corvette launch.',
        },
      },
    ];
  }

  if (sceneNumber === 120) {
    return [
      {
        suffix: '01',
        title: 'Bypassing the Side Chair & Reaching High for Jose’s Canadian Club',
        shotSize: ShotScale.WIDE,
        composition: CompositionType.SHARED_DEPTH_FRAME,
        setupKey: 'SETUP-S120-A-KITCHEN-W',
        subjectInFrame: 'Callen seated in armless side chair; Freddie bypassing his old side chair to open high cupboard above Frigidaire',
        screenplayCue: '"Callen settles into one of the armless side chairs at the oak table. Freddie does NOT take his old side chair. Instead... lifts down Jose\'s untouched bottle of CANADIAN CLUB WHISKEY..." (p. 131)',
        whatAudienceNeedsToSee: 'Spatial callback to Scenes 006, 018, and 113: for the first time in the movie, Freddie walks past his boyhood side chair without hesitating.',
        whySizeAndComposition: '24mm wide depth frame keeps the entire five-chair oak table, Frigidaire cupboard, and empty armed Captain’s Chair legible in one continuous spatial geography.',
        reasonToCutOrHold: 'Cut closer as Freddie sets the Kraft cheese jar glass before Callen and pulls out Jose’s armed wooden chair.',
        editTrigger: EditTriggerType.ESTABLISHING_ANCHOR,
        actionBody: 'Under humming kitchen fluorescent light, Callen sits in a plain side chair while Freddie walks past his old chair and lifts down Jose’s Canadian Club bottle and a Kraft cheese jar glass.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'freddie',
        pauseHoldSec: 5.5,
        minActionSec: 5.5,
        propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
      },
      {
        suffix: '02',
        title: 'Claiming Jose’s Armed Captain’s Chair',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S120-B-CHAIR-MED',
        subjectInFrame: 'Freddie pouring two neat fingers into Kraft jar glass & sitting squarely in Jose’s armed wooden Captain’s Chair',
        screenplayCue: '"-- and pulls out JOSE\'S ARMED CAPTAIN\'S CHAIR at the head of the table. Freddie sits squarely down in it, resting both forearms along the worn wooden arms." (p. 131)',
        whatAudienceNeedsToSee: 'Both of Freddie’s forearms settling along the worn curved wooden arms where Jose’s oil-creased elbows rested for seventeen years.',
        whySizeAndComposition: '35mm medium single frames the curved wooden chair arms, the amber Kraft glass, and Freddie’s grounded adult posture.',
        reasonToCutOrHold: 'Cut immediately to Callen’s eyes so we see the lawyer register the chair and the whiskey.',
        editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
        actionBody: 'Freddie sets two fingers of amber whiskey before Callen, pulls out Jose’s armed wooden Captain’s Chair at the head of the oak table, and rests both forearms along the worn wooden arms.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'freddie',
        pauseHoldSec: 5.2,
        minActionSec: 5.2,
        propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
      },
      {
        suffix: '03',
        title: 'Callen’s Flicker of Surprise & the $10,000 Reward Admission',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.OVER_THE_SHOULDER,
        setupKey: 'SETUP-S120-C-CALLEN-OTS',
        subjectInFrame: 'Callen past Freddie’s flannel shoulder noting the Captain’s Chair & blinking at "your money or mine?"',
        screenplayCue: '"Callen notes the chair -- and the whiskey -- with a flicker of surprise... Truthfully, it never crossed my mind whose account paid it. I wanted you alive." (pp. 131-132)',
        whatAudienceNeedsToSee: 'Two quiet truths on Callen’s face: recognition that Freddie now occupies the head of the table, and genuine care ("I wanted you alive").',
        whySizeAndComposition: '50mm OTS past Freddie’s head-of-table shoulder reverses Scene 030’s power geometry — Callen is now the visitor in the side chair.',
        reasonToCutOrHold: 'Cut to Freddie’s head-of-table single as Freddie lays out his ten-day Sierra audit of Callen’s September setup.',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Callen’s eyes flick from Freddie’s forearms on the Captain’s Chair to the Kraft whiskey glass, blinking once with candor.',
        spokenLine:
          'Five days in, fearing foul play, I posted the reward. Truthfully, it never crossed my mind whose account paid it. I wanted you alive.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.2,
      },
      {
        suffix: '04',
        title: 'Blindfolded Into Valverde vs. Canadian Club in a Kraft Glass',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S120-D-TABLE-2S',
        subjectInFrame: 'Freddie at head of oak table & Callen sipping Canadian Club from Kraft cheese glass in genuine surprise',
        screenplayCue: 'FREDDIE: "You knew exactly what Valverde was..." / CALLEN: "...bludgeoning a working salesman with hundred-dollar confetti..." (sipping whiskey) "Good Lord. I drank Canadian Club when I was thirty." (pp. 132-133)',
        whatAudienceNeedsToSee: 'Mutual accountability across the oak table: Freddie nails Callen’s blindfold test, Callen nails Freddie’s Grober Chevrolet cruelty, and Jose’s whiskey disarms Callen.',
        whySizeAndComposition: '35mm profile two-shot holds head-of-table and side-chair on equal plane while Callen tastes workingman’s whiskey again.',
        reasonToCutOrHold: 'Stay in shared frame until Callen admits "Something very close to that, yes" — triggering Freddie’s chair to scrape back.',
        editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
        actionBody: 'Across the scarred oak table, Freddie confronts Callen evenly while Callen rebukes the Grober stunt, then sips from the Kraft jar glass in surprise.',
        spokenLine:
          'You knew exactly what Valverde was before you picked up that intercom in September, and you sent me through those gates blindfolded! Don\'t change the subject. Now I passed your little laboratory test, so you pat my head and let me call you Uncle Jack at the country club?',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.5,
      },
      {
        suffix: '05',
        title: 'Standing Confrontation — "Who the Hell Appointed You God Over My Life?!"',
        shotSize: ShotScale.MEDIUM_WIDE,
        composition: CompositionType.TWO_SHOT,
        setupKey: 'SETUP-S120-E-STAND-MW',
        subjectInFrame: 'Freddie standing with palms planted on oak table leaning six inches from Callen’s unblinking bifocals',
        screenplayCue: '"Freddie\'s chair scrapes back. He stands, planting both palms on the oak table... six inches from Callen\'s bifocals." / "Callen doesn\'t flinch a millimeter." (p. 133)',
        whatAudienceNeedsToSee: 'Both men simultaneously at six inches: Freddie’s volcanic outburst AND Callen not flinching a millimeter.',
        whySizeAndComposition: '28mm medium-wide two-shot accommodates Freddie’s sudden vertical stand while keeping Callen’s rock-still seated spine inside the same frame.',
        reasonToCutOrHold: 'Cut tight onto Callen’s steel-beneath-pink eyes as he answers "Yes -- I played God."',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Freddie scrapes the Captain’s Chair back, plants both palms flat on the oak table, and leans six inches from Callen’s unblinking bifocals.',
        spokenLine:
          'Who the hell appointed you God over my life?! You\'re not my father, you\'re not my blood -- you\'re a paid bookkeeper until my twenty-first birthday, and tomorrow morning I can petition the court for a new guardian!',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 1.8,
        cadence: CelCadence.ONES_24FPS,
      },
      {
        suffix: '06',
        title: 'Callen’s Steel Counterpunch — "Don’t Call Me Boy!" / "What Do You Want?"',
        shotSize: ShotScale.CLOSE_UP,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S120-F-CALLEN-CU',
        subjectInFrame: 'Callen looking straight up through wire-rimmed bifocals with courtroom steel, then genuine curiosity',
        screenplayCue: 'CALLEN: "Yes -- I played God. And I did you ten times more good than harm!... What do you want?" (pp. 133-134)',
        whatAudienceNeedsToSee: 'The exact turn in Callen’s eyes when courtroom steel gives way to genuine curiosity: "What do you want?"',
        whySizeAndComposition: '65mm low-angle close-up gives Callen unshakeable weight and isolates the question the entire 150-page screenplay turns on.',
        reasonToCutOrHold: 'Cut wider as Freddie’s anger drains and he sinks slowly back into his father’s Captain’s Chair.',
        editTrigger: EditTriggerType.TOPIC_RESET_WIDER,
        actionBody: 'Callen holds Freddie’s glare without blinking a millimeter, then leans back in his plain wooden chair with quiet, genuine curiosity.',
        spokenLine:
          'Sit down, young man, courtroom theatrics don\'t rattle me. Yes -- I played God. And I did you ten times more good than harm! Then stop acting like one! Tell me something. You\'ve got more money than ninety-nine men out of a hundred ever dream of, and it hasn\'t bought you five cents\' worth of peace. What do you want?',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.2,
      },
      {
        suffix: '07',
        title: 'Sinking Back Into the Captain’s Chair — The Terrier Paperback',
        shotSize: ShotScale.MEDIUM,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S120-B-CHAIR-MED',
        subjectInFrame: 'Freddie sinking back into Jose’s Captain’s Chair, anger giving way to quiet honesty',
        screenplayCue: '"Slowly, Freddie sinks back into his father\'s captain\'s chair, anger giving way to quiet honesty." / FREDDIE: "...Kid wakes up one morning and discovers he\'s turned into a mutt dog." (p. 134)',
        whatAudienceNeedsToSee: 'Physical surrender of defensive anger as Freddie re-inhabits his father’s chair not in performance, but in vulnerability.',
        whySizeAndComposition: 'Reusing Setup B (35mm medium single) shows his hands releasing the tabletop and resting naturally on Jose’s chair arms.',
        reasonToCutOrHold: 'Step in to an unbroken 65mm close-up for the titular *The Me Inside of Me* confession so nothing interrupts Freddie’s face.',
        editTrigger: EditTriggerType.ATTENTION_REVEAL_INSERT,
        actionBody: 'Freddie releases his palms from the oak tabletop and lowers himself back into Jose’s armed Captain’s Chair, shoulders dropping.',
        spokenLine:
          'Something out of a paperback I picked up when I was ten. Kid wakes up one morning and discovers he\'s turned into a mutt dog.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.0,
      },
      {
        suffix: '08',
        title: 'Unbroken Titular Confession — "The Me Inside of Me"',
        shotSize: ShotScale.CLOSE_UP,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S120-G-CONFESSION-CU',
        subjectInFrame: 'Freddie Flores in unbroken close-up speaking straight across the kitchen table to Callen',
        screenplayCue: 'FREDDIE: "...the cover painting showed a terrier in striped pajamas trying to shave in a bathroom mirror... One place where people look at me and see the me inside of me... Just Freddie Flores." (pp. 134-135)',
        whatAudienceNeedsToSee: 'Every syllable of the film’s thesis statement delivered on Freddie’s unguarded face without cutaway distraction.',
        whySizeAndComposition: '65mm intimate single holds unbroken across the entire speech (spanning 3 generated 15s raw plates stitched cleanly) because cutting away mid-confession would cheapen the emotional arrival.',
        reasonToCutOrHold: 'Hold 2.0s after "Just Freddie Flores," then cut to Callen silently buttoning his vest.',
        editTrigger: EditTriggerType.SHARED_FRAME_PAYOFF,
        actionBody: 'Seated in his father’s chair, Freddie speaks with quiet, unguarded clarity, looking straight across the table at Callen.',
        spokenLine:
          'Yeah, bow-wow. Only reason I pulled it off the rack was the cover painting showed a terrier in striped pajamas trying to shave in a bathroom mirror -- plus the author had a Latino name, writing in English. Inside his head he\'s still the exact same ten-year-old kid, only everybody on the sidewalk sees flea collar and teeth. That\'s what I want. One place where people look at me and see the me inside of me. Not a Chicano kid playing dress-up in Rodeo Drive suede, not a walking bankbook, not a label. Just Freddie Flores.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'freddie',
        pauseHoldSec: 2.6,
      },
      {
        suffix: '09',
        title: 'Callen Buttons His Vest & Spots Alley Reporters',
        shotSize: ShotScale.MEDIUM_WIDE,
        composition: CompositionType.SHARED_DEPTH_FRAME,
        setupKey: 'SETUP-S120-H-DOOR-MW',
        subjectInFrame: 'Callen rising slowly to button vest & peering out back screen door as Freddie stops him with one final question',
        screenplayCue: '"Callen studies him for a long, quiet moment, then rises slowly, buttoning his vest... peering out the back screen door..." / FREDDIE: "You never answered why you bothered doing any of it..." (p. 135)',
        whatAudienceNeedsToSee: 'Callen accepting Freddie’s adulthood ("betting on your judgment either way") and pausing on the porch threshold.',
        whySizeAndComposition: '28mm medium-wide depth frame connects Freddie seated in foreground with Callen framed at the shadowy back screen door.',
        reasonToCutOrHold: 'Cut to Callen’s threshold close-up on Freddie’s question so we catch his unexpected warm half-smile.',
        editTrigger: EditTriggerType.SPEAKER_TURN,
        actionBody: 'Callen studies Freddie in silence, rises to button his vest, steps to the back screen door, and pauses halfway onto the porch.',
        spokenLine:
          'A tall order in a world built on labels, Freddie. If you decide to replace me as guardian, bring me the new lawyer\'s name and I\'ll draw the transfer papers myself -- though I\'m betting on your judgment either way. Blast it, reporters in the alley too!',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.0,
      },
      {
        suffix: '10',
        title: 'Porch Shadow Tribute — "Wilfredo Flores Was a Gentleman and a Professional"',
        shotSize: ShotScale.MEDIUM_CLOSE,
        composition: CompositionType.SINGLE,
        setupKey: 'SETUP-S120-I-PORCH-MCU',
        subjectInFrame: 'Callen turning back in porch shadow with dry, unexpectedly warm half-smile crinkling his eyes',
        screenplayCue: 'CALLEN: "I respect you, Freddie, which I say of remarkably few grown men. As for why? I genuinely liked your grandfather. Wilfredo Flores was a gentleman and a professional." (pp. 135-136)',
        whatAudienceNeedsToSee: 'The hidden lineage link completing Scene 029’s 1971 flashback: Wilfredo’s unpaid dignity earned Freddie an honest protector.',
        whySizeAndComposition: '50mm single in half-shadow isolates the crinkle around Callen’s eyes — the warmest expression he shows in the entire film.',
        reasonToCutOrHold: 'Cut wide outside/through screen door as Callen lowers his head like a fullback into the hailstorm of white flashbulbs.',
        editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
        actionBody: 'Halfway through the back screen door, Callen turns back in the porch shadow, a dry warm half-smile crinkling his eyes.',
        spokenLine:
          'I said I don\'t offer nineteen-year-olds palsmanship -- I respect you, Freddie, which I say of remarkably few grown men. As for why? I genuinely liked your grandfather. Wilfredo Flores was a gentleman and a professional.',
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        voiceProfileId: 'callen',
        pauseHoldSec: 2.0,
      },
      {
        suffix: '11',
        title: 'Charging Into Alley Flashbulbs Toward the Lincoln',
        shotSize: ShotScale.WIDE,
        composition: CompositionType.EMPTY_THRESHOLD_PILLOW,
        setupKey: 'SETUP-S120-J-FLASH-W',
        subjectInFrame: 'Callen lowering his head like a fullback through white press flashbulbs outside screen door while Freddie remains at table',
        screenplayCue: '"Callen pushes out the door straight into a hailstorm of white FLASHBULBS, lowering his head like a fullback and parting the shouting reporters toward his Lincoln." (p. 136)',
        whatAudienceNeedsToSee: 'Callen absorbing the tabloid press barrage outside so Freddie can walk calmly back to Lenny and Natalie in the living room.',
        whySizeAndComposition: '24mm wide threshold view contrasts quiet kitchen interior with white strobe bursts outside the screen mesh as Callen exits frame cleanly.',
        reasonToCutOrHold: 'Cut once Callen clears frame toward his Lincoln and headlights sweep across the screen door.',
        editTrigger: EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
        actionBody: 'Callen pushes out the back screen door into bursts of white press flashbulbs, lowering his head like a fullback and exiting cleanly toward his car.',
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: 'callen',
        pauseHoldSec: 4.5,
        minActionSec: 4.5,
        propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
        exitOrEntryVector: 'Callen charges cleanly past back porch frame-right through white flashbulb strobes',
        cadence: CelCadence.ONES_24FPS,
      },
    ];
  }

  return null;
}

// ============================================================================
// ADAPTIVE SCREENPLAY-DRIVEN PLANNER FOR ALL REMAINING SCENES (002..135)
// ============================================================================

function splitDialogueForTurns(line: string | null): [string | null, string | null] {
  if (!line) return [null, null];
  const sentences = line.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [line];
  if (sentences.length < 2) return [line, null];
  const mid = Math.ceil(sentences.length / 2);
  return [sentences.slice(0, mid).join(' '), sentences.slice(mid).join(' ')];
}

function buildAdaptiveSceneSeeds(scene: MovieSceneSpec): BlueprintShotSeed[] {
  const normPages = getNormalizedScenePages(scene);
  const targetSceneSec = Math.max(14, Number((normPages * 60.2).toFixed(1)));
  const isExterior = scene.slugline.startsWith('EXT.');
  const charNames = scene.characterKeys.map(
    (k) => CHARACTER_REFERENCE_BIBLE[k]?.characterName ?? k
  );
  const primarySubject = charNames[0] ?? 'Freddie Flores';
  const secondarySubject = charNames[1] ?? null;
  const groupLabel =
    charNames.length >= 3
      ? charNames.slice(0, 3).join(', ')
      : charNames.join(' & ') || primarySubject;
  const locName = MASTER_LOCATION_BIBLE[scene.locationKey]?.name ?? scene.slugline;
  const speakerName =
    scene.characterKeys
      .map((k) => CHARACTER_REFERENCE_BIBLE[k])
      .find((c) => c?.voiceProfileId === scene.dialogueSpeakerId)?.characterName ?? primarySubject;
  const listenerName =
    charNames.find((n) => n !== speakerName) ?? secondarySubject ?? primarySubject;

  const hasVO = scene.dialogueMode === SpeechMode.OFFSCREEN_VOICEOVER && Boolean(scene.dialogueLine);
  const hasLipSync = scene.dialogueMode === SpeechMode.ONSCREEN_LIP_SYNC && Boolean(scene.dialogueLine);
  const [linePartA, linePartB] = splitDialogueForTurns(scene.dialogueLine);

  // Tier 1: Brief visual / highway / flash beats (<= 0.48 normalized pages without 2-person lip-sync dialogue -> 2 or 3 shots)
  if (normPages <= 0.48 && (!hasLipSync || !secondarySubject)) {
    const useThreeShots = Boolean(scene.dialogueLine) || Boolean(scene.closingCoda);
    const totalWords = countSpokenWords(scene.dialogueLine);
    const speechSec = totalWords * SECONDS_PER_SPOKEN_WORD;
    const remPause = Math.max(6.0, targetSceneSec - speechSec);

    const seeds: BlueprintShotSeed[] = [
      {
        suffix: '01',
        title: `${scene.title} — Spatial Anchor`,
        shotSize: isExterior ? ShotScale.WIDE : ShotScale.MEDIUM_WIDE,
        composition: isExterior
          ? CompositionType.DISTANT_LANDSCAPE
          : secondarySubject
            ? CompositionType.TWO_SHOT
            : CompositionType.SHARED_DEPTH_FRAME,
        setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-A`,
        subjectInFrame: `${groupLabel} in ${locName}`,
        screenplayCue: `${scene.slugline} (pp. ${scene.pages}): "${scene.establishingBeat}"`,
        whatAudienceNeedsToSee: `Immediate geographic and physical orientation: ${scene.establishingBeat}`,
        whySizeAndComposition: `${isExterior ? '24mm Wide exterior' : '28mm Medium-Wide depth frame'} establishes speed, light, and spatial relationship in one glance without wasted setup.`,
        reasonToCutOrHold: `Cut closer as attention narrows onto ${scene.insertPropDetail.slice(0, 70)}.`,
        editTrigger: EditTriggerType.ESTABLISHING_ANCHOR,
        actionBody: scene.establishingBeat,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: scene.dialogueSpeakerId,
        pauseHoldSec: Number((remPause * (useThreeShots ? 0.36 : 0.52)).toFixed(1)),
      },
      {
        suffix: '02',
        title: `${scene.title} — Focal Action & Payoff`,
        shotSize: hasLipSync || hasVO ? ShotScale.MEDIUM_CLOSE : ShotScale.CLOSE_UP,
        composition:
          hasLipSync && secondarySubject
            ? CompositionType.OVER_THE_SHOULDER
            : hasLipSync || hasVO
              ? CompositionType.SINGLE
              : CompositionType.TACTILE_INSERT,
        setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-B`,
        subjectInFrame: hasLipSync ? speakerName : `${primarySubject} & ${scene.insertPropDetail.slice(0, 55)}`,
        screenplayCue: scene.dialogueLine
          ? `${speakerName.toUpperCase()}: "${scene.dialogueLine}" (pp. ${scene.pages})`
          : `"${scene.stagingActionBeat}" (pp. ${scene.pages})`,
        whatAudienceNeedsToSee: `${scene.stagingActionBeat} anchored by ${scene.insertPropDetail}`,
        whySizeAndComposition: `Stepping cleanly from Wide to ${hasLipSync || hasVO ? '50mm' : '65mm'} isolates the decisive human expression and prop detail that motivates this brief scene.`,
        reasonToCutOrHold: useThreeShots
          ? 'Hold through spoken cadence, then punctuate on tactile/exit detail.'
          : 'Cut cleanly on peak physical follow-through into the next scene.',
        editTrigger: hasVO
          ? EditTriggerType.CONTINUOUS_VO_BRIDGE
          : hasLipSync
            ? EditTriggerType.SPEAKER_TURN
            : EditTriggerType.ATTENTION_REVEAL_INSERT,
        actionBody: `${scene.stagingActionBeat} ${scene.insertPropDetail}`,
        spokenLine: scene.dialogueLine,
        speechMode: scene.dialogueLine ? scene.dialogueMode : SpeechMode.NONE,
        voiceProfileId: scene.dialogueSpeakerId,
        voContinuityGroup: hasVO ? `S${String(scene.sceneNumber).padStart(3, '0')}-VO` : null,
        pauseHoldSec: Number((remPause * (useThreeShots ? 0.36 : 0.48)).toFixed(1)),
        propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
      },
    ];

    if (useThreeShots) {
      seeds.push({
        suffix: '03',
        title: `${scene.title} — Tactile Punctuation / Exit`,
        shotSize: seeds[1].shotSize === ShotScale.CLOSE_UP ? ShotScale.MEDIUM : ShotScale.CLOSE_UP,
        composition: scene.closingCoda ? CompositionType.EMPTY_THRESHOLD_PILLOW : CompositionType.TACTILE_INSERT,
        setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-C`,
        subjectInFrame: scene.closingCoda ? `${primarySubject} & threshold` : scene.insertPropDetail,
        screenplayCue: scene.closingCoda ? `"${scene.closingCoda}" (pp. ${scene.pages})` : `Detail beat: "${scene.insertPropDetail}" (pp. ${scene.pages})`,
        whatAudienceNeedsToSee: scene.closingCoda ?? `Clean visual punctuation on ${scene.insertPropDetail} before outgoing cut.`,
        whySizeAndComposition: 'Distinct scale step prevents same-room jump cuts and gives the editor a clean outgoing cut point.',
        reasonToCutOrHold: 'Hold 1.2s after motion settles so the scene transition lands with rhythmic clarity.',
        editTrigger: scene.closingCoda ? EditTriggerType.MA_CODA_HOLD : EditTriggerType.PHYSICAL_EXIT_OR_ENTRY,
        actionBody: scene.closingCoda ?? scene.insertPropDetail,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: scene.dialogueSpeakerId,
        pauseHoldSec: Number((remPause * 0.28).toFixed(1)),
      });
    }

    return seeds;
  }

  // Tier 2 & Tier 3: Standard dramatic scenes (4-6 shots) & Extended multi-page confrontations (7-8 shots)
  const isExtended = normPages >= 1.05;
  const isMajor = normPages >= 1.85;
  const totalWords = countSpokenWords(scene.dialogueLine);
  const speechSec = totalWords * SECONDS_PER_SPOKEN_WORD;
  const totalPausePool = Math.max(18, targetSceneSec - speechSec);

  const rawSeeds: Omit<BlueprintShotSeed, 'pauseHoldSec'>[] = [];

  // Shot 1: Geography & power geometry anchor
  rawSeeds.push({
    suffix: '01',
    title: `${scene.title} — Room Geography & Blocking`,
    shotSize: ShotScale.WIDE,
    composition:
      charNames.length >= 3
        ? CompositionType.GROUP_TABLEAU
        : secondarySubject
          ? CompositionType.SHARED_DEPTH_FRAME
          : CompositionType.EMPTY_THRESHOLD_PILLOW,
    setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-A-WIDE`,
    subjectInFrame: `${groupLabel} inside ${locName}`,
    screenplayCue: `${scene.slugline} (pp. ${scene.pages}): "${scene.establishingBeat}"`,
    whatAudienceNeedsToSee: `Spatial blocking and emotional temperature on entry: ${scene.establishingBeat}`,
    whySizeAndComposition:
      charNames.length >= 3
        ? '24mm ensemble tableau maps every character’s status position in the room before isolating singles.'
        : secondarySubject
          ? '24mm shared depth frame holds both characters against period architecture so power distance is immediately legible.'
          : '24mm architectural wide lets physical solitude inside the environment register before moving closer.',
    reasonToCutOrHold: `Cut in to 35mm once room geography is clear and ${primarySubject} initiates physical staging.`,
    editTrigger: EditTriggerType.ESTABLISHING_ANCHOR,
    actionBody: scene.establishingBeat,
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: scene.dialogueSpeakerId,
  });

  // Shot 2: Physical staging & shared interaction
  rawSeeds.push({
    suffix: '02',
    title: `${scene.title} — Physical Staging & Action`,
    shotSize: ShotScale.MEDIUM,
    composition: secondarySubject ? CompositionType.TWO_SHOT : CompositionType.SINGLE,
    setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-B-MED`,
    subjectInFrame: secondarySubject ? `${primarySubject} & ${secondarySubject}` : primarySubject,
    screenplayCue: `"${scene.stagingActionBeat}" (pp. ${scene.pages})`,
    whatAudienceNeedsToSee: `Real-time body mechanics and prop handling: ${scene.stagingActionBeat}`,
    whySizeAndComposition: secondarySubject
      ? '35mm shared two-shot lets both bodies play the physical action in real time without premature ping-pong cutting.'
      : '35mm waist-up single gives arms and torso room to execute physical business with tangible weight.',
    reasonToCutOrHold: hasLipSync
      ? `Move in to 50mm as ${speakerName} speaks the scene’s key turn.`
      : hasVO
        ? 'Step closer as interior voiceover reframes what the action means.'
        : 'Step into tactile insert as attention locks onto the key object.',
    editTrigger: EditTriggerType.SHARED_FRAME_PAYOFF,
    actionBody: scene.stagingActionBeat,
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: scene.dialogueSpeakerId,
    propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
  });

  // Shot 3: Primary vocal / subtext beat
  rawSeeds.push({
    suffix: '03',
    title: hasLipSync
      ? `${speakerName} — Primary Verbal Turn`
      : hasVO
        ? `${speakerName} — Interior Voiceover Frame`
        : `${primarySubject} — Silent Subtext Appraisal`,
    shotSize: ShotScale.MEDIUM_CLOSE,
    composition:
      hasLipSync && secondarySubject
        ? CompositionType.OVER_THE_SHOULDER
        : CompositionType.SINGLE,
    setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-C-MCU`,
    subjectInFrame: speakerName,
    screenplayCue: scene.dialogueLine
      ? `${speakerName.toUpperCase()}: "${(linePartA ?? scene.dialogueLine).slice(0, 140)}" (pp. ${scene.pages})`
      : `Silent eyeline shift on ${primarySubject} (pp. ${scene.pages})`,
    whatAudienceNeedsToSee: hasLipSync
      ? `${speakerName}’s vocal inflection and micro-expression driving the scene’s dramatic turn.`
      : hasVO
        ? `Contrast between ${primarySubject}’s guarded outward stillness and candid voiceover reflection.`
        : `${primarySubject}’s silent decision forming behind the eyes before touching the prop.`,
    whySizeAndComposition:
      hasLipSync && secondarySubject
        ? `50mm OTS past ${listenerName}’s shoulder preserves spatial axis while isolating ${speakerName}’s eyes and mouth.`
        : '50mm chest-up single separates subtle facial subtext from background clutter.',
    reasonToCutOrHold:
      secondarySubject && (isExtended || hasLipSync)
        ? `Cut to ${listenerName}’s silent reaction before the thought fully settles — Juno-style pre-end reaction timing.`
        : `Shift down to tactile 65mm close-up as eyeline drops onto ${scene.insertPropDetail.slice(0, 50)}.`,
    editTrigger: hasVO
      ? EditTriggerType.CONTINUOUS_VO_BRIDGE
      : secondarySubject
        ? EditTriggerType.LISTENER_REACTION_PRE_END
        : EditTriggerType.ATTENTION_REVEAL_INSERT,
    actionBody: hasLipSync
      ? `${speakerName} speaks with grounded period restraint while ${listenerName} holds in foreground axis.`
      : `${primarySubject} holds steady in frame, eyes tracking the room with quiet concentration.`,
    spokenLine: isExtended && linePartB ? linePartA : scene.dialogueLine,
    speechMode: scene.dialogueLine ? scene.dialogueMode : SpeechMode.NONE,
    voiceProfileId: scene.dialogueSpeakerId,
    voContinuityGroup: hasVO && isExtended && linePartB ? `S${String(scene.sceneNumber).padStart(3, '0')}-VO` : null,
  });

  // Extended scenes add listener reaction + counter-turn + topic reset re-using camera setups!
  if (isExtended && secondarySubject) {
    rawSeeds.push({
      suffix: '04',
      title: `${listenerName} — Silent Posture & Eyeline Reaction`,
      shotSize: ShotScale.CLOSE_UP,
      composition: CompositionType.SINGLE,
      setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-D-LISTENER-CU`,
      subjectInFrame: listenerName,
      screenplayCue: `Reaction beat on ${listenerName} absorbing ${speakerName}’s words in ${scene.slugline} (pp. ${scene.pages})`,
      whatAudienceNeedsToSee: `How the line lands on ${listenerName}’s jaw, breathing, and posture — information a wider frame would hide.`,
      whySizeAndComposition: '65mm isolated reaction single earns its cut because the power shift registers silently on the listener’s face.',
      reasonToCutOrHold: linePartB
        ? `Return to ${speakerName} (reusing Setup C stepped to 35mm/50mm) or tactile prop as the second half of the thought lands.`
        : 'Cut to the tactile object between them as attention shifts to physical evidence.',
      editTrigger: EditTriggerType.LISTENER_REACTION_PRE_END,
      actionBody: `${listenerName} absorbs the remark without speaking, jaw tightening and gaze shifting half an inch.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: scene.dialogueSpeakerId,
    });
  }

  // Tactile prop / hand insert (always stepped cleanly in scale!)
  const prevScaleBeforeInsert = rawSeeds[rawSeeds.length - 1].shotSize;
  const insertScale =
    prevScaleBeforeInsert === ShotScale.CLOSE_UP ? ShotScale.EXTREME_CLOSE : ShotScale.CLOSE_UP;

  rawSeeds.push({
    suffix: String(rawSeeds.length + 1).padStart(2, '0'),
    title: `Tactile Detail — ${scene.insertPropDetail.slice(0, 44)}`,
    shotSize: insertScale,
    composition: CompositionType.TACTILE_INSERT,
    setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-INSERT`,
    subjectInFrame: scene.insertPropDetail,
    screenplayCue: `Prop & hand detail: "${scene.insertPropDetail}" (pp. ${scene.pages})`,
    whatAudienceNeedsToSee: `Concrete physical storytelling detail without requiring full-body framing: ${scene.insertPropDetail}`,
    whySizeAndComposition: `${SHOT_SCALE_LENS[insertScale]} tactile insert accentuates hand/object texture and bridges the edit rhythm cleanly inside the same room.`,
    reasonToCutOrHold: linePartB && isExtended
      ? 'Carry vocal/emotional momentum out of the tactile insert back onto human faces.'
      : scene.closingCoda
        ? 'Pull out to wider architectural frame for the closing emotional coda.'
        : 'Hold 1.0s on settled prop physics before cutting to the next scene.',
    editTrigger: hasVO && isExtended && linePartB ? EditTriggerType.CONTINUOUS_VO_BRIDGE : EditTriggerType.ATTENTION_REVEAL_INSERT,
    actionBody: scene.insertPropDetail,
    spokenLine: isExtended && linePartB ? linePartB : null,
    speechMode: isExtended && linePartB && scene.dialogueLine ? scene.dialogueMode : SpeechMode.NONE,
    voiceProfileId: scene.dialogueSpeakerId,
    voContinuityGroup: hasVO && isExtended && linePartB ? `S${String(scene.sceneNumber).padStart(3, '0')}-VO` : null,
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
  });

  if (isMajor) {
    // Re-use Setup B (Medium Two-Shot / Single) for mid-scene topic shift, then step to MCU
    rawSeeds.push({
      suffix: String(rawSeeds.length + 1).padStart(2, '0'),
      title: `${scene.title} — Topic Reset in Shared Space`,
      shotSize: ShotScale.MEDIUM,
      composition: secondarySubject ? CompositionType.TWO_SHOT : CompositionType.SHARED_DEPTH_FRAME,
      setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-B-MED`,
      subjectInFrame: groupLabel,
      screenplayCue: `Mid-scene spatial reset across ${locName} (pp. ${scene.pages})`,
      whatAudienceNeedsToSee: `How the physical distance between ${groupLabel} has shifted after the central reveal.`,
      whySizeAndComposition: 'Returning to Setup B (35mm medium) re-anchors room geography after tight close-ups, mirroring disciplined multi-page dramatic editing.',
      reasonToCutOrHold: 'Step in to 50mm for the decisive emotional turn before the scene’s exit beat.',
      editTrigger: EditTriggerType.TOPIC_RESET_WIDER,
      actionBody: `${primarySubject} shifts weight inside ${locName}, recalibrating the space across from ${listenerName}.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: scene.dialogueSpeakerId,
    });

    rawSeeds.push({
      suffix: String(rawSeeds.length + 1).padStart(2, '0'),
      title: `${primarySubject} — Decisive Resolving Beat`,
      shotSize: ShotScale.MEDIUM_CLOSE,
      composition: CompositionType.SINGLE,
      setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-C-MCU`,
      subjectInFrame: primarySubject,
      screenplayCue: `Resolving beat for ${primarySubject} in ${scene.title} (pp. ${scene.pages})`,
      whatAudienceNeedsToSee: `${primarySubject} locking in the internal consequence of the scene before departing or settling.`,
      whySizeAndComposition: 'Reusing Setup C (50mm single) lets the audience compare entry posture against exit resolve on the exact same lens.',
      reasonToCutOrHold: 'Hold steady on eye line, then release into wider outgoing frame.',
      editTrigger: EditTriggerType.SHARED_FRAME_PAYOFF,
      actionBody: `${primarySubject} holds a steady, resolved expression as ambient ${locName} room tone settles.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: scene.dialogueSpeakerId,
    });
  }

  if (scene.closingCoda || isExtended) {
    const prevScale = rawSeeds[rawSeeds.length - 1].shotSize;
    const codaScale =
      prevScale === ShotScale.MEDIUM_WIDE ? ShotScale.WIDE : ShotScale.MEDIUM_WIDE;
    rawSeeds.push({
      suffix: String(rawSeeds.length + 1).padStart(2, '0'),
      title: `${scene.title} — Outgoing Threshold / Ma Coda`,
      shotSize: codaScale,
      composition: scene.closingCoda ? CompositionType.SHARED_DEPTH_FRAME : CompositionType.EMPTY_THRESHOLD_PILLOW,
      setupKey: `SETUP-S${String(scene.sceneNumber).padStart(3, '0')}-CODA`,
      subjectInFrame: scene.closingCoda ? `${groupLabel} in ${locName}` : `${locName} outgoing threshold`,
      screenplayCue: scene.closingCoda
        ? `"${scene.closingCoda}" (pp. ${scene.pages})`
        : `Outgoing room hold concluding ${scene.slugline} (pp. ${scene.pages})`,
      whatAudienceNeedsToSee:
        scene.closingCoda ?? `Breathing room after the dramatic turn in ${locName} so the audience digests the shift before the next slugline.`,
      whySizeAndComposition: `${SHOT_SCALE_LENS[codaScale]} wider release frame steps out from tight coverage and restores spatial perspective.`,
      reasonToCutOrHold: 'Hold quiet stillness so the outgoing cut is motivated by emotional completion rather than abrupt truncation.',
      editTrigger: EditTriggerType.MA_CODA_HOLD,
      actionBody: scene.closingCoda ?? `${primarySubject} completes the final stillness beat inside ${locName} before the cut.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: scene.dialogueSpeakerId,
      propTrajectory:
        scene.closingCoda && /\b(walks out|sprints|drives|climbs in|backs out|vanish|disappear|slides shut)\b/i.test(scene.closingCoda)
          ? PropTrajectoryMode.EXIT_FRAME_CLEAN
          : PropTrajectoryMode.STATIC_IN_PLACE,
    });
  }

  // Distribute pauseHoldSec proportionally across rawSeeds so total scene duration matches screenplay page weight cleanly
  const perSeedPause = Number((totalPausePool / rawSeeds.length).toFixed(1));
  return rawSeeds.map((s, idx) => {
    const weight = idx === 0 ? 1.05 : idx === rawSeeds.length - 1 ? 1.15 : 0.95;
    return {
      ...s,
      pauseHoldSec: Math.max(2.2, Number((perSeedPause * weight).toFixed(1))),
    };
  });
}

// ============================================================================
// UNCERTAIN DURATION SCENES (MONTAGES, RECONSTRUCTIONS, MUSICAL/SILENT SEQUENCES)
// ============================================================================

const UNCERTAIN_SCENE_REASONS: Record<number, string> = {
  14: 'Flight 245 cabin reconstruction specifies "RESTRICTED FRAMING -- FRAGMENTS OF ORDINARY FLIGHT" plus cockpit static attenuation; final length depends on sound-design pacing.',
  15: 'Wordless Valley of Mexico distant wing-lights drop and orange flame sheet; hold length before the smash cut to CBS News Bulletin is pure editorial silence.',
  60: 'Life Drawing Studio transitions from spoken dialogue into silent north-light charcoal drawing ("SHHH-SCRAPE of vine charcoal across toothy newsprint").',
  73: ' welcome-dance sequence in Levinson Pavilion runs over live Earth, Wind & Fire horn arrangement whose musical phrasing governs dance hold.',
  80: 'Signor Guido’s Beverly Hills salon haircut/blow-dry transformation plays as a rhythmic physical montage.',
  92: 'Lenny’s wordless Moog synthesizer improvisation twists lyrical phrases into outer-space dissonance before dialogue begins.',
  93: 'Includes Lenny’s live pipe-organ blast of Bach’s Toccata and Fugue in D Minor ("BOOOOOOOM!") rattling Harbour House.',
  97: 'San Diego Freeway 98-MPH sensory fragments + hard cut to ringing black silence depend on stunt/sound rhythm.',
  99: '1976 Billy Ramos garage-roof flashback cuts to black over rising ambulance siren into ocean wind.',
  111: 'Bear Lodge High Sierras sequence explicitly specifies "NO VOICE-OVER -- ONLY WIND IN PINE NEEDLES AND RUNNING WATER" across store, diner, and lake island.',
  125: 'La Cienega Supper Club & Discotheque slow soul ballad hold depends on licensed/scored song tempo.',
  134: 'Hollywood Soundstage Rosenfeld Videoworks crane-and-band shoot runs under Natalie’s epistolary VO.',
};

// ============================================================================
// SCENE & FULL-MOVIE COMPILATION API
// ============================================================================

export function getLegacySceneCutCount(scene: MovieSceneSpec): number {
  if (scene.sceneNumber === 1) return 17;
  return scene.closingCoda ? 5 : 4;
}

export function buildSceneCoveragePlan(
  sceneNumber: number,
  movieStartSec = 0,
  overrides?: Record<string, ShotOverrideInput>,
  allowCutIns = false,
  options?: ScenePlanBuildOptions,
): SceneCoveragePlan {
  const scene = MOVIE_SCENES_135.find((s) => s.sceneNumber === sceneNumber);
  if (!scene) {
    throw new Error(`Scene ${sceneNumber} not found in 135-scene screenplay index.`);
  }

  if (scene.sceneNumber === 1) {
    return buildScene001Plan(scene, movieStartSec, overrides, allowCutIns, options);
  }

  const seeds = getBespokeSeedsForBenchmarkScene(scene.sceneNumber) ?? buildAdaptiveSceneSeeds(scene);
  const scenePrefix = `S${String(scene.sceneNumber).padStart(3, '0')}`;
  let cursor = 0;

  // Enforce strict scale-step hygiene across adjacent cuts and clamp out cut-ins when allowCutIns is false
  const scaleCycle: ShotScale[] = allowCutIns
    ? [
        ShotScale.WIDE,
        ShotScale.MEDIUM,
        ShotScale.MEDIUM_CLOSE,
        ShotScale.CLOSE_UP,
        ShotScale.EXTREME_CLOSE,
        ShotScale.MEDIUM_WIDE,
      ]
    : [
        ShotScale.MEDIUM_CLOSE,
        ShotScale.MEDIUM,
        ShotScale.MEDIUM_WIDE,
        ShotScale.WIDE,
      ];

  let prevScale: ShotScale | null = null;
  let prevComp: CompositionType | null = null;
  let prevSetupId: string | null = null;

  const shots: ShotDecisionRecord[] = seeds.map((seed, idx) => {
    const fullCutId = `${scenePrefix}-${seed.suffix}`;
    const ov = overrides?.[fullCutId];
    let adjustedSeed = seed;

    if (!allowCutIns) {
      let nextSize = adjustedSeed.shotSize;
      let nextComp = adjustedSeed.composition;
      let changed = false;

      if (
        !ov?.shotScale &&
        (nextSize === ShotScale.CLOSE_UP || nextSize === ShotScale.EXTREME_CLOSE)
      ) {
        nextSize = ShotScale.MEDIUM_CLOSE;
        changed = true;
      }
      if (!ov?.composition && nextComp === CompositionType.TACTILE_INSERT) {
        nextComp =
          scene.characterKeys.length >= 2
            ? CompositionType.TWO_SHOT
            : scene.characterKeys.length === 1
              ? CompositionType.SINGLE
              : CompositionType.SHARED_DEPTH_FRAME;
        changed = true;
      }
      if (changed) {
        adjustedSeed = { ...adjustedSeed, shotSize: nextSize, composition: nextComp };
      }
    }

    if (!ov?.shotScale && prevScale && adjustedSeed.shotSize === prevScale) {
      const nextDiff = scaleCycle.find((sc) => sc !== prevScale) ?? ShotScale.MEDIUM;
      adjustedSeed = { ...adjustedSeed, shotSize: nextDiff };
    }

    const built = buildCutSpecFromSeed(scene, adjustedSeed, ov);

    const fourDecisions =
      adjustedSeed.fourDecisions ??
      deriveFourDecisionAnalysis({
        shotIndex: idx + 1,
        prevShotSize: prevScale,
        prevComposition: prevComp,
        prevSetupId,
        shotSize: built.finalScale,
        composition: built.finalComposition,
        setupId: adjustedSeed.setupKey,
        subjectInFrame: adjustedSeed.subjectInFrame,
        screenplayCue: adjustedSeed.screenplayCue,
        whatAudienceNeedsToSee: adjustedSeed.whatAudienceNeedsToSee,
        whySizeAndComposition: adjustedSeed.whySizeAndComposition,
        reasonToCutOrHold: adjustedSeed.reasonToCutOrHold,
        editTrigger: adjustedSeed.editTrigger,
        speechMode: built.cutSpec.speechMode,
        voiceProfileId: built.cutSpec.voiceProfileId,
      });

    prevScale = built.finalScale;
    prevComp = built.finalComposition;
    prevSetupId = adjustedSeed.setupKey;

    const rec: ShotDecisionRecord = {
      cutId: built.cutSpec.cutId,
      shotIndex: idx + 1,
      sceneStartSec: Number(cursor.toFixed(1)),
      movieStartSec: Number((movieStartSec + cursor).toFixed(1)),
      durationSec: built.durationSec,
      spokenWordCount: built.spokenWords,
      speechDurationSec: built.speechSec,
      pauseAndActionSec: built.pauseSec,
      voContinuityGroup: adjustedSeed.voContinuityGroup ?? null,
      shotSize: built.finalScale,
      composition: built.finalComposition,
      cameraSetupId: adjustedSeed.setupKey,
      generatedClipIds: makeClipIds(built.cutSpec.cutId, built.durationSec),
      subjectInFrame: adjustedSeed.subjectInFrame,
      screenplayCue: adjustedSeed.screenplayCue,
      whatAudienceNeedsToSee: adjustedSeed.whatAudienceNeedsToSee,
      whySizeAndComposition: adjustedSeed.whySizeAndComposition,
      reasonToCutOrHold: adjustedSeed.reasonToCutOrHold,
      editTrigger: adjustedSeed.editTrigger,
      editorialLens: resolveSceneEditorialLens(scene),
      cutawayTier: built.cutSpec.cutawayTier ?? 'CORE',
      saySeeTrigger: built.cutSpec.saySeeTrigger ?? null,
      bridgePurpose: built.cutSpec.bridgePurpose ?? null,
      referenceHighlightRef: built.cutSpec.referenceHighlightRef ?? null,
      fourDecisions,
      cutSpec: built.cutSpec,
    };
    cursor += built.durationSec;
    return rec;
  });

  const uniqueSetups = new Set(shots.map((s) => s.cameraSetupId)).size;
  const totalClips = shots.reduce((acc, s) => acc + s.generatedClipIds.length, 0);
  const totalWords = shots.reduce((acc, s) => acc + s.spokenWordCount, 0);
  const totalSpeech = Number(shots.reduce((acc, s) => acc + s.speechDurationSec, 0).toFixed(1));
  const totalDuration = Number(cursor.toFixed(1));
  const uncertaintyReason = UNCERTAIN_SCENE_REASONS[scene.sceneNumber] ?? null;

  const patternChain = shots
    .map((s) => `${s.shotSize.toUpperCase()} (${COMPOSITION_LABELS[s.composition]})`)
    .join(' -> ');

  const defaultPlanMode = resolveDefaultPlanMode(scene, options?.customScriptBeats);
  const effectivePlanMode = options?.planMode ?? defaultPlanMode;
  const coverageReelsPlan =
    effectivePlanMode === 'COVERAGE_REELS'
      ? buildSceneCoverageReelsAndEdl(scene, { customScriptBeats: options?.customScriptBeats })
      : null;

  return {
    sceneNumber: scene.sceneNumber,
    legacyCutCount: getLegacySceneCutCount(scene),
    cameraSetupsCount: uniqueSetups,
    generatedClipsCount: totalClips,
    finishedShotsCount: shots.length,
    editPointsCount: shots.length,
    pageCountEstimate: getNormalizedScenePages(scene),
    spokenWordsTotal: totalWords,
    speechTimeSec: totalSpeech,
    pauseAndActionTimeSec: Number(Math.max(0, totalDuration - totalSpeech).toFixed(1)),
    sceneDurationSec: totalDuration,
    movieStartSec: Number(movieStartSec.toFixed(1)),
    movieEndSec: Number((movieStartSec + totalDuration).toFixed(1)),
    durationUncertain: Boolean(uncertaintyReason),
    uncertaintyNote: uncertaintyReason,
    framingPatternSummary: patternChain,
    scenePacingMode: resolveScenePacingMode(scene),
    editorialLens: resolveSceneEditorialLens(scene),
    planMode: effectivePlanMode,
    defaultPlanMode,
    coverageReelsPlan,
    shots,
  };
}

const cachedAllScenePlansByCutInMode: Record<'noCutIns' | 'withCutIns', SceneCoveragePlan[] | null> = {
  noCutIns: null,
  withCutIns: null,
};

export function getAll135ScenePlans(
  allOverrides?: Record<number, Record<string, ShotOverrideInput>>,
  allowCutIns = false,
): SceneCoveragePlan[] {
  const hasOverrides = Boolean(allOverrides && Object.keys(allOverrides).length > 0);
  const cacheKey = allowCutIns ? 'withCutIns' : 'noCutIns';
  if (!hasOverrides && cachedAllScenePlansByCutInMode[cacheKey]) {
    return cachedAllScenePlansByCutInMode[cacheKey]!;
  }

  let runningMovieSec = 0;
  const plans = MOVIE_SCENES_135.map((s) => {
    const plan = buildSceneCoveragePlan(
      s.sceneNumber,
      runningMovieSec,
      allOverrides?.[s.sceneNumber],
      allowCutIns,
    );
    runningMovieSec = plan.movieEndSec;
    return plan;
  });

  if (!hasOverrides) {
    cachedAllScenePlansByCutInMode[cacheKey] = plans;
  }
  return plans;
}

export function buildMovieCoverageAndRuntimeReport(
  allOverrides?: Record<number, Record<string, ShotOverrideInput>>,
  allowCutIns = false,
): MovieCoverageAndRuntimeReport {
  const plans = getAll135ScenePlans(allOverrides, allowCutIns);
  const legacyCompiledCuts = plans.reduce((acc, p) => acc + p.legacyCutCount, 0);
  const revisedCameraSetups = plans.reduce((acc, p) => acc + p.cameraSetupsCount, 0);
  const revisedGeneratedClips = plans.reduce((acc, p) => acc + p.generatedClipsCount, 0);
  const revisedFinishedShots = plans.reduce((acc, p) => acc + p.finishedShotsCount, 0);
  const revisedEditPoints = plans.reduce((acc, p) => acc + p.editPointsCount, 0);
  const totalSpokenWords = plans.reduce((acc, p) => acc + p.spokenWordsTotal, 0);
  const totalSpeechSec = Number(plans.reduce((acc, p) => acc + p.speechTimeSec, 0).toFixed(1));
  const projectedRuntimeSec = Number(plans.reduce((acc, p) => acc + p.sceneDurationSec, 0).toFixed(1));
  const totalPauseAndActionSec = Number(Math.max(0, projectedRuntimeSec - totalSpeechSec).toFixed(1));

  const acts: Array<'Act I' | 'Act II-A' | 'Act II-B' | 'Act III'> = [
    'Act I',
    'Act II-A',
    'Act II-B',
    'Act III',
  ];
  const actLabels: Record<string, string> = {
    'Act I': 'Act I · Santa Amelia & Flight 245',
    'Act II-A': 'Act II-A · Valverde, Lenny & Natalie',
    'Act II-B': 'Act II-B · Thanksgiving, Framing & Sierras',
    'Act III': "Act III · Captain's Chair & Greenwich Village",
  };

  const actSummaries = acts.map((actKey) => {
    const actSceneNums = new Set(
      MOVIE_SCENES_135.filter((s) => s.act === actKey).map((s) => s.sceneNumber)
    );
    const actPlans = plans.filter((p) => actSceneNums.has(p.sceneNumber));
    const firstNum = actPlans[0]?.sceneNumber ?? 1;
    const lastNum = actPlans[actPlans.length - 1]?.sceneNumber ?? 1;
    return {
      act: actLabels[actKey],
      sceneRange: `Scenes ${String(firstNum).padStart(3, '0')}–${String(lastNum).padStart(3, '0')}`,
      sceneCount: actPlans.length,
      legacyCuts: actPlans.reduce((a, p) => a + p.legacyCutCount, 0),
      cameraSetups: actPlans.reduce((a, p) => a + p.cameraSetupsCount, 0),
      finishedShots: actPlans.reduce((a, p) => a + p.finishedShotsCount, 0),
      runtimeSec: Number(actPlans.reduce((a, p) => a + p.sceneDurationSec, 0).toFixed(1)),
    };
  });

  const uncertainDurationScenes = plans
    .filter((p) => p.durationUncertain)
    .map((p) => {
      const sc = MOVIE_SCENES_135.find((s) => s.sceneNumber === p.sceneNumber)!;
      return {
        sceneNumber: p.sceneNumber,
        slugline: sc.slugline,
        pages: sc.pages,
        estimatedDurationSec: p.sceneDurationSec,
        reason: p.uncertaintyNote ?? '',
      };
    });

  return {
    legacyCompiledCuts,
    revisedCameraSetups,
    revisedGeneratedClips,
    revisedFinishedShots,
    revisedEditPoints,
    totalSpokenWords,
    totalSpeechSec,
    totalPauseAndActionSec,
    projectedRuntimeSec,
    projectedRuntimeFormatted: formatTimecodeMMSS(projectedRuntimeSec),
    targetRuntimeSec: TARGET_MOVIE_RUNTIME_SEC,
    targetRuntimeFormatted: formatTimecodeMMSS(TARGET_MOVIE_RUNTIME_SEC),
    varianceFromTargetSec: Number((projectedRuntimeSec - TARGET_MOVIE_RUNTIME_SEC).toFixed(1)),
    actSummaries,
    uncertainDurationScenes,
  };
}

// ============================================================================
// DELIVERABLE 1: AUDIT OF HOW THE LEGACY COMPILER CHOSE SHOTS
// ============================================================================

export const LEGACY_COMPILER_AUDIT: LegacyCompilerAuditReport = {
  legacyTotalCompiledCuts: 567,
  formulaBreakdown: '17 (Scene 001 hand-authored pilot) + 480 (120 scenes × 4 fixed template cuts) + 70 (14 scenes with closingCoda × 5 cuts) = 567 compiled cuts',
  scene001CutCount: 17,
  fourCutSceneCount: 120,
  fiveCutSceneCount: 14,
  screenplayFieldsReadByLegacy: [
    {
      field: 'spec.sceneNumber === 1',
      legacyUsage: 'Hardcoded bypass returning hand-authored SCENE_01_17_CUTS (17 cuts: 00..12 including 10A..11B).',
      limitation: 'None of Scene 001’s household cutaways, ballistic two-part throws, or multi-cut VO bridges existed in the compiler logic for Scenes 002–135.',
    },
    {
      field: 'spec.establishingBeat',
      legacyUsage: 'Always mapped to Cut 01: ShotScale.WIDE (24mm) with SpeechMode.NONE.',
      limitation: 'Forced a 24mm Wide opening even on restricted interior or two-shot scenes.',
    },
    {
      field: 'spec.stagingActionBeat',
      legacyUsage: 'Always mapped to Cut 02: ShotScale.MEDIUM (35mm) with SpeechMode.NONE.',
      limitation: 'Assumed one silent physical staging beat per scene regardless of page count.',
    },
    {
      field: 'spec.dialogueLine / dialogueMode / dialogueSpeakerId',
      legacyUsage: 'Always mapped to Cut 03: ShotScale.MEDIUM_CLOSE (50mm) reading a single representative line.',
      limitation: 'Speaker changes NEVER triggered cuts because the data model stored only one dialogueLine per scene.',
    },
    {
      field: 'spec.insertPropDetail',
      legacyUsage: 'Always mapped to Cut 04: ShotScale.CLOSE_UP (65mm) tactile prop/reaction insert.',
      limitation: 'Placed a mandatory 65mm insert at Cut 04 in all 134 non-pilot scenes even when a shared frame already carried the payoff.',
    },
    {
      field: 'spec.closingCoda !== null',
      legacyUsage: 'Appended optional Cut 05: ShotScale.MEDIUM_WIDE (28mm) on the 14 scenes with a non-null closingCoda.',
      limitation: 'Only 14 of 134 scenes received a 5th cut; page span (spec.pages) was completely ignored.',
    },
  ],
  auditAnswers: [
    {
      question: 'Do speaker changes trigger cuts in the legacy compiler?',
      finding: 'No. Every scene after Scene 001 stored a single representative dialogueLine and dialogueSpeakerId, placed unconditionally into Cut 03 (50mm Medium Close-Up).',
      codeEvidence: 'cinematographyCompiler.ts: Cut 01/02/04/05 hardcode SpeechMode.NONE; only Cut 03 reads spec.dialogueLine.',
    },
    {
      question: 'Does scene length (pages) affect coverage in the legacy compiler?',
      finding: 'No. spec.pages was never read by compileSceneShotList. Nine-page Scene 030 (pp. 27–35) received 4 cuts — fewer than a 1-page scene with a closingCoda.',
      codeEvidence: 'Scene 030 had closingCoda: null, producing S030-01..S030-04 (4 cuts) across 9 screenplay pages.',
    },
    {
      question: 'Does a fixed template repeat the same sequence of angles?',
      finding: 'Yes. Across all 134 scenes after Scene 001, the compiler emitted the identical 4-angle progression: 24mm Wide -> 35mm Medium -> 50mm Medium Close-Up -> 65mm Close-Up (+ optional 28mm Medium-Wide).',
      codeEvidence: 'compileSceneShotList constructed cuts = [01 Wide, 02 Medium, 03 MCU, 04 CU] unconditionally.',
    },
    {
      question: 'Why did Scene 001 receive 17 cuts while Scenes 002–135 received 4 or 5, and what are the 567 "compiled cuts"?',
      finding: 'Scene 001 bypassed the compiler and returned hand-authored SCENE_01_17_CUTS. The 567 figure counted 17 hand-authored cuts + 120×4 template cuts + 14×5 template cuts — conflating camera setups, raw 15s AI clip plates, and finished edit shots.',
      codeEvidence: 'TOTAL_COMPILED_MOVIE_CUTS summed compileSceneShotList(s.sceneNumber).length across all 135 entries.',
    },
  ],
  decisionProvenance: [
    {
      sourceCategory: 'Hand-Authored Shot Sheet',
      items: [
        'Scene 001’s 17 cuts (00..12 including 10A..11B household cutaways, Kleenex two-cut throw, and continuous VO across 07–09) in pipelineRules.ts.',
        'Per-scene curated summary fields (establishingBeat, stagingActionBeat, insertPropDetail, closingCoda, scriptHazardNote) in movieBibleData.ts.',
      ],
    },
    {
      sourceCategory: 'Code-Derived Rule',
      items: [
        'Locked-tripod 2D camera sanitizer (blocking pan/tilt/zoom/dolly, readable English text on paper, multi-Snoopy duplication, and damping adverbs).',
        'Same-room scale-step continuity check (auditSceneContinuity warning whenever adjacent cuts in one canonicalRoomRef share the same ShotScale).',
        'Voice-profile continuity check locking character speaker timbres across cuts.',
      ],
    },
    {
      sourceCategory: 'Previously Undocumented Heuristic',
      items: [
        'The universal Wide -> Medium -> MCU -> CU 4-shot funnel applied identically to 0.3-page highway beats and 9-page dramatic confrontations.',
        'Absence of separate Composition tracking (treating "Medium" as sufficient without specifying Single, Two-Shot, OTS, or Shared Depth).',
        'Scene-index +1 drift from Scene 038 onward caused by treating p. 41’s inline QUICK FANTASY FLASH as standalone Scene 038 and merging two p. 149 sluglines at Scene 134.',
      ],
    },
  ],
  scene030Comparison: {
    legacyBehavior:
      'Scene 030 (pp. 27–35, 9 pages, Callen probate office) received 4 template cuts (24mm Wide -> 35mm Medium -> 50mm MCU with one Callen line -> 65mm folder insert), dropping Freddie’s Stanford bluff, Callen’s prosecutor rug pace, the Valverde intercom wink, Freddie’s first laugh in eight weeks, and his fierce refusal to sell the Maple Street house.',
    revisedBehavior:
      'Scene 030 now compiles 14 screenplay-motivated finished shots built from 8 reusable camera setups, tracking every power reversal, pre-end listener reaction, VO bridge, and topic reset across pp. 27–35.',
  },
};

// ============================================================================
// DELIVERABLE 2: JUNO EDITORIAL REFERENCE & AVAILABILITY DISCLOSURE
// ============================================================================

export const JUNO_EDITORIAL_REFERENCE: JunoEditorialReferenceReport = {
  coverageAvailabilityStatement:
    'Workspace Verification Disclosure: Neither the finished Juno (2007) film/timecoded footage nor the Juno screenplay is present in the project workspace (/public/assets/aistudio/ contains only The Me Inside of Me screenplay PDF and production assets). Per instructions, zero unverified Juno timecodes, shot durations, or shot-by-shot camera logs are fabricated or reported here.',
  audioAvailabilityStatement:
    'Audio Timing Disclosure: No recorded WAV/MP3 dialogue or voiceover stems exist in the workspace yet. All spoken dialogue and narration are timed deterministically at 150 words per minute (0.4 seconds per spoken word) plus explicit non-overlapping pause/action holds, carrying continuous VO across picture cuts and counting overlapping speech and physical business once.',
  shotSizeVsCompositionRule:
    'Every shot in the workbench records Shot Size (Wide, Medium-Wide, Medium, Medium Close-Up, Close-Up, Extreme Close-Up) and Composition (Isolated Single, Shared Two-Shot, Over-the-Shoulder, Shared FG/BG Depth Frame, Ensemble Tableau, Tactile Insert, Eyeline POV, Empty Pillow, Distant Landscape) as two independent axes.',
  editorialPatterns: [
    {
      patternId: 'JUNO-PAT-01',
      title: 'Hold Shared Two-Shot Until Status Fractures',
      whenUsed: 'Opening conversational volleys or fragile moments of truce between two mismatched characters.',
      whatAudienceSees: 'Both bodies reacting in real time inside one frame — posture, distance, and simultaneous comedy/discomfort without manufactured cutting.',
      editorialInterpretation:
        'Editorial Interpretation: Holding two characters in a shared Medium Two-Shot lets awkwardness or unexpected camaraderie breathe physically; cutting to an isolated Single right when a nerve is struck ("disposing of your parents’ house") makes the fracture visceral.',
      appliedScenesInMovie: 'Scene 030 Shot 10 -> Shot 11 (Freddie’s first laugh vanishing on house sale); Scene 120 Shot 04 -> Shot 05 (Canadian Club truce breaking into table-palm stand).',
    },
    {
      patternId: 'JUNO-PAT-02',
      title: 'Cut to Listener Reaction Before Speaker’s Line Ends',
      whenUsed: 'When a speaker drops a loaded phrase, euphemism, or class/racial assumption.',
      whatAudienceSees: 'The micro-instant an idea hits the listener’s eyes or collar posture rather than watching lips finish predictable syllables.',
      editorialInterpretation:
        'Editorial Interpretation: Cutting on the loaded noun ("native-born Americans", "my own grandson", "Mr. Flores") prioritizes emotional impact over literal lip-sync completion.',
      appliedScenesInMovie: 'Scene 030 Shot 01 -> 02 & Shot 07 -> 08; Scene 038 Shot 07 -> 08 (cutting past Grober’s shoulder onto George shrinking two collar sizes at "Mr. Flores").',
    },
    {
      patternId: 'JUNO-PAT-03',
      title: 'Carry First-Person Voiceover Continuously Across Tactile Inserts',
      whenUsed: 'Wry, unsentimental first-person narration bridging domestic objects and character habit.',
      whatAudienceSees: 'Concrete lived-in props (unplugged A/C cord, Contac bottles, $15M probate folders) that prove or ironize what the narrator claims.',
      editorialInterpretation:
        'Editorial Interpretation: Keeping a single locked vocal timbre continuous across 2–3 tactile inserts binds dry humor to physical world-building without turning the scene into a talking head.',
      appliedScenesInMovie: 'Scene 001 Cuts 07 -> 08 -> 09 (July sinus VO); Scene 012 airport insurance coins; Scene 030 Shot 03 probate folders.',
    },
    {
      patternId: 'JUNO-PAT-04',
      title: 'Step Closer on Unmasked Vulnerability, Never Cut Away Mid-Confession',
      whenUsed: 'When a guarded teenage protagonist drops ironic armor and speaks plain emotional truth.',
      whatAudienceSees: 'Unbroken facial vulnerability where any cutaway to a listener nodding would dilute the confession.',
      editorialInterpretation:
        'Editorial Interpretation: Earning a 65mm Close-Up Single by saving it for the moment armor drops — and holding that single unbroken through the entire thought — gives quiet dialogue monumental weight.',
      appliedScenesInMovie: 'Scene 074 ocean terrace honesty with Natalie; Scene 096 Palisades hood confession; Scene 120 Shot 08 ("The Me Inside of Me" terrier-in-pajamas monologue).',
    },
    {
      patternId: 'JUNO-PAT-05',
      title: 'Return to Wider Setup on Topic Reset or Threshold Departure',
      whenUsed: 'After a high-intensity close-up exchange resolves or shifts to practical business.',
      whatAudienceSees: 'Changed body language inside the original room geography (e.g., sinking back into Jose’s Captain’s Chair or pausing at a screen door).',
      editorialInterpretation:
        'Editorial Interpretation: Re-using an established wider camera setup after tight singles lets the viewer measure how the emotional weather inside the room has changed.',
      appliedScenesInMovie: 'Scene 030 Setup A/B reuse; Scene 120 Setup B reuse (Shot 02 claiming Captain’s Chair -> Shot 07 sinking back into it without anger).',
    },
  ],
};

export const GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE: JunoEditorialReferenceReport = {
  coverageAvailabilityStatement:
    'Workspace Verification Disclosure: Neither the finished Grave of the Fireflies (1988, dir. Isao Takahata) film/timecoded footage nor its production continuity sheets are present in the project workspace (/public/assets/aistudio/ contains only The Me Inside of Me screenplay PDF and production assets). Per instructions, zero unverified Grave of the Fireflies timecodes, shot durations, or shot-by-shot camera logs are fabricated or reported here.',
  audioAvailabilityStatement:
    'Restrained Acoustic & Ma Pacing Disclosure: Crisis montage scenes (1.5s–3.5s fragments) and contemplative aftermath holds (8.0s–15.0s Ma holds) favor diegetic stillness, room hum, and silence before/after impact over melodramatic scoring or crash spectacle.',
  shotSizeVsCompositionRule:
    'Keeps allowCutIns=false across standard and crisis framing alike: rather than disembodied 65mm/85mm macro cut-ins, memory-carrying domestic props (the single goggled white plush pilot beagle, untouched milk & Van de Kamp’s coffee cake, Irene’s pharmacy bottles, torn charcoal forearm sheet, and Jose’s empty Captain’s Chair) remain anchored inside 24mm–50mm human/room frames.',
  editorialPatterns: [
    {
      patternId: 'FIREFLIES-PAT-01',
      title: 'Memory-Carrying Domestic Objects Anchored Inside Human Room Geography',
      whenUsed: 'Grief, absence, and post-loss domestic rituals where ordinary household objects carry sudden unbearable weight.',
      whatAudienceSees: 'Untouched milk and coffee cake two feet from Jose’s empty Captain’s Chair, Irene’s lined-up amber cold bottles, Esperanza’s unplugged curling iron, or the torn charcoal hands sheet.',
      editorialInterpretation:
        'Editorial Interpretation: Letting ordinary domestic objects sit undisturbed inside a locked medium or wide room frame communicates irreversible absence more devastatingly than weeping close-ups.',
      appliedScenesInMovie: 'Scene 001 Cut 09 (nightstand remedies & family photo); Scene 014 Shot 04 (goggled plush pilot beagle on cabin carpet); Scene 018 (untouched milk & coffee cake beside Captain’s Chair); Scene 019 & Scene 025.',
    },
    {
      patternId: 'FIREFLIES-PAT-02',
      title: 'Restrained Crisis Fragmentation — Hands, Bracing Posture & Crew Alarm Over Spectacle',
      whenUsed: 'Catastrophic physical danger (Flight 245 cabin descent and Valley of Mexico ridge impact) where sensational crash heroics would cheapen family loss.',
      whatAudienceSees: 'Rapid 1.5s–3.5s fragments: blurred fellow passengers, a flight attendant’s 3-stage turn from routine calm to dread, sisters’ dangling shoes, a dropped plush beagle, white-knuckled clasped hands, and Jose’s corded forearm bracing across Irene.',
      editorialInterpretation:
        'Editorial Interpretation: Fragmenting a crisis into brief, tactile human behaviors and cutting to a vast silent exterior ridge before impact honors the dignity of the characters and amplifies dread.',
      appliedScenesInMovie: 'Scene 014 Shots 01–06 (CRISIS_MONTAGE cabin fragments); Scene 015 Shots 01–02 (tiny descending wing lights & silent orange cloud bloom); Scene 097 freeway sensory fragments.',
    },
    {
      patternId: 'FIREFLIES-PAT-03',
      title: 'Extended Contemplative Ma Holds (8.0s–15.0s) in Aftermath Silence',
      whenUsed: 'Immediate aftermath of loss when a character performs mechanical daily routines or sits inside newly emptied rooms.',
      whatAudienceSees: 'Unbroken real-time pouring of milk, setting down an untouched fork, reaching half an inch short of a sister’s plush ear, or resting a palm on an empty sunlit pillow.',
      editorialInterpretation:
        'Editorial Interpretation: Extending shot duration to 8.0s–15.0s in CONTEMPLATIVE_HOLD scenes gives silence physical gravity (Takahata/Ozu Ma), allowing the viewer to inhabit the stillness after shock.',
      appliedScenesInMovie: 'Scenes 018–021 (Flores house night/morning aftermath); Scene 025 (tearing the forearm drawing); Scene 026 (four bronze urns in Mexico City mist).',
    },
    {
      patternId: 'FIREFLIES-PAT-04',
      title: 'Empty Architectural Pillow Shots With Strict Seat-Continuity Discipline',
      whenUsed: 'Transitional thresholds, sunlit hallways, window sightlines, and memorial rooms.',
      whatAudienceSees: 'A calico housecat padding cleanly out of frame across a sunlit oak threshold, shimmering Maple Street heat framed strictly past the occupied desk chair, or Jose’s empty Captain’s Chair.',
      editorialInterpretation:
        'Editorial Interpretation: Architectural pillow shots punctuate emotional transitions without dialogue, while strict POV seat discipline ensures an active speaker never appears to vanish from their chair.',
      appliedScenesInMovie: 'Scene 001 Cut 07 (window sightline past chair) & Cut 10C (hallway cat crossing); Scene 018 S018-B02 (empty kitchen hold after Freddie exits frame).',
    },
  ],
};

export const EDITORIAL_REFERENCE_MODELS: Record<EditorialLens, JunoEditorialReferenceReport> = {
  JUNO: JUNO_EDITORIAL_REFERENCE,
  GRAVE_OF_THE_FIREFLIES: GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE,
};

function inferSpeakerIdForShot(
  shot: ShotDecisionRecord,
  scene: ScreenplaySceneSpec,
): string | null {
  const voiceId = shot.cutSpec.voiceProfileId?.trim();
  if (voiceId && voiceId !== 'ensemble') {
    return voiceId.split('_')[0];
  }
  if (scene.dialogueSpeakerId?.trim()) {
    return scene.dialogueSpeakerId.trim();
  }
  return scene.characterKeys[0] ?? null;
}

export function buildIntercutTimelineEdl(
  plan: SceneCoveragePlan,
  scene: ScreenplaySceneSpec,
): SceneEdlDocument {
  const pad3 = String(scene.sceneNumber).padStart(3, '0');
  const pacingMode = plan.scenePacingMode ?? resolveScenePacingMode(scene);
  const editorialLens = plan.editorialLens ?? resolveSceneEditorialLens(scene);
  const bounds = getPacingDurationBoundsSec(pacingMode);

  let timelineCursor = 0;
  const events: EdlEventSpec[] = [];
  const clipUsageCounts = new Map<string, number>();

  for (let idx = 0; idx < plan.shots.length; idx += 1) {
    const shot = plan.shots[idx];
    const clipId = shot.cutId;
    const clipFile = `production_drive/SC_${pad3}/03_RAW_15S_4K_ROLLS/${clipId}.mov`;
    const isMotif = shot.cutawayTier === 'OPTIONAL_MOTIF';
    const speechMode = shot.cutSpec.speechMode;
    const isLipSync = speechMode === SpeechMode.ONSCREEN_LIP_SYNC;
    const isVo = speechMode === SpeechMode.OFFSCREEN_VOICEOVER;

    const sliceRole: EdlEventSpec['sliceRole'] = isMotif
      ? 'motif_bridge'
      : pacingMode === 'CRISIS_MONTAGE' || pacingMode === 'SPREE_MONTAGE'
        ? 'crisis_fragment'
        : pacingMode === 'CONTEMPLATIVE_HOLD'
          ? 'contemplative_hold'
          : isLipSync || isVo
            ? 'spoken_turn'
            : idx === 0
              ? 'master_establish'
              : 'action_master';

    // Fit cleanly inside a verified 15.0s (360-frame) roll with 6-frame handles
    const inSec = snapToFrame24(0.25);
    const maxSpan = snapToFrame24(14.5);
    const desiredDur = snapToFrame24(Math.max(1.0, Math.min(maxSpan, shot.durationSec || 4.0)));
    const outSec = snapToFrame24(Math.min(14.75, inSec + desiredDur));
    const dur = snapToFrame24(outSec - inSec);
    const tlIn = snapToFrame24(timelineCursor);
    const tlOut = snapToFrame24(tlIn + dur);
    timelineCursor = tlOut;

    clipUsageCounts.set(clipId, (clipUsageCounts.get(clipId) ?? 0) + 1);
    events.push({
      editIndex: events.length,
      beatId: clipId,
      sliceRole,
      reelId: `S${pad3}-INTERCUT`,
      clipIndex: idx,
      globalClipIndex: idx,
      clipId,
      clipFile,
      inSec,
      outSec,
      durationSec: dur,
      handleHeadFrames: 6,
      handleTailFrames: Math.max(6, Math.round((15.0 - outSec) * 24)),
      timelineInSec: tlIn,
      timelineOutSec: tlOut,
      speakerId: speechMode === SpeechMode.NONE ? null : inferSpeakerIdForShot(shot, scene),
      speechMode,
      spokenLine: shot.cutSpec.spokenLine ?? null,
      motionTighten: isLipSync ? 1.0 : 1.08,
      celCadence: isLipSync ? CelCadence.ONES_24FPS : shot.cutSpec.recommendedCelCadence,
      cutawayTier: shot.cutawayTier ?? 'CORE',
      saySeeTrigger: shot.saySeeTrigger ?? null,
      bridgePurpose: shot.bridgePurpose ?? null,
      referenceHighlightRef: shot.referenceHighlightRef ?? null,
      threeStageArc: shot.cutSpec.timedBeats.map((tb) => `${tb.window}: ${tb.instruction}`).join(' -> '),
    });
  }

  return {
    version: '1.4.0',
    pipeline: 'Film Production Pipeline for Google AI Studio',
    planMode: 'INTERCUT_TIMELINE',
    scenePacingMode: pacingMode,
    editorialLens,
    targetSliceDurationRangeSec: bounds,
    sceneNumber: scene.sceneNumber,
    slugline: scene.slugline,
    title: scene.title,
    fps: 24,
    resolution: '3840x2160',
    totalDurationSec: snapToFrame24(timelineCursor),
    multiSliceClipIds: Array.from(clipUsageCounts.entries())
      .filter(([, cnt]) => cnt >= 2)
      .map(([cid]) => cid),
    reels: [
      {
        reelId: `S${pad3}-INTERCUT`,
        reelType: 'WIDE_MASTER',
        speakerId: null,
        displayLabel: `Intercut Timeline (${scene.title})`,
        cameraSetupId: `SETUP-S${pad3}-INTERCUT`,
        shotScale: plan.shots[0]?.shotSize ?? ShotScale.WIDE,
        composition: String(plan.shots[0]?.composition ?? 'establishing_wide'),
        clips: plan.shots.map((shot, idx) => ({
          clipIndex: idx,
          globalClipIndex: idx,
          clipId: shot.cutId,
          clipRole: 'master_anchor',
          clipFile: `production_drive/SC_${pad3}/03_RAW_15S_4K_ROLLS/${shot.cutId}.mov`,
          durationSec: 15.0,
          speechMode: shot.cutSpec.speechMode,
          imageReferences: [shot.cutSpec.singleKeyframeRef],
          threeStageArc: shot.cutSpec.timedBeats.map((tb) => tb.instruction).join(' -> '),
        })),
      },
    ],
    events,
  };
}

export function buildCanonicalSceneEdl(
  sceneQuery: number | string,
  options?: {
    planMode?: PlanMode;
    customScriptBeats?: ScriptBeatSpec[];
    allowCutIns?: boolean;
  },
): SceneEdlDocument {
  const scene =
    typeof sceneQuery === 'number'
      ? MOVIE_SCENES_135.find((s) => s.sceneNumber === sceneQuery)
      : MOVIE_SCENES_135.find((s) => s.sceneNumber === Number(sceneQuery));
  const resolvedScene =
    scene ??
    MOVIE_SCENES_135.find((s) =>
      `${String(s.sceneNumber).padStart(3, '0')} ${s.slugline} ${s.title}`
        .toLowerCase()
        .includes(String(sceneQuery).toLowerCase()),
    );
  if (!resolvedScene) {
    throw new Error(`Scene '${sceneQuery}' not found in movie_bible_135.json.`);
  }
  const effectiveMode =
    options?.planMode ?? resolveDefaultPlanMode(resolvedScene, options?.customScriptBeats);
  if (effectiveMode === 'COVERAGE_REELS') {
    return buildSceneCoverageReelsAndEdl(resolvedScene, {
      customScriptBeats: options?.customScriptBeats,
    }).edl;
  }
  const plan = buildSceneCoveragePlan(
    resolvedScene.sceneNumber,
    0,
    undefined,
    options?.allowCutIns ?? false,
    {
      planMode: 'INTERCUT_TIMELINE',
      customScriptBeats: options?.customScriptBeats,
    },
  );
  return buildIntercutTimelineEdl(plan, resolvedScene);
}

// ============================================================================
// v2.0.0 UNCAPPED 135-SCENE THEATRICAL BEAT DECOMPOSER (1,800–2,200 TOTAL CUTS)
// ============================================================================

export type TheatricalCutRole =
  | 'ESTABLISHING_MASTER'
  | 'SPATIAL_AXIS_RESET'
  | 'CHARACTER_ACTION'
  | 'SPOKEN_SINGLE'
  | 'LISTENER_REACTION'
  | 'TACTILE_PROP_INSERT'
  | 'POV_SIGHTLINE'
  | 'MOTIF_CUTAWAY'
  | 'CRISIS_FRAGMENT'
  | 'MA_CODA_HOLD';

export interface TheatricalCutDescriptor {
  sceneNumber: number;
  shotNumber: number; // 1..NN within scene
  cutId: string; // e.g. SC001_SHOT01
  legacyCutCode: string; // e.g. 00, 10C, B04
  title: string;
  role: TheatricalCutRole;
  trackRole: 'V1_PRIMARY' | 'V2_CUTAWAY';
  shotSize: ShotScale;
  lensMm: string;
  composition: CompositionType;
  editorialLens: EditorialLens;
  scenePacingMode: ScenePacingMode;
  editorialDurationSec: number; // whole-second ceiling Premiere select duration [2..13]
  totalDurationSec?: number | null; // optional direct total prompt duration [4..15] (= cutSec + 2)
  primarySpeakerId: string | null; // character shown or speaking (max 1 on screen for Flow single-sheet purity)
  includeCharacterInFrame: boolean;
  isChairFreePov: boolean;
  isDrawingOrHandInsert: boolean;
  roomRefOverride: string | null;
  propRefHint: string | null;
  settleBeat0to2s: string;
  coreActionBeat2to13s: string;
  landingHold13to15s: string;
  spokenLine: string | null;
  speechMode: SpeechMode;
  screenplayBeatRef: string;
  triggerId: FilmLanguageTriggerId;
  shotPurpose: string;
  closedMouthOnVoiceover: boolean;
  voiceoverEditorialLine: string | null;
  voiceoverSpeakerId: string | null;
  painterlyNonGibberishPrintLock: boolean;
  eyelineLock: 'looking screen-left' | 'looking screen-right' | null;
  characterHandleOverride: `@${string}` | null;
  transitionLockNote: string | null;
  isDirectorOverride?: boolean;
  customFlowPromptText?: string | null;
  dialogueTone?: string | null;
  deliveryType?: DialogueDeliveryType;
  dialogueParenthetical?: string | null;
  dialogueLines?: ShotDialogueLine[];
  bubbles?: PromptBubble[];
}

/**
 * Decomposes any screenplay scene (`1..135` or custom `ProjectPack` `1..N`) or imported `.fountain` beat draft
 * through the 12-Trigger Theatrical Film-Language State Machine (`1,800–2,200` total cuts across all 135 scenes).
 */
export function decomposeSceneToTheatricalCuts(
  sceneInput: number | ScreenplaySceneSpec,
  customFountainBeats?: ScriptBeatSpec[],
  triggerOptions?: import('./filmLanguageTriggers').DecomposeSceneTriggerOptions,
): TheatricalCutDescriptor[] {
  const scene =
    typeof sceneInput === 'number'
      ? MOVIE_SCENES_135.find((s) => s.sceneNumber === sceneInput)
      : sceneInput;
  if (!scene) {
    throw new Error(`Scene '${String(sceneInput)}' not found in movie_bible_135.json (1..135).`);
  }
  return decomposeSceneWith12Triggers(scene, customFountainBeats, triggerOptions).map((cut) => ({
    ...cut,
    editorialDurationSec: toWholeCutSeconds(cut.editorialDurationSec, 2, 13),
  }));
}

export function decomposeAll135ScenesToTheatricalCuts(
  customBeatsByScene: Record<number, ScriptBeatSpec[]> = {},
): Record<number, TheatricalCutDescriptor[]> {
  const out: Record<number, TheatricalCutDescriptor[]> = {};
  for (const scene of MOVIE_SCENES_135) {
    out[scene.sceneNumber] = decomposeSceneToTheatricalCuts(
      scene,
      customBeatsByScene[scene.sceneNumber],
    );
  }
  return out;
}

