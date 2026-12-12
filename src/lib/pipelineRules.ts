// SPDX-License-Identifier: Apache-2.0
import {
  formatCastVisualsLine,
  type CutawayTier,
  type EditorialLens,
} from './movieBibleData';

export enum SpeechMode {
  NONE = 'none',
  ONSCREEN_LIP_SYNC = 'onscreen_lip_sync',
  OFFSCREEN_VOICEOVER = 'offscreen_voiceover',
}

export enum PromptProfile {
  ENRICHED_GHIBLI = 'enriched_ghibli',
  BASELINE = 'baseline',
}

export enum CelCadence {
  ONES_24FPS = 'ones',
  TWOS_12IN24 = 'twos',
  ADAPTIVE_TWOS = 'adaptive_twos',
}

export enum ShotScale {
  WIDE = 'wide',
  MEDIUM_WIDE = 'medium_wide',
  MEDIUM = 'medium',
  MEDIUM_CLOSE = 'medium_close',
  CLOSE_UP = 'close_up',
  EXTREME_CLOSE = 'extreme_close',
}

export enum PropTrajectoryMode {
  STATIC_IN_PLACE = 'static_in_place',
  RETAINED_IN_HAND = 'retained_in_hand',
  EXIT_FRAME_CLEAN = 'exit_frame_clean',
  ENTER_FROM_OFFSCREEN = 'enter_from_offscreen',
  HAND_PUPPETED_ARC = 'hand_puppeted_arc',
}

export enum VoiceContinuityStrategy {
  EXTERNAL_UNIFIED_STEM = 'external_unified_stem',
  INLINE_LOCKED_TIMBRE = 'inline_locked_timbre',
}

export enum ImprovementCategory {
  ALL = 'all',
  CONTINUITY_PHYSICS = 'continuity_physics',
  MOTION_DEPTH = 'motion_depth',
  FFMPEG_MEDIA = 'ffmpeg_media',
  DATA_MODEL = 'data_model',
  PROMPT_GUARDS = 'prompt_guards',
  CLI_TESTING = 'cli_testing',
}

export interface VoiceProfileSpec {
  characterId: string;
  displayName: string;
  timbreDescriptor: string;
}

export const VOICE_PROFILES: Record<string, VoiceProfileSpec> = {
  freddie: {
    characterId: 'freddie',
    displayName: "Alfredo 'Freddie' Flores (17-18)",
    timbreDescriptor:
      'same consistent 17-year-old Mexican-American teen boy narrator voice across all cuts: warm mid-baritone-tenor slightly congested in July 1981 scenes and clear-voiced later, wry reflective conversational cadence, close dry studio microphone acoustics',
  },
  irene: {
    characterId: 'irene',
    displayName: 'Irene Flores (early 40s)',
    timbreDescriptor:
      'warm authoritative Mexican-American mother in her early 40s, crisp alto-mezzo projection calling down a wood-floored hallway, brisk affectionate exasperation',
  },
  lorene: {
    characterId: 'lorene',
    displayName: 'Lorene Flores (12)',
    timbreDescriptor:
      'bright energetic 12-year-old girl voice, cheerful playful inflection calling back from her bedroom doorway',
  },
  esperanza: {
    characterId: 'esperanza',
    displayName: 'Esperanza Flores (14)',
    timbreDescriptor:
      'sharp expressive 14-year-old Mexican-American teen girl alto, proud older-sister poise with quick sibling teasing',
  },
  jose: {
    characterId: 'jose',
    displayName: 'Jose Flores (mid-40s)',
    timbreDescriptor:
      'grounded mid-40s Mexican-American factory mechanic baritone, unhurried dry warmth, weathered shop-floor resonance',
  },
  wilfredo: {
    characterId: 'wilfredo',
    displayName: 'Wilfredo Flores (29 / late 60s)',
    timbreDescriptor:
      'courtly Mexico City-educated constitutional lawyer baritone, dignified formal diction with crisp Spanish-inflected cadence',
  },
  landesman: {
    characterId: 'landesman',
    displayName: 'Mr. Landesman (late 40s)',
    timbreDescriptor:
      'weary caring late-40s public high school art teacher baritone, pragmatic raspy classroom projection',
  },
  consuelo: {
    characterId: 'consuelo',
    displayName: 'Mrs. Consuelo Fernandez (50s)',
    timbreDescriptor:
      'warm maternal 50s Mexican-American neighbor contralto, expressive bilingual Spanish-English cadence',
  },
  tilda: {
    characterId: 'tilda',
    displayName: "Aunt Matilda 'Tilda' Flores (74)",
    timbreDescriptor:
      'frail yet iron-willed 74-year-old Mexico City matriarch alto, aristocratic Spanish-accented English with dry wit',
  },
  callen: {
    characterId: 'callen',
    displayName: 'John J. Callen (early 70s)',
    timbreDescriptor:
      'commanding early-70s Orange County probate attorney bass-baritone, clipped courtroom projection and dry patrician gravel',
  },
  ray: {
    characterId: 'ray',
    displayName: 'Ray Prieto (17)',
    timbreDescriptor:
      'affable 17-year-old Santa Amelia letterman tenor-baritone, hesitant loyal inflection',
  },
  artie: {
    characterId: 'artie',
    displayName: 'Artie Lopez (17)',
    timbreDescriptor:
      'quick-mouthed wiry 17-year-old Santa Amelia teen tenor, sharp defensive streetwise snap',
  },
  george: {
    characterId: 'george',
    displayName: 'George Fleischer (50s)',
    timbreDescriptor:
      'blustery 50s showroom car salesman baritone shifting from patronizing sneer to hushed deference',
  },
  grober: {
    characterId: 'grober',
    displayName: 'Andy Grober (early 70s)',
    timbreDescriptor:
      'booming genial early-70s dealership owner baritone, polished Chamber-of-Commerce warmth',
  },
  castillo: {
    characterId: 'castillo',
    displayName: 'Generalissimo Alfonso Alondra y Castillo (62)',
    timbreDescriptor:
      'velvet-quiet lethal 62-year-old Latin American head-of-state baritone, clipped West Point English and aristocratic Castilian Spanish',
  },
  roddie: {
    characterId: 'roddie',
    displayName: "Roderigo 'Roddie' Alondra y Castillo (18)",
    timbreDescriptor:
      'silky aristocratic 18-year-old prep-school baritone, controlled low-volume precision with patrician Latin American cadence',
  },
  schuler: {
    characterId: 'schuler',
    displayName: 'Dean Allen Schuler (late 50s)',
    timbreDescriptor:
      'dry nasal late-50s academic dean tenor-baritone, pompous measured Socratic cadence',
  },
  lester: {
    characterId: 'lester',
    displayName: 'Lester Worthington (18)',
    timbreDescriptor: 'broad country-club Southern drawl baritone, 18-year-old prep senior',
  },
  hargrove: {
    characterId: 'hargrove',
    displayName: 'Mrs. Hargrove (40s)',
    timbreDescriptor:
      'bright brisk 40s boarding-house matron mezzo-soprano, cheerful etiquette-coach crispness',
  },
  lenny: {
    characterId: 'lenny',
    displayName: "Leonard 'Lenny' Rosenfeld (20-21)",
    timbreDescriptor:
      'rapid-fire crisp Eastern-educated 20-year-old baritone-tenor, theatrical wit masking raw vulnerability',
  },
  harry: {
    characterId: 'harry',
    displayName: 'Harry Rosenfeld (52)',
    timbreDescriptor:
      'smooth authoritative 52-year-old Hollywood studio chairman baritone, effortless executive calm',
  },
  dong: {
    characterId: 'dong',
    displayName: 'Dong (21)',
    timbreDescriptor:
      'quiet composed 21-year-old Vietnamese-American physics student tenor, dry understated warmth',
  },
  schwartzberg: {
    characterId: 'schwartzberg',
    displayName: 'Mr. Herman Schwartzberg (early 50s)',
    timbreDescriptor:
      'deeply humane early-50s New York painter baritone, nervous classroom stammer in groups giving way to fluent passionate clarity one-on-one',
  },
  natalie: {
    characterId: 'natalie',
    displayName: 'Natalie Simpson (17-18)',
    timbreDescriptor:
      'poised luminous 17-year-old Black-and-Chinese-American alto-mezzo, dry Westside wit and earnest emotional directness',
  },
  arthur: {
    characterId: 'arthur',
    displayName: 'Arthur Simpson (52)',
    timbreDescriptor:
      'measured resonant 52-year-old bank president bass-baritone, self-made View Park authority',
  },
  eleanor: {
    characterId: 'eleanor',
    displayName: 'Eleanor Chen-Simpson (49)',
    timbreDescriptor:
      'crisp velvet-steel 49-year-old municipal-bond partner alto, appellate courtroom precision',
  },
  ensemble: {
    characterId: 'ensemble',
    displayName: 'Supporting Day Player',
    timbreDescriptor:
      'naturalistic period 1981 supporting character voice with clean room-matched acoustics',
  },
};

export const TRAJECTORY_GUIDANCE_TEXT: Record<PropTrajectoryMode, string> = {
  [PropTrajectoryMode.STATIC_IN_PLACE]:
    'Props remain stably anchored in place with zero teleportation.',
  [PropTrajectoryMode.RETAINED_IN_HAND]:
    "Prop continuity lock: keep held tool/plush continuously gripped in the character's hand through the final frame (never set down and abandon mid-shot, preventing Frame-0 snap-back).",
  [PropTrajectoryMode.EXIT_FRAME_CLEAN]:
    'Frame-exit lock: continuous irreversible linear trajectory past the frame border; once the prop or actor crosses out of frame, it stays 100% off-screen through the closing frame with no reversal or re-entry.',
  [PropTrajectoryMode.ENTER_FROM_OFFSCREEN]:
    'Ballistic entry lock: Frame 0 starts clear with zero mid-air hovering object; object enters briskly from off-screen on a weighted downward 9.8 m/s2 trajectory and stays settled with no bounce-back.',
  [PropTrajectoryMode.HAND_PUPPETED_ARC]:
    "Hand-puppeted prop lock: plush remains physically gripped in the child's hands 100% of frames while swooped/banked in pretend flight (never self-levitating or detaching), then actor and plush exit the doorway together on an irreversible path.",
};

export interface DepthStagingSpec {
  foreground: string;
  midground: string;
  background: string;
  lightingAndDof: string;
  environmentalClock: string;
}

export interface TimedBeatSpec {
  window: string;
  phase: 'anticipation' | 'real_time_action' | 'frame_exit' | 'ma_hold';
  instruction: string;
}

export const STRICT_4K_15S_24FPS_ONLY = true;

export interface VideoSpecOverride {
  width?: number;
  height?: number;
  durationSec?: number;
  fps?: number;
  reason?: string;
}

export interface VideoFfprobeMetadata {
  width: number;
  height: number;
  rFrameRate: string;
  nbFrames: number;
  durationSec: number;
  sampleRateHz?: number | null;
  sar?: string;
}

export interface VideoFfprobeGateResult {
  valid: boolean;
  status: 'COMPLETED_LOCKED' | 'FAILED_SPEC_GATE';
  errors: string[];
  targetWidth: number;
  targetHeight: number;
  targetFps: number;
  targetDurationSec: number;
  targetFrames: number;
}

export interface AnimationRulesConfig {
  clipDurationSec: number;
  maxImageReferencesPerClip: number;
  allowPan: boolean;
  allowTilt: boolean;
  allowZoom: boolean;
  allowTextWritingOnPaper: boolean;
  allowTransitionsOrDissolves: boolean;
  forbidIndoorWeatherDebris: boolean;
  maxSnoopyPlushCount: number;
  promptProfile: PromptProfile;
  voiceContinuityStrategy: VoiceContinuityStrategy;
  allowCutIns?: boolean;
  strict4k15s24fpsOnly?: boolean;
  allowSlowMotionInGeneration?: boolean;
  linearChronologicalGeneration?: boolean;
  enforceComposedKeyframeBridge?: boolean;
  multiplane2DLock?: boolean;
  midMotionNegativeSurfaceLock?: boolean;
  singleMicroStrokeInsertLock?: boolean;
  diegeticFoleyOnlyLock?: boolean;
  videoSpecOverride?: VideoSpecOverride | null;
}

export interface CutAnimationSpec {
  cutId: string;
  title: string;
  singleKeyframeRef: string;
  actionPrompt: string;
  spokenLine: string | null;
  speechMode: SpeechMode;
  voiceProfileId: string;
  framingLens: string;
  shotScale: ShotScale;
  isInterior: boolean;
  canonicalRoomRef: string;
  canonicalPropRefs: string[];
  characterLookRefs: string[];
  propTrajectory: PropTrajectoryMode;
  frame0PlateRule: string;
  exitOrEntryVector: string;
  depthStaging: DepthStagingSpec;
  timedBeats: TimedBeatSpec[];
  microActingNote: string;
  recommendedCelCadence: CelCadence;
  cutawayTier?: CutawayTier;
  saySeeTrigger?: string | null;
  bridgePurpose?: string | null;
  referenceHighlightRef?: string | null;
  editorialLens?: EditorialLens;
}

export interface BestPracticeImprovement {
  id: string;
  category: Exclude<ImprovementCategory, ImprovementCategory.ALL>;
  categoryLabel: string;
  severity: 'Critical' | 'High' | 'Medium';
  originalLines: string;
  title: string;
  problemSummary: string;
  bestPracticeFix: string;
  beforeCode: string;
  afterCode: string;
}

export interface ClipInputSimulation {
  id: string;
  filename: string;
  width: number;
  height: number;
  durationSec: number;
  hasAudio: boolean;
  voStemFilename?: string | null;
  speechMode?: SpeechMode;
  trimStartSec?: number | null;
  trimEndSec?: number | null;
}

export interface MotionDepthAudit {
  dampingAdverbs: string[];
  hasThreePlaneDepth: boolean;
  hasTimestampedBeats: boolean;
  hasMaHoldWindow: boolean;
  hasMicroActingOverlap: boolean;
  shotScale: ShotScale;
  propTrajectory: PropTrajectoryMode;
  hasFrame0PlateRule: boolean;
}

export interface PromptValidationResult {
  valid: boolean;
  compiledPrompt: string | null;
  errors: string[];
  checkedGuards: {
    label: string;
    passed: boolean;
    detail: string;
  }[];
  motionAudit: MotionDepthAudit;
}

export interface SceneContinuityAudit {
  sameRoomTransitions: {
    fromCut: string;
    toCut: string;
    room: string;
    fromScale: ShotScale;
    toScale: ShotScale;
    steppedCleanly: boolean;
  }[];
  scaleStepWarnings: string[];
  voiceProfileWarnings: string[];
  exitOrEntryCuts: string[];
}

export const DEFAULT_ANIMATION_RULES: AnimationRulesConfig = {
  clipDurationSec: 15,
  maxImageReferencesPerClip: 1,
  allowPan: false,
  allowTilt: false,
  allowZoom: false,
  allowTextWritingOnPaper: false,
  allowTransitionsOrDissolves: false,
  forbidIndoorWeatherDebris: true,
  maxSnoopyPlushCount: 1,
  promptProfile: PromptProfile.ENRICHED_GHIBLI,
  voiceContinuityStrategy: VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM,
  allowCutIns: false,
  strict4k15s24fpsOnly: STRICT_4K_15S_24FPS_ONLY,
  allowSlowMotionInGeneration: false,
  linearChronologicalGeneration: true,
  enforceComposedKeyframeBridge: true,
  multiplane2DLock: true,
  midMotionNegativeSurfaceLock: true,
  singleMicroStrokeInsertLock: true,
  diegeticFoleyOnlyLock: true,
  videoSpecOverride: null,
};

export const LEGACY_SCENE_01_17_CUTS: CutAnimationSpec[] = [
  {
    cutId: '00',
    title: 'Bedroom master',
    singleKeyframeRef: 'fh-freddie-bedroom-master',
    actionPrompt:
      'Wide locked shot of teen boy sketching at sunlit oak desk under open car-free casement window.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Wide · 24 mm',
    shotScale: ShotScale.WIDE,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-bedroom-4walls-01',
    canonicalPropRefs: ['fh-freddie-desk-window-01', 'fh-prop-grocery-sack-01'],
    characterLookRefs: ['look-alfredo-freddie-flores-01', 'fh-freddie-full-arms-01'],
    propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
    frame0PlateRule:
      'Freddie seated in wooden desk chair with vine charcoal held in right hand; brown grocery sack on floor beside chair; open casement window car-free.',
    exitOrEntryVector: '',
    depthStaging: {
      foreground:
        'Dark shadowed oak doorway edge on frame left and warm dust motes in diagonal sunbeam',
      midground:
        'Sharp cel focus on Freddie (17, white crew tee, smudged knuckles) hunched dynamically at sunlit oak desk',
      background:
        'Open car-free casement window with sheer white curtain hem breathing faintly and Maple Street palms outside',
      lightingAndDof:
        'Deep 24mm architectural focus with warm amber July key light and cool cel shadow bounce',
      environmentalClock:
        'Lazy sunlit dust motes contrasting crisp real-time sketching strokes; zero indoor wind debris',
    },
    timedBeats: [
      {
        window: '00:00-00:04',
        phase: 'anticipation',
        instruction:
          'Freddie leans in over the desk, eyes darting between his left knuckles and the cream sheet.',
      },
      {
        window: '00:04-00:10',
        phase: 'real_time_action',
        instruction:
          'Right hand executes three brisk vine-charcoal strokes at natural real-time speed while keeping charcoal gripped.',
      },
      {
        window: '00:10-00:15',
        phase: 'ma_hold',
        instruction:
          'Freddie props his chin on his left palm with charcoal still pinched in right fingers, holding still.',
      },
    ],
    microActingNote:
      'Collar of white crew tee shifts half a beat after Freddie leans onto his palm.',
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '01',
    title: 'Charcoal tip',
    singleKeyframeRef: 'fh-cut01-charcoal-tip',
    actionPrompt:
      'Locked 15-degree macro desktop skim; right hand poised with vine charcoal above toothy cream paper then pulls one crisp dry contour line and exits frame right.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Extreme close · 85 mm macro',
    shotScale: ShotScale.EXTREME_CLOSE,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-desk-window-01',
    canonicalPropRefs: ['fh-prop-vine-charcoal-01', 'fh-prop-charcoal-sketch-01'],
    characterLookRefs: ['look-alfredo-freddie-flores-01', 'fh-freddie-full-arms-01'],
    propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
    frame0PlateRule:
      '85mm macro close-up of right fingertips gripping vine charcoal 3mm above cream paper tooth.',
    exitOrEntryVector: 'exits_frame_right',
    depthStaging: {
      foreground:
        'Out-of-focus foreground edge of yellow pencil and fine charcoal dust grains on textured paper tooth',
      midground:
        'Tack-sharp macro focus on charcoal-smudged fingertips and tapered black vine charcoal tip',
      background:
        'Softly blurred oak desk grain and sunlit window rim bokeh in shallow 85mm depth of field',
      lightingAndDof:
        'Shallow 85mm macro DOF with raking side sunlight catching paper grain and carbon flecks',
      environmentalClock:
        'Tiny loose charcoal flecks settling immediately on paper tooth after stroke',
    },
    timedBeats: [
      {
        window: '00:00-00:03',
        phase: 'anticipation',
        instruction:
          'Fingers make one crisp grip adjustment on the vine charcoal stick 3mm above the sheet.',
      },
      {
        window: '00:03-00:07',
        phase: 'real_time_action',
        instruction:
          'Snappy real-time wrist pull draws one bold dry charcoal contour line across paper, shedding tiny carbon flecks.',
      },
      {
        window: '00:07-00:15',
        phase: 'frame_exit',
        instruction:
          'Hand and vine charcoal lift cleanly and exit off-frame right, leaving a still macro hold on the fresh charcoal line.',
      },
    ],
    microActingNote:
      'Clean hand exit off-frame right makes cutting into the overhead drawing effortless.',
    recommendedCelCadence: CelCadence.ADAPTIVE_TWOS,
  },
  {
    cutId: '02',
    title: 'The drawing',
    singleKeyframeRef: 'fh-cut02-overhead-drawing',
    actionPrompt:
      'Locked 90-degree overhead close-up of working-forearms charcoal sheet weighted flat on sunlit oak desk with eraser, 3 charcoal sticks, and yellow pencil; zero text.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Overhead close · 50 mm',
    shotScale: ShotScale.CLOSE_UP,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-desk-window-01',
    canonicalPropRefs: [
      'fh-prop-charcoal-sketch-01',
      'fh-prop-kneaded-eraser-01',
      'fh-prop-vine-charcoal-01',
      'fh-prop-yellow-pencil-01',
    ],
    characterLookRefs: [],
    propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
    frame0PlateRule:
      'Top-down close-up of charcoal forearm sketch flat on oak desk; no hands in Frame 0 so nothing snaps back.',
    exitOrEntryVector: 'enters_and_exits_bottom',
    depthStaging: {
      foreground: 'Warm shadow edge of window mullion bar crossing upper rim of desk',
      midground:
        'Sharp top-down cel focus on cream drawing paper weighted flat at corners by 3 vine sticks, kneaded eraser, and yellow pencil; zero text',
      background: 'Rich warm oak desktop grain framing all four borders of the heavy drawing sheet',
      lightingAndDof: 'Crisp 50mm tabletop focus with warm afternoon sunlight',
      environmentalClock:
        'Faint sunlit window-mullion shadow shifting subtly across top oak border; paper stays flat',
    },
    timedBeats: [
      {
        window: '00:00-00:04',
        phase: 'ma_hold',
        instruction:
          'Clean overhead close-up of the anatomical forearm charcoal study lying flat on oak grain.',
      },
      {
        window: '00:04-00:08',
        phase: 'real_time_action',
        instruction:
          "Freddie's right fingertips enter from bottom frame edge, flick two loose charcoal crumbs off the knuckle line, and withdraw cleanly out of frame bottom.",
      },
      {
        window: '00:08-00:15',
        phase: 'ma_hold',
        instruction: 'Unobstructed overhead hold on the charcoal study with zero text on paper.',
      },
    ],
    microActingNote: 'Hand enters and exits bottom edge cleanly rather than lingering in-frame.',
    recommendedCelCadence: CelCadence.ADAPTIVE_TWOS,
  },
  {
    cutId: '03',
    title: 'Freddie studies his hand',
    singleKeyframeRef: 'fh-cut03-studies-hand',
    actionPrompt:
      'Locked reverse desk-height medium-close shot; teen boy squints at his raised left hand with full arm in frame, flexing fingers and knuckles.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Reverse medium-close · 50 mm',
    shotScale: ShotScale.MEDIUM_CLOSE,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-bedroom-4walls-01',
    canonicalPropRefs: [],
    characterLookRefs: ['look-alfredo-freddie-flores-01', 'fh-freddie-full-arms-01'],
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule:
      'Freddie seated at desk raising bare left arm and hand in front of squinting face; full arm visible.',
    exitOrEntryVector: '',
    depthStaging: {
      foreground: 'Out-of-focus rim of blue tissue box along bottom desk edge',
      midground:
        "Sharp cel focus on Freddie's raised bare left forearm and flexed knuckles in front of his squinting eyes and pink cold-reddened nose",
      background: 'Softly separated bedroom bookshelves and warm plaster wall in shadow',
      lightingAndDof:
        "50mm medium-shallow DOF rim-lighting Freddie's raised knuckles against darker interior wall",
      environmentalClock: 'Dust motes drifting slowly through sunlit rim-light beam',
    },
    timedBeats: [
      {
        window: '00:00-00:05',
        phase: 'real_time_action',
        instruction:
          'Freddie clenches then splays his raised left fingers briskly once to pop the knuckle tendons.',
      },
      {
        window: '00:05-00:10',
        phase: 'real_time_action',
        instruction:
          'He turns his wrist a quarter-turn, squinting critically with a quick summer-cold sniffle.',
      },
      {
        window: '00:10-00:15',
        phase: 'ma_hold',
        instruction:
          'Left hand holds a taut anatomical pose while his gaze locks on the middle knuckle.',
      },
    ],
    microActingNote:
      'Quick nasal sniffle and brow furrow mid-rotation sell his head cold.',
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '04',
    title: 'The second attempt (eraser snap-back eliminated)',
    singleKeyframeRef: 'fh-cut04-kneaded-eraser',
    actionPrompt:
      'Locked 45-degree close insert; right hand dabs gray kneaded eraser firmly onto sketched knuckles twice, keeps the eraser pinched in fingers, and pulls hand + eraser cleanly out of frame top-right.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: '45° close insert · 65 mm',
    shotScale: ShotScale.CLOSE_UP,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-desk-window-01',
    canonicalPropRefs: ['fh-prop-kneaded-eraser-01', 'fh-prop-charcoal-sketch-01'],
    characterLookRefs: ['fh-freddie-full-arms-01'],
    propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
    frame0PlateRule:
      "ANTI-SNAP-BACK: Gray kneaded eraser starts pinched in Freddie's right thumb/forefinger over the knuckle sketch. NEVER put the eraser down on the desk—keep it pinched in hand as hand + eraser exit top-right together!",
    exitOrEntryVector: 'exits_frame_top_right_holding_eraser',
    depthStaging: {
      foreground: 'Softly blurred vine charcoal sticks in lower-left foreground corner',
      midground:
        "Sharp 65mm close-up on Freddie's right fingertips gripping putty-gray kneaded eraser against sketched charcoal knuckles",
      background: 'Sunlit oak desk grain falling into warm soft focus',
      lightingAndDof:
        '65mm close insert with crisp putty texture and shallow background falloff',
      environmentalClock: 'Warm afternoon sunbeam glinting across paper tooth; zero wind',
    },
    timedBeats: [
      {
        window: '00:00-00:03',
        phase: 'anticipation',
        instruction:
          'Thumb squeezes the gray kneaded eraser once in-hand to form a fresh putty tip.',
      },
      {
        window: '00:03-00:08',
        phase: 'real_time_action',
        instruction:
          'Fingers press and lift the kneaded eraser briskly twice against the charcoal knuckle lines while keeping the eraser firmly gripped.',
      },
      {
        window: '00:08-00:15',
        phase: 'frame_exit',
        instruction:
          'Right hand—still holding the gray kneaded eraser—pulls cleanly up and completely out of frame top-right and does NOT re-enter, leaving a clean static hold on the lightened charcoal knuckles.',
      },
    ],
    microActingNote:
      'Never releasing the eraser on the desk eliminates Frame-0 cross-attention snap-back completely.',
    recommendedCelCadence: CelCadence.ADAPTIVE_TWOS,
  },
  {
    cutId: '05',
    title: 'The sneeze (clean downward off-frame tissue exit)',
    singleKeyframeRef: 'fh-cut05-sneeze',
    actionPrompt:
      'Locked 3/4 desk medium shot; teen boy sneezes, snatches white tissue from blue box, crumples it into his palm, and pitches it downward completely off-frame bottom-right toward the floor.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Medium · 35 mm',
    shotScale: ShotScale.MEDIUM,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-desk-window-01',
    canonicalPropRefs: ['fh-prop-tissue-box-01', 'fh-prop-wadded-tissue-01'],
    characterLookRefs: ['look-alfredo-freddie-flores-01', 'fh-freddie-full-arms-01'],
    propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
    frame0PlateRule:
      'ANTI-SNAP-BACK: Blue tissue box sits at desk corner; desk surface has NO loose wadded tissues. Freddie throws tissue DOWNWARD past bottom-right frame border (never onto the desk!) so it exits frame completely.',
    exitOrEntryVector: 'exits_frame_bottom_right_downward',
    depthStaging: {
      foreground: 'Blue cardboard tissue box at lower-left desk corner in crisp cel linework',
      midground:
        'Freddie at 3/4 angle in desk chair with tousled dark hair and pink cold nose, empty floor drop-zone to his right',
      background: 'Sunlit casement window behind him with sheer curtain hem barely stirring',
      lightingAndDof:
        "35mm medium framing showing Freddie's right arm clear path downward past desk edge",
      environmentalClock: 'Subtle sunlit dust motes contrasting the sudden crisp sneeze',
    },
    timedBeats: [
      {
        window: '00:00-00:03',
        phase: 'anticipation',
        instruction:
          "Freddie's breath hitches sharply, shoulders rising and eyes squeezing shut.",
      },
      {
        window: '00:03-00:08',
        phase: 'real_time_action',
        instruction:
          'Crisp real-time sneeze whips hair forward; hand plucks one white tissue from blue box, wipes nose once, and crushes tissue tightly inside closed fist.',
      },
      {
        window: '00:08-00:11',
        phase: 'frame_exit',
        instruction:
          'Right arm swings below desk level and flicks the wadded tissue briskly DOWNWARD off-screen past the bottom-right frame border (never onto the desktop); tissue stays gone off-screen.',
      },
      {
        window: '00:11-00:15',
        phase: 'ma_hold',
        instruction:
          'Empty-handed right arm rests down on his lap out of sight as Freddie exhales and holds.',
      },
    ],
    microActingNote:
      "Throwing downward past bottom-right border (never onto desk) directly sets up Cut 06's top-left entry.",
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '06',
    title: 'The toss (off-screen top entry at real gravity, zero mid-air hover)',
    singleKeyframeRef: 'fh-cut06-floor-toss',
    actionPrompt:
      'Locked low floor-level close-up of brown kraft grocery sack beside wooden chair legs; empty air at start, then a crumpled white tissue drops briskly from off-screen top-left straight into the sack.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Low close-up · 35 mm',
    shotScale: ShotScale.CLOSE_UP,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-bedroom-4walls-01',
    canonicalPropRefs: ['fh-prop-wadded-tissue-01', 'fh-prop-grocery-sack-01'],
    characterLookRefs: [],
    propTrajectory: PropTrajectoryMode.ENTER_FROM_OFFSCREEN,
    frame0PlateRule:
      'CRITICAL ANTI-HOVER RULE: Frame 0 MUST NOT depict any tissue floating in mid-air! Frame 0 shows ONLY empty sunlit air above the open brown kraft grocery sack beside wooden chair leg.',
    exitOrEntryVector: 'enters_from_offscreen_top_left_fast_gravity',
    depthStaging: {
      foreground: 'Dark silhouette of turned wooden desk-chair leg framing left edge',
      midground:
        'Sharp close-up on creased brown kraft grocery sack mouth sitting on sunlit oak floor planks',
      background: 'Warm bedroom baseboard and soft shadow falloff',
      lightingAndDof:
        '35mm floor-level close-up isolating the open mouth of the kraft grocery sack in a diagonal sunbeam',
      environmentalClock: 'Still sunbeam disturbed briefly by the fast-falling tissue',
    },
    timedBeats: [
      {
        window: '00:00-00:03',
        phase: 'ma_hold',
        instruction:
          'Completely empty sunlit air above the open brown kraft grocery sack on the floor—no mid-air object.',
      },
      {
        window: '00:03-00:04',
        phase: 'real_time_action',
        instruction:
          'A crumpled white tissue enters rapidly from OFF-SCREEN TOP-LEFT under full real-world 9.8 m/s2 gravity (fast 0.6-second drop, zero mid-air floating) and lands straight inside the open brown grocery sack.',
      },
      {
        window: '00:04-00:15',
        phase: 'ma_hold',
        instruction:
          'Kraft paper rim gives one tiny crisp crinkle and rests completely still with the tissue hidden inside.',
      },
    ],
    microActingNote:
      'Starting with empty air in Frame 0 cures slow mid-air hovering completely.',
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '07',
    title: 'July through the window (tight sill-and-desk-corner framing, chair excluded)',
    singleKeyframeRef: 'fh-window-pov-01',
    actionPrompt:
      'Locked medium-close window-sill view framed past the chair over sunlit front corner of oak desk—sketch corner weighted flat under wooden pencil box—out open casement window to car-free Maple Street heat shimmer.',
    spokenLine:
      "If you've never spent July in Santa Amelia, California, with a summer head cold and the air conditioner unplugged, take my word for it: you don't breathe air, you chew it.",
    speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
    voiceProfileId: 'freddie',
    framingLens: 'Medium-close sill · 50 mm',
    shotScale: ShotScale.MEDIUM_CLOSE,
    isInterior: false,
    canonicalRoomRef: 'fh-window-pov-01',
    canonicalPropRefs: ['fh-exterior-street-01', 'fh-freddie-desk-window-01'],
    characterLookRefs: [],
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule:
      'CONTINUITY FIX: Tight 50mm framing from the front window sill forward—desk chair is BEHIND the camera (never shown empty!), and any visible paper corner is weighted under a heavy wooden pencil box so sheets do NOT rustle wildly.',
    exitOrEntryVector: '',
    depthStaging: {
      foreground:
        'Sunlit front oak window sill, brass casement latch, and corner of heavy wooden pencil box holding paper flat (chair completely behind camera)',
      midground:
        'Sun-bleached front yard and empty car-free Maple Street asphalt curb in crisp cel linework',
      background:
        'Row of tall California fan palms and pastel stucco rooftops wavering in golden July heat haze',
      lightingAndDof:
        '50mm medium-close window frame compressing shimmering Maple Street heat waves behind crisp sill latch',
      environmentalClock:
        'Vertical golden heat-haze ripples rising off street asphalt and slow distant palm sway; desk corner stays weighted still',
    },
    timedBeats: [
      {
        window: '00:00-00:05',
        phase: 'real_time_action',
        instruction:
          'Sheer white window-frame edge lifts slightly in warm air while weighted desk corner stays flat and undisturbed.',
      },
      {
        window: '00:05-00:11',
        phase: 'real_time_action',
        instruction:
          'Golden July heat-shimmer waves waver steadily above empty Maple Street asphalt as distant palm fronds sway.',
      },
      {
        window: '00:11-00:15',
        phase: 'ma_hold',
        instruction: 'Sun-drenched neighborhood holds in heavy midsummer stillness.',
      },
    ],
    microActingNote:
      "Tighter 50mm sill framing excludes Freddie's chair completely so he never appears to vanish during his own voiceover.",
    recommendedCelCadence: CelCadence.ONES_24FPS,
    cutawayTier: 'OPTIONAL_MOTIF',
    saySeeTrigger: 'July in Santa Amelia, California',
    bridgePurpose:
      'Visualizes blinding barrio summer heat shimmer outside the casement window while framing past the desk chair.',
    referenceHighlightRef: 'fh-window-pov-01',
  },
  {
    cutId: '08',
    title: 'Unplugged A/C',
    singleKeyframeRef: 'fh-cut08-unplugged-ac',
    actionPrompt:
      'Locked extreme close insert of silent beige wall air conditioner switched OFF with coiled gray cord and dangling two-prong plug beside empty ivory outlet.',
    spokenLine: 'Even healthy, air conditioning stuffs me right up.',
    speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
    voiceProfileId: 'freddie',
    framingLens: 'Extreme close insert · 85 mm',
    shotScale: ShotScale.EXTREME_CLOSE,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-bedroom-4walls-01',
    canonicalPropRefs: [],
    characterLookRefs: [],
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule:
      'Tight 85mm macro-style architectural insert of OFF dial, coiled cord, and unplugged prongs beside empty outlet—no people in frame.',
    exitOrEntryVector: '',
    depthStaging: {
      foreground: 'Floating backlit dust motes drifting close to lens in warm bedroom air',
      midground:
        'Sharp 85mm focus on silent beige wall A/C dial set to OFF, coiled gray cord, and two-prong plug hanging beside empty ivory wall outlet',
      background: 'Warm painted plaster wall with soft diagonal louver shadow',
      lightingAndDof:
        '85mm shallow close-up focus isolating metal plug prongs from soft plaster wall grain',
      environmentalClock:
        'Dead-still plastic vent ribbon while tiny sunbeam dust motes drift lazily',
    },
    timedBeats: [
      {
        window: '00:00-00:06',
        phase: 'ma_hold',
        instruction:
          'Dead-still unplugged two-prong cord hangs motionless beside empty ivory receptacle.',
      },
      {
        window: '00:06-00:11',
        phase: 'real_time_action',
        instruction:
          'Warm shaft of window light brightens slightly across the OFF dial as dust motes pass through foreground.',
      },
      {
        window: '00:11-00:15',
        phase: 'ma_hold',
        instruction: 'Silent unit remains motionless.',
      },
    ],
    microActingNote:
      "Zero mechanical vibration on the A/C chassis; unified external VO stem keeps Freddie's voice identical to Cut 07.",
    recommendedCelCadence: CelCadence.ADAPTIVE_TWOS,
    cutawayTier: 'OPTIONAL_MOTIF',
    saySeeTrigger: 'air conditioning stuffs me right up',
    bridgePurpose:
      'Say-see voiceover bridge anchoring the unplugged wall air conditioner and coiled power cord in Freddie bedroom.',
    referenceHighlightRef: 'fh-wall-ac-unplugged-01',
  },
  {
    cutId: '09',
    title: 'Family inheritance',
    singleKeyframeRef: 'fh-cut09-nightstand-meds',
    actionPrompt:
      'Locked close-up nightstand insert of three amber medicine bottles, two nasal sprays, foil capsule sleeve, and wood-framed family photograph in warm light.',
    spokenLine:
      'Mom says bad sinuses are the one heirloom the Flores family brought intact across the border.',
    speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
    voiceProfileId: 'freddie',
    framingLens: 'Close insert · 50 mm',
    shotScale: ShotScale.CLOSE_UP,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-bedroom-4walls-01',
    canonicalPropRefs: [],
    characterLookRefs: [],
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule:
      '50mm tabletop close-up accentuating the amber bottles, nasal sprays, and framed photo; unified Freddie VO stem prevents voice mutation.',
    exitOrEntryVector: '',
    depthStaging: {
      foreground:
        'Translucent amber prescription bottles catching warm rim highlights in close foreground',
      midground:
        'Sharp cel focus on two white nasal spray bottles, foil capsule blister sleeve, and wood-framed Flores family photo',
      background: 'Softly blurred bedroom wallpaper and warm brass lamp base in shadow',
      lightingAndDof:
        '50mm tabletop shallow depth separating foreground amber glass refraction from framed family photo',
      environmentalClock:
        'Subtle palm-dappled window glint shifting softly across portrait glass',
    },
    timedBeats: [
      {
        window: '00:00-00:05',
        phase: 'ma_hold',
        instruction:
          'Still-life close-up of amber bottles and framed family photo in warm afternoon glow.',
      },
      {
        window: '00:05-00:10',
        phase: 'real_time_action',
        instruction:
          'Dappled window-light reflection glides slightly across the glass of the wood-framed family portrait.',
      },
      {
        window: '00:10-00:15',
        phase: 'ma_hold',
        instruction: 'Warm caustic highlight rests on the amber medicine bottles.',
      },
    ],
    microActingNote:
      "Paired with EXTERNAL_UNIFIED_STEM so Freddie's voiceover never changes voice actor on the nightstand cut.",
    recommendedCelCadence: CelCadence.ADAPTIVE_TWOS,
    cutawayTier: 'OPTIONAL_MOTIF',
    saySeeTrigger: 'bad sinuses are the one heirloom the Flores family brought intact',
    bridgePurpose:
      'Grave of the Fireflies tactile domestic object bridge pairing amber cold-remedy bottles with the framed Flores family portrait.',
    referenceHighlightRef: 'fh-kleenex-box-01',
  },
  {
    cutId: '10A',
    title: 'The packing room',
    singleKeyframeRef: 'fh-mamas-bedroom-packing',
    actionPrompt:
      'Locked wide shot of mother in navy travel suit briskly folding pastel blouses into open brown leather suitcase on fringed bedspread.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Wide · 28 mm',
    shotScale: ShotScale.WIDE,
    isInterior: true,
    canonicalRoomRef: 'fh-mamas-bedroom-4walls-01',
    canonicalPropRefs: ['fh-prop-mamas-suitcase-01', 'fh-prop-parents-wedding-portrait-01'],
    characterLookRefs: ['look-irene-flores-01'],
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule:
      '28mm wide establishing shot of Irene standing beside open brown suitcase on fringed bedspread holding one pastel blouse ready to fold.',
    exitOrEntryVector: '',
    depthStaging: {
      foreground: 'Dark oak hallway doorframe edge framing left border and wooden dresser corner',
      midground:
        'Irene Flores in navy 3-button wool skirt suit folding pastel blouses into open brown leather suitcase',
      background: "Framed parents' wedding portrait above headboard and sunlit bedroom curtains",
      lightingAndDof: '28mm deep interior staging with warm afternoon sunlight; zero indoor debris',
      environmentalClock: 'Sheer bedroom curtain breathing faintly behind bedspread',
    },
    timedBeats: [
      {
        window: '00:00-00:06',
        phase: 'real_time_action',
        instruction:
          'Irene creases a pastel blouse in two brisk real-time folds and tucks it neatly into the brown leather suitcase.',
      },
      {
        window: '00:06-00:10',
        phase: 'real_time_action',
        instruction: 'Her hands press down firmly once to smooth the folded stack.',
      },
      {
        window: '00:10-00:15',
        phase: 'ma_hold',
        instruction:
          'She pauses upright with hands on the suitcase rim, listening toward the open hallway door.',
      },
    ],
    microActingNote:
      "Steps cleanly from Wide (10A) into Medium-Close (10B) inside Mama's room.",
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '10B',
    title: 'Irene calling down the hall',
    singleKeyframeRef: 'fh-cut10b-irene-calling',
    actionPrompt:
      "Locked medium-close shot in Mama's bedroom as Irene turns briskly toward open right hallway door and calls out down the hall.",
    spokenLine:
      "Lorene! Leave the Snoopy! Your Aunt Matilda is dying, we're not opening a toy store in Mexico City!",
    speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
    voiceProfileId: 'irene',
    framingLens: 'Medium-close · 50 mm',
    shotScale: ShotScale.MEDIUM_CLOSE,
    isInterior: true,
    canonicalRoomRef: 'fh-mamas-bedroom-4walls-01',
    canonicalPropRefs: ['fh-prop-mamas-suitcase-01'],
    characterLookRefs: ['look-irene-flores-01'],
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule:
      'Stepped-in 50mm medium-close waist-up framing on Irene (closer than 10A wide shot for smooth editorial progression).',
    exitOrEntryVector: '',
    depthStaging: {
      foreground: 'Softly blurred upper edge of brown suitcase lid in lower-left corner',
      midground:
        "Sharp 50mm medium-close focus on Irene's face, cream collar, and navy lapels turning toward open right doorway",
      background: 'Receding warm hallway doorframe and sunlit plaster wall beyond',
      lightingAndDof:
        '50mm medium-close portrait DOF keeping lip-sync crisp against soft background corridor',
      environmentalClock: 'Clean sunlit doorway air with tiny dust motes; zero indoor leaves',
    },
    timedBeats: [
      {
        window: '00:00-00:02',
        phase: 'anticipation',
        instruction:
          'Irene inhales sharply and pivots her head and shoulders briskly toward the open right hallway door.',
      },
      {
        window: '00:02-00:11',
        phase: 'real_time_action',
        instruction:
          'Expressive real-time lip-sync as she calls down the hall with firm maternal authority and one brisk hand gesture.',
      },
      {
        window: '00:11-00:15',
        phase: 'ma_hold',
        instruction:
          "She holds her gaze toward the doorway waiting for Lorene's answer.",
      },
    ],
    microActingNote:
      'Cream blouse collar and dark hair ends follow half a beat behind her brisk head turn.',
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '10C',
    title: "Threshold cat walk (low floor close-up out of Mama's doorway)",
    singleKeyframeRef: 'fh-cut10c-doorway-hall',
    actionPrompt:
      'Locked low floor-level medium-close shot of oak doorway threshold and sunlit woven hallway runner—no people in frame—as a sleek calico housecat pads at a natural feline gait across the sunlit floor strip from left to right and exits cleanly off-frame right; zero indoor leaves.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Low floor medium-close · 50 mm',
    shotScale: ShotScale.MEDIUM_CLOSE,
    isInterior: true,
    canonicalRoomRef: 'fh-hallway-4walls-01',
    canonicalPropRefs: ['fh-prop-mamas-suitcase-01'],
    characterLookRefs: [],
    propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
    frame0PlateRule:
      'CLOSER FLOOR ACCENTUATION: Tight low-angle 50mm framing on oak door molding, baseboard, and woven hallway runner sun-patch (no awkward wide empty ceiling). Calico cat starts at left threshold edge and walks completely off-frame right.',
    exitOrEntryVector: 'cat_exits_frame_right_clean',
    depthStaging: {
      foreground: 'Shadowed oak doorstop and lower doorframe molding in close left foreground',
      midground:
        "Sharp 50mm low-angle focus on warm sunlit hardwood threshold and woven hallway runner where the calico cat's paws step",
      background:
        'Softly receding hallway baseboard in clean indoor afternoon light; zero leaves or outdoor debris',
      lightingAndDof:
        '50mm floor-level medium-close DOF accentuating oak grain, woven runner texture, and cat silhouette',
      environmentalClock:
        "Clean indoor sunbeam across the runner disturbed only by the cat's passing shadow; zero blowing leaves",
    },
    timedBeats: [
      {
        window: '00:00-00:02',
        phase: 'anticipation',
        instruction:
          "Low sunlit doorway threshold; calico housecat steps into frame from behind the left oak jamb, ears flicking once at Irene's voice.",
      },
      {
        window: '00:02-00:09',
        phase: 'frame_exit',
        instruction:
          'Cat pads smoothly at natural real-time feline gait across the sunlit woven runner from left to right, tail tip curving up as it walks completely OFF-FRAME RIGHT.',
      },
      {
        window: '00:09-00:15',
        phase: 'ma_hold',
        instruction:
          'Empty sunlit oak threshold and woven runner hold in clean indoor stillness for an effortless cut.',
      },
    ],
    microActingNote:
      'Closer floor-level framing turns the cat crossing into an intentional Ozu pillow-shot transition and cuts cleanly once the tail clears frame-right.',
    recommendedCelCadence: CelCadence.TWOS_12IN24,
    cutawayTier: 'OPTIONAL_MOTIF',
    saySeeTrigger: "Irene's hallway call carrying toward the sisters' bedroom",
    bridgePurpose:
      'Spatial hallway bridge following the calico cat cleanly across the sunlit doorway threshold from left to off-frame right.',
    referenceHighlightRef: 'fh-hallway-4walls-01',
  },
  {
    cutId: '10D',
    title: 'Down the hall (Lorene pretend-flying Pilot Snoopy out doorway & exiting)',
    singleKeyframeRef: 'fh-cut10d-hallway-boombox',
    actionPrompt:
      "Locked medium-wide one-point hallway shot with silver boombox on left console and open red suitcase outside sisters' door; clean indoor floor with zero leaves as 12-year-old Lorene darts playfully out of the sisters' doorway gripping single goggled Aviator Snoopy in both hands, banking him in a pretend-airplane swoop, then ducks back inside out of frame.",
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Medium-wide · 28 mm',
    shotScale: ShotScale.MEDIUM_WIDE,
    isInterior: true,
    canonicalRoomRef: 'fh-hallway-4walls-01',
    canonicalPropRefs: [
      'fh-prop-sisters-red-suitcase-01',
      'fh-prop-lorene-school-portrait-01',
      'fh-prop-esperanza-school-portrait-01',
      'look-aviator-snoopy-01',
    ],
    characterLookRefs: ['look-lorene-flores-01'],
    propTrajectory: PropTrajectoryMode.HAND_PUPPETED_ARC,
    frame0PlateRule:
      "INDOOR CLEANLINESS + PUPPETED FLIGHT: Clean indoor hallway runner (strictly ZERO leaves or outdoor debris!). Lorene starts just inside open far sisters' doorway holding the single goggled Aviator Snoopy plush in BOTH hands; Snoopy stays physically gripped in her hands 100% of frames (never floating unheld), and both Lorene + Snoopy duck back into the bedroom out of corridor view at end.",
    exitOrEntryVector: 'emerges_sisters_door_swoops_and_exits_back_into_room',
    depthStaging: {
      foreground:
        'Silver cassette stereo boombox on dark wood console table and framed school portraits in sharp left foreground',
      midground:
        "Clean woven hallway runner leading to open red suitcase outside sisters' doorway where Lorene (coral-pink tee, teal shorts) steps out banking Aviator Snoopy overhead in both hands",
      background:
        'Sunlit doorway opening at end of clean indoor corridor; strictly zero blowing leaves or outdoor clutter',
      lightingAndDof:
        "Deep 28mm one-point perspective stepping out from 10C's tight floor shot to a lively corridor staging",
      environmentalClock: 'Clean indoor afternoon sunbeams; zero indoor wind or leaves',
    },
    timedBeats: [
      {
        window: '00:00-00:02',
        phase: 'anticipation',
        instruction:
          "Clean indoor hallway holds for a beat; Lorene peeks excitedly out of the open sisters' doorway holding the single goggled Aviator Snoopy plush up in both hands.",
      },
      {
        window: '00:02-00:09',
        phase: 'real_time_action',
        instruction:
          'Lorene steps out beside the open red suitcase and playfully puppet-flies Aviator Snoopy in a sweeping figure-eight airplane bank with both hands—tilting her own shoulders like wings while keeping Snoopy firmly gripped.',
      },
      {
        window: '00:09-00:15',
        phase: 'frame_exit',
        instruction:
          "Hearing Mama's call, Lorene grins and darts briskly back through the sisters' doorway with Snoopy in her arms, clearing the corridor for a clean static hallway hold.",
      },
    ],
    microActingNote:
      "Explicit 'puppet-flies with both hands gripping plush' coding syntax gives playful airplane motion without AI self-levitation or snap-back.",
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '11A',
    title: "The sisters' room (Pilot Snoopy snap-back fixed)",
    singleKeyframeRef: 'fh-cut11a-sisters-room',
    actionPrompt:
      "Locked wide shot inside sisters' room: Esperanza kneels folding blouses while Lorene holds single goggled Aviator Snoopy, answers cheerfully, and hugs him in her arms with no snapping.",
    spokenLine: "Just the pilot one, Mama! He's got goggles, he likes airplanes!",
    speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
    voiceProfileId: 'lorene',
    framingLens: 'Wide · 28 mm',
    shotScale: ShotScale.WIDE,
    isInterior: true,
    canonicalRoomRef: 'fh-sisters-bedroom-4walls-01',
    canonicalPropRefs: ['look-aviator-snoopy-01'],
    characterLookRefs: ['look-esperanza-flores-01', 'look-lorene-flores-01'],
    propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
    frame0PlateRule:
      'Lorene stands inside sunlit bedroom holding the single goggled Aviator Snoopy plush at chest height; Snoopy stays cradled in her arms through the closing frame.',
    exitOrEntryVector: '',
    depthStaging: {
      foreground:
        'Softly framed corner of quilted twin bedspread and neat stack of folded clothes in lower foreground',
      midground:
        'Esperanza (14, dusty-rose cardigan) kneeling on left while Lorene (12, coral-pink tee, teal shorts) stands right hugging the single goggled Aviator Snoopy plush',
      background:
        'Sunlit bedroom window with pastel curtains and framed wall art in crisp 2D cel detail',
      lightingAndDof: '28mm deep two-sister staging in bright, warm afternoon sunlight',
      environmentalClock:
        'Pastel window curtain hem lifting softly in summer air behind the sisters',
    },
    timedBeats: [
      {
        window: '00:00-00:02',
        phase: 'anticipation',
        instruction:
          'Lorene turns cheerfully toward the open bedroom doorway holding the single goggled Aviator Snoopy plush.',
      },
      {
        window: '00:02-00:09',
        phase: 'real_time_action',
        instruction:
          'Lively real-time lip-sync as Lorene calls back to Mama and gives Aviator Snoopy one affectionate squeeze while Esperanza smiles and folds a blouse.',
      },
      {
        window: '00:09-00:15',
        phase: 'ma_hold',
        instruction:
          'Lorene keeps Aviator Snoopy cradled snugly against her coral-pink tee in a natural hold with zero snap-back.',
      },
    ],
    microActingNote:
      "Snoopy's brown aviator scarf settles naturally after Lorene's squeeze.",
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '11B',
    title: 'Pilot Snoopy scooped out of red suitcase (clean frame-exit cut)',
    singleKeyframeRef: 'fh-cut11b-pilot-snoopy',
    actionPrompt:
      "Locked close-up on the open red suitcase: single goggled Aviator Snoopy rests atop folded pastel dresses at start, then Lorene's hands reach in, scoop Aviator Snoopy up, and pull the plush and her hands completely out of frame top-right.",
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: '',
    framingLens: 'Close-up · 50 mm',
    shotScale: ShotScale.CLOSE_UP,
    isInterior: true,
    canonicalRoomRef: 'fh-hallway-4walls-01',
    canonicalPropRefs: ['fh-prop-sisters-red-suitcase-01', 'look-aviator-snoopy-01'],
    characterLookRefs: ['look-lorene-flores-01'],
    propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
    frame0PlateRule:
      'CLEAN PICKUP-AND-EXIT CHOREOGRAPHY: Frame 0 close-up shows the single goggled Aviator Snoopy plush nestled atop folded pastel dresses inside the open red suitcase (no hands in Frame 0). Lorene reaches in, picks Snoopy up, and pulls Snoopy + herself completely out of frame top-right!',
    exitOrEntryVector: 'scoops_snoopy_and_exits_frame_top_right',
    depthStaging: {
      foreground:
        'Out-of-focus raised red hardshell lid rim and chrome latch along upper-left edge',
      midground:
        'Sharp 50mm close-up on single goggled Aviator Snoopy plush resting on neatly folded pastel dresses inside open red suitcase',
      background: 'Warm hallway floor planks softly blurred beneath suitcase rim',
      lightingAndDof:
        '50mm close insert stepping tighter from 11A wide shot for crisp tactile detail',
      environmentalClock:
        'Warm doorway sunlight glinting on chrome suitcase latch; zero indoor debris',
    },
    timedBeats: [
      {
        window: '00:00-00:03',
        phase: 'ma_hold',
        instruction:
          'Close-up of the single goggled Aviator Snoopy plush sitting atop folded pastel dresses in the open red suitcase.',
      },
      {
        window: '00:03-00:08',
        phase: 'frame_exit',
        instruction:
          "Lorene's hands enter briskly from top-right, adjust Snoopy's leather aviator goggles once, scoop the plush firmly under both arms, and lift the plush and her hands completely OUT OF FRAME TOP-RIGHT.",
      },
      {
        window: '00:08-00:15',
        phase: 'ma_hold',
        instruction:
          'Open red suitcase with pastel dresses holds empty and completely still—making the cut to Freddie in Cut 12 seamless.',
      },
    ],
    microActingNote:
      'Pulling Snoopy and hands completely out of frame leaves a clean pastel-dress pillow hold that cuts effortlessly into Cut 12.',
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
  {
    cutId: '12',
    title: 'Back to the page (wry smile, zero paper text)',
    singleKeyframeRef: 'fh-cut12-freddie-wry-smile',
    actionPrompt:
      'Locked over-shoulder medium-close shot; teen boy glances toward doorway with faint wry smile at the hallway exchange and returns to shading his knuckle sketch without any text on paper.',
    spokenLine:
      'Hands were my hangup. Back in June, before summer vacation let out over at Santa Amelia High, Mister Landesman caught me erasing the same set of knuckles six times.',
    speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
    voiceProfileId: 'freddie',
    framingLens: 'High over-shoulder medium-close · 50 mm',
    shotScale: ShotScale.MEDIUM_CLOSE,
    isInterior: true,
    canonicalRoomRef: 'fh-freddie-desk-window-01',
    canonicalPropRefs: ['fh-prop-charcoal-sketch-01', 'fh-prop-yellow-pencil-01'],
    characterLookRefs: ['look-alfredo-freddie-flores-01', 'fh-freddie-full-arms-01'],
    propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
    frame0PlateRule:
      '50mm over-shoulder medium-close on Freddie at his desk holding yellow pencil over anatomical knuckle sketch; zero text on paper; paired with unified Freddie VO stem.',
    exitOrEntryVector: '',
    depthStaging: {
      foreground:
        "Softly blurred curve of Freddie's left shoulder and cheek in close over-shoulder foreground",
      midground:
        "Sharp 50mm focus on Freddie's wry half-smile, smudged right hand gripping pencil, and charcoal knuckle sketch on cream paper with zero text",
      background: 'Sunlit oak desk corner and softly blurred blue tissue box in warm afternoon glow',
      lightingAndDof:
        '50mm intimate over-shoulder DOF separating shoulder silhouette from crisp charcoal sketch',
      environmentalClock: 'Lazy backlit dust motes drifting across warm window light',
    },
    timedBeats: [
      {
        window: '00:00-00:04',
        phase: 'real_time_action',
        instruction:
          'Freddie glances toward his bedroom doorway with a quick, knowing wry half-smile and tiny amused exhale.',
      },
      {
        window: '00:04-00:10',
        phase: 'real_time_action',
        instruction:
          'He turns back to the desk at natural speed and adds three crisp cross-hatching strokes to the knuckle shadow while keeping pencil gripped, zero text on paper.',
      },
      {
        window: '00:10-00:15',
        phase: 'ma_hold',
        instruction:
          'Pencil stays poised in his fingers above the sketch in calm concentration as afternoon light holds.',
      },
    ],
    microActingNote:
      "Unified external VO stem ensures Freddie's voice matches Cuts 07, 08, and 09 seamlessly.",
    recommendedCelCadence: CelCadence.TWOS_12IN24,
  },
];

const SCENE_01_NO_CUT_IN_CLAMP_MAP: Record<
  string,
  Pick<CutAnimationSpec, 'shotScale' | 'framingLens' | 'actionPrompt'> & {
    characterLookRefs?: string[];
  }
> = {
  '01': {
    shotScale: ShotScale.MEDIUM_CLOSE,
    framingLens: 'Medium-Close · 50 mm (Waist/Chest-Up Performance)',
    actionPrompt:
      'Medium-close waist-up locked shot of Freddie at his sunlit oak desk keeping full arms and hands in frame as his right hand pulls one black vine-charcoal contour line across heavy drawing paper and lifts clear.',
    characterLookRefs: ['look-alfredo-freddie-flores-01'],
  },
  '02': {
    shotScale: ShotScale.MEDIUM,
    framingLens: 'Medium · 35 mm (Desk & Torso Performance)',
    actionPrompt:
      'Medium locked desk-and-torso shot of Freddie leaning over the crowded charcoal drawing sheet of muscular working forearms gripping wrenches, hammers, and hoes on his scarred oak desk with zero text.',
    characterLookRefs: ['look-alfredo-freddie-flores-01'],
  },
  '04': {
    shotScale: ShotScale.MEDIUM_CLOSE,
    framingLens: 'Medium-Close · 50 mm (Waist/Chest-Up Performance)',
    actionPrompt:
      'Medium-close waist-up locked shot of Freddie at his oak desk keeping full arms in frame as his right fingers pinch a gray kneaded eraser, dab a sketched knuckle joint twice, and lift clear.',
    characterLookRefs: ['look-alfredo-freddie-flores-01'],
  },
  '06': {
    shotScale: ShotScale.MEDIUM,
    framingLens: 'Medium · 35 mm (Desk-to-Bed Trajectory)',
    actionPrompt:
      'Medium locked bedroom shot framing the brown kraft paper grocery sack beside the three-quarter bed legs as the crumpled white tissue drops briskly in on a real-time arc and settles inside.',
  },
  '08': {
    shotScale: ShotScale.MEDIUM_WIDE,
    framingLens: 'Medium-Wide · 28 mm (Bedroom Wall Context)',
    actionPrompt:
      'Medium-wide locked bedroom shot framing the wall-mounted air conditioner switched OFF beside the sunlit casement window with its power cord coiled neatly around the unplugged three-prong plug.',
  },
  '09': {
    shotScale: ShotScale.MEDIUM,
    framingLens: 'Medium · 35 mm (Bedside Nightstand & Room Corner)',
    actionPrompt:
      'Medium locked bedroom corner shot framing the wooden nightstand beside the three-quarter bed crowded with amber cough-syrup bottles, nasal sprays, capsule blister sleeve, and framed family photo.',
  },
  '11B': {
    shotScale: ShotScale.MEDIUM,
    framingLens: 'Medium · 35 mm (Waist-Up Suitcase Action)',
    actionPrompt:
      'Medium waist-up locked shot keeping Lorene and the open red vinyl suitcase in frame as her full arms scoop the single goggled Aviator Snoopy plush upward and exit past the upper-right frame border.',
    characterLookRefs: ['look-lorene-flores-01'],
  },
};

export function getScene01Cuts(allowCutIns = false): CutAnimationSpec[] {
  if (allowCutIns) {
    return LEGACY_SCENE_01_17_CUTS.map((cut) => ({
      ...cut,
      canonicalPropRefs: [...cut.canonicalPropRefs],
      characterLookRefs: [...cut.characterLookRefs],
      depthStaging: { ...cut.depthStaging },
      timedBeats: cut.timedBeats.map((b) => ({ ...b })),
    }));
  }
  return LEGACY_SCENE_01_17_CUTS.map((cut) => {
    const clamp = SCENE_01_NO_CUT_IN_CLAMP_MAP[cut.cutId];
    if (!clamp) {
      return {
        ...cut,
        canonicalPropRefs: [...cut.canonicalPropRefs],
        characterLookRefs: [...cut.characterLookRefs],
        depthStaging: { ...cut.depthStaging },
        timedBeats: cut.timedBeats.map((b) => ({ ...b })),
      };
    }
    return {
      ...cut,
      shotScale: clamp.shotScale,
      framingLens: clamp.framingLens,
      actionPrompt: clamp.actionPrompt,
      characterLookRefs: clamp.characterLookRefs
        ? [...clamp.characterLookRefs]
        : [...cut.characterLookRefs],
      canonicalPropRefs: [...cut.canonicalPropRefs],
      depthStaging: { ...cut.depthStaging },
      timedBeats: cut.timedBeats.map((b) => ({ ...b })),
    };
  });
}

export const SCENE_01_17_CUTS: CutAnimationSpec[] = getScene01Cuts(false);

export const BEST_PRACTICE_IMPROVEMENTS: BestPracticeImprovement[] = [
  {
    id: 'frame0-anchor-gravity-and-frame-exits',
    category: ImprovementCategory.CONTINUITY_PHYSICS,
    categoryLabel: 'Community & Continuity Fixes',
    severity: 'Critical',
    originalLines: 'Cuts 04, 05, 06, 10D, 11B',
    title: 'Eliminate Frame-0 "anchor gravity" snap-back, mid-air hover, & rubber-banding via PropTrajectoryMode',
    problemSummary:
      'Community I2V consensus (Veo, Runway, Kling): diffusion video models have no 3D object state and weight Frame 0 pixels heavily. Setting an eraser down in-frame (04) or tossing a tissue onto the desk (05) makes late frames rubber-band back to Frame 0; painting a tissue mid-air in Frame 0 (06) triggers "the Hover Trap" slow-motion levitation.',
    bestPracticeFix:
      'Introduce PropTrajectoryMode (retained_in_hand, exit_frame_clean, enter_from_offscreen, hand_puppeted_arc) + frame0_plate_rule: keep eraser pinched as hand+eraser exit top-right (04), pitch tissue downward off-frame bottom-right (05), start Cut 06 with empty air for a 0.6s ballistic top-left drop, puppet-fly Snoopy gripped in both hands (10D), and scoop Snoopy + hands out of frame top-right (11B).',
    beforeCode: `CutAnimationSpec("04", "The second attempt", "fh-cut04-kneaded-eraser",
  "Right forearm and hand press and lift gray kneaded eraser on sketched knuckles...")
CutAnimationSpec("06", "The toss", "fh-cut06-floor-toss",
  "Crumpled white tissue arcs slowly through sunbeam and settles inside brown grocery sack.")`,
    afterCode: `prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN, # Cuts 04, 05, 11B: irreversible exit!
prop_trajectory=PropTrajectoryMode.ENTER_FROM_OFFSCREEN, # Cut 06: empty Frame 0 -> 0.6s drop
prop_trajectory=PropTrajectoryMode.HAND_PUPPETED_ARC, # Cut 10D: Lorene puppet-flies Snoopy in hands`,
  },
  {
    id: 'unified-voiceover-continuity-stem',
    category: ImprovementCategory.CONTINUITY_PHYSICS,
    categoryLabel: 'Community & Continuity Fixes',
    severity: 'Critical',
    originalLines: 'Cuts 07, 08, 09, 12 + FFmpeg',
    title: 'Prevent narrator voice mutation across non-character inserts via EXTERNAL_UNIFIED_STEM & --vo-tracks',
    problemSummary:
      'In joint audio-video models like Veo 3, voice timbre is conditioned on the visual latent space of each clip. Generating Freddie\'s off-screen narration separately over a window (07), an A/C unit (08), medicine bottles (09), and Freddie at his desk (12) causes the narrator voice to change dramatically from shot to shot.',
    bestPracticeFix:
      'Default offscreen_voiceover to VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM (prompting quiet room tone only in video), add --export-vo-script to record/TTS/S2S all 4 Freddie lines in one continuous session, mix sliced stems in 4K mastering via --vo-tracks (amix + ducked 0.28 room bed), and provide VoiceProfileSpec timbre locking as an inline fallback.',
    beforeCode: `elif cut.spoken_line and cut.speech_mode == "offscreen_voiceover":
    speech = f' Offscreen voice-over narrates: "{cut.spoken_line}"'
# Invents 4 unrelated narrator voices across Cuts 07, 08, 09, and 12!`,
    afterCode: `# Default EXTERNAL_UNIFIED_STEM: room tone in video + 1 continuous Freddie VO stem mixed in FFmpeg:
[abase9]volume=0.28[abed9];[abed9][avo9]amix=inputs=2:duration=first:normalize=0[a9]
# Plus --export-vo-script JSON cue sheet & INLINE_LOCKED_TIMBRE fallback`,
  },
  {
    id: 'shot-scale-stepping-and-indoor-leaf-guard',
    category: ImprovementCategory.CONTINUITY_PHYSICS,
    categoryLabel: 'Community & Continuity Fixes',
    severity: 'High',
    originalLines: 'Cuts 07, 10B, 10C, 10D',
    title: 'Fix empty-chair window continuity, closer floor cat framing, shot-scale stepping & indoor leaf hallucinations',
    problemSummary:
      'Cut 07 showed Freddie\'s empty desk chair and rustling papers while he spoke; Cut 10C was too wide to accentuate the cat crossing the doorway floor; and Cut 10D hallucinated outdoor leaves blowing down an empty indoor hallway.',
    bestPracticeFix:
      'Reframe Cut 07 to a tight 50mm medium-close sill-and-weighted-desk-corner view (chair behind camera), step Cut 10C to a low 50mm floor medium-close threshold cat walk exiting frame-right, enforce ShotScale stepping via audit_scene_continuity(), and block indoor blowing leaves via INDOOR_DEBRIS_PATTERN.',
    beforeCode: `CutAnimationSpec("07", "July through the window", "fh-window-pov-01",
  "Locked POV wide over sunlit desk out open casement window...") # Shows empty chair!
CutAnimationSpec("10D", "Down the hall", "fh-cut10d-hallway-boombox", ...) # Empty + blowing leaves`,
    afterCode: `# Cut 07: 50mm medium_close from front sill forward (chair excluded, sketch weighted flat)
# Cut 10C: 50mm low floor medium_close threshold calico cat walk -> clean exit right
# Cut 10D: INDOOR_DEBRIS_PATTERN blocks indoor leaves + Lorene swoops Pilot Snoopy out doorway`,
  },
  {
    id: 'timestamped-ma-beats',
    category: ImprovementCategory.MOTION_DEPTH,
    categoryLabel: 'Motion, Depth & Cel Cadence',
    severity: 'Critical',
    originalLines: 'Lines 68–128, 141–151',
    title: 'Cure "15-second slow-motion stretch" via timestamped micro-beats, Ghibli ma holds, and adverb purging',
    problemSummary:
      'Putting "15-second" in front of a single unsegmented action (plus damping adverbs like "quietly", "calmly", "steadily", "hovering", "gently") causes diffusion video models to ration a 3-second gesture into 15 seconds of syrupy slow motion.',
    bestPracticeFix:
      'Purge velocity-damping adverbs from action_prompt, add audit_prompt_motion_and_depth(), and structure every cut into explicit [00:00-00:04] anticipation, [00:04-00:10] brisk real-time action / frame-exit, and [00:10-00:15] stillness ("ma") hold beats.',
    beforeCode: `CutAnimationSpec("01", "Charcoal tip", "fh-cut01-charcoal-tip",
  "Locked 15-degree desktop skim; right hand holds vine charcoal hovering above toothy cream paper then draws one dry contour line.")`,
    afterCode: `timed_beats=(
  TimedBeatSpec("00:00-00:03", "anticipation", "Fingers make one crisp grip adjustment 3mm above sheet."),
  TimedBeatSpec("00:03-00:07", "real_time_action", "Snappy real-time wrist pull draws one dry contour line."),
  TimedBeatSpec("00:07-00:15", "frame_exit", "Hand and charcoal lift cleanly and exit off-frame right."),
)`,
  },
  {
    id: 'three-plane-z-depth',
    category: ImprovementCategory.MOTION_DEPTH,
    categoryLabel: 'Motion, Depth & Cel Cadence',
    severity: 'High',
    originalLines: 'Lines 68–128',
    title: 'Restore spatial depth in locked-camera shots via 3-plane Z-staging and environmental clocks',
    problemSummary:
      'Banning pan/tilt/zoom removes camera parallax. Describing only the midground action flattens 2D keyframes into a single pasted plane and freezes the room air, dragging character speed down with it.',
    bestPracticeFix:
      'Add DepthStagingSpec (Foreground occluder · Midground sharp subject · Background world · Lens DOF · Environmental clock) and secondary follow-through overlap across all 17 cuts without moving the tripod.',
    beforeCode: `"Locked wide shot of mother in navy travel suit calmly folding pastel blouses into open brown leather suitcase on fringed bedspread."`,
    afterCode: `DepthStagingSpec(
  foreground="Dark oak hallway doorframe edge framing left border...",
  midground="Irene in navy wool suit briskly folding pastel blouses...",
  background="Parents' wedding portrait and sheer sunlit curtains breathing faintly",
  lighting_and_dof="28mm deep interior staging", ...
)`,
  },
  {
    id: 'cel-cadence-on-twos',
    category: ImprovementCategory.MOTION_DEPTH,
    categoryLabel: 'Motion, Depth & Cel Cadence',
    severity: 'High',
    originalLines: 'Lines 164–177',
    title: 'Eliminate 24fps neural float via 12fps-in-24fps "on-twos" cel quantization and pace tightening',
    problemSummary:
      'AI video renders continuous sub-pixel morphs on every single 24fps frame ("on ones"), whereas hand-drawn Ghibli character acting is timed "on twos" (12 drawings/sec held 2 frames), making raw AI look floaty and synthetic.',
    bestPracticeFix:
      'Add CelCadence ("ones" | "twos" | "adaptive_twos" with mpdecimate jitter lock) and optional 1.00x–1.25x motion_tighten_factor (setpts + atempo) inside the 3840×2160 @ 24.000 fps CFR filtergraph.',
    beforeCode: `[vcat]fps=24,scale=3840:2160:flags=lanczos,...[vout]`,
    afterCode: `# cel_cadence='twos': authentic 12fps cel snap inside 24.000 fps CFR master
[{idx}:v:0]setpts=PTS/1.0800,fps=12,fps=24,scale=3840:2160:force_original_aspect_ratio=decrease:flags=lanczos,...[v{idx}]`,
  },
  {
    id: 'silent-audio-concat',
    category: ImprovementCategory.FFMPEG_MEDIA,
    categoryLabel: 'FFmpeg & Media Safety',
    severity: 'Critical',
    originalLines: 'Lines 161–168',
    title: 'Prevent FFmpeg crash when joining silent video-only cuts',
    problemSummary:
      '11 of the 17 Scene 01 cuts have speech_mode="none". Video generators frequently output video-only MP4 files for silent shots, causing hardcoded [{i}:a:0] legs in concat=n=...:v=1:a=1 to fail immediately with "Stream specifier :a:0 matches no streams".',
    bestPracticeFix:
      'Probe each input clip via ffprobe before building the filtergraph. Normalize existing audio to 48 kHz stereo fltp, and synthesize frame-accurate stereo silence via anullsrc + atrim for clips without an audio stream.',
    beforeCode: `for i, cp in enumerate(clip_paths):
    inputs.extend(["-i", cp])
    legs.append(f"[{i}:v:0][{i}:a:0]")
fg = f"{''.join(legs)}concat=n={len(clip_paths)}:v=1:a=1[vcat][acat];..."`,
    afterCode: `if clip.has_audio:
    stages.append(f"[{idx}:a:0]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,aresample=48000:async=1,asetpts=PTS-STARTPTS[a{idx}]")
else:
    stages.append(f"anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:{effective_dur:.6f},asetpts=PTS-STARTPTS,aformat=...[a{idx}]")`,
  },
  {
    id: 'per-input-aspect-sar',
    category: ImprovementCategory.FFMPEG_MEDIA,
    categoryLabel: 'FFmpeg & Media Safety',
    severity: 'Critical',
    originalLines: 'Lines 165–176',
    title: 'Normalize resolution, aspect ratio, and SAR prior to concat; auto-detect CFR flag',
    problemSummary:
      'Running scale=3840:2160 after concat crashes if any two clips differ in dimensions or SAR, stretches non-16:9 plates, hardcodes deprecated -vsync cfr on FFmpeg 6+, and sets a coarse -video_track_timescale 24.',
    bestPracticeFix:
      'Normalize every input leg before concat with force_original_aspect_ratio=decrease + black pillarbox/letterbox pad + setsar=1, dynamically select -fps_mode cfr (FFmpeg 5.1+) vs -vsync cfr (FFmpeg 4.x), and use standard 24000 MP4 timescale.',
    beforeCode: `[vcat]fps=24,scale=3840:2160:flags=lanczos,unsharp=5:5:0.35:5:5:0.0,format=yuv420p[vout]
# ...
"-r", "24", "-vsync", "cfr", "-video_track_timescale", "24"`,
    afterCode: `[{idx}:v:0]fps=24,scale=3840:2160:force_original_aspect_ratio=decrease:flags=lanczos,pad=3840:2160:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,format=yuv420p[v{idx}]
# ...
"-r", "24", *detect_ffmpeg_cfr_args(ffmpeg_bin), "-video_track_timescale", "24000"`,
  },
  {
    id: 'atomic-output-and-path-collision',
    category: ImprovementCategory.FFMPEG_MEDIA,
    categoryLabel: 'FFmpeg & Media Safety',
    severity: 'High',
    originalLines: 'Lines 154–188',
    title: 'Atomic temporary MP4 swap, input collision guard, and safe ffprobe stream parsing',
    problemSummary:
      'Writing directly to output_mp4_path with -y leaves corrupt partial MP4 files on interruption, truncates an input file if output matches an input path, and raises raw StopIteration/KeyError when nb_frames is absent.',
    bestPracticeFix:
      'Check shutil.which("ffmpeg"/"ffprobe") up front, reject input/output path collisions, encode into a sibling .tmp.mp4 file, verify output streams via ffprobe, and atomically os.replace() with finally cleanup.',
    beforeCode: `subprocess.run(["ffmpeg", "-y", ..., output_mp4_path], check=True)
vs = next(s for s in probe["streams"] if s["codec_type"] == "video")
return {..., "frames": vs["nb_frames"]}`,
    afterCode: `if resolved_cp == output_path:
    raise PipelineValidationError("Output path collides with input clip.")
# Encode to sibling tempfile -> verify video+audio via ffprobe -> atomic swap:
os.replace(tmp_path, output_path)`,
  },
  {
    id: 'enum-dataclass-invariants',
    category: ImprovementCategory.DATA_MODEL,
    categoryLabel: 'Data Model & Type Safety',
    severity: 'High',
    originalLines: 'Lines 30–66, 147–150',
    title: 'Enforce SpeechMode / ShotScale / PropTrajectoryMode enums and dialogue invariants',
    problemSummary:
      'speech_mode was an unvalidated string. Passing spoken_line with default speech_mode="none" (or a typo like "voiceover") silently dropped the character dialogue during compile_15s_cut_prompt.',
    bestPracticeFix:
      'Introduce JSON-compatible (str, Enum) types, frozen=True, slots=True dataclasses, immutable tuple fields, and strict __post_init__ checks ensuring spoken_line, speech_mode, and voice_profile_id always agree.',
    beforeCode: `spoken_line: str | None = None
speech_mode: str = "none"  # typos silently drop spoken_line!`,
    afterCode: `class PropTrajectoryMode(str, Enum):
    STATIC_IN_PLACE = "static_in_place"
    RETAINED_IN_HAND = "retained_in_hand"
    EXIT_FRAME_CLEAN = "exit_frame_clean"
    ENTER_FROM_OFFSCREEN = "enter_from_offscreen"
    HAND_PUPPETED_ARC = "hand_puppeted_arc"`,
  },
  {
    id: 'config-driven-guards',
    category: ImprovementCategory.PROMPT_GUARDS,
    categoryLabel: 'Prompt & Continuity Guards',
    severity: 'High',
    originalLines: 'Lines 35–55, 131–145',
    title: 'Wire AnimationRulesConfig booleans across action, depth planes, timed beats, and indoor debris',
    problemSummary:
      'AnimationRulesConfig defined allow_pan, allow_tilt, allow_zoom, allow_transitions_or_dissolves, and max_snoopy_plush_count, but compile_15s_cut_prompt ignored them completely.',
    bestPracticeFix:
      'Reject bare str/bytes in image_refs, wire all AnimationRulesConfig flags dynamically via build_forbidden_patterns(rules, is_interior_shot), and scan action_prompt, depth_staging, and timed_beats together.',
    beforeCode: `if len(image_refs) != active_rules.max_image_references_per_clip:
    raise ValueError(...)
for label, pattern in FORBIDDEN_PROMPT_PATTERNS:  # ignores active_rules!`,
    afterCode: `combined_visual_text = " ".join(text_segments_to_validate)
for label, pattern in build_forbidden_patterns(active_rules, is_interior_shot=cut.is_interior):
    if pattern.search(combined_visual_text):
        raise PipelineValidationError(...)`,
  },
  {
    id: 'canonical-asset-lineage',
    category: ImprovementCategory.DATA_MODEL,
    categoryLabel: 'Data Model & Type Safety',
    severity: 'Medium',
    originalLines: 'Lines 68–128',
    title: 'Attach canonical reference-sheet lineage, Frame-0 rules, and lens metadata across all 17 cuts',
    problemSummary:
      'Only Cut 07 referenced a canonical master sheet ID (fh-window-pov-01), leaving shot-specific keyframe slugs disconnected from the 42-sheet Flores House, prop, and character turnaround packets.',
    bestPracticeFix:
      'Add optional defaulted fields (framing_lens, shot_scale, frame0_plate_rule, canonical_room_ref, canonical_prop_refs, character_look_refs) preserving positional compatibility while making every shot manifest-exportable.',
    beforeCode: `CutAnimationSpec("11A", "The sisters' room...", "fh-cut11a-sisters-room", ...)`,
    afterCode: `CutAnimationSpec(
    "11B", "Pilot Snoopy scooped out of red suitcase...", "fh-cut11b-pilot-snoopy", ...,
    shot_scale=ShotScale.CLOSE_UP,
    prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
    frame0_plate_rule="Frame 0 shows Snoopy in open red suitcase; Lorene scoops & exits top-right",
)`,
  },
  {
    id: 'non-assert-selftest-and-cli',
    category: ImprovementCategory.CLI_TESTING,
    categoryLabel: 'Atomicity, CLI & Testing',
    severity: 'Medium',
    originalLines: 'Lines 191–229',
    title: 'Replace stripped assert checks in run_self_test() and add VO script, VO stem mix & manifest CLI flags',
    problemSummary:
      'run_self_test() used bare assert statements, which Python strips completely under python -O, and CLI lacked manifest export, VO cue-sheet export, VO stem mixing, or cel-cadence flags.',
    bestPracticeFix:
      'Use explicit PipelineValidationError checks in run_self_test(), and add --vo-strategy, --export-vo-script, --vo-tracks, --prompt-profile, --cel-cadence, --motion-tighten, and --export-manifest.',
    beforeCode: `assert len(SCENE_01_17_CUTS) == 17
assert snapback_blocked`,
    afterCode: `# CLI supports: --self-test | --export-vo-script freddie_vo.json
# --vo-tracks 7=vo07.wav 8=vo08.wav 9=vo09.wav 16=vo12.wav --cel-cadence twos`,
  },
];

const PAN_REGEX =
  /\b(?<!no\s)(?:pan(?:s|ning|ned)?\s+(?:left|right|across|toward|to)|whip[- ]pan|truck(?:s|ing|ed)?\s+(?:left|right))\b/i;
const TILT_REGEX =
  /\b(?<!no\s)(?:tilt(?:s|ing|ed)?\s+(?:up|down)|pedestal\s+(?:up|down)|crane\s+(?:up|down))\b/i;
const ZOOM_REGEX =
  /\b(?<!no\s)(?:zoom(?:s|ing|ed)?|push[- ]in|pull[- ]back|dolly(?:\s+(?:in|out|forward|back))?)\b/i;
const PAPER_TEXT_REGEX =
  /\b(?<!no\s)(?<!without\sany\s)(?:lettering\s+['"A-Z]|writes?\s+the\s+words?|writing\s+text|penciling\s+block\s+letters|POWER\s+TO\s+THE\s+PEOPLE)\b/i;
const TRANSITION_REGEX =
  /\b(?<!no\s)(?:dissolves?\s+(?:to|into)|cross[- ]?fades?|fade\s+(?:in|out|to\s+black)|wipe\s+to)\b/i;
const MULTI_SNOOPY_REGEX =
  /\b(?:two|three|multiple|several|both|second|duplicate)\s+(?:goggled\s+)?(?:aviator\s+|pilot\s+)?snoop(?:y|ys|ies)\b/i;
const INDOOR_DEBRIS_REGEX =
  /\b(?<!no\s)(?<!zero\s)(?<!without\s)(?:leaves\s+blowing|blowing\s+leaves|autumn\s+leaves|falling\s+leaves|swirling\s+leaves|indoor\s+windstorm)\b/i;
const DAMPING_ADVERB_REGEX =
  /\b(?:gently|calmly|quietly|steadily|slowly|gradually|dreamy|ethereal|floating|hovering|unhurriedly)\b/gi;
const EXPOSED_EMPTY_CHAIR_REGEX =
  /\b(?:(?:empty|vacant|unoccupied)\s+(?!captain'?s\s+chair)(?:[a-z-]+\s+){0,2}(?:chair|seat)|shows?\s+(?:the\s+|an?\s+|his\s+|her\s+)?empty\s+(?!captain'?s\s+chair)(?:[a-z-]+\s+){0,2}(?:chair|seat))\b/i;
const CHAIR_EXCLUSION_REGEX =
  /\b(?:chair\s+(?:is\s+|completely\s+)?behind\s+(?:the\s+)?camera|past\s+the\s+(?:desk\s+)?chairs?|never\s+shown\s+empty|no\s+empty\s+chair|chair\s+(?:is\s+)?excluded|excludes?\s+(?:[a-z']+\s+)?chair|without\s+(?:showing|exposing)\s+(?:an?\s+|the\s+)?(?:empty\s+)?chair)\b/i;
const SUSPENDED_MOTION_REGEX =
  /\b(?:hangs?\s+in\s+mid[- ]?air|suspended\s+(?:in\s+)?mid[- ]?(?:air|arc|throw)|stops?\s+mid[- ]?(?:air|arc|throw|toss|fall)|freezes?\s+mid[- ]?(?:air|arc|throw|fall)|incomplete\s+(?:arc|toss|throw|movement)|without\s+(?:ever\s+)?landing)\b/i;
const TRUNCATED_TOSS_REGEX =
  /\b(?:toss(?:es|ing)?|throws?|throwing|flings?|flinging|pitches?|pitching|hurls?|hurling)\b[^.!?]{0,70}\binto\s+the\s+air\b(?![^.!?]*\b(?:lands?|settles?|flutters?\s+down|drops?\s+(?:down|into|onto)|falls?\s+(?:down|into|onto)|arcs?\s+(?:down|into|off)|exits?|clears?\b|off[- ]?(?:frame|screen)|out\s+of\s+frame|onto\b)\b)/i;
const COMPLETED_EXIT_REGEX =
  /\b(?:off[- ]?(?:frame|screen)|out\s+of\s+(?:frame|sight|corridor\s+view)|exits?\s+(?:cleanly|past|frame|off|through|out|the)|exit\s+(?:past|off|frame)|lifts?\s+clear|clears?\s+(?:the\s+)?(?:lower\s+|upper\s+)?(?:frame|corridor|doorway)|past\s+the\s+(?:[a-z-]+\s+){0,2}(?:border|doorway|frame)|below\s+(?:the\s+)?(?:dark\s+|black\s+)?ridge|behind\s+the\s+(?:low\s+)?(?:dark\s+|black\s+)?ridge|walks?\s+out|retreats?\s+into)\b/i;
const COMPLETED_LANDING_REGEX =
  /\b(?:settles?\b|lands?\b|drops?\s+(?:briskly\s+|cleanly\s+|rapidly\s+)?(?:in|into|onto|straight)|rests?\s+(?:inside|on|against|motionless))\b/i;
export const RAW_SHEET_IMAGE_REF_REGEX =
  /(?:4[-_]?walls(?:[-_]\d+)?(?:\.(?:png|jpe?g|webp))?$|2x2[_-]?grid|turnaround|(?:^|\/)(?:char|prop)[_-]sheet|faf5e8|references\/(?:rooms|characters|props)\/)/i;
const SLOW_MOTION_GENERATION_REGEX =
  /\b(?<!zero\s)(?<!no\s)(?:slow[- ]?motion(?:\s+(?:generation|clip|footage|drift))?|0\.[1-9]\d*x\s*(?:speed|slow)|stretch\s+(?:8s\s+|10s\s+)?to\s+15s|slomo|time[- ]?stretch(?:ed|ing)?)\b/i;
const SELF_DRAWING_INSERT_REGEX =
  /\b(?:draw\s+a\s+picture|draws?\s+(?:the\s+whole|itself|by\s+itself)|self[- ]?drawing|strokes?\s+appear\s+without\s+(?:a\s+)?hand)\b/i;
const DRAWING_MICRO_STROKE_ACTION_REGEX =
  /\b(?:charcoal|sketch(?:ing)?|pencil|kneaded\s+eraser|contour\s+line|drawing\s+(?:sheet|pad|paper))\b/i;

export function detectDampingAdverbs(text: string): string[] {
  const matches = text.match(DAMPING_ADVERB_REGEX) ?? [];
  return Array.from(new Set(matches.map((m) => m.toLowerCase()))).sort();
}

export function auditSceneContinuity(
  cuts: CutAnimationSpec[] = SCENE_01_17_CUTS,
): SceneContinuityAudit {
  const sameRoomTransitions: SceneContinuityAudit['sameRoomTransitions'] = [];
  const scaleStepWarnings: string[] = [];
  const voiceProfileWarnings: string[] = [];

  for (let i = 0; i < cuts.length - 1; i += 1) {
    const curr = cuts[i];
    const next = cuts[i + 1];
    if (curr.canonicalRoomRef && curr.canonicalRoomRef === next.canonicalRoomRef) {
      const sameScale = curr.shotScale === next.shotScale;
      sameRoomTransitions.push({
        fromCut: curr.cutId,
        toCut: next.cutId,
        room: curr.canonicalRoomRef,
        fromScale: curr.shotScale,
        toScale: next.shotScale,
        steppedCleanly: !sameScale,
      });
      if (sameScale) {
        scaleStepWarnings.push(
          `Cuts ${curr.cutId} -> ${next.cutId} share room '${curr.canonicalRoomRef}' without stepping shot_scale (${curr.shotScale}).`,
        );
      }
    }
  }

  for (const cut of cuts) {
    if (cut.speechMode !== SpeechMode.NONE && !cut.voiceProfileId) {
      voiceProfileWarnings.push(
        `Cut ${cut.cutId} (${cut.speechMode}) has no voice_profile_id anchor.`,
      );
    }
  }

  const exitOrEntryCuts = cuts
    .filter((c) =>
      [
        PropTrajectoryMode.EXIT_FRAME_CLEAN,
        PropTrajectoryMode.ENTER_FROM_OFFSCREEN,
        PropTrajectoryMode.HAND_PUPPETED_ARC,
      ].includes(c.propTrajectory),
    )
    .map((c) => c.cutId);

  return {
    sameRoomTransitions,
    scaleStepWarnings,
    voiceProfileWarnings,
    exitOrEntryCuts,
  };
}

export function exportVoiceoverCueSheet(cuts: CutAnimationSpec[] = SCENE_01_17_CUTS) {
  const voCues = cuts
    .map((cut, index) => ({ cut, index }))
    .filter(
      ({ cut }) =>
        cut.speechMode === SpeechMode.OFFSCREEN_VOICEOVER && Boolean(cut.spokenLine),
    )
    .map(({ cut, index }) => {
      const startSec = index * 15;
      const endSec = (index + 1) * 15;
      const profile = VOICE_PROFILES[cut.voiceProfileId];
      return {
        cutId: cut.cutId,
        clipIndex: index,
        timelineWindow: `${String(startSec).padStart(3, '0')}s–${String(endSec).padStart(3, '0')}s`,
        speaker: profile?.displayName ?? 'Narrator',
        timbreLock: profile?.timbreDescriptor ?? '',
        line: cut.spokenLine ?? '',
      };
    });

  return {
    combinedFreddieNarration: voCues.map((c) => c.line).join(' '),
    voCues,
  };
}

export function validateAndCompileCutPrompt(params: {
  cutId: string;
  actionPrompt: string;
  spokenLine: string | null;
  speechMode: SpeechMode;
  imageRefs: string[];
  voiceProfileId?: string;
  framingLens?: string;
  shotScale?: ShotScale;
  composition?: string;
  characterLookRefs?: string[];
  isInterior?: boolean;
  propTrajectory?: PropTrajectoryMode;
  frame0PlateRule?: string;
  depthStaging?: DepthStagingSpec | null;
  timedBeats?: TimedBeatSpec[];
  microActingNote?: string;
  recommendedCelCadence?: CelCadence;
  cutawayTier?: CutawayTier;
  saySeeTrigger?: string | null;
  bridgePurpose?: string | null;
  referenceHighlightRef?: string | null;
  negativeSurfaceLocks?: string[];
  rules?: AnimationRulesConfig;
}): PromptValidationResult {
  const rules = params.rules ?? DEFAULT_ANIMATION_RULES;
  const allowCutIns = rules.allowCutIns ?? false;
  const enforceComposedKeyframeBridge = rules.enforceComposedKeyframeBridge ?? true;
  const allowSlowMotionInGeneration = rules.allowSlowMotionInGeneration ?? false;
  const multiplane2DLock = rules.multiplane2DLock ?? true;
  const midMotionNegativeSurfaceLock = rules.midMotionNegativeSurfaceLock ?? true;
  const singleMicroStrokeInsertLock = rules.singleMicroStrokeInsertLock ?? true;
  const diegeticFoleyOnlyLock = rules.diegeticFoleyOnlyLock ?? true;
  const isInterior = params.isInterior ?? true;
  const shotScale = params.shotScale ?? ShotScale.MEDIUM;
  const propTrajectory = params.propTrajectory ?? PropTrajectoryMode.STATIC_IN_PLACE;
  const lookRefs = params.characterLookRefs ?? [];
  const errors: string[] = [];
  const checkedGuards: PromptValidationResult['checkedGuards'] = [];

  const isDisallowedCutInScale =
    shotScale === ShotScale.CLOSE_UP || shotScale === ShotScale.EXTREME_CLOSE;
  const isDisallowedInsertComp = params.composition === 'tactile_insert';
  const cutInGuardPassed = allowCutIns || (!isDisallowedCutInScale && !isDisallowedInsertComp);
  if (!cutInGuardPassed) {
    errors.push(
      `Cut ${params.cutId}: Cut-ins and tight insert lenses (${shotScale}${isDisallowedInsertComp ? ' / tactile_insert' : ''}) are disabled when allowCutIns=false; clamp to wide, medium_wide, medium, or medium_close.`,
    );
  }
  checkedGuards.push({
    label: 'No Cut-In Scale & Insert Guard',
    passed: cutInGuardPassed,
    detail: allowCutIns
      ? 'Cut-ins explicitly permitted via allowCutIns=true override'
      : cutInGuardPassed
        ? `Scale '${shotScale}' keeps full torso/arms and props in frame`
        : `Blocked cut-in scale/composition (${shotScale}${isDisallowedInsertComp ? ' / tactile_insert' : ''})`,
  });

  const nonEmptyRefs = params.imageRefs.map((r) => r.trim()).filter(Boolean);
  const hasBlankRef = nonEmptyRefs.length !== params.imageRefs.length;
  const refCountPassed =
    !hasBlankRef && params.imageRefs.length === rules.maxImageReferencesPerClip;

  if (!refCountPassed) {
    const msg = hasBlankRef
      ? `Cut ${params.cutId}: image_refs contains an empty/whitespace reference ID.`
      : `Cut ${params.cutId}: Pass exactly ${rules.maxImageReferencesPerClip} starting keyframe (got ${params.imageRefs.length}) to prevent end-frame prop snap-back.`;
    errors.push(msg);
  }
  checkedGuards.push({
    label: 'Single Keyframe Anti-Snap-Back',
    passed: refCountPassed,
    detail: refCountPassed
      ? `Exactly ${params.imageRefs.length} non-empty anchor (${params.imageRefs[0]})`
      : `Expected ${rules.maxImageReferencesPerClip} valid reference, got ${params.imageRefs.length}`,
  });

  const rawSheetRefMatch = nonEmptyRefs.find((ref) => RAW_SHEET_IMAGE_REF_REGEX.test(ref));
  const keyframeBridgePassed = !enforceComposedKeyframeBridge || !rawSheetRefMatch;
  if (!keyframeBridgePassed && rawSheetRefMatch) {
    errors.push(
      `Cut ${params.cutId} violates SHOT_FIRST_FRAME_KEYFRAME Composed Keyframe Bridge: "${rawSheetRefMatch}" is a raw turnaround/prop/4-wall sheet. Stage 2 video MUST receive a composed 16:9 starting keyframe PNG only.`,
    );
  }
  checkedGuards.push({
    label: 'SHOT_FIRST_FRAME_KEYFRAME Composed Keyframe Bridge',
    passed: keyframeBridgePassed,
    detail: keyframeBridgePassed
      ? 'Stage 2 input is a dedicated 16:9 starting keyframe reference'
      : `Blocked raw reference plate "${rawSheetRefMatch ?? ''}" from direct video input`,
  });

  const cleanLine = params.spokenLine?.trim() ?? '';
  let speechInvariantPassed = true;
  if (params.speechMode === SpeechMode.NONE && cleanLine.length > 0) {
    speechInvariantPassed = false;
    errors.push(
      `Cut ${params.cutId}: spoken_line is populated while speech_mode is 'none' (dialogue would be silently dropped).`,
    );
  } else if (params.speechMode !== SpeechMode.NONE && cleanLine.length === 0) {
    speechInvariantPassed = false;
    errors.push(
      `Cut ${params.cutId}: speech_mode is '${params.speechMode}' but spoken_line is empty.`,
    );
  }
  checkedGuards.push({
    label: 'Dialogue & SpeechMode Invariant',
    passed: speechInvariantPassed,
    detail: speechInvariantPassed
      ? `Mode '${params.speechMode}' matches dialogue state`
      : `Mismatch between speech_mode '${params.speechMode}' and spoken_line`,
  });

  const cleanAction = params.actionPrompt.trim();
  if (!cleanAction) {
    errors.push(`Cut ${params.cutId}: action_prompt must be a non-empty string.`);
  }

  const segments: string[] = [cleanAction];
  if (params.depthStaging) {
    segments.push(
      params.depthStaging.foreground,
      params.depthStaging.midground,
      params.depthStaging.background,
      params.depthStaging.lightingAndDof,
      params.depthStaging.environmentalClock,
    );
  }
  for (const beat of params.timedBeats ?? []) {
    segments.push(beat.instruction);
  }
  if (params.microActingNote) {
    segments.push(params.microActingNote);
  }
  const combinedVisualText = segments.join(' ');

  const patternChecks: { enabled: boolean; label: string; regex: RegExp }[] = [
    { enabled: !rules.allowPan, label: 'camera pan', regex: PAN_REGEX },
    { enabled: !rules.allowTilt, label: 'camera tilt', regex: TILT_REGEX },
    { enabled: !rules.allowZoom, label: 'camera zoom/push', regex: ZOOM_REGEX },
    {
      enabled: !rules.allowTextWritingOnPaper,
      label: 'writing text on paper',
      regex: PAPER_TEXT_REGEX,
    },
    {
      enabled: !rules.allowTransitionsOrDissolves,
      label: 'optical transition/dissolve',
      regex: TRANSITION_REGEX,
    },
    {
      enabled: rules.maxSnoopyPlushCount === 1,
      label: 'duplicate Snoopy plush',
      regex: MULTI_SNOOPY_REGEX,
    },
    {
      enabled: rules.forbidIndoorWeatherDebris && isInterior,
      label: 'indoor blowing leaves/debris hallucination',
      regex: INDOOR_DEBRIS_REGEX,
    },
  ];

  for (const check of patternChecks) {
    if (!check.enabled) {
      checkedGuards.push({
        label: `Rule: ${check.label}`,
        passed: true,
        detail:
          check.label === 'indoor blowing leaves/debris hallucination' && !isInterior
            ? 'Exterior/window sightline (indoor guard bypassed)'
            : 'Explicitly permitted via AnimationRulesConfig override',
      });
      continue;
    }
    const matched = check.regex.exec(combinedVisualText);
    const passed = !matched;
    if (matched) {
      errors.push(
        `Cut ${params.cutId} violates rule [${check.label}]: matched "${matched[0]}".`,
      );
    }
    checkedGuards.push({
      label: `Rule: ${check.label}`,
      passed,
      detail: matched ? `Blocked token: "${matched[0]}"` : 'Zero forbidden tokens detected',
    });
  }

  const slowMoMatch =
    !allowSlowMotionInGeneration && !rules.videoSpecOverride
      ? SLOW_MOTION_GENERATION_REGEX.exec(combinedVisualText)
      : null;
  const slowMoPassed = !slowMoMatch;
  if (!slowMoPassed && slowMoMatch) {
    errors.push(
      `Cut ${params.cutId} violates No Slow-Motion Generation Guard: matched "${slowMoMatch[0]}". Render real-time 1.0x motion only (never slow-mo/stretch to fill 15.0s).`,
    );
  }
  checkedGuards.push({
    label: 'No Slow-Motion Generation Guard (1.0x Real-Time)',
    passed: slowMoPassed,
    detail: slowMoPassed
      ? 'Real-time 1.0x animation pace locked (0 slow-mo/stretch tokens)'
      : `Blocked slow-mo generation token: "${slowMoMatch?.[0] ?? ''}"`,
  });

  const selfDrawingMatch = singleMicroStrokeInsertLock
    ? SELF_DRAWING_INSERT_REGEX.exec(combinedVisualText)
    : null;
  const microStrokePassed = !selfDrawingMatch;
  if (!microStrokePassed && selfDrawingMatch) {
    errors.push(
      `Cut ${params.cutId} violates Single Micro-Stroke Insert Lock: matched "${selfDrawingMatch[0]}". Specify one intentional hand stroke on pre-drawn artwork instead of self-drawing lines.`,
    );
  }
  checkedGuards.push({
    label: 'Single Micro-Stroke Insert Choreography Lock',
    passed: microStrokePassed,
    detail: microStrokePassed
      ? 'Zero self-drawing clichés; intentional stroke choreography enforced'
      : `Blocked self-drawing phrase: "${selfDrawingMatch?.[0] ?? ''}"`,
  });

  // Empty-Chair POV Continuity Guard: non-character room/window cutaways must not expose an empty chair where a seated character belongs
  const chairCheckText = [
    cleanAction,
    params.frame0PlateRule ?? '',
    params.depthStaging?.foreground ?? '',
    params.depthStaging?.midground ?? '',
    params.depthStaging?.background ?? '',
  ].join(' ');
  const emptyChairMatch =
    lookRefs.length === 0 ? EXPOSED_EMPTY_CHAIR_REGEX.exec(chairCheckText) : null;
  const hasChairExclusion = CHAIR_EXCLUSION_REGEX.test(chairCheckText);
  const emptyChairGuardPassed = !emptyChairMatch || hasChairExclusion;
  if (!emptyChairGuardPassed && emptyChairMatch) {
    errors.push(
      `Cut ${params.cutId} violates Empty-Chair POV Continuity Guard: non-character cutaway exposes "${emptyChairMatch[0]}" without framing past/excluding the occupied seat.`,
    );
  }
  checkedGuards.push({
    label: 'Empty-Chair POV Continuity Guard',
    passed: emptyChairGuardPassed,
    detail:
      lookRefs.length > 0
        ? 'Character present in shot (cast look-ref active)'
        : emptyChairGuardPassed
          ? hasChairExclusion
            ? 'Camera frames past/behind occupied chair (no vanishing-actor contradiction)'
            : 'Zero exposed empty-chair contradictions'
          : `Exposed empty seat in non-character POV ("${emptyChairMatch?.[0] ?? ''}")`,
  });

  // Completed-Movement Physics Guard: block truncated mid-air arcs or incomplete frame exits/landings
  const trajectoryText = [
    cleanAction,
    params.frame0PlateRule ?? '',
    ...(params.timedBeats ?? []).map((b) => b.instruction),
  ].join(' ');
  const suspendedMatch =
    SUSPENDED_MOTION_REGEX.exec(combinedVisualText) ??
    TRUNCATED_TOSS_REGEX.exec(combinedVisualText);
  let completedMovementPassed = !suspendedMatch;
  let completedMovementDetail = 'Complete physical progression (entry -> action -> exit/settle)';
  if (suspendedMatch) {
    completedMovementDetail = `Truncated/suspended motion blocked: "${suspendedMatch[0]}"`;
    errors.push(
      `Cut ${params.cutId} violates Completed-Movement Physics Guard: truncated or mid-air suspended motion ("${suspendedMatch[0]}"). Describe the full entry-to-landing or off-frame exit arc.`,
    );
  } else if (
    propTrajectory === PropTrajectoryMode.EXIT_FRAME_CLEAN &&
    !COMPLETED_EXIT_REGEX.test(trajectoryText)
  ) {
    completedMovementPassed = false;
    completedMovementDetail =
      'EXIT_FRAME_CLEAN trajectory lacks explicit off-frame exit/clear completion';
    errors.push(
      `Cut ${params.cutId} violates Completed-Movement Physics Guard: propTrajectory='exit_frame_clean' requires an explicit off-frame exit or clear state so moving objects never stall mid-frame.`,
    );
  } else if (
    propTrajectory === PropTrajectoryMode.ENTER_FROM_OFFSCREEN &&
    !COMPLETED_LANDING_REGEX.test(trajectoryText)
  ) {
    completedMovementPassed = false;
    completedMovementDetail =
      'ENTER_FROM_OFFSCREEN trajectory lacks explicit landing/settle completion';
    errors.push(
      `Cut ${params.cutId} violates Completed-Movement Physics Guard: propTrajectory='enter_from_offscreen' requires an explicit landing or settle state.`,
    );
  }
  checkedGuards.push({
    label: 'Completed-Movement Physics Guard',
    passed: completedMovementPassed,
    detail: completedMovementDetail,
  });

  // Purposeful Bridge Cutaway Guard: OPTIONAL_MOTIF shots must declare a say-see trigger or bridge purpose
  const isOptionalMotif = params.cutawayTier === 'OPTIONAL_MOTIF';
  const hasBridgeMotivation = Boolean(
    params.bridgePurpose?.trim() || params.saySeeTrigger?.trim(),
  );
  const bridgeGuardPassed = !isOptionalMotif || hasBridgeMotivation;
  if (!bridgeGuardPassed) {
    errors.push(
      `Cut ${params.cutId} violates Purposeful Bridge Cutaway Guard: cutawayTier='OPTIONAL_MOTIF' requires a saySeeTrigger or bridgePurpose (unmotivated empty static bridge shots are blocked).`,
    );
  }
  checkedGuards.push({
    label: 'Purposeful Bridge Cutaway Guard',
    passed: bridgeGuardPassed,
    detail: isOptionalMotif
      ? bridgeGuardPassed
        ? `Motivated OPTIONAL_MOTIF bridge (${params.saySeeTrigger?.trim() || params.bridgePurpose?.trim()})`
        : 'Unmotivated OPTIONAL_MOTIF bridge shot blocked'
      : 'CORE narrative spine shot',
  });

  const dampingAdverbs = detectDampingAdverbs(cleanAction);
  const beats = params.timedBeats ?? [];
  const depth = params.depthStaging ?? null;
  const isEnriched = rules.promptProfile === PromptProfile.ENRICHED_GHIBLI;
  const motionAudit: MotionDepthAudit = {
    dampingAdverbs,
    hasThreePlaneDepth:
      isEnriched &&
      Boolean(
        depth &&
          depth.foreground.trim() &&
          depth.midground.trim() &&
          depth.background.trim(),
      ),
    hasTimestampedBeats: isEnriched && beats.length >= 2,
    hasMaHoldWindow: isEnriched && beats.some((b) => b.phase === 'ma_hold'),
    hasMicroActingOverlap: isEnriched && Boolean(params.microActingNote?.trim()),
    shotScale,
    propTrajectory,
    hasFrame0PlateRule: Boolean(params.frame0PlateRule?.trim()),
  };

  if (errors.length > 0) {
    return { valid: false, compiledPrompt: null, errors, checkedGuards, motionAudit };
  }

  const constraints: string[] = [];
  if (!rules.allowPan) constraints.push('no pan');
  if (!rules.allowTilt) constraints.push('no tilt');
  if (!rules.allowZoom) constraints.push('no zoom');
  constraints.push('no camera movement');
  if (!rules.allowTransitionsOrDissolves) constraints.push('no dissolves');
  if (!rules.allowTextWritingOnPaper) constraints.push('no text on paper');
  if (rules.forbidIndoorWeatherDebris && isInterior) {
    constraints.push('clean indoor air with zero blowing leaves');
  }

  const cadence = params.recommendedCelCadence ?? CelCadence.TWOS_12IN24;
  const cadenceCue =
    cadence !== CelCadence.ONES_24FPS
      ? 'animated on crisp traditional twos (12fps cel timing with snappy real-time weight, zero slow-motion float)'
      : 'natural real-time 1.0x atmospheric motion';

  let prefix: string;
  let body: string;

  const castVisualsClause = formatCastVisualsLine(lookRefs);

  if (!isEnriched || (!depth && beats.length === 0)) {
    prefix = `${rules.clipDurationSec}-second traditional 2D hand-drawn Studio Ghibli cel animation in a completely stationary locked-off tripod shot (strictly fixed static camera: ${constraints.join(', ')}). `;
    body = castVisualsClause ? `${castVisualsClause} ${cleanAction}` : cleanAction;
  } else {
    const lensTag = params.framingLens ? ` (${params.framingLens})` : '';
    prefix = `${rules.clipDurationSec}-second traditional 2D hand-drawn Studio Ghibli cel animation${lensTag}, ${cadenceCue}, bolted-down tripod frame (${constraints.join(', ')}). `;
    const parts: string[] = [];
    if (castVisualsClause) {
      parts.push(castVisualsClause);
    }
    if (multiplane2DLock) {
      parts.push(
        'Multiplane 2D lock: crisp flat cel planes over hand-painted matte plates only, zero 3D CGI mesh extrusion or orbital camera drift.',
      );
    }
    parts.push(cleanAction);
    if (propTrajectory !== PropTrajectoryMode.STATIC_IN_PLACE) {
      parts.push(TRAJECTORY_GUIDANCE_TEXT[propTrajectory]);
    }
    if (
      singleMicroStrokeInsertLock &&
      DRAWING_MICRO_STROKE_ACTION_REGEX.test(combinedVisualText)
    ) {
      parts.push(
        'Micro-stroke choreography lock: hand executes one crisp intentional stroke only on pre-drawn artwork (no auto-completing sketch).',
      );
    }
    if (midMotionNegativeSurfaceLock) {
      const surfaceItems =
        params.negativeSurfaceLocks && params.negativeSurfaceLocks.length > 0
          ? params.negativeSurfaceLocks
          : [
              ...(lookRefs.some((r) => r.includes('freddie') || r.includes('alfredo'))
                ? ['bare watchless left wrist']
                : []),
              'locked wardrobe collars/cuffs',
              'zero spontaneous wristwatches or added props/furniture',
            ];
      parts.push(`Mid-motion negative surface lock: ${surfaceItems.join(', ')}.`);
    }
    if (depth) {
      parts.push(
        `Depth staging — Foreground: ${depth.foreground}. Midground: ${depth.midground}. Background: ${depth.background}. Optics & ambient clock: ${depth.lightingAndDof}; ${depth.environmentalClock}.`,
      );
    }
    if (beats.length > 0) {
      const beatText = beats
        .map((b) => `[${b.window}] ${b.instruction}`)
        .join(' ');
      parts.push(`Timing beats: ${beatText}`);
    }
    if (params.microActingNote?.trim()) {
      parts.push(
        `Secondary overlap: ${params.microActingNote.trim()}`,
      );
    }
    body = parts.join(' ');
  }

  const voiceProfile = params.voiceProfileId
    ? VOICE_PROFILES[params.voiceProfileId]
    : undefined;
  let speechSuffix = '';
  const foleyClause = diegeticFoleyOnlyLock
    ? ', zero musical score, zero unprompted speech or vocal sighs'
    : '';
  if (cleanLine && params.speechMode === SpeechMode.ONSCREEN_LIP_SYNC) {
    const timbreClause =
      voiceProfile && isEnriched ? ` (${voiceProfile.timbreDescriptor})` : '';
    speechSuffix = ` Speaking naturally in real-time lip-sync${timbreClause}: "${cleanLine}"`;
  } else if (cleanLine && params.speechMode === SpeechMode.OFFSCREEN_VOICEOVER) {
    if (!isEnriched) {
      speechSuffix = ` Offscreen voice-over narrates: "${cleanLine}"`;
    } else if (
      rules.voiceContinuityStrategy === VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM
    ) {
      speechSuffix =
        ` Audio track: quiet natural room tone and subtle diegetic foley only (zero generated speech${foleyClause}; continuous narrator master voice-over stem is mixed in post).`;
    } else {
      const timbreClause = voiceProfile ? ` [${voiceProfile.timbreDescriptor}]` : '';
      speechSuffix = ` Offscreen voice-over narrates${timbreClause}: "${cleanLine}"`;
    }
  } else if (isEnriched && diegeticFoleyOnlyLock) {
    speechSuffix =
      ' Audio track: quiet natural room tone and subtle diegetic foley only (zero musical score, zero unprompted speech or vocal sighs).';
  }

  return {
    valid: true,
    compiledPrompt: `${prefix}${body}${speechSuffix}`,
    errors: [],
    checkedGuards,
    motionAudit,
  };
}

export const ALLOWED_X264_PRESETS = [
  'ultrafast',
  'superfast',
  'veryfast',
  'faster',
  'fast',
  'medium',
  'slow',
  'slower',
  'veryslow',
] as const;

export type X264Preset = (typeof ALLOWED_X264_PRESETS)[number];

const CONTROL_CHAR_PATTERN = /[\0\r\n]/;

/**
 * Escapes an arbitrary string as a single-quoted POSIX shell token so
 * `$()`, backticks, `;`, `&`, `|`, and quotes can never execute commands.
 */
export function posixShellQuote(arg: string): string {
  if (arg.length === 0) {
    throw new Error('CLI argument cannot be empty.');
  }
  if (CONTROL_CHAR_PATTERN.test(arg)) {
    throw new Error('CLI argument must not contain null bytes or newline characters.');
  }
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

/**
 * Validates a CLI file path and prefixes leading-dash relative paths with `./`
 * so tools like `ffmpeg` and `mv` never interpret filenames as CLI option flags.
 */
export function normalizeSafeCliPath(rawPath: string, label = 'Path'): string {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    throw new Error(`${label} cannot be empty.`);
  }
  if (CONTROL_CHAR_PATTERN.test(trimmed)) {
    throw new Error(`${label} must not contain null bytes or newline characters.`);
  }
  return trimmed.startsWith('-') ? `./${trimmed}` : trimmed;
}

export const FRAME_DURATION_24FPS = 1 / 24;

export function snapToFrame24(sec: number): number {
  return Math.round(sec * 24) / 24;
}

export function buildFfmpegMasteringPreview(params: {
  clips: ClipInputSimulation[];
  outputPath: string;
  preset?: string;
  crf?: number;
  celCadence?: CelCadence;
  motionTightenFactor?: number;
}): {
  filtergraph: string;
  command: string;
  silentFallbackCount: number;
  externalVoCount: number;
} {
  const preset = params.preset ?? 'veryfast';
  const crf = params.crf ?? 18;
  const celCadence = params.celCadence ?? CelCadence.TWOS_12IN24;
  const tighten = params.motionTightenFactor ?? 1.0;

  if (params.clips.length === 0) {
    throw new Error('At least one input clip is required to build an FFmpeg mastering command.');
  }
  if (!(ALLOWED_X264_PRESETS as readonly string[]).includes(preset)) {
    throw new Error(
      `Invalid x264 preset "${preset}". Expected one of: ${ALLOWED_X264_PRESETS.join(', ')}.`,
    );
  }
  if (!Number.isInteger(crf) || crf < 0 || crf > 51) {
    throw new Error(`CRF must be an integer between 0 and 51, got ${crf}.`);
  }
  if (!Number.isFinite(tighten) || tighten < 1.0 || tighten > 1.25) {
    throw new Error(`motionTightenFactor must be between 1.0 and 1.25, got ${tighten}.`);
  }

  const safeOutputPath = normalizeSafeCliPath(params.outputPath, 'Output master path');

  const stages: string[] = [];
  const concatLegs: string[] = [];
  const extraVoInputs: string[] = [];
  const voInputIdxByClip = new Map<number, number>();
  let nextFfmpegIdx = params.clips.length;

  params.clips.forEach((clip, idx) => {
    if (clip.voStemFilename?.trim()) {
      const safeVoPath = normalizeSafeCliPath(clip.voStemFilename, `Clip ${idx} VO stem path`);
      extraVoInputs.push(`-i ${posixShellQuote(safeVoPath)}`);
      voInputIdxByClip.set(idx, nextFfmpegIdx);
      nextFfmpegIdx += 1;
    }
  });

  let silentFallbackCount = 0;

  params.clips.forEach((clip, idx) => {
    if (!Number.isFinite(clip.durationSec) || clip.durationSec <= 0) {
      throw new Error(`Clip ${idx} durationSec must be > 0, got ${clip.durationSec}.`);
    }

    const hasTrim = clip.trimStartSec != null || clip.trimEndSec != null;
    const rawStart = clip.trimStartSec ?? 0;
    const rawEnd = clip.trimEndSec ?? clip.durationSec;
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) {
      throw new Error(`Clip ${idx} trim bounds must be finite numbers.`);
    }
    const snappedStart = snapToFrame24(rawStart);
    const snappedEnd =
      clip.trimEndSec != null ? Math.min(clip.durationSec, snapToFrame24(rawEnd)) : clip.durationSec;
    if (snappedStart < 0 || snappedEnd <= snappedStart || snappedEnd > clip.durationSec + 1e-6) {
      throw new Error(
        `Clip ${idx} invalid 24fps trim window [${snappedStart.toFixed(4)}s, ${snappedEnd.toFixed(4)}s] for duration ${clip.durationSec}s.`,
      );
    }

    const trimmedSpan = snappedEnd - snappedStart;
    const isLipSync = clip.speechMode === SpeechMode.ONSCREEN_LIP_SYNC;
    const clipTighten = isLipSync ? 1.0 : tighten;
    const clipTightenV = clipTighten > 1.0001 ? `setpts=PTS/${clipTighten.toFixed(4)},` : '';
    const clipTightenA = clipTighten > 1.0001 ? `,atempo=${clipTighten.toFixed(4)}` : '';

    const effectiveCadence = isLipSync ? CelCadence.ONES_24FPS : celCadence;
    let clipCadenceFilter = 'fps=24';
    if (effectiveCadence === CelCadence.TWOS_12IN24) {
      clipCadenceFilter = 'fps=12,fps=24';
    } else if (effectiveCadence === CelCadence.ADAPTIVE_TWOS) {
      clipCadenceFilter = 'mpdecimate=hi=64:lo=32:frac=0.33:max=1,fps=12,fps=24';
    }

    const trimVPrefix = hasTrim
      ? `trim=start=${snappedStart.toFixed(6)}:end=${snappedEnd.toFixed(6)},setpts=PTS-STARTPTS,`
      : '';
    const trimAPrefix = hasTrim
      ? `atrim=start=${snappedStart.toFixed(6)}:end=${snappedEnd.toFixed(6)},asetpts=PTS-STARTPTS,`
      : '';

    const effectiveDur = trimmedSpan / clipTighten;
    const hasVoMix = voInputIdxByClip.has(idx);
    const baseAudioLabel = hasVoMix ? `abase${idx}` : `a${idx}`;

    stages.push(
      `[${idx}:v]${trimVPrefix}${clipTightenV}${clipCadenceFilter},scale=3840:2160:force_original_aspect_ratio=increase:flags=lanczos,crop=3840:2160:(iw-3840)/2:(ih-2160)/2,setsar=1,format=yuv420p[v${idx}]`,
    );
    if (clip.hasAudio) {
      stages.push(
        `[${idx}:a]${trimAPrefix}aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,aresample=48000:async=1${clipTightenA},atrim=0:${effectiveDur.toFixed(6)},asetpts=PTS-STARTPTS[${baseAudioLabel}]`,
      );
    } else {
      silentFallbackCount += 1;
      stages.push(
        `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${effectiveDur.toFixed(6)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[${baseAudioLabel}]`,
      );
    }

    if (hasVoMix) {
      const voIdx = voInputIdxByClip.get(idx)!;
      stages.push(
        `[${voIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${effectiveDur.toFixed(6)},atrim=0:${effectiveDur.toFixed(6)},asetpts=PTS-STARTPTS[avo${idx}]`,
      );
      stages.push(
        `[${baseAudioLabel}]volume=0.28[abed${idx}];[abed${idx}][avo${idx}]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a${idx}]`,
      );
    }

    concatLegs.push(`[v${idx}][a${idx}]`);
  });

  stages.push(`${concatLegs.join('')}concat=n=${params.clips.length}:v=1:a=1[vcat][aout]`);
  stages.push('[vcat]unsharp=5:5:0.35:5:5:0.0,format=yuv420p[vout]');

  const filtergraph = stages.join('; ');
  const allInputs = [
    ...params.clips.map((c, idx) =>
      `-i ${posixShellQuote(normalizeSafeCliPath(c.filename, `Clip ${idx} filename`))}`,
    ),
    ...extraVoInputs,
  ].join(' ');
  const tmpTarget = `${safeOutputPath.replace(/\.mp4$/i, '')}.tmp.mp4`;

  const command = [
    `ffmpeg -nostdin -y -v error ${allInputs} \\`,
    `  -filter_complex ${posixShellQuote(stages.join(';'))} \\`,
    `  -map '[vout]' -map '[aout]' \\`,
    `  -c:v libx264 -preset ${preset} -crf ${crf} -profile:v high -level:v 5.1 \\`,
    `  -r 24 -vsync cfr -video_track_timescale 24000 \\`,
    `  -c:a aac -b:a 256k -ac 2 -movflags +faststart \\`,
    `  ${posixShellQuote(tmpTarget)} && mv -- ${posixShellQuote(tmpTarget)} ${posixShellQuote(safeOutputPath)}`,
  ].join('\n');

  return {
    filtergraph,
    command,
    silentFallbackCount,
    externalVoCount: voInputIdxByClip.size,
  };
}

export function validateVideoFfprobeSpec(
  probe: VideoFfprobeMetadata,
  options: {
    strict4k15s24fpsOnly?: boolean;
    videoSpecOverride?: VideoSpecOverride | null;
  } = {},
): VideoFfprobeGateResult {
  const strict = options.strict4k15s24fpsOnly ?? STRICT_4K_15S_24FPS_ONLY;
  const ov = options.videoSpecOverride ?? null;
  const targetWidth = ov?.width ?? 3840;
  const targetHeight = ov?.height ?? 2160;
  const targetFps = ov?.fps ?? 24;
  const targetDurationSec = ov?.durationSec ?? 15.0;
  const targetFrames = Math.round(targetDurationSec * targetFps);
  const errors: string[] = [];

  if (!strict && !ov) {
    return {
      valid: true,
      status: 'COMPLETED_LOCKED',
      errors: [],
      targetWidth: probe.width,
      targetHeight: probe.height,
      targetFps: targetFps,
      targetDurationSec: probe.durationSec,
      targetFrames: probe.nbFrames,
    };
  }

  if (probe.width !== targetWidth || probe.height !== targetHeight) {
    errors.push(
      `Resolution ${probe.width}x${probe.height} violates mandatory ${targetWidth}x${targetHeight} 4K UHD lock.`,
    );
  }
  const normalizedRate = probe.rFrameRate.trim();
  const expectedRateStr = `${targetFps}/1`;
  const parsedRate = normalizedRate.includes('/')
    ? Number(normalizedRate.split('/')[0]) / (Number(normalizedRate.split('/')[1]) || 1)
    : Number(normalizedRate);
  if (normalizedRate !== expectedRateStr && Math.abs(parsedRate - targetFps) > 1e-4) {
    errors.push(
      `Frame rate '${probe.rFrameRate}' violates mandatory CFR ${expectedRateStr} fps lock.`,
    );
  }
  if (probe.nbFrames !== targetFrames) {
    errors.push(
      `Frame count nb_frames=${probe.nbFrames} violates mandatory ${targetFrames}-frame (${targetDurationSec.toFixed(1)}s) lock.`,
    );
  }
  const maxDurDelta = 1 / targetFps + 1e-4;
  if (Math.abs(probe.durationSec - targetDurationSec) > maxDurDelta) {
    errors.push(
      `Duration ${probe.durationSec.toFixed(4)}s violates mandatory ${targetDurationSec.toFixed(3)}s +/- 1 frame lock.`,
    );
  }
  if (probe.sampleRateHz != null && probe.sampleRateHz !== 48000) {
    errors.push(`Audio sample rate ${probe.sampleRateHz} Hz violates 48000 Hz broadcast lock.`);
  }

  return {
    valid: errors.length === 0,
    status: errors.length === 0 ? 'COMPLETED_LOCKED' : 'FAILED_SPEC_GATE',
    errors,
    targetWidth,
    targetHeight,
    targetFps,
    targetDurationSec,
    targetFrames,
  };
}

export function clampPremiereInOutFrames(params: {
  inFrame: number;
  outFrame: number;
  verifiedNbFrames: number;
  videoSpecOverride?: VideoSpecOverride | null;
}): { inFrame: number; outFrame: number } {
  const minFrames = params.videoSpecOverride
    ? Math.round((params.videoSpecOverride.durationSec ?? 15) * (params.videoSpecOverride.fps ?? 24))
    : 360;
  if (params.verifiedNbFrames < minFrames) {
    throw new Error(
      `Cannot write Premiere xmeml <in>/<out> bounds: verified clip has ${params.verifiedNbFrames} frames (< ${minFrames} required).`,
    );
  }
  const safeIn = Math.max(0, Math.min(params.verifiedNbFrames - 1, Math.round(params.inFrame)));
  const safeOut = Math.max(safeIn + 1, Math.min(params.verifiedNbFrames, Math.round(params.outFrame)));
  return { inFrame: safeIn, outFrame: safeOut };
}

export function assertLinearChronologicalOrder(cutIds: string[]): void {
  if (cutIds.length <= 1) return;
  const seen = new Set<string>();
  for (const id of cutIds) {
    if (!id.trim()) {
      throw new Error('Linear chronological cut list cannot contain empty cutId.');
    }
    if (seen.has(id)) {
      throw new Error(`Duplicate cutId '${id}' breaks linear chronological generation queue.`);
    }
    seen.add(id);
  }
}

