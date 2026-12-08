// SPDX-License-Identifier: Apache-2.0
import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FilePlus2,
  FolderArchive,
  FolderOpen,
  GitCommitHorizontal,
  Home,
} from 'lucide-react';
import type { ProjectPack } from '../types/projectPack';

export type CraftBackstageSection =
  | 'HOME'
  | 'NEW_PROJECT'
  | 'OPEN_IMPORT'
  | 'SAVE_SLOTS'
  | 'EXPORT_BACKUP';

export interface CraftBackstageProps {
  isOpen: boolean;
  projects: ProjectPack[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (projectId: string) => void;
  onOpenNewProjectModal: () => void;
  onOpenCommitScriptModal: () => void;
  onOpenSaveSlotsModal: () => void;
  onExportFullBackup: () => Promise<void> | void;
  onImportBackupOrPackJson: (rawJson: string, filename: string) => Promise<void> | void;
  onExportActivePremiereXml: () => void;
  onExportMasterAssemblyXml: () => void;
}

export const CraftBackstage: React.FC<CraftBackstageProps> = ({
  isOpen,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onOpenNewProjectModal,
  onOpenCommitScriptModal,
  onOpenSaveSlotsModal,
  onExportFullBackup,
  onImportBackupOrPackJson,
  onExportActivePremiereXml,
  onExportMasterAssemblyXml,
}) => {
  const [section, setSection] = useState<CraftBackstageSection>('HOME');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Craft File Backstage"
      className="fixed inset-0 z-50 flex bg-[#060911]/95 backdrop-blur-sm"
    >
      {/* Left Backstage Rail */}
      <aside className="flex w-64 shrink-0 flex-col justify-between border-r border-[#1c2638] bg-[#0a0f1c] p-5">
        <div className="space-y-6">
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
              onClick={() => setSection('EXPORT_BACKUP')}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors whitespace-nowrap ${
                section === 'EXPORT_BACKUP'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-300 hover:bg-[#141e33] hover:text-white'
              }`}
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Export &amp; Premiere XML</span>
            </button>
          </nav>
        </div>

        <div className="border-t border-[#1c2638] pt-4 text-[11px] text-slate-500">
          <p className="font-medium text-slate-300">Google Flow Film Studio v2.2.0</p>
          <p className="mt-1">Craft Shell · Zero-Cap IndexedDB Vault</p>
        </div>
      </aside>

      {/* Main Backstage Canvas */}
      <div className="flex-1 overflow-y-auto p-8">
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
                <div className="flex items-center gap-2.5">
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
                        <div className="flex items-center gap-2 text-xs text-slate-400">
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
                  Portable Studio Backup &amp; Premiere Pro 24fps XML Exports
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Export your entire multi-project studio vault or generate non-drop 24.000fps XMEML
                  v4 offline assembly timelines.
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
                      Active Scene Premiere XML
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Pre-trimmed 24fps V1/V2 picture + A1 dialogue + A2 voiceover markers + A3 room
                      tone for the active scene.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onExportActivePremiereXml();
                      onClose();
                    }}
                    className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-4 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Scene 24fps XML</span>
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-[#1d283d] bg-[#0c1220] p-5">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Full Film Master Assembly XML
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400">
                      Complete feature-length 3840×2160 @ 24.000fps sequence ready for 4K Apple
                      ProRes 422 LT online mastering.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onExportMasterAssemblyXml();
                      onClose();
                    }}
                    className="mt-5 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#2a3a59] bg-[#131d31] px-4 py-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Full Film Master XML</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
