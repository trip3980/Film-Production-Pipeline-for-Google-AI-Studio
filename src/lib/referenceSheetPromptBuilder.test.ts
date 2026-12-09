// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  compileProjectSceneFlowPackage,
  compileSceneFlowPackage,
} from './googleFlowCompiler';
import { buildSceneBreakdownViewModel } from './ingredientAutoPopulator';
import { buildDefaultGoldStandardProjectPack } from './projectOnboarder';
import { PAINT_2D_LEAK_REGEX } from '../services/dualPromptCompiler';
import {
  STATIC_CHARACTER_SHEET_PDF_CODE,
  STATIC_SCENE_SHEET_PDF_CODE,
  addSceneBubblesToCharacterDraft,
  applyCharacterBubbleDraftToProject,
  applySceneBubbleDraftToProject,
  autoFillCharacterBubblesFromSeed,
  autoFillSceneBubblesFromSeed,
  buildBaselineBubblesForCharacterDraft,
  buildBaselineBubblesForSceneDraft,
  buildCharacterPromptFromBubbles,
  buildScenePromptFromBubbles,
  cloneCharacterBubbleDraft,
  compressSceneRanges,
  createBlankCharacterBubbleDraft,
  createBlankSceneBubbleDraft,
  createCharacterBubbleDraftFromProject,
  createSceneBubbleDraftFromProject,
  listAllProjectPropPickCandidates,
  parseFlexibleSceneRangeInput,
  removeSceneBubblesFromCharacterDraft,
} from './referenceSheetPromptBuilder';
import { normalizeSnapshotProjects } from './saveSlotStore';

describe('Interactive Fill-in-the-Blank Reference Sheet Bubble Builder', () => {
  it('1. creates unscripted Animal / Pet (Flores Family Cat) with zero human 8-arm sleeve bleed & byte-identical static PDF code', async () => {
    const gold = buildDefaultGoldStandardProjectPack();
    const blankCat = createBlankCharacterBubbleDraft(gold, {
      subjectType: 'animal',
      characterName: 'Flores Family Cat',
      initialScenes: [3, 13],
    });

    const autoFilled = await autoFillCharacterBubblesFromSeed(
      gold,
      blankCat,
      'Plump calico cat with mismatched amber and green eyes, red collar with tiny brass bell, chipped porcelain milk saucer, quiet nocturnal hallway watch',
      { aiModelsEnabled: false },
    );

    expect(autoFilled.usedGemini).toBe(false);
    expect(autoFilled.draft.subjectType).toBe('animal');
    expect(autoFilled.draft.looks.some((l) => l.archetype === 'turnaround_2x2_faces')).toBe(true);
    expect(autoFilled.draft.looks.some((l) => l.archetype === 'ten_pose_behavior_sheet')).toBe(true);
    expect(autoFilled.draft.looks.some((l) => l.archetype === 'nocturnal_closeup_study')).toBe(true);
    expect(autoFilled.draft.bundledProps.length).toBeGreaterThanOrEqual(2);

    const compiled = buildCharacterPromptFromBubbles(gold, autoFilled.draft);
    expect(compiled.staticPdfCodeHalf).toBe(STATIC_CHARACTER_SHEET_PDF_CODE);
    expect(compiled.dynamicPromptHalf).toContain('Flores Family Cat');
    expect(compiled.dynamicPromptHalf).toContain('10-pose everyday behavior');
    expect(compiled.dynamicPromptHalf.toLowerCase()).not.toContain('8-arm');
    expect(compiled.dynamicPromptHalf.toLowerCase()).not.toContain('hands_and_arms_study');
    expect(compiled.previewLines && compiled.previewLines.length).toBeGreaterThan(5);
  });

  it('2. parses flexible scene ranges, adds/subtracts scenes, and flows saved Cat + edits into SceneBreakdownBoard & Flow Compiler without breaking untouched scenes', async () => {
    const gold = buildDefaultGoldStandardProjectPack();
    expect(parseFlexibleSceneRangeInput('SC001-3, 13, 28')).toEqual([1, 2, 3, 13, 28]);
    expect(compressSceneRanges([1, 2, 3, 13, 28])).toBe('1-3, 13, 28');

    const blankCat = createBlankCharacterBubbleDraft(gold, {
      subjectType: 'animal',
      characterName: 'Churro the Calico Cat',
      initialScenes: [1, 2, 3],
    });
    const added = addSceneBubblesToCharacterDraft(gold, blankCat, [13]);
    expect(added.sceneNumbers).toEqual([1, 2, 3, 13]);

    const subtracted = removeSceneBubblesFromCharacterDraft(gold, added, [2]);
    expect(subtracted.sceneNumbers).toEqual([1, 3, 13]);

    const { updatedProject, savedKey } = applyCharacterBubbleDraftToProject(gold, subtracted);
    expect(savedKey).toContain('churro');

    // Scene 13 gets the new cat in Flow package & Breakdown Board Drawer 3 (Props, Vehicles & Pets)
    const sc13Pkg = compileProjectSceneFlowPackage(updatedProject, 13);
    expect(
      sc13Pkg.activeIngredientsUsed.some((ing) => ing.handle.includes('Churro_The_Calico_Cat')),
    ).toBe(true);

    const sc13Breakdown = buildSceneBreakdownViewModel({
      project: updatedProject,
      scenePackage: sc13Pkg,
      attachedHandles: new Set<string>(),
    });
    expect(
      sc13Breakdown.propsVehiclesPets.some((p) => p.label.includes('Churro the Calico Cat')),
    ).toBe(true);

    // Untouched Scene 100 remains 100% identical to canonical compiler output
    const canonicalSc100 = compileSceneFlowPackage(100);
    const projectSc100 = compileProjectSceneFlowPackage(updatedProject, 100);
    expect(projectSc100.totalCuts).toBe(canonicalSc100.totalCuts);
    expect(projectSc100.activeIngredientsUsed.map((i) => i.handle)).toEqual(
      canonicalSc100.activeIngredientsUsed.map((i) => i.handle),
    );
  });

  it('3. creates/edits Scene & 360° Sheet with 4-wall bindings & imported props, keeping STATIC_SCENE_SHEET_PDF_CODE frozen', async () => {
    const gold = buildDefaultGoldStandardProjectPack();
    const kitchenDraft = createSceneBubbleDraftFromProject(gold, 'fh_kitchen');
    const allProps = listAllProjectPropPickCandidates(gold);
    const pickedProp = allProps[0];
    expect(pickedProp).toBeDefined();

    const updatedDraft = {
      ...kitchenDraft,
      wallArtBindings: [
        ...kitchenDraft.wallArtBindings,
        {
          artId: 'prop-heirloom-clock-01',
          handle: '@Prop_Sunburst_Wall_Clock_01' as `@${string}`,
          label: 'Sunburst Brass Wall Clock',
          boundWall: 'East (90°)' as const,
          visualDescriptor: '1970s brass sunburst analog wall clock above oak sideboard',
        },
      ],
      isolatedProps: [
        ...kitchenDraft.isolatedProps,
        {
          refId: 'prop-terracotta-planter-01',
          handle: '@Prop_Terracotta_Planter_01' as `@${string}`,
          label: 'Kitchen Sill Herb Planter',
          visualDescriptor: 'warm terracotta basil planter on solid #FAF5E8 matte background',
          negativeSurfaceLock: 'zero legible print on pot',
          sceneNumbers: [13],
          pdfName: 'SceneAndLocationReferenceSheets.pdf',
          pdfPage: 12,
          sourceCategory: 'Prop' as const,
        },
      ],
    };

    const compiledScene = buildScenePromptFromBubbles(gold, updatedDraft);
    expect(compiledScene.staticPdfCodeHalf).toBe(STATIC_SCENE_SHEET_PDF_CODE);
    expect(compiledScene.dynamicPromptHalf).toContain('East (90°)');
    expect(compiledScene.dynamicPromptHalf).toContain('@Prop_Sunburst_Wall_Clock_01');
    expect(compiledScene.dynamicPromptHalf).toContain('@Prop_Terracotta_Planter_01');

    const { updatedProject } = applySceneBubbleDraftToProject(gold, updatedDraft);
    const sc13Pkg = compileProjectSceneFlowPackage(updatedProject, 13);
    const sc13Breakdown = buildSceneBreakdownViewModel({
      project: updatedProject,
      scenePackage: sc13Pkg,
      attachedHandles: new Set<string>(),
    });
    expect(
      sc13Breakdown.propsVehiclesPets.some((p) => p.handle === '@Prop_Terracotta_Planter_01'),
    ).toBe(true);

    // Also test creating a brand-new blank Room & cloning
    const blankRoom = createBlankSceneBubbleDraft(gold, {
      locationName: 'Sunlit Jacaranda Courtyard',
      initialScenes: [13],
    });
    expect(blankRoom.roomPlates).toHaveLength(1);

    const clonedChar = cloneCharacterBubbleDraft(gold, Object.keys(gold.charactersByKey)[0]);
    expect(clonedChar.mode).toBe('create');
    expect(clonedChar.characterName).toContain('(Variant)');
  });

  it('4. supports Gemini mock auto-fill cleanly with offline fallback on failure & preserves bubbleConfigs through IndexedDB snapshot normalization', async () => {
    const gold = buildDefaultGoldStandardProjectPack();
    const catDraft = createBlankCharacterBubbleDraft(gold, {
      subjectType: 'animal',
      characterName: 'Miso Cat',
      initialScenes: [13],
    });

    const geminiFilled = await autoFillCharacterBubblesFromSeed(gold, catDraft, 'Tabby kitten', {
      aiModelsEnabled: true,
      customAiGenerator: async () => ({
        identitySummary: 'Mischievous orange tabby kitten witnessing late-night kitchen talks',
        whyRoles: ['Living-World Motif'],
      }),
    });
    expect(geminiFilled.usedGemini).toBe(true);
    expect(geminiFilled.draft.identitySummary).toContain('Mischievous orange tabby kitten');

    const failedGeminiFallback = await autoFillSceneBubblesFromSeed(
      gold,
      createBlankSceneBubbleDraft(gold, { locationName: 'Attic Loft', initialScenes: [13] }),
      'Dusty pine beams and skylights',
      {
        aiModelsEnabled: true,
        customAiGenerator: async () => {
          throw new Error('Simulated offline network error');
        },
      },
    );
    expect(failedGeminiFallback.usedGemini).toBe(false);
    expect(failedGeminiFallback.draft.architecturalLightingNotes).toContain(
      'Dusty pine beams and skylights',
    );

    // Save custom cat into Gold-Standard and round-trip through normalizeSnapshotProjects (IndexedDB hydration)
    const { updatedProject, savedKey } = applyCharacterBubbleDraftToProject(
      gold,
      geminiFilled.draft,
    );
    const rehydratedList = normalizeSnapshotProjects([updatedProject]);
    const rehydratedGold = rehydratedList[0];

    expect(rehydratedGold.bubbleConfigs?.characters?.[savedKey]).toBeDefined();
    expect(
      rehydratedGold.characterManifest.some((m) => m.characterKey === savedKey),
    ).toBe(true);
    const roundTrippedDraft = createCharacterBubbleDraftFromProject(rehydratedGold, savedKey);
    expect(roundTrippedDraft.sceneNumbers).toEqual([13]);
    expect(roundTrippedDraft.identitySummary).toContain('Mischievous orange tabby kitten');
  });

  it('5. compiles Character & Scene promptBubbles into Section 1B & clean 3D Turnarounds with zero copyrighted title or 2D paint leaks and immutable Section 2 PDF code', () => {
    const gold = buildDefaultGoldStandardProjectPack();

    // Pre-SC028 Freddie Look 01 -> bare watchless left wrist
    const freddiePre28 = createCharacterBubbleDraftFromProject(gold, 'freddie_july_01');
    const freddieCustomBubble = {
      id: 'custom_char_porch_rim_01',
      category: 'wildcard_custom' as const,
      label: 'Custom Amber Porch Rim',
      promptClause: 'Soft warm amber porch light rim along shoulder and calico collar.',
      artistDescription: 'Director custom lighting override',
      authorityMode: 'blend_both' as const,
      isCustomOther: true,
      customTitle: 'Amber Porch Rim',
    };
    const editedFreddie = {
      ...freddiePre28,
      hasBubbleEdits: true,
      promptBubbles: [...buildBaselineBubblesForCharacterDraft(gold, freddiePre28), freddieCustomBubble],
    };

    // Adding a scene preserves artist bubble edits (hasBubbleEdits)
    const freddieAddedScene = addSceneBubblesToCharacterDraft(gold, editedFreddie, [4]);
    expect(freddieAddedScene.hasBubbleEdits).toBe(true);
    expect(
      freddieAddedScene.promptBubbles?.some((b) => b.id === 'custom_char_porch_rim_01'),
    ).toBe(true);

    const freddiePkg = buildCharacterPromptFromBubbles(gold, freddieAddedScene);
    expect(freddiePkg.staticPdfCodeHalf).toBe(STATIC_CHARACTER_SHEET_PDF_CODE);
    expect(freddiePkg.dynamicPromptHalf).toContain('## 1B. Style, 24-Film Discipline & Continuity Bubbles');
    expect(freddiePkg.dynamicPromptHalf).toContain('Amber Porch Rim');
    expect(freddiePkg.dynamicPromptHalf.toLowerCase()).toContain('watchless');
    expect(freddiePkg.dynamicPromptHalf).not.toMatch(/\b(Miyazaki|Wes Anderson|Coen|Tarkovsky|Kurosawa)\b/i);

    PAINT_2D_LEAK_REGEX.lastIndex = 0;
    expect(PAINT_2D_LEAK_REGEX.test(freddiePkg.blenderTurnaroundPrompt)).toBe(false);
    expect(freddiePkg.blenderTurnaroundPrompt).toContain('BLENDER + HIGGSFIELD 3D TURNAROUND BLOCKOUT');
    expect(freddiePkg.blenderTurnaroundPrompt).toContain('CHARACTER / CREATURE ARMATURE');
    expect(freddiePkg.blenderTurnaroundPrompt).toMatch(/24\.000\s*fps/i);

    // Post-SC028 Freddie Look 08 -> scratched 10th-birthday wristwatch
    const freddieWatch28 = createCharacterBubbleDraftFromProject(gold, 'freddie_sept_watch_08');
    const freddieWatchPkg = buildCharacterPromptFromBubbles(gold, freddieWatch28);
    expect(freddieWatchPkg.dynamicPromptHalf.toLowerCase()).toContain('wristwatch');
    expect(freddieWatchPkg.dynamicPromptHalf.toLowerCase()).not.toContain('watchless');

    // Scene 360° Room Sheet -> clean 3D environment blockout & immutable Section 2
    const kitchenDraft = createSceneBubbleDraftFromProject(gold, 'fh_kitchen');
    const editedKitchen = {
      ...kitchenDraft,
      hasBubbleEdits: true,
      promptBubbles: [
        ...buildBaselineBubblesForSceneDraft(gold, kitchenDraft),
        {
          id: 'custom_scene_dust_motes',
          category: 'wildcard_custom' as const,
          label: 'Custom Dust Motes',
          promptClause: 'Drifting afternoon dust motes suspended in diagonal kitchen window shafts.',
          artistDescription: 'Warm summer dust ambiance',
          authorityMode: 'blend_both' as const,
          isCustomOther: true,
          customTitle: 'Dust Motes',
        },
      ],
    };
    const kitchenPkg = buildScenePromptFromBubbles(gold, editedKitchen);
    expect(kitchenPkg.staticPdfCodeHalf).toBe(STATIC_SCENE_SHEET_PDF_CODE);
    expect(kitchenPkg.dynamicPromptHalf).toContain('Dust Motes');
    PAINT_2D_LEAK_REGEX.lastIndex = 0;
    expect(PAINT_2D_LEAK_REGEX.test(kitchenPkg.blenderTurnaroundPrompt)).toBe(false);
    expect(kitchenPkg.blenderTurnaroundPrompt).toContain('360 GREYBOX');
    expect(kitchenPkg.blenderTurnaroundPrompt).toContain('4-WALL 360');

    const { updatedProject } = applySceneBubbleDraftToProject(gold, editedKitchen);
    expect(
      updatedProject.bubbleConfigs?.scenes?.fh_kitchen?.promptBubbles?.some(
        (b) => b.id === 'custom_scene_dust_motes',
      ),
    ).toBe(true);
  });
});
