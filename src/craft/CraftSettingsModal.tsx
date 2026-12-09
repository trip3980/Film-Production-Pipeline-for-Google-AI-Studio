// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, Search, Trash2, Upload, X } from 'lucide-react';
import { searchCraftCommands } from './craftKeymap';
import {
  type CraftSettingsDocument,
  type CraftSettingsLoadReport,
  serializeCraftSettingsToTomlPreview,
} from './craftSettings';
import { EDITORIAL_NLE_SUITES } from '../lib/editorialInterchange';
import type { StudioWorkspaceSnapshot } from '../lib/saveSlotStore';
import {
  type StudioStorageHealth,
  computeStudioStorageHealth,
  exportFullStudioBackupJson,
  getDefaultIngredientBlobDriver,
  resolveActiveGeminiApiKey,
  restoreFullStudioBackupJson,
} from '../lib/studioSettingsStore';
import type { ProjectPack } from '../types/projectPack';

export type CraftSettingsTab =
  | 'GENERAL_UI'
  | 'FLOW_EDITORIAL'
  | 'AI_PROVIDER'
  | 'SHORTCUTS';

export interface CraftSettingsModalProps {
  isOpen: boolean;
  initialTab?: CraftSettingsTab;
  isNativeDesktopHost: boolean;
  craftSettings: CraftSettingsDocument;
  loadReport: CraftSettingsLoadReport;
  activeProjects: ProjectPack[];
  currentWorkspace: StudioWorkspaceSnapshot;
  onClose: () => void;
  onUpdateCraftSettings: (next: CraftSettingsDocument) => Promise<void> | void;
  onDismissLoadReportBanner: () => void;
  onRestoreWorkspace: (workspace: StudioWorkspaceSnapshot, message: string) => void;
  onBlobsCleared: () => void;
}

function formatBytesHuman(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const CraftSettingsModal: React.FC<CraftSettingsModalProps> = ({
  isOpen,
  initialTab = 'GENERAL_UI',
  isNativeDesktopHost,
  craftSettings,
  loadReport,
  activeProjects,
  currentWorkspace,
  onClose,
  onUpdateCraftSettings,
  onDismissLoadReportBanner,
  onRestoreWorkspace,
  onBlobsCleared,
}) => {
  const [activeTab, setActiveTab] = useState<CraftSettingsTab>(initialTab);
  const [shortcutQuery, setShortcutQuery] = useState<string>('');
  const [health, setHealth] = useState<StudioStorageHealth | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setStatusMessage(null);
      setErrorMessage(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (isOpen) {
      void computeStudioStorageHealth({ activeProjects }).then(setHealth);
    }
  }, [isOpen, activeProjects]);

  const filteredShortcuts = useMemo(
    () => searchCraftCommands(shortcutQuery, { isNativeDesktopHost }),
    [shortcutQuery, isNativeDesktopHost],
  );

  const tomlPreview = useMemo(
    () => serializeCraftSettingsToTomlPreview(craftSettings),
    [craftSettings],
  );

  if (!isOpen) return null;

  const keyInfo = resolveActiveGeminiApiKey();

  const patchSettings = async (updater: (cur: CraftSettingsDocument) => CraftSettingsDocument) => {
    const next = updater(craftSettings);
    await onUpdateCraftSettings(next);
  };

  const handleExportFullBackup = async () => {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const backupIso = new Date().toISOString();
      const jsonText = await exportFullStudioBackupJson({
        currentWorkspace,
        preferences: {
          pdfRenderScale: craftSettings.pdf_memory.pdfRenderScale,
          sequentialLowMemoryPdfMode: craftSettings.pdf_memory.sequentialLowMemoryPdfMode,
          lastFullBackupIso: backupIso,
        },
      });
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStamp = backupIso.slice(0, 10);
      a.href = url;
      a.download = `Google_Flow_Studio_Full_Backup_${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      await patchSettings((cur) => ({
        ...cur,
        general_ui: {
          ...cur.general_ui,
          lastFullBackupIso: backupIso,
        },
      }));
      setStatusMessage('Exported Full Studio Backup (.json) with all projects and Save Slots.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed exporting studio backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFullBackup = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const rawJson = await file.text();
      const { restoredWorkspace, restoredSlotsCount } = await restoreFullStudioBackupJson(rawJson);
      onRestoreWorkspace(
        restoredWorkspace,
        `Restored ${restoredWorkspace.projects.length} project(s) and ${restoredSlotsCount} named Save Slot(s).`,
      );
      setStatusMessage(
        `Restored ${restoredWorkspace.projects.length} project(s) and ${restoredSlotsCount} named Save Slot(s).`,
      );
      const refreshed = await computeStudioStorageHealth({
        activeProjects: restoredWorkspace.projects,
      });
      setHealth(refreshed);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed restoring studio backup JSON.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearCachedBlobs = async () => {
    setBusy(true);
    setErrorMessage(null);
    try {
      await getDefaultIngredientBlobDriver().clearAllBlobs();
      onBlobsCleared();
      const refreshed = await computeStudioStorageHealth({ activeProjects });
      setHealth(refreshed);
      setStatusMessage(
        'Cleared cached binary plate Blobs from IndexedDB (project manifests remain intact).',
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed clearing cached Blobs.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#24324c] bg-[#0b101c] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1c2638] px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-white">
              Studio Settings, Memory &amp; Backup Vault
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              craft-settings v{craftSettings.schema_version} · Atomic .bak recovery ·{' '}
              {loadReport.portableMode ? 'Portable Mode Active' : 'Local IndexedDB Vault'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Studio Settings"
            className="inline-flex items-center gap-1 rounded-lg border border-[#25344f] bg-[#121a2b] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="Craft Settings sections"
          className="flex flex-wrap items-center gap-1 border-b border-[#1c2638] bg-[#080c15] px-6 py-2.5"
        >
          {(
            [
              ['GENERAL_UI', 'General & UI'],
              ['FLOW_EDITORIAL', 'Google Flow & Editorial'],
              ['AI_PROVIDER', 'AI Provider (AI-MODELS)'],
              ['SHORTCUTS', 'Keyboard Shortcuts'],
            ] as const
          ).map(([tabKey, label]) => {
            const active = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tabKey)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:bg-[#141d2f] hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Damaged-Settings Atomic `.bak` Recovery Banner (`LoadReport`) */}
          {loadReport.message && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-xs text-amber-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
                <div>
                  <p className="font-semibold text-amber-100">
                    craft-atomic Settings Recovery Report ({loadReport.status})
                  </p>
                  <p className="mt-0.5 text-amber-200/90">{loadReport.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissLoadReportBanner}
                className="rounded border border-amber-500/40 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-900/40 whitespace-nowrap shrink-0"
              >
                Acknowledge
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200"
            >
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200"
            >
              {statusMessage}
            </div>
          )}

          {activeTab === 'GENERAL_UI' && (
            <div className="space-y-5">
              {/* Startup, Auto-Save & Density */}
              <div className="grid grid-cols-1 gap-4 rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="craft-startup-behavior"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Startup Project Behavior
                  </label>
                  <select
                    id="craft-startup-behavior"
                    value={craftSettings.general_ui.startupBehavior}
                    onChange={(e) =>
                      void patchSettings((cur) => ({
                        ...cur,
                        general_ui: {
                          ...cur.general_ui,
                          startupBehavior: e.target.value as
                            | 'restore_autosave'
                            | 'always_gold_standard',
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-[#25344f] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="restore_autosave">Restore Last Auto-Saved Project</option>
                    <option value="always_gold_standard">
                      Open Gold-Standard 135-Scene Benchmark
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="craft-autosave-ms"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Auto-Save Interval
                  </label>
                  <select
                    id="craft-autosave-ms"
                    value={craftSettings.general_ui.autoSaveDebounceMs}
                    onChange={(e) =>
                      void patchSettings((cur) => ({
                        ...cur,
                        general_ui: {
                          ...cur.general_ui,
                          autoSaveDebounceMs: Number(e.target.value) as 250 | 350 | 1000,
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-[#25344f] bg-[#090d16] px-3 py-2 text-xs text-slate-100 font-mono tabular-nums focus:border-indigo-500 focus:outline-none"
                  >
                    <option value={250}>250 ms (Instant)</option>
                    <option value={350}>350 ms (Balanced Default)</option>
                    <option value={1000}>1000 ms (Batch Edit)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="craft-ui-density"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Workspace Density
                  </label>
                  <select
                    id="craft-ui-density"
                    value={craftSettings.general_ui.uiDensity}
                    onChange={(e) =>
                      void patchSettings((cur) => ({
                        ...cur,
                        general_ui: {
                          ...cur.general_ui,
                          uiDensity: e.target.value as 'comfortable' | 'compact',
                        },
                      }))
                    }
                    className="w-full rounded-lg border border-[#25344f] bg-[#090d16] px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="comfortable">Comfortable Studio Spacing</option>
                    <option value="compact">High-Density Editorial Table</option>
                  </select>
                </div>
              </div>

              {/* Storage Health & Portable Status */}
              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-200">
                    Storage Health &amp; Portable Mode Diagnostics
                  </h3>
                  <span className="font-mono text-[11px] text-emerald-400">
                    {loadReport.storageBackend} · {loadReport.configPathHint}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-[#202d46] bg-[#090d16] p-3">
                    <div className="text-[11px] text-slate-400">Film Projects</div>
                    <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                      {health?.savedProjectsCount ?? activeProjects.length}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#202d46] bg-[#090d16] p-3">
                    <div className="text-[11px] text-slate-400">Save Slots Used</div>
                    <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                      {health?.namedSaveSlotsUsedCount ?? 0} /{' '}
                      {health?.totalNamedSaveSlotsCount ?? 3}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#202d46] bg-[#090d16] p-3">
                    <div className="text-[11px] text-slate-400">Cached Plates</div>
                    <div className="mt-1 font-mono text-base font-bold text-white tabular-nums">
                      {health?.cachedIngredientBlobsCount ?? 0}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#202d46] bg-[#090d16] p-3">
                    <div className="text-[11px] text-slate-400">Plate Blob Cache</div>
                    <div className="mt-1 font-mono text-base font-bold text-amber-300 tabular-nums">
                      {formatBytesHuman(health?.cachedIngredientTotalBytes ?? 0)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-400">
                    Binary PNG Blobs are stored in IndexedDB and minted on-demand per active scene.
                  </span>
                  <button
                    type="button"
                    disabled={busy || (health?.cachedIngredientBlobsCount ?? 0) === 0}
                    onClick={() => void handleClearCachedBlobs()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#283754] bg-[#131b2e] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-200 disabled:opacity-40 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Clear Cached Ingredient Blobs</span>
                  </button>
                </div>
              </div>

              {/* Portable Full Studio Backup */}
              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-200">
                    Portable Full Studio Backup (.json)
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Exports or restores all film projects, custom scene edits, completion
                    checkmarks, and named Save Slots in one portable file across Web and Desktop
                    releases.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExportFullBackup()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Full Studio Backup (.json)</span>
                  </button>

                  <input
                    ref={restoreInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      void handleRestoreFullBackup(f);
                      e.currentTarget.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => restoreInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2b3b5c] bg-[#141d30] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-indigo-400 hover:text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Restore Studio Backup (.json)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'FLOW_EDITORIAL' && (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-4">
                <div>
                  <h3 className="text-xs font-semibold text-slate-200">
                    Default Google Flow Generation Mode &amp; Editorial Timebase
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Applies to newly opened workspaces while keeping active running cuts locked to
                    16:9 widescreen and 24.000fps non-drop Premiere Pro XMEML v4.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['OMNI_FLASH_15S_720P', 'Omni Flash 1.2 · 15s · 720p Dailies (Recommended)'],
                      ['VEO_31_8S_EXTEND', 'Veo 3.1 · 8s Base + 7s Extend'],
                    ] as const
                  ).map(([modeId, modeLabel]) => {
                    const active = craftSettings.flow_editorial.defaultFlowMode === modeId;
                    return (
                      <button
                        key={modeId}
                        type="button"
                        onClick={() =>
                          void patchSettings((cur) => ({
                            ...cur,
                            flow_editorial: {
                              ...cur.flow_editorial,
                              defaultFlowMode: modeId,
                            },
                          }))
                        }
                        className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'border border-[#26344f] bg-[#090d16] text-slate-300 hover:text-white'
                        }`}
                      >
                        {modeLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#202d46] bg-[#090d16] p-3">
                    <div className="text-[11px] text-slate-400">Default Aspect Ratio</div>
                    <div className="mt-1 font-mono text-xs font-semibold text-slate-100">
                      16:9 Theatrical Widescreen (3840×2160 Master Canvas)
                    </div>
                  </div>
                  <div className="rounded-lg border border-[#202d46] bg-[#090d16] p-3">
                    <div className="text-[11px] text-slate-400">Editorial Interchange Timebase</div>
                    <div className="mt-1 font-mono text-xs font-semibold text-slate-100 tabular-nums">
                      24.000 fps Non-Drop (360-Frame 15s Daily Rolls)
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-[#1d283d]">
                  <div>
                    <div className="text-xs font-semibold text-slate-200">
                      Default Cross-Suite Editorial NLE Target
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Chooses the primary one-click export format in the Scene Toolbar while keeping
                      all five interchange formats (XML, FCPXML, OTIO, EDL, ALE) available in the
                      Export menu.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {EDITORIAL_NLE_SUITES.map((suite) => {
                      const active = craftSettings.flow_editorial.defaultNleSuite === suite.id;
                      return (
                        <button
                          key={suite.id}
                          type="button"
                          onClick={() =>
                            void patchSettings((cur) => ({
                              ...cur,
                              flow_editorial: {
                                ...cur.flow_editorial,
                                defaultNleSuite: suite.id,
                              },
                            }))
                          }
                          className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-amber-500 text-slate-950 font-semibold'
                              : 'border border-[#26344f] bg-[#090d16] text-slate-300 hover:text-white'
                          }`}
                        >
                          {suite.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-200">
                    Sequential PDF Reference Slicer Memory &amp; Resolution
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Pages render strictly one at a time with immediate HTML5 canvas zeroing (
                    <span className="font-mono">canvas.width = 0</span>) and{' '}
                    <span className="font-mono">page.cleanup()</span> so 50+ page PDFs never spike
                    browser RAM.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {([1.5, 2.0] as const).map((scale) => {
                    const active = craftSettings.pdf_memory.pdfRenderScale === scale;
                    return (
                      <button
                        key={scale}
                        type="button"
                        onClick={() =>
                          void patchSettings((cur) => ({
                            ...cur,
                            pdf_memory: {
                              ...cur.pdf_memory,
                              pdfRenderScale: scale,
                            },
                          }))
                        }
                        className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'border border-[#26344f] bg-[#090d16] text-slate-300 hover:text-white'
                        }`}
                      >
                        {scale === 1.5
                          ? '1.5x Balanced Low-Memory (Recommended)'
                          : '2.0x High-DPI Archival Slice'}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-200">
                    craft-settings Portable config.toml Snapshot
                  </h3>
                  <span className="font-mono text-[11px] text-slate-400">
                    schema_version = {craftSettings.schema_version}
                  </span>
                </div>
                <pre className="overflow-x-auto rounded-lg border border-[#1e2b44] bg-[#070b13] p-3 font-mono text-[11px] text-slate-300">
                  {tomlPreview}
                </pre>
              </div>
            </div>
          )}

          {activeTab === 'AI_PROVIDER' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      craft-flags AI-MODELS Capability Gate
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Controls optional Gemini Smart-Bible scene batching, reference-sheet brief
                      enrichment, and PDF ingredient auto-wiring.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={craftSettings.ai_flags.aiModelsEnabled}
                    onClick={() =>
                      void patchSettings((cur) => ({
                        ...cur,
                        ai_flags: {
                          ...cur.ai_flags,
                          aiModelsEnabled: !cur.ai_flags.aiModelsEnabled,
                        },
                      }))
                    }
                    className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      craftSettings.ai_flags.aiModelsEnabled
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'border border-[#2a3a58] bg-[#090d16] text-slate-300 hover:text-white'
                    }`}
                  >
                    {craftSettings.ai_flags.aiModelsEnabled
                      ? 'AI-MODELS Flag: Enabled'
                      : 'AI-MODELS Flag: Offline Only'}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#202d46] bg-[#090d16] p-3.5">
                    <div className="text-[11px] text-slate-400">Runtime Credential Source</div>
                    <div className="mt-1 font-mono text-xs font-semibold text-emerald-400">
                      {keyInfo.source === 'desktop_runtime'
                        ? 'Desktop Host Runtime Bridge'
                        : keyInfo.source === 'environment'
                          ? 'Connected via AI Studio Environment'
                          : 'Zero-API Offline Deterministic Mode'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#202d46] bg-[#090d16] p-3.5">
                    <div className="text-[11px] text-slate-400">Routed Gemini Model</div>
                    <div className="mt-1 font-mono text-xs font-semibold text-slate-200">
                      {craftSettings.ai_flags.preferredGeminiModel}
                    </div>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-400">
                  100% of 12-Trigger theatrical shot compilation, Whole-Scene prompt export,
                  Git-diff screenplay commits, sequential PDF slicing, and Premiere 24fps XML
                  assembly run locally offline without any API key. Environment credentials managed
                  via AI Studio Secrets or the portable desktop host runtime are never serialized
                  into ProjectPacks, Save Slots, JSON backups, or Git.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'SHORTCUTS' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 rounded-lg border border-[#24324c] bg-[#090d16] px-3.5 py-2">
                <Search className="h-4 w-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  aria-label="Filter keyboard shortcuts"
                  value={shortcutQuery}
                  onChange={(e) => setShortcutQuery(e.target.value)}
                  placeholder="Filter craft-keymap commands by action, category, or dotted key..."
                  className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              <div className="overflow-hidden rounded-xl border border-[#1d283d]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-[#1d283d] bg-[#090e19] text-[11px] font-semibold text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Command</th>
                      <th className="px-4 py-2.5">Dotted Key</th>
                      <th className="px-4 py-2.5">Menu</th>
                      <th className="px-4 py-2.5 text-right">Shortcut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#182235] bg-[#0c1220]">
                    {filteredShortcuts.map((cmd) => (
                      <tr key={cmd.id} className="hover:bg-[#121b2e]">
                        <td className="px-4 py-2.5 font-medium text-slate-100">{cmd.title}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-indigo-300">
                          {cmd.id}
                        </td>
                        <td className="px-4 py-2.5 text-slate-400">{cmd.category}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-[11px] text-slate-200 tabular-nums">
                          {cmd.displayChord || 'Menu / Palette'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
