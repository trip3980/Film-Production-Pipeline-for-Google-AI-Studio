# Google Flow Feature-Film Studio — v2.2.0

A client-side, offline-capable **Multi-Project Feature Film Google Flow Prompt, `@Ingredient` Image Plate & Cross-Suite 24fps Editorial Studio** built on the permanent 135-scene Gold-Standard benchmark *The Me Inside of Me* (`1,914` purposeful theatrical cuts across Scenes 1–135 with 100% screenplay dialogue, `(O.S.)`, and `(V.O.)` bound) and wrapped in the **ArtCraft `storytold/craft-libs` Application Shell & Portable Rust/Tauri Desktop Host**.

Designed for writers, animation directors, and editors who want to move seamlessly from a `.fountain` screenplay and Reference Sheet Image Plates (`.png` / `.jpg` / `.webp`) to **Google Flow (`Omni Flash 1.2 · 15s · 720p Dailies` or `Veo 3.1 · 8s + Extend`)**, **Blender + Higgsfield 3D Previz**, offline **24.000 fps** editorial assembly across **Adobe Premiere Pro / CC (`xmeml` v4, CMX 3600 `.edl`, Avid `.ale`)**, **Apple Final Cut Pro / Logic Pro (`FCPXML` v1.10)**, and **ArtCraft / FilmCraft (`OpenTimelineIO` `.otio`)**, plus **4K Apple ProRes 422 LT** online mastering—with zero command-line setup, zero backend servers, and zero 5 MB `localStorage` limits.

---

## Download & Launch in 1 Click (Windows / macOS / Linux)

Non-technical filmmakers can run the studio in three ways:

1. **Native Desktop App (`storytold/craft-libs` Rust 1.95+ / Tauri v2 Host on GitHub Releases)**
   - Open the repository’s **GitHub Releases** page and download the package for your OS (compiled automatically on GitHub Actions cloud runners by `.github/workflows/release-desktop.yml` and verified on every push/PR by `.github/workflows/ci.yml`):
     - **Windows**: `Google-Flow-Film-Studio-<version>-Windows` (`.exe` NSIS / `.msi`; supports portable `./flow-studio-data/` mode with atomic `config.toml` + `.bak` recovery)
     - **macOS (`arm64` Apple Silicon & `x64` Intel)**: `Google-Flow-Film-Studio-<version>-macOS.dmg` / `.app`
     - **Linux (`x64`)**: `Google-Flow-Film-Studio-<version>-Linux-x64.AppImage` / `.deb`
   - All projects, Save Slots, and sliced `.png`/`.jpg`/`.webp` `@Ingredient` Image Plates persist automatically in your local vault via `IndexedDB` and can be backed up or moved between computers anytime via **File (Backstage) → Export Full Backup (.json)**.
2. **1-Click Local Source Launchers (No Terminal Commands Needed)**
   - Double-click `scripts/Launch-Windows.bat` (Windows), `scripts/Launch-Mac.command` (macOS), or `scripts/Launch-Linux.sh` (Linux).
3. **Google AI Studio Web Workbench**
   - Open directly inside Google AI Studio (`npm run dev` on port `3000`). 100% of 12-Trigger shot decomposition, screenplay dialogue/V.O. pacing, Deduplicated Scene Master + 6-Shot Continuity Batches, Google Flow Workspace Setup, Git-diff screenplay updates, PDF-to-PNG plate slicing, Save Slots, and cross-suite 24fps NLE exports work offline in pure Vite/TypeScript with zero API keys required.

---

## Key Capabilities in `v2.2.0`

- **Native Google Flow Workspace Optimization (`src/services/flowWorkspaceOptimizer.ts`, `GoogleFlowWorkspaceModal.tsx` — `Alt+G`)**
  - **Tab 1 — `Agent Settings & Memory`**: Credit-safe Flow Agent Defaults (`Confirm before generating: Always`, `Outputs: ×1`, `16:9`) + **3 dynamic, one-click copyable `Agent Settings -> Memory` cards** tailored to your active `ProjectPack`.
  - **Tab 2 — `Characters & Voice Lock`**: Per-look Flow `Characters` setup cards (`8-Arm Turnaround Plate` + `2x2 Facial Bust Plate` `.png`/`.jpg` on `#FAF5E8`, copyable `Character Info`, copyable `8-Second Sample Dialogue`, and `Shared Voice Group` locks across multi-outfit arcs such as `@Freddie_July_01`..`@Freddie_Sept_Watch_08`), cleanly separated from non-speaking pets (`@Flores_Cat_*`), character-free 360° rooms, vehicles, and props in Flow **`Library`**.
  - **Tab 3 — `Library @Filenames, Collections & 1:1 NLE Relink`**: Exact `@Handle <-> HandleName.png` checklist and canonical **`SC<NNN>_SH<NN>.mp4`** (`SC001_SH01.mp4`) clip naming with an automatic Flow Agent `Rename & Collection` footer step so downloaded Flow clips relink **1-to-1 with zero renaming** in Premiere Pro, Final Cut Pro, ArtCraft/FilmCraft OTIO, and Blender `.py` timelines.
  - **Tab 4 — `In-Flow Custom Tool`**: Copyable natural-language builder prompt for Google Flow’s `Tools -> Create Tool` (**Scene Batch & Continuity Slate Runner**).
- **100% Screenplay Dialogue / `(O.S.)` / `(V.O.)` Binding, `.png` Image Plates & 6-Shot Continuity Batches**
  - Connects 100% of screenplay dialogue, parentheticals, `(O.S.)`, and `(V.O.)` across all 135 scenes with automatic 1.0x natural speech pacing (`<= 30` words per 15s Omni cut; `<= 14` words on Veo 8s base + `<= 13` words on +7s Extend), inline shot dialogue editing, and explicit `[NLE V.O. Clean]` vs. `[Scratch Flow V.O.]` control.
  - Emits **Deduplicated `One-Per-Scene Master + Lean Shot Deltas`** and **6-Shot Continuity Batches** (`Batch 1 (1–6)`, `Batch 2 (7–12)`, ...) for both **Google Flow 2D** and **Blender + Higgsfield 3D Previz** whenever a scene exceeds 7 shots.
- **Cross-Suite Rational-Time Editorial Interchange (`src/lib/editorialInterchange.ts`, `craft-timeline` + `craft-aaf`)**
  - Unified integer/rational `24/1` fps composition model exporting frame-exact scene and full-film timelines (`./SC001_SH01.mp4`) for **Adobe Premiere Pro / CC (`xmeml` v4 `.xml`, CMX 3600 `.edl`, Avid `.ale`)**, **Apple Final Cut Pro / Logic Pro (`FCPXML` v1.10 `.fcpxml`)**, and **ArtCraft / FilmCraft / EffectCraft (`OpenTimelineIO` `.otio`)**, plus a 1-click **Export All Editorial Formats (.zip)** bundle.
- **Strict `storytold/artcraft` & `storytold/craft-libs` Shell (`src/craft/`, `desktop/`)**
  - Single `38px` ArtCraft top menu bar (`File · Edit · Scene · Ingredients · Export · View · Help`), flush-left collapsible `craft-ui-panels` icon rail + docked sidebar, semantic `--craft-*` design tokens (`Archivo` + `Inter` + `Geist Mono`), `prompt_box` triad shot cards, `52` dotted `craft-keymap` commands (`⌘K / Ctrl+K`), `window.flowcraft` / `window.flowStudio` host bridge, rolling 40-step Photoshop-style `IndexedDB` Undo/Redo & `craft-quit` crash recovery, atomic `.bak` `craft-settings`, and a single isolated `craft-ai-core` boundary (`src/craft/craftAiCore.ts`) for optional Gemini features.
- **Portaled Cascading Bubbles, 24-Film Stylistic Discipline Registry & Frozen Reference Sheet PDF Builder**
  - 10-category `CascadingBubbleBar` (`+ Add Bubble ▸`) with **`+ Other / Custom (Prompt + Description)`** at every menu level, IP-clean 24-Film Stylistic Discipline translation, two-pass LCS Git-diff screenplay updates (`SC003_SH01 → SC004_SH01`), non-blocking **135-Scene Render-Safety Stress-Test Auditor**, and Character/Pet & Scene/360° Reference Sheet Prompt + 100% byte-frozen Universal PDF Builder Code (`STATIC_CHARACTER_SHEET_PDF_CODE` & `STATIC_SCENE_SHEET_PDF_CODE`).

---

## Developer Commands

```bash
npm install
npm run dev        # Starts Vite studio on http://localhost:3000 (pure Node/Vite; zero cargo needed)
npm run typecheck  # Strict TypeScript verification (tsc --noEmit)
npm test           # Runs full Vitest suite (135-scene gates + Flow Workspace Setup + Craft shell + NLE sync)
npm run build      # Builds portable static bundle (base: './') into dist/
npm audit          # Verifies zero npm dependency vulnerabilities
```

## Workflow Playbook & AI Agent Skills

See [`SKILLS.md`](./SKILLS.md) (and [`AGENTS.md`](./AGENTS.md)) for the complete 6-skill production & engineering guide covering `.fountain` multi-project onboarding & Git-diff script commits, the Reference Sheet PDF -> `.png` Image Plate flywheel, 12-Trigger 5-Slot Google Flow + 6-Shot Continuity Batches, cross-suite `24.000 fps` `SC<NNN>_SH<NN>.mp4` NLE conform, safe `storytold/craft-libs` extension rules, and Native Google Flow Workspace Optimization.

## License & Attribution

Licensed under **Apache-2.0** (`LICENSE`). Includes architectural shell contracts and native desktop host integration (`desktop/`) for [`storytold/craft-libs`](https://github.com/storytold/craft-libs) (`Copyright (c) 2026 ArtCraft Team and the craft-libs contributors`, `MIT OR Apache-2.0`, pinned to `3d15e59494bf4c97e7a4d7455c7fd1e5fa4fc69f`); see [`NOTICE`](./NOTICE), [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md), and [`ATTRIBUTION.md`](./ATTRIBUTION.md).
