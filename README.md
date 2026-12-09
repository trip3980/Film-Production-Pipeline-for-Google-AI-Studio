# Google Flow Feature-Film Studio — v2.2.0

A client-side, offline-capable **Multi-Project Feature Film Google Flow Prompt, `@Ingredient` & Cross-Suite 24fps Editorial Studio** built on the permanent 135-scene Gold-Standard benchmark *The Me Inside of Me* (`1,914` purposeful theatrical cuts across Scenes 1–135) and wrapped in the **ArtCraft `storytold/craft-libs` Application Shell & Portable Rust/Tauri Desktop Host**.

Designed for writers, animation directors, and editors who want to move seamlessly from a `.fountain` screenplay and Reference Sheet PDFs to **Google Flow (`Omni Flash 1.2 · 15s · 720p Dailies` or `Veo 3.1 · 8s + Extend`)**, offline **24.000 fps** editorial assembly across **Adobe Premiere Pro / CC (`xmeml` v4, CMX 3600 `.edl`, Avid `.ale`)**, **Apple Final Cut Pro / Logic Pro (`FCPXML` v1.10)**, and **ArtCraft / FilmCraft (`OpenTimelineIO` `.otio`)**, plus **4K Apple ProRes 422 LT** online mastering—with zero command-line setup, zero backend servers, and zero 5 MB `localStorage` limits.

---

## Download & Launch in 1 Click (Windows / Mac / Linux)

Non-technical filmmakers can run the studio in three ways:

1. **Zero-Install Portable Desktop App (`storytold/craft-libs` Rust/Tauri Host on GitHub Releases)**
   - Open the repository’s **GitHub Releases** page and download the portable package for your OS (compiled automatically on GitHub Actions cloud runners by `.github/workflows/build-desktop-releases.yml` whenever a `v*` tag is pushed):
     - **Windows**: `Google-Flow-Film-Studio-<version>-Windows-Portable.exe` (double-click to run; creates `./flow-studio-data/` with atomic `config.toml` + `.bak` recovery next to the executable in portable mode)
     - **macOS**: `Google-Flow-Film-Studio-<version>-macOS.dmg` / `Google-Flow-Film-Studio-<version>-macOS-App.zip`
     - **Linux**: `Google-Flow-Film-Studio-<version>-Linux-x64.AppImage`
   - All projects, Save Slots, and sliced PDF/PNG `@Ingredient` plates persist automatically in your local vault via `IndexedDB` and can be backed up or moved between computers anytime via **File (Backstage) → Export & Premiere XML → Export Full Backup (.json)**.
2. **1-Click Local Source Launchers (No Terminal Commands Needed)**
   - Double-click `scripts/Launch-Windows.bat` (Windows), `scripts/Launch-Mac.command` (macOS), or `scripts/Launch-Linux.sh` (Linux).
3. **Google AI Studio Web Workbench**
   - Open directly inside Google AI Studio (`npm run dev` on port `3000`). 100% of 12-Trigger shot decomposition, Combined Whole-Scene Prompts, Git-diff screenplay updates, PDF slicing, Save Slots, and Premiere 24fps XML exports work offline in pure Vite/TypeScript with zero API keys required.

---

## What’s New in `v2.2.0` & `v2.1.0`

- **Cross-Suite Rational-Time Editorial Interchange (`src/lib/editorialInterchange.ts`, `craft-timeline` + `craft-aaf`)**
  - Unified integer/rational `24/1` fps composition model exporting frame-exact scene and full-film timelines for **Adobe Premiere Pro / Creative Cloud (`xmeml` v4 `.xml`, CMX 3600 `.edl`, Avid `.ale`)**, **Apple Final Cut Pro / Logic Pro (`FCPXML` v1.10 `.fcpxml` with Roles & V2 connected lanes)**, and **ArtCraft / FilmCraft / EffectCraft (`OpenTimelineIO` `.otio` preserving `@Ingredients` & 5-slot prompts)**, plus a 1-click **Export All Editorial Formats (.zip)** bundle and a global Default NLE Suite selector.
- **`storytold/craft-libs` Application Shell, Undo/Redo History, Crash Recovery, Backstage & Updates (`src/craft/`, `desktop/`)**
  - **Photoshop-Style Auto-Save History, Undo / Redo & Unexpected-Quit Recovery (`craftHistoryStore.ts`, `CraftHistoryDrawer.tsx`)**: Step backward (`Ctrl+Z / ⌘Z`) or forward (`Ctrl+Shift+Z / ⌘⇧Z` / `Ctrl+Y`), or open the **History** timeline (`Alt+H`) to jump directly to any rolling IndexedDB edit state without losing work. If the app or browser ever unexpectedly quits or loses power, the `craft-quit` + `craft-atomic` session guard automatically reopens your last known project, scene, and edits on startup.
  - **macOS, Windows & Linux Downloads & `craft-update` Release Center (`craftUpdateService.ts`, `CraftBackstage.tsx`, `public/release-manifest.json`)**: Open **File → Downloads & Updates** (`Alt+D`) to check GitHub Releases for updates, view SHA-256 release manifests (`latest.json`), and download portable packages or 1-click quick-launchers for **macOS (`.dmg` / `.app.zip` / `Launch-Mac.command`)**, **Windows (`Portable .exe` / `Launch-Windows.bat`)**, and **Linux (`.AppImage` / `Launch-Linux.sh`)**.
  - **Single `38px` ArtCraft Top Bar, Collapsible `craft-ui-panels` Tool Rail & Craft Backstage (`CraftMenuBar.tsx`, `CraftToolRailSidebar.tsx`, `CraftBackstage.tsx`)**: Strictly one compact `38px` top menu bar (`File · Edit · Scene · Ingredients · Export · View · Help` + 1-click `Undo / Redo` + live Render-Safety status pill) paired with a flush-left collapsible icon rail + docked sidebar (`Scenes`, `Ingredients`, `History`, `Settings`, `Help`), where clicking **`File`** opens Craft Backstage.
  - **Portaled Cascading Bubble System, 24-Film Stylistic Discipline Registry & Dual Flow 2D + Blender/Higgsfield 3D Compiler (`src/services/bubbleCatalog.ts`, `src/services/dualPromptCompiler.ts`, `CascadingBubbleBar.tsx`)**: Interactive 10-category prompt bubbles with **`+ Other / Custom (Prompt + Description)`** at every menu level, IP-clean 24-film discipline translation, default side-by-side **Google Flow 2D** and **Blender + Higgsfield 3D Previz** copy controls (`[Scene] · [Rig] · [Cam]` micro-chips + **`Download Scene .py Blockout`**), synced Character/Pet & Scene/360° Reference Sheet Bubble Builder (keeping Section 2 Static Universal PDF Code 100% frozen), and a non-blocking **135-Scene Render-Safety Stress-Test Auditor**.
  - **Unified `craft-keymap` & `⌘K / Ctrl+K` Actions Palette (`craftKeymap.ts`, `CraftActionsPalette.tsx`)**: `47` dotted studio commands (`file.backstage`, `export.adobeXml`, `export.appleFcpxml`, `export.craftOtio`, `export.allBundle`, `edit.undo`, `edit.redo`, `edit.history`, `scene.copyCombinedPrompt`, `scene.copyAllBlender`, `scene.downloadBlenderPy`, `app.stressTestAudit`, `app.downloadsUpdates`, `app.settings`, `app.help`, etc.) that automatically strip browser-clashing chords (`Mod+W/N/T/Q/R`) in web mode and protect native text-input undo inside form fields.
  - **`craft-web-api` / `craft-web-host` Bridge & Cross-OS Export Hardening (`craftWebBridge.ts`, `src/utils/exportSafe.ts`, `src/utils/rationalTime.ts`)**: Exposes `window.flowcraft` / `window.flowStudio` (`{ request, execute, commands, docInspect, uiInspect }`) including `history.inspect`, `quit.prepare`, and outbound `?host=parent` save notifications, plus prototype-safe JSON parsing, cross-OS Windows/macOS/Linux filename sanitization, injection-safe Blender Python literals, and exact integer `24/1` fps rational time.
  - **Atomic `.bak` `craft-settings` & Interactive 5-Tab Help Center (`craftSettings.ts`, `CraftSettingsModal.tsx`, `CraftHelpModal.tsx`)**: Versioned `schema_version = 2` settings with section-isolated validation (`general_ui`, `flow_editorial` incl. `defaultNleSuite`, `ai_flags`, `pdf_memory`), double-buffered `.bak` corruption recovery banner, `config.toml` snapshot preview, `AI-MODELS` capability gate, and full `F1` Help Center + ArtCraft attribution.
- **At-a-Glance Visual Scene Breakdown Board & Single/Batch Ingredients Hub (`src/components/SceneBreakdownBoard.tsx`, `src/lib/ingredientAutoPopulator.ts`)**
  - Displays **`INT. / EXT.`**, **Primary Location & Sub-Rooms**, **Time of Day**, **Era / Story Date**, and **Scene Pacing / Lighting Mood** at the top of every scene, followed by three visual drawers (**Characters in This Scene**, **Scene / Location Plates in This Scene**, and **Props, Vehicles & Pets in This Scene**—including props bundled inside Character or Scene PDFs and `"Say Dog, See Dog"` beats).
  - **`+ Add Ingredients (Single or Batch)`** accepts 1 or 20+ `.pdf`, `.png`, or `.jpg` files at once, parses Page-1 `Look Label | Look ID | Category | Scenes | Page` index tables, crops central `#FAF5E8` artwork plates **sequentially 1 page at a time** with immediate HTML5 canvas RAM release (`canvas.width = 0; canvas.height = 0` + `page.cleanup()`), auto-wires or hot-swaps matching `lookId`/`refId` slugs in place, and stores binary `Blob`s permanently in `IndexedDB`.
- **GitHub-Commit-Style Incremental Screenplay Updates (`src/lib/projectCommitDiff.ts`)**
  - **Update Script / Git-Diff Commit** compares a revised `.fountain` / `.txt` draft against your active project using **two-pass Longest Common Subsequence (`git diff`) normalized slugline + content fingerprinting** rather than naive scene-number matching, preserving **100%** of unchanged scenes’ custom shot overrides, completion checkmarks (`SC003_SHOT01 → SC004_SHOT01`), and `@Ingredient` bindings.
- **Gemini-Chat Reference Sheet Prompt + 100% Frozen Universal PDF Builder Code (`src/lib/referenceSheetPromptBuilder.ts`)**
  - **Generate Character Sheet Prompt + Code** and **Generate Scene & 360° Sheet Prompt + Code** scan every scene where a character or location appears and pair the dynamic brief with **byte-identical frozen Python/HTML PDF builder templates** (`STATIC_CHARACTER_SHEET_PDF_CODE` and `STATIC_SCENE_SHEET_PDF_CODE`).
- **Multi-Project `ProjectPack` Onboarding, 1-Click Combined Scene Prompt & `IndexedDB` Save/Load Slots**
  - Onboard any `.fountain` / `.txt` screenplay (`1..200+` scenes) via **`+ New Film Project`**, copy an entire scene (`SHOT 01 .. SHOT NN`) in one click via **`Copy Entire Scene as One Prompt`**, append shots via **`+ Add Shot / Prompt`**, and checkpoint unlimited sessions in **`Save / Load`**.

---

## Developer Commands

```bash
npm install
npm run dev        # Starts Vite studio on http://localhost:3000 (pure Node/Vite; zero cargo needed)
npm run typecheck  # Strict TypeScript verification (tsc --noEmit)
npm test           # Runs full Vitest suite (135-scene 12-Trigger gates + Craft shell + security/timebase suite)
npm run build      # Builds portable static bundle (base: './') into dist/
```

## Workflow Playbook & AI Agent Skills

See [`SKILLS.md`](./SKILLS.md) (and [`AGENTS.md`](./AGENTS.md)) for the complete 5-skill production & engineering guide covering `.fountain` multi-project onboarding & Git-diff script commits, the closed-loop Reference Sheet PDF flywheel, the 12-Trigger 5-Slot Google Flow compiler, 24fps Premiere Pro `xmeml` -> 4K Apple ProRes 422 LT conform, and safe `storytold/craft-libs` extension rules.

## License & Attribution

Licensed under **Apache-2.0** (`LICENSE`). Includes architectural shell contracts and native desktop host integration (`desktop/`) for [`storytold/craft-libs`](https://github.com/storytold/craft-libs) (`Copyright (c) 2026 ArtCraft Team and the craft-libs contributors`, `MIT OR Apache-2.0`); see [`NOTICE`](./NOTICE) and [`ATTRIBUTION.md`](./ATTRIBUTION.md).
