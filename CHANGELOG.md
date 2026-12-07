# Changelog

All notable changes to **Film Production Pipeline for Google AI Studio** (*The Me Inside of Me* 135-Scene Full-Movie Director) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.3.0] - 2026-12-07

### Added
- **Multi-Line `scriptBeats` & `.fountain` Screenplay Importer**: Extended `public/movie_bible_135.json` and `ScreenplaySceneSpec` (`src/lib/movieBibleData.ts`, `public/flores_animation_pipeline.py`) with ordered multi-turn `scriptBeats` (`beatId`, `speakerId`, `speechMode`, `line`, `action`) while keeping summary fields as fallback, and added `src/lib/fountainImporter.ts` plus an interactive `.fountain` scene importer in `MovieDirectorView.tsx`.
- **Coverage-by-Character Mode (`COVERAGE_REELS` | `INTERCUT_TIMELINE`)**: Added `src/lib/coverageReelsPlanner.ts` and Python `compile_scene_coverage_reels_and_edl` (`--plan-mode COVERAGE_REELS`, `--export-edl`), grouping multi-speaker dialogue scenes into a locked 24mm Wide Master Reel, per-speaker 15s-chunked Character Coverage Reels (`len(image_references) == 1`), 1–2 silent 15s listening reaction plates per speaker, and a `1/24`s-aligned Straight-Cut Intercut EDL (`edl.json`).
- **4K 24fps `--edl` Straight-Cut Mastering & Per-Speaker `--vo-tracks`**: Extended `master_animated_clips_to_4k_24fps` (`public/flores_animation_pipeline.py`) and `buildEdlFfmpegMasteringPreview` with `--edl <edl.json>`, deduplicated source plate inputs, frame-exact `1/24`s `trim`/`atrim` slicing, continuous speaker-keyed `--vo-tracks` (`SPEAKER_ID=WAV_PATH`), and strict `1.0x` + `ONES_24FPS` (`fps=24`) locks on `onscreen_lip_sync` slices.

### Fixed
- **Single-Mention `Cast visuals:` Prompt Header (Define Once, Never Repeat)**: Updated `validateAndCompileCutPrompt` (`src/lib/pipelineRules.ts`) and `compile_15s_cut_prompt` (`public/flores_animation_pipeline.py`) to emit `Cast visuals: Name = [descriptor]; ...` once per cut instead of expanding 35-word wardrobe blocks inline 4–5 times across action/depth/timing fields or corrupting possessive location names like `"Callen's Probate Law Office"`.
- **Node 22 Production Server Entry (`server.ts`)**: Added explicit `.ts` extension on relative server imports so `npm start` (`node server.ts`) executes directly under Node 22+ native TypeScript stripping as well as `tsx server.ts`.

## [1.2.0] - 2026-12-07

### Added
- **No Cut-In Cinematography Guard (`allowCutIns: false`)**: Clamped generated coverage across all 135 scenes in TypeScript (`shotDecisionEngine.ts`, `cinematographyCompiler.ts`, `pipelineRules.ts`) and Python (`public/flores_animation_pipeline.py`) to `{WIDE (24mm), MEDIUM_WIDE (28mm), MEDIUM (35mm), MEDIUM_CLOSE (50mm)}`, folding tactile prop actions into waist/chest-up character performance shots while preserving the historical 567-cut legacy audit template untouched.
- **Anonymous Character Visual Descriptor Expansion**: Resolved `characterLookRefs` against the single-source bible (`public/movie_bible_135.json`) in `validateAndCompileCutPrompt` to expand bare character names into era-accurate visual descriptors while preserving verbatim quoted `spokenLine` dialogue.
- **Symbolic Reference Manifest & Server-Side Two-Stage `@google/genai` Runner**: Added `public/reference_manifest.json`, `src/lib/referenceManifest.ts`, `src/lib/pngLetterboxCrop.ts` (`< 28`-luma 16:9 PNG letterbox auto-cropper), Express + Vite full-stack server (`server.ts` on port `3000`), Director UI runner controls, and Python `--render-scene` enforcing strictly `len(image_references) == 1` on Stage 2 video generation.
- **Frame-Exact `1/24`s Per-Clip Trimming (`trimStartSec` / `trimEndSec` & `--trims`)**: Snapped clip in/out trims to `1/24`s frame boundaries using FFmpeg `trim`/`atrim` + `setpts=PTS-STARTPTS`/`asetpts=PTS-STARTPTS` prior to straight-cut `concat`.
- **Onscreen Lip-Sync `1.0x` Lock & Edge-to-Edge `3840x2160` Mastering**: Locked `onscreen_lip_sync` clips to `1.00x` speed (no `atempo`, bypassing `mpdecimate`) and replaced black-pad scaling with `scale=3840:2160:force_original_aspect_ratio=increase:flags=lanczos,crop=3840:2160:(iw-3840)/2:(ih-2160)/2`.
- **Single-Source 135-Scene Bible (`public/movie_bible_135.json`)**: Unified TypeScript (`src/lib/movieBibleData.ts`) and Python (`public/flores_animation_pipeline.py`) onto a single JSON source of truth.

## [1.1.0] - 2026-12-07

### Changed
- **Project Identity**: Renamed the project to **Film Production Pipeline for Google AI Studio** across metadata, HTML/OpenGraph headers, UI navigation, Python pipeline headers, and documentation.

### Added
- **Four-Book / Four-Decision Shot-Planning Model**: Grounded every shot across all 135 scenes (`src/lib/shotDecisionEngine.ts`) in four directing and storyboarding references — Nicholas T. Proferes (*Film Directing Fundamentals*), Steven D. Katz (*Film Directing Shot by Shot*), Walter Murch (*In the Blink of an Eye*), and Francis Glebas (*Directing the Story*) — evaluating (1) Dramatic Turning Point, (2) Visual Behavior Carrier (speaker vs. silent reactor vs. prop), (3) Active Frame Sufficiency, and (4) Editorial Action (`CUT` / `HOLD` / `REFRAME`).
- **Scene 038 `"Mr. Flores"` Benchmark Proof**: Authored bespoke Four-Decision evaluation across `S038-07` → `S038-08` → `S038-09` demonstrating why salesman George Fleischer's silent physical reaction (*"seems to shrink two collar sizes inside his shirt"*, PDF p. 43) requires a 50mm `MEDIUM_CLOSE` `OVER_THE_SHOULDER` cut rather than auto-framing speaker Andy Grober, holding a 24mm Wide, or cropping out his dress-shirt collar in a 65mm face Close-Up.
- **Director UI Four-Decision Breakdown**: Added the Four-Book Directing Literature strip and per-shot Four-Decision evaluation grid to `src/components/MovieDirectorView.tsx`, and included `fourDecisions` plus `timelineRateFps: 24` in exported scene JSON manifests.
- **Apache-2.0 Licensing & Documentation**: Added root `LICENSE` (Apache License 2.0), `README.md`, `CHANGELOG.md`, `"license": "Apache-2.0"` in `package.json`, and `SPDX-License-Identifier: Apache-2.0` headers across all TypeScript and Python source and test files.
- **Expanded Regression Test Suite**: Added unit tests in `src/lib/cinematographyCompiler.test.ts` covering Scene 001 1:1 `cutId` mapping, 135-scene `fourDecisions` completeness, Scene 038 non-speaker reactor framing, and multi-plate OTIO `rawPlateCapacitySec` accounting.

### Fixed
- **Scene 001 `cutId` Alignment Bug (`src/lib/shotDecisionEngine.ts`)**: Converted `SCENE_001_ANNOTATIONS` from a 16-item positional array (which lacked Cut `'00'` and shifted annotations onto mismatched cuts) into a 17-entry `Record<string, Scene001Annotation>` keyed 1:1 by immutable `cutId` (`'00'` through `'12'`), inspired by `setpixel/storyboard-fountain`.
- **Multi-Plate Manifest Capacity Bug (`src/lib/cinematographyCompiler.ts`)**: Updated `buildSceneManifestObject` so `rawPlateCapacitySec` uses `plan.generatedClipsCount * rules.clipDurationSec` instead of `cuts.length * rules.clipDurationSec` when unbroken holds span multiple 15s raw plates (inspired by `AcademySoftwareFoundation/OpenTimelineIO`).
- **React Unmount Timer Cleanup (`src/components/MovieDirectorView.tsx`)**: Replaced untracked `window.setTimeout` in `handleCopyCli` with a `useRef<number | null>` timer handle and unmount cleanup `useEffect`.
- **Validator Prop-Sync Robustness (`src/components/ValidatorLabView.tsx`)**: Added `useEffect` synchronizing `cutId`, `actionPrompt`, `spokenLine`, `speechMode`, and `refsInput` whenever `initialCut` updates while the component remains mounted.
- **CLI Flag Alignment (`src/components/MovieDirectorView.tsx`, `public/flores_animation_pipeline.py`, `README.md`)**: Aligned the Full-Movie Director's `"Copy CLI Command"` helper and `README.md` examples with canonical `--scene` and `--export-manifest` flags while retaining `--compile-scene` and `--export-scene-json` as backwards-compatible `argparse` aliases.
- **Static Asset Bytecode Leak Prevention (`package.json`, `.gitignore`)**: Configured `python3 -B` in `npm test` so importing `public/flores_animation_pipeline.py` never writes `public/__pycache__/*.pyc` files that `vite build` would otherwise copy into `dist/`, and expanded `npm run clean`.

### Removed
- **Unused Dependencies (`package.json`)**: Removed five unused packages (`express`, `dotenv`, `motion`, `autoprefixer`, `@types/express`) from this client-side Vite SPA + standalone Python CLI repository; verified `0` vulnerabilities across 261 packages via `bun audit`.
