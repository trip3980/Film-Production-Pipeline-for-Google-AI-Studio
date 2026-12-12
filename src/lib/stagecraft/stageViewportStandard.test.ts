// SPDX-License-Identifier: Apache-2.0
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import {
  BLENDER_VIEWPORT_TOOLS,
  DIRECTOR_SHOT_PRESETS,
  computeAlignedAxisCameraPose,
  computeCameraPassepartoutGate,
  computeDirectorShotPreset,
  computeFrameSelectedCameraPose,
  computeYawFacingPointDeg,
  resolveBlenderViewportShortcut,
  resolveRoomLinkedSetPlate,
} from './stageViewportStandard';

const isVitest = Boolean((globalThis as Record<string, unknown>).__vitest_worker__);
const test: (name: string, fn: () => void) => unknown = isVitest
  ? (((await import('vitest')).test as unknown) as (name: string, fn: () => void) => unknown)
  : (name, fn) => nodeTest(name, fn);

test('16:9 Camera Passepartout gate preserves exact 16:9 optical projection inside any viewport aspect', () => {
  const gate = computeCameraPassepartoutGate({
    viewportWidth: 1184,
    viewportHeight: 760,
    trueGateVfovDeg: 45.7,
    marginPx: 16,
  });

  assert.ok(Math.abs(gate.width / gate.height - 16 / 9) < 0.001);
  assert.ok(gate.left >= 16);
  assert.ok(gate.top > 16);
  const expectedTan =
    Math.tan((45.7 * Math.PI) / 360) * (gate.viewportHeight / gate.height);
  const actualTan = Math.tan((gate.compensatedViewportVfovDeg * Math.PI) / 360);
  assert.ok(Math.abs(actualTan - expectedTan) < 0.0005);
});

test('Aligned axis views (Front 1, Right 3, Top 7) and Frame Selected (.) compute finite grounded poses', () => {
  const top = computeAlignedAxisCameraPose({
    target: [-3.5, 0.9, -2.1],
    distance: 6,
    axis: 'top',
  });
  assert.ok(top.pos[1] > 7);
  assert.deepEqual(top.target, [-3.5, 0.9, -2.1]);

  const framed = computeFrameSelectedCameraPose({
    currentCamPos: [-1.5, 2.2, 1.4],
    currentTarget: [-3.0, 1.0, -2.0],
    entityPos: [-4.8, 0, -2.3],
    entityHeightM: 1.73,
  });
  assert.equal(framed.target[0], -4.8);
  assert.ok(framed.target[1] > 0.9 && framed.target[1] < 1.15);
  const newDist = Math.hypot(
    framed.pos[0] - framed.target[0],
    framed.pos[1] - framed.target[1],
    framed.pos[2] - framed.target[2],
  );
  assert.ok(Math.abs(newDist - 1.73 * 2.15) < 0.05);
});

test('Blender VIEW3D shortcut resolver maps V/G/R/M/0/1/3/7/./N/Shift+A/Alt+G/Alt+Z without form collisions', () => {
  assert.equal(BLENDER_VIEWPORT_TOOLS.length, 4);

  assert.equal(
    resolveBlenderViewportShortcut({ key: 'g', inFormElement: true }),
    null,
  );
  assert.deepEqual(resolveBlenderViewportShortcut({ key: 'v' }), {
    type: 'set_tool',
    tool: 'tweak',
  });
  assert.deepEqual(resolveBlenderViewportShortcut({ key: 'g' }), {
    type: 'set_tool',
    tool: 'translate',
  });
  assert.deepEqual(resolveBlenderViewportShortcut({ key: 'r' }), {
    type: 'set_tool',
    tool: 'rotate',
  });
  assert.deepEqual(resolveBlenderViewportShortcut({ key: 'm' }), {
    type: 'set_tool',
    tool: 'annotate',
  });
  assert.deepEqual(resolveBlenderViewportShortcut({ key: '0' }), {
    type: 'toggle_camera_view',
  });
  assert.deepEqual(resolveBlenderViewportShortcut({ key: '7' }), {
    type: 'align_axis',
    axis: 'top',
  });
  assert.deepEqual(resolveBlenderViewportShortcut({ key: '.' }), {
    type: 'frame_selected',
  });
  assert.deepEqual(
    resolveBlenderViewportShortcut({ key: 'A', shiftKey: true }),
    { type: 'toggle_sidebar', tab: 'add' },
  );
  assert.deepEqual(
    resolveBlenderViewportShortcut({ key: 'g', altKey: true }),
    { type: 'reset_location' },
  );
  assert.deepEqual(
    resolveBlenderViewportShortcut({ key: 'z', altKey: true }),
    { type: 'toggle_cutaway_xray' },
  );
  assert.deepEqual(
    resolveBlenderViewportShortcut({ key: 'x', hasSelection: true }),
    { type: 'delete_selected' },
  );
  assert.equal(
    resolveBlenderViewportShortcut({ key: 'x', hasSelection: false }),
    null,
  );
});

test('Director Shot Presets clamp inside room bounds and Face Lens computes accurate yaw', () => {
  assert.equal(DIRECTOR_SHOT_PRESETS.length, 6);
  const bounds = { centerX: -4.2, centerZ: -2.0, widthM: 4.4, depthM: 4.2, ceilingHeightM: 2.8 };
  const med = computeDirectorShotPreset({
    preset: 'medium',
    subjectPos: [-4.75, 0, -2.6],
    subjectYawDeg: -90,
    subjectHeightM: 1.72,
    currentCamPos: [-2.45, 1.55, -0.95],
    currentTarget: [-4.95, 0.98, -2.65],
    currentFocalMm: 24,
    zoneBounds: bounds,
  });
  assert.equal(med.focalMm, 35);
  assert.ok(med.pos[0] >= bounds.centerX - bounds.widthM * 0.5);
  assert.ok(med.pos[0] <= bounds.centerX + bounds.widthM * 0.5);
  assert.ok(med.pos[2] >= bounds.centerZ - bounds.depthM * 0.5);
  assert.ok(med.pos[2] <= bounds.centerZ + bounds.depthM * 0.5);

  const cu = computeDirectorShotPreset({
    preset: 'close_up',
    subjectPos: [-4.75, 0, -2.6],
    subjectYawDeg: -90,
    subjectHeightM: 1.72,
    currentCamPos: med.pos,
    currentTarget: med.target,
    currentFocalMm: 35,
    zoneBounds: bounds,
  });
  assert.equal(cu.focalMm, 50);
  assert.ok(cu.target[1] > med.target[1]);

  assert.equal(computeYawFacingPointDeg([0, 0, 0], [0, 0, 5]), 0);
  assert.equal(computeYawFacingPointDeg([0, 0, 0], [5, 0, 0]), 90);
});

test('resolveRoomLinkedSetPlate links active room to Slot 1 or Location Plate pool with untruncated filename', () => {
  const linked = resolveRoomLinkedSetPlate({
    sceneNumber: 1,
    shotId: 'SC001_SH01',
    zoneLabel: "Freddie's Bedroom (West Wing)",
    zoneWidthM: 4.4,
    zoneDepthM: 4.2,
    ceilingHeightM: 2.8,
    canonicalLocationName: "Flores House — Freddie's Bedroom",
    linkedPlates: [
      {
        assetType: 'location',
        filename: 'Flores_House_Freddies_Bedroom_Day_Master_01.png',
        subjectName: "Freddie's Bedroom",
        matchedHandle: '@Flores_Bedroom_01',
        sceneNumbers: [1, 3],
        thumbnailDataUrl: 'data:image/webp;base64,AAA',
        width: 1920,
        height: 1080,
      },
    ],
  });
  assert.equal(linked.isLinked, true);
  assert.equal(linked.filename, 'Flores_House_Freddies_Bedroom_Day_Master_01.png');
  assert.equal(linked.handle, '@Flores_Bedroom_01');
  assert.equal(linked.source, 'linked_plate_pool');
  assert.equal(linked.roomDimensionsLabel, '4.4m × 4.2m × 2.8m');

  const unlinked = resolveRoomLinkedSetPlate({
    sceneNumber: 1,
    shotId: 'SC001_SH01',
    zoneLabel: "Freddie's Bedroom",
    zoneWidthM: 4.4,
    zoneDepthM: 4.2,
    canonicalLocationName: "Flores House — Freddie's Bedroom",
    linkedPlates: [],
  });
  assert.equal(unlinked.isLinked, false);
  assert.equal(unlinked.filename, null);
  assert.equal(unlinked.source, 'manifest_unlinked');
});

test('Three.js Box3 sphere framing distance and Preetham Sky.js uniforms calibrate across Day, Dusk, and Night', async () => {
  const { computeBoundingSphereFrameDistance, computePreethamSkyParams } = await import(
    './stageViewportStandard'
  );
  const tightDist = computeBoundingSphereFrameDistance({
    radiusM: 0.9,
    verticalFovDeg: 32.3,
  });
  const wideDist = computeBoundingSphereFrameDistance({
    radiusM: 0.9,
    verticalFovDeg: 45.7,
  });
  assert.ok(tightDist > wideDist, 'Narrower 35mm FOV requires greater distance than wider 24mm FOV');
  assert.ok(tightDist >= 1.45 && tightDist <= 16);

  const daySky = computePreethamSkyParams({
    sunRgb: [255, 243, 214],
    horizonRgb: [204, 224, 240],
  });
  assert.ok(daySky.elevationDeg >= 20);

  const duskSky = computePreethamSkyParams({
    sunRgb: [255, 168, 96],
    horizonRgb: [195, 138, 108],
  });
  assert.ok(duskSky.elevationDeg > 0 && duskSky.elevationDeg < 15);

  const nightSky = computePreethamSkyParams({
    sunRgb: [120, 145, 190],
    horizonRgb: [20, 28, 44],
  });
  assert.ok(nightSky.elevationDeg < 0);
});

