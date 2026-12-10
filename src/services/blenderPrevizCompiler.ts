// SPDX-License-Identifier: Apache-2.0
/**
 * Pure 3-Tier Blender + Higgsfield 3D Previz Domain Compiler (`0` React / DOM / AI imports).
 *
 * Tier 1 — Location World Set (`1x` per unique physical location across all project scenes)
 * Tier 2 — Scene Stage & Lighting Rig + Deduplicated Master Camera Pool (`CAM_A..CAM_E`)
 * Tier 3 — Per-Shot Camera Cut (`Same as CAM_<X>`) + Cumulative 24.000 fps Timeline Slice (`F<Start>–F<End>`)
 */
import type {
  BlenderCamId,
  BlenderCameraPoolEntry,
  BlenderCameraRigMode,
  BlenderSceneStageSpec,
  BlenderWorldSetSpec,
  LightingClock,
} from '../types/promptBubbles';
import { sanitizeBlenderIdent } from '../utils/exportSafe';

const CAM_IDS: readonly BlenderCamId[] = ['CAM_A', 'CAM_B', 'CAM_C', 'CAM_D', 'CAM_E'];

export const STANDARD_CINEMA_PRIMES_MM = [18, 21, 24, 28, 35, 40, 50, 65, 85, 100, 135] as const;

export interface WorldSetSceneInput {
  sceneNumber: number;
  slugline: string;
  lightingClock: LightingClock;
  primaryRoomHandle: `@${string}`;
  primaryRoomLabel: string;
  negativeSurfaceLock?: string;
}

export interface CameraPoolShotInput {
  shotId: string;
  shotNumber: number;
  title: string;
  lensMm: string;
  shotScaleLabel: string;
  compositionLabel: string;
  rigMode: BlenderCameraRigMode;
  eyelineLock?: 'looking screen-left' | 'looking screen-right' | null;
  editorialDurationSec: number;
  isChairFreePov?: boolean;
  characterHandle?: `@${string}` | null;
  trackRole?: 'V1_PRIMARY' | 'V2_CUTAWAY';
}

export interface AssignedShotCameraAndTimeline {
  shotId: string;
  shotNumber: number;
  camId: BlenderCamId;
  camRoleLabel: string;
  canonicalFocalMm: number;
  rigMode: BlenderCameraRigMode;
  eyelineAxis: string;
  isReusedCam: boolean;
  reusedCamFromShotId: string | null;
  sceneTimelineStartFrame24: number;
  sceneTimelineEndFrame24: number;
  frames24: number;
}

export function padFrame4(frameNumber: number): string {
  const safe = Math.max(1, Math.round(frameNumber));
  return `F${String(safe).padStart(4, '0')}`;
}

export function formatFrameWindowLabel(startFrame: number, endFrame: number): string {
  return `${padFrame4(startFrame)}–${padFrame4(endFrame)}`;
}

/**
 * Resolves a single canonical integer focal length (`mm`) from any lens string
 * (stripping multi-lens ranges such as `35mm-50mm` down to the leading canonical prime).
 */
export function resolveCanonicalFocalMm(
  rawLensMm: string | null | undefined,
  shotScaleLabel?: string | null,
  fallbackMm = 35,
): number {
  const trimmed = (rawLensMm ?? '').trim();
  const m = /(\d{2,3})/.exec(trimmed);
  if (m) {
    const parsed = Number.parseInt(m[1], 10);
    if (Number.isFinite(parsed) && parsed >= 12 && parsed <= 200) {
      return parsed;
    }
  }
  const scale = (shotScaleLabel ?? '').toLowerCase();
  if (
    scale.includes('insert') ||
    scale.includes('ecu') ||
    scale.includes('extreme close') ||
    scale.includes('macro')
  ) {
    return 85;
  }
  if (scale.includes('close')) return 50;
  if (scale.includes('wide') || scale.includes('establish')) return 24;
  return fallbackMm;
}

/**
 * Strips any conflicting focal-length mentions (`35mm-50mm`, stray `50mm prime`, etc.)
 * from 3D camera/discipline text so each shot states only one canonical integer focal length.
 */
export function stripConflictingFocalLengths(rawText: string, canonicalFocalMm?: number): string {
  return rawText
    .replace(/\b\d{2,3}\s*mm\s*[-–]\s*\d{2,3}\s*mm\b/gi, '')
    .replace(/\b(\d{2,3})\s*mm(?:\s+prime)?\b/gi, (full, numStr: string) => {
      if (canonicalFocalMm !== undefined && Number.parseInt(numStr, 10) === canonicalFocalMm) {
        return full;
      }
      return '';
    })
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;])/g, '$1')
    .trim();
}

/**
 * Removes legacy fixed-15s frame tokens (`F001`, `F180`, `F360`, `F024..F324`) from
 * reusable bubble clauses so per-shot timeline windows reflect exact cumulative 24fps frames.
 */
export function stripHardcodedFrameBoilerplate(rawText: string): string {
  return rawText
    .replace(/\bF(?:001|024|180|324|360)\b(?:\s*(?:->|\.\.|[-–]|through|to)\s*F(?:001|024|180|324|360)\b)*/gi, 'active shot frames')
    .replace(/\bat\s+frame\s+360\b/gi, 'at shot end frame')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Derives a stable canonical Location ID (`Flores_Bedroom_01`) and Blender collection name
 * (`01_WORLD_SET_Flores_Bedroom_01`) for Tier 1 World Sets.
 */
export function normalizeWorldLocationIdentity(
  rawHandle: string,
  rawLabel: string,
): {
  worldGroupKey: string;
  worldHandle: `@${string}`;
  locationId: string;
  blenderCollectionName: string;
  cleanLocationName: string;
} {
  const bareHandle = rawHandle.replace(/^@+/, '').trim() || 'Scene_World_01';
  const baseKey = bareHandle
    .replace(/_(?:Day|Night|Dusk|Nocturnal|Morning|Sunset|Twilight)(?:_(?:Master|Rig|0?\d+[a-z]?))?$/i, '')
    .replace(/_0?[1-9][a-z]?$/i, '')
    .toLowerCase();

  const locationId = sanitizeBlenderIdent(
    bareHandle.replace(
      /_(?:Day|Night|Dusk|Nocturnal)(?=(?:_0?\d+[a-z]?)?$)/i,
      '',
    ),
    'Location_World_01',
  );
  const worldHandle = `@${locationId}` as `@${string}`;
  const blenderCollectionName = `01_WORLD_SET_${locationId}`;
  const cleanLocationName = rawLabel
    .replace(/\s*\((?:Day|Night|Dusk|1981|Primary|Variant)[^)]*\)/gi, '')
    .trim() || locationId.replace(/_/g, ' ');

  return {
    worldGroupKey: baseKey || locationId.toLowerCase(),
    worldHandle,
    locationId,
    blenderCollectionName,
    cleanLocationName,
  };
}

/**
 * Builds the deduplicated Tier 1 Location World Set catalog across all project scenes (`1..N`).
 */
export function buildProjectWorldSetsFromSceneInputs(
  sceneInputs: readonly WorldSetSceneInput[],
): BlenderWorldSetSpec[] {
  const grouped = new Map<
    string,
    {
      worldHandle: `@${string}`;
      locationId: string;
      blenderCollectionName: string;
      locationName: string;
      sceneNumbers: Set<number>;
      lightingVariants: Set<LightingClock>;
      negativeLock: string;
    }
  >();

  for (const sc of sceneInputs) {
    const id = normalizeWorldLocationIdentity(sc.primaryRoomHandle, sc.primaryRoomLabel);
    const existing = grouped.get(id.worldGroupKey);
    if (existing) {
      existing.sceneNumbers.add(sc.sceneNumber);
      existing.lightingVariants.add(sc.lightingClock);
      if (!existing.negativeLock && sc.negativeSurfaceLock) {
        existing.negativeLock = sc.negativeSurfaceLock;
      }
    } else {
      grouped.set(id.worldGroupKey, {
        worldHandle: id.worldHandle,
        locationId: id.locationId,
        blenderCollectionName: id.blenderCollectionName,
        locationName: id.cleanLocationName,
        sceneNumbers: new Set<number>([sc.sceneNumber]),
        lightingVariants: new Set<LightingClock>([sc.lightingClock]),
        negativeLock: sc.negativeSurfaceLock ?? '',
      });
    }
  }

  return Array.from(grouped.entries())
    .map(([, group]): BlenderWorldSetSpec => {
      const sortedScenes = Array.from(group.sceneNumbers).sort((a, b) => a - b);
      const variants = Array.from(group.lightingVariants);
      const greyboxSpec =
        '1.0m metric grid, 4-wall architectural shell, door/window cutouts, fixed furniture bounding boxes';
      const sceneListStr =
        sortedScenes.length === 1
          ? `Scene ${sortedScenes[0]}`
          : `Shared across ${sortedScenes.length} scenes (Sc. ${sortedScenes.slice(0, 6).join(', ')}${sortedScenes.length > 6 ? '…' : ''})`;
      const lockLine = group.negativeLock ? `\nArchitectural Constraints: ${group.negativeLock}.` : '';
      const worldSetPrompt = [
        `[HIGGSFIELD SCENE BUILDER — TIER 1 LOCATION WORLD SET (BUILD ONCE)]`,
        `World ID: ${group.worldHandle} · Blender Collection: ${group.blenderCollectionName}`,
        `Location: ${group.locationName} (${sceneListStr})`,
        `Geometry Spec: Low-poly greybox volume on 1.0m metric floor grid — 4-wall shell, accurate ceiling height, door/window portal openings, and stationary furniture bounding boxes ONLY (zero moving cast rigs, zero lighting swaps baked into geometry).${lockLine}`,
        `Reuse Rule: Build or link ${group.blenderCollectionName} ONCE for all ${sortedScenes.length} scene(s) at this location; swap only 02_LIGHTING_<SceneId> per time-of-day.`,
      ].join('\n');

      return {
        worldSetId: group.locationId,
        worldHandle: group.worldHandle,
        locationName: group.locationName,
        blenderCollectionName: group.blenderCollectionName,
        sceneNumbers: sortedScenes,
        lightingVariants: variants,
        greyboxSpec,
        worldSetPrompt,
      };
    })
    .sort((a, b) => (a.sceneNumbers[0] ?? 999) - (b.sceneNumbers[0] ?? 999));
}

function classifyShotCameraZone(shot: CameraPoolShotInput): {
  zoneKey: string;
  roleLabel: string;
  canonicalFocalMm: number;
} {
  const canonicalFocalMm = resolveCanonicalFocalMm(shot.lensMm, shot.shotScaleLabel, 35);
  const scaleLower = shot.shotScaleLabel.toLowerCase();
  const titleLower = shot.title.toLowerCase();
  const eyeline = shot.eyelineLock ?? 'neutral';

  if (
    canonicalFocalMm >= 65 ||
    scaleLower.includes('insert') ||
    scaleLower.includes('ecu') ||
    titleLower.includes('insert') ||
    titleLower.includes('cutaway')
  ) {
    return {
      zoneKey: `INSERT_${canonicalFocalMm}`,
      roleLabel: 'Tactile Insert',
      canonicalFocalMm,
    };
  }

  if (shot.isChairFreePov || scaleLower.includes('pov') || titleLower.includes('pov')) {
    return {
      zoneKey: `POV_${canonicalFocalMm}_${eyeline}`,
      roleLabel: 'Subjective POV',
      canonicalFocalMm,
    };
  }

  if (canonicalFocalMm <= 28 || scaleLower.includes('wide') || scaleLower.includes('establish')) {
    return {
      zoneKey: `WIDE_${canonicalFocalMm}`,
      roleLabel: 'Master Wide',
      canonicalFocalMm,
    };
  }

  if (canonicalFocalMm >= 50 || scaleLower.includes('close')) {
    const subj = shot.characterHandle ? shot.characterHandle.replace(/^@/, '') : eyeline;
    return {
      zoneKey: `CLOSE_${canonicalFocalMm}_${subj}`,
      roleLabel: eyeline === 'looking screen-right' ? 'Subject Close B' : 'Subject Close',
      canonicalFocalMm,
    };
  }

  const axisSuffix = eyeline === 'neutral' ? 'MAIN' : eyeline;
  return {
    zoneKey: `MED_${canonicalFocalMm}_${axisSuffix}`,
    roleLabel: eyeline === 'looking screen-left' ? 'Over-Shoulder / Reverse' : 'Medium Setup',
    canonicalFocalMm,
  };
}

/**
 * Deterministically assigns all shots in a scene to a deduplicated master camera pool (`CAM_A..CAM_E`,
 * max 5 cameras) and computes cumulative `24.000 fps` scene timeline frame windows `F0001–FXXXX`.
 */
export function assignSceneMasterCameraPoolAndTimeline(
  shots: readonly CameraPoolShotInput[],
): {
  cameraPool: BlenderCameraPoolEntry[];
  assignments: AssignedShotCameraAndTimeline[];
  totalSceneFrames24: number;
} {
  if (shots.length === 0) {
    return { cameraPool: [], assignments: [], totalSceneFrames24: 24 };
  }

  const zoneToCam = new Map<string, BlenderCameraPoolEntry>();
  const pool: BlenderCameraPoolEntry[] = [];
  const assignments: AssignedShotCameraAndTimeline[] = [];

  let cursorFrame = 1;

  for (const shot of shots) {
    const durSec =
      typeof shot.editorialDurationSec === 'number' && shot.editorialDurationSec > 0
        ? shot.editorialDurationSec
        : 4.5;
    const frames24 = Math.max(24, Math.round(durSec * 24));
    const startFrame = cursorFrame;
    const endFrame = cursorFrame + frames24 - 1;
    cursorFrame = endFrame + 1;

    const { zoneKey, roleLabel, canonicalFocalMm } = classifyShotCameraZone(shot);
    const eyelineAxis = shot.eyelineLock ? `Eyeline ${shot.eyelineLock}` : 'Neutral centered axis';

    let entry = zoneToCam.get(zoneKey);
    let isReusedCam = false;
    let reusedCamFromShotId: string | null = null;

    if (entry) {
      isReusedCam = true;
      reusedCamFromShotId = entry.firstShotId;
      entry.shotNumbers.push(shot.shotNumber);
    } else if (pool.length < CAM_IDS.length) {
      const camId = CAM_IDS[pool.length]!;
      entry = {
        camId,
        roleLabel,
        canonicalFocalMm,
        rigMode: shot.rigMode,
        eyelineAxis,
        shotNumbers: [shot.shotNumber],
        firstShotId: shot.shotId,
      };
      pool.push(entry);
      zoneToCam.set(zoneKey, entry);
    } else {
      // Fold cleanly into the closest existing camera setup in the 5-camera cap
      let bestEntry = pool[0]!;
      let bestDelta = Math.abs(bestEntry.canonicalFocalMm - canonicalFocalMm);
      for (let i = 1; i < pool.length; i += 1) {
        const cand = pool[i]!;
        const delta = Math.abs(cand.canonicalFocalMm - canonicalFocalMm);
        if (delta < bestDelta) {
          bestDelta = delta;
          bestEntry = cand;
        }
      }
      entry = bestEntry;
      isReusedCam = true;
      reusedCamFromShotId = entry.firstShotId;
      entry.shotNumbers.push(shot.shotNumber);
    }

    assignments.push({
      shotId: shot.shotId,
      shotNumber: shot.shotNumber,
      camId: entry.camId,
      camRoleLabel: entry.roleLabel,
      canonicalFocalMm: entry.canonicalFocalMm,
      rigMode: entry.rigMode,
      eyelineAxis: entry.eyelineAxis,
      isReusedCam,
      reusedCamFromShotId,
      sceneTimelineStartFrame24: startFrame,
      sceneTimelineEndFrame24: endFrame,
      frames24,
    });
  }

  return {
    cameraPool: pool,
    assignments,
    totalSceneFrames24: Math.max(24, cursorFrame - 1),
  };
}

/**
 * Builds the Tier 2 Scene Stage & Lighting Rig + Master Camera Pool descriptor
 * displayed inside the Scene Header Box (`3D Previz · Blender` mode).
 */
export function buildBlenderSceneStageSpec(params: {
  sceneNumber: number;
  sceneCode: string;
  slugline: string;
  era: string;
  lightingClock: LightingClock;
  primaryRoomHandle: `@${string}`;
  primaryRoomLabel: string;
  sharedSceneNumbers: number[];
  castRigs: Array<{ handle: `@${string}`; label: string; isCat: boolean }>;
  propProxies: Array<{ handle: `@${string}`; label: string }>;
  cameraPool: BlenderCameraPoolEntry[];
  negativeSurfaceLock?: string;
}): BlenderSceneStageSpec {
  const identity = normalizeWorldLocationIdentity(
    params.primaryRoomHandle,
    params.primaryRoomLabel,
  );
  const eraYear = /\b(19\d{2}|20\d{2})\b/.exec(params.era)?.[1] ?? '1981';

  const lightingRigLabel =
    params.lightingClock === 'NIGHT'
      ? 'NIGHT · 2400K practical lamp + 6500K moon fill'
      : params.lightingClock === 'DUSK'
        ? 'DUSK · 3000K amber sun raking + cool interior fill'
        : `DAY · 3800K ${eraYear} sun portal`;

  const sharedScenes =
    params.sharedSceneNumbers.length > 0
      ? params.sharedSceneNumbers
      : [params.sceneNumber];
  const worldSet = buildProjectWorldSetsFromSceneInputs(
    sharedScenes.map((sn) => ({
      sceneNumber: sn,
      slugline: params.slugline,
      lightingClock: params.lightingClock,
      primaryRoomHandle: params.primaryRoomHandle,
      primaryRoomLabel: params.primaryRoomLabel,
      negativeSurfaceLock: params.negativeSurfaceLock,
    })),
  )[0]!;

  const patchedWorldPrompt = worldSet.worldSetPrompt;

  const camPoolLines = params.cameraPool.map(
    (c) =>
      `  • ${c.camId} (${c.canonicalFocalMm}mm prime · ${c.roleLabel} · ${c.rigMode === 'handheld_phone_track' ? 'Phone Tracked' : c.rigMode === 'dolly_pan_track' ? 'Dolly Rail' : 'Locked Tripod'} · used on shots ${c.shotNumbers.join(', ')})`,
  );

  const stageLightingAndCastPrompt = [
    `[SCENE STAGE & LIGHTING RIG — 1x FOR ${params.sceneCode} (${params.slugline})]`,
    `Inherit World Collection: ${identity.blenderCollectionName} (${identity.worldHandle} — DO NOT REBUILD WALLS)`,
    `02_LIGHTING_${params.sceneCode}: ${lightingRigLabel}`,
    `03_CAST_RIGS_${params.sceneCode}: ${
      params.castRigs.length > 0
        ? params.castRigs
            .map((r) => `${r.handle} (${r.isCat ? '0.36m feline rig' : '1.72m biped mannequin'})`)
            .join(', ')
        : 'Empty stage pass (no character armatures)'
    }`,
    `04_PROPS_${params.sceneCode}: ${
      params.propProxies.length > 0
        ? params.propProxies.map((p) => `${p.handle} (${p.label})`).join(', ')
        : 'Standard stationary world-set furniture bounds'
    }`,
    `05_CAMERAS_${params.sceneCode} (${params.cameraPool.length} Reusable Master Cameras):`,
    ...camPoolLines,
  ].join('\n');

  return {
    sceneNumber: params.sceneNumber,
    sceneCode: params.sceneCode,
    worldSetId: identity.locationId,
    worldHandle: identity.worldHandle,
    worldCollectionName: identity.blenderCollectionName,
    sharedSceneNumbers: sharedScenes,
    lightingRigLabel,
    castRigs: params.castRigs,
    propProxies: params.propProxies,
    cameraPool: params.cameraPool,
    worldSetPrompt: patchedWorldPrompt,
    stageLightingAndCastPrompt,
  };
}
