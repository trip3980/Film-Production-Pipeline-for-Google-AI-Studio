// SPDX-License-Identifier: Apache-2.0
import {
  CHARACTER_REFERENCE_BIBLE,
  type CharacterReferenceSpec,
  type CutawayTier,
  type EditorialLens,
  MASTER_LOCATION_BIBLE,
  type ScenePacingMode,
  type ScreenplaySceneSpec,
  type ScriptBeatSpec,
  getShortCastLabel,
} from './movieBibleData';
import {
  ALLOWED_X264_PRESETS,
  CelCadence,
  type CutAnimationSpec,
  PropTrajectoryMode,
  ShotScale,
  SpeechMode,
  VOICE_PROFILES,
  normalizeSafeCliPath,
  posixShellQuote,
  snapToFrame24,
} from './pipelineRules';

export type PlanMode = 'COVERAGE_REELS' | 'INTERCUT_TIMELINE';

export interface PackedBeatWindow {
  beatId: string;
  inSec: number;
  outSec: number;
  durationSec: number;
  spokenLine: string;
  speechMode: SpeechMode;
}

export interface CoverageReelClipSpec {
  reelId: string;
  clipIndex: number;
  globalClipIndex: number;
  clipId: string;
  clipRole: 'master_anchor' | 'dialogue_chunk' | 'listening_reaction' | 'motif_bridge';
  clipFile: string;
  durationSec: number;
  speakerId: string | null;
  speechMode: SpeechMode;
  imageReferences: [string];
  threeStageArc: string;
  packedBeats: PackedBeatWindow[];
  cutSpec: CutAnimationSpec;
}

export interface CoverageReelSpec {
  reelId: string;
  reelType: 'WIDE_MASTER' | 'CHARACTER_COVERAGE';
  speakerId: string | null;
  displayLabel: string;
  characterKey: string | null;
  characterLookRef: string | null;
  cameraSetupId: string;
  shotScale: ShotScale;
  composition: string;
  framingLens: string;
  speakingClipCount: number;
  reactionClipCount: number;
  clips: CoverageReelClipSpec[];
}

export interface EdlEventSpec {
  editIndex: number;
  beatId: string;
  sliceRole:
    | 'master_establish'
    | 'action_master'
    | 'spoken_turn'
    | 'listener_reaction'
    | 'motif_bridge'
    | 'crisis_fragment'
    | 'contemplative_hold';
  reelId: string;
  clipIndex: number;
  globalClipIndex: number;
  clipId: string;
  clipFile: string;
  inSec: number;
  outSec: number;
  durationSec: number;
  handleHeadFrames: number;
  handleTailFrames: number;
  timelineInSec: number;
  timelineOutSec: number;
  speakerId: string | null;
  speechMode: SpeechMode;
  spokenLine: string | null;
  motionTighten: number;
  celCadence: CelCadence;
  cutawayTier: CutawayTier;
  saySeeTrigger: string | null;
  bridgePurpose: string | null;
  referenceHighlightRef: string | null;
  threeStageArc: string;
}

export interface SceneEdlDocument {
  version: string;
  pipeline: string;
  planMode: PlanMode;
  scenePacingMode: ScenePacingMode;
  editorialLens: EditorialLens;
  targetSliceDurationRangeSec: [number, number];
  sceneNumber: number;
  slugline: string;
  title: string;
  fps: 24;
  resolution: '3840x2160';
  totalDurationSec: number;
  multiSliceClipIds: string[];
  reels: Array<{
    reelId: string;
    reelType: 'WIDE_MASTER' | 'CHARACTER_COVERAGE';
    speakerId: string | null;
    displayLabel: string;
    cameraSetupId: string;
    shotScale: ShotScale;
    composition: string;
    clips: Array<{
      clipIndex: number;
      globalClipIndex: number;
      clipId: string;
      clipRole: CoverageReelClipSpec['clipRole'];
      clipFile: string;
      durationSec: number;
      speechMode: SpeechMode;
      imageReferences: [string];
      threeStageArc: string;
    }>;
  }>;
  events: EdlEventSpec[];
}

export interface SceneCoverageReelsPlan {
  sceneNumber: number;
  planMode: 'COVERAGE_REELS';
  scenePacingMode: ScenePacingMode;
  editorialLens: EditorialLens;
  distinctSpeakerIds: string[];
  scriptBeatsUsed: ScriptBeatSpec[];
  wideMasterReel: CoverageReelSpec;
  characterReels: CoverageReelSpec[];
  allReelClips: CoverageReelClipSpec[];
  edl: SceneEdlDocument;
}

const SIMPLE_DAMPING_SWAP: [RegExp, string][] = [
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

function sanitizeReelProse(raw: string): string {
  let out = raw
    .replace(/\b(?<!no\s)(?:pan(?:s|ning|ned)?\s+(?:left|right|across|toward|to)|whip[- ]pan)\b/gi, 'locked framing')
    .replace(/\b(?<!no\s)(?:tilt(?:s|ing|ed)?\s+(?:up|down))\b/gi, 'locked horizon')
    .replace(/\b(?<!no\s)(?:zoom(?:s|ing|ed)?|push[- ]in|pull[- ]back|dolly)\b/gi, 'fixed lens')
    .replace(/\b(?:dissolves?\s+(?:to|into)|cross[- ]?fades?|fade\s+(?:in|out|to\s+black)|wipe\s+to)\b/gi, 'straight cut')
    .replace(/\b(?:writes?\s+the\s+words?|writing\s+text|POWER\s+TO\s+THE\s+PEOPLE)\b/gi, 'tonal charcoal shading')
    .replace(/\bsnoopy\b/gi, 'white plush beagle');
  for (const [pat, rep] of SIMPLE_DAMPING_SWAP) {
    out = out.replace(pat, rep);
  }
  return out.trim().replace(/\s+/g, ' ');
}

function countWords(text: string | null): number {
  if (!text) return 0;
  const clean = text.replace(/\([^)]*\)/g, ' ').trim();
  if (!clean) return 0;
  return clean.split(/\s+/).filter(Boolean).length;
}

export function getDistinctBeatSpeakers(beats?: ScriptBeatSpec[]): string[] {
  if (!beats || beats.length === 0) return [];
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const b of beats) {
    const spk = b.speakerId?.trim();
    if (spk && b.line?.trim() && b.speechMode !== SpeechMode.NONE && !seen.has(spk)) {
      seen.add(spk);
      ordered.push(spk);
    }
  }
  return ordered;
}

export function resolveDefaultPlanMode(
  scene: Pick<ScreenplaySceneSpec, 'scriptBeats'>,
  customBeats?: ScriptBeatSpec[],
): PlanMode {
  const beats = customBeats && customBeats.length > 0 ? customBeats : scene.scriptBeats;
  return getDistinctBeatSpeakers(beats).length >= 2 ? 'COVERAGE_REELS' : 'INTERCUT_TIMELINE';
}

export function resolveScenePacingMode(
  scene: Pick<ScreenplaySceneSpec, 'scenePacingMode'>,
): ScenePacingMode {
  return scene.scenePacingMode ?? 'STANDARD_DIALOGUE';
}

const GRAVE_OF_THE_FIREFLIES_SCENE_NUMBERS = new Set<number>([
  7, 8, 9, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 31, 32,
  97, 98, 99, 111, 120, 133, 134, 135,
]);

const GRAVE_LENS_KEYWORD_REGEX =
  /\b(?:urns?|cemetery|pante[oó]n|funeral|mourning|crashed|no\s+survivors|untouched|captain'?s\s+chair|empty\s+pillow|crocheted\s+bedspread|charcoal\s+sheet\s+straight\s+down|flight\s+245|orange\s+flame)\b/i;

export function resolveSceneEditorialLens(
  scene: Pick<
    ScreenplaySceneSpec,
    | 'sceneNumber'
    | 'scenePacingMode'
    | 'title'
    | 'slugline'
    | 'establishingBeat'
    | 'stagingActionBeat'
    | 'insertPropDetail'
  >,
): EditorialLens {
  const pacing = resolveScenePacingMode(scene);
  if (pacing === 'CRISIS_MONTAGE' || pacing === 'CONTEMPLATIVE_HOLD') {
    return 'GRAVE_OF_THE_FIREFLIES';
  }
  if (GRAVE_OF_THE_FIREFLIES_SCENE_NUMBERS.has(scene.sceneNumber)) {
    return 'GRAVE_OF_THE_FIREFLIES';
  }
  const combined = `${scene.title} ${scene.slugline} ${scene.establishingBeat} ${scene.stagingActionBeat} ${scene.insertPropDetail}`;
  if (GRAVE_LENS_KEYWORD_REGEX.test(combined)) {
    return 'GRAVE_OF_THE_FIREFLIES';
  }
  return 'JUNO';
}

export function getPacingDurationBoundsSec(
  pacingMode: ScenePacingMode,
): [number, number] {
  if (pacingMode === 'CRISIS_MONTAGE' || pacingMode === 'SPREE_MONTAGE') {
    return [1.5, 3.5];
  }
  if (pacingMode === 'CONTEMPLATIVE_HOLD') {
    return [8.0, 14.5];
  }
  return [2.5, 6.5];
}

export function synthesizeFallbackScriptBeats(scene: ScreenplaySceneSpec): ScriptBeatSpec[] {
  const prefix = `S${String(scene.sceneNumber).padStart(3, '0')}`;
  const beats: ScriptBeatSpec[] = [
    {
      beatId: `${prefix}-B01`,
      speakerId: null,
      speechMode: SpeechMode.NONE,
      line: null,
      action: scene.establishingBeat,
    },
  ];
  if (scene.dialogueLine && scene.dialogueMode !== SpeechMode.NONE) {
    beats.push({
      beatId: `${prefix}-B02`,
      speakerId: scene.dialogueSpeakerId || 'freddie',
      speechMode: scene.dialogueMode,
      line: scene.dialogueLine,
      action: scene.stagingActionBeat,
    });
  } else {
    beats.push({
      beatId: `${prefix}-B02`,
      speakerId: null,
      speechMode: SpeechMode.NONE,
      line: null,
      action: `${scene.stagingActionBeat} ${scene.insertPropDetail}`,
    });
  }
  if (scene.closingCoda) {
    beats.push({
      beatId: `${prefix}-B03`,
      speakerId: null,
      speechMode: SpeechMode.NONE,
      line: null,
      action: scene.closingCoda,
    });
  }
  return beats;
}

function resolveCharacterSpecForSpeaker(
  speakerId: string,
  sceneCharacterKeys: string[],
): CharacterReferenceSpec | null {
  for (const key of sceneCharacterKeys) {
    const spec = CHARACTER_REFERENCE_BIBLE[key];
    if (spec && (spec.voiceProfileId === speakerId || spec.key === speakerId || spec.key.startsWith(`${speakerId}_`))) {
      return spec;
    }
  }
  if (CHARACTER_REFERENCE_BIBLE[speakerId]) {
    return CHARACTER_REFERENCE_BIBLE[speakerId];
  }
  for (const spec of Object.values(CHARACTER_REFERENCE_BIBLE)) {
    if (spec.voiceProfileId === speakerId) {
      return spec;
    }
  }
  return null;
}

function splitLongLineIntoSubSegments(line: string, maxWordsPerChunk = 30): string[] {
  const words = countWords(line);
  if (words <= maxWordsPerChunk) {
    return [line.trim()];
  }
  const sentences =
    line
      .match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? [line.trim()];

  const chunks: string[] = [];
  let acc: string[] = [];
  let accWords = 0;

  for (const sent of sentences) {
    const sw = countWords(sent);
    if (sw > maxWordsPerChunk) {
      if (acc.length > 0) {
        chunks.push(acc.join(' '));
        acc = [];
        accWords = 0;
      }
      const rawTokens = sent.split(/\s+/).filter(Boolean);
      for (let i = 0; i < rawTokens.length; i += maxWordsPerChunk) {
        chunks.push(rawTokens.slice(i, i + maxWordsPerChunk).join(' '));
      }
      continue;
    }
    if (accWords + sw > maxWordsPerChunk && acc.length > 0) {
      chunks.push(acc.join(' '));
      acc = [sent];
      accWords = sw;
    } else {
      acc.push(sent);
      accWords += sw;
    }
  }
  if (acc.length > 0) {
    chunks.push(acc.join(' '));
  }
  return chunks.length > 0 ? chunks : [line.trim()];
}

export function buildSceneCoverageReelsAndEdl(
  scene: ScreenplaySceneSpec,
  options: {
    customScriptBeats?: ScriptBeatSpec[];
    defaultMotionTighten?: number;
    defaultCelCadence?: CelCadence;
    pacingModeOverride?: ScenePacingMode;
  } = {},
): SceneCoverageReelsPlan {
  const pad3 = String(scene.sceneNumber).padStart(3, '0');
  const prefix = `S${pad3}`;
  const scenePacingMode = options.pacingModeOverride ?? resolveScenePacingMode(scene);
  const editorialLens = resolveSceneEditorialLens({
    ...scene,
    scenePacingMode,
  });
  const targetSliceDurationRangeSec = getPacingDurationBoundsSec(scenePacingMode);

  const loc = MASTER_LOCATION_BIBLE[scene.locationKey];
  const locName = loc?.name ?? scene.slugline;
  const isInterior = loc ? loc.isInterior : !scene.slugline.toUpperCase().startsWith('EXT.');
  const canonicalRoomRef = loc?.canonicalRoomRef ?? scene.locationKey;
  const canonicalProps = loc ? [...loc.canonicalProps] : [];
  const fgClean = sanitizeReelProse(loc?.foregroundAnchor ?? 'Practical foreground architectural frame edge');
  const bgClean = sanitizeReelProse(loc?.backgroundAnchor ?? 'Period 1981 practical background architecture');
  const archClean = sanitizeReelProse(loc?.architectureAndLighting ?? 'Naturalistic 1981 period cel lighting');
  const envClean = sanitizeReelProse(loc?.environmentalClock ?? 'Practical shadows and ambient room tone hold steady');

  const effectiveBeats =
    options.customScriptBeats && options.customScriptBeats.length > 0
      ? options.customScriptBeats
      : scene.scriptBeats && scene.scriptBeats.length > 0
        ? scene.scriptBeats
        : synthesizeFallbackScriptBeats(scene);

  const distinctSpeakers = getDistinctBeatSpeakers(effectiveBeats);
  const sceneLookRefs = scene.characterKeys
    .map((k) => CHARACTER_REFERENCE_BIBLE[k]?.lookRefId)
    .filter((id): id is string => Boolean(id));

  const defaultTighten = options.defaultMotionTighten ?? 1.08;
  const defaultCadence = options.defaultCelCadence ?? CelCadence.TWOS_12IN24;

  let nextGlobalClipIndex = 0;

  // 1. Wide Master Reel (locked 15s 3-stage room/action plates, strictly 1 imageReference per clip)
  const masterReelId = `${prefix}-REEL-MASTER`;
  const masterComp =
    scene.characterKeys.length >= 3
      ? 'group_tableau'
      : scene.characterKeys.length === 2
        ? 'two_shot'
        : 'shared_depth_frame';
  const estSafe = sanitizeReelProse(scene.establishingBeat);
  const stgSafe = sanitizeReelProse(scene.stagingActionBeat);

  const buildMasterPlateClip = (params: {
    localClipIdx: number;
    plateScale: ShotScale;
    plateLens: string;
    actionSummary: string;
    threeStageArc: string;
    clipRole?: CoverageReelClipSpec['clipRole'];
    cutawayTier?: CutawayTier;
    saySeeTrigger?: string | null;
    bridgePurpose?: string | null;
    referenceHighlightRef?: string | null;
    includeCastRefs?: boolean;
  }): CoverageReelClipSpec => {
    const clipId = `${prefix}-MASTER-C${String(params.localClipIdx).padStart(2, '0')}`;
    const clipFile = `production_drive/SC_${pad3}/03_RAW_15S_4K_ROLLS/${clipId}.mov`;
    const keyframe = `production_drive/SC_${pad3}/02_KEYFRAMES/${clipId}.png`;
    const cleanAct = sanitizeReelProse(params.actionSummary);
    const cleanArc = sanitizeReelProse(params.threeStageArc);
    const lookRefsForPlate =
      params.includeCastRefs === false ? [] : [...sceneLookRefs];
    const propRefsForPlate = params.referenceHighlightRef
      ? Array.from(new Set([params.referenceHighlightRef, ...canonicalProps])).slice(0, 2)
      : canonicalProps.slice(0, 2);

    const stageParts = cleanArc.split(/\s*->\s*/);
    const stage1Text = stageParts[0]
      ? sanitizeReelProse(stageParts[0].replace(/^Stage\s*1\s*\[[^\]]+\]\s*/i, ''))
      : `Room geography and initial posture settle inside ${locName}.`;
    const stage2Text = stageParts[1]
      ? sanitizeReelProse(stageParts[1].replace(/^Stage\s*2\s*\[[^\]]+\]\s*/i, ''))
      : cleanAct;
    const stage3Text = stageParts[2]
      ? sanitizeReelProse(stageParts[2].replace(/^Stage\s*3\s*\[[^\]]+\]\s*/i, ''))
      : 'Completed physical settle and 12-frame breathing handle for match-on-action trims.';

    const cutSpec: CutAnimationSpec = {
      cutId: clipId,
      title: `Scene ${pad3} · Master Roll ${params.localClipIdx + 1} (${locName})`,
      singleKeyframeRef: keyframe,
      actionPrompt: `Locked ${params.plateLens} ${params.plateScale.replace(/_/g, '-')} (${masterComp.replace(/_/g, '-')}) 15s continuous 3-stage camera roll inside ${locName} (${scene.era}). ${cleanAct} Continuous 3-stage arc: ${cleanArc}.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: scene.dialogueSpeakerId || 'freddie',
      framingLens: `${params.plateLens} (Master 3-Stage Roll)`,
      shotScale: params.plateScale,
      isInterior,
      canonicalRoomRef,
      canonicalPropRefs: propRefsForPlate,
      characterLookRefs: lookRefsForPlate,
      propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
      frame0PlateRule:
        lookRefsForPlate.length === 0
          ? `Frame 0 locks 16:9 spatial architecture in ${locName}, framing past the desk chairs so no empty chair contradiction is visible.`
          : `Frame 0 locks full 16:9 spatial geography and character blocking in ${locName} with 6-12 frame edit handles.`,
      exitOrEntryVector: '',
      depthStaging: {
        foreground: fgClean,
        midground: cleanAct,
        background: bgClean,
        lightingAndDof: `${archClean}; locked ${params.plateLens} depth separation`,
        environmentalClock: envClean,
      },
      timedBeats: [
        {
          window: '0.00s-4.50s',
          phase: 'anticipation',
          instruction: stage1Text,
        },
        {
          window: '4.50s-10.50s',
          phase: 'real_time_action',
          instruction: stage2Text,
        },
        {
          window: '10.50s-15.00s',
          phase: 'ma_hold',
          instruction: stage3Text,
        },
      ],
      microActingNote:
        'Continuous 3-stage 15s camera roll designed for multiple non-overlapping inSec->outSec match-on-action slices with 6-12 frame handles.',
      recommendedCelCadence: CelCadence.TWOS_12IN24,
      cutawayTier: params.cutawayTier ?? 'CORE',
      saySeeTrigger: params.saySeeTrigger ?? null,
      bridgePurpose: params.bridgePurpose ?? null,
      referenceHighlightRef: params.referenceHighlightRef ?? null,
      editorialLens,
    };

    return {
      reelId: masterReelId,
      clipIndex: params.localClipIdx,
      globalClipIndex: nextGlobalClipIndex++,
      clipId,
      clipRole: params.clipRole ?? 'master_anchor',
      clipFile,
      durationSec: 15.0,
      speakerId: null,
      speechMode: SpeechMode.NONE,
      imageReferences: [keyframe],
      threeStageArc: cleanArc,
      packedBeats: [],
      cutSpec,
    };
  };

  const masterClips: CoverageReelClipSpec[] = [];
  const isRapidMontage =
    scenePacingMode === 'CRISIS_MONTAGE' || scenePacingMode === 'SPREE_MONTAGE';
  const defaultMasterArc =
    scenePacingMode === 'CRISIS_MONTAGE'
      ? `Stage 1 [0.00s-4.50s] routine environment calm in ${locName} -> Stage 2 [4.50s-10.50s] sudden physical jolt and alarm (${stgSafe}) -> Stage 3 [10.50s-15.00s] braced stillness and dread with 12-frame handle`
      : scenePacingMode === 'SPREE_MONTAGE'
        ? `Stage 1 [0.00s-4.50s] upbeat kinetic entry in ${locName} -> Stage 2 [4.50s-10.50s] brisk joyful shopping/spree momentum (${stgSafe}) -> Stage 3 [10.50s-15.00s] clean triumphant button hold with 12-frame handle`
        : scenePacingMode === 'CONTEMPLATIVE_HOLD'
          ? `Stage 1 [0.00s-4.50s] quiet arrival in ${locName} -> Stage 2 [4.50s-10.50s] tactile domestic gesture (${stgSafe}) -> Stage 3 [10.50s-15.00s] unbroken Grave of the Fireflies Ma stillness hold`
          : `Stage 1 [0.00s-4.50s] spatial geography settles in ${locName} -> Stage 2 [4.50s-10.50s] active posture shift (${estSafe}) -> Stage 3 [10.50s-15.00s] composed observational hold with match-on-action tail`;

  masterClips.push(
    buildMasterPlateClip({
      localClipIdx: 0,
      plateScale: ShotScale.WIDE,
      plateLens: '24mm',
      actionSummary: estSafe,
      threeStageArc: effectiveBeats[0]?.threeStageArc ?? defaultMasterArc,
    }),
  );

  // For CRISIS_MONTAGE, SPREE_MONTAGE, or CONTEMPLATIVE_HOLD with multiple action beats, add stepped non-cut-in 15s plates
  // so editors can intercut rapid 1.5s-3.5s fragments or 8.0s-14.5s Ma holds across stepped angles AND scrub multiple slices per plate
  const nonSpokenBeats = effectiveBeats.filter(
    (b) => !b.speakerId || !b.line?.trim() || b.speechMode === SpeechMode.NONE,
  );
  if (isRapidMontage && nonSpokenBeats.length >= 2) {
    const steppedCrisisScales: Array<{ scale: ShotScale; lens: string }> = [
      { scale: ShotScale.MEDIUM, lens: '35mm' },
      { scale: ShotScale.MEDIUM_CLOSE, lens: '50mm' },
    ];
    const plateCount = Math.min(2, Math.ceil(nonSpokenBeats.length / 2));
    for (let p = 0; p < plateCount; p += 1) {
      const beatForPlate = nonSpokenBeats[Math.min(nonSpokenBeats.length - 1, p * 2 + 1)];
      const stepCfg = steppedCrisisScales[p % steppedCrisisScales.length];
      masterClips.push(
        buildMasterPlateClip({
          localClipIdx: masterClips.length,
          plateScale: stepCfg.scale,
          plateLens: stepCfg.lens,
          actionSummary: beatForPlate.action,
          threeStageArc:
            beatForPlate.threeStageArc ??
            (scenePacingMode === 'SPREE_MONTAGE'
              ? `Stage 1 [0.00s-4.50s] kinetic anticipation beat -> Stage 2 [4.50s-10.50s] ${sanitizeReelProse(beatForPlate.action)} -> Stage 3 [10.50s-15.00s] upbeat rhythmic settle`
              : `Stage 1 [0.00s-4.50s] routine calm before impact -> Stage 2 [4.50s-10.50s] ${sanitizeReelProse(beatForPlate.action)} -> Stage 3 [10.50s-15.00s] braced aftermath stillness`),
          referenceHighlightRef: beatForPlate.referenceHighlightRef ?? null,
        }),
      );
    }
  } else if (scenePacingMode === 'CONTEMPLATIVE_HOLD' && nonSpokenBeats.length >= 1) {
    for (let p = 0; p < nonSpokenBeats.length; p += 1) {
      if (p === 0 && effectiveBeats[0] === nonSpokenBeats[0]) {
        continue; // already covered by masterClips[0]
      }
      const beatForPlate = nonSpokenBeats[p];
      masterClips.push(
        buildMasterPlateClip({
          localClipIdx: masterClips.length,
          plateScale: ShotScale.MEDIUM,
          plateLens: '35mm',
          actionSummary: beatForPlate.action,
          threeStageArc:
            beatForPlate.threeStageArc ??
            `Stage 1 [0.00s-4.50s] stillness across memory-carrying room objects -> Stage 2 [4.50s-10.50s] ${sanitizeReelProse(beatForPlate.action)} -> Stage 3 [10.50s-15.00s] extended Ma aftermath hold`,
          clipRole:
            beatForPlate.cutawayTier === 'OPTIONAL_MOTIF' ? 'motif_bridge' : 'master_anchor',
          cutawayTier: beatForPlate.cutawayTier ?? 'CORE',
          saySeeTrigger: beatForPlate.saySeeTrigger ?? null,
          bridgePurpose:
            beatForPlate.bridgePurpose ??
            (beatForPlate.cutawayTier === 'OPTIONAL_MOTIF'
              ? 'Grave of the Fireflies Ma domestic memory-object hold.'
              : null),
          referenceHighlightRef: beatForPlate.referenceHighlightRef ?? null,
        }),
      );
    }
  }

  const wideMasterReel: CoverageReelSpec = {
    reelId: masterReelId,
    reelType: 'WIDE_MASTER',
    speakerId: null,
    displayLabel: `Wide Master (${locName})`,
    characterKey: null,
    characterLookRef: null,
    cameraSetupId: `SETUP-${prefix}-MASTER-WIDE`,
    shotScale: ShotScale.WIDE,
    composition: masterComp,
    framingLens: '24mm',
    speakingClipCount: 0,
    reactionClipCount: 0,
    clips: masterClips,
  };

  // 2. Character Coverage Reels (one locked-camera 15s-chunked 3-stage reel per speaking character + 1-2 reaction clips)
  const speakerSliceLookup = new Map<
    string,
    Array<{
      reelId: string;
      clipIndex: number;
      globalClipIndex: number;
      clipId: string;
      clipFile: string;
      inSec: number;
      outSec: number;
      durationSec: number;
      speechMode: SpeechMode;
      spokenLine: string;
      cutawayTier: CutawayTier;
      saySeeTrigger: string | null;
      bridgePurpose: string | null;
      referenceHighlightRef: string | null;
      threeStageArc: string;
    }>
  >();

  const characterReels: CoverageReelSpec[] = [];
  const nonCutInCharacterScales: ShotScale[] = [
    ShotScale.MEDIUM_CLOSE,
    ShotScale.MEDIUM,
    ShotScale.MEDIUM_WIDE,
  ];

  const minSpokenBeatDur =
    scenePacingMode === 'CONTEMPLATIVE_HOLD'
      ? 8.5
      : isRapidMontage
        ? 1.75
        : 2.5;
  const maxSpokenRollDur =
    scenePacingMode === 'CONTEMPLATIVE_HOLD'
      ? 12.5
      : isRapidMontage
        ? 3.25
        : 13.5;

  for (let sIdx = 0; sIdx < distinctSpeakers.length; sIdx += 1) {
    const speakerId = distinctSpeakers[sIdx];
    const charSpec = resolveCharacterSpecForSpeaker(speakerId, scene.characterKeys);
    const shortLabel = charSpec
      ? getShortCastLabel(charSpec)
      : speakerId.charAt(0).toUpperCase() + speakerId.slice(1);
    const lookRef = charSpec?.lookRefId ?? null;
    const voiceId = VOICE_PROFILES[speakerId]
      ? speakerId
      : charSpec?.voiceProfileId && VOICE_PROFILES[charSpec.voiceProfileId]
        ? charSpec.voiceProfileId
        : 'freddie';

    // Clamp strictly to non-cut-in scales (50mm MCU / 35mm Medium / 28mm Medium-Wide)
    const reelScale = nonCutInCharacterScales[sIdx % nonCutInCharacterScales.length];
    const reelLens =
      reelScale === ShotScale.MEDIUM_CLOSE
        ? '50mm'
        : reelScale === ShotScale.MEDIUM
          ? '35mm'
          : '28mm';
    const reelComp =
      distinctSpeakers.length >= 2 && sIdx % 2 === 1 ? 'over_the_shoulder' : 'single';
    const reelId = `${prefix}-REEL-${speakerId.toUpperCase()}`;
    const setupId = `SETUP-${prefix}-${speakerId.toUpperCase()}-${reelScale.toUpperCase()}`;

    const speakerBeats = effectiveBeats.filter(
      (b) => b.speakerId === speakerId && Boolean(b.line?.trim()) && b.speechMode !== SpeechMode.NONE,
    );

    interface PendingChunk {
      speechMode: SpeechMode;
      cursorSec: number;
      items: Array<{
        beatId: string;
        inSec: number;
        outSec: number;
        durationSec: number;
        spokenLine: string;
        action: string;
        cutawayTier: CutawayTier;
        saySeeTrigger: string | null;
        bridgePurpose: string | null;
        referenceHighlightRef: string | null;
        threeStageArc: string | null;
      }>;
    }

    const chunks: PendingChunk[] = [];
    const headPad = snapToFrame24(12 / 24); // 0.50s (12-frame head handle)
    const gapPad = snapToFrame24(6 / 24); // 0.25s (6-frame inter-beat handle)
    const maxUsableSec = snapToFrame24(14.5); // leaves >= 12-frame tail handle to 15.0s

    for (const beat of speakerBeats) {
      const subLines = splitLongLineIntoSubSegments(beat.line!.trim(), 28);
      for (const segLine of subLines) {
        const rawSegDur = Math.min(
          maxSpokenRollDur,
          Math.max(minSpokenBeatDur, countWords(segLine) * 0.38 + 0.75),
        );
        const segDur = snapToFrame24(rawSegDur);

        let targetChunk = chunks[chunks.length - 1];
        if (
          !targetChunk ||
          targetChunk.speechMode !== beat.speechMode ||
          snapToFrame24(targetChunk.cursorSec + segDur) > maxUsableSec
        ) {
          targetChunk = {
            speechMode: beat.speechMode,
            cursorSec: headPad,
            items: [],
          };
          chunks.push(targetChunk);
        }

        const inSec = snapToFrame24(targetChunk.cursorSec);
        const outSec = snapToFrame24(Math.min(maxUsableSec, inSec + segDur));
        const actualDur = snapToFrame24(outSec - inSec);
        targetChunk.items.push({
          beatId: beat.beatId,
          inSec,
          outSec,
          durationSec: actualDur,
          spokenLine: segLine,
          action: beat.action,
          cutawayTier: beat.cutawayTier ?? 'CORE',
          saySeeTrigger: beat.saySeeTrigger ?? null,
          bridgePurpose: beat.bridgePurpose ?? null,
          referenceHighlightRef: beat.referenceHighlightRef ?? null,
          threeStageArc: beat.threeStageArc ?? null,
        });
        targetChunk.cursorSec = snapToFrame24(Math.min(14.75, outSec + gapPad));
      }
    }

    const reelClips: CoverageReelClipSpec[] = [];
    for (let cIdx = 0; cIdx < chunks.length; cIdx += 1) {
      const chunk = chunks[cIdx];
      const clipId = `${prefix}-${speakerId.toUpperCase()}-C${String(cIdx).padStart(2, '0')}`;
      const clipFile = `production_drive/SC_${pad3}/03_RAW_15S_4K_ROLLS/${clipId}.mov`;
      const kfRef = `production_drive/SC_${pad3}/02_KEYFRAMES/${clipId}.png`;
      const combinedSpoken = chunk.items.map((it) => it.spokenLine).join(' ');
      const combinedAction = sanitizeReelProse(
        chunk.items.map((it) => it.action).join(' '),
      );
      const firstAction = sanitizeReelProse(chunk.items[0]?.action ?? combinedAction);
      const lastAction = sanitizeReelProse(
        chunk.items[chunk.items.length - 1]?.action ?? combinedAction,
      );
      const threeStageArc =
        chunk.items[0]?.threeStageArc
          ? sanitizeReelProse(chunk.items[0].threeStageArc)
          : `Stage 1 [0.00s-4.50s] 12-frame listening intake & posture cue (${firstAction}) -> Stage 2 [4.50s-10.50s] active spoken/physical turn with match-on-action gesture -> Stage 3 [10.50s-15.00s] post-line emotional settle (${lastAction}) with 12-frame tail handle`;
      const globalIdx = nextGlobalClipIndex++;

      const timedBeatsForRoll =
        chunk.items.length >= 2
          ? [
              ...chunk.items.map((it) => ({
                window: `${it.inSec.toFixed(2)}s-${it.outSec.toFixed(2)}s`,
                phase: 'real_time_action' as const,
                instruction: sanitizeReelProse(it.action),
              })),
              {
                window: `${chunk.items[chunk.items.length - 1].outSec.toFixed(2)}s-15.00s`,
                phase: 'ma_hold' as const,
                instruction: `${shortLabel} settles posture and holds eyeline cleanly for 12-frame edit handle.`,
              },
            ]
          : [
              {
                window: `0.00s-${chunk.items[0].inSec.toFixed(2)}s`,
                phase: 'anticipation' as const,
                instruction: `${shortLabel} inhales and shifts weight into speaking posture (12-frame head handle).`,
              },
              {
                window: `${chunk.items[0].inSec.toFixed(2)}s-${chunk.items[0].outSec.toFixed(2)}s`,
                phase: 'real_time_action' as const,
                instruction: firstAction,
              },
              {
                window: `${chunk.items[0].outSec.toFixed(2)}s-15.00s`,
                phase: 'ma_hold' as const,
                instruction: `${shortLabel} completes gesture and holds steady listening eyeline through tail handle.`,
              },
            ];

      const primaryMotifItem = chunk.items.find((it) => it.cutawayTier === 'OPTIONAL_MOTIF');
      const cutSpec: CutAnimationSpec = {
        cutId: clipId,
        title: `Scene ${pad3} · ${shortLabel} Coverage Reel Clip ${cIdx + 1}`,
        singleKeyframeRef: kfRef,
        actionPrompt: `Locked ${reelLens} ${reelScale.replace(/_/g, '-')} (${reelComp.replace(/_/g, '-')}) 15s continuous 3-stage coverage roll on ${shortLabel} inside ${locName} keeping torso, arms, and active props in frame. ${combinedAction} Continuous 3-stage arc: ${threeStageArc}.`,
        spokenLine: combinedSpoken,
        speechMode: chunk.speechMode,
        voiceProfileId: voiceId,
        framingLens: `${reelLens} (${shortLabel} 3-Stage Coverage Roll)`,
        shotScale: reelScale,
        isInterior,
        canonicalRoomRef,
        canonicalPropRefs: canonicalProps.slice(0, 2),
        characterLookRefs: lookRef ? [lookRef] : [],
        propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
        frame0PlateRule: `Frame 0 locks ${shortLabel} in ${reelLens} ${reelScale.replace(/_/g, '-')} setup (${setupId}) with 12-frame head/tail handles for multi-slice match-on-action scrubbing.`,
        exitOrEntryVector: '',
        depthStaging: {
          foreground: fgClean,
          midground: `${shortLabel} staged cleanly in ${reelLens} ${reelScale.replace(/_/g, '-')} focus inside ${locName}`,
          background: bgClean,
          lightingAndDof: `${archClean}; locked ${reelLens} coverage separation`,
          environmentalClock: envClean,
        },
        timedBeats: timedBeatsForRoll,
        microActingNote: `Continuous 3-stage emotional progression across ${shortLabel} coverage roll supporting non-overlapping sub-slice intercuts.`,
        recommendedCelCadence:
          chunk.speechMode === SpeechMode.ONSCREEN_LIP_SYNC
            ? CelCadence.ONES_24FPS
            : CelCadence.TWOS_12IN24,
        cutawayTier: primaryMotifItem ? 'OPTIONAL_MOTIF' : 'CORE',
        saySeeTrigger: primaryMotifItem?.saySeeTrigger ?? null,
        bridgePurpose: primaryMotifItem?.bridgePurpose ?? null,
        referenceHighlightRef: primaryMotifItem?.referenceHighlightRef ?? null,
        editorialLens,
      };

      const packedBeats: PackedBeatWindow[] = chunk.items.map((it) => {
        const list = speakerSliceLookup.get(it.beatId) ?? [];
        list.push({
          reelId,
          clipIndex: cIdx,
          globalClipIndex: globalIdx,
          clipId,
          clipFile,
          inSec: it.inSec,
          outSec: it.outSec,
          durationSec: it.durationSec,
          speechMode: chunk.speechMode,
          spokenLine: it.spokenLine,
          cutawayTier: it.cutawayTier,
          saySeeTrigger: it.saySeeTrigger,
          bridgePurpose: it.bridgePurpose,
          referenceHighlightRef: it.referenceHighlightRef,
          threeStageArc,
        });
        speakerSliceLookup.set(it.beatId, list);
        return {
          beatId: it.beatId,
          inSec: it.inSec,
          outSec: it.outSec,
          durationSec: it.durationSec,
          spokenLine: it.spokenLine,
          speechMode: chunk.speechMode,
        };
      });

      reelClips.push({
        reelId,
        clipIndex: cIdx,
        globalClipIndex: globalIdx,
        clipId,
        clipRole: 'dialogue_chunk',
        clipFile,
        durationSec: 15.0,
        speakerId,
        speechMode: chunk.speechMode,
        imageReferences: [kfRef],
        threeStageArc,
        packedBeats,
        cutSpec,
      });
    }

    // Append 1-2 silent 15s 3-stage listening/reaction clips per speaking character
    const reactionCount = speakerBeats.length >= 4 ? 2 : 1;
    for (let rIdx = 0; rIdx < reactionCount; rIdx += 1) {
      const clipIndex = reelClips.length;
      const clipId = `${prefix}-${speakerId.toUpperCase()}-RX${String(rIdx + 1).padStart(2, '0')}`;
      const clipFile = `production_drive/SC_${pad3}/03_RAW_15S_4K_ROLLS/${clipId}.mov`;
      const kfRef = `production_drive/SC_${pad3}/02_KEYFRAMES/${clipId}.png`;
      const globalIdx = nextGlobalClipIndex++;

      const reactionArc =
        rIdx === 0
          ? `Stage 1 [0.00s-4.50s] ${shortLabel} listens with composed deadpan stillness -> Stage 2 [4.50s-10.50s] subtle blink, micro-nod, and guarded jaw tension as remark registers -> Stage 3 [10.50s-15.00s] poised silent hold with closed mouth`
          : `Stage 1 [0.00s-4.50s] ${shortLabel} holds attentive eyeline across room axis -> Stage 2 [4.50s-10.50s] eyes narrow half an inch absorbing emotional subtext -> Stage 3 [10.50s-15.00s] shoulders settle in quiet resolve`;

      const reactionFocus =
        rIdx === 0
          ? `${shortLabel} listens intently across the room axis through a 3-stage emotional reaction (attentive intake -> guarded jaw shift -> silent hold) while mouth stays closed.`
          : `${shortLabel} absorbs a loaded remark in a 3-stage silent reaction (open gaze -> narrowed eyes -> settled shoulders) without speaking.`;

      const reactionCutSpec: CutAnimationSpec = {
        cutId: clipId,
        title: `Scene ${pad3} · ${shortLabel} Silent Reaction Roll ${rIdx + 1}`,
        singleKeyframeRef: kfRef,
        actionPrompt: `Locked ${reelLens} ${reelScale.replace(/_/g, '-')} (${reelComp.replace(/_/g, '-')}) 15s continuous 3-stage silent listening reaction roll on ${shortLabel} inside ${locName}. ${reactionFocus} Continuous 3-stage arc: ${reactionArc}.`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: voiceId,
        framingLens: `${reelLens} (${shortLabel} 3-Stage Reaction Roll)`,
        shotScale: reelScale,
        isInterior,
        canonicalRoomRef,
        canonicalPropRefs: canonicalProps.slice(0, 1),
        characterLookRefs: lookRef ? [lookRef] : [],
        propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
        frame0PlateRule: `Frame 0 matches ${setupId} framing and lighting identically with 12-frame handles for multi-slice reaction trims.`,
        exitOrEntryVector: '',
        depthStaging: {
          foreground: fgClean,
          midground: `${shortLabel} holding active silent listening eyeline in ${locName}`,
          background: bgClean,
          lightingAndDof: `${archClean}; locked ${reelLens} reaction separation`,
          environmentalClock: envClean,
        },
        timedBeats: [
          {
            window: '0.00s-4.50s',
            phase: 'anticipation',
            instruction: `${shortLabel} holds attentive listening gaze with closed mouth and natural breath.`,
          },
          {
            window: '4.50s-10.50s',
            phase: 'real_time_action',
            instruction: reactionFocus,
          },
          {
            window: '10.50s-15.00s',
            phase: 'ma_hold',
            instruction: 'Still emotional listening hold for non-overlapping 1/24s reaction slices.',
          },
        ],
        microActingNote: 'Zero lip movement; 3-stage eye, brow, and posture progression carries subtext.',
        recommendedCelCadence: CelCadence.TWOS_12IN24,
        cutawayTier: 'CORE',
        editorialLens,
      };

      reelClips.push({
        reelId,
        clipIndex,
        globalClipIndex: globalIdx,
        clipId,
        clipRole: 'listening_reaction',
        clipFile,
        durationSec: 15.0,
        speakerId,
        speechMode: SpeechMode.NONE,
        imageReferences: [kfRef],
        threeStageArc: reactionArc,
        packedBeats: [],
        cutSpec: reactionCutSpec,
      });
    }

    characterReels.push({
      reelId,
      reelType: 'CHARACTER_COVERAGE',
      speakerId,
      displayLabel: `${shortLabel} Coverage Reel`,
      characterKey: charSpec?.key ?? null,
      characterLookRef: lookRef,
      cameraSetupId: setupId,
      shotScale: reelScale,
      composition: reelComp,
      framingLens: reelLens,
      speakingClipCount: chunks.length,
      reactionClipCount: reactionCount,
      clips: reelClips,
    });
  }

  // 3. Straight-Cut Intercut EDL (`edl.json`) aligned to exact 1/24s frame boundaries
  // Enforces scenePacingMode slice durations, 6-12 frame handles, and non-overlapping clipIndex reuse
  const events: EdlEventSpec[] = [];
  let timelineCursor = 0;
  const clipCursorByClipId = new Map<string, number>();
  const MIN_HANDLE_SEC = snapToFrame24(6 / 24); // 6 frames = 0.25s
  const MAX_CLIP_OUT_SEC = snapToFrame24(15.0 - MIN_HANDLE_SEC); // 14.75s

  const allocateNonOverlappingWindow = (
    pool: CoverageReelClipSpec[],
    desiredDurSec: number,
    preferIndex = 0,
  ): { clip: CoverageReelClipSpec; inSec: number; outSec: number } => {
    const dur = snapToFrame24(desiredDurSec);
    for (let offset = 0; offset < pool.length; offset += 1) {
      const candidate = pool[(preferIndex + offset) % pool.length];
      const cursor = clipCursorByClipId.get(candidate.clipId) ?? MIN_HANDLE_SEC;
      if (snapToFrame24(cursor + dur) <= MAX_CLIP_OUT_SEC) {
        const inSec = snapToFrame24(cursor);
        const outSec = snapToFrame24(inSec + dur);
        clipCursorByClipId.set(candidate.clipId, snapToFrame24(outSec + MIN_HANDLE_SEC));
        return { clip: candidate, inSec, outSec };
      }
    }
    // Only append an overflow master plate if the pool IS masterClips and pacing is non-dialogue montage/hold
    if (pool === masterClips && scenePacingMode !== 'STANDARD_DIALOGUE') {
      const extraPlate = buildMasterPlateClip({
        localClipIdx: masterClips.length,
        plateScale: masterClips.length % 2 === 1 ? ShotScale.MEDIUM : ShotScale.WIDE,
        plateLens: masterClips.length % 2 === 1 ? '35mm' : '24mm',
        actionSummary: stgSafe || estSafe,
        threeStageArc: defaultMasterArc,
      });
      masterClips.push(extraPlate);
      const inSec = MIN_HANDLE_SEC;
      const outSec = snapToFrame24(Math.min(MAX_CLIP_OUT_SEC, inSec + dur));
      clipCursorByClipId.set(extraPlate.clipId, snapToFrame24(outSec + MIN_HANDLE_SEC));
      return { clip: extraPlate, inSec, outSec };
    }
    const fallback = pool[preferIndex % pool.length];
    const fbCursor = clipCursorByClipId.get(fallback.clipId) ?? MIN_HANDLE_SEC;
    const avail = snapToFrame24(MAX_CLIP_OUT_SEC - fbCursor);
    if (avail >= snapToFrame24(targetSliceDurationRangeSec[0])) {
      const inSec = snapToFrame24(fbCursor);
      const outSec = snapToFrame24(Math.min(MAX_CLIP_OUT_SEC, inSec + Math.min(dur, avail)));
      clipCursorByClipId.set(fallback.clipId, snapToFrame24(outSec + MIN_HANDLE_SEC));
      return { clip: fallback, inSec, outSec };
    }
    return {
      clip: fallback,
      inSec: MIN_HANDLE_SEC,
      outSec: snapToFrame24(Math.min(MAX_CLIP_OUT_SEC, MIN_HANDLE_SEC + dur)),
    };
  };

  const pushEdlEvent = (params: {
    beatId: string;
    sliceRole: EdlEventSpec['sliceRole'];
    clip: CoverageReelClipSpec;
    inSec: number;
    outSec: number;
    speakerId: string | null;
    speechMode: SpeechMode;
    spokenLine: string | null;
    cutawayTier?: CutawayTier;
    saySeeTrigger?: string | null;
    bridgePurpose?: string | null;
    referenceHighlightRef?: string | null;
  }) => {
    const inSnapped = snapToFrame24(Math.max(MIN_HANDLE_SEC, params.inSec));
    const outSnapped = snapToFrame24(Math.min(MAX_CLIP_OUT_SEC, params.outSec));
    const rawDur = snapToFrame24(Math.max(1 / 24, outSnapped - inSnapped));
    const headFrames = Math.min(12, Math.max(6, Math.round(inSnapped * 24)));
    const tailFrames = Math.min(12, Math.max(6, Math.round((15.0 - outSnapped) * 24)));
    const isLipSync = params.speechMode === SpeechMode.ONSCREEN_LIP_SYNC;
    const tighten = isLipSync ? 1.0 : defaultTighten;
    const cadence = isLipSync ? CelCadence.ONES_24FPS : defaultCadence;
    const postDur = snapToFrame24(Math.max(1 / 24, rawDur / tighten));
    const tlIn = snapToFrame24(timelineCursor);
    const tlOut = snapToFrame24(tlIn + postDur);
    timelineCursor = tlOut;

    const tier = params.cutawayTier ?? 'CORE';
    events.push({
      editIndex: events.length,
      beatId: params.beatId,
      sliceRole: params.sliceRole,
      reelId: params.clip.reelId,
      clipIndex: params.clip.clipIndex,
      globalClipIndex: params.clip.globalClipIndex,
      clipId: params.clip.clipId,
      clipFile: params.clip.clipFile,
      inSec: inSnapped,
      outSec: outSnapped,
      durationSec: rawDur,
      handleHeadFrames: headFrames,
      handleTailFrames: tailFrames,
      timelineInSec: tlIn,
      timelineOutSec: tlOut,
      speakerId: params.speakerId,
      speechMode: params.speechMode,
      spokenLine: params.spokenLine,
      motionTighten: tighten,
      celCadence: cadence,
      cutawayTier: tier,
      saySeeTrigger: params.saySeeTrigger ?? null,
      bridgePurpose: params.bridgePurpose ?? null,
      referenceHighlightRef: params.referenceHighlightRef ?? null,
      threeStageArc: params.clip.threeStageArc,
    });
  };

  const splitTextProportionally = (text: string, partsCount: number): string[] => {
    if (partsCount <= 1) return [text];
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length < partsCount) return [text];
    const out: string[] = [];
    const base = Math.floor(words.length / partsCount);
    let idx = 0;
    for (let p = 0; p < partsCount; p += 1) {
      const end = p === partsCount - 1 ? words.length : idx + base;
      out.push(words.slice(idx, end).join(' '));
      idx = end;
    }
    return out;
  };

  let reactionUseCounter = 0;
  const pickReactionWindow = (
    preferredSpeakerId: string | null,
    targetDurSec: number,
  ): { clip: CoverageReelClipSpec; inSec: number; outSec: number; listenerId: string | null } => {
    const listenerReel = preferredSpeakerId
      ? characterReels.find((r) => r.speakerId === preferredSpeakerId)
      : undefined;
    const rxPool =
      listenerReel?.clips.filter((c) => c.clipRole === 'listening_reaction') ?? [];
    if (rxPool.length > 0) {
      const alloc = allocateNonOverlappingWindow(
        rxPool,
        targetDurSec,
        reactionUseCounter++,
      );
      return { ...alloc, listenerId: preferredSpeakerId };
    }
    const alloc = allocateNonOverlappingWindow(masterClips, targetDurSec, 0);
    return { ...alloc, listenerId: null };
  };

  // Prepend opening Wide Master establishing slice if beat 0 jumps straight into dialogue
  const firstBeatIsAction =
    effectiveBeats.length > 0 && (!effectiveBeats[0].speakerId || !effectiveBeats[0].line);
  if (!firstBeatIsAction) {
    const openDur =
      isRapidMontage
        ? 2.0
        : scenePacingMode === 'CONTEMPLATIVE_HOLD'
          ? 8.5
          : 2.75;
    const alloc = allocateNonOverlappingWindow(masterClips, openDur, 0);
    pushEdlEvent({
      beatId: `${prefix}-ESTABLISH`,
      sliceRole: 'master_establish',
      clip: alloc.clip,
      inSec: alloc.inSec,
      outSec: alloc.outSec,
      speakerId: null,
      speechMode: SpeechMode.NONE,
      spokenLine: null,
      cutawayTier: 'CORE',
    });
  }

  let spokenTurnCounter = 0;
  for (let bIdx = 0; bIdx < effectiveBeats.length; bIdx += 1) {
    const beat = effectiveBeats[bIdx];
    const beatTier: CutawayTier = beat.cutawayTier ?? 'CORE';

    if (!beat.speakerId || !beat.line?.trim() || beat.speechMode === SpeechMode.NONE) {
      if (isRapidMontage) {
        // Slice rapid 1.5s-3.5s montage fragments across stepped 15s plates, reusing clipIndex non-overlappingly for match-on-action
        const primaryDur = snapToFrame24(2.0 + (bIdx % 3) * 0.5); // 2.0s, 2.5s, 3.0s
        const allocA = allocateNonOverlappingWindow(masterClips, primaryDur, bIdx);
        pushEdlEvent({
          beatId: beat.beatId,
          sliceRole: 'crisis_fragment',
          clip: allocA.clip,
          inSec: allocA.inSec,
          outSec: allocA.outSec,
          speakerId: null,
          speechMode: SpeechMode.NONE,
          spokenLine: null,
          cutawayTier: beatTier,
          saySeeTrigger: beat.saySeeTrigger ?? null,
          bridgePurpose: beat.bridgePurpose ?? null,
          referenceHighlightRef: beat.referenceHighlightRef ?? null,
        });
        // On pivotal crisis beats (e.g. flight attendant 3-stage dread turn or descending wing lights), cut to a counter-angle fragment and scrub back into the later stage of the same 15s roll
        if (bIdx === 1 && masterClips.length >= 2) {
          const counterIdx = (allocA.clip.clipIndex + 1) % masterClips.length;
          const allocCounter = allocateNonOverlappingWindow(masterClips, 1.75, counterIdx);
          pushEdlEvent({
            beatId: `${beat.beatId}-MATCH-B`,
            sliceRole: 'crisis_fragment',
            clip: allocCounter.clip,
            inSec: allocCounter.inSec,
            outSec: allocCounter.outSec,
            speakerId: null,
            speechMode: SpeechMode.NONE,
            spokenLine: null,
            cutawayTier: 'CORE',
          });
          const allocReturn = allocateNonOverlappingWindow(
            [allocA.clip],
            2.25,
            0,
          );
          pushEdlEvent({
            beatId: `${beat.beatId}-ARC-STAGE3`,
            sliceRole: 'crisis_fragment',
            clip: allocReturn.clip,
            inSec: allocReturn.inSec,
            outSec: allocReturn.outSec,
            speakerId: null,
            speechMode: SpeechMode.NONE,
            spokenLine: null,
            cutawayTier: 'CORE',
            referenceHighlightRef: beat.referenceHighlightRef ?? null,
          });
        }
      } else if (scenePacingMode === 'CONTEMPLATIVE_HOLD') {
        const holdDur = snapToFrame24(9.5); // 9.5s within 8.0s-15.0s Ma hold range
        const motifPool =
          beatTier === 'OPTIONAL_MOTIF'
            ? masterClips.filter((c) => c.clipRole === 'motif_bridge')
            : [];
        const alloc = allocateNonOverlappingWindow(
          motifPool.length > 0 ? motifPool : masterClips,
          holdDur,
          bIdx,
        );
        pushEdlEvent({
          beatId: beat.beatId,
          sliceRole: beatTier === 'OPTIONAL_MOTIF' ? 'motif_bridge' : 'contemplative_hold',
          clip: alloc.clip,
          inSec: alloc.inSec,
          outSec: alloc.outSec,
          speakerId: null,
          speechMode: SpeechMode.NONE,
          spokenLine: null,
          cutawayTier: beatTier,
          saySeeTrigger: beat.saySeeTrigger ?? null,
          bridgePurpose: beat.bridgePurpose ?? null,
          referenceHighlightRef: beat.referenceHighlightRef ?? null,
        });
      } else {
        const stdDur = snapToFrame24(2.75); // within 2.5s-6.5s
        const alloc = allocateNonOverlappingWindow(masterClips, stdDur, 0);
        pushEdlEvent({
          beatId: beat.beatId,
          sliceRole:
            beatTier === 'OPTIONAL_MOTIF'
              ? 'motif_bridge'
              : bIdx === 0
                ? 'master_establish'
                : 'action_master',
          clip: alloc.clip,
          inSec: alloc.inSec,
          outSec: alloc.outSec,
          speakerId: null,
          speechMode: SpeechMode.NONE,
          spokenLine: null,
          cutawayTier: beatTier,
          saySeeTrigger: beat.saySeeTrigger ?? null,
          bridgePurpose: beat.bridgePurpose ?? null,
          referenceHighlightRef: beat.referenceHighlightRef ?? null,
        });
      }
      continue;
    }

    const nextBeat = effectiveBeats[bIdx + 1];
    const listenerId =
      nextBeat?.speakerId && nextBeat.speakerId !== beat.speakerId
        ? nextBeat.speakerId
        : distinctSpeakers.find((id) => id !== beat.speakerId) ?? null;

    const slices = speakerSliceLookup.get(beat.beatId) ?? [];
    let didEmitMidTurnReaction = false;
    for (const sl of slices) {
      const reel = characterReels.find((r) => r.reelId === sl.reelId)!;
      const clip = reel.clips[sl.clipIndex];
      const maxTargetSlice =
        isRapidMontage
          ? 3.5
          : scenePacingMode === 'CONTEMPLATIVE_HOLD'
            ? 14.5
            : 6.5;

      if (scenePacingMode === 'STANDARD_DIALOGUE' && sl.durationSec > maxTargetSlice) {
        // Sub-slice long continuous 15s dialogue takes into 2 or 3 non-overlapping inSec->outSec segments (2.5s-6.5s each) with 6-frame handles, intercut with listener reaction / master bridge slices
        const nParts = sl.durationSec <= 12.25 ? 2 : 3;
        const totalGapSec = (nParts - 1) * MIN_HANDLE_SEC;
        const basePartDur = (sl.durationSec - totalGapSec) / nParts;
        const lineParts = splitTextProportionally(sl.spokenLine, nParts);
        let subCursor = sl.inSec;

        for (let pIdx = 0; pIdx < nParts; pIdx += 1) {
          const subIn = snapToFrame24(subCursor);
          const subOut =
            pIdx === nParts - 1
              ? snapToFrame24(sl.outSec)
              : snapToFrame24(subIn + basePartDur);

          pushEdlEvent({
            beatId: pIdx === 0 ? beat.beatId : `${beat.beatId}-PT${pIdx + 1}`,
            sliceRole: sl.cutawayTier === 'OPTIONAL_MOTIF' ? 'motif_bridge' : 'spoken_turn',
            clip,
            inSec: subIn,
            outSec: subOut,
            speakerId: beat.speakerId,
            speechMode: sl.speechMode,
            spokenLine: lineParts[pIdx] ?? sl.spokenLine,
            cutawayTier: sl.cutawayTier,
            saySeeTrigger: sl.saySeeTrigger,
            bridgePurpose: sl.bridgePurpose,
            referenceHighlightRef: sl.referenceHighlightRef,
          });

          if (pIdx < nParts - 1) {
            // Intercut a 2.5s reaction or master bridge slice before scrubbing back into the next non-overlapping timestamp of the speaker's 15s roll
            const bridgeWin = pickReactionWindow(listenerId, 2.5);
            pushEdlEvent({
              beatId: `${beat.beatId}-SCRUB-RX${pIdx + 1}`,
              sliceRole: bridgeWin.listenerId ? 'listener_reaction' : 'action_master',
              clip: bridgeWin.clip,
              inSec: bridgeWin.inSec,
              outSec: bridgeWin.outSec,
              speakerId: bridgeWin.listenerId,
              speechMode: SpeechMode.NONE,
              spokenLine: null,
              cutawayTier: 'CORE',
            });
            didEmitMidTurnReaction = true;
          }
          subCursor = snapToFrame24(subOut + MIN_HANDLE_SEC);
        }
      } else {
        pushEdlEvent({
          beatId: beat.beatId,
          sliceRole:
            scenePacingMode === 'CONTEMPLATIVE_HOLD'
              ? 'contemplative_hold'
              : sl.cutawayTier === 'OPTIONAL_MOTIF'
                ? 'motif_bridge'
                : 'spoken_turn',
          clip,
          inSec: sl.inSec,
          outSec: sl.outSec,
          speakerId: beat.speakerId,
          speechMode: sl.speechMode,
          spokenLine: sl.spokenLine,
          cutawayTier: sl.cutawayTier,
          saySeeTrigger: sl.saySeeTrigger,
          bridgePurpose: sl.bridgePurpose,
          referenceHighlightRef: sl.referenceHighlightRef,
        });
      }
    }

    // When a voiceover beat is tagged OPTIONAL_MOTIF, emit an explicit visual bridge cutaway slice on the master plate
    if (
      beatTier === 'OPTIONAL_MOTIF' &&
      beat.speechMode === SpeechMode.OFFSCREEN_VOICEOVER &&
      scenePacingMode === 'STANDARD_DIALOGUE'
    ) {
      const bridgeAlloc = allocateNonOverlappingWindow(masterClips, 2.5, 0);
      pushEdlEvent({
        beatId: `${beat.beatId}-BRIDGE`,
        sliceRole: 'motif_bridge',
        clip: bridgeAlloc.clip,
        inSec: bridgeAlloc.inSec,
        outSec: bridgeAlloc.outSec,
        speakerId: null,
        speechMode: SpeechMode.NONE,
        spokenLine: null,
        cutawayTier: 'OPTIONAL_MOTIF',
        saySeeTrigger: beat.saySeeTrigger ?? beat.line,
        bridgePurpose:
          beat.bridgePurpose ??
          'Purposeful say-see room/object motif cutaway bridging voiceover shift.',
        referenceHighlightRef: beat.referenceHighlightRef ?? null,
      });
    }

    spokenTurnCounter += 1;
    // Insert motivated 1/24s-aligned silent listener reaction cutaway on dramatic turns when 2+ speakers exist
    if (
      !didEmitMidTurnReaction &&
      distinctSpeakers.length >= 2 &&
      scenePacingMode === 'STANDARD_DIALOGUE' &&
      (spokenTurnCounter % 2 === 1 || bIdx === effectiveBeats.length - 1)
    ) {
      if (listenerId) {
        const rxWin = pickReactionWindow(listenerId, 2.5); // 2.5s = 60 frames @ 24fps (within 2.5s-6.5s)
        if (rxWin.listenerId) {
          pushEdlEvent({
            beatId: `${beat.beatId}-RX`,
            sliceRole: 'listener_reaction',
            clip: rxWin.clip,
            inSec: rxWin.inSec,
            outSec: rxWin.outSec,
            speakerId: rxWin.listenerId,
            speechMode: SpeechMode.NONE,
            spokenLine: null,
            cutawayTier: 'CORE',
          });
        }
      }
    }
  }

  const allReelClips: CoverageReelClipSpec[] = [
    ...wideMasterReel.clips,
    ...characterReels.flatMap((r) => r.clips),
  ];

  const sliceCountsByClipId = new Map<string, number>();
  for (const ev of events) {
    sliceCountsByClipId.set(ev.clipId, (sliceCountsByClipId.get(ev.clipId) ?? 0) + 1);
  }
  const multiSliceClipIds = Array.from(sliceCountsByClipId.entries())
    .filter(([, count]) => count >= 2)
    .map(([clipId]) => clipId);

  const edl: SceneEdlDocument = {
    version: '1.4.0',
    pipeline: 'Film Production Pipeline for Google AI Studio',
    planMode: 'COVERAGE_REELS',
    scenePacingMode,
    editorialLens,
    targetSliceDurationRangeSec,
    sceneNumber: scene.sceneNumber,
    slugline: scene.slugline,
    title: scene.title,
    fps: 24,
    resolution: '3840x2160',
    totalDurationSec: snapToFrame24(timelineCursor),
    multiSliceClipIds,
    reels: [wideMasterReel, ...characterReels].map((r) => ({
      reelId: r.reelId,
      reelType: r.reelType,
      speakerId: r.speakerId,
      displayLabel: r.displayLabel,
      cameraSetupId: r.cameraSetupId,
      shotScale: r.shotScale,
      composition: r.composition,
      clips: r.clips.map((c) => ({
        clipIndex: c.clipIndex,
        globalClipIndex: c.globalClipIndex,
        clipId: c.clipId,
        clipRole: c.clipRole,
        clipFile: c.clipFile,
        durationSec: c.durationSec,
        speechMode: c.speechMode,
        imageReferences: c.imageReferences,
        threeStageArc: c.threeStageArc,
      })),
    })),
    events,
  };

  return {
    sceneNumber: scene.sceneNumber,
    planMode: 'COVERAGE_REELS',
    scenePacingMode,
    editorialLens,
    distinctSpeakerIds: distinctSpeakers,
    scriptBeatsUsed: effectiveBeats,
    wideMasterReel,
    characterReels,
    allReelClips,
    edl,
  };
}

/**
 * Builds the 4K 24fps straight-cut FFmpeg mastering filtergraph and CLI command
 * from an `edl.json` document (`--edl <edl.json>`), slicing exact `1/24`s
 * `trim`/`atrim` segments from each speaker's 15s coverage clips, locking
 * `motionTighten=1.0` + `ONES_24FPS` (`fps=24`) on `ONSCREEN_LIP_SYNC` segments,
 * and mixing continuous per-speaker `--vo-tracks` stems.
 */
export function buildEdlFfmpegMasteringPreview(params: {
  edl: SceneEdlDocument;
  outputPath: string;
  preset?: string;
  crf?: number;
  celCadence?: CelCadence;
  motionTightenFactor?: number;
  voTracksBySpeaker?: Record<string, string>;
  clipHasAudioByFile?: Record<string, boolean>;
}): {
  filtergraph: string;
  command: string;
  eventCount: number;
  uniqueClipInputsCount: number;
  externalVoMixCount: number;
} {
  const preset = params.preset ?? 'veryfast';
  const crf = params.crf ?? 18;
  const baseCadence = params.celCadence ?? CelCadence.TWOS_12IN24;
  const baseTighten = params.motionTightenFactor ?? 1.0;

  if (params.edl.events.length === 0) {
    throw new Error('EDL document must contain at least one edit event.');
  }
  if (!(ALLOWED_X264_PRESETS as readonly string[]).includes(preset)) {
    throw new Error(`Invalid x264 preset "${preset}".`);
  }
  if (!Number.isInteger(crf) || crf < 0 || crf > 51) {
    throw new Error(`CRF must be an integer between 0 and 51, got ${crf}.`);
  }
  if (!Number.isFinite(baseTighten) || baseTighten < 1.0 || baseTighten > 1.35) {
    throw new Error(`motionTightenFactor must be between 1.0 and 1.35, got ${baseTighten}.`);
  }

  const safeOutputPath = normalizeSafeCliPath(params.outputPath, 'Output master path');

  // Deduplicate source clip inputs while preserving deterministic FFmpeg input indices
  const clipInputIndexByFile = new Map<string, number>();
  const uniqueClipFiles: string[] = [];
  for (const ev of params.edl.events) {
    const safeFile = normalizeSafeCliPath(ev.clipFile, `EDL event ${ev.editIndex} clipFile`);
    if (!clipInputIndexByFile.has(safeFile)) {
      clipInputIndexByFile.set(safeFile, uniqueClipFiles.length);
      uniqueClipFiles.push(safeFile);
    }
  }

  const voInputIndexBySpeaker = new Map<string, number>();
  const voInputArgs: string[] = [];
  let nextInputIdx = uniqueClipFiles.length;
  for (const [speakerId, rawVoPath] of Object.entries(params.voTracksBySpeaker ?? {})) {
    if (!rawVoPath?.trim()) continue;
    const safeVo = normalizeSafeCliPath(rawVoPath, `Speaker ${speakerId} VO stem`);
    voInputIndexBySpeaker.set(speakerId, nextInputIdx++);
    voInputArgs.push(`-i ${posixShellQuote(safeVo)}`);
  }

  const voCursorBySpeaker = new Map<string, number>();
  const stages: string[] = [];
  const concatLegs: string[] = [];
  let externalVoMixCount = 0;

  params.edl.events.forEach((ev, idx) => {
    const safeFile = normalizeSafeCliPath(ev.clipFile, `EDL event ${idx} clipFile`);
    const srcIdx = clipInputIndexByFile.get(safeFile)!;
    const inSec = snapToFrame24(ev.inSec);
    const outSec = snapToFrame24(ev.outSec);
    if (inSec < 0 || outSec - inSec < 1 / 24 - 1e-6) {
      throw new Error(
        `EDL event ${idx} (${ev.beatId}) has invalid 1/24s trim [${inSec}, ${outSec}].`,
      );
    }

    const isLipSync = ev.speechMode === SpeechMode.ONSCREEN_LIP_SYNC;
    const effectiveTighten = isLipSync ? 1.0 : baseTighten;
    const effectiveCadence = isLipSync ? CelCadence.ONES_24FPS : baseCadence;

    const tightenV = effectiveTighten > 1.0001 ? `setpts=PTS/${effectiveTighten.toFixed(4)},` : '';
    const tightenA = effectiveTighten > 1.0001 ? `,atempo=${effectiveTighten.toFixed(4)}` : '';

    let cadenceFilter = 'fps=24';
    if (effectiveCadence === CelCadence.TWOS_12IN24) {
      cadenceFilter = 'fps=12,fps=24';
    } else if (effectiveCadence === CelCadence.ADAPTIVE_TWOS) {
      cadenceFilter = 'mpdecimate=hi=64:lo=32:frac=0.33:max=1,fps=12,fps=24';
    }

    const rawSpan = outSec - inSec;
    const effectiveDur = rawSpan / effectiveTighten;
    const hasAudio = params.clipHasAudioByFile?.[ev.clipFile] ?? true;

    const speakerVoIdx =
      ev.speechMode === SpeechMode.OFFSCREEN_VOICEOVER && ev.speakerId
        ? voInputIndexBySpeaker.get(ev.speakerId)
        : undefined;
    const baseAudioLabel = speakerVoIdx !== undefined ? `abase${idx}` : `a${idx}`;

    stages.push(
      `[${srcIdx}:v]trim=start=${inSec.toFixed(6)}:end=${outSec.toFixed(6)},setpts=PTS-STARTPTS,${tightenV}${cadenceFilter},scale=3840:2160:force_original_aspect_ratio=increase:flags=lanczos,crop=3840:2160:(iw-3840)/2:(ih-2160)/2,setsar=1,format=yuv420p[v${idx}]`,
    );

    if (hasAudio) {
      stages.push(
        `[${srcIdx}:a]atrim=start=${inSec.toFixed(6)}:end=${outSec.toFixed(6)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,aresample=48000:async=1${tightenA},atrim=0:${effectiveDur.toFixed(6)},asetpts=PTS-STARTPTS[${baseAudioLabel}]`,
      );
    } else {
      stages.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${effectiveDur.toFixed(6)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[${baseAudioLabel}]`,
      );
    }

    if (speakerVoIdx !== undefined && ev.speakerId) {
      externalVoMixCount += 1;
      const voStart = snapToFrame24(voCursorBySpeaker.get(ev.speakerId) ?? 0);
      const voEnd = snapToFrame24(voStart + effectiveDur);
      voCursorBySpeaker.set(ev.speakerId, voEnd);

      stages.push(
        `[${speakerVoIdx}:a]atrim=start=${voStart.toFixed(6)}:end=${voEnd.toFixed(6)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${effectiveDur.toFixed(6)},atrim=0:${effectiveDur.toFixed(6)},asetpts=PTS-STARTPTS[avo${idx}]`,
      );
      stages.push(
        `[${baseAudioLabel}]volume=0.28[abed${idx}];[abed${idx}][avo${idx}]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a${idx}]`,
      );
    }

    concatLegs.push(`[v${idx}][a${idx}]`);
  });

  stages.push(`${concatLegs.join('')}concat=n=${params.edl.events.length}:v=1:a=1[vcat][aout]`);
  stages.push('[vcat]unsharp=5:5:0.35:5:5:0.0,format=yuv420p[vout]');

  const filtergraph = stages.join('; ');
  const allInputs = [
    ...uniqueClipFiles.map((fp) => `-i ${posixShellQuote(fp)}`),
    ...voInputArgs,
  ].join(' ');
  const tmpTarget = `${safeOutputPath.replace(/\.(mp4|mov)$/i, '')}.tmp.mp4`;

  const command = [
    `ffmpeg -nostdin -y -v error ${allInputs} \\`,
    `  -filter_complex ${posixShellQuote(stages.join(';'))} \\`,
    `  -map '[vout]' -map '[aout]' \\`,
    `  -c:v libx264 -preset ${preset} -crf ${crf} -profile:v high -level:v 5.1 \\`,
    `  -r 24 -vsync cfr -video_track_timescale 24000 \\`,
    `  -c:a aac -b:a 256k -ac 2 -movflags +faststart \\`,
    `  ${posixShellQuote(tmpTarget)} && mv -- ${posixShellQuote(tmpTarget)} ${posixShellQuote(safeOutputPath)}`,
  ].join('\n');

  return {
    filtergraph,
    command,
    eventCount: params.edl.events.length,
    uniqueClipInputsCount: uniqueClipFiles.length,
    externalVoMixCount,
  };
}
