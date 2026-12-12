// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { ScenePacingMode, ScreenplaySceneSpec } from '../lib/movieBibleData';
import type { ChronologicalSceneRoadmap } from '../lib/sceneAutoResolver';
import {
  formatShortSceneLocation,
  parseSceneLightingClock,
} from '../services/flowMasterSheetEngine';
import type { HollywoodActId } from '../lib/sceneSubSetBlueprints135';
import type { HollywoodDropContext } from '../services/hollywoodAssetPropagator';

export interface NavigatorSceneRow {
  scene: ScreenplaySceneSpec;
  roadmap: ChronologicalSceneRoadmap;
  cutCount: number;
  completedShotsCount: number;
  hasFountainOverride: boolean;
  hasDirectorOverride: boolean;
  pacingMode: ScenePacingMode;
  eighthsLabel?: string;
  hasLinkedPlates?: boolean;
}

function parseIntExtBadge(slugline: string): 'INT.' | 'EXT.' | 'INT./EXT.' {
  const upper = slugline.trim().toUpperCase();
  if (/^(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\/E\.?)/.test(upper)) {
    return 'INT./EXT.';
  }
  if (/^EXT\b/.test(upper)) {
    return 'EXT.';
  }
  return 'INT.';
}

interface SceneNavigatorSidebarProps {
  rows: NavigatorSceneRow[];
  selectedSceneNumber: number;
  onSelectScene: (sceneNumber: number) => void;
  onHollywoodDrop?: (
    files: FileList | readonly File[],
    context: HollywoodDropContext,
  ) => void | Promise<void>;
  embedded?: boolean;
}

type ActFilter = 'ALL' | HollywoodActId;

function matchesActFilter(sceneNumber: number, filter: ActFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'ACT_01') return sceneNumber >= 1 && sceneNumber <= 27;
  if (filter === 'ACT_02A') return sceneNumber >= 28 && sceneNumber <= 46;
  if (filter === 'ACT_02B') return sceneNumber >= 47 && sceneNumber <= 94;
  if (filter === 'ACT_03') return sceneNumber >= 95;
  return true;
}

const SceneNavigatorSidebarInner: React.FC<SceneNavigatorSidebarProps> = ({
  rows,
  selectedSceneNumber,
  onSelectScene,
  onHollywoodDrop,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [actFilter, setActFilter] = useState<ActFilter>('ALL');
  const [dragOverScene, setDragOverScene] = useState<number | null>(null);
  const [dragOverAct, setDragOverAct] = useState<ActFilter | null>(null);
  const activeButtonRef = useRef<HTMLButtonElement | null>(null);
  const navListRef = useRef<HTMLElement | null>(null);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (!matchesActFilter(row.scene.sceneNumber, actFilter)) {
        return false;
      }
      if (!q) return true;

      if (q === 'unlinked' || q === '@unlinked') {
        return !row.hasLinkedPlates;
      }
      if (q === 'linked' || q === '@linked') {
        return Boolean(row.hasLinkedPlates);
      }
      if (q === 'done' || q === '@done' || q === 'rendered') {
        return row.cutCount > 0 && row.completedShotsCount >= row.cutCount;
      }
      if (q === 'remaining' || q === '@remaining' || q === 'todo') {
        return row.cutCount > 0 && row.completedShotsCount < row.cutCount;
      }
      if (q === 'edited' || q === '@edited') {
        return row.hasDirectorOverride || row.hasFountainOverride;
      }

      const pad3 = String(row.scene.sceneNumber).padStart(3, '0');
      if (/^\d{1,3}$/.test(q) && Number(q) === row.scene.sceneNumber) {
        return true;
      }
      const shortLoc = formatShortSceneLocation(row.scene.slugline);
      const clock = parseSceneLightingClock(
        row.scene.slugline,
        row.scene.era,
        row.roadmap.isNocturnalFloresHouse,
      );
      const handlesText = row.roadmap.allSceneIngredients
        .map((i) => `${i.handle} ${i.label}`)
        .join(' ');
      const haystack =
        `sc. ${row.scene.sceneNumber} sc${pad3} sc ${pad3} scene ${row.scene.sceneNumber} ${shortLoc} ${clock} ${row.scene.slugline} ${row.scene.title} ${row.scene.era} ${handlesText}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, searchQuery, actFilter]);

  useEffect(() => {
    if (activeButtonRef.current && typeof activeButtonRef.current.scrollIntoView === 'function') {
      activeButtonRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedSceneNumber]);

  const totalSceneCount = rows.length;

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-[var(--st-bg)]">
      <div className="p-2.5 border-b border-[var(--st-border)] space-y-2 bg-[var(--st-panel)] shrink-0">
        <div className="relative">
          <label htmlFor="scene-navigator-search" className="sr-only">
            Search {totalSceneCount} scenes
          </label>
          <Search
            aria-hidden="true"
            className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            id="scene-navigator-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${totalSceneCount} scenes or @unlinked…`}
            className="w-full h-7 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff] transition-colors"
          />
        </div>

        <div
          role="group"
          aria-label="Filter scenes by act or drop Act Reel .mov files"
          className="flex items-center gap-0.5 p-0.5 bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px]"
        >
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'ACT_01', label: 'Act I' },
              { id: 'ACT_02A', label: 'II-A' },
              { id: 'ACT_02B', label: 'II-B' },
              { id: 'ACT_03', label: 'Act III' },
            ] as const
          ).map((tab) => {
            const active = actFilter === tab.id;
            const isDragHover = dragOverAct === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`act-header-tab-${tab.id}`}
                onClick={() => setActFilter(tab.id)}
                onDragOver={(e) => {
                  if (onHollywoodDrop && e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragOverAct !== tab.id) setDragOverAct(tab.id);
                  }
                }}
                onDragLeave={() => {
                  setDragOverAct((cur) => (cur === tab.id ? null : cur));
                }}
                onDrop={(e) => {
                  setDragOverAct(null);
                  if (onHollywoodDrop && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    void onHollywoodDrop(e.dataTransfer.files, {
                      targetKind: tab.id === 'ALL' ? 'feature_lock' : 'act',
                      actId: tab.id === 'ALL' ? undefined : tab.id,
                    });
                  }
                }}
                title={
                  tab.id === 'ALL'
                    ? `Show all ${totalSceneCount} scenes (or drop Full Feature Lock .mov here)`
                    : `Filter ${tab.label} (or drop ${tab.label} Act Reel .mov here)`
                }
                className={`flex-1 h-6 px-1 text-[10.5px] font-medium rounded-[2px] transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  isDragHover
                    ? 'bg-[#2d81ff]/25 text-white ring-1 ring-[#2d81ff]'
                    : active
                      ? 'bg-[#222631] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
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
        className="flex-1 overflow-y-auto divide-y divide-white/[0.06] min-h-0"
      >
        {filteredRows.length === 0 ? (
          <div className="p-5 text-center space-y-2">
            <p className="text-xs font-medium text-slate-200">No matching scenes</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActFilter('ALL');
              }}
              className="px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-[#14161b] border border-[var(--st-border)] rounded-[3px] hover:bg-white/10 transition-colors"
            >
              Clear search
            </button>
          </div>
        ) : (
          filteredRows.map((row) => {
            const isSelected = row.scene.sceneNumber === selectedSceneNumber;
            const sceneCode = `SC${String(row.scene.sceneNumber).padStart(3, '0')}`;
            const shortLocation = formatShortSceneLocation(row.scene.slugline);
            const intExtTag = parseIntExtBadge(row.scene.slugline);
            const lightingClock = parseSceneLightingClock(
              row.scene.slugline,
              row.scene.era,
              row.roadmap.isNocturnalFloresHouse,
            );
            const isComplete =
              row.cutCount > 0 && row.completedShotsCount >= row.cutCount;
            const isStarted = row.completedShotsCount > 0 && !isComplete;
            const isEdited = row.hasDirectorOverride || row.hasFountainOverride;
            const platesReady = Boolean(row.hasLinkedPlates);

            const isSceneDragOver = dragOverScene === row.scene.sceneNumber;

            return (
              <button
                key={row.scene.sceneNumber}
                ref={isSelected ? activeButtonRef : undefined}
                type="button"
                data-scene-row="true"
                data-testid={`scene-bin-row-${sceneCode}`}
                onClick={() => onSelectScene(row.scene.sceneNumber)}
                onDragOver={(e) => {
                  if (onHollywoodDrop && e.dataTransfer.types.includes('Files')) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragOverScene !== row.scene.sceneNumber) {
                      setDragOverScene(row.scene.sceneNumber);
                    }
                  }
                }}
                onDragLeave={() => {
                  setDragOverScene((cur) => (cur === row.scene.sceneNumber ? null : cur));
                }}
                onDrop={(e) => {
                  setDragOverScene(null);
                  if (onHollywoodDrop && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    e.preventDefault();
                    e.stopPropagation();
                    void onHollywoodDrop(e.dataTransfer.files, {
                      targetKind: 'scene',
                      sceneNumber: row.scene.sceneNumber,
                    });
                  }
                }}
                aria-current={isSelected ? 'true' : undefined}
                title={`${sceneCode} · ${row.scene.slugline} · ${platesReady ? 'Plates linked' : 'No plates linked yet'} — Drop plates, dailies, ProRes .mov, or Scene Cut .mov here`}
                className={`w-full text-left px-3 py-2.5 transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#2d81ff] ${
                  isSceneDragOver
                    ? 'bg-[#2d81ff]/20 text-white ring-1 ring-inset ring-[#2d81ff]'
                    : isSelected
                      ? 'bg-[#171a1f] text-white'
                      : 'bg-transparent hover:bg-[#121417] text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex items-center gap-1.5 text-[12.5px] leading-snug tabular-nums">
                    <span
                      aria-label={platesReady ? 'Plates linked' : 'Plates not linked'}
                      title={platesReady ? 'Plates linked' : 'Plates not linked'}
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        platesReady ? 'bg-emerald-400' : 'bg-white/20'
                      }`}
                    />
                    <span
                      className={`font-mono text-[11px] font-semibold shrink-0 ${
                        isSelected ? 'text-white' : 'text-slate-300'
                      }`}
                    >
                      {sceneCode}
                    </span>
                    <span className="text-slate-600 shrink-0">·</span>
                    <span
                      className={`truncate ${
                        isSelected ? 'text-white font-medium' : 'text-slate-200'
                      }`}
                    >
                      {shortLocation}
                    </span>
                  </div>

                  {(isComplete || isStarted || isEdited) && (
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        isComplete
                          ? 'text-emerald-300'
                          : isStarted
                            ? 'text-sky-300'
                            : 'text-slate-400'
                      }`}
                    >
                      {isComplete
                        ? 'Done'
                        : isStarted
                          ? `${row.completedShotsCount}/${row.cutCount}`
                          : 'Edited'}
                    </span>
                  )}
                </div>

                <div className="mt-1 pl-3.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400 tabular-nums">
                  <span className="font-mono text-[10px] text-slate-300">{intExtTag}</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span
                    className={
                      lightingClock === 'NIGHT'
                        ? 'text-indigo-300/90'
                        : lightingClock === 'DUSK'
                          ? 'text-amber-300/90'
                          : 'text-slate-400'
                    }
                  >
                    {lightingClock}
                  </span>
                  {row.eighthsLabel && (
                    <>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="font-mono text-[10.5px] text-slate-300">
                        {row.eighthsLabel}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span>
                    {row.cutCount} {row.cutCount === 1 ? 'shot' : 'shots'}
                  </span>
                </div>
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
