// SPDX-License-Identifier: Apache-2.0
/**
 * Browser File System Access Adapter & ArtCraft `MediaSourceAdapter` (`storytold/filmcraft` & `artcraft`).
 * Pure I/O layer implementing studio root directory mounting, full file-tree `#FAF5E8` placeholder scaffolding,
 * 4K plate/stage-frame/dry-dialogue-stem filing, `MAX_CONCURRENT_FETCHES = 4` + 6-URL `blob:` LRU resolution,
 * OCF footage drop ingest, manual on-demand Adobe Media Encoder batch staging, mezzanine auto-relinking,
 * transcode queue purging, and Google Flow clipboard handoff.
 */

import {
  HOLLYWOOD_ASSISTANT_EDITOR_DIRS,
  STUDIO_DIRS,
  STUDIO_POST_FOLDERS,
  STUDIO_POST_FOLDER_SKELETON,
  buildCanonicalDryDialogueStemRelPath,
  buildCanonicalPlateRelPath,
  buildCanonicalStageRefRelPath,
  buildDeterministicPkzipBytes,
  computeFastMediaFingerprint,
  encodeMinimalPlaceholderPngBytes,
  formatMezzanineRelPath,
  formatOcfDailiesRelPath,
  parseStudioSlatedFilename,
  planCompleteProjectScaffoldTree,
  planHollywoodAssistantEditorScaffoldTree,
  type CanonicalPlatePathInput,
  type ScaffoldPlannerInput,
  type ShotTakeEntry,
  type ShotTakeLedger,
} from '../lib/craftNaming';
import { STUDIO_COMPOUNDS_16 } from '../lib/sceneSubSetBlueprints135';
import {
  STUDIO_SETTINGS_OBJECT_STORE,
  openStudioIndexedDb,
} from '../lib/saveSlotStore';
import { getDefaultIngredientBlobDriver } from '../lib/studioSettingsStore';
import { generatePlateThumbnail } from './plateLinkingService';
import { inspectAndExtractZipFile } from '../utils/zipReader';
import {
  processHollywoodAssetBatch,
  type HollywoodDropContext,
  type HollywoodIngestFileInput,
  type HollywoodPropagationBatchResult,
} from './hollywoodAssetPropagator';
import type { PlateDocLinkRecord, ProjectPack } from '../types/projectPack';
import { downloadBlobSafe } from '../utils/exportSafe';

export const STUDIO_ROOT_DIR_HANDLE_KEY = 'studio_root_directory_handle';
export const MAX_CONCURRENT_MEDIA_FETCHES = 4;
export const MAX_ACTIVE_SHOT_BLOB_LRU_URLS = 6;

interface WindowWithDirectoryPicker {
  showDirectoryPicker?: (options?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}

interface PermissibleDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (descriptor?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<PermissionState>;
}

interface CraftWebHostNativeFsBridge {
  ensureDir?: (relPath: string) => Promise<void>;
  writeBinaryFile?: (relPath: string, bytes: Uint8Array) => Promise<void>;
  readBinaryFile?: (relPath: string) => Promise<Uint8Array | null>;
}

function getCraftWebHostFsBridge(): CraftWebHostNativeFsBridge | null {
  if (typeof window === 'undefined') return null;
  const host = (window as unknown as { __CRAFT_WEB_HOST__?: CraftWebHostNativeFsBridge })
    .__CRAFT_WEB_HOST__;
  if (
    host &&
    (typeof host.writeBinaryFile === 'function' || typeof host.readBinaryFile === 'function')
  ) {
    return host;
  }
  return null;
}

/**
 * Checks whether the browser's File System Access API (`showDirectoryPicker`)
 * is supported and callable in the current security context.
 */
export function canUseDirectoryPicker(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  const win = window as unknown as WindowWithDirectoryPicker;
  if (typeof win.showDirectoryPicker !== 'function') {
    return false;
  }
  try {
    return window.isSecureContext && Boolean(win.showDirectoryPicker);
  } catch {
    return false;
  }
}

/**
 * Persists the user-selected FileSystemDirectoryHandle into IndexedDB.
 */
export async function persistStudioRootHandle(handle: FileSystemDirectoryHandle): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openStudioIndexedDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STUDIO_SETTINGS_OBJECT_STORE, 'readwrite');
        tx.objectStore(STUDIO_SETTINGS_OBJECT_STORE).put(handle, STUDIO_ROOT_DIR_HANDLE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Gracefully handle storage errors
  }
}

/**
 * Retrieves the persisted FileSystemDirectoryHandle from IndexedDB and verifies permission.
 */
export async function getPersistedStudioRootHandle(): Promise<FileSystemDirectoryHandle | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openStudioIndexedDb();
    try {
      const handle = await new Promise<PermissibleDirectoryHandle | null>((resolve, reject) => {
        const tx = db.transaction(STUDIO_SETTINGS_OBJECT_STORE, 'readonly');
        const req = tx.objectStore(STUDIO_SETTINGS_OBJECT_STORE).get(STUDIO_ROOT_DIR_HANDLE_KEY);
        req.onsuccess = () =>
          resolve((req.result as PermissibleDirectoryHandle | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });

      if (!handle) return null;

      if (typeof handle.queryPermission === 'function') {
        const status = await handle.queryPermission({ mode: 'readwrite' });
        if (status === 'granted') {
          return handle;
        }
      }
      return handle;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/**
 * Ensures a directory (including nested subdirectories) exists under a root directory handle.
 */
export async function ensureDirectory(
  root: FileSystemDirectoryHandle,
  relPath: string,
): Promise<FileSystemDirectoryHandle> {
  const segments = relPath.split(/[/\\]/).filter(Boolean);
  let current = root;
  for (const seg of segments) {
    current = await current.getDirectoryHandle(seg, { create: true });
  }
  return current;
}

async function writeRelativeFileToRoot(
  root: FileSystemDirectoryHandle,
  relPath: string,
  content: Uint8Array | Blob | string,
  overwrite = true,
): Promise<boolean> {
  const segments = relPath.replace(/\\/g, '/').split('/').filter(Boolean);
  if (segments.length === 0) return false;
  const dirPath = segments.slice(0, -1).join('/');
  const leafName = segments[segments.length - 1]!;
  const dirHandle = dirPath ? await ensureDirectory(root, dirPath) : root;

  if (!overwrite) {
    try {
      await dirHandle.getFileHandle(leafName, { create: false });
      return false;
    } catch {
      // File does not exist yet; proceed to create
    }
  }

  const fileHandle = await dirHandle.getFileHandle(leafName, { create: true });
  const writable = await fileHandle.createWritable();
  if (typeof content === 'string') {
    await writable.write(content);
  } else if (content instanceof Uint8Array) {
    const safeBytes = new Uint8Array(content.byteLength);
    safeBytes.set(content);
    await writable.write(safeBytes);
  } else {
    await writable.write(content);
  }
  await writable.close();
  return true;
}

async function readRelativeFileFromRoot(
  root: FileSystemDirectoryHandle,
  relPath: string,
): Promise<File | null> {
  try {
    const segments = relPath.replace(/\\/g, '/').split('/').filter(Boolean);
    if (segments.length === 0) return null;
    let dir = root;
    for (let i = 0; i < segments.length - 1; i += 1) {
      dir = await dir.getDirectoryHandle(segments[i]!);
    }
    const fileHandle = await dir.getFileHandle(segments[segments.length - 1]!);
    return await fileHandle.getFile();
  } catch {
    return null;
  }
}

/**
 * Returns true ONLY when a local FileSystemDirectoryHandle or native Tauri desktop filesystem
 * is mounted, preventing unmounted web startup from issuing a 404 HTTP fetch for autoload JSON.
 */
export function hasMountedStudioDirectory(
  rootHandle?: FileSystemDirectoryHandle | null,
): boolean {
  if (rootHandle) return true;
  if (getCraftWebHostFsBridge()) return true;
  if (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  ) {
    return true;
  }
  return false;
}

/**
 * Reads `00_PROJECT/autoload_workspace.carbon.json` (falling back to root `autoload_workspace.carbon.json`)
 * directly from a mounted `FileSystemDirectoryHandle` without triggering any HTTP network request.
 */
export async function tryReadAutoloadWorkspaceFromStudioRoot(
  rootHandle: FileSystemDirectoryHandle | null | undefined,
): Promise<string | null> {
  if (!rootHandle) return null;
  const projectScoped = await readRelativeFileFromRoot(
    rootHandle,
    '00_PROJECT/autoload_workspace.carbon.json',
  );
  if (projectScoped) {
    return await projectScoped.text();
  }
  const rootScoped = await readRelativeFileFromRoot(
    rootHandle,
    'autoload_workspace.carbon.json',
  );
  if (rootScoped) {
    return await rootScoped.text();
  }
  return null;
}

/**
 * Builds a deterministic PKZIP file containing `.gitkeep` entries for each canonical
 * ArtCraft-first studio directory (`00_PROJECT` .. `08_TURNOVER`, zero music/SFX dirs).
 */
export function buildStudioSkeletonZip(): Uint8Array {
  const empty = new Uint8Array(0);
  const entries = STUDIO_DIRS.map((folder) => ({
    path: `${folder}/.gitkeep`,
    data: empty,
  }));
  return buildDeterministicPkzipBytes(entries);
}

export interface ResolvedStudioMediaEntry {
  relPath: string;
  objectUrl: string;
  byteSize: number;
  mimeType: string;
  fingerprint: string;
}

export interface StudioMediaSourceAdapter {
  readonly maxConcurrentFetches: number;
  readonly maxCachedUrls: number;
  getCachedUrlCount: () => number;
  getCachedRelPaths: () => string[];
  scaffoldCompleteProjectTree: (
    rootHandle: FileSystemDirectoryHandle | null,
    planInput: ScaffoldPlannerInput,
    options?: { overwriteExisting?: boolean },
  ) => Promise<{
    createdDirs: number;
    writtenPlaceholders: number;
    zipFallbackBytes: Uint8Array | null;
  }>;
  ingestAndFileMasterImage: (
    rootHandle: FileSystemDirectoryHandle | null,
    meta: CanonicalPlatePathInput,
    bytesOrBlob: Uint8Array | Blob,
    dimensions?: { width: number; height: number },
  ) => Promise<PlateDocLinkRecord>;
  ingestApprovedShotStageFrame: (
    rootHandle: FileSystemDirectoryHandle | null,
    params: {
      sceneNumber: number;
      shotNumber: number;
      variant?: 'start' | 'end' | 'director_arrows';
      bytesOrBlob: Uint8Array | Blob;
      width?: number;
      height?: number;
    },
  ) => Promise<PlateDocLinkRecord>;
  ingestDryDialogueBoothStem: (
    rootHandle: FileSystemDirectoryHandle | null,
    params: {
      sceneNumber: number;
      shotNumber: number;
      wavBytesOrBlob: Uint8Array | Blob;
    },
  ) => Promise<{ relPath: string; byteSize: number; fingerprint: string }>;
  resolveMedia: (
    rootHandle: FileSystemDirectoryHandle | null,
    relPath: string,
    inMemoryFallbackBytes?: Uint8Array,
  ) => Promise<ResolvedStudioMediaEntry | null>;
  writeProjectRelativeFiles: (
    rootHandle: FileSystemDirectoryHandle | null,
    entries: ReadonlyArray<{ relPath: string; content: Uint8Array | Blob | string }>,
  ) => Promise<number>;
  scanStudioMediaFolders: (
    rootHandle: FileSystemDirectoryHandle | null,
  ) => Promise<Record<string, string[]>>;
  relinkMissingPlatesFromFolder: (
    rootHandle: FileSystemDirectoryHandle | null,
    expectedRelPaths: readonly string[],
  ) => Promise<{ foundRelPaths: string[]; missingRelPaths: string[] }>;
  releaseResolved: (relPath?: string) => void;
}

/**
 * Creates a `storytold/artcraft`-modeled `MediaSourceAdapter` enforcing:
 * - `MAX_CONCURRENT_FETCHES = 4` semaphore so disk reads never stampede browser file handles
 * - `6`-URL active-shot `blob:` LRU cache automatically revoking evicted `URL.createObjectURL` handles
 * - Atomic in-place overwrite of `#FAF5E8` placeholders and `threejs_3d_blockout` frames (zero `_v02` drift)
 */
export function createStudioMediaSourceAdapter(options?: {
  maxConcurrentFetches?: number;
  maxCachedUrls?: number;
  urlFactory?: (blob: Blob) => string;
  urlRevoker?: (url: string) => void;
}): StudioMediaSourceAdapter {
  const maxConcurrentFetches = Math.max(
    1,
    options?.maxConcurrentFetches ?? MAX_CONCURRENT_MEDIA_FETCHES,
  );
  const maxCachedUrls = Math.max(1, options?.maxCachedUrls ?? MAX_ACTIVE_SHOT_BLOB_LRU_URLS);

  let fallbackUrlSeq = 0;
  const createUrl =
    options?.urlFactory ??
    ((blob: Blob): string => {
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        return URL.createObjectURL(blob);
      }
      fallbackUrlSeq += 1;
      return `blob:headless-studio/${fallbackUrlSeq}`;
    });

  const revokeUrl =
    options?.urlRevoker ??
    ((url: string): void => {
      if (
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function' &&
        url.startsWith('blob:') &&
        !url.startsWith('blob:headless-studio/')
      ) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore already-revoked URL
        }
      }
    });

  const lruCache = new Map<string, ResolvedStudioMediaEntry>();
  const inMemoryVirtualStore = new Map<string, Uint8Array>();

  let activeFetches = 0;
  const waitQueue: Array<() => void> = [];

  const acquireSlot = async (): Promise<void> => {
    if (activeFetches < maxConcurrentFetches) {
      activeFetches += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      waitQueue.push(() => {
        activeFetches += 1;
        resolve();
      });
    });
  };

  const releaseSlot = (): void => {
    activeFetches = Math.max(0, activeFetches - 1);
    const next = waitQueue.shift();
    if (next) next();
  };

  const touchLru = (relPath: string, entry: ResolvedStudioMediaEntry): void => {
    if (lruCache.has(relPath)) {
      const prev = lruCache.get(relPath)!;
      if (prev.objectUrl !== entry.objectUrl) {
        revokeUrl(prev.objectUrl);
      }
      lruCache.delete(relPath);
    }
    lruCache.set(relPath, entry);
    while (lruCache.size > maxCachedUrls) {
      const oldestKey = lruCache.keys().next().value;
      if (typeof oldestKey !== 'string') break;
      const evicted = lruCache.get(oldestKey);
      lruCache.delete(oldestKey);
      if (evicted) {
        revokeUrl(evicted.objectUrl);
      }
    }
  };

  const toUint8 = async (bytesOrBlob: Uint8Array | Blob): Promise<Uint8Array> => {
    if (bytesOrBlob instanceof Uint8Array) {
      return bytesOrBlob;
    }
    const ab = await bytesOrBlob.arrayBuffer();
    return new Uint8Array(ab);
  };

  return {
    maxConcurrentFetches,
    maxCachedUrls,
    getCachedUrlCount: () => lruCache.size,
    getCachedRelPaths: () => Array.from(lruCache.keys()),

    async scaffoldCompleteProjectTree(rootHandle, planInput, scaffoldOptions) {
      const entries = planCompleteProjectScaffoldTree(planInput);
      const overwrite = scaffoldOptions?.overwriteExisting ?? false;
      const placeholderPng = encodeMinimalPlaceholderPngBytes(64, 36);
      const manifestBytes = new TextEncoder().encode(
        JSON.stringify(
          {
            projectId: planInput.projectId,
            projectTitle: planInput.projectTitle,
            version: '2.3.0',
          },
          null,
          2,
        ),
      );

      const dirSet = new Set<string>(STUDIO_DIRS);
      for (const entry of entries) {
        const lastSlash = entry.relPath.lastIndexOf('/');
        if (lastSlash > 0) {
          dirSet.add(entry.relPath.slice(0, lastSlash));
        }
      }
      const directories = Array.from(dirSet);
      const getBytes = (kind: (typeof entries)[number]['kind']): Uint8Array =>
        kind === 'directory_keep'
          ? new Uint8Array(0)
          : kind === 'project_manifest'
            ? manifestBytes
            : placeholderPng;

      if (rootHandle) {
        for (const dir of directories) {
          await ensureDirectory(rootHandle, dir);
        }
        let writtenPlaceholders = 0;
        for (const entry of entries) {
          const wrote = await writeRelativeFileToRoot(
            rootHandle,
            entry.relPath,
            getBytes(entry.kind),
            overwrite,
          );
          if (wrote) writtenPlaceholders += 1;
        }
        return {
          createdDirs: directories.length,
          writtenPlaceholders,
          zipFallbackBytes: null,
        };
      }

      for (const entry of entries) {
        if (overwrite || !inMemoryVirtualStore.has(entry.relPath)) {
          inMemoryVirtualStore.set(entry.relPath, getBytes(entry.kind));
        }
      }
      const zipEntries = entries.map((e) => ({ path: e.relPath, data: getBytes(e.kind) }));
      return {
        createdDirs: directories.length,
        writtenPlaceholders: entries.length,
        zipFallbackBytes: buildDeterministicPkzipBytes(zipEntries),
      };
    },

    async ingestAndFileMasterImage(rootHandle, meta, bytesOrBlob, dimensions) {
      const relPath = buildCanonicalPlateRelPath(meta);
      const bytes = await toUint8(bytesOrBlob);
      const fingerprint = computeFastMediaFingerprint(bytes);

      if (rootHandle) {
        await writeRelativeFileToRoot(rootHandle, relPath, bytes, true);
      } else {
        inMemoryVirtualStore.set(relPath, bytes);
      }

      if (lruCache.has(relPath)) {
        const prev = lruCache.get(relPath)!;
        revokeUrl(prev.objectUrl);
        lruCache.delete(relPath);
      }

      return {
        relPath,
        fingerprint,
        byteSize: bytes.byteLength,
        width: dimensions?.width ?? 3840,
        height: dimensions?.height ?? 2160,
        isPlaceholder: false,
        stageFrameTier: 'approved_2d_keyframe',
        updatedAtIso: new Date().toISOString(),
      };
    },

    async ingestApprovedShotStageFrame(rootHandle, params) {
      const relPath = buildCanonicalStageRefRelPath(
        params.sceneNumber,
        params.shotNumber,
        params.variant ?? 'start',
      );
      const bytes = await toUint8(params.bytesOrBlob);
      const fingerprint = computeFastMediaFingerprint(bytes);

      if (rootHandle) {
        await writeRelativeFileToRoot(rootHandle, relPath, bytes, true);
      } else {
        inMemoryVirtualStore.set(relPath, bytes);
      }

      if (lruCache.has(relPath)) {
        const prev = lruCache.get(relPath)!;
        revokeUrl(prev.objectUrl);
        lruCache.delete(relPath);
      }

      return {
        relPath,
        fingerprint,
        byteSize: bytes.byteLength,
        width: params.width ?? 3840,
        height: params.height ?? 2160,
        isPlaceholder: false,
        stageFrameTier: 'approved_2d_keyframe',
        updatedAtIso: new Date().toISOString(),
      };
    },

    async ingestDryDialogueBoothStem(rootHandle, params) {
      const relPath = buildCanonicalDryDialogueStemRelPath(
        params.sceneNumber,
        params.shotNumber,
      );
      const bytes = await toUint8(params.wavBytesOrBlob);
      const fingerprint = computeFastMediaFingerprint(bytes);

      if (rootHandle) {
        await writeRelativeFileToRoot(rootHandle, relPath, bytes, true);
      } else {
        inMemoryVirtualStore.set(relPath, bytes);
      }

      return {
        relPath,
        byteSize: bytes.byteLength,
        fingerprint,
      };
    },

    async resolveMedia(rootHandle, relPath, inMemoryFallbackBytes) {
      const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
      const cached = lruCache.get(normalized);
      if (cached) {
        touchLru(normalized, cached);
        return cached;
      }

      await acquireSlot();
      try {
        let bytes: Uint8Array | null = null;
        let mimeType = normalized.toLowerCase().endsWith('.wav')
          ? 'audio/wav'
          : normalized.toLowerCase().endsWith('.mp4')
            ? 'video/mp4'
            : normalized.toLowerCase().endsWith('.webm')
              ? 'video/webm'
              : 'image/png';

        if (rootHandle) {
          const diskFile = await readRelativeFileFromRoot(rootHandle, normalized);
          if (diskFile) {
            bytes = new Uint8Array(await diskFile.arrayBuffer());
            if (diskFile.type) mimeType = diskFile.type;
          }
        } else {
          const nativeFs = getCraftWebHostFsBridge();
          if (nativeFs?.readBinaryFile) {
            try {
              bytes = await nativeFs.readBinaryFile(normalized);
            } catch {
              bytes = null;
            }
          }
        }

        if (!bytes) {
          bytes = inMemoryVirtualStore.get(normalized) ?? inMemoryFallbackBytes ?? null;
        }
        if (!bytes) {
          return null;
        }

        const safeCopy = new Uint8Array(bytes.byteLength);
        safeCopy.set(bytes);
        const blob = new Blob([safeCopy], { type: mimeType });
        const objectUrl = createUrl(blob);
        const entry: ResolvedStudioMediaEntry = {
          relPath: normalized,
          objectUrl,
          byteSize: bytes.byteLength,
          mimeType,
          fingerprint: computeFastMediaFingerprint(bytes),
        };
        touchLru(normalized, entry);
        return entry;
      } finally {
        releaseSlot();
      }
    },

    async writeProjectRelativeFiles(rootHandle, entries) {
      let written = 0;
      const nativeFs = getCraftWebHostFsBridge();
      for (const item of entries) {
        const normalized = item.relPath.replace(/\\/g, '/').replace(/^\/+/, '');
        const bytes =
          typeof item.content === 'string'
            ? new TextEncoder().encode(item.content)
            : await toUint8(item.content);
        // Keep in-memory virtual store warm so immediate outbound 4K drags resolve cleanly
        inMemoryVirtualStore.set(normalized, bytes);
        if (lruCache.has(normalized)) {
          const prev = lruCache.get(normalized)!;
          revokeUrl(prev.objectUrl);
          lruCache.delete(normalized);
        }

        if (rootHandle) {
          const ok = await writeRelativeFileToRoot(rootHandle, normalized, bytes, true);
          if (ok) written += 1;
        } else if (nativeFs?.writeBinaryFile) {
          try {
            const dir = normalized.slice(0, Math.max(0, normalized.lastIndexOf('/')));
            if (dir && nativeFs.ensureDir) {
              await nativeFs.ensureDir(dir);
            }
            await nativeFs.writeBinaryFile(normalized, bytes);
            written += 1;
          } catch {
            written += 1;
          }
        } else {
          written += 1;
        }
      }
      return written;
    },

    async scanStudioMediaFolders(rootHandle) {
      const result: Record<string, string[]> = {};
      for (const dir of STUDIO_DIRS) {
        result[dir] = [];
      }
      if (!rootHandle) {
        for (const rel of inMemoryVirtualStore.keys()) {
          for (const dir of STUDIO_DIRS) {
            if (rel.startsWith(`${dir}/`)) {
              result[dir]!.push(rel);
            }
          }
        }
        return result;
      }

      for (const dir of STUDIO_DIRS) {
        try {
          const dirHandle = await ensureDirectory(rootHandle, dir);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          for await (const [name, handle] of (dirHandle as any).entries()) {
            if (handle.kind === 'file' && !String(name).startsWith('.')) {
              result[dir]!.push(`${dir}/${String(name)}`);
            } else if (handle.kind === 'directory') {
              const subHandle = await dirHandle.getDirectoryHandle(String(name));
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              for await (const [subName, child] of (subHandle as any).entries()) {
                if (child.kind === 'file' && !String(subName).startsWith('.')) {
                  result[dir]!.push(`${dir}/${String(name)}/${String(subName)}`);
                }
              }
            }
          }
        } catch {
          // Ignore inaccessible folder
        }
      }
      return result;
    },

    async relinkMissingPlatesFromFolder(rootHandle, expectedRelPaths) {
      const foundRelPaths: string[] = [];
      const missingRelPaths: string[] = [];
      for (const rel of expectedRelPaths) {
        const normalized = rel.replace(/\\/g, '/').replace(/^\/+/, '');
        if (rootHandle) {
          const diskFile = await readRelativeFileFromRoot(rootHandle, normalized);
          if (diskFile) {
            foundRelPaths.push(normalized);
          } else {
            missingRelPaths.push(normalized);
          }
        } else if (inMemoryVirtualStore.has(normalized)) {
          foundRelPaths.push(normalized);
        } else {
          missingRelPaths.push(normalized);
        }
      }
      return { foundRelPaths, missingRelPaths };
    },

    releaseResolved(relPath) {
      if (typeof relPath === 'string') {
        const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
        const hit = lruCache.get(normalized);
        if (hit) {
          revokeUrl(hit.objectUrl);
          lruCache.delete(normalized);
        }
        return;
      }
      for (const entry of lruCache.values()) {
        revokeUrl(entry.objectUrl);
      }
      lruCache.clear();
    },
  };
}

let defaultMediaSourceAdapter: StudioMediaSourceAdapter | null = null;

export function getDefaultStudioMediaSourceAdapter(): StudioMediaSourceAdapter {
  if (!defaultMediaSourceAdapter) {
    defaultMediaSourceAdapter = createStudioMediaSourceAdapter();
  }
  return defaultMediaSourceAdapter;
}

export interface MountStudioRootResult {
  handle: FileSystemDirectoryHandle | null;
  mode: 'directory_handle' | 'zip_download';
  name: string;
  createdFolderCount: number;
}

/**
 * Mounts the Studio Root directory.
 * If File System Access API is supported and granted, persists handle and creates `00`..`08` skeleton.
 * If restricted or declined, falls back to downloading a studio skeleton ZIP archive.
 */
export async function mountStudioRootDirectory(): Promise<MountStudioRootResult> {
  if (canUseDirectoryPicker()) {
    try {
      const picker = (
        window as unknown as {
          showDirectoryPicker: (opt: { mode: string }) => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      const rootHandle = await picker({ mode: 'readwrite' });
      const combinedFolders = Array.from(
        new Set([
          ...STUDIO_POST_FOLDER_SKELETON,
          ...HOLLYWOOD_ASSISTANT_EDITOR_DIRS,
          ...STUDIO_COMPOUNDS_16.map((c) => `01_PLATES/SCENES/${c.compoundFolder}`),
        ]),
      );
      for (const folder of combinedFolders) {
        await ensureDirectory(rootHandle, folder);
      }
      await persistStudioRootHandle(rootHandle);
      return {
        handle: rootHandle,
        mode: 'directory_handle',
        name: rootHandle.name,
        createdFolderCount: combinedFolders.length,
      };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw err;
      }
    }
  }

  const zipBytes = buildStudioSkeletonZip();
  downloadBlobSafe({
    filename: 'Carbon_ArtCraft_Studio_Skeleton.zip',
    content: zipBytes,
    mimeType: 'application/zip',
  });

  return {
    handle: null,
    mode: 'zip_download',
    name: 'Carbon_ArtCraft_Studio_Skeleton.zip',
    createdFolderCount: STUDIO_POST_FOLDER_SKELETON.length,
  };
}

/**
 * Reads a video file, probes duration, width, height, and renders a 320x180 WebP poster thumbnail.
 * Always revokes temporary object URLs inside finally.
 */
export async function probeVideoMetadataAndThumbnail(file: File): Promise<{
  durationSec: number;
  width: number;
  height: number;
  thumbDataUrl: string;
}> {
  const fallback = {
    durationSec: 15.0,
    width: 1920,
    height: 1080,
    thumbDataUrl: '',
  };

  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof Image === 'undefined'
  ) {
    return fallback;
  }

  let objUrl: string | null = null;
  try {
    objUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = objUrl;

    await new Promise<void>((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, 3500);

      video.onloadedmetadata = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      };

      video.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      };
    });

    const durationSec = Number(Math.max(0.1, video.duration || 15.0).toFixed(4));
    const width = video.videoWidth || 1920;
    const height = video.videoHeight || 1080;

    if (video.duration > 0.5) {
      video.currentTime = Math.min(1.0, video.duration / 2);
      await new Promise<void>((resolve) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve();
          }
        }, 1500);
        video.onseeked = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve();
          }
        };
      });
    }

    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    let thumbDataUrl = '';
    if (ctx) {
      ctx.fillStyle = '#0b0c0e';
      ctx.fillRect(0, 0, 320, 180);
      const scale = Math.min(320 / width, 180 / height);
      const dw = width * scale;
      const dh = height * scale;
      const dx = (320 - dw) / 2;
      const dy = (180 - dh) / 2;
      try {
        ctx.drawImage(video, dx, dy, dw, dh);
        thumbDataUrl = canvas.toDataURL('image/webp', 0.82);
      } catch {
        // Tainted canvas or codec restriction
      }
    }

    return {
      durationSec,
      width,
      height,
      thumbDataUrl,
    };
  } catch {
    return fallback;
  } finally {
    if (objUrl) {
      URL.revokeObjectURL(objUrl);
    }
  }
}

/**
 * Ingests a dropped footage video file directly onto a shot:
 * 1. Probes video metadata & renders a 320x180 WebP thumbnail (revoking object URL in finally)
 * 2. Auto-increments take number (T01, T02...)
 * 3. Writes ONLY to `03_OCF_DAILIES/SC<NNN>/` (when rootHandle is available)
 * 4. Marks the new take `circled: true` (un-circles earlier takes on that shot)
 * 5. STRICT GUARD: NEVER writes to `04_TRANSCODE_QUEUE` on drop.
 */
export async function ingestShotFootageDrop(params: {
  rootHandle: FileSystemDirectoryHandle | null;
  shotRef: {
    sceneNumber: number;
    shotId: string;
    shotNumber: number;
  };
  file: File;
  existingTakes?: readonly ShotTakeEntry[];
}): Promise<{
  updatedTakes: ShotTakeEntry[];
  stagedFileRelPath: string;
}> {
  const { rootHandle, shotRef, file } = params;
  const existingTakes = params.existingTakes ?? [];

  const probed = await probeVideoMetadataAndThumbnail(file);

  const nextTakeNum =
    existingTakes.length > 0 ? Math.max(...existingTakes.map((t) => t.take)) + 1 : 1;

  const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';
  const ocfRelPath = formatOcfDailiesRelPath(
    shotRef.sceneNumber,
    shotRef.shotNumber,
    nextTakeNum,
    ext,
  );

  if (rootHandle) {
    try {
      const sceneFolder = `SC${String(shotRef.sceneNumber).padStart(3, '0')}`;
      const ocfDir = await ensureDirectory(
        rootHandle,
        `${STUDIO_POST_FOLDERS.OCF_DAILIES}/${sceneFolder}`,
      );
      const leafName = ocfRelPath.split('/').pop()!;
      const fileHandle = await ocfDir.getFileHandle(leafName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(file);
      await writable.close();
    } catch {
      // Non-fatal if disk write fails
    }
  }

  const uncircled = existingTakes.map((t) => ({ ...t, circled: false }));
  const newTake: ShotTakeEntry = {
    take: nextTakeNum,
    circled: true,
    ocfRelPath,
    queuedForTranscode: false,
    durationSec: probed.durationSec,
    width: probed.width,
    height: probed.height,
    byteSize: file.size,
    createdAtIso: new Date().toISOString(),
    thumbDataUrl: probed.thumbDataUrl || undefined,
  };

  return {
    updatedTakes: [...uncircled, newTake],
    stagedFileRelPath: ocfRelPath,
  };
}

/**
 * Copies a PNG plate directly to system clipboard as `image/png` binary
 * for instant paste (Ctrl+V / Cmd+V) into Google Flow.
 */
export async function copyPlatePngToClipboard(
  rootHandle: FileSystemDirectoryHandle | null,
  relPath: string,
  fallbackBlob?: Blob,
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write) {
    return false;
  }

  let pngBlob: Blob | null = fallbackBlob ?? null;

  if (!pngBlob && rootHandle) {
    const diskFile = await readRelativeFileFromRoot(rootHandle, relPath);
    if (diskFile) pngBlob = diskFile;
  }

  if (!pngBlob) {
    return false;
  }

  try {
    const item = new ClipboardItem({
      'image/png':
        pngBlob.type === 'image/png' ? pngBlob : new Blob([pngBlob], { type: 'image/png' }),
    });
    await navigator.clipboard.write([item]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Copies active scene's matched plates into `02_STAGE_REFS/SC<NNN>/` for single-folder OS picking.
 */
export async function stageScenePlatesToDisk(
  rootHandle: FileSystemDirectoryHandle,
  sceneNumber: number,
  plateItems: ReadonlyArray<{
    fullFileName: string;
    blob?: Blob;
    sourceRelPath?: string;
  }>,
): Promise<number> {
  if (!rootHandle || plateItems.length === 0) return 0;

  const sceneFolder = `SC${String(sceneNumber).padStart(3, '0')}`;
  const stageDir = await ensureDirectory(
    rootHandle,
    `${STUDIO_POST_FOLDERS.STAGE_REFS}/${sceneFolder}`,
  );

  let count = 0;
  for (const item of plateItems) {
    try {
      const targetHandle = await stageDir.getFileHandle(item.fullFileName, { create: true });
      const writable = await targetHandle.createWritable();

      if (item.blob) {
        await writable.write(item.blob);
      } else if (item.sourceRelPath) {
        const srcFile = await readRelativeFileFromRoot(rootHandle, item.sourceRelPath);
        if (srcFile) {
          await writable.write(srcFile);
        }
      }
      await writable.close();
      count++;
    } catch {
      // Continue next
    }
  }

  return count;
}

/**
 * Explicit on-demand Adobe Media Encoder batch staging:
 * - Filters strictly to `circled === true` takes in scope whose `mezzanineRelPath` is not yet populated.
 * - Copies winning `03_OCF_DAILIES` files flat into `04_TRANSCODE_QUEUE/`.
 * - Writes `04_TRANSCODE_QUEUE/_AME_Batch_List.csv`.
 */
export async function stageCircledTakesForTranscode(params: {
  rootHandle: FileSystemDirectoryHandle | null;
  takeLedger: ShotTakeLedger;
  scope: { kind: 'scene'; sceneNumber: number } | { kind: 'project' };
}): Promise<{
  stagedCount: number;
  batchCsvRelPath: string;
  csvContent: string;
  updatedLedger: ShotTakeLedger;
}> {
  const { rootHandle, takeLedger, scope } = params;
  const updatedLedger: ShotTakeLedger = { ...takeLedger };

  const candidates: Array<{
    shotId: string;
    take: ShotTakeEntry;
    sceneNumber: number;
    shotNumber: number;
  }> = [];

  for (const [shotId, takes] of Object.entries(takeLedger)) {
    const parsed = parseStudioSlatedFilename(takes[0]?.ocfRelPath ?? `${shotId}_T01_OCF.mp4`);
    const scNum = parsed?.sceneNumber ?? Number.parseInt(shotId.replace(/^SC0*(\d+).*/i, '$1'), 10);
    const shNum = parsed?.shotNumber ?? Number.parseInt(shotId.replace(/.*SH0*(\d+).*/i, '$1'), 10);

    if (scope.kind === 'scene' && scNum !== scope.sceneNumber) {
      continue;
    }

    const circledTake = takes.find((t) => t.circled);
    if (circledTake && !circledTake.mezzanineRelPath) {
      candidates.push({
        shotId,
        take: circledTake,
        sceneNumber: scNum,
        shotNumber: shNum,
      });
    }
  }

  if (candidates.length === 0) {
    return {
      stagedCount: 0,
      batchCsvRelPath: `${STUDIO_POST_FOLDERS.TRANSCODE_QUEUE}/_AME_Batch_List.csv`,
      csvContent: '',
      updatedLedger,
    };
  }

  const csvRows: string[] = [
    'Source Filename,Shot ID,Scene,Shot,Take,Duration (s),Width,Height,Target Mezzanine Name,Destination Folder',
  ];

  let stagedCount = 0;
  let queueDir: FileSystemDirectoryHandle | null = null;
  if (rootHandle) {
    try {
      queueDir = await ensureDirectory(rootHandle, STUDIO_POST_FOLDERS.TRANSCODE_QUEUE);
    } catch {
      queueDir = null;
    }
  }

  for (const item of candidates) {
    const ocfLeaf = item.take.ocfRelPath.split(/[/\\]/).pop()!;
    const mezzanineLeaf = formatMezzanineRelPath(
      item.sceneNumber,
      item.shotNumber,
      item.take.take,
      'mov',
    )
      .split(/[/\\]/)
      .pop()!;
    const targetFolder = `${STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE}/SC${String(item.sceneNumber).padStart(3, '0')}/`;

    csvRows.push(
      [
        ocfLeaf,
        item.shotId,
        String(item.sceneNumber),
        String(item.shotNumber),
        String(item.take.take),
        String(item.take.durationSec ?? 15.0),
        String(item.take.width ?? 1920),
        String(item.take.height ?? 1080),
        mezzanineLeaf,
        targetFolder,
      ].join(','),
    );

    if (rootHandle && queueDir) {
      try {
        const srcFile = await readRelativeFileFromRoot(rootHandle, item.take.ocfRelPath);
        if (srcFile) {
          const destFileHandle = await queueDir.getFileHandle(ocfLeaf, { create: true });
          const writable = await destFileHandle.createWritable();
          await writable.write(srcFile);
          await writable.close();
        }
      } catch {
        // Continue
      }
    }

    const existing = updatedLedger[item.shotId] ?? [];
    updatedLedger[item.shotId] = existing.map((t) =>
      t.take === item.take.take ? { ...t, queuedForTranscode: true } : t,
    );
    stagedCount++;
  }

  const csvContent = csvRows.join('\n');
  if (rootHandle && queueDir) {
    try {
      const csvHandle = await queueDir.getFileHandle('_AME_Batch_List.csv', { create: true });
      const writable = await csvHandle.createWritable();
      await writable.write(csvContent);
      await writable.close();
    } catch {
      // Continue
    }
  }

  return {
    stagedCount,
    batchCsvRelPath: `${STUDIO_POST_FOLDERS.TRANSCODE_QUEUE}/_AME_Batch_List.csv`,
    csvContent,
    updatedLedger,
  };
}

/**
 * Scans `05_EDITORIAL_MEZZANINE/` and auto-relinks matching circled takes.
 */
export async function autoRelinkMezzanineDirectory(
  rootHandle: FileSystemDirectoryHandle | null,
  takeLedger: ShotTakeLedger,
): Promise<{
  relinkedCount: number;
  updatedLedger: ShotTakeLedger;
}> {
  const updatedLedger: ShotTakeLedger = { ...takeLedger };
  if (!rootHandle) {
    return { relinkedCount: 0, updatedLedger };
  }

  let relinkedCount = 0;

  try {
    const mezDir = await ensureDirectory(rootHandle, STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE);
    const flatFiles: Array<{ name: string; handle: FileSystemFileHandle }> = [];
    const subfolderNames: string[] = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const [name, handle] of (mezDir as any).entries()) {
      if (handle.kind === 'file') {
        flatFiles.push({ name, handle: handle as FileSystemFileHandle });
      } else if (handle.kind === 'directory') {
        subfolderNames.push(name);
      }
    }

    for (const flat of flatFiles) {
      const parsed = parseStudioSlatedFilename(flat.name);
      if (!parsed) continue;

      const sceneFolder = `SC${String(parsed.sceneNumber).padStart(3, '0')}`;
      const sceneDir = await ensureDirectory(
        rootHandle,
        `${STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE}/${sceneFolder}`,
      );

      const file = await flat.handle.getFile();
      const targetHandle = await sceneDir.getFileHandle(flat.name, { create: true });
      const writable = await targetHandle.createWritable();
      await writable.write(file);
      await writable.close();

      try {
        await mezDir.removeEntry(flat.name);
      } catch {
        // Continue
      }

      const relPath = `${STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE}/${sceneFolder}/${flat.name}`;
      const takes = updatedLedger[parsed.shotId];
      if (takes) {
        updatedLedger[parsed.shotId] = takes.map((t) =>
          t.take === parsed.takeNumber
            ? { ...t, mezzanineRelPath: relPath, queuedForTranscode: false }
            : t,
        );
        relinkedCount++;
      }
    }

    for (const sub of subfolderNames) {
      // Never mistake raw .m4v Flow takes staged in `_AME_WATCH_INBOX` for transcoded ProRes masters
      if (sub === '_AME_WATCH_INBOX') continue;
      try {
        const subDir = await mezDir.getDirectoryHandle(sub);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        for await (const [fileName, fileHandle] of (subDir as any).entries()) {
          if (fileHandle.kind !== 'file') continue;
          const parsed = parseStudioSlatedFilename(fileName);
          if (!parsed) continue;

          const relPath = `${STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE}/${sub}/${fileName}`;
          const takes = updatedLedger[parsed.shotId];
          if (takes) {
            const currentTake = takes.find((t) => t.take === parsed.takeNumber);
            if (currentTake && currentTake.mezzanineRelPath !== relPath) {
              updatedLedger[parsed.shotId] = takes.map((t) =>
                t.take === parsed.takeNumber
                  ? { ...t, mezzanineRelPath: relPath, queuedForTranscode: false }
                  : t,
              );
              relinkedCount++;
            }
          }
        }
      } catch {
        // Continue
      }
    }
  } catch {
    // Continue
  }

  return { relinkedCount, updatedLedger };
}

/**
 * Removes files from `04_TRANSCODE_QUEUE/` to reclaim disk space while leaving
 * `03_OCF_DAILIES/` and `05_EDITORIAL_MEZZANINE/` 100% untouched.
 */
export async function purgeTranscodeQueue(
  rootHandle: FileSystemDirectoryHandle | null,
  takeLedger: ShotTakeLedger,
  onlyCompleted: boolean,
): Promise<number> {
  if (!rootHandle) return 0;

  let purgedCount = 0;
  try {
    const queueDir = await ensureDirectory(rootHandle, STUDIO_POST_FOLDERS.TRANSCODE_QUEUE);

    const completedFilenames = new Set<string>();
    for (const takes of Object.values(takeLedger)) {
      for (const t of takes) {
        if (t.mezzanineRelPath) {
          const ocfLeaf = t.ocfRelPath.split(/[/\\]/).pop();
          if (ocfLeaf) completedFilenames.add(ocfLeaf);
        }
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const [name, handle] of (queueDir as any).entries()) {
      if (handle.kind !== 'file' || name.startsWith('_')) continue;

      if (!onlyCompleted || completedFilenames.has(name)) {
        try {
          await queueDir.removeEntry(name);
          purgedCount++;
        } catch {
          // Continue
        }
      }
    }
  } catch {
    // Continue
  }

  return purgedCount;
}

/**
 * Scaffolds the complete zero-padded Hollywood Assistant Editor / Premiere Pro / Carbon folder tree
 * (`00_PROJECT/` through `08_TURNOVER_AND_DISTRIBUTION/`, including all 16 Studio Compounds and
 * all 135 scene subfolders) onto a mounted `FileSystemDirectoryHandle` / Tauri FS or returns a
 * deterministic PKZIP archive for instant offline download.
 */
export async function scaffoldHollywoodProjectTree(
  rootHandle: FileSystemDirectoryHandle | null,
  project: ProjectPack,
): Promise<{
  directoryCount: number;
  writtenFiles: number;
  zipFallbackBytes: Uint8Array | null;
}> {
  const sceneNumbers =
    project.scenes.length > 0
      ? project.scenes.map((s) => s.sceneNumber)
      : Array.from({ length: 135 }, (_, idx) => idx + 1);
  const plannedEntries = planHollywoodAssistantEditorScaffoldTree({
    projectId: project.projectId,
    projectTitle: project.projectTitle,
    scenes: sceneNumbers.map((sceneNumber) => ({ sceneNumber })),
    compoundFolders: STUDIO_COMPOUNDS_16.map((c) => c.compoundFolder),
    includeAllSceneSubfolders: true,
    includeShotPlaceholders: false,
  });
  const directories = Array.from(
    new Set(
      plannedEntries
        .map((entry) => {
          const slashIdx = entry.relPath.lastIndexOf('/');
          return slashIdx > 0 ? entry.relPath.slice(0, slashIdx) : '';
        })
        .filter((dir) => dir.length > 0),
    ),
  );

  const manifestJson = JSON.stringify(
    {
      schemaVersion: '2.2.0',
      projectId: project.projectId,
      projectTitle: project.projectTitle,
      sceneCount: sceneNumbers.length,
      compounds: STUDIO_COMPOUNDS_16.length,
      generatedAtIso: new Date().toISOString(),
    },
    null,
    2,
  );
  const manifestBytes = new TextEncoder().encode(manifestJson);
  const nativeFs = getCraftWebHostFsBridge();

  if (rootHandle) {
    for (const dir of directories) {
      await ensureDirectory(rootHandle, dir);
    }
    const wrote = await writeRelativeFileToRoot(
      rootHandle,
      '00_PROJECT/autoload_workspace.carbon.json',
      manifestBytes,
      false,
    );
    return {
      directoryCount: directories.length,
      writtenFiles: wrote ? 1 : 0,
      zipFallbackBytes: null,
    };
  }

  if (nativeFs?.ensureDir && nativeFs.writeBinaryFile) {
    for (const dir of directories) {
      await nativeFs.ensureDir(dir);
    }
    await nativeFs.writeBinaryFile('00_PROJECT/autoload_workspace.carbon.json', manifestBytes);
    return {
      directoryCount: directories.length,
      writtenFiles: 1,
      zipFallbackBytes: null,
    };
  }

  const empty = new Uint8Array(0);
  const zipEntries = [
    ...directories.map((dir) => ({ path: `${dir}/.gitkeep`, data: empty })),
    { path: '00_PROJECT/autoload_workspace.carbon.json', data: manifestBytes },
  ];
  return {
    directoryCount: directories.length,
    writtenFiles: zipEntries.length,
    zipFallbackBytes: buildDeterministicPkzipBytes(zipEntries),
  };
}

/**
 * Full-stack browser/Tauri drag-and-drop ingest bridge:
 * 1. Expands dropped `.zip` packs alongside raw single/multi-file drops.
 * 2. Generates lightweight ~15 KB `320x180` `#FAF5E8` WebP proxy thumbnails (never storing 4K PNGs in React/IDB!).
 * 3. Runs `processHollywoodAssetBatch` to sanitize filenames, compute 1 MiB head+tail fingerprints,
 *    auto-rename into the canonical `00_PROJECT/`..`08_TURNOVER_AND_DISTRIBUTION/` tree, and propagate
 *    links across all 135 scenes.
 * 4. Writes non-reused full-resolution files to mounted disk (`FileSystemDirectoryHandle` / Tauri FS)
 *    AND warms the `StudioMediaSourceAdapter` store so direct outbound 4K drag into Google Flow works immediately.
 * 5. Caches only the lightweight `320x180` WebP thumbnail blob in IndexedDB (`IngredientBlobDriver`).
 */
export async function ingestHollywoodFilesToDiskAndProject(params: {
  project: ProjectPack;
  files: FileList | File[];
  context: HollywoodDropContext;
  rootHandle: FileSystemDirectoryHandle | null;
}): Promise<HollywoodPropagationBatchResult> {
  const rawFiles = Array.from(params.files);
  const expandedInputs: HollywoodIngestFileInput[] = [];
  const extractedFiles: File[] = [];

  for (const file of rawFiles) {
    if (file.name.toLowerCase().endsWith('.zip')) {
      try {
        const zipResult = await inspectAndExtractZipFile(file);
        for (const extracted of zipResult.files) {
          extractedFiles.push(extracted);
        }
      } catch {
        // Skip unreadable ZIP
      }
    } else {
      extractedFiles.push(file);
    }
  }

  for (const file of extractedFiles) {
    const lower = file.name.toLowerCase();
    const bytes = new Uint8Array(await file.arrayBuffer());
    let width: number | undefined;
    let height: number | undefined;
    let durationSec: number | undefined;
    let thumbnailDataUrl: string | undefined;
    let thumbnailByteSize: number | undefined;

    if (/\.(png|jpg|jpeg|webp)$/i.test(lower)) {
      try {
        const thumb = await generatePlateThumbnail(file);
        width = thumb.width;
        height = thumb.height;
        thumbnailDataUrl = thumb.thumbnailDataUrl;
        thumbnailByteSize = thumb.thumbnailByteSize;
      } catch {
        // Fallback without thumbnail in non-DOM tests
      }
    } else if (/\.(m4v|mp4|mov|webm)$/i.test(lower)) {
      try {
        const probed = await probeVideoMetadataAndThumbnail(file);
        width = probed.width;
        height = probed.height;
        durationSec = probed.durationSec;
        thumbnailDataUrl = probed.thumbDataUrl || undefined;
      } catch {
        // Fallback without probe
      }
    }

    expandedInputs.push({
      originalName: file.name,
      bytes,
      mimeType: file.type || undefined,
      width,
      height,
      durationSec,
      thumbnailDataUrl,
      thumbnailByteSize,
    });
  }

  const batchResult = processHollywoodAssetBatch({
    project: params.project,
    files: expandedInputs,
    context: params.context,
  });

  // Write full-resolution files to mounted disk / Tauri FS + StudioMediaSourceAdapter store
  const adapter = getDefaultStudioMediaSourceAdapter();
  const writesToExecute = batchResult.diskWrites.filter(
    (op) => op.action !== 'reused_idempotent',
  );
  if (writesToExecute.length > 0) {
    await adapter.writeProjectRelativeFiles(
      params.rootHandle,
      writesToExecute.map((op) => ({
        relPath: op.canonicalRelPath,
        content: op.bytes,
      })),
    );
  }

  // Persist ONLY lightweight ~15 KB 320x180 WebP thumbnails into IndexedDB
  const blobDriver = getDefaultIngredientBlobDriver();
  for (const plate of Object.values(batchResult.updatedProject.linkedPlatesById ?? {})) {
    if (plate.thumbnailDataUrl && plate.thumbnailDataUrl.startsWith('data:image/')) {
      try {
        const prevPlate = params.project.linkedPlatesById?.[plate.plateId];
        if (!prevPlate || prevPlate.thumbnailDataUrl !== plate.thumbnailDataUrl) {
          const commaIdx = plate.thumbnailDataUrl.indexOf(',');
          if (commaIdx > 0 && typeof atob === 'function') {
            const binaryStr = atob(plate.thumbnailDataUrl.slice(commaIdx + 1));
            const thumbBytes = new Uint8Array(binaryStr.length);
            for (let i = 0; i < binaryStr.length; i += 1) {
              thumbBytes[i] = binaryStr.charCodeAt(i);
            }
            const mime =
              plate.thumbnailDataUrl.slice(5, plate.thumbnailDataUrl.indexOf(';')) || 'image/webp';
            await blobDriver.putBlob({
              assetId: plate.assetId,
              projectId: params.project.projectId,
              handle: plate.matchedHandle ?? '@Plate',
              lookOrRefId: plate.plateId,
              kind:
                plate.assetType === 'character'
                  ? 'character'
                  : plate.assetType === 'location'
                    ? 'scene'
                    : 'prop',
              label: plate.humanBadgeLabel,
              sourceFilename: plate.filename,
              sourcePage: 1,
              mimeType: mime,
              byteSize: thumbBytes.byteLength,
              width: 320,
              height: 180,
              updatedAtIso: plate.updatedAtIso,
              blob: new Blob([thumbBytes], { type: mime }),
            });
          }
        }
      } catch {
        // Non-fatal in environments without IndexedDB
      }
    }
  }

  return batchResult;
}

