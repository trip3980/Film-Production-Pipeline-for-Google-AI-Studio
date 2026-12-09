// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ShieldCheck, Sparkles, XCircle } from 'lucide-react';
import type { SceneRenderSafetyAudit } from '../services/renderSafetyAuditor';

export interface RenderSafetyStatusPillProps {
  audit: SceneRenderSafetyAudit;
  onOpenStressTestAudit: () => void;
}

export const RenderSafetyStatusPill: React.FC<RenderSafetyStatusPillProps> = ({
  audit,
  onOpenStressTestAudit,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const isDisciplined = audit.violations.length === 0;
  const hasBlockers = audit.hasBlockers;

  const pillColors = isDisciplined
    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
    : hasBlockers
      ? 'border-red-500/45 bg-red-500/12 text-red-300 hover:bg-red-500/20'
      : 'border-amber-500/40 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20';

  const statusEmoji = isDisciplined ? '🟢' : hasBlockers ? '🔴' : '🟡';
  const statusLabel = isDisciplined
    ? 'Flow & Previz Disciplined'
    : hasBlockers
      ? `Render-Safety Notice (${audit.violations.length})`
      : `Pacing / Ingredient Notice (${audit.violations.length})`;

  return (
    <div ref={containerRef} className="relative inline-flex items-center shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`Render-Safety Status: ${statusLabel}`}
        title="Inspect 7 Flow & Blender Render-Safety invariants for this scene or run 135-scene Stress-Test Audit"
        className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${pillColors}`}
      >
        <span aria-hidden="true" className="text-[11px] leading-none">
          {statusEmoji}
        </span>
        <span>{statusLabel}</span>
        <ChevronDown
          aria-hidden="true"
          className={`h-3 w-3 opacity-75 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Render-Safety Check Breakdown"
          className="absolute right-0 top-full z-40 mt-1.5 w-[340px] max-w-[calc(100vw-2rem)] rounded-[6px] border border-[#2a2c32] bg-[#1e1f22] p-3 text-left shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2a2c32]">
            <div className="flex items-center gap-1.5">
              <ShieldCheck
                aria-hidden="true"
                className={`h-4 w-4 ${isDisciplined ? 'text-emerald-400' : 'text-amber-300'}`}
              />
              <span className="text-[13px] font-semibold text-slate-100">
                {audit.sceneCode} Render-Safety
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {audit.safeShots}/{audit.totalShots} shots safe
            </span>
          </div>

          <ul className="mt-2 space-y-1.5" aria-label="Seven Render-Safety checks">
            {audit.ruleBreakdown.map((rule) => (
              <li
                key={rule.ruleId}
                className="flex items-start justify-between gap-2 text-[12px] leading-snug"
              >
                <div className="flex items-start gap-1.5 min-w-0">
                  {rule.passed ? (
                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400"
                    />
                  ) : hasBlockers ? (
                    <XCircle
                      aria-hidden="true"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400"
                    />
                  ) : (
                    <AlertTriangle
                      aria-hidden="true"
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"
                    />
                  )}
                  <span className="text-slate-200">{rule.label}</span>
                </div>
                <span
                  className={`font-mono text-[11px] shrink-0 ${
                    rule.passed ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {rule.summary}
                </span>
              </li>
            ))}
          </ul>

          {audit.violations.length > 0 && (
            <div className="mt-2.5 max-h-28 overflow-y-auto rounded border border-amber-500/25 bg-[#121316] p-2 space-y-1">
              {audit.violations.slice(0, 4).map((v, idx) => (
                <p key={`${v.shotId}-${v.ruleId}-${idx}`} className="text-[11px] text-amber-200">
                  {v.message}
                </p>
              ))}
              {audit.violations.length > 4 && (
                <p className="text-[11px] text-slate-400">
                  +{audit.violations.length - 4} more notice(s) in this scene
                </p>
              )}
            </div>
          )}

          <div className="mt-3 pt-2.5 border-t border-[#2a2c32]">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                onOpenStressTestAudit();
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-[5px] bg-[#2d81ff] hover:bg-[#1f6feb] px-3 py-1.5 text-[12px] font-medium text-white transition-colors"
            >
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Run 135-Scene Stress-Test Audit</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
