// SPDX-License-Identifier: Apache-2.0
import { describe, expect, test } from 'vitest';
import {
  buildSceneCompositionModel,
  exportCompositionToAdobePremiereXml,
  exportCompositionToAppleFcpxml,
  exportCompositionToCraftOtio,
} from '../lib/editorialInterchange';
import { countCleanSpokenWords } from '../lib/filmLanguageTriggers';
import { parseFountainSceneToScriptBeats } from '../lib/fountainImporter';
import {
  compileCombinedSceneFlowPrompt,
  compileDeduplicatedSceneBlenderPacket,
  compileDeduplicatedSceneFlowPacket,
  compileProjectFlowSummary,
  compileProjectSceneFlowPackage,
  exportSceneFlowMarkdown,
} from '../lib/googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import {
  STATIC_CHARACTER_SHEET_PDF_CODE,
  STATIC_SCENE_SHEET_PDF_CODE,
} from '../lib/referenceSheetPromptBuilder';
import { computeSixShotBatchRanges } from './dualPromptCompiler';
import { auditCompiledSceneRenderSafety } from './renderSafetyAuditor';

describe('Carbon Update Pass 1 — Screenplay Dialogue/V.O., Image Plates & 6-Shot Continuity Batches', () => {
  test('1. 135-scene screenplay dialogue, (O.S.), (V.O.), and Scene 6/60 reconnection keep exact 1,913 Gold-Standard cuts', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const summary = compileProjectFlowSummary(pack);
    expect(pack.scenes.length).toBe(135);
    expect(summary.totalFilmCuts).toBe(1913);

    let totalDialogueOrVoShots = 0;
    let speakingScenesCount = 0;
    let silentScenesCount = 0;

    for (let s = 1; s <= 135; s += 1) {
      const pkg = compileProjectSceneFlowPackage(pack, s, {
        flowMode: 'OMNI_FLASH_15S_720P',
      });
      const sceneDialogueCuts = pkg.shots.filter(
        (sh) => sh.deliveryType !== 'silent' && sh.dialogueLines.length > 0,
      );
      totalDialogueOrVoShots += sceneDialogueCuts.length;
      if (sceneDialogueCuts.length > 0) {
        speakingScenesCount += 1;
      } else {
        silentScenesCount += 1;
      }
    }

    expect(totalDialogueOrVoShots).toBeGreaterThanOrEqual(195);
    expect(speakingScenesCount).toBe(113);
    expect(silentScenesCount).toBe(22);

    // Scene 6 and Scene 60 have both scriptBeats AND scene.dialogueLine — verify 100% reconnected
    const sc006 = compileProjectSceneFlowPackage(pack, 6);
    const sc006AllWords = sc006.shots
      .flatMap((sh) => sh.dialogueLines.map((l) => l.text))
      .join(' ')
      .toLowerCase();
    expect(sc006AllWords).toContain('dying aunt');

    const sc060 = compileProjectSceneFlowPackage(pack, 60);
    const sc060AllWords = sc060.shots
      .flatMap((sh) => sh.dialogueLines.map((l) => l.text))
      .join(' ')
      .toLowerCase();
    expect(sc060AllWords).toContain('basic black');

    // Fountain importer distinguishes (O.S.) vs (V.O.) and preserves parentheticals
    const parsed = parseFountainSceneToScriptBeats(
      [
        'INT. FLORES KITCHEN - MORNING',
        '',
        'ESPERANZA (O.S.)',
        '(calling from the stove)',
        'Freddie, wash your hands before the tortillas get cold!',
        '',
        'FREDDIE (V.O.)',
        'I did not know that morning would stay frozen in my head forever.',
        '',
        'FREDDIE',
        '(quietly)',
        'Coming, Mom.',
      ].join('\n'),
      { sceneNumber: 1 },
    );

    expect(parsed.scriptBeats.length).toBe(3);
    expect(parsed.scriptBeats[0].deliveryType).toBe('offscreen_os');
    expect(parsed.scriptBeats[0].parenthetical).toBe('calling from the stove');
    expect(parsed.scriptBeats[1].deliveryType).toBe('voiceover_vo');
    expect(parsed.scriptBeats[2].deliveryType).toBe('onscreen');
    expect(parsed.scriptBeats[2].parenthetical).toBe('quietly');
  });

  test('2. Natural 1.0x speech word-rate caps pass across all 135 scenes in Omni 15s (<=30w) and Veo 3.1 8s+7s (<=14w base)', () => {
    const pack = buildDefaultGoldStandardProjectPack();

    for (let s = 1; s <= 135; s += 1) {
      const omniPkg = compileProjectSceneFlowPackage(pack, s, {
        flowMode: 'OMNI_FLASH_15S_720P',
      });
      const omniAudit = auditCompiledSceneRenderSafety(omniPkg, { isGoldStandard: true });
      const omniBlockers = omniAudit.violations.filter((v) => v.severity === 'blocker');
      expect(omniBlockers).toHaveLength(0);
      for (const sh of omniPkg.shots) {
        if (sh.deliveryType === 'onscreen' || sh.deliveryType === 'offscreen_os') {
          const wc = countCleanSpokenWords(sh.dialogueLines[0]?.text ?? '');
          expect(wc).toBeLessThanOrEqual(30);
        }
      }

      const veoPkg = compileProjectSceneFlowPackage(pack, s, {
        flowMode: 'VEO_31_8S_EXTEND',
      });
      const veoAudit = auditCompiledSceneRenderSafety(veoPkg, { isGoldStandard: true });
      const veoWordViolations = veoAudit.violations.filter((v) => v.ruleId === 'WORD_RATE_FIT');
      expect(veoWordViolations).toHaveLength(0);
    }

    const sc001Veo = compileProjectSceneFlowPackage(pack, 1, {
      flowMode: 'VEO_31_8S_EXTEND',
    });
    expect(sc001Veo.totalCuts).toBe(17);
    const shot12 = sc001Veo.shots.find((sh) => sh.shotId === 'SC001_SH12');
    expect(shot12).toBeDefined();
    expect(shot12?.veoExtend7sPrompt ?? '').toContain('finishes speaking naturally at 1.0x pace');
  }, 15_000);

  test('3. Artist 42-word inline dialogue override auto-splits into sequential 1.0x speech-paced cuts without dropping words', () => {
    const basePack = buildDefaultGoldStandardProjectPack();
    const long42WordLine =
      'Listen to me carefully right now, because nobody in this whole neighborhood is going to hand us a free ticket out of here, and if we want Stanford we have to outwork every kid in that prep school.';

    const editedPack = {
      ...basePack,
      shotDialogueByShotId: {
        SC001_SH02: [
          {
            id: 'SC001_SH02_CUSTOM_LONG',
            speaker: 'Freddie',
            speakerHandle: '@Freddie_July_01' as const,
            parenthetical: 'earnestly',
            text: long42WordLine,
            deliveryType: 'onscreen' as const,
          },
        ],
      },
      shotDialogueDirtyByShotId: {
        SC001_SH02: true,
      },
    };

    const omniSplit = compileProjectSceneFlowPackage(editedPack, 1, {
      flowMode: 'OMNI_FLASH_15S_720P',
    });
    expect(omniSplit.totalCuts).toBeGreaterThan(17);
    for (const sh of omniSplit.shots) {
      if (sh.deliveryType === 'onscreen') {
        expect(countCleanSpokenWords(sh.dialogueLines[0]?.text ?? '')).toBeLessThanOrEqual(30);
      }
    }

    const veoSplit = compileProjectSceneFlowPackage(editedPack, 1, {
      flowMode: 'VEO_31_8S_EXTEND',
    });
    expect(veoSplit.totalCuts).toBeGreaterThanOrEqual(omniSplit.totalCuts + 1);
    const reassembledVeo = veoSplit.shots
      .filter((sh) => sh.title.includes('(Part '))
      .map((sh) => sh.dialogueLines[0]?.text ?? '')
      .join(' ');
    expect(reassembledVeo.toLowerCase()).toContain('stanford');
    expect(reassembledVeo.toLowerCase()).toContain('prep school');
  });

  test('4. All 4 Audio/Dialogue states compile accurately across Flow, Blender 3D, Premiere XML, Final Cut FCPXML, and OTIO', () => {
    const basePack = buildDefaultGoldStandardProjectPack();

    const nlePkg = compileProjectSceneFlowPackage(basePack, 1);
    const silentShot = nlePkg.shots.find(
      (s) => s.deliveryType === 'silent' && s.characterIngredient !== null,
    );
    const onscreenShot = nlePkg.shots.find((s) => s.deliveryType === 'onscreen');
    const voPopulatedNleShot = nlePkg.shots.find(
      (s) => s.deliveryType === 'voiceover_vo' && s.characterIngredient !== null,
    );
    const voEmptyNleShot = nlePkg.shots.find(
      (s) => s.deliveryType === 'voiceover_vo' && s.characterIngredient === null,
    );

    expect(silentShot).toBeDefined();
    expect(silentShot!.compiledFlowPrompt).toContain('natural closed silent lips');
    expect(silentShot!.compiledFlowPrompt).toContain('no background music');

    expect(onscreenShot).toBeDefined();
    expect(onscreenShot!.compiledFlowPrompt).toContain('says in a');
    expect(/["']/.test(onscreenShot!.slots.audioLine)).toBe(false);
    expect(onscreenShot!.compiledFlowPrompt).toContain('no background music');

    expect(voPopulatedNleShot).toBeDefined();
    expect(voPopulatedNleShot!.compiledFlowPrompt).toContain('Natural closed silent lips');
    expect(voPopulatedNleShot!.compiledFlowPrompt).toContain('zero onscreen lip-sync');
    expect(voPopulatedNleShot!.compiledFlowPrompt).toContain('NLE V.O. GUIDE TRACK');
    expect(/[{}\[\]`]/.test(voPopulatedNleShot!.compiledFlowPrompt)).toBe(false);

    // Rule A anti-ghost lock: 0-person V.O. shot must strip lips/mouths/visible character
    expect(voEmptyNleShot).toBeDefined();
    expect(voEmptyNleShot!.compiledFlowPrompt).toMatch(
      /completely unpopulated frame with zero human presence onscreen/i,
    );
    expect(voEmptyNleShot!.compiledFlowPrompt).toContain('NLE V.O. GUIDE TRACK');
    expect(/\b(?:visible\s+character|lips|mouths?)\b/i.test(voEmptyNleShot!.compiledFlowPrompt)).toBe(
      false,
    );

    const compModel = buildSceneCompositionModel(nlePkg, basePack.projectTitle);
    const premiereXml = exportCompositionToAdobePremiereXml(compModel);
    const fcpxml = exportCompositionToAppleFcpxml(compModel);
    const otio = exportCompositionToCraftOtio(compModel);
    expect(premiereXml).toContain('[NLE V.O. GUIDE TRACK');
    expect(fcpxml).toContain('[NLE V.O. GUIDE TRACK');
    expect(otio).toContain('[NLE V.O. GUIDE TRACK');

    const scratchPack = { ...basePack, voFlowMode: 'scratch_flow' as const };
    const scratchPkg = compileProjectSceneFlowPackage(scratchPack, 1);
    const voScratchShot = scratchPkg.shots.find(
      (s) => s.deliveryType === 'voiceover_vo' && s.characterIngredient !== null,
    );
    expect(voScratchShot).toBeDefined();
    expect(voScratchShot!.compiledFlowPrompt).toContain('Unseen off-camera narrator voiceover');
    expect(voScratchShot!.compiledFlowPrompt).toContain('closed silent lips');

    const osPack = {
      ...basePack,
      shotDialogueByShotId: {
        SC001_SH01: [
          {
            id: 'OS_TEST',
            speaker: 'Esperanza',
            speakerHandle: '@Esperanza_01' as const,
            parenthetical: 'warmly from the hallway',
            text: 'Freddie, come help your sister set the table.',
            deliveryType: 'offscreen_os' as const,
          },
        ],
      },
      shotDialogueDirtyByShotId: { SC001_SH01: true },
    };
    const osPkg = compileProjectSceneFlowPackage(osPack, 1);
    const osShot = osPkg.shots[0];
    expect(osShot.deliveryType).toBe('offscreen_os');
    expect(osShot.compiledFlowPrompt).toContain(
      'From off-screen, Esperanza calls out in a warmly from the hallway voice: Freddie, come help your sister set the table.',
    );
    expect(osShot.compiledFlowPrompt).toContain('closed silent lips');
  });

  test('5. Image-first Reference Plates (.png / .jpg / .webp) contain zero .pdf references in Flow outputs while Section 2 PDF code stays frozen', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const sc001 = compileProjectSceneFlowPackage(pack, 1);

    for (const sh of sc001.shots) {
      expect(sh.compiledFlowPrompt).toContain('Attach Image Plates (');
      expect(/\.pdf\b/i.test(sh.compiledFlowPrompt)).toBe(false);
      expect(/\.pdf\b/i.test(sh.flowPrompt)).toBe(false);
    }

    expect(/\.pdf\b/i.test(sc001.deduplicatedFlowScenePacket)).toBe(false);
    expect(/\.pdf\b/i.test(sc001.standaloneFlowQueueList)).toBe(false);
    expect(/\.pdf\b/i.test(compileCombinedSceneFlowPrompt(sc001, 1))).toBe(false);
    expect(/\.pdf\b/i.test(exportSceneFlowMarkdown(sc001))).toBe(false);

    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('weasyprint');
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('build_character_reference_pdf');
    expect(STATIC_SCENE_SHEET_PDF_CODE).toContain('compose_room_360_2x2_grid');
    expect(STATIC_SCENE_SHEET_PDF_CODE).toContain('weasyprint');
  });

  test('6. Deduplicated Master + Lean Shot Deltas & 6-Shot Continuity Batches (> 7 shots)', () => {
    expect(computeSixShotBatchRanges(7)).toEqual([]);
    const ranges8 = computeSixShotBatchRanges(8);
    expect(ranges8).toHaveLength(2);
    expect(ranges8[0].label).toBe('Batch 1 (1–6)');
    expect(ranges8[1].label).toBe('Batch 2 (7–8)');

    const pack = buildDefaultGoldStandardProjectPack();
    const sc001 = compileProjectSceneFlowPackage(pack, 1);
    expect(sc001.totalCuts).toBe(17);
    expect(sc001.sixShotBatches).toHaveLength(3);
    expect(sc001.sixShotBatches[0].startShotNumber).toBe(1);
    expect(sc001.sixShotBatches[0].endShotNumber).toBe(6);
    expect(sc001.sixShotBatches[1].startShotNumber).toBe(7);
    expect(sc001.sixShotBatches[1].endShotNumber).toBe(12);
    expect(sc001.sixShotBatches[2].startShotNumber).toBe(13);
    expect(sc001.sixShotBatches[2].endShotNumber).toBe(17);

    const fullFlowPacket = compileDeduplicatedSceneFlowPacket(sc001);
    const masterHeaderMatches = fullFlowPacket.match(/MASTER CONTINUITY LOCK/g) ?? [];
    expect(masterHeaderMatches).toHaveLength(1);
    expect(fullFlowPacket).toContain('SHOT 01 (SC001_SH01');
    expect(fullFlowPacket).toContain('SHOT 17 (SC001_SH17');

    const batch2Flow = compileDeduplicatedSceneFlowPacket(sc001, sc001.sixShotBatches[1]);
    expect(batch2Flow).toContain('BATCH 2 (7–12)');
    expect(batch2Flow).toContain('SHOT 07 (SC001_SH07');
    expect(batch2Flow).toContain('SHOT 12 (SC001_SH12');
    expect(batch2Flow).not.toContain('SHOT 06 (SC001_SH06');
    expect(batch2Flow).not.toContain('SHOT 13 (SC001_SH13');

    const fullBlenderPacket = compileDeduplicatedSceneBlenderPacket(sc001);
    const blenderMasterMatches =
      fullBlenderPacket.match(/TIER 1 LOCATION WORLD SET/g) ?? [];
    expect(blenderMasterMatches).toHaveLength(1);
    const batch1Blender = compileDeduplicatedSceneBlenderPacket(sc001, sc001.sixShotBatches[0]);
    expect(batch1Blender).toContain('SHOT 01 (SC001_SH01');
    expect(batch1Blender).toContain('SHOT 06 (SC001_SH06');
    expect(batch1Blender).not.toContain('SHOT 07 (SC001_SH07');
  });
});
