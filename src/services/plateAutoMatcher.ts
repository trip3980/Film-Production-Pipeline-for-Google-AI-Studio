// SPDX-License-Identifier: Apache-2.0
import type { InsertDirectorShotParams } from '../lib/directorOverrides';
import { SpeechMode } from '../lib/pipelineRules';
import type { ChronologicalSceneRoadmap } from '../lib/sceneAutoResolver';
import type { TheatricalCutDescriptor } from '../lib/shotDecisionEngine';
import type {
  LinkedPlateAssetType,
  LinkedReferencePlateRecord,
  ManualSlotPlateLink,
  PlateApplyScope,
  ProjectPack,
} from '../types/projectPack';
import type {
  BoundFlowReferenceSlot,
  DeferredHandheldPropCue,
  LightingClock,
  PropRoutingBucket,
} from '../types/promptBubbles';
import type { CompiledSceneFlowPackage } from '../lib/googleFlowCompiler';

export interface ParsedShotStageFrameFilename {
  cleanFilename: string;
  sceneNumber: number;
  shotNumber: number;
  shotId: string;
  variant: 'start' | 'end' | 'director_arrows';
}

/**
 * Deterministically detects shot-level stage frames (`SC001_SH01_StageRef.png`,
 * `SC001_SH12_EndStageRef.png`, `SC001_SH01_StageRef_DirectorArrows.png`, `SC001_SH01_Frame0.png`,
 * or bare `SC001_SH01.png`) using `(?=$|[^0-9])` (NEVER `\b` before `_StageRef`, since `_` is `\w`!)
 * while never hijacking `CH_*`, `LOC_*`, `PROP_*`, `PET_*`, `ENV_*`, `*_Master.png`, or `*_8ViewTurnaround.png`.
 */
export function parseShotStageFrameFilename(
  rawPathOrFilename: string,
): ParsedShotStageFrameFilename | null {
  const baseName = rawPathOrFilename.split(/[/\\]/).pop()?.trim() || '';
  if (!baseName) return null;
  const stem = baseName.replace(/\.(?:png|jpe?g|webp)$/i, '');
  if (/^(?:CH|LOC|PROP|PET|ENV|SCENE|ROOM)[_-]/i.test(stem)) {
    return null;
  }
  if (/(?:^|[_-])(?:Master|8ViewTurnaround|Outfit|Props)(?:$|[_-])/i.test(stem)) {
    return null;
  }
  const match =
    /^SC(\d{1,4})_(?:SH|SHOT)(\d{1,3})(?:_(StageRef_DirectorArrows|EndStageRef|StageRef|Frame0))?(?=$|[^0-9])/i.exec(
      stem,
    );
  if (!match) {
    return null;
  }
  const sceneNumber = Number.parseInt(match[1]!, 10);
  const shotNumber = Number.parseInt(match[2]!, 10);
  if (!Number.isFinite(sceneNumber) || sceneNumber < 1 || !Number.isFinite(shotNumber) || shotNumber < 1) {
    return null;
  }
  const rawVariant = (match[3] ?? 'StageRef').toLowerCase();
  const variant: 'start' | 'end' | 'director_arrows' =
    rawVariant === 'endstageref'
      ? 'end'
      : rawVariant === 'stageref_directorarrows'
        ? 'director_arrows'
        : 'start';
  const shotId = `SC${String(sceneNumber).padStart(3, '0')}_SH${String(shotNumber).padStart(2, '0')}`;
  return {
    cleanFilename: baseName,
    sceneNumber,
    shotNumber,
    shotId,
    variant,
  };
}

export interface ParsedPlateFilenameInfo {
  cleanFilename: string;
  stem: string;
  assetType: LinkedPlateAssetType;
  isPortraitProp?: boolean;
  isArchivalPortraitReference?: boolean;
  subjectName: string;
  plateNumber?: string;
  sceneNumbers: number[];
  lightingClock: LightingClock | 'OUTFIT';
  shortLookLabel: string;
  humanBadgeLabel: string;
}

export interface AutoMatchedPlateResult extends ParsedPlateFilenameInfo {
  matchedHandle?: `@${string}`;
  resolvedSceneNumbers: number[];
}

const HERO_VEHICLE_REGEX =
  /\b(?:corvette|stingray|cutlass|oldsmobile|impala|chevy|chevrolet|jaguar|sedan|coupe|convertible|t-top|automobile|pickup|truck|greyhound|bus|subway|train|cab|taxi|station\s+wagon|airliner|727|jet\s+cabin)\b/i;

const VEHICLE_SLUGLINE_REGEX =
  /\b(?:CORVETTE|STINGRAY|CUTLASS|OLDSMOBILE|IMPALA|CHEVY|CHEVROLET|JAGUAR|SEDAN|COUPE|CAR|CABIN|CONVERTIBLE|TRUCK|PICKUP|GREYHOUND|BUS|SUBWAY|TRAIN|TAXI|CAB|STATION\s+WAGON|AIRLINER|727|PLANE)\b/i;

const INSIDE_CABIN_ACTION_REGEX =
  /\b(?:behind\s+the\s+steering\s+wheel|grips?\s+the\s+steering\s+wheel|hands?\s+on\s+the\s+wheel|in\s+the\s+driver'?s?\s+seat|in\s+the\s+passenger\s+seat|grips?\s+the\s+grab-?bar|looking\s+out\s+the\s+windshield|through\s+the\s+windshield|rearview\s+mirror|dashboard\s+gauges|buckle[sd]?\s+into\s+the\s+(?:driver|passenger|bucket)\s+seat)\b/i;

const EXTERIOR_OPEN_RIG_ACTION_REGEX =
  /\b(?:open\s+hood|under\s+the\s+hood|hood\s+propped|propped\s+hood|dipstick|engine\s+bay|open\s+doors?|doors?\s+open|swings?\s+the\s+door\s+open|open\s+trunk|trunk\s+lid|loading\s+suitcases|t-tops?\s+off|climbs?\s+into|steps?\s+out\s+of)\b/i;

const BAKED_WEARABLE_PROP_REGEX =
  /\b(?:wristwatch|birthday\s+watch|scratched\s+watch|gold\s+watch|watch\s+band|watch\s+face|timex|rolex|casio|gold\s+chain|neck\s+chain|chain\s+necklace|necklace|pendant|crucifix\s+chain|gold\s+ring|signet\s+ring|wedding\s+ring|pinky\s+ring|sunglasses|aviator\s+shades|eyeglasses|reading\s+glasses|headphones|walkman\s+headset|foam\s+headset|earphones|sneakers|loafers|work\s+boots|combat\s+boots)\b/i;

const BAKED_LOCATION_PROP_REGEX =
  /\b(?:family\s+portrait|framed\s+portrait|wall\s+portrait|portrait\s+on\s+(?:the\s+)?wall|framed\s+photo(?:graph)?\s+on\s+(?:the\s+)?wall|wall\s+crucifix|wooden\s+crucifix|chandelier|wall\s+sconce|bedside\s+lamp|table\s+lamp|desk\s+lamp|floor\s+lamp|boombox|stereo\s+console|television|tv\s+set|crt\s+tv|wall\s+ac|window\s+ac|air\s+conditioner|dresser|nightstand|mattress|bed\s+frame|headboard|bathroom\s+mirror|vanity\s+mirror|porcelain\s+sink|medicine\s+cabinet)\b/i;

const PET_SUBJECT_REGEX =
  /\b(?:flores[_\s-]*cat|stray[_\s-]*cat|tabby[_\s-]*cat|cat|kitten|dog|puppy|parrot|canary)\b/i;

const PORTRAIT_PROP_FILENAME_REGEX =
  /(?:_Framed_[^/]*_Portrait_|_Sepia_Portrait_|_Sepia_Photograph_|_Easel_Canvas_|_Portrait_(?:Prop_)?Master\b|_Prop_Master\b|Aviator_Snoopy)/i;

const ARCHIVAL_PORTRAIT_REF_REGEX =
  /(?:1920s[_-]young|archival[_-]portrait|(?:wilfredo|matilda)[_-]flores[_-]01b?\b.*(?:1920s|young|sepia|portrait|sister))/i;

const CANONICAL_CHARACTER_ALIASES: ReadonlyArray<{
  canonicalKey: string;
  aliases: readonly string[];
}> = [
  { canonicalKey: 'freddie', aliases: ['freddie', 'alfredo', 'alfredo freddie flores', 'freddie flores'] },
  { canonicalKey: 'lenny', aliases: ['lenny', 'leonard', 'leonard lenny rosenfeld', 'lenny rosenfeld'] },
  { canonicalKey: 'natalie', aliases: ['natalie', 'natalie simpson'] },
  { canonicalKey: 'roddie', aliases: ['roddie', 'roderigo', 'roderigo roddie alondra', 'roddie alondra'] },
  { canonicalKey: 'harry', aliases: ['harry', 'harry rosenfeld'] },
  { canonicalKey: 'wilfredo', aliases: ['wilfredo', 'wilfredo flores'] },
  { canonicalKey: 'dong', aliases: ['dong'] },
  { canonicalKey: 'generalissimo_alondra', aliases: ['generalissimo alondra', 'generalissimo alfonso alondra', 'alfonso alondra'] },
  { canonicalKey: 'callen', aliases: ['callen', 'john j callen', 'john callen', 'jack callen'] },
  { canonicalKey: 'lester', aliases: ['lester', 'lester worthington'] },
  { canonicalKey: 'lorene', aliases: ['lorene', 'lorene flores'] },
  { canonicalKey: 'esperanza', aliases: ['esperanza', 'esperanza flores'] },
  { canonicalKey: 'jose', aliases: ['jose', 'jose flores'] },
  { canonicalKey: 'irene', aliases: ['irene', 'irene flores'] },
  { canonicalKey: 'tilda', aliases: ['tilda', 'aunt tilda', 'matilda', 'matilda aunt tilda flores', 'matilda flores'] },
];

function findCanonicalCharacterGroup(normalizedInput: string): string | null {
  for (const group of CANONICAL_CHARACTER_ALIASES) {
    if (group.aliases.some((alias) => normalizedInput.includes(alias))) {
      return group.canonicalKey;
    }
  }
  return null;
}

const LOCATION_SUBJECT_REGEX =
  /\b(?:bedroom|bathroom|kitchen|living[_\s-]*room|dining[_\s-]*room|hallway|foyer|porch|driveway|garage|showroom|office|classroom|hospital|church|chapel|street|sidewalk|curb|diner|booth|apartment|lobby|airport|terminal|courtyard|park|studio|basement|attic|barbershop|storefront|motel|hotel|backyard|patio|pier|breakwater|harbor|harbour|dock|alley|alleyway|forest|woods|clearing|cabin|deck|roof|rooftop|bridge|beach|cove|shore|warehouse|cafe|coffeehouse|pub|bar|restaurant|theater|cinema|library|museum|station|garden|yard|meadow|field|desert|canyon|mountain|island|river|lake|pool|stairwell|corridor|balcony|veranda|terrace|plaza|market|square|tunnel|hangar|gym|stage|auditorium)\b/i;

function toTitleWords(raw: string): string {
  const cleaned = raw
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((word) => {
      if (/^(?:NYC|LAX|UCLA|TV|AC|ER|ICU|II|III|IV|727|19\d\d|20\d\d)$/i.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function normalizeTokenKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Parses compact multi-range scene tokens such as `Sc022`, `Sc049-054_057-068_073`,
 * or `Sc001_003_025` into a sorted deduplicated integer array (`0` AI calls).
 */
export function parseSceneRangesFromToken(rawFilenameOrStem: string): {
  sceneNumbers: number[];
  strippedRest: string;
} {
  const normalized = rawFilenameOrStem.replace(/\.[A-Za-z0-9]+$/, '');
  const sceneNumbers = new Set<number>();

  // Match Sc/Scene prefix followed by one or more range/number blocks separated by _ or ,
  const blockRegex =
    /(?:^|[_\s-])(?:sc|scenes?)[_-]?(\d{1,3}(?:\s*-\s*\d{1,3})?(?:[_,-]\d{1,3}(?:\s*-\s*\d{1,3})?)*)(?=$|[_\s-])/gi;

  let stripped = normalized;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(normalized)) !== null) {
    const rawGroup = match[1];
    const parts = rawGroup.split(/[_ ,]+/).filter(Boolean);
    for (const part of parts) {
      const rangeMatch = /^(\d{1,3})\s*-\s*(\d{1,3})$/.exec(part);
      if (rangeMatch) {
        const start = Number(rangeMatch[1]);
        const end = Number(rangeMatch[2]);
        const lo = Math.max(1, Math.min(start, end));
        const hi = Math.min(999, Math.max(start, end));
        for (let s = lo; s <= hi; s += 1) {
          sceneNumbers.add(s);
        }
      } else if (/^\d{1,3}$/.test(part)) {
        const single = Number(part);
        if (single >= 1 && single <= 999) {
          sceneNumbers.add(single);
        }
      }
    }
    stripped = stripped.replace(match[0], '_');
  }

  return {
    sceneNumbers: Array.from(sceneNumbers).sort((a, b) => a - b),
    strippedRest: stripped.replace(/_+/g, '_').replace(/^_|_$/g, ''),
  };
}

/**
 * Deterministically parses any dropped or folder-selected Reference Master `.png`/`.jpg`/`.webp`
 * filename into structured human-readable metadata (`0` AI calls, zero raw folder paths in badges).
 */
export function parseReferencePlateFilename(rawPathOrFilename: string): ParsedPlateFilenameInfo {
  const baseName = rawPathOrFilename.split(/[/\\]/).pop()?.trim() || 'Reference_Master.png';
  const stem = baseName.replace(/\.(?:png|jpe?g|webp)$/i, '');

  const stageHit = parseShotStageFrameFilename(baseName);
  if (stageHit) {
    return {
      cleanFilename: baseName,
      stem,
      assetType: 'stage_frame',
      subjectName: stageHit.shotId,
      sceneNumbers: [stageHit.sceneNumber],
      lightingClock: 'DAY',
      shortLookLabel: stageHit.variant === 'end' ? 'End StageRef' : 'StageRef Frame 0',
      humanBadgeLabel: `Stage Frame · ${stageHit.shotId}`,
    };
  }

  if (/^ENV[_-]/i.test(stem)) {
    const cleanEnv = toTitleWords(stem.replace(/^ENV[_-]/i, ''));
    return {
      cleanFilename: baseName,
      stem,
      assetType: 'environment_layer',
      subjectName: cleanEnv || 'Environment Layer',
      sceneNumbers: [],
      lightingClock: /night/i.test(stem) ? 'NIGHT' : /dusk|sunset/i.test(stem) ? 'DUSK' : 'DAY',
      shortLookLabel: 'Multiplane Layer',
      humanBadgeLabel: `Environment · ${cleanEnv || stem}`,
    };
  }

  const { sceneNumbers, strippedRest } = parseSceneRangesFromToken(stem);

  // Extract explicit Plate number (`Plate19`, `Plate_01`, `#04`, or `_01_` look index)
  let plateNumber: string | undefined;
  let working = strippedRest;

  const explicitPlateMatch = /(?:^|[_\s-])(?:plate|look)[_-]?#?(\d{1,2}[a-z]?)(?=$|[_\s-])/i.exec(
    working,
  );
  if (explicitPlateMatch) {
    const rawNum = explicitPlateMatch[1];
    const digits = rawNum.replace(/[a-z]/i, '');
    const suffix = rawNum.replace(/^\d+/, '').toLowerCase();
    plateNumber = `#${digits.padStart(2, '0')}${suffix}`;
    working = working.replace(explicitPlateMatch[0], '_');
  }

  // Detect lighting clock suffix
  let hasExplicitDay = false;
  let hasExplicitDusk = false;
  let hasExplicitNight = false;
  if (/(?:^|[_-])(?:night|nocturnal)(?:[_-]master)?(?:$|[_-])/i.test(working)) {
    hasExplicitNight = true;
  } else if (/(?:^|[_-])(?:dusk|sunset|twilight|evening)(?:[_-]master)?(?:$|[_-])/i.test(working)) {
    hasExplicitDusk = true;
  } else if (/(?:^|[_-])(?:day|daylight|morning)(?:[_-]master)?(?:$|[_-])/i.test(working)) {
    hasExplicitDay = true;
  }

  const spacedCheck = stem.replace(/[_-]+/g, ' ');
  const isArchivalPortraitReference = ARCHIVAL_PORTRAIT_REF_REGEX.test(stem);
  const isPortraitProp =
    (PORTRAIT_PROP_FILENAME_REGEX.test(stem) || isArchivalPortraitReference) &&
    !HERO_VEHICLE_REGEX.test(spacedCheck);
  const isPropsGroup =
    isPortraitProp ||
    (/(?:^|[_-])props?(?:[_-]master)?(?:$|[_-])/i.test(stem) && !HERO_VEHICLE_REGEX.test(spacedCheck));

  // Clean trailing Master / Outfit / Day / Night / Props / Portrait Prop tokens
  const cleanedTokens = working
    .replace(
      /(?:^|[_-])(?:sepia[_-]portrait[_-]master|sepia[_-]photograph[_-]master|framed[_-]portrait[_-]prop[_-]master|portrait[_-]prop[_-]master|portrait[_-]master|prop[_-]master|outfit[_-]master|props[_-]master|day[_-]master|dusk[_-]master|night[_-]master|master|outfit|3x2|2x2|16x9)(?=$|[_-])/gi,
      '_',
    )
    .replace(
      isPortraitProp
        ? /(?:^|[_-])(?:day|dusk|night|props?|framed|sepia|portrait|photograph)(?=$|[_-])/gi
        : /(?:^|[_-])(?:day|dusk|night|props?)(?=$|[_-])/gi,
      '_',
    )
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  const hasClockMasterSuffix =
    /(?:^|[_-])(?:day|dusk|sunset|twilight|night|nocturnal|morning)(?:[_-]master)?$/i.test(
      working,
    ) && !/(?:^|[_-])(?:outfit|makeover|plate|look)(?:$|[_-])/i.test(stem);

  let assetType: LinkedPlateAssetType = 'character';
  if (HERO_VEHICLE_REGEX.test(spacedCheck)) {
    assetType = 'vehicle';
  } else if (isPropsGroup) {
    assetType = 'props';
  } else if (PET_SUBJECT_REGEX.test(spacedCheck)) {
    assetType = 'pet';
  } else if (
    /^(?:scene|room|loc|int|ext)[_-]/i.test(stem) ||
    LOCATION_SUBJECT_REGEX.test(spacedCheck) ||
    hasClockMasterSuffix
  ) {
    assetType = 'location';
  }

  // Secondary numeric look token on characters (e.g. `Freddie_19_Suede_Makeover` or `Freddie_July_01`)
  let parts = cleanedTokens
    .replace(/^(?:scene|room|loc|prop|char)[_-]/i, '')
    .split('_')
    .filter(Boolean);

  if (assetType === 'character' && !plateNumber) {
    const numIdx = parts.findIndex((p, idx) => idx > 0 && /^\d{1,2}[a-z]?$/i.test(p) && !/^19\d\d$/.test(p));
    if (numIdx >= 0) {
      const rawNum = parts[numIdx];
      const digits = rawNum.replace(/[a-z]/i, '');
      const suffix = rawNum.replace(/^\d+/, '').toLowerCase();
      plateNumber = `#${digits.padStart(2, '0')}${suffix}`;
      parts = parts.filter((_, idx) => idx !== numIdx);
    }
  } else if (isPortraitProp) {
    parts = parts.filter((p) => !/^0?[1-9][a-z]?$/i.test(p));
  } else if (assetType !== 'character') {
    // Strip trailing _01 / _02 index tokens from locations/vehicles/pets for cleaner subject labels
    if (parts.length > 1 && /^0?[1-9][a-z]?$/i.test(parts[parts.length - 1])) {
      parts = parts.slice(0, -1);
    }
  }

  const lightingClock: LightingClock | 'OUTFIT' = hasExplicitNight
    ? 'NIGHT'
    : hasExplicitDusk
      ? 'DUSK'
      : hasExplicitDay
        ? 'DAY'
        : assetType === 'character' || assetType === 'props'
          ? 'OUTFIT'
          : 'DAY';

  let subjectName = 'Reference Plate';
  let shortLookLabel = '';

  if (assetType === 'character') {
    if (parts.length >= 2) {
      // Handle 2-word character names like Young Freddie, Uncle Tio, Aunt Tia, Mr Grober, Dr Patel
      const twoWordPrefix = /^(?:young|old|uncle|aunt|mr|mrs|ms|dr|father|mother|officer|coach|sister|brother|generalissimo)$/i.test(
        parts[0],
      );
      const nameCount = twoWordPrefix && parts.length >= 2 ? 2 : 1;
      subjectName = toTitleWords(parts.slice(0, nameCount).join(' '));
      shortLookLabel = toTitleWords(parts.slice(nameCount).join(' '));
    } else if (parts.length === 1) {
      subjectName = toTitleWords(parts[0]);
    }
  } else {
    subjectName = toTitleWords(parts.join(' ')) || toTitleWords(stem);
  }

  let humanBadgeLabel: string;
  if (assetType === 'character') {
    const prefix = plateNumber ? `Plate ${plateNumber}` : 'Outfit Master';
    humanBadgeLabel = shortLookLabel
      ? `${prefix} · ${subjectName} (${shortLookLabel})`
      : `${prefix} · ${subjectName}`;
  } else if (assetType === 'props') {
    humanBadgeLabel = isArchivalPortraitReference
      ? `Archival Portrait Ref · ${subjectName || 'Portrait'}`
      : isPortraitProp
        ? `Portrait Prop · ${subjectName || 'Framed Portrait'}`
        : `Props Master · ${subjectName || 'Handheld Scene Props'}`;
  } else {
    const clockTitle =
      lightingClock === 'NIGHT'
        ? 'Night Master'
        : lightingClock === 'DUSK'
          ? 'Dusk Master'
          : 'Day Master';
    humanBadgeLabel = `${clockTitle} · ${subjectName}`;
  }

  return {
    cleanFilename: baseName,
    stem,
    assetType,
    ...(isPortraitProp ? { isPortraitProp: true } : {}),
    ...(isArchivalPortraitReference ? { isArchivalPortraitReference: true } : {}),
    subjectName,
    plateNumber,
    sceneNumbers,
    lightingClock,
    shortLookLabel,
    humanBadgeLabel,
  };
}

/**
 * Matches an array of parsed Reference Master filenames against a `ProjectPack` across all
 * 135 scenes in `< 50ms` using 100% deterministic token/scene-range scoring (`0` AI calls).
 */
export function matchParsedPlatesToProject(
  parsedList: readonly ParsedPlateFilenameInfo[],
  project: Pick<
    ProjectPack,
    'scenes' | 'characterManifest' | 'sceneSheetManifest' | 'customTriggerProps' | 'charactersByKey'
  >,
): AutoMatchedPlateResult[] {
  const charEntries = project.characterManifest.map((entry) => ({
    handle: entry.handle,
    normHandle: normalizeTokenKey(entry.handle),
    normName: normalizeTokenKey(entry.characterName),
    normLabel: normalizeTokenKey(entry.label),
    plateNumMatch: /_0?(\d{1,2}[a-z]?)$/i.exec(entry.handle)?.[1]?.toLowerCase() ?? '',
    sceneSet: new Set(entry.sceneNumbers),
    sceneNumbers: entry.sceneNumbers,
  }));

  const sceneEntries = project.sceneSheetManifest.map((entry) => ({
    handle: entry.handle,
    kind: entry.kind,
    normHandle: normalizeTokenKey(entry.handle),
    normLabel: normalizeTokenKey(entry.label),
    isVehicle: HERO_VEHICLE_REGEX.test(`${entry.handle} ${entry.label}`),
    sceneSet: new Set(entry.sceneNumbers),
    sceneNumbers: entry.sceneNumbers,
  }));

  const customPropEntries = (project.customTriggerProps ?? []).map((entry) => ({
    handle: entry.handle,
    normHandle: normalizeTokenKey(entry.handle),
    normLabel: normalizeTokenKey(entry.label),
    sceneNumbers: entry.sceneNumbers ?? [],
  }));

  return parsedList.map((parsed): AutoMatchedPlateResult => {
    const normStem = normalizeTokenKey(parsed.stem);
    const normSubject = normalizeTokenKey(parsed.subjectName);
    const subjectTokens = normSubject.split(' ').filter((t) => t.length >= 2);
    const lookTokens = normalizeTokenKey(parsed.shortLookLabel)
      .split(' ')
      .filter((t) => t.length >= 3);
    const rawPlateDigits = parsed.plateNumber?.replace(/^#0?/, '').toLowerCase() ?? '';

    const plateAliasGroup = findCanonicalCharacterGroup(`${normSubject} ${normStem}`);

    let bestHandle: `@${string}` | undefined;
    let bestScore = 0;
    let fallbackScenes: number[] = [];

    if ((parsed.assetType === 'character' || parsed.assetType === 'pet') && !parsed.isArchivalPortraitReference) {
      for (const cand of charEntries) {
        let score = 0;
        if (normStem === cand.normHandle) score += 120;
        if (normSubject && cand.normName.includes(normSubject)) score += 45;
        const candAliasGroup = findCanonicalCharacterGroup(`${cand.normName} ${cand.normHandle}`);
        if (plateAliasGroup && candAliasGroup && plateAliasGroup === candAliasGroup) {
          score += 40;
        }
        for (const tok of subjectTokens) {
          if (cand.normHandle.includes(tok) || cand.normName.includes(tok)) score += 20;
        }
        if (rawPlateDigits && cand.plateNumMatch === rawPlateDigits) {
          score += 35;
        }
        for (const ltok of lookTokens) {
          if (cand.normLabel.includes(ltok) || cand.normHandle.includes(ltok)) score += 12;
        }
        if (parsed.sceneNumbers.length > 0 && cand.sceneSet.size > 0) {
          let overlap = 0;
          for (const sc of parsed.sceneNumbers) {
            if (cand.sceneSet.has(sc)) overlap += 1;
          }
          score += overlap * 8;
        }
        if (parsed.assetType === 'pet' && PET_SUBJECT_REGEX.test(cand.handle)) {
          score += 30;
        }
        if (score > bestScore && score >= 25) {
          bestScore = score;
          bestHandle = cand.handle;
          fallbackScenes = cand.sceneNumbers;
        }
      }
    }

    if (!bestHandle || parsed.assetType === 'vehicle' || parsed.assetType === 'location' || parsed.assetType === 'props') {
      for (const cand of sceneEntries) {
        let score = 0;
        if (normStem === cand.normHandle) score += 120;
        if (parsed.assetType === 'vehicle' && cand.isVehicle) score += 30;
        if (parsed.assetType === 'location' && cand.kind === 'scene') score += 18;
        if (parsed.assetType === 'props' && cand.kind === 'prop' && !cand.isVehicle) score += 18;
        if (parsed.isPortraitProp && /^@Portrait_/i.test(cand.handle)) {
          score += 24;
        }
        for (const tok of subjectTokens) {
          if (cand.normHandle.includes(tok) || cand.normLabel.includes(tok)) score += 22;
        }
        if (parsed.sceneNumbers.length > 0 && cand.sceneSet.size > 0) {
          let overlap = 0;
          for (const sc of parsed.sceneNumbers) {
            if (cand.sceneSet.has(sc)) overlap += 1;
          }
          score += overlap * 8;
        }
        if (score > bestScore && score >= 25) {
          bestScore = score;
          bestHandle = cand.handle;
          fallbackScenes = cand.sceneNumbers;
        }
      }

      for (const propCand of customPropEntries) {
        let score = 0;
        for (const tok of subjectTokens) {
          if (propCand.normHandle.includes(tok) || propCand.normLabel.includes(tok)) score += 24;
        }
        if (score > bestScore && score >= 25) {
          bestScore = score;
          bestHandle = propCand.handle;
          fallbackScenes = propCand.sceneNumbers;
        }
      }
    }

    let resolvedSceneNumbers = parsed.sceneNumbers;
    if (resolvedSceneNumbers.length === 0 && fallbackScenes.length > 0) {
      resolvedSceneNumbers = [...fallbackScenes].sort((a, b) => a - b);
    }
    if (resolvedSceneNumbers.length === 0 && subjectTokens.length > 0) {
      // Infer scenes from slugline or character keys deterministically
      const inferred: number[] = [];
      for (const sc of project.scenes) {
        const slugNorm = normalizeTokenKey(sc.slugline);
        const charsNorm = sc.characterKeys.join(' ').toLowerCase();
        const matchesScene = subjectTokens.every(
          (tok) => slugNorm.includes(tok) || charsNorm.includes(tok),
        );
        if (matchesScene) {
          inferred.push(sc.sceneNumber);
        }
      }
      resolvedSceneNumbers = inferred;
    }

    return {
      ...parsed,
      matchedHandle: bestHandle,
      resolvedSceneNumbers,
    };
  });
}

const NON_VEHICLE_PROP_OR_BUILDING_REGEX =
  /\b(?:keys?|keychain|keycard|fob|showroom|dealership|office|storefront|courtyard|plaza)\b/i;

export function isHeroVehicleSubject(
  handle: string,
  label: string,
  _visualDescriptor?: string,
): boolean {
  const spaced = `${handle} ${label}`.replace(/[_-]+/g, ' ');
  if (NON_VEHICLE_PROP_OR_BUILDING_REGEX.test(spaced)) {
    return false;
  }
  return HERO_VEHICLE_REGEX.test(spaced);
}

export function isInteriorVehicleCabinShot(slugline: string, actionText: string): boolean {
  const trimmedSlug = slugline.trim();
  const isIntSlug = /^(?:INT\.\s*\/\s*EXT\.|EXT\.\s*\/\s*INT\.|I\/E\.|INT\.)(?=\s|$)/i.test(
    trimmedSlug,
  );
  if (isIntSlug && VEHICLE_SLUGLINE_REGEX.test(trimmedSlug)) {
    return true;
  }
  return INSIDE_CABIN_ACTION_REGEX.test(actionText);
}

export function isExteriorOpenRigAction(slugline: string, actionText: string): boolean {
  return EXTERIOR_OPEN_RIG_ACTION_REGEX.test(`${slugline} ${actionText}`);
}

/**
 * Deterministic 4-Bucket Vehicle & Prop Classifier (`0` AI calls):
 * - Bucket A (`hero_vehicle`): Corvette, Cutlass, Impala, Jaguar, Bus, Subway, Airliner
 * - Bucket B (`baked_on_character`): watches, gold chains, rings, glasses, headphones, shoes (`0` extra slots)
 * - Bucket C (`baked_on_location`): wall portraits, crucifixes, lamps, beds, boomboxes, desks, TVs, mirrors (`0` extra slots when characters are in frame)
 * - Bucket D (`handheld_prop`): loose handheld objects manipulated by actors (charcoal, dipstick, suitcase, Snoopy, rosary case, coffee mug, proxy cards, orchids, letters)
 */
export function classifyPropRoutingBucket(params: {
  handle: string;
  label: string;
  visualDescriptor?: string;
  hasCharactersInFrame: boolean;
}): PropRoutingBucket {
  if (isHeroVehicleSubject(params.handle, params.label, params.visualDescriptor)) {
    return 'hero_vehicle';
  }
  const hay = `${params.handle} ${params.label}`;
  if (params.hasCharactersInFrame && BAKED_WEARABLE_PROP_REGEX.test(hay)) {
    return 'baked_on_character';
  }
  if (params.hasCharactersInFrame && BAKED_LOCATION_PROP_REGEX.test(hay)) {
    return 'baked_on_location';
  }
  return 'handheld_prop';
}

/**
 * Scans shot action text for inline mentions of Bucket B wearables and Bucket C fixed room props
 * so the Right Selected-Shot Inspector can display calm `Included on Character Plate` / `Included on Room Plate` notes.
 */
export function detectSuppressedInlinePropsInAction(params: {
  actionText: string;
  hasCharactersInFrame: boolean;
}): {
  wearables: string[];
  roomProps: string[];
} {
  if (!params.hasCharactersInFrame) {
    return { wearables: [], roomProps: [] };
  }
  const wearables = new Set<string>();
  const roomProps = new Set<string>();
  const text = params.actionText;

  const wearableChecks: ReadonlyArray<[RegExp, string]> = [
    [/\b(?:birthday\s+watch|scratched\s+watch|wristwatch|gold\s+watch|watch)\b/i, 'Wristwatch'],
    [/\b(?:gold\s+chain|chain\s+necklace|crucifix\s+chain|necklace)\b/i, 'Neck chain'],
    [/\b(?:gold\s+ring|signet\s+ring|wedding\s+ring)\b/i, 'Ring'],
    [/\b(?:sunglasses|aviator\s+shades|eyeglasses|glasses)\b/i, 'Eyewear'],
    [/\b(?:headphones|walkman\s+headset|headset)\b/i, 'Headset'],
  ];
  for (const [rx, label] of wearableChecks) {
    if (rx.test(text)) wearables.add(label);
  }

  const roomChecks: ReadonlyArray<[RegExp, string]> = [
    [/\b(?:family\s+portrait|framed\s+portrait|wall\s+portrait)\b/i, 'Wall portrait'],
    [/\b(?:wall\s+crucifix|wooden\s+crucifix)\b/i, 'Wall crucifix'],
    [/\b(?:boombox|stereo\s+console)\b/i, 'Room boombox'],
    [/\b(?:television|tv\s+set|crt\s+tv)\b/i, 'Room television'],
    [/\b(?:bathroom\s+mirror|vanity\s+mirror|porcelain\s+sink)\b/i, 'Mirror & sink'],
    [/\b(?:bedside\s+lamp|desk\s+lamp|table\s+lamp)\b/i, 'Room lamp'],
  ];
  for (const [rx, label] of roomChecks) {
    if (rx.test(text)) roomProps.add(label);
  }

  return {
    wearables: Array.from(wearables),
    roomProps: Array.from(roomProps),
  };
}

/**
 * Converts internal lowercase slug IDs like `fh-freddie-desk-window-01` into clean
 * title-cased plain English (`Flores House — Freddie Desk Window`) while leaving
 * already human labels untouched.
 */
export function prettifySlugLabelIfNeeded(rawLabel: string): string {
  const trimmed = rawLabel.trim();
  if (!trimmed) return '';
  const canonicalPropMatch = /^Canonical Prop Sheet\s*\(([^)]+)\)$/i.exec(trimmed);
  const candidate = canonicalPropMatch ? canonicalPropMatch[1].trim() : trimmed;
  if (!candidate.includes(' ') && /^[a-z0-9]+(?:[-_][a-z0-9]+)+$/i.test(candidate)) {
    const cleanedSlug = candidate
      .replace(/^fh[-_]/i, 'flores_house_')
      .replace(/^prop[-_]/i, '')
      .replace(/[-_]0?[1-9][a-z]?$/i, '');
    const title = toTitleWords(cleanedSlug);
    return title.replace(/^Flores House\s+/i, 'Flores House — ');
  }
  return trimmed;
}

/**
 * Formats a clean, plain-English human plate identifier for Shot Cards and Inspector slots
 * with ZERO folder paths and ZERO `.png` filenames.
 */
export function formatPlainHumanPlateBadge(params: {
  handle: `@${string}`;
  label: string;
  slotRole:
    | 'location_master'
    | 'character_primary_master'
    | 'character_secondary_master'
    | 'vehicle_or_prop_master';
  lightingClock: LightingClock | 'OUTFIT';
  isVehicle: boolean;
  isInsideCabin?: boolean;
  isPropsGroup?: boolean;
}): {
  humanDisplayBadge: string;
  plateNumber?: string;
  shortSubjectLabel: string;
  shortLookOrRoleLabel?: string;
} {
  const rawLabel = prettifySlugLabelIfNeeded(
    params.label
      .replace(/\.[A-Za-z0-9]{3,4}$/, '')
      .replace(/public\/references\/[^\s)]+/gi, '')
      .trim(),
  );

  if (
    params.slotRole === 'character_primary_master' ||
    params.slotRole === 'character_secondary_master'
  ) {
    // Extract Look/Plate number from label ("Look 01") or handle ("@Freddie_July_01")
    const lookMatch =
      /\b(?:look|plate)\s*#?0?(\d{1,2}[a-z]?)\b/i.exec(rawLabel) ??
      /_0?(\d{1,2}[a-z]?)$/i.exec(params.handle);
    const plateNumber = lookMatch
      ? `#${lookMatch[1].replace(/[a-z]/i, '').padStart(2, '0')}${lookMatch[1].replace(/^\d+/, '').toLowerCase()}`
      : undefined;

    // Extract clean character name & parenthetical wardrobe summary
    const dashParts = rawLabel.split(/\s+[—–-]\s+/);
    const subjectBeforeParen = (dashParts[0] ?? '').replace(/\s*\([^)]*\)\s*/g, '').trim();
    const subjectRaw =
      subjectBeforeParen ||
      toTitleWords(params.handle.replace(/^@/, '').split('_')[0] || 'Character');
    const parenMatch = /\(([^)]+)\)/.exec(rawLabel);
    let shortLook = parenMatch
      ? parenMatch[1]
          .replace(/\b(?:look|plate)\s*#?0?\d+[a-z]?\b\s*,?\s*/gi, '')
          .replace(/,\s*bare\s+wrist/i, '')
          .replace(/\b19\d\d\b/g, '')
          .replace(/^\s*,\s*|\s*,\s*$/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      : dashParts.slice(1).join(' ').replace(/\bLook\s*\d+[a-z]?\b/i, '').trim();

    if (shortLook.length > 28) {
      shortLook = `${shortLook.slice(0, 27).trimEnd()}…`;
    }

    const prefix = plateNumber ? `Plate ${plateNumber}` : 'Character Plate';
    const humanDisplayBadge = shortLook
      ? `${prefix} · ${subjectRaw} (${shortLook})`
      : `${prefix} · ${subjectRaw}`;

    return {
      humanDisplayBadge,
      plateNumber,
      shortSubjectLabel: subjectRaw,
      shortLookOrRoleLabel: shortLook || undefined,
    };
  }

  const clockLabel =
    params.lightingClock === 'NIGHT'
      ? 'Night Master'
      : params.lightingClock === 'DUSK'
        ? 'Dusk Master'
        : 'Day Master';

  const cleanSubject = prettifySlugLabelIfNeeded(
    rawLabel
      .replace(/\s*\((?:Primary\s+Cutaway|Lighting\s+Variant|Chair-Free\s+POV|Character-Free)[^)]*\)/gi, '')
      .replace(/\s+—\s+(?:North|East|South|West|360|Cutaway|Plate).*$/i, '')
      .trim(),
  );
  const compactSubject =
    cleanSubject.length > 34 ? `${cleanSubject.slice(0, 33).trimEnd()}…` : cleanSubject;

  if (params.isPropsGroup) {
    return {
      humanDisplayBadge: `Props Master · ${compactSubject}`,
      shortSubjectLabel: compactSubject,
      shortLookOrRoleLabel: '3×2 Handheld Props',
    };
  }

  if (params.isVehicle && params.isInsideCabin) {
    return {
      humanDisplayBadge: `${clockLabel} · ${compactSubject} (Cabin)`,
      shortSubjectLabel: compactSubject,
      shortLookOrRoleLabel: 'Cabin',
    };
  }

  return {
    humanDisplayBadge: `${clockLabel} · ${compactSubject}`,
    shortSubjectLabel: compactSubject,
  };
}

/**
 * Builds the canonical `<Location_Or_Scene>_Sc<NNN>_Props_Master.png` filename for Bucket D
 * 3x2 Handheld Prop Group Masters.
 */
export function buildHandheldPropsMasterFilename(params: {
  sceneNumber?: number;
  locationHandleOrSlug: string;
  propHandle: `@${string}`;
}): string {
  const locStem = params.locationHandleOrSlug
    .replace(/^@+/, '')
    .replace(/^Scene_/i, '')
    .replace(/_(?:Day|Dusk|Night)?_?0?[1-9][a-z]?$/i, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const fallbackStem = params.propHandle
    .replace(/^@+/, '')
    .replace(/^Prop_/i, '')
    .replace(/_0?[1-9][a-z]?$/i, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const base = locStem || fallbackStem || 'Scene';
  const scTag =
    typeof params.sceneNumber === 'number' && params.sceneNumber >= 1
      ? `_Sc${String(params.sceneNumber).padStart(3, '0')}`
      : '';
  return `${base}${scTag}_Props_Master.png`;
}

/**
 * Builds the Bucket A `INT. VEHICLE` window-compositing instruction so Google Flow samples
 * the vehicle cabin from Slot 1 while replacing the neutral `#FAF5E8` studio backdrop outside
 * the windshield and side glass with the active exterior street/scenery and lighting clock.
 */
export function buildVehicleCabinWindowCompositingCue(params: {
  slugline: string;
  exteriorLocationLabel?: string | null;
  lightingClock: LightingClock;
}): string {
  const clockPhrase =
    params.lightingClock === 'NIGHT'
      ? 'nighttime street and practical headlamp scenery'
      : params.lightingClock === 'DUSK'
        ? 'warm dusk horizon and street scenery'
        : 'natural daylight street and exterior scenery';

  const cleanExt = params.exteriorLocationLabel
    ?.replace(/\s*\([^)]*\)/g, '')
    .replace(/\b(?:cabin|interior)\b/gi, '')
    .trim();

  const exteriorDesc =
    cleanExt && !HERO_VEHICLE_REGEX.test(cleanExt)
      ? `${cleanExt} (${clockPhrase})`
      : clockPhrase;

  return `Sample interior cabin from Vehicle Master; replace neutral #FAF5E8 backdrop outside windshield and side glass with ${exteriorDesc}.`;
}

/**
 * Finds the best user-linked plate from `project.linkedPlatesById` for a given scene, handle,
 * asset type, and lighting clock (`0` AI calls).
 */
export function findBestLinkedPlateForSlot(params: {
  linkedPlatesById?: Record<string, LinkedReferencePlateRecord>;
  sceneNumber?: number;
  handle: `@${string}`;
  expectedAssetTypes: readonly LinkedPlateAssetType[];
  lightingClock: LightingClock | 'OUTFIT';
}): LinkedReferencePlateRecord | null {
  if (!params.linkedPlatesById) return null;
  const plates = Object.values(params.linkedPlatesById);
  if (plates.length === 0) return null;

  let best: LinkedReferencePlateRecord | null = null;
  let bestScore = 0;
  const normTargetHandle = normalizeTokenKey(params.handle);

  for (const plate of plates) {
    let score = 0;
    if (plate.matchedHandle === params.handle) {
      score += 100;
    } else if (plate.matchedHandle && normalizeTokenKey(plate.matchedHandle) === normTargetHandle) {
      score += 90;
    }
    if (params.expectedAssetTypes.includes(plate.assetType)) {
      score += 20;
    }
    if (
      typeof params.sceneNumber === 'number' &&
      plate.sceneNumbers.includes(params.sceneNumber)
    ) {
      score += 35;
    }
    if (plate.lightingClock === params.lightingClock) {
      score += 25;
    } else if (
      params.lightingClock === 'DUSK' &&
      plate.lightingClock === 'DAY'
    ) {
      score += 12;
    }
    if (score > bestScore && score >= 90) {
      bestScore = score;
      best = plate;
    }
  }

  return best;
}

/**
 * Converts a `LinkedReferencePlateRecord` into a persistent `ManualSlotPlateLink`.
 */
export function linkedPlateToManualSlotLink(
  plate: LinkedReferencePlateRecord,
  fallbackHandle?: `@${string}`,
): ManualSlotPlateLink {
  const safeStem = plate.subjectName.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Plate';
  const handle: `@${string}` =
    plate.matchedHandle ??
    fallbackHandle ??
    (`@${safeStem}${plate.plateNumber ? `_${plate.plateNumber.replace('#', '')}` : ''}` as `@${string}`);

  return {
    plateId: plate.plateId,
    assetId: plate.assetId,
    handle,
    label: plate.shortLookLabel
      ? `${plate.subjectName} (${plate.shortLookLabel})`
      : plate.subjectName,
    humanDisplayBadge: plate.humanBadgeLabel,
    masterFilename: plate.filename,
    fullFileName: plate.filename,
    thumbnailDataUrl: plate.thumbnailDataUrl,
    lightingClock: plate.lightingClock,
    isVehicleOrCabinSubject: plate.assetType === 'vehicle',
  };
}

/**
 * Formats a clean, readable display string for unlinked or needed plates without
 * ellipsis or token truncation.
 */
export function formatUnlinkedPlateDisplay(
  handle: `@${string}`,
  expectedFilename: string,
): string {
  return `Unlinked / Needed: ${handle} (${expectedFilename})`;
}

/**
 * Structured record for a reference plate required in a scene.
 */
export interface SceneRequiredPlateItem {
  handle: `@${string}`;
  label: string;
  assetType: LinkedPlateAssetType;
  fullFileName: string;
  isLinked: boolean;
  thumbnailDataUrl?: string;
  linkedRecord?: LinkedReferencePlateRecord;
}

/**
 * Pure domain helper that collects and deduplicates all unique plate references required
 * across all shots in a scene (0 AI calls):
 * - Ordered deterministically: Location / Cabin -> Characters -> Vehicles & Pets -> Hero & Portrait Props
 * - Excludes archival portrait reference plates from live actor slots
 * - Preserves untruncated full filenames on all items
 */
export function collectSceneRequiredPlates(
  scenePkg: Pick<CompiledSceneFlowPackage, 'sceneNumber' | 'slugline'> & {
    shots: readonly {
      shotId: string;
      flowReferenceSlots: readonly BoundFlowReferenceSlot[];
      stagingGuide?: { deferredHandheldProp?: DeferredHandheldPropCue | null };
    }[];
    roadmap?: {
      primarySceneIngredient?: { handle: `@${string}`; label: string };
      characterIngredients?: readonly { handle: `@${string}`; label: string }[];
      propIngredients?: readonly { handle: `@${string}`; label: string; visualDescriptor?: string }[];
    };
  },
  linkedPlatesById?: Record<string, LinkedReferencePlateRecord>,
): SceneRequiredPlateItem[] {
  const plateMap = new Map<string, SceneRequiredPlateItem>();

  const categorizeAsset = (
    handle: string,
    label: string,
    isVehOrCabin: boolean,
    isPropGroup: boolean,
    slotRole?: string,
  ): LinkedPlateAssetType => {
    if (ARCHIVAL_PORTRAIT_REF_REGEX.test(`${handle} ${label}`)) {
      return 'props';
    }
    if (isVehOrCabin || isHeroVehicleSubject(handle, label)) {
      return 'vehicle';
    }
    if (PET_SUBJECT_REGEX.test(`${handle} ${label}`)) {
      return 'pet';
    }
    if (isPropGroup || slotRole === 'vehicle_or_prop_master' || /prop/i.test(handle)) {
      return 'props';
    }
    if (
      slotRole === 'location_master' ||
      /^(?:@Scene_|@Room_|@Loc_)/i.test(handle) ||
      LOCATION_SUBJECT_REGEX.test(`${handle} ${label}`)
    ) {
      return 'location';
    }
    return 'character';
  };

  const findBestLinked = (
    handle: `@${string}`,
    assetType: LinkedPlateAssetType,
    clock: LightingClock | 'OUTFIT',
  ) => {
    return findBestLinkedPlateForSlot({
      linkedPlatesById,
      sceneNumber: scenePkg.sceneNumber,
      handle,
      expectedAssetTypes: [assetType],
      lightingClock: clock,
    });
  };

  // 1. Gather all slot references from all shots in the scene
  for (const shot of scenePkg.shots) {
    for (const slot of shot.flowReferenceSlots) {
      const isArchival = ARCHIVAL_PORTRAIT_REF_REGEX.test(
        `${slot.handle} ${slot.label} ${slot.masterFilename}`,
      );
      let assetType = categorizeAsset(
        slot.handle,
        slot.label,
        slot.isVehicleOrCabinSubject,
        Boolean(slot.routingBucket === 'handheld_prop'),
        slot.slotRole,
      );
      if (isArchival) {
        assetType = 'props';
      }

      const linked =
        (slot.linkedPlateId ? linkedPlatesById?.[slot.linkedPlateId] : null) ??
        findBestLinked(slot.handle, assetType, slot.lightingClock);

      const isLinked = Boolean(linked || slot.isLinkedFile);
      const fullFileName = linked?.filename ?? slot.fullFileName ?? slot.masterFilename;
      const thumbnailDataUrl = linked?.thumbnailDataUrl ?? slot.thumbnailDataUrl;

      if (!plateMap.has(slot.handle) || (!plateMap.get(slot.handle)!.isLinked && isLinked)) {
        plateMap.set(slot.handle, {
          handle: slot.handle,
          label: slot.humanDisplayBadge || slot.label,
          assetType,
          fullFileName,
          isLinked,
          thumbnailDataUrl,
          linkedRecord: linked ?? undefined,
        });
      }
    }

    // Check deferred prop
    if (shot.stagingGuide?.deferredHandheldProp) {
      const def = shot.stagingGuide.deferredHandheldProp;
      if (!plateMap.has(def.handle)) {
        const linked = findBestLinked(def.handle, 'props', 'OUTFIT');
        plateMap.set(def.handle, {
          handle: def.handle,
          label: `Props Master · ${def.label}`,
          assetType: 'props',
          fullFileName: linked?.filename ?? def.propsMasterFilename,
          isLinked: Boolean(linked),
          thumbnailDataUrl: linked?.thumbnailDataUrl,
          linkedRecord: linked ?? undefined,
        });
      }
    }
  }

  // 2. Also check roadmap primary scene ingredient and characters
  if (scenePkg.roadmap) {
    if (scenePkg.roadmap.primarySceneIngredient) {
      const prim = scenePkg.roadmap.primarySceneIngredient;
      const isVeh = isHeroVehicleSubject(prim.handle, prim.label);
      const assetType: LinkedPlateAssetType = isVeh ? 'vehicle' : 'location';
      if (!plateMap.has(prim.handle)) {
        const linked = findBestLinked(prim.handle, assetType, 'DAY');
        plateMap.set(prim.handle, {
          handle: prim.handle,
          label: prim.label,
          assetType,
          fullFileName: linked?.filename ?? `${prim.handle.replace(/^@/, '')}_Master.png`,
          isLinked: Boolean(linked),
          thumbnailDataUrl: linked?.thumbnailDataUrl,
          linkedRecord: linked ?? undefined,
        });
      }
    }

    if (scenePkg.roadmap.characterIngredients) {
      for (const char of scenePkg.roadmap.characterIngredients) {
        const isPet = PET_SUBJECT_REGEX.test(`${char.handle} ${char.label}`);
        const assetType: LinkedPlateAssetType = isPet ? 'pet' : 'character';
        if (!plateMap.has(char.handle)) {
          const linked = findBestLinked(char.handle, assetType, 'OUTFIT');
          plateMap.set(char.handle, {
            handle: char.handle,
            label: char.label,
            assetType,
            fullFileName: linked?.filename ?? `${char.handle.replace(/^@/, '')}_Master.png`,
            isLinked: Boolean(linked),
            thumbnailDataUrl: linked?.thumbnailDataUrl,
            linkedRecord: linked ?? undefined,
          });
        }
      }
    }

    if (scenePkg.roadmap.propIngredients) {
      for (const prop of scenePkg.roadmap.propIngredients) {
        const isVeh = isHeroVehicleSubject(prop.handle, prop.label, prop.visualDescriptor);
        const isPet = !isVeh && PET_SUBJECT_REGEX.test(`${prop.handle} ${prop.label}`);
        const assetType: LinkedPlateAssetType = isVeh ? 'vehicle' : isPet ? 'pet' : 'props';
        if (!plateMap.has(prop.handle)) {
          const linked = findBestLinked(prop.handle, assetType, 'OUTFIT');
          plateMap.set(prop.handle, {
            handle: prop.handle,
            label: prop.label,
            assetType,
            fullFileName: linked?.filename ?? `${prop.handle.replace(/^@/, '')}_Master.png`,
            isLinked: Boolean(linked),
            thumbnailDataUrl: linked?.thumbnailDataUrl,
            linkedRecord: linked ?? undefined,
          });
        }
      }
    }
  }

  // Group & Order:
  // 1. Location / Cabin Master ('location')
  // 2. Characters ('character')
  // 3. Vehicles & Pets ('vehicle', 'pet')
  // 4. Hero & Portrait Props ('props')
  const rank = (type: LinkedPlateAssetType): number => {
    switch (type) {
      case 'location':
        return 1;
      case 'character':
        return 2;
      case 'vehicle':
      case 'pet':
        return 3;
      case 'props':
        return 4;
      default:
        return 5;
    }
  };

  return Array.from(plateMap.values()).sort((a, b) => {
    const rA = rank(a.assetType);
    const rB = rank(b.assetType);
    if (rA !== rB) return rA - rB;
    return a.handle.localeCompare(b.handle);
  });
}

const POSSESSIVE_NON_BODY_REGEX =
  /\b[a-z]+(?:'s|’s)\s+(?!(?:forehead|chin|cheek|cheeks|shoulder|shoulders|arm|arms|hand|hands|wrist|wrists|sleeve|sleeves|collar|back|chest|face|lap|hair|neck|elbow|knee|fingers|palm|thumb)\b)[a-z]+\b/gi;

const OFFSCREEN_ADDRESS_OR_REFERENCE_REGEX =
  /\b(?:calls?|calling|shouts?|shouting|yells?|yelling|holler(?:s|ing)?|waits?|waiting|listens?|listening|writes?|writing|asks?|asking|thinks?|thinking|remembers?|remembering)\s+(?:down\s+the\s+hall\s+|back\s+|out\s+|up\s+|over\s+)?(?:to|for|about|of)\s+[a-z]+\b/gi;

const PORTRAIT_OR_MEMORY_OF_REGEX =
  /\b(?:portrait|photo|photograph|picture|memory|voice|letter|note)\s+(?:of|from|to)\s+[a-z]+(?:\s+[a-z]+)?\b/gi;

const GENERIC_HONORIFIC_TOKENS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'aunt',
  'uncle',
  'mama',
  'papa',
  'abuelo',
  'abuela',
  'sister',
  'brother',
  'father',
  'mother',
  'detective',
  'officer',
  'doctor',
  'nurse',
  'the',
]);

function escapeWholeWordRegex(token: string): string {
  return token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const WHOLE_WORD_REGEX_CACHE = new Map<string, RegExp>();

function hasWholeWordMatch(text: string, token: string): boolean {
  if (!token || token.length < 3) return false;
  let re = WHOLE_WORD_REGEX_CACHE.get(token);
  if (!re) {
    re = new RegExp(`\\b${escapeWholeWordRegex(token)}\\b`, 'i');
    WHOLE_WORD_REGEX_CACHE.set(token, re);
  }
  return re.test(text);
}

/**
 * Strips non-body possessives ("Freddie's Bedroom", "Freddie's kneaded eraser",
 * "Lorene's answer", "Mama's doorway"), framed photo/letter mentions ("portrait of Abuelo Wilfredo"),
 * and offscreen address cues ("calls back to Mama", "waiting for Lorene") so offscreen people
 * or owned props do not falsely trigger co-present physical character detection.
 */
export function stripPossessiveLocationAndPropMentions(text: string): string {
  return text
    .replace(POSSESSIVE_NON_BODY_REGEX, ' ')
    .replace(OFFSCREEN_ADDRESS_OR_REFERENCE_REGEX, ' ')
    .replace(PORTRAIT_OR_MEMORY_OF_REGEX, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects co-present onscreen characters explicitly staged in a shot's visual action text
 * (or distinct onscreen speaker list) so that both characters are bound to Flow reference slots
 * (e.g. Esperanza kneeling beside Lorene in SC001_SH15), while never false-triggering on
 * possessive room names ("Freddie's Bedroom") or offscreen people mentioned in dialogue.
 */
export function detectCoPresentCharactersInShot(params: {
  actionText: string;
  dialogueText?: string;
  characterIngredients: readonly { handle: `@${string}`; label: string; characterKey?: string }[];
  primaryCharacterHandle?: `@${string}` | null;
}): { handle: `@${string}`; label: string } | null {
  const cleanedAction = stripPossessiveLocationAndPropMentions(params.actionText || '').toLowerCase();
  const speakerHintText = (params.dialogueText ?? '').trim().toLowerCase();
  // Only inspect visual action text (+ short speaker-prefix hints if provided without full quoted lines)
  const searchPool = cleanedAction;
  if (!searchPool && !speakerHintText) {
    return null;
  }

  for (const cand of params.characterIngredients) {
    if (params.primaryCharacterHandle && cand.handle === params.primaryCharacterHandle) {
      continue;
    }

    const isPet =
      Boolean(cand.characterKey?.startsWith('flores_cat')) ||
      /^@flores_cat/i.test(cand.handle);
    if (isPet) {
      if (/\b(?:cat|calico|tabby|chico|feline)\b/i.test(searchPool)) {
        return { handle: cand.handle, label: cand.label };
      }
      continue;
    }

    const labelHead = cand.label.split(/[—(]/)[0]?.trim() ?? '';
    const labelTokens = labelHead
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 3 && !GENERIC_HONORIFIC_TOKENS.has(t));
    const handleStem = cand.handle.replace(/^@/, '').toLowerCase();
    const aliasGroup = findCanonicalCharacterGroup(`${labelHead} ${handleStem}`);

    const candidateTokens = new Set<string>();
    if (labelTokens[0]) candidateTokens.add(labelTokens[0]);
    if (labelTokens.length > 1 && labelTokens[1].length >= 4) {
      // Include distinctive surnames (e.g., Landesman, Schwartzberg, Matilda) when label starts with honorific
      const firstRaw = labelHead.toLowerCase().split(/[^a-z0-9]+/)[0] ?? '';
      if (GENERIC_HONORIFIC_TOKENS.has(firstRaw)) {
        candidateTokens.add(labelTokens[0]);
      }
    }
    if (aliasGroup && aliasGroup.length >= 3 && !GENERIC_HONORIFIC_TOKENS.has(aliasGroup)) {
      candidateTokens.add(aliasGroup);
    }

    let matches = false;
    for (const token of candidateTokens) {
      if (hasWholeWordMatch(searchPool, token)) {
        matches = true;
        break;
      }
      // Also match explicit speaker-list cues (e.g. multi-speaker onscreen shot)
      if (
        speakerHintText &&
        speakerHintText.length <= 64 &&
        !/[.!?]/.test(speakerHintText) &&
        hasWholeWordMatch(speakerHintText, token)
      ) {
        matches = true;
        break;
      }
    }
    if (matches) {
      return {
        handle: cand.handle,
        label: cand.label,
      };
    }
  }
  return null;
}

/**
 * Deterministically builds the `InsertDirectorShotParams` + pre-bound 3-slot manual links for
 * `[+ Insert 4s Close-Up Prop Cutaway]` when a 2+ character shot defers a Bucket D handheld prop.
 */
export function build4sPropCutawayInsertSpec(params: {
  deferredProp: DeferredHandheldPropCue;
  anchorCut?: TheatricalCutDescriptor | null;
  roadmap?: ChronologicalSceneRoadmap;
  locationSlot?: {
    handle: `@${string}`;
    label: string;
    humanDisplayBadge: string;
    masterFilename: string;
    lightingClock: LightingClock | 'OUTFIT';
  } | null;
}): {
  insertParams: InsertDirectorShotParams;
  slot3ManualLink: ManualSlotPlateLink;
} {
  const cleanPropName = params.deferredProp.label
    .replace(/\s*\([^)]*\)/g, '')
    .trim();
  const actorName =
    params.deferredProp.characterLabel?.split(/\s+[—–(-]/)[0]?.trim() || 'the character';

  const insertParams: InsertDirectorShotParams = {
    framingPreset: 'INSERT_85MM',
    characterHandle: params.deferredProp.characterHandle,
    propRefHint: params.deferredProp.handle,
    triggerId: 'STD_5_TABLE_RITUAL_SAY_DOG_SEE_DOG',
    shotPurpose: 'HANDHELD_PROP_CLOSEUP_CUTAWAY',
    title: `85mm Tactile Prop Cutaway — ${cleanPropName}`,
    actionText: `Tight tabletop and forearm detail as ${actorName}'s hands handle ${cleanPropName} with grounded tactile weight and sleeve/wrist continuity.`,
    speechMode: SpeechMode.NONE,
    editorialDurationSec: 4.0,
    trackRole: 'V2_CUTAWAY',
    roadmap: params.roadmap,
    editorialLens: params.anchorCut?.editorialLens,
    pacingMode: params.anchorCut?.scenePacingMode,
  };

  const slot3ManualLink: ManualSlotPlateLink = {
    handle: params.deferredProp.handle,
    label: params.deferredProp.label,
    humanDisplayBadge: `Props Master · ${cleanPropName}`,
    masterFilename: params.deferredProp.propsMasterFilename,
    fullFileName: params.deferredProp.propsMasterFilename,
    lightingClock: 'OUTFIT',
    isVehicleOrCabinSubject: false,
  };

  return {
    insertParams,
    slot3ManualLink,
  };
}

function extractCoreLocationStemFromSlugline(slugline: string): string {
  return slugline
    .replace(/^(?:INT\.\s*\/\s*EXT\.|EXT\.\s*\/\s*INT\.|I\/E\.|INT\.|EXT\.)\s*/i, '')
    .split(/\s+[—–-]\s+/)[0]!
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Pure helper applying or clearing a `ManualSlotPlateLink` across `'shot'`, `'scene'`,
 * or `'scene_onward'` (`[sceneNumber..End]`) without overwriting explicit per-shot overrides
 * on downstream shots.
 */
export function applyManualPlateLinkWithScope(params: {
  existingMap?: Record<string, ManualSlotPlateLink>;
  project: Pick<ProjectPack, 'scenes' | 'characterManifest'>;
  sceneNumber: number;
  shotId: string;
  slotNumber: 1 | 2 | 3;
  link: ManualSlotPlateLink | null;
  scope: PlateApplyScope;
}): Record<string, ManualSlotPlateLink> {
  const next: Record<string, ManualSlotPlateLink> = {
    ...(params.existingMap ?? {}),
  };
  const shotKey = `${params.shotId}::${params.slotNumber}`;
  const sceneKey = `SCENE_${params.sceneNumber}::${params.slotNumber}`;

  if (params.scope === 'shot') {
    if (params.link) {
      next[shotKey] = { ...params.link, appliedScope: 'shot' };
    } else {
      delete next[shotKey];
    }
    return next;
  }

  if (params.scope === 'scene') {
    if (params.link) {
      next[sceneKey] = { ...params.link, appliedScope: 'scene' };
      delete next[shotKey];
    } else {
      delete next[sceneKey];
      delete next[shotKey];
    }
    return next;
  }

  // 'scene_onward': propagate across scenes [sceneNumber..End] sharing location (slot 1) or cast/subject (slots 2/3)
  const originScene = params.project.scenes.find((s) => s.sceneNumber === params.sceneNumber);
  const originLocationStem = originScene
    ? extractCoreLocationStemFromSlugline(originScene.slugline)
    : '';
  const handleAliasGroup = params.link
    ? findCanonicalCharacterGroup(normalizeTokenKey(`${params.link.handle} ${params.link.label}`))
    : null;

  const matchingScenes = params.project.scenes.filter((sc) => {
    if (sc.sceneNumber < params.sceneNumber) return false;
    if (sc.sceneNumber === params.sceneNumber) return true;
    if (params.slotNumber === 1 && originLocationStem) {
      return extractCoreLocationStemFromSlugline(sc.slugline) === originLocationStem;
    }
    if (handleAliasGroup) {
      const charsJoined = sc.characterKeys.join(' ').toLowerCase();
      return charsJoined.includes(handleAliasGroup);
    }
    return true;
  });

  if (matchingScenes.length === 0) {
    if (params.link) {
      next[sceneKey] = { ...params.link, appliedScope: 'scene_onward' };
    } else {
      delete next[sceneKey];
    }
    return next;
  }

  for (const sc of matchingScenes) {
    const k = `SCENE_${sc.sceneNumber}::${params.slotNumber}`;
    if (params.link) {
      next[k] = { ...params.link, appliedScope: 'scene_onward' };
    } else {
      delete next[k];
    }
  }
  if (!params.link) {
    delete next[shotKey];
  }
  return next;
}

