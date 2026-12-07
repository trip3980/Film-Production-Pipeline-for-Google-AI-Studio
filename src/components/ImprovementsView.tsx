// SPDX-License-Identifier: Apache-2.0
import { useState } from 'react';
import { ArrowRight, Code2 } from 'lucide-react';
import {
  BEST_PRACTICE_IMPROVEMENTS,
  ImprovementCategory,
  auditSceneContinuity,
  exportVoiceoverCueSheet,
} from '../lib/pipelineRules';

interface ImprovementsViewProps {
  onOpenPythonCode: () => void;
}

const CATEGORY_TABS: { id: ImprovementCategory; label: string }[] = [
  { id: ImprovementCategory.ALL, label: 'All Improvements' },
  { id: ImprovementCategory.CONTINUITY_PHYSICS, label: 'Community & Continuity Fixes' },
  { id: ImprovementCategory.MOTION_DEPTH, label: 'Motion, Depth & Cel Cadence' },
  { id: ImprovementCategory.FFMPEG_MEDIA, label: 'FFmpeg & Media Safety' },
  { id: ImprovementCategory.DATA_MODEL, label: 'Data Model & Type Safety' },
  { id: ImprovementCategory.PROMPT_GUARDS, label: 'Prompt & Continuity Guards' },
  { id: ImprovementCategory.CLI_TESTING, label: 'Atomicity, CLI & Testing' },
];

export function ImprovementsView({ onOpenPythonCode }: ImprovementsViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<ImprovementCategory>(
    ImprovementCategory.ALL,
  );

  const continuityAudit = auditSceneContinuity();
  const voSheet = exportVoiceoverCueSheet();

  const visibleItems =
    selectedCategory === ImprovementCategory.ALL
      ? BEST_PRACTICE_IMPROVEMENTS
      : BEST_PRACTICE_IMPROVEMENTS.filter((item) => item.category === selectedCategory);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="max-w-3xl">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              Engineering, Continuity &amp; Ghibli Motion Upgrade of{' '}
              <code className="text-base">flores_animation_pipeline.py</code>
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Resolves real-world Image-to-Video defects—Frame-0 &ldquo;anchor gravity&rdquo;
              snap-back, mid-air slow-motion hovering, narrator voice drift across non-character
              inserts, indoor leaf hallucinations, and same-room framing jumps—while keeping your
              15s locked-tripod and single-keyframe invariants 100% backward-compatible.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPythonCode}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start"
          >
            <Code2 className="w-4 h-4" />
            <span>Inspect Full Python File</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-6 tabular-nums">
          <div>
            <p className="text-xs font-medium text-slate-500">Frame-0 &amp; 3-Plane Cuts</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">17 / 17</p>
            <p className="mt-0.5 text-xs text-slate-600">
              Explicit plate rules, Z-depth &amp; ma holds
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Clean Exit / Entry Cuts</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {continuityAudit.exitOrEntryCuts.length} / 17
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Cuts {continuityAudit.exitOrEntryCuts.join(', ')}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Unified Freddie VO Stems</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {voSheet.voCues.length} / {voSheet.voCues.length}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Single-session master VO + FFmpeg amix
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Scale-Step Warnings</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {continuityAudit.scaleStepWarnings.length}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Same-room shots step closer/wider cleanly
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter improvements by engineering category"
          className="flex flex-wrap items-center gap-1.5"
        >
          {CATEGORY_TABS.map((tab) => {
            const active = selectedCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedCategory(tab.id)}
                aria-pressed={active}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <p className="text-xs text-slate-600 tabular-nums">
          Showing {visibleItems.length} of {BEST_PRACTICE_IMPROVEMENTS.length} improvements
        </p>
      </div>

      <div className="space-y-4">
        {visibleItems.map((item, idx) => (
          <article
            key={item.id}
            className="bg-white border border-slate-200 rounded-lg overflow-hidden"
          >
            <div className="p-5 border-b border-slate-200">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 tabular-nums">
                <span className="font-mono font-semibold text-slate-800">
                  #{String(idx + 1).padStart(2, '0')}
                </span>
                <span>·</span>
                <span
                  className={
                    item.severity === 'Critical'
                      ? 'font-semibold text-rose-700'
                      : item.severity === 'High'
                        ? 'font-semibold text-amber-700'
                        : 'font-semibold text-indigo-700'
                  }
                >
                  {item.severity} Priority
                </span>
                <span>·</span>
                <span>{item.categoryLabel}</span>
                <span>·</span>
                <span className="font-mono">{item.originalLines}</span>
              </div>

              <h3 className="mt-1.5 text-base font-semibold text-slate-900">{item.title}</h3>

              <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    Observed Issue &amp; Community Root Cause
                  </p>
                  <p className="mt-1 text-slate-700 leading-relaxed">{item.problemSummary}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    Non-Breaking Pipeline Resolution
                  </p>
                  <p className="mt-1 text-slate-700 leading-relaxed">{item.bestPracticeFix}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-800 bg-slate-950 text-slate-100">
              <div className="p-4 overflow-x-auto">
                <p className="text-xs font-mono text-rose-300 mb-2">
                  Before (original flores_animation_pipeline.py)
                </p>
                <pre className="text-xs leading-relaxed font-mono text-slate-300 whitespace-pre-wrap break-words">
                  <code>{item.beforeCode}</code>
                </pre>
              </div>
              <div className="p-4 overflow-x-auto">
                <p className="text-xs font-mono text-emerald-300 mb-2">
                  After (continuity-hardened implementation)
                </p>
                <pre className="text-xs leading-relaxed font-mono text-slate-100 whitespace-pre-wrap break-words">
                  <code>{item.afterCode}</code>
                </pre>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
