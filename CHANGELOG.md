# Changelog

All notable changes to **Film Production Pipeline for Google AI Studio** (*The Me Inside of Me* 135-Scene Full-Movie Director) are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
