// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Search, X } from 'lucide-react';
import {
  type CraftCommandId,
  searchCraftCommands,
} from './craftKeymap';

export interface CraftActionsPaletteProps {
  isOpen: boolean;
  isNativeDesktopHost: boolean;
  onClose: () => void;
  onExecuteCommand: (commandId: CraftCommandId) => void;
}

export const CraftActionsPalette: React.FC<CraftActionsPaletteProps> = ({
  isOpen,
  isNativeDesktopHost,
  onClose,
  onExecuteCommand,
}) => {
  const [query, setQuery] = useState<string>('');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const results = useMemo(
    () => searchCraftCommands(query, { isNativeDesktopHost }),
    [query, isNativeDesktopHost],
  );

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(id);
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const safeIndex = Math.max(0, Math.min(results.length - 1, activeIndex));

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (results.length === 0 ? 0 : (prev + 1) % results.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? 0 : (prev - 1 + results.length) % results.length,
      );
    } else if (e.key === 'Enter' && results[safeIndex]) {
      e.preventDefault();
      const target = results[safeIndex];
      onClose();
      onExecuteCommand(target.id);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Craft Actions Palette"
      className="fixed inset-0 z-[9000] flex items-start justify-center bg-black/75 p-4 pt-20"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-xl border border-[#273654] bg-[#0b101c] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[#1c2638] px-4 py-3">
          <Search className="h-4 w-4 text-indigo-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            aria-label="Search studio commands"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a command or dotted key (e.g. scene.copyCombinedPrompt, premiere, git diff)..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Actions Palette"
            className="rounded-md p-1 text-slate-400 hover:bg-[#162136] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {results.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              No studio commands match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((cmd, idx) => {
              const selected = idx === safeIndex;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onClose();
                    onExecuteCommand(cmd.id);
                  }}
                  className={`flex w-full items-center justify-between gap-4 rounded-lg px-3.5 py-2.5 text-left transition-colors ${
                    selected
                      ? 'bg-indigo-600/25 text-white'
                      : 'text-slate-200 hover:bg-[#131d31]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-100 truncate">{cmd.title}</span>
                      <span aria-hidden="true" className="text-slate-500">
                        ·
                      </span>
                      <span className="font-mono text-[11px] text-indigo-300">{cmd.id}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-400">{cmd.description}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-500">{cmd.category}</span>
                    {cmd.displayChord && (
                      <span className="rounded border border-[#2a3a58] bg-[#101829] px-2 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
                        {cmd.displayChord}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#1c2638] bg-[#080c15] px-4 py-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <Command className="h-3 w-3 text-indigo-400" />
            <span>craft-keymap Command Registry ({results.length} commands)</span>
          </div>
          <span>↑↓ Navigate · Enter Execute · Esc Dismiss</span>
        </div>
      </div>
    </div>
  );
};
