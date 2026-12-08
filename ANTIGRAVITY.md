# Antigravity + Cloud-First Google Drive + Adobe Premiere Pro Productions Runbook (`v1.4.0`)

**Project:** `Film-Production-Pipeline-for-Google-AI-Studio`  
**Canonical Release Protocol:** `STRICT_4K_15S_24FPS_ONLY = true` (`3840x2160` UHD 16:9, SAR `1:1`, exactly `15.0s` / `360` frames, CFR `24/1`, `48 kHz` stereo audio)

---

## 1. Zero-Local-Bloat Storage (Google Drive Cloud-First)

To keep your personal computer's SSD completely light across all 135 scenes of **4K Apple ProRes 422 LT (`.mov`)** masters:

1. **Render -> Verify -> Upload -> Purge Local Temp**:
   - Antigravity renders and masters each `15.0s` Apple ProRes 422 LT (`.mov`, `-c:v prores_ks -profile:v 1 -pix_fmt yuv422p10le -c:a pcm_s16le -ar 48000`) clip into a temporary scratch directory.
   - `ffprobe` (`3840x2160`, `24/1`, `360` frames) and SHA-256 digest checks run on the scratch clip.
   - The file is uploaded directly to your Google Drive Cloud / GCS project folder (`SC_NNN/03_RAW_15S_4K_ROLLS/`), remote size & SHA-256 are confirmed, and the local temporary scratch file is immediately purged (`executeZeroLocalBloatUploadAndPurge` / `execute_zero_local_bloat_upload_and_purge`).
2. **Stream Only the Scene You're Editing**:
   - Configure Google Drive for Desktop in **"Stream files"** mode (**never `"Mirror files"`**).
   - Your entire 135-scene library lives 100% in the cloud taking zero local SSD space.
   - When cutting Scene 3 in Premiere, right-click **`SC_003` -> Available offline**, finish your cut, and switch **`SC_003` -> Online only** when done.

### Cloud-First Drive & GCS Project Layout
| Folder / Layer | Google Drive Stream Path (`${FLORES_DRIVE_ROOT}/`) | Google Cloud Storage Mirror |
|---|---|---|
| Global State Ledgers | `00_PROJECT_STATE/{production_state,director_lessons,systemic_bug_escalations}.json` | `gs://${FLORES_GCS_BUCKET}/${FLORES_GCS_PREFIX}/00_PROJECT_STATE/` |
| Feature Master Timeline | `00_FEATURE_ASSEMBLY/FEATURE_ASSEMBLY_24fps.xml` | `gs://${FLORES_GCS_BUCKET}/${FLORES_GCS_PREFIX}/00_FEATURE_ASSEMBLY/` |
| Stage 1 Keyframes | `SC_NNN/02_KEYFRAMES/<cutId>.png` | `gs://${FLORES_GCS_BUCKET}/${FLORES_GCS_PREFIX}/SC_NNN/02_KEYFRAMES/` |
| Stage 2 4K/15s ProRes LT Rolls | `SC_NNN/03_RAW_15S_4K_ROLLS/<cutId>.mov` | `gs://${FLORES_GCS_BUCKET}/${FLORES_GCS_PREFIX}/SC_NNN/03_RAW_15S_4K_ROLLS/` |
| Per-Scene Premiere Timeline | `SC_NNN/04_PREMIERE/SC<NNN>_Premiere_Timeline_24fps.xml` | `gs://${FLORES_GCS_BUCKET}/${FLORES_GCS_PREFIX}/SC_NNN/04_PREMIERE/` |
| Scene Audio Stems | `SC_NNN/05_AUDIO_STEMS/{SC<NNN>_*_VO,SC<NNN>_room_tone_foley,SC<NNN>_score_music}.wav` | `gs://${FLORES_GCS_BUCKET}/${FLORES_GCS_PREFIX}/SC_NNN/05_AUDIO_STEMS/` |

---

## 2. Adobe Premiere Pro "Productions" Workflow (Scene-by-Scene -> Feature Assembly)

Hand-building binary `.prproj` files externally is fragile across Premiere updates. This pipeline uses Adobe's industry-standard **Per-Scene FCP7 XMEML v4 + Premiere Pro "Productions"** workflow:

- **Per-Scene Drop-In (`SC<NNN>_Premiere_Timeline_24fps.xml`)**:
  - Clean relative links (`../03_RAW_15S_4K_ROLLS/<clip>.mov`, `../05_AUDIO_STEMS/<stem>.wav`) resolving identically on macOS, Windows, and Linux Google Drive Stream mounts.
  - Identical `3840x2160 @ 24fps` (`timebase=24, ntsc=FALSE`), `48 kHz` stereo audio.
  - **Locked 6-track map**: `V1` Primary cuts, `V2` Cutaways & listener reactions, `A1` Dialogue, `A2` VO, `A3` Room tone / Foley, `A4` Music.
  - **Sequential scene start timecodes**: `01:00:00:00` (Scene 1), `02:00:00:00` (Scene 2), `03:00:00:00` (Scene 3), etc.
- **One Small Project per Scene**:
  - Create one Premiere Production: **`The_Me_Inside_of_Me_Production`**.
  - Import each scene's `SC<NNN>_Premiere_Timeline_24fps.xml` into its own lightweight project (`SC001.prproj`, `SC002.prproj`, `SC003.prproj`, ...). Premiere stays fast instead of choking on 135 scenes in one `.prproj`.
- **One-Drag / Auto-Generated Feature Assembly**:
  - Either open **`00_FEATURE_ASSEMBLY.prproj`** inside the Production and drag your locked scene sequences together, **OR** run `npm run scene:assembly -- --scenes 1,2,3` (default `prores_lt`) to emit **`00_FEATURE_ASSEMBLY/FEATURE_ASSEMBLY_24fps.xml`** gated strictly by `ffprobe`.

---

## 3. Operator Commands (`npm run scene:*`)

```bash
export GEMINI_API_KEY="your-google-ai-studio-key"
export FLORES_GCS_BUCKET="flores-movie-pipeline-artifacts"
export FLORES_GCS_PREFIX="flores-feature"
export FLORES_DRIVE_ROOT="production_drive"

# 1. Inspect current scene status, asset reuse deltas, and linear queue
npm run scene:status -- --scene 3

# 2. Validate scene reference continuity & write scene checkpoint preflight
npm run scene:prep -- --scene 3

# 3. Render sequentially (1 clip at a time) or selectively re-roll a single cut
npm run scene:render -- 3
python3 -B public/flores_animation_pipeline.py --render-scene 3 --only-roll S003-C --resume

# 4. Export per-scene Premiere XML (Apple ProRes 422 LT .mov default)
npm run scene:premiere -- --scene 3 --codec prores_lt

# 5. Export combined multi-scene Feature Assembly XML (00_FEATURE_ASSEMBLY/FEATURE_ASSEMBLY_24fps.xml)
npm run scene:assembly -- --scenes 1,3 --codec prores_lt

# 6. Advance production pointer to the next scene after Premiere verification
npm run scene:next -- --scene 3
```
