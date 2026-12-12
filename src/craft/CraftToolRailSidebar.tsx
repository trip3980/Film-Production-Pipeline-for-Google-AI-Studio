// SPDX-License-Identifier: Apache-2.0
import React, { useState } from 'react';
import { Check, Copy, Layers } from 'lucide-react';
import type { CraftHistoryJournalState } from './craftHistoryStore';
import type { CraftCommandId } from './craftKeymap';
import type { CraftHostUrlFlags } from './craftWebBridge';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import type {
  FlowAssignedVoiceLockRecord,
  FlowMasterSheetRecord,
  ProjectPack,
} from '../types/projectPack';
import type { BlenderWorldSetSpec, LightingClock } from '../types/promptBubbles';
import { ReferencePlatesSidebarPanel } from '../components/ReferencePlatesSidebarPanel';
import {
  type NavigatorSceneRow,
  SceneNavigatorSidebar,
} from '../components/SceneNavigatorSidebar';
import { StudioProjectTreePanel } from '../components/StudioProjectTreePanel';
import type { ShotTakeLedger } from '../lib/craftNaming';
import type { HollywoodDropContext } from '../services/hollywoodAssetPropagator';
import { copyTextSafe } from '../utils/exportSafe';

export type CraftToolRailTab =
  | 'SCENES'
  | 'INGREDIENTS'
  | 'WORLD_SETS'
  | 'DISK_TREE'
  | 'PROJECT_HISTORY'
  | 'EXPORT';

export interface CraftToolRailSidebarProps {
  hostFlags: CraftHostUrlFlags;
  activeTab: CraftToolRailTab;
  isCollapsed: boolean;
  projects: ProjectPack[];
  activeProject: ProjectPack;
  navigatorRows: NavigatorSceneRow[];
  selectedSceneNumber: number;
  activeScenePackage: CompiledSceneFlowPackage;
  worldSets: BlenderWorldSetSpec[];
  totalFilmCuts: number;
  averageCutsPerScene: number;
  totalCompletedAcrossFilm: number;
  historyJournal: CraftHistoryJournalState;
  blobCacheVersion: number;
  masterThumbUrlsByKey?: ReadonlyMap<string, string>;
  rootHandle?: FileSystemDirectoryHandle | null;
  takeLedger?: ShotTakeLedger;
  onChangeTab: (tab: CraftToolRailTab) => void;
  onToggleCollapse: () => void;
  onSelectScene: (sceneNumber: number) => void;
  onSelectProject: (projectId: string) => void;
  onJumpToHistoryIndex: (index: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onIngestFiles: (files: FileList | readonly File[] | null) => void;
  onLinkPlatesFolder: (files: FileList | readonly File[] | null) => void;
  onExecuteCommand: (commandId: CraftCommandId) => void;
  onOpenMasterStitcher: (handle?: `@${string}`, clock?: LightingClock | 'OUTFIT') => void;
  onMasterSheetSaved: (record: FlowMasterSheetRecord, statusMessage: string) => void;
  onRejectPdfUpload: (message: string) => void;
  onMountRoot?: () => void;
  onScaffoldHollywoodTree?: () => void;
  onHollywoodDrop?: (
    files: FileList | readonly File[],
    context: HollywoodDropContext,
  ) => void | Promise<void>;
  onStageSceneTakes?: (sceneNumber: number) => void;
  onStageAllTakes?: () => void;
  onAutoRelinkMezzanine?: () => void;
  onPurgeQueue?: (onlyCompleted: boolean) => void;
  onStageActiveScenePlates?: (sceneNumber: number) => void;
  onCopyPlatePng?: (fullFileName: string) => void | Promise<void>;
  onSaveCharacterVoicePreset?: (record: FlowAssignedVoiceLockRecord) => void;
}

export const CraftToolRailSidebar: React.FC<CraftToolRailSidebarProps> = ({
  hostFlags,
  activeTab,
  isCollapsed,
  activeProject,
  navigatorRows,
  selectedSceneNumber,
  activeScenePackage,
  worldSets,
  blobCacheVersion,
  masterThumbUrlsByKey,
  rootHandle,
  takeLedger,
  onChangeTab,
  onSelectScene,
  onIngestFiles,
  onLinkPlatesFolder,
  onExecuteCommand,
  onOpenMasterStitcher,
  onMasterSheetSaved,
  onRejectPdfUpload,
  onMountRoot,
  onScaffoldHollywoodTree,
  onHollywoodDrop,
  onStageSceneTakes,
  onStageAllTakes,
  onAutoRelinkMezzanine,
  onPurgeQueue,
  onStageActiveScenePlates,
  onCopyPlatePng,
  onSaveCharacterVoicePreset,
}) => {
  const [mobilePanelOpen, setMobilePanelOpen] = useState<boolean>(false);
  const [copiedWorldId, setCopiedWorldId] = useState<string | null>(null);
  const normalizedTab: 'SCENES' | 'INGREDIENTS' | 'WORLD_SETS' | 'DISK_TREE' =
    activeTab === 'INGREDIENTS'
      ? 'INGREDIENTS'
      : activeTab === 'WORLD_SETS'
        ? 'WORLD_SETS'
        : activeTab === 'DISK_TREE'
          ? 'DISK_TREE'
          : 'SCENES';

  const handleCopyWorldPrompt = async (worldSet: BlenderWorldSetSpec) => {
    const ok = await copyTextSafe(worldSet.worldSetPrompt);
    if (!ok) return;
    setCopiedWorldId(worldSet.worldSetId);
    window.setTimeout(() => {
      setCopiedWorldId((cur) => (cur === worldSet.worldSetId ? null : cur));
    }, 1500);
  };

  const renderPanelContent = () => {
    if (normalizedTab === 'INGREDIENTS') {
      return (
        <ReferencePlatesSidebarPanel
          project={activeProject}
          activeScenePackage={activeScenePackage}
          blobCacheVersion={blobCacheVersion}
          masterThumbUrlsByKey={masterThumbUrlsByKey}
          rootHandle={rootHandle}
          onIngestFiles={onIngestFiles}
          onLinkPlatesFolder={onLinkPlatesFolder}
          onHollywoodDrop={onHollywoodDrop}
          onOpenMasterStitcher={onOpenMasterStitcher}
          onMasterSheetSaved={onMasterSheetSaved}
          onRejectPdfUpload={onRejectPdfUpload}
          onSaveCharacterVoicePreset={onSaveCharacterVoicePreset}
        />
      );
    }

    if (normalizedTab === 'WORLD_SETS') {
      return (
        <div
          data-testid="world-sets-sidebar-panel"
          className="flex flex-1 flex-col min-h-0 overflow-y-auto p-2.5 space-y-2.5"
        >
          <div className="px-1 py-1 border-b border-white/[0.08] space-y-2">
            <div className="space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-200 flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>3D Stage &amp; Location World Sets</span>
                </span>
                <span className="font-mono text-[10.5px] text-slate-400 tabular-nums">
                  {worldSets.length} sets
                </span>
              </div>
              <p className="text-[11px] leading-snug text-slate-400">
                Stage multi-room scenes in Three.js, triage Ghibli/urban weather clusters, and bake Frame-0 keyframes.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-1.5 pb-1">
              <button
                type="button"
                data-testid="rail-open-3d-storyboard-stage-btn"
                onClick={() => onExecuteCommand('stage.openWorkspace')}
                className="inline-flex h-7 w-full items-center justify-center rounded-[3px] border border-white/25 bg-[#171a1f] px-2 text-[11px] font-semibold text-white hover:border-white/40 transition-colors"
              >
                Open 3D Storyboard &amp; Blueprint Stage…
              </button>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="rail-open-env-triage-btn"
                  onClick={() => onExecuteCommand('stage.openEnvironmentTriage')}
                  className="inline-flex h-7 items-center justify-center rounded-[3px] border border-white/15 bg-[#0d0e11] px-1.5 text-[10.5px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors truncate"
                >
                  Weather Triage…
                </button>
                <button
                  type="button"
                  data-testid="rail-open-stage-mastering-btn"
                  onClick={() => onExecuteCommand('stage.openMasteringDrawer')}
                  className="inline-flex h-7 items-center justify-center rounded-[3px] border border-white/15 bg-[#0d0e11] px-1.5 text-[10.5px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors truncate"
                >
                  Frame-0 &amp; 4K…
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {worldSets.map((ws) => {
              const isActiveWorld = ws.sceneNumbers.includes(selectedSceneNumber);
              const isCopied = copiedWorldId === ws.worldSetId;
              return (
                <div
                  key={ws.worldSetId}
                  data-testid={`world-set-card-${ws.worldSetId}`}
                  className={`rounded-[3px] border p-2.5 space-y-2 transition-colors ${
                    isActiveWorld
                      ? 'border-white/30 bg-[#171a1f]'
                      : 'border-white/15 bg-[#0d0e11] hover:border-white/25'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate font-mono text-[11px] font-semibold text-white">
                        {ws.worldHandle}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {ws.lightingVariants.join('/')}
                      </span>
                    </div>
                    <div className="truncate text-xs font-medium text-slate-200">
                      {ws.locationName}
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-400">
                      {ws.blenderCollectionName}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {ws.sceneNumbers.slice(0, 8).map((scNum) => {
                      const active = scNum === selectedSceneNumber;
                      return (
                        <button
                          key={`${ws.worldSetId}-sc-${scNum}`}
                          type="button"
                          onClick={() => {
                            onSelectScene(scNum);
                            setMobilePanelOpen(false);
                          }}
                          className={`rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] tabular-nums transition-colors ${
                            active
                              ? 'border-white/35 bg-[#222631] text-white'
                              : 'border-white/15 bg-[#121417] text-slate-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          Sc.{scNum}
                        </button>
                      );
                    })}
                    {ws.sceneNumbers.length > 8 && (
                      <span className="font-mono text-[10px] text-slate-500">
                        +{ws.sceneNumbers.length - 8}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid={`copy-world-set-btn-${ws.worldSetId}`}
                    onClick={() => void handleCopyWorldPrompt(ws)}
                    className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                        <span className="text-emerald-200">Copied World Set</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        <span>Copy World Set Prompt</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (normalizedTab === 'DISK_TREE') {
      return (
        <StudioProjectTreePanel
          project={activeProject}
          selectedSceneNumber={selectedSceneNumber}
          rootHandle={rootHandle ?? null}
          takeLedger={takeLedger ?? {}}
          onMountRoot={onMountRoot ?? (() => {})}
          onScaffoldHollywoodTree={onScaffoldHollywoodTree}
          onStageSceneTakes={onStageSceneTakes ?? (() => {})}
          onStageAllTakes={onStageAllTakes ?? (() => {})}
          onAutoRelinkMezzanine={onAutoRelinkMezzanine ?? (() => {})}
          onPurgeQueue={onPurgeQueue ?? (() => {})}
          onStageActiveScenePlates={onStageActiveScenePlates ?? (() => {})}
          onCopyPlatePng={onCopyPlatePng}
          onHollywoodDrop={onHollywoodDrop}
        />
      );
    }

    return (
      <SceneNavigatorSidebar
        embedded
        rows={navigatorRows}
        selectedSceneNumber={selectedSceneNumber}
        onSelectScene={(num) => {
          onSelectScene(num);
          setMobilePanelOpen(false);
        }}
        onHollywoodDrop={onHollywoodDrop}
      />
    );
  };

  return (
    <>
      {/* Mobile Compact 5-Tab Bar (< lg) */}
      <div className="lg:hidden border-b border-[var(--st-border)] bg-[var(--st-panel)]">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="grid grid-cols-5 gap-1 flex-1 min-w-0">
            {(
              [
                { id: 'SCENES', label: `Scenes (${activeProject.scenes.length})` },
                { id: 'INGREDIENTS', label: 'Ingredients' },
                { id: 'WORLD_SETS', label: 'World Sets' },
                { id: 'DISK_TREE', label: 'Disk' },
              ] as const
            ).map((tab) => {
              const selected = normalizedTab === tab.id && mobilePanelOpen;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (normalizedTab === tab.id && mobilePanelOpen) {
                      setMobilePanelOpen(false);
                    } else {
                      onChangeTab(tab.id);
                      setMobilePanelOpen(true);
                    }
                  }}
                  className={`inline-flex h-7 min-w-0 items-center justify-center rounded-[3px] px-1 text-xs font-medium whitespace-nowrap transition-colors ${
                    selected
                      ? 'bg-[#222631] text-white border border-white/15'
                      : 'border border-[var(--st-border)] bg-[#0d0e11] text-slate-300'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setMobilePanelOpen(false);
                onExecuteCommand('editorial.exportInterchange');
              }}
              className="inline-flex h-7 min-w-0 items-center justify-center rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-1 text-xs font-medium text-slate-300 whitespace-nowrap transition-colors"
            >
              <span className="truncate">Export</span>
            </button>
          </div>
        </div>

        {mobilePanelOpen && (
          <div className="border-t border-[var(--st-border)] bg-[var(--st-bg)] max-h-[60vh] flex flex-col overflow-hidden">
            {renderPanelContent()}
          </div>
        )}
      </div>

      {/* Desktop Collapsible Left Sidebar (296px, 5 clean tabs: Scenes | Ingredients | World Sets | Disk | Export) */}
      {!isCollapsed && (
        <aside
          data-testid="craft-tool-rail-sidebar"
          aria-label="Scenes, Ingredients, World Sets, Disk, and Export Sidebar"
          className={`hidden lg:flex w-[296px] shrink-0 sticky ${
            hostFlags.hideMenuBar
              ? 'top-0 h-screen'
              : 'top-[var(--st-chrome-h)] h-[calc(100vh-var(--st-chrome-h))]'
          } z-30 border-r border-[var(--st-border)] bg-[var(--st-panel)] flex-col overflow-hidden`}
        >
          <div
            data-testid="craft-docked-sidebar"
            className="flex flex-1 flex-col min-h-0 overflow-hidden"
          >
            {/* 5 Clean Tabs: Scenes | Ingredients | World Sets | Disk | Export */}
            <div
              role="tablist"
              aria-label="Left sidebar tabs"
              className="flex items-center justify-between gap-0.5 px-1.5 py-1.5 border-b border-[var(--st-border)] bg-[var(--st-panel)] shrink-0"
            >
              <button
                type="button"
                role="tab"
                data-testid="sidebar-tab-scenes"
                aria-selected={normalizedTab === 'SCENES'}
                onClick={() => onChangeTab('SCENES')}
                className={`h-7 rounded-[3px] px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  normalizedTab === 'SCENES'
                    ? 'bg-[#222631] text-white border border-white/15'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Scenes
              </button>
              <button
                type="button"
                role="tab"
                data-testid="sidebar-tab-reference-plates"
                aria-selected={normalizedTab === 'INGREDIENTS'}
                onClick={() => onChangeTab('INGREDIENTS')}
                className={`h-7 rounded-[3px] px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  normalizedTab === 'INGREDIENTS'
                    ? 'bg-[#222631] text-white border border-white/15'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Ingredients
              </button>
              <button
                type="button"
                role="tab"
                data-testid="sidebar-tab-world-sets"
                aria-selected={normalizedTab === 'WORLD_SETS'}
                onClick={() => onChangeTab('WORLD_SETS')}
                className={`h-7 rounded-[3px] px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  normalizedTab === 'WORLD_SETS'
                    ? 'bg-[#222631] text-white border border-white/15'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                World Sets
              </button>
              <button
                type="button"
                role="tab"
                data-testid="sidebar-tab-disk-tree"
                aria-selected={normalizedTab === 'DISK_TREE'}
                onClick={() => onChangeTab('DISK_TREE')}
                className={`h-7 rounded-[3px] px-1.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  normalizedTab === 'DISK_TREE'
                    ? 'bg-[#222631] text-white border border-white/15'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Disk
              </button>
              <button
                type="button"
                role="tab"
                data-testid="sidebar-tab-export"
                aria-selected={false}
                onClick={() => onExecuteCommand('editorial.exportInterchange')}
                title="Open Editorial Turnover & Export Bundle (ArtCraft / FilmCraft Primary)"
                className="h-7 rounded-[3px] px-1.5 text-[11px] font-medium text-slate-300 hover:bg-[#171a1f] hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Export
              </button>
            </div>

            {renderPanelContent()}
          </div>
        </aside>
      )}
    </>
  );
};
