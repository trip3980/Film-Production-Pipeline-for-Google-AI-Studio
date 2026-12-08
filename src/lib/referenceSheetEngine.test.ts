// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { test } from 'vitest';
import zlib from 'node:zlib';

import { resolveSceneAssetReuse } from './sceneAutoResolver.ts';
import {
  EIGHT_ARM_REQUIRED_ANGLES,
  NEUTRAL_PLATE_HEX,
  NEUTRAL_PLATE_RGB,
  auditReferenceSheetContinuity,
  compileCharacterSheetPrompt,
  compileRoom360WallPasses,
  compileSceneSheetPrompt,
  compose2x2PngGrid,
  validateRoom360Spec,
  type Room360Spec,
} from './referenceSheetEngine.ts';

function buildSolidRgbPng(
  width: number,
  height: number,
  rgb: readonly [number, number, number],
): Uint8Array {
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const makeChunk = (ctype: string, data: Buffer): Buffer => {
    const t = Buffer.from(ctype, 'ascii');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, data])) >>> 0, 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rowStride = width * 3;
  const raw = Buffer.alloc(height * (1 + rowStride));
  for (let y = 0; y < height; y += 1) {
    const rs = y * (1 + rowStride);
    raw[rs] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rs + 1 + x * 3;
      raw[px] = rgb[0];
      raw[px + 1] = rgb[1];
      raw[px + 2] = rgb[2];
    }
  }
  return new Uint8Array(
    Buffer.concat([
      PNG_SIG,
      makeChunk('IHDR', ihdr),
      makeChunk('IDAT', zlib.deflateSync(raw)),
      makeChunk('IEND', Buffer.alloc(0)),
    ]),
  );
}

test('Phase 2 SceneAutoResolver reuses locked Scene 001 assets for Scene 003 and flags missing deltas for later scenes', () => {
  const s3 = resolveSceneAssetReuse({ sceneNumber: 3 });
  assert.equal(s3.sceneNumber, 3);
  assert.equal(s3.room.status, 'REUSED_LOCKED');
  assert.equal(s3.room.inheritedFromScene, 1);
  assert.ok(s3.characters.length >= 2);
  assert.ok(s3.characters.every((c) => c.status === 'REUSED_LOCKED' && c.inheritedFromScene === 1));
  assert.ok(s3.props.every((p) => p.status === 'REUSED_LOCKED'));
  assert.equal(s3.deltaToGenerateCount, 0);
  assert.equal(s3.readyForLinearShotQueue, true);
  assert.ok(s3.linearQueueCutIds.length >= 4);

  // Scene 4 uses kitchen/living space not in Scene 1/2 approved locks -> DELTA_TO_GENERATE until provided
  const s4Missing = resolveSceneAssetReuse({ sceneNumber: 4 });
  assert.equal(s4Missing.room.status, 'DELTA_TO_GENERATE');
  assert.ok(s4Missing.deltaToGenerateCount >= 1);
  assert.equal(s4Missing.readyForLinearShotQueue, false);

  // Providing disk paths resolves deltas cleanly to REUSED_LOCKED
  const s4Verified = resolveSceneAssetReuse({
    sceneNumber: 4,
    existingFilePaths: [
      s4Missing.room.filePath,
      ...s4Missing.characters.map((c) => c.filePath),
      ...s4Missing.props.map((p) => p.filePath),
    ],
  });
  assert.equal(s4Verified.deltaToGenerateCount, 0);
  assert.equal(s4Verified.readyForLinearShotQueue, true);
});

test('Phase 2 CharacterSheetSpec enforces 1-char 1-look, #FAF5E8 plate, 8-arm multi-angle, and negative surface locks', () => {
  const good = compileCharacterSheetPrompt({
    sheetId: 'CHAR-FREDDIE-01',
    characterKey: 'freddie_barrio',
    lookRefId: 'look-freddie-17-barrio-tee-01',
    displayName: 'Freddie Flores (1981 Barrio)',
    visualDescriptor: 'Mexican-American 17-year-old boy, dark shaggy 1981 hair, faded mustard raglan tee, worn corduroys',
    requiredAngles: EIGHT_ARM_REQUIRED_ANGLES,
  });
  assert.equal(good.valid, true);
  assert.ok(good.compiledPrompt?.includes(NEUTRAL_PLATE_HEX));
  assert.ok(good.compiledPrompt?.includes('bare watchless left wrist'));

  const multiChar = compileCharacterSheetPrompt({
    sheetId: 'CHAR-BAD-DUO',
    characterKey: 'freddie_barrio',
    lookRefId: 'look-duo',
    displayName: 'Two characters grid Duo turnaround',
    visualDescriptor: 'Freddie and Irene side by side',
    multiCharacterGrid: true,
    looksCount: 2,
    backgroundHex: '#FFFFFF',
    requiredAngles: ['front_neutral', 'profile_left'],
  });
  assert.equal(multiChar.valid, false);
  assert.ok(multiChar.errors.length >= 3);
});

test('Phase 2 SceneSheetSpec enforces Anti-CAD Ghibli Gouache Style Lock & character-free background plates', () => {
  const goodRoom = compileSceneSheetPrompt({
    sheetId: 'ROOM-BEDROOM-01',
    canonicalRoomRef: 'fh-freddie-bedroom-4walls-01',
    roomTitle: "Freddie's Bedroom",
    architectureDescription: 'Warm sunlit cedar-paneled 1981 bedroom walls, vintage bedspread, brass reading lamp.',
    strictSheetCount: 1,
    characterFree: true,
    ghibliGouacheStyleLock: true,
    chairFreePov: true,
    partialDeskEdgeOnly: true,
  });
  assert.equal(goodRoom.valid, true);
  assert.ok(goodRoom.compiledPrompt?.includes('chair-free POV'));
  assert.ok(goodRoom.compiledPrompt?.includes('partial desk edge'));

  const badCad = compileSceneSheetPrompt({
    sheetId: 'ROOM-BAD-CAD',
    canonicalRoomRef: 'fh-freddie-bedroom-4walls-01',
    roomTitle: "Freddie's Bedroom",
    architectureDescription: 'Orthographic CAD elevation architectural blueprint with Freddie seated at desk.',
  });
  assert.equal(badCad.valid, false);
  assert.ok(badCad.errors.some((e) => e.includes('Anti-CAD')));
  assert.ok(badCad.errors.some((e) => e.includes('character-free')));
});

test('Phase 2 Room360Spec enforces 0->90->180->270 anchor passes and architectural/prop continuity guards', () => {
  const validRoom360: Room360Spec = {
    roomRefId: 'fh-freddie-bedroom-4walls-01',
    roomTitle: "Freddie's Bedroom (1981)",
    singleStoryOnly: true,
    unpluggedEmptyOutlet: true,
    singleContinuousDesk: true,
    chairFreePov: true,
    partialDeskEdgeOnly: true,
    expectedDoorCount: 1,
    expectedWindowCount: 1,
    wallArtBindings: [
      { artId: 'poster-star-wars', label: 'Vintage 1977 sci-fi poster', boundWall: 'north' },
    ],
    walls: [
      {
        angleDeg: 0,
        wallDirection: 'north',
        description: 'Oak drafting desk anchored under corkboard with pinned vintage poster and empty uncovered wall electrical outlet below.',
        adjacentLeftOverlapCue: 'west bookshelf corner edge',
        adjacentRightOverlapCue: 'east paneled louver door frame',
        doorCount: 0,
        windowCount: 0,
        deskCount: 1,
        applianceIds: ['desk-brass-lamp'],
        artIdsPresent: ['poster-star-wars'],
      },
      {
        angleDeg: 90,
        wallDirection: 'east',
        description: 'Cedar closet door and single louvered hallway door with brass knob.',
        adjacentLeftOverlapCue: 'north corkboard right trim',
        adjacentRightOverlapCue: 'south window curtain hem',
        doorCount: 1,
        windowCount: 0,
        deskCount: 0,
      },
      {
        angleDeg: 180,
        wallDirection: 'south',
        description: 'Single double-hung wooden bedroom window looking onto warm Houston oak branches, woven rug below.',
        adjacentLeftOverlapCue: 'east paneled door jamb',
        adjacentRightOverlapCue: 'west twin bed headboard post',
        doorCount: 0,
        windowCount: 1,
        deskCount: 0,
      },
      {
        angleDeg: 270,
        wallDirection: 'west',
        description: 'Unmade twin bed with plaid quilt and milk crate bookshelf lined with cassette tapes.',
        adjacentLeftOverlapCue: 'south window frame trim',
        adjacentRightOverlapCue: 'north oak drafting desk left edge',
        doorCount: 0,
        windowCount: 0,
        deskCount: 0,
      },
    ],
  };

  const compiled = compileRoom360WallPasses(validRoom360);
  assert.equal(compiled.valid, true);
  assert.equal(compiled.passes.length, 4);
  assert.equal(compiled.passes[0].overlapSourceAngleDeg, null);
  assert.equal(compiled.passes[1].overlapSourceAngleDeg, 0);
  assert.equal(compiled.passes[2].overlapSourceAngleDeg, 90);
  assert.equal(compiled.passes[3].overlapSourceAngleDeg, 180);

  // Broken Room360 tripping every continuity guard
  const brokenRoom: Room360Spec = {
    ...validRoom360,
    singlePass2x2Prompt: true,
    walls: [
      {
        ...validRoom360.walls[0],
        description: 'Fan cord plugged into wall outlet beside spiral staircase ascending to upstairs.',
        applianceIds: ['desk-brass-lamp'],
      },
      {
        ...validRoom360.walls[1],
        doorCount: 2,
        deskCount: 1,
        applianceIds: ['desk-brass-lamp'],
        artIdsPresent: ['poster-star-wars'],
      },
      validRoom360.walls[2],
      validRoom360.walls[3],
    ],
  };

  const audit = auditReferenceSheetContinuity({ room360Specs: [brokenRoom] });
  assert.equal(audit.valid, false);
  assert.ok(audit.errors.some((e) => e.includes('single-pass 2x2')));
  assert.ok(audit.errors.some((e) => e.includes('unpluggedEmptyOutletGuard')));
  assert.ok(audit.errors.some((e) => e.includes('singleStoryNoStairsGuard')));
  assert.ok(audit.errors.some((e) => e.includes('exactDoorAndWindowCountGuard')));
  assert.ok(audit.errors.some((e) => e.includes('singleContinuousDeskGuard')));
  assert.ok(audit.errors.some((e) => e.includes('noDuplicateAppliancesGuard')));
  assert.ok(audit.errors.some((e) => e.includes('wallArtBindings')));
  void validateRoom360Spec;
});

test('Phase 2 compose2x2PngGrid stitches 4 PNGs into an exact 2x2 #FAF5E8 sheet', () => {
  const tl = buildSolidRgbPng(32, 18, [210, 60, 60]);
  const tr = buildSolidRgbPng(32, 18, [60, 175, 80]);
  const bl = buildSolidRgbPng(32, 18, [60, 110, 210]);
  const br = buildSolidRgbPng(32, 18, [220, 180, 60]);

  const stitched = compose2x2PngGrid({
    topLeftPng: tl,
    topRightPng: tr,
    bottomLeftPng: bl,
    bottomRightPng: br,
    gutterPx: 8,
  });

  assert.equal(stitched.cellWidth, 32);
  assert.equal(stitched.cellHeight, 18);
  assert.equal(stitched.width, 32 * 2 + 8 * 3); // 88
  assert.equal(stitched.height, 18 * 2 + 8 * 3); // 60
  assert.equal(stitched.pngBytes[0], 0x89);
  assert.equal(stitched.pngBytes[1], 0x50);
  // Ensure #FAF5E8 RGB values remain intact in constants
  assert.deepEqual(NEUTRAL_PLATE_RGB, [250, 245, 232]);
});
