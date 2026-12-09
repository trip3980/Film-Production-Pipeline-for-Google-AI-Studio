// SPDX-License-Identifier: Apache-2.0
import React from 'react';
import { FolderArchive, History, Redo2, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import {
  canRedoHistory,
  canUndoHistory,
  type CraftHistoryEntry,
  type CraftHistoryJournalState,
} from './craftHistoryStore';

export interface CraftHistoryDrawerProps {
  isOpen: boolean;
  journal: CraftHistoryJournalState;
  undoChordLabel: string;
  redoChordLabel: string;
  onClose: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onJumpToIndex: (index: number) => void;
  onPinCurrentToSaveSlot: () => void;
  onClearHistory: () => void;
}

function formatHistoryTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatKindLabel(kind: CraftHistoryEntry['kind']): string {
  switch (kind) {
    case 'baseline':
      return 'Baseline';
    case 'autosave_checkpoint':
      return 'Auto-Save';
    case 'recovery':
      return 'Recovered';
    default:
      return 'Edit';
  }
}

export const CraftHistoryDrawer: React.FC<CraftHistoryDrawerProps> = ({
  isOpen,
  journal,
  undoChordLabel,
  redoChordLabel,
  onClose,
  onUndo,
  onRedo,
  onJumpToIndex,
  onPinCurrentToSaveSlot,
  onClearHistory,
}) => {
  if (!isOpen) return null;

  const canUndo = canUndoHistory(journal);
  const canRedo = canRedoHistory(journal);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Auto-Save and Undo History"
      className="fixed inset-0 z-[9000] flex items-center justify-end bg-black/70 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[#24324c] bg-[#0b101c] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#1c2638] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-indigo-400 shrink-0" />
              <h2 className="text-sm font-bold text-white truncate">
                Auto-Save &amp; Undo History
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              State {journal.cursorIndex + 1} of {journal.entries.length} (up to{' '}
              {journal.maxEntries} rolling IndexedDB checkpoints)
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Auto-Save History"
            className="inline-flex items-center gap-1 rounded-lg border border-[#25344f] bg-[#121a2b] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>
        </div>

        {/* Action Strip: Undo, Redo, Pin to Save Slot, Clear */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1c2638] bg-[#080c15] px-5 py-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title={`Undo (${undoChordLabel})`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#24324c] bg-[#11192b] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-indigo-500/50 hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Undo</span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {undoChordLabel}
              </span>
            </button>

            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title={`Redo (${redoChordLabel})`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#24324c] bg-[#11192b] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-indigo-500/50 hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
            >
              <Redo2 className="h-3.5 w-3.5" />
              <span>Redo</span>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {redoChordLabel}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onPinCurrentToSaveSlot}
              title="Pin the currently active history state into a permanent named Save Slot"
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/25 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderArchive className="h-3.5 w-3.5" />
              <span>Pin to Save Slot</span>
            </button>

            <button
              type="button"
              disabled={journal.entries.length <= 1}
              onClick={onClearHistory}
              title="Clear previous undo steps while keeping your current workspace untouched"
              className="inline-flex items-center gap-1 rounded-lg border border-[#25344f] bg-[#101726] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5 text-slate-400" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {/* Chronological Photoshop-Style State Timeline */}
        <div className="flex-1 overflow-y-auto p-4 space-y-1.5">
          {journal.entries.map((entry, idx) => {
            const isCurrent = idx === journal.cursorIndex;
            const isFutureUndone = idx > journal.cursorIndex;

            return (
              <button
                key={entry.entryId}
                type="button"
                onClick={() => onJumpToIndex(idx)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  isCurrent
                    ? 'border-indigo-500/70 bg-[#131e36] text-white'
                    : isFutureUndone
                      ? 'border-[#182235] bg-[#090d16]/70 text-slate-500 hover:border-[#25344f] hover:text-slate-300'
                      : 'border-[#1c2638] bg-[#0e1524] text-slate-200 hover:border-[#2d3f62] hover:bg-[#121b2f]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`text-xs font-semibold truncate ${
                        isFutureUndone ? 'line-through decoration-slate-600' : ''
                      }`}
                    >
                      {entry.actionLabel}
                    </span>
                  </div>

                  <span className="font-mono text-[11px] text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                    {formatHistoryTime(entry.createdAtIso)}
                  </span>
                </div>

                {/* Quiet unboxed metadata line (Zero-Pill Discipline) */}
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                  <span>{formatKindLabel(entry.kind)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[180px]">{entry.projectTitle}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{entry.sceneCode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{entry.totalEditedScenes} Custom Scenes</span>
                  <span aria-hidden="true">·</span>
                  <span>{entry.completedShotsCount} Rendered</span>
                  {isCurrent && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-indigo-300">Active State</span>
                    </>
                  )}
                  {isFutureUndone && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-300/80">Undone (Click to Redo)</span>
                    </>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer Explanation */}
        <div className="border-t border-[#1c2638] bg-[#080c15] px-5 py-3 text-[11px] leading-relaxed text-slate-400">
          <div className="flex items-start gap-2">
            <RotateCcw className="mt-0.5 h-3.5 w-3.5 text-indigo-400 shrink-0" />
            <p>
              Click any step above to time-travel backward or forward without losing work. Making a
              new edit while viewing an earlier step branches from that point. All history
              checkpoints auto-save to IndexedDB and automatically recover your last project if the
              app unexpectedly quits.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
