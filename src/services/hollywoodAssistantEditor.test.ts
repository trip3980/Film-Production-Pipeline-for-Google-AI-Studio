// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  FINGERPRINT_SPAN,
  computeFastMediaFingerprint,
  craftSafeFileName,
  encodeMinimalPlaceholderPngBytes,
  planHollywoodAssistantEditorScaffoldTree,
  resolveNonDestructiveVersionedRelPath,
} from '../lib/craftNaming';
import {
  HOLLYWOOD_ACT_REEL_BLUEPRINTS,
  SCENE_SUB_SET_BLUEPRINTS_91,
  STUDIO_COMPOUNDS_16,
  getScenesSharingSubSetAndClock,
  resolveActReelBlueprintForScene,
  resolveSceneSubSetForScene,
} from '../lib/sceneSubSetBlueprints135';
import {
  buildInterchangeProject,
  buildLedgerMediaMapsFromProject,
  buildMultiSceneInterchangeProject,
  serializeFcp7Xmeml,
  serializeOtioJson,
} from '../lib/craftTimelineInterchange';
import { compileSceneFlowPackage } from '../lib/googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import {
  computeProjectEditorialReadiness,
  processHollywoodAssetBatch,
} from './hollywoodAssetPropagator';
import {
  attachOutbound4kPlateToDragEvent,
  clearPrehydratedOutboundCache,
  getPrehydratedOutboundPlate,
  prehydrateShotPlatesForOutboundDrag,
} from './outboundFlowDragService';
import { auditCompiledSceneRenderSafety } from './renderSafetyAuditor';
import { getDefaultStudioMediaSourceAdapter } from './studioDiskService';

function makeDeterministicBytes(seed: number, length = 1024): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    out[i] = (seed * 31 + i * 17) & 0xff;
  }
  return out;
}

describe('Hollywood Assistant Editor Folder Tree, Auto-Renamer & 135-Scene Propagation', () => {
  it('maps all 135 scenes into 16 Studio Compounds, 91 sub-sets, and 4 canonical Act Reels', () => {
    expect(STUDIO_COMPOUNDS_16.length).toBe(16);
    expect(SCENE_SUB_SET_BLUEPRINTS_91.length).toBe(91);
    expect(HOLLYWOOD_ACT_REEL_BLUEPRINTS.length).toBe(4);

    const project = buildDefaultGoldStandardProjectPack();
    expect(project.scenes.length).toBe(135);

    const coveredScenes = new Set<number>();
    for (const scene of project.scenes) {
      const subSet = resolveSceneSubSetForScene(scene.sceneNumber, scene);
      expect(subSet).toBeDefined();
      expect(subSet.compoundFolder).toMatch(/^\d{2}_/);
      const act = resolveActReelBlueprintForScene(scene.sceneNumber);
      expect(act.startScene).toBeLessThanOrEqual(scene.sceneNumber);
      expect(act.endScene).toBeGreaterThanOrEqual(scene.sceneNumber);
      coveredScenes.add(scene.sceneNumber);
    }
    expect(coveredScenes.size).toBe(135);

    const plannedEntries = planHollywoodAssistantEditorScaffoldTree({
      projectId: project.projectId,
      projectTitle: project.projectTitle,
      scenes: project.scenes.map((s) => ({ sceneNumber: s.sceneNumber })),
      compoundFolders: STUDIO_COMPOUNDS_16.map((c) => c.compoundFolder),
      includeAllSceneSubfolders: true,
      includeShotPlaceholders: false,
    });
    const directories = Array.from(
      new Set(
        plannedEntries
          .map((entry) => {
            const slashIdx = entry.relPath.lastIndexOf('/');
            return slashIdx > 0 ? entry.relPath.slice(0, slashIdx) : '';
          })
          .filter((dir) => dir.length > 0),
      ),
    );
    expect(directories).toContain('00_PROJECT/PREMIERE_PROJECTS');
    expect(directories).toContain('00_PROJECT/REFERENCE_BIBLE_PDFS/CHARACTERS');
    expect(directories).toContain('00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES');
    expect(directories).toContain('01_PLATES/SCENES/01_Flores_House');
    expect(directories).toContain('02_STAGE_REFS/SC001');
    expect(directories).toContain('02_STAGE_REFS/SC135');
    expect(directories).toContain('03_OCF_DAILIES/SC001');
    expect(directories).toContain('04_POST_AUDIO/DIALOGUE_MASTER/SC001');
    expect(directories).toContain('04_POST_AUDIO/MUSIC_SCORE');
    expect(directories).toContain('05_EDITORIAL_MEZZANINE/_AME_WATCH_INBOX');
    expect(directories).toContain('06_EDITORIAL_CUTS/01_SCENE_CUTS/SC001');
    expect(directories).toContain('06_EDITORIAL_CUTS/02_ACT_REELS/ACT_01_SC001-SC027');
    expect(directories).toContain('06_EDITORIAL_CUTS/02_ACT_REELS/ACT_02A_SC028-SC046');
    expect(directories).toContain('06_EDITORIAL_CUTS/02_ACT_REELS/ACT_02B_SC047-SC094');
    expect(directories).toContain('06_EDITORIAL_CUTS/02_ACT_REELS/ACT_03_SC095-SC135');
    expect(directories).toContain('06_EDITORIAL_CUTS/03_FEATURE_PICTURE_LOCK');
    expect(directories).toContain('08_TURNOVER_AND_DISTRIBUTION/PREMIERE_XML_AND_OTIO');
    expect(directories).toContain('08_TURNOVER_AND_DISTRIBUTION/FINAL_DISTRIBUTION_MASTERS');
  });

  it('enforces craftSafeFileName (<=200B) and 1 MiB head+tail idempotent reuse vs non-destructive versioning', () => {
    expect(FINGERPRINT_SPAN).toBe(1024 * 1024);
    const absurdlyLong = `${'Very_Long_Character_Reference_Sheet_'.repeat(12)}Master.png`;
    const safe = craftSafeFileName(absurdlyLong);
    expect(new TextEncoder().encode(safe).byteLength).toBeLessThanOrEqual(200);
    expect(safe.endsWith('.png')).toBe(true);

    const bytesA = makeDeterministicBytes(1, 2048);
    const bytesB = makeDeterministicBytes(2, 2048);
    const fpA = computeFastMediaFingerprint(bytesA);
    const fpB = computeFastMediaFingerprint(bytesB);
    expect(fpA).not.toBe(fpB);

    const existing: Record<string, string> = {
      '01_PLATES/CHARACTERS/CH_Freddie_Summer_DAY_Master.png': fpA,
    };

    const sameReuse = resolveNonDestructiveVersionedRelPath(
      '01_PLATES/CHARACTERS/CH_Freddie_Summer_DAY_Master.png',
      fpA,
      existing,
      'version',
    );
    expect(sameReuse.action).toBe('reused_idempotent');
    expect(sameReuse.relPath).toBe('01_PLATES/CHARACTERS/CH_Freddie_Summer_DAY_Master.png');

    const diffVersion = resolveNonDestructiveVersionedRelPath(
      '01_PLATES/CHARACTERS/CH_Freddie_Summer_DAY_Master.png',
      fpB,
      existing,
      'version',
    );
    expect(diffVersion.action).toBe('versioned_non_destructive');
    expect(diffVersion.relPath).toBe('01_PLATES/CHARACTERS/CH_Freddie_Summer_DAY_Master_v02.png');

    const existingTakes: Record<string, string> = {
      '03_OCF_DAILIES/SC001/SC001_SH01_T01.m4v': fpA,
    };
    const nextTake = resolveNonDestructiveVersionedRelPath(
      '03_OCF_DAILIES/SC001/SC001_SH01_T01.m4v',
      fpB,
      existingTakes,
      'take',
    );
    expect(nextTake.action).toBe('versioned_non_destructive');
    expect(nextTake.relPath).toBe('03_OCF_DAILIES/SC001/SC001_SH01_T02.m4v');
  });

  it('auto-renames Character PNG + Bible PDF and stops cleanly at scripted wardrobe/era transitions unless override toggled', () => {
    const project = buildDefaultGoldStandardProjectPack();
    const pngBytes = encodeMinimalPlaceholderPngBytes(64, 36);
    const pdfBytes = new TextEncoder().encode('%PDF-1.4 Freddie Character Reference Bible');

    const resultDefault = processHollywoodAssetBatch({
      project,
      files: [
        {
          originalName: 'Freddie_Flores_Watchless_Summer_DAY_Sheet.png',
          bytes: pngBytes,
          width: 3840,
          height: 2160,
        },
        {
          originalName: 'Freddie_Flores_Character_Sheet_Bible.pdf',
          bytes: pdfBytes,
        },
      ],
      context: {
        targetKind: 'character',
        sceneNumber: 1,
        characterName: 'Freddie Flores',
      },
    });

    const charPlate = resultDefault.items.find((i) => i.lane === 'character_plate');
    const charPdf = resultDefault.items.find((i) => i.lane === 'character_bible_pdf');
    expect(charPlate).toBeDefined();
    expect(charPlate!.canonicalRelPath).toMatch(
      /^01_PLATES\/CHARACTERS\/CH_.*_(?:DAY|DUSK|NIGHT)_Master\.png$/,
    );
    expect(charPlate!.propagatedSceneNumbers.length).toBeGreaterThan(0);
    // Scripted wardrobe/era boundary: SC001–SC027 (Act I pre-crash) must stop before SC028+ unless override enabled
    expect(charPlate!.propagatedSceneNumbers.every((sc) => sc <= 27)).toBe(true);

    expect(charPdf).toBeDefined();
    expect(charPdf!.canonicalRelPath).toMatch(
      /^00_PROJECT\/REFERENCE_BIBLE_PDFS\/CHARACTERS\/.*_Character_Reference_Sheets\.pdf$/,
    );

    const resultOverride = processHollywoodAssetBatch({
      project,
      files: [
        {
          originalName: 'Freddie_Flores_Watchless_Summer_DAY_Sheet.png',
          bytes: makeDeterministicBytes(42, 512),
          width: 3840,
          height: 2160,
        },
      ],
      context: {
        targetKind: 'character',
        sceneNumber: 1,
        characterName: 'Freddie Flores',
        allowCrossWardrobeOverride: true,
      },
    });
    const overridePlate = resultOverride.items[0]!;
    expect(overridePlate.propagatedSceneNumbers.some((sc) => sc >= 28)).toBe(true);
  });

  it('auto-renames Stage/Scene PNG into compound subfolder and propagates Slot 1 + 3D Stage wall textures across all shared subSetId scenes', () => {
    const project = buildDefaultGoldStandardProjectPack();
    const sc1SubSet = resolveSceneSubSetForScene(1, project.scenes[0]);
    const sharedDayScenes = getScenesSharingSubSetAndClock(
      sc1SubSet.subSetId,
      'DAY',
      project.scenes,
    );
    expect(sharedDayScenes.length).toBeGreaterThan(0);

    const result = processHollywoodAssetBatch({
      project,
      files: [
        {
          originalName: `${sc1SubSet.subSetId}_DAY_Room_Master.png`,
          bytes: encodeMinimalPlaceholderPngBytes(64, 36),
          width: 3840,
          height: 2160,
        },
        {
          originalName: 'Flores_House_4Wall_Stage_Blueprint.pdf',
          bytes: new TextEncoder().encode('%PDF-1.4 Stage 4Wall Blueprint'),
        },
      ],
      context: {
        targetKind: 'scene',
        sceneNumber: 1,
        subSetId: sc1SubSet.subSetId,
      },
    });

    const stagePlate = result.items.find((i) => i.lane === 'stage_scene_plate');
    expect(stagePlate).toBeDefined();
    expect(stagePlate!.canonicalRelPath).toBe(
      `01_PLATES/SCENES/${sc1SubSet.compoundFolder}/LOC_${sc1SubSet.subSetId}_DAY_Master.png`,
    );

    // Verify Slot 1 propagation across shared scenes + 3D Stage wall texture map propagation
    for (const scNum of stagePlate!.propagatedSceneNumbers) {
      const slot1 = result.updatedProject.sceneManualSlotLinksByScene?.[scNum]?.[1];
      expect(slot1).toBeDefined();
    }
    const stageLayout = result.updatedProject.stageLocationsByKey?.[sc1SubSet.locationKey];
    expect(stageLayout?.linkedSubSetId).toBe(sc1SubSet.subSetId);
    expect(stageLayout?.wallPlateRelPathsByClock?.DAY).toBe(stagePlate!.canonicalRelPath);

    const stagePdf = result.items.find((i) => i.lane === 'stage_blueprint_pdf');
    expect(stagePdf).toBeDefined();
    expect(stagePdf!.canonicalRelPath).toMatch(
      /^00_PROJECT\/REFERENCE_BIBLE_PDFS\/STAGES_AND_SCENES\/STAGE_\d{2}_.*_Day_And_Night_4Wall_Blueprint\.pdf$/,
    );
  });

  it('upgrades Per-Shot StageRef.png to approved_2d_keyframe without wiping 3D coords and syncs BOTH ends of TB_01 bridge', () => {
    const base = buildDefaultGoldStandardProjectPack();
    // Seed existing 3D coordinates on SC001_SH12 (departure end of TB_01 -> SC001_SH13)
    const seededProject = {
      ...base,
      lockedStageShotsByShotId: {
        ...(base.lockedStageShotsByShotId ?? {}),
        SC001_SH12: {
          shotId: 'SC001_SH12',
          sceneNumber: 1,
          shotNumber: 12,
          stageFrameTier: 'threejs_3d_blockout' as const,
          flowInputMode: 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' as const,
          activeZoneKey: 'fh_bedroom',
          camera: {
            focalMm: 35 as const,
            markA: {
              pos: [2.5, 1.55, 4.1] as [number, number, number],
              target: [0, 1.4, 0] as [number, number, number],
            },
            markB: {
              pos: [2.2, 1.55, 3.6] as [number, number, number],
              target: [0, 1.4, 0] as [number, number, number],
            },
            cutawayEnabled: true,
            noCutInClampEnabled: true,
          },
          actors: [
            {
              actorId: 'irene',
              catalogItemId: 'char_irene',
              displayName: 'Irene Flores',
              handle: '@Irene' as const,
              kind: 'human' as const,
              zoneKey: 'fh_bedroom',
              markA: { x: 0.4, y: 0, z: 0.2, yawDeg: 18, pose: 'standing' },
              markB: { x: 0.6, y: 0, z: 0.4, yawDeg: 22, pose: 'walking' },
              heightM: 1.65,
              tintHex: '#60a5fa',
            },
          ],
          stageProps: [],
          flowVoiceCarryoverHandles: [],
          startStageRefRelPath: '02_STAGE_REFS/SC001/SC001_SH12_StageRef.png',
          plainStagingOverrideLine: 'Irene steps across the bedroom threshold.',
          nanoBananaKeyframePrompt: 'Wide shot inside bedroom.',
          lockedAtIso: '2026-01-01T00:00:00.000Z',
        },
      },
    };

    const result = processHollywoodAssetBatch({
      project: seededProject,
      files: [
        {
          originalName: 'SC001_SH12_StageRef.png',
          bytes: encodeMinimalPlaceholderPngBytes(64, 36),
          width: 3840,
          height: 2160,
        },
        {
          originalName: 'SC001_SH12_EndStageRef.png',
          bytes: makeDeterministicBytes(77, 512),
          width: 3840,
          height: 2160,
        },
      ],
      context: {
        targetKind: 'shot',
        sceneNumber: 1,
        shotId: 'SC001_SH12',
        shotNumber: 12,
      },
    });

    const startRefItem = result.items[0]!;
    const endRefItem = result.items[1]!;
    expect(startRefItem.lane).toBe('shot_stage_ref');
    expect(startRefItem.canonicalRelPath).toBe('02_STAGE_REFS/SC001/SC001_SH12_StageRef.png');
    expect(endRefItem.canonicalRelPath).toBe('02_STAGE_REFS/SC001/SC001_SH12_EndStageRef.png');
    expect(endRefItem.bridgedShotIds).toContain('SC001_SH13');

    const updatedDep = result.updatedProject.lockedStageShotsByShotId?.SC001_SH12;
    expect(updatedDep?.stageFrameTier).toBe('approved_2d_keyframe');
    // Existing 3D coordinates MUST be preserved intact!
    expect(updatedDep?.camera.markA.pos).toEqual([2.5, 1.55, 4.1]);
    expect(updatedDep?.actors[0]?.markA.x).toBe(0.4);
    expect(updatedDep?.actors[0]?.markA.z).toBe(0.2);

    const syncedArrival = result.updatedProject.lockedStageShotsByShotId?.SC001_SH13;
    expect(syncedArrival).toBeDefined();
    expect(syncedArrival?.stageFrameTier).toBe('approved_2d_keyframe');
    expect(syncedArrival?.startStageRefRelPath).toBe('02_STAGE_REFS/SC001/SC001_SH12_EndStageRef.png');
    expect(syncedArrival?.transitionBridge?.bridgeId).toBe('TB_01');
  });

  it('queues Google Flow .m4v dailies in _AME_WATCH_INBOX and promotes ProRes 422 LT .mov across Scene, Act Reel & Feature XML/OTIO with zero frame slip', () => {
    const project = buildDefaultGoldStandardProjectPack();
    const m4vBytes = makeDeterministicBytes(10, 4096);
    const proResBytes = makeDeterministicBytes(20, 8192);
    const musicBytes = makeDeterministicBytes(30, 4096);
    const sceneCutBytes = makeDeterministicBytes(40, 4096);
    const actReelBytes = makeDeterministicBytes(50, 4096);
    const featureLockBytes = makeDeterministicBytes(60, 4096);

    // Step 1: Drop Google Flow .m4v daily on SC001_SH01
    const step1 = processHollywoodAssetBatch({
      project,
      files: [
        {
          originalName: 'flow_render_raw_take.m4v',
          bytes: m4vBytes,
          durationSec: 4.0,
          width: 3840,
          height: 2160,
        },
      ],
      context: {
        targetKind: 'shot',
        sceneNumber: 1,
        shotId: 'SC001_SH01',
        shotNumber: 1,
      },
    });

    const dailyItem = step1.items[0]!;
    expect(dailyItem.lane).toBe('flow_daily_ocf');
    expect(dailyItem.canonicalRelPath).toBe('03_OCF_DAILIES/SC001/SC001_SH01_T01.m4v');
    expect(dailyItem.ameWatchInboxRelPath).toBe(
      '05_EDITORIAL_MEZZANINE/_AME_WATCH_INBOX/SC001_SH01_T01.m4v',
    );
    expect(step1.diskWrites.some((w) => w.canonicalRelPath === dailyItem.ameWatchInboxRelPath)).toBe(
      true,
    );

    const sc1Package = compileSceneFlowPackage(1, {
      customScene: step1.updatedProject.scenes[0],
      linkedPlatesById: step1.updatedProject.linkedPlatesById,
      sceneManualSlotLinksByScene: step1.updatedProject.sceneManualSlotLinksByScene,
      lockedStageShotsByShotId: step1.updatedProject.lockedStageShotsByShotId,
    });
    const sc2Package = compileSceneFlowPackage(2, {
      customScene: step1.updatedProject.scenes[1],
      linkedPlatesById: step1.updatedProject.linkedPlatesById,
      sceneManualSlotLinksByScene: step1.updatedProject.sceneManualSlotLinksByScene,
      lockedStageShotsByShotId: step1.updatedProject.lockedStageShotsByShotId,
    });

    // Before AME ProRes drop: XML resolves SC001_SH01 to OCF_DAILY `.m4v`
    const mapsBefore = buildLedgerMediaMapsFromProject(step1.updatedProject);
    const sceneBefore = buildInterchangeProject(sc1Package, mapsBefore);
    const sh1Before = sceneBefore.clips.find((c) => c.shotId === 'SC001_SH01')!;
    expect(sh1Before.resolution.tier).toBe('OCF_DAILY');
    expect(sh1Before.resolution.fileName).toBe('SC001_SH01_T01.m4v');
    const preDurationFrames = sh1Before.recordDurationFrames;

    // Step 2: Drop AME ProRes 422 LT `.mov` + Music Score `.wav` + Scene Cut + Act I Reel + Feature Lock
    const step2 = processHollywoodAssetBatch({
      project: step1.updatedProject,
      files: [
        {
          originalName: 'SC001_SH01_T01_ProRes422LT.mov',
          bytes: proResBytes,
          durationSec: 4.0,
          width: 3840,
          height: 2160,
        },
        {
          originalName: 'MX_01_Santa_Amelia_Morning.wav',
          bytes: musicBytes,
          durationSec: 32.0,
        },
        {
          originalName: 'SC001_SceneCut.mov',
          bytes: sceneCutBytes,
        },
        {
          originalName: 'ACT_01_Assembly.mov',
          bytes: actReelBytes,
        },
        {
          originalName: 'THE_ME_INSIDE_OF_ME_FULL_FEATURE_Lock.mov',
          bytes: featureLockBytes,
        },
      ],
      context: {
        targetKind: 'disk_tree',
        sceneNumber: 1,
      },
    });

    const mezItem = step2.items.find((i) => i.lane === 'ame_prores_mezzanine');
    expect(mezItem?.canonicalRelPath).toBe(
      '05_EDITORIAL_MEZZANINE/SC001/SC001_SH01_T01_ProRes422LT.mov',
    );
    const mxItem = step2.items.find((i) => i.lane === 'post_music_score_wav');
    expect(mxItem?.canonicalRelPath).toBe(
      '04_POST_AUDIO/MUSIC_SCORE/MX_01_Santa_Amelia_Morning.wav',
    );
    const scCutItem = step2.items.find((i) => i.lane === 'scene_cut_mov');
    expect(scCutItem?.canonicalRelPath).toBe(
      '06_EDITORIAL_CUTS/01_SCENE_CUTS/SC001/SC001_SceneCut_v01.mov',
    );
    const actItem = step2.items.find((i) => i.lane === 'act_reel_mov');
    expect(actItem?.canonicalRelPath).toBe(
      '06_EDITORIAL_CUTS/02_ACT_REELS/ACT_01_SC001-SC027/THE_ME_INSIDE_OF_ME_ACT_01_Cut_v01.mov',
    );
    const lockItem = step2.items.find((i) => i.lane === 'feature_lock_mov');
    expect(lockItem?.canonicalRelPath).toBe(
      '06_EDITORIAL_CUTS/03_FEATURE_PICTURE_LOCK/THE_ME_INSIDE_OF_ME_FULL_FEATURE_Lock_v01.mov',
    );

    // Readiness metrics updated cleanly
    const readiness = computeProjectEditorialReadiness(step2.updatedProject);
    expect(readiness.totalShotsWithDailies).toBe(1);
    expect(readiness.totalShotsWithMezzanine).toBe(1);
    expect(readiness.totalShotsQueuedAme).toBe(0);
    expect(readiness.scenesWithCutMov).toBe(1);
    expect(readiness.acts.filter((a) => a.latestActReelVersion > 0).length).toBe(1);
    expect(readiness.latestFeatureLockVersion).toBe(1);

    // After AME ProRes drop: Scene, Act Reel, and Full Feature XML/OTIO promote SC001_SH01 with 0 frame slip!
    const mapsAfter = buildLedgerMediaMapsFromProject(step2.updatedProject);
    const actReelInterchange = buildMultiSceneInterchangeProject([sc1Package, sc2Package], {
      ...mapsAfter,
      scopeCode: 'ACT_01_SC001-SC027',
    });
    const sh1After = actReelInterchange.clips.find((c) => c.shotId === 'SC001_SH01')!;
    expect(sh1After.resolution.tier).toBe('MEZZANINE');
    expect(sh1After.resolution.fileName).toBe('SC001_SH01_T01_ProRes422LT.mov');
    expect(sh1After.recordDurationFrames).toBe(preDurationFrames);
    expect(sh1After.recordStartFrame).toBe(0);

    const xmeml = serializeFcp7Xmeml(actReelInterchange);
    expect(xmeml).toContain('05_EDITORIAL_MEZZANINE/SC001/SC001_SH01_T01_ProRes422LT.mov');
    expect(xmeml).toContain('04_POST_AUDIO/MUSIC_SCORE/MX_01_Santa_Amelia_Morning.wav');

    const otio = serializeOtioJson(actReelInterchange);
    expect(otio).toContain('../../05_EDITORIAL_MEZZANINE/SC001/SC001_SH01_T01_ProRes422LT.mov');
    expect(otio).toContain('../../04_POST_AUDIO/MUSIC_SCORE/MX_01_Santa_Amelia_Morning.wav');

    // CRITICAL INVARIANT: `04_POST_AUDIO` music score cues NEVER leak into Google Flow prompts!
    const recompiledSc1 = compileSceneFlowPackage(1, {
      customScene: step2.updatedProject.scenes[0],
      linkedPlatesById: step2.updatedProject.linkedPlatesById,
      sceneManualSlotLinksByScene: step2.updatedProject.sceneManualSlotLinksByScene,
      lockedStageShotsByShotId: step2.updatedProject.lockedStageShotsByShotId,
    });
    for (const shot of recompiledSc1.shots) {
      expect(shot.plainDirectionPrompt).not.toContain('MX_01');
      expect(shot.plainDirectionPrompt).not.toContain('04_POST_AUDIO');
    }
    const safetyAudit = auditCompiledSceneRenderSafety(recompiledSc1);
    expect(safetyAudit.violations.length).toBe(0);
    expect(safetyAudit.hasBlockers).toBe(false);
  });

  it('pre-hydrates full-res 4K Master PNG via 6-slot LRU and never attaches 320x180 WebP proxies on outbound Google Flow drag', async () => {
    clearPrehydratedOutboundCache();
    const adapter = getDefaultStudioMediaSourceAdapter();
    adapter.releaseResolved();

    const relPaths = Array.from(
      { length: 7 },
      (_, idx) => `01_PLATES/CHARACTERS/CH_Test_${idx + 1}_DAY_Master.png`,
    );
    await adapter.writeProjectRelativeFiles(
      null,
      relPaths.map((relPath, idx) => ({
        relPath,
        content: makeDeterministicBytes(100 + idx, 512),
      })),
    );

    await prehydrateShotPlatesForOutboundDrag(null, relPaths.slice(0, 6));
    expect(adapter.getCachedUrlCount()).toBe(6);

    const firstRel = relPaths[0]!;
    const hydrated = getPrehydratedOutboundPlate(firstRel);
    expect(hydrated).not.toBeNull();
    expect(hydrated!.objectUrl.startsWith('blob:')).toBe(true);
    expect(hydrated!.objectUrl.startsWith('data:image/webp')).toBe(false);

    // Attach to synthetic drag event
    const dataMap = new Map<string, string>();
    const fakeDataTransfer = {
      effectAllowed: 'none',
      setData: (type: string, value: string) => {
        dataMap.set(type, value);
      },
      items: {
        add: () => undefined,
      },
    } as unknown as DataTransfer;

    const dragResult = attachOutbound4kPlateToDragEvent(
      { dataTransfer: fakeDataTransfer },
      {
        canonicalRelPath: firstRel,
        canonicalFilename: 'CH_Test_1_DAY_Master.png',
        compiledFlowPromptToCopy: 'Wide shot of Freddie standing in sunlit kitchen.',
      },
    );

    expect(dragResult.attachedFullResUrl).toBe(hydrated!.objectUrl);
    expect(dragResult.copiedPrompt).toBe(true);
    expect(dataMap.get('DownloadURL')).toBe(
      `image/png:CH_Test_1_DAY_Master.png:${hydrated!.objectUrl}`,
    );
    expect(dataMap.get('DownloadURL')).not.toContain('data:image/webp');

    // Resolving a 7th asset evicts the oldest URL from the 6-slot LRU cache
    await prehydrateShotPlatesForOutboundDrag(null, [relPaths[6]!]);
    expect(adapter.getCachedUrlCount()).toBe(6);
    expect(getPrehydratedOutboundPlate(relPaths[6]!)).not.toBeNull();
  });
});
