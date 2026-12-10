// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Download, FileUp, Layers } from 'lucide-react';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import {
  type StoredIngredientBlobRecord,
  getDefaultIngredientBlobDriver,
} from '../lib/studioSettingsStore';
import {
  FLOW_PDF_REJECTION_TOAST,
  FLOW_TALL_STRIP_BANNER_MESSAGE,
  buildFlowMasterId,
  buildMasterSheetFilename,
  detectTallVerticalStrip,
  isVehicleOrCabinIngredient,
  parseSceneLightingClock,
  repackTallVerticalStripTo16x9Grid,
} from '../services/flowMasterSheetEngine';
import type { FlowMasterSheetRecord, ProjectPack } from '../types/projectPack';
import type { LightingClock } from '../types/promptBubbles';
import { copyTextSafe, downloadBlobSafe, isAllowedFlowImagePlateFile } from '../utils/exportSafe';

export interface ReferencePlatesSidebarPanelProps {
  project: ProjectPack;
  activeScenePackage: CompiledSceneFlowPackage;
  blobCacheVersion: number;
  onIngestFiles: (files: FileList | null) => void;
  onOpenMasterStitcher: (handle?: `@${string}`, clock?: LightingClock | 'OUTFIT') => void;
  onMasterSheetSaved: (record: FlowMasterSheetRecord, statusMessage: string) => void;
  onRejectPdfUpload: (message: string) => void;
}

interface MasterEntryDisplay {
  masterId: string;
  handle: `@${string}`;
  label: string;
  masterFilename: string;
  lightingClock: LightingClock | 'OUTFIT';
  kind: 'character' | 'scene' | 'prop';
  inActiveScene: boolean;
  stitchedRecord?: FlowMasterSheetRecord;
}

interface IndividualAngleItem {
  handle: `@${string}`;
  label: string;
  filename: string;
  isCached: boolean;
}

function measureUploadedImageFile(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        width: img.naturalWidth || img.width || 1,
        height: img.naturalHeight || img.height || 1,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Unable to decode ${file.name}`));
    };
    img.src = url;
  });
}

export const ReferencePlatesSidebarPanel: React.FC<ReferencePlatesSidebarPanelProps> = ({
  project,
  activeScenePackage,
  blobCacheVersion,
  onIngestFiles,
  onOpenMasterStitcher,
  onMasterSheetSaved,
  onRejectPdfUpload,
}) => {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [blobByKey, setBlobByKey] = useState<Map<string, StoredIngredientBlobRecord>>(
    () => new Map(),
  );
  const [thumbUrls, setThumbUrls] = useState<Map<string, string>>(() => new Map());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [tallStripCandidate, setTallStripCandidate] = useState<{
    file: File;
    handle: `@${string}`;
    kind: 'character' | 'scene' | 'prop';
    clock: LightingClock | 'OUTFIT';
  } | null>(null);
  const [isRepacking, setIsRepacking] = useState<boolean>(false);
  const [expandedIndividualGroups, setExpandedIndividualGroups] = useState<
    Record<'characters' | 'locations' | 'vehicles', boolean>
  >({
    characters: false,
    locations: false,
    vehicles: false,
  });

  useEffect(() => {
    let cancelled = false;
    const urlsToRevoke: string[] = [];

    const loadBlobs = async () => {
      try {
        const driver = getDefaultIngredientBlobDriver();
        const records = await driver.listProjectBlobs(project.projectId);
        if (cancelled) return;
        const nextMap = new Map<string, StoredIngredientBlobRecord>();
        const nextUrls = new Map<string, string>();
        for (const rec of records) {
          nextMap.set(rec.assetId, rec);
          nextMap.set(rec.handle, rec);
          if (typeof URL !== 'undefined' && rec.blob) {
            const url = URL.createObjectURL(rec.blob);
            urlsToRevoke.push(url);
            nextUrls.set(rec.assetId, url);
            if (!nextUrls.has(rec.handle)) {
              nextUrls.set(rec.handle, url);
            }
          }
        }
        setBlobByKey(nextMap);
        setThumbUrls(nextUrls);
      } catch {
        if (!cancelled) {
          setBlobByKey(new Map());
          setThumbUrls(new Map());
        }
      }
    };

    void loadBlobs();
    return () => {
      cancelled = true;
      for (const u of urlsToRevoke) {
        URL.revokeObjectURL(u);
      }
    };
  }, [project.projectId, blobCacheVersion]);

  const activeSceneHandleSet = useMemo(() => {
    const s = new Set<string>();
    for (const ing of activeScenePackage.roadmap.allSceneIngredients) {
      s.add(ing.handle);
    }
    return s;
  }, [activeScenePackage.roadmap.allSceneIngredients]);

  const activeSceneClock = useMemo(
    () =>
      parseSceneLightingClock(
        activeScenePackage.slugline,
        activeScenePackage.era,
        activeScenePackage.roadmap.isNocturnalFloresHouse,
      ),
    [
      activeScenePackage.slugline,
      activeScenePackage.era,
      activeScenePackage.roadmap.isNocturnalFloresHouse,
    ],
  );

  const groupedMasters = useMemo(() => {
    const masterMap = project.flowMasterSheetsById ?? {};

    // 1. Characters (by Outfit) — prioritize active scene characters first
    const characterMasters: MasterEntryDisplay[] = [];
    const characterAngles: IndividualAngleItem[] = [];
    const seenChar = new Set<string>();

    const sortedChars = [...project.characterManifest].sort((a, b) => {
      const aIn = activeSceneHandleSet.has(a.handle) ? 0 : 1;
      const bIn = activeSceneHandleSet.has(b.handle) ? 0 : 1;
      return aIn - bIn;
    });

    for (const c of sortedChars) {
      if (seenChar.has(c.handle)) continue;
      seenChar.add(c.handle);
      const { masterFilename } = buildMasterSheetFilename({
        handle: c.handle,
        kind: 'character',
        lightingClock: 'OUTFIT',
        availableMasterSheets: masterMap,
      });
      const masterId = buildFlowMasterId(c.handle, 'OUTFIT');
      characterMasters.push({
        masterId,
        handle: c.handle,
        label: c.label,
        masterFilename,
        lightingClock: 'OUTFIT',
        kind: 'character',
        inActiveScene: activeSceneHandleSet.has(c.handle),
        stitchedRecord: masterMap[masterId],
      });
      characterAngles.push({
        handle: c.handle,
        label: c.label,
        filename: `${c.handle.replace(/^@/, '')}.png`,
        isCached: blobByKey.has(c.handle),
      });
    }

    // 2. Locations (by Room & Lighting) & 3. Vehicles & Hero Props
    const locationMasters: MasterEntryDisplay[] = [];
    const locationAngles: IndividualAngleItem[] = [];
    const vehicleMasters: MasterEntryDisplay[] = [];
    const vehicleAngles: IndividualAngleItem[] = [];
    const seenSceneOrProp = new Set<string>();

    const allSceneAndProps = [
      ...project.sceneSheetManifest.map((s) => ({
        handle: s.handle,
        label: s.label,
        kind: s.kind,
        visualDescriptor: s.visualDescriptor,
      })),
      ...project.customTriggerProps.map((p) => ({
        handle: p.handle,
        label: p.label,
        kind: 'prop' as const,
        visualDescriptor: p.visualDescriptor,
      })),
    ].sort((a, b) => {
      const aIn = activeSceneHandleSet.has(a.handle) ? 0 : 1;
      const bIn = activeSceneHandleSet.has(b.handle) ? 0 : 1;
      return aIn - bIn;
    });

    for (const entry of allSceneAndProps) {
      if (seenSceneOrProp.has(entry.handle)) continue;
      seenSceneOrProp.add(entry.handle);
      const isVehOrProp =
        entry.kind === 'prop' ||
        isVehicleOrCabinIngredient(entry.handle, entry.label, entry.visualDescriptor);
      const targetMasters = isVehOrProp ? vehicleMasters : locationMasters;
      const targetAngles = isVehOrProp ? vehicleAngles : locationAngles;
      const inScene = activeSceneHandleSet.has(entry.handle);

      // Separate Day and Night Master sheets strictly so lighting never bleeds
      const clocksToShow: LightingClock[] = ['DAY', 'NIGHT'];
      const duskId = buildFlowMasterId(entry.handle, 'DUSK');
      if (masterMap[duskId]) {
        clocksToShow.splice(1, 0, 'DUSK');
      }

      for (const clk of clocksToShow) {
        const { masterFilename } = buildMasterSheetFilename({
          handle: entry.handle,
          kind: entry.kind,
          lightingClock: clk,
          availableMasterSheets: masterMap,
          preferExplicitDusk: clk === 'DUSK',
        });
        const masterId = buildFlowMasterId(entry.handle, clk);
        targetMasters.push({
          masterId,
          handle: entry.handle,
          label: entry.label,
          masterFilename,
          lightingClock: clk,
          kind: entry.kind,
          inActiveScene: inScene && (clk === activeSceneClock || (activeSceneClock === 'DUSK' && clk === 'DAY')),
          stitchedRecord: masterMap[masterId],
        });
      }

      targetAngles.push({
        handle: entry.handle,
        label: entry.label,
        filename: `${entry.handle.replace(/^@/, '')}.png`,
        isCached: blobByKey.has(entry.handle),
      });
    }

    return {
      characterMasters,
      characterAngles,
      locationMasters,
      locationAngles,
      vehicleMasters,
      vehicleAngles,
    };
  }, [
    project.characterManifest,
    project.sceneSheetManifest,
    project.customTriggerProps,
    project.flowMasterSheetsById,
    activeSceneHandleSet,
    activeSceneClock,
    blobByKey,
  ]);

  const handleCopyText = async (key: string, value: string) => {
    const ok = await copyTextSafe(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 1300);
    }
  };

  const handleFilesReceived = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const hasPdf = files.some(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    const validImages = files.filter((f) => isAllowedFlowImagePlateFile(f));

    if (hasPdf) {
      setPdfNotice(FLOW_PDF_REJECTION_TOAST);
      onRejectPdfUpload(FLOW_PDF_REJECTION_TOAST);
      if (validImages.length === 0) return;
    } else {
      setPdfNotice(null);
    }

    // Check for tall vertical strips (height / width > 1.35)
    for (const imgFile of validImages) {
      try {
        const dims = await measureUploadedImageFile(imgFile);
        if (detectTallVerticalStrip(dims.width, dims.height)) {
          const defaultSceneIng = activeScenePackage.roadmap.primarySceneIngredient;
          setTallStripCandidate({
            file: imgFile,
            handle: defaultSceneIng.handle,
            kind: defaultSceneIng.kind,
            clock: activeSceneClock,
          });
          break;
        }
      } catch {
        // Continue to standard ingest if dimension probe fails
      }
    }

    onIngestFiles(fileList);
  };

  const handleRepackTallStripNow = async () => {
    if (!tallStripCandidate) return;
    setIsRepacking(true);
    try {
      const repacked = await repackTallVerticalStripTo16x9Grid({
        tallStripBlob: tallStripCandidate.file,
        handle: tallStripCandidate.handle,
        kind: tallStripCandidate.kind,
        lightingClock: tallStripCandidate.clock,
      });
      const nowIso = new Date().toISOString();
      const groupKind =
        tallStripCandidate.kind === 'character'
          ? 'character'
          : tallStripCandidate.kind === 'prop'
            ? 'vehicle_prop'
            : 'location';
      const record: FlowMasterSheetRecord = {
        masterId: repacked.masterId,
        handle: repacked.handle,
        masterFilename: repacked.masterFilename,
        assetGroupKind: groupKind,
        label: repacked.handle,
        lightingClock: repacked.lightingClock,
        gridLayout: repacked.gridLayout,
        plateCount: repacked.plateCount,
        width: repacked.width,
        height: repacked.height,
        byteSize: repacked.byteSize,
        mimeType: repacked.mimeType,
        updatedAtIso: nowIso,
      };
      const driver = getDefaultIngredientBlobDriver();
      await driver.putBlob({
        assetId: `${project.projectId}::MASTER::${repacked.masterId}`,
        projectId: project.projectId,
        handle: repacked.handle,
        lookOrRefId: repacked.masterId,
        kind: tallStripCandidate.kind,
        label: repacked.masterFilename,
        sourceFilename: repacked.masterFilename,
        sourcePage: 1,
        mimeType: repacked.mimeType,
        byteSize: repacked.byteSize,
        width: repacked.width,
        height: repacked.height,
        updatedAtIso: nowIso,
        blob: repacked.blob,
      });
      setTallStripCandidate(null);
      onMasterSheetSaved(
        record,
        `Repacked tall vertical strip into 3840×2160 16:9 Pure-Artwork Master ${repacked.masterFilename}.`,
      );
    } finally {
      setIsRepacking(false);
    }
  };

  const handleDownloadStitchedMaster = (entry: MasterEntryDisplay) => {
    const assetKey = `${project.projectId}::MASTER::${entry.masterId}`;
    const stored = blobByKey.get(assetKey);
    if (!stored) {
      onOpenMasterStitcher(entry.handle, entry.lightingClock);
      return;
    }
    void stored.blob.arrayBuffer().then((buf) => {
      downloadBlobSafe({
        filename: entry.masterFilename,
        content: new Uint8Array(buf),
        mimeType: stored.mimeType || 'image/png',
      });
    });
  };

  const renderMasterRow = (entry: MasterEntryDisplay) => {
    const masterBlobKey = `${project.projectId}::MASTER::${entry.masterId}`;
    const thumbUrl = thumbUrls.get(masterBlobKey) ?? thumbUrls.get(entry.handle) ?? null;
    const isCopied = copiedKey === entry.masterId;

    return (
      <div
        key={entry.masterId}
        className={`rounded-[3px] border p-2 transition-colors ${
          entry.inActiveScene
            ? 'border-white/20 bg-[#14161b]'
            : 'border-[var(--st-border)] bg-[#0d0e11]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {/* 16:9 #FAF5E8 Pure-Artwork Master Thumbnail */}
          <button
            type="button"
            onClick={() => onOpenMasterStitcher(entry.handle, entry.lightingClock)}
            title={`Build or inspect ${entry.masterFilename}`}
            className="w-14 aspect-video rounded-[2px] bg-[#FAF5E8] shrink-0 overflow-hidden flex items-center justify-center border border-black/15"
          >
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={entry.masterFilename}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="grid grid-cols-3 grid-rows-2 gap-[2px] w-full h-full p-[3px]">
                <span className="bg-stone-400/45 rounded-[1px]" />
                <span className="bg-stone-400/45 rounded-[1px]" />
                <span className="bg-stone-400/45 rounded-[1px]" />
                <span className="bg-stone-400/45 rounded-[1px]" />
                <span className="bg-stone-400/45 rounded-[1px]" />
                <span className="bg-stone-400/45 rounded-[1px]" />
              </div>
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => void handleCopyText(entry.masterId, entry.handle)}
                title={`Copy ${entry.handle}`}
                className="truncate font-mono text-[11px] font-medium text-slate-100 hover:text-[#60a5fa] text-left"
              >
                {isCopied ? 'Copied' : entry.masterFilename}
              </button>
              {entry.stitchedRecord && (
                <button
                  type="button"
                  onClick={() => handleDownloadStitchedMaster(entry)}
                  aria-label={`Download ${entry.masterFilename}`}
                  title={`Download ${entry.masterFilename}`}
                  className="text-emerald-300 hover:text-white shrink-0"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400 truncate">
              <span>{entry.lightingClock === 'OUTFIT' ? 'Outfit' : entry.lightingClock}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{entry.label}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderGroupSection = (params: {
    groupKey: 'characters' | 'locations' | 'vehicles';
    title: string;
    masters: MasterEntryDisplay[];
    angles: IndividualAngleItem[];
    defaultStitchHandle?: `@${string}`;
    defaultStitchClock: LightingClock | 'OUTFIT';
  }) => {
    const visibleMasters = params.masters.slice(0, 8);
    const showAngles = expandedIndividualGroups[params.groupKey];

    return (
      <section className="space-y-2 pt-2 border-t border-[var(--st-border)] first:border-t-0 first:pt-0">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200">{params.title}</h3>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {params.masters.length}
          </span>
        </div>

        <div className="space-y-1.5">
          {visibleMasters.map(renderMasterRow)}
        </div>

        <div className="flex flex-col items-stretch gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() =>
              onOpenMasterStitcher(params.defaultStitchHandle, params.defaultStitchClock)
            }
            className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[3px] border border-[var(--st-border)] bg-[#14161b] px-2.5 text-[11px] font-medium text-slate-200 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Layers className="h-3 w-3 text-[#60a5fa] shrink-0" aria-hidden="true" />
            <span>Build 16:9 Flow Master PNG…</span>
          </button>

          {params.angles.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setExpandedIndividualGroups((prev) => ({
                  ...prev,
                  [params.groupKey]: !prev[params.groupKey],
                }))
              }
              className="inline-flex items-center gap-1 px-0.5 text-[11px] text-slate-400 hover:text-slate-200"
            >
              {showAngles ? (
                <ChevronDown className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span>Individual angle plates ({params.angles.length})</span>
            </button>
          )}
        </div>

        {showAngles && (
          <div className="space-y-1 pl-2 border-l border-[var(--st-border)]">
            {params.angles.map((ang) => (
              <button
                key={ang.handle}
                type="button"
                onClick={() => void handleCopyText(`ang-${ang.handle}`, ang.handle)}
                className="flex w-full items-center justify-between gap-2 py-1 text-left text-[11px] text-slate-400 hover:text-slate-200"
              >
                <span className="truncate font-mono">{ang.handle}</span>
                <span className="shrink-0 text-[10px]">
                  {copiedKey === `ang-${ang.handle}` ? (
                    <span className="text-emerald-300 inline-flex items-center gap-0.5">
                      <Check className="h-2.5 w-2.5" />
                      Copied
                    </span>
                  ) : ang.isCached ? (
                    <span className="text-emerald-400">Attached</span>
                  ) : (
                    <Copy className="h-2.5 w-2.5 inline" />
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div
      data-testid="reference-plates-sidebar-panel"
      className="flex-1 overflow-y-auto p-3 space-y-3 min-h-0 bg-[var(--st-bg)]"
    >
      {/* Clean Image Plate Dropzone (.png / .jpg / .webp only — rejects .pdf) */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handleFilesReceived(e.dataTransfer.files);
        }}
        className="rounded-[3px] border border-dashed border-white/20 bg-[#14161b] p-2.5 text-center space-y-1.5"
      >
        <input
          ref={uploadInputRef}
          type="file"
          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
          multiple
          className="sr-only"
          onChange={(e) => {
            void handleFilesReceived(e.target.files);
            e.target.value = '';
          }}
        />
        <p className="text-[11px] text-slate-300 leading-snug">
          16:9 Pure-Artwork Master `.png` plates (`3840×2160`, `#FAF5E8`)
        </p>
        <button
          type="button"
          onClick={() => uploadInputRef.current?.click()}
          className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[var(--st-border)] bg-[#1a1d24] px-2.5 text-xs font-medium text-slate-100 hover:bg-white/10 transition-colors"
        >
          <FileUp className="h-3.5 w-3.5 text-[#60a5fa]" aria-hidden="true" />
          <span>Attach Image Plates…</span>
        </button>
      </div>

      {pdfNotice && (
        <div
          role="alert"
          data-testid="sidebar-pdf-rejection-toast"
          className="rounded-[3px] border border-amber-400/40 bg-amber-950/40 px-2.5 py-2 text-[11px] leading-snug text-amber-100"
        >
          {pdfNotice}
        </div>
      )}

      {tallStripCandidate && (
        <div
          role="status"
          data-testid="sidebar-tall-strip-banner"
          className="rounded-[3px] border border-amber-400/40 bg-amber-950/35 px-2.5 py-2 space-y-1.5 text-[11px] leading-snug text-amber-100"
        >
          <p>{FLOW_TALL_STRIP_BANNER_MESSAGE}</p>
          <button
            type="button"
            disabled={isRepacking}
            onClick={() => void handleRepackTallStripNow()}
            className="h-6 rounded-[3px] border border-amber-300/50 bg-[#1a1d24] px-2 text-[11px] font-medium text-amber-100 hover:bg-amber-500/20"
          >
            {isRepacking ? 'Repacking…' : 'Repack into 16:9 Grid'}
          </button>
        </div>
      )}

      {renderGroupSection({
        groupKey: 'characters',
        title: 'Characters (by Outfit)',
        masters: groupedMasters.characterMasters,
        angles: groupedMasters.characterAngles,
        defaultStitchHandle: groupedMasters.characterMasters[0]?.handle,
        defaultStitchClock: 'OUTFIT',
      })}

      {renderGroupSection({
        groupKey: 'locations',
        title: 'Locations (by Room & Lighting)',
        masters: groupedMasters.locationMasters,
        angles: groupedMasters.locationAngles,
        defaultStitchHandle: groupedMasters.locationMasters[0]?.handle,
        defaultStitchClock: activeSceneClock,
      })}

      {renderGroupSection({
        groupKey: 'vehicles',
        title: 'Vehicles & Hero Props',
        masters: groupedMasters.vehicleMasters,
        angles: groupedMasters.vehicleAngles,
        defaultStitchHandle: groupedMasters.vehicleMasters[0]?.handle,
        defaultStitchClock: activeSceneClock,
      })}
    </div>
  );
};
