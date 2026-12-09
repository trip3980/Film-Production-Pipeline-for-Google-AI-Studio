// SPDX-License-Identifier: Apache-2.0
import type { FlowGenerationMode } from '../lib/googleFlowCompiler';
import { DEFAULT_GOLD_STANDARD_PROJECT_ID } from '../lib/projectOnboarder';
import {
  WORKSPACE_AUTOSAVE_OBJECT_STORE,
  normalizeSnapshotProjects,
  openStudioIndexedDb,
  type StudioWorkspaceSnapshot,
} from '../lib/saveSlotStore';
import type { ProjectPack } from '../types/projectPack';
import { parseJsonSafe } from '../utils/exportSafe';

/**
 * Photoshop-style Undo/Redo + Rolling Auto-Save History Journal & Unexpected-Quit Crash Recovery
 * modeled on `storytold/craft-libs` (`craft-atomic` double-buffered persistence + `craft-quit` clean-exit guard).
 *
 * Storage discipline:
 * - All snapshots are compacted (`scenes: []` on the immutable 135-scene Gold-Standard project,
 *   rehydrated deterministically via `normalizeSnapshotProjects`) and stored in `IndexedDB`
 *   (`workspace_autosave` store) with atomic `.bak` rotation.
 * - Never stores project data or save slots in `localStorage`.
 */

export const CRAFT_HISTORY_JOURNAL_PRIMARY_KEY = 'craft_history_journal_v2_2';
export const CRAFT_HISTORY_JOURNAL_BAK_KEY = 'craft_history_journal_v2_2_bak';
export const CRAFT_SESSION_GUARD_KEY = 'craft_session_guard_v2_2';
export const CRAFT_QUIT_SYNC_BEACON_KEY = 'craft_quit_clean_beacon_v2_2';
export const DEFAULT_MAX_HISTORY_ENTRIES = 40;

export type CraftHistoryEntryKind =
  | 'baseline'
  | 'edit'
  | 'autosave_checkpoint'
  | 'recovery';

export interface CraftHistoryEntry {
  entryId: string;
  kind: CraftHistoryEntryKind;
  actionLabel: string;
  projectId: string;
  projectTitle: string;
  sceneNumber: number;
  sceneCode: string;
  flowMode: FlowGenerationMode;
  totalEditedScenes: number;
  completedShotsCount: number;
  createdAtIso: string;
  fingerprint: string;
  compactSnapshot: StudioWorkspaceSnapshot;
}

export interface CraftHistoryJournalState {
  schemaVersion: '2.2.0';
  entries: CraftHistoryEntry[];
  cursorIndex: number;
  maxEntries: number;
}

export interface CraftSessionGuardRecord {
  sessionId: string;
  status: 'active' | 'clean_exit';
  activeProjectId: string;
  activeProjectTitle: string;
  selectedSceneNumber: number;
  selectedSceneCode: string;
  flowMode: FlowGenerationMode;
  lastActionLabel: string;
  startedAtIso: string;
  lastHeartbeatIso: string;
  cleanExitAtIso: string | null;
}

export interface CraftCrashRecoveryReport {
  wasUnexpectedExit: boolean;
  recoveredSource: 'primary_autosave' | 'history_journal_fallback' | 'none';
  recoveredProjectTitle: string | null;
  recoveredSceneCode: string | null;
  recoveredSceneNumber: number | null;
  lastActionLabel: string | null;
  interruptedAtIso: string | null;
  restoredSnapshot: StudioWorkspaceSnapshot | null;
  journal: CraftHistoryJournalState | null;
}

export interface CraftHistoryPersistenceDriver {
  readJournalPrimary(): Promise<string | null>;
  writeJournalPrimary(rawJson: string): Promise<void>;
  readJournalBak(): Promise<string | null>;
  writeJournalBak(rawJson: string): Promise<void>;
  readSessionGuard(): Promise<CraftSessionGuardRecord | null>;
  writeSessionGuard(record: CraftSessionGuardRecord): Promise<void>;
  readSyncExitBeacon(): { sessionId: string; status: 'active' | 'clean_exit' } | null;
  writeSyncExitBeacon(beacon: { sessionId: string; status: 'active' | 'clean_exit' }): void;
}

interface NativeCraftHostSessionBridge {
  readSessionGuardJson?: () => Promise<string | null> | string | null;
  writeSessionGuardJson?: (rawJson: string) => Promise<void> | void;
}

function deepCloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function formatSceneCode(sceneNumber: number): string {
  return `SC${String(Math.max(1, sceneNumber)).padStart(3, '0')}`;
}

/**
 * Strips the immutable 135-scene canonical array from the built-in Gold-Standard project
 * so 40+ Undo/Redo & Auto-Save History states stay ultra-lightweight (~2-15 KB each) in RAM and IndexedDB.
 */
export function compactWorkspaceSnapshot(
  snapshot: StudioWorkspaceSnapshot,
): StudioWorkspaceSnapshot {
  const cloned = deepCloneJson(snapshot);
  const compactProjects: ProjectPack[] = cloned.projects.map((proj) => {
    const isGold =
      proj.isBuiltInGoldStandard || proj.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
    if (!isGold) {
      return proj;
    }
    return {
      ...proj,
      scenes: [],
    };
  });

  return {
    schemaVersion: '2.2.0',
    activeProjectId: cloned.activeProjectId,
    selectedSceneNumber: cloned.selectedSceneNumber,
    flowMode: cloned.flowMode,
    projects: compactProjects,
    savedAtIso: cloned.savedAtIso,
  };
}

/**
 * Rehydrates a compacted history snapshot back into a complete `StudioWorkspaceSnapshot`
 * with all 135 Gold-Standard scenes + custom overrides intact.
 */
export function expandWorkspaceSnapshot(
  compactSnap: StudioWorkspaceSnapshot,
): StudioWorkspaceSnapshot {
  const cloned = deepCloneJson(compactSnap);
  cloned.projects = normalizeSnapshotProjects(cloned.projects);
  return cloned;
}

/**
 * Computes a deterministic content fingerprint for deduplicating no-op history commits.
 * Ignores volatile timestamps (`savedAtIso`, `updatedAtIso`) so identical editorial states match cleanly.
 */
export function computeWorkspaceFingerprint(compactSnap: StudioWorkspaceSnapshot): string {
  const normalizedForHash = {
    activeProjectId: compactSnap.activeProjectId,
    selectedSceneNumber: compactSnap.selectedSceneNumber,
    flowMode: compactSnap.flowMode,
    projects: compactSnap.projects.map((p) => ({
      projectId: p.projectId,
      projectTitle: p.projectTitle,
      visualStylePreset: p.visualStylePreset,
      cameraLockPreset: p.cameraLockPreset,
      scenesCount: p.scenes.length,
      scenesDigest: p.isBuiltInGoldStandard
        ? 'GOLD_135'
        : p.scenes
            .map((s) => `${s.sceneNumber}:${s.slugline}:${s.scriptBeats?.length ?? 0}`)
            .join('|'),
      characterManifestCount: p.characterManifest.length,
      sceneSheetManifestCount: p.sceneSheetManifest.length,
      sceneShotOverrides: p.sceneShotOverrides,
      customFountainBeatsByScene: p.customFountainBeatsByScene,
      completedShotIds: p.completedShotIds,
    })),
  };
  return JSON.stringify(normalizedForHash);
}

export function buildHistoryEntryFromSnapshot(
  snapshot: StudioWorkspaceSnapshot,
  options: {
    actionLabel: string;
    kind?: CraftHistoryEntryKind;
    createdAtIso?: string;
    entryId?: string;
  },
): CraftHistoryEntry {
  const compact = compactWorkspaceSnapshot(snapshot);
  const activeProj =
    snapshot.projects.find((p) => p.projectId === snapshot.activeProjectId) ??
    snapshot.projects[0];
  const projectTitle = activeProj?.projectTitle ?? 'The Me Inside of Me';
  const projectId = activeProj?.projectId ?? DEFAULT_GOLD_STANDARD_PROJECT_ID;
  const totalEditedScenes =
    Object.keys(activeProj?.sceneShotOverrides ?? {}).length +
    Object.keys(activeProj?.customFountainBeatsByScene ?? {}).length;
  const completedShotsCount = Object.values(activeProj?.completedShotIds ?? {}).filter(
    Boolean,
  ).length;
  const createdAtIso = options.createdAtIso ?? new Date().toISOString();

  return {
    entryId:
      options.entryId ??
      `hist_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind: options.kind ?? 'edit',
    actionLabel: options.actionLabel.trim() || 'Workspace Edit',
    projectId,
    projectTitle,
    sceneNumber: snapshot.selectedSceneNumber,
    sceneCode: formatSceneCode(snapshot.selectedSceneNumber),
    flowMode: snapshot.flowMode,
    totalEditedScenes,
    completedShotsCount,
    createdAtIso,
    fingerprint: computeWorkspaceFingerprint(compact),
    compactSnapshot: compact,
  };
}

export function createHistoryJournalFromSnapshot(
  snapshot: StudioWorkspaceSnapshot,
  actionLabel = 'Session Opened',
  maxEntries = DEFAULT_MAX_HISTORY_ENTRIES,
): CraftHistoryJournalState {
  const safeMax = Math.max(5, Math.min(100, Math.trunc(maxEntries)));
  const initialEntry = buildHistoryEntryFromSnapshot(snapshot, {
    actionLabel,
    kind: 'baseline',
  });
  return {
    schemaVersion: '2.2.0',
    entries: [initialEntry],
    cursorIndex: 0,
    maxEntries: safeMax,
  };
}

export function canUndoHistory(journal: CraftHistoryJournalState): boolean {
  return journal.entries.length > 1 && journal.cursorIndex > 0;
}

export function canRedoHistory(journal: CraftHistoryJournalState): boolean {
  return (
    journal.entries.length > 1 &&
    journal.cursorIndex >= 0 &&
    journal.cursorIndex < journal.entries.length - 1
  );
}

/**
 * Records a new Photoshop-style history state:
 * - Truncates any forward redo states beyond `cursorIndex` when a new edit occurs after Undo.
 * - Deduplicates consecutive identical workspace fingerprints unless `allowDuplicateFingerprint` is set.
 * - Caps rolling history to `maxEntries`.
 */
export function pushHistorySnapshot(
  journal: CraftHistoryJournalState,
  snapshot: StudioWorkspaceSnapshot,
  options: {
    actionLabel: string;
    kind?: CraftHistoryEntryKind;
    createdAtIso?: string;
    allowDuplicateFingerprint?: boolean;
  },
): CraftHistoryJournalState {
  const nextEntry = buildHistoryEntryFromSnapshot(snapshot, options);
  const clampedCursor = Math.max(
    0,
    Math.min(journal.entries.length - 1, journal.cursorIndex),
  );
  const activeBranch =
    journal.entries.length > 0 ? journal.entries.slice(0, clampedCursor + 1) : [];
  const headEntry = activeBranch[activeBranch.length - 1];

  if (
    headEntry &&
    headEntry.fingerprint === nextEntry.fingerprint &&
    !options.allowDuplicateFingerprint
  ) {
    return journal;
  }

  const combined = [...activeBranch, nextEntry];
  const safeMax = Math.max(5, journal.maxEntries || DEFAULT_MAX_HISTORY_ENTRIES);
  const trimmed =
    combined.length > safeMax ? combined.slice(combined.length - safeMax) : combined;

  return {
    schemaVersion: '2.2.0',
    entries: trimmed,
    cursorIndex: trimmed.length - 1,
    maxEntries: safeMax,
  };
}

export function stepHistoryUndo(journal: CraftHistoryJournalState): {
  journal: CraftHistoryJournalState;
  restoredSnapshot: StudioWorkspaceSnapshot | null;
  undoneEntry: CraftHistoryEntry | null;
  targetEntry: CraftHistoryEntry | null;
} {
  if (!canUndoHistory(journal)) {
    return {
      journal,
      restoredSnapshot: null,
      undoneEntry: null,
      targetEntry: null,
    };
  }
  const undoneEntry = journal.entries[journal.cursorIndex] ?? null;
  const nextIndex = journal.cursorIndex - 1;
  const targetEntry = journal.entries[nextIndex] ?? null;
  return {
    journal: {
      ...journal,
      cursorIndex: nextIndex,
    },
    restoredSnapshot: targetEntry ? expandWorkspaceSnapshot(targetEntry.compactSnapshot) : null,
    undoneEntry,
    targetEntry,
  };
}

export function stepHistoryRedo(journal: CraftHistoryJournalState): {
  journal: CraftHistoryJournalState;
  restoredSnapshot: StudioWorkspaceSnapshot | null;
  targetEntry: CraftHistoryEntry | null;
} {
  if (!canRedoHistory(journal)) {
    return {
      journal,
      restoredSnapshot: null,
      targetEntry: null,
    };
  }
  const nextIndex = journal.cursorIndex + 1;
  const targetEntry = journal.entries[nextIndex] ?? null;
  return {
    journal: {
      ...journal,
      cursorIndex: nextIndex,
    },
    restoredSnapshot: targetEntry ? expandWorkspaceSnapshot(targetEntry.compactSnapshot) : null,
    targetEntry,
  };
}

/**
 * Jumps directly to any entry in the History timeline (backward or forward) without discarding
 * future states until a subsequent edit branches off.
 */
export function jumpToHistoryEntry(
  journal: CraftHistoryJournalState,
  targetIndex: number,
): {
  journal: CraftHistoryJournalState;
  restoredSnapshot: StudioWorkspaceSnapshot | null;
  targetEntry: CraftHistoryEntry | null;
} {
  if (
    journal.entries.length === 0 ||
    targetIndex < 0 ||
    targetIndex >= journal.entries.length
  ) {
    return {
      journal,
      restoredSnapshot: null,
      targetEntry: null,
    };
  }
  const targetEntry = journal.entries[targetIndex];
  return {
    journal: {
      ...journal,
      cursorIndex: targetIndex,
    },
    restoredSnapshot: expandWorkspaceSnapshot(targetEntry.compactSnapshot),
    targetEntry,
  };
}

export function clearHistoryKeepCurrent(
  currentSnapshot: StudioWorkspaceSnapshot,
  maxEntries = DEFAULT_MAX_HISTORY_ENTRIES,
): CraftHistoryJournalState {
  return createHistoryJournalFromSnapshot(
    currentSnapshot,
    'History Cleared (Current State)',
    maxEntries,
  );
}

function isValidHistoryJournal(candidate: unknown): candidate is CraftHistoryJournalState {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Record<string, unknown>;
  if (!Array.isArray(obj.entries) || obj.entries.length === 0) {
    return false;
  }
  if (typeof obj.cursorIndex !== 'number' || !Number.isInteger(obj.cursorIndex)) {
    return false;
  }
  const first = obj.entries[0] as Record<string, unknown> | undefined;
  return Boolean(
    first &&
      typeof first.entryId === 'string' &&
      typeof first.actionLabel === 'string' &&
      first.compactSnapshot &&
      typeof first.compactSnapshot === 'object',
  );
}

export function createMemoryCraftHistoryDriver(): CraftHistoryPersistenceDriver {
  let primaryRaw: string | null = null;
  let bakRaw: string | null = null;
  let sessionGuard: CraftSessionGuardRecord | null = null;
  let syncBeacon: { sessionId: string; status: 'active' | 'clean_exit' } | null = null;

  return {
    async readJournalPrimary() {
      return primaryRaw;
    },
    async writeJournalPrimary(rawJson: string) {
      primaryRaw = rawJson;
    },
    async readJournalBak() {
      return bakRaw;
    },
    async writeJournalBak(rawJson: string) {
      bakRaw = rawJson;
    },
    async readSessionGuard() {
      return sessionGuard ? deepCloneJson(sessionGuard) : null;
    },
    async writeSessionGuard(record: CraftSessionGuardRecord) {
      sessionGuard = deepCloneJson(record);
    },
    readSyncExitBeacon() {
      return syncBeacon ? { ...syncBeacon } : null;
    },
    writeSyncExitBeacon(beacon) {
      syncBeacon = { ...beacon };
    },
  };
}

function getNativeHostSessionBridge(): NativeCraftHostSessionBridge | null {
  const globalObj =
    typeof globalThis !== 'undefined' ? (globalThis as unknown as Record<string, unknown>) : {};
  const host = globalObj.__CRAFT_WEB_HOST__ as NativeCraftHostSessionBridge | undefined;
  if (!host) return null;
  if (
    typeof host.readSessionGuardJson === 'function' &&
    typeof host.writeSessionGuardJson === 'function'
  ) {
    return host;
  }
  return null;
}

function createIndexedDbCraftHistoryDriver(): CraftHistoryPersistenceDriver {
  const readAutoSaveStoreValue = async <T>(key: string): Promise<T | null> => {
    const db = await openStudioIndexedDb();
    try {
      return await new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction(WORKSPACE_AUTOSAVE_OBJECT_STORE, 'readonly');
        const req = tx.objectStore(WORKSPACE_AUTOSAVE_OBJECT_STORE).get(key);
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  };

  const writeAutoSaveStoreValue = async <T>(key: string, val: T): Promise<void> => {
    const db = await openStudioIndexedDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(WORKSPACE_AUTOSAVE_OBJECT_STORE, 'readwrite');
        tx.objectStore(WORKSPACE_AUTOSAVE_OBJECT_STORE).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  };

  return {
    readJournalPrimary: () =>
      readAutoSaveStoreValue<string>(CRAFT_HISTORY_JOURNAL_PRIMARY_KEY),
    writeJournalPrimary: (rawJson) =>
      writeAutoSaveStoreValue<string>(CRAFT_HISTORY_JOURNAL_PRIMARY_KEY, rawJson),
    readJournalBak: () => readAutoSaveStoreValue<string>(CRAFT_HISTORY_JOURNAL_BAK_KEY),
    writeJournalBak: (rawJson) =>
      writeAutoSaveStoreValue<string>(CRAFT_HISTORY_JOURNAL_BAK_KEY, rawJson),
    async readSessionGuard() {
      const nativeBridge = getNativeHostSessionBridge();
      if (nativeBridge?.readSessionGuardJson) {
        try {
          const raw = await nativeBridge.readSessionGuardJson();
          if (raw) {
            return parseJsonSafe<CraftSessionGuardRecord>(raw);
          }
        } catch {
          // Fall back to IndexedDB guard
        }
      }
      return await readAutoSaveStoreValue<CraftSessionGuardRecord>(CRAFT_SESSION_GUARD_KEY);
    },
    async writeSessionGuard(record) {
      const cloned = deepCloneJson(record);
      const nativeBridge = getNativeHostSessionBridge();
      if (nativeBridge?.writeSessionGuardJson) {
        try {
          await nativeBridge.writeSessionGuardJson(JSON.stringify(cloned, null, 2));
        } catch {
          // Continue writing IndexedDB guard
        }
      }
      await writeAutoSaveStoreValue<CraftSessionGuardRecord>(CRAFT_SESSION_GUARD_KEY, cloned);
    },
    readSyncExitBeacon() {
      try {
        if (typeof window === 'undefined') return null;
        const storage = window.localStorage ?? window.sessionStorage;
        if (!storage) return null;
        const raw = storage.getItem(CRAFT_QUIT_SYNC_BEACON_KEY);
        if (!raw) return null;
        const parsed = parseJsonSafe<{ sessionId?: unknown; status?: unknown }>(raw);
        if (
          typeof parsed.sessionId === 'string' &&
          (parsed.status === 'active' || parsed.status === 'clean_exit')
        ) {
          return { sessionId: parsed.sessionId, status: parsed.status };
        }
        return null;
      } catch {
        return null;
      }
    },
    writeSyncExitBeacon(beacon) {
      try {
        if (typeof window === 'undefined') return;
        const payload = JSON.stringify(beacon);
        if (window.localStorage) {
          window.localStorage.setItem(CRAFT_QUIT_SYNC_BEACON_KEY, payload);
        }
        if (window.sessionStorage) {
          window.sessionStorage.setItem(CRAFT_QUIT_SYNC_BEACON_KEY, payload);
        }
      } catch {
        // Ignore restricted storage environments
      }
    },
  };
}

let cachedHistoryDriver: CraftHistoryPersistenceDriver | null = null;

export function getDefaultCraftHistoryDriver(): CraftHistoryPersistenceDriver {
  if (!cachedHistoryDriver) {
    cachedHistoryDriver =
      typeof indexedDB !== 'undefined'
        ? createIndexedDbCraftHistoryDriver()
        : createMemoryCraftHistoryDriver();
  }
  return cachedHistoryDriver;
}

/**
 * Loads the persisted Auto-Save History Journal with `craft-atomic` `.bak` fallback
 * if the primary journal record was truncated during power loss.
 */
export async function loadPersistedHistoryJournal(
  driver: CraftHistoryPersistenceDriver = getDefaultCraftHistoryDriver(),
): Promise<{
  journal: CraftHistoryJournalState | null;
  recoveredFromBak: boolean;
}> {
  const tryParse = (raw: string | null): CraftHistoryJournalState | null => {
    if (!raw || !raw.trim()) return null;
    try {
      const parsed = parseJsonSafe<unknown>(raw);
      if (!isValidHistoryJournal(parsed)) return null;
      const clampedCursor = Math.max(
        0,
        Math.min(parsed.entries.length - 1, parsed.cursorIndex),
      );
      return {
        schemaVersion: '2.2.0',
        entries: parsed.entries,
        cursorIndex: clampedCursor,
        maxEntries: parsed.maxEntries || DEFAULT_MAX_HISTORY_ENTRIES,
      };
    } catch {
      return null;
    }
  };

  const primary = tryParse(await driver.readJournalPrimary());
  if (primary) {
    return { journal: primary, recoveredFromBak: false };
  }

  const bak = tryParse(await driver.readJournalBak());
  if (bak) {
    await driver.writeJournalPrimary(JSON.stringify(bak));
    return { journal: bak, recoveredFromBak: true };
  }

  return { journal: null, recoveredFromBak: false };
}

/**
 * Atomically persists the rolling Auto-Save & Undo/Redo History Journal (`primary` + `.bak` rotation).
 */
export async function savePersistedHistoryJournal(
  journal: CraftHistoryJournalState,
  driver: CraftHistoryPersistenceDriver = getDefaultCraftHistoryDriver(),
): Promise<void> {
  const currentPrimary = await driver.readJournalPrimary();
  if (currentPrimary && currentPrimary.trim()) {
    try {
      const parsed = parseJsonSafe<unknown>(currentPrimary);
      if (isValidHistoryJournal(parsed)) {
        await driver.writeJournalBak(currentPrimary);
      }
    } catch {
      // Never overwrite valid `.bak` with corrupt primary JSON
    }
  }
  await driver.writeJournalPrimary(JSON.stringify(journal));
}

export function createSessionId(): string {
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function markSessionActiveHeartbeat(
  params: {
    sessionId: string;
    startedAtIso: string;
    snapshot: StudioWorkspaceSnapshot;
    lastActionLabel: string;
  },
  driver: CraftHistoryPersistenceDriver = getDefaultCraftHistoryDriver(),
): Promise<CraftSessionGuardRecord> {
  const activeProj =
    params.snapshot.projects.find((p) => p.projectId === params.snapshot.activeProjectId) ??
    params.snapshot.projects[0];
  const nowIso = new Date().toISOString();
  const record: CraftSessionGuardRecord = {
    sessionId: params.sessionId,
    status: 'active',
    activeProjectId: activeProj?.projectId ?? DEFAULT_GOLD_STANDARD_PROJECT_ID,
    activeProjectTitle: activeProj?.projectTitle ?? 'The Me Inside of Me',
    selectedSceneNumber: params.snapshot.selectedSceneNumber,
    selectedSceneCode: formatSceneCode(params.snapshot.selectedSceneNumber),
    flowMode: params.snapshot.flowMode,
    lastActionLabel: params.lastActionLabel,
    startedAtIso: params.startedAtIso,
    lastHeartbeatIso: nowIso,
    cleanExitAtIso: null,
  };
  driver.writeSyncExitBeacon({ sessionId: params.sessionId, status: 'active' });
  await driver.writeSessionGuard(record);
  return record;
}

export async function markSessionCleanShutdown(
  params: {
    sessionId: string;
    startedAtIso: string;
    snapshot: StudioWorkspaceSnapshot;
    lastActionLabel: string;
  },
  driver: CraftHistoryPersistenceDriver = getDefaultCraftHistoryDriver(),
): Promise<CraftSessionGuardRecord> {
  const activeProj =
    params.snapshot.projects.find((p) => p.projectId === params.snapshot.activeProjectId) ??
    params.snapshot.projects[0];
  const nowIso = new Date().toISOString();
  const record: CraftSessionGuardRecord = {
    sessionId: params.sessionId,
    status: 'clean_exit',
    activeProjectId: activeProj?.projectId ?? DEFAULT_GOLD_STANDARD_PROJECT_ID,
    activeProjectTitle: activeProj?.projectTitle ?? 'The Me Inside of Me',
    selectedSceneNumber: params.snapshot.selectedSceneNumber,
    selectedSceneCode: formatSceneCode(params.snapshot.selectedSceneNumber),
    flowMode: params.snapshot.flowMode,
    lastActionLabel: params.lastActionLabel,
    startedAtIso: params.startedAtIso,
    lastHeartbeatIso: nowIso,
    cleanExitAtIso: nowIso,
  };
  driver.writeSyncExitBeacon({ sessionId: params.sessionId, status: 'clean_exit' });
  await driver.writeSessionGuard(record);
  return record;
}

/**
 * Synchronous clean-exit beacon stamp for `pagehide` / `beforeunload` when browsers tear down
 * tabs without awaiting async IndexedDB promises.
 */
export function stampSyncCleanExitBeacon(
  sessionId: string,
  driver: CraftHistoryPersistenceDriver = getDefaultCraftHistoryDriver(),
): void {
  driver.writeSyncExitBeacon({ sessionId, status: 'clean_exit' });
}

/**
 * Startup crash-recovery evaluator (`craft-quit` + `craft-atomic`):
 * - Checks whether the previous session terminated unexpectedly (`guard.status === 'active'`
 *   without a matching `'clean_exit'` beacon).
 * - If an unexpected shutdown/crash occurred, ALWAYS restores the last known project, scene,
 *   Flow mode, and custom edits from `primaryAutoSave` (or falls back to the latest valid
 *   checkpoint in `CraftHistoryJournalState` if primary autosave was missing/damaged).
 */
export async function evaluateStartupSessionRecovery(params: {
  primaryAutoSave: StudioWorkspaceSnapshot | null;
  driver?: CraftHistoryPersistenceDriver;
  currentSessionId?: string;
}): Promise<CraftCrashRecoveryReport> {
  const driver = params.driver ?? getDefaultCraftHistoryDriver();
  const [priorGuard, loadedJournalResult] = await Promise.all([
    driver.readSessionGuard(),
    loadPersistedHistoryJournal(driver),
  ]);
  const syncBeacon = driver.readSyncExitBeacon();
  const journal = loadedJournalResult.journal;

  const isSameLiveSession = Boolean(
    priorGuard && params.currentSessionId && priorGuard.sessionId === params.currentSessionId,
  );

  const hadCleanBeaconForGuard = Boolean(
    priorGuard &&
      syncBeacon &&
      syncBeacon.sessionId === priorGuard.sessionId &&
      syncBeacon.status === 'clean_exit',
  );

  const wasUnexpectedExit = Boolean(
    priorGuard &&
      priorGuard.status === 'active' &&
      !isSameLiveSession &&
      !hadCleanBeaconForGuard,
  );

  let restoredSnapshot: StudioWorkspaceSnapshot | null = null;
  let recoveredSource: CraftCrashRecoveryReport['recoveredSource'] = 'none';

  if (params.primaryAutoSave && params.primaryAutoSave.projects.length > 0) {
    restoredSnapshot = params.primaryAutoSave;
    recoveredSource = 'primary_autosave';
  } else if (journal && journal.entries.length > 0) {
    const activeEntry =
      journal.entries[journal.cursorIndex] ?? journal.entries[journal.entries.length - 1];
    restoredSnapshot = expandWorkspaceSnapshot(activeEntry.compactSnapshot);
    recoveredSource = 'history_journal_fallback';
  }

  if (!wasUnexpectedExit || !restoredSnapshot) {
    return {
      wasUnexpectedExit: false,
      recoveredSource,
      recoveredProjectTitle: null,
      recoveredSceneCode: null,
      recoveredSceneNumber: null,
      lastActionLabel: null,
      interruptedAtIso: null,
      restoredSnapshot,
      journal,
    };
  }

  const activeProj =
    restoredSnapshot.projects.find((p) => p.projectId === restoredSnapshot.activeProjectId) ??
    restoredSnapshot.projects[0];

  return {
    wasUnexpectedExit: true,
    recoveredSource,
    recoveredProjectTitle:
      priorGuard?.activeProjectTitle ?? activeProj?.projectTitle ?? 'The Me Inside of Me',
    recoveredSceneCode:
      priorGuard?.selectedSceneCode ?? formatSceneCode(restoredSnapshot.selectedSceneNumber),
    recoveredSceneNumber: restoredSnapshot.selectedSceneNumber,
    lastActionLabel: priorGuard?.lastActionLabel ?? 'Auto-saved edit',
    interruptedAtIso: priorGuard?.lastHeartbeatIso ?? restoredSnapshot.savedAtIso,
    restoredSnapshot,
    journal,
  };
}
