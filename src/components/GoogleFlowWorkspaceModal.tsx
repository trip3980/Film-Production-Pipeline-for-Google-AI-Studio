// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileImage,
  FolderKanban,
  Mic,
  Settings2,
  Sliders,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import type { CompiledSceneFlowPackage, FlowGenerationMode } from '../lib/googleFlowCompiler';
import { buildFlowWorkspaceSetupBundle } from '../services/flowWorkspaceOptimizer';
import type { FlowAssignedVoiceLockRecord, ProjectPack } from '../types/projectPack';
import { copyTextSafe } from '../utils/exportSafe';
import { StudioErrorBoundary } from './StudioErrorBoundary';

export type FlowWorkspaceTabId =
  | 'AGENT_MEMORY'
  | 'CHARACTERS_VOICE'
  | 'LIBRARY_COLLECTIONS_NLE'
  | 'IN_FLOW_TOOL';

export interface GoogleFlowWorkspaceModalProps {
  isOpen: boolean;
  initialTab?: FlowWorkspaceTabId;
  project: ProjectPack;
  activeScenePackage: CompiledSceneFlowPackage;
  flowMode: FlowGenerationMode;
  includeFlowAgentCollectionDirective: boolean;
  onToggleFlowAgentCollectionDirective: (nextEnabled: boolean) => void;
  onSaveFlowVoiceLockPreset?: (record: FlowAssignedVoiceLockRecord) => void;
  onClose: () => void;
}

export const GoogleFlowWorkspaceModal: React.FC<GoogleFlowWorkspaceModalProps> = ({
  isOpen,
  initialTab = 'AGENT_MEMORY',
  project,
  activeScenePackage,
  flowMode,
  includeFlowAgentCollectionDirective,
  onToggleFlowAgentCollectionDirective,
  onSaveFlowVoiceLockPreset,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<FlowWorkspaceTabId>(initialTab);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [onlyActiveSceneFiles, setOnlyActiveSceneFiles] = useState<boolean>(false);
  const [characterSearch, setCharacterSearch] = useState<string>('');
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const bundle = useMemo(
    () =>
      buildFlowWorkspaceSetupBundle({
        project,
        activeScenePackage,
        flowMode,
        includeFlowAgentCollectionDirective,
      }),
    [project, activeScenePackage, flowMode, includeFlowAgentCollectionDirective],
  );

  if (!isOpen) {
    return null;
  }

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyTextSafe(text);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopiedId(id);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedId((cur) => (cur === id ? null : cur));
      }, 1600);
    }
  };

  const filteredCharacters = bundle.characterVoiceCards.filter((card) => {
    const q = characterSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      card.handle.toLowerCase().includes(q) ||
      card.characterDisplayName.toLowerCase().includes(q) ||
      card.outfitLabel.toLowerCase().includes(q) ||
      card.sharedVoiceGroupLabel.toLowerCase().includes(q)
    );
  });

  const filteredLibrary = bundle.libraryIngredients.filter((item) => {
    const q = characterSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.handle.toLowerCase().includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.plateFilename.toLowerCase().includes(q)
    );
  });

  const visibleChecklistRows = onlyActiveSceneFiles
    ? bundle.filenameChecklist.filter((r) => r.inActiveScene)
    : bundle.filenameChecklist;

  const fullChecklistCopyText = visibleChecklistRows
    .map((r) => `${r.plateFilename} -> ${r.handle} (${r.kindLabel} · ${r.flowDestination})`)
    .join('\n');

  const tabs: Array<{
    id: FlowWorkspaceTabId;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }> = [
    {
      id: 'AGENT_MEMORY',
      label: 'Agent Settings & Memory',
      icon: <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />,
      badge: '3 Cards',
    },
    {
      id: 'CHARACTERS_VOICE',
      label: 'Characters & Voice Lock',
      icon: <Mic className="h-3.5 w-3.5" aria-hidden="true" />,
      badge: `${bundle.characterVoiceCards.length}`,
    },
    {
      id: 'LIBRARY_COLLECTIONS_NLE',
      label: 'Library @Filenames & 1:1 NLE',
      icon: <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />,
      badge: `${bundle.activeSceneCode}_SH01`,
    },
    {
      id: 'IN_FLOW_TOOL',
      label: 'In-Flow Custom Tool',
      icon: <Wrench className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="flow-workspace-setup-title"
      data-testid="google-flow-workspace-modal"
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-[6px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] text-slate-100 shadow-2xl">
        {/* Compact Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--craft-border-hairline)] bg-[var(--craft-surface-canvas)] px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-[#2d81ff]/40 bg-[#2d81ff]/15 text-[#60a5fa] shrink-0">
              <Sliders className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="flow-workspace-setup-title"
                className="truncate text-[14px] font-semibold text-white"
              >
                Google Flow Workspace Setup — {bundle.projectTitle}
              </h2>
              <p className="truncate text-[11.5px] text-slate-400">
                Native Flow Memory, Shared Character Voice Locks, Library{' '}
                <span className="font-mono text-slate-300">.png/.jpg</span> @Filenames &amp; 1:1{' '}
                <span className="font-mono text-[#60a5fa]">{bundle.activeSceneCode}_SH01.mp4</span>{' '}
                NLE Relink
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Flow Workspace Setup"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] text-slate-300 hover:bg-[#282a31] hover:text-white transition-colors shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* 4-Tab Bar */}
        <div
          role="tablist"
          aria-label="Google Flow Workspace Setup tabs"
          className="flex flex-wrap items-center gap-1 border-b border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] px-4 py-1.5"
        >
          {tabs.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[3px] px-2.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                  isSelected
                    ? 'bg-[#2d81ff] text-white'
                    : 'bg-[var(--craft-surface-raised)] text-slate-300 hover:bg-[#252830] hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`rounded-[3px] px-1.5 py-0.2 font-mono text-[10.5px] ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-[#121316] text-slate-400'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <StudioErrorBoundary boundaryTitle="Google Flow Workspace Setup">
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[var(--craft-surface-canvas)]">
            {/* TAB 1: Agent Settings & Memory */}
            {activeTab === 'AGENT_MEMORY' && (
              <div className="space-y-4" data-testid="flow-tab-agent-memory">
                {/* Credit-Safe Agent Defaults Checklist */}
                <section className="rounded-[6px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-white">
                        1. Recommended Flow Agent Defaults (Set Once Before Pasting Batches)
                      </h3>
                      <p className="text-[12px] text-slate-400">
                        Lock these 4 controls in Google Flow’s prompt bar so multi-shot scene
                        packets never burn 2×–4× credits per cut.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {bundle.agentDefaultsChecklist.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-[4px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] p-2.5 space-y-1"
                      >
                        <div className="text-[11px] font-medium text-slate-400">
                          {item.settingLabel}
                        </div>
                        <div className="font-mono text-[12px] font-semibold text-[#60a5fa]">
                          {item.recommendedValue}
                        </div>
                        <p className="text-[11px] leading-snug text-slate-300">
                          {item.rationale}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* 3 Dynamic Agent Settings -> Memory Cards */}
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-white">
                        2. Flow Agent Settings → Memory Cards (Paste Once Per Film Project)
                      </h3>
                      <p className="text-[12px] text-slate-400">
                        Storing these 3 persistent rules in{' '}
                        <span className="font-mono text-slate-200">Agent Settings → Memory</span>{' '}
                        eliminates repeating boilerplate paragraphs on every shot prompt.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'all-memory-cards',
                          bundle.memoryCards.map((c) => c.copyCombinedText).join('\n\n'),
                        )
                      }
                      className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[#2d81ff]/50 bg-[#2d81ff] px-2.5 text-[12px] font-medium text-white hover:bg-[#3b8bff] transition-colors shrink-0"
                    >
                      {copiedId === 'all-memory-cards' ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copiedId === 'all-memory-cards'
                          ? 'Copied All 3 Memory Cards'
                          : 'Copy All 3 Memory Cards'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {bundle.memoryCards.map((card) => (
                      <div
                        key={card.id}
                        className="rounded-[6px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] p-3.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex h-5 items-center rounded-[3px] bg-[#2d81ff]/20 px-1.5 font-mono text-[11px] font-semibold text-[#60a5fa]">
                              Memory #{card.cardNumber}
                            </span>
                            <span className="truncate text-[13px] font-semibold text-white">
                              {card.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopy(`${card.id}-title`, card.title)}
                              className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] px-2 text-[11.5px] text-slate-200 hover:bg-[#282a31]"
                            >
                              {copiedId === `${card.id}-title` ? (
                                <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Copy Title</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(`${card.id}-instruction`, card.instruction)
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-[#2d81ff]/50 bg-[#2d81ff]/20 px-2.5 text-[11.5px] font-medium text-[#93c5fd] hover:bg-[#2d81ff] hover:text-white transition-colors"
                            >
                              {copiedId === `${card.id}-instruction` ? (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Copy className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>
                                {copiedId === `${card.id}-instruction`
                                  ? 'Copied Instruction'
                                  : 'Copy Instruction'}
                              </span>
                            </button>
                          </div>
                        </div>

                        <p className="rounded-[4px] border border-[var(--craft-border-hairline)] bg-[#101116] p-2.5 text-[12px] leading-relaxed text-slate-200">
                          {card.instruction}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 2: Characters & Voice Lock */}
            {activeTab === 'CHARACTERS_VOICE' && (
              <div className="space-y-4" data-testid="flow-tab-characters-voice">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] p-3">
                  <div className="space-y-0.5">
                    <h3 className="text-[13px] font-semibold text-white">
                      Flow <span className="font-mono text-[#60a5fa]">Characters</span> (Speaking +
                      Voice Lock) vs. Flow <span className="font-mono text-emerald-300">Library</span>{' '}
                      (Pets, 360° Rooms &amp; Props)
                    </h3>
                    <p className="text-[12px] text-slate-400">
                      Multi-outfit characters share one{' '}
                      <span className="text-amber-300 font-medium">Shared Voice Group</span> — bind
                      the exact same Flow Voice across all outfit entries so voices never drift
                      mid-movie.
                    </p>
                  </div>
                  <input
                    type="search"
                    value={characterSearch}
                    onChange={(e) => setCharacterSearch(e.target.value)}
                    aria-label="Filter Flow Characters and Library plates"
                    placeholder="Filter @Character, outfit, pet, room…"
                    className="h-7 w-60 rounded-[3px] border border-[var(--craft-border-hairline)] bg-[#101116] px-2.5 text-[12px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                  />
                </div>

                {/* Speaking Characters Cards */}
                <div className="space-y-2.5">
                  <h4 className="text-[12px] font-semibold uppercase tracking-wide text-slate-300">
                    Speaking Flow Characters ({filteredCharacters.length})
                  </h4>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {filteredCharacters.map((card) => (
                      <div
                        key={card.handle}
                        className="rounded-[6px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[12.5px] font-semibold text-[#60a5fa]">
                                {card.flowCharacterTag}
                              </span>
                              <span className="rounded-[3px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] px-1.5 py-0.5 font-mono text-[10.5px] text-slate-300">
                                {card.sceneRangeSummary}
                              </span>
                              {card.watchStateBadge && (
                                <span className="rounded-[3px] border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-sky-200">
                                  {card.watchStateBadge}
                                </span>
                              )}
                            </div>
                            <div className="text-[12.5px] font-medium text-white">
                              {card.outfitLabel}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCopy(`tag-${card.handle}`, card.flowCharacterTag)}
                            className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] px-2 font-mono text-[11px] text-slate-200 hover:bg-[#282a31]"
                          >
                            {copiedId === `tag-${card.handle}` ? (
                              <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>Copy @Name</span>
                          </button>
                        </div>

                        {/* Shared Voice Group Badge + Persistent Flow UI Voice Preset */}
                        <div className="space-y-1.5 rounded-[4px] border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11.5px] text-amber-100">
                          <div className="flex items-start gap-2">
                            <Volume2
                              className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold">{card.sharedVoiceGroupLabel}</span>
                              <span className="block text-[11px] text-amber-200/85">
                                Timbre: {card.voiceTimbreSummary}
                              </span>
                            </div>
                          </div>
                          {onSaveFlowVoiceLockPreset && (
                            <div className="flex items-center gap-1.5 pt-1 border-t border-amber-400/20">
                              <label
                                htmlFor={`voice-preset-${card.handle}`}
                                className="text-[10.5px] text-amber-200 shrink-0"
                              >
                                Assigned Flow Voice:
                              </label>
                              <input
                                id={`voice-preset-${card.handle}`}
                                type="text"
                                defaultValue={card.flowUiAssignedVoiceName ?? ''}
                                placeholder="e.g. Umbreel male smooth"
                                onBlur={(e) => {
                                  const val = e.target.value.trim();
                                  if (val !== (card.flowUiAssignedVoiceName ?? '')) {
                                    onSaveFlowVoiceLockPreset({
                                      voiceGroupId: card.sharedVoiceGroupId,
                                      characterDisplayName: card.characterDisplayName,
                                      flowUiAssignedVoiceName: val || undefined,
                                      primaryVoiceLockedHandle:
                                        card.sharedVoiceSiblingHandles[0] ?? card.handle,
                                      linkedHandles: card.sharedVoiceSiblingHandles,
                                      updatedAtIso: new Date().toISOString(),
                                    });
                                  }
                                }}
                                className="h-6 flex-1 rounded-[3px] border border-amber-300/30 bg-[#0b0c0e] px-2 font-mono text-[11px] text-amber-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                              />
                            </div>
                          )}
                        </div>

                        {/* Recommended 1-2 .png/.jpg Image Plates */}
                        <div className="rounded-[4px] border border-[var(--craft-border-hairline)] bg-[#101116] p-2 space-y-1 text-[11.5px] text-slate-300">
                          <div className="font-medium text-slate-200">
                            Upload 1–2 Reference Image Plates (.png / .jpg on #FAF5E8):
                          </div>
                          <div className="font-mono text-[11px] text-slate-300">
                            1. {card.recommendedUploadPlates[0]}
                          </div>
                          <div className="font-mono text-[11px] text-slate-400">
                            2. {card.recommendedUploadPlates[1]}
                          </div>
                        </div>

                        {/* Copyable Character Info & 8-Second Sample Dialogue */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(`info-${card.handle}`, card.characterInfoCopyText)
                            }
                            className="inline-flex h-7 items-center justify-center gap-1.5 rounded-[3px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] px-2 text-[11.5px] font-medium text-slate-200 hover:bg-[#282a31]"
                          >
                            {copiedId === `info-${card.handle}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {copiedId === `info-${card.handle}`
                                ? 'Copied Character Info'
                                : 'Copy Character Info'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopy(`voice-${card.handle}`, card.sampleVoiceLockLineCopyText)
                            }
                            title={card.sampleVoiceLockLineCopyText}
                            className="inline-flex h-7 items-center justify-center gap-1.5 rounded-[3px] border border-[#2d81ff]/50 bg-[#2d81ff]/20 px-2 text-[11.5px] font-medium text-[#93c5fd] hover:bg-[#2d81ff] hover:text-white transition-colors"
                          >
                            {copiedId === `voice-${card.handle}` ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {copiedId === `voice-${card.handle}`
                                ? 'Copied 8s Voice Line'
                                : 'Copy 8s Voice Lock Line'}
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Non-Speaking Pets, Character-Free 360° Rooms & Isolated Props -> Flow Library */}
                <div className="space-y-2 pt-2">
                  <h4 className="text-[12px] font-semibold uppercase tracking-wide text-slate-300">
                    Flow Library Image Ingredients — Non-Speaking Pets, Character-Free 360° Rooms
                    &amp; Props ({filteredLibrary.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {filteredLibrary.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-2 rounded-[4px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] p-2.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11.5px] font-semibold text-emerald-300">
                              {item.handle}
                            </span>
                            <span className="rounded-[3px] bg-[var(--craft-surface-raised)] px-1.5 py-0.5 text-[10.5px] text-slate-300">
                              {item.category}
                            </span>
                          </div>
                          <div className="truncate text-[12px] text-white">{item.label}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            File: {item.plateFilename} · {item.sceneRangeSummary}
                          </div>
                          <div className="text-[11px] text-slate-400">{item.backgroundRule}</div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopy(`lib-${item.id}`, item.plateFilename)}
                          className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] px-2 font-mono text-[11px] text-slate-200 hover:bg-[#282a31] shrink-0"
                        >
                          {copiedId === `lib-${item.id}` ? (
                            <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <FileImage className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>Copy File</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: Library @Filenames, Collections & 1:1 NLE Relink */}
            {activeTab === 'LIBRARY_COLLECTIONS_NLE' && (
              <div className="space-y-4" data-testid="flow-tab-library-collections">
                {/* Auto-Collection & 1:1 Clip Naming Toggle Card */}
                <section className="rounded-[6px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 max-w-2xl">
                      <h3 className="text-[13px] font-semibold text-white">
                        1:1 Canonical Clip Naming (
                        <span className="font-mono text-[#60a5fa]">
                          {bundle.activeSceneCode}_SH01.mp4
                        </span>
                        ) &amp; Flow Agent Auto-Collection Directive
                      </h3>
                      <p className="text-[12px] text-slate-400">
                        When enabled (default), every{' '}
                        <span className="text-slate-200 font-medium">[Copy Scene Flow Packet]</span>{' '}
                        and <span className="text-slate-200 font-medium">[Flow Batch 1 (1–6)]</span>{' '}
                        ends with a 1-line Flow Agent instruction that renames generated videos{' '}
                        <span className="font-mono text-slate-200">
                          {bundle.activeSceneCode}_SH01..SH
                          {String(bundle.activeSceneTotalShots).padStart(2, '0')}
                        </span>{' '}
                        and groups them into a scene Collection.
                      </p>
                    </div>

                    <label className="inline-flex items-center gap-2 rounded-[4px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] px-3 py-1.5 text-[12px] font-medium text-white cursor-pointer select-none shrink-0">
                      <input
                        type="checkbox"
                        checked={includeFlowAgentCollectionDirective}
                        onChange={(e) => onToggleFlowAgentCollectionDirective(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-[#2d81ff] focus:ring-[#2d81ff]"
                      />
                      <span>Include Flow Agent Rename &amp; Collection Step</span>
                    </label>
                  </div>

                  <div className="rounded-[4px] border border-[var(--craft-border-hairline)] bg-[#101116] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-slate-400">
                        Active Scene Closing Directive ({bundle.activeSceneCode}):
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            'collection-directive',
                            bundle.activeSceneCollectionDirectivePreview,
                          )
                        }
                        className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] px-2 text-[11px] text-slate-200 hover:bg-[#282a31]"
                      >
                        {copiedId === 'collection-directive' ? (
                          <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>Copy Directive</span>
                      </button>
                    </div>
                    <p className="font-mono text-[11.5px] leading-relaxed text-emerald-300">
                      {bundle.activeSceneCollectionDirectivePreview}
                    </p>
                  </div>

                  {/* 4-Suite 1:1 Relink Verification Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {bundle.nleRelinkTargets.map((t) => (
                      <div
                        key={t.suiteName}
                        className="rounded-[4px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] p-2 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-semibold text-white">
                            {t.suiteName}
                          </span>
                          <span className="text-[10.5px] text-slate-400">{t.formatLabel}</span>
                        </div>
                        <div className="truncate font-mono text-[11px] text-[#93c5fd]">
                          {t.clipReferenceExample}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Exact @Handle <-> Filename.png Checklist */}
                <section className="rounded-[6px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-[13px] font-semibold text-white">
                        Exact <span className="font-mono text-[#60a5fa]">Filename.png ↔ @Handle</span>{' '}
                        Upload Checklist ({visibleChecklistRows.length})
                      </h3>
                      <p className="text-[12px] text-slate-400">
                        Naming your image plates cleanly before uploading to Flow Library lets{' '}
                        <span className="font-mono text-slate-200">@Autocomplete</span> find them
                        instantly.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={onlyActiveSceneFiles}
                          onChange={(e) => setOnlyActiveSceneFiles(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-[#2d81ff]"
                        />
                        <span>Active {bundle.activeSceneCode} Only</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => handleCopy('full-filename-checklist', fullChecklistCopyText)}
                        className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[#2d81ff]/50 bg-[#2d81ff] px-2.5 text-[12px] font-medium text-white hover:bg-[#3b8bff]"
                      >
                        {copiedId === 'full-filename-checklist' ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {copiedId === 'full-filename-checklist'
                            ? 'Copied Checklist'
                            : 'Copy Filename Checklist'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto rounded-[4px] border border-[var(--craft-border-hairline)] bg-[#101116] divide-y divide-[#232630]">
                    {visibleChecklistRows.map((row) => (
                      <div
                        key={row.handle}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[12px]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {row.inActiveScene && (
                            <span className="rounded-[3px] bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 shrink-0">
                              {bundle.activeSceneCode}
                            </span>
                          )}
                          <span className="font-mono text-[11.5px] font-semibold text-white">
                            {row.plateFilename}
                          </span>
                          <span className="text-slate-500">→</span>
                          <span className="font-mono text-[11.5px] text-[#60a5fa]">
                            {row.handle}
                          </span>
                          <span className="hidden md:inline truncate text-slate-400">
                            — {row.label}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-slate-400">{row.flowDestination}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(`fn-${row.handle}`, row.plateFilename)}
                            className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] px-2 font-mono text-[10.5px] text-slate-200 hover:bg-[#282a31]"
                          >
                            {copiedId === `fn-${row.handle}` ? (
                              <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>Copy</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}

            {/* TAB 4: In-Flow Custom Tool */}
            {activeTab === 'IN_FLOW_TOOL' && (
              <div className="space-y-4" data-testid="flow-tab-custom-tool">
                <section className="rounded-[6px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-panel)] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-[13.5px] font-semibold text-white">
                        Google Flow <span className="font-mono text-[#60a5fa]">Tools → Create Tool</span>
                        : “{bundle.inFlowCustomTool.toolTitle}”
                      </h3>
                      <p className="text-[12px] text-slate-400">
                        {bundle.inFlowCustomTool.toolSummary}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'create-tool-prompt',
                          bundle.inFlowCustomTool.createToolBuilderPrompt,
                        )
                      }
                      className="inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[#2d81ff]/50 bg-[#2d81ff] px-3 text-[12px] font-medium text-white hover:bg-[#3b8bff] transition-colors shrink-0"
                    >
                      {copiedId === 'create-tool-prompt' ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copiedId === 'create-tool-prompt'
                          ? 'Copied Create-Tool Specification'
                          : 'Copy Create-Tool Prompt'}
                      </span>
                    </button>
                  </div>

                  <ol className="list-decimal list-inside space-y-1 rounded-[4px] border border-[var(--craft-border-hairline)] bg-[var(--craft-surface-raised)] p-3 text-[12px] text-slate-200">
                    {bundle.inFlowCustomTool.whereToPasteSteps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>

                  <pre className="overflow-x-auto whitespace-pre-wrap rounded-[4px] border border-[var(--craft-border-hairline)] bg-[#101116] p-3 font-mono text-[11.5px] leading-relaxed text-slate-200">
                    {bundle.inFlowCustomTool.createToolBuilderPrompt}
                  </pre>
                </section>
              </div>
            )}
          </div>
        </StudioErrorBoundary>
      </div>
    </div>
  );
};
