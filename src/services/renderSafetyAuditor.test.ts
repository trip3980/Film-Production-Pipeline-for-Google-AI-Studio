// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  compileProjectSceneFlowPackage,
} from '../lib/googleFlowCompiler';
import { SpeechMode } from '../lib/pipelineRules';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import {
  auditCompiledSceneRenderSafety,
  runProjectStressTestAuditAsync,
} from './renderSafetyAuditor';

describe('135-Scene Render-Safety Linter & Async Stress-Test Auditor', () => {
  it('1. flags all 7 render-safety invariants accurately when violated', () => {
    const gold = buildDefaultGoldStandardProjectPack();
    const pkg = compileProjectSceneFlowPackage(gold, 1, { flowMode: 'OMNI_FLASH_15S_720P' });

    // Deep clone first shot with synthetic violations across all 7 invariants
    const mutatedPkg = {
      ...pkg,
      shots: pkg.shots.map((shot, idx) =>
        idx === 0
          ? {
              ...shot,
              speechMode: SpeechMode.NONE,
              closedMouthOnVoiceover: true,
              editorialDurationSec: 5.0,
              editorialFrames24: 100, // mismatch 120 !== 100
              compiledFlowPrompt: [
                'CAMERA: Locked 35mm medium frame.',
                'INGREDIENTS: @Freddie_Young_01 @Elena_Flores_01 @Abuelo_Jose_01 @Flores_Cat_01 inside @Kitchen_01.',
                'ACTION (15s REAL-TIME 1.0x): Mouth opens to speak aloud while wearing low-poly blender armature.',
                'STYLE & CONTINUITY LOCK: Freddie wears wristwatch on left wrist in Scene 1.',
                'AUDIO: Freddie says: "Hello there" with extra words ' +
                  Array.from({ length: 40 }, (_, i) => `word${i}`).join(' '),
              ].join('\n'),
              compiledBlenderPrompt:
                'Blender greybox with watercolor-gouache brushwork at 24.000 fps F999.',
            }
          : shot,
      ),
    };

    const audit = auditCompiledSceneRenderSafety(mutatedPkg, { isGoldStandard: true });
    const ruleIds = new Set(audit.violations.map((v) => v.ruleId));

    expect(ruleIds.has('ZERO_QUOTES_IN_AUDIO')).toBe(true);
    expect(ruleIds.has('WORD_RATE_FIT')).toBe(true);
    expect(ruleIds.has('MAX_3_HANDLES')).toBe(true);
    expect(ruleIds.has('SILENT_VO_CLOSED_LIPS')).toBe(true);
    expect(ruleIds.has('FREDDIE_WATCH_CHRONOLOGY')).toBe(true);
    expect(ruleIds.has('EXACT_24FPS_FRAME_MATCH')).toBe(true);
    expect(ruleIds.has('STRICT_2D_3D_LEXICON_SEPARATION')).toBe(true);
    expect(audit.hasBlockers).toBe(true);
  });

  it('2. executes async 15-scene slice Stress-Test Audit across all 135 Gold-Standard scenes with 0 render-safety violations', async () => {
    const gold = buildDefaultGoldStandardProjectPack();
    gold.customBubblePresets = [
      {
        id: 'preset_custom_night_light',
        category: 'wildcard_custom',
        label: 'Custom Night Porch Lantern',
        promptClause: 'Soft warm amber porch lantern glow outside living room window',
        artistDescription: 'Warm nostalgic tungsten porch glow',
        authorityMode: 'blend_both',
        isCustomOther: true,
        customTitle: 'Warm Porch Glow',
      },
    ];

    const progressMarks: number[] = [];
    const report = await runProjectStressTestAuditAsync(gold, 'OMNI_FLASH_15S_720P', {
      chunkSize: 15,
      onProgress: (p) => progressMarks.push(p.completedScenes),
    });

    expect(report.aborted).toBe(false);
    expect(report.syncedScenesCount).toBe(135);
    expect(report.totalScenesCount).toBe(135);
    expect(report.totalFlowClips).toBeGreaterThanOrEqual(1900);
    expect(report.totalBlenderClips).toBe(report.totalFlowClips);
    expect(report.customArtistPresetsCount).toBe(1);
    expect(progressMarks).toEqual([15, 30, 45, 60, 75, 90, 105, 120, 135]);
    expect(report.sceneViolationDetails).toEqual([]);
    expect(report.totalViolations).toBe(0);
    expect(report.ruleBreakdown.every((r) => r.passed)).toBe(true);
  });
});
