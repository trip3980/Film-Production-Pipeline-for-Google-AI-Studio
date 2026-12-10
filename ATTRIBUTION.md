# Third-Party Attribution & Open-Source Credits

**Google Flow Feature-Film Studio (`v2.2.0`)** is licensed under the **Apache License, Version 2.0** (`LICENSE`). We gratefully acknowledge the upstream open-source libraries and architectural foundations integrated in this project.

---

## `storytold/craft-libs` & `storytold/artcraft` (ArtCraft / Craft Apps Ecosystem)

- **Upstream Repository**: <https://github.com/storytold/craft-libs> (pinned to `512b54355cd1418f4e8c56a3fbd7483c3c274bf3`)
- **Copyright**: `Copyright (c) 2026 ArtCraft Team and the craft-libs contributors`
- **License**: Dual-licensed under `MIT OR Apache-2.0` (`edition = "2024"`, `rust-version = "1.95"`)
- **Integration Summary**:
  - **Native Desktop Host (`desktop/`)**: Compiled on GitHub Actions cloud runners (`.github/workflows/release-desktop.yml`) for Windows (`.exe` / `.msi`), macOS (`arm64` + `x64` `.app` / `.dmg`), and Linux (`.AppImage` / `.deb`) against the 13 verified Rust workspace crates: `craft-aaf`, `craft-ai-core`, `craft-atomic`, `craft-dialogs`, `craft-flags`, `craft-mesh`, `craft-platform`, `craft-quit` (`features = ["menu"]`), `craft-settings`, `craft-timeline` (`default-features = false, features = ["xml", "otio"]`), `craft-update`, `craft-web-api`, and `craft-web-host`.
  - **Browser / Google AI Studio Shell (`src/craft/` + `src/lib/editorialInterchange.ts`)**: Implements the matching `craft-web-api` / `craft-web-host` JSON bridge (`window.flowcraft` / `window.flowStudio` exposing `{ request, execute, commands, docInspect, uiInspect }`, `?host=parent`, and `?chrome=none|notitlebar|nofiletab`), `craft-ai-core` single optional AI gateway (`src/craft/craftAiCore.ts`), `52`-command dotted action registry with web-safe chord filtering, single `38px` ArtCraft top menu bar (`File · Edit · Scene · Ingredients · Export · View · Help`), collapsible `craft-ui-panels` tool rail, Craft Backstage, `craft-settings` atomic `.bak` recovery, and rational-time `24/1` fps editorial interchange (`SC<NNN>_SH<NN>.mp4`) across Adobe (`xmeml`/EDL/ALE), Apple (`FCPXML` v1.10), and ArtCraft/FilmCraft (`.otio`).

---

## Runtime & Build Dependencies

| Project | Purpose | Upstream URL | License | Bundling / Execution |
| :--- | :--- | :--- | :--- | :--- |
| **`storytold/craft-libs`** | Desktop shell contract, atomic settings, `craft-ai-core`, Backstage, `craft-timeline`/`craft-aaf` interchange, Rust WebView host | <https://github.com/storytold/craft-libs> | `MIT OR Apache-2.0` | TypeScript modules in `src/craft/` & `src/lib/editorialInterchange.ts`; 13 Rust crates pinned in `desktop/Cargo.toml` |
| **React & React DOM (`19.x`)** | Client UI rendering & state orchestration | <https://github.com/facebook/react> | `MIT` | Bundled in Vite web build |
| **Mozilla PDF.js (`pdfjs-dist`)** | Lazy-loaded, sequential low-memory Reference Sheet PDF page rendering & Page-1 index extraction into `.png` Image Plates | <https://github.com/mozilla/pdf.js> | `Apache-2.0` | Bundled via lazy dynamic `import('pdfjs-dist')` |
| **Lucide (`lucide-react`)** | Clean vector UI iconography | <https://github.com/lucide-icons/lucide> | `ISC` | Bundled in Vite web build |
| **Google Gen AI SDK (`@google/genai`)** | Strictly optional user-triggered Gemini Smart-Bible batching & reference brief enrichment isolated in `src/craft/craftAiCore.ts` | <https://github.com/googleapis/js-genai> | `Apache-2.0` | Optional runtime SDK (zero API keys required for core studio) |
| **Vite & Tailwind CSS (`4.x`)** | Static portable asset bundling (`base: './'`) & ArtCraft semantic dark-mode studio styling | <https://github.com/vitejs/vite> | `MIT` | Build-time devDependencies |
| **Vitest** | Unit & regression test runner for 135-scene 12-Trigger gates, Google Flow Workspace Setup & Craft shell contracts | <https://github.com/vitest-dev/vitest> | `MIT` | Test-time devDependency |
| **Tauri (`2.x`)** | Lightweight cross-platform OS WebView desktop binary bundler | <https://github.com/tauri-apps/tauri> | `MIT OR Apache-2.0` | Compiled in `.github/workflows/release-desktop.yml` |
