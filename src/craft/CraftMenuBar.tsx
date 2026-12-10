// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Command,
  FolderArchive,
  HelpCircle,
  History,
  MoreHorizontal,
  Redo2,
  Search,
  Settings,
  Undo2,
} from 'lucide-react';
import type { CraftHistoryJournalState } from './craftHistoryStore';
import {
  type CraftCommandCategory,
  type CraftCommandId,
  formatCraftChordForDisplay,
  resolveCraftCommands,
} from './craftKeymap';
import type { CraftHostUrlFlags } from './craftWebBridge';
import type { FlowGenerationMode } from '../lib/googleFlowCompiler';
import type { ProjectPack } from '../types/projectPack';

export interface CraftMenuBarProps {
  hostFlags: CraftHostUrlFlags;
  projects: ProjectPack[];
  activeProjectId: string;
  activeProjectTitle: string;
  activeProjectScenesCount: number;
  activeSceneCode: string;
  flowMode: FlowGenerationMode;
  autoSaveStatusLabel: string;
  isBackstageOpen: boolean;
  isSidebarCollapsed: boolean;
  compactRenderedShots: boolean;
  showRemainingOnly: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  historyJournal: CraftHistoryJournalState;
  onSelectProject: (projectId: string) => void;
  onChangeFlowMode: (mode: FlowGenerationMode) => void;
  onJumpToHistoryIndex: (index: number) => void;
  onOpenHistoryInSidebar: () => void;
  onExecuteCommand: (commandId: CraftCommandId) => void;
  recoveryAlertMessage?: string | null;
  onOpenRecoveryHistory?: () => void;
  onDismissRecoveryAlert?: () => void;
}

type TopMenuKey =
  | CraftCommandCategory
  | 'PROJECT_SWITCHER'
  | 'HISTORY_POPOVER'
  | 'RECOVERY_ALERT'
  | 'OVERFLOW';

interface MenuEntrySpec {
  type: 'command' | 'divider' | 'submenu';
  id?: CraftCommandId;
  label?: string;
  checked?: boolean;
  disabled?: boolean;
  submenuKey?: 'SWITCH_PROJECT' | 'EXPORT_ADOBE' | 'EXPORT_APPLE' | 'EXPORT_CRAFT';
}

const MENU_CATEGORIES: readonly CraftCommandCategory[] = [
  'File',
  'Edit',
  'Scene',
  'Ingredients',
  'Export',
  'View',
  'Help',
];

export const CraftMenuBar: React.FC<CraftMenuBarProps> = ({
  hostFlags,
  projects,
  activeProjectId,
  activeProjectTitle,
  activeProjectScenesCount,
  activeSceneCode,
  flowMode,
  autoSaveStatusLabel,
  isBackstageOpen,
  isSidebarCollapsed,
  compactRenderedShots,
  showRemainingOnly,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  historyJournal,
  onSelectProject,
  onChangeFlowMode,
  onJumpToHistoryIndex,
  onOpenHistoryInSidebar,
  onExecuteCommand,
  recoveryAlertMessage = null,
  onOpenRecoveryHistory,
  onDismissRecoveryAlert,
}) => {
  const [openMenu, setOpenMenu] = useState<TopMenuKey | null>(null);
  const [openSubmenu, setOpenSubmenu] = useState<
    'SWITCH_PROJECT' | 'EXPORT_ADOBE' | 'EXPORT_APPLE' | 'EXPORT_CRAFT' | null
  >(null);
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

  const paletteChord =
    cmdMap.get('app.actionsPalette')?.displayChord || formatCraftChordForDisplay('Mod+K');
  const undoChord = cmdMap.get('edit.undo')?.displayChord || formatCraftChordForDisplay('Mod+Z');
  const redoChord =
    cmdMap.get('edit.redo')?.displayChord || formatCraftChordForDisplay('Mod+Shift+Z');
  const saveChord = cmdMap.get('file.saveSlots')?.displayChord || formatCraftChordForDisplay('Mod+S');
  const settingsChord =
    cmdMap.get('app.settings')?.displayChord || formatCraftChordForDisplay('Mod+,');
  const helpChord = cmdMap.get('app.help')?.displayChord || 'F1';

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

  const getMenuEntries = (category: CraftCommandCategory): MenuEntrySpec[] => {
    switch (category) {
      case 'File':
        return [
          { type: 'command', id: 'file.backstage', label: 'Backstage Home' },
          { type: 'submenu', label: 'Switch Project', submenuKey: 'SWITCH_PROJECT' },
          { type: 'divider' },
          { type: 'command', id: 'file.newProject', label: '+ New Film Project…' },
          { type: 'command', id: 'file.commitScript', label: 'Update Script (Commit Diff)…' },
          { type: 'command', id: 'file.saveSlots', label: 'Save / Load Slots…' },
          { type: 'command', id: 'file.importPack', label: 'Import Project Pack…' },
          { type: 'command', id: 'file.exportBackup', label: 'Export Studio Backup…' },
        ];
      case 'Edit':
        return [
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
          { type: 'divider' },
          { type: 'command', id: 'app.actionsPalette', label: 'Actions Palette…' },
          { type: 'command', id: 'app.settings', label: 'Settings…' },
        ];
      case 'Scene':
        return [
          {
            type: 'command',
            id: 'scene.copyCombinedPrompt',
            label: 'Copy Scene Flow Packet (Master + Deltas)',
          },
          { type: 'command', id: 'scene.copyAllBlender', label: 'Copy All Scene Blender + Higgsfield' },
          { type: 'command', id: 'scene.downloadBlenderPy', label: 'Download Scene .py Blockout' },
          { type: 'command', id: 'scene.addShot', label: '+ Add Shot / Prompt' },
          { type: 'command', id: 'file.importFountainScene', label: 'Override Scene Beats (.fountain)…' },
          { type: 'divider' },
          { type: 'command', id: 'scene.prev', label: 'Previous Scene' },
          { type: 'command', id: 'scene.next', label: 'Next Scene' },
          { type: 'command', id: 'edit.resetSceneOverrides', label: 'Reset Scene Breakdown' },
        ];
      case 'Ingredients':
        return [
          {
            type: 'command',
            id: 'flow.openWorkspaceSetup',
            label: 'Google Flow Workspace Setup…',
          },
          { type: 'divider' },
          {
            type: 'command',
            id: 'ingredients.upload',
            label: '+ Upload Image Plates (.png / .jpg / .webp)…',
          },
          { type: 'command', id: 'ingredients.charPromptCode', label: 'Character Sheet Prompt + Code…' },
          { type: 'command', id: 'ingredients.scenePromptCode', label: 'Scene & 360° Sheet Prompt + Code…' },
        ];
      case 'Export':
        return [
          {
            type: 'command',
            id: 'flow.openWorkspaceSetup',
            label: 'Google Flow Setup & Tools…',
          },
          { type: 'divider' },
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
          {
            type: 'submenu',
            label: 'ArtCraft / FilmCraft (.otio)',
            submenuKey: 'EXPORT_CRAFT',
          },
          { type: 'divider' },
          { type: 'command', id: 'export.allBundle', label: 'Export All Editorial Formats (.zip)' },
          { type: 'command', id: 'scene.exportMarkdown', label: 'Export Scene Prompt (.md)' },
          { type: 'command', id: 'scene.exportJson', label: 'Export Scene Data (.json)' },
        ];
      case 'View':
        return [
          {
            type: 'command',
            id: 'view.toggleSidebar',
            label: 'Toggle Left Sidebar',
            checked: !isSidebarCollapsed,
          },
          {
            type: 'command',
            id: 'view.collapseRailToIcons',
            label: 'Collapse Rail to Icons',
            checked: isSidebarCollapsed,
          },
          { type: 'divider' },
          {
            type: 'command',
            id: 'view.toggleCompactRendered',
            label: 'Compact / Comfortable Shot Cards',
            checked: compactRenderedShots,
          },
          {
            type: 'command',
            id: 'view.toggleRemainingShots',
            label: 'Show Unrendered Shots Only',
            checked: showRemainingOnly,
          },
          { type: 'command', id: 'view.toggleOmniVeo', label: 'Switch Flow Engine (Omni 1.2 / Veo 3.1)' },
          { type: 'divider' },
          { type: 'command', id: 'app.stressTestAudit', label: 'Run 135-Scene Stress-Test Audit…' },
        ];
      case 'Help':
        return [
          { type: 'command', id: 'app.help', label: 'Studio Guide & Workflow' },
          { type: 'command', id: 'app.helpShortcuts', label: 'Keyboard Shortcuts' },
          { type: 'command', id: 'app.helpStorage', label: 'Storage & Recovery' },
          { type: 'divider' },
          { type: 'command', id: 'app.downloadsUpdates', label: 'Desktop Downloads & Updates…' },
          { type: 'command', id: 'app.helpAbout', label: 'About & Craft-Libs Attribution' },
        ];
    }
  };

  const renderDropdownPanel = (category: CraftCommandCategory) => {
    const entries = getMenuEntries(category);
    return (
      <div
        role="menu"
        aria-label={`${category} menu`}
        className={`absolute top-full z-[9500] mt-1 w-max min-w-[270px] max-w-[min(360px,calc(100vw-1rem))] rounded-[6px] border border-[#2c303a] bg-[#16171d] p-1 shadow-2xl ${
          category === 'View' || category === 'Help' ? 'right-0 md:left-0 md:right-auto' : 'left-0'
        }`}
      >
        {entries.map((entry, idx) => {
          if (entry.type === 'divider') {
            return <div key={`div-${idx}`} className="my-1 h-px bg-[#252830]" role="separator" />;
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
                  className={`flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                    subOpen
                      ? 'bg-[#2d81ff]/20 text-white'
                      : 'text-slate-200 hover:bg-[#22242c] hover:text-white'
                  }`}
                >
                  <span className="truncate">{entry.label}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                </button>

                {subOpen && (
                  <div
                    role="menu"
                    className="sm:absolute sm:left-full sm:top-0 sm:ml-1 mt-1 sm:mt-0 w-full sm:w-max sm:min-w-[245px] max-w-[min(320px,calc(100vw-2rem))] rounded-[6px] border border-[#2c303a] bg-[#16171d] p-1 shadow-2xl z-50"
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
                              className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c] hover:text-white"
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
                        <div className="my-1 h-px bg-[#252830]" role="separator" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('file.newProject')}
                          className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] font-medium text-[#60a5fa] hover:bg-[#22242c]"
                        >
                          <span className="w-3.5 shrink-0" />
                          <span>+ New Film Project…</span>
                        </button>
                      </>
                    )}

                    {entry.submenuKey === 'EXPORT_ADOBE' && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.adobeXml')}
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                        >
                          <span>{activeSceneCode} Premiere 24fps (.xml)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.adobeMasterXml')}
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                        >
                          <span>Full Film Master Assembly (.xml)</span>
                        </button>
                        <div className="my-1 h-px bg-[#252830]" role="separator" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.edl')}
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                        >
                          <span>CMX 3600 EDL (.edl)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.ale')}
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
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
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                        >
                          <span>{activeSceneCode} Final Cut Pro (.fcpxml)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.appleMasterFcpxml')}
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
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
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                        >
                          <span>{activeSceneCode} OpenTimelineIO (.otio)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => runCommand('export.craftMasterOtio')}
                          className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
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
              className="flex w-full items-center justify-between gap-4 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors"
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

  const recentHistoryEntries = useMemo(() => {
    return historyJournal.entries
      .map((entry, idx) => ({ entry, idx }))
      .reverse()
      .slice(0, 8);
  }, [historyJournal.entries]);

  return (
    <header
      ref={barRef}
      role="banner"
      data-testid="craft-top-bar"
      className="sticky top-0 z-40 h-[38px] min-h-[38px] max-h-[38px] w-full border-b border-[var(--st-border)] bg-[var(--st-panel)] text-[13px] select-none"
    >
      <div className="flex h-full w-full items-center justify-between gap-2 px-2 flex-nowrap">
        {/* Left Cluster: Compact Logo IconButton + Platform-Neutral craft-menu Bar */}
        <div className="flex items-center gap-1 min-w-0 shrink-0 flex-nowrap">
          {!hostFlags.hideTitleBar && (
            <button
              type="button"
              onClick={() => runCommand('file.backstage')}
              aria-label="Google Flow Feature-Film Studio — Open Backstage Home"
              title="Google Flow Feature-Film Studio v2.2.0 — Open Backstage Home"
              className={`inline-flex h-7 w-7 items-center justify-center rounded-[3px] border transition-colors shrink-0 ${
                isBackstageOpen
                  ? 'border-[#2d81ff] bg-[#2d81ff] text-white'
                  : 'border-[#2a2d36] bg-[#1e1f22] text-[#60a5fa] hover:bg-[#282a31] hover:text-white'
              }`}
            >
              <Clapperboard className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <nav
            role="menubar"
            aria-label="Craft application menu bar"
            className="flex items-center gap-0.5 flex-nowrap"
          >
            {MENU_CATEGORIES.map((category) => {
              if (category === 'File' && hostFlags.hideFileTab) {
                return null;
              }
              const isOpen = openMenu === category;
              const hideOnNarrow =
                category === 'Scene' ||
                category === 'Ingredients' ||
                category === 'Export' ||
                category === 'View' ||
                category === 'Help';

              return (
                <div
                  key={category}
                  className={`relative ${hideOnNarrow ? 'hidden lg:block' : 'block'}`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenMenu((cur) => (cur === category ? null : category))
                    }
                    onMouseEnter={() => {
                      if (
                        openMenu !== null &&
                        openMenu !== 'PROJECT_SWITCHER' &&
                        openMenu !== 'HISTORY_POPOVER' &&
                        openMenu !== 'RECOVERY_ALERT' &&
                        openMenu !== 'OVERFLOW' &&
                        openMenu !== category
                      ) {
                        setOpenMenu(category);
                      }
                    }}
                    className={`h-7 rounded-[3px] px-2 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isOpen
                        ? 'bg-[#252830] text-white'
                        : 'text-slate-300 hover:bg-[#1e1f22] hover:text-white'
                    }`}
                  >
                    {category}
                  </button>

                  {isOpen && renderDropdownPanel(category)}
                </div>
              );
            })}
          </nav>
        </div>

        {/* Center Cluster: Compact Project Switcher Dropdown Pill + Subtle Auto-Save Dot */}
        <div className="flex flex-1 items-center justify-center gap-1.5 min-w-0">
          <div className="relative flex min-w-0 max-w-[260px]">
            <button
              type="button"
              data-testid="project-switcher-pill"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'PROJECT_SWITCHER'}
              onClick={() =>
                setOpenMenu((cur) => (cur === 'PROJECT_SWITCHER' ? null : 'PROJECT_SWITCHER'))
              }
              title={`Active project: ${activeProjectTitle} (${activeProjectScenesCount} scenes)`}
              className="inline-flex h-7 w-full max-w-full min-w-0 items-center gap-1.5 rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2 sm:px-2.5 text-[12px] sm:text-[13px] font-medium text-slate-100 hover:border-[#3c414e] hover:bg-[#25272d] transition-colors whitespace-nowrap"
            >
              <span className="truncate">{activeProjectTitle}</span>
              <span className="hidden sm:inline text-slate-500">·</span>
              <span className="hidden sm:inline font-mono text-[11px] text-slate-300 tabular-nums shrink-0">
                {activeProjectScenesCount} sc
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            </button>

            {openMenu === 'PROJECT_SWITCHER' && (
              <div
                role="menu"
                aria-label="Switch active film project"
                className="absolute left-1/2 -translate-x-1/2 top-full z-50 mt-1 w-max min-w-[290px] max-w-[min(360px,calc(100vw-1rem))] rounded-[6px] border border-[#2c303a] bg-[#16171d] p-1 shadow-2xl"
              >
                <div className="px-2.5 py-1 text-[11px] font-medium text-slate-400">
                  Projects ({projects.length})
                </div>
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
                        onSelectProject(p.projectId);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c] hover:text-white"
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
                <div className="my-1 h-px bg-[#252830]" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runCommand('file.newProject')}
                  className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] font-medium text-[#60a5fa] hover:bg-[#22242c]"
                >
                  <span>+ New Film Project…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runCommand('file.commitScript')}
                  className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                >
                  <span>Update Script (Commit Diff)…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runCommand('file.backstage')}
                  className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-300 hover:bg-[#22242c]"
                >
                  <span>Open Backstage Home…</span>
                </button>
              </div>
            )}
          </div>

          <span
            data-testid="autosave-status-dot"
            title={`${autoSaveStatusLabel} · ${activeSceneCode}`}
            aria-label={autoSaveStatusLabel}
            className="hidden sm:inline-block h-2 w-2 rounded-full bg-emerald-400 shrink-0"
          />
        </div>

        {/* Right Cluster: Flow Mode Segmented Switch + Actions Pill + IconButtons + Overflow */}
        <div className="flex items-center gap-1 shrink-0 flex-nowrap">
          {/* Compact Flow Engine Selector Pill */}
          <div
            role="group"
            aria-label="Google Flow video model mode"
            className="hidden xl:inline-flex h-7 items-center rounded-[3px] border border-[#2a2d36] bg-[#121316] p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => onChangeFlowMode('OMNI_FLASH_15S_720P')}
              title="Omni Flash 1.2 · Video -> Ingredients · 16:9 · 15s · 720p Dailies"
              className={`h-6 rounded-[2px] px-2 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                flowMode === 'OMNI_FLASH_15S_720P'
                  ? 'bg-[#2d81ff] text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Omni 1.2 · 15s
            </button>
            <button
              type="button"
              onClick={() => onChangeFlowMode('VEO_31_8S_EXTEND')}
              title="Veo 3.1 · 8s Base + 7s Extend"
              className={`h-6 rounded-[2px] px-2 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                flowMode === 'VEO_31_8S_EXTEND'
                  ? 'bg-[#2d81ff] text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Veo 3.1 · 8s
            </button>
          </div>

          {/* Actions Search Pill */}
          <button
            type="button"
            onClick={() => runCommand('app.actionsPalette')}
            aria-label="Open Actions Palette"
            title={`Actions Palette (${paletteChord})`}
            className="hidden xl:inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[#2a2d36] bg-[#1e1f22] px-2 text-[12px] font-medium text-slate-200 hover:border-[#2d81ff]/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Actions</span>
            <kbd className="font-mono text-[11px] text-slate-400 tabular-nums">{paletteChord}</kbd>
          </button>

          {/* Session Recovery Alert Notification (visible ONLY when a recovery alert exists) */}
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
                className={`inline-flex h-7 items-center gap-1 rounded-[3px] border px-2 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  openMenu === 'RECOVERY_ALERT'
                    ? 'border-amber-400/70 bg-amber-500/25 text-amber-100'
                    : 'border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25 hover:text-white'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span className="hidden md:inline">Recovered</span>
              </button>

              {openMenu === 'RECOVERY_ALERT' && (
                <div
                  role="alertdialog"
                  aria-label="Session recovery alert"
                  data-testid="craft-crash-recovery-popover"
                  className="absolute right-0 top-full z-50 mt-1 w-[320px] max-w-[calc(100vw-1rem)] rounded-[6px] border border-[#2c303a] bg-[#16171d] p-3 shadow-2xl space-y-2.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="h-4 w-4 text-amber-300 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-semibold text-white">Session Recovered</p>
                      <p className="text-xs leading-relaxed text-slate-300 break-words">
                        {recoveryAlertMessage}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-[#252830]">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenRecoveryHistory?.();
                      }}
                      className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[#2c303a] bg-[#1e1f22] px-2.5 text-xs font-medium text-[#60a5fa] hover:bg-[#252830] hover:text-white"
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
                      className="inline-flex h-7 items-center rounded-[3px] border border-[#2c303a] bg-[#2d81ff] px-2.5 text-xs font-medium text-white hover:bg-[#3b8bff]"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Icon-only 28x28px Studio Controls */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={!canUndo}
              onClick={() => runCommand('edit.undo')}
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={
                canUndo && undoLabel
                  ? `Undo: ${undoLabel} (${undoChord})`
                  : `Nothing to undo (${undoChord})`
              }
              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-slate-200 hover:bg-[#1e1f22] hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors shrink-0"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={!canRedo}
              onClick={() => runCommand('edit.redo')}
              aria-label={redoLabel ? `Redo ${redoLabel}` : 'Redo'}
              title={
                canRedo && redoLabel
                  ? `Redo: ${redoLabel} (${redoChord})`
                  : `Nothing to redo (${redoChord})`
              }
              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-slate-200 hover:bg-[#1e1f22] hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors shrink-0"
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
            </button>

            {/* History Popover Trigger (Icon + numeric count only, zero text label button) */}
            <div className="relative">
              <button
                type="button"
                data-testid="history-popover-trigger"
                aria-label={`Undo and Auto-Save History (${historyJournal.entries.length} states)`}
                aria-expanded={openMenu === 'HISTORY_POPOVER'}
                title={`Auto-Save & Undo History (${historyJournal.entries.length} steps) — Alt+H`}
                onClick={() =>
                  setOpenMenu((cur) => (cur === 'HISTORY_POPOVER' ? null : 'HISTORY_POPOVER'))
                }
                className={`inline-flex h-7 items-center justify-center gap-1 rounded-[3px] px-1.5 transition-colors shrink-0 ${
                  openMenu === 'HISTORY_POPOVER'
                    ? 'bg-[#252830] text-white'
                    : 'text-slate-300 hover:bg-[#1e1f22] hover:text-white'
                }`}
              >
                <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="font-mono text-[11px] font-semibold text-[#60a5fa] tabular-nums">
                  {historyJournal.entries.length}
                </span>
              </button>

              {openMenu === 'HISTORY_POPOVER' && (
                <div
                  role="dialog"
                  aria-label="Recent Auto-Save History"
                  className="absolute right-0 top-full z-50 mt-1 w-[290px] max-w-[calc(100vw-1rem)] rounded-[6px] border border-[#2c303a] bg-[#16171d] p-2 shadow-2xl"
                >
                  <div className="flex items-center justify-between pb-1.5 border-b border-[#252830]">
                    <span className="text-xs font-semibold text-white">
                      History ({historyJournal.cursorIndex + 1}/{historyJournal.entries.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenHistoryInSidebar();
                      }}
                      className="text-[11px] font-medium text-[#60a5fa] hover:underline"
                    >
                      Dock in sidebar
                    </button>
                  </div>
                  <div className="mt-1.5 max-h-56 overflow-y-auto space-y-0.5">
                    {recentHistoryEntries.map(({ entry, idx }) => {
                      const isCurrent = idx === historyJournal.cursorIndex;
                      const isFuture = idx > historyJournal.cursorIndex;
                      return (
                        <button
                          key={entry.entryId}
                          type="button"
                          onClick={() => {
                            onJumpToHistoryIndex(idx);
                            setOpenMenu(null);
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 text-left text-xs transition-colors ${
                            isCurrent
                              ? 'bg-[#2d81ff]/20 text-white font-medium'
                              : isFuture
                                ? 'text-slate-500 hover:bg-[#22242c] hover:text-slate-200'
                                : 'text-slate-200 hover:bg-[#22242c]'
                          }`}
                        >
                          <span className="truncate">{entry.actionLabel}</span>
                          <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                            {entry.sceneCode}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 pt-1.5 border-t border-[#252830] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => runCommand('edit.history')}
                      className="w-full rounded-[3px] border border-[#2c303a] bg-[#1e1f22] px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#282a31]"
                    >
                      Open Full History Timeline…
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => runCommand('file.saveSlots')}
              aria-label="Save / Load Slots"
              title={`Save / Load Slots (${saveChord})`}
              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-slate-300 hover:bg-[#1e1f22] hover:text-white transition-colors shrink-0"
            >
              <FolderArchive className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => runCommand('app.settings')}
              aria-label="Studio Settings"
              title={`Studio Settings (${settingsChord})`}
              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-slate-300 hover:bg-[#1e1f22] hover:text-white transition-colors shrink-0"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => runCommand('app.help')}
              aria-label="Help Center"
              title={`Studio Guide & Help (${helpChord})`}
              className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-slate-300 hover:bg-[#1e1f22] hover:text-white transition-colors shrink-0"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
            </button>

            {/* Narrow-Viewport Overflow Menu */}
            <div className="relative xl:hidden">
              <button
                type="button"
                aria-label="More studio actions and menus"
                aria-expanded={openMenu === 'OVERFLOW'}
                onClick={() => setOpenMenu((cur) => (cur === 'OVERFLOW' ? null : 'OVERFLOW'))}
                className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-slate-300 hover:bg-[#1e1f22] hover:text-white transition-colors shrink-0"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </button>

              {openMenu === 'OVERFLOW' && (
                <div
                  role="menu"
                  aria-label="More actions"
                  className="absolute right-0 top-full z-50 mt-1 w-64 max-w-[calc(100vw-1rem)] rounded-[6px] border border-[#2c303a] bg-[#16171d] p-1.5 shadow-2xl space-y-1"
                >
                  <div className="px-2 py-1 text-[11px] font-medium text-slate-400">
                    Flow Engine Mode
                  </div>
                  <div className="grid grid-cols-2 gap-1 px-1 pb-1">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeFlowMode('OMNI_FLASH_15S_720P');
                        setOpenMenu(null);
                      }}
                      className={`h-7 rounded-[3px] text-xs font-medium ${
                        flowMode === 'OMNI_FLASH_15S_720P'
                          ? 'bg-[#2d81ff] text-white'
                          : 'bg-[#1e1f22] text-slate-300'
                      }`}
                    >
                      Omni 1.2 · 15s
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChangeFlowMode('VEO_31_8S_EXTEND');
                        setOpenMenu(null);
                      }}
                      className={`h-7 rounded-[3px] text-xs font-medium ${
                        flowMode === 'VEO_31_8S_EXTEND'
                          ? 'bg-[#2d81ff] text-white'
                          : 'bg-[#1e1f22] text-slate-300'
                      }`}
                    >
                      Veo 3.1 · 8s
                    </button>
                  </div>
                  <div className="h-px bg-[#252830]" role="separator" />
                  <div className="sm:hidden grid grid-cols-2 gap-1 px-1 py-0.5">
                    <button
                      type="button"
                      disabled={!canUndo}
                      onClick={() => runCommand('edit.undo')}
                      className="flex h-7 items-center justify-center gap-1 rounded-[3px] bg-[#1e1f22] px-2 text-xs text-slate-200 hover:bg-[#252830] disabled:opacity-40 disabled:pointer-events-none"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      disabled={!canRedo}
                      onClick={() => runCommand('edit.redo')}
                      className="flex h-7 items-center justify-center gap-1 rounded-[3px] bg-[#1e1f22] px-2 text-xs text-slate-200 hover:bg-[#252830] disabled:opacity-40 disabled:pointer-events-none"
                    >
                      <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Redo</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runCommand('app.actionsPalette')}
                    className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                  >
                    <span className="flex items-center gap-2">
                      <Command className="h-3.5 w-3.5 text-[#60a5fa]" />
                      <span>Actions Palette…</span>
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{paletteChord}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runCommand('scene.copyCombinedPrompt')}
                    className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                  >
                    <span>Copy Scene Prompt</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runCommand('ingredients.charPromptCode')}
                    className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                  >
                    <span>Character Sheet + Code…</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runCommand('ingredients.scenePromptCode')}
                    className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                  >
                    <span>Scene &amp; 360° Sheet + Code…</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runCommand('export.adobeXml')}
                    className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                  >
                    <span>Export Premiere 24fps XML</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runCommand('file.saveSlots')}
                    className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                  >
                    <span>Save / Load Slots…</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runCommand('app.settings')}
                    className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                  >
                    <span>Settings…</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runCommand('app.help')}
                    className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[13px] text-slate-200 hover:bg-[#22242c]"
                  >
                    <span>Studio Guide &amp; Help</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
