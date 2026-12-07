# Film Production Pipeline for Google AI Studio

Interactive 135-scene cinematography shot-decision compiler, Coverage-by-Character (`COVERAGE_REELS`) & `1/24`s EDL planner, locked-2D Studio Ghibli prompt validator, optional two-stage `@google/genai` keyframe/Veo runner, and Python/FFmpeg 4K24 (`3840x2160 @ 24fps`) mastering pipeline (v1.3.0), configured for the screenplay adaptation of ***The Me Inside of Me*** (December 4, 2026 draft by Robert M Sawin III, based upon the 1985 novel by T. Ernesto Bethancourt).

---

## Architecture Overview

The repository pairs a TypeScript/React + Express full-stack workbench (`src/`, `server.ts`) with a single-source JSON movie bible (`public/movie_bible_135.json`) and a standalone Python 3.10+ CLI pipeline (`public/flores_animation_pipeline.py`):

| Module | Role |
| :--- | :--- |
| `public/movie_bible_135.json` | Single-source v1.3.0 canon shared by TypeScript and Python: 135 scenes (pp. 1–150), multi-turn `scriptBeats`, 28 Master Locations (`fh-*-4walls-01`), and 32 Character & Voice Turnaround specs. |
| `public/reference_manifest.json` | Symbolic reference asset bindings mapping `canonicalRoomRef`, `characterLookRefs`, and `canonicalPropRefs` to PNG/JPG file paths plus `renders/scene_XXX/{keyframes,clips}` templates. |
| `src/lib/movieBibleData.ts` | Typed loader for `movie_bible_135.json` and single-mention `formatCastVisualsLine` character visual descriptor formatter. |
| `src/lib/fountainImporter.ts` | Standard `.fountain` screenplay scene parser preserving every multi-speaker exchange, parenthetical, and `(V.O.)` / `(O.S.)` voiceover cue into `ScriptBeatSpec[]`. |
| `src/lib/coverageReelsPlanner.ts` | `COVERAGE_REELS` planner compiling a locked 24mm Wide Master Reel, per-speaker 15s-chunked Character Coverage Reels (`len(imageReferences) === 1`) + silent reaction plates, `1/24`s-snapped `edl.json`, and `--edl` 4K24 FFmpeg filtergraphs. |
| `src/lib/shotDecisionEngine.ts` | Scene-by-scene shot decision compiler separating **Shot Size** (`ShotScale`) from **Composition** (`CompositionType`), timing speech at 150 WPM (`0.4s/word`), enforcing `allowCutIns: false`, and computing the **Four-Decision Shot Evaluation**. |
| `src/lib/cinematographyCompiler.ts` | Full-movie coverage and 150-minute runtime ledger, legacy 567-cut template audit (`17 + 120×4 + 14×5`), screenplay-to-locked-2D prompt sanitizer, and OTIO-aligned JSON manifest builder. |
| `src/lib/pipelineRules.ts` | Approved 17-cut Scene 001 pilot specification, Frame-0 prop anti-snap-back rules, ballistic exit/entry trajectories, same-room scale-step continuity auditor, and `1/24`s-trimmed FFmpeg 4K24 filtergraph builder. |
| `src/lib/pngLetterboxCrop.ts` | Pure-Buffer `< 28`-luma 16:9 PNG top/bottom letterbox auto-cropper preventing baked black bars on Stage 1 Frame-0 keyframes. |
| `server.ts` | Express + Vite server (port `3000`) hosting the SPA and path-confined `/api/render/{status,keyframe,video,media}` routes for optional server-side two-stage `@google/genai` generation. |
| `src/components/MovieDirectorView.tsx` | Full-Movie Director UI with `COVERAGE_REELS` / `INTERCUT_TIMELINE` toggle, `.fountain` scene importer, `edl.json` exporter, two-stage Frame-0 & Veo runner controls, Four-Decision breakdown, and *Juno* editorial reference. |
| `src/components/ValidatorLabView.tsx` | Interactive 15s locked-2D prompt guardrail tester, Voiceover Continuity cue-sheet exporter, `1/24`s clip-trim controls, and FFmpeg 4K24 mastering command builder. |
| `public/flores_animation_pipeline.py` | Hardened Python 3.10+ CLI (stdlib-only for compilation, validation, `--export-edl`, and `--edl` / `--master-clips` 4K24 FFmpeg mastering; optional `google-genai` only for `--render-scene`). |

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

## Locked-2D Studio Ghibli Guardrails & Coverage Reels (v1.3.0)

Every shot prompt compiled by either TypeScript (`validateAndCompileCutPrompt`) or Python (`compile_15s_cut_prompt`) enforces:

- **15-Second Prefix & Edge-to-Edge 16:9**: Prompts begin with `15-second` for full-plate capacity; Stage 1 Frame-0 PNGs strip `< 28`-luma top/bottom letterbox bars, and FFmpeg 4K mastering uses Lanczos cover scaling + center crop (`3840x2160`) with zero black pad bars.
- **No Cut-Ins Default (`allowCutIns: false`)**: Clamps generated shot scales across all 135 scenes to `WIDE` (24mm), `MEDIUM_WIDE` (28mm), `MEDIUM` (35mm), and `MEDIUM_CLOSE` (50mm waist/chest-up keeping full arms and handled props in frame), blocking `65mm` / `85mm` / `tactile_insert` object cut-ins unless explicitly opted in.
- **Single-Mention `Cast visuals:` Header**: Resolves `characterLookRefs` against `CHARACTER_REFERENCE_BIBLE` once per cut (`Cast visuals: Freddie = [descriptor]; Callen = [descriptor].`) so wardrobe never drifts while keeping action prose concise, quoted dialogue verbatim, and location names like `"Callen's Probate Law Office"` intact.
- **Single Keyframe Anchor (`len(image_references) == 1`)**: Strictly `1` starting Frame-0 image reference per 15s generation so generative video models never interpolate backward toward an end frame (preventing eraser/tissue prop snap-back).
- **Coverage-by-Character (`COVERAGE_REELS`) & `1/24`s `edl.json`**: Multi-speaker `scriptBeats` scenes default to generating one locked Wide Master Reel plus one locked-camera 15s-chunked Coverage Reel (+ 1–2 silent reaction plates) per speaking character, paired with a `1/24`s-snapped `edl.json` that slices and straight-cuts the conversation in FFmpeg (`--edl`) while locking `onscreen_lip_sync` segments to `1.0x` speed and `ONES_24FPS` (`fps=24`).
- **Stationary Tripod & Anti-Damping Physics**: Rejects pan, tilt, zoom, dolly, dissolve, indoor blowing-leaves hallucinations, live paper handwriting, and velocity-damping adverbs (`slowly`, `gently`, `calmly`, `hovering`).

---

## Honest Workspace & Reference Disclosures

- **Screenplay PDF Verified**: All 135 scenes are indexed directly against the supplied *The Me Inside of Me* screenplay PDF (150 pages, December 4, 2026 draft; binary reference PDFs and rendered media are kept out of Git source commits).
- ***Juno* (2007) Reference Coverage**: Neither timecoded *Juno* video footage nor the *Juno* screenplay text is bundled in this workspace. In accordance with strict source-honesty rules, `JUNO_EDITORIAL_REFERENCE` fabricates zero *Juno* timecodes or shot durations, clearly labels all six editorial takeaways as `Editorial Interpretation`, and grounds all concrete shot-timing math in the supplied *The Me Inside of Me* PDF.
- **Dialogue Audio Stems**: No pre-recorded dialogue `.wav`/`.mp3` files are committed to the repository; shot speech durations are estimated deterministically from spoken dialogue word counts at `150 WPM` (`0.4s/word`) plus explicit physical action/pause holds, with `12` action/montage scenes flagged as `durationUncertain`.

---

## Open-Source Design Inspirations

Two lightweight, non-breaking architectural patterns were adapted from open-source film/editorial tooling (without copying external code):

- **[`AcademySoftwareFoundation/OpenTimelineIO`](https://github.com/AcademySoftwareFoundation/OpenTimelineIO)**: Separating source media plate capacity (`rawPlateCapacitySec = generatedClipsCount * clipDurationSec` at `timelineRateFps: 24`) from editorial cut count (`finishedShotsCount`) in exported scene manifests when long unbroken holds span multiple 15s plates (such as Scene 120 `S120-08`).
- **[`setpixel/storyboard-fountain`](https://github.com/setpixel/storyboard-fountain)**: Keying editorial shot annotations directly by immutable `cutId` (`Record<string, Scene001Annotation>`) rather than positional array indices so inserting an architectural master cut (`'00'`) never shifts downstream shot annotations.

---

## Running, Testing & Building

### Prerequisites

- **Node.js** `>= 22` (or Bun) for the React/Vite + Express workbench and TypeScript test suite.
- **Python** `>= 3.10` for `public/flores_animation_pipeline.py` and Python `unittest` verification (`ffmpeg` / `ffprobe` optional unless running local 4K24 video mastering; `google-genai` optional unless running `--render-scene`).

### Environment Configuration

Copy `.env.example` to `.env` if you plan to use the optional live two-stage keyframe/Veo runner (`GEMINI_API_KEY`); all compilation, validation, EDL planning, and FFmpeg mastering workflows run 100% offline without any API key.

### Commands

```bash
# Install dependencies
npm install

# Start interactive full-stack workbench on http://localhost:3000
npm run dev

# Run full TypeScript + Python unit & FFmpeg E2E test suite
npm test

# Type-check with TypeScript
npm run lint

# Build production web bundle into dist/ and start production Node server
npm run build
npm start

# Compile a multi-speaker scene in COVERAGE_REELS mode & export 1/24s edl.json + manifest
python3 public/flores_animation_pipeline.py --scene 30 --plan-mode COVERAGE_REELS \
  --export-edl scene_030_edl.json --export-manifest scene_030_manifest.json

# Master 15s character coverage reels to 4K 24fps CFR from edl.json with speaker VO stem
python3 public/flores_animation_pipeline.py --edl scene_030_edl.json \
  --vo-tracks freddie=freddie_scene030_vo.wav --output scene_030_master_4k24.mp4

# Run built-in Python 135-scene guardrail, COVERAGE_REELS, & PNG crop self-test
python3 public/flores_animation_pipeline.py --self-test
```

---

## Security & Hygiene Notes

- **Zero Hardcoded Secrets**: No API keys or credentials exist anywhere in source control; `.env*` files (except `.env.example`) and `renders/` outputs are gitignored, and `GEMINI_API_KEY` is read strictly server-side from `process.env`.
- **Path-Confined Endpoints & Subprocess Hardening**: `server.ts` confines all `/api/render/*` file reads/writes strictly to `renders/` (and read-only references in `public/`) with `validateSafeSegment` and `X-Content-Type-Options: nosniff`. In Python, `master_animated_clips_to_4k_24fps` and `_probe_clip_info` invoke `ffmpeg` / `ffprobe` with list `argv` (`shell=False`, `-nostdin`), validate presets against `ALLOWED_X264_PRESETS` and strict integer CRF bounds (`not isinstance(crf, bool)` and `0 <= crf <= 51`), reject control characters via `_validate_safe_fs_path`, and write outputs via atomic `os.replace`.
- **Clean Static Assets**: `npm test` invokes Python with `-B` so `public/__pycache__` bytecode is never written inside Vite's static directory, and `npm run clean` strips `dist/`, `renders/`, `__pycache__/`, and `.playwright-cli/`.

---

## License

Licensed under the **Apache License, Version 2.0**. See [`LICENSE`](./LICENSE) for the full license text. All TypeScript and Python source and test files carry `SPDX-License-Identifier: Apache-2.0`.
