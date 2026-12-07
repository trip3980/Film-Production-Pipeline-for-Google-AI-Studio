// SPDX-License-Identifier: Apache-2.0
import {
  CHARACTER_REFERENCE_BIBLE,
  type CharacterReferenceSpec,
  MASTER_LOCATION_BIBLE,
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
  clipRole: 'master_anchor' | 'dialogue_chunk' | 'listening_reaction';
  clipFile: string;
  durationSec: number;
  speakerId: string | null;
  speechMode: SpeechMode;
  imageReferences: [string];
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
  sliceRole: 'master_establish' | 'action_master' | 'spoken_turn' | 'listener_reaction';
  reelId: string;
  clipIndex: number;
  globalClipIndex: number;
  clipId: string;
  clipFile: string;
  inSec: number;
  outSec: number;
  durationSec: number;
  timelineInSec: number;
  timelineOutSec: number;
  speakerId: string | null;
  speechMode: SpeechMode;
  spokenLine: string | null;
  motionTighten: number;
  celCadence: CelCadence;
}

export interface SceneEdlDocument {
  version: string;
  pipeline: string;
  planMode: PlanMode;
  sceneNumber: number;
  slugline: string;
  title: string;
  fps: 24;
  resolution: '3840x2160';
  totalDurationSec: number;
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
    }>;
  }>;
  events: EdlEventSpec[];
}

export interface SceneCoverageReelsPlan {
  sceneNumber: number;
  planMode: 'COVERAGE_REELS';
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
  } = {},
): SceneCoverageReelsPlan {
  const pad3 = String(scene.sceneNumber).padStart(3, '0');
  const prefix = `S${pad3}`;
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

  // 1. Wide Master Reel (locked 15s room/two-shot anchor, strictly 1 imageReference)
  const masterReelId = `${prefix}-REEL-MASTER`;
  const masterClipId = `${prefix}-MASTER-C00`;
  const masterClipFile = `renders/scene_${pad3}/clips/${masterClipId}.mp4`;
  const masterKeyframe = `build/scenes/s${pad3}/keyframes/${masterClipId.toLowerCase()}.png`;
  const masterComp =
    scene.characterKeys.length >= 3
      ? 'group_tableau'
      : scene.characterKeys.length === 2
        ? 'two_shot'
        : 'shared_depth_frame';
  const estSafe = sanitizeReelProse(scene.establishingBeat);

  const masterCutSpec: CutAnimationSpec = {
    cutId: masterClipId,
    title: `Scene ${pad3} · Wide Master Anchor (${locName})`,
    singleKeyframeRef: masterKeyframe,
    actionPrompt: `Locked 24mm wide (${masterComp.replace(/_/g, '-')}) master anchor inside ${locName} (${scene.era}). ${estSafe}`,
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: scene.dialogueSpeakerId || 'freddie',
    framingLens: '24mm (Wide Master Anchor)',
    shotScale: ShotScale.WIDE,
    isInterior,
    canonicalRoomRef,
    canonicalPropRefs: canonicalProps.slice(0, 2),
    characterLookRefs: [...sceneLookRefs],
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule: `Frame 0 locks full 16:9 spatial geography and character blocking in ${locName}.`,
    exitOrEntryVector: '',
    depthStaging: {
      foreground: fgClean,
      midground: estSafe,
      background: bgClean,
      lightingAndDof: `${archClean}; deep 24mm architectural focus`,
      environmentalClock: envClean,
    },
    timedBeats: [
      {
        window: '0.0s-3.5s',
        phase: 'anticipation',
        instruction: `Room geography and posture establish spatial balance in ${locName}.`,
      },
      {
        window: '3.5s-11.0s',
        phase: 'real_time_action',
        instruction: estSafe,
      },
      {
        window: '11.0s-15.0s',
        phase: 'ma_hold',
        instruction: 'Composed observational room hold for intercut master slices.',
      },
    ],
    microActingNote: 'Continuous shared room posture suitable for opening, mid-scene reset, and coda slices.',
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  };

  const masterClip: CoverageReelClipSpec = {
    reelId: masterReelId,
    clipIndex: 0,
    globalClipIndex: nextGlobalClipIndex++,
    clipId: masterClipId,
    clipRole: 'master_anchor',
    clipFile: masterClipFile,
    durationSec: 15.0,
    speakerId: null,
    speechMode: SpeechMode.NONE,
    imageReferences: [masterKeyframe],
    packedBeats: [],
    cutSpec: masterCutSpec,
  };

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
    clips: [masterClip],
  };

  // 2. Character Coverage Reels (one locked-camera 15s-chunked reel per speaking character + 1-2 reaction clips)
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
    }>
  >();

  const characterReels: CoverageReelSpec[] = [];
  const nonCutInCharacterScales: ShotScale[] = [
    ShotScale.MEDIUM_CLOSE,
    ShotScale.MEDIUM,
    ShotScale.MEDIUM_WIDE,
  ];

  for (let sIdx = 0; sIdx < distinctSpeakers.length; sIdx += 1) {
    const speakerId = distinctSpeakers[sIdx];
    const charSpec = resolveCharacterSpecForSpeaker(speakerId, scene.characterKeys);
    const shortLabel = charSpec ? getShortCastLabel(charSpec) : speakerId.charAt(0).toUpperCase() + speakerId.slice(1);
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
      }>;
    }

    const chunks: PendingChunk[] = [];
    const headPad = snapToFrame24(6 / 24); // 0.25s
    const gapPad = snapToFrame24(6 / 24); // 0.25s
    const maxUsableSec = snapToFrame24(14.75);

    for (const beat of speakerBeats) {
      const subLines = splitLongLineIntoSubSegments(beat.line!.trim(), 28);
      for (const segLine of subLines) {
        const rawSegDur = Math.min(14.0, Math.max(1.5, countWords(segLine) * 0.4 + 0.5));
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
        const outSec = snapToFrame24(Math.min(15.0, inSec + segDur));
        const actualDur = snapToFrame24(outSec - inSec);
        targetChunk.items.push({
          beatId: beat.beatId,
          inSec,
          outSec,
          durationSec: actualDur,
          spokenLine: segLine,
          action: beat.action,
        });
        targetChunk.cursorSec = snapToFrame24(Math.min(15.0, outSec + gapPad));
      }
    }

    const reelClips: CoverageReelClipSpec[] = [];
    for (let cIdx = 0; cIdx < chunks.length; cIdx += 1) {
      const chunk = chunks[cIdx];
      const clipId = `${prefix}-${speakerId.toUpperCase()}-C${String(cIdx).padStart(2, '0')}`;
      const clipFile = `renders/scene_${pad3}/clips/${clipId}.mp4`;
      const kfRef = `build/scenes/s${pad3}/keyframes/${clipId.toLowerCase()}.png`;
      const combinedSpoken = chunk.items.map((it) => it.spokenLine).join(' ');
      const combinedAction = sanitizeReelProse(
        chunk.items.map((it) => it.action).join(' '),
      );
      const globalIdx = nextGlobalClipIndex++;

      const cutSpec: CutAnimationSpec = {
        cutId: clipId,
        title: `Scene ${pad3} · ${shortLabel} Coverage Reel Clip ${cIdx + 1}`,
        singleKeyframeRef: kfRef,
        actionPrompt: `Locked ${reelLens} ${reelScale.replace(/_/g, '-')} (${reelComp.replace(/_/g, '-')}) coverage plate on ${shortLabel} inside ${locName} keeping torso, arms, and active props in frame. ${combinedAction}`,
        spokenLine: combinedSpoken,
        speechMode: chunk.speechMode,
        voiceProfileId: voiceId,
        framingLens: `${reelLens} (${shortLabel} Coverage Reel)`,
        shotScale: reelScale,
        isInterior,
        canonicalRoomRef,
        canonicalPropRefs: canonicalProps.slice(0, 2),
        characterLookRefs: lookRef ? [lookRef] : [],
        propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
        frame0PlateRule: `Frame 0 locks ${shortLabel} in ${reelLens} ${reelScale.replace(/_/g, '-')} setup (${setupId}) for seamless straight-cut intercutting.`,
        exitOrEntryVector: '',
        depthStaging: {
          foreground: fgClean,
          midground: `${shortLabel} staged cleanly in ${reelLens} ${reelScale.replace(/_/g, '-')} focus inside ${locName}`,
          background: bgClean,
          lightingAndDof: `${archClean}; locked ${reelLens} coverage separation`,
          environmentalClock: envClean,
        },
        timedBeats: chunk.items.map((it, idx) => ({
          window: `${it.inSec.toFixed(2)}s-${it.outSec.toFixed(2)}s`,
          phase: idx === chunk.items.length - 1 ? 'ma_hold' : 'real_time_action',
          instruction: sanitizeReelProse(it.action),
        })),
        microActingNote: `Consistent locked eyeline and collar continuity across ${shortLabel} coverage reel.`,
        recommendedCelCadence:
          chunk.speechMode === SpeechMode.ONSCREEN_LIP_SYNC
            ? CelCadence.ONES_24FPS
            : CelCadence.TWOS_12IN24,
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
        packedBeats,
        cutSpec,
      });
    }

    // Append 1-2 silent 15s listening/reaction clips per speaking character
    const reactionCount = speakerBeats.length >= 4 ? 2 : 1;
    for (let rIdx = 0; rIdx < reactionCount; rIdx += 1) {
      const clipIndex = reelClips.length;
      const clipId = `${prefix}-${speakerId.toUpperCase()}-RX${String(rIdx + 1).padStart(2, '0')}`;
      const clipFile = `renders/scene_${pad3}/clips/${clipId}.mp4`;
      const kfRef = `build/scenes/s${pad3}/keyframes/${clipId.toLowerCase()}.png`;
      const globalIdx = nextGlobalClipIndex++;

      const reactionFocus =
        rIdx === 0
          ? `${shortLabel} listens intently across the room axis with a subtle blink, micro-nod, and guarded jaw tension while mouth stays closed.`
          : `${shortLabel} absorbs a loaded remark in silent reaction, eyes narrowing half an inch and shoulders settling without speaking.`;

      const reactionCutSpec: CutAnimationSpec = {
        cutId: clipId,
        title: `Scene ${pad3} · ${shortLabel} Silent Reaction Plate ${rIdx + 1}`,
        singleKeyframeRef: kfRef,
        actionPrompt: `Locked ${reelLens} ${reelScale.replace(/_/g, '-')} (${reelComp.replace(/_/g, '-')}) silent listening reaction plate on ${shortLabel} inside ${locName}. ${reactionFocus}`,
        spokenLine: null,
        speechMode: SpeechMode.NONE,
        voiceProfileId: voiceId,
        framingLens: `${reelLens} (${shortLabel} Listening Reaction)`,
        shotScale: reelScale,
        isInterior,
        canonicalRoomRef,
        canonicalPropRefs: canonicalProps.slice(0, 1),
        characterLookRefs: lookRef ? [lookRef] : [],
        propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
        frame0PlateRule: `Frame 0 matches ${setupId} framing and lighting identically for silent reaction cutaways.`,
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
            window: '0.0s-4.5s',
            phase: 'anticipation',
            instruction: `${shortLabel} holds attentive listening gaze with closed mouth and natural breath.`,
          },
          {
            window: '4.5s-10.5s',
            phase: 'real_time_action',
            instruction: reactionFocus,
          },
          {
            window: '10.5s-15.0s',
            phase: 'ma_hold',
            instruction: 'Still emotional listening hold for flexible 1/24s reaction trims.',
          },
        ],
        microActingNote: 'Zero lip movement; silent eyes, brow, and posture carry subtext.',
        recommendedCelCadence: CelCadence.TWOS_12IN24,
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
  const events: EdlEventSpec[] = [];
  let timelineCursor = 0;
  let masterCursor = 0;
  const reactionCursorBySpeaker = new Map<string, number>();

  const pushEdlEvent = (params: {
    beatId: string;
    sliceRole: EdlEventSpec['sliceRole'];
    clip: CoverageReelClipSpec;
    inSec: number;
    outSec: number;
    speakerId: string | null;
    speechMode: SpeechMode;
    spokenLine: string | null;
  }) => {
    const inSnapped = snapToFrame24(params.inSec);
    const outSnapped = snapToFrame24(params.outSec);
    const rawDur = snapToFrame24(Math.max(1 / 24, outSnapped - inSnapped));
    const isLipSync = params.speechMode === SpeechMode.ONSCREEN_LIP_SYNC;
    const tighten = isLipSync ? 1.0 : defaultTighten;
    const cadence = isLipSync ? CelCadence.ONES_24FPS : defaultCadence;
    const postDur = snapToFrame24(Math.max(1 / 24, rawDur / tighten));
    const tlIn = snapToFrame24(timelineCursor);
    const tlOut = snapToFrame24(tlIn + postDur);
    timelineCursor = tlOut;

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
      timelineInSec: tlIn,
      timelineOutSec: tlOut,
      speakerId: params.speakerId,
      speechMode: params.speechMode,
      spokenLine: params.spokenLine,
      motionTighten: tighten,
      celCadence: cadence,
    });
  };

  // Prepend opening Wide Master establishing slice if beat 0 jumps straight into dialogue
  const firstBeatIsAction =
    effectiveBeats.length > 0 && (!effectiveBeats[0].speakerId || !effectiveBeats[0].line);
  if (!firstBeatIsAction) {
    const estEnd = snapToFrame24(2.5);
    pushEdlEvent({
      beatId: `${prefix}-ESTABLISH`,
      sliceRole: 'master_establish',
      clip: masterClip,
      inSec: 0,
      outSec: estEnd,
      speakerId: null,
      speechMode: SpeechMode.NONE,
      spokenLine: null,
    });
    masterCursor = estEnd;
  }

  let spokenTurnCounter = 0;
  for (let bIdx = 0; bIdx < effectiveBeats.length; bIdx += 1) {
    const beat = effectiveBeats[bIdx];
    if (!beat.speakerId || !beat.line?.trim() || beat.speechMode === SpeechMode.NONE) {
      const sliceSpan = snapToFrame24(3.0);
      if (masterCursor + sliceSpan > 14.75) {
        masterCursor = 0;
      }
      const mIn = snapToFrame24(masterCursor);
      const mOut = snapToFrame24(mIn + sliceSpan);
      masterCursor = mOut;
      pushEdlEvent({
        beatId: beat.beatId,
        sliceRole: bIdx === 0 ? 'master_establish' : 'action_master',
        clip: masterClip,
        inSec: mIn,
        outSec: mOut,
        speakerId: null,
        speechMode: SpeechMode.NONE,
        spokenLine: null,
      });
      continue;
    }

    const slices = speakerSliceLookup.get(beat.beatId) ?? [];
    for (const sl of slices) {
      const reel = characterReels.find((r) => r.reelId === sl.reelId)!;
      const clip = reel.clips[sl.clipIndex];
      pushEdlEvent({
        beatId: beat.beatId,
        sliceRole: 'spoken_turn',
        clip,
        inSec: sl.inSec,
        outSec: sl.outSec,
        speakerId: beat.speakerId,
        speechMode: sl.speechMode,
        spokenLine: sl.spokenLine,
      });
    }

    spokenTurnCounter += 1;
    // Insert motivated 1/24s-aligned silent listener reaction cutaway on dramatic turns when 2+ speakers exist
    if (distinctSpeakers.length >= 2 && (spokenTurnCounter % 2 === 1 || bIdx === effectiveBeats.length - 1)) {
      const nextBeat = effectiveBeats[bIdx + 1];
      const listenerId =
        nextBeat?.speakerId && nextBeat.speakerId !== beat.speakerId
          ? nextBeat.speakerId
          : distinctSpeakers.find((id) => id !== beat.speakerId) ?? null;

      if (listenerId) {
        const listenerReel = characterReels.find((r) => r.speakerId === listenerId);
        const reactionClips =
          listenerReel?.clips.filter((c) => c.clipRole === 'listening_reaction') ?? [];
        if (reactionClips.length > 0) {
          const prevRxCursor = reactionCursorBySpeaker.get(listenerId) ?? 0.5;
          const rxClip = reactionClips[spokenTurnCounter % reactionClips.length];
          const rxDur = snapToFrame24(1.5); // 36 frames @ 24fps
          const rxIn = prevRxCursor + rxDur <= 14.5 ? snapToFrame24(prevRxCursor) : snapToFrame24(0.5);
          const rxOut = snapToFrame24(rxIn + rxDur);
          reactionCursorBySpeaker.set(listenerId, snapToFrame24(rxOut + 0.5));

          pushEdlEvent({
            beatId: `${beat.beatId}-RX`,
            sliceRole: 'listener_reaction',
            clip: rxClip,
            inSec: rxIn,
            outSec: rxOut,
            speakerId: listenerId,
            speechMode: SpeechMode.NONE,
            spokenLine: null,
          });
        }
      }
    }
  }

  const allReelClips: CoverageReelClipSpec[] = [
    ...wideMasterReel.clips,
    ...characterReels.flatMap((r) => r.clips),
  ];

  const edl: SceneEdlDocument = {
    version: '1.3.0',
    pipeline: 'Film Production Pipeline for Google AI Studio',
    planMode: 'COVERAGE_REELS',
    sceneNumber: scene.sceneNumber,
    slugline: scene.slugline,
    title: scene.title,
    fps: 24,
    resolution: '3840x2160',
    totalDurationSec: snapToFrame24(timelineCursor),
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
      })),
    })),
    events,
  };

  return {
    sceneNumber: scene.sceneNumber,
    planMode: 'COVERAGE_REELS',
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
  const tmpTarget = `${safeOutputPath.replace(/\.mp4$/i, '')}.tmp.mp4`;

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
