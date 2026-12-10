// SPDX-License-Identifier: Apache-2.0
import { renumberDirectorCuts } from './directorOverrides';
import {
  type ExtractedRawIngredientCandidate,
  wireExtractedIngredientsIntoProjectPack,
} from './ingredientAutoPopulator';
import type { ScreenplaySceneSpec, ScriptBeatSpec } from './movieBibleData';
import { SpeechMode } from './pipelineRules';
import {
  buildProjectPackFromScreenplayAndPdfs,
  chunkScenesForEnrichment,
} from './projectOnboarder';
import type { TheatricalCutDescriptor } from './shotDecisionEngine';
import { craftAiCore, Type } from '../craft/craftAiCore';
import { rebindLinkedPlatesToProject } from '../services/plateLinkingService';
import { resolveActiveGeminiApiKey } from './studioSettingsStore';
import {
  type CustomTriggerPropSpec,
  type GeminiSceneRefinementItem,
  type ProjectCharacterManifestEntry,
  type ProjectPack,
  type ProjectSceneSheetManifestEntry,
  getVisualStylePresetSpec,
} from '../types/projectPack';

export interface ArchivedRemovedSceneSummary {
  previousSceneNumber: number;
  slugline: string;
  title: string;
}

export interface ScreenplayCommitDiffResult {
  updatedProject: ProjectPack;
  unchangedCount: number;
  modifiedCount: number;
  insertedCount: number;
  removedCount: number;
  unchangedSceneNumbers: number[];
  modifiedSceneNumbers: number[];
  insertedSceneNumbers: number[];
  archivedScenes: ArchivedRemovedSceneSummary[];
  oldToNewSceneMap: Record<number, number>;
  usedTargetedGemini: boolean;
  commitSummaryBanner: string;
}

export function normalizeSluglineForDiff(slugline: string): string {
  return slugline
    .toUpperCase()
    .replace(/^\s*(?:SCENE\s+)?#?\d+[A-Z]?\s*[:.-]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*/g, ' - ')
    .trim();
}

function extractNormalizedSceneBodyForDiff(
  scene: ScreenplaySceneSpec,
  customBeats?: ScriptBeatSpec[],
): string {
  const beats = customBeats && customBeats.length > 0 ? customBeats : scene.scriptBeats;
  if (beats && beats.length > 0) {
    return beats
      .map((b) =>
        [
          b.speakerId ?? '',
          b.speechMode ?? '',
          b.action ?? '',
          b.line ?? '',
        ]
          .join('|')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .join('\n');
  }

  return [
    scene.establishingBeat,
    scene.stagingActionBeat,
    scene.dialogueSpeakerId,
    scene.dialogueMode,
    scene.dialogueLine ?? '',
    scene.insertPropDetail,
    scene.closingCoda ?? '',
  ]
    .map((part) => (part ?? '').toLowerCase().replace(/\s+/g, ' ').trim())
    .join('\n');
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function computeSceneContentFingerprint(
  scene: ScreenplaySceneSpec,
  customBeats?: ScriptBeatSpec[],
): string {
  const slugKey = normalizeSluglineForDiff(scene.slugline);
  const bodyKey = extractNormalizedSceneBodyForDiff(scene, customBeats);
  return `${slugKey}::${fnv1aHex(`${slugKey}\n${bodyKey}`)}`;
}

function computeTokenJaccard(a: string, b: string): number {
  const setA = new Set(
    a
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3),
  );
  const setB = new Set(
    b
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3),
  );
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function computeLcsIndexPairs<T, U>(
  left: readonly T[],
  right: readonly U[],
  equals: (l: T, r: U) => boolean,
): Array<[number, number]> {
  const m = left.length;
  const n = right.length;
  if (m === 0 || n === 0) return [];

  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (equals(left[i], right[j])) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (equals(left[i], right[j])) {
      pairs.push([i, j]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return pairs;
}

function remapCompletedShotIds(
  completedShotIds: Record<string, boolean>,
  oldToNewMap: Map<number, { newSceneNumber: number; status: 'unchanged' | 'modified' }>,
): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  const shotKeyRegex = /^SC(\d{3,})_(?:SH|SHOT)(\d{2,})$/i;

  for (const [shotId, isDone] of Object.entries(completedShotIds)) {
    if (!isDone) continue;
    const match = shotKeyRegex.exec(shotId.trim());
    if (!match) continue;
    const oldSceneNum = Number(match[1]);
    const shotNumPad = match[2];
    const mapped = oldToNewMap.get(oldSceneNum);
    // Preserve completion checkmarks strictly on unchanged scenes (even when shifted!)
    if (mapped && mapped.status === 'unchanged') {
      const padNew = String(mapped.newSceneNumber).padStart(3, '0');
      next[`SC${padNew}_SH${shotNumPad}`] = true;
    }
  }
  return next;
}

function remapShotKeyedRecord<V>(
  source: Record<string, V> | undefined,
  oldToNewMap: Map<number, { newSceneNumber: number; status: 'unchanged' | 'modified' }>,
): Record<string, V> | undefined {
  if (!source) return undefined;
  const next: Record<string, V> = {};
  const shotKeyRegex = /^SC(\d{3,})_(?:SH|SHOT)(\d{2,})$/i;

  for (const [shotId, val] of Object.entries(source)) {
    const match = shotKeyRegex.exec(shotId.trim());
    if (!match) continue;
    const oldSceneNum = Number(match[1]);
    const shotNumPad = match[2];
    const mapped = oldToNewMap.get(oldSceneNum);
    if (mapped && mapped.status === 'unchanged') {
      const padNew = String(mapped.newSceneNumber).padStart(3, '0');
      next[`SC${padNew}_SH${shotNumPad}`] = val;
    }
  }
  return next;
}

function remapSceneKeyedRecord<V>(
  source: Record<number, V> | undefined,
  oldToNewMap: Map<number, { newSceneNumber: number; status: 'unchanged' | 'modified' }>,
): Record<number, V> | undefined {
  if (!source) return undefined;
  const next: Record<number, V> = {};
  for (const [rawKey, val] of Object.entries(source)) {
    const oldSceneNum = Number(rawKey);
    const mapped = oldToNewMap.get(oldSceneNum);
    if (mapped) {
      next[mapped.newSceneNumber] = val;
    }
  }
  return next;
}

function slugifyPropKeyword(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'prop'
  );
}

/**
 * GitHub-Commit-Style Incremental Screenplay Diff & Merge Engine.
 *
 * Aligns a revised `.fountain` / `.txt` screenplay against the existing `ProjectPack`
 * using two-pass Longest Common Subsequence (`git diff`) content & slugline fingerprinting
 * rather than naive `sceneNumber == sceneNumber` indexing:
 *  - Unchanged scenes (even when shifted downstream/upstream by scene insertions or deletions)
 *    keep 100% of their custom shot overrides, completion checkmarks, and `@Ingredient` bindings.
 *  - Modified scenes recompile fresh 12-Trigger coverage while keeping project ingredient links.
 *  - Inserted scenes onboard cleanly and optionally run targeted `@google/genai` (`gemini-4-hydrogen`)
 *    enrichment strictly on `[...modifiedSceneNumbers, ...insertedSceneNumbers]`.
 *  - Removed scenes archive cleanly into `archivedScenes`.
 */
export async function commitRevisedScreenplayToProject(params: {
  currentProject: ProjectPack;
  revisedScreenplayText: string;
  runTargetedGeminiEnrichment?: boolean;
  customTargetedBatchGenerator?: (
    batchScenes: ScreenplaySceneSpec[],
    packContext: ProjectPack,
  ) => Promise<GeminiSceneRefinementItem[]>;
}): Promise<ScreenplayCommitDiffResult> {
  const { currentProject, revisedScreenplayText } = params;
  const trimmedScript = revisedScreenplayText.trim();
  if (!trimmedScript) {
    throw new Error('Provide non-empty revised .fountain or .txt screenplay text to commit.');
  }

  const candidatePack = buildProjectPackFromScreenplayAndPdfs({
    projectId: currentProject.projectId,
    projectTitle: currentProject.projectTitle,
    subtitle: currentProject.subtitle,
    visualStylePreset: currentProject.visualStylePreset,
    customStyleNotes: currentProject.customStyleNotes,
    cameraLockPreset: currentProject.cameraLockPreset,
    screenplayText: trimmedScript,
  });

  const oldScenes = currentProject.scenes;
  const newScenes = candidatePack.scenes;

  const oldFingerprints = oldScenes.map((s) =>
    computeSceneContentFingerprint(s, currentProject.customFountainBeatsByScene[s.sceneNumber]),
  );
  const newFingerprints = newScenes.map((s) => computeSceneContentFingerprint(s));

  const oldSlugs = oldScenes.map((s) => normalizeSluglineForDiff(s.slugline));
  const newSlugs = newScenes.map((s) => normalizeSluglineForDiff(s.slugline));

  // Pass 1: Exact content fingerprint LCS (identifies 100% unchanged scenes across arbitrary shifts)
  const exactAnchors = computeLcsIndexPairs(
    oldFingerprints,
    newFingerprints,
    (l, r) => l === r,
  );

  const oldToNewMap = new Map<
    number,
    { newSceneNumber: number; status: 'unchanged' | 'modified'; oldIndex: number; newIndex: number }
  >();
  const newIndexDecision = new Map<
    number,
    { status: 'unchanged' | 'modified' | 'inserted'; oldScene?: ScreenplaySceneSpec }
  >();
  const matchedOldIndices = new Set<number>();

  for (const [oldIdx, newIdx] of exactAnchors) {
    const oldScene = oldScenes[oldIdx];
    const newScene = newScenes[newIdx];
    matchedOldIndices.add(oldIdx);
    oldToNewMap.set(oldScene.sceneNumber, {
      newSceneNumber: newScene.sceneNumber,
      status: 'unchanged',
      oldIndex: oldIdx,
      newIndex: newIdx,
    });
    newIndexDecision.set(newIdx, {
      status: 'unchanged',
      oldScene,
    });
  }

  // Pass 2: Between exact LCS anchors, align modified scenes by normalized slugline LCS (or 1-to-1 edit similarity)
  const sentinelAnchors: Array<[number, number]> = [
    [-1, -1],
    ...exactAnchors,
    [oldScenes.length, newScenes.length],
  ];

  for (let a = 0; a < sentinelAnchors.length - 1; a += 1) {
    const [oldStart, newStart] = sentinelAnchors[a];
    const [oldEnd, newEnd] = sentinelAnchors[a + 1];

    const oldGapIndices: number[] = [];
    for (let oi = oldStart + 1; oi < oldEnd; oi += 1) oldGapIndices.push(oi);
    const newGapIndices: number[] = [];
    for (let ni = newStart + 1; ni < newEnd; ni += 1) newGapIndices.push(ni);

    if (oldGapIndices.length === 0 && newGapIndices.length === 0) continue;

    const slugPairs = computeLcsIndexPairs(
      oldGapIndices,
      newGapIndices,
      (oi, ni) => oldSlugs[oi] === newSlugs[ni],
    );

    const pairedOldInGap = new Set<number>();
    const pairedNewInGap = new Set<number>();

    for (const [relOld, relNew] of slugPairs) {
      const oi = oldGapIndices[relOld];
      const ni = newGapIndices[relNew];
      pairedOldInGap.add(oi);
      pairedNewInGap.add(ni);
      matchedOldIndices.add(oi);
      oldToNewMap.set(oldScenes[oi].sceneNumber, {
        newSceneNumber: newScenes[ni].sceneNumber,
        status: 'modified',
        oldIndex: oi,
        newIndex: ni,
      });
      newIndexDecision.set(ni, {
        status: 'modified',
        oldScene: oldScenes[oi],
      });
    }

    // Check remaining single 1-to-1 edited scene where slugline itself was lightly tweaked (e.g. DAY -> DUSK)
    const remOld = oldGapIndices.filter((oi) => !pairedOldInGap.has(oi));
    const remNew = newGapIndices.filter((ni) => !pairedNewInGap.has(ni));
    if (remOld.length === 1 && remNew.length === 1) {
      const oi = remOld[0];
      const ni = remNew[0];
      const oldBody = `${oldSlugs[oi]} ${extractNormalizedSceneBodyForDiff(oldScenes[oi])}`;
      const newBody = `${newSlugs[ni]} ${extractNormalizedSceneBodyForDiff(newScenes[ni])}`;
      if (computeTokenJaccard(oldBody, newBody) >= 0.35) {
        pairedOldInGap.add(oi);
        pairedNewInGap.add(ni);
        matchedOldIndices.add(oi);
        oldToNewMap.set(oldScenes[oi].sceneNumber, {
          newSceneNumber: newScenes[ni].sceneNumber,
          status: 'modified',
          oldIndex: oi,
          newIndex: ni,
        });
        newIndexDecision.set(ni, {
          status: 'modified',
          oldScene: oldScenes[oi],
        });
      }
    }

    for (const ni of newGapIndices) {
      if (!newIndexDecision.has(ni)) {
        newIndexDecision.set(ni, { status: 'inserted' });
      }
    }
  }

  // Assemble merged scenes & remapped director state
  const unchangedSceneNumbers: number[] = [];
  const modifiedSceneNumbers: number[] = [];
  const insertedSceneNumbers: number[] = [];
  const archivedScenes: ArchivedRemovedSceneSummary[] = [];

  for (let oi = 0; oi < oldScenes.length; oi += 1) {
    if (!matchedOldIndices.has(oi)) {
      archivedScenes.push({
        previousSceneNumber: oldScenes[oi].sceneNumber,
        slugline: oldScenes[oi].slugline,
        title: oldScenes[oi].title,
      });
    }
  }

  const mergedCharactersByKey = { ...currentProject.charactersByKey };
  const mergedLocationsByKey = { ...currentProject.locationsByKey };

  // Remap existing manifest sceneNumbers cleanly through oldToNewMap
  const remapSceneNumberList = (nums: readonly number[]): number[] => {
    const out = new Set<number>();
    for (const oldNum of nums) {
      const mapped = oldToNewMap.get(oldNum);
      if (mapped) {
        out.add(mapped.newSceneNumber);
      }
    }
    return Array.from(out).sort((a, b) => a - b);
  };

  const mergedCharManifest: ProjectCharacterManifestEntry[] = currentProject.characterManifest.map(
    (entry) => ({
      ...entry,
      sceneNumbers:
        entry.sceneNumbers.length === 0 ? [] : remapSceneNumberList(entry.sceneNumbers),
    }),
  );

  const mergedSceneManifest: ProjectSceneSheetManifestEntry[] =
    currentProject.sceneSheetManifest.map((entry) => ({
      ...entry,
      sceneNumbers: remapSceneNumberList(entry.sceneNumbers),
    }));

  const mergedCustomProps: CustomTriggerPropSpec[] = currentProject.customTriggerProps.map(
    (prop) => ({
      ...prop,
      sceneNumbers: prop.sceneNumbers ? remapSceneNumberList(prop.sceneNumbers) : undefined,
    }),
  );

  const nextOverrides: Record<number, TheatricalCutDescriptor[]> = {};
  const nextCustomBeats: Record<number, ScriptBeatSpec[]> = {};
  const nextFountainNotices: Record<number, string> = {};

  const mergedScenes: ScreenplaySceneSpec[] = newScenes.map((revScene, ni) => {
    const decision = newIndexDecision.get(ni) ?? { status: 'inserted' as const };
    const newNum = revScene.sceneNumber;

    if (decision.status === 'unchanged' && decision.oldScene) {
      const oldNum = decision.oldScene.sceneNumber;
      unchangedSceneNumbers.push(newNum);

      if (currentProject.sceneShotOverrides[oldNum]?.length) {
        nextOverrides[newNum] = renumberDirectorCuts(
          newNum,
          currentProject.sceneShotOverrides[oldNum],
        );
      }
      if (currentProject.customFountainBeatsByScene[oldNum]?.length) {
        nextCustomBeats[newNum] = currentProject.customFountainBeatsByScene[oldNum];
      }
      if (currentProject.fountainNoticeByScene[oldNum]) {
        nextFountainNotices[newNum] = currentProject.fountainNoticeByScene[oldNum];
      }

      return {
        ...decision.oldScene,
        sceneNumber: newNum,
      };
    }

    // Modified or Inserted scene: merge newly discovered characters, locations, and props without duplicates
    if (decision.status === 'modified') {
      modifiedSceneNumbers.push(newNum);
      nextFountainNotices[newNum] = `Updated via Git-diff commit (was Scene ${decision.oldScene?.sceneNumber ?? newNum})`;
    } else {
      insertedSceneNumbers.push(newNum);
      nextFountainNotices[newNum] = 'Added via Git-diff screenplay commit';
    }

    // Ensure location exists in mergedLocationsByKey & mergedSceneManifest
    let resolvedLocationKey =
      decision.oldScene?.locationKey && mergedLocationsByKey[decision.oldScene.locationKey]
        ? decision.oldScene.locationKey
        : revScene.locationKey;

    if (!mergedLocationsByKey[resolvedLocationKey]) {
      const candLoc = candidatePack.locationsByKey[revScene.locationKey];
      if (candLoc) {
        mergedLocationsByKey[resolvedLocationKey] = candLoc;
      }
    }

    const existingLocSheet = mergedSceneManifest.find(
      (s) => s.kind === 'scene' && s.locationKey === resolvedLocationKey,
    );
    if (existingLocSheet) {
      if (!existingLocSheet.sceneNumbers.includes(newNum)) {
        existingLocSheet.sceneNumbers.push(newNum);
        existingLocSheet.sceneNumbers.sort((a, b) => a - b);
      }
    } else {
      const candSheet = candidatePack.sceneSheetManifest.find(
        (s) => s.kind === 'scene' && s.locationKey === revScene.locationKey,
      );
      if (candSheet) {
        const collision = mergedSceneManifest.find(
          (s) => s.handle.toLowerCase() === candSheet.handle.toLowerCase(),
        );
        if (collision) {
          if (!collision.sceneNumbers.includes(newNum)) {
            collision.sceneNumbers.push(newNum);
            collision.sceneNumbers.sort((a, b) => a - b);
          }
          resolvedLocationKey = collision.locationKey ?? resolvedLocationKey;
        } else {
          mergedSceneManifest.push({
            ...candSheet,
            sceneNumbers: [newNum],
          });
        }
      }
    }

    // Ensure characters exist in mergedCharactersByKey & mergedCharManifest
    const resolvedCharKeys: string[] = [];
    for (const candCharKey of revScene.characterKeys) {
      const matchedExistingChar = mergedCharManifest.find(
        (c) =>
          c.characterKey === candCharKey ||
          c.speakerId === candCharKey ||
          c.characterName.toLowerCase().split(/\s+/)[0] === candCharKey.split('_')[0],
      );
      if (matchedExistingChar) {
        if (!resolvedCharKeys.includes(matchedExistingChar.characterKey)) {
          resolvedCharKeys.push(matchedExistingChar.characterKey);
        }
        if (
          matchedExistingChar.sceneNumbers.length > 0 &&
          !matchedExistingChar.sceneNumbers.includes(newNum)
        ) {
          matchedExistingChar.sceneNumbers.push(newNum);
          matchedExistingChar.sceneNumbers.sort((a, b) => a - b);
        }
      } else {
        const candEntry = candidatePack.characterManifest.find(
          (c) => c.characterKey === candCharKey,
        );
        if (candEntry) {
          mergedCharManifest.push({
            ...candEntry,
            sceneNumbers: [newNum],
          });
        }
        if (candidatePack.charactersByKey[candCharKey] && !mergedCharactersByKey[candCharKey]) {
          mergedCharactersByKey[candCharKey] = candidatePack.charactersByKey[candCharKey];
        }
        if (!resolvedCharKeys.includes(candCharKey)) {
          resolvedCharKeys.push(candCharKey);
        }
      }
    }

    const revSceneProse = [
      revScene.slugline,
      revScene.establishingBeat,
      revScene.stagingActionBeat,
      revScene.closingCoda ?? '',
    ].join(' ');
    for (const existingChar of mergedCharManifest) {
      if (resolvedCharKeys.includes(existingChar.characterKey)) continue;
      const firstWord = existingChar.characterName.split(/\s+/)[0]?.trim() ?? '';
      if (firstWord.length < 3) continue;
      const escapedWord = firstWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escapedWord}\\b`, 'i').test(revSceneProse)) {
        resolvedCharKeys.push(existingChar.characterKey);
        if (
          existingChar.sceneNumbers.length > 0 &&
          !existingChar.sceneNumbers.includes(newNum)
        ) {
          existingChar.sceneNumbers.push(newNum);
          existingChar.sceneNumbers.sort((a, b) => a - b);
        }
      }
    }

    // Merge any candidate trigger props wired to revScene.sceneNumber
    for (const candProp of candidatePack.customTriggerProps) {
      if (!candProp.sceneNumbers?.includes(newNum)) continue;
      const existingProp = mergedCustomProps.find(
        (p) =>
          p.propId.toLowerCase() === candProp.propId.toLowerCase() ||
          p.handle.toLowerCase() === candProp.handle.toLowerCase(),
      );
      if (existingProp) {
        const set = new Set([...(existingProp.sceneNumbers ?? []), newNum]);
        existingProp.sceneNumbers = Array.from(set).sort((a, b) => a - b);
      } else {
        mergedCustomProps.push({
          ...candProp,
          sceneNumbers: [newNum],
        });
      }

      const existingPropSheet = mergedSceneManifest.find(
        (s) =>
          s.kind === 'prop' &&
          (s.refId.toLowerCase() === candProp.propId.toLowerCase() ||
            s.handle.toLowerCase() === candProp.handle.toLowerCase()),
      );
      if (existingPropSheet) {
        if (!existingPropSheet.sceneNumbers.includes(newNum)) {
          existingPropSheet.sceneNumbers.push(newNum);
          existingPropSheet.sceneNumbers.sort((a, b) => a - b);
        }
      } else {
        mergedSceneManifest.push({
          refId: candProp.propId,
          handle: candProp.handle,
          kind: 'prop',
          label: candProp.label,
          pdfName: candProp.pdfName,
          pdfPage: candProp.pdfPage,
          visualDescriptor: candProp.visualDescriptor,
          negativeSurfaceLock: candProp.negativeSurfaceLock,
          sceneNumbers: [newNum],
        });
      }
    }

    return {
      ...revScene,
      sceneNumber: newNum,
      locationKey: resolvedLocationKey,
      characterKeys:
        resolvedCharKeys.length > 0
          ? resolvedCharKeys
          : (decision.oldScene?.characterKeys ?? revScene.characterKeys),
    };
  });

  const remappedCompletions = remapCompletedShotIds(
    currentProject.completedShotIds,
    oldToNewMap,
  );
  const remappedSceneManualLinks = remapSceneKeyedRecord(
    currentProject.sceneManualSlotLinksByScene,
    oldToNewMap,
  );
  const remappedShotManualLinks = remapShotKeyedRecord(
    currentProject.shotManualSlotLinksByShotId,
    oldToNewMap,
  );
  const remappedShotTargetAngles = remapShotKeyedRecord(
    currentProject.shotSlotTargetAnglesByShotId,
    oldToNewMap,
  );

  const plainOldToNewSceneNumberMap = new Map<number, number>();
  for (const [oldNum, mapping] of oldToNewMap.entries()) {
    plainOldToNewSceneNumberMap.set(oldNum, mapping.newSceneNumber);
  }

  const isNoOpDiff =
    unchangedSceneNumbers.length === currentProject.scenes.length &&
    modifiedSceneNumbers.length === 0 &&
    insertedSceneNumbers.length === 0 &&
    archivedScenes.length === 0;

  const styleSpec = getVisualStylePresetSpec(currentProject.visualStylePreset);

  let updatedProject: ProjectPack = {
    ...currentProject,
    isBuiltInGoldStandard: isNoOpDiff ? currentProject.isBuiltInGoldStandard : false,
    subtitle: isNoOpDiff
      ? currentProject.subtitle
      : `${mergedScenes.length} ${mergedScenes.length === 1 ? 'Scene' : 'Scenes'} · ${styleSpec.shortTag}`,
    updatedAtIso: new Date().toISOString(),
    scenes: mergedScenes,
    charactersByKey: mergedCharactersByKey,
    locationsByKey: mergedLocationsByKey,
    characterManifest: mergedCharManifest,
    sceneSheetManifest: mergedSceneManifest,
    customTriggerProps: mergedCustomProps,
    sceneShotOverrides: nextOverrides,
    customFountainBeatsByScene: nextCustomBeats,
    fountainNoticeByScene: nextFountainNotices,
    completedShotIds: remappedCompletions,
    sceneManualSlotLinksByScene: remappedSceneManualLinks,
    shotManualSlotLinksByShotId: remappedShotManualLinks,
    shotSlotTargetAnglesByShotId: remappedShotTargetAngles,
  };
  updatedProject = rebindLinkedPlatesToProject(updatedProject, plainOldToNewSceneNumberMap);

  // Optional targeted @google/genai enrichment strictly on modified & inserted scenes!
  let usedTargetedGemini = false;
  const changedTargetNumbers = new Set<number>([
    ...modifiedSceneNumbers,
    ...insertedSceneNumbers,
  ]);
  const changedScenes = updatedProject.scenes.filter((s) =>
    changedTargetNumbers.has(s.sceneNumber),
  );

  if (
    changedScenes.length > 0 &&
    (params.runTargetedGeminiEnrichment || Boolean(params.customTargetedBatchGenerator))
  ) {
    let runBatch = params.customTargetedBatchGenerator;
    if (!runBatch) {
      const { apiKey } = resolveActiveGeminiApiKey();
      if (apiKey) {
        const knownChars = updatedProject.characterManifest
          .map((c) => `${c.handle} (${c.label})`)
          .join(', ');
        const knownRooms = updatedProject.sceneSheetManifest
          .filter((s) => s.kind === 'scene')
          .map((s) => `${s.handle} (${s.label})`)
          .join(', ');

        runBatch = async (batchScenes: ScreenplaySceneSpec[]) => {
          const compact = batchScenes.map((s) => ({
            sceneNumber: s.sceneNumber,
            slugline: s.slugline,
            era: s.era,
            establishingBeat: s.establishingBeat,
            stagingActionBeat: s.stagingActionBeat,
            dialogueLine: s.dialogueLine,
          }));
          const resp = await craftAiCore.requests.generateText({
            scopeKey: `projectCommitDiff.refine.${updatedProject.projectId}.${batchScenes[0]?.sceneNumber ?? 0}`,
            apiKeyOverride: apiKey,
            contents: `Refine ONLY these ${batchScenes.length} modified/inserted screenplay scenes after a Git-diff script commit.
Available Character @Handles: ${knownChars || 'Auto'}
Available Scene @Handles: ${knownRooms || 'Auto'}
Changed Scenes JSON: ${JSON.stringify(compact)}`,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                scenes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      sceneNumber: { type: Type.INTEGER },
                      scenePacingMode: { type: Type.STRING },
                      activeCharacterHandles: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      primarySceneHandle: { type: Type.STRING },
                      heroPropTriggers: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            keyword: { type: Type.STRING },
                            propHandle: { type: Type.STRING },
                            propLabel: { type: Type.STRING },
                            visualDescriptor: { type: Type.STRING },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          });
          if (!resp.ok) {
            throw new Error(resp.reason ?? 'Targeted Gemini commit batch failed.');
          }
          const parsed = JSON.parse(resp.text || '{"scenes":[]}') as {
            scenes?: GeminiSceneRefinementItem[];
          };
          return Array.isArray(parsed.scenes) ? parsed.scenes : [];
        };
      }
    }

    if (runBatch) {
      try {
        const batches = chunkScenesForEnrichment(changedScenes, 20);
        const nextScenesCopy = updatedProject.scenes.map((s) => ({
          ...s,
          characterKeys: [...s.characterKeys],
        }));
        const nextCharCopy = updatedProject.characterManifest.map((c) => ({
          ...c,
          sceneNumbers: [...c.sceneNumbers],
        }));
        const nextSheetCopy = updatedProject.sceneSheetManifest.map((s) => ({
          ...s,
          sceneNumbers: [...s.sceneNumbers],
        }));
        const nextPropsCopy = updatedProject.customTriggerProps.map((p) => ({
          ...p,
          sceneNumbers: [...(p.sceneNumbers ?? [])],
        }));

        for (const batch of batches) {
          const items = await runBatch(batch, updatedProject);
          for (const item of items) {
            if (!changedTargetNumbers.has(item.sceneNumber)) continue;
            const target = nextScenesCopy.find((s) => s.sceneNumber === item.sceneNumber);
            if (!target) continue;

            if (
              item.scenePacingMode === 'STANDARD_DIALOGUE' ||
              item.scenePacingMode === 'CONTEMPLATIVE_HOLD' ||
              item.scenePacingMode === 'CRISIS_MONTAGE' ||
              item.scenePacingMode === 'SPREE_MONTAGE'
            ) {
              target.scenePacingMode = item.scenePacingMode;
            }

            for (const rawH of item.activeCharacterHandles ?? []) {
              const normH = (rawH.startsWith('@') ? rawH : `@${rawH}`) as `@${string}`;
              const foundC = nextCharCopy.find((c) => c.handle === normH);
              if (foundC) {
                if (
                  foundC.sceneNumbers.length > 0 &&
                  !foundC.sceneNumbers.includes(target.sceneNumber)
                ) {
                  foundC.sceneNumbers.push(target.sceneNumber);
                }
                if (!target.characterKeys.includes(foundC.characterKey)) {
                  target.characterKeys.push(foundC.characterKey);
                }
              }
            }

            for (const trig of item.heroPropTriggers ?? []) {
              const kw = (trig.keyword ?? '').trim().toLowerCase();
              if (!kw) continue;
              const propId = `prop-${slugifyPropKeyword(kw)}-01`;
              const handle = (
                trig.propHandle?.startsWith('@')
                  ? trig.propHandle.replace(/[^@A-Za-z0-9_]/g, '')
                  : `@Prop_${slugifyPropKeyword(trig.propLabel || kw).replace(/-/g, '_')}_01`
              ) as `@${string}`;

              let existingP = nextPropsCopy.find(
                (p) => p.propId === propId || p.handle === handle,
              );
              if (!existingP) {
                existingP = {
                  propId,
                  handle,
                  label: (trig.propLabel || kw).trim(),
                  keywords: [kw],
                  pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
                  pdfPage: nextSheetCopy.filter((s) => s.kind === 'prop').length + 1,
                  visualDescriptor: (trig.visualDescriptor || kw).trim(),
                  negativeSurfaceLock: styleSpec.defaultNegativeLock,
                  sceneNumbers: [target.sceneNumber],
                };
                nextPropsCopy.push(existingP);
                nextSheetCopy.push({
                  refId: propId,
                  handle,
                  kind: 'prop',
                  label: existingP.label,
                  pdfName: existingP.pdfName,
                  pdfPage: existingP.pdfPage,
                  visualDescriptor: existingP.visualDescriptor,
                  negativeSurfaceLock: existingP.negativeSurfaceLock,
                  sceneNumbers: [target.sceneNumber],
                });
              } else if (
                existingP.sceneNumbers &&
                !existingP.sceneNumbers.includes(target.sceneNumber)
              ) {
                existingP.sceneNumbers.push(target.sceneNumber);
              }
            }
          }
        }

        updatedProject = rebindLinkedPlatesToProject(
          {
            ...updatedProject,
            scenes: nextScenesCopy,
            characterManifest: nextCharCopy,
            sceneSheetManifest: nextSheetCopy,
            customTriggerProps: nextPropsCopy,
          },
          plainOldToNewSceneNumberMap,
        );
        usedTargetedGemini = true;
      } catch {
        // Keep deterministic Git-diff commit result intact if network fails
      }
    }
  }

  const plainMap: Record<number, number> = {};
  for (const [oldN, val] of oldToNewMap.entries()) {
    plainMap[oldN] = val.newSceneNumber;
  }

  const unchangedCount = unchangedSceneNumbers.length;
  const modifiedCount = modifiedSceneNumbers.length;
  const insertedCount = insertedSceneNumbers.length;
  const removedCount = archivedScenes.length;

  const commitSummaryBanner = `${unchangedCount} untouched · ${modifiedCount} updated · ${insertedCount} added · ${removedCount} archived`;

  return {
    updatedProject,
    unchangedCount,
    modifiedCount,
    insertedCount,
    removedCount,
    unchangedSceneNumbers,
    modifiedSceneNumbers,
    insertedSceneNumbers,
    archivedScenes,
    oldToNewSceneMap: plainMap,
    usedTargetedGemini,
    commitSummaryBanner,
  };
}

/**
 * Reconstructs a clean `.fountain` screenplay text representation from any existing `ProjectPack`
 * so users can inspect, edit, insert, or delete scenes directly inside the Git-Diff Commit modal
 * or compare against an uploaded revised `.fountain` / `.txt` draft.
 */
export function exportProjectPackAsEditableFountainText(project: ProjectPack): string {
  const blocks: string[] = [`Title: ${project.projectTitle}`, ''];

  for (const scene of project.scenes) {
    blocks.push(scene.slugline);
    blocks.push('');

    const customBeats = project.customFountainBeatsByScene[scene.sceneNumber];
    const beats = customBeats && customBeats.length > 0 ? customBeats : scene.scriptBeats;

    if (beats && beats.length > 0) {
      for (const beat of beats) {
        if (beat.action?.trim()) {
          blocks.push(beat.action.trim());
          blocks.push('');
        }
        if (beat.line?.trim()) {
          const spk = (beat.speakerId ?? 'CHARACTER').toUpperCase().replace(/_/g, ' ');
          const paren =
            beat.speechMode === SpeechMode.OFFSCREEN_VOICEOVER ? ' (V.O.)' : '';
          blocks.push(`${spk}${paren}`);
          blocks.push(beat.line.trim());
          blocks.push('');
        }
      }
    } else {
      blocks.push(scene.establishingBeat);
      blocks.push('');
      if (scene.stagingActionBeat && scene.stagingActionBeat !== scene.establishingBeat) {
        blocks.push(scene.stagingActionBeat);
        blocks.push('');
      }
      if (scene.dialogueLine) {
        const spk = (scene.dialogueSpeakerId || 'CHARACTER').toUpperCase().replace(/_/g, ' ');
        const paren =
          scene.dialogueMode === SpeechMode.OFFSCREEN_VOICEOVER ? ' (V.O.)' : '';
        blocks.push(`${spk}${paren}`);
        blocks.push(scene.dialogueLine);
        blocks.push('');
      }
      if (scene.closingCoda) {
        blocks.push(scene.closingCoda);
        blocks.push('');
      }
    }
  }

  return blocks.join('\n').trim();
}

/**
 * Hot-swaps revised Character, Scene, or Prop reference sheet candidates in place by canonical
 * `lookId` / `refId` / `@Handle` slug without duplicating manifest entries.
 */
export function hotSwapReferenceSheetsInProject(params: {
  project: ProjectPack;
  candidates: ExtractedRawIngredientCandidate[];
  fallbackActiveSceneNumber?: number;
}) {
  return wireExtractedIngredientsIntoProjectPack({
    project: params.project,
    candidates: params.candidates,
    fallbackActiveSceneNumber: params.fallbackActiveSceneNumber ?? 1,
  });
}
