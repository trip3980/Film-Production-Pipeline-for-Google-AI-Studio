// SPDX-License-Identifier: Apache-2.0
import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  ALL_12_FILM_LANGUAGE_TRIGGER_IDS,
  FILM_LANGUAGE_TRIGGER_LABELS,
  type FilmLanguageTriggerId,
} from '../lib/filmLanguageTriggers';
import {
  DIRECTOR_FRAMING_PRESETS,
  type DirectorFramingPresetId,
  type EditDirectorShotPatch,
  type InsertDirectorShotParams,
  inferFramingPresetFromCut,
} from '../lib/directorOverrides';
import type { CompiledFlowShot } from '../lib/googleFlowCompiler';
import { SpeechMode } from '../lib/pipelineRules';
import type { ChronologicalSceneRoadmap } from '../lib/sceneAutoResolver';
import type { TheatricalCutDescriptor } from '../lib/shotDecisionEngine';

interface FlowShotCardProps {
  shot: CompiledFlowShot;
  rawCut: TheatricalCutDescriptor;
  shotIndex: number;
  totalSceneShots: number;
  roadmap: ChronologicalSceneRoadmap;
  isCompleted: boolean;
  compactWhenCompleted?: boolean;
  onToggleComplete: (shotId: string) => void;
  onChangeFraming: (shotIndex: number, presetId: DirectorFramingPresetId) => void;
  onSplitBeat: (shotIndex: number) => void;
  onEditShot: (shotIndex: number, patch: EditDirectorShotPatch) => void;
  onInsertShotBelow: (afterShotIndex: number, params: InsertDirectorShotParams) => void;
  onMoveShot: (shotIndex: number, direction: 'UP' | 'DOWN') => void;
  onDeleteShot: (shotIndex: number) => void;
}

interface ParsedPromptSlot {
  slotLabel: string;
  slotBody: string;
}

function parseFiveSlotPromptLines(promptText: string): ParsedPromptSlot[] {
  return promptText
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line, index) => {
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0 && colonIdx < 48) {
        return {
          slotLabel: line.slice(0, colonIdx).trim(),
          slotBody: line.slice(colonIdx + 1).trim(),
        };
      }
      return {
        slotLabel: `SLOT ${index + 1}`,
        slotBody: line.trim(),
      };
    });
}

function renderSlotTextWithHighlightedHandles(text: string): React.ReactNode {
  const parts = text.split(/(@[A-Za-z0-9_]+)/g);
  return parts.map((part, idx) =>
    part.startsWith('@') && part.length > 1 ? (
      <span key={`${part}-${idx}`} className="font-mono font-semibold text-indigo-300">
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

export const FlowShotCard: React.FC<FlowShotCardProps> = ({
  shot,
  rawCut,
  shotIndex,
  totalSceneShots,
  roadmap,
  isCompleted,
  compactWhenCompleted = false,
  onToggleComplete,
  onChangeFraming,
  onSplitBeat,
  onEditShot,
  onInsertShotBelow,
  onMoveShot,
  onDeleteShot,
}) => {
  const [copiedKey, setCopiedKey] = useState<'prompt' | 'filename' | 'extend' | string | null>(
    null,
  );
  const [activeDrawer, setActiveDrawer] = useState<'EDIT' | 'INSERT' | null>(null);
  const [showRawPrompt, setShowRawPrompt] = useState<boolean>(false);
  const [expandedWhenCompact, setExpandedWhenCompact] = useState<boolean>(false);

  // Edit form state
  const [editTitle, setEditTitle] = useState(rawCut.title);
  const [editPurpose, setEditPurpose] = useState(rawCut.shotPurpose ?? '');
  const [editTriggerId, setEditTriggerId] = useState<FilmLanguageTriggerId>(
    rawCut.triggerId ?? 'STD_1_VO_ACTION_EXPANSION',
  );
  const [editCharacterHandle, setEditCharacterHandle] = useState<string>(
    shot.characterIngredient?.handle ?? 'NONE',
  );
  const [editRoomRef, setEditRoomRef] = useState<string>(
    rawCut.roomRefOverride ?? roadmap.primarySceneIngredient.refId,
  );
  const [editPropRef, setEditPropRef] = useState<string>(rawCut.propRefHint ?? 'NONE');
  const [editActionText, setEditActionText] = useState(rawCut.coreActionBeat2to13s);
  const [editSpeechMode, setEditSpeechMode] = useState<SpeechMode>(rawCut.speechMode);
  const [editDialogueLine, setEditDialogueLine] = useState(
    rawCut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER
      ? (rawCut.voiceoverEditorialLine ?? '')
      : (rawCut.spokenLine ?? ''),
  );
  const [editDurationSec, setEditDurationSec] = useState<string>(
    String(rawCut.editorialDurationSec),
  );
  const [editTrackRole, setEditTrackRole] = useState<'V1_PRIMARY' | 'V2_CUTAWAY'>(
    rawCut.trackRole,
  );

  // Insert form state
  const [insertFraming, setInsertFraming] = useState<DirectorFramingPresetId>('MCU_50MM');
  const [insertCharacterHandle, setInsertCharacterHandle] = useState<string>(
    shot.characterIngredient?.handle ?? roadmap.characterIngredients[0]?.handle ?? 'NONE',
  );
  const [insertRoomRef, setInsertRoomRef] = useState<string>(
    rawCut.roomRefOverride ?? roadmap.primarySceneIngredient.refId,
  );
  const [insertPropRef, setInsertPropRef] = useState<string>(
    roadmap.propIngredients[0]?.refId ?? 'NONE',
  );
  const [insertTriggerId, setInsertTriggerId] = useState<FilmLanguageTriggerId>(
    'STD_1_VO_ACTION_EXPANSION',
  );
  const [insertPurpose, setInsertPurpose] = useState('DIRECTOR_MARKUP_CUSTOM_BEAT');
  const [insertTitle, setInsertTitle] = useState('');
  const [insertActionText, setInsertActionText] = useState(
    'Turns smoothly in real-time 1.0x motion toward the window light, settling into thoughtful stillness.',
  );
  const [insertSpeechMode, setInsertSpeechMode] = useState<SpeechMode>(SpeechMode.NONE);
  const [insertDialogueLine, setInsertDialogueLine] = useState('');
  const [insertDurationSec, setInsertDurationSec] = useState<string>('4.5');

  const copyToClipboard = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 1500);
    } catch {
      setCopiedKey(null);
    }
  };

  const openEditDrawer = () => {
    setEditTitle(rawCut.title);
    setEditPurpose(rawCut.shotPurpose ?? '');
    setEditTriggerId(rawCut.triggerId ?? 'STD_1_VO_ACTION_EXPANSION');
    setEditCharacterHandle(shot.characterIngredient?.handle ?? 'NONE');
    setEditRoomRef(rawCut.roomRefOverride ?? roadmap.primarySceneIngredient.refId);
    setEditPropRef(rawCut.propRefHint ?? 'NONE');
    setEditActionText(rawCut.coreActionBeat2to13s);
    setEditSpeechMode(rawCut.speechMode);
    setEditDialogueLine(
      rawCut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER
        ? (rawCut.voiceoverEditorialLine ?? '')
        : (rawCut.spokenLine ?? ''),
    );
    setEditDurationSec(String(rawCut.editorialDurationSec));
    setEditTrackRole(rawCut.trackRole);
    setActiveDrawer((cur) => (cur === 'EDIT' ? null : 'EDIT'));
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    onEditShot(shotIndex, {
      title: editTitle,
      shotPurpose: editPurpose,
      triggerId: editTriggerId,
      characterHandle:
        editCharacterHandle === 'NONE' ? null : (editCharacterHandle as `@${string}`),
      roomRefOverride: editRoomRef || null,
      propRefHint: editPropRef === 'NONE' ? null : editPropRef,
      actionText: editActionText,
      speechMode: editSpeechMode,
      dialogueOrVoLine: editDialogueLine,
      editorialDurationSec: Number(editDurationSec) || 4.5,
      trackRole: editTrackRole,
      roadmap,
    });
    setActiveDrawer(null);
  };

  const handleSubmitInsert = (e: React.FormEvent) => {
    e.preventDefault();
    onInsertShotBelow(shotIndex, {
      framingPreset: insertFraming,
      characterHandle:
        insertCharacterHandle === 'NONE' ? null : (insertCharacterHandle as `@${string}`),
      roomRefOverride: insertRoomRef || null,
      propRefHint: insertPropRef === 'NONE' ? null : insertPropRef,
      triggerId: insertTriggerId,
      shotPurpose: insertPurpose,
      title: insertTitle,
      actionText: insertActionText,
      speechMode: insertSpeechMode,
      dialogueOrVoLine: insertDialogueLine,
      editorialDurationSec: Number(insertDurationSec) || 4.5,
      roadmap,
    });
    setActiveDrawer(null);
  };

  const padShot = String(shot.shotNumber).padStart(2, '0');
  const checkboxId = `done-check-${shot.shotId}`;
  const currentFramingPreset = inferFramingPresetFromCut(rawCut);
  const allRoomSheets = [roadmap.primarySceneIngredient, ...roadmap.subRoomSceneIngredients];
  const activePrimaryPrompt = shot.veoBase8sPrompt ?? shot.flowPrompt;

  const parsedSlots = useMemo(
    () => parseFiveSlotPromptLines(activePrimaryPrompt),
    [activePrimaryPrompt],
  );

  // 12 discrete 30-frame (1.25s) segments across the 360-frame (15.0s) Flow daily MP4 (zero inline styles)
  const timelineSegments = useMemo(() => {
    const items: Array<{ index: number; isSelected: boolean }> = [];
    for (let i = 0; i < 12; i += 1) {
      const segStart = i * 30;
      const segEnd = (i + 1) * 30;
      const overlap = Math.min(segEnd, shot.outFrame24) - Math.max(segStart, shot.inFrame24);
      items.push({ index: i, isSelected: overlap >= 10 });
    }
    return items;
  }, [shot.inFrame24, shot.outFrame24]);

  const isCollapsedCompleted = isCompleted && compactWhenCompleted && !expandedWhenCompact;

  const audioRoutingSummary =
    shot.speechMode === SpeechMode.ONSCREEN_LIP_SYNC && shot.sanitizedSpokenDialogue
      ? `Premiere A1 Lip-Sync (${shot.speakerDisplayName ?? 'Speaker'})`
      : shot.closedMouthOnVoiceover && shot.voiceoverEditorialLine
        ? 'Premiere A2 Voiceover (Mouth Closed)'
        : 'Premiere A3 Diegetic Room Tone Only';

  if (isCollapsedCompleted) {
    return (
      <article
        aria-label={`Shot ${padShot}: ${shot.title}`}
        className="bg-emerald-950/25 border border-emerald-500/40 rounded-xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="min-w-0 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono font-semibold text-emerald-300">Shot {padShot}</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="font-mono text-slate-300">{shot.dailyFilename}</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="font-medium text-slate-100 truncate max-w-md">{shot.title}</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="font-mono text-indigo-300">{shot.allHandles.join(' ')}</span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void copyToClipboard('prompt', activePrimaryPrompt)}
            aria-label={`Copy Flow Prompt for ${shot.shotId}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900/90 border border-slate-700/80 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Copy aria-hidden="true" className="w-3.5 h-3.5 text-indigo-300" />
            <span>{copiedKey === 'prompt' ? 'Copied' : 'Copy Prompt'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExpandedWhenCompact(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <span>Expand</span>
            <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
          </button>

          <label
            htmlFor={checkboxId}
            className="inline-flex items-center gap-2 pl-1 text-xs font-medium text-emerald-300 cursor-pointer select-none whitespace-nowrap shrink-0"
          >
            <input
              id={checkboxId}
              type="checkbox"
              checked={isCompleted}
              onChange={() => onToggleComplete(shot.shotId)}
              className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-indigo-500 focus:ring-indigo-500"
            />
            <span>Rendered</span>
          </label>
        </div>
      </article>
    );
  }

  return (
    <article
      aria-label={`Shot ${padShot}: ${shot.title}`}
      className={`border rounded-xl transition-colors overflow-hidden ${
        isCompleted
          ? 'border-emerald-500/45 bg-emerald-950/15'
          : 'border-slate-800/90 bg-[#0f1624]'
      }`}
    >
      {/* Shot Header Bar */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-800/90 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
            <span className="font-mono font-semibold text-amber-300 text-sm">
              Shot {padShot}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="font-mono font-medium text-slate-200">{shot.dailyFilename}</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>
              {shot.lensMm} · {shot.compositionLabel}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className={shot.trackRole === 'V2_CUTAWAY' ? 'text-amber-300/90' : ''}>
              {shot.trackRole === 'V2_CUTAWAY' ? 'Premiere V2 Cutaway' : 'Premiere V1 Primary'}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>{audioRoutingSummary}</span>
            {shot.isDirectorOverride && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="font-semibold text-indigo-300">Director Markup</span>
              </>
            )}
          </div>

          <h3 className="text-sm sm:text-[15px] font-semibold text-slate-50 break-words">
            {shot.title}
          </h3>

          {/* 12-Trigger Film-Language Purpose Metadata (Zero-Pill Unboxed Text) */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-mono font-medium text-indigo-300 break-all sm:break-normal">
              {shot.shotPurpose}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span>{shot.triggerLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 max-w-full">
          <button
            type="button"
            onClick={() => void copyToClipboard('filename', shot.dailyFilename)}
            aria-label={`Copy Daily Filename ${shot.dailyFilename}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/80 rounded-lg transition-colors max-w-full min-w-0 font-mono"
          >
            {copiedKey === 'filename' ? (
              <>
                <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate">Copied Filename</span>
              </>
            ) : (
              <>
                <Copy aria-hidden="true" className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">Copy {shot.dailyFilename}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void copyToClipboard('prompt', activePrimaryPrompt)}
            aria-label={`Copy Flow Prompt for ${shot.shotId}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            {copiedKey === 'prompt' ? (
              <>
                <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-300" />
                <span>Copied Flow Prompt</span>
              </>
            ) : (
              <>
                <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Copy Flow Prompt</span>
              </>
            )}
          </button>

          {isCompleted && compactWhenCompleted && expandedWhenCompact && (
            <button
              type="button"
              onClick={() => setExpandedWhenCompact(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span>Collapse</span>
              <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          )}

          <label
            htmlFor={checkboxId}
            className={`inline-flex items-center gap-2 pl-1.5 text-xs font-medium cursor-pointer select-none whitespace-nowrap shrink-0 ${
              isCompleted ? 'text-emerald-300' : 'text-slate-300'
            }`}
          >
            <input
              id={checkboxId}
              type="checkbox"
              checked={isCompleted}
              onChange={() => onToggleComplete(shot.shotId)}
              className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-indigo-500 focus:ring-indigo-500"
            />
            <span>Rendered</span>
          </label>
        </div>
      </div>

      {/* Premiere A2 Voiceover Closed-Mouth Editorial Strip (only when (V.O.) is active) */}
      {shot.closedMouthOnVoiceover && shot.voiceoverEditorialLine && (
        <div className="px-4 sm:px-6 py-2.5 bg-amber-950/35 border-b border-slate-800/90 text-xs text-amber-100/95 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 break-words">
            <span className="font-semibold text-amber-300">
              Premiere A2 Voiceover (Mouth Closed in Flow):
            </span>{' '}
            <span className="font-medium text-slate-100">
              {shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.)
            </span>{' '}
            — {shot.voiceoverEditorialLine}
          </div>
          <span className="font-mono text-[11px] text-amber-300/90 break-words">
            AUDIO slot locked to No spoken dialogue
          </span>
        </div>
      )}

      {/* The "3 Things" Grid: 1. Character Sheet | 2. Scene/Prop Sheet(s) | 3. 5-Slot Flow Prompt */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800/90 min-w-0">
        {/* Left Column: Thing 1 (Character Sheet), Thing 2 (Scene / Prop Sheets) & 24fps Select Trim Strip */}
        <div className="lg:col-span-4 p-4 sm:p-5 space-y-4 bg-slate-950/45 min-w-0 flex flex-col justify-between">
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-slate-200">1. Character Sheet (Max 1)</span>
                <span className="font-mono tabular-nums text-slate-400">
                  {shot.characterIngredient ? '1/1' : '0/1'}
                </span>
              </div>

              {shot.characterIngredient ? (
                <div className="mt-1.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void copyToClipboard(
                          shot.characterIngredient!.handle,
                          shot.characterIngredient!.handle,
                        )
                      }
                      className="font-mono text-xs font-semibold text-indigo-300 hover:text-indigo-200 hover:underline text-left"
                    >
                      {copiedKey === shot.characterIngredient.handle
                        ? `Copied ${shot.characterIngredient.handle}`
                        : shot.characterIngredient.handle}
                    </button>
                    <span className="text-[11px] font-mono text-amber-300/85 tabular-nums shrink-0">
                      p. {shot.characterIngredient.pdfPage}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-200">
                    {shot.characterIngredient.label}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    {shot.characterIngredient.pdfName}
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-slate-400">
                  None — Pure architectural, prop, or chair-free POV plate (zero human figures).
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-slate-800/85">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-semibold text-slate-200">2. Scene / Prop Sheet(s)</span>
                <span className="font-mono tabular-nums text-slate-400">
                  Total {shot.totalIngredientCount}/3 @Ingredients
                </span>
              </div>

              <div className="mt-1.5 space-y-2.5">
                {shot.sceneIngredients.map((sIng) => (
                  <div key={sIng.handle} className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void copyToClipboard(sIng.handle, sIng.handle)}
                        className="font-mono text-xs font-semibold text-indigo-300 hover:text-indigo-200 hover:underline text-left"
                      >
                        {copiedKey === sIng.handle ? `Copied ${sIng.handle}` : sIng.handle}
                      </button>
                      <span className="text-[11px] font-mono text-amber-300/85 tabular-nums shrink-0">
                        p. {sIng.pdfPage}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-200">{sIng.label}</p>
                    <p className="text-[11px] font-mono text-slate-500 truncate">{sIng.pdfName}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 24fps Premiere Select Window inside 15.0s (360-frame) Flow Daily Roll */}
          <div className="pt-4 border-t border-slate-800/85 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300 tabular-nums">
              <span>
                Select f{shot.inFrame24}–f{shot.outFrame24} ({shot.editorialDurationSec.toFixed(2)}
                s)
              </span>
              <span className="text-slate-500">360f / 15.0s Roll</span>
            </div>
            <div
              aria-hidden="true"
              className="grid grid-cols-12 gap-0.5 h-1.5 w-full"
            >
              {timelineSegments.map((seg) => (
                <div
                  key={seg.index}
                  className={`rounded-xs ${
                    seg.isSelected
                      ? shot.trackRole === 'V2_CUTAWAY'
                        ? 'bg-amber-400'
                        : 'bg-indigo-400'
                      : 'bg-slate-800'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 tabular-nums">
              <span>-{shot.handleHeadFrames24}f head</span>
              <span>+{shot.handleTailFrames24}f tail handle</span>
            </div>
          </div>
        </div>

        {/* Right Column: Thing 3 (Specialized 5-Slot Flow Prompt) */}
        <div className="lg:col-span-8 p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span className="font-semibold text-slate-200">
              3. Specialized 5-Slot Google Flow Prompt
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <span>
                {shot.flowMode === 'OMNI_FLASH_15S_720P'
                  ? 'Omni Flash 1.2 · 16:9 · 15s (1.0x) · 720p Daily'
                  : 'Veo 3.1 · 8s Base + 7s Extend'}
              </span>
              <button
                type="button"
                onClick={() => setShowRawPrompt((cur) => !cur)}
                className="font-medium text-indigo-300 hover:text-indigo-200 hover:underline whitespace-nowrap shrink-0"
              >
                {showRawPrompt ? 'Structured 5-Slot View' : 'Raw 5-Line Text'}
              </button>
            </div>
          </div>

          {showRawPrompt ? (
            <pre className="p-3.5 bg-[#070a11] border border-slate-800 text-slate-100 rounded-lg text-xs font-mono leading-relaxed whitespace-pre-wrap break-words overflow-x-auto max-w-full">
              {activePrimaryPrompt}
            </pre>
          ) : (
            <div className="border border-slate-800/90 rounded-lg divide-y divide-slate-800/85 overflow-hidden bg-slate-950/60">
              {parsedSlots.map((slot) => {
                const isAudioSlot = slot.slotLabel.startsWith('AUDIO');
                const hasSpokenDialogue =
                  isAudioSlot && shot.speechMode === SpeechMode.ONSCREEN_LIP_SYNC;
                return (
                  <div
                    key={slot.slotLabel}
                    className={`px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-3 text-xs leading-relaxed ${
                      hasSpokenDialogue ? 'bg-indigo-950/40' : ''
                    }`}
                  >
                    <div
                      className={`sm:col-span-3 font-mono text-[11px] font-semibold break-words ${
                        hasSpokenDialogue ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {slot.slotLabel}
                    </div>
                    <div className="sm:col-span-9 text-slate-200 break-words">
                      {renderSlotTextWithHighlightedHandles(slot.slotBody)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Hidden accessible <pre> mirror when in Structured view so clipboard/DOM readers still find exact 5-line prompt text */}
          {!showRawPrompt && <pre className="sr-only">{activePrimaryPrompt}</pre>}

          {shot.veoExtend7sPrompt && (
            <div className="pt-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">
                  Veo 3.1 Follow-Up (+7.0s Extend to 15.0s Prompt)
                </span>
                <button
                  type="button"
                  onClick={() => void copyToClipboard('extend', shot.veoExtend7sPrompt!)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800/90 border border-slate-700/80 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  {copiedKey === 'extend' ? (
                    <>
                      <Check aria-hidden="true" className="w-3 h-3 text-emerald-400" />
                      <span>Copied +7s Extend</span>
                    </>
                  ) : (
                    <>
                      <Copy aria-hidden="true" className="w-3 h-3 text-indigo-300" />
                      <span>Copy +7s Extend Prompt</span>
                    </>
                  )}
                </button>
              </div>
              <div className="p-3 bg-slate-950/75 border border-slate-800 text-slate-200 rounded-lg text-xs font-mono leading-relaxed break-words max-w-full">
                {shot.veoExtend7sPrompt}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 1-Click Director Markup & Lined-Script Override Toolbar */}
      <div className="px-4 sm:px-6 py-3 border-t border-slate-800/90 bg-slate-950/55 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <label htmlFor={`framing-select-${shot.shotId}`} className="sr-only">
            Change framing and lens for {shot.shotId}
          </label>
          <select
            id={`framing-select-${shot.shotId}`}
            aria-label={`Change framing and lens for ${shot.shotId}`}
            value={currentFramingPreset}
            onChange={(e) =>
              onChangeFraming(shotIndex, e.target.value as DirectorFramingPresetId)
            }
            className="max-w-full min-w-0 px-2.5 py-1.5 text-xs font-medium text-slate-100 bg-slate-900 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            {DIRECTOR_FRAMING_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openEditDrawer}
            aria-expanded={activeDrawer === 'EDIT'}
            aria-label={`Edit action and audio for ${shot.shotId}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700/80 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Edit3 aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
            <span>Edit Action / Audio</span>
          </button>

          <button
            type="button"
            onClick={() => onSplitBeat(shotIndex)}
            aria-label={`Split beat ${shot.shotId}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-900 border border-slate-700/80 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Scissors aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
            <span>Split Beat</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveDrawer((cur) => (cur === 'INSERT' ? null : 'INSERT'))
            }
            aria-expanded={activeDrawer === 'INSERT'}
            aria-label={`Insert shot below ${shot.shotId}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-200 bg-indigo-500/15 border border-indigo-500/35 hover:bg-indigo-500/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Insert Shot Below</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 max-w-full">
          <button
            type="button"
            disabled={shotIndex === 0}
            onClick={() => onMoveShot(shotIndex, 'UP')}
            aria-label={`Move ${shot.shotId} up`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700/80 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowUp aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Move Up</span>
          </button>

          <button
            type="button"
            disabled={shotIndex >= totalSceneShots - 1}
            onClick={() => onMoveShot(shotIndex, 'DOWN')}
            aria-label={`Move ${shot.shotId} down`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-900 border border-slate-700/80 hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowDown aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Move Down</span>
          </button>

          <button
            type="button"
            disabled={totalSceneShots <= 1}
            onClick={() => onDeleteShot(shotIndex)}
            aria-label={`Delete ${shot.shotId}`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-300 bg-slate-900 border border-slate-700/80 hover:bg-rose-950/60 hover:border-rose-500/40 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Inline Edit Action / Audio Form */}
      {activeDrawer === 'EDIT' && (
        <form
          onSubmit={handleSaveEdit}
          aria-label={`Edit shot ${shot.shotId} form`}
          className="p-4 sm:p-6 border-t border-slate-800/90 bg-[#0c121e] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-50">
              Edit {shot.shotId} — Action, @Ingredients & Audio Routing
            </h4>
            <span className="text-xs text-slate-400">
              Updates Flow prompt & Premiere 24fps XML immediately
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`edit-title-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Shot Title
              </label>
              <input
                id={`edit-title-${shot.shotId}`}
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor={`edit-purpose-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Shot Purpose Label
              </label>
              <input
                id={`edit-purpose-${shot.shotId}`}
                type="text"
                value={editPurpose}
                onChange={(e) => setEditPurpose(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor={`edit-trigger-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                12-Trigger Film-Language Rule
              </label>
              <select
                id={`edit-trigger-${shot.shotId}`}
                value={editTriggerId}
                onChange={(e) =>
                  setEditTriggerId(e.target.value as FilmLanguageTriggerId)
                }
                className="w-full px-3 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {ALL_12_FILM_LANGUAGE_TRIGGER_IDS.map((tid) => (
                  <option key={tid} value={tid}>
                    {FILM_LANGUAGE_TRIGGER_LABELS[tid]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor={`edit-char-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                1. Character Sheet (Max 1)
              </label>
              <select
                id={`edit-char-${shot.shotId}`}
                value={editCharacterHandle}
                onChange={(e) => setEditCharacterHandle(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="NONE">None (Pure Room / Prop Plate)</option>
                {roadmap.characterIngredients.map((c) => (
                  <option key={c.handle} value={c.handle}>
                    {c.handle} — {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`edit-room-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                2a. Room Architecture Sheet
              </label>
              <select
                id={`edit-room-${shot.shotId}`}
                value={editRoomRef}
                onChange={(e) => setEditRoomRef(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {allRoomSheets.map((r) => (
                  <option key={r.refId} value={r.refId}>
                    {r.handle} — {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`edit-prop-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                2b. Optional Prop Sheet (≤ 3 Total)
              </label>
              <select
                id={`edit-prop-${shot.shotId}`}
                value={editPropRef}
                onChange={(e) => setEditPropRef(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="NONE">None</option>
                {roadmap.propIngredients.map((p) => (
                  <option key={p.refId} value={p.refId}>
                    {p.handle} — {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`edit-dur-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Premiere Select Duration (s)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={`edit-dur-${shot.shotId}`}
                  type="number"
                  step="0.25"
                  min="1.5"
                  max="13.5"
                  value={editDurationSec}
                  onChange={(e) => setEditDurationSec(e.target.value)}
                  className="w-24 px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
                />
                <select
                  aria-label={`Premiere track role for ${shot.shotId}`}
                  value={editTrackRole}
                  onChange={(e) =>
                    setEditTrackRole(e.target.value as 'V1_PRIMARY' | 'V2_CUTAWAY')
                  }
                  className="flex-1 px-2.5 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="V1_PRIMARY">V1 Primary</option>
                  <option value="V2_CUTAWAY">V2 Cutaway</option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor={`edit-action-${shot.shotId}`}
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Physical Action (Real-Time 1.0x Motion inside 15s Take)
            </label>
            <textarea
              id={`edit-action-${shot.shotId}`}
              rows={2}
              value={editActionText}
              onChange={(e) => setEditActionText(e.target.value)}
              className="w-full px-3 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`edit-speech-mode-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Speech & Lip-Sync Mode
              </label>
              <select
                id={`edit-speech-mode-${shot.shotId}`}
                value={editSpeechMode}
                onChange={(e) => setEditSpeechMode(e.target.value as SpeechMode)}
                className="w-full px-3 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={SpeechMode.NONE}>Silent / Room Tone & Foley Only</option>
                <option value={SpeechMode.ONSCREEN_LIP_SYNC}>
                  Onscreen Spoken Dialogue (Lip-Sync on Premiere A1)
                </option>
                <option value={SpeechMode.OFFSCREEN_VOICEOVER}>
                  Voiceover (V.O.) — Mouth Closed in Flow, Line Reserved for Premiere A2
                </option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor={`edit-dialogue-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Dialogue or Premiere A2 Voiceover Line (Quotes stripped automatically)
              </label>
              <input
                id={`edit-dialogue-${shot.shotId}`}
                type="text"
                disabled={editSpeechMode === SpeechMode.NONE}
                value={editDialogueLine}
                onChange={(e) => setEditDialogueLine(e.target.value)}
                placeholder={
                  editSpeechMode === SpeechMode.NONE
                    ? 'Select Onscreen Dialogue or Voiceover (V.O.) to enter text...'
                    : 'Enter spoken or inner V.O. line...'
                }
                className="w-full px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 bg-slate-950 border border-slate-700/80 rounded-lg disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveDrawer(null)}
              className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Save Shot Edits
            </button>
          </div>
        </form>
      )}

      {/* Inline Insert Shot Below Form */}
      {activeDrawer === 'INSERT' && (
        <form
          onSubmit={handleSubmitInsert}
          aria-label={`Insert new shot below ${shot.shotId} form`}
          className="p-4 sm:p-6 border-t border-slate-800/90 bg-[#0c121e] space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-50">
              Insert New Shot Below {shot.shotId} (Becomes Shot{' '}
              {String(shot.shotNumber + 1).padStart(2, '0')})
            </h4>
            <span className="text-xs text-slate-400">
              Renumbers subsequent shots & updates Premiere 24fps XML
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`ins-framing-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Framing & Lens Preset
              </label>
              <select
                id={`ins-framing-${shot.shotId}`}
                value={insertFraming}
                onChange={(e) =>
                  setInsertFraming(e.target.value as DirectorFramingPresetId)
                }
                className="w-full px-3 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {DIRECTOR_FRAMING_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`ins-purpose-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Shot Purpose Label
              </label>
              <input
                id={`ins-purpose-${shot.shotId}`}
                type="text"
                value={insertPurpose}
                onChange={(e) => setInsertPurpose(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor={`ins-trigger-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                12-Trigger Film-Language Rule
              </label>
              <select
                id={`ins-trigger-${shot.shotId}`}
                value={insertTriggerId}
                onChange={(e) =>
                  setInsertTriggerId(e.target.value as FilmLanguageTriggerId)
                }
                className="w-full px-3 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {ALL_12_FILM_LANGUAGE_TRIGGER_IDS.map((tid) => (
                  <option key={tid} value={tid}>
                    {FILM_LANGUAGE_TRIGGER_LABELS[tid]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label
                htmlFor={`ins-char-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                1. Character Sheet (Max 1)
              </label>
              <select
                id={`ins-char-${shot.shotId}`}
                value={insertCharacterHandle}
                onChange={(e) => setInsertCharacterHandle(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="NONE">None (Pure Room / Prop Plate)</option>
                {roadmap.characterIngredients.map((c) => (
                  <option key={c.handle} value={c.handle}>
                    {c.handle} — {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`ins-room-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                2a. Room Architecture Sheet
              </label>
              <select
                id={`ins-room-${shot.shotId}`}
                value={insertRoomRef}
                onChange={(e) => setInsertRoomRef(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {allRoomSheets.map((r) => (
                  <option key={r.refId} value={r.refId}>
                    {r.handle} — {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`ins-prop-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                2b. Optional Prop Sheet (≤ 3 Total)
              </label>
              <select
                id={`ins-prop-${shot.shotId}`}
                value={insertPropRef}
                onChange={(e) => setInsertPropRef(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="NONE">None</option>
                {roadmap.propIngredients.map((p) => (
                  <option key={p.refId} value={p.refId}>
                    {p.handle} — {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`ins-dur-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Shot Title & Duration (s)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label={`Optional custom title for shot inserted below ${shot.shotId}`}
                  value={insertTitle}
                  onChange={(e) => setInsertTitle(e.target.value)}
                  placeholder="Custom title..."
                  className="flex-1 px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  id={`ins-dur-${shot.shotId}`}
                  type="number"
                  step="0.25"
                  min="1.5"
                  max="13.5"
                  value={insertDurationSec}
                  onChange={(e) => setInsertDurationSec(e.target.value)}
                  className="w-20 px-2.5 py-2 text-xs font-mono text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor={`ins-action-${shot.shotId}`}
              className="block text-xs font-medium text-slate-300 mb-1"
            >
              Physical Action (Real-Time 1.0x Motion inside 15s Take)
            </label>
            <textarea
              id={`ins-action-${shot.shotId}`}
              rows={2}
              value={insertActionText}
              onChange={(e) => setInsertActionText(e.target.value)}
              className="w-full px-3 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor={`ins-speech-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Speech & Lip-Sync Mode
              </label>
              <select
                id={`ins-speech-${shot.shotId}`}
                value={insertSpeechMode}
                onChange={(e) => setInsertSpeechMode(e.target.value as SpeechMode)}
                className="w-full px-3 py-2 text-xs text-slate-100 bg-slate-950 border border-slate-700/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value={SpeechMode.NONE}>Silent / Room Tone & Foley Only</option>
                <option value={SpeechMode.ONSCREEN_LIP_SYNC}>
                  Onscreen Spoken Dialogue (Lip-Sync on Premiere A1)
                </option>
                <option value={SpeechMode.OFFSCREEN_VOICEOVER}>
                  Voiceover (V.O.) — Mouth Closed in Flow, Line Reserved for Premiere A2
                </option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor={`ins-dialogue-${shot.shotId}`}
                className="block text-xs font-medium text-slate-300 mb-1"
              >
                Dialogue or Premiere A2 Voiceover Line
              </label>
              <input
                id={`ins-dialogue-${shot.shotId}`}
                type="text"
                disabled={insertSpeechMode === SpeechMode.NONE}
                value={insertDialogueLine}
                onChange={(e) => setInsertDialogueLine(e.target.value)}
                placeholder={
                  insertSpeechMode === SpeechMode.NONE
                    ? 'Select Onscreen Dialogue or Voiceover (V.O.) to enter text...'
                    : 'Enter spoken or inner V.O. line...'
                }
                className="w-full px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 bg-slate-950 border border-slate-700/80 rounded-lg disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveDrawer(null)}
              className="px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Insert New Shot
            </button>
          </div>
        </form>
      )}
    </article>
  );
};
