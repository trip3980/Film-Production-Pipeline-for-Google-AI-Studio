// SPDX-License-Identifier: Apache-2.0
import { getDefaultIngredientBlobDriver } from '../lib/studioSettingsStore';
import {
  FLOW_PDF_REJECTION_TOAST,
  buildFlowMasterId,
  detectTallVerticalStrip,
} from './flowMasterSheetEngine';
import {
  type AutoMatchedPlateResult,
  linkedPlateToManualSlotLink,
  matchParsedPlatesToProject,
  parseReferencePlateFilename,
} from './plateAutoMatcher';
import type {
  LinkedReferencePlateRecord,
  ManualSlotPlateLink,
  ProjectPack,
} from '../types/projectPack';
import { isAllowedFlowImagePlateFile } from '../utils/exportSafe';
import { inspectAndExtractZipFile, isZipArchiveFile } from '../utils/zipReader';

import { FLOW_MASTER_PNG_TARGET_MAX_BYTES } from './flowMasterLayout';

export interface LinkedPlatesIngestionResult {
  linkedRecords: LinkedReferencePlateRecord[];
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
 * Deterministically rebinds existing `project.linkedPlatesById` records after a screenplay edit
 * or scene renumbering (`0` AI calls):
 * - Preserves & shifts mapped scene numbers through `oldToNewSceneMap` when provided
 * - Re-runs deterministic handle & scene matching so newly added/modified scenes auto-link
 * - Removes scene numbers outside `[1..project.scenes.length]`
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
      // For filename plates not pinned to hardcoded ScNNN numbers, or newly discovered scenes,
      // also include any fresh handle/subject matches from the updated script.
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

async function probeImageDimensions(file: File): Promise<{ width: number; height: number }> {
  if (typeof Image === 'undefined' || typeof URL === 'undefined') {
    return { width: 3840, height: 2160 };
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    let settled = false;
    const finish = (dims: { width: number; height: number }) => {
      if (settled) return;
      settled = true;
      globalThis.clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(dims);
    };
    const timer = globalThis.setTimeout(() => {
      finish({ width: 3840, height: 2160 });
    }, 4000);
    img.onload = () => {
      finish({
        width: img.naturalWidth || img.width || 3840,
        height: img.naturalHeight || img.height || 2160,
      });
    };
    img.onerror = () => {
      finish({ width: 3840, height: 2160 });
    };
    img.src = url;
  });
}

function buildPlateIdFromFilename(filename: string): string {
  const clean = filename
    .replace(/\.[A-Za-z0-9]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return clean || `plate_${Date.now()}`;
}

/**
 * Deterministically links a folder, `.zip` archive, or multi-file batch of Reference Master
 * `.png`/`.jpg`/`.webp` plates across all project scenes (`0` Gemini AI calls, `< 50ms` matching latency,
 * persists blobs in IndexedDB and metadata in `project.linkedPlatesById`).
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
  const validImages = files.filter((f) => isAllowedFlowImagePlateFile(f));

  if (validImages.length === 0) {
    const zipWarning = zipErrors.length > 0 ? ` ${zipErrors.join(' ')}` : '';
    return {
      linkedRecords: [],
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

  const parsedList = validImages.map((f) =>
    parseReferencePlateFilename((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name),
  );
  const matchedList: AutoMatchedPlateResult[] = matchParsedPlatesToProject(parsedList, project);
  const driver = getDefaultIngredientBlobDriver();
  const nowIso = new Date().toISOString();

  const linkedRecords: LinkedReferencePlateRecord[] = [];
  const matchedScenesSet = new Set<number>();
  const oversizedFilenames: string[] = [];
  let tallStripDetected = false;

  for (let i = 0; i < validImages.length; i += 1) {
    const file = validImages[i]!;
    const matched = matchedList[i]!;
    const dims = await probeImageDimensions(file);
    const isTall = detectTallVerticalStrip(dims.width, dims.height);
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
        : matched.assetType === 'location'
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
      mimeType: file.type || 'image/png',
      byteSize: file.size,
      width: dims.width,
      height: dims.height,
      updatedAtIso: nowIso,
      blob: file,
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
        mimeType: file.type || 'image/png',
        byteSize: file.size,
        width: dims.width,
        height: dims.height,
        updatedAtIso: nowIso,
        blob: file,
      });
    }

    for (const sc of matched.resolvedSceneNumbers) {
      matchedScenesSet.add(sc);
    }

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
      width: dims.width,
      height: dims.height,
      byteSize: file.size,
      mimeType: file.type || 'image/png',
      isTallStrip: isTall,
      updatedAtIso: nowIso,
    });
  }

  const count = linkedRecords.length;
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
  const baseSummary = `Linked ${count} ${count === 1 ? 'plate' : 'plates'}${zipSuffix} across ${sceneCount} ${
    sceneCount === 1 ? 'scene' : 'scenes'
  } (0 AI calls).${sizeWarn}${zipWarn}`;

  return {
    linkedRecords,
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
