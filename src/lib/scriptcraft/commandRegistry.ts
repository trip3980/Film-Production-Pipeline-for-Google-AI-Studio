// SPDX-License-Identifier: Apache-2.0
/**
 * ScriptCraft Command Dispatch Layer (`scriptcraft-engine` `CommandSpec` discipline).
 * Deterministic command specifications (`id`, `label`, `enabled`, `run`) operating on
 * application state with zero AI calls and zero React/UI imports.
 */

export type ScriptCraftCommandId =
  | 'scene.openScriptPreview'
  | 'scene.closeScriptPreview'
  | 'plates.linkFolder'
  | 'plates.assignSlot'
  | 'plates.swapPropSlots'
  | 'shot.copy'
  | 'shot.insertPropCutaway'
  | 'shot.resetLinks';

export interface ScriptCraftCommandContext<TArgs = Record<string, unknown>> {
  sceneNumber?: number;
  shotId?: string;
  slotNumber?: 1 | 2 | 3;
  args?: TArgs;
}

export interface ScriptCraftCommandSpec<TArgs = Record<string, unknown>> {
  id: ScriptCraftCommandId;
  label: string;
  enabled: (ctx: ScriptCraftCommandContext<TArgs>) => boolean;
  run: (ctx: ScriptCraftCommandContext<TArgs>) => void | Promise<void>;
}

export interface ScriptCraftCommandHandlers {
  onOpenScriptPreview: (sceneNumber: number) => void;
  onCloseScriptPreview: () => void;
  onLinkPlatesFolder: () => void;
  onAssignPlateSlot?: (ctx: ScriptCraftCommandContext) => void;
  onSwapPropSlots?: (ctx: ScriptCraftCommandContext) => void;
  onCopyShot?: (shotId: string) => void | Promise<void>;
  onInsertPropCutaway?: (ctx: ScriptCraftCommandContext) => void;
  onResetShotLinks?: (shotId: string) => void;
}

export function createScriptCraftCommandSpecs(
  handlers: ScriptCraftCommandHandlers,
): Record<ScriptCraftCommandId, ScriptCraftCommandSpec> {
  return {
    'scene.openScriptPreview': {
      id: 'scene.openScriptPreview',
      label: 'Open Single-Scene Script Preview',
      enabled: (ctx) => typeof ctx.sceneNumber === 'number' && ctx.sceneNumber >= 1,
      run: (ctx) => {
        if (typeof ctx.sceneNumber === 'number' && ctx.sceneNumber >= 1) {
          handlers.onOpenScriptPreview(ctx.sceneNumber);
        }
      },
    },
    'scene.closeScriptPreview': {
      id: 'scene.closeScriptPreview',
      label: 'Close Script Preview',
      enabled: () => true,
      run: () => {
        handlers.onCloseScriptPreview();
      },
    },
    'plates.linkFolder': {
      id: 'plates.linkFolder',
      label: 'Link Reference Plates Folder',
      enabled: () => true,
      run: () => {
        handlers.onLinkPlatesFolder();
      },
    },
    'plates.assignSlot': {
      id: 'plates.assignSlot',
      label: 'Assign Plate to Slot',
      enabled: (ctx) => Boolean(ctx.shotId && ctx.slotNumber && handlers.onAssignPlateSlot),
      run: (ctx) => {
        handlers.onAssignPlateSlot?.(ctx);
      },
    },
    'plates.swapPropSlots': {
      id: 'plates.swapPropSlots',
      label: 'Swap Prop Slots',
      enabled: (ctx) => Boolean(ctx.shotId && handlers.onSwapPropSlots),
      run: (ctx) => {
        handlers.onSwapPropSlots?.(ctx);
      },
    },
    'shot.copy': {
      id: 'shot.copy',
      label: 'Copy Shot Prompt',
      enabled: (ctx) => Boolean(ctx.shotId && handlers.onCopyShot),
      run: (ctx) => {
        if (ctx.shotId) {
          return handlers.onCopyShot?.(ctx.shotId);
        }
      },
    },
    'shot.insertPropCutaway': {
      id: 'shot.insertPropCutaway',
      label: 'Insert 4s Close-Up Prop Cutaway',
      enabled: (ctx) => Boolean(ctx.shotId && handlers.onInsertPropCutaway),
      run: (ctx) => {
        handlers.onInsertPropCutaway?.(ctx);
      },
    },
    'shot.resetLinks': {
      id: 'shot.resetLinks',
      label: 'Reset Shot Links',
      enabled: (ctx) => Boolean(ctx.shotId && handlers.onResetShotLinks),
      run: (ctx) => {
        if (ctx.shotId) {
          handlers.onResetShotLinks?.(ctx.shotId);
        }
      },
    },
  };
}

export async function dispatchScriptCraftCommand(
  registry: Record<ScriptCraftCommandId, ScriptCraftCommandSpec>,
  commandId: ScriptCraftCommandId,
  ctx: ScriptCraftCommandContext = {},
): Promise<boolean> {
  const spec = registry[commandId];
  if (!spec || !spec.enabled(ctx)) return false;
  await spec.run(ctx);
  return true;
}
