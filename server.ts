// SPDX-License-Identifier: Apache-2.0
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { autoCropPngLetterboxBars } from './src/lib/pngLetterboxCrop.ts';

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
    try {
      const { sceneDir, cutId, compiledPrompt, imageReferences } = req.body ?? {};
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

      let sourceFrameDisk = keyframeDisk;
      let sourceMimeType = 'image/png';
      const customRef =
        typeof imageReferences[0] === 'string'
          ? resolveExistingReferenceFile(imageReferences[0])
          : null;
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

      const keyframeBase64 = fs.readFileSync(sourceFrameDisk).toString('base64');
      const ai = getGenAIClient();
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: [
            {
              type: 'image',
              mime_type: sourceMimeType,
              data: keyframeBase64,
            },
            {
              type: 'text',
              text: compiledPrompt.trim(),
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

      const videoBuffer = Buffer.from(extracted.data, 'base64');
      fs.mkdirSync(path.dirname(clipDisk), { recursive: true });
      fs.writeFileSync(clipDisk, videoBuffer);

      const relClip = path.relative(RENDERS_ROOT, clipDisk).split(path.sep).join('/');
      res.json({
        ok: true,
        model: 'gemini-omni-1.2-flash',
        imageReferenceCount: 1,
        clipPath: `renders/${relClip}`,
        mediaUrl: `/api/render/media?path=${encodeURIComponent(relClip)}&t=${Date.now()}`,
        downloadUrl: `/api/render/media?path=${encodeURIComponent(relClip)}&download=1`,
        byteLength: videoBuffer.byteLength,
      });
    } catch (err) {
      const statusCode =
        typeof (err as { statusCode?: number })?.statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 500;
      const message = err instanceof Error ? err.message : 'Stage 2 Veo video generation failed.';
      res.status(statusCode).json({ ok: false, error: message });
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
