// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  FileUp,
  Layers,
  MapPin,
  Package,
  UserCheck,
} from 'lucide-react';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';
import {
  buildSceneBreakdownViewModel,
  ingestSingleOrBatchIngredients,
} from '../lib/ingredientAutoPopulator';
import {
  buildFlowIngredientsZip,
  ingredientHandleToPngFilename,
} from '../lib/pdfIngredientSlicer';
import {
  ObjectUrlPool,
  type StoredIngredientBlobRecord,
  getDefaultIngredientBlobDriver,
} from '../lib/studioSettingsStore';
import type { ProjectPack } from '../types/projectPack';

interface SceneBreakdownBoardProps {
  project: ProjectPack;
  scenePackage: CompiledSceneFlowPackage;
  pdfRenderScale: number;
  aiModelsEnabled?: boolean;
  blobCacheVersion: number;
  onProjectUpdated: (updatedProject: ProjectPack, statusNotice?: string) => void;
  onBlobCacheChanged: () => void;
  onDownloadBytes: (filename: string, bytes: Uint8Array, mimeType: string) => void;
  onOpenReferencePromptModal: (
    mode: 'CHARACTER' | 'SCENE',
    preselectedTargetKey?: string,
  ) => void;
}

export const SceneBreakdownBoard: React.FC<SceneBreakdownBoardProps> = ({
  project,
  scenePackage,
  pdfRenderScale,
  aiModelsEnabled = true,
  blobCacheVersion,
  onProjectUpdated,
  onBlobCacheChanged,
  onDownloadBytes,
  onOpenReferencePromptModal,
}) => {
  const [openDrawer, setOpenDrawer] = useState<'ALL' | 'CHARACTERS' | 'LOCATIONS' | 'PROPS'>(
    'ALL',
  );
  const [storedByHandle, setStoredByHandle] = useState<
    Record<string, { record: StoredIngredientBlobRecord; previewUrl: string }>
  >({});
  const [isIngesting, setIsIngesting] = useState(false);
  const [ingestStatus, setIngestStatus] = useState<string | null>(null);
  const [copiedHandle, setCopiedHandle] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ingestAbortRef = useRef<AbortController | null>(null);

  // Load persisted binary Blobs for the active project from IndexedDB and manage Object URLs safely
  useEffect(() => {
    let cancelled = false;
    const urlPool = new ObjectUrlPool();

    const loadBlobs = async () => {
      try {
        const driver = getDefaultIngredientBlobDriver();
        const records = await driver.listProjectBlobs(project.projectId);
        if (cancelled) return;

        const activeHandlesSet = new Set(
          scenePackage.activeIngredientsUsed.map((i) => i.handle),
        );
        const map: Record<
          string,
          { record: StoredIngredientBlobRecord; previewUrl: string }
        > = {};

        for (const rec of records) {
          // Only mint blob: URLs for handles active in the current scene to minimize RAM footprint
          const previewUrl =
            activeHandlesSet.has(rec.handle) && typeof URL.createObjectURL === 'function'
              ? urlPool.create(rec.blob)
              : '';
          map[rec.handle] = { record: rec, previewUrl };
        }
        setStoredByHandle(map);
      } catch {
        if (!cancelled) {
          setStoredByHandle({});
        }
      }
    };

    void loadBlobs();

    return () => {
      cancelled = true;
      urlPool.revokeAll();
    };
  }, [project.projectId, scenePackage.sceneNumber, scenePackage.activeIngredientsUsed, blobCacheVersion]);

  // Abort any in-flight batch PDF ingestion on unmount
  useEffect(() => {
    return () => {
      ingestAbortRef.current?.abort();
    };
  }, []);

  const attachedHandles = useMemo(
    () => new Set(Object.keys(storedByHandle)),
    [storedByHandle],
  );

  const breakdown = useMemo(
    () =>
      buildSceneBreakdownViewModel({
        project,
        scenePackage,
        attachedHandles,
      }),
    [project, scenePackage, attachedHandles],
  );

  const attachedInActiveSceneCount = useMemo(
    () =>
      scenePackage.activeIngredientsUsed.filter((i) => attachedHandles.has(i.handle)).length,
    [scenePackage.activeIngredientsUsed, attachedHandles],
  );

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    ingestAbortRef.current?.abort();
    const controller = new AbortController();
    ingestAbortRef.current = controller;

    setIsIngesting(true);
    setIngestStatus(`Processing 1/${files.length} reference file(s)...`);

    try {
      const summary = await ingestSingleOrBatchIngredients({
        files,
        project,
        activeSceneNumber: scenePackage.sceneNumber,
        renderScale: pdfRenderScale,
        allowAiModels: aiModelsEnabled,
        signal: controller.signal,
        onFileProgress: (cur, total, name) => {
          setIngestStatus(`Slicing & wiring ${cur}/${total}: ${name}...`);
        },
      });

      if (controller.signal.aborted) return;

      setIngestStatus(summary.statusMessage);
      onBlobCacheChanged();
      if (summary.ingestedCount > 0) {
        onProjectUpdated(summary.updatedProject, summary.statusMessage);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setIngestStatus(
          err instanceof Error
            ? err.message
            : 'Unable to process uploaded reference sheet(s).',
        );
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsIngesting(false);
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleCopyHandle = async (handle: string) => {
    try {
      await navigator.clipboard.writeText(handle);
      setCopiedHandle(handle);
      window.setTimeout(() => {
        setCopiedHandle((cur) => (cur === handle ? null : cur));
      }, 1400);
    } catch {
      setCopiedHandle(null);
    }
  };

  const handleDownloadActiveSceneZip = async () => {
    const entries: Array<{ filename: string; data: Uint8Array }> = [];
    for (const ing of scenePackage.activeIngredientsUsed) {
      const stored = storedByHandle[ing.handle];
      if (!stored) continue;
      const ab = await stored.record.blob.arrayBuffer();
      entries.push({
        filename: ingredientHandleToPngFilename(ing.handle),
        data: new Uint8Array(ab),
      });
    }
    if (entries.length === 0) return;
    const zipBytes = buildFlowIngredientsZip(entries);
    onDownloadBytes(
      `${scenePackage.sceneCode}_Flow_Ingredients.zip`,
      zipBytes,
      'application/zip',
    );
  };

  const handleDownloadSingleBlob = async (handle: `@${string}`) => {
    const stored = storedByHandle[handle];
    if (!stored) return;
    const ab = await stored.record.blob.arrayBuffer();
    onDownloadBytes(
      ingredientHandleToPngFilename(handle),
      new Uint8Array(ab),
      stored.record.mimeType || 'image/png',
    );
  };

  const showChars = openDrawer === 'ALL' || openDrawer === 'CHARACTERS';
  const showLocs = openDrawer === 'ALL' || openDrawer === 'LOCATIONS';
  const showProps = openDrawer === 'ALL' || openDrawer === 'PROPS';

  return (
    <section
      id="section-ingredients"
      aria-labelledby="scene-breakdown-heading"
      data-testid="scene-breakdown-board"
      className="scroll-mt-28 bg-[#0f1624] border border-slate-800/90 rounded-xl overflow-hidden"
    >
      {/* Top Header & 1-Click Reference Sheet Prompt + Code Triggers */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="scene-breakdown-heading"
            className="font-display text-base font-semibold text-slate-50"
          >
            01. Visual Scene Breakdown & Persistent @Ingredients Hub ({scenePackage.sceneCode})
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {breakdown.characters.length} Character(s) · {breakdown.locations.length} Room/POV
            Plate(s) · {breakdown.propsVehiclesPets.length} Prop/Vehicle/Pet Sheet(s) ·{' '}
            {attachedInActiveSceneCount}/{scenePackage.activeIngredientsUsed.length} Attached in
            IndexedDB
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <button
            type="button"
            onClick={() => onOpenReferencePromptModal('CHARACTER')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 rounded-lg transition-colors text-left sm:whitespace-nowrap"
          >
            <FileCode2 aria-hidden="true" className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
            <span>Generate Character Sheet Prompt + Code</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenReferencePromptModal('SCENE')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 rounded-lg transition-colors text-left sm:whitespace-nowrap"
          >
            <FileCode2 aria-hidden="true" className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>Generate Scene Sheet Prompt + Code</span>
          </button>
        </div>
      </div>

      {/* At-a-Glance 5-Column Scene Breakdown Metadata Strip */}
      <div
        data-testid="scene-breakdown-header-meta"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-800/90 border-b border-slate-800/90 bg-slate-950/55"
      >
        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] font-medium text-slate-400">INT. / EXT.</div>
          <div className="text-sm font-mono font-semibold text-indigo-300">
            {breakdown.header.intExtLabel}
          </div>
          <div className="text-[11px] text-slate-500">Camera Space</div>
        </div>

        <div className="px-4 py-3 space-y-0.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-400">
            Primary Location & Sub-Rooms
          </div>
          <div className="text-sm font-semibold text-slate-100 truncate">
            {breakdown.header.primaryLocationName}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {breakdown.header.subRooms.length > 0
              ? breakdown.header.subRooms.join(' · ')
              : 'Single locked architectural set'}
          </div>
        </div>

        <div className="px-4 py-3 space-y-0.5">
          <div className="text-[11px] font-medium text-slate-400">Time of Day</div>
          <div className="text-sm font-semibold text-amber-300 font-mono">
            {breakdown.header.timeOfDay}
          </div>
          <div className="text-[11px] text-slate-400">Practical Light Clock</div>
        </div>

        <div className="px-4 py-3 space-y-0.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-400">Era / Story Date</div>
          <div className="text-sm font-semibold text-slate-100 truncate">
            {breakdown.header.eraStoryDate}
          </div>
          <div className="text-[11px] text-slate-400 truncate">{scenePackage.act}</div>
        </div>

        <div className="col-span-2 sm:col-span-1 px-4 py-3 space-y-0.5 min-w-0">
          <div className="text-[11px] font-medium text-slate-400">
            Scene Pacing / Lighting Mood
          </div>
          <div className="text-xs font-semibold text-slate-100 truncate">
            {breakdown.header.pacingLabel}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            {breakdown.header.lightingMood}
          </div>
        </div>
      </div>

      {/* Single or Batch Ingredient Dropzone + Persistent IndexedDB Storage Bar */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void handleFilesSelected(e.dataTransfer.files);
        }}
        className="px-4 sm:px-6 py-3.5 bg-slate-950/40 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="space-y-0.5 min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-200">
            Drop 1 or 20+ <span className="font-mono text-indigo-300">.pdf</span>,{' '}
            <span className="font-mono text-indigo-300">.png</span>, or{' '}
            <span className="font-mono text-indigo-300">.jpg</span> Reference Sheets to auto-crop,
            hot-swap, and wire across Scenes 1–{project.scenes.length} (persisted as binary Blobs in
            IndexedDB).
          </p>
          {ingestStatus && (
            <p
              role="status"
              data-testid="ingredient-ingest-status"
              className="text-xs font-medium text-emerald-300"
            >
              {ingestStatus}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            id="batch-ingredients-upload"
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
            multiple
            onChange={(e) => void handleFilesSelected(e.target.files)}
            className="sr-only"
          />
          <button
            type="button"
            disabled={isIngesting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FileUp aria-hidden="true" className="w-3.5 h-3.5" />
            <span>
              {isIngesting
                ? 'Slicing & Auto-Wiring...'
                : '+ Add Ingredients (Single or Batch)'}
            </span>
          </button>

          {attachedInActiveSceneCount > 0 && (
            <button
              type="button"
              onClick={() => void handleDownloadActiveSceneZip()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              <Download aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
              <span>
                {scenePackage.sceneCode}_Flow_Ingredients.zip ({attachedInActiveSceneCount})
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Interactive Drawer Filter Bar */}
      <div className="px-4 sm:px-6 py-2.5 bg-[#0c121e] border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Filter scene breakdown drawers"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-950/90 border border-slate-800 rounded-lg"
        >
          {(
            [
              { id: 'ALL', label: 'All Scene Drawers' },
              {
                id: 'CHARACTERS',
                label: `Characters (${breakdown.characters.length})`,
              },
              {
                id: 'LOCATIONS',
                label: `Locations & 360° (${breakdown.locations.length})`,
              },
              {
                id: 'PROPS',
                label: `Props, Vehicles & Pets (${breakdown.propsVehiclesPets.length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOpenDrawer(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                openDrawer === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <span className="text-[11px] text-slate-400 tabular-nums">
          Low-Memory Sequential PDF Slicer Active ({pdfRenderScale.toFixed(1)}x)
        </span>
      </div>

      {/* Three Visual Scene Breakdown Drawers */}
      <div className="divide-y divide-slate-800/90">
        {/* Drawer 1: Characters in This Scene */}
        {showChars && (
          <div className="p-4 sm:px-6 sm:py-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <UserCheck aria-hidden="true" className="w-4 h-4 text-indigo-300" />
                <span>
                  Characters in This Scene ({breakdown.characters.length})
                </span>
              </div>
              {openDrawer !== 'CHARACTERS' && breakdown.characters.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setOpenDrawer((cur) => (cur === 'CHARACTERS' ? 'ALL' : 'CHARACTERS'))
                  }
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200"
                >
                  <span>Focus Characters</span>
                  <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
                </button>
              )}
              {openDrawer === 'CHARACTERS' && (
                <button
                  type="button"
                  onClick={() => setOpenDrawer('ALL')}
                  className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                >
                  <span>Show All Drawers</span>
                  <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {breakdown.characters.length === 0 ? (
              <p className="text-xs text-slate-400">
                Pure environmental / architectural scene — zero human characters on camera in{' '}
                {scenePackage.sceneCode}.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/75 border border-slate-800/90 rounded-lg bg-slate-950/35">
                {breakdown.characters.map((charItem) => {
                  const stored = storedByHandle[charItem.handle];
                  const isCopied = copiedHandle === charItem.handle;

                  return (
                    <div
                      key={charItem.handle}
                      className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        {stored?.previewUrl ? (
                          <img
                            src={stored.previewUrl}
                            alt={`${charItem.characterName} (${charItem.lookId})`}
                            referrerPolicy="no-referrer"
                            className="w-20 h-12 object-cover rounded border border-slate-700 bg-slate-950 shrink-0"
                          />
                        ) : (
                          <div className="w-20 h-12 rounded border border-slate-800 bg-slate-950/90 flex flex-col items-center justify-center text-[11px] font-mono text-amber-300/90 shrink-0 tabular-nums">
                            <span>p. {charItem.pdfPage}</span>
                          </div>
                        )}

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-slate-100">
                              {charItem.characterName}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="font-mono font-semibold text-indigo-300">
                              {charItem.handle}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="font-mono text-slate-400">{charItem.lookId}</span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span
                              className={
                                charItem.status === 'Attached'
                                  ? 'font-medium text-emerald-300'
                                  : 'font-medium text-amber-300'
                              }
                            >
                              {charItem.status}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 line-clamp-1">
                            {charItem.outfitAndVisualSummary}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono tabular-nums [overflow-wrap:anywhere]">
                            {charItem.pdfName} · Page {charItem.pdfPage} · Active in{' '}
                            {charItem.linkedShotIds.length} cut(s)
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyHandle(charItem.handle)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700/80 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          {isCopied ? (
                            <>
                              <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy aria-hidden="true" className="w-3.5 h-3.5 text-indigo-300" />
                              <span>Copy {charItem.handle}</span>
                            </>
                          )}
                        </button>

                        {stored && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadSingleBlob(charItem.handle)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-indigo-200 bg-indigo-500/15 border border-indigo-500/35 hover:bg-indigo-500/25 rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            <Download aria-hidden="true" className="w-3.5 h-3.5" />
                            <span>PNG</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Drawer 2: Scene / Location Plates in This Scene */}
        {showLocs && (
          <div className="p-4 sm:px-6 sm:py-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <MapPin aria-hidden="true" className="w-4 h-4 text-amber-300" />
                <span>
                  Scene / Location Plates in This Scene ({breakdown.locations.length})
                </span>
              </div>
              {openDrawer === 'LOCATIONS' && (
                <button
                  type="button"
                  onClick={() => setOpenDrawer('ALL')}
                  className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                >
                  <span>Show All Drawers</span>
                  <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-800/75 border border-slate-800/90 rounded-lg bg-slate-950/35">
              {breakdown.locations.map((locItem) => {
                const stored = storedByHandle[locItem.handle];
                const isCopied = copiedHandle === locItem.handle;

                return (
                  <div
                    key={locItem.handle}
                    className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {stored?.previewUrl ? (
                        <img
                          src={stored.previewUrl}
                          alt={`${locItem.label} (${locItem.refId})`}
                          referrerPolicy="no-referrer"
                          className="w-20 h-12 object-cover rounded border border-slate-700 bg-slate-950 shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-12 rounded border border-slate-800 bg-slate-950/90 flex items-center justify-center text-[11px] font-mono text-amber-300/90 shrink-0 tabular-nums">
                          p. {locItem.pdfPage}
                        </div>
                      )}

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-100">{locItem.label}</span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="font-mono font-semibold text-indigo-300">
                            {locItem.handle}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="text-slate-300">{locItem.plateRole}</span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span
                            className={
                              locItem.status === 'Attached'
                                ? 'font-medium text-emerald-300'
                                : 'font-medium text-amber-300'
                            }
                          >
                            {locItem.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 line-clamp-1">
                          {locItem.visualDescriptor}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono tabular-nums [overflow-wrap:anywhere]">
                          {locItem.refId} · {locItem.pdfName} · Page {locItem.pdfPage} · Anchors{' '}
                          {locItem.linkedShotIds.length} cut(s)
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyHandle(locItem.handle)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700/80 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        {isCopied ? (
                          <>
                            <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy aria-hidden="true" className="w-3.5 h-3.5 text-indigo-300" />
                            <span>Copy {locItem.handle}</span>
                          </>
                        )}
                      </button>

                      {stored && (
                        <button
                          type="button"
                          onClick={() => void handleDownloadSingleBlob(locItem.handle)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-indigo-200 bg-indigo-500/15 border border-indigo-500/35 hover:bg-indigo-500/25 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download aria-hidden="true" className="w-3.5 h-3.5" />
                          <span>PNG</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Drawer 3: Props, Vehicles & Pets in This Scene */}
        {showProps && (
          <div className="p-4 sm:px-6 sm:py-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Package aria-hidden="true" className="w-4 h-4 text-emerald-300" />
                <span>
                  Props, Vehicles & Pets in This Scene ({breakdown.propsVehiclesPets.length})
                </span>
              </div>
              {openDrawer === 'PROPS' && (
                <button
                  type="button"
                  onClick={() => setOpenDrawer('ALL')}
                  className="inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"
                >
                  <span>Show All Drawers</span>
                  <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {breakdown.propsVehiclesPets.length === 0 ? (
              <p className="text-xs text-slate-400">
                No dedicated hero prop, vehicle, or pet cutaways active in {scenePackage.sceneCode}.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/75 border border-slate-800/90 rounded-lg bg-slate-950/35">
                {breakdown.propsVehiclesPets.map((propItem) => {
                  const stored = storedByHandle[propItem.handle];
                  const isCopied = copiedHandle === propItem.handle;

                  return (
                    <div
                      key={propItem.handle}
                      className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        {stored?.previewUrl ? (
                          <img
                            src={stored.previewUrl}
                            alt={`${propItem.label} (${propItem.refId})`}
                            referrerPolicy="no-referrer"
                            className="w-20 h-12 object-cover rounded border border-slate-700 bg-slate-950 shrink-0"
                          />
                        ) : (
                          <div className="w-20 h-12 rounded border border-slate-800 bg-slate-950/90 flex items-center justify-center text-[11px] font-mono text-amber-300/90 shrink-0 tabular-nums">
                            p. {propItem.pdfPage}
                          </div>
                        )}

                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-slate-100">{propItem.label}</span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="font-mono font-semibold text-indigo-300">
                              {propItem.handle}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="text-slate-400">{propItem.sourceOrigin}</span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span
                              className={
                                propItem.status === 'Attached'
                                  ? 'font-medium text-emerald-300'
                                  : 'font-medium text-amber-300'
                              }
                            >
                              {propItem.status}
                            </span>
                          </div>

                          <p className="text-[11px] text-slate-400 font-mono tabular-nums [overflow-wrap:anywhere]">
                            {propItem.refId} · {propItem.pdfName} · Page {propItem.pdfPage}
                          </p>

                          {propItem.linkedSayDogSeeDogBeats.length > 0 && (
                            <p className="text-xs text-slate-300 [overflow-wrap:anywhere]">
                              <Layers
                                aria-hidden="true"
                                className="inline w-3 h-3 mr-1 text-emerald-300"
                              />
                              <span className="font-medium text-slate-200">
                                Linked &ldquo;Say Dog, See Dog&rdquo; Beats:
                              </span>{' '}
                              {propItem.linkedSayDogSeeDogBeats
                                .slice(0, 4)
                                .map((b) => `${b.shotId} (${b.shotPurpose})`)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyHandle(propItem.handle)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700/80 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
                        >
                          {isCopied ? (
                            <>
                              <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy aria-hidden="true" className="w-3.5 h-3.5 text-indigo-300" />
                              <span>Copy {propItem.handle}</span>
                            </>
                          )}
                        </button>

                        {stored && (
                          <button
                            type="button"
                            onClick={() => void handleDownloadSingleBlob(propItem.handle)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-indigo-200 bg-indigo-500/15 border border-indigo-500/35 hover:bg-indigo-500/25 rounded-md transition-colors whitespace-nowrap shrink-0"
                          >
                            <Download aria-hidden="true" className="w-3.5 h-3.5" />
                            <span>PNG</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
