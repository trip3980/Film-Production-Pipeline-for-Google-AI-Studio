// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Clipboard, Copy, Plus, RotateCcw } from 'lucide-react';
import {
  type CompiledFlowShot,
  formatShotPromptForCopy,
} from '../lib/googleFlowCompiler';
import type { TheatricalCutDescriptor } from '../lib/shotDecisionEngine';
import { buildFlowMasterId } from '../services/flowMasterSheetEngine';
import { linkedPlateToManualSlotLink } from '../services/plateAutoMatcher';
import { toWholeCutSeconds } from '../utils/rationalTime';
import {
  getPromptModeWorkspaceMeta,
  summarizeBlenderPrevizSections,
} from '../services/promptModeViewHelpers';
import type { ManualSlotPlateLink, PlateApplyScope, ProjectPack } from '../types/projectPack';
import type { DeferredHandheldPropCue, StudioPromptMode } from '../types/promptBubbles';
import type { ShotTakeEntry } from '../lib/craftNaming';
import type { HollywoodDropContext } from '../services/hollywoodAssetPropagator';
import {
  attachOutbound4kPlateToDragEvent,
  prehydrateShotPlatesForOutboundDrag,
} from '../services/outboundFlowDragService';
import { copyTextSafe, parseJsonSafe } from '../utils/exportSafe';
import { SlotPlateLinkPopover } from './SlotPlateLinkPopover';

export interface FlowShotCardProps {
  shot: CompiledFlowShot;
  rawCut: TheatricalCutDescriptor;
  shotIndex: number;
  sceneNumber: number;
  project: ProjectPack;
  promptMode: StudioPromptMode;
  includePlateHandlesOnCopy: boolean;
  isSelected: boolean;
  isCompleted: boolean;
  masterThumbUrlsByKey?: ReadonlyMap<string, string>;
  takes?: readonly ShotTakeEntry[];
  onSelectShot: (shotId: string) => void;
  onToggleComplete: (shotId: string) => void;
  onResetAllShotEdits?: (shotId: string) => void;
  onResetShotLinks?: (shotId: string) => void;
  onInsert4sPropCutaway?: (
    shotIndex: number,
    deferredProp: DeferredHandheldPropCue,
  ) => void;
  onLinkSlotPlate: (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    link: ManualSlotPlateLink,
    scope: PlateApplyScope,
  ) => void;
  onDropFilesOnSlot: (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    files: FileList | readonly File[],
    scope?: PlateApplyScope,
  ) => void;
  onClearManualSlotLink: (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    scope: PlateApplyScope,
  ) => void;
  rootHandle?: FileSystemDirectoryHandle | null;
  onIngestFootageDrop?: (shotId: string, file: File) => void | Promise<void>;
  onHollywoodDrop?: (
    files: FileList | readonly File[],
    context: HollywoodDropContext,
  ) => void | Promise<void>;
  onSwitchCircledTake?: (shotId: string, takeNumber: number) => void;
  onCopyPlatePng?: (fullFileName: string) => void | Promise<void>;
}

function formatPlainAudioLabel(shot: CompiledFlowShot): string {
  switch (shot.deliveryType) {
    case 'onscreen':
      return 'Spoken Dialogue';
    case 'vocal_nonverbal':
      return 'Vocal Sound (Mouth SFX)';
    case 'offscreen_os':
      return 'Off-Screen Dialogue';
    case 'voiceover_vo':
      return 'Voiceover Only';
    default:
      return 'Silent Action';
  }
}

function formatHumanFramingLabel(shotScaleLabel: string): string {
  return shotScaleLabel
    .replace(/\s*\([^)]*\)\s*/g, '')
    .replace(/\bMCU\b/g, 'Medium Close-Up')
    .replace(/\bCU\b/g, 'Close-Up')
    .replace(/\bECU\b/g, 'Extreme Close-Up')
    .replace(/\bMS\b/g, 'Medium Shot')
    .replace(/\bWS\b/g, 'Wide Shot')
    .trim();
}

const FlowShotCardInner: React.FC<FlowShotCardProps> = ({
  shot,
  rawCut,
  shotIndex,
  sceneNumber,
  project,
  promptMode,
  includePlateHandlesOnCopy,
  isSelected,
  isCompleted,
  masterThumbUrlsByKey,
  takes,
  onSelectShot,
  onToggleComplete,
  onResetAllShotEdits,
  onResetShotLinks,
  onInsert4sPropCutaway,
  onLinkSlotPlate,
  onDropFilesOnSlot,
  onClearManualSlotLink,
  rootHandle,
  onIngestFootageDrop,
  onHollywoodDrop,
  onSwitchCircledTake,
  onCopyPlatePng,
}) => {
  const [copiedState, setCopiedState] = useState<
    | 'primary'
    | 'alt'
    | 'both'
    | 'shotId'
    | 'filename'
    | 'b_rig'
    | 'b_cam'
    | 'code_1'
    | 'code_2'
    | 'code_3'
    | null
  >(null);
  const [copiedPngSlot, setCopiedPngSlot] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [dragOverSlot, setDragOverSlot] = useState<1 | 2 | 3 | null>(null);
  const [isCardFootageDragOver, setIsCardFootageDragOver] = useState<boolean>(false);
  const [activePopoverSlot, setActivePopoverSlot] = useState<{
    slotNumber: 1 | 2 | 3;
    rect: DOMRect;
  } | null>(null);

  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const effectiveShotForCopy = {
    ...shot,
    compiledBlenderPrompt: shot.customBlenderPromptText ?? shot.compiledBlenderPrompt,
  };

  const activeFlowPromptForCopy = formatShotPromptForCopy(effectiveShotForCopy, {
    promptMode: 'flow_2d',
    includePlateHandlesOnCopy,
  });
  const activeBlenderPromptForCopy = formatShotPromptForCopy(effectiveShotForCopy, {
    promptMode: 'blender_3d',
    includePlateHandlesOnCopy,
  });
  const primaryPromptText =
    promptMode === 'blender_3d' ? activeBlenderPromptForCopy : activeFlowPromptForCopy;

  const hasAnyArtistEdits = Boolean(
    shot.hasArtistEdits ||
      shot.hasDialogueEdits ||
      shot.hasPromptOverrideEdits ||
      shot.isDirectorOverride,
  );

  const [isPlatesExpanded, setIsPlatesExpanded] = useState<boolean>(false);

  const promptModeMeta = getPromptModeWorkspaceMeta(promptMode);
  const blenderSummary = summarizeBlenderPrevizSections(shot.blenderSections);

  const triggerCopy = async (
    kind:
      | 'primary'
      | 'alt'
      | 'both'
      | 'shotId'
      | 'filename'
      | 'b_rig'
      | 'b_cam'
      | 'code_1'
      | 'code_2'
      | 'code_3',
    value: string,
  ) => {
    const ok = await copyTextSafe(value);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopiedState(kind);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedState((cur) => (cur === kind ? null : cur));
      }, 1500);
    }
  };

  const handleSlotDrop = (
    e: React.DragEvent<HTMLElement>,
    slotNumber: 1 | 2 | 3,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverSlot(null);

    const linkedPlateId = e.dataTransfer.getData('application/x-flow-plate-id');
    if (linkedPlateId && project.linkedPlatesById?.[linkedPlateId]) {
      const link = linkedPlateToManualSlotLink(project.linkedPlatesById[linkedPlateId]);
      onLinkSlotPlate(shot.shotId, slotNumber, link, 'shot');
      return;
    }

    const serializedManualLink = e.dataTransfer.getData('application/x-flow-manual-link');
    if (serializedManualLink) {
      try {
        const parsed = parseJsonSafe<ManualSlotPlateLink>(serializedManualLink);
        if (parsed && typeof parsed.handle === 'string' && typeof parsed.humanDisplayBadge === 'string') {
          onLinkSlotPlate(shot.shotId, slotNumber, parsed, 'shot');
          return;
        }
      } catch {
        // Ignore malformed drag payload
      }
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFilesOnSlot(shot.shotId, slotNumber, e.dataTransfer.files, 'shot');
    }
  };

  const cutSec = toWholeCutSeconds(shot.editorialDurationSec, 2, 13);
  const flowPromptSec = cutSec + 2;
  const framingLabel = formatHumanFramingLabel(shot.shotScaleLabel);
  const audioLabel = formatPlainAudioLabel(shot);
  const slots = shot.flowReferenceSlots.slice(0, 3);
  const openSlotNumber = slots.length < 3 ? ((slots.length + 1) as 1 | 2 | 3) : null;
  const hasManualShotLinks = Boolean(
    Object.keys(project.shotManualSlotLinksByShotId?.[shot.shotId] ?? {}).length > 0 ||
      Object.keys(project.shotSlotTargetAnglesByShotId?.[shot.shotId] ?? {}).length > 0,
  );
  const deferredProp = shot.stagingGuide.deferredHandheldProp;

  const resolveSlotCanonicalRelPath = (slot: CompiledFlowShot['flowReferenceSlots'][number]): string | undefined => {
    const plates = Object.values(project.linkedPlatesById ?? {});
    const fullName = slot.fullFileName || slot.masterFilename;
    const matched = plates.find(
      (p) =>
        (slot.linkedAssetId && p.assetId === slot.linkedAssetId) ||
        p.filename === fullName ||
        (p.matchedHandle === slot.handle && p.docLink?.relPath),
    );
    return matched?.docLink?.relPath;
  };

  const prehydrateCardPlates = () => {
    const relPaths = slots.map((s) => resolveSlotCanonicalRelPath(s));
    const lockedRef = project.lockedStageShotsByShotId?.[shot.shotId]?.startDocLink?.relPath;
    if (lockedRef) relPaths.push(lockedRef);
    void prehydrateShotPlatesForOutboundDrag(rootHandle ?? null, relPaths);
  };

  return (
    <article
      data-testid={`shot-card-${shot.shotId}`}
      aria-label={`${shot.shotId} — ${framingLabel}`}
      onClick={() => onSelectShot(shot.shotId)}
      onPointerEnter={prehydrateCardPlates}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files') && !dragOverSlot) {
          e.preventDefault();
          e.stopPropagation();
          if (!isCardFootageDragOver) setIsCardFootageDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsCardFootageDragOver(false);
      }}
      onDrop={(e) => {
        setIsCardFootageDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          if (onHollywoodDrop) {
            e.preventDefault();
            e.stopPropagation();
            void onHollywoodDrop(e.dataTransfer.files, {
              targetKind: 'shot',
              sceneNumber,
              shotId: shot.shotId,
              shotNumber: shot.shotNumber,
            });
            return;
          }
          const file = Array.from(e.dataTransfer.files).find((f) =>
            f.type.startsWith('video/') || /\.(m4v|mp4|mov|mxf|webm|mkv)$/i.test(f.name),
          );
          if (file && onIngestFootageDrop) {
            e.preventDefault();
            e.stopPropagation();
            void onIngestFootageDrop(shot.shotId, file);
          }
        }
      }}
      className={`rounded-[3px] border p-4 transition-colors cursor-pointer ${
        isCardFootageDragOver
          ? 'border-[#2d81ff] ring-1 ring-[#2d81ff] bg-[#1a1f28]'
          : isSelected
            ? 'border-white/35 bg-[#171a1f]'
            : isCompleted
              ? 'border-emerald-500/30 bg-[#121417]/90 hover:border-white/25'
              : 'border-[var(--st-border)] bg-[#121417] hover:border-white/25'
      }`}
    >
      {/* Section 1: Header Row + Single Primary [Copy Shot ▾] Split Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 tabular-nums">
          <button
            type="button"
            data-testid={`copy-shot-name-btn-${shot.shotId}`}
            onClick={(e) => {
              e.stopPropagation();
              void triggerCopy('shotId', shot.shotId);
            }}
            aria-label={`Copy shot name ${shot.shotId} for clip naming`}
            title={`Copy shot name "${shot.shotId}" for clip file management`}
            className={`inline-flex h-6 items-center gap-1.5 rounded-[3px] border px-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
              copiedState === 'shotId'
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                : isSelected
                  ? 'border-[#2d81ff]/45 bg-[#2d81ff]/15 text-[#60a5fa] hover:border-[#2d81ff]/75 hover:bg-[#2d81ff]/25'
                  : 'border-white/15 bg-[#171a1f] text-slate-100 hover:border-white/30 hover:bg-[#1f242c]'
            }`}
          >
            <span>{shot.shotId}</span>
            {copiedState === 'shotId' ? (
              <>
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                <span className="font-sans text-[10px] font-medium text-emerald-300">Copied</span>
              </>
            ) : (
              <Copy className="h-3 w-3 opacity-70" aria-hidden="true" />
            )}
          </button>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-slate-200 font-medium">
            {framingLabel} · {cutSec}s Cut ({flowPromptSec}s Prompt)
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span
            className={
              shot.deliveryType === 'onscreen' ||
              shot.deliveryType === 'offscreen_os' ||
              shot.deliveryType === 'vocal_nonverbal'
                ? 'text-slate-200'
                : shot.deliveryType === 'voiceover_vo'
                  ? 'text-amber-200/90'
                  : 'text-slate-400'
            }
          >
            {audioLabel}
          </span>
          {hasAnyArtistEdits && (
            <>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-[#60a5fa]">Edited</span>
            </>
          )}
          {isCompleted && (
            <>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-emerald-300">Rendered</span>
            </>
          )}
          {promptMode === 'flow_2d' && (
            <>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span
                data-testid={`shot-frame0-tier-${shot.shotId}`}
                className="font-mono text-[10px] text-slate-300"
              >
                {shot.stageFrameTier === 'approved_2d_keyframe'
                  ? '★ Frame 0'
                  : shot.stageFrameTier === 'threejs_3d_blockout'
                    ? '◐ 3D Stage'
                    : '○ Unbaked'}
              </span>
              {shot.flowInputMode === 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' &&
                shot.transitionBridge && (
                  <>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span
                      data-testid={`shot-bridge-tag-${shot.shotId}`}
                      title={`${shot.transitionBridge.departureShotId} → ${shot.transitionBridge.arrivalShotId} (${shot.transitionBridge.naturalThresholdPortalLabel})`}
                      className="font-mono text-[10px] text-slate-200"
                    >
                      ⇄ Bridge →{' '}
                      {shot.transitionBridge.arrivalShotId.split('_')[1] ??
                        shot.transitionBridge.arrivalShotId}
                    </span>
                  </>
                )}
            </>
          )}
          {takes && takes.length > 0 && (() => {
            const circled = takes.find((t) => t.circled) ?? takes[takes.length - 1]!;
            const takeStr = `T${String(circled.take).padStart(2, '0')}`;
            const isMezzanine = Boolean(circled.mezzanineRelPath);
            const isQueued = circled.queuedForTranscode && !isMezzanine;
            const ext = (circled.ocfRelPath.split('.').pop() || 'mp4').toUpperCase();

            return (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span
                  title={
                    isMezzanine
                      ? `Mezzanine ready: ${circled.mezzanineRelPath}`
                      : isQueued
                        ? 'Queued for Adobe Media Encoder transcode'
                        : `OCF Daily take: ${circled.ocfRelPath}`
                  }
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded-[3px] border font-semibold inline-flex items-center gap-1 ${
                    isMezzanine
                      ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                      : isQueued
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  }`}
                >
                  ★ {takeStr} · {isMezzanine ? 'MEZZANINE' : isQueued ? 'QUEUED AME' : `OCF ${ext}`}
                </span>

                {takes.length > 1 && (
                  <select
                    title="Switch active ★ Circle Take"
                    value={circled.take}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      e.stopPropagation();
                      onSwitchCircledTake?.(shot.shotId, Number.parseInt(e.target.value, 10));
                    }}
                    className="text-[10px] font-mono bg-[#171a1f] border border-white/20 text-slate-300 rounded-[2px] px-1 py-0.5 cursor-pointer"
                  >
                    {takes.map((t) => (
                      <option key={t.take} value={t.take}>
                        {t.circled ? '★ ' : ''}Take {t.take}
                      </option>
                    ))}
                  </select>
                )}
              </>
            );
          })()}
        </div>

        <div
          ref={menuWrapRef}
          className="relative inline-flex items-center shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            data-testid={`copy-shot-btn-${shot.shotId}`}
            onClick={() => {
              onSelectShot(shot.shotId);
              void triggerCopy('primary', primaryPromptText);
            }}
            aria-label={`Copy ${promptMode === 'blender_3d' ? '3D Previz' : '2D Flow'} prompt for ${shot.shotId}`}
            className="inline-flex h-7 items-center gap-1.5 rounded-l-[3px] bg-[#2d81ff] px-3 text-xs font-medium text-white hover:bg-[#3b8bff] transition-colors whitespace-nowrap"
          >
            {copiedState === 'primary' ||
            copiedState === 'alt' ||
            copiedState === 'both' ||
            copiedState === 'filename' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-200" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{promptModeMeta.primaryShotCopyLabel}</span>
              </>
            )}
          </button>
          <button
            type="button"
            data-testid={`copy-shot-menu-btn-${shot.shotId}`}
            aria-label={`More actions for ${shot.shotId}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="inline-flex h-7 w-6 items-center justify-center rounded-r-[3px] border-l border-white/20 bg-[#2d81ff] text-white hover:bg-[#3b8bff] transition-colors"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label={`Actions for ${shot.shotId}`}
              className="absolute right-0 top-full z-40 mt-1 w-56 rounded-[4px] border border-[var(--st-border)] bg-[#1a1d24] p-1 shadow-2xl text-xs"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void triggerCopy(
                    'alt',
                    promptMode === 'blender_3d'
                      ? activeFlowPromptForCopy
                      : activeBlenderPromptForCopy,
                  );
                }}
                className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
              >
                <span>
                  {promptMode === 'blender_3d'
                    ? 'Copy 2D Google Flow Prompt'
                    : 'Copy 3D Blender Previz'}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void triggerCopy(
                    'both',
                    `[2D GOOGLE FLOW — ${shot.shotId}]\n${activeFlowPromptForCopy}\n\n[3D BLENDER PREVIZ — ${shot.shotId}]\n${activeBlenderPromptForCopy}`,
                  );
                }}
                className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
              >
                <span>Copy Both 2D + 3D</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void triggerCopy('filename', shot.dailyFilename);
                }}
                className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <span>Copy Clip Filename ({shot.dailyFilename})</span>
              </button>
              <div className="my-1 h-px bg-[var(--st-border)]" role="separator" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleComplete(shot.shotId);
                }}
                className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
              >
                <span>{isCompleted ? 'Clear Rendered Mark' : 'Mark Shot as Rendered'}</span>
              </button>
              {hasAnyArtistEdits && onResetAllShotEdits && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onResetAllShotEdits(shot.shotId);
                  }}
                  className="flex w-full items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 text-left text-amber-200 hover:bg-white/10"
                >
                  <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Reset Shot Edits</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Section 2 + 3: Mode-Aware Preview (2D Flow Plate Slots + Action Beat OR 3D Blender Previz Scene/Rig/Camera) */}
      {promptMode === 'blender_3d' ? (
        <div
          data-testid={`shot-blender-preview-${shot.shotId}`}
          className="mt-2.5 pt-2.5 border-t border-white/[0.08] space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
              <span className="rounded-[3px] border border-white/15 bg-[#0b0c0e] px-1.5 py-0.5 font-semibold text-white">
                {shot.blenderCamId} · {shot.canonicalFocalMm}mm
              </span>
              {shot.isReusedCam && (
                <span
                  data-testid={`shot-cam-reused-badge-${shot.shotId}`}
                  className="rounded-[3px] border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-200"
                >
                  Same as {shot.blenderCamId} (Reused)
                </span>
              )}
              <span
                data-testid={`shot-frame-window-${shot.shotId}`}
                className="rounded-[3px] border border-white/15 bg-[#0b0c0e] px-1.5 py-0.5 text-slate-300 tabular-nums"
              >
                F{String(shot.sceneTimelineStartFrame24).padStart(4, '0')}–F
                {String(shot.sceneTimelineEndFrame24).padStart(4, '0')}
              </span>
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                data-testid={`shot-copy-b-cam-${shot.shotId}`}
                onClick={() => void triggerCopy('b_cam', shot.blenderSections.cameraTrack)}
                className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#0b0c0e]/90 px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
              >
                {copiedState === 'b_cam' ? (
                  <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
                )}
                <span>{copiedState === 'b_cam' ? 'Copied Camera' : 'Camera'}</span>
              </button>
              <button
                type="button"
                data-testid={`shot-copy-b-rig-${shot.shotId}`}
                onClick={() => void triggerCopy('b_rig', shot.blenderSections.characterRig)}
                className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#0b0c0e]/90 px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
              >
                {copiedState === 'b_rig' ? (
                  <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
                )}
                <span>{copiedState === 'b_rig' ? 'Copied Rig Slice' : 'Rig Slice'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-[3px] border border-white/10 bg-[#0b0c0e]/75 px-3 py-2 space-y-1.5 text-xs leading-snug">
            <div className="text-slate-400 break-words font-mono text-[11px]">
              {blenderSummary.worldSetRefSummary}
            </div>
            <div className="text-slate-300 break-words line-clamp-2">
              <span className="font-mono text-[11px] text-slate-400">Camera Cut:</span>{' '}
              <span className="text-slate-100">{blenderSummary.cameraSummary}</span>
            </div>
            <div className="text-slate-300 break-words line-clamp-2">
              <span className="font-mono text-[11px] text-slate-400">Action / Rig Slice:</span>{' '}
              <span className="text-slate-100">{blenderSummary.rigSummary}</span>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div
            data-testid={`shot-staging-strip-${shot.shotId}`}
            className="mt-2.5 pt-2.5 border-t border-white/[0.08] space-y-2"
          >
            <div className="space-y-0.5 text-xs leading-snug">
              <div className="text-slate-300 break-words">
                <span className="text-slate-400">Location / Set:</span>{' '}
                <span className="text-slate-100">{shot.stagingGuide.locationOrCabinLine}</span>
              </div>
              <div className="text-slate-300 break-words">
                <span className="text-slate-400">Characters &amp; Props:</span>{' '}
                <span className="text-slate-100">{shot.stagingGuide.charactersAndPropsLine}</span>
              </div>
            </div>

            {/* Shot Reference Plates Disclosure Box (CollapsingHeader pattern: #121417, 1px border-white/15, rounded-[3px], isPlatesExpanded = false by default) */}
            <div
              data-testid={`shot-reference-plates-box-${shot.shotId}`}
              onClick={(e) => e.stopPropagation()}
              className="rounded-[3px] border border-white/15 bg-[#121417] text-slate-200 overflow-hidden"
            >
              {/* Collapsed Bar */}
              <div
                role="button"
                tabIndex={0}
                data-testid={`shot-plates-toggle-${shot.shotId}`}
                aria-expanded={isPlatesExpanded}
                onClick={() => setIsPlatesExpanded((prev) => !prev)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsPlatesExpanded((prev) => !prev);
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => handleSlotDrop(e, openSlotNumber ?? 1)}
                className="min-h-[34px] px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none hover:bg-white/[0.04] transition-colors"
              >
                {/* Left: ▸ Shot Reference Plates (<filled_count>/3 slots) with role chips */}
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <ChevronRight
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
                        isPlatesExpanded ? 'rotate-90 text-white' : ''
                      }`}
                    />
                    <span className="text-[11.5px] font-semibold text-slate-100 whitespace-nowrap">
                      Shot Reference Plates ({slots.length}/3 slots)
                    </span>
                  </div>

                  {/* Role chips: Loc: @Cabin, Char: @Lorene, Prop: @Snoopy */}
                  <div className="flex flex-wrap items-center gap-1">
                    {slots.map((s) => {
                      const rolePrefix =
                        s.slotRole === 'location_master'
                          ? s.isVehicleOrCabinSubject
                            ? 'Cabin'
                            : 'Loc'
                          : s.slotRole === 'character_primary_master'
                            ? 'Char'
                            : s.slotRole === 'character_secondary_master'
                              ? 'Char 2'
                              : s.isVehicleOrCabinSubject
                                ? 'Veh'
                                : 'Prop';
                      const chipFilename = s.fullFileName || s.masterFilename;
                      const chipRelPath = resolveSlotCanonicalRelPath(s);
                      return (
                        <span
                          key={s.slotNumber}
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            attachOutbound4kPlateToDragEvent(e, {
                              canonicalRelPath: chipRelPath,
                              canonicalFilename: chipFilename,
                              internalManualLink: {
                                handle: s.handle,
                                label: s.humanDisplayBadge,
                                humanDisplayBadge: s.humanDisplayBadge,
                                masterFilename: chipFilename,
                                lightingClock: s.lightingClock,
                                isVehicleOrCabinSubject: s.isVehicleOrCabinSubject,
                              },
                              compiledFlowPromptToCopy: activeFlowPromptForCopy,
                            });
                          }}
                          title={`${s.roleLabel}: ${s.handle} — Drag 4K Master PNG straight to Google Flow (auto-copies shot prompt)`}
                          className="font-mono text-[9.5px] px-1.5 py-0.5 rounded-[2px] bg-[#0b0c0e] border border-white/10 text-slate-300 hover:border-white/30 max-w-[130px] truncate cursor-grab active:cursor-grabbing"
                        >
                          {rolePrefix}: {s.handle}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* Right: If overflow occurred, show a calm amber badge: 3-Slot Limit: Prop Overflow */}
                {deferredProp && (
                  <span
                    data-testid={`shot-prop-overflow-badge-${shot.shotId}`}
                    className="inline-flex items-center gap-1 rounded-[2px] border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 text-[10.5px] font-medium text-amber-200 shrink-0"
                  >
                    3-Slot Limit: Prop Overflow
                  </span>
                )}
              </div>

              {/* Expanded Content: Vertical 3-row stack for Slot 1, Slot 2, Slot 3 */}
              {isPlatesExpanded && (
                <div
                  data-testid={`shot-plates-expanded-body-${shot.shotId}`}
                  className="border-t border-white/10 p-2.5 space-y-2 bg-[#0d0e11]"
                >
                  <div className="space-y-1.5">
                    {([1, 2, 3] as const).map((slotNum) => {
                      const slot = slots.find((s) => s.slotNumber === slotNum);
                      if (!slot) {
                        return (
                          <div
                            key={`empty-slot-${slotNum}`}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (dragOverSlot !== slotNum) setDragOverSlot(slotNum);
                            }}
                            onDragLeave={() => {
                              setDragOverSlot((cur) => (cur === slotNum ? null : cur));
                            }}
                            onDrop={(e) => handleSlotDrop(e, slotNum)}
                            className={`flex items-center justify-between gap-2 p-2 rounded-[3px] border border-dashed text-xs transition-colors ${
                              dragOverSlot === slotNum
                                ? 'border-[#2d81ff] bg-[#171a1f] text-white'
                                : 'border-white/15 bg-[#121417]/50 text-slate-400'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-16 aspect-video rounded-[2px] bg-[#0b0c0e] border border-dashed border-white/15 flex items-center justify-center shrink-0">
                                <span className="font-mono text-[9px] text-slate-500">
                                  SLOT {slotNum}
                                </span>
                              </div>
                              <span className="font-mono text-[11px] text-slate-400">
                                Empty Slot {slotNum} · Drag plate here or link
                              </span>
                            </div>
                            <button
                              type="button"
                              data-testid={`shot-open-slot-${shot.shotId}-${slotNum}`}
                              onClick={(e) => {
                                onSelectShot(shot.shotId);
                                setActivePopoverSlot({
                                  slotNumber: slotNum,
                                  rect: e.currentTarget.getBoundingClientRect(),
                                });
                              }}
                              className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                            >
                              <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>Link Plate</span>
                            </button>
                          </div>
                        );
                      }

                      const masterId = buildFlowMasterId(slot.handle, slot.lightingClock);
                      const masterKey = `${project.projectId}::MASTER::${masterId}`;
                      const thumbUrl =
                        slot.thumbnailDataUrl ||
                        (slot.linkedAssetId
                          ? masterThumbUrlsByKey?.get(slot.linkedAssetId)
                          : null) ||
                        masterThumbUrlsByKey?.get(masterKey) ||
                        masterThumbUrlsByKey?.get(slot.handle) ||
                        null;
                      const isDraggingOver = dragOverSlot === slot.slotNumber;
                      const fullFilename = slot.fullFileName || slot.masterFilename;
                      const isSlotCopied = copiedState === (`code_${slotNum}` as const);

                      const slotRelPath = resolveSlotCanonicalRelPath(slot);

                      return (
                        <div
                          key={`active-slot-${slotNum}`}
                          data-testid={`shot-slot-row-${shot.shotId}-${slotNum}`}
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            attachOutbound4kPlateToDragEvent(e, {
                              canonicalRelPath: slotRelPath,
                              canonicalFilename: fullFilename,
                              internalManualLink: {
                                handle: slot.handle,
                                label: slot.humanDisplayBadge,
                                humanDisplayBadge: slot.humanDisplayBadge,
                                masterFilename: fullFilename,
                                lightingClock: slot.lightingClock,
                                isVehicleOrCabinSubject: slot.isVehicleOrCabinSubject,
                              },
                              compiledFlowPromptToCopy: activeFlowPromptForCopy,
                            });
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (dragOverSlot !== slotNum) setDragOverSlot(slotNum);
                          }}
                          onDragLeave={() => {
                            setDragOverSlot((cur) => (cur === slotNum ? null : cur));
                          }}
                          onDrop={(e) => handleSlotDrop(e, slotNum)}
                          className={`flex items-start justify-between gap-2.5 p-2 rounded-[3px] border transition-colors cursor-grab active:cursor-grabbing ${
                            isDraggingOver
                              ? 'border-[#2d81ff] bg-[#171a1f]'
                              : 'border-white/10 bg-[#14161b] hover:border-white/20'
                          }`}
                        >
                          {/* 64 × 36 (16:9, contain) Thumbnail */}
                          <div className="w-16 aspect-video rounded-[2px] bg-[#FAF5E8] shrink-0 overflow-hidden flex items-center justify-center border border-black/15">
                            {thumbUrl ? (
                              <img
                                src={thumbUrl}
                                alt={slot.humanDisplayBadge}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div className="grid grid-cols-3 grid-rows-2 gap-[1px] w-full h-full p-[2px]">
                                <span className="bg-stone-400/50 rounded-[0.5px]" />
                                <span className="bg-stone-400/50 rounded-[0.5px]" />
                                <span className="bg-stone-400/50 rounded-[0.5px]" />
                                <span className="bg-stone-400/50 rounded-[0.5px]" />
                                <span className="bg-stone-400/50 rounded-[0.5px]" />
                                <span className="bg-stone-400/50 rounded-[0.5px]" />
                              </div>
                            )}
                          </div>

                          {/* Slot Role Badge (Geist Mono) & 100% full untruncated filename */}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[9.5px] uppercase font-semibold px-1.5 py-0.5 rounded-[2px] bg-[#0b0c0e] border border-white/15 text-slate-300">
                                SLOT {slotNum} · {slot.roleLabel.toUpperCase()}
                              </span>
                              <span className="text-xs font-medium text-slate-100">
                                {slot.humanDisplayBadge}
                              </span>
                            </div>

                            {/* 100% full untruncated filename (break-all whitespace-normal, zero truncate class!) */}
                            <div className="font-mono text-[11px] text-slate-300 break-all whitespace-normal select-all">
                              {slot.isLinkedFile ? (
                                fullFilename
                              ) : (
                                <span className="text-amber-200/90">
                                  Unlinked / Needed: {slot.handle} ({fullFilename})
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Actions: [Copy PNG], [Copy Filename] and [Link / Swap] */}
                          <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                            {onCopyPlatePng && (
                              <button
                                type="button"
                                data-testid={`shot-slot-copy-png-${shot.shotId}-${slotNum}`}
                                title={`Copy binary PNG to clipboard (${fullFilename})`}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  await onCopyPlatePng(fullFilename);
                                  setCopiedPngSlot(slotNum);
                                  window.setTimeout(() => {
                                    setCopiedPngSlot((cur) => (cur === slotNum ? null : cur));
                                  }, 1500);
                                }}
                                className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                              >
                                {copiedPngSlot === slotNum ? (
                                  <>
                                    <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                                    <span>PNG Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Clipboard className="h-3 w-3 text-slate-400" aria-hidden="true" />
                                    <span>Copy PNG</span>
                                  </>
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              data-testid={`shot-slot-copy-${shot.shotId}-${slotNum}`}
                              title={`Copy full filename (${fullFilename})`}
                              onClick={() =>
                                void triggerCopy(
                                  `code_${slotNum}` as 'code_1' | 'code_2' | 'code_3',
                                  fullFilename,
                                )
                              }
                              className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                            >
                              {isSlotCopied ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3 text-slate-400" aria-hidden="true" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              data-testid={`shot-slot-control-${shot.shotId}-${slotNum}`}
                              title="Swap or link a different plate to this slot"
                              onClick={(e) => {
                                onSelectShot(shot.shotId);
                                setActivePopoverSlot({
                                  slotNumber: slotNum,
                                  rect: e.currentTarget.getBoundingClientRect(),
                                });
                              }}
                              className="inline-flex h-6 items-center rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white transition-colors"
                            >
                              Swap
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* 4-Bucket Overflow Banner + 1-Click 4s Close-Up Prop Cutaway */}
                  {deferredProp && (
                    <div
                      data-testid={`shot-prop-overflow-${shot.shotId}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="text-amber-200">
                        <strong className="font-medium">3-Slot Limit: Prop Overflow</strong>
                        <span className="text-amber-100/80"> · {deferredProp.label}</span>
                      </span>
                      {onInsert4sPropCutaway && (
                        <button
                          type="button"
                          data-testid={`insert-prop-cutaway-btn-${shot.shotId}`}
                          onClick={() => onInsert4sPropCutaway(shotIndex, deferredProp)}
                          className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-amber-300/45 bg-[#171a1f] px-2 text-[11px] font-medium text-amber-100 hover:border-amber-200 hover:text-white transition-colors whitespace-nowrap"
                        >
                          <span>+ Insert 4s Close-Up Prop Cutaway</span>
                        </button>
                      )}
                    </div>
                  )}

                  {hasManualShotLinks && onResetShotLinks && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        data-testid={`reset-shot-links-btn-${shot.shotId}`}
                        onClick={() => onResetShotLinks(shot.shotId)}
                        title="Clear manual plate overrides on this shot and restore automatic matching"
                        className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-white/15 bg-[#171a1f] px-2 text-[11px] font-medium text-slate-300 hover:border-white/30 hover:text-white transition-colors whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Reset Shot Links</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section 3: Clean Visual Action + Verbatim Courier Prime Dialogue or Silent / Action Beat */}
          <div className="mt-2.5 pt-2.5 border-t border-white/[0.08] space-y-2">
            <p className="text-[13.5px] leading-relaxed text-slate-200 line-clamp-3 break-words">
              {rawCut.coreActionBeat2to13s}
            </p>
          </div>
        </>
      )}

      {/* Dialogue / Silent Beat (always visible in both 2D and 3D modes) */}
      <div className="mt-2.5 space-y-2">

        {shot.dialogueLines.length > 0 ? (
          <div
            data-testid={`shot-dialogue-strip-${shot.shotId}`}
            className="pt-2 border-t border-white/[0.06] space-y-1.5 rounded-[3px] bg-[#0b0c0e]/60 px-3 py-2 border border-white/[0.08]"
            style={{ fontFamily: 'var(--font-screenplay)' }}
          >
            {shot.dialogueLines.map((line) => {
              const suffix =
                line.deliveryType === 'voiceover_vo'
                  ? ' (V.O.)'
                  : line.deliveryType === 'offscreen_os'
                    ? ' (O.S.)'
                    : line.parenthetical
                      ? ` (${line.parenthetical})`
                      : '';
              return (
                <p
                  key={line.id}
                  className="text-[13.5px] leading-[1.4] text-slate-50 break-words"
                >
                  <span className="font-bold text-amber-100">
                    {line.speaker.toUpperCase()}
                    {suffix}:
                  </span>{' '}
                  <span>{line.text}</span>
                </p>
              );
            })}
          </div>
        ) : (
          <div
            data-testid={`shot-silent-beat-${shot.shotId}`}
            className="pt-1.5 border-t border-white/[0.06] font-mono text-[11px] text-slate-400"
          >
            Silent / Action Beat
          </div>
        )}
      </div>

      <SlotPlateLinkPopover
        isOpen={Boolean(activePopoverSlot)}
        anchorRect={activePopoverSlot?.rect ?? null}
        slotNumber={activePopoverSlot?.slotNumber ?? 1}
        sceneNumber={sceneNumber}
        project={project}
        hasManualLink={Boolean(
          activePopoverSlot &&
            (project.shotManualSlotLinksByShotId?.[shot.shotId]?.[
              activePopoverSlot.slotNumber
            ] ||
              project.sceneManualSlotLinksByScene?.[sceneNumber]?.[
                activePopoverSlot.slotNumber
              ]),
        )}
        onClose={() => setActivePopoverSlot(null)}
        onLinkOption={(link, scope) => {
          if (activePopoverSlot) {
            onLinkSlotPlate(shot.shotId, activePopoverSlot.slotNumber, link, scope);
          }
        }}
        onPickDesktopFile={(file, scope) => {
          if (activePopoverSlot) {
            onDropFilesOnSlot(shot.shotId, activePopoverSlot.slotNumber, [file], scope);
          }
        }}
        onClearManualLink={(scope) => {
          if (activePopoverSlot) {
            onClearManualSlotLink(shot.shotId, activePopoverSlot.slotNumber, scope);
          }
        }}
      />
    </article>
  );
};

export const FlowShotCard = React.memo(FlowShotCardInner);
FlowShotCard.displayName = 'FlowShotCard';
