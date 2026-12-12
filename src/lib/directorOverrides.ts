// SPDX-License-Identifier: Apache-2.0
import {
  ALL_12_FILM_LANGUAGE_TRIGGER_IDS,
  type FilmLanguageTriggerId,
} from './filmLanguageTriggers';
import {
  CHARACTER_REFERENCE_BIBLE,
  type EditorialLens,
  type ScenePacingMode,
} from './movieBibleData';
import { ShotScale, SpeechMode } from './pipelineRules';
import type { ChronologicalSceneRoadmap } from './sceneAutoResolver';
import {
  CompositionType,
  SHOT_SCALE_LENS,
  type TheatricalCutDescriptor,
  type TheatricalCutRole,
} from './shotDecisionEngine';
import { parseJsonSafe } from '../utils/exportSafe';
import type { DialogueDeliveryType } from '../types/promptBubbles';
import { toWholeCutSeconds, toWholeTotalSeconds } from '../utils/rationalTime';

export { toWholeCutSeconds, toWholeTotalSeconds };

export const DIRECTOR_OVERRIDES_STORAGE_KEY = 'open_reel_flow_v2_director_overrides';

export type DirectorFramingPresetId =
  | 'WIDE_24MM'
  | 'MED_WIDE_28MM'
  | 'MED_35MM'
  | 'MCU_50MM'
  | 'CU_65MM'
  | 'INSERT_85MM'
  | 'CHAIR_FREE_POV_50MM';

export interface DirectorFramingPresetSpec {
  id: DirectorFramingPresetId;
  label: string;
  shotScale: ShotScale;
  lensMm: string;
  composition: CompositionType;
  role: TheatricalCutRole;
  isChairFreePov: boolean;
  isDrawingOrHandInsert: boolean;
}

export const DIRECTOR_FRAMING_PRESETS: ReadonlyArray<DirectorFramingPresetSpec> = [
  {
    id: 'WIDE_24MM',
    label: '24mm Wide Geography Master',
    shotScale: ShotScale.WIDE,
    lensMm: '24mm',
    composition: CompositionType.SHARED_DEPTH_FRAME,
    role: 'ESTABLISHING_MASTER',
    isChairFreePov: false,
    isDrawingOrHandInsert: false,
  },
  {
    id: 'MED_WIDE_28MM',
    label: '28mm Medium-Wide Staging',
    shotScale: ShotScale.MEDIUM_WIDE,
    lensMm: '28mm',
    composition: CompositionType.SHARED_DEPTH_FRAME,
    role: 'CHARACTER_ACTION',
    isChairFreePov: false,
    isDrawingOrHandInsert: false,
  },
  {
    id: 'MED_35MM',
    label: '35mm Medium Character Frame',
    shotScale: ShotScale.MEDIUM,
    lensMm: '35mm',
    composition: CompositionType.SINGLE,
    role: 'CHARACTER_ACTION',
    isChairFreePov: false,
    isDrawingOrHandInsert: false,
  },
  {
    id: 'MCU_50MM',
    label: '50mm Medium Close-Up Single',
    shotScale: ShotScale.MEDIUM_CLOSE,
    lensMm: '50mm',
    composition: CompositionType.SINGLE,
    role: 'SPOKEN_SINGLE',
    isChairFreePov: false,
    isDrawingOrHandInsert: false,
  },
  {
    id: 'CU_65MM',
    label: '65mm Intimate Close-Up',
    shotScale: ShotScale.CLOSE_UP,
    lensMm: '65mm',
    composition: CompositionType.SINGLE,
    role: 'LISTENER_REACTION',
    isChairFreePov: false,
    isDrawingOrHandInsert: false,
  },
  {
    id: 'INSERT_85MM',
    label: '85mm Tactile Object / Hand Insert',
    shotScale: ShotScale.EXTREME_CLOSE,
    lensMm: '85mm',
    composition: CompositionType.TACTILE_INSERT,
    role: 'TACTILE_PROP_INSERT',
    isChairFreePov: false,
    isDrawingOrHandInsert: true,
  },
  {
    id: 'CHAIR_FREE_POV_50MM',
    label: '50mm Chair-Free Eyeline POV Plate',
    shotScale: ShotScale.MEDIUM,
    lensMm: '50mm',
    composition: CompositionType.POV_EYELINE,
    role: 'POV_SIGHTLINE',
    isChairFreePov: true,
    isDrawingOrHandInsert: false,
  },
];

export function inferFramingPresetFromCut(cut: TheatricalCutDescriptor): DirectorFramingPresetId {
  if (cut.isChairFreePov || cut.composition === CompositionType.POV_EYELINE) {
    return 'CHAIR_FREE_POV_50MM';
  }
  if (
    cut.composition === CompositionType.TACTILE_INSERT ||
    cut.shotSize === ShotScale.EXTREME_CLOSE
  ) {
    return 'INSERT_85MM';
  }
  switch (cut.shotSize) {
    case ShotScale.WIDE:
      return 'WIDE_24MM';
    case ShotScale.MEDIUM_WIDE:
      return 'MED_WIDE_28MM';
    case ShotScale.MEDIUM:
      return 'MED_35MM';
    case ShotScale.MEDIUM_CLOSE:
      return 'MCU_50MM';
    case ShotScale.CLOSE_UP:
      return 'CU_65MM';
    default:
      return 'MCU_50MM';
  }
}

export function renumberDirectorCuts(
  sceneNumber: number,
  cuts: TheatricalCutDescriptor[],
): TheatricalCutDescriptor[] {
  const pad3 = String(sceneNumber).padStart(3, '0');
  return cuts.map((cut, index) => {
    const shotNumber = index + 1;
    const padShot = String(shotNumber).padStart(2, '0');
    return {
      ...cut,
      sceneNumber,
      cutId: `SC${pad3}_SH${padShot}`,
      shotNumber,
    };
  });
}

function clampEditorialDuration(rawSec: number): number {
  return toWholeCutSeconds(rawSec, 2, 13);
}

function resolveSpeakerIdFromHandle(
  characterHandle: `@${string}` | null,
  roadmap?: ChronologicalSceneRoadmap,
): string | null {
  if (!characterHandle) return null;
  if (roadmap) {
    const found = roadmap.characterIngredients.find((c) => c.handle === characterHandle);
    if (found) {
      return found.speakerId ?? found.characterKey ?? 'freddie';
    }
  }
  const lower = characterHandle.toLowerCase();
  if (lower.includes('freddie')) return 'freddie';
  if (lower.includes('flores_cat')) return 'cat';
  for (const [key, spec] of Object.entries(CHARACTER_REFERENCE_BIBLE)) {
    const token = key.split('_')[0];
    if (token && lower.includes(token)) {
      return spec.characterName.split(' ')[0].toLowerCase();
    }
  }
  return 'freddie';
}

export interface InsertDirectorShotParams {
  framingPreset: DirectorFramingPresetId;
  characterHandle: `@${string}` | null;
  roomRefOverride?: string | null;
  propRefHint?: string | null;
  triggerId?: FilmLanguageTriggerId;
  shotPurpose?: string;
  title?: string;
  actionText: string;
  speechMode: SpeechMode;
  deliveryType?: DialogueDeliveryType;
  dialogueOrVoLine?: string;
  speakerId?: string | null;
  editorialDurationSec?: number;
  totalDurationSec?: number | null;
  trackRole?: 'V1_PRIMARY' | 'V2_CUTAWAY';
  painterlyNonGibberishPrintLock?: boolean;
  roadmap?: ChronologicalSceneRoadmap;
  editorialLens?: EditorialLens;
  pacingMode?: ScenePacingMode;
  customFlowPromptText?: string | null;
}

export function appendDirectorShotToScene(
  sceneNumber: number,
  cuts: TheatricalCutDescriptor[],
  params: InsertDirectorShotParams,
): TheatricalCutDescriptor[] {
  return insertDirectorShotBelow(sceneNumber, cuts, Math.max(0, cuts.length - 1), params);
}

export function insertDirectorShotBelow(
  sceneNumber: number,
  cuts: TheatricalCutDescriptor[],
  afterShotIndex: number,
  params: InsertDirectorShotParams,
): TheatricalCutDescriptor[] {
  const preset =
    DIRECTOR_FRAMING_PRESETS.find((p) => p.id === params.framingPreset) ??
    DIRECTOR_FRAMING_PRESETS[3];
  const anchorCut =
    cuts[Math.max(0, Math.min(cuts.length - 1, afterShotIndex))] ?? cuts[0] ?? null;

  const isChairFree = preset.isChairFreePov;
  const charHandle = isChairFree ? null : params.characterHandle;
  const includeCharacter = Boolean(charHandle) && !isChairFree;
  const resolvedSpeaker =
    params.speakerId ??
    resolveSpeakerIdFromHandle(charHandle, params.roadmap) ??
    anchorCut?.primarySpeakerId ??
    (params.speechMode === SpeechMode.OFFSCREEN_VOICEOVER ? 'freddie' : null);

  const rawLine = (params.dialogueOrVoLine ?? '').trim();
  const isVo =
    (params.deliveryType === 'voiceover_vo' ||
      params.speechMode === SpeechMode.OFFSCREEN_VOICEOVER) &&
    rawLine.length > 0;
  const isVocalNonverbal =
    params.deliveryType === 'vocal_nonverbal' && rawLine.length > 0 && includeCharacter;
  const isLipSync =
    !isVo &&
    !isVocalNonverbal &&
    (params.deliveryType === 'onscreen' ||
      params.deliveryType === 'offscreen_os' ||
      params.speechMode === SpeechMode.ONSCREEN_LIP_SYNC) &&
    rawLine.length > 0 &&
    (includeCharacter || params.deliveryType === 'offscreen_os');

  const effectiveSpeechMode = isVo
    ? SpeechMode.OFFSCREEN_VOICEOVER
    : isVocalNonverbal || isLipSync
      ? SpeechMode.ONSCREEN_LIP_SYNC
      : SpeechMode.NONE;

  const triggerId: FilmLanguageTriggerId =
    params.triggerId && ALL_12_FILM_LANGUAGE_TRIGGER_IDS.includes(params.triggerId)
      ? params.triggerId
      : isVo
        ? 'STD_1_VO_ACTION_EXPANSION'
        : isLipSync
          ? 'STD_2_CONVERSATIONAL_GRAMMAR_SPLITTER'
          : preset.id === 'INSERT_85MM'
            ? 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG'
            : 'STD_7_SCRIPTED_SILENCE_MA_HOLD';

  const cleanPurpose =
    (params.shotPurpose ?? '').trim() ||
    (isVo
      ? 'DIRECTOR_MARKUP_VO_CLOSED_MOUTH_BEAT'
      : isLipSync
        ? 'DIRECTOR_MARKUP_DIALOGUE_COVERAGE'
        : preset.id === 'INSERT_85MM'
          ? 'DIRECTOR_MARKUP_TACTILE_INSERT'
          : 'DIRECTOR_MARKUP_CUSTOM_BEAT');

  const cleanAction =
    params.actionText.trim() ||
    'Holds natural 1981 posture inside the locked room geometry with grounded physical continuity.';

  const cleanTitle =
    (params.title ?? '').trim() || `${preset.label} — ${cleanPurpose.replace(/_/g, ' ')}`;

  const newCut: TheatricalCutDescriptor = {
    sceneNumber,
    cutId: 'TEMP_DIRECTOR_CUT',
    shotNumber: 1,
    legacyCutCode: `DM${String(afterShotIndex + 2).padStart(2, '0')}`,
    role: isVo
      ? 'CHARACTER_ACTION'
      : isLipSync
        ? 'SPOKEN_SINGLE'
        : preset.role,
    trackRole:
      params.trackRole ??
      (preset.id === 'INSERT_85MM' ? 'V2_CUTAWAY' : 'V1_PRIMARY'),
    title: cleanTitle,
    shotSize: preset.shotScale,
    lensMm: preset.lensMm || SHOT_SCALE_LENS[preset.shotScale] || '50mm',
    composition: preset.composition,
    editorialLens: params.editorialLens ?? anchorCut?.editorialLens ?? 'JUNO',
    scenePacingMode:
      params.pacingMode ?? anchorCut?.scenePacingMode ?? 'STANDARD_DIALOGUE',
    editorialDurationSec:
      params.totalDurationSec !== undefined && params.totalDurationSec !== null && params.editorialDurationSec === undefined
        ? clampEditorialDuration(toWholeTotalSeconds(params.totalDurationSec) - 2)
        : clampEditorialDuration(params.editorialDurationSec ?? 5),
    totalDurationSec:
      params.totalDurationSec !== undefined && params.totalDurationSec !== null && params.editorialDurationSec === undefined
        ? toWholeTotalSeconds(params.totalDurationSec)
        : clampEditorialDuration(params.editorialDurationSec ?? 5) + 2,
    primarySpeakerId: includeCharacter ? resolvedSpeaker : null,
    includeCharacterInFrame: includeCharacter,
    isChairFreePov: isChairFree,
    isDrawingOrHandInsert: preset.isDrawingOrHandInsert,
    roomRefOverride: params.roomRefOverride ?? anchorCut?.roomRefOverride ?? null,
    propRefHint: params.propRefHint ?? null,
    settleBeat0to2s: `Locked ${preset.lensMm} plane settles cleanly inside the current scene geometry.`,
    coreActionBeat2to13s: cleanAction,
    landingHold13to15s: `Holds composed frame stillness through the 1s lead-out hold for clean 24fps editorial trim handles.`,
    spokenLine: isLipSync || isVocalNonverbal ? rawLine : null,
    speechMode: effectiveSpeechMode,
    deliveryType: isVo
      ? 'voiceover_vo'
      : isVocalNonverbal
        ? 'vocal_nonverbal'
        : params.deliveryType === 'offscreen_os' && rawLine.length > 0
          ? 'offscreen_os'
          : isLipSync
            ? 'onscreen'
            : 'silent',
    screenplayBeatRef: `Director Markup Custom Cut (Scene ${String(sceneNumber).padStart(3, '0')})`,
    triggerId,
    shotPurpose: cleanPurpose,
    closedMouthOnVoiceover: isVo,
    voiceoverEditorialLine: isVo ? rawLine : null,
    voiceoverSpeakerId: isVo ? (resolvedSpeaker ?? 'freddie') : null,
    painterlyNonGibberishPrintLock: Boolean(params.painterlyNonGibberishPrintLock),
    eyelineLock: anchorCut?.eyelineLock ?? null,
    characterHandleOverride: includeCharacter ? charHandle : null,
    transitionLockNote: null,
    isDirectorOverride: true,
    customFlowPromptText:
      params.customFlowPromptText && params.customFlowPromptText.trim().length > 0
        ? params.customFlowPromptText.trim()
        : null,
  };

  const insertPos = Math.max(0, Math.min(cuts.length, afterShotIndex + 1));
  const next = [...cuts.slice(0, insertPos), newCut, ...cuts.slice(insertPos)];
  return renumberDirectorCuts(sceneNumber, next);
}

function splitProseInTwo(raw: string): [string, string] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return [
      'Initiates the first half of the physical beat in real-time motion.',
      'Completes the physical beat and settles into stillness.',
    ];
  }
  const sentences = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length >= 2) {
    const mid = Math.ceil(sentences.length / 2);
    return [sentences.slice(0, mid).join(' '), sentences.slice(mid).join(' ')];
  }

  const words = trimmed.split(/\s+/);
  if (words.length >= 8) {
    const midWord = Math.ceil(words.length / 2);
    return [words.slice(0, midWord).join(' '), words.slice(midWord).join(' ')];
  }

  return [
    `${trimmed} (Opening Beat)`,
    `Continues and lands the reaction from: ${trimmed}`,
  ];
}

export function splitDirectorShotBeat(
  sceneNumber: number,
  cuts: TheatricalCutDescriptor[],
  shotIndex: number,
): TheatricalCutDescriptor[] {
  if (shotIndex < 0 || shotIndex >= cuts.length) return cuts;
  const target = cuts[shotIndex];

  const halfDur = clampEditorialDuration(Math.max(2, Math.ceil(target.editorialDurationSec / 2 - 1e-9)));
  const [actA, actB] = splitProseInTwo(target.coreActionBeat2to13s);

  let spokenA: string | null = target.spokenLine;
  let spokenB: string | null = null;
  if (target.spokenLine) {
    const [spA, spB] = splitProseInTwo(target.spokenLine);
    spokenA = spA;
    spokenB = spB;
  }

  let voA: string | null = target.voiceoverEditorialLine ?? null;
  let voB: string | null = null;
  if (target.closedMouthOnVoiceover && target.voiceoverEditorialLine) {
    const [v1, v2] = splitProseInTwo(target.voiceoverEditorialLine);
    voA = v1;
    voB = v2;
  }

  const baseTitle = target.title.replace(/\s*\(Part\s+[AB12]\)\s*$/i, '').trim();

  const partA: TheatricalCutDescriptor = {
    ...target,
    title: `${baseTitle} (Part A)`,
    editorialDurationSec: halfDur,
    coreActionBeat2to13s: actA,
    spokenLine: spokenA,
    voiceoverEditorialLine: voA,
    dialogueLines: undefined,
    shotPurpose: `${target.shotPurpose ?? 'DIRECTOR_SPLIT_BEAT'} · PART_A`,
    isDirectorOverride: true,
  };

  const partBScale: ShotScale =
    target.shotSize === ShotScale.MEDIUM_WIDE
      ? ShotScale.MEDIUM_CLOSE
      : target.shotSize === ShotScale.MEDIUM_CLOSE
        ? ShotScale.CLOSE_UP
        : target.shotSize;

  const partBSpeechMode =
    target.speechMode === SpeechMode.ONSCREEN_LIP_SYNC && !spokenB
      ? SpeechMode.NONE
      : target.speechMode;
  const partBClosedVo = Boolean(target.closedMouthOnVoiceover && voB);

  const partB: TheatricalCutDescriptor = {
    ...target,
    title: `${baseTitle} (Part B)`,
    shotSize: partBScale,
    lensMm: SHOT_SCALE_LENS[partBScale] ?? target.lensMm,
    editorialDurationSec: halfDur,
    coreActionBeat2to13s: actB,
    spokenLine: spokenB,
    speechMode: partBSpeechMode,
    deliveryType: partBClosedVo
      ? 'voiceover_vo'
      : partBSpeechMode === SpeechMode.ONSCREEN_LIP_SYNC && spokenB
        ? (target.deliveryType === 'offscreen_os' ? 'offscreen_os' : 'onscreen')
        : 'silent',
    dialogueLines: undefined,
    voiceoverEditorialLine: voB,
    closedMouthOnVoiceover: partBClosedVo,
    shotPurpose: `${target.shotPurpose ?? 'DIRECTOR_SPLIT_BEAT'} · PART_B`,
    isDirectorOverride: true,
  };

  const next = [...cuts.slice(0, shotIndex), partA, partB, ...cuts.slice(shotIndex + 1)];
  return renumberDirectorCuts(sceneNumber, next);
}

export function changeDirectorShotFraming(
  sceneNumber: number,
  cuts: TheatricalCutDescriptor[],
  shotIndex: number,
  presetId: DirectorFramingPresetId,
): TheatricalCutDescriptor[] {
  if (shotIndex < 0 || shotIndex >= cuts.length) return cuts;
  const preset = DIRECTOR_FRAMING_PRESETS.find((p) => p.id === presetId);
  if (!preset) return cuts;

  const next = cuts.map((cut, idx): TheatricalCutDescriptor => {
    if (idx !== shotIndex) return cut;
    const clearHumanForPov = preset.isChairFreePov;
    const downgradedSpeechMode =
      clearHumanForPov && cut.speechMode === SpeechMode.ONSCREEN_LIP_SYNC
        ? SpeechMode.NONE
        : cut.speechMode;

    return {
      ...cut,
      shotSize: preset.shotScale,
      lensMm: preset.lensMm,
      composition: preset.composition,
      isChairFreePov: preset.isChairFreePov,
      isDrawingOrHandInsert: preset.isDrawingOrHandInsert,
      includeCharacterInFrame: clearHumanForPov ? false : cut.includeCharacterInFrame,
      primarySpeakerId: clearHumanForPov ? null : cut.primarySpeakerId,
      characterHandleOverride: clearHumanForPov ? null : cut.characterHandleOverride,
      speechMode: downgradedSpeechMode,
      spokenLine: downgradedSpeechMode === SpeechMode.NONE ? null : cut.spokenLine,
      deliveryType:
        downgradedSpeechMode === SpeechMode.NONE && !cut.closedMouthOnVoiceover
          ? 'silent'
          : cut.deliveryType,
      dialogueLines: downgradedSpeechMode === SpeechMode.NONE ? [] : cut.dialogueLines,
      isDirectorOverride: true,
    };
  });

  return renumberDirectorCuts(sceneNumber, next);
}

export interface EditDirectorShotPatch {
  title?: string;
  shotPurpose?: string;
  triggerId?: FilmLanguageTriggerId;
  actionText?: string;
  speechMode?: SpeechMode;
  deliveryType?: DialogueDeliveryType;
  dialogueOrVoLine?: string;
  editorialDurationSec?: number;
  totalDurationSec?: number | null;
  characterHandle?: `@${string}` | null;
  roomRefOverride?: string | null;
  propRefHint?: string | null;
  trackRole?: 'V1_PRIMARY' | 'V2_CUTAWAY';
  painterlyNonGibberishPrintLock?: boolean;
  roadmap?: ChronologicalSceneRoadmap;
  customFlowPromptText?: string | null;
}

export function editDirectorShotActionAndAudio(
  sceneNumber: number,
  cuts: TheatricalCutDescriptor[],
  shotIndex: number,
  patch: EditDirectorShotPatch,
): TheatricalCutDescriptor[] {
  if (shotIndex < 0 || shotIndex >= cuts.length) return cuts;

  const next = cuts.map((cut, idx): TheatricalCutDescriptor => {
    if (idx !== shotIndex) return cut;

    const updatedCharHandle =
      patch.characterHandle !== undefined ? patch.characterHandle : cut.characterHandleOverride;
    const includeCharacter =
      patch.characterHandle !== undefined
        ? Boolean(patch.characterHandle) && !cut.isChairFreePov
        : cut.includeCharacterInFrame;
    const resolvedSpeaker =
      patch.characterHandle !== undefined
        ? resolveSpeakerIdFromHandle(patch.characterHandle, patch.roadmap)
        : cut.primarySpeakerId;

    const nextSpeechMode = patch.speechMode ?? cut.speechMode;
    const requestedDelivery =
      patch.deliveryType !== undefined
        ? patch.deliveryType
        : patch.speechMode !== undefined
          ? undefined
          : cut.deliveryType;
    const existingLineText = (cut.dialogueLines?.[0]?.text ?? '').trim();
    const rawLine =
      patch.dialogueOrVoLine !== undefined
        ? patch.dialogueOrVoLine.trim()
        : nextSpeechMode === SpeechMode.OFFSCREEN_VOICEOVER || requestedDelivery === 'voiceover_vo'
          ? (cut.voiceoverEditorialLine ?? cut.spokenLine ?? existingLineText).trim()
          : (cut.spokenLine ?? existingLineText).trim();

    const isVo =
      (requestedDelivery === 'voiceover_vo' ||
        (!requestedDelivery && nextSpeechMode === SpeechMode.OFFSCREEN_VOICEOVER)) &&
      rawLine.length > 0;
    const isVocalNonverbal =
      requestedDelivery === 'vocal_nonverbal' && rawLine.length > 0 && includeCharacter;
    const isOffscreenOs = requestedDelivery === 'offscreen_os' && rawLine.length > 0;
    const isLipSync =
      !isVo &&
      !isVocalNonverbal &&
      !isOffscreenOs &&
      (requestedDelivery === 'onscreen' ||
        (!requestedDelivery && nextSpeechMode === SpeechMode.ONSCREEN_LIP_SYNC)) &&
      rawLine.length > 0 &&
      includeCharacter;

    const finalSpeechMode = isVo
      ? SpeechMode.OFFSCREEN_VOICEOVER
      : isVocalNonverbal || isOffscreenOs || isLipSync
        ? SpeechMode.ONSCREEN_LIP_SYNC
        : SpeechMode.NONE;

    const resolvedCutSec =
      patch.editorialDurationSec !== undefined
        ? clampEditorialDuration(patch.editorialDurationSec)
        : patch.totalDurationSec !== undefined && patch.totalDurationSec !== null
          ? clampEditorialDuration(toWholeTotalSeconds(patch.totalDurationSec) - 2)
          : cut.editorialDurationSec;
    const resolvedTotalSec =
      patch.totalDurationSec !== undefined &&
      patch.totalDurationSec !== null &&
      patch.editorialDurationSec === undefined
        ? toWholeTotalSeconds(patch.totalDurationSec)
        : resolvedCutSec + 2;

    const nextDeliveryType: DialogueDeliveryType = isVo
      ? 'voiceover_vo'
      : isVocalNonverbal
        ? 'vocal_nonverbal'
        : isOffscreenOs
          ? 'offscreen_os'
          : isLipSync
            ? 'onscreen'
            : 'silent';

    const preservedDialogueLines =
      nextDeliveryType !== 'silent' && cut.dialogueLines && cut.dialogueLines.length > 0
        ? cut.dialogueLines.map((line, lIdx) =>
            lIdx === 0
              ? {
                  ...line,
                  text: rawLine,
                  deliveryType: nextDeliveryType,
                }
              : line,
          )
        : undefined;

    return {
      ...cut,
      title: patch.title !== undefined && patch.title.trim() ? patch.title.trim() : cut.title,
      shotPurpose:
        patch.shotPurpose !== undefined && patch.shotPurpose.trim()
          ? patch.shotPurpose.trim()
          : cut.shotPurpose,
      triggerId: patch.triggerId ?? cut.triggerId,
      coreActionBeat2to13s:
        patch.actionText !== undefined && patch.actionText.trim()
          ? patch.actionText.trim()
          : cut.coreActionBeat2to13s,
      editorialDurationSec: resolvedCutSec,
      totalDurationSec: resolvedTotalSec,
      includeCharacterInFrame: includeCharacter,
      primarySpeakerId: includeCharacter ? resolvedSpeaker : null,
      characterHandleOverride: includeCharacter ? updatedCharHandle : null,
      roomRefOverride:
        patch.roomRefOverride !== undefined ? patch.roomRefOverride : cut.roomRefOverride,
      propRefHint: patch.propRefHint !== undefined ? patch.propRefHint : cut.propRefHint,
      trackRole: patch.trackRole ?? cut.trackRole,
      speechMode: finalSpeechMode,
      deliveryType: nextDeliveryType,
      dialogueLines: preservedDialogueLines,
      spokenLine: isLipSync || isVocalNonverbal || isOffscreenOs ? rawLine : null,
      closedMouthOnVoiceover: isVo,
      voiceoverEditorialLine: isVo ? rawLine : null,
      voiceoverSpeakerId: isVo
        ? (resolvedSpeaker ?? cut.voiceoverSpeakerId ?? 'freddie')
        : null,
      painterlyNonGibberishPrintLock:
        patch.painterlyNonGibberishPrintLock !== undefined
          ? patch.painterlyNonGibberishPrintLock
          : cut.painterlyNonGibberishPrintLock,
      customFlowPromptText:
        patch.customFlowPromptText !== undefined
          ? patch.customFlowPromptText && patch.customFlowPromptText.trim().length > 0
            ? patch.customFlowPromptText.trim()
            : null
          : (cut.customFlowPromptText ?? null),
      isDirectorOverride: true,
    };
  });

  return renumberDirectorCuts(sceneNumber, next);
}

export function moveDirectorShot(
  sceneNumber: number,
  cuts: TheatricalCutDescriptor[],
  shotIndex: number,
  direction: 'UP' | 'DOWN',
): TheatricalCutDescriptor[] {
  const targetIdx = direction === 'UP' ? shotIndex - 1 : shotIndex + 1;
  if (shotIndex < 0 || shotIndex >= cuts.length || targetIdx < 0 || targetIdx >= cuts.length) {
    return cuts;
  }
  const copy = [...cuts];
  const [item] = copy.splice(shotIndex, 1);
  copy.splice(targetIdx, 0, { ...item, isDirectorOverride: true });
  return renumberDirectorCuts(sceneNumber, copy);
}

export function deleteDirectorShot(
  sceneNumber: number,
  cuts: TheatricalCutDescriptor[],
  shotIndex: number,
): TheatricalCutDescriptor[] {
  if (cuts.length <= 1 || shotIndex < 0 || shotIndex >= cuts.length) {
    return cuts;
  }
  const next = cuts.filter((_, idx) => idx !== shotIndex);
  return renumberDirectorCuts(sceneNumber, next);
}

const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const VALID_SHOT_SCALES = new Set<string>(Object.values(ShotScale));
const VALID_COMPOSITIONS = new Set<string>(Object.values(CompositionType));
const VALID_SPEECH_MODES = new Set<string>(Object.values(SpeechMode));

function sanitizeStoredDirectorCut(
  sceneNum: number,
  candidate: unknown,
): TheatricalCutDescriptor | null {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return null;
  }
  const raw = candidate as Record<string, unknown>;
  if (
    typeof raw.title !== 'string' ||
    !raw.title.trim() ||
    typeof raw.coreActionBeat2to13s !== 'string' ||
    !raw.coreActionBeat2to13s.trim() ||
    typeof raw.shotSize !== 'string' ||
    !VALID_SHOT_SCALES.has(raw.shotSize) ||
    typeof raw.composition !== 'string' ||
    !VALID_COMPOSITIONS.has(raw.composition) ||
    typeof raw.speechMode !== 'string' ||
    !VALID_SPEECH_MODES.has(raw.speechMode)
  ) {
    return null;
  }

  const shotSize = raw.shotSize as ShotScale;
  const composition = raw.composition as CompositionType;
  const speechMode = raw.speechMode as SpeechMode;
  const lensMm =
    typeof raw.lensMm === 'string' && /^\d+mm$/.test(raw.lensMm)
      ? raw.lensMm
      : (SHOT_SCALE_LENS[shotSize] ?? '50mm');

  return {
    sceneNumber: sceneNum,
    cutId: typeof raw.cutId === 'string' ? raw.cutId : 'TEMP_CUT',
    shotNumber: typeof raw.shotNumber === 'number' ? raw.shotNumber : 1,
    legacyCutCode: typeof raw.legacyCutCode === 'string' ? raw.legacyCutCode : 'DM01',
    role:
      typeof raw.role === 'string' && raw.role.trim()
        ? (raw.role as TheatricalCutRole)
        : 'CHARACTER_ACTION',
    trackRole: raw.trackRole === 'V2_CUTAWAY' ? 'V2_CUTAWAY' : 'V1_PRIMARY',
    title: raw.title.trim(),
    shotSize,
    lensMm,
    composition,
    editorialLens:
      raw.editorialLens === 'GRAVE_OF_THE_FIREFLIES' ? 'GRAVE_OF_THE_FIREFLIES' : 'JUNO',
    scenePacingMode:
      raw.scenePacingMode === 'CRISIS_MONTAGE' || raw.scenePacingMode === 'CONTEMPLATIVE_HOLD'
        ? raw.scenePacingMode
        : 'STANDARD_DIALOGUE',
    editorialDurationSec: clampEditorialDuration(
      typeof raw.editorialDurationSec === 'number' ? raw.editorialDurationSec : 5,
    ),
    totalDurationSec:
      typeof raw.totalDurationSec === 'number'
        ? toWholeTotalSeconds(raw.totalDurationSec)
        : clampEditorialDuration(
            typeof raw.editorialDurationSec === 'number' ? raw.editorialDurationSec : 5,
          ) + 2,
    primarySpeakerId: typeof raw.primarySpeakerId === 'string' ? raw.primarySpeakerId : null,
    includeCharacterInFrame: Boolean(raw.includeCharacterInFrame),
    isChairFreePov: Boolean(raw.isChairFreePov),
    isDrawingOrHandInsert: Boolean(raw.isDrawingOrHandInsert),
    roomRefOverride: typeof raw.roomRefOverride === 'string' ? raw.roomRefOverride : null,
    propRefHint: typeof raw.propRefHint === 'string' ? raw.propRefHint : null,
    settleBeat0to2s:
      typeof raw.settleBeat0to2s === 'string' && raw.settleBeat0to2s.trim()
        ? raw.settleBeat0to2s.trim()
        : `Locked ${lensMm} plane settles cleanly inside the current scene geometry.`,
    coreActionBeat2to13s: raw.coreActionBeat2to13s.trim(),
    landingHold13to15s:
      typeof raw.landingHold13to15s === 'string' && raw.landingHold13to15s.trim()
        ? raw.landingHold13to15s.trim()
        : 'Holds composed frame stillness through the 1s lead-out hold for clean 24fps editorial trim handles.',
    spokenLine: typeof raw.spokenLine === 'string' ? raw.spokenLine : null,
    speechMode,
    screenplayBeatRef:
      typeof raw.screenplayBeatRef === 'string'
        ? raw.screenplayBeatRef
        : `Scene ${String(sceneNum).padStart(3, '0')} Override`,
    triggerId:
      typeof raw.triggerId === 'string' &&
      ALL_12_FILM_LANGUAGE_TRIGGER_IDS.includes(raw.triggerId as FilmLanguageTriggerId)
        ? (raw.triggerId as FilmLanguageTriggerId)
        : 'STD_1_VO_ACTION_EXPANSION',
    shotPurpose:
      typeof raw.shotPurpose === 'string' && raw.shotPurpose.trim()
        ? raw.shotPurpose.trim()
        : 'DIRECTOR_MARKUP_CUSTOM_BEAT',
    closedMouthOnVoiceover: Boolean(raw.closedMouthOnVoiceover),
    voiceoverEditorialLine:
      typeof raw.voiceoverEditorialLine === 'string' ? raw.voiceoverEditorialLine : null,
    voiceoverSpeakerId:
      typeof raw.voiceoverSpeakerId === 'string' ? raw.voiceoverSpeakerId : null,
    painterlyNonGibberishPrintLock: Boolean(raw.painterlyNonGibberishPrintLock),
    eyelineLock:
      raw.eyelineLock === 'looking screen-left' || raw.eyelineLock === 'looking screen-right'
        ? raw.eyelineLock
        : null,
    characterHandleOverride:
      typeof raw.characterHandleOverride === 'string' &&
      raw.characterHandleOverride.startsWith('@')
        ? (raw.characterHandleOverride as `@${string}`)
        : null,
    transitionLockNote:
      typeof raw.transitionLockNote === 'string' ? raw.transitionLockNote : null,
    isDirectorOverride: Boolean(raw.isDirectorOverride ?? true),
    customFlowPromptText:
      typeof raw.customFlowPromptText === 'string' && raw.customFlowPromptText.trim().length > 0
        ? raw.customFlowPromptText.trim()
        : null,
    deliveryType:
      raw.deliveryType === 'onscreen' ||
      raw.deliveryType === 'offscreen_os' ||
      raw.deliveryType === 'voiceover_vo' ||
      raw.deliveryType === 'vocal_nonverbal' ||
      raw.deliveryType === 'silent'
        ? raw.deliveryType
        : undefined,
    dialogueParenthetical:
      typeof raw.dialogueParenthetical === 'string' ? raw.dialogueParenthetical : null,
  };
}

export function sanitizeDirectorOverridesMap(
  candidate: unknown,
  maxSceneNumber = 999,
): Record<number, TheatricalCutDescriptor[]> {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return {};
  const out: Record<number, TheatricalCutDescriptor[]> = {};
  for (const [key, arr] of Object.entries(candidate as Record<string, unknown>)) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) continue;
    const num = Number(key);
    if (
      Number.isInteger(num) &&
      num >= 1 &&
      num <= maxSceneNumber &&
      Array.isArray(arr) &&
      arr.length > 0
    ) {
      const validCuts = arr
        .map((item) => sanitizeStoredDirectorCut(num, item))
        .filter((c): c is TheatricalCutDescriptor => c !== null);
      if (validCuts.length > 0) {
        out[num] = renumberDirectorCuts(num, validCuts);
      }
    }
  }
  return out;
}

export function loadDirectorOverridesFromStorage(
  storage?: Pick<Storage, 'getItem'>,
): Record<number, TheatricalCutDescriptor[]> {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return {};
    const raw = store.getItem(DIRECTOR_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = parseJsonSafe<unknown>(raw);
    return sanitizeDirectorOverridesMap(parsed, 999);
  } catch {
    return {};
  }
}

export function saveDirectorOverridesToStorage(
  overridesByScene: Record<number, TheatricalCutDescriptor[]>,
  storage?: Pick<Storage, 'setItem' | 'removeItem'>,
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return;
    const keys = Object.keys(overridesByScene);
    if (keys.length === 0) {
      store.removeItem(DIRECTOR_OVERRIDES_STORAGE_KEY);
      return;
    }
    store.setItem(DIRECTOR_OVERRIDES_STORAGE_KEY, JSON.stringify(overridesByScene));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function resetSceneDirectorOverrides(
  overridesByScene: Record<number, TheatricalCutDescriptor[]>,
  sceneNumber: number,
): Record<number, TheatricalCutDescriptor[]> {
  const next = { ...overridesByScene };
  delete next[sceneNumber];
  return next;
}
