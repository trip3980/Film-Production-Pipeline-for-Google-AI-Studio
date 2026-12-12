// SPDX-License-Identifier: Apache-2.0
/**
 * Direct Outbound 4K Master PNG Drag-and-Drop Service (`Carbon -> Google Flow`).
 *
 * Pre-hydrates ONLY the active/hovered shot's linked files via `studioDiskService.resolveMedia()`
 * (`MAX_CONCURRENT_FETCHES = 4`, `6`-slot `blob:` URL LRU cache with automatic `URL.revokeObjectURL`).
 *
 * On synchronous `onDragStart`:
 * - Attaches the FULL-RESOLUTION `3840x2160` Master `.png` (NEVER the `320x180` proxy thumbnail!)
 *   via `DataTransfer` (`DownloadURL` + `File` payload + optional Tauri native host drag via
 *   `window.__CRAFT_WEB_HOST__`).
 * - Copies the shot's compiled Google Flow prompt to the clipboard so the user can drag linked
 *   ingredients straight from any shot icon into Google Flow without opening Finder or Explorer.
 */

import { getDefaultStudioMediaSourceAdapter, type ResolvedStudioMediaEntry } from './studioDiskService';
import type { ManualSlotPlateLink } from '../types/projectPack';
import { copyTextSafe } from '../utils/exportSafe';

interface CraftWebHostDragBridge {
  startNativeFileDrag?: (params: {
    relPath: string;
    filename: string;
    mimeType: string;
  }) => void;
}

interface HydratedOutboundAsset {
  relPath: string;
  filename: string;
  objectUrl: string;
  mimeType: string;
  byteSize: number;
  fileObject: File | null;
}

const MAX_HYDRATED_FILES = 6;
const hydratedOutboundCache = new Map<string, HydratedOutboundAsset>();

function normalizeRelPath(relPath: string): string {
  return relPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

function recordHydratedEntry(relPath: string, entry: HydratedOutboundAsset): void {
  const key = normalizeRelPath(relPath);
  if (hydratedOutboundCache.has(key)) {
    hydratedOutboundCache.delete(key);
  }
  hydratedOutboundCache.set(key, entry);
  while (hydratedOutboundCache.size > MAX_HYDRATED_FILES) {
    const oldest = hydratedOutboundCache.keys().next().value;
    if (typeof oldest !== 'string') break;
    hydratedOutboundCache.delete(oldest);
  }
}

/**
 * Returns the synchronously available full-resolution 4K asset if already pre-hydrated
 * into the `6`-slot LRU cache (`studioDiskService.resolveMedia()`).
 */
export function getPrehydratedOutboundPlate(relPath?: string | null): HydratedOutboundAsset | null {
  if (!relPath) return null;
  const key = normalizeRelPath(relPath);
  return hydratedOutboundCache.get(key) ?? null;
}

/**
 * Pre-hydrates only the active/hovered shot's linked Master `.png` files via
 * `studioDiskService.resolveMedia()` (`MAX_CONCURRENT_FETCHES = 4`, `6`-URL LRU).
 */
export async function prehydrateShotPlatesForOutboundDrag(
  rootHandle: FileSystemDirectoryHandle | null,
  relPaths: readonly (string | undefined | null)[],
): Promise<ResolvedStudioMediaEntry[]> {
  const adapter = getDefaultStudioMediaSourceAdapter();
  const uniquePaths = Array.from(
    new Set(
      relPaths
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .map(normalizeRelPath),
    ),
  ).slice(0, MAX_HYDRATED_FILES);

  if (uniquePaths.length === 0) return [];

  const results = await Promise.all(
    uniquePaths.map(async (relPath) => {
      const resolved = await adapter.resolveMedia(rootHandle, relPath);
      if (!resolved) return null;

      let fileObject: File | null = null;
      if (typeof fetch === 'function' && typeof File !== 'undefined' && resolved.objectUrl.startsWith('blob:')) {
        try {
          const resp = await fetch(resolved.objectUrl);
          const blob = await resp.blob();
          const leafName = relPath.split('/').pop() || 'Master_Plate.png';
          fileObject = new File([blob], leafName, { type: resolved.mimeType || 'image/png' });
        } catch {
          fileObject = null;
        }
      }

      const leafName = relPath.split('/').pop() || 'Master_Plate.png';
      recordHydratedEntry(relPath, {
        relPath,
        filename: leafName,
        objectUrl: resolved.objectUrl,
        mimeType: resolved.mimeType || 'image/png',
        byteSize: resolved.byteSize,
        fileObject,
      });
      return resolved;
    }),
  );

  return results.filter((r): r is ResolvedStudioMediaEntry => r !== null);
}

export interface AttachOutbound4kDragParams {
  canonicalRelPath?: string;
  canonicalFilename: string;
  mimeType?: string;
  internalManualLink?: ManualSlotPlateLink;
  internalPlateId?: string;
  compiledFlowPromptToCopy?: string;
}

/**
 * Synchronous `onDragStart` helper:
 * 1. Attaches internal Carbon link metadata (`application/x-flow-manual-link` / `application/x-flow-plate-id`).
 * 2. Attaches the FULL-RES `3840x2160` Master `.png` (NEVER a `320x180` proxy `data:image/webp` thumbnail!)
 *    via `DataTransfer` (`DownloadURL` + `text/uri-list` + `items.add(File)` + Tauri `window.__CRAFT_WEB_HOST__`).
 * 3. Copies the shot's compiled Google Flow prompt to the clipboard for instant paste after dropping into Flow.
 */
export function attachOutbound4kPlateToDragEvent(
  event: { dataTransfer: DataTransfer | null },
  params: AttachOutbound4kDragParams,
): {
  attachedFullResUrl: string | null;
  attachedFilePayload: boolean;
  usedNativeHostDrag: boolean;
  copiedPrompt: boolean;
} {
  const dt = event.dataTransfer;
  const mime = params.mimeType || 'image/png';
  const safeFilename = params.canonicalFilename.split(/[/\\]/).pop() || 'Master_Plate.png';

  if (dt) {
    dt.effectAllowed = 'copy';
    if (params.internalManualLink) {
      dt.setData('application/x-flow-manual-link', JSON.stringify(params.internalManualLink));
    }
    if (params.internalPlateId) {
      dt.setData('application/x-flow-plate-id', params.internalPlateId);
    }
    if (params.canonicalRelPath) {
      dt.setData('application/x-carbon-canonical-relpath', params.canonicalRelPath);
    }
  }

  let attachedFullResUrl: string | null = null;
  let attachedFilePayload = false;
  let usedNativeHostDrag = false;

  const hydrated = getPrehydratedOutboundPlate(params.canonicalRelPath);
  if (hydrated && !hydrated.objectUrl.startsWith('data:image/webp')) {
    attachedFullResUrl = hydrated.objectUrl;
    if (dt) {
      dt.setData('text/uri-list', hydrated.objectUrl);
      dt.setData('DownloadURL', `${mime}:${safeFilename}:${hydrated.objectUrl}`);
      if (hydrated.fileObject && dt.items && typeof dt.items.add === 'function') {
        try {
          dt.items.add(hydrated.fileObject);
          attachedFilePayload = true;
        } catch {
          // Some browsers restrict DataTransferItemList.add(File) during synthetic drag events
        }
      }
    }
  }

  // Optional Tauri native OS drag bridge via `window.__CRAFT_WEB_HOST__`
  if (typeof window !== 'undefined' && params.canonicalRelPath) {
    const host = (window as unknown as { __CRAFT_WEB_HOST__?: CraftWebHostDragBridge })
      .__CRAFT_WEB_HOST__;
    if (host && typeof host.startNativeFileDrag === 'function') {
      try {
        host.startNativeFileDrag({
          relPath: params.canonicalRelPath,
          filename: safeFilename,
          mimeType: mime,
        });
        usedNativeHostDrag = true;
      } catch {
        // Non-fatal fallback to HTML5 DataTransfer
      }
    }
  }

  let copiedPrompt = false;
  if (params.compiledFlowPromptToCopy && params.compiledFlowPromptToCopy.trim().length > 0) {
    copiedPrompt = true;
    void copyTextSafe(params.compiledFlowPromptToCopy);
  }

  return {
    attachedFullResUrl,
    attachedFilePayload,
    usedNativeHostDrag,
    copiedPrompt,
  };
}

export function clearPrehydratedOutboundCache(): void {
  hydratedOutboundCache.clear();
}
