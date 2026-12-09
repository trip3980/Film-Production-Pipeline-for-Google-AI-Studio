// SPDX-License-Identifier: Apache-2.0
/**
 * Unified Rational-Time Editorial Interchange Engine
 * Modeled on `storytold/craft-libs` (`craft-timeline` + `craft-aaf`) at exact 24/1 fps:
 *
 * Exports from one canonical integer-frame composition model (`EditorialCompositionModel`):
 * 1. Adobe Premiere Pro & Creative Cloud: Final Cut Pro 7 `xmeml` v4 (`.xml`), CMX 3600 EDL (`.edl`), Avid ALE (`.ale`)
 * 2. Apple Final Cut Pro / Motion / Logic Pro: Apple `FCPXML` v1.10 (`.fcpxml`) with Roles
 * 3. ArtCraft / FilmCraft / EffectCraft & Universal: OpenTimelineIO `Timeline.1` (`.otio`)
 */

import type { CompiledFlowShot, CompiledSceneFlowPackage } from './googleFlowCompiler';
import { SpeechMode } from './pipelineRules';

export type EditorialNleSuiteId = 'adobe_premiere' | 'apple_fcpxml' | 'craft_otio';

export const EDITORIAL_NLE_SUITES: ReadonlyArray<{
  id: EditorialNleSuiteId;
  label: string;
  shortLabel: string;
  extension: '.xml' | '.fcpxml' | '.otio';
}> = [
  {
    id: 'adobe_premiere',
    label: 'Adobe Premiere Pro / CC (XMEML v4 + EDL + ALE)',
    shortLabel: 'Adobe Premiere',
    extension: '.xml',
  },
  {
    id: 'apple_fcpxml',
    label: 'Apple Final Cut Pro / Logic Pro (FCPXML v1.10)',
    shortLabel: 'Apple Final Cut Pro',
    extension: '.fcpxml',
  },
  {
    id: 'craft_otio',
    label: 'ArtCraft / FilmCraft / Universal (OpenTimelineIO)',
    shortLabel: 'ArtCraft / OTIO',
    extension: '.otio',
  },
];

export interface RationalTime24 {
  value: number;
  rate: 24;
}

export type EditorialAudioLane = 1 | 2 | 3;

export type AppleAudioRole =
  | 'dialogue'
  | 'dialogue.vo'
  | 'effects.roomtone'
  | 'music';

export interface EditorialCompositionEvent {
  index: number;
  shot: CompiledFlowShot;
  startFrame: number;
  endFrame: number;
  durationFrames: number;
  inFrame: number;
  outFrame: number;
  dailyTotalFrames: number;
  relativeMediaUrl: string;
  fileId: string;
  videoClipItemId: string;
  audioClipItemId: string;
  videoTrack: 'V1' | 'V2';
  audioTrackIndex: EditorialAudioLane;
  appleAudioRole: AppleAudioRole;
  voiceoverCueLabel: string | null;
}

export interface EditorialCompositionModel {
  sequenceId: string;
  sequenceName: string;
  projectTitle: string;
  sceneLabel: string;
  timebaseFps: 24;
  ntsc: false;
  canvasWidth: 3840;
  canvasHeight: 2160;
  sourceWidth: 1280;
  sourceHeight: 720;
  timelineStartTimecode: string;
  timelineStartFrame24: number;
  totalTimelineFrames: number;
  events: EditorialCompositionEvent[];
}

export function escapeXmlSafe(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const xmlSafeChars = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return xmlSafeChars
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Formats an exact non-drop 24fps scene start timecode:
 * Scene 1 -> `01:00:00:00` (frame 86400), Scene 135 -> `135:00:00:00` (frame 11664000).
 */
export function formatSceneStartTimecode24Exact(sceneNumber: number): {
  timecodeString: string;
  startFrame24: number;
} {
  const hrs = Math.max(1, Math.floor(sceneNumber));
  const hh = hrs < 100 ? String(hrs).padStart(2, '0') : String(hrs);
  return {
    timecodeString: `${hh}:00:00:00`,
    startFrame24: hrs * 3600 * 24,
  };
}

/**
 * Converts an integer 24fps frame count to exact non-drop `HH:MM:SS:FF` SMPTE timecode.
 */
export function frames24ToSmpteTimecode(totalFrames: number): string {
  const safeFrames = Math.max(0, Math.round(totalFrames));
  const ff = safeFrames % 24;
  const totalSeconds = Math.floor(safeFrames / 24);
  const ss = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mm = totalMinutes % 60;
  const hh = Math.floor(totalMinutes / 60);
  const hhStr = hh < 100 ? String(hh).padStart(2, '0') : String(hh);
  return `${hhStr}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}

/**
 * Converts an integer 24fps frame count into an Apple FCPXML rational time aligned to
 * `frameDuration="100/2400s"` (zero floating-point rounding).
 */
export function formatFcpxmlRationalTime24(frames: number): string {
  const safeFrames = Math.max(0, Math.round(frames));
  if (safeFrames === 0) return '0s';
  return `${safeFrames * 100}/2400s`;
}

function buildRateXml(): string {
  return `<rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`;
}

export function buildEditorialCompositionModel(params: {
  sequenceId: string;
  sequenceName: string;
  projectTitle: string;
  sceneLabel: string;
  timelineStartSceneNumber: number;
  shots: CompiledFlowShot[];
}): EditorialCompositionModel {
  const tc = formatSceneStartTimecode24Exact(params.timelineStartSceneNumber);
  let cursorFrame = 0;

  const events: EditorialCompositionEvent[] = params.shots.map((shot, idx) => {
    const durationFrames = Math.max(1, Math.round(shot.editorialFrames24));
    const startFrame = cursorFrame;
    const endFrame = startFrame + durationFrames;
    cursorFrame = endFrame;

    const audioTrackIndex: EditorialAudioLane =
      shot.speechMode === SpeechMode.ONSCREEN_LIP_SYNC
        ? 1
        : shot.speechMode === SpeechMode.OFFSCREEN_VOICEOVER
          ? 2
          : 3;

    const appleAudioRole: AppleAudioRole =
      audioTrackIndex === 1
        ? 'dialogue'
        : audioTrackIndex === 2
          ? 'dialogue.vo'
          : 'effects.roomtone';

    const hasVo = Boolean(shot.closedMouthOnVoiceover && shot.voiceoverEditorialLine);
    const voSpeakerLabel = `${shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.)`;
    const voiceoverCueLabel = hasVo ? `${voSpeakerLabel}: ${shot.voiceoverEditorialLine}` : null;

    return {
      index: idx,
      shot,
      startFrame,
      endFrame,
      durationFrames,
      inFrame: shot.inFrame24,
      outFrame: shot.outFrame24,
      dailyTotalFrames: shot.dailyTotalFrames24,
      relativeMediaUrl: `./${shot.dailyFilename}`,
      fileId: `file-${shot.shotId.toLowerCase()}-${idx + 1}`,
      videoClipItemId: `vclip-${shot.shotId.toLowerCase()}-${idx + 1}`,
      audioClipItemId: `aclip-${shot.shotId.toLowerCase()}-${idx + 1}`,
      videoTrack: shot.trackRole === 'V2_CUTAWAY' ? 'V2' : 'V1',
      audioTrackIndex,
      appleAudioRole,
      voiceoverCueLabel,
    };
  });

  const totalTimelineFrames = Math.max(24, cursorFrame);

  return {
    sequenceId: params.sequenceId,
    sequenceName: params.sequenceName,
    projectTitle: params.projectTitle,
    sceneLabel: params.sceneLabel,
    timebaseFps: 24,
    ntsc: false,
    canvasWidth: 3840,
    canvasHeight: 2160,
    sourceWidth: 1280,
    sourceHeight: 720,
    timelineStartTimecode: tc.timecodeString,
    timelineStartFrame24: tc.startFrame24,
    totalTimelineFrames,
    events,
  };
}

export function buildSceneCompositionModel(
  pkg: CompiledSceneFlowPackage,
  projectTitle = 'Google Flow Feature Film',
): EditorialCompositionModel {
  return buildEditorialCompositionModel({
    sequenceId: `${pkg.sceneCode}_Premiere_Dailies_24fps`,
    sequenceName: `${pkg.sceneCode} — ${pkg.title} (24fps Flow Dailies -> 4K ProRes 422 LT Master)`,
    projectTitle,
    sceneLabel: pkg.sceneCode,
    timelineStartSceneNumber: pkg.sceneNumber,
    shots: pkg.shots,
  });
}

export function buildMasterCompositionModel(
  packages: CompiledSceneFlowPackage[],
  projectTitle = 'The Me Inside of Me',
): EditorialCompositionModel {
  const ordered = [...packages].sort((a, b) => a.sceneNumber - b.sceneNumber);
  const allShots = ordered.flatMap((p) => p.shots);
  return buildEditorialCompositionModel({
    sequenceId: 'ALL_SCENES_Master_Assembly_24fps',
    sequenceName: `${projectTitle} — Full ${ordered.length}-Scene Theatrical Assembly (24fps Flow Dailies -> 4K Apple ProRes 422 LT)`,
    projectTitle,
    sceneLabel: `ALL_${ordered.length}_SCENES`,
    timelineStartSceneNumber: 1,
    shots: allShots,
  });
}

// ============================================================================
// 1. Adobe Premiere Pro & Creative Cloud — FCP7 `xmeml` v4
// ============================================================================

function renderXmemlVideoClipItem(
  ev: EditorialCompositionEvent,
  definedFileIds: Set<string>,
): string {
  const { shot } = ev;
  const firstFileDef = !definedFileIds.has(ev.fileId);
  if (firstFileDef) {
    definedFileIds.add(ev.fileId);
  }

  const fileBlock = firstFileDef
    ? `<file id="${escapeXmlSafe(ev.fileId)}">
              <name>${escapeXmlSafe(shot.dailyFilename)}</name>
              <pathurl>${escapeXmlSafe(ev.relativeMediaUrl)}</pathurl>
              ${buildRateXml()}
              <duration>${ev.dailyTotalFrames}</duration>
              <timecode>
                ${buildRateXml()}
                <string>00:00:00:00</string>
                <frame>0</frame>
                <displayformat>NDF</displayformat>
              </timecode>
              <media>
                <video>
                  <duration>${ev.dailyTotalFrames}</duration>
                  <samplecharacteristics>
                    ${buildRateXml()}
                    <width>1280</width>
                    <height>720</height>
                    <anamorphic>FALSE</anamorphic>
                    <pixelaspectratio>square</pixelaspectratio>
                    <fielddominance>none</fielddominance>
                  </samplecharacteristics>
                </video>
                <audio>
                  <samplecharacteristics>
                    <depth>16</depth>
                    <samplerate>48000</samplerate>
                  </samplecharacteristics>
                  <channelcount>2</channelcount>
                </audio>
              </media>
            </file>`
    : `<file id="${escapeXmlSafe(ev.fileId)}"/>`;

  const handlesComment = `[${shot.shotPurpose}] ${shot.allHandles.join(' ')} | ${shot.lensMm} ${shot.shotScaleLabel} | Handles: -${shot.handleHeadFrames24}f / +${shot.handleTailFrames24}f (720p Flow Daily -> AME 4K Apple ProRes 422 LT Online)`;
  const voSpeakerLabel = `${shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.)`;
  const hasVoPlaceholder = Boolean(ev.voiceoverCueLabel);
  const voMasterCommentXml = hasVoPlaceholder
    ? `\n              <mastercomment2>${escapeXmlSafe(`PREMIERE A2 VOICEOVER PLACEHOLDER (Flow mouth closed): ${ev.voiceoverCueLabel}`)}</mastercomment2>`
    : '';
  const voMarkerXml = hasVoPlaceholder
    ? `\n            <marker>
              <name>${escapeXmlSafe(`${voSpeakerLabel} [Premiere A2]`)}</name>
              <comment>${escapeXmlSafe(shot.voiceoverEditorialLine!)}</comment>
              <in>${ev.inFrame}</in>
              <out>${ev.outFrame}</out>
            </marker>`
    : '';

  return `          <clipitem id="${escapeXmlSafe(ev.videoClipItemId)}">
            <name>${escapeXmlSafe(`${shot.shotId} — ${shot.title}`)}</name>
            <enabled>TRUE</enabled>
            <duration>${ev.dailyTotalFrames}</duration>
            ${buildRateXml()}
            <start>${ev.startFrame}</start>
            <end>${ev.endFrame}</end>
            <in>${ev.inFrame}</in>
            <out>${ev.outFrame}</out>
            <anamorphic>FALSE</anamorphic>
            <pixelaspectratio>square</pixelaspectratio>
            <fielddominance>none</fielddominance>
            ${fileBlock}
            <comments>
              <mastercomment1>${escapeXmlSafe(handlesComment)}</mastercomment1>${voMasterCommentXml}
            </comments>${voMarkerXml}
          </clipitem>`;
}

function renderXmemlAudioClipItem(
  ev: EditorialCompositionEvent,
  definedFileIds: Set<string>,
): string {
  const { shot } = ev;
  const hasFile = definedFileIds.has(ev.fileId);
  const fileRef = hasFile
    ? `<file id="${escapeXmlSafe(ev.fileId)}"/>`
    : `<file id="${escapeXmlSafe(ev.fileId)}">
              <name>${escapeXmlSafe(shot.dailyFilename)}</name>
              <pathurl>${escapeXmlSafe(ev.relativeMediaUrl)}</pathurl>
              ${buildRateXml()}
              <duration>${ev.dailyTotalFrames}</duration>
            </file>`;
  definedFileIds.add(ev.fileId);

  const voSpeakerLabel = `${shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.)`;
  const hasVoPlaceholder = Boolean(ev.audioTrackIndex === 2 && ev.voiceoverCueLabel);
  const clipDisplayName = hasVoPlaceholder
    ? `${shot.shotId}_A2_VO — ${voSpeakerLabel}`
    : `${shot.shotId}_AUDIO`;
  const a2CommentsAndMarkerXml = hasVoPlaceholder
    ? `\n            <comments>
              <mastercomment2>${escapeXmlSafe(`RECORD / PLACE ON PREMIERE A2 (Flow V1 mouth closed): ${ev.voiceoverCueLabel}`)}</mastercomment2>
            </comments>
            <marker>
              <name>${escapeXmlSafe(`${voSpeakerLabel} [A2 Voiceover]`)}</name>
              <comment>${escapeXmlSafe(shot.voiceoverEditorialLine!)}</comment>
              <in>${ev.inFrame}</in>
              <out>${ev.outFrame}</out>
            </marker>`
    : '';

  return `          <clipitem id="${escapeXmlSafe(ev.audioClipItemId)}">
            <name>${escapeXmlSafe(clipDisplayName)}</name>
            <enabled>TRUE</enabled>
            <duration>${ev.dailyTotalFrames}</duration>
            ${buildRateXml()}
            <start>${ev.startFrame}</start>
            <end>${ev.endFrame}</end>
            <in>${ev.inFrame}</in>
            <out>${ev.outFrame}</out>
            ${fileRef}
            <sourcetrack>
              <mediatype>audio</mediatype>
              <trackindex>1</trackindex>
            </sourcetrack>${a2CommentsAndMarkerXml}
          </clipitem>`;
}

export function exportCompositionToAdobePremiereXml(model: EditorialCompositionModel): string {
  const definedFileIds = new Set<string>();
  const v1Events = model.events.filter((e) => e.videoTrack === 'V1');
  const v2Events = model.events.filter((e) => e.videoTrack === 'V2');
  const a1Events = model.events.filter((e) => e.audioTrackIndex === 1);
  const a2Events = model.events.filter((e) => e.audioTrackIndex === 2);
  const a3Events = model.events.filter((e) => e.audioTrackIndex === 3);

  const v1Xml = v1Events.map((ev) => renderXmemlVideoClipItem(ev, definedFileIds)).join('\n');
  const v2Xml = v2Events.map((ev) => renderXmemlVideoClipItem(ev, definedFileIds)).join('\n');
  const a1Xml = a1Events.map((ev) => renderXmemlAudioClipItem(ev, definedFileIds)).join('\n');
  const a2Xml = a2Events.map((ev) => renderXmemlAudioClipItem(ev, definedFileIds)).join('\n');
  const a3Xml = a3Events.map((ev) => renderXmemlAudioClipItem(ev, definedFileIds)).join('\n');

  // Sequence-level VO & editorial section markers
  const sequenceMarkersXml = model.events
    .filter((ev) => Boolean(ev.voiceoverCueLabel))
    .map(
      (ev) => `    <marker>
      <name>${escapeXmlSafe(`${ev.shot.shotId} A2 VO Cue`)}</name>
      <comment>${escapeXmlSafe(ev.voiceoverCueLabel!)}</comment>
      <in>${ev.startFrame}</in>
      <out>${ev.endFrame}</out>
    </marker>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
  <sequence id="${escapeXmlSafe(model.sequenceId)}">
    <name>${escapeXmlSafe(model.sequenceName)}</name>
    <duration>${model.totalTimelineFrames}</duration>
    ${buildRateXml()}
    <timecode>
      ${buildRateXml()}
      <string>${escapeXmlSafe(model.timelineStartTimecode)}</string>
      <frame>${model.timelineStartFrame24}</frame>
      <displayformat>NDF</displayformat>
    </timecode>
    <media>
      <video>
        <format>
          <samplecharacteristics>
            ${buildRateXml()}
            <width>${model.canvasWidth}</width>
            <height>${model.canvasHeight}</height>
            <anamorphic>FALSE</anamorphic>
            <pixelaspectratio>square</pixelaspectratio>
            <fielddominance>none</fielddominance>
            <colordepth>24</colordepth>
          </samplecharacteristics>
        </format>
        <track>
          <enabled>TRUE</enabled>
          <locked>FALSE</locked>
${v1Xml}
        </track>
        <track>
          <enabled>TRUE</enabled>
          <locked>FALSE</locked>
${v2Xml}
        </track>
      </video>
      <audio>
        <numOutputChannels>2</numOutputChannels>
        <format>
          <samplecharacteristics>
            <depth>16</depth>
            <samplerate>48000</samplerate>
          </samplecharacteristics>
        </format>
        <track>
          <enabled>TRUE</enabled>
          <locked>FALSE</locked>
${a1Xml}
        </track>
        <track>
          <enabled>TRUE</enabled>
          <locked>FALSE</locked>
${a2Xml}
        </track>
        <track>
          <enabled>TRUE</enabled>
          <locked>FALSE</locked>
${a3Xml}
        </track>
        <track>
          <enabled>TRUE</enabled>
          <locked>FALSE</locked>
        </track>
      </audio>
    </media>${sequenceMarkersXml ? `\n${sequenceMarkersXml}` : ''}
  </sequence>
</xmeml>
`;
}

// ============================================================================
// 2. CMX 3600 EDL (`.edl`) — Premiere Pro / Resolve / Avid / After Effects
// ============================================================================

export function exportCompositionToCmx3600Edl(model: EditorialCompositionModel): string {
  const lines: string[] = [
    `TITLE: ${model.sequenceName}`,
    'FCM: NON-DROP FRAME',
    '',
  ];

  for (const ev of model.events) {
    const eventNum = String(ev.index + 1).padStart(3, '0');
    const reelName = ev.shot.shotId.replace(/[^A-Z0-9]/gi, '').slice(0, 8).padEnd(8, ' ');
    const channels = ev.videoTrack === 'V2' ? 'V     ' : 'AA/V  ';
    const srcIn = frames24ToSmpteTimecode(ev.inFrame);
    const srcOut = frames24ToSmpteTimecode(ev.outFrame);
    const recIn = frames24ToSmpteTimecode(model.timelineStartFrame24 + ev.startFrame);
    const recOut = frames24ToSmpteTimecode(model.timelineStartFrame24 + ev.endFrame);

    lines.push(`${eventNum}  ${reelName} ${channels}C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
    lines.push(`* FROM CLIP NAME: ${ev.shot.dailyFilename}`);
    lines.push(
      `* COMMENT: [${ev.shot.shotPurpose}] ${ev.shot.allHandles.join(' ')} | ${ev.videoTrack} | ROLE=${ev.appleAudioRole} | HANDLES=-${ev.shot.handleHeadFrames24}f/+${ev.shot.handleTailFrames24}f`,
    );
    if (ev.voiceoverCueLabel) {
      lines.push(`* VO CUE (A2): ${ev.voiceoverCueLabel}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

// ============================================================================
// 3. Avid ALE Bin Log (`.ale`) — Bin & @Ingredient Metadata Interchange
// ============================================================================

function sanitizeAleCell(raw: string): string {
  return raw.replace(/[\t\r\n]+/g, ' ').trim();
}

export function exportCompositionToAvidAle(model: EditorialCompositionModel): string {
  const columns = [
    'Name',
    'Tracks',
    'Start',
    'End',
    'Duration',
    'Scene',
    'Take',
    'Tape',
    'Source File',
    'Ingredients',
    'Shot Purpose',
    'Trigger ID',
    'Audio Role',
    'Voiceover Cue',
  ];

  const rows = model.events.map((ev) => {
    const tracks = `${ev.videoTrack} A${ev.audioTrackIndex}`;
    const startTc = frames24ToSmpteTimecode(ev.inFrame);
    const endTc = frames24ToSmpteTimecode(ev.outFrame);
    const durTc = frames24ToSmpteTimecode(ev.durationFrames);
    const takeMatch = /SHOT(\d+)/i.exec(ev.shot.shotId);
    const takeNum = takeMatch ? takeMatch[1] : String(ev.index + 1).padStart(2, '0');
    const sceneMatch = /^(SC\d+)/i.exec(ev.shot.shotId);
    const sceneCode = sceneMatch ? sceneMatch[1] : model.sceneLabel;

    return [
      `${ev.shot.shotId} — ${ev.shot.title}`,
      tracks,
      startTc,
      endTc,
      durTc,
      sceneCode,
      takeNum,
      ev.shot.shotId,
      ev.shot.dailyFilename,
      ev.shot.allHandles.join(' '),
      ev.shot.shotPurpose,
      ev.shot.triggerId,
      ev.appleAudioRole,
      ev.voiceoverCueLabel ?? '',
    ]
      .map(sanitizeAleCell)
      .join('\t');
  });

  return [
    'Heading',
    'FIELD_DELIM\tTABS',
    'VIDEO_FORMAT\t2160p/24',
    'AUDIO_FORMAT\t48khz',
    'FPS\t24',
    '',
    'Column',
    columns.join('\t'),
    '',
    'Data',
    ...rows,
    '',
  ].join('\n');
}

// ============================================================================
// 4. Apple Final Cut Pro / Motion / Logic Pro — Native `FCPXML` v1.10
// ============================================================================

export function exportCompositionToAppleFcpxml(model: EditorialCompositionModel): string {
  const uniqueAssets = new Map<string, { assetId: string; ev: EditorialCompositionEvent }>();
  for (const ev of model.events) {
    const key = ev.shot.dailyFilename;
    if (!uniqueAssets.has(key)) {
      uniqueAssets.set(key, {
        assetId: `r_asset_${uniqueAssets.size + 2}`,
        ev,
      });
    }
  }

  const assetsXml = Array.from(uniqueAssets.values())
    .map(({ assetId, ev }) => {
      const durStr = formatFcpxmlRationalTime24(ev.dailyTotalFrames);
      return `        <asset id="${escapeXmlSafe(assetId)}" name="${escapeXmlSafe(ev.shot.dailyFilename)}" start="0s" duration="${durStr}" hasVideo="1" format="r2" hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000">
            <media-rep kind="original-media" src="${escapeXmlSafe(ev.relativeMediaUrl)}"/>
        </asset>`;
    })
    .join('\n');

  const spineNodesXml = model.events
    .map((ev) => {
      const assetEntry = uniqueAssets.get(ev.shot.dailyFilename)!;
      const offsetStr = formatFcpxmlRationalTime24(ev.startFrame);
      const startStr = formatFcpxmlRationalTime24(ev.inFrame);
      const durStr = formatFcpxmlRationalTime24(ev.durationFrames);
      const clipTitle = `${ev.shot.shotId} — ${ev.shot.title}`;
      const noteText = `[${ev.shot.shotPurpose}] ${ev.shot.allHandles.join(' ')} | ${ev.shot.lensMm} ${ev.shot.shotScaleLabel} | Handles -${ev.shot.handleHeadFrames24}f/+${ev.shot.handleTailFrames24}f`;
      const markerXml = ev.voiceoverCueLabel
        ? `\n                        <marker start="${startStr}" duration="${durStr}" value="${escapeXmlSafe(`${ev.shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.) [A2]: ${ev.shot.voiceoverEditorialLine}`)}"/>`
        : '';

      if (ev.videoTrack === 'V2') {
        return `                    <gap name="${escapeXmlSafe(`${ev.shot.shotId} V2 Cutaway Bed`)}" offset="${offsetStr}" start="0s" duration="${durStr}">
                        <asset-clip ref="${escapeXmlSafe(assetEntry.assetId)}" lane="1" offset="0s" name="${escapeXmlSafe(clipTitle)}" start="${startStr}" duration="${durStr}" tcFormat="NDF" audioRole="${escapeXmlSafe(ev.appleAudioRole)}">
                            <note>${escapeXmlSafe(noteText)}</note>${markerXml}
                        </asset-clip>
                    </gap>`;
      }

      return `                    <asset-clip ref="${escapeXmlSafe(assetEntry.assetId)}" offset="${offsetStr}" name="${escapeXmlSafe(clipTitle)}" start="${startStr}" duration="${durStr}" tcFormat="NDF" audioRole="${escapeXmlSafe(ev.appleAudioRole)}">
                        <note>${escapeXmlSafe(noteText)}</note>${markerXml}
                    </asset-clip>`;
    })
    .join('\n');

  const totalDurStr = formatFcpxmlRationalTime24(model.totalTimelineFrames);
  const tcStartStr = formatFcpxmlRationalTime24(model.timelineStartFrame24);

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
    <resources>
        <format id="r1" name="FFVideoFormat3840x2160p24" frameDuration="100/2400s" width="${model.canvasWidth}" height="${model.canvasHeight}" colorSpace="1-1-1 (Rec. 709)"/>
        <format id="r2" name="FFVideoFormat1280x720p24" frameDuration="100/2400s" width="${model.sourceWidth}" height="${model.sourceHeight}" colorSpace="1-1-1 (Rec. 709)"/>
${assetsXml}
    </resources>
    <library>
        <event name="${escapeXmlSafe(`${model.projectTitle} — ${model.sceneLabel}`)}">
            <project name="${escapeXmlSafe(model.sequenceId)}">
                <sequence format="r1" duration="${totalDurStr}" tcStart="${tcStartStr}" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
                    <note>${escapeXmlSafe(`Apple Roles: dialogue (A1), dialogue.vo (A2), effects.roomtone (A3), music (A4 stem ready) | 720p Google Flow Dailies -> 4K ProRes 422 LT Online`)}</note>
                    <spine>
${spineNodesXml}
                    </spine>
                </sequence>
            </project>
        </event>
    </library>
</fcpxml>
`;
}

// ============================================================================
// 5. ArtCraft / FilmCraft / EffectCraft & Universal — `OpenTimelineIO` (`.otio`)
// ============================================================================

function makeOtioRationalTime(value: number): {
  OTIO_SCHEMA: 'RationalTime.1';
  value: number;
  rate: 24;
} {
  return {
    OTIO_SCHEMA: 'RationalTime.1',
    value,
    rate: 24,
  };
}

function makeOtioTimeRange(startFrames: number, durationFrames: number) {
  return {
    OTIO_SCHEMA: 'TimeRange.1',
    start_time: makeOtioRationalTime(startFrames),
    duration: makeOtioRationalTime(durationFrames),
  };
}

function makeOtioGap(frames: number, name = 'Gap') {
  return {
    OTIO_SCHEMA: 'Gap.1',
    name,
    source_range: makeOtioTimeRange(0, frames),
  };
}

function buildOtioTrackChildren(
  model: EditorialCompositionModel,
  predicate: (ev: EditorialCompositionEvent) => boolean,
  kind: 'Video' | 'Audio',
): unknown[] {
  const children: unknown[] = [];
  let pendingGapFrames = 0;

  for (const ev of model.events) {
    if (!predicate(ev)) {
      pendingGapFrames += ev.durationFrames;
      continue;
    }

    if (pendingGapFrames > 0) {
      children.push(makeOtioGap(pendingGapFrames));
      pendingGapFrames = 0;
    }

    const markers = ev.voiceoverCueLabel
      ? [
          {
            OTIO_SCHEMA: 'Marker.2',
            name: `${ev.shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.) [A2]`,
            color: 'AMBER',
            comment: ev.shot.voiceoverEditorialLine ?? '',
            marked_range: makeOtioTimeRange(ev.inFrame, ev.durationFrames),
            metadata: { audioRole: 'dialogue.vo' },
          },
        ]
      : [];

    children.push({
      OTIO_SCHEMA: 'Clip.2',
      name:
        kind === 'Video'
          ? `${ev.shot.shotId} — ${ev.shot.title}`
          : `${ev.shot.shotId}_${ev.appleAudioRole.toUpperCase()}`,
      source_range: makeOtioTimeRange(ev.inFrame, ev.durationFrames),
      media_reference: {
        OTIO_SCHEMA: 'ExternalReference.1',
        name: ev.shot.dailyFilename,
        target_url: ev.relativeMediaUrl,
        available_range: makeOtioTimeRange(0, ev.dailyTotalFrames),
        metadata: {
          width: model.sourceWidth,
          height: model.sourceHeight,
          rate: 24,
        },
      },
      markers,
      metadata: {
        craft: {
          videoTrack: ev.videoTrack,
          audioTrackIndex: ev.audioTrackIndex,
          audioRole: ev.appleAudioRole,
          handlesHeadFrames: ev.shot.handleHeadFrames24,
          handlesTailFrames: ev.shot.handleTailFrames24,
        },
        googleFlow: {
          shotId: ev.shot.shotId,
          dailyFilename: ev.shot.dailyFilename,
          characterHandle: ev.shot.characterIngredient?.handle ?? null,
          sceneHandles: ev.shot.sceneIngredients.map((s) => s.handle),
          ingredients: ev.shot.allHandles,
          shotPurpose: ev.shot.shotPurpose,
          triggerId: ev.shot.triggerId,
          lensMm: ev.shot.lensMm,
          shotScaleLabel: ev.shot.shotScaleLabel,
          fiveSlotPrompt: ev.shot.flowPrompt,
        },
      },
    });
  }

  const accountedFrames = model.events.reduce((acc, ev) => acc + ev.durationFrames, 0);
  const trailingPad = pendingGapFrames + Math.max(0, model.totalTimelineFrames - accountedFrames);
  if (trailingPad > 0) {
    children.push(makeOtioGap(trailingPad));
  }

  return children;
}

export function exportCompositionToCraftOtio(model: EditorialCompositionModel): string {
  const otioDoc = {
    OTIO_SCHEMA: 'Timeline.1',
    name: model.sequenceName,
    global_start_time: makeOtioRationalTime(model.timelineStartFrame24),
    metadata: {
      craft: {
        suite: 'ArtCraft / FilmCraft / EffectCraft',
        library: 'storytold/craft-libs (craft-timeline + craft-aaf)',
        schemaVersion: '2.2.0',
        timebaseFps: 24,
        masterCanvas: `${model.canvasWidth}x${model.canvasHeight}`,
        onlineConformTarget: '4K Apple ProRes 422 LT (48 kHz PCM)',
        projectTitle: model.projectTitle,
        sceneLabel: model.sceneLabel,
      },
    },
    tracks: {
      OTIO_SCHEMA: 'Stack.1',
      name: 'Master Stack',
      children: [
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'V1 Primary Narrative',
          kind: 'Video',
          children: buildOtioTrackChildren(model, (e) => e.videoTrack === 'V1', 'Video'),
        },
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'V2 Cutaways & Inserts',
          kind: 'Video',
          children: buildOtioTrackChildren(model, (e) => e.videoTrack === 'V2', 'Video'),
        },
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'A1 Dialogue (Lip-Sync)',
          kind: 'Audio',
          children: buildOtioTrackChildren(model, (e) => e.audioTrackIndex === 1, 'Audio'),
        },
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'A2 Voiceover (VO Cue)',
          kind: 'Audio',
          children: buildOtioTrackChildren(model, (e) => e.audioTrackIndex === 2, 'Audio'),
        },
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'A3 Room Tone & Foley',
          kind: 'Audio',
          children: buildOtioTrackChildren(model, (e) => e.audioTrackIndex === 3, 'Audio'),
        },
        {
          OTIO_SCHEMA: 'Track.1',
          name: 'A4 Music Stem',
          kind: 'Audio',
          metadata: { craft: { audioRole: 'music' } },
          children: [makeOtioGap(model.totalTimelineFrames, 'Music Stem Bed')],
        },
      ],
    },
  };

  return `${JSON.stringify(otioDoc, null, 2)}\n`;
}

// ============================================================================
// 6. All-Suite ZIP Bundle File Generator
// ============================================================================

export function buildAllEditorialFormatsFileEntries(
  model: EditorialCompositionModel,
  filePrefix: string,
): Array<{ filename: string; data: Uint8Array }> {
  const enc = new TextEncoder();
  return [
    {
      filename: `${filePrefix}_Adobe_Premiere_24fps.xml`,
      data: enc.encode(exportCompositionToAdobePremiereXml(model)),
    },
    {
      filename: `${filePrefix}_Apple_FinalCutPro_24fps.fcpxml`,
      data: enc.encode(exportCompositionToAppleFcpxml(model)),
    },
    {
      filename: `${filePrefix}_Craft_Interchange_24fps.otio`,
      data: enc.encode(exportCompositionToCraftOtio(model)),
    },
    {
      filename: `${filePrefix}_Timeline_24fps.edl`,
      data: enc.encode(exportCompositionToCmx3600Edl(model)),
    },
    {
      filename: `${filePrefix}_BinMetadata.ale`,
      data: enc.encode(exportCompositionToAvidAle(model)),
    },
  ];
}
