// SPDX-License-Identifier: Apache-2.0
import {
  MOVIE_BIBLE_ENGINEERING_PROTOCOL,
  MOVIE_BIBLE_VERSION,
} from './movieBibleData';
import {
  STRICT_4K_15S_24FPS_ONLY,
  type VideoFfprobeMetadata,
  type VideoSpecOverride,
  assertLinearChronologicalOrder,
  validateVideoFfprobeSpec,
} from './pipelineRules';
import { type PlanMode } from './cinematographyCompiler';
import { resolveSceneAssetReuse, type SceneAssetResolution } from './sceneAutoResolver';

export const BATCH_PIPELINE_STEPS = [
  'PREFLIGHT',
  'COMPOSED_KEYFRAME',
  'VEO_EXTEND_15S',
  'FFMPEG_4K_MASTER',
  'FFPROBE_GATE_LOCKED',
] as const;

export type BatchPipelineStep = (typeof BATCH_PIPELINE_STEPS)[number];

export type CheckpointRollStatus = 'PENDING' | 'COMPLETED_LOCKED' | 'FAILED_SPEC_GATE';

export interface CheckpointRollRecord {
  rollId: string;
  cutId: string;
  queueIndex: number;
  status: CheckpointRollStatus;
  completedStepIndex: number;
  lastCompletedStep: BatchPipelineStep | null;
  keyframePath: string;
  outputClipPath: string;
  ffprobeSpec?: VideoFfprobeMetadata | null;
  errorMessage?: string | null;
  updatedAtUtc: string;
}

export interface SceneCheckpointDocument {
  version: string;
  sceneNumber: number;
  strict4k15s24fpsOnly: boolean;
  maxVideoConcurrency: 1;
  currentRollId: string | null;
  completedRolls: Record<string, CheckpointRollRecord>;
  failedRolls: Record<string, CheckpointRollRecord>;
  updatedAtUtc: string;
}

export type DriveStreamPolicy = 'STREAM_FILES_NEVER_MIRROR';

export interface CloudDriveStorageRoutes {
  sceneNumber: number;
  sceneDir: string;
  scFolder: string;
  gcsBucket: string;
  gcsPrefix: string;
  driveRoot: string;
  driveStreamPolicy: DriveStreamPolicy;
  zeroLocalBloatPolicy: 'RENDER_VERIFY_UPLOAD_PURGE_SCRATCH';
  premiereProductionName: string;
  sceneProjectName: string;
  featureProjectName: string;
  stateDir: string;
  productionStateFile: string;
  directorLessonsFile: string;
  systemicBugEscalationsFile: string;
  sceneRootDrive: string;
  scRootDrive: string;
  sceneRootGcs: string;
  sceneCheckpointFile: string;
  keyframesDir: string;
  scKeyframesDir: string;
  clipsDir: string;
  rawRollsDir: string;
  premiereDir: string;
  scPremiereDir: string;
  audioStemsDir: string;
  featureAssemblyDir: string;
  featureAssemblyXmlFile: string;
}

export interface BatchQueuePlan {
  sceneNumber: number;
  maxVideoConcurrency: 1;
  batchSize: number;
  assetResolution: SceneAssetResolution;
  routes: CloudDriveStorageRoutes;
  preservedCompletedRollIds: string[];
  queuedRolls: Array<{
    rollId: string;
    cutId: string;
    queueIndex: number;
    title: string;
    singleKeyframeRef: string;
    outputClipPath: string;
  }>;
  skippedLockedRollIds: string[];
  blockedByAssetDeltaCount: number;
}

export interface DirectorLessonEntry {
  lessonId: string;
  sceneNumber: number;
  rollId: string;
  category: string;
  observation: string;
  preventiveGuard: string;
  recordedAtUtc: string;
}

export interface SystemicBugEscalationEntry {
  bugId: string;
  symptomKey: string;
  occurrenceCount: number;
  severity: 'WARNING' | 'BLOCKER';
  affectedScenes: number[];
  rootCause: string;
  recommendedFix: string;
  recordedAtUtc: string;
}

export interface ProductionStateLedger {
  version: string;
  strict4k15s24fpsOnly: boolean;
  currentSceneNumber: number;
  approvedSceneNumbers: number[];
  sceneStatuses: Record<
    string,
    {
      status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED_LOCKED' | 'FAILED_SPEC_GATE';
      completedRolls: number;
      totalRolls: number;
      updatedAtUtc: string;
    }
  >;
  updatedAtUtc: string;
}

function sanitizeSegment(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^A-Za-z0-9._/-]+/g, '-').replace(/^\/+|\/+$/g, '');
  return cleaned || fallback;
}

function sanitizeDriveRoot(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const isAbs = trimmed.startsWith('/');
  const parts = trimmed.split(/[/\\]+/).filter((p) => p && p !== '.');
  if (parts.some((p) => p === '..')) {
    throw new Error("driveRoot cannot contain '..' traversal segments.");
  }
  const safeParts = parts
    .map((p) => p.replace(/[^A-Za-z0-9._ @-]+/g, '-').trim())
    .filter(Boolean);
  if (safeParts.length === 0) return fallback;
  const joined = safeParts.join('/');
  return isAbs ? `/${joined}` : joined;
}

export function buildCloudDriveStorageRoutes(params: {
  sceneNumber: number;
  gcsBucket?: string;
  gcsPrefix?: string;
  driveRoot?: string;
}): CloudDriveStorageRoutes {
  const pad3 = String(params.sceneNumber).padStart(3, '0');
  const sceneDir = `scene_${pad3}`;
  const scFolder = `SC_${pad3}`;
  const gcsBucket = sanitizeSegment(
    params.gcsBucket ?? 'flores-movie-pipeline-artifacts',
    'flores-movie-pipeline-artifacts',
  ).replace(/\//g, '-');
  const gcsPrefix = sanitizeSegment(params.gcsPrefix ?? 'flores-feature', 'flores-feature');
  const driveRoot = sanitizeDriveRoot(params.driveRoot ?? 'production_drive', 'production_drive');
  const stateDir = `${driveRoot}/00_PROJECT_STATE`;
  const scRootDrive = `${driveRoot}/${scFolder}`;
  const featureAssemblyDir = `${driveRoot}/00_FEATURE_ASSEMBLY`;

  return {
    sceneNumber: params.sceneNumber,
    sceneDir,
    scFolder,
    gcsBucket,
    gcsPrefix,
    driveRoot,
    driveStreamPolicy: 'STREAM_FILES_NEVER_MIRROR',
    zeroLocalBloatPolicy: 'RENDER_VERIFY_UPLOAD_PURGE_SCRATCH',
    premiereProductionName: 'The_Me_Inside_of_Me_Production',
    sceneProjectName: `SC${pad3}.prproj`,
    featureProjectName: '00_FEATURE_ASSEMBLY.prproj',
    stateDir,
    productionStateFile: `${stateDir}/production_state.json`,
    directorLessonsFile: `${stateDir}/director_lessons.json`,
    systemicBugEscalationsFile: `${stateDir}/systemic_bug_escalations.json`,
    sceneRootDrive: scRootDrive,
    scRootDrive,
    sceneRootGcs: `gs://${gcsBucket}/${gcsPrefix}/${scFolder}`,
    sceneCheckpointFile: `${scRootDrive}/scene_checkpoint.json`,
    keyframesDir: `${scRootDrive}/02_KEYFRAMES`,
    scKeyframesDir: `${scRootDrive}/02_KEYFRAMES`,
    clipsDir: `${scRootDrive}/03_RAW_15S_4K_ROLLS`,
    rawRollsDir: `${scRootDrive}/03_RAW_15S_4K_ROLLS`,
    premiereDir: `${scRootDrive}/04_PREMIERE`,
    scPremiereDir: `${scRootDrive}/04_PREMIERE`,
    audioStemsDir: `${scRootDrive}/05_AUDIO_STEMS`,
    featureAssemblyDir,
    featureAssemblyXmlFile: `${featureAssemblyDir}/FEATURE_ASSEMBLY_24fps.xml`,
  };
}

export function createInitialSceneCheckpoint(sceneNumber: number): SceneCheckpointDocument {
  return {
    version: MOVIE_BIBLE_VERSION,
    sceneNumber,
    strict4k15s24fpsOnly: STRICT_4K_15S_24FPS_ONLY,
    maxVideoConcurrency: 1,
    currentRollId: null,
    completedRolls: {},
    failedRolls: {},
    updatedAtUtc: new Date().toISOString(),
  };
}

export function planSequentialBatchQueue(params: {
  sceneNumber: number;
  existingCheckpoint?: SceneCheckpointDocument | null;
  onlyRolls?: string[];
  batchSize?: number;
  maxVideoConcurrency?: number;
  existingFilePaths?: Iterable<string>;
  allowCutIns?: boolean;
  planMode?: PlanMode;
  gcsBucket?: string;
  gcsPrefix?: string;
  driveRoot?: string;
}): BatchQueuePlan {
  const concurrency = params.maxVideoConcurrency ?? 1;
  if (concurrency !== 1) {
    throw new Error(
      `Sequential Veo Lock violation: maxVideoConcurrency must be strictly 1 (got ${concurrency}). Never spawn parallel video generations.`,
    );
  }

  const assetResolution = resolveSceneAssetReuse({
    sceneNumber: params.sceneNumber,
    existingFilePaths: params.existingFilePaths,
    allowCutIns: params.allowCutIns ?? false,
    planMode: params.planMode,
    driveRoot: params.driveRoot,
  });
  assertLinearChronologicalOrder(assetResolution.linearQueueCutIds);

  const routes = buildCloudDriveStorageRoutes({
    sceneNumber: params.sceneNumber,
    gcsBucket: params.gcsBucket,
    gcsPrefix: params.gcsPrefix,
    driveRoot: params.driveRoot,
  });

  const onlySet = new Set(
    (params.onlyRolls ?? []).map((r) => r.trim()).filter(Boolean),
  );
  const completedMap = params.existingCheckpoint?.completedRolls ?? {};
  const preservedCompletedRollIds: string[] = [];
  const skippedLockedRollIds: string[] = [];
  const candidates: BatchQueuePlan['queuedRolls'] = [];

  for (const item of assetResolution.linearQueueItems) {
    const rollId = item.cutId;
    const prevLocked = completedMap[rollId];
    const isAlreadyLocked = prevLocked?.status === 'COMPLETED_LOCKED';

    if (onlySet.size > 0) {
      if (onlySet.has(rollId)) {
        candidates.push({ rollId, ...item });
      } else if (isAlreadyLocked) {
        preservedCompletedRollIds.push(rollId);
        skippedLockedRollIds.push(rollId);
      } else {
        skippedLockedRollIds.push(rollId);
      }
      continue;
    }

    if (isAlreadyLocked) {
      preservedCompletedRollIds.push(rollId);
      skippedLockedRollIds.push(rollId);
    } else {
      candidates.push({ rollId, ...item });
    }
  }

  const requestedBatchSize = Math.max(1, Math.round(params.batchSize ?? candidates.length));
  const queuedRolls = candidates.slice(0, requestedBatchSize);

  return {
    sceneNumber: params.sceneNumber,
    maxVideoConcurrency: 1,
    batchSize: requestedBatchSize,
    assetResolution,
    routes,
    preservedCompletedRollIds,
    queuedRolls,
    skippedLockedRollIds,
    blockedByAssetDeltaCount: assetResolution.deltaToGenerateCount,
  };
}

export type AtomicRollStepHandler = (ctx: {
  sceneNumber: number;
  rollId: string;
  cutId: string;
  queueIndex: number;
  step: BatchPipelineStep;
  stepIndex: number;
  routes: CloudDriveStorageRoutes;
}) => Promise<{
  keyframePath?: string;
  outputClipPath?: string;
  ffprobeSpec?: VideoFfprobeMetadata;
  videoSpecOverride?: VideoSpecOverride | null;
}>;

export interface BatchExecutionResult {
  checkpoint: SceneCheckpointDocument;
  executedRollIds: string[];
  preservedCompletedRollIds: string[];
  failedRollIds: string[];
  haltedOnFailure: boolean;
}

export async function executeSequentialBatchWithCheckpoint(params: {
  sceneNumber: number;
  existingCheckpoint?: SceneCheckpointDocument | null;
  onlyRolls?: string[];
  batchSize?: number;
  existingFilePaths?: Iterable<string>;
  allowCutIns?: boolean;
  planMode?: PlanMode;
  onStep: AtomicRollStepHandler;
  onCheckpointSave?: (checkpoint: SceneCheckpointDocument) => void | Promise<void>;
  gcsBucket?: string;
  gcsPrefix?: string;
  driveRoot?: string;
}): Promise<BatchExecutionResult> {
  const checkpoint: SceneCheckpointDocument = params.existingCheckpoint
    ? {
        ...params.existingCheckpoint,
        completedRolls: { ...params.existingCheckpoint.completedRolls },
        failedRolls: { ...params.existingCheckpoint.failedRolls },
      }
    : createInitialSceneCheckpoint(params.sceneNumber);

  const plan = planSequentialBatchQueue({
    sceneNumber: params.sceneNumber,
    existingCheckpoint: checkpoint,
    onlyRolls: params.onlyRolls,
    batchSize: params.batchSize,
    maxVideoConcurrency: 1,
    existingFilePaths: params.existingFilePaths,
    allowCutIns: params.allowCutIns,
    planMode: params.planMode,
    gcsBucket: params.gcsBucket,
    gcsPrefix: params.gcsPrefix,
    driveRoot: params.driveRoot,
  });

  const executedRollIds: string[] = [];
  const failedRollIds: string[] = [];
  let haltedOnFailure = false;

  for (const roll of plan.queuedRolls) {
    // Resume point: if sibling failed mid-steps previously and wasn't cleared, resume after lastCompletedStep
    const prevFail = checkpoint.failedRolls[roll.rollId];
    const startStepIdx =
      prevFail && prevFail.completedStepIndex >= 0 && prevFail.completedStepIndex < BATCH_PIPELINE_STEPS.length - 1
        ? prevFail.completedStepIndex + 1
        : 0;

    let keyframePath =
      prevFail?.keyframePath ??
      `${plan.routes.scKeyframesDir}/${roll.cutId}.png`;
    let outputClipPath =
      prevFail?.outputClipPath ??
      `${plan.routes.rawRollsDir}/${roll.cutId}.mov`;
    let ffprobeSpec: VideoFfprobeMetadata | null = prevFail?.ffprobeSpec ?? null;
    let videoSpecOverride: VideoSpecOverride | null = null;

    checkpoint.currentRollId = roll.rollId;
    delete checkpoint.failedRolls[roll.rollId];

    let rollFailed = false;
    let completedStepIdx = startStepIdx - 1;

    for (let sIdx = startStepIdx; sIdx < BATCH_PIPELINE_STEPS.length; sIdx += 1) {
      const step = BATCH_PIPELINE_STEPS[sIdx];
      try {
        const res = await params.onStep({
          sceneNumber: params.sceneNumber,
          rollId: roll.rollId,
          cutId: roll.cutId,
          queueIndex: roll.queueIndex,
          step,
          stepIndex: sIdx,
          routes: plan.routes,
        });
        if (res.keyframePath) keyframePath = res.keyframePath;
        if (res.outputClipPath) outputClipPath = res.outputClipPath;
        if (res.ffprobeSpec) ffprobeSpec = res.ffprobeSpec;
        if (res.videoSpecOverride !== undefined) videoSpecOverride = res.videoSpecOverride;

        if (step === 'FFPROBE_GATE_LOCKED') {
          if (!ffprobeSpec) {
            throw new Error(
              `Missing ffprobe metadata at FFPROBE_GATE_LOCKED for roll '${roll.rollId}'.`,
            );
          }
          const gate = validateVideoFfprobeSpec(ffprobeSpec, {
            strict4k15s24fpsOnly: STRICT_4K_15S_24FPS_ONLY,
            videoSpecOverride,
          });
          if (!gate.valid) {
            throw new Error(`FAILED_SPEC_GATE: ${gate.errors.join(' | ')}`);
          }
        }

        completedStepIdx = sIdx;
        if (sIdx < BATCH_PIPELINE_STEPS.length - 1) {
          // Persist partial progress on failedRolls slot only if interrupted later, or update state safely
          checkpoint.updatedAtUtc = new Date().toISOString();
          await params.onCheckpointSave?.(checkpoint);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        checkpoint.failedRolls[roll.rollId] = {
          rollId: roll.rollId,
          cutId: roll.cutId,
          queueIndex: roll.queueIndex,
          status: 'FAILED_SPEC_GATE',
          completedStepIndex: completedStepIdx,
          lastCompletedStep:
            completedStepIdx >= 0 ? BATCH_PIPELINE_STEPS[completedStepIdx] : null,
          keyframePath,
          outputClipPath,
          ffprobeSpec,
          errorMessage: msg,
          updatedAtUtc: new Date().toISOString(),
        };
        delete checkpoint.completedRolls[roll.rollId];
        checkpoint.currentRollId = null;
        checkpoint.updatedAtUtc = new Date().toISOString();
        await params.onCheckpointSave?.(checkpoint);
        failedRollIds.push(roll.rollId);
        rollFailed = true;
        haltedOnFailure = true;
        break;
      }
    }

    if (rollFailed) {
      break;
    }

    checkpoint.completedRolls[roll.rollId] = {
      rollId: roll.rollId,
      cutId: roll.cutId,
      queueIndex: roll.queueIndex,
      status: 'COMPLETED_LOCKED',
      completedStepIndex: BATCH_PIPELINE_STEPS.length - 1,
      lastCompletedStep: 'FFPROBE_GATE_LOCKED',
      keyframePath,
      outputClipPath,
      ffprobeSpec,
      errorMessage: null,
      updatedAtUtc: new Date().toISOString(),
    };
    checkpoint.currentRollId = null;
    checkpoint.updatedAtUtc = new Date().toISOString();
    await params.onCheckpointSave?.(checkpoint);
    executedRollIds.push(roll.rollId);
  }

  return {
    checkpoint,
    executedRollIds,
    preservedCompletedRollIds: plan.preservedCompletedRollIds,
    failedRollIds,
    haltedOnFailure,
  };
}

export function buildUpdatedProductionStateLedger(params: {
  existing?: ProductionStateLedger | null;
  checkpoint: SceneCheckpointDocument;
  totalRollsInScene: number;
}): ProductionStateLedger {
  const approvedNums = Object.entries(MOVIE_BIBLE_ENGINEERING_PROTOCOL.approvedScenes ?? {})
    .filter(([, v]) => v.status === 'LOCKED_APPROVED')
    .map(([k]) => Number(k))
    .filter((n) => Number.isInteger(n))
    .sort((a, b) => a - b);

  const completedCount = Object.values(params.checkpoint.completedRolls).filter(
    (r) => r.status === 'COMPLETED_LOCKED',
  ).length;
  const failedCount = Object.keys(params.checkpoint.failedRolls).length;
  const status =
    failedCount > 0
      ? 'FAILED_SPEC_GATE'
      : completedCount >= params.totalRollsInScene && params.totalRollsInScene > 0
        ? 'COMPLETED_LOCKED'
        : completedCount > 0
          ? 'IN_PROGRESS'
          : 'PENDING';

  const base: ProductionStateLedger = params.existing ?? {
    version: MOVIE_BIBLE_VERSION,
    strict4k15s24fpsOnly: STRICT_4K_15S_24FPS_ONLY,
    currentSceneNumber: MOVIE_BIBLE_ENGINEERING_PROTOCOL.currentSceneNumber,
    approvedSceneNumbers: approvedNums,
    sceneStatuses: {},
    updatedAtUtc: new Date().toISOString(),
  };

  return {
    ...base,
    version: MOVIE_BIBLE_VERSION,
    strict4k15s24fpsOnly: STRICT_4K_15S_24FPS_ONLY,
    sceneStatuses: {
      ...base.sceneStatuses,
      [String(params.checkpoint.sceneNumber)]: {
        status,
        completedRolls: completedCount,
        totalRolls: params.totalRollsInScene,
        updatedAtUtc: new Date().toISOString(),
      },
    },
    updatedAtUtc: new Date().toISOString(),
  };
}

export function upsertSystemicBugEscalation(
  existing: SystemicBugEscalationEntry[],
  entry: {
    symptomKey: string;
    sceneNumber: number;
    rootCause: string;
    recommendedFix: string;
    forceBlocker?: boolean;
  },
): SystemicBugEscalationEntry[] {
  const now = new Date().toISOString();
  const idx = existing.findIndex((e) => e.symptomKey === entry.symptomKey);
  if (idx >= 0) {
    const prev = existing[idx];
    const nextCount = prev.occurrenceCount + 1;
    const scenes = Array.from(new Set([...prev.affectedScenes, entry.sceneNumber])).sort(
      (a, b) => a - b,
    );
    const updated: SystemicBugEscalationEntry = {
      ...prev,
      occurrenceCount: nextCount,
      severity: nextCount >= 2 || entry.forceBlocker ? 'BLOCKER' : prev.severity,
      affectedScenes: scenes,
      rootCause: entry.rootCause,
      recommendedFix: entry.recommendedFix,
      recordedAtUtc: now,
    };
    return [...existing.slice(0, idx), updated, ...existing.slice(idx + 1)];
  }
  return [
    ...existing,
    {
      bugId: `BUG-${String(existing.length + 1).padStart(3, '0')}`,
      symptomKey: entry.symptomKey,
      occurrenceCount: 1,
      severity: entry.forceBlocker ? 'BLOCKER' : 'WARNING',
      affectedScenes: [entry.sceneNumber],
      rootCause: entry.rootCause,
      recommendedFix: entry.recommendedFix,
      recordedAtUtc: now,
    },
  ];
}
