// SPDX-License-Identifier: Apache-2.0
import type { SixShotBatchRange } from './dualPromptCompiler';
import type { BlenderPrevizSections, StudioPromptMode } from '../types/promptBubbles';

export interface PromptModeWorkspaceMeta {
  mode: StudioPromptMode;
  shortBadge: string;
  laneLabel: string;
  sceneHeaderNote: string;
  inspectorNote: string;
  primaryShotCopyLabel: string;
  inspectorCopyLabel: string;
}

export interface SummarizedBlenderSections {
  worldSetRefSummary: string;
  cameraSummary: string;
  rigSummary: string;
}

export function getPromptModeWorkspaceMeta(
  promptMode: StudioPromptMode,
): PromptModeWorkspaceMeta {
  if (promptMode === 'blender_3d') {
    return {
      mode: 'blender_3d',
      shortBadge: '3D PREVIZ · BLENDER',
      laneLabel: '3D Previz · Blender + Higgsfield',
      sceneHeaderNote:
        '3D Previz active — Tier 1 World Set & Tier 2 Scene Stage/Camera Pool live in Scene Header; Shot Cards copy only CAM_<X> Cut & 24fps Action Slice.',
      inspectorNote:
        '3D Previz active — Inherited World Set ref, deduplicated CAM_<X> cut & cumulative 24fps rig keyframes.',
      primaryShotCopyLabel: 'Copy Shot Cam & Action',
      inspectorCopyLabel: 'Copy Shot Cam & Action',
    };
  }
  return {
    mode: 'flow_2d',
    shortBadge: '2D VIDEO · GOOGLE FLOW',
    laneLabel: '2D Video · Google Flow',
    sceneHeaderNote:
      '2D Flow active — copies 16:9 @Plate video prompts & action beats for Google Flow (Omni Flash / Veo 3.1).',
    inspectorNote:
      '2D Flow active — 16:9 @Plate slots & plain-English direction prompt.',
    primaryShotCopyLabel: 'Copy Shot',
    inspectorCopyLabel: 'Copy Shot',
  };
}

export function getPrimarySceneBatchButtonLabel(
  promptMode: StudioPromptMode,
  firstBatch: SixShotBatchRange | null,
  totalCuts: number,
): string {
  if (promptMode === 'blender_3d') {
    return firstBatch
      ? `Copy 3D Batch 1 (${firstBatch.startShotNumber}–${firstBatch.endShotNumber})`
      : `Copy 3D Scene (${totalCuts})`;
  }
  return firstBatch
    ? `Copy 2D Batch 1 (${firstBatch.startShotNumber}–${firstBatch.endShotNumber})`
    : `Copy 2D Scene (${totalCuts})`;
}

function stripSectionHeaderAndJoinBullets(rawBlock: string): string {
  const lines = rawBlock
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('['));

  const cleaned = lines
    .map((line) =>
      line
        .replace(/^-\s*/, '')
        .replace(
          /^(?:Camera Slot|Lens & Framing|Rig & Axis|Active Rig|Motion Slice)\s*:\s*/i,
          '',
        )
        .trim(),
    )
    .filter(Boolean);

  return cleaned.join(' · ') || rawBlock.trim();
}

export function summarizeBlenderPrevizSections(
  sections: BlenderPrevizSections,
): SummarizedBlenderSections {
  return {
    worldSetRefSummary: sections.worldSetRef.trim(),
    cameraSummary: stripSectionHeaderAndJoinBullets(sections.cameraTrack),
    rigSummary: stripSectionHeaderAndJoinBullets(sections.characterRig),
  };
}
