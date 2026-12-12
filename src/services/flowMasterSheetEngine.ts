// SPDX-License-Identifier: Apache-2.0
import { releaseCanvasMemory } from '../lib/pdfIngredientSlicer';
import {
  isPetCharacter,
  resolveCharacterGenderAgeProfile,
} from '../lib/characterIdentityRegistry';
import type { FlowIngredientSpec } from '../lib/sceneAutoResolver';
import type {
  FlowMasterSheetRecord,
  LinkedReferencePlateRecord,
  ManualSlotPlateLink,
} from '../types/projectPack';
import type {
  BoundFlowReferenceSlot,
  DeferredHandheldPropCue,
  FlowSlotTargetAngle,
  LightingClock,
  ShotPlainStagingGuide,
} from '../types/promptBubbles';
import {
  buildHandheldPropsMasterFilename,
  buildVehicleCabinWindowCompositingCue,
  classifyPropRoutingBucket,
  detectSuppressedInlinePropsInAction,
  findBestLinkedPlateForSlot,
  formatPlainHumanPlateBadge,
  isExteriorOpenRigAction,
  isHeroVehicleSubject,
  isInteriorVehicleCabinShot,
  prettifySlugLabelIfNeeded,
} from './plateAutoMatcher';

import {
  FLOW_MASTER_BG_HEX,
  FLOW_MASTER_FALLBACK_GUTTER_PX,
  FLOW_MASTER_FALLBACK_HEIGHT,
  FLOW_MASTER_FALLBACK_WIDTH,
  FLOW_MASTER_GUTTER_PX,
  FLOW_MASTER_HARD_MAX_BYTES,
  FLOW_MASTER_HEIGHT,
  FLOW_MASTER_PNG_TARGET_MAX_BYTES,
  FLOW_MASTER_WIDTH,
  type MasterGridLayoutPlan,
  computeCellDrawPlacement,
  computeCharacter3ColRects,
  computeMasterGridCellRects,
  computeTallVerticalStripBandRects,
} from './flowMasterLayout';
import type {
  FlowMasterWorkerRequest,
  FlowMasterWorkerResponse,
} from './flowMasterWorker';

export {
  CHARACTER_3COL_CENTER_WIDTH,
  CHARACTER_3COL_INNER_GUTTER,
  CHARACTER_3COL_LEFT_WIDTH,
  CHARACTER_3COL_PANEL_HEIGHT,
  CHARACTER_3COL_RIGHT_WIDTH,
  FLOW_MASTER_BG_HEX,
  FLOW_MASTER_BG_RGB,
  FLOW_MASTER_FALLBACK_GUTTER_PX,
  FLOW_MASTER_FALLBACK_HEIGHT,
  FLOW_MASTER_FALLBACK_WIDTH,
  FLOW_MASTER_GUTTER_PX,
  FLOW_MASTER_HARD_MAX_BYTES,
  FLOW_MASTER_HEIGHT,
  FLOW_MASTER_PNG_TARGET_MAX_BYTES,
  FLOW_MASTER_WIDTH,
  FLOW_TALL_STRIP_ASPECT_THRESHOLD,
  computeCellDrawPlacement,
  computeCharacter3ColRects,
  computeMasterGridCellRects,
  computeTallVerticalStripBandRects,
  detectTallVerticalStrip,
  type CellDrawPlacement,
  type MasterGridCellRect,
  type MasterGridLayoutPlan,
  type StripSliceRect,
} from './flowMasterLayout';

export const FLOW_PDF_REJECTION_TOAST =
  'Google Flow accepts image plates only (.png/.jpg/.webp). Export or attach the 16:9 Pure-Artwork Master .png instead of the PDF packet.';

export const FLOW_TALL_STRIP_BANNER_MESSAGE =
  'Tall vertical strip detected — Flow will shrink its details. Click [Repack into 16:9 Pure-Artwork Master PNG] to keep full 4K sharpness.';

export const FLOW_SLOT_TARGET_ANGLE_OPTIONS: ReadonlyArray<{
  id: FlowSlotTargetAngle;
  label: string;
  tooltip: string;
}> = [
  {
    id: 'auto',
    label: 'Auto',
    tooltip: 'Automatically selects the matching quadrant or column view from shot framing and INT./EXT. staging.',
  },
  {
    id: 'exterior_closed',
    label: 'Exterior Closed',
    tooltip: 'Samples the exterior closed-door / street or full-body standing turnaround view on the 16:9 Master sheet.',
  },
  {
    id: 'all_open_rig',
    label: 'All-Open Rig',
    tooltip: 'Samples the straight-on eye-level 4-quadrant all-open doors/hood/trunk rig or full room cutaway view.',
  },
  {
    id: 'interior_cabin',
    label: 'Interior Cabin',
    tooltip: 'Samples the character-free interior cabin or room view and replaces neutral #FAF5E8 outside glass with exterior scenery.',
  },
  {
    id: 'closeup_detail',
    label: 'Close-Up Detail',
    tooltip: 'Samples the 2x2 facial expression bust or tactile mechanical/hero-prop close-up cell.',
  },
  {
    id: 'arm_hand_wrist_detail',
    label: 'Arm / Hand / Wrist Detail',
    tooltip: 'Samples the Right-Column 8-Pose Full-Arm, Sleeve & Wrist/Watch/Hand Continuity Panel on the Character 16:9 Master.',
  },
];



export interface StitchedFlowMasterPngResult {
  blob: Blob;
  mimeType: 'image/png' | 'image/webp';
  masterFilename: string;
  masterId: string;
  handle: `@${string}`;
  lightingClock: LightingClock | 'OUTFIT';
  gridLayout: '2x2' | '3x2' | 'character_3col';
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

  return titled.replace(/\s*(?:…|\.\.\.)+$/g, '').trim();
}

/**
 * Detects whether an ingredient represents a Hero Vehicle ("Vehicle-Character") or enclosed cabin subject
 * (Corvette, Cutlass, Impala, Jaguar, car, bus, subway, train, airliner cabin, truck) requiring Day/Night
 * headlight separation and `#FAF5E8` windshield/window background compositing cues on interior cabin shots.
 */
export function isVehicleOrCabinIngredient(
  handle: string,
  label: string,
  visualDescriptor?: string,
): boolean {
  return isHeroVehicleSubject(handle, label, visualDescriptor);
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
 * - Characters -> `<HandleStem>_Outfit_Master.png` (or `<Character_Name>_<PlateNN>_Sc<ExactSceneRanges>_<Short_Look_Label>_Master.png` when custom-named)
 * - Locations, Pets & Vehicles -> `<LocationOrVehicleStem>_{Day|Dusk|Night}_Master.png`
 *   (with `DUSK` automatically falling back to `_Day_Master.png` unless a dedicated Dusk Master is attached).
 */
export function buildMasterSheetFilename(params: {
  handle: `@${string}`;
  kind: 'character' | 'scene' | 'prop';
  lightingClock: LightingClock | 'OUTFIT';
  availableMasterSheets?: Record<string, FlowMasterSheetRecord>;
  preferExplicitDusk?: boolean;
  customMasterFilenameOverride?: string;
}): {
  masterFilename: string;
  effectiveClock: LightingClock | 'OUTFIT';
} {
  if (params.customMasterFilenameOverride && params.customMasterFilenameOverride.trim()) {
    const cleanName = params.customMasterFilenameOverride.trim();
    const finalName = /\.(?:png|webp|jpe?g)$/i.test(cleanName) ? cleanName : `${cleanName}.png`;
    return {
      masterFilename: finalName,
      effectiveClock: params.kind === 'character' ? 'OUTFIT' : params.lightingClock,
    };
  }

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
  compositionLabel?: string;
  isTactileInsert?: boolean;
  actionText: string;
  isVehicle: boolean;
  isInsideVehicleCabin?: boolean;
}): FlowSlotTargetAngle {
  if (params.explicitAngle !== 'auto') {
    return params.explicitAngle;
  }

  const scaleLower = params.shotScaleLabel.toLowerCase();
  const compLower = (params.compositionLabel ?? '').toLowerCase();
  const slugUpper = params.slugline.trim().toUpperCase();
  const actionLower = params.actionText.toLowerCase();
  const isInsertShot =
    Boolean(params.isTactileInsert) ||
    /\b(?:tactile\s+insert|hand\s+insert|insert|extreme\s+close|macro)\b/.test(scaleLower) ||
    /\b(?:tactile\s+insert|hand\s+insert|insert)\b/.test(compLower);
  const isCloseSingleNonInsert =
    !isInsertShot && /\b(?:medium\s+close|close-up|mcu|cu)\b/.test(scaleLower);
  const isArmWristShot =
    isInsertShot &&
    /\b(?:wrist|watch|forearm|sleeve|hand|hands|fingers|palm|charcoal|eraser|dipstick|wrench)\b/.test(
      actionLower,
    );

  if (params.isVehicle) {
    if (
      params.isInsideVehicleCabin ||
      isInteriorVehicleCabinShot(params.slugline, params.actionText)
    ) {
      return 'interior_cabin';
    }
    if (isExteriorOpenRigAction(params.slugline, params.actionText)) {
      return 'all_open_rig';
    }
    if (isInsertShot) return 'closeup_detail';
    return 'exterior_closed';
  }

  if (params.slotRole === 'vehicle_or_prop_master') {
    return isInsertShot || isCloseSingleNonInsert ? 'closeup_detail' : 'exterior_closed';
  }

  if (params.slotRole === 'location_master') {
    if (slugUpper.startsWith('EXT.')) {
      return 'exterior_closed';
    }
    if (isInsertShot) {
      return 'arm_hand_wrist_detail';
    }
    if (isCloseSingleNonInsert) {
      return 'closeup_detail';
    }
    return 'interior_cabin';
  }

  // Character primary or secondary 3-Column Outfit Master
  if (isArmWristShot) {
    return 'arm_hand_wrist_detail';
  }
  if (params.isInsideVehicleCabin) {
    return 'interior_cabin';
  }
  return isCloseSingleNonInsert || isInsertShot ? 'closeup_detail' : 'auto';
}

/**
 * Produces a 2D-safe, 3D-lexicon-free (`BLENDER_3D_LEAK_REGEX`-clean) Master-Sheet quadrant/column sampling phrase.
 */
export function describeMasterSlotAngleCue(params: {
  slotRole: BoundFlowReferenceSlot['slotRole'];
  effectiveAngle: FlowSlotTargetAngle;
  lightingClock: LightingClock | 'OUTFIT';
  isVehicle: boolean;
  shotScaleLabel: string;
  compositionLabel?: string;
  isTactileInsert?: boolean;
  isPropsGroup?: boolean;
  propItemLabel?: string;
  isPet?: boolean;
}): string {
  const isNight = params.lightingClock === 'NIGHT';
  const clockWord = isNight ? 'night' : params.lightingClock === 'DUSK' ? 'dusk' : 'day';
  const scaleLower = params.shotScaleLabel.toLowerCase();
  const compLower = (params.compositionLabel ?? '').toLowerCase();
  const isInsertShot =
    Boolean(params.isTactileInsert) ||
    params.effectiveAngle === 'arm_hand_wrist_detail' ||
    /\b(?:tactile\s+insert|hand\s+insert|insert|extreme\s+close|macro)\b/.test(scaleLower) ||
    /\b(?:tactile\s+insert|hand\s+insert|insert)\b/.test(compLower);

  if (
    params.slotRole === 'character_primary_master' ||
    params.slotRole === 'character_secondary_master'
  ) {
    if (params.isPet) {
      return 'sample calico housecat feline anatomy and coat-pattern reference view';
    }
    if (params.effectiveAngle === 'arm_hand_wrist_detail') {
      return 'sample right-column 8-pose forearm, sleeve, wrist, and hand continuity study';
    }
    if (params.effectiveAngle === 'closeup_detail') {
      return isInsertShot
        ? 'sample right-column 8-pose forearm, sleeve, wrist, and hand continuity study'
        : 'sample center-column 2x2 facial expression bust and right-column sleeve/hand continuity study';
    }
    switch (params.effectiveAngle) {
      case 'exterior_closed':
        return 'sample left-column full-body outfit silhouette, center-column 2x2 facial expression bust, and right-column hand continuity study';
      case 'all_open_rig':
        return 'sample left-column full-body outfit silhouette and right-column hand continuity study';
      case 'interior_cabin':
        return 'sample seated waist-up three-quarter conversation view with matching sleeve and wrist state';
      default: {
        return 'sample left-column full-body outfit silhouette, center-column 2x2 facial expression bust, and right-column hand continuity study';
      }
    }
  }

  if (params.isVehicle) {
    switch (params.effectiveAngle) {
      case 'interior_cabin':
        return isNight
          ? 'sample interior glowing-dash cabin view; replace neutral #FAF5E8 outside windshield and side glass with night exterior scenery'
          : 'sample interior cabin view; replace neutral #FAF5E8 outside windshield and side glass with daylight exterior scenery';
      case 'all_open_rig':
        return `sample straight-on eye-level 4-quadrant all-open doors, hood, and trunk ${clockWord} view`;
      case 'closeup_detail':
      case 'arm_hand_wrist_detail':
        return `sample tactile steering wheel, shifter, latch, and gauge insert ${clockWord} view`;
      default:
        return isNight
          ? 'sample exterior nocturnal turnaround view with warm pop-up headlights and glowing tail lamps'
          : `sample exterior closed-body ${clockWord} turnaround view`;
    }
  }

  if (params.isPropsGroup) {
    const cleanProp = params.propItemLabel?.replace(/\s*\([^)]*\)/g, '').trim() || 'active handheld object';
    return `sample ${cleanProp} cell from 3x2 Handheld Props Master on #FAF5E8`;
  }

  if (params.slotRole === 'location_master') {
    switch (params.effectiveAngle) {
      case 'exterior_closed':
        return `sample exterior approach and facade ${clockWord} view`;
      case 'all_open_rig':
        return `sample wide 4-wall architectural cutaway ${clockWord} view`;
      case 'arm_hand_wrist_detail':
        return `sample architectural tabletop and surface grain detail ${clockWord} view`;
      case 'closeup_detail':
        return isInsertShot
          ? `sample architectural tabletop and surface grain detail ${clockWord} view`
          : `sample eye-level background wall and doorway depth plane ${clockWord} view`;
      default:
        return `sample character-free interior eye-level room and doorway geography ${clockWord} view`;
    }
  }

  if (
    params.effectiveAngle === 'closeup_detail' ||
    params.effectiveAngle === 'arm_hand_wrist_detail'
  ) {
    return 'sample macro tactile hero-prop front detail view';
  }
  return `sample isolated #FAF5E8 hero-prop ${clockWord} study view`;
}

function buildPlainStagingSummary(params: {
  slugline: string;
  lightingClock: LightingClock;
  isInsideVehicleCabin: boolean;
  vehicleLabel?: string | null;
  exteriorLocationLabel?: string | null;
  primaryCharacter: FlowIngredientSpec | null;
  secondaryCharacter?: FlowIngredientSpec | null;
  activeHandheldPropLabel?: string | null;
  deferredHandheldPropLabel?: string | null;
  suppressedWearables: string[];
  suppressedRoomProps: string[];
  deferredHandheldProp: DeferredHandheldPropCue | null;
  windowCompositingCue: string | null;
}): ShotPlainStagingGuide {
  const isIntExt = /^(?:INT\.\/EXT\.|EXT\.\/INT\.|I\/E\.)/i.test(params.slugline.trim());
  const isExt = /^EXT\./i.test(params.slugline.trim()) && !isIntExt;
  const spaceWord = isIntExt ? 'Interior / Exterior' : isExt ? 'Exterior' : 'Interior';
  const clockWord =
    params.lightingClock === 'NIGHT'
      ? 'Night'
      : params.lightingClock === 'DUSK'
        ? 'Dusk'
        : 'Day';

  let locationOrCabinLine: string;
  if (params.isInsideVehicleCabin && params.vehicleLabel) {
    const cleanVeh = prettifySlugLabelIfNeeded(
      params.vehicleLabel.replace(/\s*\([^)]*\)/g, '').trim(),
    );
    const cleanExt = params.exteriorLocationLabel
      ? prettifySlugLabelIfNeeded(
          params.exteriorLocationLabel.replace(/\s*\([^)]*\)/g, '').trim(),
        )
      : undefined;
    const outsideSuffix =
      cleanExt && cleanExt.toLowerCase() !== cleanVeh.toLowerCase()
        ? ` — ${cleanExt} Outside Glass`
        : '';
    locationOrCabinLine = `${cleanVeh} Cabin${outsideSuffix} (${spaceWord} · ${clockWord})`;
  } else {
    const baseLoc =
      (params.exteriorLocationLabel
        ? prettifySlugLabelIfNeeded(
            params.exteriorLocationLabel.replace(/\s*\([^)]*\)/g, '').trim(),
          )
        : '') || formatShortSceneLocation(params.slugline);
    locationOrCabinLine = `${baseLoc} (${spaceWord} · ${clockWord})`;
  }

  const actorPhrases: string[] = [];
  for (const actor of [params.primaryCharacter, params.secondaryCharacter]) {
    if (!actor) continue;
    const badge = formatPlainHumanPlateBadge({
      handle: actor.handle,
      label: actor.label,
      slotRole: 'character_primary_master',
      lightingClock: 'OUTFIT',
      isVehicle: false,
    });
    actorPhrases.push(
      badge.shortLookOrRoleLabel
        ? `${badge.shortSubjectLabel} (${badge.shortLookOrRoleLabel})`
        : badge.shortSubjectLabel,
    );
  }

  const propSummary =
    params.activeHandheldPropLabel ?? params.deferredHandheldPropLabel ?? null;
  if (propSummary) {
    const cleanProp = propSummary.replace(/\s*\([^)]*\)/g, '').trim();
    actorPhrases.push(`Active Prop: ${cleanProp}`);
  } else if (
    !params.isInsideVehicleCabin &&
    params.vehicleLabel
  ) {
    const cleanVeh = params.vehicleLabel.replace(/\s*\([^)]*\)/g, '').trim();
    actorPhrases.push(`Vehicle: ${cleanVeh}`);
  }

  const charactersAndPropsLine =
    actorPhrases.length > 0
      ? actorPhrases.join(' · ')
      : 'Character-free architectural / insert staging';

  return {
    locationOrCabinLine,
    charactersAndPropsLine,
    suppressedWearables: params.suppressedWearables,
    suppressedRoomProps: params.suppressedRoomProps,
    deferredHandheldProp: params.deferredHandheldProp,
    windowCompositingCue: params.windowCompositingCue,
  };
}

function applyManualOrLinkedOverrideToSlot(
  slot: BoundFlowReferenceSlot,
  manualLink: ManualSlotPlateLink | undefined,
  linkedPlate: LinkedReferencePlateRecord | null,
): BoundFlowReferenceSlot {
  if (manualLink) {
    const fn = manualLink.fullFileName || manualLink.masterFilename;
    return {
      ...slot,
      handle: manualLink.handle,
      label: manualLink.label,
      humanDisplayBadge: manualLink.humanDisplayBadge,
      masterFilename: fn,
      fullFileName: fn,
      thumbnailDataUrl: manualLink.thumbnailDataUrl,
      lightingClock: manualLink.lightingClock ?? slot.lightingClock,
      isVehicleOrCabinSubject:
        manualLink.isVehicleOrCabinSubject ?? slot.isVehicleOrCabinSubject,
      isLinkedFile: Boolean(manualLink.assetId || manualLink.plateId),
      linkedPlateId: manualLink.plateId,
      linkedAssetId: manualLink.assetId,
    };
  }
  if (linkedPlate) {
    return {
      ...slot,
      humanDisplayBadge: linkedPlate.humanBadgeLabel,
      plateNumber: linkedPlate.plateNumber ?? slot.plateNumber,
      masterFilename: linkedPlate.filename,
      fullFileName: linkedPlate.filename,
      thumbnailDataUrl: linkedPlate.thumbnailDataUrl,
      lightingClock: linkedPlate.lightingClock,
      isLinkedFile: true,
      linkedPlateId: linkedPlate.plateId,
      linkedAssetId: linkedPlate.assetId,
    };
  }
  return {
    ...slot,
    fullFileName: slot.fullFileName ?? slot.masterFilename,
  };
}

/**
 * Routes a shot's active ingredients into Google Flow's strict `<= 3` 16:9 Pure-Artwork Master PNG slots
 * using the deterministic 4-Bucket Vehicle & Prop Slot Router (`0` AI calls):
 * - Bucket A (Hero Vehicles):
 *   * `INT. VEHICLE` / cabin shots -> Slot 1 = Vehicle Cabin `Day/Night_Master.png` + `#FAF5E8` window-compositing cue,
 *     freeing Slot 2 for Driver and Slot 3 for Passenger or Handheld Prop!
 *   * `EXT.` vehicle shots -> Slot 1 = Location Master, Slot 2 = Character 1, Slot 3 = Vehicle Master (`all_open_rig` when hood/doors/trunk open).
 * - Bucket B (Wearables: watches, chains, rings, glasses, headsets, shoes): suppressed (`0` extra slots; baked onto Character Plate).
 * - Bucket C (Fixed Room/Wall/Furniture Props: portraits, lamps, beds, boomboxes, mirrors): suppressed (`0` extra slots on character shots).
 * - Bucket D (Active Handheld Objects):
 *   * `0..1` character in shot -> Slot 3 (or Slot 2) `<Location>_Sc<NNN>_Props_Master.png`
 *   * `2+` characters in shot -> Slots `1..3` stay locked to Location/Cabin + Character 1 + Character 2 so faces never drop;
 *     populates `stagingGuide.deferredHandheldProp` for 1-click `[+ Insert 4s Close-Up Prop Cutaway]`.
 */
export function resolveShotFlowReferenceSlots(params: {
  sceneNumber?: number;
  slugline: string;
  era?: string;
  isNocturnalHint?: boolean;
  shotScaleLabel: string;
  compositionLabel?: string;
  isTactileInsert?: boolean;
  actionText: string;
  primaryCharacter: FlowIngredientSpec | null;
  secondaryCharacter?: FlowIngredientSpec | null;
  sceneAndPropIngredients: readonly FlowIngredientSpec[];
  slotTargetAngles?: Partial<Record<1 | 2 | 3, FlowSlotTargetAngle>>;
  availableMasterSheets?: Record<string, FlowMasterSheetRecord>;
  linkedPlatesById?: Record<string, LinkedReferencePlateRecord>;
  shotManualSlotLinks?: Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>;
  sceneManualSlotLinks?: Partial<Record<1 | 2 | 3, ManualSlotPlateLink>>;
}): {
  lightingClock: LightingClock;
  slots: BoundFlowReferenceSlot[];
  stagingGuide: ShotPlainStagingGuide;
} {
  const lightingClock = parseSceneLightingClock(
    params.slugline,
    params.era,
    params.isNocturnalHint,
  );

  const hasSecondCharacter = Boolean(
    params.secondaryCharacter &&
      params.secondaryCharacter.handle !== params.primaryCharacter?.handle,
  );
  const characterCount =
    (params.primaryCharacter ? 1 : 0) + (hasSecondCharacter ? 1 : 0);
  const hasCharactersInFrame = characterCount > 0;

  // Separate primary architectural scene plate from candidate vehicle / prop ingredients
  const nonVehicleScenes = params.sceneAndPropIngredients.filter(
    (s) => s.kind === 'scene' && !isVehicleOrCabinIngredient(s.handle, s.label, s.visualDescriptor),
  );
  const heroVehicles = params.sceneAndPropIngredients.filter((s) =>
    isVehicleOrCabinIngredient(s.handle, s.label, s.visualDescriptor),
  );
  const otherProps = params.sceneAndPropIngredients.filter(
    (s) => !nonVehicleScenes.includes(s) && !heroVehicles.includes(s),
  );

  const primaryExteriorOrRoom = nonVehicleScenes[0] ?? null;
  const primaryVehicle = heroVehicles[0] ?? null;

  const isInsideCabin =
    Boolean(primaryVehicle) &&
    isInteriorVehicleCabinShot(params.slugline, params.actionText);

  const inlineDetected = detectSuppressedInlinePropsInAction({
    actionText: params.actionText,
    hasCharactersInFrame,
  });
  const suppressedWearables = [...inlineDetected.wearables];
  const suppressedRoomProps = [...inlineDetected.roomProps];
  const activeHandheldProps: FlowIngredientSpec[] = [];

  for (const propItem of otherProps) {
    const bucket = classifyPropRoutingBucket({
      handle: propItem.handle,
      label: propItem.label,
      visualDescriptor: propItem.visualDescriptor,
      hasCharactersInFrame,
    });
    const cleanPropName = propItem.label.replace(/\s*\([^)]*\)/g, '').trim();
    if (bucket === 'baked_on_character') {
      if (!suppressedWearables.includes(cleanPropName)) {
        suppressedWearables.push(cleanPropName);
      }
    } else if (bucket === 'baked_on_location') {
      if (!suppressedRoomProps.includes(cleanPropName)) {
        suppressedRoomProps.push(cleanPropName);
      }
    } else {
      activeHandheldProps.push(propItem);
    }
  }

  const slots: BoundFlowReferenceSlot[] = [];
  let windowCompositingCue: string | null = null;
  let deferredHandheldProp: DeferredHandheldPropCue | null = null;

  // ── SLOT 1: Bucket A Interior Vehicle Cabin Master OR Architectural Location Master ──
  if (isInsideCabin && primaryVehicle) {
    windowCompositingCue = buildVehicleCabinWindowCompositingCue({
      slugline: params.slugline,
      exteriorLocationLabel: primaryExteriorOrRoom?.label ?? formatShortSceneLocation(params.slugline),
      lightingClock,
    });
    const { masterFilename, effectiveClock } = buildMasterSheetFilename({
      handle: primaryVehicle.handle,
      kind: 'prop',
      lightingClock,
      availableMasterSheets: params.availableMasterSheets,
    });
    const explicitAngle = params.slotTargetAngles?.[1] ?? 'interior_cabin';
    const effectiveAngle = inferEffectiveSlotAngle({
      slotRole: 'location_master',
      explicitAngle,
      slugline: params.slugline,
      shotScaleLabel: params.shotScaleLabel,
      actionText: params.actionText,
      isVehicle: true,
      isInsideVehicleCabin: true,
    });
    const badge = formatPlainHumanPlateBadge({
      handle: primaryVehicle.handle,
      label: primaryVehicle.label,
      slotRole: 'location_master',
      lightingClock: effectiveClock,
      isVehicle: true,
      isInsideCabin: true,
    });
    const baseSlot1: BoundFlowReferenceSlot = {
      slotNumber: 1,
      slotRole: 'location_master',
      roleLabel: 'Location / Cabin Master',
      handle: primaryVehicle.handle,
      label: primaryVehicle.label,
      humanDisplayBadge: badge.humanDisplayBadge,
      shortSubjectLabel: badge.shortSubjectLabel,
      shortLookOrRoleLabel: badge.shortLookOrRoleLabel,
      masterFilename,
      lightingClock: effectiveClock,
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'location_master',
        effectiveAngle,
        lightingClock: effectiveClock,
        isVehicle: true,
        shotScaleLabel: params.shotScaleLabel,
      }),
      isVehicleOrCabinSubject: true,
      windowCompositingCue,
      routingBucket: 'hero_vehicle',
    };
    const linked = findBestLinkedPlateForSlot({
      linkedPlatesById: params.linkedPlatesById,
      sceneNumber: params.sceneNumber,
      handle: primaryVehicle.handle,
      expectedAssetTypes: ['vehicle'],
      lightingClock: effectiveClock,
    });
    slots.push(
      applyManualOrLinkedOverrideToSlot(
        baseSlot1,
        params.shotManualSlotLinks?.[1] ?? params.sceneManualSlotLinks?.[1],
        linked,
      ),
    );
  } else if (primaryExteriorOrRoom) {
    const { masterFilename, effectiveClock } = buildMasterSheetFilename({
      handle: primaryExteriorOrRoom.handle,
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
      compositionLabel: params.compositionLabel,
      isTactileInsert: params.isTactileInsert,
      actionText: params.actionText,
      isVehicle: false,
    });
    const badge = formatPlainHumanPlateBadge({
      handle: primaryExteriorOrRoom.handle,
      label: primaryExteriorOrRoom.label,
      slotRole: 'location_master',
      lightingClock: effectiveClock,
      isVehicle: false,
    });
    const baseSlot1: BoundFlowReferenceSlot = {
      slotNumber: 1,
      slotRole: 'location_master',
      roleLabel: 'Location Master',
      handle: primaryExteriorOrRoom.handle,
      label: primaryExteriorOrRoom.label,
      humanDisplayBadge: badge.humanDisplayBadge,
      shortSubjectLabel: badge.shortSubjectLabel,
      masterFilename,
      lightingClock: effectiveClock,
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'location_master',
        effectiveAngle,
        lightingClock: effectiveClock,
        isVehicle: false,
        shotScaleLabel: params.shotScaleLabel,
        compositionLabel: params.compositionLabel,
        isTactileInsert: params.isTactileInsert,
      }),
      isVehicleOrCabinSubject: false,
    };
    const linked = findBestLinkedPlateForSlot({
      linkedPlatesById: params.linkedPlatesById,
      sceneNumber: params.sceneNumber,
      handle: primaryExteriorOrRoom.handle,
      expectedAssetTypes: ['location'],
      lightingClock: effectiveClock,
    });
    slots.push(
      applyManualOrLinkedOverrideToSlot(
        baseSlot1,
        params.shotManualSlotLinks?.[1] ?? params.sceneManualSlotLinks?.[1],
        linked,
      ),
    );
  }

  // ── SLOT 2 (or 1 if no location): Primary Character Master ──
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
      compositionLabel: params.compositionLabel,
      isTactileInsert: params.isTactileInsert,
      actionText: params.actionText,
      isVehicle: false,
      isInsideVehicleCabin: isInsideCabin,
    });
    const badge = formatPlainHumanPlateBadge({
      handle: params.primaryCharacter.handle,
      label: params.primaryCharacter.label,
      slotRole: 'character_primary_master',
      lightingClock: 'OUTFIT',
      isVehicle: false,
    });
    const baseChar1: BoundFlowReferenceSlot = {
      slotNumber: slotNum,
      slotRole: 'character_primary_master',
      roleLabel: isInsideCabin ? 'Driver / Character 1 Master' : 'Character 1 Outfit Master',
      handle: params.primaryCharacter.handle,
      label: params.primaryCharacter.label,
      humanDisplayBadge: badge.humanDisplayBadge,
      plateNumber: badge.plateNumber,
      shortSubjectLabel: badge.shortSubjectLabel,
      shortLookOrRoleLabel: badge.shortLookOrRoleLabel,
      masterFilename,
      lightingClock: 'OUTFIT',
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'character_primary_master',
        effectiveAngle,
        lightingClock: 'OUTFIT',
        isVehicle: false,
        shotScaleLabel: params.shotScaleLabel,
        compositionLabel: params.compositionLabel,
        isTactileInsert: params.isTactileInsert,
        isPet: isPetCharacter({
          characterKey: params.primaryCharacter.characterKey,
          handle: params.primaryCharacter.handle,
          label: params.primaryCharacter.label,
        }),
      }),
      isVehicleOrCabinSubject: false,
    };
    const linked = findBestLinkedPlateForSlot({
      linkedPlatesById: params.linkedPlatesById,
      sceneNumber: params.sceneNumber,
      handle: params.primaryCharacter.handle,
      expectedAssetTypes: ['character', 'pet'],
      lightingClock: 'OUTFIT',
    });
    slots.push(
      applyManualOrLinkedOverrideToSlot(
        baseChar1,
        params.shotManualSlotLinks?.[slotNum] ?? params.sceneManualSlotLinks?.[slotNum],
        linked,
      ),
    );
  }

  // ── SLOT 3 ROUTING:
  // 1) Exterior Hero Vehicle (when NOT already occupying Slot 1 as cabin!)
  // 2) Secondary Character (keeps 2-actor faces locked in two-shots; defers handheld prop to 4s cutaway!)
  // 3) Bucket D Active Handheld Prop Group Master (`<Location>_Sc<NNN>_Props_Master.png`) on 0- or 1-character shots
  const exteriorVehicleForSlot3 = !isInsideCabin ? primaryVehicle : null;
  const primaryHandheldProp = activeHandheldProps[0] ?? null;

  if (exteriorVehicleForSlot3 && !hasSecondCharacter && slots.length < 3) {
    const slotNum = (slots.length + 1) as 1 | 2 | 3;
    const { masterFilename, effectiveClock } = buildMasterSheetFilename({
      handle: exteriorVehicleForSlot3.handle,
      kind: 'prop',
      lightingClock,
      availableMasterSheets: params.availableMasterSheets,
    });
    const defaultAngle: FlowSlotTargetAngle = isExteriorOpenRigAction(
      params.slugline,
      params.actionText,
    )
      ? 'all_open_rig'
      : 'auto';
    const explicitAngle = params.slotTargetAngles?.[slotNum] ?? defaultAngle;
    const effectiveAngle = inferEffectiveSlotAngle({
      slotRole: 'vehicle_or_prop_master',
      explicitAngle,
      slugline: params.slugline,
      shotScaleLabel: params.shotScaleLabel,
      actionText: params.actionText,
      isVehicle: true,
    });
    const badge = formatPlainHumanPlateBadge({
      handle: exteriorVehicleForSlot3.handle,
      label: exteriorVehicleForSlot3.label,
      slotRole: 'vehicle_or_prop_master',
      lightingClock: effectiveClock,
      isVehicle: true,
    });
    const baseVehSlot: BoundFlowReferenceSlot = {
      slotNumber: slotNum,
      slotRole: 'vehicle_or_prop_master',
      roleLabel: 'Hero Vehicle Master',
      handle: exteriorVehicleForSlot3.handle,
      label: exteriorVehicleForSlot3.label,
      humanDisplayBadge: badge.humanDisplayBadge,
      shortSubjectLabel: badge.shortSubjectLabel,
      masterFilename,
      lightingClock: effectiveClock,
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'vehicle_or_prop_master',
        effectiveAngle,
        lightingClock: effectiveClock,
        isVehicle: true,
        shotScaleLabel: params.shotScaleLabel,
      }),
      isVehicleOrCabinSubject: true,
      routingBucket: 'hero_vehicle',
    };
    const linked = findBestLinkedPlateForSlot({
      linkedPlatesById: params.linkedPlatesById,
      sceneNumber: params.sceneNumber,
      handle: exteriorVehicleForSlot3.handle,
      expectedAssetTypes: ['vehicle'],
      lightingClock: effectiveClock,
    });
    slots.push(
      applyManualOrLinkedOverrideToSlot(
        baseVehSlot,
        params.shotManualSlotLinks?.[slotNum] ?? params.sceneManualSlotLinks?.[slotNum],
        linked,
      ),
    );
    // If an exterior vehicle + 1 actor shot ALSO has a loose handheld prop (e.g. Jose + Cutlass + dipstick in Sc. 5),
    // offer the 4s close-up prop cutaway helper as well!
    if (primaryHandheldProp) {
      deferredHandheldProp = {
        handle: primaryHandheldProp.handle,
        label: primaryHandheldProp.label,
        propsMasterFilename: buildHandheldPropsMasterFilename({
          sceneNumber: params.sceneNumber,
          locationHandleOrSlug:
            primaryExteriorOrRoom?.handle ?? formatShortSceneLocation(params.slugline),
          propHandle: primaryHandheldProp.handle,
        }),
        characterHandle: params.primaryCharacter?.handle ?? null,
        characterLabel: params.primaryCharacter?.label ?? null,
      };
    }
  } else if (hasSecondCharacter && params.secondaryCharacter && slots.length < 3) {
    // Two-character shot: keep Character 2 in Slot 3 so actor faces NEVER drop out of two-shots!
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
      compositionLabel: params.compositionLabel,
      isTactileInsert: params.isTactileInsert,
      actionText: params.actionText,
      isVehicle: false,
      isInsideVehicleCabin: isInsideCabin,
    });
    const badge = formatPlainHumanPlateBadge({
      handle: params.secondaryCharacter.handle,
      label: params.secondaryCharacter.label,
      slotRole: 'character_secondary_master',
      lightingClock: 'OUTFIT',
      isVehicle: false,
    });
    const baseChar2: BoundFlowReferenceSlot = {
      slotNumber: slotNum,
      slotRole: 'character_secondary_master',
      roleLabel: isInsideCabin ? 'Passenger / Character 2 Master' : 'Character 2 Outfit Master',
      handle: params.secondaryCharacter.handle,
      label: params.secondaryCharacter.label,
      humanDisplayBadge: badge.humanDisplayBadge,
      plateNumber: badge.plateNumber,
      shortSubjectLabel: badge.shortSubjectLabel,
      shortLookOrRoleLabel: badge.shortLookOrRoleLabel,
      masterFilename,
      lightingClock: 'OUTFIT',
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'character_secondary_master',
        effectiveAngle,
        lightingClock: 'OUTFIT',
        isVehicle: false,
        shotScaleLabel: params.shotScaleLabel,
        compositionLabel: params.compositionLabel,
        isTactileInsert: params.isTactileInsert,
        isPet: isPetCharacter({
          characterKey: params.secondaryCharacter.characterKey,
          handle: params.secondaryCharacter.handle,
          label: params.secondaryCharacter.label,
        }),
      }),
      isVehicleOrCabinSubject: false,
    };
    const linked = findBestLinkedPlateForSlot({
      linkedPlatesById: params.linkedPlatesById,
      sceneNumber: params.sceneNumber,
      handle: params.secondaryCharacter.handle,
      expectedAssetTypes: ['character', 'pet'],
      lightingClock: 'OUTFIT',
    });
    slots.push(
      applyManualOrLinkedOverrideToSlot(
        baseChar2,
        params.shotManualSlotLinks?.[slotNum] ?? params.sceneManualSlotLinks?.[slotNum],
        linked,
      ),
    );

    if (primaryHandheldProp) {
      deferredHandheldProp = {
        handle: primaryHandheldProp.handle,
        label: primaryHandheldProp.label,
        propsMasterFilename: buildHandheldPropsMasterFilename({
          sceneNumber: params.sceneNumber,
          locationHandleOrSlug:
            primaryExteriorOrRoom?.handle ??
            primaryVehicle?.handle ??
            formatShortSceneLocation(params.slugline),
          propHandle: primaryHandheldProp.handle,
        }),
        characterHandle: params.primaryCharacter?.handle ?? null,
        characterLabel: params.primaryCharacter?.label ?? null,
      };
    }
  } else if (primaryHandheldProp && slots.length < 3) {
    // 0- or 1-character shot with Bucket D active handheld prop -> bind 3x2 Props_Master.png!
    const slotNum = (slots.length + 1) as 1 | 2 | 3;
    const propsMasterFilename = buildHandheldPropsMasterFilename({
      sceneNumber: params.sceneNumber,
      locationHandleOrSlug:
        primaryExteriorOrRoom?.handle ??
        primaryVehicle?.handle ??
        formatShortSceneLocation(params.slugline),
      propHandle: primaryHandheldProp.handle,
    });
    const explicitAngle = params.slotTargetAngles?.[slotNum] ?? 'closeup_detail';
    const badge = formatPlainHumanPlateBadge({
      handle: primaryHandheldProp.handle,
      label: primaryHandheldProp.label,
      slotRole: 'vehicle_or_prop_master',
      lightingClock: 'OUTFIT',
      isVehicle: false,
      isPropsGroup: true,
    });
    const basePropSlot: BoundFlowReferenceSlot = {
      slotNumber: slotNum,
      slotRole: 'vehicle_or_prop_master',
      roleLabel: 'Handheld Props Master',
      handle: primaryHandheldProp.handle,
      label: primaryHandheldProp.label,
      humanDisplayBadge: badge.humanDisplayBadge,
      shortSubjectLabel: badge.shortSubjectLabel,
      shortLookOrRoleLabel: badge.shortLookOrRoleLabel,
      masterFilename: propsMasterFilename,
      lightingClock: 'OUTFIT',
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole: 'vehicle_or_prop_master',
        effectiveAngle: explicitAngle,
        lightingClock: 'OUTFIT',
        isVehicle: false,
        shotScaleLabel: params.shotScaleLabel,
        isPropsGroup: true,
        propItemLabel: primaryHandheldProp.label,
      }),
      isVehicleOrCabinSubject: false,
      routingBucket: 'handheld_prop',
    };
    const linked = findBestLinkedPlateForSlot({
      linkedPlatesById: params.linkedPlatesById,
      sceneNumber: params.sceneNumber,
      handle: primaryHandheldProp.handle,
      expectedAssetTypes: ['props'],
      lightingClock: 'OUTFIT',
    });
    slots.push(
      applyManualOrLinkedOverrideToSlot(
        basePropSlot,
        params.shotManualSlotLinks?.[slotNum] ?? params.sceneManualSlotLinks?.[slotNum],
        linked,
      ),
    );
  }

  // Allow explicit manual slot overrides on any still-open slot (up to 3 total)
  for (const openSlotNum of [1, 2, 3] as const) {
    if (slots.length >= 3) break;
    if (slots.some((s) => s.slotNumber === openSlotNum)) continue;
    const manual =
      params.shotManualSlotLinks?.[openSlotNum] ?? params.sceneManualSlotLinks?.[openSlotNum];
    if (!manual) continue;
    const isVeh = Boolean(manual.isVehicleOrCabinSubject);
    const clock = manual.lightingClock ?? 'OUTFIT';
    const explicitAngle = params.slotTargetAngles?.[openSlotNum] ?? 'auto';
    slots.push({
      slotNumber: openSlotNum,
      slotRole:
        openSlotNum === 1
          ? 'location_master'
          : openSlotNum === 2
            ? 'character_primary_master'
            : 'vehicle_or_prop_master',
      roleLabel: openSlotNum === 1 ? 'Linked Master Plate' : `Linked Slot ${openSlotNum} Plate`,
      handle: manual.handle,
      label: manual.label,
      humanDisplayBadge: manual.humanDisplayBadge,
      masterFilename: manual.masterFilename,
      lightingClock: clock,
      targetAngle: explicitAngle,
      resolvedAngleCue: describeMasterSlotAngleCue({
        slotRole:
          openSlotNum === 1
            ? 'location_master'
            : openSlotNum === 2
              ? 'character_primary_master'
              : 'vehicle_or_prop_master',
        effectiveAngle: explicitAngle,
        lightingClock: clock,
        isVehicle: isVeh,
        shotScaleLabel: params.shotScaleLabel,
      }),
      isVehicleOrCabinSubject: isVeh,
      isLinkedFile: true,
      linkedPlateId: manual.plateId,
      linkedAssetId: manual.assetId,
    });
  }

  const finalSlots = slots
    .slice(0, 3)
    .map((s, idx) => ({ ...s, slotNumber: (idx + 1) as 1 | 2 | 3 }));

  const stagingGuide = buildPlainStagingSummary({
    slugline: params.slugline,
    lightingClock,
    isInsideVehicleCabin: isInsideCabin,
    vehicleLabel: primaryVehicle?.label ?? null,
    exteriorLocationLabel: primaryExteriorOrRoom?.label ?? null,
    primaryCharacter: params.primaryCharacter,
    secondaryCharacter: hasSecondCharacter ? params.secondaryCharacter : null,
    activeHandheldPropLabel:
      !deferredHandheldProp && primaryHandheldProp ? primaryHandheldProp.label : null,
    deferredHandheldPropLabel: deferredHandheldProp ? deferredHandheldProp.label : null,
    suppressedWearables,
    suppressedRoomProps,
    deferredHandheldProp,
    windowCompositingCue,
  });

  return {
    lightingClock,
    slots: finalSlots,
    stagingGuide,
  };
}

/**
 * Formats the concise Master-Sheet View Selection Clause for the Google Flow `INGREDIENTS:` slot
 * and copy-time `@Plate` header attachment. Uses parentheses `()` (never square brackets `[]`)
 * and emits each slot's `@Handle` once so `@Handle` count stays strictly `<= 3`.
 */
export function buildMasterSheetViewSelectionClause(
  slots: readonly BoundFlowReferenceSlot[],
  compact = false,
): string {
  if (slots.length === 0) return '';
  const capped = slots.slice(0, 3);
  const masterFiles = capped.map((s) => s.masterFilename).join(', ');
  const items = capped.map((slot) => {
    const isHumanCharSlot =
      (slot.slotRole === 'character_primary_master' ||
        slot.slotRole === 'character_secondary_master') &&
      !isPetCharacter({ handle: slot.handle, label: slot.label });
    const identityPrefix = isHumanCharSlot
      ? `${resolveCharacterGenderAgeProfile({ handle: slot.handle, label: slot.label }).genderAgeTag} `
      : '';
    return compact
      ? `${slot.slotNumber}) ${identityPrefix}${slot.handle} (${slot.humanDisplayBadge} — ${slot.resolvedAngleCue})`
      : `Slot ${slot.slotNumber} ${identityPrefix}${slot.handle} (${slot.humanDisplayBadge} — ${slot.resolvedAngleCue})`;
  });
  const windowCue = capped.find((s) => s.windowCompositingCue)?.windowCompositingCue;
  const suffix = windowCue ? ` ${windowCue}` : '';
  return `Attach Image Plates (${masterFiles}): 16:9 Pure-Artwork Masters — ${items.join(' · ')}.${suffix}`;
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
  forceCharacter3Col?: boolean;
}): {
  canvas: HTMLCanvasElement;
  plan: MasterGridLayoutPlan;
} {
  if (typeof document === 'undefined') {
    throw new Error('HTML5 Canvas is only available in browser environments.');
  }
  const plan = params.forceCharacter3Col
    ? computeCharacter3ColRects(params.canvasWidth, params.canvasHeight)
    : computeMasterGridCellRects(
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

  const maxCells = plan.cells.length;
  params.slices.slice(0, maxCells).forEach((slice, idx) => {
    const cell = plan.cells[idx];
    if (!cell || slice.sw <= 0 || slice.sh <= 0) return;
    const { drawX, drawY, drawW, drawH } = computeCellDrawPlacement(cell, slice.sw, slice.sh);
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
  forceCharacter3Col?: boolean;
  customMasterFilenameOverride?: string;
}): Promise<StitchedFlowMasterPngResult> {
  const { masterFilename, effectiveClock } = buildMasterSheetFilename({
    handle: params.handle,
    kind: params.kind,
    lightingClock: params.lightingClock,
    preferExplicitDusk: params.lightingClock === 'DUSK',
    customMasterFilenameOverride: params.customMasterFilenameOverride,
  });
  const masterId = buildFlowMasterId(params.handle, effectiveClock);
  const maxPlates = params.forceCharacter3Col ? 3 : 6;

  let primaryCanvas: HTMLCanvasElement | null = null;
  let fallbackCanvas: HTMLCanvasElement | null = null;

  try {
    const rendered4k = renderSlicesOnto16x9Canvas({
      slices: params.slices,
      canvasWidth: FLOW_MASTER_WIDTH,
      canvasHeight: FLOW_MASTER_HEIGHT,
      gutterPx: FLOW_MASTER_GUTTER_PX,
      forceCharacter3Col: params.forceCharacter3Col,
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
        plateCount: Math.min(maxPlates, params.slices.length),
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
      gutterPx: FLOW_MASTER_FALLBACK_GUTTER_PX,
      forceCharacter3Col: params.forceCharacter3Col,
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
        plateCount: Math.min(maxPlates, params.slices.length),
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
      plateCount: Math.min(maxPlates, params.slices.length),
      width: FLOW_MASTER_WIDTH,
      height: FLOW_MASTER_HEIGHT,
      byteSize: webp4k.size,
    };
  } finally {
    releaseCanvasMemory(primaryCanvas);
    releaseCanvasMemory(fallbackCanvas);
  }
}

export function canUseOffscreenMasterWorker(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof createImageBitmap === 'function'
  );
}

async function tryRenderMasterInWorker(params: {
  mode: 'grid' | 'repack';
  blobs: readonly Blob[];
  handle: `@${string}`;
  kind: 'character' | 'scene' | 'prop';
  lightingClock: LightingClock | 'OUTFIT';
  forceCharacter3Col?: boolean;
  bandCount?: 4 | 6;
  customMasterFilenameOverride?: string;
}): Promise<StitchedFlowMasterPngResult | null> {
  if (!canUseOffscreenMasterWorker()) {
    return null;
  }

  let worker: Worker | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  try {
    worker = new Worker(new URL('./flowMasterWorker.ts', import.meta.url), {
      type: 'module',
    });

    const requestId = `fm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const workerOutcome = await new Promise<FlowMasterWorkerResponse>((resolve, reject) => {
      if (!worker) {
        reject(new Error('OffscreenCanvas worker failed to initialize.'));
        return;
      }

      timeoutId = setTimeout(() => {
        reject(new Error('OffscreenCanvas worker timed out.'));
      }, 25_000);

      worker.onmessage = (event: MessageEvent<FlowMasterWorkerResponse>) => {
        if (event.data?.requestId !== requestId) return;
        resolve(event.data);
      };
      worker.onerror = (errEvent) => {
        reject(new Error(errEvent.message || 'OffscreenCanvas worker error.'));
      };

      const payload: FlowMasterWorkerRequest = {
        requestId,
        mode: params.mode,
        blobs: [...params.blobs],
        forceCharacter3Col: params.forceCharacter3Col,
        bandCount: params.bandCount,
      };
      worker.postMessage(payload);
    });

    if (!workerOutcome.ok) {
      return null;
    }

    const { masterFilename, effectiveClock } = buildMasterSheetFilename({
      handle: params.handle,
      kind: params.kind,
      lightingClock: params.lightingClock,
      preferExplicitDusk: params.lightingClock === 'DUSK',
      customMasterFilenameOverride: params.customMasterFilenameOverride,
    });
    const finalFilename =
      workerOutcome.mimeType === 'image/webp'
        ? masterFilename.replace(/\.png$/i, '.webp')
        : masterFilename;

    return {
      blob: workerOutcome.blob,
      mimeType: workerOutcome.mimeType,
      masterFilename: finalFilename,
      masterId: buildFlowMasterId(params.handle, effectiveClock),
      handle: params.handle,
      lightingClock: effectiveClock,
      gridLayout: workerOutcome.gridLayout,
      plateCount: workerOutcome.plateCount,
      width: workerOutcome.width,
      height: workerOutcome.height,
      byteSize: workerOutcome.byteSize,
    };
  } catch {
    return null;
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    if (worker) {
      worker.terminate();
    }
  }
}

/**
 * Stitches 3 Human Character panels — Left (`1340x1980` 4-View Turnaround),
 * Center (`1052x1980` 2x2 Facial Busts), and Right (`1240x1980` 8-Pose Arm/Sleeve/Wrist/Hand Panel) —
 * onto a uniform `3840 x 2160` (`16:9`) `#FAF5E8` Pure-Artwork Character Master `.png`.
 */
export async function stitchCharacter3ColMaster16x9(params: {
  panelBlobs: readonly Blob[];
  handle: `@${string}`;
  customMasterFilenameOverride?: string;
}): Promise<StitchedFlowMasterPngResult> {
  if (params.panelBlobs.length === 0) {
    throw new Error(
      'Select 1 to 3 character panels (Turnaround, 2x2 Faces, and 8-Pose Arms/Hands) to stitch.',
    );
  }
  const capped = params.panelBlobs.slice(0, 3);
  const offscreenResult = await tryRenderMasterInWorker({
    mode: 'grid',
    blobs: capped,
    handle: params.handle,
    kind: 'character',
    lightingClock: 'OUTFIT',
    forceCharacter3Col: true,
    customMasterFilenameOverride: params.customMasterFilenameOverride,
  });
  if (offscreenResult) {
    return offscreenResult;
  }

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
    kind: 'character',
    lightingClock: 'OUTFIT',
    forceCharacter3Col: true,
    customMasterFilenameOverride: params.customMasterFilenameOverride,
  });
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
  customMasterFilenameOverride?: string;
}): Promise<StitchedFlowMasterPngResult> {
  if (params.plateBlobs.length === 0) {
    throw new Error('Select between 1 and 6 image plates (.png, .jpg, or .webp) to stitch.');
  }
  const capped = params.plateBlobs.slice(0, 6);
  const offscreenResult = await tryRenderMasterInWorker({
    mode: 'grid',
    blobs: capped,
    handle: params.handle,
    kind: params.kind,
    lightingClock: params.lightingClock,
    customMasterFilenameOverride: params.customMasterFilenameOverride,
  });
  if (offscreenResult) {
    return offscreenResult;
  }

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
    customMasterFilenameOverride: params.customMasterFilenameOverride,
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
  const offscreenResult = await tryRenderMasterInWorker({
    mode: 'repack',
    blobs: [params.tallStripBlob],
    handle: params.handle,
    kind: params.kind,
    lightingClock: params.lightingClock,
    bandCount: params.bandCount,
  });
  if (offscreenResult) {
    return offscreenResult;
  }

  const img = await loadHtmlImageFromBlob(params.tallStripBlob);
  const totalW = Math.max(1, img.naturalWidth || img.width);
  const totalH = Math.max(1, img.naturalHeight || img.height);
  const bandRects = computeTallVerticalStripBandRects(totalW, totalH, params.bandCount);

  const slices: DrawableSourceSlice[] = bandRects.map((rect) => ({
    source: img,
    sx: rect.sx,
    sy: rect.sy,
    sw: rect.sw,
    sh: rect.sh,
  }));

  return encodeMasterCanvasWithSizeGuard({
    slices,
    handle: params.handle,
    kind: params.kind,
    lightingClock: params.lightingClock,
  });
}
