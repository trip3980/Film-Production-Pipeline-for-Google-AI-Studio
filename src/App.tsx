// SPDX-License-Identifier: Apache-2.0
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  RotateCcw,
} from 'lucide-react';
import type { CraftBackstageSection } from './craft/CraftBackstage';
import type { CraftHelpTab } from './craft/CraftHelpModal';
import { CraftMenuBar } from './craft/CraftMenuBar';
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
  type CraftDocInspectSnapshot,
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
  compileProjectFlowSummary,
  compileProjectSceneFlowPackage,
  compileStandaloneSceneFlowQueueList,
  exportSceneFlowJson,
  exportSceneFlowMarkdown,
  formatScenePacketForCopy,
} from './lib/googleFlowCompiler';
import { ingestSingleOrBatchIngredients } from './lib/ingredientAutoPopulator';
import type { ScriptBeatSpec } from './lib/movieBibleData';
import { buildFlowIngredientsZip } from './lib/pdfIngredientSlicer';
import { buildMasterAssemblyPremiereXml } from './lib/premiereDailiesXml';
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
  tryLoadAutoloadWorkspaceJson,
} from './lib/saveSlotStore';
import {
  exportFullStudioBackupJson,
  getDefaultIngredientBlobDriver,
  restoreFullStudioBackupJson,
} from './lib/studioSettingsStore';
import {
  type SixShotBatchRange,
  buildSceneBlenderBlockoutPyScript,
} from './services/dualPromptCompiler';
import { buildProjectWorldSetsFromSceneInputs } from './services/blenderPrevizCompiler';
import {
  FLOW_PDF_REJECTION_TOAST,
  parseSceneLightingClock,
} from './services/flowMasterSheetEngine';
import {
  build4sPropCutawayInsertSpec,
  collectSceneRequiredPlates,
} from './services/plateAutoMatcher';
import {
  ingestLinkedPlatesFromFileList,
  ingestSingleFileForSlotLink,
  mergeIngestedStageFramesIntoProject,
  mergeLinkedPlatesIntoProject,
} from './services/plateLinkingService';
import {
  buildEnvironmentLineageGraph,
  buildSceneFrameBakeZipPacket,
} from './lib/stagecraft/craftStageProductionEngine';
import {
  applyManualPlateLinkWithScope,
  applyOneSwoopDirectorPatch,
  auditStudioProjectHeadless,
  autoHealProjectContinuityAndStage,
  buildShotConductorContextPacket,
  clearManualPlateLinkWithScope,
} from './lib/stagecraft/oneSwoopAgentBus';
import { buildCarbonBlenderBridgePythonAddon } from './lib/stagecraft/blenderBridgeAddonBuilder';
import type { OneSwoopDirectorPatchSpec } from './lib/stagecraft/stageTypes';
import {
  autoRelinkMezzanineDirectory,
  copyPlatePngToClipboard,
  getPersistedStudioRootHandle,
  ingestHollywoodFilesToDiskAndProject,
  ingestShotFootageDrop,
  mountStudioRootDirectory,
  purgeTranscodeQueue,
  scaffoldHollywoodProjectTree,
  stageCircledTakesForTranscode,
  stageScenePlatesToDisk,
  tryReadAutoloadWorkspaceFromStudioRoot,
} from './services/studioDiskService';
import type { HollywoodDropContext } from './services/hollywoodAssetPropagator';
import { auditCompiledSceneRenderSafety } from './services/renderSafetyAuditor';
import {
  getPrimarySceneBatchButtonLabel,
  getPromptModeWorkspaceMeta,
} from './services/promptModeViewHelpers';
import type {
  AnimeEnvironmentClusterRecord,
  FlowAssignedVoiceLockRecord,
  FlowMasterSheetRecord,
  LockedShotStageRecord,
  ManualSlotPlateLink,
  PlateApplyScope,
  ProjectPack,
  StageLocationLayoutSpec,
  TwoShotNaturalTransitionBridge,
} from './types/projectPack';
import type {
  DeferredHandheldPropCue,
  FlowSlotTargetAngle,
  LightingClock,
  PromptBubble,
  ShotDialogueLine,
  StudioPromptMode,
  VoiceoverFlowMode,
} from './types/promptBubbles';
import { buildSceneDocumentFromBibleSpec } from './lib/scriptcraft/scriptDoc';
import {
  createScriptCraftCommandSpecs,
  dispatchScriptCraftCommand,
} from './lib/scriptcraft/commandRegistry';
import { parseNumericStartPage } from './lib/scriptcraft/scriptGeom';
import {
  type PaginatedScenePreview,
  paginateSingleScene,
} from './lib/scriptcraft/scriptLayout';
import type { BubbleEditScope } from './components/bubbles/BubbleEditorPopover';
import { CascadingBubbleBar } from './components/bubbles/CascadingBubbleBar';
import { FlowShotCard } from './components/FlowShotCard';
import type { ProjectModalTab } from './components/NewProjectModal';
import type { NavigatorSceneRow } from './components/SceneNavigatorSidebar';
import { SceneRequiredPlatesBox } from './components/SceneRequiredPlatesBox';
import { SceneScriptPreviewPane } from './components/SceneScriptPreviewPane';
import { SelectedShotInspector } from './components/SelectedShotInspector';
import { StudioErrorBoundary } from './components/StudioErrorBoundary';
import { useModalFocusRestore } from './hooks/useModalFocusRestore';
import {
  copyTextSafe,
  downloadBinaryBytes,
  downloadBlobSafe,
  isAllowedFlowImagePlateFile,
  normalizeCanonicalShotId,
  parseJsonSafe,
} from './utils/exportSafe';
import { isZipArchiveFile } from './utils/zipReader';

const FlowMasterStitcherModal = lazy(() =>
  import('./components/FlowMasterStitcherModal').then((m) => ({
    default: m.FlowMasterStitcherModal,
  })),
);
const FountainImportModal = lazy(() =>
  import('./components/FountainImportModal').then((m) => ({
    default: m.FountainImportModal,
  })),
);
const NewProjectModal = lazy(() =>
  import('./components/NewProjectModal').then((m) => ({
    default: m.NewProjectModal,
  })),
);
const AddShotPromptModal = lazy(() =>
  import('./components/AddShotPromptModal').then((m) => ({
    default: m.AddShotPromptModal,
  })),
);
const ReferenceSheetPromptModal = lazy(() =>
  import('./components/ReferenceSheetPromptModal').then((m) => ({
    default: m.ReferenceSheetPromptModal,
  })),
);
const StressTestAuditModal = lazy(() =>
  import('./components/StressTestAuditModal').then((m) => ({
    default: m.StressTestAuditModal,
  })),
);
const GoogleFlowWorkspaceModal = lazy(() =>
  import('./components/GoogleFlowWorkspaceModal').then((m) => ({
    default: m.GoogleFlowWorkspaceModal,
  })),
);
const SaveSlotsModal = lazy(() =>
  import('./components/SaveSlotsModal').then((m) => ({
    default: m.SaveSlotsModal,
  })),
);
const CraftBackstage = lazy(() =>
  import('./craft/CraftBackstage').then((m) => ({
    default: m.CraftBackstage,
  })),
);
const CraftHistoryDrawer = lazy(() =>
  import('./craft/CraftHistoryDrawer').then((m) => ({
    default: m.CraftHistoryDrawer,
  })),
);
const CraftActionsPalette = lazy(() =>
  import('./craft/CraftActionsPalette').then((m) => ({
    default: m.CraftActionsPalette,
  })),
);
const CraftSettingsModal = lazy(() =>
  import('./craft/CraftSettingsModal').then((m) => ({
    default: m.CraftSettingsModal,
  })),
);
const CraftHelpModal = lazy(() =>
  import('./craft/CraftHelpModal').then((m) => ({
    default: m.CraftHelpModal,
  })),
);
const EditorialTurnoverModal = lazy(() =>
  import('./components/EditorialTurnoverModal').then((m) => ({
    default: m.EditorialTurnoverModal,
  })),
);
const SceneStoryboardStageWorkspace = lazy(() =>
  import('./components/SceneStoryboardStageWorkspace').then((m) => ({
    default: m.SceneStoryboardStageWorkspace,
  })),
);
const EnvironmentTriageDrawerModal = lazy(() =>
  import('./components/EnvironmentTriageDrawerModal').then((m) => ({
    default: m.EnvironmentTriageDrawerModal,
  })),
);
const StageProductionMasteringDrawer = lazy(() =>
  import('./components/StageProductionMasteringDrawer').then((m) => ({
    default: m.StageProductionMasteringDrawer,
  })),
);

const LEGACY_COMPLETED_SHOTS_KEY = 'open_reel_flow_v2_completed_shots';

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
  const [promptMode, setPromptMode] = useState<StudioPromptMode>('flow_2d');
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
  const [activeNleSuite, setActiveNleSuite] = useState<EditorialNleSuiteId>('craft_otio');

  // Calm Progressive-Disclosure Workspace State (Mutually Exclusive Right Rail)
  const [shotSearchQuery, setShotSearchQuery] = useState<string>('');
  const [showRemainingOnly, setShowRemainingOnly] = useState<boolean>(false);
  const [rightRailMode, setRightRailMode] = useState<'inspector' | 'script_preview' | null>(
    'inspector',
  );
  const [scriptPreviewSceneNumber, setScriptPreviewSceneNumber] = useState<number | null>(null);
  const [showScriptNotes, setShowScriptNotes] = useState<boolean>(false);
  const [selectedShotId, setSelectedShotId] = useState<string | null>(null);
  const [isSceneBubblesOpen, setIsSceneBubblesOpen] = useState<boolean>(false);
  const [isWorldStageOpen, setIsWorldStageOpen] = useState<boolean>(true);
  const [isSceneBatchMenuOpen, setIsSceneBatchMenuOpen] = useState<boolean>(false);
  const [copiedSceneActionLabel, setCopiedSceneActionLabel] = useState<string | null>(null);
  const [studioStatusBanner, setStudioStatusBanner] = useState<string | null>(null);
  const [crashRecoveryBanner, setCrashRecoveryBanner] = useState<string | null>(null);

  const sceneBatchMenuRef = useRef<HTMLDivElement | null>(null);
  const sceneCopyTimerRef = useRef<number | null>(null);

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

  // Craft Shell, Left Sidebar & Studio Modals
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
  const [masterStitcherState, setMasterStitcherState] = useState<{
    isOpen: boolean;
    handle?: `@${string}`;
    clock?: LightingClock | 'OUTFIT';
  }>({ isOpen: false });
  const [isSaveSlotsModalOpen, setIsSaveSlotsModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [isStressTestModalOpen, setIsStressTestModalOpen] = useState<boolean>(false);
  const [isFlowWorkspaceModalOpen, setIsFlowWorkspaceModalOpen] = useState<boolean>(false);
  const [turnoverModalState, setTurnoverModalState] = useState<{
    isOpen: boolean;
    tab: 'facing_page' | 'turnover_files';
  }>({ isOpen: false, tab: 'facing_page' });
  const [isStoryboardStageOpen, setIsStoryboardStageOpen] = useState<boolean>(false);
  const [isEnvironmentTriageOpen, setIsEnvironmentTriageOpen] = useState<boolean>(false);
  const [isStageMasteringOpen, setIsStageMasteringOpen] = useState<boolean>(false);
  const [studioRootHandle, setStudioRootHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const packImportInputRef = useRef<HTMLInputElement | null>(null);
  const globalIngredientsInputRef = useRef<HTMLInputElement | null>(null);
  const globalPlatesFolderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (sceneCopyTimerRef.current !== null) {
        window.clearTimeout(sceneCopyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isSceneBatchMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (sceneBatchMenuRef.current && !sceneBatchMenuRef.current.contains(e.target as Node)) {
        setIsSceneBatchMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSceneBatchMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isSceneBatchMenuOpen]);

  // Hydrate Auto-Save workspace, History Journal, Crash Recovery & craft-settings from IndexedDB on boot
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      try {
        const [autoSnap, loadedCraft, persistedRoot] = await Promise.all([
          loadAutoSaveSnapshot(),
          loadCraftSettingsWithReport(),
          getPersistedStudioRootHandle(),
        ]);
        const recovery = await evaluateStartupSessionRecovery({
          primaryAutoSave: autoSnap,
          currentSessionId: sessionIdRef.current,
        });
        if (cancelled) return;

        if (persistedRoot) {
          setStudioRootHandle(persistedRoot);
        }
        setCraftSettings(loadedCraft.settings);
        setCraftLoadReport(loadedCraft.report);
        setActiveNleSuite(loadedCraft.settings.flow_editorial.defaultNleSuite);

        const recoveredSnap = recovery.restoredSnapshot;
        const autoloadSnap = !recoveredSnap
          ? await tryLoadAutoloadWorkspaceJson({
              readTextFromDisk: persistedRoot
                ? () => tryReadAutoloadWorkspaceFromStudioRoot(persistedRoot)
                : undefined,
            })
          : null;
        if (cancelled) return;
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
        } else if (autoloadSnap && autoloadSnap.projects.length > 0) {
          bootProjects = autoloadSnap.projects;
          bootProjectId = autoloadSnap.activeProjectId;
          bootSceneNumber = autoloadSnap.selectedSceneNumber;
          bootFlowMode = autoloadSnap.flowMode;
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

  // Live Object-URL Thumbnail Cache for 16:9 Master PNGs across Storyboard & Right Inspector
  const [masterThumbUrlsByKey, setMasterThumbUrlsByKey] = useState<Map<string, string>>(
    () => new Map(),
  );

  useEffect(() => {
    let cancelled = false;
    const urlsToRevoke: string[] = [];

    const loadThumbnails = async () => {
      try {
        const records = await getDefaultIngredientBlobDriver().listProjectBlobs(
          activeProject.projectId,
        );
        if (cancelled) return;
        const nextMap = new Map<string, string>();
        for (const rec of records) {
          const url = URL.createObjectURL(rec.blob);
          urlsToRevoke.push(url);
          nextMap.set(rec.assetId, url);
          if (!rec.assetId.includes('::MASTER::') && !nextMap.has(rec.handle)) {
            nextMap.set(rec.handle, url);
          }
        }
        setMasterThumbUrlsByKey(nextMap);
      } catch {
        if (!cancelled) {
          setMasterThumbUrlsByKey(new Map());
        }
      }
    };

    void loadThumbnails();
    return () => {
      cancelled = true;
      for (const url of urlsToRevoke) {
        URL.revokeObjectURL(url);
      }
    };
  }, [activeProject.projectId, blobCacheVersion]);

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
  const latestCraftSettingsRef = useRef<CraftSettingsDocument>(craftSettings);
  latestCraftSettingsRef.current = craftSettings;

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
    ]).catch(() => {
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
    const latestSnap = latestWorkspaceRef.current;
    const resolvedProjectId = params.nextActiveProjectId ?? latestSnap.activeProjectId;
    const resolvedProj =
      params.nextProjects.find((p) => p.projectId === resolvedProjectId) ?? params.nextProjects[0];
    const resolvedScene = Math.max(
      1,
      Math.min(
        resolvedProj?.scenes.length ?? 1,
        params.nextSceneNumber ?? latestSnap.selectedSceneNumber,
      ),
    );
    const resolvedFlowMode = params.nextFlowMode ?? latestSnap.flowMode;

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
    extra?: { nextSceneNumber?: number; targetProjectId?: string },
  ) => {
    const latest = latestWorkspaceRef.current;
    const targetProjectId = extra?.targetProjectId ?? latest.activeProjectId;
    const nowIso = new Date().toISOString();
    const nextProjects = latest.projects.map((p) =>
      p.projectId === targetProjectId ? { ...updater(p), updatedAtIso: nowIso } : p,
    );
    commitWorkspaceMutation({
      nextProjects,
      actionLabel,
      nextSceneNumber: extra?.nextSceneNumber,
    });
  };

  const handleRenameProjectTitle = (nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed || trimmed === activeProject.projectTitle) return;
    updateActiveProject(`Renamed Project (${trimmed})`, (proj) => ({
      ...proj,
      projectTitle: trimmed,
    }));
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
    masterStitcherState.isOpen ||
    isSaveSlotsModalOpen ||
    isSettingsModalOpen ||
    isStressTestModalOpen ||
    isFlowWorkspaceModalOpen ||
    turnoverModalState.isOpen ||
    isStoryboardStageOpen ||
    isEnvironmentTriageOpen ||
    isStageMasteringOpen;

  useModalFocusRestore(anyModalOpen);

  const closeAllStudioModals = () => {
    setIsBackstageOpen(false);
    setIsHistoryDrawerOpen(false);
    setIsActionsPaletteOpen(false);
    setIsHelpModalOpen(false);
    setIsFountainModalOpen(false);
    setProjectModalState((prev) => ({ ...prev, isOpen: false }));
    setIsAddShotModalOpen(false);
    setRefPromptModalState((prev) => ({ ...prev, isOpen: false }));
    setMasterStitcherState((prev) => ({ ...prev, isOpen: false }));
    setIsSaveSlotsModalOpen(false);
    setIsSettingsModalOpen(false);
    setIsStressTestModalOpen(false);
    setIsFlowWorkspaceModalOpen(false);
    setTurnoverModalState((prev) => ({ ...prev, isOpen: false }));
    setIsStoryboardStageOpen(false);
    setIsEnvironmentTriageOpen(false);
    setIsStageMasteringOpen(false);
  };

  const allRoadmaps = useMemo(() => {
    const map: Record<number, ReturnType<typeof resolveProjectSceneRoadmap>> = {};
    for (const s of activeProject.scenes) {
      map[s.sceneNumber] = resolveProjectSceneRoadmap(activeProject, s.sceneNumber);
    }
    return map;
  }, [activeProject]);

  const worldSets = useMemo(
    () =>
      buildProjectWorldSetsFromSceneInputs(
        activeProject.scenes.map((scene) => {
          const rm = allRoadmaps[scene.sceneNumber];
          const primaryRoom = rm?.primarySceneIngredient;
          const clock = parseSceneLightingClock(
            scene.slugline,
            scene.era,
            Boolean(rm?.isNocturnalFloresHouse),
          );
          return {
            sceneNumber: scene.sceneNumber,
            slugline: scene.slugline,
            lightingClock: clock,
            primaryRoomHandle: primaryRoom?.handle ?? '@Scene_World_01',
            primaryRoomLabel: primaryRoom?.label ?? scene.slugline,
            negativeSurfaceLock: primaryRoom?.negativeSurfaceLock,
          };
        }),
      ),
    [activeProject.scenes, allRoadmaps],
  );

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

  // Keep selectedShotId synced to a valid shot in the active scene
  useEffect(() => {
    if (activeScenePackage.shots.length === 0) {
      setSelectedShotId(null);
      return;
    }
    if (!selectedShotId || !activeScenePackage.shots.some((s) => s.shotId === selectedShotId)) {
      setSelectedShotId(activeScenePackage.shots[0].shotId);
    }
  }, [activeScenePackage.shots, selectedShotId]);

  const activeSceneSafetyAudit = useMemo(
    () =>
      auditCompiledSceneRenderSafety(activeScenePackage, {
        isGoldStandard: activeProject.isBuiltInGoldStandard,
      }),
    [activeScenePackage, activeProject.isBuiltInGoldStandard],
  );

  const activeRawCuts = activeScenePackage.rawCuts;

  // Deterministic US Letter ScriptCraft slices, start pages & eighths per scene (< 2 ms)
  const sceneScriptSlicesByNumber = useMemo(() => {
    const slices: Record<
      number,
      {
        slice: ReturnType<typeof buildSceneDocumentFromBibleSpec>;
        startPage: number;
        eighthsLabel: string;
      }
    > = {};
    let runningStartPage = 1;
    for (const scene of activeProject.scenes) {
      const startPage = parseNumericStartPage(scene.pages, runningStartPage);
      const slice = buildSceneDocumentFromBibleSpec(scene, {
        charactersByKey: activeProject.charactersByKey,
        overrideBeats: customBeatsByScene[scene.sceneNumber],
      });
      const basePreview = paginateSingleScene(slice, {
        startPage,
        showNotes: false,
      });
      slices[scene.sceneNumber] = {
        slice,
        startPage,
        eighthsLabel: basePreview.eighthsLabel,
      };
      runningStartPage = startPage + Math.max(1, basePreview.pageCount);
    }
    return slices;
  }, [activeProject.scenes, activeProject.charactersByKey, customBeatsByScene]);

  const activeScriptPreview: PaginatedScenePreview | null = useMemo(() => {
    if (rightRailMode !== 'script_preview') return null;
    const targetNum = scriptPreviewSceneNumber ?? clampedSelectedSceneNumber;
    const entry = sceneScriptSlicesByNumber[targetNum];
    if (!entry) return null;
    return paginateSingleScene(entry.slice, {
      startPage: entry.startPage,
      showNotes: showScriptNotes,
    });
  }, [
    rightRailMode,
    scriptPreviewSceneNumber,
    clampedSelectedSceneNumber,
    sceneScriptSlicesByNumber,
    showScriptNotes,
  ]);

  const navigatorRows: NavigatorSceneRow[] = useMemo(() => {
    const linkedPlates = Object.values(activeProject.linkedPlatesById ?? {});
    const flowMasters = Object.values(activeProject.flowMasterSheetsById ?? {});
    const masterHandles = new Set(flowMasters.map((m) => m.handle));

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
      const roadmap = allRoadmaps[scene.sceneNumber];
      const hasLinkedFolderPlate = linkedPlates.some((pl) =>
        pl.sceneNumbers.includes(scene.sceneNumber),
      );
      const hasStitchedMaster = Boolean(
        roadmap?.allSceneIngredients.some((ing) => masterHandles.has(ing.handle)),
      );
      return {
        scene,
        roadmap,
        cutCount,
        completedShotsCount: completedCount,
        hasFountainOverride: Boolean(customBeatsByScene[scene.sceneNumber]?.length),
        hasDirectorOverride: Boolean(directorOverridesByScene[scene.sceneNumber]?.length),
        pacingMode: pState.effectivePacingMode,
        eighthsLabel: sceneScriptSlicesByNumber[scene.sceneNumber]?.eighthsLabel,
        hasLinkedPlates: hasLinkedFolderPlate || hasStitchedMaster,
      };
    });
  }, [
    activeProject,
    allRoadmaps,
    globalSummary,
    completedShotIds,
    customBeatsByScene,
    directorOverridesByScene,
    sceneScriptSlicesByNumber,
  ]);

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
        if (q) {
          const dialogueText = shot.dialogueLines
            .map((l) => `${l.speaker} ${l.speakerHandle ?? ''} ${l.text}`)
            .join(' ');
          const slotBadges = shot.flowReferenceSlots
            .map((s) => `${s.humanDisplayBadge} ${s.masterFilename}`)
            .join(' ');
          const haystack = `${shot.shotId} ${shot.dailyFilename} ${shot.title} ${shot.shotPurpose} ${shot.triggerLabel} ${shot.lensMm} ${shot.allHandles.join(' ')} ${slotBadges} ${shot.plainDirectionPrompt} ${shot.flowPrompt} ${shot.voiceoverEditorialLine ?? ''} ${dialogueText}`.toLowerCase();
          return haystack.includes(q);
        }
        return true;
      });
  }, [
    activeScenePackage.shots,
    activeRawCuts,
    shotSearchQuery,
    showRemainingOnly,
    completedShotIds,
  ]);

  const selectedShotEntry = useMemo(() => {
    if (activeScenePackage.shots.length === 0) return null;
    const foundIndex = activeScenePackage.shots.findIndex((s) => s.shotId === selectedShotId);
    const resolvedIndex = foundIndex >= 0 ? foundIndex : 0;
    return {
      shot: activeScenePackage.shots[resolvedIndex],
      rawCut: activeRawCuts[resolvedIndex] ?? activeRawCuts[0],
      index: resolvedIndex,
    };
  }, [activeScenePackage.shots, activeRawCuts, selectedShotId]);

  const activeSceneCompletedCount = useMemo(
    () => activeScenePackage.shots.filter((s) => Boolean(completedShotIds[s.shotId])).length,
    [activeScenePackage.shots, completedShotIds],
  );

  const flashSceneCopyLabel = (label: string) => {
    if (sceneCopyTimerRef.current !== null) {
      window.clearTimeout(sceneCopyTimerRef.current);
    }
    setCopiedSceneActionLabel(label);
    sceneCopyTimerRef.current = window.setTimeout(() => {
      sceneCopyTimerRef.current = null;
      setCopiedSceneActionLabel(null);
    }, 1800);
  };

  const includePlateHandlesOnCopy = activeProject.includePlateHandlesOnCopy ?? true;

  const handleCopyEntireSceneAsOnePrompt = async () => {
    const packet = formatScenePacketForCopy(activeScenePackage, {
      promptMode: 'flow_2d',
      includePlateHandlesOnCopy,
      includeFlowAgentCollectionDirective,
    });
    const ok = await copyTextSafe(packet);
    if (ok) {
      flashSceneCopyLabel(`Copied 2D Scene (${activeScenePackage.totalCuts})`);
    }
  };

  const handleCopyStandaloneFlowQueueList = async () => {
    const queueText = compileStandaloneSceneFlowQueueList(activeScenePackage, undefined, {
      includePlateHandlesOnCopy,
    });
    const ok = await copyTextSafe(queueText);
    if (ok) {
      flashSceneCopyLabel(`Copied Queue (${activeScenePackage.totalCuts})`);
    }
  };

  const handleCopyAllSceneBlenderPrompts = async () => {
    const packet = formatScenePacketForCopy(activeScenePackage, {
      promptMode: 'blender_3d',
      includePlateHandlesOnCopy,
    });
    const ok = await copyTextSafe(packet);
    if (ok) {
      flashSceneCopyLabel(`Copied 3D Scene (${activeScenePackage.totalCuts})`);
    }
  };

  const handleCopyFlowSixShotBatch = async (batch: SixShotBatchRange) => {
    const packet = formatScenePacketForCopy(activeScenePackage, {
      promptMode: 'flow_2d',
      batchRange: batch,
      includePlateHandlesOnCopy,
      includeFlowAgentCollectionDirective,
    });
    const ok = await copyTextSafe(packet);
    if (ok) {
      flashSceneCopyLabel(`Copied Batch ${batch.batchIndex} (${batch.startShotNumber}–${batch.endShotNumber})`);
    }
  };

  const handleCopyBlenderSixShotBatch = async (batch: SixShotBatchRange) => {
    const packet = formatScenePacketForCopy(activeScenePackage, {
      promptMode: 'blender_3d',
      batchRange: batch,
      includePlateHandlesOnCopy,
    });
    const ok = await copyTextSafe(packet);
    if (ok) {
      flashSceneCopyLabel(`Copied 3D Batch ${batch.batchIndex} (${batch.startShotNumber}–${batch.endShotNumber})`);
    }
  };

  const handlePrimaryCopySceneBatch = async () => {
    const firstBatch = activeScenePackage.sixShotBatches[0];
    if (promptMode === 'blender_3d') {
      if (firstBatch) {
        await handleCopyBlenderSixShotBatch(firstBatch);
      } else {
        await handleCopyAllSceneBlenderPrompts();
      }
      return;
    }
    if (firstBatch) {
      await handleCopyFlowSixShotBatch(firstBatch);
    } else {
      await handleCopyEntireSceneAsOnePrompt();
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

  const handleChangeSlotTargetAngle = (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    angle: FlowSlotTargetAngle,
  ) => {
    updateActiveProject(
      `Set ${shotId} Slot ${slotNumber} Target Angle (${angle})`,
      (proj) => {
        const nextByShot = { ...(proj.shotSlotTargetAnglesByShotId ?? {}) };
        const existingSlots = { ...(nextByShot[shotId] ?? {}) };
        if (angle === 'auto') {
          delete existingSlots[slotNumber];
        } else {
          existingSlots[slotNumber] = angle;
        }
        if (Object.keys(existingSlots).length === 0) {
          delete nextByShot[shotId];
        } else {
          nextByShot[shotId] = existingSlots;
        }
        return {
          ...proj,
          shotSlotTargetAnglesByShotId: nextByShot,
        };
      },
    );
  };

  const handleSaveCustomCompiledPrompt = (
    shotId: string,
    mode: StudioPromptMode,
    text: string,
  ) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    if (mode === 'blender_3d') {
      updateActiveProject(`Saved Custom 3D Previz Prompt (${shotId})`, (proj) => ({
        ...proj,
        customBlenderPromptByShotId: {
          ...(proj.customBlenderPromptByShotId ?? {}),
          [shotId]: cleaned,
        },
      }));
      return;
    }
    updateActiveProject(`Saved Custom 2D Flow Prompt (${shotId})`, (proj) => ({
      ...proj,
      customFlowPromptByShotId: {
        ...(proj.customFlowPromptByShotId ?? {}),
        [shotId]: cleaned,
      },
    }));
  };

  const handleToggleIncludePlateHandlesOnCopy = (enabled: boolean) => {
    updateActiveProject(
      enabled
        ? 'Enabled @Plate Handles When Copying Prompts'
        : 'Disabled @Plate Handles When Copying Prompts (Plain-English Mode)',
      (proj) => ({
        ...proj,
        includePlateHandlesOnCopy: enabled,
      }),
    );
  };

  const handleLinkPlatesFolder = async (fileList: FileList | readonly File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const filesSnapshot = Array.from(fileList);
    const targetProject = activeProject;
    try {
      const result = await ingestLinkedPlatesFromFileList(filesSnapshot, targetProject);
      if (result.linkedRecords.length === 0 && result.ingestedStageFrames.length === 0) {
        if (latestWorkspaceRef.current.activeProjectId === targetProject.projectId) {
          setStudioStatusBanner(result.statusMessage);
        }
        return;
      }
      setBlobCacheVersion((v) => v + 1);
      const summaryParts: string[] = [];
      if (result.linkedRecords.length > 0) {
        summaryParts.push(`${result.linkedRecords.length} Reference Plates`);
      }
      if (result.ingestedStageFrames.length > 0) {
        summaryParts.push(`${result.ingestedStageFrames.length} Approved Frame-0 StageRefs`);
      }
      updateActiveProject(
        `Linked ${summaryParts.join(' + ')} (${result.matchedSceneCount} scenes)`,
        (proj) => {
          let nextProj = mergeLinkedPlatesIntoProject(proj, result.linkedRecords);
          nextProj = mergeIngestedStageFramesIntoProject(nextProj, result.ingestedStageFrames);
          return nextProj;
        },
        { targetProjectId: targetProject.projectId },
      );
      if (latestWorkspaceRef.current.activeProjectId === targetProject.projectId) {
        setStudioStatusBanner(result.statusMessage);
      }
    } catch (err) {
      if (latestWorkspaceRef.current.activeProjectId === targetProject.projectId) {
        setStudioStatusBanner(
          err instanceof Error ? err.message : 'Unable to link reference plates folder.',
        );
      }
    }
  };

  const handleLinkSlotPlate = (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    link: ManualSlotPlateLink,
    scope: PlateApplyScope,
  ) => {
    const scopeLabel =
      scope === 'scene_onward'
        ? `${activeScenePackage.sceneCode} Onward`
        : scope === 'scene'
          ? activeScenePackage.sceneCode
          : shotId;
    updateActiveProject(
      `Linked ${link.humanDisplayBadge} to ${scopeLabel} Slot ${slotNumber}`,
      (proj) =>
        applyManualPlateLinkWithScope(proj, {
          shotId,
          sceneNumber: clampedSelectedSceneNumber,
          slotNumber,
          link,
          scope,
        }),
    );
  };

  const handleClearManualSlotLink = (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    scope: PlateApplyScope,
  ) => {
    const scopeLabel =
      scope === 'scene_onward'
        ? `${activeScenePackage.sceneCode} Onward`
        : scope === 'scene'
          ? activeScenePackage.sceneCode
          : shotId;
    updateActiveProject(`Reset ${scopeLabel} Slot ${slotNumber} to Auto Link`, (proj) =>
      clearManualPlateLinkWithScope(proj, {
        shotId,
        sceneNumber: clampedSelectedSceneNumber,
        slotNumber,
        scope,
      }),
    );
  };

  const handleDropFilesOnSlot = async (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    files: FileList | readonly File[],
    scope: PlateApplyScope = 'shot',
  ) => {
    const fileArr = Array.from(files);
    if (fileArr.some((f) => isZipArchiveFile(f))) {
      await handleLinkPlatesFolder(fileArr);
      return;
    }
    const hasPdf = fileArr.some(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    const validImage = fileArr.find((f) => isAllowedFlowImagePlateFile(f));
    if (!validImage) {
      if (hasPdf) {
        setStudioStatusBanner(FLOW_PDF_REJECTION_TOAST);
      }
      return;
    }

    const targetProject = activeProject;
    const targetSceneNumber = clampedSelectedSceneNumber;
    const targetSceneCode = activeScenePackage.sceneCode;
    const scopeLabel =
      scope === 'scene_onward'
        ? `${targetSceneCode} Onward`
        : scope === 'scene'
          ? targetSceneCode
          : shotId;
    try {
      const { plateRecord, manualLink } = await ingestSingleFileForSlotLink(
        validImage,
        targetProject,
        targetSceneNumber,
      );
      setBlobCacheVersion((v) => v + 1);
      updateActiveProject(
        `Dropped ${manualLink.humanDisplayBadge} onto ${scopeLabel} Slot ${slotNumber}`,
        (proj) => {
          const withLinked: ProjectPack = {
            ...proj,
            linkedPlatesById: {
              ...(proj.linkedPlatesById ?? {}),
              [plateRecord.plateId]: plateRecord,
            },
          };
          return applyManualPlateLinkWithScope(withLinked, {
            shotId,
            sceneNumber: targetSceneNumber,
            slotNumber,
            link: manualLink,
            scope,
          });
        },
        { targetProjectId: targetProject.projectId },
      );
      setStudioStatusBanner(`Linked ${manualLink.humanDisplayBadge} to ${scopeLabel} Slot ${slotNumber}.`);
    } catch (err) {
      setStudioStatusBanner(
        err instanceof Error ? err.message : FLOW_PDF_REJECTION_TOAST,
      );
    }
  };

  const handleSaveStageState = (patch: {
    locationKey: string;
    locationSpec: StageLocationLayoutSpec;
    lockedShotsByShotId: Record<string, LockedShotStageRecord>;
    transitionBridgesByShotId?: Record<string, TwoShotNaturalTransitionBridge>;
  }) => {
    updateActiveProject(
      `Saved 3D Stage & Blueprint State (${activeScenePackage.sceneCode} · ${patch.locationSpec.locationName})`,
      (proj) => {
        const nextLocations: Record<string, StageLocationLayoutSpec> = {
          ...(proj.stageLocationsByKey ?? {}),
          [patch.locationKey]: patch.locationSpec,
        };
        const lineage = buildEnvironmentLineageGraph(nextLocations);
        for (const [k, node] of Object.entries(lineage)) {
          if (nextLocations[k]) {
            nextLocations[k] = {
              ...nextLocations[k],
              relatedToLocationKey: node.relatedToLocationKey,
              compoundFamilyName: node.compoundFamilyName,
            };
          }
        }
        return {
          ...proj,
          stageLocationsByKey: nextLocations,
          lockedStageShotsByShotId: {
            ...(proj.lockedStageShotsByShotId ?? {}),
            ...patch.lockedShotsByShotId,
          },
          twoShotTransitionBridgesByShotId: patch.transitionBridgesByShotId
            ? {
                ...(proj.twoShotTransitionBridgesByShotId ?? {}),
                ...patch.transitionBridgesByShotId,
              }
            : proj.twoShotTransitionBridgesByShotId,
        };
      },
    );
    setStudioStatusBanner(
      `Saved ${activeScenePackage.sceneCode} 3D Storyboard & #FAF5E8 Blueprint layout (${Object.keys(patch.lockedShotsByShotId).length} locked Frame-0 shots).`,
    );
  };

  const handleApproveEnvironmentCluster = (cluster: AnimeEnvironmentClusterRecord) => {
    updateActiveProject(
      `Approved Environment Cluster (${cluster.clusterLabel} · ${cluster.weatherPresetId})`,
      (proj) => {
        const nextClusters = {
          ...(proj.environmentClustersById ?? {}),
          [cluster.clusterId]: cluster,
        };
        const nextLocations = { ...(proj.stageLocationsByKey ?? {}) };
        for (const scNum of cluster.sceneNumbers) {
          const sc = proj.scenes.find((s) => s.sceneNumber === scNum);
          const locKey = sc?.locationKey;
          if (locKey && nextLocations[locKey]) {
            nextLocations[locKey] = {
              ...nextLocations[locKey],
              backdropBinding: {
                clusterId: cluster.clusterId,
                compositeRelPath: cluster.compositeRelPath,
                skyRelPath: cluster.skyRelPath,
                horizonPolesRelPath: cluster.horizonPolesRelPath,
                treesGrassRelPath: cluster.treesGrassRelPath,
                facadeAtlasRelPath: cluster.facadeAtlasRelPath,
                sunRgb: cluster.sunRgb,
                shadowRgb: cluster.shadowRgb,
                approvedAtIso: cluster.approvedAtIso,
              },
            };
          }
        }
        return {
          ...proj,
          environmentClustersById: nextClusters,
          stageLocationsByKey: nextLocations,
        };
      },
    );
    setStudioStatusBanner(
      `Approved ${cluster.clusterLabel} (${cluster.sceneNumbers.length} scene(s)) into 01_PLATES/Locations/ & Three.js backdrop stage.`,
    );
  };

  const handleApproveAllEnvironmentClusters = (clusters: AnimeEnvironmentClusterRecord[]) => {
    if (clusters.length === 0) return;
    updateActiveProject(`Approved All ${clusters.length} Environment Clusters`, (proj) => {
      const nextClusters = { ...(proj.environmentClustersById ?? {}) };
      const nextLocations = { ...(proj.stageLocationsByKey ?? {}) };
      for (const cluster of clusters) {
        nextClusters[cluster.clusterId] = cluster;
        for (const scNum of cluster.sceneNumbers) {
          const sc = proj.scenes.find((s) => s.sceneNumber === scNum);
          const locKey = sc?.locationKey;
          if (locKey && nextLocations[locKey]) {
            nextLocations[locKey] = {
              ...nextLocations[locKey],
              backdropBinding: {
                clusterId: cluster.clusterId,
                compositeRelPath: cluster.compositeRelPath,
                skyRelPath: cluster.skyRelPath,
                horizonPolesRelPath: cluster.horizonPolesRelPath,
                treesGrassRelPath: cluster.treesGrassRelPath,
                facadeAtlasRelPath: cluster.facadeAtlasRelPath,
                sunRgb: cluster.sunRgb,
                shadowRgb: cluster.shadowRgb,
                approvedAtIso: cluster.approvedAtIso,
              },
            };
          }
        }
      }
      return {
        ...proj,
        environmentClustersById: nextClusters,
        stageLocationsByKey: nextLocations,
      };
    });
    setStudioStatusBanner(`Approved all ${clusters.length} Ghibli & urban/road environment clusters.`);
  };

  const handleSaveTwoShotTransitionBridge = (bridge: TwoShotNaturalTransitionBridge) => {
    updateActiveProject(
      `Linked 2-Shot Threshold Bridge (${bridge.departureShotId} → ${bridge.arrivalShotId})`,
      (proj) => ({
        ...proj,
        twoShotTransitionBridgesByShotId: {
          ...(proj.twoShotTransitionBridgesByShotId ?? {}),
          [bridge.departureShotId]: bridge,
        },
      }),
    );
    setStudioStatusBanner(
      `Linked 2-Shot Natural Threshold Bridge (${bridge.departureShotId} → ${bridge.arrivalShotId} across ${bridge.naturalThresholdPortalLabel}).`,
    );
  };

  const handleRemoveTwoShotTransitionBridge = (departureShotId: string) => {
    updateActiveProject(
      `Reverted ${departureShotId} to Single-Shot Frame 0 Lock`,
      (proj) => {
        const nextBridges = { ...(proj.twoShotTransitionBridgesByShotId ?? {}) };
        delete nextBridges[departureShotId];
        return {
          ...proj,
          twoShotTransitionBridgesByShotId: nextBridges,
        };
      },
    );
    setStudioStatusBanner(`Reverted ${departureShotId} strictly to FRAMES_SINGLE_SHOT_LOCK.`);
  };

  const handleSaveFlowVoiceLockPreset = (record: FlowAssignedVoiceLockRecord) => {
    updateActiveProject(
      `Saved Flow Voice Lock (${record.characterDisplayName} → ${record.flowUiAssignedVoiceName})`,
      (proj) => ({
        ...proj,
        flowVoiceLocksByGroup: {
          ...(proj.flowVoiceLocksByGroup ?? {}),
          [record.voiceGroupId]: record,
        },
      }),
    );
    setStudioStatusBanner(
      `Locked speaking voice "${record.flowUiAssignedVoiceName}" across ${(record.linkedHandles ?? []).length} look plate(s) for ${record.characterDisplayName}.`,
    );
  };

  const handleExportActiveSceneFrameBakeZip = () => {
    const packet = buildSceneFrameBakeZipPacket({
      projectTitle: activeProject.projectTitle,
      sceneNumber: activeScenePackage.sceneNumber,
      sceneTitle: activeScenePackage.slugline || activeScenePackage.title,
      shots: activeScenePackage.shots.map((shot) => ({
        shotId: shot.shotId,
        sceneNumber: activeScenePackage.sceneNumber,
        shotNumber: shot.shotNumber,
        flowInputMode: shot.flowInputMode ?? 'FRAMES_SINGLE_SHOT_LOCK',
        transitionBridge: shot.transitionBridge ?? null,
        referencedPlateHandles: shot.allHandles,
        keyframeBakePrompt:
          activeProject.lockedStageShotsByShotId?.[shot.shotId]?.nanoBananaKeyframePrompt ||
          shot.plainDirectionPrompt,
      })),
    });
    downloadBinaryBytes(packet.zipFilename, packet.zipBytes, 'application/zip');
    setStudioStatusBanner(
      `Downloaded ${packet.zipFilename} (${packet.includedFiles.length} Frame-0 packet files).`,
    );
  };

  const handleInsert4sPropCutaway = (
    shotIndex: number,
    deferredProp: DeferredHandheldPropCue,
  ) => {
    const anchorCut = activeRawCuts[shotIndex] ?? null;
    const spec = build4sPropCutawayInsertSpec({
      deferredProp,
      anchorCut,
      roadmap: activeScenePackage.roadmap,
    });
    const newShotId = `${activeScenePackage.sceneCode}_SH${String(shotIndex + 2).padStart(2, '0')}`;
    updateActiveProject(`Inserted 4s Close-Up Prop Cutaway (${newShotId})`, (proj) => {
      const current = proj.sceneShotOverrides[clampedSelectedSceneNumber] ?? activeRawCuts;
      const updatedCuts = insertDirectorShotBelow(
        clampedSelectedSceneNumber,
        current,
        shotIndex,
        spec.insertParams,
      );
      const nextShotLinks = { ...(proj.shotManualSlotLinksByShotId ?? {}) };
      nextShotLinks[newShotId] = {
        ...(nextShotLinks[newShotId] ?? {}),
        3: spec.slot3ManualLink,
      };
      return {
        ...proj,
        sceneShotOverrides: {
          ...proj.sceneShotOverrides,
          [clampedSelectedSceneNumber]: updatedCuts,
        },
        shotManualSlotLinksByShotId: nextShotLinks,
      };
    });
    setSelectedShotId(newShotId);
    setStudioStatusBanner(
      `Inserted ${newShotId} (4s 85mm Close-Up Prop Cutaway for ${deferredProp.label}).`,
    );
  };

  const handleResetShotLinks = (shotId: string) => {
    updateActiveProject(`Reset Shot Links (${shotId})`, (proj) => {
      const nextAngles = { ...(proj.shotSlotTargetAnglesByShotId ?? {}) };
      const nextSlotLinks = { ...(proj.shotManualSlotLinksByShotId ?? {}) };
      delete nextAngles[shotId];
      delete nextSlotLinks[shotId];
      return {
        ...proj,
        shotSlotTargetAnglesByShotId: nextAngles,
        shotManualSlotLinksByShotId: nextSlotLinks,
      };
    });
    setStudioStatusBanner(`Restored automatic plate linking on ${shotId}.`);
  };

  const handleResetAllShotEdits = (shotId: string) => {
    updateActiveProject(`Reset All Shot Edits (${shotId})`, (proj) => {
      const nextFlow = { ...(proj.customFlowPromptByShotId ?? {}) };
      const nextBlender = { ...(proj.customBlenderPromptByShotId ?? {}) };
      const nextShotBubbles = { ...(proj.shotPromptBubblesByShotId ?? {}) };
      const nextShotDirty = { ...(proj.shotBubbleDirtyByShotId ?? {}) };
      const nextDialogue = { ...(proj.shotDialogueByShotId ?? {}) };
      const nextDialogueDirty = { ...(proj.shotDialogueDirtyByShotId ?? {}) };
      const nextAngles = { ...(proj.shotSlotTargetAnglesByShotId ?? {}) };
      const nextSlotLinks = { ...(proj.shotManualSlotLinksByShotId ?? {}) };
      delete nextFlow[shotId];
      delete nextBlender[shotId];
      delete nextShotBubbles[shotId];
      delete nextShotDirty[shotId];
      delete nextDialogue[shotId];
      delete nextDialogueDirty[shotId];
      delete nextAngles[shotId];
      delete nextSlotLinks[shotId];
      return {
        ...proj,
        customFlowPromptByShotId: nextFlow,
        customBlenderPromptByShotId: nextBlender,
        shotPromptBubblesByShotId: nextShotBubbles,
        shotBubbleDirtyByShotId: nextShotDirty,
        shotDialogueByShotId: nextDialogue,
        shotDialogueDirtyByShotId: nextDialogueDirty,
        shotSlotTargetAnglesByShotId: nextAngles,
        shotManualSlotLinksByShotId: nextSlotLinks,
      };
    });
  };

  const handleMasterSheetSaved = (record: FlowMasterSheetRecord, statusMessage: string) => {
    updateActiveProject(`Built 16:9 Master PNG (${record.masterFilename})`, (proj) => ({
      ...proj,
      flowMasterSheetsById: {
        ...(proj.flowMasterSheetsById ?? {}),
        [record.masterId]: record,
      },
    }));
    setBlobCacheVersion((v) => v + 1);
    setStudioStatusBanner(statusMessage);
  };

  const handleMountStudioRoot = async () => {
    try {
      const result = await mountStudioRootDirectory();
      if (result.mode === 'directory_handle' && result.handle) {
        setStudioRootHandle(result.handle);
        setActiveRailTab('DISK_TREE');
        setIsSidebarCollapsed(false);
        setStudioStatusBanner(
          `Mounted Studio Root folder "${result.name}" and verified ${result.createdFolderCount} post-production folders (00_ADMIN_SCRIPT..08_TURNOVER).`,
        );
      } else {
        setActiveRailTab('DISK_TREE');
        setIsSidebarCollapsed(false);
        setStudioStatusBanner(
          `Direct folder access is restricted in this browser frame — downloaded ${result.name} (${result.createdFolderCount} studio folders).`,
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setStudioStatusBanner(
        err instanceof Error ? err.message : 'Unable to mount Studio Root directory.',
      );
    }
  };

  const handleIngestShotFootageDrop = async (shotId: string, file: File) => {
    const canonicalId = normalizeCanonicalShotId(shotId);
    const shotEntry = activeScenePackage.shots.find((s) => s.shotId === canonicalId);
    const sceneNumber = shotEntry?.sceneNumber ?? clampedSelectedSceneNumber;
    const shotNumber =
      shotEntry?.shotNumber ??
      (Number.parseInt(canonicalId.replace(/^.*SH0*(\d+).*$/i, '$1'), 10) || 1);
    const existingTakes = activeProject.shotTakeLedger?.[canonicalId] ?? [];

    const result = await ingestShotFootageDrop({
      rootHandle: studioRootHandle,
      shotRef: { sceneNumber, shotId: canonicalId, shotNumber },
      file,
      existingTakes,
    });
    const latestTake = result.updatedTakes[result.updatedTakes.length - 1];
    const takeCode = `T${String(latestTake?.take ?? 1).padStart(2, '0')}`;

    updateActiveProject(`Ingested OCF Daily (${canonicalId} ★ ${takeCode})`, (proj) => ({
      ...proj,
      completedShotIds: {
        ...proj.completedShotIds,
        [canonicalId]: true,
      },
      shotTakeLedger: {
        ...(proj.shotTakeLedger ?? {}),
        [canonicalId]: result.updatedTakes,
      },
    }));

    setStudioStatusBanner(
      studioRootHandle
        ? `Ingested ${canonicalId} ★ ${takeCode} → ${result.stagedFileRelPath} (04_TRANSCODE_QUEUE untouched until manual AME staging).`
        : `Logged ${canonicalId} ★ ${takeCode} (${result.stagedFileRelPath}). Mount Studio Root Folder to write OCF dailies directly to disk.`,
    );
  };

  const handleHollywoodAssetDrop = async (
    files: FileList | readonly File[],
    context: HollywoodDropContext,
  ) => {
    const fileList = Array.from(files);
    if (fileList.length === 0) return;
    try {
      const result = await ingestHollywoodFilesToDiskAndProject({
        project: activeProject,
        files: fileList,
        context,
        rootHandle: studioRootHandle,
      });

      if (result.items.length === 0) {
        setStudioStatusBanner(result.statusMessage);
        return;
      }

      const historyLabel =
        result.items.length === 1
          ? `Filed & Linked ${result.items[0]!.canonicalRelPath.split('/').pop() ?? result.items[0]!.originalName}`
          : `Filed & Propagated ${result.items.length} Studio Assets`;

      // Atomic history snapshot (`pushHistorySnapshot` via `updateActiveProject`) + IndexedDB autosave
      updateActiveProject(historyLabel, () => result.updatedProject);
      setBlobCacheVersion((v) => v + 1);
      setStudioStatusBanner(result.statusMessage);
    } catch (err) {
      setStudioStatusBanner(
        err instanceof Error
          ? err.message
          : 'Unable to auto-rename and link dropped studio files.',
      );
    }
  };

  const handleScaffoldHollywoodTree = async () => {
    try {
      const result = await scaffoldHollywoodProjectTree(studioRootHandle, activeProject);
      if (result.zipFallbackBytes) {
        downloadBlobSafe({
          filename: `${activeProject.projectTitle.replace(/[^A-Za-z0-9_-]+/g, '_')}_Hollywood_135Sc_Tree.zip`,
          content: result.zipFallbackBytes,
          mimeType: 'application/zip',
        });
        setStudioStatusBanner(
          `Packaged canonical 135-scene Hollywood folder tree (${result.directoryCount} directories across 16 Studio Compounds) as ZIP.`,
        );
      } else {
        setStudioStatusBanner(
          `Scaffolded ${result.directoryCount} canonical Assistant Editor directories on disk (${activeProject.scenes.length} scenes · 16 Studio Compounds).`,
        );
      }
    } catch (err) {
      setStudioStatusBanner(
        err instanceof Error ? err.message : 'Unable to scaffold Hollywood folder tree.',
      );
    }
  };

  const handleSwitchCircledTake = (shotId: string, takeNumber: number) => {
    const canonicalId = normalizeCanonicalShotId(shotId);
    const existing = activeProject.shotTakeLedger?.[canonicalId];
    if (!existing || existing.length === 0) return;

    const takeCode = `T${String(takeNumber).padStart(2, '0')}`;
    updateActiveProject(`Circled Take ★ ${takeCode} (${canonicalId})`, (proj) => {
      const list = proj.shotTakeLedger?.[canonicalId] ?? [];
      return {
        ...proj,
        shotTakeLedger: {
          ...(proj.shotTakeLedger ?? {}),
          [canonicalId]: list.map((t) => ({
            ...t,
            circled: t.take === takeNumber,
          })),
        },
      };
    });
    setStudioStatusBanner(`Switched circled take on ${canonicalId} to ★ ${takeCode}.`);
  };

  const handleStageTakesForTranscode = async (
    scope: { kind: 'scene'; sceneNumber: number } | { kind: 'project' },
  ) => {
    const currentLedger = activeProject.shotTakeLedger ?? {};
    const result = await stageCircledTakesForTranscode({
      rootHandle: studioRootHandle,
      takeLedger: currentLedger,
      scope,
    });

    if (result.stagedCount === 0) {
      const scopeLabel =
        scope.kind === 'scene'
          ? `SC${String(scope.sceneNumber).padStart(3, '0')}`
          : activeProject.projectTitle;
      setStudioStatusBanner(
        `No un-transcoded circled (★) OCF takes found for ${scopeLabel}. Drop video footage onto shot cards first.`,
      );
      return;
    }

    const scopeLabel =
      scope.kind === 'scene'
        ? `SC${String(scope.sceneNumber).padStart(3, '0')}`
        : 'All Scenes';

    updateActiveProject(
      `Staged ${result.stagedCount} ★ Take(s) to 04_TRANSCODE_QUEUE (${scopeLabel})`,
      (proj) => ({
        ...proj,
        shotTakeLedger: result.updatedLedger,
      }),
    );

    if (!studioRootHandle && result.csvContent) {
      triggerBrowserDownload(
        '_AME_Batch_List.csv',
        result.csvContent,
        'text/csv;charset=utf-8',
        hostFlags,
      );
      setStudioStatusBanner(
        `Staged ${result.stagedCount} circled (★) take(s) for ${scopeLabel} and downloaded _AME_Batch_List.csv.`,
      );
      return;
    }

    setStudioStatusBanner(
      `Staged ${result.stagedCount} circled (★) take(s) into ${result.batchCsvRelPath}.`,
    );
  };

  const handleAutoRelinkMezzanine = async () => {
    if (!studioRootHandle) {
      setStudioStatusBanner(
        'Mount a Studio Root Folder first so 05_EDITORIAL_MEZZANINE can be scanned on disk.',
      );
      return;
    }
    const currentLedger = activeProject.shotTakeLedger ?? {};
    const result = await autoRelinkMezzanineDirectory(studioRootHandle, currentLedger);
    if (result.relinkedCount === 0) {
      setStudioStatusBanner(
        'Scanned 05_EDITORIAL_MEZZANINE — 0 new matching ProRes/DNxHR mezzanine files found.',
      );
      return;
    }
    updateActiveProject(
      `Auto-Relinked ${result.relinkedCount} Mezzanine Take(s) (05_EDITORIAL_MEZZANINE)`,
      (proj) => ({
        ...proj,
        shotTakeLedger: result.updatedLedger,
      }),
    );
    setStudioStatusBanner(
      `Promoted ${result.relinkedCount} take(s) to MEZZANINE READY from 05_EDITORIAL_MEZZANINE.`,
    );
  };

  const handlePurgeTranscodeQueue = async (onlyCompleted: boolean) => {
    if (!studioRootHandle) {
      setStudioStatusBanner(
        'Mount a Studio Root Folder first to purge 04_TRANSCODE_QUEUE files on disk.',
      );
      return;
    }
    const purged = await purgeTranscodeQueue(
      studioRootHandle,
      activeProject.shotTakeLedger ?? {},
      onlyCompleted,
    );
    setStudioStatusBanner(
      purged > 0
        ? `Purged ${purged} ${onlyCompleted ? 'completed ' : ''}file(s) from 04_TRANSCODE_QUEUE (03_OCF_DAILIES and 05_EDITORIAL_MEZZANINE preserved).`
        : '04_TRANSCODE_QUEUE had no matching completed files to purge.',
    );
  };

  const handleStageActiveScenePlates = async (sceneNum: number) => {
    const targetPkg =
      sceneNum === activeScenePackage.sceneNumber
        ? activeScenePackage
        : compileProjectSceneFlowPackage(activeProject, sceneNum, { flowMode });
    const required = collectSceneRequiredPlates(targetPkg, activeProject.linkedPlatesById);
    if (required.length === 0) {
      setStudioStatusBanner(`No required reference plates listed for ${targetPkg.sceneCode}.`);
      return;
    }

    if (!studioRootHandle) {
      setStudioStatusBanner(
        `Mount a Studio Root Folder first to stage ${required.length} plate(s) into 07_FLOW_STAGE/${targetPkg.sceneCode}/ on disk.`,
      );
      return;
    }

    const blobs = await getDefaultIngredientBlobDriver().listProjectBlobs(activeProject.projectId);
    const blobByFilename = new Map<string, Blob>();
    for (const rec of blobs) {
      blobByFilename.set(rec.sourceFilename.toLowerCase(), rec.blob);
      blobByFilename.set(`${rec.handle.replace(/^@/, '')}.png`.toLowerCase(), rec.blob);
    }

    const items = required.map((item) => {
      const subFolder =
        item.assetType === 'character' || item.assetType === 'pet'
          ? 'Characters'
          : item.assetType === 'location'
            ? 'Locations'
            : item.assetType === 'vehicle'
              ? 'Vehicles'
              : 'Props';
      return {
        fullFileName: item.fullFileName,
        blob: blobByFilename.get(item.fullFileName.toLowerCase()),
        sourceRelPath: `01_PLATES/${subFolder}/${item.fullFileName}`,
      };
    });

    const stagedCount = await stageScenePlatesToDisk(studioRootHandle, sceneNum, items);
    setStudioStatusBanner(
      stagedCount > 0
        ? `Staged ${stagedCount} plate(s) into 07_FLOW_STAGE/${targetPkg.sceneCode}/ for single-folder Google Flow upload.`
        : `Could not locate source plate files on disk for ${targetPkg.sceneCode}. Place plates in 01_PLATES/ or attach them in Ref Plates.`,
    );
  };

  const dataUrlToPngBlob = async (dataUrl: string): Promise<Blob | null> => {
    if (typeof document === 'undefined' || typeof Image === 'undefined' || !dataUrl) return null;
    return new Promise<Blob | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 320;
        canvas.height = img.naturalHeight || 180;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => {
          canvas.width = 0;
          canvas.height = 0;
          resolve(blob);
        }, 'image/png');
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  };

  const handleCopyPlatePng = async (fullFileName: string) => {
    const cleanLeaf = fullFileName.split(/[/\\]/).pop() ?? fullFileName;
    const candidateRelPaths = [
      `01_PLATES/Characters/${cleanLeaf}`,
      `01_PLATES/Props/${cleanLeaf}`,
      `01_PLATES/Locations/${cleanLeaf}`,
      `01_PLATES/Vehicles/${cleanLeaf}`,
      `01_PLATES/${cleanLeaf}`,
    ];

    if (studioRootHandle) {
      for (const rel of candidateRelPaths) {
        const copiedFromDisk = await copyPlatePngToClipboard(studioRootHandle, rel);
        if (copiedFromDisk) {
          setStudioStatusBanner(`Copied binary PNG "${cleanLeaf}" to clipboard for Google Flow paste.`);
          return;
        }
      }
    }

    // Fallback 1: Stored sliced/master PNG blob in IndexedDB
    let fallbackBlob: Blob | undefined;
    try {
      const blobs = await getDefaultIngredientBlobDriver().listProjectBlobs(
        activeProject.projectId,
      );
      const lowerLeaf = cleanLeaf.toLowerCase();
      const matchedRec = blobs.find(
        (b) =>
          b.sourceFilename.toLowerCase() === lowerLeaf ||
          `${b.handle.replace(/^@/, '')}.png`.toLowerCase() === lowerLeaf,
      );
      if (matchedRec) {
        fallbackBlob = matchedRec.blob;
      }
    } catch {
      // Continue to thumbnail fallback
    }

    // Fallback 2: Linked plate 16:9 thumbnail data URL converted to PNG
    if (!fallbackBlob) {
      const linked = Object.values(activeProject.linkedPlatesById ?? {}).find(
        (p) => p.filename.toLowerCase() === cleanLeaf.toLowerCase(),
      );
      if (linked?.thumbnailDataUrl) {
        const converted = await dataUrlToPngBlob(linked.thumbnailDataUrl);
        if (converted) fallbackBlob = converted;
      }
    }

    if (fallbackBlob) {
      const ok = await copyPlatePngToClipboard(null, cleanLeaf, fallbackBlob);
      if (ok) {
        setStudioStatusBanner(`Copied PNG "${cleanLeaf}" to clipboard for Google Flow paste.`);
        return;
      }
    }

    // Final graceful fallback: copy exact filename text
    await copyTextSafe(cleanLeaf);
    setStudioStatusBanner(
      `Copied filename "${cleanLeaf}" (link plate file or mount 01_PLATES/ to copy binary PNG).`,
    );
  };

  const handleOpenMasterStitcher = (
    handle?: `@${string}`,
    clock?: LightingClock | 'OUTFIT',
  ) => {
    closeAllStudioModals();
    setMasterStitcherState({
      isOpen: true,
      handle,
      clock,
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
    updateActiveProject(
      `Saved Artist Bubble Preset (${preset.customTitle ?? preset.label})`,
      (proj) => {
        const existing = proj.customBubblePresets ?? [];
        const normalizedTitle = (preset.customTitle ?? preset.label).trim().toLowerCase();
        const idx = existing.findIndex(
          (p) =>
            p.id === preset.id ||
            (p.customTitle ?? p.label).trim().toLowerCase() === normalizedTitle,
        );
        const next =
          idx >= 0 ? existing.map((p, i) => (i === idx ? preset : p)) : [...existing, preset];
        return {
          ...proj,
          customBubblePresets: next,
        };
      },
    );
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
    setStudioStatusBanner(
      `Appended Shot ${nextShotNum} to ${activeScenePackage.sceneCode}. Scene Packet & NLE Timeline updated.`,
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
    const persisted = await saveCraftSettingsAtomically(optimisticValidated);
    setCraftSettings(persisted);
    setActiveNleSuite(persisted.flow_editorial.defaultNleSuite);
  };

  const handleExportFullBackup = async () => {
    const backupIso = new Date().toISOString();
    const initialSettings = latestCraftSettingsRef.current;
    try {
      const jsonText = await exportFullStudioBackupJson({
        currentWorkspace: latestWorkspaceRef.current,
        preferences: {
          pdfRenderScale: initialSettings.pdf_memory.pdfRenderScale,
          sequentialLowMemoryPdfMode: initialSettings.pdf_memory.sequentialLowMemoryPdfMode,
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
      const latestSettings = latestCraftSettingsRef.current;
      await handleUpdateCraftSettings({
        ...latestSettings,
        general_ui: {
          ...latestSettings.general_ui,
          lastFullBackupIso: backupIso,
        },
      });
      setStudioStatusBanner('Exported portable Full Studio Backup (.json).');
    } catch (err) {
      setStudioStatusBanner(
        err instanceof Error ? err.message : 'Unable to export Full Studio Backup (.json).',
      );
    }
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
      case 'editorial.openFacingPage':
        closeAllStudioModals();
        setTurnoverModalState({ isOpen: true, tab: 'facing_page' });
        break;
      case 'editorial.exportInterchange':
        closeAllStudioModals();
        setTurnoverModalState({ isOpen: true, tab: 'turnover_files' });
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
        setActiveRailTab('INGREDIENTS');
        setIsSidebarCollapsed(false);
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
        setRightRailMode((cur) => (cur === null ? 'inspector' : null));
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
      case 'stage.openWorkspace':
      case 'stage.lockShotWithLayoutGuide':
        closeAllStudioModals();
        setIsStoryboardStageOpen(true);
        break;
      case 'stage.openEnvironmentTriage':
      case 'stage.clayToPaintedPlate':
        closeAllStudioModals();
        setIsEnvironmentTriageOpen(true);
        break;
      case 'stage.exportSceneFrameBakeZip':
        handleExportActiveSceneFrameBakeZip();
        break;
      case 'stage.openMasteringDrawer':
      case 'stage.turnaround8View':
      case 'stage.importApprovedSceneFramesZip':
      case 'stage.linkTwoShotTransitionBridge':
      case 'stage.planDialogueStem':
      case 'stage.masterTrue4kMezzanine':
        closeAllStudioModals();
        setIsStageMasteringOpen(true);
        break;
    }
  };

  const activeCraftModalId: CraftUiInspectSnapshot['activeModal'] = isBackstageOpen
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
                          : turnoverModalState.isOpen
                            ? 'editorial_turnover'
                            : masterStitcherState.isOpen
                              ? 'master_stitcher'
                              : isStoryboardStageOpen
                                ? 'storyboard_stage'
                                : isEnvironmentTriageOpen
                                  ? 'environment_triage'
                                  : isStageMasteringOpen
                                    ? 'stage_production_mastering'
                                    : 'none';

  const latestKeyboardHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  latestKeyboardHandlerRef.current = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && anyModalOpen) {
      e.preventDefault();
      closeAllStudioModals();
      return;
    }
    if (e.key === 'Escape' && rightRailMode === 'script_preview') {
      e.preventDefault();
      setRightRailMode(null);
      setScriptPreviewSceneNumber(null);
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

    const isGlobalModalChord =
      matchedCmd === 'app.actionsPalette' ||
      matchedCmd === 'app.settings' ||
      matchedCmd === 'app.help' ||
      matchedCmd === 'file.saveSlots' ||
      (isHistoryDrawerOpen && (matchedCmd === 'edit.undo' || matchedCmd === 'edit.redo'));

    if (anyModalOpen && !isGlobalModalChord) return;

    e.preventDefault();
    executeCraftCommand(matchedCmd);
  };

  // Global `craft-keymap` keyboard listener (`Mod+K`, `Mod+,`, `Mod+S`, `Mod+Z`, `Mod+Shift+Z`, `F1`, `[`, `]`, `/`, `Alt+*`, `Escape`)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => latestKeyboardHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const latestWebApiDispatchRef = useRef({
    onExecuteCommand: executeCraftCommand,
    getDocInspect: (): CraftDocInspectSnapshot => ({
      appId: 'google-flow-feature-film-studio',
      version: '2.3.0',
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
        blockerCount: activeSceneSafetyAudit.violations.filter((v) => v.severity === 'blocker')
          .length,
      },
    }),
    getUiInspect: (): CraftUiInspectSnapshot => ({
      chromeMode: hostFlags.chromeMode,
      hostMode: hostFlags.hostMode,
      portableMode: craftLoadReport.portableMode || hostFlags.portableFlag,
      backstageOpen: isBackstageOpen,
      actionsPaletteOpen: isActionsPaletteOpen,
      activeModal: activeCraftModalId,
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
    onConductorPacket: (params?: Record<string, unknown>) => {
      const requestedShotId =
        typeof params?.shotId === 'string' && params.shotId.trim()
          ? params.shotId.trim()
          : (selectedShotEntry?.shot.shotId ?? `${activeScenePackage.sceneCode}_SH01`);
      return buildShotConductorContextPacket(activeProject, requestedShotId, flowMode);
    },
    onConductorPatch: (params?: Record<string, unknown>) => {
      const patch = (params ?? {}) as OneSwoopDirectorPatchSpec;
      const result = applyOneSwoopDirectorPatch(activeProject, patch);
      updateActiveProject('Applied One-Swoop AI Conductor Patch', () => result.project);
      return {
        ok: true,
        appliedVoiceLocks: result.appliedVoiceLocks,
        appliedPlateScopeLinks: result.appliedPlateScopeLinks,
        appliedTransitionBridges: result.appliedTransitionBridges,
        rejectedTransitionBridges: result.rejectedTransitionBridges,
      };
    },
    onConductorAutoHeal: () => {
      const report = autoHealProjectContinuityAndStage(activeProject, { flowMode });
      updateActiveProject('Auto-Healed Studio Continuity & Pure Audio Rules', () => report.project);
      return {
        ok: true,
        seededClusterCount: report.seededClusterCount,
        seededStageLocationCount: report.seededStageLocationCount,
        seededLockedShotCount: report.seededLockedShotCount,
        validatedThresholdBridgeCount: report.validatedThresholdBridgeCount,
        purgedInvalidBridgeShotIds: report.purgedInvalidBridgeShotIds,
        healedCustomPromptShotIds: report.healedCustomPromptShotIds,
      };
    },
    onConductorAudit: () => auditStudioProjectHeadless(activeProject, flowMode),
  });
  latestWebApiDispatchRef.current = {
    onExecuteCommand: executeCraftCommand,
    getDocInspect: () => ({
      appId: 'google-flow-feature-film-studio',
      version: '2.3.0',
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
        blockerCount: activeSceneSafetyAudit.violations.filter((v) => v.severity === 'blocker')
          .length,
      },
    }),
    getUiInspect: () => ({
      chromeMode: hostFlags.chromeMode,
      hostMode: hostFlags.hostMode,
      portableMode: craftLoadReport.portableMode || hostFlags.portableFlag,
      backstageOpen: isBackstageOpen,
      actionsPaletteOpen: isActionsPaletteOpen,
      activeModal: activeCraftModalId,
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
    onConductorPacket: (params?: Record<string, unknown>) => {
      const requestedShotId =
        typeof params?.shotId === 'string' && params.shotId.trim()
          ? params.shotId.trim()
          : (selectedShotEntry?.shot.shotId ?? `${activeScenePackage.sceneCode}_SH01`);
      return buildShotConductorContextPacket(activeProject, requestedShotId, flowMode);
    },
    onConductorPatch: (params?: Record<string, unknown>) => {
      const patch = (params ?? {}) as OneSwoopDirectorPatchSpec;
      const result = applyOneSwoopDirectorPatch(activeProject, patch);
      updateActiveProject('Applied One-Swoop AI Conductor Patch', () => result.project);
      return {
        ok: true,
        appliedVoiceLocks: result.appliedVoiceLocks,
        appliedPlateScopeLinks: result.appliedPlateScopeLinks,
        appliedTransitionBridges: result.appliedTransitionBridges,
        rejectedTransitionBridges: result.rejectedTransitionBridges,
      };
    },
    onConductorAutoHeal: () => {
      const report = autoHealProjectContinuityAndStage(activeProject, { flowMode });
      updateActiveProject('Auto-Healed Studio Continuity & Pure Audio Rules', () => report.project);
      return {
        ok: true,
        seededClusterCount: report.seededClusterCount,
        seededStageLocationCount: report.seededStageLocationCount,
        seededLockedShotCount: report.seededLockedShotCount,
        validatedThresholdBridgeCount: report.validatedThresholdBridgeCount,
        purgedInvalidBridgeShotIds: report.purgedInvalidBridgeShotIds,
        healedCustomPromptShotIds: report.healedCustomPromptShotIds,
      };
    },
    onConductorAudit: () => auditStudioProjectHeadless(activeProject, flowMode),
  };

  // Mount `window.flowcraft` once per hostFlags (`craft-web-api` / `craft-web-host` JSON & `?host=parent` bridge)
  useEffect(() => {
    return mountFlowCraftWebApiOnWindow({
      hostFlags,
      onExecuteCommand: (cmdId, args) => {
        latestWebApiDispatchRef.current.onExecuteCommand(cmdId, args);
      },
      getDocInspect: () => latestWebApiDispatchRef.current.getDocInspect(),
      getUiInspect: () => latestWebApiDispatchRef.current.getUiInspect(),
      getHistoryInspect: () => latestWebApiDispatchRef.current.getHistoryInspect(),
      onConductorPacket: (params) => latestWebApiDispatchRef.current.onConductorPacket(params),
      onConductorPatch: (params) => latestWebApiDispatchRef.current.onConductorPatch(params),
      onConductorAutoHeal: () => latestWebApiDispatchRef.current.onConductorAutoHeal(),
      onConductorAudit: () => latestWebApiDispatchRef.current.onConductorAudit(),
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
  }, [hostFlags]);

  const activeFountainNotice = fountainNoticeByScene[clampedSelectedSceneNumber] ?? null;
  const hasActiveDirectorOverride = Boolean(
    directorOverridesByScene[clampedSelectedSceneNumber]?.length,
  );
  const canUndo = canUndoHistory(historyJournal);
  const canRedo = canRedoHistory(historyJournal);
  const currentHistoryEntry = historyJournal.entries[historyJournal.cursorIndex] ?? null;
  const nextRedoEntry = historyJournal.entries[historyJournal.cursorIndex + 1] ?? null;

  const handleSelectProject = (nextProjectId: string) => {
    const targetProj = projects.find((p) => p.projectId === nextProjectId);
    setShotSearchQuery('');
    commitWorkspaceMutation({
      nextProjects: projects,
      nextActiveProjectId: nextProjectId,
      nextSceneNumber: 1,
      actionLabel: `Switched Project (${targetProj?.projectTitle ?? nextProjectId})`,
    });
  };

  const handleIngestFilesFromSidebar = async (fileList: FileList | readonly File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const allFiles = Array.from(fileList);
    if (allFiles.some((f) => isZipArchiveFile(f))) {
      await handleLinkPlatesFolder(allFiles);
      return;
    }
    const pdfDropped = allFiles.some(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    const imageFiles = allFiles.filter(
      (f) => f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf'),
    );
    if (pdfDropped && imageFiles.length === 0) {
      setStudioStatusBanner(FLOW_PDF_REJECTION_TOAST);
      return;
    }
    const targetProject = activeProject;
    const targetSceneNumber = clampedSelectedSceneNumber;
    const targetSceneCode = activeScenePackage.sceneCode;
    const currentSettings = latestCraftSettingsRef.current;
    try {
      const summary = await ingestSingleOrBatchIngredients({
        files: imageFiles,
        project: targetProject,
        activeSceneNumber: targetSceneNumber,
        renderScale: currentSettings.pdf_memory.pdfRenderScale,
        allowAiModels: currentSettings.ai_flags.aiModelsEnabled,
      });
      setBlobCacheVersion((v) => v + 1);
      if (summary.ingestedCount > 0) {
        const nextProjects = latestWorkspaceRef.current.projects.map((p) =>
          p.projectId === summary.updatedProject.projectId ? summary.updatedProject : p,
        );
        commitWorkspaceMutation({
          nextProjects,
          actionLabel: `Ingested Reference Plates (${targetSceneCode})`,
        });
      }
      if (latestWorkspaceRef.current.activeProjectId === targetProject.projectId) {
        setStudioStatusBanner(
          pdfDropped
            ? `${FLOW_PDF_REJECTION_TOAST} ${summary.statusMessage}`
            : summary.statusMessage,
        );
      }
    } catch (err) {
      if (latestWorkspaceRef.current.activeProjectId === targetProject.projectId) {
        setStudioStatusBanner(
          err instanceof Error ? err.message : 'Unable to ingest uploaded reference image plates.',
        );
      }
    }
  };

  const sceneRuntimeSeconds = Math.max(
    1,
    Math.round(activeScenePackage.estimatedEditorialDurationSec),
  );
  const firstBatch = activeScenePackage.sixShotBatches[0] ?? null;
  const promptModeMeta = getPromptModeWorkspaceMeta(promptMode);
  const primarySceneButtonLabel = getPrimarySceneBatchButtonLabel(
    promptMode,
    firstBatch,
    activeScenePackage.totalCuts,
  );
  const activeSceneScriptMeta = sceneScriptSlicesByNumber[activeScenePackage.sceneNumber];
  const isCurrentSceneScriptPreviewOpen =
    rightRailMode === 'script_preview' &&
    scriptPreviewSceneNumber === activeScenePackage.sceneNumber;

  const latestResetShotLinksRef = useRef(handleResetShotLinks);
  latestResetShotLinksRef.current = handleResetShotLinks;
  const latestMountRootRef = useRef(handleMountStudioRoot);
  latestMountRootRef.current = handleMountStudioRoot;
  const latestStageTakesRef = useRef(handleStageTakesForTranscode);
  latestStageTakesRef.current = handleStageTakesForTranscode;
  const latestAutoRelinkRef = useRef(handleAutoRelinkMezzanine);
  latestAutoRelinkRef.current = handleAutoRelinkMezzanine;
  const latestPurgeQueueRef = useRef(handlePurgeTranscodeQueue);
  latestPurgeQueueRef.current = handlePurgeTranscodeQueue;
  const latestStageScenePlatesRef = useRef(handleStageActiveScenePlates);
  latestStageScenePlatesRef.current = handleStageActiveScenePlates;
  const latestSelectedSceneRef = useRef(clampedSelectedSceneNumber);
  latestSelectedSceneRef.current = clampedSelectedSceneNumber;

  const scriptCraftCommandRegistry = useMemo(
    () =>
      createScriptCraftCommandSpecs({
        onOpenScriptPreview: (sceneNum) => {
          setScriptPreviewSceneNumber(sceneNum);
          setRightRailMode('script_preview');
        },
        onCloseScriptPreview: () => {
          setRightRailMode(null);
          setScriptPreviewSceneNumber(null);
        },
        onLinkPlatesFolder: () => {
          globalPlatesFolderInputRef.current?.click();
        },
        onResetShotLinks: (shotId) => latestResetShotLinksRef.current(shotId),
        onOpenFacingPage: () => {
          setTurnoverModalState({ isOpen: true, tab: 'facing_page' });
        },
        onExportInterchange: () => {
          setTurnoverModalState({ isOpen: true, tab: 'turnover_files' });
        },
        onMountStudioRoot: () => latestMountRootRef.current(),
        onStageCircledTranscodeBatch: (ctx) =>
          latestStageTakesRef.current(
            ctx.args?.scope === 'project'
              ? { kind: 'project' }
              : { kind: 'scene', sceneNumber: ctx.sceneNumber ?? latestSelectedSceneRef.current },
          ),
        onAutoRelinkMezzanine: () => latestAutoRelinkRef.current(),
        onPurgeTranscodeQueue: (ctx) =>
          latestPurgeQueueRef.current(ctx.args?.onlyCompleted ?? true),
        onStageActiveScenePlates: (ctx) =>
          latestStageScenePlatesRef.current(ctx.sceneNumber ?? latestSelectedSceneRef.current),
        onOpenStageWorkspace: () => {
          setIsStoryboardStageOpen(true);
        },
        onOpenEnvironmentTriage: () => {
          setIsEnvironmentTriageOpen(true);
        },
        onOpenStageMasteringDrawer: () => {
          setIsStageMasteringOpen(true);
        },
      }),
    [],
  );

  const handleToggleSceneScriptPreview = (sceneNum: number) => {
    if (rightRailMode === 'script_preview' && scriptPreviewSceneNumber === sceneNum) {
      void dispatchScriptCraftCommand(scriptCraftCommandRegistry, 'scene.closeScriptPreview');
    } else {
      void dispatchScriptCraftCommand(scriptCraftCommandRegistry, 'scene.openScriptPreview', {
        sceneNumber: sceneNum,
      });
    }
  };

  const castSummaryNames = activeScenePackage.roadmap.characterIngredients
    .map((c) => c.label.split('—')[0].trim())
    .slice(0, 4)
    .join(', ');
  const activeLocationSummary = activeScenePackage.roadmap.primarySceneIngredient.label;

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

      {/* Hidden input for Reference Briefs -> Upload Image Plates (.png / .jpg / .webp)… */}
      <input
        ref={globalIngredientsInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.zip,image/png,image/jpeg,image/webp,application/zip"
        multiple
        className="sr-only"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (picked.length > 0) {
            void handleIngestFilesFromSidebar(picked);
          }
        }}
      />

      {/* Hidden directory input for Top Bar -> Link Plates Folder… */}
      <input
        ref={globalPlatesFolderInputRef}
        type="file"
        multiple
        accept="image/*"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="sr-only"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (picked.length > 0) {
            setActiveRailTab('INGREDIENTS');
            void handleLinkPlatesFolder(picked);
          }
        }}
      />

      {/* ZONE 1 — Strictly ONE Single 38px Application Top Bar */}
      <CraftMenuBar
        hostFlags={hostFlags}
        projects={projects}
        activeProjectId={activeProject.projectId}
        activeProjectTitle={activeProject.projectTitle}
        activeProjectScenesCount={activeProject.scenes.length}
        activeSceneCode={activeScenePackage.sceneCode}
        flowMode={flowMode}
        promptMode={promptMode}
        voFlowMode={activeProject.voFlowMode ?? 'nle_track'}
        includeFlowAgentCollectionDirective={includeFlowAgentCollectionDirective}
        shotSearchQuery={shotSearchQuery}
        isBackstageOpen={isBackstageOpen}
        isSidebarCollapsed={isSidebarCollapsed}
        isRightInspectorOpen={rightRailMode === 'inspector'}
        showRemainingOnly={showRemainingOnly}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={canUndo ? currentHistoryEntry?.actionLabel ?? null : null}
        redoLabel={canRedo ? nextRedoEntry?.actionLabel ?? null : null}
        historyJournal={historyJournal}
        onSelectProject={handleSelectProject}
        onRenameProjectTitle={handleRenameProjectTitle}
        onChangePromptMode={setPromptMode}
        onChangeShotSearchQuery={setShotSearchQuery}
        onToggleLeftSidebar={() => setIsSidebarCollapsed((c) => !c)}
        onToggleRightInspector={() =>
          setRightRailMode((cur) => (cur === 'inspector' ? null : 'inspector'))
        }
        onToggleFlowCollectionDirective={handleToggleFlowCollectionDirective}
        onOpenMasterStitcher={() => handleOpenMasterStitcher()}
        onLinkPlatesFolderTrigger={() =>
          void dispatchScriptCraftCommand(scriptCraftCommandRegistry, 'plates.linkFolder')
        }
        onMountRootTrigger={() =>
          void dispatchScriptCraftCommand(scriptCraftCommandRegistry, 'project.mountStudioRoot')
        }
        onStageTakesTrigger={() =>
          void dispatchScriptCraftCommand(
            scriptCraftCommandRegistry,
            'media.stageCircledTranscodeBatch',
            { sceneNumber: clampedSelectedSceneNumber, args: { scope: 'scene' } },
          )
        }
        onAutoRelinkTrigger={() =>
          void dispatchScriptCraftCommand(scriptCraftCommandRegistry, 'media.autoRelinkMezzanine')
        }
        onPurgeQueueTrigger={() =>
          void dispatchScriptCraftCommand(
            scriptCraftCommandRegistry,
            'media.purgeTranscodeQueue',
            { args: { onlyCompleted: true } },
          )
        }
        onStageActiveScenePlatesTrigger={() =>
          void dispatchScriptCraftCommand(
            scriptCraftCommandRegistry,
            'plates.stageActiveScene',
            { sceneNumber: clampedSelectedSceneNumber },
          )
        }
        isStoryboardStageOpen={isStoryboardStageOpen}
        onOpenStoryboardStage={() => {
          closeAllStudioModals();
          setIsStoryboardStageOpen(true);
        }}
        onDownloadBlenderBridgeAddonPy={() => {
          const addonSource = buildCarbonBlenderBridgePythonAddon(activeProject.projectTitle);
          downloadBlobSafe({
            filename: 'carbon_blender_bridge.py',
            content: addonSource,
            mimeType: 'text/x-python;charset=utf-8',
          });
          setStudioStatusBanner(
            'Downloaded optional Blender 4.x Bridge Add-On (carbon_blender_bridge.py).',
          );
        }}
        onExecuteCommand={executeCraftCommand}
        recoveryAlertMessage={crashRecoveryBanner}
        onOpenRecoveryHistory={() => setIsHistoryDrawerOpen(true)}
        onDismissRecoveryAlert={() => setCrashRecoveryBanner(null)}
      />

      {/* ZONES 2, 3 & 4 — Calm 3-Column Progressive-Disclosure Studio Body */}
      <div id="top" className="flex-1 flex flex-col lg:flex-row min-w-0 max-w-full">
        {/* ZONE 2 — Collapsible 280px Left Sidebar (`Scenes` | `Reference Plates` | `3D Worlds` | `Disk Tree`) */}
        <StudioErrorBoundary
          compact
          boundaryTitle="Left Sidebar (Scenes, Reference Plates & Disk Tree)"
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
            worldSets={worldSets}
            totalFilmCuts={globalSummary.totalFilmCuts}
            averageCutsPerScene={globalSummary.averageCutsPerScene}
            totalCompletedAcrossFilm={totalCompletedAcrossFilm}
            historyJournal={historyJournal}
            blobCacheVersion={blobCacheVersion}
            masterThumbUrlsByKey={masterThumbUrlsByKey}
            rootHandle={studioRootHandle}
            takeLedger={activeProject.shotTakeLedger ?? {}}
            onChangeTab={(tab) => setActiveRailTab(tab)}
            onToggleCollapse={() => setIsSidebarCollapsed((c) => !c)}
            onSelectScene={(num) => {
              setSelectedSceneNumber(num);
              setShotSearchQuery('');
              if (rightRailMode === 'script_preview') {
                setScriptPreviewSceneNumber(num);
              }
            }}
            onSelectProject={handleSelectProject}
            onJumpToHistoryIndex={handleJumpToHistoryIndex}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onIngestFiles={(files) => void handleIngestFilesFromSidebar(files)}
            onLinkPlatesFolder={(files) => void handleLinkPlatesFolder(files)}
            onExecuteCommand={executeCraftCommand}
            onOpenMasterStitcher={handleOpenMasterStitcher}
            onMasterSheetSaved={handleMasterSheetSaved}
            onRejectPdfUpload={(msg) => setStudioStatusBanner(msg)}
            onMountRoot={() => void handleMountStudioRoot()}
            onScaffoldHollywoodTree={() => void handleScaffoldHollywoodTree()}
            onHollywoodDrop={(files, ctx) => void handleHollywoodAssetDrop(files, ctx)}
            onStageSceneTakes={(sceneNum) =>
              void handleStageTakesForTranscode({ kind: 'scene', sceneNumber: sceneNum })
            }
            onStageAllTakes={() => void handleStageTakesForTranscode({ kind: 'project' })}
            onAutoRelinkMezzanine={() => void handleAutoRelinkMezzanine()}
            onPurgeQueue={(onlyCompleted) => void handlePurgeTranscodeQueue(onlyCompleted)}
            onStageActiveScenePlates={(sceneNum) => void handleStageActiveScenePlates(sceneNum)}
            onCopyPlatePng={(name) => void handleCopyPlatePng(name)}
            onSaveCharacterVoicePreset={handleSaveFlowVoiceLockPreset}
          />
        </StudioErrorBoundary>

        {/* ZONE 3 — Calm Center Storyboard Workspace */}
        <main className="flex-1 min-w-0 max-w-full p-4 lg:p-6 space-y-4">
          {/* Atomic .bak Damaged-Settings Recovery Notice */}
          {craftLoadReport.message && (
            <div
              role="alert"
              data-testid="craft-settings-recovery-banner"
              className="px-3.5 py-2.5 bg-amber-950/35 border border-amber-400/35 rounded-[4px] flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
            >
              <span>
                <strong className="font-semibold">
                  Settings Recovery ({craftLoadReport.status}):
                </strong>{' '}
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
                className="h-7 px-2.5 text-xs font-medium text-amber-100 hover:text-white bg-[#1a1d24] border border-amber-400/35 rounded-[3px] whitespace-nowrap shrink-0"
              >
                Acknowledge
              </button>
            </div>
          )}

          {/* Transient Action / Toast Feedback Banner */}
          {studioStatusBanner && (
            <div
              role="status"
              data-testid="studio-status-banner"
              className="px-3.5 py-2.5 bg-[#14161b] border border-[var(--st-border)] rounded-[4px] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-100"
            >
              <span>{studioStatusBanner}</span>
              <button
                type="button"
                onClick={() => setStudioStatusBanner(null)}
                className="h-6 px-2.5 text-xs font-medium text-slate-300 hover:text-white bg-[#1a1d24] border border-[var(--st-border)] rounded-[3px] whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Imported .fountain Screenplay Notice */}
          {activeFountainNotice && (
            <div
              role="status"
              data-testid="fountain-imported-notice"
              className="px-3.5 py-2.5 bg-[#14161b] border border-[var(--st-border)] rounded-[4px] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200"
            >
              <span>{activeFountainNotice}</span>
              {customBeatsByScene[clampedSelectedSceneNumber] && (
                <button
                  type="button"
                  onClick={() => handleResetFountainForScene(clampedSelectedSceneNumber)}
                  className="inline-flex h-6 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1a1d24] border border-[var(--st-border)] hover:text-white rounded-[3px] whitespace-nowrap shrink-0"
                >
                  <RotateCcw aria-hidden="true" className="w-3 h-3" />
                  <span>Restore Canonical</span>
                </button>
              )}
            </div>
          )}

          {/* Active Director Override Notice */}
          {hasActiveDirectorOverride && (
            <div
              role="status"
              data-testid="director-override-notice"
              className="px-3.5 py-2 bg-[#14161b] border border-[var(--st-border)] rounded-[4px] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300"
            >
              <span>
                Custom shot edits active on {activeScenePackage.sceneCode} ·{' '}
                {activeScenePackage.totalCuts} shots synced to prompts &amp; timeline exports
              </span>
              <button
                type="button"
                onClick={() => handleResetDirectorOverridesForScene(clampedSelectedSceneNumber)}
                className="inline-flex h-6 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1a1d24] hover:text-white border border-[var(--st-border)] rounded-[3px] whitespace-nowrap shrink-0"
              >
                <RotateCcw aria-hidden="true" className="w-3 h-3" />
                <span>Reset Scene</span>
              </button>
            </div>
          )}

          {/* Calm Scene Header Box (Strictly ONE Primary #2d81ff Action + Lower-Right Script Preview Button) */}
          <section
            id="section-exports"
            aria-labelledby="active-scene-heading"
            data-testid="scene-header-box"
            className="bg-[#121417] border border-white/15 rounded-[3px]"
          >
            <div className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 tabular-nums">
                  <span className="font-mono font-semibold text-white">
                    {activeScenePackage.sceneCode}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  {activeSceneScriptMeta && (
                    <>
                      <span
                        data-testid="scene-header-eighths"
                        className="font-mono text-slate-300"
                      >
                        p. {activeSceneScriptMeta.startPage} · {activeSceneScriptMeta.eighthsLabel}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                    </>
                  )}
                  <span>
                    Scene {activeScenePackage.sceneNumber} of {totalScenesInProject}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-medium text-slate-300">
                    {activeScenePackage.lightingClock}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>
                    {activeScenePackage.totalCuts}{' '}
                    {activeScenePackage.totalCuts === 1 ? 'shot' : 'shots'} · {sceneRuntimeSeconds}s
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>
                    Rendered {activeSceneCompletedCount}/{activeScenePackage.totalCuts}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleAllActiveSceneRendered}
                    className="text-sky-300 hover:underline whitespace-nowrap"
                  >
                    {activeSceneCompletedCount === activeScenePackage.totalCuts &&
                    activeScenePackage.totalCuts > 0
                      ? 'Clear'
                      : 'Mark all'}
                  </button>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <button
                    type="button"
                    data-testid="scene-safety-audit-link"
                    onClick={() => {
                      closeAllStudioModals();
                      setIsStressTestModalOpen(true);
                    }}
                    className={`hover:underline whitespace-nowrap ${
                      activeSceneSafetyAudit.violations.length === 0
                        ? 'text-slate-400 hover:text-slate-200'
                        : 'text-amber-300 hover:text-amber-200'
                    }`}
                  >
                    {activeSceneSafetyAudit.violations.length === 0
                      ? 'Render safety OK'
                      : `${activeSceneSafetyAudit.violations.length} safety warning${
                          activeSceneSafetyAudit.violations.length === 1 ? '' : 's'
                        }`}
                  </button>
                </div>

                <h1
                  id="active-scene-heading"
                  className="text-lg font-semibold uppercase tracking-tight text-white text-balance break-words"
                >
                  {activeScenePackage.slugline}
                </h1>

                <p className="text-[12.5px] text-slate-300 max-w-3xl">
                  {castSummaryNames
                    ? `${castSummaryNames} · ${activeLocationSummary}`
                    : activeLocationSummary}
                </p>

                <div
                  data-testid="scene-header-mode-strip"
                  className="pt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-slate-300"
                >
                  <span
                    className={`inline-flex items-center rounded-[3px] border px-2 py-0.5 font-mono text-[10.5px] font-medium tracking-wide whitespace-nowrap ${
                      promptMode === 'blender_3d'
                        ? 'border-sky-400/40 bg-[#171a1f] text-sky-200'
                        : 'border-white/15 bg-[#171a1f] text-slate-200'
                    }`}
                  >
                    {promptModeMeta.shortBadge}
                  </span>
                  <span className="text-slate-400">{promptModeMeta.sceneHeaderNote}</span>
                </div>
              </div>

              {/* Prev/Next Scene Navigation + ONE Primary #2d81ff [Copy Scene Batch ▾] Split Control */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex items-center rounded-[3px] border border-white/15 bg-[#0b0c0e]">
                  <button
                    type="button"
                    disabled={clampedSelectedSceneNumber <= 1}
                    onClick={() => {
                      const nextNum = Math.max(1, clampedSelectedSceneNumber - 1);
                      setSelectedSceneNumber(nextNum);
                      setShotSearchQuery('');
                      if (rightRailMode === 'script_preview') {
                        setScriptPreviewSceneNumber(nextNum);
                      }
                    }}
                    aria-label="Previous scene"
                    title="Previous scene ( [ )"
                    className="inline-flex h-8 items-center gap-1 px-2.5 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  >
                    <ChevronLeft aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Prev</span>
                  </button>
                  <span aria-hidden="true" className="h-4 w-px bg-white/10" />
                  <button
                    type="button"
                    disabled={clampedSelectedSceneNumber >= totalScenesInProject}
                    onClick={() => {
                      const nextNum = Math.min(totalScenesInProject, clampedSelectedSceneNumber + 1);
                      setSelectedSceneNumber(nextNum);
                      setShotSearchQuery('');
                      if (rightRailMode === 'script_preview') {
                        setScriptPreviewSceneNumber(nextNum);
                      }
                    }}
                    aria-label="Next scene"
                    title="Next scene ( ] )"
                    className="inline-flex h-8 items-center gap-1 px-2.5 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors"
                  >
                    <span>Next</span>
                    <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div
                  ref={sceneBatchMenuRef}
                  data-testid="scene-batch-split-button"
                  className="relative inline-flex items-center"
                >
                  <button
                    type="button"
                    onClick={() => void handlePrimaryCopySceneBatch()}
                    title={`Copy ${
                      promptMode === 'blender_3d' ? '3D Blender Previz' : '2D Google Flow'
                    } deduplicated scene batch`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-l-[3px] border border-white/20 bg-[#171a1f] px-3.5 text-xs font-medium text-white hover:border-white/35 transition-colors whitespace-nowrap"
                  >
                    {copiedSceneActionLabel ? (
                      <>
                        <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-300" />
                        <span>{copiedSceneActionLabel}</span>
                      </>
                    ) : (
                      <>
                        <Copy aria-hidden="true" className="w-3.5 h-3.5 text-slate-300" />
                        <span>{primarySceneButtonLabel}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-testid="scene-batch-dropdown-trigger"
                    aria-label="Scene batch and direction options"
                    aria-haspopup="menu"
                    aria-expanded={isSceneBatchMenuOpen}
                    onClick={() => setIsSceneBatchMenuOpen((v) => !v)}
                    className="inline-flex h-8 w-7 items-center justify-center rounded-r-[3px] border border-l-0 border-white/20 bg-[#171a1f] text-white hover:border-white/35 transition-colors"
                  >
                    <ChevronDown aria-hidden="true" className="w-3.5 h-3.5 text-slate-300" />
                  </button>

                  {isSceneBatchMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Scene batch options"
                      className="absolute right-0 top-full z-40 mt-1 w-64 rounded-[4px] border border-[var(--st-border)] bg-[#1a1d24] p-1 shadow-2xl text-xs"
                    >
                      {activeScenePackage.sixShotBatches.length > 0 && (
                        <>
                          <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">
                            6-Shot Continuity Batches (
                            {promptMode === 'blender_3d' ? '3D Previz' : '2D Flow'})
                          </div>
                          {activeScenePackage.sixShotBatches.map((batch) => (
                            <button
                              key={`scene-menu-batch-${batch.batchIndex}`}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setIsSceneBatchMenuOpen(false);
                                if (promptMode === 'blender_3d') {
                                  void handleCopyBlenderSixShotBatch(batch);
                                } else {
                                  void handleCopyFlowSixShotBatch(batch);
                                }
                              }}
                              className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white tabular-nums"
                            >
                              <span>
                                Copy Batch {batch.batchIndex} (Shots {batch.startShotNumber}–
                                {batch.endShotNumber})
                              </span>
                            </button>
                          ))}
                          <div className="my-1 h-px bg-white/10" role="separator" />
                        </>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsSceneBatchMenuOpen(false);
                          if (promptMode === 'blender_3d') {
                            void handleCopyAllSceneBlenderPrompts();
                          } else {
                            void handleCopyEntireSceneAsOnePrompt();
                          }
                        }}
                        className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
                      >
                        <span>
                          Copy Whole Scene Packet ({activeScenePackage.totalCuts} shots)
                        </span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsSceneBatchMenuOpen(false);
                          void handleCopyStandaloneFlowQueueList();
                        }}
                        className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
                      >
                        <span>Copy Standalone Shot Queue</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsSceneBatchMenuOpen(false);
                          if (promptMode === 'blender_3d') {
                            void handleCopyEntireSceneAsOnePrompt();
                          } else {
                            void handleCopyAllSceneBlenderPrompts();
                          }
                        }}
                        className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-300 hover:bg-white/10 hover:text-white"
                      >
                        <span>
                          {promptMode === 'blender_3d'
                            ? 'Copy 2D Google Flow Scene Packet'
                            : 'Copy 3D Blender Previz Scene Packet'}
                        </span>
                      </button>

                      <div className="my-1 h-px bg-white/10" role="separator" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsSceneBatchMenuOpen(false);
                          setIsSceneBubblesOpen((v) => !v);
                        }}
                        className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
                      >
                        <span>
                          {isSceneBubblesOpen ? 'Hide' : 'Edit'} Scene Direction Bubbles (
                          {activeScenePackage.sceneBubbles.length})…
                        </span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsSceneBatchMenuOpen(false);
                          closeAllStudioModals();
                          setIsAddShotModalOpen(true);
                        }}
                        className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
                      >
                        <span>Add Custom Shot…</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsSceneBatchMenuOpen(false);
                          handleDownloadBlenderBlockoutPy();
                        }}
                        className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
                      >
                        <span>Download Blender .py Blockout</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsSceneBatchMenuOpen(false);
                          executeCraftCommand('scene.exportMarkdown');
                        }}
                        className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
                      >
                        <span>Export Scene Brief (.md)</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Tier 1 + Tier 2 Collapsible World & Scene Stage Panel (3D Previz · Blender mode) */}
            {promptMode === 'blender_3d' && (
              <div
                data-testid="scene-world-stage-panel"
                className="mx-4 mb-2 rounded-[3px] border border-white/15 bg-[#0b0c0e]/75"
              >
                <button
                  type="button"
                  data-testid="scene-world-stage-toggle"
                  aria-expanded={isWorldStageOpen}
                  onClick={() => setIsWorldStageOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#171a1f]/70 transition-colors"
                >
                  <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold text-white">World &amp; Scene Stage</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono text-[11px] text-slate-300">
                      {activeScenePackage.blenderSceneStage.worldHandle}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {activeScenePackage.blenderSceneStage.cameraPool.length} Master Cams
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-[11px] text-slate-400">
                      {activeScenePackage.blenderSceneStage.lightingRigLabel}
                    </span>
                  </div>
                  <ChevronDown
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                      isWorldStageOpen ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </button>

                {isWorldStageOpen && (
                  <div className="border-t border-white/10 p-3 space-y-2.5 text-xs">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div className="rounded-[3px] border border-white/10 bg-[#121417] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10.5px] uppercase tracking-wide text-slate-400">
                            Tier 1 · Location World Set
                          </span>
                          <span className="font-mono text-[10.5px] text-slate-300">
                            {activeScenePackage.blenderSceneStage.worldCollectionName}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-slate-200">
                          Reused across{' '}
                          <span className="font-mono text-white">
                            {activeScenePackage.blenderSceneStage.sharedSceneNumbers.length}
                          </span>{' '}
                          scene(s) on 1.0m metric floor grid (zero per-shot room rebuild).
                        </div>
                        <div className="pt-0.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="scene-copy-world-set-btn"
                            onClick={() => {
                              void copyTextSafe(
                                activeScenePackage.blenderSceneStage.worldSetPrompt,
                              ).then((ok) => {
                                if (ok) flashSceneCopyLabel('Copied World Set');
                              });
                            }}
                            className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                          >
                            <Copy aria-hidden="true" className="w-3 h-3 text-slate-400" />
                            <span>Copy World Set Prompt</span>
                          </button>
                        </div>
                      </div>

                      <div className="rounded-[3px] border border-white/10 bg-[#121417] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10.5px] uppercase tracking-wide text-slate-400">
                            Tier 2 · Stage, Cast &amp; Master Cameras
                          </span>
                          <span className="font-mono text-[10.5px] text-slate-300">
                            {activeScenePackage.blenderSceneStage.castRigs.length} Rigs
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {activeScenePackage.blenderSceneStage.cameraPool.map((cam) => (
                            <span
                              key={cam.camId}
                              data-testid={`stage-cam-chip-${cam.camId}`}
                              className="rounded-[3px] border border-white/15 bg-[#0b0c0e] px-1.5 py-0.5 font-mono text-[10.5px] text-slate-200 tabular-nums"
                            >
                              {cam.camId} · {cam.canonicalFocalMm}mm (Sh. {cam.shotNumbers.join(',')})
                            </span>
                          ))}
                        </div>
                        <div className="pt-0.5 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            data-testid="scene-copy-stage-btn"
                            onClick={() => {
                              void copyTextSafe(
                                activeScenePackage.blenderSceneStage.stageLightingAndCastPrompt,
                              ).then((ok) => {
                                if (ok) flashSceneCopyLabel('Copied Stage & Pool');
                              });
                            }}
                            className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                          >
                            <Copy aria-hidden="true" className="w-3 h-3 text-slate-400" />
                            <span>Copy Stage Lighting &amp; Cast</span>
                          </button>
                          <button
                            type="button"
                            data-testid="scene-download-blender-py-btn"
                            onClick={handleDownloadBlenderBlockoutPy}
                            title={`Download ${activeScenePackage.sceneCode}_Blender_Blockout.py for Blender 4.2+ / 5.1+`}
                            className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors whitespace-nowrap"
                          >
                            <Download aria-hidden="true" className="w-3 h-3 text-slate-400" />
                            <span>Download Scene .py</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Dedicated Uncluttered Lower-Right Anchor: 3D Stage + Script Preview for Scene <N> */}
            <div className="px-4 pb-3 pt-1 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                data-testid="scene-open-3d-stage-btn"
                onClick={() => {
                  closeAllStudioModals();
                  setIsStoryboardStageOpen(true);
                }}
                className="inline-flex h-7 items-center rounded-[3px] border border-white/15 bg-[#171a1f] px-3 text-xs font-medium text-slate-200 hover:border-white/25 hover:text-white transition-colors whitespace-nowrap"
              >
                3D Stage ({activeScenePackage.sceneCode})
              </button>
              <button
                type="button"
                data-testid="scene-script-preview-btn"
                aria-pressed={isCurrentSceneScriptPreviewOpen}
                onClick={() => handleToggleSceneScriptPreview(activeScenePackage.sceneNumber)}
                className={`inline-flex h-7 items-center rounded-[3px] border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  isCurrentSceneScriptPreviewOpen
                    ? 'border-white/30 bg-[#171a1f] text-white'
                    : 'border-white/15 bg-[#171a1f] text-slate-200 hover:border-white/25 hover:text-white'
                }`}
              >
                Script Preview for Scene {activeScenePackage.sceneNumber}
              </button>
            </div>

            {/* Progressive-Disclosure Scene-Wide Direction Bubbles Drawer */}
            {isSceneBubblesOpen && (
              <div className="px-4 py-3 border-t border-[var(--st-border)] bg-[#0b0c0e]/70">
                <CascadingBubbleBar
                  scopeLabel="Scene Direction"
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
            )}
          </section>

          {/* Scene-Level Required Reference Plates Disclosure Box */}
          <SceneRequiredPlatesBox
            scenePackage={activeScenePackage}
            linkedPlatesById={activeProject.linkedPlatesById}
            masterThumbUrlsByKey={masterThumbUrlsByKey}
            onOpenMasterStitcher={(h) => handleOpenMasterStitcher(h)}
          />

          {/* Calm Storyboard Shot Cards */}
          <StudioErrorBoundary
            compact
            boundaryTitle="Scene Storyboard Cards"
            resetKey={`${activeProject.projectId}-${clampedSelectedSceneNumber}`}
          >
            <section
              id="section-shot-deck"
              aria-label={`Storyboard shots for ${activeScenePackage.sceneCode}`}
              className="space-y-3"
            >
              {filteredShotEntries.length === 0 ? (
                <div className="bg-[#14161b] border border-[var(--st-border)] rounded-[4px] p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-200">
                    No shots match the active filter
                  </p>
                  <p className="text-xs text-slate-400">
                    Clear the shot search filter to view all {activeScenePackage.totalCuts} shots in{' '}
                    {activeScenePackage.sceneCode}.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShotSearchQuery('');
                      setShowRemainingOnly(false);
                    }}
                    className="mt-1 h-7 px-3 text-xs font-medium text-white border border-white/20 bg-[#171a1f] hover:border-white/35 rounded-[3px] transition-colors"
                  >
                    Show All Shots
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredShotEntries.map(({ shot, rawCut, index: rawShotIndex }) => (
                    <FlowShotCard
                      key={shot.shotId}
                      shot={shot}
                      rawCut={rawCut}
                      shotIndex={rawShotIndex}
                      sceneNumber={clampedSelectedSceneNumber}
                      project={activeProject}
                      promptMode={promptMode}
                      includePlateHandlesOnCopy={includePlateHandlesOnCopy}
                      isSelected={selectedShotEntry?.shot.shotId === shot.shotId}
                      isCompleted={Boolean(completedShotIds[shot.shotId])}
                      masterThumbUrlsByKey={masterThumbUrlsByKey}
                      takes={activeProject.shotTakeLedger?.[shot.shotId]}
                      onSelectShot={(shotId) => {
                        setSelectedShotId(shotId);
                        setRightRailMode((prev) =>
                          prev === 'script_preview' ? 'script_preview' : 'inspector',
                        );
                      }}
                      onToggleComplete={handleToggleShotComplete}
                      onResetAllShotEdits={handleResetAllShotEdits}
                      onResetShotLinks={(shotId) =>
                        void dispatchScriptCraftCommand(
                          scriptCraftCommandRegistry,
                          'shot.resetLinks',
                          { shotId },
                        )
                      }
                      onInsert4sPropCutaway={handleInsert4sPropCutaway}
                      onLinkSlotPlate={handleLinkSlotPlate}
                      onDropFilesOnSlot={(sid, slotNum, files, scope) =>
                        void handleDropFilesOnSlot(sid, slotNum, files, scope)
                      }
                      onClearManualSlotLink={handleClearManualSlotLink}
                      rootHandle={studioRootHandle}
                      onIngestFootageDrop={(sid, file) =>
                        void handleIngestShotFootageDrop(sid, file)
                      }
                      onHollywoodDrop={(files, ctx) => void handleHollywoodAssetDrop(files, ctx)}
                      onSwitchCircledTake={handleSwitchCircledTake}
                      onCopyPlatePng={(name) => void handleCopyPlatePng(name)}
                    />
                  ))}
                </div>
              )}
            </section>
          </StudioErrorBoundary>
        </main>

        {/* ZONE 4 — Single Mutually-Exclusive Right-Docked Rail (Shot Inspector OR Single-Scene Script Preview) */}
        <StudioErrorBoundary
          compact
          boundaryTitle={
            rightRailMode === 'script_preview'
              ? 'Single-Scene Script Preview'
              : 'Selected Shot Inspector'
          }
          resetKey={`${activeProject.projectId}-${rightRailMode ?? 'closed'}-${
            rightRailMode === 'script_preview'
              ? (scriptPreviewSceneNumber ?? clampedSelectedSceneNumber)
              : (selectedShotEntry?.shot.shotId ?? 'none')
          }`}
        >
          {rightRailMode === 'script_preview' && activeScriptPreview ? (
            <SceneScriptPreviewPane
              preview={activeScriptPreview}
              showNotes={showScriptNotes}
              hideMenuBar={hostFlags.hideMenuBar}
              hasPrevScene={activeScriptPreview.sceneNumber > 1}
              hasNextScene={activeScriptPreview.sceneNumber < totalScenesInProject}
              onSelectPrevScene={() => {
                const prevNum = Math.max(1, activeScriptPreview.sceneNumber - 1);
                setSelectedSceneNumber(prevNum);
                setShotSearchQuery('');
                setScriptPreviewSceneNumber(prevNum);
              }}
              onSelectNextScene={() => {
                const nextNum = Math.min(totalScenesInProject, activeScriptPreview.sceneNumber + 1);
                setSelectedSceneNumber(nextNum);
                setShotSearchQuery('');
                setScriptPreviewSceneNumber(nextNum);
              }}
              onSwitchRailTab={(tab) => {
                setRightRailMode(tab);
                if (tab === 'script_preview') {
                  setScriptPreviewSceneNumber(clampedSelectedSceneNumber);
                }
              }}
              onToggleShowNotes={() => setShowScriptNotes((v) => !v)}
              onClose={() =>
                void dispatchScriptCraftCommand(
                  scriptCraftCommandRegistry,
                  'scene.closeScriptPreview',
                )
              }
            />
          ) : (
            <SelectedShotInspector
              isOpen={rightRailMode === 'inspector'}
              shot={selectedShotEntry?.shot ?? null}
              rawCut={selectedShotEntry?.rawCut ?? null}
              shotIndex={selectedShotEntry?.index ?? 0}
              totalSceneShots={activeScenePackage.totalCuts}
              sceneNumber={clampedSelectedSceneNumber}
              project={activeProject}
              roadmap={activeScenePackage.roadmap}
              promptMode={promptMode}
              flowMode={flowMode}
              voFlowMode={activeProject.voFlowMode ?? 'nle_track'}
              includePlateHandlesOnCopy={includePlateHandlesOnCopy}
              isCompleted={Boolean(
                selectedShotEntry && completedShotIds[selectedShotEntry.shot.shotId],
              )}
              projectId={activeProject.projectId}
              projectTitle={activeProject.projectTitle}
              sceneContext={`${activeScenePackage.sceneCode} · ${activeScenePackage.slugline}`}
              aiModelsEnabled={craftSettings.ai_flags.aiModelsEnabled}
              customBubblePresets={activeProject.customBubblePresets ?? []}
              masterThumbUrlsByKey={masterThumbUrlsByKey}
              onSwitchRailTab={(tab) => {
                setRightRailMode(tab);
                if (tab === 'script_preview') {
                  setScriptPreviewSceneNumber(clampedSelectedSceneNumber);
                }
              }}
              onClose={() => setRightRailMode(null)}
              onSelectPrevShot={() => {
                if (!selectedShotEntry || selectedShotEntry.index <= 0) return;
                const prev = activeScenePackage.shots[selectedShotEntry.index - 1];
                if (prev) setSelectedShotId(prev.shotId);
              }}
              onSelectNextShot={() => {
                if (
                  !selectedShotEntry ||
                  selectedShotEntry.index >= activeScenePackage.shots.length - 1
                ) {
                  return;
                }
                const next = activeScenePackage.shots[selectedShotEntry.index + 1];
                if (next) setSelectedShotId(next.shotId);
              }}
              onChangeFlowMode={setFlowMode}
              onChangeVoFlowMode={handleSetVoFlowMode}
              onToggleIncludePlateHandlesOnCopy={handleToggleIncludePlateHandlesOnCopy}
              onChangeSlotTargetAngle={handleChangeSlotTargetAngle}
              onLinkSlotPlate={handleLinkSlotPlate}
              onDropFilesOnSlot={(sid, slotNum, files, scope) =>
                void handleDropFilesOnSlot(sid, slotNum, files, scope)
              }
              rootHandle={studioRootHandle}
              onHollywoodDrop={(files, ctx) => void handleHollywoodAssetDrop(files, ctx)}
              onClearManualSlotLink={handleClearManualSlotLink}
              onInsert4sPropCutaway={handleInsert4sPropCutaway}
              onOpenMasterStitcher={handleOpenMasterStitcher}
              onChangeFraming={handleChangeFraming}
              onEditShot={handleEditShot}
              onSplitBeat={handleSplitBeat}
              onInsertShotBelow={handleInsertShotBelow}
              onMoveShot={handleMoveShot}
              onDeleteShot={handleDeleteShot}
              onToggleComplete={handleToggleShotComplete}
              onUpsertBubble={handleUpsertBubble}
              onDeleteBubble={handleDeleteBubble}
              onSaveBubblePreset={handleSaveBubblePreset}
              onResetShotBubbles={handleResetShotBubbles}
              onSaveShotDialogueLines={handleSaveShotDialogueLines}
              onResetShotDialogueLines={handleResetShotDialogueLines}
              onSaveCustomCompiledPrompt={handleSaveCustomCompiledPrompt}
              onResetAllShotEdits={handleResetAllShotEdits}
              onDownloadSceneBlenderPy={handleDownloadBlenderBlockoutPy}
              onOpenStageMasteringDrawer={() => {
                closeAllStudioModals();
                setIsStageMasteringOpen(true);
              }}
            />
          )}
        </StudioErrorBoundary>
      </div>

      {/* Studio Modals (isolated inside StudioErrorBoundary so modal recovery never drops active workspace) */}
      <StudioErrorBoundary
        compact
        boundaryTitle="Studio Modal Dialog"
        resetKey={`${String(anyModalOpen)}-${activeProject.projectId}-${clampedSelectedSceneNumber}`}
        onReset={closeAllStudioModals}
      >
        <Suspense fallback={null}>
          {masterStitcherState.isOpen && (
            <FlowMasterStitcherModal
              isOpen={masterStitcherState.isOpen}
              project={activeProject}
              initialHandle={masterStitcherState.handle}
              initialClock={masterStitcherState.clock}
              onClose={() => setMasterStitcherState((s) => ({ ...s, isOpen: false }))}
              onMasterSheetSaved={handleMasterSheetSaved}
            />
          )}

          {isFountainModalOpen && (
            <FountainImportModal
              isOpen={isFountainModalOpen}
              activeScene={activeSceneSpec}
              allScenes={activeProject.scenes}
              onClose={() => setIsFountainModalOpen(false)}
              onApplyBeats={handleApplyFountainBeats}
            />
          )}

          {projectModalState.isOpen && (
            <NewProjectModal
              isOpen={projectModalState.isOpen}
              initialTab={projectModalState.tab}
              activeProject={activeProject}
              pdfRenderScale={craftSettings.pdf_memory.pdfRenderScale}
              aiModelsEnabled={craftSettings.ai_flags.aiModelsEnabled}
              onClose={() => setProjectModalState((s) => ({ ...s, isOpen: false }))}
              onProjectCreated={(newPack, banner) => {
                const nextProjects = [...projects, newPack];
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
          )}

          {isAddShotModalOpen && (
            <AddShotPromptModal
              isOpen={isAddShotModalOpen}
              scenePackage={activeScenePackage}
              onClose={() => setIsAddShotModalOpen(false)}
              onAppendShot={handleAppendShotToScene}
            />
          )}

          {refPromptModalState.isOpen && (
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
          )}

          {isStressTestModalOpen && (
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
          )}

          {isFlowWorkspaceModalOpen && (
            <GoogleFlowWorkspaceModal
              isOpen={isFlowWorkspaceModalOpen}
              project={activeProject}
              activeScenePackage={activeScenePackage}
              flowMode={flowMode}
              includeFlowAgentCollectionDirective={includeFlowAgentCollectionDirective}
              onToggleFlowAgentCollectionDirective={handleToggleFlowCollectionDirective}
              onSaveFlowVoiceLockPreset={handleSaveFlowVoiceLockPreset}
              onClose={() => setIsFlowWorkspaceModalOpen(false)}
            />
          )}

          {turnoverModalState.isOpen && (
            <EditorialTurnoverModal
              isOpen={turnoverModalState.isOpen}
              initialTab={turnoverModalState.tab}
              scenePackage={activeScenePackage}
              project={activeProject}
              onClose={() => setTurnoverModalState((s) => ({ ...s, isOpen: false }))}
            />
          )}

          {isStoryboardStageOpen && (
            <SceneStoryboardStageWorkspace
              project={activeProject}
              activeSceneNumber={clampedSelectedSceneNumber}
              initialShotNumber={(selectedShotEntry?.index ?? 0) + 1}
              sceneShotCount={activeScenePackage.totalCuts}
              shotCharacterNamesByShotNumber={Object.fromEntries(
                activeScenePackage.shots.map((s) => [
                  s.shotNumber,
                  s.characterIngredient
                    ? [s.characterIngredient.label.split('—')[0].trim()]
                    : [],
                ]),
              )}
              onClose={() => setIsStoryboardStageOpen(false)}
              onSaveStageState={handleSaveStageState}
              onOpenStageMasteringDrawer={() => {
                setIsStoryboardStageOpen(false);
                setIsStageMasteringOpen(true);
              }}
            />
          )}

          {isEnvironmentTriageOpen && (
            <EnvironmentTriageDrawerModal
              isOpen={isEnvironmentTriageOpen}
              project={activeProject}
              activeSceneNumber={clampedSelectedSceneNumber}
              onApproveCluster={handleApproveEnvironmentCluster}
              onApproveAllClusters={handleApproveAllEnvironmentClusters}
              onOpenThreeJsStage={() => {
                setIsEnvironmentTriageOpen(false);
                setIsStoryboardStageOpen(true);
              }}
              onClose={() => setIsEnvironmentTriageOpen(false)}
            />
          )}

          {isStageMasteringOpen && (
            <StageProductionMasteringDrawer
              isOpen={isStageMasteringOpen}
              project={activeProject}
              scenePackage={activeScenePackage}
              selectedShotId={selectedShotEntry?.shot.shotId ?? null}
              onIngestApprovedZipOrPlates={(files) => handleLinkPlatesFolder(files)}
              onSaveTwoShotTransitionBridge={handleSaveTwoShotTransitionBridge}
              onRemoveTwoShotTransitionBridge={handleRemoveTwoShotTransitionBridge}
              onOpenThreeJsStage={() => {
                setIsStageMasteringOpen(false);
                setIsStoryboardStageOpen(true);
              }}
              onClose={() => setIsStageMasteringOpen(false)}
            />
          )}

          {isSaveSlotsModalOpen && (
            <SaveSlotsModal
              isOpen={isSaveSlotsModalOpen}
              currentSnapshot={currentWorkspaceSnapshot}
              onClose={() => setIsSaveSlotsModalOpen(false)}
              onLoadSnapshot={handleLoadWorkspaceSnapshot}
              onDownloadTextFile={(name, text, mime) =>
                triggerBrowserDownload(name, text, mime, hostFlags)
              }
            />
          )}

          {/* storytold/craft-libs Shell Overlays: Backstage, History Drawer, Actions Palette, Settings & Help Center */}
          {isBackstageOpen && (
            <CraftBackstage
              isOpen={isBackstageOpen}
              initialSection={backstageInitialSection}
              projects={projects}
              activeProjectId={activeProject.projectId}
              onClose={() => setIsBackstageOpen(false)}
              onSelectProject={(projectId) => {
                const targetProj = projects.find((p) => p.projectId === projectId);
                setShotSearchQuery('');
                commitWorkspaceMutation({
                  nextProjects: projects,
                  nextActiveProjectId: projectId,
                  nextSceneNumber: 1,
                  actionLabel: `Switched Project (${targetProj?.projectTitle ?? projectId})`,
                });
              }}
              onOpenNewProjectModal={() => setProjectModalState({ isOpen: true, tab: 'NEW_PROJECT' })}
              onOpenCommitScriptModal={() =>
                setProjectModalState({ isOpen: true, tab: 'COMMIT_DIFF' })
              }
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
          )}

          {isHistoryDrawerOpen && (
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
          )}

          {isActionsPaletteOpen && (
            <CraftActionsPalette
              isOpen={isActionsPaletteOpen}
              isNativeDesktopHost={isNativeDesktopHost}
              onClose={() => setIsActionsPaletteOpen(false)}
              onExecuteCommand={executeCraftCommand}
            />
          )}

          {isSettingsModalOpen && (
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
          )}

          {isHelpModalOpen && (
            <CraftHelpModal
              isOpen={isHelpModalOpen}
              initialTab={helpModalTab}
              isNativeDesktopHost={isNativeDesktopHost}
              activeProjects={projects}
              loadReport={craftLoadReport}
              onClose={() => setIsHelpModalOpen(false)}
              onExecuteCommand={executeCraftCommand}
            />
          )}
        </Suspense>
      </StudioErrorBoundary>
    </div>
  );
}

export default App;
