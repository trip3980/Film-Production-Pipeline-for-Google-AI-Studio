# Changelog

## [2.2.0] — 2026-12-08 (Craft-Libs Shell, Ingredients Hub, Git-Diff Commits, Static Reference-Sheet PDF Code, Memory Hardening & Portable Rust/Tauri Desktop Releases)

### Added
- **`storytold/craft-libs` Application Shell, Keymap, Backstage, Web Bridge & Help Center (`src/craft/*`)**:
  - Added `craftKeymap.ts` (25 dotted commands with browser-clashing `Mod+W/N/T/Q/R` filtering in web mode and `⌘K / Ctrl+K` `CraftActionsPalette.tsx`).
  - Added `craftWebBridge.ts` exposing `window.flowcraft = { request, execute, commands, docInspect, uiInspect }` and honoring `?host=parent`, `?chrome=none|notitlebar|nofiletab`, and `?portable=1`.
  - Added `CraftMenuBar.tsx` (`File · Edit · Scene · Ingredients · View · Help`), `CraftBackstage.tsx` (`Home / Recent Projects`, `New Film Project`, `Open / Import Pack`, `Save Slots Vault`, `Export & Premiere XML`), and 5-tab `CraftHelpModal.tsx` (`F1`).
  - Added `craftSettings.ts` & `CraftSettingsModal.tsx` (`⌘, / Ctrl+,`) with `schema_version = 2`, section-isolated validation (`general_ui`, `flow_editorial`, `ai_flags`, `pdf_memory`), atomic double-buffered `.bak` corruption recovery (`LoadReport`), `config.toml` snapshot preview, `IndexedDB` storage diagnostics, and Full Studio Backup/Restore.
- **Native Rust/Tauri `storytold/craft-libs` Portable Desktop Host & Attribution (`desktop/Cargo.toml`, `desktop/src/main.rs`, `desktop/tauri.conf.json`, `NOTICE`, `ATTRIBUTION.md`, `.github/workflows/build-desktop-releases.yml`)**: Linked `storytold/craft-libs` crates (`craft-settings`, `craft-atomic`, `craft-dialogs`, `craft-quit`, `craft-flags`, `craft-update`, `craft-web-host`) with portable `./flow-studio-data/` vault + atomic `config.toml`/`.bak` mirroring, full ArtCraft attribution, and automated GitHub Actions builds for Windows Portable `.exe`, macOS `.dmg`/`.zip`, and Linux `.AppImage` while keeping Google AI Studio 100% pure Vite/TypeScript.
- **Visual Scene Breakdown Board & Single/Batch Ingredients Hub (`src/components/SceneBreakdownBoard.tsx`, `src/lib/ingredientAutoPopulator.ts`)**: Added at-a-glance scene metadata (`INT./EXT.`, primary location & sub-rooms, time of day, era, pacing/lighting mood), three visual ingredient drawers (Characters, Locations & 360° Plates, Props/Vehicles/Pets with `Attached` vs. `Missing Sheet` status and `"Say Dog, See Dog"` beat badges), Page-1 `Look Label | Look ID | Category | Scenes | Page` PDF index auto-parsing, in-place hot-swap updates without duplicates, and permanent `IndexedDB` binary `Blob` storage.
- **GitHub-Commit-Style Incremental Screenplay Diff Engine (`src/lib/projectCommitDiff.ts`)**: Added two-pass LCS (`git diff`) normalized slugline + content fingerprint alignment so inserting or deleting scenes shifts downstream scene numbers cleanly while preserving 100% of unchanged scenes’ custom shot overrides, rendered completion checkmarks, and ingredient bindings, plus optional targeted Gemini refinement strictly on modified and newly inserted scenes.
- **Gemini-Chat Reference Sheet Prompt + Frozen Universal PDF Code Builders (`src/lib/referenceSheetPromptBuilder.ts`, `src/components/ReferenceSheetPromptModal.tsx`)**: Added dynamic screenplay scanners for Character Turnarounds & Bundled Props and Character-Free Scene / `Room360Spec` 4-Wall (`N/E/S/W` + Pillow `2x2` composite) / Chair-Free POV / `#FAF5E8` Prop sheets paired with byte-identical frozen constants `STATIC_CHARACTER_SHEET_PDF_CODE` and `STATIC_SCENE_SHEET_PDF_CODE`.

## [2.1.0] — 2026-12-08 (Multi-Project Onboarding, 1-Click Whole-Scene Prompt & IndexedDB Save Slots)

### Added
- **Multi-Project `ProjectPack` Architecture (`src/types/projectPack.ts`, `src/lib/projectOnboarder.ts`, `src/components/NewProjectModal.tsx`)**: Wrapped *The Me Inside of Me* (`135 Scenes`) as the permanent Gold-Standard default `ProjectPack` and added `+ New Film Project` `.fountain` / `.txt` + PDF onboarding with 20-scene chunked optional Gemini Smart-Bible refinement.
- **1-Click Combined Whole-Scene Prompt & `+ Add Shot / Prompt` (`src/lib/googleFlowCompiler.ts`, `src/components/AddShotPromptModal.tsx`)**: Added `compileCombinedSceneFlowPrompt` (`Copy Entire Scene as One Prompt`, `.txt`, `.md`) and guided/free-form custom shot appending synced live to Premiere 24fps XML.
- **Video-Game Save/Load Slots in `IndexedDB` (`src/lib/saveSlotStore.ts`, `src/components/SaveSlotsModal.tsx`)**: Added continuous `Auto-Save`, named Save Slots (`Slot 1..3` + custom slots), and portable `.json` save slot import/export.

## [2.0.0] — 2026-12-08 (Full 135-Scene Google Flow & 12-Trigger Film-Language Edition)

### Added
- **12-Trigger Theatrical Film-Language State Machine (`src/lib/filmLanguageTriggers.ts`)**: Encoded all 7 Standard Film-Language Triggers and 5 Non-Standard Special Triggers across Scenes 1–135 (`1,914` total purposeful cuts, `14.2` cuts/scene average), closed-mouth `(V.O.)` Flow rules with Premiere `A2` markers, 3-Thing 5-Slot Google Flow cards, browser PDF `#FAF5E8` slicing, and 24fps Premiere Pro `xmeml` v4 assembly for 4K Apple ProRes 422 LT online mastering.
