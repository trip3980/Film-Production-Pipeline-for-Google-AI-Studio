// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PropTrajectoryMode,
  SCENE_01_17_CUTS,
  ShotScale,
  auditSceneContinuity,
  validateAndCompileCutPrompt,
} from './pipelineRules';
import {
  CHARACTER_REFERENCE_BIBLE,
  MASTER_LOCATION_BIBLE,
  SCREENPLAY_135_SCENES,
} from './movieBibleData';
import {
  COMPOSITION_LABELS,
  CompositionType,
  DIRECTING_LITERATURE_FRAMEWORK,
  EDITORIAL_REFERENCE_MODELS,
  GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE,
  JUNO_EDITORIAL_REFERENCE,
  LEGACY_COMPILED_MOVIE_CUTS,
  LEGACY_COMPILER_AUDIT,
  TOTAL_COMPILED_MOVIE_CUTS,
  buildCanonicalSceneEdl,
  buildMovieCoverageAndRuntimeReport,
  buildSceneManifestObject,
  compileLegacyTemplateSceneShotList,
  compileSceneCoveragePlan,
  compileSceneCoverageReels,
  compileSceneShotList,
  countSpokenWords,
  getPacingDurationBoundsSec,
  getScenesForLocation,
  resolveCutReferenceFiles,
  resolveDefaultPlanMode,
  resolveSceneEditorialLens,
  resolveScenePacingMode,
  sanitizeScreenplayTextForLocked2D,
} from './cinematographyCompiler';
import { planSequentialBatchQueue } from './batchRenderOrchestrator';
import { CelCadence, SpeechMode } from './pipelineRules';

test('legacy compiler audit verifies exact 567 cut math (17 + 120x4 + 14x5) and 4-cut Scene 030 bottleneck', () => {
  assert.equal(LEGACY_COMPILED_MOVIE_CUTS, 567);
  assert.equal(LEGACY_COMPILER_AUDIT.legacyTotalCompiledCuts, 567);

  let fourCutScenes = 0;
  let fiveCutScenes = 0;
  let legacySum = 0;

  for (const scene of SCREENPLAY_135_SCENES) {
    const legacyCuts = compileLegacyTemplateSceneShotList(scene.sceneNumber);
    legacySum += legacyCuts.length;
    if (scene.sceneNumber === 1) {
      assert.equal(legacyCuts.length, 17);
    } else if (legacyCuts.length === 4) {
      fourCutScenes += 1;
    } else if (legacyCuts.length === 5) {
      fiveCutScenes += 1;
    }
  }

  assert.equal(fourCutScenes, 120);
  assert.equal(fiveCutScenes, 14);
  assert.equal(legacySum, 567);
  assert.equal(compileLegacyTemplateSceneShotList(30).length, 4);
});

test('all 135 screenplay scenes compile shot decisions with separate shotSize & composition, zero guardrail errors, and zero continuity warnings', () => {
  assert.equal(SCREENPLAY_135_SCENES.length, 135);
  assert.equal(Object.keys(MASTER_LOCATION_BIBLE).length, 28);
  assert.equal(Object.keys(CHARACTER_REFERENCE_BIBLE).length, 32);

  // Scene 001 preserves all 17 approved cuts and continuous VO across 07 -> 08 -> 09
  const s1Plan = compileSceneCoveragePlan(1);
  assert.equal(s1Plan.finishedShotsCount, 17);
  const voBridgeCuts = s1Plan.shots.filter((s) => s.voContinuityGroup === 'S001-VO-SINUSES');
  assert.equal(voBridgeCuts.length, 3);

  for (let sceneNum = 1; sceneNum <= 135; sceneNum += 1) {
    const plan = compileSceneCoveragePlan(sceneNum);
    assert.ok(plan.finishedShotsCount >= 2, `Scene ${sceneNum} must compile at least 2 motivated shots`);
    assert.ok(plan.cameraSetupsCount >= 1 && plan.cameraSetupsCount <= plan.finishedShotsCount);
    assert.ok(plan.generatedClipsCount >= plan.finishedShotsCount);

    for (const shot of plan.shots) {
      assert.ok(shot.shotSize in ShotScale || Object.values(ShotScale).includes(shot.shotSize));
      assert.ok(shot.composition in COMPOSITION_LABELS);
      assert.ok(shot.subjectInFrame.length > 0);
      assert.ok(shot.screenplayCue.length > 0);
      assert.ok(shot.whatAudienceNeedsToSee.length > 0);
      assert.ok(shot.whySizeAndComposition.length > 0);
      assert.ok(shot.reasonToCutOrHold.length > 0);
      assert.ok(shot.durationSec >= 2.0);
    }

    const cuts = plan.shots.map((s) => s.cutSpec);
    const continuity = auditSceneContinuity(cuts);
    assert.deepEqual(
      continuity.scaleStepWarnings,
      [],
      `Scene ${sceneNum} had scaleStepWarnings: ${continuity.scaleStepWarnings.join('; ')}`,
    );
    assert.deepEqual(
      continuity.voiceProfileWarnings,
      [],
      `Scene ${sceneNum} had voiceProfileWarnings: ${continuity.voiceProfileWarnings.join('; ')}`,
    );

    for (const shot of plan.shots) {
      const cut = shot.cutSpec;
      assert.notEqual(
        shot.composition,
        CompositionType.TACTILE_INSERT,
        `Scene ${sceneNum} cut ${cut.cutId} emitted TACTILE_INSERT with allowCutIns=false`,
      );
      assert.notEqual(cut.shotScale, ShotScale.CLOSE_UP);
      assert.notEqual(cut.shotScale, ShotScale.EXTREME_CLOSE);
      assert.notEqual(cut.framingLens, '65mm');
      assert.notEqual(cut.framingLens, '85mm');

      const res = validateAndCompileCutPrompt({
        cutId: cut.cutId,
        actionPrompt: cut.actionPrompt,
        spokenLine: cut.spokenLine,
        speechMode: cut.speechMode,
        imageRefs: [cut.singleKeyframeRef],
        voiceProfileId: cut.voiceProfileId,
        framingLens: cut.framingLens,
        shotScale: cut.shotScale,
        composition: shot.composition,
        characterLookRefs: cut.characterLookRefs,
        isInterior: cut.isInterior,
        propTrajectory: cut.propTrajectory,
        frame0PlateRule: cut.frame0PlateRule,
        depthStaging: cut.depthStaging,
        timedBeats: cut.timedBeats,
        microActingNote: cut.microActingNote,
        recommendedCelCadence: cut.recommendedCelCadence,
      });
      assert.equal(
        res.valid,
        true,
        `Scene ${sceneNum} cut ${cut.cutId} failed validation: ${res.errors.join(', ')}`,
      );
      assert.ok(res.compiledPrompt?.startsWith('15-second'));
      if (cut.characterLookRefs.length > 0) {
        assert.equal(
          (res.compiledPrompt ?? '').split('Cast visuals:').length - 1,
          1,
          `Scene ${sceneNum} cut ${cut.cutId} must define Cast visuals strictly once`,
        );
      }
      if (sceneNum === 30) {
        assert.ok(
          res.compiledPrompt?.includes("Callen's Probate Law Office"),
          `Scene 030 cut ${cut.cutId} corrupted possessive location name "Callen's Probate Law Office"`,
        );
      }
      assert.deepEqual(
        res.motionAudit.dampingAdverbs,
        [],
        `Scene ${sceneNum} cut ${cut.cutId} leaked damping adverbs: ${res.motionAudit.dampingAdverbs.join(', ')}`,
      );
    }
  }
});

test('benchmark scenes (015, 030, 038, 120) enforce screenplay-specific coverage and Scene 120 Captain’s Chair milestone', () => {
  // Scene 015: distant aircraft lights & silent flame reveal (2 locked distant shots)
  const s15 = compileSceneCoveragePlan(15);
  assert.equal(s15.finishedShotsCount, 2);
  assert.equal(s15.shots[0].composition, CompositionType.DISTANT_LANDSCAPE);

  // Scene 030: 9-page Callen conversation expands from 4 legacy cuts to 14 shots reusing camera setups
  const s30 = compileSceneCoveragePlan(30);
  assert.equal(s30.legacyCutCount, 4);
  assert.equal(s30.finishedShotsCount, 14);
  assert.ok(s30.cameraSetupsCount < s30.finishedShotsCount, 'Scene 030 should reuse camera setups across turns');

  // Scene 038: Grober Chevrolet "Mr. Flores" evaluates George posture collapse and earns OTS reaction cut
  const s38 = compileSceneCoveragePlan(38);
  assert.equal(s38.finishedShotsCount, 9);
  const mrFloresReaction = s38.shots.find((sh) => sh.screenplayCue.includes('shrink two collar sizes'));
  assert.ok(mrFloresReaction, 'Scene 038 must include the "Mr. Flores" George collar-shrink reaction decision');
  assert.equal(mrFloresReaction.composition, CompositionType.OVER_THE_SHOULDER);

  // Scene 120 (corrected from 121): Flores Kitchen Captain's Chair & The Me Inside of Me confession
  const kitchenScenes = getScenesForLocation('fh_kitchen').map((s) => s.sceneNumber);
  assert.deepEqual(kitchenScenes, [6, 10, 18, 23, 101, 113, 120]);

  const s120 = compileSceneCoveragePlan(120);
  assert.equal(s120.finishedShotsCount, 11);
  const s120Manifest = buildSceneManifestObject(120, compileSceneShotList(120));
  assert.equal(s120Manifest.masterLocation.canonicalRoomRef, 'fh-kitchen-4walls-01');
  assert.deepEqual(s120Manifest.masterLocation.sharedAcrossScenes, [6, 10, 18, 23, 101, 113, 120]);
});

test('150 WPM (0.4s/word) speech estimator, Juno non-fabrication disclosure, and 150-minute runtime report are consistent', () => {
  assert.equal(countSpokenWords('One two three four five.'), 5);
  assert.ok(JUNO_EDITORIAL_REFERENCE.coverageAvailabilityStatement.includes('zero unverified Juno timecodes'));
  assert.ok(JUNO_EDITORIAL_REFERENCE.editorialPatterns.every((p) => p.editorialInterpretation.startsWith('Editorial Interpretation:')));

  const report = buildMovieCoverageAndRuntimeReport();
  assert.equal(report.legacyCompiledCuts, 567);
  assert.equal(report.revisedFinishedShots, TOTAL_COMPILED_MOVIE_CUTS);
  assert.ok(report.revisedFinishedShots > 567);
  assert.equal(report.targetRuntimeSec, 9000);
  assert.ok(report.projectedRuntimeSec > 7800 && report.projectedRuntimeSec < 10200);
  assert.ok(report.uncertainDurationScenes.some((u) => u.sceneNumber === 15));
});

test('per-shot shotScale, composition, and propTrajectory overrides update framing and detect unstepped scales', () => {
  const overriddenPlan = compileSceneCoveragePlan(120, {
    'S120-02': {
      shotScale: ShotScale.WIDE,
      composition: CompositionType.TWO_SHOT,
      propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
    },
  });

  assert.equal(overriddenPlan.shots[1].shotSize, ShotScale.WIDE);
  assert.equal(overriddenPlan.shots[1].composition, CompositionType.TWO_SHOT);
  assert.equal(overriddenPlan.shots[1].cutSpec.propTrajectory, PropTrajectoryMode.EXIT_FRAME_CLEAN);
  assert.ok(overriddenPlan.shots[1].cutSpec.exitOrEntryVector.includes('100% off-screen'));

  const audit = auditSceneContinuity(overriddenPlan.shots.map((s) => s.cutSpec));
  assert.ok(audit.scaleStepWarnings.some((w) => w.includes('S120-01 -> S120-02')));
});

test('sanitizeScreenplayTextForLocked2D strips live-action camera moves, readable text, and damping adverbs', () => {
  const dirty =
    'WHIP PAN TO the desk and pull back slowly as Freddie writes the words POWER TO THE PEOPLE while two Snoopy dolls sit near leaves blowing gently indoors. DISSOLVE TO: morning.';
  const cleaned = sanitizeScreenplayTextForLocked2D(dirty);
  const check = validateAndCompileCutPrompt({
    cutId: 'TEST-SAN',
    actionPrompt: `Locked medium shot. ${cleaned}`,
    spokenLine: null,
    speechMode: compileSceneShotList(2)[0].speechMode,
    imageRefs: ['fh-test-01'],
    isInterior: true,
  });
  assert.equal(check.valid, true);
  assert.deepEqual(check.motionAudit.dampingAdverbs, []);
});

test('Scene 001 shot decision records align 1:1 by cutId with SCENE_01_17_CUTS without positional index drift', () => {
  const s1Plan = compileSceneCoveragePlan(1);
  assert.equal(s1Plan.shots.length, SCENE_01_17_CUTS.length);

  for (let i = 0; i < SCENE_01_17_CUTS.length; i += 1) {
    const expectedCut = SCENE_01_17_CUTS[i];
    const compiledShot = s1Plan.shots[i];
    assert.equal(compiledShot.cutId, expectedCut.cutId);
    assert.equal(compiledShot.shotSize, expectedCut.shotScale);
    assert.equal(compiledShot.cutSpec.singleKeyframeRef, expectedCut.singleKeyframeRef);
  }

  // Cut '00' must be the indoor bedroom 4-wall architectural master, and Cut '06' must be the ballistic floor sack toss
  assert.equal(s1Plan.shots[0].cutId, '00');
  assert.equal(s1Plan.shots[0].cutSpec.singleKeyframeRef, 'fh-freddie-bedroom-master');
  const cut06 = s1Plan.shots.find((s) => s.cutId === '06');
  assert.ok(cut06);
  assert.equal(cut06.cutSpec.propTrajectory, PropTrajectoryMode.ENTER_FROM_OFFSCREEN);
  assert.ok(cut06.whatAudienceNeedsToSee.toLowerCase().includes('sack'));
});

test('Four-Book / Four-Decision directing model populates every shot across all 135 scenes and proves Scene 038 "Mr. Flores" non-speaker reactor framing', () => {
  assert.equal(DIRECTING_LITERATURE_FRAMEWORK.length, 4);
  const authors = DIRECTING_LITERATURE_FRAMEWORK.map((b) => b.author);
  assert.ok(authors.some((a) => a.includes('Proferes')));
  assert.ok(authors.some((a) => a.includes('Katz')));
  assert.ok(authors.some((a) => a.includes('Murch')));
  assert.ok(authors.some((a) => a.includes('Glebas')));

  const validActions = new Set(['CUT', 'HOLD', 'REFRAME']);
  for (let sceneNum = 1; sceneNum <= 135; sceneNum += 1) {
    const plan = compileSceneCoveragePlan(sceneNum);
    for (const shot of plan.shots) {
      assert.ok(shot.fourDecisions, `Scene ${sceneNum} ${shot.cutId} missing fourDecisions`);
      assert.ok(shot.fourDecisions.decision1TurningPoint.length > 15);
      assert.ok(shot.fourDecisions.decision2BehaviorCarrier.length > 15);
      assert.ok(shot.fourDecisions.decision3CurrentFrameSufficiency.length > 15);
      assert.ok(validActions.has(shot.fourDecisions.decision4EditorialAction));
      assert.ok(shot.fourDecisions.decision4FramingAndTiming.length > 15);
    }
  }

  // Specific proof on Scene 038 S038-08 ("...what seems to be the trouble here, Mr. Flores?")
  const s38 = compileSceneCoveragePlan(38);
  const s38_08 = s38.shots.find((s) => s.cutId === 'S038-08');
  assert.ok(s38_08);
  assert.equal(s38_08.shotSize, ShotScale.MEDIUM_CLOSE);
  assert.equal(s38_08.composition, CompositionType.OVER_THE_SHOULDER);
  assert.equal(s38_08.fourDecisions.decision4EditorialAction, 'CUT');
  assert.ok(
    s38_08.fourDecisions.decision2BehaviorCarrier.includes('George Fleischer'),
    'Decision 2 must identify non-speaking reactor George Fleischer as visual behavior carrier',
  );
  assert.ok(
    s38_08.fourDecisions.decision3CurrentFrameSufficiency.toLowerCase().includes('collar'),
    'Decision 3 must explain why a tight face Close-Up fails by cropping George’s dress-shirt collar',
  );
});

test('Scene 120 manifest separates OTIO multi-plate rawPlateCapacitySec from finishedShotsCount at 24fps and exports fourDecisions', () => {
  const s120Plan = compileSceneCoveragePlan(120);
  const s120Cuts = s120Plan.shots.map((s) => s.cutSpec);
  const manifest = buildSceneManifestObject(120, s120Cuts, undefined, s120Plan);

  assert.equal(manifest.timelineRateFps, 24);
  assert.ok(
    s120Plan.generatedClipsCount > s120Cuts.length,
    'Scene 120 S120-08 spans multiple 15s plates so generatedClipsCount must exceed finished cut count',
  );
  assert.equal(manifest.rawPlateCapacitySec, s120Plan.generatedClipsCount * 15);
  assert.ok(manifest.rawPlateCapacitySec > s120Cuts.length * 15);
  assert.ok(manifest.cuts.every((c) => c.shotDecision?.fourDecisions !== undefined));
  assert.ok(
    manifest.cuts.every(
      (c) =>
        c.referenceFiles?.roomFilePath.endsWith('.png') &&
        c.referenceFiles?.keyframeFilePath.endsWith('.png') &&
        c.referenceFiles?.renderedClipFilePath.endsWith('.mov'),
    ),
  );
});

test('reference_manifest.json resolves canonical rooms, character looks, props, and Stage 1/2 render paths across all 135 scenes', () => {
  for (const sceneNum of [1, 30, 38, 60, 120, 135]) {
    const cuts = compileSceneShotList(sceneNum);
    for (const cut of cuts) {
      const refs = resolveCutReferenceFiles(cut, sceneNum);
      assert.ok(refs.roomFilePath.endsWith('.png'));
      assert.equal(refs.characterFilePaths.length, cut.characterLookRefs.length);
      assert.ok(refs.characterFilePaths.every((p) => p.endsWith('.png')));
      assert.equal(refs.propFilePaths.length, cut.canonicalPropRefs.length);
      assert.ok(refs.keyframeFilePath.endsWith(`${cut.cutId}.png`));
      assert.ok(refs.renderedClipFilePath.endsWith(`${cut.cutId}.mov`));
    }
  }

  // Canonical queue/EDL parity check on both INTERCUT_TIMELINE (Scene 3) and COVERAGE_REELS (Scene 30)
  for (const sNum of [3, 30]) {
    const queuePlan = planSequentialBatchQueue({ sceneNumber: sNum });
    const edlDoc = buildCanonicalSceneEdl(sNum);
    const edlClipIds = new Set(edlDoc.events.map((e) => e.clipId));
    for (const cid of edlClipIds) {
      assert.ok(
        queuePlan.assetResolution.linearQueueCutIds.includes(cid),
        `Scene ${sNum} EDL clipId '${cid}' missing from sequential queue cut IDs`,
      );
    }
  }
});

test('v1.3.0: multi-speaker scriptBeats default to COVERAGE_REELS with 1-ref character reels, silent reaction clips, and 1/24s EDL', () => {
  const scene30Spec = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === 30)!;
  const scene15Spec = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === 15)!;
  assert.ok((scene30Spec.scriptBeats?.length ?? 0) >= 8);
  assert.equal(resolveDefaultPlanMode(scene30Spec), 'COVERAGE_REELS');
  assert.equal(resolveDefaultPlanMode(scene15Spec), 'INTERCUT_TIMELINE');

  const s30DefaultPlan = compileSceneCoveragePlan(30);
  assert.equal(s30DefaultPlan.defaultPlanMode, 'COVERAGE_REELS');
  assert.equal(s30DefaultPlan.planMode, 'COVERAGE_REELS');
  assert.ok(s30DefaultPlan.coverageReelsPlan);

  const reels = compileSceneCoverageReels(30);
  assert.deepEqual(reels.distinctSpeakerIds, ['callen', 'freddie']);
  assert.equal(reels.wideMasterReel.reelType, 'WIDE_MASTER');
  assert.equal(reels.wideMasterReel.clips.length, 1);
  assert.equal(reels.characterReels.length, 2);

  for (const charReel of reels.characterReels) {
    assert.ok(charReel.speakingClipCount >= 1);
    assert.ok(charReel.reactionClipCount >= 1 && charReel.reactionClipCount <= 2);
    assert.ok(
      charReel.clips.some(
        (c) => c.clipRole === 'listening_reaction' && c.speechMode === SpeechMode.NONE,
      ),
    );
  }

  for (const clip of reels.allReelClips) {
    assert.equal(clip.imageReferences.length, 1);
    assert.notEqual(clip.cutSpec.shotScale, ShotScale.CLOSE_UP);
    assert.notEqual(clip.cutSpec.shotScale, ShotScale.EXTREME_CLOSE);
    const compiled = validateAndCompileCutPrompt({
      cutId: clip.cutSpec.cutId,
      actionPrompt: clip.cutSpec.actionPrompt,
      spokenLine: clip.cutSpec.spokenLine,
      speechMode: clip.cutSpec.speechMode,
      voiceProfileId: clip.cutSpec.voiceProfileId,
      imageRefs: clip.imageReferences,
      framingLens: clip.cutSpec.framingLens,
      shotScale: clip.cutSpec.shotScale,
      characterLookRefs: clip.cutSpec.characterLookRefs,
      isInterior: clip.cutSpec.isInterior,
      propTrajectory: clip.cutSpec.propTrajectory,
      frame0PlateRule: clip.cutSpec.frame0PlateRule,
      depthStaging: clip.cutSpec.depthStaging,
      timedBeats: clip.cutSpec.timedBeats,
      microActingNote: clip.cutSpec.microActingNote,
      recommendedCelCadence: clip.cutSpec.recommendedCelCadence,
    });
    assert.equal(compiled.valid, true, `Reel clip ${clip.clipId} failed validation: ${compiled.errors.join('; ')}`);
    assert.equal((compiled.compiledPrompt ?? '').split('Cast visuals:').length - 1, 1);
  }

  assert.ok(reels.edl.events.length >= reels.scriptBeatsUsed.length);
  for (const ev of reels.edl.events) {
    assert.ok(Math.abs(ev.inSec * 24 - Math.round(ev.inSec * 24)) < 1e-4);
    assert.ok(Math.abs(ev.outSec * 24 - Math.round(ev.outSec * 24)) < 1e-4);
    assert.ok(ev.outSec - ev.inSec >= 1 / 24 - 1e-6);
    if (ev.speechMode === SpeechMode.ONSCREEN_LIP_SYNC) {
      assert.equal(ev.motionTighten, 1.0);
      assert.equal(ev.celCadence, CelCadence.ONES_24FPS);
    }
  }
});

test('v1.3.1: Grave of the Fireflies + Juno editorial lenses, 3-stage 15s scrubbing rolls, multi-slice EDL reuse, and scenePacingMode bounds (Scenes 14, 15, 18, 30)', () => {
  // 1. Both editorial lenses disclose non-fabricated workspace status and label patterns "Editorial Interpretation:"
  const editorialModels = Object.values(EDITORIAL_REFERENCE_MODELS);
  assert.equal(editorialModels.length, 2);
  assert.ok(
    GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE.coverageAvailabilityStatement
      .toLowerCase()
      .includes('zero unverified grave of the fireflies timecodes'),
  );
  for (const model of editorialModels) {
    assert.ok(model.editorialPatterns.length >= 4);
    for (const pat of model.editorialPatterns) {
      assert.ok(
        pat.editorialInterpretation.startsWith('Editorial Interpretation:'),
        `Pattern ${pat.patternId} must begin with Editorial Interpretation:`,
      );
    }
  }

  const s14Spec = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === 14)!;
  const s15Spec = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === 15)!;
  const s18Spec = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === 18)!;
  const s30Spec = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === 30)!;

  assert.equal(resolveScenePacingMode(s14Spec), 'CRISIS_MONTAGE');
  assert.equal(resolveScenePacingMode(s15Spec), 'CRISIS_MONTAGE');
  assert.equal(resolveScenePacingMode(s18Spec), 'CONTEMPLATIVE_HOLD');
  assert.equal(resolveScenePacingMode(s30Spec), 'STANDARD_DIALOGUE');

  assert.equal(resolveSceneEditorialLens(s14Spec), 'GRAVE_OF_THE_FIREFLIES');
  assert.equal(resolveSceneEditorialLens(s18Spec), 'GRAVE_OF_THE_FIREFLIES');
  assert.equal(resolveSceneEditorialLens(s30Spec), 'JUNO');

  assert.deepEqual(getPacingDurationBoundsSec('STANDARD_DIALOGUE'), [2.5, 6.5]);
  assert.deepEqual(getPacingDurationBoundsSec('CRISIS_MONTAGE'), [1.5, 3.5]);
  assert.deepEqual(getPacingDurationBoundsSec('CONTEMPLATIVE_HOLD'), [8.0, 14.5]);

  // 2. Scene 14 Flight 245 CRISIS_MONTAGE: bespoke 6-shot fragmentation with allowCutIns=false & pilot beagle memory object
  const s14Plan = compileSceneCoveragePlan(14);
  assert.equal(s14Plan.scenePacingMode, 'CRISIS_MONTAGE');
  assert.equal(s14Plan.editorialLens, 'GRAVE_OF_THE_FIREFLIES');
  assert.equal(s14Plan.finishedShotsCount, 6);
  for (const shot of s14Plan.shots) {
    assert.notEqual(shot.shotSize, ShotScale.CLOSE_UP);
    assert.notEqual(shot.shotSize, ShotScale.EXTREME_CLOSE);
    assert.notEqual(shot.composition, CompositionType.TACTILE_INSERT);
    assert.ok(
      shot.durationSec >= 1.5 - 1e-6 && shot.durationSec <= 3.5 + 1e-6,
      `Scene 14 shot ${shot.cutId} duration ${shot.durationSec}s outside [1.5s, 3.5s]`,
    );
  }
  assert.ok(
    s14Plan.shots.some((sh) => sh.referenceHighlightRef === 'fh-aviator-snoopy-01'),
    'Scene 14 must include the goggled plush pilot beagle memory-object beat',
  );

  // 3. Continuous 15s 3-stage rolls, 6-12f handles, non-overlapping multi-slice clipIndex reuse, and pacing slice bounds
  for (const [sceneNum, minSec, maxSec] of [
    [30, 2.5, 6.5],
    [14, 1.5, 3.5],
    [15, 1.5, 3.5],
    [18, 8.0, 14.5],
  ] as const) {
    const reels = compileSceneCoverageReels(sceneNum);
    for (const clip of reels.allReelClips) {
      assert.equal(clip.durationSec, 15.0);
      assert.ok(
        clip.threeStageArc.includes('->'),
        `Scene ${sceneNum} clip ${clip.clipId} missing 3-stage -> progression`,
      );
    }

    const slicesByClipId = new Map<string, Array<{ inSec: number; outSec: number }>>();
    for (const ev of reels.edl.events) {
      assert.ok(
        ev.durationSec >= minSec - 1e-4 && ev.durationSec <= maxSec + 1e-4,
        `Scene ${sceneNum} EDL event ${ev.beatId} duration ${ev.durationSec}s outside [${minSec}, ${maxSec}]`,
      );
      assert.ok(ev.inSec >= 0.25 - 1e-4, `Event ${ev.beatId} missing >=6f head handle`);
      assert.ok(ev.outSec <= 14.75 + 1e-4, `Event ${ev.beatId} missing >=6f tail handle`);
      assert.ok(ev.handleHeadFrames >= 6 && ev.handleTailFrames >= 6);

      const list = slicesByClipId.get(ev.clipId) ?? [];
      list.push({ inSec: ev.inSec, outSec: ev.outSec });
      slicesByClipId.set(ev.clipId, list);
    }

    if (sceneNum === 30 || sceneNum === 14) {
      assert.ok(
        reels.edl.multiSliceClipIds.length >= 1,
        `Scene ${sceneNum} EDL should reuse at least one 15s clip across multiple non-overlapping slices`,
      );
    }

    for (const [clipId, windows] of slicesByClipId.entries()) {
      const sorted = [...windows].sort((a, b) => a.inSec - b.inSec);
      for (let i = 1; i < sorted.length; i += 1) {
        assert.ok(
          sorted[i].inSec >= sorted[i - 1].outSec - 1e-4,
          `Overlapping slices on ${clipId}: [${sorted[i - 1].inSec}, ${sorted[i - 1].outSec}] vs [${sorted[i].inSec}, ${sorted[i].outSec}]`,
        );
      }
    }
  }

  // 4. Bridge cutaway tiers on Scene 01 and Scene 30
  const s01MotifCuts = SCENE_01_17_CUTS.filter((c) => c.cutawayTier === 'OPTIONAL_MOTIF');
  assert.deepEqual(
    s01MotifCuts.map((c) => c.cutId),
    ['07', '08', '09', '10C'],
  );
  const s30Reels = compileSceneCoverageReels(30);
  assert.ok(
    s30Reels.edl.events.some(
      (ev) => ev.cutawayTier === 'OPTIONAL_MOTIF' && Boolean(ev.saySeeTrigger || ev.bridgePurpose),
    ),
  );
});



