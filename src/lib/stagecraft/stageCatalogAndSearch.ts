// SPDX-License-Identifier: Apache-2.0
/**
 * 100% DOM-Free Pure-Math Stage Shelf Catalog, Prefix + Levenshtein Search,
 * Connected Multi-Room (`SC001` 4-Zone Flores House) & 17 Non-Nature Urban/Road Corridor Seeder,
 * and `storytold/artcraft` `Stage3D` Scene Serializer (`07_ARTCRAFT_NATIVE/Scenes/SC<NNN>_ArtCraft_Stage3D.json`).
 *
 * Zero `window`, `document`, `WebGLRenderingContext`, or `"three"` imports.
 */

import type {
  ArtCraftStage3dObjectJson,
  BlueprintViewAngleId,
  LockedShotStageRecord,
  ProceduralUrbanCorridorSpec,
  ProceduralWorldArchetypeId,
  StageActorPlacement,
  StageBucketKind,
  StageCameraKeyframeSpec,
  StageLocationLayoutSpec,
  StagePoseId,
  StagePropPlacement,
  StageRoomZoneSpec,
  StageSupportSurfaceRect,
} from './stageTypes';
import {
  buildCanonicalStageRefRelPath,
  craftSafeFileName,
} from '../craftNaming';
import {
  buildEnvironmentLineageGraph,
  classifyShotFlowVideoInputMode,
  lookupCanonicalBibleTransitionBridge,
  validateTwoShotNaturalTransitionBridge,
} from './craftStageProductionEngine';

export {
  buildEnvironmentLineageGraph,
  classifyShotFlowVideoInputMode,
  validateTwoShotNaturalTransitionBridge,
};

export interface StageShelfCatalogItem {
  id: string;
  bucket: StageBucketKind;
  label: string;
  handle: `@${string}`;
  tags: string[];
  kind: 'human' | 'pet' | 'prop' | 'vehicle' | 'environment';
  defaultHeightM: number;
  defaultWidthM: number;
  defaultDepthM: number;
  tintHex: string;
  isSingletonSnoopy?: boolean;
  isHeroVehicle?: boolean;
  worldArchetype?: ProceduralWorldArchetypeId;
}

export const STAGE_SHELF_CATALOG: readonly StageShelfCatalogItem[] = [
  // Bucket 1: Characters & Pets
  {
    id: 'char_freddie_1981',
    bucket: 'characters',
    label: 'Freddie Flores (18, Barrio / Valverde)',
    handle: '@FreddieFlores',
    tags: ['freddie', 'wilfredo', 'protagonist', 'teen', 'artist'],
    kind: 'human',
    defaultHeightM: 1.75,
    defaultWidthM: 0.48,
    defaultDepthM: 0.3,
    tintHex: '#3B6EA8',
  },
  {
    id: 'char_jose_flores',
    bucket: 'characters',
    label: 'Jose Flores (Father, Machinist)',
    handle: '@JoseFlores',
    tags: ['jose', 'father', 'dad', 'flores', 'captain'],
    kind: 'human',
    defaultHeightM: 1.78,
    defaultWidthM: 0.52,
    defaultDepthM: 0.32,
    tintHex: '#5B7065',
  },
  {
    id: 'char_irene_flores',
    bucket: 'characters',
    label: 'Irene Flores (Mother)',
    handle: '@IreneFlores',
    tags: ['irene', 'mother', 'mom', 'flores'],
    kind: 'human',
    defaultHeightM: 1.63,
    defaultWidthM: 0.45,
    defaultDepthM: 0.28,
    tintHex: '#2E476B',
  },
  {
    id: 'char_esperanza_flores',
    bucket: 'characters',
    label: 'Esperanza Flores (15, Sister)',
    handle: '@EsperanzaFlores',
    tags: ['esperanza', 'older sister', 'flores'],
    kind: 'human',
    defaultHeightM: 1.6,
    defaultWidthM: 0.43,
    defaultDepthM: 0.27,
    tintHex: '#B65449',
  },
  {
    id: 'char_lorene_flores',
    bucket: 'characters',
    label: 'Lorene Flores (8, Little Sister)',
    handle: '@LoreneFlores',
    tags: ['lorene', 'little sister', 'snoopy', 'girl'],
    kind: 'human',
    defaultHeightM: 1.24,
    defaultWidthM: 0.36,
    defaultDepthM: 0.24,
    tintHex: '#D98943',
  },
  {
    id: 'char_lenny_rosenfeld',
    bucket: 'characters',
    label: 'Lenny Rosenfeld (6\'4" Prodigy)',
    handle: '@LennyRosenfeld',
    tags: ['lenny', 'rosenfeld', 'room 204', 'moog', 'friend'],
    kind: 'human',
    defaultHeightM: 1.93,
    defaultWidthM: 0.52,
    defaultDepthM: 0.32,
    tintHex: '#7A689A',
  },
  {
    id: 'char_natalie_levinson',
    bucket: 'characters',
    label: 'Natalie Levinson',
    handle: '@NatalieLevinson',
    tags: ['natalie', 'levinson', 'studio', 'lacma'],
    kind: 'human',
    defaultHeightM: 1.68,
    defaultWidthM: 0.44,
    defaultDepthM: 0.28,
    tintHex: '#C26D7E',
  },
  {
    id: 'char_roddie_castillo',
    bucket: 'characters',
    label: 'Roddie Castillo (Room 208 Roommate)',
    handle: '@RoddieCastillo',
    tags: ['roddie', 'castillo', 'roommate', 'valverde'],
    kind: 'human',
    defaultHeightM: 1.79,
    defaultWidthM: 0.48,
    defaultDepthM: 0.3,
    tintHex: '#8C6D46',
  },
  {
    id: 'char_arthur_callen',
    bucket: 'characters',
    label: 'Arthur Callen (Probate Attorney)',
    handle: '@ArthurCallen',
    tags: ['callen', 'lawyer', 'attorney', 'watch'],
    kind: 'human',
    defaultHeightM: 1.8,
    defaultWidthM: 0.5,
    defaultDepthM: 0.31,
    tintHex: '#4B5563',
  },
  {
    id: 'pet_calico_cat',
    bucket: 'characters',
    label: 'Flores Calico Cat',
    handle: '@FloresCalicoCat',
    tags: ['cat', 'calico', 'pet', 'feline', 'hallway'],
    kind: 'pet',
    defaultHeightM: 0.28,
    defaultWidthM: 0.22,
    defaultDepthM: 0.46,
    tintHex: '#D88C4A',
  },

  {
    id: 'char_standin_man',
    bucket: 'characters',
    label: 'Adult Man Stand-In (14-Joint Blocking Rig)',
    handle: '@AdultManStandIn',
    tags: ['man', 'adult', 'male', 'standin', 'person', 'extra'],
    kind: 'human',
    defaultHeightM: 1.8,
    defaultWidthM: 0.48,
    defaultDepthM: 0.3,
    tintHex: '#5C7658',
  },
  {
    id: 'char_standin_woman',
    bucket: 'characters',
    label: 'Adult Woman Stand-In (14-Joint Blocking Rig)',
    handle: '@AdultWomanStandIn',
    tags: ['woman', 'adult', 'female', 'standin', 'person', 'extra'],
    kind: 'human',
    defaultHeightM: 1.66,
    defaultWidthM: 0.44,
    defaultDepthM: 0.28,
    tintHex: '#6B8CAE',
  },

  // Bucket 2: Objects, Furniture & Hero Vehicles
  {
    id: 'prop_aviator_snoopy',
    bucket: 'objects',
    label: 'Goggled Aviator Snoopy Plush (Singleton)',
    handle: '@AviatorSnoopyPlush',
    tags: ['snoopy', 'plush', 'doll', 'aviator', 'pilot', 'beagle', 'lorene'],
    kind: 'prop',
    defaultHeightM: 0.34,
    defaultWidthM: 0.22,
    defaultDepthM: 0.22,
    tintHex: '#EDEAE2',
    isSingletonSnoopy: true,
  },
  {
    id: 'prop_desk_chair',
    bucket: 'objects',
    label: 'Wooden Desk / Dining Chair',
    handle: '@WoodenDeskChair',
    tags: ['chair', 'seat', 'stool', 'desk chair', 'wood'],
    kind: 'prop',
    defaultHeightM: 0.88,
    defaultWidthM: 0.46,
    defaultDepthM: 0.46,
    tintHex: '#7C5230',
  },
  {
    id: 'prop_captains_chair',
    bucket: 'objects',
    label: "Jose's Armed Oak Captain's Chair",
    handle: '@JoseCaptainsChair',
    tags: ['chair', 'captains chair', 'kitchen', 'oak'],
    kind: 'prop',
    defaultHeightM: 0.92,
    defaultWidthM: 0.58,
    defaultDepthM: 0.56,
    tintHex: '#7C5333',
  },
  {
    id: 'prop_kitchen_oak_table',
    bucket: 'objects',
    label: 'Scarred Family Oak Kitchen Table',
    handle: '@FloresOakTable',
    tags: ['table', 'kitchen table', 'oak', 'dining'],
    kind: 'prop',
    defaultHeightM: 0.76,
    defaultWidthM: 1.5,
    defaultDepthM: 0.95,
    tintHex: '#8C623E',
  },
  {
    id: 'prop_kraft_grocery_sack',
    bucket: 'objects',
    label: 'Brown Kraft Grocery Sack (Floor Trash Basket)',
    handle: '@BrownKraftSack',
    tags: ['sack', 'grocery', 'bag', 'kraft', 'trash'],
    kind: 'prop',
    defaultHeightM: 0.38,
    defaultWidthM: 0.28,
    defaultDepthM: 0.22,
    tintHex: '#A57E52',
  },
  {
    id: 'prop_silver_boombox',
    bucket: 'objects',
    label: '1981 Silver Stereo Boombox',
    handle: '@SilverStereoBoombox',
    tags: ['boombox', 'radio', 'cassette', 'stereo', '1981'],
    kind: 'prop',
    defaultHeightM: 0.22,
    defaultWidthM: 0.46,
    defaultDepthM: 0.14,
    tintHex: '#B8BEC7',
  },
  {
    id: 'prop_sketch_card',
    bucket: 'objects',
    label: 'Card (3×5 Sketch Reference Card)',
    handle: '@SketchReferenceCard',
    tags: ['card', 'index', 'note', 'paper', 'sketch'],
    kind: 'prop',
    defaultHeightM: 0.02,
    defaultWidthM: 0.14,
    defaultDepthM: 0.09,
    tintHex: '#FAF5E8',
  },
  {
    id: 'prop_cardboard_box',
    bucket: 'objects',
    label: 'Cardboard Packing Box',
    handle: '@CardboardPackingBox',
    tags: ['cardboard', 'box', 'carton', 'crate', 'packing'],
    kind: 'prop',
    defaultHeightM: 0.36,
    defaultWidthM: 0.46,
    defaultDepthM: 0.38,
    tintHex: '#B5895A',
  },
  {
    id: 'prop_table_lamp',
    bucket: 'objects',
    label: 'Warm Ceramic Table Lamp',
    handle: '@WarmCeramicLamp',
    tags: ['lamp', 'light', 'ceramic', 'desk'],
    kind: 'prop',
    defaultHeightM: 0.42,
    defaultWidthM: 0.28,
    defaultDepthM: 0.28,
    tintHex: '#C7955D',
  },
  {
    id: 'prop_red_suitcase',
    bucket: 'objects',
    label: "Esperanza's Overstuffed Red Suitcase",
    handle: '@RedTravelSuitcase',
    tags: ['suitcase', 'luggage', 'bag', 'red', 'esperanza'],
    kind: 'prop',
    defaultHeightM: 0.24,
    defaultWidthM: 0.68,
    defaultDepthM: 0.48,
    tintHex: '#A63A32',
  },
  {
    id: 'prop_wooden_easel',
    bucket: 'objects',
    label: 'North-Light Studio Wooden Drawing Easel',
    handle: '@StudioDrawingEasel',
    tags: ['easel', 'canvas', 'drawing', 'charcoal', 'art'],
    kind: 'prop',
    defaultHeightM: 1.72,
    defaultWidthM: 0.66,
    defaultDepthM: 0.62,
    tintHex: '#A57B4C',
  },
  {
    id: 'veh_1969_oldsmobile_cutlass',
    bucket: 'objects',
    label: "Jose's 1969 Forest-Green Oldsmobile Cutlass",
    handle: '@JoseOldsmobile1969',
    tags: ['oldsmobile', 'cutlass', 'car', 'sedan', 'green', 'driveway'],
    kind: 'vehicle',
    defaultHeightM: 1.38,
    defaultWidthM: 1.95,
    defaultDepthM: 5.15,
    tintHex: '#2F523E',
    isHeroVehicle: true,
  },
  {
    id: 'veh_1981_corvette_stingray',
    bucket: 'objects',
    label: '1981 Canary-Yellow Corvette Stingray',
    handle: '@YellowCorvette1981',
    tags: ['corvette', 'stingray', 'yellow', 'car', 'sports car', 'grober'],
    kind: 'vehicle',
    defaultHeightM: 1.22,
    defaultWidthM: 1.88,
    defaultDepthM: 4.7,
    tintHex: '#E8C12A',
    isHeroVehicle: true,
  },

  // Bucket 3: Environments & Procedural World Archetypes
  {
    id: 'env_flores_house_compound',
    bucket: 'environments',
    label: 'Flores House 4-Zone Connected Floorplan (Santa Amelia)',
    handle: '@FloresHouse1981',
    tags: ['flores', 'house', 'barrio', 'bedroom', 'hallway', 'kitchen', 'porch'],
    kind: 'environment',
    defaultHeightM: 2.75,
    defaultWidthM: 16,
    defaultDepthM: 14,
    tintHex: '#D8CBB8',
    worldArchetype: 'barrio_street',
  },
  {
    id: 'env_santa_amelia_downtown',
    bucket: 'environments',
    label: 'Santa Amelia Harbor Blvd Split-Grammar Townscape',
    handle: '@SantaAmeliaDowntown',
    tags: ['downtown', 'harbor blvd', 'grober', 'callen', 'cortez', 'townscape'],
    kind: 'environment',
    defaultHeightM: 9,
    defaultWidthM: 40,
    defaultDepthM: 90,
    tintHex: '#C9B39B',
    worldArchetype: 'townscape_facade',
  },
  {
    id: 'env_valverde_harbour_house',
    bucket: 'environments',
    label: 'Valverde Academy & Harbour House Coastal Campus',
    handle: '@ValverdeAcademyQuad',
    tags: ['valverde', 'harbour house', 'campus', 'eucalyptus', 'palos verdes'],
    kind: 'environment',
    defaultHeightM: 8,
    defaultWidthM: 50,
    defaultDepthM: 70,
    tintHex: '#7A8E6E',
    worldArchetype: 'nature_multiplane',
  },
  {
    id: 'env_coastal_pch_highway',
    bucket: 'environments',
    label: 'Pacific Coast Highway & Palos Verdes Road Ribbon',
    handle: '@PacificCoastHighway',
    tags: ['highway', 'road', 'pch', 'freeway', 'corvette', 'ocean'],
    kind: 'environment',
    defaultHeightM: 6,
    defaultWidthM: 36,
    defaultDepthM: 120,
    tintHex: '#62798B',
    worldArchetype: 'road_highway',
  },
  {
    id: 'env_century_city_lax_skyline',
    bucket: 'environments',
    label: 'Century City / LAX High-Rise Skyline & Concourse',
    handle: '@CenturyCityTowers',
    tags: ['lax', 'airport', 'century city', 'boardroom', 'greenwich village', 'skyline'],
    kind: 'environment',
    defaultHeightM: 38,
    defaultWidthM: 60,
    defaultDepthM: 110,
    tintHex: '#7D8A99',
    worldArchetype: 'skyline_tarmac',
  },
];

/**
 * Pure iterative Wagner-Fischer Levenshtein edit distance (`O(min(m, n))` space).
 */
export function computeLevenshteinDistance(aRaw: string, bRaw: string): number {
  const a = aRaw.toLowerCase().trim();
  const b = bRaw.toLowerCase().trim();
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  let prev = new Uint16Array(b.length + 1);
  let curr = new Uint16Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j]! + 1,
        curr[j - 1]! + 1,
        prev[j - 1]! + cost,
      );
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[b.length]!;
}

/**
 * Searches the 3-bucket stage shelf (`characters` | `objects` | `environments`) using exact prefix,
 * substring, and fuzzy token Levenshtein distance `<= 2`.
 */
export function searchStageShelfCatalog(params: {
  query: string;
  bucket?: StageBucketKind | 'all';
  catalog?: readonly StageShelfCatalogItem[];
}): StageShelfCatalogItem[] {
  const source = params.catalog ?? STAGE_SHELF_CATALOG;
  const bucketFiltered =
    !params.bucket || params.bucket === 'all'
      ? [...source]
      : source.filter((item) => item.bucket === params.bucket);

  const q = params.query.toLowerCase().trim();
  if (!q) {
    return bucketFiltered;
  }

  const scored: Array<{ item: StageShelfCatalogItem; score: number }> = [];

  for (const item of bucketFiltered) {
    const labelLow = item.label.toLowerCase();
    const handleLow = item.handle.toLowerCase().replace(/^@/, '');
    const tokens = [
      ...labelLow.split(/[^a-z0-9]+/).filter(Boolean),
      handleLow,
      ...item.tags.map((t) => t.toLowerCase()),
    ];

    let bestScore = -1;
    if (labelLow.startsWith(q) || handleLow.startsWith(q)) {
      bestScore = 100;
    } else if (tokens.some((tok) => tok.startsWith(q))) {
      bestScore = 90;
    } else if (labelLow.includes(q) || handleLow.includes(q)) {
      bestScore = 75;
    } else if (q.length >= 3) {
      const qWords = q.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
      let minDist = 99;
      for (const tok of tokens) {
        if (Math.abs(tok.length - q.length) <= 2) {
          const dist = computeLevenshteinDistance(q, tok);
          if (dist < minDist) minDist = dist;
        }
      }
      if (minDist <= 2) {
        bestScore = 60 - minDist * 10;
      } else if (qWords.length >= 2) {
        let totalWordDist = 0;
        let allWordsMatched = true;
        for (const qw of qWords) {
          let wordMin = 99;
          for (const tok of tokens) {
            if (Math.abs(tok.length - qw.length) <= 2) {
              const d = computeLevenshteinDistance(qw, tok);
              if (d < wordMin) wordMin = d;
            }
          }
          if (wordMin <= 2) {
            totalWordDist += wordMin;
          } else {
            allWordsMatched = false;
            break;
          }
        }
        if (allWordsMatched) {
          bestScore = Math.max(25, 65 - totalWordDist * 8);
        }
      }
    }

    if (bestScore > 0) {
      scored.push({ item, score: bestScore });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
  return scored.map((s) => s.item);
}

export function searchStageCatalog(
  queryOrParams:
    | string
    | {
        query: string;
        bucket?: StageBucketKind | 'all';
        catalog?: readonly StageShelfCatalogItem[];
      },
  bucket?: StageBucketKind | 'all',
  catalog?: readonly StageShelfCatalogItem[],
): StageShelfCatalogItem[] {
  if (typeof queryOrParams === 'string') {
    return searchStageShelfCatalog({
      query: queryOrParams,
      bucket,
      catalog,
    });
  }
  return searchStageShelfCatalog(queryOrParams);
}

// ============================================================================
// Connected 4-Zone SC001 Flores House Floorplan & 17-Shot Stage Cuts
// ============================================================================

export function buildFloresHouseConnected4ZoneLayout(): StageLocationLayoutSpec {
  const zones: StageRoomZoneSpec[] = [
    {
      zoneKey: 'fh_freddie_bedroom',
      zoneLabel: "Freddie's Bedroom (West Wing)",
      centerX: -4.2,
      centerZ: -2.6,
      widthM: 4.2,
      depthM: 4.0,
      ceilingHeightM: 2.65,
      wallThicknessM: 0.16,
      wallColorHex: '#DDD2BF',
      floorColorHex: '#7F5A3C',
      trimColorHex: '#5C3E26',
      portals: [
        {
          portalId: 'door_freddie_to_hall',
          wall: 'east',
          offsetMeters: 0.6,
          widthMeters: 0.92,
          heightMeters: 2.08,
          kind: 'doorway',
          connectsToZoneKey: 'fh_hallway_sisters',
          label: "Freddie's open wooden bedroom doorway into the Flores hallway",
        },
        {
          portalId: 'win_freddie_street',
          wall: 'west',
          offsetMeters: 0,
          widthMeters: 1.35,
          heightMeters: 1.2,
          sillHeightMeters: 0.9,
          kind: 'window',
          label: "Freddie's bedroom Maple Street window",
        },
      ],
    },
    {
      zoneKey: 'fh_hallway_sisters',
      zoneLabel: "Flores Hallway, Parents' Door & Sisters' Bedroom",
      centerX: 0.4,
      centerZ: -2.6,
      widthM: 5.0,
      depthM: 4.0,
      ceilingHeightM: 2.65,
      wallThicknessM: 0.16,
      wallColorHex: '#E5DAC6',
      floorColorHex: '#8A6240',
      trimColorHex: '#5C3E26',
      portals: [
        {
          portalId: 'door_hall_to_freddie',
          wall: 'west',
          offsetMeters: 0.6,
          widthMeters: 0.92,
          heightMeters: 2.08,
          kind: 'doorway',
          connectsToZoneKey: 'fh_freddie_bedroom',
          label: "Hallway oak doorway into Freddie's bedroom",
        },
        {
          portalId: 'door_sisters_room',
          wall: 'north',
          offsetMeters: 1.1,
          widthMeters: 0.92,
          heightMeters: 2.08,
          kind: 'doorway',
          connectsToZoneKey: 'fh_sisters_bedroom',
          label: "Sisters' bedroom open wooden doorway off the Flores House hallway",
        },
        {
          portalId: 'arch_hall_to_kitchen',
          wall: 'east',
          offsetMeters: 0,
          widthMeters: 1.25,
          heightMeters: 2.18,
          kind: 'archway',
          connectsToZoneKey: 'fh_kitchen',
          label: 'Plaster hallway archway into the Flores family kitchen',
        },
        {
          portalId: 'arch_hall_to_living',
          wall: 'south',
          offsetMeters: -0.6,
          widthMeters: 1.3,
          heightMeters: 2.18,
          kind: 'archway',
          connectsToZoneKey: 'fh_living_porch_drive',
          label: 'Front hallway opening onto living room and wooden screen door',
        },
      ],
    },
    {
      zoneKey: 'fh_kitchen',
      zoneLabel: 'Flores Family Kitchen (East Wing)',
      centerX: 5.2,
      centerZ: -2.6,
      widthM: 4.6,
      depthM: 4.0,
      ceilingHeightM: 2.65,
      wallThicknessM: 0.16,
      wallColorHex: '#EAE0C8',
      floorColorHex: '#B69E7B',
      trimColorHex: '#634329',
      portals: [
        {
          portalId: 'arch_kitchen_to_hall',
          wall: 'west',
          offsetMeters: 0,
          widthMeters: 1.25,
          heightMeters: 2.18,
          kind: 'archway',
          connectsToZoneKey: 'fh_hallway_sisters',
          label: 'Kitchen plaster archway to Flores hallway',
        },
        {
          portalId: 'door_kitchen_side_screen',
          wall: 'south',
          offsetMeters: 0.8,
          widthMeters: 0.95,
          heightMeters: 2.1,
          kind: 'doorway',
          connectsToZoneKey: 'fh_living_porch_drive',
          label: 'Flores House side wooden screen door onto driveway',
        },
        {
          portalId: 'win_kitchen_sink',
          wall: 'east',
          offsetMeters: -0.3,
          widthMeters: 1.4,
          heightMeters: 1.1,
          sillHeightMeters: 1.0,
          kind: 'window',
          label: 'Over-sink kitchen window overlooking citrus yard',
        },
      ],
    },
    {
      zoneKey: 'fh_living_porch_drive',
      zoneLabel: 'Living Room, Concrete Porch Stoop & Maple Street Driveway',
      centerX: 0.9,
      centerZ: 2.4,
      widthM: 9.8,
      depthM: 6.0,
      ceilingHeightM: 2.65,
      wallThicknessM: 0.16,
      wallColorHex: '#DED2BE',
      floorColorHex: '#7B746A',
      trimColorHex: '#5A3E28',
      isExterior: true,
      portals: [
        {
          portalId: 'door_front_screen',
          wall: 'north',
          offsetMeters: -1.1,
          widthMeters: 1.0,
          heightMeters: 2.1,
          kind: 'doorway',
          connectsToZoneKey: 'fh_hallway_sisters',
          label: 'Flores House wooden front door and mesh screen door',
        },
      ],
    },
  ];

  const fixedProps: StagePropPlacement[] = [
    {
      propId: 'fh_prop_freddie_desk',
      catalogItemId: 'prop_freddie_oak_desk',
      label: "Freddie's Scarred Oak Drawing Desk & Charcoal Sheet",
      handle: '@FreddieOakDesk',
      zoneKey: 'fh_freddie_bedroom',
      x: -5.35,
      y: 0,
      z: -2.6,
      yawDeg: 90,
      widthM: 1.28,
      heightM: 0.76,
      depthM: 0.68,
      colorHex: '#8C623E',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_freddie_desk_chair',
      catalogItemId: 'prop_desk_chair',
      label: "Freddie's Wooden Desk Chair",
      handle: '@WoodenDeskChair',
      zoneKey: 'fh_freddie_bedroom',
      x: -4.75,
      y: 0,
      z: -2.6,
      yawDeg: -90,
      widthM: 0.46,
      heightM: 0.88,
      depthM: 0.46,
      colorHex: '#7C5230',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_kraft_grocery_sack',
      catalogItemId: 'prop_kraft_grocery_sack',
      label: 'Brown Kraft Grocery Sack (Floor Trash Basket)',
      handle: '@BrownKraftSack',
      zoneKey: 'fh_freddie_bedroom',
      x: -4.65,
      y: 0,
      z: -2.05,
      yawDeg: 12,
      widthM: 0.3,
      heightM: 0.38,
      depthM: 0.24,
      colorHex: '#A57E52',
    },
    {
      propId: 'fh_prop_wall_ac_unplugged',
      catalogItemId: 'prop_unplugged_wall_ac',
      label: 'Unplugged Beige Wall Air Conditioner (Switched OFF)',
      handle: '@UnpluggedWallAC',
      zoneKey: 'fh_freddie_bedroom',
      x: -6.16,
      y: 1.18,
      z: -3.55,
      yawDeg: 90,
      widthM: 0.68,
      heightM: 0.44,
      depthM: 0.22,
      colorHex: '#D8CEB8',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_freddie_bed',
      catalogItemId: 'prop_freddie_bed',
      label: "Freddie's Three-Quarter Bed",
      handle: '@FreddieThreeQuarterBed',
      zoneKey: 'fh_freddie_bedroom',
      x: -3.95,
      y: 0,
      z: -3.98,
      yawDeg: 90,
      widthM: 1.18,
      heightM: 0.56,
      depthM: 1.92,
      colorHex: '#B66246',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_freddie_nightstand',
      catalogItemId: 'prop_nightstand_sinus_meds',
      label: 'Nightstand & Sinus Meds (3 Amber Bottles & Family Photo)',
      handle: '@FreddieNightstandMeds',
      zoneKey: 'fh_freddie_bedroom',
      x: -5.18,
      y: 0,
      z: -4.15,
      yawDeg: 0,
      widthM: 0.52,
      heightM: 0.58,
      depthM: 0.44,
      colorHex: '#7D5331',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_hallway_runner',
      catalogItemId: 'prop_woven_hall_runner',
      label: 'Sunlit Woven Hallway Runner',
      handle: '@FloresHallwayRunner',
      zoneKey: 'fh_hallway_sisters',
      x: 0.2,
      y: 0,
      z: -2.1,
      yawDeg: 0,
      widthM: 3.9,
      heightM: 0.02,
      depthM: 0.76,
      colorHex: '#B85D43',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_hall_console',
      catalogItemId: 'prop_hall_console_boombox',
      label: 'Hallway Console, 1981 Silver Boombox & Rotary Phone',
      handle: '@HallwayBoomboxConsole',
      zoneKey: 'fh_hallway_sisters',
      x: -0.55,
      y: 0,
      z: -1.15,
      yawDeg: 180,
      widthM: 1.08,
      heightM: 0.74,
      depthM: 0.36,
      colorHex: '#7C5130',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_mama_bed_suitcase',
      catalogItemId: 'prop_mama_packing_bed',
      label: "Mama's Crocheted Bed & Open Brown Leather Suitcase",
      handle: '@IrenePackingBed',
      zoneKey: 'fh_hallway_sisters',
      x: 0.95,
      y: 0,
      z: -3.55,
      yawDeg: 0,
      widthM: 1.48,
      heightM: 0.56,
      depthM: 1.82,
      colorHex: '#D9CBB3',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_red_suitcase',
      catalogItemId: 'prop_red_suitcase',
      label: "Esperanza's Open Red Vinyl Suitcase",
      handle: '@RedTravelSuitcase',
      zoneKey: 'fh_hallway_sisters',
      x: 1.65,
      y: 0,
      z: -2.65,
      yawDeg: 18,
      widthM: 0.64,
      heightM: 0.24,
      depthM: 0.44,
      colorHex: '#B9312C',
    },
    {
      propId: 'fh_prop_aviator_snoopy_singleton',
      catalogItemId: 'prop_aviator_snoopy',
      label: 'Goggled Aviator Snoopy Plush',
      handle: '@AviatorSnoopyPlush',
      zoneKey: 'fh_hallway_sisters',
      x: 1.55,
      y: 0.24,
      z: -2.65,
      yawDeg: -20,
      widthM: 0.22,
      heightM: 0.34,
      depthM: 0.22,
      colorHex: '#EDEAE2',
      isSingletonSnoopy: true,
    },
    {
      propId: 'fh_prop_kitchen_table',
      catalogItemId: 'prop_kitchen_oak_table',
      label: 'Scarred Oak Kitchen Table',
      handle: '@FloresOakTable',
      zoneKey: 'fh_kitchen',
      x: 5.1,
      y: 0,
      z: -2.6,
      yawDeg: 0,
      widthM: 1.45,
      heightM: 0.76,
      depthM: 0.92,
      colorHex: '#8C623E',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_prop_captains_chair',
      catalogItemId: 'prop_captains_chair',
      label: "Jose's Armed Captain's Chair",
      handle: '@JoseCaptainsChair',
      zoneKey: 'fh_kitchen',
      x: 5.1,
      y: 0,
      z: -3.45,
      yawDeg: 0,
      widthM: 0.58,
      heightM: 0.92,
      depthM: 0.56,
      colorHex: '#7C5333',
      isFurnitureBase: true,
    },
    {
      propId: 'fh_veh_oldsmobile_1969',
      catalogItemId: 'veh_1969_oldsmobile_cutlass',
      label: "Jose's 1969 Green Oldsmobile Cutlass",
      handle: '@JoseOldsmobile1969',
      zoneKey: 'fh_living_porch_drive',
      x: 3.4,
      y: 0,
      z: 3.2,
      yawDeg: -8,
      widthM: 1.95,
      heightM: 1.38,
      depthM: 5.15,
      colorHex: '#2F523E',
      isHeroVehicle: true,
    },
  ];

  const supportSurfaces: StageSupportSurfaceRect[] = [
    {
      id: 'surf_freddie_desk',
      label: "Freddie's Oak Drawing Desk",
      zoneKey: 'fh_freddie_bedroom',
      minX: -5.72,
      maxX: -4.98,
      minZ: -3.25,
      maxZ: -1.95,
      topY: 0.76,
    },
    {
      id: 'surf_freddie_bed',
      label: "Freddie's Three-Quarter Bed",
      zoneKey: 'fh_freddie_bedroom',
      minX: -4.92,
      maxX: -2.98,
      minZ: -4.55,
      maxZ: -3.4,
      topY: 0.52,
    },
    {
      id: 'surf_freddie_nightstand',
      label: 'Bedroom Nightstand',
      zoneKey: 'fh_freddie_bedroom',
      minX: -5.46,
      maxX: -4.92,
      minZ: -4.38,
      maxZ: -3.92,
      topY: 0.58,
    },
    {
      id: 'surf_hall_console',
      label: 'Hallway Console Table',
      zoneKey: 'fh_hallway_sisters',
      minX: -1.1,
      maxX: 0.0,
      minZ: -1.35,
      maxZ: -0.95,
      topY: 0.74,
    },
    {
      id: 'surf_mama_bed',
      label: "Mama's Crocheted Bed",
      zoneKey: 'fh_hallway_sisters',
      minX: 0.2,
      maxX: 1.7,
      minZ: -4.45,
      maxZ: -2.65,
      topY: 0.52,
    },
    {
      id: 'surf_kitchen_table',
      label: 'Scarred Oak Kitchen Table',
      zoneKey: 'fh_kitchen',
      minX: 4.36,
      maxX: 5.84,
      minZ: -3.06,
      maxZ: -2.14,
      topY: 0.76,
    },
  ];

  return {
    locationKey: 'fh_freddie_bedroom',
    locationName: 'Flores House — 4-Zone Connected Compound (1981 Santa Amelia)',
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
    relatedToLocationKey: null,
    worldArchetype: 'barrio_street',
    maxSnoopyPlushCount: 1,
    zones,
    fixedProps,
    supportSurfaces,
    urbanCorridor: buildProceduralUrbanCorridorSpec('barrio_street', 198101),
  };
}

export interface CanonicalScene01ActorSeed {
  catalogItemId: string;
  displayName: string;
  handle: `@${string}`;
  kind: 'human' | 'pet';
  heightM: number;
  tintHex: string;
  posA: [number, number, number];
  yawDegA: number;
  poseA: StagePoseId;
  posB: [number, number, number];
  yawDegB: number;
  poseB: StagePoseId;
}

export interface CanonicalScene01StageCutSeed {
  shotNumber: number;
  shotId: string;
  cutCode: string;
  title: string;
  activeZoneKey: string;
  focalMm: 24 | 28 | 35 | 50 | 65 | 85;
  legacyMacroFocalMm?: 24 | 28 | 35 | 50 | 65 | 85;
  cameraPosA: [number, number, number];
  cameraTargetA: [number, number, number];
  cameraPosB: [number, number, number];
  cameraTargetB: [number, number, number];
  legacyMacroCameraPos?: [number, number, number];
  legacyMacroCameraTarget?: [number, number, number];
  stagingLine: string;
  ruleGuardrailNote: string;
  hasTissueGravityDrop?: boolean;
  speechMode: 'MOS' | 'V.O.' | 'LIP-SYNC';
  speaker?: string;
  spokenLine?: string;
  actors?: ReadonlyArray<CanonicalScene01ActorSeed>;
  snoopyOverride?: {
    posA: [number, number, number];
    yawDegA: number;
    posB: [number, number, number];
    yawDegB: number;
  };
}

const FREDDIE_AT_DESK_SEED = (
  poseA: StagePoseId = 'sit_draw',
  poseB: StagePoseId = poseA,
  yawDegA = -90,
  yawDegB = yawDegA,
): CanonicalScene01ActorSeed => ({
  catalogItemId: 'char_freddie_1981',
  displayName: 'Freddie Flores (18, Barrio / Valverde)',
  handle: '@FreddieFlores',
  kind: 'human',
  heightM: 1.75,
  tintHex: '#3B6EA8',
  posA: [-4.75, 0, -2.6],
  yawDegA,
  poseA,
  posB: [-4.75, 0, -2.6],
  yawDegB,
  poseB,
});

export const SCENE_01_17_STAGE_CUTS: readonly CanonicalScene01StageCutSeed[] = [
  {
    shotNumber: 1,
    shotId: 'SC001_SH01',
    cutCode: '00',
    title: 'Bedroom master',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 24,
    cameraPosA: [-2.45, 1.55, -0.95],
    cameraTargetA: [-4.95, 0.98, -2.65],
    cameraPosB: [-2.55, 1.55, -1.05],
    cameraTargetB: [-4.95, 0.98, -2.65],
    stagingLine: 'Wide locked bedroom master of watchless Freddie sketching working forearms at his sunlit oak desk under the open car-free casement window; brown kraft grocery sack beside chair.',
    ruleGuardrailNote: 'Frame 0: Freddie seated in wooden desk chair holding vine charcoal; brown kraft grocery sack beside right chair leg; open casement window car-free.',
    speechMode: 'MOS',
    actors: [FREDDIE_AT_DESK_SEED('sit_draw', 'sit_draw')],
  },
  {
    shotNumber: 2,
    shotId: 'SC001_SH02',
    cutCode: '01',
    title: 'Charcoal contour pull',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 50,
    legacyMacroFocalMm: 85,
    cameraPosA: [-3.65, 1.24, -1.85],
    cameraTargetA: [-5.15, 0.92, -2.62],
    cameraPosB: [-3.65, 1.24, -1.85],
    cameraTargetB: [-5.1, 0.92, -2.6],
    legacyMacroCameraPos: [-4.35, 0.96, -2.28],
    legacyMacroCameraTarget: [-5.28, 0.78, -2.6],
    stagingLine: 'Medium-close waist-up locked shot of watchless Freddie at his sunlit oak desk pulling one dry vine-charcoal contour line across heavy cream paper.',
    ruleGuardrailNote: 'Full-arm clamp: right hand pulls one dry charcoal contour stroke across toothy cream paper with zero readable text.',
    speechMode: 'MOS',
    actors: [FREDDIE_AT_DESK_SEED('sit_draw', 'sit_reach')],
  },
  {
    shotNumber: 3,
    shotId: 'SC001_SH03',
    cutCode: '02',
    title: 'Working forearms drawing sheet',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 35,
    legacyMacroFocalMm: 50,
    cameraPosA: [-3.55, 1.42, -1.75],
    cameraTargetA: [-5.25, 0.82, -2.6],
    cameraPosB: [-3.55, 1.42, -1.75],
    cameraTargetB: [-5.25, 0.82, -2.6],
    legacyMacroCameraPos: [-5.2, 1.58, -2.42],
    legacyMacroCameraTarget: [-5.35, 0.76, -2.6],
    stagingLine: 'Medium desk-and-torso shot of Freddie leaning over the wordless charcoal anatomy study sheet of working forearms on his scarred oak desk.',
    ruleGuardrailNote: 'Zero readable lettering on paper — strictly wordless charcoal forearm anatomy study with kneaded eraser, 3 charcoal sticks, and yellow pencil.',
    speechMode: 'MOS',
    actors: [FREDDIE_AT_DESK_SEED('sit_draw', 'sit_draw')],
  },
  {
    shotNumber: 4,
    shotId: 'SC001_SH04',
    cutCode: '03',
    title: 'Freddie studies raised hand',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 50,
    cameraPosA: [-5.65, 1.18, -3.25],
    cameraTargetA: [-4.75, 1.12, -2.6],
    cameraPosB: [-5.65, 1.18, -3.25],
    cameraTargetB: [-4.75, 1.14, -2.6],
    stagingLine: 'Reverse desk-height medium-close shot from window side; watchless Freddie squints at his raised bare left hand flexing fingers and knuckles.',
    ruleGuardrailNote: 'Bare watchless left wrist verified; Freddie raises left hand between face and sunlit desk to study knuckle anatomy.',
    speechMode: 'MOS',
    actors: [FREDDIE_AT_DESK_SEED('study_hand', 'study_hand')],
  },
  {
    shotNumber: 5,
    shotId: 'SC001_SH05',
    cutCode: '04',
    title: 'Kneaded eraser anti-snap-back',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 50,
    legacyMacroFocalMm: 65,
    cameraPosA: [-3.68, 1.26, -1.92],
    cameraTargetA: [-5.15, 0.88, -2.6],
    cameraPosB: [-3.68, 1.26, -1.92],
    cameraTargetB: [-5.1, 0.92, -2.58],
    legacyMacroCameraPos: [-4.32, 1.12, -2.25],
    legacyMacroCameraTarget: [-5.28, 0.78, -2.6],
    stagingLine: 'Medium-close waist-up shot of Freddie pinching gray kneaded eraser, dabbing sketched knuckle joint twice, and lifting clear without placing eraser back down.',
    ruleGuardrailNote: 'Anti-snap-back: gray kneaded eraser stays pinched in right fingers as hand lifts clear — never placed back on desk.',
    speechMode: 'MOS',
    actors: [FREDDIE_AT_DESK_SEED('sit_draw', 'sit_reach')],
  },
  {
    shotNumber: 6,
    shotId: 'SC001_SH06',
    cutCode: '05',
    title: 'Sneeze & downward tissue pitch',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 35,
    cameraPosA: [-3.35, 1.28, -1.65],
    cameraTargetA: [-4.85, 0.98, -2.52],
    cameraPosB: [-3.35, 1.28, -1.65],
    cameraTargetB: [-4.7, 0.86, -2.3],
    stagingLine: 'Locked 3/4 desk medium shot; Freddie sneezes, snatches white tissue from blue box, crumples it, and pitches it downward off-frame toward floor sack.',
    ruleGuardrailNote: 'Desk surface keeps zero loose wadded tissues; crumpled tissue exits downward past bottom-right frame edge.',
    speechMode: 'MOS',
    actors: [FREDDIE_AT_DESK_SEED('sneeze_toss', 'sit_reach', -90, -104)],
  },
  {
    shotNumber: 7,
    shotId: 'SC001_SH07',
    cutCode: '06',
    title: 'Gravity drop into kraft sack',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 35,
    cameraPosA: [-3.35, 0.62, -1.45],
    cameraTargetA: [-4.65, 0.24, -2.05],
    cameraPosB: [-3.35, 0.62, -1.45],
    cameraTargetB: [-4.65, 0.2, -2.05],
    stagingLine: 'Low bedroom floor shot framing open brown kraft grocery sack beside desk chair legs; empty sunlit air at Frame 0 before crumpled white tissue drops straight into sack.',
    ruleGuardrailNote: 'Anti-hover Frame 0: empty sunlit air above open brown kraft sack at t=0; press Play to verify 9.8 m/s² downward drop into sack.',
    hasTissueGravityDrop: true,
    speechMode: 'MOS',
    actors: [FREDDIE_AT_DESK_SEED('sit_reach', 'sit_draw')],
  },
  {
    shotNumber: 8,
    shotId: 'SC001_SH08',
    cutCode: '07',
    title: 'July through casement window',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 50,
    cameraPosA: [-5.15, 1.16, -2.6],
    cameraTargetA: [-7.8, 1.18, -2.6],
    cameraPosB: [-5.2, 1.16, -2.6],
    cameraTargetB: [-7.8, 1.18, -2.6],
    stagingLine: 'Locked 50mm window-sill POV framed cleanly in front of desk chair out open casement window to car-free Maple Street July heat shimmer.',
    ruleGuardrailNote: 'Continuity guard: camera sits at x=-5.15 in front of desk chair (x=-4.75) so chair is never shown empty while Freddie is seated.',
    speechMode: 'V.O.',
    speaker: 'FREDDIE (V.O.)',
    spokenLine: "If you've never spent July in Santa Amelia, California, with a summer head cold and the air conditioner unplugged, take my word for it: you don't breathe air, you chew it.",
    actors: [FREDDIE_AT_DESK_SEED('sit_draw', 'sit_draw')],
  },
  {
    shotNumber: 9,
    shotId: 'SC001_SH09',
    cutCode: '08',
    title: 'Unplugged wall A/C',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 28,
    legacyMacroFocalMm: 85,
    cameraPosA: [-3.55, 1.32, -1.95],
    cameraTargetA: [-6.1, 1.32, -3.45],
    cameraPosB: [-3.55, 1.32, -1.95],
    cameraTargetB: [-6.1, 1.32, -3.45],
    legacyMacroCameraPos: [-4.95, 1.3, -3.1],
    legacyMacroCameraTarget: [-6.12, 1.28, -3.55],
    stagingLine: 'Uninhabited bedroom architectural shot of silent beige wall air conditioner switched OFF with coiled gray cord and dangling two-prong plug beside empty outlet.',
    ruleGuardrailNote: 'Uninhabited architectural insert — zero characters in frame; coiled gray cord & unplugged prongs beside ivory outlet.',
    speechMode: 'V.O.',
    speaker: 'FREDDIE (V.O.)',
    spokenLine: 'Even healthy, air conditioning stuffs me right up.',
    actors: [],
  },
  {
    shotNumber: 10,
    shotId: 'SC001_SH10',
    cutCode: '09',
    title: 'Nightstand sinus medicines',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 35,
    legacyMacroFocalMm: 50,
    cameraPosA: [-2.95, 1.08, -2.45],
    cameraTargetA: [-5.1, 0.68, -4.1],
    cameraPosB: [-2.95, 1.08, -2.45],
    cameraTargetB: [-5.1, 0.68, -4.1],
    legacyMacroCameraPos: [-4.15, 0.9, -3.25],
    legacyMacroCameraTarget: [-5.15, 0.66, -4.12],
    stagingLine: 'Bedroom corner shot framing wooden nightstand beside bed with amber medicine bottles, nasal sprays, and wood-framed Flores family photograph.',
    ruleGuardrailNote: 'Unified dry Freddie V.O. bridges Cuts 07 -> 08 -> 09 without vocal drift; dry studio V.O. only.',
    speechMode: 'V.O.',
    speaker: 'FREDDIE (V.O.)',
    spokenLine: 'Mom says bad sinuses are the one heirloom the Flores family brought intact across the border.',
    actors: [],
  },
  {
    shotNumber: 11,
    shotId: 'SC001_SH11',
    cutCode: '10A',
    title: "Mama's packing room (wide)",
    activeZoneKey: 'fh_hallway_sisters',
    focalMm: 28,
    cameraPosA: [-0.85, 1.5, -1.25],
    cameraTargetA: [0.95, 1.15, -3.15],
    cameraPosB: [-0.85, 1.5, -1.25],
    cameraTargetB: [0.95, 1.15, -3.15],
    stagingLine: 'Locked 28mm wide establishing shot of Irene standing beside open travel suitcase on crocheted bedspread folding pastel blouses.',
    ruleGuardrailNote: 'Establishes Mama packing room & open oak hallway doorway before stepping in to 50mm on SH12.',
    speechMode: 'MOS',
    actors: [
      {
        catalogItemId: 'char_irene_flores',
        displayName: 'Irene Flores (Mother)',
        handle: '@IreneFlores',
        kind: 'human',
        heightM: 1.63,
        tintHex: '#2E476B',
        posA: [0.65, 0, -2.85],
        yawDegA: -25,
        poseA: 'stand',
        posB: [0.65, 0, -2.85],
        yawDegB: -15,
        poseB: 'call_hall',
      },
    ],
  },
  {
    shotNumber: 12,
    shotId: 'SC001_SH12',
    cutCode: '10B',
    title: 'Irene calling down the hall (TB_01)',
    activeZoneKey: 'fh_hallway_sisters',
    focalMm: 50,
    cameraPosA: [-0.45, 1.42, -1.55],
    cameraTargetA: [0.65, 1.28, -2.85],
    cameraPosB: [-0.35, 1.42, -1.65],
    cameraTargetB: [0.6, 1.24, -2.7],
    stagingLine: 'TB_01 Departure: Stepped-in 50mm medium-close shot as Irene turns briskly toward open oak hallway doorway and calls down the hall.',
    ruleGuardrailNote: '2-Shot Natural Threshold Departure (TB_01 -> SC001_SH13); dry on-screen lip-sync Irene.',
    speechMode: 'LIP-SYNC',
    speaker: 'IRENE',
    spokenLine: "Lorene! Leave the Snoopy! Your Aunt Matilda is dying, we're not opening a toy store in Mexico City!",
    actors: [
      {
        catalogItemId: 'char_irene_flores',
        displayName: 'Irene Flores (Mother)',
        handle: '@IreneFlores',
        kind: 'human',
        heightM: 1.63,
        tintHex: '#2E476B',
        posA: [0.65, 0, -2.85],
        yawDegA: -30,
        poseA: 'call_hall',
        posB: [0.58, 0, -2.68],
        yawDegB: -38,
        poseB: 'call_hall',
      },
    ],
  },
  {
    shotNumber: 13,
    shotId: 'SC001_SH13',
    cutCode: '10C',
    title: 'Threshold cat walk across runner',
    activeZoneKey: 'fh_hallway_sisters',
    focalMm: 50,
    cameraPosA: [-0.35, 0.56, -1.15],
    cameraTargetA: [0.45, 0.25, -2.15],
    cameraPosB: [0.05, 0.56, -1.15],
    cameraTargetB: [0.85, 0.25, -2.15],
    stagingLine: 'TB_01 Arrival: Low floor-level 50mm shot of oak doorway sill and sunlit hallway runner as Flores calico cat pads smoothly across threshold.',
    ruleGuardrailNote: 'Press Play: Flores calico cat walks smoothly from Mark A (threshold left) to Mark B across the sunlit hallway runner.',
    speechMode: 'MOS',
    actors: [
      {
        catalogItemId: 'pet_calico_cat',
        displayName: 'Flores Calico Cat',
        handle: '@FloresCalicoCat',
        kind: 'pet',
        heightM: 0.34,
        tintHex: '#D88C4A',
        posA: [-0.1, 0, -2.12],
        yawDegA: 90,
        poseA: 'walk',
        posB: [1.35, 0, -2.05],
        yawDegB: 90,
        poseB: 'walk',
      },
    ],
  },
  {
    shotNumber: 14,
    shotId: 'SC001_SH14',
    cutCode: '10D',
    title: 'Lorene flying Pilot Snoopy (TB_02)',
    activeZoneKey: 'fh_hallway_sisters',
    focalMm: 28,
    cameraPosA: [-1.35, 1.28, -2.05],
    cameraTargetA: [1.35, 1.05, -2.55],
    cameraPosB: [-0.85, 1.28, -2.15],
    cameraTargetB: [1.35, 1.05, -2.75],
    stagingLine: 'TB_02 Departure: Locked 28mm hallway shot with open red suitcase outside sisters doorway as Lorene darts out flying single goggled Aviator Snoopy.',
    ruleGuardrailNote: '2-Shot Natural Threshold Departure (TB_02 -> SC001_SH15); maxSnoopyPlushCount = 1 enforced as Lorene swoops Pilot Snoopy.',
    speechMode: 'MOS',
    actors: [
      {
        catalogItemId: 'char_lorene_flores',
        displayName: 'Lorene Flores (8, Little Sister)',
        handle: '@LoreneFlores',
        kind: 'human',
        heightM: 1.42,
        tintHex: '#E46F61',
        posA: [1.55, 0, -3.25],
        yawDegA: -90,
        poseA: 'fly_snoopy',
        posB: [1.15, 0, -2.25],
        yawDegB: -110,
        poseB: 'fly_snoopy',
      },
    ],
    snoopyOverride: {
      posA: [1.32, 0.96, -3.15],
      yawDegA: -90,
      posB: [0.92, 1.08, -2.2],
      yawDegB: -110,
    },
  },
  {
    shotNumber: 15,
    shotId: 'SC001_SH15',
    cutCode: '11A',
    title: "Sisters' room (Pilot Snoopy hugged)",
    activeZoneKey: 'fh_hallway_sisters',
    focalMm: 28,
    cameraPosA: [0.15, 1.36, -1.95],
    cameraTargetA: [1.55, 1.02, -3.45],
    cameraPosB: [0.25, 1.36, -2.05],
    cameraTargetB: [1.6, 1.02, -3.5],
    stagingLine: 'TB_02 Arrival: Wide 28mm shot inside sisters room as Esperanza folds blouses and Lorene cradles single goggled Aviator Snoopy to her chest.',
    ruleGuardrailNote: 'Retained in hand: Aviator Snoopy stays cradled in Lorene arms through end frame; dry on-screen lip-sync Lorene.',
    speechMode: 'LIP-SYNC',
    speaker: 'LORENE',
    spokenLine: "Just the pilot one, Mama! He's got goggles, he likes airplanes!",
    actors: [
      {
        catalogItemId: 'char_lorene_flores',
        displayName: 'Lorene Flores (8, Little Sister)',
        handle: '@LoreneFlores',
        kind: 'human',
        heightM: 1.42,
        tintHex: '#E46F61',
        posA: [1.25, 0, -3.25],
        yawDegA: -32,
        poseA: 'hold_snoopy',
        posB: [1.25, 0, -3.25],
        yawDegB: -25,
        poseB: 'hold_snoopy',
      },
      {
        catalogItemId: 'char_esperanza_flores',
        displayName: 'Esperanza Flores (15, Sister)',
        handle: '@EsperanzaFlores',
        kind: 'human',
        heightM: 1.58,
        tintHex: '#B97882',
        posA: [2.05, 0, -3.55],
        yawDegA: -45,
        poseA: 'kneel',
        posB: [2.05, 0, -3.55],
        yawDegB: -45,
        poseB: 'kneel',
      },
    ],
    snoopyOverride: {
      posA: [1.18, 0.84, -3.05],
      yawDegA: -32,
      posB: [1.18, 0.88, -3.05],
      yawDegB: -25,
    },
  },
  {
    shotNumber: 16,
    shotId: 'SC001_SH16',
    cutCode: '11B',
    title: 'Pilot Snoopy scooped from red suitcase',
    activeZoneKey: 'fh_hallway_sisters',
    focalMm: 35,
    legacyMacroFocalMm: 50,
    cameraPosA: [0.35, 1.08, -1.65],
    cameraTargetA: [1.65, 0.42, -2.65],
    cameraPosB: [0.35, 1.08, -1.65],
    cameraTargetB: [1.85, 0.88, -2.75],
    legacyMacroCameraPos: [0.85, 0.78, -1.95],
    legacyMacroCameraTarget: [1.65, 0.25, -2.65],
    stagingLine: 'Medium waist-up locked shot keeping Lorene and open red suitcase in frame as she scoops single goggled Aviator Snoopy upward and exits top-right.',
    ruleGuardrailNote: 'Press Play: single Aviator Snoopy lifts smoothly out of open red vinyl suitcase (Mark A) with Lorene upward top-right (Mark B).',
    speechMode: 'MOS',
    actors: [
      {
        catalogItemId: 'char_lorene_flores',
        displayName: 'Lorene Flores (8, Little Sister)',
        handle: '@LoreneFlores',
        kind: 'human',
        heightM: 1.42,
        tintHex: '#E46F61',
        posA: [1.85, 0, -2.85],
        yawDegA: -55,
        poseA: 'kneel',
        posB: [2.15, 0, -3.15],
        yawDegB: -35,
        poseB: 'hold_snoopy',
      },
    ],
    snoopyOverride: {
      posA: [1.65, 0.24, -2.65],
      yawDegA: -20,
      posB: [2.02, 0.92, -3.0],
      yawDegB: -35,
    },
  },
  {
    shotNumber: 17,
    shotId: 'SC001_SH17',
    cutCode: '12',
    title: 'Back to the page (wry smile)',
    activeZoneKey: 'fh_freddie_bedroom',
    focalMm: 50,
    cameraPosA: [-3.45, 1.34, -1.75],
    cameraTargetA: [-4.85, 0.96, -2.62],
    cameraPosB: [-3.45, 1.34, -1.75],
    cameraTargetB: [-5.05, 0.92, -2.65],
    stagingLine: 'Locked 50mm over-shoulder medium-close shot in Freddie bedroom; Freddie glances toward doorway with a wry half-smile, then returns to cross-hatching his knuckle sketch.',
    ruleGuardrailNote: 'Coda bridges straight into Scene 002 (June Santa Amelia High Art Class Flashback); zero readable paper text.',
    speechMode: 'V.O.',
    speaker: 'FREDDIE (V.O.)',
    spokenLine: 'Hands were my hangup. Back in June, before summer vacation let out over at Santa Amelia High, Mister Landesman caught me erasing the same set of knuckles six times.',
    actors: [FREDDIE_AT_DESK_SEED('sit_draw', 'sit_draw', -62, -90)],
  },
];

// ============================================================================
// Pure Cinema Pose Presets, Cubic-Hermite Scrub, Surface Snapping & Undo Ring
// ============================================================================

export interface StagePosePresetSpec {
  id: Exclude<StagePoseId, 'neutral_stand' | 'beat_settle'>;
  label: string;
  shortLabel: string;
  seatedYOffsetFactor: number;
}

export const STAGE_POSE_PRESETS: readonly StagePosePresetSpec[] = [
  { id: 'stand', label: 'Stand', shortLabel: 'Stand', seatedYOffsetFactor: 0 },
  { id: 'sit_draw', label: 'Sit & Draw', shortLabel: 'Sit/Draw', seatedYOffsetFactor: -0.34 },
  { id: 'study_hand', label: 'Study Hand', shortLabel: 'Study Hand', seatedYOffsetFactor: -0.34 },
  { id: 'sit_reach', label: 'Reach / Erase', shortLabel: 'Reach', seatedYOffsetFactor: -0.34 },
  { id: 'sneeze_toss', label: 'Sneeze Toss', shortLabel: 'Sneeze', seatedYOffsetFactor: -0.34 },
  { id: 'call_hall', label: 'Call Hall', shortLabel: 'Call Hall', seatedYOffsetFactor: 0 },
  { id: 'hold_snoopy', label: 'Hold Snoopy', shortLabel: 'Hold Plush', seatedYOffsetFactor: 0 },
  { id: 'fly_snoopy', label: 'Fly Snoopy', shortLabel: 'Fly Plush', seatedYOffsetFactor: 0 },
  { id: 'kneel', label: 'Kneel', shortLabel: 'Kneel', seatedYOffsetFactor: -0.36 },
  { id: 'walk', label: 'Walk', shortLabel: 'Walk', seatedYOffsetFactor: 0 },
];

export function normalizeStagePoseId(
  rawPose?: string | null,
): Exclude<StagePoseId, 'neutral_stand' | 'beat_settle'> {
  switch (rawPose) {
    case 'sit_draw':
    case 'study_hand':
    case 'sit_reach':
    case 'sneeze_toss':
    case 'call_hall':
    case 'hold_snoopy':
    case 'fly_snoopy':
    case 'kneel':
    case 'walk':
      return rawPose;
    default:
      return 'stand';
  }
}

/**
 * Smooth cubic Hermite ease `3t^2 - 2t^3` (`0..1 -> 0..1`) matching ArtCraft keyframe interpolation.
 */
export function computeCubicHermiteScrub(t: number): number {
  const c = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  return c * c * (3 - 2 * c);
}

/**
 * Formats a `24fps` SMPTE timecode `01:MM:SS:FF` for shot `shotIndexZeroBased` at normalized scrub `t` (`0..1`).
 */
export function formatStageSmpteTimecode(
  shotIndexZeroBased: number,
  scrubT: number,
  clipDurationSec = 15,
  fps = 24,
): string {
  const clampedT = Math.max(0, Math.min(1, Number.isFinite(scrubT) ? scrubT : 0));
  const totalFrames = Math.round(clampedT * clipDurationSec * fps);
  const secs = Math.floor(totalFrames / fps);
  const frames = totalFrames % fps;
  const mins = Math.max(0, Math.floor(shotIndexZeroBased)) % 60;
  const hrs = 1 + Math.floor(Math.max(0, shotIndexZeroBased) / 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(
    secs,
  ).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

/**
 * Resolves the `Y` support height when dragging an entity across `(x, z)` so props, plushies,
 * and pets automatically snap onto desks (`0.76m`), beds (`0.52m`), nightstands (`0.58m`), or consoles (`0.74m`),
 * while human characters, vehicles, and base furniture stay grounded on the floor (`0.0m`).
 */
export function resolveSupportSurfaceElevation(params: {
  x: number;
  z: number;
  surfaces?: ReadonlyArray<StageSupportSurfaceRect>;
  entityKind: 'actor_human' | 'actor_pet' | 'prop_furniture' | 'prop_small' | 'vehicle';
}): number {
  if (
    params.entityKind === 'actor_human' ||
    params.entityKind === 'prop_furniture' ||
    params.entityKind === 'vehicle'
  ) {
    return 0;
  }
  let bestY = 0;
  for (const s of params.surfaces ?? []) {
    if (
      params.x >= s.minX &&
      params.x <= s.maxX &&
      params.z >= s.minZ &&
      params.z <= s.maxZ
    ) {
      bestY = Math.max(bestY, s.topY);
    }
  }
  return Number(bestY.toFixed(3));
}

/**
 * Solves the architectural `People: OFF` 5-View Blueprint camera (`top`, `north`, `east`, `south`, `west`)
 * for either the entire multi-room location (`zoneKey === 'all'`) or a single selected room zone.
 */
export function computeBlueprintViewCameraSpec(params: {
  location: StageLocationLayoutSpec;
  zoneKey?: string | 'all';
  angle: BlueprintViewAngleId;
}): {
  pos: [number, number, number];
  target: [number, number, number];
  focalMm: 28 | 35;
  label: string;
} {
  const targetZones =
    params.zoneKey && params.zoneKey !== 'all'
      ? params.location.zones.filter((z) => z.zoneKey === params.zoneKey)
      : params.location.zones;
  const zones = targetZones.length > 0 ? targetZones : params.location.zones;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const z of zones) {
    minX = Math.min(minX, z.centerX - z.widthM * 0.5);
    maxX = Math.max(maxX, z.centerX + z.widthM * 0.5);
    minZ = Math.min(minZ, z.centerZ - z.depthM * 0.5);
    maxZ = Math.max(maxZ, z.centerZ + z.depthM * 0.5);
  }
  const cx = Number.isFinite(minX) ? (minX + maxX) * 0.5 : 0;
  const cz = Number.isFinite(minZ) ? (minZ + maxZ) * 0.5 : 0;
  const cy = 1.18;
  const span = Number.isFinite(minX) ? Math.max(5.2, maxX - minX, maxZ - minZ) : 10;
  const dist = span * 0.78;

  switch (params.angle) {
    case 'top':
      return {
        pos: [Number(cx.toFixed(2)), Number((span * 1.52).toFixed(2)), Number((cz + 0.02).toFixed(2))],
        target: [Number(cx.toFixed(2)), 0, Number(cz.toFixed(2))],
        focalMm: 28,
        label: '1. Top-Down Plan',
      };
    case 'north':
      return {
        pos: [Number(cx.toFixed(2)), Number((cy + 0.16).toFixed(2)), Number((cz + dist * 0.64).toFixed(2))],
        target: [Number(cx.toFixed(2)), cy, Number((cz - dist * 0.34).toFixed(2))],
        focalMm: 35,
        label: '2. North 0°',
      };
    case 'east':
      return {
        pos: [Number((cx - dist * 0.64).toFixed(2)), Number((cy + 0.16).toFixed(2)), Number(cz.toFixed(2))],
        target: [Number((cx + dist * 0.34).toFixed(2)), cy, Number(cz.toFixed(2))],
        focalMm: 35,
        label: '3. East 90°',
      };
    case 'south':
      return {
        pos: [Number(cx.toFixed(2)), Number((cy + 0.16).toFixed(2)), Number((cz - dist * 0.64).toFixed(2))],
        target: [Number(cx.toFixed(2)), cy, Number((cz + dist * 0.34).toFixed(2))],
        focalMm: 35,
        label: '4. South 180°',
      };
    case 'west':
      return {
        pos: [Number((cx + dist * 0.64).toFixed(2)), Number((cy + 0.16).toFixed(2)), Number(cz.toFixed(2))],
        target: [Number((cx - dist * 0.34).toFixed(2)), cy, Number(cz.toFixed(2))],
        focalMm: 35,
        label: '5. West 270°',
      };
  }
}

export interface StageUndoHistoryRing<T> {
  push: (snapshot: T) => void;
  undo: (current: T) => T | null;
  redo: (current: T) => T | null;
  canUndo: () => boolean;
  canRedo: () => boolean;
  size: () => { undoCount: number; redoCount: number };
  clear: () => void;
}

/**
 * Pure bounded `64`-step stage Undo/Redo ring (`craft-history` in-memory snapshot pattern).
 */
export function createStageUndoHistoryRing<T>(maxSteps = 64): StageUndoHistoryRing<T> {
  const cap = Math.max(2, maxSteps);
  const undoStack: string[] = [];
  const redoStack: string[] = [];

  return {
    push(snapshot: T) {
      const encoded = JSON.stringify(snapshot);
      if (undoStack.length > 0 && undoStack[undoStack.length - 1] === encoded) {
        return;
      }
      undoStack.push(encoded);
      if (undoStack.length > cap) {
        undoStack.shift();
      }
      redoStack.length = 0;
    },
    undo(current: T): T | null {
      if (undoStack.length === 0) return null;
      redoStack.push(JSON.stringify(current));
      if (redoStack.length > cap) redoStack.shift();
      const raw = undoStack.pop()!;
      return JSON.parse(raw) as T;
    },
    redo(current: T): T | null {
      if (redoStack.length === 0) return null;
      undoStack.push(JSON.stringify(current));
      if (undoStack.length > cap) undoStack.shift();
      const raw = redoStack.pop()!;
      return JSON.parse(raw) as T;
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    size: () => ({ undoCount: undoStack.length, redoCount: redoStack.length }),
    clear() {
      undoStack.length = 0;
      redoStack.length = 0;
    },
  };
}

// ============================================================================
// 17 Non-Nature Bible Urban, Road, Townscape & Skyline Procedural Corridors
// ============================================================================

function deterministicLocationSeed(key: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1981;
}

export function buildProceduralUrbanCorridorSpec(
  archetype: Exclude<ProceduralWorldArchetypeId, 'nature_multiplane'>,
  seed: number,
  overrides?: Partial<ProceduralUrbanCorridorSpec>,
): ProceduralUrbanCorridorSpec {
  const defaultsByArchetype: Record<
    Exclude<ProceduralWorldArchetypeId, 'nature_multiplane'>,
    Omit<ProceduralUrbanCorridorSpec, 'archetype' | 'seed'>
  > = {
    road_highway: {
      corridorLengthM: 120,
      roadWidthM: 11.5,
      sidewalkWidthM: 1.8,
      buildingBayCount: 4,
      maxStories: 1,
      eraYear: 1981,
      hasUtilityPoles: true,
      hasPalmRows: true,
      hasNeonSignage: false,
      asphaltWetness: 0.08,
      primaryStuccoHex: '#C7B89E',
      secondaryTrimHex: '#5D6C78',
    },
    barrio_street: {
      corridorLengthM: 76,
      roadWidthM: 8.4,
      sidewalkWidthM: 2.4,
      buildingBayCount: 8,
      maxStories: 1,
      eraYear: 1981,
      hasUtilityPoles: true,
      hasPalmRows: true,
      hasNeonSignage: false,
      asphaltWetness: 0.05,
      primaryStuccoHex: '#DDD0BC',
      secondaryTrimHex: '#6A4D36',
    },
    townscape_facade: {
      corridorLengthM: 88,
      roadWidthM: 12.0,
      sidewalkWidthM: 3.2,
      buildingBayCount: 10,
      maxStories: 3,
      eraYear: 1981,
      hasUtilityPoles: true,
      hasPalmRows: true,
      hasNeonSignage: true,
      asphaltWetness: 0.12,
      primaryStuccoHex: '#CFB89E',
      secondaryTrimHex: '#375A75',
    },
    skyline_tarmac: {
      corridorLengthM: 110,
      roadWidthM: 16.0,
      sidewalkWidthM: 4.5,
      buildingBayCount: 12,
      maxStories: 14,
      eraYear: 1981,
      hasUtilityPoles: false,
      hasPalmRows: false,
      hasNeonSignage: true,
      asphaltWetness: 0.18,
      primaryStuccoHex: '#8A95A3',
      secondaryTrimHex: '#2C3E50',
    },
  };

  return {
    archetype,
    seed: seed >>> 0,
    ...defaultsByArchetype[archetype],
    ...overrides,
  };
}

export const NON_NATURE_BIBLE_LOCATION_ARCHETYPES: Readonly<
  Record<string, Exclude<ProceduralWorldArchetypeId, 'nature_multiplane'>>
> = {
  fh_freddie_bedroom: 'barrio_street',
  flores_maple_street: 'barrio_street',
  santa_amelia_downtown: 'townscape_facade',
  callen_law_office: 'townscape_facade',
  grober_chevrolet: 'townscape_facade',
  cortez_menswear: 'townscape_facade',
  harbor_blvd_corridor: 'road_highway',
  pch_coastal_highway: 'road_highway',
  palos_verdes_drive: 'road_highway',
  i405_freeway_corridor: 'road_highway',
  rodeo_drive_beverly_hills: 'townscape_facade',
  signor_guidos_salon: 'townscape_facade',
  lacma_wilshire_plaza: 'skyline_tarmac',
  westwood_psychiatric_clinic: 'skyline_tarmac',
  lax_terminal_2_concourse: 'skyline_tarmac',
  century_city_galactic_tower: 'skyline_tarmac',
  greenwich_village_bleecker: 'townscape_facade',
};

export function inferProceduralWorldArchetype(
  locationKey: string,
  locationHeading: string,
): ProceduralWorldArchetypeId {
  const known = NON_NATURE_BIBLE_LOCATION_ARCHETYPES[locationKey];
  if (known) return known;

  const text = `${locationKey} ${locationHeading}`.toLowerCase();
  if (
    /\b(?:lax|airport|tarmac|jetway|century\s+city|tower|skyscraper|30th\s+floor|boardroom|wilshire|lacma|clinic|hospital)\b/.test(
      text,
    )
  ) {
    return 'skyline_tarmac';
  }
  if (
    /\b(?:highway|freeway|pch|road|boulevard\s+drive|corvette\s+drive|interstate|turnpike|bridge)\b/.test(
      text,
    )
  ) {
    return 'road_highway';
  }
  if (
    /\b(?:downtown|dealership|chevrolet|menswear|rodeo\s+drive|salon|law\s+office|storefront|bleecker|greenwich\s+village|brownstone|colonia\s+roma)\b/.test(
      text,
    )
  ) {
    return 'townscape_facade';
  }
  if (/\b(?:flores|maple\s+street|barrio|bungalow|porch|driveway|neighborhood)\b/.test(text)) {
    return 'barrio_street';
  }
  return 'nature_multiplane';
}

/**
 * Enforces the singleton Aviator Snoopy plush constraint (`maxSnoopyPlushCount = 1`) on any location or shot prop list
 * so two Snoopy dolls can never spawn simultaneously across the connected Flores House stage.
 */
export function enforceSingletonSnoopyPropList(
  props: readonly StagePropPlacement[],
  maxSnoopyPlushCount = 1,
): StagePropPlacement[] {
  let snoopySeen = 0;
  const result: StagePropPlacement[] = [];
  for (const p of props) {
    const isSnoopy =
      Boolean(p.isSingletonSnoopy) ||
      /snoopy/i.test(p.catalogItemId) ||
      /snoopy/i.test(p.label);
    if (isSnoopy) {
      if (snoopySeen >= maxSnoopyPlushCount) {
        continue;
      }
      snoopySeen += 1;
    }
    result.push(p);
  }
  return result;
}

/**
 * Deterministically seeds a `StageLocationLayoutSpec` for any Bible or custom screenplay scene.
 */
export function seedStageLocationForScene(params: {
  sceneNumber: number;
  locationKey?: string;
  sceneHeading: string;
}): StageLocationLayoutSpec {
  const rawHeading = params.sceneHeading || `SCENE ${params.sceneNumber}`;
  const isFloresHouse =
    (params.locationKey && params.locationKey.startsWith('fh_')) ||
    /\bflores\s+(?:house|home|kitchen|bedroom|hallway|porch|living)\b/i.test(rawHeading);

  if (isFloresHouse) {
    return buildFloresHouseConnected4ZoneLayout();
  }

  const cleanKey =
    params.locationKey && params.locationKey.trim().length > 0
      ? params.locationKey.trim()
      : craftSafeFileName(
          rawHeading
            .replace(/^(?:INT\.\/EXT\.|INT\.|EXT\.)\s*/i, '')
            .replace(/\s*-\s*(?:DAY|NIGHT|DUSK|DAWN|CONTINUOUS|MOMENTS LATER).*$/i, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_'),
          `loc_sc${String(params.sceneNumber).padStart(3, '0')}`,
        );

  const worldArchetype = inferProceduralWorldArchetype(cleanKey, rawHeading);
  const isExterior = /^EXT\./i.test(rawHeading.trim());
  const seed = deterministicLocationSeed(cleanKey);

  const mainZone: StageRoomZoneSpec = {
    zoneKey: cleanKey,
    zoneLabel: rawHeading,
    centerX: 0,
    centerZ: 0,
    widthM: isExterior ? 14 : 6.4,
    depthM: isExterior ? 16 : 5.6,
    ceilingHeightM: isExterior ? 3.4 : 2.9,
    wallThicknessM: 0.18,
    wallColorHex: isExterior ? '#C9BCA6' : '#DED4C3',
    floorColorHex: isExterior ? '#6E6B64' : '#856548',
    trimColorHex: '#56412E',
    isExterior,
    portals: [
      {
        portalId: `${cleanKey}_entry_door`,
        wall: 'south',
        offsetMeters: 0,
        widthMeters: 1.05,
        heightMeters: 2.15,
        kind: 'doorway',
        connectsToZoneKey: `${cleanKey}_corridor_threshold`,
        label: `${rawHeading} main entrance doorway threshold`,
      },
      {
        portalId: `${cleanKey}_north_window`,
        wall: 'north',
        offsetMeters: 0,
        widthMeters: 1.8,
        heightMeters: 1.35,
        sillHeightMeters: 0.85,
        kind: 'window',
        label: `${rawHeading} primary daylight window`,
      },
    ],
  };

  const adjoiningThresholdZone: StageRoomZoneSpec = {
    zoneKey: `${cleanKey}_corridor_threshold`,
    zoneLabel: `${rawHeading} — Adjoining Threshold / Approach`,
    centerX: 0,
    centerZ: isExterior ? 11.5 : 4.6,
    widthM: isExterior ? 14 : 5.2,
    depthM: isExterior ? 7.0 : 3.4,
    ceilingHeightM: isExterior ? 3.4 : 2.9,
    wallThicknessM: 0.18,
    wallColorHex: '#D5CABA',
    floorColorHex: '#776D61',
    trimColorHex: '#56412E',
    isExterior: true,
    portals: [
      {
        portalId: `${cleanKey}_threshold_to_main`,
        wall: 'north',
        offsetMeters: 0,
        widthMeters: 1.05,
        heightMeters: 2.15,
        kind: 'doorway',
        connectsToZoneKey: cleanKey,
        label: `Connecting threshold portal into ${rawHeading}`,
      },
    ],
  };

  return {
    locationKey: cleanKey,
    locationName: rawHeading,
    compoundFamilyName: rawHeading.split(/\s*(?:—|–|-)\s*/)[0]?.trim() || rawHeading,
    relatedToLocationKey: null,
    worldArchetype,
    maxSnoopyPlushCount: 1,
    zones: [mainZone, adjoiningThresholdZone],
    fixedProps: [],
    urbanCorridor:
      worldArchetype !== 'nature_multiplane'
        ? buildProceduralUrbanCorridorSpec(worldArchetype, seed)
        : undefined,
  };
}

/**
 * Seeds a default `LockedShotStageRecord` for a shot inside a `StageLocationLayoutSpec`,
 * wiring canonical 135-scene threshold bridges when `isGoldStandardProject` is true.
 */
export function seedDefaultLockedShotStageRecord(params: {
  sceneNumber: number;
  shotNumber: number;
  location: StageLocationLayoutSpec;
  characterNames?: ReadonlyArray<string>;
  stagingHint?: string;
  isGoldStandardProject?: boolean;
  nowIso?: string;
}): LockedShotStageRecord {
  const shotId = `SC${String(params.sceneNumber).padStart(3, '0')}_SH${String(
    params.shotNumber,
  ).padStart(2, '0')}`;

  const sc01Seed =
    params.sceneNumber === 1
      ? SCENE_01_17_STAGE_CUTS.find((c) => c.shotNumber === params.shotNumber)
      : undefined;

  const bridge = params.isGoldStandardProject
    ? lookupCanonicalBibleTransitionBridge(shotId)
    : null;

  const activeZoneKey =
    sc01Seed?.activeZoneKey ??
    bridge?.departureLocationZoneKey ??
    params.location.zones[0]?.zoneKey ??
    params.location.locationKey;

  const zone =
    params.location.zones.find((z) => z.zoneKey === activeZoneKey) ??
    params.location.zones[0]!;

  const camera: StageCameraKeyframeSpec = sc01Seed
    ? {
        focalMm: sc01Seed.focalMm,
        legacyMacroFocalMm: sc01Seed.legacyMacroFocalMm,
        markA: { pos: sc01Seed.cameraPosA, target: sc01Seed.cameraTargetA },
        markB: { pos: sc01Seed.cameraPosB, target: sc01Seed.cameraTargetB },
        legacyMacroMark:
          sc01Seed.legacyMacroCameraPos && sc01Seed.legacyMacroCameraTarget
            ? {
                pos: sc01Seed.legacyMacroCameraPos,
                target: sc01Seed.legacyMacroCameraTarget,
              }
            : undefined,
        cutawayEnabled: true,
        noCutInClampEnabled: true,
      }
    : {
        focalMm: 35,
        markA: {
          pos: [zone.centerX - 1.4, 1.52, zone.centerZ + zone.depthM * 0.42],
          target: [zone.centerX, 1.25, zone.centerZ - 0.3],
        },
        markB: {
          pos: [zone.centerX - 1.1, 1.52, zone.centerZ + zone.depthM * 0.38],
          target: [zone.centerX + 0.15, 1.25, zone.centerZ - 0.35],
        },
        cutawayEnabled: true,
        noCutInClampEnabled: true,
      };

  const actors: StageActorPlacement[] = sc01Seed?.actors
    ? sc01Seed.actors.map((seedActor, idx) => ({
        actorId: `${shotId}_actor_${idx + 1}`,
        catalogItemId: seedActor.catalogItemId,
        displayName: seedActor.displayName,
        handle: seedActor.handle,
        kind: seedActor.kind,
        zoneKey: zone.zoneKey,
        markA: {
          x: seedActor.posA[0],
          y: seedActor.posA[1],
          z: seedActor.posA[2],
          yawDeg: seedActor.yawDegA,
          pose: seedActor.poseA,
        },
        markB: {
          x: seedActor.posB[0],
          y: seedActor.posB[1],
          z: seedActor.posB[2],
          yawDeg: seedActor.yawDegB,
          pose: seedActor.poseB,
        },
        heightM: seedActor.heightM,
        tintHex: seedActor.tintHex,
      }))
    : (params.characterNames ?? [])
        .slice(0, 3)
        .map((rawName, idx) => {
          const matched = searchStageShelfCatalog({
            query: rawName,
            bucket: 'characters',
          })[0];
          const offsetX = (idx - 0.5) * 0.85;
          return {
            actorId: `${shotId}_actor_${idx + 1}`,
            catalogItemId: matched?.id ?? 'char_freddie_1981',
            displayName: matched?.label ?? rawName,
            handle:
              matched?.handle ??
              (`@${rawName.replace(/[^A-Za-z0-9]+/g, '') || 'Character'}` as `@${string}`),
            kind: matched?.kind === 'pet' ? 'pet' : 'human',
            zoneKey: zone.zoneKey,
            markA: {
              x: Number((zone.centerX + offsetX).toFixed(2)),
              y: 0,
              z: Number((zone.centerZ - 0.25).toFixed(2)),
              yawDeg: idx % 2 === 0 ? 15 : -20,
              pose: 'stand',
            },
            markB: {
              x: Number((zone.centerX + offsetX + 0.2).toFixed(2)),
              y: 0,
              z: Number((zone.centerZ - 0.1).toFixed(2)),
              yawDeg: idx % 2 === 0 ? 10 : -15,
              pose: 'stand',
            },
            heightM: matched?.defaultHeightM ?? 1.74,
            tintHex: matched?.tintHex ?? '#4C76A8',
          };
        });

  const baseZoneProps = params.location.fixedProps
    .filter((p) => p.zoneKey === zone.zoneKey || Boolean(p.isSingletonSnoopy))
    .map((prop) => {
      if (prop.isSingletonSnoopy && sc01Seed?.snoopyOverride) {
        return {
          ...prop,
          x: sc01Seed.snoopyOverride.posA[0],
          y: sc01Seed.snoopyOverride.posA[1],
          z: sc01Seed.snoopyOverride.posA[2],
          yawDeg: sc01Seed.snoopyOverride.yawDegA,
          endX: sc01Seed.snoopyOverride.posB[0],
          endY: sc01Seed.snoopyOverride.posB[1],
          endZ: sc01Seed.snoopyOverride.posB[2],
          endYawDeg: sc01Seed.snoopyOverride.yawDegB,
        };
      }
      return prop;
    });

  const modeInfo = classifyShotFlowVideoInputMode({
    shotId,
    candidateBridge: bridge,
    useCanonicalBibleRegistry: Boolean(params.isGoldStandardProject),
  });

  const plainStagingOverrideLine =
    sc01Seed?.stagingLine ??
    params.stagingHint ??
    `${shotId} staged in ${zone.zoneLabel} (${camera.focalMm}mm prime).`;

  return {
    shotId,
    sceneNumber: params.sceneNumber,
    shotNumber: params.shotNumber,
    stageFrameTier: 'threejs_3d_blockout',
    flowInputMode: modeInfo.flowInputMode,
    activeZoneKey: zone.zoneKey,
    camera,
    actors,
    stageProps: enforceSingletonSnoopyPropList(
      baseZoneProps,
      params.location.maxSnoopyPlushCount ?? 1,
    ),
    transitionBridge: modeInfo.validatedBridge,
    flowVoiceCarryoverHandles: [],
    startStageRefRelPath: buildCanonicalStageRefRelPath(params.sceneNumber, params.shotNumber, 'start'),
    endStageRefRelPath: modeInfo.validatedBridge?.arrivalStageRefRelPath,
    plainStagingOverrideLine,
    nanoBananaKeyframePrompt: `Paint ${shotId} (${zone.zoneLabel}) as a 16:9 1980s Studio Ghibli cel-shaded Frame-0 keyframe matching this exact ${camera.focalMm}mm 3D blockout composition: ${plainStagingOverrideLine}`,
    hasTissueGravityDrop: sc01Seed?.hasTissueGravityDrop,
    ruleGuardrailNote: sc01Seed?.ruleGuardrailNote,
    spokenDialoguePreview: sc01Seed
      ? {
          speechMode: sc01Seed.speechMode,
          speaker: sc01Seed.speaker,
          line: sc01Seed.spokenLine,
        }
      : undefined,
    lockedAtIso: params.nowIso ?? new Date().toISOString(),
  };
}

/**
 * Serializes a scene's `StageLocationLayoutSpec` + locked shots into a `storytold/artcraft` `Stage3D`
 * scene hierarchy (`07_ARTCRAFT_NATIVE/Scenes/SC<NNN>_ArtCraft_Stage3D.json`).
 */
export function serializeArtCraftStage3dJson(params: {
  sceneNumber: number;
  location: StageLocationLayoutSpec;
  lockedShots: ReadonlyArray<LockedShotStageRecord>;
}): ArtCraftStage3dObjectJson {
  const scCode = `SC${String(params.sceneNumber).padStart(3, '0')}`;

  const zoneNodes: ArtCraftStage3dObjectJson[] = params.location.zones.map((zone) => ({
    uuid: `${scCode}_zone_${zone.zoneKey}`,
    type: 'Group',
    name: `Zone_${zone.zoneKey}`,
    position: [zone.centerX, 0, zone.centerZ],
    rotationEulerRad: [0, 0, 0],
    scale: [1, 1, 1],
    userData: {
      zoneKey: zone.zoneKey,
      zoneLabel: zone.zoneLabel,
      widthM: zone.widthM,
      depthM: zone.depthM,
      ceilingHeightM: zone.ceilingHeightM,
      portalCount: zone.portals.length,
      isExterior: Boolean(zone.isExterior),
    },
  }));

  const propNodes: ArtCraftStage3dObjectJson[] = enforceSingletonSnoopyPropList(
    params.location.fixedProps,
    params.location.maxSnoopyPlushCount ?? 1,
  ).map((prop) => ({
    uuid: `${scCode}_prop_${prop.propId}`,
    type: 'Mesh',
    name: prop.label,
    position: [prop.x, prop.y, prop.z],
    rotationEulerRad: [0, (prop.yawDeg * Math.PI) / 180, 0],
    scale: [prop.widthM, prop.heightM, prop.depthM],
    userData: {
      catalogItemId: prop.catalogItemId,
      handle: prop.handle ?? null,
      zoneKey: prop.zoneKey,
      colorHex: prop.colorHex,
      isSingletonSnoopy: Boolean(prop.isSingletonSnoopy),
    },
  }));

  const cameraNodes: ArtCraftStage3dObjectJson[] = params.lockedShots.map((shot) => ({
    uuid: `${shot.shotId}_camera`,
    type: 'PerspectiveCamera',
    name: `${shot.shotId}_Cam_${shot.camera.focalMm}mm`,
    position: [...shot.camera.markA.pos],
    rotationEulerRad: [0, 0, 0],
    scale: [1, 1, 1],
    userData: {
      shotId: shot.shotId,
      focalMm: shot.camera.focalMm,
      stageFrameTier: shot.stageFrameTier,
      flowInputMode: shot.flowInputMode,
      activeZoneKey: shot.activeZoneKey,
      startStageRefRelPath: shot.startStageRefRelPath,
      transitionArrivalShotId: shot.transitionBridge?.arrivalShotId ?? null,
    },
  }));

  const keyLightNode: ArtCraftStage3dObjectJson = {
    uuid: `${scCode}_sun_key_light`,
    type: 'DirectionalLight',
    name: 'KeySunDirectionalLight',
    position: [12, 18, 10],
    rotationEulerRad: [-0.75, 0.52, 0],
    scale: [1, 1, 1],
    userData: {
      colorRgbHex: params.location.backdropBinding
        ? `rgb(${params.location.backdropBinding.sunRgb.join(',')})`
        : '#FFF1D6',
      intensity: 2.2,
    },
  };

  const hemiFillNode: ArtCraftStage3dObjectJson = {
    uuid: `${scCode}_sky_hemi_fill`,
    type: 'HemisphereLight',
    name: 'CoolSkyHemisphereFill',
    position: [0, 10, 0],
    rotationEulerRad: [0, 0, 0],
    scale: [1, 1, 1],
    userData: {
      skyHex: '#B9D6F2',
      groundHex: '#6F5B48',
      intensity: 0.85,
    },
  };

  return {
    uuid: `${scCode}_artcraft_stage3d_root`,
    type: 'Scene',
    name: `${scCode}_${params.location.locationKey}`,
    position: [0, 0, 0],
    rotationEulerRad: [0, 0, 0],
    scale: [1, 1, 1],
    userData: {
      schema: 'artcraft.stage3d.v1',
      sceneNumber: params.sceneNumber,
      locationKey: params.location.locationKey,
      worldArchetype: params.location.worldArchetype,
      relatedToLocationKey: params.location.relatedToLocationKey ?? null,
      backdropClusterId: params.location.backdropBinding?.clusterId ?? null,
    },
    children: [keyLightNode, hemiFillNode, ...zoneNodes, ...propNodes, ...cameraNodes],
  };
}
