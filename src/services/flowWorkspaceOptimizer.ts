// SPDX-License-Identifier: Apache-2.0
/**
 * Pure, deterministic, offline Native Google Flow Workspace Optimizer (`Pure, no I/O`).
 *
 * Derives 100% copy-ready setup assets for Google Flow's native Workspace UI from any `ProjectPack`:
 * 1. Tab 1 (`Agent Settings & Memory`): Credit-safe Flow Agent Defaults + 3 dynamic `Memory` cards
 * 2. Tab 2 (`Characters & Voice Lock`): Speaking `Characters` setup cards with `Shared Voice Group`
 *    badges & 8-second Voice Lock sample lines, separated from non-speaking `Library` Image Ingredients
 * 3. Tab 3 (`Library @Filenames, Collections & 1:1 NLE Relink`): Exact `@Handle <-> Filename.png`
 *    mapping + `SC<NNN>_SH<NN>` Auto-Collection directive & 4-suite 1:1 relink table
 * 4. Tab 4 (`In-Flow Custom Tool`): Copy-ready natural-language builder prompt for Google Flow's
 *    `Tools -> Create Tool` ("Scene Batch & Continuity Slate Runner")
 */

import {
  buildFlowAgentCollectionDirectiveLine,
  type CompiledSceneFlowPackage,
  type FlowGenerationMode,
} from '../lib/googleFlowCompiler';
import { VOICE_PROFILES } from '../lib/pipelineRules';
import { DEFAULT_GOLD_STANDARD_PROJECT_ID } from '../lib/projectOnboarder';
import { handleToImagePlateFilename } from './dualPromptCompiler';
import {
  getCameraLockPresetSpec,
  getVisualStylePresetSpec,
  type ProjectCharacterManifestEntry,
  type ProjectPack,
} from '../types/projectPack';

export interface FlowAgentDefaultChecklistItem {
  id: string;
  settingLabel: string;
  recommendedValue: string;
  rationale: string;
}

export interface FlowAgentMemoryCard {
  id: 'visual_medium_physics' | 'batching_plate_rules' | 'dialogue_foley_continuity';
  cardNumber: 1 | 2 | 3;
  title: string;
  instruction: string;
  copyCombinedText: string;
}

export interface FlowCharacterVoiceSetupCard {
  lookId: string;
  handle: `@${string}`;
  flowCharacterTag: `@${string}`;
  characterKey: string;
  characterDisplayName: string;
  outfitLabel: string;
  sharedVoiceGroupId: string;
  sharedVoiceGroupLabel: string;
  flowUiAssignedVoiceName?: string;
  sharedVoiceSiblingCount: number;
  sharedVoiceSiblingHandles: `@${string}`[];
  voiceTimbreSummary: string;
  recommendedUploadPlates: [string, string];
  plateFilenamePrimary: string;
  plateFilenameBust: string;
  characterInfoCopyText: string;
  sampleVoiceLockLineCopyText: string;
  sceneRangeSummary: string;
  watchStateBadge: string | null;
}

export interface FlowLibraryImageIngredientItem {
  id: string;
  handle: `@${string}`;
  plateFilename: string;
  category: 'Non-Speaking Pet' | '360° Room / Location Wall' | 'Vehicle / Prop';
  label: string;
  backgroundRule: string;
  visualDescriptor: string;
  sceneRangeSummary: string;
}

export interface FlowFilenameRelinkRow {
  handle: `@${string}`;
  plateFilename: string;
  kindLabel: 'CHARACTER' | 'PET' | 'ROOM / 360°' | 'PROP';
  flowDestination: 'Flow Characters (Voice-Locked)' | 'Flow Library (Image Ingredient)';
  inActiveScene: boolean;
  label: string;
}

export interface FlowNleRelinkTargetPreview {
  suiteName: string;
  formatLabel: string;
  clipReferenceExample: string;
}

export interface FlowCustomToolBlueprint {
  toolTitle: string;
  toolSummary: string;
  whereToPasteSteps: string[];
  createToolBuilderPrompt: string;
}

export interface FlowWorkspaceSetupBundle {
  projectId: string;
  projectTitle: string;
  isGoldStandard: boolean;
  flowMode: FlowGenerationMode;
  activeSceneCode: string;
  activeSceneSlugline: string;
  activeSceneTotalShots: number;
  includeFlowAgentCollectionDirective: boolean;
  agentDefaultsChecklist: FlowAgentDefaultChecklistItem[];
  memoryCards: [FlowAgentMemoryCard, FlowAgentMemoryCard, FlowAgentMemoryCard];
  characterVoiceCards: FlowCharacterVoiceSetupCard[];
  libraryIngredients: FlowLibraryImageIngredientItem[];
  filenameChecklist: FlowFilenameRelinkRow[];
  activeSceneCollectionDirectivePreview: string;
  activeSceneBatch1CollectionDirectivePreview: string;
  nleRelinkTargets: FlowNleRelinkTargetPreview[];
  inFlowCustomTool: FlowCustomToolBlueprint;
}

const NON_SPEAKING_ANIMAL_PATTERN =
  /\b(?:cat|dog|pet|kitten|puppy|bird|horse|calico|feline|canine)\b/i;

const GOLD_STANDARD_VOICE_LOCK_SAMPLES: Readonly<
  Record<string, { groupLabel: string; sampleLine: string }>
> = {
  freddie: {
    groupLabel: 'Freddie Flores — Shared Boy Voice',
    sampleLine:
      'Wait right here by the screen door, I wrote every street name down in my notebook before sunset so nobody forgets.',
  },
  irene: {
    groupLabel: 'Irene Flores — Warm Grounded Mother Voice',
    sampleLine:
      'Set your notebook beside the placemats and wash up at the sink, supper is already cooling on the stove.',
  },
  lorene: {
    groupLabel: 'Lorene Flores — Bright Playful Younger Sister Voice',
    sampleLine:
      'Just the pilot one, Mama, he has got leather aviation goggles on his ears and he likes airplanes.',
  },
  esperanza: {
    groupLabel: 'Esperanza Flores — Quick Expressive Older Sister Voice',
    sampleLine:
      'You have been staring out that screen door for twenty minutes, Freddie, hand me the suitcase strap before Dad honks.',
  },
  jose: {
    groupLabel: 'Jose Flores — Grounded Unhurried Father Baritone',
    sampleLine:
      'Keep the flashlight level with the fender bolts and tell me when the wrench clears the radiator bracket.',
  },
  wilfredo: {
    groupLabel: 'Abuelo Wilfredo — Courtly Dignified Lawyer Baritone',
    sampleLine:
      'Take your time reading the margin notes, mijo, a good ledger remembers where people stood when they signed it.',
  },
  landesman: {
    groupLabel: 'Mr. Landesman — Pragmatic Caring Art Teacher Baritone',
    sampleLine:
      'Stop erasing the knuckles six times, Alfredo, trust the first charcoal line your hand puts down on the paper.',
  },
  tilda: {
    groupLabel: 'Aunt Matilda — Aristocratic Dry-Witted Matriarch Alto',
    sampleLine:
      'Every quiet house keeps its own calendar of small mercies, even when none of us know how to name them yet.',
  },
};

function formatCompactSceneFootprint(sceneNumbers: number[], totalScenes: number): string {
  if (!sceneNumbers || sceneNumbers.length === 0) {
    return `Scenes 1–${Math.max(1, totalScenes)}`;
  }
  const sorted = Array.from(new Set(sceneNumbers)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let rangeStart = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
    } else {
      ranges.push(rangeStart === prev ? `SC${String(rangeStart).padStart(3, '0')}` : `SC${String(rangeStart).padStart(3, '0')}–SC${String(prev).padStart(3, '0')}`);
      rangeStart = cur;
      prev = cur;
    }
  }
  ranges.push(
    rangeStart === prev
      ? `SC${String(rangeStart).padStart(3, '0')}`
      : `SC${String(rangeStart).padStart(3, '0')}–SC${String(prev).padStart(3, '0')}`,
  );
  return ranges.slice(0, 4).join(', ') + (ranges.length > 4 ? ` (+${ranges.length - 4} more)` : '');
}

function normalizeVoiceGroupKey(entry: ProjectCharacterManifestEntry): string {
  const spk = (entry.speakerId ?? '').trim().toLowerCase();
  if (spk) return spk;
  const ck = (entry.characterKey ?? '').trim().toLowerCase();
  if (ck.startsWith('freddie')) return 'freddie';
  if (ck.startsWith('irene')) return 'irene';
  if (ck.startsWith('lorene')) return 'lorene';
  const baseName = entry.characterName.split(/[—(]/)[0].trim().toLowerCase();
  return baseName.replace(/[^a-z0-9]+/g, '_') || 'speaker';
}

function isNonSpeakingPetEntry(entry: ProjectCharacterManifestEntry): boolean {
  if (entry.handle.toLowerCase().includes('_cat_')) return true;
  if (entry.characterKey.toLowerCase().includes('cat')) return true;
  return NON_SPEAKING_ANIMAL_PATTERN.test(`${entry.characterName} ${entry.label}`);
}

function buildVoiceSampleForCharacter(
  voiceGroupKey: string,
  displayName: string,
  project: ProjectPack,
): { groupLabel: string; sampleLine: string; timbreSummary: string } {
  const isGold =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
  const voiceProfile = VOICE_PROFILES[voiceGroupKey];
  const timbreSummary = voiceProfile
    ? voiceProfile.timbreDescriptor
    : `Natural steady theatrical voice for ${displayName}, conversational 1.0x cadence`;

  if (isGold && GOLD_STANDARD_VOICE_LOCK_SAMPLES[voiceGroupKey]) {
    return {
      ...GOLD_STANDARD_VOICE_LOCK_SAMPLES[voiceGroupKey],
      timbreSummary,
    };
  }

  // Search project scenes for an authentic 10–26 word spoken line by this speaker
  const upperTarget = displayName.split(' ')[0].toUpperCase();
  for (const sc of project.scenes) {
    const line = (sc.dialogueLine ?? '').trim();
    if (
      line &&
      sc.dialogueSpeakerId?.toUpperCase().includes(upperTarget) &&
      line.split(/\s+/).length >= 10 &&
      line.split(/\s+/).length <= 26
    ) {
      const clean = line.replace(/["'“”‘’]/g, '').trim();
      return {
        groupLabel: `${displayName} — Shared Character Voice Lock`,
        sampleLine: clean,
        timbreSummary,
      };
    }
  }

  return {
    groupLabel: `${displayName} — Shared Character Voice Lock`,
    sampleLine: `Hold the lantern steady by the doorway for a second, I want to check every detail on this page before we head out.`,
    timbreSummary,
  };
}

export function buildFlowWorkspaceSetupBundle(params: {
  project: ProjectPack;
  activeScenePackage: CompiledSceneFlowPackage;
  flowMode?: FlowGenerationMode;
  includeFlowAgentCollectionDirective?: boolean;
}): FlowWorkspaceSetupBundle {
  const { project, activeScenePackage } = params;
  const flowMode = params.flowMode ?? activeScenePackage.flowMode ?? 'OMNI_FLASH_15S_720P';
  const isGoldStandard =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
  const includeDirective =
    params.includeFlowAgentCollectionDirective ??
    project.includeFlowAgentCollectionDirective ??
    activeScenePackage.includeFlowAgentCollectionDirective ??
    true;

  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const cameraSpec = getCameraLockPresetSpec(project.cameraLockPreset);
  const customNotesSuffix = project.customStyleNotes?.trim()
    ? ` Additional project style discipline: ${project.customStyleNotes.trim()}.`
    : '';

  // ---------------------------------------------------------------------------
  // TAB 1: Flow Agent Defaults Checklist + 3 Dynamic Memory Cards
  // ---------------------------------------------------------------------------
  const agentDefaultsChecklist: FlowAgentDefaultChecklistItem[] = [
    {
      id: 'confirm_before_generating',
      settingLabel: 'Confirm before generating',
      recommendedValue: 'Always',
      rationale:
        'Lets you verify attached @Character / @Library plates and clip count before spending Flow credits.',
    },
    {
      id: 'video_model',
      settingLabel: 'Video Model',
      recommendedValue:
        flowMode === 'VEO_31_8S_EXTEND'
          ? 'Veo 3.1 (Single ≤8s Base · Extend Only When >8s)'
          : 'Omni Flash 1.2 (Cut-Matched Dailies: Cut + 2.0s)',
      rationale:
        'Generates each clip at its exact editorial duration plus 1.0s lead-in and 1.0s lead-out handles (24f head/tail @ 24fps) for zero wasted credits and clean NLE trimming.',
    },
    {
      id: 'orientation',
      settingLabel: 'Orientation',
      recommendedValue: '16:9 (Widescreen)',
      rationale:
        'Matches the 3840x2160 24.000 fps offline/online NLE sequence canvas 1-to-1.',
    },
    {
      id: 'outputs_per_prompt',
      settingLabel: 'Outputs',
      recommendedValue: '×1',
      rationale:
        'Prevents accidental 2×–4× credit burn when running 6-shot continuity batches.',
    },
  ];

  const card1Title = `${project.projectTitle} — Visual Medium & Camera Physics`;
  const card1Instruction = `All generated clips for "${project.projectTitle}" depict a fictional theatrical production in ${styleSpec.stylePromptClause}.${customNotesSuffix} Frame every shot in 16:9 widescreen at 24.000 fps and natural 1.0x real-time forward motion speed (including memory or flashback scenes — never use slow-motion stretching or time-remapping). Camera physics follow ${cameraSpec.label}: ${cameraSpec.cameraStandClause} Keep every frame completely clean of 3D CGI plastic sheen, burned-in subtitles, watermarks, UI overlays, or readable English print on paper and signs.`;

  const card2Title = `${project.projectTitle} — Multi-Shot Batching & 3-Image Plate Rules`;
  const card2Instruction = `Whenever pasted a scene packet or 6-shot continuity batch containing numbered shots (SHOT 01, SHOT 02, ...), generate ONE separate video clip per numbered shot in chronological order and inherit the SCENE MASTER CONTINUITY LOCK across every clip in the batch. Attach at most 3 .png/.jpg/.webp Reference Image Plates per clip (1 character-free room/wall plate from Library plus 1–2 focal @Character or prop plates). If 4 or more people occupy a wide room, keep only the primary @Character plate attached and stage additional background figures as soft painted 2D background silhouettes so faces never swap.`;

  const continuitySpecifics = isGoldStandard
    ? `Enforce strict chronological continuity: Freddie Flores has a bare watchless left wrist in Scenes 001–027 and wears his small scratched stainless-steel 10th-birthday wristwatch on his left wrist from Scene 028 onward; the Flores family calico cat is collarless with asymmetric ginger-right and charcoal-left ear markings.`
    : project.customTriggerProps.length > 0
      ? `Enforce strict continuity across recurring hero props (${project.customTriggerProps
          .slice(0, 5)
          .map((p) => `${p.handle}: ${p.label}`)
          .join('; ')}) and chronological character outfit plates.`
      : `Enforce strict wardrobe, prop, and left/right eyeline continuity across every chronological scene look in the project.`;

  const card3Title = `${project.projectTitle} — Pure Video, Dry Isolated Dialogue & Continuity Locks`;
  const card3Instruction = `Output pure silent video or dry isolated spoken dialogue voice only, with zero background musical score, zero sound effects, zero ambient room tone, and zero burned-in captions. Speak onscreen dialogue with natural 1.0x Medium/MCU lip-sync ONLY when a shot explicitly states "@Character says: ..."; keep visible characters' mouths completely closed and silent on all silent picture shots, OFF-SCREEN (O.S.) listener shots, and [NLE V.O. GUIDE TRACK] voiceover shots. ${continuitySpecifics}`;

  const memoryCards: [FlowAgentMemoryCard, FlowAgentMemoryCard, FlowAgentMemoryCard] = [
    {
      id: 'visual_medium_physics',
      cardNumber: 1,
      title: card1Title,
      instruction: card1Instruction,
      copyCombinedText: `Title: ${card1Title}\nInstruction: ${card1Instruction}`,
    },
    {
      id: 'batching_plate_rules',
      cardNumber: 2,
      title: card2Title,
      instruction: card2Instruction,
      copyCombinedText: `Title: ${card2Title}\nInstruction: ${card2Instruction}`,
    },
    {
      id: 'dialogue_foley_continuity',
      cardNumber: 3,
      title: card3Title,
      instruction: card3Instruction,
      copyCombinedText: `Title: ${card3Title}\nInstruction: ${card3Instruction}`,
    },
  ];

  // ---------------------------------------------------------------------------
  // TAB 2: Speaking Characters & Shared Voice Lock vs. Library Image Ingredients
  // Deduplicate by `@Handle` (merging `sceneNumbers`) so each Flow `@Character`
  // or `@Library` plate appears once with a guaranteed-unique handle identity.
  // ---------------------------------------------------------------------------
  const speakingByHandle = new Map<string, ProjectCharacterManifestEntry>();
  const petsByHandle = new Map<string, ProjectCharacterManifestEntry>();

  for (const entry of project.characterManifest) {
    const targetMap = isNonSpeakingPetEntry(entry) ? petsByHandle : speakingByHandle;
    const existing = targetMap.get(entry.handle);
    if (!existing) {
      targetMap.set(entry.handle, {
        ...entry,
        sceneNumbers: [...entry.sceneNumbers],
      });
    } else {
      existing.sceneNumbers = Array.from(
        new Set([...existing.sceneNumbers, ...entry.sceneNumbers]),
      ).sort((a, b) => a - b);
    }
  }

  const speakingEntries = Array.from(speakingByHandle.values());
  const petEntries = Array.from(petsByHandle.values());

  const siblingsByVoiceGroup = new Map<string, ProjectCharacterManifestEntry[]>();
  for (const entry of speakingEntries) {
    const groupKey = normalizeVoiceGroupKey(entry);
    const list = siblingsByVoiceGroup.get(groupKey) ?? [];
    list.push(entry);
    siblingsByVoiceGroup.set(groupKey, list);
  }

  const characterVoiceCards: FlowCharacterVoiceSetupCard[] = speakingEntries.map((entry) => {
    const groupKey = normalizeVoiceGroupKey(entry);
    const sharedVoiceGroupId = `voice_group_${groupKey}`;
    const storedVoiceLock =
      project.flowVoiceLocksByGroup?.[sharedVoiceGroupId] ??
      project.flowVoiceLocksByGroup?.[groupKey];
    const siblings = siblingsByVoiceGroup.get(groupKey) ?? [entry];
    const baseDisplayName = entry.characterName.split(/[—(]/)[0].trim() || entry.characterName;
    const voiceMeta = buildVoiceSampleForCharacter(groupKey, baseDisplayName, project);
    const primaryPlate = handleToImagePlateFilename(entry.handle, 'png');
    const bustPlate = `${entry.handle.replace(/^@+/, '')}_Bust.png`;
    const sceneRangeSummary = formatCompactSceneFootprint(
      entry.sceneNumbers,
      project.scenes.length,
    );

    const watchStateBadge =
      isGoldStandard && groupKey === 'freddie'
        ? entry.watchAllowed
          ? 'Scene 028+ Scratched Left-Wrist Watch'
          : 'Scenes 001–027 Bare Watchless Left Wrist'
        : null;

    const watchClause = watchStateBadge ? ` Continuity lock: ${watchStateBadge}.` : '';
    const assignedPresetNote = storedVoiceLock?.flowUiAssignedVoiceName
      ? ` Assigned Google Flow Voice Preset: "${storedVoiceLock.flowUiAssignedVoiceName}".`
      : '';
    const sharedVoiceReminder =
      siblings.length > 1
        ? ` Bind the exact same Flow Voice preset across all ${siblings.length} outfit entries (${siblings.map((s) => s.handle).join(', ')}) so ${baseDisplayName}'s voice never drifts mid-film.`
        : '';

    const characterInfoCopyText = `${entry.characterName} (${entry.label} · ${sceneRangeSummary}). ${entry.visualDescriptor}.${watchClause}${assignedPresetNote} Visual surface lock: ${entry.negativeSurfaceLock}; ${styleSpec.shortTag} 2D cel ink & paint on plain #FAF5E8 cream reference plate.${sharedVoiceReminder}`;

    return {
      lookId: entry.lookId,
      handle: entry.handle,
      flowCharacterTag: entry.handle,
      characterKey: entry.characterKey,
      characterDisplayName: baseDisplayName,
      outfitLabel: entry.label,
      sharedVoiceGroupId,
      sharedVoiceGroupLabel:
        siblings.length > 1
          ? `${voiceMeta.groupLabel} (${siblings.length} Outfits Linked)`
          : voiceMeta.groupLabel,
      ...(storedVoiceLock?.flowUiAssignedVoiceName
        ? { flowUiAssignedVoiceName: storedVoiceLock.flowUiAssignedVoiceName }
        : {}),
      sharedVoiceSiblingCount: siblings.length,
      sharedVoiceSiblingHandles: siblings.map((s) => s.handle),
      voiceTimbreSummary: voiceMeta.timbreSummary,
      recommendedUploadPlates: [
        `8-Arm Turnaround Plate (${primaryPlate} on #FAF5E8 plain background)`,
        `2x2 Facial Bust Plate (${bustPlate} on #FAF5E8 plain background)`,
      ],
      plateFilenamePrimary: primaryPlate,
      plateFilenameBust: bustPlate,
      characterInfoCopyText,
      sampleVoiceLockLineCopyText: voiceMeta.sampleLine,
      sceneRangeSummary,
      watchStateBadge,
    };
  });

  const sheetsByHandle = new Map<string, (typeof project.sceneSheetManifest)[number]>();
  for (const sheet of project.sceneSheetManifest) {
    const existing = sheetsByHandle.get(sheet.handle);
    if (!existing) {
      sheetsByHandle.set(sheet.handle, {
        ...sheet,
        sceneNumbers: [...sheet.sceneNumbers],
      });
    } else {
      existing.sceneNumbers = Array.from(
        new Set([...existing.sceneNumbers, ...sheet.sceneNumbers]),
      ).sort((a, b) => a - b);
    }
  }

  const libraryIngredients: FlowLibraryImageIngredientItem[] = [
    ...petEntries.map((pet) => ({
      id: `pet-${pet.handle}`,
      handle: pet.handle,
      plateFilename: handleToImagePlateFilename(pet.handle, 'png'),
      category: 'Non-Speaking Pet' as const,
      label: pet.label,
      backgroundRule:
        'Isolated on plain #FAF5E8 cream plate (non-speaking Library Ingredient — zero human figures)',
      visualDescriptor: pet.visualDescriptor,
      sceneRangeSummary: formatCompactSceneFootprint(pet.sceneNumbers, project.scenes.length),
    })),
    ...Array.from(sheetsByHandle.values()).map((sheet) => ({
      id: `sheet-${sheet.handle}`,
      handle: sheet.handle,
      plateFilename: handleToImagePlateFilename(sheet.handle, 'png'),
      category:
        sheet.kind === 'scene'
          ? ('360° Room / Location Wall' as const)
          : ('Vehicle / Prop' as const),
      label: sheet.label,
      backgroundRule:
        sheet.kind === 'scene'
          ? 'Character-free architectural wall plate (zero people or pets baked into room art)'
          : 'Isolated tactile hero prop/vehicle on plain #FAF5E8 cream plate',
      visualDescriptor: sheet.visualDescriptor,
      sceneRangeSummary: formatCompactSceneFootprint(sheet.sceneNumbers, project.scenes.length),
    })),
  ];

  // ---------------------------------------------------------------------------
  // TAB 3: @Handle <-> Filename.png Checklist, Collections & 1:1 NLE Relink
  // ---------------------------------------------------------------------------
  const activeHandlesSet = new Set<string>(
    activeScenePackage.activeIngredientsUsed.map((ing) => ing.handle),
  );

  const seenHandles = new Set<string>();
  const filenameChecklist: FlowFilenameRelinkRow[] = [];

  for (const card of characterVoiceCards) {
    if (seenHandles.has(card.handle)) continue;
    seenHandles.add(card.handle);
    filenameChecklist.push({
      handle: card.handle,
      plateFilename: card.plateFilenamePrimary,
      kindLabel: 'CHARACTER',
      flowDestination: 'Flow Characters (Voice-Locked)',
      inActiveScene: activeHandlesSet.has(card.handle),
      label: card.outfitLabel,
    });
  }

  for (const item of libraryIngredients) {
    if (seenHandles.has(item.handle)) continue;
    seenHandles.add(item.handle);
    filenameChecklist.push({
      handle: item.handle,
      plateFilename: item.plateFilename,
      kindLabel:
        item.category === 'Non-Speaking Pet'
          ? 'PET'
          : item.category === '360° Room / Location Wall'
            ? 'ROOM / 360°'
            : 'PROP',
      flowDestination: 'Flow Library (Image Ingredient)',
      inActiveScene: activeHandlesSet.has(item.handle),
      label: item.label,
    });
  }

  // Sort active-scene plates to the top so filmmakers can verify the current scene immediately
  filenameChecklist.sort((a, b) => {
    if (a.inActiveScene !== b.inActiveScene) return a.inActiveScene ? -1 : 1;
    return a.handle.localeCompare(b.handle);
  });

  const totalShots = Math.max(1, activeScenePackage.totalCuts);
  const batch1End = Math.min(6, totalShots);
  const activeSceneCollectionDirectivePreview = buildFlowAgentCollectionDirectiveLine({
    sceneCode: activeScenePackage.sceneCode,
    slugline: activeScenePackage.slugline,
    startShotNumber: 1,
    endShotNumber: totalShots,
  });
  const activeSceneBatch1CollectionDirectivePreview = buildFlowAgentCollectionDirectiveLine({
    sceneCode: activeScenePackage.sceneCode,
    slugline: activeScenePackage.slugline,
    startShotNumber: 1,
    endShotNumber: batch1End,
  });

  const sampleShotId = activeScenePackage.shots[0]?.shotId ?? `${activeScenePackage.sceneCode}_SH01`;
  const sampleDailyMp4 = `${sampleShotId}.mp4`;

  const nleRelinkTargets: FlowNleRelinkTargetPreview[] = [
    {
      suiteName: 'Adobe Premiere Pro / CC',
      formatLabel: 'XMEML v4 (.xml) + CMX 3600 (.edl) + Avid (.ale)',
      clipReferenceExample: `<pathurl>./${sampleDailyMp4}</pathurl>`,
    },
    {
      suiteName: 'Apple Final Cut Pro / Logic Pro',
      formatLabel: 'FCPXML v1.10 (.fcpxml) · 24.000 fps Roles',
      clipReferenceExample: `<media-rep kind="original-media" src="./${sampleDailyMp4}"/>`,
    },
    {
      suiteName: 'ArtCraft / FilmCraft / DaVinci',
      formatLabel: 'OpenTimelineIO Timeline.1 (.otio)',
      clipReferenceExample: `"target_url": "./${sampleDailyMp4}"`,
    },
    {
      suiteName: 'Blender 3.6+ / 4.x Previz',
      formatLabel: `${activeScenePackage.sceneCode}_Blender_Blockout.py`,
      clipReferenceExample: `scene.timeline_markers.new("${sampleDailyMp4}", frame=1)`,
    },
  ];

  // ---------------------------------------------------------------------------
  // TAB 4: Google Flow `Tools -> Create Tool` Builder Prompt
  // ---------------------------------------------------------------------------
  const createToolBuilderPrompt = `Build an interactive tool called "Scene Batch & Continuity Slate Runner" for "${project.projectTitle}" (${styleSpec.shortTag}, 16:9 widescreen, 24.000 fps, 1.0x real-time motion).

Tool UI & Inputs:
1. A multiline paste box labeled "Scene Master + 6-Shot Continuity Batch Packet" that accepts a SCENE MASTER CONTINUITY LOCK header followed by up to 6 numbered shot blocks (SHOT 01 .. SHOT 06 with canonical IDs like ${sampleShotId}).
2. Parsed Shot Queue Cards showing each shot's canonical clip ID (${activeScenePackage.sceneCode}_SH01, ${activeScenePackage.sceneCode}_SH02, ...), duration, lens/scale, Action delta, Audio/Lip-Sync rule, and up to 3 bound @Character / @Library Image Plate slots (.png / .jpg / .webp).
3. Hard Guardrails locked on every generated shot:
   - Video Model: Omni Flash 1.2 (or selected Veo 3.1 mode) · Orientation: 16:9 · Outputs: x1 per shot (never x2 or x4) · Confirm before generating: Always.
   - Maximum 3 Reference Image Plates attached per shot (1 StageRef Frame-0 or room/wall plate + 1–2 focal @Character or prop plates); render #4+ background figures as painted 2D silhouettes.
   - Pure silent video output on silent/VO/OS shots and dry isolated spoken dialogue voice track only on "@Character says:" lines, zero musical score, zero sound effects, zero ambient room tone, zero subtitles/watermarks, and closed silent mouths on silent and [NLE V.O. GUIDE TRACK] shots.
4. Post-Generation Auto-Rename & Collection Action:
   - Tag and rename each completed clip in chronological order using its exact canonical ID (${activeScenePackage.sceneCode}_SH01, ${activeScenePackage.sceneCode}_SH02, ...) and group the batch into Collection "${activeScenePackage.sceneCode} — ${activeScenePackage.slugline.replace(/"/g, "'")}" so downloaded .mp4 dailies relink 1-to-1 in Premiere Pro, Final Cut Pro, OpenTimelineIO, and Blender.`;

  return {
    projectId: project.projectId,
    projectTitle: project.projectTitle,
    isGoldStandard,
    flowMode,
    activeSceneCode: activeScenePackage.sceneCode,
    activeSceneSlugline: activeScenePackage.slugline,
    activeSceneTotalShots: activeScenePackage.totalCuts,
    includeFlowAgentCollectionDirective: includeDirective,
    agentDefaultsChecklist,
    memoryCards,
    characterVoiceCards,
    libraryIngredients,
    filenameChecklist,
    activeSceneCollectionDirectivePreview,
    activeSceneBatch1CollectionDirectivePreview,
    nleRelinkTargets,
    inFlowCustomTool: {
      toolTitle: 'Scene Batch & Continuity Slate Runner',
      toolSummary:
        'Persistent in-Flow mini-app accepting 6-shot continuity batches, enforcing <= 3 image plates & ×1 credit-safe output per shot, and tagging clips SC<NNN>_SH<NN>.',
      whereToPasteSteps: [
        'Open Google Flow and click Tools in the left workspace rail.',
        'Click Create Tool and paste the builder prompt below into the natural-language specification box.',
        'Save the tool to your Flow project, then paste any [Flow Batch 1 (1–6)] packet from this studio directly into the runner.',
      ],
      createToolBuilderPrompt,
    },
  };
}
