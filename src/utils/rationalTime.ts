// SPDX-License-Identifier: Apache-2.0
/**
 * Exact integer 24.000 fps rational-time math shared across:
 * - Premiere Pro / CC XMEML v4 & EDL (`editorialInterchange.ts`, `premiereDailiesXml.ts`)
 * - Apple Final Cut Pro FCPXML v1.10 (`frameDuration="100/2400s"`)
 * - ArtCraft OpenTimelineIO (`RationalTime.1` / `TimeRange.1`)
 * - Blender 3D Previz 24fps blockout generator (`dualPromptCompiler.ts`)
 */

export const FPS_24 = 24 as const;

export interface RationalTime24 {
  value: number;
  rate: 24;
}

export interface OtioRationalTimeSchema {
  OTIO_SCHEMA: 'RationalTime.1';
  value: number;
  rate: 24;
}

export interface OtioTimeRangeSchema {
  OTIO_SCHEMA: 'TimeRange.1';
  start_time: OtioRationalTimeSchema;
  duration: OtioRationalTimeSchema;
}

/**
 * Whole-second ceiling lock for shot editorial cut durations (`[2..13]` integers).
 * Always rounds fractional seconds UP (e.g. `4.1` -> `5`, `5.2` -> `6`), never `.5`.
 */
export function toWholeCutSeconds(rawSec: number, minSec = 2, maxSec = 13): number {
  const numeric = Number.isFinite(rawSec) && rawSec > 0 ? rawSec : 5;
  return Math.max(minSec, Math.min(maxSec, Math.ceil(numeric - 1e-9)));
}

/**
 * Whole-second ceiling lock for total Flow clip durations (`[4..15]` integers),
 * keeping editorial cut duration synchronized at `totalSec - 2`.
 */
export function toWholeTotalSeconds(rawTotalSec: number, minTotalSec = 4, maxTotalSec = 15): number {
  const numeric = Number.isFinite(rawTotalSec) && rawTotalSec > 0 ? rawTotalSec : 7;
  return Math.max(minTotalSec, Math.min(maxTotalSec, Math.ceil(numeric - 1e-9)));
}

/**
 * Converts a duration in seconds to an exact integer 24fps frame count.
 */
export function secondsToFrames24(seconds: number, minFrames = 24): number {
  const safeSeconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  return Math.max(minFrames, Math.round(safeSeconds * FPS_24));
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
    startFrame24: hrs * 3600 * FPS_24,
  };
}

/**
 * Converts an integer 24fps frame count to exact non-drop `HH:MM:SS:FF` SMPTE timecode.
 */
export function frames24ToSmpteTimecode(totalFrames: number): string {
  const safeFrames = Math.max(0, Math.round(totalFrames));
  const ff = safeFrames % FPS_24;
  const totalSeconds = Math.floor(safeFrames / FPS_24);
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

export function makeOtioRationalTime(value: number): OtioRationalTimeSchema {
  return {
    OTIO_SCHEMA: 'RationalTime.1',
    value: Math.round(value),
    rate: FPS_24,
  };
}

export function makeOtioTimeRange(
  startFrames: number,
  durationFrames: number,
): OtioTimeRangeSchema {
  return {
    OTIO_SCHEMA: 'TimeRange.1',
    start_time: makeOtioRationalTime(startFrames),
    duration: makeOtioRationalTime(durationFrames),
  };
}
