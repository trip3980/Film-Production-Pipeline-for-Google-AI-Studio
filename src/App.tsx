// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  Plus,
  RotateCcw,
  Search,
  Sliders,
} from 'lucide-react';
import { CraftActionsPalette } from './craft/CraftActionsPalette';
import { CraftBackstage, type CraftBackstageSection } from './craft/CraftBackstage';
import { CraftHelpModal, type CraftHelpTab } from './craft/CraftHelpModal';
import { CraftHistoryDrawer } from './craft/CraftHistoryDrawer';
import { CraftMenuBar } from './craft/CraftMenuBar';
import { CraftSettingsModal } from './craft/CraftSettingsModal';
import {
  CraftToolRailSidebar,
  type CraftToolRailTab,
} from './craft/CraftToolRailSidebar';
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
  type CraftHostUrlFlags,
  type CraftUiInspectSnapshot,
  mountFlowCraftWebApiOnWindow,
  notifyParentHostSave,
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
  compileDeduplicatedSceneBlenderPacket,
  compileDeduplicatedSceneFlowPacket,
  compileProjectFlowSummary,
  compileProjectSceneFlowPackage,
  compileStandaloneSceneFlowQueueList,
  exportSceneFlowJson,
  exportSceneFlowMarkdown,
} from './lib/googleFlowCompiler';
import { ingestSingleOrBatchIngredients } from './lib/ingredientAutoPopulator';
import type { ScriptBeatSpec } from './lib/movieBibleData';
import { buildFlowIngredientsZip } from './lib/pdfIngredientSlicer';
import {
  buildMasterAssemblyPremiereXml,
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
import {
  type SixShotBatchRange,
  buildSceneBlenderBlockoutPyScript,
} from './services/dualPromptCompiler';
import { auditCompiledSceneRenderSafety } from './services/renderSafetyAuditor';
import type { ProjectPack } from './types/projectPack';
import type {
  PromptBubble,
  ShotDialogueLine,
  VoiceoverFlowMode,
} from './types/promptBubbles';
import { AddShotPromptModal } from './components/AddShotPromptModal';
import type { BubbleEditScope } from './components/bubbles/BubbleEditorPopover';
import { CascadingBubbleBar } from './components/bubbles/CascadingBubbleBar';
import { FlowShotCard } from './components/FlowShotCard';
import { FountainImportModal } from './components/FountainImportModal';
import { GoogleFlowWorkspaceModal } from './components/GoogleFlowWorkspaceModal';
import { NewProjectModal, type ProjectModalTab } from './components/NewProjectModal';
import { ReferenceSheetPromptModal } from './components/ReferenceSheetPromptModal';
import { RenderSafetyStatusPill } from './components/RenderSafetyStatusPill';
import { SaveSlotsModal } from './components/SaveSlotsModal';
import { SceneBreakdownBoard } from './components/SceneBreakdownBoard';
import type { NavigatorSceneRow } from './components/SceneNavigatorSidebar';
import { StressTestAuditModal } from './components/StressTestAuditModal';
import { StudioErrorBoundary } from './components/StudioErrorBoundary';
import {
  copyTextSafe,
  downloadBlobSafe,
  normalizeCanonicalShotId,
  parseJsonSafe,
} from './utils/exportSafe';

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
  hostFlags?: CraftHostUrlFlags,
): void {
  downloadBlobSafe({
    filename,
    content: payload,
    mimeType,
    onParentHostNotify: hostFlags ? (meta) => notifyParentHostSave(hostFlags, meta) : undefined,
  });
}

function readLegacyCompletedShotsOnce(): Record<string, boolean> {
  try {
    if (typeof window === 'undefined') return {};
    const raw = window.localStorage.getItem(LEGACY_COMPLETED_SHOTS_KEY);
    if (!raw) return {};
    const parsed: unknown = parseJsonSafe(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const safeMap: Record<string, boolean> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (/^SC\d{3}_(?:SH|SHOT)\d{2,3}$/.test(key) && val === true) {
        safeMap[normalizeCanonicalShotId(key)] = true;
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
  const [activeWorkspaceView, setActiveWorkspaceView] = useState<'SHOTS' | 'INGREDIENTS'>('SHOTS');
  const [expandAllShotPrompts, setExpandAllShotPrompts] = useState<boolean>(false);
  const [shotRoleFilter, setShotRoleFilter] = useState<ShotRoleFilter>('ALL');
  const [shotSearchQuery, setShotSearchQuery] = useState<string>('');
  const [showRemainingOnly, setShowRemainingOnly] = useState<boolean>(false);
  const [compactRenderedShots, setCompactRenderedShots] = useState<boolean>(false);
  const [copiedCombinedScene, setCopiedCombinedScene] = useState<boolean>(false);
  const [copiedQueueList, setCopiedQueueList] = useState<boolean>(false);
  const [copiedCombinedBlenderScene, setCopiedCombinedBlenderScene] = useState<boolean>(false);
  const [copiedBatchKey, setCopiedBatchKey] = useState<string | null>(null);
  const [studioStatusBanner, setStudioStatusBanner] = useState<string | null>(null);
  const [crashRecoveryBanner, setCrashRecoveryBanner] = useState<string | null>(null);
  const [lastAutoSaveTimeLabel, setLastAutoSaveTimeLabel] = useState<string>('Auto-Save Ready');

  // Session guard & Photoshop-style Auto-Save / Undo History Journal
  const sessionIdRef = useRef<string>(createSessionId());
  const sessionStartedIsoRef = useRef<string>(new Date().toISOString());
  const lastActionLabelRef = useRef<string>('Session Opened');
  const hasCleanlyUnloadedRef = useRef<boolean>(false);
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

  // Craft Shell, Left Tool Rail & Studio Modals
  const [activeRailTab, setActiveRailTab] = useState<CraftToolRailTab>('SCENES');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isBackstageOpen, setIsBackstageOpen] = useState<boolean>(false);
  const [backstageInitialSection, setBackstageInitialSection] =
    useState<CraftBackstageSection>('HOME');
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState<boolean>(false);
  const [isActionsPaletteOpen, setIsActionsPaletteOpen] = useState<boolean>(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState<boolean>(false);
  const [helpModalTab, setHelpModalTab] = useState<CraftHelpTab>('QUICK_START');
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
  const [isStressTestModalOpen, setIsStressTestModalOpen] = useState<boolean>(false);
  const [isFlowWorkspaceModalOpen, setIsFlowWorkspaceModalOpen] = useState<boolean>(false);
  const packImportInputRef = useRef<HTMLInputElement | null>(null);
  const globalIngredientsInputRef = useRef<HTMLInputElement | null>(null);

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
          currentSessionId: sessionIdRef.current,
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
          const previousStepLabel =
            recovery.lastActionLabel &&
            recovery.lastActionLabel !== 'Recovered After Unexpected Exit'
              ? `, last step: ${recovery.lastActionLabel}`
              : '';
          setCrashRecoveryBanner(
            `Recovered last session after unexpected exit — reopened ${recovery.recoveredProjectTitle ?? 'last project'} (${recovery.recoveredSceneCode ?? 'SC001'}${previousStepLabel})${fallbackNote}.`,
          );
          lastActionLabelRef.current = 'Session Restored';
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
        await Promise.all([
          savePersistedHistoryJournal(hydratedJournal),
          markSessionActiveHeartbeat({
            sessionId: sessionIdRef.current,
            startedAtIso: sessionStartedIsoRef.current,
            snapshot: bootSnapshot,
            lastActionLabel: lastActionLabelRef.current,
          }),
        ]);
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
    if (hasCleanlyUnloadedRef.current) {
      return;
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
      if (document.visibilityState === 'hidden' && !hasCleanlyUnloadedRef.current) {
        void saveAutoSaveSnapshot(latestWorkspaceRef.current);
        void savePersistedHistoryJournal(latestJournalRef.current);
      }
    };

    const onCleanUnload = () => {
      hasCleanlyUnloadedRef.current = true;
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

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && hasCleanlyUnloadedRef.current) {
        hasCleanlyUnloadedRef.current = false;
        void markSessionActiveHeartbeat({
          sessionId: sessionIdRef.current,
          startedAtIso: sessionStartedIsoRef.current,
          snapshot: latestWorkspaceRef.current,
          lastActionLabel: lastActionLabelRef.current,
        });
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onCleanUnload);
    window.addEventListener('beforeunload', onCleanUnload);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onCleanUnload);
      window.removeEventListener('beforeunload', onCleanUnload);
      window.removeEventListener('pageshow', onPageShow);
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
    isSettingsModalOpen ||
    isStressTestModalOpen ||
    isFlowWorkspaceModalOpen;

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
    setIsStressTestModalOpen(false);
    setIsFlowWorkspaceModalOpen(false);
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

  const includeFlowAgentCollectionDirective =
    activeProject.includeFlowAgentCollectionDirective ??
    craftSettings.flow_editorial.includeFlowAgentCollectionDirective ??
    true;

  const activeScenePackage = useMemo(
    () =>
      compileProjectSceneFlowPackage(activeProject, clampedSelectedSceneNumber, {
        flowMode,
        includeFlowAgentCollectionDirective,
      }),
    [
      activeProject,
      clampedSelectedSceneNumber,
      flowMode,
      includeFlowAgentCollectionDirective,
    ],
  );

  const activeSceneSafetyAudit = useMemo(
    () =>
      auditCompiledSceneRenderSafety(activeScenePackage, {
        isGoldStandard: activeProject.isBuiltInGoldStandard,
      }),
    [activeScenePackage, activeProject.isBuiltInGoldStandard],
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
        const padShot = String(i).padStart(2, '0');
        const sid = `SC${pad3}_SH${padShot}`;
        const legacySid = `SC${pad3}_SHOT${padShot}`;
        if (completedShotIds[sid] || completedShotIds[legacySid]) {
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
          const dialogueText = shot.dialogueLines
            .map((l) => `${l.speaker} ${l.speakerHandle ?? ''} ${l.text}`)
            .join(' ');
          const haystack = `${shot.shotId} ${shot.dailyFilename} ${shot.title} ${shot.shotPurpose} ${shot.triggerLabel} ${shot.lensMm} ${shot.allHandles.join(' ')} ${shot.flowPrompt} ${shot.voiceoverEditorialLine ?? ''} ${dialogueText}`.toLowerCase();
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

  const handleCopyEntireSceneAsOnePrompt = async () => {
    const packet = compileDeduplicatedSceneFlowPacket(activeScenePackage);
    const ok = await copyTextSafe(packet);
    setCopiedCombinedScene(ok);
    if (ok) {
      window.setTimeout(() => setCopiedCombinedScene(false), 2000);
    }
  };

  const handleCopyStandaloneFlowQueueList = async () => {
    const queueText = compileStandaloneSceneFlowQueueList(activeScenePackage);
    const ok = await copyTextSafe(queueText);
    setCopiedQueueList(ok);
    if (ok) {
      window.setTimeout(() => setCopiedQueueList(false), 2000);
    }
  };

  const handleCopyAllSceneBlenderPrompts = async () => {
    const packet = compileDeduplicatedSceneBlenderPacket(activeScenePackage);
    const ok = await copyTextSafe(packet);
    setCopiedCombinedBlenderScene(ok);
    if (ok) {
      window.setTimeout(() => setCopiedCombinedBlenderScene(false), 2000);
    }
  };

  const handleCopyFlowSixShotBatch = async (batch: SixShotBatchRange) => {
    const packet = compileDeduplicatedSceneFlowPacket(activeScenePackage, batch);
    const ok = await copyTextSafe(packet);
    const key = `flow_${batch.batchIndex}`;
    if (ok) {
      setCopiedBatchKey(key);
      window.setTimeout(() => {
        setCopiedBatchKey((cur) => (cur === key ? null : cur));
      }, 1800);
    }
  };

  const handleCopyBlenderSixShotBatch = async (batch: SixShotBatchRange) => {
    const packet = compileDeduplicatedSceneBlenderPacket(activeScenePackage, batch);
    const ok = await copyTextSafe(packet);
    const key = `blender_${batch.batchIndex}`;
    if (ok) {
      setCopiedBatchKey(key);
      window.setTimeout(() => {
        setCopiedBatchKey((cur) => (cur === key ? null : cur));
      }, 1800);
    }
  };

  const handleSetVoFlowMode = (nextMode: VoiceoverFlowMode) => {
    const currentMode: VoiceoverFlowMode = activeProject.voFlowMode ?? 'nle_track';
    if (currentMode === nextMode) return;
    updateActiveProject(
      nextMode === 'scratch_flow'
        ? 'Switched V.O. Mode → Speak Scratch V.O. in Flow'
        : 'Switched V.O. Mode → NLE V.O. Track (Silent Lips)',
      (proj) => ({
        ...proj,
        voFlowMode: nextMode,
      }),
    );
  };

  const handleToggleFlowCollectionDirective = (enabled: boolean) => {
    updateActiveProject(
      enabled
        ? 'Enabled Flow Agent Auto-Rename & Collection Step'
        : 'Disabled Flow Agent Auto-Rename & Collection Step',
      (proj) => ({
        ...proj,
        includeFlowAgentCollectionDirective: enabled,
      }),
    );
    void handleUpdateCraftSettings({
      ...craftSettings,
      flow_editorial: {
        ...craftSettings.flow_editorial,
        includeFlowAgentCollectionDirective: enabled,
      },
    });
  };

  const handleSaveShotDialogueLines = (shotId: string, lines: ShotDialogueLine[]) => {
    updateActiveProject(`Updated Dialogue / V.O. (${shotId})`, (proj) => ({
      ...proj,
      shotDialogueByShotId: {
        ...(proj.shotDialogueByShotId ?? {}),
        [shotId]: lines,
      },
      shotDialogueDirtyByShotId: {
        ...(proj.shotDialogueDirtyByShotId ?? {}),
        [shotId]: true,
      },
    }));
  };

  const handleResetShotDialogueLines = (shotId: string) => {
    updateActiveProject(`Reset ${shotId} to Canonical Screenplay Dialogue`, (proj) => {
      const nextMap = { ...(proj.shotDialogueByShotId ?? {}) };
      const nextDirty = { ...(proj.shotDialogueDirtyByShotId ?? {}) };
      delete nextMap[shotId];
      delete nextDirty[shotId];
      return {
        ...proj,
        shotDialogueByShotId: nextMap,
        shotDialogueDirtyByShotId: nextDirty,
      };
    });
  };

  const handleDownloadBlenderBlockoutPy = () => {
    const pyScript = buildSceneBlenderBlockoutPyScript(activeScenePackage);
    const filename = `${activeScenePackage.sceneCode}_Blender_Blockout.py`;
    triggerBrowserDownload(filename, pyScript, 'text/x-python;charset=utf-8', hostFlags);
    setStudioStatusBanner(
      `Downloaded ${filename} (24.000 fps Greybox Room, Props, Rigs & Cameras). Open in Blender Scripting -> Run Script.`,
    );
  };

  // Prompt Bubble Mutation, Preset & Auto-Reset Handlers (Undo/Redo + IndexedDB Auto-Saved)
  const handleUpsertBubble = (
    sourceShotId: string | null,
    bubble: PromptBubble,
    scope: BubbleEditScope,
  ) => {
    if (scope === 'scene' || !sourceShotId) {
      updateActiveProject(
        `Updated Scene Bubble (${activeScenePackage.sceneCode}: ${bubble.customTitle ?? bubble.label})`,
        (proj) => {
          const existingList =
            proj.scenePromptBubblesByScene?.[clampedSelectedSceneNumber] ??
            activeScenePackage.sceneBubbles;
          const idx = existingList.findIndex((b) => b.id === bubble.id);
          const nextList =
            idx >= 0
              ? existingList.map((b, i) => (i === idx ? bubble : b))
              : [...existingList, bubble];

          // Also sync into any already-dirty shots that contain this bubble ID or were the editor origin
          const nextShotMap = { ...(proj.shotPromptBubblesByShotId ?? {}) };
          if (sourceShotId && proj.shotBubbleDirtyByShotId?.[sourceShotId]) {
            const shotList = nextShotMap[sourceShotId] ?? [];
            const sIdx = shotList.findIndex((b) => b.id === bubble.id);
            nextShotMap[sourceShotId] =
              sIdx >= 0
                ? shotList.map((b, i) => (i === sIdx ? bubble : b))
                : [...shotList, bubble];
          }

          return {
            ...proj,
            scenePromptBubblesByScene: {
              ...(proj.scenePromptBubblesByScene ?? {}),
              [clampedSelectedSceneNumber]: nextList,
            },
            sceneBubbleDirtyByScene: {
              ...(proj.sceneBubbleDirtyByScene ?? {}),
              [clampedSelectedSceneNumber]: true,
            },
            shotPromptBubblesByShotId: nextShotMap,
          };
        },
      );
      return;
    }

    const activeShotObj = activeScenePackage.shots.find((s) => s.shotId === sourceShotId);
    updateActiveProject(
      `Updated Shot Bubble (${sourceShotId}: ${bubble.customTitle ?? bubble.label})`,
      (proj) => {
        const existingList =
          proj.shotBubbleDirtyByShotId?.[sourceShotId] &&
          proj.shotPromptBubblesByShotId?.[sourceShotId]
            ? proj.shotPromptBubblesByShotId[sourceShotId]
            : (activeShotObj?.bubbles ?? []);
        const idx = existingList.findIndex((b) => b.id === bubble.id);
        const nextList =
          idx >= 0
            ? existingList.map((b, i) => (i === idx ? bubble : b))
            : [...existingList, bubble];
        return {
          ...proj,
          shotPromptBubblesByShotId: {
            ...(proj.shotPromptBubblesByShotId ?? {}),
            [sourceShotId]: nextList,
          },
          shotBubbleDirtyByShotId: {
            ...(proj.shotBubbleDirtyByShotId ?? {}),
            [sourceShotId]: true,
          },
        };
      },
    );
  };

  const handleDeleteBubble = (
    sourceShotId: string | null,
    bubbleId: string,
    scope: BubbleEditScope,
  ) => {
    if (scope === 'scene' || !sourceShotId) {
      updateActiveProject(
        `Removed Scene Bubble (${activeScenePackage.sceneCode})`,
        (proj) => {
          const existingList =
            proj.scenePromptBubblesByScene?.[clampedSelectedSceneNumber] ??
            activeScenePackage.sceneBubbles;
          return {
            ...proj,
            scenePromptBubblesByScene: {
              ...(proj.scenePromptBubblesByScene ?? {}),
              [clampedSelectedSceneNumber]: existingList.filter((b) => b.id !== bubbleId),
            },
            sceneBubbleDirtyByScene: {
              ...(proj.sceneBubbleDirtyByScene ?? {}),
              [clampedSelectedSceneNumber]: true,
            },
          };
        },
      );
      return;
    }

    const activeShotObj = activeScenePackage.shots.find((s) => s.shotId === sourceShotId);
    updateActiveProject(`Removed Shot Bubble (${sourceShotId})`, (proj) => {
      const existingList =
        proj.shotBubbleDirtyByShotId?.[sourceShotId] &&
        proj.shotPromptBubblesByShotId?.[sourceShotId]
          ? proj.shotPromptBubblesByShotId[sourceShotId]
          : (activeShotObj?.bubbles ?? []);
      return {
        ...proj,
        shotPromptBubblesByShotId: {
          ...(proj.shotPromptBubblesByShotId ?? {}),
          [sourceShotId]: existingList.filter((b) => b.id !== bubbleId),
        },
        shotBubbleDirtyByShotId: {
          ...(proj.shotBubbleDirtyByShotId ?? {}),
          [sourceShotId]: true,
        },
      };
    });
  };

  const handleSaveBubblePreset = (preset: PromptBubble) => {
    updateActiveProject(`Saved Artist Bubble Preset (${preset.customTitle ?? preset.label})`, (proj) => {
      const existing = proj.customBubblePresets ?? [];
      const normalizedTitle = (preset.customTitle ?? preset.label).trim().toLowerCase();
      const idx = existing.findIndex(
        (p) => p.id === preset.id || (p.customTitle ?? p.label).trim().toLowerCase() === normalizedTitle,
      );
      const next =
        idx >= 0 ? existing.map((p, i) => (i === idx ? preset : p)) : [...existing, preset];
      return {
        ...proj,
        customBubblePresets: next,
      };
    });
  };

  const handleResetSceneBubbles = () => {
    updateActiveProject(`Reset ${activeScenePackage.sceneCode} Scene Bubbles`, (proj) => {
      const nextSceneBubbles = { ...(proj.scenePromptBubblesByScene ?? {}) };
      const nextSceneDirty = { ...(proj.sceneBubbleDirtyByScene ?? {}) };
      delete nextSceneBubbles[clampedSelectedSceneNumber];
      delete nextSceneDirty[clampedSelectedSceneNumber];
      return {
        ...proj,
        scenePromptBubblesByScene: nextSceneBubbles,
        sceneBubbleDirtyByScene: nextSceneDirty,
      };
    });
  };

  const handleResetShotBubbles = (shotId: string) => {
    updateActiveProject(`Reset ${shotId} to Script Auto-Bubbles`, (proj) => {
      const nextShotBubbles = { ...(proj.shotPromptBubblesByShotId ?? {}) };
      const nextShotDirty = { ...(proj.shotBubbleDirtyByShotId ?? {}) };
      delete nextShotBubbles[shotId];
      delete nextShotDirty[shotId];
      return {
        ...proj,
        shotPromptBubblesByShotId: nextShotBubbles,
        shotBubbleDirtyByShotId: nextShotDirty,
      };
    });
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
        includeFlowAgentCollectionDirective,
      }),
    );
    const slug = activeProject.projectTitle.replace(/[^A-Za-z0-9_-]+/g, '_');
    const masterModel = buildMasterCompositionModel(allPackages, activeProject.projectTitle);

    if (suite === 'apple_fcpxml') {
      triggerBrowserDownload(
        `${slug}_ALL_${activeProject.scenes.length}_SCENES_Apple_FinalCutPro_24fps.fcpxml`,
        exportCompositionToAppleFcpxml(masterModel),
        'application/xml;charset=utf-8',
        hostFlags,
      );
      return;
    }
    if (suite === 'craft_otio') {
      triggerBrowserDownload(
        `${slug}_ALL_${activeProject.scenes.length}_SCENES_Craft_Interchange_24fps.otio`,
        exportCompositionToCraftOtio(masterModel),
        'application/json;charset=utf-8',
        hostFlags,
      );
      return;
    }
    const masterXml = buildMasterAssemblyPremiereXml(allPackages, activeProject.projectTitle);
    triggerBrowserDownload(
      `${slug}_ALL_${activeProject.scenes.length}_SCENES_Master_Assembly_24fps.xml`,
      masterXml,
      'application/xml;charset=utf-8',
      hostFlags,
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
        hostFlags,
      );
      return;
    }
    if (suite === 'craft_otio') {
      triggerBrowserDownload(
        `${activeScenePackage.sceneCode}_Craft_Interchange_24fps.otio`,
        exportCompositionToCraftOtio(sceneModel),
        'application/json;charset=utf-8',
        hostFlags,
      );
      return;
    }
    triggerBrowserDownload(
      `${activeScenePackage.sceneCode}_Premiere_Dailies_24fps.xml`,
      exportCompositionToAdobePremiereXml(sceneModel),
      'application/xml;charset=utf-8',
      hostFlags,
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
      hostFlags,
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
      hostFlags,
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
    const parsed: unknown = parseJsonSafe(rawJson);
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

  const executeCraftCommand = (commandId: CraftCommandId, args?: Record<string, unknown>) => {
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
      case 'file.importPack':
        closeAllStudioModals();
        packImportInputRef.current?.click();
        break;
      case 'file.exportBackup':
        void handleExportFullBackup();
        break;
      case 'file.exportPremiereXml':
      case 'export.adobeXml':
        handleDownloadActiveSceneSuite('adobe_premiere');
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
          hostFlags,
        );
        break;
      case 'export.ale':
        triggerBrowserDownload(
          `${activeScenePackage.sceneCode}_BinMetadata.ale`,
          exportCompositionToAvidAle(
            buildSceneCompositionModel(activeScenePackage, activeProject.projectTitle),
          ),
          'text/plain;charset=utf-8',
          hostFlags,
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
      case 'scene.prev': {
        const target =
          typeof args?.sceneNumber === 'number' && Number.isFinite(args.sceneNumber)
            ? Math.max(1, Math.min(totalScenesInProject, Math.round(args.sceneNumber)))
            : null;
        setSelectedSceneNumber((n) => (target !== null ? target : Math.max(1, n - 1)));
        setShotSearchQuery('');
        break;
      }
      case 'scene.next': {
        const target =
          typeof args?.sceneNumber === 'number' && Number.isFinite(args.sceneNumber)
            ? Math.max(1, Math.min(totalScenesInProject, Math.round(args.sceneNumber)))
            : null;
        setSelectedSceneNumber((n) =>
          target !== null ? target : Math.min(totalScenesInProject, n + 1),
        );
        setShotSearchQuery('');
        break;
      }
      case 'scene.search': {
        setActiveRailTab('SCENES');
        setIsSidebarCollapsed(false);
        window.requestAnimationFrame(() => {
          const searchEl = document.getElementById(
            'scene-navigator-search',
          ) as HTMLInputElement | null;
          if (searchEl && searchEl.offsetParent !== null) {
            searchEl.focus();
          }
        });
        break;
      }
      case 'scene.copyCombinedPrompt':
      case 'scene.copyFlowPacket':
        void handleCopyEntireSceneAsOnePrompt();
        break;
      case 'scene.copyFlowBatch': {
        const requestedBatchIdx =
          typeof args?.batchIndex === 'number' && Number.isFinite(args.batchIndex)
            ? Math.max(1, Math.round(args.batchIndex))
            : 1;
        const targetBatch =
          activeScenePackage.sixShotBatches.find((b) => b.batchIndex === requestedBatchIdx) ??
          activeScenePackage.sixShotBatches[0] ?? {
            batchIndex: 1,
            startShotNumber: 1,
            endShotNumber: Math.max(1, activeScenePackage.shots.length),
            label: `Batch 1 (1–${Math.max(1, activeScenePackage.shots.length)})`,
          };
        void handleCopyFlowSixShotBatch(targetBatch);
        break;
      }
      case 'scene.copyAllBlender':
      case 'scene.copyBlenderPacket':
        void handleCopyAllSceneBlenderPrompts();
        break;
      case 'scene.downloadBlenderPy':
        handleDownloadBlenderBlockoutPy();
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
          hostFlags,
        );
        break;
      case 'scene.exportJson':
        triggerBrowserDownload(
          `${activeScenePackage.sceneCode}_Flow_Prompt_Pack.json`,
          exportSceneFlowJson(activeScenePackage),
          'application/json;charset=utf-8',
          hostFlags,
        );
        break;
      case 'shot.toggleVoMode': {
        const currentVoMode: VoiceoverFlowMode = activeProject.voFlowMode ?? 'nle_track';
        handleSetVoFlowMode(currentVoMode === 'nle_track' ? 'scratch_flow' : 'nle_track');
        break;
      }
      case 'flow.openWorkspaceSetup':
        closeAllStudioModals();
        setIsFlowWorkspaceModalOpen(true);
        break;
      case 'ingredients.upload': {
        closeAllStudioModals();
        setActiveWorkspaceView('INGREDIENTS');
        globalIngredientsInputRef.current?.click();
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
      case 'view.toggleSidebar':
        setIsSidebarCollapsed((c) => !c);
        break;
      case 'view.collapseRailToIcons':
        setIsSidebarCollapsed(true);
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
      case 'app.stressTestAudit':
        closeAllStudioModals();
        setIsStressTestModalOpen(true);
        break;
      case 'app.actionsPalette': {
        const nextOpen = !isActionsPaletteOpen;
        closeAllStudioModals();
        setIsActionsPaletteOpen(nextOpen);
        break;
      }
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
        setHelpModalTab('QUICK_START');
        setIsHelpModalOpen(true);
        break;
      case 'app.helpShortcuts':
        closeAllStudioModals();
        setHelpModalTab('KEYMAP_REFERENCE');
        setIsHelpModalOpen(true);
        break;
      case 'app.helpStorage':
      case 'app.helpAbout':
        closeAllStudioModals();
        setHelpModalTab('STORAGE_ABOUT');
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
                        : isStressTestModalOpen
                          ? 'stress_test_audit'
                          : isFlowWorkspaceModalOpen
                            ? 'flow_workspace_setup'
                            : 'none';

    return mountFlowCraftWebApiOnWindow({
      hostFlags,
      onExecuteCommand: (cmdId, args) => {
        executeCraftCommand(cmdId, args);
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
        customBubblePresetsCount: activeProject.customBubblePresets?.length ?? 0,
        activeSceneSafety: {
          isDisciplined: activeSceneSafetyAudit.violations.length === 0,
          violationCount: activeSceneSafetyAudit.violations.length,
          blockerCount: activeSceneSafetyAudit.violations.filter((v) => v.severity === 'blocker').length,
        },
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

  const handleSelectProject = (nextProjectId: string) => {
    const targetProj = projects.find((p) => p.projectId === nextProjectId);
    setShotRoleFilter('ALL');
    setShotSearchQuery('');
    commitWorkspaceMutation({
      nextProjects: projects,
      nextActiveProjectId: nextProjectId,
      nextSceneNumber: 1,
      actionLabel: `Switched Project (${targetProj?.projectTitle ?? nextProjectId})`,
    });
  };

  const handleIngestFilesFromSidebar = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const allFiles = Array.from(fileList);
    const pdfDropped = allFiles.some(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    const imageFiles = allFiles.filter(
      (f) => f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf'),
    );
    if (pdfDropped && imageFiles.length === 0) {
      setStudioStatusBanner(
        'Google Flow only accepts image files (.png, .jpg, .webp) as Ingredients — select your converted PNG/JPG reference sheet plates.',
      );
      return;
    }
    try {
      const summary = await ingestSingleOrBatchIngredients({
        files: imageFiles,
        project: activeProject,
        activeSceneNumber: clampedSelectedSceneNumber,
        renderScale: craftSettings.pdf_memory.pdfRenderScale,
        allowAiModels: craftSettings.ai_flags.aiModelsEnabled,
      });
      setBlobCacheVersion((v) => v + 1);
      if (summary.ingestedCount > 0) {
        const nextProjects = projects.map((p) =>
          p.projectId === summary.updatedProject.projectId ? summary.updatedProject : p,
        );
        commitWorkspaceMutation({
          nextProjects,
          actionLabel: `Ingested @Ingredients Image Plates (${activeScenePackage.sceneCode})`,
        });
      }
      setStudioStatusBanner(
        pdfDropped
          ? `Skipped PDF file(s) — Google Flow only accepts image files (.png, .jpg, .webp) as Ingredients. ${summary.statusMessage}`
          : summary.statusMessage,
      );
    } catch (err) {
      setStudioStatusBanner(
        err instanceof Error ? err.message : 'Unable to ingest uploaded reference image plates.',
      );
    }
  };

  return (
    <div
      data-hydrated={hasHydratedIndexedDb ? 'true' : 'false'}
      className="min-h-screen overflow-x-clip bg-[var(--st-bg)] text-slate-100 flex flex-col"
    >
      {/* Hidden input for File -> Import Project Pack… */}
      <input
        ref={packImportInputRef}
        type="file"
        accept=".json,application/json"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          void file
            .text()
            .then((text) => handleImportBackupOrPackJson(text, file.name))
            .catch((err) => {
              setStudioStatusBanner(
                err instanceof Error ? err.message : 'Failed to import project pack JSON.',
              );
            });
        }}
      />

      {/* Hidden input for menu-bar Ingredients -> Upload Image Plates (.png / .jpg / .webp)… */}
      <input
        ref={globalIngredientsInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        multiple
        className="sr-only"
        onChange={(e) => {
          const files = e.target.files;
          void handleIngestFilesFromSidebar(files);
          e.target.value = '';
        }}
      />

      {/* Strictly ONE Single 38px Compact Application Top Bar */}
      <CraftMenuBar
        hostFlags={hostFlags}
        projects={projects}
        activeProjectId={activeProject.projectId}
        activeProjectTitle={activeProject.projectTitle}
        activeProjectScenesCount={activeProject.scenes.length}
        activeSceneCode={activeScenePackage.sceneCode}
        flowMode={flowMode}
        autoSaveStatusLabel={lastAutoSaveTimeLabel}
        isBackstageOpen={isBackstageOpen}
        isSidebarCollapsed={isSidebarCollapsed}
        compactRenderedShots={compactRenderedShots}
        showRemainingOnly={showRemainingOnly}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={canUndo ? currentHistoryEntry?.actionLabel ?? null : null}
        redoLabel={canRedo ? nextRedoEntry?.actionLabel ?? null : null}
        historyJournal={historyJournal}
        onSelectProject={handleSelectProject}
        onChangeFlowMode={(mode) => setFlowMode(mode)}
        onJumpToHistoryIndex={handleJumpToHistoryIndex}
        onOpenHistoryInSidebar={() => {
          setActiveRailTab('PROJECT_HISTORY');
          setIsSidebarCollapsed(false);
        }}
        onExecuteCommand={executeCraftCommand}
        recoveryAlertMessage={crashRecoveryBanner}
        onOpenRecoveryHistory={() => setIsHistoryDrawerOpen(true)}
        onDismissRecoveryAlert={() => setCrashRecoveryBanner(null)}
      />

      {/* Flush-Left 40px Tool Rail + Collapsible Docked Sidebar beside Active Scene Workspace */}
      <div id="top" className="flex-1 flex flex-col lg:flex-row min-w-0 max-w-full">
        <StudioErrorBoundary
          compact
          boundaryTitle="Tool Rail & Scene Navigator"
          resetKey={`${activeProject.projectId}-${activeRailTab}`}
        >
          <CraftToolRailSidebar
            hostFlags={hostFlags}
            activeTab={activeRailTab}
            isCollapsed={isSidebarCollapsed}
            projects={projects}
            activeProject={activeProject}
            navigatorRows={navigatorRows}
            selectedSceneNumber={clampedSelectedSceneNumber}
            activeScenePackage={activeScenePackage}
            totalFilmCuts={globalSummary.totalFilmCuts}
            averageCutsPerScene={globalSummary.averageCutsPerScene}
            totalCompletedAcrossFilm={totalCompletedAcrossFilm}
            historyJournal={historyJournal}
            blobCacheVersion={blobCacheVersion}
            onChangeTab={(tab) => setActiveRailTab(tab)}
            onToggleCollapse={() => setIsSidebarCollapsed((c) => !c)}
            onSelectScene={(num) => {
              setSelectedSceneNumber(num);
              setShotRoleFilter('ALL');
              setShotSearchQuery('');
            }}
            onSelectProject={handleSelectProject}
            onJumpToHistoryIndex={handleJumpToHistoryIndex}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onIngestFiles={(files) => void handleIngestFilesFromSidebar(files)}
            onExecuteCommand={executeCraftCommand}
          />
        </StudioErrorBoundary>

        <main className="flex-1 min-w-0 max-w-full p-3 sm:p-4 lg:p-5 space-y-3">
          {/* Atomic .bak Damaged-Settings Recovery Banner (craft-settings LoadReport) */}
          {craftLoadReport.message && (
            <div
              role="alert"
              data-testid="craft-settings-recovery-banner"
              className="px-3.5 py-2.5 bg-amber-950/40 border border-amber-400/40 rounded-[6px] flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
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
                className="h-7 px-2.5 text-xs font-medium text-amber-100 hover:text-white bg-amber-900/50 border border-amber-500/40 rounded-[3px] whitespace-nowrap shrink-0"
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
              className="px-3.5 py-2.5 bg-[#14161c] border border-amber-400/35 rounded-[6px] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-100"
            >
              <span className="font-medium">{studioStatusBanner}</span>
              <button
                type="button"
                onClick={() => setStudioStatusBanner(null)}
                className="h-7 px-2.5 text-xs font-medium text-slate-300 hover:text-white bg-[#1e1f22] border border-[#2c303a] rounded-[3px] whitespace-nowrap shrink-0"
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
              className="px-3.5 py-2.5 bg-indigo-950/40 border border-indigo-500/35 rounded-[6px] flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-100"
            >
              <span className="font-medium">{activeFountainNotice}</span>
              {customBeatsByScene[clampedSelectedSceneNumber] && (
                <button
                  type="button"
                  onClick={() => handleResetFountainForScene(clampedSelectedSceneNumber)}
                  className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-indigo-200 bg-[#1e1f22] border border-indigo-500/35 hover:bg-indigo-500/20 rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>Restore Canonical</span>
                </button>
              )}
            </div>
          )}

          {/* Active Director Markup Override Status & 1-Click Reset Banner */}
          {hasActiveDirectorOverride && (
            <div
              role="status"
              data-testid="director-override-notice"
              className="px-3.5 py-2.5 bg-[#14161c] border border-[#2d81ff]/40 rounded-[6px] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200"
            >
              <span>
                <span className="font-semibold text-[#60a5fa]">
                  Edited Shots Active on {activeScenePackage.sceneCode}
                </span>{' '}
                · {activeScenePackage.totalCuts} cuts synced to prompts &amp; NLE exports
              </span>
              <button
                type="button"
                onClick={() => handleResetDirectorOverridesForScene(clampedSelectedSceneNumber)}
                className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] hover:bg-[#252830] border border-[#2c303a] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Reset Scene</span>
              </button>
            </div>
          )}

          {/* Unified Calm ArtCraft Scene Header */}
          <section
            id="section-exports"
            aria-labelledby="active-scene-heading"
            className="scroll-mt-16 bg-[#14161c] border border-[#252830] rounded-[6px] overflow-hidden"
          >
            <div className="px-4 py-3.5 space-y-1.5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-400 tabular-nums">
                    <span className="font-mono font-semibold text-[#60a5fa]">
                      {activeScenePackage.sceneCode}
                    </span>
                    <span>
                      Scene {activeScenePackage.sceneNumber} of {totalScenesInProject}
                    </span>
                    <span>{activeScenePackage.act}</span>
                    <span>{activeScenePackage.era}</span>
                    <span className="font-mono text-slate-300">
                      {activeScenePackage.pages.startsWith('p')
                        ? activeScenePackage.pages
                        : `pp. ${activeScenePackage.pages}`}
                    </span>
                  </div>

                  <h1
                    id="active-scene-heading"
                    className="font-display text-lg sm:text-xl font-semibold tracking-tight text-slate-50 text-balance break-words"
                  >
                    {activeScenePackage.slugline}
                  </h1>

                  <p className="text-xs sm:text-[13px] text-slate-300 max-w-3xl">
                    {activeScenePackage.title}
                  </p>

                  {(activePhysicalState.incomingTransition ||
                    activePhysicalState.outgoingTransition) && (
                    <p className="text-[11px] text-slate-400 pt-0.5">
                      {activePhysicalState.incomingTransition && (
                        <span>
                          <span className="font-medium text-slate-300">
                            In ({activePhysicalState.incomingTransition.kind} · SC
                            {String(
                              activePhysicalState.incomingTransition.pairedSceneNumber,
                            ).padStart(3, '0')}
                            ):
                          </span>{' '}
                          {activePhysicalState.incomingTransition.visualRhymeNote}
                        </span>
                      )}
                      {activePhysicalState.incomingTransition &&
                        activePhysicalState.outgoingTransition && (
                          <span className="text-slate-600"> · </span>
                        )}
                      {activePhysicalState.outgoingTransition && (
                        <span>
                          <span className="font-medium text-slate-300">
                            Out ({activePhysicalState.outgoingTransition.kind} · SC
                            {String(
                              activePhysicalState.outgoingTransition.pairedSceneNumber,
                            ).padStart(3, '0')}
                            ):
                          </span>{' '}
                          {activePhysicalState.outgoingTransition.visualRhymeNote}
                        </span>
                      )}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <RenderSafetyStatusPill
                    audit={activeSceneSafetyAudit}
                    onOpenStressTestAudit={() => {
                      closeAllStudioModals();
                      setIsStressTestModalOpen(true);
                    }}
                  />
                  <button
                    type="button"
                    disabled={clampedSelectedSceneNumber <= 1}
                    onClick={() => {
                      setSelectedSceneNumber((n) => Math.max(1, n - 1));
                      setShotSearchQuery('');
                    }}
                    aria-label="Previous scene"
                    title="Previous scene ( [ )"
                    className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2d36] disabled:opacity-35 disabled:pointer-events-none rounded-[3px] transition-colors whitespace-nowrap shrink-0 tabular-nums"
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
                    title="Next scene ( ] )"
                    className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2d36] disabled:opacity-35 disabled:pointer-events-none rounded-[3px] transition-colors whitespace-nowrap shrink-0 tabular-nums"
                  >
                    <span>Next</span>
                    <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Quiet 4-Column Hairline Production Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px border-y border-[#252830] bg-[#252830]">
              <div className="px-4 py-2.5 space-y-0.5 bg-[#101218]">
                <div className="text-[11px] text-slate-400">Coverage</div>
                <div className="text-xs font-semibold text-slate-100 font-mono tabular-nums">
                  {activeScenePackage.totalCuts} Cuts ·{' '}
                  {activeScenePackage.estimatedEditorialDurationSec.toFixed(1)}s
                </div>
              </div>

              <div className="px-4 py-2.5 space-y-0.5 bg-[#101218]">
                <div className="text-[11px] text-slate-400">24fps Sequence</div>
                <div className="text-xs font-semibold text-amber-300 font-mono tabular-nums">
                  TC {activeSceneStartTc.timecodeString} · 4K NDF
                </div>
              </div>

              <div className="px-4 py-2.5 space-y-0.5 min-w-0 bg-[#101218]">
                <div className="text-[11px] text-slate-400">Editorial Lens</div>
                <div className="text-xs font-semibold text-slate-100 truncate">
                  {activeScenePackage.editorialLens === 'GRAVE_OF_THE_FIREFLIES'
                    ? 'Grave of the Fireflies (Ma)'
                    : 'Juno (Sharp Dialogue)'}
                  {activeProject.isBuiltInGoldStandard &&
                    (activeScenePackage.roadmap.freddieWatchAllowed
                      ? ' · Watch On'
                      : ' · Watchless')}
                </div>
              </div>

              <div className="px-4 py-2.5 space-y-1 bg-[#101218]">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400">
                    Dailies{' '}
                    <span className="font-mono font-semibold text-slate-100 tabular-nums">
                      {activeSceneCompletedCount}/{activeScenePackage.totalCuts}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleAllActiveSceneRendered}
                    className="font-medium text-[#60a5fa] hover:underline whitespace-nowrap shrink-0"
                  >
                    {activeSceneCompletedCount === activeScenePackage.totalCuts
                      ? 'Clear'
                      : 'Mark All'}
                  </button>
                </div>
                <div
                  aria-hidden="true"
                  className="h-1 w-full bg-[#1e212a] rounded-full overflow-hidden"
                >
                  <div
                    className={`h-full ${sceneProgressWidth} ${
                      activeSceneCompletedCount === activeScenePackage.totalCuts
                        ? 'bg-emerald-400'
                        : 'bg-[#2d81ff]'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* Scene-Wide Cascading Prompt Bubbles */}
            <div className="px-4 py-2 border-b border-[#252830] bg-[#121316]">
              <CascadingBubbleBar
                scopeLabel="Scene Bubbles"
                defaultScope="scene"
                allowScopeSwitch={false}
                bubbles={activeScenePackage.sceneBubbles}
                hasArtistEdits={activeScenePackage.hasSceneBubbleEdits}
                customPresets={activeProject.customBubblePresets ?? []}
                projectTitle={activeProject.projectTitle}
                sceneContext={`${activeScenePackage.sceneCode} · ${activeScenePackage.slugline}`}
                aiModelsEnabled={craftSettings.ai_flags.aiModelsEnabled}
                onAddOrUpdateBubble={(bubble, scope) => handleUpsertBubble(null, bubble, scope)}
                onDeleteBubble={(bubbleId, scope) => handleDeleteBubble(null, bubbleId, scope)}
                onSavePreset={handleSaveBubblePreset}
                onResetToAutoBubbles={handleResetSceneBubbles}
              />
            </div>

            {/* Clean Primary Action Bar + 6-Shot Continuity Batches + V.O. Mode + Workspace View Switcher */}
            <div className="px-4 py-2.5 bg-[#14161c] space-y-2">
              {/* Row 1: Side-by-Side Deduplicated Scene Flow Packet + Queue List + 3D Blender/Higgsfield + Add Shot */}
              <div className="flex flex-wrap items-center justify-between gap-2 max-w-full">
                <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                  <button
                    type="button"
                    onClick={() => void handleCopyEntireSceneAsOnePrompt()}
                    aria-label="Copy Scene Flow Packet"
                    title="Copy deduplicated One-Per-Scene Master Continuity Lock + Lean Shot Deltas for Google Flow Agent (Cmd/Ctrl+Shift+C)"
                    className="inline-flex h-7 items-center gap-1.5 px-3 text-xs font-medium text-white bg-[#2d81ff] hover:bg-[#3b8bff] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedCombinedScene ? (
                      <>
                        <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-200" />
                        <span>Copied Flow Packet ({activeScenePackage.totalCuts})</span>
                      </>
                    ) : (
                      <>
                        <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                        <span>Copy Scene Flow Packet</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyStandaloneFlowQueueList()}
                    title="Copy standalone 5-slot self-contained prompts for direct shot-by-shot Flow Video box queuing"
                    className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2d36] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedQueueList ? (
                      <>
                        <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Copied Queue ({activeScenePackage.totalCuts})</span>
                      </>
                    ) : (
                      <>
                        <Copy aria-hidden="true" className="w-3.5 h-3.5 text-[#60a5fa]" />
                        <span>Queue List</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyAllSceneBlenderPrompts()}
                    title="Copy deduplicated Master 3D Room Shell, Props & Lights + Lean 24fps Rig/Higgsfield Camera Deltas"
                    className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-amber-200 bg-[#1e1f22] hover:bg-[#252830] border border-amber-400/35 rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedCombinedBlenderScene ? (
                      <>
                        <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-300" />
                        <span>Copied 3D Previz ({activeScenePackage.totalCuts})</span>
                      </>
                    ) : (
                      <>
                        <Copy aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
                        <span>Copy All Scene Blender + Higgsfield</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadBlenderBlockoutPy}
                    title={`Download ${activeScenePackage.sceneCode}_Blender_Blockout.py greybox builder script (24fps)`}
                    className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-amber-100 bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2d36] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
                    <span>.py Blockout</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsAddShotModalOpen(true)}
                    title="Add a custom shot to this scene"
                    className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2d36] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
                    <span>Add Shot</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 max-w-full">
                  <div
                    role="group"
                    aria-label="Editorial interchange suite selector"
                    className="inline-flex h-7 items-center rounded-[3px] border border-[#2a2d36] bg-[#101218] p-0.5"
                  >
                    {EDITORIAL_NLE_SUITES.map((suite) => {
                      const active = activeNleSuite === suite.id;
                      return (
                        <button
                          key={suite.id}
                          type="button"
                          onClick={() => setActiveNleSuite(suite.id)}
                          className={`h-6 px-2 text-[11px] font-medium rounded-[2px] transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-[#252830] text-amber-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {suite.shortLabel}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDownloadActiveSceneSuite()}
                    title="Export active scene timeline in your selected editorial format (see Export menu or sidebar for Master, EDL, ALE, Markdown, JSON)"
                    className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      Export{' '}
                      {activeNleSuite === 'apple_fcpxml'
                        ? 'FCPXML'
                        : activeNleSuite === 'craft_otio'
                          ? 'OTIO'
                          : 'Premiere XML'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadAllEditorialBundle}
                    title="Download Adobe XML, Apple FCPXML, ArtCraft OTIO, EDL, and ALE in one ZIP"
                    className="inline-flex h-7 items-center gap-1 px-2 text-xs font-medium text-slate-300 bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] hover:text-white rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>.zip</span>
                  </button>
                </div>
              </div>

              {/* Automatic 6-Shot Continuity Batches Strip (rendered whenever scene has > 7 shots) */}
              {activeScenePackage.sixShotBatches.length > 0 && (
                <div
                  data-testid="six-shot-continuity-batches"
                  className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-[#252830]/70 max-w-full"
                >
                  <div className="flex flex-wrap items-center gap-1 max-w-full">
                    <span className="text-[11px] font-medium text-slate-400 pr-1 whitespace-nowrap">
                      6-Shot Continuity Batches:
                    </span>
                    {activeScenePackage.sixShotBatches.map((batch) => {
                      const rangeLabel = `${batch.startShotNumber}–${batch.endShotNumber}`;
                      const isFlowCopied = copiedBatchKey === `flow_${batch.batchIndex}`;
                      return (
                        <button
                          key={`flow-batch-${batch.batchIndex}`}
                          type="button"
                          onClick={() => void handleCopyFlowSixShotBatch(batch)}
                          title={`Copy deduplicated Google Flow Agent Master + Lean Shot Deltas for Shots ${rangeLabel}`}
                          className="inline-flex h-6 items-center gap-1 px-2 text-[11px] font-medium text-sky-200 bg-[#182235] hover:bg-[#1f2d47] border border-[#2d81ff]/40 rounded-full transition-colors whitespace-nowrap shrink-0 tabular-nums"
                        >
                          {isFlowCopied ? (
                            <>
                              <Check aria-hidden="true" className="w-3 h-3 text-emerald-300" />
                              <span>Copied {rangeLabel}</span>
                            </>
                          ) : (
                            <span>
                              Flow Batch {batch.batchIndex} ({rangeLabel})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 max-w-full">
                    {activeScenePackage.sixShotBatches.map((batch) => {
                      const rangeLabel = `${batch.startShotNumber}–${batch.endShotNumber}`;
                      const isBlenderCopied = copiedBatchKey === `blender_${batch.batchIndex}`;
                      return (
                        <button
                          key={`blender-batch-${batch.batchIndex}`}
                          type="button"
                          onClick={() => void handleCopyBlenderSixShotBatch(batch)}
                          title={`Copy deduplicated Master 3D Room Shell + Lean 24fps Rig/Higgsfield Camera Deltas for Shots ${rangeLabel}`}
                          className="inline-flex h-6 items-center gap-1 px-2 text-[11px] font-medium text-amber-200 bg-[#1e1f22] hover:bg-[#272932] border border-amber-400/35 rounded-full transition-colors whitespace-nowrap shrink-0 tabular-nums"
                        >
                          {isBlenderCopied ? (
                            <>
                              <Check aria-hidden="true" className="w-3 h-3 text-emerald-300" />
                              <span>Copied 3D {rangeLabel}</span>
                            </>
                          ) : (
                            <span>
                              3D Batch {batch.batchIndex} ({rangeLabel})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Row 2: Workspace View Switcher + 2-Way V.O. Mode Switch + Reference Sheet Code Shortcuts */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#252830]/70 max-w-full">
                <div className="flex flex-wrap items-center gap-2 max-w-full">
                  <div
                    role="tablist"
                    aria-label="Active workspace view"
                    className="inline-flex h-7 items-center rounded-[3px] border border-[#2a2d36] bg-[#101218] p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      data-testid="workspace-tab-shots"
                      aria-selected={activeWorkspaceView === 'SHOTS'}
                      onClick={() => setActiveWorkspaceView('SHOTS')}
                      className={`h-6 px-2.5 text-xs font-medium rounded-[2px] whitespace-nowrap tabular-nums ${
                        activeWorkspaceView === 'SHOTS'
                          ? 'bg-[#2d81ff] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Shot Deck ({activeScenePackage.totalCuts})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      data-testid="workspace-tab-ingredients"
                      aria-selected={activeWorkspaceView === 'INGREDIENTS'}
                      onClick={() => setActiveWorkspaceView('INGREDIENTS')}
                      className={`h-6 px-2.5 text-xs font-medium rounded-[2px] whitespace-nowrap tabular-nums ${
                        activeWorkspaceView === 'INGREDIENTS'
                          ? 'bg-[#2d81ff] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Ingredients &amp; Plates ({activeScenePackage.activeIngredientsUsed.length})
                    </button>
                  </div>

                  {/* 2-Way V.O. Mode Pill Switch */}
                  <div
                    role="group"
                    aria-label="Voiceover compilation mode"
                    data-testid="vo-flow-mode-switch"
                    className="inline-flex h-7 items-center rounded-[3px] border border-[#2a2d36] bg-[#101218] p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={(activeProject.voFlowMode ?? 'nle_track') === 'nle_track'}
                      onClick={() => handleSetVoFlowMode('nle_track')}
                      title="Default: Keep onscreen character lips silent in Flow and export V.O. lines onto Premiere A2 / Final Cut dialogue.vo / OTIO guide markers"
                      className={`h-6 px-2 text-[11px] font-medium rounded-[2px] transition-colors whitespace-nowrap shrink-0 ${
                        (activeProject.voFlowMode ?? 'nle_track') === 'nle_track'
                          ? 'bg-[#252830] text-emerald-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      NLE V.O. Track (Silent Lips)
                    </button>
                    <button
                      type="button"
                      aria-pressed={activeProject.voFlowMode === 'scratch_flow'}
                      onClick={() => handleSetVoFlowMode('scratch_flow')}
                      title="Generate scratch off-camera narrator voiceover audio inside Google Flow while keeping onscreen character lips closed"
                      className={`h-6 px-2 text-[11px] font-medium rounded-[2px] transition-colors whitespace-nowrap shrink-0 ${
                        activeProject.voFlowMode === 'scratch_flow'
                          ? 'bg-[#252830] text-amber-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Speak Scratch V.O. in Flow
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="open-flow-workspace-setup-btn"
                    onClick={() => {
                      closeAllStudioModals();
                      setIsFlowWorkspaceModalOpen(true);
                    }}
                    title="Open Google Flow Workspace Setup (Agent Memory, Characters Shared Voice Lock, Library @Filenames & In-Flow Custom Tool)"
                    className="inline-flex h-7 items-center gap-1 px-2 text-xs font-medium text-sky-200 hover:text-white bg-[#182235] border border-[#2d81ff]/45 hover:bg-[#1f2d47] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sliders aria-hidden="true" className="w-3.5 h-3.5 text-[#60a5fa]" />
                    <span>Flow Setup &amp; Voice Lock</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRefPromptModalState({ isOpen: true, mode: 'character' })
                    }
                    title="Open Character & Pet Reference Image Plate Prompt + Frozen PDF Code Builder"
                    className="hidden sm:inline-flex h-7 items-center gap-1 px-2 text-xs font-medium text-slate-300 hover:text-white bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileCode2 aria-hidden="true" className="w-3.5 h-3.5 text-[#60a5fa]" />
                    <span>Character Code</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRefPromptModalState({ isOpen: true, mode: 'scene' })
                    }
                    title="Open Scene & 360° Reference Image Plate Prompt + Frozen PDF Code Builder"
                    className="hidden sm:inline-flex h-7 items-center gap-1 px-2 text-xs font-medium text-slate-300 hover:text-white bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileCode2 aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
                    <span>Scene 360° Code</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Focused Workspace Panel: Either Shot Deck OR @Ingredients Hub */}
          {activeWorkspaceView === 'INGREDIENTS' ? (
            <StudioErrorBoundary
              compact
              boundaryTitle="Scene Breakdown & @Ingredients Hub"
              resetKey={`${activeProject.projectId}-${clampedSelectedSceneNumber}`}
            >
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
          ) : (
            <StudioErrorBoundary
              compact
              boundaryTitle="Scene Shot Deck"
              resetKey={`${activeProject.projectId}-${clampedSelectedSceneNumber}`}
            >
            <section
              id="section-shot-deck"
              aria-labelledby="shot-deck-heading"
              className="scroll-mt-16 space-y-3"
            >
              <div className="bg-[#14161c] border border-[#252830] rounded-[6px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h2 id="shot-deck-heading" className="sr-only">
                    Shot Deck ({activeScenePackage.totalCuts} Cuts)
                  </h2>
                  <div
                    role="group"
                    aria-label="Filter shots by editorial role"
                    className="flex flex-wrap items-center gap-1"
                  >
                    {(
                      [
                        { id: 'ALL', label: `All (${activeScenePackage.totalCuts})` },
                        { id: 'SPOKEN', label: `Spoken (${roleCounts.spoken})` },
                        { id: 'REACTIONS', label: `Reactions (${roleCounts.reactions})` },
                        { id: 'MASTERS', label: `Masters (${roleCounts.masters})` },
                        { id: 'INSERTS_CUTAWAYS', label: `Inserts (${roleCounts.inserts})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setShotRoleFilter(f.id)}
                        className={`h-7 px-2.5 text-xs font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                          shotRoleFilter === f.id
                            ? 'bg-[#2d81ff] text-white'
                            : 'text-slate-400 hover:bg-[#1e1f22] hover:text-slate-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="w-48 sm:w-56">
                    <label htmlFor="shot-deck-search" className="sr-only">
                      Filter shots in active scene
                    </label>
                    <div className="relative">
                      <Search
                        aria-hidden="true"
                        className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      />
                      <input
                        id="shot-deck-search"
                        type="search"
                        value={shotSearchQuery}
                        onChange={(e) => setShotSearchQuery(e.target.value)}
                        placeholder="Filter shots, @handles…"
                        className="h-7 w-full pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 bg-[#101218] border border-[#2a2d36] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={expandAllShotPrompts}
                      onChange={(e) => setExpandAllShotPrompts(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-950 text-[#2d81ff] focus:ring-[#2d81ff]"
                    />
                    <span>5-Slot Details</span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={compactRenderedShots}
                      onChange={(e) => setCompactRenderedShots(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-950 text-[#2d81ff] focus:ring-[#2d81ff]"
                    />
                    <span>Compact Rendered</span>
                  </label>

                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none whitespace-nowrap shrink-0">
                    <input
                      type="checkbox"
                      checked={showRemainingOnly}
                      onChange={(e) => setShowRemainingOnly(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-950 text-[#2d81ff] focus:ring-[#2d81ff]"
                    />
                    <span>Unrendered</span>
                  </label>
                </div>
              </div>

              {filteredShotEntries.length === 0 ? (
                <div className="bg-[#14161c] border border-[#252830] rounded-[6px] p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-200">
                    No shots match the active filter
                  </p>
                  <p className="text-xs text-slate-400">
                    Clear the search or role filter to view all {activeScenePackage.totalCuts} cuts
                    in {activeScenePackage.sceneCode}.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShotRoleFilter('ALL');
                      setShotSearchQuery('');
                      setShowRemainingOnly(false);
                    }}
                    className="mt-1 h-7 px-3 text-xs font-medium text-white bg-[#2d81ff] hover:bg-[#3b8bff] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
                  >
                    Show All Scene Cuts
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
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
                      expandAllPrompts={expandAllShotPrompts}
                      projectTitle={activeProject.projectTitle}
                      sceneContext={`${activeScenePackage.sceneCode} · ${activeScenePackage.slugline}`}
                      aiModelsEnabled={craftSettings.ai_flags.aiModelsEnabled}
                      customBubblePresets={activeProject.customBubblePresets ?? []}
                      onToggleComplete={handleToggleShotComplete}
                      onChangeFraming={handleChangeFraming}
                      onSplitBeat={handleSplitBeat}
                      onEditShot={handleEditShot}
                      onInsertShotBelow={handleInsertShotBelow}
                      onMoveShot={handleMoveShot}
                      onDeleteShot={handleDeleteShot}
                      onUpsertBubble={handleUpsertBubble}
                      onDeleteBubble={handleDeleteBubble}
                      onSaveBubblePreset={handleSaveBubblePreset}
                      onResetShotBubbles={handleResetShotBubbles}
                      onSaveShotDialogueLines={handleSaveShotDialogueLines}
                      onResetShotDialogueLines={handleResetShotDialogueLines}
                    />
                  ))}
                </div>
              )}
            </section>
            </StudioErrorBoundary>
          )}
        </main>
      </div>

      {/* Studio Modals (isolated inside StudioErrorBoundary so modal recovery never drops active workspace) */}
      <StudioErrorBoundary
        compact
        boundaryTitle="Studio Modal Dialog"
        resetKey={`${String(anyModalOpen)}-${activeProject.projectId}-${clampedSelectedSceneNumber}`}
        onReset={closeAllStudioModals}
      >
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
        activeSceneNumber={clampedSelectedSceneNumber}
        project={activeProject}
        aiModelsEnabled={craftSettings.ai_flags.aiModelsEnabled}
        onClose={() => setRefPromptModalState((s) => ({ ...s, isOpen: false }))}
        onSaveBubblePreset={handleSaveBubblePreset}
        onSaveProject={(updatedProj, saveBanner) => {
          const nextProjects = projects.map((p) =>
            p.projectId === updatedProj.projectId ? updatedProj : p,
          );
          setStudioStatusBanner(saveBanner);
          commitWorkspaceMutation({
            nextProjects,
            actionLabel: `Saved Reference Sheet Bubbles (${updatedProj.projectTitle})`,
          });
        }}
      />

      <StressTestAuditModal
        isOpen={isStressTestModalOpen}
        project={activeProject}
        flowMode={flowMode}
        onClose={() => setIsStressTestModalOpen(false)}
        onJumpToScene={(sceneNum) => {
          setSelectedSceneNumber(sceneNum);
          setShotSearchQuery('');
        }}
      />

      <GoogleFlowWorkspaceModal
        isOpen={isFlowWorkspaceModalOpen}
        project={activeProject}
        activeScenePackage={activeScenePackage}
        flowMode={flowMode}
        includeFlowAgentCollectionDirective={includeFlowAgentCollectionDirective}
        onToggleFlowAgentCollectionDirective={handleToggleFlowCollectionDirective}
        onClose={() => setIsFlowWorkspaceModalOpen(false)}
      />

      <SaveSlotsModal
        isOpen={isSaveSlotsModalOpen}
        currentSnapshot={currentWorkspaceSnapshot}
        onClose={() => setIsSaveSlotsModalOpen(false)}
        onLoadSnapshot={handleLoadWorkspaceSnapshot}
        onDownloadTextFile={(name, text, mime) =>
          triggerBrowserDownload(name, text, mime, hostFlags)
        }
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
        onExportActivePremiereXml={() => handleDownloadActiveSceneSuite('adobe_premiere')}
        onExportMasterAssemblyXml={() => handleDownloadMasterAssemblySuite('adobe_premiere')}
        onExecuteCommand={executeCraftCommand}
        onDownloadTextFile={(name, text, mime) =>
          triggerBrowserDownload(name, text, mime, hostFlags)
        }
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
        initialTab={helpModalTab}
        isNativeDesktopHost={isNativeDesktopHost}
        activeProjects={projects}
        loadReport={craftLoadReport}
        onClose={() => setIsHelpModalOpen(false)}
        onExecuteCommand={executeCraftCommand}
      />
      </StudioErrorBoundary>
    </div>
  );
}

export default App;
