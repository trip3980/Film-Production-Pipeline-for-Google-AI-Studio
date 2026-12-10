// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  ChevronRight,
  Lock,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { BubbleCategoryId, PromptBubble } from '../../types/promptBubbles';
import {
  ALL_CATALOG_BUBBLES,
  BUBBLE_CATEGORIES_META,
  CUSTOM_OTHER_OPTION_META,
  FILM_DISCIPLINE_REGISTRY,
  createCustomBubbleTemplate,
  filmDisciplineToBubble,
  getBubblesByCategory,
} from '../../services/bubbleCatalog';
import {
  type BubbleAnchorRect,
  type BubbleEditScope,
  BubbleEditorPopover,
} from './BubbleEditorPopover';

export interface CascadingBubbleBarProps {
  scopeLabel: string;
  defaultScope: BubbleEditScope;
  allowScopeSwitch?: boolean;
  bubbles: PromptBubble[];
  hasArtistEdits?: boolean;
  customPresets?: PromptBubble[];
  projectTitle: string;
  sceneContext: string;
  aiModelsEnabled: boolean;
  compact?: boolean;
  onAddOrUpdateBubble: (bubble: PromptBubble, scope: BubbleEditScope) => void;
  onDeleteBubble: (bubbleId: string, scope: BubbleEditScope) => void;
  onSavePreset: (bubble: PromptBubble) => void;
  onResetToAutoBubbles: () => void;
}

const MENU_WIDTH = 278;
const FLYOUT_WIDTH = 286;
const EDGE_PAD = 12;

export const CascadingBubbleBar: React.FC<CascadingBubbleBarProps> = ({
  scopeLabel,
  defaultScope,
  allowScopeSwitch = true,
  bubbles,
  hasArtistEdits = false,
  customPresets = [],
  projectTitle,
  sceneContext,
  aiModelsEnabled,
  compact = false,
  onAddOrUpdateBubble,
  onDeleteBubble,
  onSavePreset,
  onResetToAutoBubbles,
}) => {
  const [hoveredTooltip, setHoveredTooltip] = useState<{
    bubble: PromptBubble;
    rect: BubbleAnchorRect;
  } | null>(null);

  // Portaled cascading menu state
  const [isAddMenuOpen, setIsAddMenuOpen] = useState<boolean>(false);
  const [addAnchorRect, setAddAnchorRect] = useState<BubbleAnchorRect | null>(null);
  const [addTargetScope, setAddTargetScope] = useState<BubbleEditScope>(defaultScope);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeCategoryKey, setActiveCategoryKey] = useState<
    BubbleCategoryId | 'SAVED_PRESETS' | null
  >(null);
  const [activeFilmSubGroup, setActiveFilmSubGroup] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number; flipLeft: boolean }>({
    top: 80,
    left: 80,
    flipLeft: false,
  });

  // Portaled Bubble Editor popover state
  const [editorState, setEditorState] = useState<{
    isOpen: boolean;
    bubble: PromptBubble | null;
    isNewCustom: boolean;
    anchorRect: BubbleAnchorRect | null;
  }>({
    isOpen: false,
    bubble: null,
    isNewCustom: false,
    anchorRect: null,
  });

  const addButtonRef = useRef<HTMLButtonElement | null>(null);
  const menuPortalRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAddTargetScope(defaultScope);
  }, [defaultScope]);

  const menuCategories = useMemo(
    () => BUBBLE_CATEGORIES_META.filter((c) => c.id !== 'wildcard_custom'),
    [],
  );

  const filmGroups = useMemo(() => {
    const groups = [
      {
        label: 'Global Baseline (5)',
        items: FILM_DISCIPLINE_REGISTRY.filter((f) => f.group === 'global_baseline').map(
          filmDisciplineToBubble,
        ),
      },
      {
        label: 'Grief, Family & Memory (8)',
        items: FILM_DISCIPLINE_REGISTRY.filter(
          (f) => f.group === 'grief_family_animals_memory',
        ).map(filmDisciplineToBubble),
      },
      {
        label: 'Momentum, V.O. & 1980s Youth (11)',
        items: FILM_DISCIPLINE_REGISTRY.filter(
          (f) => f.group === 'momentum_vo_youth_irony',
        ).map(filmDisciplineToBubble),
      },
    ];
    return groups;
  }, []);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const pool = [...customPresets, ...ALL_CATALOG_BUBBLES];
    const seen = new Set<string>();
    return pool
      .filter((b) => {
        if (seen.has(b.id)) return false;
        const hay =
          `${b.label} ${b.promptClause} ${b.artistDescription} ${b.subCategory ?? ''} ${b.category}`.toLowerCase();
        if (hay.includes(q)) {
          seen.add(b.id);
          return true;
        }
        return false;
      })
      .slice(0, 14);
  }, [searchQuery, customPresets]);

  useLayoutEffect(() => {
    if (!isAddMenuOpen || !addAnchorRect || typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estHeight = menuPortalRef.current?.offsetHeight ?? 420;
    const clampedLeft = Math.max(
      EDGE_PAD,
      Math.min(addAnchorRect.left, vw - MENU_WIDTH - EDGE_PAD),
    );
    const fitsBelow = addAnchorRect.bottom + 6 + estHeight <= vh - EDGE_PAD;
    const top = fitsBelow
      ? addAnchorRect.bottom + 6
      : Math.max(EDGE_PAD, Math.min(addAnchorRect.top - estHeight - 6, vh - estHeight - EDGE_PAD));
    const flipLeft = clampedLeft + MENU_WIDTH + FLYOUT_WIDTH + EDGE_PAD > vw;
    setMenuPos({ top, left: clampedLeft, flipLeft });
  }, [isAddMenuOpen, addAnchorRect, activeCategoryKey, searchQuery]);

  useEffect(() => {
    if (!isAddMenuOpen) return;
    window.requestAnimationFrame(() => searchInputRef.current?.focus());

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsAddMenuOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuPortalRef.current &&
        !menuPortalRef.current.contains(target) &&
        addButtonRef.current &&
        !addButtonRef.current.contains(target)
      ) {
        setIsAddMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [isAddMenuOpen]);

  useEffect(() => {
    setHoveredTooltip(null);
  }, [bubbles]);

  useEffect(() => {
    if (!hoveredTooltip) return;
    const dismiss = () => setHoveredTooltip(null);
    window.addEventListener('pointerdown', dismiss, true);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('pointerdown', dismiss, true);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [hoveredTooltip]);

  const toRect = (el: HTMLElement): BubbleAnchorRect => {
    const r = el.getBoundingClientRect();
    return {
      top: r.top,
      left: r.left,
      bottom: r.bottom,
      right: r.right,
      width: r.width,
      height: r.height,
    };
  };

  const handleOpenAddMenu = () => {
    if (!addButtonRef.current) return;
    setHoveredTooltip(null);
    setAddAnchorRect(toRect(addButtonRef.current));
    setSearchQuery('');
    setActiveCategoryKey(null);
    setActiveFilmSubGroup(null);
    setIsAddMenuOpen((cur) => !cur);
  };

  const handlePickPresetBubble = (b: PromptBubble) => {
    onAddOrUpdateBubble({ ...b }, addTargetScope);
    setIsAddMenuOpen(false);
  };

  const handleOpenCustomOther = (
    category: BubbleCategoryId,
    subCategory?: string,
    seedTitle?: string,
  ) => {
    const draft = createCustomBubbleTemplate(category, subCategory, {
      customTitle: seedTitle?.trim() || undefined,
      label: seedTitle?.trim() || undefined,
      promptClause: seedTitle?.trim()
        ? seedTitle.trim()
        : undefined,
    });
    const anchor =
      addAnchorRect ??
      (addButtonRef.current ? toRect(addButtonRef.current) : null);
    setIsAddMenuOpen(false);
    setEditorState({
      isOpen: true,
      bubble: draft,
      isNewCustom: true,
      anchorRect: anchor,
    });
  };

  const activeCategoryItems = useMemo(() => {
    if (!activeCategoryKey || activeCategoryKey === 'SAVED_PRESETS') return [];
    if (activeCategoryKey === 'film_discipline') return [];
    return getBubblesByCategory(activeCategoryKey);
  }, [activeCategoryKey]);

  const activeFilmGroupSpec = useMemo(
    () => filmGroups.find((g) => g.label === activeFilmSubGroup) ?? null,
    [filmGroups, activeFilmSubGroup],
  );

  const flyoutSideClass = menuPos.flipLeft
    ? 'right-[calc(100%+4px)]'
    : 'left-[calc(100%+4px)]';

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {!compact && (
          <span className="text-[11px] font-medium text-slate-400 mr-0.5 whitespace-nowrap">
            {scopeLabel}
          </span>
        )}

        {bubbles.map((bubble) => {
          const isEditedOrLocked =
            Boolean(bubble.isCustomOther) ||
            bubble.authorityMode === 'lock_exact_prompt' ||
            Boolean(bubble.isNegativeOrContinuityLock);
          const isFilm = bubble.category === 'film_discipline';
          return (
            <button
              key={bubble.id}
              type="button"
              onClick={(e) => {
                setHoveredTooltip(null);
                setEditorState({
                  isOpen: true,
                  bubble,
                  isNewCustom: false,
                  anchorRect: toRect(e.currentTarget),
                });
              }}
              onMouseEnter={(e) => {
                if (
                  typeof document !== 'undefined' &&
                  document.querySelector(
                    '[data-testid="bubble-editor-popover"], [data-testid="cascading-bubble-menu"]',
                  )
                ) {
                  return;
                }
                setHoveredTooltip({ bubble, rect: toRect(e.currentTarget) });
              }}
              onMouseLeave={() =>
                setHoveredTooltip((cur) =>
                  cur?.bubble.id === bubble.id ? null : cur,
                )
              }
              onFocus={(e) => {
                if (
                  typeof document !== 'undefined' &&
                  document.querySelector(
                    '[data-testid="bubble-editor-popover"], [data-testid="cascading-bubble-menu"]',
                  )
                ) {
                  return;
                }
                setHoveredTooltip({ bubble, rect: toRect(e.currentTarget) });
              }}
              onBlur={() =>
                setHoveredTooltip((cur) =>
                  cur?.bubble.id === bubble.id ? null : cur,
                )
              }
              aria-label={`Edit prompt bubble ${bubble.label}`}
              className={`inline-flex h-7 items-center gap-1.5 px-2.5 rounded-full text-[12px] font-medium border transition-colors max-w-[230px] whitespace-nowrap ${
                isEditedOrLocked
                  ? 'bg-[#2d81ff]/15 border-[#2d81ff]/50 text-[#bfdbfe] hover:bg-[#2d81ff]/25'
                  : isFilm
                    ? 'bg-amber-500/10 border-amber-400/35 text-amber-200 hover:bg-amber-500/20'
                    : 'bg-[#1e1f22] border-[#2a2c32] text-slate-200 hover:border-[#3e424d] hover:bg-[#252830]'
              }`}
            >
              {bubble.authorityMode === 'lock_exact_prompt' && (
                <Lock aria-hidden="true" className="w-3 h-3 text-amber-300 shrink-0" />
              )}
              {bubble.authorityMode === 'description_guides_ai' && (
                <Sparkles aria-hidden="true" className="w-3 h-3 text-[#60a5fa] shrink-0" />
              )}
              {bubble.isNegativeOrContinuityLock && (
                <ShieldCheck
                  aria-hidden="true"
                  className="w-3 h-3 text-emerald-400 shrink-0"
                />
              )}
              <span className="truncate">{bubble.label}</span>
            </button>
          );
        })}

        <button
          ref={addButtonRef}
          type="button"
          onClick={handleOpenAddMenu}
          aria-expanded={isAddMenuOpen}
          aria-haspopup="menu"
          aria-label={`Add bubble to ${scopeLabel}`}
          className="inline-flex h-7 items-center gap-1 px-2.5 rounded-full text-[12px] font-medium text-[#93c5fd] bg-[#1e1f22] hover:bg-[#252830] border border-dashed border-[#2d81ff]/50 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Add Bubble</span>
          <ChevronRight aria-hidden="true" className="w-3 h-3 opacity-80" />
        </button>

        {hasArtistEdits && (
          <>
            <span className="inline-flex h-6 items-center px-2 rounded-full text-[10.5px] font-medium text-[#93c5fd] bg-[#2d81ff]/15 border border-[#2d81ff]/40 whitespace-nowrap shrink-0">
              Edited
            </span>
            <button
              type="button"
              onClick={onResetToAutoBubbles}
              title="Restore deterministic script auto-bubbles and clear custom bubble edits on this item"
              className="inline-flex h-7 items-center gap-1 px-2 rounded-full text-[11px] font-medium text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/35 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw aria-hidden="true" className="w-3 h-3" />
              <span>Reset to Script Auto-Bubbles</span>
            </button>
          </>
        )}
      </div>

      {/* Portaled Dark Tooltip Showing Prompt + Description on Hover/Focus */}
      {hoveredTooltip &&
        !isAddMenuOpen &&
        !editorState.isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              top: `${Math.min(
                window.innerHeight - 130,
                hoveredTooltip.rect.bottom + 6,
              )}px`,
              left: `${Math.max(
                EDGE_PAD,
                Math.min(hoveredTooltip.rect.left, window.innerWidth - 320),
              )}px`,
            }}
            className="fixed z-[9900] w-[308px] max-w-[calc(100vw-24px)] pointer-events-none bg-[#101014] border border-[#2a2c32] rounded-[6px] p-2.5 shadow-xl text-[11px] leading-snug space-y-1.5"
          >
            <div className="font-semibold text-slate-100 flex items-center justify-between gap-2">
              <span className="truncate">{hoveredTooltip.bubble.label}</span>
              <span className="font-mono text-[10px] text-[#60a5fa] shrink-0">
                {hoveredTooltip.bubble.authorityMode === 'lock_exact_prompt'
                  ? 'Locked Exact'
                  : hoveredTooltip.bubble.authorityMode === 'description_guides_ai'
                    ? 'Notes Guide'
                    : 'Blend Both'}
              </span>
            </div>
            <div className="text-slate-300">
              <span className="font-semibold text-[#93c5fd]">Prompt:</span>{' '}
              <span className="font-mono">{hoveredTooltip.bubble.promptClause}</span>
            </div>
            {hoveredTooltip.bubble.artistDescription && (
              <div className="text-slate-400">
                <span className="font-semibold text-slate-300">Description:</span>{' '}
                {hoveredTooltip.bubble.artistDescription}
              </div>
            )}
          </div>,
          document.body,
        )}

      {/* Portaled Cascading + Add Bubble Menu */}
      {isAddMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuPortalRef}
            role="menu"
            aria-label="Add Prompt Bubble Cascading Menu"
            data-testid="cascading-bubble-menu"
            style={{
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              width: `${MENU_WIDTH}px`,
            }}
            className="fixed z-[10000] bg-[#1e1f22] border border-[#2a2c32] rounded-[6px] shadow-2xl text-slate-100 text-[12.5px] select-none"
          >
            {/* Top Search + Scope Strip */}
            <div className="p-2 border-b border-[#2a2c32] space-y-1.5">
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setActiveCategoryKey(null);
                    setActiveFilmSubGroup(null);
                  }}
                  placeholder="Search bubbles, 24 films, presets…"
                  className="h-7 w-full pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500 bg-[#121316] border border-[#2a2c32] rounded-[4px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                />
              </div>

              {allowScopeSwitch && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>Target:</span>
                  <div className="inline-flex bg-[#121316] border border-[#2a2c32] rounded-full p-0.5">
                    <button
                      type="button"
                      onClick={() => setAddTargetScope('shot')}
                      className={`h-5 px-2 rounded-full text-[10.5px] font-medium ${
                        addTargetScope === 'shot'
                          ? 'bg-[#2d81ff] text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      This Shot
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddTargetScope('scene')}
                      className={`h-5 px-2 rounded-full text-[10.5px] font-medium ${
                        addTargetScope === 'scene'
                          ? 'bg-[#2d81ff] text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Whole Scene
                    </button>
                  </div>
                </div>
              )}
            </div>

            {searchQuery.trim().length > 0 ? (
              <div className="max-h-[300px] overflow-y-auto p-1 space-y-0.5">
                {searchMatches.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={() => handlePickPresetBubble(item)}
                    className="w-full text-left px-2.5 py-1.5 rounded-[4px] hover:bg-[#2d81ff]/20 flex flex-col gap-0.5"
                  >
                    <span className="text-xs font-medium text-slate-100 truncate">
                      {item.label}
                    </span>
                    <span className="text-[10.5px] text-slate-400 truncate">
                      {item.promptClause}
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    handleOpenCustomOther('wildcard_custom', 'Director Custom', searchQuery)
                  }
                  className="w-full text-left px-2.5 py-1.5 rounded-[4px] text-[#93c5fd] bg-[#2d81ff]/10 hover:bg-[#2d81ff]/25 font-medium text-xs"
                >
                  + Create Custom Bubble: &ldquo;{searchQuery.trim()}&rdquo;
                </button>
              </div>
            ) : (
              <div className="p-1 space-y-0.5 relative">
                {/* All 10 Categories */}
                {menuCategories.map((cat) => {
                  const isActive = activeCategoryKey === cat.id;
                  return (
                    <div
                      key={cat.id}
                      onMouseEnter={() => {
                        setActiveCategoryKey(cat.id);
                        setActiveFilmSubGroup(null);
                      }}
                      className="relative"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        aria-haspopup="menu"
                        aria-expanded={isActive}
                        onClick={() => {
                          setActiveCategoryKey(cat.id);
                          setActiveFilmSubGroup(null);
                        }}
                        className={`w-full px-2.5 py-1.5 rounded-[4px] flex items-center justify-between gap-2 text-left text-xs transition-colors ${
                          isActive
                            ? 'bg-[#2d81ff] text-white'
                            : 'text-slate-200 hover:bg-[#252830]'
                        }`}
                      >
                        <span className="truncate font-medium">{cat.label}</span>
                        <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                      </button>

                      {/* Flyout Submenu for Categories 01..10 */}
                      {isActive && (
                        <div
                          role="menu"
                          aria-label={`${cat.shortLabel} Submenu`}
                          style={{ width: `${FLYOUT_WIDTH}px` }}
                          className={`absolute top-0 ${flyoutSideClass} bg-[#1e1f22] border border-[#2a2c32] rounded-[6px] shadow-2xl p-1 max-h-[360px] overflow-y-visible z-[10001]`}
                        >
                          {cat.id === 'film_discipline' ? (
                            <div className="space-y-0.5">
                              {filmGroups.map((grp) => {
                                const grpOpen = activeFilmSubGroup === grp.label;
                                return (
                                  <div
                                    key={grp.label}
                                    onMouseEnter={() => setActiveFilmSubGroup(grp.label)}
                                    className="relative"
                                  >
                                    <button
                                      type="button"
                                      role="menuitem"
                                      aria-haspopup="menu"
                                      aria-expanded={grpOpen}
                                      onClick={() => setActiveFilmSubGroup(grp.label)}
                                      className={`w-full px-2.5 py-1.5 rounded-[4px] flex items-center justify-between gap-2 text-left text-xs ${
                                        grpOpen
                                          ? 'bg-[#2d81ff] text-white'
                                          : 'text-slate-200 hover:bg-[#252830]'
                                      }`}
                                    >
                                      <span className="truncate font-medium">{grp.label}</span>
                                      <ChevronRight
                                        aria-hidden="true"
                                        className="w-3.5 h-3.5 shrink-0"
                                      />
                                    </button>

                                    {/* Nested Flyout for each of the 3 Film Discipline Groups */}
                                    {grpOpen && activeFilmGroupSpec && (
                                      <div
                                        role="menu"
                                        aria-label={grp.label}
                                        style={{ width: `${FLYOUT_WIDTH}px` }}
                                        className={`absolute top-0 ${flyoutSideClass} bg-[#1e1f22] border border-[#2a2c32] rounded-[6px] shadow-2xl p-1 max-h-[340px] overflow-y-auto z-[10002]`}
                                      >
                                        {activeFilmGroupSpec.items.map((filmItem) => (
                                          <button
                                            key={filmItem.id}
                                            type="button"
                                            role="menuitem"
                                            title={filmItem.artistDescription}
                                            onClick={() => handlePickPresetBubble(filmItem)}
                                            className="w-full text-left px-2.5 py-1.5 rounded-[4px] hover:bg-[#2d81ff]/25 flex flex-col gap-0.5"
                                          >
                                            <span className="text-xs font-medium text-amber-200 truncate">
                                              {filmItem.label}
                                            </span>
                                            <span className="text-[10.5px] text-slate-400 truncate">
                                              {filmItem.artistDescription}
                                            </span>
                                          </button>
                                        ))}
                                        <div className="my-1 border-t border-[#2a2c32]" />
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() =>
                                            handleOpenCustomOther('film_discipline', grp.label)
                                          }
                                          className="w-full text-left px-2.5 py-1.5 rounded-[4px] text-[#93c5fd] hover:bg-[#2d81ff]/20 font-medium text-xs"
                                        >
                                          {CUSTOM_OTHER_OPTION_META.chipLabel}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                              <div className="my-1 border-t border-[#2a2c32]" />
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() =>
                                  handleOpenCustomOther('film_discipline', 'Custom Reference')
                                }
                                className="w-full text-left px-2.5 py-1.5 rounded-[4px] text-[#93c5fd] hover:bg-[#2d81ff]/20 font-medium text-xs"
                              >
                                {CUSTOM_OTHER_OPTION_META.chipLabel}
                              </button>
                            </div>
                          ) : (
                            <div className="max-h-[320px] overflow-y-auto space-y-0.5">
                              {activeCategoryItems.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  role="menuitem"
                                  title={item.artistDescription}
                                  onClick={() => handlePickPresetBubble(item)}
                                  className="w-full text-left px-2.5 py-1.5 rounded-[4px] hover:bg-[#2d81ff]/25 flex flex-col gap-0.5"
                                >
                                  <span className="text-xs font-medium text-slate-100 truncate">
                                    {item.label}
                                  </span>
                                  <span className="text-[10.5px] text-slate-400 truncate">
                                    {item.artistDescription}
                                  </span>
                                </button>
                              ))}
                              <div className="my-1 border-t border-[#2a2c32]" />
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() =>
                                  handleOpenCustomOther(cat.id, cat.subCategories[0])
                                }
                                className="w-full text-left px-2.5 py-1.5 rounded-[4px] text-[#93c5fd] hover:bg-[#2d81ff]/20 font-medium text-xs"
                              >
                                {CUSTOM_OTHER_OPTION_META.chipLabel}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                <div className="my-1 border-t border-[#2a2c32]" />

                {/* Saved Artist Presets Flyout */}
                <div
                  onMouseEnter={() => {
                    setActiveCategoryKey('SAVED_PRESETS');
                    setActiveFilmSubGroup(null);
                  }}
                  className="relative"
                >
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={activeCategoryKey === 'SAVED_PRESETS'}
                    onClick={() => {
                      setActiveCategoryKey('SAVED_PRESETS');
                      setActiveFilmSubGroup(null);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-[4px] flex items-center justify-between gap-2 text-left text-xs ${
                      activeCategoryKey === 'SAVED_PRESETS'
                        ? 'bg-[#2d81ff] text-white'
                        : 'text-slate-200 hover:bg-[#252830]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 truncate font-medium">
                      <Bookmark aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
                      <span>Saved Artist Presets ({customPresets.length})</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  </button>

                  {activeCategoryKey === 'SAVED_PRESETS' && (
                    <div
                      role="menu"
                      aria-label="Saved Artist Presets"
                      style={{ width: `${FLYOUT_WIDTH}px` }}
                      className={`absolute top-0 ${flyoutSideClass} bg-[#1e1f22] border border-[#2a2c32] rounded-[6px] shadow-2xl p-1 max-h-[280px] overflow-y-auto z-[10001]`}
                    >
                      {customPresets.length === 0 ? (
                        <div className="px-2.5 py-2 text-[11px] text-slate-400 leading-snug">
                          Click any bubble pill and hit &ldquo;Save to Menu Presets&rdquo; to pin it here.
                        </div>
                      ) : (
                        customPresets.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            role="menuitem"
                            onClick={() => handlePickPresetBubble(preset)}
                            className="w-full text-left px-2.5 py-1.5 rounded-[4px] hover:bg-[#2d81ff]/25 flex flex-col gap-0.5"
                          >
                            <span className="text-xs font-medium text-amber-200 truncate">
                              {preset.label}
                            </span>
                            <span className="text-[10.5px] text-slate-400 truncate">
                              {preset.promptClause}
                            </span>
                          </button>
                        ))
                      )}
                      <div className="my-1 border-t border-[#2a2c32]" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => handleOpenCustomOther('wildcard_custom', 'Director Custom')}
                        className="w-full text-left px-2.5 py-1.5 rounded-[4px] text-[#93c5fd] hover:bg-[#2d81ff]/20 font-medium text-xs"
                      >
                        {CUSTOM_OTHER_OPTION_META.chipLabel}
                      </button>
                    </div>
                  )}
                </div>

                {/* Mandatory Root-Level + Other / Custom... */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleOpenCustomOther('wildcard_custom', 'Director Custom')}
                  className="w-full px-2.5 py-1.5 rounded-[4px] text-left text-xs font-medium text-[#93c5fd] bg-[#2d81ff]/10 hover:bg-[#2d81ff]/25 transition-colors"
                >
                  {CUSTOM_OTHER_OPTION_META.chipLabel} (Wildcard)
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}

      {/* Portaled Bubble Editor Popover */}
      <BubbleEditorPopover
        isOpen={editorState.isOpen}
        bubble={editorState.bubble}
        isNewCustom={editorState.isNewCustom}
        defaultScope={editorState.isNewCustom ? addTargetScope : defaultScope}
        allowScopeSwitch={allowScopeSwitch}
        anchorRect={editorState.anchorRect}
        projectTitle={projectTitle}
        sceneContext={sceneContext}
        aiModelsEnabled={aiModelsEnabled}
        isSavedPreset={Boolean(
          editorState.bubble &&
            customPresets.some((p) => p.id === editorState.bubble!.id),
        )}
        onSavePreset={onSavePreset}
        onApply={(updated, chosenScope) => {
          onAddOrUpdateBubble(updated, chosenScope);
          setEditorState((prev) => ({ ...prev, isOpen: false }));
        }}
        onDelete={(bubbleId, chosenScope) => {
          onDeleteBubble(bubbleId, chosenScope);
          setEditorState((prev) => ({ ...prev, isOpen: false }));
        }}
        onClose={() => setEditorState((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
