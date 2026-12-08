// SPDX-License-Identifier: Apache-2.0
import {
  CHARACTER_REFERENCE_BIBLE,
  MASTER_LOCATION_BIBLE,
  MOVIE_BIBLE_ENGINEERING_PROTOCOL,
  SCREENPLAY_135_SCENES,
  type ApprovedSceneLockSpec,
  type ScreenplaySceneSpec,
} from './movieBibleData';
import {
  resolveCharacterReferenceEntry,
  resolvePropReferencePath,
  resolveRoomReferencePath,
} from './referenceManifest';
import { assertLinearChronologicalOrder } from './pipelineRules';
import {
  type PlanMode,
  compileSceneShotList,
  resolveDefaultPlanMode,
} from './cinematographyCompiler';

export type AssetReuseStatus = 'REUSED_LOCKED' | 'DELTA_TO_GENERATE';

export interface ResolvedAssetDelta {
  assetKind: 'room' | 'character' | 'prop';
  refId: string;
  filePath: string;
  status: AssetReuseStatus;
  inheritedFromScene: number | null;
  reason: string;
}

export interface LinearQueueCutItem {
  queueIndex: number;
  cutId: string;
  title: string;
  singleKeyframeRef: string;
  outputClipPath: string;
}

export interface SceneAssetResolution {
  sceneNumber: number;
  sceneTitle: string;
  slugline: string;
  locationKey: string;
  planMode: PlanMode;
  room: ResolvedAssetDelta;
  characters: ResolvedAssetDelta[];
  props: ResolvedAssetDelta[];
  reusedLockedCount: number;
  deltaToGenerateCount: number;
  linearQueueCutIds: string[];
  linearQueueItems: LinearQueueCutItem[];
  readyForLinearShotQueue: boolean;
}

export function resolveScreenplaySceneByNumber(sceneNumber: number): ScreenplaySceneSpec {
  const found = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === sceneNumber);
  if (!found) {
    throw new Error(`Scene number ${sceneNumber} not found in movie_bible_135.json (valid range 1..135).`);
  }
  return found;
}

export function resolveSceneAssetReuse(params: {
  sceneNumber: number;
  approvedScenes?: Record<string, ApprovedSceneLockSpec>;
  existingFilePaths?: Iterable<string>;
  allowCutIns?: boolean;
  planMode?: PlanMode;
  driveRoot?: string;
}): SceneAssetResolution {
  const scene = resolveScreenplaySceneByNumber(params.sceneNumber);
  const locationKey = scene.locationKey;
  const locationSpec = MASTER_LOCATION_BIBLE[locationKey];
  if (!locationSpec) {
    throw new Error(`Location key '${locationKey}' missing from MASTER_LOCATION_BIBLE.`);
  }

  const approvedMap =
    params.approvedScenes ?? MOVIE_BIBLE_ENGINEERING_PROTOCOL.approvedScenes ?? {};
  const existingSet = new Set(
    Array.from(params.existingFilePaths ?? []).map((p) => p.trim().replace(/^\/+/, '')),
  );

  // Build reverse index from locked assets in strictly earlier LOCKED_APPROVED scenes
  const lockedRoomSource = new Map<string, number>();
  const lockedCharSource = new Map<string, number>();
  const lockedPropSource = new Map<string, number>();

  for (const [sceneKey, lock] of Object.entries(approvedMap)) {
    const lockedNum = Number(sceneKey);
    if (
      !Number.isInteger(lockedNum) ||
      lockedNum >= scene.sceneNumber ||
      lock.status !== 'LOCKED_APPROVED'
    ) {
      continue;
    }
    if (lock.canonicalRoomRef && !lockedRoomSource.has(lock.canonicalRoomRef)) {
      lockedRoomSource.set(lock.canonicalRoomRef, lockedNum);
    }
    for (const cRef of lock.approvedCharacterRefs ?? []) {
      if (cRef && !lockedCharSource.has(cRef)) {
        lockedCharSource.set(cRef, lockedNum);
      }
    }
    for (const pRef of lock.approvedPropRefs ?? []) {
      if (pRef && !lockedPropSource.has(pRef)) {
        lockedPropSource.set(pRef, lockedNum);
      }
    }
  }

  const roomRef = locationSpec.canonicalRoomRef;
  const roomFilePath = resolveRoomReferencePath(roomRef);
  const roomInherited = lockedRoomSource.get(roomRef) ?? null;
  const roomReused = roomInherited !== null || existingSet.has(roomFilePath);
  const roomDelta: ResolvedAssetDelta = {
    assetKind: 'room',
    refId: roomRef,
    filePath: roomFilePath,
    status: roomReused ? 'REUSED_LOCKED' : 'DELTA_TO_GENERATE',
    inheritedFromScene: roomInherited,
    reason:
      roomInherited !== null
        ? `Reusing locked room 360° master from approved Scene ${String(roomInherited).padStart(3, '0')}`
        : existingSet.has(roomFilePath)
          ? 'Found verified room file on disk'
          : 'New location plate required before Stage 1 keyframes',
  };

  const characters: ResolvedAssetDelta[] = scene.characterKeys
    .map((ck) => CHARACTER_REFERENCE_BIBLE[ck])
    .filter(Boolean)
    .map((spec) => {
      const entry = resolveCharacterReferenceEntry(spec.lookRefId);
      const inherited = lockedCharSource.get(spec.lookRefId) ?? null;
      const reused = inherited !== null || existingSet.has(entry.filePath);
      return {
        assetKind: 'character',
        refId: spec.lookRefId,
        filePath: entry.filePath,
        status: reused ? 'REUSED_LOCKED' : 'DELTA_TO_GENERATE',
        inheritedFromScene: inherited,
        reason:
          inherited !== null
            ? `Reusing locked character turnaround from approved Scene ${String(inherited).padStart(3, '0')}`
            : existingSet.has(entry.filePath)
              ? 'Found verified character sheet on disk'
              : `Generate new single-character look sheet for '${spec.lookRefId}'`,
      };
    });

  const props: ResolvedAssetDelta[] = locationSpec.canonicalProps.map((propRef) => {
    const filePath = resolvePropReferencePath(propRef);
    const inherited = lockedPropSource.get(propRef) ?? null;
    const reused = inherited !== null || existingSet.has(filePath);
    return {
      assetKind: 'prop',
      refId: propRef,
      filePath,
      status: reused ? 'REUSED_LOCKED' : 'DELTA_TO_GENERATE',
      inheritedFromScene: inherited,
      reason:
        inherited !== null
          ? `Reusing locked prop sheet from approved Scene ${String(inherited).padStart(3, '0')}`
          : existingSet.has(filePath)
            ? 'Found verified prop sheet on disk'
            : `Generate missing prop sheet delta '${propRef}'`,
    };
  });

  const allDeltas = [roomDelta, ...characters, ...props];
  const reusedLockedCount = allDeltas.filter((d) => d.status === 'REUSED_LOCKED').length;
  const deltaToGenerateCount = allDeltas.filter((d) => d.status === 'DELTA_TO_GENERATE').length;

  const pad3 = String(scene.sceneNumber).padStart(3, '0');
  const scFolder = `SC_${pad3}`;
  const dRoot = (params.driveRoot?.trim() || 'production_drive').replace(/\/+$/, '');
  const effectivePlanMode = params.planMode ?? resolveDefaultPlanMode(scene);
  const cuts = compileSceneShotList(
    scene.sceneNumber,
    {},
    params.allowCutIns ?? false,
    { planMode: effectivePlanMode },
  );
  const linearQueueCutIds = cuts.map((c) => c.cutId);
  assertLinearChronologicalOrder(linearQueueCutIds);

  const linearQueueItems: LinearQueueCutItem[] = cuts.map((cut, queueIndex) => ({
    queueIndex,
    cutId: cut.cutId,
    title: cut.title,
    singleKeyframeRef: cut.singleKeyframeRef,
    outputClipPath: `${dRoot}/${scFolder}/03_RAW_15S_4K_ROLLS/${cut.cutId}.mov`,
  }));

  return {
    sceneNumber: scene.sceneNumber,
    sceneTitle: scene.title,
    slugline: scene.slugline,
    locationKey,
    planMode: effectivePlanMode,
    room: roomDelta,
    characters,
    props,
    reusedLockedCount,
    deltaToGenerateCount,
    linearQueueCutIds,
    linearQueueItems,
    readyForLinearShotQueue: deltaToGenerateCount === 0,
  };
}
