// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  BATCH_PIPELINE_STEPS,
  buildCloudDriveStorageRoutes,
  buildUpdatedProductionStateLedger,
  executeSequentialBatchWithCheckpoint,
  planSequentialBatchQueue,
  upsertSystemicBugEscalation,
} from './batchRenderOrchestrator.ts';
import {
  computeFileSha256,
  executeZeroLocalBloatUploadAndPurge,
} from './cloudDrivePurgeRunner.ts';
import { buildCanonicalSceneEdl, compileSceneCoverageReels } from './cinematographyCompiler.ts';
import type { VideoFfprobeMetadata } from './pipelineRules.ts';
import {
  buildFeatureAssemblyXmemlXml,
  compilePremierePackage,
  sceneStartFrameAt24fps,
} from './premierePackageExporter.ts';

const VALID_4K_PROBE: VideoFfprobeMetadata = {
  width: 3840,
  height: 2160,
  rFrameRate: '24/1',
  nbFrames: 360,
  durationSec: 15.0,
  sampleRateHz: 48000,
  sar: '1:1',
};

test('Phase 3 BatchRenderOrchestrator enforces sequential concurrency=1, 5-step atomic checkpointing, Google Drive Stream SC_NNN layout, and --only-roll preservation', async () => {
  assert.throws(
    () => planSequentialBatchQueue({ sceneNumber: 3, maxVideoConcurrency: 2 }),
    /Sequential Veo Lock/,
  );

  const routes = buildCloudDriveStorageRoutes({
    sceneNumber: 3,
    gcsBucket: 'flores-test-bucket',
    gcsPrefix: 'flores-prod',
    driveRoot: 'my_drive',
  });
  assert.equal(routes.productionStateFile, 'my_drive/00_PROJECT_STATE/production_state.json');
  assert.equal(routes.sceneCheckpointFile, 'my_drive/SC_003/scene_checkpoint.json');
  assert.equal(routes.sceneRootGcs, 'gs://flores-test-bucket/flores-prod/SC_003');
  assert.equal(routes.driveStreamPolicy, 'STREAM_FILES_NEVER_MIRROR');
  assert.equal(routes.scFolder, 'SC_003');
  assert.equal(routes.keyframesDir, 'my_drive/SC_003/02_KEYFRAMES');
  assert.equal(routes.rawRollsDir, 'my_drive/SC_003/03_RAW_15S_4K_ROLLS');
  assert.equal(routes.scPremiereDir, 'my_drive/SC_003/04_PREMIERE');
  assert.equal(routes.audioStemsDir, 'my_drive/SC_003/05_AUDIO_STEMS');
  assert.equal(routes.featureAssemblyXmlFile, 'my_drive/00_FEATURE_ASSEMBLY/FEATURE_ASSEMBLY_24fps.xml');
  assert.equal(routes.premiereProductionName, 'The_Me_Inside_of_Me_Production');
  assert.equal(routes.sceneProjectName, 'SC003.prproj');

  const edl3 = buildCanonicalSceneEdl(3);
  assert.equal(edl3.planMode, 'INTERCUT_TIMELINE');
  assert.equal(edl3.events[0].clipId, 'S003-01');

  const initialPlan = planSequentialBatchQueue({ sceneNumber: 3, batchSize: 2 });
  assert.equal(initialPlan.queuedRolls.length, 2);
  const firstRoll = initialPlan.queuedRolls[0].rollId;
  const secondRoll = initialPlan.queuedRolls[1].rollId;
  assert.equal(edl3.events[0].clipId, firstRoll);

  const seenSteps: string[] = [];
  const firstRun = await executeSequentialBatchWithCheckpoint({
    sceneNumber: 3,
    batchSize: 2,
    onStep: async ({ rollId, step }) => {
      seenSteps.push(`${rollId}:${step}`);
      if (step === 'FFPROBE_GATE_LOCKED') {
        if (rollId === firstRoll) {
          return { ffprobeSpec: VALID_4K_PROBE };
        }
        return {
          ffprobeSpec: {
            ...VALID_4K_PROBE,
            width: 1920,
            height: 1080,
          },
        };
      }
      return {};
    },
  });

  assert.equal(firstRun.haltedOnFailure, true);
  assert.deepEqual(firstRun.executedRollIds, [firstRoll]);
  assert.deepEqual(firstRun.failedRollIds, [secondRoll]);
  assert.equal(firstRun.checkpoint.completedRolls[firstRoll].status, 'COMPLETED_LOCKED');
  assert.equal(firstRun.checkpoint.failedRolls[secondRoll].status, 'FAILED_SPEC_GATE');
  assert.equal(seenSteps.filter((s) => s.startsWith(`${firstRoll}:`)).length, BATCH_PIPELINE_STEPS.length);

  const rerollSteps: string[] = [];
  const rerun = await executeSequentialBatchWithCheckpoint({
    sceneNumber: 3,
    existingCheckpoint: firstRun.checkpoint,
    onlyRolls: [secondRoll],
    onStep: async ({ rollId, step }) => {
      rerollSteps.push(`${rollId}:${step}`);
      return step === 'FFPROBE_GATE_LOCKED' ? { ffprobeSpec: VALID_4K_PROBE } : {};
    },
  });

  assert.equal(rerun.haltedOnFailure, false);
  assert.deepEqual(rerun.preservedCompletedRollIds, [firstRoll]);
  assert.deepEqual(rerun.executedRollIds, [secondRoll]);
  assert.ok(rerollSteps.every((s) => s.startsWith(`${secondRoll}:`)));

  const ledger = buildUpdatedProductionStateLedger({
    checkpoint: rerun.checkpoint,
    totalRollsInScene: initialPlan.assetResolution.linearQueueCutIds.length,
  });
  assert.equal(ledger.sceneStatuses['3'].completedRolls, 2);

  const bugs1 = upsertSystemicBugEscalation([], {
    symptomKey: 'SHORT_8S_VEO_RETURN',
    sceneNumber: 3,
    rootCause: 'Single pass returned 8.0s',
    recommendedFix: 'Chain tail frame extension until >=15.0s',
  });
  assert.equal(bugs1[0].severity, 'WARNING');
  const bugs2 = upsertSystemicBugEscalation(bugs1, {
    symptomKey: 'SHORT_8S_VEO_RETURN',
    sceneNumber: 4,
    rootCause: 'Single pass returned 8.0s',
    recommendedFix: 'Chain tail frame extension until >=15.0s',
  });
  assert.equal(bugs2[0].occurrenceCount, 2);
  assert.equal(bugs2[0].severity, 'BLOCKER');
});

test('Zero-Local-Bloat Render -> FFprobe Verify -> Upload -> SHA-256 Match -> Purge Local Temp (and mismatch/gate safety)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flores-zero-bloat-'));
  try {
    const scratchMov = path.join(tmpDir, 'scratch_roll.mov');
    const remoteMov = path.join(tmpDir, 'drive_stream', 'SC_003', '03_RAW_15S_4K_ROLLS', 'scratch_roll.mov');
    fs.writeFileSync(scratchMov, Buffer.from('FAKE_PRORES_422_LT_4K_15S_PAYLOAD_DATA'));

    const digest = await computeFileSha256(scratchMov);

    // 1. Refuse upload & purge if ffprobe gate fails (e.g. 8s clip)
    await assert.rejects(
      () =>
        executeZeroLocalBloatUploadAndPurge({
          localScratchPath: scratchMov,
          ffprobeSpec: { ...VALID_4K_PROBE, durationSec: 8.0, nbFrames: 192 },
          remoteDestFilePath: remoteMov,
        }),
      /FFprobe gate failed/,
    );
    assert.equal(fs.existsSync(scratchMov), true);

    // 2. Refuse purge if remote SHA-256 mismatches
    await assert.rejects(
      () =>
        executeZeroLocalBloatUploadAndPurge({
          localScratchPath: scratchMov,
          ffprobeSpec: VALID_4K_PROBE,
          uploadAndVerifyRemote: async () => ({
            remoteUri: 'gs://flores-bucket/bad.mov',
            remoteSha256: '0'.repeat(64),
            remoteSizeBytes: digest.sizeBytes,
          }),
        }),
      /verification mismatch/,
    );
    assert.equal(fs.existsSync(scratchMov), true);

    // 3. Valid 4K/15s/24fps FFprobe + matching remote SHA-256 promotes & immediately purges scratch temp
    const res = await executeZeroLocalBloatUploadAndPurge({
      localScratchPath: scratchMov,
      ffprobeSpec: VALID_4K_PROBE,
      remoteDestFilePath: remoteMov,
    });
    assert.equal(res.status, 'UPLOADED_VERIFIED_PURGED');
    assert.equal(res.localPurged, true);
    assert.equal(fs.existsSync(scratchMov), false);
    assert.equal(fs.existsSync(remoteMov), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PremierePackageExporter emits ProRes 422 LT (.mov), locked 6-track XMEML v4 (V1/V2+A1-A4), sequential timecodes, and gated FEATURE_ASSEMBLY_24fps.xml', () => {
  assert.equal(sceneStartFrameAt24fps(1), 86400);
  assert.equal(sceneStartFrameAt24fps(2), 172800);

  const s1 = compileSceneCoverageReels(1);
  const s30 = compileSceneCoverageReels(30);
  const probes1: Record<string, VideoFfprobeMetadata> = {};
  const probes30: Record<string, VideoFfprobeMetadata> = {};
  for (const ev of s1.edl.events) probes1[ev.clipId] = VALID_4K_PROBE;
  for (const ev of s30.edl.events) probes30[ev.clipId] = VALID_4K_PROBE;

  const pkg = compilePremierePackage({
    edlDoc: s30.edl,
    verifiedClipProbes: probes30,
  });

  assert.equal(pkg.sceneNumber, 30);
  assert.equal(pkg.codec, 'prores_lt');
  assert.equal(pkg.xmlFilename, 'SC030_Premiere_Timeline_24fps.xml');
  assert.equal(pkg.sceneStartTimecode, '30:00:00:00');
  assert.equal(pkg.premiereProduction.productionName, 'The_Me_Inside_of_Me_Production');
  assert.equal(pkg.premiereProduction.sceneProjectFilename, 'SC030.prproj');
  assert.ok(pkg.xmlContent.includes('<!DOCTYPE xmeml>'));
  assert.ok(pkg.xmlContent.includes('<xmeml version="4">'));
  assert.ok(pkg.xmlContent.includes('<width>3840</width>'));
  assert.ok(pkg.xmlContent.includes('<height>2160</height>'));
  assert.ok(pkg.xmlContent.includes('<timebase>24</timebase>'));
  assert.ok(pkg.xmlContent.includes('Apple ProRes 422 LT 4K UHD (3840x2160)'));
  assert.ok(pkg.xmlContent.includes('../03_RAW_15S_4K_ROLLS/'));
  assert.ok(pkg.xmlContent.includes('.mov</pathurl>'));
  assert.ok(pkg.xmlContent.includes('../05_AUDIO_STEMS/SC030_room_tone_foley.wav'));
  assert.ok(pkg.xmlContent.includes('../05_AUDIO_STEMS/SC030_score_music.wav'));
  assert.ok(pkg.xmlContent.includes('<!-- V1: Primary Cuts -->'));
  assert.ok(pkg.xmlContent.includes('<!-- V2: Cutaways & Listener Reactions -->'));
  assert.ok(pkg.xmlContent.includes('<!-- A1: Dialogue -->'));
  assert.ok(pkg.xmlContent.includes('<!-- A2: Voiceover (VO) -->'));
  assert.ok(pkg.xmlContent.includes('<!-- A3: Room Tone / Foley -->'));
  assert.ok(pkg.xmlContent.includes('<!-- A4: Music -->'));
  assert.ok(pkg.edlContent.includes('TITLE: FLORES_SCENE_030_4K24'));
  assert.ok(pkg.markersCsvContent.startsWith('Marker Name,Description,In,Out,Duration,Marker Type'));

  // Scene 1 starts at 01:00:00:00
  const pkg1 = compilePremierePackage({ edlDoc: s1.edl, verifiedClipProbes: probes1 });
  assert.equal(pkg1.sceneStartTimecode, '01:00:00:00');
  assert.ok(pkg1.xmlContent.includes('<string>01:00:00:00</string>'));
  assert.ok(pkg1.xmlContent.includes('<frame>86400</frame>'));

  // One-drag / auto-generated Feature Assembly spanning Scene 1 & Scene 30
  const asm = buildFeatureAssemblyXmemlXml({
    scenes: [
      { edlDoc: s30.edl, verifiedClipProbes: probes30 },
      { edlDoc: s1.edl, verifiedClipProbes: probes1 },
    ],
    codec: 'prores_lt',
  });
  assert.equal(asm.xmlFilename, 'FEATURE_ASSEMBLY_24fps.xml');
  assert.deepEqual(asm.includedSceneNumbers, [1, 30]);
  assert.equal(asm.startTimecode, '01:00:00:00');
  assert.ok(asm.xmlContent.includes('../SC_001/03_RAW_15S_4K_ROLLS/'));
  assert.ok(asm.xmlContent.includes('../SC_030/03_RAW_15S_4K_ROLLS/'));
  assert.ok(asm.xmlContent.includes('../SC_001/05_AUDIO_STEMS/SC001_room_tone_foley.wav'));
  assert.ok(asm.xmlContent.includes('../SC_030/05_AUDIO_STEMS/SC030_score_music.wav'));

  // Reject unverified sub-4K/short clip before generating Premiere XML
  const firstClipId = s30.edl.events[0].clipId;
  const badProbes = {
    ...probes30,
    [firstClipId]: { ...VALID_4K_PROBE, durationSec: 8.0, nbFrames: 192 },
  };
  assert.throws(
    () =>
      compilePremierePackage({
        edlDoc: s30.edl,
        verifiedClipProbes: badProbes,
        codec: 'prores_lt',
      }),
    /Premiere export blocked/,
  );
  assert.throws(
    () =>
      buildFeatureAssemblyXmemlXml({
        scenes: [
          { edlDoc: s1.edl, verifiedClipProbes: probes1 },
          { edlDoc: s30.edl, verifiedClipProbes: badProbes },
        ],
      }),
    /Premiere export blocked/,
  );
});
