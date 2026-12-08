// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  STRICT_4K_15S_24FPS_ONLY,
  type VideoFfprobeMetadata,
  type VideoSpecOverride,
  validateVideoFfprobeSpec,
} from './pipelineRules.ts';

export interface RemoteUploadVerification {
  remoteUri: string;
  remoteSha256: string;
  remoteSizeBytes: number;
}

export interface ZeroLocalBloatPurgeResult {
  status: 'UPLOADED_VERIFIED_PURGED';
  localScratchPath: string;
  localPurged: boolean;
  sha256: string;
  sizeBytes: number;
  remoteUri: string;
  ffprobeVerified: true;
  verifiedAtUtc: string;
}

export async function computeFileSha256(filePath: string): Promise<{ sha256: string; sizeBytes: number }> {
  const resolved = path.resolve(filePath);
  const stat = fs.statSync(resolved);
  if (!stat.isFile() || stat.size <= 0) {
    throw new Error(`Zero-Local-Bloat blocked: local scratch clip '${filePath}' is missing or empty.`);
  }
  const hash = createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    const stream = fs.createReadStream(resolved);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve());
  });
  return {
    sha256: hash.digest('hex'),
    sizeBytes: stat.size,
  };
}

export async function executeZeroLocalBloatUploadAndPurge(params: {
  localScratchPath: string;
  ffprobeSpec: VideoFfprobeMetadata;
  videoSpecOverride?: VideoSpecOverride | null;
  remoteDestFilePath?: string;
  uploadAndVerifyRemote?: (input: {
    localScratchPath: string;
    sha256: string;
    sizeBytes: number;
  }) => Promise<RemoteUploadVerification>;
}): Promise<ZeroLocalBloatPurgeResult> {
  const scratchResolved = path.resolve(params.localScratchPath);
  if (!fs.existsSync(scratchResolved)) {
    throw new Error(`Zero-Local-Bloat blocked: local scratch clip does not exist at '${params.localScratchPath}'.`);
  }

  // 1. FFprobe spec gate BEFORE hashing/uploading (never promote non-4K/non-15s/non-24fps)
  const gate = validateVideoFfprobeSpec(params.ffprobeSpec, {
    strict4k15s24fpsOnly: STRICT_4K_15S_24FPS_ONLY,
    videoSpecOverride: params.videoSpecOverride,
  });
  if (!gate.valid) {
    throw new Error(
      `Zero-Local-Bloat FFprobe gate failed (${gate.status}) — local scratch retained for inspection: ${gate.errors.join(' | ')}`,
    );
  }

  // 2. Local SHA-256 + byte size calculation
  const localDigest = await computeFileSha256(scratchResolved);

  // 3. Upload to remote Google Drive Stream / Cloud destination & read back remote verification
  let remoteVer: RemoteUploadVerification;
  if (params.uploadAndVerifyRemote) {
    remoteVer = await params.uploadAndVerifyRemote({
      localScratchPath: scratchResolved,
      sha256: localDigest.sha256,
      sizeBytes: localDigest.sizeBytes,
    });
  } else if (params.remoteDestFilePath) {
    const destResolved = path.resolve(params.remoteDestFilePath);
    if (destResolved === scratchResolved) {
      throw new Error('Zero-Local-Bloat blocked: remoteDestFilePath cannot equal localScratchPath.');
    }
    fs.mkdirSync(path.dirname(destResolved), { recursive: true });
    const tmpDest = `${destResolved}.uploading.tmp`;
    fs.copyFileSync(scratchResolved, tmpDest);
    fs.renameSync(tmpDest, destResolved);
    const remoteDigest = await computeFileSha256(destResolved);
    remoteVer = {
      remoteUri: destResolved,
      remoteSha256: remoteDigest.sha256,
      remoteSizeBytes: remoteDigest.sizeBytes,
    };
  } else {
    throw new Error('Zero-Local-Bloat requires either uploadAndVerifyRemote callback or remoteDestFilePath.');
  }

  // 4. Refuse purge unless remote byte size AND SHA-256 match 100%
  if (
    remoteVer.remoteSizeBytes !== localDigest.sizeBytes ||
    remoteVer.remoteSha256.toLowerCase() !== localDigest.sha256.toLowerCase()
  ) {
    throw new Error(
      `Zero-Local-Bloat verification mismatch — local temp preserved: expected ${localDigest.sha256} (${localDigest.sizeBytes}B), remote reported ${remoteVer.remoteSha256} (${remoteVer.remoteSizeBytes}B).`,
    );
  }

  // 5. Purge local scratch temp file only after remote verification passes
  fs.unlinkSync(scratchResolved);

  return {
    status: 'UPLOADED_VERIFIED_PURGED',
    localScratchPath: scratchResolved,
    localPurged: !fs.existsSync(scratchResolved),
    sha256: localDigest.sha256,
    sizeBytes: localDigest.sizeBytes,
    remoteUri: remoteVer.remoteUri,
    ffprobeVerified: true,
    verifiedAtUtc: new Date().toISOString(),
  };
}
