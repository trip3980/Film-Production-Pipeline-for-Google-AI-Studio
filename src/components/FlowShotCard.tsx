// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, RotateCcw } from 'lucide-react';
import type { CompiledFlowShot } from '../lib/googleFlowCompiler';
import type { TheatricalCutDescriptor } from '../lib/shotDecisionEngine';
import { buildFlowMasterId } from '../services/flowMasterSheetEngine';
import type { StudioPromptMode } from '../types/promptBubbles';
import { copyTextSafe } from '../utils/exportSafe';

export interface FlowShotCardProps {
  shot: CompiledFlowShot;
  rawCut: TheatricalCutDescriptor;
  promptMode: StudioPromptMode;
  isSelected: boolean;
  isCompleted: boolean;
  masterThumbUrlsByKey?: ReadonlyMap<string, string>;
  projectId: string;
  onSelectShot: (shotId: string) => void;
  onToggleComplete: (shotId: string) => void;
  onResetAllShotEdits?: (shotId: string) => void;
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
  promptMode,
  isSelected,
  isCompleted,
  masterThumbUrlsByKey,
  projectId,
  onSelectShot,
  onToggleComplete,
  onResetAllShotEdits,
}) => {
  const [copiedState, setCopiedState] = useState<'primary' | 'alt' | 'both' | 'filename' | null>(
    null,
  );
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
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

  const activeFlowPrompt = shot.customFlowPromptText ? shot.flowPrompt : shot.compiledFlowPrompt;
  const activeBlenderPrompt = shot.customBlenderPromptText ?? shot.compiledBlenderPrompt;
  const primaryPromptText = promptMode === 'blender_3d' ? activeBlenderPrompt : activeFlowPrompt;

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

  const roundedSec = Math.max(1, Math.round(shot.editorialDurationSec));
  const framingLabel = formatHumanFramingLabel(shot.shotScaleLabel);
  const audioLabel = formatPlainAudioLabel(shot);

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
      {/* Visual Group 1: Header Row + Single Primary [Copy Shot] Action */}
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

        {/* Single Primary #2d81ff [Copy Shot] Split Control */}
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
                    promptMode === 'blender_3d' ? activeFlowPrompt : activeBlenderPrompt,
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
                    `[2D GOOGLE FLOW — ${shot.shotId}]\n${activeFlowPrompt}\n\n[3D BLENDER PREVIZ — ${shot.shotId}]\n${activeBlenderPrompt}`,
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
                className="flex w-full items-center justify-between rounded-[3px] px-2.5 py-1.5 text-left text-slate-200 hover:bg-white/10 hover:text-white"
              >
                <span className="truncate font-mono">{shot.dailyFilename}</span>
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

      {/* Visual Group 2: Clear 2-3 Line Physical Action Summary + Verbatim Formatted Dialogue */}
      <div className="mt-2.5 space-y-2">
        <p className="text-[13.5px] leading-relaxed text-slate-200 line-clamp-3 break-words">
          {rawCut.coreActionBeat2to13s}
        </p>

        {shot.dialogueLines.length > 0 && (
          <div
            data-testid={`shot-dialogue-strip-${shot.shotId}`}
            className="pt-2 border-t border-white/[0.08] space-y-1"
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

      {/* Visual Group 3: Up to 3 Tiny 16:9 Pure-Artwork Master Plate Thumbnails */}
      {shot.flowReferenceSlots.length > 0 && (
        <div className="mt-3 pt-2.5 border-t border-white/[0.07] flex flex-wrap items-center gap-3">
          {shot.flowReferenceSlots.slice(0, 3).map((slot) => {
            const masterId = buildFlowMasterId(slot.handle, slot.lightingClock);
            const masterKey = `${projectId}::MASTER::${masterId}`;
            const thumbUrl =
              masterThumbUrlsByKey?.get(masterKey) ??
              masterThumbUrlsByKey?.get(slot.handle) ??
              null;

            return (
              <div
                key={`${shot.shotId}-slot-${slot.slotNumber}`}
                title={`Slot ${slot.slotNumber} (${slot.roleLabel}): ${slot.masterFilename} — ${slot.resolvedAngleCue}`}
                className="inline-flex items-center gap-2 min-w-0 max-w-[230px]"
              >
                <div className="w-11 aspect-video rounded-[2px] bg-[#FAF5E8] shrink-0 overflow-hidden flex items-center justify-center border border-black/15">
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={slot.masterFilename}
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
                <span className="truncate font-mono text-[11px] text-slate-400">
                  {slot.masterFilename}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
};

export const FlowShotCard = React.memo(FlowShotCardInner);
FlowShotCard.displayName = 'FlowShotCard';
