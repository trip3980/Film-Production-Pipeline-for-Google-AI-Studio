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
  | 'plates.stageActiveScene'
  | 'shot.copy'
  | 'shot.insertPropCutaway'
  | 'shot.resetLinks'
  | 'editorial.openFacingPage'
  | 'editorial.exportInterchange'
  | 'project.mountStudioRoot'
  | 'media.stageCircledTranscodeBatch'
  | 'media.autoRelinkMezzanine'
  | 'media.purgeTranscodeQueue'
  | 'stage.openWorkspace'
  | 'stage.openEnvironmentTriage'
  | 'stage.openMasteringDrawer';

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
  onOpenFacingPage?: (ctx: ScriptCraftCommandContext) => void;
  onExportInterchange?: (
    ctx: ScriptCraftCommandContext<{
      format?: 'all' | 'xmeml' | 'otio' | 'ale' | 'edl' | 'lined_txt';
      scope?: 'scene' | 'project';
    }>,
  ) => void | Promise<void>;
  onMountStudioRoot?: (ctx: ScriptCraftCommandContext) => void | Promise<void>;
  onStageCircledTranscodeBatch?: (
    ctx: ScriptCraftCommandContext<{ scope?: 'scene' | 'project' }>,
  ) => void | Promise<void>;
  onAutoRelinkMezzanine?: (ctx: ScriptCraftCommandContext) => void | Promise<void>;
  onPurgeTranscodeQueue?: (
    ctx: ScriptCraftCommandContext<{ onlyCompleted?: boolean }>,
  ) => void | Promise<void>;
  onStageActiveScenePlates?: (ctx: ScriptCraftCommandContext) => void | Promise<void>;
  onOpenStageWorkspace?: (ctx: ScriptCraftCommandContext) => void;
  onOpenEnvironmentTriage?: (ctx: ScriptCraftCommandContext) => void;
  onOpenStageMasteringDrawer?: (ctx: ScriptCraftCommandContext) => void;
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
    'editorial.openFacingPage': {
      id: 'editorial.openFacingPage',
      label: 'Open Script Supervisor Facing Page',
      enabled: () => Boolean(handlers.onOpenFacingPage),
      run: (ctx) => {
        handlers.onOpenFacingPage?.(ctx);
      },
    },
    'editorial.exportInterchange': {
      id: 'editorial.exportInterchange',
      label: 'Export Editorial Interchange',
      enabled: () => Boolean(handlers.onExportInterchange),
      run: (ctx) => {
        return handlers.onExportInterchange?.(ctx);
      },
    },
    'plates.stageActiveScene': {
      id: 'plates.stageActiveScene',
      label: 'Stage Active Scene Plates to 07_FLOW_STAGE',
      enabled: () => Boolean(handlers.onStageActiveScenePlates),
      run: (ctx) => {
        return handlers.onStageActiveScenePlates?.(ctx);
      },
    },
    'project.mountStudioRoot': {
      id: 'project.mountStudioRoot',
      label: 'Mount Studio Root Directory',
      enabled: () => Boolean(handlers.onMountStudioRoot),
      run: (ctx) => {
        return handlers.onMountStudioRoot?.(ctx);
      },
    },
    'media.stageCircledTranscodeBatch': {
      id: 'media.stageCircledTranscodeBatch',
      label: 'Stage Circled Takes to 04_TRANSCODE_QUEUE',
      enabled: () => Boolean(handlers.onStageCircledTranscodeBatch),
      run: (ctx) => {
        return handlers.onStageCircledTranscodeBatch?.(ctx);
      },
    },
    'media.autoRelinkMezzanine': {
      id: 'media.autoRelinkMezzanine',
      label: 'Auto-Relink 05_EDITORIAL_MEZZANINE',
      enabled: () => Boolean(handlers.onAutoRelinkMezzanine),
      run: (ctx) => {
        return handlers.onAutoRelinkMezzanine?.(ctx);
      },
    },
    'media.purgeTranscodeQueue': {
      id: 'media.purgeTranscodeQueue',
      label: 'Purge 04_TRANSCODE_QUEUE',
      enabled: () => Boolean(handlers.onPurgeTranscodeQueue),
      run: (ctx) => {
        return handlers.onPurgeTranscodeQueue?.(ctx);
      },
    },
    'stage.openWorkspace': {
      id: 'stage.openWorkspace',
      label: 'Open 3D Storyboard & Blueprint Stage',
      enabled: () => Boolean(handlers.onOpenStageWorkspace),
      run: (ctx) => {
        handlers.onOpenStageWorkspace?.(ctx);
      },
    },
    'stage.openEnvironmentTriage': {
      id: 'stage.openEnvironmentTriage',
      label: 'Open Ghibli & Urban Environment Cluster Triage',
      enabled: () => Boolean(handlers.onOpenEnvironmentTriage),
      run: (ctx) => {
        handlers.onOpenEnvironmentTriage?.(ctx);
      },
    },
    'stage.openMasteringDrawer': {
      id: 'stage.openMasteringDrawer',
      label: 'Open Stage-to-4K Mastering & Frame-Bake .zip Drawer',
      enabled: () => Boolean(handlers.onOpenStageMasteringDrawer),
      run: (ctx) => {
        handlers.onOpenStageMasteringDrawer?.(ctx);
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
