// SPDX-License-Identifier: Apache-2.0
import React, { useMemo, useState } from 'react';
import {
  compressSceneRanges,
  parseFlexibleSceneRangeInput,
} from '../lib/referenceSheetPromptBuilder';
import type { ScreenplaySceneSpec } from '../lib/movieBibleData';

interface SceneRangeBubblePickerProps {
  scenes: readonly ScreenplaySceneSpec[];
  selectedScenes: readonly number[];
  activeSceneNumber?: number;
  eras: readonly string[];
  timesOfDay: readonly string[];
  locationAnchors?: readonly string[];
  onAddScenes: (scenesToAdd: number[]) => void;
  onRemoveScenes: (scenesToRemove: number[]) => void;
  onReplaceScenes: (nextScenes: number[]) => void;
}

type SceneFilterTab = 'ALL' | 'ACT_1' | 'ACT_2' | 'ACT_3' | 'DAY' | 'NIGHT';

export const SceneRangeBubblePicker: React.FC<SceneRangeBubblePickerProps> = ({
  scenes,
  selectedScenes,
  activeSceneNumber,
  eras,
  timesOfDay,
  locationAnchors,
  onAddScenes,
  onRemoveScenes,
  onReplaceScenes,
}) => {
  const [rangeText, setRangeText] = useState('');
  const [searchText, setSearchText] = useState('');
  const [filterTab, setFilterTab] = useState<SceneFilterTab>('ALL');
  const [isListExpanded, setIsListExpanded] = useState(false);

  const selectedSet = useMemo(() => new Set(selectedScenes), [selectedScenes]);

  const filteredScenes = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return scenes.filter((s) => {
      if (filterTab === 'ACT_1' && !/\b(?:ACT\s*I|ACT\s*1)\b/i.test(s.act)) return false;
      if (filterTab === 'ACT_2' && !/\b(?:ACT\s*II|ACT\s*2)\b/i.test(s.act)) return false;
      if (filterTab === 'ACT_3' && !/\b(?:ACT\s*III|ACT\s*3)\b/i.test(s.act)) return false;
      if (filterTab === 'NIGHT' && !/\b(?:NIGHT|MIDNIGHT|DUSK|EVENING)\b/i.test(s.slugline)) {
        return false;
      }
      if (filterTab === 'DAY' && /\b(?:NIGHT|MIDNIGHT|DUSK|EVENING)\b/i.test(s.slugline)) {
        return false;
      }
      if (!q) return true;
      return (
        String(s.sceneNumber).includes(q) ||
        `sc${String(s.sceneNumber).padStart(3, '0')}`.includes(q) ||
        s.slugline.toLowerCase().includes(q) ||
        s.title.toLowerCase().includes(q)
      );
    });
  }, [scenes, filterTab, searchText]);

  const handleApplyRange = (mode: 'add' | 'subtract') => {
    const parsed = parseFlexibleSceneRangeInput(rangeText, scenes.length);
    if (parsed.length === 0) return;
    if (mode === 'add') {
      onAddScenes(parsed);
    } else {
      onRemoveScenes(parsed);
    }
    setRangeText('');
  };

  const toggleSingleScene = (sceneNumber: number) => {
    if (selectedSet.has(sceneNumber)) {
      onRemoveScenes([sceneNumber]);
    } else {
      onAddScenes([sceneNumber]);
    }
  };

  return (
    <div className="space-y-2.5 rounded-lg border border-[#22304a] bg-[#0a101b] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-sky-300">
            When &amp; Where — Linked Screenplay Scenes ({selectedScenes.length})
          </span>
          <p className="text-[11px] text-slate-400">
            Range summary: <span className="text-slate-200">{compressSceneRanges(selectedScenes)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeSceneNumber !== undefined &&
            activeSceneNumber >= 1 &&
            activeSceneNumber <= scenes.length && (
              <button
                type="button"
                onClick={() => toggleSingleScene(activeSceneNumber)}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedSet.has(activeSceneNumber)
                    ? 'border-sky-400/50 bg-sky-400/15 text-sky-200'
                    : 'border-[#2b3b5a] bg-[#121a2b] text-slate-300 hover:text-white'
                }`}
              >
                {selectedSet.has(activeSceneNumber)
                  ? `✓ Linked SC${String(activeSceneNumber).padStart(3, '0')}`
                  : `+ Link Active SC${String(activeSceneNumber).padStart(3, '0')}`}
              </button>
            )}
          <button
            type="button"
            onClick={() => onReplaceScenes([])}
            disabled={selectedScenes.length === 0}
            className="rounded-md border border-[#2b3b5a] bg-[#121a2b] px-2 py-1 text-[11px] text-slate-300 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setIsListExpanded((v) => !v)}
            aria-expanded={isListExpanded}
            className="rounded-md border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/20 whitespace-nowrap shrink-0"
          >
            {isListExpanded ? 'Hide Scene List' : 'Browse All Scenes'}
          </button>
        </div>
      </div>

      {/* Add / Subtract Range Input */}
      <div className="flex flex-wrap items-center gap-1.5">
        <label className="sr-only" htmlFor="bubble-scene-range-input">
          Add or subtract scene numbers or ranges
        </label>
        <input
          id="bubble-scene-range-input"
          type="text"
          value={rangeText}
          onChange={(e) => setRangeText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleApplyRange('add');
            }
          }}
          placeholder="e.g. 1-4, 13, 28-31"
          className="min-w-[160px] flex-1 rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => handleApplyRange('add')}
          className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
        >
          + Add Scene
        </button>
        <button
          type="button"
          onClick={() => handleApplyRange('subtract')}
          className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/25 whitespace-nowrap shrink-0"
        >
          × Subtract Scene
        </button>
      </div>

      {/* Removable Selected Scene Chips */}
      {selectedScenes.length > 0 ? (
        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pt-0.5">
          {selectedScenes.map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => onRemoveScenes([num])}
              aria-label={`Remove Scene ${num}`}
              title={`Click to unlink Scene ${num}`}
              className="inline-flex items-center gap-1 rounded-md border border-sky-400/35 bg-sky-400/10 px-2 py-0.5 text-[11px] font-medium text-sky-200 hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200"
            >
              <span>SC{String(num).padStart(3, '0')}</span>
              <span aria-hidden="true">×</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-amber-300/90">
          No scenes linked yet — type a range above, click Link Active Scene, or open Browse All Scenes.
        </p>
      )}

      {/* Auto-computed Footprint Badges */}
      <div className="flex flex-wrap gap-1.5 border-t border-[#182236] pt-2 text-[11px]">
        <span className="rounded bg-[#121b2d] px-2 py-0.5 text-slate-300">
          Eras: <strong className="text-slate-100">{eras.join(' · ') || 'Present'}</strong>
        </span>
        <span className="rounded bg-[#121b2d] px-2 py-0.5 text-slate-300">
          Clocks: <strong className="text-slate-100">{timesOfDay.join(' · ') || 'DAY'}</strong>
        </span>
        {locationAnchors && locationAnchors.length > 0 && (
          <span className="rounded bg-[#121b2d] px-2 py-0.5 text-slate-300">
            Sets: <strong className="text-slate-100">{locationAnchors.slice(0, 3).join(' · ')}</strong>
            {locationAnchors.length > 3 ? ` +${locationAnchors.length - 3}` : ''}
          </span>
        )}
      </div>

      {/* Expandable Searchable Multi-Select Scene List */}
      {isListExpanded && (
        <div className="space-y-2 border-t border-[#1b273d] pt-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="search"
              aria-label="Search screenplay scenes"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search slugline, act, or scene #..."
              className="min-w-[140px] flex-1 rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            {(
              [
                ['ALL', 'All'],
                ['ACT_1', 'Act I'],
                ['ACT_2', 'Act II'],
                ['ACT_3', 'Act III'],
                ['DAY', 'Day'],
                ['NIGHT', 'Night'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setFilterTab(tabId)}
                className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                  filterTab === tabId
                    ? 'bg-sky-400/20 text-sky-200'
                    : 'bg-[#121a2b] text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
            {filteredScenes.map((s) => {
              const isSelected = selectedSet.has(s.sceneNumber);
              return (
                <button
                  key={s.sceneNumber}
                  type="button"
                  onClick={() => toggleSingleScene(s.sceneNumber)}
                  className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                    isSelected
                      ? 'border-sky-400/50 bg-sky-400/15 text-sky-100'
                      : 'border-[#1b263b] bg-[#0e1524] text-slate-300 hover:border-[#2c3f63] hover:text-white'
                  }`}
                >
                  <span className="truncate">
                    <strong className="font-mono text-amber-300">
                      SC{String(s.sceneNumber).padStart(3, '0')}
                    </strong>{' '}
                    · {s.slugline}
                  </span>
                  <span className="shrink-0 font-semibold">
                    {isSelected ? '✓ Linked' : '+ Add'}
                  </span>
                </button>
              );
            })}
            {filteredScenes.length === 0 && (
              <p className="py-2 text-center text-[11px] text-slate-500">
                No screenplay scenes match that filter.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
