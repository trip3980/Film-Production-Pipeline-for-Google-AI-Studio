// SPDX-License-Identifier: Apache-2.0
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { compileProjectSceneFlowPackage } from '../lib/googleFlowCompiler';
import { buildFlowIngredientsZip } from '../lib/pdfIngredientSlicer';
import { commitRevisedScreenplayToProject } from '../lib/projectCommitDiff';
import { buildProjectPackFromScreenplayAndPdfs } from '../lib/projectOnboarder';
import {
  ingestLinkedPlatesFromFileList,
  mergeLinkedPlatesIntoProject,
} from './plateLinkingService';
import { inspectProjectAssets } from './projectFolderInspector';
import {
  mountFlowCraftWebApiOnWindow,
  notifyParentHostSave,
  parseCraftHostUrlFlags,
} from '../craft/craftWebBridge';
import { inspectAndExtractZipFile, readZipEntries } from '../utils/zipReader';

const TINY_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

const SAMPLE_FOUNTAIN_TEXT = `Title: Harbor Light Study

INT. HARBOR DRAFTING STUDIO - MORNING

ELENA sits at a wide pine drafting table overlooking the foggy pier.

ELENA
Every tide leaves a clean line on the pilings.

MARCUS enters carrying two ceramic mugs.

EXT. STONE BREAKWATER PIER - DAY

Elena walks along the wet granite blocks beside the sea wall.`;

function buildCustomDeflatedZip(
  entries: Array<{ path: string; data: Uint8Array; flags?: number; useDeflate?: boolean }>,
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const item of entries) {
    const nameBytes = encoder.encode(item.path);
    const useDeflate = item.useDeflate ?? true;
    const payload = useDeflate ? new Uint8Array(deflateRawSync(item.data)) : item.data;
    const method = useDeflate ? 8 : 0;
    const flags = item.flags ?? 0x0808; // UTF-8 + bit 3 data descriptor flag

    // Deliberately write 0 sizes in Local Header when bit 3 is set to verify Central Dir wins
    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, (flags & 0x0008) !== 0 ? 0 : payload.length, true);
    lv.setUint32(22, (flags & 0x0008) !== 0 ? 0 : item.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, item.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    localParts.push(lh, payload);
    centralParts.push(ch);
    offset += lh.length + payload.length;
  }

  const centralStart = offset;
  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, centralStart, true);

  const out = new Uint8Array(new ArrayBuffer(offset + centralSize + 22));
  let cursor = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, cursor);
    cursor += p.length;
  }
  return out;
}

describe('Zero-API ZIP Reader, Folder Inspector & Automatic Script/Plate Population', () => {
  it('round-trips both STORE and DEFLATE ZIP archives while skipping __MACOSX, dotfiles, and traversal entries', async () => {
    const encoder = new TextEncoder();
    const storeZip = buildFlowIngredientsZip([
      { filename: 'Elena_Outfit_Master.png', data: TINY_PNG_BYTES },
      { filename: 'Manifest.txt', data: encoder.encode('Title: Store Test') },
    ]);
    const parsedStore = await readZipEntries(storeZip);
    expect(parsedStore.entries).toHaveLength(2);
    expect(parsedStore.entries[0]?.name).toBe('Elena_Outfit_Master.png');

    const deflateZipBytes = buildCustomDeflatedZip([
      {
        path: 'HarborLight/harbor_script.fountain',
        data: encoder.encode(SAMPLE_FOUNTAIN_TEXT),
        useDeflate: true,
      },
      {
        path: 'HarborLight/Plates/Harbor_Drafting_Studio_Day_Master.png',
        data: TINY_PNG_BYTES,
        useDeflate: true,
      },
      {
        path: '__MACOSX/HarborLight/._harbor_script.fountain',
        data: encoder.encode('junk'),
      },
      {
        path: 'HarborLight/.DS_Store',
        data: encoder.encode('junk'),
      },
      {
        path: '../../etc/passwd',
        data: encoder.encode('blocked'),
      },
      {
        path: 'HarborLight/secret.png',
        data: TINY_PNG_BYTES,
        flags: 0x0001, // encrypted flag
      },
    ]);

    const zipFile = new File([deflateZipBytes], 'HarborLight.zip', { type: 'application/zip' });
    const extracted = await inspectAndExtractZipFile(zipFile);

    expect(extracted.files.map((f) => f.name)).toEqual([
      'harbor_script.fountain',
      'Harbor_Drafting_Studio_Day_Master.png',
    ]);
    expect(extracted.skippedEntries).toHaveLength(4);
    expect(await extracted.files[0]!.text()).toContain('INT. HARBOR DRAFTING STUDIO');
  });

  it('deterministically inspects a project .zip, classifies screenplay/PDFs/plates with 0 AI calls, and auto-populates scene & shot slots', async () => {
    const encoder = new TextEncoder();
    const fakePdfBytes = encoder.encode('%PDF-1.4\n%fake');
    const archiveBytes = buildCustomDeflatedZip([
      {
        path: 'HarborStudy/README.txt',
        data: encoder.encode('Production notes — do not treat as screenplay.'),
      },
      {
        path: 'HarborStudy/harbor_light.fountain',
        data: encoder.encode(SAMPLE_FOUNTAIN_TEXT),
      },
      {
        path: 'HarborStudy/Refs/Characters_Look_Bible.pdf',
        data: fakePdfBytes,
      },
      {
        path: 'HarborStudy/Refs/Location_Room_Sheets.pdf',
        data: fakePdfBytes,
      },
      {
        path: 'HarborStudy/Plates/Elena_Outfit_Master.png',
        data: TINY_PNG_BYTES,
      },
      {
        path: 'HarborStudy/Plates/Harbor_Drafting_Studio_Day_Master.png',
        data: TINY_PNG_BYTES,
      },
      {
        path: 'HarborStudy/Plates/Stone_Breakwater_Pier_Day_Master.png',
        data: TINY_PNG_BYTES,
      },
      {
        path: 'HarborStudy/scratch.bin',
        data: new Uint8Array([1, 2, 3, 4]),
      },
    ]);

    const zipFile = new File([archiveBytes], 'HarborStudy.zip', { type: 'application/zip' });
    const inspected = await inspectProjectAssets([zipFile]);

    expect(inspected.expandedZipCount).toBe(1);
    expect(inspected.primaryScreenplayFile?.name).toBe('harbor_light.fountain');
    expect(inspected.inferredProjectTitle).toBe('Harbor Light Study');
    expect(inspected.detectedSceneCount).toBe(2);
    expect(inspected.characterPdfFiles.map((f) => f.name)).toEqual(['Characters_Look_Bible.pdf']);
    expect(inspected.scenePdfFiles.map((f) => f.name)).toEqual(['Location_Room_Sheets.pdf']);
    expect(inspected.plateImageFiles.map((f) => f.name)).toEqual([
      'Elena_Outfit_Master.png',
      'Harbor_Drafting_Studio_Day_Master.png',
      'Stone_Breakwater_Pier_Day_Master.png',
    ]);
    expect(inspected.ignoredFiles).toEqual(['HarborStudy/README.txt', 'HarborStudy/scratch.bin']);

    // Build ProjectPack + ingest image plates -> shots auto-populate with matched plates
    let pack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: inspected.inferredProjectTitle,
      screenplayText: inspected.screenplayText,
    });
    const plateIngest = await ingestLinkedPlatesFromFileList(inspected.plateImageFiles, pack);
    pack = mergeLinkedPlatesIntoProject(pack, plateIngest.linkedRecords);

    expect(plateIngest.linkedRecords).toHaveLength(3);
    expect(plateIngest.matchedSceneCount).toBe(2);

    const sc1 = compileProjectSceneFlowPackage(pack, 1);
    const sc2 = compileProjectSceneFlowPackage(pack, 2);

    expect(sc1.shots[0]?.flowReferenceSlots[0]?.linkedAssetId).toBe(
      `${pack.projectId}::PLATE::harbor_drafting_studio_day_master`,
    );
    expect(sc1.shots[0]?.flowReferenceSlots[1]?.linkedAssetId).toBe(
      `${pack.projectId}::PLATE::elena_outfit_master`,
    );
    expect(sc2.shots[0]?.flowReferenceSlots[0]?.linkedAssetId).toBe(
      `${pack.projectId}::PLATE::stone_breakwater_pier_day_master`,
    );

    // Committing a revised screenplay that inserts a new opening scene shifts Scene 1 -> 2 and auto-rebinds plates!
    const revisedScript = `Title: Harbor Light Study

INT. BOATHOUSE LOCKER - DAWN

ELENA checks her satchel and brass lamp before stepping outside.

INT. HARBOR DRAFTING STUDIO - MORNING

ELENA sits at a wide pine drafting table overlooking the foggy pier.

ELENA
Every tide leaves a clean line on the pilings.

MARCUS enters carrying two ceramic mugs.

EXT. STONE BREAKWATER PIER - DAY

Elena walks along the wet granite blocks beside the sea wall.`;

    const commitRes = await commitRevisedScreenplayToProject({
      currentProject: pack,
      revisedScreenplayText: revisedScript,
    });

    expect(commitRes.insertedSceneNumbers).toEqual([1]);
    expect(commitRes.unchangedSceneNumbers).toEqual([2, 3]);

    const studioPlateAfterCommit =
      commitRes.updatedProject.linkedPlatesById?.['harbor_drafting_studio_day_master'];
    expect(studioPlateAfterCommit?.sceneNumbers).toEqual([2]);

    const elenaPlateAfterCommit = commitRes.updatedProject.linkedPlatesById?.['elena_outfit_master'];
    expect(elenaPlateAfterCommit?.sceneNumbers).toEqual([1, 2, 3]);

    const updatedSc2 = compileProjectSceneFlowPackage(commitRes.updatedProject, 2);
    expect(updatedSc2.shots[0]?.flowReferenceSlots[0]?.linkedAssetId).toBe(
      `${commitRes.updatedProject.projectId}::PLATE::harbor_drafting_studio_day_master`,
    );
  });

  it('parses Final Draft .fdx XML screenplays in projectFolderInspector and links matched plates automatically', async () => {
    const fdxXml = `<?xml version="1.0" encoding="UTF-8" ?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
  <TitlePage><Content><Paragraph><Text>Lighthouse Shift</Text></Paragraph></Content></TitlePage>
  <Content>
    <Paragraph Type="Scene Heading"><Text>INT. LANTERN ROOM - NIGHT</Text></Paragraph>
    <Paragraph Type="Action"><Text>CLARA adjusts the brass lens while fog horns echo outside.</Text></Paragraph>
    <Paragraph Type="Character"><Text>CLARA</Text></Paragraph>
    <Paragraph Type="Dialogue"><Text>Hold the beam steady on the outer buoy.</Text></Paragraph>
  </Content>
</FinalDraft>`;

    const fdxFile = new File([fdxXml], 'lighthouse_shift.fdx', { type: 'application/xml' });
    const plateFile = new File([TINY_PNG_BYTES], 'Lantern_Room_Night_Master.png', {
      type: 'image/png',
    });

    const inspected = await inspectProjectAssets([fdxFile, plateFile]);
    expect(inspected.primaryScreenplayFile?.name).toBe('lighthouse_shift.fdx');
    expect(inspected.inferredProjectTitle).toBe('Lighthouse Shift');
    expect(inspected.detectedSceneCount).toBe(1);
    expect(inspected.screenplayText).toContain('INT. LANTERN ROOM - NIGHT');

    let pack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: inspected.inferredProjectTitle,
      screenplayText: inspected.screenplayText,
    });
    const ingest = await ingestLinkedPlatesFromFileList(inspected.plateImageFiles, pack);
    pack = mergeLinkedPlatesIntoProject(pack, ingest.linkedRecords);
    const sc1 = compileProjectSceneFlowPackage(pack, 1);
    expect(sc1.shots[0]?.flowReferenceSlots[0]?.linkedAssetId).toBe(
      `${pack.projectId}::PLATE::lantern_room_night_master`,
    );
  });

  it('aborts streaming DEFLATE decompression when forged ZIP header hides an oversized payload and warns on >10 MB plates', async () => {
    const bigPayload = new Uint8Array(128 * 1024); // 128 KB compresses down tiny with DEFLATE
    bigPayload.fill(0x41);
    const forgedZip = buildCustomDeflatedZip([
      {
        path: 'bomb.txt',
        data: bigPayload,
        useDeflate: true,
      },
    ]);
    // Forge Central Directory uncompressedSize down to 16 bytes so pre-check passes and streaming cap catches it
    const eocdView = new DataView(forgedZip.buffer, forgedZip.length - 22, 22);
    const cdOffset = eocdView.getUint32(16, true);
    const cdView = new DataView(forgedZip.buffer, cdOffset, 46);
    cdView.setUint32(24, 16, true);

    await expect(
      readZipEntries(forgedZip, { maxSingleFileBytes: 4096 }),
    ).rejects.toThrow(/expanded beyond/i);

    // > 10 MB plate triggers warning in ingestLinkedPlatesFromFileList
    const pack = buildProjectPackFromScreenplayAndPdfs({
      projectTitle: 'Size Guard Test',
      screenplayText: SAMPLE_FOUNTAIN_TEXT,
    });
    const oversizedBytes = new Uint8Array(10 * 1024 * 1024 + 512);
    oversizedBytes.set(TINY_PNG_BYTES, 0);
    const bigPlate = new File([oversizedBytes], 'Elena_Oversized_Outfit_Master.png', {
      type: 'image/png',
    });
    const result = await ingestLinkedPlatesFromFileList([bigPlate], pack);
    expect(result.oversizedFilenames).toEqual(['Elena_Oversized_Outfit_Master.png']);
    expect(result.statusMessage).toContain('10 MB');
  });

  it('replies to ?host=parent postMessage RPC using the verified parent origin instead of wildcard *', async () => {
    const posted: Array<{ msg: unknown; targetOrigin: string }> = [];
    const fakeParent = {
      postMessage: (msg: unknown, targetOrigin: string) => {
        posted.push({ msg, targetOrigin });
      },
    };
    const listeners = new Map<string, (e: unknown) => void>();
    const prevWindow = (globalThis as Record<string, unknown>).window;

    (globalThis as Record<string, unknown>).window = {
      parent: fakeParent,
      location: { search: '?host=parent' },
      addEventListener: (type: string, fn: (e: unknown) => void) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    };

    const hostFlags = parseCraftHostUrlFlags('?host=parent', false);
    const cleanup = mountFlowCraftWebApiOnWindow({
      hostFlags,
      onExecuteCommand: () => {},
      getDocInspect: () => ({
        appId: 'google-flow-feature-film-studio',
        version: '2.2.0',
        projectId: 'p1',
        projectTitle: 'Test',
        isBuiltInGoldStandard: false,
        totalScenes: 1,
        selectedSceneNumber: 1,
        selectedSceneCode: 'SC001',
        selectedSceneSlugline: 'INT. ROOM - DAY',
        selectedSceneCuts: 1,
        totalFilmCuts: 1,
        flowMode: 'OMNI_FLASH_15S_720P',
      }),
      getUiInspect: () => ({
        chromeMode: 'full',
        hostMode: 'parent',
        portableMode: false,
        backstageOpen: false,
        actionsPaletteOpen: false,
        activeModal: 'none',
        settingsLoadStatus: 'clean',
      }),
    });

    try {
      const handler = listeners.get('message');
      expect(handler).toBeTypeOf('function');
      handler?.({
        source: fakeParent,
        origin: 'https://studio.example.com',
        data: {
          namespace: 'craft-web-api',
          method: 'app.ping',
          id: 42,
        },
      });
      await new Promise((r) => setTimeout(r, 10));
      expect(posted[0]?.targetOrigin).toBe('https://studio.example.com');

      notifyParentHostSave(hostFlags, {
        filename: 'SC001.xml',
        mimeType: 'application/xml',
        byteLength: 100,
      });
      expect(posted[1]?.targetOrigin).toBe('https://studio.example.com');
    } finally {
      cleanup();
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
    }
  });
});
