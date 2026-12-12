// SPDX-License-Identifier: Apache-2.0
/**
 * Pure Deterministic 31-Number Ghibli Weather Vector, ~30-Cluster Project Environment Planner,
 * and 3-Bucket Shot Environment Classifier (`0` DOM globals, `0` `Math.random()`, `0` audio/SFX words).
 *
 * Adapted cleanly from MIT-licensed `code-frames` multiplane atmosphere math and paired with
 * Carbon's 4 non-nature procedural 3D urban/road archetypes (`road_highway`, `barrio_street`,
 * `townscape_facade`, `skyline_tarmac`).
 */

import {
  buildCanonicalEnvironmentLayerRelPath,
  craftSafeFileName,
} from '../craftNaming';
import {
  buildProceduralUrbanCorridorSpec,
  inferProceduralWorldArchetype,
} from '../stagecraft/stageCatalogAndSearch';
import type {
  AnimeEnvironmentClusterRecord,
  ProceduralWorldArchetypeId,
  ShotEnvironmentBucketRole,
} from '../stagecraft/stageTypes';
import type { ProjectPack } from '../../types/projectPack';

/**
 * Exact 31-number atmospheric & lighting state vector:
 *  [0..2]   skyZenithRgb (0..255)
 *  [3..5]   skyHorizonRgb (0..255)
 *  [6..8]   sunKeyRgb (0..255)
 *  [9..11]  cloudHighlightRgb (0..255)
 *  [12..14] cloudShadowRgb (0..255)
 *  [15..17] distantHazeFogRgb (0..255)
 *  [18..20] ambientShadowRgb (0..255)
 *  [21]     sunElevationDeg (-12..85)
 *  [22]     sunAzimuthDeg (0..360)
 *  [23]     cloudCoverage (0..1)
 *  [24]     rainDensity (0..1)
 *  [25]     mistDensity (0..1)
 *  [26]     snowDensity (0..1)
 *  [27]     windSpeedMps (0..18)
 *  [28]     windGustiness (0..1)
 *  [29]     asphaltWetness (0..1)
 *  [30]     foliageSaturation (0.35..1.35)
 */
export type AnimeWeatherVector = readonly [
  number, number, number,
  number, number, number,
  number, number, number,
  number, number, number,
  number, number, number,
  number, number, number,
  number, number, number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export const ANIME_WEATHER_VECTOR_LENGTH = 31 as const;

export type AnimeWeatherPresetId =
  | 'july_santa_amelia_morning'
  | 'purple_dusk_maple_street'
  | 'palos_verdes_coastal_noon'
  | 'north_light_studio_overcast'
  | 'mojave_desert_noon'
  | 'neon_night_1981'
  | 'bel_air_rain_storm_1977'
  | 'thanksgiving_warm_night'
  | 'century_city_high_altitude'
  | 'greenwich_village_autumn_morning';

export interface AnimeWeatherPresetSpec {
  id: AnimeWeatherPresetId;
  label: string;
  lightingClock: 'DAY' | 'DUSK' | 'NIGHT';
  vector: AnimeWeatherVector;
  visualAtmospherePhrase: string;
}

/**
 * Deterministic 32-bit `splitmix32` PRNG (`0` `Math.random()`).
 */
export function createSplitmix32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    z = (z ^ (z >>> 16)) >>> 0;
    return z / 4294967296;
  };
}

/**
 * Deterministic 32-bit `mulberry32` PRNG (`0` `Math.random()`).
 */
export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStringDeterministic32(input: string): number {
  let h = 0x811c9dc5 >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h || 0x19810715;
}

export const ANIME_WEATHER_PRESETS: Readonly<
  Record<AnimeWeatherPresetId, AnimeWeatherPresetSpec>
> = {
  july_santa_amelia_morning: {
    id: 'july_santa_amelia_morning',
    label: 'July 1981 Santa Amelia Sunlit Morning',
    lightingClock: 'DAY',
    vector: [
      74, 146, 219,   // skyZenithRgb
      198, 226, 245,  // skyHorizonRgb
      255, 241, 210,  // sunKeyRgb
      255, 252, 244,  // cloudHighlightRgb
      178, 196, 214,  // cloudShadowRgb
      212, 228, 238,  // distantHazeFogRgb
      98, 114, 140,   // ambientShadowRgb
      38,             // sunElevationDeg
      108,            // sunAzimuthDeg
      0.28,           // cloudCoverage
      0.0,            // rainDensity
      0.08,           // mistDensity
      0.0,            // snowDensity
      2.6,            // windSpeedMps
      0.25,           // windGustiness
      0.04,           // asphaltWetness
      1.08,           // foliageSaturation
    ],
    visualAtmospherePhrase:
      'warm July 1981 Southern California morning sunlight, pale cerulean horizon haze, crisp cel-shaded palm and stucco shadows',
  },
  purple_dusk_maple_street: {
    id: 'purple_dusk_maple_street',
    label: 'Maple Street Violet-Amber Dusk',
    lightingClock: 'DUSK',
    vector: [
      54, 52, 108,
      235, 148, 112,
      255, 176, 118,
      252, 198, 162,
      116, 92, 134,
      188, 140, 152,
      72, 64, 104,
      7,
      262,
      0.42,
      0.0,
      0.16,
      0.0,
      2.1,
      0.2,
      0.06,
      0.95,
    ],
    visualAtmospherePhrase:
      'violet-amber Southern California twilight sky, warm apricot horizon band, long indigo shadow planes across sidewalks and utility poles',
  },
  palos_verdes_coastal_noon: {
    id: 'palos_verdes_coastal_noon',
    label: 'Palos Verdes & Valverde Coastal Marine Daylight',
    lightingClock: 'DAY',
    vector: [
      56, 132, 208,
      186, 222, 242,
      255, 248, 228,
      255, 254, 250,
      166, 190, 210,
      196, 220, 234,
      88, 112, 138,
      62,
      164,
      0.34,
      0.0,
      0.18,
      0.0,
      4.4,
      0.38,
      0.05,
      1.15,
    ],
    visualAtmospherePhrase:
      'bright coastal Pacific marine daylight, luminous cumulus clouds over ocean bluffs, dappled eucalyptus leaf light',
  },
  north_light_studio_overcast: {
    id: 'north_light_studio_overcast',
    label: 'Soft North-Light Art Studio Marine Layer',
    lightingClock: 'DAY',
    vector: [
      128, 154, 182,
      214, 224, 232,
      244, 242, 236,
      250, 250, 248,
      168, 178, 190,
      210, 218, 226,
      106, 116, 128,
      48,
      150,
      0.72,
      0.0,
      0.24,
      0.0,
      1.8,
      0.15,
      0.08,
      0.92,
    ],
    visualAtmospherePhrase:
      'even diffused north-light coastal overcast, soft wrap-around gouache shadow transitions, gentle marine mist',
  },
  mojave_desert_noon: {
    id: 'mojave_desert_noon',
    label: 'High-Contrast Mojave / Inland Highway Noon',
    lightingClock: 'DAY',
    vector: [
      48, 118, 198,
      224, 218, 196,
      255, 246, 214,
      255, 252, 242,
      186, 178, 166,
      228, 216, 192,
      112, 98, 88,
      74,
      178,
      0.12,
      0.0,
      0.04,
      0.0,
      3.8,
      0.42,
      0.0,
      0.76,
    ],
    visualAtmospherePhrase:
      'bleached high-desert noon sunlight, warm ochre horizon dust shimmer, razor-sharp sun-baked asphalt shadows',
  },
  neon_night_1981: {
    id: 'neon_night_1981',
    label: '1981 Urban Sodium-Vapor & Neon Night',
    lightingClock: 'NIGHT',
    vector: [
      16, 22, 42,
      38, 48, 76,
      255, 196, 132,
      74, 84, 114,
      26, 32, 54,
      42, 50, 74,
      22, 28, 48,
      -10,
      290,
      0.25,
      0.0,
      0.12,
      0.0,
      2.2,
      0.22,
      0.28,
      0.68,
    ],
    visualAtmospherePhrase:
      'deep 1981 indigo night sky, warm amber sodium-vapor streetlamp pools and subtle damp-asphalt storefront reflections',
  },
  bel_air_rain_storm_1977: {
    id: 'bel_air_rain_storm_1977',
    label: 'Rain-Slick Coastal Storm & Wet Foliage',
    lightingClock: 'NIGHT',
    vector: [
      24, 34, 52,
      58, 74, 94,
      188, 206, 228,
      96, 110, 128,
      38, 48, 64,
      68, 84, 102,
      30, 40, 56,
      -6,
      245,
      0.95,
      0.78,
      0.46,
      0.0,
      7.8,
      0.72,
      0.92,
      0.84,
    ],
    visualAtmospherePhrase:
      'slate-blue rainstorm sky, diagonal painted rain streaks, glistening wet pavement and wind-bent cypress silhouettes',
  },
  thanksgiving_warm_night: {
    id: 'thanksgiving_warm_night',
    label: 'Autumn Evening Warm Tungsten Window Glow',
    lightingClock: 'NIGHT',
    vector: [
      20, 26, 46,
      52, 56, 82,
      255, 206, 146,
      82, 86, 112,
      32, 36, 58,
      54, 58, 82,
      28, 32, 52,
      -8,
      275,
      0.32,
      0.0,
      0.15,
      0.0,
      2.4,
      0.24,
      0.14,
      0.82,
    ],
    visualAtmospherePhrase:
      'crisp November night air, deep cobalt sky contrasting against warm golden tungsten interior window spill',
  },
  century_city_high_altitude: {
    id: 'century_city_high_altitude',
    label: 'Century City / LAX Crisp High-Altitude Daylight',
    lightingClock: 'DAY',
    vector: [
      52, 124, 206,
      192, 216, 238,
      255, 248, 234,
      255, 255, 252,
      168, 186, 206,
      202, 218, 234,
      86, 104, 128,
      54,
      142,
      0.22,
      0.0,
      0.1,
      0.0,
      3.4,
      0.3,
      0.06,
      0.96,
    ],
    visualAtmospherePhrase:
      'crisp high-altitude Los Angeles basin daylight, brushed aluminum curtain-wall reflections, distant Santa Monica mountain haze',
  },
  greenwich_village_autumn_morning: {
    id: 'greenwich_village_autumn_morning',
    label: 'Greenwich Village Golden Autumn Morning',
    lightingClock: 'DAY',
    vector: [
      68, 138, 208,
      212, 224, 236,
      255, 236, 198,
      255, 250, 240,
      176, 188, 204,
      216, 220, 228,
      96, 104, 126,
      34,
      124,
      0.36,
      0.0,
      0.14,
      0.0,
      3.1,
      0.34,
      0.1,
      1.18,
    ],
    visualAtmospherePhrase:
      'crisp New York autumn morning sun slanting across red-brick brownstone stoops and amber ginkgo and sycamore foliage',
  },
};

const SIERRA_ALPINE_FROST_SPEC: AnimeWeatherPresetSpec = {
  id: 'century_city_high_altitude',
  label: 'Sierra Alpine Frost & Crisp Mountain Daylight',
  lightingClock: 'DAY',
  vector: [
    72, 136, 206,
    210, 228, 244,
    248, 250, 255,
    255, 255, 255,
    176, 194, 214,
    220, 232, 242,
    102, 122, 148,
    42,
    152,
    0.38,
    0.0,
    0.22,
    0.45,
    3.6,
    0.32,
    0.12,
    0.84,
  ],
  visualAtmospherePhrase:
    'crisp high-altitude alpine morning frost, pale powder-blue horizon mist, cool cel-shaded pine and granite shadows',
};

export function resolveAnimeWeatherPreset(presetIdOrAlias: string): AnimeWeatherPresetSpec {
  const key = presetIdOrAlias.trim().toLowerCase();
  if (key === 'sierra_alpine_frost') {
    return SIERRA_ALPINE_FROST_SPEC;
  }
  const hit = (ANIME_WEATHER_PRESETS as Record<string, AnimeWeatherPresetSpec | undefined>)[key];
  return hit ?? ANIME_WEATHER_PRESETS.july_santa_amelia_morning;
}

function clampRange(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Linearly blends two 31-number `AnimeWeatherVector` states (`t` clamped to `[0..1]`),
 * interpolating azimuth across the shortest circular arc.
 */
export function mixAnimeWeather(
  a: AnimeWeatherVector,
  b: AnimeWeatherVector,
  tRaw: number,
): AnimeWeatherVector {
  const t = clampRange(tRaw, 0, 1);
  const out = new Array<number>(ANIME_WEATHER_VECTOR_LENGTH);
  for (let i = 0; i < ANIME_WEATHER_VECTOR_LENGTH; i += 1) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    if (i === 22) {
      // Shortest angular distance for sunAzimuthDeg
      let delta = ((vb - va + 540) % 360) - 180;
      if (delta < -180) delta += 360;
      out[i] = Number((((va + delta * t) % 360 + 360) % 360).toFixed(3));
    } else if (i <= 20) {
      // RGB channels clamped to 0..255
      out[i] = Math.round(clampRange(va + (vb - va) * t, 0, 255));
    } else {
      out[i] = Number((va + (vb - va) * t).toFixed(4));
    }
  }
  return out as unknown as AnimeWeatherVector;
}

const SPECIES_BY_WORLD_FAMILY: Readonly<Record<string, readonly string[]>> = {
  santa_amelia_barrio: [
    'mexican_fan_palm',
    'citrus_orange',
    'jacaranda',
    'bougainvillea_shrub',
  ],
  santa_amelia_downtown: [
    'mexican_fan_palm',
    'california_sycamore',
    'ficus_street_tree',
    'italian_cypress',
  ],
  valverde_coastal_campus: [
    'california_eucalyptus',
    'coastal_live_oak',
    'monterey_pine',
    'italian_cypress',
  ],
  palos_verdes_pch_coast: [
    'california_eucalyptus',
    'monterey_cypress',
    'mexican_fan_palm',
    'coastal_sage_scrub',
  ],
  westside_lacma_century_city: [
    'mexican_fan_palm',
    'canary_island_date_palm',
    'olive_tree',
    'ficus_street_tree',
  ],
  mexico_city_colonia_roma: [
    'jacaranda',
    'ash_fresno',
    'bougainvillea_shrub',
    'italian_cypress',
  ],
  greenwich_village_nyc: [
    'american_sycamore',
    'liquidambar_sweetgum',
    'honeylocust',
    'ginkgo_biloba',
  ],
  mojave_inland_corridor: [
    'joshua_tree_yucca',
    'desert_creosote_scrub',
    'california_fan_palm',
    'tamarisk_windbreak',
  ],
};

function inferClockFromSceneHeading(heading: string, timeOfDay?: string): 'DAY' | 'DUSK' | 'NIGHT' {
  const combined = `${heading} ${timeOfDay ?? ''}`.toUpperCase();
  if (/\b(?:NIGHT|MIDNIGHT|LATE\s+EVENING|2\s*A\.?M\.?|PRE-DAWN)\b/.test(combined)) {
    return 'NIGHT';
  }
  if (/\b(?:DUSK|SUNSET|TWILIGHT|DAWN|SUNRISE|MAGIC\s+HOUR|EVENING)\b/.test(combined)) {
    return 'DUSK';
  }
  return 'DAY';
}

function inferEraSeasonKey(heading: string, eraText?: string): string {
  const combined = `${heading} ${eraText ?? ''}`.toLowerCase();
  if (/1977|rain|storm/.test(combined)) return '1977_rain';
  if (/thanksgiving|november|autumn|fall|december|winter/.test(combined)) return '1981_autumn';
  if (/1982|spring|graduation|may/.test(combined)) return '1982_spring';
  if (/1985|new\s+york|greenwich|bleecker/.test(combined)) return '1985_autumn';
  return '1981_summer';
}

function inferExteriorWorldFamily(locationKey: string, heading: string): {
  exteriorWorldKey: string;
  worldLabel: string;
  speciesFamilyKey: keyof typeof SPECIES_BY_WORLD_FAMILY;
} {
  const text = `${locationKey} ${heading}`.toLowerCase();
  if (/\b(?:flores|maple\s+street|fh_)\b/.test(text)) {
    return {
      exteriorWorldKey: 'world_santa_amelia_barrio',
      worldLabel: 'Santa Amelia Maple Street Barrio',
      speciesFamilyKey: 'santa_amelia_barrio',
    };
  }
  if (/\b(?:grober|callen|cortez|santa\s+amelia|harbor\s+blvd|church|cemetery)\b/.test(text)) {
    return {
      exteriorWorldKey: 'world_santa_amelia_downtown',
      worldLabel: 'Santa Amelia Harbor Blvd Downtown',
      speciesFamilyKey: 'santa_amelia_downtown',
    };
  }
  if (/\b(?:valverde|harbour\s+house|dorm|studio|quad|dean|chapel|art\s+building)\b/.test(text)) {
    return {
      exteriorWorldKey: 'world_valverde_campus',
      worldLabel: 'Valverde Academy & Harbour House Bluff',
      speciesFamilyKey: 'valverde_coastal_campus',
    };
  }
  if (/\b(?:pch|pacific\s+coast|palos\s+verdes|cove|cliff|ocean|beach|corvette\s+drive)\b/.test(text)) {
    return {
      exteriorWorldKey: 'world_palos_verdes_coast',
      worldLabel: 'Palos Verdes & Pacific Coast Highway',
      speciesFamilyKey: 'palos_verdes_pch_coast',
    };
  }
  if (/\b(?:mexico|tilda|colonia\s+roma|coyoacan|courtyard)\b/.test(text)) {
    return {
      exteriorWorldKey: 'world_mexico_city_courtyard',
      worldLabel: 'Mexico City Colonia Roma Courtyard & Boulevard',
      speciesFamilyKey: 'mexico_city_colonia_roma',
    };
  }
  if (/\b(?:greenwich|bleecker|new\s+york|manhattan|washington\s+square|soho)\b/.test(text)) {
    return {
      exteriorWorldKey: 'world_greenwich_village_nyc',
      worldLabel: 'Greenwich Village Manhattan Streetscape',
      speciesFamilyKey: 'greenwich_village_nyc',
    };
  }
  if (/\b(?:century\s+city|lax|airport|terminal|lacma|wilshire|beverly|rodeo|signor|westwood|bel\s+air|levinson)\b/.test(text)) {
    return {
      exteriorWorldKey: 'world_westside_la_skyline',
      worldLabel: 'Westside LA, Wilshire, Century City & LAX',
      speciesFamilyKey: 'westside_lacma_century_city',
    };
  }
  if (/\b(?:desert|mojave|inland|i-?405|freeway)\b/.test(text)) {
    return {
      exteriorWorldKey: 'world_inland_highway_corridor',
      worldLabel: 'Southern California Freeway & Inland Corridor',
      speciesFamilyKey: 'mojave_inland_corridor',
    };
  }

  // Fallback for custom screenplays: group by primary location stem before `—` or `-`
  const stem = heading
    .replace(/^(?:INT\.\/EXT\.|INT\.|EXT\.)\s*/i, '')
    .replace(/\s*-\s*(?:DAY|NIGHT|DUSK|DAWN|CONTINUOUS|MOMENTS LATER).*$/i, '')
    .split(/\s*(?:—|–|-|,)\s*/)[0]
    ?.trim() || 'Primary Studio World';
  const safeKey = craftSafeFileName(
    `world_${stem.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    'world_custom_primary',
  );
  return {
    exteriorWorldKey: safeKey,
    worldLabel: stem,
    speciesFamilyKey: 'santa_amelia_barrio',
  };
}

function chooseWeatherPresetForCluster(params: {
  exteriorWorldKey: string;
  eraSeason: string;
  lightingClock: 'DAY' | 'DUSK' | 'NIGHT';
  headingSample: string;
}): AnimeWeatherPresetSpec {
  if (params.eraSeason === '1977_rain' || /\brain|storm\b/i.test(params.headingSample)) {
    return ANIME_WEATHER_PRESETS.bel_air_rain_storm_1977;
  }
  if (params.lightingClock === 'NIGHT') {
    if (params.eraSeason === '1981_autumn' || /thanksgiving|flores/i.test(params.headingSample)) {
      return ANIME_WEATHER_PRESETS.thanksgiving_warm_night;
    }
    return ANIME_WEATHER_PRESETS.neon_night_1981;
  }
  if (params.lightingClock === 'DUSK') {
    return ANIME_WEATHER_PRESETS.purple_dusk_maple_street;
  }
  // DAY presets
  if (params.exteriorWorldKey === 'world_greenwich_village_nyc') {
    return ANIME_WEATHER_PRESETS.greenwich_village_autumn_morning;
  }
  if (params.exteriorWorldKey === 'world_westside_la_skyline') {
    return ANIME_WEATHER_PRESETS.century_city_high_altitude;
  }
  if (params.exteriorWorldKey === 'world_inland_highway_corridor') {
    return ANIME_WEATHER_PRESETS.mojave_desert_noon;
  }
  if (/\bstudio|atelier|gallery|classroom\b/i.test(params.headingSample)) {
    return ANIME_WEATHER_PRESETS.north_light_studio_overcast;
  }
  if (
    params.exteriorWorldKey === 'world_valverde_campus' ||
    params.exteriorWorldKey === 'world_palos_verdes_coast'
  ) {
    return ANIME_WEATHER_PRESETS.palos_verdes_coastal_noon;
  }
  return ANIME_WEATHER_PRESETS.july_santa_amelia_morning;
}

/**
 * Groups all project scenes (135 Bible scenes or any custom `.fountain` project) into ~20–32 shared
 * Location-Clock `AnimeEnvironmentClusterRecord` cards covering both `nature_multiplane` and all 4
 * procedural 3D urban/road archetypes (`0` music/SFX/foley lexicon in `worldContinuityPromptBlock`).
 */
export function planProjectEnvironmentClusters(
  project: Pick<
    ProjectPack,
    'scenes' | 'locationsByKey' | 'environmentClustersById'
  >,
): AnimeEnvironmentClusterRecord[] {
  interface Accumulator {
    clusterId: string;
    exteriorWorldKey: string;
    worldLabel: string;
    eraSeason: string;
    lightingClock: 'DAY' | 'DUSK' | 'NIGHT';
    speciesFamilyKey: keyof typeof SPECIES_BY_WORLD_FAMILY;
    worldArchetype: ProceduralWorldArchetypeId;
    sceneNumbers: number[];
    headingSample: string;
  }

  const map = new Map<string, Accumulator>();

  for (const scene of project.scenes) {
    const heading = scene.slugline || scene.title || `SCENE ${scene.sceneNumber}`;
    const locKey = scene.locationKey || '';
    const locSpec = locKey ? project.locationsByKey?.[locKey] : undefined;
    const lightingClock = inferClockFromSceneHeading(heading, locSpec?.environmentalClock);
    const eraSeason = inferEraSeasonKey(heading, scene.era);
    const family = inferExteriorWorldFamily(locKey, `${heading} ${locSpec?.name ?? ''}`);
    const archetype = inferProceduralWorldArchetype(locKey, `${heading} ${locSpec?.name ?? ''}`);

    const rawClusterKey = `${family.exteriorWorldKey}_${eraSeason}_${lightingClock.toLowerCase()}`;
    const clusterId = craftSafeFileName(rawClusterKey, `cluster_${scene.sceneNumber}`);

    const existing = map.get(clusterId);
    if (existing) {
      if (!existing.sceneNumbers.includes(scene.sceneNumber)) {
        existing.sceneNumbers.push(scene.sceneNumber);
      }
      // Upgrade nature_multiplane to an explicit urban/road corridor if any scene in the cluster requires it
      if (existing.worldArchetype === 'nature_multiplane' && archetype !== 'nature_multiplane') {
        existing.worldArchetype = archetype;
      }
    } else {
      map.set(clusterId, {
        clusterId,
        exteriorWorldKey: family.exteriorWorldKey,
        worldLabel: family.worldLabel,
        eraSeason,
        lightingClock,
        speciesFamilyKey: family.speciesFamilyKey,
        worldArchetype: archetype,
        sceneNumbers: [scene.sceneNumber],
        headingSample: heading,
      });
    }
  }

  const records: AnimeEnvironmentClusterRecord[] = [];
  for (const acc of map.values()) {
    acc.sceneNumbers.sort((a, b) => a - b);
    const preset = chooseWeatherPresetForCluster({
      exteriorWorldKey: acc.exteriorWorldKey,
      eraSeason: acc.eraSeason,
      lightingClock: acc.lightingClock,
      headingSample: acc.headingSample,
    });
    const seed = hashStringDeterministic32(acc.clusterId);
    const vec = preset.vector;
    const sunRgb: [number, number, number] = [vec[6], vec[7], vec[8]];
    const shadowRgb: [number, number, number] = [vec[18], vec[19], vec[20]];
    const speciesMix = [...(SPECIES_BY_WORLD_FAMILY[acc.speciesFamilyKey] ?? SPECIES_BY_WORLD_FAMILY.santa_amelia_barrio)];
    const prevSaved = project.environmentClustersById?.[acc.clusterId];

    const urbanCorridor =
      acc.worldArchetype !== 'nature_multiplane'
        ? buildProceduralUrbanCorridorSpec(acc.worldArchetype, seed, {
            asphaltWetness: vec[29],
            hasNeonSignage: acc.lightingClock !== 'DAY' && acc.worldArchetype !== 'barrio_street',
          })
        : undefined;

    const speciesReadable = speciesMix
      .slice(0, 3)
      .map((s) => s.replace(/_/g, ' '))
      .join(', ');

    // Strictly visual-only continuity prompt block (ZERO music/SFX/foley words!)
    const worldContinuityPromptBlock =
      `Locked 1980s Studio Ghibli poster-color gouache exterior atmosphere (${acc.worldLabel}, ${acc.lightingClock}): ` +
      `${preset.visualAtmospherePhrase}; consistent ${speciesReadable} silhouettes, ` +
      `sun key RGB(${sunRgb.join(',')}) and cool cel shadow RGB(${shadowRgb.join(',')}).`;

    records.push({
      clusterId: acc.clusterId,
      clusterLabel: `${acc.worldLabel} · ${acc.eraSeason.replace('_', ' ').toUpperCase()} · ${acc.lightingClock}`,
      exteriorWorldKey: acc.exteriorWorldKey,
      eraSeason: acc.eraSeason,
      lightingClock: acc.lightingClock,
      weatherPresetId: preset.id,
      seed,
      worldArchetype: acc.worldArchetype,
      sceneNumbers: acc.sceneNumbers,
      speciesMix,
      urbanCorridor,
      weatherVector: [...vec],
      sunRgb,
      shadowRgb,
      worldContinuityPromptBlock,
      compositeRelPath: buildCanonicalEnvironmentLayerRelPath(acc.clusterId, 'composite'),
      skyRelPath: buildCanonicalEnvironmentLayerRelPath(acc.clusterId, 'L0_Sky'),
      horizonPolesRelPath: buildCanonicalEnvironmentLayerRelPath(acc.clusterId, 'L1_HorizonPoles'),
      treesGrassRelPath: buildCanonicalEnvironmentLayerRelPath(acc.clusterId, 'L2_TreesGrass'),
      facadeAtlasRelPath:
        acc.worldArchetype !== 'nature_multiplane'
          ? buildCanonicalEnvironmentLayerRelPath(acc.clusterId, 'facadeAtlas')
          : undefined,
      thumbnailDataUrl: prevSaved?.thumbnailDataUrl,
      approved: prevSaved?.approved ?? false,
      approvedAtIso: prevSaved?.approvedAtIso,
    });
  }

  records.sort(
    (a, b) => (a.sceneNumbers[0] ?? 999) - (b.sceneNumbers[0] ?? 999) || a.clusterId.localeCompare(b.clusterId),
  );
  return records;
}

/**
 * Classifies any shot into one of Carbon's 3 environment buckets:
 * - `BUCKET_1_MA_PILLOW`: Uninhabited atmospheric establishing / Ma pillow hold (`0` characters, pure silent `24fps` multiplane clip).
 * - `BUCKET_2_INT_WINDOW_DOOR`: Interior shot viewing the approved exterior sky/trees/street through windows or open doorways.
 * - `BUCKET_3_EXT_MULTIPLANE`: Exterior or INT./EXT. character/vehicle shot staged inside the multiplane + 3D corridor world.
 */
export function classifyShotEnvironmentRole(params: {
  slugline: string;
  actionDescription: string;
  characterCount: number;
  hasSpokenDialogue?: boolean;
}): ShotEnvironmentBucketRole {
  const slug = params.slugline.trim().toUpperCase();
  const action = params.actionDescription.toLowerCase();
  const isPureInterior = slug.startsWith('INT.') && !slug.startsWith('INT./EXT.');

  const isPillowHold =
    params.characterCount === 0 &&
    !params.hasSpokenDialogue &&
    (!isPureInterior ||
      /\b(?:pillow\s+shot|establishing\s+hold|empty\s+street|power\s+lines|clouds\s+drift|morning\s+sky|horizon\s+hold)\b/.test(
        action,
      ));

  if (isPillowHold) {
    return 'BUCKET_1_MA_PILLOW';
  }
  if (isPureInterior) {
    return 'BUCKET_2_INT_WINDOW_DOOR';
  }
  return 'BUCKET_3_EXT_MULTIPLANE';
}
