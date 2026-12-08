# Security Summary

This document summarizes the security audit and hardening verification completed for the **Film Production Pipeline for Google AI Studio** (`v1.4.0`) before GitHub publication.

## Reviewed Files

- `/server.ts` — Express API server, Interactions API Stage 1/2 handlers, local media serving, and autopilot state/checkpoint persistence
- `/public/flores_animation_pipeline.py` — Standalone Python CLI pipeline, FFmpeg mastering, Interactions API runner, and route sanitization
- `/src/components/MovieDirectorView.tsx` — Client UI controls, API invocation helpers, and timer lifecycle management
- `/package.json`, `/.gitignore`, `/.env.example`, `/src/lib/serverSecurity.test.ts`, `/tests/test_flores_animation_pipeline.py`

## Issues Resolved

| Risk Area | File & Location | Fix Applied | Status |
| :--- | :--- | :--- | :--- |
| Reserved directory overwrite via `driveRoot` | `/server.ts` (`resolveSafeDriveRootRel`) & `/public/flores_animation_pipeline.py` (`_sanitize_drive_root`) | Blocked dot-prefixed segments (`.git`, `.env`, `.aistudio`) and reserved workspace folders (`src`, `public`, `tests`, `node_modules`, `dist`, `build`, `coverage`, `renders`, `venv`, `scripts`) | Resolved & Tested |
| Symlink escape outside media/reference roots | `/server.ts` (`isConfinedRealpath`, `resolveExistingReferenceFile`, `GET /api/render/media`, `/api/autopilot/state`) | Verified canonical target paths via `fs.realpathSync` against allowed directory roots prior to reading, probing, or serving files | Resolved & Tested |
| Unhandled crash on malformed JSON ledgers | `/server.ts` (`readJsonSafe`) | Replaced raw `JSON.parse(fs.readFileSync(...))` calls with safe confined reads and object validation returning `null` fallback | Resolved & Tested |
| Missing baseline HTTP response headers | `/server.ts` (`createAppServer`) | Added middleware setting `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` across all routes (with `x-powered-by` disabled) | Resolved & Tested |
| Interactions API parameter/status handling | `/server.ts` & `/public/flores_animation_pipeline.py` | Gated `image_size: "1K"` strictly to supported models, added `steps[].content[]` media extraction fallback in Python, passed explicit synchronous video flags, and propagated upstream `ApiError.status` codes | Resolved & Tested |
| Untracked client timer handle | `/src/components/MovieDirectorView.tsx` | Added `copyAutopilotCliTimerRef` cleanup on unmount to match sibling clipboard timer refs | Resolved |

## Safeguards Verified

- **Server-only API keys**: `GEMINI_API_KEY` is read strictly server-side from `process.env`; client bundles under `src/` contain zero API keys, zero `VITE_*` secret exposures, and zero HTML injection sinks.
- **Safe command invocation**: Local `ffmpeg` and `ffprobe` execution in both TypeScript (`execFile`) and Python (`subprocess.run`) uses argument arrays with `shell=False` and validated presets/numeric bounds.
- **Clean dependencies & repository hygiene**: `bun audit` reported `0` vulnerabilities across 244 packages; `.env*` secrets, `node_modules/`, `dist/`, `renders/`, `production_drive/`, and `__pycache__/` remain excluded by `.gitignore`.

---

## PoC Verification

### 1. Reserved Workspace Directory Block (`POST /api/autopilot/prep` & `GET /api/render/media`)

1. Start the server cleanly with `NODE_ENV=production npx tsx server.ts` (covered automatically by `src/lib/serverSecurity.test.ts` and verified live against `http://localhost:3000`).
2. Send `POST /api/autopilot/prep` with `{ "sceneNumber": 3, "driveRoot": "public" }` or `"src"` or `".git"` or `"../escape"`.
3. **Observed result**: The server rejects the request with **HTTP 400** (`driveRoot cannot target reserved workspace directory ...` / `hidden or dot-prefixed directories` / `parent directory traversal`), and no ledger files are created inside application source or static directories.

### 2. Symlink Escape Block (`GET /api/render/media`)

1. Create a temporary file outside the workspace root (`os.tmpdir()`) and place a symbolic link pointing to that external file inside `<temp_drive>/SC_003/02_KEYFRAMES/escape.png`.
2. Request `GET /api/render/media?driveRoot=<temp_drive>&path=<temp_drive>/SC_003/02_KEYFRAMES/escape.png`.
3. **Observed result**: Although lexical path resolution places the symlink inside the drive root, `isConfinedRealpath` resolves `fs.realpathSync` outside the allowed root and rejects the request with **HTTP 403** (`Media path must remain inside production drive or renders directory.`).

### 3. Corrupted Ledger Recovery (`GET /api/autopilot/state`)

1. Write malformed JSON (`{broken json`) to `SC_003/scene_checkpoint.json` and non-object JSON (`[not_object`) to `00_PROJECT_STATE/production_state.json`.
2. Request `GET /api/autopilot/state?scene=3&driveRoot=<temp_drive>`.
3. **Observed result**: `readJsonSafe` handles the malformed input safely without throwing, returning **HTTP 200** with `{ ok: true, checkpoint: null }`.
