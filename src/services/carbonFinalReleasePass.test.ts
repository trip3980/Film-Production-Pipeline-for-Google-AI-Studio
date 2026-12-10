// SPDX-License-Identifier: Apache-2.0
import { describe, expect, test } from 'vitest';
import { craftAiCore } from '../craft/craftAiCore';
import {
  buildSceneCompositionModel,
  exportCompositionToAdobePremiereXml,
  exportCompositionToAppleFcpxml,
  exportCompositionToAvidAle,
  exportCompositionToCmx3600Edl,
  exportCompositionToCraftOtio,
} from '../lib/editorialInterchange';
import {
  buildFlowAgentCollectionDirectiveLine,
  compileDeduplicatedSceneFlowPacket,
  compileProjectSceneFlowPackage,
} from '../lib/googleFlowCompiler';
import {
  buildDefaultGoldStandardProjectPack,
  buildProjectPackFromScreenplayAndPdfs,
} from '../lib/projectOnboarder';
import {
  STATIC_CHARACTER_SHEET_PDF_CODE,
  STATIC_SCENE_SHEET_PDF_CODE,
} from '../lib/referenceSheetPromptBuilder';
import { normalizeSnapshotProjectsWithReport } from '../lib/saveSlotStore';
import type { ProjectPack } from '../types/projectPack';
import {
  formatCanonicalShotId,
  isAllowedFlowImagePlateFile,
  normalizeCanonicalShotId,
  normalizePosixMediaUri,
} from '../utils/exportSafe';
import { buildSceneBlenderBlockoutPyScript } from './dualPromptCompiler';
import { buildFlowWorkspaceSetupBundle } from './flowWorkspaceOptimizer';

describe('Carbon Final Pre-GitHub Push Pass — Native Google Flow Workspace, 1:1 NLE Sync, craftAiCore & Security Gate', () => {
  test('1. buildFlowWorkspaceSetupBundle generates all 4 Native Google Flow Workspace tabs for The Me Inside of Me and custom projects', () => {
    const goldPack = buildDefaultGoldStandardProjectPack();
    const sc001 = compileProjectSceneFlowPackage(goldPack, 1);

    const bundle = buildFlowWorkspaceSetupBundle({
      project: goldPack,
      activeScenePackage: sc001,
      flowMode: 'OMNI_FLASH_15S_720P',
    });

    // Tab 1: Credit-safe Flow Agent Defaults + 3 dynamic Memory cards
    expect(bundle.agentDefaultsChecklist).toHaveLength(4);
    const confirmSetting = bundle.agentDefaultsChecklist.find(
      (item) => item.id === 'confirm_before_generating',
    );
    const outputsSetting = bundle.agentDefaultsChecklist.find(
      (item) => item.id === 'outputs_per_prompt',
    );
    expect(confirmSetting?.recommendedValue).toBe('Always');
    expect(outputsSetting?.recommendedValue).toBe('×1');

    expect(bundle.memoryCards).toHaveLength(3);
    expect(bundle.memoryCards[0].instruction).toContain('16:9 widescreen at 24.000 fps');
    expect(bundle.memoryCards[0].instruction).toContain('1.0x real-time forward motion speed');
    expect(bundle.memoryCards[1].instruction).toContain('at most 3 .png/.jpg/.webp');
    expect(bundle.memoryCards[2].instruction).toContain('Scenes 001–027');
    expect(bundle.memoryCards[2].instruction).toContain('Scene 028 onward');

    // Tab 2: Speaking Characters (with Freddie Shared Voice Group) vs. Library non-speaking pets & 360° rooms
    const freddieCards = bundle.characterVoiceCards.filter(
      (c) => c.sharedVoiceGroupId === 'voice_group_freddie',
    );
    expect(freddieCards.length).toBeGreaterThanOrEqual(6);
    expect(freddieCards[0].sharedVoiceSiblingCount).toBe(freddieCards.length);
    expect(freddieCards[0].recommendedUploadPlates[0]).toContain('8-Arm Turnaround Plate');
    expect(freddieCards[0].recommendedUploadPlates[1]).toContain('2x2 Facial Bust Plate');
    expect(freddieCards[0].sampleVoiceLockLineCopyText.split(/\s+/).length).toBeGreaterThanOrEqual(
      12,
    );
    expect(
      freddieCards.some((c) => c.watchStateBadge?.includes('Bare Watchless Left Wrist')),
    ).toBe(true);
    expect(
      freddieCards.some((c) => c.watchStateBadge?.includes('Scratched Left-Wrist Watch')),
    ).toBe(true);

    // Non-speaking calico cat must live in Flow Library (never speaking Characters)
    expect(
      bundle.characterVoiceCards.some((c) => c.handle.toLowerCase().includes('_cat_')),
    ).toBe(false);
    const uniqueCharacterHandles = new Set(bundle.characterVoiceCards.map((c) => c.handle));
    expect(uniqueCharacterHandles.size).toBe(bundle.characterVoiceCards.length);
    const uniqueLibraryIds = new Set(bundle.libraryIngredients.map((item) => item.id));
    expect(uniqueLibraryIds.size).toBe(bundle.libraryIngredients.length);
    const catLibraryItems = bundle.libraryIngredients.filter(
      (item) => item.category === 'Non-Speaking Pet',
    );
    expect(catLibraryItems.length).toBeGreaterThanOrEqual(1);
    expect(
      bundle.libraryIngredients.some((item) => item.category === '360° Room / Location Wall'),
    ).toBe(true);

    // Tab 3: @Handle <-> Filename.png checklist & 4-suite 1:1 relink previews
    expect(bundle.filenameChecklist.length).toBeGreaterThan(10);
    expect(bundle.filenameChecklist[0].inActiveScene).toBe(true);
    expect(bundle.filenameChecklist[0].plateFilename).toMatch(/\.png$/);
    expect(bundle.nleRelinkTargets).toHaveLength(4);
    for (const target of bundle.nleRelinkTargets) {
      expect(target.clipReferenceExample).toContain('SC001_SH01.mp4');
    }

    // Tab 4: In-Flow Custom Tool builder prompt
    expect(bundle.inFlowCustomTool.toolTitle).toBe('Scene Batch & Continuity Slate Runner');
    expect(bundle.inFlowCustomTool.createToolBuilderPrompt).toContain('SC001_SH01');
    expect(bundle.inFlowCustomTool.createToolBuilderPrompt).toContain(
      'Confirm before generating: Always',
    );

    // Custom project also derives dynamic Memory cards cleanly
    const customPack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Lantern Over Monterey',
      visualStylePreset: 'PAINTERLY_CINEMA',
      cameraLockPreset: 'LOCKED_TRIPOD_CINEMA',
      screenplayText: `INT. LIGHTHOUSE GALLERY - NIGHT\n\nMARA\nHold the brass lens steady until the foghorn clears the cove.`,
    });
    const customSc1 = compileProjectSceneFlowPackage(customPack, 1);
    const customBundle = buildFlowWorkspaceSetupBundle({
      project: customPack,
      activeScenePackage: customSc1,
    });
    expect(customBundle.memoryCards[0].title).toContain('Lantern Over Monterey');
    expect(customBundle.characterVoiceCards.some((c) => c.characterDisplayName === 'Mara')).toBe(
      true,
    );
  });

  test('2. Canonical SC<NNN>_SH<NN> Auto-Collection toggle & 1:1 filename parity across Flow, Premiere XML, Final Cut FCPXML, ArtCraft OTIO, EDL, ALE & Blender .py', () => {
    expect(formatCanonicalShotId(1, 1)).toBe('SC001_SH01');
    expect(normalizeCanonicalShotId('SC001_SHOT01')).toBe('SC001_SH01');
    expect(normalizeCanonicalShotId('sc028_shot09')).toBe('SC028_SH09');
    expect(normalizePosixMediaUri('C:\\dailies\\SC001_SHOT01.mp4')).toBe('./SC001_SH01.mp4');

    const goldPack = buildDefaultGoldStandardProjectPack();
    const sc001WithDirective = compileProjectSceneFlowPackage(goldPack, 1);
    expect(sc001WithDirective.includeFlowAgentCollectionDirective).toBe(true);

    const expectedFullDirective = buildFlowAgentCollectionDirectiveLine({
      sceneCode: sc001WithDirective.sceneCode,
      slugline: sc001WithDirective.slugline,
      startShotNumber: 1,
      endShotNumber: sc001WithDirective.totalCuts,
    });
    expect(expectedFullDirective).toContain('SC001_SH01 through SC001_SH17');
    expect(expectedFullDirective).toContain(`Collection "SC001 — ${sc001WithDirective.slugline}"`);
    expect(sc001WithDirective.deduplicatedFlowScenePacket).toContain(expectedFullDirective);

    // 6-shot Batch 2 (7–12) emits SC001_SH07 through SC001_SH12 directive
    const batch2PacketOn = compileDeduplicatedSceneFlowPacket(
      sc001WithDirective,
      sc001WithDirective.sixShotBatches[1],
    );
    expect(batch2PacketOn).toContain('SC001_SH07 through SC001_SH12');

    // Toggling includeFlowAgentCollectionDirective = false omits the footer line cleanly
    const packWithoutDirective: ProjectPack = {
      ...goldPack,
      includeFlowAgentCollectionDirective: false,
    };
    const sc001NoDirective = compileProjectSceneFlowPackage(packWithoutDirective, 1);
    expect(sc001NoDirective.includeFlowAgentCollectionDirective).toBe(false);
    expect(sc001NoDirective.deduplicatedFlowScenePacket).not.toContain(
      'After generating the clips above, rename each generated video',
    );
    const batch2PacketOff = compileDeduplicatedSceneFlowPacket(
      sc001NoDirective,
      sc001NoDirective.sixShotBatches[1],
    );
    expect(batch2PacketOff).not.toContain(
      'After generating the clips above, rename each generated video',
    );

    // Verify 1:1 SC001_SH01.mp4 parity across all 5 NLE interchange formats + Blender .py script
    const comp = buildSceneCompositionModel(sc001WithDirective, goldPack.projectTitle);
    const premiereXml = exportCompositionToAdobePremiereXml(comp);
    const fcpxml = exportCompositionToAppleFcpxml(comp);
    const otio = exportCompositionToCraftOtio(comp);
    const edl = exportCompositionToCmx3600Edl(comp);
    const ale = exportCompositionToAvidAle(comp);

    expect(premiereXml).toContain('<pathurl>./SC001_SH01.mp4</pathurl>');
    expect(fcpxml).toContain('<media-rep kind="original-media" src="./SC001_SH01.mp4"/>');
    expect(otio).toContain('"target_url": "./SC001_SH01.mp4"');
    expect(edl).toContain('* FROM CLIP NAME: SC001_SH01.mp4');
    expect(ale).toContain('SC001_SH01.mp4');

    const blenderPy = buildSceneBlenderBlockoutPyScript(sc001WithDirective);
    expect(blenderPy).toContain('"SC001_SH01"');
    expect(blenderPy).toContain('f"{shot_id}.mp4_{rig_kind}"');
  });

  test('3. Lenient WorkspaceLoadReport migrates legacy SC001_SHOT01 records to SC001_SH01 and repairs malformed optional sections', () => {
    const customPack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Migration & Repair Verification',
      screenplayText: `INT. ARCHIVE ROOM - DAY\n\nARTHUR\nCheck the reel numbers on shelf four.`,
    });

    const legacySnapshotCandidate = {
      ...customPack,
      completedShotIds: {
        SC001_SHOT01: true,
        SC001_SHOT02: true,
      },
      shotBubbleDirtyByShotId: {
        SC001_SHOT01: true,
      },
      shotDialogueDirtyByShotId: {
        SC001_SHOT02: true,
      },
      // Intentionally corrupt optional sections to verify section-isolated repair
      customBubblePresets: 'CORRUPTED_NON_ARRAY' as unknown as ProjectPack['customBubblePresets'],
      customTriggerProps: 42 as unknown as ProjectPack['customTriggerProps'],
    };

    const { projects, report } = normalizeSnapshotProjectsWithReport([legacySnapshotCandidate]);
    const hydratedCustom = projects.find((p) => p.projectId === customPack.projectId);
    expect(hydratedCustom).toBeDefined();
    expect(hydratedCustom!.completedShotIds.SC001_SH01).toBe(true);
    expect(hydratedCustom!.completedShotIds.SC001_SH02).toBe(true);
    expect(hydratedCustom!.completedShotIds.SC001_SHOT01).toBeUndefined();
    expect(hydratedCustom!.shotBubbleDirtyByShotId?.SC001_SH01).toBe(true);
    expect(hydratedCustom!.shotDialogueDirtyByShotId?.SC001_SH02).toBe(true);
    expect(Array.isArray(hydratedCustom!.customBubblePresets)).toBe(true);
    expect(Array.isArray(hydratedCustom!.customTriggerProps)).toBe(true);
    expect(report.migratedLegacyShotKeysCount).toBeGreaterThanOrEqual(4);
    expect(report.repairedProjectSections.length).toBeGreaterThanOrEqual(2);
  });

  test('4. craftAiCore offline consent gate, strict Flow Image Plate allowlist (.png/.jpg/.webp), and byte-frozen Section 2 Static PDF Code', async () => {
    craftAiCore.history.clear();

    // When AI-MODELS is disabled, craftAiCore skips network immediately without leaking keys
    const skipped = await craftAiCore.requests.generateText({
      scopeKey: 'test.consentGate',
      contents: 'Polish visual prompt',
      aiModelsEnabled: false,
      apiKeyOverride: 'TEST_DO_NOT_USE_OR_STORE',
    });
    expect(skipped.ok).toBe(false);
    expect(skipped.usedAi).toBe(false);
    expect(skipped.status).toBe('skipped_offline');

    const history = craftAiCore.history.list();
    expect(history).toHaveLength(1);
    expect(history[0].scopeKey).toBe('test.consentGate');
    expect(JSON.stringify(history)).not.toContain('TEST_DO_NOT_USE_OR_STORE');

    // Pre-aborted external signal cancels cleanly before touching network
    const preAborted = new AbortController();
    preAborted.abort();
    const cancelled = await craftAiCore.requests.generateText({
      scopeKey: 'test.abortGate',
      contents: 'Polish visual prompt',
      aiModelsEnabled: true,
      apiKeyOverride: 'TEST_DUMMY_KEY_ABORTED_BEFORE_FETCH',
      externalSignal: preAborted.signal,
    });
    expect(cancelled.ok).toBe(false);
    expect(cancelled.status).toBe('cancelled');
    expect(craftAiCore.jobs.isScopeRunning('test.abortGate')).toBe(false);

    // Strict Flow Image Plate MIME & extension gate
    expect(isAllowedFlowImagePlateFile({ name: 'Freddie_July_01.png', type: 'image/png' })).toBe(
      true,
    );
    expect(isAllowedFlowImagePlateFile({ name: 'Flores_Kitchen.jpg', type: 'image/jpeg' })).toBe(
      true,
    );
    expect(isAllowedFlowImagePlateFile({ name: 'Flores_Cat.webp', type: 'image/webp' })).toBe(true);
    expect(isAllowedFlowImagePlateFile({ name: 'ReferenceSheet.pdf', type: 'application/pdf' })).toBe(
      false,
    );
    expect(isAllowedFlowImagePlateFile({ name: 'VectorAttack.svg', type: 'image/svg+xml' })).toBe(
      false,
    );
    expect(isAllowedFlowImagePlateFile({ name: 'Payload.html', type: 'text/html' })).toBe(false);

    // Frozen Section 2 Universal PDF Builder Code integrity
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('def build_character_reference_pdf(');
    expect(STATIC_CHARACTER_SHEET_PDF_CODE).toContain('size: letter landscape;');
    expect(STATIC_SCENE_SHEET_PDF_CODE).toContain('def compose_room_360_2x2_grid(');
    expect(STATIC_SCENE_SHEET_PDF_CODE).toContain('size: letter landscape;');
  });

  test('5. Pre-Push Run-Through: keymap editable-target safety, blob URL cleanup, XML/Python escaping, and 135-scene Gold-Standard integrity', async () => {
    const { matchKeyboardEventToCraftCommand } = await import('../craft/craftKeymap');
    const { revokeSlicedIngredientUrls } = await import('../lib/pdfIngredientSlicer');
    const { escapeXml, pyLiteral, sanitizePyDocComment } = await import('../utils/exportSafe');
    const { compileProjectFlowSummary } = await import('../lib/googleFlowCompiler');

    // Mod+S / Mod+K / Mod+, work inside <input>/<textarea> without triggering browser native save, while bare '[' / ']' / '/' do not hijack typing
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 's', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: true },
      ),
    ).toBe('file.saveSlots');
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'k', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: true },
      ),
    ).toBe('app.actionsPalette');
    expect(
      matchKeyboardEventToCraftCommand(
        { key: ']', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: true },
      ),
    ).toBeNull();
    expect(
      matchKeyboardEventToCraftCommand(
        { key: ']', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: false },
      ),
    ).toBe('scene.next');

    // revokeSlicedIngredientUrls safely handles empty or non-blob strings without throwing
    expect(() =>
      revokeSlicedIngredientUrls([
        { objectUrl: '' },
        { objectUrl: 'data:image/png;base64,AAAA' },
      ]),
    ).not.toThrow();

    // XML & Python injection escaping on quotes, apostrophes, ampersands, and triple-quote breakouts
    expect(escapeXml(`Alfredo "Freddie" 'Jr' Flores & <SC001>`)).toBe(
      'Alfredo &quot;Freddie&quot; &apos;Jr&apos; Flores &amp; &lt;SC001&gt;',
    );
    const pySafe = pyLiteral(`Breakout """ + __import__('os').system('echo pwn') #`);
    expect(pySafe.startsWith('"')).toBe(true);
    expect(pySafe).not.toContain('"""');
    expect(sanitizePyDocComment(`Doc """ injection ''' test`)).not.toContain('"""');
    expect(sanitizePyDocComment(`Doc """ injection ''' test`)).not.toContain("'''");

    // Full 135-scene Gold-Standard summary & boundary verification
    const goldPack = buildDefaultGoldStandardProjectPack();
    const summary = compileProjectFlowSummary(goldPack);
    expect(goldPack.scenes).toHaveLength(135);
    expect(summary.totalFilmCuts).toBe(1914);

    // Spot-check watch boundary (SC027 bare wrist vs. SC028 scratched watch) & <= 3 @ImagePlates cap
    const sc027 = compileProjectSceneFlowPackage(goldPack, 27);
    const sc028 = compileProjectSceneFlowPackage(goldPack, 28);
    expect(sc027.roadmap.freddieWatchAllowed).toBe(false);
    expect(sc028.roadmap.freddieWatchAllowed).toBe(true);
    for (const shot of [...sc027.shots, ...sc028.shots]) {
      expect(shot.totalIngredientCount).toBeLessThanOrEqual(3);
      expect(shot.dailyFilename).toMatch(/^SC\d{3}_SH\d{2}\.mp4$/);
    }
  });
});

