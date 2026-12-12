// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  Layers,
  Search,
} from 'lucide-react';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import { getDefaultIngredientBlobDriver } from '../lib/studioSettingsStore';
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
import {
  formatPlainHumanPlateBadge,
  linkedPlateToManualSlotLink,
  prettifySlugLabelIfNeeded,
} from '../services/plateAutoMatcher';
import { readDroppedDataTransferFiles } from '../services/projectFolderInspector';
import type {
  FlowAssignedVoiceLockRecord,
  FlowMasterSheetRecord,
  LinkedReferencePlateRecord,
  ManualSlotPlateLink,
  ProjectPack,
} from '../types/projectPack';
import type { LightingClock } from '../types/promptBubbles';
import type { HollywoodDropContext } from '../services/hollywoodAssetPropagator';
import {
  attachOutbound4kPlateToDragEvent,
  prehydrateShotPlatesForOutboundDrag,
} from '../services/outboundFlowDragService';
import { copyTextSafe, downloadBlobSafe, isAllowedFlowImagePlateFile } from '../utils/exportSafe';
import { isZipArchiveFile } from '../utils/zipReader';

export interface ReferencePlatesSidebarPanelProps {
  project: ProjectPack;
  activeScenePackage: CompiledSceneFlowPackage;
  blobCacheVersion: number;
  masterThumbUrlsByKey?: ReadonlyMap<string, string>;
  rootHandle?: FileSystemDirectoryHandle | null;
  onIngestFiles: (files: FileList | readonly File[] | null) => void;
  onLinkPlatesFolder: (files: FileList | readonly File[] | null) => void;
  onHollywoodDrop?: (
    files: FileList | readonly File[],
    context: HollywoodDropContext,
  ) => void | Promise<void>;
  onOpenMasterStitcher: (handle?: `@${string}`, clock?: LightingClock | 'OUTFIT') => void;
  onMasterSheetSaved: (record: FlowMasterSheetRecord, statusMessage: string) => void;
  onRejectPdfUpload: (message: string) => void;
  onSaveCharacterVoicePreset?: (record: FlowAssignedVoiceLockRecord) => void;
}

interface MasterEntryDisplay {
  masterId: string;
  handle: `@${string}`;
  label: string;
  humanDisplayBadge: string;
  masterFilename: string;
  lightingClock: LightingClock | 'OUTFIT';
  kind: 'character' | 'scene' | 'prop';
  isVehicle: boolean;
  inActiveScene: boolean;
  stitchedRecord?: FlowMasterSheetRecord;
}

interface IndividualAngleItem {
  handle: `@${string}`;
  label: string;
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
  masterThumbUrlsByKey,
  rootHandle,
  onIngestFiles,
  onLinkPlatesFolder,
  onHollywoodDrop,
  onOpenMasterStitcher,
  onMasterSheetSaved,
  onRejectPdfUpload,
  onSaveCharacterVoicePreset,
}) => {
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [cachedAssetKeys, setCachedAssetKeys] = useState<Set<string>>(() => new Set());
  const [localThumbUrls, setLocalThumbUrls] = useState<Map<string, string>>(() => new Map());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [tallStripCandidate, setTallStripCandidate] = useState<{
    file: File;
    handle: `@${string}`;
    kind: 'character' | 'scene' | 'prop';
    clock: LightingClock | 'OUTFIT';
  } | null>(null);
  const [isRepacking, setIsRepacking] = useState<boolean>(false);
  const [plateFilterQuery, setPlateFilterQuery] = useState<string>('');
  const [voiceDraftByHandle, setVoiceDraftByHandle] = useState<Record<string, string>>({});
  const [expandedMasterGroups, setExpandedMasterGroups] = useState<
    Record<'characters' | 'vehicles' | 'pets' | 'props' | 'locations', boolean>
  >({
    characters: false,
    vehicles: false,
    pets: false,
    props: false,
    locations: false,
  });
  const [expandedIndividualGroups, setExpandedIndividualGroups] = useState<
    Record<'characters' | 'vehicles' | 'pets' | 'props' | 'locations', boolean>
  >({
    characters: false,
    vehicles: false,
    pets: false,
    props: false,
    locations: false,
  });

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const urlsToRevoke: string[] = [];

    const loadBlobIndex = async () => {
      try {
        const driver = getDefaultIngredientBlobDriver();
        const records = await driver.listProjectBlobs(project.projectId);
        if (cancelled) return;
        const nextKeys = new Set<string>();
        const nextUrls = new Map<string, string>();
        for (const rec of records) {
          nextKeys.add(rec.assetId);
          nextKeys.add(rec.handle);
          // Reuse parent ObjectURL map whenever provided so large 4K blobs aren't duplicated
          if (!masterThumbUrlsByKey && typeof URL !== 'undefined' && rec.blob) {
            const url = URL.createObjectURL(rec.blob);
            urlsToRevoke.push(url);
            nextUrls.set(rec.assetId, url);
            if (!nextUrls.has(rec.handle)) {
              nextUrls.set(rec.handle, url);
            }
          }
        }
        setCachedAssetKeys(nextKeys);
        setLocalThumbUrls(nextUrls);
      } catch {
        if (!cancelled) {
          setCachedAssetKeys(new Set());
          setLocalThumbUrls(new Map());
        }
      }
    };

    void loadBlobIndex();
    return () => {
      cancelled = true;
      for (const u of urlsToRevoke) {
        URL.revokeObjectURL(u);
      }
    };
  }, [project.projectId, blobCacheVersion, masterThumbUrlsByKey]);

  const effectiveThumbUrls = masterThumbUrlsByKey ?? localThumbUrls;

  const linkedFolderStats = useMemo(() => {
    const records: LinkedReferencePlateRecord[] = Object.values(project.linkedPlatesById ?? {});
    const sceneSet = new Set<number>();
    for (const r of records) {
      for (const sc of r.sceneNumbers) {
        sceneSet.add(sc);
      }
    }
    const activeNum = activeScenePackage.sceneNumber;
    const sorted = [...records].sort((a, b) => {
      const aActive = a.sceneNumbers.includes(activeNum) ? 0 : 1;
      const bActive = b.sceneNumbers.includes(activeNum) ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return a.humanBadgeLabel.localeCompare(b.humanBadgeLabel);
    });
    return {
      records: sorted,
      sceneCount: sceneSet.size,
    };
  }, [project.linkedPlatesById, activeScenePackage.sceneNumber]);

  const activeSceneApprovedFrame0Count = useMemo(() => {
    let approved = 0;
    for (const shot of activeScenePackage.shots) {
      const locked = project.lockedStageShotsByShotId?.[shot.shotId];
      if (
        shot.stageFrameTier === 'approved_2d_keyframe' ||
        locked?.stageFrameTier === 'approved_2d_keyframe'
      ) {
        approved += 1;
      }
    }
    return approved;
  }, [activeScenePackage.shots, project.lockedStageShotsByShotId]);

  const resolveExistingVoicePreset = (handle: `@${string}`): string => {
    if (voiceDraftByHandle[handle] !== undefined) {
      return voiceDraftByHandle[handle]!;
    }
    const groups = Object.values(project.flowVoiceLocksByGroup ?? {});
    const matched = groups.find(
      (g) =>
        (g.linkedHandles ?? []).includes(handle) ||
        g.voiceGroupId.toLowerCase() === handle.replace(/^@/, '').toLowerCase(),
    );
    return matched?.flowUiAssignedVoiceName ?? '';
  };

  const commitVoicePresetForCharacter = (entry: MasterEntryDisplay, rawVal: string) => {
    if (!onSaveCharacterVoicePreset) return;
    const cleaned = rawVal.trim();
    if (!cleaned) return;
    const groups = Object.values(project.flowVoiceLocksByGroup ?? {});
    const existing = groups.find(
      (g) =>
        (g.linkedHandles ?? []).includes(entry.handle) ||
        g.voiceGroupId.toLowerCase() === entry.handle.replace(/^@/, '').toLowerCase(),
    );
    if (existing && existing.flowUiAssignedVoiceName === cleaned) {
      return;
    }
    onSaveCharacterVoicePreset({
      voiceGroupId: existing?.voiceGroupId ?? entry.handle.replace(/^@/, '').toLowerCase(),
      characterDisplayName:
        existing?.characterDisplayName ?? prettifySlugLabelIfNeeded(entry.label),
      flowUiAssignedVoiceName: cleaned,
      primaryVoiceLockedHandle: existing?.primaryVoiceLockedHandle ?? entry.handle,
      linkedHandles: existing?.linkedHandles?.length ? existing.linkedHandles : [entry.handle],
      updatedAtIso: new Date().toISOString(),
    });
  };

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

    const isPetSubject = (text: string): boolean =>
      /\b(?:chico|dog|puppy|terrier|canine|cat|kitten|pet)\b/i.test(text);

    const characterMasters: MasterEntryDisplay[] = [];
    const characterAngles: IndividualAngleItem[] = [];
    const petMasters: MasterEntryDisplay[] = [];
    const petAngles: IndividualAngleItem[] = [];
    const seenChar = new Set<string>();

    const sortedChars = [...project.characterManifest].sort((a, b) => {
      const aIn = activeSceneHandleSet.has(a.handle) ? 0 : 1;
      const bIn = activeSceneHandleSet.has(b.handle) ? 0 : 1;
      return aIn - bIn;
    });

    for (const c of sortedChars) {
      if (seenChar.has(c.handle)) continue;
      seenChar.add(c.handle);
      const isPet = isPetSubject(`${c.handle} ${c.characterName} ${c.label}`);
      const { masterFilename } = buildMasterSheetFilename({
        handle: c.handle,
        kind: 'character',
        lightingClock: 'OUTFIT',
        availableMasterSheets: masterMap,
      });
      const masterId = buildFlowMasterId(c.handle, 'OUTFIT');
      const badge = formatPlainHumanPlateBadge({
        handle: c.handle,
        label: c.label,
        slotRole: 'character_primary_master',
        lightingClock: 'OUTFIT',
        isVehicle: false,
      });
      const displayEntry: MasterEntryDisplay = {
        masterId,
        handle: c.handle,
        label: c.label,
        humanDisplayBadge: badge.humanDisplayBadge,
        masterFilename,
        lightingClock: 'OUTFIT',
        kind: 'character',
        isVehicle: false,
        inActiveScene: activeSceneHandleSet.has(c.handle),
        stitchedRecord: masterMap[masterId],
      };
      const angleItem: IndividualAngleItem = {
        handle: c.handle,
        label: badge.humanDisplayBadge,
        isCached: cachedAssetKeys.has(c.handle) || effectiveThumbUrls.has(c.handle),
      };
      if (isPet) {
        petMasters.push(displayEntry);
        petAngles.push(angleItem);
      } else {
        characterMasters.push(displayEntry);
        characterAngles.push(angleItem);
      }
    }

    const locationMasters: MasterEntryDisplay[] = [];
    const locationAngles: IndividualAngleItem[] = [];
    const vehicleMasters: MasterEntryDisplay[] = [];
    const vehicleAngles: IndividualAngleItem[] = [];
    const propMasters: MasterEntryDisplay[] = [];
    const propAngles: IndividualAngleItem[] = [];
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
      const isVeh = isVehicleOrCabinIngredient(
        entry.handle,
        entry.label,
        entry.visualDescriptor,
      );
      const isPet = !isVeh && isPetSubject(`${entry.handle} ${entry.label} ${entry.visualDescriptor}`);
      const isPropGroup = !isVeh && !isPet && entry.kind === 'prop';

      const targetMasters = isVeh
        ? vehicleMasters
        : isPet
          ? petMasters
          : isPropGroup
            ? propMasters
            : locationMasters;
      const targetAngles = isVeh
        ? vehicleAngles
        : isPet
          ? petAngles
          : isPropGroup
            ? propAngles
            : locationAngles;
      const inScene = activeSceneHandleSet.has(entry.handle);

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
        const badge = formatPlainHumanPlateBadge({
          handle: entry.handle,
          label: entry.label,
          slotRole: isVeh || isPropGroup ? 'vehicle_or_prop_master' : 'location_master',
          lightingClock: clk,
          isVehicle: isVeh,
          isPropsGroup: isPropGroup,
        });
        targetMasters.push({
          masterId,
          handle: entry.handle,
          label: entry.label,
          humanDisplayBadge: badge.humanDisplayBadge,
          masterFilename,
          lightingClock: clk,
          kind: entry.kind,
          isVehicle: isVeh,
          inActiveScene:
            inScene && (clk === activeSceneClock || (activeSceneClock === 'DUSK' && clk === 'DAY')),
          stitchedRecord: masterMap[masterId],
        });
      }

      targetAngles.push({
        handle: entry.handle,
        label: prettifySlugLabelIfNeeded(entry.label),
        isCached: cachedAssetKeys.has(entry.handle) || effectiveThumbUrls.has(entry.handle),
      });
    }

    return {
      characterMasters,
      characterAngles,
      vehicleMasters,
      vehicleAngles,
      petMasters,
      petAngles,
      propMasters,
      propAngles,
      locationMasters,
      locationAngles,
    };
  }, [
    project.characterManifest,
    project.sceneSheetManifest,
    project.customTriggerProps,
    project.flowMasterSheetsById,
    activeSceneHandleSet,
    activeSceneClock,
    cachedAssetKeys,
    effectiveThumbUrls,
  ]);

  const handleCopyText = async (key: string, value: string) => {
    const ok = await copyTextSafe(value);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopiedKey(key);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 1300);
    }
  };

  const handleFilesReceived = async (
    fileList: FileList | readonly File[] | null,
    dropContextOverride?: Partial<HollywoodDropContext>,
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const hasZip = files.some((f) => isZipArchiveFile(f));
    const hasPdf = files.some(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    const hasEditorialMedia = files.some((f) => /\.(m4v|mp4|mov|wav)$/i.test(f.name));
    const validImages = files.filter((f) => isAllowedFlowImagePlateFile(f));

    if (onHollywoodDrop) {
      setPdfNotice(null);
      await onHollywoodDrop(files, {
        targetKind: dropContextOverride?.targetKind ?? 'ingredients',
        sceneNumber: activeScenePackage.sceneNumber,
        ...dropContextOverride,
      });
      return;
    }

    if (hasZip) {
      setPdfNotice(null);
      onLinkPlatesFolder(files);
      return;
    }

    if (hasPdf) {
      setPdfNotice(FLOW_PDF_REJECTION_TOAST);
      onRejectPdfUpload(FLOW_PDF_REJECTION_TOAST);
      if (validImages.length === 0) return;
    } else if (hasEditorialMedia) {
      setPdfNotice(null);
    } else {
      setPdfNotice(null);
    }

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

    if (validImages.length >= 2) {
      onLinkPlatesFolder(validImages);
    } else if (validImages.length > 0) {
      onIngestFiles(validImages);
    }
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
      setPdfNotice(null);
      onMasterSheetSaved(
        record,
        `Repacked tall vertical strip into 3840×2160 16:9 Pure-Artwork Master ${repacked.masterFilename}.`,
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to repack tall vertical strip into 16:9 PNG.';
      setPdfNotice(message);
      onRejectPdfUpload(message);
    } finally {
      setIsRepacking(false);
    }
  };

  const handleDownloadStitchedMaster = async (entry: MasterEntryDisplay) => {
    const assetKey = `${project.projectId}::MASTER::${entry.masterId}`;
    if (!cachedAssetKeys.has(assetKey)) {
      onOpenMasterStitcher(entry.handle, entry.lightingClock);
      return;
    }
    try {
      const records = await getDefaultIngredientBlobDriver().listProjectBlobs(project.projectId);
      const stored = records.find((r) => r.assetId === assetKey);
      if (!stored) {
        onOpenMasterStitcher(entry.handle, entry.lightingClock);
        return;
      }
      const buf = await stored.blob.arrayBuffer();
      downloadBlobSafe({
        filename: entry.masterFilename,
        content: new Uint8Array(buf),
        mimeType: stored.mimeType || 'image/png',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : `Unable to download ${entry.masterFilename}.`;
      setPdfNotice(message);
      onRejectPdfUpload(message);
    }
  };

  const renderMasterRow = (entry: MasterEntryDisplay) => {
    const masterBlobKey = `${project.projectId}::MASTER::${entry.masterId}`;
    const thumbUrl =
      effectiveThumbUrls.get(masterBlobKey) ?? effectiveThumbUrls.get(entry.handle) ?? null;
    const isCopied = copiedKey === entry.masterId;
    const dragManualLink: ManualSlotPlateLink = {
      handle: entry.handle,
      label: entry.label,
      humanDisplayBadge: entry.humanDisplayBadge,
      masterFilename: entry.masterFilename,
      lightingClock: entry.lightingClock,
      isVehicleOrCabinSubject: entry.isVehicle,
    };

    const matchedLinkedPlate = Object.values(project.linkedPlatesById ?? {}).find(
      (p) => p.matchedHandle === entry.handle && Boolean(p.docLink?.relPath),
    );

    return (
      <div
        key={entry.masterId}
        draggable
        onPointerEnter={() => {
          if (matchedLinkedPlate?.docLink?.relPath) {
            void prehydrateShotPlatesForOutboundDrag(rootHandle ?? null, [
              matchedLinkedPlate.docLink.relPath,
            ]);
          }
        }}
        onDragStart={(e) => {
          attachOutbound4kPlateToDragEvent(e, {
            canonicalRelPath: matchedLinkedPlate?.docLink?.relPath,
            canonicalFilename: entry.masterFilename,
            internalManualLink: dragManualLink,
            internalPlateId: matchedLinkedPlate?.plateId,
          });
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            void handleFilesReceived(e.dataTransfer.files, {
              targetKind: entry.kind === 'character' ? 'character' : 'ingredients',
              characterHandle: entry.kind === 'character' ? entry.handle : undefined,
              characterName: entry.kind === 'character' ? entry.humanDisplayBadge : undefined,
            });
          }
        }}
        title="Drag 4K Master PNG onto any Shot slot or straight into Google Flow — or drop files here to link"
        className={`rounded-[3px] border p-2 transition-colors cursor-grab active:cursor-grabbing ${
          entry.inActiveScene
            ? 'border-white/20 bg-[#14161b]'
            : 'border-[var(--st-border)] bg-[#0d0e11]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onOpenMasterStitcher(entry.handle, entry.lightingClock)}
            title={`Build or inspect ${entry.humanDisplayBadge}`}
            className="w-14 aspect-video rounded-[2px] bg-[#FAF5E8] shrink-0 overflow-hidden flex items-center justify-center border border-black/15"
          >
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={entry.humanDisplayBadge}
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
                className="truncate text-[11.5px] font-medium text-slate-100 hover:text-[#60a5fa] text-left"
              >
                {isCopied ? 'Copied @Handle' : entry.humanDisplayBadge}
              </button>
              {entry.stitchedRecord && (
                <button
                  type="button"
                  onClick={() => void handleDownloadStitchedMaster(entry)}
                  aria-label={`Download ${entry.humanDisplayBadge}`}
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
              <span className="truncate">{prettifySlugLabelIfNeeded(entry.label)}</span>
            </div>
          </div>
        </div>

        {entry.kind === 'character' && !entry.isVehicle && onSaveCharacterVoicePreset && (
          <div className="mt-1.5 pt-1.5 border-t border-white/[0.06]">
            <input
              type="text"
              aria-label={`Flow voice preset for ${entry.humanDisplayBadge}`}
              data-testid={`char-voice-preset-input-${entry.handle}`}
              value={resolveExistingVoicePreset(entry.handle)}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              onChange={(e) =>
                setVoiceDraftByHandle((prev) => ({
                  ...prev,
                  [entry.handle]: e.target.value,
                }))
              }
              onBlur={(e) => commitVoicePresetForCharacter(entry, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitVoicePresetForCharacter(entry, e.currentTarget.value);
                  e.currentTarget.blur();
                }
              }}
              placeholder="Flow voice preset (e.g. Umbreel male smooth)…"
              className="h-6 w-full rounded-[2px] border border-white/10 bg-[#0b0c0e] px-2 text-[10.5px] text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#2d81ff]"
            />
          </div>
        )}
      </div>
    );
  };

  const normalizedPlateQuery = plateFilterQuery.trim().toLowerCase();

  const renderGroupSection = (params: {
    groupKey: 'characters' | 'vehicles' | 'pets' | 'props' | 'locations';
    title: string;
    masters: MasterEntryDisplay[];
    angles: IndividualAngleItem[];
    linkedPlates?: LinkedReferencePlateRecord[];
    defaultStitchHandle?: `@${string}`;
    defaultStitchClock: LightingClock | 'OUTFIT';
  }) => {
    const filteredMasters = normalizedPlateQuery
      ? params.masters.filter((m) =>
          `${m.humanDisplayBadge} ${m.label} ${m.handle} ${m.masterFilename} ${m.lightingClock}`
            .toLowerCase()
            .includes(normalizedPlateQuery),
        )
      : params.masters;
    const isGroupExpanded = expandedMasterGroups[params.groupKey];
    const visibleMasters =
      normalizedPlateQuery || isGroupExpanded ? filteredMasters : filteredMasters.slice(0, 8);
    const hasMoreMasters = !normalizedPlateQuery && filteredMasters.length > 8;
    const rawLinkedList = params.linkedPlates ?? [];
    const linkedList = normalizedPlateQuery
      ? rawLinkedList.filter((r) =>
          `${r.humanBadgeLabel} ${r.subjectName} ${r.shortLookLabel} ${r.filename} ${r.matchedHandle ?? ''}`
            .toLowerCase()
            .includes(normalizedPlateQuery),
        )
      : rawLinkedList;
    if (normalizedPlateQuery && visibleMasters.length === 0 && linkedList.length === 0) {
      return null;
    }
    const showAngles = expandedIndividualGroups[params.groupKey];

    return (
      <section
        data-testid={`plates-group-${params.groupKey}`}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            e.stopPropagation();
            void handleFilesReceived(e.dataTransfer.files, {
              targetKind: params.groupKey === 'characters' ? 'character' : 'ingredients',
            });
          }
        }}
        className="space-y-2 pt-2 border-t border-[var(--st-border)] first:border-t-0 first:pt-0"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-200">{params.title}</h3>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {linkedList.length > 0
              ? `${linkedList.length} linked · ${params.masters.length}`
              : params.masters.length}
          </span>
        </div>

        {linkedList.length > 0 && (
          <div className="space-y-1.5">
            {linkedList.map((plate) => {
              const thumbUrl =
                plate.thumbnailDataUrl || effectiveThumbUrls.get(plate.assetId) || null;
              const matchesActiveScene = plate.sceneNumbers.includes(
                activeScenePackage.sceneNumber,
              );
              const dragLink = linkedPlateToManualSlotLink(plate);
              return (
                <div
                  key={plate.plateId}
                  draggable
                  data-testid={`linked-plate-item-${plate.plateId}`}
                  onPointerEnter={() => {
                    if (plate.docLink?.relPath) {
                      void prehydrateShotPlatesForOutboundDrag(rootHandle ?? null, [
                        plate.docLink.relPath,
                      ]);
                    }
                  }}
                  onDragStart={(e) => {
                    attachOutbound4kPlateToDragEvent(e, {
                      canonicalRelPath: plate.docLink?.relPath,
                      canonicalFilename: plate.filename,
                      internalManualLink: dragLink,
                      internalPlateId: plate.plateId,
                    });
                  }}
                  title="Drag 4K Master PNG onto any Shot slot or straight into Google Flow"
                  className={`flex items-center gap-2 rounded-[3px] border p-1.5 cursor-grab active:cursor-grabbing ${
                    matchesActiveScene
                      ? 'border-white/25 bg-[#171a1f]'
                      : 'border-[var(--st-border)] bg-[#121417]'
                  }`}
                >
                  <div className="w-12 aspect-video rounded-[2px] bg-[#FAF5E8] shrink-0 overflow-hidden flex items-center justify-center border border-black/15">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={plate.humanBadgeLabel}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <span className="text-[9px] text-stone-500">16:9</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-medium text-slate-100">
                      {plate.humanBadgeLabel}
                    </div>
                    <div className="truncate text-[10px] text-slate-400 tabular-nums">
                      {plate.sceneNumbers.length > 0
                        ? `Scenes ${plate.sceneNumbers.slice(0, 4).join(', ')}${
                            plate.sceneNumbers.length > 4 ? '…' : ''
                          }`
                        : 'Ready to drag onto any shot'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="space-y-1.5">
          {visibleMasters.length === 0 && linkedList.length === 0 ? (
            <p className="rounded-[3px] border border-white/10 bg-[#0b0c0e] px-2.5 py-2 text-[11px] text-slate-500">
              {normalizedPlateQuery
                ? `No ${params.title.toLowerCase()} plates match "${plateFilterQuery.trim()}".`
                : `No plates indexed in ${params.title} yet.`}
            </p>
          ) : (
            visibleMasters.map(renderMasterRow)
          )}

          {hasMoreMasters && (
            <button
              type="button"
              data-testid={`plates-show-all-${params.groupKey}`}
              onClick={() =>
                setExpandedMasterGroups((prev) => ({
                  ...prev,
                  [params.groupKey]: !prev[params.groupKey],
                }))
              }
              className="w-full h-6 rounded-[3px] border border-white/10 bg-[#0b0c0e] text-[11px] font-medium text-slate-300 hover:border-white/25 hover:text-white transition-colors tabular-nums"
            >
              {isGroupExpanded
                ? 'Show top 8'
                : `Show all ${filteredMasters.length} ${params.title.toLowerCase()}`}
            </button>
          )}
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
                <span className="truncate">{ang.label}</span>
                <span className="shrink-0 text-[10px]">
                  {copiedKey === `ang-${ang.handle}` ? (
                    <span className="text-emerald-300 inline-flex items-center gap-0.5">
                      <Check className="h-2.5 w-2.5" />
                      Copied
                    </span>
                  ) : ang.isCached ? (
                    <span className="text-emerald-400">Linked</span>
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
      {/* Hidden Folder & Multi-File Inputs */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        accept="image/*"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="sr-only"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (picked.length > 0) {
            onLinkPlatesFolder(picked);
          }
        }}
      />
      <input
        ref={uploadInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,.pdf,.zip,.m4v,.mp4,.mov,.wav,image/png,image/jpeg,image/webp,application/pdf,application/zip"
        multiple
        className="sr-only"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (picked.length > 0) {
            void handleFilesReceived(picked);
          }
        }}
      />

      {/* 28px Single-Line Frame-0 Progress Pill */}
      <div
        data-testid="plates-frame0-progress-bar"
        className="flex h-7 items-center justify-between gap-2 rounded-[3px] border border-white/15 bg-[#121417] px-2.5 font-mono text-[11px] tabular-nums text-slate-200 shrink-0"
      >
        <span>
          {activeScenePackage.sceneCode} · {activeSceneApprovedFrame0Count}/
          {activeScenePackage.totalCuts} Frame 0 ★
        </span>
        <span className="text-slate-400">
          {linkedFolderStats.records.length} linked
        </span>
      </div>

      {/* Deterministic Zero-AI Plates Folder Matcher + Hollywood Asset Dropzone */}
      <div
        data-testid="ingredients-master-dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void readDroppedDataTransferFiles(e.dataTransfer).then((droppedFiles) =>
            handleFilesReceived(droppedFiles),
          );
        }}
        className="rounded-[3px] border border-dashed border-white/20 bg-[#14161b] p-2.5 text-center space-y-2"
      >
        <p className="text-[11px] text-slate-300 leading-snug">
          Drop 4K Master PNGs, Bible PDFs, .zip, .m4v, ProRes .mov, or .wav · Auto-renames &amp;
          propagates across {project.scenes.length} scenes
        </p>

        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            data-testid="link-plates-folder-btn"
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[3px] border border-white/15 bg-[#171a1f] px-2.5 text-xs font-medium text-slate-100 hover:border-white/30 hover:text-white transition-colors"
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Link Plates Folder…</span>
          </button>

          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[3px] border border-[var(--st-border)] bg-[#0b0c0e] px-2.5 text-xs font-medium text-slate-200 hover:border-white/25 hover:text-white transition-colors"
          >
            <FileUp className="h-3.5 w-3.5 text-slate-300 shrink-0" aria-hidden="true" />
            <span>Attach Plates / .zip…</span>
          </button>
        </div>

        {linkedFolderStats.records.length > 0 && (
          <div
            data-testid="linked-plates-summary"
            className="text-[11px] text-emerald-300 tabular-nums"
          >
            Linked {linkedFolderStats.records.length}{' '}
            {linkedFolderStats.records.length === 1 ? 'plate' : 'plates'} across{' '}
            {linkedFolderStats.sceneCount}{' '}
            {linkedFolderStats.sceneCount === 1 ? 'scene' : 'scenes'}
          </div>
        )}
        {Object.keys(project.lockedStageShotsByShotId ?? {}).length > 0 && (
          <div
            data-testid="linked-stage-frames-summary"
            className="text-[11px] text-[#60a5fa] tabular-nums"
          >
            02_STAGE_REFS: {Object.keys(project.lockedStageShotsByShotId ?? {}).length} locked shot{' '}
            {Object.keys(project.lockedStageShotsByShotId ?? {}).length === 1 ? 'frame' : 'frames'}
          </div>
        )}
      </div>

      {/* Quick Filter across Characters, Vehicles, Pets, Props & Locations */}
      <div className="relative">
        <label htmlFor="reference-plates-filter" className="sr-only">
          Filter reference plates
        </label>
        <Search
          aria-hidden="true"
          className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <input
          id="reference-plates-filter"
          data-testid="reference-plates-filter-input"
          type="search"
          value={plateFilterQuery}
          onChange={(e) => setPlateFilterQuery(e.target.value)}
          placeholder="Filter cast, vehicles, props, locations…"
          className="w-full h-7 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 bg-[#0d0e11] border border-[var(--st-border)] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff] transition-colors"
        />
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
            {isRepacking ? 'Repacking…' : 'Repack into 16:9 Pure-Artwork Master PNG'}
          </button>
        </div>
      )}

      {renderGroupSection({
        groupKey: 'characters',
        title: 'Characters',
        masters: groupedMasters.characterMasters,
        angles: groupedMasters.characterAngles,
        linkedPlates: linkedFolderStats.records.filter((r) => r.assetType === 'character'),
        defaultStitchHandle: groupedMasters.characterMasters[0]?.handle,
        defaultStitchClock: 'OUTFIT',
      })}

      {renderGroupSection({
        groupKey: 'vehicles',
        title: 'Vehicles',
        masters: groupedMasters.vehicleMasters,
        angles: groupedMasters.vehicleAngles,
        linkedPlates: linkedFolderStats.records.filter((r) => r.assetType === 'vehicle'),
        defaultStitchHandle: groupedMasters.vehicleMasters[0]?.handle,
        defaultStitchClock: activeSceneClock,
      })}

      {renderGroupSection({
        groupKey: 'pets',
        title: 'Pets',
        masters: groupedMasters.petMasters,
        angles: groupedMasters.petAngles,
        linkedPlates: linkedFolderStats.records.filter((r) => r.assetType === 'pet'),
        defaultStitchHandle: groupedMasters.petMasters[0]?.handle,
        defaultStitchClock: 'OUTFIT',
      })}

      {renderGroupSection({
        groupKey: 'props',
        title: 'Hero & Portrait Props',
        masters: groupedMasters.propMasters,
        angles: groupedMasters.propAngles,
        linkedPlates: linkedFolderStats.records.filter((r) => r.assetType === 'props'),
        defaultStitchHandle: groupedMasters.propMasters[0]?.handle,
        defaultStitchClock: activeSceneClock,
      })}

      {renderGroupSection({
        groupKey: 'locations',
        title: 'Locations',
        masters: groupedMasters.locationMasters,
        angles: groupedMasters.locationAngles,
        linkedPlates: linkedFolderStats.records.filter((r) => r.assetType === 'location'),
        defaultStitchHandle: groupedMasters.locationMasters[0]?.handle,
        defaultStitchClock: activeSceneClock,
      })}

      {normalizedPlateQuery &&
        [
          ...groupedMasters.characterMasters,
          ...groupedMasters.vehicleMasters,
          ...groupedMasters.petMasters,
          ...groupedMasters.propMasters,
          ...groupedMasters.locationMasters,
        ].every(
          (m) =>
            !`${m.humanDisplayBadge} ${m.label} ${m.handle} ${m.masterFilename} ${m.lightingClock}`
              .toLowerCase()
              .includes(normalizedPlateQuery),
        ) &&
        linkedFolderStats.records.every(
          (r) =>
            !`${r.humanBadgeLabel} ${r.subjectName} ${r.shortLookLabel} ${r.filename} ${r.matchedHandle ?? ''}`
              .toLowerCase()
              .includes(normalizedPlateQuery),
        ) && (
          <div className="rounded-[3px] border border-white/10 bg-[#0b0c0e] p-3 text-center space-y-2">
            <p className="text-[11px] text-slate-400">
              No plates match &ldquo;{plateFilterQuery.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setPlateFilterQuery('')}
              className="h-6 rounded-[3px] border border-white/15 bg-[#171a1f] px-2.5 text-[11px] font-medium text-slate-200 hover:text-white transition-colors"
            >
              Clear filter
            </button>
          </div>
        )}
    </div>
  );
};
