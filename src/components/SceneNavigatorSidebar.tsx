// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ListFilter, Search } from 'lucide-react';
import type { ScenePacingMode, ScreenplaySceneSpec } from '../lib/movieBibleData';
import type { ChronologicalSceneRoadmap } from '../lib/sceneAutoResolver';

export interface NavigatorSceneRow {
  scene: ScreenplaySceneSpec;
  roadmap: ChronologicalSceneRoadmap;
  cutCount: number;
  completedShotsCount: number;
  hasFountainOverride: boolean;
  hasDirectorOverride: boolean;
  pacingMode: ScenePacingMode;
}

interface SceneNavigatorSidebarProps {
  rows: NavigatorSceneRow[];
  selectedSceneNumber: number;
  onSelectScene: (sceneNumber: number) => void;
  embedded?: boolean;
}

type ActFilter = 'ALL' | 'ACT_I' | 'ACT_II' | 'ACT_III';

function matchesActFilter(actLabel: string, filter: ActFilter): boolean {
  if (filter === 'ALL') return true;
  const upper = actLabel.toUpperCase();
  if (filter === 'ACT_I') {
    return upper.startsWith('ACT I ') || upper === 'ACT I' || upper.startsWith('ACT I:');
  }
  if (filter === 'ACT_II') {
    return upper.startsWith('ACT II');
  }
  if (filter === 'ACT_III') {
    return upper.startsWith('ACT III');
  }
  return true;
}

const SceneNavigatorSidebarInner: React.FC<SceneNavigatorSidebarProps> = ({
  rows,
  selectedSceneNumber,
  onSelectScene,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [actFilter, setActFilter] = useState<ActFilter>('ALL');
  const [onlyActiveOrEdited, setOnlyActiveOrEdited] = useState(false);
  const activeButtonRef = useRef<HTMLButtonElement | null>(null);
  const navListRef = useRef<HTMLElement | null>(null);

  const editedOrStartedCount = useMemo(
    () =>
      rows.filter(
        (r) => r.completedShotsCount > 0 || r.hasDirectorOverride || r.hasFountainOverride,
      ).length,
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (!matchesActFilter(row.scene.act, actFilter)) {
        return false;
      }
      if (
        onlyActiveOrEdited &&
        row.completedShotsCount === 0 &&
        !row.hasDirectorOverride &&
        !row.hasFountainOverride
      ) {
        return false;
      }
      if (!q) return true;

      const pad3 = String(row.scene.sceneNumber).padStart(3, '0');
      if (/^\d{1,3}$/.test(q) && Number(q) === row.scene.sceneNumber) {
        return true;
      }
      const handlesText = row.roadmap.allSceneIngredients
        .map((i) => `${i.handle} ${i.label}`)
        .join(' ')
        .toLowerCase();
      const haystack = `sc${pad3} sc ${pad3} scene ${row.scene.sceneNumber} ${pad3} ${row.scene.slugline} ${row.scene.title} ${row.scene.era} ${row.pacingMode} ${handlesText}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, searchQuery, actFilter, onlyActiveOrEdited]);

  useEffect(() => {
    if (activeButtonRef.current && typeof activeButtonRef.current.scrollIntoView === 'function') {
      activeButtonRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedSceneNumber]);

  const totalSceneCount = rows.length;

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-[var(--st-bg)]">
        <div className="p-2.5 border-b border-[var(--st-border)] space-y-2 bg-[var(--st-bg)] shrink-0">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label
                htmlFor="scene-navigator-search"
                className="block text-[11px] font-medium text-slate-300"
              >
                Search {totalSceneCount} scenes or @handles
              </label>
              <span className="text-[10px] font-mono text-slate-500">/</span>
            </div>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                id="scene-navigator-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="SC 014, Art Room, @Freddie..."
                className="w-full h-7 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 bg-[#101014] border border-[var(--st-border)] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff] focus:border-[#2d81ff] transition-colors"
              />
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter scenes by screenplay act"
            className="flex items-center gap-0.5 p-0.5 bg-[#101014] border border-[var(--st-border)] rounded-[3px]"
          >
            {(
              [
                { id: 'ALL', label: `All (${totalSceneCount})` },
                { id: 'ACT_I', label: 'Act I' },
                { id: 'ACT_II', label: 'Act II' },
                { id: 'ACT_III', label: 'Act III' },
              ] as const
            ).map((tab) => {
              const active = actFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActFilter(tab.id)}
                  className={`flex-1 h-6 px-1.5 text-[11px] font-medium rounded-[2px] transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? 'bg-[#2d81ff] text-white'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-[#1e1f22]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
            <span>
              {filteredRows.length}/{totalSceneCount} scenes
            </span>
            <div className="flex items-center gap-2">
              {editedOrStartedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyActiveOrEdited((cur) => !cur)}
                  aria-pressed={onlyActiveOrEdited}
                  className={`inline-flex items-center gap-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                    onlyActiveOrEdited
                      ? 'text-[#60a5fa] underline underline-offset-2'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <ListFilter aria-hidden="true" className="w-3 h-3" />
                  <span>In work ({editedOrStartedCount})</span>
                </button>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[#60a5fa] hover:underline font-medium whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        <nav
          ref={navListRef}
          aria-label="Screenplay scenes list"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            const container = navListRef.current;
            if (!container) return;
            const buttons = Array.from(
              container.querySelectorAll<HTMLButtonElement>('button[data-scene-row="true"]'),
            );
            if (buttons.length === 0) return;
            const currentIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
            if (currentIdx < 0) return;
            e.preventDefault();
            const nextIdx =
              e.key === 'ArrowDown'
                ? Math.min(buttons.length - 1, currentIdx + 1)
                : Math.max(0, currentIdx - 1);
            buttons[nextIdx]?.focus();
          }}
          className="flex-1 overflow-y-auto divide-y divide-[#1f222a] min-h-0"
        >
          {filteredRows.length === 0 ? (
            <div className="p-5 text-center space-y-2">
              <p className="text-xs font-medium text-slate-200">No matching scenes</p>
              <p className="text-[11px] text-slate-400">
                Search by number (1–{totalSceneCount}), slugline, or @Handle.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActFilter('ALL');
                  setOnlyActiveOrEdited(false);
                }}
                className="mt-1 px-2.5 py-1 text-[11px] font-medium text-slate-100 bg-[#1e1f22] border border-[#2c303a] rounded-[3px] hover:bg-[#2a2d36] transition-colors"
              >
                Reset filters
              </button>
            </div>
          ) : (
            filteredRows.map((row) => {
              const pad3 = String(row.scene.sceneNumber).padStart(3, '0');
              const isSelected = row.scene.sceneNumber === selectedSceneNumber;
              const charHandles = row.roadmap.characterIngredients
                .slice(0, 3)
                .map((c) => c.handle)
                .join(' · ');
              const ratio = row.cutCount > 0 ? row.completedShotsCount / row.cutCount : 0;
              const widthClass =
                row.completedShotsCount <= 0
                  ? 'w-0'
                  : row.completedShotsCount >= row.cutCount
                    ? 'w-full'
                    : ratio < 0.2
                      ? 'w-1/6'
                      : ratio < 0.4
                        ? 'w-1/3'
                        : ratio < 0.6
                          ? 'w-1/2'
                          : ratio < 0.8
                            ? 'w-3/4'
                            : 'w-11/12';

              return (
                <button
                  key={row.scene.sceneNumber}
                  ref={isSelected ? activeButtonRef : undefined}
                  type="button"
                  data-scene-row="true"
                  onClick={() => onSelectScene(row.scene.sceneNumber)}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`w-full text-left px-3 py-2 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#2d81ff] ${
                    isSelected
                      ? 'bg-[#2d81ff]/16 text-slate-50'
                      : 'bg-transparent hover:bg-[#1e1f22]/80 text-slate-300'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums ${
                        isSelected ? 'text-[#60a5fa]' : 'text-slate-200'
                      }`}
                    >
                      SC {pad3} · {row.cutCount} cuts
                    </span>
                    <span
                      className={`text-[10px] font-mono tabular-nums shrink-0 ${
                        row.completedShotsCount > 0 && row.completedShotsCount === row.cutCount
                          ? 'text-emerald-300 font-semibold'
                          : row.completedShotsCount > 0
                            ? 'text-[#60a5fa] font-medium'
                            : 'text-slate-500'
                      }`}
                    >
                      {row.completedShotsCount > 0
                        ? `${row.completedShotsCount}/${row.cutCount}`
                        : row.scene.pages.startsWith('p')
                          ? row.scene.pages
                          : `pp. ${row.scene.pages}`}
                    </span>
                  </div>
                  <p
                    className={`mt-0.5 text-xs font-medium truncate ${
                      isSelected ? 'text-white' : 'text-slate-200'
                    }`}
                  >
                    {row.scene.slugline}
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 truncate">
                    <span className="shrink-0">{row.scene.era}</span>
                    {row.pacingMode === 'CRISIS_MONTAGE' && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-amber-300 font-medium shrink-0">Crisis</span>
                      </>
                    )}
                    {row.pacingMode === 'CONTEMPLATIVE_HOLD' && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-300 font-medium shrink-0">Ma hold</span>
                      </>
                    )}
                    {charHandles && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="font-mono text-slate-400 truncate">{charHandles}</span>
                      </>
                    )}
                  </div>
                  {row.completedShotsCount > 0 && (
                    <div
                      aria-hidden="true"
                      className="mt-1.5 h-0.5 w-full bg-[#252830] rounded-full overflow-hidden"
                    >
                      <div
                        className={`h-full ${widthClass} ${
                          row.completedShotsCount >= row.cutCount ? 'bg-emerald-400' : 'bg-[#2d81ff]'
                        }`}
                      />
                    </div>
                  )}
                </button>
              );
            })
          )}
      </nav>
    </div>
  );
};

export const SceneNavigatorSidebar = React.memo(SceneNavigatorSidebarInner);
SceneNavigatorSidebar.displayName = 'SceneNavigatorSidebar';

