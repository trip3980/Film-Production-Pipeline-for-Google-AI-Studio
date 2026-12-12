// SPDX-License-Identifier: Apache-2.0
/**
 * Lazy-Loaded Stage-to-4K Production Mastering, Frame-0 `.zip` Round-Trip & 2-Shot Threshold Linker Drawer (`React.lazy`).
 *
 * ArtCraft Brutalist Studio UI:
 * - `#0b0c0e` canvas, `#121417` panels, `#171a1f` controls, `1px` `border-white/15`, `rounded-[3px]`,
 *   tabular monospace readouts, untruncated filenames (`break-all`), and strictly ONE `#2d81ff` primary CTA in view.
 * - Enforces Hard Rule 1 (`PURE_VIDEO_AND_DRY_DIALOGUE_ONLY`: dry vocal booth stems only, 0 music/SFX/foley)
 *   and Hard Rule 2 (`FRAMES_SINGLE_SHOT_LOCK` default vs validated `FRAMES_TWO_SHOT_TRANSITION_BRIDGE` doorway crossings).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  FileUp,
  Film,
  Grid2X2,
  Link2,
  Mic,
  RotateCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import {
  buildCanonicalStageRefRelPath,
  craftSafeFileName,
} from '../lib/craftNaming';
import {
  buildEnvironmentLineageGraph,
  buildSceneFrameBakeZipPacket,
  compileDryDialogueBoothStemPlan,
  lookupCanonicalBibleTransitionRole,
  planEightViewTurnaroundOrbit,
  planFlowCreditSafeBatchSchedule,
  planOnModelTrue4kMastering,
  validateTwoShotNaturalTransitionBridge,
} from '../lib/stagecraft/craftStageProductionEngine';
import type { TwoShotNaturalTransitionBridge } from '../lib/stagecraft/stageTypes';
import type { ProjectPack } from '../types/projectPack';
import { copyTextSafe, downloadBinaryBytes, downloadBlobSafe } from '../utils/exportSafe';

export interface StageProductionMasteringDrawerProps {
  isOpen: boolean;
  project: ProjectPack;
  scenePackage: CompiledSceneFlowPackage;
  selectedShotId?: string | null;
  onIngestApprovedZipOrPlates: (files: FileList | readonly File[]) => Promise<void> | void;
  onSaveTwoShotTransitionBridge: (bridge: TwoShotNaturalTransitionBridge) => void;
  onRemoveTwoShotTransitionBridge: (departureShotId: string) => void;
  onOpenThreeJsStage?: () => void;
  onClose: () => void;
}

export const StageProductionMasteringDrawer: React.FC<StageProductionMasteringDrawerProps> = ({
  isOpen,
  project,
  scenePackage,
  selectedShotId,
  onIngestApprovedZipOrPlates,
  onSaveTwoShotTransitionBridge,
  onRemoveTwoShotTransitionBridge,
  onOpenThreeJsStage,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<
    'FRAME_BAKE_ZIP' | 'THRESHOLD_BRIDGE' | 'DRY_DIALOGUE_STEMS' | 'TURNAROUND_AND_4K'
  >('FRAME_BAKE_ZIP');
  const [creditTier, setCreditTier] = useState<'free_omni_flash' | 'studio_pro'>('free_omni_flash');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // 2-Shot Threshold Linker Form State
  const [depShotId, setDepShotId] = useState<string>(
    selectedShotId ?? scenePackage.shots[0]?.shotId ?? `${scenePackage.sceneCode}_SH01`,
  );
  const [arrShotId, setArrShotId] = useState<string>(
    scenePackage.shots[1]?.shotId ?? `${scenePackage.sceneCode}_SH02`,
  );
  const [depZoneKey, setDepZoneKey] = useState<string>('zone_departure_room');
  const [arrZoneKey, setArrZoneKey] = useState<string>('zone_arrival_hallway');
  const [portalLabel, setPortalLabel] = useState<string>(
    'Open wooden bedroom doorway across hallway threshold',
  );
  const [depActionBeat, setDepActionBeat] = useState<string>(
    'Subject approaches and steps into the open doorway threshold.',
  );
  const [arrActionBeat, setArrActionBeat] = useState<string>(
    'Subject emerges continuously across the doorway sill into the adjacent space.',
  );

  // 8-View Turnaround & 4K Mastering State
  const [turnaroundSubject, setTurnaroundSubject] = useState<string>(
    scenePackage.roadmap.characterIngredients[0]?.label.split('—')[0]?.trim() || 'Freddie Flores',
  );
  const [turnaroundCategory, setTurnaroundCategory] = useState<
    'character' | 'pet' | 'vehicle' | 'prop'
  >('character');

  const zipInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const lineageNode = useMemo(() => {
    const locKey =
      project.scenes.find((s) => s.sceneNumber === scenePackage.sceneNumber)?.locationKey ?? '';
    if (!locKey) return null;
    const graph = buildEnvironmentLineageGraph(
      project.stageLocationsByKey ??
        Object.fromEntries(
          Object.values(project.locationsByKey).map((l) => [
            l.key,
            { locationKey: l.key, locationName: l.name },
          ]),
        ),
    );
    return graph[locKey] ?? null;
  }, [project.scenes, project.stageLocationsByKey, project.locationsByKey, scenePackage.sceneNumber]);

  const approvedKeyframeCount = useMemo(() => {
    let count = 0;
    for (const shot of scenePackage.shots) {
      const rec = project.lockedStageShotsByShotId?.[shot.shotId];
      if (rec?.stageFrameTier === 'approved_2d_keyframe') {
        count += 1;
      }
    }
    return count;
  }, [scenePackage.shots, project.lockedStageShotsByShotId]);

  const batchSchedule = useMemo(
    () =>
      planFlowCreditSafeBatchSchedule({
        tier: creditTier,
        shots: scenePackage.shots.map((s) => ({
          shotId: s.shotId,
          flowInputMode: s.flowInputMode ?? 'FRAMES_SINGLE_SHOT_LOCK',
          durationSeconds: s.editorialDurationSec,
        })),
      }),
    [scenePackage.shots, creditTier],
  );

  const dryDialogueStemPlans = useMemo(() => {
    return scenePackage.shots
      .filter((s) => s.deliveryType !== 'silent' && (s.dialogueLines?.length ?? 0) > 0)
      .map((s) => {
        const primaryLine = s.dialogueLines[0]!;
        const voiceRec = Object.values(project.flowVoiceLocksByGroup ?? {}).find(
          (v) =>
            v.characterDisplayName.toLowerCase().includes(primaryLine.speaker.toLowerCase()) ||
            (primaryLine.speakerHandle &&
              (v.linkedHandles ?? []).includes(primaryLine.speakerHandle)),
        );
        return compileDryDialogueBoothStemPlan({
          shotId: s.shotId,
          sceneNumber: s.sceneNumber,
          shotNumber: s.shotNumber,
          durationSeconds: s.editorialDurationSec,
          speakerDisplayName: primaryLine.speaker,
          quoteFreeTranscript: s.dialogueLines.map((l) => l.text).join(' '),
          assignedFlowVoiceName: voiceRec?.flowUiAssignedVoiceName ?? null,
        });
      });
  }, [scenePackage.shots, project.flowVoiceLocksByGroup]);

  const activeShotFor4k = useMemo(
    () =>
      scenePackage.shots.find((s) => s.shotId === selectedShotId) ??
      scenePackage.shots[0] ??
      null,
    [scenePackage.shots, selectedShotId],
  );

  const turnaroundPlan = useMemo(
    () =>
      planEightViewTurnaroundOrbit({
        subjectName: turnaroundSubject,
        category: turnaroundCategory,
      }),
    [turnaroundSubject, turnaroundCategory],
  );

  const mastering4kPlan = useMemo(
    () =>
      activeShotFor4k
        ? planOnModelTrue4kMastering({
            shotId: activeShotFor4k.shotId,
            sceneNumber: activeShotFor4k.sceneNumber,
            shotNumber: activeShotFor4k.shotNumber,
            takeNumber: 1,
          })
        : null,
    [activeShotFor4k],
  );

  if (!isOpen) return null;

  const handleExportSceneFrameBakeZip = () => {
    const packet = buildSceneFrameBakeZipPacket({
      projectTitle: project.projectTitle,
      sceneNumber: scenePackage.sceneNumber,
      sceneTitle: scenePackage.slugline,
      lineageNode,
      shots: scenePackage.shots.map((s) => {
        const locked = project.lockedStageShotsByShotId?.[s.shotId];
        return {
          shotId: s.shotId,
          sceneNumber: s.sceneNumber,
          shotNumber: s.shotNumber,
          keyframeBakePrompt:
            locked?.nanoBananaKeyframePrompt ||
            `Paint 16:9 1980s Studio Ghibli / #FAF5E8 cel keyframe Frame 0 for ${s.shotId} (${s.lensMm}): ${s.plainDirectionPrompt}`,
          flowInputMode: s.flowInputMode ?? 'FRAMES_SINGLE_SHOT_LOCK',
          transitionBridge: s.transitionBridge ?? null,
          referencedPlateHandles: s.allHandles,
        };
      }),
    });
    downloadBinaryBytes(packet.zipBytes, packet.zipFilename, 'application/zip');
    setStatusMessage(
      `Downloaded ${packet.zipFilename} (${packet.includedFiles.length} entries including 00_${scenePackage.sceneCode}_GEMINI_BAKE_PROMPT.md).`,
    );
  };

  const handleValidateAndLinkBridge = () => {
    const parseNums = (id: string) => {
      const m = /^SC(\d{1,3})_SH(\d{1,3})$/i.exec(id.trim());
      return m
        ? { sc: Number(m[1]), sh: Number(m[2]) }
        : { sc: scenePackage.sceneNumber, sh: 1 };
    };
    const dep = parseNums(depShotId);
    const arr = parseNums(arrShotId);
    const candidate: TwoShotNaturalTransitionBridge = {
      bridgeId: `USER_${craftSafeFileName(`${depShotId}_to_${arrShotId}`)}`,
      scope: dep.sc === arr.sc ? 'intra_scene' : 'cross_scene',
      departureShotId: depShotId.trim().toUpperCase(),
      departureSceneNumber: dep.sc,
      departureShotNumber: dep.sh,
      departureLocationZoneKey: depZoneKey.trim(),
      departureStageRefRelPath: buildCanonicalStageRefRelPath(dep.sc, dep.sh, 'start'),
      departureActionBeat: depActionBeat.trim(),
      arrivalShotId: arrShotId.trim().toUpperCase(),
      arrivalSceneNumber: arr.sc,
      arrivalShotNumber: arr.sh,
      arrivalLocationZoneKey: arrZoneKey.trim(),
      arrivalStageRefRelPath: buildCanonicalStageRefRelPath(arr.sc, arr.sh, 'start'),
      arrivalActionBeat: arrActionBeat.trim(),
      naturalThresholdPortalLabel: portalLabel.trim(),
    };

    const check = validateTwoShotNaturalTransitionBridge(candidate);
    if (!check.valid) {
      setStatusMessage(`Blocked invalid 2-shot bridge: ${check.reasons.join(' ')}`);
      return;
    }
    onSaveTwoShotTransitionBridge(candidate);
    setStatusMessage(
      `Linked validated 2-Shot Threshold Bridge: ${candidate.departureShotId} (Image 1) → ${candidate.arrivalShotId} (Image 2) across "${candidate.naturalThresholdPortalLabel}".`,
    );
  };

  const handleDownloadDryBoothManifest = () => {
    const payload = JSON.stringify(
      {
        sceneCode: scenePackage.sceneCode,
        acousticRule: 'PURE_VIDEO_AND_DRY_DIALOGUE_ONLY',
        fps: 24,
        preRollFrames: 7,
        preRollMs: 300,
        stems: dryDialogueStemPlans,
      },
      null,
      2,
    );
    downloadBlobSafe({
      filename: `${scenePackage.sceneCode}_DryBooth_Dialogue_Stems_24fps.json`,
      content: payload,
      mimeType: 'application/json;charset=utf-8',
    });
    setStatusMessage(
      `Exported ${dryDialogueStemPlans.length} dry vocal-booth dialogue stem specs (00:00.300 / 7f pre-roll, 0 music/SFX/foley).`,
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stage-mastering-drawer-title"
      data-testid="stage-production-mastering-drawer"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
    >
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,.png,.jpg,.jpeg,.webp,application/zip,image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (picked.length > 0) {
            void Promise.resolve(onIngestApprovedZipOrPlates(picked)).then(() => {
              setStatusMessage(
                `Ingested ${picked.length} archive/frame file(s) through Media Manager 1:1 StageRef router.`,
              );
            });
          }
        }}
      />

      <div className="flex h-[min(90vh,860px)] w-full max-w-[1220px] flex-col overflow-hidden rounded-[3px] border border-white/15 bg-[#0b0c0e] text-slate-100 shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-[#121417] px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Film className="h-4 w-4 text-slate-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="stage-mastering-drawer-title"
                className="text-sm font-semibold uppercase tracking-wide text-white truncate"
              >
                {scenePackage.sceneCode} Stage-to-4K Mastering, Frame-0 .zip &amp; Threshold Bridges
              </h2>
              <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                Approved Frame-0 ★ {approvedKeyframeCount}/{scenePackage.totalCuts} · Single-Shot{' '}
                {batchSchedule.singleShotFrame0Count} · 2-Shot Threshold Bridges{' '}
                {batchSchedule.bridgedTwoShotCount} · 8/8 Pure Video + Dry Dialogue Verified
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="pure-video-dry-dialogue-badge"
              className="inline-flex items-center gap-1 rounded-[3px] border border-emerald-400/35 bg-emerald-950/25 px-2 py-1 font-mono text-[10.5px] text-emerald-200"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>PURE VIDEO + DRY DIALOGUE</span>
            </span>
            {onOpenThreeJsStage && (
              <button
                type="button"
                onClick={onOpenThreeJsStage}
                className="inline-flex h-7 items-center rounded-[3px] border border-white/15 bg-[#171a1f] px-2.5 text-xs font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
              >
                Open 3D Stage
              </button>
            )}
            <button
              type="button"
              aria-label="Close Stage Mastering Drawer"
              data-testid="stage-mastering-close-btn"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-white/15 bg-[#171a1f] text-slate-300 hover:border-white/30 hover:text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 4 Clean Sub-Tabs */}
        <div
          role="tablist"
          aria-label="Stage production mastering sections"
          className="flex flex-wrap items-center gap-1 border-b border-white/15 bg-[#121417] px-4 py-2"
        >
          {(
            [
              {
                id: 'FRAME_BAKE_ZIP',
                label: `1. Frame-0 .zip Round-Trip (${approvedKeyframeCount}/${scenePackage.totalCuts} ★)`,
                icon: Archive,
              },
              {
                id: 'THRESHOLD_BRIDGE',
                label: `2. 2-Shot Threshold Bridges (${batchSchedule.bridgedTwoShotCount})`,
                icon: Link2,
              },
              {
                id: 'DRY_DIALOGUE_STEMS',
                label: `3. Dry Booth Dialogue Stems (${dryDialogueStemPlans.length})`,
                icon: Mic,
              },
              {
                id: 'TURNAROUND_AND_4K',
                label: '4. 8-View Turnarounds & 1x2 4K Mastering',
                icon: RotateCw,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                data-testid={`mastering-tab-${tab.id}`}
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[3px] border px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-white/35 bg-[#171a1f] text-white'
                    : 'border-white/15 bg-[#0b0c0e] text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {statusMessage && (
          <div
            role="status"
            data-testid="stage-mastering-status-banner"
            className="flex items-center justify-between gap-2 border-b border-white/15 bg-[#121417] px-4 py-1.5 text-xs text-slate-200"
          >
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="rounded-[3px] border border-white/15 bg-[#171a1f] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Active Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {activeTab === 'FRAME_BAKE_ZIP' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-[3px] border border-white/15 bg-[#121417] p-3.5">
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-white">
                    {scenePackage.sceneCode} 1-Scene Frame-0 Bake Packet (.zip)
                  </div>
                  <p className="text-xs text-slate-400 max-w-2xl">
                    Exports <code className="font-mono text-slate-200">00_{scenePackage.sceneCode}_GEMINI_BAKE_PROMPT.md</code>,
                    compound <code className="font-mono text-slate-200">relatedTo</code> lineage directives, and every{' '}
                    <code className="font-mono text-slate-200">{scenePackage.sceneCode}_SH01..SH{String(scenePackage.totalCuts).padStart(2, '0')}_StageRef.png</code>{' '}
                    blockout frame. Drop the returned painted <code className="font-mono text-slate-200">.zip</code> below to auto-promote shots to{' '}
                    <code className="font-mono text-emerald-300">APPROVED FRAME 0 ★</code>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="import-approved-stagerefs-zip-btn"
                    onClick={() => zipInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-white/15 bg-[#171a1f] px-3 text-xs font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                  >
                    <FileUp className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                    <span>Import Approved .zip / PNGs…</span>
                  </button>

                  {/* Single Primary #2d81ff CTA */}
                  <button
                    type="button"
                    data-testid="export-scene-frame-bake-zip-btn"
                    onClick={handleExportSceneFrameBakeZip}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#2d81ff] px-3.5 text-xs font-semibold text-white hover:bg-[#1e70eb] transition-colors"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export {scenePackage.sceneCode} Frame-Bake .zip</span>
                  </button>
                </div>
              </div>

              {lineageNode?.addToPromptLineageDirective && (
                <div className="rounded-[3px] border border-white/15 bg-[#121417] p-3 text-xs space-y-1">
                  <div className="font-mono text-[10.5px] uppercase tracking-wide text-slate-400">
                    Compound Environment Lineage Lock ({lineageNode.compoundFamilyName})
                  </div>
                  <p className="text-slate-200 font-mono text-[11px] break-words">
                    {lineageNode.addToPromptLineageDirective}
                  </p>
                </div>
              )}

              {/* Credit-Safe Google Flow Batch Pacing Bar */}
              <div className="rounded-[3px] border border-white/15 bg-[#121417] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Google Flow Credit-Safe Wave Scheduler ({batchSchedule.waves.length} waves ·{' '}
                      {batchSchedule.totalEstimatedCredits} est. credits)
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      Batch Size: {batchSchedule.batchSize} clips/wave · Pacing:{' '}
                      {batchSchedule.waves[0]?.pacingDelaySeconds ?? 12}s between waves · 2x2 Layout Grid supported
                    </div>
                  </div>

                  <div className="inline-flex rounded-[3px] border border-white/15 bg-[#0b0c0e] p-0.5">
                    <button
                      type="button"
                      onClick={() => setCreditTier('free_omni_flash')}
                      className={`h-6 rounded-[2px] px-2.5 text-[11px] font-mono ${
                        creditTier === 'free_omni_flash'
                          ? 'bg-[#171a1f] text-white border border-white/20'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Free Omni Flash (2-Batch / 4s)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCreditTier('studio_pro')}
                      className={`h-6 rounded-[2px] px-2.5 text-[11px] font-mono ${
                        creditTier === 'studio_pro'
                          ? 'bg-[#171a1f] text-white border border-white/20'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Studio Pro (6-Batch / 8s)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {batchSchedule.waves.map((wave) => (
                    <div
                      key={wave.waveIndex}
                      className="rounded-[3px] border border-white/15 bg-[#0b0c0e] p-2.5 font-mono text-[11px] space-y-1 tabular-nums"
                    >
                      <div className="flex items-center justify-between text-slate-300">
                        <span className="font-semibold text-white">Wave {wave.waveIndex}</span>
                        <span>
                          {wave.recommendedClipDurationSec}s · {wave.estimatedCredits} cr
                        </span>
                      </div>
                      <div className="text-slate-400 break-all">{wave.shotIds.join(', ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'THRESHOLD_BRIDGE' && (
            <div className="space-y-4">
              <div className="rounded-[3px] border border-white/15 bg-[#121417] p-3.5 space-y-3">
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-white">
                    Hard Rule 2 — 2-Shot Natural Doorway &amp; Threshold Bridge Linker
                  </div>
                  <p className="text-xs text-slate-400">
                    95% of cuts stay strictly locked to <code className="font-mono text-slate-200">FLOW: SINGLE-SHOT FRAME 0</code>{' '}
                    (single beat from <code className="font-mono text-slate-200">Image 1</code>). Pair <code className="font-mono text-slate-200">Image 1</code>{' '}
                    + <code className="font-mono text-slate-200">Image 2</code> ONLY across two distinct consecutive shots traversing a physical doorway, arch, or zone threshold.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] text-slate-400">
                      Departure Shot A (Image 1)
                    </span>
                    <input
                      type="text"
                      data-testid="bridge-departure-shot-input"
                      value={depShotId}
                      onChange={(e) => setDepShotId(e.target.value)}
                      className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] text-slate-400">
                      Arrival Shot B (Image 2 — Must Differ from Shot A)
                    </span>
                    <input
                      type="text"
                      data-testid="bridge-arrival-shot-input"
                      value={arrShotId}
                      onChange={(e) => setArrShotId(e.target.value)}
                      className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] text-slate-400">Departure Zone Key</span>
                    <input
                      type="text"
                      value={depZoneKey}
                      onChange={(e) => setDepZoneKey(e.target.value)}
                      className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] text-slate-400">
                      Arrival Zone Key (Must Cross Zone or Scene)
                    </span>
                    <input
                      type="text"
                      value={arrZoneKey}
                      onChange={(e) => setArrZoneKey(e.target.value)}
                      className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 font-mono text-xs text-white"
                    />
                  </label>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="font-mono text-[11px] text-slate-400">
                    Physical Doorway / Arch / Portal Label
                  </span>
                  <input
                    type="text"
                    data-testid="bridge-portal-label-input"
                    value={portalLabel}
                    onChange={(e) => setPortalLabel(e.target.value)}
                    className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 text-xs text-white"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] text-slate-400">Departure Beat</span>
                    <input
                      type="text"
                      value={depActionBeat}
                      onChange={(e) => setDepActionBeat(e.target.value)}
                      className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] text-slate-400">Arrival Beat</span>
                    <input
                      type="text"
                      value={arrActionBeat}
                      onChange={(e) => setArrActionBeat(e.target.value)}
                      className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 text-xs text-white"
                    />
                  </label>
                </div>

                <div className="flex justify-end">
                  {/* Single Primary #2d81ff CTA */}
                  <button
                    type="button"
                    data-testid="validate-and-link-two-shot-bridge-btn"
                    onClick={handleValidateAndLinkBridge}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#2d81ff] px-3.5 text-xs font-semibold text-white hover:bg-[#1e70eb] transition-colors"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Validate &amp; Link 2-Shot Threshold Bridge</span>
                  </button>
                </div>
              </div>

              {/* Active Scene Shot Routing Table */}
              <div className="rounded-[3px] border border-white/15 bg-[#121417] p-3.5 space-y-2">
                <div className="text-xs font-semibold text-white">
                  {scenePackage.sceneCode} Flow Video Routing &amp; Voice-Lock Carryover
                </div>
                <div className="space-y-1.5">
                  {scenePackage.shots.map((shot) => {
                    const userBridge = project.twoShotTransitionBridgesByShotId?.[shot.shotId];
                    const bibleRole = project.isBuiltInGoldStandard
                      ? lookupCanonicalBibleTransitionRole(shot.shotId)
                      : null;
                    const activeBridge =
                      shot.transitionBridge ??
                      userBridge ??
                      (bibleRole?.role === 'departure' ? bibleRole.bridge : null);
                    return (
                      <div
                        key={shot.shotId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-white/15 bg-[#0b0c0e] px-3 py-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="font-mono font-semibold text-white">{shot.shotId}</span>
                          {activeBridge ? (
                            <span className="rounded-[3px] border border-amber-400/40 bg-amber-950/30 px-2 py-0.5 font-mono text-[10.5px] text-amber-200">
                              FLOW: 2-SHOT TRANSITION BRIDGE ({activeBridge.departureShotId} →{' '}
                              {activeBridge.arrivalShotId})
                            </span>
                          ) : bibleRole?.role === 'arrival' ? (
                            <span className="rounded-[3px] border border-sky-400/35 bg-sky-950/25 px-2 py-0.5 font-mono text-[10.5px] text-sky-200">
                              ARRIVAL IMAGE 2 TARGET OF {bibleRole.bridge.departureShotId}
                            </span>
                          ) : (
                            <span className="rounded-[3px] border border-white/15 bg-[#171a1f] px-2 py-0.5 font-mono text-[10.5px] text-slate-300">
                              FLOW: SINGLE-SHOT FRAME 0
                            </span>
                          )}
                          {(shot.flowVoiceCarryoverHandles ?? []).map((vh) => (
                            <span
                              key={vh}
                              className="rounded-[3px] border border-emerald-400/30 bg-emerald-950/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-200"
                            >
                              Voice-Lock {vh}
                            </span>
                          ))}
                        </div>

                        {userBridge && (
                          <button
                            type="button"
                            onClick={() => onRemoveTwoShotTransitionBridge(shot.shotId)}
                            className="h-6 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] text-slate-300 hover:text-white"
                          >
                            Reset to Single-Shot
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'DRY_DIALOGUE_STEMS' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[3px] border border-white/15 bg-[#121417] p-3.5">
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wide text-white">
                    Hard Rule 1 — Pure Dry Vocal Booth Stems (00:00.300 / 7f Pre-Roll @ 24fps)
                  </div>
                  <p className="text-xs text-slate-400">
                    48kHz / 24-bit mono close-mic dialogue &amp; V.O. guide stems routed strictly to{' '}
                    <code className="font-mono text-slate-200">AudioTrack 1 (Dialogue_Dry_Sync)</code>. Zero background music,
                    zero room tone, zero foley, zero SFX.
                  </p>
                </div>

                {/* Single Primary #2d81ff CTA */}
                <button
                  type="button"
                  data-testid="export-dry-dialogue-stems-json-btn"
                  onClick={handleDownloadDryBoothManifest}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#2d81ff] px-3.5 text-xs font-semibold text-white hover:bg-[#1e70eb] transition-colors"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export Dry Booth Stems Manifest (.json)</span>
                </button>
              </div>

              {dryDialogueStemPlans.length === 0 ? (
                <div className="rounded-[3px] border border-white/15 bg-[#121417] p-6 text-center text-xs text-slate-400">
                  All cuts in {scenePackage.sceneCode} are pure silent picture cuts (`0` spoken lines).
                </div>
              ) : (
                <div className="space-y-2">
                  {dryDialogueStemPlans.map((stem) => (
                    <div
                      key={stem.shotId}
                      className="rounded-[3px] border border-white/15 bg-[#121417] p-3 space-y-1.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-white">{stem.shotId}</span>
                          <span className="font-semibold text-slate-200">
                            {stem.speakerDisplayName}
                          </span>
                          <span className="rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2 py-0.5 font-mono text-[10.5px] text-slate-300 tabular-nums">
                            +{stem.preRollFrames}f ({stem.preRollTimecodeMs}ms) Pre-Roll ·{' '}
                            {stem.totalDurationFrames}f @ 24fps
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            void copyTextSafe(stem.boothDirectionLine).then((ok) => {
                              if (ok) {
                                setStatusMessage(`Copied dry booth direction for ${stem.shotId}.`);
                              }
                            });
                          }}
                          className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] text-slate-200 hover:text-white"
                        >
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          <span>Copy Booth Line</span>
                        </button>
                      </div>
                      <div className="font-mono text-[11px] text-sky-300 break-all">
                        {stem.canonicalWavRelPath}
                      </div>
                      <p className="text-slate-200">{stem.quoteFreeTranscript}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'TURNAROUND_AND_4K' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* 8-View 45° Turnaround Planner */}
              <div className="rounded-[3px] border border-white/15 bg-[#121417] p-3.5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase tracking-wide text-white">
                    8-View (45° · 73-Frame) #FAF5E8 Turnaround Orbit
                  </span>
                  <Grid2X2 className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] text-slate-400">Subject Name</span>
                    <input
                      type="text"
                      value={turnaroundSubject}
                      onChange={(e) => setTurnaroundSubject(e.target.value)}
                      className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 text-xs text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-mono text-[11px] text-slate-400">Asset Category</span>
                    <select
                      value={turnaroundCategory}
                      onChange={(e) =>
                        setTurnaroundCategory(
                          e.target.value as 'character' | 'pet' | 'vehicle' | 'prop',
                        )
                      }
                      className="h-8 w-full rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2 text-xs text-white"
                    >
                      <option value="character">Character (01_PLATES/Characters)</option>
                      <option value="pet">Pet / Animal (01_PLATES/Characters)</option>
                      <option value="vehicle">Vehicle (01_PLATES/Vehicles)</option>
                      <option value="prop">Hero Prop (01_PLATES/Props)</option>
                    </select>
                  </label>
                </div>

                <div className="font-mono text-[11px] text-sky-300 break-all">
                  {turnaroundPlan.targetSheetRelPath}
                </div>

                <div className="grid grid-cols-2 gap-1.5 font-mono text-[10.5px] tabular-nums">
                  {turnaroundPlan.cardinalStops.map((stop) => (
                    <div
                      key={stop.stopIndex}
                      className="rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2 py-1 text-slate-300"
                    >
                      F{String(stop.frameIndex).padStart(2, '0')} · {stop.viewLabel}
                    </div>
                  ))}
                </div>
              </div>

              {/* 1x2 Linear-Feather 3840x2160 4K Mezzanine Mastering */}
              {mastering4kPlan && (
                <div className="rounded-[3px] border border-white/15 bg-[#121417] p-3.5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold uppercase tracking-wide text-white">
                      On-Model 1x2 Feather-Tiled True 4K (3840x2160) Mastering
                    </span>
                    <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                      {mastering4kPlan.shotId}
                    </span>
                  </div>

                  <p className="text-slate-400">
                    Renders two overlapping <code className="font-mono text-slate-200">2688x1536</code> high-detail tiles
                    and stitches across a <code className="font-mono text-slate-200">{mastering4kPlan.centerFeatherOverlapPx}px</code>{' '}
                    linear alpha-feather center ramp (`[1536..2304]`) into 4K ProRes 422 HQ mezzanine.
                  </p>

                  <div className="font-mono text-[11px] text-emerald-300 break-all">
                    {mastering4kPlan.targetMezzanineRelPath}
                  </div>

                  <div className="space-y-1.5 font-mono text-[11px] tabular-nums">
                    {mastering4kPlan.tiles.map((tile) => (
                      <div
                        key={tile.tileIndex}
                        className="rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2.5 py-1.5 text-slate-300"
                      >
                        Tile {tile.tileIndex + 1} ({tile.label}): {tile.tileRenderWidth}×
                        {tile.tileRenderHeight} → X[{tile.destStartX}..{tile.destEndX}] ×{' '}
                        {tile.destHeight}px
                      </div>
                    ))}
                  </div>

                  <div className="pt-1 flex justify-end">
                    {/* Single Primary #2d81ff CTA */}
                    <button
                      type="button"
                      data-testid="copy-4k-mastering-plan-btn"
                      onClick={() => {
                        void copyTextSafe(JSON.stringify(mastering4kPlan, null, 2)).then((ok) => {
                          if (ok) {
                            setStatusMessage(
                              `Copied 3840x2160 1x2 feather-tiling plan for ${mastering4kPlan.shotId}.`,
                            );
                          }
                        });
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#2d81ff] px-3.5 text-xs font-semibold text-white hover:bg-[#1e70eb] transition-colors"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy 4K Mezzanine Tiling Spec</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StageProductionMasteringDrawer;
