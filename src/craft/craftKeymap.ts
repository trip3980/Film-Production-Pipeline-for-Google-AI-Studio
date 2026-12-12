// SPDX-License-Identifier: Apache-2.0
/**
 * Platform-neutral command & chord catalog modeled on `storytold/craft-libs` (`craft-keymap`).
 * - Uses dotted command identifiers (`file.backstage`, `edit.undo`, `edit.redo`, `edit.history`, `scene.copyCombinedPrompt`, ...).
 * - Filters out browser-reserved chords (`Ctrl/Cmd+W`, `Ctrl/Cmd+N`, `Ctrl/Cmd+T`, `Ctrl/Cmd+Q`, `Ctrl/Cmd+R`)
 *   when running inside a web browser so shortcuts never clash with tab/window controls.
 */

export type CraftCommandCategory =
  | 'File'
  | 'Edit'
  | 'Scene'
  | 'Ingredients'
  | 'Export'
  | 'View'
  | 'Help';

export type CraftCommandId =
  | 'file.backstage'
  | 'file.newProject'
  | 'file.commitScript'
  | 'file.importFountainScene'
  | 'file.saveSlots'
  | 'file.importPack'
  | 'file.exportBackup'
  | 'file.exportPremiereXml'
  | 'file.exportMasterAssemblyXml'
  | 'export.adobeXml'
  | 'export.adobeMasterXml'
  | 'export.appleFcpxml'
  | 'export.appleMasterFcpxml'
  | 'export.craftOtio'
  | 'export.craftMasterOtio'
  | 'export.edl'
  | 'export.ale'
  | 'export.allBundle'
  | 'editorial.openFacingPage'
  | 'editorial.exportInterchange'
  | 'edit.undo'
  | 'edit.redo'
  | 'edit.history'
  | 'edit.resetSceneOverrides'
  | 'scene.prev'
  | 'scene.next'
  | 'scene.search'
  | 'scene.copyCombinedPrompt'
  | 'scene.copyFlowPacket'
  | 'scene.copyFlowBatch'
  | 'scene.copyAllBlender'
  | 'scene.copyBlenderPacket'
  | 'scene.downloadBlenderPy'
  | 'scene.addShot'
  | 'scene.exportMarkdown'
  | 'scene.exportJson'
  | 'shot.toggleVoMode'
  | 'flow.openWorkspaceSetup'
  | 'ingredients.upload'
  | 'ingredients.charPromptCode'
  | 'ingredients.scenePromptCode'
  | 'view.toggleSidebar'
  | 'view.collapseRailToIcons'
  | 'view.toggleOmniVeo'
  | 'view.toggleRemainingShots'
  | 'view.toggleCompactRendered'
  | 'app.stressTestAudit'
  | 'app.actionsPalette'
  | 'app.settings'
  | 'app.downloadsUpdates'
  | 'app.help'
  | 'app.helpShortcuts'
  | 'app.helpStorage'
  | 'app.helpAbout'
  | 'stage.openWorkspace'
  | 'stage.openEnvironmentTriage'
  | 'stage.openMasteringDrawer'
  | 'stage.turnaround8View'
  | 'stage.clayToPaintedPlate'
  | 'stage.exportSceneFrameBakeZip'
  | 'stage.importApprovedSceneFramesZip'
  | 'stage.linkTwoShotTransitionBridge'
  | 'stage.lockShotWithLayoutGuide'
  | 'stage.planDialogueStem'
  | 'stage.masterTrue4kMezzanine';

export interface CraftChordSpec {
  /** Normalized chord key: e.g. `Mod+K`, `Mod+,`, `Mod+Z`, `Mod+Shift+Z`, `F1`, `[`, `]`, `/`, `Alt+Shift+C` */
  chord: string;
  /** Optional desktop-only chord (active only inside native `craft-web-host` WebView) */
  nativeDesktopOnlyChord?: string;
}

export interface CraftCommandDefinition {
  id: CraftCommandId;
  category: CraftCommandCategory;
  title: string;
  description: string;
  chordSpec?: CraftChordSpec;
  keywords: readonly string[];
}

/**
 * Browser-reserved `Mod+<Key>` combinations that `craft-keymap` strips in web mode
 * so web apps never fight browser window/tab management.
 */
export const FORBIDDEN_WEB_MOD_KEYS = new Set<string>(['W', 'N', 'T', 'Q', 'R']);

export function isWebSafeChord(chord: string): boolean {
  const trimmed = chord.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  const m = /^(?:MOD|CTRL|CMD|META)\+([A-Z])$/.exec(upper);
  if (m && FORBIDDEN_WEB_MOD_KEYS.has(m[1])) {
    return false;
  }
  return true;
}

export function detectMacPlatform(userAgentOverride?: string): boolean {
  const ua =
    userAgentOverride ??
    (typeof navigator !== 'undefined' ? `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}` : '');
  return /Mac|iPhone|iPad|iPod/i.test(ua);
}

/**
 * Formats a normalized `craft-keymap` chord (`Mod+K`, `Mod+,`, `Mod+Shift+Z`, `Alt+Shift+C`) for display.
 */
export function formatCraftChordForDisplay(
  chord: string | null | undefined,
  options?: { isMac?: boolean },
): string {
  if (!chord) return '';
  const isMac = options?.isMac ?? detectMacPlatform();
  const parts = chord.split('+').map((p) => p.trim()).filter(Boolean);

  if (isMac) {
    return parts
      .map((part) => {
        const lower = part.toLowerCase();
        if (lower === 'mod' || lower === 'cmd' || lower === 'meta') return '⌘';
        if (lower === 'alt' || lower === 'option') return '⌥';
        if (lower === 'shift') return '⇧';
        if (lower === 'ctrl') return '⌃';
        return part.toUpperCase();
      })
      .join('');
  }

  return parts
    .map((part) => {
      const lower = part.toLowerCase();
      if (lower === 'mod' || lower === 'ctrl') return 'Ctrl';
      if (lower === 'alt') return 'Alt';
      if (lower === 'shift') return 'Shift';
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .join('+');
}

export const CRAFT_COMMAND_CATALOG: readonly CraftCommandDefinition[] = [
  {
    id: 'file.backstage',
    category: 'File',
    title: 'Open File Backstage (Home / Recent / Open)',
    description: 'Open Craft Backstage to switch projects, import packs, download OS builds, or export backups.',
    chordSpec: { chord: 'Alt+B' },
    keywords: ['backstage', 'home', 'recent', 'open', 'projects', 'file'],
  },
  {
    id: 'file.newProject',
    category: 'File',
    title: 'New Film Project (.fountain / .txt)',
    description: 'Onboard a new feature or short screenplay into a multi-scene ProjectPack.',
    chordSpec: { chord: 'Alt+N', nativeDesktopOnlyChord: 'Mod+N' },
    keywords: ['new', 'project', 'onboard', 'fountain', 'script'],
  },
  {
    id: 'file.commitScript',
    category: 'File',
    title: 'Update Script (Git-Diff LCS Commit)',
    description: 'Commit a revised screenplay draft while preserving unchanged custom scene cuts and checkmarks.',
    chordSpec: { chord: 'Alt+U' },
    keywords: ['git', 'diff', 'commit', 'update', 'revision', 'rewrite'],
  },
  {
    id: 'file.importFountainScene',
    category: 'File',
    title: 'Override Active Scene Beats (.fountain)',
    description: 'Paste or upload scene-level Fountain dialogue and action beats for the active scene.',
    keywords: ['fountain', 'scene', 'beats', 'dialogue'],
  },
  {
    id: 'file.saveSlots',
    category: 'File',
    title: 'Save / Load Slots…',
    description: 'Manage Auto-Save and named IndexedDB workspace checkpoint slots.',
    chordSpec: { chord: 'Mod+S' },
    keywords: ['save', 'load', 'slot', 'checkpoint', 'indexeddb'],
  },
  {
    id: 'file.importPack',
    category: 'File',
    title: 'Import Project Pack…',
    description: 'Import a portable .json Project Pack or Full Studio Backup into the workspace.',
    keywords: ['import', 'project', 'pack', 'json', 'restore', 'open'],
  },
  {
    id: 'file.exportBackup',
    category: 'File',
    title: 'Export Studio Backup…',
    description: 'Download all projects, custom scene cuts, and Save Slots in one portable JSON file.',
    keywords: ['backup', 'export', 'json', 'portable', 'restore'],
  },
  {
    id: 'file.exportPremiereXml',
    category: 'File',
    title: 'Download Scene Premiere 24fps XML',
    description: 'Export pre-trimmed XMEML v4 24.000fps offline edit sequence for the active scene.',
    chordSpec: { chord: 'Alt+E' },
    keywords: ['premiere', 'xml', '24fps', 'dailies', 'xmeml'],
  },
  {
    id: 'file.exportMasterAssemblyXml',
    category: 'File',
    title: 'Download Full Film Master Assembly XML',
    description: 'Export the full multi-scene 3840x2160 24fps Premiere Pro master assembly XML.',
    keywords: ['master', 'assembly', 'premiere', 'xml', '4k', 'prores'],
  },
  {
    id: 'edit.undo',
    category: 'Edit',
    title: 'Undo Last Studio Edit',
    description: 'Step backward to the previous edit or auto-save history checkpoint.',
    chordSpec: { chord: 'Mod+Z' },
    keywords: ['undo', 'revert', 'back', 'history', 'step'],
  },
  {
    id: 'edit.redo',
    category: 'Edit',
    title: 'Redo Studio Edit',
    description: 'Step forward to the next edit in the history timeline.',
    chordSpec: { chord: 'Mod+Shift+Z' },
    keywords: ['redo', 'forward', 'history', 'step'],
  },
  {
    id: 'edit.history',
    category: 'Edit',
    title: 'Auto-Save & Undo History Panel',
    description: 'Open the Photoshop-style Auto-Save & Undo/Redo timeline to jump to any prior state.',
    chordSpec: { chord: 'Alt+H' },
    keywords: ['history', 'autosave', 'timeline', 'undo', 'redo', 'recovery', 'photoshop'],
  },
  {
    id: 'edit.resetSceneOverrides',
    category: 'Edit',
    title: 'Reset Active Scene Custom Edits',
    description: 'Restore the active scene back to its deterministic 12-Trigger theatrical shot list.',
    keywords: ['reset', 'revert', 'overrides', 'cuts'],
  },
  {
    id: 'scene.prev',
    category: 'Scene',
    title: 'Previous Scene',
    description: 'Step backward to the preceding screenplay scene.',
    chordSpec: { chord: '[' },
    keywords: ['previous', 'back', 'scene', 'navigate'],
  },
  {
    id: 'scene.next',
    category: 'Scene',
    title: 'Next Scene',
    description: 'Advance to the next chronological screenplay scene.',
    chordSpec: { chord: ']' },
    keywords: ['next', 'forward', 'scene', 'navigate'],
  },
  {
    id: 'scene.search',
    category: 'Scene',
    title: 'Focus Scene & @Handle Search',
    description: 'Jump focus into the left Scene Navigator search field.',
    chordSpec: { chord: '/' },
    keywords: ['find', 'search', 'filter', 'slugline', 'handle'],
  },
  {
    id: 'scene.copyCombinedPrompt',
    category: 'Scene',
    title: 'Copy Entire Scene as One Prompt',
    description: 'Copy the deduplicated One-Per-Scene Master Continuity Lock + Lean Shot Deltas packet to clipboard.',
    chordSpec: { chord: 'Alt+Shift+C' },
    keywords: ['copy', 'combined', 'whole', 'scene', 'prompt', 'flow'],
  },
  {
    id: 'scene.copyFlowPacket',
    category: 'Scene',
    title: 'Copy Scene Flow Packet (Master + Lean Deltas)',
    description: 'Copy the deduplicated Google Flow Agent Master + Lean Shot Deltas packet for the active scene.',
    keywords: ['copy', 'flow', 'packet', 'master', 'deltas', 'collection'],
  },
  {
    id: 'scene.copyFlowBatch',
    category: 'Scene',
    title: 'Copy 6-Shot Flow Continuity Batch',
    description: 'Copy a 6-shot Google Flow continuity batch (Batch 1 or args.batchIndex) with Auto-Collection rename step.',
    keywords: ['copy', 'flow', 'batch', '6-shot', 'continuity'],
  },
  {
    id: 'scene.copyAllBlender',
    category: 'Scene',
    title: 'Copy All Scene Blender + Higgsfield Prompts',
    description: 'Copy all Blender greybox & Higgsfield 3D Previz prompts for the active scene.',
    keywords: ['copy', 'blender', 'higgsfield', '3d', 'previz', 'scene'],
  },
  {
    id: 'scene.copyBlenderPacket',
    category: 'Scene',
    title: 'Copy Scene Blender + Higgsfield 3D Packet',
    description: 'Copy deduplicated Master 3D Room Shell + Lean 24fps Rig & Higgsfield Camera Deltas.',
    keywords: ['copy', 'blender', 'packet', 'higgsfield', '3d', 'deltas'],
  },
  {
    id: 'scene.downloadBlenderPy',
    category: 'Scene',
    title: 'Download Scene Blender Blockout (.py)',
    description: 'Download 24.000 fps Blender greybox Python script (room, props, mannequins & cameras).',
    keywords: ['download', 'blender', 'python', 'py', 'blockout', 'greybox', '24fps'],
  },
  {
    id: 'scene.addShot',
    category: 'Scene',
    title: 'Add Custom Shot / Prompt to Scene',
    description: 'Append a guided @Ingredient shot or verbatim custom Flow prompt to the active scene.',
    chordSpec: { chord: 'Alt+A' },
    keywords: ['add', 'shot', 'custom', 'prompt', 'insert', 'append'],
  },
  {
    id: 'scene.exportMarkdown',
    category: 'Scene',
    title: 'Optional: Export Shot-List Binder (.md)',
    description:
      'Optional readable Markdown binder of this scene’s shots, @Ingredients, and prompts for printing, Docs, or Notion.',
    keywords: ['markdown', 'md', 'binder', 'deck', 'export', 'print', 'docs'],
  },
  {
    id: 'scene.exportJson',
    category: 'Scene',
    title: 'Optional: Export Scene Data (.json)',
    description:
      'Optional structured JSON data for this scene (for spreadsheets/scripts; use File → Export Full Studio Backup to back up all projects).',
    keywords: ['json', 'data', 'package', 'export', 'scene', 'spreadsheet'],
  },
  {
    id: 'shot.toggleVoMode',
    category: 'Scene',
    title: 'Toggle Voiceover Mode (NLE Track / Scratch Flow V.O.)',
    description: 'Switch between NLE V.O. Track (Silent Onscreen Lips) and Speak Scratch V.O. in Google Flow.',
    keywords: ['voiceover', 'vo', 'toggle', 'nle', 'scratch', 'lips'],
  },
  {
    id: 'flow.openWorkspaceSetup',
    category: 'Ingredients',
    title: 'Google Flow Workspace Setup (Memory, Voice Lock & Tools)…',
    description: 'Open 4-tab Google Flow Agent Memory, Characters Shared Voice Lock, Library @Filenames / Auto-Collections, and Custom Tool Builder.',
    chordSpec: { chord: 'Alt+G' },
    keywords: ['google', 'flow', 'workspace', 'setup', 'memory', 'voice', 'lock', 'characters', 'library', 'collections', 'tools'],
  },
  {
    id: 'ingredients.upload',
    category: 'Ingredients',
    title: 'Add Ingredients (Single or Batch .png / .jpg / .webp)',
    description: 'Open the reference image plate picker to auto-crop and hot-swap .png / .jpg / .webp plates.',
    chordSpec: { chord: 'Alt+I' },
    keywords: ['upload', 'ingredients', 'png', 'jpg', 'webp', 'reference', 'batch'],
  },
  {
    id: 'ingredients.charPromptCode',
    category: 'Ingredients',
    title: 'Generate Character Sheet Prompt + Frozen PDF Code',
    description: 'Build a dynamic character outfit/era brief paired with byte-identical static PDF builder code.',
    chordSpec: { chord: 'Alt+1' },
    keywords: ['character', 'reference', 'sheet', 'pdf', 'static', 'code'],
  },
  {
    id: 'ingredients.scenePromptCode',
    category: 'Ingredients',
    title: 'Generate Scene & 360° Sheet Prompt + Frozen PDF Code',
    description: 'Build a dynamic location/360° 4-wall brief paired with byte-identical static PDF builder code.',
    chordSpec: { chord: 'Alt+2' },
    keywords: ['scene', 'location', '360', 'sheet', 'pdf', 'static', 'code'],
  },
  {
    id: 'export.adobeXml',
    category: 'Export',
    title: 'Adobe Premiere / CC — Scene 24fps XML (.xml)',
    description: 'Export XMEML v4 24.000fps offline sequence for Adobe Premiere Pro, After Effects, and Audition.',
    keywords: ['adobe', 'premiere', 'xml', 'xmeml', 'after effects', 'audition', '24fps'],
  },
  {
    id: 'export.adobeMasterXml',
    category: 'Export',
    title: 'Adobe Premiere / CC — Full Film Master XML (.xml)',
    description: 'Export the full multi-scene 3840x2160 24fps Adobe Premiere Pro master assembly XML.',
    keywords: ['adobe', 'premiere', 'master', 'assembly', 'xml', '4k'],
  },
  {
    id: 'export.appleFcpxml',
    category: 'Export',
    title: 'Apple Final Cut Pro — Scene FCPXML v1.10 (.fcpxml)',
    description: 'Export Apple FCPXML v1.10 with rational frame timing and dialogue/VO/roomtone/music Roles for Final Cut Pro, Motion, and Logic Pro.',
    keywords: ['apple', 'final cut', 'fcpxml', 'logic', 'motion', 'roles'],
  },
  {
    id: 'export.appleMasterFcpxml',
    category: 'Export',
    title: 'Apple Final Cut Pro — Full Film Master (.fcpxml)',
    description: 'Export the complete multi-scene Apple Final Cut Pro v1.10 master project.',
    keywords: ['apple', 'final cut', 'fcpxml', 'master', 'assembly'],
  },
  {
    id: 'export.craftOtio',
    category: 'Export',
    title: 'ArtCraft / FilmCraft — Scene OpenTimelineIO (.otio)',
    description: 'Export craft-timeline OpenTimelineIO Timeline.1 with embedded @Ingredients and 5-slot Google Flow metadata.',
    keywords: ['artcraft', 'filmcraft', 'effectcraft', 'otio', 'opentimelineio', 'craft-timeline'],
  },
  {
    id: 'export.craftMasterOtio',
    category: 'Export',
    title: 'ArtCraft / FilmCraft — Full Film Master (.otio)',
    description: 'Export the complete multi-scene OpenTimelineIO (.otio) assembly timeline.',
    keywords: ['artcraft', 'filmcraft', 'otio', 'master', 'timeline'],
  },
  {
    id: 'export.edl',
    category: 'Export',
    title: 'CMX 3600 EDL — Active Scene 24fps (.edl)',
    description: 'Export standard CMX 3600 Non-Drop Frame 24fps edit decision list with @Ingredient & VO notes.',
    keywords: ['edl', 'cmx 3600', 'resolve', 'avid', 'premiere'],
  },
  {
    id: 'export.ale',
    category: 'Export',
    title: 'Avid ALE Bin Log — Active Scene (.ale)',
    description: 'Export tab-delimited Avid Log Exchange bin metadata with @Ingredients and trigger tags.',
    keywords: ['ale', 'avid', 'bin', 'metadata', 'log'],
  },
  {
    id: 'export.allBundle',
    category: 'Export',
    title: 'Export All Editorial Formats (.zip Bundle)',
    description: 'Download Adobe XML, Apple FCPXML v1.10, ArtCraft OTIO, CMX 3600 EDL, and Avid ALE together in one ZIP.',
    keywords: ['zip', 'bundle', 'all', 'editorial', 'adobe', 'apple', 'otio', 'edl', 'ale'],
  },
  {
    id: 'editorial.openFacingPage',
    category: 'Export',
    title: 'Script Supervisor Facing Page & Turnover…',
    description: 'Open the 1-Page Letter Landscape Script Supervisor Facing Page & 08_TURNOVER interchange dialog.',
    chordSpec: { chord: 'Mod+Shift+E' },
    keywords: ['facing', 'page', 'script supervisor', 'turnover', 'lining', 'pdf', 'print', 'inventory'],
  },
  {
    id: 'editorial.exportInterchange',
    category: 'Export',
    title: 'Export 08_TURNOVER Interchange Package…',
    description: 'Export FCP7 XML, FilmCraft OTIO, Avid ALE, CMX 3600 EDL, and Lined Script to 08_TURNOVER.',
    keywords: ['turnover', 'interchange', 'xmeml', 'otio', 'ale', 'edl', 'lined', '08_turnover'],
  },
  {
    id: 'view.toggleSidebar',
    category: 'View',
    title: 'Toggle Left Sidebar',
    description: 'Show or collapse the flush-left docked studio sidebar drawer.',
    chordSpec: { chord: 'Mod+B' },
    keywords: ['sidebar', 'panel', 'drawer', 'toggle', 'rail', 'collapse'],
  },
  {
    id: 'view.collapseRailToIcons',
    category: 'View',
    title: 'Collapse Rail to Icons',
    description: 'Collapse the docked sidebar drawer leaving only the 40px icon rail.',
    keywords: ['collapse', 'icons', 'rail', 'sidebar', 'compact'],
  },
  {
    id: 'view.toggleOmniVeo',
    category: 'View',
    title: 'Switch Google Flow Mode (Omni Flash 1.2 / Veo 3.1)',
    description: 'Toggle between Omni Flash 1.2 (15s 720p Dailies) and Veo 3.1 (8s Base + 7s Extend).',
    chordSpec: { chord: 'Alt+M' },
    keywords: ['omni', 'veo', 'mode', 'toggle', '15s'],
  },
  {
    id: 'view.toggleRemainingShots',
    category: 'View',
    title: 'Toggle Remaining Unrendered Shots Filter',
    description: 'Show all cuts in the active scene or filter strictly to unrendered cuts.',
    keywords: ['remaining', 'filter', 'unrendered', 'completed'],
  },
  {
    id: 'view.toggleCompactRendered',
    category: 'View',
    title: 'Compact / Comfortable Shot Cards',
    description: 'Toggle collapsed 1-line summary cards vs. full expanded shot cards for completed cuts.',
    keywords: ['collapse', 'compact', 'comfortable', 'rendered', 'view'],
  },
  {
    id: 'app.stressTestAudit',
    category: 'View',
    title: 'Run 135-Scene Stress-Test Audit',
    description:
      'Scan every scene in 15-scene async slices to verify all 8 Flow, Blender & Pure-Audio Render-Safety invariants.',
    keywords: ['stress', 'audit', '135', 'render', 'safety', 'linter', '24fps', 'test'],
  },
  {
    id: 'app.actionsPalette',
    category: 'View',
    title: 'Actions Palette…',
    description: 'Search and invoke any studio command by name or dotted key.',
    chordSpec: { chord: 'Mod+K' },
    keywords: ['palette', 'commands', 'actions', 'search', 'keymap'],
  },
  {
    id: 'app.settings',
    category: 'Edit',
    title: 'Settings…',
    description: 'Configure startup, Flow defaults, AI-MODELS flags, PDF memory scale, and backups.',
    chordSpec: { chord: 'Mod+,' },
    keywords: ['settings', 'preferences', 'config', 'toml', 'memory', 'shortcuts'],
  },
  {
    id: 'app.downloadsUpdates',
    category: 'Help',
    title: 'Desktop Downloads & Updates…',
    description: 'Download portable macOS, Windows, and Linux builds or check GitHub Releases for updates.',
    chordSpec: { chord: 'Alt+D' },
    keywords: ['download', 'update', 'macos', 'windows', 'linux', 'dmg', 'exe', 'appimage', 'github'],
  },
  {
    id: 'app.help',
    category: 'Help',
    title: 'Studio Guide & Workflow',
    description: 'View the 5-step Google Flow pipeline guide and Reference Sheet Flywheel.',
    chordSpec: { chord: 'F1' },
    keywords: ['help', 'documentation', 'guide', 'workflow', 'quick start'],
  },
  {
    id: 'app.helpShortcuts',
    category: 'Help',
    title: 'Keyboard Shortcuts',
    description: 'Browse and filter all platform-aware craft-keymap keyboard shortcuts.',
    keywords: ['shortcuts', 'keymap', 'hotkeys', 'chords', 'help'],
  },
  {
    id: 'app.helpStorage',
    category: 'Help',
    title: 'Storage & Recovery',
    description: 'Inspect IndexedDB persistence, Auto-Save History, crash recovery, and atomic .bak backups.',
    keywords: ['storage', 'recovery', 'indexeddb', 'backup', 'history', 'bak'],
  },
  {
    id: 'app.helpAbout',
    category: 'Help',
    title: 'About & Craft-Libs Attribution',
    description: 'View Google Flow Feature-Film Studio version info and storytold/craft-libs open-source notices.',
    keywords: ['about', 'attribution', 'license', 'craft-libs', 'artcraft', 'credits'],
  },
  {
    id: 'stage.openWorkspace',
    category: 'Scene',
    title: '3D Storyboard & #FAF5E8 Blueprint Stage…',
    description: 'Open the lazy-loaded Three.js multi-room storyboard & 5-view #FAF5E8 architectural blueprint stage.',
    chordSpec: { chord: 'Alt+3' },
    keywords: ['3d', 'threejs', 'stage', 'storyboard', 'blueprint', 'camera', 'blocking'],
  },
  {
    id: 'stage.openEnvironmentTriage',
    category: 'Ingredients',
    title: 'Ghibli Multiplane & Urban Environment Triage…',
    description: 'Triage ~30 shared 31-vector Ghibli & procedural 3D urban/road world clusters and export silent 24fps Ma pillow clips.',
    chordSpec: { chord: 'Alt+4' },
    keywords: ['ghibli', 'environment', 'weather', 'multiplane', 'pillow', 'trees', 'urban'],
  },
  {
    id: 'stage.openMasteringDrawer',
    category: 'Scene',
    title: 'Stage-to-4K Mastering, Frame-0 .zip & Threshold Bridges…',
    description: 'Export 1-Scene Frame-Bake .zip packets, ingest approved Frame-0 keyframes, link 2-shot doorway bridges, and plan 1x2 4K mastering.',
    chordSpec: { chord: 'Alt+5' },
    keywords: ['frame-0', 'zip', 'mastering', '4k', 'threshold', 'bridge', 'turnaround', 'dialogue'],
  },
  {
    id: 'stage.turnaround8View',
    category: 'Ingredients',
    title: 'Plan 8-View (45° · 73-Frame) #FAF5E8 Turnaround Sheet…',
    description: 'Open 8-view 45° turntable turnaround planner for characters, pets, vehicles, and hero props.',
    chordSpec: { chord: 'Alt+Shift+8' },
    keywords: ['turnaround', '8-view', '45', 'turntable', 'character', 'sheet'],
  },
  {
    id: 'stage.clayToPaintedPlate',
    category: 'Ingredients',
    title: 'Compile Clay-to-Ghibli Location Still Plate Spec…',
    description: 'Compile compound relatedTo lineage-locked empty-set People: OFF location background plate prompt.',
    chordSpec: { chord: 'Alt+Shift+B' },
    keywords: ['clay', 'painted', 'ghibli', 'location', 'lineage', 'plate'],
  },
  {
    id: 'stage.exportSceneFrameBakeZip',
    category: 'Export',
    title: 'Export Active Scene Frame-0 Bake Packet (.zip)',
    description: 'Download 1-scene PKZIP archive bundling shared 01_PLATES, StageRef PNGs, and 00_SC<NNN>_GEMINI_BAKE_PROMPT.md.',
    chordSpec: { chord: 'Alt+Shift+Z' },
    keywords: ['zip', 'frame-0', 'bake', 'stageref', 'packet', 'gemini'],
  },
  {
    id: 'stage.importApprovedSceneFramesZip',
    category: 'Ingredients',
    title: 'Import Approved Scene Frame-0 .zip / StageRef PNGs…',
    description: 'Ingest painted SC<NNN>_SH<NN>_StageRef.png archive and auto-upgrade shots to APPROVED FRAME 0 ★.',
    chordSpec: { chord: 'Alt+Shift+I' },
    keywords: ['import', 'zip', 'approved', 'frame-0', 'stageref'],
  },
  {
    id: 'stage.linkTwoShotTransitionBridge',
    category: 'Scene',
    title: 'Link 2-Shot Natural Doorway & Threshold Transition Bridge…',
    description: 'Pair Image 1 + Image 2 strictly across two consecutive shots traversing a doorway, arch, or zone threshold.',
    chordSpec: { chord: 'Alt+Shift+T' },
    keywords: ['transition', 'bridge', 'doorway', 'threshold', 'two-shot', 'image 2'],
  },
  {
    id: 'stage.lockShotWithLayoutGuide',
    category: 'Scene',
    title: 'Lock Active Shot in 3D Storyboard Stage…',
    description: 'Open 3D Storyboard Stage to lock Mark A -> Mark B camera prime lens and optional #FF00FF director motion arrows.',
    chordSpec: { chord: 'Alt+Shift+L' },
    keywords: ['lock', 'stage', 'arrows', 'camera', 'prime', 'lens'],
  },
  {
    id: 'stage.planDialogueStem',
    category: 'Export',
    title: 'Plan Pure Dry Vocal Booth Dialogue Stems (00:00.300 Pre-Roll)…',
    description: 'Compile 48kHz/24-bit dry close-mic vocal booth stems (7f pre-roll @ 24fps, zero music, zero SFX, zero foley).',
    chordSpec: { chord: 'Alt+Shift+V' },
    keywords: ['dialogue', 'dry', 'booth', 'stem', 'wav', 'preroll', 'voice'],
  },
  {
    id: 'stage.masterTrue4kMezzanine',
    category: 'Export',
    title: 'Plan 1x2 Feather-Tiled True 4K (3840x2160) Mezzanine Mastering…',
    description: 'Plan overlapping 2688x1536 left/right tiles with 768px linear alpha-feather stitch to 05_EDITORIAL_MEZZANINE.',
    chordSpec: { chord: 'Alt+Shift+4' },
    keywords: ['4k', '3840x2160', 'mezzanine', 'prores', 'tile', 'feather'],
  },
] as const;

export interface ResolvedCraftCommand extends CraftCommandDefinition {
  activeChord: string | null;
  displayChord: string;
}

export function resolveCraftCommands(options?: {
  isNativeDesktopHost?: boolean;
  isMac?: boolean;
}): ResolvedCraftCommand[] {
  const isNative = Boolean(options?.isNativeDesktopHost);
  const isMac = options?.isMac ?? detectMacPlatform();

  return CRAFT_COMMAND_CATALOG.map((cmd) => {
    let candidate: string | null = null;
    if (isNative && cmd.chordSpec?.nativeDesktopOnlyChord) {
      candidate = cmd.chordSpec.nativeDesktopOnlyChord;
    } else if (cmd.chordSpec?.chord) {
      candidate = isNative || isWebSafeChord(cmd.chordSpec.chord) ? cmd.chordSpec.chord : null;
    }

    return {
      ...cmd,
      activeChord: candidate,
      displayChord: formatCraftChordForDisplay(candidate, { isMac }),
    };
  });
}

export function searchCraftCommands(
  query: string,
  options?: { isNativeDesktopHost?: boolean; isMac?: boolean },
): ResolvedCraftCommand[] {
  const all = resolveCraftCommands(options);
  const q = query.trim().toLowerCase();
  if (!q) return all;

  const tokens = q.split(/\s+/).filter(Boolean);
  return all.filter((cmd) => {
    const haystack = [
      cmd.id,
      cmd.category,
      cmd.title,
      cmd.description,
      cmd.displayChord,
      ...cmd.keywords,
    ]
      .join(' ')
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

/**
 * Matches a DOM `KeyboardEvent` against the resolved `craft-keymap` catalog.
 */
export function matchKeyboardEventToCraftCommand(
  event: Pick<
    KeyboardEvent,
    'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'
  >,
  options?: {
    isNativeDesktopHost?: boolean;
    isEditableTarget?: boolean;
  },
): CraftCommandId | null {
  const modPressed = Boolean(event.metaKey || event.ctrlKey);
  const altPressed = Boolean(event.altKey);
  const shiftPressed = Boolean(event.shiftKey);
  const rawKey = event.key;

  // Global chords allowed even when focused inside inputs (`Mod+K`, `Mod+,`, `Mod+S`, `Mod+B`, `F1`)
  if (rawKey === 'F1' && !modPressed && !altPressed && !shiftPressed) {
    return 'app.help';
  }
  if (modPressed && !altPressed && !shiftPressed) {
    if (rawKey.toLowerCase() === 'k') return 'app.actionsPalette';
    if (rawKey === ',') return 'app.settings';
    if (rawKey.toLowerCase() === 's') return 'file.saveSlots';
    if (rawKey.toLowerCase() === 'b') return 'view.toggleSidebar';
    if (options?.isNativeDesktopHost && rawKey.toLowerCase() === 'n') {
      return 'file.newProject';
    }
  }

  // Do not hijack typing or native text undo/redo inside `<input>`, `<textarea>`, or `<select>`
  if (options?.isEditableTarget) {
    return null;
  }

  // Workspace Undo (`Mod+Z`) & Redo (`Mod+Shift+Z` or `Ctrl+Y`) when outside text fields
  if (modPressed && !altPressed) {
    const lower = rawKey.toLowerCase();
    if (lower === 'z' && shiftPressed) return 'edit.redo';
    if (lower === 'z' && !shiftPressed) return 'edit.undo';
    if (lower === 'y' && !shiftPressed && event.ctrlKey && !event.metaKey) return 'edit.redo';
  }

  if (!modPressed && !altPressed && !shiftPressed) {
    if (rawKey === '[') return 'scene.prev';
    if (rawKey === ']') return 'scene.next';
    if (rawKey === '/') return 'scene.search';
  }

  if (altPressed && shiftPressed && !modPressed) {
    const lower = rawKey.toLowerCase();
    if (lower === 'c') return 'scene.copyCombinedPrompt';
    if (rawKey === '8' || rawKey === '*') return 'stage.turnaround8View';
    if (lower === 'b') return 'stage.clayToPaintedPlate';
    if (lower === 'z') return 'stage.exportSceneFrameBakeZip';
    if (lower === 'i') return 'stage.importApprovedSceneFramesZip';
    if (lower === 't') return 'stage.linkTwoShotTransitionBridge';
    if (lower === 'l') return 'stage.lockShotWithLayoutGuide';
    if (lower === 'v') return 'stage.planDialogueStem';
    if (rawKey === '4' || rawKey === '$') return 'stage.masterTrue4kMezzanine';
  }

  if (altPressed && !shiftPressed && !modPressed) {
    const lower = rawKey.toLowerCase();
    if (lower === 'b') return 'file.backstage';
    if (lower === 'n') return 'file.newProject';
    if (lower === 'u') return 'file.commitScript';
    if (lower === 'e') return 'file.exportPremiereXml';
    if (lower === 'h') return 'edit.history';
    if (lower === 'd') return 'app.downloadsUpdates';
    if (lower === 'a') return 'scene.addShot';
    if (lower === 'g') return 'flow.openWorkspaceSetup';
    if (lower === 'i') return 'ingredients.upload';
    if (lower === '1') return 'ingredients.charPromptCode';
    if (lower === '2') return 'ingredients.scenePromptCode';
    if (lower === '3') return 'stage.openWorkspace';
    if (lower === '4') return 'stage.openEnvironmentTriage';
    if (lower === '5') return 'stage.openMasteringDrawer';
    if (lower === 'm') return 'view.toggleOmniVeo';
  }

  return null;
}
