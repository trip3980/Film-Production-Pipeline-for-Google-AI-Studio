// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { appendDirectorShotToScene } from './directorOverrides';
import {
  compileCombinedSceneFlowPrompt,
  compileProjectFlowSummary,
  compileProjectSceneFlowPackage,
  compileSceneFlowPackage,
} from './googleFlowCompiler';
import {
  buildSceneBreakdownViewModel,
  parsePageOneReferenceIndexTable,
  wireExtractedIngredientsIntoProjectPack,
} from './ingredientAutoPopulator';
import { releaseCanvasMemory } from './pdfIngredientSlicer';
import { SpeechMode } from './pipelineRules';
import { buildScenePremiereDailiesXml } from './premiereDailiesXml';
import {
  commitRevisedScreenplayToProject,
  hotSwapReferenceSheetsInProject,
} from './projectCommitDiff';
import {
  buildDefaultGoldStandardProjectPack,
  buildProjectPackFromScreenplayAndPdfs,
  chunkScenesForEnrichment,
  refineProjectPackWithGemini,
} from './projectOnboarder';
import {
  STATIC_CHARACTER_SHEET_PDF_CODE,
  STATIC_SCENE_SHEET_PDF_CODE,
  buildCharacterSheetChatPromptPackage,
  buildSceneSheetChatPromptPackage,
  enrichReferenceSheetDynamicPromptWithGemini,
} from './referenceSheetPromptBuilder';
import {
  type StudioWorkspaceSnapshot,
  createMemorySaveSlotDriver,
  createNewNamedSaveSlot,
  deleteOrClearSaveSlot,
  duplicateSaveSlot,
  exportSaveSlotToJson,
  listAllSaveSlots,
  loadAutoSaveSnapshot,
  loadWorkspaceFromSlot,
  parseImportedSaveSlotJson,
  renameSaveSlot,
  saveAutoSaveSnapshot,
  saveWorkspaceToSlot,
} from './saveSlotStore';
import {
  ObjectUrlPool,
  computeStudioStorageHealth,
  createMemoryIngredientBlobDriver,
  exportFullStudioBackupJson,
  resolveActiveGeminiApiKey,
  restoreFullStudioBackupJson,
} from './studioSettingsStore';

const THREE_SCENE_FOUNTAIN_BASE = `Title: Coastal Observatory

INT. OBSERVATORY DRAFTING ROOM - MORNING

CLARA adjusts a brass telescope beside an open sketchbook on the oak desk.

CLARA
First light clears the ridge in four minutes.

EXT. CLIFFSIDE WALKWAY - DAY

JONAH climbs the stone steps carrying a ceramic coffee mug toward the dome door.

JONAH
Fog is lifting off the harbor channel now.

INT. DOME LANTERN GALLERY - NIGHT

Clara studies a framed photograph beside the rotary phone in quiet stillness.

CLARA (V.O.)
Every lens remembers what the eye tries to hurry past.`;

describe('v2.2.0 Multi-Project, Ingredients Hub, Git-Diff Commits, Static PDF Code & Studio Vault Suite', () => {
  it('1. preserves 100% non-regression on the built-in Gold-Standard 135-scene ProjectPack', () => {
    const goldPack = buildDefaultGoldStandardProjectPack();
    expect(goldPack.isBuiltInGoldStandard).toBe(true);
    expect(goldPack.scenes).toHaveLength(135);

    const summary = compileProjectFlowSummary(goldPack);
    expect(summary.totalScenes).toBe(135);
    expect(summary.totalFilmCuts).toBeGreaterThanOrEqual(1800);
    expect(summary.totalFilmCuts).toBeLessThanOrEqual(2200);

    const canonicalSc1 = compileSceneFlowPackage(1);
    const wrappedSc1 = compileProjectSceneFlowPackage(goldPack, 1);
    expect(wrappedSc1.totalCuts).toBe(canonicalSc1.totalCuts);
    expect(wrappedSc1.shots[0].flowPrompt).toBe(canonicalSc1.shots[0].flowPrompt);
  });

  it('2. onboards a custom multi-scene .fountain ProjectPack offline and batches optional Gemini refinement', async () => {
    const chunks = chunkScenesForEnrichment(Array.from({ length: 135 }, (_, i) => i + 1), 20);
    expect(chunks).toHaveLength(7);
    expect(chunks[0]).toHaveLength(20);
    expect(chunks[6]).toHaveLength(15);

    const customPack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Coastal Observatory',
      visualStylePreset: 'PAINTERLY_CINEMA',
      cameraLockPreset: 'LOCKED_TRIPOD_CINEMA',
      screenplayText: THREE_SCENE_FOUNTAIN_BASE,
    });

    expect(customPack.scenes).toHaveLength(3);
    expect(customPack.characterManifest.length).toBeGreaterThanOrEqual(2);
    expect(customPack.customTriggerProps.some((p) => p.keywords.includes('sketchbook'))).toBe(true);

    const refined = await refineProjectPackWithGemini(customPack, {
      batchSize: 2,
      customBatchGenerator: async (batch) =>
        batch.map((s) => ({
          sceneNumber: s.sceneNumber,
          scenePacingMode: s.sceneNumber === 3 ? 'CONTEMPLATIVE_HOLD' : 'STANDARD_DIALOGUE',
          activeCharacterHandles: [],
          primarySceneHandle: '',
          heroPropTriggers:
            s.sceneNumber === 1
              ? [
                  {
                    keyword: 'sextant',
                    propHandle: '@Prop_Brass_Sextant_01',
                    propLabel: 'Brass Marine Sextant',
                    visualDescriptor: 'antique tarnished brass marine sextant with vernier arc',
                  },
                ]
              : [],
        })),
    });

    expect(refined.usedFallback).toBe(false);
    expect(refined.completedBatches).toBe(2);
    expect(refined.pack.scenes[2].scenePacingMode).toBe('CONTEMPLATIVE_HOLD');
    expect(
      refined.pack.customTriggerProps.some((p) => p.handle === '@Prop_Brass_Sextant_01'),
    ).toBe(true);
  });

  it('3. compiles 1-Click Combined Whole-Scene Prompt and syncs + Add Shot / Prompt into Scene Prompt & Premiere XML', () => {
    const basePack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Coastal Observatory',
      screenplayText: THREE_SCENE_FOUNTAIN_BASE,
    });
    const sc1Before = compileProjectSceneFlowPackage(basePack, 1);
    const initialCount = sc1Before.totalCuts;

    const appendedCuts = appendDirectorShotToScene(1, sc1Before.rawCuts, {
      title: 'Custom Brass Telescope Insert',
      framingPreset: 'INSERT_85MM',
      characterHandle: null,
      actionText: 'Fingers rotate the brass knurled focus ring one slow quarter-turn.',
      speechMode: SpeechMode.NONE,
      editorialDurationSec: 3.5,
      customFlowPromptText:
        'CAMERA: Locked 85mm macro insert.\nINGREDIENTS: @Observatory_Drafting_Room_01.\nACTION: Brass focus ring turns smoothly.\nAUDIO: Soft brass click, no spoken dialogue.\nNEGATIVE LOCK: Zero readable text.',
    });

    const packWithCustomShot = {
      ...basePack,
      sceneShotOverrides: { 1: appendedCuts },
    };

    const sc1After = compileProjectSceneFlowPackage(packWithCustomShot, 1);
    expect(sc1After.totalCuts).toBe(initialCount + 1);
    const appendedShot = sc1After.shots[sc1After.shots.length - 1];
    expect(appendedShot.editorialDurationSec).toBe(4);
    expect(appendedShot.dailyTotalDurationSec).toBe(6);

    const combinedPrompt = compileCombinedSceneFlowPrompt(packWithCustomShot, 1);
    expect(combinedPrompt).toContain('WHOLE-SCENE GOOGLE FLOW MASTER PROMPT — COASTAL OBSERVATORY');
    expect(combinedPrompt).toContain('6s Prompt [4s Cut + 2s Handles]');
    expect(combinedPrompt).toContain('Custom Brass Telescope Insert');
    expect(combinedPrompt).toContain('Brass focus ring turns smoothly.');

    const premiereXml = buildScenePremiereDailiesXml(sc1After);
    const padLast = String(initialCount + 1).padStart(2, '0');
    expect(premiereXml).toContain(`SC001_SH${padLast}.mp4`);
  });

  it('4. builds SceneBreakdownBoard view model, parses Page-1 Reference Index Tables, and hot-swaps ingredients without duplicates', () => {
    const indexSample = [
      'Master Index',
      'Clara Harbor Coat | look-clara-coat-01 | Character | Scenes 1-2 | 2',
      'Observatory Oak Desk | loc-observatory-desk-01 | Scene | Scenes 1, 3 | 3',
      'Brass Pocket Compass | prop-brass-compass-01 | Character Prop | Scenes 1-3 | 4',
    ].join('\n');

    const rows = parsePageOneReferenceIndexTable(indexSample);
    expect(rows.length).toBe(3);
    expect(rows[0]?.lookId).toBe('look-clara-coat-01');
    expect(rows[0]?.category).toBe('character');
    expect(rows[0]?.sceneNumbers).toEqual([1, 2]);
    expect(rows[0]?.pageNumber).toBe(2);
    expect(rows[1]?.category).toBe('scene');
    expect(rows[1]?.pageNumber).toBe(3);
    expect(rows[2]?.category).toBe('prop');
    expect(rows[2]?.pageNumber).toBe(4);

    const basePack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Coastal Observatory',
      screenplayText: THREE_SCENE_FOUNTAIN_BASE,
    });

    const dummyBlob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });

    const firstWire = wireExtractedIngredientsIntoProjectPack({
      project: basePack,
      fallbackActiveSceneNumber: 1,
      candidates: [
        {
          sourceFilename: 'ClaraReferenceSheet.pdf',
          sourcePage: 2,
          lookOrRefId: 'look-clara-coat-01',
          handle: '@Clara_Harbor_Coat_01',
          kind: 'character',
          label: 'Clara — Harbor Wool Coat',
          visualDescriptor: 'Clara in navy wool coat over cream sweater',
          sceneNumbers: [1, 3],
          blob: dummyBlob,
          mimeType: 'image/png',
          width: 1200,
          height: 675,
        },
        {
          sourceFilename: 'ClaraReferenceSheet.pdf',
          sourcePage: 4,
          lookOrRefId: 'prop-brass-compass-01',
          handle: '@Prop_Brass_Compass_01',
          kind: 'prop',
          label: 'Brass Pocket Compass',
          visualDescriptor: 'engraved brass pocket compass on #FAF5E8 plate',
          sceneNumbers: [1],
          blob: dummyBlob,
          mimeType: 'image/png',
          width: 1200,
          height: 675,
        },
      ],
    });

    const countAfterFirst = firstWire.updatedProject.characterManifest.length;

    // Re-upload updated PDF page for the SAME lookId -> must hot-swap in place with 0 duplicates!
    const hotSwapped = hotSwapReferenceSheetsInProject({
      project: firstWire.updatedProject,
      candidates: [
        {
          sourceFilename: 'ClaraReferenceSheet_v2.pdf',
          sourcePage: 2,
          lookOrRefId: 'look-clara-coat-01',
          handle: '@Clara_Harbor_Coat_01',
          kind: 'character',
          label: 'Clara — Harbor Wool Coat (Revised Collar)',
          visualDescriptor: 'Clara in revised double-button navy wool coat',
          sceneNumbers: [1, 2, 3],
          blob: dummyBlob,
          mimeType: 'image/png',
          width: 1280,
          height: 720,
        },
      ],
    });

    expect(hotSwapped.hotSwappedExisting).toBe(1);
    expect(hotSwapped.updatedProject.characterManifest).toHaveLength(countAfterFirst);

    const sc1Pkg = compileProjectSceneFlowPackage(hotSwapped.updatedProject, 1);
    const storedSet = new Set<string>(['@Clara_Harbor_Coat_01']);
    const breakdownVm = buildSceneBreakdownViewModel({
      project: hotSwapped.updatedProject,
      scenePackage: sc1Pkg,
      attachedHandles: storedSet,
    });

    expect(breakdownVm.header.intExtLabel).toBe('INT.');
    expect(breakdownVm.header.timeOfDay).toBe('MORNING');
    expect(breakdownVm.characters.some((c) => c.status === 'Attached')).toBe(true);
    expect(breakdownVm.locations.length).toBeGreaterThanOrEqual(1);
    expect(
      breakdownVm.propsVehiclesPets.some(
        (p) =>
          p.handle === '@Prop_Brass_Compass_01' &&
          p.sourceOrigin === 'Bundled in Character Sheet PDF',
      ),
    ).toBe(true);
  });

  it('5. performs Git-style LCS screenplay commit diffing: shifts downstream scene numbers while preserving 100% of unchanged custom shots & completions', async () => {
    let project = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Coastal Observatory',
      screenplayText: THREE_SCENE_FOUNTAIN_BASE,
    });

    // Customize Scene 3 (DOME LANTERN GALLERY) with a custom appended shot & a completion checkmark
    const sc3PkgBefore = compileProjectSceneFlowPackage(project, 3);
    const customSc3Cuts = appendDirectorShotToScene(3, sc3PkgBefore.rawCuts, {
      title: 'Director Custom Lantern Hold',
      framingPreset: 'CU_65MM',
      characterHandle: null,
      actionText: 'Warm lantern reflection steadies across the curved glass pane.',
      speechMode: SpeechMode.NONE,
      editorialDurationSec: 5.0,
    });

    project = {
      ...project,
      sceneShotOverrides: { 3: customSc3Cuts },
      completedShotIds: {
        SC003_SHOT01: true,
        SC003_SHOT02: true,
        SC002_SHOT01: true,
      },
    };

    // Revised script:
    // - Scene 1: UNCHANGED
    // - NEW Scene 2 INSERTED ("EXT. HARBOR BELL BUOY - MORNING")
    // - Old Scene 2 ("EXT. CLIFFSIDE WALKWAY - DAY") MODIFIED at new Scene 3
    // - Old Scene 3 ("INT. DOME LANTERN GALLERY - NIGHT") UNCHANGED, shifted to new Scene 4!
    const revisedScript = `Title: Coastal Observatory

INT. OBSERVATORY DRAFTING ROOM - MORNING

CLARA adjusts a brass telescope beside an open sketchbook on the oak desk.

CLARA
First light clears the ridge in four minutes.

EXT. HARBOR BELL BUOY - MORNING

Sea swells rock the red iron bell buoy outside the breakwater channel.

EXT. CLIFFSIDE WALKWAY - DAY

JONAH sprints up the wet stone steps carrying two steaming mugs and a rolled weather chart.

JONAH
Gale warning moved up by three hours!

INT. DOME LANTERN GALLERY - NIGHT

Clara studies a framed photograph beside the rotary phone in quiet stillness.

CLARA (V.O.)
Every lens remembers what the eye tries to hurry past.`;

    const targetedBatchesSeen: number[][] = [];
    const diff = await commitRevisedScreenplayToProject({
      currentProject: project,
      revisedScreenplayText: revisedScript,
      customTargetedBatchGenerator: async (batch) => {
        targetedBatchesSeen.push(batch.map((s) => s.sceneNumber));
        return [];
      },
    });

    expect(diff.unchangedCount).toBe(2); // Scene 1 and shifted Scene 4 (was Scene 3)
    expect(diff.insertedCount).toBe(1); // New Scene 2
    expect(diff.modifiedCount).toBe(1); // Modified Scene 3 (was Scene 2)
    expect(diff.removedCount).toBe(0);
    expect(diff.commitSummaryBanner).toBe('2 untouched · 1 updated · 1 added · 0 archived');

    // Targeted AI enrichment MUST ONLY receive modified (3) and inserted (2) scenes — NEVER unchanged 1 or 4!
    expect(targetedBatchesSeen.flat().sort()).toEqual([2, 3]);

    // Shifted Scene 4 (formerly Scene 3) MUST preserve its custom Director shot renumbered cleanly to SC004!
    const preservedSc4Overrides = diff.updatedProject.sceneShotOverrides[4];
    expect(preservedSc4Overrides).toBeDefined();
    expect(preservedSc4Overrides.length).toBe(customSc3Cuts.length);
    expect(preservedSc4Overrides[0].cutId).toBe('SC004_SH01');
    expect(
      preservedSc4Overrides.some((c) => c.title === 'Director Custom Lantern Hold'),
    ).toBe(true);

    // Completion checkmarks on unchanged Scene 3 MUST remap & normalize to SC004_SH01 & SC004_SH02, while modified Scene 2 clears stale completion
    expect(diff.updatedProject.completedShotIds.SC004_SH01).toBe(true);
    expect(diff.updatedProject.completedShotIds.SC004_SH02).toBe(true);
    expect(diff.updatedProject.completedShotIds.SC003_SH01).toBeUndefined();
    expect(diff.updatedProject.completedShotIds.SC003_SHOT01).toBeUndefined();
  });

  it('6. keeps STATIC_CHARACTER_SHEET_PDF_CODE and STATIC_SCENE_SHEET_PDF_CODE 100% frozen & byte-identical across dynamic prompt generation and AI enrichment', async () => {
    const frozenCharSnapshot = `${STATIC_CHARACTER_SHEET_PDF_CODE}`;
    const frozenSceneSnapshot = `${STATIC_SCENE_SHEET_PDF_CODE}`;

    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('size: letter landscape;');
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('margin: 11mm 14mm 13mm;');
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('#fcfaf5');
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('#faf5e8');
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('height: 114mm;');
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain(
      '<th>Look Label</th><th>Look ID</th><th>Category</th><th>Scenes</th><th>Page</th>',
    );
    expect(STATIC_SCENE_SHEET_PDF_CODE).toContain('def compose_room_360_2x2_grid(');

    const goldPack = buildDefaultGoldStandardProjectPack();
    const charPkg = buildCharacterSheetChatPromptPackage(goldPack, 'freddie_1981');
    const scenePkg = buildSceneSheetChatPromptPackage(
      goldPack,
      goldPack.scenes[0].locationKey,
    );

    expect(charPkg.staticPdfCodeHalf).toBe(frozenCharSnapshot);
    expect(scenePkg.staticPdfCodeHalf).toBe(frozenSceneSnapshot);
    expect(scenePkg.dynamicPromptHalf).toContain('North Wall (0°)');
    expect(scenePkg.dynamicPromptHalf).toContain('Chair-Free');

    // Even after Gemini dynamic prompt enrichment, staticPdfCodeHalf MUST remain 100% byte-identical!
    const enrichedChar = await enrichReferenceSheetDynamicPromptWithGemini(
      charPkg,
      goldPack,
      async (draft) => `${draft}\n- Extra continuity lock: consistent collar stitch.`,
    );
    expect(enrichedChar.usedGeminiEnrichment).toBe(true);
    expect(enrichedChar.staticPdfCodeHalf).toBe(frozenCharSnapshot);
    expect(enrichedChar.combinedCopyForChatText).toContain(frozenCharSnapshot);
  });

  it('7. manages Save/Load Slots, Full Studio Backup/Restore, key fallback resolution, and canvas/ObjectURL memory cleanup', async () => {
    // Key resolution priority: desktop_runtime -> environment -> none
    expect(
      resolveActiveGeminiApiKey({ desktopRuntimeKey: 'desk-key', envKey: 'env-key' }),
    ).toEqual({ apiKey: 'desk-key', source: 'desktop_runtime' });
    expect(resolveActiveGeminiApiKey({ desktopRuntimeKey: '', envKey: 'env-key' })).toEqual({
      apiKey: 'env-key',
      source: 'environment',
    });
    expect(resolveActiveGeminiApiKey({ desktopRuntimeKey: '', envKey: '' })).toEqual({
      apiKey: '',
      source: 'none',
    });

    // Canvas & ObjectURL memory release guards
    const fakeCanvas = { width: 2400, height: 1500 } as unknown as HTMLCanvasElement;
    releaseCanvasMemory(fakeCanvas);
    expect(fakeCanvas.width).toBe(0);
    expect(fakeCanvas.height).toBe(0);

    const pool = new ObjectUrlPool();
    const b1 = new Blob(['a'], { type: 'image/png' });
    const b2 = new Blob(['b'], { type: 'image/png' });
    pool.create(b1);
    pool.create(b2);
    expect(pool.size).toBe(2);
    expect(pool.revokeAll()).toBe(2);
    expect(pool.size).toBe(0);

    // Save Slots & Full Studio Backup round-trip
    const slotDriver = createMemorySaveSlotDriver();
    const blobDriver = createMemoryIngredientBlobDriver();
    await blobDriver.putBlob({
      assetId: 'coastal::@Clara_01',
      projectId: 'coastal',
      handle: '@Clara_01',
      lookOrRefId: 'look-clara-01',
      kind: 'character',
      label: 'Clara',
      sourceFilename: 'Clara.pdf',
      sourcePage: 2,
      mimeType: 'image/png',
      byteSize: 4096,
      width: 800,
      height: 450,
      updatedAtIso: new Date().toISOString(),
      blob: b1,
    });

    const customProj = buildProjectPackFromScreenplayAndPdfs({
      projectId: 'coastal',
      projectTitle: 'Coastal Observatory',
      screenplayText: THREE_SCENE_FOUNTAIN_BASE,
    });
    const goldProj = buildDefaultGoldStandardProjectPack();

    const snap: StudioWorkspaceSnapshot = {
      schemaVersion: '2.2.0',
      activeProjectId: 'coastal',
      selectedSceneNumber: 2,
      flowMode: 'OMNI_FLASH_15S_720P',
      projects: [goldProj, customProj],
      savedAtIso: new Date().toISOString(),
    };

    await saveAutoSaveSnapshot(snap, slotDriver);
    const loadedAuto = await loadAutoSaveSnapshot(slotDriver);
    expect(loadedAuto?.activeProjectId).toBe('coastal');
    expect(loadedAuto?.projects).toHaveLength(2);

    const slot1 = await saveWorkspaceToSlot(
      { slotId: 'slot-1', saveName: 'Act I Lock', snapshot: snap },
      slotDriver,
    );
    expect(slot1.saveName).toBe('Act I Lock');

    await renameSaveSlot('slot-1', 'Act I Director Lock', slotDriver);
    const dup = await duplicateSaveSlot('slot-1', slotDriver);
    expect(dup?.saveName).toContain('Act I Director Lock');

    const legacyFractionJson = exportSaveSlotToJson({
      ...slot1,
      snapshot: {
        ...snap,
        projects: [
          {
            ...goldProj,
            sceneShotOverrides: {
              1: compileSceneFlowPackage(1).rawCuts.map((c, idx) => ({
                ...c,
                editorialDurationSec: idx === 0 ? 4.5 : idx === 1 ? 5.2 : c.editorialDurationSec,
              })),
            },
          },
          customProj,
        ],
      },
    });
    expect(legacyFractionJson).not.toContain('GEMINI_API_KEY');
    const reimported = parseImportedSaveSlotJson(legacyFractionJson);
    expect(reimported.snapshot.selectedSceneNumber).toBe(2);
    expect(reimported.snapshot.projects[0].scenes).toHaveLength(135);
    expect(reimported.snapshot.projects[0].sceneShotOverrides[1]?.[0]?.editorialDurationSec).toBe(5);
    expect(reimported.snapshot.projects[0].sceneShotOverrides[1]?.[1]?.editorialDurationSec).toBe(6);

    const extraSlot = await createNewNamedSaveSlot(
      { saveName: 'Slot 5 Extra', snapshot: snap },
      slotDriver,
    );
    await deleteOrClearSaveSlot(extraSlot.slotId, slotDriver);

    const listed = await listAllSaveSlots(slotDriver);
    expect(listed.autoSaveRecord).not.toBeNull();

    const health = await computeStudioStorageHealth({
      activeProjects: snap.projects,
      slotDriver,
      blobDriver,
    });
    expect(health.savedProjectsCount).toBe(2);
    expect(health.cachedIngredientBlobsCount).toBe(1);
    expect(health.cachedIngredientTotalBytes).toBe(4096);

    const fullBackupJson = await exportFullStudioBackupJson({
      currentWorkspace: snap,
      slotDriver,
    });
    expect(fullBackupJson).not.toContain('desk-key');

    const freshDriver = createMemorySaveSlotDriver();
    const restored = await restoreFullStudioBackupJson(fullBackupJson, freshDriver);
    expect(restored.restoredWorkspace.activeProjectId).toBe('coastal');
    expect(restored.restoredSlotsCount).toBeGreaterThanOrEqual(2);
    const loadedFromFresh = await loadWorkspaceFromSlot('slot-1', freshDriver);
    expect(loadedFromFresh?.selectedSceneNumber).toBe(2);
  });
});
