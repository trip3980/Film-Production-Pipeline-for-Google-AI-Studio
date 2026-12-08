// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  CRAFT_COMMAND_CATALOG,
  formatCraftChordForDisplay,
  isWebSafeChord,
  matchKeyboardEventToCraftCommand,
  resolveCraftCommands,
  searchCraftCommands,
} from './craftKeymap';
import {
  CRAFT_SETTINGS_SCHEMA_VERSION,
  buildDefaultCraftSettings,
  createMemoryCraftAtomicDriver,
  loadCraftSettingsWithReport,
  saveCraftSettingsAtomically,
  serializeCraftSettingsToTomlPreview,
  validateAndRepairCraftSettings,
} from './craftSettings';
import {
  createFlowCraftWebApi,
  parseCraftHostUrlFlags,
} from './craftWebBridge';
import { ingestSingleOrBatchIngredients } from '../lib/ingredientAutoPopulator';
import { buildProjectPackFromScreenplayAndPdfs } from '../lib/projectOnboarder';
import { createMemoryIngredientBlobDriver } from '../lib/studioSettingsStore';

describe('storytold/craft-libs Shell Contract (craftKeymap, craftWebBridge & craftSettings)', () => {
  it('registers all 25 dotted commands, strips browser-reserved Mod+W/N/T/Q/R chords in web mode, and enables Mod+N in native host mode', () => {
    expect(CRAFT_COMMAND_CATALOG.length).toBe(25);
    const uniqueIds = new Set(CRAFT_COMMAND_CATALOG.map((c) => c.id));
    expect(uniqueIds.size).toBe(25);

    // Browser-reserved chords are rejected in web mode
    for (const forbidden of ['Mod+W', 'Ctrl+N', 'Cmd+T', 'Meta+Q', 'Mod+R']) {
      expect(isWebSafeChord(forbidden)).toBe(false);
    }
    expect(isWebSafeChord('Mod+K')).toBe(true);
    expect(isWebSafeChord('Mod+,')).toBe(true);
    expect(isWebSafeChord('Alt+Shift+C')).toBe(true);

    const webResolved = resolveCraftCommands({ isNativeDesktopHost: false, isMac: false });
    const webNewProj = webResolved.find((c) => c.id === 'file.newProject');
    expect(webNewProj?.activeChord).toBe('Alt+N');
    expect(webNewProj?.displayChord).toBe('Alt+N');

    const nativeMacResolved = resolveCraftCommands({ isNativeDesktopHost: true, isMac: true });
    const nativeNewProj = nativeMacResolved.find((c) => c.id === 'file.newProject');
    expect(nativeNewProj?.activeChord).toBe('Mod+N');
    expect(nativeNewProj?.displayChord).toBe('⌘N');

    expect(formatCraftChordForDisplay('Mod+K', { isMac: true })).toBe('⌘K');
    expect(formatCraftChordForDisplay('Mod+K', { isMac: false })).toBe('Ctrl+K');
  });

  it('matches DOM keyboard events while protecting editable form fields from navigation shortcuts', () => {
    // Global palette/settings/help chords fire even inside an input
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'k', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: true },
      ),
    ).toBe('app.actionsPalette');

    expect(
      matchKeyboardEventToCraftCommand(
        { key: ',', ctrlKey: false, metaKey: true, altKey: false, shiftKey: false },
        { isEditableTarget: true },
      ),
    ).toBe('app.settings');

    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'F1', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: true },
      ),
    ).toBe('app.help');

    // Single-key scene navigation pauses inside inputs and works outside inputs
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

    // Search filters by dotted ID and keyword
    const xmlMatches = searchCraftCommands('premiere 24fps');
    expect(xmlMatches.some((c) => c.id === 'file.exportPremiereXml')).toBe(true);
  });

  it('parses ?host=parent, ?chrome=none|notitlebar|nofiletab, and executes commands via window.flowcraft API', async () => {
    const standalone = parseCraftHostUrlFlags('', false);
    expect(standalone.hostMode).toBe('standalone');
    expect(standalone.chromeMode).toBe('full');
    expect(standalone.hideMenuBar).toBe(false);
    expect(standalone.hideFileTab).toBe(false);

    const embedded = parseCraftHostUrlFlags('?host=parent&chrome=nofiletab&portable=1', false);
    expect(embedded.hostMode).toBe('parent');
    expect(embedded.chromeMode).toBe('nofiletab');
    expect(embedded.portableFlag).toBe(true);
    expect(embedded.hideFileTab).toBe(true);
    expect(embedded.hideMenuBar).toBe(false);

    const headlessChrome = parseCraftHostUrlFlags('?chrome=none', true);
    expect(headlessChrome.hostMode).toBe('native_webview');
    expect(headlessChrome.hideMenuBar).toBe(true);
    expect(headlessChrome.hideTitleBar).toBe(true);

    const executedCommands: string[] = [];
    const api = createFlowCraftWebApi({
      hostFlags: standalone,
      onExecuteCommand: (cmdId) => {
        executedCommands.push(cmdId);
      },
      getDocInspect: () => ({
        appId: 'google-flow-feature-film-studio',
        version: '2.2.0',
        projectId: 'the-me-inside-of-me',
        projectTitle: 'The Me Inside of Me',
        isBuiltInGoldStandard: true,
        totalScenes: 135,
        selectedSceneNumber: 1,
        selectedSceneCode: 'SC001',
        selectedSceneSlugline: 'INT. HOSPITAL - CONTINUOUS',
        selectedSceneCuts: 15,
        totalFilmCuts: 1914,
        flowMode: 'OMNI_FLASH_15S_720P',
      }),
      getUiInspect: () => ({
        chromeMode: 'full',
        hostMode: 'standalone',
        portableMode: false,
        backstageOpen: false,
        actionsPaletteOpen: false,
        activeModal: 'none',
        settingsLoadStatus: 'clean',
      }),
    });

    expect(api.commands().length).toBe(25);
    expect(api.docInspect().totalScenes).toBe(135);
    expect(api.docInspect().totalFilmCuts).toBe(1914);

    const okExec = await api.execute('scene.copyCombinedPrompt');
    expect(okExec.ok).toBe(true);
    expect(executedCommands).toEqual(['scene.copyCombinedPrompt']);

    const badExec = await api.execute('nonexistent.command');
    expect(badExec.ok).toBe(false);
    expect(badExec.error).toContain('Unknown craft-keymap command');

    const ping = (await api.request('app.ping')) as { pong: boolean; version: string };
    expect(ping.pong).toBe(true);
    expect(ping.version).toBe('2.2.0');

    const quitPrep = (await api.request('quit.prepare')) as { canQuitImmediately: boolean };
    expect(quitPrep.canQuitImmediately).toBe(true);
  });

  it('enforces section-isolated validation so a corrupt section resets ONLY that section without losing sibling preferences', () => {
    const customCandidate = {
      schema_version: CRAFT_SETTINGS_SCHEMA_VERSION,
      general_ui: {
        startupBehavior: 'always_gold_standard',
        autoSaveDebounceMs: 1000,
        uiDensity: 'compact',
        lastFullBackupIso: '2026-12-08T12:00:00.000Z',
      },
      // Corrupt ONLY flow_editorial
      flow_editorial: {
        defaultFlowMode: 'INVALID_BROKEN_MODE',
        defaultAspectRatio: '4:3',
        premiereTimebaseFps: 999,
      },
      ai_flags: {
        aiModelsEnabled: false,
        preferredGeminiModel: 'gemini-4-hydrogen',
      },
      pdf_memory: {
        pdfRenderScale: 2.0,
        sequentialLowMemoryPdfMode: true,
      },
    };

    const { settings, repairedSections } = validateAndRepairCraftSettings(customCandidate);
    expect(repairedSections).toEqual(['flow_editorial']);
    // Repaired section falls back to safe default
    expect(settings.flow_editorial.defaultFlowMode).toBe('OMNI_FLASH_15S_720P');
    // Sibling custom sections remain 100% preserved!
    expect(settings.general_ui.startupBehavior).toBe('always_gold_standard');
    expect(settings.general_ui.autoSaveDebounceMs).toBe(1000);
    expect(settings.general_ui.uiDensity).toBe('compact');
    expect(settings.ai_flags.aiModelsEnabled).toBe(false);
    expect(settings.pdf_memory.pdfRenderScale).toBe(2.0);
  });

  it('rotates atomic .bak backups on save and automatically recovers verified .bak settings when primary storage is corrupted', async () => {
    const driver = createMemoryCraftAtomicDriver({ portableMode: true });

    // Save v1 (custom Veo mode + 2.0x PDF scale)
    const first = buildDefaultCraftSettings();
    first.flow_editorial.defaultFlowMode = 'VEO_31_8S_EXTEND';
    first.pdf_memory.pdfRenderScale = 2.0;
    await saveCraftSettingsAtomically(first, driver);

    // Save v2 (rotates v1 into .bak, writes v2 to primary)
    const second = {
      ...first,
      general_ui: {
        ...first.general_ui,
        uiDensity: 'compact' as const,
      },
    };
    await saveCraftSettingsAtomically(second, driver);

    const bakRaw = await driver.readBak();
    expect(bakRaw).not.toBeNull();
    expect(JSON.parse(bakRaw!).flow_editorial.defaultFlowMode).toBe('VEO_31_8S_EXTEND');

    // Simulate power-loss / truncated primary file corruption
    await driver.writePrimary('{corrupted-truncated-json:::');

    const recovered = await loadCraftSettingsWithReport(driver);
    expect(recovered.report.status).toBe('recovered_from_bak');
    expect(recovered.report.recoveredFromBak).toBe(true);
    expect(recovered.report.portableMode).toBe(true);
    expect(recovered.report.message).toContain('.bak');
    expect(recovered.settings.flow_editorial.defaultFlowMode).toBe('VEO_31_8S_EXTEND');
    expect(recovered.settings.pdf_memory.pdfRenderScale).toBe(2.0);

    // Verify TOML preview serialization
    const toml = serializeCraftSettingsToTomlPreview(recovered.settings);
    expect(toml).toContain('schema_version = 2');
    expect(toml).toContain('default_flow_mode = "VEO_31_8S_EXTEND"');
    expect(toml).toContain('pdf_render_scale = 2.0');
  });

  it('enforces craft-flags AI-MODELS = false inside ingestSingleOrBatchIngredients while deterministically wiring PNG blobs', async () => {
    const project = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Harbor Gate Check',
      visualStylePreset: 'GHIBLI_1980S_2D_CEL_GOUACHE',
      cameraLockPreset: 'LOCKED_2D_MULTIPLANE',
      screenplayText: `INT. HARBOR DRAFTING STUDIO - DAY\n\nELENA opens her worn sketchbook beside the brass compass.`,
    });
    const blobDriver = createMemoryIngredientBlobDriver();
    const onePxPng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6,
      0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1,
      13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);
    const file = new File([onePxPng], 'Elena_Look01.png', { type: 'image/png' });

    const summary = await ingestSingleOrBatchIngredients({
      files: [file],
      project,
      activeSceneNumber: 1,
      allowAiModels: false,
      blobDriver,
    });

    expect(summary.usedGeminiAutoWire).toBe(false);
    expect(summary.ingestedCount).toBe(1);
    const storedBlobs = await blobDriver.listProjectBlobs(project.projectId);
    expect(storedBlobs.length).toBe(1);
  });
});
