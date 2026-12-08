// SPDX-License-Identifier: Apache-2.0
import zlib from 'node:zlib';

export const NEUTRAL_PLATE_HEX = '#FAF5E8';
export const NEUTRAL_PLATE_RGB: readonly [number, number, number] = [250, 245, 232];

export const EIGHT_ARM_REQUIRED_ANGLES = [
  'front_neutral',
  'three_quarter_front_left',
  'profile_left',
  'back_rear',
  'three_quarter_back_right',
  'profile_right',
  'hands_and_arms_study',
  'full_body_action_pose',
] as const;

export interface CharacterSheetSpec {
  sheetId: string;
  characterKey: string;
  lookRefId: string;
  displayName: string;
  visualDescriptor: string;
  singleCharacterOnly?: boolean;
  looksCount?: number;
  multiCharacterGrid?: boolean;
  eightArmMultiAngleLock?: boolean;
  requiredAngles?: readonly string[];
  backgroundHex?: string;
  negativeSurfaceLocks?: string[];
}

export interface SceneSheetSpec {
  sheetId: string;
  canonicalRoomRef: string;
  roomTitle: string;
  architectureDescription: string;
  strictSheetCount?: number;
  characterFree?: boolean;
  ghibliGouacheStyleLock?: boolean;
  chairFreePov?: boolean;
  partialDeskEdgeOnly?: boolean;
}

export type WallDirection = 'north' | 'east' | 'south' | 'west';

export interface WallArtBinding {
  artId: string;
  label: string;
  boundWall: WallDirection;
}

export interface RoomWallSpec {
  angleDeg: 0 | 90 | 180 | 270;
  wallDirection: WallDirection;
  description: string;
  adjacentLeftOverlapCue: string;
  adjacentRightOverlapCue: string;
  doorCount: number;
  windowCount: number;
  deskCount?: number;
  applianceIds?: string[];
  artIdsPresent?: string[];
}

export interface Room360Spec {
  roomRefId: string;
  roomTitle: string;
  singleStoryOnly?: boolean;
  unpluggedEmptyOutlet?: boolean;
  singleContinuousDesk?: boolean;
  chairFreePov?: boolean;
  partialDeskEdgeOnly?: boolean;
  expectedDoorCount: number;
  expectedWindowCount: number;
  wallArtBindings?: WallArtBinding[];
  walls: [RoomWallSpec, RoomWallSpec, RoomWallSpec, RoomWallSpec];
  singlePass2x2Prompt?: boolean;
}

export interface CompiledRoom360Pass {
  passOrder: 1 | 2 | 3 | 4;
  angleDeg: 0 | 90 | 180 | 270;
  wallDirection: WallDirection;
  prompt: string;
  overlapSourceAngleDeg: 0 | 90 | 180 | 270 | null;
}

export interface SheetValidationResult {
  valid: boolean;
  errors: string[];
  compiledPrompt: string | null;
}

const ANTI_CAD_CLICHE_REGEX =
  /\b(?:orthographic\s+cad(?:\s+elevation)?|cad\s+elevation|architectural\s+blueprint|auto[- ]?cad|technical\s+wireframe|3d\s+iso\s+cutaway)\b/i;

const MULTI_CHAR_REGEX =
  /\b(?:multi[- ]?character|two\s+characters?\s+grid|duo\s+turnaround|group\s+lineup)\b/i;

const CHARACTER_PRESENCE_IN_EMPTY_PLATE_REGEX =
  /\b(?:freddie|irene|lorene|esperanza|jose|landesman|callen|lenny|natalie|roddie|boy\s+sitting|girl\s+standing|teenager|figure\s+seated)\b/i;

const PLUGGED_IN_REGEX =
  /\b(?:plugged\s+into\s+(?:the\s+)?(?:wall\s+)?outlet|cord\s+inserted\s+in\s+socket)\b/i;

const STAIRS_OR_SECOND_STORY_REGEX =
  /\b(?:staircase|stairwell|second[- ]?story|upstairs\s+landing|upper\s+balcony\s+stairs|spiral\s+stairs)\b/i;

export function compileCharacterSheetPrompt(spec: CharacterSheetSpec): SheetValidationResult {
  const errors: string[] = [];
  const bg = (spec.backgroundHex ?? NEUTRAL_PLATE_HEX).trim().toUpperCase();
  const angles = spec.requiredAngles ?? EIGHT_ARM_REQUIRED_ANGLES;
  const singleOnly = spec.singleCharacterOnly ?? true;
  const looksCount = spec.looksCount ?? 1;
  const multiAngle = spec.eightArmMultiAngleLock ?? true;

  if (!singleOnly || spec.multiCharacterGrid || looksCount !== 1) {
    errors.push(
      `Character sheet '${spec.sheetId}' must contain strictly 1 character and 1 look per sheet (banned multi-character grid or looksCount=${looksCount}).`,
    );
  }
  if (MULTI_CHAR_REGEX.test(spec.visualDescriptor) || MULTI_CHAR_REGEX.test(spec.displayName)) {
    errors.push(
      `Character sheet '${spec.sheetId}' describes multiple characters on a single turnaround plate.`,
    );
  }
  if (bg !== NEUTRAL_PLATE_HEX) {
    errors.push(
      `Character sheet '${spec.sheetId}' background must be neutral ${NEUTRAL_PLATE_HEX} plate (got '${bg}').`,
    );
  }
  if (multiAngle && angles.length < 8) {
    errors.push(
      `Character sheet '${spec.sheetId}' violates 8-arm multi-angle lock: expected >= 8 turnaround views (got ${angles.length}).`,
    );
  }

  const negLocks =
    spec.negativeSurfaceLocks && spec.negativeSurfaceLocks.length > 0
      ? spec.negativeSurfaceLocks
      : [
          ...(spec.characterKey.includes('freddie') || spec.lookRefId.includes('freddie')
            ? ['bare watchless left wrist']
            : []),
          'consistent collar and cuff geometry across all 8 panels',
          'zero added props or extra background furniture',
        ];

  if (errors.length > 0) {
    return { valid: false, errors, compiledPrompt: null };
  }

  const compiledPrompt = [
    `Single-character 1-look model turnaround sheet on solid matte ${NEUTRAL_PLATE_HEX} warm paper plate (${spec.displayName} — lookRefId ${spec.lookRefId}).`,
    `8-arm multi-angle lock (${angles.length} views cleanly spaced: ${angles.join(', ')}).`,
    `Character visual lock: ${spec.visualDescriptor.trim()}.`,
    'Warm 1980s Studio Ghibli hand-drawn ink linework and soft matte cel shading; identical silhouette proportion across every angle.',
    `Negative surface locks: ${negLocks.join(', ')}.`,
  ].join(' ');

  return { valid: true, errors: [], compiledPrompt };
}

export function compileSceneSheetPrompt(spec: SceneSheetSpec): SheetValidationResult {
  const errors: string[] = [];
  const strictCount = spec.strictSheetCount ?? 1;
  const charFree = spec.characterFree ?? true;
  const ghibliLock = spec.ghibliGouacheStyleLock ?? true;

  if (strictCount < 1 || strictCount > 4) {
    errors.push(
      `Scene sheet '${spec.sheetId}' strictSheetCount must be 1..4 (got ${strictCount}).`,
    );
  }
  if (ghibliLock && ANTI_CAD_CLICHE_REGEX.test(spec.architectureDescription)) {
    errors.push(
      `Scene sheet '${spec.sheetId}' violates Anti-CAD Ghibli Gouache Style Lock: remove CAD/blueprint clichés ("orthographic CAD elevation" / "architectural blueprint").`,
    );
  }
  if (charFree && CHARACTER_PRESENCE_IN_EMPTY_PLATE_REGEX.test(spec.architectureDescription)) {
    errors.push(
      `Scene sheet '${spec.sheetId}' must be character-free clean background art (no characters/figures in room plate).`,
    );
  }

  if (errors.length > 0) {
    return { valid: false, errors, compiledPrompt: null };
  }

  const extraClauses: string[] = [];
  if (spec.chairFreePov) {
    extraClauses.push('chair-free POV camera sightline (desk chair excluded behind camera)');
  }
  if (spec.partialDeskEdgeOnly) {
    extraClauses.push('partial desk edge anchored in lower corner only');
  }

  const compiledPrompt = [
    `Character-free (${strictCount}-plate) Studio Ghibli hand-painted gouache and watercolor background plate for ${spec.roomTitle} (${spec.canonicalRoomRef}).`,
    'Warm textured watercolor paper grain, sunlit architectural volumes, crisp ink keylines, zero architectural CAD blueprints or technical wireframe grids.',
    spec.architectureDescription.trim(),
    ...(extraClauses.length > 0 ? [`Framing locks: ${extraClauses.join('; ')}.`] : []),
  ].join(' ');

  return { valid: true, errors: [], compiledPrompt };
}

export function validateRoom360Spec(spec: Room360Spec): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (spec.singlePass2x2Prompt) {
    errors.push(
      `Room360Spec '${spec.roomRefId}' bans single-pass 2x2 prompts; compile 4 sequential 0° -> 90° -> 180° -> 270° passes and stitch externally.`,
    );
  }

  const expectedAngles: readonly (0 | 90 | 180 | 270)[] = [0, 90, 180, 270];
  if (spec.walls.length !== 4) {
    errors.push(`Room360Spec '${spec.roomRefId}' must define exactly 4 ordered walls.`);
  } else {
    spec.walls.forEach((wall, idx) => {
      if (wall.angleDeg !== expectedAngles[idx]) {
        errors.push(
          `Wall index ${idx} angleDeg=${wall.angleDeg} violates anchor-first 0° -> 90° -> 180° -> 270° order.`,
        );
      }
      if (!wall.adjacentLeftOverlapCue.trim() || !wall.adjacentRightOverlapCue.trim()) {
        errors.push(
          `Wall ${wall.angleDeg}° (${wall.wallDirection}) must declare non-empty adjacentLeftOverlapCue and adjacentRightOverlapCue.`,
        );
      }
      if (ANTI_CAD_CLICHE_REGEX.test(wall.description)) {
        errors.push(
          `Wall ${wall.angleDeg}° violates Anti-CAD Ghibli Gouache Style Lock.`,
        );
      }
      if (CHARACTER_PRESENCE_IN_EMPTY_PLATE_REGEX.test(wall.description)) {
        errors.push(
          `Wall ${wall.angleDeg}° must remain character-free empty set plate.`,
        );
      }
      if ((spec.unpluggedEmptyOutlet ?? false) && PLUGGED_IN_REGEX.test(wall.description)) {
        errors.push(
          `Wall ${wall.angleDeg}° violates unpluggedEmptyOutletGuard: phantom plugged-in outlet found.`,
        );
      }
      if ((spec.singleStoryOnly ?? false) && STAIRS_OR_SECOND_STORY_REGEX.test(wall.description)) {
        errors.push(
          `Wall ${wall.angleDeg}° violates singleStoryNoStairsGuard: second-story staircase forbidden in single-story room.`,
        );
      }
    });
  }

  const totalDoors = spec.walls.reduce((sum, w) => sum + w.doorCount, 0);
  if (totalDoors !== spec.expectedDoorCount) {
    errors.push(
      `exactDoorAndWindowCountGuard failed: total doorCount=${totalDoors} across 4 walls != expectedDoorCount=${spec.expectedDoorCount}.`,
    );
  }
  const totalWindows = spec.walls.reduce((sum, w) => sum + w.windowCount, 0);
  if (totalWindows !== spec.expectedWindowCount) {
    errors.push(
      `exactDoorAndWindowCountGuard failed: total windowCount=${totalWindows} across 4 walls != expectedWindowCount=${spec.expectedWindowCount}.`,
    );
  }

  if (spec.singleContinuousDesk) {
    const totalDesks = spec.walls.reduce((sum, w) => sum + (w.deskCount ?? 0), 0);
    if (totalDesks > 1) {
      errors.push(
        `singleContinuousDeskGuard failed: deskCount summed to ${totalDesks} across walls (max 1 continuous desk permitted).`,
      );
    }
  }

  // No duplicate appliances across walls
  const seenAppliances = new Map<string, number>();
  for (const w of spec.walls) {
    for (const appId of w.applianceIds ?? []) {
      const prevAngle = seenAppliances.get(appId);
      if (prevAngle !== undefined) {
        errors.push(
          `noDuplicateAppliancesGuard failed: appliance '${appId}' duplicated on ${prevAngle}° and ${w.angleDeg}° walls.`,
        );
      } else {
        seenAppliances.set(appId, w.angleDeg);
      }
    }
  }

  // Wall art bindings check: bound art must stay exclusively on its declared wall
  const bindingsById = new Map<string, WallArtBinding>(
    (spec.wallArtBindings ?? []).map((b) => [b.artId, b]),
  );
  for (const w of spec.walls) {
    for (const artId of w.artIdsPresent ?? []) {
      const binding = bindingsById.get(artId);
      if (binding && binding.boundWall !== w.wallDirection) {
        errors.push(
          `wallArtBindings violation: artwork '${artId}' (${binding.label}) is bound to '${binding.boundWall}' wall but placed on '${w.wallDirection}' (${w.angleDeg}°) wall.`,
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function compileRoom360WallPasses(spec: Room360Spec): {
  valid: boolean;
  errors: string[];
  passes: CompiledRoom360Pass[];
} {
  const check = validateRoom360Spec(spec);
  if (!check.valid) {
    return { valid: false, errors: check.errors, passes: [] };
  }

  const guardsSummary = [
    ...(spec.unpluggedEmptyOutlet ? ['unplugged empty electrical outlets (zero plugs inserted)'] : []),
    ...(spec.singleStoryOnly ? ['strictly single-story architecture (zero staircases)'] : []),
    ...(spec.chairFreePov ? ['chair-free camera sightline (desk chair excluded)'] : []),
    ...(spec.partialDeskEdgeOnly ? ['partial desk edge anchored in lower corner'] : []),
  ].join('; ');

  const passes: CompiledRoom360Pass[] = spec.walls.map((wall, idx) => {
    const passOrder = (idx + 1) as 1 | 2 | 3 | 4;
    const overlapSourceAngleDeg = idx === 0 ? null : spec.walls[idx - 1].angleDeg;
    const anchorClause =
      idx === 0
        ? `Anchor Pass 1 (0° North Anchor) establishing master palette and architectural proportions for ${spec.roomTitle}.`
        : `Sequential Pass ${passOrder} (${wall.angleDeg}° ${wall.wallDirection}) locked to ${overlapSourceAngleDeg}° anchor image reference; left edge overlaps "${wall.adjacentLeftOverlapCue}", right edge connects into "${wall.adjacentRightOverlapCue}".`;

    const prompt = [
      `Character-free Studio Ghibli hand-painted gouache 16:9 interior plate — ${spec.roomTitle} (${spec.roomRefId}).`,
      anchorClause,
      wall.description.trim(),
      `Architectural inventory: doors=${wall.doorCount}, windows=${wall.windowCount}${(wall.artIdsPresent?.length ?? 0) > 0 ? `, bound artworks=[${wall.artIdsPresent!.join(', ')}]` : ''}.`,
      ...(guardsSummary ? [`Continuity locks: ${guardsSummary}.`] : []),
    ].join(' ');

    return {
      passOrder,
      angleDeg: wall.angleDeg,
      wallDirection: wall.wallDirection,
      prompt,
      overlapSourceAngleDeg,
    };
  });

  return { valid: true, errors: [], passes };
}

export function auditReferenceSheetContinuity(params: {
  characterSheets?: CharacterSheetSpec[];
  sceneSheets?: SceneSheetSpec[];
  room360Specs?: Room360Spec[];
}): {
  valid: boolean;
  errors: string[];
  checkedCharacterSheets: number;
  checkedSceneSheets: number;
  checkedRoom360Specs: number;
} {
  const errors: string[] = [];
  for (const cs of params.characterSheets ?? []) {
    const r = compileCharacterSheetPrompt(cs);
    errors.push(...r.errors);
  }
  for (const ss of params.sceneSheets ?? []) {
    const r = compileSceneSheetPrompt(ss);
    errors.push(...r.errors);
  }
  for (const r360 of params.room360Specs ?? []) {
    const r = validateRoom360Spec(r360);
    errors.push(...r.errors);
  }
  return {
    valid: errors.length === 0,
    errors,
    checkedCharacterSheets: params.characterSheets?.length ?? 0,
    checkedSceneSheets: params.sceneSheets?.length ?? 0,
    checkedRoom360Specs: params.room360Specs?.length ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Pure-Node PNG (8-bit RGB/RGBA) Decoder & 2x2 Grid Composite Builder
// ---------------------------------------------------------------------------

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makePngChunk(chunkType: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(chunkType, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcVal = zlib.crc32(Buffer.concat([typeBuf, data])) >>> 0;
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crcVal, 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

interface DecodedRgbPng {
  width: number;
  height: number;
  rgbPixels: Uint8Array; // width * height * 3
}

function decodePngToRgb(pngBytes: Uint8Array): DecodedRgbPng {
  const buf = Buffer.from(pngBytes);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error('Invalid PNG signature in compose2x2PngGrid input.');
  }
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatParts: Buffer[] = [];

  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos);
    const ctype = buf.subarray(pos + 4, pos + 8).toString('ascii');
    const cend = pos + 8 + len;
    if (cend + 4 > buf.length) {
      throw new Error('Truncated PNG chunk in compose2x2PngGrid input.');
    }
    const cdata = buf.subarray(pos + 8, cend);
    if (ctype === 'IHDR' && len >= 13) {
      width = cdata.readUInt32BE(0);
      height = cdata.readUInt32BE(4);
      bitDepth = cdata[8];
      colorType = cdata[9];
      interlace = cdata[12];
    } else if (ctype === 'IDAT') {
      idatParts.push(cdata);
    } else if (ctype === 'IEND') {
      break;
    }
    pos = cend + 4;
  }

  if (
    width <= 0 ||
    height <= 0 ||
    bitDepth !== 8 ||
    interlace !== 0 ||
    (colorType !== 2 && colorType !== 6) ||
    idatParts.length === 0
  ) {
    throw new Error(
      `Unsupported PNG format for compose2x2PngGrid: ${width}x${height} depth=${bitDepth} colorType=${colorType}.`,
    );
  }

  const bpp = colorType === 2 ? 3 : 4;
  const stride = width * bpp;
  const decompressed = zlib.inflateSync(Buffer.concat(idatParts));
  if (decompressed.length < height * (1 + stride)) {
    throw new Error('Corrupt PNG IDAT stream in compose2x2PngGrid.');
  }

  const rgbPixels = new Uint8Array(width * height * 3);
  let prevRow = new Uint8Array(stride);
  let offset = 0;

  for (let y = 0; y < height; y += 1) {
    const ftype = decompressed[offset];
    offset += 1;
    const row = new Uint8Array(decompressed.subarray(offset, offset + stride));
    offset += stride;

    if (ftype === 1) {
      for (let i = bpp; i < stride; i += 1) {
        row[i] = (row[i] + row[i - bpp]) & 0xff;
      }
    } else if (ftype === 2) {
      for (let i = 0; i < stride; i += 1) {
        row[i] = (row[i] + prevRow[i]) & 0xff;
      }
    } else if (ftype === 3) {
      for (let i = 0; i < stride; i += 1) {
        const left = i >= bpp ? row[i - bpp] : 0;
        row[i] = (row[i] + ((left + prevRow[i]) >> 1)) & 0xff;
      }
    } else if (ftype === 4) {
      for (let i = 0; i < stride; i += 1) {
        const left = i >= bpp ? row[i - bpp] : 0;
        const up = prevRow[i];
        const upLeft = i >= bpp ? prevRow[i - bpp] : 0;
        row[i] = (row[i] + paethPredictor(left, up, upLeft)) & 0xff;
      }
    } else if (ftype !== 0) {
      throw new Error(`Unsupported PNG scanline filter type ${ftype}.`);
    }

    for (let x = 0; x < width; x += 1) {
      const dst = (y * width + x) * 3;
      const src = x * bpp;
      rgbPixels[dst] = row[src];
      rgbPixels[dst + 1] = row[src + 1];
      rgbPixels[dst + 2] = row[src + 2];
    }
    prevRow = row;
  }

  return { width, height, rgbPixels };
}

export function compose2x2PngGrid(params: {
  topLeftPng: Uint8Array;
  topRightPng: Uint8Array;
  bottomLeftPng: Uint8Array;
  bottomRightPng: Uint8Array;
  gutterPx?: number;
  backgroundRgb?: readonly [number, number, number];
}): {
  pngBytes: Uint8Array;
  width: number;
  height: number;
  cellWidth: number;
  cellHeight: number;
} {
  const tiles = [
    decodePngToRgb(params.topLeftPng),
    decodePngToRgb(params.topRightPng),
    decodePngToRgb(params.bottomLeftPng),
    decodePngToRgb(params.bottomRightPng),
  ];
  const gutter = Math.max(0, Math.round(params.gutterPx ?? 8));
  const bg = params.backgroundRgb ?? NEUTRAL_PLATE_RGB;
  const cellWidth = Math.max(...tiles.map((t) => t.width));
  const cellHeight = Math.max(...tiles.map((t) => t.height));
  const totalWidth = cellWidth * 2 + gutter * 3;
  const totalHeight = cellHeight * 2 + gutter * 3;

  const rowStride = totalWidth * 3;
  const rawCanvas = Buffer.alloc(totalHeight * (1 + rowStride));

  for (let y = 0; y < totalHeight; y += 1) {
    const rowStart = y * (1 + rowStride);
    rawCanvas[rowStart] = 0; // filter None
    for (let x = 0; x < totalWidth; x += 1) {
      const px = rowStart + 1 + x * 3;
      rawCanvas[px] = bg[0];
      rawCanvas[px + 1] = bg[1];
      rawCanvas[px + 2] = bg[2];
    }
  }

  const placements: readonly [number, number][] = [
    [gutter, gutter],
    [gutter * 2 + cellWidth, gutter],
    [gutter, gutter * 2 + cellHeight],
    [gutter * 2 + cellWidth, gutter * 2 + cellHeight],
  ];

  tiles.forEach((tile, idx) => {
    const [ox, oy] = placements[idx];
    for (let ty = 0; ty < tile.height; ty += 1) {
      const dstRowStart = (oy + ty) * (1 + rowStride) + 1 + ox * 3;
      const srcRowStart = ty * tile.width * 3;
      rawCanvas.set(
        tile.rgbPixels.subarray(srcRowStart, srcRowStart + tile.width * 3),
        dstRowStart,
      );
    }
  });

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(totalWidth, 0);
  ihdr.writeUInt32BE(totalHeight, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(rawCanvas);
  const pngBytes = Buffer.concat([
    PNG_MAGIC,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', compressed),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);

  return {
    pngBytes: new Uint8Array(pngBytes),
    width: totalWidth,
    height: totalHeight,
    cellWidth,
    cellHeight,
  };
}
