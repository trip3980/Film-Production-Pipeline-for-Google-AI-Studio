// SPDX-License-Identifier: Apache-2.0
import {
  CHARACTER_REFERENCE_BIBLE,
  MASTER_LOCATION_BIBLE,
  MOVIE_BIBLE_ENGINEERING_PROTOCOL,
  SCREENPLAY_135_SCENES,
  type ApprovedSceneLockSpec,
  type ScreenplaySceneSpec,
} from './movieBibleData';
import {
  resolveCharacterReferenceEntry,
  resolvePropReferencePath,
  resolveRoomReferencePath,
} from './referenceManifest';
import { assertLinearChronologicalOrder } from './pipelineRules';
import {
  type PlanMode,
  compileSceneShotList,
  resolveDefaultPlanMode,
} from './cinematographyCompiler';

export type AssetReuseStatus = 'REUSED_LOCKED' | 'DELTA_TO_GENERATE';

export interface ResolvedAssetDelta {
  assetKind: 'room' | 'character' | 'prop';
  refId: string;
  filePath: string;
  status: AssetReuseStatus;
  inheritedFromScene: number | null;
  reason: string;
}

export interface LinearQueueCutItem {
  queueIndex: number;
  cutId: string;
  title: string;
  singleKeyframeRef: string;
  outputClipPath: string;
}

export interface SceneAssetResolution {
  sceneNumber: number;
  sceneTitle: string;
  slugline: string;
  locationKey: string;
  planMode: PlanMode;
  room: ResolvedAssetDelta;
  characters: ResolvedAssetDelta[];
  props: ResolvedAssetDelta[];
  reusedLockedCount: number;
  deltaToGenerateCount: number;
  linearQueueCutIds: string[];
  linearQueueItems: LinearQueueCutItem[];
  readyForLinearShotQueue: boolean;
}

export interface FlowIngredientSpec {
  handle: `@${string}`;
  refId: string;
  kind: 'character' | 'scene' | 'prop';
  label: string;
  pdfName: string;
  pdfPage: number;
  filePath: string;
  visualDescriptor: string;
  negativeSurfaceLock: string;
  characterKey?: string;
  speakerId?: string;
  watchAllowed?: boolean;
}

export interface ChronologicalSceneRoadmap {
  sceneNumber: number;
  act: string;
  era: string;
  pages: string;
  slugline: string;
  title: string;
  locationKey: string;
  freddieWatchAllowed: boolean;
  isNocturnalFloresHouse: boolean;
  isDaytimeFloresHouse: boolean;
  primarySceneIngredient: FlowIngredientSpec;
  subRoomSceneIngredients: FlowIngredientSpec[];
  characterIngredients: FlowIngredientSpec[];
  propIngredients: FlowIngredientSpec[];
  allSceneIngredients: FlowIngredientSpec[];
}

export function resolveScreenplaySceneByNumber(sceneNumber: number): ScreenplaySceneSpec {
  const found = SCREENPLAY_135_SCENES.find((s) => s.sceneNumber === sceneNumber);
  if (!found) {
    throw new Error(
      `Scene number ${sceneNumber} not found in movie_bible_135.json (valid range 1..135).`,
    );
  }
  return found;
}

const FLORES_HOUSE_LOCATION_KEYS = new Set<string>([
  'fh_freddie_bedroom',
  'fh_hallway_sisters',
  'fh_kitchen',
  'fh_living_porch_drive',
]);

const NOCTURNAL_PAJAMA_SCENES = new Set<number>([13, 16, 17, 18, 19, 20, 21]);

const ROOM_INGREDIENT_BY_REF: Record<
  string,
  { handle: `@${string}`; label: string; pdfPage: number; negativeLock: string }
> = {
  'fh-freddie-bedroom-4walls-01': {
    handle: '@Flores_Bedroom_01',
    label: "Flores House — Freddie's Bedroom (1981)",
    pdfPage: 1,
    negativeLock:
      'single-story 1981 plaster bedroom, unplugged wall A/C cord, empty uncovered wall outlet, zero glowing digital displays',
  },
  'fh-hallway-sisters-4walls-01': {
    handle: '@Flores_Hallway_Sisters_01',
    label: 'Flores House — Hallway, Bathroom & Sisters Bedroom',
    pdfPage: 2,
    negativeLock:
      'single-story oak hallway with zero stairs, single goggled white plush aviator beagle only',
  },
  'fh-kitchen-4walls-01': {
    handle: '@Flores_Kitchen_01',
    label: "Flores House — Family Kitchen & Captain's Chair",
    pdfPage: 3,
    negativeLock:
      'five-chair oak table with four armless side chairs and single curved-arm wooden Captain Chair at head, 1981 analog appliances only',
  },
  'fh-porch-driveway-ext-01': {
    handle: '@Flores_Porch_Driveway_01',
    label: 'Flores House — Front Porch, Sala & Maple Street Driveway',
    pdfPage: 4,
    negativeLock:
      'one-story 1981 Santa Amelia stucco bungalow under jacaranda shade, period pre-1981 vehicles only',
  },
  'loc-sa-high-art-room-01': {
    handle: '@Santa_Amelia_Art_Room_01',
    label: 'Santa Amelia High School — Art Room (June 1981)',
    pdfPage: 5,
    negativeLock:
      '1981 public high-school art room, scarred Formica tables, cracked plaster Roman foot cast, zero legible printed poster text',
  },
  'loc-mexico-historical-memory-01': {
    handle: '@Historical_Memory_Tableau_01',
    label: 'Historical Memory Tableaux — Mexico City / 1955 Lawn / 1969 Watts Spires',
    pdfPage: 6,
    negativeLock: 'period historical architecture and foliage only, zero modern post-1980 fixtures',
  },
  'loc-lax-flight245-01': {
    handle: '@LAX_Flight245_Cabin_01',
    label: 'LAX Terminal 2, Flight 245 Cabin & Valley of Mexico Nocturnal Ridge',
    pdfPage: 7,
    negativeLock:
      '1981 tri-jet cabin upholstery and oval windows, restrained framing without sensational crash debris',
  },
  'loc-tilda-mexico-house-01': {
    handle: '@Tilda_Mexico_Courtyard_01',
    label: "Aunt Tilda's Courtyard House & Panteon Familiar (Mexico City)",
    pdfPage: 8,
    negativeLock: 'colonial stone courtyard and misty cypress cemetery, zero legible gravestone text',
  },
  'loc-callen-law-office-01': {
    handle: '@Callen_Probate_Office_01',
    label: "John J. Callen's Probate Law Office (Downtown Santa Amelia)",
    pdfPage: 9,
    negativeLock:
      '1920s brick suite kept intact to 1981, heavy mahogany desk, brass clock, zero computers',
  },
  'loc-laras-drivein-01': {
    handle: '@Laras_DriveIn_01',
    label: "Lara's Drive-In Neon Booths & Asphalt Lot (1981)",
    pdfPage: 10,
    negativeLock: 'pink-and-turquoise 1981 neon, red vinyl booths, zero legible menu typography',
  },
  'loc-grober-chevrolet-01': {
    handle: '@Grober_Chevrolet_01',
    label: 'Grober Chevrolet Showroom, Office & Harbor Blvd Lot',
    pdfPage: 11,
    negativeLock:
      'waxed terrazzo showroom with canary-yellow Stingray and snapping lot pennants, zero readable price decals',
  },
  'loc-santa-amelia-downtown-01': {
    handle: '@Santa_Amelia_Downtown_01',
    label: "Santa Amelia Downtown — Bank, Cortez Men's Wear, Pawn Shop & Alley",
    pdfPage: 12,
    negativeLock: '1981 barrio downtown storefronts and brass bank teller grill, zero legible signage',
  },
  'loc-palacio-san-martin-01': {
    handle: '@Palacio_San_Martin_01',
    label: 'Palacio Nacional — Colonnade, State Salon & Study',
    pdfPage: 13,
    negativeLock: 'neoclassical limestone colonnades above tropical harbor with three lit oil derricks',
  },
  'loc-valverde-gates-quad-01': {
    handle: '@Valverde_Gates_Quad_01',
    label: 'Valverde Academy — Main Gates, Eucalyptus Quad & Brice Walkway',
    pdfPage: 14,
    negativeLock: 'coastal Palos Verdes prep campus, peeling silver eucalyptus bark, cast-iron lamps',
  },
  'loc-valverde-schuler-office-01': {
    handle: '@Valverde_Schuler_Office_01',
    label: "Valverde Academy — Dean Schuler's Office & Admin Corridor",
    pdfPage: 15,
    negativeLock: 'twin glare windows behind shadowed oak desk, unpadded wooden hot-seat chair',
  },
  'loc-harbour-house-common-01': {
    handle: '@Harbour_House_Common_01',
    label: 'Harbour House — Cedar Foyer, Dining Room & Service Pantry',
    pdfPage: 16,
    negativeLock: 'cedar-and-glass lodge foyer, candlelit dining room, stainless commercial pantry',
  },
  'loc-harbour-house-room208-01': {
    handle: '@Harbour_Room_208_01',
    label: 'Harbour House — Room 208 Split Dorm (Freddie & Roddie)',
    pdfPage: 17,
    negativeLock:
      'hospital-bare twin bed on left half versus rosewood wall unit, swivel CRT TV, and alpaca fur bed on right half',
  },
  'loc-harbour-house-room204-01': {
    handle: '@Harbour_Room_204_01',
    label: "Harbour House — Room 204 (Lenny's Moog & Rosewood Chess Sanctum)",
    pdfPage: 18,
    negativeLock:
      'analog 1981 modular Moog patch cords and inlaid rosewood chess board surrounded by laundry drifts',
  },
  'loc-valverde-seminar-rooms-01': {
    handle: '@Valverde_Seminar_Rooms_01',
    label: 'Valverde Academy — Math Slate Room, Humanities & 16mm Little Theater',
    pdfPage: 19,
    negativeLock: 'green slate chalkboard without legible English words, oak seminar table, brass clock',
  },
  'loc-valverde-life-studio-01': {
    handle: '@Valverde_Life_Studio_01',
    label: 'Valverde Arts Building — North-Light Life Drawing Studio',
    pdfPage: 20,
    negativeLock:
      'thirty-foot north glass wall, twenty wooden easels around timber dais, stacked oil canvases',
  },
  'loc-levinson-pavilion-01': {
    handle: '@Levinson_Pavilion_01',
    label: 'Benjamin Levinson Theater Pavilion & Ocean Terrace',
    pdfPage: 21,
    negativeLock: 'glowing paper lanterns inside timbered glass pavilion above moonlit coastal surf',
  },
  'loc-beverly-hills-rodeo-01': {
    handle: '@Beverly_Hills_Rodeo_01',
    label: "Beverly Hills — Rodeo Drive, Guido's, Lorenzo's, Le Bistro & Hilton Pool",
    pdfPage: 22,
    negativeLock: '1981 palm-lined Rodeo luxury marble, gilded three-way tailor mirror, lit turquoise pool',
  },
  'loc-galactic-century-city-01': {
    handle: '@Galactic_Century_City_01',
    label: 'Galactic Pictures Walnut Boardroom & Hollywood Videoworks Soundstage',
    pdfPage: 23,
    negativeLock: 'forty-foot walnut boardroom table thirty stories above Century City, 1982 analog stage gear',
  },
  'loc-bel-air-rosenfeld-01': {
    handle: '@BelAir_Rosenfeld_Estate_01',
    label: 'Rosenfeld Bel-Air Mansion, I-405 Freeway & Westwood Clinic (1976–1977)',
    pdfPage: 24,
    negativeLock: 'cantilevered glass-and-travertine conservatory with Steinway grand above pool torches',
  },
  'loc-coastal-lacma-bluffs-01': {
    handle: '@Coastal_LACMA_Bluffs_01',
    label: 'Pacific Coast Highway, LACMA Rivera Gallery & Palisades Bluffs',
    pdfPage: 25,
    negativeLock: 'cool travertine museum wall with monumental quarrymen mural, golden-hour coastal bluffs',
  },
  'loc-simpson-view-park-01': {
    handle: '@Simpson_View_Park_01',
    label: 'Simpson Residence (View Park) & UCLA Law Moot Court',
    pdfPage: 26,
    negativeLock: 'Paul R. Williams mid-century View Park residence, mahogany study with eight portraits',
  },
  'loc-high-sierras-395-01': {
    handle: '@High_Sierras_395_01',
    label: 'Highway 395, Mammoth Bear Lodge Cabin Four & Sierra Granite Overlook',
    pdfPage: 27,
    negativeLock: 'rustic pine cabin by glass-still alpine lake and jagged Eastern Sierra granite wall',
  },
  'loc-nyc-village-league-01': {
    handle: '@NYC_Village_Walkup_01',
    label: 'New York City — Art Students League, Bleecker Stoop & Greenwich Village Walk-Up',
    pdfPage: 28,
    negativeLock:
      'whitewashed third-floor Greenwich Village walk-up with zero television set, open sycamore window, drawing board',
  },
  'fh-window-pov-01': {
    handle: '@Flores_Window_POV_01',
    label: 'Flores House — Casement Window Sightline Across Summer Lawn (Chair-Free POV)',
    pdfPage: 29,
    negativeLock: 'chair-free POV framed strictly past the desk chair onto sunlit Maple Street lawn',
  },
  'fh-mamas-bedroom-4walls-01': {
    handle: '@Flores_Parents_Bedroom_01',
    label: "Flores House — Parents' Bedroom with Crocheted Bedspread",
    pdfPage: 30,
    negativeLock: 'crocheted white double bedspread, brass crucifix, open hardshell suitcase',
  },
  'fh-hallway-4walls-01': {
    handle: '@Flores_Hallway_01',
    label: 'Flores House — Polished Oak Bedroom Hallway Threshold',
    pdfPage: 31,
    negativeLock: 'single-story polished oak hallway with zero staircases and warm doorway light',
  },
  'fh-sisters-bedroom-4walls-01': {
    handle: '@Flores_Sisters_Bedroom_01',
    label: "Flores House — Sisters' Twin-Bed Bedroom",
    pdfPage: 32,
    negativeLock: 'twin beds, plush beagle shelf with single aviator plush in suitcase, zero legible poster text',
  },
};

export function resolveSceneRoomIngredient(canonicalRoomRef: string): FlowIngredientSpec {
  const meta = ROOM_INGREDIENT_BY_REF[canonicalRoomRef] ?? {
    handle: '@Scene_Location_Plate_01' as `@${string}`,
    label: canonicalRoomRef,
    pdfPage: 1,
    negativeLock: 'hand-painted 1981 Studio Ghibli watercolor-gouache background plate, zero 3D parallax',
  };
  const locEntry = Object.values(MASTER_LOCATION_BIBLE).find(
    (l) => l.canonicalRoomRef === canonicalRoomRef,
  );
  return {
    handle: meta.handle,
    refId: canonicalRoomRef,
    kind: 'scene',
    label: meta.label,
    pdfName: 'SceneAndLocationReferenceSheets.pdf',
    pdfPage: meta.pdfPage,
    filePath: resolveRoomReferencePath(canonicalRoomRef),
    visualDescriptor:
      locEntry?.architectureAndLighting ??
      `${meta.label} painted in warm 1980s Studio Ghibli poster-color gouache`,
    negativeSurfaceLock: meta.negativeLock,
  };
}

function toCleanPascalHandle(prefix: string, rawId: string): `@${string}` {
  const cleaned = rawId
    .replace(/^(?:fh-prop-|fh-|prop-|look-)/i, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join('_');
  return `@${prefix}${cleaned}` as `@${string}`;
}

const SPECIAL_PROP_INGREDIENTS: Record<
  string,
  { handle: `@${string}`; label: string; pdfName: string; pdfPage: number; descriptor: string }
> = {
  'fh-aviator-snoopy-01': {
    handle: '@Aviator_Snoopy_01',
    label: 'Goggled White Plush Pilot Beagle (Single Toy Continuity Lock)',
    pdfName: 'LoreneFloresCharacterReferenceSheets.pdf',
    pdfPage: 5,
    descriptor:
      'single small white plush beagle wearing a brown leatherette aviator cap, tiny tinted flight goggles, and a red knit scarf',
  },
  'look-aviator-snoopy-01': {
    handle: '@Aviator_Snoopy_01',
    label: 'Goggled White Plush Pilot Beagle (Single Toy Continuity Lock)',
    pdfName: 'LoreneFloresCharacterReferenceSheets.pdf',
    pdfPage: 5,
    descriptor:
      'single small white plush beagle wearing a brown leatherette aviator cap, tiny tinted flight goggles, and a red knit scarf',
  },
  'fh-vine-charcoal-sketch-01': {
    handle: '@Charcoal_Forearm_Sheet_01',
    label: 'Vine Charcoal Working-Forearm Study Sheet on Cream Paper',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 1,
    descriptor:
      'taped cream drawing paper covered with tonal vine-charcoal studies of working mechanic forearms and knuckles with zero written words',
  },
  'prop-savon-pasteup-board-01': {
    handle: '@SavOn_Pasteup_Board_01',
    label: 'Commercial Display-Ad Paste-Up Layout Board (Non-Textual Blocks)',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 2,
    descriptor:
      'blue-lined commercial paste-up Bristol board ruled with tonal graphic layout blocks and zero legible lettering',
  },
  'fh-captains-chair-01': {
    handle: '@Captains_Chair_01',
    label: "Jose's Curved-Arm Wooden Captain's Chair",
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 3,
    descriptor:
      'warm polished oak curved-arm Captain Chair positioned at the head of the scarred Flores kitchen table',
  },
  'fh-kraft-jar-glass-01': {
    handle: '@Kraft_Jar_Glass_01',
    label: 'Saved Kraft Cheese-Spread Drinking Glass & Porcelain Saucer',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 4,
    descriptor:
      'clear repurposed glass tumbler filled with cold milk beside a porcelain saucer holding an untouched square of iced coffee cake',
  },
  'prop-callen-10th-watch-01': {
    handle: '@Callen_10th_Watch_01',
    label: "Freddie's Scratched 10th-Birthday Stainless Wristwatch (Scenes 28+)",
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 5,
    descriptor:
      'small brushed stainless-steel mechanical wristwatch with a faint diagonal scratch across the acrylic crystal and worn leather strap',
  },
  'prop-probate-folders-01': {
    handle: '@Probate_Folders_01',
    label: 'Thick Manila Probate Estate Folders & Brass Desk Clock',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 6,
    descriptor:
      'paired legal-size manila probate folders tied with red tape resting beside a heavy brass attorney desk clock',
  },
  'prop-yellow-corvette-01': {
    handle: '@Yellow_Corvette_Stingray_01',
    label: 'Canary-Yellow 1981 Chevrolet Corvette Stingray Coupe',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 7,
    descriptor:
      'gleaming canary-yellow 1981 Corvette Stingray coupe with chrome-trimmed rally wheels and tan leather bucket seats',
  },
  'prop-freddie-charcoal-portfolio-01': {
    handle: '@Freddie_Charcoal_Portfolio_01',
    label: "Freddie's Tied Black Pressboard Charcoal Anatomy Portfolio",
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 8,
    descriptor:
      'large black ribbon-tied pressboard artist portfolio opening onto bold vine-charcoal life-drawing studies',
  },
  'prop-palette-knife-01': {
    handle: '@Studio_Palette_Knife_01',
    label: "Schwartzberg's Paint-Scarred Steel Palette Knife & Oil Tubes",
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 9,
    descriptor:
      'flexible diamond-blade steel painting knife wiped clean beside crumpled linseed oil pigment tubes',
  },
  'prop-captains-chair-oil-canvas-01': {
    handle: '@Captains_Chair_Oil_Canvas_01',
    label: "Oil Painting of Jose's Mechanic Hands on the Captain's Chair",
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 10,
    descriptor:
      'luminous stretched linen oil canvas depicting corded mechanic hands resting calmly on the curved oak arms of the Captain Chair',
  },
  'prop-natalie-cream-letter-01': {
    handle: '@Natalie_Cream_Letter_01',
    label: "Natalie's Folded Cream Stationery Letter & Yellow Manuscript Stack",
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 11,
    descriptor:
      'folded cream stationery sheets resting atop a thick stack of handwritten yellow legal-pad pages without legible words',
  },
  'look-aviator-snoopy-cabin-02': {
    handle: '@Aviator_Snoopy_Cabin_02',
    label: 'Flight 245 Nocturnal Cabin — Goggled White Plush Pilot Beagle (Aviator Snoopy 02)',
    pdfName: 'LoreneFloresCharacterReferenceSheets.pdf',
    pdfPage: 6,
    descriptor:
      'single small white plush beagle wearing a brown leatherette aviator cap, tiny tinted flight goggles, and red knit scarf illuminated in dim nocturnal aircraft cabin light',
  },
  'prop-portrait-wilfredo-matilda-01': {
    handle: '@Portrait_Wilfredo_Matilda_01',
    label: 'Framed Sepia Portrait of Abuelo Wilfredo & Tia Matilda (Memory Anchor)',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 12,
    descriptor:
      'warm wood-framed sepia portrait photograph of dignified Mexican lawyer Wilfredo beside ramrod-straight young Matilda with painterly non-textual mat border',
  },
  'prop-portrait-flores-family-01': {
    handle: '@Portrait_Flores_Family_01',
    label: 'Wood-Framed Flores Family Portrait on Nightstand / Mantel',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 13,
    descriptor:
      'small warm oak-framed 1980 studio portrait of the five smiling Flores family members rendered in painterly cel brushwork without text',
  },
  'prop-portrait-castillo-01': {
    handle: '@Portrait_Castillo_Official_01',
    label: 'Framed Official State Portrait of Generalissimo Castillo',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 14,
    descriptor:
      'gilt-framed formal oil portrait of silver-templed Latin American head of state Castillo in dark bespoke wool suit and sash',
  },
  'prop-portrait-simpson-study-01': {
    handle: '@Portrait_Simpson_Study_01',
    label: 'Arthur Simpson Mahogany Study — Framed Heirloom Portrait Study',
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 15,
    descriptor:
      'unmounted archival sepia and monochrome family portrait study resting in warm mahogany study lamp light with zero readable caption text',
  },
};

export function resolvePropIngredient(propRefId: string, indexHint = 0): FlowIngredientSpec {
  const special = SPECIAL_PROP_INGREDIENTS[propRefId];
  if (special) {
    return {
      handle: special.handle,
      refId: propRefId,
      kind: 'prop',
      label: special.label,
      pdfName: special.pdfName,
      pdfPage: special.pdfPage,
      filePath: resolvePropReferencePath(propRefId),
      visualDescriptor: special.descriptor,
      negativeSurfaceLock: 'crisp 2D hand-painted cel prop detail, zero legible printed text, zero floating artifacts',
    };
  }
  const handle = toCleanPascalHandle('Prop_', propRefId);
  return {
    handle,
    refId: propRefId,
    kind: 'prop',
    label: `Canonical Prop Sheet (${propRefId})`,
    pdfName: 'PropsAndVehiclesReferenceSheets.pdf',
    pdfPage: 12 + (indexHint % 12),
    filePath: resolvePropReferencePath(propRefId),
    visualDescriptor: `1981 hand-drawn Studio Ghibli cel prop reference for ${propRefId.replace(/[-_]+/g, ' ')} with authentic period patina`,
    negativeSurfaceLock: 'zero legible English text or modern digital elements',
  };
}

function resolveFreddieIngredientForScene(scene: ScreenplaySceneSpec): FlowIngredientSpec {
  const n = scene.sceneNumber;
  const pdfName = 'AlfredoFreddieFloresCharacterReferenceSheets.pdf';

  // Childhood flashbacks (strictly watchless)
  if (n === 9) {
    return {
      handle: '@Freddie_Child_1969_06',
      refId: 'look-freddie-child-memory-01',
      kind: 'character',
      label: 'Freddie Flores — Age 5 at Watts Towers (1969 Look 06)',
      pdfName,
      pdfPage: 6,
      filePath: 'public/references/characters/look-freddie-child-memory-01.png',
      visualDescriptor:
        '5-year-old Mexican-American boy with wide observant dark eyes and dark hair wearing a striped cotton T-shirt, cuffed denim jeans, small canvas sneakers, and a bare watchless left wrist',
      negativeSurfaceLock: 'bare watchless left wrist, zero wristwatch, 1-character turnaround accuracy',
      characterKey: 'freddie_child',
      speakerId: 'freddie',
      watchAllowed: false,
    };
  }
  if (scene.characterKeys.includes('freddie_child') || n === 29 || n === 84 || n === 113) {
    return {
      handle: '@Freddie_Child_1970s_07',
      refId: 'look-freddie-child-memory-01',
      kind: 'character',
      label: 'Freddie Flores — Young Boy 1970s Memory (Look 07)',
      pdfName,
      pdfPage: 7,
      filePath: 'public/references/characters/look-freddie-child-memory-01.png',
      visualDescriptor:
        'young Mexican-American boy with observant dark eyes and neatly combed dark hair wearing a striped cotton T-shirt, cuffed denim jeans, canvas sneakers, and a bare watchless left wrist',
      negativeSurfaceLock: 'bare watchless left wrist, zero wristwatch',
      characterKey: 'freddie_child',
      speakerId: 'freddie',
      watchAllowed: false,
    };
  }

  // Scene 2: June 1981 Santa Amelia High Art Room Flashback (watchless)
  if (n === 2) {
    return {
      handle: '@Freddie_June_Plaid_02',
      refId: 'look-freddie-02-june-plaid',
      kind: 'character',
      label: 'Freddie Flores — June 1981 Art Room Rolled Plaid Shirt (Look 02, Watchless)',
      pdfName,
      pdfPage: 2,
      filePath: 'public/references/characters/look-freddie-02-june-plaid.png',
      visualDescriptor:
        '17-year-old lean five-foot-ten Mexican-American teenage boy with observant dark eyes, neat dark ducktail hair, rolled-sleeve summer cotton plaid overshirt unbuttoned over a white T-shirt, faded jeans, scuffed canvas sneakers, and a bare watchless left wrist',
      negativeSurfaceLock: 'bare watchless left wrist with zero wristwatch, charcoal-smudged drawing fingers',
      characterKey: 'freddie_barrio',
      speakerId: 'freddie',
      watchAllowed: false,
    };
  }

  // Scenes 13 & 16-21: Nocturnal July 1981 Pajamas (watchless)
  if (NOCTURNAL_PAJAMA_SCENES.has(n)) {
    return {
      handle: '@Freddie_Night_Pajamas_04',
      refId: 'look-freddie-04-night-pajamas',
      kind: 'character',
      label: 'Freddie Flores — July 1981 Nocturnal Cotton Pajamas (Look 04, Watchless)',
      pdfName,
      pdfPage: 4,
      filePath: 'public/references/characters/look-freddie-04-night-pajamas.png',
      visualDescriptor:
        '17-year-old lean five-foot-ten Mexican-American teenage boy with observant dark eyes and tousled dark hair wearing pale-blue cotton sleep pajama shirt and drawstring pajama trousers, bare feet, and a bare watchless left wrist',
      negativeSurfaceLock: 'bare watchless left wrist with zero wristwatch, zero daytime shoes or jacket',
      characterKey: 'freddie_barrio',
      speakerId: 'freddie',
      watchAllowed: false,
    };
  }

  // Scenes 26-27: Mexico City Funeral Mourning Suit (watchless)
  if (n === 26 || n === 27 || scene.characterKeys.includes('freddie_suit')) {
    return {
      handle: '@Freddie_Mourning_Suit_05',
      refId: 'look-freddie-17-mourning-suit-01',
      kind: 'character',
      label: 'Freddie Flores — July 1981 Mexico City Mourning Suit (Look 05, Watchless)',
      pdfName,
      pdfPage: 5,
      filePath: 'public/references/characters/look-freddie-17-mourning-suit-01.png',
      visualDescriptor:
        '17-year-old lean five-foot-ten Mexican-American teenage boy with observant dark eyes and neat dark hair in a dark wool mourning suit slightly short at the cuffs over a white dress shirt, thin black tie, and a bare watchless left wrist',
      negativeSurfaceLock: 'bare watchless left wrist with zero wristwatch, slightly short mourning jacket cuffs',
      characterKey: 'freddie_suit',
      speakerId: 'freddie',
      watchAllowed: false,
    };
  }

  // Scenes 22-25: July 1981 Daytime Aftermath Tee (watchless)
  if (n >= 22 && n <= 25) {
    return {
      handle: '@Freddie_July_Aftermath_03',
      refId: 'look-freddie-17-barrio-tee-01',
      kind: 'character',
      label: 'Freddie Flores — July 1981 Aftermath Rumpled White Tee (Look 03, Watchless)',
      pdfName,
      pdfPage: 3,
      filePath: 'public/references/characters/look-freddie-17-barrio-tee-01.png',
      visualDescriptor:
        '17-year-old lean hollow-eyed Mexican-American teenage boy with uncombed dark hair, rumpled plain white cotton T-shirt, faded blue jeans, scuffed canvas sneakers, and a bare watchless left wrist',
      negativeSurfaceLock: 'bare watchless left wrist with zero wristwatch',
      characterKey: 'freddie_barrio',
      speakerId: 'freddie',
      watchAllowed: false,
    };
  }

  // Scenes 1, 3-6, 10-11: July 1981 Barrio White Tee (watchless!)
  if (n < 28) {
    return {
      handle: '@Freddie_July_01',
      refId: 'look-freddie-01-july-tee',
      kind: 'character',
      label: 'Freddie Flores — July 1981 Barrio White Tee (Look 01, Watchless)',
      pdfName,
      pdfPage: 1,
      filePath: 'public/references/characters/look-freddie-17-barrio-tee-01.png',
      visualDescriptor:
        '17-year-old lean five-foot-ten Mexican-American teenage boy with observant dark eyes, thick dark hair combed into a neat ducktail, plain white cotton T-shirt, faded blue jeans, scuffed canvas sneakers, and a bare watchless left wrist',
      negativeSurfaceLock: 'bare watchless left wrist with zero wristwatch prior to Scene 28',
      characterKey: 'freddie_barrio',
      speakerId: 'freddie',
      watchAllowed: false,
    };
  }

  // Scenes 28+ (September 1981 through August 1982 — wristwatch permitted!)
  if (n >= 130) {
    const isWalkup = n === 132 || n === 135;
    return {
      handle: isWalkup ? '@Freddie_NYC_Walkup_23' : '@Freddie_NYC_Chambray_22',
      refId: 'look-freddie-18-nyc-chambray-01',
      kind: 'character',
      label: isWalkup
        ? 'Freddie Flores — Aug 1982 Greenwich Village Walk-Up Chambray (Look 23)'
        : 'Freddie Flores — Aug 1982 Art Students League Paint-Splattered Chambray (Look 22)',
      pdfName,
      pdfPage: isWalkup ? 23 : 22,
      filePath: 'public/references/characters/look-freddie-18-nyc-chambray-01.png',
      visualDescriptor:
        '18-year-old lean five-foot-ten Mexican-American young man with observant dark eyes and natural relaxed dark hair wearing an oil-paint-splattered chambray work shirt with rolled sleeves, worn blue jeans, and his small scratched stainless-steel wristwatch on his left wrist',
      negativeSurfaceLock: 'consistent scratched stainless wristwatch on left wrist, oil-paint flecks on chambray cuffs',
      characterKey: 'freddie_nyc',
      speakerId: 'freddie',
      watchAllowed: true,
    };
  }

  if (scene.characterKeys.includes('freddie_sierra')) {
    const inMountains = n >= 111 && n <= 116;
    return {
      handle: inMountains ? '@Freddie_Sierra_Parka_21' : '@Freddie_Barrio_Flannel_20',
      refId: 'look-freddie-17-flannel-sierra-01',
      kind: 'character',
      label: inMountains
        ? 'Freddie Flores — Dec 1981 High Sierras Fleece Ski Parka & Flannel (Look 21)'
        : 'Freddie Flores — Nov/Dec 1981 Barrio Plaid Flannel & Watch (Look 20)',
      pdfName,
      pdfPage: inMountains ? 21 : 20,
      filePath: 'public/references/characters/look-freddie-17-flannel-sierra-01.png',
      visualDescriptor: inMountains
        ? '17-year-old lean Mexican-American teenage boy with layered dark hair wearing a navy fleece-lined ski parka over a soft plaid flannel work shirt, faded khaki chinos, canvas sneakers, and his small scratched stainless-steel wristwatch'
        : '17-year-old lean Mexican-American teenage boy with layered dark hair wearing a soft plaid flannel work shirt, faded khaki chinos, scuffed canvas sneakers, and his small scratched stainless-steel wristwatch',
      negativeSurfaceLock: 'consistent scratched 10th-birthday stainless wristwatch on left wrist',
      characterKey: 'freddie_sierra',
      speakerId: 'freddie',
      watchAllowed: true,
    };
  }

  if (scene.characterKeys.includes('freddie_westside')) {
    if (n === 74) {
      return {
        handle: '@Freddie_Guido_Salon_16',
        refId: 'look-freddie-17-rodeo-suede-01',
        kind: 'character',
        label: "Freddie Flores — Oct 1981 Guido's Salon Haircut Transformation (Look 16)",
        pdfName,
        pdfPage: 16,
        filePath: 'public/references/characters/look-freddie-17-rodeo-suede-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with newly feathered dark hair wearing a black barber salon cape over a white knit collar',
        negativeSurfaceLock: 'feathered Westside hair silhouette replacing Santa Amelia ducktail',
        characterKey: 'freddie_westside',
        speakerId: 'freddie',
        watchAllowed: true,
      };
    }
    if (n === 75 || n === 76 || n === 82) {
      return {
        handle: '@Freddie_Rodeo_Suede_17',
        refId: 'look-freddie-17-rodeo-suede-01',
        kind: 'character',
        label: 'Freddie Flores — Oct 1981 Rodeo Drive Dove-Gray Suede Coat (Look 17)',
        pdfName,
        pdfPage: 17,
        filePath: 'public/references/characters/look-freddie-17-rodeo-suede-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with feathered dark hair wearing a dove-gray suede sport coat over a crisp white knit turtleneck, charcoal wool slacks, leather loafers, and his scratched stainless wristwatch',
        negativeSurfaceLock: 'dove-gray suede coat and feathered hair silhouette, consistent stainless wristwatch',
        characterKey: 'freddie_westside',
        speakerId: 'freddie',
        watchAllowed: true,
      };
    }
    if ((n >= 88 && n <= 90) || n === 124 || n === 125) {
      return {
        handle: '@Freddie_Evening_Blazer_19',
        refId: 'look-freddie-17-rodeo-suede-01',
        kind: 'character',
        label: 'Freddie Flores — Nov/Dec 1981 Tailored Navy Evening Blazer (Look 19)',
        pdfName,
        pdfPage: 19,
        filePath: 'public/references/characters/look-freddie-17-rodeo-suede-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with feathered dark hair wearing a tailored navy wool evening blazer, pale Oxford shirt, charcoal slacks, and his small scratched stainless wristwatch',
        negativeSurfaceLock: 'tailored navy wool blazer, consistent scratched stainless wristwatch',
        characterKey: 'freddie_westside',
        speakerId: 'freddie',
        watchAllowed: true,
      };
    }
    return {
      handle: '@Freddie_Westside_Preppy_18',
      refId: 'look-freddie-17-rodeo-suede-01',
      kind: 'character',
      label: 'Freddie Flores — Oct/Nov 1981 Westside Prep Sweater & Oxford (Look 18)',
      pdfName,
      pdfPage: 18,
      filePath: 'public/references/characters/look-freddie-17-rodeo-suede-01.png',
      visualDescriptor:
        '17-year-old lean Mexican-American teenage boy with feathered dark hair wearing a camel V-neck knit sweater over a crisp Oxford button-down shirt, pressed chinos, loafers, and his scratched stainless wristwatch',
      negativeSurfaceLock: 'feathered dark hair, camel knit sweater over Oxford collar, scratched stainless wristwatch',
      characterKey: 'freddie_westside',
      speakerId: 'freddie',
      watchAllowed: true,
    };
  }

  if (scene.characterKeys.includes('freddie_qiana')) {
    if (n === 42 || n === 43) {
      return {
        handle: '@Freddie_Qiana_Spree_09',
        refId: 'look-freddie-17-qiana-chains-01',
        kind: 'character',
        label: "Freddie Flores — Sept 1981 Cortez Men's Wear Qiana Spree (Look 09)",
        pdfName,
        pdfPage: 9,
        filePath: 'public/references/characters/look-freddie-17-qiana-chains-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with slicked dark ducktail hair trying on a glossy electric-patterned polyester Qiana shirt open at the collar with gold chains and razor-cut slacks',
        negativeSurfaceLock: '1981 glossy patterned polyester Qiana collar and two gold chains',
        characterKey: 'freddie_qiana',
        speakerId: 'freddie',
        watchAllowed: true,
      };
    }
    if (n >= 44 && n <= 46) {
      return {
        handle: '@Freddie_Qiana_Chains_10',
        refId: 'look-freddie-17-qiana-chains-01',
        kind: 'character',
        label: 'Freddie Flores — Sept 1981 Qiana Shirt, Gold Chains & Stacked Heels (Look 10)',
        pdfName,
        pdfPage: 10,
        filePath: 'public/references/characters/look-freddie-17-qiana-chains-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with slicked dark ducktail hair wearing a glossy electric-patterned Qiana shirt over two gold chains, gold-toned wristwatch, razor-cut slacks, and tight stacked dress heels',
        negativeSurfaceLock: 'glossy Qiana shirt, two gold chains, stacked dress heels',
        characterKey: 'freddie_qiana',
        speakerId: 'freddie',
        watchAllowed: true,
      };
    }
    if (n === 69 || n === 70) {
      return {
        handle: '@Freddie_Pavilion_Dance_15',
        refId: 'look-freddie-17-qiana-chains-01',
        kind: 'character',
        label: 'Freddie Flores — Oct 1981 Levinson Pavilion Dance Jacket & Qiana (Look 15)',
        pdfName,
        pdfPage: 15,
        filePath: 'public/references/characters/look-freddie-17-qiana-chains-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with slicked dark ducktail hair wearing a sharp dark sport jacket over a glossy patterned Qiana collar and gold chain',
        negativeSurfaceLock: 'ducktail hair and glossy Qiana collar under dark dance jacket',
        characterKey: 'freddie_qiana',
        speakerId: 'freddie',
        watchAllowed: true,
      };
    }
    if (n >= 67) {
      return {
        handle: '@Freddie_Oct_Valverde_14',
        refId: 'look-freddie-17-qiana-chains-01',
        kind: 'character',
        label: 'Freddie Flores — Oct 1981 Valverde Seminar Qiana Shirt (Look 14)',
        pdfName,
        pdfPage: 14,
        filePath: 'public/references/characters/look-freddie-17-qiana-chains-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with neat dark ducktail hair wearing a toned-down burgundy Qiana shirt, dark slacks, and his scratched stainless wristwatch',
        negativeSurfaceLock: 'ducktail hair and burgundy Qiana shirt, consistent wristwatch',
        characterKey: 'freddie_qiana',
        speakerId: 'freddie',
        watchAllowed: true,
      };
    }
    if (n >= 60) {
      return {
        handle: '@Freddie_Studio_Qiana_12',
        refId: 'look-freddie-17-qiana-chains-01',
        kind: 'character',
        label: 'Freddie Flores — Sept 1981 Life Studio Rolled-Cuff Qiana (Look 12)',
        pdfName,
        pdfPage: 12,
        filePath: 'public/references/characters/look-freddie-17-qiana-chains-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with dark ducktail hair wearing a patterned Qiana shirt with sleeves rolled to the elbows for charcoal drawing, two gold chains, and wristwatch',
        negativeSurfaceLock: 'rolled Qiana cuffs with vine-charcoal dust on fingertips',
        characterKey: 'freddie_qiana',
        speakerId: 'freddie',
        watchAllowed: true,
      };
    }
    return {
      handle: '@Freddie_Valverde_Qiana_11',
      refId: 'look-freddie-17-qiana-chains-01',
      kind: 'character',
      label: 'Freddie Flores — Sept 1981 Valverde Arrival Qiana & Chains (Look 11)',
      pdfName,
      pdfPage: 11,
      filePath: 'public/references/characters/look-freddie-17-qiana-chains-01.png',
      visualDescriptor:
        '17-year-old lean Mexican-American teenage boy with slicked dark ducktail hair wearing a glossy electric-patterned Qiana shirt open over two gold chains, razor-cut slacks, and stacked heels',
      negativeSurfaceLock: 'glossy Qiana shirt and ducktail hair contrasting prep-school blazers',
      characterKey: 'freddie_qiana',
      speakerId: 'freddie',
      watchAllowed: true,
    };
  }

  if (n === 56 || n === 72) {
    return {
      handle: '@Freddie_Dorm_Tee_13',
      refId: 'look-freddie-08-sept-watch',
      kind: 'character',
      label: 'Freddie Flores — Harbour House Night White Tee & Watch (Look 13)',
      pdfName,
      pdfPage: 13,
      filePath: 'public/references/characters/look-freddie-08-sept-watch.png',
      visualDescriptor:
        '17-year-old lean Mexican-American teenage boy with relaxed dark hair wearing a plain white cotton T-shirt, pajama/chino trousers, and his small scratched stainless-steel wristwatch',
      negativeSurfaceLock: 'consistent scratched stainless wristwatch on left wrist',
      characterKey: 'freddie_barrio',
      speakerId: 'freddie',
      watchAllowed: true,
    };
  }

  // Default Scenes 28-41 barrio tee with Callen's scratched 10th-birthday stainless watch
  return {
    handle: '@Freddie_Sept_Watch_08',
    refId: 'look-freddie-08-sept-watch',
    kind: 'character',
    label: "Freddie Flores — Sept 1981 Barrio Tee & Scratched 10th-Birthday Watch (Look 08)",
    pdfName,
    pdfPage: 8,
    filePath: 'public/references/characters/look-freddie-08-sept-watch.png',
    visualDescriptor:
      '17-year-old lean slightly thinner five-foot-ten Mexican-American teenage boy with observant dark eyes, neat dark ducktail hair, plain white cotton T-shirt, faded blue jeans, scuffed canvas sneakers, and his small scratched stainless-steel wristwatch on his left wrist',
    negativeSurfaceLock:
      'small scratched stainless-steel 10th-birthday wristwatch consistently worn on left wrist',
    characterKey: 'freddie_barrio',
    speakerId: 'freddie',
    watchAllowed: true,
  };
}

function resolveNonFreddieCharacterIngredients(
  charKey: string,
  scene: ScreenplaySceneSpec,
): FlowIngredientSpec[] {
  const n = scene.sceneNumber;

  switch (charKey) {
    case 'landesman':
      return [
        {
          handle: '@Mr_Landesman_01',
          refId: 'look-landesman-art-teacher-01',
          kind: 'character',
          label: 'Mr. Landesman — Santa Amelia High Art Teacher (June 1981)',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 1,
          filePath: 'public/references/characters/look-landesman-art-teacher-01.png',
          visualDescriptor:
            'late-40s high-school art teacher with tired observant eyes wearing a rolled-up short-sleeve white dress shirt with an ink-stained plastic pocket protector and dark slacks',
          negativeSurfaceLock: 'short-sleeve white dress shirt with ink-stained pocket protector, zero suit jacket',
          characterKey: 'landesman',
          speakerId: 'landesman',
        },
      ];

    case 'schwartzberg':
      return [
        {
          handle: '@Mr_Schwartzberg_01',
          refId: 'look-schwartzberg-smock-01',
          kind: 'character',
          label: 'Mr. Schwartzberg — Valverde Painting Instructor in Linen Smock',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 2,
          filePath: 'public/references/characters/look-schwartzberg-smock-01.png',
          visualDescriptor:
            'early-50s six-foot-three gaunt completely bald painting instructor wearing a paint-crusted linen studio smock over a rumpled corduroy jacket',
          negativeSurfaceLock: 'completely bald head, paint-crusted linen studio smock over rumpled corduroy',
          characterKey: 'schwartzberg',
          speakerId: 'schwartzberg',
        },
      ];

    case 'irene': {
      const page = n === 14 ? 3 : n >= 11 ? 2 : 1;
      const handle: `@${string}` =
        page === 3 ? '@Irene_Flight245_03' : page === 2 ? '@Irene_Travel_02' : '@Irene_01';
      return [
        {
          handle,
          refId: 'look-irene-navy-suit-01',
          kind: 'character',
          label:
            page === 3
              ? 'Irene Flores — Flight 245 Night Cabin Navy Suit (Look 03)'
              : page === 2
                ? 'Irene Flores — Navy Travel Suit & Rosary Purse (Look 02)'
                : 'Irene Flores — July 1981 Home Packing Blouse & Skirt (Look 01)',
          pdfName: 'IreneFloresCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-irene-navy-suit-01.png',
          visualDescriptor:
            'early-40s warm-eyed Mexican-American mother with neatly styled dark hair wearing a tailored navy-blue travel skirt suit over a cream blouse with a dark leather rosary purse',
          negativeSurfaceLock: 'warm-eyed mother in navy travel suit and cream blouse',
          characterKey: 'irene',
          speakerId: 'irene',
        },
      ];
    }

    case 'lorene': {
      const page = n === 14 ? 4 : n >= 11 ? 3 : n === 4 ? 2 : 1;
      const handle: `@${string}` =
        page === 4
          ? '@Lorene_Cabin_01b'
          : page === 3
            ? '@Lorene_Travel_03'
            : page === 2
              ? '@Lorene_Packing_02'
              : '@Lorene_01';
      return [
        {
          handle,
          refId: page === 4 ? 'look-lorene-12-cabin-01b' : 'look-lorene-12-travel-01',
          kind: 'character',
          label:
            page === 4
              ? 'Lorene Flores — Nocturnal Flight 245 Cabin Look (Lorene 01b)'
              : `Lorene Flores — 12-Year-Old Younger Sister (Look 0${page})`,
          pdfName: 'LoreneFloresCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-lorene-12-travel-01.png',
          visualDescriptor:
            page === 4
              ? '12-year-old Mexican-American girl with dark braided hair wearing a neat collared travel dress and white ankle socks in dim nocturnal Flight 245 cabin light'
              : '12-year-old Mexican-American girl with dark braided hair wearing a neat collared summer travel dress and white ankle socks',
          negativeSurfaceLock: 'dark braided hair, collared travel dress, white ankle socks',
          characterKey: 'lorene',
          speakerId: 'lorene',
        },
      ];
    }

    case 'esperanza': {
      const page = n === 14 ? 3 : n >= 11 ? 2 : 1;
      const handle: `@${string}` =
        page === 3
          ? '@Esperanza_Flight245_03'
          : page === 2
            ? '@Esperanza_Travel_02'
            : '@Esperanza_01';
      return [
        {
          handle,
          refId: 'look-esperanza-14-travel-01',
          kind: 'character',
          label: `Esperanza Flores — 14-Year-Old Sister (Look 0${page})`,
          pdfName: 'EsperanzaFloresCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-esperanza-14-travel-01.png',
          visualDescriptor:
            '14-year-old Mexican-American teenage girl with shoulder-length dark hair wearing a neat travel blouse, pleated skirt, and thin silver charm bracelet',
          negativeSurfaceLock: 'shoulder-length dark hair, thin silver charm bracelet on wrist',
          characterKey: 'esperanza',
          speakerId: 'esperanza',
        },
      ];
    }

    case 'jose': {
      const page =
        n === 8 ? 1 : n === 9 ? 2 : n === 113 ? 3 : n === 5 ? 4 : n === 14 ? 7 : n >= 11 ? 6 : 5;
      const handleMap: Record<number, `@${string}`> = {
        1: '@Jose_1955_01',
        2: '@Jose_1969_02',
        3: '@Jose_1974_Night_03',
        4: '@Jose_Mechanic_04',
        5: '@Jose_Kitchen_05',
        6: '@Jose_Travel_06',
        7: '@Jose_Flight245_07',
      };
      return [
        {
          handle: handleMap[page],
          refId: 'look-jose-mechanic-shirt-01',
          kind: 'character',
          label: `Jose Flores — Father & Master Mechanic (Look 0${page})`,
          pdfName: 'JoseFloresCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-jose-mechanic-shirt-01.png',
          visualDescriptor:
            page >= 6
              ? 'mid-40s broad-shouldered Mexican-American father with corded mechanic forearms and oil-creased knuckles wearing a pressed dark Sunday travel suit and white shirt'
              : 'mid-40s broad-shouldered Mexican-American factory mechanic with corded forearms, dark oil-creased knuckles, and dark hair wearing a short-sleeved gray work shirt and dark work trousers',
          negativeSurfaceLock: 'corded mechanic forearms and oil-creased knuckles',
          characterKey: 'jose',
          speakerId: 'jose',
        },
      ];
    }

    case 'tilda': {
      const page = n === 26 ? 2 : n === 27 ? 3 : 1;
      const handle: `@${string}` =
        page === 2
          ? '@Aunt_Matilda_Cemetery_02'
          : page === 3
            ? '@Aunt_Matilda_Courtyard_03'
            : '@Aunt_Matilda_01';
      return [
        {
          handle,
          refId: 'look-aunt-tilda-mourning-01',
          kind: 'character',
          label: `Aunt Matilda (Tia Tilda) — 74-Year-Old Matriarch (Look 0${page})`,
          pdfName: 'MatildaFloresCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-aunt-tilda-mourning-01.png',
          visualDescriptor:
            '74-year-old tiny ramrod-straight Mexican matriarch with parchment-pale skin wearing black mourning wool, knotted black silk headscarf, and white medical gauze peeking under her cuff',
          negativeSurfaceLock: 'black mourning wool and white medical gauze peeking under cuff',
          characterKey: 'tilda',
          speakerId: 'tilda',
        },
      ];
    }

    case 'lenny_teen': {
      const page = n === 77 ? 1 : n <= 79 ? 2 : 3;
      return [
        {
          handle: `@Lenny_Teen_1976_0${page}` as `@${string}`,
          refId: 'look-lenny-15-savile-row-01',
          kind: 'character',
          label: `Lenny Rosenfeld — Age 15/16 Bel-Air Flashback (Look 0${page})`,
          pdfName: 'LeonardLennyRosenfeldCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-lenny-15-savile-row-01.png',
          visualDescriptor:
            '15-year-old lanky clean-shaven teenage boy with neatly parted dark hair and piercing blue eyes wearing a tailored dark Savile Row school blazer and silk necktie',
          negativeSurfaceLock: 'clean-shaven 15-year-old youth in dark wool blazer',
          characterKey: 'lenny_teen',
          speakerId: 'lenny',
        },
      ];
    }

    case 'lenny_scruffy': {
      const page = n <= 66 ? 4 : n <= 85 ? 5 : n <= 105 ? 6 : n === 122 ? 7 : 8;
      return [
        {
          handle: `@Lenny_Valverde_Sandals_0${page}` as `@${string}`,
          refId: 'look-lenny-20-sandals-01',
          kind: 'character',
          label: `Lenny Rosenfeld — Age 20 Open-Collar Valverde Rebel (Look 0${page})`,
          pdfName: 'LeonardLennyRosenfeldCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-lenny-20-sandals-01.png',
          visualDescriptor:
            '20-year-old six-foot-four lanky young man with shoulder-length dark hair, scraggly beard, and piercing blue eyes wearing an open-collar rumpled work shirt with zero necktie, faded jeans, and tire-tread sandals',
          negativeSurfaceLock: 'open shirt collar with zero necktie, scraggly beard, tire-tread sandals',
          characterKey: 'lenny_scruffy',
          speakerId: 'lenny',
        },
      ];
    }

    case 'lenny_boardroom': {
      const page = n === 126 ? 10 : n === 127 ? 11 : 13;
      const openCollar = n === 134 || n === 127;
      return [
        {
          handle: `@Lenny_Boardroom_Suit_${page}` as `@${string}`,
          refId: 'look-lenny-21-bespoke-open-01',
          kind: 'character',
          label: `Lenny Rosenfeld — Age 21 Galactic Boardroom / Videoworks (Look ${page})`,
          pdfName: 'LeonardLennyRosenfeldCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-lenny-21-bespoke-open-01.png',
          visualDescriptor: openCollar
            ? '21-year-old six-foot-four clean-shaven young man with washed collar-length dark hair and piercing blue eyes wearing a dark bespoke wool suit over an unbuttoned open white dress-shirt collar'
            : '21-year-old six-foot-four clean-shaven young man with washed collar-length dark hair and piercing blue eyes wearing a dark bespoke wool suit, white shirt, and maroon silk necktie',
          negativeSurfaceLock: 'clean-shaven jaw, washed collar-length dark hair, bespoke charcoal wool suit',
          characterKey: 'lenny_boardroom',
          speakerId: 'lenny',
        },
      ];
    }

    case 'natalie': {
      const page =
        n === 69 || n === 70
          ? 2
          : n === 86 || n === 87
            ? 3
            : n >= 88 && n <= 90
              ? 4
              : n >= 118 && n <= 123
                ? 5
                : n === 124 || n === 125
                  ? 6
                  : n === 128 || n === 129
                    ? 7
                    : n === 133
                      ? 8
                      : 1;
      const handleMap: Record<number, `@${string}`> = {
        1: '@Natalie_Studio_01',
        2: '@Natalie_Pavilion_02',
        3: '@Natalie_Coastal_03',
        4: '@Natalie_ViewPark_04',
        5: '@Natalie_December_05',
        6: '@Natalie_SupperClub_06',
        7: '@Natalie_MootCourt_07',
        8: '@Natalie_SarahLawrence_08',
      };
      return [
        {
          handle: handleMap[page],
          refId: 'look-natalie-17-valverde-01',
          kind: 'character',
          label: `Natalie Simpson — Look 0${page}`,
          pdfName: 'NatalieSimpsonCharacterReferenceSheets.pdf',
          pdfPage: page,
          filePath: 'public/references/characters/look-natalie-17-valverde-01.png',
          visualDescriptor:
            '17-year-old five-foot-eight poised Black and Cantonese-American teenage girl with luminous upward-tilted dark eyes and dark hair wearing a tailored prep blazer and thin gold wrist bangle',
          negativeSurfaceLock: 'thin gold wrist bangle, poised posture, single-character sheet accuracy',
          characterKey: 'natalie',
          speakerId: 'natalie',
        },
      ];
    }

    case 'callen':
      return [
        {
          handle: '@John_Callen_01',
          refId: 'look-callen-three-piece-01',
          kind: 'character',
          label: 'John J. Callen — Probate Attorney in Three-Piece Suit',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 3,
          filePath: 'public/references/characters/look-callen-three-piece-01.png',
          visualDescriptor:
            'early-70s rotund Anglo probate attorney with thinning snow-white hair and wire-rimmed bifocals wearing a tailored dark three-piece wool suit vest and gold signet ring',
          negativeSurfaceLock: 'wire-rimmed bifocals, dark three-piece vest, gold signet ring',
          characterKey: 'callen',
          speakerId: 'callen',
        },
      ];

    case 'wilfredo':
      return [
        {
          handle: '@Abuelo_Wilfredo_01',
          refId: 'look-wilfredo-abogado-01',
          kind: 'character',
          label: 'Abuelo Wilfredo Flores — Dignified Three-Piece Suit',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 4,
          filePath: 'public/references/characters/look-wilfredo-abogado-01.png',
          visualDescriptor:
            'dignified older Mexican gentleman with iron-straight posture and work-weathered hands wearing a dark three-piece wool suit, stiff white collar, and necktie',
          negativeSurfaceLock: 'iron-straight dignified posture in dark three-piece wool suit',
          characterKey: 'wilfredo',
          speakerId: 'wilfredo',
        },
      ];

    case 'consuelo':
      return [
        {
          handle: '@Mrs_Consuelo_01',
          refId: 'look-consuelo-apron-01',
          kind: 'character',
          label: 'Mrs. Consuelo Fernandez — Next-Door Neighbor',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 5,
          filePath: 'public/references/characters/look-consuelo-apron-01.png',
          visualDescriptor:
            '50s four-foot-eleven Mexican-American neighbor woman with silver-streaked dark hair in a neat bun wearing a floral apron over a modest cotton housedress',
          negativeSurfaceLock: 'silver-streaked dark bun, floral apron over cotton housedress',
          characterKey: 'consuelo',
          speakerId: 'consuelo',
        },
      ];

    case 'ray_artie':
      return [
        {
          handle: '@Ray_Prieto_01',
          refId: 'look-ray-artie-santa-amelia-01',
          kind: 'character',
          label: 'Ray Prieto — Santa Amelia Letterman Jacket (1-Character Sheet)',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 6,
          filePath: 'public/references/characters/look-ray-artie-santa-amelia-01.png',
          visualDescriptor:
            '17-year-old affable Mexican-American high-school boy wearing a Santa Amelia letterman jacket over a cotton T-shirt and jeans',
          negativeSurfaceLock: 'single-character turnaround without legible school lettering',
          characterKey: 'ray_artie',
          speakerId: 'ray',
        },
        {
          handle: '@Artie_Lopez_01',
          refId: 'look-ray-artie-santa-amelia-01',
          kind: 'character',
          label: 'Artie Lopez — Wiry Barrio Teen in Rolled Tee (1-Character Sheet)',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 7,
          filePath: 'public/references/characters/look-ray-artie-santa-amelia-01.png',
          visualDescriptor:
            '17-year-old wiry Mexican-American high-school boy wearing a rolled-sleeve dark cotton T-shirt and faded denim jeans',
          negativeSurfaceLock: 'single-character sheet accuracy',
          characterKey: 'ray_artie',
          speakerId: 'artie',
        },
      ];

    case 'george':
      return [
        {
          handle: '@George_Fleischer_01',
          refId: 'look-george-fleischer-sales-01',
          kind: 'character',
          label: 'George Fleischer — Grober Chevrolet Salesman',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 8,
          filePath: 'public/references/characters/look-george-fleischer-sales-01.png',
          visualDescriptor:
            '50s beefy ruddy-cheeked Anglo car salesman with short thinning hair wearing a short-sleeved white polyester dress shirt, tight dark slacks, and a blank plastic lapel badge',
          negativeSurfaceLock: 'short-sleeved white polyester shirt and blank lapel badge without readable text',
          characterKey: 'george',
          speakerId: 'george',
        },
      ];

    case 'grober':
      return [
        {
          handle: '@Andy_Grober_01',
          refId: 'look-andy-grober-owner-01',
          kind: 'character',
          label: 'Andy Grober — Dealership Owner in Light-Gray Summer Suit',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 9,
          filePath: 'public/references/characters/look-andy-grober-owner-01.png',
          visualDescriptor:
            'early-70s six-foot-two rail-thin Anglo dealership owner with neatly combed silver hair wearing a crisp light-gray summer business suit',
          negativeSurfaceLock: 'rail-thin silver-haired owner in light-gray business suit',
          characterKey: 'grober',
          speakerId: 'grober',
        },
      ];

    case 'castillo':
      return [
        {
          handle: '@Generalissimo_Castillo_01',
          refId: 'look-generalissimo-castillo-01',
          kind: 'character',
          label: 'Generalissimo Castillo — Bespoke Charcoal Suit',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 10,
          filePath: 'public/references/characters/look-generalissimo-castillo-01.png',
          visualDescriptor:
            '62-year-old silver-templed compact Latin American head of state wearing a bespoke charcoal wool suit, white shirt, dark silk tie, and heavy gold ring',
          negativeSurfaceLock: 'bespoke charcoal suit and heavy gold class ring',
          characterKey: 'castillo',
          speakerId: 'castillo',
        },
      ];

    case 'roddie':
      return [
        {
          handle: '@Roddie_Valverde_01',
          refId: 'look-roddie-valverde-01',
          kind: 'character',
          label: 'Roddie Castillo — Valverde Cashmere Cardigan & Gold Watch',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 11,
          filePath: 'public/references/characters/look-roddie-valverde-01.png',
          visualDescriptor:
            '18-year-old compact muscular Latin American prep-school senior with neatly combed dark hair wearing a cashmere cardigan over a polo shirt, solid-gold block wristwatch, and custom leather boots',
          negativeSurfaceLock: 'cashmere cardigan, gold block watch, custom leather boots',
          characterKey: 'roddie',
          speakerId: 'roddie',
        },
      ];

    case 'schuler':
      return [
        {
          handle: '@Dean_Schuler_01',
          refId: 'look-dean-schuler-gray-01',
          kind: 'character',
          label: 'Dean Allen Schuler — Gray Three-Piece Suit & Vest Key',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 12,
          filePath: 'public/references/characters/look-dean-schuler-gray-01.png',
          visualDescriptor:
            'late-50s sallow iron-gray-haired prep-school dean wearing a gray three-piece wool suit, maroon-and-black striped tie, and small gold honor key on a vest chain',
          negativeSurfaceLock: 'gray three-piece suit with small gold vest-chain key',
          characterKey: 'schuler',
          speakerId: 'schuler',
        },
      ];

    case 'lester':
      return [
        {
          handle: '@Lester_Valverde_01',
          refId: 'look-lester-izod-prep-01',
          kind: 'character',
          label: 'Lester — Valverde Prep Senior in Pastel Polo',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 13,
          filePath: 'public/references/characters/look-lester-izod-prep-01.png',
          visualDescriptor:
            '18-year-old six-foot muscular blond prep-school senior wearing a pastel polo shirt, pressed chinos, and leather boat shoes',
          negativeSurfaceLock: 'blond prep senior in pastel polo and boat shoes',
          characterKey: 'lester',
          speakerId: 'lester',
        },
      ];

    case 'hargrove':
      return [
        {
          handle: '@Mrs_Hargrove_01',
          refId: 'look-mrs-hargrove-tweed-01',
          kind: 'character',
          label: 'Mrs. Hargrove — Harbour House Dormitory Houseparent',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 14,
          filePath: 'public/references/characters/look-mrs-hargrove-tweed-01.png',
          visualDescriptor:
            '40s short plump blond dormitory houseparent with lacquered blond hair wearing a tan tweed skirt suit and low-heeled leather brogues',
          negativeSurfaceLock: 'tan tweed skirt suit and low-heeled leather brogues',
          characterKey: 'hargrove',
          speakerId: 'hargrove',
        },
      ];

    case 'harry':
      return [
        {
          handle: '@Harry_Rosenfeld_01',
          refId: 'look-harry-rosenfeld-charvet-01',
          kind: 'character',
          label: 'Harry Rosenfeld — Galactic Pictures Chairman',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 15,
          filePath: 'public/references/characters/look-harry-rosenfeld-charvet-01.png',
          visualDescriptor:
            '52-year-old lean silver-templed studio chairman wearing a razor-cut gray worsted suit, French-cuffed white dress shirt, and pale-blue silk tie',
          negativeSurfaceLock: 'silver-templed studio executive in gray worsted suit and French cuffs',
          characterKey: 'harry',
          speakerId: 'harry',
        },
      ];

    case 'dong':
      return [
        {
          handle: '@Dong_Valverde_01',
          refId: 'look-dong-white-coat-01',
          kind: 'character',
          label: 'Dong — Harbour House Student Waiter in White Serving Jacket',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 16,
          filePath: 'public/references/characters/look-dong-white-coat-01.png',
          visualDescriptor:
            '21-year-old slender Vietnamese university student with short dark hair wearing a crisp white dining-hall serving jacket with rolled sleeves',
          negativeSurfaceLock: 'crisp white serving jacket with rolled sleeves',
          characterKey: 'dong',
          speakerId: 'dong',
        },
      ];

    case 'simpson_parents':
      return [
        {
          handle: '@Arthur_Simpson_01',
          refId: 'look-arthur-eleanor-simpson-01',
          kind: 'character',
          label: 'Arthur Simpson — Bank President in Charcoal Pinstripe Suit (1-Character Sheet)',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 17,
          filePath: 'public/references/characters/look-arthur-eleanor-simpson-01.png',
          visualDescriptor:
            'distinguished 52-year-old tall Black bank president with a trim silver mustache wearing a charcoal pinstripe suit and silk tie',
          negativeSurfaceLock: 'single-character turnaround in charcoal pinstripe suit',
          characterKey: 'simpson_parents',
          speakerId: 'arthur',
        },
        {
          handle: '@Eleanor_Simpson_01',
          refId: 'look-arthur-eleanor-simpson-01',
          kind: 'character',
          label: 'Eleanor Simpson — View Park Hostess in Silk Knit Suit (1-Character Sheet)',
          pdfName: 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 18,
          filePath: 'public/references/characters/look-arthur-eleanor-simpson-01.png',
          visualDescriptor:
            'poised 49-year-old Black and Cantonese-American woman with elegant dark hair wearing a tailored ivory silk knit suit and pearl earrings',
          negativeSurfaceLock: 'single-character turnaround in ivory silk knit suit',
          characterKey: 'simpson_parents',
          speakerId: 'eleanor',
        },
      ];

    default: {
      const fallback = CHARACTER_REFERENCE_BIBLE[charKey];
      return [
        {
          handle: toCleanPascalHandle('Char_', charKey),
          refId: fallback?.lookRefId ?? charKey,
          kind: 'character',
          label: fallback?.characterName ?? charKey,
          pdfName: fallback?.referenceSheetPdf ?? 'SupportingCastCharacterReferenceSheets.pdf',
          pdfPage: 19,
          filePath: resolveCharacterReferenceEntry(fallback?.lookRefId ?? charKey).filePath,
          visualDescriptor:
            fallback?.visualDescriptor ?? '1981 Studio Ghibli hand-drawn 2D cel character',
          negativeSurfaceLock: 'single-character 2D cel turnaround accuracy',
          characterKey: charKey,
          speakerId: fallback?.voiceProfileId ?? charKey,
        },
      ];
    }
  }
}

export function resolveFloresCatIngredient(isNocturnal: boolean): FlowIngredientSpec {
  if (isNocturnal) {
    return {
      handle: '@Flores_Cat_Night_01b',
      refId: 'look-flores-cat-01b',
      kind: 'character',
      label: 'Flores Family Calico Cat — Nocturnal Hallway & Lamp Shadow Palette (Look 01b)',
      pdfName: 'FloresFamilyCatReferenceSheets.pdf',
      pdfPage: 3,
      filePath: 'public/references/characters/look-flores-cat-01b.png',
      visualDescriptor:
        'domestic short-haired calico-tabby housecat with ginger, charcoal, and cream markings in cool nocturnal hallway and television shadow light with quiet amber-green eyes',
      negativeSurfaceLock: 'single calico housecat in nocturnal shadow palette, natural quadruped gait',
      characterKey: 'flores_cat_night',
      speakerId: 'cat',
    };
  }
  return {
    handle: '@Flores_Cat_01',
    refId: 'look-flores-cat-01',
    kind: 'character',
    label: 'Flores Family Calico Cat — Daytime Sunlit House Look (Look 01)',
    pdfName: 'FloresFamilyCatReferenceSheets.pdf',
    pdfPage: 1,
    filePath: 'public/references/characters/look-flores-cat-01.png',
    visualDescriptor:
      'domestic short-haired calico-tabby housecat with warm ginger, charcoal, and cream patches, amber-green eyes, and upright tail in warm daytime house light',
    negativeSurfaceLock: 'single calico housecat in warm 1981 Southern California daylight, natural quadruped gait',
    characterKey: 'flores_cat',
    speakerId: 'cat',
  };
}

export function resolveFloresCatPoseSheetIngredient(): FlowIngredientSpec {
  return {
    handle: '@Flores_Cat_Poses_01',
    refId: 'look-flores-cat-01-poses',
    kind: 'character',
    label: 'Flores Family Calico Cat — 10-Pose Domestic Behavior Sheet (Poses 01)',
    pdfName: 'FloresFamilyCatReferenceSheets.pdf',
    pdfPage: 2,
    filePath: 'public/references/characters/look-flores-cat-01-poses.png',
    visualDescriptor:
      'domestic short-haired calico-tabby housecat walking, stretching, and sitting attentively across warm polished oak floorboards in natural quadruped motion',
    negativeSurfaceLock: 'single calico housecat quadruped behavior sheet, zero indoor leaves or anthropomorphic upright posture',
    characterKey: 'flores_cat_poses',
    speakerId: 'cat',
  };
}

/**
 * Resolves secondary chronological before/after character sheets for mid-scene wardrobe or haircut
 * transformation sequences (Special Trigger 5: Scenes 42, 74, 75, 111).
 */
export function resolveMidSceneTransformationIngredients(sceneNumber: number): FlowIngredientSpec[] {
  const pdfName = 'AlfredoFreddieFloresCharacterReferenceSheets.pdf';
  if (sceneNumber === 42) {
    return [
      {
        handle: '@Freddie_Sept_Watch_08',
        refId: 'look-freddie-08-sept-watch',
        kind: 'character',
        label: 'Freddie Flores — Pre-Spree Barrio White Tee & Watch (Look 08 Entry)',
        pdfName,
        pdfPage: 8,
        filePath: 'public/references/characters/look-freddie-08-sept-watch.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with neat dark ducktail hair entering in plain white cotton T-shirt, faded blue jeans, canvas sneakers, and his small scratched stainless-steel wristwatch',
        negativeSurfaceLock: 'plain white cotton T-shirt and scratched stainless wristwatch before Qiana change',
        characterKey: 'freddie_barrio',
        speakerId: 'freddie',
        watchAllowed: true,
      },
    ];
  }
  if (sceneNumber === 74) {
    return [
      {
        handle: '@Freddie_Valverde_Qiana_11',
        refId: 'look-freddie-17-qiana-chains-01',
        kind: 'character',
        label: 'Freddie Flores — Pre-Haircut Ducktail & Glossy Qiana Entry (Look 11)',
        pdfName,
        pdfPage: 11,
        filePath: 'public/references/characters/look-freddie-17-qiana-chains-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy arriving with slicked Santa Amelia ducktail hair, glossy patterned Qiana shirt, and two gold chains prior to salon transformation',
        negativeSurfaceLock: 'slicked ducktail hair and glossy Qiana collar before haircut',
        characterKey: 'freddie_qiana',
        speakerId: 'freddie',
        watchAllowed: true,
      },
      {
        handle: '@Freddie_Rodeo_Suede_17',
        refId: 'look-freddie-17-rodeo-suede-01',
        kind: 'character',
        label: 'Freddie Flores — Newly Feathered Westside Hair Reveal (Look 17 Exit)',
        pdfName,
        pdfPage: 17,
        filePath: 'public/references/characters/look-freddie-17-rodeo-suede-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy rising from the salon chair with newly feathered Westside dark hair, crisp white knit collar, and scratched stainless wristwatch',
        negativeSurfaceLock: 'feathered Westside hair silhouette replacing ducktail, consistent scratched stainless wristwatch',
        characterKey: 'freddie_westside',
        speakerId: 'freddie',
        watchAllowed: true,
      },
    ];
  }
  if (sceneNumber === 75) {
    return [
      {
        handle: '@Freddie_Guido_Salon_16',
        refId: 'look-freddie-17-rodeo-suede-01',
        kind: 'character',
        label: 'Freddie Flores — Freshly Feathered Hair Entering Tailor Fitting (Look 16)',
        pdfName,
        pdfPage: 16,
        filePath: 'public/references/characters/look-freddie-17-rodeo-suede-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy with freshly feathered dark hair in a crisp white knit turtleneck before slipping into the dove-gray suede sport coat',
        negativeSurfaceLock: 'white knit turtleneck prior to dove-gray suede coat fitting',
        characterKey: 'freddie_westside',
        speakerId: 'freddie',
        watchAllowed: true,
      },
    ];
  }
  if (sceneNumber === 111) {
    return [
      {
        handle: '@Freddie_Barrio_Flannel_20',
        refId: 'look-freddie-17-flannel-sierra-01',
        kind: 'character',
        label: 'Freddie Flores — Plaid Flannel Shirt Before Zipping Alpine Parka (Look 20)',
        pdfName,
        pdfPage: 20,
        filePath: 'public/references/characters/look-freddie-17-flannel-sierra-01.png',
        visualDescriptor:
          '17-year-old lean Mexican-American teenage boy in soft plaid flannel work shirt, khaki chinos, and scratched stainless wristwatch prior to donning navy fleece ski parka',
        negativeSurfaceLock: 'plaid flannel work shirt and scratched stainless wristwatch',
        characterKey: 'freddie_sierra',
        speakerId: 'freddie',
        watchAllowed: true,
      },
    ];
  }
  return [];
}

const FRAMED_PORTRAIT_PROP_BY_SCENE: Record<number, string> = {
  1: 'prop-portrait-flores-family-01',
  6: 'prop-portrait-wilfredo-matilda-01',
  12: 'prop-portrait-flores-family-01',
  18: 'prop-portrait-wilfredo-matilda-01',
  20: 'prop-portrait-flores-family-01',
  24: 'prop-portrait-wilfredo-matilda-01',
  27: 'prop-portrait-wilfredo-matilda-01',
  47: 'prop-portrait-castillo-01',
  53: 'prop-portrait-castillo-01',
  60: 'prop-portrait-wilfredo-matilda-01',
  88: 'prop-portrait-simpson-study-01',
  91: 'prop-portrait-simpson-study-01',
  95: 'prop-portrait-castillo-01',
  104: 'prop-portrait-castillo-01',
  120: 'prop-portrait-wilfredo-matilda-01',
  132: 'prop-portrait-wilfredo-matilda-01',
  135: 'prop-portrait-wilfredo-matilda-01',
};

/**
 * Resolves the strictly isolated chronological `@Ingredient` roadmap for any single scene `1..135`.
 * Enforces watchless Freddie prior to Scene 28, nocturnal pajamas + night cat in Scenes 13 & 16-21,
 * June plaid + Landesman in Scene 2, Schwartzberg in Scenes 60-61 & 122, and single-character sheets.
 */
export function resolveChronologicalSceneRoadmap(sceneNumber: number): ChronologicalSceneRoadmap {
  const scene = resolveScreenplaySceneByNumber(sceneNumber);
  const loc = MASTER_LOCATION_BIBLE[scene.locationKey];
  if (!loc) {
    throw new Error(`Location '${scene.locationKey}' missing from MASTER_LOCATION_BIBLE.`);
  }

  const isFloresHouse = FLORES_HOUSE_LOCATION_KEYS.has(scene.locationKey);
  const slugUpper = scene.slugline.toUpperCase();
  const isNightSlug =
    NOCTURNAL_PAJAMA_SCENES.has(scene.sceneNumber) ||
    slugUpper.includes('NIGHT') ||
    slugUpper.includes('MIDNIGHT') ||
    slugUpper.includes('12:28');
  const isNocturnalFloresHouse = isFloresHouse && isNightSlug;
  const isDaytimeFloresHouse = isFloresHouse && !isNightSlug;

  const primarySceneIngredient = resolveSceneRoomIngredient(loc.canonicalRoomRef);
  const subRoomSceneIngredients: FlowIngredientSpec[] =
    scene.sceneNumber === 1
      ? [
          resolveSceneRoomIngredient('fh-window-pov-01'),
          resolveSceneRoomIngredient('fh-mamas-bedroom-4walls-01'),
          resolveSceneRoomIngredient('fh-hallway-4walls-01'),
          resolveSceneRoomIngredient('fh-sisters-bedroom-4walls-01'),
        ]
      : [];

  const characterIngredients: FlowIngredientSpec[] = [];
  const seenHandles = new Set<string>();
  const pushChar = (spec: FlowIngredientSpec) => {
    if (!seenHandles.has(spec.handle)) {
      seenHandles.add(spec.handle);
      characterIngredients.push(spec);
    }
  };

  let freddieWatchAllowed = scene.sceneNumber >= 28 && !scene.characterKeys.includes('freddie_child');

  for (const ck of scene.characterKeys) {
    if (ck.startsWith('freddie_')) {
      const freddieSpec = resolveFreddieIngredientForScene(scene);
      freddieWatchAllowed = Boolean(freddieSpec.watchAllowed);
      pushChar(freddieSpec);
    } else {
      for (const nonFreddie of resolveNonFreddieCharacterIngredients(ck, scene)) {
        pushChar(nonFreddie);
      }
    }
  }

  for (const transSpec of resolveMidSceneTransformationIngredients(scene.sceneNumber)) {
    pushChar(transSpec);
  }

  // Scene 1 includes Esperanza packing in the sisters' bedroom (S001-B05 / Cut 11A)
  if (scene.sceneNumber === 1) {
    for (const nonFreddie of resolveNonFreddieCharacterIngredients('esperanza', scene)) {
      pushChar(nonFreddie);
    }
  }

  // Add Flores Family Cat ONLY on Flores House domestic scenes:
  // Daytime gets Look 01 + 10-pose behavior sheet; nocturnal Scenes 13 & 16-21 get strictly Look 01b.
  if (isFloresHouse) {
    pushChar(resolveFloresCatIngredient(isNocturnalFloresHouse));
    if (!isNocturnalFloresHouse) {
      pushChar(resolveFloresCatPoseSheetIngredient());
    }
  }

  // Filter chronological props: never attach Freddie's September Scene 28 watch prop prior to Scene 28!
  const rawProps = [...loc.canonicalProps];
  if (scene.sceneNumber === 14 && !rawProps.includes('look-aviator-snoopy-cabin-02')) {
    rawProps.unshift('look-aviator-snoopy-cabin-02');
  } else if (
    (scene.sceneNumber === 1 || scene.sceneNumber === 4 || scene.sceneNumber === 19) &&
    !rawProps.includes('fh-aviator-snoopy-01')
  ) {
    rawProps.unshift('fh-aviator-snoopy-01');
  }
  const portraitProp = FRAMED_PORTRAIT_PROP_BY_SCENE[scene.sceneNumber];
  if (portraitProp && !rawProps.includes(portraitProp)) {
    rawProps.push(portraitProp);
  }

  const filteredPropRefs = rawProps.filter((pRef) => {
    if (pRef === 'prop-callen-10th-watch-01' && scene.sceneNumber < 28) {
      return false;
    }
    return true;
  });

  const propIngredients = filteredPropRefs.map((pRef, idx) => resolvePropIngredient(pRef, idx));

  const allSceneIngredients: FlowIngredientSpec[] = [
    primarySceneIngredient,
    ...subRoomSceneIngredients,
    ...characterIngredients,
    ...propIngredients,
  ];

  return {
    sceneNumber: scene.sceneNumber,
    act: scene.act,
    era: scene.era,
    pages: scene.pages,
    slugline: scene.slugline,
    title: scene.title,
    locationKey: scene.locationKey,
    freddieWatchAllowed,
    isNocturnalFloresHouse,
    isDaytimeFloresHouse,
    primarySceneIngredient,
    subRoomSceneIngredients,
    characterIngredients,
    propIngredients,
    allSceneIngredients,
  };
}

export function resolveSceneAssetReuse(params: {
  sceneNumber: number;
  approvedScenes?: Record<string, ApprovedSceneLockSpec>;
  existingFilePaths?: Iterable<string>;
  allowCutIns?: boolean;
  planMode?: PlanMode;
  driveRoot?: string;
}): SceneAssetResolution {
  const scene = resolveScreenplaySceneByNumber(params.sceneNumber);
  const locationKey = scene.locationKey;
  const locationSpec = MASTER_LOCATION_BIBLE[locationKey];
  if (!locationSpec) {
    throw new Error(`Location key '${locationKey}' missing from MASTER_LOCATION_BIBLE.`);
  }

  const approvedMap =
    params.approvedScenes ?? MOVIE_BIBLE_ENGINEERING_PROTOCOL.approvedScenes ?? {};
  const existingSet = new Set(
    Array.from(params.existingFilePaths ?? []).map((p) => p.trim().replace(/^\/+/, '')),
  );

  const lockedRoomSource = new Map<string, number>();
  const lockedCharSource = new Map<string, number>();
  const lockedPropSource = new Map<string, number>();

  for (const [sceneKey, lock] of Object.entries(approvedMap)) {
    const lockedNum = Number(sceneKey);
    if (
      !Number.isInteger(lockedNum) ||
      lockedNum >= scene.sceneNumber ||
      lock.status !== 'LOCKED_APPROVED'
    ) {
      continue;
    }
    if (lock.canonicalRoomRef && !lockedRoomSource.has(lock.canonicalRoomRef)) {
      lockedRoomSource.set(lock.canonicalRoomRef, lockedNum);
    }
    for (const cRef of lock.approvedCharacterRefs ?? []) {
      if (cRef && !lockedCharSource.has(cRef)) {
        lockedCharSource.set(cRef, lockedNum);
      }
    }
    for (const pRef of lock.approvedPropRefs ?? []) {
      if (pRef && !lockedPropSource.has(pRef)) {
        lockedPropSource.set(pRef, lockedNum);
      }
    }
  }

  const roomRef = locationSpec.canonicalRoomRef;
  const roomFilePath = resolveRoomReferencePath(roomRef);
  const roomInherited = lockedRoomSource.get(roomRef) ?? null;
  const roomReused = roomInherited !== null || existingSet.has(roomFilePath);
  const roomDelta: ResolvedAssetDelta = {
    assetKind: 'room',
    refId: roomRef,
    filePath: roomFilePath,
    status: roomReused ? 'REUSED_LOCKED' : 'DELTA_TO_GENERATE',
    inheritedFromScene: roomInherited,
    reason:
      roomInherited !== null
        ? `Reusing locked room 360° master from approved Scene ${String(roomInherited).padStart(3, '0')}`
        : existingSet.has(roomFilePath)
          ? 'Found verified room file on disk'
          : 'New location plate required before Stage 1 keyframes',
  };

  const characters: ResolvedAssetDelta[] = scene.characterKeys
    .map((ck) => CHARACTER_REFERENCE_BIBLE[ck])
    .filter(Boolean)
    .map((spec) => {
      const entry = resolveCharacterReferenceEntry(spec.lookRefId);
      const inherited = lockedCharSource.get(spec.lookRefId) ?? null;
      const reused = inherited !== null || existingSet.has(entry.filePath);
      return {
        assetKind: 'character',
        refId: spec.lookRefId,
        filePath: entry.filePath,
        status: reused ? 'REUSED_LOCKED' : 'DELTA_TO_GENERATE',
        inheritedFromScene: inherited,
        reason:
          inherited !== null
            ? `Reusing locked character turnaround from approved Scene ${String(inherited).padStart(3, '0')}`
            : existingSet.has(entry.filePath)
              ? 'Found verified character sheet on disk'
              : `Generate new single-character look sheet for '${spec.lookRefId}'`,
      };
    });

  const props: ResolvedAssetDelta[] = locationSpec.canonicalProps.map((propRef) => {
    const filePath = resolvePropReferencePath(propRef);
    const inherited = lockedPropSource.get(propRef) ?? null;
    const reused = inherited !== null || existingSet.has(filePath);
    return {
      assetKind: 'prop',
      refId: propRef,
      filePath,
      status: reused ? 'REUSED_LOCKED' : 'DELTA_TO_GENERATE',
      inheritedFromScene: inherited,
      reason:
        inherited !== null
          ? `Reusing locked prop sheet from approved Scene ${String(inherited).padStart(3, '0')}`
          : existingSet.has(filePath)
            ? 'Found verified prop sheet on disk'
            : `Generate missing prop sheet delta '${propRef}'`,
    };
  });

  const allDeltas = [roomDelta, ...characters, ...props];
  const reusedLockedCount = allDeltas.filter((d) => d.status === 'REUSED_LOCKED').length;
  const deltaToGenerateCount = allDeltas.filter((d) => d.status === 'DELTA_TO_GENERATE').length;

  const pad3 = String(scene.sceneNumber).padStart(3, '0');
  const scFolder = `SC_${pad3}`;
  const dRoot = (params.driveRoot?.trim() || 'production_drive').replace(/\/+$/, '');
  const effectivePlanMode = params.planMode ?? resolveDefaultPlanMode(scene);
  const cuts = compileSceneShotList(
    scene.sceneNumber,
    {},
    params.allowCutIns ?? false,
    { planMode: effectivePlanMode },
  );
  const linearQueueCutIds = cuts.map((c) => c.cutId);
  assertLinearChronologicalOrder(linearQueueCutIds);

  const linearQueueItems: LinearQueueCutItem[] = cuts.map((cut, queueIndex) => ({
    queueIndex,
    cutId: cut.cutId,
    title: cut.title,
    singleKeyframeRef: cut.singleKeyframeRef,
    outputClipPath: `${dRoot}/${scFolder}/03_RAW_15S_4K_ROLLS/${cut.cutId}.mov`,
  }));

  return {
    sceneNumber: scene.sceneNumber,
    sceneTitle: scene.title,
    slugline: scene.slugline,
    locationKey,
    planMode: effectivePlanMode,
    room: roomDelta,
    characters,
    props,
    reusedLockedCount,
    deltaToGenerateCount,
    linearQueueCutIds,
    linearQueueItems,
    readyForLinearShotQueue: deltaToGenerateCount === 0,
  };
}
