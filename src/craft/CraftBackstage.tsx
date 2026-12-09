// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FilePlus2,
  FolderArchive,
  FolderOpen,
  GitCommitHorizontal,
  History,
  Home,
  Laptop,
  RefreshCw,
} from 'lucide-react';
import {
  buildPortableLauncherScriptContent,
  checkForStudioUpdates,
  detectHostDesktopOs,
  FALLBACK_RELEASE_MANIFEST,
  buildPlatformReleaseDescriptors,
  normalizeGitHubRepoSlug,
  STUDIO_CURRENT_VERSION,
  type CraftUpdateCheckResult,
  type DesktopOsPlatform,
} from './craftUpdateService';
import type { CraftCommandId } from './craftKeymap';
import type { ProjectPack } from '../types/projectPack';

export type CraftBackstageSection =
  | 'HOME'
  | 'NEW_PROJECT'
  | 'OPEN_IMPORT'
  | 'SAVE_SLOTS'
  | 'EXPORT_BACKUP'
  | 'DOWNLOADS_UPDATES';

export interface CraftBackstageProps {
  isOpen: boolean;
  initialSection?: CraftBackstageSection;
  projects: ProjectPack[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (projectId: string) => void;
  onOpenNewProjectModal: () => void;
  onOpenCommitScriptModal: () => void;
  onOpenSaveSlotsModal: () => void;
  onOpenHistoryDrawer: () => void;
  onExportFullBackup: () => Promise<void> | void;
  onImportBackupOrPackJson: (rawJson: string, filename: string) => Promise<void> | void;
  onExportActivePremiereXml: () => void;
  onExportMasterAssemblyXml: () => void;
  onExecuteCommand: (commandId: CraftCommandId) => void;
  onDownloadTextFile: (filename: string, content: string, mimeType: string) => void;
}

export const CraftBackstage: React.FC<CraftBackstageProps> = ({
  isOpen,
  initialSection = 'HOME',
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onOpenNewProjectModal,
  onOpenCommitScriptModal,
  onOpenSaveSlotsModal,
  onOpenHistoryDrawer,
  onExportFullBackup,
  onImportBackupOrPackJson,
  onExportActivePremiereXml,
  onExportMasterAssemblyXml,
  onExecuteCommand,
  onDownloadTextFile,
}) => {
  const [section, setSection] = useState<CraftBackstageSection>(initialSection);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [githubRepoInput, setGithubRepoInput] = useState<string>('');
  const [isCheckingUpdates, setIsCheckingUpdates] = useState<boolean>(false);
  const [updateResult, setUpdateResult] = useState<CraftUpdateCheckResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const detectedOs = useMemo(() => detectHostDesktopOs(), []);

  useEffect(() => {
    if (isOpen) {
      setSection(initialSection);
    }
  }, [isOpen, initialSection]);

  const normalizedRepoSlug = useMemo(
    () => normalizeGitHubRepoSlug(githubRepoInput),
    [githubRepoInput],
  );

  const activePlatforms = useMemo(() => {
    if (updateResult) {
      return updateResult.platforms;
    }
    return buildPlatformReleaseDescriptors(FALLBACK_RELEASE_MANIFEST, normalizedRepoSlug);
  }, [updateResult, normalizedRepoSlug]);

  if (!isOpen) return null;

  const handleJsonUpload = async (file: File | null) => {
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    try {
      const rawText = await file.text();
      await onImportBackupOrPackJson(rawText, file.name);
      setImportSuccess(`Imported '${file.name}' into the Studio workspace.`);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Unable to import the selected JSON file.',
      );
    }
  };

  const handleRunUpdateCheck = async () => {
    setIsCheckingUpdates(true);
    try {
      const res = await checkForStudioUpdates({
        currentVersion: STUDIO_CURRENT_VERSION,
        githubRepoSlug: normalizedRepoSlug,
      });
      setUpdateResult(res);
    } finally {
      setIsCheckingUpdates(false);
    }
  };

  const handleDownloadLauncher = (platform: DesktopOsPlatform) => {
    const script = buildPortableLauncherScriptContent(
      platform,
      updateResult?.latestVersion ?? STUDIO_CURRENT_VERSION,
    );
    onDownloadTextFile(script.filename, script.content, script.mimeType);
  };

  const orderedPlatforms: readonly DesktopOsPlatform[] =
    detectedOs === 'windows'
      ? ['windows', 'macos', 'linux']
      : detectedOs === 'macos'
        ? ['macos', 'windows', 'linux']
        : ['linux', 'macos', 'windows'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Craft File Backstage"
      className="fixed inset-0 z-[9000] flex flex-col md:flex-row bg-[#060911]/95 backdrop-blur-sm overflow-y-auto md:overflow-hidden"
    >
      {/* Left Backstage Rail */}
      <aside className="flex w-full md:w-64 shrink-0 flex-col justify-between border-b md:border-b-0 md:border-r border-[#1c2638] bg-[#0a0f1c] p-4 sm:p-5">
        <div className="space-y-5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg border border-[#24324c] bg-[#11192b] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-indigo-500/50 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return to Studio</span>
          </button>

          <nav aria-label="Backstage sections" className="space-y-1">
            <button
              type="button"
              onClick={() => setSection('HOME')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors whitespace-nowrap ${
                section === 'HOME'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-[#141e33] hover:text-white'
              }`}
            >
              <Home className="h-4 w-4 shrink-0" />
              <span>Home / Recent Projects</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenNewProjectModal();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-slate-300 hover:bg-[#141e33] hover:text-white transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="h-4 w-4 shrink-0" />
              <span>New Film Project</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('OPEN_IMPORT')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors whitespace-nowrap ${
                section === 'OPEN_IMPORT'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-[#141e33] hover:text-white'
              }`}
            >
              <FolderOpen className="h-4 w-4 shrink-0" />
              <span>Open / Import Pack</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSaveSlotsModal();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-slate-300 hover:bg-[#141e33] hover:text-white transition-colors whitespace-nowrap"
            >
              <FolderArchive className="h-4 w-4 shrink-0" />
              <span>Save Slots Vault</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenHistoryDrawer();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-slate-300 hover:bg-[#141e33] hover:text-white transition-colors whitespace-nowrap"
            >
              <History className="h-4 w-4 shrink-0" />
              <span>Auto-Save &amp; Undo History</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('EXPORT_BACKUP')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors whitespace-nowrap ${
                section === 'EXPORT_BACKUP'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-[#141e33] hover:text-white'
              }`}
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Export &amp; Cross-Suite NLEs</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('DOWNLOADS_UPDATES')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors whitespace-nowrap ${
                section === 'DOWNLOADS_UPDATES'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-[#141e33] hover:text-white'
              }`}
            >
              <Laptop className="h-4 w-4 shrink-0" />
              <span>Downloads &amp; Updates</span>
            </button>
          </nav>
        </div>

        <div className="hidden md:block border-t border-[#1c2638] pt-4 text-[11px] text-slate-500">
          <p className="font-medium text-slate-300">
            Google Flow Film Studio v{STUDIO_CURRENT_VERSION}
          </p>
          <p className="mt-1">Craft Shell · Zero-Cap IndexedDB Vault</p>
        </div>
      </aside>

      {/* Main Backstage Canvas */}
      <div className="flex-1 md:overflow-y-auto p-5 sm:p-8">
        <div className="mx-auto max-w-4xl space-y-8">
          {section === 'HOME' && (
            <>
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1c2638] pb-5">
                <div>
                  <h2 className="text-xl font-bold text-white">Home &amp; Active Film Projects</h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Switch between feature screenplays, onboard a new .fountain script, or commit an
                    incremental Git-diff draft update.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenCommitScriptModal();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#283652] bg-[#11192b] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-amber-500/40 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <GitCommitHorizontal className="h-3.5 w-3.5 text-amber-400" />
                    <span>Commit Script Revision</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenNewProjectModal();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" />
                    <span>+ New Film Project</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {projects.map((proj) => {
                  const isActive = proj.projectId === activeProjectId;
                  const customSceneCount = Object.keys(proj.sceneShotOverrides ?? {}).length;
                  const completedShotsCount = Object.values(proj.completedShotIds ?? {}).filter(
                    Boolean,
                  ).length;

                  return (
                    <div
                      key={proj.projectId}
                      className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 transition-colors ${
                        isActive
                          ? 'border-indigo-500/60 bg-[#10182b]'
                          : 'border-[#1d283d] bg-[#0b101c] hover:border-[#2c3d5e]'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span className="font-semibold text-slate-100 text-sm">
                            {proj.projectTitle}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {proj.isBuiltInGoldStandard
                              ? 'Built-In Gold-Standard Benchmark'
                              : 'Custom Onboarded Project'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                          <span>{proj.scenes.length} Scenes</span>
                          <span aria-hidden="true">·</span>
                          <span>{proj.characterManifest.length} Character Looks</span>
                          <span aria-hidden="true">·</span>
                          <span>{proj.sceneSheetManifest.length} Location/Prop Sheets</span>
                          <span aria-hidden="true">·</span>
                          <span>{customSceneCount} Custom Scene Edits</span>
                          <span aria-hidden="true">·</span>
                          <span>{completedShotsCount} Rendered</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {isActive ? (
                          <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
                          >
                            Active — Resume Scene
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectProject(proj.projectId);
                              onClose();
                            }}
                            className="rounded-lg border border-[#2a3a59] bg-[#131d31] px-4 py-2 text-xs font-semibold text-slate-200 hover:text-white whitespace-nowrap shrink-0"
                          >
                            Switch to Project
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {section === 'OPEN_IMPORT' && (
            <div className="space-y-6">
              <div className="border-b border-[#1c2638] pb-5">
                <h2 className="text-xl font-bold text-white">
                  Open / Import Studio Backup or Save Slot (.json)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Restore a Full Studio Backup (.json) or an exported Save Slot checkpoint file from
                  another workstation or portable desktop build.
                </p>
              </div>

              {importError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
                >
                  {importError}
                </div>
              )}

              {importSuccess && (
                <div
                  role="status"
                  className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-xs text-emerald-200"
                >
                  {importSuccess}
                </div>
              )}

              <div className="rounded-xl border border-dashed border-[#2b3b5c] bg-[#0c1220] p-8 text-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    void handleJsonUpload(f);
                    e.currentTarget.value = '';
                  }}
                />
                <p className="text-sm font-semibold text-slate-200">
                  Select a Full Studio Backup or Save Slot (.json)
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Rehydrates all ProjectPacks, custom scene overrides, and completion checkmarks into
                  IndexedDB.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>Choose .json File to Open</span>
                </button>
              </div>
            </div>
          )}

          {section === 'EXPORT_BACKUP' && (
            <div className="space-y-6">
              <div className="border-b border-[#1c2638] pb-5">
                <h2 className="text-xl font-bold text-white">
                  Portable Studio Backup &amp; Cross-Suite Editorial Interchange (24fps)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Export your studio vault or generate rational-time 24.000fps timelines for Adobe
                  Premiere Pro / CC, Apple Final Cut Pro / Logic Pro, and ArtCraft / FilmCraft (
                  <span className="font-mono">craft-timeline</span> +{' '}
                  <span className="font-mono">craft-aaf</span>).
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="flex flex-col justify-between rounded-xl border border-[#1d283d] bg-[#0c1220] p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Full Studio Backup (.json)
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Saves every project, custom shot override, rendered checkmark, and named Save
                      Slot into one portable file (zero API keys included).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onExportFullBackup()}
                    className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Full Backup (.json)</span>
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-[#1d283d] bg-[#0c1220] p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Adobe Premiere / CC (XMEML v4)
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Pre-trimmed 24fps V1/V2 picture + A1 dialogue + A2 voiceover markers + A3 room
                      tone for Premiere Pro, After Effects, and Audition.
                    </p>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onExportActivePremiereXml();
                        onClose();
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-3 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Scene XML</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onExportMasterAssemblyXml();
                        onClose();
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-3 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Master XML</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-[#1d283d] bg-[#0c1220] p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Apple Final Cut Pro (FCPXML v1.10)
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Rational 24fps timing with native Apple Roles (<span className="font-mono">dialogue</span>,{' '}
                      <span className="font-mono">dialogue.vo</span>,{' '}
                      <span className="font-mono">effects.roomtone</span>,{' '}
                      <span className="font-mono">music</span>).
                    </p>
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onExecuteCommand('export.appleFcpxml');
                        onClose();
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-3 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Scene FCPXML</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onExecuteCommand('export.appleMasterFcpxml');
                        onClose();
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-3 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Master FCPXML</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex flex-col justify-between rounded-xl border border-[#1d283d] bg-[#0c1220] p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      ArtCraft / FilmCraft &amp; OpenTimelineIO (.otio)
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Exact <span className="font-mono">Timeline.1</span> interchange preserving{' '}
                      <span className="font-mono">@Ingredients</span>, handles, and 5-slot Google Flow
                      prompts across tracks V1/V2 &amp; A1–A4.
                    </p>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onExecuteCommand('export.craftOtio');
                        onClose();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Scene .otio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onExecuteCommand('export.craftMasterOtio');
                        onClose();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Master .otio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onExecuteCommand('export.edl');
                        onClose();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-3 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>CMX 3600 .edl</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onExecuteCommand('export.ale');
                        onClose();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-3 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Avid .ale</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-indigo-500/35 bg-[#0e1628] p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Export All Editorial Formats (.zip Bundle)
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Downloads Adobe Premiere <span className="font-mono">.xml</span>, Apple Final
                      Cut Pro <span className="font-mono">.fcpxml</span>, ArtCraft{' '}
                      <span className="font-mono">.otio</span>, CMX 3600{' '}
                      <span className="font-mono">.edl</span>, and Avid{' '}
                      <span className="font-mono">.ale</span> for the active scene in one ZIP archive.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onExecuteCommand('export.allBundle');
                      onClose();
                    }}
                    className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download All Scene Formats (.zip)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {section === 'DOWNLOADS_UPDATES' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#1c2638] pb-5">
                <div>
                  <h2 className="text-xl font-bold text-white">
                    Desktop Downloads &amp; Updates (macOS · Windows · Linux)
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Current build: <span className="font-mono text-slate-200">v{STUDIO_CURRENT_VERSION}</span>{' '}
                    · Powered by <span className="font-mono">storytold/craft-libs</span> (
                    <span className="font-mono">craft-update</span> &amp;{' '}
                    <span className="font-mono">craft-web-host</span>)
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isCheckingUpdates}
                  onClick={() => void handleRunUpdateCheck()}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isCheckingUpdates ? 'animate-spin' : ''}`} />
                  <span>{isCheckingUpdates ? 'Checking Releases...' : 'Check for Updates'}</span>
                </button>
              </div>

              {/* Optional GitHub Repo Slug Linker for Live Releases */}
              <div className="rounded-xl border border-[#1d283d] bg-[#0c1220] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="github-release-repo-input"
                    className="text-xs font-semibold text-slate-200"
                  >
                    GitHub Release Repository (optional <span className="font-mono">owner/repo</span> for live GitHub Releases checks &amp; direct binary links)
                  </label>
                  {normalizedRepoSlug && (
                    <a
                      href={`https://github.com/${normalizedRepoSlug}/releases`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-300 hover:text-indigo-200 hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>Open GitHub Releases</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="github-release-repo-input"
                    type="text"
                    value={githubRepoInput}
                    onChange={(e) => setGithubRepoInput(e.target.value)}
                    placeholder="e.g. your-org/Film-Production-Pipeline-for-Google-AI-Studio"
                    className="flex-1 min-w-[240px] rounded-lg border border-[#24324c] bg-[#080c15] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRunUpdateCheck()}
                    className="rounded-lg border border-[#2a3a59] bg-[#131d31] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    Verify Release Feed
                  </button>
                </div>

                {updateResult && (
                  <div
                    role="status"
                    data-testid="craft-update-status"
                    className="rounded-lg border border-[#25344f] bg-[#090e1a] px-3.5 py-2.5 text-xs text-slate-200 space-y-1"
                  >
                    <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                      <span className="font-semibold text-white">
                        {updateResult.status === 'update_available'
                          ? `Update Available: v${updateResult.latestVersion}`
                          : updateResult.status === 'up_to_date'
                            ? `Up to Date (v${updateResult.currentVersion})`
                            : updateResult.status === 'local_manifest_verified'
                              ? `Release Manifest Ready (v${updateResult.latestVersion})`
                              : `Local Build Active (v${updateResult.currentVersion})`}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-400">{updateResult.sourceLabel}</span>
                    </div>
                    <p className="text-[11px] text-slate-400">{updateResult.notes}</p>
                  </div>
                )}
              </div>

              {/* 3 Platform Cards: macOS, Windows, Linux */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {orderedPlatforms.map((platformKey) => {
                  const desc = activePlatforms[platformKey];
                  const isRecommended = platformKey === detectedOs;

                  return (
                    <div
                      key={platformKey}
                      className={`flex flex-col justify-between rounded-xl border p-5 space-y-4 ${
                        isRecommended
                          ? 'border-indigo-500/60 bg-[#10182b]'
                          : 'border-[#1d283d] bg-[#0c1220]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="text-[11px] text-slate-400">
                          {isRecommended ? (
                            <span className="font-semibold text-indigo-300">
                              Detected OS · Recommended
                            </span>
                          ) : (
                            <span>Cross-Platform Build</span>
                          )}
                        </div>

                        <h3 className="text-sm font-bold text-white">{desc.osLabel}</h3>
                        <p className="text-[11px] text-slate-400">{desc.minimumOs}</p>

                        <div className="pt-1 space-y-1 text-[11px] text-slate-300">
                          <div>
                            <span className="text-slate-400">Release Binary:</span>{' '}
                            <span className="font-mono text-slate-200 [overflow-wrap:anywhere]">
                              {desc.primaryAsset}
                            </span>
                          </div>
                          {desc.secondaryAsset && (
                            <div>
                              <span className="text-slate-400">Companion:</span>{' '}
                              <span className="font-mono text-slate-300 [overflow-wrap:anywhere]">
                                {desc.secondaryAsset}
                              </span>
                            </div>
                          )}
                          <div>
                            <span className="text-slate-400">Local Vault:</span>{' '}
                            <span className="text-slate-400 [overflow-wrap:anywhere]">
                              {desc.vaultLocation}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-[#1c2638]">
                        {desc.githubPrimaryDownloadUrl ? (
                          <a
                            href={desc.githubPrimaryDownloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>
                              Download{' '}
                              {platformKey === 'macos'
                                ? '.dmg'
                                : platformKey === 'windows'
                                  ? 'Portable .exe'
                                  : '.AppImage'}
                            </span>
                          </a>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => handleDownloadLauncher(platformKey)}
                          className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                            desc.githubPrimaryDownloadUrl
                              ? 'border border-[#2a3a59] bg-[#131d31] text-slate-200 hover:text-white'
                              : 'bg-indigo-600 text-white hover:bg-indigo-500'
                          }`}
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download {desc.launcherFilename}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* GitHub Release Workflow Explanation */}
              <div className="rounded-xl border border-[#1d283d] bg-[#0c1220] p-4 text-xs text-slate-400 leading-relaxed space-y-1.5">
                <p className="font-semibold text-slate-200">
                  How Automated macOS, Windows &amp; Linux Desktop Releases Work
                </p>
                <p>
                  Pushing any version tag (<span className="font-mono text-slate-200">git tag v2.2.0 &amp;&amp; git push origin v2.2.0</span>) triggers{' '}
                  <span className="font-mono text-slate-300">.github/workflows/build-desktop-releases.yml</span>{' '}
                  to compile native Rust/Tauri binaries linked against{' '}
                  <span className="font-mono text-slate-300">storytold/craft-libs</span> for macOS (
                  <span className="font-mono">.dmg</span> &amp; <span className="font-mono">.app.zip</span>), Windows (
                  <span className="font-mono">Portable .exe</span>), and Linux (
                  <span className="font-mono">.AppImage</span>) plus a signed{' '}
                  <span className="font-mono">latest.json</span> SHA-256 release manifest attached
                  automatically to GitHub Releases. To move active work to a desktop build right now,
                  click <span className="text-slate-200">Export &amp; Cross-Suite NLEs → Export Full Backup (.json)</span>{' '}
                  and open that file inside the desktop app.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
