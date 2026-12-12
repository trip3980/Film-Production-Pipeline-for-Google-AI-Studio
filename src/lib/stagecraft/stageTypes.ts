// SPDX-License-Identifier: Apache-2.0
/**
 * Pure JSON Stage, Continuity, Voice-Lock, Environment Cluster & 2-Shot Threshold Types
 * (`storytold/artcraft` `Stage3D` + `storytold/craft-libs` `craft-docpath` / `craft-time` discipline).
 * Zero Three.js, zero DOM objects, and zero multi-MB base64 payloads.
 */

export type StageFrameApprovalTier =
  | 'placeholder'
  | 'threejs_3d_blockout'
  | 'approved_2d_keyframe';

export type FlowVideoInputMode =
  | 'FRAMES_SINGLE_SHOT_LOCK'
  | 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE';

export type PlateApplyScope = 'shot' | 'scene' | 'scene_onward';

export type StageBucketKind = 'characters' | 'objects' | 'environments';

export type StageActorDisplayMode = 'rig' | 'plate_cutout' | 'both';

export type StageViewCameraMode = 'lens' | 'director';

export type BlueprintViewAngleId = 'top' | 'north' | 'east' | 'south' | 'west';

export type StagePoseId =
  | 'stand'
  | 'sit_draw'
  | 'study_hand'
  | 'sit_reach'
  | 'sneeze_toss'
  | 'call_hall'
  | 'hold_snoopy'
  | 'fly_snoopy'
  | 'kneel'
  | 'walk'
  | 'neutral_stand'
  | 'beat_settle';

export interface StageSupportSurfaceRect {
  id: string;
  label: string;
  zoneKey: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
}

export type ProceduralWorldArchetypeId =
  | 'nature_multiplane'
  | 'road_highway'
  | 'barrio_street'
  | 'townscape_facade'
  | 'skyline_tarmac';

export interface PlateDocLinkRecord {
  relPath: string;
  byteSize: number;
  width: number;
  height: number;
  fingerprint: string;
  isPlaceholder: boolean;
  stageFrameTier?: StageFrameApprovalTier;
  updatedAtIso: string;
}

export interface TwoShotNaturalTransitionBridge {
  bridgeId?: string;
  scope?: 'intra_scene' | 'cross_scene';
  departureShotId: string;
  departureSceneNumber: number;
  departureShotNumber: number;
  departureLocationZoneKey: string;
  departureStageRefRelPath: string;
  departureActionBeat: string;
  arrivalShotId: string;
  arrivalSceneNumber: number;
  arrivalShotNumber: number;
  arrivalLocationZoneKey: string;
  arrivalStageRefRelPath: string;
  arrivalActionBeat: string;
  naturalThresholdPortalLabel: string;
}

export interface FlowAssignedVoiceLockRecord {
  voiceGroupId: string;
  characterDisplayName: string;
  flowUiAssignedVoiceName?: string;
  primaryVoiceLockedHandle: `@${string}`;
  linkedHandles?: `@${string}`[];
  updatedAtIso?: string;
}

export interface ShotTakeRecord {
  take: number;
  circled: boolean;
  ocfRelPath: string;
  mezzanineRelPath?: string;
  dryDialogueStemRelPath?: string;
  queuedForTranscode: boolean;
  durationSec?: number;
  width?: number;
  height?: number;
  byteSize: number;
  fingerprintHex?: string;
  isPlaceholder?: boolean;
  createdAtIso: string;
  thumbDataUrl?: string;
}

export interface StageDirectorArrowStroke {
  id: string;
  pointsNdc: Array<[number, number]>;
  label?: string;
  colorHex: '#FF00FF';
}

export interface StageMultiplaneBackdropBinding {
  clusterId: string;
  compositeRelPath: string;
  skyRelPath: string;
  horizonPolesRelPath: string;
  treesGrassRelPath: string;
  facadeAtlasRelPath?: string;
  sunRgb: [number, number, number];
  shadowRgb: [number, number, number];
  approvedAtIso?: string;
}

export interface ProceduralUrbanCorridorSpec {
  archetype: Exclude<ProceduralWorldArchetypeId, 'nature_multiplane'>;
  seed: number;
  corridorLengthM: number;
  roadWidthM: number;
  sidewalkWidthM: number;
  buildingBayCount: number;
  maxStories: number;
  eraYear: number;
  hasUtilityPoles: boolean;
  hasPalmRows: boolean;
  hasNeonSignage: boolean;
  asphaltWetness: number;
  primaryStuccoHex: string;
  secondaryTrimHex: string;
}

export interface EnvironmentLineageNode {
  locationKey: string;
  locationName: string;
  relatedToLocationKey: string | null;
  relatedToLocationName: string | null;
  compoundFamilyName: string;
  canonicalAnchorPlateFilename: string;
  addToPromptLineageDirective: string | null;
}

export interface StagePortalDoorwaySpec {
  portalId: string;
  wall: 'north' | 'east' | 'south' | 'west';
  offsetMeters: number;
  widthMeters: number;
  heightMeters: number;
  sillHeightMeters?: number;
  kind: 'doorway' | 'archway' | 'window' | 'rollout_bay' | 'curtain';
  connectsToZoneKey?: string;
  label: string;
}

export interface StageRoomZoneSpec {
  zoneKey: string;
  zoneLabel: string;
  centerX: number;
  centerZ: number;
  widthM: number;
  depthM: number;
  ceilingHeightM: number;
  wallThicknessM: number;
  wallColorHex: string;
  floorColorHex: string;
  trimColorHex: string;
  isExterior?: boolean;
  portals: StagePortalDoorwaySpec[];
}

export interface StageActorPlacement {
  actorId: string;
  catalogItemId: string;
  displayName: string;
  handle: `@${string}`;
  kind: 'human' | 'pet';
  zoneKey: string;
  markA: { x: number; y: number; z: number; yawDeg: number; pose: string };
  markB: { x: number; y: number; z: number; yawDeg: number; pose: string };
  heightM: number;
  tintHex: string;
  standeePlateDataUrl?: string;
}

export interface StagePropPlacement {
  propId: string;
  catalogItemId: string;
  label: string;
  handle?: `@${string}`;
  zoneKey: string;
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  endX?: number;
  endY?: number;
  endZ?: number;
  endYawDeg?: number;
  widthM: number;
  heightM: number;
  depthM: number;
  colorHex: string;
  isSingletonSnoopy?: boolean;
  isHeroVehicle?: boolean;
  isFurnitureBase?: boolean;
}

export interface StageCameraKeyframeSpec {
  focalMm: 24 | 28 | 35 | 50 | 65 | 85;
  legacyMacroFocalMm?: 24 | 28 | 35 | 50 | 65 | 85;
  markA: {
    pos: [number, number, number];
    target: [number, number, number];
  };
  markB: {
    pos: [number, number, number];
    target: [number, number, number];
  };
  legacyMacroMark?: {
    pos: [number, number, number];
    target: [number, number, number];
  };
  cutawayEnabled: boolean;
  noCutInClampEnabled: boolean;
}

export interface StageLocationLayoutSpec {
  locationKey: string;
  locationName: string;
  compoundFamilyName: string;
  relatedToLocationKey?: string | null;
  worldArchetype: ProceduralWorldArchetypeId;
  maxSnoopyPlushCount?: number;
  zones: StageRoomZoneSpec[];
  fixedProps: StagePropPlacement[];
  supportSurfaces?: StageSupportSurfaceRect[];
  urbanCorridor?: ProceduralUrbanCorridorSpec;
  backdropBinding?: StageMultiplaneBackdropBinding;
  blueprintSubmittedAtIso?: string;
  linkedSubSetId?: string;
  wallPlateRelPathsByClock?: Partial<Record<'DAY' | 'DUSK' | 'NIGHT', string>>;
}

export interface LockedShotStageRecord {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  stageFrameTier: StageFrameApprovalTier;
  flowInputMode: FlowVideoInputMode;
  activeZoneKey: string;
  camera: StageCameraKeyframeSpec;
  actors: StageActorPlacement[];
  stageProps: StagePropPlacement[];
  directorArrows?: StageDirectorArrowStroke[];
  transitionBridge?: TwoShotNaturalTransitionBridge | null;
  flowVoiceCarryoverHandles: `@${string}`[];
  startStageRefRelPath: string;
  endStageRefRelPath?: string;
  startDocLink?: PlateDocLinkRecord;
  endDocLink?: PlateDocLinkRecord;
  directorArrowsDocLink?: PlateDocLinkRecord;
  thumbnailDataUrl?: string;
  plainStagingOverrideLine: string;
  nanoBananaKeyframePrompt: string;
  hasTissueGravityDrop?: boolean;
  ruleGuardrailNote?: string;
  spokenDialoguePreview?: {
    speechMode: 'MOS' | 'V.O.' | 'LIP-SYNC';
    speaker?: string;
    line?: string;
  };
  lockedAtIso: string;
}

export interface ArtCraftStage3dObjectJson {
  uuid: string;
  type: 'Scene' | 'Group' | 'Mesh' | 'PerspectiveCamera' | 'DirectionalLight' | 'HemisphereLight';
  name: string;
  position: [number, number, number];
  rotationEulerRad: [number, number, number];
  scale: [number, number, number];
  userData: Record<string, string | number | boolean | null>;
  children?: ArtCraftStage3dObjectJson[];
}

export type ShotEnvironmentBucketRole =
  | 'BUCKET_1_MA_PILLOW'
  | 'BUCKET_2_INT_WINDOW_DOOR'
  | 'BUCKET_3_EXT_MULTIPLANE';

export interface AnimeEnvironmentClusterRecord {
  clusterId: string;
  clusterLabel: string;
  exteriorWorldKey: string;
  eraSeason: string;
  lightingClock: 'DAY' | 'DUSK' | 'NIGHT';
  weatherPresetId: string;
  seed: number;
  worldArchetype: ProceduralWorldArchetypeId;
  sceneNumbers: number[];
  speciesMix: string[];
  urbanCorridor?: ProceduralUrbanCorridorSpec;
  weatherVector: readonly number[];
  sunRgb: [number, number, number];
  shadowRgb: [number, number, number];
  worldContinuityPromptBlock: string;
  compositeRelPath: string;
  skyRelPath: string;
  horizonPolesRelPath: string;
  treesGrassRelPath: string;
  facadeAtlasRelPath?: string;
  thumbnailDataUrl?: string;
  approved: boolean;
  approvedAtIso?: string;
}

export interface ArtCraftShotProductionSpec {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  stageFrameTier: StageFrameApprovalTier;
  flowInputMode: FlowVideoInputMode;
  image1StageRefRelPath: string;
  image2ArrivalStageRefRelPath?: string;
  transitionBridge?: TwoShotNaturalTransitionBridge | null;
  voiceLockedCharacterHandles: `@${string}`[];
  assignedVoiceNamesByHandle: Record<string, string>;
  dryDialogueStemRelPath?: string;
  mezzanine4kRelPath: string;
  compiledMotionOnlyFlowPrompt: string;
  pureAudioLine: string;
  passesAll8SafetyRules: boolean;
  updatedAtIso: string;
}

export interface OneSwoopDirectorPatchSpec {
  projectId?: string;
  autoHealAudioAndMultiBeat?: boolean;
  approveAllThreeJsBlockouts?: boolean;
  voiceLocksToSet?: Record<string, { flowUiAssignedVoiceName: string; primaryHandle?: `@${string}` }>;
  plateScopeLinks?: Array<{
    sceneNumber: number;
    slotNumber: 1 | 2 | 3;
    scope: PlateApplyScope;
    handle: `@${string}`;
    filename: string;
    label: string;
  }>;
  transitionBridgesToLink?: TwoShotNaturalTransitionBridge[];
}
