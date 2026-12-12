// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Layers,
  Link2,
  Lock,
  Plus,
  RotateCcw,
  Scissors,
  Trash2,
  X,
} from 'lucide-react';
import {
  DIRECTOR_FRAMING_PRESETS,
  type DirectorFramingPresetId,
  type EditDirectorShotPatch,
  type InsertDirectorShotParams,
  inferFramingPresetFromCut,
} from '../lib/directorOverrides';
import {
  type CompiledFlowShot,
  type FlowGenerationMode,
  formatShotPromptForCopy,
} from '../lib/googleFlowCompiler';
import { SpeechMode } from '../lib/pipelineRules';
import type { ChronologicalSceneRoadmap } from '../lib/sceneAutoResolver';
import type { TheatricalCutDescriptor } from '../lib/shotDecisionEngine';
import {
  countWords,
  sanitizeQuoteFreeDialogue,
} from '../services/dualPromptCompiler';
import { toWholeCutSeconds, toWholeTotalSeconds } from '../utils/rationalTime';
import {
  FLOW_SLOT_TARGET_ANGLE_OPTIONS,
  buildFlowMasterId,
} from '../services/flowMasterSheetEngine';
import { linkedPlateToManualSlotLink } from '../services/plateAutoMatcher';
import { getPromptModeWorkspaceMeta } from '../services/promptModeViewHelpers';
import type { ManualSlotPlateLink, PlateApplyScope, ProjectPack } from '../types/projectPack';
import type {
  DeferredHandheldPropCue,
  DialogueDeliveryType,
  FlowSlotTargetAngle,
  LightingClock,
  PromptBubble,
  ShotDialogueLine,
  StudioPromptMode,
  VoiceoverFlowMode,
} from '../types/promptBubbles';
import type { BubbleEditScope } from './bubbles/BubbleEditorPopover';
import { CascadingBubbleBar } from './bubbles/CascadingBubbleBar';
import { SlotPlateLinkPopover } from './SlotPlateLinkPopover';
import type { HollywoodDropContext } from '../services/hollywoodAssetPropagator';
import {
  attachOutbound4kPlateToDragEvent,
  prehydrateShotPlatesForOutboundDrag,
} from '../services/outboundFlowDragService';
import { copyTextSafe, parseJsonSafe } from '../utils/exportSafe';

export interface SelectedShotInspectorProps {
  isOpen: boolean;
  shot: CompiledFlowShot | null;
  rawCut: TheatricalCutDescriptor | null;
  shotIndex: number;
  totalSceneShots: number;
  sceneNumber: number;
  project: ProjectPack;
  roadmap: ChronologicalSceneRoadmap;
  promptMode: StudioPromptMode;
  flowMode: FlowGenerationMode;
  voFlowMode: VoiceoverFlowMode;
  includePlateHandlesOnCopy: boolean;
  isCompleted: boolean;
  projectId: string;
  projectTitle: string;
  sceneContext: string;
  aiModelsEnabled: boolean;
  customBubblePresets: PromptBubble[];
  masterThumbUrlsByKey?: ReadonlyMap<string, string>;
  onSwitchRailTab?: (tab: 'script_preview' | 'inspector') => void;
  onClose: () => void;
  onSelectPrevShot: () => void;
  onSelectNextShot: () => void;
  onChangeFlowMode: (mode: FlowGenerationMode) => void;
  onChangeVoFlowMode: (mode: VoiceoverFlowMode) => void;
  onToggleIncludePlateHandlesOnCopy: (enabled: boolean) => void;
  onChangeSlotTargetAngle: (
    shotId: string,
    slotNumber: 1 | 2 | 3,
    angle: FlowSlotTargetAngle,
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
  onInsert4sPropCutaway: (
    shotIndex: number,
    deferredProp: DeferredHandheldPropCue,
  ) => void;
  onOpenMasterStitcher: (handle?: `@${string}`, clock?: LightingClock | 'OUTFIT') => void;
  onChangeFraming: (shotIndex: number, presetId: DirectorFramingPresetId) => void;
  onEditShot: (shotIndex: number, patch: EditDirectorShotPatch) => void;
  onSplitBeat: (shotIndex: number) => void;
  onInsertShotBelow: (afterShotIndex: number, params: InsertDirectorShotParams) => void;
  onMoveShot: (shotIndex: number, direction: 'UP' | 'DOWN') => void;
  onDeleteShot: (shotIndex: number) => void;
  onToggleComplete: (shotId: string) => void;
  onUpsertBubble: (shotId: string, bubble: PromptBubble, scope: BubbleEditScope) => void;
  onDeleteBubble: (shotId: string, bubbleId: string, scope: BubbleEditScope) => void;
  onSaveBubblePreset: (bubble: PromptBubble) => void;
  onResetShotBubbles: (shotId: string) => void;
  onSaveShotDialogueLines: (shotId: string, lines: ShotDialogueLine[]) => void;
  onResetShotDialogueLines: (shotId: string) => void;
  onSaveCustomCompiledPrompt: (
    shotId: string,
    mode: StudioPromptMode,
    text: string,
  ) => void;
  onResetAllShotEdits: (shotId: string) => void;
  rootHandle?: FileSystemDirectoryHandle | null;
  onHollywoodDrop?: (
    files: FileList | readonly File[],
    context: HollywoodDropContext,
  ) => void | Promise<void>;
  onDownloadSceneBlenderPy?: () => void;
  onOpenStageMasteringDrawer?: () => void;
}

export const SelectedShotInspector: React.FC<SelectedShotInspectorProps> = ({
  isOpen,
  shot,
  rawCut,
  shotIndex,
  totalSceneShots,
  sceneNumber,
  project,
  roadmap,
  promptMode,
  flowMode,
  voFlowMode,
  includePlateHandlesOnCopy,
  isCompleted,
  projectId,
  projectTitle,
  sceneContext,
  aiModelsEnabled,
  customBubblePresets,
  masterThumbUrlsByKey,
  onSwitchRailTab,
  onClose,
  onSelectPrevShot,
  onSelectNextShot,
  onChangeFlowMode,
  onChangeVoFlowMode,
  onToggleIncludePlateHandlesOnCopy,
  onChangeSlotTargetAngle,
  onLinkSlotPlate,
  onDropFilesOnSlot,
  onClearManualSlotLink,
  onInsert4sPropCutaway,
  onOpenMasterStitcher,
  onChangeFraming,
  onEditShot,
  onSplitBeat,
  onInsertShotBelow,
  onMoveShot,
  onDeleteShot,
  onToggleComplete,
  onUpsertBubble,
  onDeleteBubble,
  onSaveBubblePreset,
  onResetShotBubbles,
  onSaveShotDialogueLines,
  onResetShotDialogueLines,
  onSaveCustomCompiledPrompt,
  onResetAllShotEdits,
  rootHandle,
  onHollywoodDrop,
  onDownloadSceneBlenderPy,
  onOpenStageMasteringDrawer,
}) => {
  const [openSections, setOpenSections] = useState<{
    slots: boolean;
    direction: boolean;
    prompt: boolean;
  }>({
    slots: true,
    direction: true,
    prompt: true,
  });

  const [actionDraft, setActionDraft] = useState<string>('');
  const [durationDraft, setDurationDraft] = useState<string>('5');
  const [totalDurationDraft, setTotalDurationDraft] = useState<string>('7');
  const [deliveryDraft, setDeliveryDraft] = useState<DialogueDeliveryType>('silent');
  const [speakerDraft, setSpeakerDraft] = useState<string>('');
  const [parentheticalDraft, setParentheticalDraft] = useState<string>('');
  const [dialogueTextDraft, setDialogueTextDraft] = useState<string>('');
  const [promptDraft, setPromptDraft] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showShotCutTools, setShowShotCutTools] = useState<boolean>(false);
  const [dragOverSlot, setDragOverSlot] = useState<1 | 2 | 3 | null>(null);
  const [activePopoverSlot, setActivePopoverSlot] = useState<{
    slotNumber: 1 | 2 | 3;
    rect: DOMRect;
  } | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const activeAutoOrCustomPrompt = useMemo(() => {
    if (!shot) return '';
    if (promptMode === 'blender_3d') {
      return shot.customBlenderPromptText ?? shot.compiledBlenderPrompt;
    }
    return shot.plainDirectionPrompt;
  }, [shot, promptMode]);

  useEffect(() => {
    if (!shot || !rawCut) return;
    setActionDraft(rawCut.coreActionBeat2to13s);
    const wholeCut = toWholeCutSeconds(rawCut.editorialDurationSec, 2, 13);
    const wholeTotal =
      rawCut.totalDurationSec !== undefined && rawCut.totalDurationSec !== null
        ? toWholeTotalSeconds(rawCut.totalDurationSec, 4, 15)
        : wholeCut + 2;
    setDurationDraft(String(wholeCut));
    setTotalDurationDraft(String(wholeTotal));
    const firstLine = shot.dialogueLines[0];
    setDeliveryDraft(firstLine ? firstLine.deliveryType : shot.deliveryType);
    setSpeakerDraft(
      firstLine?.speaker ??
        shot.speakerDisplayName ??
        shot.characterIngredient?.label.split('—')[0]?.trim() ??
        roadmap.characterIngredients[0]?.label.split('—')[0]?.trim() ??
        'Freddie Flores',
    );
    setParentheticalDraft(firstLine?.parenthetical ?? '');
    setDialogueTextDraft(
      firstLine?.text ??
        shot.sanitizedSpokenDialogue ??
        shot.voiceoverEditorialLine ??
        '',
    );
  }, [shot?.shotId, rawCut, roadmap.characterIngredients]);

  useEffect(() => {
    setPromptDraft(activeAutoOrCustomPrompt);
  }, [activeAutoOrCustomPrompt, shot?.shotId, promptMode]);

  // Pre-hydrate ONLY the active shot's linked Master PNGs via studioDiskService.resolveMedia() (6-URL LRU)
  useEffect(() => {
    if (!isOpen || !shot) return;
    const plates = Object.values(project.linkedPlatesById ?? {});
    const relPaths: Array<string | undefined> = shot.flowReferenceSlots.slice(0, 3).map((slot) => {
      const fullName = slot.fullFileName || slot.masterFilename;
      const hit = plates.find(
        (p) =>
          (slot.linkedAssetId && p.assetId === slot.linkedAssetId) ||
          p.filename === fullName ||
          (p.matchedHandle === slot.handle && p.docLink?.relPath),
      );
      return hit?.docLink?.relPath;
    });
    const lockedRef = project.lockedStageShotsByShotId?.[shot.shotId]?.startDocLink?.relPath;
    if (lockedRef) relPaths.push(lockedRef);
    void prehydrateShotPlatesForOutboundDrag(rootHandle ?? null, relPaths);
  }, [isOpen, shot, rootHandle, project.linkedPlatesById, project.lockedStageShotsByShotId]);

  const liveDialogueWordCount = useMemo(
    () => countWords(sanitizeQuoteFreeDialogue(dialogueTextDraft).cleaned),
    [dialogueTextDraft],
  );

  if (!isOpen || !shot || !rawCut) {
    return null;
  }

  const currentFramingPreset = inferFramingPresetFromCut(rawCut);
  const clipSpokenWordCap = flowMode === 'VEO_31_8S_EXTEND' ? 14 : 30;
  const hasModePromptLock =
    promptMode === 'blender_3d'
      ? Boolean(shot.customBlenderPromptText)
      : Boolean(shot.customFlowPromptText);
  const hasEditedByYouLock = Boolean(
    hasModePromptLock ||
      shot.hasArtistEdits ||
      shot.hasDialogueEdits ||
      shot.isDirectorOverride,
  );

  const handleCopy = async (key: string, text: string) => {
    const ok = await copyTextSafe(text);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopiedKey(key);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedKey((cur) => (cur === key ? null : cur));
      }, 1500);
    }
  };

  const handleInspectorSlotDrop = (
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
      const filesArr = Array.from(e.dataTransfer.files);
      const hasEditorialOrZip = filesArr.some((f) =>
        /\.(m4v|mp4|mov|wav|pdf|zip)$/i.test(f.name),
      );
      if (hasEditorialOrZip && onHollywoodDrop) {
        void onHollywoodDrop(filesArr, {
          targetKind: 'shot',
          sceneNumber,
          shotId: shot.shotId,
          shotNumber: shot.shotNumber,
        });
        return;
      }
      onDropFilesOnSlot(shot.shotId, slotNumber, e.dataTransfer.files, 'shot');
    }
  };

  const inspectorSlots = shot.flowReferenceSlots.slice(0, 3);
  const openSlotNumber =
    inspectorSlots.length < 3 ? ((inspectorSlots.length + 1) as 1 | 2 | 3) : null;
  const formattedCopyText = formatShotPromptForCopy(
    {
      ...shot,
      plainDirectionPrompt:
        promptMode === 'flow_2d' ? promptDraft || shot.plainDirectionPrompt : shot.plainDirectionPrompt,
      compiledBlenderPrompt:
        promptMode === 'blender_3d' ? promptDraft || shot.compiledBlenderPrompt : shot.compiledBlenderPrompt,
    },
    {
      promptMode,
      includePlateHandlesOnCopy,
    },
  );

  const commitActionAndDuration = (overrideCutSec?: number, overrideTotalSec?: number) => {
    const trimmedAction = actionDraft.trim();
    const currentWholeSec = toWholeCutSeconds(rawCut.editorialDurationSec, 2, 13);
    const currentWholeTotal =
      rawCut.totalDurationSec !== undefined && rawCut.totalDurationSec !== null
        ? toWholeTotalSeconds(rawCut.totalDurationSec, 4, 15)
        : currentWholeSec + 2;
    const rawTypedCut = overrideCutSec ?? Number(durationDraft);
    const parsedDur = toWholeCutSeconds(
      overrideTotalSec !== undefined
        ? overrideTotalSec - 2
        : Number.isFinite(rawTypedCut) && rawTypedCut > 0
          ? rawTypedCut
          : currentWholeSec,
      2,
      13,
    );
    const parsedTotal = toWholeTotalSeconds(
      overrideTotalSec ?? parsedDur + 2,
      4,
      15,
    );
    const syncedCut = toWholeCutSeconds(parsedTotal - 2, 2, 13);
    setDurationDraft(String(syncedCut));
    setTotalDurationDraft(String(parsedTotal));
    if (
      trimmedAction === rawCut.coreActionBeat2to13s &&
      syncedCut === currentWholeSec &&
      parsedTotal === currentWholeTotal
    ) {
      return;
    }
    const resolvedLineText =
      rawCut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER ||
      rawCut.deliveryType === 'voiceover_vo'
        ? (rawCut.voiceoverEditorialLine ??
            rawCut.dialogueLines?.[0]?.text ??
            shot.dialogueLines[0]?.text ??
            '')
        : (rawCut.spokenLine ??
            rawCut.dialogueLines?.[0]?.text ??
            shot.dialogueLines[0]?.text ??
            '');
    onEditShot(shotIndex, {
      title: rawCut.title,
      shotPurpose: rawCut.shotPurpose ?? '',
      triggerId: rawCut.triggerId ?? 'STD_1_VO_ACTION_EXPANSION',
      characterHandle: shot.characterIngredient?.handle ?? null,
      roomRefOverride: rawCut.roomRefOverride ?? roadmap.primarySceneIngredient.refId,
      propRefHint: rawCut.propRefHint ?? null,
      actionText: trimmedAction || rawCut.coreActionBeat2to13s,
      speechMode: rawCut.speechMode,
      deliveryType: rawCut.deliveryType ?? shot.deliveryType,
      dialogueOrVoLine: resolvedLineText,
      editorialDurationSec: syncedCut,
      totalDurationSec: parsedTotal,
      trackRole: rawCut.trackRole,
      roadmap,
    });
  };

  const handleSaveDialogueSection = (e: React.FormEvent) => {
    e.preventDefault();
    if (deliveryDraft === 'silent' || !dialogueTextDraft.trim()) {
      onSaveShotDialogueLines(shot.shotId, []);
      return;
    }
    const cleanSpeaker = speakerDraft.trim() || 'Character';
    const matchedChar = roadmap.characterIngredients.find((c) =>
      c.label.toLowerCase().startsWith(cleanSpeaker.split(/\s+/)[0]?.toLowerCase() ?? ''),
    );
    onSaveShotDialogueLines(shot.shotId, [
      {
        id: `${shot.shotId}-insp-1`,
        speaker: cleanSpeaker,
        speakerHandle: matchedChar?.handle ?? shot.characterIngredient?.handle,
        parenthetical: parentheticalDraft.trim() || undefined,
        text: dialogueTextDraft.trim(),
        deliveryType: deliveryDraft,
      },
    ]);
  };

  const handleQuickInsertBelow = () => {
    onInsertShotBelow(shotIndex, {
      framingPreset: 'MCU_50MM',
      characterHandle:
        shot.characterIngredient?.handle ?? roadmap.characterIngredients[0]?.handle ?? null,
      roomRefOverride: rawCut.roomRefOverride ?? roadmap.primarySceneIngredient.refId,
      propRefHint: roadmap.propIngredients[0]?.refId ?? null,
      triggerId: 'STD_1_VO_ACTION_EXPANSION',
      shotPurpose: 'DIRECTOR_MARKUP_CUSTOM_BEAT',
      title: 'Reaction / Continuation Cut',
      actionText:
        'Settles smoothly in real-time 1.0x motion under consistent room lighting, holding a grounded eyeline.',
      speechMode: SpeechMode.NONE,
      dialogueOrVoLine: '',
      editorialDurationSec: 5,
      roadmap,
    });
  };

  const handleResetEverythingOnShot = () => {
    onResetAllShotEdits(shot.shotId);
  };

  const promptModeMeta = getPromptModeWorkspaceMeta(promptMode);

  const slotsSectionNode = (
    <section key="inspector-section-slots" className="p-4 space-y-3">
          <button
            type="button"
            aria-expanded={openSections.slots}
            onClick={() => setOpenSections((s) => ({ ...s, slots: !s.slots }))}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div>
              <h2 className="text-[13px] font-semibold text-white">
                Flow Reference Slots
              </h2>
              <p className="text-[11px] text-slate-400">
                Max 3 · 16:9 Master PNGs ({shot.lightingClock} lighting)
              </p>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openSections.slots ? 'rotate-0' : '-rotate-90'
              }`}
              aria-hidden="true"
            />
          </button>

          {openSections.slots && (
            <div className="space-y-2.5 pt-1">
              {inspectorSlots.map((slot) => {
                const masterId = buildFlowMasterId(slot.handle, slot.lightingClock);
                const masterKey = `${projectId}::MASTER::${masterId}`;
                const thumbUrl =
                  (slot.linkedAssetId ? masterThumbUrlsByKey?.get(slot.linkedAssetId) : null) ??
                  masterThumbUrlsByKey?.get(masterKey) ??
                  masterThumbUrlsByKey?.get(slot.handle) ??
                  null;
                const isDraggingOver = dragOverSlot === slot.slotNumber;

                const slotFilename = slot.fullFileName || slot.masterFilename;
                const linkedPlateHit = Object.values(project.linkedPlatesById ?? {}).find(
                  (p) =>
                    (slot.linkedAssetId && p.assetId === slot.linkedAssetId) ||
                    p.filename === slotFilename ||
                    (p.matchedHandle === slot.handle && p.docLink?.relPath),
                );

                return (
                  <div
                    key={`inspector-slot-${slot.slotNumber}`}
                    data-testid={`inspector-flow-slot-${slot.slotNumber}`}
                    draggable
                    onDragStart={(e) => {
                      const manualPayload: ManualSlotPlateLink = {
                        handle: slot.handle,
                        label: slot.humanDisplayBadge,
                        humanDisplayBadge: slot.humanDisplayBadge,
                        masterFilename: slotFilename,
                        lightingClock: slot.lightingClock,
                        isVehicleOrCabinSubject: slot.isVehicleOrCabinSubject,
                      };
                      attachOutbound4kPlateToDragEvent(e, {
                        canonicalRelPath: linkedPlateHit?.docLink?.relPath,
                        canonicalFilename: slotFilename,
                        internalManualLink: manualPayload,
                        internalPlateId: linkedPlateHit?.plateId,
                        compiledFlowPromptToCopy: formattedCopyText,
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
                    onDrop={(e) => handleInspectorSlotDrop(e, slot.slotNumber)}
                    className={`rounded-[3px] border p-2.5 space-y-2 transition-colors ${
                      isDraggingOver
                        ? 'border-[#2d81ff] bg-[#1e2638]'
                        : 'border-[var(--st-border)] bg-[#14161b]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenMasterStitcher(slot.handle, slot.lightingClock)}
                        title={`Build or attach 16:9 Master PNG for ${slot.humanDisplayBadge}`}
                        className="w-20 aspect-video rounded-[2px] bg-[#FAF5E8] shrink-0 overflow-hidden flex items-center justify-center border border-black/15"
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={slot.humanDisplayBadge}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <div className="grid grid-cols-3 grid-rows-2 gap-[2px] w-full h-full p-[3px]">
                            <span className="bg-stone-400/50 rounded-[1px]" />
                            <span className="bg-stone-400/50 rounded-[1px]" />
                            <span className="bg-stone-400/50 rounded-[1px]" />
                            <span className="bg-stone-400/50 rounded-[1px]" />
                            <span className="bg-stone-400/50 rounded-[1px]" />
                            <span className="bg-stone-400/50 rounded-[1px]" />
                          </div>
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                          <span>
                            Slot {slot.slotNumber} · {slot.roleLabel}
                          </span>
                          <span className="font-mono text-[10.5px] text-slate-300">
                            {slot.lightingClock}
                          </span>
                        </div>
                        <div className="truncate text-xs font-medium text-slate-100">
                          {slot.humanDisplayBadge}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          {slot.handle} · {slot.resolvedAngleCue}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-white/[0.06]">
                      <label className="flex items-center gap-1.5 min-w-0 flex-1 text-[11px] text-slate-300">
                        <span className="shrink-0 text-slate-400">Angle</span>
                        <select
                          aria-label={`Target Angle for Slot ${slot.slotNumber}`}
                          data-testid={`slot-target-angle-${slot.slotNumber}`}
                          value={slot.targetAngle}
                          onChange={(e) =>
                            onChangeSlotTargetAngle(
                              shot.shotId,
                              slot.slotNumber,
                              e.target.value as FlowSlotTargetAngle,
                            )
                          }
                          className="h-6 min-w-0 flex-1 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-1.5 text-[11px] text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                        >
                          {FLOW_SLOT_TARGET_ANGLE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id} title={opt.tooltip}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <button
                        type="button"
                        data-testid={`inspector-link-slot-${slot.slotNumber}`}
                        onClick={(e) =>
                          setActivePopoverSlot({
                            slotNumber: slot.slotNumber,
                            rect: e.currentTarget.getBoundingClientRect(),
                          })
                        }
                        title="Swap linked plate or drop image file"
                        className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2 text-[10.5px] font-medium text-slate-200 hover:text-white whitespace-nowrap shrink-0"
                      >
                        <Link2 className="h-3 w-3 text-[#60a5fa]" aria-hidden="true" />
                        <span>Swap</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenMasterStitcher(slot.handle, slot.lightingClock)}
                        title="Open 16:9 Pure-Artwork Master Builder"
                        className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2 text-[10.5px] font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                      >
                        <Layers className="h-3 w-3 text-[#60a5fa]" aria-hidden="true" />
                        <span>16:9…</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              {openSlotNumber && (
                <button
                  type="button"
                  data-testid={`inspector-open-slot-${openSlotNumber}`}
                  onClick={(e) =>
                    setActivePopoverSlot({
                      slotNumber: openSlotNumber,
                      rect: e.currentTarget.getBoundingClientRect(),
                    })
                  }
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragOverSlot !== openSlotNumber) setDragOverSlot(openSlotNumber);
                  }}
                  onDragLeave={() => {
                    setDragOverSlot((cur) => (cur === openSlotNumber ? null : cur));
                  }}
                  onDrop={(e) => handleInspectorSlotDrop(e, openSlotNumber)}
                  className={`flex w-full h-8 items-center justify-center gap-1.5 rounded-[3px] border border-dashed text-xs font-medium transition-colors ${
                    dragOverSlot === openSlotNumber
                      ? 'border-[#2d81ff] bg-[#1e2638] text-white'
                      : 'border-white/15 bg-[#14161b]/60 text-slate-300 hover:border-white/30 hover:text-white'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Drop or Link Plate (Slot {openSlotNumber})</span>
                </button>
              )}

              {/* Calm 4-Bucket Routing & Window-Compositing Inspector Notes */}
              {(shot.stagingGuide.windowCompositingCue ||
                shot.stagingGuide.suppressedWearables.length > 0 ||
                shot.stagingGuide.suppressedRoomProps.length > 0 ||
                shot.stagingGuide.deferredHandheldProp) && (
                <div
                  data-testid="inspector-routing-notes"
                  className="rounded-[3px] border border-[var(--st-border)] bg-[#14161b] p-2.5 space-y-1.5 text-[11px] leading-relaxed text-slate-300"
                >
                  {shot.stagingGuide.windowCompositingCue && (
                    <p className="text-slate-200">
                      <span className="font-medium text-[#60a5fa]">Window Compositing:</span>{' '}
                      {shot.stagingGuide.windowCompositingCue}
                    </p>
                  )}
                  {shot.stagingGuide.suppressedWearables.length > 0 && (
                    <p>
                      <span className="font-medium text-slate-200">
                        Included on Character Plate:
                      </span>{' '}
                      {shot.stagingGuide.suppressedWearables.join(', ')} (uses 0 extra slots).
                    </p>
                  )}
                  {shot.stagingGuide.suppressedRoomProps.length > 0 && (
                    <p>
                      <span className="font-medium text-slate-200">
                        Included on Room Plate:
                      </span>{' '}
                      {shot.stagingGuide.suppressedRoomProps.join(', ')} (uses 0 extra slots).
                    </p>
                  )}
                  {shot.stagingGuide.deferredHandheldProp && (
                    <div className="pt-1 border-t border-white/[0.06] space-y-1.5">
                      <p className="text-amber-100/90">
                        2 actors keep Slots 2–3 filled, so{' '}
                        <span className="font-medium">
                          {shot.stagingGuide.deferredHandheldProp.label}
                        </span>{' '}
                        is held for a dedicated close-up insert.
                      </p>
                      <button
                        type="button"
                        data-testid="insert-4s-prop-cutaway-btn"
                        onClick={() =>
                          onInsert4sPropCutaway(
                            shotIndex,
                            shot.stagingGuide.deferredHandheldProp!,
                          )
                        }
                        className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2.5 text-[11px] font-medium text-slate-100 hover:bg-white/10"
                      >
                        <Plus className="h-3 w-3 text-[#60a5fa]" aria-hidden="true" />
                        <span>Insert 4s Close-Up Prop Cutaway</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
    </section>
  );

  const directionSectionNode = (
    <section key="inspector-section-direction" className="p-4 space-y-3">
          <button
            type="button"
            aria-expanded={openSections.direction}
            onClick={() => setOpenSections((s) => ({ ...s, direction: !s.direction }))}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div>
              <h2 className="text-[13px] font-semibold text-white">
                Shot Direction &amp; Custom Notes
              </h2>
              <p className="text-[11px] text-slate-400">
                Model, framing, dialogue &amp; cascading direction bubbles
              </p>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openSections.direction ? 'rotate-0' : '-rotate-90'
              }`}
              aria-hidden="true"
            />
          </button>

          {openSections.direction && (
            <div className="space-y-3 pt-1">
              {/* Clean Model & Duration Selector */}
              <div className="space-y-1">
                <span className="block text-xs font-medium text-slate-300">
                  Model &amp; Clip Duration
                </span>
                <div
                  role="group"
                  aria-label="Google Flow generation model"
                  className="grid grid-cols-2 gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => onChangeFlowMode('OMNI_FLASH_15S_720P')}
                    className={`h-7 rounded-[2px] px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      flowMode === 'OMNI_FLASH_15S_720P'
                        ? 'bg-[#222631] text-white border border-white/15'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Omni Flash · Cut+2s
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeFlowMode('VEO_31_8S_EXTEND')}
                    className={`h-7 rounded-[2px] px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      flowMode === 'VEO_31_8S_EXTEND'
                        ? 'bg-[#222631] text-white border border-white/15'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Veo 3.1 · ≤8s / Ext
                  </button>
                </div>
                <p
                  data-testid="inspector-cut-matched-timing-readout"
                  className="text-[11px] text-slate-400 tabular-nums"
                >
                  {(() => {
                    const cutSec = toWholeCutSeconds(shot.editorialDurationSec, 2, 13);
                    const flowPromptSec = cutSec + 2;
                    return `${cutSec}s Cut (${flowPromptSec}s Prompt · +1s lead-in / +1s lead-out)`;
                  })()}
                </p>
              </div>

              {/* Framing & Synced Cut / Prompt Durations */}
              <div className="grid grid-cols-4 gap-2">
                <label className="col-span-2 block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Framing</span>
                  <select
                    aria-label="Shot camera framing"
                    value={currentFramingPreset}
                    onChange={(e) =>
                      onChangeFraming(shotIndex, e.target.value as DirectorFramingPresetId)
                    }
                    className="h-7 w-full rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                  >
                    {DIRECTOR_FRAMING_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Cut (sec)</span>
                  <input
                    type="number"
                    aria-label="Editorial cut duration seconds"
                    min={2}
                    max={13}
                    step={1}
                    value={durationDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDurationDraft(val);
                      const num = Number(val);
                      if (Number.isInteger(num) && num >= 2 && num <= 13) {
                        setTotalDurationDraft(String(num + 2));
                      }
                    }}
                    onBlur={() => commitActionAndDuration()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitActionAndDuration();
                      }
                    }}
                    className="h-7 w-full rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2 text-xs font-mono text-slate-100 tabular-nums focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-300">Prompt (sec)</span>
                  <input
                    type="number"
                    aria-label="Google Flow total prompt duration seconds"
                    min={4}
                    max={15}
                    step={1}
                    value={totalDurationDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTotalDurationDraft(val);
                      const num = Number(val);
                      if (Number.isInteger(num) && num >= 4 && num <= 15) {
                        setDurationDraft(String(toWholeCutSeconds(num - 2, 2, 13)));
                      }
                    }}
                    onBlur={() => {
                      const parsedTotal = toWholeTotalSeconds(Number(totalDurationDraft), 4, 15);
                      commitActionAndDuration(toWholeCutSeconds(parsedTotal - 2, 2, 13), parsedTotal);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const parsedTotal = toWholeTotalSeconds(Number(totalDurationDraft), 4, 15);
                        commitActionAndDuration(toWholeCutSeconds(parsedTotal - 2, 2, 13), parsedTotal);
                      }
                    }}
                    className="h-7 w-full rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2 text-xs font-mono text-slate-100 tabular-nums focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                  />
                </label>
              </div>

              {/* Physical Action Beat */}
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-300">Physical Action</span>
                <textarea
                  rows={2}
                  value={actionDraft}
                  onChange={(e) => setActionDraft(e.target.value)}
                  onBlur={() => commitActionAndDuration()}
                  className="w-full rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2.5 py-1.5 text-xs leading-relaxed text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                />
              </label>

              {/* Dialogue / Voiceover Editor */}
              <form
                onSubmit={handleSaveDialogueSection}
                className="rounded-[3px] border border-[var(--st-border)] bg-[#14161b] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-200">Audio &amp; Dialogue</span>
                  {shot.hasDialogueEdits && (
                    <button
                      type="button"
                      onClick={() => onResetShotDialogueLines(shot.shotId)}
                      className="text-[11px] text-amber-300 hover:underline"
                    >
                      Reset dialogue
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Audio delivery mode"
                    value={deliveryDraft}
                    onChange={(e) => setDeliveryDraft(e.target.value as DialogueDeliveryType)}
                    className="h-7 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2 text-xs text-slate-100"
                  >
                    <option value="onscreen">Spoken Dialogue</option>
                    <option value="vocal_nonverbal">Vocal Sound (Mouth SFX)</option>
                    <option value="offscreen_os">Off-Screen (O.S.)</option>
                    <option value="voiceover_vo">Voiceover Only</option>
                    <option value="silent">Silent Action</option>
                  </select>

                  <input
                    type="text"
                    aria-label="Speaker name"
                    disabled={deliveryDraft === 'silent'}
                    value={speakerDraft}
                    onChange={(e) => setSpeakerDraft(e.target.value)}
                    placeholder="Speaker"
                    className="h-7 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2 text-xs text-slate-100 disabled:opacity-40"
                  />
                </div>

                {deliveryDraft === 'voiceover_vo' && (
                  <div className="grid grid-cols-2 gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] p-0.5">
                    <button
                      type="button"
                      onClick={() => onChangeVoFlowMode('nle_track')}
                      className={`h-6 rounded-[2px] px-1.5 text-[11px] font-medium ${
                        voFlowMode === 'nle_track'
                          ? 'bg-[#222631] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      NLE V.O. Track
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeVoFlowMode('scratch_flow')}
                      className={`h-6 rounded-[2px] px-1.5 text-[11px] font-medium ${
                        voFlowMode === 'scratch_flow'
                          ? 'bg-[#222631] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Scratch V.O. in Flow
                    </button>
                  </div>
                )}

                {deliveryDraft !== 'silent' && (
                  <>
                    <textarea
                      rows={2}
                      aria-label="Spoken dialogue or voiceover words"
                      value={dialogueTextDraft}
                      onChange={(e) => setDialogueTextDraft(e.target.value)}
                      placeholder={
                        deliveryDraft === 'vocal_nonverbal'
                          ? 'Vocal mouth sound (e.g. Vrrrrmmm... neeeooow!)'
                          : 'Spoken or voiceover words…'
                      }
                      className="w-full rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] px-2 py-1.5 text-xs text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
                    />
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="font-mono tabular-nums">
                        {liveDialogueWordCount}/{clipSpokenWordCap} words · 1.0x speed
                      </span>
                      <button
                        type="submit"
                        className="h-6 rounded-[3px] border border-[var(--st-border)] bg-[#1a1d24] px-2.5 text-[11px] font-medium text-slate-100 hover:bg-white/10"
                      >
                        Apply Audio
                      </button>
                    </div>
                  </>
                )}

                {deliveryDraft === 'silent' && shot.dialogueLines.length > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="h-6 rounded-[3px] border border-[var(--st-border)] bg-[#1a1d24] px-2.5 text-[11px] font-medium text-slate-100 hover:bg-white/10"
                    >
                      Set Silent Action
                    </button>
                  </div>
                )}
              </form>

              {/* Portaled Cascading Direction Bubbles (+ Add Bubble ▸ with + Other / Custom...) */}
              <div className="rounded-[3px] border border-[var(--st-border)] bg-[#14161b] p-2.5">
                <CascadingBubbleBar
                  scopeLabel="Direction Notes"
                  defaultScope="shot"
                  allowScopeSwitch
                  compact
                  bubbles={shot.bubbles}
                  hasArtistEdits={shot.hasArtistEdits}
                  customPresets={customBubblePresets}
                  projectTitle={projectTitle}
                  sceneContext={sceneContext}
                  aiModelsEnabled={aiModelsEnabled}
                  onAddOrUpdateBubble={(b, scope) => onUpsertBubble(shot.shotId, b, scope)}
                  onDeleteBubble={(bubbleId, scope) =>
                    onDeleteBubble(shot.shotId, bubbleId, scope)
                  }
                  onSavePreset={onSaveBubblePreset}
                  onResetToAutoBubbles={() => onResetShotBubbles(shot.shotId)}
                />
              </div>

              {/* Collapsible Cut & Editorial Actions */}
              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={() => setShowShotCutTools((v) => !v)}
                  className="text-[11px] font-medium text-slate-400 hover:text-slate-200"
                >
                  {showShotCutTools ? 'Hide editorial cut tools' : 'Editorial cut tools…'}
                </button>
                {showShotCutTools && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleComplete(shot.shotId)}
                      className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#14161b] px-2 text-[11px] text-slate-200 hover:bg-white/10"
                    >
                      <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                      <span>{isCompleted ? 'Clear Rendered' : 'Mark Rendered'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSplitBeat(shotIndex)}
                      className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#14161b] px-2 text-[11px] text-slate-200 hover:bg-white/10"
                    >
                      <Scissors className="h-3 w-3" aria-hidden="true" />
                      <span>Split Beat</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleQuickInsertBelow}
                      className="inline-flex h-7 items-center gap-1 rounded-[3px] border border-[var(--st-border)] bg-[#14161b] px-2 text-[11px] text-slate-200 hover:bg-white/10"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      <span>Insert Below</span>
                    </button>
                    <button
                      type="button"
                      disabled={shotIndex <= 0}
                      onClick={() => onMoveShot(shotIndex, 'UP')}
                      aria-label="Move shot up"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-[var(--st-border)] bg-[#14161b] text-slate-300 hover:text-white disabled:opacity-35"
                    >
                      <ArrowUp className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={shotIndex >= totalSceneShots - 1}
                      onClick={() => onMoveShot(shotIndex, 'DOWN')}
                      aria-label="Move shot down"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-[var(--st-border)] bg-[#14161b] text-slate-300 hover:text-white disabled:opacity-35"
                    >
                      <ArrowDown className="h-3 w-3" aria-hidden="true" />
                    </button>
                    {totalSceneShots > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteShot(shotIndex)}
                        aria-label="Delete shot"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-[3px] border border-[var(--st-border)] bg-[#14161b] text-rose-300 hover:bg-rose-950/60"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
    </section>
  );

  const promptSectionNode = (
    <section
      key="inspector-section-prompt"
      data-testid="inspector-compiled-prompt-section"
      className="p-4 space-y-3"
    >
          <button
            type="button"
            aria-expanded={openSections.prompt}
            onClick={() => setOpenSections((s) => ({ ...s, prompt: !s.prompt }))}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div>
              <h2 className="text-[13px] font-semibold text-white">
                Compiled Prompt
              </h2>
              <p className="text-[11px] text-slate-400">
                {promptMode === 'blender_3d'
                  ? '3D Previz · Blender + Higgsfield'
                  : '2D Video · Google Flow'}
              </p>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                openSections.prompt ? 'rotate-0' : '-rotate-90'
              }`}
              aria-hidden="true"
            />
          </button>

          {openSections.prompt && (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                {hasEditedByYouLock ? (
                  <span
                    data-testid="inspector-edited-by-you-lock"
                    className="inline-flex items-center gap-1 text-amber-200 font-medium"
                  >
                    <Lock className="h-3 w-3 text-amber-300" aria-hidden="true" />
                    <span>Edited by You</span>
                  </span>
                ) : (
                  <span className="text-slate-400 tabular-nums">
                    Auto-compiled · {countWords(promptDraft)} words
                  </span>
                )}

                {hasEditedByYouLock && (
                  <button
                    type="button"
                    data-testid="inspector-reset-to-auto-btn"
                    onClick={handleResetEverythingOnShot}
                    className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Reset to Auto</span>
                  </button>
                )}
              </div>

              <label htmlFor="inspector-compiled-prompt" className="sr-only">
                Editable plain-English direction prompt
              </label>
              <textarea
                id="inspector-compiled-prompt"
                data-testid="inspector-compiled-prompt-textarea"
                rows={9}
                value={promptDraft}
                onChange={(e) => setPromptDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = promptDraft.trim();
                  const autoBaseline =
                    promptMode === 'blender_3d'
                      ? shot.compiledBlenderPrompt.trim()
                      : shot.plainDirectionPrompt.trim();
                  if (trimmed && trimmed !== autoBaseline) {
                    onSaveCustomCompiledPrompt(shot.shotId, promptMode, trimmed);
                  } else if (!trimmed) {
                    setPromptDraft(activeAutoOrCustomPrompt);
                  }
                }}
                className="w-full rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] p-2.5 text-xs leading-relaxed text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#2d81ff]"
              />

              {/* Copy-Time @Plate Handle Toggle */}
              <label className="flex items-center justify-between gap-2 rounded-[3px] border border-[var(--st-border)] bg-[#14161b] px-2.5 py-2 text-xs text-slate-200 cursor-pointer select-none">
                <span>Include @Plate handles when copying</span>
                <input
                  type="checkbox"
                  data-testid="toggle-include-plate-handles"
                  checked={includePlateHandlesOnCopy}
                  onChange={(e) => onToggleIncludePlateHandlesOnCopy(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-white/25 bg-[#0d0e11] accent-[#2d81ff]"
                />
              </label>

              {promptMode === 'blender_3d' && (
                <div className="space-y-1.5 text-[11px] text-slate-400">
                  <div className="truncate font-mono text-[10.5px] text-slate-400">
                    {shot.blenderSections.worldSetRef}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span>Copy section:</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy('b_cam', shot.blenderSections.cameraTrack)}
                        className="text-slate-300 hover:text-white hover:underline"
                      >
                        {copiedKey === 'b_cam' ? 'Copied Camera Cut' : 'Camera Cut'}
                      </button>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => void handleCopy('b_rig', shot.blenderSections.characterRig)}
                        className="text-slate-300 hover:text-white hover:underline"
                      >
                        {copiedKey === 'b_rig' ? 'Copied Action / Rig' : 'Action / Rig'}
                      </button>
                    </div>
                    {onDownloadSceneBlenderPy && (
                      <button
                        type="button"
                        data-testid="inspector-download-blender-py-btn"
                        onClick={onDownloadSceneBlenderPy}
                        className="inline-flex items-center gap-1 rounded-[3px] border border-white/15 bg-[#0d0e11] px-2 py-0.5 text-[11px] font-medium text-slate-200 hover:border-white/30 hover:text-white"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>Scene .py</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Single Primary #2d81ff CTA in the Shot Inspector */}
              <button
                type="button"
                data-testid="inspector-copy-prompt-btn"
                onClick={() => {
                  const trimmed = promptDraft.trim();
                  const autoBaseline =
                    promptMode === 'blender_3d'
                      ? shot.compiledBlenderPrompt.trim()
                      : shot.plainDirectionPrompt.trim();
                  if (trimmed && trimmed !== autoBaseline) {
                    onSaveCustomCompiledPrompt(shot.shotId, promptMode, trimmed);
                  }
                  void handleCopy('main_prompt', formattedCopyText);
                }}
                className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[3px] bg-[#2d81ff] px-3 text-xs font-semibold text-white hover:bg-[#3b8bff] transition-colors"
              >
                {copiedKey === 'main_prompt' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-200" aria-hidden="true" />
                    <span>Copied Prompt</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                    <span>{promptModeMeta.inspectorCopyLabel}</span>
                  </>
                )}
              </button>
            </div>
          )}
    </section>
  );

  return (
    <aside
      data-testid="selected-shot-inspector"
      aria-label={`Inspector for ${shot.shotId}`}
      className="w-full lg:w-[368px] shrink-0 lg:sticky lg:top-[var(--st-chrome-h)] lg:h-[calc(100vh-var(--st-chrome-h))] border-t lg:border-t-0 lg:border-l border-[var(--st-border)] bg-[#1a1d24] flex flex-col overflow-hidden"
    >
      {/* Right-Docked Rail Compact Switcher + Inspector Header */}
      {onSwitchRailTab && (
        <div
          role="tablist"
          aria-label="Right panel view"
          className="grid grid-cols-2 gap-1 px-3 py-1.5 border-b border-[var(--st-border)] bg-[#0b0c0e] shrink-0"
        >
          <button
            type="button"
            role="tab"
            data-testid="right-rail-tab-script-preview"
            aria-selected="false"
            onClick={() => onSwitchRailTab('script_preview')}
            className="h-6 rounded-[3px] px-2 text-[11px] font-medium text-slate-400 hover:text-white transition-colors whitespace-nowrap"
          >
            Script Preview
          </button>
          <button
            type="button"
            role="tab"
            data-testid="right-rail-tab-inspector"
            aria-selected="true"
            onClick={() => onSwitchRailTab('inspector')}
            className="h-6 rounded-[3px] border border-white/20 bg-[#171a1f] px-2 text-[11px] font-medium text-white whitespace-nowrap"
          >
            Shot Inspector
          </button>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--st-border)] bg-[#14161b] shrink-0">
        <div className="min-w-0 flex items-center gap-2">
          <button
            type="button"
            data-testid="inspector-copy-shot-name-btn"
            onClick={() => void handleCopy('shot-name', shot.shotId)}
            aria-label={`Copy shot name ${shot.shotId} for clip naming`}
            title={`Copy shot name "${shot.shotId}" for clip file management`}
            className={`inline-flex h-6 items-center gap-1.5 rounded-[3px] border px-2 font-mono text-xs font-semibold tabular-nums transition-colors shrink-0 ${
              copiedKey === 'shot-name'
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                : 'border-white/15 bg-[#0d0e11] text-white hover:border-white/30 hover:bg-[#171a1f]'
            }`}
          >
            <span>{shot.shotId}</span>
            {copiedKey === 'shot-name' ? (
              <>
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                <span className="font-sans text-[10px] font-medium text-emerald-300">Copied</span>
              </>
            ) : (
              <Copy className="h-3 w-3 opacity-70" aria-hidden="true" />
            )}
          </button>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-slate-400 tabular-nums truncate">
            Shot {shot.shotNumber} of {totalSceneShots}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={shotIndex <= 0}
            onClick={onSelectPrevShot}
            aria-label="Inspect previous shot"
            title="Previous shot"
            className="inline-flex h-6 w-6 items-center justify-center rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] text-slate-300 hover:text-white disabled:opacity-35 disabled:pointer-events-none"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={shotIndex >= totalSceneShots - 1}
            onClick={onSelectNextShot}
            aria-label="Inspect next shot"
            title="Next shot"
            className="inline-flex h-6 w-6 items-center justify-center rounded-[3px] border border-[var(--st-border)] bg-[#0d0e11] text-slate-300 hover:text-white disabled:opacity-35 disabled:pointer-events-none"
          >
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide Right Inspector"
            title="Hide Right Inspector"
            className="inline-flex h-6 w-6 items-center justify-center rounded-[3px] text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Compact 3-to-1 Visual Shot Patch Strip: [Slot 1] [Slot 2] [Slot 3] -> [Frame 0 / Take] */}
      <div
        data-testid="inspector-mode-banner"
        className="px-4 py-2 border-b border-[var(--st-border)] bg-[#121417] space-y-1.5 text-[11px] shrink-0"
      >
        <div
          data-testid="inspector-stagecraft-patch-strip"
          className="flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {([1, 2, 3] as const).map((slotNum) => {
              const slot = inspectorSlots.find((s) => s.slotNumber === slotNum);
              if (!slot) {
                return (
                  <div
                    key={`patch-empty-${slotNum}`}
                    className="w-11 aspect-video rounded-[2px] border border-dashed border-white/15 bg-[#0b0c0e] flex items-center justify-center font-mono text-[9px] text-slate-500 shrink-0"
                    title={`Empty Slot ${slotNum}`}
                  >
                    S{slotNum}
                  </div>
                );
              }
              const masterId = buildFlowMasterId(slot.handle, slot.lightingClock);
              const masterKey = `${projectId}::MASTER::${masterId}`;
              const thumbUrl =
                slot.thumbnailDataUrl ||
                (slot.linkedAssetId ? masterThumbUrlsByKey?.get(slot.linkedAssetId) : null) ||
                masterThumbUrlsByKey?.get(masterKey) ||
                masterThumbUrlsByKey?.get(slot.handle) ||
                null;
              const fileLeaf = slot.fullFileName || slot.masterFilename;
              const patchLinkedHit = Object.values(project.linkedPlatesById ?? {}).find(
                (p) =>
                  (slot.linkedAssetId && p.assetId === slot.linkedAssetId) ||
                  p.filename === fileLeaf ||
                  (p.matchedHandle === slot.handle && p.docLink?.relPath),
              );
              return (
                <div
                  key={`patch-slot-${slotNum}`}
                  draggable
                  onDragStart={(e) => {
                    const manualPayload: ManualSlotPlateLink = {
                      handle: slot.handle,
                      label: slot.humanDisplayBadge,
                      humanDisplayBadge: slot.humanDisplayBadge,
                      masterFilename: fileLeaf,
                      lightingClock: slot.lightingClock,
                      isVehicleOrCabinSubject: slot.isVehicleOrCabinSubject,
                    };
                    attachOutbound4kPlateToDragEvent(e, {
                      canonicalRelPath: patchLinkedHit?.docLink?.relPath,
                      canonicalFilename: fileLeaf,
                      internalManualLink: manualPayload,
                      internalPlateId: patchLinkedHit?.plateId,
                      compiledFlowPromptToCopy: formattedCopyText,
                    });
                  }}
                  title={`Slot ${slotNum}: ${slot.humanDisplayBadge} (${fileLeaf}) — Drag 4K Master PNG straight to Google Flow (auto-copies prompt)`}
                  className="w-11 aspect-video rounded-[2px] border border-white/20 bg-[#FAF5E8] overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
                >
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={slot.humanDisplayBadge}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="font-mono text-[8.5px] font-semibold text-stone-700 truncate px-0.5">
                      {slot.handle.replace(/^@/, '').slice(0, 5)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <span aria-hidden="true" className="font-mono text-xs text-slate-500 shrink-0">
            →
          </span>

          <div className="min-w-0 flex-1 rounded-[3px] border border-white/15 bg-[#0b0c0e] px-2 py-1 font-mono text-[10px] leading-tight text-slate-200 truncate">
            <div className="truncate">
              {shot.stageFrameTier === 'approved_2d_keyframe'
                ? '★ Frame 0'
                : shot.stageFrameTier === 'threejs_3d_blockout'
                  ? '◐ 3D Stage'
                  : '○ Unbaked'}
              {shot.flowInputMode === 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' && shot.transitionBridge
                ? ` · ⇄ ${shot.transitionBridge.arrivalShotId.split('_')[1] ?? shot.transitionBridge.arrivalShotId}`
                : ''}
            </div>
            <div className="truncate text-[9.5px] text-slate-400">
              {shot.flowVoiceCarryoverHandles && shot.flowVoiceCarryoverHandles.length > 0
                ? `Voice: ${shot.assignedFlowVoicePresetName || shot.flowVoiceCarryoverHandles[0]}`
                : promptMode === 'blender_3d'
                  ? '3D Previz View'
                  : 'Single-Shot Frame 0'}
            </div>
          </div>
        </div>
      </div>

      {/* Scrollable 3-Section Progressive-Disclosure Body (Ordered by Active Mode) */}
      <div className="flex-1 overflow-y-auto divide-y divide-[var(--st-border)]">
        {promptMode === 'blender_3d'
          ? [promptSectionNode, directionSectionNode, slotsSectionNode]
          : [slotsSectionNode, directionSectionNode, promptSectionNode]}

        {onOpenStageMasteringDrawer && (
          <div className="p-3 bg-[#14161b]">
            <button
              type="button"
              data-testid="inspector-open-stage-4k-tools-btn"
              onClick={onOpenStageMasteringDrawer}
              className="flex h-7 w-full items-center justify-between rounded-[3px] border border-white/15 bg-[#0d0e11] px-2.5 text-[11px] font-medium text-slate-300 hover:border-white/30 hover:text-white transition-colors"
            >
              <span>Stage &amp; 4K Tools…</span>
              <span className="font-mono text-[10px] text-slate-400">
                Frame-0 .zip · Bridges · Dry Stems
              </span>
            </button>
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
            (project.shotManualSlotLinksByShotId?.[shot.shotId]?.[activePopoverSlot.slotNumber] ||
              project.sceneManualSlotLinksByScene?.[sceneNumber]?.[activePopoverSlot.slotNumber]),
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
    </aside>
  );
};
