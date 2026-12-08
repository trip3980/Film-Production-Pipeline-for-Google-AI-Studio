// SPDX-License-Identifier: Apache-2.0
import { SpeechMode } from './pipelineRules';
import type { CompiledFlowShot, CompiledSceneFlowPackage } from './googleFlowCompiler';

export function escapeXml(raw: string): string {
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
 * Formats a sequential non-drop 24fps scene start timecode:
 * Scene 1 -> `01:00:00:00` (frame 86400), Scene 135 -> `135:00:00:00` (frame 11664000).
 */
export function formatSceneStartTimecode24(sceneNumber: number): {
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

interface PlacedTimelineEvent {
  shot: CompiledFlowShot;
  startFrame: number;
  endFrame: number;
  fileId: string;
  videoClipItemId: string;
  audioClipItemId: string;
  audioTrackIndex: 1 | 2 | 3; // A1 Dialogue, A2 Voiceover, A3 Diegetic Room Tone & Foley
}

function buildRateXml(): string {
  return `<rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>`;
}

function renderVideoClipItemXml(ev: PlacedTimelineEvent, definedFileIds: Set<string>): string {
  const { shot } = ev;
  const firstFileDef = !definedFileIds.has(ev.fileId);
  if (firstFileDef) {
    definedFileIds.add(ev.fileId);
  }

  const fileBlock = firstFileDef
    ? `<file id="${escapeXml(ev.fileId)}">
              <name>${escapeXml(shot.dailyFilename)}</name>
              <pathurl>${escapeXml(`./${shot.dailyFilename}`)}</pathurl>
              ${buildRateXml()}
              <duration>${shot.dailyTotalFrames24}</duration>
              <timecode>
                ${buildRateXml()}
                <string>00:00:00:00</string>
                <frame>0</frame>
                <displayformat>NDF</displayformat>
              </timecode>
              <media>
                <video>
                  <duration>${shot.dailyTotalFrames24}</duration>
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
    : `<file id="${escapeXml(ev.fileId)}"/>`;

  const handlesComment = `[${shot.shotPurpose}] ${shot.allHandles.join(' ')} | ${shot.lensMm} ${shot.shotScaleLabel} | Handles: -${shot.handleHeadFrames24}f / +${shot.handleTailFrames24}f (720p Flow Daily -> AME 4K Apple ProRes 422 LT Online)`;
  const voSpeakerLabel = `${shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.)`;
  const hasVoPlaceholder = Boolean(shot.closedMouthOnVoiceover && shot.voiceoverEditorialLine);
  const voMasterCommentXml = hasVoPlaceholder
    ? `\n              <mastercomment2>${escapeXml(`PREMIERE A2 VOICEOVER PLACEHOLDER (Flow mouth closed): ${voSpeakerLabel}: ${shot.voiceoverEditorialLine}`)}</mastercomment2>`
    : '';
  const voMarkerXml = hasVoPlaceholder
    ? `\n            <marker>
              <name>${escapeXml(`${voSpeakerLabel} [Premiere A2]`)}</name>
              <comment>${escapeXml(shot.voiceoverEditorialLine!)}</comment>
              <in>${shot.inFrame24}</in>
              <out>${shot.outFrame24}</out>
            </marker>`
    : '';

  return `          <clipitem id="${escapeXml(ev.videoClipItemId)}">
            <name>${escapeXml(`${shot.shotId} — ${shot.title}`)}</name>
            <enabled>TRUE</enabled>
            <duration>${shot.dailyTotalFrames24}</duration>
            ${buildRateXml()}
            <start>${ev.startFrame}</start>
            <end>${ev.endFrame}</end>
            <in>${shot.inFrame24}</in>
            <out>${shot.outFrame24}</out>
            <anamorphic>FALSE</anamorphic>
            <pixelaspectratio>square</pixelaspectratio>
            <fielddominance>none</fielddominance>
            ${fileBlock}
            <comments>
              <mastercomment1>${escapeXml(handlesComment)}</mastercomment1>${voMasterCommentXml}
            </comments>${voMarkerXml}
          </clipitem>`;
}

function renderAudioClipItemXml(ev: PlacedTimelineEvent, definedFileIds: Set<string>): string {
  const { shot } = ev;
  const hasFile = definedFileIds.has(ev.fileId);
  const fileRef = hasFile
    ? `<file id="${escapeXml(ev.fileId)}"/>`
    : `<file id="${escapeXml(ev.fileId)}">
              <name>${escapeXml(shot.dailyFilename)}</name>
              <pathurl>${escapeXml(`./${shot.dailyFilename}`)}</pathurl>
              ${buildRateXml()}
              <duration>${shot.dailyTotalFrames24}</duration>
            </file>`;
  definedFileIds.add(ev.fileId);

  const voSpeakerLabel = `${shot.voiceoverSpeakerName ?? 'Freddie Flores'} (V.O.)`;
  const hasVoPlaceholder = Boolean(
    ev.audioTrackIndex === 2 && shot.closedMouthOnVoiceover && shot.voiceoverEditorialLine,
  );
  const clipDisplayName = hasVoPlaceholder
    ? `${shot.shotId}_A2_VO — ${voSpeakerLabel}`
    : `${shot.shotId}_AUDIO`;
  const a2CommentsAndMarkerXml = hasVoPlaceholder
    ? `\n            <comments>
              <mastercomment2>${escapeXml(`RECORD / PLACE ON PREMIERE A2 (Flow V1 mouth closed): ${voSpeakerLabel}: ${shot.voiceoverEditorialLine}`)}</mastercomment2>
            </comments>
            <marker>
              <name>${escapeXml(`${voSpeakerLabel} [A2 Voiceover]`)}</name>
              <comment>${escapeXml(shot.voiceoverEditorialLine!)}</comment>
              <in>${shot.inFrame24}</in>
              <out>${shot.outFrame24}</out>
            </marker>`
    : '';

  return `          <clipitem id="${escapeXml(ev.audioClipItemId)}">
            <name>${escapeXml(clipDisplayName)}</name>
            <enabled>TRUE</enabled>
            <duration>${shot.dailyTotalFrames24}</duration>
            ${buildRateXml()}
            <start>${ev.startFrame}</start>
            <end>${ev.endFrame}</end>
            <in>${shot.inFrame24}</in>
            <out>${shot.outFrame24}</out>
            ${fileRef}
            <sourcetrack>
              <mediatype>audio</mediatype>
              <trackindex>1</trackindex>
            </sourcetrack>${a2CommentsAndMarkerXml}
          </clipitem>`;
}

function assemblePremiereXmlDocument(params: {
  sequenceId: string;
  sequenceName: string;
  startTimecodeString: string;
  startFrame24: number;
  shots: CompiledFlowShot[];
}): string {
  let cursorFrame = 0;
  const events: PlacedTimelineEvent[] = params.shots.map((shot, idx) => {
    const startFrame = cursorFrame;
    const endFrame = startFrame + shot.editorialFrames24;
    cursorFrame = endFrame;

    const audioTrackIndex: 1 | 2 | 3 =
      shot.speechMode === SpeechMode.ONSCREEN_LIP_SYNC
        ? 1
        : shot.speechMode === SpeechMode.OFFSCREEN_VOICEOVER
          ? 2
          : 3;

    return {
      shot,
      startFrame,
      endFrame,
      fileId: `file-${shot.shotId.toLowerCase()}-${idx + 1}`,
      videoClipItemId: `vclip-${shot.shotId.toLowerCase()}-${idx + 1}`,
      audioClipItemId: `aclip-${shot.shotId.toLowerCase()}-${idx + 1}`,
      audioTrackIndex,
    };
  });

  const totalTimelineFrames = Math.max(24, cursorFrame);
  const definedFileIds = new Set<string>();

  const v1Events = events.filter((e) => e.shot.trackRole === 'V1_PRIMARY');
  const v2Events = events.filter((e) => e.shot.trackRole === 'V2_CUTAWAY');
  const a1Events = events.filter((e) => e.audioTrackIndex === 1);
  const a2Events = events.filter((e) => e.audioTrackIndex === 2);
  const a3Events = events.filter((e) => e.audioTrackIndex === 3);

  const v1Xml = v1Events.map((ev) => renderVideoClipItemXml(ev, definedFileIds)).join('\n');
  const v2Xml = v2Events.map((ev) => renderVideoClipItemXml(ev, definedFileIds)).join('\n');
  const a1Xml = a1Events.map((ev) => renderAudioClipItemXml(ev, definedFileIds)).join('\n');
  const a2Xml = a2Events.map((ev) => renderAudioClipItemXml(ev, definedFileIds)).join('\n');
  const a3Xml = a3Events.map((ev) => renderAudioClipItemXml(ev, definedFileIds)).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
  <sequence id="${escapeXml(params.sequenceId)}">
    <name>${escapeXml(params.sequenceName)}</name>
    <duration>${totalTimelineFrames}</duration>
    ${buildRateXml()}
    <timecode>
      ${buildRateXml()}
      <string>${escapeXml(params.startTimecodeString)}</string>
      <frame>${params.startFrame24}</frame>
      <displayformat>NDF</displayformat>
    </timecode>
    <media>
      <video>
        <format>
          <samplecharacteristics>
            ${buildRateXml()}
            <width>3840</width>
            <height>2160</height>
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
    </media>
  </sequence>
</xmeml>
`;
}

/**
 * Generates `SC<NNN>_Premiere_Dailies_24fps.xml` (Final Cut Pro 7 `xmeml` v4)
 * linking `./SC<NNN>_SHOT01.mp4` .. `./SC<NNN>_SHOT<NN>.mp4` (15.0s / 360-frame Flow 720p dailies)
 * inside a 3840x2160 @ 24fps non-drop sequence ready for Premiere offline cut ->
 * Adobe Media Encoder 4K Apple ProRes 422 LT online master export.
 */
export function buildScenePremiereDailiesXml(pkg: CompiledSceneFlowPackage): string {
  const tc = formatSceneStartTimecode24(pkg.sceneNumber);
  return assemblePremiereXmlDocument({
    sequenceId: `${pkg.sceneCode}_Premiere_Dailies_24fps`,
    sequenceName: `${pkg.sceneCode} — ${pkg.title} (24fps Flow Dailies -> 4K ProRes 422 LT Master)`,
    startTimecodeString: tc.timecodeString,
    startFrame24: tc.startFrame24,
    shots: pkg.shots,
  });
}

/**
 * Generates `ALL_SCENES_Master_Assembly_24fps.xml` concatenating all 135 scene packages
 * (~2,000 theatrical cuts) into one continuous 3840x2160 @ 24fps feature assembly timeline.
 */
export function buildMasterAssemblyPremiereXml(
  packages: CompiledSceneFlowPackage[],
  projectTitle = 'The Me Inside of Me',
): string {
  const ordered = [...packages].sort((a, b) => a.sceneNumber - b.sceneNumber);
  const allShots = ordered.flatMap((p) => p.shots);
  const tc = formatSceneStartTimecode24(1);
  const sceneCountLabel = ordered.length;
  return assemblePremiereXmlDocument({
    sequenceId: 'ALL_SCENES_Master_Assembly_24fps',
    sequenceName: `${projectTitle} — Full ${sceneCountLabel}-Scene Theatrical Assembly (24fps Flow Dailies -> 4K Apple ProRes 422 LT)`,
    startTimecodeString: tc.timecodeString,
    startFrame24: tc.startFrame24,
    shots: allShots,
  });
}
