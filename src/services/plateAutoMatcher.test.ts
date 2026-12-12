// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  compileProjectSceneFlowPackage,
  compileStandaloneSceneFlowQueueList,
  formatScenePacketForCopy,
  formatShotPromptForCopy,
} from '../lib/googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import {
  buildSlotRecordFromSnapshot,
  exportSaveSlotToJson,
  parseImportedSaveSlotJson,
} from '../lib/saveSlotStore';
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
  collectSceneRequiredPlates,
  detectCoPresentCharactersInShot,
  formatUnlinkedPlateDisplay,
  isHeroVehicleSubject,
  matchParsedPlatesToProject,
  parseReferencePlateFilename,
  parseSceneRangesFromToken,
  prettifySlugLabelIfNeeded,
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

  it('classifies Framed/Sepia Portrait & _Prop_Master plates as props (never living characters) across portrait scenes [6, 20, 24, 53, 95, 104, 132]', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const sepiaPortrait = parseReferencePlateFilename(
      'Wilfredo_Matilda_Look01_Sepia_Portrait_Master.png',
    );
    const schoolPortraits = parseReferencePlateFilename(
      'Flores_Family_School_Framed_Portrait_Prop_Master.png',
    );
    const castilloPortrait = parseReferencePlateFilename(
      'Castillo_Framed_Office_Portrait_Master.png',
    );

    expect(sepiaPortrait.assetType).toBe('props');
    expect(sepiaPortrait.isPortraitProp).toBe(true);
    expect(sepiaPortrait.humanBadgeLabel).toContain('Portrait Prop');

    expect(schoolPortraits.assetType).toBe('props');
    expect(schoolPortraits.isPortraitProp).toBe(true);

    expect(castilloPortrait.assetType).toBe('props');
    expect(castilloPortrait.isPortraitProp).toBe(true);

    const matched = matchParsedPlatesToProject(
      [sepiaPortrait, schoolPortraits, castilloPortrait],
      pack,
    );
    // Must match @Portrait_* prop masters and NEVER bind to standing character plates
    expect(matched[0]?.matchedHandle).toBe('@Portrait_Wilfredo_Matilda_01');
    expect(matched[0]?.resolvedSceneNumbers).toEqual(expect.arrayContaining([6, 24, 132]));
    expect(matched[1]?.matchedHandle).toBe('@Portrait_Flores_Family_01');
    expect(matched[1]?.resolvedSceneNumbers).toEqual(expect.arrayContaining([20]));
    expect(matched[2]?.matchedHandle).toBe('@Portrait_Castillo_Official_01');
    expect(matched[2]?.resolvedSceneNumbers).toEqual(expect.arrayContaining([53, 95, 104]));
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

  it('forwards linkedPlatesById, manual slot links, and target angles through compileProjectSceneFlowPackage and honors includePlateHandlesOnCopy in standalone queue list', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const basePkg = compileProjectSceneFlowPackage(pack, 1);
    const firstShot = basePkg.shots[0]!;

    const updatedPack = {
      ...pack,
      includePlateHandlesOnCopy: false,
      linkedPlatesById: {
        'linked-freddie-plate': {
          plateId: 'linked-freddie-plate',
          assetId: `${pack.projectId}::PLATE::linked-freddie-plate`,
          filename: 'Freddie_Plate19_Sc001_Makeover_Outfit_Master.png',
          humanBadgeLabel: 'Plate #19 · Freddie (Makeover)',
          assetType: 'character' as const,
          subjectName: 'Freddie',
          shortLookLabel: 'Makeover',
          lightingClock: 'OUTFIT' as const,
          plateNumber: '#19',
          sceneNumbers: [1],
          matchedHandle: '@Freddie_July_01' as const,
          width: 3840,
          height: 2160,
          byteSize: 2_400_000,
          mimeType: 'image/png',
          updatedAtIso: '2026-12-09T00:00:00.000Z',
        },
      },
      shotManualSlotLinksByShotId: {
        [firstShot.shotId]: {
          2: {
            handle: '@Freddie_July_01' as const,
            label: 'Freddie Plate #19 Custom',
            humanDisplayBadge: 'Plate #19 · Freddie (Makeover)',
            masterFilename: 'Freddie_Plate19_Sc001_Makeover_Outfit_Master.png',
            lightingClock: 'OUTFIT' as const,
            linkedAssetId: `${pack.projectId}::PLATE::linked-freddie-plate`,
            isVehicleOrCabinSubject: false,
          },
        },
      },
      sceneManualSlotLinksByScene: {
        2: {
          1: {
            handle: '@Scene_Flores_Kitchen_01' as const,
            label: 'Flores Kitchen Custom',
            humanDisplayBadge: 'Day Master · Flores Kitchen',
            masterFilename: 'Flores_Kitchen_Day_Master.png',
            lightingClock: 'DAY' as const,
            isVehicleOrCabinSubject: false,
          },
        },
      },
      shotSlotTargetAnglesByShotId: {
        [firstShot.shotId]: {
          1: 'all_open_rig' as const,
        },
      },
    };

    const pkg1 = compileProjectSceneFlowPackage(updatedPack, 1);
    const shot1 = pkg1.shots[0]!;
    expect(shot1.hasArtistEdits).toBe(true);
    expect(shot1.flowReferenceSlots[1]?.humanDisplayBadge).toBe('Plate #19 · Freddie (Makeover)');
    expect(shot1.flowReferenceSlots[1]?.masterFilename).toBe(
      'Freddie_Plate19_Sc001_Makeover_Outfit_Master.png',
    );
    expect(shot1.flowReferenceSlots[0]?.targetAngle).toBe('all_open_rig');

    const copyWithHandles = formatShotPromptForCopy(shot1, {
      promptMode: 'flow_2d',
      includePlateHandlesOnCopy: true,
    });
    expect(copyWithHandles).toContain('Plate #19 · Freddie (Makeover)');

    const queueOff = compileStandaloneSceneFlowQueueList(pkg1, undefined, {
      includePlateHandlesOnCopy: false,
    });
    expect(queueOff).not.toMatch(/\.(?:png|jpe?g|webp|pdf)\b/i);
    expect(queueOff).not.toMatch(/@[A-Za-z0-9_]+/);

    const pkg2 = compileProjectSceneFlowPackage(updatedPack, 2);
    expect(pkg2.shots[0]?.flowReferenceSlots[0]?.humanDisplayBadge).toBe(
      'Day Master · Flores Kitchen',
    );
  });

  it('routes SC085 Day Corvette cabin and SC091 Night Corvette cabin with #FAF5E8 compositing and strict Day vs Night plates', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const pkg85 = compileProjectSceneFlowPackage(pack, 85);
    const pkg91 = compileProjectSceneFlowPackage(pack, 91);

    expect(pkg85.lightingClock).toBe('DAY');
    expect(pkg91.lightingClock).toBe('NIGHT');

    const shot85 = pkg85.shots[0]!;
    const shot91 = pkg91.shots[0]!;
    expect(shot85.flowReferenceSlots[0]?.isVehicleOrCabinSubject).toBe(true);
    expect(shot85.flowReferenceSlots[0]?.masterFilename.endsWith('_Day_Master.png')).toBe(true);
    expect(shot85.stagingGuide.windowCompositingCue).toContain('#FAF5E8');

    expect(shot91.flowReferenceSlots[0]?.isVehicleOrCabinSubject).toBe(true);
    expect(shot91.flowReferenceSlots[0]?.masterFilename.endsWith('_Night_Master.png')).toBe(true);
    expect(shot91.stagingGuide.windowCompositingCue).toContain('#FAF5E8');
  });

  it('round-trips linkedPlatesById, manual slot links, target angles, and includePlateHandlesOnCopy through saveSlotStore export/import', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const customizedPack = {
      ...pack,
      includePlateHandlesOnCopy: false,
      linkedPlatesById: {
        'plate-1': {
          plateId: 'plate-1',
          assetId: `${pack.projectId}::PLATE::plate-1`,
          filename: 'Corvette_Night_Master.png',
          humanBadgeLabel: 'Night Master · Corvette',
          assetType: 'vehicle' as const,
          subjectName: 'Corvette',
          shortLookLabel: '',
          lightingClock: 'NIGHT' as const,
          sceneNumbers: [85, 91],
          matchedHandle: '@Prop_Corvette_01' as const,
          width: 3840,
          height: 2160,
          byteSize: 2_200_000,
          mimeType: 'image/png',
          updatedAtIso: '2026-12-09T00:00:00.000Z',
        },
      },
      shotManualSlotLinksByShotId: {
        SC001_SH01: {
          1: {
            handle: '@Prop_Corvette_01' as const,
            label: 'Corvette Night Master',
            humanDisplayBadge: 'Night Master · Corvette',
            masterFilename: 'Corvette_Night_Master.png',
            lightingClock: 'NIGHT' as const,
            isVehicleOrCabinSubject: true,
          },
        },
      },
      sceneManualSlotLinksByScene: {
        91: {
          1: {
            handle: '@Prop_Corvette_01' as const,
            label: 'Corvette Night Master',
            humanDisplayBadge: 'Night Master · Corvette',
            masterFilename: 'Corvette_Night_Master.png',
            lightingClock: 'NIGHT' as const,
            isVehicleOrCabinSubject: true,
          },
        },
      },
      shotSlotTargetAnglesByShotId: {
        SC001_SH01: {
          1: 'interior_cabin' as const,
        },
      },
    };

    const slotRecord = buildSlotRecordFromSnapshot({
      slotId: 'slot-1',
      slotLabel: 'Slot 1',
      saveName: 'Roundtrip Audit Save',
      snapshot: {
        schemaVersion: '2.2.0',
        activeProjectId: customizedPack.projectId,
        selectedSceneNumber: 91,
        flowMode: 'OMNI_FLASH_15S_720P',
        projects: [customizedPack],
        savedAtIso: '2026-12-09T00:00:00.000Z',
      },
    });

    const json = exportSaveSlotToJson(slotRecord);
    const parsed = parseImportedSaveSlotJson(json);
    const restoredProj = parsed.snapshot.projects[0]!;

    expect(restoredProj.includePlateHandlesOnCopy).toBe(false);
    expect(restoredProj.linkedPlatesById?.['plate-1']?.humanBadgeLabel).toBe(
      'Night Master · Corvette',
    );
    expect(restoredProj.shotManualSlotLinksByShotId?.['SC001_SH01']?.[1]?.masterFilename).toBe(
      'Corvette_Night_Master.png',
    );
    expect(restoredProj.sceneManualSlotLinksByScene?.[91]?.[1]?.handle).toBe('@Prop_Corvette_01');
    expect(restoredProj.shotSlotTargetAnglesByShotId?.['SC001_SH01']?.[1]).toBe(
      'interior_cabin',
    );
  });

  it('keeps vehicle-named keys and dealership locations out of Hero Vehicles and prettifies Canonical Prop Sheet slugs', () => {
    expect(
      isHeroVehicleSubject(
        '@Prop_69_Oldsmobile_Keys_01',
        'Canonical Prop Sheet (fh-69-oldsmobile-keys-01)',
      ),
    ).toBe(false);
    expect(
      isHeroVehicleSubject(
        '@Grober_Chevrolet_01',
        'Grober Chevrolet Showroom, Office & Harbor Blvd Lot',
      ),
    ).toBe(false);
    expect(
      isHeroVehicleSubject(
        '@Corvette_Stingray_Yellow_01',
        '1981 Canary Yellow Corvette Stingray',
      ),
    ).toBe(true);
    expect(
      classifyPropRoutingBucket({
        handle: '@Prop_69_Oldsmobile_Keys_01',
        label: 'Canonical Prop Sheet (fh-69-oldsmobile-keys-01)',
        hasCharactersInFrame: true,
      }),
    ).toBe('handheld_prop');
    expect(prettifySlugLabelIfNeeded('Canonical Prop Sheet (fh-69-oldsmobile-keys-01)')).toBe(
      'Flores House — 69 Oldsmobile Keys',
    );
  });

  it('collectSceneRequiredPlates deduplicates plates, respects 4-Bucket ordering, and resolves full untruncated filenames', () => {
    const mockScenePackage: Parameters<typeof collectSceneRequiredPlates>[0] = {
      sceneNumber: 1,
      slugline: 'INT. SISTERS’ BEDROOM — DAY',
      shots: [
        {
          shotId: 'SC001_SH01',
          flowReferenceSlots: [
            {
              slotNumber: 1,
              slotRole: 'location_master',
              roleLabel: 'Location Master',
              handle: '@Scene_Flores_House_Day_01',
              label: 'Flores House Interior Day',
              humanDisplayBadge: 'Day Master · Flores House',
              masterFilename: 'Flores_House_Day_Master.png',
              fullFileName: 'Flores_House_01_Sc001_004_Day_Master.png',
              lightingClock: 'DAY',
              targetAngle: 'auto',
              resolvedAngleCue: 'standard wide angle',
              isVehicleOrCabinSubject: false,
              isLinkedFile: true,
            },
            {
              slotNumber: 2,
              slotRole: 'character_primary_master',
              roleLabel: 'Character 1 Outfit Master',
              handle: '@Lorene_Day_Look',
              label: 'Lorene Flores (Day Outfit)',
              humanDisplayBadge: 'Plate #01 · Lorene Flores (Day Outfit)',
              masterFilename: 'Lorene_Flores_Day_Outfit_Master.png',
              fullFileName: 'Lorene_Flores_01_Sc001_004_011_1981_Home_And_Travel_Day_Master.png',
              lightingClock: 'OUTFIT',
              targetAngle: 'auto',
              resolvedAngleCue: 'chest medium shot',
              isVehicleOrCabinSubject: false,
              isLinkedFile: true,
            },
          ],
        },
        {
          shotId: 'SC001_SH15',
          flowReferenceSlots: [
            {
              slotNumber: 1,
              slotRole: 'location_master',
              roleLabel: 'Location Master',
              handle: '@Scene_Flores_House_Day_01',
              label: 'Flores House Interior Day',
              humanDisplayBadge: 'Day Master · Flores House',
              masterFilename: 'Flores_House_Day_Master.png',
              fullFileName: 'Flores_House_01_Sc001_004_Day_Master.png',
              lightingClock: 'DAY',
              targetAngle: 'auto',
              resolvedAngleCue: 'two-shot wide angle',
              isVehicleOrCabinSubject: false,
              isLinkedFile: true,
            },
            {
              slotNumber: 2,
              slotRole: 'character_primary_master',
              roleLabel: 'Character 1 Outfit Master',
              handle: '@Lorene_Day_Look',
              label: 'Lorene Flores (Day Outfit)',
              humanDisplayBadge: 'Plate #01 · Lorene Flores (Day Outfit)',
              masterFilename: 'Lorene_Flores_Day_Outfit_Master.png',
              fullFileName: 'Lorene_Flores_01_Sc001_004_011_1981_Home_And_Travel_Day_Master.png',
              lightingClock: 'OUTFIT',
              targetAngle: 'auto',
              resolvedAngleCue: 'two-shot left profile',
              isVehicleOrCabinSubject: false,
              isLinkedFile: true,
            },
            {
              slotNumber: 3,
              slotRole: 'character_secondary_master',
              roleLabel: 'Character 2 Outfit Master',
              handle: '@Esperanza_01',
              label: 'Esperanza Flores (Look 01)',
              humanDisplayBadge: 'Plate #01 · Esperanza Flores (Look 01)',
              masterFilename: 'Esperanza_Flores_Outfit_Master.png',
              fullFileName: 'Esperanza_Flores_01_Sc001_004_Look_01_Master.png',
              lightingClock: 'OUTFIT',
              targetAngle: 'auto',
              resolvedAngleCue: 'two-shot right profile',
              isVehicleOrCabinSubject: false,
              isLinkedFile: false,
            },
          ],
          stagingGuide: {
            deferredHandheldProp: {
              handle: '@Prop_Aviator_Snoopy_01',
              label: 'Goggled Aviator Snoopy Plush',
              propsMasterFilename: 'Flores_House_Sc001_Props_Master.png',
              characterHandle: '@Lorene_Day_Look',
              characterLabel: 'Lorene Flores',
            },
          },
        },
      ],
      roadmap: {
        propIngredients: [
          {
            handle: '@Prop_Aviator_Snoopy_01',
            label: 'Single Goggled Pilot Snoopy',
            visualDescriptor: 'Vintage 1980s Peanuts Aviator Snoopy plush with stitched leatherette brown flight goggles',
          },
        ],
      },
    };

    const plates = collectSceneRequiredPlates(mockScenePackage);

    // Verify deduplication: @Scene_Flores_House_Day_01 appears only once even though present in SH01 and SH15
    const locPlates = plates.filter((p) => p.handle === '@Scene_Flores_House_Day_01');
    expect(locPlates.length).toBe(1);

    // Verify ordering: Location -> Character -> Vehicles/Pets -> Props
    const assetTypes = plates.map((p) => p.assetType);
    expect(assetTypes).toEqual(['location', 'character', 'character', 'props']);

    // Verify full untruncated filenames (zero bare #01 or ellipsis)
    const lorenePlate = plates.find((p) => p.handle === '@Lorene_Day_Look');
    expect(lorenePlate?.fullFileName).toBe(
      'Lorene_Flores_01_Sc001_004_011_1981_Home_And_Travel_Day_Master.png',
    );
    expect(lorenePlate?.fullFileName).not.toContain('…');
    expect(lorenePlate?.fullFileName).not.toBe('#01');

    const snoopyPlate = plates.find((p) => p.handle === '@Prop_Aviator_Snoopy_01');
    expect(snoopyPlate).toBeDefined();
    expect(snoopyPlate?.assetType).toBe('props');
    expect(snoopyPlate?.fullFileName).toBe('Flores_House_Sc001_Props_Master.png');
  });

  it('detectCoPresentCharactersInShot detects onscreen acting cast and triggers 3-slot overflow', () => {
    const characters = [
      { handle: '@Lorene_Day_Look' as const, label: 'Lorene Flores — 12-Year-Old Sister (Look 01)' },
      { handle: '@Esperanza_01' as const, label: 'Esperanza Flores — 14-Year-Old Sister (Look 01)' },
      { handle: '@Freddie_July_01' as const, label: 'Freddie Flores — Protagonist (Look 01)' },
    ];

    const detected = detectCoPresentCharactersInShot({
      actionText:
        'Esperanza (14) kneeling by suitcase left while Lorene (12) hugs single goggled Aviator Snoopy to her chest right',
      dialogueText: 'LORENE: Just the pilot one, Mama!',
      characterIngredients: characters,
      primaryCharacterHandle: '@Lorene_Day_Look',
    });

    expect(detected).not.toBeNull();
    expect(detected?.handle).toBe('@Esperanza_01');

    // formatUnlinkedPlateDisplay produces clean untruncated display string
    const unlinkedDisplay = formatUnlinkedPlateDisplay(
      '@Esperanza_01',
      'Esperanza_Flores_01_Sc001_Look_01_Master.png',
    );
    expect(unlinkedDisplay).toBe(
      'Unlinked / Needed: @Esperanza_01 (Esperanza_Flores_01_Sc001_Look_01_Master.png)',
    );
    expect(unlinkedDisplay).not.toContain('…');
    expect(unlinkedDisplay).not.toContain('#01');
  });

  it('recognizes Esperanza acting in SC001_SH15 and cleanly defers handheld prop without slot collisions', () => {
    const defaultProject = buildDefaultGoldStandardProjectPack();
    const sc001Pkg = compileProjectSceneFlowPackage(defaultProject, 1);
    expect(sc001Pkg).toBeDefined();

    // Find SC001_SH15 (which corresponds to cut 11A in the 17-cut list)
    const sh15 = sc001Pkg.shots.find((s) => s.shotId === 'SC001_SH15');
    expect(sh15).toBeDefined();

    if (sh15) {
      const boundHandles = sh15.flowReferenceSlots.map((s) => s.handle);
      expect(boundHandles).toContain('@Esperanza_01');

      // 4-Bucket overflow is triggered: Aviator Snoopy is deferred to close-up cutaway
      expect(sh15.stagingGuide.deferredHandheldProp).not.toBeNull();
      expect(sh15.stagingGuide.deferredHandheldProp?.handle).toBe('@Aviator_Snoopy_01');

      // The 4s insert spec builds a clean 85mm close-up cutaway without slot collisions
      const cutawaySpec = build4sPropCutawayInsertSpec({
        deferredProp: sh15.stagingGuide.deferredHandheldProp!,
      });
      expect(cutawaySpec.insertParams.title).toMatch(/Aviator Snoopy|Pilot Beagle/i);
      expect(cutawaySpec.slot3ManualLink.masterFilename).toContain('Props_Master.png');
    }
  });

  it('enforces 1:1 shot prompt vs Reference Sheet character parity across all 135 scenes (zero phantom leaks)', () => {
    const defaultProject = buildDefaultGoldStandardProjectPack();

    // 1. Spot-check previously mismatched shots in Scenes 1, 2, 3, 68, 75, 92
    const sc001 = compileProjectSceneFlowPackage(defaultProject, 1);
    const sh12 = sc001.shots.find((s) => s.shotId === 'SC001_SH12')!;
    expect(sh12.flowReferenceSlots.map((s) => s.handle)).toEqual([
      '@Flores_Parents_Bedroom_01',
      '@Irene_01',
    ]);
    expect(sh12.compiledFlowPrompt).not.toContain('@Lorene_01');
    expect(sh12.compiledFlowPrompt).not.toMatch(/softly visible in background depth/i);

    const sh13 = sc001.shots.find((s) => s.shotId === 'SC001_SH13')!;
    expect(sh13.flowReferenceSlots.map((s) => s.handle)).toEqual([
      '@Flores_Hallway_01',
      '@Flores_Cat_01',
    ]);
    expect(sh13.compiledFlowPrompt).not.toContain('@Irene_01');
    expect(sh13.compiledFlowPrompt).not.toMatch(/softly visible in background depth/i);

    const sh15 = sc001.shots.find((s) => s.shotId === 'SC001_SH15')!;
    expect(sh15.compositionLabel).toBe('Shared Two-Shot');
    expect(sh15.flowReferenceSlots.map((s) => s.handle)).toEqual([
      '@Flores_Sisters_Bedroom_01',
      '@Lorene_01',
      '@Esperanza_01',
    ]);
    expect(sh15.compiledFlowPrompt).not.toMatch(/softly visible in background depth/i);

    const sh16 = sc001.shots.find((s) => s.shotId === 'SC001_SH16')!;
    expect(sh16.flowReferenceSlots.map((s) => s.handle)).toEqual([
      '@Flores_Sisters_Bedroom_01',
      '@Aviator_Snoopy_01',
    ]);
    expect(sh16.compiledFlowPrompt).not.toMatch(/softly visible in background depth/i);

    const sc002 = compileProjectSceneFlowPackage(defaultProject, 2);
    const sc2Landesman = sc002.shots.find((s) => s.shotId === 'SC002_SH07')!;
    expect(sc2Landesman.flowReferenceSlots.map((s) => s.handle)).toEqual([
      '@Santa_Amelia_Art_Room_01',
      '@Mr_Landesman_01',
    ]);
    expect(sc2Landesman.compiledFlowPrompt).not.toContain('@Freddie_');
    expect(sc2Landesman.compiledFlowPrompt).not.toMatch(/bare watchless left wrist/i);

    const sc2Freddie = sc002.shots.find((s) => s.shotId === 'SC002_SH09')!;
    expect(sc2Freddie.deliveryType).toBe('silent');
    expect(sc2Freddie.flowReferenceSlots.map((s) => s.handle)).toEqual([
      '@Santa_Amelia_Art_Room_01',
      '@Freddie_June_Plaid_02',
    ]);

    const sc003 = compileProjectSceneFlowPackage(defaultProject, 3);
    const sc3Cat = sc003.shots.find((s) => s.shotId === 'SC003_SH12')!;
    expect(sc3Cat.flowReferenceSlots.map((s) => s.handle)).toEqual([
      '@Flores_Bedroom_01',
      '@Flores_Cat_01',
    ]);
    expect(sc3Cat.compiledFlowPrompt).not.toContain('@Freddie_');

    for (const [sceneNum, shotId] of [
      [68, 'SC068_SH09'],
      [75, 'SC075_SH07'],
      [92, 'SC092_SH08'],
    ] as const) {
      const pkg = compileProjectSceneFlowPackage(defaultProject, sceneNum);
      const sh = pkg.shots.find((s) => s.shotId === shotId)!;
      expect(sh.flowReferenceSlots.some((s) => s.handle.startsWith('@Freddie_'))).toBe(true);
    }

    // 2. Full 135-scene invariant sweep: zero ensemble leaks on non-group shots, zero cat+human slots,
    //    zero listener-reaction onscreen speaker collisions, zero @Handles absent from Reference Sheet slots,
    //    and zero Freddie watch-clause leaks onto non-Freddie shots.
    for (let scNum = 1; scNum <= 135; scNum += 1) {
      const pkg = compileProjectSceneFlowPackage(defaultProject, scNum);
      for (const sh of pkg.shots) {
        const slotHandles = new Set<string>(sh.flowReferenceSlots.map((s) => s.handle));
        const charSlots = sh.flowReferenceSlots.filter(
          (s) =>
            s.slotRole === 'character_primary_master' ||
            s.slotRole === 'character_secondary_master',
        );

        if (sh.compositionLabel !== 'Ensemble Group Tableau') {
          expect(sh.compiledFlowPrompt).not.toMatch(/softly visible in background depth/i);
        }
        if (sh.compositionLabel === 'Isolated Single') {
          expect(charSlots.length).toBeLessThanOrEqual(1);
        }
        if (charSlots.some((s) => /^@Flores_Cat/i.test(s.handle))) {
          expect(charSlots.length).toBe(1);
        }
        if (/Silent Listener Reaction/i.test(sh.title)) {
          expect(sh.deliveryType).not.toBe('onscreen');
        }
        const promptHandles = Array.from(
          new Set(sh.compiledFlowPrompt.match(/@[A-Za-z0-9_]+/g) ?? []),
        );
        for (const ph of promptHandles) {
          if (slotHandles.size > 0) {
            expect(slotHandles.has(ph)).toBe(true);
          }
        }
        const hasFreddieSlot = sh.flowReferenceSlots.some((s) => s.handle.startsWith('@Freddie_'));
        const hasWatchPropSlot = sh.flowReferenceSlots.some(
          (s) => s.handle === '@Callen_10th_Watch_01',
        );
        if (!hasFreddieSlot && !hasWatchPropSlot) {
          expect(sh.compiledFlowPrompt).not.toMatch(/bare watchless left wrist|scratched.*wristwatch/i);
        }
      }
    }
  });

  it('propagates manual Slot 2 character plate overrides into compiledFlowPrompt and guards scene-bubble Freddie leaks', () => {
    const defaultProject = buildDefaultGoldStandardProjectPack();
    const projectWithOverride = {
      ...defaultProject,
      shotManualSlotLinksByShotId: {
        ...defaultProject.shotManualSlotLinksByShotId,
        SC001_SH12: {
          2: {
            slotNumber: 2 as const,
            plateId: 'manual-jose-slot2',
            handle: '@Jose_01' as const,
            label: 'Jose Flores',
            humanDisplayBadge: 'Plate #01 · Jose Flores',
            masterFilename: 'Jose_01_Outfit_Master.png',
            lightingClock: 'OUTFIT' as const,
          },
        },
      },
      scenePromptBubblesByScene: {
        ...defaultProject.scenePromptBubblesByScene,
        1: [
          {
            id: 'char_freddie_watchless_pre28',
            category: 'character_look' as const,
            label: 'Freddie Watchless Wrist',
            artistDescription: 'Bare left wrist pre-Scene 28.',
            promptClause: 'Freddie maintains a bare watchless left wrist.',
            authorityMode: 'blend_both' as const,
          },
          {
            id: 'custom_lighting_note',
            category: 'location_lighting' as const,
            label: 'Morning Sun',
            artistDescription: 'Warm morning sunlight.',
            promptClause: 'Soft morning sun through linen curtains.',
            authorityMode: 'blend_both' as const,
          },
        ],
      },
    };
    const sc001WithOverride = compileProjectSceneFlowPackage(projectWithOverride, 1);

    const sh12 = sc001WithOverride.shots.find((s) => s.shotId === 'SC001_SH12')!;
    // Manual Slot 2 swap to @Jose_01 must replace @Irene_01 in BOTH slots and compiled prompt
    expect(sh12.flowReferenceSlots.map((s) => s.handle)).toContain('@Jose_01');
    expect(sh12.compiledFlowPrompt).toContain('@Jose_01');
    expect(sh12.compiledFlowPrompt).not.toContain('@Irene_01');
    expect(sh12.characterIngredient?.handle).toBe('@Jose_01');
    // Scene-level Freddie watch bubble must NOT leak onto non-Freddie shots (SC001_SH12 or SC001_SH13)
    expect(sh12.compiledFlowPrompt).not.toMatch(/bare watchless left wrist/i);
    const sh13 = sc001WithOverride.shots.find((s) => s.shotId === 'SC001_SH13')!;
    expect(sh13.compiledFlowPrompt).not.toMatch(/bare watchless left wrist/i);
  });

  it('uses scale-aware background/doorway geography cues on 24-65mm non-insert shots and reserves tabletop cues strictly for tactile inserts', () => {
    const bedroomIng = {
      handle: '@Flores_Bedroom_01' as const,
      refId: 'LOC_BEDROOM',
      kind: 'scene' as const,
      label: 'Flores Bedroom',
      pdfName: 'Scenes.pdf',
      pdfPage: 1,
      filePath: 'Flores_Bedroom_01.png',
      visualDescriptor: 'Painted oak bedroom walls and doorway',
      negativeSurfaceLock: 'No extra modern furniture',
    };
    const mcuResolved = resolveShotFlowReferenceSlots({
      sceneNumber: 1,
      slugline: 'INT. FLORES BEDROOM - DAY',
      shotScaleLabel: 'Medium Close-Up (50mm)',
      compositionLabel: 'Single',
      isTactileInsert: false,
      actionText: 'Freddie reacts quietly near the doorway.',
      primaryCharacter: {
        handle: '@Freddie_July_01',
        refId: 'CHAR_FREDDIE',
        kind: 'character',
        label: 'Freddie Flores — Look 01 (Navy striped polo)',
        pdfName: 'Chars.pdf',
        pdfPage: 1,
        filePath: 'Freddie_July_01.png',
        visualDescriptor: 'Freddie in polo',
        negativeSurfaceLock: 'None',
      },
      sceneAndPropIngredients: [bedroomIng],
    });
    expect(mcuResolved.slots[0]?.resolvedAngleCue).toContain(
      'eye-level background wall and doorway depth plane',
    );
    expect(mcuResolved.slots[0]?.resolvedAngleCue).not.toContain('tabletop');

    const insertResolved = resolveShotFlowReferenceSlots({
      sceneNumber: 1,
      slugline: 'INT. FLORES BEDROOM - DAY',
      shotScaleLabel: 'Extreme Close-Up (85mm)',
      compositionLabel: 'Tactile Insert',
      isTactileInsert: true,
      actionText: 'Fingers touch the desk.',
      primaryCharacter: null,
      sceneAndPropIngredients: [bedroomIng],
    });
    expect(insertResolved.slots[0]?.resolvedAngleCue).toContain('tabletop');
  });
});
