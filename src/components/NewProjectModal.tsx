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
import { resolveActiveGeminiApiKey } from '../lib/studioSettingsStore';
import {
  CAMERA_LOCK_PRESETS,
  type CameraLockPresetId,
  type ProjectPack,
  VISUAL_STYLE_PRESETS,
  type VisualStylePresetId,
} from '../types/projectPack';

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
  const [runGeminiOnboard, setRunGeminiOnboard] = useState(false);

  // Commit Diff state
  const [revisedScriptText, setRevisedScriptText] = useState('');
  const [runTargetedGeminiDiff, setRunTargetedGeminiDiff] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [progressNote, setProgressNote] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scriptFileRef = useRef<HTMLInputElement | null>(null);
  const diffFileRef = useRef<HTMLInputElement | null>(null);
  const asyncAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      asyncAbortRef.current?.abort();
      return;
    }
    setTab(initialTab);
    setErrorMessage(null);
    setProgressNote(null);
    if (initialTab === 'COMMIT_DIFF') {
      setRevisedScriptText(exportProjectPackAsEditableFountainText(activeProject));
    }
  }, [isOpen, initialTab, activeProject]);

  useEffect(() => {
    return () => {
      asyncAbortRef.current?.abort();
    };
  }, []);

  if (!isOpen) return null;

  const canUseAiModels = aiModelsEnabled && Boolean(resolveActiveGeminiApiKey().apiKey);

  const handleLoadTextFile = async (
    file: File | undefined,
    setter: (text: string) => void,
    inferTitle?: boolean,
  ) => {
    if (!file) return;
    try {
      const txt = await file.text();
      setter(txt);
      if (inferTitle && !projectTitle.trim()) {
        const cleanBase = file.name.replace(/\.(?:fountain|txt|md|spmd)$/i, '').replace(/[_-]+/g, ' ');
        setProjectTitle(cleanBase.trim());
      }
      setErrorMessage(null);
    } catch {
      setErrorMessage('Could not read the selected screenplay text file.');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screenplayText.trim()) {
      setErrorMessage('Paste a .fountain / .txt screenplay or load a sample script first.');
      return;
    }

    asyncAbortRef.current?.abort();
    const controller = new AbortController();
    asyncAbortRef.current = controller;

    setIsBusy(true);
    setErrorMessage(null);
    setProgressNote('Extracting optional reference PDF index tables...');

    try {
      const [characterPdfPages, scenePdfPages] = await Promise.all([
        extractPdfPagesTextSafely(charPdfFiles),
        extractPdfPagesTextSafely(scenePdfFiles),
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

      const allBinaryFiles = [...charPdfFiles, ...scenePdfFiles];
      if (allBinaryFiles.length > 0) {
        setProgressNote('Slicing reference plates sequentially into IndexedDB...');
        const ingested = await ingestSingleOrBatchIngredients({
          files: allBinaryFiles,
          project: builtPack,
          activeSceneNumber: 1,
          renderScale: pdfRenderScale,
          allowAiModels: aiModelsEnabled,
          signal: controller.signal,
          onFileProgress: (idx, total, name) =>
            setProgressNote(`Slicing ingredient sheet ${idx}/${total}: ${name}...`),
        });
        if (controller.signal.aborted) return;
        builtPack = ingested.updatedProject;
        onBlobCacheChanged();
      }

      let statusBanner = `Created "${builtPack.projectTitle}" (${builtPack.scenes.length} scenes ready for Google Flow).`;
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
    setProgressNote('Running Git-style LCS scene fingerprint diff...');

    try {
      const diffResult = await commitRevisedScreenplayToProject({
        currentProject: activeProject,
        revisedScreenplayText: revisedScriptText,
        runTargetedGeminiEnrichment: runTargetedGeminiDiff && canUseAiModels,
      });
      if (controller.signal.aborted) return;

      onProjectCommitted(
        diffResult.updatedProject,
        `Script Commit (${activeProject.projectTitle}): ${diffResult.commitSummaryBanner}`,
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
                    accept=".fountain,.txt,.md,.spmd"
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
                    Upload .fountain / .txt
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
                rows={8}
                value={screenplayText}
                onChange={(e) => setScreenplayText(e.target.value)}
                placeholder="Paste your .fountain or standard INT./EXT. screenplay here..."
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] p-3 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#1f2c44] bg-[#090d16] p-3.5">
                <label className="block text-xs font-semibold text-slate-200">
                  Optional Character Reference PDFs / PNGs
                </label>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Auto-parses Page-1 Look Index &amp; caches #FAF5E8 plates in IndexedDB
                </p>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  multiple
                  aria-label="Upload Character Reference PDFs"
                  onChange={(e) => setCharPdfFiles(Array.from(e.target.files ?? []))}
                  className="mt-2 block w-full text-xs text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-[#162033] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-200 hover:file:bg-[#1e2c45]"
                />
              </div>

              <div className="rounded-lg border border-[#1f2c44] bg-[#090d16] p-3.5">
                <label className="block text-xs font-semibold text-slate-200">
                  Optional Scene, 360° &amp; Prop Reference PDFs / PNGs
                </label>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Wires room plates &amp; bundled props directly to matching scenes
                </p>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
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
                preserving 100% of unchanged scenes’ custom shots, rendered checkmarks, and
                @Ingredient bindings.
              </p>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="commit-diff-textarea"
                  className="text-xs font-semibold text-slate-300"
                >
                  Revised Full Screenplay (.fountain / .txt)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={diffFileRef}
                    type="file"
                    accept=".fountain,.txt,.md,.spmd"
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
                    Load Revised .fountain File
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
                rows={12}
                value={revisedScriptText}
                onChange={(e) => setRevisedScriptText(e.target.value)}
                className="w-full rounded-lg border border-[#24324c] bg-[#090d16] p-3 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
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
