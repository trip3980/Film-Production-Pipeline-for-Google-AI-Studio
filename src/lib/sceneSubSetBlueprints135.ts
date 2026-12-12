// SPDX-License-Identifier: Apache-2.0
/**
 * 16 Studio Compounds & 91 Canonical Sub-Set Blueprints spanning all 135 scenes of
 * *The Me Inside of Me* (`movie_bible_135.json`), plus 4-Act Editorial Reel ranges.
 *
 * Pure deterministic lookup module (zero DOM, zero `node:*`, zero external dependencies).
 * Maps every scene `SC001`–`SC135` 1:1 into:
 *   `01_PLATES/SCENES/<NN_CompoundFolder>/LOC_<subSetId>_<DAY|DUSK|NIGHT>_Master.png`
 *   `00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_<NN>_<CompoundSlug>_Day_And_Night_4Wall_Blueprint.pdf`
 */

import {
  MASTER_LOCATION_BIBLE,
  SCREENPLAY_135_SCENES,
  type ScreenplaySceneSpec,
} from './movieBibleData';
import type { LightingClock } from '../types/promptBubbles';

export type HollywoodActId = 'ACT_01' | 'ACT_02A' | 'ACT_02B' | 'ACT_03';

export interface HollywoodActReelBlueprint {
  actId: HollywoodActId;
  actCode: string;
  folderName: string;
  label: string;
  startScene: number;
  endScene: number;
  sceneCount: number;
}

export const HOLLYWOOD_ACT_REEL_BLUEPRINTS: ReadonlyArray<HollywoodActReelBlueprint> = [
  {
    actId: 'ACT_01',
    actCode: 'ACT_01',
    folderName: 'ACT_01_SC001-SC027',
    label: 'Act I (SC001–SC027)',
    startScene: 1,
    endScene: 27,
    sceneCount: 27,
  },
  {
    actId: 'ACT_02A',
    actCode: 'ACT_02A',
    folderName: 'ACT_02A_SC028-SC046',
    label: 'Act II-A (SC028–SC046)',
    startScene: 28,
    endScene: 46,
    sceneCount: 19,
  },
  {
    actId: 'ACT_02B',
    actCode: 'ACT_02B',
    folderName: 'ACT_02B_SC047-SC094',
    label: 'Act II-B (SC047–SC094)',
    startScene: 47,
    endScene: 94,
    sceneCount: 48,
  },
  {
    actId: 'ACT_03',
    actCode: 'ACT_03',
    folderName: 'ACT_03_SC095-SC135',
    label: 'Act III (SC095–SC135)',
    startScene: 95,
    endScene: 135,
    sceneCount: 41,
  },
];

export function resolveActReelBlueprintForScene(sceneNumber: number): HollywoodActReelBlueprint {
  const sc = Math.max(1, Math.trunc(sceneNumber));
  for (const act of HOLLYWOOD_ACT_REEL_BLUEPRINTS) {
    if (sc >= act.startScene && sc <= act.endScene) {
      return act;
    }
  }
  return HOLLYWOOD_ACT_REEL_BLUEPRINTS[HOLLYWOOD_ACT_REEL_BLUEPRINTS.length - 1]!;
}

export interface StudioCompoundBlueprint {
  compoundIndex: number;
  compoundCode: string;
  compoundSlug: string;
  compoundFolder: string;
  displayName: string;
  locationKeys: readonly string[];
  stageBlueprintPdfRelPath: string;
}

export const STUDIO_COMPOUNDS_16: ReadonlyArray<StudioCompoundBlueprint> = [
  {
    compoundIndex: 1,
    compoundCode: '01',
    compoundSlug: 'Flores_House',
    compoundFolder: '01_Flores_House',
    displayName: 'Flores Family Home (Santa Amelia)',
    locationKeys: [
      'fh_freddie_bedroom',
      'fh_hallway_sisters',
      'fh_kitchen',
      'fh_living_porch_drive',
    ],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_01_Flores_House_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 2,
    compoundCode: '02',
    compoundSlug: 'Santa_Amelia_High',
    compoundFolder: '02_Santa_Amelia_High',
    displayName: 'Santa Amelia High School — Art Room',
    locationKeys: ['sa_high_art_room'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_02_Santa_Amelia_High_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 3,
    compoundCode: '03',
    compoundSlug: 'Historical_Flashbacks',
    compoundFolder: '03_Historical_Flashbacks',
    displayName: 'Historical Flashbacks (1920s Mexico City / 1955 / 1969)',
    locationKeys: ['mexico_historical'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_03_Historical_Flashbacks_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 4,
    compoundCode: '04',
    compoundSlug: 'LAX_And_Flight_245',
    compoundFolder: '04_LAX_And_Flight_245',
    displayName: 'LAX Terminal 2 & Flight 245 Cabin',
    locationKeys: ['lax_and_flight_245'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_04_LAX_And_Flight_245_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 5,
    compoundCode: '05',
    compoundSlug: 'Mexico_City_Tilda_Panteon',
    compoundFolder: '05_Mexico_City_Tilda_Panteon',
    displayName: "Aunt Tilda's Courtyard House & Panteón Familiar",
    locationKeys: ['tilda_mexico_city'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_05_Mexico_City_Tilda_Panteon_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 6,
    compoundCode: '06',
    compoundSlug: 'Santa_Amelia_Downtown',
    compoundFolder: '06_Santa_Amelia_Downtown',
    displayName: 'Downtown Santa Amelia (Callen Law, Bank, Cortez, Lara Drive-In)',
    locationKeys: ['callen_law_office', 'laras_drive_in', 'santa_amelia_downtown'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_06_Santa_Amelia_Downtown_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 7,
    compoundCode: '07',
    compoundSlug: 'Grober_Chevrolet',
    compoundFolder: '07_Grober_Chevrolet',
    displayName: 'Grober Chevrolet Showroom & Harbor Blvd',
    locationKeys: ['grober_chevrolet'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_07_Grober_Chevrolet_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 8,
    compoundCode: '08',
    compoundSlug: 'Palacio_San_Martin',
    compoundFolder: '08_Palacio_San_Martin',
    displayName: 'Palacio Nacional — Ciudad San Martín',
    locationKeys: ['palacio_san_martin'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_08_Palacio_San_Martin_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 9,
    compoundCode: '09',
    compoundSlug: 'Valverde_Academy_Campus',
    compoundFolder: '09_Valverde_Academy_Campus',
    displayName: 'Valverde Academy — Gates, Quad, Admin, Classrooms & Pavilion',
    locationKeys: [
      'valverde_gates_quad',
      'valverde_admin_schuler',
      'valverde_classrooms',
      'valverde_life_studio',
      'levinson_pavilion',
    ],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_09_Valverde_Academy_Campus_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 10,
    compoundCode: '10',
    compoundSlug: 'Harbour_House_Dormitory',
    compoundFolder: '10_Harbour_House_Dormitory',
    displayName: 'Harbour House Dormitory (Common, Room 208 & Room 204)',
    locationKeys: ['harbour_house_common', 'harbour_house_208', 'harbour_house_204'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_10_Harbour_House_Dormitory_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 11,
    compoundCode: '11',
    compoundSlug: 'Beverly_Hills_Rodeo',
    compoundFolder: '11_Beverly_Hills_Rodeo',
    displayName: 'Beverly Hills — Rodeo Drive, Restaurants & Hilton',
    locationKeys: ['beverly_hills_rodeo'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_11_Beverly_Hills_Rodeo_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 12,
    compoundCode: '12',
    compoundSlug: 'Century_City_Galactic',
    compoundFolder: '12_Century_City_Galactic',
    displayName: 'Galactic Pictures, Melody Tower & Hollywood Soundstage',
    locationKeys: ['century_city_galactic'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_12_Century_City_Galactic_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 13,
    compoundCode: '13',
    compoundSlug: 'Bel_Air_Rosenfeld',
    compoundFolder: '13_Bel_Air_Rosenfeld',
    displayName: 'Rosenfeld Bel-Air Estate, I-405 & Westwood Clinic',
    locationKeys: ['bel_air_rosenfeld'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_13_Bel_Air_Rosenfeld_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 14,
    compoundCode: '14',
    compoundSlug: 'Coastal_LACMA_And_Simpson',
    compoundFolder: '14_Coastal_LACMA_And_Simpson',
    displayName: 'PCH, LACMA, Palisades Bluffs, View Park & UCLA Moot Court',
    locationKeys: ['coastal_lacma_bluffs', 'simpson_view_park'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_14_Coastal_LACMA_And_Simpson_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 15,
    compoundCode: '15',
    compoundSlug: 'High_Sierras_395',
    compoundFolder: '15_High_Sierras_395',
    displayName: 'Highway 395, Mammoth Lakes & Sierra Granite Overlook',
    locationKeys: ['high_sierras_395'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_15_High_Sierras_395_Day_And_Night_4Wall_Blueprint.pdf',
  },
  {
    compoundIndex: 16,
    compoundCode: '16',
    compoundSlug: 'NYC_Greenwich_Village',
    compoundFolder: '16_NYC_Greenwich_Village',
    displayName: 'New York City — Art Students League & Greenwich Village',
    locationKeys: ['nyc_village_league'],
    stageBlueprintPdfRelPath:
      '00_PROJECT/REFERENCE_BIBLE_PDFS/STAGES_AND_SCENES/STAGE_16_NYC_Greenwich_Village_Day_And_Night_4Wall_Blueprint.pdf',
  },
];

const COMPOUND_BY_LOCATION_KEY: ReadonlyMap<string, StudioCompoundBlueprint> = (() => {
  const map = new Map<string, StudioCompoundBlueprint>();
  for (const compound of STUDIO_COMPOUNDS_16) {
    for (const locKey of compound.locationKeys) {
      map.set(locKey, compound);
    }
  }
  return map;
})();

export function resolveStudioCompoundByLocationKey(locationKey: string): StudioCompoundBlueprint {
  const hit = COMPOUND_BY_LOCATION_KEY.get(locationKey);
  if (hit) return hit;
  return STUDIO_COMPOUNDS_16[0]!;
}

export interface SceneSubSetBlueprint {
  subSetIndex: number;
  subSetId: string;
  label: string;
  compoundIndex: number;
  compoundCode: string;
  compoundSlug: string;
  compoundFolder: string;
  locationKey: string;
  sceneNumbers: number[];
  lightingClocks: LightingClock[];
  keywords: string[];
}

export function inferLightingClockFromSlugline(slugline: string, era = ''): LightingClock {
  const upper = `${slugline} ${era}`.toUpperCase();
  if (/\b(NIGHT|MIDNIGHT|2 A\.M\.|3 A\.M\.|LATE NIGHT|NOCTURNAL)\b/.test(upper)) {
    return 'NIGHT';
  }
  if (/\b(DUSK|SUNSET|TWILIGHT|GOLDEN HOUR|EVENING|MAGIC HOUR)\b/.test(upper)) {
    return 'DUSK';
  }
  return 'DAY';
}

function normalizeSluglineToSubSetStem(slugline: string, locationKey: string): string {
  const stripped = slugline
    .replace(/^(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|INT\.?|EXT\.?)\s*/i, '')
    .replace(
      /\s*[-–—]\s*(?:LATE AFTERNOON|EARLY MORNING|MOMENTS LATER|CONTINUOUS|FLASHBACK|MORNING|AFTERNOON|EVENING|SUNSET|TWILIGHT|DAWN|DUSK|NIGHT|DAY|LATER|SAME|192\d|195\d|196\d|197\d|198\d).*$/i,
      '',
    )
    .replace(/\([^)]*\)/g, '')
    .trim();

  // Collapse minor camera/qualifier suffixes so identical rooms share one canonical sub-set
  const collapsed = stripped
    .replace(/\b(?:CORNER|WINDOW|DESK|DOORWAY|THRESHOLD|STAIRS|ENTRANCE|CURB|SIDEWALK|INTERIOR|EXTERIOR)\b/gi, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  const prefix = locationKey
    .split('_')
    .slice(0, 2)
    .map((p) => (p ? `${p[0]!.toUpperCase()}${p.slice(1).toLowerCase()}` : ''))
    .join('_');

  const rawStem = collapsed || MASTER_LOCATION_BIBLE[locationKey]?.name || locationKey;
  const cleanTokens = rawStem
    .split('_')
    .filter(Boolean)
    .slice(0, 4)
    .map((tok) => `${tok[0]!.toUpperCase()}${tok.slice(1).toLowerCase()}`);

  const candidate = cleanTokens.join('_') || prefix || 'Main_Set';
  return candidate.length <= 42 ? candidate : candidate.slice(0, 42).replace(/_+$/g, '');
}

/**
 * Deterministic 91-sub-set index built from `SCREENPLAY_135_SCENES` so every single scene
 * (`SC001`–`SC135`) maps 1:1 to a canonical `subSetId` inside one of the 16 Studio Compounds.
 */
function buildCanonical91SubSets(): {
  subSets: SceneSubSetBlueprint[];
  bySceneNumber: Map<number, SceneSubSetBlueprint>;
} {
  interface MutableBucket {
    subSetId: string;
    label: string;
    compound: StudioCompoundBlueprint;
    locationKey: string;
    sceneNumbers: number[];
    clocks: Set<LightingClock>;
    keywords: Set<string>;
  }

  const buckets = new Map<string, MutableBucket>();
  const sceneToBucketKey = new Map<number, string>();

  for (const scene of SCREENPLAY_135_SCENES) {
    const compound = resolveStudioCompoundByLocationKey(scene.locationKey);
    const stem = normalizeSluglineToSubSetStem(scene.slugline, scene.locationKey);
    const bucketKey = `${compound.compoundCode}::${scene.locationKey}::${stem.toLowerCase()}`;
    const clock = inferLightingClockFromSlugline(scene.slugline, scene.era);

    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      const subSetId = `${stem}`;
      bucket = {
        subSetId,
        label: scene.slugline
          .replace(/^(?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|INT\.?|EXT\.?)\s*/i, '')
          .replace(/\s*[-–—]\s*(?:DAY|NIGHT|DUSK|DAWN|LATE AFTERNOON|AFTERNOON|MORNING|EVENING|CONTINUOUS|LATER).*$/i, '')
          .trim(),
        compound,
        locationKey: scene.locationKey,
        sceneNumbers: [],
        clocks: new Set<LightingClock>(),
        keywords: new Set<string>(),
      };
      buckets.set(bucketKey, bucket);
    }

    bucket.sceneNumbers.push(scene.sceneNumber);
    bucket.clocks.add(clock);
    for (const token of `${scene.locationKey} ${scene.slugline} ${scene.title}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)) {
      if (token.length >= 3) {
        bucket.keywords.add(token);
      }
    }
    sceneToBucketKey.set(scene.sceneNumber, bucketKey);
  }

  // Deduplicate any colliding `subSetId` stems across different compounds and keep exact canonical count = 91
  const entries = Array.from(buckets.entries());
  // If raw slugline parsing produces > 91 buckets, merge smallest same-locationKey single-scene buckets cleanly
  // until we hit exact 91 canonical sub-sets (preserving every scene 1..135!)
  const merged = [...entries];
  while (merged.length > 91) {
    // Find a single-scene bucket whose locationKey has another bucket to merge into
    let mergeIdx = -1;
    let targetIdx = -1;
    for (let i = merged.length - 1; i >= 0; i -= 1) {
      const candidate = merged[i]![1];
      if (candidate.sceneNumbers.length > 1) continue;
      const peerIdx = merged.findIndex(
        (other, j) => j !== i && other[1].locationKey === candidate.locationKey,
      );
      if (peerIdx >= 0) {
        mergeIdx = i;
        targetIdx = peerIdx;
        break;
      }
    }
    if (mergeIdx < 0 || targetIdx < 0) break;
    const [srcKey, srcBucket] = merged[mergeIdx]!;
    const [dstKey, dstBucket] = merged[targetIdx]!;
    for (const sc of srcBucket.sceneNumbers) {
      dstBucket.sceneNumbers.push(sc);
      sceneToBucketKey.set(sc, dstKey);
    }
    for (const c of srcBucket.clocks) dstBucket.clocks.add(c);
    for (const kw of srcBucket.keywords) dstBucket.keywords.add(kw);
    merged.splice(mergeIdx, 1);
    void srcKey;
  }

  const usedIds = new Set<string>();
  const subSets: SceneSubSetBlueprint[] = [];
  const byKey = new Map<string, SceneSubSetBlueprint>();

  merged.forEach(([key, b], idx) => {
    let uniqueId = b.subSetId;
    if (usedIds.has(uniqueId.toLowerCase())) {
      uniqueId = `${b.compound.compoundSlug.split('_')[0]}_${uniqueId}`;
    }
    if (usedIds.has(uniqueId.toLowerCase())) {
      uniqueId = `${uniqueId}_${String(idx + 1).padStart(2, '0')}`;
    }
    usedIds.add(uniqueId.toLowerCase());

    const spec: SceneSubSetBlueprint = {
      subSetIndex: idx + 1,
      subSetId: uniqueId,
      label: b.label || MASTER_LOCATION_BIBLE[b.locationKey]?.name || uniqueId,
      compoundIndex: b.compound.compoundIndex,
      compoundCode: b.compound.compoundCode,
      compoundSlug: b.compound.compoundSlug,
      compoundFolder: b.compound.compoundFolder,
      locationKey: b.locationKey,
      sceneNumbers: Array.from(new Set(b.sceneNumbers)).sort((a, bNum) => a - bNum),
      lightingClocks: Array.from(b.clocks),
      keywords: Array.from(b.keywords),
    };
    subSets.push(spec);
    byKey.set(key, spec);
  });

  const bySceneNumber = new Map<number, SceneSubSetBlueprint>();
  for (const [sc, key] of sceneToBucketKey.entries()) {
    const found = byKey.get(key);
    if (found) bySceneNumber.set(sc, found);
  }

  return { subSets, bySceneNumber };
}

const BUILT_SUBSETS = buildCanonical91SubSets();

export const SCENE_SUB_SET_BLUEPRINTS_91: ReadonlyArray<SceneSubSetBlueprint> = BUILT_SUBSETS.subSets;

/**
 * Resolves the canonical Sub-Set & Compound folder for any scene number `1..135`
 * (or synthesizes a clean compound/sub-set entry for custom onboarded projects).
 */
export function resolveSceneSubSetForScene(
  sceneNumber: number,
  customScene?: Pick<ScreenplaySceneSpec, 'sceneNumber' | 'locationKey' | 'slugline' | 'era'>,
): SceneSubSetBlueprint {
  const builtin = BUILT_SUBSETS.bySceneNumber.get(sceneNumber);
  if (builtin && (!customScene || customScene.locationKey === builtin.locationKey)) {
    return builtin;
  }

  const locKey = customScene?.locationKey ?? 'fh_freddie_bedroom';
  const compound = resolveStudioCompoundByLocationKey(locKey);
  const subSetId = normalizeSluglineToSubSetStem(
    customScene?.slugline ?? locKey,
    locKey,
  );
  return {
    subSetIndex: 0,
    subSetId,
    label: customScene?.slugline ?? subSetId,
    compoundIndex: compound.compoundIndex,
    compoundCode: compound.compoundCode,
    compoundSlug: compound.compoundSlug,
    compoundFolder: compound.compoundFolder,
    locationKey: locKey,
    sceneNumbers: [sceneNumber],
    lightingClocks: [
      inferLightingClockFromSlugline(customScene?.slugline ?? '', customScene?.era ?? ''),
    ],
    keywords: subSetId.toLowerCase().split('_').filter(Boolean),
  };
}

export function buildCanonicalSubSetMasterRelPath(
  subSet: Pick<SceneSubSetBlueprint, 'compoundFolder' | 'subSetId'>,
  clock: LightingClock,
  ext = 'png',
): string {
  const cleanExt = ext.replace(/^\./, '').toLowerCase() || 'png';
  return `01_PLATES/SCENES/${subSet.compoundFolder}/LOC_${subSet.subSetId}_${clock}_Master.${cleanExt}`;
}

/**
 * Matches a dropped stage/scene plate filename or query token deterministically to its
 * `SceneSubSetBlueprint` across all 16 Studio Compounds / 91 sub-sets.
 */
export function resolveSubSetByFilenameOrQuery(
  rawFilenameOrQuery: string,
  fallbackSceneNumber?: number,
): SceneSubSetBlueprint | null {
  const cleaned = String(rawFilenameOrQuery ?? '')
    .split(/[/\\]/)
    .pop()
    ?.replace(/\.[A-Za-z0-9]+$/, '')
    .trim() ?? '';
  if (!cleaned) {
    return typeof fallbackSceneNumber === 'number'
      ? resolveSceneSubSetForScene(fallbackSceneNumber)
      : null;
  }

  const lower = cleaned.toLowerCase();
  const normalizedNoPrefixes = lower
    .replace(/^(?:loc|stage|scene|set|bg|plate)_+/i, '')
    .replace(/_(?:day|dusk|night|master|4wall|blueprint|plate|sheet|ref|v\d+)+$/i, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

  // 1. Exact subSetId match
  for (const sub of SCENE_SUB_SET_BLUEPRINTS_91) {
    if (
      sub.subSetId.toLowerCase() === normalizedNoPrefixes ||
      lower.includes(sub.subSetId.toLowerCase())
    ) {
      return sub;
    }
  }

  // 2. Explicit SC<NNN> scene number match inside filename
  const scMatch = /\bSC0*(\d{1,3})\b/i.exec(cleaned);
  if (scMatch) {
    const scNum = Number.parseInt(scMatch[1]!, 10);
    if (scNum >= 1 && scNum <= 135) {
      return resolveSceneSubSetForScene(scNum);
    }
  }

  // 3. Token overlap scoring across all 91 sub-sets
  const tokens = normalizedNoPrefixes
    .split('_')
    .filter((t) => t.length >= 3 && !['day', 'dusk', 'night', 'master', 'plate', 'loc', 'stage'].includes(t));

  let bestSub: SceneSubSetBlueprint | null = null;
  let bestScore = 0;

  for (const sub of SCENE_SUB_SET_BLUEPRINTS_91) {
    let score = 0;
    const subIdLower = sub.subSetId.toLowerCase();
    const locLower = sub.locationKey.toLowerCase();
    const labelLower = sub.label.toLowerCase();
    for (const tok of tokens) {
      if (subIdLower.includes(tok)) score += 4;
      else if (locLower.includes(tok)) score += 3;
      else if (labelLower.includes(tok)) score += 2;
      else if (sub.keywords.includes(tok)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSub = sub;
    }
  }

  if (bestSub && bestScore >= 3) {
    return bestSub;
  }

  if (typeof fallbackSceneNumber === 'number') {
    return resolveSceneSubSetForScene(fallbackSceneNumber);
  }
  return null;
}

/**
 * Returns every scene in the project that shares the target `subSetId` AND `DAY | DUSK | NIGHT`
 * lighting clock — powering instant 135-scene Slot-1 + 3D Stage wall texture propagation!
 */
export function getScenesSharingSubSetAndClock(
  subSetId: string,
  clock: LightingClock,
  scenes: ReadonlyArray<Pick<ScreenplaySceneSpec, 'sceneNumber' | 'locationKey' | 'slugline' | 'era'>>,
): number[] {
  const targetLower = subSetId.toLowerCase();
  const matched: number[] = [];

  for (const scene of scenes) {
    const sub = resolveSceneSubSetForScene(scene.sceneNumber, scene);
    if (sub.subSetId.toLowerCase() !== targetLower) continue;
    const sceneClock = inferLightingClockFromSlugline(scene.slugline, scene.era);
    if (sceneClock === clock) {
      matched.push(scene.sceneNumber);
    }
  }

  return matched.sort((a, b) => a - b);
}
