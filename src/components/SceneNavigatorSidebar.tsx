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

export const SceneNavigatorSidebar: React.FC<SceneNavigatorSidebarProps> = ({
  rows,
  selectedSceneNumber,
  onSelectScene,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [actFilter, setActFilter] = useState<ActFilter>('ALL');
  const [onlyActiveOrEdited, setOnlyActiveOrEdited] = useState(false);
  const activeButtonRef = useRef<HTMLButtonElement | null>(null);

  const selectedRow = useMemo(
    () => rows.find((r) => r.scene.sceneNumber === selectedSceneNumber) ?? rows[0],
    [rows, selectedSceneNumber],
  );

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

  const activePad3 = String(selectedSceneNumber).padStart(3, '0');

  const totalSceneCount = rows.length;

  if (embedded) {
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
          aria-label="Screenplay scenes list"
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
  }

  return (
    <aside
      aria-label={`${totalSceneCount}-Scene Navigator`}
      className="w-full lg:w-80 xl:w-[22.5rem] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800/90 bg-[#0c121e] flex flex-col lg:h-[calc(100vh-6.5rem)] lg:sticky lg:top-[6.5rem]"
    >
      {/* Mobile Compact Disclosure Bar (keeps Active Scene above the fold on <1024px viewports) */}
      <div className="lg:hidden px-4 py-3 flex items-center justify-between gap-3 bg-[#0c121e]">
        <div className="min-w-0">
          <div className="text-[11px] font-mono font-semibold text-indigo-300 tabular-nums truncate">
            SC {activePad3} · {selectedRow?.cutCount ?? 0} Cuts
          </div>
          <p className="text-xs font-medium text-slate-100 truncate">
            {selectedRow?.scene.slugline}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((cur) => !cur)}
          aria-expanded={mobileOpen}
          aria-controls="scene-navigator-panel"
          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-slate-200 bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/80 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <span>{mobileOpen ? 'Hide Scenes' : `Browse ${totalSceneCount} Scenes`}</span>
          {mobileOpen ? (
            <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Collapsible on mobile, permanently visible on desktop */}
      <div
        id="scene-navigator-panel"
        className={`${
          mobileOpen ? 'flex border-t border-slate-800/90' : 'hidden'
        } lg:flex lg:border-t-0 flex-col flex-1 min-h-0`}
      >
        <div className="p-4 border-b border-slate-800/90 space-y-3 bg-[#0c121e]">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="scene-navigator-search"
                className="block text-xs font-semibold text-slate-300"
              >
                Search {totalSceneCount} Scenes or @Handles
              </label>
              <span className="hidden lg:inline text-[11px] font-mono text-slate-500">
                Press / to search
              </span>
            </div>
            <div className="relative">
              <Search
                aria-hidden="true"
                className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                id="scene-navigator-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="SC 014, Art Room, @Mr_Landesman_01..."
                className="w-full pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 bg-slate-950/80 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 focus:bg-slate-950 transition-colors"
              />
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter scenes by screenplay act"
            className="flex items-center gap-1 p-1 bg-slate-950/90 border border-slate-800/80 rounded-lg"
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
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/80'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 tabular-nums">
            <span>Showing {filteredRows.length} of {totalSceneCount} scenes</span>
            <div className="flex items-center gap-2.5">
              {editedOrStartedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyActiveOrEdited((cur) => !cur)}
                  aria-pressed={onlyActiveOrEdited}
                  className={`inline-flex items-center gap-1 font-medium transition-colors whitespace-nowrap shrink-0 ${
                    onlyActiveOrEdited
                      ? 'text-indigo-300 underline underline-offset-2'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <ListFilter aria-hidden="true" className="w-3 h-3" />
                  <span>In Work ({editedOrStartedCount})</span>
                </button>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-indigo-300 hover:text-indigo-200 hover:underline font-medium whitespace-nowrap shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        <nav
          aria-label="Screenplay scenes list"
          className="flex-1 overflow-y-auto divide-y divide-slate-800/75 max-h-80 lg:max-h-none"
        >
          {filteredRows.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <p className="text-sm font-medium text-slate-200">No matching scenes</p>
              <p className="text-xs text-slate-400">
                Try searching by scene number (1–{totalSceneCount}), location slugline, era, or @Ingredient
                handle.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActFilter('ALL');
                  setOnlyActiveOrEdited(false);
                }}
                className="mt-1 px-3 py-1.5 text-xs font-medium text-indigo-200 bg-indigo-500/15 border border-indigo-500/30 rounded-md hover:bg-indigo-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                Reset Scene Filters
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
                  onClick={() => {
                    onSelectScene(row.scene.sceneNumber);
                    setMobileOpen(false);
                  }}
                  aria-current={isSelected ? 'true' : undefined}
                  className={`w-full text-left px-4 py-3 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 ${
                    isSelected
                      ? 'bg-indigo-500/14 text-slate-50'
                      : 'bg-transparent hover:bg-slate-800/55 text-slate-300'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isSelected ? 'text-indigo-300' : 'text-slate-200'
                      }`}
                    >
                      SC {pad3} — {row.cutCount} Cuts
                    </span>
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        row.completedShotsCount > 0 && row.completedShotsCount === row.cutCount
                          ? 'text-emerald-300 font-semibold'
                          : row.completedShotsCount > 0
                            ? 'text-indigo-300 font-medium'
                            : 'text-slate-500'
                      }`}
                    >
                      {row.completedShotsCount > 0
                        ? `${row.completedShotsCount}/${row.cutCount} done`
                        : row.scene.pages.startsWith('p')
                          ? row.scene.pages
                          : `pp. ${row.scene.pages}`}
                    </span>
                  </div>

                  <p
                    className={`mt-0.5 text-xs font-medium truncate ${
                      isSelected ? 'text-slate-50' : 'text-slate-200'
                    }`}
                  >
                    {row.scene.slugline}
                  </p>

                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400 truncate">
                    <span className="shrink-0">{row.scene.era}</span>
                    {row.pacingMode === 'CRISIS_MONTAGE' && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-amber-300 font-medium shrink-0">Crisis Montage</span>
                      </>
                    )}
                    {row.pacingMode === 'CONTEMPLATIVE_HOLD' && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-300 font-medium shrink-0">Ma Hold</span>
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
                    {row.hasDirectorOverride && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-indigo-300 font-medium shrink-0">
                          Director Markup
                        </span>
                      </>
                    )}
                    {row.hasFountainOverride && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-indigo-300 font-medium shrink-0">.fountain</span>
                      </>
                    )}
                  </div>

                  {row.completedShotsCount > 0 && (
                    <div
                      aria-hidden="true"
                      className="mt-2 h-0.5 w-full bg-slate-800 rounded-full overflow-hidden"
                    >
                      <div
                        className={`h-full ${widthClass} ${
                          row.completedShotsCount >= row.cutCount
                            ? 'bg-emerald-400'
                            : 'bg-indigo-400'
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
    </aside>
  );
};
