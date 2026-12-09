// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Command, HelpCircle, History, Redo2, Settings, Undo2 } from 'lucide-react';
import {
  type CraftCommandCategory,
  type CraftCommandId,
  type ResolvedCraftCommand,
  resolveCraftCommands,
} from './craftKeymap';
import type { CraftHostUrlFlags } from './craftWebBridge';

export interface CraftMenuBarProps {
  hostFlags: CraftHostUrlFlags;
  activeProjectTitle: string;
  activeSceneCode: string;
  autoSaveStatusLabel: string;
  isBackstageOpen: boolean;
  isHistoryOpen?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  undoLabel?: string | null;
  redoLabel?: string | null;
  historyStepsCount?: number;
  onExecuteCommand: (commandId: CraftCommandId) => void;
}

const DROPDOWN_CATEGORIES: readonly Exclude<CraftCommandCategory, 'File'>[] = [
  'Edit',
  'Scene',
  'Ingredients',
  'Export',
  'View',
  'Help',
];

export const CraftMenuBar: React.FC<CraftMenuBarProps> = ({
  hostFlags,
  activeProjectTitle,
  activeSceneCode,
  autoSaveStatusLabel,
  isBackstageOpen,
  isHistoryOpen = false,
  canUndo = false,
  canRedo = false,
  undoLabel = null,
  redoLabel = null,
  historyStepsCount = 1,
  onExecuteCommand,
}) => {
  const [openMenu, setOpenMenu] = useState<Exclude<CraftCommandCategory, 'File'> | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  const isNative = hostFlags.hostMode === 'native_webview';
  const commands = useMemo(
    () => resolveCraftCommands({ isNativeDesktopHost: isNative }),
    [isNative],
  );

  const commandsByCategory = useMemo(() => {
    const grouped: Record<CraftCommandCategory, ResolvedCraftCommand[]> = {
      File: [],
      Edit: [],
      Scene: [],
      Ingredients: [],
      Export: [],
      View: [],
      Help: [],
    };
    for (const cmd of commands) {
      grouped[cmd.category].push(cmd);
    }
    return grouped;
  }, [commands]);

  const paletteCmd = useMemo(
    () => commands.find((c) => c.id === 'app.actionsPalette'),
    [commands],
  );
  const undoCmd = useMemo(() => commands.find((c) => c.id === 'edit.undo'), [commands]);
  const redoCmd = useMemo(() => commands.find((c) => c.id === 'edit.redo'), [commands]);

  useEffect(() => {
    if (!openMenu) return;
    const onDocPointerDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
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

  return (
    <div
      ref={barRef}
      className="sticky top-0 z-40 border-b border-[#1c2638] bg-[#070a12]/95 backdrop-blur"
    >
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 sm:px-5 py-2">
        {/* Left Zone: Brand Title (if titlebar enabled) + Platform-Neutral Craft Menu Tree */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
          {!hostFlags.hideTitleBar && (
            <a
              href="#top"
              className="text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
            >
              Google Flow Feature-Film Studio
            </a>
          )}

          <div
            role="menubar"
            aria-label="Craft application menu bar"
            className="flex flex-wrap items-center gap-1 max-w-full min-w-0"
          >
            {!hostFlags.hideFileTab && (
              <button
                type="button"
                role="menuitem"
                aria-expanded={isBackstageOpen}
                onClick={() => {
                  setOpenMenu(null);
                  onExecuteCommand('file.backstage');
                }}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isBackstageOpen
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-200 hover:bg-[#141d2f] hover:text-white'
                }`}
              >
                File
              </button>
            )}

            {DROPDOWN_CATEGORIES.map((category) => {
              const isOpen = openMenu === category;
              const items = commandsByCategory[category];
              return (
                <div key={category} className="relative">
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    onClick={() => setOpenMenu((cur) => (cur === category ? null : category))}
                    onMouseEnter={() => {
                      if (openMenu !== null && openMenu !== category) {
                        setOpenMenu(category);
                      }
                    }}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isOpen
                        ? 'bg-[#172238] text-white'
                        : 'text-slate-300 hover:bg-[#131c2e] hover:text-white'
                    }`}
                  >
                    {category}
                  </button>

                  {isOpen && (
                    <div
                      role="menu"
                      aria-label={`${category} menu`}
                      className={`absolute top-full z-50 mt-1.5 w-[min(320px,calc(100vw-2rem))] sm:w-max sm:min-w-[360px] max-w-[calc(100vw-2rem)] rounded-lg border border-[#24324c] bg-[#0b101b] p-1.5 shadow-2xl ${
                        category === 'Export' || category === 'View' || category === 'Help'
                          ? 'right-0 sm:right-auto sm:left-0'
                          : 'left-0'
                      }`}
                    >
                      {items.map((item) => {
                        const isItemDisabled =
                          (item.id === 'edit.undo' && !canUndo) ||
                          (item.id === 'edit.redo' && !canRedo);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            role="menuitem"
                            disabled={isItemDisabled}
                            onClick={() => {
                              setOpenMenu(null);
                              onExecuteCommand(item.id);
                            }}
                            className="flex w-full items-center justify-between gap-4 rounded-md px-3 py-2 text-left text-xs text-slate-200 hover:bg-[#162136] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors"
                          >
                            <span className="sm:whitespace-nowrap leading-snug">{item.title}</span>
                            {item.displayChord && (
                              <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                                {item.displayChord}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Center Zone: Quiet Contextual Breadcrumb (Project · Active Scene · Auto-Save) */}
        <div className="hidden 2xl:flex items-center gap-2 text-xs text-slate-400 min-w-0">
          <span className="truncate max-w-[240px] text-slate-300 font-medium">
            {activeProjectTitle}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-slate-300 tabular-nums whitespace-nowrap shrink-0">
            {activeSceneCode}
          </span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-400 whitespace-nowrap shrink-0">{autoSaveStatusLabel}</span>
        </div>

        {/* Right Zone: Undo / Redo / History + Actions Palette (`Mod+K`), Help (`F1`), and Settings (`Mod+,`) */}
        <div className="flex flex-wrap items-center gap-1.5 max-w-full min-w-0">
          <div
            role="group"
            aria-label="Undo, Redo, and Auto-Save History"
            className="inline-flex max-w-full flex-wrap items-center rounded-lg border border-[#24324c] bg-[#101726] p-0.5"
          >
            <button
              type="button"
              disabled={!canUndo}
              onClick={() => onExecuteCommand('edit.undo')}
              aria-label={undoLabel ? `Undo ${undoLabel}` : 'Undo'}
              title={
                canUndo && undoLabel
                  ? `Undo: ${undoLabel} (${undoCmd?.displayChord ?? 'Ctrl+Z'})`
                  : `Nothing to undo (${undoCmd?.displayChord ?? 'Ctrl+Z'})`
              }
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-200 hover:bg-[#172238] hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>

            <button
              type="button"
              disabled={!canRedo}
              onClick={() => onExecuteCommand('edit.redo')}
              aria-label={redoLabel ? `Redo ${redoLabel}` : 'Redo'}
              title={
                canRedo && redoLabel
                  ? `Redo: ${redoLabel} (${redoCmd?.displayChord ?? 'Ctrl+Shift+Z'})`
                  : `Nothing to redo (${redoCmd?.displayChord ?? 'Ctrl+Shift+Z'})`
              }
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-200 hover:bg-[#172238] hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
            >
              <Redo2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Redo</span>
            </button>

            <button
              type="button"
              onClick={() => onExecuteCommand('edit.history')}
              aria-label="Open Auto-Save and Undo History"
              aria-expanded={isHistoryOpen}
              title="Open Photoshop-style Auto-Save & Undo History timeline (Alt+H)"
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                isHistoryOpen
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-200 hover:bg-[#172238] hover:text-white'
              }`}
            >
              <History className="h-3.5 w-3.5 text-indigo-300" />
              <span>History</span>
              <span className="font-mono text-[11px] text-slate-400">({historyStepsCount})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onExecuteCommand('app.actionsPalette')}
            aria-label="Open Actions Palette"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#24324c] bg-[#101726] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-500/60 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Command className="h-3.5 w-3.5 text-indigo-400" />
            <span>Actions</span>
            {paletteCmd?.displayChord && (
              <span className="hidden sm:inline font-mono text-[11px] text-slate-400 tabular-nums">
                {paletteCmd.displayChord}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onExecuteCommand('app.help')}
            aria-label="Open Help Center"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#24324c] bg-[#101726] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#172238] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
            <span>Help</span>
          </button>

          <button
            type="button"
            onClick={() => onExecuteCommand('app.settings')}
            aria-label="Studio Settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#24324c] bg-[#101726] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#172238] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Settings className="h-3.5 w-3.5 text-slate-400" />
            <span>Settings</span>
          </button>
        </div>
      </div>
    </div>
  );
};
