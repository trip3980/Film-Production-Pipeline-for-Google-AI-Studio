// SPDX-License-Identifier: Apache-2.0
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyManualPlateLinkWithScope,
  applyOneSwoopDirectorPatch,
  auditStudioProjectHeadless,
  autoHealProjectContinuityAndStage,
  buildShotConductorContextPacket,
  clearManualPlateLinkWithScope,
} from './oneSwoopAgentBus';
import {
  parseHeadlessCliArgs,
  resolveConfinedOutputPath,
  runHeadlessStudioCli,
} from '../../cli/headlessStudioCrunch';
import {
  buildDefaultGoldStandardProjectPack,
  buildProjectPackFromScreenplayAndPdfs,
} from '../projectOnboarder';

const SAMPLE_FOUNTAIN = `Title: Desert Sketchbook
Credit: Written by
Author: Test Showrunner

INT. STUDIO APARTMENT - MORNING

FREDDIE sits at a wooden drafting table sketching charcoal lines on paper.

FREDDIE
Keep the horizon level and quiet.

EXT. BARRIO SIDEWALK - DAY

FREDDIE steps out onto the sunlit concrete porch beside a parked sedan.

FREDDIE (V.O.)
Every street corner already knew where we were going.

INT. CORNER DINER - DUSK

MARIA sets two ceramic mugs on the formica counter.

MARIA
You made it before sundown.
`;

describe('One-Swoop AI Conductor Bus, Scoped Plate Propagation & Headless Studio CLI', () => {
  it('propagates manual slot plate bindings across shot, scene, and scene_onward scopes cleanly', () => {
    const pack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Desert Sketchbook',
      screenplayText: SAMPLE_FOUNTAIN,
    });
    expect(pack.scenes.length).toBe(3);

    const link = {
      handle: '@FreddieDraftingCoat' as const,
      label: 'Freddie — Olive Coat',
      humanDisplayBadge: 'Freddie · Olive Coat',
      masterFilename: 'Freddie_OliveCoat_Master.png',
      fullFileName: 'Freddie_OliveCoat_Master.png',
    };

    // 1. Single shot scope
    const shotScoped = applyManualPlateLinkWithScope(pack, {
      shotId: 'SC002_SH01',
      sceneNumber: 2,
      slotNumber: 1,
      link,
      scope: 'shot',
    });
    expect(shotScoped.shotManualSlotLinksByShotId?.SC002_SH01?.[1]?.handle).toBe(
      '@FreddieDraftingCoat',
    );
    expect(shotScoped.sceneManualSlotLinksByScene?.[2]?.[1]).toBeUndefined();

    // 2. Scene onward scope (SC002 -> propagates to SC002 and SC003, leaves SC001 untouched)
    const onwardScoped = applyManualPlateLinkWithScope(shotScoped, {
      shotId: 'SC002_SH01',
      sceneNumber: 2,
      slotNumber: 1,
      link,
      scope: 'scene_onward',
    });
    expect(onwardScoped.sceneManualSlotLinksByScene?.[1]?.[1]).toBeUndefined();
    expect(onwardScoped.sceneManualSlotLinksByScene?.[2]?.[1]?.handle).toBe(
      '@FreddieDraftingCoat',
    );
    expect(onwardScoped.sceneManualSlotLinksByScene?.[3]?.[1]?.handle).toBe(
      '@FreddieDraftingCoat',
    );

    // 3. Clearing scene_onward removes SC002..SC003 links cleanly
    const cleared = clearManualPlateLinkWithScope(onwardScoped, {
      shotId: 'SC002_SH01',
      sceneNumber: 2,
      slotNumber: 1,
      scope: 'scene_onward',
    });
    expect(cleared.sceneManualSlotLinksByScene?.[2]?.[1]).toBeUndefined();
    expect(cleared.sceneManualSlotLinksByScene?.[3]?.[1]).toBeUndefined();
  });

  it('auto-heals leaked foley/music/SFX prompts, validates 2-shot threshold bridges, applies OneSwoopDirectorPatchSpec, and passes all 8 audit rules', () => {
    const basePack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Desert Sketchbook',
      screenplayText: SAMPLE_FOUNTAIN,
    });

    const dirtyPack = {
      ...basePack,
      customFlowPromptByShotId: {
        SC001_SH01:
          'Medium shot of Freddie sketching with ambient room tone, diegetic foley footsteps, and orchestral background music score.',
      },
    };

    const healedReport = autoHealProjectContinuityAndStage(dirtyPack, {
      approveEnvironmentClusters: true,
      seedAllSceneLockedShots: true,
    });
    expect(healedReport.seededClusterCount).toBeGreaterThan(0);
    expect(healedReport.seededStageLocationCount).toBe(3);
    expect(healedReport.healedCustomPromptShotIds).toContain('SC001_SH01');
    expect(healedReport.project.customFlowPromptByShotId?.SC001_SH01).not.toMatch(
      /room tone|diegetic foley|background music|orchestral/i,
    );

    const patched = applyOneSwoopDirectorPatch(healedReport.project, {
      voiceLocksToSet: {
        FREDDIE: {
          flowUiAssignedVoiceName: 'Warm Baritone Young Adult A',
          primaryHandle: '@Freddie',
        },
      },
      transitionBridgesToLink: [
        // Valid natural doorway crossing
        {
          departureShotId: 'SC001_SH01',
          arrivalShotId: 'SC002_SH01',
          departureSceneNumber: 1,
          departureShotNumber: 1,
          arrivalSceneNumber: 2,
          arrivalShotNumber: 1,
          departureLocationZoneKey: 'apt_interior',
          arrivalLocationZoneKey: 'barrio_porch',
          naturalThresholdPortalLabel: 'Apartment wooden front door onto sunlit porch',
          departureStageRefRelPath: '02_STAGE_REFS/SC001/SC001_SH01_StageRef.png',
          arrivalStageRefRelPath: '02_STAGE_REFS/SC002/SC002_SH01_StageRef.png',
          departureActionBeat: 'Freddie steps to the open wooden front door.',
          arrivalActionBeat: 'Freddie emerges onto the sunlit barrio porch.',
        },
        // Invalid same-shot multi-beat attempt -> must be rejected!
        {
          departureShotId: 'SC003_SH01',
          arrivalShotId: 'SC003_SH01',
          departureSceneNumber: 3,
          departureShotNumber: 1,
          arrivalSceneNumber: 3,
          arrivalShotNumber: 1,
          departureLocationZoneKey: 'diner_main',
          arrivalLocationZoneKey: 'diner_main',
          naturalThresholdPortalLabel: 'Same counter',
          departureStageRefRelPath: '02_STAGE_REFS/SC003/SC003_SH01_StageRef.png',
          arrivalStageRefRelPath: '02_STAGE_REFS/SC003/SC003_SH01_StageRef.png',
          departureActionBeat: 'Beat 1',
          arrivalActionBeat: 'Beat 2',
        },
      ],
    });

    expect(patched.appliedVoiceLocks).toBe(1);
    expect(patched.appliedTransitionBridges).toBe(1);
    expect(patched.rejectedTransitionBridges).toHaveLength(1);

    const packet = buildShotConductorContextPacket(patched.project, 'SC001_SH01');
    expect(packet.shotId).toBe('SC001_SH01');
    expect(packet.productionSpec.flowInputMode).toBe('FRAMES_TWO_SHOT_TRANSITION_BRIDGE');

    const audit = auditStudioProjectHeadless(patched.project);
    expect(audit.blockerCount).toBe(0);
    expect(audit.passesAll8Rules).toBe(true);
    expect(audit.ruleBreakdown.some((r) => r.ruleId === 'PURE_VIDEO_AND_DRY_DIALOGUE_ONLY')).toBe(
      true,
    );

    // Also confirm Gold-Standard SC001 conductor packet resolves TB_01 on SC001_SH12
    const gold = buildDefaultGoldStandardProjectPack();
    const goldSh12 = buildShotConductorContextPacket(gold, 'SC001_SH12');
    expect(goldSh12.productionSpec.flowInputMode).toBe('FRAMES_TWO_SHOT_TRANSITION_BRIDGE');
    expect(goldSh12.safetyPassed).toBe(true);
  });

  it('enforces output directory confinement in resolveConfinedOutputPath against traversal, absolute paths, and NUL bytes', () => {
    const baseDir = path.join(os.tmpdir(), 'carbon-confinement-test');
    const safeNested = resolveConfinedOutputPath(
      baseDir,
      '07_ARTCRAFT_NATIVE/Timeline/SC001_ArtCraft_Timeline.json',
    );
    expect(safeNested.startsWith(path.resolve(baseDir) + path.sep)).toBe(true);

    expect(() => resolveConfinedOutputPath(baseDir, '../../etc/passwd')).toThrow(
      /Refused path escape outside output directory/i,
    );
    expect(() => resolveConfinedOutputPath(baseDir, '/etc/passwd')).toThrow(
      /Refused path escape outside output directory/i,
    );
    expect(() => resolveConfinedOutputPath(baseDir, '01_INBOX/plate\0.png')).toThrow(
      /NUL-containing output path/i,
    );
  });

  it('executes headlessStudioCrunch CLI onboard + crunch end-to-end in an isolated temp directory with 0 blockers', async () => {
    const parsed = parseHeadlessCliArgs([
      'crunch',
      '--bible',
      '--scene',
      '1',
      '--approve-all',
      '--strict',
    ]);
    expect(parsed.subcommand).toBe('crunch');
    expect(parsed.useBible).toBe(true);
    expect(parsed.approveAll).toBe(true);
    expect(parsed.strictAudit).toBe(true);

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'carbon-cli-test-'));
    try {
      const fountainPath = path.join(tmpDir, 'desert_sketchbook.fountain');
      await fs.writeFile(fountainPath, SAMPLE_FOUNTAIN, 'utf8');

      const onboardRes = await runHeadlessStudioCli(
        ['onboard', '--fountain', fountainPath, '--title', 'Desert Sketchbook', '--out', tmpDir],
        { silent: true },
      );
      expect(onboardRes.exitCode).toBe(0);

      const crunchRes = await runHeadlessStudioCli(
        ['crunch', '--out', tmpDir, '--approve-all', '--strict'],
        { silent: true },
      );
      expect(crunchRes.exitCode).toBe(0);

      const autoloadRaw = await fs.readFile(
        path.join(tmpDir, 'autoload_workspace.carbon.json'),
        'utf8',
      );
      expect(autoloadRaw).toContain('Desert Sketchbook');

      const artCraftTimelineStat = await fs.stat(
        path.join(tmpDir, '07_ARTCRAFT_NATIVE', 'Timeline', 'SC001_ArtCraft_Timeline.json'),
      );
      expect(artCraftTimelineStat.size).toBeGreaterThan(50);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
