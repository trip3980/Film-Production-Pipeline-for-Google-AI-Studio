# Antigravity + Carbon Production Handoff (`v1.4.0`)

**Project:** `Film-Production-Pipeline-for-Google-AI-Studio` (*The Me Inside of Me* — 135-Scene Animated Feature Pipeline)  
**Source Version:** `v1.4.0` (Apache-2.0)  
**Target Environment:** Google Antigravity + Carbon + Google Cloud / Google Drive (`Stream files`) + Adobe Premiere Pro Productions  

---

## 1. Current State & Honest Inventory

The **software engineering, guardrails, compilation, mastering, and security hardening** phases are complete and passing. No rendered binary video/PNG assets or `.env` secrets are bundled in source control.

### Verified Passing Checks
- **TypeScript & Server Security Suite (`npm test`):** `33 / 33` passing (`pipelineRules.test.ts`, `cinematographyCompiler.test.ts`, `referenceSheetEngine.test.ts`, `premiereAndBatch.test.ts`, `serverSecurity.test.ts`)
- **Python Pipeline Suite (`npm test`):** `18 / 18` passing (`tests/test_flores_animation_pipeline.py`) + `--self-test` (`135` scenes / `569` cuts verified)
- **Type-Check & Build:** `tsc --noEmit` (`npm run lint`) and `vite build` (`npm run build`) pass cleanly
- **Dependencies:** `bun audit` passes with `0` vulnerabilities across 244 packages
- **Security Summary & PoCs:** See [`walkthrough.md`](./walkthrough.md)

### What Exists vs. What Begins in Antigravity Production
| Layer | Current Status in Repo | Production Action Needed |
| :--- | :--- | :--- |
| Canonical Screenplay Bible | Complete (`public/movie_bible_135.json`, 135 scenes, `approvedScenes: [1, 2]`, `currentSceneNumber: 3`) | Advance `approvedScenes` via `--next-scene` as scenes lock in Premiere |
| Reference Manifest Map | Complete (`public/reference_manifest.json` mappings for rooms, characters, props) | Generate & place actual 2K/4K PNG plates under `public/references/{rooms,characters,props}/*.png` |
| Two-Stage Runner (`server.ts` + CLI) | Wired to `@google/genai` & `google-genai` Interactions API + `<28`-luma PNG auto-cropper | Set server/CLI `GEMINI_API_KEY` + optional `pip install google-genai` |
| 4K/15s/24fps Mastering & Zero-Local-Bloat | Wired to `ffmpeg`/`ffprobe` (`prores_lt` `.mov` default) + SHA-256 purge runner | Ensure local `ffmpeg` & `ffprobe` are on `PATH`; mount Drive/GCS target |
| Premiere Pro Export (`XMEML v4`) | FFprobe-gated per-scene & `FEATURE_ASSEMBLY_24fps.xml` generators verified | Export after each scene passes `COMPLETED_LOCKED` & cut in Premiere Productions |

---

## 2. Key Files Map (Single Sources of Truth)

| File | Responsibility |
| :--- | :--- |
| `public/movie_bible_135.json` | Canonical 135-scene metadata, `engineeringProtocol`, `scriptBeats`, `scenePacingMode`, cast & location specs |
| `public/reference_manifest.json` | Maps `canonicalRoomRef`, `characterLookRefs`, `canonicalPropRefs` to PNG paths under `public/references/` |
| `public/flores_animation_pipeline.py` | Standalone Python 3.10+ CLI compiler, validator, 2x2 PNG sheet compositor, checkpoint runner, `--edl` / `--premiere` exporter |
| `server.ts` | Express + Vite server (`port 3000`): path/symlink-confined `/api/render/*` and `/api/autopilot/*` routes |
| `src/lib/pipelineRules.ts` | Locked-2D rules (`allowCutIns: false`), `STRICT_4K_15S_24FPS_ONLY`, `validateVideoFfprobeSpec`, `validateAndCompileCutPrompt` |
| `src/lib/shotDecisionEngine.ts` | Four-Decision shot planner (*Proferes / Katz / Murch / Glebas*), *Juno* & *Grave of the Fireflies* lenses, canonical EDL builder |
| `src/lib/coverageReelsPlanner.ts` | `COVERAGE_REELS` planner (24mm Master + speaker 15s reels + listener plates + `1/24`s `edl.json`) |
| `src/lib/referenceSheetEngine.ts` | 1-char/1-look `#FAF5E8` turnaround specs, Anti-CAD gouache scene specs, `Room360Spec`, pure-Node 2x2 PNG grid compositor |
| `src/lib/batchRenderOrchestrator.ts` | Sequential queue (`maxVideoConcurrency = 1`), 5-step atomic `scene_checkpoint.json`, GCS/Drive storage routes |
| `src/lib/cloudDrivePurgeRunner.ts` | `Render -> ffprobe + SHA-256 -> Upload -> Purge Scratch` runner (`STREAM_FILES_NEVER_MIRROR`) |
| `src/lib/premierePackageExporter.ts` | FFprobe-gated `SC<NNN>_Premiere_Timeline_24fps.xml`, `FEATURE_ASSEMBLY_24fps.xml`, CMX3600 `.edl`, `.otio`, Markers CSV |
| `ANTIGRAVITY.md` | Day-to-day GCS, Google Drive Stream, and Premiere Pro Productions operator runbook |

---

## 3. Rules & Guardrails for Editing in Carbon

When extending or modifying the repository via Carbon inside Antigravity, **preserve these non-negotiable invariants**:

1. **Checkpoint Validation After Every Change:**
   ```bash
   npm test
   npm run lint
   python3 -B public/flores_animation_pipeline.py --self-test
   ```
   Never leave TypeScript (`src/`, `server.ts`) and Python (`public/flores_animation_pipeline.py`) out of sync—every rule, model spec, or ledger schema change must stay dual-implemented and cross-tested.
2. **Preserve Locked Production Invariants:**
   - `STRICT_4K_15S_24FPS_ONLY = true`: Never emit finished clips below `3840x2160` @ `24/1` CFR, `15.0s` (`360` frames), `48 kHz` audio unless `videoSpecOverride` is explicitly passed for a controlled test. Chain `1.0x` continuations—never slow-motion stretch an 8s clip.
   - `allowCutIns = false` default across all 135 scenes (clamped to `24mm/28mm/35mm/50mm`).
   - Strictly `len(image_references) == 1` (single Stage 1 16:9 Frame-0 PNG, auto-cropped for `<28`-luma bars) on every Stage 2 video generation call to prevent end-frame snap-back.
   - Single-mention `Cast visuals:` header per prompt; never mutate verbatim quoted dialogue or location proper nouns.
   - `maxVideoConcurrency = 1` sequential roll rendering with atomic `.tmp` -> `rename`/`os.replace` writes to `scene_checkpoint.json` and `production_state.json`.
   - `python3 -B` in automated scripts so `__pycache__` bytecode is never written inside `public/`.
3. **Preserve Path & Security Boundaries (`server.ts` & Python):**
   - Keep `resolveSafeDriveRootRel`, `RESERVED_WORKSPACE_DIRS` / `RESERVED_RELATIVE_DRIVE_DIRS`, `isConfinedRealpath`, `readJsonSafe`, and `X-Content-Type-Options: nosniff` intact.
   - Keep `GEMINI_API_KEY` strictly server-side (`process.env`); never expose keys to `src/` client code or `.env` commits.
4. **Production Server Execution on Node 22+:**
   - Keep `"start": "node server.ts"` in `package.json`, and launch production builds locally via `NODE_ENV=production NODE_OPTIONS="--import tsx" npm start` (or `NODE_ENV=production npx tsx server.ts`) so TypeScript enums and `.ts` imports resolve cleanly.

---

## 4. Production Stage Transition Sequence (Start Here)

### Phase A — Environment & Reference Sheet Bootstrap
1. Copy `.env.example` to `.env` (never commit `.env`) and populate:
   - `GEMINI_API_KEY`
   - `FLORES_GCS_BUCKET` / `FLORES_GCS_PREFIX` / `FLORES_DRIVE_ROOT` (point to your Google Drive `"Stream files"` mount or local target)
2. Verify tooling:
   ```bash
   npm install
   pip install google-genai
   ffmpeg -version && ffprobe -version
   ```
3. Generate base reference sheets referenced by `public/reference_manifest.json` (`public/references/rooms/`, `public/references/characters/`, `public/references/props/`), beginning with Scene 001 & Scene 002 locked assets (`fh-freddie-bedroom-4walls-01`, `look-freddie-17-barrio-tee-01`, `look-irene-navy-suit-01`, `look-lorene-12-travel-01`). Because Scenes 1–2 are marked `LOCKED_APPROVED`, Scene 003 reuses all 7 shared assets with `0` net-new plates needed.

### Phase B — First Supervised Production Scene (`SC_003`)
Run either via CLI (`ANTIGRAVITY.md`) or the Workbench UI (`npm run dev` on `http://localhost:3000`):
```bash
npm run scene:status -- --scene 3
npm run scene:prep -- --scene 3
npm run scene:render -- 3 --codec prores_lt
npm run scene:premiere -- --scene 3 --codec prores_lt
npm run scene:assembly -- --scenes 1,3 --codec prores_lt
npm run scene:next -- --scene 3
```
If Google Cloud Storage (`gsutil`/`storage`) remote upload is wired into Antigravity's runner, plug the upload callback into `executeZeroLocalBloatUploadAndPurge` (`cloudDrivePurgeRunner.ts`) / `execute_zero_local_bloat_upload_and_purge` (`flores_animation_pipeline.py`) so local scratch files purge immediately after remote SHA-256 verification.

---

## 5. Updating Your Existing GitHub Repository from Antigravity

Because AI Studio Build exports without `.git` history or remote credentials, sync cleanly into your existing GitHub repo from Antigravity's terminal:

```bash
# 1. Clone your existing GitHub repository into a working folder (skip if already open in Antigravity)
git clone https://github.com/<your-username>/Film-Production-Pipeline-for-Google-AI-Studio.git _gh_repo
cd _gh_repo
git checkout -b v1.4.0-sync   # or your active main/dev branch

# 2. Clean transient build/test outputs in the exported AI Studio folder first
# (inside the exported workspace): npm run clean

# 3. Sync source & docs into the cloned repo (preserving .git)
rsync -av --delete --exclude='.git' --exclude='node_modules' --exclude='.env' \
  --exclude='dist' --exclude='renders' --exclude='production_drive' \
  --exclude='__pycache__' --exclude='.playwright-cli' \
  /path/to/exported-workspace/ ./

# 4. Run full verification before committing
npm install
npm test
npm run lint
npm run build

# 5. Verify no secrets or binary outputs are staged, then commit, tag, and push
git status
git add -A
git commit -m "v1.4.0: harden server security, Gemini Interactions parity, and Antigravity/Premiere pipeline"
git tag -a v1.4.0 -m "v1.4.0 production-ready pipeline & Antigravity handoff"
git push -u origin v1.4.0-sync --tags
```
