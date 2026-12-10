// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { type CraftCommandId, searchCraftCommands } from './craftKeymap';
import type { CraftSettingsLoadReport } from './craftSettings';
import {
  type StudioStorageHealth,
  computeStudioStorageHealth,
} from '../lib/studioSettingsStore';
import type { ProjectPack } from '../types/projectPack';

export type CraftHelpTab =
  | 'QUICK_START'
  | 'REF_FLYWHEEL'
  | 'GIT_DIFF_UPDATES'
  | 'KEYMAP_REFERENCE'
  | 'STORAGE_ABOUT';

export interface CraftHelpModalProps {
  isOpen: boolean;
  initialTab?: CraftHelpTab;
  isNativeDesktopHost: boolean;
  activeProjects: ProjectPack[];
  loadReport: CraftSettingsLoadReport;
  onClose: () => void;
  onExecuteCommand: (commandId: CraftCommandId) => void;
}

export const CraftHelpModal: React.FC<CraftHelpModalProps> = ({
  isOpen,
  initialTab = 'QUICK_START',
  isNativeDesktopHost,
  activeProjects,
  loadReport,
  onClose,
  onExecuteCommand,
}) => {
  const [activeTab, setActiveTab] = useState<CraftHelpTab>(initialTab);
  const [shortcutFilter, setShortcutFilter] = useState<string>('');
  const [health, setHealth] = useState<StudioStorageHealth | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (isOpen) {
      void computeStudioStorageHealth({ activeProjects }).then(setHealth);
    }
  }, [isOpen, activeProjects]);

  const commands = useMemo(
    () => searchCraftCommands(shortcutFilter, { isNativeDesktopHost }),
    [shortcutFilter, isNativeDesktopHost],
  );

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Craft Help Center and Attribution"
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#24324c] bg-[#0b101c] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1c2638] px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-white">
              Google Flow Feature-Film Studio — Help Center &amp; Reference
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              v2.2.0 · 135-Scene Theatrical Coverage · Premiere 24fps Offline → 4K ProRes 422 LT
              Master
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Help Center"
            className="inline-flex items-center gap-1 rounded-lg border border-[#25344f] bg-[#121a2b] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>
        </div>

        {/* Interactive 5-Tab Bar */}
        <div
          role="tablist"
          aria-label="Help Center topics"
          className="flex flex-wrap items-center gap-1.5 border-b border-[#1c2638] bg-[#080c15] px-6 py-2.5"
        >
          {(
            [
              ['QUICK_START', 'Quick-Start Pipeline'],
              ['REF_FLYWHEEL', 'Reference Sheet Flywheel'],
              ['GIT_DIFF_UPDATES', 'Git-Diff Script Updates'],
              ['KEYMAP_REFERENCE', 'Shortcuts & Web API'],
              ['STORAGE_ABOUT', 'Storage & Attribution'],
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
                className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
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
        <div className="flex-1 space-y-6 overflow-y-auto p-6 text-xs leading-relaxed text-slate-300">
          {activeTab === 'QUICK_START' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white">
                  5-Step Feature-Film Production Pipeline
                </h3>
                <p className="mt-1 text-slate-400">
                  Move cleanly from a raw .fountain screenplay to a locked 4K UHD Apple ProRes 422
                  LT master without API popups or local render daemons.
                </p>
              </div>

              <div className="space-y-3">
                {[
                  {
                    step: '01. Load or Onboard a .fountain Screenplay',
                    body: 'Start directly inside the built-in 135-scene Gold-Standard benchmark (The Me Inside of Me, 1,914 theatrical cuts) or click File → New Film Project to parse any .fountain / .txt feature script into an isolated ProjectPack.',
                    actionLabel: '+ New Film Project',
                    cmd: 'file.newProject' as CraftCommandId,
                  },
                  {
                    step: '02. Attach or Generate Character & Scene PDF @Ingredients',
                    body: 'Inspect who and what appears in the active scene inside the Visual Scene Breakdown Board, generate dynamic briefs + frozen static PDF builder code for missing characters/rooms, and drop 1 or 20+ .pdf / .png / .jpg sheets into + Add Ingredients.',
                    actionLabel: 'Character Sheet Prompt + Code',
                    cmd: 'ingredients.charPromptCode' as CraftCommandId,
                  },
                  {
                    step: '03. Generate 15s 720p Dailies in Google Flow (Omni Flash 1.2)',
                    body: 'Copy individual 5-slot shot prompts (each strictly capped at <= 3 @Ingredients, 1.0x real-time motion, and quote-free AUDIO) or click Copy Scene Flow Packet. Save or batch-rename each rendered 15-second MP4 using its exact SC###_SH##.mp4 daily filename.',
                    actionLabel: 'Copy Combined Scene Prompt',
                    cmd: 'scene.copyCombinedPrompt' as CraftCommandId,
                  },
                  {
                    step: '04. Cut Offline in Adobe Premiere, Apple Final Cut Pro, or ArtCraft / FilmCraft',
                    body: 'Choose your editorial suite in the Scene Export bar or Export menu: Adobe Premiere / CC (24fps XMEML v4 + CMX 3600 EDL + Avid ALE), Apple Final Cut Pro / Logic Pro (FCPXML v1.10 with dialogue/VO/roomtone/music Roles), or ArtCraft / FilmCraft (OpenTimelineIO .otio). Every shot opens pre-trimmed to its exact 24fps select window.',
                    actionLabel: 'Export All Scene Formats (.zip)',
                    cmd: 'export.allBundle' as CraftCommandId,
                  },
                  {
                    step: '05. Online Master in 4K UHD Apple ProRes 422 LT',
                    body: 'Every generated sequence canvas is pre-authored at 3840×2160 @ 24.000fps non-drop even while cutting 720p Flow dailies offline. Send your locked edit to Adobe Media Encoder or Compressor/Final Cut Pro and master once in 4K Apple ProRes 422 LT (48 kHz PCM).',
                    actionLabel: 'Download Full Film Master XML',
                    cmd: 'export.adobeMasterXml' as CraftCommandId,
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#1d283d] bg-[#0e1524] p-4"
                  >
                    <div className="max-w-2xl space-y-1">
                      <h4 className="text-xs font-bold text-white">{item.step}</h4>
                      <p className="text-slate-400">{item.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onExecuteCommand(item.cmd);
                      }}
                      className="rounded-lg border border-[#2a3a58] bg-[#141e33] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-indigo-500/50 hover:text-white whitespace-nowrap shrink-0"
                    >
                      {item.actionLabel}
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-2">
                <h4 className="text-xs font-bold text-white">
                  Export Formats at a Glance (What You Need vs. Optional Offline Files)
                </h4>
                <div className="space-y-1.5 text-slate-400">
                  <p>
                    <span className="font-semibold text-slate-200">
                      Everyday Flow → Editorial Workflow:
                    </span>{' '}
                    You only need <span className="text-slate-200">Copy Prompt</span> (to paste
                    straight into Google Flow) and your NLE timeline export (
                    <span className="text-slate-200">Premiere XML</span>,{' '}
                    <span className="text-slate-200">Apple FCPXML</span>,{' '}
                    <span className="text-slate-200">ArtCraft OTIO</span>,{' '}
                    <span className="text-slate-200">.edl</span>, or{' '}
                    <span className="text-slate-200">.ale</span>).
                  </p>
                  <p>
                    <span className="font-semibold text-slate-200">
                      Optional Offline Scene Copies:
                    </span>{' '}
                    <span className="font-mono text-slate-300">Prompt Text (.txt)</span> saves plain
                    prompt text;{' '}
                    <span className="font-mono text-slate-300">Shot-List Binder (.md)</span> saves a
                    human-readable shot list for printing, Google Docs, Notion, or GitHub; and{' '}
                    <span className="font-mono text-slate-300">Scene Data (.json)</span> exports
                    structured shot/frame data for spreadsheets or custom automation scripts.
                  </p>
                  <p>
                    <span className="font-semibold text-slate-200">
                      Full Studio Backup (.json in File / Settings):
                    </span>{' '}
                    Saves all of your film projects, custom shots, and Save Slots into a single
                    backup file you can restore anytime or move to another computer.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'REF_FLYWHEEL' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Round-Trip Reference Sheet Flywheel (Dynamic Brief + 100% Frozen PDF Code)
                </h3>
                <p className="mt-1 text-slate-400">
                  Every reference PDF generated from the Studio’s frozen universal Python/HTML
                  builder auto-slices and auto-wires back into the Ingredients Hub on drop.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-2">
                  <h4 className="font-bold text-white">1. Dynamic Screenplay Scanner Half</h4>
                  <p className="text-slate-400">
                    Scans every scene where a character or location appears across Scenes 1–N:
                    chronological outfit/era shifts, bare-wrist vs wristwatch continuity, character
                    props, or character-free Room360Spec 4-wall passes (0° / 90° / 180° / 270°) +
                    Pillow 2×2 composite, chair-free POV plates, and #FAF5E8 prop turnarounds.
                  </p>
                </div>

                <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-2">
                  <h4 className="font-bold text-white">2. Frozen Universal PDF Builder Half</h4>
                  <p className="text-slate-400">
                    Appends byte-identical <span className="font-mono">STATIC_CHARACTER_SHEET_PDF_CODE</span> or{' '}
                    <span className="font-mono">STATIC_SCENE_SHEET_PDF_CODE</span> (Letter Landscape,
                    #fcfaf5 sheet paper, #faf5e8 114mm artwork frame, and Page-1{' '}
                    <span className="font-mono">Look Label | Look ID | Category | Scenes | Page</span>{' '}
                    table). AI enrichment never alters a single byte of the static code block.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-2">
                <h4 className="font-bold text-white">3. Drop Single or Batch PDFs Back Into Studio</h4>
                <p className="text-slate-400">
                  Drag 1 or 20+ finished PDFs/PNGs onto <span className="font-semibold text-slate-200">+ Add Ingredients (Single or Batch)</span>.
                  The sequential low-memory slicer parses Page 1’s index table, crops each 114mm
                  #FAF5E8 frame one page at a time, stores binary PNG Blobs in IndexedDB, and flips
                  every matching character, room, and bundled prop from <span className="font-mono">Missing Sheet</span> to{' '}
                  <span className="font-mono">Attached</span>.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'GIT_DIFF_UPDATES' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Git-Style LCS Screenplay Commits &amp; Hot-Swap Reference Sheets
                </h3>
                <p className="mt-1 text-slate-400">
                  Rewrite acts, insert flashbacks, or revise costume sheets mid-production without
                  losing custom director shots or rendered daily checkmarks.
                </p>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-1.5">
                  <h4 className="font-bold text-white">
                    Two-Pass Longest Common Subsequence (LCS) Alignment
                  </h4>
                  <p className="text-slate-400">
                    Instead of naive <span className="font-mono">sceneNumber === sceneNumber</span>{' '}
                    overwrites, <span className="font-mono">commitRevisedScreenplayToProject</span>{' '}
                    aligns scenes by Normalized Slugline + Content Fingerprint. Inserting a brand-new
                    Scene 2 shifts old Scene 3 cleanly to Scene 4 while remapping{' '}
                    <span className="font-mono">SC003_SH## → SC004_SH##</span> completion
                    checkmarks, custom shot overrides, and @Ingredient roadmaps untouched.
                  </p>
                </div>

                <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-1.5">
                  <h4 className="font-bold text-white">Delta-Only Recompilation &amp; Hot-Swap PDFs</h4>
                  <p className="text-slate-400">
                    Only modified or newly inserted scenes are recompiled. Dropping an updated
                    Character or Location PDF with an existing <span className="font-mono">lookId</span>{' '}
                    or <span className="font-mono">@Handle</span> hot-swaps its descriptor and binary
                    Blob in place across every linked scene with zero duplicate manifest entries.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'KEYMAP_REFERENCE' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-2">
                <h3 className="text-xs font-bold text-white">
                  craft-web-api / craft-web-host Bridge (<span className="font-mono">window.flowcraft</span>)
                </h3>
                <p className="text-slate-400">
                  Exposes <span className="font-mono">window.flowcraft.commands()</span>,{' '}
                  <span className="font-mono">execute(commandId, args)</span>,{' '}
                  <span className="font-mono">request(method, params)</span>,{' '}
                  <span className="font-mono">docInspect()</span>, and{' '}
                  <span className="font-mono">uiInspect()</span>, plus URL flags{' '}
                  <span className="font-mono">?host=parent</span> and{' '}
                  <span className="font-mono">?chrome=none|notitlebar|nofiletab</span>.
                </p>
              </div>

              <div className="flex items-center gap-2.5 rounded-lg border border-[#24324c] bg-[#090d16] px-3.5 py-2">
                <Search className="h-4 w-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  aria-label="Search command reference"
                  value={shortcutFilter}
                  onChange={(e) => setShortcutFilter(e.target.value)}
                  placeholder="Search commands by title, category, or dotted key..."
                  className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              <div className="overflow-hidden rounded-xl border border-[#1d283d]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-[#1d283d] bg-[#090e19] text-[11px] font-semibold text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Action</th>
                      <th className="px-4 py-2.5">Dotted ID</th>
                      <th className="px-4 py-2.5 text-right">Chord</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#182235] bg-[#0c1220]">
                    {commands.map((cmd) => (
                      <tr key={cmd.id} className="hover:bg-[#121b2e]">
                        <td className="px-4 py-2 font-medium text-slate-100">{cmd.title}</td>
                        <td className="px-4 py-2 font-mono text-[11px] text-indigo-300">
                          {cmd.id}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-[11px] text-slate-200 tabular-nums">
                          {cmd.displayChord || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'STORAGE_ABOUT' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-2">
                <h3 className="text-xs font-bold text-white">
                  Auto-Save History, Undo / Redo, Crash Recovery &amp; Atomic .bak Vault
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 font-mono text-[11px] text-slate-300 tabular-nums">
                  <div>Settings Backend: {loadReport.storageBackend}</div>
                  <div>Load Status: {loadReport.status}</div>
                  <div>Portable Mode: {loadReport.portableMode ? 'Enabled' : 'Browser IndexedDB'}</div>
                  <div>
                    Active Projects / Save Slots: {health?.savedProjectsCount ?? activeProjects.length}{' '}
                    / {health?.namedSaveSlotsUsedCount ?? 0}
                  </div>
                </div>
                <p className="pt-1 text-slate-400">
                  Every shot edit, script commit, and project change records a compact checkpoint in
                  the rolling <span className="text-slate-200">Auto-Save &amp; Undo History</span>{' '}
                  journal (<span className="font-mono">Ctrl+Z / ⌘Z</span> to Undo,{' '}
                  <span className="font-mono">Ctrl+Shift+Z / ⌘⇧Z</span> to Redo, or{' '}
                  <span className="font-mono">Alt+H</span> to jump to any prior step like Photoshop).
                  If the app or browser ever unexpectedly quits or loses power, the{' '}
                  <span className="font-mono">craft-quit</span> session guard automatically reopens
                  your last known project and scene on startup, while{' '}
                  <span className="font-mono">craft-atomic</span> rotates verified{' '}
                  <span className="font-mono">.bak</span> backups for both settings and history.
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onExecuteCommand('edit.history');
                    }}
                    className="rounded-lg border border-[#2a3a58] bg-[#141e33] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white whitespace-nowrap shrink-0"
                  >
                    Open Auto-Save History
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onExecuteCommand('app.downloadsUpdates');
                    }}
                    className="rounded-lg border border-[#2a3a58] bg-[#141e33] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:text-white whitespace-nowrap shrink-0"
                  >
                    macOS · Windows · Linux Downloads &amp; Updates
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[#1d283d] bg-[#0e1524] p-4 space-y-2">
                <h3 className="text-xs font-bold text-white">
                  About &amp; Open-Source Attribution (Apache-2.0 / MIT)
                </h3>
                <p className="text-slate-300">
                  <span className="font-semibold text-white">
                    Google Flow Feature-Film Studio v2.2.0
                  </span>{' '}
                  — Full 135-Scene Theatrical Film-Language State Machine, @Ingredient Hub, and
                  Premiere Pro 24fps XML Workbench. Licensed under Apache-2.0.
                </p>
                <div className="rounded-lg border border-[#22304a] bg-[#080c15] p-3.5 space-y-1.5 text-[11px] text-slate-300">
                  <p className="font-semibold text-white">
                    ArtCraft / storytold/craft-libs Shell &amp; Desktop Host Attribution
                  </p>
                  <p className="font-mono text-slate-300">
                    Copyright (c) 2026 ArtCraft Team and the craft-libs contributors
                  </p>
                  <p className="text-slate-400">
                    Source: https://github.com/storytold/craft-libs · Dual-licensed under MIT OR
                    Apache-2.0. Provides the architectural contract and native Rust desktop host
                    crates (<span className="font-mono">craft-aaf</span>,{' '}
                    <span className="font-mono">craft-ai-core</span>,{' '}
                    <span className="font-mono">craft-atomic</span>,{' '}
                    <span className="font-mono">craft-dialogs</span>,{' '}
                    <span className="font-mono">craft-flags</span>,{' '}
                    <span className="font-mono">craft-mesh</span>,{' '}
                    <span className="font-mono">craft-platform</span>,{' '}
                    <span className="font-mono">craft-quit</span>,{' '}
                    <span className="font-mono">craft-settings</span>,{' '}
                    <span className="font-mono">craft-timeline</span>,{' '}
                    <span className="font-mono">craft-update</span>,{' '}
                    <span className="font-mono">craft-web-api</span>,{' '}
                    <span className="font-mono">craft-web-host</span>).
                  </p>
                </div>
                <p className="text-[11px] text-slate-400">
                  Additional open-source dependencies: React 19 (MIT), Vite (MIT), Tailwind CSS
                  (MIT), Lucide Icons (ISC), and Mozilla PDF.js / pdfjs-dist (Apache-2.0). See root{' '}
                  <span className="font-mono">NOTICE</span>,{' '}
                  <span className="font-mono">THIRD_PARTY_NOTICES.md</span>, and{' '}
                  <span className="font-mono">ATTRIBUTION.md</span> for full notices.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
