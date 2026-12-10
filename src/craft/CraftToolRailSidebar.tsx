// SPDX-License-Identifier: Apache-2.0
import React, { useState } from 'react';
import type { CraftHistoryJournalState } from './craftHistoryStore';
import type { CraftCommandId } from './craftKeymap';
import type { CraftHostUrlFlags } from './craftWebBridge';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import type { FlowMasterSheetRecord, ProjectPack } from '../types/projectPack';
import type { LightingClock } from '../types/promptBubbles';
import { ReferencePlatesSidebarPanel } from '../components/ReferencePlatesSidebarPanel';
import {
  type NavigatorSceneRow,
  SceneNavigatorSidebar,
} from '../components/SceneNavigatorSidebar';

export type CraftToolRailTab = 'SCENES' | 'INGREDIENTS' | 'PROJECT_HISTORY' | 'EXPORT';

export interface CraftToolRailSidebarProps {
  hostFlags: CraftHostUrlFlags;
  activeTab: CraftToolRailTab;
  isCollapsed: boolean;
  projects: ProjectPack[];
  activeProject: ProjectPack;
  navigatorRows: NavigatorSceneRow[];
  selectedSceneNumber: number;
  activeScenePackage: CompiledSceneFlowPackage;
  totalFilmCuts: number;
  averageCutsPerScene: number;
  totalCompletedAcrossFilm: number;
  historyJournal: CraftHistoryJournalState;
  blobCacheVersion: number;
  masterThumbUrlsByKey?: ReadonlyMap<string, string>;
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
}

export const CraftToolRailSidebar: React.FC<CraftToolRailSidebarProps> = ({
  hostFlags,
  activeTab,
  isCollapsed,
  activeProject,
  navigatorRows,
  selectedSceneNumber,
  activeScenePackage,
  blobCacheVersion,
  masterThumbUrlsByKey,
  onChangeTab,
  onSelectScene,
  onIngestFiles,
  onLinkPlatesFolder,
  onOpenMasterStitcher,
  onMasterSheetSaved,
  onRejectPdfUpload,
}) => {
  const [mobilePanelOpen, setMobilePanelOpen] = useState<boolean>(false);
  const normalizedTab: 'SCENES' | 'INGREDIENTS' =
    activeTab === 'INGREDIENTS' ? 'INGREDIENTS' : 'SCENES';

  const renderPanelContent = () => {
    if (normalizedTab === 'INGREDIENTS') {
      return (
        <ReferencePlatesSidebarPanel
          project={activeProject}
          activeScenePackage={activeScenePackage}
          blobCacheVersion={blobCacheVersion}
          masterThumbUrlsByKey={masterThumbUrlsByKey}
          onIngestFiles={onIngestFiles}
          onLinkPlatesFolder={onLinkPlatesFolder}
          onOpenMasterStitcher={onOpenMasterStitcher}
          onMasterSheetSaved={onMasterSheetSaved}
          onRejectPdfUpload={onRejectPdfUpload}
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
      />
    );
  };

  return (
    <>
      {/* Mobile Compact 2-Tab Bar (< lg) */}
      <div className="lg:hidden border-b border-[var(--st-border)] bg-[var(--st-panel)]">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <div className="grid grid-cols-2 gap-1 flex-1 min-w-0">
            {(
              [
                { id: 'SCENES', label: `Scenes (${activeProject.scenes.length})` },
                { id: 'INGREDIENTS', label: 'Reference Plates' },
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
                  className={`inline-flex h-7 min-w-0 items-center justify-center rounded-[3px] px-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    selected
                      ? 'bg-[#222631] text-white border border-white/15'
                      : 'border border-[var(--st-border)] bg-[#0d0e11] text-slate-300'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {mobilePanelOpen && (
          <div className="border-t border-[var(--st-border)] bg-[var(--st-bg)] max-h-[60vh] flex flex-col overflow-hidden">
            {renderPanelContent()}
          </div>
        )}
      </div>

      {/* Desktop Collapsible Left Sidebar (280px, strictly 2 clean tabs: Scenes | Reference Plates) */}
      {!isCollapsed && (
        <aside
          data-testid="craft-tool-rail-sidebar"
          aria-label="Scenes and Reference Plates Sidebar"
          className={`hidden lg:flex w-[280px] shrink-0 sticky ${
            hostFlags.hideMenuBar
              ? 'top-0 h-screen'
              : 'top-[var(--st-chrome-h)] h-[calc(100vh-var(--st-chrome-h))]'
          } z-30 border-r border-[var(--st-border)] bg-[var(--st-panel)] flex-col overflow-hidden`}
        >
          <div
            data-testid="craft-docked-sidebar"
            className="flex flex-1 flex-col min-h-0 overflow-hidden"
          >
            {/* Strictly 2 Clean Tabs: Scenes | Reference Plates */}
            <div
              role="tablist"
              aria-label="Left sidebar tabs"
              className="grid grid-cols-2 gap-1 p-2 border-b border-[var(--st-border)] bg-[var(--st-panel)] shrink-0"
            >
              <button
                type="button"
                role="tab"
                data-testid="sidebar-tab-scenes"
                aria-selected={normalizedTab === 'SCENES'}
                onClick={() => onChangeTab('SCENES')}
                className={`h-7 rounded-[3px] px-2.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                  normalizedTab === 'SCENES'
                    ? 'bg-[#222631] text-white border border-white/15'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Scenes ({activeProject.scenes.length})
              </button>
              <button
                type="button"
                role="tab"
                data-testid="sidebar-tab-reference-plates"
                aria-selected={normalizedTab === 'INGREDIENTS'}
                onClick={() => onChangeTab('INGREDIENTS')}
                className={`h-7 rounded-[3px] px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  normalizedTab === 'INGREDIENTS'
                    ? 'bg-[#222631] text-white border border-white/15'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Reference Plates
              </button>
            </div>

            {renderPanelContent()}
          </div>
        </aside>
      )}
    </>
  );
};
