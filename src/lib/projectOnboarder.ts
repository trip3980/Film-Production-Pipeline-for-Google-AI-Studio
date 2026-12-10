// SPDX-License-Identifier: Apache-2.0
import type { PhysicalSceneState, HardTransitionSpec } from './filmLanguageTriggers';
import { parseFountainSceneToScriptBeats } from './fountainImporter';
import {
  CHARACTER_REFERENCE_BIBLE,
  MASTER_LOCATION_BIBLE,
  SCREENPLAY_135_SCENES,
  type CharacterReferenceSpec,
  type MasterLocationSpec,
  type ScenePacingMode,
  type ScreenplaySceneSpec,
  type ScriptBeatSpec,
} from './movieBibleData';
import { ShotScale, SpeechMode } from './pipelineRules';
import {
  type ChronologicalSceneRoadmap,
  type FlowIngredientSpec,
  resolveChronologicalSceneRoadmap,
} from './sceneAutoResolver';
import { CompositionType, type TheatricalCutDescriptor } from './shotDecisionEngine';
import {
  type CameraLockPresetId,
  type CustomTriggerPropSpec,
  type GeminiSceneRefinementItem,
  type ProjectCharacterManifestEntry,
  type ProjectPack,
  type ProjectSceneSheetManifestEntry,
  type VisualStylePresetId,
  getVisualStylePresetSpec,
  manifestCharacterToIngredient,
  manifestSceneSheetToIngredient,
} from '../types/projectPack';
import { craftAiCore, Type } from '../craft/craftAiCore';
import { resolveActiveGeminiApiKey } from './studioSettingsStore';

export const DEFAULT_GOLD_STANDARD_PROJECT_ID = 'the-me-inside-of-me';

export interface ExtractedPdfPageText {
  pdfName: string;
  pageNumber: number;
  text: string;
}

export interface OnboardNewProjectInput {
  projectId?: string;
  projectTitle: string;
  subtitle?: string;
  visualStylePreset?: VisualStylePresetId;
  customStyleNotes?: string;
  cameraLockPreset?: CameraLockPresetId;
  screenplayText: string;
  characterPdfPages?: ExtractedPdfPageText[];
  scenePdfPages?: ExtractedPdfPageText[];
}

export interface GeminiRefinementResult {
  pack: ProjectPack;
  refinedSceneCount: number;
  totalBatches: number;
  completedBatches: number;
  usedFallback: boolean;
  statusMessage: string;
}

/**
 * Chunks an arbitrary screenplay scene array into bounded ~20-scene batches
 * so structured JSON Gemini calls never truncate on 135-scene feature scripts.
 */
export function chunkScenesForEnrichment<T>(
  scenes: readonly T[],
  batchSize = 20,
): T[][] {
  const safeBatchSize = Math.max(1, Math.min(25, Math.floor(batchSize) || 20));
  const chunks: T[][] = [];
  for (let i = 0; i < scenes.length; i += safeBatchSize) {
    chunks.push(scenes.slice(i, i + safeBatchSize));
  }
  return chunks;
}

let cachedGoldStandardManifests: {
  characterManifest: ProjectCharacterManifestEntry[];
  sceneSheetManifest: ProjectSceneSheetManifestEntry[];
} | null = null;

function buildGoldStandardManifests(): {
  characterManifest: ProjectCharacterManifestEntry[];
  sceneSheetManifest: ProjectSceneSheetManifestEntry[];
} {
  if (cachedGoldStandardManifests) {
    return cachedGoldStandardManifests;
  }

  const charMap = new Map<string, ProjectCharacterManifestEntry>();
  const sheetMap = new Map<string, ProjectSceneSheetManifestEntry>();

  for (const scene of SCREENPLAY_135_SCENES) {
    const roadmap = resolveChronologicalSceneRoadmap(scene.sceneNumber);

    for (const c of roadmap.characterIngredients) {
      const existing = charMap.get(c.handle);
      if (existing) {
        if (!existing.sceneNumbers.includes(scene.sceneNumber)) {
          existing.sceneNumbers.push(scene.sceneNumber);
        }
      } else {
        charMap.set(c.handle, {
          lookId: c.refId,
          handle: c.handle,
          characterKey: c.characterKey ?? 'character',
          characterName: c.label.split('—')[0].trim(),
          speakerId: c.speakerId ?? c.characterKey ?? 'freddie',
          label: c.label,
          pdfName: c.pdfName,
          pdfPage: c.pdfPage,
          visualDescriptor: c.visualDescriptor,
          negativeSurfaceLock: c.negativeSurfaceLock,
          sceneNumbers: [scene.sceneNumber],
          watchAllowed: c.watchAllowed,
        });
      }
    }

    const roomAndProps = [
      roadmap.primarySceneIngredient,
      ...roadmap.subRoomSceneIngredients,
      ...roadmap.propIngredients,
    ];
    for (const s of roomAndProps) {
      const existing = sheetMap.get(s.handle);
      if (existing) {
        if (!existing.sceneNumbers.includes(scene.sceneNumber)) {
          existing.sceneNumbers.push(scene.sceneNumber);
        }
      } else {
        sheetMap.set(s.handle, {
          refId: s.refId,
          handle: s.handle,
          kind: s.kind === 'prop' ? 'prop' : 'scene',
          locationKey: s.kind === 'scene' ? scene.locationKey : undefined,
          label: s.label,
          pdfName: s.pdfName,
          pdfPage: s.pdfPage,
          visualDescriptor: s.visualDescriptor,
          negativeSurfaceLock: s.negativeSurfaceLock,
          sceneNumbers: [scene.sceneNumber],
        });
      }
    }
  }

  cachedGoldStandardManifests = {
    characterManifest: Array.from(charMap.values()),
    sceneSheetManifest: Array.from(sheetMap.values()),
  };
  return cachedGoldStandardManifests;
}

/**
 * Wraps the permanent 135-scene *The Me Inside of Me* production bible as the built-in
 * default Gold-Standard `ProjectPack` (`projectId: "the-me-inside-of-me"`).
 */
export function buildDefaultGoldStandardProjectPack(options?: {
  sceneShotOverrides?: Record<number, TheatricalCutDescriptor[]>;
  customFountainBeatsByScene?: Record<number, ScriptBeatSpec[]>;
  fountainNoticeByScene?: Record<number, string>;
  completedShotIds?: Record<string, boolean>;
  visualStylePreset?: VisualStylePresetId;
  cameraLockPreset?: CameraLockPresetId;
}): ProjectPack {
  const nowIso = new Date().toISOString();
  const manifests = buildGoldStandardManifests();
  return {
    projectId: DEFAULT_GOLD_STANDARD_PROJECT_ID,
    projectTitle: 'The Me Inside of Me',
    subtitle: '135 Scenes — Gold-Standard Model',
    isBuiltInGoldStandard: true,
    createdAtIso: '2026-01-01T00:00:00.000Z',
    updatedAtIso: nowIso,
    visualStylePreset: options?.visualStylePreset ?? 'GHIBLI_1980S_2D_CEL_GOUACHE',
    customStyleNotes: '',
    cameraLockPreset: options?.cameraLockPreset ?? 'LOCKED_2D_MULTIPLANE',
    scenes: SCREENPLAY_135_SCENES,
    charactersByKey: CHARACTER_REFERENCE_BIBLE,
    locationsByKey: MASTER_LOCATION_BIBLE,
    characterManifest: manifests.characterManifest,
    sceneSheetManifest: manifests.sceneSheetManifest,
    customTriggerProps: [],
    sceneShotOverrides: options?.sceneShotOverrides ?? {},
    customFountainBeatsByScene: options?.customFountainBeatsByScene ?? {},
    fountainNoticeByScene: options?.fountainNoticeByScene ?? {},
    completedShotIds: options?.completedShotIds ?? {},
  };
}

/**
 * Crash-safe browser PDF text extractor for Character and Scene Reference PDFs.
 * Lazy-loads `pdfjs-dist` inside `try/catch` so malformed PDFs or headless test runners never crash.
 */
export async function extractPdfPagesTextSafely(
  files: File[],
  maxPagesPerPdf = 80,
): Promise<ExtractedPdfPageText[]> {
  if (!files || files.length === 0 || typeof window === 'undefined') {
    return [];
  }

  const extracted: ExtractedPdfPageText[] = [];
  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();

    for (const file of files) {
      let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;
      try {
        const buffer = await file.arrayBuffer();
        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const doc = await loadingTask.promise;
        const limit = Math.min(doc.numPages, maxPagesPerPdf);
        for (let p = 1; p <= limit; p += 1) {
          const page = await doc.getPage(p);
          const content = await page.getTextContent();
          const pageText = content.items
            .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
          extracted.push({
            pdfName: file.name,
            pageNumber: p,
            text: pageText,
          });
        }
        await doc.cleanup();
      } catch {
        // Skip unreadable individual PDF cleanly without crashing onboarding
      } finally {
        if (loadingTask) {
          try {
            await loadingTask.destroy();
          } catch {
            // Ignore worker cleanup errors
          }
        }
      }
    }
  } catch {
    return [];
  }

  return extracted;
}

const SLUGLINE_HEADING_REGEX =
  /^(?:INT\.|EXT\.|INT\.\/EXT\.|EXT\.\/INT\.|I\/E\.)\s+.+/i;
const FORCED_HEADING_REGEX = /^\.[A-Z0-9].+/;
const ACT_MARKER_REGEX = /^#*\s*(ACT\s+(?:I{1,3}|IV|ONE|TWO|THREE|FOUR|1|2|3|4))\b.*$/i;
const TITLE_METADATA_REGEX = /^Title\s*:\s*(.+)$/i;
const METADATA_HEADER_REGEX =
  /^(?:Title|Credit|Author|Authors|Source|Draft date|Contact|Copyright|Notes)\s*:/i;

function slugifyId(raw: string, fallback = 'project'): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || fallback;
}

function toPascalToken(raw: string): string {
  return raw
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()))
    .join('_');
}

function toSafeHandle(prefix: string, name: string, indexNum = 1): `@${string}` {
  const base = toPascalToken(name) || prefix;
  const suffix = String(indexNum).padStart(2, '0');
  const raw = base.endsWith(`_${suffix}`) ? base : `${base}_${suffix}`;
  return `@${raw.replace(/^@+/, '')}` as `@${string}`;
}

export function parseSceneNumbersRoadmapFromText(text: string): number[] {
  const nums = new Set<number>();
  const regex = /\bScenes?\s*[:#-]?\s*([0-9,\s–—-]+)/gi;
  let match: RegExpExecArray | null = regex.exec(text);
  while (match) {
    const body = match[1];
    const parts = body.split(/[,]+/);
    for (const part of parts) {
      const rangeMatch = /(\d{1,3})\s*[–—-]\s*(\d{1,3})/.exec(part);
      if (rangeMatch) {
        const start = Number(rangeMatch[1]);
        const end = Number(rangeMatch[2]);
        if (start >= 1 && end >= start && end - start <= 200) {
          for (let n = start; n <= end; n += 1) nums.add(n);
        }
      } else {
        const single = /(\d{1,3})/.exec(part);
        if (single) {
          const val = Number(single[1]);
          if (val >= 1 && val <= 500) nums.add(val);
        }
      }
    }
    match = regex.exec(text);
  }
  return Array.from(nums).sort((a, b) => a - b);
}

interface RawSplitFountainScene {
  sceneNumber: number;
  actHint: string | null;
  slugline: string;
  rawBlock: string;
  trailingTransition: string | null;
}

export function splitScreenplayIntoRawScenes(screenplayText: string): {
  detectedTitle: string | null;
  rawScenes: RawSplitFountainScene[];
} {
  const lines = screenplayText.replace(/\r\n/g, '\n').split('\n');
  let detectedTitle: string | null = null;
  let idx = 0;

  if (lines.length > 0 && METADATA_HEADER_REGEX.test(lines[0].trim())) {
    while (idx < lines.length && lines[idx].trim() !== '') {
      const tm = TITLE_METADATA_REGEX.exec(lines[idx].trim());
      if (tm && !detectedTitle) {
        detectedTitle = tm[1].trim();
      }
      idx += 1;
    }
  }

  const rawScenes: RawSplitFountainScene[] = [];
  let currentAct: string | null = null;
  let currentSlug: string | null = null;
  let currentLines: string[] = [];
  let lastTransition: string | null = null;

  const flushScene = () => {
    const block = currentLines.join('\n').trim();
    if (!currentSlug && !block) return;
    const slug = currentSlug ?? 'INT. STUDIO SOUNDSTAGE - DAY';
    rawScenes.push({
      sceneNumber: rawScenes.length + 1,
      actHint: currentAct,
      slugline: slug,
      rawBlock: currentSlug ? `${slug}\n\n${block}` : `${slug}\n\n${block}`,
      trailingTransition: lastTransition,
    });
    currentSlug = null;
    currentLines = [];
    lastTransition = null;
  };

  for (; idx < lines.length; idx += 1) {
    const rawLine = lines[idx];
    const trimmed = rawLine.trim();

    const actMatch = ACT_MARKER_REGEX.exec(trimmed);
    if (actMatch) {
      currentAct = actMatch[1].toUpperCase().replace(/\s+/g, ' ');
      continue;
    }

    const isHeading =
      SLUGLINE_HEADING_REGEX.test(trimmed) ||
      (FORCED_HEADING_REGEX.test(trimmed) && !trimmed.startsWith('..'));

    if (isHeading) {
      if (currentSlug || currentLines.some((l) => l.trim().length > 0)) {
        flushScene();
      }
      currentSlug = trimmed.startsWith('.') ? trimmed.slice(1).trim() : trimmed;
      currentLines = [];
      continue;
    }

    if (/^(?:MATCH\s+CUT\s+TO:|SMASH\s+CUT\s+TO:|DISSOLVE\s+TO:|CUT\s+TO:)\s*$/i.test(trimmed)) {
      lastTransition = trimmed.toUpperCase();
    }
    currentLines.push(rawLine);
  }

  flushScene();

  if (rawScenes.length === 0) {
    rawScenes.push({
      sceneNumber: 1,
      actHint: 'Act I',
      slugline: 'INT. MAIN LOCATION - DAY',
      rawBlock: 'INT. MAIN LOCATION - DAY\n\nA quiet opening tableau settles inside the room.',
      trailingTransition: null,
    });
  }

  return { detectedTitle, rawScenes };
}

function inferActForScene(sceneNumber: number, totalScenes: number, actHint: string | null): string {
  if (actHint) {
    if (/\b(?:ONE|1|I)\b/i.test(actHint) && !/\b(?:II|III|IV)\b/i.test(actHint)) return 'Act I';
    if (/\b(?:TWO|2|II)\b/i.test(actHint) && !/\bIII\b/i.test(actHint)) return 'Act II';
    if (/\b(?:THREE|3|III|FOUR|4|IV)\b/i.test(actHint)) return 'Act III';
  }
  if (totalScenes <= 3) return 'Act I';
  const ratio = sceneNumber / totalScenes;
  if (ratio <= 0.27) return 'Act I';
  if (ratio <= 0.76) return 'Act II';
  return 'Act III';
}

function inferEraFromSlugline(slugline: string): string {
  const yearMatch = /\b(18\d{2}|19\d{2}|20\d{2}s?)\b/i.exec(slugline);
  const isFlashback = /\b(?:FLASHBACK|PAST|MEMORY)\b/i.test(slugline);
  if (yearMatch) {
    return isFlashback ? `${yearMatch[1]} (Flashback)` : yearMatch[1];
  }
  if (isFlashback) return 'Flashback Era';
  return 'Present Timeline';
}

function extractLocationTitleFromSlugline(slugline: string): {
  locationKey: string;
  locationName: string;
  isInterior: boolean;
  timeOfDay: string;
} {
  const isInterior = !/^EXT\./i.test(slugline.trim());
  const stripped = slugline
    .replace(/^(?:INT\.\/EXT\.|EXT\.\/INT\.|INT\.|EXT\.|I\/E\.)\s*/i, '')
    .trim();
  const segments = stripped
    .split(/\s+-\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const timeTokens = /^(?:DAY|NIGHT|DAWN|DUSK|MORNING|AFTERNOON|LATE AFTERNOON|EVENING|CONTINUOUS|MOMENTS LATER|LATER|SAME|SUNSET|MIDNIGHT)/i;
  let timeOfDay = 'DAY';
  const placeParts: string[] = [];

  for (const seg of segments) {
    if (timeTokens.test(seg) && placeParts.length > 0) {
      timeOfDay = seg.replace(/\([^)]*\)/g, '').trim() || 'DAY';
    } else {
      placeParts.push(seg.replace(/\([^)]*\)/g, '').trim());
    }
  }

  const rawName = (placeParts.join(' — ') || stripped || 'Studio Location').trim();
  const locationKey = `loc_${slugifyId(placeParts[0] || rawName, 'main_stage').replace(/-/g, '_')}`;
  return {
    locationKey,
    locationName: rawName,
    isInterior,
    timeOfDay,
  };
}

function inferPacingModeFromSceneText(
  slugline: string,
  combinedText: string,
  spokenCount: number,
): ScenePacingMode {
  if (/\b(?:CRASH|TURBULENCE|EXPLOSION|SIREN|EMERGENCY|COLLISION|STORM|CRISIS)\b/i.test(combinedText)) {
    return 'CRISIS_MONTAGE';
  }
  if (/\b(?:MONTAGE|SPREE|TRYING ON|BOUTIQUE)\b/i.test(`${slugline} ${combinedText}`)) {
    return 'SPREE_MONTAGE';
  }
  if (
    spokenCount <= 1 &&
    /\b(?:SILENCE|STILLNESS|EMPTY|CEMETERY|DAWN|ALONE|QUIET|STARES)\b/i.test(combinedText)
  ) {
    return 'CONTEMPLATIVE_HOLD';
  }
  return 'STANDARD_DIALOGUE';
}

const COMMON_HERO_PROP_PATTERNS: ReadonlyArray<{
  keyword: string;
  regex: RegExp;
  label: string;
  descriptor: string;
}> = [
  {
    keyword: 'sketchbook',
    regex: /\b(?:sketchbook|sketch\s+pad|charcoal\s+sheet|drawing\s+pad|canvas)\b/i,
    label: 'Artist Sketchbook & Charcoal Study Sheet',
    descriptor: 'open cream paper sketchbook covered in non-textual charcoal tonal studies with zero readable words',
  },
  {
    keyword: 'watch',
    regex: /\b(?:wristwatch|pocket\s+watch|watch)\b/i,
    label: 'Brushed Mechanical Wristwatch',
    descriptor: 'brushed stainless-steel analog wristwatch with leather strap and clear dial hands',
  },
  {
    keyword: 'letter',
    regex: /\b(?:letter|envelope|manuscript|folder|dossier|notebook|journal)\b/i,
    label: 'Folded Stationery Letter & Dossier Folder',
    descriptor: 'tactile folded cream paper letter and manila folder rendered with painterly non-textual ink lines and zero readable English words',
  },
  {
    keyword: 'photograph',
    regex: /\b(?:photograph|framed\s+photo|portrait|polaroid)\b/i,
    label: 'Wood-Framed Archival Portrait Photograph',
    descriptor: 'warm wood-framed family portrait photograph with non-textual mat border',
  },
  {
    keyword: 'keys',
    regex: /\b(?:car\s+keys|brass\s+key|keychain|ignition\s+key)\b/i,
    label: 'Brass Keyring & Ignition Key',
    descriptor: 'worn brass key and metal keyring resting cleanly in hand or on tabletop',
  },
  {
    keyword: 'coffee',
    regex: /\b(?:coffee\s+cup|mug|teacup|espresso|tumbler|glass\s+of\s+milk)\b/i,
    label: 'Ceramic Diner Mug & Saucer',
    descriptor: 'warm glazed ceramic coffee mug resting on a saucer with faint steam',
  },
  {
    keyword: 'phone',
    regex: /\b(?:rotary\s+phone|telephone|receiver|payphone)\b/i,
    label: 'Analog Desk Telephone Receiver',
    descriptor: 'heavy corded rotary desk telephone with coiled cord and cradle',
  },
];

function buildCharacterEntriesFromPdfPages(
  pages: ExtractedPdfPageText[],
  styleNegLock: string,
): ProjectCharacterManifestEntry[] {
  const entries: ProjectCharacterManifestEntry[] = [];
  const usedHandles = new Set<string>();

  for (const page of pages) {
    const txt = page.text.trim();
    if (!txt) continue;

    const lookMatch = /\b(look-[a-z0-9_-]+)\b/i.exec(txt);
    const handleMatch = /(@[A-Za-z][A-Za-z0-9_]{2,40})/.exec(txt);
    const sceneNumbers = parseSceneNumbersRoadmapFromText(txt);

    // Derive character name from leading title words or lookId
    const firstSegment = txt.split(/[|•·—–\n]/)[0]?.trim() ?? '';
    const cleanName =
      firstSegment
        .replace(/^(?:CHARACTER\s+SHEET|REFERENCE\s+SHEET|TURNAROUND)\s*[:#-]?\s*/i, '')
        .slice(0, 48)
        .trim() ||
      (lookMatch ? lookMatch[1].replace(/^look-/i, '').replace(/-/g, ' ') : `Character Page ${page.pageNumber}`);

    const speakerId = slugifyId(cleanName.split(/\s+/)[0] || 'character', 'character').replace(/-/g, '_');
    const lookId = lookMatch ? lookMatch[1].toLowerCase() : `look-${slugifyId(cleanName)}-${String(page.pageNumber).padStart(2, '0')}`;
    let handle: `@${string}` = handleMatch
      ? (handleMatch[1] as `@${string}`)
      : toSafeHandle('Char', cleanName, page.pageNumber);

    if (usedHandles.has(handle)) {
      handle = `${handle}_P${page.pageNumber}` as `@${string}`;
    }
    usedHandles.add(handle);

    entries.push({
      lookId,
      handle,
      characterKey: speakerId,
      characterName: cleanName,
      speakerId,
      label: `${cleanName} (${page.pdfName} p. ${page.pageNumber})`,
      pdfName: page.pdfName,
      pdfPage: page.pageNumber,
      visualDescriptor: txt.slice(0, 190).replace(/[{}\[\]`"'“”‘’]/g, '').trim(),
      negativeSurfaceLock: `1-character turnaround consistency, ${styleNegLock}`,
      sceneNumbers,
    });
  }

  return entries;
}

function buildSceneEntriesFromPdfPages(
  pages: ExtractedPdfPageText[],
  styleNegLock: string,
): ProjectSceneSheetManifestEntry[] {
  const entries: ProjectSceneSheetManifestEntry[] = [];
  const usedHandles = new Set<string>();

  for (const page of pages) {
    const txt = page.text.trim();
    if (!txt) continue;

    const refMatch = /\b((?:loc|fh|prop)-[a-z0-9_-]+)\b/i.exec(txt);
    const handleMatch = /(@[A-Za-z][A-Za-z0-9_]{2,40})/.exec(txt);
    const sceneNumbers = parseSceneNumbersRoadmapFromText(txt);
    const isProp = Boolean(refMatch && refMatch[1].toLowerCase().startsWith('prop-')) || /\bPROP\s+SHEET\b/i.test(txt);

    const firstSegment = txt.split(/[|•·—–\n]/)[0]?.trim() ?? '';
    const cleanLabel =
      firstSegment
        .replace(/^(?:SCENE\s+SHEET|LOCATION\s+SHEET|PROP\s+SHEET)\s*[:#-]?\s*/i, '')
        .slice(0, 60)
        .trim() || `Location Plate ${page.pageNumber}`;

    const refId = refMatch
      ? refMatch[1].toLowerCase()
      : `${isProp ? 'prop' : 'loc'}-${slugifyId(cleanLabel)}-${String(page.pageNumber).padStart(2, '0')}`;
    let handle: `@${string}` = handleMatch
      ? (handleMatch[1] as `@${string}`)
      : toSafeHandle(isProp ? 'Prop' : 'Loc', cleanLabel, page.pageNumber);

    if (usedHandles.has(handle)) {
      handle = `${handle}_P${page.pageNumber}` as `@${string}`;
    }
    usedHandles.add(handle);

    entries.push({
      refId,
      handle,
      kind: isProp ? 'prop' : 'scene',
      locationKey: isProp ? undefined : `loc_${slugifyId(cleanLabel).replace(/-/g, '_')}`,
      label: cleanLabel,
      pdfName: page.pdfName,
      pdfPage: page.pageNumber,
      visualDescriptor: txt.slice(0, 190).replace(/[{}\[\]`"'“”‘’]/g, '').trim(),
      negativeSurfaceLock: styleNegLock,
      sceneNumbers,
    });
  }

  return entries;
}

/**
 * Instant, deterministic Zero-API-Key `ProjectPack` Auto-Builder.
 * Parses any multi-scene `.fountain` / `.txt` screenplay (`1..N` scenes) and optional
 * Character / Scene Reference PDF page texts into a runnable `ProjectPack`.
 */
export function buildProjectPackFromScreenplayAndPdfs(
  input: OnboardNewProjectInput,
): ProjectPack {
  const nowIso = new Date().toISOString();
  const visualStylePreset: VisualStylePresetId =
    input.visualStylePreset ?? 'GHIBLI_1980S_2D_CEL_GOUACHE';
  const cameraLockPreset: CameraLockPresetId =
    input.cameraLockPreset ?? 'LOCKED_2D_MULTIPLANE';
  const styleSpec = getVisualStylePresetSpec(visualStylePreset);

  const { detectedTitle, rawScenes } = splitScreenplayIntoRawScenes(input.screenplayText);
  const projectTitle = (input.projectTitle || detectedTitle || 'Untitled Feature Film').trim();
  const projectId =
    input.projectId?.trim() || `${slugifyId(projectTitle)}-${Date.now().toString(36).slice(-4)}`;

  const pdfCharEntries = buildCharacterEntriesFromPdfPages(
    input.characterPdfPages ?? [],
    styleSpec.defaultNegativeLock,
  );
  const pdfSceneEntries = buildSceneEntriesFromPdfPages(
    input.scenePdfPages ?? [],
    styleSpec.defaultNegativeLock,
  );

  const charactersByKey: Record<string, CharacterReferenceSpec> = {};
  const locationsByKey: Record<string, MasterLocationSpec> = {};
  const characterManifest: ProjectCharacterManifestEntry[] = [...pdfCharEntries];
  const sceneSheetManifest: ProjectSceneSheetManifestEntry[] = [...pdfSceneEntries];
  const customTriggerProps: CustomTriggerPropSpec[] = [];

  for (const entry of pdfCharEntries) {
    if (!charactersByKey[entry.characterKey]) {
      charactersByKey[entry.characterKey] = {
        key: entry.characterKey,
        lookRefId: entry.lookId,
        characterName: entry.characterName,
        ageEra: 'Principal Cast',
        wardrobeSummary: entry.visualDescriptor,
        voiceProfileId: entry.speakerId,
        referenceSheetPdf: entry.pdfName,
        visualDescriptor: entry.visualDescriptor,
        nameAliases: [entry.characterName, entry.characterName.split(/\s+/)[0]],
      };
    }
  }

  let autoCharPageCounter = pdfCharEntries.length + 1;
  let autoLocPageCounter = pdfSceneEntries.filter((e) => e.kind === 'scene').length + 1;
  let autoPropPageCounter = pdfSceneEntries.filter((e) => e.kind === 'prop').length + 1;

  const ensureCharacterKey = (speakerId: string, sceneNumber: number): string => {
    const cleanKey = speakerId.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'protagonist';
    const existingPdfEntry = characterManifest.find(
      (c) =>
        c.characterKey === cleanKey ||
        c.speakerId === cleanKey ||
        c.characterName.toLowerCase().includes(cleanKey),
    );
    if (existingPdfEntry) {
      if (
        existingPdfEntry.sceneNumbers.length > 0 &&
        !existingPdfEntry.sceneNumbers.includes(sceneNumber)
      ) {
        existingPdfEntry.sceneNumbers.push(sceneNumber);
      }
      if (!charactersByKey[existingPdfEntry.characterKey]) {
        charactersByKey[existingPdfEntry.characterKey] = {
          key: existingPdfEntry.characterKey,
          lookRefId: existingPdfEntry.lookId,
          characterName: existingPdfEntry.characterName,
          ageEra: 'Principal Cast',
          wardrobeSummary: existingPdfEntry.visualDescriptor,
          voiceProfileId: existingPdfEntry.speakerId,
          referenceSheetPdf: existingPdfEntry.pdfName,
          visualDescriptor: existingPdfEntry.visualDescriptor,
          nameAliases: [existingPdfEntry.characterName],
        };
      }
      return existingPdfEntry.characterKey;
    }

    const displayName = cleanKey
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    const handle = toSafeHandle('', displayName, 1);
    const lookId = `look-${cleanKey}-01`;
    const pageNum = autoCharPageCounter;
    autoCharPageCounter += 1;
    const descriptor = `${displayName} in period-accurate screen wardrobe rendered in ${styleSpec.shortTag} style with consistent facial proportions`;

    characterManifest.push({
      lookId,
      handle,
      characterKey: cleanKey,
      characterName: displayName,
      speakerId: cleanKey,
      label: `${displayName} — Primary Turnaround Sheet`,
      pdfName: 'CharacterReferenceSheets.pdf',
      pdfPage: pageNum,
      visualDescriptor: descriptor,
      negativeSurfaceLock: `consistent 1-character turnaround sheet, ${styleSpec.defaultNegativeLock}`,
      sceneNumbers: [sceneNumber],
    });

    charactersByKey[cleanKey] = {
      key: cleanKey,
      lookRefId: lookId,
      characterName: displayName,
      ageEra: 'Principal Cast',
      wardrobeSummary: descriptor,
      voiceProfileId: cleanKey,
      referenceSheetPdf: 'CharacterReferenceSheets.pdf',
      visualDescriptor: descriptor,
      nameAliases: [displayName],
    };

    return cleanKey;
  };

  const ensureLocationForSlug = (
    slugline: string,
    sceneNumber: number,
    propRefIds: string[],
  ): string => {
    const { locationKey, locationName, isInterior, timeOfDay } =
      extractLocationTitleFromSlugline(slugline);

    const matchedPdfSheet = sceneSheetManifest.find(
      (s) =>
        s.kind === 'scene' &&
        (s.sceneNumbers.includes(sceneNumber) ||
          s.locationKey === locationKey ||
          locationName.toLowerCase().includes(s.label.toLowerCase().slice(0, 12))),
    );

    if (matchedPdfSheet) {
      const effectiveLocKey = matchedPdfSheet.locationKey ?? locationKey;
      matchedPdfSheet.locationKey = effectiveLocKey;
      if (!matchedPdfSheet.sceneNumbers.includes(sceneNumber)) {
        matchedPdfSheet.sceneNumbers.push(sceneNumber);
      }
      if (!locationsByKey[effectiveLocKey]) {
        locationsByKey[effectiveLocKey] = {
          key: effectiveLocKey,
          canonicalRoomRef: matchedPdfSheet.refId,
          name: matchedPdfSheet.label,
          region: 'Feature Production Set',
          isInterior,
          architectureAndLighting: matchedPdfSheet.visualDescriptor,
          foregroundAnchor: 'Architectural foreground framing plane',
          backgroundAnchor: 'Composed depth background wall and natural light source',
          environmentalClock: timeOfDay,
          canonicalProps: propRefIds,
        };
      } else {
        for (const pId of propRefIds) {
          if (!locationsByKey[effectiveLocKey].canonicalProps.includes(pId)) {
            locationsByKey[effectiveLocKey].canonicalProps.push(pId);
          }
        }
      }
      return effectiveLocKey;
    }

    if (!locationsByKey[locationKey]) {
      const refId = `loc-${slugifyId(locationName)}-01`;
      const handle = toSafeHandle('', locationName.slice(0, 28), 1);
      const pageNum = autoLocPageCounter;
      autoLocPageCounter += 1;
      const archDesc = `${isInterior ? 'Interior' : 'Exterior'} ${locationName} (${timeOfDay}) rendered in ${styleSpec.shortTag} lighting and architectural geometry`;

      sceneSheetManifest.push({
        refId,
        handle,
        kind: 'scene',
        locationKey,
        label: locationName,
        pdfName: 'SceneAndLocationReferenceSheets.pdf',
        pdfPage: pageNum,
        visualDescriptor: archDesc,
        negativeSurfaceLock: styleSpec.defaultNegativeLock,
        sceneNumbers: [sceneNumber],
      });

      locationsByKey[locationKey] = {
        key: locationKey,
        canonicalRoomRef: refId,
        name: locationName,
        region: 'Feature Production Set',
        isInterior,
        architectureAndLighting: archDesc,
        foregroundAnchor: 'Primary room foreground anchor',
        backgroundAnchor: 'Architectural background depth plane',
        environmentalClock: timeOfDay,
        canonicalProps: propRefIds,
      };
    } else {
      const sheet = sceneSheetManifest.find((s) => s.locationKey === locationKey);
      if (sheet && !sheet.sceneNumbers.includes(sceneNumber)) {
        sheet.sceneNumbers.push(sceneNumber);
      }
      for (const pId of propRefIds) {
        if (!locationsByKey[locationKey].canonicalProps.includes(pId)) {
          locationsByKey[locationKey].canonicalProps.push(pId);
        }
      }
    }

    return locationKey;
  };

  const scenes: ScreenplaySceneSpec[] = rawScenes.map((raw) => {
    const parsed = parseFountainSceneToScriptBeats(raw.rawBlock, {
      sceneNumber: raw.sceneNumber,
    });
    const slugline = parsed.slugline ?? raw.slugline;
    const act = inferActForScene(raw.sceneNumber, rawScenes.length, raw.actHint);
    const era = inferEraFromSlugline(slugline);

    const actionBeats = parsed.scriptBeats.filter((b) => !b.line);
    const dialogueBeats = parsed.scriptBeats.filter((b) => Boolean(b.line));
    const combinedText = [
      slugline,
      ...parsed.scriptBeats.map((b) => `${b.action} ${b.line ?? ''}`),
    ].join(' ');

    // Detect tactile hero props for "Say Dog, See Dog" triggers
    const scenePropRefIds: string[] = [];
    for (const pat of COMMON_HERO_PROP_PATTERNS) {
      if (pat.regex.test(combinedText)) {
        const propId = `prop-${pat.keyword}-01`;
        scenePropRefIds.push(propId);
        let existingProp = customTriggerProps.find((p) => p.propId === propId);
        if (!existingProp) {
          const handle = toSafeHandle('Prop', pat.keyword, 1);
          const pageNum = autoPropPageCounter;
          autoPropPageCounter += 1;
          existingProp = {
            propId,
            handle,
            label: pat.label,
            keywords: [pat.keyword],
            pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
            pdfPage: pageNum,
            visualDescriptor: pat.descriptor,
            negativeSurfaceLock: styleSpec.defaultNegativeLock,
            sceneNumbers: [raw.sceneNumber],
          };
          customTriggerProps.push(existingProp);
          sceneSheetManifest.push({
            refId: propId,
            handle,
            kind: 'prop',
            label: pat.label,
            pdfName: existingProp.pdfName,
            pdfPage: existingProp.pdfPage,
            visualDescriptor: existingProp.visualDescriptor,
            negativeSurfaceLock: existingProp.negativeSurfaceLock,
            sceneNumbers: [raw.sceneNumber],
          });
        } else if (
          existingProp.sceneNumbers &&
          !existingProp.sceneNumbers.includes(raw.sceneNumber)
        ) {
          existingProp.sceneNumbers.push(raw.sceneNumber);
        }
      }
    }

    const charKeys: string[] = [];
    for (const spk of parsed.distinctSpeakerIds) {
      const ck = ensureCharacterKey(spk, raw.sceneNumber);
      if (!charKeys.includes(ck)) charKeys.push(ck);
    }
    // Also attach any PDF character explicitly roadmapped to this sceneNumber
    for (const pdfChar of pdfCharEntries) {
      if (
        pdfChar.sceneNumbers.includes(raw.sceneNumber) &&
        !charKeys.includes(pdfChar.characterKey)
      ) {
        charKeys.push(pdfChar.characterKey);
      }
    }
    // Ensure known cast mentioned in silent action prose are also linked cleanly
    for (const knownChar of characterManifest) {
      if (charKeys.includes(knownChar.characterKey)) continue;
      const firstWord = knownChar.characterName.split(/\s+/)[0]?.trim() ?? '';
      if (firstWord.length < 3) continue;
      const escapedWord = firstWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escapedWord}\\b`, 'i').test(combinedText)) {
        charKeys.push(knownChar.characterKey);
        if (knownChar.sceneNumbers.length > 0 && !knownChar.sceneNumbers.includes(raw.sceneNumber)) {
          knownChar.sceneNumbers.push(raw.sceneNumber);
        }
      }
    }
    // Fallback: if scene still has no speaker/cast match, attach lead when marked global
    if (charKeys.length === 0 && characterManifest.length > 0) {
      const firstChar = characterManifest[0];
      if (firstChar.sceneNumbers.length === 0) {
        charKeys.push(firstChar.characterKey);
      }
    }

    const locationKey = ensureLocationForSlug(slugline, raw.sceneNumber, scenePropRefIds);
    const locTitle = extractLocationTitleFromSlugline(slugline).locationName;

    const establishingBeat =
      actionBeats[0]?.action ??
      `Wide geography master establishes ${locTitle} in steady natural light before the dramatic exchange.`;
    const stagingActionBeat =
      actionBeats[1]?.action ??
      actionBeats[0]?.action ??
      `Characters hold grounded spatial geography inside ${locTitle} with deliberate physical continuity.`;
    const firstSpoken = dialogueBeats[0] ?? null;
    const insertPropDetail =
      scenePropRefIds.length > 0
        ? `Close tactile 85mm insert anchors ${customTriggerProps.find((p) => p.propId === scenePropRefIds[0])?.label ?? 'the key story object'} in clear tabletop lighting.`
        : `Tactile close-up detail anchors hands and physical room surfaces inside ${locTitle}.`;
    const closingCoda =
      actionBeats.length >= 3
        ? actionBeats[actionBeats.length - 1].action
        : `Holds a quiet composed beat inside ${locTitle} after the final movement settles.`;

    const pacingMode = inferPacingModeFromSceneText(
      slugline,
      combinedText,
      dialogueBeats.length,
    );

    return {
      sceneNumber: raw.sceneNumber,
      act,
      pages: `p. ${raw.sceneNumber}`,
      era,
      slugline,
      title: `${locTitle} (${act})`,
      locationKey,
      characterKeys: charKeys,
      establishingBeat,
      stagingActionBeat,
      dialogueSpeakerId: firstSpoken?.speakerId ?? charKeys[0] ?? 'narrator',
      dialogueMode: firstSpoken?.speechMode ?? SpeechMode.NONE,
      dialogueLine: firstSpoken?.line ?? null,
      insertPropDetail,
      closingCoda,
      scriptHazardNote: raw.trailingTransition
        ? `Scripted transition lock: ${raw.trailingTransition}`
        : 'Maintain locked multiplane spatial continuity and zero readable printed text.',
      scenePacingMode: pacingMode,
      scriptBeats: parsed.scriptBeats.length > 0 ? parsed.scriptBeats : undefined,
    };
  });

  return {
    projectId,
    projectTitle,
    subtitle:
      input.subtitle?.trim() ||
      `${scenes.length} ${scenes.length === 1 ? 'Scene' : 'Scenes'} · ${styleSpec.shortTag}`,
    isBuiltInGoldStandard: false,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    visualStylePreset,
    customStyleNotes: (input.customStyleNotes ?? '').trim(),
    cameraLockPreset,
    scenes,
    charactersByKey,
    locationsByKey,
    characterManifest,
    sceneSheetManifest,
    customTriggerProps,
    sceneShotOverrides: {},
    customFountainBeatsByScene: {},
    fountainNoticeByScene: {},
    completedShotIds: {},
  };
}

/**
 * Returns true if saved Reference Sheet Bubble edits (`bubbleConfigs`, custom trigger props,
 * or per-scene character/location links) touch `sceneNumber`.
 */
export function hasBubbleCustomizationForScene(
  project: ProjectPack,
  sceneNumber: number,
): boolean {
  const charConfigs = Object.values(project.bubbleConfigs?.characters ?? {});
  if (
    charConfigs.some(
      (c) =>
        c.sceneNumbers.includes(sceneNumber) ||
        c.looks.some((l) => l.sceneNumbers.includes(sceneNumber)) ||
        c.bundledProps.some((p) => p.sceneNumbers.includes(sceneNumber)),
    )
  ) {
    return true;
  }

  const sceneConfigs = Object.values(project.bubbleConfigs?.scenes ?? {});
  if (
    sceneConfigs.some(
      (s) =>
        s.sceneNumbers.includes(sceneNumber) ||
        s.roomPlates.some((p) => p.sceneNumbers.includes(sceneNumber)) ||
        s.isolatedProps.some((p) => p.sceneNumbers.includes(sceneNumber)),
    )
  ) {
    return true;
  }

  if (project.customTriggerProps.some((p) => p.sceneNumbers?.includes(sceneNumber))) {
    return true;
  }

  const isGold =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;
  if (isGold && project.bubbleConfigs) {
    const baseScene = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === sceneNumber);
    const curScene = project.scenes.find((s) => s.sceneNumber === sceneNumber);
    if (baseScene && curScene) {
      if (baseScene.locationKey !== curScene.locationKey) return true;
      if (
        baseScene.characterKeys.length !== curScene.characterKeys.length ||
        baseScene.characterKeys.some((k, idx) => curScene.characterKeys[idx] !== k)
      ) {
        return true;
      }
    }
  }

  return false;
}

function dedupeFlowIngredients(items: FlowIngredientSpec[]): FlowIngredientSpec[] {
  const seen = new Set<string>();
  const out: FlowIngredientSpec[] = [];
  for (const item of items) {
    if (!seen.has(item.handle)) {
      seen.add(item.handle);
      out.push(item);
    }
  }
  return out;
}

/**
 * Resolves the active `@Ingredient` roadmap for any scene in a `ProjectPack`.
 * Delegates 100% unchanged to `resolveChronologicalSceneRoadmap` on untouched scenes of the built-in Gold-Standard project,
 * while seamlessly merging saved Reference Sheet Bubble additions, edits, and scene removals.
 */
export function resolveProjectSceneRoadmap(
  project: ProjectPack,
  sceneNumber: number,
): ChronologicalSceneRoadmap {
  const isGold =
    project.isBuiltInGoldStandard || project.projectId === DEFAULT_GOLD_STANDARD_PROJECT_ID;

  if (isGold) {
    const base = resolveChronologicalSceneRoadmap(sceneNumber);
    if (!hasBubbleCustomizationForScene(project, sceneNumber)) {
      return base;
    }

    const scene = project.scenes.find((s) => s.sceneNumber === sceneNumber);
    const configuredChars = project.bubbleConfigs?.characters ?? {};
    const configuredScenes = project.bubbleConfigs?.scenes ?? {};

    // 1. Merge Characters (preserving untouched canonical entries, applying edited/new ones, honoring subtractions)
    const characterIngredients: FlowIngredientSpec[] = [];
    const seenCharHandles = new Set<string>();
    const seenCharKeys = new Set<string>();

    for (const baseChar of base.characterIngredients) {
      const ck = baseChar.characterKey;
      const charDraft = ck ? configuredChars[ck] : undefined;
      if (ck && charDraft) {
        const linkedToScene =
          charDraft.sceneNumbers.includes(sceneNumber) ||
          charDraft.looks.some((l) => l.sceneNumbers.includes(sceneNumber));
        if (!linkedToScene) {
          continue;
        }
        const manifestMatches = project.characterManifest.filter(
          (m) => m.characterKey === ck,
        );
        const picked =
          manifestMatches.find((m) => m.sceneNumbers.includes(sceneNumber)) ??
          manifestMatches[0];
        const ing = picked ? manifestCharacterToIngredient(picked) : baseChar;
        if (!seenCharHandles.has(ing.handle)) {
          seenCharHandles.add(ing.handle);
          seenCharKeys.add(ck);
          characterIngredients.push(ing);
        }
      } else {
        if (!seenCharHandles.has(baseChar.handle)) {
          seenCharHandles.add(baseChar.handle);
          if (ck) seenCharKeys.add(ck);
          characterIngredients.push(baseChar);
        }
      }
    }

    // Append newly created/linked character or pet looks for this scene
    for (const m of project.characterManifest) {
      const charDraft = configuredChars[m.characterKey];
      const linked =
        m.sceneNumbers.includes(sceneNumber) &&
        (!charDraft ||
          charDraft.sceneNumbers.includes(sceneNumber) ||
          charDraft.looks.some((l) => l.sceneNumbers.includes(sceneNumber)));
      if (linked && !seenCharHandles.has(m.handle) && !seenCharKeys.has(m.characterKey)) {
        seenCharHandles.add(m.handle);
        seenCharKeys.add(m.characterKey);
        characterIngredients.push(manifestCharacterToIngredient(m));
      }
    }

    // 2. Merge Primary Scene & Sub-Room / 360° Plates
    const activeLocKey = scene?.locationKey ?? base.locationKey;
    const locDraft = configuredScenes[activeLocKey];
    let primarySceneIngredient = base.primarySceneIngredient;
    if (activeLocKey !== base.locationKey || locDraft) {
      const locPlate =
        project.sceneSheetManifest.find(
          (s) =>
            s.kind === 'scene' &&
            s.locationKey === activeLocKey &&
            s.sceneNumbers.includes(sceneNumber),
        ) ??
        project.sceneSheetManifest.find(
          (s) => s.kind === 'scene' && s.locationKey === activeLocKey,
        );
      if (locPlate) {
        primarySceneIngredient = manifestSceneSheetToIngredient(locPlate);
      }
    }

    const subRoomSceneIngredients: FlowIngredientSpec[] = base.subRoomSceneIngredients.map(
      (sub) => {
        const updated = project.sceneSheetManifest.find(
          (s) => s.kind === 'scene' && s.refId === sub.refId,
        );
        return updated ? manifestSceneSheetToIngredient(updated) : sub;
      },
    );

    for (const sEntry of project.sceneSheetManifest) {
      if (sEntry.kind !== 'scene') continue;
      if (sEntry.handle === primarySceneIngredient.handle) continue;
      const entryLocDraft = sEntry.locationKey
        ? configuredScenes[sEntry.locationKey]
        : undefined;
      if (entryLocDraft && !entryLocDraft.sceneNumbers.includes(sceneNumber)) {
        continue;
      }
      const matchesScene =
        sEntry.sceneNumbers.includes(sceneNumber) || sEntry.locationKey === activeLocKey;
      if (
        matchesScene &&
        !subRoomSceneIngredients.some((x) => x.handle === sEntry.handle)
      ) {
        subRoomSceneIngredients.push(manifestSceneSheetToIngredient(sEntry));
      }
    }

    // 3. Merge Props (canonical + bubble props + custom trigger props)
    const propIngredients: FlowIngredientSpec[] = base.propIngredients.map((p) => {
      const updated = project.sceneSheetManifest.find(
        (s) => s.kind === 'prop' && s.refId === p.refId,
      );
      return updated ? manifestSceneSheetToIngredient(updated) : p;
    });

    for (const pEntry of project.sceneSheetManifest) {
      if (
        pEntry.kind === 'prop' &&
        pEntry.sceneNumbers.includes(sceneNumber) &&
        !propIngredients.some((p) => p.handle === pEntry.handle)
      ) {
        propIngredients.push(manifestSceneSheetToIngredient(pEntry));
      }
    }
    for (const tProp of project.customTriggerProps) {
      if (
        tProp.sceneNumbers?.includes(sceneNumber) &&
        !propIngredients.some((p) => p.handle === tProp.handle)
      ) {
        propIngredients.push({
          handle: tProp.handle,
          refId: tProp.propId,
          kind: 'prop',
          label: tProp.label,
          pdfName: tProp.pdfName,
          pdfPage: tProp.pdfPage,
          filePath: `public/references/props/${tProp.propId}.png`,
          visualDescriptor: tProp.visualDescriptor,
          negativeSurfaceLock: tProp.negativeSurfaceLock,
        });
      }
    }

    const allSceneIngredients = dedupeFlowIngredients([
      primarySceneIngredient,
      ...subRoomSceneIngredients,
      ...characterIngredients,
      ...propIngredients,
    ]);

    return {
      ...base,
      locationKey: activeLocKey,
      primarySceneIngredient,
      subRoomSceneIngredients: dedupeFlowIngredients(subRoomSceneIngredients),
      characterIngredients,
      propIngredients: dedupeFlowIngredients(propIngredients),
      allSceneIngredients,
    };
  }

  const scene =
    project.scenes.find((s) => s.sceneNumber === sceneNumber) ?? project.scenes[0];
  if (!scene) {
    throw new Error(`Project '${project.projectTitle}' contains zero scenes.`);
  }

  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);

  // 1. Primary Scene Room Ingredient
  const matchedSceneEntry =
    project.sceneSheetManifest.find(
      (s) =>
        s.kind === 'scene' &&
        s.locationKey === scene.locationKey &&
        s.sceneNumbers.includes(scene.sceneNumber),
    ) ??
    project.sceneSheetManifest.find(
      (s) => s.kind === 'scene' && s.locationKey === scene.locationKey,
    ) ??
    project.sceneSheetManifest.find(
      (s) => s.kind === 'scene' && s.sceneNumbers.includes(scene.sceneNumber),
    ) ??
    project.sceneSheetManifest.find((s) => s.kind === 'scene');

  const primarySceneIngredient: FlowIngredientSpec = matchedSceneEntry
    ? manifestSceneSheetToIngredient(matchedSceneEntry)
    : {
        handle: '@Main_Location_Plate_01',
        refId: 'loc-main-plate-01',
        kind: 'scene',
        label: scene.slugline,
        pdfName: 'SceneAndLocationReferenceSheets.pdf',
        pdfPage: 1,
        filePath: 'public/references/rooms/loc-main-plate-01.png',
        visualDescriptor: `${scene.slugline} environment plate rendered in ${styleSpec.shortTag} style`,
        negativeSurfaceLock: styleSpec.defaultNegativeLock,
      };

  const subRoomSceneIngredients: FlowIngredientSpec[] = [];
  for (const sEntry of project.sceneSheetManifest) {
    if (sEntry.kind !== 'scene' || sEntry.handle === primarySceneIngredient.handle) continue;
    if (sEntry.locationKey === scene.locationKey || sEntry.sceneNumbers.includes(scene.sceneNumber)) {
      subRoomSceneIngredients.push(manifestSceneSheetToIngredient(sEntry));
    }
  }

  // 2. Character Ingredients strictly isolated to this scene
  const characterIngredients: FlowIngredientSpec[] = [];
  const seenCharHandles = new Set<string>();
  for (const ck of scene.characterKeys) {
    const candidates = project.characterManifest.filter(
      (c) => c.characterKey === ck || c.speakerId === ck,
    );
    const roadmapped =
      candidates.find((c) => c.sceneNumbers.includes(scene.sceneNumber)) ?? candidates[0];
    if (roadmapped && !seenCharHandles.has(roadmapped.handle)) {
      seenCharHandles.add(roadmapped.handle);
      characterIngredients.push(manifestCharacterToIngredient(roadmapped));
    }
  }
  for (const roadmappedOnly of project.characterManifest) {
    if (
      roadmappedOnly.sceneNumbers.includes(scene.sceneNumber) &&
      !seenCharHandles.has(roadmappedOnly.handle)
    ) {
      seenCharHandles.add(roadmappedOnly.handle);
      characterIngredients.push(manifestCharacterToIngredient(roadmappedOnly));
    }
  }

  // 3. Prop Ingredients isolated to this scene
  const propIngredients: FlowIngredientSpec[] = [];
  const seenPropHandles = new Set<string>();
  const locSpec = project.locationsByKey[scene.locationKey];
  const propRefCandidates = new Set<string>(locSpec?.canonicalProps ?? []);

  for (const trigProp of project.customTriggerProps) {
    if (trigProp.sceneNumbers?.includes(scene.sceneNumber)) {
      propRefCandidates.add(trigProp.propId);
    }
  }

  for (const pSheet of project.sceneSheetManifest) {
    if (
      pSheet.kind === 'prop' &&
      (propRefCandidates.has(pSheet.refId) || pSheet.sceneNumbers.includes(scene.sceneNumber)) &&
      !seenPropHandles.has(pSheet.handle)
    ) {
      seenPropHandles.add(pSheet.handle);
      propIngredients.push(manifestSceneSheetToIngredient(pSheet));
    }
  }
  for (const trigProp of project.customTriggerProps) {
    if (
      trigProp.sceneNumbers?.includes(scene.sceneNumber) &&
      !seenPropHandles.has(trigProp.handle)
    ) {
      seenPropHandles.add(trigProp.handle);
      propIngredients.push({
        handle: trigProp.handle,
        refId: trigProp.propId,
        kind: 'prop',
        label: trigProp.label,
        pdfName: trigProp.pdfName,
        pdfPage: trigProp.pdfPage,
        filePath: `public/references/props/${trigProp.propId}.png`,
        visualDescriptor: trigProp.visualDescriptor,
        negativeSurfaceLock: trigProp.negativeSurfaceLock,
      });
    }
  }

  const isNight = /\b(?:NIGHT|MIDNIGHT|DUSK|EVENING)\b/i.test(scene.slugline);

  return {
    sceneNumber: scene.sceneNumber,
    act: scene.act,
    era: scene.era,
    pages: scene.pages,
    slugline: scene.slugline,
    title: scene.title,
    locationKey: scene.locationKey,
    freddieWatchAllowed: true,
    isNocturnalFloresHouse: isNight,
    isDaytimeFloresHouse: !isNight,
    primarySceneIngredient,
    subRoomSceneIngredients: dedupeFlowIngredients(subRoomSceneIngredients),
    characterIngredients,
    propIngredients,
    allSceneIngredients: dedupeFlowIngredients([
      primarySceneIngredient,
      ...subRoomSceneIngredients,
      ...characterIngredients,
      ...propIngredients,
    ]),
  };
}

/**
 * Computes the 12-Trigger `PhysicalSceneState` for any scene `1..N` in a custom `ProjectPack`.
 */
export function buildProjectPhysicalSceneState(
  project: ProjectPack,
  sceneNumber: number,
): PhysicalSceneState {
  const scene =
    project.scenes.find((s) => s.sceneNumber === sceneNumber) ?? project.scenes[0];
  const prevScene = project.scenes.find((s) => s.sceneNumber === sceneNumber - 1) ?? null;
  const nextScene = project.scenes.find((s) => s.sceneNumber === sceneNumber + 1) ?? null;

  const roadmap = resolveProjectSceneRoadmap(project, scene.sceneNumber);
  const loc = project.locationsByKey[scene.locationKey];
  const combinedProse = `${scene.slugline} ${scene.title} ${scene.establishingBeat} ${scene.stagingActionBeat} ${scene.insertPropDetail} ${scene.closingCoda ?? ''}`;

  const inVehicle = /\b(?:CAR|CAB|TAXI|TRUCK|BUS|TRAIN|SEDAN|COUPE|HIGHWAY|FREEWAY|CABIN|FLIGHT)\b/i.test(
    `${scene.slugline} ${scene.establishingBeat}`,
  );

  let characterPosture: PhysicalSceneState['characterPosture'] = 'standing';
  if (scene.characterKeys.length === 0) {
    characterPosture = 'environmental';
  } else if (inVehicle && /\bINT\./i.test(scene.slugline)) {
    characterPosture = 'driving';
  } else if (/\b(?:bed|pillow|asleep|lying|couch)\b/i.test(combinedProse)) {
    characterPosture = 'reclining';
  } else if (/\b(?:desk|chair|booth|table|seated|sits|bench|stool)\b/i.test(combinedProse)) {
    characterPosture = 'seated';
  } else if (/\b(?:walks|strides|crosses|climbs|runs|strolls)\b/i.test(combinedProse)) {
    characterPosture = 'walking';
  }

  let incomingTransition: HardTransitionSpec | null = null;
  let outgoingTransition: HardTransitionSpec | null = null;

  if (prevScene && /MATCH\s+CUT/i.test(prevScene.scriptHazardNote)) {
    incomingTransition = {
      kind: 'MATCH_CUT_IN',
      pairedSceneNumber: prevScene.sceneNumber,
      lockedScale: ShotScale.MEDIUM_CLOSE,
      lockedComposition: CompositionType.SINGLE,
      visualRhymeNote: `Match cut from SC${String(prevScene.sceneNumber).padStart(3, '0')} into ${scene.slugline}`,
    };
  } else if (prevScene && /SMASH\s+CUT/i.test(prevScene.scriptHazardNote)) {
    incomingTransition = {
      kind: 'SMASH_CUT_IN',
      pairedSceneNumber: prevScene.sceneNumber,
      lockedScale: ShotScale.MEDIUM_CLOSE,
      lockedComposition: CompositionType.SINGLE,
      visualRhymeNote: `Smash cut from SC${String(prevScene.sceneNumber).padStart(3, '0')} into ${scene.slugline}`,
    };
  } else if (/\bFLASHBACK\b/i.test(scene.era) && prevScene && !/\bFLASHBACK\b/i.test(prevScene.era)) {
    incomingTransition = {
      kind: 'DISSOLVE_TO_FLASHBACK',
      pairedSceneNumber: prevScene.sceneNumber,
      lockedScale: ShotScale.WIDE,
      lockedComposition: CompositionType.SHARED_DEPTH_FRAME,
      visualRhymeNote: `Dissolve into ${scene.era} memory timeline`,
    };
  }

  if (nextScene && /MATCH\s+CUT/i.test(scene.scriptHazardNote)) {
    outgoingTransition = {
      kind: 'MATCH_CUT_OUT',
      pairedSceneNumber: nextScene.sceneNumber,
      lockedScale: ShotScale.MEDIUM_CLOSE,
      lockedComposition: CompositionType.SINGLE,
      visualRhymeNote: `Match cut bridge to SC${String(nextScene.sceneNumber).padStart(3, '0')}`,
    };
  } else if (nextScene && /SMASH\s+CUT/i.test(scene.scriptHazardNote)) {
    outgoingTransition = {
      kind: 'SMASH_CUT_OUT',
      pairedSceneNumber: nextScene.sceneNumber,
      lockedScale: ShotScale.CLOSE_UP,
      lockedComposition: CompositionType.SINGLE,
      visualRhymeNote: `Smash cut bridge to SC${String(nextScene.sceneNumber).padStart(3, '0')}`,
    };
  }

  return {
    sceneNumber: scene.sceneNumber,
    currentSubSpace: loc?.name ?? scene.slugline,
    characterPosture,
    inVehicle,
    vehiclePropRef: roadmap.propIngredients[0]?.refId ?? null,
    activeProps: roadmap.propIngredients.map((p) => p.refId),
    activeLookIds: roadmap.characterIngredients.map((c) => c.handle),
    incomingTransition,
    outgoingTransition,
    effectivePacingMode: scene.scenePacingMode ?? 'STANDARD_DIALOGUE',
    isEnsembleFourPlus: scene.characterKeys.length >= 4,
    isArtistOrStudioScene: /\b(?:easel|sketch|charcoal|canvas|studio|painting|drawing)\b/i.test(
      combinedProse,
    ),
    isMirrorIdentityScene: /\b(?:mirror|reflection|glass)\b/i.test(combinedProse),
    isThresholdOrContinuousScene: /\b(?:CONTINUOUS|HALLWAY|CORRIDOR|DOORWAY|PORCH)\b/i.test(
      `${scene.slugline} ${scene.establishingBeat}`,
    ),
    isLandscapeJourneyScene: /\b(?:HIGHWAY|MOUNTAIN|COAST|OVERLOOK|VALLEY)\b/i.test(scene.slugline),
    framedPortraitPropRef:
      roadmap.propIngredients.find((p) => /portrait|photograph/i.test(p.label))?.refId ?? null,
    wardrobeProgressionHandles: [],
  };
}

/**
 * Optional user-triggered Gemini Smart Bible Pass (~20 scenes per request).
 * Refines chronological look shifts, pacing modes, and "Say Dog, See Dog" hero-prop triggers
 * using official `@google/genai` structured JSON `responseSchema`, falling back gracefully if offline.
 */
export async function refineProjectPackWithGemini(
  pack: ProjectPack,
  options?: {
    batchSize?: number;
    onBatchProgress?: (completedBatches: number, totalBatches: number) => void;
    customBatchGenerator?: (
      batchScenes: ScreenplaySceneSpec[],
      packContext: ProjectPack,
    ) => Promise<GeminiSceneRefinementItem[]>;
  },
): Promise<GeminiRefinementResult> {
  const chunks = chunkScenesForEnrichment(pack.scenes, options?.batchSize ?? 20);
  const totalBatches = chunks.length;

  if (totalBatches === 0) {
    return {
      pack,
      refinedSceneCount: 0,
      totalBatches: 0,
      completedBatches: 0,
      usedFallback: false,
      statusMessage: 'No scenes to refine.',
    };
  }

  let runBatch = options?.customBatchGenerator;

  if (!runBatch) {
    const { apiKey } = resolveActiveGeminiApiKey();

    if (!apiKey) {
      return {
        pack,
        refinedSceneCount: 0,
        totalBatches,
        completedBatches: 0,
        usedFallback: true,
        statusMessage:
          'Deterministic ProjectPack is ready now. Attach a Gemini API key in AI Studio Settings > Secrets whenever you want optional AI Smart-Bible refinement.',
      };
    }

    const knownCharHandles = pack.characterManifest.map((c) => `${c.handle} (${c.label})`).join(', ');
    const knownSceneHandles = pack.sceneSheetManifest
      .filter((s) => s.kind === 'scene')
      .map((s) => `${s.handle} (${s.label})`)
      .join(', ');

    runBatch = async (batchScenes: ScreenplaySceneSpec[]) => {
      const compactBatch = batchScenes.map((s) => ({
        sceneNumber: s.sceneNumber,
        slugline: s.slugline,
        era: s.era,
        establishingBeat: s.establishingBeat,
        stagingActionBeat: s.stagingActionBeat,
        dialogueLine: s.dialogueLine,
      }));

      const response = await craftAiCore.requests.generateText({
        scopeKey: `projectOnboarder.refine.${pack.projectId}.${batchScenes[0]?.sceneNumber ?? 0}`,
        apiKeyOverride: apiKey,
        contents: `Refine this batch of ${batchScenes.length} screenplay scenes for Google Flow 15-second 2D/cinema production.
Available Character @Handles: ${knownCharHandles || 'Auto'}
Available Scene @Handles: ${knownSceneHandles || 'Auto'}
Scenes Batch JSON:
${JSON.stringify(compactBatch)}`,
        systemInstruction:
          'You are a theatrical continuity supervisor modeled on a 135-scene feature pipeline. For each scene in the batch, classify scenePacingMode (STANDARD_DIALOGUE, CONTEMPLATIVE_HOLD, CRISIS_MONTAGE, or SPREE_MONTAGE), pick matching chronological activeCharacterHandles and primarySceneHandle, and identify up to 2 concrete physical heroPropTriggers ("Say Dog, See Dog" tactile objects explicitly mentioned in the scene). Keep descriptions concise and natural.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sceneNumber: { type: Type.INTEGER },
                  scenePacingMode: { type: Type.STRING },
                  activeCharacterHandles: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  primarySceneHandle: { type: Type.STRING },
                  heroPropTriggers: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        keyword: { type: Type.STRING },
                        propHandle: { type: Type.STRING },
                        propLabel: { type: Type.STRING },
                        visualDescriptor: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!response.ok) {
        throw new Error(response.reason ?? 'Gemini batch refinement failed.');
      }

      const parsed = JSON.parse(response.text || '{"scenes":[]}') as {
        scenes?: GeminiSceneRefinementItem[];
      };
      return Array.isArray(parsed.scenes) ? parsed.scenes : [];
    };
  }

  const validPacing = new Set<ScenePacingMode>([
    'STANDARD_DIALOGUE',
    'CONTEMPLATIVE_HOLD',
    'CRISIS_MONTAGE',
    'SPREE_MONTAGE',
  ]);
  const styleSpec = getVisualStylePresetSpec(pack.visualStylePreset);

  const nextScenes = pack.scenes.map((s) => ({ ...s, characterKeys: [...s.characterKeys] }));
  const nextCharManifest = pack.characterManifest.map((c) => ({
    ...c,
    sceneNumbers: [...c.sceneNumbers],
  }));
  const nextSceneManifest = pack.sceneSheetManifest.map((s) => ({
    ...s,
    sceneNumbers: [...s.sceneNumbers],
  }));
  const nextProps = pack.customTriggerProps.map((p) => ({
    ...p,
    sceneNumbers: [...(p.sceneNumbers ?? [])],
  }));

  let completedBatches = 0;
  let refinedSceneCount = 0;

  try {
    for (const batch of chunks) {
      const items = await runBatch(batch, pack);
      for (const item of items) {
        const targetScene = nextScenes.find((s) => s.sceneNumber === item.sceneNumber);
        if (!targetScene) continue;

        if (validPacing.has(item.scenePacingMode)) {
          targetScene.scenePacingMode = item.scenePacingMode;
        }

        for (const rawHandle of item.activeCharacterHandles ?? []) {
          const normHandle = (rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`) as `@${string}`;
          const matchedChar = nextCharManifest.find((c) => c.handle === normHandle);
          if (matchedChar) {
            if (!matchedChar.sceneNumbers.includes(targetScene.sceneNumber)) {
              matchedChar.sceneNumbers.push(targetScene.sceneNumber);
            }
            if (!targetScene.characterKeys.includes(matchedChar.characterKey)) {
              targetScene.characterKeys.push(matchedChar.characterKey);
            }
          }
        }

        for (const trig of item.heroPropTriggers ?? []) {
          const kw = (trig.keyword ?? '').trim().toLowerCase();
          if (!kw) continue;
          const propId = `prop-${slugifyId(kw)}-01`;
          const handle = (
            trig.propHandle?.startsWith('@')
              ? trig.propHandle.replace(/[^@A-Za-z0-9_]/g, '')
              : toSafeHandle('Prop', trig.propLabel || kw, 1)
          ) as `@${string}`;

          let existing = nextProps.find((p) => p.propId === propId || p.handle === handle);
          if (!existing) {
            const pageNum = nextSceneManifest.filter((s) => s.kind === 'prop').length + 1;
            const desc = (trig.visualDescriptor || `${trig.propLabel || kw} tactile detail`)
              .replace(/[{}\[\]`"'“”‘’]/g, '')
              .trim();
            existing = {
              propId,
              handle,
              label: (trig.propLabel || kw).trim(),
              keywords: [kw],
              pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
              pdfPage: pageNum,
              visualDescriptor: desc,
              negativeSurfaceLock: styleSpec.defaultNegativeLock,
              sceneNumbers: [targetScene.sceneNumber],
            };
            nextProps.push(existing);
            nextSceneManifest.push({
              refId: propId,
              handle,
              kind: 'prop',
              label: existing.label,
              pdfName: existing.pdfName,
              pdfPage: existing.pdfPage,
              visualDescriptor: existing.visualDescriptor,
              negativeSurfaceLock: existing.negativeSurfaceLock,
              sceneNumbers: [targetScene.sceneNumber],
            });
          } else if (
            existing.sceneNumbers &&
            !existing.sceneNumbers.includes(targetScene.sceneNumber)
          ) {
            existing.sceneNumbers.push(targetScene.sceneNumber);
          }
        }

        refinedSceneCount += 1;
      }

      completedBatches += 1;
      options?.onBatchProgress?.(completedBatches, totalBatches);
    }

    const updatedPack: ProjectPack = {
      ...pack,
      updatedAtIso: new Date().toISOString(),
      scenes: nextScenes,
      characterManifest: nextCharManifest,
      sceneSheetManifest: nextSceneManifest,
      customTriggerProps: nextProps,
    };

    return {
      pack: updatedPack,
      refinedSceneCount,
      totalBatches,
      completedBatches,
      usedFallback: false,
      statusMessage: `Refined ${refinedSceneCount} scene(s) across ${completedBatches}/${totalBatches} Gemini batch(es).`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network or Gemini request error.';
    return {
      pack,
      refinedSceneCount,
      totalBatches,
      completedBatches,
      usedFallback: true,
      statusMessage: `Kept deterministic ProjectPack intact (Gemini refinement unavailable: ${msg}).`,
    };
  }
}
