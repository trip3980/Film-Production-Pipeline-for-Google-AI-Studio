// SPDX-License-Identifier: Apache-2.0
import {
  type CraftCommandId,
  type ResolvedCraftCommand,
  resolveCraftCommands,
} from './craftKeymap';
import type { CraftSettingsLoadStatus } from './craftSettings';
import type { FlowGenerationMode } from '../lib/googleFlowCompiler';

/**
 * Mirrors `storytold/craft-libs` (`craft-web-api` & `craft-web-host`):
 * - Exposes `window.flowcraft` with `{ request, execute, commands, docInspect, uiInspect }`.
 * - Honors URL host flags:
 *   - `?host=parent` -> enables parent-window `postMessage` JSON-RPC bridge (`craft-web-host` iframe/webview parent mode),
 *   - `?chrome=none | notitlebar | nofiletab` -> strips outer chrome, top titlebar, or File Backstage tab for embedded hosts,
 *   - `?portable=1` -> marks portable app-data directory active.
 */

export type CraftChromeMode = 'full' | 'none' | 'notitlebar' | 'nofiletab';
export type CraftHostMode = 'standalone' | 'parent' | 'native_webview';

export interface CraftHostUrlFlags {
  hostMode: CraftHostMode;
  chromeMode: CraftChromeMode;
  portableFlag: boolean;
  hideTitleBar: boolean;
  hideMenuBar: boolean;
  hideFileTab: boolean;
}

export interface CraftDocInspectSnapshot {
  appId: 'google-flow-feature-film-studio';
  version: '2.2.0';
  projectId: string;
  projectTitle: string;
  isBuiltInGoldStandard: boolean;
  totalScenes: number;
  selectedSceneNumber: number;
  selectedSceneCode: string;
  selectedSceneSlugline: string;
  selectedSceneCuts: number;
  totalFilmCuts: number;
  flowMode: FlowGenerationMode;
  customBubblePresetsCount?: number;
  activeSceneSafety?: {
    isDisciplined: boolean;
    violationCount: number;
    blockerCount: number;
  };
}

export interface CraftUiInspectSnapshot {
  chromeMode: CraftChromeMode;
  hostMode: CraftHostMode;
  portableMode: boolean;
  backstageOpen: boolean;
  actionsPaletteOpen: boolean;
  activeModal:
    | 'none'
    | 'backstage'
    | 'actions_palette'
    | 'history_drawer'
    | 'settings'
    | 'help'
    | 'new_project'
    | 'commit_script'
    | 'save_slots'
    | 'add_shot'
    | 'ref_sheet_prompt'
    | 'fountain_scene'
    | 'stress_test_audit'
    | 'flow_workspace_setup';
  settingsLoadStatus: CraftSettingsLoadStatus;
}

export interface CraftExecuteResult {
  ok: boolean;
  commandId: string;
  executedAtIso: string;
  error?: string;
}

export interface FlowCraftWebApi {
  request: (method: string, params?: Record<string, unknown>) => Promise<unknown>;
  execute: (commandId: CraftCommandId | string, args?: Record<string, unknown>) => Promise<CraftExecuteResult>;
  commands: () => ResolvedCraftCommand[];
  docInspect: () => CraftDocInspectSnapshot;
  uiInspect: () => CraftUiInspectSnapshot;
}

declare global {
  interface Window {
    flowcraft?: FlowCraftWebApi;
    flowStudio?: FlowCraftWebApi;
  }
}

export function parseCraftHostUrlFlags(
  searchOverride?: string,
  hasNativeWebviewBridge?: boolean,
): CraftHostUrlFlags {
  const globalObj =
    typeof globalThis !== 'undefined' ? (globalThis as unknown as Record<string, unknown>) : {};
  const isNative =
    hasNativeWebviewBridge ?? Boolean(globalObj.__CRAFT_WEB_HOST__ || globalObj.__TAURI_INTERNALS__);

  const rawSearch =
    searchOverride ?? (typeof window !== 'undefined' ? window.location.search : '');
  const params = new URLSearchParams(rawSearch);

  const hostParam = (params.get('host') ?? '').trim().toLowerCase();
  const chromeParam = (params.get('chrome') ?? '').trim().toLowerCase();
  const portableParam = (params.get('portable') ?? '').trim().toLowerCase();

  const hostMode: CraftHostMode =
    hostParam === 'parent'
      ? 'parent'
      : isNative
        ? 'native_webview'
        : 'standalone';

  let chromeMode: CraftChromeMode = 'full';
  if (chromeParam === 'none') chromeMode = 'none';
  else if (chromeParam === 'notitlebar') chromeMode = 'notitlebar';
  else if (chromeParam === 'nofiletab') chromeMode = 'nofiletab';

  return {
    hostMode,
    chromeMode,
    portableFlag: portableParam === '1' || portableParam === 'true',
    hideTitleBar: chromeMode === 'none' || chromeMode === 'notitlebar',
    hideMenuBar: chromeMode === 'none',
    hideFileTab: chromeMode === 'none' || chromeMode === 'nofiletab',
  };
}

export interface CraftWebBridgeBindings {
  hostFlags: CraftHostUrlFlags;
  onExecuteCommand: (commandId: CraftCommandId, args?: Record<string, unknown>) => void | Promise<void>;
  getDocInspect: () => CraftDocInspectSnapshot;
  getUiInspect: () => CraftUiInspectSnapshot;
  getHistoryInspect?: () => unknown;
  onPrepareQuit?: () => Promise<void> | void;
}

/**
 * Creates a `FlowCraftWebApi` object compatible with `storytold/craft-libs` (`craft-web-api`).
 */
export function createFlowCraftWebApi(bindings: CraftWebBridgeBindings): FlowCraftWebApi {
  const isNative = bindings.hostFlags.hostMode === 'native_webview';

  const commands = (): ResolvedCraftCommand[] =>
    resolveCraftCommands({ isNativeDesktopHost: isNative });

  const execute = async (
    commandId: CraftCommandId | string,
    args?: Record<string, unknown>,
  ): Promise<CraftExecuteResult> => {
    const catalog = commands();
    const matched = catalog.find((c) => c.id === commandId);
    if (!matched) {
      return {
        ok: false,
        commandId: String(commandId),
        executedAtIso: new Date().toISOString(),
        error: `Unknown craft-keymap command '${String(commandId)}'.`,
      };
    }

    try {
      await bindings.onExecuteCommand(matched.id, args);
      return {
        ok: true,
        commandId: matched.id,
        executedAtIso: new Date().toISOString(),
      };
    } catch (err) {
      return {
        ok: false,
        commandId: matched.id,
        executedAtIso: new Date().toISOString(),
        error: err instanceof Error ? err.message : 'Command execution failed.',
      };
    }
  };

  const request = async (
    method: string,
    params?: Record<string, unknown>,
  ): Promise<unknown> => {
    switch (method) {
      case 'app.ping':
        return {
          pong: true,
          appId: 'google-flow-feature-film-studio',
          version: '2.2.0',
          hostMode: bindings.hostFlags.hostMode,
          chromeMode: bindings.hostFlags.chromeMode,
        };
      case 'commands.list':
        return commands();
      case 'commands.execute': {
        const cmdId = typeof params?.commandId === 'string' ? params.commandId : '';
        const cmdArgs =
          params?.args && typeof params.args === 'object'
            ? (params.args as Record<string, unknown>)
            : undefined;
        return await execute(cmdId, cmdArgs);
      }
      case 'doc.inspect':
        return bindings.getDocInspect();
      case 'ui.inspect':
        return bindings.getUiInspect();
      case 'history.inspect':
        return bindings.getHistoryInspect ? bindings.getHistoryInspect() : { entries: [], cursorIndex: 0 };
      case 'quit.prepare':
        // `craft-quit` clean shutdown hook: flushes IndexedDB auto-save, history journal & session guard
        if (bindings.onPrepareQuit) {
          await bindings.onPrepareQuit();
        }
        return { canQuitImmediately: true, unsavedGuardFlushed: true };
      default:
        throw new Error(`Unsupported craft-web-api request method '${method}'.`);
    }
  };

  return {
    request,
    execute,
    commands,
    docInspect: () => bindings.getDocInspect(),
    uiInspect: () => bindings.getUiInspect(),
  };
}

let lastVerifiedParentOrigin: string | null = null;

function resolveParentTargetOrigin(explicitOrigin?: string): string | null {
  if (explicitOrigin && explicitOrigin !== 'null') {
    lastVerifiedParentOrigin = explicitOrigin;
    return explicitOrigin;
  }
  if (lastVerifiedParentOrigin) {
    return lastVerifiedParentOrigin;
  }
  if (typeof document !== 'undefined' && document.referrer) {
    try {
      const refOrigin = new URL(document.referrer).origin;
      if (refOrigin && refOrigin !== 'null') {
        lastVerifiedParentOrigin = refOrigin;
        return refOrigin;
      }
    } catch {
      // Ignore malformed referrer URLs
    }
  }
  return null;
}

/**
 * Attaches `window.flowcraft` and optional `?host=parent` `postMessage` listener,
 * returning an unmount cleanup function.
 */
export function mountFlowCraftWebApiOnWindow(bindings: CraftWebBridgeBindings): () => void {
  const api = createFlowCraftWebApi(bindings);
  if (typeof window === 'undefined') {
    return () => {};
  }

  window.flowcraft = api;
  window.flowStudio = api;

  const onParentMessage = (event: MessageEvent) => {
    if (bindings.hostFlags.hostMode !== 'parent') return;
    if (event.source !== window.parent) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data || data.namespace !== 'craft-web-api' || typeof data.method !== 'string') {
      return;
    }

    const replyOrigin = resolveParentTargetOrigin(event.origin) ?? '*';
    const requestId = data.id ?? null;
    const params =
      data.params && typeof data.params === 'object'
        ? (data.params as Record<string, unknown>)
        : undefined;

    void api
      .request(data.method, params)
      .then((result) => {
        window.parent.postMessage(
          {
            jsonrpc: '2.0',
            namespace: 'craft-web-api',
            id: requestId,
            result,
          },
          replyOrigin,
        );
      })
      .catch((err) => {
        window.parent.postMessage(
          {
            jsonrpc: '2.0',
            namespace: 'craft-web-api',
            id: requestId,
            error: {
              message: err instanceof Error ? err.message : 'craft-web-api error',
            },
          },
          replyOrigin,
        );
      });
  };

  if (bindings.hostFlags.hostMode === 'parent') {
    window.addEventListener('message', onParentMessage);
  }

  return () => {
    if (bindings.hostFlags.hostMode === 'parent') {
      window.removeEventListener('message', onParentMessage);
    }
    if (window.flowcraft === api) {
      delete window.flowcraft;
    }
    if (window.flowStudio === api) {
      delete window.flowStudio;
    }
  };
}

/**
 * Emits a `craft-web-host` outbound `postMessage` notification when running inside
 * `?host=parent` iframe mode so parent host apps can mirror or intercept saved exports.
 */
export function notifyParentHostSave(
  hostFlags: CraftHostUrlFlags,
  payload: { filename: string; mimeType: string; byteLength: number },
): void {
  if (hostFlags.hostMode !== 'parent' || typeof window === 'undefined' || window.parent === window) {
    return;
  }
  const targetOrigin = resolveParentTargetOrigin();
  if (!targetOrigin) {
    return;
  }
  window.parent.postMessage(
    {
      jsonrpc: '2.0',
      namespace: 'craft-web-api',
      method: 'host.exportSaved',
      params: payload,
    },
    targetOrigin,
  );
}
