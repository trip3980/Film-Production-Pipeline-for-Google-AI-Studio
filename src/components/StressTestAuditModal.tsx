// SPDX-License-Identifier: Apache-2.0
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Play,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { FlowGenerationMode } from '../lib/googleFlowCompiler';
import {
  type ProjectStressTestAuditReport,
  runProjectStressTestAuditAsync,
} from '../services/renderSafetyAuditor';
import type { ProjectPack } from '../types/projectPack';

export interface StressTestAuditModalProps {
  isOpen: boolean;
  project: ProjectPack;
  flowMode: FlowGenerationMode;
  onClose: () => void;
  onJumpToScene: (sceneNumber: number) => void;
}

export const StressTestAuditModal: React.FC<StressTestAuditModalProps> = ({
  isOpen,
  project,
  flowMode,
  onClose,
  onJumpToScene,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState({
    completedScenes: 0,
    totalScenes: project.scenes.length,
    percent: 0,
  });
  const [report, setReport] = useState<ProjectStressTestAuditReport | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const startAudit = useCallback(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsRunning(true);
    setRunError(null);
    setReport(null);
    setProgress({
      completedScenes: 0,
      totalScenes: project.scenes.length,
      percent: 0,
    });

    void runProjectStressTestAuditAsync(project, flowMode, {
      chunkSize: 15,
      signal: controller.signal,
      onProgress: (p) => {
        if (!controller.signal.aborted) {
          setProgress(p);
        }
      },
    })
      .then((res) => {
        if (!controller.signal.aborted && !res.aborted) {
          setReport(res);
          setIsRunning(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setRunError(err instanceof Error ? err.message : 'Stress-test audit failed.');
          setIsRunning(false);
        }
      });
  }, [project, flowMode]);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      return;
    }
    startAudit();
    return () => {
      abortRef.current?.abort();
    };
  }, [isOpen, startAudit]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="135-Scene Stress-Test Audit"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[6px] border border-[#2a2c32] bg-[#101014] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#2a2c32] bg-[#16171d] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-[#2d81ff]" />
            <div className="min-w-0">
              <h2 className="truncate text-[14px] font-semibold text-white">
                {project.scenes.length}-Scene Render-Safety Stress-Test Audit
              </h2>
              <p className="truncate text-[12px] text-slate-400">
                {project.projectTitle} · 15-scene non-blocking async slices · Flow 2D + Blender/Higgsfield 3D
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={startAudit}
              disabled={isRunning}
              className="inline-flex h-7 items-center gap-1.5 rounded-[4px] border border-[#2a2c32] bg-[#1e1f22] px-2.5 text-[12px] font-medium text-slate-200 hover:bg-[#272930] disabled:opacity-50"
            >
              {isRunning ? (
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-[#2d81ff]" />
              ) : (
                <Play aria-hidden="true" className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span>{isRunning ? 'Scanning…' : 'Re-run Audit'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Stress-Test Audit modal"
              className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] border border-[#2a2c32] bg-[#1e1f22] text-slate-300 hover:bg-[#272930] hover:text-white"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {runError && (
            <div className="rounded-[6px] border border-red-500/40 bg-red-500/10 px-3 py-2 text-[13px] text-red-200">
              {runError}
            </div>
          )}

          {/* Async Progress Bar */}
          {isRunning && (
            <div className="rounded-[6px] border border-[#2a2c32] bg-[#121316] p-4 space-y-2">
              <div className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 text-slate-200">
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-[#2d81ff]" />
                  Auditing 15-scene idle slices…
                </span>
                <span className="font-mono text-[12px] text-[#2d81ff] tabular-nums">
                  {progress.completedScenes} / {progress.totalScenes} scenes ({progress.percent}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#1e1f22]">
                <div
                  className="h-full bg-[#2d81ff] transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {report && (
            <>
              {/* Headline Banner */}
              <div
                className={`flex items-center justify-between gap-3 rounded-[6px] border px-3.5 py-2.5 ${
                  report.totalViolations === 0
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : report.blockerCount > 0
                      ? 'border-red-500/40 bg-red-500/10 text-red-200'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                }`}
              >
                <div className="flex items-center gap-2">
                  {report.totalViolations === 0 ? (
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-300" />
                  )}
                  <span className="text-[13px] font-medium">
                    {report.totalViolations === 0
                      ? `All ${report.syncedScenesCount} / ${report.totalScenesCount} scenes passed all 7 Render-Safety invariants in ${report.elapsedMs}ms.`
                      : `Detected ${report.totalViolations} Render-Safety issue(s) across ${report.sceneViolationDetails.length} scene(s).`}
                  </span>
                </div>
                <span className="font-mono text-[11px] opacity-85 shrink-0">
                  {report.flowMode}
                </span>
              </div>

              {/* 5 Summary Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div className="rounded-[6px] border border-[#2a2c32] bg-[#121316] p-2.5">
                  <div className="text-[11px] text-slate-400">Scenes Synced</div>
                  <div className="mt-0.5 font-mono text-[14px] font-semibold text-white tabular-nums">
                    {report.syncedScenesCount} / {report.totalScenesCount}
                  </div>
                </div>
                <div className="rounded-[6px] border border-[#2a2c32] bg-[#121316] p-2.5">
                  <div className="text-[11px] text-slate-400">Flow 2D Clips</div>
                  <div className="mt-0.5 font-mono text-[14px] font-semibold text-white tabular-nums">
                    {report.totalFlowClips}
                  </div>
                </div>
                <div className="rounded-[6px] border border-[#2a2c32] bg-[#121316] p-2.5">
                  <div className="text-[11px] text-slate-400">Blender + Higgsfield</div>
                  <div className="mt-0.5 font-mono text-[14px] font-semibold text-white tabular-nums">
                    {report.totalBlenderClips}
                  </div>
                </div>
                <div className="rounded-[6px] border border-[#2a2c32] bg-[#121316] p-2.5">
                  <div className="text-[11px] text-slate-400">Custom Presets</div>
                  <div className="mt-0.5 font-mono text-[14px] font-semibold text-white tabular-nums">
                    {report.customArtistPresetsCount}
                  </div>
                </div>
                <div className="rounded-[6px] border border-[#2a2c32] bg-[#121316] p-2.5">
                  <div className="text-[11px] text-slate-400">Violations</div>
                  <div
                    className={`mt-0.5 font-mono text-[14px] font-semibold tabular-nums ${
                      report.totalViolations === 0 ? 'text-emerald-400' : 'text-amber-300'
                    }`}
                  >
                    {report.totalViolations}
                  </div>
                </div>
              </div>

              {/* 7-Rule Verification Matrix */}
              <div className="rounded-[6px] border border-[#2a2c32] bg-[#121316] p-3">
                <h3 className="text-[12px] font-semibold text-slate-300 mb-2">
                  7 Render-Safety Invariants
                </h3>
                <div className="divide-y divide-[#22242a]">
                  {report.ruleBreakdown.map((rule) => (
                    <div
                      key={rule.ruleId}
                      className="flex items-center justify-between gap-3 py-1.5 text-[12px]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {rule.passed ? (
                          <CheckCircle2
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                          />
                        ) : (
                          <XCircle
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 text-red-400"
                          />
                        )}
                        <span className="truncate text-slate-200">{rule.label}</span>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          rule.passed ? 'text-emerald-400' : 'text-amber-300'
                        }`}
                      >
                        {rule.summary}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Scene Violation Drilldown (only if violations > 0) */}
              {report.sceneViolationDetails.length > 0 && (
                <div className="rounded-[6px] border border-[#2a2c32] bg-[#121316] p-3 space-y-2">
                  <h3 className="text-[12px] font-semibold text-amber-200">
                    Scenes Requiring Attention ({report.sceneViolationDetails.length})
                  </h3>
                  <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
                    {report.sceneViolationDetails.map((sceneAudit) => (
                      <div
                        key={sceneAudit.sceneCode}
                        className="rounded-[5px] border border-[#2a2c32] bg-[#16171d] p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[12px] font-semibold text-white">
                            {sceneAudit.sceneCode} · {sceneAudit.violations.length} issue(s)
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToScene(sceneAudit.sceneNumber);
                              onClose();
                            }}
                            className="rounded-[4px] border border-[#2a2c32] bg-[#1e1f22] px-2 py-0.5 text-[11px] text-[#66a3ff] hover:bg-[#272930]"
                          >
                            Jump to {sceneAudit.sceneCode}
                          </button>
                        </div>
                        <ul className="space-y-0.5 text-[11px] text-slate-300">
                          {sceneAudit.violations.map((v, i) => (
                            <li key={`${v.shotId}-${i}`}>• {v.message}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
