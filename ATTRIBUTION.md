# Third-Party Attribution & Open-Source Credits

**Google Flow Feature-Film Studio (`v2.2.0`)** is licensed under the **Apache License, Version 2.0** (`LICENSE`). We gratefully acknowledge the upstream open-source libraries and architectural foundations integrated in this project.

---

## `storytold/craft-libs` (ArtCraft / Craft Apps Ecosystem)

- **Upstream Repository**: <https://github.com/storytold/craft-libs>
- **Copyright**: `Copyright (c) 2026 ArtCraft Team and the craft-libs contributors`
- **License**: Dual-licensed under `MIT OR Apache-2.0`
- **Integration Summary**:
  - **Native Desktop Host (`desktop/`)**: Compiled on GitHub Actions cloud runners for Windows Portable (`.exe`), macOS (`.app` / `.dmg` / `.zip`), and Linux (`.AppImage`) against the Rust workspace crates `craft-settings`, `craft-atomic`, `craft-dialogs`, `craft-quit`, `craft-flags`, `craft-update`, and `craft-web-host`.
  - **Browser / Google AI Studio Shell (`src/craft/`)**: Implements the exact `craft-web-api` / `craft-web-host` JSON bridge (`window.flowcraft` exposing `{ request, execute, commands, docInspect, uiInspect }`, `?host=parent`, and `?chrome=none|notitlebar|nofiletab`), `craft-keymap` dotted command registry with web-safe chord filtering, `craft-menu` platform-neutral menu bar, Craft Backstage (`File -> Home / New / Open / Save Slots / Export`), and `craft-settings` atomic double-buffered `.bak` recovery with section-isolated validation.

---

## Runtime & Build Dependencies

| Project | Purpose | Upstream URL | License | Bundling / Execution |
| :--- | :--- | :--- | :--- | :--- |
| **`storytold/craft-libs`** | Desktop shell contract, atomic settings, keymap, menu, Backstage, Rust WebView host | <https://github.com/storytold/craft-libs> | `MIT OR Apache-2.0` | TypeScript bridge in `src/craft/`; Rust crates linked in `desktop/Cargo.toml` |
| **React & React DOM (`19.x`)** | Client UI rendering & state orchestration | <https://github.com/facebook/react> | `MIT` | Bundled in Vite web build |
| **Mozilla PDF.js (`pdfjs-dist`)** | Lazy-loaded, sequential low-memory Reference Sheet PDF page rendering & Page-1 index extraction | <https://github.com/mozilla/pdf.js> | `Apache-2.0` | Bundled via lazy dynamic `import('pdfjs-dist')` |
| **Lucide (`lucide-react`)** | Clean vector UI iconography | <https://github.com/lucide-icons/lucide> | `ISC` | Bundled in Vite web build |
| **Google Gen AI SDK (`@google/genai`)** | Strictly optional user-triggered Gemini Smart-Bible batching & reference brief enrichment | <https://github.com/googleapis/js-genai> | `Apache-2.0` | Optional runtime SDK (zero API keys required for core studio) |
| **Vite & Tailwind CSS (`4.x`)** | Static portable asset bundling (`base: './'`) & dark-mode studio styling | <https://github.com/vitejs/vite> | `MIT` | Build-time devDependencies |
| **Vitest** | Unit & regression test runner for 135-scene 12-Trigger gates & Craft shell contracts | <https://github.com/vitest-dev/vitest> | `MIT` | Test-time devDependency |
| **Tauri (`2.x`)** | Lightweight cross-platform OS WebView desktop binary bundler | <https://github.com/tauri-apps/tauri> | `MIT OR Apache-2.0` | Compiled in `.github/workflows/build-desktop-releases.yml` |
