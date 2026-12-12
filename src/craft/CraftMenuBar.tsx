// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Clapperboard,
  History,
  PanelLeft,
  PanelRight,
  Search,
} from 'lucide-react';
import type { CraftHistoryJournalState } from './craftHistoryStore';
import {
  type CraftCommandId,
  resolveCraftCommands,
} from './craftKeymap';
import type { CraftHostUrlFlags } from './craftWebBridge';
import type { FlowGenerationMode } from '../lib/googleFlowCompiler';
import type { ProjectPack } from '../types/projectPack';
import type { StudioPromptMode, VoiceoverFlowMode } from '../types/promptBubbles';

export interface CraftMenuBarProps {
  hostFlags: CraftHostUrlFlags;
  projects: ProjectPack[];
  activeProjectId: string;
  activeProjectTitle: string;
  activeProjectScenesCount: number;
  activeSceneCode: string;
  flowMode: FlowGenerationMode;
  promptMode: StudioPromptMode;
  voFlowMode: VoiceoverFlowMode;
  includeFlowAgentCollectionDirective: boolean;
  shotSearchQuery: string;
  isBackstageOpen: boolean;
  isSidebarCollapsed: boolean;
  isRightInspectorOpen: boolean;
  showRemainingOnly: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  historyJournal: CraftHistoryJournalState;
  onSelectProject: (projectId: string) => void;
  onRenameProjectTitle: (nextTitle: string) => void;
  onChangePromptMode: (mode: StudioPromptMode) => void;
  onChangeShotSearchQuery: (query: string) => void;
  onToggleLeftSidebar: () => void;
  onToggleRightInspector: () => void;
  onToggleFlowCollectionDirective: (enabled: boolean) => void;
  onOpenMasterStitcher: () => void;
  onLinkPlatesFolderTrigger?: () => void;
  onMountRootTrigger?: () => void;
  onStageTakesTrigger?: () => void;
  onAutoRelinkTrigger?: () => void;
  onPurgeQueueTrigger?: () => void;
  onStageActiveScenePlatesTrigger?: () => void;
  isStoryboardStageOpen?: boolean;
  onOpenStoryboardStage?: () => void;
  onDownloadBlenderBridgeAddonPy?: () => void;
  onExecuteCommand: (commandId: CraftCommandId) => void;
  recoveryAlertMessage?: string | null;
  onOpenRecoveryHistory?: () => void;
  onDismissRecoveryAlert?: () => void;
}

type CalmMenuCategory = 'File' | 'Reference Briefs' | 'Export Timeline' | 'Flow Setup';
type TopMenuKey = CalmMenuCategory | 'RECOVERY_ALERT';

interface MenuEntrySpec {
  type: 'command' | 'action' | 'divider' | 'submenu';
  id?: CraftCommandId;
  label?: string;
  checked?: boolean;
  disabled?: boolean;
  onAction?: () => void;
  submenuKey?: 'SWITCH_PROJECT' | 'EXPORT_ADOBE' | 'EXPORT_APPLE' | 'EXPORT_CRAFT';
}

const TOP_MENUS: readonly CalmMenuCategory[] = [
  'File',
  'Reference Briefs',
  'Export Timeline',
  'Flow Setup',
];

export const CraftMenuBar: React.FC<CraftMenuBarProps> = ({
  hostFlags,
  projects,
  activeProjectId,
  activeProjectTitle,
  activeSceneCode,
  flowMode,
  promptMode,
  voFlowMode,
  includeFlowAgentCollectionDirective,
  shotSearchQuery,
  isBackstageOpen,
  isSidebarCollapsed,
  isRightInspectorOpen,
  showRemainingOnly,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  historyJournal,
  onSelectProject,
  onRenameProjectTitle,
  onChangePromptMode,
  onChangeShotSearchQuery,
  onToggleLeftSidebar,
  onToggleRightInspector,
  onToggleFlowCollectionDirective,
  onOpenMasterStitcher,
  onMountRootTrigger,
  onStageTakesTrigger,
  onAutoRelinkTrigger,
  onPurgeQueueTrigger,
  onStageActiveScenePlatesTrigger,
  isStoryboardStageOpen = false,
  onOpenStoryboardStage,
  onDownloadBlenderBridgeAddonPy,
  onExecuteCommand,
  recoveryAlertMessage = null,
  onOpenRecoveryHistory,
  onDismissRecoveryAlert,
}) => {
  const [openMenu, setOpenMenu] = useState<TopMenuKey | null>(null);
  const [openSubmenu, setOpenSubmenu] = useState<
    'SWITCH_PROJECT' | 'EXPORT_ADOBE' | 'EXPORT_APPLE' | 'EXPORT_CRAFT' | null
  >(null);
  const [isEditingTitle, setIsEditingTitle] = useState<boolean>(false);
  const [draftTitle, setDraftTitle] = useState<string>(activeProjectTitle);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);

  const isNative = hostFlags.hostMode === 'native_webview';
  const commands = useMemo(
    () => resolveCraftCommands({ isNativeDesktopHost: isNative }),
    [isNative],
  );

  const cmdMap = useMemo(() => {
    const map = new Map<CraftCommandId, (typeof commands)[number]>();
    for (const c of commands) {
      map.set(c.id, c);
    }
    return map;
  }, [commands]);

  useEffect(() => {
    if (!isEditingTitle) {
      setDraftTitle(activeProjectTitle);
    }
  }, [activeProjectTitle, isEditingTitle]);

  useEffect(() => {
    if (isEditingTitle) {
      window.requestAnimationFrame(() => {
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      });
    }
  }, [isEditingTitle]);

  useEffect(() => {
    if (!openMenu) {
      setOpenSubmenu(null);
      return;
    }
    const onDocPointerDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setOpenSubmenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setOpenSubmenu(null);
      }
    };
    document.addEventListener('mousedown', onDocPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  if (hostFlags.hideMenuBar) {
    return null;
  }

  const runCommand = (id: CraftCommandId) => {
    setOpenMenu(null);
    setOpenSubmenu(null);
    onExecuteCommand(id);
  };

  const commitInlineTitleEdit = () => {
    const cleaned = draftTitle.trim();
    setIsEditingTitle(false);
    if (cleaned && cleaned !== activeProjectTitle) {
      onRenameProjectTitle(cleaned);
    } else {
      setDraftTitle(activeProjectTitle);
    }
  };

  const getMenuEntries = (category: CalmMenuCategory): MenuEntrySpec[] => {
    switch (category) {
      case 'File':
        return [
          { type: 'command', id: 'file.backstage', label: 'Backstage Home' },
          { type: 'submenu', label: 'Switch Project', submenuKey: 'SWITCH_PROJECT' },
          { type: 'divider' },
          { type: 'command', id: 'file.newProject', label: 'New Film Project…' },
          {
            type: 'action',
            label: 'Mount Studio Root Folder…',
            onAction: () => {
              setOpenMenu(null);
              onMountRootTrigger?.();
            },
          },
          { type: 'command', id: 'file.commitScript', label: 'Update Script (Commit Diff)…' },
          { type: 'command', id: 'file.importFountainScene', label: 'Override Scene Beats (.fountain)…' },
          { type: 'command', id: 'file.saveSlots', label: 'Save / Load Slots…' },
          { type: 'command', id: 'file.importPack', label: 'Import Project Pack…' },
          { type: 'command', id: 'file.exportBackup', label: 'Export Studio Backup…' },
          { type: 'divider' },
          {
            type: 'command',
            id: 'edit.undo',
            label: undoLabel ? `Undo: ${undoLabel}` : 'Undo',
            disabled: !canUndo,
          },
          {
            type: 'command',
            id: 'edit.redo',
            label: redoLabel ? `Redo: ${redoLabel}` : 'Redo',
            disabled: !canRedo,
          },
          {
            type: 'command',
            id: 'edit.history',
            label: `History (${historyJournal.entries.length})…`,
          },
          { type: 'command', id: 'edit.resetSceneOverrides', label: 'Reset Scene Breakdown' },
          { type: 'divider' },
          { type: 'command', id: 'app.actionsPalette', label: 'Actions Palette…' },
          { type: 'command', id: 'app.settings', label: 'Settings…' },
        ];
      case 'Reference Briefs':
        return [
          {
            type: 'action',
            label: 'Build 16:9 Flow Master PNG…',
            onAction: () => {
              setOpenMenu(null);
              onOpenMasterStitcher();
            },
          },
          {
            type: 'action',
            label: 'Stage Active Scene Plates (07_FLOW_STAGE)…',
            onAction: () => {
              setOpenMenu(null);
              onStageActiveScenePlatesTrigger?.();
            },
          },
          {
            type: 'command',
            id: 'ingredients.upload',
            label: 'Attach Image Plates (.png / .jpg / .webp)…',
          },
          { type: 'divider' },
          {
            type: 'command',
            id: 'ingredients.charPromptCode',
            label: 'Character Sheet Brief + Code…',
          },
          {
            type: 'command',
            id: 'ingredients.scenePromptCode',
            label: 'Location & 360° Sheet Brief + Code…',
          },
          { type: 'divider' },
          {
            type: 'command',
            id: 'stage.openWorkspace',
            label: '3D Storyboard & #FAF5E8 Blueprint Stage…',
          },
          {
            type: 'command',
            id: 'stage.openEnvironmentTriage',
            label: 'Ghibli Multiplane & Urban Environment Triage…',
          },
          {
            type: 'command',
            id: 'stage.openMasteringDrawer',
            label: 'Stage-to-4K Mastering & Frame-0 .zip…',
          },
        ];
      case 'Export Timeline':
        return [
          {
            type: 'submenu',
            label: 'ArtCraft / FilmCraft (.json / .otio) — Primary',
            submenuKey: 'EXPORT_CRAFT',
          },
          {
            type: 'submenu',
            label: 'Adobe Premiere / CC (.xml / .edl / .ale)',
            submenuKey: 'EXPORT_ADOBE',
          },
          {
            type: 'submenu',
            label: 'Apple Final Cut Pro (.fcpxml)',
            submenuKey: 'EXPORT_APPLE',
          },
          { type: 'divider' },
          {
            type: 'command',
            id: 'stage.exportSceneFrameBakeZip',
            label: `Export ${activeSceneCode} Frame-0 Bake Packet (.zip)`,
          },
          {
            type: 'command',
            id: 'stage.planDialogueStem',
            label: 'Dry Vocal Booth Dialogue Stems (00:00.300 Pre-Roll)…',
          },
          {
            type: 'action',
            label: 'Stage Circled Takes for AME (04_TRANSCODE_QUEUE)…',
            onAction: () => {
              setOpenMenu(null);
              onStageTakesTrigger?.();
            },
          },
          {
            type: 'action',
            label: 'Auto-Relink 05_EDITORIAL_MEZZANINE…',
            onAction: () => {
              setOpenMenu(null);
              onAutoRelinkTrigger?.();
            },
          },
          {
            type: 'action',
            label: 'Purge 04_TRANSCODE_QUEUE Completed…',
            onAction: () => {
              setOpenMenu(null);
              onPurgeQueueTrigger?.();
            },
          },
          { type: 'divider' },
          {
            type: 'command',
            id: 'editorial.openFacingPage',
            label: 'Script Supervisor Facing Page & Turnover…',
          },
          {
            type: 'command',
            id: 'editorial.exportInterchange',
            label: 'Export 08_TURNOVER Package (.zip)…',
          },
          { type: 'command', id: 'export.allBundle', label: 'Export All Editorial Formats (.zip)' },
          { type: 'divider' },
          {
            type: 'action',
            label:
              promptMode === 'blender_3d'
                ? 'Prompt View: 3D Blender Previz (Active)'
                : 'Optional: Switch Prompt View to 3D Blender Previz',
            checked: promptMode === 'blender_3d',
            onAction: () => {
              setOpenMenu(null);
              onChangePromptMode(promptMode === 'blender_3d' ? 'flow_2d' : 'blender_3d');
            },
          },
          ...(onDownloadBlenderBridgeAddonPy
            ? ([
                {
                  type: 'action',
                  label: 'Download Optional Blender 4.x Bridge Add-On (.py)',
                  onAction: () => {
                    setOpenMenu(null);
                    onDownloadBlenderBridgeAddonPy();
                  },
                },
              ] as MenuEntrySpec[])
            : []),
          { type: 'command', id: 'scene.downloadBlenderPy', label: 'Download Scene Blender .py Blockout' },
          { type: 'command', id: 'scene.exportMarkdown', label: 'Export Scene Brief (.md)' },
          { type: 'command', id: 'scene.exportJson', label: 'Export Scene Data (.json)' },
        ];
      case 'Flow Setup':
        return [
          {
            type: 'command',
            id: 'flow.openWorkspaceSetup',
            label: 'Google Flow Workspace Setup & Memory…',
          },
          {
            type: 'command',
            id: 'shot.toggleVoMode',
            label:
              voFlowMode === 'scratch_flow'
                ? 'V.O. Routing: Scratch V.O. in Flow'
                : 'V.O. Routing: NLE V.O. Track (Silent Lips)',
          },
          {
            type: 'action',
            label: 'Auto-Rename & Scene Collection Step',
            checked: includeFlowAgentCollectionDirective,
            onAction: () => {
              onToggleFlowCollectionDirective(!includeFlowAgentCollectionDirective);
              setOpenMenu(null);
            },
          },
          {
            type: 'command',
            id: 'view.toggleOmniVeo',
            label:
              flowMode === 'OMNI_FLASH_15S_720P'
                ? 'Default Engine: Omni Flash 1.2 (15s)'
                : 'Default Engine: Veo 3.1 Lite (8s)',
          },
          { type: 'divider' },
          {
            type: 'command',
            id: 'view.toggleRemainingShots',
            label: 'Show Unrendered Shots Only',
            checked: showRemainingOnly,
          },
          { type: 'command', id: 'app.stressTestAudit', label: 'Run 135-Scene Stress-Test Audit…' },
          { type: 'divider' },
          { type: 'command', id: 'app.downloadsUpdates', label: 'Desktop Downloads & Updates…' },
          { type: 'command', id: 'app.help', label: 'Studio Guide & Keyboard Shortcuts' },
        ];
    }
  };

  const renderDropdownPanel = (category: CalmMenuCategory) => {
    const entries = getMenuEntries(category);
    return (
      <div
        role="menu"
        aria-label={`${category} menu`}
        className="absolute left-0 top-full z-[9500] mt-1 w-max min-w-[270px] max-w-[min(360px,calc(100vw-1rem))] rounded-[4px] border border-[var(--st-border)] bg-[#1a1d24] p-1 shadow-2xl"
      >
        {entries.map((entry, idx) => {
          if (entry.type === 'divider') {
            return (
              <div
                key={`div-${idx}`}
                className="my-1 h-px bg-[var(--st-border)]"
                role="separator"
              />
            );
          }

          if (entry.type === 'submenu' && entry.submenuKey) {
            const subOpen = openSubmenu === entry.submenuKey;
            return (
              <div
                key={entry.submenuKey}
                className="relative"
                onMouseEnter={() => setOpenSubmenu(entry.submenuKey!)}
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={subOpen}
                  onClick={() =>
                    setOpenSubmenu((cur) => (cur === entry.submenuKey ? null : entry.submenuKey!))
                  }
                  className={`flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                    subOpen
                      ? 'bg-white/10 text-white'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span className="truncate">{entry.label}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                </button>

                {subOpen && (
                  <div
                    role="menu"
                    className="sm:absolute sm:left-full sm:top-0 sm:ml-1 mt-1 sm:mt-0 w-full sm:w-max sm:min-w-[250px] max-w-[min(320px,calc(100vw-2rem))] rounded-[4px] border border-[var(--st-border)] bg-[#1a1d24] p-1 shadow-2xl z-50"
                  >
                    {entry.submenuKey === 'SWITCH_PROJECT' && (
                      <>
                        {projects.map((p) => {
                          const isCurrent = p.projectId === activeProjectId;
                          return (
                            <button
                              key={p.projectId}
                              type="button"
                              role="menuitemradio"
                              aria-checked={isCurrent}
                              onClick={() => {
                                setOpenMenu(null);
                                setOpenSubmenu(null);
                                onSelectProject(p.projectId);
                              }}
                              className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10 hover:text-white"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className="w-3.5 shrink-0">
                                  {isCurrent && <Check className="h-3.5 w-3.5 text-[#2d81ff]" />}
                                </span>
                                <span className="truncate">{p.projectTitle}</span>
                              </span>
                              <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                                {p.scenes.length} sc
                              </span>
                            </button>
                          );
                        })}
                        <div className="my-1 h-px bg-[var(--st-border)]" role="separator" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('file.newProject')}
                          className="flex w-full items-center gap-2 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] font-medium text-[#60a5fa] hover:bg-white/10"
                        >
                          <span className="w-3.5 shrink-0" />
                          <span>New Film Project…</span>
                        </button>
                      </>
                    )}

                    {entry.submenuKey === 'EXPORT_ADOBE' && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.adobeXml')}
                          className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10"
                        >
                          <span>{activeSceneCode} Premiere 24fps (.xml)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.adobeMasterXml')}
                          className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10"
                        >
                          <span>Full Film Master Assembly (.xml)</span>
                        </button>
                        <div className="my-1 h-px bg-[var(--st-border)]" role="separator" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.edl')}
                          className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10"
                        >
                          <span>CMX 3600 EDL (.edl)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.ale')}
                          className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10"
                        >
                          <span>Avid ALE Bin Log (.ale)</span>
                        </button>
                      </>
                    )}

                    {entry.submenuKey === 'EXPORT_APPLE' && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.appleFcpxml')}
                          className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10"
                        >
                          <span>{activeSceneCode} Final Cut Pro (.fcpxml)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.appleMasterFcpxml')}
                          className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10"
                        >
                          <span>Full Film Master (.fcpxml)</span>
                        </button>
                      </>
                    )}

                    {entry.submenuKey === 'EXPORT_CRAFT' && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.craftOtio')}
                          className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10"
                        >
                          <span>{activeSceneCode} OpenTimelineIO (.otio)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.craftMasterOtio')}
                          className="flex w-full items-center justify-between gap-3 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10"
                        >
                          <span>Full Film Master (.otio)</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          }

          if (entry.type === 'action' && entry.onAction) {
            return (
              <button
                key={entry.label}
                type="button"
                role="menuitem"
                onClick={entry.onAction}
                className="flex w-full items-center justify-between gap-4 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10 hover:text-white transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  {entry.checked !== undefined && (
                    <span className="w-3.5 shrink-0">
                      {entry.checked && <Check className="h-3.5 w-3.5 text-[#2d81ff]" />}
                    </span>
                  )}
                  <span className="truncate">{entry.label}</span>
                </span>
              </button>
            );
          }

          if (!entry.id) return null;
          const cmd = cmdMap.get(entry.id);
          const displayLabel = entry.label ?? cmd?.title ?? entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="menuitem"
              disabled={entry.disabled}
              onClick={() => runCommand(entry.id!)}
              className="flex w-full items-center justify-between gap-4 rounded-[3px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <span className="flex items-center gap-2 min-w-0">
                {entry.checked !== undefined && (
                  <span className="w-3.5 shrink-0">
                    {entry.checked && <Check className="h-3.5 w-3.5 text-[#2d81ff]" />}
                  </span>
                )}
                <span className="truncate">{displayLabel}</span>
              </span>
              {cmd?.displayChord && (
                <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                  {cmd.displayChord}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <header
      ref={barRef}
      role="banner"
      data-testid="craft-top-bar"
      className="sticky top-0 z-40 h-[38px] min-h-[38px] max-h-[38px] w-full border-b border-[var(--st-border)] bg-[var(--st-panel)] text-[13px] select-none"
    >
      <div className="flex h-full w-full items-center justify-between gap-2 px-2 flex-nowrap">
        {/* Left: App Icon + 4 Compact Menus + Inline Editable Project Title */}
        <div className="flex items-center gap-1 min-w-0 flex-nowrap">
          {!hostFlags.hideTitleBar && (
            <button
              type="button"
              onClick={() => runCommand('file.backstage')}
              aria-label="Open Backstage Home"
              title="Backstage Home"
              className={`inline-flex h-7 w-7 items-center justify-center rounded-[3px] border transition-colors shrink-0 ${
                isBackstageOpen
                  ? 'border-white/30 bg-[#171a1f] text-white'
                  : 'border-[var(--st-border)] bg-[#0d0e11] text-slate-200 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}

          <nav
            role="menubar"
            aria-label="Application menu bar"
            className="flex items-center gap-0.5 flex-nowrap shrink-0"
          >
            {TOP_MENUS.map((category) => {
              if (category === 'File' && hostFlags.hideFileTab) {
                return null;
              }
              const isOpen = openMenu === category;
              return (
                <div key={category} className="relative">
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    onClick={() => setOpenMenu((cur) => (cur === category ? null : category))}
                    onMouseEnter={() => {
                      if (
                        openMenu !== null &&
                        openMenu !== 'RECOVERY_ALERT' &&
                        openMenu !== category
                      ) {
                        setOpenMenu(category);
                      }
                    }}
                    className={`h-7 rounded-[3px] px-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isOpen
                        ? 'bg-white/12 text-white'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    {category}
                  </button>

                  {isOpen && renderDropdownPanel(category)}
                </div>
              );
            })}
          </nav>

          <span aria-hidden="true" className="hidden md:inline text-slate-600 px-0.5">
            /
          </span>

          {/* Inline Editable Project Title */}
          <div className="hidden md:flex items-center min-w-0 max-w-[260px]">
            {isEditingTitle ? (
              <input
                ref={titleInputRef}
                type="text"
                data-testid="inline-project-title-input"
                aria-label="Edit project title"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                onBlur={commitInlineTitleEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitInlineTitleEdit();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setDraftTitle(activeProjectTitle);
                    setIsEditingTitle(false);
                  }
                }}
                className="h-7 w-48 rounded-[3px] border border-[#2d81ff] bg-[#0d0e11] px-2 text-[13px] font-medium text-white focus:outline-none"
              />
            ) : (
              <button
                type="button"
                data-testid="inline-project-title"
                onClick={() => setIsEditingTitle(true)}
                title="Click to rename project title"
                className="h-7 max-w-full truncate rounded-[3px] px-2 text-[13px] font-medium text-slate-100 hover:bg-white/8 transition-colors"
              >
                {activeProjectTitle}
              </button>
            )}
          </div>
        </div>

        {/* Center: Whisper-Clean 2-Pill Workspace Switch (2D Flow | 3D Stage) */}
        <div
          role="group"
          aria-label="Workspace mode"
          data-testid="studio-prompt-mode-switch"
          className="inline-flex h-7 items-center rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] p-0.5 shrink-0"
        >
          <button
            type="button"
            data-testid="mode-pill-flow-2d"
            aria-pressed={!isStoryboardStageOpen && promptMode === 'flow_2d'}
            onClick={() => onChangePromptMode('flow_2d')}
            className={`h-6 rounded-[2px] px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              !isStoryboardStageOpen && promptMode === 'flow_2d'
                ? 'bg-[#171a1f] text-white border border-white/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            2D Flow
          </button>
          <button
            type="button"
            data-testid="mode-pill-3d-stage"
            aria-pressed={isStoryboardStageOpen}
            onClick={() => {
              if (onOpenStoryboardStage) {
                onOpenStoryboardStage();
              } else {
                runCommand('stage.openWorkspace');
              }
            }}
            className={`h-6 rounded-[2px] px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isStoryboardStageOpen
                ? 'bg-[#171a1f] text-white border border-white/20'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            3D Stage
          </button>
        </div>

        {/* Right: Compact Search Filter + Conditional Recovery Alert + Left/Right Panel Toggles */}
        <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">
          <div className="hidden lg:block w-36 xl:w-44">
            <label htmlFor="topbar-shot-filter" className="sr-only">
              Filter shots in active scene
            </label>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                id="topbar-shot-filter"
                type="search"
                value={shotSearchQuery}
                onChange={(e) => onChangeShotSearchQuery(e.target.value)}
                placeholder="Filter shots…"
                className="h-7 w-full pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500 bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
              />
            </div>
          </div>

          {recoveryAlertMessage && (
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="craft-crash-recovery-alert"
                aria-label="Session recovery alert"
                aria-expanded={openMenu === 'RECOVERY_ALERT'}
                title={recoveryAlertMessage}
                onClick={() =>
                  setOpenMenu((cur) => (cur === 'RECOVERY_ALERT' ? null : 'RECOVERY_ALERT'))
                }
                className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-amber-400/40 bg-amber-500/15 px-2 text-xs font-medium text-amber-200 hover:bg-amber-500/25 whitespace-nowrap shrink-0"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline">Recovered</span>
              </button>

              {openMenu === 'RECOVERY_ALERT' && (
                <div
                  role="alertdialog"
                  aria-label="Session recovery alert"
                  data-testid="craft-crash-recovery-popover"
                  className="absolute right-0 top-full z-50 mt-1 w-[320px] max-w-[calc(100vw-1rem)] rounded-[4px] border border-[var(--st-border)] bg-[#1a1d24] p-3 shadow-2xl space-y-2.5"
                >
                  <p className="text-xs leading-relaxed text-slate-200 break-words">
                    {recoveryAlertMessage}
                  </p>
                  <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-[var(--st-border)]">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenRecoveryHistory?.();
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#14161b] px-2.5 text-xs font-medium text-slate-200 hover:text-white"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>History</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onDismissRecoveryAlert?.();
                      }}
                      className="inline-flex h-7 items-center rounded-[3px] border border-white/20 bg-[#171a1f] px-2.5 text-xs font-medium text-white hover:border-white/35"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            data-testid="toggle-left-sidebar-btn"
            aria-label="Toggle Left Sidebar"
            aria-pressed={!isSidebarCollapsed}
            title="Toggle Left Sidebar (Ctrl+B)"
            onClick={onToggleLeftSidebar}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-[3px] border transition-colors shrink-0 ${
              !isSidebarCollapsed
                ? 'border-white/20 bg-[#222631] text-white'
                : 'border-[var(--st-border)] bg-[#0d0e11] text-slate-400 hover:text-white'
            }`}
          >
            <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="toggle-right-inspector-btn"
            aria-label="Toggle Right Inspector"
            aria-pressed={isRightInspectorOpen}
            title="Toggle Right Shot Inspector"
            onClick={onToggleRightInspector}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-[3px] border transition-colors shrink-0 ${
              isRightInspectorOpen
                ? 'border-white/20 bg-[#222631] text-white'
                : 'border-[var(--st-border)] bg-[#0d0e11] text-slate-400 hover:text-white'
            }`}
          >
            <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
};
