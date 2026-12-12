// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  compileProjectSceneFlowPackage,
} from '../lib/googleFlowCompiler';
import { SpeechMode } from '../lib/pipelineRules';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import { autoHealProjectContinuityAndStage } from '../lib/stagecraft/oneSwoopAgentBus';
import {
  auditCompiledSceneRenderSafety,
  runProjectStressTestAuditAsync,
} from './renderSafetyAuditor';

describe('135-Scene Render-Safety Linter & Async Stress-Test Auditor', () => {
  it('1. flags all render-safety invariants accurately when violated (including Gender/Age Identity & Anti-Ghost Rules)', () => {
    const gold = buildDefaultGoldStandardProjectPack();
    const pkg = compileProjectSceneFlowPackage(gold, 1, { flowMode: 'OMNI_FLASH_15S_720P' });

    // Deep clone shots with synthetic violations across original + new anti-ghost/identity invariants
    const mutatedPkg = {
      ...pkg,
      shots: pkg.shots.map((shot, idx) => {
        if (idx === 0) {
          return {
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
          };
        }
        if (idx === 1) {
          // 0-person shot with forbidden ghost-inducing words + missing POPULATION LOCK
          return {
            ...shot,
            title: 'Empty Nightstand Still Life',
            characterIngredient: null,
            flowReferenceSlots: shot.flowReferenceSlots.filter((s) => s.slotNumber === 1),
            sceneIngredients: shot.sceneIngredients.filter((ing) => ing.kind !== 'character'),
            slots: {
              ...shot.slots,
              actionLine:
                'ACTION (15s REAL-TIME 1.0x): Any visible character keeps lips relaxed and closed beside the window.',
            },
            compiledFlowPrompt: [
              'CAMERA: Locked 50mm still-life frame on 2D multiplane animation stand.',
              'INGREDIENTS: Attach @Flores_Bedroom_01.',
              'ACTION (15s REAL-TIME 1.0x): Any visible character keeps lips relaxed and closed beside the window.',
              'STYLE & CONTINUITY LOCK: 1980s Studio Ghibli hand-drawn 2D cel animation.',
              'AUDIO: Pure silent video output only, SILENT LIPS IN FLOW, no background music.',
            ].join('\n'),
          };
        }
        return shot;
      }),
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
    expect(ruleIds.has('EXPLICIT_GENDER_AGE_IDENTITY')).toBe(true);
    expect(ruleIds.has('ANTI_GHOST_ZERO_PERSON_HYGIENE')).toBe(true);
    expect(ruleIds.has('EXACT_POPULATION_LOCK')).toBe(true);
    expect(audit.ruleBreakdown).toHaveLength(11);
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
    expect(report.ruleBreakdown).toHaveLength(11);
    expect(report.ruleBreakdown.every((r) => r.passed)).toBe(true);
  });

  it('3. autoHealProjectContinuityAndStage heals injected ghost-lip, missing-gender, missing-population-lock, and offscreen-plate overrides', () => {
    const gold = buildDefaultGoldStandardProjectPack();
    const sc001 = compileProjectSceneFlowPackage(gold, 1, { flowMode: 'OMNI_FLASH_15S_720P' });
    const populatedShot = sc001.shots.find((s) => s.characterIngredient !== null)!;
    const emptyShot = sc001.shots.find((s) => s.shotId === 'SC001_SH08')!;

    const brokenPack = {
      ...gold,
      scenes: gold.scenes.slice(0, 1),
      customFlowPromptByShotId: {
        [populatedShot.shotId]: [
          'CAMERA: Locked 50mm single.',
          `INGREDIENTS: Attach ${populatedShot.characterIngredient!.handle} and @Flores_Bedroom_01.`,
          'ACTION (15s REAL-TIME 1.0x): Fingers sketch quietly at the desk.',
          'STYLE & CONTINUITY LOCK: 1980s Studio Ghibli hand-drawn 2D cel animation.',
          'AUDIO: Pure silent video output only, no background music.',
        ].join('\n'),
        [emptyShot.shotId]: [
          'CAMERA: Locked 50mm empty nightstand frame.',
          'INGREDIENTS: Attach @Flores_Bedroom_01.',
          'ACTION (15s REAL-TIME 1.0x): Any visible character keeps lips relaxed and closed beside the unplugged wall unit.',
          'STYLE & CONTINUITY LOCK: 1980s Studio Ghibli hand-drawn 2D cel animation.',
          'AUDIO: Pure silent video output only, SILENT LIPS IN FLOW, no background music.',
        ].join('\n'),
      },
      shotManualSlotLinksByShotId: {
        [emptyShot.shotId]: {
          2: {
            handle: '@Irene_Flores_01' as const,
            label: 'Irene Flores (Off-Screen)',
            humanDisplayBadge: 'Irene Flores',
            masterFilename: 'CH_Irene_Flores_Day_Master.png',
            plateDocId: 'plate_irene_test',
          },
        },
      },
    };

    const report = autoHealProjectContinuityAndStage(brokenPack, {
      flowMode: 'OMNI_FLASH_15S_720P',
    });
    expect(report.healedCustomPromptShotIds).toContain(populatedShot.shotId);
    expect(report.healedCustomPromptShotIds).toContain(emptyShot.shotId);

    // Rule B auto-heal removed off-screen human slot 2 from 0-person shot
    expect(report.project.shotManualSlotLinksByShotId?.[emptyShot.shotId]?.[2]).toBeUndefined();

    const healedPopulated = report.project.customFlowPromptByShotId?.[populatedShot.shotId] ?? '';
    expect(healedPopulated).toContain('POPULATION LOCK:');
    expect(/\b(?:male|female|boy|girl|man|woman)\b/i.test(healedPopulated)).toBe(true);
    expect(healedPopulated).toContain(
      'strictly for single-character identity and outfit reference',
    );

    const healedEmpty = report.project.customFlowPromptByShotId?.[emptyShot.shotId] ?? '';
    expect(healedEmpty).toContain('POPULATION LOCK:');
    expect(healedEmpty).toMatch(
      /completely unpopulated frame with zero human presence onscreen/i,
    );
    expect(/\b(?:visible\s+character|lips|mouths?|SILENT\s+LIPS\s+IN\s+FLOW)\b/i.test(healedEmpty)).toBe(
      false,
    );
  });
});
