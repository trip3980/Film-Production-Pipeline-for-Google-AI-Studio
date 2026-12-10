// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, FileText, X } from 'lucide-react';
import type { InlineTextRun } from '../lib/scriptcraft/scriptDoc';
import {
  formatPaginatedScenePreviewAsText,
  type LaidOutScriptItem,
  type PaginatedScenePreview,
} from '../lib/scriptcraft/scriptLayout';
import { copyTextSafe } from '../utils/exportSafe';

export interface SceneScriptPreviewPaneProps {
  preview: PaginatedScenePreview;
  showNotes: boolean;
  hideMenuBar?: boolean;
  hasPrevScene?: boolean;
  hasNextScene?: boolean;
  onSelectPrevScene?: () => void;
  onSelectNextScene?: () => void;
  onSwitchRailTab?: (tab: 'script_preview' | 'inspector') => void;
  onToggleShowNotes: () => void;
  onClose: () => void;
}

function renderInlineRuns(runs: readonly InlineTextRun[], uppercase = false): React.ReactNode {
  return runs.map((run, idx) => {
    const content = uppercase ? run.text.toUpperCase() : run.text;
    const cls = [
      run.bold ? 'font-bold' : '',
      run.italic ? 'italic' : '',
      run.underline ? 'underline underline-offset-2' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return cls ? (
      <span key={idx} className={cls}>
        {content}
      </span>
    ) : (
      <React.Fragment key={idx}>{content}</React.Fragment>
    );
  });
}

function renderWrappedLinesWithRuns(item: LaidOutScriptItem, uppercase = false): React.ReactNode {
  if (item.runs.length > 0) {
    return <span>{renderInlineRuns(item.runs, uppercase)}</span>;
  }
  const joined = item.lines.join(' ');
  return <span>{uppercase ? joined.toUpperCase() : joined}</span>;
}

export const SceneScriptPreviewPane: React.FC<SceneScriptPreviewPaneProps> = ({
  preview,
  showNotes,
  hideMenuBar = false,
  hasPrevScene = false,
  hasNextScene = false,
  onSelectPrevScene,
  onSelectNextScene,
  onSwitchRailTab,
  onToggleShowNotes,
  onClose,
}) => {
  const [copiedSides, setCopiedSides] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setCopiedSides(false);
  }, [preview.sceneNumber, showNotes]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopySides = async () => {
    const formatted = formatPaginatedScenePreviewAsText(preview);
    const ok = await copyTextSafe(formatted);
    if (!ok) return;
    setCopiedSides(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopiedSides(false);
    }, 1500);
  };

  return (
    <aside
      data-testid="scene-script-preview-pane"
      aria-label={`${preview.sceneCode} Scene ${preview.sceneNumber} Script Preview`}
      className={`w-full lg:w-[440px] xl:w-[480px] shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--st-border)] bg-[var(--st-panel)] flex flex-col lg:sticky ${
        hideMenuBar
          ? 'lg:top-0 lg:h-screen'
          : 'lg:top-[var(--st-chrome-h)] lg:h-[calc(100vh-var(--st-chrome-h))]'
      }`}
    >
      {/* Right-Docked Rail Compact Switcher + Header Bar */}
      {onSwitchRailTab && (
        <div
          role="tablist"
          aria-label="Right panel view"
          className="grid grid-cols-2 gap-1 px-3 py-1.5 border-b border-[var(--st-border)] bg-[#0b0c0e] shrink-0"
        >
          <button
            type="button"
            role="tab"
            data-testid="right-rail-tab-script-preview"
            aria-selected="true"
            onClick={() => onSwitchRailTab('script_preview')}
            className="h-6 rounded-[3px] border border-white/20 bg-[#171a1f] px-2 text-[11px] font-medium text-white whitespace-nowrap"
          >
            Script Preview
          </button>
          <button
            type="button"
            role="tab"
            data-testid="right-rail-tab-inspector"
            aria-selected="false"
            onClick={() => onSwitchRailTab('inspector')}
            className="h-6 rounded-[3px] px-2 text-[11px] font-medium text-slate-400 hover:text-white transition-colors whitespace-nowrap"
          >
            Shot Inspector
          </button>
        </div>
      )}

      <div className="px-3.5 py-2.5 border-b border-[var(--st-border)] bg-[#121417] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 flex items-center gap-2">
          <FileText className="h-3.5 w-3.5 text-slate-300 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-white">
              <span className="font-mono">{preview.sceneCode}</span>
              <span className="text-slate-500"> · </span>
              <span>Scene {preview.sceneNumber} Script Preview</span>
            </div>
            <div
              data-testid="script-preview-metrics-badge"
              className="font-mono text-[11px] text-slate-400 tabular-nums"
            >
              p. {preview.startPage} · {preview.eighthsLabel}
              {preview.pageCount > 1 ? ` · ${preview.pageCount} pages` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(onSelectPrevScene || onSelectNextScene) && (
            <div className="inline-flex items-center rounded-[3px] border border-[var(--st-border)] bg-[#0b0c0e]">
              <button
                type="button"
                data-testid="script-preview-prev-scene-btn"
                aria-label="Previous scene script preview"
                title="Previous scene"
                disabled={!hasPrevScene}
                onClick={onSelectPrevScene}
                className="inline-flex h-7 w-6 items-center justify-center text-slate-400 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span aria-hidden="true" className="h-3.5 w-px bg-white/10" />
              <button
                type="button"
                data-testid="script-preview-next-scene-btn"
                aria-label="Next scene script preview"
                title="Next scene"
                disabled={!hasNextScene}
                onClick={onSelectNextScene}
                className="inline-flex h-7 w-6 items-center justify-center text-slate-400 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="copy-script-sides-btn"
            aria-label="Copy formatted single-scene script sides"
            title="Copy formatted script sides"
            onClick={() => void handleCopySides()}
            className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#0b0c0e] px-2 text-[11px] font-medium text-slate-300 hover:border-white/25 hover:text-white transition-colors whitespace-nowrap"
          >
            {copiedSides ? (
              <>
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                <span className="text-emerald-200">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>Copy Sides</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="script-preview-notes-toggle"
            aria-pressed={showNotes}
            onClick={onToggleShowNotes}
            className={`inline-flex h-7 items-center rounded-[3px] border px-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
              showNotes
                ? 'border-white/30 bg-[#171a1f] text-white'
                : 'border-[var(--st-border)] bg-[#0b0c0e] text-slate-300 hover:border-white/25 hover:text-white'
            }`}
          >
            {showNotes ? 'Hide Notes' : 'Notes'}
          </button>

          <button
            type="button"
            data-testid="close-script-preview-btn"
            aria-label="Close script preview"
            title="Close preview (Esc)"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-[var(--st-border)] bg-[#0b0c0e] text-slate-400 hover:border-white/25 hover:text-white transition-colors"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Single-Scene US Letter Page Stack */}
      <div
        data-testid="script-preview-scroll-body"
        className="flex-1 overflow-y-auto p-3.5 space-y-4 bg-[#0b0c0e]"
      >
        {preview.pages.map((page) => (
          <section
            key={`sc-${preview.sceneNumber}-pg-${page.pageNumber}`}
            data-testid={`script-preview-page-${page.pageNumber}`}
            aria-label={`Scene ${preview.sceneNumber}, Page ${page.pageNumber}`}
            className="rounded-[3px] border border-white/15 bg-[#121417] shadow-lg overflow-hidden"
          >
            {/* US Letter Page Header Strip (10 cpi / 6 lpi page ruler marker) */}
            <div className="flex items-center justify-between px-4 py-1.5 border-b border-white/[0.08] bg-[#171a1f] font-mono text-[10.5px] text-slate-400 tabular-nums">
              <span>{preview.sceneCode} ONLY</span>
              <span>{page.pageNumber}.</span>
            </div>

            {/* Formatted Courier Prime 12pt Screenplay Sheet */}
            <div
              className="px-5 py-5 text-[12.5px] leading-[1.35] text-slate-100 select-text"
              style={{ fontFamily: 'var(--font-screenplay)' }}
            >
              {page.items.map((item, idx) => {
                const topPad =
                  idx === 0 || item.spaceBeforeLines === 0
                    ? ''
                    : item.spaceBeforeLines >= 2
                      ? 'mt-4'
                      : 'mt-2.5';

                if (item.type === 'scene_heading') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="scene_heading"
                      className={`${topPad} font-bold uppercase tracking-[0.01em] text-white break-words`}
                    >
                      {renderWrappedLinesWithRuns(item, true)}
                    </div>
                  );
                }

                if (item.type === 'shot') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="shot"
                      className={`${topPad} font-bold uppercase text-slate-100 break-words`}
                    >
                      {renderWrappedLinesWithRuns(item, true)}
                    </div>
                  );
                }

                if (item.type === 'action') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="action"
                      className={`${topPad} text-slate-200 break-words`}
                    >
                      {renderWrappedLinesWithRuns(item)}
                    </div>
                  );
                }

                if (item.type === 'character') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="character"
                      className={`${topPad} pl-[26%] pr-[10%] font-bold uppercase text-amber-100 break-words`}
                    >
                      {renderWrappedLinesWithRuns(item, true)}
                    </div>
                  );
                }

                if (item.type === 'parenthetical') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="parenthetical"
                      className="pl-[19%] pr-[22%] text-slate-300 break-words"
                    >
                      {renderWrappedLinesWithRuns(item)}
                    </div>
                  );
                }

                if (item.type === 'dialogue') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="dialogue"
                      className="pl-[12%] pr-[12%] text-slate-50 break-words"
                    >
                      {renderWrappedLinesWithRuns(item)}
                    </div>
                  );
                }

                if (item.type === 'more_marker') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="more_marker"
                      className="mt-1 pl-[26%] pr-[10%] text-slate-400"
                    >
                      (MORE)
                    </div>
                  );
                }

                if (item.type === 'transition') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="transition"
                      className={`${topPad} text-right uppercase text-slate-300 break-words`}
                    >
                      {renderWrappedLinesWithRuns(item, true)}
                    </div>
                  );
                }

                if (item.type === 'dual_dialogue' && item.dualLeft && item.dualRight) {
                  return (
                    <div
                      key={item.id}
                      data-script-element="dual_dialogue"
                      className={`${topPad} grid grid-cols-2 gap-4`}
                    >
                      {[item.dualLeft, item.dualRight].map((col, colIdx) => (
                        <div key={`${item.id}-col-${colIdx}`} className="min-w-0 space-y-0.5">
                          <div className="pl-[14%] font-bold uppercase text-amber-100 break-words">
                            {col.character}
                          </div>
                          {col.blocks.map((block, bIdx) => (
                            <div
                              key={`${item.id}-col-${colIdx}-b-${bIdx}`}
                              className={
                                block.kind === 'parenthetical'
                                  ? 'pl-[8%] text-slate-300 break-words'
                                  : 'text-slate-50 break-words'
                              }
                            >
                              {block.runs.length > 0
                                ? renderInlineRuns(block.runs)
                                : block.lines.join(' ')}
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  );
                }

                if (item.type === 'note') {
                  return (
                    <div
                      key={item.id}
                      data-script-element="note"
                      className={`${topPad} rounded-[3px] border border-white/15 bg-[#171a1f] px-2.5 py-1.5 text-[11.5px] italic text-slate-300 break-words`}
                    >
                      [[{item.lines.join(' ')}]]
                    </div>
                  );
                }

                return null;
              })}
            </div>

            {/* Footer line count ruler */}
            <div className="flex items-center justify-between px-4 py-1.5 border-t border-white/[0.06] bg-[#171a1f]/70 font-mono text-[10px] text-slate-500 tabular-nums">
              <span>US Letter · 12pt Courier Prime · 10 cpi / 6 lpi</span>
              <span>{page.lineCount} / 54 lines</span>
            </div>
          </section>
        ))}
      </div>
    </aside>
  );
};
