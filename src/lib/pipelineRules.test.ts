// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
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
  VoiceContinuityStrategy,
  auditSceneContinuity,
  buildFfmpegMasteringPreview,
  detectDampingAdverbs,
  exportVoiceoverCueSheet,
  validateAndCompileCutPrompt,
} from './pipelineRules';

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
      'continuous Freddie master voice-over stem is mixed in post',
    ),
  );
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

