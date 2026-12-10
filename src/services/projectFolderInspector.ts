// SPDX-License-Identifier: Apache-2.0
/**
 * Deterministic Zero-API Project Folder & `.zip` Asset Inspector.
 *
 * Unpacks `.zip` archives and nested folders in client memory with zero API keys and zero AI calls,
 * separating real screenplay scripts (`.fountain`, `.spmd`, slugline `.txt`), Character vs. Scene
 * Reference `.pdf` sheets, and Flow-ready `.png`/`.jpg`/`.webp` Reference Image Plates while
 * ignoring OS junk (`.DS_Store`, `__MACOSX`, `._*`, `Thumbs.db`, unrecognized files).
 */
import { fdxXmlToFountainText, isLikelyFdxXml } from '../lib/scriptcraft/scriptDoc';
import { isAllowedFlowImagePlateFile } from '../utils/exportSafe';
import {
  inspectAndExtractZipFile,
  isJunkOrHiddenArchivePath,
  isZipArchiveFile,
} from '../utils/zipReader';

export interface ProjectFolderInspectionResult {
  primaryScreenplayFile: File | null;
  screenplayText: string;
  detectedSceneCount: number;
  inferredProjectTitle: string;
  additionalScriptFiles: File[];
  characterPdfFiles: File[];
  scenePdfFiles: File[];
  plateImageFiles: File[];
  ignoredFiles: string[];
  warnings: string[];
  expandedZipCount: number;
  totalInspectedCount: number;
  summaryText: string;
}

const MAX_TEXT_SCRIPT_INSPECT_BYTES = 5 * 1024 * 1024;

const SCREENPLAY_SLUGLINE_LINE_REGEX =
  /^\s*(?:\d+[A-Z]?\s+)?(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\/E\.?|INT\.?|EXT\.?)(?=\s+|[A-Z])/i;

const CHARACTER_PDF_PATH_REGEX =
  /(?:^|[/_-\s])(?:char(?:acter)?s?|cast|actors?|looks?|outfits?|wardrobe|turnaround|makeover|personas?)(?:$|[/_-\s.])/i;

const SCENE_PDF_PATH_REGEX =
  /(?:^|[/_-\s])(?:scenes?|locs?|locations?|rooms?|sets?|houses?|interiors?|exteriors?|props?|vehicles?|360)(?:$|[/_-\s.])/i;

const NON_SCRIPT_TEXT_NAME_REGEX =
  /^(?:readme|license|notice|attribution|changelog|credits|manifest|notes?|todo|instructions?)\b/i;

export function getFileDisplayPath(file: File): string {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return rel && rel.trim() ? rel.replace(/\\/g, '/').trim() : file.name;
}

function cleanHumanTitleFromSlugOrFilename(rawName: string): string {
  return rawName
    .replace(/\.(?:zip|fountain|fdx|spmd|txt|md)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countScreenplaySluglines(text: string): number {
  const lines = text.split(/\r?\n/);
  let count = 0;
  for (const line of lines) {
    if (SCREENPLAY_SLUGLINE_LINE_REGEX.test(line)) {
      count += 1;
    }
  }
  return count;
}

function extractFountainTitleHeader(text: string): string | null {
  const match = /^\s*Title\s*:\s*(.+)$/im.exec(text.slice(0, 1200));
  const raw = match?.[1]?.replace(/[*_]/g, '').trim();
  return raw || null;
}

function isLikelyCharacterPdf(relativePath: string): boolean {
  const hasCharHint = CHARACTER_PDF_PATH_REGEX.test(relativePath);
  const hasSceneHint = SCENE_PDF_PATH_REGEX.test(relativePath);
  if (hasCharHint && !hasSceneHint) return true;
  if (hasSceneHint && !hasCharHint) return false;
  // Compare position/specificity when path mentions both
  return hasCharHint;
}

interface ScriptCandidate {
  file: File;
  text: string;
  score: number;
  sluglineCount: number;
}

/**
 * Recursively collects dropped files from drag-and-drop `DataTransfer`, including
 * real desktop folders when `webkitGetAsEntry()` is supported by the browser.
 */
export async function readDroppedDataTransferFiles(
  dataTransfer: DataTransfer,
): Promise<File[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const hasEntryReader = items.some(
    (item) => typeof (item as DataTransferItem & { webkitGetAsEntry?: () => unknown }).webkitGetAsEntry === 'function',
  );

  if (!hasEntryReader) {
    return Array.from(dataTransfer.files ?? []);
  }

  type FileSystemEntryLike = {
    isFile: boolean;
    isDirectory: boolean;
    fullPath?: string;
    file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
    createReader?: () => {
      readEntries: (
        cb: (entries: FileSystemEntryLike[]) => void,
        err?: (e: unknown) => void,
      ) => void;
    };
  };

  const collected: File[] = [];

  const readEntry = async (entry: FileSystemEntryLike): Promise<void> => {
    if (entry.isFile && typeof entry.file === 'function') {
      const f = await new Promise<File | null>((resolve) => {
        entry.file!(
          (fileObj) => resolve(fileObj),
          () => resolve(null),
        );
      });
      if (f) {
        const cleanRel = (entry.fullPath ?? f.name).replace(/^\/+/, '');
        if (cleanRel && !getFileDisplayPath(f).includes('/')) {
          try {
            Object.defineProperty(f, 'webkitRelativePath', {
              value: cleanRel,
              configurable: true,
            });
          } catch {
            // Keep original File if environment freezes webkitRelativePath
          }
        }
        collected.push(f);
      }
      return;
    }

    if (entry.isDirectory && typeof entry.createReader === 'function') {
      const reader = entry.createReader();
      let batch: FileSystemEntryLike[] = [];
      do {
        batch = await new Promise<FileSystemEntryLike[]>((resolve) => {
          reader.readEntries(
            (entries) => resolve(entries),
            () => resolve([]),
          );
        });
        for (const child of batch) {
          await readEntry(child);
        }
      } while (batch.length > 0);
    }
  };

  for (const item of items) {
    if (item.kind !== 'file') continue;
    const entry = (
      item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntryLike | null }
    ).webkitGetAsEntry?.();
    if (entry) {
      await readEntry(entry);
    } else {
      const fallback = item.getAsFile();
      if (fallback) collected.push(fallback);
    }
  }

  return collected.length > 0 ? collected : Array.from(dataTransfer.files ?? []);
}

/**
 * Deterministically inspects a dropped/picked folder, `.zip` archive(s), or mixed files
 * using `0` API keys and `0` AI calls.
 */
export async function inspectProjectAssets(
  rawFiles: FileList | readonly File[],
): Promise<ProjectFolderInspectionResult> {
  const inputFiles = Array.from(rawFiles);
  const expandedFiles: File[] = [];
  const ignoredFiles: string[] = [];
  const warnings: string[] = [];
  let expandedZipCount = 0;
  let sourceContainerHint = '';

  for (const raw of inputFiles) {
    const rawPath = getFileDisplayPath(raw);
    if (isJunkOrHiddenArchivePath(rawPath)) {
      ignoredFiles.push(rawPath);
      continue;
    }

    if (isZipArchiveFile(raw)) {
      if (!sourceContainerHint) {
        sourceContainerHint = cleanHumanTitleFromSlugOrFilename(raw.name);
      }
      try {
        const extracted = await inspectAndExtractZipFile(raw);
        expandedZipCount += 1;
        expandedFiles.push(...extracted.files);
        ignoredFiles.push(...extracted.skippedEntries);
      } catch (err) {
        warnings.push(
          `${raw.name}: ${err instanceof Error ? err.message : 'Unable to unpack .zip archive.'}`,
        );
      }
      continue;
    }

    if (!sourceContainerHint && rawPath.includes('/')) {
      const topFolder = rawPath.split('/')[0]?.trim();
      if (topFolder) {
        sourceContainerHint = cleanHumanTitleFromSlugOrFilename(topFolder);
      }
    }
    expandedFiles.push(raw);
  }

  // Deduplicate identical files by relative path + byte size
  const seenKeys = new Set<string>();
  const uniqueFiles: File[] = [];
  for (const f of expandedFiles) {
    const relPath = getFileDisplayPath(f);
    if (isJunkOrHiddenArchivePath(relPath)) {
      ignoredFiles.push(relPath);
      continue;
    }
    const dedupKey = `${relPath.toLowerCase()}::${f.size}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    uniqueFiles.push(f);
  }

  const scriptCandidates: ScriptCandidate[] = [];
  const characterPdfFiles: File[] = [];
  const scenePdfFiles: File[] = [];
  const plateImageFiles: File[] = [];

  for (const file of uniqueFiles) {
    const relPath = getFileDisplayPath(file);
    const lowerName = file.name.toLowerCase();

    if (isAllowedFlowImagePlateFile(file)) {
      plateImageFiles.push(file);
      continue;
    }

    if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) {
      if (isLikelyCharacterPdf(relPath)) {
        characterPdfFiles.push(file);
      } else {
        scenePdfFiles.push(file);
      }
      continue;
    }

    const isFountainExt = lowerName.endsWith('.fountain') || lowerName.endsWith('.spmd');
    const isFdxExt = lowerName.endsWith('.fdx');
    const isPlainTextExt = lowerName.endsWith('.txt') || lowerName.endsWith('.md');

    if (isFountainExt || isFdxExt || isPlainTextExt) {
      if (file.size > MAX_TEXT_SCRIPT_INSPECT_BYTES) {
        ignoredFiles.push(`${relPath} (text file > 5 MB)`);
        continue;
      }
      try {
        const rawText = await file.text();
        const text = isFdxExt || isLikelyFdxXml(rawText) ? fdxXmlToFountainText(rawText) : rawText;
        const sluglineCount = countScreenplaySluglines(text);
        const hasTitleHeader = /^\s*Title\s*:/im.test(text.slice(0, 600));
        const hasFadeIn = /^\s*FADE\s+IN\b/im.test(text.slice(0, 600));

        if (!isFountainExt && !isFdxExt) {
          if (
            NON_SCRIPT_TEXT_NAME_REGEX.test(file.name) &&
            sluglineCount === 0
          ) {
            ignoredFiles.push(relPath);
            continue;
          }
          if (sluglineCount === 0 && !hasFadeIn && !hasTitleHeader) {
            ignoredFiles.push(relPath);
            continue;
          }
        }

        let score = isFountainExt || isFdxExt ? 120 : 50;
        score += sluglineCount * 10;
        if (hasTitleHeader) score += 15;
        if (hasFadeIn) score += 15;
        if (/\b(?:draft|revised|final|script|screenplay)\b/i.test(lowerName)) {
          score += 10;
        }
        if (NON_SCRIPT_TEXT_NAME_REGEX.test(file.name)) {
          score -= 40;
        }

        scriptCandidates.push({
          file,
          text,
          score,
          sluglineCount,
        });
      } catch {
        ignoredFiles.push(relPath);
      }
      continue;
    }

    if (isZipArchiveFile(file)) {
      ignoredFiles.push(`${relPath} (nested .zip skipped)`);
      continue;
    }

    ignoredFiles.push(relPath);
  }

  scriptCandidates.sort((a, b) => b.score - a.score);
  const primaryCandidate = scriptCandidates[0] ?? null;
  const additionalScriptFiles = scriptCandidates.slice(1).map((c) => c.file);

  const screenplayText = primaryCandidate?.text ?? '';
  const detectedSceneCount = primaryCandidate?.sluglineCount ?? 0;

  let inferredProjectTitle = '';
  if (screenplayText) {
    inferredProjectTitle =
      extractFountainTitleHeader(screenplayText) ??
      cleanHumanTitleFromSlugOrFilename(primaryCandidate!.file.name);
  }
  if (!inferredProjectTitle) {
    inferredProjectTitle = sourceContainerHint;
  }

  const totalPdfCount = characterPdfFiles.length + scenePdfFiles.length;
  const parts: string[] = [];
  if (primaryCandidate) {
    parts.push(
      `1 screenplay (${primaryCandidate.file.name}${
        detectedSceneCount > 0 ? ` · ${detectedSceneCount} sluglines` : ''
      })`,
    );
  } else {
    parts.push('0 screenplays');
  }
  if (totalPdfCount > 0) {
    parts.push(`${totalPdfCount} PDF${totalPdfCount === 1 ? '' : 's'}`);
  }
  parts.push(
    `${plateImageFiles.length} reference image plate${plateImageFiles.length === 1 ? '' : 's'}`,
  );
  if (expandedZipCount > 0) {
    parts.push(`from ${expandedZipCount} .zip`);
  }
  if (ignoredFiles.length > 0) {
    parts.push(`${ignoredFiles.length} unrelated/junk skipped`);
  }

  return {
    primaryScreenplayFile: primaryCandidate?.file ?? null,
    screenplayText,
    detectedSceneCount,
    inferredProjectTitle,
    additionalScriptFiles,
    characterPdfFiles,
    scenePdfFiles,
    plateImageFiles,
    ignoredFiles,
    warnings,
    expandedZipCount,
    totalInspectedCount: uniqueFiles.length,
    summaryText: `Inspected cleanly (0 AI calls): ${parts.join(' · ')}.`,
  };
}
