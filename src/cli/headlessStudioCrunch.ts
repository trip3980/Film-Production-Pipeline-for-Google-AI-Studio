// SPDX-License-Identifier: Apache-2.0
/**
 * Self-Resolving Closed-App Headless AI Conductor CLI (`headlessStudioCrunch.ts`).
 *
 * Runs completely unattended in Node 20+ (`0` DOM globals, `0` Three.js imports, `0` required API keys):
 * Subcommands:
 *   - `onboard`            : Onboards a `.fountain` screenplay (or `--bible`) into `autoload_workspace.carbon.json`
 *   - `crunch`             : Full pipeline (onboard/load -> env-pass -> scaffold -> auto-heal -> audit -> turnover)
 *   - `env-pass`           : Plans ~30 Ghibli + urban/road Location-Clock clusters (with optional `--approve-all`)
 *   - `export-scene-zip`   : Exports `SC<NNN>_FrameBake_Packet.zip` for 1-drop Gemini Frame-0 painting
 *   - `ingest-approved-zip`: Unpacks `SC<NNN>_Approved_StageRefs.zip`, auto-crops letterbox bars, files `02_STAGE_REFS/`, upgrades tier
 *   - `inspect`            : Prints JSON project summary & readiness counts
 *   - `conductor-packet`   : Prints full single-shot `ShotConductorContextPacket` JSON (`--shot SC001_SH12`)
 *   - `patch`              : Applies a `OneSwoopDirectorPatchSpec` JSON string or file
 *   - `auto-heal`          : Scrubs any leaked foley/SFX/music cues, locks 48 threshold bridges, repairs continuity
 *   - `audit`              : Verifies all 8 `renderSafetyAuditor` rules (`PURE_VIDEO_AND_DRY_DIALOGUE_ONLY` included)
 *   - `scaffold`           : Materializes `00_PROJECT` .. `08_TURNOVER` and `#FAF5E8` placeholder plates on disk
 *   - `turnover`           : Writes ArtCraft `SerializedProject` `.json`, FilmCraft `.otio`, Lined Script, Facing Page, XML, ALE, EDL
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { planProjectEnvironmentClusters } from '../lib/animeenv/weatherAndClusterEngine';
import {
  STUDIO_DIRS,
  computeFastMediaFingerprint,
  encodeMinimalPlaceholderPngBytes,
  planCompleteProjectScaffoldTree,
} from '../lib/craftNaming';
import {
  buildInterchangeProject,
  serializeArtCraftVideoTimelineJson,
  serializeAvidAle,
  serializeAvidFilmCraftLinedScriptTxt,
  serializeCmx3600Edl,
  serializeFcp7Xmeml,
  serializeOtioJson,
} from '../lib/craftTimelineInterchange';
import { compileProjectSceneFlowPackage } from '../lib/googleFlowCompiler';
import { autoCropPngLetterboxBars } from '../lib/pngLetterboxCrop';
import {
  DEFAULT_GOLD_STANDARD_PROJECT_ID,
  buildDefaultGoldStandardProjectPack,
  buildProjectPackFromScreenplayAndPdfs,
} from '../lib/projectOnboarder';
import {
  type StudioWorkspaceSnapshot,
  parseImportedSaveSlotJson,
} from '../lib/saveSlotStore';
import {
  CANONICAL_135_SCENE_THRESHOLD_BRIDGES,
  buildEnvironmentLineageGraph,
  buildSceneFrameBakeZipPacket,
  routeMediaManagerExtractedEntries,
} from '../lib/stagecraft/craftStageProductionEngine';
import {
  applyOneSwoopDirectorPatch,
  auditStudioProjectHeadless,
  autoHealProjectContinuityAndStage,
  buildShotConductorContextPacket,
} from '../lib/stagecraft/oneSwoopAgentBus';
import type {
  LockedShotStageRecord,
  OneSwoopDirectorPatchSpec,
} from '../lib/stagecraft/stageTypes';
import { buildSceneFacingPageHtml } from '../services/sceneFacingPageBuilder';
import type { ProjectPack } from '../types/projectPack';
import { readZipEntries } from '../utils/zipReader';

export type HeadlessCliSubcommand =
  | 'onboard'
  | 'crunch'
  | 'env-pass'
  | 'export-scene-zip'
  | 'ingest-approved-zip'
  | 'inspect'
  | 'conductor-packet'
  | 'patch'
  | 'auto-heal'
  | 'audit'
  | 'scaffold'
  | 'turnover';

export interface ParsedHeadlessCliArgs {
  subcommand: HeadlessCliSubcommand;
  useBible: boolean;
  fountainPath: string | null;
  title: string | null;
  outDir: string;
  workspacePath: string;
  sceneNumber: number | null;
  shotId: string | null;
  zipPath: string | null;
  patchInput: string | null;
  approveAll: boolean;
  strictAudit: boolean;
}

export function parseHeadlessCliArgs(argv: readonly string[]): ParsedHeadlessCliArgs {
  const validCommands = new Set<HeadlessCliSubcommand>([
    'onboard',
    'crunch',
    'env-pass',
    'export-scene-zip',
    'ingest-approved-zip',
    'inspect',
    'conductor-packet',
    'patch',
    'auto-heal',
    'audit',
    'scaffold',
    'turnover',
  ]);

  const first = (argv[0] ?? 'inspect').trim() as HeadlessCliSubcommand;
  const subcommand: HeadlessCliSubcommand = validCommands.has(first) ? first : 'inspect';

  let useBible = false;
  let fountainPath: string | null = null;
  let title: string | null = null;
  let outDir = process.cwd();
  let workspaceOverride: string | null = null;
  let sceneNumber: number | null = null;
  let shotId: string | null = null;
  let zipPath: string | null = null;
  let patchInput: string | null = null;
  let approveAll = false;
  let strictAudit = false;

  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--bible') {
      useBible = true;
    } else if (arg === '--approve-all') {
      approveAll = true;
    } else if (arg === '--strict') {
      strictAudit = true;
    } else if (arg === '--fountain' && argv[i + 1]) {
      fountainPath = argv[i + 1]!;
      i += 1;
    } else if (arg === '--title' && argv[i + 1]) {
      title = argv[i + 1]!;
      i += 1;
    } else if (arg === '--out' && argv[i + 1]) {
      outDir = path.resolve(argv[i + 1]!);
      i += 1;
    } else if (arg === '--workspace' && argv[i + 1]) {
      workspaceOverride = path.resolve(argv[i + 1]!);
      i += 1;
    } else if (arg === '--scene' && argv[i + 1]) {
      const parsed = Number(argv[i + 1]);
      if (Number.isInteger(parsed) && parsed >= 1) sceneNumber = parsed;
      i += 1;
    } else if (arg === '--shot' && argv[i + 1]) {
      shotId = argv[i + 1]!;
      i += 1;
    } else if (arg === '--zip' && argv[i + 1]) {
      zipPath = path.resolve(argv[i + 1]!);
      i += 1;
    } else if (arg === '--patch-json' && argv[i + 1]) {
      patchInput = argv[i + 1]!;
      i += 1;
    }
  }

  const workspacePath =
    workspaceOverride ?? path.join(outDir, 'autoload_workspace.carbon.json');

  return {
    subcommand,
    useBible,
    fountainPath,
    title,
    outDir,
    workspacePath,
    sceneNumber,
    shotId,
    zipPath,
    patchInput,
    approveAll,
    strictAudit,
  };
}

/**
 * Resolves a relative path inside `baseDir` and verifies the target stays strictly confined
 * inside `baseDir` (blocking `..` traversal, absolute overrides, and NUL bytes).
 */
export function resolveConfinedOutputPath(baseDir: string, relPath: string): string {
  if (!relPath || relPath.includes('\0')) {
    throw new Error(`Invalid empty or NUL-containing output path: "${relPath}"`);
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relPath);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)
  ) {
    throw new Error(
      `Refused path escape outside output directory (${resolvedBase}): "${relPath}"`,
    );
  }
  return resolvedTarget;
}

async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function loadOrInitializeWorkspace(args: ParsedHeadlessCliArgs): Promise<{
  snapshot: StudioWorkspaceSnapshot;
  activeProject: ProjectPack;
}> {
  if (args.fountainPath) {
    const rawFountain = await fs.readFile(path.resolve(args.fountainPath), 'utf8');
    const pack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle:
        args.title ||
        path.basename(args.fountainPath, path.extname(args.fountainPath)) ||
        'Headless Feature Project',
      screenplayText: rawFountain,
    });
    const gold = buildDefaultGoldStandardProjectPack();
    const snapshot: StudioWorkspaceSnapshot = {
      schemaVersion: '2.2.0',
      activeProjectId: pack.projectId,
      selectedSceneNumber: args.sceneNumber ?? 1,
      flowMode: 'OMNI_FLASH_15S_720P',
      projects: [gold, pack],
      savedAtIso: new Date().toISOString(),
    };
    return { snapshot, activeProject: pack };
  }

  if (!args.useBible && (await fileExists(args.workspacePath))) {
    const rawJson = await fs.readFile(args.workspacePath, 'utf8');
    const imported = parseImportedSaveSlotJson(rawJson);
    const activeProject =
      imported.snapshot.projects.find((p) => p.projectId === imported.snapshot.activeProjectId) ??
      imported.snapshot.projects[0]!;
    return { snapshot: imported.snapshot, activeProject };
  }

  const gold = buildDefaultGoldStandardProjectPack();
  const snapshot: StudioWorkspaceSnapshot = {
    schemaVersion: '2.2.0',
    activeProjectId: DEFAULT_GOLD_STANDARD_PROJECT_ID,
    selectedSceneNumber: args.sceneNumber ?? 1,
    flowMode: 'OMNI_FLASH_15S_720P',
    projects: [gold],
    savedAtIso: new Date().toISOString(),
  };
  return { snapshot, activeProject: gold };
}

async function persistWorkspaceSnapshot(
  workspacePath: string,
  snapshot: StudioWorkspaceSnapshot,
  updatedProject: ProjectPack,
): Promise<StudioWorkspaceSnapshot> {
  const nextProjects = snapshot.projects.some((p) => p.projectId === updatedProject.projectId)
    ? snapshot.projects.map((p) => (p.projectId === updatedProject.projectId ? updatedProject : p))
    : [...snapshot.projects, updatedProject];

  // Strip immutable 135-scene canonical array from built-in Gold-Standard project on disk to keep JSON compact
  const compactProjects = nextProjects.map((p) => {
    const isGold = p.isBuiltInGoldStandard || p.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
    if (!isGold) return p;
    return { ...p, scenes: [] };
  });

  const savedSnapshot: StudioWorkspaceSnapshot = {
    ...snapshot,
    activeProjectId: updatedProject.projectId,
    projects: nextProjects,
    savedAtIso: new Date().toISOString(),
  };

  await fs.mkdir(path.dirname(workspacePath), { recursive: true });
  await fs.writeFile(
    workspacePath,
    JSON.stringify(
      {
        format: 'CARBON_STUDIO_AUTOLOAD_WORKSPACE_V2_3',
        exportedAtIso: savedSnapshot.savedAtIso,
        saveName: `${updatedProject.projectTitle} (Headless Conductor)`,
        snapshot: {
          ...savedSnapshot,
          projects: compactProjects,
        },
      },
      null,
      2,
    ),
    'utf8',
  );
  return savedSnapshot;
}

async function writeProjectScaffoldToDisk(outDir: string, project: ProjectPack): Promise<{
  directoryCount: number;
  writtenFiles: number;
}> {
  const entries = planCompleteProjectScaffoldTree({
    projectId: project.projectId,
    projectTitle: project.projectTitle,
    characters: project.characterManifest.map((c) => ({
      handle: c.handle,
      characterName: c.characterName,
      label: c.label,
    })),
    locations: project.sceneSheetManifest.map((s) => ({
      handle: s.handle,
      label: s.label,
      isVehicleOrProp: s.kind === 'prop',
    })),
    scenes: project.scenes.map((sc) => ({
      sceneNumber: sc.sceneNumber,
      shotCount: Math.max(
        1,
        compileProjectSceneFlowPackage(project, sc.sceneNumber, {
          flowMode: 'OMNI_FLASH_15S_720P',
        }).shots.length,
      ),
    })),
  });

  const placeholderPng = encodeMinimalPlaceholderPngBytes(64, 36);
  const manifestBytes = new TextEncoder().encode(
    JSON.stringify(
      {
        projectId: project.projectId,
        projectTitle: project.projectTitle,
        version: '2.3.0',
      },
      null,
      2,
    ),
  );

  const dirSet = new Set<string>(STUDIO_DIRS);
  for (const entry of entries) {
    const lastSlash = entry.relPath.lastIndexOf('/');
    if (lastSlash > 0) {
      dirSet.add(entry.relPath.slice(0, lastSlash));
    }
  }
  const directories = Array.from(dirSet);
  for (const dir of directories) {
    await fs.mkdir(resolveConfinedOutputPath(outDir, dir), { recursive: true });
  }

  let writtenFiles = 0;
  for (const entry of entries) {
    const fullPath = resolveConfinedOutputPath(outDir, entry.relPath);
    if (!(await fileExists(fullPath))) {
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      const bytes =
        entry.kind === 'directory_keep'
          ? new Uint8Array(0)
          : entry.kind === 'project_manifest'
            ? manifestBytes
            : placeholderPng;
      await fs.writeFile(fullPath, bytes);
      writtenFiles += 1;
    }
  }
  return { directoryCount: directories.length, writtenFiles };
}

async function writeEditorialTurnoversToDisk(
  outDir: string,
  project: ProjectPack,
  targetSceneNumber: number | null,
): Promise<string[]> {
  const scenesToExport = targetSceneNumber
    ? project.scenes.filter((s) => s.sceneNumber === targetSceneNumber)
    : project.scenes.slice(0, Math.min(project.scenes.length, 5));

  const approvedFrame0FilesByShotId: Record<string, string> = {};
  for (const [shotId, rec] of Object.entries(project.lockedStageShotsByShotId ?? {})) {
    if (rec.stageFrameTier === 'approved_2d_keyframe') {
      const rel = rec.startDocLink?.relPath ?? rec.startStageRefRelPath;
      approvedFrame0FilesByShotId[shotId] = rel.split('/').pop() || `${shotId}_StageRef.png`;
    }
  }

  const writtenPaths: string[] = [];

  for (const scene of scenesToExport) {
    const scCode = `SC${String(scene.sceneNumber).padStart(3, '0')}`;
    const pkg = compileProjectSceneFlowPackage(project, scene.sceneNumber, {
      flowMode: 'OMNI_FLASH_15S_720P',
    });
    const interchange = buildInterchangeProject(pkg, {
      fps: 24,
      allowOcfFallback: true,
      allowFrame0AnimaticFallback: true,
      projectTitle: project.projectTitle,
      approvedFrame0FilesByShotId,
      twoShotBridgesByDepartureShotId: project.twoShotTransitionBridgesByShotId,
    });
    const facingHtml = buildSceneFacingPageHtml({
      scenePackage: pkg,
      interchangeProject: interchange,
      linkedPlatesById: project.linkedPlatesById,
      projectTitle: project.projectTitle,
    });

    const files: Array<{ relPath: string; content: string }> = [
      {
        relPath: `07_ARTCRAFT_NATIVE/Timeline/${scCode}_ArtCraft_Timeline.json`,
        content: serializeArtCraftVideoTimelineJson(interchange),
      },
      {
        relPath: `08_TURNOVER/${scCode}/${scCode}_Timeline_24fps.otio`,
        content: serializeOtioJson(interchange),
      },
      {
        relPath: `08_TURNOVER/${scCode}/${scCode}_Lined_Script.txt`,
        content: serializeAvidFilmCraftLinedScriptTxt(scene, interchange),
      },
      {
        relPath: `08_TURNOVER/${scCode}/${scCode}_Facing_Page.html`,
        content: facingHtml,
      },
      {
        relPath: `08_TURNOVER/${scCode}/${scCode}_Premiere_FCP7.xml`,
        content: serializeFcp7Xmeml(interchange),
      },
      {
        relPath: `08_TURNOVER/${scCode}/${scCode}_Avid_Bin.ale`,
        content: serializeAvidAle(interchange),
      },
      {
        relPath: `08_TURNOVER/${scCode}/${scCode}_CMX3600.edl`,
        content: serializeCmx3600Edl(interchange),
      },
    ];

    for (const f of files) {
      const fullPath = resolveConfinedOutputPath(outDir, f.relPath);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, f.content, 'utf8');
      writtenPaths.push(f.relPath);
    }
  }

  return writtenPaths;
}

export interface HeadlessCliExecutionResult {
  exitCode: number;
  subcommand: HeadlessCliSubcommand;
  workspacePath: string;
  payload: Record<string, unknown>;
}

/**
 * Executes a `headlessStudioCrunch` CLI subcommand programmatically or from `process.argv`.
 */
export async function runHeadlessStudioCli(
  argv: readonly string[],
  options?: { silent?: boolean },
): Promise<HeadlessCliExecutionResult> {
  const args = parseHeadlessCliArgs(argv);
  const loaded = await loadOrInitializeWorkspace(args);
  let snapshot = loaded.snapshot;
  let project = loaded.activeProject;

  const emit = (payload: Record<string, unknown>, exitCode = 0): HeadlessCliExecutionResult => {
    if (!options?.silent) {
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    }
    return {
      exitCode,
      subcommand: args.subcommand,
      workspacePath: args.workspacePath,
      payload,
    };
  };

  switch (args.subcommand) {
    case 'onboard': {
      const healed = autoHealProjectContinuityAndStage(project, {
        approveEnvironmentClusters: args.approveAll,
      });
      project = healed.project;
      snapshot = await persistWorkspaceSnapshot(args.workspacePath, snapshot, project);
      return emit({
        ok: true,
        subcommand: 'onboard',
        projectId: project.projectId,
        projectTitle: project.projectTitle,
        sceneCount: project.scenes.length,
        seededClusterCount: healed.seededClusterCount,
        validatedThresholdBridgeCount: healed.validatedThresholdBridgeCount,
        workspacePath: args.workspacePath,
      });
    }

    case 'env-pass': {
      const clusters = planProjectEnvironmentClusters(project);
      const nowIso = new Date().toISOString();
      const map = Object.fromEntries(
        clusters.map((c) => [
          c.clusterId,
          {
            ...c,
            approved: args.approveAll ? true : c.approved,
            approvedAtIso: args.approveAll ? (c.approvedAtIso ?? nowIso) : c.approvedAtIso,
          },
        ]),
      );
      project = {
        ...project,
        updatedAtIso: nowIso,
        environmentClustersById: map,
      };
      snapshot = await persistWorkspaceSnapshot(args.workspacePath, snapshot, project);
      return emit({
        ok: true,
        subcommand: 'env-pass',
        totalClusters: clusters.length,
        approvedClusters: Object.values(map).filter((c) => c.approved).length,
        archetypeCounts: clusters.reduce<Record<string, number>>((acc, c) => {
          acc[c.worldArchetype] = (acc[c.worldArchetype] ?? 0) + 1;
          return acc;
        }, {}),
      });
    }

    case 'export-scene-zip': {
      const sceneNum = args.sceneNumber ?? snapshot.selectedSceneNumber ?? 1;
      const scCode = `SC${String(sceneNum).padStart(3, '0')}`;
      const pkg = compileProjectSceneFlowPackage(project, sceneNum, {
        flowMode: snapshot.flowMode,
      });
      const lineageGraph = buildEnvironmentLineageGraph(
        project.stageLocationsByKey ??
          Object.fromEntries(
            Object.values(project.locationsByKey).map((l) => [
              l.key,
              { locationKey: l.key, locationName: l.name },
            ]),
          ),
      );
      const sceneSpec = project.scenes.find((s) => s.sceneNumber === sceneNum);
      const placeholderPng = encodeMinimalPlaceholderPngBytes(64, 36);
      const zipPacket = buildSceneFrameBakeZipPacket({
        projectTitle: project.projectTitle,
        sceneNumber: sceneNum,
        sceneTitle: pkg.slugline,
        lineageNode: (sceneSpec?.locationKey && lineageGraph[sceneSpec.locationKey]) || null,
        shots: pkg.shots.map((shot) => {
          const locked = project.lockedStageShotsByShotId?.[shot.shotId];
          return {
            shotId: shot.shotId,
            sceneNumber: sceneNum,
            shotNumber: shot.shotNumber,
            stageRefPngBytes: placeholderPng,
            keyframeBakePrompt:
              locked?.nanoBananaKeyframePrompt ??
              `Paint ${shot.shotId} (${pkg.slugline}) as a 16:9 1980s Studio Ghibli cel-shaded Frame-0 keyframe: ${shot.plainDirectionPrompt}`,
            flowInputMode: shot.flowInputMode ?? 'FRAMES_SINGLE_SHOT_LOCK',
            transitionBridge: shot.transitionBridge ?? null,
          };
        }),
      });
      const outZipPath =
        args.zipPath ?? path.join(args.outDir, '08_TURNOVER', scCode, zipPacket.zipFilename);
      await fs.mkdir(path.dirname(outZipPath), { recursive: true });
      await fs.writeFile(outZipPath, zipPacket.zipBytes);
      return emit({
        ok: true,
        subcommand: 'export-scene-zip',
        sceneNumber: sceneNum,
        zipPath: outZipPath,
        byteLength: zipPacket.zipBytes.byteLength,
        includedFilesCount: zipPacket.includedFiles.length,
      });
    }

    case 'ingest-approved-zip': {
      if (!args.zipPath) {
        throw new Error('ingest-approved-zip requires --zip <path-to-approved.zip>.');
      }
      const rawZipBytes = new Uint8Array(await fs.readFile(args.zipPath));
      const extracted = await readZipEntries(rawZipBytes);
      const routed = routeMediaManagerExtractedEntries(
        extracted.entries.map((e) => ({ path: e.path, bytes: e.data })),
      );

      const nowIso = new Date().toISOString();
      const nextLocked: Record<string, LockedShotStageRecord> = {
        ...(project.lockedStageShotsByShotId ?? {}),
      };
      let croppedCount = 0;

      for (const frame of routed.stageFrames) {
        let finalBytes = frame.bytes;
        let width = 3840;
        let height = 2160;
        if (frame.cleanFilename.toLowerCase().endsWith('.png')) {
          const cropRes = autoCropPngLetterboxBars(Buffer.from(frame.bytes));
          if (cropRes.width > 0 && cropRes.height > 0) {
            width = cropRes.width;
            height = cropRes.height;
          }
          if (cropRes.wasCropped) {
            finalBytes = new Uint8Array(cropRes.buffer);
            croppedCount += 1;
          }
        }

        const diskTarget = resolveConfinedOutputPath(args.outDir, frame.canonicalRelPath);
        await fs.mkdir(path.dirname(diskTarget), { recursive: true });
        await fs.writeFile(diskTarget, finalBytes);

        const docLink = {
          relPath: frame.canonicalRelPath,
          fingerprint: computeFastMediaFingerprint(finalBytes),
          byteSize: finalBytes.byteLength,
          width,
          height,
          isPlaceholder: false,
          stageFrameTier: 'approved_2d_keyframe' as const,
          updatedAtIso: nowIso,
        };

        const existing = nextLocked[frame.shotId];
        const bridge = project.twoShotTransitionBridgesByShotId?.[frame.shotId] ?? null;
        const base: LockedShotStageRecord = existing ?? {
          shotId: frame.shotId,
          sceneNumber: frame.sceneNumber,
          shotNumber: frame.shotNumber,
          stageFrameTier: 'approved_2d_keyframe',
          flowInputMode: bridge ? 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' : 'FRAMES_SINGLE_SHOT_LOCK',
          activeZoneKey: `scene_${String(frame.sceneNumber).padStart(3, '0')}_zone_main`,
          camera: {
            focalMm: 35,
            markA: { pos: [0, 1.6, 4.2], target: [0, 1.4, 0] },
            markB: { pos: [0, 1.6, 4.0], target: [0, 1.4, 0] },
            cutawayEnabled: true,
            noCutInClampEnabled: true,
          },
          actors: [],
          stageProps: [],
          transitionBridge: bridge,
          flowVoiceCarryoverHandles: [],
          startStageRefRelPath: frame.canonicalRelPath,
          plainStagingOverrideLine: `${frame.shotId} locked to approved painted Frame 0 (${frame.canonicalRelPath}).`,
          nanoBananaKeyframePrompt: '',
          lockedAtIso: nowIso,
        };

        if (frame.variant === 'end') {
          nextLocked[frame.shotId] = {
            ...base,
            stageFrameTier: 'approved_2d_keyframe',
            endStageRefRelPath: frame.canonicalRelPath,
            endDocLink: docLink,
            lockedAtIso: nowIso,
          };
        } else if (frame.variant === 'director_arrows') {
          nextLocked[frame.shotId] = {
            ...base,
            directorArrowsDocLink: docLink,
            lockedAtIso: nowIso,
          };
        } else {
          nextLocked[frame.shotId] = {
            ...base,
            stageFrameTier: 'approved_2d_keyframe',
            startStageRefRelPath: frame.canonicalRelPath,
            startDocLink: docLink,
            lockedAtIso: nowIso,
          };
        }
      }

      project = {
        ...project,
        updatedAtIso: nowIso,
        lockedStageShotsByShotId: nextLocked,
      };
      snapshot = await persistWorkspaceSnapshot(args.workspacePath, snapshot, project);
      return emit({
        ok: true,
        subcommand: 'ingest-approved-zip',
        ingestedStageFrameCount: routed.stageFrames.length,
        ingestedMasterPlateCount: routed.masterPlates.length,
        skippedManifestCount: routed.skippedManifestPaths.length,
        letterboxCroppedCount: croppedCount,
      });
    }

    case 'inspect': {
      const approvedFrame0Count = Object.values(project.lockedStageShotsByShotId ?? {}).filter(
        (r) => r.stageFrameTier === 'approved_2d_keyframe',
      ).length;
      let totalShots = 0;
      for (const sc of project.scenes) {
        const pkg = compileProjectSceneFlowPackage(project, sc.sceneNumber, {
          flowMode: snapshot.flowMode,
        });
        totalShots += pkg.totalCuts;
      }
      const customBridgeCount = Object.keys(project.twoShotTransitionBridgesByShotId ?? {}).length;
      const thresholdBridgeDepartureCount = project.isBuiltInGoldStandard
        ? Math.max(CANONICAL_135_SCENE_THRESHOLD_BRIDGES.length, customBridgeCount)
        : customBridgeCount;
      const singleShotFrame0Count = Math.max(0, totalShots - thresholdBridgeDepartureCount);
      return emit({
        ok: true,
        subcommand: 'inspect',
        projectId: project.projectId,
        projectTitle: project.projectTitle,
        sceneCount: project.scenes.length,
        totalShots,
        singleShotFrame0Count,
        thresholdBridgeDepartureCount,
        clusterCount: Object.keys(project.environmentClustersById ?? {}).length,
        stageLocationCount: Object.keys(project.stageLocationsByKey ?? {}).length,
        lockedStageShotCount: Object.keys(project.lockedStageShotsByShotId ?? {}).length,
        approvedFrame0Count,
        thresholdBridgeCount: customBridgeCount,
      });
    }

    case 'conductor-packet': {
      const targetShot = args.shotId ?? 'SC001_SH01';
      const packet = buildShotConductorContextPacket(project, targetShot, snapshot.flowMode);
      return emit({
        ok: true,
        subcommand: 'conductor-packet',
        packet,
      });
    }

    case 'patch': {
      if (!args.patchInput) {
        throw new Error('patch requires --patch-json <json-string-or-file>.');
      }
      const rawText = (await fileExists(args.patchInput))
        ? await fs.readFile(args.patchInput, 'utf8')
        : args.patchInput;
      const parsedPatch = JSON.parse(rawText) as OneSwoopDirectorPatchSpec;
      const patchRes = applyOneSwoopDirectorPatch(project, parsedPatch);
      project = patchRes.project;
      snapshot = await persistWorkspaceSnapshot(args.workspacePath, snapshot, project);
      return emit({
        ok: true,
        subcommand: 'patch',
        appliedVoiceLocks: patchRes.appliedVoiceLocks,
        appliedPlateScopeLinks: patchRes.appliedPlateScopeLinks,
        appliedTransitionBridges: patchRes.appliedTransitionBridges,
        rejectedTransitionBridges: patchRes.rejectedTransitionBridges,
      });
    }

    case 'auto-heal': {
      const healed = autoHealProjectContinuityAndStage(project, {
        approveEnvironmentClusters: args.approveAll,
      });
      project = healed.project;
      snapshot = await persistWorkspaceSnapshot(args.workspacePath, snapshot, project);
      return emit({
        ok: true,
        subcommand: 'auto-heal',
        seededClusterCount: healed.seededClusterCount,
        seededStageLocationCount: healed.seededStageLocationCount,
        seededLockedShotCount: healed.seededLockedShotCount,
        validatedThresholdBridgeCount: healed.validatedThresholdBridgeCount,
        purgedInvalidBridgeShotIds: healed.purgedInvalidBridgeShotIds,
        healedCustomPromptShotIds: healed.healedCustomPromptShotIds,
      });
    }

    case 'audit': {
      const audit = auditStudioProjectHeadless(project, snapshot.flowMode);
      const exitCode = args.strictAudit && !audit.passesAll8Rules ? 1 : 0;
      return emit(
        {
          ok: audit.passesAll8Rules,
          subcommand: 'audit',
          audit,
        },
        exitCode,
      );
    }

    case 'scaffold': {
      const scaffoldRes = await writeProjectScaffoldToDisk(args.outDir, project);
      return emit({
        ok: true,
        subcommand: 'scaffold',
        outDir: args.outDir,
        ...scaffoldRes,
      });
    }

    case 'turnover': {
      const writtenTurnovers = await writeEditorialTurnoversToDisk(
        args.outDir,
        project,
        args.sceneNumber,
      );
      return emit({
        ok: true,
        subcommand: 'turnover',
        writtenCount: writtenTurnovers.length,
        writtenTurnovers,
      });
    }

    case 'crunch': {
      const healed = autoHealProjectContinuityAndStage(project, {
        approveEnvironmentClusters: args.approveAll,
      });
      project = healed.project;
      const scaffoldRes = await writeProjectScaffoldToDisk(args.outDir, project);
      const audit = auditStudioProjectHeadless(project, snapshot.flowMode);
      const writtenTurnovers = await writeEditorialTurnoversToDisk(
        args.outDir,
        project,
        args.sceneNumber ?? 1,
      );
      snapshot = await persistWorkspaceSnapshot(args.workspacePath, snapshot, project);
      const exitCode = args.strictAudit && !audit.passesAll8Rules ? 1 : 0;
      return emit(
        {
          ok: audit.passesAll8Rules,
          subcommand: 'crunch',
          projectId: project.projectId,
          projectTitle: project.projectTitle,
          totalScenes: project.scenes.length,
          totalShots: audit.totalShots,
          singleShotFrame0Count: audit.singleShotFrame0Count,
          twoShotThresholdBridgeCount: audit.twoShotThresholdBridgeCount,
          passesAll8Rules: audit.passesAll8Rules,
          blockerCount: audit.blockerCount,
          scaffold: scaffoldRes,
          turnoverCount: writtenTurnovers.length,
          workspacePath: args.workspacePath,
        },
        exitCode,
      );
    }
  }
}

const isDirectEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]!) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  runHeadlessStudioCli(process.argv.slice(2))
    .then((res) => {
      if (res.exitCode !== 0) {
        process.exitCode = res.exitCode;
      }
    })
    .catch((err) => {
      process.stderr.write(
        `[headlessStudioCrunch] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      process.exitCode = 1;
    });
}
