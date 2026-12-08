# SPDX-License-Identifier: Apache-2.0
"""Unit tests for Film Production Pipeline for Google AI Studio (Python CLI)."""

from __future__ import annotations

import dataclasses
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT / "public"))

import flores_animation_pipeline as pipeline  # noqa: E402


class FloresAnimationPipelineTests(unittest.TestCase):
    def test_all_17_cuts_pass_continuity_shot_scale_and_vo_audits(self) -> None:
        self.assertEqual(len(pipeline.SCENE_01_17_CUTS), 17)
        continuity = pipeline.audit_scene_continuity(pipeline.SCENE_01_17_CUTS)
        self.assertEqual(continuity["scale_step_warnings"], [])
        self.assertEqual(continuity["voice_profile_warnings"], [])

        # Verify specific real-world fixes requested by user:
        cuts_by_id = {c.cut_id: c for c in pipeline.SCENE_01_17_CUTS}
        # Cut 04 eraser exits frame gripped in hand (never left on desk to snap back)
        self.assertEqual(cuts_by_id["04"].prop_trajectory, pipeline.PropTrajectoryMode.EXIT_FRAME_CLEAN)
        # Cut 05 tissue thrown downward off-frame bottom-right (never onto desk)
        self.assertEqual(cuts_by_id["05"].prop_trajectory, pipeline.PropTrajectoryMode.EXIT_FRAME_CLEAN)
        # Cut 06 tissue enters from off-screen top-left under real gravity (empty Frame 0)
        self.assertEqual(cuts_by_id["06"].prop_trajectory, pipeline.PropTrajectoryMode.ENTER_FROM_OFFSCREEN)
        # Cut 07 window framed past chair as medium-close so empty chair is never shown
        self.assertEqual(cuts_by_id["07"].shot_scale, pipeline.ShotScale.MEDIUM_CLOSE)
        # Cut 10C low threshold close-up for cat walk & clean exit
        self.assertEqual(cuts_by_id["10C"].prop_trajectory, pipeline.PropTrajectoryMode.EXIT_FRAME_CLEAN)
        # Cut 10D Lorene hand-puppets Aviator Snoopy in pretend flight in clean hallway
        self.assertEqual(cuts_by_id["10D"].prop_trajectory, pipeline.PropTrajectoryMode.HAND_PUPPETED_ARC)
        # Cut 11B Lorene scoops Snoopy from red suitcase and exits frame top-right
        self.assertEqual(cuts_by_id["11B"].prop_trajectory, pipeline.PropTrajectoryMode.EXIT_FRAME_CLEAN)

    def test_voiceover_continuity_external_stem_vs_inline_locked_timbre(self) -> None:
        cut09 = next(c for c in pipeline.SCENE_01_17_CUTS if c.cut_id == "09")
        # Default EXTERNAL_UNIFIED_STEM omits VO speech from video prompt so model doesn't invent a random voice
        ext_prompt = pipeline.compile_15s_cut_prompt(
            cut09,
            [cut09.single_keyframe_ref],
            pipeline.AnimationRulesConfig(
                voice_continuity_strategy=pipeline.VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM
            ),
        )
        self.assertIn("zero generated speech; continuous narrator master voice-over stem is mixed in post", ext_prompt)
        self.assertNotIn("Freddie", ext_prompt)
        self.assertNotIn("Mom says bad sinuses", ext_prompt)

        # Inline locked timbre injects Freddie's full 17yo congested vocal identity
        inline_prompt = pipeline.compile_15s_cut_prompt(
            cut09,
            [cut09.single_keyframe_ref],
            pipeline.AnimationRulesConfig(
                voice_continuity_strategy=pipeline.VoiceContinuityStrategy.INLINE_LOCKED_TIMBRE
            ),
        )
        self.assertIn("17-year-old Mexican-American teen boy", inline_prompt)
        self.assertIn("Mom says bad sinuses", inline_prompt)

        vo_sheet = pipeline.export_voiceover_script()
        self.assertEqual(len(vo_sheet["offscreen_voiceover_cues"]), 4)
        self.assertIn("you chew it.", vo_sheet["combined_freddie_master_narration"])

    def test_indoor_blowing_leaves_hallucination_is_blocked(self) -> None:
        leaf_cut = pipeline.CutAnimationSpec(
            "LEAF",
            "Bad hallway leaves",
            "fh-leaf-01",
            "Locked hallway shot with leaves blowing across the floor.",
            is_interior=True,
        )
        with self.assertRaises(pipeline.PipelineValidationError):
            pipeline.compile_15s_cut_prompt(leaf_cut, ["fh-leaf-01"])

    def test_same_room_unstepped_shot_scale_triggers_continuity_warning(self) -> None:
        c1 = pipeline.CutAnimationSpec(
            "A1", "Wide 1", "fh-a1", "Locked wide shot.", shot_scale="wide", canonical_room_ref="room-1"
        )
        c2 = pipeline.CutAnimationSpec(
            "A2", "Wide 2", "fh-a2", "Locked wide shot.", shot_scale="wide", canonical_room_ref="room-1"
        )
        audit = pipeline.audit_scene_continuity([c1, c2])
        self.assertEqual(len(audit["scale_step_warnings"]), 1)

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"),
        "ffmpeg/ffprobe not installed in environment",
    )
    def test_e2e_master_with_external_unified_vo_stem_and_cel_twos(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            silent_clip = tmp / "cut08_ac_silent.mp4"
            roomtone_clip = tmp / "cut09_meds_roomtone.mp4"
            freddie_vo_wav = tmp / "freddie_unified_vo_09.wav"
            master_out = tmp / "scene01_master_vo.mp4"

            subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=navy:s=640x360:r=24:d=0.6",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(silent_clip),
                ],
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=darkred:s=640x360:r=24:d=0.6",
                    "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=48000:duration=0.6",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-ac", "2", str(roomtone_clip),
                ],
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "sine=frequency=660:sample_rate=48000:duration=0.5",
                    str(freddie_vo_wav),
                ],
                check=True,
            )

            report = pipeline.master_animated_clips_to_4k_24fps(
                [silent_clip, roomtone_clip],
                master_out,
                preset="ultrafast",
                cel_cadence=pipeline.CelCadence.TWOS_12IN24,
                vo_tracks_by_clip_index={1: freddie_vo_wav},
            )
            self.assertTrue(master_out.is_file())
            self.assertEqual(report["width"], 3840)
            self.assertEqual(report["height"], 2160)
            self.assertEqual(report["external_vo_stems_mixed"], 1)

    def test_full_135_scene_bible_and_shot_compiler_pass_all_guardrails(self) -> None:
        self.assertEqual(len(pipeline.SCREENPLAY_135_SCENES), 135)
        scene_numbers = [s.scene_number for s in pipeline.SCREENPLAY_135_SCENES]
        self.assertEqual(scene_numbers, list(range(1, 136)))
        self.assertGreaterEqual(len(pipeline.MASTER_LOCATION_BIBLE), 25)
        self.assertGreaterEqual(len(pipeline.CHARACTER_REFERENCE_BIBLE), 30)

        # Scene 01 preserves handcrafted 17 cuts
        s1_cuts = pipeline.compile_scene_shot_list(1)
        self.assertEqual(len(s1_cuts), 17)

        # Scene 02 (Art Room) & Scene 120 (Flores Kitchen Captain's Chair) compile standardized cuts cleanly
        s2_cuts = pipeline.compile_scene_shot_list(2)
        s120_cuts = pipeline.compile_scene_shot_list(120)
        self.assertGreaterEqual(len(s2_cuts), 4)
        self.assertGreaterEqual(len(s120_cuts), 4)
        self.assertEqual(s120_cuts[0].canonical_room_ref, "fh-kitchen-4walls-01")

        # Verify shared canonical room ref across all Flores Kitchen scenes
        kitchen_scenes = [
            s.scene_number for s in pipeline.SCREENPLAY_135_SCENES if s.location_key == "fh_kitchen"
        ]
        self.assertEqual(kitchen_scenes, [6, 10, 18, 23, 101, 113, 120])

        # Audit all 135 scenes for no-cut-in clamping, anonymous descriptor expansion, and zero continuity warnings
        allowed_scales = {
            pipeline.ShotScale.WIDE,
            pipeline.ShotScale.MEDIUM_WIDE,
            pipeline.ShotScale.MEDIUM,
            pipeline.ShotScale.MEDIUM_CLOSE,
        }
        for num in range(1, 136):
            cuts = pipeline.compile_scene_shot_list(num)
            audit = pipeline.audit_scene_continuity(cuts)
            self.assertEqual(audit["scale_step_warnings"], [], f"Scene {num} had scale warnings")
            self.assertEqual(audit["voice_profile_warnings"], [], f"Scene {num} had voice warnings")
            for cut in cuts:
                self.assertIn(cut.shot_scale, allowed_scales, f"Scene {num} {cut.cut_id} emitted cut-in scale")
                self.assertNotEqual(cut.composition, "tactile_insert")
                self.assertNotIn(cut.framing_lens, {"65mm", "85mm"})
                compiled = pipeline.compile_15s_cut_prompt(cut, [cut.single_keyframe_ref])
                self.assertTrue(compiled.startswith("15-second"))
                if cut.character_look_refs:
                    self.assertEqual(compiled.count("Cast visuals:"), 1)
                if num == 30:
                    self.assertIn("Callen's Probate Law Office", compiled)
                refs = pipeline.resolve_cut_reference_files(num, cut)
                self.assertTrue(refs["room_file_path"].endswith(".png"))
                self.assertTrue(
                    refs["rendered_clip_file_path"].endswith(
                        f"SC_{num:03d}/03_RAW_15S_4K_ROLLS/{cut.cut_id}.mov"
                    )
                )

    def test_screenplay_hazard_sanitizer_neutralizes_banned_tokens(self) -> None:
        raw = (
            "WHIP PAN TO the desk. Pull back slowly as Freddie writes the words POWER TO THE PEOPLE "
            "while two Snoopy dolls sit beside indoor leaves blowing gently. DISSOLVE TO: next morning."
        )
        cleaned = pipeline.sanitize_screenplay_text_for_locked_2d(raw)
        test_cut = pipeline.CutAnimationSpec(
            "SAN-01",
            "Sanitized Cut",
            "fh-san-01",
            f"Locked medium shot. {cleaned}",
            is_interior=True,
        )
        prompt = pipeline.compile_15s_cut_prompt(test_cut, ["fh-san-01"])
        self.assertTrue(prompt.startswith("15-second"))

    def test_cli_scene_manifest_and_movie_bible_exports(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            s2_json = tmp / "scene02.json"
            s38_json = tmp / "scene38.json"
            bible_json = tmp / "movie_bible.json"
            rc1 = pipeline.main(["--scene", "2", "--export-manifest", str(s2_json)])
            rc_alias = pipeline.main(["--compile-scene", "38", "--export-scene-json", str(s38_json)])
            rc2 = pipeline.main(["--export-movie-bible", str(bible_json)])
            self.assertEqual(rc1, 0)
            self.assertEqual(rc_alias, 0)
            self.assertEqual(rc2, 0)
            self.assertTrue(s2_json.is_file())
            self.assertTrue(s38_json.is_file())
            self.assertTrue(bible_json.is_file())

    def test_cli_and_mastering_reject_invalid_preset_bool_crf_and_control_char_paths(self) -> None:
        with self.assertRaises(pipeline.PipelineValidationError):
            pipeline.master_animated_clips_to_4k_24fps(
                ["cut_00.mp4"],
                "master.mp4",
                preset="veryfast; id",
            )
        with self.assertRaises(pipeline.PipelineValidationError):
            pipeline.master_animated_clips_to_4k_24fps(
                ["cut_00.mp4"],
                "master.mp4",
                crf=True,  # bool is a subclass of int in Python and must be rejected
            )
        with self.assertRaises(pipeline.PipelineValidationError):
            pipeline.master_animated_clips_to_4k_24fps(
                ["cut_00.mp4"],
                "master.mp4\ninjected",
            )
        rc = pipeline.main(["--scene", "1", "--export-manifest", "bad\npath.json"])
        self.assertEqual(rc, 1)

    def test_v120_no_cut_in_guard_descriptor_expansion_png_crop_and_trims(self) -> None:
        # 1. Cut-in scale rejected when allow_cut_ins=False
        cut_in = pipeline.CutAnimationSpec(
            "CI-01",
            "Disallowed Cut-In",
            "fh-ci-01",
            "Locked close-up on hand turning brass key.",
            shot_scale=pipeline.ShotScale.CLOSE_UP,
            framing_lens="65mm",
            composition="tactile_insert",
        )
        with self.assertRaises(pipeline.PipelineValidationError):
            pipeline.compile_15s_cut_prompt(cut_in, ["fh-ci-01"])

        # 2. v1.3.0: Cast visuals defined strictly once per cut while quoted spoken_line stays verbatim
        cut_11a = next(c for c in pipeline.SCENE_01_17_CUTS if c.cut_id == "11A")
        prompt_11a = pipeline.compile_15s_cut_prompt(cut_11a, [cut_11a.single_keyframe_ref])
        lorene_desc = pipeline.CHARACTER_REFERENCE_BIBLE["lorene"].visual_descriptor.rstrip(".")
        esperanza_desc = pipeline.CHARACTER_REFERENCE_BIBLE["esperanza"].visual_descriptor.rstrip(".")
        self.assertEqual(prompt_11a.count("Cast visuals:"), 1)
        self.assertEqual(prompt_11a.count(lorene_desc), 1)
        self.assertEqual(prompt_11a.count(esperanza_desc), 1)
        self.assertIn('"Just the pilot one, Mama!', prompt_11a)

        # 3. 1/24s frame snapping & CLI trim parsing
        self.assertAlmostEqual(pipeline.snap_to_frame_24(0.51), 12 / 24, places=6)
        parsed_trims = pipeline.parse_cli_trims(["0=0.5:12.5", "1=:14.0"])
        self.assertAlmostEqual(parsed_trims[0][0] or 0.0, 0.5, places=6)
        self.assertAlmostEqual(parsed_trims[0][1] or 0.0, 12.5, places=6)
        self.assertIsNone(parsed_trims[1][0])
        self.assertAlmostEqual(parsed_trims[1][1] or 0.0, 14.0, places=6)

        # 4. PNG <28-luma top/bottom letterbox bar auto-cropper
        import struct
        import zlib

        def make_test_png(w: int, h: int, bar_rows: int) -> bytes:
            rows = []
            for y in range(h):
                rgb = (10, 10, 10) if (y < bar_rows or y >= h - bar_rows) else (180, 150, 110)
                rows.append(b"\x00" + bytes(rgb) * w)
            raw = b"".join(rows)

            def chunk(tag: bytes, payload: bytes) -> bytes:
                return (
                    struct.pack(">I", len(payload))
                    + tag
                    + payload
                    + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)
                )

            return (
                b"\x89PNG\r\n\x1a\n"
                + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw))
                + chunk(b"IEND", b"")
            )

        cropped_bytes, crop_meta = pipeline.auto_crop_png_letterbox_bars(make_test_png(32, 20, 3), 28)
        self.assertTrue(crop_meta["cropped"])
        self.assertEqual(crop_meta["top_rows_removed"], 3)
        self.assertEqual(crop_meta["bottom_rows_removed"], 3)
        self.assertEqual(crop_meta["cropped_height"], 14)
        self.assertTrue(cropped_bytes.startswith(b"\x89PNG\r\n\x1a\n"))

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"),
        "ffmpeg/ffprobe not installed in environment",
    )
    def test_e2e_trim_lipsync_lock_and_edge_to_edge_4k_crop(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            lipsync_clip = tmp / "cut11a_lipsync.mp4"
            master_out = tmp / "scene01_trimmed_4k.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=teal:s=640x360:r=24:d=1.0",
                    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=1.0",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-ac", "2", str(lipsync_clip),
                ],
                check=True,
            )
            report = pipeline.master_animated_clips_to_4k_24fps(
                [lipsync_clip],
                master_out,
                preset="ultrafast",
                cel_cadence=pipeline.CelCadence.ADAPTIVE_TWOS,
                motion_tighten_factor=1.08,
                clip_trims={0: (0.25, 0.75)},
                clip_speech_modes={0: pipeline.SpeechMode.ONSCREEN_LIP_SYNC},
            )
            self.assertEqual(report["width"], 3840)
            self.assertEqual(report["height"], 2160)
            # Trimmed 0.25 -> 0.75 = 0.50s, and ONSCREEN_LIP_SYNC locks speed to 1.0x + ONES_24FPS (fps=24)
            self.assertAlmostEqual(report["duration_sec"], 0.50, delta=0.08)
            self.assertIn(",fps=24,", report["filter_complex"])
            self.assertNotIn("mpdecimate", report["filter_complex"])

    def test_v130_coverage_reels_script_beats_and_edl_cli_export(self) -> None:
        s30 = pipeline.resolve_screenplay_scene(30)
        self.assertGreaterEqual(len(s30.script_beats), 8)
        self.assertEqual(pipeline.resolve_default_plan_mode(s30), pipeline.PlanMode.COVERAGE_REELS)

        bundle = pipeline.compile_scene_coverage_reels_and_edl(30)
        self.assertEqual(bundle["distinct_speaker_ids"], ["callen", "freddie"])
        self.assertEqual(bundle["wide_master_reel"]["reelType"], "WIDE_MASTER")
        self.assertEqual(len(bundle["character_reels"]), 2)
        for char_reel in bundle["character_reels"]:
            roles = [c["clipRole"] for c in char_reel["clips"]]
            self.assertIn("dialogue_chunk", roles)
            self.assertIn("listening_reaction", roles)
            for clip in char_reel["clips"]:
                self.assertEqual(len(clip["imageReferences"]), 1)

        edl = bundle["edl"]
        self.assertGreaterEqual(len(edl["events"]), len(s30.script_beats))
        for ev in edl["events"]:
            self.assertAlmostEqual(ev["inSec"] * 24, round(ev["inSec"] * 24), places=4)
            self.assertAlmostEqual(ev["outSec"] * 24, round(ev["outSec"] * 24), places=4)
            if ev["speechMode"] == pipeline.SpeechMode.ONSCREEN_LIP_SYNC.value:
                self.assertEqual(ev["motionTighten"], 1.0)
                self.assertEqual(ev["celCadence"], pipeline.CelCadence.ONES_24FPS.value)

        with tempfile.TemporaryDirectory() as tmpdir:
            edl_out = Path(tmpdir) / "scene_030_edl.json"
            manifest_out = Path(tmpdir) / "scene_030_manifest.json"
            rc = pipeline.main(
                [
                    "--scene",
                    "30",
                    "--plan-mode",
                    "COVERAGE_REELS",
                    "--export-edl",
                    str(edl_out),
                    "--export-manifest",
                    str(manifest_out),
                ]
            )
            self.assertEqual(rc, 0)
            self.assertTrue(edl_out.is_file())
            self.assertTrue(manifest_out.is_file())

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"),
        "ffmpeg/ffprobe not installed in environment",
    )
    def test_v130_e2e_edl_mastering_1_24s_slices_lipsync_lock_and_speaker_vo_tracks(self) -> None:
        import json

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = Path(tmpdir)
            master_plate = tmp / "S030-MASTER-C00.mp4"
            callen_plate = tmp / "S030-CALLEN-C00.mp4"
            freddie_plate = tmp / "S030-FREDDIE-C00.mp4"
            freddie_vo = tmp / "freddie_vo_master.wav"
            edl_path = tmp / "scene_030_mini_edl.json"
            out_mp4 = tmp / "scene_030_edl_master_4k.mp4"

            for clip_p, color_name, freq in (
                (master_plate, "darkslateblue", 180),
                (callen_plate, "darkolivegreen", 320),
                (freddie_plate, "saddlebrown", 420),
            ):
                subprocess.run(
                    [
                        "ffmpeg", "-nostdin", "-y", "-v", "error",
                        "-f", "lavfi", "-i", f"color=c={color_name}:s=640x360:r=24:d=2.0",
                        "-f", "lavfi", "-i", f"sine=frequency={freq}:sample_rate=48000:duration=2.0",
                        "-c:v", "libx264", "-pix_fmt", "yuv420p",
                        "-c:a", "aac", "-ac", "2", str(clip_p),
                    ],
                    check=True,
                )

            subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "sine=frequency=660:sample_rate=48000:duration=1.5",
                    str(freddie_vo),
                ],
                check=True,
            )

            mini_edl = {
                "version": "1.3.0",
                "planMode": "COVERAGE_REELS",
                "sceneNumber": 30,
                "fps": 24,
                "resolution": "3840x2160",
                "events": [
                    {
                        "editIndex": 0,
                        "beatId": "S030-B01",
                        "sliceRole": "master_establish",
                        "reelId": "S030-REEL-MASTER",
                        "clipIndex": 0,
                        "globalClipIndex": 0,
                        "clipId": "S030-MASTER-C00",
                        "clipFile": str(master_plate),
                        "inSec": 0.0,
                        "outSec": 0.5,
                        "speakerId": None,
                        "speechMode": "silent",
                    },
                    {
                        "editIndex": 1,
                        "beatId": "S030-B02",
                        "sliceRole": "spoken_turn",
                        "reelId": "S030-REEL-CALLEN",
                        "clipIndex": 0,
                        "globalClipIndex": 1,
                        "clipId": "S030-CALLEN-C00",
                        "clipFile": str(callen_plate),
                        "inSec": 0.25,
                        "outSec": 0.75,
                        "speakerId": "callen",
                        "speechMode": "onscreen_lip_sync",
                    },
                    {
                        "editIndex": 2,
                        "beatId": "S030-B03",
                        "sliceRole": "spoken_turn",
                        "reelId": "S030-REEL-FREDDIE",
                        "clipIndex": 0,
                        "globalClipIndex": 2,
                        "clipId": "S030-FREDDIE-C00",
                        "clipFile": str(freddie_plate),
                        "inSec": 0.5,
                        "outSec": 1.0,
                        "speakerId": "freddie",
                        "speechMode": "offscreen_voiceover",
                    },
                ],
            }
            edl_path.write_text(json.dumps(mini_edl, indent=2), encoding="utf-8")

            rc = pipeline.main(
                [
                    "--edl",
                    str(edl_path),
                    "--output",
                    str(out_mp4),
                    "--preset",
                    "ultrafast",
                    "--cel-cadence",
                    "adaptive_twos",
                    "--motion-tighten",
                    "1.08",
                    "--vo-tracks",
                    f"freddie={freddie_vo}",
                ]
            )
            self.assertEqual(rc, 0)
            self.assertTrue(out_mp4.is_file())

            report = pipeline.master_animated_clips_to_4k_24fps(
                edl=edl_path,
                output_path=out_mp4,
                preset="ultrafast",
                cel_cadence=pipeline.CelCadence.ADAPTIVE_TWOS,
                motion_tighten_factor=1.08,
                vo_tracks_by_speaker={"freddie": freddie_vo},
            )
            self.assertEqual(report["width"], 3840)
            self.assertEqual(report["height"], 2160)
            self.assertEqual(report["edl_event_count"], 3)
            self.assertEqual(report["external_vo_stems_mixed"], 1)
            # Event 1 (onscreen_lip_sync) must lock to 1.0x + fps=24 (no PTS/1.0800, no mpdecimate)
            v1_chain = next(
                c for c in report["filter_complex"].split(";") if c.endswith("[v1]")
            )
            self.assertIn(",fps=24,", v1_chain)
            self.assertNotIn("PTS/1.0800", v1_chain)
            self.assertNotIn("mpdecimate", v1_chain)

    def test_v131_fireflies_lens_3stage_rolls_pacing_modes_and_pov_physics_guards(self) -> None:
        # 1. Dual editorial lenses (Juno + Grave of the Fireflies) with honest non-fabricated timecodes
        self.assertEqual(pipeline.PIPELINE_VERSION, "1.4.0")
        self.assertEqual(len(pipeline.EDITORIAL_REFERENCE_MODELS), 2)
        for model in pipeline.EDITORIAL_REFERENCE_MODELS.values():
            for pat in model["editorialPatterns"]:
                self.assertTrue(
                    pat["editorialInterpretation"].startswith("Editorial Interpretation:")
                )

        # 2. Flight 245 Scene 14 6-shot CRISIS_MONTAGE fragmentation (zero cut-ins, pilot beagle memory object)
        s14_cuts = pipeline.compile_scene_shot_list(14, allow_cut_ins=False)
        self.assertEqual(len(s14_cuts), 6)
        for c in s14_cuts:
            self.assertNotIn(
                c.shot_scale,
                (pipeline.ShotScale.CLOSE_UP, pipeline.ShotScale.EXTREME_CLOSE),
            )
            self.assertNotEqual(c.composition, "tactile_insert")
            prompt = pipeline.compile_15s_cut_prompt(c, [c.single_keyframe_ref])
            self.assertTrue(prompt.startswith("15-second "))
        self.assertTrue(
            any(c.reference_highlight_ref == "fh-aviator-snoopy-01" for c in s14_cuts)
        )

        # 3. Continuous 15s 3-stage rolls, 6-12f handles, non-overlapping multi-slice reuse, and pacing bounds
        for scene_num, min_s, max_s in ((30, 2.5, 6.5), (14, 1.5, 3.5), (15, 1.5, 3.5), (18, 8.0, 14.5)):
            reels = pipeline.compile_scene_coverage_reels_and_edl(scene_num)
            if scene_num == 30:
                self.assertEqual(len(reels["wide_master_reel"]["clips"]), 1)
                self.assertGreaterEqual(len(reels["edl"]["multiSliceClipIds"]), 1)
            by_clip: dict[str, list[tuple[float, float]]] = {}
            for ev in reels["edl"]["events"]:
                self.assertGreaterEqual(ev["durationSec"], min_s - 1e-4)
                self.assertLessEqual(ev["durationSec"], max_s + 1e-4)
                self.assertGreaterEqual(ev["inSec"], 0.25 - 1e-4)
                self.assertLessEqual(ev["outSec"], 14.75 + 1e-4)
                self.assertGreaterEqual(ev["handleHeadFrames"], 6)
                self.assertGreaterEqual(ev["handleTailFrames"], 6)
                by_clip.setdefault(ev["clipId"], []).append((ev["inSec"], ev["outSec"]))
            for cid, windows in by_clip.items():
                ordered = sorted(windows, key=lambda p: p[0])
                for idx in range(1, len(ordered)):
                    self.assertGreaterEqual(
                        ordered[idx][0],
                        ordered[idx - 1][1] - 1e-4,
                        f"Overlapping slices on {cid}: {ordered}",
                    )

        # 4. Empty-Chair POV guard, Completed-Movement Physics guard, and Purposeful Bridge Cutaway guard
        base_cut07 = next(c for c in pipeline.SCENE_01_17_CUTS if c.cut_id == "07")
        bad_chair_cut = dataclasses.replace(
            base_cut07,
            cut_id="07_BAD_CHAIR",
            action_prompt="Locked 24mm room cutaway showing an empty wooden desk chair beside the sunlit bedroom desk.",
            frame0_plate_rule="Frame 0 shows the bedroom desk and chair.",
        )
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "Empty-Chair POV Continuity Guard"):
            pipeline.compile_15s_cut_prompt(bad_chair_cut, [bad_chair_cut.single_keyframe_ref])

        memorial_chair_cut = dataclasses.replace(
            base_cut07,
            cut_id="18_CAPTAINS_CHAIR",
            action_prompt="Locked 35mm living room cutaway holding on Jose's empty Captain's Chair and untouched newspaper.",
            frame0_plate_rule="Frame 0 holds Jose's empty Captain's Chair in memorial silence.",
        )
        self.assertTrue(
            pipeline.compile_15s_cut_prompt(
                memorial_chair_cut, [memorial_chair_cut.single_keyframe_ref]
            ).startswith("15-second ")
        )

        base_cut06 = next(c for c in pipeline.SCENE_01_17_CUTS if c.cut_id == "06")
        bad_toss_cut = dataclasses.replace(
            base_cut06,
            cut_id="06_BAD_TOSS",
            action_prompt="Freddie crumples the tissue and tosses the tissue ball into the air above the desk.",
            prop_trajectory=pipeline.PropTrajectoryMode.STATIC_IN_PLACE,
        )
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "Completed-Movement Physics Guard"):
            pipeline.compile_15s_cut_prompt(bad_toss_cut, [bad_toss_cut.single_keyframe_ref])

        unmotivated_motif_cut = dataclasses.replace(
            base_cut07,
            cut_id="07_UNMOTIVATED",
            cutaway_tier=pipeline.CutawayTier.OPTIONAL_MOTIF,
            say_see_trigger=None,
            bridge_purpose=None,
        )
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "Purposeful Bridge Cutaway Guard"):
            pipeline.compile_15s_cut_prompt(
                unmotivated_motif_cut, [unmotivated_motif_cut.single_keyframe_ref]
            )

    def test_phase1_4k_15s_24fps_deliverable_gate_and_prompt_locks(self) -> None:
        self.assertTrue(pipeline.STRICT_4K_15S_24FPS_ONLY)

        # 1. ffprobe deliverable validator rejects 720p/1080p/8s/10s/30fps & accepts 3840x2160 24/1 360f 15.0s
        ok_gate = pipeline.validate_video_ffprobe_spec(
            {
                "width": 3840,
                "height": 2160,
                "rFrameRate": "24/1",
                "nbFrames": 360,
                "durationSec": 15.0,
                "sampleRateHz": 48000,
            }
        )
        self.assertTrue(ok_gate["valid"])
        self.assertEqual(ok_gate["status"], "COMPLETED_LOCKED")

        bad_gate = pipeline.validate_video_ffprobe_spec(
            {
                "width": 1280,
                "height": 720,
                "rFrameRate": "30/1",
                "nbFrames": 240,
                "durationSec": 8.0,
                "sampleRateHz": 44100,
            }
        )
        self.assertFalse(bad_gate["valid"])
        self.assertEqual(bad_gate["status"], "FAILED_SPEC_GATE")
        self.assertEqual(len(bad_gate["errors"]), 5)

        self.assertEqual(
            pipeline.clamp_premiere_in_out_frames(6, 420, 360),
            (6, 360),
        )
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "360 required"):
            pipeline.clamp_premiere_in_out_frames(0, 240, 240)
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "Duplicate cut_id"):
            pipeline.assert_linear_chronological_order(["S003-A", "S003-A"])

        # 2. Raw turnaround / 4-wall / prop sheet blocked at Stage 2 image_references
        sample_cut = pipeline.compile_scene_shot_list(3, allow_cut_ins=False)[0]
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "SHOT_FIRST_FRAME_KEYFRAME"):
            pipeline.compile_15s_cut_prompt(sample_cut, ["public/references/rooms/art_room_2x2_grid.png"])

        # 3. Slow-mo & self-drawing guards + multiplane/negative surface/foley locks
        slomo_cut = dataclasses.replace(
            sample_cut,
            action_prompt="Locked 35mm shot in slow-motion 0.5x speed stretching 8s to 15s.",
        )
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "No Slow-Motion Generation Guard"):
            pipeline.compile_15s_cut_prompt(slomo_cut, ["renders/scene_003/keyframes/S003-A_frame0.png"])

        self_draw_cut = dataclasses.replace(
            sample_cut,
            action_prompt="Locked 35mm shot where the canvas draws itself as strokes appear without a hand.",
        )
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "Single Micro-Stroke Insert Choreography Lock"):
            pipeline.compile_15s_cut_prompt(self_draw_cut, ["renders/scene_003/keyframes/S003-A_frame0.png"])

        charcoal_cut = dataclasses.replace(
            sample_cut,
            action_prompt="Locked 35mm shot of Freddie drawing one crisp charcoal line on cream sheet.",
            character_look_refs=("char-freddie-1981-summer",),
        )
        compiled = pipeline.compile_15s_cut_prompt(charcoal_cut, ["renders/scene_003/keyframes/S003-A_frame0.png"])
        self.assertIn("Multiplane 2D lock:", compiled)
        self.assertIn("Mid-motion negative surface lock: bare watchless left wrist", compiled)
        self.assertIn("Micro-stroke choreography lock:", compiled)
        self.assertIn("zero musical score, zero unprompted speech or vocal sighs", compiled)

        # 4. SPREE_MONTAGE rapid 1.5s-3.5s bounds
        self.assertEqual(
            pipeline.get_pacing_duration_bounds_sec(pipeline.ScenePacingMode.SPREE_MONTAGE),
            (1.5, 3.5),
        )

        # 5. Real FFmpeg E2E single-clip deliverable mastering: stitch two 8s 720p@30fps segments -> 4K 15.0s 360-frame 24fps COMPLETED_LOCKED
        if shutil.which("ffmpeg") and shutil.which("ffprobe"):
            with tempfile.TemporaryDirectory() as tmpdir:
                tmp = Path(tmpdir)
                seg0 = tmp / "raw_seg0.mp4"
                seg1 = tmp / "raw_seg1.mp4"
                final_4k = tmp / "S003_C01_4k_15s.mp4"
                for seg_p, color in ((seg0, "navy"), (seg1, "teal")):
                    subprocess.run(
                        [
                            "ffmpeg", "-nostdin", "-y", "-v", "error",
                            "-f", "lavfi", "-i", f"color=c={color}:s=1280x720:r=30:d=8.0",
                            "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=8.0",
                            "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
                            "-c:a", "aac", "-ac", "2", str(seg_p),
                        ],
                        check=True,
                    )
                res = pipeline.master_single_clip_to_4k_15s_24fps(
                    [seg0, seg1],
                    final_4k,
                    preset="ultrafast",
                )
                self.assertEqual(res["status"], "COMPLETED_LOCKED")
                self.assertEqual(res["probe"]["width"], 3840)
                self.assertEqual(res["probe"]["height"], 2160)
                self.assertEqual(res["probe"]["rFrameRate"], "24/1")
                self.assertEqual(res["probe"]["nbFrames"], 360)
                self.assertAlmostEqual(res["probe"]["durationSec"], 15.0, delta=1.0 / 24.0 + 0.01)
                self.assertEqual(res["probe"]["sampleRateHz"], 48000)

    def test_phase2_scene_auto_resolver_room_360_and_2x2_compositor(self) -> None:
        # 1. SceneAutoResolver: Scene 3 reuses locked Scene 1 room/chars/props; Scene 4 has delta until disk paths supplied
        s3 = pipeline.resolve_scene_asset_reuse(3)
        self.assertEqual(s3["sceneNumber"], 3)
        self.assertEqual(s3["room"]["status"], "REUSED_LOCKED")
        self.assertEqual(s3["room"]["inheritedFromScene"], 1)
        self.assertTrue(all(c["status"] == "REUSED_LOCKED" for c in s3["characters"]))
        self.assertEqual(s3["deltaToGenerateCount"], 0)
        self.assertTrue(s3["readyForLinearShotQueue"])
        self.assertGreaterEqual(len(s3["linearQueueCutIds"]), 4)

        s4_missing = pipeline.resolve_scene_asset_reuse(4)
        self.assertEqual(s4_missing["room"]["status"], "DELTA_TO_GENERATE")
        self.assertFalse(s4_missing["readyForLinearShotQueue"])

        s4_disk = pipeline.resolve_scene_asset_reuse(
            4,
            existing_file_paths=[
                s4_missing["room"]["filePath"],
                *(c["filePath"] for c in s4_missing["characters"]),
                *(p["filePath"] for p in s4_missing["props"]),
            ],
        )
        self.assertEqual(s4_disk["deltaToGenerateCount"], 0)
        self.assertTrue(s4_disk["readyForLinearShotQueue"])

        # 2. CharacterSheetSpec: 1-char/1-look, #FAF5E8, 8-arm multi-angle, negative surface locks
        good_char = pipeline.compile_character_sheet_prompt(
            pipeline.CharacterSheetSpec(
                sheet_id="CHAR-FREDDIE-01",
                character_key="freddie_barrio",
                look_ref_id="look-freddie-17-barrio-tee-01",
                display_name="Freddie Flores",
                visual_descriptor="17-year-old Mexican-American boy in faded mustard tee and worn jeans",
            )
        )
        self.assertTrue(good_char["valid"])
        self.assertIn("#FAF5E8", good_char["compiledPrompt"])
        self.assertIn("bare watchless left wrist", good_char["compiledPrompt"])

        bad_char = pipeline.compile_character_sheet_prompt(
            pipeline.CharacterSheetSpec(
                sheet_id="CHAR-DUO",
                character_key="freddie_barrio",
                look_ref_id="look-duo",
                display_name="Two characters grid",
                visual_descriptor="Freddie and Irene",
                multi_character_grid=True,
                looks_count=2,
                background_hex="#FFFFFF",
                required_angles=("front_neutral", "profile_left"),
            )
        )
        self.assertFalse(bad_char["valid"])
        self.assertGreaterEqual(len(bad_char["errors"]), 3)

        # 3. SceneSheetSpec & Room360Spec continuity + 0->90->180->270 sequential passes
        bad_cad = pipeline.compile_scene_sheet_prompt(
            pipeline.SceneSheetSpec(
                sheet_id="ROOM-CAD",
                canonical_room_ref="fh-freddie-bedroom-4walls-01",
                room_title="Bedroom",
                architecture_description="Orthographic CAD elevation architectural blueprint with Freddie at desk.",
            )
        )
        self.assertFalse(bad_cad["valid"])
        self.assertTrue(any("Anti-CAD" in e for e in bad_cad["errors"]))
        self.assertTrue(any("character-free" in e for e in bad_cad["errors"]))

        valid_room = pipeline.Room360Spec(
            room_ref_id="fh-freddie-bedroom-4walls-01",
            room_title="Freddie's Bedroom",
            single_story_only=True,
            unplugged_empty_outlet=True,
            single_continuous_desk=True,
            chair_free_pov=True,
            partial_desk_edge_only=True,
            expected_door_count=1,
            expected_window_count=1,
            wall_art_bindings=(
                pipeline.WallArtBinding("poster-1", "Vintage sci-fi poster", "north"),
            ),
            walls=(
                pipeline.RoomWallSpec(
                    0, "north", "Oak desk under corkboard and empty wall electrical outlet.",
                    "west bookshelf trim", "east closet trim", 0, 0, desk_count=1,
                    appliance_ids=("lamp-1",), art_ids_present=("poster-1",),
                ),
                pipeline.RoomWallSpec(
                    90, "east", "Cedar louver hallway door with brass knob.",
                    "north trim", "south window curtain", 1, 0,
                ),
                pipeline.RoomWallSpec(
                    180, "south", "Single double-hung wooden bedroom window.",
                    "east door jamb", "west headboard post", 0, 1,
                ),
                pipeline.RoomWallSpec(
                    270, "west", "Twin bed with plaid quilt and crate bookshelf.",
                    "south window trim", "north desk edge", 0, 0,
                ),
            ),
        )
        passes_res = pipeline.compile_room_360_wall_passes(valid_room)
        self.assertTrue(passes_res["valid"])
        self.assertEqual([p["angleDeg"] for p in passes_res["passes"]], [0, 90, 180, 270])

        broken_room = dataclasses.replace(
            valid_room,
            single_pass_2x2_prompt=True,
            walls=(
                dataclasses.replace(
                    valid_room.walls[0],
                    description="Cord plugged into wall outlet beside spiral staircase.",
                ),
                dataclasses.replace(
                    valid_room.walls[1],
                    door_count=2,
                    desk_count=1,
                    appliance_ids=("lamp-1",),
                    art_ids_present=("poster-1",),
                ),
                valid_room.walls[2],
                valid_room.walls[3],
            ),
        )
        audit = pipeline.audit_reference_sheet_continuity(room_360_specs=(broken_room,))
        self.assertFalse(audit["valid"])
        joined_errs = " | ".join(audit["errors"])
        for expected in (
            "single-pass 2x2",
            "unpluggedEmptyOutletGuard",
            "singleStoryNoStairsGuard",
            "exactDoorAndWindowCountGuard",
            "singleContinuousDeskGuard",
            "noDuplicateAppliancesGuard",
            "wallArtBindings",
        ):
            self.assertIn(expected, joined_errs)

        # 4. Pure-Python 2x2 PNG grid compositor
        tl = pipeline.build_test_letterboxed_png(32, 18, body_rgb=(210, 60, 60))
        tr = pipeline.build_test_letterboxed_png(32, 18, body_rgb=(60, 175, 80))
        bl = pipeline.build_test_letterboxed_png(32, 18, body_rgb=(60, 110, 210))
        br = pipeline.build_test_letterboxed_png(32, 18, body_rgb=(220, 180, 60))
        stitched = pipeline.compose_2x2_png_grid(tl, tr, bl, br, gutter_px=8)
        self.assertEqual(stitched["width"], 88)
        self.assertEqual(stitched["height"], 60)
        self.assertTrue(stitched["pngBytes"].startswith(pipeline.PNG_SIGNATURE))

    def test_phase3_sequential_batch_checkpoint_routes_and_premiere_export(self) -> None:
        # 1. Sequential concurrency lock + Google Drive Stream SC_NNN / GCS routes
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "Sequential Veo Lock"):
            pipeline.plan_sequential_batch_queue(3, max_video_concurrency=2)

        routes = pipeline.build_cloud_drive_storage_routes(
            3, gcs_bucket="flores-bucket", gcs_prefix="flores-prod", drive_root="drive_mirror"
        )
        self.assertEqual(routes["productionStateFile"], "drive_mirror/00_PROJECT_STATE/production_state.json")
        self.assertEqual(routes["sceneCheckpointFile"], "drive_mirror/SC_003/scene_checkpoint.json")
        self.assertEqual(routes["sceneRootGcs"], "gs://flores-bucket/flores-prod/SC_003")
        self.assertEqual(routes["driveStreamPolicy"], "STREAM_FILES_NEVER_MIRROR")
        self.assertEqual(routes["scFolder"], "SC_003")
        self.assertEqual(routes["keyframesDir"], "drive_mirror/SC_003/02_KEYFRAMES")
        self.assertEqual(routes["rawRollsDir"], "drive_mirror/SC_003/03_RAW_15S_4K_ROLLS")
        self.assertEqual(routes["scPremiereDir"], "drive_mirror/SC_003/04_PREMIERE")
        self.assertEqual(routes["audioStemsDir"], "drive_mirror/SC_003/05_AUDIO_STEMS")
        self.assertEqual(routes["featureAssemblyXmlFile"], "drive_mirror/00_FEATURE_ASSEMBLY/FEATURE_ASSEMBLY_24fps.xml")
        self.assertEqual(routes["premiereProductionName"], "The_Me_Inside_of_Me_Production")

        valid_probe = {
            "width": 3840,
            "height": 2160,
            "rFrameRate": "24/1",
            "nbFrames": 360,
            "durationSec": 15.0,
            "sampleRateHz": 48000,
            "sar": "1:1",
        }
        plan = pipeline.plan_sequential_batch_queue(3, batch_size=2)
        first_roll = plan["queuedRolls"][0]["rollId"]
        second_roll = plan["queuedRolls"][1]["rollId"]

        with tempfile.TemporaryDirectory() as tmpdir:
            ckpt_path = Path(tmpdir) / "SC_003" / "scene_checkpoint.json"

            def _step_fail_second(ctx: dict[str, Any]) -> dict[str, Any]:
                if ctx["step"] == "FFPROBE_GATE_LOCKED":
                    if ctx["rollId"] == first_roll:
                        return {"ffprobeSpec": valid_probe}
                    return {"ffprobeSpec": {**valid_probe, "nbFrames": 192, "durationSec": 8.0}}
                return {}

            run1 = pipeline.execute_sequential_batch_with_checkpoint(
                3, batch_size=2, on_step=_step_fail_second, checkpoint_path=ckpt_path
            )
            self.assertTrue(run1["haltedOnFailure"])
            self.assertEqual(run1["executedRollIds"], [first_roll])
            self.assertEqual(run1["failedRollIds"], [second_roll])
            loaded_ckpt = pipeline.load_scene_checkpoint(ckpt_path)
            assert loaded_ckpt is not None
            self.assertEqual(loaded_ckpt["completedRolls"][first_roll]["status"], "COMPLETED_LOCKED")

            # Selective --only-roll re-roll preserves first_roll
            run2 = pipeline.execute_sequential_batch_with_checkpoint(
                3,
                existing_checkpoint=loaded_ckpt,
                only_rolls=[second_roll],
                on_step=lambda ctx: {"ffprobeSpec": valid_probe} if ctx["step"] == "FFPROBE_GATE_LOCKED" else {},
                checkpoint_path=ckpt_path,
            )
            self.assertFalse(run2["haltedOnFailure"])
            self.assertEqual(run2["preservedCompletedRollIds"], [first_roll])
            self.assertEqual(run2["executedRollIds"], [second_roll])

            local_routes = pipeline.build_cloud_drive_storage_routes(3, drive_root=tmpdir)
            ledgers = pipeline.record_project_state_ledgers(
                local_routes,
                checkpoint=run2["checkpoint"],
                total_rolls=len(plan["assetResolution"]["linearQueueCutIds"]),
                systemic_bug={
                    "symptomKey": "SHORT_8S_VEO_RETURN",
                    "sceneNumber": 3,
                    "rootCause": "Short 8s clip",
                    "recommendedFix": "Chain extension passes until >=15s",
                },
            )
            self.assertTrue(Path(ledgers["productionStateFile"]).is_file())

            # Zero-Local-Bloat Render -> FFprobe Verify -> Upload -> SHA-256 Match -> Purge Local Temp
            scratch_mov = Path(tmpdir) / "scratch_roll.mov"
            remote_mov = Path(local_routes["rawRollsDir"]) / "scratch_roll.mov"
            scratch_mov.write_bytes(b"PRORES_422_LT_4K_15S_SAMPLE_BYTES")

            with self.assertRaisesRegex(pipeline.PipelineValidationError, "FFprobe gate failed"):
                pipeline.execute_zero_local_bloat_upload_and_purge(
                    scratch_mov,
                    ffprobe_spec={**valid_probe, "width": 1280, "height": 720},
                    remote_dest_file_path=remote_mov,
                )
            self.assertTrue(scratch_mov.is_file())

            with self.assertRaisesRegex(pipeline.PipelineValidationError, "verification mismatch"):
                pipeline.execute_zero_local_bloat_upload_and_purge(
                    scratch_mov,
                    ffprobe_spec=valid_probe,
                    upload_and_verify_remote=lambda p, sha, sz: {
                        "remoteUri": "gs://bad/clip.mov",
                        "remoteSha256": "0" * 64,
                        "remoteSizeBytes": sz,
                    },
                )
            self.assertTrue(scratch_mov.is_file())

            purge_res = pipeline.execute_zero_local_bloat_upload_and_purge(
                scratch_mov,
                ffprobe_spec=valid_probe,
                remote_dest_file_path=remote_mov,
            )
            self.assertEqual(purge_res["status"], "UPLOADED_VERIFIED_PURGED")
            self.assertTrue(purge_res["localPurged"])
            self.assertFalse(scratch_mov.exists())
            self.assertTrue(remote_mov.is_file())

        # 2. Premiere ProRes 422 LT XMEML v4 + locked 6-track + sequential timecode + Feature Assembly
        edl_s1 = pipeline.compile_scene_coverage_reels_and_edl(1)["edl"]
        edl_s30 = pipeline.compile_scene_coverage_reels_and_edl(30)["edl"]
        probes_1 = {ev["clipId"]: valid_probe for ev in edl_s1["events"]}
        probes_30 = {ev["clipId"]: valid_probe for ev in edl_s30["events"]}
        pkg = pipeline.compile_premiere_package(edl_s30, probes_30)
        self.assertEqual(pkg["codec"], "prores_lt")
        self.assertEqual(pkg["xmlFilename"], "SC030_Premiere_Timeline_24fps.xml")
        self.assertEqual(pkg["sceneStartTimecode"], "30:00:00:00")
        self.assertIn("<!DOCTYPE xmeml>", pkg["xmlContent"])
        self.assertIn("<width>3840</width>", pkg["xmlContent"])
        self.assertIn("<timebase>24</timebase>", pkg["xmlContent"])
        self.assertIn("Apple ProRes 422 LT 4K UHD (3840x2160)", pkg["xmlContent"])
        self.assertIn("../03_RAW_15S_4K_ROLLS/", pkg["xmlContent"])
        self.assertIn(".mov</pathurl>", pkg["xmlContent"])
        self.assertIn("../05_AUDIO_STEMS/SC030_room_tone_foley.wav", pkg["xmlContent"])
        self.assertIn("<!-- V1: Primary Cuts -->", pkg["xmlContent"])
        self.assertIn("<!-- V2: Cutaways & Listener Reactions -->", pkg["xmlContent"])
        self.assertIn("<!-- A4: Music -->", pkg["xmlContent"])
        self.assertIn("TITLE: FLORES_SCENE_030_4K24", pkg["edlContent"])
        self.assertEqual(json.loads(pkg["otioContent"])["OTIO_SCHEMA"], "Timeline.1")

        asm = pipeline.build_feature_assembly_xmeml_xml(
            [
                {"edlDoc": edl_s30, "verifiedClipProbes": probes_30},
                {"edlDoc": edl_s1, "verifiedClipProbes": probes_1},
            ],
            codec="prores_lt",
        )
        self.assertEqual(asm["xmlFilename"], "FEATURE_ASSEMBLY_24fps.xml")
        self.assertEqual(asm["includedSceneNumbers"], [1, 30])
        self.assertEqual(asm["startTimecode"], "01:00:00:00")
        self.assertIn("../SC_001/03_RAW_15S_4K_ROLLS/", asm["xmlContent"])
        self.assertIn("../SC_030/03_RAW_15S_4K_ROLLS/", asm["xmlContent"])

        bad_clip = edl_s30["events"][0]["clipId"]
        bad_probes = {**probes_30, bad_clip: {**valid_probe, "width": 1280, "height": 720}}
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "Premiere export blocked"):
            pipeline.compile_premiere_package(edl_s30, bad_probes, codec="h264")
        with self.assertRaisesRegex(pipeline.PipelineValidationError, "Premiere export blocked"):
            pipeline.build_feature_assembly_xmeml_xml(
                [
                    {"edlDoc": edl_s1, "verifiedClipProbes": probes_1},
                    {"edlDoc": edl_s30, "verifiedClipProbes": bad_probes},
                ]
            )

    @unittest.skipUnless(
        shutil.which("ffmpeg") and shutil.which("ffprobe"),
        "ffmpeg/ffprobe required for offline Antigravity E2E render test",
    )
    def test_unified_antigravity_render_scene_zero_local_bloat_and_parity(self) -> None:
        import base64

        # Verify canonical EDL + Queue parity for both INTERCUT_TIMELINE (Scene 3) & COVERAGE_REELS (Scene 30)
        for s_num in (3, 30):
            q_plan = pipeline.plan_sequential_batch_queue(s_num)
            c_edl = pipeline.build_canonical_scene_edl(s_num)
            self.assertEqual(q_plan["planMode"], c_edl["planMode"])
            q_ids = set(q_plan["assetResolution"]["linearQueueCutIds"])
            for ev in c_edl["events"]:
                self.assertIn(ev["clipId"], q_ids)

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_p = Path(tmpdir)
            raw_mp4 = tmp_p / "sample_raw_1s.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-nostdin", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=0x557799:s=640x360:r=24:d=1.2",
                    "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000:d=1.2",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
                    str(raw_mp4),
                ],
                check=True,
            )
            sample_png_b64 = base64.b64encode(
                pipeline.build_test_letterboxed_png(64, 36, body_rgb=(90, 140, 180))
            ).decode("ascii")
            sample_mp4_b64 = base64.b64encode(raw_mp4.read_bytes()).decode("ascii")

            class _Payload:
                def __init__(self, data: str) -> None:
                    self.data = data

            class _Resp:
                def __init__(self, *, image: str | None = None, video: str | None = None) -> None:
                    self.output_image = _Payload(image) if image else None
                    self.output_video = _Payload(video) if video else None

            class _Interactions:
                def create(self, **kwargs: Any) -> _Resp:
                    rf = kwargs.get("response_format") or {}
                    if isinstance(rf, dict) and rf.get("type") == "video":
                        return _Resp(video=sample_mp4_b64)
                    return _Resp(image=sample_png_b64)

            class _MockGenAIClient:
                interactions = _Interactions()

            drive_dir = tmp_p / "drive"
            res = pipeline.render_scene_two_stage_genai(
                3,
                drive_dir,
                only_rolls=["S003-A"],
                codec="prores_lt",
                video_spec_override={"width": 640, "height": 360, "fps": 24, "durationSec": 1.0},
                genai_client=_MockGenAIClient(),
            )
            self.assertEqual(res["status"], "COMPLETED_LOCKED")
            self.assertFalse(res["halted_on_failure"])
            self.assertEqual(res["executed_roll_ids"], ["S003-A"])
            self.assertEqual(res["image_reference_count_per_cut"], 1)

            kf_file = drive_dir / "SC_003" / "02_KEYFRAMES" / "S003-A.png"
            mov_file = drive_dir / "SC_003" / "03_RAW_15S_4K_ROLLS" / "S003-A.mov"
            ckpt_file = drive_dir / "SC_003" / "scene_checkpoint.json"
            state_file = drive_dir / "00_PROJECT_STATE" / "production_state.json"
            self.assertTrue(kf_file.is_file())
            self.assertTrue(mov_file.is_file())
            self.assertTrue(ckpt_file.is_file())
            self.assertTrue(state_file.is_file())

            # No raw/scratch remnants left inside SC_003
            sc_files = [p.name for p in (drive_dir / "SC_003" / "03_RAW_15S_4K_ROLLS").iterdir()]
            self.assertEqual(sc_files, ["S003-A.mov"])

            ckpt_doc = json.loads(ckpt_file.read_text(encoding="utf-8"))
            self.assertEqual(ckpt_doc["completedRolls"]["S003-A"]["status"], "COMPLETED_LOCKED")
            state_doc = json.loads(state_file.read_text(encoding="utf-8"))
            self.assertEqual(state_doc["sceneStatuses"]["3"]["completedRolls"], 1)

            # Verify steps[].content[] media extraction fallback + model-gated image_size
            self.assertEqual(
                pipeline._extract_interaction_media_b64(
                    {
                        "steps": [
                            {
                                "type": "model_output",
                                "content": [{"type": "image", "data": sample_png_b64}],
                            }
                        ]
                    },
                    "image",
                ),
                sample_png_b64,
            )

            recorded_calls: list[dict[str, Any]] = []

            class _StepsInteractions:
                def create(self, **kwargs: Any) -> dict[str, Any]:
                    recorded_calls.append(kwargs)
                    rf = kwargs.get("response_format") or {}
                    if isinstance(rf, dict) and rf.get("type") == "video":
                        return {
                            "steps": [
                                {
                                    "type": "model_output",
                                    "content": [{"type": "video", "data": sample_mp4_b64}],
                                }
                            ]
                        }
                    return {
                        "steps": [
                            {
                                "type": "model_output",
                                "content": [{"type": "image", "data": sample_png_b64}],
                            }
                        ]
                    }

            class _StepsClient:
                interactions = _StepsInteractions()

            drive_steps = tmp_p / "drive_steps"
            res_steps = pipeline.render_scene_two_stage_genai(
                3,
                drive_steps,
                only_rolls=["S003-A"],
                codec="prores_lt",
                image_model="gemini-3.1-flash-lite-image",
                video_spec_override={"width": 640, "height": 360, "fps": 24, "durationSec": 1.0},
                genai_client=_StepsClient(),
            )
            self.assertEqual(res_steps["status"], "COMPLETED_LOCKED")
            self.assertNotIn("image_size", recorded_calls[0]["generation_config"]["image_config"])
            self.assertFalse(recorded_calls[1]["background"])
            self.assertFalse(recorded_calls[1]["store"])
            self.assertFalse(recorded_calls[1]["stream"])

            # Reserved workspace dirs & dot-prefixed relative drive_root rejection
            for bad_root in ("src", "public", "tests", "node_modules", ".git", ".env"):
                with self.assertRaises(pipeline.PipelineValidationError):
                    pipeline._sanitize_drive_root(bad_root, "production_drive")


if __name__ == "__main__":
    unittest.main()




