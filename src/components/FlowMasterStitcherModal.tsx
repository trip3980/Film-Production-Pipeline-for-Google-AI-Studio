// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileUp, Layers, Trash2, X } from 'lucide-react';
import { getDefaultIngredientBlobDriver } from '../lib/studioSettingsStore';
import {
  FLOW_MASTER_BG_HEX,
  FLOW_PDF_REJECTION_TOAST,
  FLOW_TALL_STRIP_BANNER_MESSAGE,
  buildMasterSheetFilename,
  detectTallVerticalStrip,
  isVehicleOrCabinIngredient,
  repackTallVerticalStripTo16x9Grid,
  stitchCharacter3ColMaster16x9,
  stitchFlowMasterGrid16x9,
} from '../services/flowMasterSheetEngine';
import type { FlowMasterSheetRecord, ProjectPack } from '../types/projectPack';
import type { LightingClock } from '../types/promptBubbles';
import { downloadBlobSafe, isAllowedFlowImagePlateFile } from '../utils/exportSafe';

export interface FlowMasterStitcherModalProps {
  isOpen: boolean;
  project: ProjectPack;
  initialHandle?: `@${string}`;
  initialClock?: LightingClock | 'OUTFIT';
  onClose: () => void;
  onMasterSheetSaved: (record: FlowMasterSheetRecord, statusMessage: string) => void;
}

interface StitchCandidatePlate {
  id: string;
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  isTallStrip: boolean;
}

interface SelectableAssetOption {
  handle: `@${string}`;
  label: string;
  kind: 'character' | 'scene' | 'prop';
  groupKind: 'character' | 'location' | 'vehicle_prop';
}

function measureImageFileDimensions(file: File): Promise<{
  previewUrl: string;
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        previewUrl: url,
        width: img.naturalWidth || img.width || 1,
        height: img.naturalHeight || img.height || 1,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Unable to decode image file ${file.name}.`));
    };
    img.src = url;
  });
}

export const FlowMasterStitcherModal: React.FC<FlowMasterStitcherModalProps> = ({
  isOpen,
  project,
  initialHandle,
  initialClock,
  onClose,
  onMasterSheetSaved,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedHandle, setSelectedHandle] = useState<`@${string}`>('@Freddie_July_01');
  const [selectedClock, setSelectedClock] = useState<LightingClock>('DAY');
  const [characterLayoutMode, setCharacterLayoutMode] = useState<'character_3col' | 'grid'>(
    'character_3col',
  );
  const [customFilenameInput, setCustomFilenameInput] = useState<string>('');
  const [plates, setPlates] = useState<StitchCandidatePlate[]>([]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isStitching, setIsStitching] = useState<boolean>(false);
  const [stitchedPreviewUrl, setStitchedPreviewUrl] = useState<string | null>(null);
  const [stitchedResultMeta, setStitchedResultMeta] = useState<{
    blob: Blob;
    record: FlowMasterSheetRecord;
  } | null>(null);

  const assetOptions = useMemo<SelectableAssetOption[]>(() => {
    const list: SelectableAssetOption[] = [];
    const seen = new Set<string>();

    for (const c of project.characterManifest) {
      if (seen.has(c.handle)) continue;
      seen.add(c.handle);
      list.push({
        handle: c.handle,
        label: c.label,
        kind: 'character',
        groupKind: 'character',
      });
    }

    for (const s of project.sceneSheetManifest) {
      if (seen.has(s.handle)) continue;
      seen.add(s.handle);
      const isVeh =
        s.kind === 'prop' ||
        isVehicleOrCabinIngredient(s.handle, s.label, s.visualDescriptor);
      list.push({
        handle: s.handle,
        label: s.label,
        kind: s.kind,
        groupKind: isVeh ? 'vehicle_prop' : 'location',
      });
    }

    for (const p of project.customTriggerProps) {
      if (seen.has(p.handle)) continue;
      seen.add(p.handle);
      list.push({
        handle: p.handle,
        label: p.label,
        kind: 'prop',
        groupKind: 'vehicle_prop',
      });
    }

    return list;
  }, [project.characterManifest, project.sceneSheetManifest, project.customTriggerProps]);

  useEffect(() => {
    if (!isOpen) return;
    const defaultOpt =
      (initialHandle && assetOptions.find((a) => a.handle === initialHandle)) ||
      assetOptions[0];
    if (defaultOpt) {
      setSelectedHandle(defaultOpt.handle);
    }
    if (initialClock && initialClock !== 'OUTFIT') {
      setSelectedClock(initialClock);
    } else {
      setSelectedClock('DAY');
    }
    setErrorBanner(null);
  }, [isOpen, initialHandle, initialClock, assetOptions]);

  const platesRef = useRef<StitchCandidatePlate[]>(plates);
  platesRef.current = plates;
  const stitchedPreviewUrlRef = useRef<string | null>(stitchedPreviewUrl);
  stitchedPreviewUrlRef.current = stitchedPreviewUrl;

  useEffect(() => {
    if (stitchedPreviewUrlRef.current) {
      URL.revokeObjectURL(stitchedPreviewUrlRef.current);
      setStitchedPreviewUrl(null);
    }
    setStitchedResultMeta(null);
  }, [project.projectId]);

  useEffect(() => {
    return () => {
      for (const p of platesRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
      if (stitchedPreviewUrlRef.current) {
        URL.revokeObjectURL(stitchedPreviewUrlRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const activeAsset =
    assetOptions.find((a) => a.handle === selectedHandle) ??
    assetOptions[0] ?? {
      handle: '@Reference_Asset' as `@${string}`,
      label: 'Reference Asset',
      kind: 'scene' as const,
      groupKind: 'location' as const,
    };

  const effectiveClock: LightingClock | 'OUTFIT' =
    activeAsset.kind === 'character' ? 'OUTFIT' : selectedClock;

  const isCharacter3ColActive =
    activeAsset.kind === 'character' && characterLayoutMode === 'character_3col';

  const defaultFilenamePreview = buildMasterSheetFilename({
    handle: activeAsset.handle,
    kind: activeAsset.kind,
    lightingClock: effectiveClock,
    preferExplicitDusk: effectiveClock === 'DUSK',
  }).masterFilename;

  const normalizedCustomFilename = customFilenameInput.trim()
    ? customFilenameInput.trim().endsWith('.png')
      ? customFilenameInput.trim()
      : `${customFilenameInput.trim()}.png`
    : '';

  const targetFilenamePreview = normalizedCustomFilename || defaultFilenamePreview;

  const tallStripPlate = plates.find((p) => p.isTallStrip) ?? null;

  const handleFilesSelected = async (fileList: FileList | readonly File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    const hasPdf = incoming.some(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    const validImages = incoming.filter((f) => isAllowedFlowImagePlateFile(f));

    if (hasPdf) {
      setErrorBanner(FLOW_PDF_REJECTION_TOAST);
      if (validImages.length === 0) return;
    } else {
      setErrorBanner(null);
    }

    const measured: StitchCandidatePlate[] = [];
    try {
      for (const file of validImages.slice(0, 6)) {
        const dims = await measureImageFileDimensions(file);
        measured.push({
          id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          previewUrl: dims.previewUrl,
          width: dims.width,
          height: dims.height,
          isTallStrip: detectTallVerticalStrip(dims.width, dims.height),
        });
      }
      setPlates((prev) => [...prev, ...measured].slice(0, 6));
    } catch (err) {
      for (const m of measured) {
        URL.revokeObjectURL(m.previewUrl);
      }
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to decode selected image plate.',
      );
    }
  };

  const persistAndPreviewResult = async (
    stitched: Awaited<ReturnType<typeof stitchFlowMasterGrid16x9>>,
  ) => {
    const nowIso = new Date().toISOString();
    const record: FlowMasterSheetRecord = {
      masterId: stitched.masterId,
      handle: activeAsset.handle,
      masterFilename: stitched.masterFilename,
      assetGroupKind: activeAsset.groupKind,
      label: activeAsset.label,
      lightingClock: stitched.lightingClock,
      gridLayout: stitched.gridLayout,
      plateCount: stitched.plateCount,
      width: stitched.width,
      height: stitched.height,
      byteSize: stitched.byteSize,
      mimeType: stitched.mimeType,
      updatedAtIso: nowIso,
    };

    const driver = getDefaultIngredientBlobDriver();
    await driver.putBlob({
      assetId: `${project.projectId}::MASTER::${stitched.masterId}`,
      projectId: project.projectId,
      handle: activeAsset.handle,
      lookOrRefId: stitched.masterId,
      kind: activeAsset.kind,
      label: `${activeAsset.label} (${stitched.masterFilename})`,
      sourceFilename: stitched.masterFilename,
      sourcePage: 1,
      mimeType: stitched.mimeType,
      byteSize: stitched.byteSize,
      width: stitched.width,
      height: stitched.height,
      updatedAtIso: nowIso,
      blob: stitched.blob,
    });

    // Also update the base @Handle thumbnail slot when building OUTFIT or DAY Master
    if (stitched.lightingClock === 'OUTFIT' || stitched.lightingClock === 'DAY') {
      await driver.putBlob({
        assetId: `${project.projectId}::${activeAsset.handle}`,
        projectId: project.projectId,
        handle: activeAsset.handle,
        lookOrRefId: activeAsset.handle.replace(/^@/, ''),
        kind: activeAsset.kind,
        label: activeAsset.label,
        sourceFilename: stitched.masterFilename,
        sourcePage: 1,
        mimeType: stitched.mimeType,
        byteSize: stitched.byteSize,
        width: stitched.width,
        height: stitched.height,
        updatedAtIso: nowIso,
        blob: stitched.blob,
      });
    }

    if (stitchedPreviewUrlRef.current) {
      URL.revokeObjectURL(stitchedPreviewUrlRef.current);
    }
    setStitchedPreviewUrl(URL.createObjectURL(stitched.blob));
    setStitchedResultMeta({ blob: stitched.blob, record });

    const mb = (stitched.byteSize / (1024 * 1024)).toFixed(2);
    onMasterSheetSaved(
      record,
      `Built 16:9 Pure-Artwork Master ${stitched.masterFilename} (${stitched.width}×${stitched.height}, ${stitched.gridLayout} grid, ${mb} MB on ${FLOW_MASTER_BG_HEX}).`,
    );
  };

  const handleBuildMasterGrid = async () => {
    if (plates.length === 0) {
      setErrorBanner('Add 1 to 6 image plates (.png, .jpg, or .webp) first.');
      return;
    }
    if (isCharacter3ColActive && plates.length < 3) {
      setErrorBanner(
        '3-Column Character Master requires 3 plates in order: (1) 4-View Turnaround, (2) 2×2 Facial Busts, and (3) 8-Pose Full-Arm & Hand Continuity Panel.',
      );
      return;
    }
    setIsStitching(true);
    setErrorBanner(null);
    try {
      const stitched = isCharacter3ColActive
        ? await stitchCharacter3ColMaster16x9({
            panelBlobs: [plates[0]!.file, plates[1]!.file, plates[2]!.file],
            handle: activeAsset.handle,
            customMasterFilenameOverride: normalizedCustomFilename || undefined,
          })
        : await stitchFlowMasterGrid16x9({
            plateBlobs: plates.map((p) => p.file),
            handle: activeAsset.handle,
            kind: activeAsset.kind,
            lightingClock: effectiveClock,
            customMasterFilenameOverride: normalizedCustomFilename || undefined,
          });
      await persistAndPreviewResult(stitched);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to stitch 16:9 Flow Master PNG.',
      );
    } finally {
      setIsStitching(false);
    }
  };

  const handleRepackTallStrip = async (candidate: StitchCandidatePlate) => {
    setIsStitching(true);
    setErrorBanner(null);
    try {
      const repacked = await repackTallVerticalStripTo16x9Grid({
        tallStripBlob: candidate.file,
        handle: activeAsset.handle,
        kind: activeAsset.kind,
        lightingClock: effectiveClock,
      });
      await persistAndPreviewResult(repacked);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to repack tall vertical strip into 16:9 grid.',
      );
    } finally {
      setIsStitching(false);
    }
  };

  const handleDownloadMaster = () => {
    if (!stitchedResultMeta) return;
    void stitchedResultMeta.blob
      .arrayBuffer()
      .then((buf) => {
        downloadBlobSafe({
          filename: stitchedResultMeta.record.masterFilename,
          content: new Uint8Array(buf),
          mimeType: stitchedResultMeta.record.mimeType,
        });
      })
      .catch((err) => {
        setErrorBanner(
          err instanceof Error ? err.message : 'Unable to read stitched PNG from memory.',
        );
      });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="flow-master-stitcher-title"
      data-testid="flow-master-stitcher-modal"
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/75 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[4px] border border-[var(--st-border)] bg-[#14161b] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--st-border)] px-5 py-3.5">
          <div className="min-w-0">
            <h2
              id="flow-master-stitcher-title"
              className="text-sm font-semibold text-white truncate"
            >
              Build 16:9 Pure-Artwork Flow Master PNG
            </h2>
            <p className="text-xs text-slate-400">
              3840 × 2160 widescreen · solid {FLOW_MASTER_BG_HEX} ground · 32px gutters · zero text or borders
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close 16:9 Flow Master builder"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Asset + Single Lighting Clock Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-300">Reference Asset</span>
              <select
                value={activeAsset.handle}
                onChange={(e) => {
                  setSelectedHandle(e.target.value as `@${string}`);
                  setStitchedResultMeta(null);
                }}
                className="h-8 w-full rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2.5 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
              >
                {assetOptions.map((opt) => (
                  <option key={opt.handle} value={opt.handle}>
                    {opt.handle} — {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1">
              <span className="block text-xs font-medium text-slate-300">
                Lighting Clock (Never Mix Day &amp; Night)
              </span>
              {activeAsset.kind === 'character' ? (
                <div
                  role="group"
                  aria-label="Character Master layout"
                  className="grid grid-cols-2 gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] p-0.5 h-8"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setCharacterLayoutMode('character_3col');
                      setStitchedResultMeta(null);
                    }}
                    className={`rounded-[2px] text-xs font-medium transition-colors whitespace-nowrap truncate px-1.5 ${
                      characterLayoutMode === 'character_3col'
                        ? 'bg-[#252a36] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    3-Column (1340·1052·1240)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCharacterLayoutMode('grid');
                      setStitchedResultMeta(null);
                    }}
                    className={`rounded-[2px] text-xs font-medium transition-colors whitespace-nowrap truncate px-1.5 ${
                      characterLayoutMode === 'grid'
                        ? 'bg-[#252a36] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    2×2 / 3×2 Grid
                  </button>
                </div>
              ) : (
                <div
                  role="group"
                  aria-label="Master sheet lighting clock"
                  className="grid grid-cols-3 gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] p-0.5 h-8"
                >
                  {(['DAY', 'DUSK', 'NIGHT'] as const).map((clock) => {
                    const active = selectedClock === clock;
                    return (
                      <button
                        key={clock}
                        type="button"
                        onClick={() => {
                          setSelectedClock(clock);
                          setStitchedResultMeta(null);
                        }}
                        className={`rounded-[2px] text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#252a36] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {clock}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-300">
              Output Master Filename (Optional Override)
            </span>
            <input
              type="text"
              value={customFilenameInput}
              onChange={(e) => setCustomFilenameInput(e.target.value)}
              placeholder={defaultFilenamePreview}
              className="h-8 w-full rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
            />
          </label>

          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span className="truncate">
              Output file:{' '}
              <code className="font-mono text-slate-200">{targetFilenamePreview}</code>
            </span>
            <span className="tabular-nums whitespace-nowrap shrink-0">
              {isCharacter3ColActive
                ? `3-Column Character (${Math.min(plates.length, 3)}/3 plates)`
                : `${plates.length <= 4 ? '2×2 grid' : '3×2 grid'} (${plates.length}/6 plates)`}
            </span>
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFilesSelected(e.dataTransfer.files);
            }}
            className="rounded-[4px] border border-dashed border-white/20 bg-[#0d0e11] p-4 text-center space-y-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              multiple
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                e.target.value = '';
                if (picked.length > 0) {
                  void handleFilesSelected(picked);
                }
              }}
            />
            <p className="text-xs text-slate-300">
              {isCharacter3ColActive ? (
                <>
                  Drop 3 pure-artwork plates in order: <span className="text-white font-medium">1. 4-View Turnaround</span> ·{' '}
                  <span className="text-white font-medium">2. 2×2 Facial Busts</span> ·{' '}
                  <span className="text-white font-medium">3. 8-Pose Arm &amp; Hand Panel</span>.
                </>
              ) : (
                <>
                  Drop 2 to 6 pure-artwork angle plates (.png, .jpg, .webp) for{' '}
                  <span className="font-medium text-white">{effectiveClock}</span> lighting only.
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[var(--st-border)] bg-[#1a1d24] px-3 text-xs font-medium text-slate-100 hover:bg-white/10 transition-colors"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Select Angle Plates…</span>
            </button>
          </div>

          {errorBanner && (
            <div
              role="alert"
              data-testid="flow-master-pdf-rejection-banner"
              className="rounded-[3px] border border-amber-400/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-100"
            >
              {errorBanner}
            </div>
          )}

          {tallStripPlate && (
            <div
              role="status"
              data-testid="flow-tall-strip-warning"
              className="rounded-[3px] border border-amber-400/40 bg-amber-950/35 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100"
            >
              <span>{FLOW_TALL_STRIP_BANNER_MESSAGE}</span>
              <button
                type="button"
                disabled={isStitching}
                onClick={() => void handleRepackTallStrip(tallStripPlate)}
                className="h-7 rounded-[3px] border border-amber-300/50 bg-[#1a1d24] px-2.5 text-xs font-medium text-amber-100 hover:bg-amber-500/20 whitespace-nowrap shrink-0"
              >
                Repack into 16:9 Pure-Artwork Master PNG
              </button>
            </div>
          )}

          {/* Selected Angle Plates Grid */}
          {plates.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {plates.map((plate, index) => (
                <div
                  key={plate.id}
                  className="rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] p-1.5 space-y-1"
                >
                  <div
                    className="aspect-video w-full rounded-[2px] bg-[#FAF5E8] overflow-hidden flex items-center justify-center"
                  >
                    <img
                      src={plate.previewUrl}
                      alt={`Angle plate ${index + 1}`}
                      referrerPolicy="no-referrer"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                    <span className="truncate tabular-nums">
                      #{index + 1} · {plate.width}×{plate.height}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        URL.revokeObjectURL(plate.previewUrl);
                        setPlates((prev) => prev.filter((p) => p.id !== plate.id));
                      }}
                      aria-label={`Remove angle plate ${index + 1}`}
                      className="text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Stitched 16:9 Pure-Artwork Master Preview */}
          {stitchedPreviewUrl && stitchedResultMeta && (
            <div className="space-y-2 rounded-[4px] border border-[var(--st-border)] bg-[#0d0e11] p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-emerald-300">
                  Ready: {stitchedResultMeta.record.masterFilename}
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  {stitchedResultMeta.record.width}×{stitchedResultMeta.record.height} ·{' '}
                  {stitchedResultMeta.record.gridLayout} ·{' '}
                  {(stitchedResultMeta.record.byteSize / (1024 * 1024)).toFixed(2)} MB
                </span>
              </div>
              <div
                className="aspect-video w-full rounded-[3px] bg-[#FAF5E8] overflow-hidden flex items-center justify-center"
              >
                <img
                  src={stitchedPreviewUrl}
                  alt={stitchedResultMeta.record.masterFilename}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer — Strictly ONE primary #2d81ff button */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--st-border)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-[3px] border border-[var(--st-border)] bg-[#1a1d24] px-3 text-xs font-medium text-slate-300 hover:text-white transition-colors"
          >
            Close
          </button>

          <div className="flex items-center gap-2">
            {stitchedResultMeta && (
              <button
                type="button"
                onClick={handleDownloadMaster}
                className="inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-[var(--st-border)] bg-[#1a1d24] px-3 text-xs font-medium text-slate-100 hover:bg-white/10 transition-colors"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download .png</span>
              </button>
            )}

            <button
              type="button"
              disabled={isStitching || plates.length === 0}
              onClick={() => void handleBuildMasterGrid()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#2d81ff] px-4 text-xs font-medium text-white hover:bg-[#3b8bff] disabled:opacity-45 disabled:pointer-events-none transition-colors"
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isStitching ? 'Stitching 16:9 Master…' : 'Build 16:9 Flow Master PNG'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
