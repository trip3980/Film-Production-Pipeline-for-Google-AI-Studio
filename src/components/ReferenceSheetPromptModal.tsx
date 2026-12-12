// SPDX-License-Identifier: Apache-2.0
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ANIMAL_EXPRESSION_SUGGESTIONS,
  ANIMAL_NEGATIVE_LOCK_SUGGESTIONS,
  CHARACTER_WHY_ROLE_PRESETS,
  type CharacterBubbleDraftState,
  type CharacterBubbleLookItem,
  type CharacterLookArchetype,
  HUMAN_EXPRESSION_SUGGESTIONS,
  HUMAN_NEGATIVE_LOCK_SUGGESTIONS,
  type PromptInlineSlot,
  type ReferenceSheetChatPromptPackage,
  SCENE_WHY_ROLE_PRESETS,
  type SceneBubbleDraftState,
  addSceneBubblesToCharacterDraft,
  addSceneBubblesToSceneDraft,
  applyCharacterBubbleDraftToProject,
  applySceneBubbleDraftToProject,
  autoFillCharacterBubblesFromSeed,
  autoFillSceneBubblesFromSeed,
  buildBaselineBubblesForCharacterDraft,
  buildBaselineBubblesForSceneDraft,
  buildCharacterPromptFromBubbles,
  buildScenePromptFromBubbles,
  cloneCharacterBubbleDraft,
  cloneSceneBubbleDraft,
  compressSceneRanges,
  createBlankCharacterBubbleDraft,
  createBlankSceneBubbleDraft,
  createCharacterBubbleDraftFromProject,
  createSceneBubbleDraftFromProject,
  enrichReferenceSheetDynamicPromptWithGemini,
  listAllProjectPropPickCandidates,
  listAllWallArtCandidates,
  listProjectCharacterTargets,
  listProjectLocationTargets,
  parseFlexibleSceneRangeInput,
  recalculateCharacterDraftFromScenes,
  recalculateSceneDraftFromScenes,
  removeSceneBubblesFromCharacterDraft,
  removeSceneBubblesFromSceneDraft,
  sanitizePascalHandle,
} from '../lib/referenceSheetPromptBuilder';
import { resolveActiveGeminiApiKey } from '../lib/studioSettingsStore';
import { copyTextSafe } from '../utils/exportSafe';
import type {
  BubbleRoomPlateItem,
  BubbleWallDirection,
  ProjectPack,
  ReferenceSubjectType,
} from '../types/projectPack';
import type { PromptBubble } from '../types/promptBubbles';
import { buildEnvironmentLineageGraph } from '../lib/stagecraft/craftStageProductionEngine';
import { CascadingBubbleBar } from './bubbles/CascadingBubbleBar';
import { SceneRangeBubblePicker } from './SceneRangeBubblePicker';

interface ReferenceSheetPromptModalProps {
  isOpen: boolean;
  initialMode: 'character' | 'scene';
  initialTargetKey?: string;
  activeSceneNumber?: number;
  project: ProjectPack;
  aiModelsEnabled?: boolean;
  onClose: () => void;
  onSaveProject?: (updatedProject: ProjectPack, statusBanner: string) => void;
  onSaveBubblePreset?: (preset: PromptBubble) => void;
}

const ARCHETYPE_OPTIONS: Array<{
  id: CharacterLookArchetype;
  label: string;
  humanOnly?: boolean;
}> = [
  { id: 'turnaround_2x2_faces', label: '4-View + 2x2 Faces' },
  { id: 'ten_pose_behavior_sheet', label: '10-Pose Behavior Sheet' },
  { id: 'nocturnal_closeup_study', label: 'Nocturnal Counterpart' },
  { id: 'eight_arm_sleeve_study', label: '8-Arm Human Turnaround', humanOnly: true },
  { id: 'framed_portrait_insert', label: 'Framed Insert' },
];

const WALL_DIRECTIONS: BubbleWallDirection[] = [
  'North (0°)',
  'East (90°)',
  'South (180°)',
  'West (270°)',
];

function slotColorClass(category: PromptInlineSlot['category']): string {
  switch (category) {
    case 'who':
      return 'border-amber-400/50 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25';
    case 'when':
    case 'where':
      return 'border-sky-400/50 bg-sky-400/15 text-sky-200 hover:bg-sky-400/25';
    case 'what':
      return 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200 hover:bg-emerald-400/25';
    case 'objects':
      return 'border-violet-400/50 bg-violet-400/15 text-violet-200 hover:bg-violet-400/25';
    case 'why':
      return 'border-rose-400/50 bg-rose-400/15 text-rose-200 hover:bg-rose-400/25';
    default:
      return 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25';
  }
}

export const ReferenceSheetPromptModal: React.FC<ReferenceSheetPromptModalProps> = ({
  isOpen,
  initialMode,
  initialTargetKey,
  activeSceneNumber,
  project,
  aiModelsEnabled = true,
  onClose,
  onSaveProject,
  onSaveBubblePreset,
}) => {
  const [mode, setMode] = useState<'character' | 'scene'>(initialMode);
  const [selectedCharKey, setSelectedCharKey] = useState<string>('');
  const [selectedLocKey, setSelectedLocKey] = useState<string>('');

  const [charDraft, setCharDraft] = useState<CharacterBubbleDraftState | null>(null);
  const [sceneDraft, setSceneDraft] = useState<SceneBubbleDraftState | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const [pane1View, setPane1View] = useState<'slots' | 'raw' | 'blender'>('slots');
  const [pane2View, setPane2View] = useState<'pdf' | 'pillow'>('pdf');
  const [activeSlot, setActiveSlot] = useState<PromptInlineSlot | null>(null);
  const [slotEditValue, setSlotEditValue] = useState('');

  const [enrichedOverride, setEnrichedOverride] =
    useState<ReferenceSheetChatPromptPackage | null>(null);
  const [isEnriching, setIsEnriching] = useState(false);
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [builderNotice, setBuilderNotice] = useState<string | null>(null);
  const [copiedPart, setCopiedPart] = useState<
    'combined' | 'dynamic' | 'blender' | 'static' | 'pillow' | null
  >(null);

  // Add-on micro form state
  const [newExprByLook, setNewExprByLook] = useState<Record<number, string>>({});
  const [newNegLockByLook, setNewNegLockByLook] = useState<Record<number, string>>({});
  const [lookScenesDraft, setLookScenesDraft] = useState<Record<number, string>>({});
  const [isCustomPropExpanded, setIsCustomPropExpanded] = useState(false);
  const [newPropLabel, setNewPropLabel] = useState('');
  const [newPropDesc, setNewPropDesc] = useState('');
  const [importPropHandle, setImportPropHandle] = useState('');
  const [customWhyText, setCustomWhyText] = useState('');
  const [newPovText, setNewPovText] = useState('');
  const [selectedWallArtHandle, setSelectedWallArtHandle] = useState('');
  const [selectedWallDirection, setSelectedWallDirection] =
    useState<BubbleWallDirection>('East (90°)');

  const enrichAbortRef = useRef<AbortController | null>(null);
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const customPropLabelInputRef = useRef<HTMLInputElement | null>(null);

  const characterTargets = useMemo(() => listProjectCharacterTargets(project), [project]);
  const locationTargets = useMemo(() => listProjectLocationTargets(project), [project]);
  const allPropCandidates = useMemo(() => listAllProjectPropPickCandidates(project), [project]);
  const wallArtCandidates = useMemo(() => {
    const art = listAllWallArtCandidates(project);
    return art.length > 0 ? art : allPropCandidates;
  }, [project, allPropCandidates]);

  // Keep import dropdown selections initialized cleanly
  useEffect(() => {
    if (allPropCandidates.length > 0 && !importPropHandle) {
      setImportPropHandle(allPropCandidates[0].handle);
    }
    if (wallArtCandidates.length > 0 && !selectedWallArtHandle) {
      setSelectedWallArtHandle(wallArtCandidates[0].handle);
    }
  }, [allPropCandidates, wallArtCandidates, importPropHandle, selectedWallArtHandle]);

  // Initialize modal state cleanly when opened
  useEffect(() => {
    if (!isOpen) {
      enrichAbortRef.current?.abort();
      setIsEnriching(false);
      setIsAutoFilling(false);
      return;
    }

    setMode(initialMode);
    setEnrichedOverride(null);
    setCopiedPart(null);
    setActiveSlot(null);
    setBuilderNotice(null);
    setIsDirty(false);

    const charKey =
      (initialMode === 'character' &&
        characterTargets.find((c) => c.characterKey === initialTargetKey)?.characterKey) ||
      characterTargets[0]?.characterKey ||
      '';
    const locKey =
      (initialMode === 'scene' &&
        locationTargets.find((l) => l.locationKey === initialTargetKey)?.locationKey) ||
      locationTargets[0]?.locationKey ||
      '';

    setSelectedCharKey(charKey);
    setSelectedLocKey(locKey);
    setCharDraft(
      charKey
        ? createCharacterBubbleDraftFromProject(project, charKey)
        : createBlankCharacterBubbleDraft(project, {
            initialScenes: activeSceneNumber ? [activeSceneNumber] : [],
          }),
    );
    setSceneDraft(
      locKey
        ? createSceneBubbleDraftFromProject(project, locKey)
        : createBlankSceneBubbleDraft(project, {
            initialScenes: activeSceneNumber ? [activeSceneNumber] : [],
          }),
    );
    // Intentionally reset drafts on modal open / explicit target change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialMode, initialTargetKey, project.projectId]);

  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      enrichAbortRef.current?.abort();
    };
  }, []);

  const basePackage = useMemo<ReferenceSheetChatPromptPackage | null>(() => {
    if (!isOpen) return null;
    if (mode === 'character' && charDraft) {
      return buildCharacterPromptFromBubbles(project, charDraft);
    }
    if (mode === 'scene' && sceneDraft) {
      return buildScenePromptFromBubbles(project, sceneDraft);
    }
    return null;
  }, [isOpen, mode, project, charDraft, sceneDraft]);

  const environmentLineageGraph = useMemo(
    () =>
      buildEnvironmentLineageGraph(
        locationTargets.map((l) => ({
          locationKey: l.locationKey,
          locationName: l.locationName,
        })),
      ),
    [locationTargets],
  );

  const activeSceneLineageNode =
    mode === 'scene' && sceneDraft
      ? environmentLineageGraph[sceneDraft.locationKey] ?? null
      : null;

  const activePackage = useMemo(() => {
    const raw =
      enrichedOverride &&
      basePackage &&
      enrichedOverride.kind === basePackage.kind &&
      enrichedOverride.targetKey === basePackage.targetKey
        ? enrichedOverride
        : basePackage;
    if (!raw || !activeSceneLineageNode?.addToPromptLineageDirective) {
      return raw;
    }
    const directive = activeSceneLineageNode.addToPromptLineageDirective;
    if (raw.dynamicPromptHalf.includes(directive)) {
      return raw;
    }
    return {
      ...raw,
      dynamicPromptHalf: `${directive}\n\n${raw.dynamicPromptHalf}`,
      combinedCopyForChatText: `${directive}\n\n${raw.combinedCopyForChatText}`,
    };
  }, [enrichedOverride, basePackage, activeSceneLineageNode]);

  if (!isOpen || !activePackage) return null;

  const canUseAiModels = aiModelsEnabled && Boolean(resolveActiveGeminiApiKey().apiKey);

  const mutateCharDraft = (updater: (prev: CharacterBubbleDraftState) => CharacterBubbleDraftState) => {
    setCharDraft((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      setEnrichedOverride(null);
      setIsDirty(true);
      return next;
    });
  };

  const mutateSceneDraft = (updater: (prev: SceneBubbleDraftState) => SceneBubbleDraftState) => {
    setSceneDraft((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      setEnrichedOverride(null);
      setIsDirty(true);
      return next;
    });
  };

  const handleSelectExistingCharacter = (nextKey: string) => {
    enrichAbortRef.current?.abort();
    setIsEnriching(false);
    setSelectedCharKey(nextKey);
    setCharDraft(createCharacterBubbleDraftFromProject(project, nextKey));
    setEnrichedOverride(null);
    setActiveSlot(null);
    setBuilderNotice(null);
    setIsDirty(false);
  };

  const handleSelectExistingLocation = (nextKey: string) => {
    enrichAbortRef.current?.abort();
    setIsEnriching(false);
    setSelectedLocKey(nextKey);
    setSceneDraft(createSceneBubbleDraftFromProject(project, nextKey));
    setEnrichedOverride(null);
    setActiveSlot(null);
    setBuilderNotice(null);
    setIsDirty(false);
  };

  const handleCreateNewCharacter = () => {
    const initialScenes = activeSceneNumber ? [activeSceneNumber] : [];
    const blank = createBlankCharacterBubbleDraft(project, {
      subjectType: 'animal',
      characterName: 'New Companion / Pet',
      initialScenes,
    });
    setMode('character');
    setCharDraft(blank);
    setEnrichedOverride(null);
    setActiveSlot(null);
    setIsDirty(true);
    setBuilderNotice(
      'Started brand-new Character / Pet sheet draft. Customize bubbles or enter a seed note, then click Save Changes to Project.',
    );
  };

  const handleCreateNewScene = () => {
    const initialScenes = activeSceneNumber ? [activeSceneNumber] : [];
    const blank = createBlankSceneBubbleDraft(project, {
      locationName: 'New Architectural Set',
      initialScenes,
    });
    setMode('scene');
    setSceneDraft(blank);
    setEnrichedOverride(null);
    setActiveSlot(null);
    setIsDirty(true);
    setBuilderNotice(
      'Started brand-new Scene & 360° sheet draft. Configure 4-wall layout, props & scenes, then click Save Changes to Project.',
    );
  };

  const handleCloneSelected = () => {
    if (mode === 'character') {
      const sourceKey =
        charDraft?.mode === 'existing'
          ? charDraft.characterKey
          : selectedCharKey || characterTargets[0]?.characterKey;
      if (!sourceKey) return;
      const cloned = cloneCharacterBubbleDraft(project, sourceKey);
      setCharDraft(cloned);
      setEnrichedOverride(null);
      setIsDirty(true);
      setBuilderNotice(`Cloned "${cloned.characterName}" into a new editable draft.`);
    } else {
      const sourceKey =
        sceneDraft?.mode === 'existing'
          ? sceneDraft.locationKey
          : selectedLocKey || locationTargets[0]?.locationKey;
      if (!sourceKey) return;
      const cloned = cloneSceneBubbleDraft(project, sourceKey);
      setSceneDraft(cloned);
      setEnrichedOverride(null);
      setIsDirty(true);
      setBuilderNotice(`Cloned "${cloned.locationName}" into a new editable draft.`);
    }
  };

  const handleAutoFillFromSelectedScenes = () => {
    if (mode === 'character' && charDraft) {
      mutateCharDraft((prev) => recalculateCharacterDraftFromScenes(project, prev, prev.sceneNumbers));
      setBuilderNotice(
        `Recalculated eras, lighting clocks & cross-scene props across ${charDraft.sceneNumbers.length} selected scene(s).`,
      );
    } else if (mode === 'scene' && sceneDraft) {
      mutateSceneDraft((prev) => recalculateSceneDraftFromScenes(project, prev, prev.sceneNumbers));
      setBuilderNotice(
        `Recalculated eras, lighting clocks & isolated props across ${sceneDraft.sceneNumbers.length} selected scene(s).`,
      );
    }
  };

  const handleAutoFillFromSeed = async () => {
    if (isAutoFilling) return;
    if (mode === 'character' && charDraft) {
      const startScenesSnapshot = charDraft.sceneNumbers.join(',');
      setIsAutoFilling(true);
      try {
        const res = await autoFillCharacterBubblesFromSeed(
          project,
          charDraft,
          charDraft.seedNote,
          { aiModelsEnabled },
        );
        setCharDraft((prev) => {
          if (!prev) return res.draft;
          if (prev.sceneNumbers.join(',') !== startScenesSnapshot) {
            return recalculateCharacterDraftFromScenes(project, res.draft, prev.sceneNumbers);
          }
          return res.draft;
        });
        setEnrichedOverride(null);
        setIsDirty(true);
        setBuilderNotice(res.summary);
      } finally {
        setIsAutoFilling(false);
      }
    } else if (mode === 'scene' && sceneDraft) {
      const startScenesSnapshot = sceneDraft.sceneNumbers.join(',');
      setIsAutoFilling(true);
      try {
        const res = await autoFillSceneBubblesFromSeed(
          project,
          sceneDraft,
          sceneDraft.seedNote,
          { aiModelsEnabled },
        );
        setSceneDraft((prev) => {
          if (!prev) return res.draft;
          if (prev.sceneNumbers.join(',') !== startScenesSnapshot) {
            return recalculateSceneDraftFromScenes(project, res.draft, prev.sceneNumbers);
          }
          return res.draft;
        });
        setEnrichedOverride(null);
        setIsDirty(true);
        setBuilderNotice(res.summary);
      } finally {
        setIsAutoFilling(false);
      }
    }
  };

  const handleSaveToProject = () => {
    if (!onSaveProject) return;
    if (mode === 'character' && charDraft) {
      const { updatedProject, savedKey, summaryBanner } = applyCharacterBubbleDraftToProject(
        project,
        charDraft,
      );
      onSaveProject(updatedProject, summaryBanner);
      setSelectedCharKey(savedKey);
      setCharDraft(createCharacterBubbleDraftFromProject(updatedProject, savedKey));
      setIsDirty(false);
      setBuilderNotice(summaryBanner);
    } else if (mode === 'scene' && sceneDraft) {
      const { updatedProject, savedKey, summaryBanner } = applySceneBubbleDraftToProject(
        project,
        sceneDraft,
      );
      onSaveProject(updatedProject, summaryBanner);
      setSelectedLocKey(savedKey);
      setSceneDraft(createSceneBubbleDraftFromProject(updatedProject, savedKey));
      setIsDirty(false);
      setBuilderNotice(summaryBanner);
    }
  };

  const handleCopy = async (
    part: 'combined' | 'dynamic' | 'blender' | 'static' | 'pillow',
    text: string,
  ) => {
    const ok = await copyTextSafe(text);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    if (ok) {
      setCopiedPart(part);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedPart((cur) => (cur === part ? null : cur));
      }, 2200);
    }
  };

  const handleUpsertDraftBubble = (bubble: PromptBubble) => {
    if (mode === 'character') {
      mutateCharDraft((prev) => {
        const list = prev.promptBubbles ?? buildBaselineBubblesForCharacterDraft(project, prev);
        const idx = list.findIndex((b) => b.id === bubble.id);
        const next = idx >= 0 ? list.map((b, i) => (i === idx ? bubble : b)) : [...list, bubble];
        return { ...prev, promptBubbles: next, hasBubbleEdits: true };
      });
    } else {
      mutateSceneDraft((prev) => {
        const list = prev.promptBubbles ?? buildBaselineBubblesForSceneDraft(project, prev);
        const idx = list.findIndex((b) => b.id === bubble.id);
        const next = idx >= 0 ? list.map((b, i) => (i === idx ? bubble : b)) : [...list, bubble];
        return { ...prev, promptBubbles: next, hasBubbleEdits: true };
      });
    }
  };

  const handleDeleteDraftBubble = (bubbleId: string) => {
    if (mode === 'character') {
      mutateCharDraft((prev) => {
        const list = prev.promptBubbles ?? buildBaselineBubblesForCharacterDraft(project, prev);
        return {
          ...prev,
          promptBubbles: list.filter((b) => b.id !== bubbleId),
          hasBubbleEdits: true,
        };
      });
    } else {
      mutateSceneDraft((prev) => {
        const list = prev.promptBubbles ?? buildBaselineBubblesForSceneDraft(project, prev);
        return {
          ...prev,
          promptBubbles: list.filter((b) => b.id !== bubbleId),
          hasBubbleEdits: true,
        };
      });
    }
  };

  const handleResetDraftBubblesToAuto = () => {
    if (mode === 'character') {
      mutateCharDraft((prev) => ({
        ...prev,
        promptBubbles: buildBaselineBubblesForCharacterDraft(project, prev),
        hasBubbleEdits: false,
      }));
    } else {
      mutateSceneDraft((prev) => ({
        ...prev,
        promptBubbles: buildBaselineBubblesForSceneDraft(project, prev),
        hasBubbleEdits: false,
      }));
    }
    setBuilderNotice('Reset sheet bubbles to 24-Film Discipline & Script Auto-Bubbles.');
  };

  const handleEnrichDynamicHalf = async () => {
    if (!basePackage || isEnriching || !canUseAiModels) return;
    enrichAbortRef.current?.abort();
    const controller = new AbortController();
    enrichAbortRef.current = controller;

    setIsEnriching(true);
    try {
      const enriched = await enrichReferenceSheetDynamicPromptWithGemini(basePackage, project);
      if (!controller.signal.aborted) {
        setEnrichedOverride(enriched);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsEnriching(false);
      }
    }
  };

  const handleSelectInlineSlot = (slot: PromptInlineSlot) => {
    setActiveSlot(slot);
    setSlotEditValue(slot.value);
    const secEl = sectionRefs.current[slot.focusSection];
    if (secEl && typeof secEl.scrollIntoView === 'function') {
      secEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleApplyInlineSlotEdit = () => {
    if (!activeSlot) return;
    const val = slotEditValue.trim();

    if (mode === 'character' && charDraft) {
      if (activeSlot.editableKind === 'scenes') {
        const parsed = parseFlexibleSceneRangeInput(val, project.scenes.length);
        mutateCharDraft((prev) => recalculateCharacterDraftFromScenes(project, prev, parsed));
      } else if (activeSlot.editableKind === 'why') {
        const items = val
          .split(/[·,;]+/)
          .map((x) => x.trim())
          .filter(Boolean);
        mutateCharDraft((prev) => ({ ...prev, whyRoles: items }));
      } else if (activeSlot.subField === 'characterName' && val) {
        mutateCharDraft((prev) => ({
          ...prev,
          characterName: val,
          handle: sanitizePascalHandle(val),
          looks: prev.looks.map((l) => ({
            ...l,
            label: l.label.startsWith(`${prev.characterName} —`)
              ? `${val} —${l.label.slice(prev.characterName.length + 2)}`
              : l.label,
          })),
        }));
      } else if (activeSlot.subField === 'handle' && val) {
        mutateCharDraft((prev) => ({ ...prev, handle: sanitizePascalHandle(val) }));
      } else if (activeSlot.subField === 'identitySummary') {
        mutateCharDraft((prev) => ({ ...prev, identitySummary: val }));
      } else if (activeSlot.subField === 'seedNote') {
        mutateCharDraft((prev) => ({ ...prev, seedNote: val }));
      } else if (activeSlot.itemIndex !== undefined && activeSlot.focusSection === 'looks') {
        const idx = activeSlot.itemIndex;
        mutateCharDraft((prev) => ({
          ...prev,
          looks: prev.looks.map((l, i) => {
            if (i !== idx) return l;
            if (activeSlot.subField === 'label') return { ...l, label: val };
            if (activeSlot.subField === 'lookId') return { ...l, lookId: val };
            if (activeSlot.subField === 'handle')
              return { ...l, handle: sanitizePascalHandle(val) };
            if (activeSlot.subField === 'visualDescriptor')
              return { ...l, visualDescriptor: val };
            if (activeSlot.subField === 'negativeSurfaceLock')
              return { ...l, negativeSurfaceLock: val };
            return l;
          }),
        }));
      } else if (activeSlot.itemIndex !== undefined && activeSlot.focusSection === 'objects') {
        const idx = activeSlot.itemIndex;
        mutateCharDraft((prev) => ({
          ...prev,
          bundledProps: prev.bundledProps.map((p, i) => {
            if (i !== idx) return p;
            if (activeSlot.subField === 'label') return { ...p, label: val };
            if (activeSlot.subField === 'handle')
              return { ...p, handle: sanitizePascalHandle(val) };
            if (activeSlot.subField === 'visualDescriptor')
              return { ...p, visualDescriptor: val };
            return p;
          }),
        }));
      }
    } else if (mode === 'scene' && sceneDraft) {
      if (activeSlot.editableKind === 'scenes') {
        const parsed = parseFlexibleSceneRangeInput(val, project.scenes.length);
        mutateSceneDraft((prev) => recalculateSceneDraftFromScenes(project, prev, parsed));
      } else if (activeSlot.editableKind === 'why') {
        const items = val
          .split(/[·,;]+/)
          .map((x) => x.trim())
          .filter(Boolean);
        mutateSceneDraft((prev) => ({ ...prev, whyRoles: items }));
      } else if (activeSlot.subField === 'locationName' && val) {
        mutateSceneDraft((prev) => ({
          ...prev,
          locationName: val,
          handle: sanitizePascalHandle(val),
        }));
      } else if (activeSlot.subField === 'handle' && val) {
        mutateSceneDraft((prev) => ({ ...prev, handle: sanitizePascalHandle(val) }));
      } else if (activeSlot.subField === 'architecturalLightingNotes') {
        mutateSceneDraft((prev) => ({ ...prev, architecturalLightingNotes: val }));
      } else if (activeSlot.subField === 'foregroundAnchor') {
        mutateSceneDraft((prev) => ({ ...prev, foregroundAnchor: val }));
      } else if (activeSlot.subField === 'backgroundAnchor') {
        mutateSceneDraft((prev) => ({ ...prev, backgroundAnchor: val }));
      } else if (activeSlot.subField === 'seedNote') {
        mutateSceneDraft((prev) => ({ ...prev, seedNote: val }));
      } else if (
        activeSlot.subField === 'north0' ||
        activeSlot.subField === 'east90' ||
        activeSlot.subField === 'south180' ||
        activeSlot.subField === 'west270'
      ) {
        const key = activeSlot.subField;
        mutateSceneDraft((prev) => ({
          ...prev,
          room360Walls: { ...prev.room360Walls, [key]: val },
        }));
      } else if (activeSlot.itemIndex !== undefined && activeSlot.focusSection === 'pov') {
        const idx = activeSlot.itemIndex;
        mutateSceneDraft((prev) => ({
          ...prev,
          chairFreePovNotes: prev.chairFreePovNotes.map((n, i) => (i === idx ? val : n)),
        }));
      } else if (activeSlot.itemIndex !== undefined && activeSlot.focusSection === 'objects') {
        const idx = activeSlot.itemIndex;
        mutateSceneDraft((prev) => ({
          ...prev,
          isolatedProps: prev.isolatedProps.map((p, i) => {
            if (i !== idx) return p;
            if (activeSlot.subField === 'label') return { ...p, label: val };
            if (activeSlot.subField === 'handle')
              return { ...p, handle: sanitizePascalHandle(val) };
            if (activeSlot.subField === 'visualDescriptor')
              return { ...p, visualDescriptor: val };
            return p;
          }),
        }));
      }
    }

    setActiveSlot(null);
  };

  // Character builder helpers
  const handleSubjectTypeChange = (nextType: ReferenceSubjectType) => {
    mutateCharDraft((prev) => {
      const updatedLooks: CharacterBubbleLookItem[] = prev.looks.map((l, idx) => {
        let nextArchetype = l.archetype;
        if (nextType === 'animal' && l.archetype === 'eight_arm_sleeve_study') {
          nextArchetype = idx === 0 ? 'turnaround_2x2_faces' : 'ten_pose_behavior_sheet';
        } else if (nextType === 'human' && idx === 0 && l.archetype === 'turnaround_2x2_faces') {
          nextArchetype = 'eight_arm_sleeve_study';
        }
        return {
          ...l,
          archetype: nextArchetype,
          negativeSurfaceLock:
            nextType === 'animal' && !l.negativeSurfaceLock.includes('anthropomorphism')
              ? 'zero anthropomorphism, zero human clothing, exact coat markings on solid #FAF5E8 matte background'
              : l.negativeSurfaceLock,
        };
      });
      return {
        ...prev,
        subjectType: nextType,
        looks: updatedLooks,
      };
    });
  };

  const handleAddLook = (nightVariant = false) => {
    mutateCharDraft((prev) => {
      const idx = prev.looks.length + 1;
      const slug = prev.characterKey.replace(/_/g, '-');
      const nightScenes = prev.sceneNumbers.filter((n) => {
        const sc = project.scenes.find((s) => s.sceneNumber === n);
        return sc ? /\b(?:NIGHT|MIDNIGHT|DUSK|EVENING)\b/i.test(sc.slugline) : false;
      });
      const baseLook = prev.looks[0];
      const nextLook: CharacterBubbleLookItem = {
        lookId: nightVariant
          ? `look-${slug}-night-${String(idx).padStart(2, '0')}b`
          : `look-${slug}-sheet-${String(idx).padStart(2, '0')}`,
        handle: sanitizePascalHandle(
          `${prev.characterName}_${nightVariant ? 'Night' : 'Alt'}_${String(idx).padStart(2, '0')}`,
        ),
        label: nightVariant
          ? `${prev.characterName} — Nocturnal Lighting Counterpart`
          : `${prev.characterName} — Behavior & Alt Sheet ${idx}`,
        archetype: nightVariant
          ? 'nocturnal_closeup_study'
          : prev.subjectType === 'animal'
            ? 'ten_pose_behavior_sheet'
            : 'eight_arm_sleeve_study',
        visualDescriptor: nightVariant
          ? `Nocturnal tungsten/moonlight shading counterpart preserving identical markings/features of ${prev.characterName}`
          : baseLook?.visualDescriptor ?? 'Additional sheet turnaround & acting expressions',
        expressions: nightVariant
          ? ['Dilated Night Gaze', 'Quiet Hallway Watch']
          : prev.subjectType === 'animal'
            ? ['Doorway Perch', 'Curled Nap', 'Morning Stretch']
            : ['Quiet Resolve', 'Side Glance'],
        negativeSurfaceLock: nightVariant
          ? 'nocturnal practical lighting only, zero daylight brightness wash, solid #FAF5E8 matte background'
          : baseLook?.negativeSurfaceLock ?? 'solid #FAF5E8 matte background',
        sceneNumbers:
          nightVariant && nightScenes.length > 0 ? nightScenes : [...prev.sceneNumbers],
        isNocturnalCounterpart: nightVariant,
        pdfName:
          baseLook?.pdfName ??
          `${prev.characterName.replace(/[^A-Za-z0-9]/g, '') || 'Character'}ReferenceSheets.pdf`,
        pdfPage: idx + 1,
      };
      return { ...prev, looks: [...prev.looks, nextLook] };
    });
  };

  const handleToggleNegativeChip = (lookIdx: number, token: string) => {
    mutateCharDraft((prev) => ({
      ...prev,
      looks: prev.looks.map((l, i) => {
        if (i !== lookIdx) return l;
        const parts = l.negativeSurfaceLock
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
        const exists = parts.some((p) => p.toLowerCase() === token.toLowerCase());
        const nextParts = exists
          ? parts.filter((p) => p.toLowerCase() !== token.toLowerCase())
          : [...parts, token];
        return { ...l, negativeSurfaceLock: nextParts.join(', ') };
      }),
    }));
  };

  const handleAddInlineProp = () => {
    const label = newPropLabel.trim();
    if (!label) return;
    const slug = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'prop';
    const handle = sanitizePascalHandle(`Prop_${label}`);
    const desc =
      newPropDesc.trim() || `${label} isolated tactile object study on solid #FAF5E8 matte plate`;

    if (mode === 'character' && charDraft) {
      mutateCharDraft((prev) => ({
        ...prev,
        bundledProps: [
          ...prev.bundledProps,
          {
            refId: `prop-${slug}-${prev.bundledProps.length + 1}`,
            handle,
            label,
            visualDescriptor: desc,
            negativeSurfaceLock: 'isolated tactile object on solid #FAF5E8, zero legible print',
            sceneNumbers: [...prev.sceneNumbers],
            pdfName: prev.looks[0]?.pdfName ?? 'PropsReferenceSheets.pdf',
            pdfPage: prev.looks.length + prev.bundledProps.length + 2,
            sourceCategory: 'Character Prop',
          },
        ],
      }));
    } else if (mode === 'scene' && sceneDraft) {
      mutateSceneDraft((prev) => ({
        ...prev,
        isolatedProps: [
          ...prev.isolatedProps,
          {
            refId: `prop-${slug}-${prev.isolatedProps.length + 1}`,
            handle,
            label,
            visualDescriptor: desc,
            negativeSurfaceLock: 'isolated tactile object on solid #FAF5E8, zero legible print',
            sceneNumbers: [...prev.sceneNumbers],
            pdfName: 'SceneAndLocationReferenceSheets.pdf',
            pdfPage: prev.roomPlates.length + prev.isolatedProps.length + 2,
            sourceCategory: 'Prop',
          },
        ],
      }));
    }
    setNewPropLabel('');
    setNewPropDesc('');
  };

  const handleImportExistingProp = () => {
    const picked = allPropCandidates.find((c) => c.handle === importPropHandle);
    if (!picked) return;
    if (mode === 'character' && charDraft) {
      mutateCharDraft((prev) => {
        if (prev.bundledProps.some((p) => p.handle === picked.handle)) return prev;
        return {
          ...prev,
          bundledProps: [
            ...prev.bundledProps,
            {
              refId: picked.refId,
              handle: picked.handle,
              label: picked.label,
              visualDescriptor: picked.visualDescriptor,
              negativeSurfaceLock: 'isolated tactile object on solid #FAF5E8',
              sceneNumbers:
                prev.sceneNumbers.length > 0 ? [...prev.sceneNumbers] : [...picked.sceneNumbers],
              pdfName: prev.looks[0]?.pdfName ?? picked.pdfName,
              pdfPage: prev.looks.length + prev.bundledProps.length + 2,
              sourceCategory: 'Character Prop',
            },
          ],
        };
      });
    } else if (mode === 'scene' && sceneDraft) {
      mutateSceneDraft((prev) => {
        if (prev.isolatedProps.some((p) => p.handle === picked.handle)) return prev;
        return {
          ...prev,
          isolatedProps: [
            ...prev.isolatedProps,
            {
              refId: picked.refId,
              handle: picked.handle,
              label: picked.label,
              visualDescriptor: picked.visualDescriptor,
              negativeSurfaceLock: 'isolated tactile object on solid #FAF5E8',
              sceneNumbers:
                prev.sceneNumbers.length > 0 ? [...prev.sceneNumbers] : [...picked.sceneNumbers],
              pdfName: picked.pdfName,
              pdfPage: picked.pdfPage,
              sourceCategory: 'Prop',
            },
          ],
        };
      });
    }
  };

  const handleBindWallArt = () => {
    if (!sceneDraft) return;
    const picked = wallArtCandidates.find((c) => c.handle === selectedWallArtHandle);
    if (!picked) return;
    mutateSceneDraft((prev) => {
      const nextBindings = [
        ...prev.wallArtBindings.filter(
          (w) => w.artId !== picked.refId && w.handle !== picked.handle,
        ),
        {
          artId: picked.refId,
          handle: picked.handle,
          label: picked.label,
          boundWall: selectedWallDirection,
          visualDescriptor: picked.visualDescriptor,
        },
      ];
      const hasProp = prev.isolatedProps.some((p) => p.handle === picked.handle);
      return {
        ...prev,
        wallArtBindings: nextBindings,
        isolatedProps: hasProp
          ? prev.isolatedProps
          : [
              ...prev.isolatedProps,
              {
                refId: picked.refId,
                handle: picked.handle,
                label: picked.label,
                visualDescriptor: picked.visualDescriptor,
                negativeSurfaceLock: 'isolated framed art plate on solid #FAF5E8',
                sceneNumbers:
                  prev.sceneNumbers.length > 0
                    ? [...prev.sceneNumbers]
                    : [...picked.sceneNumbers],
                pdfName: picked.pdfName,
                pdfPage: picked.pdfPage,
                sourceCategory: 'Prop',
              },
            ],
      };
    });
    setBuilderNotice(`Bound ${picked.handle} onto ${selectedWallDirection} wall.`);
  };

  const handleAddRoomPlate = () => {
    if (!sceneDraft) return;
    mutateSceneDraft((prev) => {
      const nextNum = prev.roomPlates.length + 1;
      const slug = prev.locationKey.replace(/^loc_/, '').replace(/_/g, '-');
      const newPlate: BubbleRoomPlateItem = {
        refId: `loc-${slug}-plate-${String(nextNum).padStart(2, '0')}`,
        handle: sanitizePascalHandle(`${prev.locationName}_Plate_${String(nextNum).padStart(2, '0')}`),
        label: `${prev.locationName} — 360° Wall / Cutaway Plate ${nextNum}`,
        plateRole: 'Lighting Variant',
        visualDescriptor: `Character-free 360° cutaway study matching architectural walls of ${prev.locationName}`,
        negativeSurfaceLock: 'zero humans or pets, consistent wall trim and lighting',
        sceneNumbers: [...prev.sceneNumbers],
        pdfName: prev.roomPlates[0]?.pdfName ?? 'SceneAndLocationReferenceSheets.pdf',
        pdfPage: nextNum + 1,
      };
      return { ...prev, roomPlates: [...prev.roomPlates, newPlate] };
    });
  };

  const activeWhyRoles =
    mode === 'character' ? charDraft?.whyRoles ?? [] : sceneDraft?.whyRoles ?? [];
  const whyPresets =
    mode === 'character' ? CHARACTER_WHY_ROLE_PRESETS : SCENE_WHY_ROLE_PRESETS;

  const toggleWhyRole = (role: string) => {
    if (mode === 'character') {
      mutateCharDraft((prev) => ({
        ...prev,
        whyRoles: prev.whyRoles.includes(role)
          ? prev.whyRoles.filter((r) => r !== role)
          : [...prev.whyRoles, role],
      }));
    } else {
      mutateSceneDraft((prev) => ({
        ...prev,
        whyRoles: prev.whyRoles.includes(role)
          ? prev.whyRoles.filter((r) => r !== role)
          : [...prev.whyRoles, role],
      }));
    }
  };

  const addCustomWhyRole = () => {
    const clean = customWhyText.trim();
    if (!clean) return;
    if (mode === 'character') {
      mutateCharDraft((prev) => ({
        ...prev,
        whyRoles: prev.whyRoles.includes(clean) ? prev.whyRoles : [...prev.whyRoles, clean],
      }));
    } else {
      mutateSceneDraft((prev) => ({
        ...prev,
        whyRoles: prev.whyRoles.includes(clean) ? prev.whyRoles : [...prev.whyRoles, clean],
      }));
    }
    setCustomWhyText('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reference Sheet Prompt and Static PDF Builder Code"
      className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/80 p-3 sm:p-4"
    >
      <div className="flex max-h-[94vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-xl border border-[#22304a] bg-[#0c121e] text-slate-100">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d2940] px-5 py-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-semibold text-white">
                Reference Sheet Bubble Prompt Builder + Frozen PDF Code
              </h2>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                  isDirty
                    ? 'border border-amber-400/40 bg-amber-400/15 text-amber-200'
                    : 'border border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                }`}
              >
                {isDirty ? 'Unsaved bubble edits' : 'Synced with project'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Export each #FAF5E8 turnaround or 360° room wall pass as an individual <span className="font-mono text-emerald-300">.png / .jpg</span> Reference Image Plate for Google Flow Ingredients (Section 2 Universal PDF Builder Code remains 100% frozen)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onSaveProject && (
              <button
                type="button"
                onClick={handleSaveToProject}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0"
              >
                Save Changes to Project
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCopy('combined', activePackage.combinedCopyForChatText)}
              className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-300 whitespace-nowrap shrink-0"
            >
              {copiedPart === 'combined'
                ? 'Copied Brief + Static PDF Code'
                : 'Copy Brief + Static PDF Code'}
            </button>
            <button
              type="button"
              onClick={() => handleCopy('dynamic', activePackage.dynamicPromptHalf)}
              className="rounded-lg border border-[#283856] bg-[#121a2b] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#19243b] hover:text-white whitespace-nowrap shrink-0"
            >
              {copiedPart === 'dynamic' ? 'Copied Brief Only' : 'Copy Brief Only'}
            </button>
            <button
              type="button"
              onClick={() => handleCopy('blender', activePackage.blenderTurnaroundPrompt)}
              className="rounded-lg border border-amber-400/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/20 whitespace-nowrap shrink-0"
            >
              {copiedPart === 'blender'
                ? 'Copied 3D Turnaround'
                : 'Copy Blender + Higgsfield 3D Turnaround Prompt'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#25344f] bg-[#121a2b] px-2.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-[#182338] hover:text-white whitespace-nowrap shrink-0"
            >
              Close
            </button>
          </div>
        </div>

        {/* Compound Environment `relatedTo` Lineage Anchor Banner ("Add to prompt" Reference 1) */}
        {mode === 'scene' && activeSceneLineageNode?.addToPromptLineageDirective && (
          <div
            data-testid="scene-lineage-anchor-banner"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2940] bg-[#0b0f18] px-5 py-2 text-xs text-slate-200"
          >
            <div className="min-w-0">
              <span className="font-mono text-[11px] font-semibold text-sky-300">
                COMPOUND LINEAGE LOCK (ADD TO PROMPT — REFERENCE 1):
              </span>{' '}
              <span className="text-slate-200">
                Attach approved parent anchor{' '}
                <span className="font-mono text-amber-200 break-all">
                  {activeSceneLineageNode.canonicalAnchorPlateFilename}
                </span>{' '}
                ({activeSceneLineageNode.relatedToLocationName}) so wall plaster, oak doorway trim, and lighting stay locked across{' '}
                {activeSceneLineageNode.compoundFamilyName}.
              </span>
            </div>
          </div>
        )}

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1d2940] bg-[#090e18] px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1 rounded-lg border border-[#1f2c44] bg-[#0f1624] p-1">
              <button
                type="button"
                onClick={() => {
                  enrichAbortRef.current?.abort();
                  setIsEnriching(false);
                  setMode('character');
                  setEnrichedOverride(null);
                  setActiveSlot(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'character'
                    ? 'bg-amber-400/15 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Character Sheet + Code
              </button>
              <button
                type="button"
                onClick={() => {
                  enrichAbortRef.current?.abort();
                  setIsEnriching(false);
                  setMode('scene');
                  setEnrichedOverride(null);
                  setActiveSlot(null);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'scene'
                    ? 'bg-amber-400/15 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Scene &amp; 360° Sheet + Code
              </button>
            </div>

            {mode === 'character' ? (
              <>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="text-slate-400">Character:</span>
                  <select
                    aria-label="Select Character for Reference Sheet Prompt"
                    value={charDraft?.mode === 'create' ? '' : selectedCharKey}
                    onChange={(e) => {
                      if (e.target.value) handleSelectExistingCharacter(e.target.value);
                    }}
                    className="max-w-[230px] rounded-lg border border-[#24324c] bg-[#11192a] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                    {charDraft?.mode === 'create' && (
                      <option value="">[Draft] {charDraft.characterName}</option>
                    )}
                    {characterTargets.map((c) => (
                      <option key={c.characterKey} value={c.characterKey}>
                        {c.characterName} ({c.lookCount} {c.lookCount === 1 ? 'look' : 'looks'} ·{' '}
                        {c.sceneCount} scenes)
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={handleCreateNewCharacter}
                  className="rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                >
                  + New Character / Pet Sheet
                </button>
              </>
            ) : (
              <>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="text-slate-400">Scene / Location:</span>
                  <select
                    aria-label="Select Location for Reference Sheet Prompt"
                    value={sceneDraft?.mode === 'create' ? '' : selectedLocKey}
                    onChange={(e) => {
                      if (e.target.value) handleSelectExistingLocation(e.target.value);
                    }}
                    className="max-w-[230px] rounded-lg border border-[#24324c] bg-[#11192a] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                  >
                    {sceneDraft?.mode === 'create' && (
                      <option value="">[Draft] {sceneDraft.locationName}</option>
                    )}
                    {locationTargets.map((l) => (
                      <option key={l.locationKey} value={l.locationKey}>
                        {l.locationName} ({l.plateCount} {l.plateCount === 1 ? 'plate' : 'plates'} ·{' '}
                        {l.sceneCount} scenes)
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={handleCreateNewScene}
                  className="rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0"
                >
                  + New Scene / 360° Room Sheet
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleCloneSelected}
              className="rounded-lg border border-[#283856] bg-[#121a2b] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#19243b] whitespace-nowrap shrink-0"
            >
              Clone From Existing...
            </button>
            <button
              type="button"
              onClick={handleAutoFillFromSelectedScenes}
              className="rounded-lg border border-sky-400/40 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/20 whitespace-nowrap shrink-0"
            >
              Auto-Fill from Selected Scenes
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canUseAiModels && (
              <button
                type="button"
                disabled={isEnriching}
                onClick={handleEnrichDynamicHalf}
                className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-400/20 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isEnriching
                  ? 'Refining Dynamic Brief...'
                  : activePackage.usedGeminiEnrichment
                    ? 'Refined Brief with Gemini'
                    : 'Refine Dynamic Brief with Gemini'}
              </button>
            )}
            <span className="text-xs text-slate-400 tabular-nums">
              {activePackage.sceneNumbers.length} linked scene(s) · Static PDF code locked
            </span>
          </div>
        </div>

        {builderNotice && (
          <div className="border-b border-[#1c283d] bg-[#10192b] px-5 py-1.5 text-xs text-emerald-200">
            {builderNotice}
          </div>
        )}

        {/* Main Split Workspace: Interactive Bubble Builder (Left) + Two-Pane Preview (Right) */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-hidden p-4 lg:grid-cols-12">
          {/* LEFT: Interactive Fill-in-the-Blank Bubble Builder */}
          <div className="flex flex-col gap-3 overflow-y-auto pr-1 lg:col-span-5">
            {/* Portaled Style, 24-Film Discipline & Continuity Cascading Bubbles */}
            <div className="rounded-lg border border-[#22304a] bg-[#0a101b] p-3">
              <CascadingBubbleBar
                scopeLabel={
                  mode === 'character'
                    ? 'Character / Pet Sheet Bubbles'
                    : 'Scene / 360° Sheet Bubbles'
                }
                defaultScope="scene"
                allowScopeSwitch={false}
                compact
                bubbles={
                  mode === 'character' && charDraft
                    ? charDraft.promptBubbles ??
                      buildBaselineBubblesForCharacterDraft(project, charDraft)
                    : sceneDraft
                      ? sceneDraft.promptBubbles ??
                        buildBaselineBubblesForSceneDraft(project, sceneDraft)
                      : []
                }
                hasArtistEdits={
                  mode === 'character'
                    ? Boolean(charDraft?.hasBubbleEdits)
                    : Boolean(sceneDraft?.hasBubbleEdits)
                }
                customPresets={project.customBubblePresets ?? []}
                projectTitle={project.projectTitle}
                sceneContext={activePackage.targetTitle}
                aiModelsEnabled={aiModelsEnabled}
                onAddOrUpdateBubble={(bubble) => handleUpsertDraftBubble(bubble)}
                onDeleteBubble={(bubbleId) => handleDeleteDraftBubble(bubbleId)}
                onSavePreset={(preset) => {
                  onSaveBubblePreset?.(preset);
                  setBuilderNotice(
                    `Saved "${preset.customTitle ?? preset.label}" to Project Custom Bubble Presets.`,
                  );
                }}
                onResetToAutoBubbles={handleResetDraftBubblesToAuto}
              />
            </div>

            {mode === 'character' && charDraft && (
              <>
                {/* WHO Section */}
                <div
                  ref={(el) => {
                    sectionRefs.current.who = el;
                  }}
                  className="space-y-2.5 rounded-lg border border-[#22304a] bg-[#0a101b] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-300">
                      Who — Subject Identity &amp; Quick Seed
                    </span>
                    <div className="flex items-center gap-1 rounded-md border border-[#1f2c44] bg-[#0f1624] p-0.5">
                      {(
                        [
                          ['human', 'Human Cast'],
                          ['animal', 'Animal / Pet'],
                          ['prop', 'Creature / Prop'],
                        ] as const
                      ).map(([typeId, label]) => (
                        <button
                          key={typeId}
                          type="button"
                          onClick={() => handleSubjectTypeChange(typeId)}
                          className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                            charDraft.subjectType === typeId
                              ? 'bg-amber-400/20 text-amber-200'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">Name</span>
                      <input
                        type="text"
                        value={charDraft.characterName}
                        onChange={(e) => {
                          const name = e.target.value;
                          mutateCharDraft((prev) => ({
                            ...prev,
                            characterName: name,
                            handle:
                              prev.mode === 'create'
                                ? sanitizePascalHandle(name, 'Custom_Asset_01')
                                : prev.handle,
                            looks:
                              prev.mode === 'create'
                                ? prev.looks.map((l) => ({
                                    ...l,
                                    label: l.label.startsWith(`${prev.characterName} —`)
                                      ? `${name} —${l.label.slice(prev.characterName.length + 2)}`
                                      : l.label,
                                  }))
                                : prev.looks,
                          }));
                        }}
                        className="mt-1 w-full rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">@Handle</span>
                      <input
                        type="text"
                        value={charDraft.handle}
                        onChange={(e) =>
                          mutateCharDraft((prev) => ({ ...prev, handle: e.target.value as `@${string}` }))
                        }
                        onBlur={(e) =>
                          mutateCharDraft((prev) => ({
                            ...prev,
                            handle: sanitizePascalHandle(e.target.value || prev.characterName),
                          }))
                        }
                        className="mt-1 w-full rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 font-mono text-xs text-amber-200 focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="block text-[11px] text-slate-300">
                    <span className="text-slate-400">Identity Role Summary</span>
                    <input
                      type="text"
                      value={charDraft.identitySummary}
                      onChange={(e) =>
                        mutateCharDraft((prev) => ({ ...prev, identitySummary: e.target.value }))
                      }
                      className="mt-1 w-full rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                    />
                  </label>

                  {/* Seed Bar */}
                  <div className="space-y-1.5 rounded-md border border-[#1d2b44] bg-[#0d1422] p-2.5">
                    <label className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">
                        Director Seed Idea (fills coat markings, sheets, night look &amp; props):
                      </span>
                      <textarea
                        rows={2}
                        value={charDraft.seedNote}
                        onChange={(e) =>
                          mutateCharDraft((prev) => ({ ...prev, seedNote: e.target.value }))
                        }
                        placeholder="e.g. Calico cat with mismatched amber & green eyes, red collar with tiny brass bell, kitchen milk saucer, night hallway watch..."
                        className="mt-1 w-full rounded-md border border-[#24334f] bg-[#090e18] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isAutoFilling}
                      onClick={handleAutoFillFromSeed}
                      className="rounded-md border border-amber-400/45 bg-amber-400/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/25 disabled:opacity-50"
                    >
                      {isAutoFilling
                        ? 'Auto-Filling Prompt Bubbles...'
                        : canUseAiModels
                          ? 'Auto-Fill Bubbles with Gemini'
                          : 'Auto-Fill Bubbles'}
                    </button>
                  </div>
                </div>

                {/* WHEN & WHERE Scene Picker */}
                <div
                  ref={(el) => {
                    sectionRefs.current.when_where = el;
                  }}
                >
                  <SceneRangeBubblePicker
                    scenes={project.scenes}
                    selectedScenes={charDraft.sceneNumbers}
                    activeSceneNumber={activeSceneNumber}
                    eras={charDraft.eras}
                    timesOfDay={charDraft.timesOfDay}
                    locationAnchors={charDraft.locationAnchors}
                    onAddScenes={(nums) =>
                      mutateCharDraft((prev) => addSceneBubblesToCharacterDraft(project, prev, nums))
                    }
                    onRemoveScenes={(nums) =>
                      mutateCharDraft((prev) =>
                        removeSceneBubblesFromCharacterDraft(project, prev, nums),
                      )
                    }
                    onReplaceScenes={(nums) =>
                      mutateCharDraft((prev) => recalculateCharacterDraftFromScenes(project, prev, nums))
                    }
                  />
                </div>

                {/* WHAT / Looks & Archetypes */}
                <div
                  ref={(el) => {
                    sectionRefs.current.looks = el;
                  }}
                  className="space-y-2.5 rounded-lg border border-[#22304a] bg-[#0a101b] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-300">
                      What — Looks &amp; Sheet Archetypes ({charDraft.looks.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAddLook(false)}
                        className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                      >
                        + Add Look
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddLook(true)}
                        className="rounded-md border border-indigo-400/40 bg-indigo-500/15 px-2 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/25"
                      >
                        + Duplicate Look for Night Lighting
                      </button>
                    </div>
                  </div>

                  {charDraft.looks.map((look, idx) => {
                    const exprPool =
                      charDraft.subjectType === 'animal'
                        ? ANIMAL_EXPRESSION_SUGGESTIONS
                        : HUMAN_EXPRESSION_SUGGESTIONS;
                    const negPool =
                      charDraft.subjectType === 'animal'
                        ? ANIMAL_NEGATIVE_LOCK_SUGGESTIONS
                        : HUMAN_NEGATIVE_LOCK_SUGGESTIONS;
                    const activeNegs = look.negativeSurfaceLock
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);

                    return (
                      <div
                        key={look.lookId + idx}
                        className="space-y-2 rounded-lg border border-[#1d2a42] bg-[#0e1523] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-emerald-200">
                            Look {idx + 1}: {look.handle}
                          </span>
                          {charDraft.looks.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                mutateCharDraft((prev) => ({
                                  ...prev,
                                  looks: prev.looks.filter((_, i) => i !== idx),
                                }))
                              }
                              className="rounded px-2 py-0.5 text-[11px] text-rose-300 hover:bg-rose-500/15"
                            >
                              Remove Look {idx + 1}
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <label className="block text-[11px] text-slate-300">
                            <span className="text-slate-400">Look Label</span>
                            <input
                              type="text"
                              value={look.label}
                              onChange={(e) =>
                                mutateCharDraft((prev) => ({
                                  ...prev,
                                  looks: prev.looks.map((l, i) =>
                                    i === idx ? { ...l, label: e.target.value } : l,
                                  ),
                                }))
                              }
                              className="mt-0.5 w-full rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                            />
                          </label>
                          <label className="block text-[11px] text-slate-300">
                            <span className="text-slate-400">Sheet Handle (@)</span>
                            <input
                              type="text"
                              value={look.handle}
                              onChange={(e) =>
                                mutateCharDraft((prev) => ({
                                  ...prev,
                                  looks: prev.looks.map((l, i) =>
                                    i === idx
                                      ? { ...l, handle: e.target.value as `@${string}` }
                                      : l,
                                  ),
                                }))
                              }
                              className="mt-0.5 w-full rounded border border-[#24334f] bg-[#090e18] px-2 py-1 font-mono text-xs text-emerald-200 focus:border-emerald-400 focus:outline-none"
                            />
                          </label>
                        </div>

                        {/* Archetype Bubble Toggles */}
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-400">Layout Archetype:</span>
                          <div className="flex flex-wrap gap-1">
                            {ARCHETYPE_OPTIONS.filter(
                              (opt) => !(charDraft.subjectType === 'animal' && opt.humanOnly),
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  mutateCharDraft((prev) => ({
                                    ...prev,
                                    looks: prev.looks.map((l, i) =>
                                      i === idx
                                        ? {
                                            ...l,
                                            archetype: opt.id,
                                            isNocturnalCounterpart:
                                              opt.id === 'nocturnal_closeup_study'
                                                ? true
                                                : l.isNocturnalCounterpart,
                                          }
                                        : l,
                                    ),
                                  }))
                                }
                                className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                  look.archetype === opt.id
                                    ? 'border-emerald-400/50 bg-emerald-400/20 text-emerald-200'
                                    : 'border-[#25344f] bg-[#0a101b] text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <label className="block text-[11px] text-slate-300">
                          <span className="text-slate-400">
                            {charDraft.subjectType === 'animal'
                              ? 'Coat Markings, Silhouette & Eyes'
                              : 'Wardrobe & Visual Proportions'}
                          </span>
                          <textarea
                            rows={2}
                            value={look.visualDescriptor}
                            onChange={(e) =>
                              mutateCharDraft((prev) => ({
                                ...prev,
                                looks: prev.looks.map((l, i) =>
                                  i === idx ? { ...l, visualDescriptor: e.target.value } : l,
                                ),
                              }))
                            }
                            className="mt-0.5 w-full rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
                          />
                        </label>

                        {/* Expressions Chips */}
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-400">
                            Expression / Pose Bubbles:
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {Array.from(new Set([...look.expressions, ...exprPool])).map((expr) => {
                              const active = look.expressions.includes(expr);
                              return (
                                <button
                                  key={expr}
                                  type="button"
                                  onClick={() =>
                                    mutateCharDraft((prev) => ({
                                      ...prev,
                                      looks: prev.looks.map((l, i) =>
                                        i === idx
                                          ? {
                                              ...l,
                                              expressions: active
                                                ? l.expressions.filter((e) => e !== expr)
                                                : [...l.expressions, expr],
                                            }
                                          : l,
                                      ),
                                    }))
                                  }
                                  className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                                    active
                                      ? 'border border-amber-400/50 bg-amber-400/15 text-amber-200'
                                      : 'border border-[#23324c] bg-[#090e18] text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {active ? `✓ ${expr}` : `+ ${expr}`}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-1 pt-0.5">
                            <input
                              type="text"
                              aria-label={`Add expression for Look ${idx + 1}`}
                              value={newExprByLook[idx] ?? ''}
                              onChange={(e) =>
                                setNewExprByLook((prev) => ({ ...prev, [idx]: e.target.value }))
                              }
                              placeholder="Custom expression..."
                              className="flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100 focus:border-amber-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const txt = (newExprByLook[idx] ?? '').trim();
                                if (!txt) return;
                                mutateCharDraft((prev) => ({
                                  ...prev,
                                  looks: prev.looks.map((l, i) =>
                                    i === idx && !l.expressions.includes(txt)
                                      ? { ...l, expressions: [...l.expressions, txt] }
                                      : l,
                                  ),
                                }));
                                setNewExprByLook((prev) => ({ ...prev, [idx]: '' }));
                              }}
                              className="rounded border border-[#2a3b5c] bg-[#121b2d] px-2 py-1 text-[11px] text-slate-200 hover:text-white"
                            >
                              + Add
                            </button>
                          </div>
                        </div>

                        {/* Negative Surface Lock Chips */}
                        <div className="space-y-1">
                          <span className="text-[11px] text-slate-400">
                            Negative Surface Locks:
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {Array.from(new Set([...activeNegs, ...negPool])).map((neg) => {
                              const active = activeNegs.some(
                                (n) => n.toLowerCase() === neg.toLowerCase(),
                              );
                              return (
                                <button
                                  key={neg}
                                  type="button"
                                  onClick={() => handleToggleNegativeChip(idx, neg)}
                                  className={`rounded px-2 py-0.5 text-[11px] transition-colors ${
                                    active
                                      ? 'border border-rose-400/45 bg-rose-500/15 text-rose-200'
                                      : 'border border-[#23324c] bg-[#090e18] text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {active ? `× ${neg}` : `+ ${neg}`}
                                </button>
                              );
                            })}
                          </div>
                          <div className="flex items-center gap-1 pt-0.5">
                            <input
                              type="text"
                              aria-label={`Add negative lock for Look ${idx + 1}`}
                              value={newNegLockByLook[idx] ?? ''}
                              onChange={(e) =>
                                setNewNegLockByLook((prev) => ({ ...prev, [idx]: e.target.value }))
                              }
                              placeholder="Custom negative surface lock..."
                              className="flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100 focus:border-rose-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const txt = (newNegLockByLook[idx] ?? '').trim();
                                if (!txt) return;
                                handleToggleNegativeChip(idx, txt);
                                setNewNegLockByLook((prev) => ({ ...prev, [idx]: '' }));
                              }}
                              className="rounded border border-[#2a3b5c] bg-[#121b2d] px-2 py-1 text-[11px] text-slate-200 hover:text-white"
                            >
                              + Lock
                            </button>
                          </div>
                        </div>

                        {/* Look-specific scenes */}
                        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#182236] pt-1.5 text-[11px]">
                          <span className="text-slate-400">Look Scenes:</span>
                          <input
                            type="text"
                            aria-label={`Scenes for Look ${idx + 1}`}
                            value={
                              lookScenesDraft[idx] ?? compressSceneRanges(look.sceneNumbers)
                            }
                            onChange={(e) =>
                              setLookScenesDraft((prev) => ({ ...prev, [idx]: e.target.value }))
                            }
                            onBlur={(e) => {
                              const parsed = parseFlexibleSceneRangeInput(
                                e.target.value,
                                project.scenes.length,
                              );
                              if (parsed.length > 0 || e.target.value.trim() === '') {
                                mutateCharDraft((prev) => ({
                                  ...prev,
                                  looks: prev.looks.map((l, i) =>
                                    i === idx ? { ...l, sceneNumbers: parsed } : l,
                                  ),
                                }));
                              }
                              setLookScenesDraft((prev) => {
                                const next = { ...prev };
                                delete next[idx];
                                return next;
                              });
                            }}
                            className="flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-0.5 text-[11px] text-slate-200 focus:border-emerald-400 focus:outline-none"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {mode === 'scene' && sceneDraft && (
              <>
                {/* WHERE / Location Identity & Seed */}
                <div
                  ref={(el) => {
                    sectionRefs.current.who = el;
                  }}
                  className="space-y-2.5 rounded-lg border border-[#22304a] bg-[#0a101b] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-amber-300">
                      Where — Set Identity &amp; Lighting Mood
                    </span>
                    <div className="flex items-center gap-1 rounded-md border border-[#1f2c44] bg-[#0f1624] p-0.5">
                      {(['INT.', 'EXT.', 'INT./EXT.'] as const).map((ie) => (
                        <button
                          key={ie}
                          type="button"
                          onClick={() => mutateSceneDraft((prev) => ({ ...prev, intExt: ie }))}
                          className={`rounded px-2 py-1 text-[11px] font-medium ${
                            sceneDraft.intExt === ie
                              ? 'bg-amber-400/20 text-amber-200'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {ie}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">Location / Set Name</span>
                      <input
                        type="text"
                        value={sceneDraft.locationName}
                        onChange={(e) => {
                          const val = e.target.value;
                          mutateSceneDraft((prev) => ({
                            ...prev,
                            locationName: val,
                            handle:
                              prev.mode === 'create'
                                ? sanitizePascalHandle(val, 'Loc_Custom_01')
                                : prev.handle,
                          }));
                        }}
                        className="mt-1 w-full rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">Primary Plate @Handle</span>
                      <input
                        type="text"
                        value={sceneDraft.handle}
                        onChange={(e) =>
                          mutateSceneDraft((prev) => ({
                            ...prev,
                            handle: e.target.value as `@${string}`,
                          }))
                        }
                        onBlur={(e) =>
                          mutateSceneDraft((prev) => ({
                            ...prev,
                            handle: sanitizePascalHandle(e.target.value || prev.locationName),
                          }))
                        }
                        className="mt-1 w-full rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 font-mono text-xs text-amber-200 focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="block text-[11px] text-slate-300">
                    <span className="text-slate-400">Architectural &amp; Lighting Notes</span>
                    <textarea
                      rows={2}
                      value={sceneDraft.architecturalLightingNotes}
                      onChange={(e) =>
                        mutateSceneDraft((prev) => ({
                          ...prev,
                          architecturalLightingNotes: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">Foreground Anchor</span>
                      <input
                        type="text"
                        value={sceneDraft.foregroundAnchor}
                        onChange={(e) =>
                          mutateSceneDraft((prev) => ({ ...prev, foregroundAnchor: e.target.value }))
                        }
                        className="mt-1 w-full rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">Background Anchor</span>
                      <input
                        type="text"
                        value={sceneDraft.backgroundAnchor}
                        onChange={(e) =>
                          mutateSceneDraft((prev) => ({ ...prev, backgroundAnchor: e.target.value }))
                        }
                        className="mt-1 w-full rounded-md border border-[#24334f] bg-[#0e1524] px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                  </div>

                  {/* Scene Seed Auto-Fill */}
                  <div className="space-y-1.5 rounded-md border border-[#1d2b44] bg-[#0d1422] p-2.5">
                    <label className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">
                        Set &amp; Lighting Seed Note:
                      </span>
                      <textarea
                        rows={2}
                        value={sceneDraft.seedNote}
                        onChange={(e) =>
                          mutateSceneDraft((prev) => ({ ...prev, seedNote: e.target.value }))
                        }
                        placeholder="e.g. Sun-warmed ceramic patio with terracotta pots, wrought-iron gate North, kitchen window East..."
                        className="mt-1 w-full rounded-md border border-[#24334f] bg-[#090e18] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isAutoFilling}
                      onClick={handleAutoFillFromSeed}
                      className="rounded-md border border-amber-400/45 bg-amber-400/15 px-3 py-1.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/25 disabled:opacity-50"
                    >
                      {isAutoFilling
                        ? 'Auto-Filling Set Bubbles...'
                        : canUseAiModels
                          ? 'Auto-Fill Bubbles with Gemini'
                          : 'Auto-Fill Bubbles'}
                    </button>
                  </div>
                </div>

                {/* WHEN & WHERE Scene Picker */}
                <div
                  ref={(el) => {
                    sectionRefs.current.when_where = el;
                  }}
                  className="space-y-2"
                >
                  <SceneRangeBubblePicker
                    scenes={project.scenes}
                    selectedScenes={sceneDraft.sceneNumbers}
                    activeSceneNumber={activeSceneNumber}
                    eras={sceneDraft.eras}
                    timesOfDay={sceneDraft.timesOfDay}
                    onAddScenes={(nums) =>
                      mutateSceneDraft((prev) => addSceneBubblesToSceneDraft(project, prev, nums))
                    }
                    onRemoveScenes={(nums) =>
                      mutateSceneDraft((prev) => removeSceneBubblesFromSceneDraft(project, prev, nums))
                    }
                    onReplaceScenes={(nums) =>
                      mutateSceneDraft((prev) => recalculateSceneDraftFromScenes(project, prev, nums))
                    }
                  />
                  <label className="flex items-center gap-2 rounded-md border border-[#1f2c44] bg-[#0b1220] px-3 py-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(sceneDraft.assignAsPrimaryLocation)}
                      onChange={(e) =>
                        mutateSceneDraft((prev) => ({
                          ...prev,
                          assignAsPrimaryLocation: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded border-slate-500 bg-[#090e18] text-amber-400"
                    />
                    <span>Assign this Set as Primary Location for selected scenes (otherwise attaches as cutaway/360° plate)</span>
                  </label>
                </div>

                {/* 360° 4-Wall Architecture & Wall Art Bindings */}
                <div
                  ref={(el) => {
                    sectionRefs.current.walls360 = el;
                  }}
                  className="space-y-2.5 rounded-lg border border-[#22304a] bg-[#0a101b] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-cyan-300">
                      360° 4-Wall Geography &amp; Wall Art Bindings
                    </span>
                    <div className="flex items-center gap-3 text-[11px] text-slate-300">
                      <label className="flex items-center gap-1">
                        <span>Doors:</span>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          value={sceneDraft.room360Walls.doorCount}
                          onChange={(e) =>
                            mutateSceneDraft((prev) => ({
                              ...prev,
                              room360Walls: {
                                ...prev.room360Walls,
                                doorCount: Math.max(0, Number(e.target.value) || 0),
                              },
                            }))
                          }
                          className="w-12 rounded border border-[#24334f] bg-[#090e18] px-1.5 py-0.5 text-center text-xs"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        <span>Windows:</span>
                        <input
                          type="number"
                          min={0}
                          max={12}
                          value={sceneDraft.room360Walls.windowCount}
                          onChange={(e) =>
                            mutateSceneDraft((prev) => ({
                              ...prev,
                              room360Walls: {
                                ...prev.room360Walls,
                                windowCount: Math.max(0, Number(e.target.value) || 0),
                              },
                            }))
                          }
                          className="w-12 rounded border border-[#24334f] bg-[#090e18] px-1.5 py-0.5 text-center text-xs"
                        />
                      </label>
                    </div>
                  </div>

                  {(
                    [
                      ['north0', 'North Wall (0°)'],
                      ['east90', 'East Wall (90°)'],
                      ['south180', 'South Wall (180°)'],
                      ['west270', 'West Wall (270°)'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="block text-[11px] text-slate-300">
                      <span className="text-slate-400">{label}</span>
                      <input
                        type="text"
                        value={sceneDraft.room360Walls[field]}
                        onChange={(e) =>
                          mutateSceneDraft((prev) => ({
                            ...prev,
                            room360Walls: {
                              ...prev.room360Walls,
                              [field]: e.target.value,
                            },
                          }))
                        }
                        className="mt-0.5 w-full rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                      />
                    </label>
                  ))}

                  {/* Wall Art Bindings */}
                  <div
                    ref={(el) => {
                      sectionRefs.current.wall_art = el;
                    }}
                    className="space-y-1.5 border-t border-[#182236] pt-2"
                  >
                    <span className="text-[11px] font-medium text-cyan-200">
                      Bind Framed Art / Portrait onto Wall:
                    </span>
                    {sceneDraft.wallArtBindings.map((w) => (
                      <div
                        key={`${w.artId}-${w.boundWall}`}
                        className="flex items-center justify-between gap-2 rounded border border-[#1f2e48] bg-[#0e1523] px-2.5 py-1 text-[11px]"
                      >
                        <span className="truncate text-slate-200">
                          <strong className="text-cyan-300">{w.boundWall}</strong> · {w.handle} —{' '}
                          {w.label}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            mutateSceneDraft((prev) => ({
                              ...prev,
                              wallArtBindings: prev.wallArtBindings.filter(
                                (item) => item.artId !== w.artId,
                              ),
                            }))
                          }
                          className="text-rose-300 hover:text-rose-200 shrink-0"
                        >
                          Unbind
                        </button>
                      </div>
                    ))}
                    {wallArtCandidates.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label="Choose wall art asset to bind"
                          value={selectedWallArtHandle}
                          onChange={(e) => setSelectedWallArtHandle(e.target.value)}
                          className="min-w-[140px] flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                        >
                          {wallArtCandidates.map((c) => (
                            <option key={c.handle} value={c.handle}>
                              {c.handle} — {c.label}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label="Choose wall direction"
                          value={selectedWallDirection}
                          onChange={(e) =>
                            setSelectedWallDirection(e.target.value as BubbleWallDirection)
                          }
                          className="rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                        >
                          {WALL_DIRECTIONS.map((dir) => (
                            <option key={dir} value={dir}>
                              {dir}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleBindWallArt}
                          className="rounded border border-cyan-400/45 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25 whitespace-nowrap shrink-0"
                        >
                          + Bind Wall Art
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Chair-Free POV Sightlines */}
                  <div
                    ref={(el) => {
                      sectionRefs.current.pov = el;
                    }}
                    className="space-y-1.5 border-t border-[#182236] pt-2"
                  >
                    <span className="text-[11px] font-medium text-cyan-200">
                      Chair-Free Eyeline POV Plates ({sceneDraft.chairFreePovNotes.length}):
                    </span>
                    {sceneDraft.chairFreePovNotes.map((note, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={note}
                          onChange={(e) =>
                            mutateSceneDraft((prev) => ({
                              ...prev,
                              chairFreePovNotes: prev.chairFreePovNotes.map((n, i) =>
                                i === idx ? e.target.value : n,
                              ),
                            }))
                          }
                          className="flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            mutateSceneDraft((prev) => ({
                              ...prev,
                              chairFreePovNotes: prev.chairFreePovNotes.filter((_, i) => i !== idx),
                            }))
                          }
                          className="rounded px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={newPovText}
                        onChange={(e) => setNewPovText(e.target.value)}
                        placeholder="Add chair-free POV sightline..."
                        className="flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const txt = newPovText.trim();
                          if (!txt) return;
                          mutateSceneDraft((prev) => ({
                            ...prev,
                            chairFreePovNotes: [...prev.chairFreePovNotes, txt],
                          }));
                          setNewPovText('');
                        }}
                        className="rounded border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/25"
                      >
                        + Add POV
                      </button>
                    </div>
                  </div>

                  {/* Room Cutaway Plates */}
                  <div className="space-y-1.5 border-t border-[#182236] pt-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-cyan-200">
                        Room Plates ({sceneDraft.roomPlates.length})
                      </span>
                      <button
                        type="button"
                        onClick={handleAddRoomPlate}
                        className="rounded border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 text-[11px] text-cyan-200 hover:bg-cyan-500/25"
                      >
                        + Add Room Plate
                      </button>
                    </div>
                    {sceneDraft.roomPlates.map((plate, idx) => (
                      <div
                        key={plate.refId + idx}
                        className="space-y-1 rounded border border-[#1f2e48] bg-[#0e1523] p-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-cyan-200">{plate.handle}</span>
                          {sceneDraft.roomPlates.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                mutateSceneDraft((prev) => ({
                                  ...prev,
                                  roomPlates: prev.roomPlates.filter((_, i) => i !== idx),
                                }))
                              }
                              className="text-rose-300 hover:text-rose-200"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={plate.label}
                          onChange={(e) =>
                            mutateSceneDraft((prev) => ({
                              ...prev,
                              roomPlates: prev.roomPlates.map((p, i) =>
                                i === idx ? { ...p, label: e.target.value } : p,
                              ),
                            }))
                          }
                          className="w-full rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* OBJECTS / PROPS Section (Shared Pattern for Both Modes) */}
            <div
              ref={(el) => {
                sectionRefs.current.objects = el;
              }}
              className="space-y-2.5 rounded-lg border border-[#22304a] bg-[#0a101b] p-3"
            >
              <span className="text-xs font-semibold text-violet-300">
                Objects &amp; #FAF5E8 Props (
                {mode === 'character'
                  ? charDraft?.bundledProps.length ?? 0
                  : sceneDraft?.isolatedProps.length ?? 0}
                )
              </span>

              {(mode === 'character'
                ? charDraft?.bundledProps ?? []
                : sceneDraft?.isolatedProps ?? []
              ).map((prop, idx) => (
                <div
                  key={`${prop.refId}-${idx}`}
                  className="space-y-1 rounded border border-[#1f2c44] bg-[#0e1523] p-2 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-violet-200">
                      {prop.label}{' '}
                      <span className="font-mono text-slate-400">({prop.handle})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (mode === 'character') {
                          mutateCharDraft((prev) => ({
                            ...prev,
                            bundledProps: prev.bundledProps.filter((_, i) => i !== idx),
                          }));
                        } else {
                          mutateSceneDraft((prev) => ({
                            ...prev,
                            isolatedProps: prev.isolatedProps.filter((_, i) => i !== idx),
                          }));
                        }
                      }}
                      className="text-rose-300 hover:text-rose-200"
                    >
                      Remove
                    </button>
                  </div>
                  <input
                    type="text"
                    aria-label={`Prop ${idx + 1} visual description`}
                    value={prop.visualDescriptor}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (mode === 'character') {
                        mutateCharDraft((prev) => ({
                          ...prev,
                          bundledProps: prev.bundledProps.map((p, i) =>
                            i === idx ? { ...p, visualDescriptor: val } : p,
                          ),
                        }));
                      } else {
                        mutateSceneDraft((prev) => ({
                          ...prev,
                          isolatedProps: prev.isolatedProps.map((p, i) =>
                            i === idx ? { ...p, visualDescriptor: val } : p,
                          ),
                        }));
                      }
                    }}
                    className="w-full rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-200"
                  />
                </div>
              ))}

              {/* + Other / Custom Prop... & Inline Editor */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomPropExpanded(true);
                    window.requestAnimationFrame(() => customPropLabelInputRef.current?.focus());
                  }}
                  className="rounded border border-violet-400/45 bg-violet-500/15 px-2.5 py-1 text-[11px] font-semibold text-violet-200 hover:bg-violet-500/25 whitespace-nowrap shrink-0"
                >
                  + Other / Custom Prop…
                </button>
              </div>

              {(isCustomPropExpanded || newPropLabel.length > 0 || newPropDesc.length > 0) && (
                <div className="space-y-1.5 rounded border border-[#1b273d] bg-[#0d1422] p-2">
                  <div className="flex flex-wrap gap-1.5">
                    <input
                      ref={customPropLabelInputRef}
                      type="text"
                      aria-label="New prop label"
                      value={newPropLabel}
                      onChange={(e) => setNewPropLabel(e.target.value)}
                      placeholder="New prop name (e.g. Chipped Milk Saucer)"
                      className="min-w-[140px] flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        handleAddInlineProp();
                        setIsCustomPropExpanded(false);
                      }}
                      className="rounded border border-violet-400/45 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/25 whitespace-nowrap shrink-0"
                    >
                      + Add Prop
                    </button>
                  </div>
                  <input
                    type="text"
                    aria-label="New prop visual notes"
                    value={newPropDesc}
                    onChange={(e) => setNewPropDesc(e.target.value)}
                    placeholder="Optional visual notes (#FAF5E8 surface, wear, color)..."
                    className="w-full rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                  />
                </div>
              )}

              {/* + Import Existing Prop From Any Scene */}
              {allPropCandidates.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <select
                    aria-label="Import existing prop from any scene"
                    value={importPropHandle}
                    onChange={(e) => setImportPropHandle(e.target.value)}
                    className="min-w-[140px] flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                  >
                    {allPropCandidates.map((c) => (
                      <option key={c.handle} value={c.handle}>
                        {c.handle} — {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleImportExistingProp}
                    className="rounded border border-violet-400/40 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/20 whitespace-nowrap shrink-0"
                  >
                    + Import Prop From Any Scene
                  </button>
                </div>
              )}
            </div>

            {/* WHY Story Role Bubbles */}
            <div
              ref={(el) => {
                sectionRefs.current.why = el;
              }}
              className="space-y-2 rounded-lg border border-[#22304a] bg-[#0a101b] p-3"
            >
              <span className="text-xs font-semibold text-rose-300">
                Why — Narrative &amp; Visual Purpose
              </span>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...whyPresets, ...activeWhyRoles])).map((role) => {
                  const selected = activeWhyRoles.includes(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => toggleWhyRole(role)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        selected
                          ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                          : 'border-[#25344f] bg-[#0e1524] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {selected ? `✓ ${role}` : `+ ${role}`}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="Add custom story role"
                  value={customWhyText}
                  onChange={(e) => setCustomWhyText(e.target.value)}
                  placeholder="Custom story role..."
                  className="flex-1 rounded border border-[#24334f] bg-[#090e18] px-2 py-1 text-[11px] text-slate-100"
                />
                <button
                  type="button"
                  onClick={addCustomWhyRole}
                  className="rounded border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/25"
                >
                  + Add Role
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: Two-Pane Live Compiled Prompt & Immutable Frozen Static PDF Code */}
          <div className="grid grid-cols-1 gap-4 overflow-hidden lg:col-span-7 lg:grid-rows-2">
            {/* Pane 1: Interactive Fill-in-the-Blank Prompt Preview / Raw Markdown */}
            <div className="flex flex-col overflow-hidden rounded-lg border border-[#1e2b44] bg-[#090d16]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1b273d] px-4 py-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-200">
                    1. Dynamic Screenplay Brief ({activePackage.targetTitle})
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Click any colored fill-in-the-blank bubble below to edit inline
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex rounded border border-[#24334f] bg-[#0d1422] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPane1View('slots')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        pane1View === 'slots'
                          ? 'bg-amber-400/20 text-amber-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Interactive Slots
                    </button>
                    <button
                      type="button"
                      onClick={() => setPane1View('raw')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        pane1View === 'raw'
                          ? 'bg-amber-400/20 text-amber-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Raw Markdown
                    </button>
                    <button
                      type="button"
                      onClick={() => setPane1View('blender')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        pane1View === 'blender'
                          ? 'bg-amber-400/20 text-amber-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      3D Turnaround
                    </button>
                  </div>
                </div>
              </div>

              {/* Inline Slot Quick-Edit Bar */}
              {activeSlot && pane1View === 'slots' && !activePackage.usedGeminiEnrichment && (
                <div className="flex flex-wrap items-center gap-2 border-b border-[#1d2b44] bg-[#101829] px-4 py-2 text-xs">
                  <span className="font-semibold text-amber-300">{activeSlot.label}:</span>
                  {activeSlot.editableKind ? (
                    <>
                      <input
                        type="text"
                        aria-label={`Inline edit ${activeSlot.label}`}
                        value={slotEditValue}
                        onChange={(e) => setSlotEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleApplyInlineSlotEdit();
                          }
                        }}
                        className="min-w-[180px] flex-1 rounded border border-amber-400/50 bg-[#090d16] px-2.5 py-1 text-xs text-slate-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyInlineSlotEdit}
                        className="rounded bg-amber-400 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                      >
                        Apply
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-300">
                      Auto-computed from linked scenes ({activeSlot.value})
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveSlot(null)}
                    className="rounded border border-[#2b3b5a] px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                  >
                    Done
                  </button>
                </div>
              )}

              {pane1View === 'blender' ? (
                <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-amber-100 whitespace-pre-wrap">
                  {activePackage.blenderTurnaroundPrompt}
                </pre>
              ) : pane1View === 'slots' &&
              activePackage.previewLines &&
              !activePackage.usedGeminiEnrichment ? (
                <div className="flex-1 overflow-auto p-3.5 font-mono text-xs leading-relaxed text-slate-200 space-y-1">
                  {activePackage.previewLines.map((line) => (
                    <div key={line.id} className="min-h-[1.1rem] whitespace-pre-wrap break-words">
                      {line.segments.map((seg, i) =>
                        seg.kind === 'text' ? (
                          <span key={i}>{seg.text}</span>
                        ) : (
                          <button
                            key={`${line.id}-${seg.slot.slotId}-${i}`}
                            type="button"
                            onClick={() => handleSelectInlineSlot(seg.slot)}
                            title={`Edit ${seg.slot.label}`}
                            className={`mx-0.5 inline rounded border px-1.5 py-0.5 text-left font-mono text-[11px] transition-colors ${slotColorClass(seg.slot.category)}`}
                          >
                            {seg.slot.value}
                          </button>
                        ),
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200 whitespace-pre-wrap">
                  {activePackage.dynamicPromptHalf}
                </pre>
              )}
            </div>

            {/* Pane 2: 100% Static Frozen PDF Builder Code + 16:9 Flow Master PNG Pillow Stitcher */}
            <div className="flex flex-col overflow-hidden rounded-lg border border-[#1e2b44] bg-[#090d16]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1b273d] px-4 py-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-200">
                    {pane2View === 'pdf'
                      ? '2. Frozen Static Universal PDF Builder Code'
                      : '2B. 16:9 Pure-Artwork Flow Master PNG Stitcher (Pillow)'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {pane2View === 'pdf'
                      ? '100% immutable constant · Letter Landscape · 114mm #FAF5E8 frame · Page-1 Index'
                      : '3840x2160 (16:9) · #FAF5E8 rgb(250,245,232) · 32px gutters · < 10 MB · Day/Night separated'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex rounded border border-[#24334f] bg-[#0d1422] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPane2View('pdf')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        pane2View === 'pdf'
                          ? 'bg-emerald-400/20 text-emerald-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Frozen PDF Code
                    </button>
                    <button
                      type="button"
                      onClick={() => setPane2View('pillow')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        pane2View === 'pillow'
                          ? 'bg-emerald-400/20 text-emerald-200'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      16:9 Master PNG Code
                    </button>
                  </div>
                  {pane2View === 'pdf' ? (
                    <button
                      type="button"
                      onClick={() => handleCopy('static', activePackage.staticPdfCodeHalf)}
                      className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                    >
                      {copiedPart === 'static' ? 'Copied Static Code' : 'Copy PDF Code'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleCopy('pillow', activePackage.flowMasterPillowCode)}
                      className="rounded-md border border-[#263552] bg-[#121a2b] px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap shrink-0"
                    >
                      {copiedPart === 'pillow' ? 'Copied 16:9 Stitcher' : 'Copy 16:9 PNG Code'}
                    </button>
                  )}
                </div>
              </div>
              <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-emerald-200/90 whitespace-pre">
                {pane2View === 'pdf'
                  ? activePackage.staticPdfCodeHalf
                  : activePackage.flowMasterPillowCode}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
