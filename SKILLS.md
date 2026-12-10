# SKILLS.md — Google Flow Feature-Film Studio (`v2.2.0`)

Operational & Architectural Playbook for Filmmakers, Editors, and AI Coding Agents working inside **`Film-Production-Pipeline-for-Google-AI-Studio` (`v2.2.0`)**.

---

## Architecture Snapshot

- **Permanent Gold-Standard Regression Benchmark**: *The Me Inside of Me* (`id: "the-me-inside-of-me"`, `135` scenes, `1,914` purposeful theatrical cuts averaging `14.2` cuts/scene across Act I–III, with 100% screenplay dialogue, `(O.S.)`, and `(V.O.)` bound across `113` speaking scenes and `22` silent visual scenes).
- **Client-Side Local Vault, Undo/Redo History & Crash Recovery (`IndexedDB`)**: All multi-project `ProjectPack` workspaces, Save Slots (`Slot 1..N` + continuous `Auto-Save`), rolling 40-step Photoshop-style **Auto-Save & Undo/Redo History** (`src/craft/craftHistoryStore.ts` + `CraftHistoryDrawer.tsx` with atomic `.bak` rotation), `craft-quit` unexpected-shutdown session recovery, `craft-settings` primary/`.bak` snapshots, lenient section-by-section wire decoding (`WorkspaceLoadReport` with automatic `SC001_SHOT01 -> SC001_SH01` migration), and sliced binary `.png`/`.jpg`/`.webp` `@Ingredient` Image Plate `Blob`s live in `IndexedDB` (`google_flow_film_studio_v2_2`) so large scripts and multi-sheet reference packs never hit `localStorage`’s 5 MB `QuotaExceededError`.
- **Dual Host Execution & `craft-update` OS Downloads (`storytold/craft-libs` & `storytold/artcraft`)**:
  - **Web / Google AI Studio (`npm run dev`, `npm run typecheck`, `npm test`, `npm run build`)**: 100% pure Vite + React 19 + TypeScript (`src/craft/` + `src/services/` + `src/utils/` + `src/lib/` + `src/components/`). Zero backend servers, zero `cargo` invocation in AI Studio, zero API keys required at boot, and 100% of optional `@google/genai` SDK calls isolated inside a single `craft-ai-core` module (`src/craft/craftAiCore.ts`).
  - **Portable Native Desktop & Updates (`desktop/` + `src/craft/craftUpdateService.ts` + `.github/workflows/ci.yml` + `.github/workflows/release-desktop.yml`)**: Rust 1.95+ (`edition = "2024"`, `license = "MIT OR Apache-2.0"`) Tauri v2 host linking the 13 verified `storytold/craft-libs` crates pinned to `rev = "512b54355cd1418f4e8c56a3fbd7483c3c274bf3"` (`craft-aaf`, `craft-ai-core`, `craft-atomic`, `craft-dialogs`, `craft-flags`, `craft-mesh`, `craft-platform`, `craft-quit` with `features = ["menu"]`, `craft-settings`, `craft-timeline` with `default-features = false, features = ["xml", "otio"]`, `craft-update`, `craft-web-api`, `craft-web-host`) to build Windows (`.exe` / `.msi`), macOS (`arm64` + `x64` `.dmg` / `.app`), and Linux (`.AppImage` / `.deb`) installers + SHA-256 `latest.json` release manifests on GitHub Actions tag releases (`v*`), with an in-app **Downloads & Updates** center (`File → Downloads & Updates` / `Alt+D`).

---

## Skill 1 — Multi-Project `.fountain` Screenplay Onboarding & Git-Style Script Commits

### Primary Modules
- `src/lib/projectOnboarder.ts` (`buildProjectPackFromScreenplayAndPdfs`, `refineProjectPackWithGemini`)
- `src/lib/projectCommitDiff.ts` (`commitRevisedScreenplayToProject`, `exportProjectPackAsEditableFountainText`)
- `src/components/NewProjectModal.tsx` (`+ New Film Project` & `Update Script / Git-Diff Commit`)

### End-to-End Workflow
1. **Create a New Film Project (`File -> New Film Project` or toolbar `+ New Film Project`)**:
   - Paste or upload any `.fountain`, `.txt`, `.md`, or `.spmd` screenplay (`1..200+` scenes).
   - Select a **Visual Style Lock** (e.g., `GHIBLI_1980S_2D_CEL_GOUACHE`, `LIVE_ACTION_35MM_ANAMORPHIC`, `STOP_MOTION_MINIATURE_FELT`, `NOIR_HIGH_CONTRAST_INK`, or custom style notes) and a **Camera Lock Preset** (`LOCKED_2D_MULTIPLANE` vs. `CINEMA_DOLLY_3D`).
   - Optionally attach Character & Scene Reference `.png`/`.jpg`/`.webp` Image Plates (or source `.pdf` sheets for slicing) during onboarding; `buildProjectPackFromScreenplayAndPdfs` parses every `INT./EXT.` slugline, character cue, `(V.O.)` / `(O.S.)` block, parenthetical delivery cue, chronological look shift, and tactile prop trigger deterministically in milliseconds.
   - If `AI-MODELS` is enabled in Settings and a runtime Gemini API key is configured, optional **Gemini Smart-Bible Refinement** runs via `src/craft/craftAiCore.ts` in safe 20-scene structured-JSON batches (`gemini-4-hydrogen`) without blocking deterministic offline use.
2. **Commit Script Revisions Without Losing Work (`Update Script` / `file.commitScript`)**:
   - Open **Update Script / Git-Diff Commit** to edit or upload a revised full screenplay draft.
   - `commitRevisedScreenplayToProject` runs a **two-pass Longest Common Subsequence (`git diff`) alignment**:
     - **Pass 1**: Exact normalized slugline + body content fingerprint matching.
     - **Pass 2**: High-similarity slugline + Jaccard token similarity matching to distinguish **Modified** scenes from **Inserted** + **Deleted** scenes.
   - **Downstream Shift Guarantee**: Inserting or deleting Scene 2 shifts Scene `3 -> 4` while preserving **100%** of unchanged downstream scenes’ custom Director Markup shots, rendered completion checkmarks (`SC003_SH01 -> SC004_SH01`), inline dialogue overrides, and `@Ingredient` bindings. Only modified or newly inserted scenes are re-compiled.

---

## Skill 2 — Closed-Loop Character & Scene Reference Sheet Flywheel (Image Plates `.png` / `.jpg` / `.webp` for Flow)

### Primary Modules
- `src/lib/referenceSheetPromptBuilder.ts` (`buildCharacterSheetChatPromptPackage`, `buildSceneSheetChatPromptPackage`, `STATIC_CHARACTER_SHEET_PDF_CODE`, `STATIC_SCENE_SHEET_PDF_CODE`, `enrichReferenceSheetDynamicPromptWithGemini`)
- `src/components/ReferenceSheetPromptModal.tsx` & `src/components/bubbles/CascadingBubbleBar.tsx` + `BubbleEditorPopover.tsx`
- `src/components/SceneBreakdownBoard.tsx` & `src/lib/ingredientAutoPopulator.ts` (`ingestSingleOrBatchIngredients`)

### End-to-End Workflow
1. **Generate or Create Character / Pet / Scene & 360° Reference Sheet Prompt + Frozen Universal PDF Code**:
   - In **Ingredients Hub** (or `Ingredients` menu), open **`Character Sheet + Code`** or **`Scene & 360° Sheet + Code`**, select an existing entity or click **`+ New Character / Pet Sheet`** / **`+ New Scene / 360° Room Sheet`** (e.g., `@Flores_Cat_Day_01`, `@Flores_Cat_Poses_01`, `@Flores_Cat_Night_01b`, character-free 360° rooms, or cross-scene props).
   - Customize or create visual prompt pills via the portaled **`CascadingBubbleBar` (`+ Add Bubble ▸`)** and **`+ Other / Custom (Prompt + Description)`** popover, plus interactive **Linked-Scene Bubbles (`+ Add Scene` / `× Subtract Scene`)** and **Cross-Scene Object / Prop Picker** (`hasArtistEdits`-protected and persisted in `IndexedDB` / `ProjectPack`).
   - Every generated payload has two strictly separated halves:
     - **Pane 1 — Dynamic Screenplay Brief**: Scans every linked scene (`1..N`) where the selected character, pet, prop, or location appears, compiling chronological outfits/`look_id`s (including Freddie's watchless Looks 01–04 in `SC001–SC027` vs. post-Scene-28 scratched-watch Looks), lighting clocks, `Room360Spec` 4-wall (`N/E/S/W` + `2x2` Pillow composite) character-free geometry, chair-free unobstructed POV plates, and bundled `#FAF5E8` hero props (`"Say Dog, See Dog"`).
     - **Pane 2 — Frozen Universal PDF Builder Code**: Byte-identical immutable constants (`STATIC_CHARACTER_SHEET_PDF_CODE` / `STATIC_SCENE_SHEET_PDF_CODE`) defining US Letter Landscape (`279.4mm x 215.9mm`) HTML/WeasyPrint/ReportLab layout, central `114mm` `#FAF5E8` cream artwork frame (`2px solid #C8AA6E`), zero text inside artwork frames, and the machine-readable **Page-1 Index Table**:
       `Look Label | Look ID | Category | Scenes | Page`
   - Optional **`Refine Dynamic Brief with Gemini`** enriches *only* Pane 1 via `craftAiCore` and re-attaches the frozen static code constant byte-for-byte.
2. **Export Clean Image Plates (`.png` / `.jpg` / `.webp`) for Google Flow**:
   - Because Google Flow accepts **Image Files only (`.png` / `.jpg` / `.webp`)** as visual `Characters` and `Library` Ingredients (never `.pdf` attachments), slice or drop Reference Sheet PDFs/PNGs into **`+ Add Ingredients (Single or Batch)`** (`isAllowedFlowImagePlateFile` strictly validates `.png`, `.jpg`/`.jpeg`, and `.webp` plate uploads while rejecting `.svg`/`.html`/executable uploads).
   - `ingestSingleOrBatchIngredients` lazy-loads `pdfjs-dist`, parses the Page-1 index table, crops the central `#FAF5E8` plate **sequentially 1 page at a time** (zeroing `canvas.width = 0; canvas.height = 0` and calling `page.cleanup()`), hot-swaps matching `lookId`/`refId`/`@Handle` entries in place without duplicates, and exports clean `HandleName.png` Image Plates via **`Download All Flow Image Plates (.zip)`**.

---

## Skill 3 — 12-Trigger Film-Language, Screenplay Dialogue/V.O., Cascading Bubbles & Deduplicated 6-Shot Continuity Batches

### Primary Modules
- `src/types/promptBubbles.ts`, `src/services/bubbleCatalog.ts` (10-category Cascading Bubble Catalog + 24-Film Stylistic Discipline Registry + `+ Other / Custom`), `src/services/dualPromptCompiler.ts` (`compileDualShotPromptsFromBubbles`, `compileDeduplicatedScenePacket`, `computeSixShotBatchRanges`, `buildSceneBlenderBlockoutPyScript`), `src/services/renderSafetyAuditor.ts` (`auditCompiledSceneRenderSafety`, `runFullProjectStressTestAudit`)
- `src/lib/filmLanguageTriggers.ts` (7 Standard + 5 Special Triggers + 1.0x speech word-rate splitter), `src/lib/shotDecisionEngine.ts`, `src/lib/googleFlowCompiler.ts`
- `src/components/FlowShotCard.tsx` (ArtCraft `prompt_box` triad: `prompt-editor`, `reference-deck`, `keyframes-timing`), `src/components/RenderSafetyStatusPill.tsx`, `src/components/StressTestAuditModal.tsx`, `src/components/AddShotPromptModal.tsx`

### Hard Google Flow & Dual-Compiler Production Rules
1. **12-Trigger Theatrical Coverage (`~13–16` cuts/scene) & 1.0x Natural Speech Pacing**:
   - **7 Standard Triggers** (`STD_1_VO_ACTION_EXPANSION` .. `STD_7_EMOTIONAL_BEAT_MA_CODA`) + **5 Special Triggers** (`SPC_8_FLASHBACK_AGE_SWAP` .. `SPC_12_DIEGETIC_OPTICAL_SURFACE`).
   - Long monologues automatically split at natural sentence/clause boundaries (`<= 30` spoken words per 15s Omni cut; `<= 14` words on Veo 8s base + `<= 13` words on +7s Extend) so Flow never speed-rushes dialogue.
2. **4 Explicit Audio / Dialogue States & Zero Music Bleed**:
   - `onscreen` lip-sync (`[Character] says in a [tone] voice: [clean unquoted words].`), `offscreen_os` (`From off-screen, [Speaker] calls out...`), `voiceover_vo` (`nle_clean` closed-mouth NLE A2 ADR guide vs. `scratch_flow` unseen narrator), and `silent` (`natural closed silent lips`). Every compiled Flow `AUDIO:` slot appends `no background music` and strips raw quote characters.
3. **Portaled Cascading Bubbles, 24-Film Discipline Translator & `<= 3` Image Plates Cap**:
   - Every scene and shot hydrates 10-category `PromptBubble` chips with **`+ Other / Custom (Prompt + Description)`**, IP-clean 24-Film Stylistic Discipline physical camera/lighting translation, and at most **1 Character `@Handle`** + **1–2 Scene/Prop `@Handles`** (`totalIngredientCount <= 3`).
4. **Deduplicated `One-Per-Scene Master + Lean Shot Deltas`, 6-Shot Continuity Batches & `.py` Blockout**:
   - Full-scene packets emit the shared Style/Era/Lighting/Ingredients header **once** at the top followed by lean per-shot deltas (`SHOT 01 (SC001_SH01)...`), cutting redundant prompt tokens by ~55–65%.
   - Any scene with **`> 7` shots** automatically exposes **6-Shot Continuity Batch** copy chips (`Batch 1 (1–6)`, `Batch 2 (7–12)`, `Batch 3 (13–17)`) for both **Google Flow 2D** and **Blender + Higgsfield 3D Previz**, alongside **`Download Scene .py Blockout`**.

---

## Skill 4 — Cross-Suite Offline `24.000 fps` Edit (Adobe, Apple & ArtCraft) -> 4K Apple ProRes 422 LT Online Conform

### Primary Modules
- `src/utils/rationalTime.ts` (`FPS_24`, `secondsToFrames24`, `frames24ToSmpteTimecode`, `formatSceneStartTimecode24Exact`, `formatFcpxmlRationalTime24`, `makeOtioRationalTime`, `makeOtioTimeRange`) & `src/utils/exportSafe.ts` (`formatCanonicalShotId`, `normalizeCanonicalShotId`, `migrateShotIdRecordKeys`, `normalizePosixMediaUri`, `isAllowedFlowImagePlateFile`, `sanitizeFileName`, `downloadBlobSafe`, `copyTextSafe`, `escapeXml`, `pyLiteral`, `sanitizePyDocComment`, `parseJsonSafe`, `stripSensitiveExportKeys`)
- `src/lib/editorialInterchange.ts` (`buildSceneCompositionModel`, `buildMasterCompositionModel`, `exportCompositionToAdobePremiereXml`, `exportCompositionToAppleFcpxml`, `exportCompositionToCraftOtio`, `exportCompositionToCmx3600Edl`, `exportCompositionToAvidAle`, `buildAllEditorialFormatsFileEntries`)
- `src/lib/premiereDailiesXml.ts` (`buildScenePremiereDailiesXml`, `buildMasterAssemblyPremiereXml`, `formatSceneStartTimecode24`)

### End-to-End Editorial Pipeline
1. **Canonical `SC<NNN>_SH<NN>.mp4` Dailies & Zero-Rename NLE Relink**:
   - Every clip uses the canonical ID **`SC<NNN>_SH<NN>`** (`SC001_SH01`, `SC001_SH02`, ...) and POSIX relative path **`./SC001_SH01.mp4`** identically across Google Flow Collections, Adobe Premiere Pro `xmeml` v4 / CMX 3600 `.edl` / Avid `.ale`, Apple Final Cut Pro `FCPXML` v1.10, ArtCraft / FilmCraft `OpenTimelineIO` (`.otio`), and Blender `SC<NNN>_Blender_Blockout.py` timeline markers (`SC001_SH01.mp4_CAM`).
2. **Export Exact `24.000 fps` NDF Timelines (`Export` Menu / Section 02)**:
   - Rational `24/1` fps `EditorialCompositionModel` (`3840x2160` master canvas, `0 <= in < out <= 360` handles, `V1` narrative + `V2` cutaways, `A1` lip-sync + `A2` `(V.O.)` ADR guide markers + `A3` room tone + `A4` music bed) exports cleanly in 1 click or as an **All-Suite Editorial ZIP Bundle (`.zip`)** for offline 720p cutting and 4K Apple ProRes 422 LT online conform.

---

## Skill 5 — Extending the Studio Safely (Developer & AI Agent Rules)

Whenever modifying or extending this repository, enforce every rule below:

1. **Preserve *The Me Inside of Me* Gold-Standard Benchmark (`135` Scenes / `1,914` Cuts)**:
   - Never alter or cap `public/movie_bible_135.json`, `public/reference_manifest.json`, or `src/lib/filmLanguageTriggers.ts` in ways that regress *The Me Inside of Me*’s `135` scenes, `1,914` total cuts, 100% screenplay dialogue/`(O.S.)`/`(V.O.)` binding, chronological wardrobe/wristwatch locks (`SC001–SC027` bare left wrist; `SC028+` 10th-birthday wristwatch), `<= 3` `@Ingredients` cap, or `closedMouthOnVoiceover` invariants.
2. **Respect `storytold/craft-libs` & `storytold/artcraft` Upstream Boundaries (`src/craft/` vs. `desktop/`)**:
   - **Never invent crates or npm packages, and never run `cargo` or `npm install craft-lib` inside Google AI Studio’s Node container.** Keep `package.json` 100% pure Vite/TypeScript while pinning ONLY the 13 verified `storytold/craft-libs` crates to `rev = "512b54355cd1418f4e8c56a3fbd7483c3c274bf3"` (`edition = "2024"`, `rust-version = "1.95"`, `license = "MIT OR Apache-2.0"`) in `desktop/Cargo.toml` & `desktop/src/main.rs`.
   - **Single `38px` Top Bar, ArtCraft Semantic Tokens & Portaled Z-Index Hierarchy**: Maintain strictly ONE compact `36px–40px` `CraftMenuBar`, flush-left collapsible `CraftToolRailSidebar`, semantic ArtCraft CSS tokens (`--craft-surface-canvas`, `--craft-surface-panel`, `--craft-surface-raised`, `--craft-border-hairline`, `--craft-radius-control`, `--craft-radius-popover`, `--craft-accent-primary`), `'Archivo'` + `'Inter'` + `'Geist Mono'` typography, overlay modals at `z-[9000]`, menu dropdowns at `z-[9500]`, and portaled `CascadingBubbleBar` / `BubbleEditorPopover` layers at `z-[9900]..z-[10010]`.
   - **Web-Safe Keymap (`src/craft/craftKeymap.ts`)**: All `52` dotted commands (`<group>.<action>`) must appear in `CraftActionsPalette` (`⌘K / Ctrl+K`) and `CraftMenuBar`, and pass `isWebSafeChord` (never bind `Mod+W`, `Mod+N`, `Mod+T`, `Mod+Q`, or `Mod+R` in web mode).
   - **Section-Isolated Atomic Settings, Lenient Workspace Decoding & Safe IO (`src/craft/craftSettings.ts`, `src/lib/saveSlotStore.ts`, `src/utils/exportSafe.ts`)**: Route untrusted JSON through `parseJsonSafe`, repair malformed workspace sections losslessly via `normalizeSnapshotProjectsWithReport` (`WorkspaceLoadReport`), strip credential keys on export (`stripSensitiveExportKeys`), sanitize cross-OS filenames via `downloadBlobSafe`, and escape Blender Python literals via `pyLiteral` + `sanitizePyDocComment`.
   - **Host Bridge (`src/craft/craftWebBridge.ts`)**: Keep `window.flowcraft` / `window.flowStudio` (`{ request, execute, commands, docInspect, uiInspect }`), outbound `notifyParentHostSave` for `?host=parent`, and URL flags (`?host=parent`, `?chrome=none|notitlebar|nofiletab`, `?portable=1`) intact.
3. **Browser Bundle Purity, Frozen Static PDF Code & Low-Memory PDF Discipline**:
   - Keep `STATIC_CHARACTER_SHEET_PDF_CODE` and `STATIC_SCENE_SHEET_PDF_CODE` 100% byte-frozen.
   - Never import Node-only modules (`src/lib/referenceSheetEngine.ts` or `src/lib/pngLetterboxCrop.ts`) into browser React components. Keep `pdfjs-dist` lazy-loaded (`1` page at a time with `canvas.width = 0; canvas.height = 0` in `finally`).
4. **Single `craft-ai-core` Boundary & Credential Hygiene (`src/craft/craftAiCore.ts`)**:
   - Core studio features must remain 100% offline/deterministic (`Pure, no I/O`) without any API key, and `vite.config.ts` must never inline `GEMINI_API_KEY` into static client bundles.
   - 100% of optional `@google/genai` imports and SDK calls must route exclusively through `src/craft/craftAiCore.ts` (`consent`, `connections`, `models`, `jobs`, `requests`, `history` with `AbortController` stale-scope cancellation), checking `aiModelsEnabled` (`AI-MODELS`), using `'gemini-4-hydrogen'`, and never rendering HTML `<input>` fields for API keys.
5. **Mandatory Verification Gate Before Every Commit / Release**:
   ```bash
   npx tsc --noEmit
   npm run typecheck
   npm test
   npm run build
   npm audit
   ```
   All commands must exit `0` with zero errors and zero vulnerabilities before pushing or tagging a `v*` GitHub Release.

---

## Skill 6 — Native Google Flow Workspace Optimization (`Agent Settings -> Memory`, `Characters` Voice Lock, `Library` / `Collections` 1:1 NLE Sync & `Tools`)

### Primary Modules
- `src/services/flowWorkspaceOptimizer.ts` (`buildFlowWorkspaceSetupBundle`, `FlowWorkspaceSetupBundle`)
- `src/components/GoogleFlowWorkspaceModal.tsx` (`GoogleFlowWorkspaceModal` — `Ingredients ▸ Google Flow Workspace Setup…`, `Export ▸ Google Flow Setup & Tools…`, `Alt+G`, `flow.openWorkspaceSetup`)
- `src/lib/googleFlowCompiler.ts` (`buildFlowAgentCollectionDirectiveLine`, `includeFlowAgentCollectionDirective`)

### End-to-End Google Flow Workspace Setup
1. **Tab 1 — `Agent Settings & Memory`**:
   - Configure Flow Agent Defaults to protect render credits: **`Confirm before generating: Always`**, **`Video Model: Omni Flash 1.2 (15s · 720p)`** (or **`Veo 3.1 (8s + Extend)`**), **`Orientation: Landscape (16:9)`**, **`Outputs per prompt: ×1`**.
   - Copy the **3 dynamic `Agent Settings -> Memory` cards** derived from the active `ProjectPack` (Visual Style & Aspect Lock, `<= 3` `@Ingredients` + Closed-Mouth `(V.O.)` / No-Music Audio Discipline, and Chronological Wardrobe / Wristwatch Continuity).
2. **Tab 2 — `Characters & Voice Lock` vs. `Library` Image Ingredients**:
   - Create speaking human characters in Flow **`Characters`** using the **`8-Arm Turnaround Plate`** + **`2x2 Facial Bust Plate`** (`.png` / `.jpg` on `#FAF5E8`), one-click copyable **`Character Info`**, and **`8-Second Sample Dialogue (Voice Lock)`**. Multi-outfit characters (such as `@Freddie_July_01`..`@Freddie_Sept_Watch_08`) share an explicit **`Shared Voice Group`** text block so voice timbre stays locked across wardrobe changes.
   - Upload non-speaking pets (`@Flores_Cat_*`), character-free 360° room plates, vehicles, and props into Flow **`Library`** as `.png`/`.jpg` Image Ingredients (`@Filename`) rather than speaking `Characters`.
3. **Tab 3 — `Library @Filenames, Collections & 1:1 NLE Relink`**:
   - Follow the exact `@Handle <-> HandleName.png` upload checklist and keep **`Include Flow Agent Rename & Collection Step`** enabled (`ON` by default) so every copied full-scene and 6-shot batch Flow packet appends:
     `After generating the clips above, rename each generated video SC<NNN>_SH<start> through SC<NNN>_SH<end> in chronological order and group them into Collection "SC<NNN> — <SCENE SLUGLINE>".`
   - Exported Flow `.mp4` clips (`SC001_SH01.mp4`) relink **1-to-1 with zero renaming** into Adobe Premiere Pro `.xml`/`.edl`/`.ale`, Apple Final Cut Pro `.fcpxml`, ArtCraft/FilmCraft `.otio`, and Blender `.py` camera markers.
4. **Tab 4 — `In-Flow Custom Tool` (`Tools -> Create Tool`)**:
   - Copy the natural-language **"Scene Batch & Continuity Slate Runner"** builder prompt directly into Google Flow’s `Tools -> Create Tool` panel to parse `MASTER CONTINUITY LOCK` + `SHOT NN (SC<NNN>_SH<NN>)` packets, resolve `@Handles` from `Characters` and `Library`, confirm before spending credits, and organize finished clips into scene `Collections`.
