// SPDX-License-Identifier: Apache-2.0
import {
  buildMasterCompositionModel,
  buildSceneCompositionModel,
  escapeXmlSafe,
  exportCompositionToAdobePremiereXml,
  formatSceneStartTimecode24Exact,
} from './editorialInterchange';
import type { CompiledSceneFlowPackage } from './googleFlowCompiler';

export function escapeXml(raw: string): string {
  return escapeXmlSafe(raw);
}

/**
 * Formats a sequential non-drop 24fps scene start timecode:
 * Scene 1 -> `01:00:00:00` (frame 86400), Scene 135 -> `135:00:00:00` (frame 11664000).
 */
export function formatSceneStartTimecode24(sceneNumber: number): {
  timecodeString: string;
  startFrame24: number;
} {
  return formatSceneStartTimecode24Exact(sceneNumber);
}

/**
 * Generates `SC<NNN>_Premiere_Dailies_24fps.xml` (Final Cut Pro 7 `xmeml` v4)
 * linking `./SC<NNN>_SH01.mp4` .. `./SC<NNN>_SH<NN>.mp4` (Cut-Matched Flow 720p dailies:
 * `editorialFrames24 + 48` total frames with 24f / 1.0s lead-in and 24f / 1.0s lead-out handles,
 * `in=24`, `out=24 + editorialFrames24`) inside a 3840x2160 @ 24fps non-drop sequence ready for
 * Premiere offline cut -> Adobe Media Encoder 4K Apple ProRes 422 LT online master export.
 */
export function buildScenePremiereDailiesXml(pkg: CompiledSceneFlowPackage): string {
  return exportCompositionToAdobePremiereXml(buildSceneCompositionModel(pkg));
}

/**
 * Generates `ALL_SCENES_Master_Assembly_24fps.xml` concatenating all scene packages
 * into one continuous 3840x2160 @ 24fps feature assembly timeline.
 */
export function buildMasterAssemblyPremiereXml(
  packages: CompiledSceneFlowPackage[],
  projectTitle = 'The Me Inside of Me',
): string {
  return exportCompositionToAdobePremiereXml(
    buildMasterCompositionModel(packages, projectTitle),
  );
}
