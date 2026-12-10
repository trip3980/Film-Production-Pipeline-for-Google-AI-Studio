// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  countWords,
  handleToImagePlateFilename,
  sanitizeQuoteFreeDialogue,
} from '../services/dualPromptCompiler';
import type {
  DialogueDeliveryType,
  PromptBubble,
  ShotDialogueLine,
} from '../types/promptBubbles';
import type { BubbleEditScope } from './bubbles/BubbleEditorPopover';
import { CascadingBubbleBar } from './bubbles/CascadingBubbleBar';
import { copyTextSafe } from '../utils/exportSafe';

type ShotPromptViewTab = 'flow' | 'blender' | 'split';

interface FlowShotCardProps {
  shot: CompiledFlowShot;
  rawCut: TheatricalCutDescriptor;
  shotIndex: number;
  totalSceneShots: number;
  roadmap: ChronologicalSceneRoadmap;
  isCompleted: boolean;
  compactWhenCompleted?: boolean;
  expandAllPrompts?: boolean;
  projectTitle?: string;
  sceneContext?: string;
  aiModelsEnabled?: boolean;
  customBubblePresets?: PromptBubble[];
  onToggleComplete: (shotId: string) => void;
  onChangeFraming: (shotIndex: number, presetId: DirectorFramingPresetId) => void;
  onSplitBeat: (shotIndex: number) => void;
  onEditShot: (shotIndex: number, patch: EditDirectorShotPatch) => void;
  onInsertShotBelow: (afterShotIndex: number, params: InsertDirectorShotParams) => void;
  onMoveShot: (shotIndex: number, direction: 'UP' | 'DOWN') => void;
  onDeleteShot: (shotIndex: number) => void;
  onUpsertBubble?: (shotId: string, bubble: PromptBubble, scope: BubbleEditScope) => void;
  onDeleteBubble?: (shotId: string, bubbleId: string, scope: BubbleEditScope) => void;
  onSaveBubblePreset?: (bubble: PromptBubble) => void;
  onResetShotBubbles?: (shotId: string) => void;
  onSaveShotDialogueLines?: (shotId: string, lines: ShotDialogueLine[]) => void;
  onResetShotDialogueLines?: (shotId: string) => void;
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

const FlowShotCardInner: React.FC<FlowShotCardProps> = ({
  shot,
  rawCut,
  shotIndex,
  totalSceneShots,
  roadmap,
  isCompleted,
  compactWhenCompleted = false,
  expandAllPrompts = false,
  projectTitle = 'The Me Inside of Me',
  sceneContext = '',
  aiModelsEnabled = true,
  customBubblePresets = [],
  onToggleComplete,
  onChangeFraming,
  onSplitBeat,
  onEditShot,
  onInsertShotBelow,
  onMoveShot,
  onDeleteShot,
  onUpsertBubble,
  onDeleteBubble,
  onSaveBubblePreset,
  onResetShotBubbles,
  onSaveShotDialogueLines,
  onResetShotDialogueLines,
}) => {
  const [copiedKey, setCopiedKey] = useState<
    'prompt' | 'blender' | 'blender_scene' | 'blender_rig' | 'blender_cam' | 'filename' | 'extend' | string | null
  >(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);
  const [activeDrawer, setActiveDrawer] = useState<'EDIT' | 'INSERT' | null>(null);
  const [promptViewTab, setPromptViewTab] = useState<ShotPromptViewTab>('flow');
  const [showPromptDetails, setShowPromptDetails] = useState<boolean>(false);
  const [showRawPrompt, setShowRawPrompt] = useState<boolean>(false);
  const [expandedWhenCompact, setExpandedWhenCompact] = useState<boolean>(false);

  // Inline Dialogue / V.O. Strip editor state
  const [isEditingDialogue, setIsEditingDialogue] = useState<boolean>(false);
  const [inlineDelivery, setInlineDelivery] = useState<DialogueDeliveryType>('onscreen');
  const [inlineSpeaker, setInlineSpeaker] = useState<string>('');
  const [inlineParenthetical, setInlineParenthetical] = useState<string>('');
  const [inlineText, setInlineText] = useState<string>('');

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
    const ok = await copyTextSafe(value);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (ok) {
      setCopiedKey(key);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 1500);
    } else {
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
  const activePrimaryPrompt = shot.customFlowPromptText
    ? shot.flowPrompt
    : shot.compiledFlowPrompt;
  const activeBlenderPrompt = shot.compiledBlenderPrompt;
  const clipSpokenWordCap = shot.flowMode === 'VEO_31_8S_EXTEND' ? 14 : 30;
  const primaryDialogueLine = shot.dialogueLines[0];

  const openInlineDialogueEditor = () => {
    const first = shot.dialogueLines[0];
    setInlineDelivery(first ? first.deliveryType : 'onscreen');
    setInlineSpeaker(
      first?.speaker ??
        shot.speakerDisplayName ??
        shot.characterIngredient?.label.split('—')[0]?.trim() ??
        roadmap.characterIngredients[0]?.label.split('—')[0]?.trim() ??
        'Freddie Flores',
    );
    setInlineParenthetical(first?.parenthetical ?? '');
    setInlineText(
      first?.text ??
        shot.sanitizedSpokenDialogue ??
        shot.voiceoverEditorialLine ??
        '',
    );
    setIsEditingDialogue(true);
  };

  const handleSaveInlineDialogue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveShotDialogueLines) {
      setIsEditingDialogue(false);
      return;
    }
    if (inlineDelivery === 'silent' || !inlineText.trim()) {
      onSaveShotDialogueLines(shot.shotId, []);
      setIsEditingDialogue(false);
      return;
    }
    const cleanSpk = inlineSpeaker.trim() || 'Character';
    const matchedChar = roadmap.characterIngredients.find((c) =>
      c.label.toLowerCase().startsWith(cleanSpk.split(/\s+/)[0]?.toLowerCase() ?? ''),
    );
    onSaveShotDialogueLines(shot.shotId, [
      {
        id: `${shot.shotId}-inline-1`,
        speaker: cleanSpk,
        speakerHandle: matchedChar?.handle ?? shot.characterIngredient?.handle,
        parenthetical: inlineParenthetical.trim() || undefined,
        text: inlineText.trim(),
        deliveryType: inlineDelivery,
      },
    ]);
    setIsEditingDialogue(false);
  };

  const inlineLiveCleanWords = useMemo(
    () => countWords(sanitizeQuoteFreeDialogue(inlineText).cleaned),
    [inlineText],
  );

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

  const audioRoutingShort =
    shot.deliveryType === 'onscreen'
      ? `A1 Lip-Sync (${shot.speakerDisplayName ?? 'Speaker'})`
      : shot.deliveryType === 'offscreen_os'
        ? `A1 Off-Screen O.S. (${shot.speakerDisplayName ?? 'Speaker'})`
        : shot.deliveryType === 'voiceover_vo'
          ? shot.voFlowMode === 'scratch_flow'
            ? 'A2 Scratch V.O. in Flow'
            : 'A2 NLE V.O. (Silent Lips)'
          : 'A3 Silent Foley';

  const cameraSlot = parsedSlots.find((s) => s.slotLabel.startsWith('CAMERA'));
  const actionSlot = parsedSlots.find((s) => s.slotLabel.startsWith('ACTION'));
  const audioSlot = parsedSlots.find((s) => s.slotLabel.startsWith('AUDIO'));
  const isPromptExpanded = expandAllPrompts || showPromptDetails;

  if (isCollapsedCompleted) {
    return (
      <article
        aria-label={`Shot ${padShot}: ${shot.title}`}
        className="bg-emerald-950/20 border border-emerald-500/35 rounded-[6px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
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
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void copyToClipboard('prompt', activePrimaryPrompt)}
            aria-label={`Copy Flow Prompt for ${shot.shotId}`}
            className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] border border-[#2c303a] hover:bg-[#252830] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
          >
            <Copy aria-hidden="true" className="w-3.5 h-3.5 text-[#60a5fa]" />
            <span>{copiedKey === 'prompt' ? 'Copied Flow' : 'Copy Flow Prompt'}</span>
          </button>

          <button
            type="button"
            onClick={() => void copyToClipboard('blender', activeBlenderPrompt)}
            aria-label={`Copy Blender + Higgsfield 3D Previz for ${shot.shotId}`}
            className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-200 bg-[#1e1f22] border border-[#2c303a] hover:bg-[#252830] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
          >
            <Copy aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
            <span>{copiedKey === 'blender' ? 'Copied 3D' : 'Copy Blender + Higgsfield'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExpandedWhenCompact(true)}
            className="inline-flex h-7 items-center gap-1 px-2 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <span>Expand</span>
            <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
          </button>

          <label
            htmlFor={checkboxId}
            className="inline-flex items-center gap-1.5 pl-1 text-xs font-medium text-emerald-300 cursor-pointer select-none whitespace-nowrap shrink-0"
          >
            <input
              id={checkboxId}
              type="checkbox"
              checked={isCompleted}
              onChange={() => onToggleComplete(shot.shotId)}
              className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-950 text-[#2d81ff] focus:ring-[#2d81ff]"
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
      className={`border rounded-[6px] transition-colors overflow-hidden ${
        isCompleted
          ? 'border-emerald-500/40 bg-emerald-950/10'
          : 'border-[#252830] bg-[#14161c]'
      }`}
    >
      {/* Calm ArtCraft Shot Header */}
      <div className="px-4 py-3 border-b border-[#252830] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5 sm:flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-slate-400 tabular-nums">
            <span className="font-mono font-semibold text-amber-300">Shot {padShot}</span>
            <button
              type="button"
              onClick={() => void copyToClipboard('filename', shot.dailyFilename)}
              aria-label={`Copy Daily Filename ${shot.dailyFilename}`}
              title={`Click to copy filename: ${shot.dailyFilename}`}
              className="inline-flex items-center gap-1 font-mono text-slate-300 hover:text-white transition-colors"
            >
              <span>
                {copiedKey === 'filename' ? `Copied ${shot.dailyFilename}` : shot.dailyFilename}
              </span>
              {copiedKey === 'filename' ? (
                <Check aria-hidden="true" className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy aria-hidden="true" className="w-3 h-3 text-slate-500" />
              )}
            </button>
            <span>{shot.lensMm}</span>
            <span className={shot.trackRole === 'V2_CUTAWAY' ? 'text-amber-300/90' : ''}>
              {shot.trackRole === 'V2_CUTAWAY' ? 'V2 Cutaway' : 'V1'}
            </span>
            <span>{audioRoutingShort}</span>
            {shot.isDirectorOverride && (
              <span className="font-medium text-[#60a5fa]">Edited</span>
            )}
          </div>

          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-[14px] font-semibold text-slate-100 break-words">{shot.title}</h3>
            <span
              title={shot.shotPurpose}
              className="text-[11px] text-slate-400 truncate max-w-full"
            >
              — {shot.triggerLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void copyToClipboard('prompt', activePrimaryPrompt)}
            aria-label={`Copy Flow Prompt for ${shot.shotId}`}
            className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-white bg-[#2d81ff] hover:bg-[#3b8bff] rounded-[3px] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2d81ff]"
          >
            {copiedKey === 'prompt' ? (
              <>
                <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-200" />
                <span>Copied Flow</span>
              </>
            ) : (
              <>
                <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Copy Flow Prompt</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void copyToClipboard('blender', activeBlenderPrompt)}
            aria-label={`Copy Blender + Higgsfield 3D Previz for ${shot.shotId}`}
            className="inline-flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium text-amber-200 bg-[#1e1f22] hover:bg-[#252830] border border-amber-400/35 rounded-[3px] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            {copiedKey === 'blender' ? (
              <>
                <Check aria-hidden="true" className="w-3.5 h-3.5 text-emerald-300" />
                <span>Copied 3D</span>
              </>
            ) : (
              <>
                <Copy aria-hidden="true" className="w-3.5 h-3.5 text-amber-300" />
                <span>Copy Blender + Higgsfield</span>
              </>
            )}
          </button>

          {isCompleted && compactWhenCompleted && expandedWhenCompact && (
            <button
              type="button"
              onClick={() => setExpandedWhenCompact(false)}
              className="inline-flex h-7 items-center gap-1 px-2 text-xs font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <span>Collapse</span>
              <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
            </button>
          )}

          <label
            htmlFor={checkboxId}
            className={`inline-flex items-center gap-1.5 pl-1 text-xs font-medium cursor-pointer select-none whitespace-nowrap shrink-0 ${
              isCompleted ? 'text-emerald-300' : 'text-slate-300'
            }`}
          >
            <input
              id={checkboxId}
              type="checkbox"
              checked={isCompleted}
              onChange={() => onToggleComplete(shot.shotId)}
              className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-950 text-[#2d81ff] focus:ring-[#2d81ff]"
            />
            <span>Rendered</span>
          </label>
        </div>
      </div>

      {/* Cascading Prompt Bubbles Strip (Click any pill to edit Prompt + Description) */}
      {onUpsertBubble && (
        <div className="px-4 py-2 bg-[#101218] border-b border-[#252830]">
          <CascadingBubbleBar
            scopeLabel="Shot Bubbles"
            defaultScope="shot"
            allowScopeSwitch
            compact
            bubbles={shot.bubbles}
            hasArtistEdits={shot.hasArtistEdits}
            customPresets={customBubblePresets}
            projectTitle={projectTitle}
            sceneContext={sceneContext || `${shot.shotId} · ${shot.title}`}
            aiModelsEnabled={aiModelsEnabled}
            onAddOrUpdateBubble={(b, scope) => onUpsertBubble(shot.shotId, b, scope)}
            onDeleteBubble={(bubbleId, scope) =>
              onDeleteBubble?.(shot.shotId, bubbleId, scope)
            }
            onSavePreset={(b) => onSaveBubblePreset?.(b)}
            onResetToAutoBubbles={() => onResetShotBubbles?.(shot.shotId)}
          />
        </div>
      )}

      {/* Universal Visible & Inline-Editable Dialogue / (O.S.) / (V.O.) / Silent Foley Strip */}
      <div
        data-testid={`shot-dialogue-strip-${shot.shotId}`}
        className={`px-4 py-2 border-b border-[#252830] text-xs ${
          shot.deliveryType === 'voiceover_vo'
            ? 'bg-amber-950/25'
            : shot.deliveryType === 'onscreen' || shot.deliveryType === 'offscreen_os'
              ? 'bg-indigo-950/25'
              : 'bg-[#11131a]'
        }`}
      >
        {!isEditingDialogue ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center px-1.5 py-0.5 rounded-[3px] font-mono text-[10.5px] font-semibold shrink-0 ${
                  shot.deliveryType === 'onscreen'
                    ? 'bg-[#2d81ff]/20 text-[#93c5fd] border border-[#2d81ff]/40'
                    : shot.deliveryType === 'offscreen_os'
                      ? 'bg-violet-500/20 text-violet-200 border border-violet-400/40'
                      : shot.deliveryType === 'voiceover_vo'
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                        : 'bg-slate-800/80 text-slate-300 border border-slate-700'
                }`}
              >
                {shot.deliveryType === 'onscreen'
                  ? 'LIP-SYNC'
                  : shot.deliveryType === 'offscreen_os'
                    ? 'O.S.'
                    : shot.deliveryType === 'voiceover_vo'
                      ? shot.voFlowMode === 'scratch_flow'
                        ? 'SCRATCH V.O.'
                        : 'NLE V.O.'
                      : 'SILENT'}
              </span>

              {primaryDialogueLine ? (
                <div className="min-w-0 break-words text-slate-100">
                  {primaryDialogueLine.speakerHandle && (
                    <span className="font-mono font-semibold text-[#60a5fa]">
                      {primaryDialogueLine.speakerHandle}{' '}
                    </span>
                  )}
                  <span className="font-semibold text-amber-200">
                    {primaryDialogueLine.speaker}
                    {primaryDialogueLine.parenthetical
                      ? ` (${primaryDialogueLine.parenthetical})`
                      : ''}
                    :
                  </span>{' '}
                  <span>{primaryDialogueLine.text}</span>
                </div>
              ) : (
                <span className="text-slate-400">
                  Closed silent lips · concrete action-tied diegetic foley only (no spoken words)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {primaryDialogueLine && (
                <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded-[3px] border border-[#2a2d36] bg-[#101218] text-slate-300 tabular-nums">
                  {countWords(primaryDialogueLine.text)}/{clipSpokenWordCap}w · 1.0x
                </span>
              )}
              {shot.hasDialogueEdits && onResetShotDialogueLines && (
                <button
                  type="button"
                  onClick={() => onResetShotDialogueLines(shot.shotId)}
                  className="h-6 px-2 text-[11px] font-medium rounded-[3px] border border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 transition-colors"
                >
                  Reset
                </button>
              )}
              {onSaveShotDialogueLines && (
                <button
                  type="button"
                  onClick={openInlineDialogueEditor}
                  aria-label={`Edit dialogue or V.O. for ${shot.shotId}`}
                  className="h-6 px-2 text-[11px] font-medium rounded-[3px] border border-[#2c303a] bg-[#1e1f22] text-slate-200 hover:bg-[#252830] hover:text-white transition-colors"
                >
                  {primaryDialogueLine ? 'Edit Line' : '+ Add Line'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveInlineDialogue} className="space-y-2 py-1">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="block text-[11px] text-slate-300">
                <span className="text-slate-400">Delivery State</span>
                <select
                  aria-label={`Dialogue delivery type for ${shot.shotId}`}
                  value={inlineDelivery}
                  onChange={(e) =>
                    setInlineDelivery(e.target.value as DialogueDeliveryType)
                  }
                  className="mt-0.5 w-full h-7 px-2 text-xs bg-[#101218] border border-[#2c303a] rounded-[3px] text-slate-100"
                >
                  <option value="onscreen">Onscreen Lip-Sync (1.0x)</option>
                  <option value="offscreen_os">Off-Screen (O.S.) — Listener Closed Lips</option>
                  <option value="voiceover_vo">Voiceover (V.O.) — Closed Lips Onscreen</option>
                  <option value="silent">Silent (Action Foley Only)</option>
                </select>
              </label>

              <label className="block text-[11px] text-slate-300">
                <span className="text-slate-400">Speaker Name</span>
                <input
                  type="text"
                  aria-label={`Speaker name for ${shot.shotId}`}
                  value={inlineSpeaker}
                  onChange={(e) => setInlineSpeaker(e.target.value)}
                  disabled={inlineDelivery === 'silent'}
                  className="mt-0.5 w-full h-7 px-2 text-xs bg-[#101218] border border-[#2c303a] rounded-[3px] text-slate-100 disabled:opacity-40"
                />
              </label>

              <label className="block text-[11px] text-slate-300">
                <span className="text-slate-400">Vocal Tone / Parenthetical</span>
                <input
                  type="text"
                  aria-label={`Vocal tone for ${shot.shotId}`}
                  placeholder="calm natural"
                  value={inlineParenthetical}
                  onChange={(e) => setInlineParenthetical(e.target.value)}
                  disabled={inlineDelivery === 'silent'}
                  className="mt-0.5 w-full h-7 px-2 text-xs bg-[#101218] border border-[#2c303a] rounded-[3px] text-slate-100 disabled:opacity-40"
                />
              </label>
            </div>

            {inlineDelivery !== 'silent' && (
              <div>
                <textarea
                  rows={2}
                  aria-label={`Spoken dialogue or V.O. text for ${shot.shotId}`}
                  value={inlineText}
                  onChange={(e) => setInlineText(e.target.value)}
                  placeholder="Enter exact spoken or V.O. words (quotes and contractions auto-sanitize for Flow)..."
                  className="w-full p-2 text-xs bg-[#101218] border border-[#2c303a] rounded-[3px] text-slate-100 focus:outline-none focus:border-[#2d81ff]"
                />
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="font-mono tabular-nums">
                    {inlineLiveCleanWords}/{clipSpokenWordCap}w post-contraction ·{' '}
                    {inlineLiveCleanWords > clipSpokenWordCap
                      ? `Auto-splits cleanly into ${Math.ceil(inlineLiveCleanWords / clipSpokenWordCap)} sequential 1.0x shots on save`
                      : 'Fits single 1.0x clip cleanly'}
                  </span>
                  <span>Zero quotes in Flow AUDIO (prevents burned-in subtitles)</span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setIsEditingDialogue(false)}
                className="h-7 px-2.5 text-xs font-medium rounded-[3px] border border-[#2c303a] bg-[#1e1f22] text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-7 px-3 text-xs font-semibold rounded-[3px] bg-[#2d81ff] text-white hover:bg-[#3b8bff]"
              >
                Save Line
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Calm 2-Column Studio Body: Left (@Ingredients + 24fps Select) | Right (Action Beat + Expandable 5-Slot Prompt) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#252830] min-w-0">
        {/* Left Column: ArtCraft Triad Zone 2 (Reference Deck <= 3 Image Plates) & Zone 3 (Keyframes & Rational 24fps Duration) */}
        <div className="lg:col-span-4 p-3.5 sm:px-4 space-y-3 bg-[#101218] min-w-0 flex flex-col justify-between">
          <div data-craft-triad="reference-deck" className="space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-medium text-slate-300">@Ingredients · Image Plates</span>
              <span className="font-mono tabular-nums">{shot.totalIngredientCount}/3</span>
            </div>

            <div className="space-y-1.5">
              {shot.characterIngredient ? (
                <div
                  title={`Attach Image Plate: ${handleToImagePlateFilename(shot.characterIngredient.handle)}`}
                  className="space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void copyToClipboard(
                          shot.characterIngredient!.handle,
                          shot.characterIngredient!.handle,
                        )
                      }
                      className="font-mono text-xs font-semibold text-[#60a5fa] hover:underline text-left truncate"
                    >
                      {copiedKey === shot.characterIngredient.handle
                        ? `Copied ${shot.characterIngredient.handle}`
                        : shot.characterIngredient.handle}
                    </button>
                    <span className="text-[10.5px] font-mono text-emerald-300/85 truncate max-w-[125px] shrink-0">
                      {handleToImagePlateFilename(shot.characterIngredient.handle)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">
                    {shot.characterIngredient.label}
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">No character plate (POV / room plate)</p>
              )}

              {shot.sceneIngredients.map((sIng) => (
                <div
                  key={sIng.handle}
                  title={`Attach Image Plate: ${handleToImagePlateFilename(sIng.handle)}`}
                  className="space-y-0.5 pt-1 border-t border-[#1e212a]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void copyToClipboard(sIng.handle, sIng.handle)}
                      className="font-mono text-xs font-semibold text-[#60a5fa] hover:underline text-left truncate"
                    >
                      {copiedKey === sIng.handle ? `Copied ${sIng.handle}` : sIng.handle}
                    </button>
                    <span className="text-[10.5px] font-mono text-emerald-300/85 truncate max-w-[125px] shrink-0">
                      {handleToImagePlateFilename(sIng.handle)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate">{sIng.label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 24fps Select Trim Strip (ArtCraft Triad Zone 3: Keyframes & Rational 24fps Integer Frame Window) */}
          <div data-craft-triad="keyframes-timing" className="pt-2.5 border-t border-[#1e212a] space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300 tabular-nums">
              <span>
                f{shot.inFrame24}–f{shot.outFrame24} ({shot.editorialFrames24}f · {shot.editorialDurationSec.toFixed(2)}s)
              </span>
              <span className="text-slate-500">
                -{shot.handleHeadFrames24}f / +{shot.handleTailFrames24}f
              </span>
            </div>
            <div aria-hidden="true" className="grid grid-cols-12 gap-0.5 h-1.5 w-full">
              {timelineSegments.map((seg) => (
                <div
                  key={seg.index}
                  className={`rounded-xs ${
                    seg.isSelected
                      ? shot.trackRole === 'V2_CUTAWAY'
                        ? 'bg-amber-400'
                        : 'bg-[#2d81ff]'
                      : 'bg-[#1e212a]'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: ArtCraft Triad Zone 1 (Prompt & Bubble Editor — 2D Google Flow | 3D Blender + Higgsfield | Split View) */}
        <div data-craft-triad="prompt-editor" className="lg:col-span-8 p-3.5 sm:px-4 space-y-2.5 min-w-0 flex flex-col justify-between">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <div
                  role="tablist"
                  aria-label={`Prompt output mode for ${shot.shotId}`}
                  className="inline-flex items-center bg-[#101218] border border-[#2a2d36] rounded-[4px] p-0.5"
                >
                  {(
                    [
                      { id: 'flow', label: '2D Google Flow' },
                      { id: 'blender', label: '3D Blender + Higgsfield' },
                      { id: 'split', label: 'Split View' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={promptViewTab === tab.id}
                      onClick={() => setPromptViewTab(tab.id)}
                      className={`h-6 px-2 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap ${
                        promptViewTab === tab.id
                          ? 'bg-[#2d81ff] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <span
                  className={`font-mono text-[10.5px] px-1.5 py-0.5 rounded-[3px] border tabular-nums ${
                    shot.renderSafetyReport.isRenderSafe
                      ? 'text-emerald-300 bg-emerald-950/35 border-emerald-500/30'
                      : 'text-amber-300 bg-amber-950/35 border-amber-500/35'
                  }`}
                >
                  {shot.renderSafetyReport.flowWordCount}w ·{' '}
                  {shot.renderSafetyReport.needsMultiClipSplit ? 'Clip Split Rec' : 'Render Safe'}
                </span>
              </div>

              {promptViewTab !== 'blender' && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRawPrompt(false);
                      setShowPromptDetails((cur) => !cur);
                    }}
                    className="font-medium text-[#60a5fa] hover:underline whitespace-nowrap shrink-0"
                  >
                    {isPromptExpanded && !showRawPrompt
                      ? 'Hide 5-Slot Details'
                      : '5-Slot Details'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRawPrompt((cur) => !cur)}
                    className="font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
                  >
                    {showRawPrompt ? 'Clean View' : 'Raw Text'}
                  </button>
                </div>
              )}
            </div>

            {shot.renderSafetyReport.needsMultiClipSplit &&
              shot.renderSafetyReport.splitSegments.length > 1 && (
                <div className="px-2.5 py-1.5 rounded-[4px] bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-200">
                  <span className="font-semibold">Spoken Cap Split Alert:</span>{' '}
                  {shot.renderSafetyReport.spokenWordCount} words exceeds{' '}
                  {shot.renderSafetyReport.spokenWordCap}-word cap — split cleanly into{' '}
                  {shot.renderSafetyReport.splitSegments.length} clips.
                </div>
              )}

            <div
              className={
                promptViewTab === 'split'
                  ? 'grid grid-cols-1 xl:grid-cols-2 gap-2.5 items-start'
                  : 'space-y-2'
              }
            >
              {/* 2D Google Flow Panel */}
              {promptViewTab !== 'blender' && (
                <div className="space-y-2 min-w-0">
                  {promptViewTab === 'split' && (
                    <div className="text-[11px] font-medium text-[#93c5fd]">
                      2D Google Flow · {shot.flowMode === 'OMNI_FLASH_15S_720P' ? 'Omni 1.2 (15s)' : 'Veo 3.1 (8s)'}
                    </div>
                  )}
                  {showRawPrompt ? (
                    <pre className="p-3 bg-[#0c0e13] border border-[#252830] text-slate-100 rounded-[4px] text-xs font-mono leading-relaxed whitespace-pre-wrap break-words overflow-x-auto max-w-full">
                      {activePrimaryPrompt}
                    </pre>
                  ) : isPromptExpanded ? (
                    <div className="border border-[#252830] rounded-[4px] divide-y divide-[#252830] overflow-hidden bg-[#101218]">
                      {parsedSlots.map((slot) => {
                        const isAudioSlot = slot.slotLabel.startsWith('AUDIO');
                        const hasSpokenDialogue =
                          isAudioSlot && shot.speechMode === SpeechMode.ONSCREEN_LIP_SYNC;
                        return (
                          <div
                            key={slot.slotLabel}
                            className={`px-3 py-2 grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-3 text-xs leading-relaxed ${
                              hasSpokenDialogue ? 'bg-indigo-950/35' : ''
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
                  ) : (
                    <div className="space-y-2">
                      <p className="text-[13px] leading-relaxed text-slate-200 break-words">
                        {renderSlotTextWithHighlightedHandles(
                          actionSlot?.slotBody ?? rawCut.coreActionBeat2to13s,
                        )}
                      </p>
                      {shot.speechMode === SpeechMode.ONSCREEN_LIP_SYNC &&
                        shot.sanitizedSpokenDialogue && (
                          <p className="px-2.5 py-1.5 rounded-[4px] bg-indigo-950/35 border border-indigo-500/30 text-xs text-amber-200">
                            <span className="font-semibold">
                              {shot.speakerDisplayName ?? 'Dialogue'}:
                            </span>{' '}
                            {shot.sanitizedSpokenDialogue}
                          </p>
                        )}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 pt-0.5">
                        <span className="truncate max-w-full">
                          <span className="text-slate-500">Camera:</span>{' '}
                          {cameraSlot?.slotBody.split(':')[0] ?? `${shot.lensMm} Locked Multiplane`}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="truncate max-w-full">
                          <span className="text-slate-500">Audio:</span>{' '}
                          {audioSlot?.slotBody ?? 'Diegetic room tone only'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3D Blender + Higgsfield Previz Panel with [Scene] [Rig] [Cam] Micro-Copy Chips */}
              {promptViewTab !== 'flow' && (
                <div className="space-y-2 min-w-0 bg-[#101218] border border-[#252830] rounded-[4px] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-amber-300">
                      Blender + Higgsfield 3D Previz · {shot.editorialFrames24}f @ 24fps
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard('blender_scene', shot.blenderSections.sceneBuilder)
                        }
                        aria-label={`Copy Blender Scene Builder section for ${shot.shotId}`}
                        className="h-6 px-2 text-[10.5px] font-mono font-medium rounded-[3px] bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2d36] text-slate-200 transition-colors"
                      >
                        {copiedKey === 'blender_scene' ? 'Copied' : 'Scene'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard('blender_rig', shot.blenderSections.characterRig)
                        }
                        aria-label={`Copy Blender Character Rig keyframes section for ${shot.shotId}`}
                        className="h-6 px-2 text-[10.5px] font-mono font-medium rounded-[3px] bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2d36] text-slate-200 transition-colors"
                      >
                        {copiedKey === 'blender_rig' ? 'Copied' : 'Rig'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copyToClipboard('blender_cam', shot.blenderSections.cameraTrack)
                        }
                        aria-label={`Copy Higgsfield Camera tracking section for ${shot.shotId}`}
                        className="h-6 px-2 text-[10.5px] font-mono font-medium rounded-[3px] bg-[#1e1f22] hover:bg-[#252830] border border-[#2a2d36] text-slate-200 transition-colors"
                      >
                        {copiedKey === 'blender_cam' ? 'Copied' : 'Cam'}
                      </button>
                    </div>
                  </div>
                  <pre className="text-[11.5px] font-mono leading-relaxed text-slate-200 whitespace-pre-wrap break-words max-w-full">
                    {activeBlenderPrompt}
                  </pre>
                </div>
              )}
            </div>

            {/* Hidden accessible <pre> mirror so clipboard/DOM assertions always read exact 5-line prompt */}
            {!showRawPrompt && <pre className="sr-only">{activePrimaryPrompt}</pre>}
          </div>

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

      {/* Quiet ArtCraft Footer Toolbar */}
      <div className="px-4 py-2 border-t border-[#252830] bg-[#101218] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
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
            className="h-7 max-w-full min-w-0 px-2 text-xs font-medium text-slate-200 bg-[#1e1f22] border border-[#2a2d36] rounded-[3px] focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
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
            className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-slate-300 bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] hover:text-white rounded-[3px] transition-colors whitespace-nowrap shrink-0"
          >
            <Edit3 aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            onClick={() => onSplitBeat(shotIndex)}
            aria-label={`Split beat ${shot.shotId}`}
            className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-slate-300 bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] hover:text-white rounded-[3px] transition-colors whitespace-nowrap shrink-0"
          >
            <Scissors aria-hidden="true" className="w-3.5 h-3.5 text-slate-400" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveDrawer((cur) => (cur === 'INSERT' ? null : 'INSERT'))
            }
            aria-expanded={activeDrawer === 'INSERT'}
            aria-label={`Insert shot below ${shot.shotId}`}
            className="inline-flex h-7 items-center gap-1 px-2.5 text-xs font-medium text-[#60a5fa] bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] rounded-[3px] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Insert Below</span>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={shotIndex === 0}
            onClick={() => onMoveShot(shotIndex, 'UP')}
            aria-label={`Move ${shot.shotId} up`}
            title="Move shot up"
            className="inline-flex h-7 w-7 items-center justify-center text-slate-300 bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] hover:text-white disabled:opacity-35 disabled:pointer-events-none rounded-[3px] transition-colors shrink-0"
          >
            <ArrowUp aria-hidden="true" className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={shotIndex >= totalSceneShots - 1}
            onClick={() => onMoveShot(shotIndex, 'DOWN')}
            aria-label={`Move ${shot.shotId} down`}
            title="Move shot down"
            className="inline-flex h-7 w-7 items-center justify-center text-slate-300 bg-[#1e1f22] border border-[#2a2d36] hover:bg-[#252830] hover:text-white disabled:opacity-35 disabled:pointer-events-none rounded-[3px] transition-colors shrink-0"
          >
            <ArrowDown aria-hidden="true" className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={totalSceneShots <= 1}
            onClick={() => onDeleteShot(shotIndex)}
            aria-label={`Delete ${shot.shotId}`}
            title="Delete shot"
            className="inline-flex h-7 w-7 items-center justify-center text-rose-400 bg-[#1e1f22] border border-[#2a2d36] hover:bg-rose-950/60 hover:border-rose-500/40 disabled:opacity-35 disabled:pointer-events-none rounded-[3px] transition-colors shrink-0"
          >
            <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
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

export const FlowShotCard = React.memo(FlowShotCardInner);
FlowShotCard.displayName = 'FlowShotCard';

