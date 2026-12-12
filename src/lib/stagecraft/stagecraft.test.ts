// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  NON_NATURE_BIBLE_LOCATION_ARCHETYPES,
  SCENE_01_17_STAGE_CUTS,
  STAGE_POSE_PRESETS,
  STAGE_SHELF_CATALOG,
  buildEnvironmentLineageGraph,
  buildProceduralUrbanCorridorSpec,
  computeBlueprintViewCameraSpec,
  computeCubicHermiteScrub,
  createStageUndoHistoryRing,
  enforceSingletonSnoopyPropList,
  formatStageSmpteTimecode,
  inferProceduralWorldArchetype,
  normalizeStagePoseId,
  resolveSupportSurfaceElevation,
  searchStageShelfCatalog,
  seedDefaultLockedShotStageRecord,
  seedStageLocationForScene,
  serializeArtCraftStage3dJson,
} from './stageCatalogAndSearch';
import {
  EMBEDDED_STANDEE_PLATES,
  resolveStandeePlateDataUrl,
} from './embeddedStandeePlates';
import {
  CARBON_BLENDER_BRIDGE_REL_PATH,
  buildCarbonBlenderBridgePythonAddon,
} from './blenderBridgeAddonBuilder';

describe('StageCraft Pure 3D Catalog, 4-Zone Connected Flores House, 17 Urban/Road Corridors & ArtCraft Stage3D', () => {
  it('seeds the 4-zone connected Flores House compound for SC001 with physical doorways and singleton Aviator Snoopy enforcement', () => {
    const flores = seedStageLocationForScene({
      sceneNumber: 1,
      locationKey: 'fh_freddie_bedroom',
      sceneHeading: 'INT. FLORES HOUSE - MORNING',
    });

    expect(flores.zones).toHaveLength(4);
    expect(flores.zones.map((z) => z.zoneKey)).toEqual([
      'fh_freddie_bedroom',
      'fh_hallway_sisters',
      'fh_kitchen',
      'fh_living_porch_drive',
    ]);
    expect(flores.worldArchetype).toBe('barrio_street');
    expect(flores.urbanCorridor?.archetype).toBe('barrio_street');

    // Every interior room connects to another zone via a real open doorway or archway portal
    for (const zone of flores.zones) {
      expect(zone.portals.some((p) => Boolean(p.connectsToZoneKey))).toBe(true);
    }

    // Duplicate Aviator Snoopy props are collapsed down to maxSnoopyPlushCount = 1
    const duplicatedProps = [
      ...flores.fixedProps,
      {
        ...flores.fixedProps.find((p) => p.isSingletonSnoopy)!,
        propId: 'illegal_duplicate_snoopy_2',
      },
    ];
    const enforced = enforceSingletonSnoopyPropList(duplicatedProps, 1);
    const snoopyCount = enforced.filter((p) => /snoopy/i.test(p.label)).length;
    expect(snoopyCount).toBe(1);
  });

  it('covers all 17 non-nature Bible location archetypes and all 4 procedural urban/road corridor builders', () => {
    const keys = Object.keys(NON_NATURE_BIBLE_LOCATION_ARCHETYPES);
    expect(keys).toHaveLength(17);

    expect(inferProceduralWorldArchetype('pch_coastal_highway', 'EXT. PCH HIGHWAY - DAY')).toBe(
      'road_highway',
    );
    expect(inferProceduralWorldArchetype('flores_maple_street', 'EXT. MAPLE STREET - DAY')).toBe(
      'barrio_street',
    );
    expect(inferProceduralWorldArchetype('grober_chevrolet', 'EXT. GROBER CHEVROLET - DAY')).toBe(
      'townscape_facade',
    );
    expect(
      inferProceduralWorldArchetype('century_city_galactic_tower', 'INT. GALACTIC TOWER - DAY'),
    ).toBe('skyline_tarmac');
    expect(
      inferProceduralWorldArchetype('custom_meadow_hill', 'EXT. EUCALYPTUS HILLSIDE - DUSK'),
    ).toBe('nature_multiplane');

    for (const archetype of [
      'road_highway',
      'barrio_street',
      'townscape_facade',
      'skyline_tarmac',
    ] as const) {
      const corridor = buildProceduralUrbanCorridorSpec(archetype, 1981);
      expect(corridor.archetype).toBe(archetype);
      expect(corridor.corridorLengthM).toBeGreaterThan(50);
      expect(corridor.roadWidthM).toBeGreaterThan(6);
    }
  });

  it('supports prefix + Levenshtein typo-tolerant shelf search across Characters, Objects, and Environments', () => {
    expect(STAGE_SHELF_CATALOG.length).toBeGreaterThanOrEqual(15);

    const freddieFuzzy = searchStageShelfCatalog({
      query: 'Freddy Flors',
      bucket: 'characters',
    });
    expect(freddieFuzzy[0]?.handle).toBe('@FreddieFlores');

    const snoopyFuzzy = searchStageShelfCatalog({
      query: 'snopy',
      bucket: 'objects',
    });
    expect(snoopyFuzzy.some((item) => Boolean(item.isSingletonSnoopy))).toBe(true);

    const envResults = searchStageShelfCatalog({
      query: 'highway',
      bucket: 'environments',
    });
    expect(envResults.length).toBeGreaterThan(0);
  });

  it('seeds all 17 SC001 camera cuts (wiring TB_01 on SH12 and TB_02 on SH14), resolves relatedTo compound lineage, and serializes ArtCraft Stage3D JSON + Blender 5.x Bridge', () => {
    expect(SCENE_01_17_STAGE_CUTS).toHaveLength(17);
    const flores = seedStageLocationForScene({
      sceneNumber: 1,
      locationKey: 'fh_freddie_bedroom',
      sceneHeading: 'INT. FLORES HOUSE - MORNING',
    });

    const sh05 = seedDefaultLockedShotStageRecord({
      sceneNumber: 1,
      shotNumber: 5,
      location: flores,
      isGoldStandardProject: true,
    });
    expect(sh05.flowInputMode).toBe('FRAMES_SINGLE_SHOT_LOCK');
    expect(sh05.transitionBridge).toBeNull();

    const sh12 = seedDefaultLockedShotStageRecord({
      sceneNumber: 1,
      shotNumber: 12,
      location: flores,
      isGoldStandardProject: true,
    });
    expect(sh12.flowInputMode).toBe('FRAMES_TWO_SHOT_TRANSITION_BRIDGE');
    expect(sh12.transitionBridge?.arrivalShotId).toBe('SC001_SH13');

    const sh14 = seedDefaultLockedShotStageRecord({
      sceneNumber: 1,
      shotNumber: 14,
      location: flores,
      isGoldStandardProject: true,
    });
    expect(sh14.flowInputMode).toBe('FRAMES_TWO_SHOT_TRANSITION_BRIDGE');
    expect(sh14.transitionBridge?.arrivalShotId).toBe('SC001_SH15');

    const stage3d = serializeArtCraftStage3dJson({
      sceneNumber: 1,
      location: flores,
      lockedShots: [sh05, sh12, sh14],
    });
    expect(stage3d.type).toBe('Scene');
    expect(stage3d.userData.schema).toBe('artcraft.stage3d.v1');
    expect(
      stage3d.children?.filter((node) => node.type === 'PerspectiveCamera'),
    ).toHaveLength(3);

    const lineage = buildEnvironmentLineageGraph({
      fh_freddie_bedroom: {
        locationKey: 'fh_freddie_bedroom',
        locationName: 'Flores House — Bedroom',
      },
      fh_kitchen: {
        locationKey: 'fh_kitchen',
        locationName: 'Flores House — Kitchen',
      },
    });
    expect(lineage.fh_freddie_bedroom?.compoundFamilyName).toBe(
      lineage.fh_kitchen?.compoundFamilyName,
    );
    expect(
      lineage.fh_kitchen?.relatedToLocationKey === 'fh_freddie_bedroom' ||
        lineage.fh_freddie_bedroom?.relatedToLocationKey === 'fh_kitchen',
    ).toBe(true);

    expect(CARBON_BLENDER_BRIDGE_REL_PATH).toBe('06_BLENDER_BRIDGE/carbon_blender_bridge.py');
    const addonPy = buildCarbonBlenderBridgePythonAddon('The Me Inside of Me');
    expect(addonPy).toContain('bl_info');
    expect(addonPy).toContain('07_ARTCRAFT_NATIVE');
  });

  it('validates 10 cinema poses, cubic Hermite scrubber, 24fps SMPTE timecodes, furniture surface snapping, 5-view blueprint solver, and 64-step undo/redo ring', () => {
    expect(STAGE_POSE_PRESETS).toHaveLength(10);
    expect(STAGE_POSE_PRESETS.map((p) => p.id)).toEqual([
      'stand',
      'sit_draw',
      'study_hand',
      'sit_reach',
      'sneeze_toss',
      'call_hall',
      'hold_snoopy',
      'fly_snoopy',
      'kneel',
      'walk',
    ]);
    expect(normalizeStagePoseId('sit_draw')).toBe('sit_draw');
    expect(normalizeStagePoseId('fly_snoopy')).toBe('fly_snoopy');
    expect(normalizeStagePoseId('neutral_stand')).toBe('stand');
    expect(normalizeStagePoseId(undefined)).toBe('stand');

    // Cubic Hermite ease 3t^2 - 2t^3
    expect(computeCubicHermiteScrub(-0.5)).toBe(0);
    expect(computeCubicHermiteScrub(0)).toBe(0);
    expect(computeCubicHermiteScrub(0.5)).toBeCloseTo(0.5, 6);
    expect(computeCubicHermiteScrub(1)).toBe(1);
    expect(computeCubicHermiteScrub(1.5)).toBe(1);
    expect(computeCubicHermiteScrub(0.25)).toBeLessThan(0.25);
    expect(computeCubicHermiteScrub(0.75)).toBeGreaterThan(0.75);

    // 24fps SMPTE timecodes
    expect(formatStageSmpteTimecode(0, 0)).toBe('01:00:00:00');
    expect(formatStageSmpteTimecode(0, 0.5)).toBe('01:00:07:12');
    expect(formatStageSmpteTimecode(1, 1)).toBe('01:01:15:00');

    // Furniture surface elevation snapping
    const flores = seedStageLocationForScene({
      sceneNumber: 1,
      locationKey: 'fh_freddie_bedroom',
      sceneHeading: 'INT. FLORES HOUSE - MORNING',
    });
    expect(
      resolveSupportSurfaceElevation({
        x: -5.35,
        z: -2.6,
        surfaces: flores.supportSurfaces,
        entityKind: 'prop_small',
      }),
    ).toBe(0.76);
    expect(
      resolveSupportSurfaceElevation({
        x: -3.9,
        z: -4.0,
        surfaces: flores.supportSurfaces,
        entityKind: 'actor_pet',
      }),
    ).toBe(0.52);
    expect(
      resolveSupportSurfaceElevation({
        x: -5.2,
        z: -4.15,
        surfaces: flores.supportSurfaces,
        entityKind: 'prop_small',
      }),
    ).toBe(0.58);
    expect(
      resolveSupportSurfaceElevation({
        x: -5.35,
        z: -2.6,
        surfaces: flores.supportSurfaces,
        entityKind: 'actor_human',
      }),
    ).toBe(0);
    expect(
      resolveSupportSurfaceElevation({
        x: -5.35,
        z: -2.6,
        surfaces: flores.supportSurfaces,
        entityKind: 'prop_furniture',
      }),
    ).toBe(0);

    // 5-view architectural blueprint camera solver ('all' + single zone)
    for (const angle of ['top', 'north', 'east', 'south', 'west'] as const) {
      const fullSpec = computeBlueprintViewCameraSpec({
        location: flores,
        zoneKey: 'all',
        angle,
      });
      const bedroomSpec = computeBlueprintViewCameraSpec({
        location: flores,
        zoneKey: 'fh_freddie_bedroom',
        angle,
      });
      expect(fullSpec.pos).toHaveLength(3);
      expect(fullSpec.target).toHaveLength(3);
      expect(bedroomSpec.focalMm).toBe(angle === 'top' ? 28 : 35);
      expect(fullSpec.pos).not.toEqual(bedroomSpec.pos);
    }

    // Bounded undo/redo ring with deduplication & cap enforcement
    const ring = createStageUndoHistoryRing<{ x: number }>(3);
    expect(ring.canUndo()).toBe(false);
    ring.push({ x: 1 });
    ring.push({ x: 1 }); // duplicate skipped
    expect(ring.size().undoCount).toBe(1);
    ring.push({ x: 2 });
    ring.push({ x: 3 });
    ring.push({ x: 4 }); // evicts { x: 1 } due to cap=3
    expect(ring.size().undoCount).toBe(3);

    const prev1 = ring.undo({ x: 5 });
    expect(prev1).toEqual({ x: 4 });
    expect(ring.canRedo()).toBe(true);
    const prev2 = ring.undo(prev1!);
    expect(prev2).toEqual({ x: 3 });
    const redone = ring.redo(prev2!);
    expect(redone).toEqual({ x: 4 });
  });

  it('resolves all 6 embedded #FAF5E8 WebP standee plates and preserves pure-audio canonical SC001_SH01..SH17 poses and gravity metadata', () => {
    expect(Object.keys(EMBEDDED_STANDEE_PLATES)).toEqual([
      'freddie',
      'irene',
      'lorene',
      'esperanza',
      'cat',
      'snoopy',
    ]);
    for (const key of Object.keys(EMBEDDED_STANDEE_PLATES) as Array<
      keyof typeof EMBEDDED_STANDEE_PLATES
    >) {
      expect(EMBEDDED_STANDEE_PLATES[key].startsWith('data:image/webp;base64,')).toBe(true);
    }

    expect(resolveStandeePlateDataUrl({ handle: '@FreddieFlores' }).plateKey).toBe('freddie');
    expect(resolveStandeePlateDataUrl({ handle: '@IreneFlores' }).plateKey).toBe('irene');
    expect(resolveStandeePlateDataUrl({ handle: '@LoreneFlores' }).plateKey).toBe('lorene');
    expect(resolveStandeePlateDataUrl({ handle: '@EsperanzaFlores' }).plateKey).toBe('esperanza');
    expect(resolveStandeePlateDataUrl({ handle: '@FloresCalicoCat' }).plateKey).toBe('cat');
    expect(resolveStandeePlateDataUrl({ handle: '@AviatorSnoopyPlush' }).plateKey).toBe('snoopy');
    expect(
      resolveStandeePlateDataUrl({
        handle: '@FreddieFlores',
        explicitDataUrl: 'data:image/webp;base64,CUSTOM',
      }),
    ).toEqual({
      dataUrl: 'data:image/webp;base64,CUSTOM',
      plateKey: 'freddie',
    });

    const flores = seedStageLocationForScene({
      sceneNumber: 1,
      locationKey: 'fh_freddie_bedroom',
      sceneHeading: 'INT. FLORES HOUSE - MORNING',
    });
    const sh01 = seedDefaultLockedShotStageRecord({
      sceneNumber: 1,
      shotNumber: 1,
      location: flores,
      isGoldStandardProject: true,
    });
    expect(sh01.actors[0]?.markA.pose).toBe('sit_draw');

    const sh07 = seedDefaultLockedShotStageRecord({
      sceneNumber: 1,
      shotNumber: 7,
      location: flores,
      isGoldStandardProject: true,
    });
    expect(sh07.hasTissueGravityDrop).toBe(true);

    const sh14 = seedDefaultLockedShotStageRecord({
      sceneNumber: 1,
      shotNumber: 14,
      location: flores,
      isGoldStandardProject: true,
    });
    expect(sh14.actors.some((a) => a.markA.pose === 'fly_snoopy')).toBe(true);

    const sh16 = seedDefaultLockedShotStageRecord({
      sceneNumber: 1,
      shotNumber: 16,
      location: flores,
      isGoldStandardProject: true,
    });
    expect(sh16.actors[0]?.markA.pose).toBe('kneel');
    expect(sh16.actors[0]?.markB.pose).toBe('hold_snoopy');

    // Zero foley / room-tone strings anywhere in SC001 stage cuts (PURE_VIDEO_AND_DRY_DIALOGUE_ONLY)
    const serializedCuts = JSON.stringify(SCENE_01_17_STAGE_CUTS);
    expect(/foley|room[\s-]*tone|ambience|sfx/i.test(serializedCuts)).toBe(false);
  });
});
