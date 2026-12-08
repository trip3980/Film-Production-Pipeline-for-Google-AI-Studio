// SPDX-License-Identifier: Apache-2.0
import type { SceneEdlDocument } from './coverageReelsPlanner';
import {
  STRICT_4K_15S_24FPS_ONLY,
  type VideoFfprobeMetadata,
  type VideoSpecOverride,
  clampPremiereInOutFrames,
  validateVideoFfprobeSpec,
} from './pipelineRules';

export type PremiereCodecProfile = 'prores_lt' | 'prores' | 'h264';

export interface PremiereTrackMappingSpec {
  V1: string;
  V2: string;
  A1: string;
  A2: string;
  A3: string;
  A4: string;
}

export const LOCKED_PREMIERE_TRACK_MAPPING: PremiereTrackMappingSpec = {
  V1: 'Primary cuts (CORE / Wide Master / Dialogue & Action)',
  V2: 'Cutaways (OPTIONAL_MOTIF / Listener Reactions / Motif Bridges)',
  A1: 'Dialogue (Synced onscreen lip-sync & primary roll audio)',
  A2: 'VO (Offscreen voiceover stems from ../05_AUDIO_STEMS/)',
  A3: 'Room tone / Foley (Continuous scene bed from ../05_AUDIO_STEMS/)',
  A4: 'Music (Scene score stem from ../05_AUDIO_STEMS/)',
};

export interface PremiereProductionMetadata {
  productionName: string;
  sceneProjectFilename: string;
  featureProjectFilename: string;
  usesXmemlOverBinaryPrproj: true;
  driveStreamMode: 'STREAM_FILES_NEVER_MIRROR';
  sceneStartTimecode: string;
  sceneStartFrame: number;
  trackMapping: PremiereTrackMappingSpec;
}

export interface PremierePackageResult {
  sceneNumber: number;
  codec: PremiereCodecProfile;
  xmlFilename: string;
  xmlContent: string;
  edlFilename: string;
  edlContent: string;
  otioFilename: string;
  otioContent: string;
  markersCsvFilename: string;
  markersCsvContent: string;
  verifiedClipCount: number;
  totalTimelineFrames: number;
  totalTimelineSec: number;
  sceneStartFrame: number;
  sceneStartTimecode: string;
  premiereProduction: PremiereProductionMetadata;
}

export interface FeatureAssemblyEntry {
  edlDoc: SceneEdlDocument;
  verifiedClipProbes: Record<string, VideoFfprobeMetadata>;
  videoSpecOverride?: VideoSpecOverride | null;
}

export interface FeatureAssemblyResult {
  xmlFilename: string;
  xmlContent: string;
  codec: PremiereCodecProfile;
  includedSceneNumbers: number[];
  verifiedClipCount: number;
  totalTimelineFrames: number;
  totalTimelineSec: number;
  startTimecode: string;
  premiereProductionName: string;
  featureProjectFilename: string;
}

export function getCodecContainerExtension(codec: PremiereCodecProfile): '.mov' | '.mp4' {
  return codec === 'h264' ? '.mp4' : '.mov';
}

export function getCodecDescription(codec: PremiereCodecProfile): string {
  if (codec === 'prores_lt') return 'Apple ProRes 422 LT 4K UHD (3840x2160)';
  if (codec === 'prores') return 'Apple ProRes 422 HQ 4K UHD (3840x2160)';
  return 'H.264 4K UHD (3840x2160)';
}

export function sceneStartFrameAt24fps(sceneNumber: number): number {
  const safeScene = Math.max(1, Math.round(sceneNumber));
  return safeScene * 86400; // 01:00:00:00 for Scene 1, 02:00:00:00 for Scene 2, ...
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeCsvCell(raw: string): string {
  const s = String(raw ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function framesToSmpte24(totalFrames: number): string {
  const safe = Math.max(0, Math.round(totalFrames));
  const ff = safe % 24;
  const totalSec = Math.floor(safe / 24);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60) % 60;
  const hh = Math.floor(totalSec / 3600);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(hh)}:${pad2(mm)}:${pad2(ss)}:${pad2(ff)}`;
}

function resolveAndValidateClipProbe(
  clipId: string,
  verifiedClipProbes: Record<string, VideoFfprobeMetadata>,
  videoSpecOverride?: VideoSpecOverride | null,
): VideoFfprobeMetadata {
  const probe = verifiedClipProbes[clipId];
  if (!probe) {
    throw new Error(
      `Premiere export blocked: missing verified ffprobe deliverable metadata for clip '${clipId}'. Run 4K/15s/24fps FFprobe gate first.`,
    );
  }
  const gate = validateVideoFfprobeSpec(probe, {
    strict4k15s24fpsOnly: STRICT_4K_15S_24FPS_ONLY,
    videoSpecOverride,
  });
  if (!gate.valid) {
    throw new Error(
      `Premiere export blocked for clip '${clipId}' (${gate.status}): ${gate.errors.join(' | ')}`,
    );
  }
  return probe;
}

function rewriteClipFilenameForCodec(rawClipFile: string | undefined, clipId: string, codec: PremiereCodecProfile): string {
  const ext = getCodecContainerExtension(codec);
  const base = rawClipFile ? rawClipFile.split('/').pop() || `${clipId}${ext}` : `${clipId}${ext}`;
  const stem = base.replace(/\.(mp4|mov|mkv|webm)$/i, '');
  return `${stem || clipId}${ext}`;
}

function isCutawayTrackEvent(ev: SceneEdlDocument['events'][number]): boolean {
  return (
    ev.sliceRole === 'listener_reaction' ||
    ev.sliceRole === 'motif_bridge' ||
    ev.cutawayTier === 'OPTIONAL_MOTIF'
  );
}

function buildAudioBedClipItemXml(params: {
  id: string;
  fileId: string;
  name: string;
  pathUrl: string;
  durationFrames: number;
  startFrame: number;
  endFrame: number;
  inFrame: number;
  outFrame: number;
  masterComment: string;
}): string {
  return [
    `          <clipitem id="${escapeXml(params.id)}">`,
    `            <name>${escapeXml(params.name)}</name>`,
    `            <duration>${params.durationFrames}</duration>`,
    `            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
    `            <start>${params.startFrame}</start>`,
    `            <end>${params.endFrame}</end>`,
    `            <in>${params.inFrame}</in>`,
    `            <out>${params.outFrame}</out>`,
    `            <comments><mastercomment1>${escapeXml(params.masterComment)}</mastercomment1></comments>`,
    `            <file id="${escapeXml(params.fileId)}">`,
    `              <name>${escapeXml(params.name)}</name>`,
    `              <pathurl>${escapeXml(params.pathUrl)}</pathurl>`,
    `              <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
    `              <duration>${params.durationFrames}</duration>`,
    `              <media>`,
    `                <audio>`,
    `                  <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>`,
    `                  <channelcount>2</channelcount>`,
    `                </audio>`,
    `              </media>`,
    `            </file>`,
    `            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>`,
    `          </clipitem>`,
  ].join('\n');
}

export function buildPremiereXmemlXml(params: {
  edlDoc: SceneEdlDocument;
  verifiedClipProbes: Record<string, VideoFfprobeMetadata>;
  codec?: PremiereCodecProfile;
  sequenceName?: string;
  clipMediaRootPrefix?: string;
  audioStemRootPrefix?: string;
  videoSpecOverride?: VideoSpecOverride | null;
}): {
  xmlContent: string;
  verifiedClipCount: number;
  totalTimelineFrames: number;
  sceneStartFrame: number;
  sceneStartTimecode: string;
} {
  const codec = params.codec ?? 'prores_lt';
  const scenePad3 = String(params.edlDoc.sceneNumber).padStart(3, '0');
  const sceneStartFrame = sceneStartFrameAt24fps(params.edlDoc.sceneNumber);
  const sceneStartTimecode = framesToSmpte24(sceneStartFrame);
  const codecTag =
    codec === 'prores_lt' ? 'ProRes422LT' : codec === 'prores' ? 'ProRes422HQ' : 'H264';
  const seqName = params.sequenceName ?? `SC${scenePad3}_${codecTag}_24fps`;
  const mediaPrefix = (params.clipMediaRootPrefix ?? '../03_RAW_15S_4K_ROLLS').replace(/\/+$/, '');
  const stemPrefix = (params.audioStemRootPrefix ?? '../05_AUDIO_STEMS').replace(/\/+$/, '');

  const uniqueValidatedClips = new Set<string>();
  const v1PrimaryItems: string[] = [];
  const v2CutawayItems: string[] = [];
  const a1DialogueItems: string[] = [];
  const a2VoItems: string[] = [];
  const sequenceMarkers: string[] = [];

  let timelineFrameCursor = 0;

  params.edlDoc.events.forEach((ev, idx) => {
    const probe = resolveAndValidateClipProbe(
      ev.clipId,
      params.verifiedClipProbes,
      params.videoSpecOverride,
    );
    uniqueValidatedClips.add(ev.clipId);

    const requestedInFrames = Math.round(ev.inSec * 24);
    const requestedOutFrames = Math.round(ev.outSec * 24);
    const clamped = clampPremiereInOutFrames({
      inFrame: requestedInFrames,
      outFrame: requestedOutFrames,
      verifiedNbFrames: probe.nbFrames,
      videoSpecOverride: params.videoSpecOverride,
    });
    const durFrames = Math.max(1, clamped.outFrame - clamped.inFrame);
    const startFrame = timelineFrameCursor;
    const endFrame = timelineFrameCursor + durFrames;
    timelineFrameCursor = endFrame;

    const clipFilename = rewriteClipFilenameForCodec(ev.clipFile, ev.clipId, codec);
    const fileId = `file-${escapeXml(ev.clipId)}-${idx + 1}`;
    const fileUrl = `${mediaPrefix}/${escapeXml(clipFilename)}`;
    const itemName = `${escapeXml(ev.beatId)}_${escapeXml(ev.clipId)}`;
    const isCutaway = isCutawayTrackEvent(ev);

    const fileBlock = [
      `<file id="${fileId}">`,
      `  <name>${escapeXml(clipFilename)}</name>`,
      `  <pathurl>${fileUrl}</pathurl>`,
      `  <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
      `  <duration>${probe.nbFrames}</duration>`,
      `  <media>`,
      `    <video>`,
      `      <samplecharacteristics>`,
      `        <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
      `        <width>${probe.width}</width>`,
      `        <height>${probe.height}</height>`,
      `        <pixelaspectratio>square</pixelaspectratio>`,
      `      </samplecharacteristics>`,
      `    </video>`,
      `    <audio>`,
      `      <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>`,
      `      <channelcount>2</channelcount>`,
      `    </audio>`,
      `  </media>`,
      `</file>`,
    ]
      .map((l) => `            ${l}`)
      .join('\n');

    const vItemXml = [
      `          <clipitem id="vclip-${idx + 1}">`,
      `            <name>${itemName}</name>`,
      `            <duration>${durFrames}</duration>`,
      `            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
      `            <start>${startFrame}</start>`,
      `            <end>${endFrame}</end>`,
      `            <in>${clamped.inFrame}</in>`,
      `            <out>${clamped.outFrame}</out>`,
      `            <anamorphic>FALSE</anamorphic>`,
      `            <pixelaspectratio>square</pixelaspectratio>`,
      `            <comments><mastercomment1>${escapeXml(
        `track=${isCutaway ? 'V2_CUTAWAY' : 'V1_PRIMARY'} | codec=${codec} | mode=${ev.speechMode} | sliceRole=${ev.sliceRole}`,
      )}</mastercomment1></comments>`,
      fileBlock,
      `          </clipitem>`,
    ].join('\n');

    if (isCutaway) {
      v2CutawayItems.push(vItemXml);
    } else {
      v1PrimaryItems.push(vItemXml);
    }

    // A1: Synced Production Dialogue / On-Camera Audio (linked to roll file)
    if (ev.speechMode !== 'offscreen_voiceover') {
      a1DialogueItems.push(
        [
          `          <clipitem id="a1-dlg-${idx + 1}">`,
          `            <name>${itemName}_A1_DIALOGUE</name>`,
          `            <duration>${durFrames}</duration>`,
          `            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
          `            <start>${startFrame}</start>`,
          `            <end>${endFrame}</end>`,
          `            <in>${clamped.inFrame}</in>`,
          `            <out>${clamped.outFrame}</out>`,
          `            <file id="${fileId}" />`,
          `            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>`,
          `          </clipitem>`,
        ].join('\n'),
      );
    }

    // A2: Dedicated Offscreen Voiceover Stem (../05_AUDIO_STEMS/)
    if (ev.speechMode === 'offscreen_voiceover') {
      const speakerSlug = (ev.speakerId || 'narrator').replace(/[^A-Za-z0-9_-]+/g, '_');
      const voStemFilename = `SC${scenePad3}_${speakerSlug}_VO.wav`;
      a2VoItems.push(
        buildAudioBedClipItemXml({
          id: `a2-vo-${idx + 1}`,
          fileId: `file-vo-${scenePad3}-${speakerSlug}-${idx + 1}`,
          name: `${voStemFilename} (${ev.beatId})`,
          pathUrl: `${stemPrefix}/${voStemFilename}`,
          durationFrames: durFrames,
          startFrame,
          endFrame,
          inFrame: 0,
          outFrame: durFrames,
          masterComment: `A2_VO | speaker=${speakerSlug} | beat=${ev.beatId}`,
        }),
      );
    }

    sequenceMarkers.push(
      [
        `      <marker>`,
        `        <name>${escapeXml(`${ev.beatId} (${ev.sliceRole})`)}</name>`,
        `        <comment>${escapeXml(ev.spokenLine || ev.threeStageArc || ev.clipId)}</comment>`,
        `        <in>${startFrame}</in>`,
        `        <out>${endFrame}</out>`,
        `      </marker>`,
      ].join('\n'),
    );
  });

  const sceneDurFrames = Math.max(1, timelineFrameCursor);
  const a3RoomToneItem = buildAudioBedClipItemXml({
    id: `a3-roomtone-sc${scenePad3}`,
    fileId: `file-a3-roomtone-sc${scenePad3}`,
    name: `SC${scenePad3}_room_tone_foley.wav`,
    pathUrl: `${stemPrefix}/SC${scenePad3}_room_tone_foley.wav`,
    durationFrames: sceneDurFrames,
    startFrame: 0,
    endFrame: sceneDurFrames,
    inFrame: 0,
    outFrame: sceneDurFrames,
    masterComment: 'A3_ROOM_TONE_FOLEY',
  });
  const a4MusicItem = buildAudioBedClipItemXml({
    id: `a4-music-sc${scenePad3}`,
    fileId: `file-a4-music-sc${scenePad3}`,
    name: `SC${scenePad3}_score_music.wav`,
    pathUrl: `${stemPrefix}/SC${scenePad3}_score_music.wav`,
    durationFrames: sceneDurFrames,
    startFrame: 0,
    endFrame: sceneDurFrames,
    inFrame: 0,
    outFrame: sceneDurFrames,
    masterComment: 'A4_MUSIC_SCORE',
  });

  const codecDescription = getCodecDescription(codec);

  const xmlContent = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE xmeml>',
    '<xmeml version="4">',
    `  <sequence id="seq-scene-${scenePad3}">`,
    `    <name>${escapeXml(seqName)}</name>`,
    `    <duration>${timelineFrameCursor}</duration>`,
    '    <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>',
    '    <timecode>',
    '      <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>',
    `      <string>${sceneStartTimecode}</string>`,
    `      <frame>${sceneStartFrame}</frame>`,
    '      <displayformat>NDF</displayformat>',
    '    </timecode>',
    '    <media>',
    '      <video>',
    '        <format>',
    '          <samplecharacteristics>',
    '            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>',
    '            <width>3840</width>',
    '            <height>2160</height>',
    '            <anamorphic>FALSE</anamorphic>',
    '            <pixelaspectratio>square</pixelaspectratio>',
    '            <fielddominance>none</fielddominance>',
    `            <codec><name>${escapeXml(codecDescription)}</name></codec>`,
    '          </samplecharacteristics>',
    '        </format>',
    '        <!-- V1: Primary Cuts -->',
    '        <track>',
    ...v1PrimaryItems,
    '        </track>',
    '        <!-- V2: Cutaways & Listener Reactions -->',
    '        <track>',
    ...v2CutawayItems,
    '        </track>',
    '      </video>',
    '      <audio>',
    '        <format>',
    '          <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>',
    '        </format>',
    '        <!-- A1: Dialogue -->',
    '        <track>',
    ...a1DialogueItems,
    '        </track>',
    '        <!-- A2: Voiceover (VO) -->',
    '        <track>',
    ...a2VoItems,
    '        </track>',
    '        <!-- A3: Room Tone / Foley -->',
    '        <track>',
    a3RoomToneItem,
    '        </track>',
    '        <!-- A4: Music -->',
    '        <track>',
    a4MusicItem,
    '        </track>',
    '      </audio>',
    '    </media>',
    ...sequenceMarkers,
    '  </sequence>',
    '</xmeml>',
    '',
  ].join('\n');

  return {
    xmlContent,
    verifiedClipCount: uniqueValidatedClips.size,
    totalTimelineFrames: timelineFrameCursor,
    sceneStartFrame,
    sceneStartTimecode,
  };
}

export function buildFeatureAssemblyXmemlXml(params: {
  scenes: FeatureAssemblyEntry[];
  codec?: PremiereCodecProfile;
  sequenceName?: string;
}): FeatureAssemblyResult {
  if (params.scenes.length === 0) {
    throw new Error('Feature assembly export blocked: at least one verified scene is required.');
  }
  const codec = params.codec ?? 'prores_lt';
  const sortedScenes = [...params.scenes].sort(
    (a, b) => a.edlDoc.sceneNumber - b.edlDoc.sceneNumber,
  );
  const seqName = params.sequenceName ?? 'The_Me_Inside_of_Me_FEATURE_ASSEMBLY_24fps';
  const startFrameOffset = sceneStartFrameAt24fps(1); // 01:00:00:00
  const startTimecode = framesToSmpte24(startFrameOffset);

  const uniqueValidatedClips = new Set<string>();
  const v1PrimaryItems: string[] = [];
  const v2CutawayItems: string[] = [];
  const a1DialogueItems: string[] = [];
  const a2VoItems: string[] = [];
  const a3RoomToneItems: string[] = [];
  const a4MusicItems: string[] = [];
  const sequenceMarkers: string[] = [];

  let cursor = 0;
  let globalEditSeq = 0;

  for (const entry of sortedScenes) {
    const sNum = entry.edlDoc.sceneNumber;
    const sPad3 = String(sNum).padStart(3, '0');
    const sceneInFrame = cursor;
    const mediaPrefix = `../SC_${sPad3}/03_RAW_15S_4K_ROLLS`;
    const stemPrefix = `../SC_${sPad3}/05_AUDIO_STEMS`;

    for (const ev of entry.edlDoc.events) {
      globalEditSeq += 1;
      const probe = resolveAndValidateClipProbe(
        ev.clipId,
        entry.verifiedClipProbes,
        entry.videoSpecOverride,
      );
      uniqueValidatedClips.add(`SC${sPad3}:${ev.clipId}`);

      const clamped = clampPremiereInOutFrames({
        inFrame: Math.round(ev.inSec * 24),
        outFrame: Math.round(ev.outSec * 24),
        verifiedNbFrames: probe.nbFrames,
        videoSpecOverride: entry.videoSpecOverride,
      });
      const durFrames = Math.max(1, clamped.outFrame - clamped.inFrame);
      const startFrame = cursor;
      const endFrame = cursor + durFrames;
      cursor = endFrame;

      const clipFilename = rewriteClipFilenameForCodec(ev.clipFile, ev.clipId, codec);
      const fileId = `file-sc${sPad3}-${escapeXml(ev.clipId)}-${globalEditSeq}`;
      const fileUrl = `${mediaPrefix}/${escapeXml(clipFilename)}`;
      const itemName = `SC${sPad3}_${escapeXml(ev.beatId)}_${escapeXml(ev.clipId)}`;
      const isCutaway = isCutawayTrackEvent(ev);

      const fileBlock = [
        `<file id="${fileId}">`,
        `  <name>${escapeXml(clipFilename)}</name>`,
        `  <pathurl>${fileUrl}</pathurl>`,
        `  <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
        `  <duration>${probe.nbFrames}</duration>`,
        `  <media>`,
        `    <video>`,
        `      <samplecharacteristics>`,
        `        <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
        `        <width>${probe.width}</width>`,
        `        <height>${probe.height}</height>`,
        `        <pixelaspectratio>square</pixelaspectratio>`,
        `      </samplecharacteristics>`,
        `    </video>`,
        `    <audio>`,
        `      <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>`,
        `      <channelcount>2</channelcount>`,
        `    </audio>`,
        `  </media>`,
        `</file>`,
      ]
        .map((l) => `            ${l}`)
        .join('\n');

      const vItemXml = [
        `          <clipitem id="vclip-${globalEditSeq}">`,
        `            <name>${itemName}</name>`,
        `            <duration>${durFrames}</duration>`,
        `            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
        `            <start>${startFrame}</start>`,
        `            <end>${endFrame}</end>`,
        `            <in>${clamped.inFrame}</in>`,
        `            <out>${clamped.outFrame}</out>`,
        `            <anamorphic>FALSE</anamorphic>`,
        `            <pixelaspectratio>square</pixelaspectratio>`,
        `            <comments><mastercomment1>${escapeXml(
          `SC${sPad3} | track=${isCutaway ? 'V2_CUTAWAY' : 'V1_PRIMARY'} | codec=${codec} | sliceRole=${ev.sliceRole}`,
        )}</mastercomment1></comments>`,
        fileBlock,
        `          </clipitem>`,
      ].join('\n');

      if (isCutaway) {
        v2CutawayItems.push(vItemXml);
      } else {
        v1PrimaryItems.push(vItemXml);
      }

      if (ev.speechMode !== 'offscreen_voiceover') {
        a1DialogueItems.push(
          [
            `          <clipitem id="a1-dlg-${globalEditSeq}">`,
            `            <name>${itemName}_A1</name>`,
            `            <duration>${durFrames}</duration>`,
            `            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`,
            `            <start>${startFrame}</start>`,
            `            <end>${endFrame}</end>`,
            `            <in>${clamped.inFrame}</in>`,
            `            <out>${clamped.outFrame}</out>`,
            `            <file id="${fileId}" />`,
            `            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>`,
            `          </clipitem>`,
          ].join('\n'),
        );
      } else {
        const speakerSlug = (ev.speakerId || 'narrator').replace(/[^A-Za-z0-9_-]+/g, '_');
        const voStemFilename = `SC${sPad3}_${speakerSlug}_VO.wav`;
        a2VoItems.push(
          buildAudioBedClipItemXml({
            id: `a2-vo-${globalEditSeq}`,
            fileId: `file-vo-sc${sPad3}-${globalEditSeq}`,
            name: `${voStemFilename} (${ev.beatId})`,
            pathUrl: `${stemPrefix}/${voStemFilename}`,
            durationFrames: durFrames,
            startFrame,
            endFrame,
            inFrame: 0,
            outFrame: durFrames,
            masterComment: `SC${sPad3} A2_VO | speaker=${speakerSlug}`,
          }),
        );
      }
    }

    const sceneOutFrame = cursor;
    const sceneDurFrames = Math.max(1, sceneOutFrame - sceneInFrame);
    a3RoomToneItems.push(
      buildAudioBedClipItemXml({
        id: `a3-roomtone-sc${sPad3}`,
        fileId: `file-a3-roomtone-sc${sPad3}`,
        name: `SC${sPad3}_room_tone_foley.wav`,
        pathUrl: `${stemPrefix}/SC${sPad3}_room_tone_foley.wav`,
        durationFrames: sceneDurFrames,
        startFrame: sceneInFrame,
        endFrame: sceneOutFrame,
        inFrame: 0,
        outFrame: sceneDurFrames,
        masterComment: `SC${sPad3} A3_ROOM_TONE_FOLEY`,
      }),
    );
    a4MusicItems.push(
      buildAudioBedClipItemXml({
        id: `a4-music-sc${sPad3}`,
        fileId: `file-a4-music-sc${sPad3}`,
        name: `SC${sPad3}_score_music.wav`,
        pathUrl: `${stemPrefix}/SC${sPad3}_score_music.wav`,
        durationFrames: sceneDurFrames,
        startFrame: sceneInFrame,
        endFrame: sceneOutFrame,
        inFrame: 0,
        outFrame: sceneDurFrames,
        masterComment: `SC${sPad3} A4_MUSIC_SCORE`,
      }),
    );

    sequenceMarkers.push(
      [
        `      <marker>`,
        `        <name>${escapeXml(`SC${sPad3}: ${entry.edlDoc.title}`)}</name>`,
        `        <comment>${escapeXml(`${entry.edlDoc.slugline} | Source TC ${framesToSmpte24(sceneStartFrameAt24fps(sNum))}`)}</comment>`,
        `        <in>${sceneInFrame}</in>`,
        `        <out>${sceneOutFrame}</out>`,
        `      </marker>`,
      ].join('\n'),
    );
  }

  const codecDescription = getCodecDescription(codec);
  const xmlContent = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE xmeml>',
    '<xmeml version="4">',
    '  <sequence id="seq-feature-assembly">',
    `    <name>${escapeXml(seqName)}</name>`,
    `    <duration>${cursor}</duration>`,
    '    <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>',
    '    <timecode>',
    '      <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>',
    `      <string>${startTimecode}</string>`,
    `      <frame>${startFrameOffset}</frame>`,
    '      <displayformat>NDF</displayformat>',
    '    </timecode>',
    '    <media>',
    '      <video>',
    '        <format>',
    '          <samplecharacteristics>',
    '            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>',
    '            <width>3840</width>',
    '            <height>2160</height>',
    '            <anamorphic>FALSE</anamorphic>',
    '            <pixelaspectratio>square</pixelaspectratio>',
    '            <fielddominance>none</fielddominance>',
    `            <codec><name>${escapeXml(codecDescription)}</name></codec>`,
    '          </samplecharacteristics>',
    '        </format>',
    '        <!-- V1: Primary Cuts -->',
    '        <track>',
    ...v1PrimaryItems,
    '        </track>',
    '        <!-- V2: Cutaways & Listener Reactions -->',
    '        <track>',
    ...v2CutawayItems,
    '        </track>',
    '      </video>',
    '      <audio>',
    '        <format>',
    '          <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>',
    '        </format>',
    '        <!-- A1: Dialogue -->',
    '        <track>',
    ...a1DialogueItems,
    '        </track>',
    '        <!-- A2: Voiceover (VO) -->',
    '        <track>',
    ...a2VoItems,
    '        </track>',
    '        <!-- A3: Room Tone / Foley -->',
    '        <track>',
    ...a3RoomToneItems,
    '        </track>',
    '        <!-- A4: Music -->',
    '        <track>',
    ...a4MusicItems,
    '        </track>',
    '      </audio>',
    '    </media>',
    ...sequenceMarkers,
    '  </sequence>',
    '</xmeml>',
    '',
  ].join('\n');

  return {
    xmlFilename: 'FEATURE_ASSEMBLY_24fps.xml',
    xmlContent,
    codec,
    includedSceneNumbers: sortedScenes.map((s) => s.edlDoc.sceneNumber),
    verifiedClipCount: uniqueValidatedClips.size,
    totalTimelineFrames: cursor,
    totalTimelineSec: Number((cursor / 24).toFixed(3)),
    startTimecode,
    premiereProductionName: 'The_Me_Inside_of_Me_Production',
    featureProjectFilename: '00_FEATURE_ASSEMBLY.prproj',
  };
}

export function buildCmx3600EdlText(
  edlDoc: SceneEdlDocument,
  codec: PremiereCodecProfile = 'prores_lt',
): string {
  const scenePad3 = String(edlDoc.sceneNumber).padStart(3, '0');
  const startOffsetFrames = sceneStartFrameAt24fps(edlDoc.sceneNumber);
  const lines: string[] = [
    `TITLE: FLORES_SCENE_${scenePad3}_4K24`,
    'FCM: NON-DROP FRAME',
    '',
  ];
  let recCursorFrames = startOffsetFrames;

  edlDoc.events.forEach((ev, idx) => {
    const srcInF = Math.round(ev.inSec * 24);
    const srcOutF = Math.round(ev.outSec * 24);
    const durF = Math.max(1, srcOutF - srcInF);
    const recInF = recCursorFrames;
    const recOutF = recCursorFrames + durF;
    recCursorFrames = recOutF;

    const editNum = String(idx + 1).padStart(3, '0');
    const reelName = ev.clipId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).padEnd(8, ' ');
    const clipFileLabel = rewriteClipFilenameForCodec(ev.clipFile, ev.clipId, codec);
    lines.push(
      `${editNum}  ${reelName} V     C        ${framesToSmpte24(srcInF)} ${framesToSmpte24(srcOutF)} ${framesToSmpte24(recInF)} ${framesToSmpte24(recOutF)}`,
    );
    lines.push(`* FROM CLIP NAME: ${clipFileLabel}`);
    lines.push(`* COMMENT: BEAT=${ev.beatId} ROLE=${ev.sliceRole} MODE=${ev.speechMode}`);
  });

  lines.push('');
  return lines.join('\n');
}

export function buildOtioTimelineJson(params: {
  edlDoc: SceneEdlDocument;
  verifiedClipProbes: Record<string, VideoFfprobeMetadata>;
  codec?: PremiereCodecProfile;
  videoSpecOverride?: VideoSpecOverride | null;
}): string {
  const codec = params.codec ?? 'prores_lt';
  const scenePad3 = String(params.edlDoc.sceneNumber).padStart(3, '0');
  const startFrame = sceneStartFrameAt24fps(params.edlDoc.sceneNumber);
  const v1Children: unknown[] = [];
  const v2Children: unknown[] = [];
  const a1Children: unknown[] = [];
  const a2Children: unknown[] = [];

  for (const ev of params.edlDoc.events) {
    const probe = resolveAndValidateClipProbe(
      ev.clipId,
      params.verifiedClipProbes,
      params.videoSpecOverride,
    );
    const clamped = clampPremiereInOutFrames({
      inFrame: Math.round(ev.inSec * 24),
      outFrame: Math.round(ev.outSec * 24),
      verifiedNbFrames: probe.nbFrames,
      videoSpecOverride: params.videoSpecOverride,
    });
    const durF = Math.max(1, clamped.outFrame - clamped.inFrame);
    const clipFilename = rewriteClipFilenameForCodec(ev.clipFile, ev.clipId, codec);
    const clipPayload = {
      OTIO_SCHEMA: 'Clip.2',
      name: `${ev.beatId}_${ev.clipId}`,
      source_range: {
        OTIO_SCHEMA: 'TimeRange.1',
        start_time: { OTIO_SCHEMA: 'RationalTime.1', value: clamped.inFrame, rate: 24 },
        duration: { OTIO_SCHEMA: 'RationalTime.1', value: durF, rate: 24 },
      },
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        target_url: `../03_RAW_15S_4K_ROLLS/${clipFilename}`,
        available_range: {
          OTIO_SCHEMA: 'TimeRange.1',
          start_time: { OTIO_SCHEMA: 'RationalTime.1', value: 0, rate: 24 },
          duration: { OTIO_SCHEMA: 'RationalTime.1', value: probe.nbFrames, rate: 24 },
        },
      },
      metadata: {
        beatId: ev.beatId,
        sliceRole: ev.sliceRole,
        speechMode: ev.speechMode,
        width: probe.width,
        height: probe.height,
        codec,
      },
    };
    if (isCutawayTrackEvent(ev)) {
      v2Children.push(clipPayload);
    } else {
      v1Children.push(clipPayload);
    }
    if (ev.speechMode === 'offscreen_voiceover') {
      a2Children.push({ ...clipPayload, name: `${ev.beatId}_${ev.clipId}_A2_VO` });
    } else {
      a1Children.push({ ...clipPayload, name: `${ev.beatId}_${ev.clipId}_A1_DLG` });
    }
  }

  const doc = {
    OTIO_SCHEMA: 'Timeline.1',
    name: `SC${scenePad3}_Premiere_Timeline_24fps`,
    global_start_time: { OTIO_SCHEMA: 'RationalTime.1', value: startFrame, rate: 24 },
    tracks: {
      OTIO_SCHEMA: 'Stack.1',
      name: 'tracks',
      children: [
        { OTIO_SCHEMA: 'Track.1', name: 'V1', kind: 'Video', children: v1Children },
        { OTIO_SCHEMA: 'Track.1', name: 'V2', kind: 'Video', children: v2Children },
        { OTIO_SCHEMA: 'Track.1', name: 'A1', kind: 'Audio', children: a1Children },
        { OTIO_SCHEMA: 'Track.1', name: 'A2', kind: 'Audio', children: a2Children },
      ],
    },
  };
  return `${JSON.stringify(doc, null, 2)}\n`;
}

export function buildPremiereMarkersCsv(edlDoc: SceneEdlDocument): string {
  const rows = ['Marker Name,Description,In,Out,Duration,Marker Type'];
  let cursorFrames = sceneStartFrameAt24fps(edlDoc.sceneNumber);
  for (const ev of edlDoc.events) {
    const durFrames = Math.max(1, Math.round((ev.outSec - ev.inSec) * 24));
    const inTc = framesToSmpte24(cursorFrames);
    const outTc = framesToSmpte24(cursorFrames + durFrames);
    const durTc = framesToSmpte24(durFrames);
    cursorFrames += durFrames;

    const desc = ev.spokenLine || ev.threeStageArc || `${ev.sliceRole} (${ev.clipId})`;
    rows.push(
      [
        escapeCsvCell(`${ev.beatId} · ${ev.sliceRole}`),
        escapeCsvCell(desc),
        escapeCsvCell(inTc),
        escapeCsvCell(outTc),
        escapeCsvCell(durTc),
        escapeCsvCell(ev.speechMode === 'onscreen_lip_sync' ? 'Green' : 'Comment'),
      ].join(','),
    );
  }
  return `${rows.join('\n')}\n`;
}

export function compilePremierePackage(params: {
  edlDoc: SceneEdlDocument;
  verifiedClipProbes: Record<string, VideoFfprobeMetadata>;
  codec?: PremiereCodecProfile;
  clipMediaRootPrefix?: string;
  audioStemRootPrefix?: string;
  videoSpecOverride?: VideoSpecOverride | null;
}): PremierePackageResult {
  const codec = params.codec ?? 'prores_lt';
  const scenePad3 = String(params.edlDoc.sceneNumber).padStart(3, '0');
  const xmeml = buildPremiereXmemlXml({
    edlDoc: params.edlDoc,
    verifiedClipProbes: params.verifiedClipProbes,
    codec,
    clipMediaRootPrefix: params.clipMediaRootPrefix,
    audioStemRootPrefix: params.audioStemRootPrefix,
    videoSpecOverride: params.videoSpecOverride,
  });
  const edlContent = buildCmx3600EdlText(params.edlDoc, codec);
  const otioContent = buildOtioTimelineJson({
    edlDoc: params.edlDoc,
    verifiedClipProbes: params.verifiedClipProbes,
    codec,
    videoSpecOverride: params.videoSpecOverride,
  });
  const markersCsvContent = buildPremiereMarkersCsv(params.edlDoc);

  return {
    sceneNumber: params.edlDoc.sceneNumber,
    codec,
    xmlFilename: `SC${scenePad3}_Premiere_Timeline_24fps.xml`,
    xmlContent: xmeml.xmlContent,
    edlFilename: `SC${scenePad3}_CMX3600.edl`,
    edlContent,
    otioFilename: `SC${scenePad3}_Premiere.otio`,
    otioContent,
    markersCsvFilename: `SC${scenePad3}_Premiere_Markers.csv`,
    markersCsvContent,
    verifiedClipCount: xmeml.verifiedClipCount,
    totalTimelineFrames: xmeml.totalTimelineFrames,
    totalTimelineSec: Number((xmeml.totalTimelineFrames / 24).toFixed(3)),
    sceneStartFrame: xmeml.sceneStartFrame,
    sceneStartTimecode: xmeml.sceneStartTimecode,
    premiereProduction: {
      productionName: 'The_Me_Inside_of_Me_Production',
      sceneProjectFilename: `SC${scenePad3}.prproj`,
      featureProjectFilename: '00_FEATURE_ASSEMBLY.prproj',
      usesXmemlOverBinaryPrproj: true,
      driveStreamMode: 'STREAM_FILES_NEVER_MIRROR',
      sceneStartTimecode: xmeml.sceneStartTimecode,
      sceneStartFrame: xmeml.sceneStartFrame,
      trackMapping: LOCKED_PREMIERE_TRACK_MAPPING,
    },
  };
}
