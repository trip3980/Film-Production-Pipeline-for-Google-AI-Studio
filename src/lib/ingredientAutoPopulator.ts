// SPDX-License-Identifier: Apache-2.0
import type { CompiledSceneFlowPackage } from './googleFlowCompiler';
import {
  detectCentralArtworkCropBox,
  loadBrowserPdfJs,
  releaseCanvasMemory,
} from './pdfIngredientSlicer';
import { parseSceneNumbersRoadmapFromText } from './projectOnboarder';
import type { FlowIngredientSpec } from './sceneAutoResolver';
import {
  type IngredientBlobStoreDriver,
  type StoredIngredientBlobRecord,
  getDefaultIngredientBlobDriver,
  resolveActiveGeminiApiKey,
} from './studioSettingsStore';
import { craftAiCore, Type } from '../craft/craftAiCore';
import {
  type CustomTriggerPropSpec,
  type ProjectCharacterManifestEntry,
  type ProjectPack,
  type ProjectSceneSheetManifestEntry,
  getVisualStylePresetSpec,
} from '../types/projectPack';
import { isAllowedFlowImagePlateFile } from '../utils/exportSafe';

export interface SceneBreakdownHeaderMeta {
  sceneNumber: number;
  sceneCode: string;
  intExtLabel: 'INT.' | 'EXT.' | 'INT./EXT.';
  primaryLocationName: string;
  subRooms: string[];
  timeOfDay: string;
  eraStoryDate: string;
  pacingLabel: string;
  lightingMood: string;
}

export interface SceneBreakdownCharacterDrawerItem {
  handle: `@${string}`;
  lookId: string;
  characterName: string;
  outfitAndVisualSummary: string;
  pdfName: string;
  pdfPage: number;
  status: 'Attached' | 'Missing Sheet';
  linkedShotIds: string[];
}

export interface SceneBreakdownLocationDrawerItem {
  handle: `@${string}`;
  refId: string;
  plateRole: 'Primary Room Plate' | '360° Wall / Sub-Room Plate' | 'Chair-Free POV Plate';
  label: string;
  visualDescriptor: string;
  pdfName: string;
  pdfPage: number;
  status: 'Attached' | 'Missing Sheet';
  linkedShotIds: string[];
}

export interface SceneBreakdownPropDrawerItem {
  handle: `@${string}`;
  refId: string;
  label: string;
  sourceOrigin:
    | 'Bundled in Character Sheet PDF'
    | 'Bundled in Scene Sheet PDF'
    | 'Dedicated Prop / Vehicle Sheet';
  pdfName: string;
  pdfPage: number;
  status: 'Attached' | 'Missing Sheet';
  linkedSayDogSeeDogBeats: Array<{
    shotId: string;
    shotPurpose: string;
    beatPreview: string;
  }>;
}

export interface SceneBreakdownViewModel {
  header: SceneBreakdownHeaderMeta;
  characters: SceneBreakdownCharacterDrawerItem[];
  locations: SceneBreakdownLocationDrawerItem[];
  propsVehiclesPets: SceneBreakdownPropDrawerItem[];
}

export interface ParsedPdfIndexRow {
  lookLabel: string;
  lookId: string;
  category: 'character' | 'scene' | 'prop';
  sceneNumbers: number[];
  pageNumber: number;
}

export interface ExtractedRawIngredientCandidate {
  sourceFilename: string;
  sourcePage: number;
  lookOrRefId: string;
  handle: `@${string}`;
  kind: 'character' | 'scene' | 'prop';
  label: string;
  visualDescriptor: string;
  sceneNumbers: number[];
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
}

export interface IngredientIngestionSummary {
  updatedProject: ProjectPack;
  ingestedCount: number;
  charactersWired: number;
  locationsWired: number;
  propsWired: number;
  hotSwappedExisting: number;
  usedGeminiAutoWire: boolean;
  statusMessage: string;
}

function detectIntExt(slugline: string): 'INT.' | 'EXT.' | 'INT./EXT.' {
  const trimmed = slugline.trim().toUpperCase();
  if (
    trimmed.startsWith('INT./EXT.') ||
    trimmed.startsWith('EXT./INT.') ||
    trimmed.startsWith('I/E.')
  ) {
    return 'INT./EXT.';
  }
  if (trimmed.startsWith('EXT.')) {
    return 'EXT.';
  }
  return 'INT.';
}

function parseSluglineLocationAndTime(slugline: string): {
  primaryLocation: string;
  subRoomHint: string | null;
  timeOfDay: string;
} {
  const withoutPrefix = slugline
    .replace(/^(?:INT\.\/EXT\.|EXT\.\/INT\.|I\/E\.|INT\.|EXT\.)\s*/i, '')
    .trim();
  const rawParts = withoutPrefix
    .split(/\s+-\s+|\s+—\s+/)
    .map((p) => p.replace(/\([^)]*\)/g, '').trim())
    .filter(Boolean);

  const timeRegex =
    /^(?:DAY|NIGHT|DAWN|DUSK|MORNING|EARLY\s+MORNING|LATE\s+AFTERNOON|AFTERNOON|EVENING|SUNSET|MIDNIGHT|CONTINUOUS|MOMENTS\s+LATER|LATER|SAME|\d{1,2}:\d{2}\s*(?:A\.?M\.?|P\.?M\.?))$/i;

  let timeOfDay = 'DAY';
  const locSegments: string[] = [];

  for (const part of rawParts) {
    if (timeRegex.test(part) && locSegments.length > 0) {
      timeOfDay = part.toUpperCase();
    } else {
      locSegments.push(part);
    }
  }

  if (timeOfDay === 'DAY' && /\b(?:NIGHT|MIDNIGHT|12:28)\b/i.test(slugline)) {
    timeOfDay = 'NIGHT';
  } else if (timeOfDay === 'DAY' && /\b(?:DUSK|SUNSET|EVENING)\b/i.test(slugline)) {
    timeOfDay = 'DUSK / EVENING';
  } else if (timeOfDay === 'DAY' && /\b(?:DAWN|MORNING)\b/i.test(slugline)) {
    timeOfDay = 'MORNING';
  }

  const primaryLocation = locSegments[0] ?? (withoutPrefix || 'Primary Soundstage');
  const subRoomHint = locSegments.length > 1 ? locSegments.slice(1).join(' / ') : null;

  return {
    primaryLocation,
    subRoomHint,
    timeOfDay,
  };
}

function normalizePdfBaseStem(name: string): string {
  return name
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[_-]v\d+$/i, '')
    .trim();
}

function classifyPropSourceOrigin(
  pdfName: string,
  project: ProjectPack,
): SceneBreakdownPropDrawerItem['sourceOrigin'] {
  const lower = pdfName.toLowerCase();
  const stem = normalizePdfBaseStem(pdfName);
  if (
    lower.includes('character') ||
    project.characterManifest.some(
      (c) =>
        normalizePdfBaseStem(c.pdfName) === stem ||
        (c.speakerId.length >= 3 && stem.startsWith(c.speakerId.toLowerCase())),
    )
  ) {
    return 'Bundled in Character Sheet PDF';
  }
  if (
    lower.includes('scene') ||
    lower.includes('location') ||
    lower.includes('floreshouse') ||
    project.sceneSheetManifest.some(
      (s) => s.kind === 'scene' && normalizePdfBaseStem(s.pdfName) === stem,
    )
  ) {
    return 'Bundled in Scene Sheet PDF';
  }
  return 'Dedicated Prop / Vehicle Sheet';
}

/**
 * Builds the complete At-a-Glance Scene Breakdown view model for the selected scene (`1..N`),
 * separating Characters (including animal cast only in Props/Pets when appropriate),
 * Location / 360° / POV plates, and Props / Vehicles / Pets with linked `"Say Dog, See Dog"` beats.
 */
export function buildSceneBreakdownViewModel(params: {
  project: ProjectPack;
  scenePackage: CompiledSceneFlowPackage;
  attachedHandles: ReadonlySet<string>;
}): SceneBreakdownViewModel {
  const { project, scenePackage, attachedHandles } = params;
  const { roadmap, shots } = scenePackage;
  const intExtLabel = detectIntExt(scenePackage.slugline);
  const { primaryLocation, subRoomHint, timeOfDay } = parseSluglineLocationAndTime(
    scenePackage.slugline,
  );

  const subRoomSet = new Set<string>();
  if (subRoomHint) subRoomSet.add(subRoomHint);
  for (const sub of roadmap.subRoomSceneIngredients) {
    subRoomSet.add(sub.label);
  }

  const locSpec = project.locationsByKey[roadmap.locationKey];
  const pacingLabel =
    scenePackage.scenePacingMode === 'CRISIS_MONTAGE'
      ? 'Crisis Montage (1.5s–3.0s Rapid Selects)'
      : scenePackage.scenePacingMode === 'SPREE_MONTAGE'
        ? 'Transformation Montage (2.0s–3.5s Rhythmic Cuts)'
        : scenePackage.scenePacingMode === 'CONTEMPLATIVE_HOLD'
          ? 'Contemplative Ma Hold (6.0s–9.5s Stillness)'
          : 'Standard Theatrical Dialogue';

  const lightingMood = locSpec?.architectureAndLighting
    ? locSpec.architectureAndLighting.split('.')[0].trim()
    : timeOfDay.includes('NIGHT')
      ? 'Practical warm interior tungsten & nocturnal shadow contrast'
      : 'Natural directional daylight & hand-painted room atmosphere';

  // Separate animal/pet character sheets into Props, Vehicles & Pets drawer while keeping human cast in Characters
  const petCharacterSpecs: FlowIngredientSpec[] = [];
  const humanCharacterSpecs: FlowIngredientSpec[] = [];
  for (const c of roadmap.characterIngredients) {
    const bubbleSubjectType = c.characterKey
      ? project.bubbleConfigs?.characters?.[c.characterKey]?.subjectType
      : undefined;
    if (
      bubbleSubjectType === 'animal' ||
      c.characterKey === 'flores_cat' ||
      /\b(?:cat|dog|pet|hound|horse|bird|calico)\b/i.test(`${c.handle} ${c.label}`)
    ) {
      petCharacterSpecs.push(c);
    } else {
      humanCharacterSpecs.push(c);
    }
  }

  const characters: SceneBreakdownCharacterDrawerItem[] = humanCharacterSpecs.map((c) => {
    const linkedShotIds = shots
      .filter((s) => s.characterIngredient?.handle === c.handle)
      .map((s) => s.shotId);
    const charName = c.label.split('—')[0].trim();
    return {
      handle: c.handle,
      lookId: c.refId,
      characterName: charName,
      outfitAndVisualSummary: c.visualDescriptor,
      pdfName: c.pdfName,
      pdfPage: c.pdfPage,
      status: attachedHandles.has(c.handle) ? 'Attached' : 'Missing Sheet',
      linkedShotIds,
    };
  });

  const allLocationSpecs: FlowIngredientSpec[] = [
    roadmap.primarySceneIngredient,
    ...roadmap.subRoomSceneIngredients.filter(
      (s) => s.handle !== roadmap.primarySceneIngredient.handle,
    ),
  ];

  const locations: SceneBreakdownLocationDrawerItem[] = allLocationSpecs.map((locIng, idx) => {
    const linkedShotIds = shots
      .filter((s) => s.sceneIngredients.some((si) => si.handle === locIng.handle))
      .map((s) => s.shotId);
    const isPov = /\bpov\b/i.test(`${locIng.refId} ${locIng.handle} ${locIng.label}`);
    const plateRole: SceneBreakdownLocationDrawerItem['plateRole'] =
      idx === 0 && !isPov
        ? 'Primary Room Plate'
        : isPov
          ? 'Chair-Free POV Plate'
          : '360° Wall / Sub-Room Plate';

    return {
      handle: locIng.handle,
      refId: locIng.refId,
      plateRole,
      label: locIng.label,
      visualDescriptor: locIng.visualDescriptor,
      pdfName: locIng.pdfName,
      pdfPage: locIng.pdfPage,
      status: attachedHandles.has(locIng.handle) ? 'Attached' : 'Missing Sheet',
      linkedShotIds,
    };
  });

  // Props, Vehicles & Pets (combining roadmap.propIngredients + petCharacterSpecs + any shot-referenced props)
  const propMap = new Map<string, FlowIngredientSpec>();
  for (const p of roadmap.propIngredients) {
    propMap.set(p.handle, p);
  }
  for (const pet of petCharacterSpecs) {
    propMap.set(pet.handle, pet);
  }
  for (const shot of shots) {
    for (const sIng of shot.sceneIngredients) {
      if (sIng.kind === 'prop' && !propMap.has(sIng.handle)) {
        propMap.set(sIng.handle, sIng);
      }
    }
  }

  const propsVehiclesPets: SceneBreakdownPropDrawerItem[] = Array.from(propMap.values()).map(
    (propIng) => {
      const linkedBeats = shots
        .filter(
          (s) =>
            s.allHandles.includes(propIng.handle) &&
            (s.triggerId === 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG' ||
              s.role === 'TACTILE_PROP_INSERT' ||
              s.role === 'MOTIF_CUTAWAY' ||
              s.sceneIngredients.some((si) => si.handle === propIng.handle)),
        )
        .map((s) => ({
          shotId: s.shotId,
          shotPurpose: s.shotPurpose,
          beatPreview: s.title,
        }));

      return {
        handle: propIng.handle,
        refId: propIng.refId,
        label: propIng.label,
        sourceOrigin: classifyPropSourceOrigin(propIng.pdfName, project),
        pdfName: propIng.pdfName,
        pdfPage: propIng.pdfPage,
        status: attachedHandles.has(propIng.handle) ? 'Attached' : 'Missing Sheet',
        linkedSayDogSeeDogBeats: linkedBeats,
      };
    },
  );

  return {
    header: {
      sceneNumber: scenePackage.sceneNumber,
      sceneCode: scenePackage.sceneCode,
      intExtLabel,
      primaryLocationName: primaryLocation,
      subRooms: Array.from(subRoomSet),
      timeOfDay,
      eraStoryDate: scenePackage.era,
      pacingLabel,
      lightingMood,
    },
    characters,
    locations,
    propsVehiclesPets,
  };
}

function slugifyToken(raw: string, fallback = 'sheet'): string {
  const clean = raw
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || fallback;
}

function toHandleFromLabelOrId(
  raw: string,
  kind: 'character' | 'scene' | 'prop',
  pageNum = 1,
): `@${string}` {
  const pascal = raw
    .replace(/^(?:look|loc|fh|prop)-/i, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((t) => (/^\d+$/.test(t) ? t : t.charAt(0).toUpperCase() + t.slice(1).toLowerCase()))
    .join('_');
  const prefix = kind === 'prop' ? 'Prop_' : kind === 'scene' ? 'Loc_' : '';
  const base = pascal || `${kind}_${String(pageNum).padStart(2, '0')}`;
  const suffixed = /_\d{2}$/.test(base) ? base : `${base}_${String(pageNum).padStart(2, '0')}`;
  return `@${prefix && !suffixed.startsWith(prefix) ? `${prefix}${suffixed}` : suffixed}` as `@${string}`;
}

function classifySheetCategory(rawCategoryOrText: string, lookIdHint = ''): 'character' | 'scene' | 'prop' {
  const combined = `${rawCategoryOrText} ${lookIdHint}`.toLowerCase();
  if (
    lookIdHint.toLowerCase().startsWith('prop-') ||
    /\b(?:prop|vehicle|car|watch|object|pet|animal|cat|dog|sketch|letter|folder|portrait)\b/i.test(
      combined,
    )
  ) {
    if (!lookIdHint.toLowerCase().startsWith('look-') || /\b(?:cat|snoopy|pet)\b/i.test(combined)) {
      return 'prop';
    }
  }
  if (
    lookIdHint.toLowerCase().startsWith('loc-') ||
    lookIdHint.toLowerCase().startsWith('fh-') ||
    /\b(?:scene|location|room|interior|exterior|360|4-wall|4walls|cutaway|pov|environment)\b/i.test(
      combined,
    )
  ) {
    return 'scene';
  }
  return 'character';
}

/**
 * Parses Page-1 Reference PDF index tables formatted either as:
 * - `Look Label | Look ID | Category | Scenes | Page` (standard universal PDF builder table)
 * - `Look ID | Look Label | Category | Scenes | Page`
 * Also supports whitespace-flattened `pdfjs-dist` Page-1 text streams by scanning `look-*` / `loc-*` / `fh-*` / `prop-*` slugs.
 */
export function parsePageOneReferenceIndexTable(pageOneText: string): ParsedPdfIndexRow[] {
  const rows: ParsedPdfIndexRow[] = [];
  if (!pageOneText || !pageOneText.trim()) return rows;

  const lines = pageOneText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Pipe-delimited table rows (`Col1 | Col2 | Category | Scenes | Page`)
  for (const line of lines) {
    if (!line.includes('|')) continue;
    const cols = line
      .split('|')
      .map((c) => c.trim())
      .filter((c) => c.length > 0);
    if (cols.length < 4) continue;
    if (/^look\s+(?:label|id)$/i.test(cols[0])) continue;
    if (/^[-:]+$/.test(cols[0])) continue;

    const idPattern = /^(?:look|loc|fh|prop)-[a-z0-9_-]+$/i;
    let lookId = '';
    let lookLabel = '';
    if (idPattern.test(cols[0])) {
      lookId = cols[0].toLowerCase();
      lookLabel = cols[1];
    } else if (idPattern.test(cols[1])) {
      lookLabel = cols[0];
      lookId = cols[1].toLowerCase();
    } else {
      lookLabel = cols[0];
      lookId = `look-${slugifyToken(cols[1] || cols[0])}`;
    }

    const categoryCol = cols[2] ?? '';
    const scenesCol = cols[3] ?? '';
    const pageCol = cols[4] ?? cols[cols.length - 1] ?? '';

    const pageMatch = /(\d{1,3})\s*$/.exec(pageCol);
    const pageNumber = pageMatch ? Math.max(1, Number(pageMatch[1])) : rows.length + 2;
    const sceneNumbers = parseSceneNumbersRoadmapFromText(`Scenes: ${scenesCol}`);
    const category = classifySheetCategory(categoryCol, lookId);

    rows.push({
      lookLabel,
      lookId,
      category,
      sceneNumbers,
      pageNumber,
    });
  }

  if (rows.length > 0) {
    return rows;
  }

  // 2. Flattened `pdfjs-dist` text stream fallback: scan canonical `look-*` / `loc-*` / `fh-*` / `prop-*` tokens
  const flatRegex =
    /([A-Z][A-Za-z0-9 '&()/.,–-]{2,56}?)\s+((?:look|loc|fh|prop)-[a-z0-9_-]+)\s+(Character|Scene|Location|Room|Prop|Vehicle|360[^\s]*|Cutaway|POV)\s+([0-9,\s–—-]+?)\s+(\d{1,3})(?=\s|$)/gi;
  let m: RegExpExecArray | null = flatRegex.exec(pageOneText);
  while (m) {
    const lookLabel = m[1].trim();
    const lookId = m[2].toLowerCase();
    const categoryRaw = m[3];
    const scenesRaw = m[4];
    const pageNum = Math.max(1, Number(m[5]));
    rows.push({
      lookLabel,
      lookId,
      category: classifySheetCategory(categoryRaw, lookId),
      sceneNumbers: parseSceneNumbersRoadmapFromText(`Scenes: ${scenesRaw}`),
      pageNumber: pageNum,
    });
    m = flatRegex.exec(pageOneText);
  }

  return rows;
}

async function extractCandidatesFromSingleFile(params: {
  file: File;
  project: ProjectPack;
  renderScale: number;
  signal?: AbortSignal;
}): Promise<ExtractedRawIngredientCandidate[]> {
  const { file, project, renderScale, signal } = params;

  // Direct `.png` / `.jpg` / `.jpeg` / `.webp` standalone plate (rejects `.svg` / non-plate image MIME types)
  if (isAllowedFlowImagePlateFile(file)) {
    const stem = file.name.replace(/\.[a-z0-9]{2,4}$/i, '');
    const stemNorm = stem.toLowerCase().replace(/[^a-z0-9]/g, '');

    // Match against existing project manifest handles or lookIds first (hot-swap ready!)
    const matchedChar = project.characterManifest.find(
      (c) =>
        c.handle.replace(/^@/, '').toLowerCase().replace(/[^a-z0-9]/g, '') === stemNorm ||
        c.lookId.toLowerCase().replace(/[^a-z0-9]/g, '') === stemNorm,
    );
    const matchedSheet = project.sceneSheetManifest.find(
      (s) =>
        s.handle.replace(/^@/, '').toLowerCase().replace(/[^a-z0-9]/g, '') === stemNorm ||
        s.refId.toLowerCase().replace(/[^a-z0-9]/g, '') === stemNorm,
    );

    const kind: 'character' | 'scene' | 'prop' = matchedChar
      ? 'character'
      : matchedSheet
        ? matchedSheet.kind
        : classifySheetCategory(file.name, stem);

    const lookOrRefId =
      matchedChar?.lookId ??
      matchedSheet?.refId ??
      `${kind === 'character' ? 'look' : kind === 'prop' ? 'prop' : 'loc'}-${slugifyToken(stem)}-01`;

    const handle: `@${string}` =
      matchedChar?.handle ??
      matchedSheet?.handle ??
      (stem.startsWith('@')
        ? (`@${stem.replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '_')}` as `@${string}`)
        : toHandleFromLabelOrId(stem, kind, 1));

    const sceneNumbers =
      matchedChar?.sceneNumbers ??
      matchedSheet?.sceneNumbers ??
      parseSceneNumbersRoadmapFromText(stem);

    return [
      {
        sourceFilename: file.name,
        sourcePage: 1,
        lookOrRefId,
        handle,
        kind,
        label: matchedChar?.label ?? matchedSheet?.label ?? stem.replace(/[_-]+/g, ' '),
        visualDescriptor:
          matchedChar?.visualDescriptor ??
          matchedSheet?.visualDescriptor ??
          `${stem.replace(/[_-]+/g, ' ')} visual reference plate`,
        sceneNumbers: [...sceneNumbers],
        blob: file,
        mimeType: file.type || 'image/png',
        width: 0,
        height: 0,
      },
    ];
  }

  // Multi-page `.pdf` Reference Sheet — process strictly sequentially ONE page at a time
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return [];
  }

  const pdfjsLib = await loadBrowserPdfJs();
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdfDoc = await loadingTask.promise;
  const extracted: ExtractedRawIngredientCandidate[] = [];

  try {
    let indexRowsByPage = new Map<number, ParsedPdfIndexRow>();
    let pageOneHasIndexTable = false;

    if (pdfDoc.numPages >= 1) {
      const p1 = await pdfDoc.getPage(1);
      try {
        const textContent = await p1.getTextContent();
        const p1Text = textContent.items
          .map((it) => ('str' in it && typeof it.str === 'string' ? it.str : ''))
          .join(' ');
        const indexRows = parsePageOneReferenceIndexTable(p1Text);
        if (indexRows.length > 0) {
          pageOneHasIndexTable = true;
          for (const row of indexRows) {
            indexRowsByPage.set(row.pageNumber, row);
          }
        }
      } finally {
        p1.cleanup();
      }
    }

    const startPage = pageOneHasIndexTable && pdfDoc.numPages > 1 ? 2 : 1;
    const maxPages = Math.min(pdfDoc.numPages, 65);

    for (let pageNum = startPage; pageNum <= maxPages; pageNum += 1) {
      if (signal?.aborted) break;

      let page: Awaited<ReturnType<typeof pdfDoc.getPage>> | null = null;
      let fullCanvas: HTMLCanvasElement | null = null;
      let cropCanvas: HTMLCanvasElement | null = null;

      try {
        page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((it) => ('str' in it && typeof it.str === 'string' ? it.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        const indexRow = indexRowsByPage.get(pageNum);
        const idMatch = /\b((?:look|loc|fh|prop)-[a-z0-9_-]+)\b/i.exec(pageText);
        const handleMatch = /(@[A-Za-z][A-Za-z0-9_]{2,42})/.exec(pageText);
        const lookOrRefId = (
          indexRow?.lookId ??
          idMatch?.[1] ??
          `look-${slugifyToken(file.name)}-p${String(pageNum).padStart(2, '0')}`
        ).toLowerCase();

        // Check existing project manifest by (pdfName + page) or lookOrRefId
        const existingChar = project.characterManifest.find(
          (c) =>
            c.lookId.toLowerCase() === lookOrRefId ||
            (c.pdfName.toLowerCase() === file.name.toLowerCase() && c.pdfPage === pageNum),
        );
        const existingSheet = project.sceneSheetManifest.find(
          (s) =>
            s.refId.toLowerCase() === lookOrRefId ||
            (s.pdfName.toLowerCase() === file.name.toLowerCase() && s.pdfPage === pageNum),
        );

        const kind: 'character' | 'scene' | 'prop' = existingChar
          ? 'character'
          : existingSheet
            ? existingSheet.kind
            : indexRow?.category ?? classifySheetCategory(`${file.name} ${pageText}`, lookOrRefId);

        const label =
          existingChar?.label ??
          existingSheet?.label ??
          indexRow?.lookLabel ??
          (pageText.split(/[|•·—–]/)[0]?.slice(0, 64).trim() ||
            `${file.name} Page ${pageNum}`);

        const handle: `@${string}` =
          existingChar?.handle ??
          existingSheet?.handle ??
          (handleMatch ? (handleMatch[1] as `@${string}`) : toHandleFromLabelOrId(lookOrRefId, kind, pageNum));

        const sceneNumbers =
          indexRow && indexRow.sceneNumbers.length > 0
            ? indexRow.sceneNumbers
            : parseSceneNumbersRoadmapFromText(pageText).length > 0
              ? parseSceneNumbersRoadmapFromText(pageText)
              : existingChar?.sceneNumbers ?? existingSheet?.sceneNumbers ?? [];

        // Render and auto-crop central `#FAF5E8` / gouache artwork rectangle
        const viewport = page.getViewport({ scale: renderScale });
        fullCanvas = document.createElement('canvas');
        fullCanvas.width = Math.max(1, Math.floor(viewport.width));
        fullCanvas.height = Math.max(1, Math.floor(viewport.height));
        const fullCtx = fullCanvas.getContext('2d');
        if (!fullCtx) continue;

        fullCtx.fillStyle = '#FFFFFF';
        fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
        await page.render({ canvasContext: fullCtx, canvas: fullCanvas, viewport }).promise;

        const imgData = fullCtx.getImageData(0, 0, fullCanvas.width, fullCanvas.height);
        const cropBox = detectCentralArtworkCropBox(
          imgData.data,
          fullCanvas.width,
          fullCanvas.height,
        );

        cropCanvas = document.createElement('canvas');
        cropCanvas.width = cropBox.width;
        cropCanvas.height = cropBox.height;
        const cropCtx = cropCanvas.getContext('2d');
        if (!cropCtx) continue;

        cropCtx.drawImage(
          fullCanvas,
          cropBox.x,
          cropBox.y,
          cropBox.width,
          cropBox.height,
          0,
          0,
          cropBox.width,
          cropBox.height,
        );

        // Zero full-page canvas RAM immediately
        releaseCanvasMemory(fullCanvas);
        fullCanvas = null;

        const blob = await new Promise<Blob>((resolve, reject) => {
          cropCanvas!.toBlob((b) => {
            if (b) resolve(b);
            else reject(new Error('Failed encoding cropped PDF artwork as PNG Blob.'));
          }, 'image/png');
        });
        releaseCanvasMemory(cropCanvas);
        cropCanvas = null;

        const descriptor =
          existingChar?.visualDescriptor ??
          existingSheet?.visualDescriptor ??
          (pageText.slice(0, 190).replace(/[{}\[\]`"'“”‘’]/g, '').trim() || label);

        extracted.push({
          sourceFilename: file.name,
          sourcePage: pageNum,
          lookOrRefId,
          handle,
          kind,
          label,
          visualDescriptor: descriptor,
          sceneNumbers: [...sceneNumbers],
          blob,
          mimeType: 'image/png',
          width: cropBox.width,
          height: cropBox.height,
        });
      } finally {
        releaseCanvasMemory(fullCanvas);
        releaseCanvasMemory(cropCanvas);
        if (page) {
          try {
            page.cleanup();
          } catch {
            // Ignore individual page cleanup warning
          }
        }
      }
    }
  } finally {
    try {
      await pdfDoc.cleanup();
      const docWithDestroy = pdfDoc as unknown as { destroy?: () => Promise<void> | void };
      if (typeof docWithDestroy.destroy === 'function') {
        await docWithDestroy.destroy();
      }
    } catch {
      // Ignore doc cleanup warning
    }
    try {
      await loadingTask.destroy();
    } catch {
      // Ignore worker destroy warning
    }
  }

  return extracted;
}

/**
 * Deterministically maps any candidate lacking explicit scene numbers onto matching project scenes
 * by scanning character names, location titles, and prop keywords across `project.scenes`.
 */
export function matchCandidateToProjectScenesDeterministically(
  candidate: Pick<ExtractedRawIngredientCandidate, 'lookOrRefId' | 'handle' | 'kind' | 'label'>,
  project: ProjectPack,
  fallbackActiveSceneNumber = 1,
): number[] {
  const matched = new Set<number>();
  const tokens = `${candidate.lookOrRefId} ${candidate.handle} ${candidate.label}`
    .toLowerCase()
    .replace(/^@/, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4 && !['look', 'prop', 'sheet', 'plate', 'page', 'room', 'wall'].includes(t));

  for (const scene of project.scenes) {
    const haystack = `${scene.slugline} ${scene.title} ${scene.establishingBeat} ${scene.stagingActionBeat} ${scene.dialogueLine ?? ''} ${scene.insertPropDetail}`.toLowerCase();
    if (tokens.some((tok) => haystack.includes(tok))) {
      matched.add(scene.sceneNumber);
    }
  }

  if (matched.size === 0) {
    matched.add(
      Math.max(1, Math.min(project.scenes.length, fallbackActiveSceneNumber)),
    );
  }

  return Array.from(matched).sort((a, b) => a - b);
}

/**
 * Pure manifest merger & hot-swapper: wires extracted candidates (single or batch) into a `ProjectPack`,
 * hot-swapping matching `lookId`/`refId`/`@Handle` plates in place without duplicates, and wiring
 * character looks, location plates, and bundled props across all matching scenes (`1..N`).
 */
export function wireExtractedIngredientsIntoProjectPack(params: {
  project: ProjectPack;
  candidates: ExtractedRawIngredientCandidate[];
  fallbackActiveSceneNumber?: number;
}): {
  updatedProject: ProjectPack;
  charactersWired: number;
  locationsWired: number;
  propsWired: number;
  hotSwappedExisting: number;
} {
  const { project, candidates, fallbackActiveSceneNumber = 1 } = params;
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);

  const nextChars: ProjectCharacterManifestEntry[] = project.characterManifest.map((c) => ({
    ...c,
    sceneNumbers: [...c.sceneNumbers],
  }));
  const nextSheets: ProjectSceneSheetManifestEntry[] = project.sceneSheetManifest.map((s) => ({
    ...s,
    sceneNumbers: [...s.sceneNumbers],
  }));
  const nextProps: CustomTriggerPropSpec[] = project.customTriggerProps.map((p) => ({
    ...p,
    sceneNumbers: [...(p.sceneNumbers ?? [])],
  }));
  const nextCharsByKey = { ...project.charactersByKey };
  const nextScenes = project.scenes.map((s) => ({
    ...s,
    characterKeys: [...s.characterKeys],
  }));

  let charactersWired = 0;
  let locationsWired = 0;
  let propsWired = 0;
  let hotSwappedExisting = 0;

  for (const cand of candidates) {
    const resolvedScenes =
      cand.sceneNumbers.length > 0
        ? cand.sceneNumbers.filter((n) => n >= 1 && n <= nextScenes.length)
        : matchCandidateToProjectScenesDeterministically(
            cand,
            project,
            fallbackActiveSceneNumber,
          );

    if (cand.kind === 'character') {
      charactersWired += 1;
      const existingIdx = nextChars.findIndex(
        (c) =>
          c.lookId.toLowerCase() === cand.lookOrRefId.toLowerCase() ||
          c.handle.toLowerCase() === cand.handle.toLowerCase(),
      );

      if (existingIdx >= 0) {
        hotSwappedExisting += 1;
        const cur = nextChars[existingIdx];
        const mergedScenes = Array.from(new Set([...cur.sceneNumbers, ...resolvedScenes])).sort(
          (a, b) => a - b,
        );
        nextChars[existingIdx] = {
          ...cur,
          label: cand.label || cur.label,
          pdfName: cand.sourceFilename,
          pdfPage: cand.sourcePage,
          visualDescriptor: cand.visualDescriptor || cur.visualDescriptor,
          sceneNumbers: mergedScenes,
        };
      } else {
        const charName = cand.label.split(/[—–|(]/)[0].trim() || 'Character';
        const charKey = slugifyToken(charName.split(/\s+/)[0] || 'character').replace(/-/g, '_');
        nextChars.push({
          lookId: cand.lookOrRefId,
          handle: cand.handle,
          characterKey: charKey,
          characterName: charName,
          speakerId: charKey,
          label: cand.label,
          pdfName: cand.sourceFilename,
          pdfPage: cand.sourcePage,
          visualDescriptor: cand.visualDescriptor,
          negativeSurfaceLock: `1-character turnaround sheet, ${styleSpec.defaultNegativeLock}`,
          sceneNumbers: resolvedScenes,
        });
        if (!nextCharsByKey[charKey]) {
          nextCharsByKey[charKey] = {
            key: charKey,
            lookRefId: cand.lookOrRefId,
            characterName: charName,
            ageEra: 'Principal Cast',
            wardrobeSummary: cand.visualDescriptor,
            voiceProfileId: charKey,
            referenceSheetPdf: cand.sourceFilename,
            visualDescriptor: cand.visualDescriptor,
            nameAliases: [charName],
          };
        }
        for (const sn of resolvedScenes) {
          const targetScene = nextScenes.find((s) => s.sceneNumber === sn);
          if (targetScene && !targetScene.characterKeys.includes(charKey)) {
            targetScene.characterKeys.push(charKey);
          }
        }
      }
    } else {
      if (cand.kind === 'scene') locationsWired += 1;
      else propsWired += 1;

      const existingIdx = nextSheets.findIndex(
        (s) =>
          s.refId.toLowerCase() === cand.lookOrRefId.toLowerCase() ||
          s.handle.toLowerCase() === cand.handle.toLowerCase(),
      );

      if (existingIdx >= 0) {
        hotSwappedExisting += 1;
        const cur = nextSheets[existingIdx];
        const mergedScenes = Array.from(new Set([...cur.sceneNumbers, ...resolvedScenes])).sort(
          (a, b) => a - b,
        );
        nextSheets[existingIdx] = {
          ...cur,
          kind: cand.kind,
          label: cand.label || cur.label,
          pdfName: cand.sourceFilename,
          pdfPage: cand.sourcePage,
          visualDescriptor: cand.visualDescriptor || cur.visualDescriptor,
          sceneNumbers: mergedScenes,
        };
      } else {
        const matchedFirstScene = nextScenes.find((s) => resolvedScenes.includes(s.sceneNumber));
        nextSheets.push({
          refId: cand.lookOrRefId,
          handle: cand.handle,
          kind: cand.kind,
          locationKey: cand.kind === 'scene' ? matchedFirstScene?.locationKey : undefined,
          label: cand.label,
          pdfName: cand.sourceFilename,
          pdfPage: cand.sourcePage,
          visualDescriptor: cand.visualDescriptor,
          negativeSurfaceLock: styleSpec.defaultNegativeLock,
          sceneNumbers: resolvedScenes,
        });
      }

      if (cand.kind === 'prop') {
        const kw = slugifyToken(cand.label).split('-').find((w) => w.length >= 4) ?? cand.lookOrRefId;
        const existingPropIdx = nextProps.findIndex(
          (p) =>
            p.propId.toLowerCase() === cand.lookOrRefId.toLowerCase() ||
            p.handle.toLowerCase() === cand.handle.toLowerCase(),
        );
        if (existingPropIdx >= 0) {
          const curP = nextProps[existingPropIdx];
          nextProps[existingPropIdx] = {
            ...curP,
            label: cand.label || curP.label,
            pdfName: cand.sourceFilename,
            pdfPage: cand.sourcePage,
            visualDescriptor: cand.visualDescriptor || curP.visualDescriptor,
            sceneNumbers: Array.from(
              new Set([...(curP.sceneNumbers ?? []), ...resolvedScenes]),
            ).sort((a, b) => a - b),
          };
        } else {
          nextProps.push({
            propId: cand.lookOrRefId,
            handle: cand.handle,
            label: cand.label,
            keywords: [kw],
            pdfName: cand.sourceFilename,
            pdfPage: cand.sourcePage,
            visualDescriptor: cand.visualDescriptor,
            negativeSurfaceLock: styleSpec.defaultNegativeLock,
            sceneNumbers: resolvedScenes,
          });
        }
      }
    }
  }

  return {
    updatedProject: {
      ...project,
      updatedAtIso: new Date().toISOString(),
      scenes: nextScenes,
      charactersByKey: nextCharsByKey,
      characterManifest: nextChars,
      sceneSheetManifest: nextSheets,
      customTriggerProps: nextProps,
    },
    charactersWired,
    locationsWired,
    propsWired,
    hotSwappedExisting,
  };
}

/**
 * Full Single or Batch Ingredient Ingestion Pipeline:
 * 1. Sequentially slices `.pdf` pages (1 page at a time with immediate `<canvas>` zeroing) or reads `.png`/`.jpg` plates,
 * 2. Optionally refines scene bindings via `@google/genai` (`'gemini-4-hydrogen'`) when an API key is configured,
 * 3. Hot-swaps or wires every character, location, and bundled prop into `ProjectPack`,
 * 4. Persists binary `Blob`s permanently in `IndexedDB` (`ingredient_blobs`).
 */
export async function ingestSingleOrBatchIngredients(params: {
  files: File[];
  project: ProjectPack;
  activeSceneNumber: number;
  renderScale?: number;
  allowAiModels?: boolean;
  blobDriver?: IngredientBlobStoreDriver;
  signal?: AbortSignal;
  onFileProgress?: (currentFileIndex: number, totalFiles: number, filename: string) => void;
}): Promise<IngredientIngestionSummary> {
  const {
    files,
    project,
    activeSceneNumber,
    renderScale = 1.5,
    allowAiModels = true,
    blobDriver = getDefaultIngredientBlobDriver(),
    signal,
    onFileProgress,
  } = params;

  const validFiles = files.filter(
    (f) =>
      f.size <= 150 * 1024 * 1024 &&
      (f.type === 'application/pdf' ||
        /\.pdf$/i.test(f.name) ||
        isAllowedFlowImagePlateFile(f)),
  );

  if (validFiles.length === 0) {
    return {
      updatedProject: project,
      ingestedCount: 0,
      charactersWired: 0,
      locationsWired: 0,
      propsWired: 0,
      hotSwappedExisting: 0,
      usedGeminiAutoWire: false,
      statusMessage:
        'Select valid .png, .jpg, or .webp Reference Image Plates (or Reference Sheet .pdf files up to 150 MB each).',
    };
  }

  const allCandidates: ExtractedRawIngredientCandidate[] = [];

  for (let idx = 0; idx < validFiles.length; idx += 1) {
    if (signal?.aborted) break;
    const file = validFiles[idx];
    onFileProgress?.(idx + 1, validFiles.length, file.name);
    const fileCandidates = await extractCandidatesFromSingleFile({
      file,
      project,
      renderScale,
      signal,
    });
    allCandidates.push(...fileCandidates);
  }

  if (allCandidates.length === 0) {
    return {
      updatedProject: project,
      ingestedCount: 0,
      charactersWired: 0,
      locationsWired: 0,
      propsWired: 0,
      hotSwappedExisting: 0,
      usedGeminiAutoWire: false,
      statusMessage: 'No extractable pages or plates were found in the selected file(s).',
    };
  }

  // Optional Gemini Smart Auto-Wire pass for any candidate lacking explicit PDF index scene numbers
  let usedGeminiAutoWire = false;
  const unmappedCandidates = allCandidates.filter((c) => c.sceneNumbers.length === 0);
  const { apiKey } = resolveActiveGeminiApiKey();

  if (allowAiModels && unmappedCandidates.length > 0 && apiKey && !signal?.aborted) {
    try {
      const compactScenes = project.scenes.slice(0, 135).map((s) => ({
        n: s.sceneNumber,
        slug: s.slugline,
        era: s.era,
      }));
      const compactUnmapped = unmappedCandidates.slice(0, 30).map((c) => ({
        id: c.lookOrRefId,
        handle: c.handle,
        kind: c.kind,
        label: c.label,
      }));

      const resp = await craftAiCore.requests.generateText({
        scopeKey: `ingredientAutoPopulator.autoWire.${project.projectId}`,
        aiModelsEnabled: allowAiModels,
        apiKeyOverride: apiKey,
        externalSignal: signal,
        contents: `Match each uploaded production reference sheet to the exact scene numbers where that character look, location plate, or prop appears.
Project Scenes: ${JSON.stringify(compactScenes)}
Uploaded Sheets: ${JSON.stringify(compactUnmapped)}`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            bindings: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  sceneNumbers: {
                    type: Type.ARRAY,
                    items: { type: Type.INTEGER },
                  },
                },
              },
            },
          },
        },
      });
      if (!resp.ok) {
        throw new Error(resp.reason ?? 'Gemini auto-wire skipped.');
      }

      const parsed = JSON.parse(resp.text || '{"bindings":[]}') as {
        bindings?: Array<{ id?: string; sceneNumbers?: number[] }>;
      };
      for (const b of parsed.bindings ?? []) {
        if (!b.id || !Array.isArray(b.sceneNumbers) || b.sceneNumbers.length === 0) continue;
        const target = allCandidates.find((c) => c.lookOrRefId === b.id);
        if (target) {
          target.sceneNumbers = b.sceneNumbers.filter(
            (n) => Number.isInteger(n) && n >= 1 && n <= project.scenes.length,
          );
          usedGeminiAutoWire = true;
        }
      }
    } catch {
      // Fall back silently to deterministic slug & keyword scene matcher
    }
  }

  const wired = wireExtractedIngredientsIntoProjectPack({
    project,
    candidates: allCandidates,
    fallbackActiveSceneNumber: activeSceneNumber,
  });

  // Persist every cropped binary `Blob` permanently in IndexedDB (never huge base64 strings in React state!)
  const nowIso = new Date().toISOString();
  for (const cand of allCandidates) {
    if (signal?.aborted) break;
    const rec: StoredIngredientBlobRecord = {
      assetId: `${project.projectId}::${cand.handle}`,
      projectId: project.projectId,
      handle: cand.handle,
      lookOrRefId: cand.lookOrRefId,
      kind: cand.kind,
      label: cand.label,
      sourceFilename: cand.sourceFilename,
      sourcePage: cand.sourcePage,
      mimeType: cand.mimeType,
      byteSize: cand.blob.size,
      width: cand.width,
      height: cand.height,
      updatedAtIso: nowIso,
      blob: cand.blob,
    };
    await blobDriver.putBlob(rec);
  }

  return {
    updatedProject: wired.updatedProject,
    ingestedCount: allCandidates.length,
    charactersWired: wired.charactersWired,
    locationsWired: wired.locationsWired,
    propsWired: wired.propsWired,
    hotSwappedExisting: wired.hotSwappedExisting,
    usedGeminiAutoWire,
    statusMessage: `Saved ${allCandidates.length} @Ingredient plate(s) to IndexedDB (${wired.charactersWired} Character · ${wired.locationsWired} Scene · ${wired.propsWired} Prop${wired.hotSwappedExisting > 0 ? ` · ${wired.hotSwappedExisting} hot-swapped in place` : ''}).`,
  };
}
