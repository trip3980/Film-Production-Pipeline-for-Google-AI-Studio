# Film Production Pipeline for Google AI Studio

Interactive 135-scene cinematography shot-decision compiler, Coverage-by-Character (`COVERAGE_REELS`) & `1/24`s multi-slice EDL planner, locked-2D Studio Ghibli prompt validator, optional two-stage `@google/genai` keyframe/Veo runner, Antigravity sequential batch orchestrator (`maxVideoConcurrency=1`), Premiere Pro gated XMEML v4 exporter, and Python/FFmpeg 4K24 (`3840x2160 @ 24fps`, `15.0s` / `360` frames) mastering pipeline (`v1.4.0`), configured for the screenplay adaptation of ***The Me Inside of Me*** (December 4, 2026 draft by Robert M Sawin III, based upon the 1985 novel by T. Ernesto Bethancourt).

---

## Architecture Overview

The repository pairs a TypeScript/React + Express full-stack workbench (`src/`, `server.ts`) with a single-source JSON movie bible (`public/movie_bible_135.json`) and a standalone Python 3.10+ CLI pipeline (`public/flores_animation_pipeline.py`):

| Module | Role |
| :--- | :--- |
| `public/movie_bible_135.json` | Single-source `v1.4.0` canon shared by TypeScript and Python: 135 scenes (pp. 1–150), `engineeringProtocol` (`currentSceneNumber`, `approvedScenes`), `scenePacingMode`, multi-turn `scriptBeats`, 28 Master Locations (`fh-*-4walls-01`), and 32 Character & Voice Turnaround specs. |
| `public/reference_manifest.json` | Symbolic reference asset bindings mapping `canonicalRoomRef`, `characterLookRefs`, and `canonicalPropRefs` to PNG/JPG file paths plus `production_drive/SC_NNN/{02_KEYFRAMES,03_RAW_15S_4K_ROLLS}` templates. |
| `src/lib/movieBibleData.ts` | Typed loader for `movie_bible_135.json` and single-mention `formatCastVisualsLine` character visual descriptor formatter. |
| `src/lib/sceneAutoResolver.ts` | Deterministic delta resolver scanning `approvedScenes` (`1..sceneNumber-1`) to mark shared rooms, characters, and props `REUSED_LOCKED` before queueing only net-new plates. |
| `src/lib/referenceSheetEngine.ts` | Character Turnaround Sheet spec (strictly 1 character / 1 look, `#FAF5E8` neutral plate, 8-arm multi-angle, negative surface locks), Scene Sheet Anti-CAD Ghibli gouache lock, `Room360Spec` sequential `0°->90°->180°->270°` wall passes, and pure-Node 2x2 PNG sheet compositor. |
| `src/lib/batchRenderOrchestrator.ts` & `src/lib/cloudDrivePurgeRunner.ts` | Sequential Veo queue (`maxVideoConcurrency: 1`), 5-step atomic `SC_NNN/scene_checkpoint.json`, Google Drive `"Stream files"` `SC_NNN/` cloud-first routes, `00_PROJECT_STATE` ledgers, and Zero-Local-Bloat `Render -> ffprobe + SHA-256 -> Upload -> Purge Scratch` runner. |
| `src/lib/premierePackageExporter.ts` | FFprobe-gated Adobe Premiere Pro XMEML v4 (`SC<NNN>_Premiere_Timeline_24fps.xml` defaulting to Apple ProRes 422 LT `.mov`, locked `V1/V2 + A1–A4` tracks, sequential `NN:00:00:00` timecodes, `../03_RAW_15S_4K_ROLLS/` links), `00_FEATURE_ASSEMBLY/FEATURE_ASSEMBLY_24fps.xml`, CMX3600 `.edl`, `.otio`, and `_Premiere_Markers.csv`. |
| `src/lib/fountainImporter.ts` | Standard `.fountain` screenplay scene parser preserving every multi-speaker exchange, parenthetical, and `(V.O.)` / `(O.S.)` voiceover cue into `ScriptBeatSpec[]`. |
| `src/lib/coverageReelsPlanner.ts` | `COVERAGE_REELS` planner compiling a locked 24mm Wide Master Reel, per-speaker 15s-chunked Character Coverage Reels (`len(imageReferences) === 1`) + silent reaction plates, `1/24`s-snapped `edl.json`, and `--edl` 4K24 FFmpeg filtergraphs. |
| `src/lib/shotDecisionEngine.ts` | Scene-by-scene shot decision compiler separating **Shot Size** (`ShotScale`) from **Composition** (`CompositionType`), timing speech at 150 WPM (`0.4s/word`), enforcing `allowCutIns: false`, computing the **Four-Decision Shot Evaluation**, and exporting `buildCanonicalSceneEdl` for both `COVERAGE_REELS` and `INTERCUT_TIMELINE`. |
| `src/lib/cinematographyCompiler.ts` | Full-movie coverage and 150-minute runtime ledger, legacy 567-cut template audit (`17 + 120×4 + 14×5`), screenplay-to-locked-2D prompt sanitizer, and OTIO-aligned JSON manifest builder. |
| `src/lib/pipelineRules.ts` | Approved 17-cut Scene 001 pilot specification, `STRICT_4K_15S_24FPS_ONLY` deliverable gate & Premiere `<in>`/`<out>` clampers, Frame-0 prop anti-snap-back rules, ballistic exit/entry trajectories, same-room scale-step continuity auditor, and `1/24`s-trimmed FFmpeg 4K24 filtergraph builder. |
| `src/lib/pngLetterboxCrop.ts` | Pure-Buffer `< 28`-luma 16:9 PNG top/bottom letterbox auto-cropper preventing baked black bars on Stage 1 Frame-0 keyframes. |
| `server.ts` | Express + Vite server (port `3000`) hosting the SPA and path-confined `/api/render/*` (temp-scratch ProRes LT Zero-Local-Bloat mastering into `SC_NNN/`) + `/api/autopilot/{state,prep,next-scene,premiere-export,feature-assembly}` routes. |
| `src/components/MovieDirectorView.tsx` | Full-Movie Director UI with Antigravity Autopilot HUD (`Scene 003` asset reuse delta, Roll Filter, GCS/Drive routes, gated Premiere XML/EDL/Markers exports), `COVERAGE_REELS` / `INTERCUT_TIMELINE` toggle, `.fountain` scene importer, `edl.json` exporter, two-stage Frame-0 & Veo runner controls, and Four-Decision breakdown. |
| `src/components/ValidatorLabView.tsx` | Interactive 15s locked-2D prompt guardrail tester, Voiceover Continuity cue-sheet exporter, `1/24`s clip-trim controls, and FFmpeg 4K24 mastering command builder. |
| `public/flores_animation_pipeline.py` | Hardened Python 3.10+ CLI (stdlib-only for compilation, validation, auto-reuse resolution, 2x2 PNG sheet compositing, sequential checkpointing, `--premiere`, `--export-edl`, and `--edl` / `--master-clips` 4K24 FFmpeg mastering; optional `google-genai` only for `--render-scene`). |
| `ANTIGRAVITY.md` | Operations runbook for Google Antigravity + Google Cloud Storage (`FLORES_GCS_BUCKET`) + Google Drive (`FLORES_DRIVE_ROOT`) + Adobe Premiere Pro workflows. |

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

## Locked-2D Studio Ghibli Guardrails & 4K/15s/24fps Protocol (`v1.4.0`)

Every shot prompt compiled by either TypeScript (`validateAndCompileCutPrompt`) or Python (`compile_15s_cut_prompt`) enforces:

- **15-Second 3-Stage Raw Rolls vs. Pacing-Driven EDL Rhythm**: Raw Veo takes remain `15.0s` continuous 3-stage progressions (`Stage 1 -> Stage 2 -> Stage 3`) with `6–12` frame (`0.25s–0.50s`) head/tail handles, while `edl.json` enforces editorial slice rhythm by `scenePacingMode` (`2.5s–6.5s` for `STANDARD_DIALOGUE`, `1.5s–3.5s` for `CRISIS_MONTAGE` such as Flight 245 Scenes 14–15, and `8.0s–14.5s` for `CONTEMPLATIVE_HOLD` *Ma* aftermath scenes) and allows reusing multiple non-overlapping `inSec -> outSec` slices from the same 15s take for match-on-action intercuts.
- **No Cut-Ins Default (`allowCutIns: false`)**: Clamps generated shot scales across all 135 scenes to `WIDE` (24mm), `MEDIUM_WIDE` (28mm), `MEDIUM` (35mm), and `MEDIUM_CLOSE` (50mm waist/chest-up keeping full arms and handled props in frame), blocking `65mm` / `85mm` / `tactile_insert` object cut-ins unless explicitly opted in.
- **Single-Mention `Cast visuals:` Header**: Resolves `characterLookRefs` against `CHARACTER_REFERENCE_BIBLE` once per cut (`Cast visuals: Freddie = [descriptor]; Callen = [descriptor].`) so wardrobe never drifts while keeping action prose concise, quoted dialogue verbatim, and location names like `"Callen's Probate Law Office"` intact.
- **Single Keyframe Anchor (`len(image_references) == 1`)**: Strictly `1` starting Frame-0 image reference per 15s generation so generative video models never interpolate backward toward an end frame (preventing eraser/tissue prop snap-back).
- **Empty-Chair POV, Completed-Movement Physics & Bridge Cutaway Guards**: Rejects non-character room/window POV cutaways that expose an empty chair where a seated character belongs (exempting Jose's memorial `Captain's Chair`), blocks truncated mid-air tosses or incomplete ballistic exits/landings, and requires an explicit `saySeeTrigger` or `bridgePurpose` on any `OPTIONAL_MOTIF` bridge cutaway.
- **Stationary Tripod & Anti-Damping Physics**: Rejects pan, tilt, zoom, dolly, dissolve, indoor blowing-leaves hallucinations, live paper handwriting, and velocity-damping adverbs (`slowly`, `gently`, `calmly`, `hovering`).

---

## Honest Workspace & Reference Disclosures

- **Screenplay PDF Verified**: All 135 scenes are indexed directly against the supplied *The Me Inside of Me* screenplay PDF (150 pages, December 4, 2026 draft; binary reference PDFs and rendered media are kept out of Git source commits).
- ***Juno* (2007) & *Grave of the Fireflies* (1988) Reference Coverage**: Neither timecoded video footage nor screenplay texts for *Juno* or *Grave of the Fireflies* are bundled in this workspace. In accordance with strict source-honesty rules, `JUNO_EDITORIAL_REFERENCE` and `GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE` fabricate zero external film timecodes or shot durations, clearly prefix every editorial takeaway with `Editorial Interpretation:`, and ground all concrete shot-timing math in the supplied *The Me Inside of Me* screenplay.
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

# Build production web bundle into dist/ and start production Express server
npm run build
NODE_ENV=production NODE_OPTIONS="--import tsx" npm start   # or: NODE_ENV=production npx tsx server.ts

# Compile a multi-speaker scene in COVERAGE_REELS mode & export 1/24s edl.json + manifest
python3 public/flores_animation_pipeline.py --scene 30 --plan-mode COVERAGE_REELS \
  --export-edl scene_030_edl.json --export-manifest scene_030_manifest.json

# Master 15s character coverage reels to 4K 24fps CFR from edl.json with speaker VO stem
python3 public/flores_animation_pipeline.py --edl scene_030_edl.json \
  --vo-tracks freddie=freddie_scene030_vo.wav --output scene_030_master_4k24.mp4

# Autopilot / Antigravity scene workflow (defaults to strict 4K 15.0s 24fps CFR)
npm run scene:status -- --scene 3
npm run scene:prep -- --scene 3
npm run scene:premiere -- --scene 3 --codec prores

# Run built-in Python 135-scene guardrail, COVERAGE_REELS, & PNG crop self-test
python3 public/flores_animation_pipeline.py --self-test
```

---

## Security & Hygiene Notes

- **Zero Hardcoded Secrets**: No API keys or credentials exist anywhere in source control; `.env*` files (except `.env.example`), `renders/`, and `production_drive/` outputs are gitignored, and `GEMINI_API_KEY` is read strictly server-side from `process.env` (never bundled into client Vite assets).
- **Path, Symlink & Subprocess Hardening**: `server.ts` enforces baseline security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`), rejects dot-prefixed segments and reserved workspace folders (`src`, `public`, `tests`, `dist`, `renders`, `node_modules`) in `driveRoot`, verifies real filesystem confinement via `fs.realpathSync` before reading/serving media or reference files, and safely recovers from corrupted ledger JSON files. In Python, `master_animated_clips_to_4k_24fps` and `_probe_clip_info` invoke `ffmpeg` / `ffprobe` with list `argv` (`shell=False`, `-nostdin`), validate presets against `ALLOWED_X264_PRESETS` and strict integer CRF bounds (`not isinstance(crf, bool)` and `0 <= crf <= 51`), reject reserved workspace `drive_root` folders and control characters, and write outputs via atomic `os.replace`.
- **Clean Static Assets & Dependencies**: `npm test` invokes Python with `-B` so `public/__pycache__` bytecode is never written inside Vite's static directory, `npm run clean` strips `dist/`, `renders/`, `production_drive/`, `__pycache__/`, and `.playwright-cli/`, and `bun audit` passes with 0 known dependency vulnerabilities.

---

## License

Licensed under the **Apache License, Version 2.0**. See [`LICENSE`](./LICENSE) for the full license text. All TypeScript and Python source and test files carry `SPDX-License-Identifier: Apache-2.0`.
