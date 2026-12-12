// SPDX-License-Identifier: Apache-2.0
import {
  buildCanonicalStageRefRelPath,
  computeFastMediaFingerprint,
} from '../lib/craftNaming';
import { getDefaultIngredientBlobDriver } from '../lib/studioSettingsStore';
import {
  FLOW_PDF_REJECTION_TOAST,
  buildFlowMasterId,
  detectTallVerticalStrip,
} from './flowMasterSheetEngine';
import { FLOW_MASTER_PNG_TARGET_MAX_BYTES } from './flowMasterLayout';
import {
  type AutoMatchedPlateResult,
  type ParsedShotStageFrameFilename,
  linkedPlateToManualSlotLink,
  matchParsedPlatesToProject,
  parseReferencePlateFilename,
  parseShotStageFrameFilename,
} from './plateAutoMatcher';
import { getDefaultStudioMediaSourceAdapter } from './studioDiskService';
import type {
  LinkedReferencePlateRecord,
  LockedShotStageRecord,
  ManualSlotPlateLink,
  PlateDocLinkRecord,
  ProjectPack,
} from '../types/projectPack';
import { isAllowedFlowImagePlateFile } from '../utils/exportSafe';
import { inspectAndExtractZipFile, isZipArchiveFile } from '../utils/zipReader';

export interface IngestedShotStageFrameItem extends ParsedShotStageFrameFilename {
  docLink: PlateDocLinkRecord;
  thumbnailDataUrl: string;
  letterboxCropped: boolean;
}

export interface LinkedPlatesIngestionResult {
  linkedRecords: LinkedReferencePlateRecord[];
  ingestedStageFrames: IngestedShotStageFrameItem[];
  skippedManifestCount: number;
  matchedSceneCount: number;
  pdfRejected: boolean;
  tallStripDetected: boolean;
  expandedZipCount: number;
  oversizedFilenames: string[];
  statusMessage: string;
}

/**
 * Pure helper that merges newly linked `LinkedReferencePlateRecord` items into
 * `project.linkedPlatesById` without mutating unrelated project fields.
 */
export function mergeLinkedPlatesIntoProject(
  project: ProjectPack,
  linkedRecords: readonly LinkedReferencePlateRecord[],
): ProjectPack {
  if (linkedRecords.length === 0) return project;
  const nextLinked: Record<string, LinkedReferencePlateRecord> = {
    ...(project.linkedPlatesById ?? {}),
  };
  for (const rec of linkedRecords) {
    nextLinked[rec.plateId] = rec;
  }
  return {
    ...project,
    linkedPlatesById: nextLinked,
  };
}

/**
 * Upgrades `project.lockedStageShotsByShotId` in place with newly ingested `02_STAGE_REFS/`
 * `SC<NNN>_SH<NN>_StageRef.png` / `_EndStageRef.png` frames, promoting `stageFrameTier`
 * to `'approved_2d_keyframe'` without erasing saved Three.js 3D coordinates!
 */
export function mergeIngestedStageFramesIntoProject(
  project: ProjectPack,
  stageFrames: readonly IngestedShotStageFrameItem[],
): ProjectPack {
  if (stageFrames.length === 0) return project;
  const nextLocked: Record<string, LockedShotStageRecord> = {
    ...(project.lockedStageShotsByShotId ?? {}),
  };
  const nowIso = new Date().toISOString();

  for (const frame of stageFrames) {
    const existing = nextLocked[frame.shotId];
    const baseRecord: LockedShotStageRecord = existing ?? {
      shotId: frame.shotId,
      sceneNumber: frame.sceneNumber,
      shotNumber: frame.shotNumber,
      activeZoneKey: `scene_${String(frame.sceneNumber).padStart(3, '0')}_zone_main`,
      stageFrameTier: 'approved_2d_keyframe',
      flowInputMode: project.twoShotTransitionBridgesByShotId?.[frame.shotId]
        ? 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE'
        : 'FRAMES_SINGLE_SHOT_LOCK',
      transitionBridge: project.twoShotTransitionBridgesByShotId?.[frame.shotId] ?? null,
      flowVoiceCarryoverHandles: [],
      camera: {
        focalMm: 35,
        markA: { pos: [0, 1.6, 4.2], target: [0, 1.4, 0] },
        markB: { pos: [0, 1.6, 4.0], target: [0, 1.4, 0] },
        cutawayEnabled: true,
        noCutInClampEnabled: true,
      },
      actors: [],
      stageProps: [],
      startStageRefRelPath: frame.docLink.relPath,
      thumbnailDataUrl: frame.thumbnailDataUrl,
      plainStagingOverrideLine: `${frame.shotId} locked to approved 2D painted Frame 0 (${frame.docLink.relPath}).`,
      nanoBananaKeyframePrompt: '',
      lockedAtIso: nowIso,
    };

    if (frame.variant === 'end') {
      nextLocked[frame.shotId] = {
        ...baseRecord,
        stageFrameTier: 'approved_2d_keyframe',
        endDocLink: frame.docLink,
        lockedAtIso: nowIso,
      };
    } else if (frame.variant === 'director_arrows') {
      nextLocked[frame.shotId] = {
        ...baseRecord,
        directorArrowsDocLink: frame.docLink,
        lockedAtIso: nowIso,
      };
    } else {
      nextLocked[frame.shotId] = {
        ...baseRecord,
        stageFrameTier: 'approved_2d_keyframe',
        startDocLink: frame.docLink,
        thumbnailDataUrl: frame.thumbnailDataUrl || baseRecord.thumbnailDataUrl,
        lockedAtIso: nowIso,
      };
    }
  }

  return {
    ...project,
    lockedStageShotsByShotId: nextLocked,
  };
}

/**
 * Deterministically rebinds existing `project.linkedPlatesById` records after a screenplay edit
 * or scene renumbering (`0` AI calls).
 */
export function rebindLinkedPlatesToProject(
  project: ProjectPack,
  oldToNewSceneMap?: ReadonlyMap<number, number>,
): ProjectPack {
  const existingMap = project.linkedPlatesById;
  if (!existingMap) return project;
  const entries = Object.values(existingMap);
  if (entries.length === 0) return project;

  const validSceneSet = new Set(project.scenes.map((s) => s.sceneNumber));
  const parsedList = entries.map((plate) => parseReferencePlateFilename(plate.filename));
  const rematched = matchParsedPlatesToProject(parsedList, project);
  const nowIso = new Date().toISOString();

  const nextLinked: Record<string, LinkedReferencePlateRecord> = {};

  for (let i = 0; i < entries.length; i += 1) {
    const prev = entries[i]!;
    const parsed = parsedList[i]!;
    const fresh = rematched[i]!;

    const nextSceneSet = new Set<number>();

    if (oldToNewSceneMap) {
      for (const oldSc of prev.sceneNumbers) {
        const mappedSc = oldToNewSceneMap.get(oldSc);
        if (typeof mappedSc === 'number' && validSceneSet.has(mappedSc)) {
          nextSceneSet.add(mappedSc);
        }
      }
      if (parsed.sceneNumbers.length === 0 || nextSceneSet.size === 0) {
        for (const freshSc of fresh.resolvedSceneNumbers) {
          if (validSceneSet.has(freshSc)) {
            nextSceneSet.add(freshSc);
          }
        }
      }
    } else {
      for (const freshSc of fresh.resolvedSceneNumbers) {
        if (validSceneSet.has(freshSc)) {
          nextSceneSet.add(freshSc);
        }
      }
      for (const prevSc of prev.sceneNumbers) {
        if (validSceneSet.has(prevSc)) {
          nextSceneSet.add(prevSc);
        }
      }
    }

    nextLinked[prev.plateId] = {
      ...prev,
      assetType: parsed.assetType,
      ...(parsed.isPortraitProp ? { isPortraitProp: true } : { isPortraitProp: undefined }),
      matchedHandle: fresh.matchedHandle ?? prev.matchedHandle,
      sceneNumbers: Array.from(nextSceneSet).sort((a, b) => a - b),
      updatedAtIso: nowIso,
    };
  }

  return {
    ...project,
    linkedPlatesById: nextLinked,
  };
}

async function expandZipArchivesFromFileList(
  files: readonly File[],
): Promise<{ expandedFiles: File[]; expandedZipCount: number; zipErrors: string[] }> {
  const expandedFiles: File[] = [];
  const zipErrors: string[] = [];
  let expandedZipCount = 0;

  for (const file of files) {
    if (isZipArchiveFile(file)) {
      try {
        const { files: extracted } = await inspectAndExtractZipFile(file);
        expandedZipCount += 1;
        expandedFiles.push(...extracted);
      } catch (err) {
        zipErrors.push(
          `${file.name}: ${err instanceof Error ? err.message : 'Unable to unpack .zip archive.'}`,
        );
      }
    } else {
      expandedFiles.push(file);
    }
  }

  return { expandedFiles, expandedZipCount, zipErrors };
}

export interface PlateThumbnailResult {
  width: number;
  height: number;
  thumbnailDataUrl: string;
  thumbnailBlob: Blob;
  thumbnailByteSize: number;
  letterboxCropped: boolean;
  croppedPngBytes?: Uint8Array;
}

/**
 * Browser-safe `<canvas>` black-bar letterbox detector (`meanLuma < 28`, max `16%` per edge).
 * Zero `node:zlib` imports so the client Vite bundle remains 100% Node-free!
 */
function detectLetterboxCropBox(
  img: HTMLImageElement,
  origW: number,
  origH: number,
): { sx: number; sy: number; sw: number; sh: number; cropped: boolean } {
  if (typeof document === 'undefined' || origW < 32 || origH < 32) {
    return { sx: 0, sy: 0, sw: origW, sh: origH, cropped: false };
  }
  const probeW = Math.min(320, origW);
  const probeH = Math.max(18, Math.round((origH / origW) * probeW));
  const probe = document.createElement('canvas');
  probe.width = probeW;
  probe.height = probeH;
  const pctx = probe.getContext('2d');
  if (!pctx) {
    return { sx: 0, sy: 0, sw: origW, sh: origH, cropped: false };
  }
  pctx.drawImage(img, 0, 0, probeW, probeH);
  const rgba = pctx.getImageData(0, 0, probeW, probeH).data;

  const rowMeanLuma = (y: number): number => {
    let sum = 0;
    const rowOff = y * probeW * 4;
    for (let x = 0; x < probeW; x += 1) {
      const idx = rowOff + x * 4;
      const a = rgba[idx + 3]!;
      if (a < 16) return 255;
      sum += 0.2126 * rgba[idx]! + 0.7152 * rgba[idx + 1]! + 0.0722 * rgba[idx + 2]!;
    }
    return sum / probeW;
  };

  const colMeanLuma = (x: number, y0: number, y1: number): number => {
    const span = Math.max(1, y1 - y0);
    let sum = 0;
    for (let y = y0; y < y1; y += 1) {
      const idx = (y * probeW + x) * 4;
      const a = rgba[idx + 3]!;
      if (a < 16) return 255;
      sum += 0.2126 * rgba[idx]! + 0.7152 * rgba[idx + 1]! + 0.0722 * rgba[idx + 2]!;
    }
    return sum / span;
  };

  const maxCropY = Math.floor(probeH * 0.16);
  const maxCropX = Math.floor(probeW * 0.16);
  let top = 0;
  while (top < maxCropY && rowMeanLuma(top) < 28) top += 1;
  let bottom = 0;
  while (bottom < maxCropY && probeH - 1 - bottom > top && rowMeanLuma(probeH - 1 - bottom) < 28) {
    bottom += 1;
  }
  let left = 0;
  while (left < maxCropX && colMeanLuma(left, top, probeH - bottom) < 28) left += 1;
  let right = 0;
  while (
    right < maxCropX &&
    probeW - 1 - right > left &&
    colMeanLuma(probeW - 1 - right, top, probeH - bottom) < 28
  ) {
    right += 1;
  }

  if (top === 0 && bottom === 0 && left === 0 && right === 0) {
    return { sx: 0, sy: 0, sw: origW, sh: origH, cropped: false };
  }

  const scaleX = origW / probeW;
  const scaleY = origH / probeH;
  const sx = Math.min(origW - 2, Math.round(left * scaleX));
  const sy = Math.min(origH - 2, Math.round(top * scaleY));
  const sw = Math.max(2, origW - sx - Math.round(right * scaleX));
  const sh = Math.max(2, origH - sy - Math.round(bottom * scaleY));
  return { sx, sy, sw, sh, cropped: sw < origW || sh < origH };
}

export async function generatePlateThumbnail(
  file: File,
  options?: { exportCroppedPngBytes?: boolean },
): Promise<PlateThumbnailResult> {
  const fallbackDims = { width: 3840, height: 2160 };
  if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof document === 'undefined') {
    const dummyBlob = new Blob([], { type: 'image/webp' });
    let rawBytes: Uint8Array | undefined;
    if (options?.exportCroppedPngBytes) {
      rawBytes = new Uint8Array(await file.arrayBuffer());
    }
    return {
      width: fallbackDims.width,
      height: fallbackDims.height,
      thumbnailDataUrl: '',
      thumbnailBlob: dummyBlob,
      thumbnailByteSize: 0,
      letterboxCropped: false,
      croppedPngBytes: rawBytes,
    };
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      let settled = false;
      const timer = globalThis.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`Timeout loading image: ${file.name}`));
        }
      }, 5000);
      el.onload = () => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timer);
          resolve(el);
        }
      };
      el.onerror = () => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timer);
          reject(new Error(`Failed to decode image: ${file.name}`));
        }
      };
      el.src = url;
    });

    const origWidth = img.naturalWidth || img.width || fallbackDims.width;
    const origHeight = img.naturalHeight || img.height || fallbackDims.height;
    const crop = detectLetterboxCropBox(img, origWidth, origHeight);

    const targetW = 320;
    const targetH = 180;
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const dummyBlob = new Blob([], { type: 'image/webp' });
      return {
        width: crop.sw,
        height: crop.sh,
        thumbnailDataUrl: '',
        thumbnailBlob: dummyBlob,
        thumbnailByteSize: 0,
        letterboxCropped: crop.cropped,
      };
    }

    ctx.fillStyle = '#FAF5E8';
    ctx.fillRect(0, 0, targetW, targetH);

    const scale = Math.min(targetW / crop.sw, targetH / crop.sh);
    const drawW = crop.sw * scale;
    const drawH = crop.sh * scale;
    const drawX = (targetW - drawW) / 2;
    const drawY = (targetH - drawH) / 2;

    ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, drawX, drawY, drawW, drawH);

    let thumbnailDataUrl = '';
    try {
      thumbnailDataUrl = canvas.toDataURL('image/webp', 0.82);
      if (!thumbnailDataUrl.startsWith('data:image/webp')) {
        thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.82);
      }
    } catch {
      thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    }

    const mimeType = thumbnailDataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
    const thumbnailBlob = await new Promise<Blob>((res) => {
      canvas.toBlob(
        (b) => {
          res(b ?? new Blob([], { type: mimeType }));
        },
        mimeType,
        0.82,
      );
    });

    let croppedPngBytes: Uint8Array | undefined;
    if (options?.exportCroppedPngBytes) {
      if (crop.cropped) {
        const cropCanvas = document.createElement('canvas');
        cropCanvas.width = crop.sw;
        cropCanvas.height = crop.sh;
        const cctx = cropCanvas.getContext('2d');
        if (cctx) {
          cctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
          const pngBlob = await new Promise<Blob>((res) => {
            cropCanvas.toBlob((b) => res(b ?? file), 'image/png');
          });
          croppedPngBytes = new Uint8Array(await pngBlob.arrayBuffer());
        }
      }
      if (!croppedPngBytes) {
        croppedPngBytes = new Uint8Array(await file.arrayBuffer());
      }
    }

    return {
      width: crop.sw,
      height: crop.sh,
      thumbnailDataUrl,
      thumbnailBlob,
      thumbnailByteSize: thumbnailBlob.size || Math.round(thumbnailDataUrl.length * 0.75),
      letterboxCropped: crop.cropped,
      croppedPngBytes,
    };
  } catch {
    const dummyBlob = new Blob([], { type: 'image/webp' });
    return {
      width: fallbackDims.width,
      height: fallbackDims.height,
      thumbnailDataUrl: '',
      thumbnailBlob: dummyBlob,
      thumbnailByteSize: 0,
      letterboxCropped: false,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function buildPlateIdFromFilename(filename: string): string {
  const clean = filename
    .replace(/\.[A-Za-z0-9]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return clean || `plate_${Date.now()}`;
}

function isIgnoredManifestSidecarFile(file: File): boolean {
  const lower = file.name.trim().toLowerCase();
  return lower.endsWith('.md') || lower.endsWith('.json') || lower.endsWith('.txt');
}

/**
 * Deterministically links a folder, `.zip` archive, or multi-file batch of Reference Master
 * `.png`/`.jpg`/`.webp` plates AND shot-level `SC<NNN>_SH<NN>_StageRef.png` Frame-0 keyframes
 * across all project scenes (`0` Gemini AI calls, `< 50ms` matching latency).
 */
export async function ingestLinkedPlatesFromFileList(
  fileList: FileList | readonly File[],
  project: ProjectPack,
): Promise<LinkedPlatesIngestionResult> {
  const rawFiles = Array.from(fileList);
  const { expandedFiles: files, expandedZipCount, zipErrors } =
    await expandZipArchivesFromFileList(rawFiles);
  const pdfRejected = files.some(
    (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
  );
  const skippedManifestCount = files.filter((f) => isIgnoredManifestSidecarFile(f)).length;
  const validImages = files.filter((f) => isAllowedFlowImagePlateFile(f));

  if (validImages.length === 0) {
    const zipWarning = zipErrors.length > 0 ? ` ${zipErrors.join(' ')}` : '';
    return {
      linkedRecords: [],
      ingestedStageFrames: [],
      skippedManifestCount,
      matchedSceneCount: 0,
      pdfRejected,
      tallStripDetected: false,
      expandedZipCount,
      oversizedFilenames: [],
      statusMessage: pdfRejected
        ? `${FLOW_PDF_REJECTION_TOAST}${zipWarning}`
        : zipErrors.length > 0
          ? zipErrors.join(' ')
          : 'Select image plates (.png, .jpg, or .webp) or a .zip archive to link.',
    };
  }

  const stageFrameEntries: Array<{ file: File; stageHit: ParsedShotStageFrameFilename }> = [];
  const plateImageFiles: File[] = [];

  for (const imgFile of validImages) {
    const relOrName =
      (imgFile as File & { webkitRelativePath?: string }).webkitRelativePath || imgFile.name;
    const stageHit = parseShotStageFrameFilename(relOrName);
    if (stageHit) {
      stageFrameEntries.push({ file: imgFile, stageHit });
    } else {
      plateImageFiles.push(imgFile);
    }
  }

  const mediaAdapter = getDefaultStudioMediaSourceAdapter();
  const ingestedStageFrames: IngestedShotStageFrameItem[] = [];
  const matchedScenesSet = new Set<number>();

  for (const { file, stageHit } of stageFrameEntries) {
    const thumbRes = await generatePlateThumbnail(file, { exportCroppedPngBytes: true });
    const bytes = thumbRes.croppedPngBytes ?? new Uint8Array(await file.arrayBuffer());
    const docLink = await mediaAdapter.ingestApprovedShotStageFrame(null, {
      sceneNumber: stageHit.sceneNumber,
      shotNumber: stageHit.shotNumber,
      variant: stageHit.variant,
      bytesOrBlob: bytes,
      width: thumbRes.width,
      height: thumbRes.height,
    });
    matchedScenesSet.add(stageHit.sceneNumber);
    ingestedStageFrames.push({
      ...stageHit,
      docLink: {
        ...docLink,
        relPath: buildCanonicalStageRefRelPath(
          stageHit.sceneNumber,
          stageHit.shotNumber,
          stageHit.variant,
        ),
        fingerprint: computeFastMediaFingerprint(bytes),
      },
      thumbnailDataUrl: thumbRes.thumbnailDataUrl,
      letterboxCropped: thumbRes.letterboxCropped,
    });
  }

  const parsedList = plateImageFiles.map((f) =>
    parseReferencePlateFilename((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name),
  );
  const matchedList: AutoMatchedPlateResult[] = matchParsedPlatesToProject(parsedList, project);
  const driver = getDefaultIngredientBlobDriver();
  const nowIso = new Date().toISOString();

  const linkedRecords: LinkedReferencePlateRecord[] = [];
  const oversizedFilenames: string[] = [];
  let tallStripDetected = false;

  for (let i = 0; i < plateImageFiles.length; i += 1) {
    const file = plateImageFiles[i]!;
    const matched = matchedList[i]!;
    const thumbRes = await generatePlateThumbnail(file);
    const isTall = detectTallVerticalStrip(thumbRes.width, thumbRes.height);
    if (isTall) {
      tallStripDetected = true;
    }
    if (file.size > FLOW_MASTER_PNG_TARGET_MAX_BYTES) {
      oversizedFilenames.push(matched.cleanFilename);
    }

    const plateId = buildPlateIdFromFilename(matched.cleanFilename);
    const assetId = `${project.projectId}::PLATE::${plateId}`;
    const blobKind: 'character' | 'scene' | 'prop' =
      matched.assetType === 'character' || matched.assetType === 'pet'
        ? 'character'
        : matched.assetType === 'location' || matched.assetType === 'environment_layer'
          ? 'scene'
          : 'prop';
    const handleForStore: `@${string}` =
      matched.matchedHandle ??
      (`@${matched.subjectName.replace(/[^A-Za-z0-9]+/g, '_') || 'Linked_Plate'}` as `@${string}`);

    await driver.putBlob({
      assetId,
      projectId: project.projectId,
      handle: handleForStore,
      lookOrRefId: plateId,
      kind: blobKind,
      label: matched.humanBadgeLabel,
      sourceFilename: matched.cleanFilename,
      sourcePage: 1,
      mimeType: thumbRes.thumbnailBlob.type || 'image/webp',
      byteSize: thumbRes.thumbnailByteSize,
      width: thumbRes.width,
      height: thumbRes.height,
      updatedAtIso: nowIso,
      blob: thumbRes.thumbnailBlob,
    });

    if (matched.matchedHandle) {
      const masterId = buildFlowMasterId(matched.matchedHandle, matched.lightingClock);
      await driver.putBlob({
        assetId: `${project.projectId}::MASTER::${masterId}`,
        projectId: project.projectId,
        handle: matched.matchedHandle,
        lookOrRefId: masterId,
        kind: blobKind,
        label: matched.humanBadgeLabel,
        sourceFilename: matched.cleanFilename,
        sourcePage: 1,
        mimeType: thumbRes.thumbnailBlob.type || 'image/webp',
        byteSize: thumbRes.thumbnailByteSize,
        width: thumbRes.width,
        height: thumbRes.height,
        updatedAtIso: nowIso,
        blob: thumbRes.thumbnailBlob,
      });
    }

    for (const sc of matched.resolvedSceneNumbers) {
      matchedScenesSet.add(sc);
    }

    const rawBytes = new Uint8Array(await file.arrayBuffer());
    linkedRecords.push({
      plateId,
      assetId,
      filename: matched.cleanFilename,
      assetType: matched.assetType,
      ...(matched.isPortraitProp ? { isPortraitProp: true } : {}),
      subjectName: matched.subjectName,
      plateNumber: matched.plateNumber,
      sceneNumbers: matched.resolvedSceneNumbers,
      lightingClock: matched.lightingClock,
      shortLookLabel: matched.shortLookLabel,
      humanBadgeLabel: matched.humanBadgeLabel,
      matchedHandle: matched.matchedHandle,
      width: thumbRes.width,
      height: thumbRes.height,
      byteSize: thumbRes.thumbnailByteSize,
      thumbnailByteSize: thumbRes.thumbnailByteSize,
      thumbnailDataUrl: thumbRes.thumbnailDataUrl,
      mimeType: thumbRes.thumbnailBlob.type || 'image/webp',
      isTallStrip: isTall,
      docLink: {
        relPath: `01_PLATES/${matched.cleanFilename}`,
        fingerprint: computeFastMediaFingerprint(rawBytes),
        byteSize: rawBytes.byteLength,
        width: thumbRes.width,
        height: thumbRes.height,
        isPlaceholder: false,
        stageFrameTier: 'approved_2d_keyframe',
        updatedAtIso: nowIso,
      },
      updatedAtIso: nowIso,
    });
  }

  const plateCount = linkedRecords.length;
  const stageCount = ingestedStageFrames.length;
  const sceneCount = matchedScenesSet.size;
  const zipSuffix =
    expandedZipCount > 0
      ? ` from ${expandedZipCount} .zip archive${expandedZipCount === 1 ? '' : 's'}`
      : '';
  const sizeWarn =
    oversizedFilenames.length > 0
      ? ` Warning: ${oversizedFilenames.length} plate${oversizedFilenames.length === 1 ? ' exceeds' : 's exceed'} Google Flow's 10 MB cap (${oversizedFilenames.slice(0, 2).join(', ')}${oversizedFilenames.length > 2 ? '…' : ''}).`
      : '';
  const zipWarn = zipErrors.length > 0 ? ` (${zipErrors.join(' ')})` : '';
  const parts: string[] = [];
  if (plateCount > 0) {
    parts.push(`${plateCount} ${plateCount === 1 ? 'plate' : 'plates'}`);
  }
  if (stageCount > 0) {
    parts.push(`${stageCount} Approved Frame-0 StageRef${stageCount === 1 ? '' : 's'} (02_STAGE_REFS)`);
  }
  const baseSummary = `Linked ${parts.join(' + ') || '0 items'}${zipSuffix} across ${sceneCount} ${
    sceneCount === 1 ? 'scene' : 'scenes'
  } (0 AI calls).${sizeWarn}${zipWarn}`;

  return {
    linkedRecords,
    ingestedStageFrames,
    skippedManifestCount,
    matchedSceneCount: sceneCount,
    pdfRejected,
    tallStripDetected,
    expandedZipCount,
    oversizedFilenames,
    statusMessage: pdfRejected ? `${FLOW_PDF_REJECTION_TOAST} ${baseSummary}` : baseSummary,
  };
}

/**
 * Decodes a single dropped image file for a specific Shot Slot and produces both
 * the updated `LinkedReferencePlateRecord` and the `ManualSlotPlateLink` binding.
 */
export async function ingestSingleFileForSlotLink(
  file: File,
  project: ProjectPack,
  sceneNumber: number,
): Promise<{
  plateRecord: LinkedReferencePlateRecord;
  manualLink: ManualSlotPlateLink;
}> {
  const result = await ingestLinkedPlatesFromFileList([file], project);
  const record = result.linkedRecords[0];
  if (!record) {
    throw new Error(FLOW_PDF_REJECTION_TOAST);
  }
  if (!record.sceneNumbers.includes(sceneNumber)) {
    record.sceneNumbers = [...record.sceneNumbers, sceneNumber].sort((a, b) => a - b);
  }
  return {
    plateRecord: record,
    manualLink: linkedPlateToManualSlotLink(record),
  };
}
