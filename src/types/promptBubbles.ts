// SPDX-License-Identifier: Apache-2.0

export type BubbleCategoryId =
  | 'visual_style'
  | 'cutting_rhythm'
  | 'story_beat'
  | 'camera_motion'
  | 'film_discipline'
  | 'character_look'
  | 'location_lighting'
  | 'props_locks'
  | 'audio_dialogue'
  | 'previz_3d'
  | 'wildcard_custom';

export type BubbleAuthorityMode =
  | 'blend_both'
  | 'lock_exact_prompt'
  | 'description_guides_ai';

export type BlenderCameraRigMode =
  | 'tripod_locked'
  | 'handheld_phone_track'
  | 'dolly_pan_track';

export type DialogueDeliveryType =
  | 'onscreen'
  | 'offscreen_os'
  | 'voiceover_vo'
  | 'vocal_nonverbal'
  | 'silent';

export type VoiceoverFlowMode = 'nle_track' | 'scratch_flow';

export type StudioPromptMode = 'flow_2d' | 'blender_3d';

export type LightingClock = 'DAY' | 'DUSK' | 'NIGHT';

export type FlowSlotTargetAngle =
  | 'auto'
  | 'exterior_closed'
  | 'all_open_rig'
  | 'interior_cabin'
  | 'closeup_detail'
  | 'arm_hand_wrist_detail';

export type PropRoutingBucket =
  | 'hero_vehicle'
  | 'baked_on_character'
  | 'baked_on_location'
  | 'handheld_prop';

export interface BoundFlowReferenceSlot {
  slotNumber: 1 | 2 | 3;
  slotRole:
    | 'location_master'
    | 'character_primary_master'
    | 'character_secondary_master'
    | 'vehicle_or_prop_master';
  roleLabel: string;
  handle: `@${string}`;
  label: string;
  /** Human-readable UI plate identifier (zero folder paths, zero .png filenames) */
  humanDisplayBadge: string;
  plateNumber?: string;
  shortSubjectLabel?: string;
  shortLookOrRoleLabel?: string;
  masterFilename: string;
  fullFileName?: string;
  thumbnailDataUrl?: string;
  lightingClock: LightingClock | 'OUTFIT';
  targetAngle: FlowSlotTargetAngle;
  resolvedAngleCue: string;
  isVehicleOrCabinSubject: boolean;
  isLinkedFile?: boolean;
  linkedPlateId?: string;
  linkedAssetId?: string;
  windowCompositingCue?: string;
  routingBucket?: PropRoutingBucket;
}

export interface DeferredHandheldPropCue {
  handle: `@${string}`;
  label: string;
  propsMasterFilename: string;
  characterHandle: `@${string}` | null;
  characterLabel: string | null;
}

export interface ShotPlainStagingGuide {
  /** Plain-English room, exterior, or vehicle-cabin staging + lighting clock (zero filenames/paths) */
  locationOrCabinLine: string;
  /** Plain-English character blocking, wardrobe, and handheld-prop cue (zero filenames/paths) */
  charactersAndPropsLine: string;
  /** Bucket B wearables baked onto character plate (0 extra slots) */
  suppressedWearables: string[];
  /** Bucket C fixed room/wall/furniture props baked onto room plate (0 extra slots) */
  suppressedRoomProps: string[];
  /** Bucket D handheld prop deferred on 2+ character shots so Inspector offers 4s close-up cutaway */
  deferredHandheldProp: DeferredHandheldPropCue | null;
  /** Bucket A INT. VEHICLE #FAF5E8 window-compositing instruction */
  windowCompositingCue: string | null;
}

export interface ShotDialogueLine {
  id: string;
  speaker: string;
  speakerHandle?: `@${string}`;
  parenthetical?: string;
  text: string;
  deliveryType: Exclude<DialogueDeliveryType, 'silent'>;
}

export interface PromptBubble {
  id: string;
  category: BubbleCategoryId;
  subCategory?: string;
  /** Short friendly artist chip label */
  label: string;
  /** Concise Stage-1 fill-in-the-blank phrase or @Handle token for 2D Flow / Reference Briefs */
  promptClause: string;
  /** Plain-English artist notes on visual look, feel, motion, lighting, continuity rule, or why this reference fits */
  artistDescription: string;
  /** Dedicated low-poly 3D primitive / bone-rig / phone-camera translation for Blender + Higgsfield 3D Previz */
  blenderClause?: string;
  /** Controls how the compiler prioritizes promptClause vs. artistDescription */
  authorityMode: BubbleAuthorityMode;
  /** True when created via "+ Other / Custom..." */
  isCustomOther?: boolean;
  /** User-supplied custom bubble name when isCustomOther is true */
  customTitle?: string;
  /** Links to one of the 24 curated FilmDisciplineSpec entries */
  filmDisciplineId?: string;
  /** Optional @Ingredient handle token associated with this bubble */
  handleRef?: `@${string}`;
  /** Optional scene numbers scope */
  sceneNumbers?: number[];
  /** Optional focal length mm override for 3D camera rig */
  blenderFocalMm?: string;
  /** Optional 3D camera rig mode */
  blenderCameraRig?: BlenderCameraRigMode;
  /** True when bubble acts as an affirmative continuity/negative surface lock */
  isNegativeOrContinuityLock?: boolean;
}

export type BlenderCamId = 'CAM_A' | 'CAM_B' | 'CAM_C' | 'CAM_D' | 'CAM_E';

export interface BlenderWorldSetSpec {
  worldSetId: string;
  worldHandle: `@${string}`;
  locationName: string;
  blenderCollectionName: string;
  sceneNumbers: number[];
  lightingVariants: LightingClock[];
  greyboxSpec: string;
  worldSetPrompt: string;
}

export interface BlenderCameraPoolEntry {
  camId: BlenderCamId;
  roleLabel: string;
  canonicalFocalMm: number;
  rigMode: BlenderCameraRigMode;
  eyelineAxis: string;
  shotNumbers: number[];
  firstShotId: string;
}

export interface BlenderSceneStageSpec {
  sceneNumber: number;
  sceneCode: string;
  worldSetId: string;
  worldHandle: `@${string}`;
  worldCollectionName: string;
  sharedSceneNumbers: number[];
  lightingRigLabel: string;
  castRigs: Array<{ handle: `@${string}`; label: string; isCat: boolean }>;
  propProxies: Array<{ handle: `@${string}`; label: string }>;
  cameraPool: BlenderCameraPoolEntry[];
  worldSetPrompt: string;
  stageLightingAndCastPrompt: string;
}

export interface BlenderPrevizSections {
  worldSetRef: string;
  cameraTrack: string;
  characterRig: string;
}

export type FilmDisciplineGroup =
  | 'global_baseline'
  | 'grief_family_animals_memory'
  | 'momentum_vo_youth_irony';

export interface FilmDisciplineSpec {
  id: string;
  filmTitleYear: string;
  group: FilmDisciplineGroup;
  whyDiscipline: string;
  /** Pure visual, pacing, color, and framing translation with ZERO copyrighted film titles */
  flowVisualTranslation: string;
  /** Dedicated 3D camera rig, lens mm, and Higgsfield tracking instructions */
  blenderCameraTranslation: string;
  blenderFocalMm: string;
  blenderRigMode: BlenderCameraRigMode;
  keywords: string[];
  sceneHints: number[];
}

export type RenderSafetyIssueCode =
  | 'QUOTES_IN_DIALOGUE'
  | 'WORD_RATE_EXCEEDED'
  | 'CLOSED_LIP_VO_VIOLATION'
  | 'TOO_MANY_HANDLES'
  | 'MULTI_CAMERA_OR_SPEED_DRIFT'
  | 'NEGATIVE_TOKEN_POISONING'
  | 'WORD_COUNT_OUT_OF_BAND'
  | 'COPYRIGHTED_TITLE_LEAK'
  | 'MESH_OR_3D_WORD_LEAK'
  | 'PAINT_2D_WORD_LEAK';

export type RenderSafetySeverity = 'fixed' | 'warning' | 'blocker';

export interface RenderSafetyIssue {
  code: RenderSafetyIssueCode;
  severity: RenderSafetySeverity;
  target: 'flow' | 'blender' | 'both';
  message: string;
  splitSuggestion?: string[];
}

export interface RenderSafetyReport {
  isRenderSafe: boolean;
  flowWordCount: number;
  spokenWordCount: number;
  spokenWordCap: number;
  activeHandleCount: number;
  needsMultiClipSplit: boolean;
  splitSegments: string[];
  autoFixedRules: string[];
  issues: RenderSafetyIssue[];
}

export interface DualCompiledShotPrompts {
  shotId: string;
  bubbles: PromptBubble[];
  compiledFlowPrompt: string;
  plainDirectionPrompt?: string;
  compiledBlenderPrompt: string;
  blenderSections: BlenderPrevizSections;
  renderSafetyReport: RenderSafetyReport;
  hasArtistEdits?: boolean;
}

export interface DualCompiledScenePrompts {
  sceneNumber: number;
  sceneCode: string;
  sceneBubbles: PromptBubble[];
  combinedFlowScenePrompt: string;
  combinedBlenderScenePrompt: string;
  shots: DualCompiledShotPrompts[];
  sceneSafetySummary: {
    totalShots: number;
    safeShots: number;
    splitWarningsCount: number;
    totalAutoFixes: number;
    hasBlockers: boolean;
  };
}

export interface ChunkedDualCompileProgress {
  completedScenes: number;
  totalScenes: number;
  percent: number;
}
