#!/usr/bin/env python3
"""Flores House Studio Ghibli 2D Animation Pipeline — Full 17-Cut 15s Locked-Camera Edition.

Production rules enforced across all 17 Scene 01 cuts and future scenes:
1. 15-SECOND MAX CLIP DURATION: Prefixes every animation prompt with '15-second' to unlock
   full 15s unhurried Studio Ghibli shots.
2. SINGLE REFERENCE IMAGE ANCHOR ONLY (NO PROP SNAP-BACK): Strictly enforces len(image_references) == 1
   per shot so the video model never treats a second reference image as an end-frame target
   (preventing props like Pilot Snoopy from snapping back into a character's hands at the end).
3. NO PAN, NO TILT, NO ZOOM: Stationary locked-off tripod camera in both generation prompts and
   3840x2160 @ 24.000 fps 4K mastering.
4. NO TEXT WRITING ON PAPER: Never prompts readable text/lettering being written on paper.
"""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
import json
import os
import re
import subprocess

UHD_WIDTH = 3840
UHD_HEIGHT = 2160
TARGET_FPS = 24
AUDIO_SR = 48000


@dataclass(frozen=True)
class AnimationRulesConfig:
    clip_duration_sec: int = 15
    camera_mode: str = "STATIC_TRIPOD_ONLY"
    max_image_references_per_clip: int = 1  # Prevents end-frame prop snap-back!
    allow_pan: bool = False
    allow_tilt: bool = False
    allow_zoom: bool = False
    allow_text_writing_on_paper: bool = False
    allow_transitions_or_dissolves: bool = False
    max_snoopy_plush_count: int = 1
    car_free_front_window: bool = True


FORBIDDEN_PROMPT_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("camera pan", re.compile(r"\b(?<!no\s)pan(?:s|ning|ned)?\s+(?:left|right|across|toward|to)\b", re.IGNORECASE)),
    ("camera tilt", re.compile(r"\b(?<!no\s)tilt(?:s|ing|ed)?\s+(?:up|down)\b", re.IGNORECASE)),
    ("camera zoom/push", re.compile(r"\b(?<!no\s)(?:zoom(?:s|ing|ed)?|push[- ]in|pull[- ]back|dolly)\b", re.IGNORECASE)),
    (
        "writing text on paper",
        re.compile(
            r"\b(?:lettering\s+['\"A-Z]|writes?\s+the\s+words?|writing\s+text|penciling\s+block\s+letters|POWER\s+TO\s+THE\s+PEOPLE)\b",
            re.IGNORECASE,
        ),
    ),
]


@dataclass(frozen=True)
class CutAnimationSpec:
    cut_id: str
    title: str
    single_keyframe_ref: str
    action_prompt: str
    spoken_line: str | None = None
    speech_mode: str = "none"  # "none" | "onscreen_lip_sync" | "offscreen_voiceover"


SCENE_01_17_CUTS: list[CutAnimationSpec] = [
    CutAnimationSpec("00", "Bedroom master", "fh-freddie-bedroom-master", "Wide locked shot of teen boy sketching quietly at sunlit oak desk under open car-free casement window."),
    CutAnimationSpec("01", "Charcoal tip", "fh-cut01-charcoal-tip", "Locked 15-degree desktop skim; right hand holds vine charcoal hovering above toothy cream paper then draws one dry contour line."),
    CutAnimationSpec("02", "The drawing", "fh-cut02-overhead-drawing", "Locked 90-degree view of working-forearms charcoal sheet on sunlit oak desk with eraser, 3 charcoal sticks, and yellow pencil; zero text."),
    CutAnimationSpec("03", "Freddie studies his hand", "fh-cut03-studies-hand", "Locked reverse desk-height medium shot; teen boy squints at his raised left hand with full arm in frame, flexing fingers and knuckles."),
    CutAnimationSpec("04", "The second attempt", "fh-cut04-kneaded-eraser", "Locked 45-degree desktop view; right forearm and hand press and lift gray kneaded eraser on sketched knuckles, leaving fine crumbs."),
    CutAnimationSpec("05", "The sneeze", "fh-cut05-sneeze", "Locked 3/4 desk medium shot; teen boy sneezes, misses first grab at blue tissue box, pulls fresh white tissue, crumples and tosses it."),
    CutAnimationSpec("06", "The toss", "fh-cut06-floor-toss", "Locked low floor-level shot past wooden chair legs as crumpled white tissue arcs through sunbeam and settles inside brown grocery sack."),
    CutAnimationSpec(
        "07",
        "July through the window",
        "fh-window-pov-01",
        "Locked POV wide over sunlit desk out open casement window to Maple Street with golden July heat shimmer and swaying palms.",
        spoken_line="If you've never spent July in Santa Amelia, California, with a summer head cold and the air conditioner unplugged, take my word for it: you don't breathe air, you chew it.",
        speech_mode="offscreen_voiceover",
    ),
    CutAnimationSpec(
        "08",
        "Unplugged A/C",
        "fh-cut08-unplugged-ac",
        "Locked view of silent beige wall air conditioner switched OFF with coiled gray cord and dangling plug beside empty ivory outlet.",
        spoken_line="Even healthy, air conditioning stuffs me right up.",
        speech_mode="offscreen_voiceover",
    ),
    CutAnimationSpec(
        "09",
        "Family inheritance",
        "fh-cut09-nightstand-meds",
        "Locked nightstand view of three amber medicine bottles, two nasal sprays, capsule sleeve, and wood-framed family photograph in warm light.",
        spoken_line="Mom says bad sinuses are the one heirloom the Flores family brought intact across the border.",
        speech_mode="offscreen_voiceover",
    ),
    CutAnimationSpec("10A", "The packing room", "fh-mamas-bedroom-packing", "Locked wide shot of mother in navy travel suit calmly folding pastel blouses into open brown leather suitcase on fringed bedspread."),
    CutAnimationSpec(
        "10B",
        "Irene calling down the hall",
        "fh-cut10b-irene-calling",
        "Locked medium-wide shot in Mama's bedroom as Irene turns toward open right hallway door and calls out briskly down the hall.",
        spoken_line="Lorene! Leave the Snoopy! Your Aunt Matilda is dying, we're not opening a toy store in Mexico City!",
        speech_mode="onscreen_lip_sync",
    ),
    CutAnimationSpec("10C", "Out of Mama's room", "fh-cut10c-doorway-hall", "Locked medium doorway sightline past corner of packed bed and brown suitcase out through oak doorframe onto hallway runner."),
    CutAnimationSpec("10D", "Down the hall", "fh-cut10d-hallway-boombox", "Locked one-point hallway shot with silver cassette stereo boombox on left console under family photos and open red suitcase outside sisters' door."),
    CutAnimationSpec(
        "11A",
        "The sisters' room (Pilot Snoopy snap-back fixed)",
        "fh-cut11a-sisters-room",
        "Locked wide shot inside sisters' room: Esperanza kneels silently folding blouses while Lorene holds single goggled Aviator Snoopy, answers cheerfully, and hugs him steadily in her arms with no snapping.",
        spoken_line="Just the pilot one, Mama! He's got goggles, he likes airplanes!",
        speech_mode="onscreen_lip_sync",
    ),
    CutAnimationSpec("11B", "Pilot Snoopy in red suitcase", "fh-cut11b-pilot-snoopy", "Locked medium-close shot as Lorene's hands gently settle the single goggled Aviator Snoopy between folded pastel dresses in the open red suitcase and rest on the rim."),
    CutAnimationSpec(
        "12",
        "Back to the page (wry smile, zero paper text)",
        "fh-cut12-freddie-wry-smile",
        "Locked desk-height medium shot; teen boy glances toward doorway with faint wry smile at the hallway exchange and returns to gently shading his sketch without any text on paper.",
        spoken_line="Hands were my hangup. Back in June, before summer vacation let out over at Santa Amelia High, Mister Landesman caught me erasing the same set of knuckles six times.",
        speech_mode="offscreen_voiceover",
    ),
]


def compile_15s_cut_prompt(cut: CutAnimationSpec, image_refs: list[str], rules: AnimationRulesConfig | None = None) -> str:
    active_rules = rules or AnimationRulesConfig()
    if len(image_refs) != active_rules.max_image_references_per_clip:
        raise ValueError(
            f"Cut {cut.cut_id}: Pass exactly 1 starting keyframe (got {len(image_refs)}) to prevent end-frame prop snap-back."
        )
    for label, pattern in FORBIDDEN_PROMPT_PATTERNS:
        if pattern.search(cut.action_prompt):
            raise ValueError(f"Cut {cut.cut_id} violates rule [{label}]: {cut.action_prompt}")

    prefix = (
        f"{active_rules.clip_duration_sec}-second traditional 2D hand-drawn Studio Ghibli cel animation in a "
        f"completely stationary locked-off tripod shot (strictly fixed static camera: no pan, no tilt, no zoom, "
        f"no camera movement, no text on paper). "
    )
    speech = ""
    if cut.spoken_line and cut.speech_mode == "onscreen_lip_sync":
        speech = f' Speaking naturally in sync: "{cut.spoken_line}"'
    elif cut.spoken_line and cut.speech_mode == "offscreen_voiceover":
        speech = f' Offscreen voice-over narrates: "{cut.spoken_line}"'
    return f"{prefix}{cut.action_prompt}{speech}"


def master_animated_clips_to_4k_24fps(clip_paths: list[str], output_mp4_path: str) -> dict[str, object]:
    """Joins downloaded 15s animated clips with straight cuts and upscales to 3840x2160 @ 24fps (zero pan/tilt/zoom)."""
    inputs: list[str] = []
    legs: list[str] = []
    for i, cp in enumerate(clip_paths):
        if not os.path.exists(cp):
            raise FileNotFoundError(cp)
        inputs.extend(["-i", cp])
        legs.append(f"[{i}:v:0][{i}:a:0]")

    fg = (
        f"{''.join(legs)}concat=n={len(clip_paths)}:v=1:a=1[vcat][acat];"
        f"[vcat]fps={TARGET_FPS},scale={UHD_WIDTH}:{UHD_HEIGHT}:flags=lanczos,"
        f"unsharp=5:5:0.35:5:5:0.0,format=yuv420p[vout];"
        f"[acat]aresample={AUDIO_SR}[aout]"
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", fg,
            "-map", "[vout]", "-map", "[aout]",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "18",
            "-profile:v", "high", "-level:v", "5.1",
            "-r", str(TARGET_FPS), "-vsync", "cfr", "-video_track_timescale", "24",
            "-c:a", "aac", "-b:a", "256k", "-ac", "2", "-movflags", "+faststart",
            output_mp4_path,
        ],
        check=True,
    )
    probe = json.loads(
        subprocess.check_output(
            ["ffprobe", "-v", "error", "-print_format", "json", "-show_streams", output_mp4_path]
        ).decode("utf-8")
    )
    vs = next(s for s in probe["streams"] if s["codec_type"] == "video")
    return {"output_mp4": output_mp4_path, "width": vs["width"], "height": vs["height"], "fps": vs["r_frame_rate"], "frames": vs["nb_frames"]}


def run_self_test() -> None:
    rules = AnimationRulesConfig()
    assert len(SCENE_01_17_CUTS) == 17, f"Expected 17 cuts, got {len(SCENE_01_17_CUTS)}"
    for c in SCENE_01_17_CUTS:
        p = compile_15s_cut_prompt(c, [c.single_keyframe_ref], rules)
        assert p.startswith("15-second ")

    # Ensure multi-image snap-back bug is blocked
    snapback_blocked = False
    try:
        compile_15s_cut_prompt(SCENE_01_17_CUTS[14], ["img1.jpg", "img2.jpg"], rules)
    except ValueError:
        snapback_blocked = True
    assert snapback_blocked

    print(
        json.dumps(
            {
                "status": "ALL_17_CUTS_VALIDATED",
                "total_scene_01_cuts": len(SCENE_01_17_CUTS),
                "clip_duration_sec": rules.clip_duration_sec,
                "single_keyframe_snapback_guard": snapback_blocked,
                "cut_ids": [c.cut_id for c in SCENE_01_17_CUTS],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--clips", nargs="*")
    ap.add_argument("--output")
    args = ap.parse_args()
    if args.self_test:
        run_self_test()
    elif args.clips and args.output:
        print(json.dumps(master_animated_clips_to_4k_24fps(args.clips, args.output), indent=2))