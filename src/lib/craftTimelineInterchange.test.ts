// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  buildInterchangeProject,
  framesToSmpteTimecode,
  serializeArtCraftVideoTimelineJson,
  serializeAvidAle,
  serializeAvidFilmCraftLinedScriptTxt,
  serializeCmx3600Edl,
  serializeFcp7Xmeml,
  serializeOtioJson,
  smpteTimecodeToFrames,
} from './craftTimelineInterchange';
import {
  buildSceneCompositionModel,
  exportCompositionToAdobePremiereXml,
  exportCompositionToAppleFcpxml,
  exportCompositionToCraftOtio,
} from './editorialInterchange';
import { compileProjectSceneFlowPackage } from './googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from './projectOnboarder';
import { buildSceneFacingPageHtml } from '../services/sceneFacingPageBuilder';

describe('ArtCraft-First & FilmCraft Timeline Interchange (Pure Picture + Dry Dialogue Track Discipline)', () => {
  it('round-trips exact 24.000 fps SMPTE timecode with zero floating-point drift', () => {
    expect(framesToSmpteTimecode(0, 24, 1)).toBe('01:00:00:00');
    expect(framesToSmpteTimecode(24, 24, 1)).toBe('01:00:01:00');
    expect(framesToSmpteTimecode(96, 24, 1)).toBe('01:00:04:00');
    expect(smpteTimecodeToFrames('01:00:04:00', 24, 1)).toBe(96);
  });

  it('serializes ArtCraft SerializedProject JSON, FilmCraft .otio, Premiere <xmeml>, Avid .ale, CMX 3600 .edl & Facing Page with ONLY picture + dry dialogue stems (zero music/SFX/room-tone tracks)', () => {
    const pack = buildDefaultGoldStandardProjectPack();
    const sc001 = compileProjectSceneFlowPackage(pack, 1, {
      flowMode: 'OMNI_FLASH_15S_720P',
    });

    const interchange = buildInterchangeProject(sc001, {
      projectTitle: pack.projectTitle,
      fps: 24,
      twoShotBridgesByDepartureShotId: pack.twoShotTransitionBridgesByShotId,
    });

    expect(interchange.timebase.fps).toBe(24);
    expect(interchange.clips.length + interchange.report.bridgedTransitionCount).toBe(
      sc001.totalCuts,
    );
    expect(interchange.report.bridgedTransitionCount).toBeGreaterThanOrEqual(2);

    // 1. Primary ArtCraft SerializedProject JSON
    const artCraftRaw = serializeArtCraftVideoTimelineJson(interchange);
    const artCraftDoc = JSON.parse(artCraftRaw) as {
      fps: number;
      tracks: Array<{ kind: string; name: string }>;
    };
    expect(artCraftDoc.fps).toBe(24);
    expect(artCraftDoc.tracks.some((t) => t.kind === 'video')).toBe(true);
    const audioTracks = artCraftDoc.tracks.filter((t) => t.kind === 'audio');
    expect(audioTracks).toHaveLength(1);
    expect(audioTracks[0]?.name).toBe('Dialogue_Dry_Sync');
    expect(artCraftRaw).not.toMatch(/06_SOUND_MUSIC|Music_Score|SFX_Stem|Room_Tone|Ambient_Foley/i);

    // 2. FilmCraft OpenTimelineIO (.otio)
    const otioRaw = serializeOtioJson(interchange);
    const otioDoc = JSON.parse(otioRaw) as {
      OTIO_SCHEMA: string;
      tracks: { children: Array<{ kind: string; name: string }> };
    };
    expect(otioDoc.OTIO_SCHEMA).toContain('Timeline.1');
    const otioAudioTracks = otioDoc.tracks.children.filter((t) => t.kind === 'Audio');
    expect(otioAudioTracks.length).toBeLessThanOrEqual(1);
    if (otioAudioTracks[0]) {
      expect(otioAudioTracks[0].name).toMatch(/Dialogue_Dry/i);
    }
    expect(otioRaw).not.toMatch(/06_SOUND_MUSIC|Music_Bed|SFX_Bed|Room_Tone/i);

    // 3. Premiere FCP7 <xmeml>, Avid .ale, CMX 3600 .edl, Lined Script & Facing Page
    const xmeml = serializeFcp7Xmeml(interchange);
    expect(xmeml).toContain('<xmeml version="4">');
    expect(xmeml).not.toMatch(/06_SOUND_MUSIC|Music_Score|Room_Tone/i);

    const ale = serializeAvidAle(interchange);
    expect(ale).toContain('Heading');
    expect(ale).toContain('FPS\t24');

    const edl = serializeCmx3600Edl(interchange);
    expect(edl).toContain('TITLE:');
    expect(edl).toContain('FCM: NON-DROP FRAME');

    const linedTxt = serializeAvidFilmCraftLinedScriptTxt(pack.scenes[0]!, interchange);
    expect(linedTxt).toContain('SC001');

    const facingHtml = buildSceneFacingPageHtml({
      scenePackage: sc001,
      interchangeProject: interchange,
      projectTitle: pack.projectTitle,
    });
    expect(facingHtml).toContain('SC001');
    expect(facingHtml).toContain('landscape');
    expect(facingHtml).not.toContain('06_SOUND_MUSIC');

    // 4. Scene composition model (Premiere XML, Apple FCPXML 1.10, Craft OTIO)
    const comp = buildSceneCompositionModel(sc001, pack.projectTitle);
    expect(exportCompositionToAdobePremiereXml(comp)).toContain('<timebase>24</timebase>');
    expect(exportCompositionToAppleFcpxml(comp)).toContain('<fcpxml version="1.10">');
    expect(exportCompositionToCraftOtio(comp)).toContain('"OTIO_SCHEMA": "Timeline.1"');
  });
});
