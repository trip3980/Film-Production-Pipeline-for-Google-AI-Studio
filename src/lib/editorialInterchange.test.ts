// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { appendDirectorShotToScene } from './directorOverrides';
import {
  buildAllEditorialFormatsFileEntries,
  buildMasterCompositionModel,
  buildSceneCompositionModel,
  exportCompositionToAdobePremiereXml,
  exportCompositionToAppleFcpxml,
  exportCompositionToAvidAle,
  exportCompositionToCmx3600Edl,
  exportCompositionToCraftOtio,
  formatFcpxmlRationalTime24,
  frames24ToSmpteTimecode,
} from './editorialInterchange';
import { compileProjectSceneFlowPackage, compileSceneFlowPackage } from './googleFlowCompiler';
import { buildFlowIngredientsZip } from './pdfIngredientSlicer';
import { SpeechMode } from './pipelineRules';
import { buildScenePremiereDailiesXml } from './premiereDailiesXml';
import { buildDefaultGoldStandardProjectPack } from './projectOnboarder';

function sumOtioTrackFrames(children: Array<Record<string, unknown>>): number {
  return children.reduce((sum, item) => {
    const sr = item.source_range as { duration?: { value?: number } } | undefined;
    return sum + Number(sr?.duration?.value ?? 0);
  }, 0);
}

describe('Cross-Suite Editorial Interchange (Adobe + Apple FCPXML + ArtCraft/OTIO + EDL + ALE)', () => {
  it('maintains frame-exact rational 24fps parity across Adobe XMEML, Apple FCPXML v1.10, ArtCraft OTIO, EDL, and ALE on SC001 (V2 + V.O.) and SC014', () => {
    const pkg1 = compileSceneFlowPackage(1);
    const model = buildSceneCompositionModel(pkg1, 'The Me Inside of Me');

    expect(model.timebaseFps).toBe(24);
    expect(model.canvasWidth).toBe(3840);
    expect(model.canvasHeight).toBe(2160);
    expect(model.timelineStartTimecode).toBe('01:00:00:00');
    expect(model.timelineStartFrame24).toBe(1 * 3600 * 24);
    expect(frames24ToSmpteTimecode(model.timelineStartFrame24)).toBe('01:00:00:00');
    expect(formatFcpxmlRationalTime24(0)).toBe('0s');
    expect(formatFcpxmlRationalTime24(24)).toBe('2400/2400s');

    // Confirm mixed V1 + V2 and A2 (V.O.) events exist in SC001
    const hasV2 = model.events.some((e) => e.videoTrack === 'V2');
    const hasVo = model.events.some((e) => Boolean(e.voiceoverCueLabel));
    expect(hasV2).toBe(true);
    expect(hasVo).toBe(true);

    // Confirm dynamic cut-matched +1.0s lead-in / +1.0s lead-out (24f head / 24f tail) handles on every event
    for (const ev of model.events) {
      expect(ev.inFrame).toBe(24);
      expect(ev.outFrame).toBe(24 + ev.durationFrames);
      expect(ev.dailyTotalFrames).toBe(ev.durationFrames + 48);
    }

    // 1. Adobe Premiere Pro XMEML v4 + premiereDailiesXml parity (SC001 & SC014)
    const adobeXml = exportCompositionToAdobePremiereXml(model);
    const legacyXml = buildScenePremiereDailiesXml(pkg1);
    expect(adobeXml).toBe(legacyXml);
    expect(adobeXml).toContain('<!DOCTYPE xmeml>');
    expect(adobeXml).toContain('<timebase>24</timebase>');
    expect(adobeXml).toContain('<width>3840</width>');
    expect(adobeXml).toContain('<pathurl>./SC001_SH01.mp4</pathurl>');
    expect(adobeXml).toContain('<in>24</in>');
    expect(adobeXml).toContain(`<out>${24 + model.events[0].durationFrames}</out>`);
    expect(adobeXml).toContain(`<duration>${model.events[0].dailyTotalFrames}</duration>`);

    const pkg14 = compileSceneFlowPackage(14);
    expect(exportCompositionToAdobePremiereXml(buildSceneCompositionModel(pkg14, 'The Me Inside of Me'))).toBe(
      buildScenePremiereDailiesXml(pkg14),
    );

    // 2. Apple Final Cut Pro FCPXML v1.10 with native Roles & V2 connected lane
    const fcpxml = exportCompositionToAppleFcpxml(model);
    expect(fcpxml).toContain('<!DOCTYPE fcpxml>');
    expect(fcpxml).toContain('<fcpxml version="1.10">');
    expect(fcpxml).toContain('frameDuration="100/2400s" width="3840" height="2160"');
    expect(fcpxml).toContain('<media-rep kind="original-media" src="./SC001_SH01.mp4"/>');
    expect(fcpxml).toContain('lane="1"');
    expect(fcpxml).toContain('audioRole="dialogue.vo"');
    expect(fcpxml).toContain('Pure Picture + Dry Dialogue Only');
    expect(fcpxml).toContain('<marker ');

    // 3. ArtCraft / FilmCraft OpenTimelineIO (.otio)
    const otioRaw = exportCompositionToCraftOtio(model);
    const otio = JSON.parse(otioRaw) as {
      OTIO_SCHEMA: string;
      global_start_time: { value: number; rate: number };
      metadata: { craft: { suite: string; library: string } };
      tracks: {
        OTIO_SCHEMA: string;
        children: Array<{ name: string; kind: string; children: Array<Record<string, unknown>> }>;
      };
    };
    expect(otio.OTIO_SCHEMA).toBe('Timeline.1');
    expect(otio.global_start_time.rate).toBe(24);
    expect(otio.global_start_time.value).toBe(model.timelineStartFrame24);
    expect(otio.metadata.craft.suite).toBe('ArtCraft / FilmCraft / EffectCraft');
    expect(otio.metadata.craft.library).toContain('craft-timeline');
    expect(otio.metadata.craft.library).toContain('craft-aaf');
    expect(otio.tracks.children).toHaveLength(3);

    // Every track in the OTIO Stack (V1, V2, A1 Dialogue_Dry_Sync) sums to exact totalTimelineFrames
    for (const track of otio.tracks.children) {
      expect(sumOtioTrackFrames(track.children)).toBe(model.totalTimelineFrames);
    }

    const v1Clip = otio.tracks.children[0].children.find((c) => c.OTIO_SCHEMA === 'Clip.2') as {
      metadata: { googleFlow: { fiveSlotPrompt: string; ingredients: string[]; shotId: string } };
    };
    expect(v1Clip.metadata.googleFlow.shotId).toBe('SC001_SH01');
    expect(v1Clip.metadata.googleFlow.ingredients.length).toBeGreaterThan(0);
    expect(v1Clip.metadata.googleFlow.fiveSlotPrompt).toContain('CAMERA:');
    expect(v1Clip.metadata.googleFlow.fiveSlotPrompt).toContain('STYLE & CONTINUITY LOCK:');
    expect(v1Clip.metadata.googleFlow.fiveSlotPrompt).toContain('AUDIO:');

    // 4. CMX 3600 EDL
    const edl = exportCompositionToCmx3600Edl(model);
    expect(edl).toContain('FCM: NON-DROP FRAME');
    expect(edl).toContain('* FROM CLIP NAME: SC001_SH01.mp4');
    expect(edl).toContain('001  SC001SH0');

    // 5. Avid ALE
    const ale = exportCompositionToAvidAle(model);
    expect(ale).toContain('FIELD_DELIM\tTABS');
    expect(ale).toContain('VIDEO_FORMAT\t2160p/24');
    expect(ale).toContain('FPS\t24');
    const dataRows = ale.split('Data\n')[1].trim().split('\n');
    expect(dataRows).toHaveLength(model.events.length);
    for (const row of dataRows) {
      expect(row.split('\t')).toHaveLength(14);
    }
  });

  it('includes + Add Shot custom appended cuts and multi-scene Master Assembly inside all 5 editorial ZIP formats', async () => {
    const goldPack = buildDefaultGoldStandardProjectPack();
    const basePkg1 = compileProjectSceneFlowPackage(goldPack, 1);
    const extendedCuts1 = appendDirectorShotToScene(1, basePkg1.rawCuts, {
      framingPreset: 'MCU_50MM',
      characterHandle: '@Freddie_1981_Hospital',
      title: 'Director Bonus Dolly Push',
      shotPurpose: 'Bonus Reaction Single',
      actionText: 'Freddie exhales calmly while checking the hallway reflection.',
      speechMode: SpeechMode.NONE,
      editorialDurationSec: 5.5,
    });
    const updatedPack = {
      ...goldPack,
      sceneShotOverrides: {
        ...goldPack.sceneShotOverrides,
        1: extendedCuts1,
      },
    };

    const pkg1 = compileProjectSceneFlowPackage(updatedPack, 1, {
      flowMode: 'OMNI_FLASH_15S_720P',
    });
    const pkg2 = compileProjectSceneFlowPackage(updatedPack, 2, {
      flowMode: 'OMNI_FLASH_15S_720P',
    });
    const masterModel = buildMasterCompositionModel([pkg1, pkg2], updatedPack.projectTitle);

    const lastShotId = pkg1.shots[pkg1.shots.length - 1].shotId;
    const appendedEvent = masterModel.events.find((e) => e.shot.shotId === lastShotId);
    expect(appendedEvent).toBeDefined();
    expect(appendedEvent!.shot.editorialDurationSec).toBe(6);
    expect(appendedEvent!.durationFrames).toBe(144);
    expect(appendedEvent!.inFrame).toBe(24);
    expect(appendedEvent!.outFrame).toBe(168);
    expect(appendedEvent!.dailyTotalFrames).toBe(192);
    expect(masterModel.events.some((e) => e.shot.shotId === 'SC002_SH01')).toBe(true);

    const entries = buildAllEditorialFormatsFileEntries(masterModel, 'TEST_MASTER');
    expect(entries.map((e) => e.filename)).toEqual([
      'TEST_MASTER_Craft_Interchange_24fps.otio',
      'TEST_MASTER_Adobe_Premiere_24fps.xml',
      'TEST_MASTER_Apple_FinalCutPro_24fps.fcpxml',
      'TEST_MASTER_Timeline_24fps.edl',
      'TEST_MASTER_BinMetadata.ale',
    ]);

    const zipBytes = buildFlowIngredientsZip(entries);
    expect(zipBytes[0]).toBe(0x50); // P
    expect(zipBytes[1]).toBe(0x4b); // K
    const zipText = new TextDecoder().decode(zipBytes);
    expect(zipText).toContain('TEST_MASTER_Adobe_Premiere_24fps.xml');
    expect(zipText).toContain('TEST_MASTER_Apple_FinalCutPro_24fps.fcpxml');
    expect(zipText).toContain('TEST_MASTER_Craft_Interchange_24fps.otio');
    expect(zipText).toContain(lastShotId);
  });
});
