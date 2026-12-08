// SPDX-License-Identifier: Apache-2.0
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  BEST_PRACTICE_IMPROVEMENTS,
  CelCadence,
  DEFAULT_ANIMATION_RULES,
  PropTrajectoryMode,
  PromptProfile,
  SCENE_01_17_CUTS,
  ShotScale,
  SpeechMode,
  STRICT_4K_15S_24FPS_ONLY,
  VoiceContinuityStrategy,
  assertLinearChronologicalOrder,
  auditSceneContinuity,
  buildFfmpegMasteringPreview,
  clampPremiereInOutFrames,
  detectDampingAdverbs,
  exportVoiceoverCueSheet,
  snapToFrame24,
  validateAndCompileCutPrompt,
  validateVideoFfprobeSpec,
} from './pipelineRules';
import {
  autoCropPngLetterboxBars,
  buildSolidOrLetterboxedPng,
} from './pngLetterboxCrop';
import {
  SAMPLE_FOUNTAIN_SCENE_030,
  parseFountainSceneToScriptBeats,
} from './fountainImporter';
import {
  buildEdlFfmpegMasteringPreview,
  buildSceneCoverageReelsAndEdl,
} from './coverageReelsPlanner';
import { SCREENPLAY_135_SCENES } from './movieBibleData';

test('all 17 Scene 01 cuts compile in both Enriched Ghibli and Baseline profiles with zero damping adverbs', () => {
  assert.equal(SCENE_01_17_CUTS.length, 17);
  const seenIds = new Set<string>();
  for (const cut of SCENE_01_17_CUTS) {
    assert.equal(seenIds.has(cut.cutId), false, `Duplicate cut ID ${cut.cutId}`);
    seenIds.add(cut.cutId);

    const enriched = validateAndCompileCutPrompt({
      cutId: cut.cutId,
      actionPrompt: cut.actionPrompt,
      spokenLine: cut.spokenLine,
      speechMode: cut.speechMode,
      voiceProfileId: cut.voiceProfileId,
      imageRefs: [cut.singleKeyframeRef],
      framingLens: cut.framingLens,
      shotScale: cut.shotScale,
      isInterior: cut.isInterior,
      propTrajectory: cut.propTrajectory,
      frame0PlateRule: cut.frame0PlateRule,
      depthStaging: cut.depthStaging,
      timedBeats: cut.timedBeats,
      microActingNote: cut.microActingNote,
      recommendedCelCadence: cut.recommendedCelCadence,
      rules: { ...DEFAULT_ANIMATION_RULES, promptProfile: PromptProfile.ENRICHED_GHIBLI },
    });
    assert.equal(enriched.valid, true, `Cut ${cut.cutId} failed: ${enriched.errors.join('; ')}`);
    assert.ok(enriched.compiledPrompt?.startsWith('15-second '));
    assert.ok(enriched.compiledPrompt?.includes('Depth staging — Foreground:'));
    assert.ok(enriched.compiledPrompt?.includes('Timing beats:'));
    assert.equal(enriched.motionAudit.dampingAdverbs.length, 0);
    assert.equal(enriched.motionAudit.hasThreePlaneDepth, true);
    assert.equal(enriched.motionAudit.hasFrame0PlateRule, true);

    const baseline = validateAndCompileCutPrompt({
      cutId: cut.cutId,
      actionPrompt: cut.actionPrompt,
      spokenLine: cut.spokenLine,
      speechMode: cut.speechMode,
      imageRefs: [cut.singleKeyframeRef],
      isInterior: cut.isInterior,
      depthStaging: cut.depthStaging,
      timedBeats: cut.timedBeats,
      rules: { ...DEFAULT_ANIMATION_RULES, promptProfile: PromptProfile.BASELINE },
    });
    assert.equal(baseline.valid, true);
    assert.ok(!baseline.compiledPrompt?.includes('Depth staging — Foreground:'));
  }
});

test('continuity audit verifies same-room shot-scale stepping, prop exits, and voice profiles', () => {
  const continuity = auditSceneContinuity(SCENE_01_17_CUTS);
  assert.equal(continuity.scaleStepWarnings.length, 0);
  assert.equal(continuity.voiceProfileWarnings.length, 0);
  assert.deepEqual(continuity.exitOrEntryCuts, ['01', '02', '04', '05', '06', '10C', '10D', '11B']);

  const cut10D = SCENE_01_17_CUTS.find((c) => c.cutId === '10D')!;
  assert.equal(cut10D.propTrajectory, PropTrajectoryMode.HAND_PUPPETED_ARC);

  const cut07 = SCENE_01_17_CUTS.find((c) => c.cutId === '07')!;
  assert.equal(cut07.shotScale, ShotScale.MEDIUM_CLOSE);
});

test('indoor blowing leaves hallucination is blocked on interior cuts', () => {
  const leafRes = validateAndCompileCutPrompt({
    cutId: '10D',
    actionPrompt: 'Locked hallway shot with autumn leaves blowing across the hardwood runner.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    imageRefs: ['fh-cut10d-hallway-boombox'],
    isInterior: true,
  });
  assert.equal(leafRes.valid, false);
  assert.ok(leafRes.errors.some((e) => e.includes('indoor blowing leaves')));
});

test('voiceover continuity switches cleanly between EXTERNAL_UNIFIED_STEM and INLINE_LOCKED_TIMBRE', () => {
  const cut09 = SCENE_01_17_CUTS.find((c) => c.cutId === '09')!;
  const externalVo = validateAndCompileCutPrompt({
    cutId: cut09.cutId,
    actionPrompt: cut09.actionPrompt,
    spokenLine: cut09.spokenLine,
    speechMode: cut09.speechMode,
    voiceProfileId: cut09.voiceProfileId,
    imageRefs: [cut09.singleKeyframeRef],
    depthStaging: cut09.depthStaging,
    timedBeats: cut09.timedBeats,
    rules: {
      ...DEFAULT_ANIMATION_RULES,
      voiceContinuityStrategy: VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM,
    },
  });
  assert.equal(externalVo.valid, true);
  assert.ok(
    externalVo.compiledPrompt?.includes(
      'continuous narrator master voice-over stem is mixed in post',
    ),
  );
  assert.ok(!/\bFreddie\b/.test(externalVo.compiledPrompt ?? ''));
  assert.ok(!externalVo.compiledPrompt?.includes('Mom says bad sinuses'));

  const inlineVo = validateAndCompileCutPrompt({
    cutId: cut09.cutId,
    actionPrompt: cut09.actionPrompt,
    spokenLine: cut09.spokenLine,
    speechMode: cut09.speechMode,
    voiceProfileId: cut09.voiceProfileId,
    imageRefs: [cut09.singleKeyframeRef],
    depthStaging: cut09.depthStaging,
    timedBeats: cut09.timedBeats,
    rules: {
      ...DEFAULT_ANIMATION_RULES,
      voiceContinuityStrategy: VoiceContinuityStrategy.INLINE_LOCKED_TIMBRE,
    },
  });
  assert.equal(inlineVo.valid, true);
  assert.ok(inlineVo.compiledPrompt?.includes('17-year-old Mexican-American teen boy'));
  assert.ok(inlineVo.compiledPrompt?.includes('Mom says bad sinuses'));

  const cueSheet = exportVoiceoverCueSheet();
  assert.equal(cueSheet.voCues.length, 4);
  assert.ok(cueSheet.combinedFreddieNarration.includes('you chew it.'));
});

test('damping adverb detector and multi-reference anti-snap-back guard reject violations', () => {
  const hits = detectDampingAdverbs(
    'Boy gently and calmly lifts charcoal hovering slowly above paper.',
  );
  assert.deepEqual(hits, ['calmly', 'gently', 'hovering', 'slowly']);

  const cut11A = SCENE_01_17_CUTS[14];
  const twoRefs = validateAndCompileCutPrompt({
    cutId: cut11A.cutId,
    actionPrompt: cut11A.actionPrompt,
    spokenLine: cut11A.spokenLine,
    speechMode: cut11A.speechMode,
    imageRefs: ['start.png', 'end.png'],
  });
  assert.equal(twoRefs.valid, false);
  assert.ok(twoRefs.errors.some((e) => e.includes('snap-back')));
});

test('FFmpeg 4K mastering builder supports cel twos, adaptive twos, motion tightening, and unified VO stem mixing', () => {
  const preview = buildFfmpegMasteringPreview({
    clips: [
      {
        id: '1',
        filename: 'cut_00_silent.mp4',
        width: 1920,
        height: 1080,
        durationSec: 15,
        hasAudio: false,
      },
      {
        id: '2',
        filename: 'cut_09_nightstand_meds.mp4',
        width: 1920,
        height: 1080,
        durationSec: 15,
        hasAudio: true,
        voStemFilename: 'freddie_unified_vo_09.wav',
      },
    ],
    outputPath: 'scene_01_master_4k.mp4',
    celCadence: CelCadence.ADAPTIVE_TWOS,
    motionTightenFactor: 1.08,
  });
  assert.equal(preview.silentFallbackCount, 1);
  assert.equal(preview.externalVoCount, 1);
  assert.ok(preview.filtergraph.includes('mpdecimate=hi=64:lo=32:frac=0.33:max=1,fps=12,fps=24'));
  assert.ok(preview.filtergraph.includes('amix=inputs=2'));
  assert.ok(preview.command.includes("-i 'freddie_unified_vo_09.wav'"));
  assert.equal(BEST_PRACTICE_IMPROVEMENTS.length, 13);
});

test('FFmpeg CLI builder neutralizes shell command injection, option-flag injection, and invalid presets/CRF', () => {
  const injectionPreview = buildFfmpegMasteringPreview({
    clips: [
      {
        id: '1',
        filename: '-evil_flag.mp4',
        width: 1920,
        height: 1080,
        durationSec: 15,
        hasAudio: true,
        voStemFilename: "vo_stem'$(id)`.wav",
      },
    ],
    outputPath: 'scene_01"; $(touch /tmp/pwn) `id` \'quote\'.mp4',
  });

  // Leading hyphen filename must be prefixed with ./ so ffmpeg cannot treat it as a CLI flag
  assert.ok(injectionPreview.command.includes("-i './-evil_flag.mp4'"));
  // Embedded single quotes, $(), and backticks must be strictly single-quoted
  assert.ok(injectionPreview.command.includes("-i 'vo_stem'\\''$(id)`.wav'"));
  assert.ok(
    injectionPreview.command.includes(
      "mv -- 'scene_01\"; $(touch /tmp/pwn) `id` '\\''quote'\\''.tmp.mp4' 'scene_01\"; $(touch /tmp/pwn) `id` '\\''quote'\\''.mp4'",
    ),
  );

  // Leading-dash output path gets ./ prefix as well
  const dashOutput = buildFfmpegMasteringPreview({
    clips: [
      {
        id: '1',
        filename: 'cut_00.mp4',
        width: 1920,
        height: 1080,
        durationSec: 15,
        hasAudio: true,
      },
    ],
    outputPath: '-y_overwrite.mp4',
  });
  assert.ok(dashOutput.command.includes("mv -- './-y_overwrite.tmp.mp4' './-y_overwrite.mp4'"));

  // Control characters (newlines / null bytes) are rejected
  assert.throws(
    () =>
      buildFfmpegMasteringPreview({
        clips: [
          {
            id: '1',
            filename: 'cut_00.mp4',
            width: 1920,
            height: 1080,
            durationSec: 15,
            hasAudio: true,
          },
        ],
        outputPath: 'master.mp4\nrm -rf /',
      }),
    /null bytes or newline/,
  );

  // Arbitrary preset injection is rejected
  assert.throws(
    () =>
      buildFfmpegMasteringPreview({
        clips: [
          {
            id: '1',
            filename: 'cut_00.mp4',
            width: 1920,
            height: 1080,
            durationSec: 15,
            hasAudio: true,
          },
        ],
        outputPath: 'master.mp4',
        preset: 'veryfast; id',
      }),
    /Invalid x264 preset/,
  );

  // Out-of-bounds or non-integer CRF is rejected
  assert.throws(
    () =>
      buildFfmpegMasteringPreview({
        clips: [
          {
            id: '1',
            filename: 'cut_00.mp4',
            width: 1920,
            height: 1080,
            durationSec: 15,
            hasAudio: true,
          },
        ],
        outputPath: 'master.mp4',
        crf: 99,
      }),
    /CRF must be an integer between 0 and 51/,
  );
});

test('v1.2.0 Fix 1 & Fix 2: No Cut-In Guard blocks 65mm/85mm/tactile_insert and bare character names expand into anonymous visual descriptors', () => {
  assert.equal(DEFAULT_ANIMATION_RULES.allowCutIns, false);
  for (const cut of SCENE_01_17_CUTS) {
    assert.notEqual(cut.shotScale, ShotScale.CLOSE_UP);
    assert.notEqual(cut.shotScale, ShotScale.EXTREME_CLOSE);
    assert.notEqual(cut.framingLens, '65mm');
    assert.notEqual(cut.framingLens, '85mm');
  }

  const blockedCutIn = validateAndCompileCutPrompt({
    cutId: 'CUTIN-65',
    actionPrompt: 'Locked close-up on hand gripping brass doorknob.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    imageRefs: ['fh-door-01'],
    shotScale: ShotScale.CLOSE_UP,
    framingLens: '65mm',
    composition: 'tactile_insert',
  });
  assert.equal(blockedCutIn.valid, false);
  assert.ok(blockedCutIn.errors.some((e) => e.includes('allowCutIns=false')));

  const cut11A = SCENE_01_17_CUTS.find((c) => c.cutId === '11A')!;
  const compiled11A = validateAndCompileCutPrompt({
    cutId: cut11A.cutId,
    actionPrompt: cut11A.actionPrompt,
    spokenLine: cut11A.spokenLine,
    speechMode: cut11A.speechMode,
    voiceProfileId: cut11A.voiceProfileId,
    imageRefs: [cut11A.singleKeyframeRef],
    framingLens: cut11A.framingLens,
    shotScale: cut11A.shotScale,
    characterLookRefs: cut11A.characterLookRefs,
    isInterior: cut11A.isInterior,
    propTrajectory: cut11A.propTrajectory,
    frame0PlateRule: cut11A.frame0PlateRule,
    depthStaging: cut11A.depthStaging,
    timedBeats: cut11A.timedBeats,
    microActingNote: cut11A.microActingNote,
  });
  assert.equal(compiled11A.valid, true);
  const prompt11A = compiled11A.compiledPrompt ?? '';
  // v1.3.0 Fix 1: Cast visuals header emitted once per cut; descriptors never repeated inline 4-5 times
  assert.equal(prompt11A.split('Cast visuals:').length - 1, 1);
  assert.equal(prompt11A.split('12-year-old Mexican-American younger sister').length - 1, 1);
  assert.equal(prompt11A.split('14-year-old Mexican-American teen sister').length - 1, 1);
  // Quoted spoken dialogue remains verbatim untouched
  assert.ok(prompt11A.includes('"Just the pilot one, Mama!'));

  // Possessive character-named locations like "Callen's Probate Law Office" stay intact without wardrobe corruption
  const scene30 = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === 30)!;
  const callenOfficeCut = validateAndCompileCutPrompt({
    cutId: 'S030-01',
    actionPrompt:
      "Locked 24mm wide two-shot inside Callen's Probate Law Office as Callen taps two probate folders across from Freddie.",
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    imageRefs: ['callen-office-s030-01'],
    framingLens: '24mm',
    shotScale: ShotScale.WIDE,
    characterLookRefs: scene30.characterKeys,
    isInterior: true,
  });
  assert.equal(callenOfficeCut.valid, true);
  assert.ok(callenOfficeCut.compiledPrompt?.includes("Callen's Probate Law Office"));
  assert.equal((callenOfficeCut.compiledPrompt ?? '').split('Cast visuals:').length - 1, 1);
});

test('v1.2.0 Fix 3, 4 & 5: PNG <28-luma letterbox auto-crop, 1/24s per-clip trims, onscreen lip-sync 1.0x lock, and edge-to-edge 3840x2160 crop', () => {
  // PNG <28-luma letterbox auto-cropper removes top/bottom black bars and leaves full-bleed frames untouched
  const letterboxed = buildSolidOrLetterboxedPng({
    width: 64,
    height: 36,
    topBarRows: 4,
    bottomBarRows: 4,
    barRgb: [12, 12, 12],
    bodyRgb: [180, 145, 110],
  });
  const cropped = autoCropPngLetterboxBars(letterboxed, 28);
  assert.equal(cropped.cropped, true);
  assert.equal(cropped.topRowsRemoved, 4);
  assert.equal(cropped.bottomRowsRemoved, 4);
  assert.equal(cropped.croppedWidth, 64);
  assert.equal(cropped.croppedHeight, 28);

  const fullBleed = buildSolidOrLetterboxedPng({
    width: 64,
    height: 36,
    topBarRows: 0,
    bottomBarRows: 0,
    bodyRgb: [140, 160, 190],
  });
  const untouched = autoCropPngLetterboxBars(fullBleed, 28);
  assert.equal(untouched.cropped, false);
  assert.equal(untouched.croppedHeight, 36);

  // 1/24s frame boundary snapping
  assert.equal(snapToFrame24(1.0), 1.0);
  assert.ok(Math.abs(snapToFrame24(0.51) - 12 / 24) < 1e-6);

  // FFmpeg filtergraph protects ONSCREEN_LIP_SYNC at 1.0x (no atempo, no mpdecimate), trims at 1/24s, and crops edge-to-edge 3840x2160
  const master = buildFfmpegMasteringPreview({
    clips: [
      {
        id: 'vo-clip',
        filename: 'cut_07_window.mp4',
        width: 1920,
        height: 1080,
        durationSec: 15,
        hasAudio: true,
        speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
        trimStartSec: 0.5,
        trimEndSec: 12.5,
      },
      {
        id: 'lipsync-clip',
        filename: 'cut_11a_dialogue.mp4',
        width: 1920,
        height: 1080,
        durationSec: 15,
        hasAudio: true,
        speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
        trimStartSec: 1.0,
        trimEndSec: 13.0,
      },
    ],
    outputPath: 'scene_01_edge_to_edge.mp4',
    celCadence: CelCadence.ADAPTIVE_TWOS,
    motionTightenFactor: 1.08,
  });

  // Edge-to-edge 4K increase + crop, zero black pad bars
  assert.ok(
    master.filtergraph.includes(
      'scale=3840:2160:force_original_aspect_ratio=increase:flags=lanczos,crop=3840:2160:(iw-3840)/2:(ih-2160)/2',
    ),
  );
  assert.equal(master.filtergraph.includes('pad=3840:2160'), false);

  const lines = master.filtergraph.split('; ');
  const clip0Video = lines.find((l) => l.startsWith('[0:v]'))!;
  const clip0Audio = lines.find((l) => l.startsWith('[0:a]'))!;
  const clip1Video = lines.find((l) => l.startsWith('[1:v]'))!;
  const clip1Audio = lines.find((l) => l.startsWith('[1:a]'))!;

  // Clip 0 (OFFSCREEN_VOICEOVER): trimmed, uses mpdecimate + 1.08x setpts + atempo=1.08
  assert.ok(clip0Video.includes('trim=start=0.500000:end=12.500000,setpts=PTS-STARTPTS'));
  assert.ok(clip0Video.includes('mpdecimate='));
  assert.ok(clip0Video.includes('setpts=PTS/1.0800'));
  assert.ok(clip0Audio.includes('atrim=start=0.500000:end=12.500000,asetpts=PTS-STARTPTS'));
  assert.ok(clip0Audio.includes('atempo=1.0800'));

  // Clip 1 (ONSCREEN_LIP_SYNC): trimmed, locked 1.0x AND ONES_24FPS (fps=24, NO fps=12,fps=24, NO mpdecimate)
  assert.ok(clip1Video.includes('trim=start=1.000000:end=13.000000,setpts=PTS-STARTPTS'));
  assert.equal(clip1Video.includes('mpdecimate'), false);
  assert.equal(clip1Video.includes('fps=12,fps=24'), false);
  assert.ok(clip1Video.includes(',fps=24,'));
  assert.equal(clip1Video.includes('PTS/1.08'), false);
  assert.ok(clip1Audio.includes('atrim=start=1.000000:end=13.000000,asetpts=PTS-STARTPTS'));
  assert.equal(clip1Audio.includes('atempo='), false);
});

test('v1.3.0: .fountain scene importer and --edl 1/24s FFmpeg mastering builder preserve multi-speaker exchanges and lip-sync locks', () => {
  const parsed = parseFountainSceneToScriptBeats(SAMPLE_FOUNTAIN_SCENE_030, {
    sceneNumber: 30,
    preferredCharacterKeys: ['freddie_barrio', 'callen'],
  });
  assert.equal(parsed.slugline, "INT. JOHN J. CALLEN'S LAW OFFICE - DAY");
  assert.deepEqual(parsed.distinctSpeakerIds, ['callen', 'freddie']);
  assert.ok(parsed.scriptBeats.length >= 9);
  assert.ok(
    parsed.scriptBeats.some(
      (b) => b.speakerId === 'freddie' && b.speechMode === SpeechMode.OFFSCREEN_VOICEOVER,
    ),
  );
  assert.ok(
    parsed.scriptBeats.some(
      (b) => b.speakerId === 'callen' && b.speechMode === SpeechMode.ONSCREEN_LIP_SYNC,
    ),
  );

  const scene30 = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === 30)!;
  const reelsPlan = buildSceneCoverageReelsAndEdl(scene30, {
    customScriptBeats: parsed.scriptBeats,
  });

  const edlMaster = buildEdlFfmpegMasteringPreview({
    edl: reelsPlan.edl,
    outputPath: 'renders/scene_030/scene_030_edl_master_4k.mp4',
    celCadence: CelCadence.ADAPTIVE_TWOS,
    motionTightenFactor: 1.08,
    voTracksBySpeaker: {
      freddie: 'renders/vo/freddie_scene030_master.wav',
    },
  });

  assert.equal(edlMaster.eventCount, reelsPlan.edl.events.length);
  assert.ok(edlMaster.uniqueClipInputsCount < edlMaster.eventCount, 'Source coverage reels should be deduplicated across intercut EDL slices');
  assert.ok(edlMaster.externalVoMixCount >= 1);
  assert.ok(edlMaster.command.includes("-i 'renders/vo/freddie_scene030_master.wav'"));

  const lipSyncIdx = reelsPlan.edl.events.findIndex(
    (ev) => ev.speechMode === SpeechMode.ONSCREEN_LIP_SYNC,
  );
  assert.ok(lipSyncIdx >= 0);
  const vStageLip = edlMaster.filtergraph
    .split('; ')
    .find((st) => st.endsWith(`[v${lipSyncIdx}]`))!;
  assert.equal(vStageLip.includes('PTS/1.08'), false);
  assert.equal(vStageLip.includes('mpdecimate'), false);
  assert.ok(vStageLip.includes(',fps=24,'));
});

test('v1.3.1: Empty-Chair POV Continuity Guard, Completed-Movement Physics Guard, and Purposeful Bridge Cutaway Guard', () => {
  // 1. Empty-Chair POV Continuity Guard: blocks non-character POV showing an empty desk chair where a seated character belongs
  const badEmptyChairPov = validateAndCompileCutPrompt({
    cutId: '07_BAD_POV',
    actionPrompt:
      'Locked 24mm exterior window cutaway looking across the room at an empty wooden desk chair beside the sunlit bedroom desk.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: 'freddie',
    imageRefs: ['build/scenes/s001/keyframes/cut_07_start.png'],
    framingLens: '24mm',
    shotScale: ShotScale.WIDE,
    characterLookRefs: [],
    isInterior: true,
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule: 'Frame 0 shows the bedroom window and wooden desk.',
  });
  assert.equal(badEmptyChairPov.valid, false);
  assert.ok(
    badEmptyChairPov.errors.some((e) => e.includes('Empty-Chair POV Continuity Guard')),
    `Expected empty-chair POV error, got: ${badEmptyChairPov.errors.join('; ')}`,
  );

  // Scene 01 Cut 07 (framed past the desk chair) and memorial empty Captain's Chair remain valid
  const cut07 = SCENE_01_17_CUTS.find((c) => c.cutId === '07')!;
  const cut07Valid = validateAndCompileCutPrompt({
    cutId: cut07.cutId,
    actionPrompt: cut07.actionPrompt,
    spokenLine: cut07.spokenLine,
    speechMode: cut07.speechMode,
    voiceProfileId: cut07.voiceProfileId,
    imageRefs: [cut07.singleKeyframeRef],
    framingLens: cut07.framingLens,
    shotScale: cut07.shotScale,
    characterLookRefs: cut07.characterLookRefs,
    isInterior: cut07.isInterior,
    propTrajectory: cut07.propTrajectory,
    frame0PlateRule: cut07.frame0PlateRule,
    depthStaging: cut07.depthStaging,
    timedBeats: cut07.timedBeats,
    cutawayTier: cut07.cutawayTier,
    saySeeTrigger: cut07.saySeeTrigger,
    bridgePurpose: cut07.bridgePurpose,
  });
  assert.equal(cut07Valid.valid, true, cut07Valid.errors.join('; '));

  const memorialCaptainsChair = validateAndCompileCutPrompt({
    cutId: 'S018_MEMORIAL_CHAIR',
    actionPrompt:
      "Locked 35mm living room cutaway holding on Jose's empty Captain's Chair and untouched evening newspaper.",
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: 'freddie',
    imageRefs: ['build/scenes/s018/keyframes/s018_chair.png'],
    framingLens: '35mm',
    shotScale: ShotScale.MEDIUM,
    characterLookRefs: [],
    isInterior: true,
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule: "Frame 0 locks Jose's empty Captain's Chair in silent memorial stillness.",
  });
  assert.equal(memorialCaptainsChair.valid, true, memorialCaptainsChair.errors.join('; '));

  // 2. Completed-Movement Physics Guard: blocks truncated toss / mid-air freeze and incomplete ballistic exits/entries
  const midAirFreeze = validateAndCompileCutPrompt({
    cutId: '06_TRUNCATED_TOSS',
    actionPrompt:
      'Freddie crumples the tissue and tosses the tissue ball into the air above the desk.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: 'freddie',
    imageRefs: ['build/scenes/s001/keyframes/cut_06_start.png'],
    framingLens: '35mm',
    shotScale: ShotScale.MEDIUM,
    characterLookRefs: ['char-freddie-1981-home-01'],
    isInterior: true,
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule: 'Frame 0 shows Freddie seated at the desk.',
  });
  assert.equal(midAirFreeze.valid, false);
  assert.ok(
    midAirFreeze.errors.some((e) => e.includes('Completed-Movement Physics Guard')),
    `Expected completed-movement physics error, got: ${midAirFreeze.errors.join('; ')}`,
  );

  const incompleteExit = validateAndCompileCutPrompt({
    cutId: '06_NO_EXIT',
    actionPrompt: 'Freddie flicks the tissue ball forward across the desk.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: 'freddie',
    imageRefs: ['build/scenes/s001/keyframes/cut_06_start.png'],
    framingLens: '35mm',
    shotScale: ShotScale.MEDIUM,
    characterLookRefs: ['char-freddie-1981-home-01'],
    isInterior: true,
    propTrajectory: PropTrajectoryMode.EXIT_FRAME_CLEAN,
    frame0PlateRule: 'Frame 0 holds the tissue ball in hand.',
  });
  assert.equal(incompleteExit.valid, false);
  assert.ok(
    incompleteExit.errors.some((e) => e.includes("propTrajectory='exit_frame_clean' requires")),
  );

  // 3. Purposeful Bridge Cutaway Guard: OPTIONAL_MOTIF requires saySeeTrigger or bridgePurpose
  const unmotivatedMotif = validateAndCompileCutPrompt({
    cutId: 'UNMOTIVATED_MOTIF',
    actionPrompt: 'Locked 24mm atmospheric room cutaway framed past the desk chair.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    voiceProfileId: 'freddie',
    imageRefs: ['build/scenes/s001/keyframes/cut_08_start.png'],
    framingLens: '24mm',
    shotScale: ShotScale.WIDE,
    characterLookRefs: [],
    isInterior: true,
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule: 'Frame 0 frames past the desk chair.',
    cutawayTier: 'OPTIONAL_MOTIF',
    saySeeTrigger: null,
    bridgePurpose: null,
  });
  assert.equal(unmotivatedMotif.valid, false);
  assert.ok(
    unmotivatedMotif.errors.some((e) => e.includes('Purposeful Bridge Cutaway Guard')),
  );
});

test('Phase 1 (v1.4.0 prep): 4K/15s/24fps ffprobe lock, SHOT_FIRST_FRAME_KEYFRAME bridge, slow-mo/self-drawing blocks, and SPREE_MONTAGE pacing', () => {
  assert.equal(STRICT_4K_15S_24FPS_ONLY, true);

  // 1. validateVideoFfprobeSpec rejects 720p, 1080p, 8s/10s, 30fps, and non-48kHz audio unless overridden
  const valid4k15s = validateVideoFfprobeSpec({
    width: 3840,
    height: 2160,
    rFrameRate: '24/1',
    nbFrames: 360,
    durationSec: 15.0,
    sampleRateHz: 48000,
  });
  assert.equal(valid4k15s.valid, true);
  assert.equal(valid4k15s.status, 'COMPLETED_LOCKED');

  const reject8s720p = validateVideoFfprobeSpec({
    width: 1280,
    height: 720,
    rFrameRate: '30/1',
    nbFrames: 240,
    durationSec: 8.0,
    sampleRateHz: 44100,
  });
  assert.equal(reject8s720p.valid, false);
  assert.equal(reject8s720p.status, 'FAILED_SPEC_GATE');
  assert.ok(reject8s720p.errors.some((e) => e.includes('3840x2160')));
  assert.ok(reject8s720p.errors.some((e) => e.includes('24/1')));
  assert.ok(reject8s720p.errors.some((e) => e.includes('360-frame')));
  assert.ok(reject8s720p.errors.some((e) => e.includes('48000 Hz')));

  const reject1080p10s = validateVideoFfprobeSpec({
    width: 1920,
    height: 1080,
    rFrameRate: '24/1',
    nbFrames: 240,
    durationSec: 10.0,
  });
  assert.equal(reject1080p10s.valid, false);
  assert.equal(reject1080p10s.status, 'FAILED_SPEC_GATE');

  // 2. clampPremiereInOutFrames enforces 360-frame floor and clamps outFrame cleanly
  assert.deepEqual(clampPremiereInOutFrames({ inFrame: 6, outFrame: 420, verifiedNbFrames: 360 }), {
    inFrame: 6,
    outFrame: 360,
  });
  assert.throws(
    () => clampPremiereInOutFrames({ inFrame: 0, outFrame: 240, verifiedNbFrames: 240 }),
    /360 required/,
  );
  assert.throws(() => assertLinearChronologicalOrder(['C01', 'C01']), /Duplicate cutId/);

  // 3. SHOT_FIRST_FRAME_KEYFRAME blocks raw turnaround/prop/4-walls/2x2 plates directly into Stage 2
  const rawTurnaroundRejected = validateAndCompileCutPrompt({
    cutId: 'S003-RAW-REF',
    actionPrompt: 'Locked 28mm classroom shot of Freddie painting at his easel.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    imageRefs: ['public/references/rooms/art_room_4walls.png'],
    framingLens: '28mm',
    shotScale: ShotScale.MEDIUM_WIDE,
    characterLookRefs: ['char-freddie-1981-summer'],
    isInterior: true,
    propTrajectory: PropTrajectoryMode.STATIC_IN_PLACE,
    frame0PlateRule: 'Frame 0 shows Freddie at easel.',
  });
  assert.equal(rawTurnaroundRejected.valid, false);
  assert.ok(rawTurnaroundRejected.errors.some((e) => e.includes('SHOT_FIRST_FRAME_KEYFRAME')));

  // 4. Blocks slow-mo generation and self-drawing clichés
  const slowMoRejected = validateAndCompileCutPrompt({
    cutId: 'S003-SLOMO',
    actionPrompt: 'Locked 35mm shot in slow-motion 0.5x speed stretching the stroke to 15s.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    imageRefs: ['renders/scene_003/keyframes/S003-A_frame0.png'],
    framingLens: '35mm',
    shotScale: ShotScale.MEDIUM,
    characterLookRefs: ['char-freddie-1981-summer'],
    isInterior: true,
  });
  assert.equal(slowMoRejected.valid, false);
  assert.ok(slowMoRejected.errors.some((e) => e.includes('No Slow-Motion Generation Guard')));

  const selfDrawingRejected = validateAndCompileCutPrompt({
    cutId: 'S003-SELFDRAW',
    actionPrompt: 'Locked 35mm shot as Freddie watches the paper draw a picture and strokes appear without a hand.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    imageRefs: ['renders/scene_003/keyframes/S003-A_frame0.png'],
    framingLens: '35mm',
    shotScale: ShotScale.MEDIUM,
    characterLookRefs: ['char-freddie-1981-summer'],
    isInterior: true,
  });
  assert.equal(selfDrawingRejected.valid, false);
  assert.ok(selfDrawingRejected.errors.some((e) => e.includes('Single Micro-Stroke Insert Lock')));

  // 5. Compiled prompt emits multiplane 2D lock, bare watchless wrist negative surface lock, micro-stroke lock, and diegetic foley lock
  const cleanCompiled = validateAndCompileCutPrompt({
    cutId: 'S003-CLEAN',
    actionPrompt: 'Locked 35mm shot of Freddie making one crisp charcoal contour line on cream paper.',
    spokenLine: null,
    speechMode: SpeechMode.NONE,
    imageRefs: ['renders/scene_003/keyframes/S003-A_frame0.png'],
    framingLens: '35mm',
    shotScale: ShotScale.MEDIUM,
    characterLookRefs: ['char-freddie-1981-summer'],
    isInterior: true,
    depthStaging: {
      foreground: 'Corner of wooden desk',
      midground: 'Freddie holding vine charcoal',
      background: 'Art room chalkboard',
      lightingAndDof: '35mm warm daylight',
      environmentalClock: 'Dust motes',
    },
    timedBeats: [
      { window: '00:00-00:07', phase: 'real_time_action', instruction: 'One crisp stroke.' },
      { window: '00:07-00:15', phase: 'ma_hold', instruction: 'Holds still.' },
    ],
  });
  assert.equal(cleanCompiled.valid, true, cleanCompiled.errors.join('; '));
  assert.ok(cleanCompiled.compiledPrompt!.includes('Multiplane 2D lock:'));
  assert.ok(cleanCompiled.compiledPrompt!.includes('Mid-motion negative surface lock: bare watchless left wrist'));
  assert.ok(cleanCompiled.compiledPrompt!.includes('Micro-stroke choreography lock:'));
  assert.ok(cleanCompiled.compiledPrompt!.includes('zero musical score, zero unprompted speech or vocal sighs'));

  // 6. SPREE_MONTAGE pacing compiles upbeat 1.5s-3.5s rapid slices with JUNO lens
  const baseScene = SCREENPLAY_135_SCENES[0];
  const spreePlan = buildSceneCoverageReelsAndEdl({
    ...baseScene,
    sceneNumber: 62,
    title: 'Credit Card Shopping Spree',
    scenePacingMode: 'SPREE_MONTAGE',
  });
  assert.equal(spreePlan.scenePacingMode, 'SPREE_MONTAGE');
  assert.equal(spreePlan.editorialLens, 'JUNO');
  for (const ev of spreePlan.edl.events) {
    assert.ok(ev.durationSec >= 1.5 - 1e-4 && ev.durationSec <= 3.5 + 1e-4);
  }
});




