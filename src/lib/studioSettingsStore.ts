// SPDX-License-Identifier: Apache-2.0
import {
  INGREDIENT_BLOBS_OBJECT_STORE,
  STUDIO_SETTINGS_OBJECT_STORE,
  type SaveSlotRecord,
  type SaveSlotStorageDriver,
  type StudioWorkspaceSnapshot,
  buildSlotRecordFromSnapshot,
  getDefaultSaveSlotDriver,
  listAllSaveSlots,
  normalizeSnapshotProjects,
  openStudioIndexedDb,
  saveAutoSaveSnapshot,
} from './saveSlotStore';
import type { ProjectPack } from '../types/projectPack';
import { parseJsonSafe, stripSensitiveExportKeys } from '../utils/exportSafe';

export const STUDIO_PREFERENCES_KEY = 'studio_preferences_v2_2';

export interface StoredIngredientBlobRecord {
  assetId: string; // `${projectId}::${handle}`
  projectId: string;
  handle: `@${string}`;
  lookOrRefId: string;
  kind: 'character' | 'scene' | 'prop';
  label: string;
  sourceFilename: string;
  sourcePage: number;
  mimeType: string;
  byteSize: number;
  width: number;
  height: number;
  updatedAtIso: string;
  blob: Blob;
}

export interface StudioPreferences {
  pdfRenderScale: 1.5 | 2.0;
  sequentialLowMemoryPdfMode: boolean;
  lastFullBackupIso: string | null;
}

export interface StudioStorageHealth {
  savedProjectsCount: number;
  namedSaveSlotsUsedCount: number;
  totalNamedSaveSlotsCount: number;
  cachedIngredientBlobsCount: number;
  cachedIngredientTotalBytes: number;
  hasAutoSave: boolean;
  autoSaveTimestampIso: string | null;
}

export interface IngredientBlobStoreDriver {
  listProjectBlobs(projectId: string): Promise<StoredIngredientBlobRecord[]>;
  listAllBlobs(): Promise<StoredIngredientBlobRecord[]>;
  putBlob(record: StoredIngredientBlobRecord): Promise<void>;
  deleteProjectBlobs(projectId: string): Promise<void>;
  clearAllBlobs(): Promise<void>;
}

const DEFAULT_PREFERENCES: StudioPreferences = {
  pdfRenderScale: 1.5,
  sequentialLowMemoryPdfMode: true,
  lastFullBackupIso: null,
};

/**
 * Resolves the active Gemini API key cleanly across environments:
 * 1. Explicit runtime override or local desktop environment bridge (`desktopRuntimeKey`),
 * 2. Standard Google AI Studio `process.env.GEMINI_API_KEY`,
 * 3. Empty string (`source: 'none'`) for deterministic Zero-API mode.
 * Never exports or serializes any API key into project files, Save Slots, or backups.
 */
export function resolveActiveGeminiApiKey(sources?: {
  desktopRuntimeKey?: string | null;
  envKey?: string | null;
}): {
  apiKey: string;
  source: 'desktop_runtime' | 'environment' | 'none';
} {
  const globalRecord =
    typeof globalThis !== 'undefined' ? (globalThis as unknown as Record<string, unknown>) : {};
  const bridgeObj =
    globalRecord.__FLOW_STUDIO_DESKTOP_ENV__ &&
    typeof globalRecord.__FLOW_STUDIO_DESKTOP_ENV__ === 'object'
      ? (globalRecord.__FLOW_STUDIO_DESKTOP_ENV__ as Record<string, unknown>)
      : null;
  const globalBridgeKey =
    bridgeObj && typeof bridgeObj.GEMINI_API_KEY === 'string' ? bridgeObj.GEMINI_API_KEY : '';

  const desktopKey = (sources?.desktopRuntimeKey ?? globalBridgeKey ?? '').trim();
  if (desktopKey.length > 0) {
    return { apiKey: desktopKey, source: 'desktop_runtime' };
  }

  const rawEnv =
    sources?.envKey !== undefined
      ? (sources.envKey ?? '')
      : typeof process !== 'undefined' && process.env?.GEMINI_API_KEY
        ? process.env.GEMINI_API_KEY
        : '';
  const cleanEnv = rawEnv.trim();
  if (cleanEnv.length > 0) {
    return { apiKey: cleanEnv, source: 'environment' };
  }

  return { apiKey: '', source: 'none' };
}

export function createMemoryIngredientBlobDriver(): IngredientBlobStoreDriver {
  const map = new Map<string, StoredIngredientBlobRecord>();
  return {
    async listProjectBlobs(projectId: string) {
      return Array.from(map.values()).filter((b) => b.projectId === projectId);
    },
    async listAllBlobs() {
      return Array.from(map.values());
    },
    async putBlob(record: StoredIngredientBlobRecord) {
      map.set(record.assetId, record);
    },
    async deleteProjectBlobs(projectId: string) {
      for (const [k, v] of map.entries()) {
        if (v.projectId === projectId) map.delete(k);
      }
    },
    async clearAllBlobs() {
      map.clear();
    },
  };
}

function createIndexedDbIngredientBlobDriver(): IngredientBlobStoreDriver {
  return {
    async listProjectBlobs(projectId: string) {
      const all = await this.listAllBlobs();
      return all.filter((r) => r.projectId === projectId);
    },
    async listAllBlobs() {
      const db = await openStudioIndexedDb();
      try {
        return await new Promise<StoredIngredientBlobRecord[]>((resolve, reject) => {
          const tx = db.transaction(INGREDIENT_BLOBS_OBJECT_STORE, 'readonly');
          const req = tx.objectStore(INGREDIENT_BLOBS_OBJECT_STORE).getAll();
          req.onsuccess = () => resolve((req.result as StoredIngredientBlobRecord[]) ?? []);
          req.onerror = () => reject(req.error ?? new Error('Failed listing ingredient blobs.'));
        });
      } finally {
        db.close();
      }
    },
    async putBlob(record: StoredIngredientBlobRecord) {
      const db = await openStudioIndexedDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(INGREDIENT_BLOBS_OBJECT_STORE, 'readwrite');
          tx.objectStore(INGREDIENT_BLOBS_OBJECT_STORE).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed saving ingredient blob.'));
        });
      } finally {
        db.close();
      }
    },
    async deleteProjectBlobs(projectId: string) {
      const all = await this.listProjectBlobs(projectId);
      if (all.length === 0) return;
      const db = await openStudioIndexedDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(INGREDIENT_BLOBS_OBJECT_STORE, 'readwrite');
          const store = tx.objectStore(INGREDIENT_BLOBS_OBJECT_STORE);
          for (const rec of all) {
            store.delete(rec.assetId);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed deleting project blobs.'));
        });
      } finally {
        db.close();
      }
    },
    async clearAllBlobs() {
      const db = await openStudioIndexedDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(INGREDIENT_BLOBS_OBJECT_STORE, 'readwrite');
          tx.objectStore(INGREDIENT_BLOBS_OBJECT_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed clearing ingredient blobs.'));
        });
      } finally {
        db.close();
      }
    },
  };
}

let defaultBlobDriver: IngredientBlobStoreDriver | null = null;

export function getDefaultIngredientBlobDriver(): IngredientBlobStoreDriver {
  if (!defaultBlobDriver) {
    defaultBlobDriver =
      typeof indexedDB !== 'undefined'
        ? createIndexedDbIngredientBlobDriver()
        : createMemoryIngredientBlobDriver();
  }
  return defaultBlobDriver;
}

export async function loadStudioPreferences(): Promise<StudioPreferences> {
  if (typeof indexedDB === 'undefined') {
    return { ...DEFAULT_PREFERENCES };
  }
  try {
    const db = await openStudioIndexedDb();
    try {
      const stored = await new Promise<Partial<StudioPreferences> | null>((resolve, reject) => {
        const tx = db.transaction(STUDIO_SETTINGS_OBJECT_STORE, 'readonly');
        const req = tx.objectStore(STUDIO_SETTINGS_OBJECT_STORE).get(STUDIO_PREFERENCES_KEY);
        req.onsuccess = () => resolve((req.result as Partial<StudioPreferences> | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
      return {
        pdfRenderScale: stored?.pdfRenderScale === 2.0 ? 2.0 : 1.5,
        sequentialLowMemoryPdfMode: stored?.sequentialLowMemoryPdfMode ?? true,
        lastFullBackupIso:
          typeof stored?.lastFullBackupIso === 'string' ? stored.lastFullBackupIso : null,
      };
    } finally {
      db.close();
    }
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function saveStudioPreferences(prefs: StudioPreferences): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openStudioIndexedDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STUDIO_SETTINGS_OBJECT_STORE, 'readwrite');
        tx.objectStore(STUDIO_SETTINGS_OBJECT_STORE).put(prefs, STUDIO_PREFERENCES_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore restricted IndexedDB write errors
  }
}

export async function computeStudioStorageHealth(params: {
  activeProjects: ProjectPack[];
  slotDriver?: SaveSlotStorageDriver;
  blobDriver?: IngredientBlobStoreDriver;
}): Promise<StudioStorageHealth> {
  const slotDriver = params.slotDriver ?? getDefaultSaveSlotDriver();
  const blobDriver = params.blobDriver ?? getDefaultIngredientBlobDriver();

  const [{ autoSaveRecord, namedSlots }, blobs] = await Promise.all([
    listAllSaveSlots(slotDriver),
    blobDriver.listAllBlobs(),
  ]);

  const usedSlots = namedSlots.filter((s) => Boolean(s.snapshot)).length;
  const totalBytes = blobs.reduce((acc, b) => acc + (b.byteSize || b.blob?.size || 0), 0);

  return {
    savedProjectsCount: params.activeProjects.length,
    namedSaveSlotsUsedCount: usedSlots,
    totalNamedSaveSlotsCount: namedSlots.length,
    cachedIngredientBlobsCount: blobs.length,
    cachedIngredientTotalBytes: totalBytes,
    hasAutoSave: Boolean(autoSaveRecord),
    autoSaveTimestampIso: autoSaveRecord?.savedAtIso ?? null,
  };
}

/**
 * Memory-safe Object URL registry helper so mounted preview thumbnails revoke 100% of
 * `blob:` URLs cleanly on scene change or component unmount.
 */
export class ObjectUrlPool {
  private readonly urls = new Set<string>();

  create(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.urls.add(url);
    return url;
  }

  revokeAll(): number {
    let count = 0;
    for (const url of this.urls) {
      URL.revokeObjectURL(url);
      count += 1;
    }
    this.urls.clear();
    return count;
  }

  get size(): number {
    return this.urls.size;
  }
}

export interface FullStudioBackupPayload {
  format: 'GOOGLE_FLOW_FULL_STUDIO_BACKUP_V2_2';
  exportedAtIso: string;
  preferences: StudioPreferences;
  activeWorkspace: StudioWorkspaceSnapshot;
  namedSaveSlots: SaveSlotRecord[];
}

/**
 * Exports all projects, custom scene edits, and named Save Slots into a single portable `.json`
 * studio backup file (never including any API keys or environment secrets).
 */
export async function exportFullStudioBackupJson(params: {
  currentWorkspace: StudioWorkspaceSnapshot;
  preferences?: StudioPreferences;
  slotDriver?: SaveSlotStorageDriver;
}): Promise<string> {
  const slotDriver = params.slotDriver ?? getDefaultSaveSlotDriver();
  const prefs = params.preferences ?? (await loadStudioPreferences());
  const { namedSlots } = await listAllSaveSlots(slotDriver);

  const compactSnap = (snap: StudioWorkspaceSnapshot): StudioWorkspaceSnapshot => ({
    ...snap,
    projects: snap.projects.map((p) =>
      p.isBuiltInGoldStandard ? { ...p, scenes: [] } : p,
    ),
  });

  const payload: FullStudioBackupPayload = {
    format: 'GOOGLE_FLOW_FULL_STUDIO_BACKUP_V2_2',
    exportedAtIso: new Date().toISOString(),
    preferences: {
      ...prefs,
      lastFullBackupIso: new Date().toISOString(),
    },
    activeWorkspace: compactSnap(params.currentWorkspace),
    namedSaveSlots: namedSlots.map((slot) =>
      slot.snapshot ? { ...slot, snapshot: compactSnap(slot.snapshot) } : slot,
    ),
  };

  return JSON.stringify(stripSensitiveExportKeys(payload), null, 2);
}

export async function restoreFullStudioBackupJson(
  rawJson: string,
  slotDriver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<{
  restoredWorkspace: StudioWorkspaceSnapshot;
  restoredSlotsCount: number;
}> {
  const parsed = parseJsonSafe<unknown>(rawJson);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid Studio Backup JSON file.');
  }
  const obj = parsed as Partial<FullStudioBackupPayload>;
  if (
    obj.format !== 'GOOGLE_FLOW_FULL_STUDIO_BACKUP_V2_2' ||
    !obj.activeWorkspace ||
    !Array.isArray(obj.activeWorkspace.projects)
  ) {
    throw new Error('Selected JSON is not a valid v2.2.0 Full Studio Backup.');
  }

  const normalizedWorkspace: StudioWorkspaceSnapshot = {
    ...obj.activeWorkspace,
    schemaVersion: '2.2.0',
    projects: normalizeSnapshotProjects(obj.activeWorkspace.projects),
    savedAtIso: new Date().toISOString(),
  };

  await saveAutoSaveSnapshot(normalizedWorkspace, slotDriver);

  let restoredSlotsCount = 0;
  for (const slot of obj.namedSaveSlots ?? []) {
    if (slot && typeof slot.slotId === 'string') {
      if (slot.snapshot) {
        const rehydratedSnap: StudioWorkspaceSnapshot = {
          ...slot.snapshot,
          schemaVersion: '2.2.0',
          projects: normalizeSnapshotProjects(slot.snapshot.projects),
        };
        const record = buildSlotRecordFromSnapshot({
          slotId: slot.slotId,
          slotLabel: slot.slotLabel || 'Slot',
          saveName: slot.saveName || 'Restored Save',
          snapshot: rehydratedSnap,
        });
        await slotDriver.putSlot(record);
        restoredSlotsCount += 1;
      } else {
        await slotDriver.putSlot(slot);
      }
    }
  }

  if (obj.preferences) {
    await saveStudioPreferences({
      pdfRenderScale: obj.preferences.pdfRenderScale === 2.0 ? 2.0 : 1.5,
      sequentialLowMemoryPdfMode: obj.preferences.sequentialLowMemoryPdfMode ?? true,
      lastFullBackupIso: obj.preferences.lastFullBackupIso ?? new Date().toISOString(),
    });
  }

  return {
    restoredWorkspace: normalizedWorkspace,
    restoredSlotsCount,
  };
}
