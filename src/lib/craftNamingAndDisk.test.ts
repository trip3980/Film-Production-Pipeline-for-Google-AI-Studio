// SPDX-License-Identifier: Apache-2.0
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  STUDIO_DIRS,
  STUDIO_POST_FOLDER_SKELETON,
  buildCanonicalArtCraftSceneRelPath,
  buildCanonicalDryDialogueStemRelPath,
  buildCanonicalPlateRelPath,
  buildCanonicalStageRefRelPath,
  buildCanonicalTakeMediaRelPaths,
  buildDeterministicPkzipBytes,
  buildRfc8089FileUrl,
  computeFastMediaFingerprint,
  craftSafeFileName,
  encodeMinimalPlaceholderPngBytes,
  expandCraftName,
  parseStudioSlatedFilename,
  planCompleteProjectScaffoldTree,
} from './craftNaming';
import { autoCropPngLetterboxBars } from './pngLetterboxCrop';
import { readZipEntries } from '../utils/zipReader';

function buildTestRgbPngWithLetterboxBars(
  width: number,
  height: number,
  topBarRows: number,
  bottomBarRows: number,
): Buffer {
  const rowStride = 1 + width * 3;
  const raw = Buffer.alloc(height * rowStride);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0; // filter None
    const isBar = y < topBarRows || y >= height - bottomBarRows;
    const [r, g, b] = isBar ? [4, 4, 4] : [250, 245, 232]; // black bar vs #FAF5E8 cel paper
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }
  const idat = zlib.deflateSync(raw);

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c = (crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8)) >>> 0;
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

describe('craftNaming, ArtCraft Studio Directory Spine, PKZIP Round-Trip & Letterbox Auto-Crop', () => {
  it('excludes any music, score, or SFX folders from STUDIO_DIRS while exposing 06_BLENDER_BRIDGE and 07_ARTCRAFT_NATIVE', () => {
    for (const dir of [...STUDIO_DIRS, ...STUDIO_POST_FOLDER_SKELETON]) {
      expect(dir).not.toMatch(/SOUND|MUSIC|SCORE|SFX|FOLEY/i);
    }
    expect(STUDIO_DIRS).toContain('02_STAGE_REFS');
    expect(STUDIO_DIRS).toContain('06_BLENDER_BRIDGE');
    expect(STUDIO_DIRS).toContain('07_ARTCRAFT_NATIVE/Scenes');
    expect(STUDIO_DIRS).toContain('07_ARTCRAFT_NATIVE/Timeline');
    expect(STUDIO_DIRS).toContain('08_TURNOVER/Timelines');
  });

  it('sanitizes OS-unsafe characters, Windows reserved stems, Unicode bidi controls, and overlong UTF-8 names', () => {
    expect(craftSafeFileName('CON.png')).toBe('_CON.png');
    expect(craftSafeFileName('LPT1.txt')).toBe('_LPT1.txt');
    expect(craftSafeFileName('..\u202EScene:01/Shot*02?.png  ')).toBe('Scene_01_Shot_02_.png');

    const longName = `${'Freddie_Flores_'.repeat(30)}.png`;
    const safeLong = craftSafeFileName(longName);
    expect(new TextEncoder().encode(safeLong).length).toBeLessThanOrEqual(200);
    expect(safeLong.endsWith('.png')).toBe(true);
  });

  it('builds canonical ArtCraft relative paths, dry dialogue booth stems, RFC 8089 file URIs, and template expansions', () => {
    expect(buildCanonicalStageRefRelPath(1, 12, 'start')).toBe(
      '02_STAGE_REFS/SC001/SC001_SH12_StageRef.png',
    );
    expect(buildCanonicalStageRefRelPath(1, 12, 'end')).toBe(
      '02_STAGE_REFS/SC001/SC001_SH12_EndStageRef.png',
    );
    expect(buildCanonicalDryDialogueStemRelPath(1, 4)).toBe(
      '03_OCF_DAILIES/SC001/SC001_SH04_VO_DryBooth.wav',
    );
    expect(buildCanonicalArtCraftSceneRelPath(1)).toBe(
      '07_ARTCRAFT_NATIVE/Scenes/SC001_ArtCraft_Stage3D.json',
    );

    const charPlate = buildCanonicalPlateRelPath({
      category: 'character',
      subject: 'Freddie Flores',
      look: '1981 Barrio',
      clock: 'OUTFIT',
      isTurnaround8View: true,
      ext: 'png',
    });
    expect(charPlate.startsWith('01_PLATES/CHARACTERS/')).toBe(true);
    expect(charPlate.endsWith('.png')).toBe(true);

    const takePaths = buildCanonicalTakeMediaRelPaths(1, 5, 2);
    expect(takePaths.ocfDailyMp4RelPath).toBe('03_OCF_DAILIES/SC001/SC001_SH05_T02.mp4');
    expect(takePaths.mezzanineMovRelPath).toBe('05_EDITORIAL_MEZZANINE/SC001/SC001_SH05_T02.mov');
    expect(takePaths.fromTurnoverTimelines.dryDialogueWavRelPath).toBe(
      '../../03_OCF_DAILIES/SC001/SC001_SH05_VO_DryBooth.wav',
    );

    expect(
      buildRfc8089FileUrl('C:\\Studio\\The Me Inside', '05_EDITORIAL_MEZZANINE/SC001/SC001_SH01_T01.mov'),
    ).toBe('file:///C:/Studio/The%20Me%20Inside/05_EDITORIAL_MEZZANINE/SC001/SC001_SH01_T01.mov');

    expect(parseStudioSlatedFilename('SC001_SH04_VO_DryBooth.wav')?.tier).toBe('dry_dialogue');
    expect(
      expandCraftName(
        '03_OCF_DAILIES/SC{scene:3}/SC{scene:3}_SH{shot:2}_T{take:2}.{ext}',
        { scene: 7, shot: 3, take: 1, ext: 'mp4' },
      ),
    ).toBe('03_OCF_DAILIES/SC007/SC007_SH03_T01.mp4');
  });

  it('computes fast 1 MiB head+tail media fingerprints, writes valid #FAF5E8 PNGs, and round-trips deterministic PKZIP archives', async () => {
    const pngBytes = encodeMinimalPlaceholderPngBytes(64, 36);
    expect(pngBytes.slice(0, 8)).toEqual(
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );

    const fpA = computeFastMediaFingerprint(pngBytes);
    const fpB = computeFastMediaFingerprint(pngBytes);
    const mutated = new Uint8Array(pngBytes);
    mutated[mutated.length - 2] ^= 0xff;
    const fpC = computeFastMediaFingerprint(mutated);
    expect(fpA).toBe(fpB);
    expect(fpA).toHaveLength(32);
    expect(fpC).not.toBe(fpA);

    const zipBytes = buildDeterministicPkzipBytes([
      { path: '00_PROJECT/manifest.json', data: '{"ok":true}' },
      { path: '02_STAGE_REFS/SC001/SC001_SH01_StageRef.png', data: pngBytes },
    ]);
    const unpacked = await readZipEntries(zipBytes);
    expect(unpacked.entries.map((e) => e.path)).toEqual([
      '00_PROJECT/manifest.json',
      '02_STAGE_REFS/SC001/SC001_SH01_StageRef.png',
    ]);
    expect(new TextDecoder().decode(unpacked.entries[0]!.data)).toBe('{"ok":true}');
    expect(unpacked.entries[1]!.data.byteLength).toBe(pngBytes.byteLength);

    const planned = planCompleteProjectScaffoldTree({
      projectId: 'carbon-test',
      projectTitle: 'Carbon Test',
      scenes: [{ sceneNumber: 1, shotCount: 2 }],
      characters: [{ handle: '@FreddieFlores', characterName: 'Freddie Flores', label: 'Freddie' }],
    });
    expect(planned.some((e) => e.relPath === '02_STAGE_REFS/SC001/SC001_SH01_StageRef.png')).toBe(true);
    expect(planned.every((e) => !/SOUND|MUSIC|SFX/i.test(e.relPath))).toBe(true);
  });

  it('auto-crops top and bottom black letterbox bars from Frame-0 PNGs while leaving clean #FAF5E8 frames intact', () => {
    const cleanPng = Buffer.from(encodeMinimalPlaceholderPngBytes(160, 90));
    const cleanRes = autoCropPngLetterboxBars(cleanPng);
    expect(cleanRes.wasCropped).toBe(false);
    expect(cleanRes.croppedHeight).toBe(90);

    const letterboxed = buildTestRgbPngWithLetterboxBars(160, 100, 8, 8);
    const croppedRes = autoCropPngLetterboxBars(letterboxed);
    expect(croppedRes.wasCropped).toBe(true);
    expect(croppedRes.topRowsRemoved).toBe(8);
    expect(croppedRes.bottomRowsRemoved).toBe(8);
    expect(croppedRes.croppedWidth).toBe(160);
    expect(croppedRes.croppedHeight).toBe(84);
  });
});
