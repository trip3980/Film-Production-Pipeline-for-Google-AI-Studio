// SPDX-License-Identifier: Apache-2.0
import {
  AnimationRulesConfig,
  CelCadence,
  CutAnimationSpec,
  DEFAULT_ANIMATION_RULES,
  LEGACY_SCENE_01_17_CUTS,
  PropTrajectoryMode,
  ShotScale,
  SpeechMode,
  auditSceneContinuity,
  validateAndCompileCutPrompt,
} from './pipelineRules';
import {
  REFERENCE_MANIFEST,
  type ResolvedCutReferences,
  resolveCutReferenceFiles,
} from './referenceManifest';
import {
  CHARACTER_REFERENCE_BIBLE,
  CharacterReferenceSpec,
  MASTER_LOCATION_BIBLE,
  MasterLocationSpec,
  SCREENPLAY_135_SCENES,
  ScreenplaySceneSpec,
  type ScriptBeatSpec,
} from './movieBibleData';
import {
  type FountainImportResult,
  SAMPLE_FOUNTAIN_SCENE_030,
  parseFountainSceneToScriptBeats,
} from './fountainImporter';
import {
  COMPOSITION_LABELS,
  CompositionType,
  type CoverageReelClipSpec,
  type CoverageReelSpec,
  type CutawayTier,
  DIRECTING_LITERATURE_FRAMEWORK,
  DirectingBookReference,
  EDIT_TRIGGER_LABELS,
  EDITORIAL_REFERENCE_MODELS,
  EditTriggerType,
  type EdlEventSpec,
  EditorialActionType,
  type EditorialLens,
  FourDecisionShotAnalysis,
  GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE,
  JUNO_EDITORIAL_REFERENCE,
  LEGACY_COMPILER_AUDIT,
  MovieCoverageAndRuntimeReport,
  type PlanMode,
  SHOT_SCALE_LABELS,
  SceneCoveragePlan,
  type SceneCoverageReelsPlan,
  type SceneEdlDocument,
  type ScenePacingMode,
  type ScenePlanBuildOptions,
  ShotDecisionRecord,
  type TheatricalCutDescriptor,
  type TheatricalCutRole,
  buildCanonicalSceneEdl,
  buildEdlFfmpegMasteringPreview,
  buildIntercutTimelineEdl,
  buildMovieCoverageAndRuntimeReport,
  buildSceneCoveragePlan,
  buildSceneCoverageReelsAndEdl,
  countSpokenWords,
  decomposeAll135ScenesToTheatricalCuts,
  decomposeSceneToTheatricalCuts,
  formatTimecodeMMSS,
  getAll135ScenePlans,
  getDistinctBeatSpeakers,
  getLegacySceneCutCount,
  getPacingDurationBoundsSec,
  resolveDefaultPlanMode,
  resolveSceneEditorialLens,
  resolveScenePacingMode,
  sanitizeScreenplayTextForLocked2D,
  synthesizeFallbackScriptBeats,
} from './shotDecisionEngine';

export {
  COMPOSITION_LABELS,
  CompositionType,
  DIRECTING_LITERATURE_FRAMEWORK,
  EDIT_TRIGGER_LABELS,
  EDITORIAL_REFERENCE_MODELS,
  EditTriggerType,
  GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE,
  JUNO_EDITORIAL_REFERENCE,
  LEGACY_COMPILER_AUDIT,
  SAMPLE_FOUNTAIN_SCENE_030,
  SHOT_SCALE_LABELS,
  buildCanonicalSceneEdl,
  buildEdlFfmpegMasteringPreview,
  buildIntercutTimelineEdl,
  buildMovieCoverageAndRuntimeReport,
  buildSceneCoveragePlan,
  buildSceneCoverageReelsAndEdl,
  countSpokenWords,
  decomposeAll135ScenesToTheatricalCuts,
  decomposeSceneToTheatricalCuts,
  formatTimecodeMMSS,
  getAll135ScenePlans,
  getDistinctBeatSpeakers,
  getLegacySceneCutCount,
  getPacingDurationBoundsSec,
  parseFountainSceneToScriptBeats,
  resolveDefaultPlanMode,
  resolveSceneEditorialLens,
  resolveScenePacingMode,
  sanitizeScreenplayTextForLocked2D,
  synthesizeFallbackScriptBeats,
};

export type {
  CoverageReelClipSpec,
  CoverageReelSpec,
  CutawayTier,
  DirectingBookReference,
  EdlEventSpec,
  EditorialActionType,
  EditorialLens,
  FountainImportResult,
  FourDecisionShotAnalysis,
  MovieCoverageAndRuntimeReport,
  PlanMode,
  SceneCoveragePlan,
  SceneCoverageReelsPlan,
  SceneEdlDocument,
  ScenePacingMode,
  ScenePlanBuildOptions,
  ScriptBeatSpec,
  ShotDecisionRecord,
  TheatricalCutDescriptor,
  TheatricalCutRole,
};

export interface CutOverrideSpec {
  shotScale?: ShotScale;
  composition?: CompositionType;
  propTrajectory?: PropTrajectoryMode;
}

const LEGACY_SHOT_SCALE_LENS_MAP: Record<ShotScale, string> = {
  [ShotScale.WIDE]: '24mm wide establishing master, deep three-plane staging',
  [ShotScale.MEDIUM_WIDE]: '28mm knee-up medium-wide doorway and room framing',
  [ShotScale.MEDIUM]: '35mm waist-up medium staging, natural spatial separation',
  [ShotScale.MEDIUM_CLOSE]: '50mm chest-up medium close-up, shallow background softness',
  [ShotScale.CLOSE_UP]: '65mm close-up tactile object and hand insert, shallow macro depth',
  [ShotScale.EXTREME_CLOSE]: '85mm extreme close-up tactile surface detail',
};

export function resolveScreenplayScene(sceneQuery: number | string): ScreenplaySceneSpec {
  let targetNum: number;
  if (typeof sceneQuery === 'number') {
    targetNum = sceneQuery;
  } else {
    const match = /(\d+)/.exec(String(sceneQuery).trim());
    if (!match) {
      throw new Error(
        `Could not parse scene number from "${sceneQuery}"; expected 1..${SCREENPLAY_135_SCENES.length}.`,
      );
    }
    targetNum = Number(match[1]);
  }
  const found = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === targetNum);
  if (!found) {
    throw new Error(
      `Scene ${targetNum} is out of range; screenplay contains scenes 1..${SCREENPLAY_135_SCENES.length}.`,
    );
  }
  return found;
}

function applyLegacyCutOverride(
  cut: CutAnimationSpec,
  override?: CutOverrideSpec,
): CutAnimationSpec {
  if (!override) return cut;
  const nextScale = override.shotScale ?? cut.shotScale;
  const nextTrajectory = override.propTrajectory ?? cut.propTrajectory;

  let nextVector = cut.exitOrEntryVector;
  let nextPlateRule = cut.frame0PlateRule;
  if (override.propTrajectory) {
    if (nextTrajectory === PropTrajectoryMode.EXIT_FRAME_CLEAN) {
      nextVector =
        nextVector ||
        'Prop or actor crosses cleanly past the frame border and remains 100% off-screen through 15.0s.';
      nextPlateRule =
        'Frame 0 anchors subject cleanly before irreversible exit past the frame border.';
    } else if (nextTrajectory === PropTrajectoryMode.ENTER_FROM_OFFSCREEN) {
      nextVector =
        nextVector ||
        'Frame 0 begins clear; prop enters briskly from off-screen on a real-time 9.8 m/s2 trajectory and settles.';
      nextPlateRule =
        'Frame 0 starts completely clear of any mid-air object prior to off-screen ballistic entry.';
    } else if (nextTrajectory === PropTrajectoryMode.HAND_PUPPETED_ARC) {
      nextVector =
        nextVector ||
        'Actor physically grips prop throughout banking arc and exits doorway cleanly without self-levitation.';
      nextPlateRule =
        'Frame 0 shows prop physically gripped in hand with zero detached floating.';
    } else if (nextTrajectory === PropTrajectoryMode.RETAINED_IN_HAND) {
      nextVector = '';
      nextPlateRule =
        'Frame 0 shows active hand prop firmly gripped continuously through 15.0s (prevents snap-back).';
    } else {
      nextVector = '';
      nextPlateRule = 'Frame 0 establishes anchored props cleanly in place with zero mid-air drift.';
    }
  }

  return {
    ...cut,
    shotScale: nextScale,
    framingLens: override.shotScale ? LEGACY_SHOT_SCALE_LENS_MAP[nextScale] : cut.framingLens,
    propTrajectory: nextTrajectory,
    exitOrEntryVector: nextVector,
    frame0PlateRule: nextPlateRule,
  };
}

/**
 * Preserved legacy 4/5-cut fixed-angle template compiler used strictly for
 * side-by-side audit verification (`17 + 120×4 + 14×5 = 567` legacy cuts).
 */
export function compileLegacyTemplateSceneShotList(
  sceneQuery: number | string,
  overrides: Record<string, CutOverrideSpec> = {},
): CutAnimationSpec[] {
  const spec = resolveScreenplayScene(sceneQuery);
  if (spec.sceneNumber === 1) {
    return LEGACY_SCENE_01_17_CUTS.map((cut) => applyLegacyCutOverride(cut, overrides[cut.cutId]));
  }

  const loc: MasterLocationSpec = MASTER_LOCATION_BIBLE[spec.locationKey];
  const lookRefs = spec.characterKeys
    .map((key) => CHARACTER_REFERENCE_BIBLE[key]?.lookRefId)
    .filter((id): id is string => Boolean(id));
  const prefix = `S${String(spec.sceneNumber).padStart(3, '0')}`;

  const estClean = sanitizeScreenplayTextForLocked2D(spec.establishingBeat);
  const actClean = sanitizeScreenplayTextForLocked2D(spec.stagingActionBeat);
  const propClean = sanitizeScreenplayTextForLocked2D(spec.insertPropDetail);
  const codaClean = spec.closingCoda ? sanitizeScreenplayTextForLocked2D(spec.closingCoda) : null;
  const envClock = sanitizeScreenplayTextForLocked2D(loc.environmentalClock);
  const fgAnchor = sanitizeScreenplayTextForLocked2D(loc.foregroundAnchor);
  const bgAnchor = sanitizeScreenplayTextForLocked2D(loc.backgroundAnchor);
  const archLight = sanitizeScreenplayTextForLocked2D(loc.architectureAndLighting);

  const baseCuts: CutAnimationSpec[] = [
    {
      cutId: `${prefix}-01`,
      title: `${spec.title} — Wide Establishing Master`,
      singleKeyframeRef: `${loc.canonicalRoomRef}-${prefix.toLowerCase()}-wide-01`,
      actionPrompt: `Locked 24mm wide establishing tableau in ${loc.name} (${spec.era}). ${estClean} Zero camera movement; crisp real-time staging across foreground, midground, and background.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: spec.dialogueSpeakerId,
      framingLens: LEGACY_SHOT_SCALE_LENS_MAP[ShotScale.WIDE],
      shotScale: ShotScale.WIDE,
      isInterior: loc.isInterior,
      canonicalRoomRef: loc.canonicalRoomRef,
      canonicalPropRefs: [...loc.canonicalProps],
      characterLookRefs: [...lookRefs],
      propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
      frame0PlateRule: `Frame 0 establishes ${loc.canonicalRoomRef} with anchored props cleanly placed and zero mid-air objects.`,
      exitOrEntryVector: '',
      depthStaging: {
        foreground: fgAnchor,
        midground: estClean,
        background: bgAnchor,
        lightingAndDof: `${archLight}; deep 24mm architectural focus`,
        environmentalClock: envClock,
      },
      timedBeats: [
        {
          window: '0.0s-3.5s',
          phase: 'anticipation',
          instruction: 'Establishing room stillness and ambient secondary motion settle cleanly.',
        },
        {
          window: '3.5s-11.0s',
          phase: 'real_time_action',
          instruction: estClean,
        },
        {
          window: '11.0s-15.0s',
          phase: 'ma_hold',
          instruction: 'Composed Studio Ghibli observational hold across the room.',
        },
      ],
      microActingNote: 'Posture and breathing establish period mood before close blocking begins.',
      recommendedCelCadence: CelCadence.TWOS_12IN24,
    },
    {
      cutId: `${prefix}-02`,
      title: `${spec.title} — Medium Physical Staging`,
      singleKeyframeRef: `${loc.canonicalRoomRef}-${prefix.toLowerCase()}-med-02`,
      actionPrompt: `Locked 35mm waist-up medium staging in ${loc.name}. ${actClean} Natural human timing with crisp acceleration and firm contact settle; zero slow-motion drift.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: spec.dialogueSpeakerId,
      framingLens: LEGACY_SHOT_SCALE_LENS_MAP[ShotScale.MEDIUM],
      shotScale: ShotScale.MEDIUM,
      isInterior: loc.isInterior,
      canonicalRoomRef: loc.canonicalRoomRef,
      canonicalPropRefs: [...loc.canonicalProps],
      characterLookRefs: [...lookRefs],
      propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
      frame0PlateRule:
        'Frame 0 shows characters in balanced medium framing with active hand props firmly gripped through 15.0s.',
      exitOrEntryVector: '',
      depthStaging: {
        foreground: fgAnchor,
        midground: actClean,
        background: bgAnchor,
        lightingAndDof: `${archLight}; 35mm medium focus with soft rear separation`,
        environmentalClock: envClock,
      },
      timedBeats: [
        {
          window: '0.0s-2.5s',
          phase: 'anticipation',
          instruction: 'Weight shift and eye-line preparation precede physical action.',
        },
        {
          window: '2.5s-11.5s',
          phase: 'real_time_action',
          instruction: actClean,
        },
        {
          window: '11.5s-15.0s',
          phase: 'ma_hold',
          instruction: 'Clean physical settle holding active props securely in hand.',
        },
      ],
      microActingNote: 'Crisp tactile hand-prop weight and believable shoulder mechanics.',
      recommendedCelCadence: CelCadence.ADAPTIVE_TWOS,
    },
    {
      cutId: `${prefix}-03`,
      title: `${spec.title} — Medium-Close Performance Single`,
      singleKeyframeRef: `${loc.canonicalRoomRef}-${prefix.toLowerCase()}-mcu-03`,
      actionPrompt:
        `Locked 50mm chest-up medium close-up in ${loc.name}. ` +
        (spec.dialogueMode === SpeechMode.ONSCREEN_LIP_SYNC
          ? `Speaker delivers dialogue with restrained jaw and brow nuance while maintaining eye-line: ${actClean}`
          : `Expressive silent listening and eye-line shift over continuous ambient room tone: ${actClean}`),
      spokenLine: spec.dialogueLine,
      speechMode: spec.dialogueMode,
      voiceProfileId: spec.dialogueSpeakerId,
      framingLens: LEGACY_SHOT_SCALE_LENS_MAP[ShotScale.MEDIUM_CLOSE],
      shotScale: ShotScale.MEDIUM_CLOSE,
      isInterior: loc.isInterior,
      canonicalRoomRef: loc.canonicalRoomRef,
      canonicalPropRefs: [...loc.canonicalProps],
      characterLookRefs: [...lookRefs],
      propTrajectory: PropTrajectoryMode.RETAINED_IN_HAND,
      frame0PlateRule:
        'Frame 0 locks chest-up portrait framing with consistent wardrobe collar and hair silhouette.',
      exitOrEntryVector: '',
      depthStaging: {
        foreground: 'subtle out-of-focus foreground shoulder or table edge',
        midground: 'expressive chest-up character face, eyes, and collar in sharp 50mm focus',
        background: `softly defocused ${bgAnchor}`,
        lightingAndDof: `${archLight}; intimate 50mm portrait separation`,
        environmentalClock: envClock,
      },
      timedBeats: [
        {
          window: '0.0s-2.0s',
          phase: 'anticipation',
          instruction: 'Inhale and subtle eye-line lock before speaking or reacting.',
        },
        {
          window: '2.0s-11.5s',
          phase: 'real_time_action',
          instruction: 'Restrained facial performance and natural breath cadence.',
        },
        {
          window: '11.5s-15.0s',
          phase: 'ma_hold',
          instruction: 'Quiet emotional settle holding eye-line without head drift.',
        },
      ],
      microActingNote: 'Subtle eyelid blink, micro-nod, and honest throat swallow.',
      recommendedCelCadence: CelCadence.TWOS_12IN24,
    },
    {
      cutId: `${prefix}-04`,
      title: `${spec.title} — Close-Up Tactile Prop Insert`,
      singleKeyframeRef: `${loc.canonicalRoomRef}-${prefix.toLowerCase()}-cu-04`,
      actionPrompt: `Locked 65mm close-up prop and hand insert in ${loc.name} (no full bodies required): ${propClean} Zero readable text generation; crisp hand-painted surface texture and real-time contact physics.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: spec.dialogueSpeakerId,
      framingLens: LEGACY_SHOT_SCALE_LENS_MAP[ShotScale.CLOSE_UP],
      shotScale: ShotScale.CLOSE_UP,
      isInterior: loc.isInterior,
      canonicalRoomRef: loc.canonicalRoomRef,
      canonicalPropRefs: [...loc.canonicalProps],
      characterLookRefs: lookRefs.slice(0, 1),
      propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
      frame0PlateRule:
        'Frame 0 isolates the tactile prop surface in crisp close-up with zero legible lettering or floating artifacts.',
      exitOrEntryVector: '',
      depthStaging: {
        foreground: 'subtle foreground rim edge in shallow blur',
        midground: propClean,
        background: `warmly defocused ${loc.name} surface texture`,
        lightingAndDof: `${archLight}; crisp 65mm tactile close-up focus`,
        environmentalClock: envClock,
      },
      timedBeats: [
        {
          window: '0.0s-3.0s',
          phase: 'anticipation',
          instruction: 'Close-up surface texture and light reflections hold steady.',
        },
        {
          window: '3.0s-11.0s',
          phase: 'real_time_action',
          instruction: propClean,
        },
        {
          window: '11.0s-15.0s',
          phase: 'ma_hold',
          instruction: 'Still observational hold letting tactile detail resonate.',
        },
      ],
      microActingNote: 'Finger knuckle tension and authentic material contact weight.',
      recommendedCelCadence: CelCadence.TWOS_12IN24,
    },
  ];

  if (codaClean) {
    const lowerCoda = codaClean.toLowerCase();
    const isExit = [
      'walks out',
      'steps out',
      'retreats',
      'leaves',
      'turns the corner',
      'disappear',
      'sprints',
    ].some((kw) => lowerCoda.includes(kw));

    baseCuts.push({
      cutId: `${prefix}-05`,
      title: `${spec.title} — Medium-Wide Coda & Transition Beat`,
      singleKeyframeRef: `${loc.canonicalRoomRef}-${prefix.toLowerCase()}-mw-05`,
      actionPrompt: `Locked 28mm medium-wide coda in ${loc.name}. ${codaClean} Locked camera holds on the space after movement completes.`,
      spokenLine: null,
      speechMode: SpeechMode.NONE,
      voiceProfileId: spec.dialogueSpeakerId,
      framingLens: LEGACY_SHOT_SCALE_LENS_MAP[ShotScale.MEDIUM_WIDE],
      shotScale: ShotScale.MEDIUM_WIDE,
      isInterior: loc.isInterior,
      canonicalRoomRef: loc.canonicalRoomRef,
      canonicalPropRefs: [...loc.canonicalProps],
      characterLookRefs: [...lookRefs],
      propTrajectory: isExit
        ? PropTrajectoryMode.EXIT_FRAME_CLEAN
        : PropTrajectoryMode.STATIC_IN_PLACE,
      frame0PlateRule: 'Frame 0 anchors medium-wide room geometry cleanly prior to closing beat.',
      exitOrEntryVector: isExit
        ? 'Subject crosses cleanly past the doorway/frame edge and remains 100% off-screen through 15.0s.'
        : '',
      depthStaging: {
        foreground: fgAnchor,
        midground: codaClean,
        background: bgAnchor,
        lightingAndDof: `${archLight}; balanced 28mm medium-wide focus`,
        environmentalClock: envClock,
      },
      timedBeats: [
        {
          window: '0.0s-2.5s',
          phase: 'anticipation',
          instruction: 'Closing beat posture settles before final movement.',
        },
        {
          window: '2.5s-10.5s',
          phase: isExit ? 'frame_exit' : 'real_time_action',
          instruction: codaClean,
        },
        {
          window: '10.5s-15.0s',
          phase: 'ma_hold',
          instruction: 'Quiet Studio Ghibli Ma hold on the room before straight cut.',
        },
      ],
      microActingNote: 'Clean follow-through into stillness.',
      recommendedCelCadence: CelCadence.TWOS_12IN24,
    });
  }

  return baseCuts.map((cut) => applyLegacyCutOverride(cut, overrides[cut.cutId]));
}

/**
 * Compiles the screenplay-specific shot decision plan for any scene (001..135),
 * separating Shot Size from Composition and computing 150 WPM (0.4s/word) timings.
 */
export function compileSceneCoveragePlan(
  sceneQuery: number | string,
  overrides: Record<string, CutOverrideSpec> = {},
  allowCutIns: boolean = DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
  options?: ScenePlanBuildOptions,
): SceneCoveragePlan {
  const spec = resolveScreenplayScene(sceneQuery);
  const baselinePlans = getAll135ScenePlans(undefined, allowCutIns);
  const baselineStart =
    baselinePlans.find((p) => p.sceneNumber === spec.sceneNumber)?.movieStartSec ?? 0;
  return buildSceneCoveragePlan(spec.sceneNumber, baselineStart, overrides, allowCutIns, options);
}

/**
 * Compiles the ordered CutAnimationSpec[] array for any scene (001..135).
 * When `options.planMode === 'COVERAGE_REELS'` is explicitly requested, returns the
 * 15s coverage reel clips (Wide Master + Character Coverage Reels + Silent Reaction Plates);
 * otherwise returns the intercut timeline shots.
 */
export function compileSceneShotList(
  sceneQuery: number | string,
  overrides: Record<string, CutOverrideSpec> = {},
  allowCutIns: boolean = DEFAULT_ANIMATION_RULES.allowCutIns ?? false,
  options?: ScenePlanBuildOptions,
): CutAnimationSpec[] {
  const plan = compileSceneCoveragePlan(sceneQuery, overrides, allowCutIns, options);
  if (options?.planMode === 'COVERAGE_REELS' && plan.coverageReelsPlan) {
    return plan.coverageReelsPlan.allReelClips.map((c) => c.cutSpec);
  }
  return plan.shots.map((s) => s.cutSpec);
}

export function compileSceneCoverageReels(
  sceneQuery: number | string,
  customScriptBeats?: ScriptBeatSpec[],
): SceneCoverageReelsPlan {
  const spec = resolveScreenplayScene(sceneQuery);
  return buildSceneCoverageReelsAndEdl(spec, { customScriptBeats });
}

export { REFERENCE_MANIFEST, resolveCutReferenceFiles };
export type { ResolvedCutReferences };

export function getScenesForLocation(locationKey: string): ScreenplaySceneSpec[] {
  return SCREENPLAY_135_SCENES.filter((s) => s.locationKey === locationKey);
}

export function getCharacterSheetsForScene(scene: ScreenplaySceneSpec): CharacterReferenceSpec[] {
  return scene.characterKeys
    .map((k) => CHARACTER_REFERENCE_BIBLE[k])
    .filter((sheet): sheet is CharacterReferenceSpec => Boolean(sheet));
}

export function buildSceneManifestObject(
  sceneNumber: number,
  cuts: CutAnimationSpec[],
  rules: AnimationRulesConfig = DEFAULT_ANIMATION_RULES,
  coveragePlan?: SceneCoveragePlan,
) {
  const scene = resolveScreenplayScene(sceneNumber);
  const plan = coveragePlan ?? compileSceneCoveragePlan(scene.sceneNumber, {}, rules.allowCutIns ?? false);
  const location = MASTER_LOCATION_BIBLE[scene.locationKey];
  const continuityAudit = auditSceneContinuity(cuts);
  const compiledCuts = cuts.map((cut, idx) => {
    const decision = plan.shots[idx];
    const referenceFiles = resolveCutReferenceFiles({
      sceneNumber: scene.sceneNumber,
      cutId: cut.cutId,
      canonicalRoomRef: cut.canonicalRoomRef,
      characterLookRefs: cut.characterLookRefs,
      canonicalPropRefs: cut.canonicalPropRefs,
      singleKeyframeRef: cut.singleKeyframeRef,
    });
    const validation = validateAndCompileCutPrompt({
      cutId: cut.cutId,
      actionPrompt: cut.actionPrompt,
      spokenLine: cut.spokenLine,
      speechMode: cut.speechMode,
      imageRefs: [cut.singleKeyframeRef],
      voiceProfileId: cut.voiceProfileId,
      framingLens: cut.framingLens,
      shotScale: cut.shotScale,
      composition: decision?.composition,
      characterLookRefs: cut.characterLookRefs,
      isInterior: cut.isInterior,
      propTrajectory: cut.propTrajectory,
      frame0PlateRule: cut.frame0PlateRule,
      depthStaging: cut.depthStaging,
      timedBeats: cut.timedBeats,
      microActingNote: cut.microActingNote,
      recommendedCelCadence: cut.recommendedCelCadence,
      cutawayTier: cut.cutawayTier,
      saySeeTrigger: cut.saySeeTrigger,
      bridgePurpose: cut.bridgePurpose,
      referenceHighlightRef: cut.referenceHighlightRef,
      rules,
    });

    return {
      ...cut,
      referenceFiles,
      shotDecision: decision
        ? {
            shotIndex: decision.shotIndex,
            sceneStartSec: decision.sceneStartSec,
            movieStartSec: decision.movieStartSec,
            durationSec: decision.durationSec,
            spokenWordCount: decision.spokenWordCount,
            speechDurationSec: decision.speechDurationSec,
            pauseAndActionSec: decision.pauseAndActionSec,
            voContinuityGroup: decision.voContinuityGroup,
            shotSize: decision.shotSize,
            composition: decision.composition,
            cameraSetupId: decision.cameraSetupId,
            generatedClipIds: decision.generatedClipIds,
            subjectInFrame: decision.subjectInFrame,
            screenplayCue: decision.screenplayCue,
            whatAudienceNeedsToSee: decision.whatAudienceNeedsToSee,
            whySizeAndComposition: decision.whySizeAndComposition,
            reasonToCutOrHold: decision.reasonToCutOrHold,
            editTrigger: decision.editTrigger,
            editorialLens: decision.editorialLens,
            cutawayTier: decision.cutawayTier,
            saySeeTrigger: decision.saySeeTrigger,
            bridgePurpose: decision.bridgePurpose,
            referenceHighlightRef: decision.referenceHighlightRef,
            fourDecisions: decision.fourDecisions,
          }
        : null,
      compiledPrompt: validation.compiledPrompt,
      valid: validation.valid,
      errors: validation.errors,
    };
  });

  return {
    project: 'The Me Inside of Me (135-Scene Studio Ghibli 2D Animation Pipeline)',
    version: '1.4.0',
    sceneNumber: scene.sceneNumber,
    act: scene.act,
    pages: scene.pages,
    era: scene.era,
    slugline: scene.slugline,
    title: scene.title,
    scenePacingMode: plan.scenePacingMode,
    editorialLens: plan.editorialLens,
    masterLocation: {
      key: location.key,
      canonicalRoomRef: location.canonicalRoomRef,
      name: location.name,
      region: location.region,
      sharedAcrossScenes: getScenesForLocation(scene.locationKey).map((s) => s.sceneNumber),
    },
    characterSheets: getCharacterSheetsForScene(scene),
    scriptHazardNote: scene.scriptHazardNote,
    coverageAccounting: {
      legacyTemplateCuts: plan.legacyCutCount,
      cameraSetupsCount: plan.cameraSetupsCount,
      generatedClipsCount: plan.generatedClipsCount,
      finishedShotsCount: cuts.length,
      editPointsCount: cuts.length,
      spokenWordsTotal: plan.spokenWordsTotal,
      speechTimeSec: plan.speechTimeSec,
      pauseAndActionTimeSec: plan.pauseAndActionTimeSec,
      timedSceneDurationSec: plan.sceneDurationSec,
      movieTimecodeWindow: `${formatTimecodeMMSS(plan.movieStartSec)} -> ${formatTimecodeMMSS(plan.movieEndSec)}`,
      durationUncertain: plan.durationUncertain,
      uncertaintyNote: plan.uncertaintyNote,
      framingPatternSummary: plan.framingPatternSummary,
    },
    timelineRateFps: 24,
    planMode: plan.planMode,
    defaultPlanMode: plan.defaultPlanMode,
    totalCuts: cuts.length,
    totalDurationSec: plan.sceneDurationSec,
    // Inspired by AcademySoftwareFoundation/OpenTimelineIO (OTIO): separate source media clip capacity from editorial cut count
    rawPlateCapacitySec: plan.generatedClipsCount * rules.clipDurationSec,
    continuityAudit,
    coverageReelsPlan: plan.coverageReelsPlan
      ? {
          distinctSpeakerIds: plan.coverageReelsPlan.distinctSpeakerIds,
          reelCount: 1 + plan.coverageReelsPlan.characterReels.length,
          totalReelClipsCount: plan.coverageReelsPlan.allReelClips.length,
          edl: plan.coverageReelsPlan.edl,
        }
      : null,
    cuts: compiledCuts,
  };
}

export const LEGACY_COMPILED_MOVIE_CUTS: number = SCREENPLAY_135_SCENES.reduce(
  (sum, scene) => sum + getLegacySceneCutCount(scene),
  0,
);

export const TOTAL_COMPILED_MOVIE_CUTS: number =
  buildMovieCoverageAndRuntimeReport().revisedFinishedShots;
