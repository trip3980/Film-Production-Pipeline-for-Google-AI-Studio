// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  STUDIO_POST_FOLDERS,
  computeShotMediaTier,
  expandCraftName,
  formatMezzanineRelPath,
  formatOcfDailiesRelPath,
  parseStudioSlatedFilename,
  sanitizePathSegment,
  type ShotTakeLedger,
} from '../lib/craftNaming';
import {
  buildInterchangeProject,
  buildRelativeZipArchive,
  framesToSmpteTimecode,
  serializeAvidAle,
  serializeAvidFilmCraftLinedScriptTxt,
  serializeCmx3600Edl,
  serializeFcp7Xmeml,
  serializeOtioJson,
  smpteTimecodeToFrames,
} from '../lib/craftTimelineInterchange';
import { compileProjectSceneFlowPackage } from '../lib/googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import { buildSceneFacingPageHtml } from './sceneFacingPageBuilder';
import {
  autoRelinkMezzanineDirectory,
  buildStudioSkeletonZip,
  ingestShotFootageDrop,
  purgeTranscodeQueue,
  stageCircledTakesForTranscode,
} from './studioDiskService';

class MockMemFileHandle {
  readonly kind = 'file' as const;
  readonly name: string;
  private content: Uint8Array;

  constructor(name: string, initial?: Uint8Array) {
    this.name = name;
    this.content = initial ?? new Uint8Array(0);
  }

  async getFile(): Promise<File> {
    return new File([new Uint8Array(this.content)], this.name);
  }

  async createWritable() {
    return {
      write: async (data: Blob | Uint8Array | string) => {
        if (typeof data === 'string') {
          this.content = new TextEncoder().encode(data);
        } else if (data instanceof Uint8Array) {
          this.content = new Uint8Array(data);
        } else {
          const ab = await data.arrayBuffer();
          this.content = new Uint8Array(ab);
        }
      },
      close: async () => {},
    };
  }

  readText(): string {
    return new TextDecoder().decode(this.content);
  }
}

class MockMemDirHandle {
  readonly kind = 'directory' as const;
  readonly name: string;
  readonly dirs = new Map<string, MockMemDirHandle>();
  readonly files = new Map<string, MockMemFileHandle>();

  constructor(name: string) {
    this.name = name;
  }

  async getDirectoryHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<MockMemDirHandle> {
    const existing = this.dirs.get(name);
    if (existing) return existing;
    if (options?.create) {
      const created = new MockMemDirHandle(name);
      this.dirs.set(name, created);
      return created;
    }
    throw new Error(`Directory not found: ${name}`);
  }

  async getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<MockMemFileHandle> {
    const existing = this.files.get(name);
    if (existing) return existing;
    if (options?.create) {
      const created = new MockMemFileHandle(name);
      this.files.set(name, created);
      return created;
    }
    throw new Error(`File not found: ${name}`);
  }

  async removeEntry(name: string): Promise<void> {
    this.files.delete(name);
    this.dirs.delete(name);
  }

  async *entries(): AsyncIterableIterator<[string, MockMemDirHandle | MockMemFileHandle]> {
    for (const [k, d] of this.dirs.entries()) {
      yield [k, d];
    }
    for (const [k, f] of this.files.entries()) {
      yield [k, f];
    }
  }
}

describe('Studio Disk Service, craftNaming & Editorial Turnover L2 Interchange', () => {
  it('1. expands craft-naming templates, guards Windows reserved names, and parses slated studio filenames', () => {
    const fixedDate = new Date(2026, 11, 11); // 2026-12-11
    const expanded = expandCraftName(
      '{project}/SC{scene:3}/SC{scene:3}_SH{shot:2}_T{take:2}_{date:%Y%m%d}.{ext}',
      {
        project: 'The Me: Inside? <Test>',
        scene: 1,
        shot: 15,
        take: 2,
        ext: 'mp4',
      },
      fixedDate,
    );
    expect(expanded).toBe('The Me_ Inside_ _Test_/SC001/SC001_SH15_T02_20261211.mp4');

    expect(sanitizePathSegment('CON.txt')).toBe('_CON.txt');
    expect(sanitizePathSegment('NUL')).toBe('_NUL');
    expect(sanitizePathSegment('  trailing.dots... ')).toBe('trailing.dots');

    const ocfParsed = parseStudioSlatedFilename('03_OCF_DAILIES/SC001/SC001_SH15_T01_OCF.mp4');
    expect(ocfParsed).toMatchObject({
      sceneNumber: 1,
      shotNumber: 15,
      takeNumber: 1,
      shotId: 'SC001_SH15',
      tier: 'ocf',
      extension: 'mp4',
    });

    const mezParsed = parseStudioSlatedFilename('SC001_SH15_T02.mov');
    expect(mezParsed).toMatchObject({
      sceneNumber: 1,
      shotNumber: 15,
      takeNumber: 2,
      shotId: 'SC001_SH15',
      tier: 'mezzanine',
      extension: 'mov',
    });

    expect(formatOcfDailiesRelPath(1, 5, 2, 'mp4')).toBe(
      '03_OCF_DAILIES/SC001/SC001_SH05_T02_OCF.mp4',
    );
    expect(formatMezzanineRelPath(1, 5, 2, 'mov')).toBe(
      '05_EDITORIAL_MEZZANINE/SC001/SC001_SH05_T02.mov',
    );
  });

  it('2. ingests dropped footage strictly into 03_OCF_DAILIES without touching 04_TRANSCODE_QUEUE, auto-increments takes, and stages/relinks/purges cleanly', async () => {
    const root = new MockMemDirHandle('StudioRoot');
    const rootAsHandle = root as unknown as FileSystemDirectoryHandle;

    const fakeMp4A = new File([new Uint8Array([1, 2, 3, 4])], 'flow_render_1.mp4', {
      type: 'video/mp4',
    });
    const drop1 = await ingestShotFootageDrop({
      rootHandle: rootAsHandle,
      shotRef: { sceneNumber: 1, shotId: 'SC001_SH01', shotNumber: 1 },
      file: fakeMp4A,
      existingTakes: [],
    });

    expect(drop1.updatedTakes).toHaveLength(1);
    expect(drop1.updatedTakes[0]?.take).toBe(1);
    expect(drop1.updatedTakes[0]?.circled).toBe(true);
    expect(computeShotMediaTier(drop1.updatedTakes)).toBe('ocf_daily');
    // STRICT GATE: Drop ingest NEVER creates or populates 04_TRANSCODE_QUEUE
    expect(root.dirs.has(STUDIO_POST_FOLDERS.TRANSCODE_QUEUE)).toBe(false);

    // Drop a second take on SC001_SH01 -> T01 un-circled, T02 circled
    const fakeMp4B = new File([new Uint8Array([5, 6, 7, 8, 9])], 'flow_render_2.mp4', {
      type: 'video/mp4',
    });
    const drop2 = await ingestShotFootageDrop({
      rootHandle: rootAsHandle,
      shotRef: { sceneNumber: 1, shotId: 'SC001_SH01', shotNumber: 1 },
      file: fakeMp4B,
      existingTakes: drop1.updatedTakes,
    });

    expect(drop2.updatedTakes).toHaveLength(2);
    expect(drop2.updatedTakes[0]?.circled).toBe(false);
    expect(drop2.updatedTakes[1]?.take).toBe(2);
    expect(drop2.updatedTakes[1]?.circled).toBe(true);
    expect(root.dirs.has(STUDIO_POST_FOLDERS.TRANSCODE_QUEUE)).toBe(false);

    // Manual on-demand AME batch staging copies ONLY circled T02 into 04_TRANSCODE_QUEUE
    const ledger: ShotTakeLedger = {
      SC001_SH01: drop2.updatedTakes,
    };
    const staged = await stageCircledTakesForTranscode({
      rootHandle: rootAsHandle,
      takeLedger: ledger,
      scope: { kind: 'scene', sceneNumber: 1 },
    });

    expect(staged.stagedCount).toBe(1);
    expect(computeShotMediaTier(staged.updatedLedger.SC001_SH01)).toBe('transcode_queued');
    const queueDir = root.dirs.get(STUDIO_POST_FOLDERS.TRANSCODE_QUEUE)!;
    expect(queueDir).toBeDefined();
    expect(queueDir.files.has('SC001_SH01_T02_OCF.mp4')).toBe(true);
    expect(queueDir.files.has('SC001_SH01_T01_OCF.mp4')).toBe(false);
    const csvText = queueDir.files.get('_AME_Batch_List.csv')!.readText();
    expect(csvText).toContain('SC001_SH01_T02_OCF.mp4,SC001_SH01,1,1,2');
    expect(csvText).toContain('SC001_SH01_T02.mov');

    // Simulate Adobe Media Encoder dropping flat ProRes file into 05_EDITORIAL_MEZZANINE/
    const mezDir = await root.getDirectoryHandle(STUDIO_POST_FOLDERS.EDITORIAL_MEZZANINE, {
      create: true,
    });
    const mezFlatFile = await mezDir.getFileHandle('SC001_SH01_T02.mov', { create: true });
    const mezWritable = await mezFlatFile.createWritable();
    await mezWritable.write(new Uint8Array([99, 100, 101]));
    await mezWritable.close();

    const relinked = await autoRelinkMezzanineDirectory(rootAsHandle, staged.updatedLedger);
    expect(relinked.relinkedCount).toBe(1);
    expect(computeShotMediaTier(relinked.updatedLedger.SC001_SH01)).toBe('mezzanine_ready');
    expect(mezDir.dirs.get('SC001')?.files.has('SC001_SH01_T02.mov')).toBe(true);

    // Purge completed files from 04_TRANSCODE_QUEUE while preserving 03_OCF_DAILIES & 05_EDITORIAL_MEZZANINE
    const purgedCount = await purgeTranscodeQueue(rootAsHandle, relinked.updatedLedger, true);
    expect(purgedCount).toBe(1);
    expect(queueDir.files.has('SC001_SH01_T02_OCF.mp4')).toBe(false);
    expect(
      root.dirs.get(STUDIO_POST_FOLDERS.OCF_DAILIES)?.dirs.get('SC001')?.files.has('SC001_SH01_T02_OCF.mp4'),
    ).toBe(true);
    expect(mezDir.dirs.get('SC001')?.files.has('SC001_SH01_T02.mov')).toBe(true);

    // Skeleton ZIP fallback builds a valid PKZIP buffer
    const skeletonZip = buildStudioSkeletonZip();
    expect(skeletonZip[0]).toBe(0x50); // 'P'
    expect(skeletonZip[1]).toBe(0x4b); // 'K'
  });

  it('3. builds L2 InterchangeProject, FCP7 4K XML, FilmCraft Box2d.1 OTIO, Avid ALE/EDL/Lined Script, Facing Page HTML, and Zip-Slip-safe 08_TURNOVER archive', () => {
    expect(framesToSmpteTimecode(0, 24, 1)).toBe('01:00:00:00');
    expect(framesToSmpteTimecode(24, 24, 1)).toBe('01:00:01:00');
    expect(smpteTimecodeToFrames('01:00:01:12', 24, 1)).toBe(36);

    const project = buildDefaultGoldStandardProjectPack();
    const scene1Pkg = compileProjectSceneFlowPackage(project, 1, {
      flowMode: 'OMNI_FLASH_15S_720P',
    });

    const interchange = buildInterchangeProject(scene1Pkg, {
      fps: 24,
      allowOcfFallback: true,
      projectTitle: project.projectTitle,
      circleTakesByShotId: { SC001_SH01: '★T02', SC001_SH02: '★T01' },
      mezzanineFilesByShotId: { SC001_SH01: 'SC001_SH01_T02.mov' },
      ocfFilesByShotId: { SC001_SH02: 'SC001_SH02_T01_OCF.mp4' },
    });

    expect(
      interchange.report.totalShots + interchange.report.bridgedTransitionCount,
    ).toBe(scene1Pkg.shots.length);
    expect(interchange.report.mezzanineCount).toBe(1);
    expect(interchange.report.ocfFallbackCount).toBe(1);
    expect(interchange.report.unshotSlugCount).toBe(interchange.report.totalShots - 2);

    const xml = serializeFcp7Xmeml(interchange);
    expect(xml).toContain('<xmeml version="4">');
    expect(xml).toContain('<width>3840</width>');
    expect(xml).toContain('<height>2160</height>');

    const otio = JSON.parse(serializeOtioJson(interchange));
    expect(otio.OTIO_SCHEMA).toBe('Timeline.1');
    const firstClip = otio.tracks.children[0].children[0];
    expect(firstClip.media_reference.available_image_bounds.max).toMatchObject({
      x: 3840,
      y: 2160,
    });

    const ale = serializeAvidAle(interchange);
    expect(ale).toContain('SC001R01');
    expect(ale).toContain('MEZZANINE');

    const edl = serializeCmx3600Edl(interchange);
    expect(edl).toContain('FCM: NON-DROP FRAME');
    expect(edl).toContain('SC001_SH01_T02.mov');

    const linedTxt = serializeAvidFilmCraftLinedScriptTxt(project.scenes[0]!, interchange);
    expect(linedTxt).toContain('SCRIPT SUPERVISOR LINED COVERAGE ROSTER');

    const facingHtml = buildSceneFacingPageHtml({
      scenePackage: scene1Pkg,
      interchangeProject: interchange,
      projectTitle: project.projectTitle,
    });
    expect(facingHtml).toContain('Script Supervisor Editorial Facing Table');
    expect(facingHtml).toContain('SC001_SH01_T02.mov');

    const zip = buildRelativeZipArchive([
      { path: '../../evil/../08_TURNOVER/Timelines/SC001.otio', content: 'otio_payload' },
    ]);
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    const zipText = new TextDecoder().decode(zip);
    expect(zipText).toContain('evil/08_TURNOVER/Timelines/SC001.otio');
    expect(zipText).not.toContain('../');
  });
});
