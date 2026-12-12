// SPDX-License-Identifier: Apache-2.0
import type {
  CharacterReferenceSpec,
  MasterLocationSpec,
  ScenePacingMode,
  ScreenplaySceneSpec,
  ScriptBeatSpec,
} from '../lib/movieBibleData';
import type { FlowIngredientSpec } from '../lib/sceneAutoResolver';
import type { TheatricalCutDescriptor } from '../lib/shotDecisionEngine';
import type {
  FlowSlotTargetAngle,
  LightingClock,
  PromptBubble,
  ShotDialogueLine,
  VoiceoverFlowMode,
} from './promptBubbles';
import type { ShotTakeEntry } from '../lib/craftNaming';
import type {
  AnimeEnvironmentClusterRecord,
  ArtCraftShotProductionSpec,
  FlowAssignedVoiceLockRecord,
  FlowVideoInputMode,
  LockedShotStageRecord,
  PlateApplyScope,
  PlateDocLinkRecord,
  ShotTakeRecord,
  StageFrameApprovalTier,
  StageLocationLayoutSpec,
  TwoShotNaturalTransitionBridge,
} from '../lib/stagecraft/stageTypes';

export type {
  AnimeEnvironmentClusterRecord,
  ArtCraftShotProductionSpec,
  FlowAssignedVoiceLockRecord,
  FlowVideoInputMode,
  LockedShotStageRecord,
  PlateApplyScope,
  PlateDocLinkRecord,
  ShotTakeRecord,
  StageFrameApprovalTier,
  StageLocationLayoutSpec,
  TwoShotNaturalTransitionBridge,
};

export type VisualStylePresetId =
  | 'GHIBLI_1980S_2D_CEL_GOUACHE'
  | 'MODERN_2D_ANIME'
  | 'PAINTERLY_CINEMA'
  | 'CUSTOM_LIVE_ACTION_STYLE';

export type CameraLockPresetId =
  | 'LOCKED_2D_MULTIPLANE'
  | 'LOCKED_TRIPOD_CINEMA'
  | 'MOTIVATED_CINEMA_PRIME';

export interface VisualStylePresetSpec {
  id: VisualStylePresetId;
  label: string;
  shortTag: string;
  stylePromptClause: string;
  defaultNegativeLock: string;
}

export interface CameraLockPresetSpec {
  id: CameraLockPresetId;
  label: string;
  cameraStandClause: string;
}

export const VISUAL_STYLE_PRESETS: ReadonlyArray<VisualStylePresetSpec> = [
  {
    id: 'GHIBLI_1980S_2D_CEL_GOUACHE',
    label: '1980s Studio Ghibli 2D Cel & Gouache (Gold-Standard Default)',
    shortTag: '1980s Studio Ghibli 2D Cel',
    stylePromptClause:
      '1980s Studio Ghibli hand-drawn 2D cel animation over Studio Ghibli poster-color watercolor-gouache background (Whisper of the Heart and From Up on Poppy Hill aesthetic), crisp cel ink lines, cel shading',
    defaultNegativeLock:
      'hand-painted 2D cel and watercolor-gouache plate, zero 3D CGI render sheen, zero legible printed text',
  },
  {
    id: 'MODERN_2D_ANIME',
    label: 'Modern Theatrical 2D Anime (Layered Light & Crisp Ink)',
    shortTag: 'Modern Theatrical 2D Anime',
    stylePromptClause:
      'Modern theatrical hand-drawn 2D anime feature aesthetic (Makoto Shinkai and Kyoto Animation atmospheric lighting), fine ink linework, multi-layered painted sky and interior light shafts, subtle cel-shaded skin tones',
    defaultNegativeLock:
      'clean 2D theatrical anime linework, zero 3D plastic shading, zero legible text overlays',
  },
  {
    id: 'PAINTERLY_CINEMA',
    label: 'Painterly Hand-Crafted 2D Cinema (Gouache & Oil Brushwork)',
    shortTag: 'Painterly 2D Cinema',
    stylePromptClause:
      'Hand-painted theatrical 2D illustration cinema with tactile gouache and dry-brush oil pigment texture, warm expressive character silhouettes, rich naturalistic light and shadow',
    defaultNegativeLock:
      'tactile hand-painted brushwork, zero glossy 3D render artifacts, zero readable printed text',
  },
  {
    id: 'CUSTOM_LIVE_ACTION_STYLE',
    label: 'Photorealistic 35mm Live-Action Cinema (Natural Film Grain)',
    shortTag: '35mm Live-Action Cinema',
    stylePromptClause:
      'Photorealistic 35mm theatrical motion-picture photography on Kodak Vision3 color negative stock, natural practical tungsten and window light, subtle organic film grain, authentic tactile wardrobe and lived-in set dressing',
    defaultNegativeLock:
      'authentic 35mm theatrical photography, zero CGI wax skin, zero legible printed text on signs or paper',
  },
];

export const CAMERA_LOCK_PRESETS: ReadonlyArray<CameraLockPresetSpec> = [
  {
    id: 'LOCKED_2D_MULTIPLANE',
    label: 'Locked 2D Multiplane Stand (Zero Parallax / Zero Pan / Zero Zoom)',
    cameraStandClause:
      'on a 2D multiplane animation stand: locked hand-painted watercolor-gouache background plate with zero 3D camera parallax, zero zoom, zero pan, zero tilt, zero rack focus, and zero pixel drift.',
  },
  {
    id: 'LOCKED_TRIPOD_CINEMA',
    label: 'Locked Cinema Tripod Prime (Fixed Horizon & Zero Camera Drift)',
    cameraStandClause:
      'on a locked fluid-head cinema tripod: fixed prime focal length and level horizon with zero unmotivated zoom, zero whip-pan, zero handheld jitter, and zero background geometry drift.',
  },
  {
    id: 'MOTIVATED_CINEMA_PRIME',
    label: 'Composed Cinema Prime Stand (Steady Theatrical Staging)',
    cameraStandClause:
      'in steady theatrical prime-lens staging: composed architectural frame with grounded spatial continuity, zero sudden zoom, and zero background warping.',
  },
];

export function getVisualStylePresetSpec(id: VisualStylePresetId): VisualStylePresetSpec {
  return VISUAL_STYLE_PRESETS.find((p) => p.id === id) ?? VISUAL_STYLE_PRESETS[0];
}

export function getCameraLockPresetSpec(id: CameraLockPresetId): CameraLockPresetSpec {
  return CAMERA_LOCK_PRESETS.find((p) => p.id === id) ?? CAMERA_LOCK_PRESETS[0];
}

export interface ProjectCharacterManifestEntry {
  lookId: string;
  handle: `@${string}`;
  characterKey: string;
  characterName: string;
  speakerId: string;
  label: string;
  pdfName: string;
  pdfPage: number;
  visualDescriptor: string;
  negativeSurfaceLock: string;
  sceneNumbers: number[]; // empty array means available across all scenes where characterKey appears
  watchAllowed?: boolean;
}

export interface ProjectSceneSheetManifestEntry {
  refId: string;
  handle: `@${string}`;
  kind: 'scene' | 'prop';
  locationKey?: string;
  label: string;
  pdfName: string;
  pdfPage: number;
  visualDescriptor: string;
  negativeSurfaceLock: string;
  sceneNumbers: number[]; // scenes mapped to this location/prop plate
}

export interface CustomTriggerPropSpec {
  propId: string;
  handle: `@${string}`;
  label: string;
  keywords: string[];
  pdfName: string;
  pdfPage: number;
  visualDescriptor: string;
  negativeSurfaceLock: string;
  sceneNumbers?: number[];
}

export type ReferenceSubjectType = 'human' | 'animal' | 'prop';

export type CharacterLookArchetype =
  | 'eight_arm_sleeve_study'
  | 'turnaround_2x2_faces'
  | 'ten_pose_behavior_sheet'
  | 'nocturnal_closeup_study'
  | 'framed_portrait_insert';

export type BubbleWallDirection =
  | 'North (0°)'
  | 'East (90°)'
  | 'South (180°)'
  | 'West (270°)';

export interface CharacterBubbleLookItem {
  lookId: string;
  handle: `@${string}`;
  label: string;
  archetype: CharacterLookArchetype;
  visualDescriptor: string;
  expressions: string[];
  negativeSurfaceLock: string;
  sceneNumbers: number[];
  watchAllowed?: boolean;
  isNocturnalCounterpart?: boolean;
  pdfName: string;
  pdfPage: number;
}

export interface BubbleBundledPropItem {
  refId: string;
  handle: `@${string}`;
  label: string;
  visualDescriptor: string;
  negativeSurfaceLock: string;
  sceneNumbers: number[];
  pdfName: string;
  pdfPage: number;
  sourceCategory?: 'Character Prop' | 'Prop';
}

export interface CharacterBubbleDraftState {
  mode: 'existing' | 'create';
  subjectType: ReferenceSubjectType;
  characterKey: string;
  characterName: string;
  handle: `@${string}`;
  identitySummary: string;
  sceneNumbers: number[];
  eras: string[];
  timesOfDay: string[];
  locationAnchors: string[];
  looks: CharacterBubbleLookItem[];
  bundledProps: BubbleBundledPropItem[];
  whyRoles: string[];
  seedNote: string;
  keyActionHighlights: string[];
  promptBubbles?: PromptBubble[];
  hasBubbleEdits?: boolean;
  updatedAtIso?: string;
}

export interface BubbleWallArtBinding {
  artId: string;
  handle: `@${string}`;
  label: string;
  boundWall: BubbleWallDirection;
  visualDescriptor: string;
}

export interface BubbleRoomPlateItem {
  refId: string;
  handle: `@${string}`;
  label: string;
  plateRole: 'Primary Cutaway' | 'Lighting Variant' | 'Chair-Free POV';
  visualDescriptor: string;
  negativeSurfaceLock: string;
  sceneNumbers: number[];
  pdfName: string;
  pdfPage: number;
}

export interface SceneBubbleDraftState {
  mode: 'existing' | 'create';
  locationKey: string;
  locationName: string;
  handle: `@${string}`;
  intExt: 'INT.' | 'EXT.' | 'INT./EXT.';
  sceneNumbers: number[];
  eras: string[];
  timesOfDay: string[];
  architecturalLightingNotes: string;
  foregroundAnchor: string;
  backgroundAnchor: string;
  room360Walls: {
    north0: string;
    east90: string;
    south180: string;
    west270: string;
    doorCount: number;
    windowCount: number;
  };
  wallArtBindings: BubbleWallArtBinding[];
  chairFreePovNotes: string[];
  roomPlates: BubbleRoomPlateItem[];
  isolatedProps: BubbleBundledPropItem[];
  whyRoles: string[];
  seedNote: string;
  assignAsPrimaryLocation?: boolean;
  promptBubbles?: PromptBubble[];
  hasBubbleEdits?: boolean;
  updatedAtIso?: string;
}

export interface ProjectBubbleConfigs {
  characters?: Record<string, CharacterBubbleDraftState>;
  scenes?: Record<string, SceneBubbleDraftState>;
}

export interface FlowMasterSheetRecord {
  masterId: string;
  handle: `@${string}`;
  masterFilename: string;
  assetGroupKind: 'character' | 'location' | 'vehicle_prop';
  label: string;
  lightingClock: LightingClock | 'OUTFIT';
  gridLayout: '2x2' | '3x2' | 'character_3col';
  plateCount: number;
  width: number;
  height: number;
  byteSize: number;
  mimeType: 'image/png' | 'image/webp';
  updatedAtIso: string;
}

export type LinkedPlateAssetType =
  | 'character'
  | 'vehicle'
  | 'pet'
  | 'location'
  | 'props'
  | 'stage_frame'
  | 'environment_layer';

export interface LinkedReferencePlateRecord {
  plateId: string;
  assetId: string;
  filename: string;
  canonicalRelPath?: string;
  assetType: LinkedPlateAssetType;
  isPortraitProp?: boolean;
  subjectName: string;
  plateNumber?: string;
  shotId?: string;
  stageFrameVariant?: 'start' | 'end' | 'director_arrows';
  stageFrameTier?: StageFrameApprovalTier;
  docLink?: PlateDocLinkRecord;
  sceneNumbers: number[];
  lightingClock: LightingClock | 'OUTFIT';
  shortLookLabel: string;
  /** Human-readable UI plate identifier (never a raw folder path or .png filename) */
  humanBadgeLabel: string;
  matchedHandle?: `@${string}`;
  width: number;
  height: number;
  byteSize: number;
  mimeType: string;
  isTallStrip?: boolean;
  thumbnailDataUrl?: string;
  thumbnailByteSize?: number;
  updatedAtIso: string;
}

export interface ManualSlotPlateLink {
  plateId?: string;
  assetId?: string;
  linkedAssetId?: string;
  handle: `@${string}`;
  label: string;
  humanDisplayBadge: string;
  masterFilename: string;
  fullFileName?: string;
  canonicalRelPath?: string;
  thumbnailDataUrl?: string;
  lightingClock?: LightingClock | 'OUTFIT';
  isVehicleOrCabinSubject?: boolean;
  appliedScope?: PlateApplyScope;
}

export interface EditorialAssetLinkRecord {
  assetKey: string;
  canonicalRelPath: string;
  originalFilename: string;
  kind:
    | 'character_bible_pdf'
    | 'stage_blueprint_pdf'
    | 'scene_continuity_pdf'
    | 'dry_dialogue_wav'
    | 'post_dialogue_dx_wav'
    | 'post_music_score_wav'
    | 'scene_cut_mov'
    | 'act_reel_mov'
    | 'feature_lock_mov'
    | 'premiere_project'
    | 'script_file';
  version: number;
  byteSize: number;
  fingerprint: string;
  sceneNumber?: number;
  shotId?: string;
  actId?: 'ACT_01' | 'ACT_02A' | 'ACT_02B' | 'ACT_03';
  subjectSlug?: string;
  updatedAtIso: string;
}

export interface ProjectEditorialAssemblyRegistry {
  referenceBiblePdfsByKey?: Record<string, EditorialAssetLinkRecord>;
  postAudioStemsByKey?: Record<string, EditorialAssetLinkRecord>;
  sceneCutsByScene?: Record<number, EditorialAssetLinkRecord[]>;
  actReelsByActId?: Partial<
    Record<'ACT_01' | 'ACT_02A' | 'ACT_02B' | 'ACT_03', EditorialAssetLinkRecord[]>
  >;
  featureLocks?: EditorialAssetLinkRecord[];
}

export interface ProjectPack {
  projectId: string;
  projectTitle: string;
  subtitle: string;
  isBuiltInGoldStandard: boolean;
  createdAtIso: string;
  updatedAtIso: string;
  visualStylePreset: VisualStylePresetId;
  customStyleNotes: string;
  cameraLockPreset: CameraLockPresetId;
  scenes: ScreenplaySceneSpec[];
  charactersByKey: Record<string, CharacterReferenceSpec>;
  locationsByKey: Record<string, MasterLocationSpec>;
  characterManifest: ProjectCharacterManifestEntry[];
  sceneSheetManifest: ProjectSceneSheetManifestEntry[];
  customTriggerProps: CustomTriggerPropSpec[];
  sceneShotOverrides: Record<number, TheatricalCutDescriptor[]>;
  customFountainBeatsByScene: Record<number, ScriptBeatSpec[]>;
  fountainNoticeByScene: Record<number, string>;
  completedShotIds: Record<string, boolean>;
  bubbleConfigs?: ProjectBubbleConfigs;
  scenePromptBubblesByScene?: Record<number, PromptBubble[]>;
  shotPromptBubblesByShotId?: Record<string, PromptBubble[]>;
  customBubblePresets?: PromptBubble[];
  sceneBubbleDirtyByScene?: Record<number, boolean>;
  shotBubbleDirtyByShotId?: Record<string, boolean>;
  voFlowMode?: VoiceoverFlowMode;
  shotDialogueByShotId?: Record<string, ShotDialogueLine[]>;
  shotDialogueDirtyByShotId?: Record<string, boolean>;
  includeFlowAgentCollectionDirective?: boolean;
  includePlateHandlesOnCopy?: boolean;
  flowMasterSheetsById?: Record<string, FlowMasterSheetRecord>;
  linkedPlatesById?: Record<string, LinkedReferencePlateRecord>;
  shotManualSlotLinksByShotId?: Record<
    string,
    Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>
  >;
  sceneManualSlotLinksByScene?: Record<
    number,
    Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>
  >;
  shotSlotTargetAnglesByShotId?: Record<
    string,
    Partial<Record<1 | 2 | 3, FlowSlotTargetAngle>>
  >;
  customFlowPromptByShotId?: Record<string, string>;
  customBlenderPromptByShotId?: Record<string, string>;
  shotTakeLedger?: Record<string, ShotTakeEntry[]>;
  shotTakesByShotId?: Record<string, ShotTakeRecord[]>;
  flowVoiceLocksByGroup?: Record<string, FlowAssignedVoiceLockRecord>;
  twoShotTransitionBridgesByShotId?: Record<string, TwoShotNaturalTransitionBridge>;
  stageLocationsByKey?: Record<string, StageLocationLayoutSpec>;
  lockedStageShotsByShotId?: Record<string, LockedShotStageRecord>;
  environmentClustersById?: Record<string, AnimeEnvironmentClusterRecord>;
  stageProductionSpecsByShotId?: Record<string, ArtCraftShotProductionSpec>;
  editorialAssemblyRegistry?: ProjectEditorialAssemblyRegistry;
}

export function manifestCharacterToIngredient(
  entry: ProjectCharacterManifestEntry,
): FlowIngredientSpec {
  return {
    handle: entry.handle,
    refId: entry.lookId,
    kind: 'character',
    label: entry.label,
    pdfName: entry.pdfName,
    pdfPage: entry.pdfPage,
    filePath: `public/references/characters/${entry.lookId}.png`,
    visualDescriptor: entry.visualDescriptor,
    negativeSurfaceLock: entry.negativeSurfaceLock,
    characterKey: entry.characterKey,
    speakerId: entry.speakerId,
    watchAllowed: entry.watchAllowed,
  };
}

export function manifestSceneSheetToIngredient(
  entry: ProjectSceneSheetManifestEntry,
): FlowIngredientSpec {
  return {
    handle: entry.handle,
    refId: entry.refId,
    kind: entry.kind,
    label: entry.label,
    pdfName: entry.pdfName,
    pdfPage: entry.pdfPage,
    filePath: `public/references/${entry.kind === 'prop' ? 'props' : 'rooms'}/${entry.refId}.png`,
    visualDescriptor: entry.visualDescriptor,
    negativeSurfaceLock: entry.negativeSurfaceLock,
  };
}

export interface GeminiSceneRefinementItem {
  sceneNumber: number;
  scenePacingMode: ScenePacingMode;
  activeCharacterHandles: string[];
  primarySceneHandle: string;
  heroPropTriggers: Array<{
    keyword: string;
    propHandle: string;
    propLabel: string;
    visualDescriptor: string;
  }>;
}
