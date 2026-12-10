// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  compileProjectSceneFlowPackage,
  formatScenePacketForCopy,
  formatShotPromptForCopy,
} from '../lib/googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import {
  STATIC_CHARACTER_SHEET_PDF_CODE,
  STATIC_FLOW_MASTER_16X9_PILLOW_CODE,
  STATIC_SCENE_SHEET_PDF_CODE,
} from '../lib/referenceSheetPromptBuilder';
import {
  CHARACTER_3COL_CENTER_WIDTH,
  CHARACTER_3COL_LEFT_WIDTH,
  CHARACTER_3COL_PANEL_HEIGHT,
  CHARACTER_3COL_RIGHT_WIDTH,
  FLOW_MASTER_GUTTER_PX,
  FLOW_MASTER_HEIGHT,
  FLOW_MASTER_WIDTH,
  computeCharacter3ColRects,
  resolveShotFlowReferenceSlots,
} from './flowMasterSheetEngine';
import {
  build4sPropCutawayInsertSpec,
  classifyPropRoutingBucket,
  matchParsedPlatesToProject,
  parseReferencePlateFilename,
  parseSceneRangesFromToken,
} from './plateAutoMatcher';

describe('plateAutoMatcher & 4-Bucket Vehicle/Prop Slot Router (0 AI calls)', () => {
  it('parses compact scene ranges (Sc049-054_057-068_073) and formats clean human badges with zero paths or .png extensions', () => {
    const parsedRanges = parseSceneRangesFromToken(
      '/Users/artist/Plates/Freddie_Plate19_Sc049-054_057-068_073_Suede_Makeover_Outfit_Master.png',
    );
    expect(parsedRanges.sceneNumbers).toEqual([
      49, 50, 51, 52, 53, 54, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 73,
    ]);

    const charPlate = parseReferencePlateFilename(
      'C:\\Films\\OpenStem\\Freddie_Plate19_Sc049-054_Suede_Makeover_Outfit_Master.png',
    );
    expect(charPlate.assetType).toBe('character');
    expect(charPlate.plateNumber).toBe('#19');
    expect(charPlate.lightingClock).toBe('OUTFIT');
    expect(charPlate.humanBadgeLabel).toBe('Plate #19 · Freddie (Suede Makeover)');
    expect(charPlate.humanBadgeLabel).not.toMatch(/\.png|\/|\\|Users/i);

    const corvetteNight = parseReferencePlateFilename('Prop_Corvette_Night_Master.png');
    expect(corvetteNight.assetType).toBe('vehicle');
    expect(corvetteNight.lightingClock).toBe('NIGHT');
    expect(corvetteNight.humanBadgeLabel).toBe('Night Master · Corvette');

    const propsSheet = parseReferencePlateFilename('Flores_Kitchen_Sc008_Props_Master.png');
    expect(propsSheet.assetType).toBe('props');
    expect(propsSheet.sceneNumbers).toEqual([8]);
    expect(propsSheet.humanBadgeLabel).toContain('Props Master');
  });

  it('deterministically matches folder filenames across all 135 scenes in < 50ms with 0 AI calls', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const parsed = [
      parseReferencePlateFilename('Freddie_July_01_Outfit_Master.png'),
      parseReferencePlateFilename('Corvette_1978_Night_Master.png'),
      parseReferencePlateFilename('Flores_Kitchen_Sc008_Day_Master.png'),
      parseReferencePlateFilename('Flores_Cat_Day_01_Outfit_Master.png'),
    ];

    const startMs = performance.now();
    const matched = matchParsedPlatesToProject(parsed, pack);
    const elapsedMs = performance.now() - startMs;

    expect(elapsedMs).toBeLessThan(50);
    expect(matched[0]?.matchedHandle).toBe('@Freddie_July_01');
    expect(matched[0]?.resolvedSceneNumbers.length).toBeGreaterThan(0);
    expect(matched[1]?.resolvedSceneNumbers.length).toBeGreaterThan(0);
    expect(matched[3]?.assetType).toBe('pet');
  });

  it('routes Bucket A INT. vehicle cabin into Slot 1 (#FAF5E8 window compositing) freeing Slots 2-3 for Driver & Passenger', () => {
    const resolved = resolveShotFlowReferenceSlots({
      sceneNumber: 22,
      slugline: 'INT. 1978 CORVETTE CABIN - NIGHT',
      shotScaleLabel: 'Two-Shot (50mm)',
      actionText: 'Freddie grips the steering wheel while Chacho leans forward beside him.',
      primaryCharacter: {
        handle: '@Freddie_July_01',
        refId: 'CHAR_FREDDIE',
        kind: 'character',
        label: 'Freddie Flores — Look 01 (Navy striped polo)',
        pdfName: 'Chars.pdf',
        pdfPage: 1,
        filePath: 'Freddie_July_01.png',
        visualDescriptor: 'Freddie in polo',
        negativeSurfaceLock: 'No extra jewelry',
      },
      secondaryCharacter: {
        handle: '@Chacho_1978_01',
        refId: 'CHAR_CHACHO',
        kind: 'character',
        label: 'Uncle Chacho — Look 01 (Guayabera)',
        pdfName: 'Chars.pdf',
        pdfPage: 2,
        filePath: 'Chacho_1978_01.png',
        visualDescriptor: 'Chacho in guayabera',
        negativeSurfaceLock: 'None',
      },
      sceneAndPropIngredients: [
        {
          handle: '@Scene_Queens_Boulevard_01',
          refId: 'LOC_QUEENS',
          kind: 'scene',
          label: 'Queens Boulevard Night',
          pdfName: 'Scenes.pdf',
          pdfPage: 3,
          filePath: 'Scene_Queens_Boulevard_01.png',
          visualDescriptor: 'Rain-slicked nocturnal avenue',
          negativeSurfaceLock: 'None',
        },
        {
          handle: '@Prop_Corvette_01',
          refId: 'PROP_CORVETTE',
          kind: 'prop',
          label: '1978 Corvette Coupe',
          pdfName: 'Scenes.pdf',
          pdfPage: 4,
          filePath: 'Prop_Corvette_01.png',
          visualDescriptor: '1978 Corvette coupe cabin',
          negativeSurfaceLock: 'None',
        },
      ],
    });

    expect(resolved.slots).toHaveLength(3);
    expect(resolved.slots[0]?.handle).toBe('@Prop_Corvette_01');
    expect(resolved.slots[0]?.targetAngle).toBe('interior_cabin');
    expect(resolved.slots[0]?.resolvedAngleCue).toContain('#FAF5E8');
    expect(resolved.slots[1]?.handle).toBe('@Freddie_July_01');
    expect(resolved.slots[2]?.handle).toBe('@Chacho_1978_01');
    expect(resolved.stagingGuide.windowCompositingCue).toContain('#FAF5E8');

    const extOpenHood = resolveShotFlowReferenceSlots({
      sceneNumber: 23,
      slugline: 'EXT. DRIVEWAY - DAY',
      shotScaleLabel: 'Wide Shot (35mm)',
      actionText: 'Freddie pops the open hood and pulls the dipstick in the engine bay.',
      primaryCharacter: {
        handle: '@Freddie_July_01',
        refId: 'CHAR_FREDDIE',
        kind: 'character',
        label: 'Freddie Flores — Look 01 (Navy polo)',
        pdfName: 'Chars.pdf',
        pdfPage: 1,
        filePath: 'Freddie_July_01.png',
        visualDescriptor: 'Freddie',
        negativeSurfaceLock: 'None',
      },
      sceneAndPropIngredients: [
        {
          handle: '@Scene_Driveway_01',
          refId: 'LOC_DRIVEWAY',
          kind: 'scene',
          label: 'Flores Driveway',
          pdfName: 'Scenes.pdf',
          pdfPage: 1,
          filePath: 'Scene_Driveway_01.png',
          visualDescriptor: 'Suburban driveway',
          negativeSurfaceLock: 'None',
        },
        {
          handle: '@Prop_Corvette_01',
          refId: 'PROP_CORVETTE',
          kind: 'prop',
          label: '1978 Corvette Coupe',
          pdfName: 'Scenes.pdf',
          pdfPage: 2,
          filePath: 'Prop_Corvette_01.png',
          visualDescriptor: '1978 Corvette coupe',
          negativeSurfaceLock: 'None',
        },
      ],
    });
    expect(extOpenHood.slots[0]?.handle).toBe('@Scene_Driveway_01');
    expect(extOpenHood.slots[1]?.handle).toBe('@Freddie_July_01');
    expect(extOpenHood.slots[2]?.handle).toBe('@Prop_Corvette_01');
    expect(extOpenHood.slots[2]?.targetAngle).toBe('all_open_rig');
  });

  it('suppresses Bucket B wearables & Bucket C fixed room props, and defers Bucket D handheld props when 2 actors occupy Slots 2-3', () => {
    expect(
      classifyPropRoutingBucket({
        handle: '@Prop_Watch_01',
        label: 'Birthday Gold Wristwatch',
        hasCharactersInFrame: true,
      }),
    ).toBe('baked_on_character');
    expect(
      classifyPropRoutingBucket({
        handle: '@Prop_Portrait_01',
        label: 'Framed Family Portrait on Wall',
        hasCharactersInFrame: true,
      }),
    ).toBe('baked_on_location');
    expect(
      classifyPropRoutingBucket({
        handle: '@Prop_Charcoal_Pad_01',
        label: 'Charcoal Sketchbook',
        hasCharactersInFrame: true,
      }),
    ).toBe('handheld_prop');

    const twoActorsWithProps = resolveShotFlowReferenceSlots({
      sceneNumber: 8,
      slugline: 'INT. FLORES KITCHEN - DAY',
      shotScaleLabel: 'Two-Shot (50mm)',
      actionText:
        'Freddie checks his wristwatch beneath the family portrait on the wall and hands Uncle Tio the porcelain coffee mug.',
      primaryCharacter: {
        handle: '@Freddie_July_01',
        refId: 'CHAR_FREDDIE',
        kind: 'character',
        label: 'Freddie Flores — Look 01 (Navy polo)',
        pdfName: 'Chars.pdf',
        pdfPage: 1,
        filePath: 'Freddie_July_01.png',
        visualDescriptor: 'Freddie',
        negativeSurfaceLock: 'None',
      },
      secondaryCharacter: {
        handle: '@Uncle_Tio_01',
        refId: 'CHAR_TIO',
        kind: 'character',
        label: 'Uncle Tio — Look 01 (Work shirt)',
        pdfName: 'Chars.pdf',
        pdfPage: 2,
        filePath: 'Uncle_Tio_01.png',
        visualDescriptor: 'Uncle Tio',
        negativeSurfaceLock: 'None',
      },
      sceneAndPropIngredients: [
        {
          handle: '@Scene_Flores_Kitchen_01',
          refId: 'LOC_KITCHEN',
          kind: 'scene',
          label: 'Flores Kitchen',
          pdfName: 'Scenes.pdf',
          pdfPage: 1,
          filePath: 'Scene_Flores_Kitchen_01.png',
          visualDescriptor: '1970s kitchen',
          negativeSurfaceLock: 'None',
        },
        {
          handle: '@Prop_Birthday_Watch_01',
          refId: 'PROP_WATCH',
          kind: 'prop',
          label: 'Birthday Wristwatch',
          pdfName: 'Scenes.pdf',
          pdfPage: 2,
          filePath: 'Prop_Birthday_Watch_01.png',
          visualDescriptor: 'Gold wristwatch',
          negativeSurfaceLock: 'None',
        },
        {
          handle: '@Prop_Family_Portrait_01',
          refId: 'PROP_PORTRAIT',
          kind: 'prop',
          label: 'Family Portrait',
          pdfName: 'Scenes.pdf',
          pdfPage: 3,
          filePath: 'Prop_Family_Portrait_01.png',
          visualDescriptor: 'Wall portrait',
          negativeSurfaceLock: 'None',
        },
        {
          handle: '@Prop_Coffee_Mug_01',
          refId: 'PROP_MUG',
          kind: 'prop',
          label: 'Porcelain Coffee Mug',
          pdfName: 'Scenes.pdf',
          pdfPage: 4,
          filePath: 'Prop_Coffee_Mug_01.png',
          visualDescriptor: 'Porcelain mug',
          negativeSurfaceLock: 'None',
        },
      ],
    });

    expect(twoActorsWithProps.slots).toHaveLength(3);
    expect(twoActorsWithProps.slots[1]?.handle).toBe('@Freddie_July_01');
    expect(twoActorsWithProps.slots[2]?.handle).toBe('@Uncle_Tio_01');
    expect(twoActorsWithProps.stagingGuide.suppressedWearables.length).toBeGreaterThan(0);
    expect(twoActorsWithProps.stagingGuide.suppressedRoomProps.length).toBeGreaterThan(0);
    expect(twoActorsWithProps.stagingGuide.deferredHandheldProp?.handle).toBe(
      '@Prop_Coffee_Mug_01',
    );

    const cutaway = build4sPropCutawayInsertSpec({
      deferredProp: twoActorsWithProps.stagingGuide.deferredHandheldProp!,
    });
    expect(cutaway.insertParams.framingPreset).toBe('INSERT_85MM');
    expect(cutaway.insertParams.editorialDurationSec).toBe(4);
    expect(cutaway.insertParams.trackRole).toBe('V2_CUTAWAY');
    expect(cutaway.slot3ManualLink.handle).toBe('@Prop_Coffee_Mug_01');
  });

  it('keeps editable prompt boxes filename-free & @Handle-free while honoring Copy-Time Include @Plate Handles ON/OFF', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const pkg = compileProjectSceneFlowPackage(pack, 1);
    const firstShot = pkg.shots[0]!;

    expect(firstShot.plainDirectionPrompt).not.toMatch(/\.(?:png|jpe?g|webp|pdf)\b/i);
    expect(firstShot.plainDirectionPrompt).not.toMatch(/@[A-Za-z0-9_]+/);

    const copyOff = formatShotPromptForCopy(firstShot, {
      promptMode: 'flow_2d',
      includePlateHandlesOnCopy: false,
    });
    expect(copyOff).toBe(firstShot.plainDirectionPrompt);
    expect(copyOff).not.toMatch(/@[A-Za-z0-9_]+/);

    const copyOn = formatShotPromptForCopy(firstShot, {
      promptMode: 'flow_2d',
      includePlateHandlesOnCopy: true,
    });
    expect(copyOn).toContain('REFERENCE PLATES (MAX 3):');
    expect(copyOn).toContain('@');

    const sceneCopyOff = formatScenePacketForCopy(pkg, {
      promptMode: 'flow_2d',
      includePlateHandlesOnCopy: false,
    });
    expect(sceneCopyOff).not.toMatch(/\.(?:png|pdf)\b/i);
    expect(sceneCopyOff).not.toMatch(/@[A-Za-z0-9_]+/);
  });

  it('computes exact 3840x2160 #FAF5E8 3-column Character Master rects and preserves frozen PDF Python helpers', () => {
    const plan = computeCharacter3ColRects();
    expect(plan.gridLayout).toBe('character_3col');
    expect(plan.canvasWidth).toBe(FLOW_MASTER_WIDTH);
    expect(plan.canvasHeight).toBe(FLOW_MASTER_HEIGHT);
    expect(plan.cells).toHaveLength(3);
    expect(plan.cells[0]?.width).toBe(CHARACTER_3COL_LEFT_WIDTH);
    expect(plan.cells[1]?.width).toBe(CHARACTER_3COL_CENTER_WIDTH);
    expect(plan.cells[2]?.width).toBe(CHARACTER_3COL_RIGHT_WIDTH);
    expect(plan.cells[0]?.height).toBe(CHARACTER_3COL_PANEL_HEIGHT);
    expect(plan.cells[1]!.x - (plan.cells[0]!.x + plan.cells[0]!.width)).toBe(FLOW_MASTER_GUTTER_PX);
    expect(plan.cells[2]!.x - (plan.cells[1]!.x + plan.cells[1]!.width)).toBe(FLOW_MASTER_GUTTER_PX);
    expect(plan.cells[2]!.x + plan.cells[2]!.width + 72).toBe(3840);

    expect(STATIC_FLOW_MASTER_16X9_PILLOW_CODE).toContain('def flatten_to_faf5e8(');
    expect(STATIC_FLOW_MASTER_16X9_PILLOW_CODE).toContain('def compose_character_3col_master_16x9(');
    expect(STATIC_FLOW_MASTER_16X9_PILLOW_CODE).toContain('def compose_flow_master_grid_3x2_16x9(');
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('def build_character_reference_pdf(');
    expect(STATIC_SCENE_SHEET_PDF_CODE).toContain('def build_scene_reference_pdf(');
  });
});
