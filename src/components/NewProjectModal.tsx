// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useRef, useState } from 'react';
import { ingestSingleOrBatchIngredients } from '../lib/ingredientAutoPopulator';
import {
  commitRevisedScreenplayToProject,
  exportProjectPackAsEditableFountainText,
} from '../lib/projectCommitDiff';
import {
  buildProjectPackFromScreenplayAndPdfs,
  extractPdfPagesTextSafely,
  refineProjectPackWithGemini,
} from '../lib/projectOnboarder';
import { fdxXmlToFountainText, isLikelyFdxXml } from '../lib/scriptcraft/scriptDoc';
import { resolveActiveGeminiApiKey } from '../lib/studioSettingsStore';
import {
  ingestLinkedPlatesFromFileList,
  mergeLinkedPlatesIntoProject,
} from '../services/plateLinkingService';
import {
  getFileDisplayPath,
  inspectProjectAssets,
  readDroppedDataTransferFiles,
} from '../services/projectFolderInspector';
import {
  CAMERA_LOCK_PRESETS,
  type CameraLockPresetId,
  type ProjectPack,
  VISUAL_STYLE_PRESETS,
  type VisualStylePresetId,
} from '../types/projectPack';
import { isAllowedFlowImagePlateFile } from '../utils/exportSafe';
import { isZipArchiveFile } from '../utils/zipReader';

export type ProjectModalTab = 'NEW_PROJECT' | 'COMMIT_DIFF';

interface NewProjectModalProps {
  isOpen: boolean;
  initialTab: ProjectModalTab;
  activeProject: ProjectPack;
  pdfRenderScale: number;
  aiModelsEnabled?: boolean;
  onClose: () => void;
  onProjectCreated: (newProject: ProjectPack, statusBanner: string) => void;
  onProjectCommitted: (updatedProject: ProjectPack, commitSummaryBanner: string) => void;
  onBlobCacheChanged: () => void;
}

const SAMPLE_FOUNTAIN_STARTER = `Title: Harbor Light Study

INT. HARBOR DRAFTING STUDIO - MORNING

ELENA sits at a wide pine drafting table overlooking the foggy pier. She opens a worn sketchbook and sharpens a stick of vine charcoal.

ELENA
Every tide leaves a clean line on the pilings if you wait ten minutes.

MARCUS steps through the doorway carrying two ceramic coffee mugs and sets one beside the brass compass.

MARCUS
Harbor master says the ferry clears the breakwater at noon.

EXT. STONE BREAKWATER PIER - DAY

Elena walks along the wet granite blocks holding the sketchbook closed against the sea breeze.`;

function deduplicateFiles(files: readonly File[]): File[] {
  const seen = new Set<string>();
  const out: File[] = [];
  for (const f of files) {
    const key = `${getFileDisplayPath(f).toLowerCase()}::${f.size}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  isOpen,
  initialTab,
  activeProject,
  pdfRenderScale,
  aiModelsEnabled = true,
  onClose,
  onProjectCreated,
  onProjectCommitted,
  onBlobCacheChanged,
}) => {
  const [tab, setTab] = useState<ProjectModalTab>(initialTab);

  // New Project state
  const [projectTitle, setProjectTitle] = useState('');
  const [visualStylePreset, setVisualStylePreset] =
    useState<VisualStylePresetId>('GHIBLI_1980S_2D_CEL_GOUACHE');
  const [cameraLockPreset, setCameraLockPreset] =
    useState<CameraLockPresetId>('LOCKED_2D_MULTIPLANE');
  const [customStyleNotes, setCustomStyleNotes] = useState('');
  const [screenplayText, setScreenplayText] = useState('');
  const [charPdfFiles, setCharPdfFiles] = useState<File[]>([]);
  const [scenePdfFiles, setScenePdfFiles] = useState<File[]>([]);
  const [plateImageFiles, setPlateImageFiles] = useState<File[]>([]);
  const [inspectionSummary, setInspectionSummary] = useState<string | null>(null);
  const [inspectionWarnings, setInspectionWarnings] = useState<string[]>([]);
  const [isDragOverAssets, setIsDragOverAssets] = useState(false);
  const [runGeminiOnboard, setRunGeminiOnboard] = useState(false);

  // Commit Diff state
  const [revisedScriptText, setRevisedScriptText] = useState('');
  const [commitExtraPlateFiles, setCommitExtraPlateFiles] = useState<File[]>([]);
  const [runTargetedGeminiDiff, setRunTargetedGeminiDiff] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [progressNote, setProgressNote] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scriptFileRef = useRef<HTMLInputElement | null>(null);
  const folderInspectRef = useRef<HTMLInputElement | null>(null);
  const zipOrMixedRef = useRef<HTMLInputElement | null>(null);
  const diffFileRef = useRef<HTMLInputElement | null>(null);
  const commitPlatesRef = useRef<HTMLInputElement | null>(null);
  const asyncAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      asyncAbortRef.current?.abort();
      return;
    }
    setTab(initialTab);
    setErrorMessage(null);
    setProgressNote(null);
    setIsDragOverAssets(false);
    if (initialTab === 'COMMIT_DIFF') {
      setRevisedScriptText(exportProjectPackAsEditableFountainText(activeProject));
      setCommitExtraPlateFiles([]);
    }
  }, [isOpen, initialTab, activeProject]);

  useEffect(() => {
    return () => {
      asyncAbortRef.current?.abort();
    };
  }, []);

  if (!isOpen) return null;

  const canUseAiModels = aiModelsEnabled && Boolean(resolveActiveGeminiApiKey().apiKey);

  const handleInspectAssetFiles = async (rawFiles: FileList | readonly File[] | null) => {
    if (!rawFiles || rawFiles.length === 0) return;
    setErrorMessage(null);
    setInspectionWarnings([]);
    setProgressNote('Inspecting folder / .zip assets (0 AI calls)...');

    try {
      const inspected = await inspectProjectAssets(rawFiles);
      if (inspected.primaryScreenplayFile && inspected.screenplayText.trim()) {
        if (tab === 'COMMIT_DIFF') {
          setRevisedScriptText(inspected.screenplayText);
        } else {
          setScreenplayText(inspected.screenplayText);
          if (!projectTitle.trim() && inspected.inferredProjectTitle) {
            setProjectTitle(inspected.inferredProjectTitle);
          }
        }
      }

      if (tab === 'COMMIT_DIFF') {
        if (inspected.plateImageFiles.length > 0) {
          setCommitExtraPlateFiles((prev) => deduplicateFiles([...prev, ...inspected.plateImageFiles]));
        }
      } else {
        setCharPdfFiles(inspected.characterPdfFiles);
        setScenePdfFiles(inspected.scenePdfFiles);
        setPlateImageFiles(inspected.plateImageFiles);
        if (!projectTitle.trim() && inspected.inferredProjectTitle) {
          setProjectTitle(inspected.inferredProjectTitle);
        }
      }

      setInspectionSummary(inspected.summaryText);
      setInspectionWarnings(inspected.warnings);

      if (inspected.warnings.length > 0 && inspected.totalInspectedCount === 0) {
        setErrorMessage(inspected.warnings.join(' '));
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to inspect selected folder or .zip archive.');
    } finally {
      setProgressNote(null);
    }
  };

  const handleLoadTextFile = async (
    file: File | undefined,
    setter: (text: string) => void,
    inferTitle?: boolean,
  ) => {
    if (!file) return;
    if (isZipArchiveFile(file)) {
      await handleInspectAssetFiles([file]);
      return;
    }
    try {
      const rawTxt = await file.text();
      const txt =
        file.name.toLowerCase().endsWith('.fdx') || isLikelyFdxXml(rawTxt)
          ? fdxXmlToFountainText(rawTxt)
          : rawTxt;
      setter(txt);
      if (inferTitle && !projectTitle.trim()) {
        const cleanBase = file.name.replace(/\.(?:fountain|fdx|txt|md|spmd)$/i, '').replace(/[_-]+/g, ' ');
        setProjectTitle(cleanBase.trim());
      }
      setErrorMessage(null);
    } catch {
      setErrorMessage('Could not read the selected screenplay text file.');
    }
  };

  const handleClearDetectedAssets = () => {
    setCharPdfFiles([]);
    setScenePdfFiles([]);
    setPlateImageFiles([]);
    setInspectionSummary(null);
    setInspectionWarnings([]);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screenplayText.trim()) {
      setErrorMessage('Paste a .fountain / .txt screenplay, inspect a project folder/.zip, or load the sample script first.');
      return;
    }

    asyncAbortRef.current?.abort();
    const controller = new AbortController();
    asyncAbortRef.current = controller;

    setIsBusy(true);
    setErrorMessage(null);
    setProgressNote('Extracting optional reference PDF index tables...');

    try {
      const charOnlyPdfs = charPdfFiles.filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
      );
      const sceneOnlyPdfs = scenePdfFiles.filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
      );
      const allPdfFiles = deduplicateFiles([...charOnlyPdfs, ...sceneOnlyPdfs]);
      const allImagePlates = deduplicateFiles([
        ...plateImageFiles,
        ...charPdfFiles.filter((f) => isAllowedFlowImagePlateFile(f)),
        ...scenePdfFiles.filter((f) => isAllowedFlowImagePlateFile(f)),
      ]);

      const [characterPdfPages, scenePdfPages] = await Promise.all([
        extractPdfPagesTextSafely(charOnlyPdfs),
        extractPdfPagesTextSafely(sceneOnlyPdfs),
      ]);
      if (controller.signal.aborted) return;

      setProgressNote('Building deterministic ProjectPack & 12-Trigger roadmap...');
      let builtPack = buildProjectPackFromScreenplayAndPdfs({
        projectTitle: projectTitle.trim() || 'Untitled Feature Film',
        visualStylePreset,
        customStyleNotes,
        cameraLockPreset,
        screenplayText,
        characterPdfPages,
        scenePdfPages,
      });

      let linkedPlatesCount = 0;
      let linkedPlatesScenes = 0;
      let didUpdateBlobs = false;

      if (allPdfFiles.length > 0) {
        setProgressNote('Slicing reference PDF plates sequentially into IndexedDB...');
        const ingested = await ingestSingleOrBatchIngredients({
          files: allPdfFiles,
          project: builtPack,
          activeSceneNumber: 1,
          renderScale: pdfRenderScale,
          allowAiModels: aiModelsEnabled,
          signal: controller.signal,
          onFileProgress: (idx, total, name) =>
            setProgressNote(`Slicing ingredient PDF ${idx}/${total}: ${name}...`),
        });
        if (controller.signal.aborted) return;
        builtPack = ingested.updatedProject;
        didUpdateBlobs = true;
      }

      if (allImagePlates.length > 0) {
        setProgressNote(
          `Auto-matching & linking ${allImagePlates.length} reference image plates across ${builtPack.scenes.length} scenes (0 AI calls)...`,
        );
        const plateResult = await ingestLinkedPlatesFromFileList(allImagePlates, builtPack);
        if (controller.signal.aborted) return;
        if (plateResult.linkedRecords.length > 0) {
          builtPack = mergeLinkedPlatesIntoProject(builtPack, plateResult.linkedRecords);
          linkedPlatesCount = plateResult.linkedRecords.length;
          linkedPlatesScenes = plateResult.matchedSceneCount;
          didUpdateBlobs = true;
        }
      }

      if (didUpdateBlobs) {
        onBlobCacheChanged();
      }

      let statusBanner =
        linkedPlatesCount > 0
          ? `Created "${builtPack.projectTitle}" (${builtPack.scenes.length} scenes · auto-linked ${linkedPlatesCount} reference plate${linkedPlatesCount === 1 ? '' : 's'} across ${linkedPlatesScenes} scene${linkedPlatesScenes === 1 ? '' : 's'}).`
          : `Created "${builtPack.projectTitle}" (${builtPack.scenes.length} scenes ready for Google Flow).`;

      if (runGeminiOnboard && canUseAiModels && !controller.signal.aborted) {
        setProgressNote('Running Gemini Smart-Bible pass in 20-scene batches...');
        const refined = await refineProjectPackWithGemini(builtPack, {
          batchSize: 20,
          onBatchProgress: (done, total) =>
            setProgressNote(`Gemini Smart-Bible batch ${done}/${total}...`),
        });
        if (controller.signal.aborted) return;
        builtPack = refined.pack;
        statusBanner = `${statusBanner} ${refined.statusMessage}`;
      }

      if (controller.signal.aborted) return;
      onProjectCreated(builtPack, statusBanner);
      onClose();
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed onboarding project.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsBusy(false);
        setProgressNote(null);
      }
    }
  };

  const handleCommitRevisedScript = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisedScriptText.trim()) {
      setErrorMessage('Provide revised .fountain or .txt screenplay text to diff and commit.');
      return;
    }

    asyncAbortRef.current?.abort();
    const controller = new AbortController();
    asyncAbortRef.current = controller;

    setIsBusy(true);
    setErrorMessage(null);
    setProgressNote('Running Git-style LCS scene fingerprint diff & rebinding reference plates...');

    try {
      const diffResult = await commitRevisedScreenplayToProject({
        currentProject: activeProject,
        revisedScreenplayText: revisedScriptText,
        runTargetedGeminiEnrichment: runTargetedGeminiDiff && canUseAiModels,
      });
      if (controller.signal.aborted) return;

      let committedPack = diffResult.updatedProject;
      let extraPlatesBanner = '';

      if (commitExtraPlateFiles.length > 0) {
        setProgressNote(
          `Linking ${commitExtraPlateFiles.length} updated reference plates onto revised scenes...`,
        );
        const linkedRes = await ingestLinkedPlatesFromFileList(commitExtraPlateFiles, committedPack);
        if (controller.signal.aborted) return;
        if (linkedRes.linkedRecords.length > 0) {
          committedPack = mergeLinkedPlatesIntoProject(committedPack, linkedRes.linkedRecords);
          onBlobCacheChanged();
          extraPlatesBanner = ` · +${linkedRes.linkedRecords.length} plate${
            linkedRes.linkedRecords.length === 1 ? '' : 's'
          } linked`;
        }
      }

      onProjectCommitted(
        committedPack,
        `Script Commit (${activeProject.projectTitle}): ${diffResult.commitSummaryBanner}${extraPlatesBanner}`,
      );
      onClose();
    } catch (err) {
      if (!controller.signal.aborted) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed committing script revision.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsBusy(false);
        setProgressNote(null);
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Film Project Onboarding and Git-Diff Script Commit"
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#22304a] bg-[#0c121e] text-slate-100">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1d2940] px-6 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTab('NEW_PROJECT');
                setErrorMessage(null);
              }}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'NEW_PROJECT'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[#121a2b] text-slate-300 hover:text-white'
              }`}
            >
              + New Film Project
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('COMMIT_DIFF');
                setErrorMessage(null);
                if (!revisedScriptText.trim()) {
                  setRevisedScriptText(exportProjectPackAsEditableFountainText(activeProject));
                }
              }}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'COMMIT_DIFF'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[#121a2b] text-slate-300 hover:text-white'
              }`}
            >
              Update Script / Git-Diff Commit ({activeProject.projectTitle})
            </button>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="rounded-lg border border-[#25344f] bg-[#121a2b] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-[#182338] hover:text-white whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mx-6 mt-4 rounded-lg border border-rose-500/40 bg-rose-950/50 px-4 py-2.5 text-xs text-rose-200"
          >
            {errorMessage}
          </div>
        )}

        {progressNote && (
          <div
            role="status"
            className="mx-6 mt-4 rounded-lg border border-indigo-500/40 bg-indigo-950/50 px-4 py-2.5 text-xs text-indigo-200"
          >
            {progressNote}
          </div>
        )}

        {tab === 'NEW_PROJECT' ? (
          <form onSubmit={handleCreateProject} className="flex-1 space-y-4 overflow-y-auto p-6">
            {/* Zero-API Project Folder / .zip Inspector Dropzone */}
            <div
              data-testid="project-asset-dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOverAssets(true);
              }}
              onDragLeave={() => setIsDragOverAssets(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOverAssets(false);
                void readDroppedDataTransferFiles(e.dataTransfer).then((files) =>
                  handleInspectAssetFiles(files),
                );
              }}
              className={`rounded-lg border border-dashed p-3.5 transition-colors ${
                isDragOverAssets
                  ? 'border-indigo-400 bg-indigo-950/35'
                  : 'border-[#2b3c5c] bg-[#090d16]'
              }`}
            >
              <input
                ref={folderInspectRef}
                type="file"
                multiple
                {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                aria-label="Inspect Project Folder"
                onChange={(e) => {
                  const picked = e.target.files ? Array.from(e.target.files) : [];
                  e.target.value = '';
                  void handleInspectAssetFiles(picked);
                }}
                className="hidden"
              />
              <input
                ref={zipOrMixedRef}
                type="file"
                accept=".zip,.fountain,.fdx,.spmd,.txt,.md,.pdf,.png,.jpg,.jpeg,.webp"
                multiple
                aria-label="Inspect .zip Archive or Project Files"
                onChange={(e) => {
                  const picked = e.target.files ? Array.from(e.target.files) : [];
                  e.target.value = '';
                  void handleInspectAssetFiles(picked);
                }}
                className="hidden"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-100">
                    Auto-Inspect Project Folder or .zip Archive (No API Key Required)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Drop or browse a folder or .zip — automatically detects your screenplay, reference PDFs, and .png/.jpg/.webp plates, links shots &amp; scenes, and skips unrelated files.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => folderInspectRef.current?.click()}
                    className="rounded-md border border-[#2c4063] bg-[#142038] px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-[#1b2b4a] whitespace-nowrap shrink-0"
                  >
                    Inspect Folder…
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => zipOrMixedRef.current?.click()}
                    className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
                  >
                    Inspect .zip / Mixed Files…
                  </button>
                </div>
              </div>

              {(inspectionSummary ||
                plateImageFiles.length > 0 ||
                charPdfFiles.length > 0 ||
                scenePdfFiles.length > 0) && (
                <div
                  data-testid="project-inspection-summary"
                  className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/30 bg-emerald-950/25 px-3 py-2 text-[11px] text-emerald-200"
                >
                  <span>
                    {inspectionSummary ??
                      `Ready to auto-populate: ${charPdfFiles.length} Character sheet(s) · ${scenePdfFiles.length} Scene sheet(s) · ${plateImageFiles.length} Reference Image Plate(s).`}
                  </span>
                  <button
                    type="button"
                    onClick={handleClearDetectedAssets}
                    className="text-[11px] font-medium text-slate-300 hover:text-white underline shrink-0"
                  >
                    Clear attached assets
                  </button>
                </div>
              )}

              {inspectionWarnings.length > 0 && (
                <div className="mt-2 rounded-md border border-amber-500/40 bg-amber-950/35 px-3 py-1.5 text-[11px] text-amber-200">
                  {inspectionWarnings.join(' ')}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="new-project-title"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Film Project Title
                </label>
                <input
                  id="new-project-title"
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="e.g. Harbor Light Study"
                  className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-project-style"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Visual Style Lock
                </label>
                <select
                  id="new-project-style"
                  value={visualStylePreset}
                  onChange={(e) => setVisualStylePreset(e.target.value as VisualStylePresetId)}
                  className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                >
                  {VISUAL_STYLE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="new-project-camera"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Camera Stand Lock
                </label>
                <select
                  id="new-project-camera"
                  value={cameraLockPreset}
                  onChange={(e) => setCameraLockPreset(e.target.value as CameraLockPresetId)}
                  className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                >
                  {CAMERA_LOCK_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="new-project-style-notes"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Optional Custom Style Notes
                </label>
                <input
                  id="new-project-style-notes"
                  type="text"
                  value={customStyleNotes}
                  onChange={(e) => setCustomStyleNotes(e.target.value)}
                  placeholder="Optional palette, era grain, or lens texture note..."
                  className="w-full rounded-lg border border-[#24324c] bg-[#090d16] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="new-project-fountain"
                  className="text-xs font-semibold text-slate-300"
                >
                  Full Screenplay (.fountain or .txt · 1 to 200+ Scenes)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={scriptFileRef}
                    type="file"
                    accept=".fountain,.fdx,.txt,.md,.spmd,.zip"
                    onChange={(e) =>
                      void handleLoadTextFile(e.target.files?.[0], setScreenplayText, true)
                    }
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => scriptFileRef.current?.click()}
                    className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-[#182338] whitespace-nowrap shrink-0"
                  >
                    Upload .fountain / .fdx / .txt
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProjectTitle('Harbor Light Study');
                      setScreenplayText(SAMPLE_FOUNTAIN_STARTER);
                    }}
                    className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-[#182338] whitespace-nowrap shrink-0"
                  >
                    Load 2-Scene Sample
                  </button>
                </div>
              </div>
              <textarea
                id="new-project-fountain"
                rows={7}
                value={screenplayText}
                onChange={(e) => setScreenplayText(e.target.value)}
                placeholder="Paste your .fountain or standard INT./EXT. screenplay here..."
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#1f2c44] bg-[#090d16] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-200">
                    Optional Character Reference PDFs / PNGs
                  </label>
                  {charPdfFiles.length > 0 && (
                    <span className="text-[11px] font-medium text-emerald-300 tabular-nums">
                      {charPdfFiles.length} queued
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Auto-parses Page-1 Look Index &amp; auto-links .png/.jpg/.webp plates to Character shots
                </p>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  multiple
                  aria-label="Upload Character Reference PDFs"
                  onChange={(e) => setCharPdfFiles(Array.from(e.target.files ?? []))}
                  className="mt-2 block w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-[#162033] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-200 hover:file:bg-[#1e2c45]"
                />
              </div>

              <div className="rounded-lg border border-[#1f2c44] bg-[#090d16] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-200">
                    Optional Scene, 360° &amp; Prop Reference PDFs / PNGs
                  </label>
                  {(scenePdfFiles.length > 0 || plateImageFiles.length > 0) && (
                    <span className="text-[11px] font-medium text-emerald-300 tabular-nums">
                      {scenePdfFiles.length} PDF · {plateImageFiles.length} plate
                      {plateImageFiles.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Auto-wires room plates &amp; Flow slots across every matching screenplay scene
                </p>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  multiple
                  aria-label="Upload Scene Reference PDFs"
                  onChange={(e) => setScenePdfFiles(Array.from(e.target.files ?? []))}
                  className="mt-2 block w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-[#162033] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-200 hover:file:bg-[#1e2c45]"
                />
              </div>
            </div>

            {canUseAiModels && (
              <label className="flex items-center gap-2.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={runGeminiOnboard}
                  onChange={(e) => setRunGeminiOnboard(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-indigo-500"
                />
                <span>
                  Also run optional Gemini Smart-Bible pass (~20 scenes/batch) for hero-prop &amp;
                  pacing refinement
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-3 border-t border-[#1d2940] pt-4">
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="rounded-lg border border-[#25344f] bg-[#121a2b] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="rounded-lg bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isBusy ? 'Building ProjectPack...' : 'Create Film Project'}
              </button>
            </div>
          </form>
        ) : (
          <form
            onSubmit={handleCommitRevisedScript}
            className="flex-1 space-y-4 overflow-y-auto p-6"
          >
            <div className="rounded-lg border border-[#1f2c44] bg-[#090d16] p-3.5 text-xs text-slate-300">
              <p className="font-semibold text-slate-100">
                Git-Style LCS Screenplay Diff for “{activeProject.projectTitle}” (
                {activeProject.scenes.length} current scenes)
              </p>
              <p className="mt-1 text-slate-400">
                Matches scenes by normalized slugline + content fingerprint rather than naive scene
                number. Inserting or deleting an early scene shifts downstream scene numbers while
                preserving custom shots, rendered checkmarks, @Ingredient bindings, and auto-rebinding
                linked Reference Plates onto updated scenes.
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="commit-diff-textarea"
                  className="text-xs font-semibold text-slate-300"
                >
                  Revised Full Screenplay (.fountain / .txt or .zip)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={diffFileRef}
                    type="file"
                    accept=".fountain,.fdx,.txt,.md,.spmd,.zip"
                    onChange={(e) =>
                      void handleLoadTextFile(e.target.files?.[0], setRevisedScriptText, false)
                    }
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => diffFileRef.current?.click()}
                    className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-[#182338] whitespace-nowrap shrink-0"
                  >
                    Load Revised .fountain / .fdx / .zip
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRevisedScriptText(exportProjectPackAsEditableFountainText(activeProject))
                    }
                    className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-[#182338] whitespace-nowrap shrink-0"
                  >
                    Reset to Current Project Script
                  </button>
                </div>
              </div>
              <textarea
                id="commit-diff-textarea"
                rows={11}
                value={revisedScriptText}
                onChange={(e) => setRevisedScriptText(e.target.value)}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] p-3 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="rounded-lg border border-[#1f2c44] bg-[#090d16] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-200">
                    Optional Additional Reference Plates (.png / .jpg / .webp or .zip)
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Existing linked plates automatically rebind to shifted/new scenes; attach any new plates here too.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={commitPlatesRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.zip"
                    multiple
                    aria-label="Attach Updated Reference Plates"
                    onChange={(e) => {
                      const picked = e.target.files ? Array.from(e.target.files) : [];
                      e.target.value = '';
                      if (picked.length > 0) {
                        void handleInspectAssetFiles(picked);
                      }
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => commitPlatesRef.current?.click()}
                    className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-[#182338] whitespace-nowrap shrink-0"
                  >
                    Attach Plates / .zip…
                  </button>
                  {commitExtraPlateFiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCommitExtraPlateFiles([])}
                      className="text-[11px] text-slate-400 hover:text-white underline"
                    >
                      Clear ({commitExtraPlateFiles.length})
                    </button>
                  )}
                </div>
              </div>
            </div>

            {canUseAiModels && (
              <label className="flex items-center gap-2.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={runTargetedGeminiDiff}
                  onChange={(e) => setRunTargetedGeminiDiff(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-indigo-500"
                />
                <span>
                  Run targeted Gemini refinement strictly on modified and newly inserted scenes
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-3 border-t border-[#1d2940] pt-4">
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="rounded-lg border border-[#25344f] bg-[#121a2b] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="rounded-lg bg-amber-400 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isBusy ? 'Diffing & Merging Scenes...' : 'Commit Script Changes (Git Diff)'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
