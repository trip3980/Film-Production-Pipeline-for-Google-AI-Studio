// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  getPrimarySceneBatchButtonLabel,
  getPromptModeWorkspaceMeta,
  summarizeBlenderPrevizSections,
} from './promptModeViewHelpers';
import {
  assignSceneMasterCameraPoolAndTimeline,
  formatFrameWindowLabel,
  resolveCanonicalFocalMm,
} from './blenderPrevizCompiler';

describe('promptModeViewHelpers', () => {
  it('returns distinct, descriptive labels and notes for flow_2d vs blender_3d', () => {
    const flowMeta = getPromptModeWorkspaceMeta('flow_2d');
    const blenderMeta = getPromptModeWorkspaceMeta('blender_3d');

    expect(flowMeta.shortBadge).toBe('2D VIDEO · GOOGLE FLOW');
    expect(blenderMeta.shortBadge).toBe('3D PREVIZ · BLENDER');
    expect(flowMeta.primaryShotCopyLabel).toBe('Copy Shot');
    expect(blenderMeta.primaryShotCopyLabel).toBe('Copy Shot Cam & Action');
    expect(flowMeta.sceneHeaderNote).toContain('Google Flow');
    expect(blenderMeta.sceneHeaderNote).toContain('Tier 1 World Set');
    expect(flowMeta.inspectorCopyLabel).not.toBe(blenderMeta.inspectorCopyLabel);
  });

  it('formats primary scene batch button labels distinctly for 2D Flow and 3D Previz', () => {
    const batch = {
      batchIndex: 1,
      startShotNumber: 1,
      endShotNumber: 6,
      label: 'Batch 1 (1–6)',
    };

    expect(getPrimarySceneBatchButtonLabel('flow_2d', batch, 14)).toBe(
      'Copy 2D Batch 1 (1–6)',
    );
    expect(getPrimarySceneBatchButtonLabel('blender_3d', batch, 14)).toBe(
      'Copy 3D Batch 1 (1–6)',
    );
    expect(getPrimarySceneBatchButtonLabel('flow_2d', null, 5)).toBe(
      'Copy 2D Scene (5)',
    );
    expect(getPrimarySceneBatchButtonLabel('blender_3d', null, 5)).toBe(
      'Copy 3D Scene (5)',
    );
  });

  it('summarizes Blender previz sections cleanly without bracket header boilerplate', () => {
    const summarized = summarizeBlenderPrevizSections({
      worldSetRef:
        'Inherited World: @Flores_Cabin_01 (01_WORLD_SET_Flores_Cabin_01) · Day Rig',
      characterRig:
        '[ACTION / RIG SLICE — F0001–F0120 (24fps)]\n- Active Rig: @Freddie_Young_Boy_1981 (1.72m biped)\n- 24fps Keyframes -> F0001 settle | F0120 turn',
      cameraTrack:
        '[CAMERA CUT — CAM_A · 35mm]\n- Camera Rig & Lens: 35mm prime mounted on Locked Stationary Tripod.\n- Tracking & Spatial Axis: 24.000 fps NDF sync (SC001_SH01 · F0001–F0120 · 120f).',
    });

    expect(summarized.worldSetRefSummary).toContain('Inherited World: @Flores_Cabin_01');
    expect(summarized.worldSetRefSummary).toContain('01_WORLD_SET_Flores_Cabin_01');
    expect(summarized.rigSummary).toContain('@Freddie_Young_Boy_1981');
    expect(summarized.cameraSummary).toContain('35mm prime');
    expect(summarized.cameraSummary).toContain('24.000 fps NDF sync');
  });

  it('verifies 3-Tier camera reuse (Same as CAM), single canonical focalMm, and exact 24fps frame math', () => {
    // 1. Single canonical focalMm resolution
    expect(resolveCanonicalFocalMm('35mm-50mm')).toBe(35);
    expect(resolveCanonicalFocalMm('50mm prime')).toBe(50);
    expect(resolveCanonicalFocalMm('24mm / 28mm wide')).toBe(24);
    expect(resolveCanonicalFocalMm(null, 'Extreme Close-Up')).toBe(85);
    expect(resolveCanonicalFocalMm(null, 'Wide Establishing')).toBe(24);

    // 2. Camera assignment, deduplicated pool, camera reuse (Same as CAM), and cumulative 24fps timeline math
    const poolResult = assignSceneMasterCameraPoolAndTimeline([
      {
        shotId: 'SC001_SH01',
        shotNumber: 1,
        title: 'Master Living Room Wide',
        lensMm: '24mm-28mm',
        shotScaleLabel: 'Wide',
        compositionLabel: 'Master',
        rigMode: 'tripod_locked',
        editorialDurationSec: 4.0, // 96 frames
        characterHandle: null,
      },
      {
        shotId: 'SC001_SH02',
        shotNumber: 2,
        title: 'Freddie Close',
        lensMm: '50mm',
        shotScaleLabel: 'Close-Up',
        compositionLabel: 'Single',
        rigMode: 'tripod_locked',
        editorialDurationSec: 5.0, // 120 frames
        characterHandle: '@Freddie_01',
        eyelineLock: 'looking screen-right',
      },
      {
        shotId: 'SC001_SH03',
        shotNumber: 3,
        title: 'Return to Wide Master',
        lensMm: '24mm',
        shotScaleLabel: 'Wide',
        compositionLabel: 'Master',
        rigMode: 'tripod_locked',
        editorialDurationSec: 3.5, // 84 frames
        characterHandle: null,
      },
    ]);

    expect(poolResult.cameraPool).toHaveLength(2);
    expect(poolResult.cameraPool[0].camId).toBe('CAM_A');
    expect(poolResult.cameraPool[0].canonicalFocalMm).toBe(24);
    expect(poolResult.cameraPool[0].shotNumbers).toEqual([1, 3]);

    expect(poolResult.cameraPool[1].camId).toBe('CAM_B');
    expect(poolResult.cameraPool[1].canonicalFocalMm).toBe(50);
    expect(poolResult.cameraPool[1].shotNumbers).toEqual([2]);

    // Shot 1: F0001–F0096 (96 frames)
    const sh1 = poolResult.assignments[0];
    expect(sh1.camId).toBe('CAM_A');
    expect(sh1.canonicalFocalMm).toBe(24);
    expect(sh1.isReusedCam).toBe(false);
    expect(sh1.sceneTimelineStartFrame24).toBe(1);
    expect(sh1.sceneTimelineEndFrame24).toBe(96);
    expect(formatFrameWindowLabel(sh1.sceneTimelineStartFrame24, sh1.sceneTimelineEndFrame24)).toBe('F0001–F0096');

    // Shot 2: F0097–F0216 (120 frames)
    const sh2 = poolResult.assignments[1];
    expect(sh2.camId).toBe('CAM_B');
    expect(sh2.canonicalFocalMm).toBe(50);
    expect(sh2.isReusedCam).toBe(false);
    expect(sh2.sceneTimelineStartFrame24).toBe(97);
    expect(sh2.sceneTimelineEndFrame24).toBe(216);
    expect(formatFrameWindowLabel(sh2.sceneTimelineStartFrame24, sh2.sceneTimelineEndFrame24)).toBe('F0097–F0216');

    // Shot 3: Reuses CAM_A (Same as CAM_A from SC001_SH01), F0217–F0300 (84 frames)
    const sh3 = poolResult.assignments[2];
    expect(sh3.camId).toBe('CAM_A');
    expect(sh3.canonicalFocalMm).toBe(24);
    expect(sh3.isReusedCam).toBe(true);
    expect(sh3.reusedCamFromShotId).toBe('SC001_SH01');
    expect(sh3.sceneTimelineStartFrame24).toBe(217);
    expect(sh3.sceneTimelineEndFrame24).toBe(300);
    expect(formatFrameWindowLabel(sh3.sceneTimelineStartFrame24, sh3.sceneTimelineEndFrame24)).toBe('F0217–F0300');
    expect(poolResult.totalSceneFrames24).toBe(300);
  });
});
