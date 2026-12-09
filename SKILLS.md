# SKILLS.md — Google Flow Feature-Film Studio (`v2.2.0`)

Operational & Architectural Playbook for Filmmakers, Editors, and AI Coding Agents working inside **`Film-Production-Pipeline-for-Google-AI-Studio` (`v2.2.0`)**.

---

## Architecture Snapshot

- **Permanent Gold-Standard Regression Benchmark**: *The Me Inside of Me* (`id: "the-me-inside-of-me"`, `135` scenes, `1,914` purposeful theatrical cuts averaging `14.2` cuts/scene across Act I–III).
- **Client-Side Local Vault, Undo/Redo History & Crash Recovery (`IndexedDB`)**: All multi-project `ProjectPack` workspaces, Save Slots (`Slot 1..N` + continuous `Auto-Save`), rolling 40-step Photoshop-style **Auto-Save & Undo/Redo History** (`src/craft/craftHistoryStore.ts` + `CraftHistoryDrawer.tsx` with atomic `.bak` rotation), `craft-quit` unexpected-shutdown session recovery, `craft-settings` primary/`.bak` snapshots, and sliced binary PDF/PNG `@Ingredient` `Blob`s live in `IndexedDB` (`google_flow_film_studio_v2_2`) so large scripts and multi-PDF reference packs never hit `localStorage`’s 5 MB `QuotaExceededError`.
- **Dual Host Execution & `craft-update` OS Downloads (`storytold/craft-libs`)**:
  - **Web / Google AI Studio (`npm run dev`, `npm run typecheck`, `npm test`, `npm run build`)**: 100% pure Vite + React 19 + TypeScript (`src/craft/` + `src/services/` + `src/utils/` + `src/lib/` + `src/components/`). Zero backend servers, zero `cargo` invocation in AI Studio, zero API keys required at boot.
  - **Portable Native Desktop & Updates (`desktop/` + `src/craft/craftUpdateService.ts` + `.github/workflows/build-desktop-releases.yml`)**: Rust/Tauri host linking `storytold/craft-libs` (pinned `rev = "752b189a13f25f7ea34ba9961a5e628eb18c8419"` across `craft-settings`, `craft-atomic`, `craft-dialogs`, `craft-quit`, `craft-flags`, `craft-update`, `craft-web-host`, `craft-web-api`, `craft-keymap`, `craft-menu`, `craft-mesh`, `craft-timeline`, `craft-ui`, `craft-aaf`) to build Windows Portable (`.exe`), macOS (`.dmg` / `.app.zip`), and Linux (`.AppImage`) binaries + SHA-256 `latest.json` release manifests on GitHub Actions tag releases (`v*`), with an in-app **Downloads & Updates** center (`File → Downloads & Updates` / `Alt+D`).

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
   - Optionally attach Character & Scene Reference `.pdf`/`.png` files during onboarding; `buildProjectPackFromScreenplayAndPdfs` parses every `INT./EXT.` slugline, character cue, `(V.O.)` / `(O.S.)` block, chronological look shift, and tactile prop trigger deterministically in milliseconds.
   - If `AI-MODELS` is enabled in Settings and a runtime Gemini API key is configured, optional **Gemini Smart-Bible Refinement** runs in safe 20-scene structured-JSON batches (`gemini-4-hydrogen`) without blocking deterministic offline use.
2. **Commit Script Revisions Without Losing Work (`Update Script` / `file.commitScript`)**:
   - Open **Update Script / Git-Diff Commit** to edit or upload a revised full screenplay draft.
   - `commitRevisedScreenplayToProject` runs a **two-pass Longest Common Subsequence (`git diff`) alignment**:
     - **Pass 1**: Exact normalized slugline + body content fingerprint matching.
     - **Pass 2**: High-similarity slugline + Jaccard token similarity matching to distinguish **Modified** scenes from **Inserted** + **Deleted** scenes.
   - **Downstream Shift Guarantee**: Inserting or deleting Scene 2 shifts Scene `3 -> 4` while preserving **100%** of unchanged downstream scenes’ custom Director Markup shots, rendered completion checkmarks (`SC003_SHOT01 -> SC004_SHOT01`), and `@Ingredient` bindings. Only modified or newly inserted scenes are re-compiled (and optionally sent to targeted Gemini enrichment).

---

## Skill 2 — Closed-Loop Character & Scene Reference Sheet Flywheel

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
   - Optional **`Refine Dynamic Brief with Gemini`** enriches *only* Pane 1 and re-attaches the frozen static code constant byte-for-byte.
2. **Paste into Chat -> Download PDF -> Drop into `+ Add Ingredients (Single or Batch)`**:
   - Click **`Copy for Chat (Prompt + Static Code)`**, run in Gemini Chat to produce the Reference Sheet `.pdf` (or `.png` plates), and drop 1 or 20+ files at once into **`+ Add Ingredients (Single or Batch)`**.
   - `ingestSingleOrBatchIngredients` lazy-loads `pdfjs-dist`, parses the Page-1 index table, renders and auto-crops the central `#FAF5E8` plate **sequentially 1 page at a time** (immediately zeroing `canvas.width = 0; canvas.height = 0`, calling `page.cleanup()`, and destroying the PDF worker), hot-swaps matching `lookId`/`refId`/`@Handle` entries in place without duplicates, wires bundled props across all matching scenes, and persists binary `Blob`s permanently in `IndexedDB`.

---

## Skill 3 — 12-Trigger Film-Language, Cascading Bubble System & Dual Flow 2D + Blender/Higgsfield 3D Compiler

### Primary Modules
- `src/types/promptBubbles.ts`, `src/services/bubbleCatalog.ts` (10-category Cascading Bubble Catalog + 24-Film Stylistic Discipline Registry + `+ Other / Custom`), `src/services/dualPromptCompiler.ts` (`compileDualShotPromptsFromBubbles`, `buildSceneBlenderBlockoutPyScript`), `src/services/renderSafetyAuditor.ts` (`auditCompiledSceneRenderSafety`, `runFullProjectStressTestAudit`)
- `src/lib/filmLanguageTriggers.ts` (7 Standard + 5 Special Triggers), `src/lib/shotDecisionEngine.ts`, `src/lib/googleFlowCompiler.ts`
- `src/components/FlowShotCard.tsx`, `src/components/RenderSafetyStatusPill.tsx`, `src/components/StressTestAuditModal.tsx`, `src/components/AddShotPromptModal.tsx`

### Hard Google Flow & Dual-Compiler Production Rules
1. **12-Trigger Theatrical Coverage (`~13–16` cuts/scene, zero legacy 4–5 cut caps)**:
   - **7 Standard Triggers**: `STD_1_VO_ACTION_EXPANSION`, `STD_2_DIALOGUE_SHOT_REVERSE_REACTION`, `STD_3_TACTILE_PROP_INSERT`, `STD_4_SPATIAL_BLOCKING_AXIS_RESET`, `STD_5_MOTIF_BROLL_CUTAWAY`, `STD_6_POV_EYELINE_PAIR`, `STD_7_EMOTIONAL_BEAT_MA_CODA`.
   - **5 Non-Standard Special Triggers**: `SPC_8_FLASHBACK_AGE_SWAP`, `SPC_9_MATCH_CUT_GRAPHIC_BRIDGE`, `SPC_10_CRISIS_MONTAGE_ACCELERATION`, `SPC_11_CONTEMPLATIVE_HOLD_DECELERATION`, `SPC_12_DIEGETIC_OPTICAL_SURFACE`.
2. **Portaled Cascading Prompt Bubbles & 24-Film Stylistic Discipline Translator**:
   - Every scene and shot hydrates deterministic `PromptBubble` chips across 10 categories (`visual_style`, `cutting_rhythm`, `story_beat`, `camera_motion`, `film_discipline`, `character_look`, `location_set`, `prop_detail`, `lighting_palette`, `sound_vo`), with **`+ Other / Custom (Prompt + Description)`** at every cascading flyout level and reusable artist presets.
   - **24-Film Stylistic Discipline Registry**: Translates 24 classic cinema styles strictly into physical lens, staging, lighting, cutting-rhythm, and color-palette instructions—stripping 100% of external film titles, franchise names, and copyrighted character/IP tokens from compiled render prompts.
3. **`<= 3` `@Ingredients` Per Shot & Closed-Mouth `(V.O.)` Rule**:
   - At most **1 Character `@Handle`** + **1–2 Scene/Prop `@Handles`** (`totalIngredientCount <= 3`) per shot so Google Flow never suffers multi-character face-swap drift.
   - Every shot compiles into 5 deterministic Flow slots (`STYLE & MEDIUM`, `CAMERA & LENS`, `SCENE & FRAMING`, `ACTION & TIMING`, `AUDIO`) with zero `"` characters in `AUDIO:` and `closedMouthOnVoiceover: true` on `(V.O.)` cuts.
4. **Default Side-by-Side Flow 2D + Blender / Higgsfield 3D Previz & `.py` Blockout**:
   - Every shot card and scene toolbar exposes side-by-side **`Copy Flow Prompt`** and **`Copy Blender + Higgsfield`** controls (plus `[Scene] · [Rig] · [Cam]` micro-chips and **`Download Scene .py Blockout`**, generating an injection-safe `24.000 fps` Blender Python greybox room, prop, rig, and camera timeline script).
   - Non-blocking **135-Scene Render-Safety Stress-Test Auditor** (`RenderSafetyStatusPill` + `StressTestAuditModal`, `app.stressTestAudit`) audits all 135 scenes (`1,914` cuts) in 15-scene `setTimeout(0)` slices for zero forbidden tokens, `<= 3` ingredients, chronological watch continuity, and `(V.O.)` mouth discipline.

---

## Skill 4 — Cross-Suite Offline `24.000 fps` Edit (Adobe, Apple & ArtCraft) -> 4K Apple ProRes 422 LT Online Conform

### Primary Modules
- `src/utils/rationalTime.ts` (`FPS_24`, `secondsToFrames24`, `frames24ToSmpteTimecode`, `formatSceneStartTimecode24Exact`, `formatFcpxmlRationalTime24`, `makeOtioRationalTime`, `makeOtioTimeRange`) & `src/utils/exportSafe.ts` (`sanitizeFileName`, `downloadBlobSafe`, `copyTextSafe`, `escapeXml`, `pyLiteral`, `sanitizePyDocComment`, `parseJsonSafe`, `stripSensitiveExportKeys`)
- `src/lib/editorialInterchange.ts` (`buildSceneCompositionModel`, `buildMasterCompositionModel`, `exportCompositionToAdobePremiereXml`, `exportCompositionToAppleFcpxml`, `exportCompositionToCraftOtio`, `exportCompositionToCmx3600Edl`, `exportCompositionToAvidAle`, `buildAllEditorialFormatsFileEntries`)
- `src/lib/premiereDailiesXml.ts` (`buildScenePremiereDailiesXml`, `buildMasterAssemblyPremiereXml`, `formatSceneStartTimecode24` — backward-compatible wrapper around `editorialInterchange.ts`)

### End-to-End Editorial Pipeline
1. **Name & Stream 15s 720p Flow Dailies**:
   - Save each rendered 15.0s (`360`-frame @ `24.000 fps`) 720p MP4 from Google Flow using the exact button-copied daily filename (`SC001_SHOT01.mp4`, `SC001_SHOT02.mp4`, ...) into a shared local or Google Drive for Desktop streamed dailies folder.
2. **Export Exact `24.000 fps` NDF Timelines for Your Editing Suite (`Export` Menu / Section 02)**:
   - From one single rational `24/1` fps `EditorialCompositionModel` (zero floating-point drift, `3840x2160` master canvas, relative `./SC###_SHOT##.mp4` media URLs, `0 <= in < out <= 360` handles):
     - **Adobe Premiere Pro & Creative Cloud (`xmeml` v4 `.xml` + CMX 3600 `.edl` + Avid `.ale`)**: `V1` narrative + `V2` cutaways/inserts, separated audio lanes (`A1` lip-sync, `A2` `(V.O.)` ADR cues, `A3` room tone, `A4` music bed) + clip/sequence VO markers.
     - **Apple Final Cut Pro / Motion / Logic Pro (`FCPXML` v1.10 `.fcpxml`)**: `frameDuration="100/2400s"`, `<asset>` + `<media-rep kind="original-media" src="./..."/>`, `<gap>` + connected `<asset-clip lane="1">` for V2 cutaways, native Apple Roles (`dialogue`, `dialogue.vo`, `effects.roomtone`, `music`), and `<marker>` cues.
     - **ArtCraft / FilmCraft / EffectCraft & Universal (`OpenTimelineIO` `Timeline.1` `.otio`)**: Exact `RationalTime.1` (`rate: 24`) across all 6 tracks (`V1`, `V2`, `A1..A4`) with equal gap-padded frame spans plus embedded `metadata.craft` and `metadata.googleFlow` (`@Ingredients`, lens/scale, `shotPurpose`, `triggerId`, 5-slot Flow prompt).
     - **All-Suite Editorial ZIP Bundle (`Export All Editorial Formats (.zip)`)**: Packages all 5 formats for the active scene cleanly in one archive.
3. **Online 4K Apple ProRes 422 LT Master**:
   - Sequences are pre-authored at **`3840x2160` (`24.000 fps` NDF)** even while cutting lightweight 720p Flow dailies offline.
   - Once picture is locked, export at **4K UHD (`3840×2160`) Apple ProRes 422 LT (`48 kHz` uncompressed PCM)** in Premiere / Adobe Media Encoder, Apple Compressor / Final Cut Pro, or FilmCraft.

---

## Skill 5 — Extending the Studio Safely (Developer & AI Agent Rules)

Whenever modifying or extending this repository, enforce every rule below:

1. **Preserve *The Me Inside of Me* Gold-Standard Benchmark (`135` Scenes / `1,914` Cuts)**:
   - Never alter or cap `public/movie_bible_135.json`, `public/reference_manifest.json`, or `src/lib/filmLanguageTriggers.ts` in ways that regress *The Me Inside of Me*’s `135` scenes, `1,914` total cuts, chronological wardrobe/wristwatch locks (`SC001–SC027` bare left wrist; `SC028+` 10th-birthday wristwatch), `<= 3` `@Ingredients` cap, or `closedMouthOnVoiceover` invariants.
2. **Respect `storytold/craft-libs` Dual-Runtime & ArtCraft Chrome Boundaries (`src/craft/` vs. `desktop/`)**:
   - **Never run `cargo` or `npm install craft-lib` inside Google AI Studio’s Node container.** Keep `package.json` 100% pure Vite/TypeScript while maintaining native Rust crate definitions pinned to `rev = "752b189a13f25f7ea34ba9961a5e628eb18c8419"` in `desktop/Cargo.toml` & `desktop/src/main.rs`.
   - **Single `38px` Top Bar & Portaled Z-Index Hierarchy**: Maintain strictly ONE compact `36px–40px` `CraftMenuBar` (`flex-nowrap`, zero secondary header rows), flush-left collapsible `CraftToolRailSidebar`, overlay modals at `z-[9000]`, menu-bar dropdowns at `z-[9500]`, and portaled `CascadingBubbleBar` / `BubbleEditorPopover` layers at `z-[9900]..z-[10010]` so bubble popovers inside modals always render cleanly on top.
   - **Web-Safe Keymap (`src/craft/craftKeymap.ts`)**: All `47` commands must have a dotted ID (`<group>.<action>`), appear in `CraftActionsPalette` (`⌘K / Ctrl+K`) and `CraftMenuBar` (`File · Edit · Scene · Ingredients · Export · View · Help`), and pass `isWebSafeChord` (never bind `Mod+W`, `Mod+N`, `Mod+T`, `Mod+Q`, or `Mod+R` in web mode).
   - **Section-Isolated Atomic Settings & Safe IO (`src/craft/craftSettings.ts`, `src/utils/exportSafe.ts`)**: Keep `CRAFT_SETTINGS_SCHEMA_VERSION` backward-compatible, route untrusted/stored JSON through `parseJsonSafe` (recursive `__proto__`/`constructor`/`prototype` stripping), strip accidental credential keys on export (`stripSensitiveExportKeys`), sanitize cross-OS filenames (`CON`/`PRN`/`AUX`/`NUL`/`COM1..9`/`LPT1..9` + illegal path chars) via `downloadBlobSafe`, and escape Blender Python literals via `pyLiteral` (`JSON.stringify`) + `sanitizePyDocComment`.
   - **Host Bridge (`src/craft/craftWebBridge.ts`)**: Keep `window.flowcraft` / `window.flowStudio` (`{ request, execute, commands, docInspect, uiInspect }`), outbound `notifyParentHostSave` for `?host=parent`, and URL flags (`?host=parent`, `?chrome=none|notitlebar|nofiletab`, `?portable=1`) intact.
3. **Browser Bundle Purity & Low-Memory PDF Discipline**:
   - **Never import Node-only modules** (`src/lib/referenceSheetEngine.ts` or `src/lib/pngLetterboxCrop.ts`, which use `node:zlib` and `Buffer`) into browser-mounted React components or `src/lib/referenceSheetPromptBuilder.ts`.
   - Keep `pdfjs-dist` lazy-loaded (`await import('pdfjs-dist')`) inside `try/catch` + `<StudioErrorBoundary>`, render PDF pages sequentially **1 page at a time**, zero `<canvas>` dimensions (`canvas.width = 0; canvas.height = 0`) in `finally`, revoke temporary `blob:` URLs via `ObjectUrlPool`, and abort stale async work via `AbortController`.
4. **Gemini SDK & Credential Hygiene**:
   - Core studio features must remain 100% offline/deterministic without any API key (`.env.example` lists solely `GEMINI_API_KEY=`).
   - Optional `@google/genai` calls must check both `craftSettings.ai_flags.aiModelsEnabled` (`AI-MODELS`) and `resolveActiveGeminiApiKey()`, use `'gemini-4-hydrogen'` (never deprecated `gemini-1.5-*` or `gemini-2.0-*` models and never deprecated `temperature`/`topP`/`topK` configs), and never render HTML `<input>` fields asking users to paste API keys into the web UI.
5. **Mandatory Verification Gate Before Every Commit / Release**:
   ```bash
   npx tsc --noEmit
   npm run typecheck
   npm test
   npm run build
   npm audit
   ```
   All commands must exit `0` with zero errors and zero vulnerabilities before pushing or tagging a `v*` GitHub Release.
