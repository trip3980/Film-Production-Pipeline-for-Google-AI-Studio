// SPDX-License-Identifier: Apache-2.0
import { releaseCanvasMemory } from '../lib/pdfIngredientSlicer';
import type { FlowIngredientSpec } from '../lib/sceneAutoResolver';
import type { FlowMasterSheetRecord } from '../types/projectPack';
import type {
  BoundFlowReferenceSlot,
  FlowSlotTargetAngle,
  LightingClock,
} from '../types/promptBubbles';

export const FLOW_MASTER_BG_HEX = '#FAF5E8';
export const FLOW_MASTER_BG_RGB: readonly [number, number, number] = [250, 245, 232];
export const FLOW_MASTER_WIDTH = 3840;
export const FLOW_MASTER_HEIGHT = 2160;
export const FLOW_MASTER_FALLBACK_WIDTH = 3200;
export const FLOW_MASTER_FALLBACK_HEIGHT = 1800;
export const FLOW_MASTER_GUTTER_PX = 32;
export const FLOW_MASTER_PNG_TARGET_MAX_BYTES = 10 * 1024 * 1024; // 10 MB crisp PNG target
export const FLOW_MASTER_HARD_MAX_BYTES = 18 * 1024 * 1024; // < 20 MB Google Flow hard cap
export const FLOW_TALL_STRIP_ASPECT_THRESHOLD = 1.35; // height / width > 1.35

export const FLOW_PDF_REJECTION_TOAST =
  'Google Flow accepts image plates only (.png/.jpg/.webp). Export or attach the 16:9 Pure-Artwork Master .png instead of the PDF packet.';

export const FLOW_TALL_STRIP_BANNER_MESSAGE =
  'Tall vertical strip detected — Flow will shrink its details. Click [Repack into 16:9 Grid] to keep full 4K sharpness.';

export const FLOW_SLOT_TARGET_ANGLE_OPTIONS: ReadonlyArray<{
  id: FlowSlotTargetAngle;
  label: string;
  tooltip: string;
}> = [
  {
    id: 'auto',
    label: 'Auto',
    tooltip: 'Automatically selects the matching quadrant view from shot framing and INT./EXT. staging.',
  },
  {
    id: 'exterior_closed',
    label: 'Exterior Closed',
    tooltip: 'Samples the exterior closed-door / street or porch view on the 16:9 Master sheet.',
  },
  {
    id: 'all_open_rig',
    label: 'All-Open Rig',
    tooltip: 'Samples the open-doors / open-hood or full spatial cutaway view on the 16:9 Master sheet.',
  },
  {
    id: 'interior_cabin',
    label: 'Interior Cabin',
    tooltip: 'Samples the interior cabin or room sightline and composites exterior scenery cleanly through glass.',
  },
  {
    id: 'closeup_detail',
    label: 'Close-Up Detail',
    tooltip: 'Samples the close-up expression, hands, or tactile hero-prop detail quadrant.',
  },
];

export interface MasterGridCellRect {
  index: number;
  col: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MasterGridLayoutPlan {
  gridLayout: '2x2' | '3x2';
  cols: 2 | 3;
  rows: 2;
  canvasWidth: number;
  canvasHeight: number;
  gutterPx: number;
  cells: MasterGridCellRect[];
}

export interface StitchedFlowMasterPngResult {
  blob: Blob;
  mimeType: 'image/png' | 'image/webp';
  masterFilename: string;
  masterId: string;
  handle: `@${string}`;
  lightingClock: LightingClock | 'OUTFIT';
  gridLayout: '2x2' | '3x2';
  plateCount: number;
  width: number;
  height: number;
  byteSize: number;
}

/**
 * Parses a screenplay scene's lighting clock (`DAY`, `DUSK`, or `NIGHT`) from its slugline and era
 * so sunny daytime plates and nocturnal slate-indigo / glowing-headlight plates NEVER share one sheet.
 */
export function parseSceneLightingClock(
  slugline: string,
  era?: string,
  isNocturnalHint?: boolean,
): LightingClock {
  if (isNocturnalHint) {
    return 'NIGHT';
  }
  const combined = `${slugline} ${era ?? ''}`.toUpperCase();
  if (
    /\b(?:NIGHT|LATE\s+NIGHT|MIDNIGHT|OVERNIGHT|PRE-DAWN|12:\d{2}\s*A\.?M\.?|[1-4]:\d{2}\s*A\.?M\.?)\b/.test(
      combined,
    )
  ) {
    return 'NIGHT';
  }
  if (/\b(?:DUSK|SUNSET|EVENING|TWILIGHT|GOLDEN\s+HOUR|MAGIC\s+HOUR|DAWN)\b/.test(combined)) {
    return 'DUSK';
  }
  return 'DAY';
}

/**
 * Formats a concise, human-scannable location label from a full screenplay slugline
 * for the calm Left Sidebar (e.g. `INT. CORVETTE SHOWROOM - DAY` -> `Corvette Showroom`).
 */
export function formatShortSceneLocation(slugline: string): string {
  const withoutIntExt = slugline
    .replace(/^(?:INT\.\/EXT\.|EXT\.\/INT\.|I\/E\.|INT\.|EXT\.)\s*/i, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const segments = withoutIntExt
    .split(/\s+-\s+|\s+—\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const timeOrEraRegex =
    /^(?:DAY|NIGHT|LATE\s+NIGHT|DAWN|DUSK|MORNING|EARLY\s+MORNING|LATE\s+MORNING|LATE\s+AFTERNOON|EARLY\s+AFTERNOON|AFTERNOON|EARLY\s+EVENING|LATE\s+EVENING|EVENING|SUNSET|TWILIGHT|MIDNIGHT|CONTINUOUS|MOMENTS\s+LATER|LATER|SAME|SAME\s+TIME|FLASHBACK|PRESENT|MONTAGE|(?:EARLY|MID|LATE)\s+\d{4}S?|\d{4}S?|\d{1,2}:\d{2}\s*(?:A\.?M\.?|P\.?M\.?))$/i;

  const cityRegionOnlyRegex =
    /^(?:LOS\s+ANGELES|SANTA\s+AMELIA|DOWNTOWN\s+SANTA\s+AMELIA|MEXICO\s+CITY|NEW\s+YORK(?:\s+CITY)?|QUEENS|MANHATTAN|CIUDAD\s+SAN\s+MART[IÍ]N|PALOS\s+VERDES(?:\s+PENINSULA)?|CALIFORNIA|MEXICO)$/i;

  const nonTime = segments.filter((seg, idx) => idx === 0 || !timeOrEraRegex.test(seg));
  let rawLoc = withoutIntExt || 'Stage';
  if (nonTime.length >= 2) {
    const lastSeg = nonTime[nonTime.length - 1];
    rawLoc = cityRegionOnlyRegex.test(lastSeg) ? nonTime[0] : lastSeg;
  } else if (nonTime.length === 1) {
    rawLoc = nonTime[0];
  }

  const titled = rawLoc
    .toLowerCase()
    .replace(/(^|[\s/-])([a-z])/g, (_, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`)
    .replace(/\bNyc\b/g, 'NYC')
    .replace(/\bLax\b/g, 'LAX')
    .replace(/\bUcla\b/g, 'UCLA')
    .replace(/\bTv\b/g, 'TV')
    .replace(/\bEr\b/g, 'ER')
    .replace(/\bIcu\b/g, 'ICU');

  return titled.length > 26 ? `${titled.slice(0, 25).trimEnd()}…` : titled;
}

/**
 * Detects whether an ingredient represents a vehicle or enclosed cabin subject
 * (Corvette, Impala, car, bus, subway, train, airliner cabin, truck) requiring Day/Night headlight
 * separation and `#FAF5E8` windshield/window background compositing cues on interior cabin shots.
 * Matches strictly on `handle` + `label` so bedrooms mentioning a poster/toy car in `visualDescriptor`
 * are never misclassified as vehicles.
 */
export function isVehicleOrCabinIngredient(
  handle: string,
  label: string,
  _visualDescriptor?: string,
): boolean {
  const hay = `${handle} ${label}`.toLowerCase();
  return /\b(?:corvette|impala|chevy|chevrolet|sedan|coupe|car|vehicle|convertible|t-top|automobile|truck|pickup|bus|greyhound|subway|train|cab|taxi|station\s+wagon|airliner|727|jet\s+cabin|windshield|dashboard)\b/.test(
    hay,
  );
}

/**
 * Normalizes an `@Handle` stem before appending `_Outfit_Master.png` or `_{Day|Dusk|Night}_Master.png`
 * so handles that already end in `_01`, `_Day_01`, or `_Night_01b` produce clean canonical Master filenames.
 */
export function normalizeMasterHandleStem(
  handle: string,
  stripTrailingDayNight = false,
): string {
  let stem = handle.replace(/^@+/, '').replace(/[^A-Za-z0-9_-]/g, '_').trim();
  stem = stem.replace(/_Master$/i, '').replace(/_Outfit$/i, '');
  if (stripTrailingDayNight) {
    stem = stem
      .replace(/_(?:Day|Dusk|Night)_[0-9]+[a-z]?$/i, '')
      .replace(/_(?:Day|Dusk|Night)$/i, '')
      .replace(/_0[1-9][a-z]?$/i, '');
  }
  return stem || 'Reference_Asset';
}

export function buildFlowMasterId(
  handle: `@${string}`,
  lightingClock: LightingClock | 'OUTFIT',
): string {
  return `${handle}::${lightingClock}`;
}

/**
 * Builds the canonical `3840x2160` (`16:9`) Pure-Artwork Master `.png` filename:
 * - Characters -> `<HandleStem>_Outfit_Master.png`
 * - Locations & Vehicles/Props -> `<LocationOrPropStem>_{Day|Dusk|Night}_Master.png`
 *   (with `DUSK` automatically falling back to `_Day_Master.png` unless a dedicated Dusk Master is attached).
 */
export function buildMasterSheetFilename(params: {
  handle: `@${string}`;
  kind: 'character' | 'scene' | 'prop';
  lightingClock: LightingClock | 'OUTFIT';
  availableMasterSheets?: Record<string, FlowMasterSheetRecord>;
  preferExplicitDusk?: boolean;
}): {
  masterFilename: string;
  effectiveClock: LightingClock | 'OUTFIT';
} {
  if (params.kind === 'character' || params.lightingClock === 'OUTFIT') {
    const charStem = normalizeMasterHandleStem(params.handle, false);
    return {
      masterFilename: `${charStem}_Outfit_Master.png`,
      effectiveClock: 'OUTFIT',
    };
  }

  const baseStem = normalizeMasterHandleStem(params.handle, true);
  let resolvedClock: LightingClock = params.lightingClock;
  if (resolvedClock === 'DUSK' && !params.preferExplicitDusk) {
    const duskId = buildFlowMasterId(params.handle, 'DUSK');
    const hasExplicitDuskMaster = Boolean(params.availableMasterSheets?.[duskId]);
    if (!hasExplicitDuskMaster) {
      resolvedClock = 'DAY';
    }
  }

  const clockSuffix =
    resolvedClock === 'NIGHT' ? 'Night' : resolvedClock === 'DUSK' ? 'Dusk' : 'Day';

  return {
    masterFilename: `${baseStem}_${clockSuffix}_Master.png`,
    effectiveClock: resolvedClock,
  };
}

/**
 * Infers the natural default `FlowSlotTargetAngle` when a slot is set to `'auto'`
 * based on shot framing, `INT./EXT.` slugline, and action prose.
 */
export function inferEffectiveSlotAngle(params: {
  slotRole: BoundFlowReferenceSlot['slotRole'];
  explicitAngle: FlowSlotTargetAngle;
  slugline: string;
  shotScaleLabel: string;
  actionText: string;
  isVehicle: boolean;
}): FlowSlotTargetAngle {
  if (params.explicitAngle !== 'auto') {
    return params.explicitAngle;
  }

  const scaleLower = params.shotScaleLabel.toLowerCase();
  const slugUpper = params.slugline.trim().toUpperCase();
  const actionLower = params.actionText.toLowerCase();
  const isCloseShot =
    /\b(?:insert|extreme\s+close|close-up|macro|detail)\b/.test(scaleLower) ||
    /\b(?:wrist|watch|hands|fingers|sketch|dial|steering\s+wheel|collar)\b/.test(actionLower);

  if (params.slotRole === 'vehicle_or_prop_master') {
    if (params.isVehicle) {
      const isInsideCabin =
        (slugUpper.startsWith('INT.') &&
          /\b(?:CORVETTE|IMPALA|CAR|CABIN|BUS|TRAIN|SUBWAY|TRUCK|SEAT)\b/.test(slugUpper)) ||
        /\b(?:dashboard|steering\s+wheel|passenger\s+seat|driver\s+seat|windshield|rearview)\b/.test(
          actionLower,
        );
      if (isInsideCabin) return 'interior_cabin';
      if (/\b(?:open\s+door|trunk|hood|loading|climbs\s+in|steps\s+out)\b/.test(actionLower)) {
        return 'all_open_rig';
      }
      if (isCloseShot) return 'closeup_detail';
      return 'exterior_closed';
    }
    return isCloseShot ? 'closeup_detail' : 'exterior_closed';
  }

  if (params.slotRole === 'location_master') {
    if (slugUpper.startsWith('EXT.')) {
      return 'exterior_closed';
    }
    if (isCloseShot) {
      return 'closeup_detail';
    }
    return 'interior_cabin';
  }

  // Character primary or secondary outfit master
  return isCloseShot ? 'closeup_detail' : 'auto';
}

/**
 * Produces a 2D-safe, 3D-lexicon-free (`BLENDER_3D_LEAK_REGEX`-clean) Master-Sheet quadrant sampling phrase.
 */
export function describeMasterSlotAngleCue(params: {
  slotRole: BoundFlowReferenceSlot['slotRole'];
  effectiveAngle: FlowSlotTargetAngle;
  lightingClock: LightingClock | 'OUTFIT';
  isVehicle: boolean;
  shotScaleLabel: string;
}): string {
  const isNight = params.lightingClock === 'NIGHT';
  const clockWord = isNight ? 'night' : params.lightingClock === 'DUSK' ? 'dusk' : 'day';

  if (params.slotRole === 'character_primary_master' || params.slotRole === 'character_secondary_master') {
    switch (params.effectiveAngle) {
      case 'closeup_detail':
        return 'sample 2x2 facial expression and hands close-up study';
      case 'exterior_closed':
        return 'sample full-body standing front turnaround view';
      case 'all_open_rig':
        return 'sample full-body dynamic gesture pose view';
      case 'interior_cabin':
        return 'sample seatedwaist-up three-quarter conversation view'.replace(
          'seatedwaist-up',
          'seated waist-up',
        );
      default: {
        const scaleLower = params.shotScaleLabel.toLowerCase();
        if (/\b(?:wide|master|establishing|full)\b/.test(scaleLower)) {
          return 'sample full-body turnaround silhouette view';
        }
        return 'sample medium 3/4 character turnaround view';
      }
    }
  }

  if (params.isVehicle) {
    switch (params.effectiveAngle) {
      case 'interior_cabin':
        return isNight
          ? 'sample interior glowing-dash cabin view, closed T-tops; composite night exterior cleanly through glass beyond #FAF5E8 studio plate'
          : 'sample interior cabin view, closed T-tops; composite daylight exterior cleanly through windshield beyond #FAF5E8 studio plate';
      case 'all_open_rig':
        return `sample open-doors and hood ${clockWord} cutaway view`;
      case 'closeup_detail':
        return `sample tactile chrome, wheel, and dashboard detail ${clockWord} view`;
      default:
        return isNight
          ? 'sample exterior closed T-tops night view with warm headlights'
          : `sample exterior closed-body ${clockWord} three-quarter view`;
    }
  }

  if (params.slotRole === 'location_master') {
    switch (params.effectiveAngle) {
      case 'exterior_closed':
        return `sample exterior approach and facade ${clockWord} view`;
      case 'all_open_rig':
        return `sample wide 4-wall architectural cutaway ${clockWord} view`;
      case 'closeup_detail':
        return `sample architectural surface and tabletop detail ${clockWord} view`;
      default:
        return `sample interior eye-level room ${clockWord} view`;
    }
  }

  // Hero prop / non-vehicle Slot 3
  if (params.effectiveAngle === 'closeup_detail') {
    return 'sample macro tactile hero-prop front detail view';
  }
  return `sample isolated #FAF5E8 hero-prop ${clockWord} study view`;
}

/**
 * Routes a shot's active ingredients into Google Flow's strict `<= 3` 16:9 Pure-Artwork Master PNG slots:
 * - Slot 1: Location Master (`_Day_Master.png` / `_Dusk_Master.png` / `_Night_Master.png`)
 * - Slot 2: Primary Character Outfit Master (`_Outfit_Master.png`)
 * - Slot 3: Secondary Character Outfit Master OR Hero Vehicle/Prop Master (`_Day_Master.png` / `_Night_Master.png`)
 */
export function resolveShotFlowReferenceSlots(params: {
  slugline: string;
  era?: string;
  isNocturnalHint?: boolean;
  shotScaleLabel: string;
  actionText: string;
  primaryCharacter: FlowIngredientSpec | null;
  secondaryCharacter?: FlowIngredientSpec | null;
  sceneAndPropIngredients: readonly FlowIngredientSpec[];
  slotTargetAngles?: Partial<Record<1 | 2 | 3, FlowSlotTargetAngle>>;
  availableMasterSheets?: Record<string, FlowMasterSheetRecord>;
}): {
  lightingClock: LightingClock;
  slots: BoundFlowReferenceSlot[];
} {
  const lightingClock = parseSceneLightingClock(
    params.slugline,
    params.era,
    params.isNocturnalHint,
  );

  const primaryLocation =
    params.sceneAndPropIngredients.find((s) => s.kind === 'scene') ??
    params.sceneAndPropIngredients[0] ??
    null;
  const heroPropOrVehicle =
    params.sceneAndPropIngredients.find((s) => s !== primaryLocation) ?? null;

  const slots: BoundFlowReferenceSlot[] = [];

  // Slot 1 — Location Master (Day / Dusk / Night)
  if (primaryLocation) {
    const locVehicle = isVehicleOrCabinIngredient(
      primaryLocation.handle,
      primaryLocation.label,
      primaryLocation.visualDescriptor,
    );
    const { masterFilename, effectiveClock } = buildMasterSheetFilename({
      handle: primaryLocation.handle,
      kind: 'scene',
      lightingClock,
      availableMasterSheets: params.availableMasterSheets,
    });
    const explicitAngle = params.slotTargetAngles?.[1] ?? 'auto';
    const effectiveAngle = inferEffectiveSlotAngle({
      slotRole: 'location_master',
      explicitAngle,
      slugline: params.slugline,
      shotScaleLabel: params.shotScaleLabel,
      actionText: params.actionText,
      isVehicle: locVehicle,
    });
    slots.push({
      slotNumber: 1,
      slotRole: 'location_master',
      roleLabel: 'Location Master',
      handle: primaryLocation.handle,
      label: primaryLocation.label,
      masterFilename,
      lightingClock: effectiveClock,
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'location_master',
        effectiveAngle,
        lightingClock: effectiveClock,
        isVehicle: locVehicle,
        shotScaleLabel: params.shotScaleLabel,
      }),
      isVehicleOrCabinSubject: locVehicle,
    });
  }

  // Slot 2 — Primary Character Outfit Master
  if (params.primaryCharacter && slots.length < 3) {
    const slotNum = (slots.length + 1) as 1 | 2 | 3;
    const { masterFilename } = buildMasterSheetFilename({
      handle: params.primaryCharacter.handle,
      kind: 'character',
      lightingClock: 'OUTFIT',
      availableMasterSheets: params.availableMasterSheets,
    });
    const explicitAngle = params.slotTargetAngles?.[slotNum] ?? 'auto';
    const effectiveAngle = inferEffectiveSlotAngle({
      slotRole: 'character_primary_master',
      explicitAngle,
      slugline: params.slugline,
      shotScaleLabel: params.shotScaleLabel,
      actionText: params.actionText,
      isVehicle: false,
    });
    slots.push({
      slotNumber: slotNum,
      slotRole: 'character_primary_master',
      roleLabel: 'Character 1 Outfit Master',
      handle: params.primaryCharacter.handle,
      label: params.primaryCharacter.label,
      masterFilename,
      lightingClock: 'OUTFIT',
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'character_primary_master',
        effectiveAngle,
        lightingClock: 'OUTFIT',
        isVehicle: false,
        shotScaleLabel: params.shotScaleLabel,
      }),
      isVehicleOrCabinSubject: false,
    });
  }

  // Slot 3 — Hero Vehicle/Prop Master OR Secondary Character Outfit Master
  if (heroPropOrVehicle && slots.length < 3) {
    const slotNum = (slots.length + 1) as 1 | 2 | 3;
    const isVeh = isVehicleOrCabinIngredient(
      heroPropOrVehicle.handle,
      heroPropOrVehicle.label,
      heroPropOrVehicle.visualDescriptor,
    );
    const { masterFilename, effectiveClock } = buildMasterSheetFilename({
      handle: heroPropOrVehicle.handle,
      kind: 'prop',
      lightingClock,
      availableMasterSheets: params.availableMasterSheets,
    });
    const explicitAngle = params.slotTargetAngles?.[slotNum] ?? 'auto';
    const effectiveAngle = inferEffectiveSlotAngle({
      slotRole: 'vehicle_or_prop_master',
      explicitAngle,
      slugline: params.slugline,
      shotScaleLabel: params.shotScaleLabel,
      actionText: params.actionText,
      isVehicle: isVeh,
    });
    slots.push({
      slotNumber: slotNum,
      slotRole: 'vehicle_or_prop_master',
      roleLabel: isVeh ? 'Hero Vehicle Master' : 'Hero Prop Master',
      handle: heroPropOrVehicle.handle,
      label: heroPropOrVehicle.label,
      masterFilename,
      lightingClock: effectiveClock,
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'vehicle_or_prop_master',
        effectiveAngle,
        lightingClock: effectiveClock,
        isVehicle: isVeh,
        shotScaleLabel: params.shotScaleLabel,
      }),
      isVehicleOrCabinSubject: isVeh,
    });
  } else if (
    params.secondaryCharacter &&
    params.secondaryCharacter.handle !== params.primaryCharacter?.handle &&
    slots.length < 3
  ) {
    const slotNum = (slots.length + 1) as 1 | 2 | 3;
    const { masterFilename } = buildMasterSheetFilename({
      handle: params.secondaryCharacter.handle,
      kind: 'character',
      lightingClock: 'OUTFIT',
      availableMasterSheets: params.availableMasterSheets,
    });
    const explicitAngle = params.slotTargetAngles?.[slotNum] ?? 'auto';
    const effectiveAngle = inferEffectiveSlotAngle({
      slotRole: 'character_secondary_master',
      explicitAngle,
      slugline: params.slugline,
      shotScaleLabel: params.shotScaleLabel,
      actionText: params.actionText,
      isVehicle: false,
    });
    slots.push({
      slotNumber: slotNum,
      slotRole: 'character_secondary_master',
      roleLabel: 'Character 2 Outfit Master',
      handle: params.secondaryCharacter.handle,
      label: params.secondaryCharacter.label,
      masterFilename,
      lightingClock: 'OUTFIT',
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'character_secondary_master',
        effectiveAngle,
        lightingClock: 'OUTFIT',
        isVehicle: false,
        shotScaleLabel: params.shotScaleLabel,
      }),
      isVehicleOrCabinSubject: false,
    });
  }

  return {
    lightingClock,
    slots: slots.slice(0, 3),
  };
}

/**
 * Formats the concise Master-Sheet View Selection Clause for the Google Flow `INGREDIENTS:` slot.
 * Uses parentheses `()` (never square brackets `[]`) and emits each slot's `@Handle` once alongside its
 * `16:9` Master `.png` filename so `@Handle` count stays strictly `<= 3`.
 */
export function buildMasterSheetViewSelectionClause(
  slots: readonly BoundFlowReferenceSlot[],
  compact = false,
): string {
  if (slots.length === 0) return '';
  const capped = slots.slice(0, 3);
  const masterFiles = capped.map((s) => s.masterFilename).join(', ');
  const items = capped.map((slot) =>
    compact
      ? `${slot.slotNumber}) ${slot.handle} (${slot.resolvedAngleCue})`
      : `Slot ${slot.slotNumber} ${slot.handle} (${slot.resolvedAngleCue})`,
  );
  return `Attach Image Plates (${masterFiles}): 16:9 Pure-Artwork Masters — ${items.join(' · ')}.`;
}

/**
 * Pure deterministic layout calculator for `3840x2160` (`16:9`) Pure-Artwork Master PNG grids:
 * - `1..4` plates -> balanced `2x2` grid
 * - `5..6` plates -> balanced `3x2` grid
 * Uses clean `32px` `#FAF5E8` outer margins and breathing gutters with zero borders or divider lines.
 */
export function computeMasterGridCellRects(
  plateCount: number,
  canvasWidth = FLOW_MASTER_WIDTH,
  canvasHeight = FLOW_MASTER_HEIGHT,
  gutterPx = FLOW_MASTER_GUTTER_PX,
): MasterGridLayoutPlan {
  const clampedCount = Math.max(1, Math.min(6, Math.round(plateCount)));
  const cols: 2 | 3 = clampedCount <= 4 ? 2 : 3;
  const rows: 2 = 2;
  const gridLayout: '2x2' | '3x2' = cols === 2 ? '2x2' : '3x2';

  const usableW = Math.max(cols, canvasWidth - gutterPx * (cols + 1));
  const usableH = Math.max(rows, canvasHeight - gutterPx * (rows + 1));
  const cellW = Math.floor(usableW / cols);
  const cellH = Math.floor(usableH / rows);

  const cells: MasterGridCellRect[] = [];
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const index = r * cols + c;
      cells.push({
        index,
        col: c,
        row: r,
        x: gutterPx + c * (cellW + gutterPx),
        y: gutterPx + r * (cellH + gutterPx),
        width: cellW,
        height: cellH,
      });
    }
  }

  return {
    gridLayout,
    cols,
    rows,
    canvasWidth,
    canvasHeight,
    gutterPx,
    cells,
  };
}

/**
 * Detects tall vertical composite strips (`height / width > 1.35`) that Google Flow would shrink/letterbox.
 */
export function detectTallVerticalStrip(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return false;
  }
  return height / width > FLOW_TALL_STRIP_ASPECT_THRESHOLD;
}

function loadHtmlImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined' || typeof URL === 'undefined') {
      reject(new Error('Browser HTML5 Image decoder is unavailable in this environment.'));
      return;
    }
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode reference image plate.'));
    };
    img.src = url;
  });
}

function encodeCanvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/webp',
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Canvas failed to encode ${mimeType}.`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

interface DrawableSourceSlice {
  source: CanvasImageSource;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function renderSlicesOnto16x9Canvas(params: {
  slices: readonly DrawableSourceSlice[];
  canvasWidth: number;
  canvasHeight: number;
  gutterPx: number;
}): {
  canvas: HTMLCanvasElement;
  plan: MasterGridLayoutPlan;
} {
  if (typeof document === 'undefined') {
    throw new Error('HTML5 Canvas is only available in browser environments.');
  }
  const plan = computeMasterGridCellRects(
    params.slices.length,
    params.canvasWidth,
    params.canvasHeight,
    params.gutterPx,
  );
  const canvas = document.createElement('canvas');
  canvas.width = params.canvasWidth;
  canvas.height = params.canvasHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize 2D context for 16:9 Flow Master PNG stitcher.');
  }

  // Exact solid #FAF5E8 (rgb(250, 245, 232)) pure-artwork studio fill — zero borders, zero text, zero dividers
  ctx.fillStyle = FLOW_MASTER_BG_HEX;
  ctx.fillRect(0, 0, params.canvasWidth, params.canvasHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  params.slices.slice(0, 6).forEach((slice, idx) => {
    const cell = plan.cells[idx];
    if (!cell || slice.sw <= 0 || slice.sh <= 0) return;
    const scale = Math.min(cell.width / slice.sw, cell.height / slice.sh);
    const drawW = Math.max(1, Math.round(slice.sw * scale));
    const drawH = Math.max(1, Math.round(slice.sh * scale));
    const drawX = cell.x + Math.floor((cell.width - drawW) / 2);
    const drawY = cell.y + Math.floor((cell.height - drawH) / 2);
    ctx.drawImage(
      slice.source,
      slice.sx,
      slice.sy,
      slice.sw,
      slice.sh,
      drawX,
      drawY,
      drawW,
      drawH,
    );
  });

  return { canvas, plan };
}

async function encodeMasterCanvasWithSizeGuard(params: {
  slices: readonly DrawableSourceSlice[];
  handle: `@${string}`;
  kind: 'character' | 'scene' | 'prop';
  lightingClock: LightingClock | 'OUTFIT';
}): Promise<StitchedFlowMasterPngResult> {
  const { masterFilename, effectiveClock } = buildMasterSheetFilename({
    handle: params.handle,
    kind: params.kind,
    lightingClock: params.lightingClock,
    preferExplicitDusk: params.lightingClock === 'DUSK',
  });
  const masterId = buildFlowMasterId(params.handle, effectiveClock);

  let primaryCanvas: HTMLCanvasElement | null = null;
  let fallbackCanvas: HTMLCanvasElement | null = null;

  try {
    const rendered4k = renderSlicesOnto16x9Canvas({
      slices: params.slices,
      canvasWidth: FLOW_MASTER_WIDTH,
      canvasHeight: FLOW_MASTER_HEIGHT,
      gutterPx: FLOW_MASTER_GUTTER_PX,
    });
    primaryCanvas = rendered4k.canvas;
    const png4k = await encodeCanvasToBlob(primaryCanvas, 'image/png');

    if (png4k.size <= FLOW_MASTER_PNG_TARGET_MAX_BYTES) {
      return {
        blob: png4k,
        mimeType: 'image/png',
        masterFilename,
        masterId,
        handle: params.handle,
        lightingClock: effectiveClock,
        gridLayout: rendered4k.plan.gridLayout,
        plateCount: Math.min(6, params.slices.length),
        width: FLOW_MASTER_WIDTH,
        height: FLOW_MASTER_HEIGHT,
        byteSize: png4k.size,
      };
    }

    // Fallback 1: 3200 x 1800 crisp 16:9 PNG when raw 4K PNG exceeds 10 MB
    const rendered3200 = renderSlicesOnto16x9Canvas({
      slices: params.slices,
      canvasWidth: FLOW_MASTER_FALLBACK_WIDTH,
      canvasHeight: FLOW_MASTER_FALLBACK_HEIGHT,
      gutterPx: 28,
    });
    fallbackCanvas = rendered3200.canvas;
    const png3200 = await encodeCanvasToBlob(fallbackCanvas, 'image/png');

    if (png3200.size <= FLOW_MASTER_HARD_MAX_BYTES) {
      return {
        blob: png3200,
        mimeType: 'image/png',
        masterFilename,
        masterId,
        handle: params.handle,
        lightingClock: effectiveClock,
        gridLayout: rendered3200.plan.gridLayout,
        plateCount: Math.min(6, params.slices.length),
        width: FLOW_MASTER_FALLBACK_WIDTH,
        height: FLOW_MASTER_FALLBACK_HEIGHT,
        byteSize: png3200.size,
      };
    }

    // Fallback 2: 3840 x 2160 high-fidelity 0.94 WebP so file strictly stays < 20 MB for Google Flow
    const webp4k = await encodeCanvasToBlob(primaryCanvas, 'image/webp', 0.94);
    return {
      blob: webp4k,
      mimeType: 'image/webp',
      masterFilename: masterFilename.replace(/\.png$/i, '.webp'),
      masterId,
      handle: params.handle,
      lightingClock: effectiveClock,
      gridLayout: rendered4k.plan.gridLayout,
      plateCount: Math.min(6, params.slices.length),
      width: FLOW_MASTER_WIDTH,
      height: FLOW_MASTER_HEIGHT,
      byteSize: webp4k.size,
    };
  } finally {
    releaseCanvasMemory(primaryCanvas);
    releaseCanvasMemory(fallbackCanvas);
  }
}

/**
 * Stitches 2 to 6 pure-artwork `.png` / `.jpg` / `.webp` angle plates for a single lighting clock
 * (`DAY`, `DUSK`, `NIGHT`, or `OUTFIT`) into a `3840 x 2160` (`16:9`) `#FAF5E8` Pure-Artwork Master `.png`
 * with `32px` gutters, zero divider lines, zero captions, and zero borders.
 */
export async function stitchFlowMasterGrid16x9(params: {
  plateBlobs: readonly Blob[];
  handle: `@${string}`;
  kind: 'character' | 'scene' | 'prop';
  lightingClock: LightingClock | 'OUTFIT';
}): Promise<StitchedFlowMasterPngResult> {
  if (params.plateBlobs.length === 0) {
    throw new Error('Select between 1 and 6 image plates (.png, .jpg, or .webp) to stitch.');
  }
  const capped = params.plateBlobs.slice(0, 6);
  const decoded = await Promise.all(capped.map((b) => loadHtmlImageFromBlob(b)));
  const slices: DrawableSourceSlice[] = decoded.map((img) => ({
    source: img,
    sx: 0,
    sy: 0,
    sw: Math.max(1, img.naturalWidth || img.width),
    sh: Math.max(1, img.naturalHeight || img.height),
  }));

  return encodeMasterCanvasWithSizeGuard({
    slices,
    handle: params.handle,
    kind: params.kind,
    lightingClock: params.lightingClock,
  });
}

/**
 * Repacks a tall vertical strip (`height / width > 1.35`) horizontally into a crisp `3840 x 2160` (`16:9`)
 * `#FAF5E8` `2x2` or `3x2` Master `.png` so Google Flow never shrinks vertical details.
 */
export async function repackTallVerticalStripTo16x9Grid(params: {
  tallStripBlob: Blob;
  handle: `@${string}`;
  kind: 'character' | 'scene' | 'prop';
  lightingClock: LightingClock | 'OUTFIT';
  bandCount?: 4 | 6;
}): Promise<StitchedFlowMasterPngResult> {
  const img = await loadHtmlImageFromBlob(params.tallStripBlob);
  const totalW = Math.max(1, img.naturalWidth || img.width);
  const totalH = Math.max(1, img.naturalHeight || img.height);
  const ratio = totalH / totalW;
  const bands: 4 | 6 = params.bandCount ?? (ratio > 2.4 ? 6 : 4);
  const bandH = Math.max(1, Math.floor(totalH / bands));

  const slices: DrawableSourceSlice[] = [];
  for (let i = 0; i < bands; i += 1) {
    const sy = i * bandH;
    const sh = i === bands - 1 ? Math.max(1, totalH - sy) : bandH;
    slices.push({
      source: img,
      sx: 0,
      sy,
      sw: totalW,
      sh,
    });
  }

  return encodeMasterCanvasWithSizeGuard({
    slices,
    handle: params.handle,
    kind: params.kind,
    lightingClock: params.lightingClock,
  });
}
