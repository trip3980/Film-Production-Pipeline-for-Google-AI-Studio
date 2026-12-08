// SPDX-License-Identifier: Apache-2.0
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { autoCropPngLetterboxBars } from './src/lib/pngLetterboxCrop.ts';
import {
  DEFAULT_ANIMATION_RULES,
  RAW_SHEET_IMAGE_REF_REGEX,
  validateVideoFfprobeSpec,
  type VideoFfprobeMetadata,
  type VideoSpecOverride,
} from './src/lib/pipelineRules.ts';
import {
  buildCloudDriveStorageRoutes,
  buildUpdatedProductionStateLedger,
  createInitialSceneCheckpoint,
  planSequentialBatchQueue,
  type CloudDriveStorageRoutes,
  type ProductionStateLedger,
  type SceneCheckpointDocument,
} from './src/lib/batchRenderOrchestrator.ts';
import { executeZeroLocalBloatUploadAndPurge } from './src/lib/cloudDrivePurgeRunner.ts';
import {
  buildFeatureAssemblyXmemlXml,
  compilePremierePackage,
  getCodecContainerExtension,
  type FeatureAssemblyEntry,
  type PremiereCodecProfile,
} from './src/lib/premierePackageExporter.ts';
import { buildCanonicalSceneEdl, type PlanMode } from './src/lib/cinematographyCompiler.ts';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const WORKSPACE_ROOT = path.resolve(__dirname);
const PUBLIC_ROOT = path.resolve(WORKSPACE_ROOT, 'public');
const DEFAULT_DRIVE_ROOT = path.resolve(WORKSPACE_ROOT, 'production_drive');
const RENDERS_ROOT = path.resolve(WORKSPACE_ROOT, 'renders');
const DIST_ROOT = path.resolve(WORKSPACE_ROOT, 'dist');

const SAFE_SEGMENT_REGEX = /^[A-Za-z0-9._-]{1,80}$/;
const RESERVED_WORKSPACE_DIRS = new Set([
  'src',
  'public',
  'tests',
  'node_modules',
  'dist',
  'build',
  'coverage',
  'renders',
  'venv',
  'scripts',
]);
const ALLOWED_IMAGE_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
]);

function isConfinedTo(resolvedPath: string, baseRoot: string): boolean {
  return resolvedPath.startsWith(baseRoot + path.sep);
}

function isConfinedRealpath(targetPath: string, baseRoot: string): boolean {
  try {
    const realTarget = fs.realpathSync(targetPath);
    const realBase = fs.existsSync(baseRoot) ? fs.realpathSync(baseRoot) : baseRoot;
    return realTarget === realBase || realTarget.startsWith(realBase + path.sep);
  } catch {
    return false;
  }
}

function readJsonSafe<T>(filePath: string, baseRoot: string): T | null {
  if (!isConfinedTo(filePath, baseRoot) || !fs.existsSync(filePath)) {
    return null;
  }
  if (!isConfinedRealpath(filePath, baseRoot)) {
    return null;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

function toWorkspacePosix(resolvedPath: string): string {
  return path.relative(WORKSPACE_ROOT, resolvedPath).split(path.sep).join('/');
}

function validateSafeSegment(raw: unknown, label: string): string {
  if (typeof raw !== 'string' || !SAFE_SEGMENT_REGEX.test(raw.trim())) {
    throw new Error(`Invalid ${label}: expected 1-80 alphanumeric, dot, underscore, or hyphen characters.`);
  }
  const segment = raw.trim();
  if (segment === '.' || segment === '..' || segment.includes('..')) {
    throw new Error(`Invalid ${label}: relative traversal tokens are not permitted.`);
  }
  return segment;
}

function parseCodecProfile(raw: unknown): PremiereCodecProfile {
  if (raw === 'h264') return 'h264';
  if (raw === 'prores') return 'prores';
  return 'prores_lt';
}

function parsePlanMode(raw: unknown): PlanMode | undefined {
  if (raw === 'COVERAGE_REELS' || raw === 'INTERCUT_TIMELINE') {
    return raw;
  }
  return undefined;
}

function resolveSafeDriveRootRel(rawDriveRoot?: unknown): string {
  const raw =
    typeof rawDriveRoot === 'string' && rawDriveRoot.trim()
      ? rawDriveRoot.trim()
      : process.env.FLORES_DRIVE_ROOT || 'production_drive';
  if (raw.includes('\0') || raw.includes('..')) {
    throw new Error('driveRoot cannot contain null bytes or parent directory traversal.');
  }
  const resolved = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(WORKSPACE_ROOT, raw);
  if (!isConfinedTo(resolved, WORKSPACE_ROOT)) {
    throw new Error('driveRoot must remain confined inside workspace root.');
  }
  const rel = toWorkspacePosix(resolved);
  const segments = rel.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new Error('driveRoot cannot resolve to the workspace root itself.');
  }
  if (segments.some((seg) => seg.startsWith('.'))) {
    throw new Error('driveRoot cannot target hidden or dot-prefixed directories.');
  }
  if (RESERVED_WORKSPACE_DIRS.has(segments[0].toLowerCase())) {
    throw new Error(`driveRoot cannot target reserved workspace directory '${segments[0]}'.`);
  }
  return rel || 'production_drive';
}

function parseSceneNumberFromInput(rawSceneNumber: unknown, rawSceneDir: unknown): number {
  if (rawSceneNumber !== undefined && rawSceneNumber !== null && String(rawSceneNumber).trim() !== '') {
    const n = Number(rawSceneNumber);
    if (Number.isInteger(n) && n >= 1 && n <= 135) {
      return n;
    }
    throw new Error(`Invalid sceneNumber '${String(rawSceneNumber)}' (expected integer 1..135).`);
  }
  if (typeof rawSceneDir === 'string') {
    const m = /^(?:SC_|scene_)(\d{1,3})$/i.exec(rawSceneDir.trim());
    if (m) {
      const n = Number(m[1]);
      if (Number.isInteger(n) && n >= 1 && n <= 135) {
        return n;
      }
    }
  }
  throw new Error('Valid sceneNumber (1..135) or sceneDir (SC_NNN / scene_NNN) is required.');
}

function resolveCanonicalAssetPaths(params: {
  sceneNumber: number;
  cutId: string;
  codec?: PremiereCodecProfile;
  driveRoot?: unknown;
  gcsBucket?: string;
  gcsPrefix?: string;
}) {
  const safeCut = validateSafeSegment(params.cutId, 'cutId');
  const codec = params.codec ?? 'prores_lt';
  const ext = getCodecContainerExtension(codec);
  const driveRootRel = resolveSafeDriveRootRel(params.driveRoot);
  const routes = buildCloudDriveStorageRoutes({
    sceneNumber: params.sceneNumber,
    gcsBucket: params.gcsBucket,
    gcsPrefix: params.gcsPrefix,
    driveRoot: driveRootRel,
  });

  const keyframeDisk = path.resolve(WORKSPACE_ROOT, routes.scKeyframesDir, `${safeCut}.png`);
  const clipDisk = path.resolve(WORKSPACE_ROOT, routes.rawRollsDir, `${safeCut}${ext}`);
  const altExt = ext === '.mov' ? '.mp4' : '.mov';
  const altClipDisk = path.resolve(WORKSPACE_ROOT, routes.rawRollsDir, `${safeCut}${altExt}`);
  const legacyKeyframeDisk = path.resolve(RENDERS_ROOT, routes.sceneDir, 'keyframes', `${safeCut}.png`);
  const legacyClipDisk = path.resolve(RENDERS_ROOT, routes.sceneDir, 'clips', `${safeCut}.mp4`);

  if (!isConfinedTo(keyframeDisk, WORKSPACE_ROOT) || !isConfinedTo(clipDisk, WORKSPACE_ROOT)) {
    throw new Error('Resolved scene asset path escaped workspace root.');
  }

  return {
    safeCut,
    codec,
    routes,
    driveRootRel,
    keyframeDisk,
    clipDisk,
    altClipDisk,
    legacyKeyframeDisk,
    legacyClipDisk,
  };
}

function writeJsonAtomic(diskPath: string, data: unknown): void {
  if (!isConfinedTo(diskPath, WORKSPACE_ROOT)) {
    throw new Error('JSON ledger path escaped workspace root.');
  }
  fs.mkdirSync(path.dirname(diskPath), { recursive: true });
  const tmpPath = `${diskPath}.tmp.json`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
  fs.renameSync(tmpPath, diskPath);
}

function persistCheckpointAndProjectLedgers(params: {
  routes: CloudDriveStorageRoutes;
  sceneNumber: number;
  cutId: string;
  keyframePath: string;
  outputClipPath: string;
  ffprobeSpec: VideoFfprobeMetadata;
  totalRollsInScene: number;
}): { checkpoint: SceneCheckpointDocument; productionState: ProductionStateLedger } {
  const ckptDisk = path.resolve(WORKSPACE_ROOT, params.routes.sceneCheckpointFile);
  const existingCkpt = readJsonSafe<SceneCheckpointDocument>(ckptDisk, WORKSPACE_ROOT);
  const ckpt: SceneCheckpointDocument =
    existingCkpt && existingCkpt.completedRolls && existingCkpt.failedRolls
      ? existingCkpt
      : createInitialSceneCheckpoint(params.sceneNumber);
  delete ckpt.failedRolls[params.cutId];
  ckpt.currentRollId = null;
  ckpt.completedRolls[params.cutId] = {
    rollId: params.cutId,
    cutId: params.cutId,
    queueIndex: Object.keys(ckpt.completedRolls).length,
    status: 'COMPLETED_LOCKED',
    completedStepIndex: 4,
    lastCompletedStep: 'FFPROBE_GATE_LOCKED',
    keyframePath: params.keyframePath,
    outputClipPath: params.outputClipPath,
    ffprobeSpec: params.ffprobeSpec,
    errorMessage: null,
    updatedAtUtc: new Date().toISOString(),
  };
  ckpt.updatedAtUtc = new Date().toISOString();
  writeJsonAtomic(ckptDisk, ckpt);

  const stateDisk = path.resolve(WORKSPACE_ROOT, params.routes.productionStateFile);
  const existingState = readJsonSafe<ProductionStateLedger>(stateDisk, WORKSPACE_ROOT);
  const productionState = buildUpdatedProductionStateLedger({
    existing: existingState,
    checkpoint: ckpt,
    totalRollsInScene: params.totalRollsInScene,
  });
  writeJsonAtomic(stateDisk, productionState);

  const lessonsDisk = path.resolve(WORKSPACE_ROOT, params.routes.directorLessonsFile);
  if (isConfinedTo(lessonsDisk, WORKSPACE_ROOT) && !fs.existsSync(lessonsDisk)) {
    writeJsonAtomic(lessonsDisk, []);
  }
  const bugsDisk = path.resolve(WORKSPACE_ROOT, params.routes.systemicBugEscalationsFile);
  if (isConfinedTo(bugsDisk, WORKSPACE_ROOT) && !fs.existsSync(bugsDisk)) {
    writeJsonAtomic(bugsDisk, []);
  }
  return { checkpoint: ckpt, productionState };
}

function resolveExistingReferenceFile(relOrPublicPath: string): { diskPath: string; mimeType: string } | null {
  const trimmed = relOrPublicPath.trim().replace(/^\/+/, '');
  if (!trimmed || trimmed.includes('\0') || trimmed.includes('..')) {
    return null;
  }
  const candidateFromWorkspace = path.resolve(WORKSPACE_ROOT, trimmed);
  const candidateFromPublic = path.resolve(PUBLIC_ROOT, trimmed);
  const driveRootDisk = resolveSafeDriveRootRel() === 'production_drive'
    ? DEFAULT_DRIVE_ROOT
    : path.resolve(WORKSPACE_ROOT, resolveSafeDriveRootRel());

  const allowedRoots = [PUBLIC_ROOT, DEFAULT_DRIVE_ROOT, driveRootDisk, RENDERS_ROOT];
  let resolved: string | null = null;
  let matchedRoot: string | null = null;

  for (const root of allowedRoots) {
    if (isConfinedTo(candidateFromWorkspace, root)) {
      resolved = candidateFromWorkspace;
      matchedRoot = root;
      break;
    }
  }
  if (!resolved && isConfinedTo(candidateFromPublic, PUBLIC_ROOT)) {
    resolved = candidateFromPublic;
    matchedRoot = PUBLIC_ROOT;
  }

  if (
    !resolved ||
    !matchedRoot ||
    !fs.existsSync(resolved) ||
    !fs.statSync(resolved).isFile() ||
    !isConfinedRealpath(resolved, matchedRoot)
  ) {
    return null;
  }
  const realResolved = fs.realpathSync(resolved);
  const lower = realResolved.toLowerCase();
  if (lower.endsWith('.png')) {
    return { diskPath: realResolved, mimeType: 'image/png' };
  }
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return { diskPath: realResolved, mimeType: 'image/jpeg' };
  }
  return null;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Check or select your API key in Settings > Secrets.',
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractImageBase64(interaction: unknown): { data: string; mimeType: string } | null {
  const obj = interaction as {
    output_image?: { data?: string; mime_type?: string } | null;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; mime_type?: string }>;
    }>;
  };
  if (obj?.output_image?.data) {
    return {
      data: obj.output_image.data,
      mimeType: obj.output_image.mime_type || 'image/png',
    };
  }
  for (const step of obj?.steps ?? []) {
    if (step.type === 'model_output') {
      const img = step.content?.find((c) => c.type === 'image' && Boolean(c.data));
      if (img?.data) {
        return {
          data: img.data,
          mimeType: img.mime_type || 'image/png',
        };
      }
    }
  }
  return null;
}

function extractVideoBase64(interaction: unknown): { data: string; mimeType: string } | null {
  const obj = interaction as {
    output_video?: { data?: string; mime_type?: string } | null;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; data?: string; mime_type?: string }>;
    }>;
  };
  if (obj?.output_video?.data) {
    return {
      data: obj.output_video.data,
      mimeType: obj.output_video.mime_type || 'video/mp4',
    };
  }
  for (const step of obj?.steps ?? []) {
    if (step.type === 'model_output') {
      const vid = step.content?.find((c) => c.type === 'video' && Boolean(c.data));
      if (vid?.data) {
        return {
          data: vid.data,
          mimeType: vid.mime_type || 'video/mp4',
        };
      }
    }
  }
  return null;
}

async function probeVideoFfprobeMetadata(filePath: string): Promise<VideoFfprobeMetadata> {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,width,height,r_frame_rate,nb_frames,sample_rate:format=duration',
    '-of',
    'json',
    filePath,
  ]);
  const parsed = JSON.parse(stdout || '{}') as {
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      nb_frames?: string | number;
      sample_rate?: string | number;
    }>;
    format?: { duration?: string | number };
  };
  const streams = parsed.streams ?? [];
  const vStream = streams.find((s) => s.codec_type === 'video') ?? {};
  const aStream = streams.find((s) => s.codec_type === 'audio');
  const durationSec = Number(parsed.format?.duration ?? 0);
  const rawNbFrames = Number(vStream.nb_frames ?? 0);
  const fpsVal = vStream.r_frame_rate?.includes('/')
    ? Number(vStream.r_frame_rate.split('/')[0]) / (Number(vStream.r_frame_rate.split('/')[1]) || 1)
    : Number(vStream.r_frame_rate || 24);
  const nbFrames =
    Number.isFinite(rawNbFrames) && rawNbFrames > 0
      ? Math.round(rawNbFrames)
      : Math.round(durationSec * (Number.isFinite(fpsVal) && fpsVal > 0 ? fpsVal : 24));
  const sampleRateHz = aStream?.sample_rate != null ? Number(aStream.sample_rate) : null;
  return {
    width: Number(vStream.width ?? 0),
    height: Number(vStream.height ?? 0),
    rFrameRate: String(vStream.r_frame_rate ?? '0/1'),
    nbFrames,
    durationSec,
    sampleRateHz: Number.isFinite(sampleRateHz as number) ? sampleRateHz : null,
  };
}

async function extractLastFramePng(clipPath: string, outPngPath: string): Promise<void> {
  await execFileAsync('ffmpeg', [
    '-nostdin',
    '-y',
    '-v',
    'error',
    '-sseof',
    '-0.05',
    '-i',
    clipPath,
    '-frames:v',
    '1',
    '-update',
    '1',
    outPngPath,
  ]);
}

async function masterSingleClipTo4k15s24fps(params: {
  inputClipPaths: string[];
  outputClipPath: string;
  codec?: PremiereCodecProfile;
  videoSpecOverride?: VideoSpecOverride | null;
}): Promise<VideoFfprobeMetadata> {
  const ov = params.videoSpecOverride ?? null;
  const codec = params.codec ?? 'prores_lt';
  const isProres = codec === 'prores_lt' || codec === 'prores';
  const targetWidth = ov?.width ?? 3840;
  const targetHeight = ov?.height ?? 2160;
  const targetFps = ov?.fps ?? 24;
  const targetDurationSec = ov?.durationSec ?? 15.0;
  const targetFrames = Math.round(targetDurationSec * targetFps);
  const pixFmt = isProres ? 'yuv422p10le' : 'yuv420p';

  const probes = await Promise.all(params.inputClipPaths.map((p) => probeVideoFfprobeMetadata(p)));
  const inputArgs: string[] = [];
  const chains: string[] = [];
  const concatLabels: string[] = [];

  params.inputClipPaths.forEach((clipPath, idx) => {
    inputArgs.push('-i', clipPath);
    const hasAudio = probes[idx].sampleRateHz != null;
    chains.push(
      `[${idx}:v]fps=${targetFps},scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=increase:flags=lanczos,crop=${targetWidth}:${targetHeight}:(iw-${targetWidth})/2:(ih-${targetHeight})/2,setsar=1,format=${pixFmt}[v${idx}]`,
    );
    if (hasAudio) {
      chains.push(
        `[${idx}:a]aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a${idx}]`,
      );
    } else {
      const dur = Math.max(0.1, probes[idx].durationSec || targetDurationSec);
      chains.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000:d=${dur.toFixed(6)}[a${idx}]`,
      );
    }
    concatLabels.push(`[v${idx}][a${idx}]`);
  });

  if (params.inputClipPaths.length > 1) {
    chains.push(
      `${concatLabels.join('')}concat=n=${params.inputClipPaths.length}:v=1:a=1[vcat][acat]`,
    );
    chains.push(
      `[vcat]trim=start_frame=0:end_frame=${targetFrames},setpts=PTS-STARTPTS[vout]`,
    );
    chains.push(
      `[acat]atrim=0:${targetDurationSec.toFixed(6)},asetpts=PTS-STARTPTS[aout]`,
    );
  } else {
    chains.push(
      `[v0]trim=start_frame=0:end_frame=${targetFrames},setpts=PTS-STARTPTS[vout]`,
    );
    chains.push(
      `[a0]apad=whole_dur=${targetDurationSec.toFixed(6)},atrim=0:${targetDurationSec.toFixed(6)},asetpts=PTS-STARTPTS[aout]`,
    );
  }

  const codecArgs = isProres
    ? [
        '-c:v',
        'prores_ks',
        '-profile:v',
        codec === 'prores_lt' ? '1' : '3',
        '-vendor',
        'apl0',
        '-pix_fmt',
        'yuv422p10le',
        '-c:a',
        'pcm_s16le',
        '-ar',
        '48000',
        '-ac',
        '2',
      ]
    : [
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '320k',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
      ];

  fs.mkdirSync(path.dirname(params.outputClipPath), { recursive: true });
  const ext = isProres ? '.mov' : '.mp4';
  const tmpOut = `${params.outputClipPath.replace(/\.(mp4|mov)$/i, '')}.tmp${ext}`;
  try {
    await execFileAsync('ffmpeg', [
      '-nostdin',
      '-y',
      '-v',
      'error',
      ...inputArgs,
      '-filter_complex',
      chains.join(';'),
      '-map',
      '[vout]',
      '-map',
      '[aout]',
      '-r',
      String(targetFps),
      '-vsync',
      'cfr',
      '-frames:v',
      String(targetFrames),
      ...codecArgs,
      tmpOut,
    ]);
    fs.renameSync(tmpOut, params.outputClipPath);
  } catch (err) {
    if (fs.existsSync(tmpOut)) {
      fs.unlinkSync(tmpOut);
    }
    throw err;
  }

  return probeVideoFfprobeMetadata(params.outputClipPath);
}

export async function createAppServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/render/status', (req: Request, res: Response) => {
    try {
      const apiKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
      const rawSceneNumber = req.query.sceneNumber ?? req.query.scene;
      const rawSceneDir = typeof req.query.sceneDir === 'string' ? req.query.sceneDir : '';
      const rawCutId = typeof req.query.cutId === 'string' ? req.query.cutId : '';

      if (!rawCutId && !rawSceneDir && rawSceneNumber === undefined) {
        res.json({ ok: true, apiKeyConfigured });
        return;
      }

      const sceneNumber = parseSceneNumberFromInput(rawSceneNumber, rawSceneDir);
      const codec = parseCodecProfile(req.query.codec);
      const assets = resolveCanonicalAssetPaths({
        sceneNumber,
        cutId: rawCutId,
        codec,
        driveRoot: req.query.driveRoot,
      });

      const resolvedKeyframeDisk = fs.existsSync(assets.keyframeDisk)
        ? assets.keyframeDisk
        : fs.existsSync(assets.legacyKeyframeDisk)
          ? assets.legacyKeyframeDisk
          : assets.keyframeDisk;
      const resolvedClipDisk = fs.existsSync(assets.clipDisk)
        ? assets.clipDisk
        : fs.existsSync(assets.altClipDisk)
          ? assets.altClipDisk
          : fs.existsSync(assets.legacyClipDisk)
            ? assets.legacyClipDisk
            : assets.clipDisk;

      const keyframeExists = fs.existsSync(resolvedKeyframeDisk);
      const clipExists = fs.existsSync(resolvedClipDisk);
      const keyframeRel = toWorkspacePosix(resolvedKeyframeDisk);
      const clipRel = toWorkspacePosix(resolvedClipDisk);

      res.json({
        ok: true,
        apiKeyConfigured,
        sceneNumber,
        scFolder: assets.routes.scFolder,
        codec,
        keyframeExists,
        keyframePath: keyframeRel,
        keyframeMediaUrl: keyframeExists
          ? `/api/render/media?path=${encodeURIComponent(keyframeRel)}`
          : null,
        clipExists,
        clipPath: clipRel,
        clipMediaUrl: clipExists
          ? `/api/render/media?path=${encodeURIComponent(clipRel)}`
          : null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid render status query.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/render/keyframe', async (req: Request, res: Response) => {
    try {
      const { sceneNumber: rawSceneNum, sceneDir, cutId, prompt, imageModel, referenceFilePaths, driveRoot } =
        req.body ?? {};
      const sceneNumber = parseSceneNumberFromInput(rawSceneNum, sceneDir);
      const assets = resolveCanonicalAssetPaths({
        sceneNumber,
        cutId,
        driveRoot,
      });

      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ ok: false, error: 'Stage 1 keyframe prompt must be a non-empty string.' });
        return;
      }
      const chosenModel =
        typeof imageModel === 'string' && ALLOWED_IMAGE_MODELS.has(imageModel)
          ? imageModel
          : 'gemini-3.1-flash-lite-image';

      const attachedReferenceFiles: string[] = [];
      const multimodalParts: Array<
        { type: 'image'; data: string; mime_type: string } | { type: 'text'; text: string }
      > = [];

      if (Array.isArray(referenceFilePaths)) {
        for (const rawRef of referenceFilePaths.slice(0, 6)) {
          if (typeof rawRef !== 'string') continue;
          const resolved = resolveExistingReferenceFile(rawRef);
          if (resolved) {
            const bytes = fs.readFileSync(resolved.diskPath);
            multimodalParts.push({
              type: 'image',
              data: bytes.toString('base64'),
              mime_type: resolved.mimeType,
            });
            attachedReferenceFiles.push(toWorkspacePosix(resolved.diskPath));
          }
        }
      }

      const keyframePrompt =
        `Full-bleed 16:9 traditional 2D hand-drawn cel-animation starting keyframe plate (Frame 0), edge-to-edge composition with zero black letterbox or pillarbox bars: ${prompt.trim()}`;
      multimodalParts.push({ type: 'text', text: keyframePrompt });

      const ai = getGenAIClient();
      const imageConfig: { aspect_ratio: string; image_size?: string } = {
        aspect_ratio: '16:9',
      };
      if (chosenModel === 'gemini-nano-banana-2.1') {
        imageConfig.image_size = '1K';
      }
      const interaction = await ai.interactions.create({
        model: chosenModel,
        input: multimodalParts.length > 1 ? multimodalParts : keyframePrompt,
        response_modalities: ['image', 'text'],
        generation_config: {
          image_config: imageConfig,
        },
      });

      const extracted = extractImageBase64(interaction);
      if (!extracted) {
        res.status(502).json({
          ok: false,
          error: 'Gemini Interactions API completed without returning an image payload.',
        });
        return;
      }

      const rawBuffer = Buffer.from(extracted.data, 'base64');
      const cropResult = autoCropPngLetterboxBars(rawBuffer, 28);

      fs.mkdirSync(path.dirname(assets.keyframeDisk), { recursive: true });
      fs.writeFileSync(assets.keyframeDisk, cropResult.buffer);

      const relPath = toWorkspacePosix(assets.keyframeDisk);
      res.json({
        ok: true,
        model: chosenModel,
        sceneNumber,
        scFolder: assets.routes.scFolder,
        keyframePath: relPath,
        mediaUrl: `/api/render/media?path=${encodeURIComponent(relPath)}&t=${Date.now()}`,
        attachedReferenceFiles,
        cropStats: {
          cropped: cropResult.cropped,
          originalWidth: cropResult.originalWidth,
          originalHeight: cropResult.originalHeight,
          croppedWidth: cropResult.croppedWidth,
          croppedHeight: cropResult.croppedHeight,
          topRowsRemoved: cropResult.topRowsRemoved,
          bottomRowsRemoved: cropResult.bottomRowsRemoved,
        },
      });
    } catch (err) {
      const rawStatus =
        (err as { statusCode?: number; status?: number })?.statusCode ??
        (err as { status?: number })?.status;
      const statusCode =
        typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
      const message = err instanceof Error ? err.message : 'Stage 1 keyframe generation failed.';
      res.status(statusCode).json({ ok: false, error: message });
    }
  });

  app.post('/api/render/video', async (req: Request, res: Response) => {
    let tmpScratchDir: string | null = null;
    try {
      const {
        sceneNumber: rawSceneNum,
        sceneDir,
        cutId,
        compiledPrompt,
        imageReferences,
        videoSpecOverride,
        codec: rawCodec,
        driveRoot,
        planMode: rawPlanMode,
      } = req.body ?? {};
      const sceneNumber = parseSceneNumberFromInput(rawSceneNum, sceneDir);
      const codec = parseCodecProfile(rawCodec);
      const planMode = parsePlanMode(rawPlanMode);
      const assets = resolveCanonicalAssetPaths({
        sceneNumber,
        cutId,
        codec,
        driveRoot,
      });

      if (typeof compiledPrompt !== 'string' || !compiledPrompt.trim()) {
        res.status(400).json({ ok: false, error: 'Stage 2 compiledPrompt must be a non-empty string.' });
        return;
      }

      if (!Array.isArray(imageReferences) || imageReferences.length !== 1) {
        res.status(400).json({
          ok: false,
          error: `Stage 2 Veo generation requires strictly len(imageReferences) === 1 (got ${
            Array.isArray(imageReferences) ? imageReferences.length : 0
          }) to prevent multi-keyframe end-frame snap-back.`,
        });
        return;
      }

      const rawRefStr = typeof imageReferences[0] === 'string' ? imageReferences[0].trim() : '';
      if (!rawRefStr || RAW_SHEET_IMAGE_REF_REGEX.test(rawRefStr)) {
        res.status(400).json({
          ok: false,
          error: `Stage 2 SHOT_FIRST_FRAME_KEYFRAME violation: "${rawRefStr}" is a raw turnaround/prop/4-wall sheet. Pass a composed Stage 1 16:9 keyframe PNG only.`,
        });
        return;
      }

      let sourceFrameDisk = fs.existsSync(assets.keyframeDisk)
        ? assets.keyframeDisk
        : assets.legacyKeyframeDisk;
      let sourceMimeType = 'image/png';
      const customRef = resolveExistingReferenceFile(rawRefStr);
      if (customRef) {
        sourceFrameDisk = customRef.diskPath;
        sourceMimeType = customRef.mimeType;
      }

      if (!fs.existsSync(sourceFrameDisk)) {
        res.status(400).json({
          ok: false,
          error:
            'Approved Stage 1 Frame-0 keyframe PNG does not exist on disk yet. Generate Stage 1 Frame-0 first.',
        });
        return;
      }

      const ov: VideoSpecOverride | null =
        videoSpecOverride && typeof videoSpecOverride === 'object' ? videoSpecOverride : null;
      const targetDurationSec = ov?.durationSec ?? 15.0;
      const targetFps = ov?.fps ?? 24;

      const ai = getGenAIClient();
      tmpScratchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flores-render-'));

      const rawSegmentPaths: string[] = [];
      let totalRawDuration = 0;
      let currentFrameBase64 = fs.readFileSync(sourceFrameDisk).toString('base64');
      let currentMimeType = sourceMimeType;
      let extensionPassesRun = 0;

      for (let pass = 0; pass < 3; pass += 1) {
        const promptForPass =
          pass === 0
            ? compiledPrompt.trim()
            : `Real-time 1.0x seamless chronological continuation from this exact final frame (zero slow-motion, zero snap-back): ${compiledPrompt.trim()}`;

        const interaction = await ai.interactions.create(
          {
            model: 'gemini-omni-1.2-flash',
            input: [
              {
                type: 'image',
                mime_type: currentMimeType,
                data: currentFrameBase64,
              },
              {
                type: 'text',
                text: promptForPass,
              },
            ],
            background: false,
            store: false,
            stream: false,
            response_format: {
              type: 'video',
              aspect_ratio: '16:9',
              duration: '15s',
              resolution: '720p',
            },
          },
          { timeout: 300000 },
        );

        const extracted = extractVideoBase64(interaction);
        if (!extracted) {
          res.status(502).json({
            ok: false,
            error: 'Gemini Omni Flash video interaction completed without returning video bytes.',
          });
          return;
        }

        const segPath = path.join(tmpScratchDir, `${assets.safeCut}.raw${pass}.mp4`);
        fs.writeFileSync(segPath, Buffer.from(extracted.data, 'base64'));
        rawSegmentPaths.push(segPath);
        if (pass > 0) {
          extensionPassesRun += 1;
        }

        const segProbe = await probeVideoFfprobeMetadata(segPath);
        totalRawDuration += segProbe.durationSec;
        if (totalRawDuration >= targetDurationSec - 1 / targetFps) {
          break;
        }
        const tailPng = path.join(tmpScratchDir, `${assets.safeCut}.tail${pass}.png`);
        await extractLastFramePng(segPath, tailPng);
        currentFrameBase64 = fs.readFileSync(tailPng).toString('base64');
        currentMimeType = 'image/png';
      }

      const clipExt = getCodecContainerExtension(codec);
      const scratchMasterPath = path.join(tmpScratchDir, `${assets.safeCut}.scratch${clipExt}`);
      const finalProbe = await masterSingleClipTo4k15s24fps({
        inputClipPaths: rawSegmentPaths,
        outputClipPath: scratchMasterPath,
        codec,
        videoSpecOverride: ov,
      });

      const gate = validateVideoFfprobeSpec(finalProbe, {
        strict4k15s24fpsOnly: true,
        videoSpecOverride: ov,
      });
      if (!gate.valid) {
        res.status(422).json({
          ok: false,
          status: gate.status,
          error: `4K/15s/24fps ffprobe spec gate failed: ${gate.errors.join(' | ')}`,
          errors: gate.errors,
          ffprobeSpec: finalProbe,
        });
        return;
      }

      const purgeReceipt = await executeZeroLocalBloatUploadAndPurge({
        localScratchPath: scratchMasterPath,
        ffprobeSpec: finalProbe,
        videoSpecOverride: ov,
        remoteDestFilePath: assets.clipDisk,
      });

      const plan = planSequentialBatchQueue({
        sceneNumber,
        maxVideoConcurrency: 1,
        allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
        planMode,
        driveRoot: assets.driveRootRel,
      });
      const keyframeRel = toWorkspacePosix(sourceFrameDisk);
      const relClip = toWorkspacePosix(assets.clipDisk);

      const ledgers = persistCheckpointAndProjectLedgers({
        routes: assets.routes,
        sceneNumber,
        cutId: assets.safeCut,
        keyframePath: keyframeRel,
        outputClipPath: relClip,
        ffprobeSpec: finalProbe,
        totalRollsInScene: plan.assetResolution.linearQueueCutIds.length,
      });

      res.json({
        ok: true,
        status: gate.status,
        model: 'gemini-omni-1.2-flash',
        codec,
        imageReferenceCount: 1,
        extensionPassesRun,
        localScratchPurged: purgeReceipt.localPurged,
        sha256: purgeReceipt.sha256,
        ffprobeSpec: finalProbe,
        clipPath: relClip,
        mediaUrl: `/api/render/media?path=${encodeURIComponent(relClip)}&t=${Date.now()}`,
        downloadUrl: `/api/render/media?path=${encodeURIComponent(relClip)}&download=1`,
        byteLength: fs.statSync(assets.clipDisk).size,
        checkpointFile: assets.routes.sceneCheckpointFile,
        productionState: ledgers.productionState,
      });
    } catch (err) {
      const rawStatus =
        (err as { statusCode?: number; status?: number })?.statusCode ??
        (err as { status?: number })?.status;
      const statusCode =
        typeof rawStatus === 'number' && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
      const message = err instanceof Error ? err.message : 'Stage 2 Veo video generation failed.';
      res.status(statusCode).json({ ok: false, error: message });
    } finally {
      if (tmpScratchDir && fs.existsSync(tmpScratchDir)) {
        fs.rmSync(tmpScratchDir, { recursive: true, force: true });
      }
    }
  });

  app.get('/api/render/media', (req: Request, res: Response) => {
    try {
      const rawRel = typeof req.query.path === 'string' ? req.query.path.trim().replace(/^\/+/, '') : '';
      if (!rawRel || rawRel.includes('\0') || rawRel.includes('..')) {
        res.status(400).json({ ok: false, error: 'Invalid or missing media path query parameter.' });
        return;
      }

      const driveRootRel = resolveSafeDriveRootRel(req.query.driveRoot);
      const configuredDriveDisk = path.resolve(WORKSPACE_ROOT, driveRootRel);
      const candidates = [
        path.resolve(WORKSPACE_ROOT, rawRel),
        path.resolve(configuredDriveDisk, rawRel),
        path.resolve(DEFAULT_DRIVE_ROOT, rawRel),
        path.resolve(RENDERS_ROOT, rawRel),
      ];
      const allowedRoots = [configuredDriveDisk, DEFAULT_DRIVE_ROOT, RENDERS_ROOT];

      let resolved: string | null = null;
      let escapedBySymlink = false;
      for (const cand of candidates) {
        const matchedRoot = allowedRoots.find((root) => isConfinedTo(cand, root));
        if (matchedRoot && fs.existsSync(cand) && fs.statSync(cand).isFile()) {
          if (isConfinedRealpath(cand, matchedRoot)) {
            resolved = fs.realpathSync(cand);
            break;
          }
          escapedBySymlink = true;
        }
      }

      if (!resolved) {
        const insideAnyRoot = candidates.some((cand) => allowedRoots.some((root) => isConfinedTo(cand, root)));
        if (escapedBySymlink || !insideAnyRoot) {
          res.status(403).json({ ok: false, error: 'Media path must remain inside production drive or renders directory.' });
          return;
        }
        res.status(404).json({ ok: false, error: 'Requested rendered media file not found.' });
        return;
      }

      const lower = resolved.toLowerCase();
      if (!lower.endsWith('.png') && !lower.endsWith('.mp4') && !lower.endsWith('.mov')) {
        res.status(403).json({ ok: false, error: 'Unsupported media file extension.' });
        return;
      }
      const mimeType = lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.mov')
          ? 'video/quicktime'
          : 'video/mp4';
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', mimeType);
      if (req.query.download === '1') {
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${path.basename(resolved).replace(/[^A-Za-z0-9._-]/g, '_')}"`,
        );
      }
      res.sendFile(resolved);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to serve rendered media.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.get('/api/autopilot/state', async (req: Request, res: Response) => {
    try {
      const sceneNumber = req.query.scene !== undefined ? Number(req.query.scene) : 3;
      if (!Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 135) {
        res.status(400).json({ ok: false, error: 'Invalid scene (expected 1..135).' });
        return;
      }
      const planMode = parsePlanMode(req.query.planMode);
      const gcsBucket =
        typeof req.query.gcsBucket === 'string' && req.query.gcsBucket.trim()
          ? req.query.gcsBucket.trim()
          : process.env.FLORES_GCS_BUCKET || 'flores-movie-pipeline-artifacts';
      const gcsPrefix =
        typeof req.query.gcsPrefix === 'string' && req.query.gcsPrefix.trim()
          ? req.query.gcsPrefix.trim()
          : process.env.FLORES_GCS_PREFIX || 'flores-feature';
      const driveRoot = resolveSafeDriveRootRel(req.query.driveRoot);

      const routes = buildCloudDriveStorageRoutes({
        sceneNumber,
        gcsBucket,
        gcsPrefix,
        driveRoot,
      });

      const ckptDisk = path.resolve(WORKSPACE_ROOT, routes.sceneCheckpointFile);
      const parsedCkpt = readJsonSafe<SceneCheckpointDocument>(ckptDisk, WORKSPACE_ROOT);
      const checkpoint: SceneCheckpointDocument | null =
        parsedCkpt && parsedCkpt.completedRolls ? parsedCkpt : null;

      const stateDisk = path.resolve(WORKSPACE_ROOT, routes.productionStateFile);
      const productionState = readJsonSafe<ProductionStateLedger>(stateDisk, WORKSPACE_ROOT);

      const plan = planSequentialBatchQueue({
        sceneNumber,
        existingCheckpoint: checkpoint,
        maxVideoConcurrency: 1,
        allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
        planMode,
        gcsBucket,
        gcsPrefix,
        driveRoot,
      });

      const findClipDiskCandidates = (clipId: string): string[] => {
        const dirs = [
          path.resolve(WORKSPACE_ROOT, routes.rawRollsDir),
          path.resolve(RENDERS_ROOT, routes.sceneDir, 'clips'),
        ];
        const out: string[] = [];
        for (const d of dirs) {
          out.push(path.resolve(d, `${clipId}.mov`));
          out.push(path.resolve(d, `${clipId}.mp4`));
        }
        return out;
      };

      const edlDoc = buildCanonicalSceneEdl(sceneNumber, {
        planMode: plan.assetResolution.planMode,
        allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
      });
      const uniqueClipIds = Array.from(new Set(edlDoc.events.map((ev) => ev.clipId)));
      const verifiedClips: Record<string, VideoFfprobeMetadata> = {};
      const missingOrInvalidClips: string[] = [];

      for (const clipId of uniqueClipIds) {
        let matchedProbe: VideoFfprobeMetadata | null = null;
        for (const cand of findClipDiskCandidates(clipId)) {
          if (
            isConfinedTo(cand, WORKSPACE_ROOT) &&
            fs.existsSync(cand) &&
            isConfinedRealpath(cand, WORKSPACE_ROOT)
          ) {
            try {
              const p = await probeVideoFfprobeMetadata(cand);
              const g = validateVideoFfprobeSpec(p, { strict4k15s24fpsOnly: true });
              if (g.valid) {
                matchedProbe = p;
                break;
              }
            } catch {
              // ignore unprobeable file
            }
          }
        }
        if (matchedProbe) {
          verifiedClips[clipId] = matchedProbe;
        } else {
          missingOrInvalidClips.push(clipId);
        }
      }

      res.json({
        ok: true,
        sceneNumber,
        planMode: edlDoc.planMode,
        edlEventCount: edlDoc.events.length,
        routes,
        checkpoint,
        productionState,
        plan,
        verifiedClipIds: Object.keys(verifiedClips),
        missingOrInvalidClipIds: missingOrInvalidClips,
        premiereReady: missingOrInvalidClips.length === 0,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to inspect autopilot state.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/autopilot/prep', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const sceneNumber = Number(body.sceneNumber ?? 3);
      if (!Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 135) {
        res.status(400).json({ ok: false, error: 'Invalid sceneNumber (expected 1..135).' });
        return;
      }
      const planMode = parsePlanMode(body.planMode);
      const gcsBucket =
        typeof body.gcsBucket === 'string' && body.gcsBucket.trim()
          ? body.gcsBucket.trim()
          : process.env.FLORES_GCS_BUCKET || 'flores-movie-pipeline-artifacts';
      const gcsPrefix =
        typeof body.gcsPrefix === 'string' && body.gcsPrefix.trim()
          ? body.gcsPrefix.trim()
          : process.env.FLORES_GCS_PREFIX || 'flores-feature';
      const driveRoot = resolveSafeDriveRootRel(body.driveRoot);

      const routes = buildCloudDriveStorageRoutes({
        sceneNumber,
        gcsBucket,
        gcsPrefix,
        driveRoot,
      });
      const ckptDisk = path.resolve(WORKSPACE_ROOT, routes.sceneCheckpointFile);
      const parsedCkpt = readJsonSafe<SceneCheckpointDocument>(ckptDisk, WORKSPACE_ROOT);
      const checkpoint: SceneCheckpointDocument =
        parsedCkpt && parsedCkpt.completedRolls
          ? parsedCkpt
          : createInitialSceneCheckpoint(sceneNumber);
      writeJsonAtomic(ckptDisk, checkpoint);

      const plan = planSequentialBatchQueue({
        sceneNumber,
        existingCheckpoint: checkpoint,
        maxVideoConcurrency: 1,
        allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
        planMode,
        gcsBucket,
        gcsPrefix,
        driveRoot,
      });

      const stateDisk = path.resolve(WORKSPACE_ROOT, routes.productionStateFile);
      const existingState = readJsonSafe<ProductionStateLedger>(stateDisk, WORKSPACE_ROOT);
      const productionState = buildUpdatedProductionStateLedger({
        existing: existingState,
        checkpoint,
        totalRollsInScene: plan.assetResolution.linearQueueCutIds.length,
      });
      writeJsonAtomic(stateDisk, productionState);

      const lessonsDisk = path.resolve(WORKSPACE_ROOT, routes.directorLessonsFile);
      if (isConfinedTo(lessonsDisk, WORKSPACE_ROOT) && !fs.existsSync(lessonsDisk)) {
        writeJsonAtomic(lessonsDisk, []);
      }
      const bugsDisk = path.resolve(WORKSPACE_ROOT, routes.systemicBugEscalationsFile);
      if (isConfinedTo(bugsDisk, WORKSPACE_ROOT) && !fs.existsSync(bugsDisk)) {
        writeJsonAtomic(bugsDisk, []);
      }

      res.json({
        ok: true,
        sceneNumber,
        planMode: plan.assetResolution.planMode,
        routes,
        checkpoint,
        productionState,
        plan,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Autopilot scene prep failed.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/autopilot/next-scene', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const sceneNumber = Number(body.sceneNumber ?? 3);
      if (!Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 135) {
        res.status(400).json({ ok: false, error: 'Invalid sceneNumber (expected 1..135).' });
        return;
      }
      const planMode = parsePlanMode(body.planMode);
      const driveRoot = resolveSafeDriveRootRel(body.driveRoot);
      const routes = buildCloudDriveStorageRoutes({ sceneNumber, driveRoot });

      const ckptDisk = path.resolve(WORKSPACE_ROOT, routes.sceneCheckpointFile);
      const parsedNextCkpt = readJsonSafe<SceneCheckpointDocument>(ckptDisk, WORKSPACE_ROOT);
      const checkpoint: SceneCheckpointDocument =
        parsedNextCkpt && parsedNextCkpt.completedRolls
          ? parsedNextCkpt
          : createInitialSceneCheckpoint(sceneNumber);

      const plan = planSequentialBatchQueue({
        sceneNumber,
        existingCheckpoint: checkpoint,
        maxVideoConcurrency: 1,
        allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
        planMode,
        driveRoot,
      });

      const stateDisk = path.resolve(WORKSPACE_ROOT, routes.productionStateFile);
      const existingState = readJsonSafe<ProductionStateLedger>(stateDisk, WORKSPACE_ROOT);
      const updated = buildUpdatedProductionStateLedger({
        existing: existingState,
        checkpoint,
        totalRollsInScene: plan.assetResolution.linearQueueCutIds.length,
      });
      const nextSceneNumber = Math.min(135, sceneNumber + 1);
      const advanced: ProductionStateLedger = {
        ...updated,
        currentSceneNumber: nextSceneNumber,
        updatedAtUtc: new Date().toISOString(),
      };
      writeJsonAtomic(stateDisk, advanced);

      res.json({
        ok: true,
        sceneNumber,
        nextSceneNumber,
        productionState: advanced,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to advance active scene.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.post('/api/autopilot/premiere-export', async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const sceneNumber = Number(body.sceneNumber ?? 3);
      if (!Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 135) {
        res.status(400).json({ ok: false, error: 'Invalid sceneNumber (expected 1..135).' });
        return;
      }
      const codec = parseCodecProfile(body.codec);
      const planMode = parsePlanMode(body.planMode);
      const driveRoot = resolveSafeDriveRootRel(body.driveRoot);
      const routes = buildCloudDriveStorageRoutes({ sceneNumber, driveRoot });
      const edlDoc = buildCanonicalSceneEdl(sceneNumber, {
        planMode,
        allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
      });

      const verifiedProbes: Record<string, VideoFfprobeMetadata> = {};
      for (const ev of edlDoc.events) {
        if (verifiedProbes[ev.clipId]) continue;
        const dirs = [
          path.resolve(WORKSPACE_ROOT, routes.rawRollsDir),
          path.resolve(RENDERS_ROOT, routes.sceneDir, 'clips'),
        ];
        for (const dir of dirs) {
          for (const ext of ['.mov', '.mp4']) {
            const cand = path.resolve(dir, `${ev.clipId}${ext}`);
            if (isConfinedTo(cand, WORKSPACE_ROOT) && fs.existsSync(cand)) {
              verifiedProbes[ev.clipId] = await probeVideoFfprobeMetadata(cand);
              break;
            }
          }
          if (verifiedProbes[ev.clipId]) break;
        }
      }

      const pkg = compilePremierePackage({
        edlDoc,
        verifiedClipProbes: verifiedProbes,
        codec,
      });

      const premDirDisk = path.resolve(WORKSPACE_ROOT, routes.scPremiereDir);
      if (!isConfinedTo(premDirDisk, WORKSPACE_ROOT)) {
        res.status(403).json({ ok: false, error: 'Premiere export path escaped workspace.' });
        return;
      }
      fs.mkdirSync(premDirDisk, { recursive: true });
      fs.writeFileSync(path.join(premDirDisk, pkg.xmlFilename), pkg.xmlContent, 'utf-8');
      fs.writeFileSync(path.join(premDirDisk, pkg.edlFilename), pkg.edlContent, 'utf-8');
      fs.writeFileSync(path.join(premDirDisk, pkg.otioFilename), pkg.otioContent, 'utf-8');
      fs.writeFileSync(
        path.join(premDirDisk, pkg.markersCsvFilename),
        pkg.markersCsvContent,
        'utf-8',
      );

      res.json({
        ok: true,
        planMode: edlDoc.planMode,
        premiereDir: routes.scPremiereDir,
        ...pkg,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Premiere export failed.';
      const status = message.includes('Premiere export blocked') ? 422 : 400;
      res.status(status).json({ ok: false, error: message });
    }
  });

  app.post('/api/autopilot/feature-assembly', async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const rawScenes: unknown[] = Array.isArray(body.sceneNumbers)
        ? body.sceneNumbers
        : [Number(body.sceneNumber ?? 3)];
      const sceneNumbers = Array.from(
        new Set(rawScenes.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 135)),
      ).sort((a, b) => a - b);
      if (sceneNumbers.length === 0) {
        res.status(400).json({ ok: false, error: 'Invalid sceneNumbers (expected array of 1..135).' });
        return;
      }
      const codec = parseCodecProfile(body.codec);
      const planMode = parsePlanMode(body.planMode);
      const driveRoot = resolveSafeDriveRootRel(body.driveRoot);

      const entries: FeatureAssemblyEntry[] = [];
      let baseRoutes = buildCloudDriveStorageRoutes({ sceneNumber: sceneNumbers[0], driveRoot });

      for (const sceneNum of sceneNumbers) {
        const scRoutes = buildCloudDriveStorageRoutes({ sceneNumber: sceneNum, driveRoot });
        if (sceneNum === sceneNumbers[0]) baseRoutes = scRoutes;
        const edlDoc = buildCanonicalSceneEdl(sceneNum, {
          planMode,
          allowCutIns: DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
        });
        const verifiedProbes: Record<string, VideoFfprobeMetadata> = {};
        for (const ev of edlDoc.events) {
          if (verifiedProbes[ev.clipId]) continue;
          const dirs = [
            path.resolve(WORKSPACE_ROOT, scRoutes.rawRollsDir),
            path.resolve(RENDERS_ROOT, scRoutes.sceneDir, 'clips'),
          ];
          for (const dir of dirs) {
            for (const ext of ['.mov', '.mp4']) {
              const cand = path.resolve(dir, `${ev.clipId}${ext}`);
              if (isConfinedTo(cand, WORKSPACE_ROOT) && fs.existsSync(cand)) {
                verifiedProbes[ev.clipId] = await probeVideoFfprobeMetadata(cand);
                break;
              }
            }
            if (verifiedProbes[ev.clipId]) break;
          }
        }
        entries.push({ edlDoc, verifiedClipProbes: verifiedProbes });
      }

      const asm = buildFeatureAssemblyXmemlXml({ scenes: entries, codec });
      const asmDirDisk = path.resolve(WORKSPACE_ROOT, baseRoutes.featureAssemblyDir);
      if (!isConfinedTo(asmDirDisk, WORKSPACE_ROOT)) {
        res.status(403).json({ ok: false, error: 'Feature assembly path escaped workspace.' });
        return;
      }
      fs.mkdirSync(asmDirDisk, { recursive: true });
      fs.writeFileSync(path.join(asmDirDisk, asm.xmlFilename), asm.xmlContent, 'utf-8');

      res.json({
        ok: true,
        featureAssemblyDir: baseRoutes.featureAssemblyDir,
        ...asm,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Feature assembly export failed.';
      const status = message.includes('blocked') ? 422 : 400;
      res.status(status).json({ ok: false, error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_ROOT));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(DIST_ROOT, 'index.html'));
    });
  }

  return app;
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectEntry) {
  const port = Number(process.env.PORT) || 3000;
  createAppServer()
    .then((app) => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`Film Production Pipeline server listening on http://0.0.0.0:${port}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
