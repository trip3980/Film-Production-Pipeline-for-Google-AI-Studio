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
        self.assertIn("zero generated speech; continuous Freddie master voice-over stem is mixed in post", ext_prompt)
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

        # Audit all 135 scenes for prompt guardrails and zero continuity warnings
        for num in range(1, 136):
            cuts = pipeline.compile_scene_shot_list(num)
            audit = pipeline.audit_scene_continuity(cuts)
            self.assertEqual(audit["scale_step_warnings"], [], f"Scene {num} had scale warnings")
            self.assertEqual(audit["voice_profile_warnings"], [], f"Scene {num} had voice warnings")
            for cut in cuts:
                compiled = pipeline.compile_15s_cut_prompt(cut, [cut.single_keyframe_ref])
                self.assertTrue(compiled.startswith("15-second"))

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


if __name__ == "__main__":
    unittest.main()


