// SPDX-License-Identifier: Apache-2.0
/**
 * Zero-I/O ArtCraft-First Studio Path, Naming, Placeholder PNG, PKZIP & Media Fingerprint Engine
 * (`storytold/craft-libs` `craft-docpath` + `craft-atomic` discipline).
 * Pure deterministic functions with zero `node:*` imports, zero DOM requirements, and zero external dependencies.
 */

export const MAX_NAME_BYTES = 200;

const WINDOWS_RESERVED_DEVICE_STEMS = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'CONIN$',
  'CONOUT$',
  'COM0',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT0',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

/**
 * Canonical ArtCraft-first studio directory spine (`00_PROJECT` through `08_TURNOVER`).
 * Strictly pure picture + dry dialogue stems only — ZERO music, score, or SFX folders!
 */
export const STUDIO_DIRS = [
  '00_PROJECT',
  '01_PLATES/CHARACTERS',
  '01_PLATES/SCENES',
  '01_PLATES/PETS',
  '01_PLATES/VEHICLES_PROPS',
  '01_PLATES/ENVIRONMENTS',
  '02_STAGE_REFS',
  '03_OCF_DAILIES',
  '04_TRANSCODE_QUEUE',
  '05_EDITORIAL_MEZZANINE',
  '06_BLENDER_BRIDGE',
  '07_ARTCRAFT_NATIVE/Scenes',
  '07_ARTCRAFT_NATIVE/Timeline',
  '08_TURNOVER/Timelines',
  '08_TURNOVER/Facing_Pages',
  '08_TURNOVER/Lined_Script',
] as const;

export type StudioCanonicalDir = (typeof STUDIO_DIRS)[number];

/**
 * Named studio directory constants (preserving backward-compatible keys while upgrading to ArtCraft-first layout;
 * zero music/SFX directories anywhere).
 */
export const STUDIO_POST_FOLDERS = {
  PROJECT: '00_PROJECT',
  ADMIN_SCRIPT: '00_PROJECT',
  PLATES: '01_PLATES',
  PLATES_CHARACTERS: '01_PLATES/CHARACTERS',
  PLATES_SCENES: '01_PLATES/SCENES',
  PLATES_LOCATIONS: '01_PLATES/SCENES',
  PLATES_PETS: '01_PLATES/PETS',
  PLATES_VEHICLES_PROPS: '01_PLATES/VEHICLES_PROPS',
  PLATES_PROPS: '01_PLATES/VEHICLES_PROPS',
  PLATES_VEHICLES: '01_PLATES/VEHICLES_PROPS',
  PLATES_ENVIRONMENTS: '01_PLATES/ENVIRONMENTS',
  STAGE_REFS: '02_STAGE_REFS',
  PREVIZ: '02_STAGE_REFS',
  OCF_DAILIES: '03_OCF_DAILIES',
  TRANSCODE_QUEUE: '04_TRANSCODE_QUEUE',
  EDITORIAL_MEZZANINE: '05_EDITORIAL_MEZZANINE',
  BLENDER_BRIDGE: '06_BLENDER_BRIDGE',
  ARTCRAFT_NATIVE: '07_ARTCRAFT_NATIVE',
  ARTCRAFT_SCENES: '07_ARTCRAFT_NATIVE/Scenes',
  ARTCRAFT_TIMELINE: '07_ARTCRAFT_NATIVE/Timeline',
  FLOW_STAGE: '02_STAGE_REFS',
  TURNOVER: '08_TURNOVER',
  TURNOVER_TIMELINES: '08_TURNOVER/Timelines',
  TURNOVER_FACING_PAGES: '08_TURNOVER/Facing_Pages',
  TURNOVER_LINED_SCRIPT: '08_TURNOVER/Lined_Script',
  TURNOVER_PAPERWORK: '08_TURNOVER/Facing_Pages',
} as const;

export const STUDIO_POST_FOLDER_SKELETON: readonly string[] = [...STUDIO_DIRS];

export type ShotMediaTier =
  | 'unshot'
  | 'ocf_daily'
  | 'transcode_queued'
  | 'mezzanine_ready';

export interface ShotTakeEntry {
  take: number;
  circled: boolean;
  ocfRelPath: string;
  mezzanineRelPath?: string;
  dryDialogueStemRelPath?: string;
  queuedForTranscode: boolean;
  durationSec?: number;
  width?: number;
  height?: number;
  byteSize: number;
  fingerprintHex?: string;
  isPlaceholder?: boolean;
  createdAtIso: string;
  thumbDataUrl?: string;
}

export type ShotTakeLedger = Record<string, ShotTakeEntry[]>;

// Strip Unicode bidirectional override/isolate controls: U+061C, U+200E..U+200F, U+202A..U+202E, U+2066..U+2069
const BIDI_CONTROL_REGEX = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Truncates a UTF-8 string cleanly at codepoint boundaries so its encoded byte length <= maxBytes.
 */
function truncateUtf8Safe(input: string, maxBytes: number): string {
  if (maxBytes <= 0 || !input) return '';
  const encoder = new TextEncoder();
  if (encoder.encode(input).length <= maxBytes) {
    return input;
  }
  let acc = '';
  let used = 0;
  for (const ch of input) {
    const chBytes = encoder.encode(ch).length;
    if (used + chBytes > maxBytes) break;
    acc += ch;
    used += chBytes;
  }
  return acc;
}

/**
 * Mirrors `craft_docpath::names::safe_file_name`:
 * - Strips Unicode bidirectional controls (`U+061C`, `U+200E..U+200F`, `U+202A..U+202E`, `U+2066..U+2069`)
 * - Replaces control chars (`0x00..0x1F`, `0x7F`) and `/ \ : * ? " < > |` with `_`
 * - Trims leading whitespace/dots and trailing dots/spaces
 * - Prefixes Windows reserved device stems (`CON`, `PRN`, `AUX`, `NUL`, `CONIN$`, `CONOUT$`, `COM0..9`, `LPT0..9`) with `_`
 * - Enforces `MAX_NAME_BYTES = 200` UTF-8 bytes while preserving file extensions
 */
export function craftSafeFileName(rawName: string, fallback = 'item'): string {
  const safeFallback = fallback && fallback.trim().length > 0 ? fallback.trim() : 'item';
  let cleaned = String(rawName ?? '').replace(BIDI_CONTROL_REGEX, '');
  // eslint-disable-next-line no-control-regex
  cleaned = cleaned.replace(/[\x00-\x1f\x7f/\\:*?"<>|]/g, '_');
  cleaned = cleaned.replace(/^[\s.]+/, '').replace(/[\s.]+$/g, '');

  if (!cleaned) {
    return safeFallback;
  }

  const firstStem = cleaned.split('.')[0]?.toUpperCase() ?? '';
  if (WINDOWS_RESERVED_DEVICE_STEMS.has(firstStem)) {
    cleaned = `_${cleaned}`;
  }

  const encoder = new TextEncoder();
  if (encoder.encode(cleaned).length > MAX_NAME_BYTES) {
    const dotIdx = cleaned.lastIndexOf('.');
    if (dotIdx > 0 && dotIdx < cleaned.length - 1) {
      const extWithDot = cleaned.slice(dotIdx);
      const extBytes = encoder.encode(extWithDot).length;
      if (extBytes < MAX_NAME_BYTES - 4) {
        const stemBudget = MAX_NAME_BYTES - extBytes;
        const trimmedStem = truncateUtf8Safe(cleaned.slice(0, dotIdx), stemBudget).replace(/[\s.]+$/g, '');
        cleaned = `${trimmedStem || 'item'}${extWithDot}`;
      } else {
        cleaned = truncateUtf8Safe(cleaned, MAX_NAME_BYTES);
      }
    } else {
      cleaned = truncateUtf8Safe(cleaned, MAX_NAME_BYTES).replace(/[\s.]+$/g, '');
    }
  }

  return cleaned || safeFallback;
}

/**
 * Alias preserving backward compatibility with existing callers.
 */
export function sanitizePathSegment(segment: string, fallback = 'item'): string {
  return craftSafeFileName(segment, fallback);
}

function toCleanPascalToken(raw: string, fallback = 'Default'): string {
  const cleaned = String(raw ?? '')
    .replace(BIDI_CONTROL_REGEX, '')
    .replace(/^@+/, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return cleaned || fallback;
}

export interface CanonicalPlatePathInput {
  category: 'character' | 'scene' | 'location' | 'pet' | 'vehicle' | 'prop';
  subject: string;
  look?: string;
  clock?: 'DAY' | 'DUSK' | 'NIGHT' | 'OUTFIT' | string;
  isTurnaround8View?: boolean;
  ext?: string;
}

/**
 * Deterministic ArtCraft-first plate path builder:
 * - `01_PLATES/CHARACTERS/CH_<Subject>_<Look>_<Clock>_Master.<ext>`
 * - `01_PLATES/SCENES/LOC_<Subject>_<Look>_<Clock>_Master.<ext>`
 * - `01_PLATES/PETS/PET_<Subject>_<Look>_Master.<ext>`
 * - `01_PLATES/VEHICLES_PROPS/PROP_<Subject>_<Look>_Master.<ext>`
 * Appends `_8ViewTurnaround.<ext>` instead of `_Master.<ext>` when `isTurnaround8View` is true.
 */
export function buildCanonicalPlateRelPath(meta: CanonicalPlatePathInput): string {
  const ext = toCleanPascalToken(meta.ext ?? 'png', 'png').toLowerCase();
  const subj = toCleanPascalToken(meta.subject, 'Subject');
  const look = meta.look ? toCleanPascalToken(meta.look, '') : '';
  const clock = meta.clock ? toCleanPascalToken(meta.clock, '').toUpperCase() : '';
  const suffix = meta.isTurnaround8View ? '8ViewTurnaround' : 'Master';

  if (meta.category === 'character') {
    const parts = ['CH', subj, look || 'Look01', clock || 'OUTFIT', suffix].filter(Boolean);
    return `01_PLATES/CHARACTERS/${craftSafeFileName(`${parts.join('_')}.${ext}`)}`;
  }
  if (meta.category === 'scene' || meta.category === 'location') {
    const parts = ['LOC', subj, look, clock || 'DAY', suffix].filter(Boolean);
    return `01_PLATES/SCENES/${craftSafeFileName(`${parts.join('_')}.${ext}`)}`;
  }
  if (meta.category === 'pet') {
    const parts = ['PET', subj, look || 'Default', suffix].filter(Boolean);
    return `01_PLATES/PETS/${craftSafeFileName(`${parts.join('_')}.${ext}`)}`;
  }
  const parts = ['PROP', subj, look || 'Default', suffix].filter(Boolean);
  return `01_PLATES/VEHICLES_PROPS/${craftSafeFileName(`${parts.join('_')}.${ext}`)}`;
}

export type EnvironmentLayerFileKind =
  | 'composite'
  | 'L0_Sky'
  | 'L1_HorizonPoles'
  | 'L2_TreesGrass'
  | 'facadeAtlas'
  | 'spec';

/**
 * Canonical environment cluster layer relative path:
 * `01_PLATES/ENVIRONMENTS/ENV_<ClusterId>_<Layer>.png` (or `.env.json` for `'spec'`).
 */
export function buildCanonicalEnvironmentLayerRelPath(
  clusterId: string,
  layer: EnvironmentLayerFileKind,
): string {
  const cleanCluster = toCleanPascalToken(clusterId, 'Cluster01');
  if (layer === 'spec') {
    return `01_PLATES/ENVIRONMENTS/${craftSafeFileName(`ENV_${cleanCluster}.env.json`)}`;
  }
  return `01_PLATES/ENVIRONMENTS/${craftSafeFileName(`ENV_${cleanCluster}_${layer}.png`)}`;
}

/**
 * Canonical shot stage reference relative path under `02_STAGE_REFS/SC<NNN>/`:
 * - `'start'` (default): `02_STAGE_REFS/SC<NNN>/SC<NNN>_SH<NN>_StageRef.png`
 * - `'end'`: `02_STAGE_REFS/SC<NNN>/SC<NNN>_SH<NN>_EndStageRef.png`
 * - `'director_arrows'`: `02_STAGE_REFS/SC<NNN>/SC<NNN>_SH<NN>_StageRef_DirectorArrows.png`
 * - `'layout_guide'`: `02_STAGE_REFS/SC<NNN>/SC<NNN>_SH<NN>_LayoutGuide_1344x768_24fps.webm`
 */
export function buildCanonicalStageRefRelPath(
  sceneNumber: number,
  shotNumber: number,
  variant: 'start' | 'end' | 'director_arrows' | 'layout_guide' = 'start',
): string {
  const sc = `SC${String(Math.max(1, Math.trunc(sceneNumber))).padStart(3, '0')}`;
  const sh = `SH${String(Math.max(1, Math.trunc(shotNumber))).padStart(2, '0')}`;
  const stem = `${sc}_${sh}`;
  switch (variant) {
    case 'end':
      return `02_STAGE_REFS/${sc}/${stem}_EndStageRef.png`;
    case 'director_arrows':
      return `02_STAGE_REFS/${sc}/${stem}_StageRef_DirectorArrows.png`;
    case 'layout_guide':
      return `02_STAGE_REFS/${sc}/${stem}_LayoutGuide_1344x768_24fps.webm`;
    case 'start':
    default:
      return `02_STAGE_REFS/${sc}/${stem}_StageRef.png`;
  }
}

/**
 * Canonical isolated dry booth dialogue stem path (ZERO music, ZERO SFX, ZERO foley):
 * `03_OCF_DAILIES/SC<NNN>/SC<NNN>_SH<NN>_VO_DryBooth.wav`.
 */
export function buildCanonicalDryDialogueStemRelPath(
  sceneNumber: number,
  shotNumber: number,
): string {
  const sc = `SC${String(Math.max(1, Math.trunc(sceneNumber))).padStart(3, '0')}`;
  const sh = `SH${String(Math.max(1, Math.trunc(shotNumber))).padStart(2, '0')}`;
  return `03_OCF_DAILIES/${sc}/${sc}_${sh}_VO_DryBooth.wav`;
}

/**
 * Canonical ArtCraft native Stage3D scene JSON path:
 * `07_ARTCRAFT_NATIVE/Scenes/SC<NNN>_ArtCraft_Stage3D.json`.
 */
export function buildCanonicalArtCraftSceneRelPath(sceneNumber: number): string {
  const sc = `SC${String(Math.max(1, Math.trunc(sceneNumber))).padStart(3, '0')}`;
  return `07_ARTCRAFT_NATIVE/Scenes/${sc}_ArtCraft_Stage3D.json`;
}

export interface CanonicalTakeMediaRelPaths {
  shotId: string;
  sceneCode: string;
  shotCode: string;
  takeCode: string;
  reelId: string;
  ocfDailyMp4RelPath: string;
  ocfPlaceholderPngRelPath: string;
  dryDialogueWavRelPath: string;
  mezzanineMovRelPath: string;
  mezzanine4kMp4RelPath: string;
  stageRefPngRelPath: string;
  fromTurnoverTimelines: {
    ocfDailyMp4RelPath: string;
    ocfPlaceholderPngRelPath: string;
    dryDialogueWavRelPath: string;
    mezzanineMovRelPath: string;
    mezzanine4kMp4RelPath: string;
    stageRefPngRelPath: string;
  };
}

/**
 * Computes all canonical relative POSIX media paths and `08_TURNOVER/Timelines/` relative links for a shot take.
 */
export function buildCanonicalTakeMediaRelPaths(
  sceneNumber: number,
  shotNumber: number,
  takeNumber = 1,
): CanonicalTakeMediaRelPaths {
  const scNum = Math.max(1, Math.trunc(sceneNumber));
  const shNum = Math.max(1, Math.trunc(shotNumber));
  const tkNum = Math.max(1, Math.trunc(takeNumber));

  const sceneCode = `SC${String(scNum).padStart(3, '0')}`;
  const shotCode = `SH${String(shNum).padStart(2, '0')}`;
  const takeCode = `T${String(tkNum).padStart(2, '0')}`;
  const shotId = `${sceneCode}_${shotCode}`;
  const reelId = `${sceneCode}R01`;

  const ocfDailyMp4RelPath = `03_OCF_DAILIES/${sceneCode}/${shotId}_${takeCode}.mp4`;
  const ocfPlaceholderPngRelPath = `03_OCF_DAILIES/${sceneCode}/${shotId}_T01_PLACEHOLDER.png`;
  const dryDialogueWavRelPath = buildCanonicalDryDialogueStemRelPath(scNum, shNum);
  const mezzanineMovRelPath = `05_EDITORIAL_MEZZANINE/${sceneCode}/${shotId}_${takeCode}.mov`;
  const mezzanine4kMp4RelPath = `05_EDITORIAL_MEZZANINE/${sceneCode}/${shotId}_${takeCode}_4K.mp4`;
  const stageRefPngRelPath = buildCanonicalStageRefRelPath(scNum, shNum, 'start');

  return {
    shotId,
    sceneCode,
    shotCode,
    takeCode,
    reelId,
    ocfDailyMp4RelPath,
    ocfPlaceholderPngRelPath,
    dryDialogueWavRelPath,
    mezzanineMovRelPath,
    mezzanine4kMp4RelPath,
    stageRefPngRelPath,
    fromTurnoverTimelines: {
      ocfDailyMp4RelPath: `../../${ocfDailyMp4RelPath}`,
      ocfPlaceholderPngRelPath: `../../${ocfPlaceholderPngRelPath}`,
      dryDialogueWavRelPath: `../../${dryDialogueWavRelPath}`,
      mezzanineMovRelPath: `../../${mezzanineMovRelPath}`,
      mezzanine4kMp4RelPath: `../../${mezzanine4kMp4RelPath}`,
      stageRefPngRelPath: `../../${stageRefPngRelPath}`,
    },
  };
}

/**
 * RFC 8089 compliant `file://` URI builder across POSIX (`/Studio/Film/...`) and Windows (`C:\Studio\Film\...`) roots.
 */
export function buildRfc8089FileUrl(projectRootAbsPath: string, relPosixPath: string): string {
  const normalizedRoot = String(projectRootAbsPath ?? '/StudioProject')
    .replace(/\\/g, '/')
    .replace(/\/+$/g, '');
  const cleanRel = String(relPosixPath ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+/g, '');
  const joined = cleanRel ? `${normalizedRoot}/${cleanRel}` : normalizedRoot;

  const encodeSeg = (seg: string, idx: number): string => {
    if (idx === 0 && /^[A-Za-z]:$/.test(seg)) {
      return seg;
    }
    return encodeURIComponent(seg);
  };

  if (/^[A-Za-z]:\//.test(joined)) {
    const encoded = joined.split('/').map(encodeSeg).join('/');
    return `file:///${encoded}`;
  }
  const withLeadingSlash = joined.startsWith('/') ? joined : `/${joined}`;
  const encoded = withLeadingSlash
    .split('/')
    .map((seg, i) => (i === 0 && seg === '' ? '' : encodeURIComponent(seg)))
    .join('/');
  return `file://${encoded}`;
}

function formatDateToken(date: Date, formatSpec: string): string {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  return formatSpec
    .replace(/%Y/g, year)
    .replace(/%m/g, month)
    .replace(/%d/g, day)
    .replace(/%H/g, hours)
    .replace(/%M/g, minutes)
    .replace(/%S/g, seconds);
}

/**
 * Pure token template expander mirroring `craft-naming`:
 * Expands `{project}`, `{scene:3}`, `{shot:2}`, `{take:2}`, `{name}`, `{category}`, `{ext}`, `{date:%Y%m%d}`.
 */
export function expandCraftName(
  template: string,
  tokens: Record<string, string | number | undefined>,
  now: Date = new Date(),
): string {
  if (!template) return '';

  const expanded = template.replace(/\{([^}]+)\}/g, (_match, tokenExpr: string) => {
    const parts = tokenExpr.split(':');
    const key = parts[0]?.trim() ?? '';
    const modifier = parts[1]?.trim();

    if (key.startsWith('date')) {
      const dateFmt = modifier ?? '%Y%m%d';
      return formatDateToken(now, dateFmt);
    }

    const val = tokens[key];
    if (val === undefined || val === null) {
      return '';
    }

    if (modifier && /^\d+$/.test(modifier)) {
      const width = Number.parseInt(modifier, 10);
      return String(val).padStart(width, '0');
    }

    return String(val);
  });

  const segments = expanded.split('/');
  const sanitizedSegments = segments.map((seg, idx) =>
    craftSafeFileName(seg, idx === segments.length - 1 ? 'file' : 'folder'),
  );

  return sanitizedSegments.join('/');
}

export interface ParsedStudioSlatedFilename {
  sceneNumber: number;
  shotNumber: number;
  takeNumber: number;
  shotId: string;
  sceneCode: string;
  shotCode: string;
  takeCode: string;
  tier: 'ocf' | 'raw' | 'mezzanine' | 'dry_dialogue' | 'unknown';
  baseStem: string;
  extension: string;
}

/**
 * Pure parser for slated studio filenames matching `SC<NNN>_SH<NN>_T<TT>` or `SC<NNN>_SH<NN>_VO_DryBooth.wav`.
 */
export function parseStudioSlatedFilename(filename: string): ParsedStudioSlatedFilename | null {
  if (!filename || typeof filename !== 'string') return null;

  const cleanName = filename.split(/[/\\]/).pop()?.trim() ?? '';
  const dotIndex = cleanName.lastIndexOf('.');
  const baseStem = dotIndex > 0 ? cleanName.slice(0, dotIndex) : cleanName;
  const extension = dotIndex > 0 ? cleanName.slice(dotIndex + 1).toLowerCase() : '';

  const dryVoMatch = /^SC(\d{1,4})_(?:SH|SHOT)(\d{1,3})_VO_DryBooth$/i.exec(baseStem);
  if (dryVoMatch) {
    const sceneNumber = Number.parseInt(dryVoMatch[1]!, 10);
    const shotNumber = Number.parseInt(dryVoMatch[2]!, 10);
    const sceneCode = `SC${String(sceneNumber).padStart(3, '0')}`;
    const shotCode = `SH${String(shotNumber).padStart(2, '0')}`;
    return {
      sceneNumber,
      shotNumber,
      takeNumber: 1,
      shotId: `${sceneCode}_${shotCode}`,
      sceneCode,
      shotCode,
      takeCode: 'T01',
      tier: 'dry_dialogue',
      baseStem,
      extension,
    };
  }

  const match = /^SC(\d{1,4})_(?:SH|SHOT)(\d{1,3})_T(\d{1,3})(?:_([A-Za-z0-9]+))?$/i.exec(baseStem);
  if (!match) return null;

  const sceneNumber = Number.parseInt(match[1]!, 10);
  const shotNumber = Number.parseInt(match[2]!, 10);
  const takeNumber = Number.parseInt(match[3]!, 10);
  const suffix = (match[4] ?? '').toUpperCase();

  const sceneCode = `SC${String(sceneNumber).padStart(3, '0')}`;
  const shotCode = `SH${String(shotNumber).padStart(2, '0')}`;
  const takeCode = `T${String(takeNumber).padStart(2, '0')}`;
  const shotId = `${sceneCode}_${shotCode}`;

  let tier: ParsedStudioSlatedFilename['tier'];
  if (suffix === 'OCF') {
    tier = 'ocf';
  } else if (suffix === 'RAW') {
    tier = 'raw';
  } else if (suffix === '4K' && (extension === 'mp4' || extension === 'mov' || extension === 'mxf')) {
    tier = 'mezzanine';
  } else if (!suffix && (extension === 'mov' || extension === 'mxf' || extension === 'mp4')) {
    tier = 'mezzanine';
  } else {
    tier = 'unknown';
  }

  return {
    sceneNumber,
    shotNumber,
    takeNumber,
    shotId,
    sceneCode,
    shotCode,
    takeCode,
    tier,
    baseStem,
    extension,
  };
}

export function formatOcfDailiesRelPath(
  sceneNumber: number,
  shotNumber: number,
  takeNumber: number,
  extension = 'mp4',
): string {
  const sceneCode = `SC${String(sceneNumber).padStart(3, '0')}`;
  const shotCode = `SH${String(shotNumber).padStart(2, '0')}`;
  const takeCode = `T${String(takeNumber).padStart(2, '0')}`;
  const cleanExt = extension.replace(/^\./, '').toLowerCase();
  return `${STUDIO_POST_FOLDERS.OCF_DAILIES}/${sceneCode}/${sceneCode}_${shotCode}_${takeCode}_OCF.${cleanExt}`;
}

export function formatMezzanineRelPath(
  sceneNumber: number,
  shotNumber: number,
  takeNumber: number,
  extension = 'mov',
): string {
  const sceneCode = `SC${String(sceneNumber).padStart(3, '0')}`;
  const shotCode = `SH${String(shotNumber).padStart(2, '0')}`;
  const takeCode = `T${String(takeNumber).padStart(2, '0')}`;
  const cleanExt = extension.replace(/^\./, '').toLowerCase();
  return `${STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE}/${sceneCode}/${sceneCode}_${shotCode}_${takeCode}.${cleanExt}`;
}

export function computeShotMediaTier(takes?: readonly ShotTakeEntry[]): ShotMediaTier {
  if (!takes || takes.length === 0) {
    return 'unshot';
  }

  const circled = takes.find((t) => t.circled) ?? takes[takes.length - 1]!;
  if (circled.mezzanineRelPath && circled.mezzanineRelPath.trim().length > 0) {
    return 'mezzanine_ready';
  }
  if (circled.queuedForTranscode) {
    return 'transcode_queued';
  }
  return 'ocf_daily';
}

// ============================================================================
// IEEE 802.3 CRC-32, Deterministic PKZIP Writer, Headless #FAF5E8 PNG Encoder & 1 MiB Fingerprint
// ============================================================================

const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = (CRC32_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export interface DeterministicPkzipEntryInput {
  path: string;
  data: Uint8Array | string;
}

/**
 * Zero-dependency deterministic PKZIP writer (`STORE` method `0`, UTF-8 flag `0x0800`, IEEE 802.3 CRC-32).
 * Round-trip compatible with `readZipEntries` in `src/utils/zipReader.ts`.
 */
export function buildDeterministicPkzipBytes(
  entries: readonly DeterministicPkzipEntryInput[],
): Uint8Array {
  const encoder = new TextEncoder();
  let localBytesTotal = 0;
  let centralBytesTotal = 0;

  const normalized = entries.map((entry) => {
    const cleanRelPath = entry.path
      .replace(/\\/g, '/')
      .split('/')
      .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..')
      .map((seg) => craftSafeFileName(seg))
      .join('/');
    const nameBytes = encoder.encode(cleanRelPath || 'entry.bin');
    const dataBytes =
      typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data;
    const crc = computeCrc32(dataBytes);
    localBytesTotal += 30 + nameBytes.length + dataBytes.length;
    centralBytesTotal += 46 + nameBytes.length;
    return { nameBytes, dataBytes, crc };
  });

  const out = new Uint8Array(localBytesTotal + centralBytesTotal + 22);
  const view = new DataView(out.buffer);
  const localOffsets: number[] = [];
  let offset = 0;

  // Fixed deterministic MS-DOS timestamp (1981-07-01 00:00:00 -> date 0x02E1, time 0x0000)
  const dosTime = 0x0000;
  const dosDate = 0x02e1;

  for (const item of normalized) {
    localOffsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true); // UTF-8
    view.setUint16(offset + 8, 0, true); // STORE
    view.setUint16(offset + 10, dosTime, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.dataBytes.length, true);
    view.setUint32(offset + 22, item.dataBytes.length, true);
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    out.set(item.nameBytes, offset + 30);
    out.set(item.dataBytes, offset + 30 + item.nameBytes.length);
    offset += 30 + item.nameBytes.length + item.dataBytes.length;
  }

  const centralDirStart = offset;
  for (let i = 0; i < normalized.length; i += 1) {
    const item = normalized[i]!;
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, dosTime, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.dataBytes.length, true);
    view.setUint32(offset + 24, item.dataBytes.length, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, localOffsets[i]!, true);
    out.set(item.nameBytes, offset + 46);
    offset += 46 + item.nameBytes.length;
  }

  const centralDirSize = offset - centralDirStart;
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, normalized.length, true);
  view.setUint16(offset + 10, normalized.length, true);
  view.setUint32(offset + 12, centralDirSize, true);
  view.setUint32(offset + 16, centralDirStart, true);
  view.setUint16(offset + 20, 0, true);

  return out;
}

function computeAdler32(bytes: Uint8Array): number {
  const MOD_ADLER = 65521;
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    a = (a + bytes[i]!) % MOD_ADLER;
    b = (b + a) % MOD_ADLER;
  }
  return ((b << 16) | a) >>> 0;
}

function makePngChunk(typeAscii: string, payload: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + payload.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, payload.length, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = typeAscii.charCodeAt(i) & 0xff;
  }
  chunk.set(payload, 8);
  const crc = computeCrc32(chunk.subarray(4, 8 + payload.length));
  view.setUint32(8 + payload.length, crc, false);
  return chunk;
}

/**
 * Pure zero-DOM, zero-`node:zlib` valid RGB PNG generator filled with `#FAF5E8` warm cel paper key.
 * Uses RFC 1950 / RFC 1951 stored deflate blocks (`BTYPE=00`) + Adler-32 + IEEE 802.3 CRC-32.
 * Defaults to lightweight `64x36` (`16:9` aspect ratio) so full-project placeholders stay tiny and valid.
 */
export function encodeMinimalPlaceholderPngBytes(
  width = 64,
  height = 36,
  rgb: readonly [number, number, number] = [0xfa, 0xf5, 0xe8],
): Uint8Array {
  const w = Math.max(1, Math.min(1920, Math.trunc(width)));
  const h = Math.max(1, Math.min(1080, Math.trunc(height)));
  const rowStride = 1 + w * 3; // 1 filter byte (0) + RGB pixels
  const rawScanlines = new Uint8Array(h * rowStride);

  for (let y = 0; y < h; y += 1) {
    const rowStart = y * rowStride;
    rawScanlines[rowStart] = 0; // Filter type 0 (None)
    for (let x = 0; x < w; x += 1) {
      const px = rowStart + 1 + x * 3;
      rawScanlines[px] = rgb[0];
      rawScanlines[px + 1] = rgb[1];
      rawScanlines[px + 2] = rgb[2];
    }
  }

  // Wrap rawScanlines inside valid zlib stream (CMF=0x78, FLG=0x01) using stored blocks <= 65535 bytes
  const MAX_BLOCK = 65535;
  const blockCount = Math.max(1, Math.ceil(rawScanlines.length / MAX_BLOCK));
  const zlibPayload = new Uint8Array(2 + blockCount * 5 + rawScanlines.length + 4);
  zlibPayload[0] = 0x78;
  zlibPayload[1] = 0x01;

  let zOff = 2;
  let srcOff = 0;
  for (let bIdx = 0; bIdx < blockCount; bIdx += 1) {
    const isFinal = bIdx === blockCount - 1;
    const len = Math.min(MAX_BLOCK, rawScanlines.length - srcOff);
    const nlen = ~len & 0xffff;
    zlibPayload[zOff] = isFinal ? 0x01 : 0x00;
    zlibPayload[zOff + 1] = len & 0xff;
    zlibPayload[zOff + 2] = (len >>> 8) & 0xff;
    zlibPayload[zOff + 3] = nlen & 0xff;
    zlibPayload[zOff + 4] = (nlen >>> 8) & 0xff;
    zlibPayload.set(rawScanlines.subarray(srcOff, srcOff + len), zOff + 5);
    zOff += 5 + len;
    srcOff += len;
  }

  const adler = computeAdler32(rawScanlines);
  const zView = new DataView(zlibPayload.buffer);
  zView.setUint32(zOff, adler, false);

  // IHDR: width(4), height(4), bitDepth=8, colorType=2 (Truecolour RGB), compression=0, filter=0, interlace=0
  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, w, false);
  ihdrView.setUint32(4, h, false);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrChunk = makePngChunk('IHDR', ihdr);
  const idatChunk = makePngChunk('IDAT', zlibPayload);
  const iendChunk = makePngChunk('IEND', new Uint8Array(0));

  const png = new Uint8Array(
    signature.length + ihdrChunk.length + idatChunk.length + iendChunk.length,
  );
  let pOff = 0;
  png.set(signature, pOff);
  pOff += signature.length;
  png.set(ihdrChunk, pOff);
  pOff += ihdrChunk.length;
  png.set(idatChunk, pOff);
  pOff += idatChunk.length;
  png.set(iendChunk, pOff);
  return png;
}

const ONE_MIB_BYTES = 1024 * 1024;

/**
 * Fast `1 MiB` Head + `1 MiB` Tail + Byte-Size deterministic 64-bit FNV-1a dual-lane hex fingerprint.
 * Avoids hashing multi-GB mezzanine video payloads linearly while guaranteeing stable change detection.
 */
export function computeFastMediaFingerprint(bytes: Uint8Array): string {
  const totalSize = bytes.byteLength;
  const headSlice = bytes.subarray(0, Math.min(ONE_MIB_BYTES, totalSize));
  const tailStart = totalSize > ONE_MIB_BYTES ? Math.max(headSlice.length, totalSize - ONE_MIB_BYTES) : headSlice.length;
  const tailSlice = bytes.subarray(tailStart, totalSize);

  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;

  const feed = (slice: Uint8Array) => {
    for (let i = 0; i < slice.length; i += 1) {
      const b = slice[i]!;
      h1 ^= b;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (b + (i & 0xff)) & 0xff;
      h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
  };

  feed(headSlice);
  feed(tailSlice);

  const headCrc = computeCrc32(headSlice);
  const tailCrc = computeCrc32(tailSlice);
  return [
    totalSize.toString(16).padStart(8, '0'),
    h1.toString(16).padStart(8, '0'),
    h2.toString(16).padStart(8, '0'),
    ((headCrc ^ tailCrc) >>> 0).toString(16).padStart(8, '0'),
  ].join('');
}

export interface PlannedScaffoldFileEntry {
  relPath: string;
  kind: 'directory_keep' | 'project_manifest' | 'plate_placeholder' | 'stage_ref_placeholder' | 'ocf_placeholder';
  isPlaceholder: boolean;
  sceneNumber?: number;
  shotNumber?: number;
  handle?: `@${string}`;
}

export interface ScaffoldPlannerInput {
  projectId: string;
  projectTitle: string;
  scenes: ReadonlyArray<{
    sceneNumber: number;
    shotCount?: number;
  }>;
  characters?: ReadonlyArray<{
    handle: `@${string}`;
    characterName: string;
    label: string;
    isPet?: boolean;
  }>;
  locations?: ReadonlyArray<{
    handle: `@${string}`;
    label: string;
    isVehicleOrProp?: boolean;
  }>;
  includeShotPlaceholders?: boolean;
}

/**
 * Plans the deterministic ArtCraft-first studio file tree (`00_PROJECT` .. `08_TURNOVER`)
 * including `#FAF5E8` placeholder paths ready to be upgraded atomically in place without `_v02` suffixes.
 */
export function planCompleteProjectScaffoldTree(
  input: ScaffoldPlannerInput,
): PlannedScaffoldFileEntry[] {
  const entries: PlannedScaffoldFileEntry[] = [];
  const seenPaths = new Set<string>();

  const pushUnique = (entry: PlannedScaffoldFileEntry) => {
    if (seenPaths.has(entry.relPath)) return;
    seenPaths.add(entry.relPath);
    entries.push(entry);
  };

  for (const dir of STUDIO_DIRS) {
    pushUnique({
      relPath: `${dir}/.gitkeep`,
      kind: 'directory_keep',
      isPlaceholder: false,
    });
  }

  pushUnique({
    relPath: `00_PROJECT/${craftSafeFileName(`${input.projectId}_manifest.json`)}`,
    kind: 'project_manifest',
    isPlaceholder: false,
  });

  for (const ch of input.characters ?? []) {
    const relPath = buildCanonicalPlateRelPath({
      category: ch.isPet ? 'pet' : 'character',
      subject: ch.handle.replace(/^@/, ''),
      look: 'Master',
      clock: 'OUTFIT',
      ext: 'png',
    });
    pushUnique({
      relPath,
      kind: 'plate_placeholder',
      isPlaceholder: true,
      handle: ch.handle,
    });
  }

  for (const loc of input.locations ?? []) {
    const relPath = buildCanonicalPlateRelPath({
      category: loc.isVehicleOrProp ? 'prop' : 'scene',
      subject: loc.handle.replace(/^@/, ''),
      clock: loc.isVehicleOrProp ? 'OUTFIT' : 'DAY',
      ext: 'png',
    });
    pushUnique({
      relPath,
      kind: 'plate_placeholder',
      isPlaceholder: true,
      handle: loc.handle,
    });
  }

  if (input.includeShotPlaceholders !== false) {
    for (const sc of input.scenes) {
      const count = Math.max(1, sc.shotCount ?? 1);
      for (let sh = 1; sh <= count; sh += 1) {
        pushUnique({
          relPath: buildCanonicalStageRefRelPath(sc.sceneNumber, sh, 'start'),
          kind: 'stage_ref_placeholder',
          isPlaceholder: true,
          sceneNumber: sc.sceneNumber,
          shotNumber: sh,
        });
        pushUnique({
          relPath: buildCanonicalTakeMediaRelPaths(sc.sceneNumber, sh, 1).ocfPlaceholderPngRelPath,
          kind: 'ocf_placeholder',
          isPlaceholder: true,
          sceneNumber: sc.sceneNumber,
          shotNumber: sh,
        });
      }
    }
  }

  return entries;
}
