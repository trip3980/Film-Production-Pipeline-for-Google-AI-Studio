// SPDX-License-Identifier: Apache-2.0
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { autoCropPngLetterboxBars } from './src/lib/pngLetterboxCrop.ts';
import {
  RAW_SHEET_IMAGE_REF_REGEX,
  validateVideoFfprobeSpec,
  type VideoFfprobeMetadata,
  type VideoSpecOverride,
} from './src/lib/pipelineRules.ts';
import {
  buildCloudDriveStorageRoutes,
  planSequentialBatchQueue,
  type SceneCheckpointDocument,
} from './src/lib/batchRenderOrchestrator.ts';
import {
  buildFeatureAssemblyXmemlXml,
  compilePremierePackage,
  type FeatureAssemblyEntry,
  type PremiereCodecProfile,
} from './src/lib/premierePackageExporter.ts';
import { compileSceneCoverageReels } from './src/lib/cinematographyCompiler.ts';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const WORKSPACE_ROOT = path.resolve(__dirname);
const PUBLIC_ROOT = path.resolve(WORKSPACE_ROOT, 'public');
const RENDERS_ROOT = path.resolve(WORKSPACE_ROOT, 'renders');
const DIST_ROOT = path.resolve(WORKSPACE_ROOT, 'dist');

const SAFE_SEGMENT_REGEX = /^[A-Za-z0-9._-]{1,80}$/;
const ALLOWED_IMAGE_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
]);

function isConfinedTo(resolvedPath: string, baseRoot: string): boolean {
  return resolvedPath.startsWith(baseRoot + path.sep);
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

function resolveKeyframeDiskPath(sceneDir: string, cutId: string): string {
  const safeScene = validateSafeSegment(sceneDir, 'sceneDir');
  const safeCut = validateSafeSegment(cutId, 'cutId');
  const resolved = path.resolve(RENDERS_ROOT, safeScene, 'keyframes', `${safeCut}.png`);
  if (!isConfinedTo(resolved, RENDERS_ROOT)) {
    throw new Error('Resolved keyframe path escaped renders directory.');
  }
  return resolved;
}

function resolveClipDiskPath(sceneDir: string, cutId: string): string {
  const safeScene = validateSafeSegment(sceneDir, 'sceneDir');
  const safeCut = validateSafeSegment(cutId, 'cutId');
  const resolved = path.resolve(RENDERS_ROOT, safeScene, 'clips', `${safeCut}.mp4`);
  if (!isConfinedTo(resolved, RENDERS_ROOT)) {
    throw new Error('Resolved clip path escaped renders directory.');
  }
  return resolved;
}

function resolveExistingReferenceFile(relOrPublicPath: string): { diskPath: string; mimeType: string } | null {
  const trimmed = relOrPublicPath.trim().replace(/^\/+/, '');
  if (!trimmed || trimmed.includes('\0')) {
    return null;
  }
  const candidateFromWorkspace = path.resolve(WORKSPACE_ROOT, trimmed);
  const candidateFromPublic = path.resolve(PUBLIC_ROOT, trimmed);

  let resolved: string | null = null;
  if (
    isConfinedTo(candidateFromWorkspace, PUBLIC_ROOT) ||
    isConfinedTo(candidateFromWorkspace, RENDERS_ROOT)
  ) {
    resolved = candidateFromWorkspace;
  } else if (isConfinedTo(candidateFromPublic, PUBLIC_ROOT)) {
    resolved = candidateFromPublic;
  }

  if (!resolved || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return null;
  }
  const lower = resolved.toLowerCase();
  if (lower.endsWith('.png')) {
    return { diskPath: resolved, mimeType: 'image/png' };
  }
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
    return { diskPath: resolved, mimeType: 'image/jpeg' };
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
  videoSpecOverride?: VideoSpecOverride | null;
}): Promise<VideoFfprobeMetadata> {
  const ov = params.videoSpecOverride ?? null;
  const targetWidth = ov?.width ?? 3840;
  const targetHeight = ov?.height ?? 2160;
  const targetFps = ov?.fps ?? 24;
  const targetDurationSec = ov?.durationSec ?? 15.0;
  const targetFrames = Math.round(targetDurationSec * targetFps);

  const probes = await Promise.all(params.inputClipPaths.map((p) => probeVideoFfprobeMetadata(p)));
  const inputArgs: string[] = [];
  const chains: string[] = [];
  const concatLabels: string[] = [];

  params.inputClipPaths.forEach((clipPath, idx) => {
    inputArgs.push('-i', clipPath);
    const hasAudio = probes[idx].sampleRateHz != null;
    chains.push(
      `[${idx}:v]fps=${targetFps},scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=increase:flags=lanczos,crop=${targetWidth}:${targetHeight}:(iw-${targetWidth})/2:(ih-${targetHeight})/2,setsar=1,format=yuv420p[v${idx}]`,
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

  fs.mkdirSync(path.dirname(params.outputClipPath), { recursive: true });
  const tmpOut = `${params.outputClipPath.replace(/\.mp4$/i, '')}.tmp.mp4`;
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
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/render/status', (req: Request, res: Response) => {
    try {
      const apiKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
      const rawSceneDir = typeof req.query.sceneDir === 'string' ? req.query.sceneDir : '';
      const rawCutId = typeof req.query.cutId === 'string' ? req.query.cutId : '';

      if (!rawSceneDir || !rawCutId) {
        res.json({ ok: true, apiKeyConfigured });
        return;
      }

      const keyframeDisk = resolveKeyframeDiskPath(rawSceneDir, rawCutId);
      const clipDisk = resolveClipDiskPath(rawSceneDir, rawCutId);
      const keyframeRel = path.relative(RENDERS_ROOT, keyframeDisk).split(path.sep).join('/');
      const clipRel = path.relative(RENDERS_ROOT, clipDisk).split(path.sep).join('/');
      const keyframeExists = fs.existsSync(keyframeDisk);
      const clipExists = fs.existsSync(clipDisk);

      res.json({
        ok: true,
        apiKeyConfigured,
        keyframeExists,
        keyframePath: `renders/${keyframeRel}`,
        keyframeMediaUrl: keyframeExists
          ? `/api/render/media?path=${encodeURIComponent(keyframeRel)}`
          : null,
        clipExists,
        clipPath: `renders/${clipRel}`,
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
      const { sceneDir, cutId, prompt, imageModel, referenceFilePaths } = req.body ?? {};
      const keyframeDisk = resolveKeyframeDiskPath(sceneDir, cutId);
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
            attachedReferenceFiles.push(
              path.relative(WORKSPACE_ROOT, resolved.diskPath).split(path.sep).join('/'),
            );
          }
        }
      }

      const keyframePrompt =
        `Full-bleed 16:9 traditional 2D hand-drawn cel-animation starting keyframe plate (Frame 0), edge-to-edge composition with zero black letterbox or pillarbox bars: ${prompt.trim()}`;
      multimodalParts.push({ type: 'text', text: keyframePrompt });

      const ai = getGenAIClient();
      const interaction = await ai.interactions.create({
        model: chosenModel,
        input: multimodalParts.length > 1 ? multimodalParts : keyframePrompt,
        response_modalities: ['image', 'text'],
        generation_config: {
          image_config: {
            aspect_ratio: '16:9',
            image_size: '1K',
          },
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

      fs.mkdirSync(path.dirname(keyframeDisk), { recursive: true });
      fs.writeFileSync(keyframeDisk, cropResult.buffer);

      const relPath = path.relative(RENDERS_ROOT, keyframeDisk).split(path.sep).join('/');
      res.json({
        ok: true,
        model: chosenModel,
        keyframePath: `renders/${relPath}`,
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
      const statusCode =
        typeof (err as { statusCode?: number })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      const message = err instanceof Error ? err.message : 'Stage 1 keyframe generation failed.';
      res.status(statusCode).json({ ok: false, error: message });
    }
  });

  app.post('/api/render/video', async (req: Request, res: Response) => {
    const scratchFiles: string[] = [];
    try {
      const { sceneDir, cutId, compiledPrompt, imageReferences, videoSpecOverride } = req.body ?? {};
      const keyframeDisk = resolveKeyframeDiskPath(sceneDir, cutId);
      const clipDisk = resolveClipDiskPath(sceneDir, cutId);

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

      let sourceFrameDisk = keyframeDisk;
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
      fs.mkdirSync(path.dirname(clipDisk), { recursive: true });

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

        const segPath = `${clipDisk}.raw${pass}.mp4`;
        fs.writeFileSync(segPath, Buffer.from(extracted.data, 'base64'));
        scratchFiles.push(segPath);
        rawSegmentPaths.push(segPath);
        if (pass > 0) {
          extensionPassesRun += 1;
        }

        const segProbe = await probeVideoFfprobeMetadata(segPath);
        totalRawDuration += segProbe.durationSec;
        if (totalRawDuration >= targetDurationSec - 1 / targetFps) {
          break;
        }
        const tailPng = `${clipDisk}.tail${pass}.png`;
        await extractLastFramePng(segPath, tailPng);
        scratchFiles.push(tailPng);
        currentFrameBase64 = fs.readFileSync(tailPng).toString('base64');
        currentMimeType = 'image/png';
      }

      const finalProbe = await masterSingleClipTo4k15s24fps({
        inputClipPaths: rawSegmentPaths,
        outputClipPath: clipDisk,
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

      const relClip = path.relative(RENDERS_ROOT, clipDisk).split(path.sep).join('/');
      res.json({
        ok: true,
        status: gate.status,
        model: 'gemini-omni-1.2-flash',
        imageReferenceCount: 1,
        extensionPassesRun,
        ffprobeSpec: finalProbe,
        clipPath: `renders/${relClip}`,
        mediaUrl: `/api/render/media?path=${encodeURIComponent(relClip)}&t=${Date.now()}`,
        downloadUrl: `/api/render/media?path=${encodeURIComponent(relClip)}&download=1`,
        byteLength: fs.statSync(clipDisk).size,
      });
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: number })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      const message = err instanceof Error ? err.message : 'Stage 2 Veo video generation failed.';
      res.status(statusCode).json({ ok: false, error: message });
    } finally {
      for (const f of scratchFiles) {
        if (fs.existsSync(f)) {
          fs.unlinkSync(f);
        }
      }
    }
  });

  app.get('/api/render/media', (req: Request, res: Response) => {
    try {
      const rawRel = typeof req.query.path === 'string' ? req.query.path.trim() : '';
      if (!rawRel || rawRel.includes('\0')) {
        res.status(400).json({ ok: false, error: 'Missing media path query parameter.' });
        return;
      }
      const resolved = path.resolve(RENDERS_ROOT, rawRel);
      if (!isConfinedTo(resolved, RENDERS_ROOT)) {
        res.status(403).json({ ok: false, error: 'Media path must remain inside renders directory.' });
        return;
      }
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
        res.status(404).json({ ok: false, error: 'Requested rendered media file not found.' });
        return;
      }
      const lower = resolved.toLowerCase();
      if (!lower.endsWith('.png') && !lower.endsWith('.mp4')) {
        res.status(403).json({ ok: false, error: 'Unsupported media file extension.' });
        return;
      }
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', lower.endsWith('.png') ? 'image/png' : 'video/mp4');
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
      const gcsBucket =
        typeof req.query.gcsBucket === 'string' && req.query.gcsBucket.trim()
          ? req.query.gcsBucket.trim()
          : process.env.FLORES_GCS_BUCKET || 'flores-movie-pipeline-artifacts';
      const gcsPrefix =
        typeof req.query.gcsPrefix === 'string' && req.query.gcsPrefix.trim()
          ? req.query.gcsPrefix.trim()
          : process.env.FLORES_GCS_PREFIX || 'flores-feature';
      const driveRoot =
        typeof req.query.driveRoot === 'string' && req.query.driveRoot.trim()
          ? req.query.driveRoot.trim()
          : process.env.FLORES_DRIVE_ROOT || 'production_drive';

      const routes = buildCloudDriveStorageRoutes({
        sceneNumber,
        gcsBucket,
        gcsPrefix,
        driveRoot,
      });

      const ckptDisk = path.resolve(WORKSPACE_ROOT, routes.sceneCheckpointFile);
      let checkpoint: SceneCheckpointDocument | null = null;
      if (isConfinedTo(ckptDisk, WORKSPACE_ROOT) && fs.existsSync(ckptDisk)) {
        checkpoint = JSON.parse(fs.readFileSync(ckptDisk, 'utf-8')) as SceneCheckpointDocument;
      }

      const plan = planSequentialBatchQueue({
        sceneNumber,
        existingCheckpoint: checkpoint,
        maxVideoConcurrency: 1,
        gcsBucket,
        gcsPrefix,
        driveRoot,
      });

      const findClipDiskCandidates = (clipId: string): string[] => {
        const dirs = [
          path.resolve(WORKSPACE_ROOT, routes.rawRollsDir),
          path.resolve(WORKSPACE_ROOT, routes.clipsDir),
          path.resolve(RENDERS_ROOT, routes.sceneDir, 'clips'),
        ];
        const out: string[] = [];
        for (const d of dirs) {
          out.push(path.resolve(d, `${clipId}.mov`));
          out.push(path.resolve(d, `${clipId}.mp4`));
        }
        return out;
      };

      const reelsBundle = compileSceneCoverageReels(sceneNumber);
      const verifiedClips: Record<string, VideoFfprobeMetadata> = {};
      const missingOrInvalidClips: string[] = [];

      for (const clip of reelsBundle.allReelClips) {
        let matchedProbe: VideoFfprobeMetadata | null = null;
        for (const cand of findClipDiskCandidates(clip.clipId)) {
          if (isConfinedTo(cand, WORKSPACE_ROOT) && fs.existsSync(cand)) {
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
          verifiedClips[clip.clipId] = matchedProbe;
        } else {
          missingOrInvalidClips.push(clip.clipId);
        }
      }

      res.json({
        ok: true,
        sceneNumber,
        routes,
        checkpoint,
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

  app.post('/api/autopilot/premiere-export', async (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      const sceneNumber = Number(body.sceneNumber ?? 3);
      if (!Number.isInteger(sceneNumber) || sceneNumber < 1 || sceneNumber > 135) {
        res.status(400).json({ ok: false, error: 'Invalid sceneNumber (expected 1..135).' });
        return;
      }
      const codec: PremiereCodecProfile =
        body.codec === 'h264' ? 'h264' : body.codec === 'prores' ? 'prores' : 'prores_lt';
      const driveRoot =
        typeof body.driveRoot === 'string' && body.driveRoot.trim()
          ? body.driveRoot.trim()
          : process.env.FLORES_DRIVE_ROOT || 'production_drive';
      const routes = buildCloudDriveStorageRoutes({ sceneNumber, driveRoot });
      const reelsBundle = compileSceneCoverageReels(sceneNumber);
      const edlDoc = reelsBundle.edl;

      const verifiedProbes: Record<string, VideoFfprobeMetadata> = {};
      for (const ev of edlDoc.events) {
        if (verifiedProbes[ev.clipId]) continue;
        const dirs = [
          path.resolve(WORKSPACE_ROOT, routes.rawRollsDir),
          path.resolve(WORKSPACE_ROOT, routes.clipsDir),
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
      const codec: PremiereCodecProfile =
        body.codec === 'h264' ? 'h264' : body.codec === 'prores' ? 'prores' : 'prores_lt';
      const driveRoot =
        typeof body.driveRoot === 'string' && body.driveRoot.trim()
          ? body.driveRoot.trim()
          : process.env.FLORES_DRIVE_ROOT || 'production_drive';

      const entries: FeatureAssemblyEntry[] = [];
      let baseRoutes = buildCloudDriveStorageRoutes({ sceneNumber: sceneNumbers[0], driveRoot });

      for (const sceneNum of sceneNumbers) {
        const scRoutes = buildCloudDriveStorageRoutes({ sceneNumber: sceneNum, driveRoot });
        if (sceneNum === sceneNumbers[0]) baseRoutes = scRoutes;
        const edlDoc = compileSceneCoverageReels(sceneNum).edl;
        const verifiedProbes: Record<string, VideoFfprobeMetadata> = {};
        for (const ev of edlDoc.events) {
          if (verifiedProbes[ev.clipId]) continue;
          const dirs = [
            path.resolve(WORKSPACE_ROOT, scRoutes.rawRollsDir),
            path.resolve(WORKSPACE_ROOT, scRoutes.clipsDir),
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
