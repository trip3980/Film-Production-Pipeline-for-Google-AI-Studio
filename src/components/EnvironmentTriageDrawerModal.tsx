// SPDX-License-Identifier: Apache-2.0
/**
 * Lazy-Loaded Studio Ghibli & Urban/Road Environment Cluster Contact-Sheet Triage Drawer (`React.lazy`).
 *
 * ArtCraft Brutalist Studio UI:
 * - `#0b0c0e` canvas, `#121417` panels, `#171a1f` controls, `1px` `border-white/15` hairlines, `rounded-[3px]`,
 *   tabular monospace readouts, untruncated filenames (`break-all`), and strictly ONE `#2d81ff` primary CTA in view.
 * - Previews deterministic 31-number weather vectors (`ANIME_WEATHER_PRESETS`), 16 botanical Ghibli species,
 *   and 4 procedural urban/road corridors (`renderEnvironmentMultiplaneLayers`), approves clusters into
 *   `project.environmentClustersById` + Three.js `StageLocationLayoutSpec.backdropBinding`, and downloads
 *   zero-credit pure silent `24 fps` Ma pillow-shot clips (`0` audio tracks — enforces `PURE_VIDEO_AND_DRY_DIALOGUE_ONLY`).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CloudSun, Download, Eye, Layers, RefreshCw, Sparkles, X } from 'lucide-react';
import {
  ANIME_WEATHER_PRESETS,
  type AnimeWeatherPresetId,
  planProjectEnvironmentClusters,
} from '../lib/animeenv/weatherAndClusterEngine';
import {
  renderEnvironmentMultiplaneLayers,
  renderPillowShotClipBlob,
} from '../lib/animeenv/proceduralGhibliPainter';
import type { AnimeEnvironmentClusterRecord } from '../lib/stagecraft/stageTypes';
import type { ProjectPack } from '../types/projectPack';
import { downloadBlobSafe } from '../utils/exportSafe';

export interface EnvironmentTriageDrawerModalProps {
  isOpen: boolean;
  project: ProjectPack;
  activeSceneNumber: number;
  onApproveCluster: (cluster: AnimeEnvironmentClusterRecord) => void;
  onApproveAllClusters: (clusters: AnimeEnvironmentClusterRecord[]) => void;
  onOpenThreeJsStage?: () => void;
  onClose: () => void;
}

const ARCHETYPE_BADGE_LABELS: Record<AnimeEnvironmentClusterRecord['worldArchetype'], string> = {
  nature_multiplane: 'GHIBLI MULTIPLANE NATURE',
  road_highway: '3D ROAD & HIGHWAY CORRIDOR',
  barrio_street: '3D BARRIO STREET & LOT',
  townscape_facade: '3D TOWNSCAPE FACADE',
  skyline_tarmac: '3D SKYLINE & TARMAC',
};

export const EnvironmentTriageDrawerModal: React.FC<EnvironmentTriageDrawerModalProps> = ({
  isOpen,
  project,
  activeSceneNumber,
  onApproveCluster,
  onApproveAllClusters,
  onOpenThreeJsStage,
  onClose,
}) => {
  const plannedClusters = useMemo(() => planProjectEnvironmentClusters(project), [project]);

  const [selectedClusterId, setSelectedClusterId] = useState<string>(() => {
    const forActiveScene = plannedClusters.find((c) =>
      c.sceneNumbers.includes(activeSceneNumber),
    );
    return forActiveScene?.clusterId ?? plannedClusters[0]?.clusterId ?? '';
  });
  const [presetOverrideByClusterId, setPresetOverrideByClusterId] = useState<
    Record<string, AnimeWeatherPresetId>
  >({});
  const [seedOffsetByClusterId, setSeedOffsetByClusterId] = useState<Record<string, number>>({});
  const [previewLayerTab, setPreviewLayerTab] = useState<
    'composite' | 'L0_Sky' | 'L1_HorizonPoles' | 'L2_TreesGrass' | 'facadeAtlas'
  >('composite');
  const [isRenderingPillow, setIsRenderingPillow] = useState<boolean>(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const latestThumbByClusterRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    const match = plannedClusters.find((c) => c.sceneNumbers.includes(activeSceneNumber));
    if (match) {
      setSelectedClusterId(match.clusterId);
    } else if (plannedClusters[0] && !selectedClusterId) {
      setSelectedClusterId(plannedClusters[0].clusterId);
    }
  }, [isOpen, activeSceneNumber, plannedClusters]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const applyClusterOverrides = useMemo(
    () =>
      (base: AnimeEnvironmentClusterRecord): AnimeEnvironmentClusterRecord => {
        const seedOffset = seedOffsetByClusterId[base.clusterId] ?? 0;
        const effectiveSeed = base.seed + seedOffset;
        const overridePresetId = presetOverrideByClusterId[base.clusterId] as
          | AnimeWeatherPresetId
          | undefined;
        const preset = overridePresetId ? ANIME_WEATHER_PRESETS[overridePresetId] : null;
        if (!preset) {
          return seedOffset === 0 ? base : { ...base, seed: effectiveSeed };
        }
        const vec = preset.vector;
        const sunRgb: [number, number, number] = [vec[6], vec[7], vec[8]];
        const shadowRgb: [number, number, number] = [vec[18], vec[19], vec[20]];
        const speciesReadable = base.speciesMix
          .slice(0, 3)
          .map((s) => s.replace(/_/g, ' '))
          .join(', ');
        return {
          ...base,
          seed: effectiveSeed,
          weatherPresetId: preset.id,
          lightingClock: preset.lightingClock,
          weatherVector: [...vec],
          sunRgb,
          shadowRgb,
          worldContinuityPromptBlock:
            `Locked 1980s Studio Ghibli poster-color gouache exterior atmosphere (${base.clusterLabel}): ` +
            `${preset.visualAtmospherePhrase}; consistent ${speciesReadable} silhouettes, ` +
            `sun key RGB(${sunRgb.join(',')}) and cool cel shadow RGB(${shadowRgb.join(',')}).`,
        };
      },
    [presetOverrideByClusterId, seedOffsetByClusterId],
  );

  const selectedCluster = useMemo<AnimeEnvironmentClusterRecord | null>(() => {
    const base =
      plannedClusters.find((c) => c.clusterId === selectedClusterId) ??
      plannedClusters[0] ??
      null;
    if (!base) return null;
    return applyClusterOverrides(base);
  }, [plannedClusters, selectedClusterId, applyClusterOverrides]);

  useEffect(() => {
    if (!isOpen || !selectedCluster || typeof document === 'undefined') return;
    const canvasEl = previewCanvasRef.current;
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    const layers = renderEnvironmentMultiplaneLayers(selectedCluster, {
      width: 960,
      height: 540,
      timeSec: 0.4,
    });
    latestThumbByClusterRef.current[selectedCluster.clusterId] = layers.thumbnailDataUrl;

    const sourceCanvas =
      previewLayerTab === 'L0_Sky'
        ? layers.L0_Sky
        : previewLayerTab === 'L1_HorizonPoles'
          ? layers.L1_HorizonPoles
          : previewLayerTab === 'L2_TreesGrass'
            ? layers.L2_TreesGrass
            : previewLayerTab === 'facadeAtlas' && layers.facadeAtlas
              ? layers.facadeAtlas
              : layers.composite;

    ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    if (previewLayerTab !== 'composite' && previewLayerTab !== 'L0_Sky') {
      ctx.fillStyle = '#0b0c0e';
      ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
    }
    ctx.drawImage(sourceCanvas, 0, 0, canvasEl.width, canvasEl.height);
  }, [isOpen, selectedCluster, previewLayerTab]);

  if (!isOpen) return null;

  const approvedCount = plannedClusters.filter((c) => c.approved).length;

  const handleApproveSelected = () => {
    if (!selectedCluster) return;
    const nowIso = new Date().toISOString();
    const thumb =
      latestThumbByClusterRef.current[selectedCluster.clusterId] ??
      selectedCluster.thumbnailDataUrl;
    const approvedRecord: AnimeEnvironmentClusterRecord = {
      ...selectedCluster,
      thumbnailDataUrl: thumb,
      approved: true,
      approvedAtIso: nowIso,
    };
    onApproveCluster(approvedRecord);
    setStatusNote(
      `Approved ${approvedRecord.clusterId} (${approvedRecord.sceneNumbers.length} scene(s)) and bound multiplane layers into Three.js window/sky stage.`,
    );
  };

  const handleApproveAll = () => {
    const nowIso = new Date().toISOString();
    const stamped = plannedClusters.map((rawCluster) => {
      const cluster = applyClusterOverrides(rawCluster);
      const thumb =
        latestThumbByClusterRef.current[cluster.clusterId] ??
        (typeof document !== 'undefined'
          ? renderEnvironmentMultiplaneLayers(cluster, { width: 320, height: 180 }).thumbnailDataUrl
          : cluster.thumbnailDataUrl);
      return {
        ...cluster,
        thumbnailDataUrl: thumb,
        approved: true,
        approvedAtIso: cluster.approvedAtIso ?? nowIso,
      };
    });
    onApproveAllClusters(stamped);
    setStatusNote(
      `Approved all ${stamped.length} shared Ghibli & urban environment clusters across ${project.scenes.length} scene(s) and synced to 3D Stage.`,
    );
  };

  const handleDownloadSilentPillowClip = async () => {
    if (!selectedCluster || isRenderingPillow) return;
    setIsRenderingPillow(true);
    try {
      const res = await renderPillowShotClipBlob(selectedCluster, {
        durationSec: 3,
        fps: 24,
        width: 1280,
        height: 720,
      });
      const ext = res.mimeType === 'video/webm' ? 'webm' : 'png';
      const bytes = new Uint8Array(await res.blob.arrayBuffer());
      const filename = `${selectedCluster.clusterId}_Silent24fps_MaPillow.${ext}`;
      downloadBlobSafe({
        filename,
        content: bytes,
        mimeType: res.mimeType,
      });
      setStatusNote(
        `Downloaded ${filename} (${res.frameCount} frames @ 24fps, 0 audio tracks — pure silent picture).`,
      );
    } catch (err) {
      setStatusNote(
        err instanceof Error ? err.message : 'Unable to render silent 24fps Ma pillow clip.',
      );
    } finally {
      setIsRenderingPillow(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="env-triage-modal-title"
      data-testid="environment-triage-drawer-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
    >
      <div className="flex h-[min(90vh,860px)] w-full max-w-[1280px] flex-col overflow-hidden rounded-[3px] border border-white/15 bg-[#0b0c0e] text-slate-100 shadow-2xl">
        {/* Top Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-[#121417] px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <CloudSun className="h-4 w-4 text-slate-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="env-triage-modal-title"
                className="text-sm font-semibold uppercase tracking-wide text-white truncate"
              >
                Ghibli Multiplane &amp; 3D Urban Environment Cluster Triage
              </h2>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                {plannedClusters.length} shared world-clock clusters · Approved {approvedCount}/
                {plannedClusters.length} · 31-Number Weather Vector · 0 Audio / 0 Music / 0 Foley
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Strictly ONE Primary #2d81ff CTA in View */}
            <button
              type="button"
              data-testid="env-approve-all-clusters-btn"
              onClick={handleApproveAll}
              className="inline-flex h-7 items-center gap-1.5 rounded-[3px] bg-[#2d81ff] px-3 text-xs font-semibold text-white hover:bg-[#1e70eb] transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-white" aria-hidden="true" />
              <span>Approve All &amp; Sync to Stage ({plannedClusters.length})</span>
            </button>
            {onOpenThreeJsStage && (
              <button
                type="button"
                data-testid="env-jump-threejs-stage-btn"
                onClick={onOpenThreeJsStage}
                className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-white/15 bg-[#171a1f] px-2.5 text-xs font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
              >
                <Layers className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                <span>Open 3D Stage</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Close Environment Triage Drawer"
              data-testid="env-triage-close-btn"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-white/15 bg-[#171a1f] text-slate-300 hover:border-white/30 hover:text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {statusNote && (
          <div
            role="status"
            data-testid="env-triage-status-banner"
            className="flex items-center justify-between gap-2 border-b border-white/15 bg-[#121417] px-4 py-1.5 text-xs text-slate-200"
          >
            <span>{statusNote}</span>
            <button
              type="button"
              onClick={() => setStatusNote(null)}
              className="rounded-[3px] border border-white/15 bg-[#171a1f] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 2-Column Body: Contact-Sheet Cluster List + Live Multiplane Canvas Inspector */}
        <div className="flex flex-1 flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Left Contact Sheet */}
          <div
            data-testid="env-cluster-contact-list"
            className="w-full lg:w-[370px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/15 bg-[#121417] overflow-y-auto p-2.5 space-y-1.5 max-h-[34vh] lg:max-h-none"
          >
            {plannedClusters.map((cluster) => {
              const isSelected = selectedCluster?.clusterId === cluster.clusterId;
              const includesActiveScene = cluster.sceneNumbers.includes(activeSceneNumber);
              return (
                <button
                  key={cluster.clusterId}
                  type="button"
                  data-testid={`env-cluster-row-${cluster.clusterId}`}
                  onClick={() => setSelectedClusterId(cluster.clusterId)}
                  className={`w-full rounded-[3px] border p-2.5 text-left transition-colors space-y-1 ${
                    isSelected
                      ? 'border-white/35 bg-[#171a1f]'
                      : 'border-white/15 bg-[#0b0c0e] hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10.5px] font-semibold text-slate-300">
                      {ARCHETYPE_BADGE_LABELS[cluster.worldArchetype]}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 font-mono text-[10px] ${
                        cluster.approved
                          ? 'border-emerald-400/40 bg-emerald-950/30 text-emerald-200'
                          : 'border-white/15 bg-[#121417] text-slate-400'
                      }`}
                    >
                      {cluster.approved ? '★ APPROVED' : 'DRAFT'}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-white">{cluster.clusterLabel}</div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>
                      {cluster.sceneNumbers.length} sc (Sc.
                      {cluster.sceneNumbers.slice(0, 5).join(',')}
                      {cluster.sceneNumbers.length > 5 ? '…' : ''})
                    </span>
                    {includesActiveScene && (
                      <span className="text-sky-300">Active SC{String(activeSceneNumber).padStart(3, '0')}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Live Multiplane Painter & Weather Vector Controls */}
          {selectedCluster && (
            <div className="flex-1 min-w-0 overflow-y-auto p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-sm font-semibold text-white">
                    {selectedCluster.clusterLabel}
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 break-all">
                    {selectedCluster.compositeRelPath}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="env-approve-selected-cluster-btn"
                  onClick={handleApproveSelected}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-white/20 bg-[#171a1f] px-3 text-xs font-medium text-slate-100 hover:border-white/35 hover:text-white transition-colors shrink-0 whitespace-nowrap"
                >
                  <Check className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                  <span>Approve Cluster</span>
                </button>
              </div>

              {/* Layer Switcher + Weather Preset Selector + Re-Roll Seed */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-white/15 bg-[#121417] p-2.5">
                <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Multiplane preview layer">
                  {(
                    [
                      { id: 'composite', label: 'Merged Composite' },
                      { id: 'L0_Sky', label: 'L0 Sky & Cumulus' },
                      { id: 'L1_HorizonPoles', label: 'L1 Horizon & Poles' },
                      { id: 'L2_TreesGrass', label: 'L2 16-Species Trees' },
                      ...(selectedCluster.worldArchetype !== 'nature_multiplane'
                        ? ([{ id: 'facadeAtlas', label: '3D Facade Atlas' }] as const)
                        : []),
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={previewLayerTab === tab.id}
                      onClick={() => setPreviewLayerTab(tab.id)}
                      className={`h-7 rounded-[3px] border px-2 text-[11px] font-mono transition-colors whitespace-nowrap ${
                        previewLayerTab === tab.id
                          ? 'border-white/35 bg-[#171a1f] text-white'
                          : 'border-white/15 bg-[#0b0c0e] text-slate-400 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="env-weather-preset-select"
                    className="text-[11px] font-mono text-slate-400 whitespace-nowrap"
                  >
                    Weather:
                  </label>
                  <select
                    id="env-weather-preset-select"
                    data-testid="env-weather-preset-select"
                    value={selectedCluster.weatherPresetId}
                    onChange={(e) =>
                      setPresetOverrideByClusterId((prev) => ({
                        ...prev,
                        [selectedCluster.clusterId]: e.target.value as AnimeWeatherPresetId,
                      }))
                    }
                    className="h-7 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-xs text-slate-100 focus:outline-none"
                  >
                    {Object.values(ANIME_WEATHER_PRESETS).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label} ({p.lightingClock})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    data-testid="env-reroll-seed-btn"
                    title="Re-roll deterministic PRNG flora and cumulus seed"
                    onClick={() =>
                      setSeedOffsetByClusterId((prev) => ({
                        ...prev,
                        [selectedCluster.clusterId]: (prev[selectedCluster.clusterId] ?? 0) + 7919,
                      }))
                    }
                    className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-mono text-slate-200 hover:border-white/30 hover:text-white transition-colors whitespace-nowrap"
                  >
                    <RefreshCw className="h-3 w-3 text-slate-300" aria-hidden="true" />
                    <span>Re-Roll Seed</span>
                  </button>
                </div>
              </div>

              {/* 16:9 Live Multiplane Gouache Canvas */}
              <div className="overflow-hidden rounded-[3px] border border-white/15 bg-[#121417]">
                <canvas
                  ref={previewCanvasRef}
                  width={960}
                  height={540}
                  data-testid="env-multiplane-preview-canvas"
                  className="w-full aspect-video block bg-[#0b0c0e]"
                />
              </div>

              {/* Botanical Species, Sun/Shadow RGB & Silent 24fps Ma Pillow Clip Export */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-[3px] border border-white/15 bg-[#121417] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] uppercase tracking-wide text-slate-400">
                      31-Vector Sun / Cel Shadow &amp; Flora
                    </span>
                    <span className="font-mono text-[10.5px] text-slate-300 tabular-nums">
                      Seed #{selectedCluster.seed}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                    <span className="rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2 py-0.5">
                      Sun RGB({selectedCluster.sunRgb.join(', ')})
                    </span>
                    <span className="rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2 py-0.5">
                      Shadow RGB({selectedCluster.shadowRgb.join(', ')})
                    </span>
                  </div>
                  <div className="text-[11.5px] text-slate-300">
                    Botanical Mix:{' '}
                    <span className="font-mono text-slate-100">
                      {selectedCluster.speciesMix.join(', ')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {selectedCluster.worldContinuityPromptBlock}
                  </p>
                </div>

                <div className="rounded-[3px] border border-white/15 bg-[#121417] p-3 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10.5px] uppercase tracking-wide text-slate-400">
                      Canonical 01_PLATES/Environments Paths
                    </span>
                    <Eye className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  </div>
                  <ul className="space-y-1 font-mono text-[10.5px] text-slate-300 break-all">
                    <li>{selectedCluster.skyRelPath}</li>
                    <li>{selectedCluster.horizonPolesRelPath}</li>
                    <li>{selectedCluster.treesGrassRelPath}</li>
                    {selectedCluster.facadeAtlasRelPath && (
                      <li>{selectedCluster.facadeAtlasRelPath}</li>
                    )}
                  </ul>

                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={isRenderingPillow}
                      data-testid="env-download-silent-pillow-btn"
                      onClick={() => void handleDownloadSilentPillowClip()}
                      className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-white/15 bg-[#171a1f] px-2.5 text-xs font-medium text-slate-200 hover:border-white/30 hover:text-white disabled:opacity-50 transition-colors"
                    >
                      <Download className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                      <span>
                        {isRenderingPillow
                          ? 'Rendering Silent 24fps Pillow…'
                          : 'Download Silent 24fps Ma Pillow Clip (0 Audio Tracks)'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default EnvironmentTriageDrawerModal;
