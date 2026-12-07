# SPDX-License-Identifier: Apache-2.0
"""Unit tests for Film Production Pipeline for Google AI Studio (Python CLI)."""

from __future__ import annotations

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
                self.assertTrue(refs["rendered_clip_file_path"].endswith(f"{cut.cut_id}.mp4"))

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


if __name__ == "__main__":
    unittest.main()



