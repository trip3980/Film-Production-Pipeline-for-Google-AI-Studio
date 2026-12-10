// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronRight,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BubbleAuthorityMode,
  BubbleCategoryId,
  PromptBubble,
} from '../../types/promptBubbles';
import { BUBBLE_CATEGORIES_META } from '../../services/bubbleCatalog';
import { polishBubbleDescriptionWithGemini } from '../../services/dualPromptCompiler';

export type BubbleEditScope = 'shot' | 'scene';

export interface BubbleAnchorRect {
  top: number;
  left: number;
  bottom: number;
  right: number;
  width: number;
  height: number;
}

export interface BubbleEditorPopoverProps {
  isOpen: boolean;
  bubble: PromptBubble | null;
  isNewCustom?: boolean;
  defaultScope: BubbleEditScope;
  allowScopeSwitch?: boolean;
  anchorRect: BubbleAnchorRect | null;
  projectTitle: string;
  sceneContext: string;
  aiModelsEnabled: boolean;
  isSavedPreset?: boolean;
  onSavePreset: (bubble: PromptBubble) => void;
  onApply: (updated: PromptBubble, scope: BubbleEditScope) => void;
  onDelete?: (bubbleId: string, scope: BubbleEditScope) => void;
  onClose: () => void;
}

const POPOVER_WIDTH = 376;
const VIEWPORT_PADDING = 12;

export const BubbleEditorPopover: React.FC<BubbleEditorPopoverProps> = ({
  isOpen,
  bubble,
  isNewCustom = false,
  defaultScope,
  allowScopeSwitch = true,
  anchorRect,
  projectTitle,
  sceneContext,
  aiModelsEnabled,
  isSavedPreset = false,
  onSavePreset,
  onApply,
  onDelete,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const polishAbortRef = useRef<AbortController | null>(null);
  const [title, setTitle] = useState<string>('');
  const [promptClause, setPromptClause] = useState<string>('');
  const [artistDescription, setArtistDescription] = useState<string>('');
  const [blenderClause, setBlenderClause] = useState<string>('');
  const [authorityMode, setAuthorityMode] = useState<BubbleAuthorityMode>('blend_both');
  const [isContinuityLock, setIsContinuityLock] = useState<boolean>(false);
  const [scope, setScope] = useState<BubbleEditScope>(defaultScope);
  const [show3dNote, setShow3dNote] = useState<boolean>(false);
  const [isPolishing, setIsPolishing] = useState<boolean>(false);
  const [polishNotice, setPolishNotice] = useState<string | null>(null);
  const [presetSaved, setPresetSaved] = useState<boolean>(isSavedPreset);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 80,
    left: 80,
  });

  useEffect(() => {
    return () => {
      polishAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    polishAbortRef.current?.abort();
    polishAbortRef.current = null;
    setIsPolishing(false);
    if (!isOpen || !bubble) return;
    setTitle(bubble.customTitle ?? bubble.label);
    setPromptClause(bubble.promptClause);
    setArtistDescription(bubble.artistDescription);
    setBlenderClause(bubble.blenderClause ?? '');
    setAuthorityMode(bubble.authorityMode ?? 'blend_both');
    setIsContinuityLock(Boolean(bubble.isNegativeOrContinuityLock));
    setScope(defaultScope);
    setShow3dNote(Boolean(bubble.blenderClause && bubble.isCustomOther));
    setPolishNotice(null);
    setPresetSaved(isSavedPreset);
  }, [isOpen, bubble, defaultScope, isSavedPreset]);

  useLayoutEffect(() => {
    if (!isOpen || !anchorRect || typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const panelH = popoverRef.current?.offsetHeight ?? 470;
    const width = Math.min(POPOVER_WIDTH, vw - VIEWPORT_PADDING * 2);

    const clampedLeft = Math.max(
      VIEWPORT_PADDING,
      Math.min(anchorRect.left, vw - width - VIEWPORT_PADDING),
    );
    const fitsBelow = anchorRect.bottom + 8 + panelH <= vh - VIEWPORT_PADDING;
    const rawTop = fitsBelow
      ? anchorRect.bottom + 8
      : Math.max(VIEWPORT_PADDING, anchorRect.top - panelH - 8);
    const clampedTop = Math.max(
      VIEWPORT_PADDING,
      Math.min(rawTop, vh - Math.min(panelH, vh - VIEWPORT_PADDING * 2) - VIEWPORT_PADDING),
    );
    setCoords({ top: clampedTop, left: clampedLeft });
  }, [isOpen, anchorRect, show3dNote, polishNotice]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !bubble || typeof document === 'undefined') {
    return null;
  }

  const categoryMeta = BUBBLE_CATEGORIES_META.find(
    (c) => c.id === (bubble.category as BubbleCategoryId),
  );

  const buildEditedBubble = (): PromptBubble => {
    const cleanTitle = title.trim() || bubble.label;
    return {
      ...bubble,
      label: cleanTitle,
      customTitle: bubble.isCustomOther ? cleanTitle : bubble.customTitle,
      promptClause: promptClause.trim() || bubble.promptClause,
      artistDescription: artistDescription.trim(),
      blenderClause: blenderClause.trim() || undefined,
      authorityMode,
      isNegativeOrContinuityLock: isContinuityLock,
    };
  };

  const handleGeminiPolish = async () => {
    polishAbortRef.current?.abort();
    const controller = new AbortController();
    polishAbortRef.current = controller;
    setIsPolishing(true);
    setPolishNotice(null);
    try {
      const result = await polishBubbleDescriptionWithGemini({
        bubble: buildEditedBubble(),
        projectTitle,
        sceneContext,
        aiModelsEnabled,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setPromptClause(result.bubble.promptClause);
      setArtistDescription(result.bubble.artistDescription);
      if (result.bubble.blenderClause) {
        setBlenderClause(result.bubble.blenderClause);
      }
      setPolishNotice(result.message);
    } finally {
      if (polishAbortRef.current === controller) {
        polishAbortRef.current = null;
        setIsPolishing(false);
      }
    }
  };

  const handleSavePreset = () => {
    const nextBubble = buildEditedBubble();
    onSavePreset(nextBubble);
    setPresetSaved(true);
    setPolishNotice('Saved to Menu Presets for 1-click reuse.');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply(buildEditedBubble(), scope);
  };

  const portalContent = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Edit prompt bubble ${bubble.label}`}
      data-testid="bubble-editor-popover"
      style={{ top: `${coords.top}px`, left: `${coords.left}px`, width: `${POPOVER_WIDTH}px` }}
      className="fixed z-[10010] max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] overflow-y-auto bg-[#1a1d24] border border-[var(--st-border)] rounded-[4px] shadow-2xl text-slate-100 font-sans"
    >
      <form onSubmit={handleSubmit} className="p-4 space-y-3">
        {/* Popover Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[var(--st-border)] pb-2.5">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-400 truncate">
              {categoryMeta?.shortLabel ?? 'Prompt Bubble'}
              {bubble.subCategory ? ` · ${bubble.subCategory}` : ''}
            </div>
            <h3 className="text-[13px] font-semibold text-slate-100 truncate">
              {isNewCustom ? 'Other / Custom Bubble' : bubble.label}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bubble editor"
            className="inline-flex h-6 w-6 items-center justify-center rounded-[3px] text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X aria-hidden="true" className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Chip Title */}
        <div className="space-y-1">
          <label
            htmlFor="bubble-editor-title"
            className="block text-[12px] font-medium text-slate-300"
          >
            Label
          </label>
          <input
            id="bubble-editor-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Short artist note label…"
            className="h-7 w-full px-2.5 text-xs text-slate-100 bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
          />
        </div>

        {/* Field 1: Prompt Clause */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="bubble-editor-prompt"
              className="block text-[12px] font-medium text-slate-300"
            >
              Prompt Clause
            </label>
            {authorityMode === 'lock_exact_prompt' && (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                <Lock aria-hidden="true" className="w-3 h-3" />
                Exact words locked
              </span>
            )}
          </div>
          <textarea
            id="bubble-editor-prompt"
            rows={2}
            value={promptClause}
            onChange={(e) => setPromptClause(e.target.value)}
            placeholder="Exact visual phrase or @Handle token sent to the prompt…"
            className="w-full px-2.5 py-1.5 text-xs font-mono leading-relaxed text-slate-100 bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
          />
        </div>

        {/* Field 2: Plain-English Artist Description */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="bubble-editor-description"
              className="block text-[12px] font-medium text-slate-300"
            >
              Artist Description
            </label>
            <button
              type="button"
              disabled={isPolishing}
              onClick={() => void handleGeminiPolish()}
              className="inline-flex h-6 items-center gap-1 px-2 text-[11px] font-medium text-slate-200 bg-[#14161b] hover:bg-white/10 border border-[var(--st-border)] disabled:opacity-50 rounded-[3px] transition-colors whitespace-nowrap shrink-0"
            >
              <Sparkles aria-hidden="true" className="w-3 h-3 text-[#60a5fa]" />
              <span>{isPolishing ? 'Polishing…' : 'Polish Notes with AI'}</span>
            </button>
          </div>
          <textarea
            id="bubble-editor-description"
            rows={3}
            value={artistDescription}
            onChange={(e) => setArtistDescription(e.target.value)}
            placeholder="Plain-English notes on look, motion, lighting, or continuity…"
            className="w-full px-2.5 py-1.5 text-xs leading-relaxed text-slate-100 bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
          />
          {polishNotice && (
            <p className="text-[11px] text-amber-300/95 leading-snug">{polishNotice}</p>
          )}
        </div>

        {/* 3-Way Plain Filmmaker Language Authority Toggle */}
        <div className="space-y-1">
          <span className="block text-[12px] font-medium text-slate-300">
            How to combine prompt &amp; notes
          </span>
          <div
            role="group"
            aria-label="Prompt authority mode"
            className="grid grid-cols-3 gap-1 bg-[#0d0e11] border border-[var(--st-border)] p-0.5 rounded-[3px]"
          >
            {(
              [
                { id: 'blend_both', label: 'Use Prompt + Notes' },
                { id: 'lock_exact_prompt', label: 'Keep My Exact Words' },
                { id: 'description_guides_ai', label: 'Polish Notes with AI' },
              ] as const
            ).map((opt) => {
              const active = authorityMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAuthorityMode(opt.id)}
                  className={`h-7 px-1.5 text-[11px] font-medium rounded-[2px] transition-colors whitespace-nowrap truncate ${
                    active
                      ? 'bg-[#252a36] text-white border border-white/15'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Continuity Lock + Collapsible Custom 3D / Blender Note */}
        <div className="space-y-2 pt-0.5">
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isContinuityLock}
              onChange={(e) => setIsContinuityLock(e.target.checked)}
              className="w-3.5 h-3.5 rounded-[2px] border-[var(--st-border)] bg-[#0d0e11] text-[#2d81ff] focus:ring-[#2d81ff]"
            />
            <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400" />
            <span>Continuity lock</span>
          </label>

          <div>
            <button
              type="button"
              onClick={() => setShow3dNote((v) => !v)}
              aria-expanded={show3dNote}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-200 transition-colors"
            >
              {show3dNote ? (
                <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight aria-hidden="true" className="w-3.5 h-3.5" />
              )}
              <span>3D Blender previz note (optional)</span>
            </button>

            {show3dNote && (
              <div className="mt-1.5">
                <label htmlFor="bubble-editor-blender" className="sr-only">
                  3D Blender previz note
                </label>
                <textarea
                  id="bubble-editor-blender"
                  rows={2}
                  value={blenderClause}
                  onChange={(e) => setBlenderClause(e.target.value)}
                  placeholder="Low-poly greybox room, rig socket, or camera tracking note…"
                  className="w-full px-2.5 py-1.5 text-xs font-mono leading-relaxed text-slate-100 bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                />
              </div>
            )}
          </div>
        </div>

        {/* Scope Switch + Save Preset Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--st-border)] pt-2.5">
          {allowScopeSwitch ? (
            <div
              role="group"
              aria-label="Apply edit scope"
              className="inline-flex items-center bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px] p-0.5"
            >
              <button
                type="button"
                onClick={() => setScope('shot')}
                className={`h-6 px-2.5 text-[11px] font-medium rounded-[2px] transition-colors whitespace-nowrap ${
                  scope === 'shot'
                    ? 'bg-[#252a36] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                This Shot
              </button>
              <button
                type="button"
                onClick={() => setScope('scene')}
                className={`h-6 px-2.5 text-[11px] font-medium rounded-[2px] transition-colors whitespace-nowrap ${
                  scope === 'scene'
                    ? 'bg-[#252a36] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Whole Scene
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-slate-400">Applies to whole scene</span>
          )}

          <button
            type="button"
            onClick={handleSavePreset}
            className={`inline-flex h-7 items-center gap-1 px-2 text-[11px] font-medium rounded-[3px] border transition-colors whitespace-nowrap ${
              presetSaved
                ? 'text-amber-200 bg-amber-500/15 border-amber-400/40'
                : 'text-slate-300 bg-[#14161b] border-[var(--st-border)] hover:text-white hover:bg-white/10'
            }`}
          >
            {presetSaved ? (
              <BookmarkCheck aria-hidden="true" className="w-3.5 h-3.5" />
            ) : (
              <Bookmark aria-hidden="true" className="w-3.5 h-3.5" />
            )}
            <span>{presetSaved ? 'Saved Preset' : 'Save to Menu Presets'}</span>
          </button>
        </div>

        {/* Footer Buttons — Strictly ONE primary #2d81ff button */}
        <div className="flex items-center justify-between gap-2 pt-1">
          {!isNewCustom && onDelete ? (
            <button
              type="button"
              onClick={() => onDelete(bubble.id, scope)}
              className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-rose-300 bg-[#14161b] hover:bg-rose-950/60 border border-[var(--st-border)] hover:border-rose-500/40 rounded-[3px] transition-colors whitespace-nowrap"
            >
              <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Remove</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 text-xs font-medium text-slate-300 hover:text-white bg-[#14161b] hover:bg-white/10 border border-[var(--st-border)] rounded-[3px] transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-7 px-3.5 text-xs font-medium text-white bg-[#2d81ff] hover:bg-[#3b8bff] rounded-[3px] transition-colors whitespace-nowrap"
            >
              {isNewCustom ? 'Add Custom Note' : 'Apply'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );

  return createPortal(portalContent, document.body);
};
