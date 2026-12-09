// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FilePlus2,
  FileText,
  FolderArchive,
  GitCommitHorizontal,
  History,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { CraftActionsPalette } from './craft/CraftActionsPalette';
import { CraftBackstage, type CraftBackstageSection } from './craft/CraftBackstage';
import { CraftHelpModal } from './craft/CraftHelpModal';
import { CraftHistoryDrawer } from './craft/CraftHistoryDrawer';
import { CraftMenuBar } from './craft/CraftMenuBar';
import { CraftSettingsModal } from './craft/CraftSettingsModal';
import {
  canRedoHistory,
  canUndoHistory,
  clearHistoryKeepCurrent,
  createHistoryJournalFromSnapshot,
  createSessionId,
  evaluateStartupSessionRecovery,
  jumpToHistoryEntry,
  markSessionActiveHeartbeat,
  markSessionCleanShutdown,
  pushHistorySnapshot,
  savePersistedHistoryJournal,
  stampSyncCleanExitBeacon,
  stepHistoryRedo,
  stepHistoryUndo,
  type CraftHistoryEntryKind,
  type CraftHistoryJournalState,
} from './craft/craftHistoryStore';
import {
  type CraftCommandId,
  formatCraftChordForDisplay,
  matchKeyboardEventToCraftCommand,
} from './craft/craftKeymap';
import {
  type CraftSettingsDocument,
  type CraftSettingsLoadReport,
  buildDefaultCraftSettings,
  detectPortableMode,
  loadCraftSettingsWithReport,
  saveCraftSettingsAtomically,
  validateAndRepairCraftSettings,
} from './craft/craftSettings';
import {
  type CraftUiInspectSnapshot,
  mountFlowCraftWebApiOnWindow,
  parseCraftHostUrlFlags,
} from './craft/craftWebBridge';
import {
  type DirectorFramingPresetId,
  type EditDirectorShotPatch,
  type InsertDirectorShotParams,
  appendDirectorShotToScene,
  changeDirectorShotFraming,
  deleteDirectorShot,
  editDirectorShotActionAndAudio,
  insertDirectorShotBelow,
  loadDirectorOverridesFromStorage,
  moveDirectorShot,
  resetSceneDirectorOverrides,
  splitDirectorShotBeat,
} from './lib/directorOverrides';
import {
  EDITORIAL_NLE_SUITES,
  type EditorialNleSuiteId,
  buildAllEditorialFormatsFileEntries,
  buildMasterCompositionModel,
  buildSceneCompositionModel,
  exportCompositionToAdobePremiereXml,
  exportCompositionToAppleFcpxml,
  exportCompositionToAvidAle,
  exportCompositionToCmx3600Edl,
  exportCompositionToCraftOtio,
} from './lib/editorialInterchange';
import { getPhysicalSceneState } from './lib/filmLanguageTriggers';
import {
  type FlowGenerationMode,
  compileCombinedSceneFlowPrompt,
  compileProjectFlowSummary,
  compileProjectSceneFlowPackage,
  exportSceneFlowJson,
  exportSceneFlowMarkdown,
} from './lib/googleFlowCompiler';
import type { ScriptBeatSpec } from './lib/movieBibleData';
import { buildFlowIngredientsZip } from './lib/pdfIngredientSlicer';
import {
  buildMasterAssemblyPremiereXml,
  buildScenePremiereDailiesXml,
  formatSceneStartTimecode24,
} from './lib/premiereDailiesXml';
import {
  DEFAULT_GOLD_STANDARD_PROJECT_ID,
  buildDefaultGoldStandardProjectPack,
  buildProjectPhysicalSceneState,
  resolveProjectSceneRoadmap,
} from './lib/projectOnboarder';
import {
  type StudioWorkspaceSnapshot,
  loadAutoSaveSnapshot,
  parseImportedSaveSlotJson,
  saveAutoSaveSnapshot,
} from './lib/saveSlotStore';
import {
  exportFullStudioBackupJson,
  restoreFullStudioBackupJson,
} from './lib/studioSettingsStore';
import type { ProjectPack } from './types/projectPack';
import { AddShotPromptModal } from './components/AddShotPromptModal';
import { FlowShotCard } from './components/FlowShotCard';
import { FountainImportModal } from './components/FountainImportModal';
import { NewProjectModal, type ProjectModalTab } from './components/NewProjectModal';
import { ReferenceSheetPromptModal } from './components/ReferenceSheetPromptModal';
import { SaveSlotsModal } from './components/SaveSlotsModal';
import { SceneBreakdownBoard } from './components/SceneBreakdownBoard';
import {
  type NavigatorSceneRow,
  SceneNavigatorSidebar,
} from './components/SceneNavigatorSidebar';
import { StudioErrorBoundary } from './components/StudioErrorBoundary';

const LEGACY_COMPLETED_SHOTS_KEY = 'open_reel_flow_v2_completed_shots';

type ShotRoleFilter =
  | 'ALL'
  | 'SPOKEN'
  | 'REACTIONS'
  | 'MASTERS'
  | 'INSERTS_CUTAWAYS';

function getProgressWidthClass(completed: number, total: number): string {
  if (total <= 0 || completed <= 0) return 'w-0';
  if (completed >= total) return 'w-full';
  const ratio = completed / total;
  if (ratio < 0.15) return 'w-1/12';
  if (ratio < 0.3) return 'w-1/4';
  if (ratio < 0.45) return 'w-2/5';
  if (ratio < 0.6) return 'w-1/2';
  if (ratio < 0.75) return 'w-2/3';
  if (ratio < 0.9) return 'w-4/5';
  return 'w-11/12';
}

function triggerBrowserDownload(
  filename: string,
  payload: string | Uint8Array,
  mimeType: string,
): void {
  const blob =
    typeof payload === 'string'
      ? new Blob([payload], { type: mimeType })
      : new Blob([Uint8Array.from(payload)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readLegacyCompletedShotsOnce(): Record<string, boolean> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(LEGACY_COMPLETED_SHOTS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const safeMap: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        key !== '__proto__' &&
        key !== 'constructor' &&
        key !== 'prototype' &&
        /^SC\d{3}_SHOT\d{2,3}$/.test(key) &&
        val === true
      ) {
        safeMap[key] = true;
      }
    }
    return safeMap;
  } catch {
    return {};
  }
}

export function App(): React.ReactElement {
  const [projects, setProjects] = useState<ProjectPack[]>(() => [
    buildDefaultGoldStandardProjectPack({
      sceneShotOverrides: loadDirectorOverridesFromStorage(),
      completedShotIds: readLegacyCompletedShotsOnce(),
    }),
  ]);
  const [activeProjectId, setActiveProjectId] = useState<string>(DEFAULT_GOLD_STANDARD_PROJECT_ID);
  const [selectedSceneNumber, setSelectedSceneNumber] = useState<number>(1);
  const [flowMode, setFlowMode] = useState<FlowGenerationMode>('OMNI_FLASH_15S_720P');
  const hostFlags = useMemo(() => parseCraftHostUrlFlags(), []);
  const isNativeDesktopHost = hostFlags.hostMode === 'native_webview';

  const [craftSettings, setCraftSettings] = useState<CraftSettingsDocument>(() =>
    buildDefaultCraftSettings(),
  );
  const [craftLoadReport, setCraftLoadReport] = useState<CraftSettingsLoadReport>(() => ({
    status: 'default_initialized',
    recoveredFromBak: false,
    repairedSections: [],
    portableMode: detectPortableMode(),
    storageBackend: 'indexeddb',
    configPathHint: 'IndexedDB://google_flow_film_studio_v2_2/studio_settings',
    message: null,
  }));
  const [hasHydratedIndexedDb, setHasHydratedIndexedDb] = useState<boolean>(false);
  const [blobCacheVersion, setBlobCacheVersion] = useState<number>(0);
  const [activeNleSuite, setActiveNleSuite] = useState<EditorialNleSuiteId>('adobe_premiere');

  // Filters & transient feedback banners
  const [shotRoleFilter, setShotRoleFilter] = useState<ShotRoleFilter>('ALL');
  const [shotSearchQuery, setShotSearchQuery] = useState<string>('');
  const [showRemainingOnly, setShowRemainingOnly] = useState<boolean>(false);
  const [compactRenderedShots, setCompactRenderedShots] = useState<boolean>(false);
  const [copiedCombinedScene, setCopiedCombinedScene] = useState<boolean>(false);
  const [studioStatusBanner, setStudioStatusBanner] = useState<string | null>(null);
  const [crashRecoveryBanner, setCrashRecoveryBanner] = useState<string | null>(null);
  const [lastAutoSaveTimeLabel, setLastAutoSaveTimeLabel] = useState<string>('Auto-Save Ready');

  // Session guard & Photoshop-style Auto-Save / Undo History Journal
  const sessionIdRef = useRef<string>(createSessionId());
  const sessionStartedIsoRef = useRef<string>(new Date().toISOString());
  const lastActionLabelRef = useRef<string>('Session Opened');
  const [historyJournal, setHistoryJournal] = useState<CraftHistoryJournalState>(() =>
    createHistoryJournalFromSnapshot(
      {
        schemaVersion: '2.2.0',
        activeProjectId: DEFAULT_GOLD_STANDARD_PROJECT_ID,
        selectedSceneNumber: 1,
        flowMode: 'OMNI_FLASH_15S_720P',
        projects,
        savedAtIso: new Date().toISOString(),
      },
      'Session Opened',
    ),
  );

  // Craft Shell & Studio Modals
  const [isBackstageOpen, setIsBackstageOpen] = useState<boolean>(false);
  const [backstageInitialSection, setBackstageInitialSection] =
    useState<CraftBackstageSection>('HOME');
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState<boolean>(false);
  const [isActionsPaletteOpen, setIsActionsPaletteOpen] = useState<boolean>(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState<boolean>(false);
  const [isFountainModalOpen, setIsFountainModalOpen] = useState<boolean>(false);
  const [projectModalState, setProjectModalState] = useState<{
    isOpen: boolean;
    tab: ProjectModalTab;
  }>({ isOpen: false, tab: 'NEW_PROJECT' });
  const [isAddShotModalOpen, setIsAddShotModalOpen] = useState<boolean>(false);
  const [refPromptModalState, setRefPromptModalState] = useState<{
    isOpen: boolean;
    mode: 'character' | 'scene';
    targetKey?: string;
  }>({ isOpen: false, mode: 'character' });
  const [isSaveSlotsModalOpen, setIsSaveSlotsModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);

  // Hydrate Auto-Save workspace, History Journal, Crash Recovery & craft-settings from IndexedDB on boot
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      try {
        const [autoSnap, loadedCraft] = await Promise.all([
          loadAutoSaveSnapshot(),
          loadCraftSettingsWithReport(),
        ]);
        const recovery = await evaluateStartupSessionRecovery({
          primaryAutoSave: autoSnap,
        });
        if (cancelled) return;

        setCraftSettings(loadedCraft.settings);
        setCraftLoadReport(loadedCraft.report);
        setActiveNleSuite(loadedCraft.settings.flow_editorial.defaultNleSuite);
        if (loadedCraft.settings.general_ui.uiDensity === 'compact') {
          setCompactRenderedShots(true);
        }

        const recoveredSnap = recovery.restoredSnapshot;
        let bootProjects = projects;
        let bootProjectId = DEFAULT_GOLD_STANDARD_PROJECT_ID;
        let bootSceneNumber = 1;
        let bootFlowMode = loadedCraft.settings.flow_editorial.defaultFlowMode;

        // Unexpected exit ALWAYS restores the last known project & scene (`craft-quit` guarantee)
        if (
          recoveredSnap &&
          recoveredSnap.projects.length > 0 &&
          (recovery.wasUnexpectedExit ||
            loadedCraft.settings.general_ui.startupBehavior === 'restore_autosave')
        ) {
          bootProjects = recoveredSnap.projects;
          bootProjectId = recoveredSnap.activeProjectId;
          bootSceneNumber = recoveredSnap.selectedSceneNumber;
          bootFlowMode = recoveredSnap.flowMode;
        } else if (recoveredSnap && recoveredSnap.projects.length > 0) {
          bootProjects = recoveredSnap.projects;
        }

        setProjects(bootProjects);
        setActiveProjectId(bootProjectId);
        setSelectedSceneNumber(bootSceneNumber);
        setFlowMode(bootFlowMode);

        const bootSnapshot: StudioWorkspaceSnapshot = {
          schemaVersion: '2.2.0',
          activeProjectId: bootProjectId,
          selectedSceneNumber: bootSceneNumber,
          flowMode: bootFlowMode,
          projects: bootProjects,
          savedAtIso: new Date().toISOString(),
        };

        if (recovery.wasUnexpectedExit) {
          const fallbackNote =
            recovery.recoveredSource === 'history_journal_fallback'
              ? ' (restored from atomic Auto-Save History journal)'
              : '';
          setCrashRecoveryBanner(
            `Recovered last session after unexpected exit — reopened ${recovery.recoveredProjectTitle ?? 'last project'} (${recovery.recoveredSceneCode ?? 'SC001'}, last step: ${recovery.lastActionLabel ?? 'Auto-Save'})${fallbackNote}.`,
          );
          lastActionLabelRef.current = 'Recovered After Unexpected Exit';
        }

        let hydratedJournal: CraftHistoryJournalState;
        if (recovery.journal && recovery.journal.entries.length > 0) {
          hydratedJournal = recovery.wasUnexpectedExit
            ? pushHistorySnapshot(recovery.journal, bootSnapshot, {
                actionLabel: `Recovered Session (${recovery.recoveredSceneCode ?? 'SC001'})`,
                kind: 'recovery',
              })
            : pushHistorySnapshot(recovery.journal, bootSnapshot, {
                actionLabel: 'Session Reopened',
                kind: 'baseline',
              });
        } else {
          hydratedJournal = createHistoryJournalFromSnapshot(
            bootSnapshot,
            recovery.wasUnexpectedExit ? 'Recovered After Unexpected Exit' : 'Session Opened',
          );
        }

        setHistoryJournal(hydratedJournal);
        void savePersistedHistoryJournal(hydratedJournal);
        void markSessionActiveHeartbeat({
          sessionId: sessionIdRef.current,
          startedAtIso: sessionStartedIsoRef.current,
          snapshot: bootSnapshot,
          lastActionLabel: lastActionLabelRef.current,
        });
      } catch {
        // Keep in-memory Gold-Standard pack ready if IndexedDB is unavailable
      } finally {
        if (!cancelled) {
          setHasHydratedIndexedDb(true);
        }
      }
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeProject: ProjectPack = useMemo(
    () => projects.find((p) => p.projectId === activeProjectId) ?? projects[0],
    [projects, activeProjectId],
  );

  const totalScenesInProject = activeProject.scenes.length;
  const clampedSelectedSceneNumber = Math.max(
    1,
    Math.min(totalScenesInProject, selectedSceneNumber),
  );

  const currentWorkspaceSnapshot: StudioWorkspaceSnapshot = useMemo(
    () => ({
      schemaVersion: '2.2.0',
      activeProjectId: activeProject.projectId,
      selectedSceneNumber: clampedSelectedSceneNumber,
      flowMode,
      projects,
      savedAtIso: new Date().toISOString(),
    }),
    [activeProject.projectId, clampedSelectedSceneNumber, flowMode, projects],
  );

  const latestWorkspaceRef = useRef<StudioWorkspaceSnapshot>(currentWorkspaceSnapshot);
  latestWorkspaceRef.current = currentWorkspaceSnapshot;
  const latestJournalRef = useRef<CraftHistoryJournalState>(historyJournal);
  latestJournalRef.current = historyJournal;

  const flushWorkspaceAutoSaveNow = (
    snapshotOverride: StudioWorkspaceSnapshot,
    actionLabel?: string,
  ) => {
    if (actionLabel) {
      lastActionLabelRef.current = actionLabel;
    }
    void Promise.all([
      saveAutoSaveSnapshot(snapshotOverride),
      markSessionActiveHeartbeat({
        sessionId: sessionIdRef.current,
        startedAtIso: sessionStartedIsoRef.current,
        snapshot: snapshotOverride,
        lastActionLabel: lastActionLabelRef.current,
      }),
    ])
      .then(() => {
        setLastAutoSaveTimeLabel('Auto-saved');
      })
      .catch(() => {
        // Ignore transient IndexedDB write contention
      });
  };

  // Continuous debounced Auto-Save to IndexedDB (honoring craft-settings autoSaveDebounceMs)
  useEffect(() => {
    if (!hasHydratedIndexedDb) return;
    const timer = window.setTimeout(() => {
      flushWorkspaceAutoSaveNow(currentWorkspaceSnapshot);
    }, craftSettings.general_ui.autoSaveDebounceMs);
    return () => window.clearTimeout(timer);
  }, [
    hasHydratedIndexedDb,
    currentWorkspaceSnapshot,
    craftSettings.general_ui.autoSaveDebounceMs,
  ]);

  // `craft-quit` Session Lifecycle Guard: eager flush when tab hides, clean-exit stamp on normal unload
  useEffect(() => {
    if (!hasHydratedIndexedDb || typeof window === 'undefined') return;

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void saveAutoSaveSnapshot(latestWorkspaceRef.current);
        void savePersistedHistoryJournal(latestJournalRef.current);
        void markSessionActiveHeartbeat({
          sessionId: sessionIdRef.current,
          startedAtIso: sessionStartedIsoRef.current,
          snapshot: latestWorkspaceRef.current,
          lastActionLabel: lastActionLabelRef.current,
        });
      }
    };

    const onCleanUnload = () => {
      stampSyncCleanExitBeacon(sessionIdRef.current);
      void saveAutoSaveSnapshot(latestWorkspaceRef.current);
      void savePersistedHistoryJournal(latestJournalRef.current);
      void markSessionCleanShutdown({
        sessionId: sessionIdRef.current,
        startedAtIso: sessionStartedIsoRef.current,
        snapshot: latestWorkspaceRef.current,
        lastActionLabel: lastActionLabelRef.current,
      });
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onCleanUnload);
    window.addEventListener('beforeunload', onCleanUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onCleanUnload);
      window.removeEventListener('beforeunload', onCleanUnload);
    };
  }, [hasHydratedIndexedDb]);

  /**
   * Commits any workspace edit into React state, records a named Photoshop-style History checkpoint,
   * and triggers immediate IndexedDB Auto-Save + session heartbeat persistence.
   */
  const commitWorkspaceMutation = (params: {
    nextProjects: ProjectPack[];
    actionLabel: string;
    nextActiveProjectId?: string;
    nextSceneNumber?: number;
    nextFlowMode?: FlowGenerationMode;
    kind?: CraftHistoryEntryKind;
  }) => {
    const resolvedProjectId = params.nextActiveProjectId ?? activeProject.projectId;
    const resolvedProj =
      params.nextProjects.find((p) => p.projectId === resolvedProjectId) ?? params.nextProjects[0];
    const resolvedScene = Math.max(
      1,
      Math.min(
        resolvedProj?.scenes.length ?? 1,
        params.nextSceneNumber ?? clampedSelectedSceneNumber,
      ),
    );
    const resolvedFlowMode = params.nextFlowMode ?? flowMode;

    setProjects(params.nextProjects);
    if (params.nextActiveProjectId !== undefined) {
      setActiveProjectId(resolvedProjectId);
    }
    if (params.nextSceneNumber !== undefined) {
      setSelectedSceneNumber(resolvedScene);
    }
    if (params.nextFlowMode !== undefined) {
      setFlowMode(resolvedFlowMode);
    }

    const nextSnapshot: StudioWorkspaceSnapshot = {
      schemaVersion: '2.2.0',
      activeProjectId: resolvedProjectId,
      selectedSceneNumber: resolvedScene,
      flowMode: resolvedFlowMode,
      projects: params.nextProjects,
      savedAtIso: new Date().toISOString(),
    };

    setHistoryJournal((prev) => {
      const updated = pushHistorySnapshot(prev, nextSnapshot, {
        actionLabel: params.actionLabel,
        kind: params.kind ?? 'edit',
      });
      void savePersistedHistoryJournal(updated);
      return updated;
    });

    flushWorkspaceAutoSaveNow(nextSnapshot, params.actionLabel);
  };

  const updateActiveProject = (
    actionLabel: string,
    updater: (current: ProjectPack) => ProjectPack,
    extra?: { nextSceneNumber?: number },
  ) => {
    const nowIso = new Date().toISOString();
    const nextProjects = projects.map((p) =>
      p.projectId === activeProject.projectId ? { ...updater(p), updatedAtIso: nowIso } : p,
    );
    commitWorkspaceMutation({
      nextProjects,
      actionLabel,
      nextSceneNumber: extra?.nextSceneNumber,
    });
  };

  const handleUndo = () => {
    const { journal: nextJournal, restoredSnapshot, undoneEntry } =
      stepHistoryUndo(historyJournal);
    if (!restoredSnapshot) return;
    setHistoryJournal(nextJournal);
    void savePersistedHistoryJournal(nextJournal);
    setProjects(restoredSnapshot.projects);
    setActiveProjectId(restoredSnapshot.activeProjectId);
    setSelectedSceneNumber(restoredSnapshot.selectedSceneNumber);
    setFlowMode(restoredSnapshot.flowMode);
    const label = undoneEntry ? `Undid: ${undoneEntry.actionLabel}` : 'Undid last edit';
    setLastAutoSaveTimeLabel(label);
    flushWorkspaceAutoSaveNow(restoredSnapshot, label);
  };

  const handleRedo = () => {
    const { journal: nextJournal, restoredSnapshot, targetEntry } =
      stepHistoryRedo(historyJournal);
    if (!restoredSnapshot) return;
    setHistoryJournal(nextJournal);
    void savePersistedHistoryJournal(nextJournal);
    setProjects(restoredSnapshot.projects);
    setActiveProjectId(restoredSnapshot.activeProjectId);
    setSelectedSceneNumber(restoredSnapshot.selectedSceneNumber);
    setFlowMode(restoredSnapshot.flowMode);
    const label = targetEntry ? `Redid: ${targetEntry.actionLabel}` : 'Redid edit';
    setLastAutoSaveTimeLabel(label);
    flushWorkspaceAutoSaveNow(restoredSnapshot, label);
  };

  const handleJumpToHistoryIndex = (targetIndex: number) => {
    if (targetIndex === historyJournal.cursorIndex) return;
    const { journal: nextJournal, restoredSnapshot, targetEntry } = jumpToHistoryEntry(
      historyJournal,
      targetIndex,
    );
    if (!restoredSnapshot) return;
    setHistoryJournal(nextJournal);
    void savePersistedHistoryJournal(nextJournal);
    setProjects(restoredSnapshot.projects);
    setActiveProjectId(restoredSnapshot.activeProjectId);
    setSelectedSceneNumber(restoredSnapshot.selectedSceneNumber);
    setFlowMode(restoredSnapshot.flowMode);
    const label = targetEntry
      ? `Restored History #${String(targetIndex + 1).padStart(2, '0')}: ${targetEntry.actionLabel}`
      : 'Restored History Step';
    setStudioStatusBanner(label);
    setLastAutoSaveTimeLabel(`History #${String(targetIndex + 1).padStart(2, '0')}`);
    flushWorkspaceAutoSaveNow(restoredSnapshot, label);
  };

  const handleClearHistory = () => {
    const cleared = clearHistoryKeepCurrent(currentWorkspaceSnapshot);
    setHistoryJournal(cleared);
    void savePersistedHistoryJournal(cleared);
    setStudioStatusBanner('Cleared earlier Undo history steps (current workspace preserved).');
  };

  const anyModalOpen =
    isBackstageOpen ||
    isHistoryDrawerOpen ||
    isActionsPaletteOpen ||
    isHelpModalOpen ||
    isFountainModalOpen ||
    projectModalState.isOpen ||
    isAddShotModalOpen ||
    refPromptModalState.isOpen ||
    isSaveSlotsModalOpen ||
    isSettingsModalOpen;

  // Close all modals helper (Escape key & modal transitions)
  const closeAllStudioModals = () => {
    setIsBackstageOpen(false);
    setIsHistoryDrawerOpen(false);
    setIsActionsPaletteOpen(false);
    setIsHelpModalOpen(false);
    setIsFountainModalOpen(false);
    setProjectModalState((prev) => ({ ...prev, isOpen: false }));
    setIsAddShotModalOpen(false);
    setRefPromptModalState((prev) => ({ ...prev, isOpen: false }));
    setIsSaveSlotsModalOpen(false);
    setIsSettingsModalOpen(false);
  };

  const allRoadmaps = useMemo(() => {
    const map: Record<number, ReturnType<typeof resolveProjectSceneRoadmap>> = {};
    for (const s of activeProject.scenes) {
      map[s.sceneNumber] = resolveProjectSceneRoadmap(activeProject, s.sceneNumber);
    }
    return map;
  }, [activeProject]);

  const globalSummary = useMemo(
    () => compileProjectFlowSummary(activeProject),
    [activeProject],
  );

  const completedShotIds = activeProject.completedShotIds;
  const directorOverridesByScene = activeProject.sceneShotOverrides;
  const customBeatsByScene = activeProject.customFountainBeatsByScene;
  const fountainNoticeByScene = activeProject.fountainNoticeByScene;

  const totalCompletedAcrossFilm = useMemo(
    () => Object.values(completedShotIds).filter(Boolean).length,
    [completedShotIds],
  );

  const activeSceneSpec =
    activeProject.scenes.find((s) => s.sceneNumber === clampedSelectedSceneNumber) ??
    activeProject.scenes[0];

  const activeScenePackage = useMemo(
    () =>
      compileProjectSceneFlowPackage(activeProject, clampedSelectedSceneNumber, {
        flowMode,
      }),
    [activeProject, clampedSelectedSceneNumber, flowMode],
  );

  const activeRawCuts = activeScenePackage.rawCuts;

  const activePhysicalState = useMemo(
    () =>
      activeProject.isBuiltInGoldStandard
        ? getPhysicalSceneState(clampedSelectedSceneNumber)
        : buildProjectPhysicalSceneState(activeProject, clampedSelectedSceneNumber),
    [activeProject, clampedSelectedSceneNumber],
  );

  const activeSceneStartTc = useMemo(
    () => formatSceneStartTimecode24(clampedSelectedSceneNumber),
    [clampedSelectedSceneNumber],
  );

  const navigatorRows: NavigatorSceneRow[] = useMemo(() => {
    return activeProject.scenes.map((scene) => {
      const pad3 = String(scene.sceneNumber).padStart(3, '0');
      const cutCount = globalSummary.cutCountByScene[scene.sceneNumber] ?? 0;
      let completedCount = 0;
      for (let i = 1; i <= cutCount; i += 1) {
        const sid = `SC${pad3}_SHOT${String(i).padStart(2, '0')}`;
        if (completedShotIds[sid]) {
          completedCount += 1;
        }
      }
      const pState = activeProject.isBuiltInGoldStandard
        ? getPhysicalSceneState(scene.sceneNumber)
        : buildProjectPhysicalSceneState(activeProject, scene.sceneNumber);
      return {
        scene,
        roadmap: allRoadmaps[scene.sceneNumber],
        cutCount,
        completedShotsCount: completedCount,
        hasFountainOverride: Boolean(customBeatsByScene[scene.sceneNumber]?.length),
        hasDirectorOverride: Boolean(directorOverridesByScene[scene.sceneNumber]?.length),
        pacingMode: pState.effectivePacingMode,
      };
    });
  }, [
    activeProject,
    allRoadmaps,
    globalSummary,
    completedShotIds,
    customBeatsByScene,
    directorOverridesByScene,
  ]);

  const roleCounts = useMemo(() => {
    let spoken = 0;
    let reactions = 0;
    let masters = 0;
    let inserts = 0;
    for (const s of activeScenePackage.shots) {
      if (s.role === 'SPOKEN_SINGLE') spoken += 1;
      else if (s.role === 'LISTENER_REACTION') reactions += 1;
      else if (
        s.role === 'ESTABLISHING_MASTER' ||
        s.role === 'SPATIAL_AXIS_RESET' ||
        s.role === 'MA_CODA_HOLD'
      ) {
        masters += 1;
      } else if (
        s.role === 'TACTILE_PROP_INSERT' ||
        s.role === 'MOTIF_CUTAWAY' ||
        s.role === 'POV_SIGHTLINE' ||
        s.role === 'CRISIS_FRAGMENT'
      ) {
        inserts += 1;
      }
    }
    return { spoken, reactions, masters, inserts };
  }, [activeScenePackage.shots]);

  const filteredShotEntries = useMemo(() => {
    const q = shotSearchQuery.trim().toLowerCase();
    return activeScenePackage.shots
      .map((shot, index) => ({
        shot,
        rawCut: activeRawCuts[index] ?? activeRawCuts[0],
        index,
      }))
      .filter(({ shot }) => {
        if (showRemainingOnly && completedShotIds[shot.shotId]) {
          return false;
        }
        if (shotRoleFilter === 'SPOKEN' && shot.role !== 'SPOKEN_SINGLE') return false;
        if (shotRoleFilter === 'REACTIONS' && shot.role !== 'LISTENER_REACTION') return false;
        if (
          shotRoleFilter === 'MASTERS' &&
          shot.role !== 'ESTABLISHING_MASTER' &&
          shot.role !== 'SPATIAL_AXIS_RESET' &&
          shot.role !== 'MA_CODA_HOLD'
        ) {
          return false;
        }
        if (
          shotRoleFilter === 'INSERTS_CUTAWAYS' &&
          shot.role !== 'TACTILE_PROP_INSERT' &&
          shot.role !== 'MOTIF_CUTAWAY' &&
          shot.role !== 'POV_SIGHTLINE' &&
          shot.role !== 'CRISIS_FRAGMENT'
        ) {
          return false;
        }
        if (q) {
          const haystack = `${shot.shotId} ${shot.dailyFilename} ${shot.title} ${shot.shotPurpose} ${shot.triggerLabel} ${shot.lensMm} ${shot.allHandles.join(' ')} ${shot.flowPrompt} ${shot.voiceoverEditorialLine ?? ''}`.toLowerCase();
          return haystack.includes(q);
        }
        return true;
      });
  }, [
    activeScenePackage.shots,
    activeRawCuts,
    shotRoleFilter,
    shotSearchQuery,
    showRemainingOnly,
    completedShotIds,
  ]);

  const activeSceneCompletedCount = useMemo(
    () => activeScenePackage.shots.filter((s) => Boolean(completedShotIds[s.shotId])).length,
    [activeScenePackage.shots, completedShotIds],
  );

  // Combined Whole-Scene Prompt Text (always reflects custom added/edited shots live)
  const combinedScenePromptText = useMemo(
    () =>
      compileCombinedSceneFlowPrompt(activeScenePackage, clampedSelectedSceneNumber, {
        flowMode,
        projectTitle: activeProject.projectTitle,
      }),
    [activeScenePackage, clampedSelectedSceneNumber, flowMode, activeProject.projectTitle],
  );

  const handleCopyEntireSceneAsOnePrompt = async () => {
    try {
      await navigator.clipboard.writeText(combinedScenePromptText);
      setCopiedCombinedScene(true);
      window.setTimeout(() => setCopiedCombinedScene(false), 2000);
    } catch {
      setCopiedCombinedScene(false);
    }
  };

  const handleToggleShotComplete = (shotId: string) => {
    const willBeCompleted = !completedShotIds[shotId];
    updateActiveProject(
      willBeCompleted ? `Marked ${shotId} Rendered` : `Cleared ${shotId} Rendered`,
      (proj) => {
        const next = { ...proj.completedShotIds };
        if (next[shotId]) {
          delete next[shotId];
        } else {
          next[shotId] = true;
        }
        return { ...proj, completedShotIds: next };
      },
    );
  };

  const handleToggleAllActiveSceneRendered = () => {
    const allDone =
      activeScenePackage.shots.length > 0 &&
      activeSceneCompletedCount === activeScenePackage.shots.length;
    updateActiveProject(
      allDone
        ? `Cleared All ${activeScenePackage.sceneCode} Rendered`
        : `Marked All ${activeScenePackage.sceneCode} Cuts Rendered`,
      (proj) => {
        const next = { ...proj.completedShotIds };
        for (const s of activeScenePackage.shots) {
          if (allDone) {
            delete next[s.shotId];
          } else {
            next[s.shotId] = true;
          }
        }
        return { ...proj, completedShotIds: next };
      },
    );
  };

  // Director Markup & Custom Shot Handlers
  const handleChangeFraming = (shotIndex: number, presetId: DirectorFramingPresetId) => {
    const shotNum = String(shotIndex + 1).padStart(2, '0');
    updateActiveProject(
      `Changed Framing (${activeScenePackage.sceneCode} Shot ${shotNum} → ${presetId})`,
      (proj) => {
        const current = proj.sceneShotOverrides[clampedSelectedSceneNumber] ?? activeRawCuts;
        return {
          ...proj,
          sceneShotOverrides: {
            ...proj.sceneShotOverrides,
            [clampedSelectedSceneNumber]: changeDirectorShotFraming(
              clampedSelectedSceneNumber,
              current,
              shotIndex,
              presetId,
            ),
          },
        };
      },
    );
  };

  const handleSplitBeat = (shotIndex: number) => {
    const shotNum = String(shotIndex + 1).padStart(2, '0');
    updateActiveProject(
      `Split Beat (${activeScenePackage.sceneCode} Shot ${shotNum})`,
      (proj) => {
        const current = proj.sceneShotOverrides[clampedSelectedSceneNumber] ?? activeRawCuts;
        return {
          ...proj,
          sceneShotOverrides: {
            ...proj.sceneShotOverrides,
            [clampedSelectedSceneNumber]: splitDirectorShotBeat(
              clampedSelectedSceneNumber,
              current,
              shotIndex,
            ),
          },
        };
      },
    );
  };

  const handleEditShot = (shotIndex: number, patch: EditDirectorShotPatch) => {
    const shotNum = String(shotIndex + 1).padStart(2, '0');
    updateActiveProject(
      `Edited Shot ${shotNum} (${activeScenePackage.sceneCode})`,
      (proj) => {
        const current = proj.sceneShotOverrides[clampedSelectedSceneNumber] ?? activeRawCuts;
        return {
          ...proj,
          sceneShotOverrides: {
            ...proj.sceneShotOverrides,
            [clampedSelectedSceneNumber]: editDirectorShotActionAndAudio(
              clampedSelectedSceneNumber,
              current,
              shotIndex,
              patch,
            ),
          },
        };
      },
    );
  };

  const handleInsertShotBelow = (
    afterShotIndex: number,
    params: InsertDirectorShotParams,
  ) => {
    const shotNum = String(afterShotIndex + 1).padStart(2, '0');
    updateActiveProject(
      `Inserted Shot Below ${activeScenePackage.sceneCode} Shot ${shotNum}`,
      (proj) => {
        const current = proj.sceneShotOverrides[clampedSelectedSceneNumber] ?? activeRawCuts;
        return {
          ...proj,
          sceneShotOverrides: {
            ...proj.sceneShotOverrides,
            [clampedSelectedSceneNumber]: insertDirectorShotBelow(
              clampedSelectedSceneNumber,
              current,
              afterShotIndex,
              {
                ...params,
                editorialLens: activeScenePackage.editorialLens,
                pacingMode: activeScenePackage.scenePacingMode,
              },
            ),
          },
        };
      },
    );
    setShotRoleFilter('ALL');
  };

  const handleAppendShotToScene = (params: InsertDirectorShotParams) => {
    const nextShotNum = String(activeScenePackage.totalCuts + 1).padStart(2, '0');
    updateActiveProject(
      `Appended Shot ${nextShotNum} to ${activeScenePackage.sceneCode}`,
      (proj) => {
        const current = proj.sceneShotOverrides[clampedSelectedSceneNumber] ?? activeRawCuts;
        const appended = appendDirectorShotToScene(clampedSelectedSceneNumber, current, params);
        return {
          ...proj,
          sceneShotOverrides: {
            ...proj.sceneShotOverrides,
            [clampedSelectedSceneNumber]: appended,
          },
        };
      },
    );
    setShotRoleFilter('ALL');
    setStudioStatusBanner(
      `Appended Shot ${nextShotNum} to ${activeScenePackage.sceneCode}. Combined Scene Prompt & Premiere XML updated.`,
    );
  };

  const handleMoveShot = (shotIndex: number, direction: 'UP' | 'DOWN') => {
    const shotNum = String(shotIndex + 1).padStart(2, '0');
    updateActiveProject(
      `Moved ${activeScenePackage.sceneCode} Shot ${shotNum} ${direction === 'UP' ? 'Up' : 'Down'}`,
      (proj) => {
        const current = proj.sceneShotOverrides[clampedSelectedSceneNumber] ?? activeRawCuts;
        return {
          ...proj,
          sceneShotOverrides: {
            ...proj.sceneShotOverrides,
            [clampedSelectedSceneNumber]: moveDirectorShot(
              clampedSelectedSceneNumber,
              current,
              shotIndex,
              direction,
            ),
          },
        };
      },
    );
  };

  const handleDeleteShot = (shotIndex: number) => {
    const shotNum = String(shotIndex + 1).padStart(2, '0');
    updateActiveProject(
      `Deleted ${activeScenePackage.sceneCode} Shot ${shotNum}`,
      (proj) => {
        const current = proj.sceneShotOverrides[clampedSelectedSceneNumber] ?? activeRawCuts;
        return {
          ...proj,
          sceneShotOverrides: {
            ...proj.sceneShotOverrides,
            [clampedSelectedSceneNumber]: deleteDirectorShot(
              clampedSelectedSceneNumber,
              current,
              shotIndex,
            ),
          },
        };
      },
    );
  };

  const handleResetDirectorOverridesForScene = (sceneNum: number) => {
    const scCode = `SC${String(sceneNum).padStart(3, '0')}`;
    updateActiveProject(`Reset ${scCode} to Auto-Breakdown`, (proj) => ({
      ...proj,
      sceneShotOverrides: resetSceneDirectorOverrides(proj.sceneShotOverrides, sceneNum),
    }));
  };

  const handleApplyFountainBeats = (
    targetSceneNumber: number,
    beats: ScriptBeatSpec[],
    sourceLabel: string,
  ) => {
    const scCode = `SC${String(targetSceneNumber).padStart(3, '0')}`;
    updateActiveProject(
      `Applied .fountain Beats (${scCode})`,
      (proj) => ({
        ...proj,
        customFountainBeatsByScene: {
          ...proj.customFountainBeatsByScene,
          [targetSceneNumber]: beats,
        },
        sceneShotOverrides: resetSceneDirectorOverrides(proj.sceneShotOverrides, targetSceneNumber),
        fountainNoticeByScene: {
          ...proj.fountainNoticeByScene,
          [targetSceneNumber]: `Imported .fountain screenplay beats (${beats.length} beats from ${sourceLabel}) applied to SC ${String(targetSceneNumber).padStart(3, '0')}.`,
        },
      }),
      { nextSceneNumber: targetSceneNumber },
    );
    setShotRoleFilter('ALL');
    setShotSearchQuery('');
  };

  const handleResetFountainForScene = (sceneNum: number) => {
    const scCode = `SC${String(sceneNum).padStart(3, '0')}`;
    updateActiveProject(`Restored Canonical Beats (${scCode})`, (proj) => {
      const nextBeats = { ...proj.customFountainBeatsByScene };
      const nextNotices = { ...proj.fountainNoticeByScene };
      delete nextBeats[sceneNum];
      delete nextNotices[sceneNum];
      return {
        ...proj,
        customFountainBeatsByScene: nextBeats,
        fountainNoticeByScene: nextNotices,
      };
    });
  };

  const handleDownloadMasterAssemblySuite = (suiteOverride?: EditorialNleSuiteId) => {
    const suite = suiteOverride ?? activeNleSuite;
    const allPackages = activeProject.scenes.map((s) =>
      compileProjectSceneFlowPackage(activeProject, s.sceneNumber, {
        flowMode,
      }),
    );
    const slug = activeProject.projectTitle.replace(/[^A-Za-z0-9_-]+/g, '_');
    const masterModel = buildMasterCompositionModel(allPackages, activeProject.projectTitle);

    if (suite === 'apple_fcpxml') {
      triggerBrowserDownload(
        `${slug}_ALL_${activeProject.scenes.length}_SCENES_Apple_FinalCutPro_24fps.fcpxml`,
        exportCompositionToAppleFcpxml(masterModel),
        'application/xml;charset=utf-8',
      );
      return;
    }
    if (suite === 'craft_otio') {
      triggerBrowserDownload(
        `${slug}_ALL_${activeProject.scenes.length}_SCENES_Craft_Interchange_24fps.otio`,
        exportCompositionToCraftOtio(masterModel),
        'application/json;charset=utf-8',
      );
      return;
    }
    const masterXml = buildMasterAssemblyPremiereXml(allPackages, activeProject.projectTitle);
    triggerBrowserDownload(
      `${slug}_ALL_${activeProject.scenes.length}_SCENES_Master_Assembly_24fps.xml`,
      masterXml,
      'application/xml;charset=utf-8',
    );
  };

  const handleDownloadActiveSceneSuite = (suiteOverride?: EditorialNleSuiteId) => {
    const suite = suiteOverride ?? activeNleSuite;
    const sceneModel = buildSceneCompositionModel(activeScenePackage, activeProject.projectTitle);
    if (suite === 'apple_fcpxml') {
      triggerBrowserDownload(
        `${activeScenePackage.sceneCode}_Apple_FinalCutPro_24fps.fcpxml`,
        exportCompositionToAppleFcpxml(sceneModel),
        'application/xml;charset=utf-8',
      );
      return;
    }
    if (suite === 'craft_otio') {
      triggerBrowserDownload(
        `${activeScenePackage.sceneCode}_Craft_Interchange_24fps.otio`,
        exportCompositionToCraftOtio(sceneModel),
        'application/json;charset=utf-8',
      );
      return;
    }
    triggerBrowserDownload(
      `${activeScenePackage.sceneCode}_Premiere_Dailies_24fps.xml`,
      exportCompositionToAdobePremiereXml(sceneModel),
      'application/xml;charset=utf-8',
    );
  };

  const handleDownloadAllEditorialBundle = () => {
    const sceneModel = buildSceneCompositionModel(activeScenePackage, activeProject.projectTitle);
    const files = buildAllEditorialFormatsFileEntries(sceneModel, activeScenePackage.sceneCode);
    const zipBytes = buildFlowIngredientsZip(files);
    triggerBrowserDownload(
      `${activeScenePackage.sceneCode}_All_Editorial_Formats_24fps.zip`,
      zipBytes,
      'application/zip',
    );
    setStudioStatusBanner(
      `Exported ${activeScenePackage.sceneCode} Cross-Suite Editorial Bundle (.xml, .fcpxml, .otio, .edl, .ale).`,
    );
  };

  const handleLoadWorkspaceSnapshot = (snapshot: StudioWorkspaceSnapshot, sourceLabel: string) => {
    setStudioStatusBanner(`Loaded workspace checkpoint from ${sourceLabel}.`);
    commitWorkspaceMutation({
      nextProjects: snapshot.projects,
      nextActiveProjectId: snapshot.activeProjectId,
      nextSceneNumber: snapshot.selectedSceneNumber,
      nextFlowMode: snapshot.flowMode,
      actionLabel: `Loaded Checkpoint (${sourceLabel})`,
      kind: 'autosave_checkpoint',
    });
  };

  const handleUpdateCraftSettings = async (next: CraftSettingsDocument) => {
    const { settings: optimisticValidated } = validateAndRepairCraftSettings(next);
    setCraftSettings(optimisticValidated);
    setActiveNleSuite(optimisticValidated.flow_editorial.defaultNleSuite);
    setCompactRenderedShots(optimisticValidated.general_ui.uiDensity === 'compact');
    const persisted = await saveCraftSettingsAtomically(optimisticValidated);
    setCraftSettings(persisted);
    setActiveNleSuite(persisted.flow_editorial.defaultNleSuite);
    setCompactRenderedShots(persisted.general_ui.uiDensity === 'compact');
  };

  const handleExportFullBackup = async () => {
    const backupIso = new Date().toISOString();
    const jsonText = await exportFullStudioBackupJson({
      currentWorkspace: currentWorkspaceSnapshot,
      preferences: {
        pdfRenderScale: craftSettings.pdf_memory.pdfRenderScale,
        sequentialLowMemoryPdfMode: craftSettings.pdf_memory.sequentialLowMemoryPdfMode,
        lastFullBackupIso: backupIso,
      },
    });
    const dateStamp = backupIso.slice(0, 10);
    triggerBrowserDownload(
      `Google_Flow_Studio_Full_Backup_${dateStamp}.json`,
      jsonText,
      'application/json;charset=utf-8',
    );
    await handleUpdateCraftSettings({
      ...craftSettings,
      general_ui: {
        ...craftSettings.general_ui,
        lastFullBackupIso: backupIso,
      },
    });
    setStudioStatusBanner('Exported portable Full Studio Backup (.json).');
  };

  const handleImportBackupOrPackJson = async (rawJson: string, filename: string) => {
    const parsed: unknown = JSON.parse(rawJson);
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as { format?: string }).format === 'GOOGLE_FLOW_FULL_STUDIO_BACKUP_V2_2'
    ) {
      const { restoredWorkspace, restoredSlotsCount } = await restoreFullStudioBackupJson(rawJson);
      handleLoadWorkspaceSnapshot(
        restoredWorkspace,
        `${filename} (${restoredWorkspace.projects.length} projects, ${restoredSlotsCount} Save Slots)`,
      );
      return;
    }
    const { saveName, snapshot } = parseImportedSaveSlotJson(rawJson);
    handleLoadWorkspaceSnapshot(snapshot, `${saveName} (${filename})`);
  };

  const executeCraftCommand = (commandId: CraftCommandId) => {
    switch (commandId) {
      case 'file.backstage':
        closeAllStudioModals();
        setBackstageInitialSection('HOME');
        setIsBackstageOpen(true);
        break;
      case 'file.newProject':
        closeAllStudioModals();
        setProjectModalState({ isOpen: true, tab: 'NEW_PROJECT' });
        break;
      case 'file.commitScript':
        closeAllStudioModals();
        setProjectModalState({ isOpen: true, tab: 'COMMIT_DIFF' });
        break;
      case 'file.importFountainScene':
        closeAllStudioModals();
        setIsFountainModalOpen(true);
        break;
      case 'file.saveSlots':
        closeAllStudioModals();
        setIsSaveSlotsModalOpen(true);
        break;
      case 'file.exportBackup':
        void handleExportFullBackup();
        break;
      case 'file.exportPremiereXml':
      case 'export.adobeXml':
        triggerBrowserDownload(
          `${activeScenePackage.sceneCode}_Premiere_Dailies_24fps.xml`,
          buildScenePremiereDailiesXml(activeScenePackage),
          'application/xml;charset=utf-8',
        );
        break;
      case 'file.exportMasterAssemblyXml':
      case 'export.adobeMasterXml':
        handleDownloadMasterAssemblySuite('adobe_premiere');
        break;
      case 'export.appleFcpxml':
        handleDownloadActiveSceneSuite('apple_fcpxml');
        break;
      case 'export.appleMasterFcpxml':
        handleDownloadMasterAssemblySuite('apple_fcpxml');
        break;
      case 'export.craftOtio':
        handleDownloadActiveSceneSuite('craft_otio');
        break;
      case 'export.craftMasterOtio':
        handleDownloadMasterAssemblySuite('craft_otio');
        break;
      case 'export.edl':
        triggerBrowserDownload(
          `${activeScenePackage.sceneCode}_Timeline_24fps.edl`,
          exportCompositionToCmx3600Edl(
            buildSceneCompositionModel(activeScenePackage, activeProject.projectTitle),
          ),
          'text/plain;charset=utf-8',
        );
        break;
      case 'export.ale':
        triggerBrowserDownload(
          `${activeScenePackage.sceneCode}_BinMetadata.ale`,
          exportCompositionToAvidAle(
            buildSceneCompositionModel(activeScenePackage, activeProject.projectTitle),
          ),
          'text/plain;charset=utf-8',
        );
        break;
      case 'export.allBundle':
        handleDownloadAllEditorialBundle();
        break;
      case 'edit.undo':
        handleUndo();
        break;
      case 'edit.redo':
        handleRedo();
        break;
      case 'edit.history':
        closeAllStudioModals();
        setIsHistoryDrawerOpen(true);
        break;
      case 'edit.resetSceneOverrides':
        handleResetDirectorOverridesForScene(clampedSelectedSceneNumber);
        setStudioStatusBanner(
          `Restored ${activeScenePackage.sceneCode} to deterministic 12-Trigger theatrical breakdown.`,
        );
        break;
      case 'scene.prev':
        setSelectedSceneNumber((n) => Math.max(1, n - 1));
        setShotSearchQuery('');
        break;
      case 'scene.next':
        setSelectedSceneNumber((n) => Math.min(totalScenesInProject, n + 1));
        setShotSearchQuery('');
        break;
      case 'scene.search': {
        const searchEl = document.getElementById(
          'scene-navigator-search',
        ) as HTMLInputElement | null;
        if (searchEl && searchEl.offsetParent !== null) {
          searchEl.focus();
        }
        break;
      }
      case 'scene.copyCombinedPrompt':
        void handleCopyEntireSceneAsOnePrompt();
        break;
      case 'scene.addShot':
        closeAllStudioModals();
        setIsAddShotModalOpen(true);
        break;
      case 'scene.exportMarkdown':
        triggerBrowserDownload(
          `${activeScenePackage.sceneCode}_Flow_Prompt_Pack.md`,
          exportSceneFlowMarkdown(activeScenePackage),
          'text/markdown;charset=utf-8',
        );
        break;
      case 'scene.exportJson':
        triggerBrowserDownload(
          `${activeScenePackage.sceneCode}_Flow_Prompt_Pack.json`,
          exportSceneFlowJson(activeScenePackage),
          'application/json;charset=utf-8',
        );
        break;
      case 'ingredients.upload': {
        closeAllStudioModals();
        const uploadEl = document.getElementById(
          'batch-ingredients-upload',
        ) as HTMLInputElement | null;
        uploadEl?.click();
        break;
      }
      case 'ingredients.charPromptCode':
        closeAllStudioModals();
        setRefPromptModalState({ isOpen: true, mode: 'character' });
        break;
      case 'ingredients.scenePromptCode':
        closeAllStudioModals();
        setRefPromptModalState({ isOpen: true, mode: 'scene' });
        break;
      case 'view.toggleOmniVeo':
        setFlowMode((cur) =>
          cur === 'OMNI_FLASH_15S_720P' ? 'VEO_31_8S_EXTEND' : 'OMNI_FLASH_15S_720P',
        );
        break;
      case 'view.toggleRemainingShots':
        setShowRemainingOnly((v) => !v);
        break;
      case 'view.toggleCompactRendered':
        setCompactRenderedShots((v) => !v);
        break;
      case 'app.actionsPalette':
        setIsActionsPaletteOpen((open) => !open);
        break;
      case 'app.settings':
        closeAllStudioModals();
        setIsSettingsModalOpen(true);
        break;
      case 'app.downloadsUpdates':
        closeAllStudioModals();
        setBackstageInitialSection('DOWNLOADS_UPDATES');
        setIsBackstageOpen(true);
        break;
      case 'app.help':
        closeAllStudioModals();
        setIsHelpModalOpen(true);
        break;
    }
  };

  // Global `craft-keymap` keyboard listener (`Mod+K`, `Mod+,`, `Mod+S`, `Mod+Z`, `Mod+Shift+Z`, `F1`, `[`, `]`, `/`, `Alt+*`, `Escape`)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && anyModalOpen) {
        e.preventDefault();
        closeAllStudioModals();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditableTarget = Boolean(
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable,
      );

      const matchedCmd = matchKeyboardEventToCraftCommand(e, {
        isNativeDesktopHost,
        isEditableTarget,
      });
      if (!matchedCmd) return;

      // Global palette/settings/help/save chords work anywhere; Undo/Redo also work inside History Drawer
      const isGlobalModalChord =
        matchedCmd === 'app.actionsPalette' ||
        matchedCmd === 'app.settings' ||
        matchedCmd === 'app.help' ||
        matchedCmd === 'file.saveSlots' ||
        (isHistoryDrawerOpen &&
          (matchedCmd === 'edit.undo' || matchedCmd === 'edit.redo'));

      if (anyModalOpen && !isGlobalModalChord) return;

      e.preventDefault();
      executeCraftCommand(matchedCmd);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Mount `window.flowcraft` (`craft-web-api` / `craft-web-host` JSON & `?host=parent` bridge)
  useEffect(() => {
    const activeModal: CraftUiInspectSnapshot['activeModal'] = isBackstageOpen
      ? 'backstage'
      : isHistoryDrawerOpen
        ? 'history_drawer'
        : isActionsPaletteOpen
          ? 'actions_palette'
          : isSettingsModalOpen
            ? 'settings'
            : isHelpModalOpen
              ? 'help'
              : projectModalState.isOpen
                ? projectModalState.tab === 'COMMIT_DIFF'
                  ? 'commit_script'
                  : 'new_project'
                : isSaveSlotsModalOpen
                  ? 'save_slots'
                  : isAddShotModalOpen
                    ? 'add_shot'
                    : refPromptModalState.isOpen
                      ? 'ref_sheet_prompt'
                      : isFountainModalOpen
                        ? 'fountain_scene'
                        : 'none';

    return mountFlowCraftWebApiOnWindow({
      hostFlags,
      onExecuteCommand: (cmdId) => {
        executeCraftCommand(cmdId);
      },
      getDocInspect: () => ({
        appId: 'google-flow-feature-film-studio',
        version: '2.2.0',
        projectId: activeProject.projectId,
        projectTitle: activeProject.projectTitle,
        isBuiltInGoldStandard: Boolean(activeProject.isBuiltInGoldStandard),
        totalScenes: activeProject.scenes.length,
        selectedSceneNumber: clampedSelectedSceneNumber,
        selectedSceneCode: activeScenePackage.sceneCode,
        selectedSceneSlugline: activeScenePackage.slugline,
        selectedSceneCuts: activeScenePackage.totalCuts,
        totalFilmCuts: globalSummary.totalFilmCuts,
        flowMode,
      }),
      getUiInspect: () => ({
        chromeMode: hostFlags.chromeMode,
        hostMode: hostFlags.hostMode,
        portableMode: craftLoadReport.portableMode || hostFlags.portableFlag,
        backstageOpen: isBackstageOpen,
        actionsPaletteOpen: isActionsPaletteOpen,
        activeModal,
        settingsLoadStatus: craftLoadReport.status,
      }),
      getHistoryInspect: () => ({
        cursorIndex: historyJournal.cursorIndex,
        totalEntries: historyJournal.entries.length,
        canUndo: canUndoHistory(historyJournal),
        canRedo: canRedoHistory(historyJournal),
        entries: historyJournal.entries.map((entry, index) => ({
          index,
          entryId: entry.entryId,
          kind: entry.kind,
          actionLabel: entry.actionLabel,
          projectTitle: entry.projectTitle,
          sceneCode: entry.sceneCode,
          createdAtIso: entry.createdAtIso,
        })),
      }),
      onPrepareQuit: async () => {
        stampSyncCleanExitBeacon(sessionIdRef.current);
        await Promise.all([
          saveAutoSaveSnapshot(latestWorkspaceRef.current),
          savePersistedHistoryJournal(latestJournalRef.current),
          markSessionCleanShutdown({
            sessionId: sessionIdRef.current,
            startedAtIso: sessionStartedIsoRef.current,
            snapshot: latestWorkspaceRef.current,
            lastActionLabel: lastActionLabelRef.current,
          }),
        ]);
      },
    });
  });

  const activeFountainNotice = fountainNoticeByScene[clampedSelectedSceneNumber] ?? null;
  const hasActiveDirectorOverride = Boolean(
    directorOverridesByScene[clampedSelectedSceneNumber]?.length,
  );
  const sceneProgressWidth = getProgressWidthClass(
    activeSceneCompletedCount,
    activeScenePackage.totalCuts,
  );
  const canUndo = canUndoHistory(historyJournal);
  const canRedo = canRedoHistory(historyJournal);
  const currentHistoryEntry = historyJournal.entries[historyJournal.cursorIndex] ?? null;
  const nextRedoEntry = historyJournal.entries[historyJournal.cursorIndex + 1] ?? null;

  return (
    <div
      data-hydrated={hasHydratedIndexedDb ? 'true' : 'false'}
      className="min-h-screen overflow-x-clip bg-[#090d16] text-slate-100 flex flex-col"
    >
      {/* Platform-Neutral storytold/craft-libs Application Menu Bar */}
      <CraftMenuBar
        hostFlags={hostFlags}
        activeProjectTitle={activeProject.projectTitle}
        activeSceneCode={activeScenePackage.sceneCode}
        autoSaveStatusLabel={lastAutoSaveTimeLabel}
        isBackstageOpen={isBackstageOpen}
        isHistoryOpen={isHistoryDrawerOpen}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={canUndo ? currentHistoryEntry?.actionLabel ?? null : null}
        redoLabel={canRedo ? nextRedoEntry?.actionLabel ?? null : null}
        historyStepsCount={historyJournal.entries.length}
        onExecuteCommand={executeCraftCommand}
      />

      {/* Studio Project Switcher, Git-Diff Script Updater, Save Slots, Film Telemetry & Flow Mode Sub-Toolbar */}
      <div
        className={`${
          hostFlags.hideMenuBar ? 'lg:sticky lg:top-0' : 'lg:sticky lg:top-11'
        } lg:h-12 z-20 bg-[#0d1320]/95 backdrop-blur-xs border-b border-slate-800/90 px-4 sm:px-6 py-2 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3`}
      >
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 min-w-0">
          <label htmlFor="studio-project-switcher" className="sr-only">
            Active Film Project
          </label>
          <select
            id="studio-project-switcher"
            aria-label="Active Film Project"
            value={activeProject.projectId}
            onChange={(e) => {
              const nextProjectId = e.target.value;
              const targetProj = projects.find((p) => p.projectId === nextProjectId);
              setShotRoleFilter('ALL');
              setShotSearchQuery('');
              commitWorkspaceMutation({
                nextProjects: projects,
                nextActiveProjectId: nextProjectId,
                nextSceneNumber: 1,
                actionLabel: `Switched Project (${targetProj?.projectTitle ?? nextProjectId})`,
              });
            }}
            className="max-w-[230px] sm:max-w-[280px] rounded-lg border border-slate-700/90 bg-slate-950/90 px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:border-indigo-500 focus:outline-none truncate"
          >
            {projects.map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.projectTitle} ({p.scenes.length} Scenes
                {p.isBuiltInGoldStandard ? ' — Gold-Standard' : ''})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setProjectModalState({ isOpen: true, tab: 'NEW_PROJECT' })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FilePlus2 aria-hidden="true" className="w-3.5 h-3.5" />
            <span>+ New Film Project</span>
          </button>

          <button
            type="button"
            onClick={() => setProjectModalState({ isOpen: true, tab: 'COMMIT_DIFF' })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <GitCommitHorizontal aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
            <span>Update Script</span>
          </button>

          <button
            type="button"
            onClick={() => setIsSaveSlotsModalOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FolderArchive aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Save / Load</span>
          </button>

          <button
            type="button"
            onClick={() => setIsFountainModalOpen(true)}
            className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900/90 hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileText aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Scene .fountain</span>
          </button>

          <div
            data-testid="global-film-telemetry"
            className="hidden 2xl:flex items-center gap-2 pl-2 text-xs text-slate-300 tabular-nums whitespace-nowrap"
          >
            <span className="font-semibold text-slate-100">
              {globalSummary.totalScenes} Scenes
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-semibold text-indigo-300">
              {globalSummary.totalFilmCuts.toLocaleString()} Total Cuts
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>Avg {globalSummary.averageCutsPerScene.toFixed(1)}/Scene</span>
            {totalCompletedAcrossFilm > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="font-medium text-emerald-300">
                  {totalCompletedAcrossFilm.toLocaleString()} Rendered
                </span>
              </>
            )}
          </div>
        </div>

        <div
          role="group"
          aria-label="Google Flow video model mode"
          className="w-full sm:w-auto shrink-0 grid grid-cols-2 sm:flex items-center gap-1 p-1 bg-slate-950/90 border border-slate-800 rounded-lg max-w-full"
        >
          <button
            type="button"
            onClick={() => setFlowMode('OMNI_FLASH_15S_720P')}
            className={`inline-flex items-center justify-center px-2.5 sm:px-3 py-1.5 sm:py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap min-w-0 truncate ${
              flowMode === 'OMNI_FLASH_15S_720P'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Omni Flash 1.2 · 15s · 720p Dailies
          </button>
          <button
            type="button"
            onClick={() => setFlowMode('VEO_31_8S_EXTEND')}
            className={`inline-flex items-center justify-center px-2.5 sm:px-3 py-1.5 sm:py-1 text-[11px] sm:text-xs font-medium rounded-md transition-colors whitespace-nowrap min-w-0 truncate ${
              flowMode === 'VEO_31_8S_EXTEND'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Veo 3.1 · 8s + Extend
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Left Scene Navigator + Right Active Scene Canvas */}
      <div id="top" className="flex-1 flex flex-col lg:flex-row min-w-0 max-w-full">
        <SceneNavigatorSidebar
          rows={navigatorRows}
          selectedSceneNumber={clampedSelectedSceneNumber}
          onSelectScene={(num) => {
            setSelectedSceneNumber(num);
            setShotRoleFilter('ALL');
            setShotSearchQuery('');
          }}
        />

        <main className="flex-1 min-w-0 max-w-full p-4 sm:p-6 lg:p-8 space-y-6 lg:max-w-6xl">
          {/* Unexpected-Quit / Crash Recovery Banner (craft-quit + craft-atomic) */}
          {crashRecoveryBanner && (
            <div
              role="status"
              data-testid="craft-crash-recovery-banner"
              className="px-4 py-3 bg-[#10182a] border border-indigo-400/45 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-slate-100"
            >
              <span className="font-medium">{crashRecoveryBanner}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsHistoryDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-indigo-200 hover:text-white bg-indigo-500/20 border border-indigo-400/35 rounded-md whitespace-nowrap shrink-0"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>View Auto-Save History</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCrashRecoveryBanner(null)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-700 rounded-md whitespace-nowrap shrink-0"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Atomic .bak Damaged-Settings Recovery Banner (craft-settings LoadReport) */}
          {craftLoadReport.message && (
            <div
              role="alert"
              data-testid="craft-settings-recovery-banner"
              className="px-4 py-3 bg-amber-950/45 border border-amber-400/45 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100"
            >
              <span>
                <strong className="font-semibold">Settings Recovery ({craftLoadReport.status}):</strong>{' '}
                {craftLoadReport.message}
              </span>
              <button
                type="button"
                onClick={() =>
                  setCraftLoadReport((prev) => ({
                    ...prev,
                    message: null,
                  }))
                }
                className="px-2.5 py-1 text-xs font-medium text-amber-100 hover:text-white bg-amber-900/60 border border-amber-500/40 rounded-md whitespace-nowrap shrink-0"
              >
                Acknowledge
              </button>
            </div>
          )}

          {/* Studio Commit / Save / Project Action Feedback Banner */}
          {studioStatusBanner && (
            <div
              role="status"
              data-testid="studio-status-banner"
              className="px-4 py-3 bg-[#0f1624] border border-amber-400/35 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-slate-100"
            >
              <span className="font-medium">{studioStatusBanner}</span>
              <button
                type="button"
                onClick={() => setStudioStatusBanner(null)}
                className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-700 rounded-md whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Persistent .fountain Screenplay Import Notice Banner */}
          {activeFountainNotice && (
            <div
              role="status"
              data-testid="fountain-imported-notice"
              className="px-4 py-3 bg-indigo-950/50 border border-indigo-500/35 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-indigo-100"
            >
              <span className="font-medium">{activeFountainNotice}</span>
              {customBeatsByScene[clampedSelectedSceneNumber] && (
                <button
                  type="button"
                  onClick={() => handleResetFountainForScene(clampedSelectedSceneNumber)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-200 bg-slate-900/90 border border-indigo-500/35 hover:bg-indigo-500/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Restore Canonical Scene Beats</span>
                </button>
              )}
            </div>
          )}

          {/* Active Director Markup Override Status & 1-Click Reset Banner */}
          {hasActiveDirectorOverride && (
            <div
              role="status"
              data-testid="director-override-notice"
              className="px-4 py-3 bg-[#0f1624] border border-indigo-500/40 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200"
            >
              <div>
                <span className="font-semibold text-indigo-300">
                  Custom Scene Shots Active on {activeScenePackage.sceneCode}
                </span>{' '}
                · {activeScenePackage.totalCuts} cuts persisted in IndexedDB and synced to the
                Combined Scene Prompt, Markdown, JSON, and Premiere 24fps XML.
              </div>
              <button
                type="button"
                onClick={() => handleResetDirectorOverridesForScene(clampedSelectedSceneNumber)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Reset Scene to Auto-Breakdown</span>
              </button>
            </div>
          )}

          {/* 01. At-a-Glance Visual Scene Breakdown Board & Single/Batch Ingredients Hub */}
          <StudioErrorBoundary compact boundaryTitle="Scene Breakdown & @Ingredients Hub">
            <SceneBreakdownBoard
              project={activeProject}
              scenePackage={activeScenePackage}
              pdfRenderScale={craftSettings.pdf_memory.pdfRenderScale}
              aiModelsEnabled={craftSettings.ai_flags.aiModelsEnabled}
              blobCacheVersion={blobCacheVersion}
              onProjectUpdated={(updatedProj, notice) => {
                const nextProjects = projects.map((p) =>
                  p.projectId === updatedProj.projectId ? updatedProj : p,
                );
                commitWorkspaceMutation({
                  nextProjects,
                  actionLabel: `Updated @Ingredients (${activeScenePackage.sceneCode})`,
                });
                if (notice) setStudioStatusBanner(notice);
              }}
              onBlobCacheChanged={() => setBlobCacheVersion((v) => v + 1)}
              onDownloadBytes={(filename, bytes, mime) =>
                triggerBrowserDownload(filename, bytes, mime)
              }
              onOpenReferencePromptModal={(mode, preselectedTargetKey) =>
                setRefPromptModalState({
                  isOpen: true,
                  mode: mode === 'CHARACTER' ? 'character' : 'scene',
                  targetKey: preselectedTargetKey,
                })
              }
            />
          </StudioErrorBoundary>

          {/* 02. Active Scene Editorial Header, 4-Column Ledger & 1-Click Combined Whole-Scene Prompt Bar */}
          <section
            id="section-exports"
            aria-labelledby="active-scene-heading"
            className="scroll-mt-28 bg-[#0f1624] border border-slate-800/90 rounded-xl overflow-hidden"
          >
            <div className="p-4 sm:p-6 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
                <div className="space-y-1.5 min-w-0 flex-1">
                  {/* Unboxed Editorial Kicker (Zero-Pill Discipline) */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
                    <span className="font-mono font-semibold text-indigo-300">
                      {activeScenePackage.sceneCode}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>
                      Scene {activeScenePackage.sceneNumber} of {totalScenesInProject}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>{activeScenePackage.act}</span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>{activeScenePackage.era}</span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="font-mono text-slate-300">
                      {activeScenePackage.pages.startsWith('p')
                        ? activeScenePackage.pages
                        : `pp. ${activeScenePackage.pages}`}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span className="font-medium text-amber-300/90">
                      {activeScenePackage.scenePacingMode === 'CRISIS_MONTAGE'
                        ? 'Crisis Montage (1.5s–3.0s Selects)'
                        : activeScenePackage.scenePacingMode === 'CONTEMPLATIVE_HOLD'
                          ? 'Contemplative Ma Hold (6.5s–9.5s)'
                          : 'Standard Theatrical Dialogue'}
                    </span>
                  </div>

                  <h1
                    id="active-scene-heading"
                    className="font-display text-xl sm:text-2xl lg:text-[1.65rem] font-bold tracking-tight text-slate-50 text-balance break-words"
                  >
                    {activeScenePackage.slugline}
                  </h1>

                  <p className="text-sm text-slate-300 max-w-3xl">{activeScenePackage.title}</p>

                  {(activePhysicalState.incomingTransition ||
                    activePhysicalState.outgoingTransition) && (
                    <p className="text-xs text-slate-400 pt-0.5">
                      {activePhysicalState.incomingTransition && (
                        <span>
                          <span className="font-medium text-slate-200">
                            Incoming {activePhysicalState.incomingTransition.kind}
                          </span>{' '}
                          (from SC{' '}
                          {String(
                            activePhysicalState.incomingTransition.pairedSceneNumber,
                          ).padStart(3, '0')}
                          ): {activePhysicalState.incomingTransition.visualRhymeNote}
                        </span>
                      )}
                      {activePhysicalState.incomingTransition &&
                        activePhysicalState.outgoingTransition && (
                          <span className="text-slate-600"> · </span>
                        )}
                      {activePhysicalState.outgoingTransition && (
                        <span>
                          <span className="font-medium text-slate-200">
                            Outgoing {activePhysicalState.outgoingTransition.kind}
                          </span>{' '}
                          (to SC{' '}
                          {String(
                            activePhysicalState.outgoingTransition.pairedSceneNumber,
                          ).padStart(3, '0')}
                          ): {activePhysicalState.outgoingTransition.visualRhymeNote}
                        </span>
                      )}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={clampedSelectedSceneNumber <= 1}
                    onClick={() => {
                      setSelectedSceneNumber((n) => Math.max(1, n - 1));
                      setShotSearchQuery('');
                    }}
                    aria-label="Previous scene"
                    title="Previous scene (Shortcut: [)"
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-200 bg-slate-800/85 hover:bg-slate-700/90 border border-slate-700/80 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <ChevronLeft aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    disabled={clampedSelectedSceneNumber >= totalScenesInProject}
                    onClick={() => {
                      setSelectedSceneNumber((n) => Math.min(totalScenesInProject, n + 1));
                      setShotSearchQuery('');
                    }}
                    aria-label="Next scene"
                    title="Next scene (Shortcut: ])"
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] text-xs font-medium text-slate-200 bg-slate-800/85 hover:bg-slate-700/90 border border-slate-700/80 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <span>Next</span>
                    <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* 4-Column Hairline Production Ledger */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/90 border-y border-slate-800/90 bg-slate-950/50">
              <div className="px-4 sm:px-5 py-3 space-y-0.5">
                <div className="text-[11px] font-medium text-slate-400">Theatrical Coverage</div>
                <div className="text-sm font-semibold text-slate-50 font-mono tabular-nums">
                  {activeScenePackage.totalCuts} Cuts ·{' '}
                  {activeScenePackage.estimatedEditorialDurationSec.toFixed(1)}s
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  {globalSummary.totalFilmCuts.toLocaleString()} total cuts across{' '}
                  {globalSummary.totalScenes} scenes
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 space-y-0.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Premiere 24fps Sequence
                </div>
                <div className="text-sm font-semibold text-amber-300 font-mono tabular-nums">
                  TC {activeSceneStartTc.timecodeString}
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  3840×2160 NDF · V1/V2 + A1/A2/A3
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 space-y-0.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Editorial Lens &amp; Continuity
                </div>
                <div className="text-sm font-semibold text-slate-50 truncate">
                  {activeScenePackage.editorialLens === 'GRAVE_OF_THE_FIREFLIES'
                    ? 'Grave of the Fireflies (Ma)'
                    : 'Juno (Sharp Dialogue)'}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {activeProject.isBuiltInGoldStandard
                    ? activeScenePackage.roadmap.freddieWatchAllowed
                      ? '10th-Birthday Wristwatch Active (SC028+)'
                      : 'Bare Watchless Left Wrist Lock'
                    : `${activeScenePackage.activeIngredientsUsed.length} Active @Ingredients`}
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-medium text-slate-400">Scene Dailies Progress</span>
                  <button
                    type="button"
                    onClick={handleToggleAllActiveSceneRendered}
                    className="font-medium text-indigo-300 hover:text-indigo-200 hover:underline whitespace-nowrap shrink-0"
                  >
                    {activeSceneCompletedCount === activeScenePackage.totalCuts
                      ? 'Clear All'
                      : 'Mark All Done'}
                  </button>
                </div>
                <div className="text-sm font-semibold text-slate-50 font-mono tabular-nums">
                  {activeSceneCompletedCount} / {activeScenePackage.totalCuts} Rendered
                </div>
                <div
                  aria-hidden="true"
                  className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden"
                >
                  <div
                    className={`h-full ${sceneProgressWidth} ${
                      activeSceneCompletedCount === activeScenePackage.totalCuts
                        ? 'bg-emerald-400'
                        : 'bg-indigo-400'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* 1-Click Combined Whole-Scene Prompt + Add Shot + Premiere XML Toolbar */}
            <div className="px-4 sm:px-6 py-3.5 space-y-2.5 bg-[#0f1624]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 max-w-full">
                  <button
                    type="button"
                    onClick={() => void handleCopyEntireSceneAsOnePrompt()}
                    title="Copy all shots in this scene to paste directly into Google Flow"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    {copiedCombinedScene ? (
                      <>
                        <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-300" />
                        <span>
                          Copied Entire Scene ({activeScenePackage.totalCuts} Shots) as One Prompt
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                        <span>Copy Entire Scene as One Prompt</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsAddShotModalOpen(true)}
                    title="Add an extra custom shot or Flow prompt to this scene"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-200 bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>+ Add Shot / Prompt</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadActiveSceneSuite()}
                    title="Import this scene's pre-trimmed 24fps timeline into your selected editorial suite"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900/80 border border-slate-700/80 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3.5 h-3.5 text-amber-300/90" />
                    <span>
                      {activeScenePackage.sceneCode}{' '}
                      {activeNleSuite === 'apple_fcpxml'
                        ? 'Apple FCPXML v1.10'
                        : activeNleSuite === 'craft_otio'
                          ? 'ArtCraft OTIO'
                          : 'Premiere 24fps XML'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadMasterAssemblySuite()}
                    title="Import the entire feature film's 24fps master sequence in your selected editorial format"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900/80 border border-slate-700/80 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3.5 h-3.5 text-amber-300/90" />
                    <span>
                      {activeNleSuite === 'apple_fcpxml'
                        ? 'Master FCPXML'
                        : activeNleSuite === 'craft_otio'
                          ? 'Master OTIO'
                          : 'Master Assembly XML'}
                    </span>
                  </button>
                </div>

                {/* Cross-Suite NLE Selector (Adobe + Apple + ArtCraft/FilmCraft) */}
                <div
                  role="group"
                  aria-label="Editorial interchange suite selector"
                  className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/90 p-1 max-w-full"
                >
                  {EDITORIAL_NLE_SUITES.map((suite) => {
                    const active = activeNleSuite === suite.id;
                    return (
                      <button
                        key={suite.id}
                        type="button"
                        onClick={() => setActiveNleSuite(suite.id)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/70'
                        }`}
                      >
                        {suite.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2 max-w-full">
                  <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                    Universal NLE interchange:
                  </span>

                  <button
                    type="button"
                    onClick={() => executeCraftCommand('export.edl')}
                    title="CMX 3600 Non-Drop Frame 24fps EDL for Premiere, Resolve, and Avid"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900/80 border border-slate-800 hover:bg-slate-800 hover:text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3 h-3 text-slate-400" />
                    <span>EDL (.edl)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => executeCraftCommand('export.ale')}
                    title="Tab-delimited Avid Log Exchange bin metadata with @Ingredients & triggers"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900/80 border border-slate-800 hover:bg-slate-800 hover:text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3 h-3 text-slate-400" />
                    <span>Avid ALE (.ale)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadAllEditorialBundle}
                    title="Download Adobe XML, Apple FCPXML v1.10, ArtCraft OTIO, CMX 3600 EDL, and Avid ALE in one ZIP"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-indigo-200 bg-indigo-500/15 border border-indigo-500/35 hover:bg-indigo-500/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3 h-3 text-indigo-300" />
                    <span>Export All Editorial Formats (.zip)</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 max-w-full">
                  <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
                    Optional offline copies:
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      triggerBrowserDownload(
                        `${activeScenePackage.sceneCode}_Combined_Scene_Prompt.txt`,
                        combinedScenePromptText,
                        'text/plain;charset=utf-8',
                      )
                    }
                    title="Optional: Save this scene's combined Google Flow prompts as a plain-text file"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900/80 border border-slate-800 hover:bg-slate-800 hover:text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
                    <span>Prompt Text (.txt)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      triggerBrowserDownload(
                        `${activeScenePackage.sceneCode}_Flow_Prompt_Pack.md`,
                        exportSceneFlowMarkdown(activeScenePackage),
                        'text/markdown;charset=utf-8',
                      )
                    }
                    title="Optional: Download a readable shot-list binder for printing, Google Docs, Notion, or GitHub"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900/80 border border-slate-800 hover:bg-slate-800 hover:text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
                    <span>Shot-List Binder (.md)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      triggerBrowserDownload(
                        `${activeScenePackage.sceneCode}_Flow_Prompt_Pack.json`,
                        exportSceneFlowJson(activeScenePackage),
                        'application/json;charset=utf-8',
                      )
                    }
                    title="Optional: Download structured machine-readable scene data for spreadsheets or custom scripts"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900/80 border border-slate-800 hover:bg-slate-800 hover:text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
                    <span>Scene Data (.json)</span>
                  </button>
                </div>
              </div>

              <p className="pt-2 border-t border-slate-800/75 text-[11px] leading-relaxed text-slate-400">
                <span className="font-semibold text-slate-300">What you actually need:</span> Use{' '}
                <span className="text-slate-200">Copy</span> to paste prompts into Google Flow and
                pick your NLE format above (
                <span className="text-slate-200">Adobe Premiere .xml</span>,{' '}
                <span className="text-slate-200">Apple Final Cut Pro .fcpxml</span>, or{' '}
                <span className="text-slate-200">ArtCraft / FilmCraft .otio</span>).{' '}
                <span className="font-semibold text-slate-300">Optional offline files:</span>{' '}
                <span className="font-mono text-slate-300">.txt</span> saves plain prompt text,{' '}
                <span className="font-mono text-slate-300">.md</span> saves a readable shot-list
                binder for printing/Docs/Notion, and{' '}
                <span className="font-mono text-slate-300">Scene Data (.json)</span> exports
                spreadsheet/script data (to back up all projects, use{' '}
                <span className="text-slate-200">File → Export Full Studio Backup</span>).
              </p>
            </div>
          </section>

          {/* 03. Shot-by-Shot 3-Thing Google Flow Deck & 1-Click Director Markup */}
          <section
            id="section-shot-deck"
            aria-labelledby="shot-deck-heading"
            className="scroll-mt-28 space-y-4"
          >
            <div className="bg-[#0f1624] border border-slate-800/90 rounded-xl p-4 sm:px-6 sm:py-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2
                    id="shot-deck-heading"
                    className="font-display text-base font-semibold text-slate-50"
                  >
                    03. Shot-by-Shot 3-Thing Google Flow Deck ({activeScenePackage.totalCuts} Cuts)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                    Showing {filteredShotEntries.length} of {activeScenePackage.totalCuts} shots ·
                    Max 1 Character + 1–2 Scene/Prop @Ingredients per shot (≤ 3 total)
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-full sm:w-60">
                    <label htmlFor="shot-deck-search" className="sr-only">
                      Filter shots in active scene
                    </label>
                    <div className="relative">
                      <Search
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      />
                      <input
                        id="shot-deck-search"
                        type="search"
                        value={shotSearchQuery}
                        onChange={(e) => setShotSearchQuery(e.target.value)}
                        placeholder="Filter shots, @Handles, lenses..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 bg-slate-950/85 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsAddShotModalOpen(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-amber-200 bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/35 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>+ Add Shot / Prompt</span>
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <div
                  role="group"
                  aria-label="Filter shots by editorial role"
                  className="flex flex-wrap items-center gap-1 p-1 bg-slate-950/90 border border-slate-800/80 rounded-lg"
                >
                  {(
                    [
                      { id: 'ALL', label: `All (${activeScenePackage.totalCuts})` },
                      { id: 'SPOKEN', label: `Spoken (${roleCounts.spoken})` },
                      { id: 'REACTIONS', label: `Reactions (${roleCounts.reactions})` },
                      { id: 'MASTERS', label: `Masters (${roleCounts.masters})` },
                      { id: 'INSERTS_CUTAWAYS', label: `Inserts & POV (${roleCounts.inserts})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setShotRoleFilter(f.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        shotRoleFilter === f.id
                          ? 'bg-indigo-600 text-white'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/70'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 cursor-pointer select-none whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={compactRenderedShots}
                      onChange={(e) => setCompactRenderedShots(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-indigo-500 focus:ring-indigo-500"
                    />
                    <span>Compact Rendered</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-300 cursor-pointer select-none whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={showRemainingOnly}
                      onChange={(e) => setShowRemainingOnly(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-indigo-500 focus:ring-indigo-500"
                    />
                    <span>Unrendered Only</span>
                  </label>
                </div>
              </div>
            </div>

            {filteredShotEntries.length === 0 ? (
              <div className="bg-[#0f1624] border border-slate-800/90 rounded-xl p-8 text-center space-y-2">
                <p className="text-sm font-medium text-slate-200">
                  No shots match the active filter
                </p>
                <p className="text-xs text-slate-400">
                  Clear the shot search or role filter to view all {activeScenePackage.totalCuts}{' '}
                  cuts in {activeScenePackage.sceneCode}.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShotRoleFilter('ALL');
                    setShotSearchQuery('');
                    setShowRemainingOnly(false);
                  }}
                  className="mt-1 px-3.5 py-1.5 text-xs font-medium text-indigo-200 bg-indigo-500/15 border border-indigo-500/30 hover:bg-indigo-500/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  Show All Scene Cuts
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredShotEntries.map(({ shot, rawCut, index }) => (
                  <FlowShotCard
                    key={shot.shotId}
                    shot={shot}
                    rawCut={rawCut}
                    shotIndex={index}
                    totalSceneShots={activeScenePackage.totalCuts}
                    roadmap={activeScenePackage.roadmap}
                    isCompleted={Boolean(completedShotIds[shot.shotId])}
                    compactWhenCompleted={compactRenderedShots}
                    onToggleComplete={handleToggleShotComplete}
                    onChangeFraming={handleChangeFraming}
                    onSplitBeat={handleSplitBeat}
                    onEditShot={handleEditShot}
                    onInsertShotBelow={handleInsertShotBelow}
                    onMoveShot={handleMoveShot}
                    onDeleteShot={handleDeleteShot}
                  />
                ))}
              </div>
            )}
          </section>

          {/* 04. Offline 720p Dailies -> Premiere Pro -> AME 4K Apple ProRes 422 LT Online Master Guide */}
          <section
            id="section-workflow"
            aria-labelledby="workflow-heading"
            className="scroll-mt-28 bg-[#0f1624] border border-slate-800/90 rounded-xl overflow-hidden"
          >
            <div className="px-4 sm:px-6 py-4 border-b border-slate-800/90">
              <h2
                id="workflow-heading"
                className="font-display text-base font-semibold text-slate-50"
              >
                04. Google Flow 720p Dailies → Premiere Pro 24fps Offline → 4K ProRes 422 LT Master
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-800/90 text-xs text-slate-300 leading-relaxed">
              <div className="p-4 sm:p-6 space-y-1.5">
                <p className="font-semibold text-slate-100">
                  Step 1 · Generate 15s 720p Flow Dailies
                </p>
                <p>
                  In Google Flow, select{' '}
                  <span className="font-mono text-indigo-300">
                    Omni Flash 1.2 · Video → Ingredients · 16:9 · 15s · 720p
                  </span>
                  . Attach the active scene’s sliced{' '}
                  <span className="font-mono text-indigo-300">@Ingredient</span> PNGs (at most 3 per
                  shot), paste individual 5-slot cards or the 1-Click Combined Scene Prompt, and
                  save each MP4 using its exact daily filename (
                  <span className="font-mono text-slate-200">
                    {activeScenePackage.sceneCode}_SHOT01.mp4
                  </span>
                  ).
                </p>
              </div>
              <div className="p-4 sm:p-6 space-y-1.5">
                <p className="font-semibold text-slate-100">
                  Step 2 · Cut Offline in Adobe, Apple FCP, or ArtCraft
                </p>
                <p>
                  Import{' '}
                  <span className="font-mono text-amber-300">
                    {activeScenePackage.sceneCode}_Premiere_Dailies_24fps.xml
                  </span>
                  ,{' '}
                  <span className="font-mono text-amber-300">
                    {activeScenePackage.sceneCode}_Apple_FinalCutPro_24fps.fcpxml
                  </span>
                  , or{' '}
                  <span className="font-mono text-amber-300">
                    {activeScenePackage.sceneCode}_Craft_Interchange_24fps.otio
                  </span>{' '}
                  alongside your folder of 15s dailies. Every shot opens pre-trimmed to its 24fps
                  select window across V1/V2 picture and A1/A2/A3 audio roles.
                </p>
              </div>
              <div className="p-4 sm:p-6 space-y-1.5">
                <p className="font-semibold text-slate-100">
                  Step 3 · Online Master in 4K ProRes 422 LT
                </p>
                <p>
                  Because the sequence canvas is pre-configured to{' '}
                  <span className="font-mono text-amber-300">3840×2160 @ 24.000 fps</span>{' '}
                  (non-drop), send your locked cut to Adobe Media Encoder and export once in{' '}
                  <span className="font-semibold text-slate-100">
                    4K UHD Apple ProRes 422 LT (48 kHz PCM)
                  </span>{' '}
                  with Maximum Render Quality enabled.
                </p>
              </div>
            </div>
          </section>
        </main>
      </div>

      {/* Studio Modals */}
      <FountainImportModal
        isOpen={isFountainModalOpen}
        activeScene={activeSceneSpec}
        allScenes={activeProject.scenes}
        onClose={() => setIsFountainModalOpen(false)}
        onApplyBeats={handleApplyFountainBeats}
      />

      <NewProjectModal
        isOpen={projectModalState.isOpen}
        initialTab={projectModalState.tab}
        activeProject={activeProject}
        pdfRenderScale={craftSettings.pdf_memory.pdfRenderScale}
        aiModelsEnabled={craftSettings.ai_flags.aiModelsEnabled}
        onClose={() => setProjectModalState((s) => ({ ...s, isOpen: false }))}
        onProjectCreated={(newPack, banner) => {
          const nextProjects = [...projects, newPack];
          setShotRoleFilter('ALL');
          setShotSearchQuery('');
          setStudioStatusBanner(banner);
          commitWorkspaceMutation({
            nextProjects,
            nextActiveProjectId: newPack.projectId,
            nextSceneNumber: 1,
            actionLabel: `Created Project (${newPack.projectTitle})`,
          });
        }}
        onProjectCommitted={(updatedPack, commitBanner) => {
          const nextProjects = projects.map((p) =>
            p.projectId === updatedPack.projectId ? updatedPack : p,
          );
          const nextSceneNum = Math.min(clampedSelectedSceneNumber, updatedPack.scenes.length);
          setStudioStatusBanner(commitBanner);
          commitWorkspaceMutation({
            nextProjects,
            nextSceneNumber: nextSceneNum,
            actionLabel: `Committed Script Update (${updatedPack.projectTitle})`,
          });
        }}
        onBlobCacheChanged={() => setBlobCacheVersion((v) => v + 1)}
      />

      <AddShotPromptModal
        isOpen={isAddShotModalOpen}
        scenePackage={activeScenePackage}
        onClose={() => setIsAddShotModalOpen(false)}
        onAppendShot={handleAppendShotToScene}
      />

      <ReferenceSheetPromptModal
        isOpen={refPromptModalState.isOpen}
        initialMode={refPromptModalState.mode}
        initialTargetKey={refPromptModalState.targetKey}
        project={activeProject}
        aiModelsEnabled={craftSettings.ai_flags.aiModelsEnabled}
        onClose={() => setRefPromptModalState((s) => ({ ...s, isOpen: false }))}
      />

      <SaveSlotsModal
        isOpen={isSaveSlotsModalOpen}
        currentSnapshot={currentWorkspaceSnapshot}
        onClose={() => setIsSaveSlotsModalOpen(false)}
        onLoadSnapshot={handleLoadWorkspaceSnapshot}
        onDownloadTextFile={(name, text, mime) => triggerBrowserDownload(name, text, mime)}
      />

      {/* storytold/craft-libs Shell Overlays: Backstage, History Drawer, Actions Palette, Settings & Help Center */}
      <CraftBackstage
        isOpen={isBackstageOpen}
        initialSection={backstageInitialSection}
        projects={projects}
        activeProjectId={activeProject.projectId}
        onClose={() => setIsBackstageOpen(false)}
        onSelectProject={(projectId) => {
          const targetProj = projects.find((p) => p.projectId === projectId);
          setShotRoleFilter('ALL');
          setShotSearchQuery('');
          commitWorkspaceMutation({
            nextProjects: projects,
            nextActiveProjectId: projectId,
            nextSceneNumber: 1,
            actionLabel: `Switched Project (${targetProj?.projectTitle ?? projectId})`,
          });
        }}
        onOpenNewProjectModal={() => setProjectModalState({ isOpen: true, tab: 'NEW_PROJECT' })}
        onOpenCommitScriptModal={() => setProjectModalState({ isOpen: true, tab: 'COMMIT_DIFF' })}
        onOpenSaveSlotsModal={() => setIsSaveSlotsModalOpen(true)}
        onOpenHistoryDrawer={() => setIsHistoryDrawerOpen(true)}
        onExportFullBackup={handleExportFullBackup}
        onImportBackupOrPackJson={handleImportBackupOrPackJson}
        onExportActivePremiereXml={() =>
          triggerBrowserDownload(
            `${activeScenePackage.sceneCode}_Premiere_Dailies_24fps.xml`,
            buildScenePremiereDailiesXml(activeScenePackage),
            'application/xml;charset=utf-8',
          )
        }
        onExportMasterAssemblyXml={() => handleDownloadMasterAssemblySuite('adobe_premiere')}
        onExecuteCommand={executeCraftCommand}
        onDownloadTextFile={(name, text, mime) => triggerBrowserDownload(name, text, mime)}
      />

      <CraftHistoryDrawer
        isOpen={isHistoryDrawerOpen}
        journal={historyJournal}
        undoChordLabel={formatCraftChordForDisplay('Mod+Z')}
        redoChordLabel={formatCraftChordForDisplay('Mod+Shift+Z')}
        onClose={() => setIsHistoryDrawerOpen(false)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onJumpToIndex={handleJumpToHistoryIndex}
        onPinCurrentToSaveSlot={() => {
          setIsHistoryDrawerOpen(false);
          setIsSaveSlotsModalOpen(true);
        }}
        onClearHistory={handleClearHistory}
      />

      <CraftActionsPalette
        isOpen={isActionsPaletteOpen}
        isNativeDesktopHost={isNativeDesktopHost}
        onClose={() => setIsActionsPaletteOpen(false)}
        onExecuteCommand={executeCraftCommand}
      />

      <CraftSettingsModal
        isOpen={isSettingsModalOpen}
        isNativeDesktopHost={isNativeDesktopHost}
        craftSettings={craftSettings}
        loadReport={craftLoadReport}
        activeProjects={projects}
        currentWorkspace={currentWorkspaceSnapshot}
        onClose={() => setIsSettingsModalOpen(false)}
        onUpdateCraftSettings={handleUpdateCraftSettings}
        onDismissLoadReportBanner={() =>
          setCraftLoadReport((prev) => ({
            ...prev,
            message: null,
          }))
        }
        onRestoreWorkspace={handleLoadWorkspaceSnapshot}
        onBlobsCleared={() => setBlobCacheVersion((v) => v + 1)}
      />

      <CraftHelpModal
        isOpen={isHelpModalOpen}
        isNativeDesktopHost={isNativeDesktopHost}
        activeProjects={projects}
        loadReport={craftLoadReport}
        onClose={() => setIsHelpModalOpen(false)}
        onExecuteCommand={executeCraftCommand}
      />
    </div>
  );
}

export default App;
