// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  CANONICAL_135_SCENE_THRESHOLD_BRIDGES,
  auditPureVideoAndDryDialogueDiscipline,
  buildPureAudioLineForShot,
  buildSceneFrameBakeZipPacket,
  classifyShotFlowVideoInputMode,
  compileArtCraftShotProductionSpec,
  compileDryDialogueBoothStemPlan,
  planEightViewTurnaroundOrbit,
  planFlowCreditSafeBatchSchedule,
  planOnModelTrue4kMastering,
  resolveSpeakingCharacterVoiceCarryover,
  routeMediaManagerExtractedEntries,
  stripForbiddenAudioMusicAndSfxLexicon,
  validateTwoShotNaturalTransitionBridge,
} from './craftStageProductionEngine';
import { encodeMinimalPlaceholderPngBytes } from '../craftNaming';
import { compileProjectSceneFlowPackage } from '../googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../projectOnboarder';
import { auditCompiledSceneRenderSafety } from '../../services/renderSafetyAuditor';
import { readZipEntries } from '../../utils/zipReader';

describe('Carbon v2.3.0 Stage-to-4K Production Engine & Two Ironclad Filmmaker Program Rules', () => {
  it('validates all 48 canonical 135-scene two-shot natural doorway/threshold transition bridges (96 cuts) and rejects single-shot multi-beat attempts', () => {
    expect(CANONICAL_135_SCENE_THRESHOLD_BRIDGES).toHaveLength(48);

    const seenDepartureIds = new Set<string>();
    const seenArrivalIds = new Set<string>();
    for (const bridge of CANONICAL_135_SCENE_THRESHOLD_BRIDGES) {
      const check = validateTwoShotNaturalTransitionBridge(bridge);
      expect(check.valid).toBe(true);
      expect(check.reasons).toHaveLength(0);
      expect(bridge.departureShotId).not.toBe(bridge.arrivalShotId);
      expect(seenDepartureIds.has(bridge.departureShotId)).toBe(false);
      seenDepartureIds.add(bridge.departureShotId);
      seenArrivalIds.add(bridge.arrivalShotId);
    }
    expect(seenDepartureIds.size).toBe(48);

    // Normal shots default strictly to FRAMES_SINGLE_SHOT_LOCK
    const normalShot = classifyShotFlowVideoInputMode({
      shotId: 'SC001_SH05',
      useCanonicalBibleRegistry: true,
    });
    expect(normalShot.flowInputMode).toBe('FRAMES_SINGLE_SHOT_LOCK');
    expect(normalShot.blockedSingleShotMultiBeatAttempt).toBe(false);

    // Canonical TB_01 (SC001_SH12 -> SC001_SH13) & TB_02 (SC001_SH14 -> SC001_SH15) promote cleanly
    const tb01 = classifyShotFlowVideoInputMode({
      shotId: 'SC001_SH12',
      useCanonicalBibleRegistry: true,
    });
    expect(tb01.flowInputMode).toBe('FRAMES_TWO_SHOT_TRANSITION_BRIDGE');
    expect(tb01.validatedBridge?.arrivalShotId).toBe('SC001_SH13');

    // Unauthorized same-shot or same-zone multi-beat attempt is blocked and locked back to FRAMES_SINGLE_SHOT_LOCK
    const illegalMultiBeat = classifyShotFlowVideoInputMode({
      shotId: 'SC001_SH06',
      candidateBridge: {
        departureShotId: 'SC001_SH06',
        arrivalShotId: 'SC001_SH06',
        departureSceneNumber: 1,
        departureShotNumber: 6,
        arrivalSceneNumber: 1,
        arrivalShotNumber: 6,
        departureLocationZoneKey: 'fh_freddie_bedroom',
        arrivalLocationZoneKey: 'fh_freddie_bedroom',
        naturalThresholdPortalLabel: 'Same desk',
        departureStageRefRelPath: '02_STAGE_REFS/SC001/SC001_SH06_StageRef.png',
        arrivalStageRefRelPath: '02_STAGE_REFS/SC001/SC001_SH06_StageRef.png',
        departureActionBeat: 'Action A',
        arrivalActionBeat: 'Action B',
      },
      useCanonicalBibleRegistry: true,
    });
    expect(illegalMultiBeat.flowInputMode).toBe('FRAMES_SINGLE_SHOT_LOCK');
    expect(illegalMultiBeat.blockedSingleShotMultiBeatAttempt).toBe(true);
  });

  it('enforces Hard Rule 1 (PURE_VIDEO_AND_DRY_DIALOGUE_ONLY) across onscreen dialogue, silent, V.O., O.S., and renderSafetyAuditor', () => {
    const onscreenAudio = buildPureAudioLineForShot({
      deliveryType: 'onscreen',
      speakerWithOptionalHandle: 'Jose Flores',
      quoteFreeSpokenWords: '"Check the oil before we load the trunk."',
    });
    expect(onscreenAudio).toContain('Dry isolated dialogue voice track only');
    expect(onscreenAudio).toContain('zero sound effects and zero ambient foley');
    expect(onscreenAudio).toContain('no background music');
    expect(onscreenAudio).not.toContain('"');

    const silentVoAudio = buildPureAudioLineForShot({
      deliveryType: 'voiceover_vo',
      speakerWithOptionalHandle: 'Freddie',
      quoteFreeSpokenWords: 'I still remember that morning.',
      voFlowMode: 'nle_track',
    });
    expect(silentVoAudio).toContain('Pure silent video output only, silent closed lips');
    expect(silentVoAudio).toContain('zero sound effects, zero ambient foley, no background music');

    const badAudit = auditPureVideoAndDryDialogueDiscipline({
      promptText:
        'Medium shot in kitchen. AUDIO: Diegetic foley of coffee mug clinking, room tone hum, and warm acoustic guitar music.',
    });
    expect(badAudit.passed).toBe(false);
    expect(badAudit.violations.length).toBeGreaterThan(0);

    const scrubbed = stripForbiddenAudioMusicAndSfxLexicon(
      'Freddie sketches quietly with ambient room tone, diegetic foley footsteps, and orchestral background score.',
    );
    expect(scrubbed).not.toMatch(/room tone|diegetic foley|orchestral|background score/i);

    const vocalAudio = buildPureAudioLineForShot({
      deliveryType: 'vocal_nonverbal',
      speakerWithOptionalHandle: '12-year-old young female girl Lorene (@Lorene_01)',
      quoteFreeSpokenWords: 'Vrrrrmmm... neeeooow!',
      vocalDescriptor: 'playful airplane mouth sound',
      hasVisibleHumans: true,
    });
    expect(vocalAudio).toContain('Clean dry solo human voice of 12-year-old young female girl Lorene');
    expect(vocalAudio).toContain('Zero synthetic sound effects, zero other voices, and no background music');
    expect(
      auditPureVideoAndDryDialogueDiscipline({
        promptText: `Medium close-up.\n${vocalAudio}`,
      }).passed,
    ).toBe(true);

    // Full SC001 compiled package passes all 15 renderSafetyAuditor rules with 0 blockers
    const pack = buildDefaultGoldStandardProjectPack();
    const sc001 = compileProjectSceneFlowPackage(pack, 1, {
      flowMode: 'OMNI_FLASH_15S_720P',
    });
    const safety = auditCompiledSceneRenderSafety(sc001, { isGoldStandard: true });
    expect(safety.ruleBreakdown).toHaveLength(15);
    expect(
      safety.ruleBreakdown.find((r) => r.ruleId === 'PURE_VIDEO_AND_DRY_DIALOGUE_ONLY')?.passed,
    ).toBe(true);
    expect(
      safety.ruleBreakdown.find((r) => r.ruleId === 'EXPLICIT_GENDER_AGE_IDENTITY')?.passed,
    ).toBe(true);
    expect(
      safety.ruleBreakdown.find((r) => r.ruleId === 'ANTI_GHOST_ZERO_PERSON_HYGIENE')?.passed,
    ).toBe(true);
    expect(
      safety.ruleBreakdown.find((r) => r.ruleId === 'EXACT_POPULATION_LOCK')?.passed,
    ).toBe(true);
    expect(
      safety.ruleBreakdown.find((r) => r.ruleId === 'DYNAMIC_CUT_MATCHED_DURATION')?.passed,
    ).toBe(true);
    expect(
      safety.ruleBreakdown.find((r) => r.ruleId === 'TRUNCATED_UI_LABEL_LEAK')?.passed,
    ).toBe(true);
    expect(
      safety.ruleBreakdown.find((r) => r.ruleId === 'DANGLING_FRAGMENT_TRUNCATION')?.passed,
    ).toBe(true);
    expect(
      safety.ruleBreakdown.find((r) => r.ruleId === 'CONTINUITY_STATE_LOCK')?.passed,
    ).toBe(true);
    expect(safety.violations.filter((v) => v.severity === 'blocker')).toHaveLength(0);
  });

  it('carries over speaking @Character voice-locked handles on onscreen dialogue cuts while keeping silent / V.O. / O.S. cuts Frame-0 pure', () => {
    const speakingCarry = resolveSpeakingCharacterVoiceCarryover({
      deliveryType: 'onscreen',
      speakerName: 'Freddie Flores',
      spokenText: 'Keep the horizon level and quiet.',
      candidateCharacterHandles: ['@Freddie_1985_Suit'],
      flowVoiceLocksByGroup: {
        FREDDIE: {
          voiceGroupId: 'FREDDIE',
          characterDisplayName: 'Freddie Flores',
          flowUiAssignedVoiceName: 'Flow Young Tenor B',
          primaryVoiceLockedHandle: '@Freddie_1981_Barrio',
          linkedHandles: ['@Freddie_1981_Barrio', '@Freddie_1985_Suit'],
          updatedAtIso: '2026-12-11T00:00:00.000Z',
        },
      },
    });
    expect(speakingCarry.voiceLockedHandles).toContain('@Freddie_1981_Barrio');
    expect(speakingCarry.primaryAssignedVoiceName).toBe('Flow Young Tenor B');

    const silentCarry = resolveSpeakingCharacterVoiceCarryover({
      deliveryType: 'silent',
      speakerName: null,
      candidateCharacterHandles: ['@Freddie_1981_Barrio'],
    });
    expect(silentCarry.voiceLockedHandles).toHaveLength(0);

    const spec = compileArtCraftShotProductionSpec({
      shotId: 'SC001_SH05',
      sceneNumber: 1,
      shotNumber: 5,
      stageFrameTier: 'approved_2d_keyframe',
      durationSeconds: 4,
      focalMm: 35,
      cameraMoveClause: '35mm locked medium',
      singleBeatActionClause: 'Watchless Freddie sketches at his wooden desk.',
      involvesFreddie: true,
      deliveryType: 'silent',
      useCanonicalBibleRegistry: true,
    });
    expect(spec.flowInputMode).toBe('FRAMES_SINGLE_SHOT_LOCK');
    expect(spec.compiledMotionOnlyFlowPrompt).toContain('bare wrists');
    expect(spec.compiledMotionOnlyFlowPrompt).toContain('Pure silent video output only');
  });

  it('builds Frame-0 .zip round-trip packets, routes returned StageRefs/plates, schedules Free-Tier vs Studio-Pro batches, and plans dry vocal stems + 73-frame 8-view turnarounds + 1x2 True-4K feathering', async () => {
    const zipPacket = buildSceneFrameBakeZipPacket({
      projectTitle: 'The Me Inside of Me',
      sceneNumber: 1,
      sceneTitle: 'INT. FLORES HOUSE - MORNING',
      shots: [
        {
          shotId: 'SC001_SH01',
          sceneNumber: 1,
          shotNumber: 1,
          flowInputMode: 'FRAMES_SINGLE_SHOT_LOCK',
          keyframeBakePrompt: 'Paint SC001_SH01 sunlit porch.',
        },
      ],
    });
    expect(zipPacket.zipFilename).toContain('SC001');
    const extracted = await readZipEntries(zipPacket.zipBytes);
    expect(extracted.entries.some((e) => e.path.endsWith('.md'))).toBe(true);

    // Media manager return routing
    const fakePng = encodeMinimalPlaceholderPngBytes(64, 36);
    const routed = routeMediaManagerExtractedEntries([
      { path: 'approved/SC001_SH01_StageRef.png', bytes: fakePng },
      { path: 'approved/SC001_SH12_EndStageRef.png', bytes: fakePng },
      { path: 'plates/Freddie_Master_16x9.png', bytes: fakePng },
      { path: 'SC001_FrameBake_Manifest.json', bytes: new Uint8Array([123, 125]) },
    ]);
    expect(routed.stageFrames).toHaveLength(2);
    expect(routed.stageFrames[0]?.canonicalRelPath).toBe(
      '02_STAGE_REFS/SC001/SC001_SH01_StageRef.png',
    );
    expect(routed.stageFrames[1]?.variant).toBe('end');
    expect(routed.masterPlates).toHaveLength(1);
    expect(routed.skippedManifestPaths).toHaveLength(1);

    // Credit-safe batch waves
    const freePlan = planFlowCreditSafeBatchSchedule({
      tier: 'free_omni_flash',
      shots: [
        { shotId: 'SC001_SH01', flowInputMode: 'FRAMES_SINGLE_SHOT_LOCK', durationSeconds: 8 },
        { shotId: 'SC001_SH02', flowInputMode: 'FRAMES_SINGLE_SHOT_LOCK', durationSeconds: 4 },
        {
          shotId: 'SC001_SH12',
          flowInputMode: 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE',
          durationSeconds: 4,
        },
        { shotId: 'SC001_SH14', flowInputMode: 'FRAMES_SINGLE_SHOT_LOCK', durationSeconds: 4 },
      ],
    });
    expect(freePlan.batchSize).toBe(2);
    expect(freePlan.bridgedTwoShotCount).toBe(1);
    expect(freePlan.singleShotFrame0Count).toBe(3);
    expect(freePlan.waves).toHaveLength(2);
    expect(freePlan.waves[0]?.recommendedClipDurationSec).toBe(4);

    // Dry Dialogue Booth Stem (7f / 300ms pre-roll, 0 music/SFX)
    const stem = compileDryDialogueBoothStemPlan({
      shotId: 'SC001_SH04',
      sceneNumber: 1,
      shotNumber: 4,
      durationSeconds: 4,
      speakerDisplayName: 'Irene Flores',
      quoteFreeTranscript: 'Keep your passport inside the envelope.',
      assignedFlowVoiceName: 'Flow Warm Alto A',
    });
    expect(stem.preRollFrames).toBe(7);
    expect(stem.preRollTimecodeMs).toBe(300);
    expect(stem.canonicalWavRelPath).toBe('03_OCF_DAILIES/SC001/SC001_SH04_VO_DryBooth.wav');
    expect(stem.boothDirectionLine).toContain('0 SFX, 0 music');

    // 73-frame 8-view turnaround orbit (8 stops every 45° / 9 frames)
    const orbit = planEightViewTurnaroundOrbit({
      subjectName: 'Freddie Flores',
      category: 'character',
      look: '1981 Barrio',
    });
    expect(orbit.totalOrbitFrames).toBe(73);
    expect(orbit.cardinalStops).toHaveLength(8);
    expect(orbit.cardinalStops.map((s) => s.azimuthDeg)).toEqual([
      0, 45, 90, 135, 180, 225, 270, 315,
    ]);
    expect(orbit.backgroundHex).toBe('#FAF5E8');

    // On-model 1x2 True-4K (3840x2160) linear-feather mastering plan
    const plan4k = planOnModelTrue4kMastering({
      shotId: 'SC001_SH01',
      sceneNumber: 1,
      shotNumber: 1,
      takeNumber: 1,
    });
    expect(plan4k.targetWidth).toBe(3840);
    expect(plan4k.targetHeight).toBe(2160);
    expect(plan4k.tileGrid).toBe('1x2');
    expect(plan4k.tileRenderWidth).toBe(2688);
    expect(plan4k.tileRenderHeight).toBe(1536);
    expect(plan4k.centerFeatherOverlapPx).toBe(768);
  });

  it('verifies craft-time 17k+5 (+16f anchor trim) frame budgets, temporal mastering windows, Clay-to-Ghibli still-plate spec, stage.* commands, weather preset aliases, and zero-404 unmounted autoload startup', async () => {
    const {
      CRAFT_STAGE_PRODUCTION_COMMANDS,
      buildCraftAiCoreShotRefinementRequest,
      buildCraftStageShotRelPaths,
      buildTurnaroundSheetRelPath,
      compileLocationWorldContinuityBlock,
      compileReusableStyleBlock,
      compileStillPlateProductionSpec,
      computePkzipCrc32,
      formatSecondsAsMmSs,
      frames24ToSmpteTimecode,
      planAnchoredTakeFrameBudget,
      planTemporalChunkWindows24,
      sanitizeQuoteFreeAudioLineText,
    } = await import('./craftStageProductionEngine');
    const { searchStageCatalog } = await import('./stageCatalogAndSearch');
    const { resolveAnimeWeatherPreset } = await import('../animeenv/weatherAndClusterEngine');
    const { tryLoadAutoloadWorkspaceJson } = await import('../saveSlotStore');

    // 17k + 5 integer 24fps frame budget + 16f pinned-start head-settle compensation
    const unpinnedBudget = planAnchoredTakeFrameBudget({ editorialFrames24: 96 }, false);
    expect(unpinnedBudget.startAnchorHeadTrimFrames24).toBe(0);
    expect(unpinnedBudget.quantizedGenerationFrames24 % 17).toBe(5);
    expect(unpinnedBudget.deliveredNetFrames24).toBeGreaterThanOrEqual(96);

    const pinnedBudget = planAnchoredTakeFrameBudget({ editorialFrames24: 96 }, true);
    expect(pinnedBudget.startAnchorHeadTrimFrames24).toBe(16);
    expect(pinnedBudget.quantizedGenerationFrames24 % 17).toBe(5);
    expect(pinnedBudget.deliveredNetFrames24).toBe(
      pinnedBudget.quantizedGenerationFrames24 - 16,
    );
    expect(pinnedBudget.deliveredNetFrames24).toBeGreaterThanOrEqual(96);

    // 68-frame / 17-frame overlap temporal mastering windows
    const windows = planTemporalChunkWindows24({
      totalFrames24: 136,
      chunkFrames24: 68,
      overlapFrames24: 17,
    });
    expect(windows.length).toBe(3);
    expect(windows[0]?.overlapWithPreviousFrames24).toBe(0);
    expect(windows[1]?.overlapWithPreviousFrames24).toBe(17);
    expect(windows[1]?.incomingBlendWeights[0]).toBeLessThan(1);
    expect(windows[1]?.incomingBlendWeights[17]).toBe(1);

    // SMPTE 24fps timecode & paths
    expect(frames24ToSmpteTimecode(24 * 65 + 12)).toBe('00:01:05:12');
    expect(formatSecondsAsMmSs(125)).toBe('02:05');
    const shotPaths = buildCraftStageShotRelPaths(1, 14, 2);
    expect(shotPaths.startStageRefRelPath).toBe('02_STAGE_REFS/SC001/SC001_SH14_StageRef.png');
    expect(shotPaths.mezzanineTrue4kRelPath).toBe(
      '05_EDITORIAL_MEZZANINE/SC001/SC001_SH14_T02_4K.mp4',
    );
    expect(buildTurnaroundSheetRelPath('CHARACTERS', 'Freddie Flores', '1981 Barrio')).toContain(
      '01_PLATES/CHARACTERS/',
    );

    // Style & Clay-to-Ghibli still-plate compiler with zero music/SFX words
    const style = compileReusableStyleBlock('GHIBLI_1980S_2D_CEL_GOUACHE');
    const world = compileLocationWorldContinuityBlock({
      scene: {
        sceneNumber: 1,
        era: '1981',
        slugline: 'INT. FLORES HOUSE - MORNING',
        title: 'Flores Morning',
        locationKey: 'fh_kitchen',
        characterKeys: ['freddie'],
      },
      lightingClock: 'DAY',
      weather: { sunCol: [255, 240, 200], rain: 0 },
    });
    const stillSpec = compileStillPlateProductionSpec({
      mode: 'clay_3d_layout_to_painted_plate',
      styleBlock: style,
      worldBlock: world,
      instructionDetails: 'Sunlit Flores kitchen oak table and screen door.',
    });
    expect(stillSpec.targetWidth).toBe(3840);
    expect(stillSpec.targetHeight).toBe(2160);
    expect(stillSpec.compiledPrompt).toContain('People: OFF');

    expect(sanitizeQuoteFreeAudioLineText('"Keep moving forward!"')).toBe(
      'Keep moving forward',
    );
    expect(computePkzipCrc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);

    // 8 stage.* commands + craftAiCore request builder
    expect(CRAFT_STAGE_PRODUCTION_COMMANDS).toHaveLength(8);
    const aiReq = buildCraftAiCoreShotRefinementRequest({
      shotId: 'SC001_SH01',
      compiledMotionOnlyFlowPrompt: 'Locked 24mm wide shot of Freddie sketching.',
    });
    expect(aiReq.scopeKey).toBe('stage.shotDirection.SC001_SH01');
    expect(aiReq.systemInstruction).toContain('Strictly omit all music');

    // Multi-word fuzzy stage catalog (both object and positional forms) & weather preset alias
    expect(searchStageCatalog({ query: 'Freddy Flors', bucket: 'characters' })[0]?.handle).toBe(
      '@FreddieFlores',
    );
    expect(searchStageCatalog('Freddy Flors', 'characters')[0]?.handle).toBe('@FreddieFlores');
    expect(resolveAnimeWeatherPreset('sierra_alpine_frost').vector).toHaveLength(31);

    // Full scene stage production manifest compiler (40/40 Phase F exports)
    const { compileSceneStageProductionManifest } = await import('./craftStageProductionEngine');
    const sceneManifest = compileSceneStageProductionManifest({
      projectId: 'the-me-inside-of-me',
      scene: {
        sceneNumber: 1,
        era: '1981',
        slugline: 'INT. FLORES HOUSE - MORNING',
        title: 'Flores Morning',
        locationKey: 'fh_freddie_bedroom',
        characterKeys: ['freddie'],
      },
      lightingClock: 'DAY',
      shots: [
        {
          shotId: 'SC001_SH01',
          shotNumber: 1,
          durationSeconds: 6,
          singleBeatActionClause: 'Freddie sketches charcoal forearm lines at his wooden desk.',
          deliveryType: 'silent',
        },
        {
          shotId: 'SC001_SH15',
          shotNumber: 15,
          durationSeconds: 6,
          singleBeatActionClause: 'Lorene lifts Aviator Snoopy beside her twin bed.',
          deliveryType: 'onscreen',
          speakerName: 'Lorene Flores',
          quoteFreeSpokenWords: 'Just the pilot one Mama',
        },
      ],
    });
    expect(sceneManifest.schema).toBe('craft-stage-production-v2.3');
    expect(sceneManifest.sceneCode).toBe('SC001');
    expect(sceneManifest.shots).toHaveLength(2);
    expect(sceneManifest.shots[0]?.dialogueStemPlan).toBeNull();
    expect(sceneManifest.shots[1]?.dialogueStemPlan?.canonicalWavRelPath).toBe(
      '03_OCF_DAILIES/SC001/SC001_SH15_VO_DryBooth.wav',
    );
    expect(sceneManifest.shots[1]?.mastering4kPlan.targetWidth).toBe(3840);

    // Unmounted web startup returns null without issuing an HTTP fetch (Trap 12 zero-404 guard)
    const unmountedAutoload = await tryLoadAutoloadWorkspaceJson();
    expect(unmountedAutoload).toBeNull();
  });
});

