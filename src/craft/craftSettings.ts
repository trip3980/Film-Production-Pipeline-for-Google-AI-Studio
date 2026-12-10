// SPDX-License-Identifier: Apache-2.0
import type { EditorialNleSuiteId } from '../lib/editorialInterchange';
import type { FlowGenerationMode } from '../lib/googleFlowCompiler';
import {
  STUDIO_SETTINGS_OBJECT_STORE,
  openStudioIndexedDb,
} from '../lib/saveSlotStore';
import { saveStudioPreferences } from '../lib/studioSettingsStore';
import { parseJsonSafe } from '../utils/exportSafe';

/**
 * Mirrors `storytold/craft-libs` (`craft-settings`, `craft-atomic`, `craft-flags`):
 * - Versioned `schema_version` (`CRAFT_SETTINGS_SCHEMA_VERSION = 2`),
 * - Section-isolated validation (`general_ui`, `flow_editorial`, `ai_flags`, `pdf_memory`) where an invalid
 *   value in one section resets ONLY that section and logs it in `LoadReport.repairedSections`,
 * - Atomic double-buffered `.bak` write/recovery (`primary` + `.bak`), automatically falling back to `.bak`
 *   when primary storage is corrupt and reporting `status: 'recovered_from_bak'`,
 * - Portable-mode detection + transparent handoff to native `config.toml` when hosted inside the Rust/Tauri
 *   `craft-web-host` desktop shell.
 */

export const CRAFT_SETTINGS_SCHEMA_VERSION = 2 as const;
export const CRAFT_SETTINGS_PRIMARY_KEY = 'craft_settings_v2_primary';
export const CRAFT_SETTINGS_BAK_KEY = 'craft_settings_v2_bak';

export type CraftSettingsSectionKey =
  | 'general_ui'
  | 'flow_editorial'
  | 'ai_flags'
  | 'pdf_memory';

export interface CraftGeneralUiSection {
  startupBehavior: 'restore_autosave' | 'always_gold_standard';
  autoSaveDebounceMs: 250 | 350 | 1000;
  uiDensity: 'comfortable' | 'compact';
  lastFullBackupIso: string | null;
}

export interface CraftFlowEditorialSection {
  defaultFlowMode: FlowGenerationMode;
  defaultNleSuite: EditorialNleSuiteId;
  defaultAspectRatio: '16:9';
  premiereTimebaseFps: 24;
  includeFlowAgentCollectionDirective?: boolean;
}

export interface CraftAiFlagsSection {
  /** Mirrors `craft-flags` `AI-MODELS` capability toggle */
  aiModelsEnabled: boolean;
  preferredGeminiModel: 'gemini-4-hydrogen';
}

export interface CraftPdfMemorySection {
  pdfRenderScale: 1.5 | 2.0;
  sequentialLowMemoryPdfMode: boolean;
}

export interface CraftSettingsDocument {
  schema_version: number;
  general_ui: CraftGeneralUiSection;
  flow_editorial: CraftFlowEditorialSection;
  ai_flags: CraftAiFlagsSection;
  pdf_memory: CraftPdfMemorySection;
}

export type CraftSettingsLoadStatus =
  | 'clean'
  | 'default_initialized'
  | 'section_repaired'
  | 'recovered_from_bak'
  | 'reset_after_double_corruption';

export interface CraftSettingsLoadReport {
  status: CraftSettingsLoadStatus;
  recoveredFromBak: boolean;
  repairedSections: CraftSettingsSectionKey[];
  portableMode: boolean;
  storageBackend: 'native_craft_host' | 'indexeddb' | 'memory';
  configPathHint: string;
  message: string | null;
}

export interface CraftAtomicRawStoreDriver {
  readPrimary(): Promise<string | null>;
  writePrimary(raw: string): Promise<void>;
  readBak(): Promise<string | null>;
  writeBak(raw: string): Promise<void>;
  readonly backendKind: 'native_craft_host' | 'indexeddb' | 'memory';
  readonly portableMode: boolean;
  readonly configPathHint: string;
}

interface NativeCraftHostGlobal {
  portableMode?: boolean;
  configPath?: string;
  readSettingsJson?: () => Promise<string | null> | string | null;
  writeSettingsJson?: (rawJson: string) => Promise<void> | void;
  readSettingsBakJson?: () => Promise<string | null> | string | null;
  writeSettingsBakJson?: (rawJson: string) => Promise<void> | void;
}

export function buildDefaultCraftSettings(): CraftSettingsDocument {
  return {
    schema_version: CRAFT_SETTINGS_SCHEMA_VERSION,
    general_ui: {
      startupBehavior: 'restore_autosave',
      autoSaveDebounceMs: 350,
      uiDensity: 'comfortable',
      lastFullBackupIso: null,
    },
    flow_editorial: {
      defaultFlowMode: 'OMNI_FLASH_15S_720P',
      defaultNleSuite: 'adobe_premiere',
      defaultAspectRatio: '16:9',
      premiereTimebaseFps: 24,
      includeFlowAgentCollectionDirective: true,
    },
    ai_flags: {
      aiModelsEnabled: true,
      preferredGeminiModel: 'gemini-4-hydrogen',
    },
    pdf_memory: {
      pdfRenderScale: 1.5,
      sequentialLowMemoryPdfMode: true,
    },
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

/**
 * Section-isolated validator modeled on `craft-settings`:
 * An invalid field or corrupt sub-table inside one section resets ONLY that section
 * while preserving every valid sibling section untouched.
 */
export function validateAndRepairCraftSettings(rawCandidate: unknown): {
  settings: CraftSettingsDocument;
  repairedSections: CraftSettingsSectionKey[];
} {
  const defaults = buildDefaultCraftSettings();
  if (!isPlainObject(rawCandidate)) {
    return {
      settings: defaults,
      repairedSections: ['general_ui', 'flow_editorial', 'ai_flags', 'pdf_memory'],
    };
  }

  const repairedSections: CraftSettingsSectionKey[] = [];

  // 1. general_ui
  let generalUi = defaults.general_ui;
  const rawGen = rawCandidate.general_ui;
  if (
    isPlainObject(rawGen) &&
    (rawGen.startupBehavior === 'restore_autosave' ||
      rawGen.startupBehavior === 'always_gold_standard') &&
    (rawGen.autoSaveDebounceMs === 250 ||
      rawGen.autoSaveDebounceMs === 350 ||
      rawGen.autoSaveDebounceMs === 1000) &&
    (rawGen.uiDensity === 'comfortable' || rawGen.uiDensity === 'compact') &&
    (rawGen.lastFullBackupIso === null ||
      rawGen.lastFullBackupIso === undefined ||
      typeof rawGen.lastFullBackupIso === 'string')
  ) {
    generalUi = {
      startupBehavior: rawGen.startupBehavior,
      autoSaveDebounceMs: rawGen.autoSaveDebounceMs,
      uiDensity: rawGen.uiDensity,
      lastFullBackupIso:
        typeof rawGen.lastFullBackupIso === 'string' ? rawGen.lastFullBackupIso : null,
    };
  } else {
    repairedSections.push('general_ui');
  }

  // 2. flow_editorial
  let flowEditorial = defaults.flow_editorial;
  const rawFlow = rawCandidate.flow_editorial;
  const isNleValidOrOmitted =
    isPlainObject(rawFlow) &&
    (rawFlow.defaultNleSuite === undefined ||
      rawFlow.defaultNleSuite === 'adobe_premiere' ||
      rawFlow.defaultNleSuite === 'apple_fcpxml' ||
      rawFlow.defaultNleSuite === 'craft_otio');
  if (
    isPlainObject(rawFlow) &&
    (rawFlow.defaultFlowMode === 'OMNI_FLASH_15S_720P' ||
      rawFlow.defaultFlowMode === 'VEO_31_8S_EXTEND') &&
    isNleValidOrOmitted &&
    rawFlow.defaultAspectRatio === '16:9' &&
    rawFlow.premiereTimebaseFps === 24 &&
    (rawFlow.includeFlowAgentCollectionDirective === undefined ||
      typeof rawFlow.includeFlowAgentCollectionDirective === 'boolean')
  ) {
    flowEditorial = {
      defaultFlowMode: rawFlow.defaultFlowMode,
      defaultNleSuite:
        rawFlow.defaultNleSuite === 'apple_fcpxml' || rawFlow.defaultNleSuite === 'craft_otio'
          ? rawFlow.defaultNleSuite
          : 'adobe_premiere',
      defaultAspectRatio: '16:9',
      premiereTimebaseFps: 24,
      includeFlowAgentCollectionDirective:
        typeof rawFlow.includeFlowAgentCollectionDirective === 'boolean'
          ? rawFlow.includeFlowAgentCollectionDirective
          : true,
    };
  } else {
    repairedSections.push('flow_editorial');
  }

  // 3. ai_flags
  let aiFlags = defaults.ai_flags;
  const rawAi = rawCandidate.ai_flags;
  if (
    isPlainObject(rawAi) &&
    typeof rawAi.aiModelsEnabled === 'boolean' &&
    rawAi.preferredGeminiModel === 'gemini-4-hydrogen'
  ) {
    aiFlags = {
      aiModelsEnabled: rawAi.aiModelsEnabled,
      preferredGeminiModel: 'gemini-4-hydrogen',
    };
  } else {
    repairedSections.push('ai_flags');
  }

  // 4. pdf_memory
  let pdfMemory = defaults.pdf_memory;
  const rawPdf = rawCandidate.pdf_memory;
  if (
    isPlainObject(rawPdf) &&
    (rawPdf.pdfRenderScale === 1.5 || rawPdf.pdfRenderScale === 2.0) &&
    typeof rawPdf.sequentialLowMemoryPdfMode === 'boolean'
  ) {
    pdfMemory = {
      pdfRenderScale: rawPdf.pdfRenderScale,
      sequentialLowMemoryPdfMode: rawPdf.sequentialLowMemoryPdfMode,
    };
  } else {
    repairedSections.push('pdf_memory');
  }

  return {
    settings: {
      schema_version: CRAFT_SETTINGS_SCHEMA_VERSION,
      general_ui: generalUi,
      flow_editorial: flowEditorial,
      ai_flags: aiFlags,
      pdf_memory: pdfMemory,
    },
    repairedSections,
  };
}

export function detectPortableMode(searchOverride?: string): boolean {
  const globalObj =
    typeof globalThis !== 'undefined' ? (globalThis as unknown as Record<string, unknown>) : {};
  const nativeHost = globalObj.__CRAFT_WEB_HOST__ as NativeCraftHostGlobal | undefined;
  if (nativeHost && typeof nativeHost.portableMode === 'boolean') {
    return nativeHost.portableMode;
  }
  const desktopEnv = globalObj.__FLOW_STUDIO_DESKTOP_ENV__ as Record<string, unknown> | undefined;
  if (desktopEnv && desktopEnv.PORTABLE_MODE === true) {
    return true;
  }
  const search =
    searchOverride ?? (typeof window !== 'undefined' ? window.location.search : '');
  const params = new URLSearchParams(search);
  return params.get('portable') === '1' || params.get('portable') === 'true';
}

export function createMemoryCraftAtomicDriver(options?: {
  portableMode?: boolean;
  initialPrimary?: string | null;
  initialBak?: string | null;
}): CraftAtomicRawStoreDriver {
  let primary: string | null = options?.initialPrimary ?? null;
  let bak: string | null = options?.initialBak ?? null;
  const portable = Boolean(options?.portableMode);

  return {
    backendKind: 'memory',
    portableMode: portable,
    configPathHint: portable
      ? './flow-studio-data/config.toml (in-memory test)'
      : 'memory://craft_settings_v2',
    async readPrimary() {
      return primary;
    },
    async writePrimary(raw: string) {
      primary = raw;
    },
    async readBak() {
      return bak;
    },
    async writeBak(raw: string) {
      bak = raw;
    },
  };
}

function createIndexedDbCraftAtomicDriver(): CraftAtomicRawStoreDriver {
  const portable = detectPortableMode();

  const readKey = async (key: string): Promise<string | null> => {
    const db = await openStudioIndexedDb();
    try {
      return await new Promise<string | null>((resolve, reject) => {
        const tx = db.transaction(STUDIO_SETTINGS_OBJECT_STORE, 'readonly');
        const req = tx.objectStore(STUDIO_SETTINGS_OBJECT_STORE).get(key);
        req.onsuccess = () =>
          resolve(typeof req.result === 'string' ? req.result : null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  };

  const writeKey = async (key: string, value: string): Promise<void> => {
    const db = await openStudioIndexedDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STUDIO_SETTINGS_OBJECT_STORE, 'readwrite');
        tx.objectStore(STUDIO_SETTINGS_OBJECT_STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  };

  return {
    backendKind: 'indexeddb',
    portableMode: portable,
    configPathHint: portable
      ? './flow-studio-data/IndexedDB/craft_settings_v2'
      : 'IndexedDB://google_flow_film_studio_v2_2/studio_settings',
    readPrimary: () => readKey(CRAFT_SETTINGS_PRIMARY_KEY),
    writePrimary: (raw) => writeKey(CRAFT_SETTINGS_PRIMARY_KEY, raw),
    readBak: () => readKey(CRAFT_SETTINGS_BAK_KEY),
    writeBak: (raw) => writeKey(CRAFT_SETTINGS_BAK_KEY, raw),
  };
}

function tryGetNativeCraftHostDriver(): CraftAtomicRawStoreDriver | null {
  const globalObj =
    typeof globalThis !== 'undefined' ? (globalThis as unknown as Record<string, unknown>) : {};
  const host = globalObj.__CRAFT_WEB_HOST__ as NativeCraftHostGlobal | undefined;
  if (
    !host ||
    typeof host.readSettingsJson !== 'function' ||
    typeof host.writeSettingsJson !== 'function'
  ) {
    return null;
  }

  let fallbackBak: string | null = null;
  const portable = Boolean(host.portableMode ?? true);

  return {
    backendKind: 'native_craft_host',
    portableMode: portable,
    configPathHint:
      host.configPath ??
      (portable ? './flow-studio-data/config.toml' : 'AppData/GoogleFlowFilmStudio/config.toml'),
    async readPrimary() {
      return await host.readSettingsJson!();
    },
    async writePrimary(raw: string) {
      await host.writeSettingsJson!(raw);
    },
    async readBak() {
      if (typeof host.readSettingsBakJson === 'function') {
        return await host.readSettingsBakJson();
      }
      return fallbackBak;
    },
    async writeBak(raw: string) {
      if (typeof host.writeSettingsBakJson === 'function') {
        await host.writeSettingsBakJson(raw);
      } else {
        fallbackBak = raw;
      }
    },
  };
}

let cachedDefaultAtomicDriver: CraftAtomicRawStoreDriver | null = null;

export function getDefaultCraftAtomicDriver(): CraftAtomicRawStoreDriver {
  const nativeDriver = tryGetNativeCraftHostDriver();
  if (nativeDriver) return nativeDriver;

  if (!cachedDefaultAtomicDriver) {
    cachedDefaultAtomicDriver =
      typeof indexedDB !== 'undefined'
        ? createIndexedDbCraftAtomicDriver()
        : createMemoryCraftAtomicDriver();
  }
  return cachedDefaultAtomicDriver;
}

/**
 * Loads `CraftSettingsDocument` with `craft-atomic` double-buffered `.bak` recovery
 * and section-isolated validation (`CraftSettingsLoadReport`).
 */
export async function loadCraftSettingsWithReport(
  driver: CraftAtomicRawStoreDriver = getDefaultCraftAtomicDriver(),
): Promise<{
  settings: CraftSettingsDocument;
  report: CraftSettingsLoadReport;
}> {
  const primaryRaw = await driver.readPrimary();

  if (primaryRaw === null || primaryRaw.trim() === '') {
    const bakRaw = await driver.readBak();
    if (bakRaw && bakRaw.trim() !== '') {
      try {
        const parsedBak = parseJsonSafe<unknown>(bakRaw);
        const { settings, repairedSections } = validateAndRepairCraftSettings(parsedBak);
        await driver.writePrimary(JSON.stringify(settings, null, 2));
        return {
          settings,
          report: {
            status: 'recovered_from_bak',
            recoveredFromBak: true,
            repairedSections,
            portableMode: driver.portableMode,
            storageBackend: driver.backendKind,
            configPathHint: driver.configPathHint,
            message:
              'Primary settings file was missing; restored verified configuration from atomic .bak backup.',
          },
        };
      } catch {
        // Fall through to clean initialization
      }
    }

    const fresh = buildDefaultCraftSettings();
    return {
      settings: fresh,
      report: {
        status: 'default_initialized',
        recoveredFromBak: false,
        repairedSections: [],
        portableMode: driver.portableMode,
        storageBackend: driver.backendKind,
        configPathHint: driver.configPathHint,
        message: null,
      },
    };
  }

  // Attempt parsing primary payload
  try {
    const parsedPrimary = parseJsonSafe<unknown>(primaryRaw);
    const { settings, repairedSections } = validateAndRepairCraftSettings(parsedPrimary);
    if (repairedSections.length > 0) {
      await driver.writePrimary(JSON.stringify(settings, null, 2));
      return {
        settings,
        report: {
          status: 'section_repaired',
          recoveredFromBak: false,
          repairedSections,
          portableMode: driver.portableMode,
          storageBackend: driver.backendKind,
          configPathHint: driver.configPathHint,
          message: `Repaired damaged settings section(s) [${repairedSections.join(', ')}] while preserving all other sections.`,
        },
      };
    }

    return {
      settings,
      report: {
        status: 'clean',
        recoveredFromBak: false,
        repairedSections: [],
        portableMode: driver.portableMode,
        storageBackend: driver.backendKind,
        configPathHint: driver.configPathHint,
        message: null,
      },
    };
  } catch {
    // Primary JSON was corrupted — attempt atomic `.bak` recovery!
    const bakRaw = await driver.readBak();
    if (bakRaw && bakRaw.trim() !== '') {
      try {
        const parsedBak = parseJsonSafe<unknown>(bakRaw);
        const { settings, repairedSections } = validateAndRepairCraftSettings(parsedBak);
        await driver.writePrimary(JSON.stringify(settings, null, 2));
        return {
          settings,
          report: {
            status: 'recovered_from_bak',
            recoveredFromBak: true,
            repairedSections,
            portableMode: driver.portableMode,
            storageBackend: driver.backendKind,
            configPathHint: driver.configPathHint,
            message:
              'Damaged primary settings detected on startup; automatically recovered verified configuration from atomic .bak backup.',
          },
        };
      } catch {
        // Both primary and .bak corrupted
      }
    }

    const fallback = buildDefaultCraftSettings();
    await driver.writePrimary(JSON.stringify(fallback, null, 2));
    return {
      settings: fallback,
      report: {
        status: 'reset_after_double_corruption',
        recoveredFromBak: false,
        repairedSections: ['general_ui', 'flow_editorial', 'ai_flags', 'pdf_memory'],
        portableMode: driver.portableMode,
        storageBackend: driver.backendKind,
        configPathHint: driver.configPathHint,
        message:
          'Both primary and .bak settings were unreadable; reset Studio Settings to safe defaults.',
      },
    };
  }
}

/**
 * Atomically saves `CraftSettingsDocument`:
 * 1. Validates and normalizes sections,
 * 2. Rotates existing valid primary payload into `.bak` (`craft-atomic` double-buffer),
 * 3. Writes new primary payload and syncs legacy `StudioPreferences` for PDF slicer compatibility.
 */
export async function saveCraftSettingsAtomically(
  nextCandidate: CraftSettingsDocument,
  driver: CraftAtomicRawStoreDriver = getDefaultCraftAtomicDriver(),
): Promise<CraftSettingsDocument> {
  const { settings: validated } = validateAndRepairCraftSettings(nextCandidate);

  const currentPrimary = await driver.readPrimary();
  if (currentPrimary && currentPrimary.trim() !== '') {
    try {
      parseJsonSafe<unknown>(currentPrimary);
      await driver.writeBak(currentPrimary);
    } catch {
      // Never overwrite a good `.bak` with an unreadable primary
    }
  }

  const serialized = JSON.stringify(validated, null, 2);
  await driver.writePrimary(serialized);

  // Keep `studioSettingsStore` preferences in sync when running in IndexedDB
  if (driver.backendKind === 'indexeddb') {
    await saveStudioPreferences({
      pdfRenderScale: validated.pdf_memory.pdfRenderScale,
      sequentialLowMemoryPdfMode: validated.pdf_memory.sequentialLowMemoryPdfMode,
      lastFullBackupIso: validated.general_ui.lastFullBackupIso,
    });
  }

  return validated;
}

/**
 * Renders a human-readable `config.toml` snapshot matching `storytold/craft-libs` (`craft-settings`)
 * for inspection or portable desktop synchronization.
 */
export function serializeCraftSettingsToTomlPreview(doc: CraftSettingsDocument): string {
  return [
    `schema_version = ${doc.schema_version}`,
    '',
    '[general_ui]',
    `startup_behavior = "${doc.general_ui.startupBehavior}"`,
    `autosave_debounce_ms = ${doc.general_ui.autoSaveDebounceMs}`,
    `ui_density = "${doc.general_ui.uiDensity}"`,
    `last_full_backup_iso = "${doc.general_ui.lastFullBackupIso ?? ''}"`,
    '',
    '[flow_editorial]',
    `default_flow_mode = "${doc.flow_editorial.defaultFlowMode}"`,
    `default_nle_suite = "${doc.flow_editorial.defaultNleSuite}"`,
    `default_aspect_ratio = "${doc.flow_editorial.defaultAspectRatio}"`,
    `premiere_timebase_fps = ${doc.flow_editorial.premiereTimebaseFps}`,
    `include_flow_agent_collection_directive = ${doc.flow_editorial.includeFlowAgentCollectionDirective !== false}`,
    '',
    '[ai_flags]',
    `ai_models_enabled = ${doc.ai_flags.aiModelsEnabled}`,
    `preferred_gemini_model = "${doc.ai_flags.preferredGeminiModel}"`,
    '',
    '[pdf_memory]',
    `pdf_render_scale = ${doc.pdf_memory.pdfRenderScale.toFixed(1)}`,
    `sequential_low_memory_pdf_mode = ${doc.pdf_memory.sequentialLowMemoryPdfMode}`,
    '',
  ].join('\n');
}
