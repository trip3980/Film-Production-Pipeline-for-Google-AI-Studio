// SPDX-License-Identifier: Apache-2.0
/**
 * Self-Resolving Closed-App AI Director & Continuity Auto-Healer Bus (`storytold/craft-libs` `craft-mcp-server`).
 * 100% pure TypeScript — zero DOM globals, zero Three.js imports, zero network calls.
 *
 * Capabilities:
 * 1. `applyManualPlateLinkWithScope` / `clearManualPlateLinkWithScope` (`'shot' | 'scene' | 'scene_onward'`)
 * 2. `autoHealProjectContinuityAndStage`:
 *    - Seeds ~30 Ghibli + urban/road environment clusters (`planProjectEnvironmentClusters`)
 *    - Seeds multi-room & corridor 3D stage locations + `relatedTo` parent-child lineage (`buildEnvironmentLineageGraph`)
 *    - Auto-seeds all 48 validated 135-scene threshold transition bridges on Gold-Standard projects
 *    - Strips any forbidden music, score, SFX, room-tone, or diegetic foley cues from custom overrides
 *    - Downgrades any invalid single-shot multi-beat attempts strictly to `FRAMES_SINGLE_SHOT_LOCK`
 * 3. `applyOneSwoopDirectorPatch` (`OneSwoopDirectorPatchSpec`)
 * 4. `buildShotConductorContextPacket` (single-shot self-contained MCP/CLI context packet)
 * 5. `auditStudioProjectHeadless` (synchronous 8-rule `renderSafetyAuditor` sweep across every scene)
 */

import { planProjectEnvironmentClusters } from '../animeenv/weatherAndClusterEngine';
import {
  type CompiledFlowShot,
  type FlowGenerationMode,
  compileProjectSceneFlowPackage,
} from '../googleFlowCompiler';
import { DEFAULT_GOLD_STANDARD_PROJECT_ID } from '../projectOnboarder';
import {
  BLENDER_3D_LEAK_REGEX,
  computeCutMatchedDurationTiming,
  formatDurationSecCompact,
} from '../../services/dualPromptCompiler';
import {
  type RenderSafetyRuleStatus,
  type SceneRenderSafetyAudit,
  auditCompiledSceneRenderSafety,
} from '../../services/renderSafetyAuditor';
import {
  EXPLICIT_GENDER_AGE_TOKEN_REGEX,
  POPULATION_LOCK_REGEX,
  TURNAROUND_ANTI_CLONING_REGEX,
  ZERO_PERSON_FORBIDDEN_LIP_MOUTH_REGEX,
  buildPopulationLockClause,
  buildTurnaroundAntiCloningClause,
  isPetCharacter,
  resolveShotVisiblePopulation,
  rewriteBareHandInsertMentions,
  stripZeroPersonLipAndVisibleCharPhrases,
} from '../characterIdentityRegistry';
import type { ManualSlotPlateLink, ProjectPack } from '../../types/projectPack';
import {
  buildEnvironmentLineageGraph,
  compileArtCraftShotProductionSpec,
  lookupCanonicalBibleTransitionBridge,
  seedCanonical135ThresholdBridgesMap,
  stripForbiddenAudioMusicAndSfxLexicon,
  validateTwoShotNaturalTransitionBridge,
} from './craftStageProductionEngine';
import {
  seedDefaultLockedShotStageRecord,
  seedStageLocationForScene,
} from './stageCatalogAndSearch';
import type {
  AnimeEnvironmentClusterRecord,
  ArtCraftShotProductionSpec,
  EnvironmentLineageNode,
  FlowAssignedVoiceLockRecord,
  LockedShotStageRecord,
  OneSwoopDirectorPatchSpec,
  PlateApplyScope,
  StageLocationLayoutSpec,
  TwoShotNaturalTransitionBridge,
} from './stageTypes';

export interface ApplyScopedPlateLinkParams {
  shotId: string;
  sceneNumber: number;
  slotNumber: 1 | 2 | 3;
  link: ManualSlotPlateLink;
  scope: PlateApplyScope;
}

/**
 * Applies a manual slot plate binding with `'shot'`, `'scene'`, or `'scene_onward'` propagation.
 * When `scope === 'scene_onward'`, propagates the plate across `sceneManualSlotLinksByScene[sc]`
 * for every scene `sc >= sceneNumber` in the project!
 */
export function applyManualPlateLinkWithScope(
  project: ProjectPack,
  params: ApplyScopedPlateLinkParams,
): ProjectPack {
  const { shotId, sceneNumber, slotNumber, link, scope } = params;

  if (scope === 'shot') {
    const prevShotMap = project.shotManualSlotLinksByShotId ?? {};
    const prevSlots = prevShotMap[shotId] ?? {};
    return {
      ...project,
      updatedAtIso: new Date().toISOString(),
      shotManualSlotLinksByShotId: {
        ...prevShotMap,
        [shotId]: {
          ...prevSlots,
          [slotNumber]: link,
        },
      },
    };
  }

  const nextSceneMap: Record<number, Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>> = {
    ...(project.sceneManualSlotLinksByScene ?? {}),
  };
  const targetScenes =
    scope === 'scene_onward'
      ? project.scenes.filter((s) => s.sceneNumber >= sceneNumber).map((s) => s.sceneNumber)
      : [sceneNumber];

  for (const sc of targetScenes) {
    nextSceneMap[sc] = {
      ...(nextSceneMap[sc] ?? {}),
      [slotNumber]: link,
    };
  }

  // Also clear any conflicting shot-level override on the initiating shot so the scene/scene_onward link shows immediately
  const nextShotMap = { ...(project.shotManualSlotLinksByShotId ?? {}) };
  if (nextShotMap[shotId]?.[slotNumber]) {
    const copySlots = { ...nextShotMap[shotId] };
    delete copySlots[slotNumber];
    if (Object.keys(copySlots).length === 0) {
      delete nextShotMap[shotId];
    } else {
      nextShotMap[shotId] = copySlots;
    }
  }

  return {
    ...project,
    updatedAtIso: new Date().toISOString(),
    sceneManualSlotLinksByScene: nextSceneMap,
    shotManualSlotLinksByShotId: nextShotMap,
  };
}

export function clearManualPlateLinkWithScope(
  project: ProjectPack,
  params: {
    shotId: string;
    sceneNumber: number;
    slotNumber: 1 | 2 | 3;
    scope: PlateApplyScope;
  },
): ProjectPack {
  const { shotId, sceneNumber, slotNumber, scope } = params;

  if (scope === 'shot') {
    const prevShotMap = project.shotManualSlotLinksByShotId ?? {};
    const prevSlots = prevShotMap[shotId];
    if (!prevSlots || !prevSlots[slotNumber]) return project;
    const nextSlots = { ...prevSlots };
    delete nextSlots[slotNumber];
    const nextShotMap = { ...prevShotMap };
    if (Object.keys(nextSlots).length === 0) {
      delete nextShotMap[shotId];
    } else {
      nextShotMap[shotId] = nextSlots;
    }
    return {
      ...project,
      updatedAtIso: new Date().toISOString(),
      shotManualSlotLinksByShotId: nextShotMap,
    };
  }

  const nextSceneMap: Record<number, Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>> = {
    ...(project.sceneManualSlotLinksByScene ?? {}),
  };
  const targetScenes =
    scope === 'scene_onward'
      ? project.scenes.filter((s) => s.sceneNumber >= sceneNumber).map((s) => s.sceneNumber)
      : [sceneNumber];

  for (const sc of targetScenes) {
    const existingSlots = nextSceneMap[sc];
    if (!existingSlots || !existingSlots[slotNumber]) continue;
    const nextSlots = { ...existingSlots };
    delete nextSlots[slotNumber];
    if (Object.keys(nextSlots).length === 0) {
      delete nextSceneMap[sc];
    } else {
      nextSceneMap[sc] = nextSlots;
    }
  }

  return {
    ...project,
    updatedAtIso: new Date().toISOString(),
    sceneManualSlotLinksByScene: nextSceneMap,
  };
}

export interface AutoHealContinuityReport {
  project: ProjectPack;
  seededClusterCount: number;
  seededStageLocationCount: number;
  seededLockedShotCount: number;
  validatedThresholdBridgeCount: number;
  purgedInvalidBridgeShotIds: string[];
  healedCustomPromptShotIds: string[];
}

/**
 * Self-resolving continuity, stagecraft & pure-video/dry-dialogue auto-healer.
 */
export function autoHealProjectContinuityAndStage(
  project: ProjectPack,
  options?: {
    seedAllSceneLockedShots?: boolean;
    approveEnvironmentClusters?: boolean;
    flowMode?: FlowGenerationMode;
  },
): AutoHealContinuityReport {
  const nowIso = new Date().toISOString();
  const isGold =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
  const flowMode = options?.flowMode ?? 'OMNI_FLASH_15S_720P';

  // 1. Seed / refresh ~30 Ghibli + urban/road environment clusters
  const plannedClusters = planProjectEnvironmentClusters(project);
  const nextClustersById: Record<string, AnimeEnvironmentClusterRecord> = {
    ...(project.environmentClustersById ?? {}),
  };
  for (const cluster of plannedClusters) {
    const prev = nextClustersById[cluster.clusterId];
    const approved = Boolean(options?.approveEnvironmentClusters || prev?.approved);
    nextClustersById[cluster.clusterId] = {
      ...cluster,
      approved,
      approvedAtIso: approved ? (prev?.approvedAtIso ?? nowIso) : undefined,
      thumbnailDataUrl: prev?.thumbnailDataUrl ?? cluster.thumbnailDataUrl,
    };
  }

  // Index cluster by sceneNumber for backdropBinding injection
  const clusterByScene = new Map<number, AnimeEnvironmentClusterRecord>();
  for (const c of Object.values(nextClustersById)) {
    for (const sc of c.sceneNumbers) {
      if (!clusterByScene.has(sc)) {
        clusterByScene.set(sc, c);
      }
    }
  }

  // 2. Seed StageLocationLayoutSpec across every scene + compute `relatedTo` lineage
  const nextLocationsByKey: Record<string, StageLocationLayoutSpec> = {
    ...(project.stageLocationsByKey ?? {}),
  };
  for (const scene of project.scenes) {
    const locKey = scene.locationKey || `loc_sc${String(scene.sceneNumber).padStart(3, '0')}`;
    const existing = nextLocationsByKey[locKey];
    const seeded =
      existing ??
      seedStageLocationForScene({
        sceneNumber: scene.sceneNumber,
        locationKey: locKey,
        sceneHeading: scene.slugline || scene.title,
      });
    const matchedCluster = clusterByScene.get(scene.sceneNumber);
    const backdropBinding =
      matchedCluster && matchedCluster.approved
        ? {
            clusterId: matchedCluster.clusterId,
            compositeRelPath: matchedCluster.compositeRelPath,
            skyRelPath: matchedCluster.skyRelPath,
            horizonPolesRelPath: matchedCluster.horizonPolesRelPath,
            treesGrassRelPath: matchedCluster.treesGrassRelPath,
            facadeAtlasRelPath: matchedCluster.facadeAtlasRelPath,
            sunRgb: matchedCluster.sunRgb,
            shadowRgb: matchedCluster.shadowRgb,
            approvedAtIso: matchedCluster.approvedAtIso,
          }
        : seeded.backdropBinding;

    nextLocationsByKey[seeded.locationKey] = {
      ...seeded,
      backdropBinding,
    };
  }

  const lineageGraph = buildEnvironmentLineageGraph(nextLocationsByKey);
  for (const [locKey, node] of Object.entries(lineageGraph)) {
    const loc = nextLocationsByKey[locKey];
    if (loc) {
      nextLocationsByKey[locKey] = {
        ...loc,
        relatedToLocationKey: node.relatedToLocationKey,
        compoundFamilyName: node.compoundFamilyName,
      };
    }
  }

  // 3. Validate & heal 2-shot natural threshold transition bridges
  const baseBridges: Record<string, TwoShotNaturalTransitionBridge> = isGold
    ? {
        ...seedCanonical135ThresholdBridgesMap(),
        ...(project.twoShotTransitionBridgesByShotId ?? {}),
      }
    : { ...(project.twoShotTransitionBridgesByShotId ?? {}) };

  const nextBridges: Record<string, TwoShotNaturalTransitionBridge> = {};
  const purgedInvalidBridgeShotIds: string[] = [];

  for (const [shotId, bridge] of Object.entries(baseBridges)) {
    const check = validateTwoShotNaturalTransitionBridge(bridge);
    if (check.valid && bridge.departureShotId.toUpperCase() === shotId.toUpperCase()) {
      nextBridges[shotId] = bridge;
    } else {
      purgedInvalidBridgeShotIds.push(shotId);
      // Restore canonical bridge on Gold-Standard if user override was invalid
      if (isGold) {
        const canonical = lookupCanonicalBibleTransitionBridge(shotId);
        if (canonical) {
          nextBridges[shotId] = canonical;
        }
      }
    }
  }

  // 4. Scrub any custom prompt overrides of forbidden music/SFX/foley lexicon, 3D Blender jargon leaks,
  // and enforce Anti-Ghost Rules A-D + explicit gender/age tags + POPULATION LOCK.
  const healedCustomPromptShotIds: string[] = [];
  const nextCustomFlowPrompts: Record<string, string> = {
    ...(project.customFlowPromptByShotId ?? {}),
  };
  const nextManualSlotLinksByShotId: Record<string, Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>> = {
    ...(project.shotManualSlotLinksByShotId ?? {}),
  };

  // Pre-compile referenced custom-override scenes once so the auto-healer knows each shot's exact visible population
  const sceneNumbersNeedingHeal = new Set<number>();
  for (const shotId of [
    ...Object.keys(nextCustomFlowPrompts),
    ...Object.keys(nextManualSlotLinksByShotId),
  ]) {
    const m = /^SC(\d+)_/i.exec(shotId);
    if (m) sceneNumbersNeedingHeal.add(Number.parseInt(m[1], 10));
  }
  const baselineShotsById = new Map<
    string,
    ReturnType<typeof compileProjectSceneFlowPackage>['shots'][number]
  >();
  for (const scNum of sceneNumbersNeedingHeal) {
    if (!project.scenes.some((s) => s.sceneNumber === scNum)) continue;
    const basePkg = compileProjectSceneFlowPackage(
      { ...project, customFlowPromptByShotId: {}, shotManualSlotLinksByShotId: {} },
      scNum,
      { flowMode },
    );
    for (const sh of basePkg.shots) {
      baselineShotsById.set(sh.shotId, sh);
    }
  }

  // Rule B auto-heal: Strip off-screen human @Character manual slot links attached to 0-person / cat-only shots
  for (const [shotId, manualSlots] of Object.entries(nextManualSlotLinksByShotId)) {
    const baseShot = baselineShotsById.get(shotId);
    if (!baseShot || !manualSlots) continue;
    const basePop = resolveShotVisiblePopulation({
      title: baseShot.title,
      shotScaleLabel: baseShot.shotScaleLabel,
      compositionLabel: baseShot.compositionLabel,
      actionText: baseShot.slots.actionLine,
      boundSlots: baseShot.flowReferenceSlots,
      characterHandle: baseShot.characterIngredient?.handle ?? null,
      characterLabel: baseShot.characterIngredient?.label ?? null,
      characterKey: baseShot.characterIngredient?.characterKey ?? null,
    });
    if (basePop.visibleHumanCount === 0) {
      let cleanedManual: Partial<Record<1 | 2 | 3, ManualSlotPlateLink>> | null = null;
      for (const slotKey of [1, 2, 3] as const) {
        const entry = manualSlots[slotKey];
        if (!entry) continue;
        const looksLikeHumanChar =
          slotKey === 2 &&
          !entry.isVehicleOrCabinSubject &&
          !isPetCharacter({ handle: entry.handle, label: entry.label }) &&
          !/^@(?:Flores|Santa|Valverde|Grober|Harbour|NYC|Scene|Prop|Portrait|Charcoal|Aviator|Kraft|Yellow|Cadillac|Cutlass|Jaguar)/i.test(
            entry.handle,
          );
        if (looksLikeHumanChar) {
          if (!cleanedManual) cleanedManual = { ...manualSlots };
          delete cleanedManual[slotKey];
        }
      }
      if (cleanedManual) {
        nextManualSlotLinksByShotId[shotId] = cleanedManual;
        healedCustomPromptShotIds.push(shotId);
      }
    }
  }

  for (const [shotId, rawCustom] of Object.entries(nextCustomFlowPrompts)) {
    if (!rawCustom || !rawCustom.trim()) continue;
    let healed = stripForbiddenAudioMusicAndSfxLexicon(rawCustom);
    BLENDER_3D_LEAK_REGEX.lastIndex = 0;
    if (BLENDER_3D_LEAK_REGEX.test(healed)) {
      healed = healed.replace(
        /\b(?:keyframe|keyframes|armature|gizmo|raycast|mesh|quaternion|bezier|f-curve|viewport|frustum|euler|rigging|polygon|vertices)\b/gi,
        'frame',
      );
    }
    // Strip unauthorized single-shot multi-beat Image 2 sequences when shot has no validated bridge
    if (!nextBridges[shotId]) {
      healed = healed.replace(
        /\bImage\s*2\b[^.\n]{0,140}\b(?:controls\s+final\s+arrival|arrival\s+composition|transition\s+sequence|multi-beat\s+sequence)[^.\n]*\.?/gi,
        '',
      );
    }

    const baseShot = baselineShotsById.get(shotId);
    const shotPop = baseShot
      ? resolveShotVisiblePopulation({
          title: baseShot.title,
          shotScaleLabel: baseShot.shotScaleLabel,
          compositionLabel: baseShot.compositionLabel,
          actionText: baseShot.slots.actionLine,
          boundSlots: baseShot.flowReferenceSlots,
          characterHandle: baseShot.characterIngredient?.handle ?? null,
          characterLabel: baseShot.characterIngredient?.label ?? null,
          characterKey: baseShot.characterIngredient?.characterKey ?? null,
        })
      : null;

    // Rule A auto-heal: strip "visible character" / "lips" / "mouths" on 0-person custom overrides
    if (shotPop && shotPop.visibleHumanCount === 0) {
      if (ZERO_PERSON_FORBIDDEN_LIP_MOUTH_REGEX.test(healed)) {
        healed = healed
          .split('\n')
          .map((line) => {
            if (/^AUDIO:/i.test(line)) {
              const guideMatch = /\s+(NLE\s+(?:V\.O\.|O\.S\.)\s+(?:GUIDE|DIALOGUE)\s+TRACK\s*—.*)$/i.exec(line);
              const guide = guideMatch ? ` ${guideMatch[1]}` : '';
              return `AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.${guide}`;
            }
            return stripZeroPersonLipAndVisibleCharPhrases(line);
          })
          .join('\n');
      }
    } else if (shotPop && shotPop.visibleHumanCount >= 1) {
      // Explicit gender/age lock auto-heal on populated or hand-insert custom overrides
      if (shotPop.isHandOnlyInsert && shotPop.handOwner) {
        healed = rewriteBareHandInsertMentions(
          healed,
          shotPop.handOwner.profile.handAnatomyTag,
          shotPop.handOwner.displayName,
        );
      }
      if (!EXPLICIT_GENDER_AGE_TOKEN_REGEX.test(healed)) {
        const primaryHuman = shotPop.visibleHumans[0];
        if (primaryHuman) {
          const identityCue = shotPop.isHandOnlyInsert
            ? primaryHuman.profile.handAnatomyTag
            : `${primaryHuman.profile.genderAgeTag} ${primaryHuman.displayName}`;
          healed = `${healed.trim()} Subject identity: ${identityCue}.`;
        }
      }
    }

    // Rule C & Rule D auto-heal: inject missing POPULATION LOCK & turnaround anti-cloning guard
    const requiredPopLock = shotPop
      ? buildPopulationLockClause(shotPop)
      : 'POPULATION LOCK: Strictly match approved onscreen character occupancy with zero extra background people or ghost silhouettes.';
    const requiredTurnaroundGuard = shotPop
      ? buildTurnaroundAntiCloningClause(shotPop.attachedHumanTurnaroundHandles)
      : '';
    if (!POPULATION_LOCK_REGEX.test(healed)) {
      if (/^STYLE\s*&\s*CONTINUITY\s+LOCK:/im.test(healed)) {
        healed = healed.replace(
          /^(STYLE\s*&\s*CONTINUITY\s+LOCK:.*)$/im,
          `$1 ${requiredPopLock}${requiredTurnaroundGuard ? ` ${requiredTurnaroundGuard}` : ''}`,
        );
      } else {
        healed = `${healed.trim()} ${requiredPopLock}${requiredTurnaroundGuard ? ` ${requiredTurnaroundGuard}` : ''}`;
      }
    } else if (requiredTurnaroundGuard && !TURNAROUND_ANTI_CLONING_REGEX.test(healed)) {
      healed = healed.replace(
        /^(STYLE\s*&\s*CONTINUITY\s+LOCK:.*)$/im,
        `$1 ${requiredTurnaroundGuard}`,
      );
    }

    // Dynamic Cut-Matched Duration auto-heal: replace hardcoded 15s / decimal handle padding with integer Cut + 2s handles
    if (baseShot) {
      const timing = computeCutMatchedDurationTiming(baseShot.editorialDurationSec);
      const genStr = formatDurationSecCompact(timing.dailyTotalDurationSec);
      const cutStr = formatDurationSecCompact(timing.editorialDurationSec);
      const coreEndStr = formatDurationSecCompact(timing.coreEndSec);
      if (timing.dailyTotalDurationSec !== 15) {
        healed = healed
          .replace(
            /ACTION\s*\(\s*15(?:\.0)?s\s+REAL-TIME(?:\s+1\.0x)?\s*\):/gi,
            `ACTION (${genStr}s REAL-TIME 1.0x):`,
          )
          .replace(
            /Continuous\s+15(?:\.0)?-?second\s+24fps\s+shot/gi,
            `Continuous ${genStr}-second 24fps shot (${cutStr}s cut + 2s handles)`,
          )
          .replace(/(?:From\s+)?0\.0s\s+to\s+2\.0s/gi, 'From 0s to 1s (Lead-In Handle)')
          .replace(
            /(?:from\s+)?2\.0s\s+to\s+13\.0s/gi,
            `From 1s to ${coreEndStr}s (Core Cut Action — ${cutStr}s)`,
          )
          .replace(
            /(?:from\s+)?13\.0s\s+to\s+15\.0s/gi,
            `From ${coreEndStr}s to ${genStr}s (Lead-Out Handle)`,
          );
      }
      healed = healed
        .replace(/(?:From\s+)?0\.0s\s+to\s+1\.0s/gi, 'From 0s to 1s')
        .replace(/1\.0s\s+to\s+(\d+)\.0s/gi, '1s to $1s')
        .replace(/(\d+)\.0s\s+to\s+(\d+)\.0s/gi, '$1s to $2s')
        .replace(/\+\s*1\.0s\s+lead-in\s+\+\s*1\.0s\s+lead-out/gi, '+ 2s handles');
    }

    // Ensure every custom prompt override includes a compliant Hard Rule 1 AUDIO: line
    if (!/\bAUDIO:\s*/i.test(healed)) {
      const defaultAudio =
        shotPop && shotPop.visibleHumanCount === 0
          ? 'AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, zero music.'
          : baseShot?.deliveryType === 'vocal_nonverbal'
            ? 'AUDIO: Clean dry solo human voice of the onscreen character making the vocal sound synced naturally to their mouth, settling into quiet silence when finished. Zero synthetic sound effects, zero other voices, and no background music.'
            : 'AUDIO: Pure silent video output only, silent closed lips (natural closed silent lips). No spoken dialogue, zero sound effects, zero ambient foley, zero music.';
      healed = `${healed.trim()}\n${defaultAudio}`;
    }
    healed = healed.replace(/\u2026/g, '').trim();
    if (healed !== rawCustom) {
      nextCustomFlowPrompts[shotId] = healed;
      if (!healedCustomPromptShotIds.includes(shotId)) {
        healedCustomPromptShotIds.push(shotId);
      }
    }
  }

  // 5. Seed LockedShotStageRecord entries across target scenes (all scenes on <=30-scene scripts or when requested; SC001 + existing scenes on 135-scene scripts)
  const seedAll = options?.seedAllSceneLockedShots ?? project.scenes.length <= 30;
  const nextLockedShots: Record<string, LockedShotStageRecord> = {
    ...(project.lockedStageShotsByShotId ?? {}),
  };
  let seededLockedShotCount = 0;

  const tempProjectForCompile: ProjectPack = {
    ...project,
    environmentClustersById: nextClustersById,
    stageLocationsByKey: nextLocationsByKey,
    twoShotTransitionBridgesByShotId: nextBridges,
    customFlowPromptByShotId: nextCustomFlowPrompts,
    shotManualSlotLinksByShotId: nextManualSlotLinksByShotId,
  };

  for (const scene of project.scenes) {
    if (!seedAll && scene.sceneNumber !== 1) continue;
    const pkg = compileProjectSceneFlowPackage(tempProjectForCompile, scene.sceneNumber, {
      flowMode,
    });
    const locKey =
      scene.locationKey && nextLocationsByKey[scene.locationKey]
        ? scene.locationKey
        : Object.keys(nextLocationsByKey)[0];
    const locSpec =
      (locKey ? nextLocationsByKey[locKey] : undefined) ??
      seedStageLocationForScene({
        sceneNumber: scene.sceneNumber,
        locationKey: scene.locationKey,
        sceneHeading: scene.slugline,
      });

    for (const shot of pkg.shots) {
      const prev = nextLockedShots[shot.shotId];
      const bridge = nextBridges[shot.shotId] ?? null;
      if (prev) {
        nextLockedShots[shot.shotId] = {
          ...prev,
          flowInputMode: bridge ? 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' : 'FRAMES_SINGLE_SHOT_LOCK',
          transitionBridge: bridge,
        };
      } else {
        const charNames = shot.characterIngredient ? [shot.characterIngredient.label] : [];
        nextLockedShots[shot.shotId] = seedDefaultLockedShotStageRecord({
          sceneNumber: scene.sceneNumber,
          shotNumber: shot.shotNumber,
          location: locSpec,
          characterNames: charNames,
          stagingHint: shot.plainDirectionPrompt,
          isGoldStandardProject: isGold,
          nowIso,
        });
        seededLockedShotCount += 1;
      }
    }
  }

  // Also synchronize any pre-existing locked shots outside the seeded scene subset with validated bridges
  for (const [shotId, locked] of Object.entries(nextLockedShots)) {
    const bridge = nextBridges[shotId] ?? null;
    if (
      locked.flowInputMode !==
      (bridge ? 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' : 'FRAMES_SINGLE_SHOT_LOCK')
    ) {
      nextLockedShots[shotId] = {
        ...locked,
        flowInputMode: bridge ? 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' : 'FRAMES_SINGLE_SHOT_LOCK',
        transitionBridge: bridge,
      };
    }
  }

  const healedProject: ProjectPack = {
    ...tempProjectForCompile,
    updatedAtIso: nowIso,
    lockedStageShotsByShotId: nextLockedShots,
  };

  return {
    project: healedProject,
    seededClusterCount: Object.keys(nextClustersById).length,
    seededStageLocationCount: Object.keys(nextLocationsByKey).length,
    seededLockedShotCount,
    validatedThresholdBridgeCount: Object.keys(nextBridges).length,
    purgedInvalidBridgeShotIds,
    healedCustomPromptShotIds,
  };
}

/**
 * Applies a structured `OneSwoopDirectorPatchSpec` from an external AI conductor or MCP client in one deterministic transaction.
 */
export function applyOneSwoopDirectorPatch(
  project: ProjectPack,
  patch: OneSwoopDirectorPatchSpec,
): {
  project: ProjectPack;
  appliedVoiceLocks: number;
  appliedPlateScopeLinks: number;
  appliedTransitionBridges: number;
  rejectedTransitionBridges: Array<{ shotId: string; reasons: string[] }>;
} {
  const nowIso = new Date().toISOString();
  let next: ProjectPack = { ...project, updatedAtIso: nowIso };
  let appliedVoiceLocks = 0;
  let appliedPlateScopeLinks = 0;
  let appliedTransitionBridges = 0;
  const rejectedTransitionBridges: Array<{ shotId: string; reasons: string[] }> = [];

  if (patch.voiceLocksToSet) {
    const nextVoiceMap: Record<string, FlowAssignedVoiceLockRecord> = {
      ...(next.flowVoiceLocksByGroup ?? {}),
    };
    for (const [groupId, spec] of Object.entries(patch.voiceLocksToSet)) {
      const prev = nextVoiceMap[groupId];
      const handle: `@${string}` =
        spec.primaryHandle ?? prev?.primaryVoiceLockedHandle ?? (`@${groupId}` as `@${string}`);
      nextVoiceMap[groupId] = {
        voiceGroupId: groupId,
        characterDisplayName: prev?.characterDisplayName ?? groupId,
        flowUiAssignedVoiceName: spec.flowUiAssignedVoiceName,
        primaryVoiceLockedHandle: handle,
        linkedHandles: prev?.linkedHandles ?? [handle],
        updatedAtIso: nowIso,
      };
      appliedVoiceLocks += 1;
    }
    next = { ...next, flowVoiceLocksByGroup: nextVoiceMap };
  }

  if (patch.plateScopeLinks) {
    for (const item of patch.plateScopeLinks) {
      const shotId = `SC${String(item.sceneNumber).padStart(3, '0')}_SH01`;
      const manualLink: ManualSlotPlateLink = {
        handle: item.handle,
        label: item.label,
        humanDisplayBadge: item.label,
        masterFilename: item.filename,
        fullFileName: item.filename,
      };
      next = applyManualPlateLinkWithScope(next, {
        shotId,
        sceneNumber: item.sceneNumber,
        slotNumber: item.slotNumber,
        link: manualLink,
        scope: item.scope,
      });
      appliedPlateScopeLinks += 1;
    }
  }

  if (patch.transitionBridgesToLink) {
    const nextBridges: Record<string, TwoShotNaturalTransitionBridge> = {
      ...(next.twoShotTransitionBridgesByShotId ?? {}),
    };
    for (const candidate of patch.transitionBridgesToLink) {
      const check = validateTwoShotNaturalTransitionBridge(candidate);
      if (check.valid) {
        nextBridges[candidate.departureShotId] = candidate;
        appliedTransitionBridges += 1;
      } else {
        rejectedTransitionBridges.push({
          shotId: candidate.departureShotId || 'UNKNOWN',
          reasons: check.reasons,
        });
      }
    }
    next = { ...next, twoShotTransitionBridgesByShotId: nextBridges };
  }

  if (patch.autoHealAudioAndMultiBeat) {
    next = autoHealProjectContinuityAndStage(next, {
      approveEnvironmentClusters: Boolean(patch.approveAllThreeJsBlockouts),
    }).project;
  }

  if (patch.approveAllThreeJsBlockouts) {
    const upgradedLocked: Record<string, LockedShotStageRecord> = {};
    for (const [shotId, rec] of Object.entries(next.lockedStageShotsByShotId ?? {})) {
      upgradedLocked[shotId] = {
        ...rec,
        stageFrameTier: 'approved_2d_keyframe',
        lockedAtIso: nowIso,
      };
    }
    const upgradedClusters: Record<string, AnimeEnvironmentClusterRecord> = {};
    for (const [cid, cl] of Object.entries(next.environmentClustersById ?? {})) {
      upgradedClusters[cid] = {
        ...cl,
        approved: true,
        approvedAtIso: cl.approvedAtIso ?? nowIso,
      };
    }
    next = {
      ...next,
      lockedStageShotsByShotId: upgradedLocked,
      environmentClustersById: upgradedClusters,
    };
  }

  return {
    project: next,
    appliedVoiceLocks,
    appliedPlateScopeLinks,
    appliedTransitionBridges,
    rejectedTransitionBridges,
  };
}

export interface ShotConductorContextPacket {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  sceneSlugline: string;
  locationKey: string;
  lineageNode: EnvironmentLineageNode | null;
  environmentCluster: AnimeEnvironmentClusterRecord | null;
  lockedStageRecord: LockedShotStageRecord | null;
  productionSpec: ArtCraftShotProductionSpec;
  compiledFlowPrompt: string;
  safetyPassed: boolean;
  safetyViolations: string[];
}

/**
 * Builds a complete, self-contained JSON packet for any single shot (`SC<NNN>_SH<NN>`)
 * so an external AI conductor or `craft-mcp-server` tool call has full spatial, lineage,
 * voice-lock, threshold-bridge, and 8-rule safety context without querying the UI.
 */
export function buildShotConductorContextPacket(
  project: ProjectPack,
  shotIdRaw: string,
  flowMode: FlowGenerationMode = 'OMNI_FLASH_15S_720P',
): ShotConductorContextPacket {
  const match = /^SC(\d{1,3})_SH(\d{1,3})$/i.exec(shotIdRaw.trim());
  if (!match) {
    throw new Error(`Invalid shotId '${shotIdRaw}'. Expected SC<NNN>_SH<NN>.`);
  }
  const sceneNumber = Number(match[1]);
  const shotNumber = Number(match[2]);
  const shotId = `SC${String(sceneNumber).padStart(3, '0')}_SH${String(shotNumber).padStart(2, '0')}`;

  const scene = project.scenes.find((s) => s.sceneNumber === sceneNumber);
  if (!scene) {
    throw new Error(`Scene ${sceneNumber} not found in project '${project.projectTitle}'.`);
  }

  const pkg = compileProjectSceneFlowPackage(project, sceneNumber, { flowMode });
  const shot: CompiledFlowShot | undefined =
    pkg.shots.find((s) => s.shotId.toUpperCase() === shotId) ?? pkg.shots[shotNumber - 1];
  if (!shot) {
    throw new Error(`Shot ${shotId} not found in Scene ${sceneNumber} (${pkg.shots.length} cuts).`);
  }

  const sceneAudit = auditCompiledSceneRenderSafety(pkg, {
    isGoldStandard: project.isBuiltInGoldStandard,
  });
  const shotViolations = sceneAudit.violations
    .filter((v) => v.shotId === shot.shotId)
    .map((v) => `[${v.ruleId}] ${v.message}`);

  const lineageGraph = buildEnvironmentLineageGraph(
    project.stageLocationsByKey ??
      Object.fromEntries(
        Object.values(project.locationsByKey).map((l) => [
          l.key,
          { locationKey: l.key, locationName: l.name },
        ]),
      ),
  );
  const lineageNode = lineageGraph[scene.locationKey] ?? null;

  const clusters = project.environmentClustersById
    ? Object.values(project.environmentClustersById)
    : planProjectEnvironmentClusters(project);
  const environmentCluster =
    clusters.find((c) => c.sceneNumbers.includes(sceneNumber)) ?? null;

  const lockedStageRecord = project.lockedStageShotsByShotId?.[shot.shotId] ?? null;

  const deliveryType = shot.deliveryType ?? 'silent';
  const candidateHandles: `@${string}`[] = [];
  if (shot.characterIngredient?.handle) {
    candidateHandles.push(shot.characterIngredient.handle);
  }
  const isGold =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;

  const productionSpec =
    project.stageProductionSpecsByShotId?.[shot.shotId] ??
    compileArtCraftShotProductionSpec({
      shotId: shot.shotId,
      sceneNumber,
      shotNumber: shot.shotNumber,
      stageFrameTier: lockedStageRecord?.stageFrameTier ?? 'threejs_3d_blockout',
      durationSeconds: shot.editorialDurationSec,
      focalMm: lockedStageRecord?.camera.focalMm ?? 35,
      cameraMoveClause: `${shot.lensMm} ${shot.shotScaleLabel} (${shot.compositionLabel})`,
      singleBeatActionClause: shot.plainDirectionPrompt,
      involvesFreddie:
        Boolean(shot.characterIngredient?.characterKey?.startsWith('freddie_')) ||
        /@Freddie_/i.test(shot.compiledFlowPrompt ?? shot.flowPrompt),
      deliveryType,
      speakerName: shot.speakerDisplayName ?? null,
      quoteFreeSpokenWords: shot.sanitizedSpokenDialogue ?? null,
      voFlowMode: project.voFlowMode,
      candidateCharacterHandles: candidateHandles,
      flowVoiceLocksByGroup: project.flowVoiceLocksByGroup,
      candidateBridge: project.twoShotTransitionBridgesByShotId?.[shot.shotId] ?? null,
      useCanonicalBibleRegistry: isGold,
    });

  return {
    shotId: shot.shotId,
    sceneNumber,
    shotNumber: shot.shotNumber,
    sceneSlugline: scene.slugline,
    locationKey: scene.locationKey,
    lineageNode,
    environmentCluster,
    lockedStageRecord,
    productionSpec,
    compiledFlowPrompt: shot.compiledFlowPrompt ?? shot.flowPrompt,
    safetyPassed: shotViolations.length === 0,
    safetyViolations: shotViolations,
  };
}

export interface HeadlessProjectAuditSummary {
  projectId: string;
  projectTitle: string;
  flowMode: FlowGenerationMode;
  totalScenes: number;
  totalShots: number;
  singleShotFrame0Count: number;
  twoShotThresholdBridgeCount: number;
  blockerCount: number;
  warningCount: number;
  passesAll8Rules: boolean;
  ruleBreakdown: RenderSafetyRuleStatus[];
  scenesWithViolations: SceneRenderSafetyAudit[];
}

/**
 * Runs a deterministic synchronous 8-rule `renderSafetyAuditor` sweep across every scene in `project`
 * (`0` DOM globals, `0` `requestIdleCallback` dependencies).
 */
export function auditStudioProjectHeadless(
  project: ProjectPack,
  flowMode: FlowGenerationMode = 'OMNI_FLASH_15S_720P',
): HeadlessProjectAuditSummary {
  const isGold =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
  let totalShots = 0;
  let singleShotFrame0Count = 0;
  let twoShotThresholdBridgeCount = 0;
  let blockerCount = 0;
  let warningCount = 0;
  const scenesWithViolations: SceneRenderSafetyAudit[] = [];

  const ruleTotals = new Map<string, { label: string; count: number }>();

  for (const scene of project.scenes) {
    const pkg = compileProjectSceneFlowPackage(project, scene.sceneNumber, { flowMode });
    const audit = auditCompiledSceneRenderSafety(pkg, { isGoldStandard: isGold });
    totalShots += pkg.shots.length;

    for (const s of pkg.shots) {
      if (s.flowInputMode === 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE') {
        twoShotThresholdBridgeCount += 1;
      } else {
        singleShotFrame0Count += 1;
      }
    }

    for (const r of audit.ruleBreakdown) {
      const prev = ruleTotals.get(r.ruleId) ?? { label: r.label, count: 0 };
      prev.count += r.violationCount;
      ruleTotals.set(r.ruleId, prev);
    }
    for (const v of audit.violations) {
      if (v.severity === 'blocker') blockerCount += 1;
      else warningCount += 1;
    }
    if (audit.violations.length > 0) {
      scenesWithViolations.push(audit);
    }
  }

  const ruleBreakdown: RenderSafetyRuleStatus[] = Array.from(ruleTotals.entries()).map(
    ([ruleId, info]) => ({
      ruleId: ruleId as RenderSafetyRuleStatus['ruleId'],
      label: info.label,
      passed: info.count === 0,
      violationCount: info.count,
      summary: info.count === 0 ? '0 violations' : `${info.count} violation(s)`,
    }),
  );

  return {
    projectId: project.projectId,
    projectTitle: project.projectTitle,
    flowMode,
    totalScenes: project.scenes.length,
    totalShots,
    singleShotFrame0Count,
    twoShotThresholdBridgeCount,
    blockerCount,
    warningCount,
    passesAll8Rules: blockerCount === 0,
    ruleBreakdown,
    scenesWithViolations,
  };
}
