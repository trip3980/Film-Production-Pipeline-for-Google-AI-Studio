// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Plus, RotateCcw } from 'lucide-react';
import {
  type CompiledFlowShot,
  formatShotPromptForCopy,
} from '../lib/googleFlowCompiler';
import type { TheatricalCutDescriptor } from '../lib/shotDecisionEngine';
import { buildFlowMasterId } from '../services/flowMasterSheetEngine';
import { linkedPlateToManualSlotLink } from '../services/plateAutoMatcher';
import type { ManualSlotPlateLink, ProjectPack } from '../types/projectPack';
import type { StudioPromptMode } from '../types/promptBubbles';
import { copyTextSafe, parseJsonSafe } from '../utils/exportSafe';
import { SlotPlateLinkPopover } from './SlotPlateLinkPopover';

export interface FlowShotCardProps {
  shot: CompiledFlowShot;
  rawCut: TheatricalCutDescriptor;
  sceneNumber: number;
  project: ProjectPack;
  promptMode: StudioPromptMode;
  includePlateHandlesOnCopy: boolean;
  isSelected: boolean;
  isCompleted: boolean;
  masterThumbUrlsByKey?: ReadonlyMap<string, string>;
  onSelectShot: (shotId: string) => void;
  onToggleComplete: (shotId: string) => void;
  onResetAllShotEdits?: (shotId: string) => void;
  onLinkSlotPlate: (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    link: ManualSlotPlateLink,
    scope: 'shot' | 'scene',
  ) => void;
  onDropFilesOnSlot: (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    files: FileList | readonly File[],
    scope?: 'shot' | 'scene',
  ) => void;
  onClearManualSlotLink: (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    scope: 'shot' | 'scene',
  ) => void;
}

function formatPlainAudioLabel(shot: CompiledFlowShot): string {
  switch (shot.deliveryType) {
    case 'onscreen':
      return 'Spoken Dialogue';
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
  sceneNumber,
  project,
  promptMode,
  includePlateHandlesOnCopy,
  isSelected,
  isCompleted,
  masterThumbUrlsByKey,
  onSelectShot,
  onToggleComplete,
  onResetAllShotEdits,
  onLinkSlotPlate,
  onDropFilesOnSlot,
  onClearManualSlotLink,
}) => {
  const [copiedState, setCopiedState] = useState<'primary' | 'alt' | 'both' | 'filename' | null>(
    null,
  );
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [dragOverSlot, setDragOverSlot] = useState<1 | 2 | 3 | null>(null);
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

  const triggerCopy = async (
    kind: 'primary' | 'alt' | 'both' | 'filename',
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
    e: React.DragEvent<HTMLButtonElement>,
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

  const roundedSec = Math.max(1, Math.round(shot.editorialDurationSec));
  const framingLabel = formatHumanFramingLabel(shot.shotScaleLabel);
  const audioLabel = formatPlainAudioLabel(shot);
  const slots = shot.flowReferenceSlots.slice(0, 3);
  const openSlotNumber = slots.length < 3 ? ((slots.length + 1) as 1 | 2 | 3) : null;

  return (
    <article
      data-testid={`shot-card-${shot.shotId}`}
      aria-label={`${shot.shotId} — ${framingLabel}`}
      onClick={() => onSelectShot(shot.shotId)}
      className={`rounded-[4px] border p-4 transition-colors cursor-pointer ${
        isSelected
          ? 'border-[#2d81ff]/70 bg-[#171a22]'
          : isCompleted
            ? 'border-emerald-500/30 bg-[#14161b]/90 hover:border-white/25'
            : 'border-[var(--st-border)] bg-[#14161b] hover:border-white/25'
      }`}
    >
      {/* Section 1: Header Row + Single Primary [Copy Shot ▾] Split Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 tabular-nums">
          <span
            className={`font-mono font-semibold ${
              isSelected ? 'text-[#60a5fa]' : 'text-slate-100'
            }`}
          >
            {shot.shotId}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-slate-200 font-medium">
            {framingLabel} · {roundedSec}s
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span
            className={
              shot.deliveryType === 'onscreen' || shot.deliveryType === 'offscreen_os'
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
            {copiedState ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-200" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy Shot</span>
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
                <span>Copy Editorial Clip ID</span>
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

      {/* Section 2: Plain-English Staging & Plate Checklist Strip (ZERO folder paths, ZERO .png filenames) */}
      <div
        data-testid={`shot-staging-strip-${shot.shotId}`}
        className="mt-2.5 pt-2.5 border-t border-white/[0.08] space-y-2"
      >
        <div className="space-y-0.5 text-xs leading-snug">
          <div className="text-slate-300 break-words">
            <span className="text-slate-400">Location / Cabin:</span>{' '}
            <span className="text-slate-100">{shot.stagingGuide.locationOrCabinLine}</span>
          </div>
          <div className="text-slate-300 break-words">
            <span className="text-slate-400">Characters &amp; Props:</span>{' '}
            <span className="text-slate-100">{shot.stagingGuide.charactersAndPropsLine}</span>
          </div>
        </div>

        {/* Interactive Linked Plate Slots (Max 3) */}
        <div
          className="flex flex-wrap items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          {slots.map((slot) => {
            const masterId = buildFlowMasterId(slot.handle, slot.lightingClock);
            const masterKey = `${project.projectId}::MASTER::${masterId}`;
            const thumbUrl =
              (slot.linkedAssetId ? masterThumbUrlsByKey?.get(slot.linkedAssetId) : null) ??
              masterThumbUrlsByKey?.get(masterKey) ??
              masterThumbUrlsByKey?.get(slot.handle) ??
              null;
            const isDraggingOver = dragOverSlot === slot.slotNumber;

            return (
              <button
                key={`${shot.shotId}-slot-${slot.slotNumber}`}
                type="button"
                data-testid={`shot-slot-control-${shot.shotId}-${slot.slotNumber}`}
                title={`${slot.humanDisplayBadge} — ${slot.resolvedAngleCue} (Click to swap or drop an image plate)`}
                onClick={(e) => {
                  onSelectShot(shot.shotId);
                  setActivePopoverSlot({
                    slotNumber: slot.slotNumber,
                    rect: e.currentTarget.getBoundingClientRect(),
                  });
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragOverSlot !== slot.slotNumber) setDragOverSlot(slot.slotNumber);
                }}
                onDragLeave={() => {
                  setDragOverSlot((cur) => (cur === slot.slotNumber ? null : cur));
                }}
                onDrop={(e) => handleSlotDrop(e, slot.slotNumber)}
                className={`inline-flex items-center gap-2 min-w-0 max-w-[260px] rounded-[3px] border px-2 py-1 text-left transition-colors ${
                  isDraggingOver
                    ? 'border-[#2d81ff] bg-[#1e2638]'
                    : 'border-white/10 bg-[#0d0e11]/70 hover:border-white/25 hover:bg-[#1a1d24]'
                }`}
              >
                <div className="w-10 aspect-video rounded-[2px] bg-[#FAF5E8] shrink-0 overflow-hidden flex items-center justify-center border border-black/15">
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={slot.humanDisplayBadge}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="grid grid-cols-3 grid-rows-2 gap-[1.5px] w-full h-full p-[2px]">
                      <span className="bg-stone-400/50 rounded-[0.5px]" />
                      <span className="bg-stone-400/50 rounded-[0.5px]" />
                      <span className="bg-stone-400/50 rounded-[0.5px]" />
                      <span className="bg-stone-400/50 rounded-[0.5px]" />
                      <span className="bg-stone-400/50 rounded-[0.5px]" />
                      <span className="bg-stone-400/50 rounded-[0.5px]" />
                    </div>
                  )}
                </div>
                <span className="truncate text-[11.5px] font-medium text-slate-200">
                  {slot.humanDisplayBadge}
                </span>
              </button>
            );
          })}

          {openSlotNumber && (
            <button
              type="button"
              data-testid={`shot-open-slot-${shot.shotId}-${openSlotNumber}`}
              onClick={(e) => {
                onSelectShot(shot.shotId);
                setActivePopoverSlot({
                  slotNumber: openSlotNumber,
                  rect: e.currentTarget.getBoundingClientRect(),
                });
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (dragOverSlot !== openSlotNumber) setDragOverSlot(openSlotNumber);
              }}
              onDragLeave={() => {
                setDragOverSlot((cur) => (cur === openSlotNumber ? null : cur));
              }}
              onDrop={(e) => handleSlotDrop(e, openSlotNumber)}
              className={`inline-flex h-[34px] items-center gap-1.5 rounded-[3px] border border-dashed px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                dragOverSlot === openSlotNumber
                  ? 'border-[#2d81ff] bg-[#1e2638] text-white'
                  : 'border-white/15 bg-transparent text-slate-400 hover:border-white/30 hover:text-slate-200'
              }`}
            >
              <Plus className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Drop or Link Plate</span>
            </button>
          )}
        </div>
      </div>

      {/* Section 3: Clean Visual Action + 100% Verbatim Formatted Dialogue */}
      <div className="mt-2.5 pt-2.5 border-t border-white/[0.08] space-y-2">
        <p className="text-[13.5px] leading-relaxed text-slate-200 line-clamp-3 break-words">
          {rawCut.coreActionBeat2to13s}
        </p>

        {shot.dialogueLines.length > 0 && (
          <div
            data-testid={`shot-dialogue-strip-${shot.shotId}`}
            className="pt-2 border-t border-white/[0.06] space-y-1"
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
                  className="text-[13px] leading-relaxed text-slate-50 break-words"
                >
                  <span className="font-semibold text-amber-200">
                    {line.speaker.toUpperCase()}
                    {suffix}:
                  </span>{' '}
                  <span>{line.text}</span>
                </p>
              );
            })}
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
