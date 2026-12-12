// SPDX-License-Identifier: Apache-2.0
/**
 * Pure Zero-I/O `craft-time` + `craft-timeline` Layer L2 Engine
 * Follows `storytold/craft-libs` (`craft-time` + `craft-timeline`) and `storytold/filmcraft` interchange specs.
 *
 * Implements:
 * 1. Exact integer frame timebase helpers (24fps and 23.976fps) + SMPTE 01:00:00:00 timecode math with 0 drift.
 * 2. Shared `InterchangeProject` intermediate representation with Primary Mezzanine / OCF Fallback / Unshot Slug resolution.
 * 3. Final Cut Pro 7 XML (`serializeFcp7Xmeml`, <xmeml version="4">) with full Premiere & FilmCraft samplecharacteristics.
 * 4. OpenTimelineIO (`serializeOtioJson`, .otio) with Box2d.1 available_image_bounds (3840x2160) per FilmCraft #3256.
 * 5. Avid Log Exchange (`serializeAvidAle`, .ale) + CMX 3600 EDL (`serializeCmx3600Edl`, .edl).
 * 6. Avid ScriptSync & FilmCraft 0.21 Lined Script (`serializeAvidFilmCraftLinedScriptTxt`, .txt) with Courier column indentations.
 */

import type { CompiledFlowShot, CompiledSceneFlowPackage } from './googleFlowCompiler';
import type { ScreenplaySceneSpec } from './movieBibleData';
import type { ProjectPack } from '../types/projectPack';
import { escapeXml } from '../utils/exportSafe';
import { buildSceneDocumentFromBibleSpec } from './scriptcraft/scriptDoc';
import { paginateSingleScene } from './scriptcraft/scriptLayout';

export type InterchangeFps = 24 | 23.976;

export interface TimebaseSpec {
  fps: InterchangeFps;
  timebase: 24;
  ntsc: boolean;
  rateNumerator: number;
  rateDenominator: number;
  displayFormat: 'NDF';
}

export function getTimebaseSpec(fps: InterchangeFps = 24): TimebaseSpec {
  if (Math.abs(fps - 23.976) < 0.01) {
    return {
      fps: 23.976,
      timebase: 24,
      ntsc: true,
      rateNumerator: 24000,
      rateDenominator: 1001,
      displayFormat: 'NDF',
    };
  }
  return {
    fps: 24,
    timebase: 24,
    ntsc: false,
    rateNumerator: 24,
    rateDenominator: 1,
    displayFormat: 'NDF',
  };
}

/**
 * Formats an integer frame offset into exact SMPTE HH:MM:SS:FF non-drop frame timecode.
 * Standard start hour 1 = 86,400 frames (01:00:00:00) with zero floating-point accumulation.
 */
export function framesToSmpteTimecode(
  frameIndex: number,
  _fps: InterchangeFps = 24,
  startHour = 1,
): string {
  const tb = 24;
  const baseOffset = startHour * 3600 * tb;
  const totalFrames = Math.max(0, Math.round(frameIndex) + baseOffset);

  const ff = totalFrames % tb;
  const totalSeconds = Math.floor(totalFrames / tb);
  const ss = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mm = totalMinutes % 60;
  const hh = Math.floor(totalMinutes / 60);

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

/**
 * Parses an exact SMPTE HH:MM:SS:FF timecode into integer frame index relative to startHour.
 */
export function smpteTimecodeToFrames(
  timecode: string,
  _fps: InterchangeFps = 24,
  startHour = 1,
): number {
  const parts = timecode.split(':').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) {
    return 0;
  }
  const [hh, mm, ss, ff] = parts;
  const totalFrames = hh * 3600 * 24 + mm * 60 * 24 + ss * 24 + ff;
  const baseOffset = startHour * 3600 * 24;
  return totalFrames - baseOffset;
}

import type { TwoShotNaturalTransitionBridge } from './stagecraft/stageTypes';

export type MediaTier =
  | 'MEZZANINE'
  | 'OCF_DAILY'
  | 'APPROVED_FRAME0_ANIMATIC_STILL'
  | 'UNSHOT_SLUG';

export interface ShotMediaResolution {
  shotId: string;
  tier: MediaTier;
  takeLabel: string;
  fileName: string;
  relPathFromTurnover: string;
  fileUri: string;
  width: number;
  height: number;
  durationFrames: number;
  inFrame: number;
  outFrame: number;
  isCircled: boolean;
}

export interface ImportExportReport {
  totalShots: number;
  mezzanineCount: number;
  ocfFallbackCount: number;
  approvedFrame0Count: number;
  unshotSlugCount: number;
  bridgedTransitionCount: number;
  fps: InterchangeFps;
  warnings: string[];
  totalFrames: number;
  totalDurationSec: number;
  startTimecode: string;
  endTimecode: string;
}

export interface InterchangeClip {
  index: number;
  shotId: string;
  bridgedArrivalShotId?: string;
  naturalThresholdPortalLabel?: string;
  thresholdCrossOffsetFrames?: number;
  sceneCode: string;
  sceneNumber: number;
  shotNumber: number;
  title: string;
  lensMm: number;
  shotScaleLabel: string;
  compositionLabel: string;
  trackRole: 'V1' | 'V2';
  deliveryType: 'onscreen' | 'offscreen_os' | 'voiceover_vo' | 'vocal_nonverbal' | 'none';
  actionSummary: string;
  dialogueLine: string;
  dryDialogueStemFileName?: string;
  dryDialogueStemRelPath?: string;
  castLabels: string[];
  propHandles: string[];
  resolution: ShotMediaResolution;
  recordStartFrame: number;
  recordEndFrame: number;
  recordDurationFrames: number;
  recordStartTimecode: string;
  recordEndTimecode: string;
  sourceInFrame: number;
  sourceOutFrame: number;
  sourceDurationFrames: number;
  sourceStartTimecode: string;
  sourceEndTimecode: string;
}

export interface PostMusicEditorialCue {
  cueId: string;
  title: string;
  canonicalRelPath: string;
  durationFrames?: number;
}

export interface InterchangeProject {
  projectTitle: string;
  sequenceId: string;
  sequenceName: string;
  sceneCode: string;
  sceneNumber: number;
  slugline: string;
  timebase: TimebaseSpec;
  width: number;
  height: number;
  timelineStartFrame: number;
  timelineEndFrame: number;
  totalDurationFrames: number;
  startTimecode: string;
  endTimecode: string;
  clips: InterchangeClip[];
  postMusicStems?: PostMusicEditorialCue[];
  report: ImportExportReport;
}

export interface BuildInterchangeProjectOptions {
  fps?: InterchangeFps;
  allowOcfFallback?: boolean;
  allowFrame0AnimaticFallback?: boolean;
  startHour?: number;
  projectTitle?: string;
  circleTakesByShotId?: Record<string, string>;
  mezzanineFilesByShotId?: Record<string, string>;
  ocfFilesByShotId?: Record<string, string>;
  approvedFrame0FilesByShotId?: Record<string, string>;
  dryDialogueFilesByShotId?: Record<string, string>;
  postMusicStems?: readonly PostMusicEditorialCue[];
  twoShotBridgesByDepartureShotId?: Record<string, TwoShotNaturalTransitionBridge>;
  customWidth?: number;
  customHeight?: number;
}

/**
 * Resolves media tier and relative POSIX paths from `08_TURNOVER/Timelines/`:
 * 1. PRIMARY: 05_EDITORIAL_MEZZANINE/SC<NNN>/<file>
 * 2. FALLBACK 1: 03_OCF_DAILIES/SC<NNN>/<file>
 * 3. FALLBACK 2: 02_STAGE_REFS/SC<NNN>/<file> (APPROVED_FRAME0_ANIMATIC_STILL)
 * 4. UNSHOT_SLUG: Exact planned duration frame count gap
 */
export function resolveShotMedia(params: {
  sceneCode: string;
  shotId: string;
  durationFrames: number;
  allowOcfFallback?: boolean;
  allowFrame0AnimaticFallback?: boolean;
  isApprovedFrame0Shot?: boolean;
  circleTakesByShotId?: Record<string, string>;
  mezzanineFilesByShotId?: Record<string, string>;
  ocfFilesByShotId?: Record<string, string>;
  approvedFrame0FilesByShotId?: Record<string, string>;
  width?: number;
  height?: number;
}): ShotMediaResolution {
  const {
    sceneCode,
    shotId,
    durationFrames,
    allowOcfFallback = true,
    allowFrame0AnimaticFallback = false,
    isApprovedFrame0Shot = false,
    circleTakesByShotId = {},
    mezzanineFilesByShotId = {},
    ocfFilesByShotId = {},
    approvedFrame0FilesByShotId = {},
    width = 3840,
    height = 2160,
  } = params;

  const take = circleTakesByShotId[shotId] ?? 'T01';
  const cleanTake = take.replace(/^★/, '');
  const isCircled = Boolean(circleTakesByShotId[shotId]?.startsWith('★') || !circleTakesByShotId[shotId]);
  const takeLabel = isCircled ? `★${cleanTake}` : cleanTake;

  // 1. PRIMARY MEZZANINE
  const mezName = mezzanineFilesByShotId[shotId];
  if (mezName) {
    const fileName = mezName;
    const relPath = `../../05_EDITORIAL_MEZZANINE/${sceneCode}/${fileName}`;
    return {
      shotId,
      tier: 'MEZZANINE',
      takeLabel,
      fileName,
      relPathFromTurnover: relPath,
      fileUri: `file://localhost/${relPath.replace(/^\.\.\/\.\.\//, '')}`,
      width,
      height,
      durationFrames,
      inFrame: 0,
      outFrame: durationFrames,
      isCircled,
    };
  }

  // 2. FALLBACK OCF DAILY
  const ocfName = ocfFilesByShotId[shotId];
  if (allowOcfFallback && ocfName) {
    const fileName = ocfName;
    const relPath = `../../03_OCF_DAILIES/${sceneCode}/${fileName}`;
    return {
      shotId,
      tier: 'OCF_DAILY',
      takeLabel,
      fileName,
      relPathFromTurnover: relPath,
      fileUri: `file://localhost/${relPath.replace(/^\.\.\/\.\.\//, '')}`,
      width,
      height,
      durationFrames,
      inFrame: 0,
      outFrame: durationFrames,
      isCircled,
    };
  }

  // 3. APPROVED FRAME-0 ANIMATIC STILL
  const frame0Name =
    approvedFrame0FilesByShotId[shotId] ??
    (isApprovedFrame0Shot ? `${shotId}_StageRef.png` : undefined);
  if (allowFrame0AnimaticFallback && frame0Name) {
    const fileName = frame0Name;
    const relPath = `../../02_STAGE_REFS/${sceneCode}/${fileName}`;
    return {
      shotId,
      tier: 'APPROVED_FRAME0_ANIMATIC_STILL',
      takeLabel,
      fileName,
      relPathFromTurnover: relPath,
      fileUri: `file://localhost/${relPath.replace(/^\.\.\/\.\.\//, '')}`,
      width,
      height,
      durationFrames,
      inFrame: 0,
      outFrame: durationFrames,
      isCircled,
    };
  }

  // 4. OFFLINE UNSHOT SLUG
  const slugFileName = `${shotId}_${cleanTake}_UNSHOT_SLUG.mov`;
  const slugRelPath = `../../05_EDITORIAL_MEZZANINE/${sceneCode}/${slugFileName}`;
  return {
    shotId,
    tier: 'UNSHOT_SLUG',
    takeLabel,
    fileName: slugFileName,
    relPathFromTurnover: slugRelPath,
    fileUri: `file://localhost/${slugRelPath.replace(/^\.\.\/\.\.\//, '')}`,
    width,
    height,
    durationFrames,
    inFrame: 0,
    outFrame: durationFrames,
    isCircled,
  };
}

/**
 * Builds the pure intermediate `InterchangeProject` representation for a scene package
 * without performing any disk I/O. Merges consecutive intra-scene 2-shot threshold bridges
 * into a single frame-exact combined clip span so frames are never double-counted.
 */
export function buildInterchangeProject(
  scenePackage: CompiledSceneFlowPackage,
  options: BuildInterchangeProjectOptions = {},
): InterchangeProject {
  const fps = options.fps ?? 24;
  const timebase = getTimebaseSpec(fps);
  const allowOcfFallback = options.allowOcfFallback ?? true;
  const allowFrame0AnimaticFallback =
    options.allowFrame0AnimaticFallback ?? Boolean(options.approvedFrame0FilesByShotId);
  const startHour = options.startHour ?? 1;
  const projectTitle = options.projectTitle ?? 'The Me Inside of Me';
  const width = options.customWidth ?? 3840;
  const height = options.customHeight ?? 2160;

  const sceneCode = scenePackage.sceneCode;
  const sequenceId = `seq-${sceneCode.toLowerCase()}-assembly`;
  const sequenceName = `${sceneCode}_${scenePackage.slugline.replace(/[^A-Za-z0-9_-]+/g, '_')}_Assembly`;

  let timelineCursor = 0;
  let mezzanineCount = 0;
  let ocfFallbackCount = 0;
  let approvedFrame0Count = 0;
  let unshotSlugCount = 0;
  let bridgedTransitionCount = 0;
  const warnings: string[] = [];

  const clips: InterchangeClip[] = [];
  const shots = scenePackage.shots;

  for (let i = 0; i < shots.length; i += 1) {
    const shot = shots[i]!;
    const rawDur = shot.editorialDurationSec ?? 4.0;
    const depFrames = Math.max(24, Math.round(rawDur * 24));

    const explicitBridge =
      options.twoShotBridgesByDepartureShotId?.[shot.shotId] ??
      (shot.transitionBridgeRole === 'departure' ? shot.transitionBridge ?? undefined : undefined);

    const nextShot = shots[i + 1];
    const isConsecutiveIntraSceneBridge = Boolean(
      explicitBridge &&
        nextShot &&
        explicitBridge.departureShotId === shot.shotId &&
        explicitBridge.arrivalShotId === nextShot.shotId,
    );

    const arrFrames =
      isConsecutiveIntraSceneBridge && nextShot
        ? Math.max(24, Math.round((nextShot.editorialDurationSec ?? 4.0) * 24))
        : 0;
    const durationFrames = depFrames + arrFrames;

    const isApprovedFrame0Shot =
      shot.stageFrameTier === 'approved_2d_keyframe' ||
      Boolean(options.approvedFrame0FilesByShotId?.[shot.shotId]);

    const resolution = resolveShotMedia({
      sceneCode,
      shotId: shot.shotId,
      durationFrames,
      allowOcfFallback,
      allowFrame0AnimaticFallback,
      isApprovedFrame0Shot,
      circleTakesByShotId: options.circleTakesByShotId,
      mezzanineFilesByShotId: options.mezzanineFilesByShotId,
      ocfFilesByShotId: options.ocfFilesByShotId,
      approvedFrame0FilesByShotId: options.approvedFrame0FilesByShotId,
      width,
      height,
    });

    if (resolution.tier === 'MEZZANINE') {
      mezzanineCount += 1;
    } else if (resolution.tier === 'OCF_DAILY') {
      ocfFallbackCount += 1;
      warnings.push(`${shot.shotId}: Mezzanine missing; falling back to 03_OCF_DAILIES (${resolution.fileName})`);
    } else if (resolution.tier === 'APPROVED_FRAME0_ANIMATIC_STILL') {
      approvedFrame0Count += 1;
      warnings.push(`${shot.shotId}: Using Approved Frame-0 Animatic Still (${resolution.fileName})`);
    } else {
      unshotSlugCount += 1;
      warnings.push(`${shot.shotId}: Unshot setup; generated offline slug gap (${durationFrames} frames)`);
    }

    if (isConsecutiveIntraSceneBridge) {
      bridgedTransitionCount += 1;
    }

    const recordStartFrame = timelineCursor;
    const recordEndFrame = timelineCursor + durationFrames;
    timelineCursor = recordEndFrame;

    const sourceInFrame = 0;
    const sourceOutFrame = durationFrames;

    const recordStartTimecode = framesToSmpteTimecode(recordStartFrame, fps, startHour);
    const recordEndTimecode = framesToSmpteTimecode(recordEndFrame, fps, startHour);
    const sourceStartTimecode = framesToSmpteTimecode(sourceInFrame, fps, 0);
    const sourceEndTimecode = framesToSmpteTimecode(sourceOutFrame, fps, 0);

    const castLabels: string[] = [];
    const collectCastAndProps = (s: CompiledFlowShot, propAcc: string[]) => {
      const primaryCharName = s.characterIngredient?.label.split('—')[0]?.trim();
      if (primaryCharName && !castLabels.includes(primaryCharName)) {
        castLabels.push(primaryCharName);
      }
      if (s.speakerDisplayName && !castLabels.includes(s.speakerDisplayName)) {
        castLabels.push(s.speakerDisplayName);
      }
      for (const slot of s.flowReferenceSlots) {
        if (slot.slotRole.startsWith('character_') && slot.label && !castLabels.includes(slot.label)) {
          castLabels.push(slot.label);
        }
        if ((slot.slotRole.includes('prop') || slot.slotRole.includes('vehicle')) && slot.handle && !propAcc.includes(slot.handle)) {
          propAcc.push(slot.handle);
        }
      }
    };

    const propHandles: string[] = [];
    collectCastAndProps(shot, propHandles);
    if (isConsecutiveIntraSceneBridge && nextShot) {
      collectCastAndProps(nextShot, propHandles);
    }

    const extractCleanAction = (s: CompiledFlowShot) =>
      (
        s.stagingGuide?.charactersAndPropsLine ||
        s.slots?.actionLine ||
        s.plainDirectionPrompt ||
        s.title
      )
        .replace(/^ACTION:\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim();

    const actionSummary =
      isConsecutiveIntraSceneBridge && nextShot && explicitBridge
        ? `${extractCleanAction(shot)} -> [${explicitBridge.naturalThresholdPortalLabel}] -> ${extractCleanAction(nextShot)}`
        : extractCleanAction(shot);

    const primaryDialogue = (
      shot.sanitizedSpokenDialogue ??
      shot.voiceoverEditorialLine ??
      ''
    ).trim();
    const arrivalDialogue =
      isConsecutiveIntraSceneBridge && nextShot
        ? (nextShot.sanitizedSpokenDialogue ?? nextShot.voiceoverEditorialLine ?? '').trim()
        : '';
    const dialogueLine = [primaryDialogue, arrivalDialogue].filter(Boolean).join(' / ');

    const resolvedDelivery = (
      shot.deliveryType !== 'silent' && shot.deliveryType
        ? shot.deliveryType
        : isConsecutiveIntraSceneBridge && nextShot && nextShot.deliveryType !== 'silent'
          ? nextShot.deliveryType
          : 'none'
    ) as 'onscreen' | 'offscreen_os' | 'voiceover_vo' | 'vocal_nonverbal' | 'none';

    const hasDryDialogueStem = resolvedDelivery !== 'none' && dialogueLine.length > 0;
    const dryStemLeaf =
      options.dryDialogueFilesByShotId?.[shot.shotId] ??
      (hasDryDialogueStem ? `${shot.shotId}_VO_DryBooth.wav` : undefined);
    const dryStemRelPath = dryStemLeaf
      ? `../../03_OCF_DAILIES/${sceneCode}/${dryStemLeaf}`
      : undefined;

    const resolvedLensMm =
      typeof shot.canonicalFocalMm === 'number' && Number.isFinite(shot.canonicalFocalMm)
        ? shot.canonicalFocalMm
        : Number.parseInt(String(shot.lensMm), 10) || 35;

    clips.push({
      index: clips.length,
      shotId: shot.shotId,
      bridgedArrivalShotId:
        isConsecutiveIntraSceneBridge && nextShot ? nextShot.shotId : undefined,
      naturalThresholdPortalLabel:
        isConsecutiveIntraSceneBridge && explicitBridge
          ? explicitBridge.naturalThresholdPortalLabel
          : undefined,
      thresholdCrossOffsetFrames: isConsecutiveIntraSceneBridge ? depFrames : undefined,
      sceneCode,
      sceneNumber: scenePackage.sceneNumber,
      shotNumber: shot.shotNumber,
      title:
        isConsecutiveIntraSceneBridge && nextShot
          ? `${shot.title} -> ${nextShot.title}`
          : shot.title,
      lensMm: resolvedLensMm,
      shotScaleLabel: shot.shotScaleLabel,
      compositionLabel: shot.compositionLabel,
      trackRole: (shot.trackRole === 'V2_CUTAWAY' ? 'V2' : 'V1') as 'V1' | 'V2',
      deliveryType: resolvedDelivery,
      actionSummary,
      dialogueLine,
      dryDialogueStemFileName: dryStemLeaf,
      dryDialogueStemRelPath: dryStemRelPath,
      castLabels,
      propHandles,
      resolution,
      recordStartFrame,
      recordEndFrame,
      recordDurationFrames: durationFrames,
      recordStartTimecode,
      recordEndTimecode,
      sourceInFrame,
      sourceOutFrame,
      sourceDurationFrames: durationFrames,
      sourceStartTimecode,
      sourceEndTimecode,
    });

    if (isConsecutiveIntraSceneBridge) {
      i += 1; // Skip merged arrival shot so frame spans are never double-counted
    }
  }

  const timelineStartFrame = 0;
  const timelineEndFrame = timelineCursor;
  const totalDurationFrames = timelineCursor;
  const totalDurationSec = Number((totalDurationFrames / 24).toFixed(4));
  const startTimecode = framesToSmpteTimecode(timelineStartFrame, fps, startHour);
  const endTimecode = framesToSmpteTimecode(timelineEndFrame, fps, startHour);

  const report: ImportExportReport = {
    totalShots: clips.length,
    mezzanineCount,
    ocfFallbackCount,
    approvedFrame0Count,
    unshotSlugCount,
    bridgedTransitionCount,
    fps,
    warnings,
    totalFrames: totalDurationFrames,
    totalDurationSec,
    startTimecode,
    endTimecode,
  };

  return {
    projectTitle,
    sequenceId,
    sequenceName,
    sceneCode,
    sceneNumber: scenePackage.sceneNumber,
    slugline: scenePackage.slugline,
    timebase,
    width,
    height,
    timelineStartFrame,
    timelineEndFrame,
    totalDurationFrames,
    startTimecode,
    endTimecode,
    clips,
    postMusicStems:
      options.postMusicStems && options.postMusicStems.length > 0
        ? [...options.postMusicStems]
        : undefined,
    report,
  };
}

/**
 * Extracts deterministic Premiere Pro / OTIO media-resolution maps directly from a `ProjectPack`:
 * - Prefers `05_EDITORIAL_MEZZANINE/SC<NNN>/SC<NNN>_SH<NN>_T<NN>_ProRes422[LT].mov` over `.m4v`/`.mp4` OCF dailies
 *   while preserving identical `SC<NNN>_SH<NN>_T<NN>` stems for zero-frame-slip online conform.
 * - Includes `02_STAGE_REFS` approved Frame-0 keyframes, isolated dry dialogue stems, and optional
 *   `04_POST_AUDIO/MUSIC_SCORE/` editorial cues (strictly for NLE bins, never emitted into Google Flow prompts).
 */
export function buildLedgerMediaMapsFromProject(
  project: ProjectPack,
): Pick<
  BuildInterchangeProjectOptions,
  | 'circleTakesByShotId'
  | 'mezzanineFilesByShotId'
  | 'ocfFilesByShotId'
  | 'approvedFrame0FilesByShotId'
  | 'dryDialogueFilesByShotId'
  | 'postMusicStems'
> {
  const circleTakesByShotId: Record<string, string> = {};
  const mezzanineFilesByShotId: Record<string, string> = {};
  const ocfFilesByShotId: Record<string, string> = {};
  const approvedFrame0FilesByShotId: Record<string, string> = {};
  const dryDialogueFilesByShotId: Record<string, string> = {};

  for (const [shotId, takes] of Object.entries(project.shotTakeLedger ?? {})) {
    if (!takes || takes.length === 0) continue;
    const winning = takes.find((t) => t.circled) ?? takes[takes.length - 1]!;
    const takeStr = `T${String(winning.take).padStart(2, '0')}`;
    circleTakesByShotId[shotId] = winning.circled ? `★${takeStr}` : takeStr;

    const ocfLeaf = winning.ocfRelPath?.split(/[/\\]/).pop();
    if (ocfLeaf) {
      ocfFilesByShotId[shotId] = ocfLeaf;
    }
    const mezLeaf = winning.mezzanineRelPath?.split(/[/\\]/).pop();
    if (mezLeaf) {
      mezzanineFilesByShotId[shotId] = mezLeaf;
    }
  }

  for (const [shotId, locked] of Object.entries(project.lockedStageShotsByShotId ?? {})) {
    if (locked.stageFrameTier === 'approved_2d_keyframe' || locked.startDocLink?.relPath) {
      const leaf =
        locked.startDocLink?.relPath.split(/[/\\]/).pop() ?? `${shotId}_StageRef.png`;
      approvedFrame0FilesByShotId[shotId] = leaf;
    }
  }

  const postMusicStems: PostMusicEditorialCue[] = [];
  for (const [key, stem] of Object.entries(
    project.editorialAssemblyRegistry?.postAudioStemsByKey ?? {},
  )) {
    const leaf = stem.canonicalRelPath.split(/[/\\]/).pop() ?? stem.originalFilename;
    if (
      (stem.kind === 'dry_dialogue_wav' || stem.kind === 'post_dialogue_dx_wav') &&
      stem.shotId
    ) {
      dryDialogueFilesByShotId[stem.shotId] = leaf;
    } else if (stem.kind === 'post_music_score_wav') {
      postMusicStems.push({
        cueId: key,
        title: stem.subjectSlug || leaf,
        canonicalRelPath: stem.canonicalRelPath,
        durationFrames: undefined,
      });
    }
  }

  return {
    circleTakesByShotId,
    mezzanineFilesByShotId,
    ocfFilesByShotId,
    approvedFrame0FilesByShotId,
    dryDialogueFilesByShotId,
    postMusicStems: postMusicStems.length > 0 ? postMusicStems : undefined,
  };
}

export interface BuildMultiSceneInterchangeOptions extends BuildInterchangeProjectOptions {
  scopeCode: string;
  sequenceName?: string;
  sluglineLabel?: string;
}

/**
 * Builds a continuous 24.000 fps multi-scene `InterchangeProject` for Act Reels
 * (`ACT_01_SC001-SC027` .. `ACT_03_SC095-SC135`) or the Full 135-Scene Feature Assembly,
 * preserving each shot's scene-specific `SC<NNN>` media paths and zero-frame-slip ProRes promotion.
 */
export function buildMultiSceneInterchangeProject(
  scenePackages: readonly CompiledSceneFlowPackage[],
  options: BuildMultiSceneInterchangeOptions,
): InterchangeProject {
  const fps = options.fps ?? 24;
  const timebase = getTimebaseSpec(fps);
  const startHour = options.startHour ?? 1;
  const projectTitle = options.projectTitle ?? 'The Me Inside of Me';
  const width = options.customWidth ?? 3840;
  const height = options.customHeight ?? 2160;

  let timelineCursor = 0;
  let mezzanineCount = 0;
  let ocfFallbackCount = 0;
  let approvedFrame0Count = 0;
  let unshotSlugCount = 0;
  let bridgedTransitionCount = 0;
  const warnings: string[] = [];
  const allClips: InterchangeClip[] = [];

  for (const scenePackage of scenePackages) {
    const single = buildInterchangeProject(scenePackage, {
      ...options,
      postMusicStems: undefined,
    });
    mezzanineCount += single.report.mezzanineCount;
    ocfFallbackCount += single.report.ocfFallbackCount;
    approvedFrame0Count += single.report.approvedFrame0Count;
    unshotSlugCount += single.report.unshotSlugCount;
    bridgedTransitionCount += single.report.bridgedTransitionCount;
    warnings.push(...single.report.warnings);

    for (const clip of single.clips) {
      const recordStartFrame = timelineCursor;
      const recordEndFrame = timelineCursor + clip.recordDurationFrames;
      timelineCursor = recordEndFrame;
      allClips.push({
        ...clip,
        index: allClips.length,
        recordStartFrame,
        recordEndFrame,
        recordStartTimecode: framesToSmpteTimecode(recordStartFrame, fps, startHour),
        recordEndTimecode: framesToSmpteTimecode(recordEndFrame, fps, startHour),
      });
    }
  }

  const totalDurationFrames = timelineCursor;
  const totalDurationSec = Number((totalDurationFrames / 24).toFixed(4));
  const startTimecode = framesToSmpteTimecode(0, fps, startHour);
  const endTimecode = framesToSmpteTimecode(totalDurationFrames, fps, startHour);
  const firstSceneNumber = scenePackages[0]?.sceneNumber ?? 1;
  const sequenceName =
    options.sequenceName ?? `${options.scopeCode}_Premiere_24fps`;

  return {
    projectTitle,
    sequenceId: `seq-${options.scopeCode.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`,
    sequenceName,
    sceneCode: options.scopeCode,
    sceneNumber: firstSceneNumber,
    slugline:
      options.sluglineLabel ??
      `${scenePackages.length} Scenes (${scenePackages[0]?.sceneCode ?? 'SC001'}–${scenePackages[scenePackages.length - 1]?.sceneCode ?? 'SC135'})`,
    timebase,
    width,
    height,
    timelineStartFrame: 0,
    timelineEndFrame: totalDurationFrames,
    totalDurationFrames,
    startTimecode,
    endTimecode,
    clips: allClips,
    postMusicStems:
      options.postMusicStems && options.postMusicStems.length > 0
        ? [...options.postMusicStems]
        : undefined,
    report: {
      totalShots: allClips.length,
      mezzanineCount,
      ocfFallbackCount,
      approvedFrame0Count,
      unshotSlugCount,
      bridgedTransitionCount,
      fps,
      warnings,
      totalFrames: totalDurationFrames,
      totalDurationSec,
      startTimecode,
      endTimecode,
    },
  };
}

/**
 * Tier-1 Primary Serializer A — ArtCraft Video Editor `SerializedProject` JSON
 * (`07_ARTCRAFT_NATIVE/Timeline/SC<NNN>_ArtCraft_Timeline.json`)
 * Enforces strict Pure Picture (`VideoTrack 1`) + Dry Dialogue (`AudioTrack 1` `Dialogue_Dry_Sync`) discipline.
 */
export function serializeArtCraftVideoTimelineJson(project: InterchangeProject): string {
  const videoClips = project.clips.map((c) => ({
    id: `vclip-${c.shotId.toLowerCase()}`,
    shotId: c.shotId,
    bridgedArrivalShotId: c.bridgedArrivalShotId ?? null,
    naturalThresholdPortalLabel: c.naturalThresholdPortalLabel ?? null,
    thresholdCrossOffsetFrames: c.thresholdCrossOffsetFrames ?? null,
    name: c.bridgedArrivalShotId ? `${c.shotId} -> ${c.bridgedArrivalShotId}` : c.shotId,
    mediaTier: c.resolution.tier,
    sourceRelPath: c.resolution.relPathFromTurnover,
    startFrame: c.recordStartFrame,
    endFrame: c.recordEndFrame,
    durationFrames: c.recordDurationFrames,
    inFrame: c.sourceInFrame,
    outFrame: c.sourceOutFrame,
    lensMm: c.lensMm,
    shotScaleLabel: c.shotScaleLabel,
    takeLabel: c.resolution.takeLabel,
    isCircled: c.resolution.isCircled,
  }));

  const dryDialogueClips = project.clips
    .filter((c) => Boolean(c.dryDialogueStemRelPath))
    .map((c) => ({
      id: `aclip-dry-${c.shotId.toLowerCase()}`,
      shotId: c.shotId,
      name: `${c.shotId} (${c.deliveryType})`,
      audioRole: 'Dialogue_Dry_Sync' as const,
      sourceRelPath: c.dryDialogueStemRelPath!,
      dialogueLine: c.dialogueLine,
      startFrame: c.recordStartFrame,
      endFrame: c.recordEndFrame,
      durationFrames: c.recordDurationFrames,
      inFrame: 0,
      outFrame: c.recordDurationFrames,
    }));

  const doc = {
    schemaVersion: 'artcraft.video_timeline.v1',
    audioDiscipline: 'PURE_VIDEO_AND_DRY_DIALOGUE_ONLY',
    projectTitle: project.projectTitle,
    sequenceId: project.sequenceId,
    sequenceName: project.sequenceName,
    sceneCode: project.sceneCode,
    sceneNumber: project.sceneNumber,
    slugline: project.slugline,
    width: project.width,
    height: project.height,
    fps: project.timebase.fps,
    startTimecode: project.startTimecode,
    endTimecode: project.endTimecode,
    totalDurationFrames: project.totalDurationFrames,
    tracks: [
      {
        id: 'video-track-1',
        name: 'VideoTrack 1',
        kind: 'video',
        clips: videoClips,
      },
      {
        id: 'audio-track-1',
        name: 'Dialogue_Dry_Sync',
        kind: 'audio',
        role: 'Dialogue_Dry_Sync',
        clips: dryDialogueClips,
      },
    ],
  };

  return JSON.stringify(doc, null, 2);
}

/**
 * Tier-2 Secondary Translator — Final Cut Pro 7 XML (<xmeml version="4">)
 * Spec compliance: Adobe Premiere Pro CC, ArtCraft FilmCraft, and DaVinci Resolve.
 * Emits full <samplecharacteristics> on both <format> AND every <file id="..."> to prevent black letterbox padding,
 * with pure picture (V1) + single dry dialogue track (`Dialogue_Dry_Sync`, zero synthetic music/SFX tracks).
 */
export function serializeFcp7Xmeml(project: InterchangeProject): string {
  const { timebase, width, height } = project;
  const rateBlock = `<rate><timebase>${timebase.timebase}</timebase><ntsc>${timebase.ntsc ? 'TRUE' : 'FALSE'}</ntsc></rate>`;

  const sampleCharacteristics = `
        <samplecharacteristics>
          ${rateBlock}
          <width>${width}</width>
          <height>${height}</height>
          <anamorphic>FALSE</anamorphic>
          <pixelaspectratio>square</pixelaspectratio>
          <fielddominance>none</fielddominance>
        </samplecharacteristics>`.trim();

  // Deduplicate file records for bin & clipitem references
  const fileMap = new Map<string, string>();
  const dryAudioFileMap = new Map<string, string>();
  for (const c of project.clips) {
    if (!fileMap.has(c.resolution.fileName)) {
      const fileId = `file-${escapeXml(c.resolution.fileName).replace(/[^A-Za-z0-9_-]/g, '_')}`;
      fileMap.set(c.resolution.fileName, fileId);
    }
    if (c.dryDialogueStemFileName && !dryAudioFileMap.has(c.dryDialogueStemFileName)) {
      const audioFileId = `file-dry-${escapeXml(c.dryDialogueStemFileName).replace(/[^A-Za-z0-9_-]/g, '_')}`;
      dryAudioFileMap.set(c.dryDialogueStemFileName, audioFileId);
    }
  }

  // Build Bin item files
  const binFilesXml: string[] = [];
  for (const c of project.clips) {
    const fileId = fileMap.get(c.resolution.fileName)!;
    const relPath = c.resolution.relPathFromTurnover;
    const isSilentVideo = !c.dryDialogueStemRelPath || c.resolution.tier === 'UNSHOT_SLUG';

    binFilesXml.push(`
        <clip id="bin-clip-${c.shotId}">
          <name>${escapeXml(c.resolution.fileName)}</name>
          <duration>${c.resolution.durationFrames}</duration>
          ${rateBlock}
          <media>
            <video>
              ${sampleCharacteristics}
            </video>
          </media>
          <file id="${fileId}">
            <name>${escapeXml(c.resolution.fileName)}</name>
            <pathurl>${escapeXml(c.resolution.fileUri)}</pathurl>
            ${rateBlock}
            <duration>${c.resolution.durationFrames}</duration>
            <timecode>
              ${rateBlock}
              <string>00:00:00:00</string>
              <frame>0</frame>
              <displayformat>NDF</displayformat>
            </timecode>
            <media>
              <video>
                ${sampleCharacteristics}
              </video>
            </media>
            <logginginfo>
              <scene>${escapeXml(String(c.sceneNumber))}</scene>
              <shottake>${escapeXml(`${c.shotId} ${c.resolution.takeLabel}`)}</shottake>
              <lognote>${escapeXml(`Tier: ${c.resolution.tier} | Lens: ${c.lensMm}mm | Path: ${relPath}`)}</lognote>
              <good>${c.resolution.isCircled ? 'TRUE' : 'FALSE'}</good>
              <originalvideofilename>${escapeXml(c.resolution.fileName)}</originalvideofilename>
            </logginginfo>
            ${isSilentVideo ? '<filehasnoaudio>TRUE</filehasnoaudio>' : ''}
          </file>
        </clip>`);

    if (c.dryDialogueStemFileName && c.dryDialogueStemRelPath) {
      const audioFileId = dryAudioFileMap.get(c.dryDialogueStemFileName)!;
      const audioUri = `file://localhost/${c.dryDialogueStemRelPath.replace(/^\.\.\/\.\.\//, '')}`;
      binFilesXml.push(`
        <clip id="bin-dry-audio-${c.shotId}">
          <name>${escapeXml(c.dryDialogueStemFileName)}</name>
          <duration>${c.recordDurationFrames}</duration>
          ${rateBlock}
          <file id="${audioFileId}">
            <name>${escapeXml(c.dryDialogueStemFileName)}</name>
            <pathurl>${escapeXml(audioUri)}</pathurl>
            ${rateBlock}
            <duration>${c.recordDurationFrames}</duration>
            <media>
              <audio>
                <samplecharacteristics>
                  <depth>24</depth>
                  <samplerate>48000</samplerate>
                </samplecharacteristics>
                <channelcount>1</channelcount>
              </audio>
            </media>
          </file>
        </clip>`);
    }
  }

  // Build V1 track clipitems
  const v1ClipItems: string[] = project.clips.map((c) => {
    const fileId = fileMap.get(c.resolution.fileName)!;
    const clipItemId = `clipitem-${c.shotId}-v1`;
    const clipTitle = c.bridgedArrivalShotId ? `${c.shotId} -> ${c.bridgedArrivalShotId}` : c.shotId;

    const markersXml: string[] = [];
    if (c.actionSummary) {
      markersXml.push(`
            <marker>
              <name>Action Beat</name>
              <comment>${escapeXml(c.actionSummary)}</comment>
              <in>0</in>
              <out>0</out>
            </marker>`);
    }
    if (c.naturalThresholdPortalLabel && typeof c.thresholdCrossOffsetFrames === 'number') {
      markersXml.push(`
            <marker>
              <name>2-Shot Threshold Cross</name>
              <comment>${escapeXml(`${c.shotId} -> ${c.bridgedArrivalShotId} via ${c.naturalThresholdPortalLabel}`)}</comment>
              <in>${c.thresholdCrossOffsetFrames}</in>
              <out>${c.thresholdCrossOffsetFrames}</out>
            </marker>`);
    }
    if (c.dialogueLine) {
      markersXml.push(`
            <marker>
              <name>Dialogue (${c.deliveryType})</name>
              <comment>${escapeXml(c.dialogueLine)}</comment>
              <in>0</in>
              <out>0</out>
            </marker>`);
    }
    markersXml.push(`
            <marker>
              <name>Specs &amp; Tier</name>
              <comment>${escapeXml(`${c.shotScaleLabel} · ${c.lensMm}mm · ${c.compositionLabel} · ${c.resolution.tier} (${c.resolution.takeLabel})`)}</comment>
              <in>0</in>
              <out>0</out>
            </marker>`);

    return `
          <clipitem id="${clipItemId}">
            <name>${escapeXml(clipTitle)}</name>
            <duration>${c.recordDurationFrames}</duration>
            ${rateBlock}
            <start>${c.recordStartFrame}</start>
            <end>${c.recordEndFrame}</end>
            <in>${c.sourceInFrame}</in>
            <out>${c.sourceOutFrame}</out>
            <file id="${fileId}"/>
            <logginginfo>
              <scene>${escapeXml(String(c.sceneNumber))}</scene>
              <shottake>${escapeXml(`${c.shotId} ${c.resolution.takeLabel}`)}</shottake>
              <lognote>${escapeXml(`Tier: ${c.resolution.tier} | Lens: ${c.lensMm}mm | ${c.actionSummary}`)}</lognote>
              <good>${c.resolution.isCircled ? 'TRUE' : 'FALSE'}</good>
              <originalvideofilename>${escapeXml(c.resolution.fileName)}</originalvideofilename>
            </logginginfo>
            ${markersXml.join('')}
          </clipitem>`;
  });

  // Build single Dry Dialogue AudioTrack 1 (`Dialogue_Dry_Sync`) — speaking/VO cuts only, zero music/SFX tracks
  const a1DryDialogueItems: string[] = project.clips
    .filter((c) => Boolean(c.dryDialogueStemFileName))
    .map((c) => {
      const audioFileId = dryAudioFileMap.get(c.dryDialogueStemFileName!)!;
      return `
          <clipitem id="clipitem-${c.shotId}-a1-dry" premiereChannelType="mono">
            <name>${escapeXml(`${c.shotId} - Dialogue_Dry_Sync`)}</name>
            <duration>${c.recordDurationFrames}</duration>
            ${rateBlock}
            <start>${c.recordStartFrame}</start>
            <end>${c.recordEndFrame}</end>
            <in>0</in>
            <out>${c.recordDurationFrames}</out>
            <file id="${audioFileId}"/>
            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>
          </clipitem>`;
    });

  // Optional Premiere Pro Editorial Music Score bin items (`04_POST_AUDIO/MUSIC_SCORE/` — strictly out of Flow prompts)
  const musicBinXml: string[] = [];
  const musicTrackXml: string[] = [];
  if (project.postMusicStems && project.postMusicStems.length > 0) {
    let musicCursor = 0;
    for (let idx = 0; idx < project.postMusicStems.length; idx += 1) {
      const cue = project.postMusicStems[idx]!;
      const leaf = cue.canonicalRelPath.split(/[/\\]/).pop() ?? `${cue.cueId}.wav`;
      const musicFileId = `file-mx-${escapeXml(leaf).replace(/[^A-Za-z0-9_-]/g, '_')}`;
      const cueDur = cue.durationFrames ?? Math.max(24, project.totalDurationFrames);
      const cueUri = `file://localhost/${cue.canonicalRelPath.replace(/^\/+/, '')}`;
      musicBinXml.push(`
        <clip id="bin-mx-${idx + 1}">
          <name>${escapeXml(leaf)}</name>
          <duration>${cueDur}</duration>
          ${rateBlock}
          <file id="${musicFileId}">
            <name>${escapeXml(leaf)}</name>
            <pathurl>${escapeXml(cueUri)}</pathurl>
            ${rateBlock}
            <duration>${cueDur}</duration>
            <media>
              <audio>
                <samplecharacteristics>
                  <depth>24</depth>
                  <samplerate>48000</samplerate>
                </samplecharacteristics>
                <channelcount>2</channelcount>
              </audio>
            </media>
          </file>
        </clip>`);
      musicTrackXml.push(`
          <clipitem id="clipitem-mx-${idx + 1}" premiereChannelType="stereo">
            <name>${escapeXml(cue.title || leaf)}</name>
            <duration>${cueDur}</duration>
            ${rateBlock}
            <start>${musicCursor}</start>
            <end>${musicCursor + cueDur}</end>
            <in>0</in>
            <out>${cueDur}</out>
            <file id="${musicFileId}"/>
            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>
          </clipitem>`);
      musicCursor += cueDur;
    }
  }

  const optionalMusicBinBlock =
    musicBinXml.length > 0
      ? `
      <bin>
        <name>04_POST_AUDIO_MUSIC_SCORE</name>
        <children>${musicBinXml.join('')}
        </children>
      </bin>`
      : '';

  const optionalMusicTrackBlock =
    musicTrackXml.length > 0
      ? `
            <track>
              ${musicTrackXml.join('')}
            </track>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
  <bin>
    <name>${escapeXml(project.sceneCode)} Editorial Turnover</name>
    <children>
      ${binFilesXml.join('')}${optionalMusicBinBlock}
      <sequence id="${project.sequenceId}">
        <name>${escapeXml(project.sequenceName)}</name>
        <duration>${project.totalDurationFrames}</duration>
        ${rateBlock}
        <timecode>
          ${rateBlock}
          <string>${project.startTimecode}</string>
          <frame>${project.timelineStartFrame}</frame>
          <displayformat>NDF</displayformat>
        </timecode>
        <media>
          <video>
            <format>
              ${sampleCharacteristics}
            </format>
            <track>
              ${v1ClipItems.join('')}
            </track>
          </video>
          <audio>
            <numOutputChannels>2</numOutputChannels>
            <format>
              <samplecharacteristics>
                <depth>24</depth>
                <samplerate>48000</samplerate>
              </samplecharacteristics>
            </format>
            <track>
              ${a1DryDialogueItems.join('')}
            </track>${optionalMusicTrackBlock}
          </audio>
        </media>
      </sequence>
    </children>
  </bin>
</xmeml>`.trim();
}

/**
 * Tier-1 Primary Serializer B — OpenTimelineIO (.otio)
 * Spec compliance: FilmCraft #3256, ArtCraft, DaVinci Resolve, and Pixar/ASWF tools.
 * Includes Box2d.1 available_image_bounds (3840x2160) and strict `VideoTrack 1` + `AudioTrack 1` (`Dialogue_Dry_Sync`).
 */
export function serializeOtioJson(project: InterchangeProject): string {
  const rate = project.timebase.timebase;

  const otioVideoChildren = project.clips.map((c) => {
    const isSlug = c.resolution.tier === 'UNSHOT_SLUG';
    const markerColor =
      c.resolution.tier === 'MEZZANINE'
        ? 'GREEN'
        : c.resolution.tier === 'OCF_DAILY'
          ? 'YELLOW'
          : c.resolution.tier === 'APPROVED_FRAME0_ANIMATIC_STILL'
            ? 'BLUE'
            : 'RED';

    const markers: Array<Record<string, unknown>> = [
      {
        OTIO_SCHEMA: 'Marker.1',
        name: `Tier: ${c.resolution.tier}`,
        color: markerColor,
        marked_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
          duration: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
        },
        metadata: {
          comment: `${c.shotScaleLabel} · ${c.lensMm}mm · ${c.resolution.takeLabel}`,
        },
      },
    ];

    if (c.naturalThresholdPortalLabel && typeof c.thresholdCrossOffsetFrames === 'number') {
      markers.push({
        OTIO_SCHEMA: 'Marker.1',
        name: `Threshold Bridge: ${c.shotId} -> ${c.bridgedArrivalShotId}`,
        color: 'MAGENTA',
        marked_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', value: c.thresholdCrossOffsetFrames, rate },
          duration: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
        },
        metadata: {
          portal: c.naturalThresholdPortalLabel,
          arrivalShotId: c.bridgedArrivalShotId,
        },
      });
    }

    if (c.dialogueLine) {
      markers.push({
        OTIO_SCHEMA: 'Marker.1',
        name: `Dialogue (${c.deliveryType})`,
        color: 'CYAN',
        marked_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
          duration: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
        },
        metadata: {
          comment: c.dialogueLine,
        },
      });
    }

    if (isSlug) {
      return {
        OTIO_SCHEMA: 'Gap.1',
        name: `${c.shotId} [UNSHOT SLUG]`,
        source_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
          duration: { OTIO_SCHEMA: 'RationalTime.1', value: c.recordDurationFrames, rate },
        },
        markers,
        metadata: {
          craft_interchange: {
            shotId: c.shotId,
            bridgedArrivalShotId: c.bridgedArrivalShotId ?? null,
            sceneCode: c.sceneCode,
            tier: c.resolution.tier,
            action: c.actionSummary,
          },
        },
      };
    }

    return {
      OTIO_SCHEMA: 'Clip.1',
      name: c.bridgedArrivalShotId ? `${c.shotId} -> ${c.bridgedArrivalShotId}` : c.shotId,
      source_range: {
        OTIO_SCHEMA: 'TimeRange.1',
        start_time: { OTIO_SCHEMA: 'RationalTime.1', value: c.sourceInFrame, rate },
        duration: { OTIO_SCHEMA: 'RationalTime.1', value: c.recordDurationFrames, rate },
      },
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        target_url: c.resolution.relPathFromTurnover,
        available_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
          duration: { OTIO_SCHEMA: 'RationalTime.1', value: c.resolution.durationFrames, rate },
        },
        // FilmCraft #3256 compliance: explicit Box2d.1 4K sequence bounds
        available_image_bounds: {
          OTIO_SCHEMA: 'Box2d.1',
          min: { OTIO_SCHEMA: 'V2d.1', x: 0.0, y: 0.0 },
          max: { OTIO_SCHEMA: 'V2d.1', x: Number(project.width.toFixed(1)), y: Number(project.height.toFixed(1)) },
        },
      },
      markers,
      metadata: {
        craft_interchange: {
          shotId: c.shotId,
          bridgedArrivalShotId: c.bridgedArrivalShotId ?? null,
          naturalThresholdPortalLabel: c.naturalThresholdPortalLabel ?? null,
          sceneCode: c.sceneCode,
          tier: c.resolution.tier,
          lensMm: c.lensMm,
          shotScale: c.shotScaleLabel,
          composition: c.compositionLabel,
          take: c.resolution.takeLabel,
          action: c.actionSummary,
          dialogue: c.dialogueLine,
        },
      },
    };
  });

  // Pure dry dialogue track: speaking/VO cuts reference `*_VO_DryBooth.wav`; silent cuts emit clean `Gap.1`
  const otioDryDialogueChildren = project.clips.map((c) => {
    if (!c.dryDialogueStemRelPath) {
      return {
        OTIO_SCHEMA: 'Gap.1',
        name: `${c.shotId} [Silent Video Only]`,
        source_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
          duration: { OTIO_SCHEMA: 'RationalTime.1', value: c.recordDurationFrames, rate },
        },
      };
    }
    return {
      OTIO_SCHEMA: 'Clip.1',
      name: `${c.shotId} [Dialogue_Dry_Sync]`,
      source_range: {
        OTIO_SCHEMA: 'TimeRange.1',
        start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
        duration: { OTIO_SCHEMA: 'RationalTime.1', value: c.recordDurationFrames, rate },
      },
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        target_url: c.dryDialogueStemRelPath,
        available_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
          duration: { OTIO_SCHEMA: 'RationalTime.1', value: c.recordDurationFrames, rate },
        },
      },
      metadata: {
        craft_audio: {
          role: 'Dialogue_Dry_Sync',
          deliveryType: c.deliveryType,
          dialogueLine: c.dialogueLine,
        },
      },
    };
  });

  const otioTracks: Array<Record<string, unknown>> = [
    {
      OTIO_SCHEMA: 'Track.1',
      name: 'VideoTrack 1',
      kind: 'Video',
      children: otioVideoChildren,
    },
    {
      OTIO_SCHEMA: 'Track.1',
      name: 'AudioTrack 1 (Dialogue_Dry_Sync)',
      kind: 'Audio',
      metadata: { role: 'Dialogue_Dry_Sync' },
      children: otioDryDialogueChildren,
    },
  ];

  if (project.postMusicStems && project.postMusicStems.length > 0) {
    otioTracks.push({
      OTIO_SCHEMA: 'Track.1',
      name: 'AudioTrack 2 (Post_Music_Score)',
      kind: 'Audio',
      metadata: {
        role: 'Editorial_Post_Music_Score',
        note: 'Editorial Premiere Pro / OTIO score bin only; strictly excluded from Google Flow prompts.',
      },
      children: project.postMusicStems.map((cue) => {
        const dur = cue.durationFrames ?? Math.max(24, project.totalDurationFrames);
        return {
          OTIO_SCHEMA: 'Clip.1',
          name: cue.title,
          source_range: {
            OTIO_SCHEMA: 'TimeRange.1',
            start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
            duration: { OTIO_SCHEMA: 'RationalTime.1', value: dur, rate },
          },
          media_reference: {
            OTIO_SCHEMA: 'ExternalReference.1',
            target_url: `../../${cue.canonicalRelPath.replace(/^\/+/, '')}`,
            available_range: {
              OTIO_SCHEMA: 'TimeRange.1',
              start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate },
              duration: { OTIO_SCHEMA: 'RationalTime.1', value: dur, rate },
            },
          },
        };
      }),
    });
  }

  const otioDoc = {
    OTIO_SCHEMA: 'Timeline.1',
    name: project.sequenceName,
    global_start_time: {
      OTIO_SCHEMA: 'RationalTime.1',
      value: 0,
      rate,
    },
    tracks: {
      OTIO_SCHEMA: 'Stack.1',
      children: otioTracks,
    },
    metadata: {
      craft_timeline: {
        schemaVersion: '2.3.0',
        audioDiscipline: 'PURE_VIDEO_AND_DRY_DIALOGUE_ONLY',
        fps: project.timebase.fps,
        width: project.width,
        height: project.height,
        sceneCode: project.sceneCode,
        totalDurationFrames: project.totalDurationFrames,
        bridgedTransitionCount: project.report.bridgedTransitionCount,
      },
    },
  };

  return JSON.stringify(otioDoc, null, 2);
}

/**
 * Tier-2 Secondary Translator — Avid Log Exchange (.ale)
 * Standard tab-delimited Avid metadata file with deterministic 8-char reel tape ID.
 */
export function serializeAvidAle(project: InterchangeProject): string {
  const fpsStr = project.timebase.fps === 24 ? '24' : '23.976';
  const pad3 = (n: number) => String(n).padStart(3, '0');
  const defaultReel = `SC${pad3(project.sceneNumber)}R01`;

  const cleanCell = (s: string) => String(s ?? '').replace(/[\t\r\n]+/g, ' ').trim();

  const lines: string[] = [
    'Heading',
    'FIELD_DELIM\tTABS',
    'VIDEO_FORMAT\t1080',
    'AUDIO_FORMAT\t48khz',
    `FPS\t${fpsStr}`,
    '',
    'Column',
    [
      'Name',
      'Tape',
      'Source File',
      'UNC Path',
      'Start',
      'End',
      'Duration',
      'Scene',
      'Take',
      'Circled',
      'Media Tier',
      'Shot Size',
      'Lens',
      'Characters',
      'Props',
      'Dialogue',
      'Dry Dialogue Stem',
      'Comments',
    ].join('\t'),
    '',
    'Data',
  ];

  for (const c of project.clips) {
    const cleanTake = c.resolution.takeLabel.replace('★', '');
    const circled = c.resolution.isCircled ? '*' : '';
    const durTc = framesToSmpteTimecode(c.recordDurationFrames, project.timebase.fps, 0);
    const clipName = c.bridgedArrivalShotId ? `${c.shotId}->${c.bridgedArrivalShotId}` : c.shotId;

    const row = [
      cleanCell(clipName),
      defaultReel,
      cleanCell(c.resolution.fileName),
      cleanCell(c.resolution.relPathFromTurnover),
      c.recordStartTimecode,
      c.recordEndTimecode,
      durTc,
      String(c.sceneNumber),
      cleanTake,
      circled,
      c.resolution.tier,
      cleanCell(c.shotScaleLabel),
      `${c.lensMm}mm`,
      cleanCell(c.castLabels.join(', ')),
      cleanCell(c.propHandles.join(', ')),
      cleanCell(c.dialogueLine),
      cleanCell(c.dryDialogueStemFileName ?? ''),
      cleanCell(c.actionSummary),
    ].join('\t');

    lines.push(row);
  }

  return lines.join('\n');
}

/**
 * Tier-2 Secondary Translator — CMX 3600 EDL (.edl)
 * Emits video (`V`) on every cut and dry dialogue audio (`A`) strictly on cuts with dry booth stems.
 */
export function serializeCmx3600Edl(project: InterchangeProject): string {
  const pad3 = (n: number) => String(n).padStart(3, '0');
  const defaultReel = `SC${pad3(project.sceneNumber)}R01`;

  const lines: string[] = [
    `TITLE: ${project.sequenceName.slice(0, 72)}`,
    'FCM: NON-DROP FRAME',
    '',
  ];

  project.clips.forEach((c, idx) => {
    const editNum = pad3(idx + 1);
    const reel = defaultReel.padEnd(8, ' ').slice(0, 8);
    const srcIn = c.sourceStartTimecode;
    const srcOut = c.sourceEndTimecode;
    const recIn = c.recordStartTimecode;
    const recOut = c.recordEndTimecode;
    const slateLabel = c.bridgedArrivalShotId ? `${c.shotId}->${c.bridgedArrivalShotId}` : c.shotId;

    lines.push(`${editNum}  ${reel} V     C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
    lines.push(`* FROM CLIP NAME: ${c.resolution.fileName}`);
    lines.push(`* COMMENT: ${slateLabel} | ${c.shotScaleLabel} | ${c.lensMm}mm | TIER: ${c.resolution.tier}`);
    if (c.dryDialogueStemFileName) {
      lines.push(`${editNum}  ${reel} A     C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
      lines.push(`* FROM CLIP NAME: ${c.dryDialogueStemFileName}`);
    }
    lines.push('');
  });

  return lines.join('\n').trim();
}

/**
 * Serializer 4 — Avid ScriptSync & FilmCraft 0.21 Lined Script (.txt)
 * Formats standard US Courier indentation lines compatible directly with:
 * FilmCraft 0.21 (`Window > Workspaces > Lined Script > Import Text`) and Avid Media Composer ScriptSync.
 */
export function serializeAvidFilmCraftLinedScriptTxt(
  sceneSpec: ScreenplaySceneSpec,
  project?: InterchangeProject,
): string {
  const sceneSlice = buildSceneDocumentFromBibleSpec(sceneSpec);
  const paginated = paginateSingleScene(sceneSlice);

  const lines: string[] = [
    `SCENE ${sceneSpec.sceneNumber}: ${sceneSpec.slugline.toUpperCase()}`,
    `PAGE COUNT: ${paginated.eighthsLabel} (${paginated.totalBodyLines} lines)`,
    '================================================================================',
    '',
  ];

  // Map shots for setup coverage headers
  const shotCoverageMap = new Map<number, string[]>();
  if (project) {
    for (const c of project.clips) {
      const existing = shotCoverageMap.get(c.shotNumber) ?? [];
      existing.push(
        `[SLATE: ${c.shotId} · ${c.lensMm}mm ${c.shotScaleLabel} · ${c.resolution.tier} (${c.resolution.takeLabel})]`,
      );
      shotCoverageMap.set(c.shotNumber, existing);
    }
  }

  for (const page of paginated.pages) {
    for (const item of page.items) {
      if (item.type === 'scene_heading') {
        lines.push('', item.lines.join(' ').toUpperCase(), '');
      } else if (item.type === 'action') {
        lines.push(item.lines.join('\n'));
      } else if (item.type === 'character') {
        lines.push(`${' '.repeat(22)}${item.lines.join(' ').toUpperCase()}`);
      } else if (item.type === 'parenthetical') {
        lines.push(`${' '.repeat(16)}${item.lines.join(' ')}`);
      } else if (item.type === 'dialogue') {
        lines.push(`${' '.repeat(10)}${item.lines.join('\n' + ' '.repeat(10))}`);
      } else if (item.type === 'more_marker') {
        lines.push(`${' '.repeat(22)}(MORE)`);
      } else if (item.type === 'transition') {
        lines.push(`${' '.repeat(44)}${item.lines.join(' ').toUpperCase()}`);
      }
    }
  }

  if (project && project.clips.length > 0) {
    lines.push('', '--- SCRIPT SUPERVISOR LINED COVERAGE ROSTER ---', '');
    for (const c of project.clips) {
      const liningNotation =
        c.deliveryType === 'onscreen'
          ? '━━ On-Cam Dialogue'
          : c.deliveryType === 'offscreen_os' || c.deliveryType === 'voiceover_vo'
            ? '〰〰 Off-Screen / VO'
            : 'MOS Action';
      lines.push(
        `${c.shotId.padEnd(12, ' ')} | ${liningNotation.padEnd(20, ' ')} | ${c.lensMm}mm ${c.shotScaleLabel.padEnd(16, ' ')} | TC: ${c.recordStartTimecode} (${c.recordDurationFrames}f) | Take: ${c.resolution.takeLabel} [${c.resolution.tier}]`,
      );
    }
  }

  return lines.join('\n');
}

const TURNOVER_CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeZipCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = TURNOVER_CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sanitizeRelativeZipPath(rawPath: string, fallbackIndex: number): string {
  const segments = rawPath
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..')
    .map((s) => s.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, ''))
    .filter((s) => s.length > 0);
  return segments.length > 0 ? segments.join('/') : `turnover_file_${fallbackIndex}.txt`;
}

/**
 * Packages relative directory entries (e.g. `08_TURNOVER/Timelines/SC001_Timeline.otio`)
 * into a standard uncompressed UTF-8 PKZIP archive while preventing Zip-Slip traversal.
 */
export function buildRelativeZipArchive(
  entries: ReadonlyArray<{ path: string; content: string | Uint8Array }>,
): Uint8Array {
  const encoder = new TextEncoder();
  const prepared = entries.map((entry, idx) => {
    const safePath = sanitizeRelativeZipPath(entry.path, idx + 1);
    const nameBytes = encoder.encode(safePath);
    const data =
      typeof entry.content === 'string' ? encoder.encode(entry.content) : entry.content;
    const crc = computeZipCrc32(data);
    return { nameBytes, data, crc };
  });

  let localBytes = 0;
  let centralBytes = 0;
  for (const item of prepared) {
    localBytes += 30 + item.nameBytes.length + item.data.length;
    centralBytes += 46 + item.nameBytes.length;
  }

  const out = new Uint8Array(localBytes + centralBytes + 22);
  const view = new DataView(out.buffer);
  const localOffsets: number[] = [];
  let offset = 0;

  for (const item of prepared) {
    localOffsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true);
    view.setUint16(offset + 8, 0, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, 0x5821, true);
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.data.length, true);
    view.setUint32(offset + 22, item.data.length, true);
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(item.nameBytes, offset + 30);
    out.set(item.data, offset + 30 + item.nameBytes.length);
    offset += 30 + item.nameBytes.length + item.data.length;
  }

  const centralDirStart = offset;
  for (let idx = 0; idx < prepared.length; idx += 1) {
    const item = prepared[idx]!;
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, 0, true);
    view.setUint16(offset + 14, 0x5821, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.data.length, true);
    view.setUint32(offset + 24, item.data.length, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, localOffsets[idx]!, true);
    out.set(item.nameBytes, offset + 46);
    offset += 46 + item.nameBytes.length;
  }

  const centralDirSize = offset - centralDirStart;
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralDirSize, true);
  view.setUint32(offset + 16, centralDirStart, true);
  view.setUint16(offset + 20, 0, true);

  return out;
}
