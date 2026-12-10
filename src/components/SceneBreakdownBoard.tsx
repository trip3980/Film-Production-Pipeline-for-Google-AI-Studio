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
import { handleToImagePlateFilename } from '../services/dualPromptCompiler';
import { copyTextSafe } from '../utils/exportSafe';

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
    'CHARACTERS',
  );
  const [storedByHandle, setStoredByHandle] = useState<
    Record<string, { record: StoredIngredientBlobRecord; previewUrl: string }>
  >({});
  const [isIngesting, setIsIngesting] = useState(false);
  const [ingestStatus, setIngestStatus] = useState<string | null>(null);
  const [pdfWarningBanner, setPdfWarningBanner] = useState<string | null>(null);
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
    const rawFiles = Array.from(fileList);
    const hasPdf = rawFiles.some(
      (f) => f.name.toLowerCase().endsWith('.pdf') || f.type === 'application/pdf',
    );
    const files = rawFiles.filter(
      (f) => !f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf',
    );
    if (hasPdf) {
      setPdfWarningBanner(
        'Google Flow only accepts image files (.png, .jpg, .webp) as Ingredients — select your converted PNG/JPG reference sheet plates.',
      );
    } else {
      setPdfWarningBanner(null);
    }
    if (files.length === 0) {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    ingestAbortRef.current?.abort();
    const controller = new AbortController();
    ingestAbortRef.current = controller;

    setIsIngesting(true);
    setIngestStatus(`Binding 1/${files.length} reference image plate(s)...`);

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
    const ok = await copyTextSafe(handle);
    if (ok) {
      setCopiedHandle(handle);
      window.setTimeout(() => {
        setCopiedHandle((cur) => (cur === handle ? null : cur));
      }, 1400);
    } else {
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
      className="scroll-mt-16 bg-[#14161c] border border-[#252830] rounded-[6px] overflow-hidden"
    >
      {/* Clean Header & Sheet Generator Triggers */}
      <div className="px-4 py-3 border-b border-[#252830] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="scene-breakdown-heading" className="text-sm font-semibold text-slate-100">
            @Ingredients &amp; Reference Image Plates · {scenePackage.sceneCode}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {attachedInActiveSceneCount}/{scenePackage.activeIngredientsUsed.length} image plates attached ·{' '}
            {breakdown.characters.length} characters · {breakdown.locations.length} rooms ·{' '}
            {breakdown.propsVehiclesPets.length} props &amp; pets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 max-w-full">
          <button
            type="button"
            onClick={() => onOpenReferencePromptModal('CHARACTER')}
            className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] hover:bg-[#252830] border border-[#2c303a] rounded-[3px] transition-colors whitespace-nowrap"
          >
            <FileCode2 aria-hidden="true" className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
            <span>Character Sheet + Code</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenReferencePromptModal('SCENE')}
            className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] hover:bg-[#252830] border border-[#2c303a] rounded-[3px] transition-colors whitespace-nowrap"
          >
            <FileCode2 aria-hidden="true" className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>Scene &amp; 360° Sheet + Code</span>
          </button>
        </div>
      </div>

      {/* Quiet Drag-and-Drop Ingredient Uploader */}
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
        className="px-4 py-2.5 bg-[#101218] border-b border-[#252830] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
      >
        <div className="space-y-1 min-w-0 flex-1">
          <p className="text-xs text-slate-300">
            Drop <span className="font-mono text-[#60a5fa]">.png</span>,{' '}
            <span className="font-mono text-[#60a5fa]">.jpg</span>, or{' '}
            <span className="font-mono text-[#60a5fa]">.webp</span> Reference Image Plates to bind
            directly to <span className="font-mono text-slate-200">@Handles</span> across scenes 1–
            {project.scenes.length} (Google Flow accepts image files only, never PDFs).
          </p>
          {pdfWarningBanner && (
            <div
              role="alert"
              data-testid="pdf-flow-image-only-banner"
              className="px-2.5 py-1.5 rounded-[4px] border border-amber-400/45 bg-amber-950/45 text-xs font-medium text-amber-200 flex items-center justify-between gap-2"
            >
              <span>{pdfWarningBanner}</span>
              <button
                type="button"
                onClick={() => setPdfWarningBanner(null)}
                className="text-[11px] font-semibold text-amber-300 hover:text-white shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}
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
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            multiple
            onChange={(e) => void handleFilesSelected(e.target.files)}
            className="sr-only"
          />
          <button
            type="button"
            disabled={isIngesting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-7 items-center gap-1.5 px-3 text-xs font-medium text-white bg-[#2d81ff] hover:bg-[#3b8bff] disabled:opacity-50 rounded-[3px] transition-colors whitespace-nowrap shrink-0"
          >
            <FileUp aria-hidden="true" className="w-3.5 h-3.5" />
            <span>{isIngesting ? 'Binding…' : '+ Upload Image Plates'}</span>
          </button>

          {attachedInActiveSceneCount > 0 && (
            <button
              type="button"
              onClick={() => void handleDownloadActiveSceneZip()}
              className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] hover:bg-[#252830] border border-[#2c303a] rounded-[3px] transition-colors whitespace-nowrap shrink-0 tabular-nums"
            >
              <Download aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
              <span>Export Plates ZIP ({attachedInActiveSceneCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="px-4 py-2 bg-[#12141a] border-b border-[#252830] flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Filter scene breakdown drawers"
          className="flex flex-wrap items-center gap-1"
        >
          {(
            [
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
                label: `Props & Pets (${breakdown.propsVehiclesPets.length})`,
              },
              { id: 'ALL', label: 'All' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setOpenDrawer(tab.id)}
              className={`h-7 px-2.5 text-xs font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                openDrawer === tab.id
                  ? 'bg-[#2d81ff] text-white'
                  : 'text-slate-400 hover:bg-[#1e1f22] hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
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
                          <div className="w-20 h-12 rounded border border-slate-800 bg-slate-950/90 flex flex-col items-center justify-center text-[10.5px] font-mono text-emerald-300/90 shrink-0 px-1 text-center">
                            <span>PNG Plate</span>
                          </div>
                        )}

                        <div
                          title={`Image Plate: ${handleToImagePlateFilename(charItem.handle)} · ${charItem.lookId}`}
                          className="min-w-0 space-y-0.5"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-slate-100">
                              {charItem.characterName}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="font-mono font-semibold text-[#60a5fa]">
                              {charItem.handle}
                            </span>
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
                            <span className="text-[11px] text-slate-500 tabular-nums">
                              · {charItem.linkedShotIds.length} cuts
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 line-clamp-1">
                            {charItem.outfitAndVisualSummary}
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
                        <div className="w-20 h-12 rounded border border-slate-800 bg-slate-950/90 flex items-center justify-center text-[10.5px] font-mono text-emerald-300/90 shrink-0 px-1 text-center">
                          PNG Plate
                        </div>
                      )}

                      <div
                        title={`Image Plate: ${handleToImagePlateFilename(locItem.handle)} · ${locItem.refId}`}
                        className="min-w-0 space-y-0.5"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-slate-100">{locItem.label}</span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="font-mono font-semibold text-[#60a5fa]">
                            {locItem.handle}
                          </span>
                          <span aria-hidden="true" className="text-slate-600">
                            ·
                          </span>
                          <span className="text-slate-400">{locItem.plateRole}</span>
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
                        <p className="text-xs text-slate-400 line-clamp-1">
                          {locItem.visualDescriptor}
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
                          <div className="w-20 h-12 rounded border border-slate-800 bg-slate-950/90 flex items-center justify-center text-[10.5px] font-mono text-emerald-300/90 shrink-0 px-1 text-center">
                            PNG Plate
                          </div>
                        )}

                        <div
                          title={`Image Plate: ${handleToImagePlateFilename(propItem.handle)} · ${propItem.refId}`}
                          className="min-w-0 space-y-0.5"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-slate-100">{propItem.label}</span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="font-mono font-semibold text-[#60a5fa]">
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

                          {propItem.linkedSayDogSeeDogBeats.length > 0 && (
                            <p className="text-xs text-slate-400 truncate">
                              Linked beats:{' '}
                              {propItem.linkedSayDogSeeDogBeats
                                .slice(0, 4)
                                .map((b) => b.shotId)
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
