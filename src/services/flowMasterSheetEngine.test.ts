// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { compileProjectSceneFlowPackage } from '../lib/googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import {
  STATIC_CHARACTER_SHEET_PDF_CODE,
  STATIC_FLOW_MASTER_16X9_PILLOW_CODE,
  STATIC_SCENE_SHEET_PDF_CODE,
  buildCharacterSheetChatPromptPackage,
  buildSceneSheetChatPromptPackage,
} from '../lib/referenceSheetPromptBuilder';
import {
  FLOW_MASTER_BG_HEX,
  FLOW_MASTER_BG_RGB,
  FLOW_MASTER_GUTTER_PX,
  FLOW_MASTER_HEIGHT,
  FLOW_MASTER_WIDTH,
  FLOW_PDF_REJECTION_TOAST,
  FLOW_TALL_STRIP_BANNER_MESSAGE,
  buildFlowMasterId,
  buildMasterSheetFilename,
  computeMasterGridCellRects,
  computeTallVerticalStripBandRects,
  detectTallVerticalStrip,
  formatShortSceneLocation,
  parseSceneLightingClock,
  resolveShotFlowReferenceSlots,
} from './flowMasterSheetEngine';
import { auditCompiledSceneRenderSafety } from './renderSafetyAuditor';

describe('flowMasterSheetEngine — 16:9 Pure-Artwork Master PNG Engine & 135-Scene Routing', () => {
  it('enforces exact 3840x2160 #FAF5E8 constants, PDF rejection toast, and tall-strip repacker banner', () => {
    expect(FLOW_MASTER_WIDTH).toBe(3840);
    expect(FLOW_MASTER_HEIGHT).toBe(2160);
    expect(FLOW_MASTER_GUTTER_PX).toBe(32);
    expect(FLOW_MASTER_BG_HEX).toBe('#FAF5E8');
    expect(FLOW_MASTER_BG_RGB).toEqual([250, 245, 232]);

    expect(FLOW_PDF_REJECTION_TOAST).toBe(
      'Google Flow accepts image plates only (.png/.jpg/.webp). Export or attach the 16:9 Pure-Artwork Master .png instead of the PDF packet.',
    );
    expect(FLOW_TALL_STRIP_BANNER_MESSAGE).toBe(
      'Tall vertical strip detected — Flow will shrink its details. Click [Repack into 16:9 Pure-Artwork Master PNG] to keep full 4K sharpness.',
    );
  });

  it('parses DAY, DUSK, and NIGHT lighting clocks and concise sidebar scene locations', () => {
    expect(parseSceneLightingClock('INT. CORVETTE SHOWROOM - DAY')).toBe('DAY');
    expect(parseSceneLightingClock('EXT. QUEENS STREET - SUNSET')).toBe('DUSK');
    expect(parseSceneLightingClock('INT. CORVETTE CABIN - LATE NIGHT')).toBe('NIGHT');
    expect(parseSceneLightingClock('INT. KITCHEN - CONTINUOUS', undefined, true)).toBe('NIGHT');

    expect(formatShortSceneLocation('INT. CORVETTE SHOWROOM - DAY')).toBe('Corvette Showroom');
    expect(formatShortSceneLocation('EXT. NYC SUBWAY PLATFORM - NIGHT')).toContain('NYC');
  });

  it('strictly separates Day vs Night Master PNGs and falls back DUSK to _Day_Master.png unless explicit Dusk Master exists', () => {
    const charMaster = buildMasterSheetFilename({
      handle: '@Freddie_July_01',
      kind: 'character',
      lightingClock: 'OUTFIT',
    });
    expect(charMaster.masterFilename).toBe('Freddie_July_01_Outfit_Master.png');
    expect(charMaster.effectiveClock).toBe('OUTFIT');

    const dayMaster = buildMasterSheetFilename({
      handle: '@Prop_Corvette_Day_01',
      kind: 'prop',
      lightingClock: 'DAY',
    });
    expect(dayMaster.masterFilename).toBe('Prop_Corvette_Day_Master.png');
    expect(dayMaster.effectiveClock).toBe('DAY');

    const nightMaster = buildMasterSheetFilename({
      handle: '@Prop_Corvette_Day_01',
      kind: 'prop',
      lightingClock: 'NIGHT',
    });
    expect(nightMaster.masterFilename).toBe('Prop_Corvette_Night_Master.png');
    expect(nightMaster.effectiveClock).toBe('NIGHT');

    const duskFallback = buildMasterSheetFilename({
      handle: '@Loc_Showroom_01',
      kind: 'scene',
      lightingClock: 'DUSK',
    });
    expect(duskFallback.masterFilename).toBe('Loc_Showroom_Day_Master.png');
    expect(duskFallback.effectiveClock).toBe('DAY');

    const duskId = buildFlowMasterId('@Loc_Showroom_01', 'DUSK');
    const explicitDusk = buildMasterSheetFilename({
      handle: '@Loc_Showroom_01',
      kind: 'scene',
      lightingClock: 'DUSK',
      availableMasterSheets: {
        [duskId]: {
          masterId: duskId,
          handle: '@Loc_Showroom_01',
          label: 'Corvette Showroom (Dusk)',
          assetGroupKind: 'location',
          masterFilename: 'Loc_Showroom_Dusk_Master.png',
          lightingClock: 'DUSK',
          gridLayout: '3x2',
          plateCount: 6,
          width: 3840,
          height: 2160,
          byteSize: 2_400_000,
          mimeType: 'image/png',
          updatedAtIso: '2026-12-09T00:00:00.000Z',
        },
      },
    });
    expect(explicitDusk.masterFilename).toBe('Loc_Showroom_Dusk_Master.png');
    expect(explicitDusk.effectiveClock).toBe('DUSK');
  });

  it('computes 2x2 and 3x2 16:9 grid cells with 32px gutters and detects tall vertical strips (height/width > 1.35)', () => {
    const plan2x2 = computeMasterGridCellRects(4);
    expect(plan2x2.gridLayout).toBe('2x2');
    expect(plan2x2.cells).toHaveLength(4);
    expect(plan2x2.cells[0].x).toBe(32);
    expect(plan2x2.cells[0].y).toBe(32);

    const plan3x2 = computeMasterGridCellRects(6);
    expect(plan3x2.gridLayout).toBe('3x2');
    expect(plan3x2.cells).toHaveLength(6);
    expect(plan3x2.cells[1].x - (plan3x2.cells[0].x + plan3x2.cells[0].width)).toBe(32);
    expect(plan3x2.cells[3].y - (plan3x2.cells[0].y + plan3x2.cells[0].height)).toBe(32);

    expect(detectTallVerticalStrip(1000, 1800)).toBe(true);
    expect(detectTallVerticalStrip(3840, 2160)).toBe(false);
    expect(detectTallVerticalStrip(1200, 1600)).toBe(false);
  });

  it('emits #FAF5E8 windshield background compositing cues on vehicle Interior Cabin target angle and updates compiledFlowPrompt live', () => {
    const vehicleResolved = resolveShotFlowReferenceSlots({
      slugline: 'INT. CORVETTE CABIN - NIGHT',
      shotScaleLabel: 'Medium Close-Up (50mm)',
      actionText: 'Freddie grips the steering wheel looking ahead through the windshield.',
      primaryCharacter: {
        handle: '@Freddie_July_01',
        refId: 'CHAR_FREDDIE_JULY',
        kind: 'character',
        label: 'Freddie (July Outfit)',
        pdfName: 'Characters_Ref.pdf',
        pdfPage: 2,
        filePath: 'Freddie_July_01.png',
        visualDescriptor: 'Freddie in July collared shirt',
        negativeSurfaceLock: 'No extra jewelry',
      },
      sceneAndPropIngredients: [
        {
          handle: '@Scene_Queens_Street_Night_01',
          refId: 'LOC_QUEENS_NIGHT',
          kind: 'scene',
          label: 'Queens Street Night',
          pdfName: 'Scenes_Ref.pdf',
          pdfPage: 4,
          filePath: 'Scene_Queens_Street_Night_01.png',
          visualDescriptor: 'Wet nocturnal asphalt street',
          negativeSurfaceLock: 'No daytime sunlight',
        },
        {
          handle: '@Prop_Corvette_01',
          refId: 'PROP_CORVETTE',
          kind: 'prop',
          label: '1978 Corvette Coupe',
          pdfName: 'Scenes_Ref.pdf',
          pdfPage: 5,
          filePath: 'Prop_Corvette_01.png',
          visualDescriptor: 'Classic Corvette T-top coupe dashboard and cabin',
          negativeSurfaceLock: 'No modern touchscreen',
        },
      ],
      slotTargetAngles: {
        1: 'interior_cabin',
      },
    });

    expect(vehicleResolved.lightingClock).toBe('NIGHT');
    expect(vehicleResolved.slots).toHaveLength(2);
    expect(vehicleResolved.slots[0].masterFilename).toBe('Prop_Corvette_Night_Master.png');
    expect(vehicleResolved.slots[0].isVehicleOrCabinSubject).toBe(true);
    expect(vehicleResolved.slots[0].resolvedAngleCue).toContain('#FAF5E8');
    expect(vehicleResolved.stagingGuide.windowCompositingCue).toContain('Queens Street Night');
    expect(vehicleResolved.slots[1].masterFilename).toBe('Freddie_July_01_Outfit_Master.png');

    const pack = buildDefaultGoldStandardProjectPack();
    const basePkg = compileProjectSceneFlowPackage(pack, 1);
    const firstShotId = basePkg.shots[0].shotId;
    const overriddenPack = {
      ...pack,
      shotSlotTargetAnglesByShotId: {
        [firstShotId]: {
          1: 'all_open_rig' as const,
        },
      },
    };
    const overriddenPkg = compileProjectSceneFlowPackage(overriddenPack, 1);
    expect(overriddenPkg.shots[0].flowReferenceSlots[0].targetAngle).toBe('all_open_rig');
    expect(overriddenPkg.shots[0].compiledFlowPrompt).not.toBe(
      basePkg.shots[0].compiledFlowPrompt,
    );
  });

  it('routes <= 3 16:9 Master PNG slots across all 135 scenes of The Me Inside of Me with 0 render-safety blockers and strict Day/Night separation', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    expect(pack.scenes).toHaveLength(135);

    let totalShots = 0;
    for (const scene of pack.scenes) {
      const pkg = compileProjectSceneFlowPackage(pack, scene.sceneNumber);
      totalShots += pkg.shots.length;

      const audit = auditCompiledSceneRenderSafety(pkg, { isGoldStandard: true });
      const blockers = audit.violations.filter((v) => v.severity === 'blocker');
      expect(blockers).toHaveLength(0);

      for (const shot of pkg.shots) {
        expect(shot.flowReferenceSlots.length).toBeGreaterThanOrEqual(1);
        expect(shot.flowReferenceSlots.length).toBeLessThanOrEqual(3);

        for (const slot of shot.flowReferenceSlots) {
          if (slot.lightingClock === 'OUTFIT') {
            expect(
              slot.masterFilename.endsWith('_Outfit_Master.png') ||
                slot.masterFilename.endsWith('_Props_Master.png'),
            ).toBe(true);
          } else if (pkg.lightingClock === 'NIGHT') {
            expect(slot.masterFilename.endsWith('_Night_Master.png')).toBe(true);
            expect(slot.masterFilename.includes('_Day_Master.png')).toBe(false);
          } else if (pkg.lightingClock === 'DAY') {
            expect(slot.masterFilename.endsWith('_Day_Master.png')).toBe(true);
            expect(slot.masterFilename.includes('_Night_Master.png')).toBe(false);
          }
        }
      }
    }

    expect(totalShots).toBeGreaterThan(1800);
  }, 30_000);

  it('keeps STATIC_CHARACTER_SHEET_PDF_CODE & STATIC_SCENE_SHEET_PDF_CODE frozen while exporting compose_flow_master_grid_16x9 Pillow stitcher', () => {
    expect(STATIC_FLOW_MASTER_16X9_PILLOW_CODE).toContain('def compose_flow_master_grid_16x9(');
    expect(STATIC_FLOW_MASTER_16X9_PILLOW_CODE).toContain('(3840, 2160)');
    expect(STATIC_FLOW_MASTER_16X9_PILLOW_CODE).toContain('(250, 245, 232)');

    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('def build_character_reference_pdf(');
    expect(STATIC_SCENE_SHEET_PDF_CODE).toContain('def build_scene_reference_pdf(');

    const pack = buildDefaultGoldStandardProjectPack();
    const firstCharKey = Object.keys(pack.charactersByKey)[0];
    const charBrief = buildCharacterSheetChatPromptPackage(pack, firstCharKey);
    expect(charBrief.staticPdfCodeHalf).toBe(STATIC_CHARACTER_SHEET_PDF_CODE);
    expect(charBrief.dynamicPromptHalf).toContain('#FAF5E8');
    expect(charBrief.dynamicPromptHalf).toContain('3840 x 2160');

    const firstLocKey = Object.keys(pack.locationsByKey)[0];
    const sceneBrief = buildSceneSheetChatPromptPackage(pack, firstLocKey);
    expect(sceneBrief.staticPdfCodeHalf).toBe(STATIC_SCENE_SHEET_PDF_CODE);
    expect(sceneBrief.dynamicPromptHalf).toContain('#FAF5E8');
    expect(sceneBrief.dynamicPromptHalf).toContain('Day and Night');
  });

  it('slices tall vertical strips sequentially down the Y axis across 4-band and 6-band repacks without repeating sy=0', () => {
    const fourBands = computeTallVerticalStripBandRects(1000, 2000);
    expect(fourBands).toHaveLength(4);
    expect(fourBands.map((b) => b.sy)).toEqual([0, 500, 1000, 1500]);
    expect(fourBands.reduce((sum, b) => sum + b.sh, 0)).toBe(2000);

    const sixBands = computeTallVerticalStripBandRects(1000, 3005);
    expect(sixBands).toHaveLength(6);
    expect(sixBands[0].sy).toBe(0);
    for (let i = 1; i < sixBands.length; i += 1) {
      expect(sixBands[i].sy).toBe(sixBands[i - 1].sy + sixBands[i - 1].sh);
    }
    const last = sixBands[sixBands.length - 1];
    expect(last.sy + last.sh).toBe(3005);
  });
});
