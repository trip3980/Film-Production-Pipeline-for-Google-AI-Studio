// SPDX-License-Identifier: Apache-2.0
import type { FlowGenerationMode } from './googleFlowCompiler';
import {
  DEFAULT_GOLD_STANDARD_PROJECT_ID,
  buildDefaultGoldStandardProjectPack,
} from './projectOnboarder';
import { compileProjectFlowSummary } from './googleFlowCompiler';
import type { ProjectPack } from '../types/projectPack';
import {
  migrateShotIdRecordKeys,
  normalizeCanonicalShotId,
  parseJsonSafe,
  stripSensitiveExportKeys,
} from '../utils/exportSafe';
import { toWholeCutSeconds } from '../utils/rationalTime';

export const SAVE_SLOT_DB_NAME = 'google_flow_film_studio_v2_2';
export const SAVE_SLOT_DB_VERSION = 2;
export const SAVE_SLOTS_OBJECT_STORE = 'save_slots';
export const WORKSPACE_AUTOSAVE_OBJECT_STORE = 'workspace_autosave';
export const INGREDIENT_BLOBS_OBJECT_STORE = 'ingredient_blobs';
export const STUDIO_SETTINGS_OBJECT_STORE = 'studio_settings';

export const AUTOSAVE_RECORD_KEY = 'active_workspace_autosave';

export interface StudioWorkspaceSnapshot {
  schemaVersion: '2.2.0';
  activeProjectId: string;
  selectedSceneNumber: number;
  flowMode: FlowGenerationMode;
  projects: ProjectPack[];
  savedAtIso: string;
}

export interface SaveSlotRecord {
  slotId: string;
  slotLabel: string;
  saveName: string;
  isAutoSave: boolean;
  projectTitle: string;
  activeProjectId: string;
  activeSceneNumber: number;
  activeSceneSlugline: string;
  totalScenes: number;
  totalCustomEditedScenes: number;
  totalCustomCuts: number;
  totalCompletedShots: number;
  savedAtIso: string | null;
  snapshot: StudioWorkspaceSnapshot | null;
}

export interface SaveSlotStorageDriver {
  listSlots(): Promise<SaveSlotRecord[]>;
  getSlot(slotId: string): Promise<SaveSlotRecord | null>;
  putSlot(record: SaveSlotRecord): Promise<void>;
  deleteSlot(slotId: string): Promise<void>;
  getAutoSave(): Promise<StudioWorkspaceSnapshot | null>;
  putAutoSave(snapshot: StudioWorkspaceSnapshot): Promise<void>;
}

const DEFAULT_NAMED_SLOT_IDS: ReadonlyArray<{ slotId: string; slotLabel: string }> = [
  { slotId: 'slot-1', slotLabel: 'Slot 1' },
  { slotId: 'slot-2', slotLabel: 'Slot 2' },
  { slotId: 'slot-3', slotLabel: 'Slot 3' },
];

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function deepCloneJson<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

export function buildEmptyNamedSlot(slotId: string, slotLabel: string): SaveSlotRecord {
  return {
    slotId,
    slotLabel,
    saveName: `${slotLabel} — Empty`,
    isAutoSave: false,
    projectTitle: 'Empty Save Slot',
    activeProjectId: DEFAULT_GOLD_STANDARD_PROJECT_ID,
    activeSceneNumber: 1,
    activeSceneSlugline: 'No saved session yet',
    totalScenes: 0,
    totalCustomEditedScenes: 0,
    totalCustomCuts: 0,
    totalCompletedShots: 0,
    savedAtIso: null,
    snapshot: null,
  };
}

/**
 * Shared IndexedDB opener upgrading all 4 studio object stores atomically:
 * - `save_slots`: Video-game named save slots (`Slot 1`, `Slot 2`, `Slot 3`, + custom slots)
 * - `workspace_autosave`: Continuous `Auto-Save` workspace snapshot
 * - `ingredient_blobs`: Persistent binary `Blob` reference plates (zero base64 bloat in React state)
 * - `studio_settings`: Persistent local studio preferences
 */
export function openStudioIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this runtime.'));
      return;
    }
    const req = indexedDB.open(SAVE_SLOT_DB_NAME, SAVE_SLOT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SAVE_SLOTS_OBJECT_STORE)) {
        db.createObjectStore(SAVE_SLOTS_OBJECT_STORE, { keyPath: 'slotId' });
      }
      if (!db.objectStoreNames.contains(WORKSPACE_AUTOSAVE_OBJECT_STORE)) {
        db.createObjectStore(WORKSPACE_AUTOSAVE_OBJECT_STORE);
      }
      if (!db.objectStoreNames.contains(INGREDIENT_BLOBS_OBJECT_STORE)) {
        db.createObjectStore(INGREDIENT_BLOBS_OBJECT_STORE, { keyPath: 'assetId' });
      }
      if (!db.objectStoreNames.contains(STUDIO_SETTINGS_OBJECT_STORE)) {
        db.createObjectStore(STUDIO_SETTINGS_OBJECT_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open Studio IndexedDB.'));
  });
}

/**
 * Pure in-memory `SaveSlotStorageDriver` for fast deterministic unit testing in Node/Vitest
 * and automatic fallback in restricted sandbox contexts. Never touches `localStorage`.
 */
export function createMemorySaveSlotDriver(): SaveSlotStorageDriver {
  const slotsMap = new Map<string, SaveSlotRecord>();
  let autoSaveSnap: StudioWorkspaceSnapshot | null = null;

  for (const def of DEFAULT_NAMED_SLOT_IDS) {
    slotsMap.set(def.slotId, buildEmptyNamedSlot(def.slotId, def.slotLabel));
  }

  return {
    async listSlots() {
      return Array.from(slotsMap.values()).map((r) => deepCloneJson(r));
    },
    async getSlot(slotId: string) {
      const found = slotsMap.get(slotId);
      return found ? deepCloneJson(found) : null;
    },
    async putSlot(record: SaveSlotRecord) {
      slotsMap.set(record.slotId, deepCloneJson(record));
    },
    async deleteSlot(slotId: string) {
      const preset = DEFAULT_NAMED_SLOT_IDS.find((d) => d.slotId === slotId);
      if (preset) {
        slotsMap.set(slotId, buildEmptyNamedSlot(preset.slotId, preset.slotLabel));
      } else {
        slotsMap.delete(slotId);
      }
    },
    async getAutoSave() {
      return autoSaveSnap ? deepCloneJson(autoSaveSnap) : null;
    },
    async putAutoSave(snapshot: StudioWorkspaceSnapshot) {
      autoSaveSnap = deepCloneJson(snapshot);
    },
  };
}

function createIndexedDbSaveSlotDriver(): SaveSlotStorageDriver {
  const ensureSeeded = async (db: IDBDatabase): Promise<void> => {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SAVE_SLOTS_OBJECT_STORE, 'readwrite');
      const store = tx.objectStore(SAVE_SLOTS_OBJECT_STORE);
      const countReq = store.count();
      countReq.onsuccess = () => {
        if (countReq.result === 0) {
          for (const def of DEFAULT_NAMED_SLOT_IDS) {
            store.put(buildEmptyNamedSlot(def.slotId, def.slotLabel));
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed seeding save slots.'));
    });
  };

  return {
    async listSlots() {
      const db = await openStudioIndexedDb();
      try {
        await ensureSeeded(db);
        return await new Promise<SaveSlotRecord[]>((resolve, reject) => {
          const tx = db.transaction(SAVE_SLOTS_OBJECT_STORE, 'readonly');
          const req = tx.objectStore(SAVE_SLOTS_OBJECT_STORE).getAll();
          req.onsuccess = () => resolve((req.result as SaveSlotRecord[]) ?? []);
          req.onerror = () => reject(req.error ?? new Error('Failed reading save slots.'));
        });
      } finally {
        db.close();
      }
    },
    async getSlot(slotId: string) {
      const db = await openStudioIndexedDb();
      try {
        await ensureSeeded(db);
        return await new Promise<SaveSlotRecord | null>((resolve, reject) => {
          const tx = db.transaction(SAVE_SLOTS_OBJECT_STORE, 'readonly');
          const req = tx.objectStore(SAVE_SLOTS_OBJECT_STORE).get(slotId);
          req.onsuccess = () => resolve((req.result as SaveSlotRecord | undefined) ?? null);
          req.onerror = () => reject(req.error ?? new Error('Failed loading save slot.'));
        });
      } finally {
        db.close();
      }
    },
    async putSlot(record: SaveSlotRecord) {
      const db = await openStudioIndexedDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(SAVE_SLOTS_OBJECT_STORE, 'readwrite');
          tx.objectStore(SAVE_SLOTS_OBJECT_STORE).put(deepCloneJson(record));
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed writing save slot.'));
        });
      } finally {
        db.close();
      }
    },
    async deleteSlot(slotId: string) {
      const db = await openStudioIndexedDb();
      try {
        const preset = DEFAULT_NAMED_SLOT_IDS.find((d) => d.slotId === slotId);
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(SAVE_SLOTS_OBJECT_STORE, 'readwrite');
          const store = tx.objectStore(SAVE_SLOTS_OBJECT_STORE);
          if (preset) {
            store.put(buildEmptyNamedSlot(preset.slotId, preset.slotLabel));
          } else {
            store.delete(slotId);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed deleting save slot.'));
        });
      } finally {
        db.close();
      }
    },
    async getAutoSave() {
      const db = await openStudioIndexedDb();
      try {
        return await new Promise<StudioWorkspaceSnapshot | null>((resolve, reject) => {
          const tx = db.transaction(WORKSPACE_AUTOSAVE_OBJECT_STORE, 'readonly');
          const req = tx.objectStore(WORKSPACE_AUTOSAVE_OBJECT_STORE).get(AUTOSAVE_RECORD_KEY);
          req.onsuccess = () =>
            resolve((req.result as StudioWorkspaceSnapshot | undefined) ?? null);
          req.onerror = () => reject(req.error ?? new Error('Failed reading autosave.'));
        });
      } finally {
        db.close();
      }
    },
    async putAutoSave(snapshot: StudioWorkspaceSnapshot) {
      const db = await openStudioIndexedDb();
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(WORKSPACE_AUTOSAVE_OBJECT_STORE, 'readwrite');
          tx.objectStore(WORKSPACE_AUTOSAVE_OBJECT_STORE).put(
            deepCloneJson(snapshot),
            AUTOSAVE_RECORD_KEY,
          );
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Failed writing autosave.'));
        });
      } finally {
        db.close();
      }
    },
  };
}

let defaultDriverInstance: SaveSlotStorageDriver | null = null;

export function getDefaultSaveSlotDriver(): SaveSlotStorageDriver {
  if (!defaultDriverInstance) {
    defaultDriverInstance =
      typeof indexedDB !== 'undefined'
        ? createIndexedDbSaveSlotDriver()
        : createMemorySaveSlotDriver();
  }
  return defaultDriverInstance;
}

export interface WorkspaceLoadReport {
  migratedLegacyShotKeysCount: number;
  repairedProjectSections: string[];
  preservedUnknownProjectsCount: number;
  warnings: string[];
}

function migrateSceneOverridesShotIds(
  overrides: ProjectPack['sceneShotOverrides'] | undefined,
  counter: { count: number },
): ProjectPack['sceneShotOverrides'] {
  if (!overrides || typeof overrides !== 'object') {
    return {};
  }
  const next: ProjectPack['sceneShotOverrides'] = {};
  for (const [sceneKey, cuts] of Object.entries(overrides)) {
    const sceneNum = Number(sceneKey);
    if (!Number.isInteger(sceneNum) || !Array.isArray(cuts)) continue;
    next[sceneNum] = cuts.map((cut) => {
      if (!cut || typeof cut !== 'object') return cut;
      const normId = normalizeCanonicalShotId(cut.cutId ?? '');
      if (normId && normId !== cut.cutId) {
        counter.count += 1;
      }
      const normalizedDurationSec = toWholeCutSeconds(
        typeof cut.editorialDurationSec === 'number' ? cut.editorialDurationSec : 5,
        2,
        13,
      );
      if (normalizedDurationSec !== cut.editorialDurationSec) {
        counter.count += 1;
      }
      return {
        ...cut,
        cutId: normId || cut.cutId,
        editorialDurationSec: normalizedDurationSec,
      };
    });
  }
  return next;
}

function countAndMigrateShotMap<V>(
  record: Record<string, V> | undefined,
  counter: { count: number },
): Record<string, V> {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return {};
  }
  for (const k of Object.keys(record)) {
    if (normalizeCanonicalShotId(k) !== k) {
      counter.count += 1;
    }
  }
  return migrateShotIdRecordKeys(record);
}

/**
 * Lenient section-by-section wire decoder modeled on `craft-settings` / `craft-timeline`:
 * - Rehydrates the built-in Gold-Standard *The Me Inside of Me* 135-scene bible on load,
 * - Automatically migrates legacy `SC001_SHOT01` keys to canonical `SC001_SH01` across
 *   `completedShotIds`, `sceneShotOverrides`, `shotPromptBubblesByShotId`, `shotBubbleDirtyByShotId`,
 *   `shotDialogueByShotId`, and `shotDialogueDirtyByShotId`,
 * - Isolates malformed optional sections (`customBubblePresets`, `bubbleConfigs`, `customTriggerProps`)
 *   to safe defaults while recording non-blocking diagnostics in `WorkspaceLoadReport`.
 */
export function normalizeSnapshotProjectsWithReport(projects: ProjectPack[]): {
  projects: ProjectPack[];
  report: WorkspaceLoadReport;
} {
  const result: ProjectPack[] = [];
  let sawGoldStandard = false;
  const migrationCounter = { count: 0 };
  const repairedProjectSections: string[] = [];
  const warnings: string[] = [];

  for (const rawProj of Array.isArray(projects) ? projects : []) {
    if (!rawProj || typeof rawProj !== 'object' || Array.isArray(rawProj)) {
      warnings.push('Skipped non-object project entry in saved snapshot.');
      continue;
    }
    const isGold =
      rawProj.isBuiltInGoldStandard || rawProj.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
    if (isGold) {
      sawGoldStandard = true;
      const safeOverrides = migrateSceneOverridesShotIds(
        deepCloneJson(rawProj.sceneShotOverrides ?? {}),
        migrationCounter,
      );
      const safeCompleted = countAndMigrateShotMap(
        deepCloneJson(rawProj.completedShotIds ?? {}),
        migrationCounter,
      );
      const baseGold = buildDefaultGoldStandardProjectPack({
        sceneShotOverrides: safeOverrides,
        customFountainBeatsByScene:
          rawProj.customFountainBeatsByScene && typeof rawProj.customFountainBeatsByScene === 'object'
            ? deepCloneJson(rawProj.customFountainBeatsByScene)
            : {},
        fountainNoticeByScene:
          rawProj.fountainNoticeByScene && typeof rawProj.fountainNoticeByScene === 'object'
            ? deepCloneJson(rawProj.fountainNoticeByScene)
            : {},
        completedShotIds: safeCompleted,
        visualStylePreset: rawProj.visualStylePreset,
        cameraLockPreset: rawProj.cameraLockPreset,
      });

      if (rawProj.bubbleConfigs && typeof rawProj.bubbleConfigs === 'object' && !Array.isArray(rawProj.bubbleConfigs)) {
        baseGold.bubbleConfigs = deepCloneJson(rawProj.bubbleConfigs);
      } else if (rawProj.bubbleConfigs !== undefined) {
        repairedProjectSections.push(`${baseGold.projectId}:bubbleConfigs`);
      }

      if (rawProj.scenePromptBubblesByScene && typeof rawProj.scenePromptBubblesByScene === 'object') {
        baseGold.scenePromptBubblesByScene = deepCloneJson(rawProj.scenePromptBubblesByScene);
      }
      if (rawProj.shotPromptBubblesByShotId && typeof rawProj.shotPromptBubblesByShotId === 'object') {
        baseGold.shotPromptBubblesByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.shotPromptBubblesByShotId),
          migrationCounter,
        );
      }
      if (Array.isArray(rawProj.customBubblePresets)) {
        baseGold.customBubblePresets = deepCloneJson(
          rawProj.customBubblePresets.filter(
            (b) => b && typeof b === 'object' && typeof b.id === 'string' && typeof b.label === 'string',
          ),
        );
      } else if (rawProj.customBubblePresets !== undefined) {
        repairedProjectSections.push(`${baseGold.projectId}:customBubblePresets`);
      }
      if (rawProj.sceneBubbleDirtyByScene && typeof rawProj.sceneBubbleDirtyByScene === 'object') {
        baseGold.sceneBubbleDirtyByScene = deepCloneJson(rawProj.sceneBubbleDirtyByScene);
      }
      if (rawProj.shotBubbleDirtyByShotId && typeof rawProj.shotBubbleDirtyByShotId === 'object') {
        baseGold.shotBubbleDirtyByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.shotBubbleDirtyByShotId),
          migrationCounter,
        );
      }
      if (rawProj.voFlowMode === 'nle_track' || rawProj.voFlowMode === 'scratch_flow') {
        baseGold.voFlowMode = rawProj.voFlowMode;
      }
      if (typeof rawProj.includeFlowAgentCollectionDirective === 'boolean') {
        baseGold.includeFlowAgentCollectionDirective = rawProj.includeFlowAgentCollectionDirective;
      }
      if (typeof rawProj.includePlateHandlesOnCopy === 'boolean') {
        baseGold.includePlateHandlesOnCopy = rawProj.includePlateHandlesOnCopy;
      }
      if (typeof rawProj.projectTitle === 'string' && rawProj.projectTitle.trim()) {
        baseGold.projectTitle = rawProj.projectTitle.trim();
      }
      if (rawProj.flowMasterSheetsById && typeof rawProj.flowMasterSheetsById === 'object') {
        baseGold.flowMasterSheetsById = deepCloneJson(rawProj.flowMasterSheetsById);
      }
      if (rawProj.linkedPlatesById && typeof rawProj.linkedPlatesById === 'object') {
        baseGold.linkedPlatesById = deepCloneJson(rawProj.linkedPlatesById);
      }
      if (
        rawProj.shotManualSlotLinksByShotId &&
        typeof rawProj.shotManualSlotLinksByShotId === 'object'
      ) {
        baseGold.shotManualSlotLinksByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.shotManualSlotLinksByShotId),
          migrationCounter,
        );
      }
      if (
        rawProj.sceneManualSlotLinksByScene &&
        typeof rawProj.sceneManualSlotLinksByScene === 'object'
      ) {
        baseGold.sceneManualSlotLinksByScene = deepCloneJson(rawProj.sceneManualSlotLinksByScene);
      }
      if (
        rawProj.shotSlotTargetAnglesByShotId &&
        typeof rawProj.shotSlotTargetAnglesByShotId === 'object'
      ) {
        baseGold.shotSlotTargetAnglesByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.shotSlotTargetAnglesByShotId),
          migrationCounter,
        );
      }
      if (
        rawProj.customFlowPromptByShotId &&
        typeof rawProj.customFlowPromptByShotId === 'object'
      ) {
        baseGold.customFlowPromptByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.customFlowPromptByShotId),
          migrationCounter,
        );
      }
      if (
        rawProj.customBlenderPromptByShotId &&
        typeof rawProj.customBlenderPromptByShotId === 'object'
      ) {
        baseGold.customBlenderPromptByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.customBlenderPromptByShotId),
          migrationCounter,
        );
      }
      if (rawProj.shotDialogueByShotId && typeof rawProj.shotDialogueByShotId === 'object') {
        baseGold.shotDialogueByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.shotDialogueByShotId),
          migrationCounter,
        );
      }
      if (rawProj.shotDialogueDirtyByShotId && typeof rawProj.shotDialogueDirtyByShotId === 'object') {
        baseGold.shotDialogueDirtyByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.shotDialogueDirtyByShotId),
          migrationCounter,
        );
      }
      if (rawProj.shotTakeLedger && typeof rawProj.shotTakeLedger === 'object') {
        baseGold.shotTakeLedger = countAndMigrateShotMap(
          deepCloneJson(rawProj.shotTakeLedger),
          migrationCounter,
        );
      }
      if (rawProj.shotTakesByShotId && typeof rawProj.shotTakesByShotId === 'object') {
        baseGold.shotTakesByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.shotTakesByShotId),
          migrationCounter,
        );
      }
      if (rawProj.flowVoiceLocksByGroup && typeof rawProj.flowVoiceLocksByGroup === 'object') {
        baseGold.flowVoiceLocksByGroup = deepCloneJson(rawProj.flowVoiceLocksByGroup);
      }
      if (
        rawProj.twoShotTransitionBridgesByShotId &&
        typeof rawProj.twoShotTransitionBridgesByShotId === 'object'
      ) {
        baseGold.twoShotTransitionBridgesByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.twoShotTransitionBridgesByShotId),
          migrationCounter,
        );
      }
      if (rawProj.stageLocationsByKey && typeof rawProj.stageLocationsByKey === 'object') {
        baseGold.stageLocationsByKey = deepCloneJson(rawProj.stageLocationsByKey);
      }
      if (
        rawProj.lockedStageShotsByShotId &&
        typeof rawProj.lockedStageShotsByShotId === 'object'
      ) {
        baseGold.lockedStageShotsByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.lockedStageShotsByShotId),
          migrationCounter,
        );
      }
      if (rawProj.environmentClustersById && typeof rawProj.environmentClustersById === 'object') {
        baseGold.environmentClustersById = deepCloneJson(rawProj.environmentClustersById);
      }
      if (
        rawProj.stageProductionSpecsByShotId &&
        typeof rawProj.stageProductionSpecsByShotId === 'object'
      ) {
        baseGold.stageProductionSpecsByShotId = countAndMigrateShotMap(
          deepCloneJson(rawProj.stageProductionSpecsByShotId),
          migrationCounter,
        );
      }
      if (Array.isArray(rawProj.customTriggerProps) && rawProj.customTriggerProps.length > 0) {
        baseGold.customTriggerProps = deepCloneJson(rawProj.customTriggerProps);
      } else if (rawProj.customTriggerProps !== undefined && !Array.isArray(rawProj.customTriggerProps)) {
        repairedProjectSections.push(`${baseGold.projectId}:customTriggerProps`);
      }
      if (rawProj.charactersByKey && typeof rawProj.charactersByKey === 'object') {
        for (const [ck, cv] of Object.entries(rawProj.charactersByKey)) {
          if (!baseGold.charactersByKey[ck] || rawProj.bubbleConfigs?.characters?.[ck]) {
            baseGold.charactersByKey[ck] = deepCloneJson(cv);
          }
        }
      }
      if (rawProj.locationsByKey && typeof rawProj.locationsByKey === 'object') {
        for (const [lk, lv] of Object.entries(rawProj.locationsByKey)) {
          if (!baseGold.locationsByKey[lk] || rawProj.bubbleConfigs?.scenes?.[lk]) {
            baseGold.locationsByKey[lk] = deepCloneJson(lv);
          }
        }
      }
      if (
        Array.isArray(rawProj.characterManifest) &&
        (Boolean(rawProj.bubbleConfigs?.characters) ||
          rawProj.characterManifest.length > baseGold.characterManifest.length)
      ) {
        baseGold.characterManifest = deepCloneJson(rawProj.characterManifest);
      }
      if (
        Array.isArray(rawProj.sceneSheetManifest) &&
        (Boolean(rawProj.bubbleConfigs) ||
          rawProj.sceneSheetManifest.length > baseGold.sceneSheetManifest.length)
      ) {
        baseGold.sceneSheetManifest = deepCloneJson(rawProj.sceneSheetManifest);
      }
      if (rawProj.bubbleConfigs && Array.isArray(rawProj.scenes)) {
        const rawSceneByNum = new Map(rawProj.scenes.map((s) => [s.sceneNumber, s]));
        baseGold.scenes = baseGold.scenes.map((baseScene) => {
          const savedScene = rawSceneByNum.get(baseScene.sceneNumber);
          if (!savedScene) return baseScene;
          return {
            ...baseScene,
            characterKeys: Array.isArray(savedScene.characterKeys)
              ? [...savedScene.characterKeys]
              : baseScene.characterKeys,
            locationKey:
              typeof savedScene.locationKey === 'string' && savedScene.locationKey
                ? savedScene.locationKey
                : baseScene.locationKey,
          };
        });
      }
      result.push(baseGold);
    } else if (
      typeof rawProj.projectId === 'string' &&
      rawProj.projectId.trim() &&
      Array.isArray(rawProj.scenes) &&
      rawProj.scenes.length > 0
    ) {
      const clonedCustom = deepCloneJson(rawProj);
      clonedCustom.completedShotIds = countAndMigrateShotMap(
        clonedCustom.completedShotIds,
        migrationCounter,
      );
      clonedCustom.sceneShotOverrides = migrateSceneOverridesShotIds(
        clonedCustom.sceneShotOverrides,
        migrationCounter,
      );
      if (clonedCustom.shotPromptBubblesByShotId) {
        clonedCustom.shotPromptBubblesByShotId = countAndMigrateShotMap(
          clonedCustom.shotPromptBubblesByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.shotBubbleDirtyByShotId) {
        clonedCustom.shotBubbleDirtyByShotId = countAndMigrateShotMap(
          clonedCustom.shotBubbleDirtyByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.shotDialogueByShotId) {
        clonedCustom.shotDialogueByShotId = countAndMigrateShotMap(
          clonedCustom.shotDialogueByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.shotDialogueDirtyByShotId) {
        clonedCustom.shotDialogueDirtyByShotId = countAndMigrateShotMap(
          clonedCustom.shotDialogueDirtyByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.shotSlotTargetAnglesByShotId) {
        clonedCustom.shotSlotTargetAnglesByShotId = countAndMigrateShotMap(
          clonedCustom.shotSlotTargetAnglesByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.shotManualSlotLinksByShotId) {
        clonedCustom.shotManualSlotLinksByShotId = countAndMigrateShotMap(
          clonedCustom.shotManualSlotLinksByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.customFlowPromptByShotId) {
        clonedCustom.customFlowPromptByShotId = countAndMigrateShotMap(
          clonedCustom.customFlowPromptByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.customBlenderPromptByShotId) {
        clonedCustom.customBlenderPromptByShotId = countAndMigrateShotMap(
          clonedCustom.customBlenderPromptByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.shotTakeLedger) {
        clonedCustom.shotTakeLedger = countAndMigrateShotMap(
          clonedCustom.shotTakeLedger,
          migrationCounter,
        );
      }
      if (clonedCustom.shotTakesByShotId) {
        clonedCustom.shotTakesByShotId = countAndMigrateShotMap(
          clonedCustom.shotTakesByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.twoShotTransitionBridgesByShotId) {
        clonedCustom.twoShotTransitionBridgesByShotId = countAndMigrateShotMap(
          clonedCustom.twoShotTransitionBridgesByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.lockedStageShotsByShotId) {
        clonedCustom.lockedStageShotsByShotId = countAndMigrateShotMap(
          clonedCustom.lockedStageShotsByShotId,
          migrationCounter,
        );
      }
      if (clonedCustom.stageProductionSpecsByShotId) {
        clonedCustom.stageProductionSpecsByShotId = countAndMigrateShotMap(
          clonedCustom.stageProductionSpecsByShotId,
          migrationCounter,
        );
      }
      if (!Array.isArray(clonedCustom.customTriggerProps)) {
        clonedCustom.customTriggerProps = [];
        repairedProjectSections.push(`${clonedCustom.projectId}:customTriggerProps`);
      }
      if (clonedCustom.customBubblePresets !== undefined && !Array.isArray(clonedCustom.customBubblePresets)) {
        clonedCustom.customBubblePresets = [];
        repairedProjectSections.push(`${clonedCustom.projectId}:customBubblePresets`);
      }
      result.push(clonedCustom);
    } else {
      warnings.push(
        `Skipped incomplete project entry '${String((rawProj as { projectId?: unknown }).projectId ?? 'unknown')}'.`,
      );
    }
  }

  if (!sawGoldStandard) {
    result.unshift(buildDefaultGoldStandardProjectPack());
  }

  return {
    projects: result,
    report: {
      migratedLegacyShotKeysCount: migrationCounter.count,
      repairedProjectSections,
      preservedUnknownProjectsCount: result.filter((p) => !p.isBuiltInGoldStandard).length,
      warnings,
    },
  };
}

export function normalizeSnapshotProjects(projects: ProjectPack[]): ProjectPack[] {
  return normalizeSnapshotProjectsWithReport(projects).projects;
}

export function buildSlotRecordFromSnapshot(params: {
  slotId: string;
  slotLabel: string;
  saveName: string;
  isAutoSave?: boolean;
  snapshot: StudioWorkspaceSnapshot;
}): SaveSlotRecord {
  const clonedSnap = deepCloneJson(params.snapshot);
  clonedSnap.projects = normalizeSnapshotProjects(clonedSnap.projects);

  const activeProj =
    clonedSnap.projects.find((p) => p.projectId === clonedSnap.activeProjectId) ??
    clonedSnap.projects[0];
  const activeScene =
    activeProj.scenes.find((s) => s.sceneNumber === clonedSnap.selectedSceneNumber) ??
    activeProj.scenes[0];

  const overrideScenesCount = Object.keys(activeProj.sceneShotOverrides ?? {}).length;
  const fountainScenesCount = Object.keys(activeProj.customFountainBeatsByScene ?? {}).length;
  const summary = compileProjectFlowSummary(activeProj);
  const completedCount = Object.values(activeProj.completedShotIds ?? {}).filter(Boolean).length;

  return {
    slotId: params.slotId,
    slotLabel: params.slotLabel,
    saveName: params.saveName.trim() || `${activeProj.projectTitle} — SC ${String(activeScene?.sceneNumber ?? 1).padStart(3, '0')}`,
    isAutoSave: Boolean(params.isAutoSave),
    projectTitle: activeProj.projectTitle,
    activeProjectId: activeProj.projectId,
    activeSceneNumber: activeScene?.sceneNumber ?? 1,
    activeSceneSlugline: activeScene?.slugline ?? 'INT. STUDIO - DAY',
    totalScenes: activeProj.scenes.length,
    totalCustomEditedScenes: overrideScenesCount + fountainScenesCount,
    totalCustomCuts: summary.totalFilmCuts,
    totalCompletedShots: completedCount,
    savedAtIso: clonedSnap.savedAtIso,
    snapshot: clonedSnap,
  };
}

export async function listAllSaveSlots(
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<{ autoSaveRecord: SaveSlotRecord | null; namedSlots: SaveSlotRecord[] }> {
  const [autoSnap, slots] = await Promise.all([driver.getAutoSave(), driver.listSlots()]);
  const sorted = [...slots].sort((a, b) => a.slotId.localeCompare(b.slotId));

  const autoSaveRecord = autoSnap
    ? buildSlotRecordFromSnapshot({
        slotId: 'autosave',
        slotLabel: 'Auto-Save',
        saveName: 'Continuous Studio Auto-Save',
        isAutoSave: true,
        snapshot: autoSnap,
      })
    : null;

  return { autoSaveRecord, namedSlots: sorted };
}

export async function saveWorkspaceToSlot(
  params: {
    slotId: string;
    saveName?: string;
    snapshot: StudioWorkspaceSnapshot;
  },
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<SaveSlotRecord> {
  const existing = await driver.getSlot(params.slotId);
  const slotLabel =
    existing?.slotLabel ??
    DEFAULT_NAMED_SLOT_IDS.find((d) => d.slotId === params.slotId)?.slotLabel ??
    'Custom Slot';

  const stampedSnapshot: StudioWorkspaceSnapshot = {
    ...deepCloneJson(params.snapshot),
    schemaVersion: '2.2.0',
    savedAtIso: new Date().toISOString(),
  };

  const defaultName =
    params.saveName?.trim() ||
    (existing && existing.snapshot ? existing.saveName : '') ||
    `${slotLabel} — SC ${String(stampedSnapshot.selectedSceneNumber).padStart(3, '0')}`;

  const record = buildSlotRecordFromSnapshot({
    slotId: params.slotId,
    slotLabel,
    saveName: defaultName,
    snapshot: stampedSnapshot,
  });

  await driver.putSlot(record);
  return deepCloneJson(record);
}

export async function createNewNamedSaveSlot(
  params: {
    saveName: string;
    snapshot: StudioWorkspaceSnapshot;
  },
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<SaveSlotRecord> {
  const existing = await driver.listSlots();
  const nextIndex = existing.length + 1;
  const slotId = `slot-${nextIndex}-${Date.now().toString(36).slice(-4)}`;
  const slotLabel = `Slot ${nextIndex}`;

  const stamped: StudioWorkspaceSnapshot = {
    ...deepCloneJson(params.snapshot),
    schemaVersion: '2.2.0',
    savedAtIso: new Date().toISOString(),
  };

  const record = buildSlotRecordFromSnapshot({
    slotId,
    slotLabel,
    saveName: params.saveName.trim() || `${slotLabel} — Director Cut`,
    snapshot: stamped,
  });
  await driver.putSlot(record);
  return deepCloneJson(record);
}

export async function loadWorkspaceFromSlot(
  slotId: string,
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<StudioWorkspaceSnapshot | null> {
  if (slotId === 'autosave') {
    const snap = await driver.getAutoSave();
    if (!snap) return null;
    const cloned = deepCloneJson(snap);
    cloned.projects = normalizeSnapshotProjects(cloned.projects);
    return cloned;
  }
  const rec = await driver.getSlot(slotId);
  if (!rec || !rec.snapshot) return null;
  const cloned = deepCloneJson(rec.snapshot);
  cloned.projects = normalizeSnapshotProjects(cloned.projects);
  return cloned;
}

export async function renameSaveSlot(
  slotId: string,
  newSaveName: string,
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<SaveSlotRecord | null> {
  const rec = await driver.getSlot(slotId);
  if (!rec) return null;
  const updated: SaveSlotRecord = {
    ...rec,
    saveName: newSaveName.trim() || rec.saveName,
  };
  await driver.putSlot(updated);
  return deepCloneJson(updated);
}

export async function duplicateSaveSlot(
  sourceSlotId: string,
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<SaveSlotRecord | null> {
  const srcSnap = await loadWorkspaceFromSlot(sourceSlotId, driver);
  if (!srcSnap) return null;
  const srcRec = sourceSlotId === 'autosave' ? null : await driver.getSlot(sourceSlotId);
  const copyName = `${srcRec?.saveName ?? 'Auto-Save'} (Copy)`;
  return createNewNamedSaveSlot({ saveName: copyName, snapshot: srcSnap }, driver);
}

export async function deleteOrClearSaveSlot(
  slotId: string,
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<void> {
  await driver.deleteSlot(slotId);
}

export async function saveAutoSaveSnapshot(
  snapshot: StudioWorkspaceSnapshot,
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<StudioWorkspaceSnapshot> {
  const stamped: StudioWorkspaceSnapshot = {
    ...deepCloneJson(snapshot),
    schemaVersion: '2.2.0',
    savedAtIso: new Date().toISOString(),
  };
  await driver.putAutoSave(stamped);
  return stamped;
}

export async function loadAutoSaveSnapshot(
  driver: SaveSlotStorageDriver = getDefaultSaveSlotDriver(),
): Promise<StudioWorkspaceSnapshot | null> {
  const snap = await driver.getAutoSave();
  if (!snap) return null;
  const cloned = deepCloneJson(snap);
  cloned.projects = normalizeSnapshotProjects(cloned.projects);
  return cloned;
}

/**
 * Exports a Save Slot to a portable, secret-free `.json` backup file.
 * Strips the immutable 135-scene canonical array from the built-in Gold-Standard project
 * so exported save files stay crisp and fast while preserving 100% of custom edits & user projects.
 */
export function exportSaveSlotToJson(record: SaveSlotRecord): string {
  if (!record.snapshot) {
    throw new Error(`Save slot '${record.slotLabel}' is empty and cannot be exported.`);
  }
  const compactProjects = record.snapshot.projects.map((p) => {
    const isGold = p.isBuiltInGoldStandard || p.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
    if (!isGold) return p;
    return {
      ...p,
      // Canonical 135 scenes rehydrate automatically via normalizeSnapshotProjects
      scenes: [],
    };
  });

  const payload = stripSensitiveExportKeys({
    format: 'GOOGLE_FLOW_STUDIO_SAVE_SLOT_V2_2',
    exportedAtIso: new Date().toISOString(),
    slotLabel: record.slotLabel,
    saveName: record.saveName,
    snapshot: {
      ...record.snapshot,
      projects: compactProjects,
    },
  });
  return JSON.stringify(payload, null, 2);
}

export function parseImportedSaveSlotJson(rawJson: string): {
  saveName: string;
  snapshot: StudioWorkspaceSnapshot;
  loadReport: WorkspaceLoadReport;
} {
  const parsed = parseJsonSafe<unknown>(rawJson);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid Save File JSON object.');
  }
  const obj = parsed as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(k)) {
      throw new Error('Rejected unsafe object keys in Save File.');
    }
  }

  const rawSnap = (obj.snapshot ?? obj) as Record<string, unknown>;
  if (!rawSnap || typeof rawSnap !== 'object' || !Array.isArray(rawSnap.projects)) {
    throw new Error('Save File does not contain a valid StudioWorkspaceSnapshot.');
  }

  const { projects, report: loadReport } = normalizeSnapshotProjectsWithReport(
    rawSnap.projects as ProjectPack[],
  );
  const activeProjectId =
    typeof rawSnap.activeProjectId === 'string' &&
    projects.some((p) => p.projectId === rawSnap.activeProjectId)
      ? rawSnap.activeProjectId
      : projects[0].projectId;
  const activeProj = projects.find((p) => p.projectId === activeProjectId) ?? projects[0];
  const rawSceneNum =
    typeof rawSnap.selectedSceneNumber === 'number' && Number.isInteger(rawSnap.selectedSceneNumber)
      ? rawSnap.selectedSceneNumber
      : 1;
  const clampedScene = Math.max(1, Math.min(activeProj.scenes.length, rawSceneNum));
  const flowMode: FlowGenerationMode =
    rawSnap.flowMode === 'VEO_31_8S_EXTEND' ? 'VEO_31_8S_EXTEND' : 'OMNI_FLASH_15S_720P';

  const saveName =
    typeof obj.saveName === 'string' && obj.saveName.trim()
      ? obj.saveName.trim()
      : `${activeProj.projectTitle} (Imported Save)`;

  return {
    saveName,
    snapshot: {
      schemaVersion: '2.2.0',
      activeProjectId,
      selectedSceneNumber: clampedScene,
      flowMode,
      projects,
      savedAtIso:
        typeof rawSnap.savedAtIso === 'string' ? rawSnap.savedAtIso : new Date().toISOString(),
    },
    loadReport,
  };
}

export const AUTOLOAD_WORKSPACE_JSON_URL = './autoload_workspace.carbon.json';

export interface TryLoadAutoloadWorkspaceOptions {
  readonly urlOverride?: string;
  readonly readTextFromDisk?: () => Promise<string | null>;
}

/**
 * Zero-click on-boot hydration probe for `00_PROJECT/autoload_workspace.carbon.json` written by
 * `headlessStudioCrunch.ts` or `craft-mcp-server` while Carbon was closed.
 * Never fires an HTTP `fetch` on unmounted browser startup (preventing 404 console errors);
 * reads from `readTextFromDisk` when a local studio folder is mounted, or fetches only when an
 * explicit `urlOverride` is supplied (or inside a native Tauri host).
 */
export async function tryLoadAutoloadWorkspaceJson(
  urlOrOptions?: string | TryLoadAutoloadWorkspaceOptions,
): Promise<StudioWorkspaceSnapshot | null> {
  try {
    if (typeof urlOrOptions === 'object' && urlOrOptions !== null) {
      if (typeof urlOrOptions.readTextFromDisk === 'function') {
        const diskText = await urlOrOptions.readTextFromDisk();
        const trimmedDisk = (diskText ?? '').trim();
        if (trimmedDisk.startsWith('{')) {
          return parseImportedSaveSlotJson(trimmedDisk).snapshot;
        }
      }
      if (!urlOrOptions.urlOverride) {
        const isNativeTauri =
          typeof window !== 'undefined' &&
          Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
        if (!isNativeTauri) {
          return null;
        }
      }
    } else if (urlOrOptions === undefined) {
      const isNativeTauri =
        typeof window !== 'undefined' &&
        Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__);
      if (!isNativeTauri) {
        return null;
      }
    }

    if (typeof fetch !== 'function') {
      return null;
    }

    const targetUrl =
      typeof urlOrOptions === 'string'
        ? urlOrOptions
        : urlOrOptions?.urlOverride ?? AUTOLOAD_WORKSPACE_JSON_URL;

    const resp = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!resp.ok) {
      return null;
    }
    const contentType = (resp.headers.get('content-type') ?? '').toLowerCase();
    if (contentType.includes('text/html')) {
      return null;
    }
    const rawText = await resp.text();
    const trimmed = rawText.trim();
    if (!trimmed.startsWith('{')) {
      return null;
    }
    const parsed = parseImportedSaveSlotJson(trimmed);
    return parsed.snapshot;
  } catch {
    return null;
  }
}


