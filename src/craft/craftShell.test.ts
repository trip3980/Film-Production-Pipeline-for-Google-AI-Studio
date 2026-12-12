// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  canRedoHistory,
  canUndoHistory,
  createHistoryJournalFromSnapshot,
  createMemoryCraftHistoryDriver,
  evaluateStartupSessionRecovery,
  jumpToHistoryEntry,
  loadPersistedHistoryJournal,
  markSessionActiveHeartbeat,
  markSessionCleanShutdown,
  pushHistorySnapshot,
  savePersistedHistoryJournal,
  stampSyncCleanExitBeacon,
  stepHistoryRedo,
  stepHistoryUndo,
} from './craftHistoryStore';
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
  buildPortableLauncherScriptContent,
  checkForStudioUpdates,
  compareSemver,
  detectHostDesktopOs,
  normalizeGitHubRepoSlug,
} from './craftUpdateService';
import {
  createFlowCraftWebApi,
  parseCraftHostUrlFlags,
} from './craftWebBridge';
import { compileProjectFlowSummary } from '../lib/googleFlowCompiler';
import { ingestSingleOrBatchIngredients } from '../lib/ingredientAutoPopulator';
import {
  DEFAULT_GOLD_STANDARD_PROJECT_ID,
  buildDefaultGoldStandardProjectPack,
  buildProjectPackFromScreenplayAndPdfs,
} from '../lib/projectOnboarder';
import type { StudioWorkspaceSnapshot } from '../lib/saveSlotStore';
import { createMemoryIngredientBlobDriver } from '../lib/studioSettingsStore';

describe('storytold/craft-libs Shell Contract (craftKeymap, craftWebBridge, craftSettings, craftHistoryStore & craftUpdateService)', () => {
  it('registers all 65 dotted commands including 3D Stage & Mastering, Editorial Turnover/Facing Page, Google Flow Workspace Setup, sidebar/rail, Blender 3D previz, Stress-Test Audit & Help routing, strips browser-reserved Mod+W/N/T/Q/R chords in web mode, and enables Mod+N in native host mode', () => {
    expect(CRAFT_COMMAND_CATALOG.length).toBe(65);
    const uniqueIds = new Set(CRAFT_COMMAND_CATALOG.map((c) => c.id));
    expect(uniqueIds.size).toBe(65);

    // Browser-reserved chords are rejected in web mode
    for (const forbidden of ['Mod+W', 'Ctrl+N', 'Cmd+T', 'Meta+Q', 'Mod+R']) {
      expect(isWebSafeChord(forbidden)).toBe(false);
    }
    expect(isWebSafeChord('Mod+K')).toBe(true);
    expect(isWebSafeChord('Mod+B')).toBe(true);
    expect(isWebSafeChord('Mod+,')).toBe(true);
    expect(isWebSafeChord('Mod+Z')).toBe(true);
    expect(isWebSafeChord('Mod+Shift+Z')).toBe(true);
    expect(isWebSafeChord('Alt+Shift+C')).toBe(true);

    const webResolved = resolveCraftCommands({ isNativeDesktopHost: false, isMac: false });
    const webNewProj = webResolved.find((c) => c.id === 'file.newProject');
    expect(webNewProj?.activeChord).toBe('Alt+N');
    expect(webNewProj?.displayChord).toBe('Alt+N');
    const toggleSidebarCmd = webResolved.find((c) => c.id === 'view.toggleSidebar');
    expect(toggleSidebarCmd?.activeChord).toBe('Mod+B');
    expect(toggleSidebarCmd?.displayChord).toBe('Ctrl+B');

    const nativeMacResolved = resolveCraftCommands({ isNativeDesktopHost: true, isMac: true });
    const nativeNewProj = nativeMacResolved.find((c) => c.id === 'file.newProject');
    expect(nativeNewProj?.activeChord).toBe('Mod+N');
    expect(nativeNewProj?.displayChord).toBe('⌘N');

    expect(formatCraftChordForDisplay('Mod+K', { isMac: true })).toBe('⌘K');
    expect(formatCraftChordForDisplay('Mod+K', { isMac: false })).toBe('Ctrl+K');
    expect(formatCraftChordForDisplay('Mod+Shift+Z', { isMac: true })).toBe('⌘⇧Z');
    expect(formatCraftChordForDisplay('Mod+Shift+Z', { isMac: false })).toBe('Ctrl+Shift+Z');
  });

  it('matches DOM keyboard events including Undo/Redo while protecting editable form fields from hijacking', () => {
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

    // Undo / Redo MUST NOT hijack native text editing inside `<input>` or `<textarea>`
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'z', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: true },
      ),
    ).toBeNull();
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'z', ctrlKey: true, metaKey: false, altKey: false, shiftKey: true },
        { isEditableTarget: true },
      ),
    ).toBeNull();

    // Outside inputs, Mod+Z -> edit.undo, Mod+Shift+Z & Ctrl+Y -> edit.redo, Alt+H -> edit.history
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'z', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: false },
      ),
    ).toBe('edit.undo');
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'Z', ctrlKey: false, metaKey: true, altKey: false, shiftKey: true },
        { isEditableTarget: false },
      ),
    ).toBe('edit.redo');
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'y', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: false },
      ),
    ).toBe('edit.redo');
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'h', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false },
        { isEditableTarget: false },
      ),
    ).toBe('edit.history');
    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'd', ctrlKey: false, metaKey: false, altKey: true, shiftKey: false },
        { isEditableTarget: false },
      ),
    ).toBe('app.downloadsUpdates');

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

    expect(
      matchKeyboardEventToCraftCommand(
        { key: 'b', ctrlKey: true, metaKey: false, altKey: false, shiftKey: false },
        { isEditableTarget: false },
      ),
    ).toBe('view.toggleSidebar');

    // Search filters by dotted ID and keyword
    const xmlMatches = searchCraftCommands('premiere 24fps');
    expect(xmlMatches.some((c) => c.id === 'file.exportPremiereXml')).toBe(true);
    const fcpxmlMatches = searchCraftCommands('apple final cut fcpxml');
    expect(fcpxmlMatches.some((c) => c.id === 'export.appleFcpxml')).toBe(true);
    const otioMatches = searchCraftCommands('artcraft filmcraft otio');
    expect(otioMatches.some((c) => c.id === 'export.craftOtio')).toBe(true);
    const bundleMatches = searchCraftCommands('all editorial formats zip');
    expect(bundleMatches.some((c) => c.id === 'export.allBundle')).toBe(true);
    const historyMatches = searchCraftCommands('photoshop undo');
    expect(historyMatches.some((c) => c.id === 'edit.history')).toBe(true);
    const sidebarMatches = searchCraftCommands('sidebar');
    expect(sidebarMatches.some((c) => c.id === 'view.toggleSidebar')).toBe(true);
    expect(sidebarMatches.some((c) => c.id === 'view.collapseRailToIcons')).toBe(true);
    const stressAuditMatches = searchCraftCommands('135 stress audit');
    expect(stressAuditMatches.some((c) => c.id === 'app.stressTestAudit')).toBe(true);
    const flowWorkspaceMatches = searchCraftCommands('flow workspace voice lock');
    expect(flowWorkspaceMatches.some((c) => c.id === 'flow.openWorkspaceSetup')).toBe(true);
  });

  it('parses ?host=parent, ?chrome=none|notitlebar|nofiletab, and executes commands + quit.prepare via window.flowcraft API', async () => {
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
    let quitFlushCount = 0;
    const api = createFlowCraftWebApi({
      hostFlags: standalone,
      onExecuteCommand: (cmdId) => {
        executedCommands.push(cmdId);
      },
      getDocInspect: () => ({
        appId: 'google-flow-feature-film-studio',
        version: '2.3.0',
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
      getHistoryInspect: () => ({ cursorIndex: 1, totalEntries: 2 }),
      onConductorPacket: (p) => ({ shotId: p?.shotId ?? 'SC001_SH01', pureAudio: true }),
      onConductorPatch: () => ({ ok: true, appliedVoiceLocks: 1 }),
      onConductorAutoHeal: () => ({ ok: true, validatedThresholdBridgeCount: 48 }),
      onConductorAudit: () => ({ ok: true, violationCount: 0 }),
      onPrepareQuit: async () => {
        quitFlushCount += 1;
      },
    });

    expect(api.commands().length).toBe(65);
    expect(api.docInspect().totalScenes).toBe(135);
    expect(api.docInspect().totalFilmCuts).toBe(1914);

    const okExec = await api.execute('scene.copyCombinedPrompt');
    expect(okExec.ok).toBe(true);
    const blenderCopyExec = await api.execute('scene.copyAllBlender');
    expect(blenderCopyExec.ok).toBe(true);
    const blenderPyExec = await api.execute('scene.downloadBlenderPy');
    expect(blenderPyExec.ok).toBe(true);
    const auditExec = await api.execute('app.stressTestAudit');
    expect(auditExec.ok).toBe(true);
    expect(executedCommands).toEqual([
      'scene.copyCombinedPrompt',
      'scene.copyAllBlender',
      'scene.downloadBlenderPy',
      'app.stressTestAudit',
    ]);

    const badExec = await api.execute('nonexistent.command');
    expect(badExec.ok).toBe(false);
    expect(badExec.error).toContain('Unknown craft-keymap command');

    const triageAliasExec = await api.execute('stage.environmentTriage');
    expect(triageAliasExec.ok).toBe(true);
    expect(triageAliasExec.commandId).toBe('stage.openEnvironmentTriage');

    const ping = (await api.request('app.ping')) as { pong: boolean; version: string };
    expect(ping.pong).toBe(true);
    expect(ping.version).toBe('2.3.0');

    const agentPkt = (await api.request('agent.packet', { shotId: 'SC001_SH12' })) as {
      shotId: string;
      pureAudio: boolean;
    };
    expect(agentPkt.shotId).toBe('SC001_SH12');
    expect(agentPkt.pureAudio).toBe(true);
    const agentPatch = (await api.request('agent.patch', {})) as { ok: boolean };
    expect(agentPatch.ok).toBe(true);
    const agentHeal = (await api.request('agent.autoHeal')) as {
      ok: boolean;
      validatedThresholdBridgeCount: number;
    };
    expect(agentHeal.ok).toBe(true);
    expect(agentHeal.validatedThresholdBridgeCount).toBe(48);
    const agentAudit = (await api.request('agent.audit')) as {
      ok: boolean;
      violationCount: number;
    };
    expect(agentAudit.ok).toBe(true);
    expect(agentAudit.violationCount).toBe(0);

    const hist = (await api.request('history.inspect')) as { cursorIndex: number; totalEntries: number };
    expect(hist.cursorIndex).toBe(1);
    expect(hist.totalEntries).toBe(2);

    const quitPrep = (await api.request('quit.prepare')) as { canQuitImmediately: boolean };
    expect(quitPrep.canQuitImmediately).toBe(true);
    expect(quitFlushCount).toBe(1);
  });

  it('supports Photoshop-style multi-step Undo, Redo, time-travel jumping, redo-branch truncation, and compact 135-scene Gold-Standard rehydration', async () => {
    const baseGold = buildDefaultGoldStandardProjectPack();
    const snap0: StudioWorkspaceSnapshot = {
      schemaVersion: '2.2.0',
      activeProjectId: DEFAULT_GOLD_STANDARD_PROJECT_ID,
      selectedSceneNumber: 1,
      flowMode: 'OMNI_FLASH_15S_720P',
      projects: [baseGold],
      savedAtIso: '2026-12-08T10:00:00.000Z',
    };

    let journal = createHistoryJournalFromSnapshot(snap0, 'Session Opened');
    expect(journal.entries.length).toBe(1);
    expect(canUndoHistory(journal)).toBe(false);
    expect(canRedoHistory(journal)).toBe(false);

    // Compact snapshot strips immutable 135-scene array in storage to prevent bloat
    expect(journal.entries[0].compactSnapshot.projects[0].scenes.length).toBe(0);

    // Step 1: Mark SC001_SH01 rendered
    const snap1: StudioWorkspaceSnapshot = {
      ...snap0,
      projects: [
        {
          ...baseGold,
          completedShotIds: { SC001_SH01: true },
        },
      ],
      savedAtIso: '2026-12-08T10:01:00.000Z',
    };
    journal = pushHistorySnapshot(journal, snap1, { actionLabel: 'Marked SC001_SH01 Rendered' });
    expect(journal.entries.length).toBe(2);
    expect(journal.cursorIndex).toBe(1);

    // Duplicate no-op state is ignored cleanly
    const deduped = pushHistorySnapshot(journal, snap1, { actionLabel: 'Duplicate No-Op' });
    expect(deduped.entries.length).toBe(2);

    // Step 2: Advance to SC028 + Veo 3.1
    const snap2: StudioWorkspaceSnapshot = {
      ...snap1,
      selectedSceneNumber: 28,
      flowMode: 'VEO_31_8S_EXTEND',
      projects: [
        {
          ...baseGold,
          completedShotIds: { SC001_SH01: true, SC028_SH01: true },
        },
      ],
      savedAtIso: '2026-12-08T10:02:00.000Z',
    };
    journal = pushHistorySnapshot(journal, snap2, { actionLabel: 'Marked SC028_SH01 Rendered' });
    expect(journal.entries.length).toBe(3);
    expect(canUndoHistory(journal)).toBe(true);

    // Undo once -> back to Step 1 (SC001, 1 completed shot, all 135 scenes + 1,913 clean cuts intact!)
    const undo1 = stepHistoryUndo(journal);
    journal = undo1.journal;
    expect(journal.cursorIndex).toBe(1);
    expect(canRedoHistory(journal)).toBe(true);
    expect(undo1.undoneEntry?.actionLabel).toBe('Marked SC028_SH01 Rendered');
    expect(undo1.restoredSnapshot?.selectedSceneNumber).toBe(1);
    expect(undo1.restoredSnapshot?.projects[0].scenes.length).toBe(135);
    expect(compileProjectFlowSummary(undo1.restoredSnapshot!.projects[0]).totalFilmCuts).toBe(1913);

    // Redo -> forward to Step 2
    const redo1 = stepHistoryRedo(journal);
    journal = redo1.journal;
    expect(journal.cursorIndex).toBe(2);
    expect(redo1.restoredSnapshot?.selectedSceneNumber).toBe(28);

    // Jump directly to baseline (#0) like Photoshop History panel without deleting future steps
    const jumped0 = jumpToHistoryEntry(journal, 0);
    journal = jumped0.journal;
    expect(journal.cursorIndex).toBe(0);
    expect(journal.entries.length).toBe(3);
    expect(jumped0.restoredSnapshot?.projects[0].completedShotIds).toEqual({});

    // Making a brand-new edit from #0 truncates the undone future branch (#1, #2)
    const branchedSnap: StudioWorkspaceSnapshot = {
      ...snap0,
      selectedSceneNumber: 5,
      projects: [
        {
          ...baseGold,
          completedShotIds: { SC005_SH02: true },
        },
      ],
    };
    journal = pushHistorySnapshot(journal, branchedSnap, {
      actionLabel: 'Branched Edit on SC005',
    });
    expect(journal.entries.length).toBe(2);
    expect(journal.cursorIndex).toBe(1);
    expect(canRedoHistory(journal)).toBe(false);

    // Persist & recover from atomic `.bak` when primary journal JSON is corrupted
    const driver = createMemoryCraftHistoryDriver();
    await savePersistedHistoryJournal(journal, driver);
    const snapExtra: StudioWorkspaceSnapshot = {
      ...branchedSnap,
      selectedSceneNumber: 6,
    };
    const journalV2 = pushHistorySnapshot(journal, snapExtra, { actionLabel: 'Moved to SC006' });
    await savePersistedHistoryJournal(journalV2, driver);

    // Corrupt primary journal JSON
    await driver.writeJournalPrimary('{truncated-power-loss:::');
    const recoveredJournal = await loadPersistedHistoryJournal(driver);
    expect(recoveredJournal.recoveredFromBak).toBe(true);
    expect(recoveredJournal.journal?.entries.length).toBe(2);
    expect(recoveredJournal.journal?.entries[1].actionLabel).toBe('Branched Edit on SC005');
  });

  it('recovers last known project & scene after an unexpected quit (craft-quit) and skips crash banner after clean shutdown', async () => {
    const driver = createMemoryCraftHistoryDriver();
    const customProj = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Midnight Train Harbor',
      visualStylePreset: 'GHIBLI_1980S_2D_CEL_GOUACHE',
      cameraLockPreset: 'LOCKED_2D_MULTIPLANE',
      screenplayText: [
        'INT. HARBOR STATION - NIGHT',
        '',
        'MARA checks the brass pocket watch under the rain-streaked lantern.',
        '',
        'EXT. PIER SEVEN - NIGHT',
        '',
        'MARA steps onto the wet planks.',
      ].join('\n'),
    });
    const baseGold = buildDefaultGoldStandardProjectPack();
    const activeSnap: StudioWorkspaceSnapshot = {
      schemaVersion: '2.2.0',
      activeProjectId: customProj.projectId,
      selectedSceneNumber: 2,
      flowMode: 'VEO_31_8S_EXTEND',
      projects: [baseGold, customProj],
      savedAtIso: '2026-12-08T14:20:00.000Z',
    };

    const journal = createHistoryJournalFromSnapshot(activeSnap, 'Edited Pier Seven');
    await savePersistedHistoryJournal(journal, driver);

    // Session 1 marks active heartbeat, then crashes (no clean shutdown / no clean beacon)
    await markSessionActiveHeartbeat(
      {
        sessionId: 'sess_crash_test_1',
        startedAtIso: '2026-12-08T14:15:00.000Z',
        snapshot: activeSnap,
        lastActionLabel: 'Appended Shot 08 to SC002',
      },
      driver,
    );

    // Even if primaryAutoSave was lost/null during crash, it falls back to History Journal!
    const crashReport = await evaluateStartupSessionRecovery({
      primaryAutoSave: null,
      driver,
    });
    expect(crashReport.wasUnexpectedExit).toBe(true);
    expect(crashReport.recoveredSource).toBe('history_journal_fallback');
    expect(crashReport.recoveredProjectTitle).toBe('Midnight Train Harbor');
    expect(crashReport.recoveredSceneCode).toBe('SC002');
    expect(crashReport.recoveredSceneNumber).toBe(2);
    expect(crashReport.lastActionLabel).toBe('Appended Shot 08 to SC002');
    expect(crashReport.restoredSnapshot?.activeProjectId).toBe(customProj.projectId);

    // Session 2 shuts down cleanly (`markSessionCleanShutdown`) -> next boot has `wasUnexpectedExit: false`
    await markSessionCleanShutdown(
      {
        sessionId: 'sess_clean_test_2',
        startedAtIso: '2026-12-08T14:30:00.000Z',
        snapshot: activeSnap,
        lastActionLabel: 'Clean Close',
      },
      driver,
    );
    const cleanReport = await evaluateStartupSessionRecovery({
      primaryAutoSave: activeSnap,
      driver,
    });
    expect(cleanReport.wasUnexpectedExit).toBe(false);
    expect(cleanReport.recoveredSource).toBe('primary_autosave');
    expect(cleanReport.restoredSnapshot?.selectedSceneNumber).toBe(2);

    // Session 3 marks active heartbeat; same-session StrictMode remount OR synchronous clean beacon avoids false alerts
    await markSessionActiveHeartbeat(
      {
        sessionId: 'sess_sync_beacon_3',
        startedAtIso: '2026-12-08T14:40:00.000Z',
        snapshot: activeSnap,
        lastActionLabel: 'Edited Scene 002',
      },
      driver,
    );
    const sameSessionReport = await evaluateStartupSessionRecovery({
      primaryAutoSave: activeSnap,
      driver,
      currentSessionId: 'sess_sync_beacon_3',
    });
    expect(sameSessionReport.wasUnexpectedExit).toBe(false);

    stampSyncCleanExitBeacon('sess_sync_beacon_3', driver);
    const syncCleanReport = await evaluateStartupSessionRecovery({
      primaryAutoSave: activeSnap,
      driver,
      currentSessionId: 'sess_new_session_4',
    });
    expect(syncCleanReport.wasUnexpectedExit).toBe(false);
  });

  it('verifies craft-update semver comparison, macOS/Windows/Linux release descriptors, and portable launcher scripts', async () => {
    expect(compareSemver('2.2.0', '2.2.0')).toBe(0);
    expect(compareSemver('2.2.0', 'v2.3.0')).toBe(-1);
    expect(compareSemver('2.2.1', '2.2.0')).toBe(1);

    expect(
      normalizeGitHubRepoSlug(
        'https://github.com/storytold/Film-Production-Pipeline-for-Google-AI-Studio.git',
      ),
    ).toBe('storytold/Film-Production-Pipeline-for-Google-AI-Studio');
    expect(normalizeGitHubRepoSlug('invalid-single-token')).toBeNull();

    expect(detectHostDesktopOs('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)')).toBe('macos');
    expect(detectHostDesktopOs('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows');
    expect(detectHostDesktopOs('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux');

    expect(buildPortableLauncherScriptContent('macos', '2.2.0').filename).toBe(
      'Launch-Mac.command',
    );
    expect(buildPortableLauncherScriptContent('windows', '2.2.0').filename).toBe(
      'Launch-Windows.bat',
    );
    expect(buildPortableLauncherScriptContent('linux', '2.2.0').filename).toBe('Launch-Linux.sh');

    const updateAvailable = await checkForStudioUpdates({
      currentVersion: '2.2.0',
      githubRepoSlug: 'example-org/flow-film-studio',
      fetchImpl: (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('api.github.com/repos/example-org/flow-film-studio/releases/latest')) {
          return new Response(
            JSON.stringify({
              tag_name: 'v2.3.0',
              body: 'New desktop release for macOS, Windows, and Linux.',
              html_url: 'https://github.com/example-org/flow-film-studio/releases/tag/v2.3.0',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response('Not Found', { status: 404 });
      }) as typeof fetch,
    });

    expect(updateAvailable.status).toBe('update_available');
    expect(updateAvailable.latestVersion).toBe('2.3.0');
    expect(updateAvailable.platforms.macos.primaryAsset).toBe(
      'Google-Flow-Film-Studio-2.3.0-macOS.dmg',
    );
    expect(updateAvailable.platforms.windows.primaryAsset).toBe(
      'Google-Flow-Film-Studio-2.3.0-Windows-Portable.exe',
    );
    expect(updateAvailable.platforms.linux.primaryAsset).toBe(
      'Google-Flow-Film-Studio-2.3.0-Linux-x64.AppImage',
    );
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
    expect(settings.flow_editorial.defaultFlowMode).toBe('OMNI_FLASH_15S_720P');
    expect(settings.general_ui.startupBehavior).toBe('always_gold_standard');
    expect(settings.general_ui.autoSaveDebounceMs).toBe(1000);
    expect(settings.general_ui.uiDensity).toBe('compact');
    expect(settings.ai_flags.aiModelsEnabled).toBe(false);
    expect(settings.pdf_memory.pdfRenderScale).toBe(2.0);
  });

  it('rotates atomic .bak backups on save and automatically recovers verified .bak settings when primary storage is corrupted', async () => {
    const driver = createMemoryCraftAtomicDriver({ portableMode: true });

    const first = buildDefaultCraftSettings();
    expect(first.flow_editorial.defaultNleSuite).toBe('craft_otio');
    first.flow_editorial.defaultFlowMode = 'VEO_31_8S_EXTEND';
    first.flow_editorial.defaultNleSuite = 'apple_fcpxml';
    first.pdf_memory.pdfRenderScale = 2.0;
    await saveCraftSettingsAtomically(first, driver);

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
    expect(JSON.parse(bakRaw!).flow_editorial.defaultNleSuite).toBe('apple_fcpxml');

    await driver.writePrimary('{corrupted-truncated-json:::');

    const recovered = await loadCraftSettingsWithReport(driver);
    expect(recovered.report.status).toBe('recovered_from_bak');
    expect(recovered.report.recoveredFromBak).toBe(true);
    expect(recovered.report.portableMode).toBe(true);
    expect(recovered.report.message).toContain('.bak');
    expect(recovered.settings.flow_editorial.defaultFlowMode).toBe('VEO_31_8S_EXTEND');
    expect(recovered.settings.flow_editorial.defaultNleSuite).toBe('apple_fcpxml');
    expect(recovered.settings.pdf_memory.pdfRenderScale).toBe(2.0);

    const toml = serializeCraftSettingsToTomlPreview(recovered.settings);
    expect(toml).toContain('schema_version = 2');
    expect(toml).toContain('default_flow_mode = "VEO_31_8S_EXTEND"');
    expect(toml).toContain('default_nle_suite = "apple_fcpxml"');
    expect(toml).toContain('pdf_render_scale = 2.0');

    // Backward-compatibility check when older v2 config omits defaultNleSuite
    const legacyValid = validateAndRepairCraftSettings({
      schema_version: 2,
      general_ui: first.general_ui,
      flow_editorial: {
        defaultFlowMode: 'VEO_31_8S_EXTEND',
        defaultAspectRatio: '16:9',
        premiereTimebaseFps: 24,
      },
      ai_flags: first.ai_flags,
      pdf_memory: first.pdf_memory,
    });
    expect(legacyValid.repairedSections).toEqual([]);
    expect(legacyValid.settings.flow_editorial.defaultNleSuite).toBe('adobe_premiere');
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
