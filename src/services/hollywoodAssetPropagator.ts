// SPDX-License-Identifier: Apache-2.0
/**
 * Hollywood Assistant Editor Deterministic Auto-Renamer & 135-Scene Project-Wide Propagation Engine.
 *
 * Pure deterministic core (zero DOM globals required for unit tests; accepts raw bytes/file metadata)
 * covering all 6 canonical production ingest lanes across `00_PROJECT/` .. `08_TURNOVER_AND_DISTRIBUTION/`:
 *   1. Character `.png`/`.webp`/`.jpg` Master Plates & Character Reference Bible `.pdf`
 *      -> Auto-propagates across all matching shots in SC001–SC135 for that character & wardrobe/era/clock,
 *         stopping cleanly at scripted wardrobe/era transitions unless `allowCrossWardrobeOverride` is true.
 *   2. Stage / Scene `.png` Master Plates (or `.zip` packs) & Stage Blueprint `.pdf`
 *      -> Maps 1:1 into `01_PLATES/SCENES/<NN_CompoundFolder>/LOC_<subSetId>_<DAY|DUSK|NIGHT>_Master.png`
 *         (or `00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/`) and populates Slot 1 (`location_master`)
 *         + 3D Stage wall textures across EVERY scene sharing that `subSetId` & lighting clock.
 *   3. Per-Shot `SC<NNN>_SH<NN>_StageRef.png` / `_EndStageRef.png`
 *      -> Upgrades `stageFrameTier` to `'approved_2d_keyframe'` without wiping 3D camera/actor coordinates,
 *         and automatically synchronizes BOTH ends of any paired `TB_01`–`TB_48` threshold bridge!
 *   4. Google Flow 4K `.m4v` / `.mp4` Daily Shot Take
 *      -> Auto-renames to `03_OCF_DAILIES/SC<NNN>/SC<NNN>_SH<NN>_T<NN>.m4v` (or `.mp4`), queues in
 *         `05_EDITORIAL_MEZZANINE/_AME_WATCH_INBOX/`, and updates Scene, Act Reel, and Feature readiness.
 *   5. Adobe Media Encoder Up-Res `ProRes 422 .mov` / `422 LT .mov`
 *      -> Matches `SC<NNN>_SH<NN>_T<NN>`, files into `05_EDITORIAL_MEZZANINE/SC<NNN>/SC<NNN>_SH<NN>_T<NN>_ProRes422[LT].mov`,
 *         and promotes the shot from `.m4v` daily to online ProRes mezzanine across Scene, Act, and Feature timelines.
 *   6. Dialogue `.wav` (Dry Booth or Editorial DX), Music Score `.wav`, Scene Cut `.mov`, Act Reel `.mov`,
 *      or Full Feature Picture Lock `.mov`
 *      -> Files into `03_OCF_DAILIES/`, `04_POST_AUDIO/` (strictly out of Google Flow prompts!), or `06_EDITORIAL_CUTS/`,
 *         updating `editorialAssemblyRegistry` and Scene/Act/Feature readiness summaries.
 */

import {
  buildCanonicalActReelRelPath,
  buildCanonicalAmeWatchInboxRelPath,
  buildCanonicalCharacterBiblePdfRelPath,
  buildCanonicalFeatureLockRelPath,
  buildCanonicalFlowDailyRelPath,
  buildCanonicalPlateRelPath,
  buildCanonicalPostDialogueDxRelPath,
  buildCanonicalPostMusicScoreRelPath,
  buildCanonicalProResMezzanineRelPath,
  buildCanonicalSceneContinuityPdfRelPath,
  buildCanonicalSceneCutRelPath,
  buildCanonicalStageBlueprintPdfRelPath,
  buildCanonicalStageRefRelPath,
  buildCanonicalDryDialogueStemRelPath,
  computeFastMediaFingerprint,
  craftSafeFileName,
  parseStudioSlatedFilename,
  resolveNonDestructiveVersionedRelPath,
  type ShotTakeEntry,
} from '../lib/craftNaming';
import {
  HOLLYWOOD_ACT_REEL_BLUEPRINTS,
  STUDIO_COMPOUNDS_16,
  getScenesSharingSubSetAndClock,
  inferLightingClockFromSlugline,
  resolveActReelBlueprintForScene,
  resolveSceneSubSetForScene,
  resolveSubSetByFilenameOrQuery,
  type HollywoodActId,
} from '../lib/sceneSubSetBlueprints135';
import { lookupCanonicalBibleTransitionBridge } from '../lib/stagecraft/craftStageProductionEngine';
import { seedStageLocationForScene } from '../lib/stagecraft/stageCatalogAndSearch';
import {
  linkedPlateToManualSlotLink,
  matchParsedPlatesToProject,
  parseReferencePlateFilename,
  parseShotStageFrameFilename,
} from './plateAutoMatcher';
import type {
  EditorialAssetLinkRecord,
  LinkedReferencePlateRecord,
  LockedShotStageRecord,
  ManualSlotPlateLink,
  ProjectEditorialAssemblyRegistry,
  ProjectPack,
  StageLocationLayoutSpec,
} from '../types/projectPack';
import type { LightingClock } from '../types/promptBubbles';

export type HollywoodDropTargetKind =
  | 'shot'
  | 'scene'
  | 'character'
  | 'act'
  | 'ingredients'
  | 'disk_tree'
  | 'feature_lock';

export interface HollywoodDropContext {
  targetKind: HollywoodDropTargetKind;
  sceneNumber?: number;
  shotId?: string;
  shotNumber?: number;
  characterHandle?: `@${string}`;
  characterName?: string;
  actId?: HollywoodActId;
  subSetId?: string;
  allowCrossWardrobeOverride?: boolean;
  stageInAmeWatchInbox?: boolean;
}

export interface HollywoodIngestFileInput {
  originalName: string;
  bytes: Uint8Array;
  mimeType?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  thumbnailDataUrl?: string;
  thumbnailByteSize?: number;
}

export interface PlannedDiskWriteOp {
  canonicalRelPath: string;
  bytes: Uint8Array;
  fingerprint: string;
  action: 'created' | 'reused_idempotent' | 'versioned_non_destructive';
}

export interface HollywoodIngestedItemSummary {
  originalName: string;
  canonicalRelPath: string;
  lane:
    | 'character_plate'
    | 'character_bible_pdf'
    | 'stage_scene_plate'
    | 'stage_blueprint_pdf'
    | 'scene_continuity_pdf'
    | 'shot_stage_ref'
    | 'flow_daily_ocf'
    | 'ame_prores_mezzanine'
    | 'dry_dialogue_wav'
    | 'post_dialogue_dx_wav'
    | 'post_music_score_wav'
    | 'scene_cut_mov'
    | 'act_reel_mov'
    | 'feature_lock_mov'
    | 'pet_or_prop_plate';
  fingerprint: string;
  dedupeAction: 'created' | 'reused_idempotent' | 'versioned_non_destructive';
  propagatedSceneNumbers: number[];
  propagatedShotIds: string[];
  bridgedShotIds: string[];
  ameWatchInboxRelPath?: string;
  mezzanineCodec?: 'ProRes422' | 'ProRes422LT';
  note: string;
}

export interface HollywoodPropagationBatchResult {
  updatedProject: ProjectPack;
  diskWrites: PlannedDiskWriteOp[];
  items: HollywoodIngestedItemSummary[];
  statusMessage: string;
}

/**
 * Collects all existing `canonicalRelPath -> fingerprint` pairs tracked in the project so
 * `resolveNonDestructiveVersionedRelPath` guarantees 1 MiB head+tail idempotent reuse
 * vs non-destructive `_v02` / `T02` increments.
 */
export function buildProjectFingerprintIndex(
  project: ProjectPack,
  externalFingerprints?: Readonly<Record<string, string>>,
): Record<string, string> {
  const index: Record<string, string> = { ...(externalFingerprints ?? {}) };

  for (const plate of Object.values(project.linkedPlatesById ?? {})) {
    const rel = plate.canonicalRelPath ?? plate.docLink?.relPath;
    const fp = plate.docLink?.fingerprint;
    if (rel && fp) {
      index[rel] = fp;
    }
  }
  for (const locked of Object.values(project.lockedStageShotsByShotId ?? {})) {
    if (locked.startDocLink?.relPath && locked.startDocLink.fingerprint) {
      index[locked.startDocLink.relPath] = locked.startDocLink.fingerprint;
    }
    if (locked.endDocLink?.relPath && locked.endDocLink.fingerprint) {
      index[locked.endDocLink.relPath] = locked.endDocLink.fingerprint;
    }
  }
  for (const takes of Object.values(project.shotTakeLedger ?? {})) {
    for (const tk of takes) {
      if (tk.ocfRelPath && tk.fingerprintHex) {
        index[tk.ocfRelPath] = tk.fingerprintHex;
      }
      if (tk.mezzanineRelPath && tk.fingerprintHex) {
        index[tk.mezzanineRelPath] = tk.fingerprintHex;
      }
    }
  }
  const reg = project.editorialAssemblyRegistry;
  if (reg) {
    for (const rec of Object.values(reg.referenceBiblePdfsByKey ?? {})) {
      index[rec.canonicalRelPath] = rec.fingerprint;
    }
    for (const rec of Object.values(reg.postAudioStemsByKey ?? {})) {
      index[rec.canonicalRelPath] = rec.fingerprint;
    }
    for (const list of Object.values(reg.sceneCutsByScene ?? {})) {
      for (const rec of list) index[rec.canonicalRelPath] = rec.fingerprint;
    }
    for (const list of Object.values(reg.actReelsByActId ?? {})) {
      for (const rec of list ?? []) index[rec.canonicalRelPath] = rec.fingerprint;
    }
    for (const rec of reg.featureLocks ?? []) {
      index[rec.canonicalRelPath] = rec.fingerprint;
    }
  }
  return index;
}

function getFileExtension(name: string): string {
  const clean = name.split(/[/\\]/).pop() ?? name;
  const dot = clean.lastIndexOf('.');
  return dot > 0 ? clean.slice(dot + 1).toLowerCase() : '';
}

function parseShotRefFromNameOrContext(
  filename: string,
  context: HollywoodDropContext,
): { sceneNumber: number; shotNumber: number; shotId: string } | null {
  const match = /SC0*(\d{1,3})[_-]*(?:SH|SHOT)0*(\d{1,3})/i.exec(filename);
  if (match) {
    const sceneNumber = Number.parseInt(match[1]!, 10);
    const shotNumber = Number.parseInt(match[2]!, 10);
    return {
      sceneNumber,
      shotNumber,
      shotId: `SC${String(sceneNumber).padStart(3, '0')}_SH${String(shotNumber).padStart(2, '0')}`,
    };
  }
  if (context.shotId) {
    const ctxMatch = /SC0*(\d{1,3})_SH0*(\d{1,3})/i.exec(context.shotId);
    if (ctxMatch) {
      const sceneNumber = Number.parseInt(ctxMatch[1]!, 10);
      const shotNumber = Number.parseInt(ctxMatch[2]!, 10);
      return {
        sceneNumber,
        shotNumber,
        shotId: `SC${String(sceneNumber).padStart(3, '0')}_SH${String(shotNumber).padStart(2, '0')}`,
      };
    }
  }
  if (typeof context.sceneNumber === 'number' && typeof context.shotNumber === 'number') {
    return {
      sceneNumber: context.sceneNumber,
      shotNumber: context.shotNumber,
      shotId: `SC${String(context.sceneNumber).padStart(3, '0')}_SH${String(context.shotNumber).padStart(2, '0')}`,
    };
  }
  return null;
}

function parseActIdFromFilenameOrContext(
  filename: string,
  context: HollywoodDropContext,
): HollywoodActId | null {
  const upper = filename.toUpperCase();
  if (/(?:^|[^A-Z0-9])ACT[_ -]?0?1(?=$|[^A-Z0-9])/.test(upper)) return 'ACT_01';
  if (/(?:^|[^A-Z0-9])ACT[_ -]?0?2A(?=$|[^A-Z0-9])/.test(upper)) return 'ACT_02A';
  if (/(?:^|[^A-Z0-9])ACT[_ -]?0?2B(?=$|[^A-Z0-9])/.test(upper)) return 'ACT_02B';
  if (/(?:^|[^A-Z0-9])ACT[_ -]?0?3(?=$|[^A-Z0-9])/.test(upper)) return 'ACT_03';
  if (context.targetKind === 'act' && context.actId) return context.actId;
  return null;
}

function resolveCharacterWardrobeTransitionWindow(
  project: ProjectPack,
  matchedHandle: `@${string}` | undefined,
  characterKey: string | undefined,
  candidateScenes: number[],
  allowCrossWardrobeOverride: boolean,
): number[] {
  if (allowCrossWardrobeOverride || candidateScenes.length === 0) {
    return candidateScenes;
  }
  if (!matchedHandle && !characterKey) {
    return candidateScenes;
  }

  // Locate exact manifest look entry to respect scripted wardrobe/era boundaries!
  const manifestHit = project.characterManifest.find(
    (entry) =>
      (matchedHandle && entry.handle.toLowerCase() === matchedHandle.toLowerCase()) ||
      (characterKey && entry.characterKey === characterKey),
  );
  if (manifestHit && manifestHit.sceneNumbers.length > 0) {
    const allowedSet = new Set(manifestHit.sceneNumbers);
    const filtered = candidateScenes.filter((sc) => allowedSet.has(sc));
    if (filtered.length > 0) return filtered;
  }

  // Respect explicit Freddie watchless (SC001..SC027) vs watch/Valverde (SC028..SC108) vs Sierra (SC109..SC129) vs NYC (SC130..SC135) boundaries
  const handleLower = (matchedHandle ?? '').toLowerCase();
  const keyLower = (characterKey ?? '').toLowerCase();
  if (handleLower.includes('freddie') || keyLower.includes('freddie')) {
    if (handleLower.includes('july') || handleLower.includes('watchless') || keyLower === 'freddie_barrio') {
      return candidateScenes.filter((sc) => sc >= 1 && sc <= 27);
    }
    if (handleLower.includes('sierra') || handleLower.includes('mammoth') || keyLower.includes('sierra')) {
      return candidateScenes.filter((sc) => sc >= 109 && sc <= 129);
    }
    if (handleLower.includes('nyc') || handleLower.includes('village') || keyLower.includes('nyc')) {
      return candidateScenes.filter((sc) => sc >= 130 && sc <= 135);
    }
    if (handleLower.includes('valverde') || handleLower.includes('blazer') || keyLower.includes('valverde')) {
      return candidateScenes.filter((sc) => sc >= 28 && sc <= 108);
    }
  }

  return candidateScenes;
}

function getOrCloneRegistry(project: ProjectPack): ProjectEditorialAssemblyRegistry {
  const prev = project.editorialAssemblyRegistry;
  return {
    referenceBiblePdfsByKey: { ...(prev?.referenceBiblePdfsByKey ?? {}) },
    postAudioStemsByKey: { ...(prev?.postAudioStemsByKey ?? {}) },
    sceneCutsByScene: { ...(prev?.sceneCutsByScene ?? {}) },
    actReelsByActId: { ...(prev?.actReelsByActId ?? {}) },
    featureLocks: [...(prev?.featureLocks ?? [])],
  };
}

function extractProjectSlug(projectTitle: string): string {
  const clean = projectTitle
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return clean || 'THE_ME_INSIDE_OF_ME';
}

function parseClockFromFilename(name: string, fallback: LightingClock = 'DAY'): LightingClock {
  const upper = name.toUpperCase();
  if (/(?:^|[_\s-])(NIGHT|NOCTURNAL|MIDNIGHT)(?:[_\s.-]|$)/.test(upper)) return 'NIGHT';
  if (/(?:^|[_\s-])(DUSK|SUNSET|TWILIGHT|GOLDEN)(?:[_\s.-]|$)/.test(upper)) return 'DUSK';
  if (/(?:^|[_\s-])(DAY|MORNING|AFTERNOON)(?:[_\s.-]|$)/.test(upper)) return 'DAY';
  return fallback;
}

/**
 * Pure deterministic Hollywood Assistant Editor ingest & 135-scene project-wide propagation engine.
 * Computes exact canonical destination paths, `1 MiB` head+tail fingerprint deduplication /
 * non-destructive versioning (`_v02` / `T02`), disk write ops, and the updated immutable `ProjectPack`.
 */
export function processHollywoodAssetBatch(params: {
  project: ProjectPack;
  files: readonly HollywoodIngestFileInput[];
  context: HollywoodDropContext;
  existingDiskFingerprints?: Readonly<Record<string, string>>;
}): HollywoodPropagationBatchResult {
  const { files, context } = params;
  const nowIso = new Date().toISOString();
  const projectSlug = extractProjectSlug(params.project.projectTitle);

  let workingProject: ProjectPack = {
    ...params.project,
    updatedAtIso: nowIso,
    linkedPlatesById: { ...(params.project.linkedPlatesById ?? {}) },
    sceneManualSlotLinksByScene: { ...(params.project.sceneManualSlotLinksByScene ?? {}) },
    shotManualSlotLinksByShotId: { ...(params.project.shotManualSlotLinksByShotId ?? {}) },
    lockedStageShotsByShotId: { ...(params.project.lockedStageShotsByShotId ?? {}) },
    stageLocationsByKey: { ...(params.project.stageLocationsByKey ?? {}) },
    shotTakeLedger: { ...(params.project.shotTakeLedger ?? {}) },
    completedShotIds: { ...(params.project.completedShotIds ?? {}) },
    editorialAssemblyRegistry: getOrCloneRegistry(params.project),
  };

  const fingerprintIndex = buildProjectFingerprintIndex(
    workingProject,
    params.existingDiskFingerprints,
  );
  const diskWrites: PlannedDiskWriteOp[] = [];
  const items: HollywoodIngestedItemSummary[] = [];

  for (const file of files) {
    const ext = getFileExtension(file.originalName);
    const fingerprint = computeFastMediaFingerprint(file.bytes);
    const leafClean = craftSafeFileName(file.originalName.split(/[/\\]/).pop() ?? file.originalName);

    // =========================================================================
    // LANE A: PDF Reference Bibles (Character Sheets, 4-Wall Stage Blueprints, Scene Continuity)
    // =========================================================================
    if (ext === 'pdf') {
      const reg = workingProject.editorialAssemblyRegistry!;
      const lower = leafClean.toLowerCase();

      // A1. Scene Continuity PDF (`SC<NNN>`)
      const scContMatch = /\bSC0*(\d{1,3})\b/i.exec(leafClean);
      if (
        (scContMatch && /(continuity|storyboard|all[_ -]?shots|scene)/i.test(lower)) ||
        (context.targetKind === 'scene' && typeof context.sceneNumber === 'number' && !/stage|blueprint|4wall/i.test(lower))
      ) {
        const scNum = scContMatch
          ? Number.parseInt(scContMatch[1]!, 10)
          : context.sceneNumber ?? 1;
        const baseRel = buildCanonicalSceneContinuityPdfRelPath(scNum);
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });
        const assetKey = `scene_continuity_SC${String(scNum).padStart(3, '0')}`;
        reg.referenceBiblePdfsByKey![assetKey] = {
          assetKey,
          canonicalRelPath: resolved.relPath,
          originalFilename: file.originalName,
          kind: 'scene_continuity_pdf',
          version: resolved.version,
          byteSize: file.bytes.byteLength,
          fingerprint,
          sceneNumber: scNum,
          updatedAtIso: nowIso,
        };
        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'scene_continuity_pdf',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: [scNum],
          propagatedShotIds: [],
          bridgedShotIds: [],
          note: `Filed Scene ${String(scNum).padStart(3, '0')} continuity & storyboard PDF.`,
        });
        continue;
      }

      // A2. Stage / 4-Wall Blueprint PDF (never hijack Character Reference Sheets whose surname matches a compound like "Flores")
      const isExplicitCharacterPdf =
        context.targetKind === 'character' ||
        (/(character|char[_ -]?sheet|cast|wardrobe)/i.test(lower) &&
          !/(stage|blueprint|4wall|floorplan)/i.test(lower));
      const stageNumMatch = /\bSTAGE[_ -]?0*(\d{1,2})\b/i.exec(leafClean);
      const matchedSubSet = resolveSubSetByFilenameOrQuery(leafClean, context.sceneNumber);
      if (
        !isExplicitCharacterPdf &&
        (stageNumMatch ||
          /(stage|blueprint|4wall|floorplan|compound|location|house|dorm|campus|valverde|flores)/i.test(lower))
      ) {
        const compound =
          (stageNumMatch
            ? STUDIO_COMPOUNDS_16.find(
                (c) => c.compoundIndex === Number.parseInt(stageNumMatch[1]!, 10),
              )
            : null) ??
          (matchedSubSet
            ? STUDIO_COMPOUNDS_16.find((c) => c.compoundIndex === matchedSubSet.compoundIndex)
            : null) ??
          STUDIO_COMPOUNDS_16[0]!;
        const baseRel = buildCanonicalStageBlueprintPdfRelPath(
          compound.compoundIndex,
          compound.compoundSlug,
        );
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });
        const compoundScenes = workingProject.scenes
          .filter((s) => compound.locationKeys.includes(s.locationKey))
          .map((s) => s.sceneNumber);
        const assetKey = `stage_blueprint_${compound.compoundCode}_${compound.compoundSlug}`;
        reg.referenceBiblePdfsByKey![assetKey] = {
          assetKey,
          canonicalRelPath: resolved.relPath,
          originalFilename: file.originalName,
          kind: 'stage_blueprint_pdf',
          version: resolved.version,
          byteSize: file.bytes.byteLength,
          fingerprint,
          subjectSlug: compound.compoundSlug,
          updatedAtIso: nowIso,
        };
        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'stage_blueprint_pdf',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: compoundScenes,
          propagatedShotIds: [],
          bridgedShotIds: [],
          note: `Filed Stage ${compound.compoundCode} (${compound.displayName}) 4-wall blueprint PDF across ${compoundScenes.length} scenes.`,
        });
        continue;
      }

      // A3. Character Reference Sheet Bible PDF
      const charMatch =
        context.characterName ||
        Object.values(workingProject.charactersByKey).find((c) => {
          const firstToken = c.characterName.split(/\s+/)[0]?.toLowerCase() ?? '';
          return firstToken.length >= 3 && lower.includes(firstToken);
        })?.characterName ||
        leafClean.replace(/\.pdf$/i, '').replace(/[_-]?(character|reference|sheets?)+$/gi, '');
      const baseRel = buildCanonicalCharacterBiblePdfRelPath(charMatch || 'Character');
      const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
      fingerprintIndex[resolved.relPath] = fingerprint;
      diskWrites.push({
        canonicalRelPath: resolved.relPath,
        bytes: file.bytes,
        fingerprint,
        action: resolved.action,
      });
      const matchingCharKeys = Object.values(workingProject.charactersByKey)
        .filter((c) => c.characterName.toLowerCase().includes((charMatch || '').toLowerCase().split(/\s+/)[0] ?? '___'))
        .map((c) => c.key);
      const matchingScenes = workingProject.scenes
        .filter((s) => s.characterKeys.some((k) => matchingCharKeys.includes(k)))
        .map((s) => s.sceneNumber);
      const assetKey = `char_bible_${craftSafeFileName(charMatch || 'Character')}`;
      reg.referenceBiblePdfsByKey![assetKey] = {
        assetKey,
        canonicalRelPath: resolved.relPath,
        originalFilename: file.originalName,
        kind: 'character_bible_pdf',
        version: resolved.version,
        byteSize: file.bytes.byteLength,
        fingerprint,
        subjectSlug: charMatch,
        updatedAtIso: nowIso,
      };
      items.push({
        originalName: file.originalName,
        canonicalRelPath: resolved.relPath,
        lane: 'character_bible_pdf',
        fingerprint,
        dedupeAction: resolved.action,
        propagatedSceneNumbers: matchingScenes,
        propagatedShotIds: [],
        bridgedShotIds: [],
        note: `Filed ${charMatch} Reference Bible PDF (${matchingScenes.length} linked scenes).`,
      });
      continue;
    }

    // =========================================================================
    // LANE B: Audio Stems (.wav) — Dry Booth Dialogue vs Editorial DX vs Music Score
    // =========================================================================
    if (ext === 'wav') {
      const reg = workingProject.editorialAssemblyRegistry!;
      const lower = leafClean.toLowerCase();
      const shotRef = parseShotRefFromNameOrContext(leafClean, context);

      // B1. Music Score (`MX_<CueNN>_<CueTitleSlug>.wav`) — strictly editorial only, NEVER emitted to Flow!
      const mxMatch = /^MX[_ -]?0*(\d{1,3})[_ -]*(.+)\.wav$/i.exec(leafClean);
      if (mxMatch || /(?:^|[_-])(music|score|mx|cue)(?:[_.-]|$)/i.test(lower)) {
        const cueNum = mxMatch ? Number.parseInt(mxMatch[1]!, 10) : Object.keys(reg.postAudioStemsByKey ?? {}).length + 1;
        const cueTitle = mxMatch
          ? mxMatch[2]!
          : leafClean.replace(/\.wav$/i, '').replace(/^(?:mx|music|score|cue)[_-]*/i, '') || 'ScoreCue';
        const baseRel = buildCanonicalPostMusicScoreRelPath(cueNum, cueTitle);
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });
        const assetKey = `music_${resolved.relPath}`;
        reg.postAudioStemsByKey![assetKey] = {
          assetKey,
          canonicalRelPath: resolved.relPath,
          originalFilename: file.originalName,
          kind: 'post_music_score_wav',
          version: resolved.version,
          byteSize: file.bytes.byteLength,
          fingerprint,
          subjectSlug: cueTitle,
          updatedAtIso: nowIso,
        };
        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'post_music_score_wav',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: [],
          propagatedShotIds: [],
          bridgedShotIds: [],
          note: `Filed Premiere Pro editorial music stem (kept strictly out of Google Flow prompts).`,
        });
        continue;
      }

      // B2. Editorial Post Dialogue DX (`SC<NNN>_SH<NN>_<CharacterSlug>_DX.wav`)
      if (shotRef && /_DX\.wav$/i.test(leafClean)) {
        const charMatch = /SH\d+_([A-Za-z0-9_]+)_DX\.wav$/i.exec(leafClean);
        const charSlug = charMatch?.[1] ?? context.characterName ?? 'Dialogue';
        const baseRel = buildCanonicalPostDialogueDxRelPath(
          shotRef.sceneNumber,
          shotRef.shotNumber,
          charSlug,
        );
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });
        const assetKey = `dx_${shotRef.shotId}_${charSlug}`;
        reg.postAudioStemsByKey![assetKey] = {
          assetKey,
          canonicalRelPath: resolved.relPath,
          originalFilename: file.originalName,
          kind: 'post_dialogue_dx_wav',
          version: resolved.version,
          byteSize: file.bytes.byteLength,
          fingerprint,
          sceneNumber: shotRef.sceneNumber,
          shotId: shotRef.shotId,
          subjectSlug: charSlug,
          updatedAtIso: nowIso,
        };
        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'post_dialogue_dx_wav',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: [shotRef.sceneNumber],
          propagatedShotIds: [shotRef.shotId],
          bridgedShotIds: [],
          note: `Filed editorial DX dialogue master for ${shotRef.shotId} (${charSlug}).`,
        });
        continue;
      }

      // B3. Dry Booth Dialogue Stem (`03_OCF_DAILIES/SC<NNN>/SC<NNN>_SH<NN>_VO_DryBooth.wav`)
      const targetShot = shotRef ?? {
        sceneNumber: context.sceneNumber ?? 1,
        shotNumber: context.shotNumber ?? 1,
        shotId: `SC${String(context.sceneNumber ?? 1).padStart(3, '0')}_SH${String(context.shotNumber ?? 1).padStart(2, '0')}`,
      };
      const baseRel = buildCanonicalDryDialogueStemRelPath(
        targetShot.sceneNumber,
        targetShot.shotNumber,
      );
      const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
      fingerprintIndex[resolved.relPath] = fingerprint;
      diskWrites.push({
        canonicalRelPath: resolved.relPath,
        bytes: file.bytes,
        fingerprint,
        action: resolved.action,
      });

      const existingTakes = workingProject.shotTakeLedger![targetShot.shotId];
      if (existingTakes && existingTakes.length > 0) {
        workingProject.shotTakeLedger![targetShot.shotId] = existingTakes.map((t) =>
          t.circled ? { ...t, dryDialogueStemRelPath: resolved.relPath } : t,
        );
      }
      const assetKey = `dry_vo_${targetShot.shotId}`;
      reg.postAudioStemsByKey![assetKey] = {
        assetKey,
        canonicalRelPath: resolved.relPath,
        originalFilename: file.originalName,
        kind: 'dry_dialogue_wav',
        version: resolved.version,
        byteSize: file.bytes.byteLength,
        fingerprint,
        sceneNumber: targetShot.sceneNumber,
        shotId: targetShot.shotId,
        updatedAtIso: nowIso,
      };
      items.push({
        originalName: file.originalName,
        canonicalRelPath: resolved.relPath,
        lane: 'dry_dialogue_wav',
        fingerprint,
        dedupeAction: resolved.action,
        propagatedSceneNumbers: [targetShot.sceneNumber],
        propagatedShotIds: [targetShot.shotId],
        bridgedShotIds: [],
        note: `Filed 48 kHz isolated Dry Booth dialogue stem for ${targetShot.shotId}.`,
      });
      continue;
    }

    // =========================================================================
    // LANE C: Video Files (.m4v / .mp4 / .mov / .mxf)
    // =========================================================================
    if (ext === 'm4v' || ext === 'mp4' || ext === 'mov' || ext === 'mxf') {
      const reg = workingProject.editorialAssemblyRegistry!;
      const lower = leafClean.toLowerCase();

      // C1. Full Feature Picture Lock (`06_EDITORIAL_CUTS/03_FEATURE_PICTURE_LOCK/`)
      if (
        context.targetKind === 'feature_lock' ||
        /(full[_ -]?feature|picture[_ -]?lock|feature[_ -]?lock|master[_ -]?lock)/i.test(lower)
      ) {
        const baseRel = buildCanonicalFeatureLockRelPath(1, projectSlug);
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });
        const rec: EditorialAssetLinkRecord = {
          assetKey: `feature_lock_v${String(resolved.version).padStart(2, '0')}`,
          canonicalRelPath: resolved.relPath,
          originalFilename: file.originalName,
          kind: 'feature_lock_mov',
          version: resolved.version,
          byteSize: file.bytes.byteLength,
          fingerprint,
          updatedAtIso: nowIso,
        };
        reg.featureLocks = [
          ...(reg.featureLocks ?? []).filter((r) => r.canonicalRelPath !== resolved.relPath),
          rec,
        ];
        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'feature_lock_mov',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: workingProject.scenes.map((s) => s.sceneNumber),
          propagatedShotIds: [],
          bridgedShotIds: [],
          note: `Filed Full Feature Picture Lock v${String(resolved.version).padStart(2, '0')}.`,
        });
        continue;
      }

      // C2. Act Reel Cut (`06_EDITORIAL_CUTS/02_ACT_REELS/ACT_.../`)
      const actHit = parseActIdFromFilenameOrContext(leafClean, context);
      if (actHit && (ext === 'mov' || /(act[_ -]?0?[123]|reel|cut)/i.test(lower))) {
        const baseRel = buildCanonicalActReelRelPath(actHit, 1, projectSlug);
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });
        const actBlueprint = HOLLYWOOD_ACT_REEL_BLUEPRINTS.find((a) => a.actId === actHit)!;
        const actScenes = workingProject.scenes
          .filter((s) => s.sceneNumber >= actBlueprint.startScene && s.sceneNumber <= actBlueprint.endScene)
          .map((s) => s.sceneNumber);
        const rec: EditorialAssetLinkRecord = {
          assetKey: `act_reel_${actHit}_v${String(resolved.version).padStart(2, '0')}`,
          canonicalRelPath: resolved.relPath,
          originalFilename: file.originalName,
          kind: 'act_reel_mov',
          version: resolved.version,
          byteSize: file.bytes.byteLength,
          fingerprint,
          actId: actHit,
          updatedAtIso: nowIso,
        };
        const prevActList = reg.actReelsByActId![actHit] ?? [];
        reg.actReelsByActId![actHit] = [
          ...prevActList.filter((r) => r.canonicalRelPath !== resolved.relPath),
          rec,
        ];
        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'act_reel_mov',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: actScenes,
          propagatedShotIds: [],
          bridgedShotIds: [],
          note: `Filed ${actBlueprint.label} Assembly Cut v${String(resolved.version).padStart(2, '0')}.`,
        });
        continue;
      }

      // C3. Scene Cut Assembly (`06_EDITORIAL_CUTS/01_SCENE_CUTS/SC<NNN>/SC<NNN>_SceneCut_v<NN>.mov`)
      const sceneCutScMatch = /SC0*(\d{1,3})/i.exec(leafClean);
      const isShotLevel = /(?:SH|SHOT)0*\d+/i.test(leafClean) || context.targetKind === 'shot';
      if (
        !isShotLevel &&
        (context.targetKind === 'scene' || /(scenecut|scene[_ -]?cut|assembly)/i.test(lower)) &&
        (sceneCutScMatch || typeof context.sceneNumber === 'number')
      ) {
        const scNum = sceneCutScMatch
          ? Number.parseInt(sceneCutScMatch[1]!, 10)
          : context.sceneNumber ?? 1;
        const baseRel = buildCanonicalSceneCutRelPath(scNum, 1);
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });
        const actBlueprint = resolveActReelBlueprintForScene(scNum);
        const rec: EditorialAssetLinkRecord = {
          assetKey: `scene_cut_SC${String(scNum).padStart(3, '0')}_v${String(resolved.version).padStart(2, '0')}`,
          canonicalRelPath: resolved.relPath,
          originalFilename: file.originalName,
          kind: 'scene_cut_mov',
          version: resolved.version,
          byteSize: file.bytes.byteLength,
          fingerprint,
          sceneNumber: scNum,
          actId: actBlueprint.actId,
          updatedAtIso: nowIso,
        };
        const prevScList = reg.sceneCutsByScene![scNum] ?? [];
        reg.sceneCutsByScene![scNum] = [
          ...prevScList.filter((r) => r.canonicalRelPath !== resolved.relPath),
          rec,
        ];
        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'scene_cut_mov',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: [scNum],
          propagatedShotIds: [],
          bridgedShotIds: [],
          note: `Filed SC${String(scNum).padStart(3, '0')} Scene Cut v${String(resolved.version).padStart(2, '0')} (${actBlueprint.actCode}).`,
        });
        continue;
      }

      // C4. AME Up-Res Apple ProRes 422 / 422 LT `.mov` Mezzanine Promotion
      const slated = parseStudioSlatedFilename(leafClean);
      const shotRef = slated
        ? {
            sceneNumber: slated.sceneNumber,
            shotNumber: slated.shotNumber,
            shotId: slated.shotId,
          }
        : parseShotRefFromNameOrContext(leafClean, context) ?? {
            sceneNumber: context.sceneNumber ?? 1,
            shotNumber: context.shotNumber ?? 1,
            shotId: `SC${String(context.sceneNumber ?? 1).padStart(3, '0')}_SH${String(context.shotNumber ?? 1).padStart(2, '0')}`,
          };

      const isMezzanineDrop =
        ext === 'mov' ||
        ext === 'mxf' ||
        slated?.tier === 'mezzanine' ||
        /prores/i.test(lower);

      if (isMezzanineDrop) {
        const variant: 'ProRes422' | 'ProRes422LT' =
          slated?.mezzanineCodec ?? (/422[_ -]?lt/i.test(lower) ? 'ProRes422LT' : 'ProRes422');
        const existingTakes = workingProject.shotTakeLedger![shotRef.shotId] ?? [];
        const takeNum =
          slated?.takeNumber ??
          existingTakes.find((t) => t.circled)?.take ??
          (existingTakes.length > 0 ? existingTakes[existingTakes.length - 1]!.take : 1);

        const baseRel = buildCanonicalProResMezzanineRelPath(
          shotRef.sceneNumber,
          shotRef.shotNumber,
          takeNum,
          variant,
        );
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });

        let matchedExisting = false;
        const nextTakes: ShotTakeEntry[] = existingTakes.map((t) => {
          if (t.take === takeNum) {
            matchedExisting = true;
            return {
              ...t,
              circled: true,
              mezzanineRelPath: resolved.relPath,
              queuedForTranscode: false,
              fingerprintHex: t.fingerprintHex ?? fingerprint,
              width: file.width ?? t.width ?? 3840,
              height: file.height ?? t.height ?? 2160,
              durationSec: file.durationSec ?? t.durationSec,
            };
          }
          return { ...t, circled: false };
        });

        if (!matchedExisting) {
          nextTakes.push({
            take: takeNum,
            circled: true,
            ocfRelPath: buildCanonicalFlowDailyRelPath(
              shotRef.sceneNumber,
              shotRef.shotNumber,
              takeNum,
              'm4v',
            ),
            mezzanineRelPath: resolved.relPath,
            queuedForTranscode: false,
            durationSec: file.durationSec ?? 15.0,
            width: file.width ?? 3840,
            height: file.height ?? 2160,
            byteSize: file.bytes.byteLength,
            fingerprintHex: fingerprint,
            createdAtIso: nowIso,
            thumbDataUrl: file.thumbnailDataUrl || undefined,
          });
        }

        workingProject.shotTakeLedger![shotRef.shotId] = nextTakes;
        workingProject.completedShotIds[shotRef.shotId] = true;

        const actBlueprint = resolveActReelBlueprintForScene(shotRef.sceneNumber);
        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'ame_prores_mezzanine',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: [shotRef.sceneNumber],
          propagatedShotIds: [shotRef.shotId],
          bridgedShotIds: [],
          mezzanineCodec: variant,
          note: `Promoted ${shotRef.shotId} T${String(takeNum).padStart(2, '0')} to ${variant} online master across Scene ${String(shotRef.sceneNumber).padStart(3, '0')}, ${actBlueprint.actCode}, and Full Feature Premiere XML/OTIO.`,
        });
        continue;
      }

      // C5. Google Flow 4K Daily Shot Take (`.m4v` / `.mp4`) -> `03_OCF_DAILIES/SC<NNN>/` + `_AME_WATCH_INBOX/`
      const existingTakes = workingProject.shotTakeLedger![shotRef.shotId] ?? [];
      // Idempotent check: if exact fingerprint already exists on one of this shot's takes, reuse it!
      const duplicateTake = existingTakes.find((t) => t.fingerprintHex === fingerprint);
      const dailyExt = ext === 'mp4' ? 'mp4' : 'm4v';

      let takeNum: number;
      let ocfRelPath: string;
      let dedupeAction: 'created' | 'reused_idempotent' | 'versioned_non_destructive';

      if (duplicateTake) {
        takeNum = duplicateTake.take;
        ocfRelPath = duplicateTake.ocfRelPath;
        dedupeAction = 'reused_idempotent';
      } else {
        const candidateTake =
          slated?.takeNumber ??
          (existingTakes.length > 0 ? Math.max(...existingTakes.map((t) => t.take)) + 1 : 1);
        const baseRel = buildCanonicalFlowDailyRelPath(
          shotRef.sceneNumber,
          shotRef.shotNumber,
          candidateTake,
          dailyExt,
        );
        const resolved = resolveNonDestructiveVersionedRelPath(
          baseRel,
          fingerprint,
          fingerprintIndex,
          'take',
        );
        takeNum = resolved.takeNumber ?? candidateTake;
        ocfRelPath = resolved.relPath;
        dedupeAction = resolved.action;
      }

      fingerprintIndex[ocfRelPath] = fingerprint;
      diskWrites.push({
        canonicalRelPath: ocfRelPath,
        bytes: file.bytes,
        fingerprint,
        action: dedupeAction,
      });

      const shouldQueueAme = context.stageInAmeWatchInbox !== false;
      const ameWatchRelPath = shouldQueueAme
        ? buildCanonicalAmeWatchInboxRelPath(
            shotRef.sceneNumber,
            shotRef.shotNumber,
            takeNum,
            dailyExt,
          )
        : undefined;

      if (ameWatchRelPath && dedupeAction !== 'reused_idempotent') {
        diskWrites.push({
          canonicalRelPath: ameWatchRelPath,
          bytes: file.bytes,
          fingerprint,
          action: 'created',
        });
      }

      const nextTakes: ShotTakeEntry[] = duplicateTake
        ? existingTakes.map((t) => ({
            ...t,
            circled: t.take === takeNum,
            queuedForTranscode: t.take === takeNum ? shouldQueueAme && !t.mezzanineRelPath : t.queuedForTranscode,
          }))
        : [
            ...existingTakes.map((t) => ({ ...t, circled: false })),
            {
              take: takeNum,
              circled: true,
              ocfRelPath,
              queuedForTranscode: shouldQueueAme,
              durationSec: file.durationSec ?? 15.0,
              width: file.width ?? 3840,
              height: file.height ?? 2160,
              byteSize: file.bytes.byteLength,
              fingerprintHex: fingerprint,
              createdAtIso: nowIso,
              thumbDataUrl: file.thumbnailDataUrl || undefined,
            },
          ];

      workingProject.shotTakeLedger![shotRef.shotId] = nextTakes;
      workingProject.completedShotIds[shotRef.shotId] = true;

      const actBlueprint = resolveActReelBlueprintForScene(shotRef.sceneNumber);
      items.push({
        originalName: file.originalName,
        canonicalRelPath: ocfRelPath,
        lane: 'flow_daily_ocf',
        fingerprint,
        dedupeAction,
        propagatedSceneNumbers: [shotRef.sceneNumber],
        propagatedShotIds: [shotRef.shotId],
        bridgedShotIds: [],
        ameWatchInboxRelPath: ameWatchRelPath,
        note:
          dedupeAction === 'reused_idempotent'
            ? `Reused identical ${shotRef.shotId} T${String(takeNum).padStart(2, '0')} OCF daily (1 MiB fingerprint match).`
            : `Filed ${shotRef.shotId} ★ T${String(takeNum).padStart(2, '0')} into 03_OCF_DAILIES${ameWatchRelPath ? ' & queued in _AME_WATCH_INBOX' : ''} (${actBlueprint.actCode}).`,
      });
      continue;
    }

    // =========================================================================
    // LANE D: Image Plates (.png / .jpg / .jpeg / .webp)
    // =========================================================================
    if (ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp') {
      // D1. Per-Shot StageRef (`SC<NNN>_SH<NN>_StageRef.png` / `_EndStageRef.png`)
      const stageHit = parseShotStageFrameFilename(file.originalName);
      if (stageHit || (context.targetKind === 'shot' && context.shotId && /(stageref|frame0|keyframe)/i.test(leafClean))) {
        const parsedShot = stageHit ?? (() => {
          const ref = parseShotRefFromNameOrContext(leafClean, context)!;
          return {
            shotId: ref.shotId,
            sceneNumber: ref.sceneNumber,
            shotNumber: ref.shotNumber,
            variant: /end/i.test(leafClean) ? ('end' as const) : ('start' as const),
          };
        })();

        const baseRel = buildCanonicalStageRefRelPath(
          parsedShot.sceneNumber,
          parsedShot.shotNumber,
          parsedShot.variant,
        );
        const resolved = resolveNonDestructiveVersionedRelPath(baseRel, fingerprint, fingerprintIndex, 'version');
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });

        const docLink = {
          relPath: resolved.relPath,
          fingerprint,
          byteSize: file.bytes.byteLength,
          width: file.width ?? 3840,
          height: file.height ?? 2160,
          isPlaceholder: false,
          stageFrameTier: 'approved_2d_keyframe' as const,
          updatedAtIso: nowIso,
        };

        const existingLocked = workingProject.lockedStageShotsByShotId![parsedShot.shotId];
        const bridge =
          workingProject.twoShotTransitionBridgesByShotId?.[parsedShot.shotId] ??
          lookupCanonicalBibleTransitionBridge(parsedShot.shotId);

        const baseLocked: LockedShotStageRecord = existingLocked
          ? { ...existingLocked }
          : {
              shotId: parsedShot.shotId,
              sceneNumber: parsedShot.sceneNumber,
              shotNumber: parsedShot.shotNumber,
              activeZoneKey: `scene_${String(parsedShot.sceneNumber).padStart(3, '0')}_zone_main`,
              stageFrameTier: 'approved_2d_keyframe',
              flowInputMode: bridge ? 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' : 'FRAMES_SINGLE_SHOT_LOCK',
              transitionBridge: bridge ?? null,
              flowVoiceCarryoverHandles: [],
              camera: {
                focalMm: 35,
                markA: { pos: [0, 1.6, 4.2], target: [0, 1.4, 0] },
                markB: { pos: [0, 1.6, 4.0], target: [0, 1.4, 0] },
                cutawayEnabled: true,
                noCutInClampEnabled: true,
              },
              actors: [],
              stageProps: [],
              startStageRefRelPath: resolved.relPath,
              thumbnailDataUrl: file.thumbnailDataUrl ?? '',
              plainStagingOverrideLine: `${parsedShot.shotId} locked to approved 2D Frame 0 (${resolved.relPath}).`,
              nanoBananaKeyframePrompt: '',
              lockedAtIso: nowIso,
            };

        // Preserve existing 3D camera, actor & prop coordinates untouched while upgrading stageFrameTier!
        if (parsedShot.variant === 'end') {
          workingProject.lockedStageShotsByShotId![parsedShot.shotId] = {
            ...baseLocked,
            stageFrameTier: 'approved_2d_keyframe',
            endStageRefRelPath: resolved.relPath,
            endDocLink: docLink,
            lockedAtIso: nowIso,
          };
        } else {
          workingProject.lockedStageShotsByShotId![parsedShot.shotId] = {
            ...baseLocked,
            stageFrameTier: 'approved_2d_keyframe',
            startStageRefRelPath: resolved.relPath,
            startDocLink: docLink,
            thumbnailDataUrl: file.thumbnailDataUrl || baseLocked.thumbnailDataUrl,
            lockedAtIso: nowIso,
          };
        }

        // Automatically synchronize BOTH ends of any paired `TB_01`–`TB_48` two-shot threshold bridge!
        const bridgedShotIds: string[] = [];
        const bridgePartner = (() => {
          if (bridge && bridge.departureShotId === parsedShot.shotId && parsedShot.variant === 'end') {
            return {
              partnerShotId: bridge.arrivalShotId,
              partnerSceneNumber: bridge.arrivalSceneNumber,
              partnerShotNumber: bridge.arrivalShotNumber,
              partnerSide: 'start' as const,
              bridge,
            };
          }
          // Check if this shot is the arrival shot of a bridge -> update departure's end frame!
          for (const b of Object.values(workingProject.twoShotTransitionBridgesByShotId ?? {})) {
            if (b.arrivalShotId === parsedShot.shotId && parsedShot.variant === 'start') {
              return {
                partnerShotId: b.departureShotId,
                partnerSceneNumber: b.departureSceneNumber,
                partnerShotNumber: b.departureShotNumber,
                partnerSide: 'end' as const,
                bridge: b,
              };
            }
          }
          // Also check canonical 48 threshold bridges by preceding shot id
          if (parsedShot.variant === 'start' && parsedShot.shotNumber > 1) {
            const prevShotId = `SC${String(parsedShot.sceneNumber).padStart(3, '0')}_SH${String(parsedShot.shotNumber - 1).padStart(2, '0')}`;
            const prevBridge = lookupCanonicalBibleTransitionBridge(prevShotId);
            if (prevBridge && prevBridge.arrivalShotId === parsedShot.shotId) {
              return {
                partnerShotId: prevBridge.departureShotId,
                partnerSceneNumber: prevBridge.departureSceneNumber,
                partnerShotNumber: prevBridge.departureShotNumber,
                partnerSide: 'end' as const,
                bridge: prevBridge,
              };
            }
          }
          return null;
        })();

        if (bridgePartner) {
          bridgedShotIds.push(bridgePartner.partnerShotId);
          const partnerPrev = workingProject.lockedStageShotsByShotId![bridgePartner.partnerShotId];
          const partnerBridge =
            workingProject.twoShotTransitionBridgesByShotId?.[bridgePartner.partnerShotId] ??
            lookupCanonicalBibleTransitionBridge(bridgePartner.partnerShotId) ??
            bridgePartner.bridge;
          const partnerBase: LockedShotStageRecord = partnerPrev
            ? {
                ...partnerPrev,
                flowInputMode: 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE',
                transitionBridge: partnerPrev.transitionBridge ?? partnerBridge ?? null,
              }
            : {
                shotId: bridgePartner.partnerShotId,
                sceneNumber: bridgePartner.partnerSceneNumber,
                shotNumber: bridgePartner.partnerShotNumber,
                activeZoneKey: `scene_${String(bridgePartner.partnerSceneNumber).padStart(3, '0')}_zone_main`,
                stageFrameTier: 'approved_2d_keyframe',
                flowInputMode: 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE',
                transitionBridge: partnerBridge ?? null,
                flowVoiceCarryoverHandles: [],
                camera: {
                  focalMm: 35,
                  markA: { pos: [0, 1.6, 4.2], target: [0, 1.4, 0] },
                  markB: { pos: [0, 1.6, 4.0], target: [0, 1.4, 0] },
                  cutawayEnabled: true,
                  noCutInClampEnabled: true,
                },
                actors: [],
                stageProps: [],
                startStageRefRelPath: buildCanonicalStageRefRelPath(
                  bridgePartner.partnerSceneNumber,
                  bridgePartner.partnerShotNumber,
                  'start',
                ),
                thumbnailDataUrl: file.thumbnailDataUrl ?? '',
                plainStagingOverrideLine: `${bridgePartner.partnerShotId} bridge-synced with ${parsedShot.shotId}.`,
                nanoBananaKeyframePrompt: '',
                lockedAtIso: nowIso,
              };

          if (bridgePartner.partnerSide === 'end') {
            workingProject.lockedStageShotsByShotId![bridgePartner.partnerShotId] = {
              ...partnerBase,
              stageFrameTier: 'approved_2d_keyframe',
              endStageRefRelPath: resolved.relPath,
              endDocLink: docLink,
              lockedAtIso: nowIso,
            };
          } else {
            workingProject.lockedStageShotsByShotId![bridgePartner.partnerShotId] = {
              ...partnerBase,
              stageFrameTier: 'approved_2d_keyframe',
              startStageRefRelPath: resolved.relPath,
              startDocLink: docLink,
              thumbnailDataUrl: file.thumbnailDataUrl || partnerBase.thumbnailDataUrl,
              lockedAtIso: nowIso,
            };
          }
        }

        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'shot_stage_ref',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: [parsedShot.sceneNumber],
          propagatedShotIds: [parsedShot.shotId, ...bridgedShotIds],
          bridgedShotIds,
          note:
            bridgedShotIds.length > 0
              ? `Upgraded ${parsedShot.shotId} to Approved Frame 0 & synced paired threshold bridge partner ${bridgedShotIds.join(', ')}.`
              : `Upgraded ${parsedShot.shotId} to Approved Frame 0 (3D camera & blocking preserved).`,
        });
        continue;
      }

      // D2. Master Reference Plate (Character, Stage/Scene Sub-Set, Pet, or Vehicle/Prop)
      const parsedPlate = parseReferencePlateFilename(file.originalName);
      const matchedPlate = matchParsedPlatesToProject([parsedPlate], workingProject)[0]!;

      const isSceneOrLocation =
        matchedPlate.assetType === 'location' ||
        matchedPlate.assetType === 'environment_layer' ||
        context.targetKind === 'scene' ||
        Boolean(context.subSetId);
      const isCharacter =
        !isSceneOrLocation &&
        (matchedPlate.assetType === 'character' || context.targetKind === 'character');
      const isPet = !isSceneOrLocation && matchedPlate.assetType === 'pet';

      let canonicalRelPathBase: string;
      let propagatedScenes: number[] = [];
      let lane: HollywoodIngestedItemSummary['lane'];
      let note = '';

      if (isSceneOrLocation) {
        const subSet =
          (context.subSetId
            ? resolveSubSetByFilenameOrQuery(context.subSetId, context.sceneNumber)
            : null) ??
          resolveSubSetByFilenameOrQuery(file.originalName, context.sceneNumber) ??
          resolveSceneSubSetForScene(context.sceneNumber ?? matchedPlate.resolvedSceneNumbers[0] ?? 1);
        const clock: LightingClock =
          matchedPlate.lightingClock !== 'OUTFIT'
            ? matchedPlate.lightingClock
            : parseClockFromFilename(file.originalName, subSet.lightingClocks[0] ?? 'DAY');

        canonicalRelPathBase = buildCanonicalPlateRelPath({
          category: 'scene',
          subject: subSet.subSetId,
          clock,
          compoundFolder: subSet.compoundFolder,
          ext: 'png',
        });

        const resolved = resolveNonDestructiveVersionedRelPath(
          canonicalRelPathBase,
          fingerprint,
          fingerprintIndex,
          'version',
        );
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });

        // Propagate across ALL scenes in the 135-scene film sharing this `subSetId` + lighting clock!
        propagatedScenes = getScenesSharingSubSetAndClock(
          subSet.subSetId,
          clock,
          workingProject.scenes,
        );
        if (propagatedScenes.length === 0) {
          propagatedScenes =
            matchedPlate.resolvedSceneNumbers.length > 0
              ? matchedPlate.resolvedSceneNumbers
              : subSet.sceneNumbers;
        }

        const plateId = `loc_${subSet.subSetId.toLowerCase()}_${clock.toLowerCase()}`;
        const handleForPlate: `@${string}` =
          matchedPlate.matchedHandle ?? (`@LOC_${subSet.subSetId}` as `@${string}`);

        const record: LinkedReferencePlateRecord = {
          plateId,
          assetId: `${workingProject.projectId}::PLATE::${plateId}`,
          filename: resolved.relPath.split('/').pop()!,
          canonicalRelPath: resolved.relPath,
          assetType: 'location',
          subjectName: subSet.label,
          sceneNumbers: propagatedScenes,
          lightingClock: clock,
          shortLookLabel: `${subSet.compoundFolder} · ${clock}`,
          humanBadgeLabel: `${clock} Master · ${subSet.label}`,
          matchedHandle: handleForPlate,
          width: file.width ?? 3840,
          height: file.height ?? 2160,
          byteSize: file.thumbnailByteSize ?? 0,
          thumbnailByteSize: file.thumbnailByteSize ?? 0,
          thumbnailDataUrl: file.thumbnailDataUrl,
          mimeType: 'image/webp',
          docLink: {
            relPath: resolved.relPath,
            fingerprint,
            byteSize: file.bytes.byteLength,
            width: file.width ?? 3840,
            height: file.height ?? 2160,
            isPlaceholder: false,
            stageFrameTier: 'approved_2d_keyframe',
            updatedAtIso: nowIso,
          },
          updatedAtIso: nowIso,
        };
        workingProject.linkedPlatesById![plateId] = record;

        // Propagate Slot 1 (`location_master`) across every matching scene + 3D Stage wall texture!
        const manualLink: ManualSlotPlateLink = {
          ...linkedPlateToManualSlotLink(record),
          canonicalRelPath: resolved.relPath,
          fullFileName: record.filename,
          appliedScope: 'scene_onward',
        };
        for (const sc of propagatedScenes) {
          workingProject.sceneManualSlotLinksByScene![sc] = {
            ...(workingProject.sceneManualSlotLinksByScene![sc] ?? {}),
            1: manualLink,
          };
        }

        // Bind 3D Stage wall texture on `stageLocationsByKey[subSet.locationKey]`
        const primarySceneNum = propagatedScenes[0] ?? context.sceneNumber ?? 1;
        const primarySceneSpec = workingProject.scenes.find(
          (s) => s.sceneNumber === primarySceneNum,
        );
        const existingStageLoc: StageLocationLayoutSpec =
          workingProject.stageLocationsByKey![subSet.locationKey] ??
          seedStageLocationForScene({
            sceneNumber: primarySceneNum,
            locationKey: subSet.locationKey,
            sceneHeading: primarySceneSpec?.slugline ?? subSet.label,
          });
        workingProject.stageLocationsByKey![subSet.locationKey] = {
          ...existingStageLoc,
          linkedSubSetId: subSet.subSetId,
          wallPlateRelPathsByClock: {
            ...(existingStageLoc.wallPlateRelPathsByClock ?? {}),
            [clock]: resolved.relPath,
          },
        };

        lane = 'stage_scene_plate';
        note = `Filed ${subSet.compoundFolder}/LOC_${subSet.subSetId}_${clock}_Master.png & populated Slot 1 + 3D Stage wall texture across ${propagatedScenes.length} matching scene(s).`;

        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane,
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: propagatedScenes,
          propagatedShotIds: [],
          bridgedShotIds: [],
          note,
        });
        continue;
      }

      if (isCharacter) {
        const handleForChar: `@${string}` =
          context.characterHandle ??
          matchedPlate.matchedHandle ??
          (`@${matchedPlate.subjectName.replace(/[^A-Za-z0-9]+/g, '_') || 'Character'}` as `@${string}`);
        const manifestEntry = workingProject.characterManifest.find(
          (m) => m.handle.toLowerCase() === handleForChar.toLowerCase(),
        );
        const subjectSlug =
          context.characterName ?? manifestEntry?.characterName ?? matchedPlate.subjectName;
        const lookSlug = matchedPlate.shortLookLabel || manifestEntry?.lookId || 'Look01';
        const clock =
          matchedPlate.lightingClock !== 'OUTFIT'
            ? matchedPlate.lightingClock
            : parseClockFromFilename(file.originalName, 'DAY');

        canonicalRelPathBase = buildCanonicalPlateRelPath({
          category: 'character',
          subject: subjectSlug,
          look: lookSlug,
          clock,
          ext: 'png',
        });

        const resolved = resolveNonDestructiveVersionedRelPath(
          canonicalRelPathBase,
          fingerprint,
          fingerprintIndex,
          'version',
        );
        fingerprintIndex[resolved.relPath] = fingerprint;
        diskWrites.push({
          canonicalRelPath: resolved.relPath,
          bytes: file.bytes,
          fingerprint,
          action: resolved.action,
        });

        // Respect scripted wardrobe/era transition boundaries unless override is toggled!
        const candidateScenes = context.allowCrossWardrobeOverride
          ? (() => {
              const firstName = subjectSlug.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
              const matchingCharKeys = new Set(
                Object.values(workingProject.charactersByKey)
                  .filter(
                    (c) =>
                      (manifestEntry?.characterKey && c.key === manifestEntry.characterKey) ||
                      (firstName.length >= 3 && c.characterName.toLowerCase().includes(firstName)),
                  )
                  .map((c) => c.key),
              );
              const allScenesForChar = workingProject.scenes
                .filter((s) => s.characterKeys.some((k) => matchingCharKeys.has(k)))
                .map((s) => s.sceneNumber);
              return allScenesForChar.length > 0
                ? allScenesForChar
                : matchedPlate.resolvedSceneNumbers;
            })()
          : matchedPlate.resolvedSceneNumbers.length > 0
            ? matchedPlate.resolvedSceneNumbers
            : manifestEntry && manifestEntry.sceneNumbers.length > 0
              ? manifestEntry.sceneNumbers
              : workingProject.scenes
                  .filter(
                    (s) =>
                      manifestEntry?.characterKey &&
                      s.characterKeys.includes(manifestEntry.characterKey),
                  )
                  .map((s) => s.sceneNumber);

        propagatedScenes = resolveCharacterWardrobeTransitionWindow(
          workingProject,
          handleForChar,
          manifestEntry?.characterKey,
          candidateScenes,
          Boolean(context.allowCrossWardrobeOverride),
        );

        // If the filename explicitly tagged DAY/DUSK/NIGHT, keep matching clock scenes when multiple clocks exist
        const hasExplicitClockInName = /(?:^|[_\s-])(DAY|DUSK|NIGHT)(?:[_\s.-]|$)/i.test(
          file.originalName,
        );
        if (hasExplicitClockInName && propagatedScenes.length > 0) {
          const clockMatched = propagatedScenes.filter((scNum) => {
            const sc = workingProject.scenes.find((s) => s.sceneNumber === scNum);
            return sc ? inferLightingClockFromSlugline(sc.slugline, sc.era) === clock : true;
          });
          if (clockMatched.length > 0) {
            propagatedScenes = clockMatched;
          }
        }

        const plateId = `ch_${craftSafeFileName(`${subjectSlug}_${lookSlug}_${clock}`).toLowerCase()}`;
        const record: LinkedReferencePlateRecord = {
          plateId,
          assetId: `${workingProject.projectId}::PLATE::${plateId}`,
          filename: resolved.relPath.split('/').pop()!,
          canonicalRelPath: resolved.relPath,
          assetType: 'character',
          subjectName: subjectSlug,
          sceneNumbers: propagatedScenes,
          lightingClock: hasExplicitClockInName ? clock : 'OUTFIT',
          shortLookLabel: lookSlug,
          humanBadgeLabel: matchedPlate.humanBadgeLabel,
          matchedHandle: handleForChar,
          width: file.width ?? 3840,
          height: file.height ?? 2160,
          byteSize: file.thumbnailByteSize ?? 0,
          thumbnailByteSize: file.thumbnailByteSize ?? 0,
          thumbnailDataUrl: file.thumbnailDataUrl,
          mimeType: 'image/webp',
          docLink: {
            relPath: resolved.relPath,
            fingerprint,
            byteSize: file.bytes.byteLength,
            width: file.width ?? 3840,
            height: file.height ?? 2160,
            isPlaceholder: false,
            stageFrameTier: 'approved_2d_keyframe',
            updatedAtIso: nowIso,
          },
          updatedAtIso: nowIso,
        };
        workingProject.linkedPlatesById![plateId] = record;

        const manualLink: ManualSlotPlateLink = {
          ...linkedPlateToManualSlotLink(record),
          canonicalRelPath: resolved.relPath,
          fullFileName: record.filename,
          appliedScope: 'scene_onward',
        };
        for (const sc of propagatedScenes) {
          const prevSlots = workingProject.sceneManualSlotLinksByScene![sc] ?? {};
          // Place into Slot 2 (Character 1) if empty or matching handle, else Slot 3 if empty
          const targetSlot: 2 | 3 =
            !prevSlots[2] || prevSlots[2].handle.toLowerCase() === handleForChar.toLowerCase()
              ? 2
              : 3;
          workingProject.sceneManualSlotLinksByScene![sc] = {
            ...prevSlots,
            [targetSlot]: manualLink,
          };
        }

        items.push({
          originalName: file.originalName,
          canonicalRelPath: resolved.relPath,
          lane: 'character_plate',
          fingerprint,
          dedupeAction: resolved.action,
          propagatedSceneNumbers: propagatedScenes,
          propagatedShotIds: [],
          bridgedShotIds: [],
          note: `Filed ${record.filename} (${handleForChar}) & propagated across ${propagatedScenes.length} matching wardrobe/era scene(s).`,
        });
        continue;
      }

      // D3. Pet or Vehicle/Prop Master Plate (`01_PLATES/PETS/` or `01_PLATES/VEHICLES_PROPS/`)
      canonicalRelPathBase = buildCanonicalPlateRelPath({
        category: isPet ? 'pet' : 'prop',
        subject: matchedPlate.subjectName,
        look: matchedPlate.shortLookLabel || 'Default',
        ext: 'png',
      });
      const resolved = resolveNonDestructiveVersionedRelPath(
        canonicalRelPathBase,
        fingerprint,
        fingerprintIndex,
        'version',
      );
      fingerprintIndex[resolved.relPath] = fingerprint;
      diskWrites.push({
        canonicalRelPath: resolved.relPath,
        bytes: file.bytes,
        fingerprint,
        action: resolved.action,
      });

      propagatedScenes = matchedPlate.resolvedSceneNumbers;
      const plateId = `${isPet ? 'pet' : 'prop'}_${craftSafeFileName(matchedPlate.subjectName).toLowerCase()}`;
      const handleForProp: `@${string}` =
        matchedPlate.matchedHandle ??
        (`@${matchedPlate.subjectName.replace(/[^A-Za-z0-9]+/g, '_') || 'Prop'}` as `@${string}`);

      const record: LinkedReferencePlateRecord = {
        plateId,
        assetId: `${workingProject.projectId}::PLATE::${plateId}`,
        filename: resolved.relPath.split('/').pop()!,
        canonicalRelPath: resolved.relPath,
        assetType: isPet ? 'pet' : matchedPlate.assetType === 'vehicle' ? 'vehicle' : 'props',
        subjectName: matchedPlate.subjectName,
        sceneNumbers: propagatedScenes,
        lightingClock: 'OUTFIT',
        shortLookLabel: matchedPlate.shortLookLabel,
        humanBadgeLabel: matchedPlate.humanBadgeLabel,
        matchedHandle: handleForProp,
        width: file.width ?? 3840,
        height: file.height ?? 2160,
        byteSize: file.thumbnailByteSize ?? 0,
        thumbnailByteSize: file.thumbnailByteSize ?? 0,
        thumbnailDataUrl: file.thumbnailDataUrl,
        mimeType: 'image/webp',
        docLink: {
          relPath: resolved.relPath,
          fingerprint,
          byteSize: file.bytes.byteLength,
          width: file.width ?? 3840,
          height: file.height ?? 2160,
          isPlaceholder: false,
          stageFrameTier: 'approved_2d_keyframe',
          updatedAtIso: nowIso,
        },
        updatedAtIso: nowIso,
      };
      workingProject.linkedPlatesById![plateId] = record;

      items.push({
        originalName: file.originalName,
        canonicalRelPath: resolved.relPath,
        lane: 'pet_or_prop_plate',
        fingerprint,
        dedupeAction: resolved.action,
        propagatedSceneNumbers: propagatedScenes,
        propagatedShotIds: [],
        bridgedShotIds: [],
        note: `Filed ${record.filename} (${handleForProp}) across ${propagatedScenes.length} scene(s).`,
      });
    }
  }

  const uniqueSceneCount = new Set(items.flatMap((i) => i.propagatedSceneNumbers)).size;
  const statusMessage =
    items.length === 0
      ? 'No recognized production assets found in drop.'
      : items.length === 1
        ? items[0]!.note
        : `Auto-renamed & linked ${items.length} production assets across ${uniqueSceneCount} scene(s) (${diskWrites.filter((d) => d.action === 'reused_idempotent').length} idempotent reuse).`;

  return {
    updatedProject: workingProject,
    diskWrites,
    items,
    statusMessage,
  };
}

export interface EditorialActReadiness {
  actId: HollywoodActId;
  folderName: string;
  label: string;
  totalScenes: number;
  scenesWithDailies: number;
  scenesWithMezzanine: number;
  scenesWithSceneCut: number;
  latestActReelVersion: number;
  latestActReelRelPath: string | null;
}

export interface ProjectEditorialReadinessSummary {
  totalScenes: number;
  totalShotsWithDailies: number;
  totalShotsWithMezzanine: number;
  totalShotsQueuedAme: number;
  totalDryDialogueStems: number;
  totalPostMusicStems: number;
  totalReferenceBiblePdfs: number;
  scenesWithCutMov: number;
  acts: EditorialActReadiness[];
  latestFeatureLockVersion: number;
  latestFeatureLockRelPath: string | null;
}

/**
 * Pure readiness calculator for Scene, Act Reel (`ACT_01` / `ACT_02A` / `ACT_02B` / `ACT_03`),
 * and Full Feature Picture Lock indicators across Carbon's sidebar and Disk Spine panels.
 */
export function computeProjectEditorialReadiness(
  project: ProjectPack,
): ProjectEditorialReadinessSummary {
  const ledger = project.shotTakeLedger ?? {};
  const reg = project.editorialAssemblyRegistry;

  let totalShotsWithDailies = 0;
  let totalShotsWithMezzanine = 0;
  let totalShotsQueuedAme = 0;
  const scenesWithDailiesSet = new Set<number>();
  const scenesWithMezzanineSet = new Set<number>();

  for (const [shotId, takes] of Object.entries(ledger)) {
    if (!takes || takes.length === 0) continue;
    const winning = takes.find((t) => t.circled) ?? takes[takes.length - 1]!;
    const scMatch = /^SC0*(\d+)/i.exec(shotId);
    const scNum = scMatch ? Number.parseInt(scMatch[1]!, 10) : 0;
    totalShotsWithDailies += 1;
    if (scNum > 0) scenesWithDailiesSet.add(scNum);
    if (winning.mezzanineRelPath) {
      totalShotsWithMezzanine += 1;
      if (scNum > 0) scenesWithMezzanineSet.add(scNum);
    } else if (winning.queuedForTranscode) {
      totalShotsQueuedAme += 1;
    }
  }

  const stems = Object.values(reg?.postAudioStemsByKey ?? {});
  const totalDryDialogueStems = stems.filter(
    (s) => s.kind === 'dry_dialogue_wav' || s.kind === 'post_dialogue_dx_wav',
  ).length;
  const totalPostMusicStems = stems.filter((s) => s.kind === 'post_music_score_wav').length;
  const totalReferenceBiblePdfs = Object.keys(reg?.referenceBiblePdfsByKey ?? {}).length;

  const sceneCutsMap = reg?.sceneCutsByScene ?? {};
  const scenesWithCutMov = Object.values(sceneCutsMap).filter((list) => list.length > 0).length;

  const acts: EditorialActReadiness[] = HOLLYWOOD_ACT_REEL_BLUEPRINTS.map((act) => {
    const actScenes = project.scenes.filter(
      (s) => s.sceneNumber >= act.startScene && s.sceneNumber <= act.endScene,
    );
    const actReels = reg?.actReelsByActId?.[act.actId] ?? [];
    const latestReel = actReels[actReels.length - 1] ?? null;
    return {
      actId: act.actId,
      folderName: act.folderName,
      label: act.label,
      totalScenes: actScenes.length,
      scenesWithDailies: actScenes.filter((s) => scenesWithDailiesSet.has(s.sceneNumber)).length,
      scenesWithMezzanine: actScenes.filter((s) => scenesWithMezzanineSet.has(s.sceneNumber)).length,
      scenesWithSceneCut: actScenes.filter((s) => (sceneCutsMap[s.sceneNumber]?.length ?? 0) > 0).length,
      latestActReelVersion: latestReel?.version ?? 0,
      latestActReelRelPath: latestReel?.canonicalRelPath ?? null,
    };
  });

  const locks = reg?.featureLocks ?? [];
  const latestLock = locks[locks.length - 1] ?? null;

  return {
    totalScenes: project.scenes.length,
    totalShotsWithDailies,
    totalShotsWithMezzanine,
    totalShotsQueuedAme,
    totalDryDialogueStems,
    totalPostMusicStems,
    totalReferenceBiblePdfs,
    scenesWithCutMov,
    acts,
    latestFeatureLockVersion: latestLock?.version ?? 0,
    latestFeatureLockRelPath: latestLock?.canonicalRelPath ?? null,
  };
}
