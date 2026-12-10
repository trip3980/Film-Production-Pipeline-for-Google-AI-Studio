// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clapperboard,
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FileUp,
  FolderArchive,
  GitCommitHorizontal,
  History,
  Layers,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Redo2,
  Undo2,
} from 'lucide-react';
import {
  canRedoHistory,
  canUndoHistory,
  type CraftHistoryJournalState,
} from './craftHistoryStore';
import type { CraftCommandId } from './craftKeymap';
import type { CraftHostUrlFlags } from './craftWebBridge';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import { buildSceneBreakdownViewModel } from '../lib/ingredientAutoPopulator';
import { getDefaultIngredientBlobDriver } from '../lib/studioSettingsStore';
import type { ProjectPack } from '../types/projectPack';
import {
  type NavigatorSceneRow,
  SceneNavigatorSidebar,
} from '../components/SceneNavigatorSidebar';
import { copyTextSafe } from '../utils/exportSafe';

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
  onChangeTab: (tab: CraftToolRailTab) => void;
  onToggleCollapse: () => void;
  onSelectScene: (sceneNumber: number) => void;
  onSelectProject: (projectId: string) => void;
  onJumpToHistoryIndex: (index: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onIngestFiles: (files: FileList | null) => void;
  onExecuteCommand: (commandId: CraftCommandId) => void;
}

const RAIL_ITEMS: ReadonlyArray<{
  id: CraftToolRailTab;
  label: string;
  shortLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'SCENES', label: 'Scenes', shortLabel: 'Scenes', Icon: Clapperboard },
  { id: 'INGREDIENTS', label: 'Ingredients', shortLabel: 'Sheets', Icon: Layers },
  { id: 'PROJECT_HISTORY', label: 'Project & History', shortLabel: 'Project', Icon: History },
  { id: 'EXPORT', label: 'Export', shortLabel: 'Export', Icon: Download },
];

export const CraftToolRailSidebar: React.FC<CraftToolRailSidebarProps> = ({
  hostFlags,
  activeTab,
  isCollapsed,
  projects,
  activeProject,
  navigatorRows,
  selectedSceneNumber,
  activeScenePackage,
  totalFilmCuts,
  averageCutsPerScene,
  totalCompletedAcrossFilm,
  historyJournal,
  blobCacheVersion,
  onChangeTab,
  onToggleCollapse,
  onSelectScene,
  onSelectProject,
  onJumpToHistoryIndex,
  onUndo,
  onRedo,
  onIngestFiles,
  onExecuteCommand,
}) => {
  const [attachedHandles, setAttachedHandles] = useState<Set<string>>(() => new Set());
  const [copiedHandle, setCopiedHandle] = useState<string | null>(null);
  const [mobilePanelOpen, setMobilePanelOpen] = useState<boolean>(false);
  const [pdfRailNotice, setPdfRailNotice] = useState<string | null>(null);
  const dropInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadAttached = async () => {
      try {
        const driver = getDefaultIngredientBlobDriver();
        const blobs = await driver.listProjectBlobs(activeProject.projectId);
        if (!cancelled) {
          setAttachedHandles(new Set(blobs.map((b) => b.handle)));
        }
      } catch {
        if (!cancelled) {
          setAttachedHandles(new Set());
        }
      }
    };
    void loadAttached();
    return () => {
      cancelled = true;
    };
  }, [activeProject.projectId, blobCacheVersion]);

  const breakdown = useMemo(
    () =>
      buildSceneBreakdownViewModel({
        project: activeProject,
        scenePackage: activeScenePackage,
        attachedHandles,
      }),
    [activeProject, activeScenePackage, attachedHandles],
  );

  const canUndo = canUndoHistory(historyJournal);
  const canRedo = canRedoHistory(historyJournal);
  const reversedHistory = useMemo(
    () => historyJournal.entries.map((entry, idx) => ({ entry, idx })).reverse(),
    [historyJournal.entries],
  );

  const activeTabMeta = RAIL_ITEMS.find((r) => r.id === activeTab) ?? RAIL_ITEMS[0];

  const handleCopyHandle = async (handle: string) => {
    const ok = await copyTextSafe(handle);
    if (ok) {
      setCopiedHandle(handle);
      window.setTimeout(() => {
        setCopiedHandle((cur) => (cur === handle ? null : cur));
      }, 1200);
    } else {
      setCopiedHandle(null);
    }
  };

  const renderPanelContent = () => {
    if (activeTab === 'SCENES') {
      return (
        <div className="flex flex-1 flex-col min-h-0">
          {/* Project Telemetry Summary Strip */}
          <div
            data-testid="global-film-telemetry"
            className="px-3 py-2 border-b border-[var(--st-border)] bg-[var(--st-panel)] text-[11px] text-slate-300 tabular-nums shrink-0"
          >
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="font-semibold text-white">
                {activeProject.scenes.length} Scenes
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-medium text-[#60a5fa]">
                {totalFilmCuts.toLocaleString()} Cuts
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span>Avg {averageCutsPerScene.toFixed(1)}/sc</span>
              {totalCompletedAcrossFilm > 0 && (
                <>
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-emerald-300 font-medium">
                    {totalCompletedAcrossFilm} done
                  </span>
                </>
              )}
            </div>
          </div>

          <SceneNavigatorSidebar
            embedded
            rows={navigatorRows}
            selectedSceneNumber={selectedSceneNumber}
            onSelectScene={(num) => {
              onSelectScene(num);
              setMobilePanelOpen(false);
            }}
          />
        </div>
      );
    }

    if (activeTab === 'INGREDIENTS') {
      return (
        <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
          {/* 1-Click Reference Sheet Bubble Prompt Launchers */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-slate-400">
              Bubble Prompt + Frozen PDF Code
            </div>
            <button
              type="button"
              onClick={() => onExecuteCommand('ingredients.charPromptCode')}
              className="flex w-full items-center gap-2 rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-left text-xs font-medium text-slate-100 hover:border-[#2d81ff]/60 hover:bg-[#25272d] transition-colors"
            >
              <FileCode2 className="h-3.5 w-3.5 text-[#60a5fa] shrink-0" />
              <span className="truncate">Character Sheet + Code…</span>
            </button>
            <button
              type="button"
              onClick={() => onExecuteCommand('ingredients.scenePromptCode')}
              className="flex w-full items-center gap-2 rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-left text-xs font-medium text-slate-100 hover:border-[#2d81ff]/60 hover:bg-[#25272d] transition-colors"
            >
              <FileCode2 className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span className="truncate">Scene &amp; 360° Sheet + Code…</span>
            </button>
          </div>

          {/* Single / Batch Image Plate Dropzone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) {
                const arr = Array.from(e.dataTransfer.files);
                if (arr.some((f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf')) {
                  setPdfRailNotice(
                    'Google Flow only accepts image files (.png, .jpg, .webp) as Ingredients — select your converted PNG/JPG reference sheet plates.',
                  );
                } else {
                  setPdfRailNotice(null);
                }
                onIngestFiles(e.dataTransfer.files);
              }
            }}
            className="rounded-[4px] border border-dashed border-[#343946] bg-[#101014] p-3 text-center space-y-2"
          >
            <input
              ref={dropInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              multiple
              className="sr-only"
              onChange={(e) => {
                setPdfRailNotice(null);
                onIngestFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <p className="text-[11px] text-slate-300 leading-snug">
              Drop `.png`, `.jpg`, or `.webp` Reference Image Plates to bind directly to `@Handles`.
            </p>
            {pdfRailNotice && (
              <p role="alert" className="text-[11px] text-amber-300 leading-snug">
                {pdfRailNotice}
              </p>
            )}
            <button
              type="button"
              onClick={() => dropInputRef.current?.click()}
              className="inline-flex h-7 items-center gap-1.5 rounded-[3px] bg-[#2d81ff] px-2.5 text-xs font-medium text-white hover:bg-[#246ee0] transition-colors"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Add Image Plates</span>
            </button>
          </div>

          {/* Active Scene Drawers Summary */}
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{activeScenePackage.sceneCode} Active @Ingredients</span>
              <span className="font-mono tabular-nums text-slate-300">
                {attachedHandles.size} cached
              </span>
            </div>

            {(
              [
                {
                  groupLabel: 'Characters',
                  items: breakdown.characters.map((c) => ({
                    handle: c.handle,
                    label: c.characterName,
                    isAttached: c.status === 'Attached',
                  })),
                },
                {
                  groupLabel: '360° Rooms',
                  items: breakdown.locations.map((l) => ({
                    handle: l.handle,
                    label: l.label,
                    isAttached: l.status === 'Attached',
                  })),
                },
                {
                  groupLabel: 'Props & Pets',
                  items: breakdown.propsVehiclesPets.map((p) => ({
                    handle: p.handle,
                    label: p.label,
                    isAttached: p.status === 'Attached',
                  })),
                },
              ] as const
            ).map(({ groupLabel, items }) => (
              <div key={groupLabel} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-300">
                  <span>{groupLabel}</span>
                  <span className="font-mono text-slate-400 tabular-nums">{items.length}</span>
                </div>
                {items.length === 0 ? (
                  <p className="text-[11px] text-slate-500">None in this scene</p>
                ) : (
                  <div className="space-y-1">
                    {items.map((item) => (
                      <button
                        key={item.handle}
                        type="button"
                        onClick={() => void handleCopyHandle(item.handle)}
                        title={`Copy ${item.handle}`}
                        className="flex w-full items-center justify-between gap-2 rounded-[3px] border border-[var(--st-border)] bg-[#101014] px-2 py-1 text-left text-[11px] hover:border-[#3c414e]"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-slate-200">{item.handle}</div>
                          <div className="truncate text-[10px] text-slate-400">{item.label}</div>
                        </div>
                        <span className="shrink-0 font-mono text-[10px]">
                          {copiedHandle === item.handle ? (
                            <span className="text-emerald-300 inline-flex items-center gap-0.5">
                              <Check className="h-3 w-3" />
                              Copied
                            </span>
                          ) : item.isAttached ? (
                            <span className="text-emerald-400">Attached</span>
                          ) : (
                            <span className="text-amber-300/80 inline-flex items-center gap-1">
                              <Copy className="h-2.5 w-2.5" />
                              Copy
                            </span>
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (activeTab === 'PROJECT_HISTORY') {
      return (
        <div className="flex flex-1 flex-col min-h-0 overflow-hidden">
          <div className="p-3 space-y-2.5 border-b border-[var(--st-border)] shrink-0">
            <div className="rounded-[4px] border border-[var(--st-border)] bg-[#101014] p-2.5 space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400">Active Project</div>
              <div className="text-xs font-semibold text-white truncate">
                {activeProject.projectTitle}
              </div>
              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                {activeProject.scenes.length} scenes · {totalFilmCuts.toLocaleString()} cuts
              </div>
              {projects.length > 1 && (
                <div className="pt-1 border-t border-[#1e2128] space-y-1 max-h-28 overflow-y-auto">
                  {projects.map((p) => {
                    const active = p.projectId === activeProject.projectId;
                    return (
                      <button
                        key={p.projectId}
                        type="button"
                        onClick={() => onSelectProject(p.projectId)}
                        className={`flex w-full items-center justify-between gap-2 rounded-[3px] px-2 py-1 text-left text-[11px] ${
                          active
                            ? 'bg-[#2d81ff]/20 text-white font-medium'
                            : 'text-slate-300 hover:bg-[#1e1f22]'
                        }`}
                      >
                        <span className="truncate">{p.projectTitle}</span>
                        <span className="font-mono text-[10px] text-slate-400 shrink-0">
                          {p.scenes.length} sc
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => onExecuteCommand('file.newProject')}
                className="flex items-center gap-2 rounded-[3px] bg-[#2d81ff] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#246ee0] transition-colors"
              >
                <FilePlus2 className="h-3.5 w-3.5 shrink-0" />
                <span>+ New Film Project…</span>
              </button>
              <button
                type="button"
                onClick={() => onExecuteCommand('file.commitScript')}
                className="flex items-center gap-2 rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#26282f] transition-colors"
              >
                <GitCommitHorizontal className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>Update Script (Commit Diff)…</span>
              </button>
              <button
                type="button"
                onClick={() => onExecuteCommand('file.saveSlots')}
                className="flex items-center gap-2 rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#26282f] transition-colors"
              >
                <FolderArchive className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>Save / Load Slots…</span>
              </button>
            </div>
          </div>

          {/* Docked History Timeline */}
          <div className="flex flex-1 flex-col min-h-0 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-semibold text-white tabular-nums">
                History ({historyJournal.entries.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={onUndo}
                  aria-label="Undo"
                  title="Undo"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] text-slate-200 hover:bg-[#26282f] disabled:opacity-35 disabled:pointer-events-none"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={onRedo}
                  aria-label="Redo"
                  title="Redo"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] text-slate-200 hover:bg-[#26282f] disabled:opacity-35 disabled:pointer-events-none"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onExecuteCommand('edit.history')}
                  className="h-6 rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-1.5 text-[11px] text-slate-300 hover:text-white"
                >
                  Timeline
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1 min-h-0 pr-0.5">
              {reversedHistory.map(({ entry, idx }) => {
                const isCurrent = idx === historyJournal.cursorIndex;
                const isFuture = idx > historyJournal.cursorIndex;
                return (
                  <button
                    key={entry.entryId}
                    type="button"
                    onClick={() => onJumpToHistoryIndex(idx)}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`flex w-full items-center justify-between gap-2 rounded-[3px] border px-2 py-1.5 text-left text-[11px] transition-colors ${
                      isCurrent
                        ? 'border-[#2d81ff]/70 bg-[#2d81ff]/18 text-white font-medium'
                        : isFuture
                          ? 'border-transparent bg-transparent text-slate-500 hover:bg-[#1e1f22] hover:text-slate-300'
                          : 'border-[#1f222a] bg-[#101014] text-slate-200 hover:bg-[#1e1f22]'
                    }`}
                  >
                    <span className="truncate">
                      #{String(idx + 1).padStart(2, '0')} {entry.actionLabel}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                      {entry.sceneCode}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    // EXPORT Tab
    return (
      <div className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0">
        <button
          type="button"
          onClick={() => onExecuteCommand('scene.copyCombinedPrompt')}
          className="flex w-full items-center justify-center gap-2 rounded-[3px] bg-[#2d81ff] px-3 py-2 text-xs font-semibold text-white hover:bg-[#246ee0] transition-colors"
        >
          <Copy className="h-3.5 w-3.5 shrink-0" />
          <span>Copy Whole-Scene Flow Prompt</span>
        </button>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">
            Adobe Premiere Pro &amp; CC
          </div>
          <button
            type="button"
            onClick={() => onExecuteCommand('export.adobeXml')}
            className="flex w-full items-center justify-between rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-[#26282f]"
          >
            <span>{activeScenePackage.sceneCode} Premiere 24fps XML</span>
            <Download className="h-3.5 w-3.5 text-amber-300 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => onExecuteCommand('export.adobeMasterXml')}
            className="flex w-full items-center justify-between rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-[#26282f]"
          >
            <span>Full Film Master XML</span>
            <Download className="h-3.5 w-3.5 text-amber-300 shrink-0" />
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onExecuteCommand('export.edl')}
              className="rounded-[3px] border border-[#2a2d36] bg-[#101014] px-2 py-1.5 text-xs text-slate-300 hover:bg-[#1e1f22]"
            >
              CMX 3600 .edl
            </button>
            <button
              type="button"
              onClick={() => onExecuteCommand('export.ale')}
              className="rounded-[3px] border border-[#2a2d36] bg-[#101014] px-2 py-1.5 text-xs text-slate-300 hover:bg-[#1e1f22]"
            >
              Avid .ale
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">Apple Final Cut Pro</div>
          <button
            type="button"
            onClick={() => onExecuteCommand('export.appleFcpxml')}
            className="flex w-full items-center justify-between rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-[#26282f]"
          >
            <span>{activeScenePackage.sceneCode} Final Cut (.fcpxml)</span>
            <Download className="h-3.5 w-3.5 text-slate-300 shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => onExecuteCommand('export.appleMasterFcpxml')}
            className="flex w-full items-center justify-between rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-[#26282f]"
          >
            <span>Full Film Master (.fcpxml)</span>
            <Download className="h-3.5 w-3.5 text-slate-300 shrink-0" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-400">
            ArtCraft / FilmCraft (craft-timeline)
          </div>
          <button
            type="button"
            onClick={() => onExecuteCommand('export.craftOtio')}
            className="flex w-full items-center justify-between rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-[#26282f]"
          >
            <span>{activeScenePackage.sceneCode} OpenTimelineIO (.otio)</span>
            <Download className="h-3.5 w-3.5 text-[#60a5fa] shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => onExecuteCommand('export.craftMasterOtio')}
            className="flex w-full items-center justify-between rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2.5 py-1.5 text-left text-xs text-slate-200 hover:bg-[#26282f]"
          >
            <span>Full Film Master (.otio)</span>
            <Download className="h-3.5 w-3.5 text-[#60a5fa] shrink-0" />
          </button>
          <button
            type="button"
            onClick={() => onExecuteCommand('export.allBundle')}
            className="flex w-full items-center justify-between rounded-[3px] border border-[#2d81ff]/40 bg-[#2d81ff]/15 px-2.5 py-1.5 text-left text-xs font-medium text-[#93c5fd] hover:bg-[#2d81ff]/25"
          >
            <span className="flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5" />
              <span>All Editorial Formats (.zip)</span>
            </span>
          </button>
        </div>

        <div className="space-y-1.5 pt-1 border-t border-[var(--st-border)]">
          <div className="text-[11px] font-medium text-slate-400">Optional Scene Docs</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onExecuteCommand('scene.exportMarkdown')}
              className="rounded-[3px] border border-[#2a2d36] bg-[#101014] px-2 py-1.5 text-xs text-slate-300 hover:bg-[#1e1f22]"
            >
              Binder (.md)
            </button>
            <button
              type="button"
              onClick={() => onExecuteCommand('scene.exportJson')}
              className="rounded-[3px] border border-[#2a2d36] bg-[#101014] px-2 py-1.5 text-xs text-slate-300 hover:bg-[#1e1f22]"
            >
              Data (.json)
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Mobile Compact Rail Bar (< lg) */}
      <div className="lg:hidden border-b border-[var(--st-border)] bg-[var(--st-panel)]">
        <div className="flex items-center justify-between gap-2 px-2.5 py-2">
          <div className="grid grid-cols-4 gap-1 flex-1 min-w-0">
            {RAIL_ITEMS.map(({ id, shortLabel, Icon }) => {
              const selected = activeTab === id && mobilePanelOpen;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (activeTab === id && mobilePanelOpen) {
                      setMobilePanelOpen(false);
                    } else {
                      onChangeTab(id);
                      setMobilePanelOpen(true);
                    }
                  }}
                  className={`inline-flex h-7 min-w-0 items-center justify-center gap-1 rounded-[3px] px-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    selected
                      ? 'bg-[#2d81ff] text-white'
                      : 'border border-[#2a2d36] bg-[#1e1f22] text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{shortLabel}</span>
                </button>
              );
            })}
          </div>
          <span className="hidden sm:inline font-mono text-[11px] text-slate-300 shrink-0 tabular-nums">
            {activeScenePackage.sceneCode}
          </span>
        </div>

        {mobilePanelOpen && (
          <div className="border-t border-[var(--st-border)] bg-[var(--st-bg)] max-h-[60vh] flex flex-col overflow-hidden">
            {renderPanelContent()}
          </div>
        )}
      </div>

      {/* Desktop Flush-Left 40px Icon Tool Rail + 276px Collapsible Docked Sidebar */}
      <aside
        data-testid="craft-tool-rail-sidebar"
        aria-label="Studio Tool Rail and Docked Sidebar"
        className={`hidden lg:flex shrink-0 sticky ${
          hostFlags.hideMenuBar
            ? 'top-0 h-screen'
            : 'top-[var(--st-chrome-h)] h-[calc(100vh-var(--st-chrome-h))]'
        } z-30 bg-[var(--st-panel)]`}
      >
        {/* 40px Vertical Icon Tool Rail */}
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="Studio sidebar panels"
          className="w-10 shrink-0 border-r border-[var(--st-border)] bg-[var(--st-panel)] flex flex-col items-center justify-between py-2"
        >
          <div className="flex flex-col items-center gap-1.5">
            {RAIL_ITEMS.map(({ id, label, Icon }) => {
              const isActive = !isCollapsed && activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    if (isCollapsed) {
                      onChangeTab(id);
                      onToggleCollapse();
                    } else if (activeTab === id) {
                      onToggleCollapse();
                    } else {
                      onChangeTab(id);
                    }
                  }}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-[3px] transition-colors ${
                    isActive
                      ? 'bg-[#2d81ff]/20 text-[#60a5fa] border border-[#2d81ff]/45'
                      : 'text-slate-400 hover:bg-[#1e1f22] hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand sidebar panel' : 'Collapse rail to icons'}
            title={
              isCollapsed
                ? 'Expand Left Sidebar (Ctrl+B)'
                : 'Collapse Rail to Icons (Ctrl+B)'
            }
            className="inline-flex h-8 w-8 items-center justify-center rounded-[3px] text-slate-400 hover:bg-[#1e1f22] hover:text-slate-100 transition-colors"
          >
            {isCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* 276px Collapsible Docked Sidebar Drawer */}
        {!isCollapsed && (
          <div
            data-testid="craft-docked-sidebar"
            className="w-[276px] shrink-0 border-r border-[var(--st-border)] bg-[var(--st-bg)] flex flex-col min-h-0 overflow-hidden"
          >
            <div className="h-9 px-3 border-b border-[var(--st-border)] bg-[#14151a] flex items-center justify-between shrink-0">
              <span className="text-xs font-semibold text-slate-100 truncate">
                {activeTabMeta.label}
              </span>
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse to Icons"
                title="Collapse Rail to Icons (Ctrl+B)"
                className="inline-flex h-6 w-6 items-center justify-center rounded-[3px] text-slate-400 hover:bg-[#1e1f22] hover:text-white transition-colors"
              >
                <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {renderPanelContent()}
          </div>
        )}
      </aside>
    </>
  );
};
