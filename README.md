# Film Production Pipeline for Google AI Studio

Interactive 135-scene cinematography shot-decision compiler, locked-2D Studio Ghibli prompt validator, and Python/FFmpeg 4K24 mastering pipeline currently configured for the screenplay adaptation of ***The Me Inside of Me*** (December 4, 2026 draft by Robert M Sawin III, based upon the 1985 novel by T. Ernesto Bethancourt).

---

## Architecture Overview

The repository pairs a TypeScript/React directorial workbench (`src/`) with a standalone, zero-web-dependency Python CLI pipeline (`public/flores_animation_pipeline.py`):

| Module | Role |
| :--- | :--- |
| `src/lib/movieBibleData.ts` | Canonical 135-scene screenplay index (pp. 1–150), 28 reusable Master Locations (`fh-*-4walls-01`), and 32 Character & Voice Turnaround references. |
| `src/lib/shotDecisionEngine.ts` | Scene-by-scene shot decision compiler separating **Shot Size** (`ShotScale`) from **Composition** (`CompositionType`), timing speech at 150 WPM (`0.4s/word`), and computing the **Four-Decision Shot Evaluation** for every shot. |
| `src/lib/cinematographyCompiler.ts` | Full-movie coverage and 150-minute runtime ledger, legacy 567-cut template audit (`17 + 120×4 + 14×5`), screenplay-to-locked-2D prompt sanitizer, and OTIO-aligned JSON manifest builder. |
| `src/lib/pipelineRules.ts` | Approved 17-cut Scene 001 pilot specification, Frame-0 prop anti-snap-back rules, ballistic exit/entry trajectories, same-room scale-step continuity auditor, and FFmpeg 4K24 (`3840x2160 @ 24fps`) filtergraph generator. |
| `src/components/MovieDirectorView.tsx` | Full-Movie Director UI across all 135 scenes with Four-Book literature strip, per-shot Four-Decision breakdown, live Shot Size / Composition / Trajectory overrides, Compiler Audit, *Juno* editorial reference, and JSON export. |
| `src/components/ValidatorLabView.tsx` | Interactive 15s locked-2D prompt guardrail tester, Voiceover Continuity cue sheet exporter, and FFmpeg 4K24 mastering command builder. |
| `public/flores_animation_pipeline.py` | Hardened Python 3.10+ standard-library CLI for 135-scene compilation, JSON manifest & voiceover cue-sheet export, `ffprobe` inspection, and 4K24 FFmpeg mastering. |

---

## Four-Book / Four-Decision Shot-Planning Model

Every compiled shot across all 135 scenes records an explicit `fourDecisions` evaluation grounded in four standard directing and storyboarding texts:

1. **Dramatic Turning Point** — Nicholas T. Proferes, *Film Directing Fundamentals* (4th ed., Focal Press, 2017): Identifies the dramatic beat, action verb, or status shift occurring at this moment in the scene.
2. **Visual Behavior Carrier** — Nicholas T. Proferes, *Film Directing Fundamentals* & Francis Glebas, *Directing the Story* (Focal Press, 2008): Identifies whether the speaker, the silent listener/reactor, or a physical prop carries the story change—preventing mechanical "auto-frame whoever is talking" coverage.
3. **Active Frame Sufficiency** — Steven D. Katz, *Film Directing Shot by Shot* (Michael Wiese Productions, 1991) & Francis Glebas, *Directing the Story*: Tests whether the previous camera setup can already show that behavior clearly, and selects the exact combination of magnification (`ShotScale`) and spatial grouping (`CompositionType`) that preserves the required body mechanics.
4. **Editorial Action & Timing (`CUT` · `HOLD` · `REFRAME`)** — Walter Murch, *In the Blink of an Eye* (2nd ed., Silman-James Press, 2001) & Steven D. Katz: Evaluates Murch's Rule of Six (Emotion 51%, Story 23%, Rhythm 10%, Eye-Trace 7%, 2D Plane 5%, 3D Space 4%) to justify cutting, holding an unbroken locked plate, or reframing by at least one lens step.

### Benchmark Proof: Scene 038 `"Mr. Flores"` (`S038-07` → `S038-08` → `S038-09`)

On screenplay PDF p. 43 (`INT. GROBER CHEVROLET - SHOWROOM - DAY`), dealership owner Andy Grober greets Freddie warmly (`"...what seems to be the trouble here, Mr. Flores?"`), and the stage direction specifies: *"Freddie looks right past Grober's shoulder at George. At the words Mister Flores, George seems to shrink two collar sizes inside his shirt."*

- **Naive Option A (Auto-cut to speaker Grober)**: Fails Decision 2 because Grober's greeting is already established in `S038-07`; the visual story event is salesman George Fleischer's silent status collapse.
- **Naive Option B (Hold `S038-07`'s 24mm Wide)**: Fails Decision 3 because George stands twelve feet behind Grober, too small in a 24mm wide shot to read his posture drop around his shirt collar.
- **Naive Option C (65mm tight face Close-Up on George)**: Fails Decision 3 because cropping to George's chin/forehead cuts off his white dress-shirt collar and beefy shoulders, erasing the physical comedy of shrinking inside his collar.
- **Selected Shot (`S038-08`)**: `MEDIUM_CLOSE` (50mm chest-and-head) + `OVER_THE_SHOULDER` past Freddie/Grober onto George Fleischer (`CUT`), preserving George's face, white dress-shirt collar, and shoulders while keeping Freddie's eyeline anchored in the foreground.

---

## Locked-2D Studio Ghibli Guardrails

Every shot prompt compiled by either TypeScript (`validateAndCompileCutPrompt`) or Python (`validate_cut_prompt`) enforces:

- **15-Second Prefix**: Prompts begin with `15-second` for full-plate generation capacity.
- **Single Keyframe Anchor**: Strictly `1` reference image ID per shot (`len(imageRefs) === 1`) so generative video models never interpolate backward toward a second reference plate (preventing eraser/tissue prop snap-back).
- **Stationary Tripod Camera**: Rejects live-action pan, tilt, zoom, dolly, crane, tracking, whip-pan, and rack-focus tokens.
- **Zero Readable Paper Writing**: Converts written text cues into clean graphic silhouettes or static macro inserts without live lettering generation.
- **Anti-Damping Motion Physics**: Strips velocity-damping adverbs (`slowly`, `gently`, `carefully`, `lazily`, `softly`) that cause floaty AI interpolation, pairing clear ballistic trajectories with 2D cel cadence (`12fps on Twos` or `8fps on Threes` inside a `24.000 fps` container).

---

## Honest Workspace & Reference Disclosures

- **Screenplay PDF Verified**: All 135 scenes are indexed directly against the supplied *The Me Inside of Me* screenplay PDF (150 pages, December 4, 2026 draft; binary reference PDFs are kept out of Git source commits).
- ***Juno* (2007) Reference Coverage**: Neither timecoded *Juno* video footage nor the *Juno* screenplay text is bundled in this workspace. In accordance with strict source-honesty rules, `JUNO_EDITORIAL_REFERENCE` fabricates zero *Juno* timecodes or shot durations, clearly labels all six editorial takeaways as `Editorial Interpretation`, and grounds all concrete shot-timing math in the supplied *The Me Inside of Me* PDF.
- **Dialogue Audio Stems**: No pre-recorded dialogue `.wav`/`.mp3` files exist in the workspace; shot speech durations are estimated deterministically from spoken dialogue word counts at `150 WPM` (`0.4s/word`) plus explicit physical action/pause holds, with `21` action/montage scenes flagged as `durationUncertain`.

---

## Open-Source Design Inspirations

Two lightweight, non-breaking architectural patterns were adapted from open-source film/editorial tooling (without copying external code):

- **[`AcademySoftwareFoundation/OpenTimelineIO`](https://github.com/AcademySoftwareFoundation/OpenTimelineIO)**: Separating source media plate capacity (`rawPlateCapacitySec = generatedClipsCount * clipDurationSec` at `timelineRateFps: 24`) from editorial cut count (`finishedShotsCount`) in exported scene manifests when long unbroken holds span multiple 15s plates (such as Scene 120 `S120-08`).
- **[`setpixel/storyboard-fountain`](https://github.com/setpixel/storyboard-fountain)**: Keying editorial shot annotations directly by immutable `cutId` (`Record<string, Scene001Annotation>`) rather than positional array indices so inserting an architectural master cut (`'00'`) never shifts downstream shot annotations.

---

## Running, Testing & Building

### Prerequisites

- **Node.js** `>= 20` (or Bun) for the React/Vite workbench and TypeScript test suite.
- **Python** `>= 3.10` for `public/flores_animation_pipeline.py` and Python `unittest` verification (`ffmpeg` / `ffprobe` optional unless running local 4K24 video mastering).

### Commands

```bash
# Start interactive workbench on http://localhost:3000
npm run dev

# Run full TypeScript + Python unit test suite
npm test

# Type-check with TypeScript
npm run lint

# Build production web bundle into dist/
npm run build

# Compile any scene (1..135) via Python CLI & export JSON manifest
python3 public/flores_animation_pipeline.py --scene 38 --export-manifest scene_038_manifest.json

# Run built-in Python 135-scene & 17-cut self-test or export the full Master Movie Bible
python3 public/flores_animation_pipeline.py --self-test
python3 public/flores_animation_pipeline.py --export-movie-bible movie_bible.json
```

---

## Security & Hygiene Notes

- **Zero Secrets & Offline Execution**: Both the React/Vite workbench and `public/flores_animation_pipeline.py` run deterministically offline with zero hardcoded API keys or external network calls (Python CLI uses the Python `>= 3.10` standard library exclusively).
- **Subprocess, Preset & Path Hardening**: `master_animated_clips_to_4k_24fps` and `probe_clip_media` in `public/flores_animation_pipeline.py` invoke `ffmpeg` / `ffprobe` via `subprocess.run(..., check=False)` with list `argv` (`shell=False`, `-nostdin`, bounded timeout), validate encoding parameters against `ALLOWED_X264_PRESETS` and strict integer CRF bounds (`not isinstance(crf, bool)` and `0 <= crf <= 51`), reject null/control characters in CLI paths (`_validate_cli_path`), and write mastered outputs to temporary files before atomic `os.replace`.
- **Clean Static Assets**: `npm test` invokes Python with `-B` so `public/__pycache__` bytecode is never generated inside Vite's static asset directory or bundled into `dist/`.

---

## License

Licensed under the **Apache License, Version 2.0**. See [`LICENSE`](./LICENSE) for the full license text. All TypeScript and Python source and test files carry `SPDX-License-Identifier: Apache-2.0`.
