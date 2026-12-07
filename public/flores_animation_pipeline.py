#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Film Production Pipeline for Google AI Studio — 135-Scene Locked-Camera 2D Animation Pipeline.

Production rules enforced across all 17 Scene 01 cuts and future scenes:
1. 15-SECOND MAX CLIP DURATION: Prefixes every animation prompt with '15-second' to unlock
   full 15s unhurried Studio Ghibli shots.
2. SINGLE REFERENCE IMAGE ANCHOR ONLY (NO PROP SNAP-BACK): Strictly enforces len(image_references) == 1
   per shot so the video model never treats a second reference image as an end-frame target.
3. NO PAN, NO TILT, NO ZOOM: Stationary locked-off tripod camera in both generation prompts and
   3840x2160 @ 24.000 fps 4K mastering.
4. NO TEXT WRITING ON PAPER: Never prompts readable text/lettering being written on paper.

Real-World Render Continuity & Physics Guards:
5. PROP TRAJECTORY & FRAME-EXIT CHOREOGRAPHY: Prevents Frame-0 cross-attention 'anchor gravity'
   snap-back (e.g., eraser snapping back to hand, tossed tissue reappearing on desk, or mid-air
   hovering tissues) via explicit retained-grip, clean off-frame exit, off-screen ballistic entry,
   and hand-puppeted prop arc rules, plus Frame-0 plate hygiene specs.
6. SHOT-SCALE STEPPING & INDOOR CONTAINMENT: Uses medium-close / close-up inserts to accentuate
   details without showing missing room occupants (e.g., Cut 07 window framed past the chair;
   Cut 10C low threshold close-up for the cat walk), and blocks indoor weather hallucinations
   (e.g., outdoor leaves blowing down an indoor hallway).
7. UNIFIED VOICEOVER CONTINUITY: Defaults offscreen voiceover cuts (07, 08, 09, 12) to external
   single-stem VO mastering (`EXTERNAL_UNIFIED_STEM`) so video generators never invent four
   mismatched narrator voices across cuts, while providing locked `VoiceProfileSpec` timbre
   anchors when inline audio is explicitly requested.
8. GHIBLI 'MA' BEATS, 3-PLANE Z-DEPTH & ON-TWOS CEL CADENCE: Eliminates 15s slow-motion stretch
   and 24fps neural float.
"""

from __future__ import annotations

import argparse
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass
from enum import Enum
from functools import lru_cache
import json
import logging
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any

LOGGER = logging.getLogger("flores_animation_pipeline")

UHD_WIDTH: int = 3840
UHD_HEIGHT: int = 2160
TARGET_FPS: int = 24
CEL_TWOS_FPS: int = 12
MP4_TIMESCALE_24FPS: int = 24000
AUDIO_SR: int = 48000
DEFAULT_SUBPROCESS_TIMEOUT_SEC: float = 900.0
ALLOWED_X264_PRESETS: tuple[str, ...] = (
    "ultrafast",
    "superfast",
    "veryfast",
    "faster",
    "fast",
    "medium",
    "slow",
    "slower",
    "veryslow",
)


class PipelineValidationError(ValueError):
    """Raised when a cut specification, reference list, or prompt violates pipeline invariants."""


class FFmpegMasteringError(RuntimeError):
    """Raised when ffprobe inspection or ffmpeg 4K mastering fails."""


class CameraMode(str, Enum):
    """Supported camera rig modes."""

    STATIC_TRIPOD_ONLY = "STATIC_TRIPOD_ONLY"


class SpeechMode(str, Enum):
    """Supported dialogue delivery modes for a cut."""

    NONE = "none"
    ONSCREEN_LIP_SYNC = "onscreen_lip_sync"
    OFFSCREEN_VOICEOVER = "offscreen_voiceover"


class PromptProfile(str, Enum):
    """Controls whether prompts compile as concise single-line baseline or enriched continuity mode."""

    ENRICHED_GHIBLI = "enriched_ghibli"
    BASELINE = "baseline"


class CelCadence(str, Enum):
    """Controls 2D frame-stepping cadence inside the 24.000 fps 4K CFR master."""

    ONES_24FPS = "ones"
    TWOS_12IN24 = "twos"
    ADAPTIVE_TWOS = "adaptive_twos"


class ShotScale(str, Enum):
    """Editorial framing scale used to validate visual stepping between adjacent cuts in one room."""

    WIDE = "wide"
    MEDIUM_WIDE = "medium_wide"
    MEDIUM = "medium"
    MEDIUM_CLOSE = "medium_close"
    CLOSE_UP = "close_up"
    EXTREME_CLOSE = "extreme_close"


class PropTrajectoryMode(str, Enum):
    """Defines how hero props/characters enter, remain in, or exit the frame to prevent I2V snap-back."""

    STATIC_IN_PLACE = "static_in_place"
    RETAINED_IN_HAND = "retained_in_hand"  # Never put down & abandon in-frame if held in Frame 0
    EXIT_FRAME_CLEAN = "exit_frame_clean"  # Prop/actor exits frame edge cleanly and stays out
    ENTER_FROM_OFFSCREEN = "enter_from_offscreen"  # Absent in Frame 0; enters at real-time speed
    HAND_PUPPETED_ARC = "hand_puppeted_arc"  # Actor physically grips prop while swooping/banking it


class VoiceContinuityStrategy(str, Enum):
    """Controls how offscreen_voiceover lines are handled so narrator timbre never mutates across cuts."""

    EXTERNAL_UNIFIED_STEM = "external_unified_stem"  # Omit VO from video prompt; mix 1 continuous stem in FFmpeg
    INLINE_LOCKED_TIMBRE = "inline_locked_timbre"  # Include VO in prompt with strict VoiceProfileSpec descriptor


@dataclass(frozen=True, slots=True)
class VoiceProfileSpec:
    """Consistent vocal identity descriptor preventing per-shot voice mutation."""

    character_id: str
    display_name: str
    timbre_descriptor: str


VOICE_PROFILES: dict[str, VoiceProfileSpec] = {
    "freddie": VoiceProfileSpec(
        character_id="freddie",
        display_name="Alfredo 'Freddie' Flores (17-18)",
        timbre_descriptor=(
            "same consistent 17-year-old Mexican-American teen boy narrator voice across all cuts: "
            "warm mid-baritone-tenor slightly congested in July 1981 scenes and clear-voiced later, "
            "wry reflective conversational cadence, close dry studio microphone acoustics"
        ),
    ),
    "irene": VoiceProfileSpec(
        character_id="irene",
        display_name="Irene Flores (early 40s)",
        timbre_descriptor=(
            "warm authoritative Mexican-American mother in her early 40s, crisp alto-mezzo projection "
            "calling down a wood-floored hallway, brisk affectionate exasperation"
        ),
    ),
    "lorene": VoiceProfileSpec(
        character_id="lorene",
        display_name="Lorene Flores (12)",
        timbre_descriptor=(
            "bright energetic 12-year-old girl voice, cheerful playful inflection calling back from "
            "her bedroom doorway"
        ),
    ),
    "esperanza": VoiceProfileSpec(
        character_id="esperanza",
        display_name="Esperanza Flores (14)",
        timbre_descriptor=(
            "sharp expressive 14-year-old Mexican-American teen girl alto, proud older-sister poise "
            "with quick sibling teasing"
        ),
    ),
    "jose": VoiceProfileSpec(
        character_id="jose",
        display_name="Jose Flores (mid-40s)",
        timbre_descriptor=(
            "grounded mid-40s Mexican-American factory mechanic baritone, unhurried dry warmth, "
            "weathered shop-floor resonance"
        ),
    ),
    "wilfredo": VoiceProfileSpec(
        character_id="wilfredo",
        display_name="Wilfredo Flores (29 / late 60s)",
        timbre_descriptor=(
            "courtly Mexico City-educated constitutional lawyer baritone, dignified formal diction "
            "with crisp Spanish-inflected cadence"
        ),
    ),
    "landesman": VoiceProfileSpec(
        character_id="landesman",
        display_name="Mr. Landesman (late 40s)",
        timbre_descriptor=(
            "weary caring late-40s public high school art teacher baritone, pragmatic raspy classroom projection"
        ),
    ),
    "consuelo": VoiceProfileSpec(
        character_id="consuelo",
        display_name="Mrs. Consuelo Fernandez (50s)",
        timbre_descriptor=(
            "warm maternal 50s Mexican-American neighbor contralto, expressive bilingual Spanish-English cadence"
        ),
    ),
    "tilda": VoiceProfileSpec(
        character_id="tilda",
        display_name="Aunt Matilda 'Tilda' Flores (74)",
        timbre_descriptor=(
            "frail yet iron-willed 74-year-old Mexico City matriarch alto, aristocratic Spanish-accented English "
            "with dry wit"
        ),
    ),
    "callen": VoiceProfileSpec(
        character_id="callen",
        display_name="John J. Callen (early 70s)",
        timbre_descriptor=(
            "commanding early-70s Orange County probate attorney bass-baritone, clipped courtroom projection "
            "and dry patrician gravel"
        ),
    ),
    "ray": VoiceProfileSpec(
        character_id="ray",
        display_name="Ray Prieto (17)",
        timbre_descriptor="affable 17-year-old Santa Amelia letterman tenor-baritone, hesitant loyal inflection",
    ),
    "artie": VoiceProfileSpec(
        character_id="artie",
        display_name="Artie Lopez (17)",
        timbre_descriptor="quick-mouthed wiry 17-year-old Santa Amelia teen tenor, sharp defensive streetwise snap",
    ),
    "george": VoiceProfileSpec(
        character_id="george",
        display_name="George Fleischer (50s)",
        timbre_descriptor="blustery 50s showroom car salesman baritone shifting from patronizing sneer to hushed deference",
    ),
    "grober": VoiceProfileSpec(
        character_id="grober",
        display_name="Andy Grober (early 70s)",
        timbre_descriptor="booming genial early-70s dealership owner baritone, polished Chamber-of-Commerce warmth",
    ),
    "castillo": VoiceProfileSpec(
        character_id="castillo",
        display_name="Generalissimo Alfonso Alondra y Castillo (62)",
        timbre_descriptor=(
            "velvet-quiet lethal 62-year-old Latin American head-of-state baritone, clipped West Point English "
            "and aristocratic Castilian Spanish"
        ),
    ),
    "roddie": VoiceProfileSpec(
        character_id="roddie",
        display_name="Roderigo 'Roddie' Alondra y Castillo (18)",
        timbre_descriptor=(
            "silky aristocratic 18-year-old prep-school baritone, controlled low-volume precision "
            "with patrician Latin American cadence"
        ),
    ),
    "schuler": VoiceProfileSpec(
        character_id="schuler",
        display_name="Dean Allen Schuler (late 50s)",
        timbre_descriptor="dry nasal late-50s academic dean tenor-baritone, pompous measured Socratic cadence",
    ),
    "lester": VoiceProfileSpec(
        character_id="lester",
        display_name="Lester Worthington (18)",
        timbre_descriptor="broad country-club Southern drawl baritone, 18-year-old prep senior",
    ),
    "hargrove": VoiceProfileSpec(
        character_id="hargrove",
        display_name="Mrs. Hargrove (40s)",
        timbre_descriptor="bright brisk 40s boarding-house matron mezzo-soprano, cheerful etiquette-coach crispness",
    ),
    "lenny": VoiceProfileSpec(
        character_id="lenny",
        display_name="Leonard 'Lenny' Rosenfeld (20-21)",
        timbre_descriptor=(
            "rapid-fire crisp Eastern-educated 20-year-old baritone-tenor, theatrical wit masking raw vulnerability"
        ),
    ),
    "harry": VoiceProfileSpec(
        character_id="harry",
        display_name="Harry Rosenfeld (52)",
        timbre_descriptor="smooth authoritative 52-year-old Hollywood studio chairman baritone, effortless executive calm",
    ),
    "dong": VoiceProfileSpec(
        character_id="dong",
        display_name="Dong (21)",
        timbre_descriptor="quiet composed 21-year-old Vietnamese-American physics student tenor, dry understated warmth",
    ),
    "schwartzberg": VoiceProfileSpec(
        character_id="schwartzberg",
        display_name="Mr. Herman Schwartzberg (early 50s)",
        timbre_descriptor=(
            "deeply humane early-50s New York painter baritone, nervous classroom stammer in groups "
            "giving way to fluent passionate clarity one-on-one"
        ),
    ),
    "natalie": VoiceProfileSpec(
        character_id="natalie",
        display_name="Natalie Simpson (17-18)",
        timbre_descriptor=(
            "poised luminous 17-year-old Black-and-Chinese-American alto-mezzo, dry Westside wit "
            "and earnest emotional directness"
        ),
    ),
    "arthur": VoiceProfileSpec(
        character_id="arthur",
        display_name="Arthur Simpson (52)",
        timbre_descriptor="measured resonant 52-year-old bank president bass-baritone, self-made View Park authority",
    ),
    "eleanor": VoiceProfileSpec(
        character_id="eleanor",
        display_name="Eleanor Chen-Simpson (49)",
        timbre_descriptor="crisp velvet-steel 49-year-old municipal-bond partner alto, appellate courtroom precision",
    ),
    "ensemble": VoiceProfileSpec(
        character_id="ensemble",
        display_name="Supporting Day Player",
        timbre_descriptor="naturalistic period 1981 supporting character voice with clean room-matched acoustics",
    ),
}


@dataclass(frozen=True, slots=True)
class DepthStagingSpec:
    """Explicit 3-plane Z-space staging and lens/environmental cues."""

    foreground: str
    midground: str
    background: str
    lighting_and_dof: str
    environmental_clock: str


@dataclass(frozen=True, slots=True)
class TimedBeatSpec:
    """A bracketed time window within a 15-second shot preventing stretched slow-motion drift."""

    window: str
    phase: str  # "anticipation" | "real_time_action" | "frame_exit" | "ma_hold"
    instruction: str

    def __post_init__(self) -> None:
        if not self.window.strip() or not self.instruction.strip():
            raise PipelineValidationError("TimedBeatSpec window and instruction must be non-empty.")


@dataclass(frozen=True, slots=True)
class AnimationRulesConfig:
    """Immutable production guardrails and continuity policies applied during prompt compilation."""

    clip_duration_sec: int = 15
    camera_mode: CameraMode | str = CameraMode.STATIC_TRIPOD_ONLY
    max_image_references_per_clip: int = 1
    allow_pan: bool = False
    allow_tilt: bool = False
    allow_zoom: bool = False
    allow_text_writing_on_paper: bool = False
    allow_transitions_or_dissolves: bool = False
    forbid_indoor_weather_debris: bool = True
    max_snoopy_plush_count: int = 1
    car_free_front_window: bool = True
    prompt_profile: PromptProfile | str = PromptProfile.ENRICHED_GHIBLI
    voice_continuity_strategy: VoiceContinuityStrategy | str = (
        VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM
    )

    def __post_init__(self) -> None:
        if self.clip_duration_sec <= 0:
            raise PipelineValidationError(
                f"clip_duration_sec must be positive, got {self.clip_duration_sec}."
            )
        if self.max_image_references_per_clip < 1:
            raise PipelineValidationError(
                f"max_image_references_per_clip must be >= 1, got {self.max_image_references_per_clip}."
            )
        if self.max_snoopy_plush_count < 0:
            raise PipelineValidationError(
                f"max_snoopy_plush_count must be >= 0, got {self.max_snoopy_plush_count}."
            )
        try:
            object.__setattr__(self, "camera_mode", CameraMode(self.camera_mode))
        except ValueError as exc:
            raise PipelineValidationError(
                f"Unsupported camera_mode {self.camera_mode!r}; expected {CameraMode.STATIC_TRIPOD_ONLY.value!r}."
            ) from exc

        try:
            object.__setattr__(self, "prompt_profile", PromptProfile(self.prompt_profile))
        except ValueError as exc:
            valid_profiles = ", ".join(p.value for p in PromptProfile)
            raise PipelineValidationError(
                f"Unsupported prompt_profile {self.prompt_profile!r}; expected one of [{valid_profiles}]."
            ) from exc

        try:
            object.__setattr__(
                self,
                "voice_continuity_strategy",
                VoiceContinuityStrategy(self.voice_continuity_strategy),
            )
        except ValueError as exc:
            valid_vo = ", ".join(v.value for v in VoiceContinuityStrategy)
            raise PipelineValidationError(
                f"Unsupported voice_continuity_strategy {self.voice_continuity_strategy!r}; "
                f"expected one of [{valid_vo}]."
            ) from exc


PAN_PATTERN: re.Pattern[str] = re.compile(
    r"\b(?<!no\s)(?:pan(?:s|ning|ned)?\s+(?:left|right|across|toward|to)|whip[- ]pan|truck(?:s|ing|ed)?\s+(?:left|right))\b",
    re.IGNORECASE,
)
TILT_PATTERN: re.Pattern[str] = re.compile(
    r"\b(?<!no\s)(?:tilt(?:s|ing|ed)?\s+(?:up|down)|pedestal\s+(?:up|down)|crane\s+(?:up|down))\b",
    re.IGNORECASE,
)
ZOOM_PATTERN: re.Pattern[str] = re.compile(
    r"\b(?<!no\s)(?:zoom(?:s|ing|ed)?|push[- ]in|pull[- ]back|dolly(?:\s+(?:in|out|forward|back))?)\b",
    re.IGNORECASE,
)
PAPER_TEXT_PATTERN: re.Pattern[str] = re.compile(
    r"\b(?<!no\s)(?<!without\sany\s)(?:lettering\s+['\"A-Z]|writes?\s+the\s+words?|writing\s+text|penciling\s+block\s+letters|POWER\s+TO\s+THE\s+PEOPLE)\b",
    re.IGNORECASE,
)
TRANSITION_PATTERN: re.Pattern[str] = re.compile(
    r"\b(?<!no\s)(?:dissolves?\s+(?:to|into)|cross[- ]?fades?|fade\s+(?:in|out|to\s+black)|wipe\s+to)\b",
    re.IGNORECASE,
)
MULTI_SNOOPY_PATTERN: re.Pattern[str] = re.compile(
    r"\b(?:two|three|multiple|several|both|second|duplicate)\s+(?:goggled\s+)?(?:aviator\s+|pilot\s+)?snoop(?:y|ys|ies)\b",
    re.IGNORECASE,
)
INDOOR_DEBRIS_PATTERN: re.Pattern[str] = re.compile(
    r"\b(?<!no\s)(?<!zero\s)(?<!without\s)(?:leaves\s+blowing|blowing\s+leaves|autumn\s+leaves|falling\s+leaves|swirling\s+leaves|indoor\s+windstorm)\b",
    re.IGNORECASE,
)
DAMPING_ADVERB_PATTERN: re.Pattern[str] = re.compile(
    r"\b(?:gently|calmly|quietly|steadily|slowly|gradually|dreamy|ethereal|floating|hovering|unhurriedly)\b",
    re.IGNORECASE,
)


def build_forbidden_patterns(
    rules: AnimationRulesConfig,
    *,
    is_interior_shot: bool = True,
) -> list[tuple[str, re.Pattern[str]]]:
    """Builds the active forbidden-regex list dynamically from AnimationRulesConfig flags."""
    patterns: list[tuple[str, re.Pattern[str]]] = []
    if not rules.allow_pan:
        patterns.append(("camera pan", PAN_PATTERN))
    if not rules.allow_tilt:
        patterns.append(("camera tilt", TILT_PATTERN))
    if not rules.allow_zoom:
        patterns.append(("camera zoom/push", ZOOM_PATTERN))
    if not rules.allow_text_writing_on_paper:
        patterns.append(("writing text on paper", PAPER_TEXT_PATTERN))
    if not rules.allow_transitions_or_dissolves:
        patterns.append(("optical transition/dissolve", TRANSITION_PATTERN))
    if rules.max_snoopy_plush_count == 1:
        patterns.append(("duplicate Snoopy plush", MULTI_SNOOPY_PATTERN))
    if rules.forbid_indoor_weather_debris and is_interior_shot:
        patterns.append(("indoor blowing leaves/debris hallucination", INDOOR_DEBRIS_PATTERN))
    return patterns


@dataclass(frozen=True, slots=True)
class CutAnimationSpec:
    """Specification for a single locked-camera 2D animated cut, prop physics, and continuity rules."""

    cut_id: str
    title: str
    single_keyframe_ref: str
    action_prompt: str
    spoken_line: str | None = None
    speech_mode: SpeechMode | str = SpeechMode.NONE
    voice_profile_id: str = ""
    framing_lens: str = ""
    shot_scale: ShotScale | str = ShotScale.MEDIUM
    is_interior: bool = True
    canonical_room_ref: str = ""
    canonical_prop_refs: tuple[str, ...] = ()
    character_look_refs: tuple[str, ...] = ()
    prop_trajectory: PropTrajectoryMode | str = PropTrajectoryMode.STATIC_IN_PLACE
    frame0_plate_rule: str = ""
    exit_or_entry_vector: str = ""
    depth_staging: DepthStagingSpec | None = None
    timed_beats: tuple[TimedBeatSpec, ...] = ()
    micro_acting_note: str = ""
    recommended_cel_cadence: CelCadence | str = CelCadence.TWOS_12IN24

    def __post_init__(self) -> None:
        if not self.cut_id or not self.cut_id.strip():
            raise PipelineValidationError("cut_id must be a non-empty string.")
        if not self.title or not self.title.strip():
            raise PipelineValidationError(f"Cut {self.cut_id}: title must be a non-empty string.")
        if not self.single_keyframe_ref or not self.single_keyframe_ref.strip():
            raise PipelineValidationError(
                f"Cut {self.cut_id}: single_keyframe_ref must be a non-empty string."
            )
        if not self.action_prompt or not self.action_prompt.strip():
            raise PipelineValidationError(
                f"Cut {self.cut_id}: action_prompt must be a non-empty string."
            )

        try:
            normalized_mode = SpeechMode(self.speech_mode)
        except ValueError as exc:
            valid_modes = ", ".join(m.value for m in SpeechMode)
            raise PipelineValidationError(
                f"Cut {self.cut_id}: invalid speech_mode {self.speech_mode!r}; expected one of [{valid_modes}]."
            ) from exc
        object.__setattr__(self, "speech_mode", normalized_mode)

        try:
            object.__setattr__(self, "shot_scale", ShotScale(self.shot_scale))
        except ValueError as exc:
            valid_s = ", ".join(s.value for s in ShotScale)
            raise PipelineValidationError(
                f"Cut {self.cut_id}: invalid shot_scale {self.shot_scale!r}; expected one of [{valid_s}]."
            ) from exc

        try:
            object.__setattr__(self, "prop_trajectory", PropTrajectoryMode(self.prop_trajectory))
        except ValueError as exc:
            valid_t = ", ".join(t.value for t in PropTrajectoryMode)
            raise PipelineValidationError(
                f"Cut {self.cut_id}: invalid prop_trajectory {self.prop_trajectory!r}; expected one of [{valid_t}]."
            ) from exc

        try:
            object.__setattr__(
                self, "recommended_cel_cadence", CelCadence(self.recommended_cel_cadence)
            )
        except ValueError as exc:
            valid_cadences = ", ".join(c.value for c in CelCadence)
            raise PipelineValidationError(
                f"Cut {self.cut_id}: invalid recommended_cel_cadence {self.recommended_cel_cadence!r}; "
                f"expected one of [{valid_cadences}]."
            ) from exc

        has_line = bool(self.spoken_line and self.spoken_line.strip())
        if normalized_mode == SpeechMode.NONE and self.spoken_line is not None:
            raise PipelineValidationError(
                f"Cut {self.cut_id}: spoken_line is provided but speech_mode is 'none' "
                "(dialogue would be silently dropped)."
            )
        if normalized_mode != SpeechMode.NONE and not has_line:
            raise PipelineValidationError(
                f"Cut {self.cut_id}: speech_mode is {normalized_mode.value!r} but spoken_line is empty."
            )

        if self.voice_profile_id and self.voice_profile_id not in VOICE_PROFILES:
            raise PipelineValidationError(
                f"Cut {self.cut_id}: unknown voice_profile_id {self.voice_profile_id!r}."
            )

        object.__setattr__(self, "canonical_prop_refs", tuple(self.canonical_prop_refs))
        object.__setattr__(self, "character_look_refs", tuple(self.character_look_refs))
        object.__setattr__(self, "timed_beats", tuple(self.timed_beats))


@dataclass(frozen=True, slots=True)
class ClipMediaInfo:
    """Probed media stream metadata for an input clip prior to 4K mastering."""

    path: Path
    width: int
    height: int
    duration_sec: float
    has_audio: bool
    fps: str


SCENE_01_17_CUTS: tuple[CutAnimationSpec, ...] = (
    CutAnimationSpec(
        "00",
        "Bedroom master",
        "fh-freddie-bedroom-master",
        "Wide locked shot of teen boy sketching at sunlit oak desk under open car-free casement window.",
        framing_lens="Wide · 24 mm",
        shot_scale=ShotScale.WIDE,
        canonical_room_ref="fh-freddie-bedroom-4walls-01",
        canonical_prop_refs=("fh-freddie-desk-window-01", "fh-prop-grocery-sack-01"),
        character_look_refs=("look-alfredo-freddie-flores-01", "fh-freddie-full-arms-01"),
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Freddie seated in wooden desk chair with vine charcoal held in right hand; brown grocery sack on floor beside chair; open casement window car-free.",
        depth_staging=DepthStagingSpec(
            foreground="Dark shadowed oak doorway edge on frame left and warm dust motes in diagonal sunbeam",
            midground="Sharp cel focus on Freddie (17, white crew tee, smudged knuckles) hunched dynamically at sunlit oak desk",
            background="Open car-free casement window with sheer white curtain hem breathing faintly and Maple Street palms outside",
            lighting_and_dof="Deep 24mm architectural focus with warm amber July key light and cool cel shadow bounce",
            environmental_clock="Lazy sunlit dust motes contrasting crisp real-time sketching strokes; zero indoor wind debris",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:04", "anticipation", "Freddie leans in over the desk, eyes darting between his left knuckles and the cream sheet."),
            TimedBeatSpec("00:04-00:10", "real_time_action", "Right hand executes three brisk vine-charcoal strokes at natural real-time speed while keeping charcoal gripped."),
            TimedBeatSpec("00:10-00:15", "ma_hold", "Freddie props his chin on his left palm with charcoal still pinched in right fingers, holding still."),
        ),
        micro_acting_note="Collar of white crew tee shifts half a beat after Freddie leans onto his palm.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "01",
        "Charcoal tip",
        "fh-cut01-charcoal-tip",
        "Locked 15-degree macro desktop skim; right hand poised with vine charcoal above toothy cream paper then pulls one crisp dry contour line and exits frame right.",
        framing_lens="Extreme close · 85 mm macro",
        shot_scale=ShotScale.EXTREME_CLOSE,
        canonical_room_ref="fh-freddie-desk-window-01",
        canonical_prop_refs=("fh-prop-vine-charcoal-01", "fh-prop-charcoal-sketch-01"),
        character_look_refs=("look-alfredo-freddie-flores-01", "fh-freddie-full-arms-01"),
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="85mm macro close-up of right fingertips gripping vine charcoal 3mm above cream paper tooth.",
        exit_or_entry_vector="exits_frame_right",
        depth_staging=DepthStagingSpec(
            foreground="Out-of-focus foreground edge of yellow pencil and fine charcoal dust grains on textured paper tooth",
            midground="Tack-sharp macro focus on charcoal-smudged fingertips and tapered black vine charcoal tip",
            background="Softly blurred oak desk grain and sunlit window rim bokeh in shallow 85mm depth of field",
            lighting_and_dof="Shallow 85mm macro DOF with raking side sunlight catching paper grain and carbon flecks",
            environmental_clock="Tiny loose charcoal flecks settling immediately on paper tooth after stroke",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:03", "anticipation", "Fingers make one crisp grip adjustment on the vine charcoal stick 3mm above the sheet."),
            TimedBeatSpec("00:03-00:07", "real_time_action", "Snappy real-time wrist pull draws one bold dry charcoal contour line across paper, shedding tiny carbon flecks."),
            TimedBeatSpec("00:07-00:15", "frame_exit", "Hand and vine charcoal lift cleanly and exit off-frame right, leaving a still macro hold on the fresh charcoal line."),
        ),
        micro_acting_note="Clean hand exit off-frame right makes cutting into the overhead drawing effortless.",
        recommended_cel_cadence=CelCadence.ADAPTIVE_TWOS,
    ),
    CutAnimationSpec(
        "02",
        "The drawing",
        "fh-cut02-overhead-drawing",
        "Locked 90-degree overhead close-up of working-forearms charcoal sheet weighted flat on sunlit oak desk with eraser, 3 charcoal sticks, and yellow pencil; zero text.",
        framing_lens="Overhead close · 50 mm",
        shot_scale=ShotScale.CLOSE_UP,
        canonical_room_ref="fh-freddie-desk-window-01",
        canonical_prop_refs=(
            "fh-prop-charcoal-sketch-01",
            "fh-prop-kneaded-eraser-01",
            "fh-prop-vine-charcoal-01",
            "fh-prop-yellow-pencil-01",
        ),
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="Top-down close-up of charcoal forearm sketch flat on oak desk; no hands in Frame 0 so nothing snaps back.",
        exit_or_entry_vector="enters_and_exits_bottom",
        depth_staging=DepthStagingSpec(
            foreground="Warm shadow edge of window mullion bar crossing upper rim of desk",
            midground="Sharp top-down cel focus on cream drawing paper weighted flat at corners by 3 vine sticks, kneaded eraser, and yellow pencil; zero text",
            background="Rich warm oak desktop grain framing all four borders of the heavy drawing sheet",
            lighting_and_dof="Crisp 50mm tabletop focus with warm afternoon sunlight",
            environmental_clock="Faint sunlit window-mullion shadow shifting subtly across top oak border; paper stays flat",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:04", "ma_hold", "Clean overhead close-up of the anatomical forearm charcoal study lying flat on oak grain."),
            TimedBeatSpec("00:04-00:08", "real_time_action", "Freddie's right fingertips enter from bottom frame edge, flick two loose charcoal crumbs off the knuckle line, and withdraw cleanly out of frame bottom."),
            TimedBeatSpec("00:08-00:15", "ma_hold", "Unobstructed overhead hold on the charcoal study with zero text on paper."),
        ),
        micro_acting_note="Hand enters and exits bottom edge cleanly rather than lingering in-frame.",
        recommended_cel_cadence=CelCadence.ADAPTIVE_TWOS,
    ),
    CutAnimationSpec(
        "03",
        "Freddie studies his hand",
        "fh-cut03-studies-hand",
        "Locked reverse desk-height medium-close shot; teen boy squints at his raised left hand with full arm in frame, flexing fingers and knuckles.",
        framing_lens="Reverse medium-close · 50 mm",
        shot_scale=ShotScale.MEDIUM_CLOSE,
        canonical_room_ref="fh-freddie-bedroom-4walls-01",
        character_look_refs=("look-alfredo-freddie-flores-01", "fh-freddie-full-arms-01"),
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="Freddie seated at desk raising bare left arm and hand in front of squinting face; full arm visible.",
        depth_staging=DepthStagingSpec(
            foreground="Out-of-focus rim of blue tissue box along bottom desk edge",
            midground="Sharp cel focus on Freddie's raised bare left forearm and flexed knuckles in front of his squinting eyes and pink cold-reddened nose",
            background="Softly separated bedroom bookshelves and warm plaster wall in shadow",
            lighting_and_dof="50mm medium-shallow DOF rim-lighting Freddie's raised knuckles against darker interior wall",
            environmental_clock="Dust motes drifting slowly through sunlit rim-light beam",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:05", "real_time_action", "Freddie clenches then splays his raised left fingers briskly once to pop the knuckle tendons."),
            TimedBeatSpec("00:05-00:10", "real_time_action", "He turns his wrist a quarter-turn, squinting critically with a quick summer-cold sniffle."),
            TimedBeatSpec("00:10-00:15", "ma_hold", "Left hand holds a taut anatomical pose while his gaze locks on the middle knuckle."),
        ),
        micro_acting_note="Quick nasal sniffle and brow furrow mid-rotation sell his head cold.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "04",
        "The second attempt (eraser snap-back eliminated)",
        "fh-cut04-kneaded-eraser",
        "Locked 45-degree close insert; right hand dabs gray kneaded eraser firmly onto sketched knuckles twice, keeps the eraser pinched in fingers, and pulls hand + eraser cleanly out of frame top-right.",
        framing_lens="45° close insert · 65 mm",
        shot_scale=ShotScale.CLOSE_UP,
        canonical_room_ref="fh-freddie-desk-window-01",
        canonical_prop_refs=("fh-prop-kneaded-eraser-01", "fh-prop-charcoal-sketch-01"),
        character_look_refs=("fh-freddie-full-arms-01",),
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="ANTI-SNAP-BACK: Gray kneaded eraser starts pinched in Freddie's right thumb/forefinger over the knuckle sketch. NEVER put the eraser down on the desk—keep it pinched in hand as hand + eraser exit top-right together!",
        exit_or_entry_vector="exits_frame_top_right_holding_eraser",
        depth_staging=DepthStagingSpec(
            foreground="Softly blurred vine charcoal sticks in lower-left foreground corner",
            midground="Sharp 65mm close-up on Freddie's right fingertips gripping putty-gray kneaded eraser against sketched charcoal knuckles",
            background="Sunlit oak desk grain falling into warm soft focus",
            lighting_and_dof="65mm close insert with crisp putty texture and shallow background falloff",
            environmental_clock="Warm afternoon sunbeam glinting across paper tooth; zero wind",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:03", "anticipation", "Thumb squeezes the gray kneaded eraser once in-hand to form a fresh putty tip."),
            TimedBeatSpec("00:03-00:08", "real_time_action", "Fingers press and lift the kneaded eraser briskly twice against the charcoal knuckle lines while keeping the eraser firmly gripped."),
            TimedBeatSpec("00:08-00:15", "frame_exit", "Right hand—still holding the gray kneaded eraser—pulls cleanly up and completely out of frame top-right and does NOT re-enter, leaving a clean static hold on the lightened charcoal knuckles."),
        ),
        micro_acting_note="Never releasing the eraser on the desk eliminates Frame-0 cross-attention snap-back completely.",
        recommended_cel_cadence=CelCadence.ADAPTIVE_TWOS,
    ),
    CutAnimationSpec(
        "05",
        "The sneeze (clean downward off-frame tissue exit)",
        "fh-cut05-sneeze",
        "Locked 3/4 desk medium shot; teen boy sneezes, snatches white tissue from blue box, crumples it into his palm, and pitches it downward completely off-frame bottom-right toward the floor.",
        framing_lens="Medium · 35 mm",
        shot_scale=ShotScale.MEDIUM,
        canonical_room_ref="fh-freddie-desk-window-01",
        canonical_prop_refs=("fh-prop-tissue-box-01", "fh-prop-wadded-tissue-01"),
        character_look_refs=("look-alfredo-freddie-flores-01", "fh-freddie-full-arms-01"),
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="ANTI-SNAP-BACK: Blue tissue box sits at desk corner; desk surface has NO loose wadded tissues. Freddie throws tissue DOWNWARD past bottom-right frame border (never onto the desk!) so it exits frame completely.",
        exit_or_entry_vector="exits_frame_bottom_right_downward",
        depth_staging=DepthStagingSpec(
            foreground="Blue cardboard tissue box at lower-left desk corner in crisp cel linework",
            midground="Freddie at 3/4 angle in desk chair with tousled dark hair and pink cold nose, empty floor drop-zone to his right",
            background="Sunlit casement window behind him with sheer curtain hem barely stirring",
            lighting_and_dof="35mm medium framing showing Freddie's right arm clear path downward past desk edge",
            environmental_clock="Subtle sunlit dust motes contrasting the sudden crisp sneeze",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:03", "anticipation", "Freddie's breath hitches sharply, shoulders rising and eyes squeezing shut."),
            TimedBeatSpec("00:03-00:08", "real_time_action", "Crisp real-time sneeze whips hair forward; hand plucks one white tissue from blue box, wipes nose once, and crushes tissue tightly inside closed fist."),
            TimedBeatSpec("00:08-00:11", "frame_exit", "Right arm swings below desk level and flicks the wadded tissue briskly DOWNWARD off-screen past the bottom-right frame border (never onto the desktop); tissue stays gone off-screen."),
            TimedBeatSpec("00:11-00:15", "ma_hold", "Empty-handed right arm rests down on his lap out of sight as Freddie exhales and holds."),
        ),
        micro_acting_note="Throwing downward past bottom-right border (never onto desk) directly sets up Cut 06's top-left entry.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "06",
        "The toss (off-screen top entry at real gravity, zero mid-air hover)",
        "fh-cut06-floor-toss",
        "Locked low floor-level close-up of brown kraft grocery sack beside wooden chair legs; empty air at start, then a crumpled white tissue drops briskly from off-screen top-left straight into the sack.",
        framing_lens="Low close-up · 35 mm",
        shot_scale=ShotScale.CLOSE_UP,
        canonical_room_ref="fh-freddie-bedroom-4walls-01",
        canonical_prop_refs=("fh-prop-wadded-tissue-01", "fh-prop-grocery-sack-01"),
        prop_trajectory=PropTrajectoryMode.ENTER_FROM_OFFSCREEN,
        frame0_plate_rule="CRITICAL ANTI-HOVER RULE: Frame 0 MUST NOT depict any tissue floating in mid-air! Frame 0 shows ONLY empty sunlit air above the open brown kraft grocery sack beside wooden chair leg.",
        exit_or_entry_vector="enters_from_offscreen_top_left_fast_gravity",
        depth_staging=DepthStagingSpec(
            foreground="Dark silhouette of turned wooden desk-chair leg framing left edge",
            midground="Sharp close-up on creased brown kraft grocery sack mouth sitting on sunlit oak floor planks",
            background="Warm bedroom baseboard and soft shadow falloff",
            lighting_and_dof="35mm floor-level close-up isolating the open mouth of the kraft grocery sack in a diagonal sunbeam",
            environmental_clock="Still sunbeam disturbed briefly by the fast-falling tissue",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:03", "ma_hold", "Completely empty sunlit air above the open brown kraft grocery sack on the floor—no mid-air object."),
            TimedBeatSpec("00:03-00:04", "real_time_action", "A crumpled white tissue enters rapidly from OFF-SCREEN TOP-LEFT under full real-world 9.8 m/s2 gravity (fast 0.6-second drop, zero mid-air floating) and lands straight inside the open brown grocery sack."),
            TimedBeatSpec("00:04-00:15", "ma_hold", "Kraft paper rim gives one tiny crisp crinkle and rests completely still with the tissue hidden inside."),
        ),
        micro_acting_note="Starting with empty air in Frame 0 cures slow mid-air hovering completely.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "07",
        "July through the window (tight sill-and-desk-corner framing, chair excluded)",
        "fh-window-pov-01",
        "Locked medium-close window-sill view framed past the chair over sunlit front corner of oak desk—sketch corner weighted flat under wooden pencil box—out open casement window to car-free Maple Street heat shimmer.",
        spoken_line="If you've never spent July in Santa Amelia, California, with a summer head cold and the air conditioner unplugged, take my word for it: you don't breathe air, you chew it.",
        speech_mode=SpeechMode.OFFSCREEN_VOICEOVER,
        voice_profile_id="freddie",
        framing_lens="Medium-close sill · 50 mm",
        shot_scale=ShotScale.MEDIUM_CLOSE,
        is_interior=False,
        canonical_room_ref="fh-window-pov-01",
        canonical_prop_refs=("fh-exterior-street-01", "fh-freddie-desk-window-01"),
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="CONTINUITY FIX: Tight 50mm framing from the front window sill forward—desk chair is BEHIND the camera (never shown empty!), and any visible paper corner is weighted under a heavy wooden pencil box so sheets do NOT rustle wildly.",
        depth_staging=DepthStagingSpec(
            foreground="Sunlit front oak window sill, brass casement latch, and corner of heavy wooden pencil box holding paper flat (chair completely behind camera)",
            midground="Sun-bleached front yard and empty car-free Maple Street asphalt curb in crisp cel linework",
            background="Row of tall California fan palms and pastel stucco rooftops wavering in golden July heat haze",
            lighting_and_dof="50mm medium-close window frame compressing shimmering Maple Street heat waves behind crisp sill latch",
            environmental_clock="Vertical golden heat-haze ripples rising off street asphalt and slow distant palm sway; desk corner stays weighted still",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:05", "real_time_action", "Sheer white window-frame edge lifts slightly in warm air while weighted desk corner stays flat and undisturbed."),
            TimedBeatSpec("00:05-00:11", "real_time_action", "Golden July heat-shimmer waves waver steadily above empty Maple Street asphalt as distant palm fronds sway."),
            TimedBeatSpec("00:11-00:15", "ma_hold", "Sun-drenched neighborhood holds in heavy midsummer stillness."),
        ),
        micro_acting_note="Tighter 50mm sill framing excludes Freddie's chair completely so he never appears to vanish during his own voiceover.",
        recommended_cel_cadence=CelCadence.ONES_24FPS,
    ),
    CutAnimationSpec(
        "08",
        "Unplugged A/C",
        "fh-cut08-unplugged-ac",
        "Locked extreme close insert of silent beige wall air conditioner switched OFF with coiled gray cord and dangling two-prong plug beside empty ivory outlet.",
        spoken_line="Even healthy, air conditioning stuffs me right up.",
        speech_mode=SpeechMode.OFFSCREEN_VOICEOVER,
        voice_profile_id="freddie",
        framing_lens="Extreme close insert · 85 mm",
        shot_scale=ShotScale.EXTREME_CLOSE,
        canonical_room_ref="fh-freddie-bedroom-4walls-01",
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="Tight 85mm macro-style architectural insert of OFF dial, coiled cord, and unplugged prongs beside empty outlet—no people in frame.",
        depth_staging=DepthStagingSpec(
            foreground="Floating backlit dust motes drifting close to lens in warm bedroom air",
            midground="Sharp 85mm focus on silent beige wall A/C dial set to OFF, coiled gray cord, and two-prong plug hanging beside empty ivory wall outlet",
            background="Warm painted plaster wall with soft diagonal louver shadow",
            lighting_and_dof="85mm shallow close-up focus isolating metal plug prongs from soft plaster wall grain",
            environmental_clock="Dead-still plastic vent ribbon while tiny sunbeam dust motes drift lazily",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:06", "ma_hold", "Dead-still unplugged two-prong cord hangs motionless beside empty ivory receptacle."),
            TimedBeatSpec("00:06-00:11", "real_time_action", "Warm shaft of window light brightens slightly across the OFF dial as dust motes pass through foreground."),
            TimedBeatSpec("00:11-00:15", "ma_hold", "Silent unit remains motionless."),
        ),
        micro_acting_note="Zero mechanical vibration on the A/C chassis; unified external VO stem keeps Freddie's voice identical to Cut 07.",
        recommended_cel_cadence=CelCadence.ADAPTIVE_TWOS,
    ),
    CutAnimationSpec(
        "09",
        "Family inheritance",
        "fh-cut09-nightstand-meds",
        "Locked close-up nightstand insert of three amber medicine bottles, two nasal sprays, foil capsule sleeve, and wood-framed family photograph in warm light.",
        spoken_line="Mom says bad sinuses are the one heirloom the Flores family brought intact across the border.",
        speech_mode=SpeechMode.OFFSCREEN_VOICEOVER,
        voice_profile_id="freddie",
        framing_lens="Close insert · 50 mm",
        shot_scale=ShotScale.CLOSE_UP,
        canonical_room_ref="fh-freddie-bedroom-4walls-01",
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="50mm tabletop close-up accentuating the amber bottles, nasal sprays, and framed photo; unified Freddie VO stem prevents voice mutation.",
        depth_staging=DepthStagingSpec(
            foreground="Translucent amber prescription bottles catching warm rim highlights in close foreground",
            midground="Sharp cel focus on two white nasal spray bottles, foil capsule blister sleeve, and wood-framed Flores family photo",
            background="Softly blurred bedroom wallpaper and warm brass lamp base in shadow",
            lighting_and_dof="50mm tabletop shallow depth separating foreground amber glass refraction from framed family photo",
            environmental_clock="Subtle palm-dappled window glint shifting softly across portrait glass",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:05", "ma_hold", "Still-life close-up of amber bottles and framed family photo in warm afternoon glow."),
            TimedBeatSpec("00:05-00:10", "real_time_action", "Dappled window-light reflection glides slightly across the glass of the wood-framed family portrait."),
            TimedBeatSpec("00:10-00:15", "ma_hold", "Warm caustic highlight rests on the amber medicine bottles."),
        ),
        micro_acting_note="Paired with EXTERNAL_UNIFIED_STEM so Freddie's voiceover never changes voice actor on the nightstand cut.",
        recommended_cel_cadence=CelCadence.ADAPTIVE_TWOS,
    ),
    CutAnimationSpec(
        "10A",
        "The packing room",
        "fh-mamas-bedroom-packing",
        "Locked wide shot of mother in navy travel suit briskly folding pastel blouses into open brown leather suitcase on fringed bedspread.",
        framing_lens="Wide · 28 mm",
        shot_scale=ShotScale.WIDE,
        canonical_room_ref="fh-mamas-bedroom-4walls-01",
        canonical_prop_refs=("fh-prop-mamas-suitcase-01", "fh-prop-parents-wedding-portrait-01"),
        character_look_refs=("look-irene-flores-01",),
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="28mm wide establishing shot of Irene standing beside open brown suitcase on fringed bedspread holding one pastel blouse ready to fold.",
        depth_staging=DepthStagingSpec(
            foreground="Dark oak hallway doorframe edge framing left border and wooden dresser corner",
            midground="Irene Flores in navy 3-button wool skirt suit folding pastel blouses into open brown leather suitcase",
            background="Framed parents' wedding portrait above headboard and sunlit bedroom curtains",
            lighting_and_dof="28mm deep interior staging with warm afternoon sunlight; zero indoor debris",
            environmental_clock="Sheer bedroom curtain breathing faintly behind bedspread",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:06", "real_time_action", "Irene creases a pastel blouse in two brisk real-time folds and tucks it neatly into the brown leather suitcase."),
            TimedBeatSpec("00:06-00:10", "real_time_action", "Her hands press down firmly once to smooth the folded stack."),
            TimedBeatSpec("00:10-00:15", "ma_hold", "She pauses upright with hands on the suitcase rim, listening toward the open hallway door."),
        ),
        micro_acting_note="Steps cleanly from Wide (10A) into Medium-Close (10B) inside Mama's room.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "10B",
        "Irene calling down the hall",
        "fh-cut10b-irene-calling",
        "Locked medium-close shot in Mama's bedroom as Irene turns briskly toward open right hallway door and calls out down the hall.",
        spoken_line="Lorene! Leave the Snoopy! Your Aunt Matilda is dying, we're not opening a toy store in Mexico City!",
        speech_mode=SpeechMode.ONSCREEN_LIP_SYNC,
        voice_profile_id="irene",
        framing_lens="Medium-close · 50 mm",
        shot_scale=ShotScale.MEDIUM_CLOSE,
        canonical_room_ref="fh-mamas-bedroom-4walls-01",
        canonical_prop_refs=("fh-prop-mamas-suitcase-01",),
        character_look_refs=("look-irene-flores-01",),
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="Stepped-in 50mm medium-close waist-up framing on Irene (closer than 10A wide shot for smooth editorial progression).",
        depth_staging=DepthStagingSpec(
            foreground="Softly blurred upper edge of brown suitcase lid in lower-left corner",
            midground="Sharp 50mm medium-close focus on Irene's face, cream collar, and navy lapels turning toward open right doorway",
            background="Receding warm hallway doorframe and sunlit plaster wall beyond",
            lighting_and_dof="50mm medium-close portrait DOF keeping lip-sync crisp against soft background corridor",
            environmental_clock="Clean sunlit doorway air with tiny dust motes; zero indoor leaves",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:02", "anticipation", "Irene inhales sharply and pivots her head and shoulders briskly toward the open right hallway door."),
            TimedBeatSpec("00:02-00:11", "real_time_action", "Expressive real-time lip-sync as she calls down the hall with firm maternal authority and one brisk hand gesture."),
            TimedBeatSpec("00:11-00:15", "ma_hold", "She holds her gaze toward the doorway waiting for Lorene's answer."),
        ),
        micro_acting_note="Cream blouse collar and dark hair ends follow half a beat behind her brisk head turn.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "10C",
        "Threshold cat walk (low floor close-up out of Mama's doorway)",
        "fh-cut10c-doorway-hall",
        "Locked low floor-level medium-close shot of oak doorway threshold and sunlit woven hallway runner—no people in frame—as a sleek tabby housecat pads at a natural feline gait across the sunlit floor strip from left to right and exits cleanly off-frame right; zero indoor leaves.",
        framing_lens="Low floor medium-close · 50 mm",
        shot_scale=ShotScale.MEDIUM_CLOSE,
        canonical_room_ref="fh-hallway-4walls-01",
        canonical_prop_refs=("fh-prop-mamas-suitcase-01",),
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="CLOSER FLOOR ACCENTUATION: Tight low-angle 50mm framing on oak door molding, baseboard, and woven hallway runner sun-patch (no awkward wide empty ceiling). Tabby cat starts at left threshold edge and walks completely off-frame right.",
        exit_or_entry_vector="cat_exits_frame_right_clean",
        depth_staging=DepthStagingSpec(
            foreground="Shadowed oak doorstop and lower doorframe molding in close left foreground",
            midground="Sharp 50mm low-angle focus on warm sunlit hardwood threshold and woven hallway runner where the tabby cat's paws step",
            background="Softly receding hallway baseboard in clean indoor afternoon light; zero leaves or outdoor debris",
            lighting_and_dof="50mm floor-level medium-close DOF accentuating oak grain, woven runner texture, and cat silhouette",
            environmental_clock="Clean indoor sunbeam across the runner disturbed only by the cat's passing shadow; zero blowing leaves",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:02", "anticipation", "Low sunlit doorway threshold; tabby housecat steps into frame from behind the left oak jamb, ears flicking once at Irene's voice."),
            TimedBeatSpec("00:02-00:09", "frame_exit", "Cat pads smoothly at natural real-time feline gait across the sunlit woven runner from left to right, tail tip curving up as it walks completely OFF-FRAME RIGHT."),
            TimedBeatSpec("00:09-00:15", "ma_hold", "Empty sunlit oak threshold and woven runner hold in clean indoor stillness for an effortless cut."),
        ),
        micro_acting_note="Closer floor-level framing turns the cat crossing into an intentional Ozu pillow-shot transition and cuts cleanly once the tail clears frame-right.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "10D",
        "Down the hall (Lorene pretend-flying Pilot Snoopy out doorway & exiting)",
        "fh-cut10d-hallway-boombox",
        "Locked medium-wide one-point hallway shot with silver boombox on left console and open red suitcase outside sisters' door; clean indoor floor with zero leaves as 12-year-old Lorene darts playfully out of the sisters' doorway gripping single goggled Aviator Snoopy in both hands, banking him in a pretend-airplane swoop, then ducks back inside out of frame.",
        framing_lens="Medium-wide · 28 mm",
        shot_scale=ShotScale.MEDIUM_WIDE,
        canonical_room_ref="fh-hallway-4walls-01",
        canonical_prop_refs=(
            "fh-prop-sisters-red-suitcase-01",
            "fh-prop-lorene-school-portrait-01",
            "fh-prop-esperanza-school-portrait-01",
            "look-aviator-snoopy-01",
        ),
        character_look_refs=("look-lorene-flores-01",),
        prop_trajectory=PropTrajectoryMode.HAND_PUPPETED_ARC,
        frame0_plate_rule="INDOOR CLEANLINESS + PUPPETED FLIGHT: Clean indoor hallway runner (strictly ZERO leaves or outdoor debris!). Lorene starts just inside open far sisters' doorway holding the single goggled Aviator Snoopy plush in BOTH hands; Snoopy stays physically gripped in her hands 100% of frames (never floating unheld), and both Lorene + Snoopy duck back into the bedroom out of corridor view at end.",
        exit_or_entry_vector="emerges_sisters_door_swoops_and_exits_back_into_room",
        depth_staging=DepthStagingSpec(
            foreground="Silver cassette stereo boombox on dark wood console table and framed school portraits in sharp left foreground",
            midground="Clean woven hallway runner leading to open red suitcase outside sisters' doorway where Lorene (coral-pink tee, teal shorts) steps out banking Aviator Snoopy overhead in both hands",
            background="Sunlit doorway opening at end of clean indoor corridor; strictly zero blowing leaves or outdoor clutter",
            lighting_and_dof="Deep 28mm one-point perspective stepping out from 10C's tight floor shot to a lively corridor staging",
            environmental_clock="Clean indoor afternoon sunbeams; zero indoor wind or leaves",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:02", "anticipation", "Clean indoor hallway holds for a beat; Lorene peeks excitedly out of the open sisters' doorway holding the single goggled Aviator Snoopy plush up in both hands."),
            TimedBeatSpec("00:02-00:09", "real_time_action", "Lorene steps out beside the open red suitcase and playfully puppet-flies Aviator Snoopy in a sweeping figure-eight airplane bank with both hands—tilting her own shoulders like wings while keeping Snoopy firmly gripped."),
            TimedBeatSpec("00:09-00:15", "frame_exit", "Hearing Mama's call, Lorene grins and darts briskly back through the sisters' doorway with Snoopy in her arms, clearing the corridor for a clean static hallway hold."),
        ),
        micro_acting_note="Explicit 'puppet-flies with both hands gripping plush' coding syntax gives playful airplane motion without AI self-levitation or snap-back.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "11A",
        "The sisters' room (Pilot Snoopy snap-back fixed)",
        "fh-cut11a-sisters-room",
        "Locked wide shot inside sisters' room: Esperanza kneels folding blouses while Lorene holds single goggled Aviator Snoopy, answers cheerfully, and hugs him in her arms with no snapping.",
        spoken_line="Just the pilot one, Mama! He's got goggles, he likes airplanes!",
        speech_mode=SpeechMode.ONSCREEN_LIP_SYNC,
        voice_profile_id="lorene",
        framing_lens="Wide · 28 mm",
        shot_scale=ShotScale.WIDE,
        canonical_room_ref="fh-sisters-bedroom-4walls-01",
        canonical_prop_refs=("look-aviator-snoopy-01",),
        character_look_refs=("look-esperanza-flores-01", "look-lorene-flores-01"),
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Lorene stands inside sunlit bedroom holding the single goggled Aviator Snoopy plush at chest height; Snoopy stays cradled in her arms through Frame 15.",
        depth_staging=DepthStagingSpec(
            foreground="Softly framed corner of quilted twin bedspread and neat stack of folded clothes in lower foreground",
            midground="Esperanza (14, dusty-rose cardigan) kneeling on left while Lorene (12, coral-pink tee, teal shorts) stands right hugging the single goggled Aviator Snoopy plush",
            background="Sunlit bedroom window with pastel curtains and framed wall art in crisp 2D cel detail",
            lighting_and_dof="28mm deep two-sister staging in bright, warm afternoon sunlight",
            environmental_clock="Pastel window curtain hem lifting softly in summer air behind the sisters",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:02", "anticipation", "Lorene turns cheerfully toward the open bedroom doorway holding the single goggled Aviator Snoopy plush."),
            TimedBeatSpec("00:02-00:09", "real_time_action", "Lively real-time lip-sync as Lorene calls back to Mama and gives Aviator Snoopy one affectionate squeeze while Esperanza smiles and folds a blouse."),
            TimedBeatSpec("00:09-00:15", "ma_hold", "Lorene keeps Aviator Snoopy cradled snugly against her coral-pink tee in a natural hold with zero snap-back."),
        ),
        micro_acting_note="Snoopy's brown aviator scarf settles naturally after Lorene's squeeze.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "11B",
        "Pilot Snoopy scooped out of red suitcase (clean frame-exit cut)",
        "fh-cut11b-pilot-snoopy",
        "Locked close-up on the open red suitcase: single goggled Aviator Snoopy rests atop folded pastel dresses at start, then Lorene's hands reach in, scoop Aviator Snoopy up, and pull the plush and her hands completely out of frame top-right.",
        framing_lens="Close-up · 50 mm",
        shot_scale=ShotScale.CLOSE_UP,
        canonical_room_ref="fh-hallway-4walls-01",
        canonical_prop_refs=("fh-prop-sisters-red-suitcase-01", "look-aviator-snoopy-01"),
        character_look_refs=("look-lorene-flores-01",),
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="CLEAN PICKUP-AND-EXIT CHOREOGRAPHY: Frame 0 close-up shows the single goggled Aviator Snoopy plush nestled atop folded pastel dresses inside the open red suitcase (no hands in Frame 0). Lorene reaches in, picks Snoopy up, and pulls Snoopy + herself completely out of frame top-right!",
        exit_or_entry_vector="scoops_snoopy_and_exits_frame_top_right",
        depth_staging=DepthStagingSpec(
            foreground="Out-of-focus raised red hardshell lid rim and chrome latch along upper-left edge",
            midground="Sharp 50mm close-up on single goggled Aviator Snoopy plush resting on neatly folded pastel dresses inside open red suitcase",
            background="Warm hallway floor planks softly blurred beneath suitcase rim",
            lighting_and_dof="50mm close insert stepping tighter from 11A wide shot for crisp tactile detail",
            environmental_clock="Warm doorway sunlight glinting on chrome suitcase latch; zero indoor debris",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:03", "ma_hold", "Close-up of the single goggled Aviator Snoopy plush sitting atop folded pastel dresses in the open red suitcase."),
            TimedBeatSpec("00:03-00:08", "frame_exit", "Lorene's hands enter briskly from top-right, adjust Snoopy's leather aviator goggles once, scoop the plush firmly under both arms, and lift the plush and her hands completely OUT OF FRAME TOP-RIGHT."),
            TimedBeatSpec("00:08-00:15", "ma_hold", "Open red suitcase with pastel dresses holds empty and completely still—making the cut to Freddie in Cut 12 seamless."),
        ),
        micro_acting_note="Pulling Snoopy and hands completely out of frame leaves a clean pastel-dress pillow hold that cuts effortlessly into Cut 12.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
    CutAnimationSpec(
        "12",
        "Back to the page (wry smile, zero paper text)",
        "fh-cut12-freddie-wry-smile",
        "Locked over-shoulder medium-close shot; teen boy glances toward doorway with faint wry smile at the hallway exchange and returns to shading his knuckle sketch without any text on paper.",
        spoken_line="Hands were my hangup. Back in June, before summer vacation let out over at Santa Amelia High, Mister Landesman caught me erasing the same set of knuckles six times.",
        speech_mode=SpeechMode.OFFSCREEN_VOICEOVER,
        voice_profile_id="freddie",
        framing_lens="High over-shoulder medium-close · 50 mm",
        shot_scale=ShotScale.MEDIUM_CLOSE,
        canonical_room_ref="fh-freddie-desk-window-01",
        canonical_prop_refs=("fh-prop-charcoal-sketch-01", "fh-prop-yellow-pencil-01"),
        character_look_refs=("look-alfredo-freddie-flores-01", "fh-freddie-full-arms-01"),
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="50mm over-shoulder medium-close on Freddie at his desk holding yellow pencil over anatomical knuckle sketch; zero text on paper; paired with unified Freddie VO stem.",
        depth_staging=DepthStagingSpec(
            foreground="Softly blurred curve of Freddie's left shoulder and cheek in close over-shoulder foreground",
            midground="Sharp 50mm focus on Freddie's wry half-smile, smudged right hand gripping pencil, and charcoal knuckle sketch on cream paper with zero text",
            background="Sunlit oak desk corner and softly blurred blue tissue box in warm afternoon glow",
            lighting_and_dof="50mm intimate over-shoulder DOF separating shoulder silhouette from crisp charcoal sketch",
            environmental_clock="Lazy backlit dust motes drifting across warm window light",
        ),
        timed_beats=(
            TimedBeatSpec("00:00-00:04", "real_time_action", "Freddie glances toward his bedroom doorway with a quick, knowing wry half-smile and tiny amused exhale."),
            TimedBeatSpec("00:04-00:10", "real_time_action", "He turns back to the desk at natural speed and adds three crisp cross-hatching strokes to the knuckle shadow while keeping pencil gripped, zero text on paper."),
            TimedBeatSpec("00:10-00:15", "ma_hold", "Pencil stays poised in his fingers above the sketch in calm concentration as afternoon light holds."),
        ),
        micro_acting_note="Unified external VO stem ensures Freddie's voice matches Cuts 07, 08, and 09 seamlessly.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
    ),
)


def audit_prompt_motion_and_depth(cut: CutAnimationSpec) -> dict[str, Any]:
    """Evaluates a CutAnimationSpec for damping adverbs, beat timing, 3-plane depth, and prop exit hygiene."""
    damping_hits = sorted(
        {m.group(0).lower() for m in DAMPING_ADVERB_PATTERN.finditer(cut.action_prompt)}
    )
    has_beats = len(cut.timed_beats) >= 2
    has_ma_hold = any(b.phase == "ma_hold" for b in cut.timed_beats)
    has_three_planes = cut.depth_staging is not None and all(
        (
            cut.depth_staging.foreground.strip(),
            cut.depth_staging.midground.strip(),
            cut.depth_staging.background.strip(),
        )
    )
    return {
        "cut_id": cut.cut_id,
        "shot_scale": ShotScale(cut.shot_scale).value,
        "prop_trajectory": PropTrajectoryMode(cut.prop_trajectory).value,
        "has_frame0_plate_rule": bool(cut.frame0_plate_rule.strip()),
        "damping_adverbs_in_action": damping_hits,
        "has_timestamped_beats": has_beats,
        "has_ma_hold_window": has_ma_hold,
        "has_three_plane_depth": has_three_planes,
        "has_micro_acting_overlap": bool(cut.micro_acting_note.strip()),
        "recommended_cel_cadence": CelCadence(cut.recommended_cel_cadence).value,
    }


def audit_scene_continuity(cuts: Sequence[CutAnimationSpec]) -> dict[str, Any]:
    """Audits multi-cut continuity: same-room shot-scale stepping, VO voice consistency, and prop trajectories."""
    same_room_transitions: list[dict[str, Any]] = []
    scale_warnings: list[str] = []
    vo_missing_profile_warnings: list[str] = []

    for idx in range(len(cuts) - 1):
        curr_c = cuts[idx]
        next_c = cuts[idx + 1]
        if curr_c.canonical_room_ref and curr_c.canonical_room_ref == next_c.canonical_room_ref:
            same_scale = ShotScale(curr_c.shot_scale) == ShotScale(next_c.shot_scale)
            transition = {
                "from_cut": curr_c.cut_id,
                "to_cut": next_c.cut_id,
                "room": curr_c.canonical_room_ref,
                "from_scale": ShotScale(curr_c.shot_scale).value,
                "to_scale": ShotScale(next_c.shot_scale).value,
                "stepped_cleanly": not same_scale,
            }
            same_room_transitions.append(transition)
            if same_scale:
                scale_warnings.append(
                    f"Cuts {curr_c.cut_id} -> {next_c.cut_id} share room {curr_c.canonical_room_ref!r} "
                    f"without stepping shot_scale ({ShotScale(curr_c.shot_scale).value})."
                )

    for cut in cuts:
        if SpeechMode(cut.speech_mode) != SpeechMode.NONE and not cut.voice_profile_id:
            vo_missing_profile_warnings.append(
                f"Cut {cut.cut_id} ({SpeechMode(cut.speech_mode).value}) has no voice_profile_id anchor."
            )

    return {
        "same_room_transitions": same_room_transitions,
        "scale_step_warnings": scale_warnings,
        "voice_profile_warnings": vo_missing_profile_warnings,
        "exit_or_entry_cuts": [
            c.cut_id
            for c in cuts
            if PropTrajectoryMode(c.prop_trajectory)
            in (
                PropTrajectoryMode.EXIT_FRAME_CLEAN,
                PropTrajectoryMode.ENTER_FROM_OFFSCREEN,
                PropTrajectoryMode.HAND_PUPPETED_ARC,
            )
        ],
    }


def export_voiceover_script(
    cuts: Sequence[CutAnimationSpec] = SCENE_01_17_CUTS,
    clip_duration_sec: int = 15,
) -> dict[str, Any]:
    """Exports a unified recording / TTS cue sheet for offscreen voiceover so narrator voice stays 100% continuous."""
    vo_entries: list[dict[str, Any]] = []
    lip_sync_entries: list[dict[str, Any]] = []

    for index, cut in enumerate(cuts):
        start_sec = index * clip_duration_sec
        end_sec = (index + 1) * clip_duration_sec
        mode = SpeechMode(cut.speech_mode)
        if mode == SpeechMode.OFFSCREEN_VOICEOVER and cut.spoken_line:
            profile = VOICE_PROFILES.get(cut.voice_profile_id)
            vo_entries.append(
                {
                    "cut_id": cut.cut_id,
                    "timeline_window_sec": f"{start_sec:03d}s-{end_sec:03d}s",
                    "voice_profile_id": cut.voice_profile_id or "unspecified",
                    "speaker": profile.display_name if profile else "Narrator",
                    "timbre_lock": profile.timbre_descriptor if profile else "",
                    "line": cut.spoken_line,
                }
            )
        elif mode == SpeechMode.ONSCREEN_LIP_SYNC and cut.spoken_line:
            profile = VOICE_PROFILES.get(cut.voice_profile_id)
            lip_sync_entries.append(
                {
                    "cut_id": cut.cut_id,
                    "timeline_window_sec": f"{start_sec:03d}s-{end_sec:03d}s",
                    "voice_profile_id": cut.voice_profile_id or "unspecified",
                    "speaker": profile.display_name if profile else "On-Screen Speaker",
                    "timbre_lock": profile.timbre_descriptor if profile else "",
                    "line": cut.spoken_line,
                }
            )

    combined_freddie_narration = " ".join(
        e["line"] for e in vo_entries if e["voice_profile_id"] == "freddie"
    )
    return {
        "strategy": VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM.value,
        "why_external_stem": (
            "Generating offscreen_voiceover separately inside non-character inserts (window, A/C, medicine "
            "bottles) causes video models to invent a different voice on every shot. Record or synthesize "
            "`combined_freddie_master_narration` in ONE continuous voice session, slice per cut, and pass "
            "via `--vo-tracks` during 4K FFmpeg mastering."
        ),
        "combined_freddie_master_narration": combined_freddie_narration,
        "offscreen_voiceover_cues": vo_entries,
        "onscreen_lip_sync_cues": lip_sync_entries,
    }


TRAJECTORY_GUIDANCE_TEXT: dict[PropTrajectoryMode, str] = {
    PropTrajectoryMode.STATIC_IN_PLACE: "Props remain stably anchored in place with zero teleportation.",
    PropTrajectoryMode.RETAINED_IN_HAND: (
        "Prop continuity lock: keep held tool/plush continuously gripped in the character's hand "
        "through the final frame (never set down and abandon mid-shot, preventing Frame-0 snap-back)."
    ),
    PropTrajectoryMode.EXIT_FRAME_CLEAN: (
        "Frame-exit lock: continuous irreversible linear trajectory past the frame border; once the prop "
        "or actor crosses out of frame, it stays 100% off-screen through 15.0s with no reversal or re-entry."
    ),
    PropTrajectoryMode.ENTER_FROM_OFFSCREEN: (
        "Ballistic entry lock: Frame 0 starts clear with zero mid-air hovering object; object enters "
        "briskly from off-screen on a weighted downward 9.8 m/s2 trajectory and stays settled with no bounce-back."
    ),
    PropTrajectoryMode.HAND_PUPPETED_ARC: (
        "Hand-puppeted prop lock: plush remains physically gripped in the child's hands 100% of "
        "frames while swooped/banked in pretend flight (never self-levitating or detaching), then "
        "actor and plush exit the doorway together on an irreversible path."
    ),
}


def compile_15s_cut_prompt(
    cut: CutAnimationSpec,
    image_refs: Sequence[str],
    rules: AnimationRulesConfig | None = None,
) -> str:
    """Validates reference count, indoor containment, and prop physics, returning the final prompt."""
    active_rules = rules or AnimationRulesConfig()

    if isinstance(image_refs, (str, bytes)):
        raise PipelineValidationError(
            f"Cut {cut.cut_id}: image_refs must be a sequence of reference strings, not a bare string."
        )

    if len(image_refs) != active_rules.max_image_references_per_clip:
        raise PipelineValidationError(
            f"Cut {cut.cut_id}: Pass exactly {active_rules.max_image_references_per_clip} starting keyframe "
            f"(got {len(image_refs)}) to prevent end-frame prop snap-back."
        )

    for idx, ref in enumerate(image_refs):
        if not isinstance(ref, str) or not ref.strip():
            raise PipelineValidationError(
                f"Cut {cut.cut_id}: image_refs[{idx}] must be a non-empty string."
            )

    text_segments_to_validate: list[str] = [cut.action_prompt]
    if cut.depth_staging is not None:
        text_segments_to_validate.extend(
            [
                cut.depth_staging.foreground,
                cut.depth_staging.midground,
                cut.depth_staging.background,
                cut.depth_staging.lighting_and_dof,
                cut.depth_staging.environmental_clock,
            ]
        )
    for beat in cut.timed_beats:
        text_segments_to_validate.append(beat.instruction)
    if cut.micro_acting_note:
        text_segments_to_validate.append(cut.micro_acting_note)

    combined_visual_text = " ".join(text_segments_to_validate)
    for label, pattern in build_forbidden_patterns(active_rules, is_interior_shot=cut.is_interior):
        if pattern.search(combined_visual_text):
            raise PipelineValidationError(
                f"Cut {cut.cut_id} violates rule [{label}]: {combined_visual_text}"
            )

    constraints: list[str] = []
    if not active_rules.allow_pan:
        constraints.append("no pan")
    if not active_rules.allow_tilt:
        constraints.append("no tilt")
    if not active_rules.allow_zoom:
        constraints.append("no zoom")
    constraints.append("no camera movement")
    if not active_rules.allow_transitions_or_dissolves:
        constraints.append("no dissolves")
    if not active_rules.allow_text_writing_on_paper:
        constraints.append("no text on paper")
    if active_rules.forbid_indoor_weather_debris and cut.is_interior:
        constraints.append("clean indoor air with zero blowing leaves")

    constraint_clause = ", ".join(constraints)
    profile = PromptProfile(active_rules.prompt_profile)
    cadence_cue = (
        "animated on crisp traditional twos (12fps cel timing with snappy real-time weight, zero slow-motion float)"
        if CelCadence(cut.recommended_cel_cadence) != CelCadence.ONES_24FPS
        else "natural real-time atmospheric motion"
    )

    if profile == PromptProfile.BASELINE or (cut.depth_staging is None and not cut.timed_beats):
        prefix = (
            f"{active_rules.clip_duration_sec}-second traditional 2D hand-drawn Studio Ghibli cel animation in a "
            f"completely stationary locked-off tripod shot (strictly fixed static camera: {constraint_clause}). "
        )
        body = cut.action_prompt
    else:
        lens_tag = f" ({cut.framing_lens})" if cut.framing_lens else ""
        prefix = (
            f"{active_rules.clip_duration_sec}-second traditional 2D hand-drawn Studio Ghibli cel animation{lens_tag}, "
            f"{cadence_cue}, bolted-down tripod frame ({constraint_clause}). "
        )
        sections: list[str] = [cut.action_prompt]
        trajectory_mode = PropTrajectoryMode(cut.prop_trajectory)
        if trajectory_mode != PropTrajectoryMode.STATIC_IN_PLACE:
            sections.append(TRAJECTORY_GUIDANCE_TEXT[trajectory_mode])
        if cut.depth_staging is not None:
            sections.append(
                f"Depth staging — Foreground: {cut.depth_staging.foreground}. "
                f"Midground: {cut.depth_staging.midground}. "
                f"Background: {cut.depth_staging.background}. "
                f"Optics & ambient clock: {cut.depth_staging.lighting_and_dof}; {cut.depth_staging.environmental_clock}."
            )
        if cut.timed_beats:
            beat_str = " ".join(f"[{b.window}] {b.instruction}" for b in cut.timed_beats)
            sections.append(f"Timing beats: {beat_str}")
        if cut.micro_acting_note:
            sections.append(f"Secondary overlap: {cut.micro_acting_note}")
        body = " ".join(sections)

    speech = ""
    mode = SpeechMode(cut.speech_mode)
    vo_strategy = VoiceContinuityStrategy(active_rules.voice_continuity_strategy)
    v_profile = VOICE_PROFILES.get(cut.voice_profile_id)

    if cut.spoken_line and mode == SpeechMode.ONSCREEN_LIP_SYNC:
        timbre_clause = f" ({v_profile.timbre_descriptor})" if v_profile and profile == PromptProfile.ENRICHED_GHIBLI else ""
        speech = f' Speaking naturally in real-time lip-sync{timbre_clause}: "{cut.spoken_line}"'
    elif cut.spoken_line and mode == SpeechMode.OFFSCREEN_VOICEOVER:
        if profile == PromptProfile.BASELINE:
            speech = f' Offscreen voice-over narrates: "{cut.spoken_line}"'
        elif vo_strategy == VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM:
            speech = (
                " Audio track: quiet natural room tone and subtle diegetic foley only "
                "(zero generated speech; continuous Freddie master voice-over stem is mixed in post)."
            )
        else:
            timbre_clause = (
                f" [{v_profile.timbre_descriptor}]"
                if v_profile
                else ""
            )
            speech = f' Offscreen voice-over narrates{timbre_clause}: "{cut.spoken_line}"'

    return f"{prefix}{body}{speech}"


def validate_scene_cuts(
    cuts: Sequence[CutAnimationSpec],
    rules: AnimationRulesConfig | None = None,
) -> dict[str, str]:
    """Validates cut-ID uniqueness, keyframe uniqueness, and prompt compilation across a scene."""
    if not cuts:
        raise PipelineValidationError("Scene cut list cannot be empty.")

    active_rules = rules or AnimationRulesConfig()
    seen_ids: set[str] = set()
    seen_keyframes: set[str] = set()
    compiled: dict[str, str] = {}

    for cut in cuts:
        if cut.cut_id in seen_ids:
            raise PipelineValidationError(f"Duplicate cut_id detected: {cut.cut_id!r}.")
        seen_ids.add(cut.cut_id)

        if cut.single_keyframe_ref in seen_keyframes:
            raise PipelineValidationError(
                f"Cut {cut.cut_id}: duplicate single_keyframe_ref {cut.single_keyframe_ref!r} across cuts."
            )
        seen_keyframes.add(cut.single_keyframe_ref)

        compiled[cut.cut_id] = compile_15s_cut_prompt(cut, [cut.single_keyframe_ref], active_rules)

    return compiled


def probe_clip_media(
    clip_path: str | os.PathLike[str],
    *,
    ffprobe_bin: str = "ffprobe",
    timeout_sec: float = 30.0,
) -> ClipMediaInfo:
    """Inspects an input video file via ffprobe to verify video geometry, duration, and audio presence."""
    resolved = _validate_cli_path(clip_path, "clip_path")
    if not resolved.is_file():
        raise FileNotFoundError(f"Input clip does not exist or is not a regular file: {resolved}")

    try:
        proc = subprocess.run(
            [
                ffprobe_bin,
                "-v",
                "error",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                str(resolved),
            ],
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout_sec,
        )
    except subprocess.TimeoutExpired as exc:
        raise FFmpegMasteringError(
            f"ffprobe timed out after {timeout_sec}s while inspecting {resolved}."
        ) from exc
    except OSError as exc:
        raise FFmpegMasteringError(f"Failed to execute {ffprobe_bin!r}: {exc}") from exc

    if proc.returncode != 0:
        stderr = (proc.stderr or "").strip() or "unknown ffprobe error"
        raise FFmpegMasteringError(f"ffprobe failed on {resolved}: {stderr}")

    try:
        payload: dict[str, Any] = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise FFmpegMasteringError(f"ffprobe returned invalid JSON for {resolved}: {exc}") from exc

    streams: list[dict[str, Any]] = payload.get("streams") or []
    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    if video_stream is None:
        raise FFmpegMasteringError(f"Input clip contains no video stream: {resolved}")

    width = int(video_stream.get("width") or 0)
    height = int(video_stream.get("height") or 0)
    if width <= 0 or height <= 0:
        raise FFmpegMasteringError(
            f"Invalid video dimensions ({width}x{height}) reported for {resolved}"
        )

    raw_duration = video_stream.get("duration") or (payload.get("format") or {}).get("duration")
    try:
        duration_sec = float(raw_duration) if raw_duration is not None else 0.0
    except (TypeError, ValueError) as exc:
        raise FFmpegMasteringError(
            f"Unable to parse clip duration {raw_duration!r} for {resolved}"
        ) from exc

    if duration_sec <= 0.0:
        raise FFmpegMasteringError(
            f"Clip duration must be > 0s for deterministic concat; got {duration_sec}s for {resolved}"
        )

    has_audio = any(s.get("codec_type") == "audio" for s in streams)
    fps = str(video_stream.get("avg_frame_rate") or video_stream.get("r_frame_rate") or "unknown")

    return ClipMediaInfo(
        path=resolved,
        width=width,
        height=height,
        duration_sec=duration_sec,
        has_audio=has_audio,
        fps=fps,
    )


def build_ffmpeg_mastering_filtergraph(
    clips: Sequence[ClipMediaInfo],
    *,
    width: int = UHD_WIDTH,
    height: int = UHD_HEIGHT,
    fps: int = TARGET_FPS,
    audio_sr: int = AUDIO_SR,
    cel_cadence: CelCadence | str = CelCadence.ONES_24FPS,
    motion_tighten_factor: float = 1.0,
    external_vo_input_map: Mapping[int, int] | None = None,
) -> str:
    """Builds a safe per-input normalized 4K 24fps filtergraph with cel-cadence, VO stem mix, & silence support.

    `external_vo_input_map`: Optional mapping `{clip_index: ffmpeg_input_index}` attaching a sliced
    recording from the single continuous Freddie voiceover session onto specific cuts so narrator
    voice timbre stays 100% identical across the entire scene.
    """
    if not clips:
        raise PipelineValidationError("Cannot build FFmpeg filtergraph for an empty clip sequence.")
    if not (1.0 <= motion_tighten_factor <= 1.25):
        raise PipelineValidationError(
            f"motion_tighten_factor must be between 1.0 and 1.25, got {motion_tighten_factor}."
        )
    try:
        cadence = CelCadence(cel_cadence)
    except ValueError as exc:
        valid_c = ", ".join(c.value for c in CelCadence)
        raise PipelineValidationError(
            f"Invalid cel_cadence {cel_cadence!r}; expected one of [{valid_c}]."
        ) from exc

    vo_map = external_vo_input_map or {}
    stages: list[str] = []
    concat_legs: list[str] = []

    tighten_v = (
        f"setpts=PTS/{motion_tighten_factor:.4f},"
        if motion_tighten_factor > 1.0001
        else ""
    )
    tighten_a = (
        f",atempo={motion_tighten_factor:.4f}"
        if motion_tighten_factor > 1.0001
        else ""
    )

    if cadence == CelCadence.ONES_24FPS:
        cadence_filter = f"fps={fps}"
    elif cadence == CelCadence.TWOS_12IN24:
        cadence_filter = f"fps={CEL_TWOS_FPS},fps={fps}"
    else:
        cadence_filter = f"mpdecimate=hi=64:lo=32:frac=0.33:max=1,fps={CEL_TWOS_FPS},fps={fps}"

    for idx, clip in enumerate(clips):
        effective_dur = clip.duration_sec / motion_tighten_factor
        stages.append(
            f"[{idx}:v:0]{tighten_v}{cadence_filter},"
            f"scale={width}:{height}:force_original_aspect_ratio=decrease:flags=lanczos,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,"
            f"setsar=1,format=yuv420p[v{idx}]"
        )
        base_audio_label = f"abase{idx}" if idx in vo_map else f"a{idx}"
        if clip.has_audio:
            stages.append(
                f"[{idx}:a:0]aformat=sample_fmts=fltp:sample_rates={audio_sr}:channel_layouts=stereo,"
                f"aresample={audio_sr}:async=1{tighten_a},atrim=0:{effective_dur:.6f},asetpts=PTS-STARTPTS[{base_audio_label}]"
            )
        else:
            stages.append(
                f"anullsrc=channel_layout=stereo:sample_rate={audio_sr},"
                f"atrim=0:{effective_dur:.6f},asetpts=PTS-STARTPTS,"
                f"aformat=sample_fmts=fltp:sample_rates={audio_sr}:channel_layouts=stereo[{base_audio_label}]"
            )

        if idx in vo_map:
            vo_in_idx = vo_map[idx]
            stages.append(
                f"[{vo_in_idx}:a:0]aformat=sample_fmts=fltp:sample_rates={audio_sr}:channel_layouts=stereo,"
                f"apad=whole_dur={effective_dur:.6f},atrim=0:{effective_dur:.6f},asetpts=PTS-STARTPTS[avo{idx}]"
            )
            stages.append(
                f"[{base_audio_label}]volume=0.28[abed{idx}];"
                f"[abed{idx}][avo{idx}]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,"
                f"aformat=sample_fmts=fltp:sample_rates={audio_sr}:channel_layouts=stereo[a{idx}]"
            )

        concat_legs.append(f"[v{idx}][a{idx}]")

    stages.append(f"{''.join(concat_legs)}concat=n={len(clips)}:v=1:a=1[vcat][aout]")
    stages.append("[vcat]unsharp=5:5:0.35:5:5:0.0,format=yuv420p[vout]")
    return ";".join(stages)


@lru_cache(maxsize=4)
def detect_ffmpeg_cfr_args(ffmpeg_bin: str) -> tuple[str, str]:
    """Selects '-fps_mode cfr' on FFmpeg >= 5.1 or falls back to '-vsync cfr' on FFmpeg 4.x."""
    try:
        help_proc = subprocess.run(
            [ffmpeg_bin, "-hide_banner", "-h"],
            capture_output=True,
            text=True,
            check=False,
            timeout=10.0,
        )
        combined = f"{help_proc.stdout or ''}\n{help_proc.stderr or ''}"
        if "fps_mode" in combined:
            return ("-fps_mode", "cfr")
    except (OSError, subprocess.SubprocessError):
        pass
    return ("-vsync", "cfr")


def _validate_cli_path(raw_path: str | os.PathLike[str], label: str) -> Path:
    """Rejects empty or control-character paths and normalizes to an absolute Path."""
    raw_str = os.fspath(raw_path)
    if not raw_str or not raw_str.strip():
        raise PipelineValidationError(f"{label} must not be empty.")
    if any(ch in raw_str for ch in ("\x00", "\r", "\n")):
        raise PipelineValidationError(
            f"{label} must not contain null bytes or newline control characters."
        )
    return Path(raw_str).resolve()


def master_animated_clips_to_4k_24fps(
    clip_paths: Sequence[str | os.PathLike[str]],
    output_mp4_path: str | os.PathLike[str],
    *,
    preset: str = "veryfast",
    crf: int = 18,
    cel_cadence: CelCadence | str = CelCadence.ONES_24FPS,
    motion_tighten_factor: float = 1.0,
    vo_tracks_by_clip_index: Mapping[int, str | os.PathLike[str]] | None = None,
    timeout_sec: float = DEFAULT_SUBPROCESS_TIMEOUT_SEC,
) -> dict[str, Any]:
    """Joins 15s animated clips with straight cuts and masters to 3840x2160 @ 24fps CFR atomically."""
    if not clip_paths:
        raise PipelineValidationError("clip_paths must contain at least one input MP4 path.")
    if preset not in ALLOWED_X264_PRESETS:
        valid_presets = ", ".join(ALLOWED_X264_PRESETS)
        raise PipelineValidationError(
            f"Invalid x264 preset {preset!r}; expected one of [{valid_presets}]."
        )
    if isinstance(crf, bool) or not isinstance(crf, int) or not (0 <= crf <= 51):
        raise PipelineValidationError(f"CRF must be an integer between 0 and 51, got {crf!r}.")

    output_path = _validate_cli_path(output_mp4_path, "output_mp4_path")

    ffmpeg_bin = shutil.which("ffmpeg")
    ffprobe_bin = shutil.which("ffprobe")
    if not ffmpeg_bin or not ffprobe_bin:
        missing = [name for name, path in (("ffmpeg", ffmpeg_bin), ("ffprobe", ffprobe_bin)) if not path]
        raise FFmpegMasteringError(
            f"Required media binary not found on PATH: {', '.join(missing)}."
        )

    resolved_inputs: list[Path] = []
    for idx, raw_cp in enumerate(clip_paths):
        resolved_cp = _validate_cli_path(raw_cp, f"clip_paths[{idx}]")
        if not resolved_cp.is_file():
            raise FileNotFoundError(str(resolved_cp))
        if resolved_cp == output_path:
            raise PipelineValidationError(
                f"Output path {output_path} collides with an input clip path; refusing to overwrite input."
            )
        resolved_inputs.append(resolved_cp)

    resolved_vo_tracks: dict[int, Path] = {}
    for clip_idx, raw_vo in (vo_tracks_by_clip_index or {}).items():
        if not (0 <= clip_idx < len(resolved_inputs)):
            raise PipelineValidationError(
                f"VO track clip index {clip_idx} out of range for {len(resolved_inputs)} clips."
            )
        vo_path = _validate_cli_path(raw_vo, f"vo_tracks[{clip_idx}]")
        if not vo_path.is_file():
            raise FileNotFoundError(str(vo_path))
        resolved_vo_tracks[clip_idx] = vo_path

    output_path.parent.mkdir(parents=True, exist_ok=True)

    probed_clips = [
        probe_clip_media(cp, ffprobe_bin=ffprobe_bin) for cp in resolved_inputs
    ]
    silent_count = sum(1 for c in probed_clips if not c.has_audio)
    if silent_count:
        LOGGER.info(
            "Synthesizing 48 kHz stereo silence for %d/%d input clip(s) without an audio track.",
            silent_count,
            len(probed_clips),
        )

    ffmpeg_inputs: list[str] = []
    for clip in probed_clips:
        ffmpeg_inputs.extend(["-i", str(clip.path)])

    external_vo_input_map: dict[int, int] = {}
    next_ffmpeg_idx = len(probed_clips)
    for clip_idx in sorted(resolved_vo_tracks):
        ffmpeg_inputs.extend(["-i", str(resolved_vo_tracks[clip_idx])])
        external_vo_input_map[clip_idx] = next_ffmpeg_idx
        next_ffmpeg_idx += 1

    filtergraph = build_ffmpeg_mastering_filtergraph(
        probed_clips,
        cel_cadence=cel_cadence,
        motion_tighten_factor=motion_tighten_factor,
        external_vo_input_map=external_vo_input_map,
    )

    fd, tmp_name = tempfile.mkstemp(
        prefix=f".{output_path.stem}.",
        suffix=".tmp.mp4",
        dir=str(output_path.parent),
    )
    os.close(fd)
    tmp_path = Path(tmp_name)

    cmd = [
        ffmpeg_bin,
        "-nostdin",
        "-y",
        "-v",
        "error",
        *ffmpeg_inputs,
        "-filter_complex",
        filtergraph,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-c:v",
        "libx264",
        "-preset",
        preset,
        "-crf",
        str(crf),
        "-profile:v",
        "high",
        "-level:v",
        "5.1",
        "-r",
        str(TARGET_FPS),
        *detect_ffmpeg_cfr_args(ffmpeg_bin),
        "-video_track_timescale",
        str(MP4_TIMESCALE_24FPS),
        "-c:a",
        "aac",
        "-b:a",
        "256k",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        str(tmp_path),
    ]

    try:
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                check=False,
                timeout=timeout_sec,
            )
        except subprocess.TimeoutExpired as exc:
            raise FFmpegMasteringError(
                f"ffmpeg mastering timed out after {timeout_sec}s."
            ) from exc

        if proc.returncode != 0:
            stderr = (proc.stderr or "").strip() or "unknown ffmpeg error"
            raise FFmpegMasteringError(f"ffmpeg mastering failed (exit {proc.returncode}): {stderr}")

        probe_proc = subprocess.run(
            [
                ffprobe_bin,
                "-v",
                "error",
                "-print_format",
                "json",
                "-show_format",
                "-show_streams",
                str(tmp_path),
            ],
            capture_output=True,
            text=True,
            check=False,
            timeout=30.0,
        )
        if probe_proc.returncode != 0:
            raise FFmpegMasteringError(
                f"Post-encode ffprobe verification failed: {(probe_proc.stderr or '').strip()}"
            )

        probe_data: dict[str, Any] = json.loads(probe_proc.stdout)
        streams: list[dict[str, Any]] = probe_data.get("streams") or []
        vs = next((s for s in streams if s.get("codec_type") == "video"), None)
        audio_s = next((s for s in streams if s.get("codec_type") == "audio"), None)
        if vs is None or audio_s is None:
            raise FFmpegMasteringError(
                "Mastered MP4 failed verification: expected both video and stereo audio streams."
            )

        os.replace(tmp_path, output_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)

    duration_str = vs.get("duration") or (probe_data.get("format") or {}).get("duration") or "0"
    frames_val = vs.get("nb_frames")
    if frames_val is None:
        frames_val = str(round(float(duration_str) * TARGET_FPS))

    return {
        "output_mp4": str(output_mp4_path),
        "resolved_output_mp4": str(output_path),
        "width": int(vs.get("width") or 0),
        "height": int(vs.get("height") or 0),
        "fps": str(vs.get("r_frame_rate") or f"{TARGET_FPS}/1"),
        "frames": str(frames_val),
        "duration_sec": round(float(duration_str), 3),
        "clips_joined": len(probed_clips),
        "silent_clips_filled": silent_count,
        "external_vo_stems_mixed": len(resolved_vo_tracks),
        "cel_cadence": CelCadence(cel_cadence).value,
        "motion_tighten_factor": motion_tighten_factor,
    }


@dataclass(frozen=True, slots=True)
class CharacterReferenceSpec:
    """Canonical character turnaround sheet entry across wardrobe eras."""

    key: str
    look_ref_id: str
    character_name: str
    age_era: str
    wardrobe_summary: str
    voice_profile_id: str
    reference_sheet_pdf: str | None = None


@dataclass(frozen=True, slots=True)
class MasterLocationSpec:
    """Canonical recurring master environment entry in the Scene Bible."""

    key: str
    canonical_room_ref: str
    name: str
    region: str
    is_interior: bool
    architecture_and_lighting: str
    foreground_anchor: str
    background_anchor: str
    environmental_clock: str
    canonical_props: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class ScreenplaySceneSpec:
    """Single screenplay scene entry mapped from Robert M Sawin III's 150-page adaptation."""

    scene_number: int
    act: str
    pages: str
    era: str
    slugline: str
    title: str
    location_key: str
    character_keys: tuple[str, ...]
    establishing_beat: str
    staging_action_beat: str
    dialogue_speaker_id: str
    dialogue_mode: SpeechMode
    dialogue_line: str | None
    insert_prop_detail: str
    closing_coda: str | None = None
    script_hazard_note: str = ""


CHARACTER_REFERENCE_BIBLE: dict[str, CharacterReferenceSpec] = {
    "freddie_barrio": CharacterReferenceSpec(
        "freddie_barrio",
        "look-freddie-17-barrio-tee-01",
        "Alfredo 'Freddie' Flores",
        "17 · July–Sept 1981 (Santa Amelia)",
        "Plain white cotton tee, faded blue jeans, scuffed canvas sneakers, neat Santa Amelia D.A. hair, Callen's scratched 10th-birthday stainless watch",
        "freddie",
        "AlfredoFreddieFloresCharacterReferenceSheets.pdf",
    ),
    "freddie_suit": CharacterReferenceSpec(
        "freddie_suit",
        "look-freddie-17-mourning-suit-01",
        "Alfredo 'Freddie' Flores",
        "17 · July 1981 (Mexico City Funeral)",
        "Slightly short-cuffed dark wool mourning suit, white shirt, thin black tie",
        "freddie",
        "AlfredoFreddieFloresCharacterReferenceSheets.pdf",
    ),
    "freddie_qiana": CharacterReferenceSpec(
        "freddie_qiana",
        "look-freddie-17-qiana-chains-01",
        "Alfredo 'Freddie' Flores",
        "17 · Sept 1981 (Cortez Men's Wear / Early Valverde)",
        "Glossy electric-blue or sunset-gold polyester Qiana shirt open over two gold chains, flashy gold watch, razor-cut slacks, stacked heels",
        "freddie",
        "AlfredoFreddieFloresCharacterReferenceSheets.pdf",
    ),
    "freddie_westside": CharacterReferenceSpec(
        "freddie_westside",
        "look-freddie-17-rodeo-suede-01",
        "Alfredo 'Freddie' Flores",
        "17 · Oct–Nov 1981 (Rodeo Drive / Valverde)",
        "Feathered Westside haircut, dove-gray Italian suede jacket or navy Pierre Cardin VV blazer, crisp knit turtleneck, charcoal wool slacks, Gucci loafers",
        "freddie",
        "AlfredoFreddieFloresCharacterReferenceSheets.pdf",
    ),
    "freddie_sierra": CharacterReferenceSpec(
        "freddie_sierra",
        "look-freddie-17-flannel-sierra-01",
        "Alfredo 'Freddie' Flores",
        "17 · Dec 1981 (Santa Amelia Return & High Sierras)",
        "Soft plaid flannel work shirt under navy White Stag fleece-lined ski parka, khaki chinos, scuffed sneakers, Callen's 10th-birthday stainless watch",
        "freddie",
        "AlfredoFreddieFloresCharacterReferenceSheets.pdf",
    ),
    "freddie_nyc": CharacterReferenceSpec(
        "freddie_nyc",
        "look-freddie-18-nyc-chambray-01",
        "Alfredo 'Freddie' Flores",
        "18 · Aug 1982 (Art Students League & Greenwich Village)",
        "Oil-paint-splattered chambray work shirt, worn jeans, natural relaxed dark hair, Callen's scratched 10th-birthday stainless watch",
        "freddie",
        "AlfredoFreddieFloresCharacterReferenceSheets.pdf",
    ),
    "freddie_child": CharacterReferenceSpec(
        "freddie_child",
        "look-freddie-child-memory-01",
        "Young Freddie Flores",
        "Age 5 / 7 / 10 / 12 (1969–1976 Memories)",
        "Striped cotton T-shirt, cuffed denim jeans, small sneakers",
        "freddie",
        "AlfredoFreddieFloresCharacterReferenceSheets.pdf",
    ),
    "irene": CharacterReferenceSpec(
        "irene",
        "look-irene-navy-suit-01",
        "Irene Flores",
        "Early 40s · July 1981",
        "Tailored Sunday navy travel suit, cream blouse, leather purse with snapped rosary case",
        "irene",
        "IreneFloresCharacterReferenceSheets (1).pdf",
    ),
    "esperanza": CharacterReferenceSpec(
        "esperanza",
        "look-esperanza-14-travel-01",
        "Esperanza Flores",
        "14 · July 1981",
        "Travel blouse and pleated skirt, thin silver charm bracelet at wrist, dark shoulder-length hair",
        "esperanza",
        "EsperanzaFloresCharacterReferenceSheets.pdf",
    ),
    "lorene": CharacterReferenceSpec(
        "lorene",
        "look-lorene-12-travel-01",
        "Lorene Flores",
        "12 · July 1981",
        "Collared travel dress, white ankle socks, carrying single goggled Aviator Snoopy plush",
        "lorene",
        "LoreneFloresCharacterReferenceSheets.pdf",
    ),
    "jose": CharacterReferenceSpec(
        "jose",
        "look-jose-mechanic-shirt-01",
        "Jose Flores",
        "Mid-40s · July 1981 (and 1969/1974 Memories)",
        "Short-sleeved gray work shirt or travel sport coat, broad corded forearms, permanent machine-oil crescents in knuckles",
        "jose",
    ),
    "wilfredo": CharacterReferenceSpec(
        "wilfredo",
        "look-wilfredo-abogado-01",
        "Wilfredo Flores",
        "29 (1920s) / Mid-50s (1955) / Late 60s (1971)",
        "1920s/1971 immaculate dark three-piece lawyer suit and tie; 1955 buttoned cotton work shirt and straw gardening hat",
        "wilfredo",
    ),
    "landesman": CharacterReferenceSpec(
        "landesman",
        "look-landesman-art-teacher-01",
        "Mr. Landesman",
        "Late 40s · June 1981",
        "Rolled-up short-sleeve dress shirt, ink-stained plastic pocket protector, tired observant eyes",
        "landesman",
    ),
    "consuelo": CharacterReferenceSpec(
        "consuelo",
        "look-consuelo-apron-01",
        "Mrs. Consuelo Fernandez",
        "50s · 1981",
        "Four-foot-eleven, silver-streaked bun, floral apron over neat housedress (or flannel bathrobe at night)",
        "consuelo",
    ),
    "tilda": CharacterReferenceSpec(
        "tilda",
        "look-aunt-tilda-mourning-01",
        "Aunt Matilda 'Tilda' Flores",
        "74 · July 1981 (Mexico City)",
        "Ramrod-straight frail frame in black mourning wool, knotted silk headscarf, white gauze tape under cuff, carved cane",
        "tilda",
    ),
    "callen": CharacterReferenceSpec(
        "callen",
        "look-callen-three-piece-01",
        "John J. Callen",
        "Early 70s · 1981 (60s in 1971)",
        "Rotund impeccably tailored three-piece suit vest, snow-white hair over pink scalp, wire-rimmed bifocals, gold signet ring",
        "callen",
    ),
    "ray_artie": CharacterReferenceSpec(
        "ray_artie",
        "look-ray-artie-santa-amelia-01",
        "Ray Prieto & Artie Lopez",
        "17 · Aug 1981",
        "Ray in Santa Amelia letterman jacket; wiry Artie in rolled-sleeve tee",
        "artie",
    ),
    "george": CharacterReferenceSpec(
        "george",
        "look-george-fleischer-sales-01",
        "George Fleischer",
        "50s · Sept 1981",
        "Beefy ruddy-cheeked salesman in short-sleeved white polyester dress shirt, tight slacks, plastic lapel badge",
        "george",
    ),
    "grober": CharacterReferenceSpec(
        "grober",
        "look-andy-grober-owner-01",
        "Andy Grober",
        "Early 70s · Sept 1981",
        "Six-foot-two rail-thin silver-haired dealership owner in crisp summer suit and gleaming smile",
        "grober",
    ),
    "castillo": CharacterReferenceSpec(
        "castillo",
        "look-generalissimo-castillo-01",
        "Generalissimo Alfonso Alondra y Castillo",
        "62 · Sept–Nov 1981",
        "Silver-templed compact head of state in bespoke Savile Row charcoal wool, West Point class ring",
        "castillo",
    ),
    "roddie": CharacterReferenceSpec(
        "roddie",
        "look-roddie-valverde-01",
        "Roderigo 'Roddie' Alondra y Castillo",
        "18 · Sept–Dec 1981",
        "Compact weightlifter build in cashmere cardigan or navy VV blazer, solid-gold ingot watch, gold Holy Eucharist chain, custom boots",
        "roddie",
    ),
    "schuler": CharacterReferenceSpec(
        "schuler",
        "look-dean-schuler-gray-01",
        "Dean Allen Schuler",
        "Late 50s · Sept–Dec 1981",
        "Sallow gray skin, iron-gray hair, gray three-piece wool suit, maroon-and-black VV tie, gold Phi Beta Kappa vest key",
        "schuler",
    ),
    "lester": CharacterReferenceSpec(
        "lester",
        "look-lester-izod-prep-01",
        "Lester Worthington",
        "18 · Sept–Dec 1981",
        "Six-foot blond country-club build in pastel Izod polo or navy VV blazer and boat shoes",
        "lester",
    ),
    "hargrove": CharacterReferenceSpec(
        "hargrove",
        "look-mrs-hargrove-tweed-01",
        "Mrs. Hargrove",
        "40s · Sept–Dec 1981",
        "Short plump houseparent with lacquered blond helmet hair, sensible tweed suit, low-heeled brogues",
        "hargrove",
    ),
    "lenny_scruffy": CharacterReferenceSpec(
        "lenny_scruffy",
        "look-lenny-20-sandals-01",
        "Leonard 'Lenny' Rosenfeld",
        "20 · Sept–Dec 1981 (Harbour House Room 204)",
        "Six-foot-four, worn tire-tread sandals, rumpled work shirt, shoulder-length hair, patchy beard, piercing blue eyes",
        "lenny",
    ),
    "lenny_boardroom": CharacterReferenceSpec(
        "lenny_boardroom",
        "look-lenny-21-bespoke-open-01",
        "Leonard 'Lenny' Rosenfeld",
        "21 · Spring–Aug 1982 (Proxy Vote & Soundstage)",
        "Trimmed collar-length hair, clean-shaven jaw, dark bespoke suit with maroon silk tie (later open-collared work shirt with studio headset)",
        "lenny",
    ),
    "lenny_teen": CharacterReferenceSpec(
        "lenny_teen",
        "look-lenny-15-savile-row-01",
        "Young Lenny Rosenfeld & Rachel Rosenfeld",
        "15–16 · 1976–1977 Bel-Air Flashbacks",
        "Clean-shaven teen in Savile Row school blazer and silk tie alongside fragile dark-eyed Rachel Rosenfeld in velvet",
        "lenny",
    ),
    "harry": CharacterReferenceSpec(
        "harry",
        "look-harry-rosenfeld-charvet-01",
        "Harry Rosenfeld",
        "52 · 1976–1982 (Century City & Bel-Air)",
        "Silver-templed studio chairman in razor-cut gray worsted suit, French cuffs, crease-free pale-blue silk Charvet tie",
        "harry",
    ),
    "dong": CharacterReferenceSpec(
        "dong",
        "look-dong-white-coat-01",
        "Dong",
        "21 · Sept–Nov 1981",
        "Crisp white Harbour House serving jacket or rolled-up shirt sleeves over differential-equations notebook",
        "dong",
    ),
    "schwartzberg": CharacterReferenceSpec(
        "schwartzberg",
        "look-schwartzberg-smock-01",
        "Mr. Herman Schwartzberg",
        "Early 50s · Sept–Dec 1981",
        "Six-foot-three gaunt bald painter in paint-crusted linen smock or rumpled corduroy jacket",
        "schwartzberg",
    ),
    "natalie": CharacterReferenceSpec(
        "natalie",
        "look-natalie-17-valverde-01",
        "Natalie Simpson",
        "17–18 · Sept 1981–Aug 1982",
        "Five-foot-eight, luminous dark upward-tilted eyes, studio blazer or sleeveless black silk dress with thin gold wrist bangle",
        "natalie",
    ),
    "simpson_parents": CharacterReferenceSpec(
        "simpson_parents",
        "look-arthur-eleanor-simpson-01",
        "Arthur Simpson & Eleanor Chen-Simpson",
        "52 & 49 · Nov 1981–Aug 1982",
        "Arthur in silver mustache and charcoal pinstripe; Eleanor in silk St. John knit with Black and Cantonese-Californian poise",
        "eleanor",
    ),
}


MASTER_LOCATION_BIBLE: dict[str, MasterLocationSpec] = {
    "fh_freddie_bedroom": MasterLocationSpec(
        "fh_freddie_bedroom",
        "fh-freddie-bedroom-4walls-01",
        "Flores House — Freddie's Bedroom",
        "Santa Amelia, CA",
        True,
        "Warm 1981 Southern California plaster bedroom, scarred oak desk under car-free sunlit casement window, unplugged wall A/C, three-quarter bed",
        "scarred oak desk corner with charcoal tin, kneaded eraser, and Kleenex box",
        "sun-drenched front casement window overlooking empty residential curb and green jacaranda lawn",
        "drifting sunlit chalk dust motes and gentle sheer-curtain breath",
        ("fh-vine-charcoal-sketch-01", "fh-kneaded-eraser-01", "fh-kleenex-box-01", "fh-wall-ac-unplugged-01"),
    ),
    "fh_hallway_sisters": MasterLocationSpec(
        "fh_hallway_sisters",
        "fh-hallway-sisters-4walls-01",
        "Flores House — Hallway, Bathroom & Bedrooms",
        "Santa Amelia, CA",
        True,
        "Spotless polished oak hallway linking three bedrooms and tiled bathroom; twin beds with Erik Estrada poster and lined-up Snoopy plush shelf; parents' crocheted double bed with brass crucifix",
        "chamfered wooden doorframe and rotary telephone table",
        "sunlit or moonlit plaster corridor and open bedroom thresholds with clean indoor floor",
        "soft fabric sway and warm ambient dust motes in slant light",
        ("fh-aviator-snoopy-01", "fh-red-plaid-suitcase-01", "fh-hall-rotary-phone-01"),
    ),
    "fh_kitchen": MasterLocationSpec(
        "fh_kitchen",
        "fh-kitchen-4walls-01",
        "Flores House — Family Kitchen & Captain's Chair",
        "Santa Amelia, CA",
        True,
        "Heart of the Flores house: scarred five-chair oak table with four armless side chairs and Jose's curved-arm wooden Captain's Chair at the head, Frigidaire, high cupboard with Canadian Club and Kraft jar glasses, humming electric wall clock, sepia Wilfredo-Matilda photo",
        "scarred oak tabletop grain and curved wooden arm of Jose's Captain's Chair",
        "yellow kitchen wall tiles, Frigidaire door, Van de Kamp's bakery box, and wall phone",
        "subtle electric wall-clock sweep hand and faint warm kitchen air shimmer",
        ("fh-captains-chair-01", "fh-kraft-jar-glass-01", "fh-wilfredo-matilda-sepia-01"),
    ),
    "fh_living_porch_drive": MasterLocationSpec(
        "fh_living_porch_drive",
        "fh-porch-driveway-ext-01",
        "Flores House — Living Room, Front Porch & Maple Street Driveway",
        "Santa Amelia, CA",
        False,
        "Modest well-kept one-story 1981 Santa Amelia stucco bungalow, concrete driveway apron, jacaranda shade trees, screen door, and front sala with vinyl recliner",
        "weathered porch screen-door latch and concrete stoop edge",
        "quiet Maple Street working-class bungalows, trimmed lawns, and jacaranda canopy",
        "breeze stirring jacaranda leaves and warm California afternoon heat shimmer",
        ("fh-69-oldsmobile-keys-01", "prop-yellow-corvette-01"),
    ),
    "sa_high_art_room": MasterLocationSpec(
        "sa_high_art_room",
        "loc-sa-high-art-room-01",
        "Santa Amelia High School — Art Room",
        "Santa Amelia, CA (June 1981)",
        True,
        "Public high-school art room with scarred Formica tables, cracked plaster Roman foot cast, jars of dried tempera, and overhead fluorescent fixture with rhythmic blinking tube",
        "jar of dried tempera brushes and scarred Formica table edge",
        "chalk-dusted green wall, plaster foot cast, and tall wire-mesh classroom windows",
        "subtle rhythmic fluorescent tube flicker and floating chalk dust",
        ("fh-vine-charcoal-sketch-01", "prop-savon-pasteup-board-01"),
    ),
    "mexico_historical": MasterLocationSpec(
        "mexico_historical",
        "loc-mexico-historical-memory-01",
        "Historical Flashbacks — 1920s Mexico City, 1955 Estate & 1969 Watts Towers",
        "Mexico City / Santa Amelia / Watts",
        False,
        "Period painterly outdoor memory tableaux: colonial Mexico City train platform, emerald 1955 Anglo hydrangea lawn, and sunlit 1969 Simon Rodia mosaic spires of broken green 7-Up glass and seashells",
        "textured stone, steel reel-mower handle, or mosaic mortar arch in near plane",
        "colonial rooftops, shaded flagstone patio, or hundred-foot hand-built mosaic towers against sky",
        "curling steam, sunlit garden breeze, and glinting bottle-glass refractions",
        ("prop-wilfredo-leather-briefcase-01", "prop-watts-mosaic-glass-01"),
    ),
    "lax_and_flight_245": MasterLocationSpec(
        "lax_and_flight_245",
        "loc-lax-flight245-01",
        "LAX Terminal 2, Flight 245 Cabin & Valley of Mexico Ridge",
        "Los Angeles / Airspace / Mexico City",
        True,
        "1981 LAX terrazzo concourse with glowing flight-insurance vending machine and plate-glass tarmac view; dimmed tri-jet night cabin with oval windows; distant nocturnal industrial hills",
        "laminate gate counter edge, cabin armrest, or dark ridge silhouette",
        "floodlit tri-jet outside concourse glass or shimmering amber grid of Mexico City below clouds",
        "tarmac floodlight reflections and concentric water-cup ripples",
        ("fh-aviator-snoopy-01", "prop-flight-insurance-machine-01", "prop-irene-rosary-case-01"),
    ),
    "tilda_mexico_city": MasterLocationSpec(
        "tilda_mexico_city",
        "loc-tilda-mexico-house-01",
        "Aunt Tilda's Courtyard House & Panteón Familiar",
        "Mexico City",
        True,
        "Colonial stone courtyard gallery and velvet parlor with rain-streaked glass shutters and fountain; misty cypress cemetery with Wilfredo's mossy stone and four bronze urns",
        "lace side table with chamomile teacup, wire spectacles, and Bakelite telephone",
        "rain-streaked terracotta courtyard fountain and dark cypress stone angels",
        "steady courtyard rain droplets pattering into stone fountain basin",
        ("prop-bakelite-phone-01", "prop-spanish-red-pencil-letter-01"),
    ),
    "callen_law_office": MasterLocationSpec(
        "callen_law_office",
        "loc-callen-law-office-01",
        "John J. Callen's Probate Law Office",
        "Downtown Santa Amelia, CA",
        True,
        "Second-story 1920s brick suite kept fifty years: heavy mahogany desk, brass desk clock, worn Oriental rug, leather swivel chair, dusty tall windows overlooking pawn shops",
        "mahogany desktop corner with brass desk clock and thick manila probate folders",
        "tall second-story windows framing faded 1920s brick facades and neon pawn signs",
        "slanting dusty sunbeams and ticking brass desk-clock pendulum",
        ("prop-callen-10th-watch-01", "prop-probate-folders-01", "prop-grober-card-01"),
    ),
    "laras_drive_in": MasterLocationSpec(
        "laras_drive_in",
        "loc-laras-drivein-01",
        "Lara's Drive-In",
        "Santa Amelia, CA",
        True,
        "1981 barrio hangout bathed in pink and turquoise neon: red vinyl booths, Formica tabletops, fry baskets, plate-glass view of primer-gray Chevys on asphalt",
        "chrome napkin dispenser, salt shaker, and red fry basket in foreground",
        "neon-streaked plate-glass window and nighttime drive-in canopy",
        "warm griddle vapor and subtle pink-turquoise neon reflections",
        ("prop-muscle-salt-napkin-01", "prop-green-diner-check-01"),
    ),
    "grober_chevrolet": MasterLocationSpec(
        "grober_chevrolet",
        "loc-grober-chevrolet-01",
        "Grober Chevrolet — Showroom, Office & Harbor Blvd",
        "Downtown Santa Amelia, CA",
        True,
        "Waxed terrazzo showroom with canary-yellow Corvette Stingray under spotlights, wood-paneled Chamber-of-Commerce office, and sun-baked Harbor Boulevard lot with snapping plastic pennants",
        "gleaming canary-yellow Corvette fender curve and chrome door button",
        "plate-glass showroom wall and rows of Chevettes under snapping pennants",
        "overhead spotlight glint on waxed terrazzo and wind-snapped exterior pennants",
        ("prop-yellow-corvette-01", "prop-crisp-hundreds-01", "fh-69-oldsmobile-keys-01"),
    ),
    "santa_amelia_downtown": MasterLocationSpec(
        "santa_amelia_downtown",
        "loc-santa-amelia-downtown-01",
        "Santa Amelia Downtown — Bank, Cortez Men's Wear, Pawn Shop & Alley",
        "Santa Amelia, CA",
        False,
        "Brass bank teller cage, chrome Qiana shirt racks, scratched pawnshop jewelry counter, sunlit service alley with steel barrels, and parish church steps",
        "marble counter edge, chrome garment rail, or galvanized alley barrel rim",
        "1981 Fourth Street storefronts, pawnshop glass, and sun-washed brick alley",
        "shimmering polyester hangers and warm Fourth Street dust motes",
        ("prop-callen-10th-watch-01", "prop-twine-clothes-bundle-01"),
    ),
    "palacio_san_martin": MasterLocationSpec(
        "palacio_san_martin",
        "loc-palacio-san-martin-01",
        "Palacio Nacional — Colonnade, State Salon & Study",
        "Ciudad San Martín",
        True,
        "Neoclassical limestone colonnades above tropical harbor with three lit offshore oil derricks; Zurich-like mahogany state dining salon and ceiling-fan study with Velázquez portraits",
        "polished mahogany table edge with espresso demitasse and leather portfolio",
        "tall arched French doors overlooking tropical dusk harbor and distant lit oil rigs",
        "overhead mahogany ceiling-fan rotation and harbor horizon lights",
        ("prop-diplomatic-pouch-key-01",),
    ),
    "valverde_gates_quad": MasterLocationSpec(
        "valverde_gates_quad",
        "loc-valverde-gates-quad-01",
        "Valverde Academy — Main Gates, Eucalyptus Quad & Brice Walkway",
        "Palos Verdes Peninsula, CA",
        False,
        "Manicured coastal headland prep campus: wrought-iron stone arch, peeling silver eucalyptus groves, low limestone walls, brick paths, and misty cast-iron streetlamps outside Brice House",
        "peeling silver eucalyptus trunk and low limestone courtyard wall",
        "clipped cliffside lawns, modernist pavilions, and Pacific horizon mist",
        "Pacific sea wind stirring eucalyptus leaves and drifting coastal mist",
        ("prop-natalie-leather-portfolio-01", "prop-yellow-corvette-01"),
    ),
    "valverde_admin_schuler": MasterLocationSpec(
        "valverde_admin_schuler",
        "loc-valverde-schuler-office-01",
        "Valverde Academy — Dean Schuler's Office & Admin Corridor",
        "Palos Verdes Peninsula, CA",
        True,
        "Twin double windows blasting glare onto an unpadded wooden 'hot seat' chair before Schuler's shadowed desk; oak-paneled reception and glass midterm-roster case",
        "immaculate desk blotter edge and brass lamp",
        "twin glaring double windows framing sunlit eucalyptus crowns",
        "floating dust motes in blinding window shafts",
        ("prop-schuler-phi-beta-key-01", "prop-freddie-charcoal-portfolio-01"),
    ),
    "harbour_house_common": MasterLocationSpec(
        "harbour_house_common",
        "loc-harbour-house-common-01",
        "Harbour House — Cedar Foyer, Dining Room & Service Pantry",
        "Valverde Academy",
        True,
        "Two-story California contemporary cedar-and-glass lodge with stone fireplace, candlelit crystal-and-sterling dining room, and moonlit stainless-steel commercial pantry",
        "polished hardwood banister, crystal water goblet, or stainless pantry counter",
        "stone sitting-room fireplace, cedar staircase, or towering racks of washed china",
        "warm candle flame flicker or quiet gooseneck study-lamp glow",
        ("prop-sears-suitcases-01", "prop-dong-calculus-notebook-01"),
    ),
    "harbour_house_208": MasterLocationSpec(
        "harbour_house_208",
        "loc-harbour-house-room208-01",
        "Harbour House — Room 208 (Freddie & Roddie's Dorm)",
        "Valverde Academy",
        True,
        "Split double dorm: hospital-bare narrow twin bed and desk on left; Scandinavian rosewood wall unit, swivel ceiling Trinitron TV, top-loading VCR, alpaca fur coverlet, and Generalissimo portrait on right",
        "narrow wooden study desk edge and open math textbook on left side",
        "rosewood VCR wall unit, checkerboard alpaca coverlet, and framed Generalissimo portrait",
        "flickering blue Trinitron screen glow and eucalyptus shadows on blinds",
        ("prop-roddie-vcr-unit-01", "prop-diplomatic-pouch-key-01"),
    ),
    "harbour_house_204": MasterLocationSpec(
        "harbour_house_204",
        "loc-harbour-house-room204-01",
        "Harbour House — Room 204 (Lenny's Moog & Chess Sanctum)",
        "Valverde Academy",
        True,
        "Keep-Out door opening onto laundry drifts surrounding two immaculate islands: inlaid rosewood chess table under plaster Bach bust, and modular Moog synthesizer rack with giant monitor speakers and sliding balcony glass",
        "inlaid rosewood chess board pieces beneath stern plaster Bach bust",
        "modular Moog patch-cord console, twin theater speakers, and dark balcony glass door",
        "blinking green oscilloscope wave and tiny modular synth pilot LEDs",
        ("prop-moog-modular-rack-01", "prop-rosewood-chess-set-01", "prop-gaudi-monograph-01"),
    ),
    "valverde_classrooms": MasterLocationSpec(
        "valverde_classrooms",
        "loc-valverde-seminar-rooms-01",
        "Valverde Academy — Math, Humanities & Little Theater",
        "Valverde Academy",
        True,
        "Twenty-foot green slate math room, polished oak seminar table with Central America wall map and brass school clock, and darkened 16mm Little Theater screening room",
        "oak seminar tabletop with raised yellow pencil and notebook",
        "tall classroom windows, wall clock, or glowing 16mm projection beam showing red-and-black Calder mobiles",
        "suspended chalk dust or flickering 16mm projector beam",
        ("prop-calder-16mm-screen-01",),
    ),
    "valverde_life_studio": MasterLocationSpec(
        "valverde_life_studio",
        "loc-valverde-life-studio-01",
        "Valverde Arts Building — North-Light Life Drawing Studio",
        "Valverde Academy",
        True,
        "Soaring glass-and-cedar pavilion with thirty-foot north wall of floor-to-ceiling glass and angled skylights, twenty wooden easels around timber dais, and Schwartzberg's stacked-canvas corner",
        "wooden easel ledge with vine charcoal tin and toothy newsprint pad",
        "thirty-foot north glass wall pouring cool unwavering daylight across timber dais",
        "drifting vine-charcoal dust in cool north skylight",
        ("prop-freddie-charcoal-portfolio-01", "prop-palette-knife-01"),
    ),
    "levinson_pavilion": MasterLocationSpec(
        "levinson_pavilion",
        "loc-levinson-pavilion-01",
        "Benjamin Levinson Theater Pavilion & Ocean Terrace",
        "Valverde Academy",
        False,
        "Timbered glass pavilion lit with glowing Japanese paper lanterns above moonlit Palos Verdes surf and stone balustrade",
        "carved stone ocean balustrade and folded paper dance card",
        "lantern-lit glass pavilion and moonlit Pacific whitecaps below cliffs",
        "warm lantern sway in coastal night breeze",
        ("prop-schuler-easter-island-sketch-01",),
    ),
    "beverly_hills_rodeo": MasterLocationSpec(
        "beverly_hills_rodeo",
        "loc-beverly-hills-rodeo-01",
        "Beverly Hills — Rodeo Drive, Guido's, Lorenzo's, Le Bistro & Hilton",
        "Beverly Hills / La Cienega, CA",
        True,
        "Palm-lined Rodeo Drive luxury boutiques, marble hair salon, gilded three-way tailor mirror, crystal-chandeliered Le Bistro corner booth, and lit turquoise Beverly Hilton diving board",
        "linen restaurant table with water goblet or gilded three-way mirror frame",
        "crystal chandeliers, velvet draperies, or shimmering turquoise pool water",
        "trembling water-goblet surface reflections and shimmering pool light",
        ("prop-platinum-card-accordion-01", "prop-soda-cans-toast-01"),
    ),
    "century_city_galactic": MasterLocationSpec(
        "century_city_galactic",
        "loc-galactic-century-city-01",
        "Galactic Pictures / Melody Tower & Hollywood Soundstage",
        "Century City / Hollywood, CA",
        True,
        "Plush thirty-seat screening room, forty-foot walnut boardroom thirty stories above Avenue of the Stars, brushed-bronze elevator lobby, and neon-lit music-video soundstage with Moog rack",
        "gleaming walnut boardroom blotter or brushed-bronze elevator threshold",
        "rear-projection chart screen, Los Angeles skyline glass, or dry-ice stage lights",
        "projector beam dust motes or drifting soundstage dry-ice haze",
        ("prop-maroon-silk-necktie-01", "prop-suite-1420-keycard-01"),
    ),
    "bel_air_rosenfeld": MasterLocationSpec(
        "bel_air_rosenfeld",
        "loc-bel-air-rosenfeld-01",
        "Rosenfeld Bel-Air Estate, Freeway & Westwood Clinic (1976–1977)",
        "Bel-Air / I-405 / Westwood, CA",
        True,
        "Cantilevered glass-and-travertine mansion with Steinway grand conservatory above torch-lit pool terrace, rain-streaked study, six-car garage with silver Jaguar XJS, sodium-lit freeway, and wired-glass detox corridor",
        "concert Steinway ivory fallboard or narrow wired-glass clinic doorjamb",
        "glittering Los Angeles basin grid below conservatory glass or wet travertine foyer",
        "rain streaks on tall study glass and torch-lit pool reflections",
        ("prop-steinway-score-notebook-01", "prop-silver-jaguar-xjs-01"),
    ),
    "coastal_lacma_bluffs": MasterLocationSpec(
        "coastal_lacma_bluffs",
        "loc-coastal-lacma-bluffs-01",
        "Pacific Coast Highway, LACMA Gallery & Palisades Bluffs",
        "Malibu / Wilshire / Santa Monica, CA",
        False,
        "Sunlit PCH cliffs above crashing surf, cool travertine LACMA gallery housing monumental Diego Rivera quarrymen canvas, and golden-hour Palisades Park bluffs overlooking pelicans",
        "warm yellow Corvette fiberglass hood with white paper bag of churros",
        "golden October Pacific horizon or monumental Rivera canvas of straining quarrymen hands",
        "sea wind ruffling hair and skimming coastal pelicans",
        ("prop-yellow-corvette-01", "prop-rivera-quarrymen-canvas-01"),
    ),
    "simpson_view_park": MasterLocationSpec(
        "simpson_view_park",
        "loc-simpson-view-park-01",
        "Simpson Residence (View Park) & UCLA Law Moot Court",
        "View Park / Westwood, Los Angeles",
        True,
        "Sweeping Paul R. Williams mid-century View Park residence with garden loggia, candlelit heirloom dining room, mahogany study lined with eight unmounted portraits, and tiered mahogany UCLA Moot Court",
        "candlelit silver dining table, leather study sofa with eight propped portraits, or slanted legal pad",
        "panoramic Los Angeles basin view, pioneer portraits, or tall Moot Court window",
        "warm dining candle shimmer and spring sunlight across custodian's mop bucket outside glass",
        ("prop-white-orchids-box-01", "prop-natalie-eight-portraits-01", "prop-sarah-lawrence-trunk-01"),
    ),
    "high_sierras_395": MasterLocationSpec(
        "high_sierras_395",
        "loc-high-sierras-395-01",
        "Highway 395, Mammoth Lakes, Bear Lodge & Sierra Granite Overlook",
        "Mojave / Eastern Sierra, CA",
        False,
        "Arrow-straight Mojave blacktop toward jagged Sierra granite wall, pine-lined Mammoth street, rustic Bear Lodge Cabin Four by glass-still alpine lake, frosted timber footbridge, waterfall, and vast timberline granite overlook",
        "rough-hewn granite boulder lip and frosted pine needles in foreground",
        "sheer half-mile Sierra waterfall, silver aspens, and vast alpine valley",
        "crisp mountain wind tugging hair, smoking breath, and plunging white waterfall mist",
        ("prop-yellow-corvette-01", "prop-cabin-four-brass-key-01"),
    ),
    "nyc_village_league": MasterLocationSpec(
        "nyc_village_league",
        "loc-nyc-village-league-01",
        "New York City — Art Students League, Bleecker Stoop & Greenwich Village Walk-Up",
        "Manhattan, NY (Aug 1982)",
        True,
        "Soot-streaked Manhattan north-light studio with forty easels; twilight Bleecker Street brownstone stoop with domino crate; clean whitewashed third-floor walk-up with no TV, drawing board under open sycamore window, Gaudí monograph, Wilfredo-Matilda sepia photo, and yellow manuscript pads",
        "open wooden windowsill and drawing board with turpentine jar, sable brushes, and yellow manuscript stack",
        "exposed brick wall with Wilfredo-Matilda sepia frame and warm Greenwich Village streetlights through sycamore leaves",
        "late-August night breeze stirring sycamore leaves and shimmering Manhattan window lights",
        ("prop-captains-chair-oil-canvas-01", "prop-gaudi-monograph-01", "prop-natalie-cream-letter-01"),
    ),
}


def _s(
    num: int,
    act: str,
    pages: str,
    era: str,
    slug: str,
    title: str,
    loc: str,
    chars: tuple[str, ...],
    est: str,
    act_beat: str,
    spk: str,
    mode: SpeechMode,
    line: str | None,
    prop: str,
    coda: str | None = None,
    hazard: str = "",
) -> ScreenplaySceneSpec:
    return ScreenplaySceneSpec(
        scene_number=num,
        act=act,
        pages=pages,
        era=era,
        slugline=slug,
        title=title,
        location_key=loc,
        character_keys=chars,
        establishing_beat=est,
        staging_action_beat=act_beat,
        dialogue_speaker_id=spk,
        dialogue_mode=mode,
        dialogue_line=line,
        insert_prop_detail=prop,
        closing_coda=coda,
        script_hazard_note=hazard,
    )


SCREENPLAY_135_SCENES: tuple[ScreenplaySceneSpec, ...] = (
    # ACT I — SANTA AMELIA & FLIGHT 245 (SCENES 1–27, PP. 2–25)
    _s(1, "Act I", "pp. 2-3", "July 1981", "INT. FLORES HOUSE - FREDDIE'S BEDROOM - LATE AFTERNOON",
       "Charcoal Forearms, Summer Cold & Pilot Snoopy", "fh_freddie_bedroom", ("freddie_barrio", "irene", "lorene"),
       "Freddie hunches over heavy drawing paper crowded with muscular working forearms while July heat shimmers outside.",
       "Freddie flexes his left hand, rubs a knuckle joint with his kneaded eraser, sneezes into a Kleenex, and hears Irene and Lorene down the hall.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "If you've never spent July in Santa Amelia, California, with a summer head cold and the air conditioner unplugged, take my word for it: you don't breathe air, you chew it.",
       "Charcoal-smudged fingertips resting beside dark forearm anatomy strokes with zero readable block text.",
       "Freddie's mouth twitches at Lorene's Pilot Snoopy remark as he shades the lower charcoal border.",
       "Uses handcrafted 17-cut master breakdown (SCENE_01_17_CUTS); omits readable POWER TO THE PEOPLE lettering and prevents eraser/tissue snap-back."),
    _s(2, "Act I", "p. 3", "June 1981 (Flashback)", "INT. SANTA AMELIA HIGH SCHOOL - ART ROOM - DAY (JUNE 1981)",
       "Mr. Landesman & The Sav-On Paste-Up Ceiling", "sa_high_art_room", ("freddie_barrio", "landesman"),
       "Overhead fluorescent ballast blinks above scarred Formica tables and a cracked plaster Roman foot as Mr. Landesman leans over Freddie's forearm studies.",
       "Mr. Landesman taps the commercial paste-up board with an ink-stained finger while Freddie compares his stiff charcoal knuckles to Diego Rivera's mural hands.",
       "landesman", SpeechMode.ONSCREEN_LIP_SYNC, "Stop scrubbing the paper to pulp, Flores. If hands give you fits, draw nothing else all summer until your hand stops lying to your eye.",
       "Crowded charcoal working forearms resting beside a commercial paste-up layout board without legible ad copy.",
       "Freddie nods politely, hiding the drop in his chest at the $450-a-week display-ad bullpen offer.",
       "Sanitizes 'gently' tap and omits readable SAV-ON newspaper typography."),
    _s(3, "Act I", "pp. 4-5", "July 1981", "INT. FLORES HOUSE - FREDDIE'S BEDROOM - LATE AFTERNOON (PRESENT)",
       "Irene's Pharmacy Rations & Chin Smudge", "fh_freddie_bedroom", ("freddie_barrio", "irene"),
       "Irene marches through the open bedroom door in her navy Sunday travel suit carrying a pharmacy bag and rosary purse.",
       "Irene sets cough syrup, nasal sprays, and Contac capsules on the nightstand, checks Freddie's forehead with her wrist, and rubs a charcoal smudge off his chin with her thumb.",
       "irene", SpeechMode.ONSCREEN_LIP_SYNC, "Hold still, Picasso. Consuelo Fernandez gets off at her daughter's at eight-thirty. Tonight you call Mrs. Fernandez.",
       "Fresh brown cough-syrup bottle and Contac sleeve lined beside three existing bottles on the scarred nightstand.",
       "Irene steps briskly out into the hallway calling to Esperanza to unplug her curling iron."),
    _s(4, "Act I", "pp. 5-6", "July 1981", "INT. FLORES HOUSE - HALLWAY / SISTERS' BEDROOM - CONTINUOUS",
       "Packing the Suitcase & Aviator Snoopy's Goggles", "fh_hallway_sisters", ("freddie_barrio", "esperanza", "lorene"),
       "Freddie leans in the doorway holding a tea mug while Esperanza wrestles an overstuffed suitcase and Lorene adjusts leatherette goggles on her single Aviator Snoopy.",
       "Esperanza hurls a rolled pair of socks at Freddie's chest; Freddie catches it one-handed, tosses it into the suitcase, and presses the lid shut while Esperanza clicks the brass latches.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Bring me back some decent tamales. Wait -- customs'll confiscate 'em. Bring yourself back, squirt.",
       "Lorene's small fingers snapping brown leatherette goggles over the single Aviator Snoopy plush nose before tucking him into his travel spot.",
       "Lorene tugs Freddie's sleeve affectionately before Freddie steps back into the hall.",
       "Enforces single visible Aviator Snoopy plush rule."),
    _s(5, "Act I", "pp. 6-7", "July 1981", "EXT. FLORES HOUSE - DRIVEWAY - LATE AFTERNOON",
       "Jose's Mechanic Hands & The '69 Oldsmobile", "fh_living_porch_drive", ("freddie_barrio", "jose"),
       "Under late-afternoon sun, Jose Flores checks the dipstick of the faded green 1969 Oldsmobile Cutlass with a shop rag.",
       "Freddie watches from the concrete stoop as Jose lowers the heavy steel hood with a solid clunk and wipes permanent machine-oil crescents on the rag.",
       "jose", SpeechMode.ONSCREEN_LIP_SYNC, "You shouldn't be standing out in the glare with a head full of cotton. Come inside.",
       "Jose's broad corded forearm and grease-etched knuckles wrapped effortlessly around the wrench handle.",
       "Jose gestures Freddie indoors toward the kitchen screen door."),
    _s(6, "Act I", "pp. 7-8", "July 1981", "INT. FLORES HOUSE - KITCHEN - CONTINUOUS",
       "Captain's Chair & The Embarazada Letter", "fh_kitchen", ("freddie_barrio", "jose"),
       "Jose sits in his curved-arm wooden Captain's Chair at the head of the scarred oak table wearing drugstore reading glasses beside the Van de Kamp's box.",
       "Jose poises a red carpenter's pencil over Freddie's notebook sheet, looks deadpan over his glasses, and Freddie drops his forehead onto his arms.",
       "jose", SpeechMode.ONSCREEN_LIP_SYNC, "You just told my dying aunt that you're pregnant and can't make the trip.",
       "Framed sepia wall photograph of young 1920s lawyer Wilfredo Flores in stiff collar beside his sharp-eyed sister Matilda.",
       "Freddie lifts his gaze from Jose's red carpenter's pencil to Abuelo Wilfredo's sepia portrait.",
       "Sanitizes 'gently' cross-out and omits readable Spanish handwriting on notebook paper."),
    _s(7, "Act I", "p. 8", "Late 1920s (Flashback)", "EXT. MEXICO CITY COURTHOUSE - LATE 1920S (PAST)",
       "Abuelo Wilfredo's Exile From Mexico City", "mexico_historical", ("wilfredo",),
       "Smoke curls above colonial rooftops as federal soldiers nail a proclamation to carved courthouse doors in late-1920s Mexico City.",
       "Young lawyer Wilfredo Flores, 29, clutches a worn leather briefcase and single valise, glances back once, and steps onto a northbound passenger train.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Staying meant a firing squad. Crossing the border meant starting over at thirty without ten words of English. Law doesn't travel across borders.",
       "Wilfredo's gloved lawyer hand gripping the brass train handrail beside his battered leather briefcase."),
    _s(8, "Act I", "p. 9", "1955 (Flashback)", "EXT. ANGLO ESTATE GARDEN - SANTA AMELIA - DAY (1955)",
       "Trim Around the Hydrangeas, Willie", "mexico_historical", ("wilfredo", "jose"),
       "Sun-weathered mid-50s Wilfredo pushes a heavy steel reel mower across an emerald Santa Amelia estate lawn beneath a shaded flagstone patio.",
       "Wilfredo halts the mower blades with iron-straight posture, accepts two folded dollar bills at the side gate, and buttons his collar like a magistrate before ten-year-old Jose in the pickup.",
       "ensemble", SpeechMode.ONSCREEN_LIP_SYNC, "Trim around the hydrangeas too, Willie!",
       "Wilfredo's work-roughened fingers setting his straw work hat neatly on the bench seat and buttoning his collar.",
       None, "Sanitizes 'unhurriedly' walk to measured magistrate composure."),
    _s(9, "Act I", "p. 9", "1969 (Flashback)", "EXT. WATTS TOWERS - LOS ANGELES - DAY (1969)",
       "Simon Rodia's Hand-Built Spires", "mexico_historical", ("jose", "freddie_child"),
       "Blazing California sun refracts through green 7-Up bottle glass, cracked floral teacups, and seashells embedded in towering hand-built spires.",
       "Younger Jose lifts five-year-old Freddie onto his corded forearm so the boy's small palm presses flat against the cool mosaic mortar.",
       "jose", SpeechMode.ONSCREEN_LIP_SYNC, "One man built it, 'Fredo. By hand. Out of what everybody else threw away.",
       "Five-year-old Freddie's small brown palm resting against green glass shards and seashells set in hand-troweled mortar."),
    _s(10, "Act I", "pp. 9-10", "July 1981", "INT. FLORES HOUSE - KITCHEN - EARLY EVENING (PRESENT)",
       "Spare Keys to the Oldsmobile", "fh_kitchen", ("freddie_barrio", "jose"),
       "Jose folds the corrected airmail envelope into his coat pocket and rises from the wooden Captain's Chair at the oak table.",
       "Jose sets a spare brass Oldsmobile key ring beside the Van de Kamp's cake box and squeezes the back of Freddie's neck once with a warm mechanic's hand.",
       "jose", SpeechMode.ONSCREEN_LIP_SYNC, "Get rid of that cold, 'Fredo. When I get back Monday, you help me rotate the tires, we talk about what classes you're taking senior year.",
       "Spare brass Oldsmobile key ring resting on scarred oak grain beside the white bakery box as a horn taps twice outside."),
    _s(11, "Act I", "pp. 10-11", "July 1981", "EXT. FLORES HOUSE - FRONT PORCH - DUSK",
       "Maple Street Farewell & Twice-Tapped Knuckles", "fh_living_porch_drive", ("freddie_barrio", "jose", "irene", "esperanza", "lorene", "consuelo"),
       "Suitcases load into a neighbor's station wagon under purple dusk while tiny Mrs. Fernandez waves a wooden spoon on the sidewalk.",
       "Irene kisses Freddie's cheek twice; beside the open passenger door Jose's oil-creased thumb taps twice against Irene's knuckles around her rosary purse.",
       "irene", SpeechMode.ONSCREEN_LIP_SYNC, "Coffee cake's on the counter. Milk's in the Frigidaire. Call Consuelo before midnight!",
       "Lorene pressing the goggled nose of her single Aviator Snoopy plush flat against the rolled-down rear station-wagon glass.",
       "Freddie lifts a hand from the concrete porch as red brake lights turn the corner toward the freeway.",
       "Sanitizes 'gently' and 'slow and steady' into crisp tactile double-tap."),
    _s(12, "Act I", "pp. 11-12", "July 1981", "INT. LOS ANGELES INTERNATIONAL AIRPORT - TERMINAL 2 - NIGHT",
       "Gate Fourteen & Irene's Flight-Insurance Quarters", "lax_and_flight_245", ("jose", "irene", "esperanza", "lorene"),
       "Night travelers queue across scuffed LAX terrazzo under Gate Fourteen chimes while tarmac floodlights gleam on a waiting tri-jet.",
       "Jose smooths four boarding passes at the counter; Irene drops quarters into an airport flight-insurance machine and slots four stamped envelopes into the mail chute.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Before every trip she pumped half a roll of quarters into those machines -- maxed out policies on Dad, Lorene, Esperanza, herself. All payable to whoever stayed home.",
       "Silver quarters clinking briskly down the chrome insurance slot beside four stamped envelopes dropping into the chute.",
       "At the jetway entrance, Jose's thumb taps twice over Irene's hand as all four silhouettes walk down the corridor.",
       "Replaces MATCH CUT TO and cursive text-writing with non-textual envelope drop."),
    _s(13, "Act I", "pp. 12-13", "July 1981", "INT. FLORES HOUSE - FREDDIE'S BEDROOM - NIGHT (12:28 A.M.)",
       "Rockford Files & 12:28 A.M.", "fh_freddie_bedroom", ("freddie_barrio",),
       "Midnight hush fills Freddie's bedroom as a 13-inch black-and-white television flickers at the foot of his three-quarter bed.",
       "Propped against two pillows in pajamas beside Irene's row of medicine bottles, Freddie sets his charcoal stick onto his clipboard with a crisp clack and glances at his bedside clock.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Twelve-thirty. Clean forgot to phone Mrs. Fernandez, and on our block ringing somebody's bell past midnight means bad news.",
       "Warm lighted bedside clock hands fixed past midnight beside the unfinished forearm charcoal sheet."),
    _s(14, "Act I", "pp. 13-14", "July 1981", "INT. WEST COASTAL FLIGHT 245 - CABIN - NIGHT (RECONSTRUCTION)",
       "Concentric Rings & Locked Hands", "lax_and_flight_245", ("jose", "irene", "esperanza", "lorene"),
       "Dimmed night-flight cabin hums above the amber jewel-grid of Mexico City visible beyond Lorene's oval window.",
       "Water in a plastic tray cup trembles in tight concentric rings; cabin lamps snap dark in a hard metallic shudder as Esperanza wraps Lorene tight and Jose braces his corded forearm across Irene.",
       "freddie", SpeechMode.NONE, None,
       "Aviator Snoopy tumbling across vibrating cabin carpet between two pairs of children's shoes while Jose and Irene's fingers lock white-knuckled.",
       None, "Sanitizes 'lazily', 'calmly', and 'GRADUALLY' into sharp real-time physical beats."),
    _s(15, "Act I", "p. 14", "July 1981", "EXT. VALLEY OF MEXICO - NORTH OF THE AIRPORT - NIGHT",
       "Distant Ridge & Silent Orange Bloom", "lax_and_flight_245", (),
       "Wide nocturnal industrial hills north of Mexico City stand dark beneath low cloud cover.",
       "Tiny distant aircraft wing lights descend behind the low black ridge, followed by a silent sheet of orange flame blooming against the underside of the clouds.",
       "freddie", SpeechMode.NONE, None,
       "Amber-orange horizon reflection pulsing once across dark industrial hillside scrub before straight editorial cut.",
       None, "Replaces SMASH CUT TO with straight cut."),
    _s(16, "Act I", "p. 14", "July 1981", "INT. FLORES HOUSE - FREDDIE'S BEDROOM - NIGHT (NEWS BULLETIN)",
       "Late-Movie News Bulletin", "fh_freddie_bedroom", ("freddie_barrio",),
       "Harsh black-and-white studio light from the 13-inch television illuminates Freddie's chalk-pale face against his pillows.",
       "A composed newscaster finishes the West Coastal crash bulletin; as a brassy commercial jingle blares, Freddie reaches forward and twists the television knob decisively OFF.",
       "ensemble", SpeechMode.OFFSCREEN_VOICEOVER, "A West Coastal airliner, bound for Mexico City from Los Angeles, has crashed just north of the Mexico City airport.",
       "Freddie's trembling fingers clicking the rotary TV power knob dark as summer crickets hum outside the window screen.",
       None, "Sanitizes 'Slowly' reach and omits readable CBS slide text."),
    _s(17, "Act I", "pp. 14-16", "July 1981", "INT. FLORES HOUSE - HALLWAY - MOMENTS LATER",
       "Mr. Hansen's Midnight Call", "fh_hallway_sisters", ("freddie_barrio",),
       "Barefoot in the dark plaster hallway, Freddie stops beside the rotary telephone table just before the bell shrieks.",
       "Freddie snatches the black receiver to his ear, knuckles bleaching bone-white as Mr. Hansen confirms no survivors while Freddie stares at three open bedroom doors.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Are you trying to say Esperanza? Yeah. They're my family. All of them.",
       "Bone-white knuckles gripping the black Bakelite rotary receiver before setting it down onto the cradle with a click.",
       None, "Sanitizes 'hovering', 'GRADUALLY FADES', and 'gently'."),
    _s(18, "Act I", "p. 16", "July 1981", "INT. FLORES HOUSE - KITCHEN - NIGHT (MILK & COFFEE CAKE)",
       "Untouched Milk & Coffee Cake", "fh_kitchen", ("freddie_barrio",),
       "Fluorescent kitchen tube flickers on over the scarred oak table and Jose's empty armed Captain's Chair.",
       "Moving in unbroken real time, Freddie pours a Kraft jar glass of cold milk, slices a square of Van de Kamp's coffee cake onto a saucer, sits in his side chair, and sets his fork down untouched.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Funny what your hands do when your head stops working. You pour milk. You cut cake. Like if you act normal hard enough, somebody'll walk in the back door.",
       "Full Kraft glass of milk and untouched iced coffee-cake square resting two feet from Jose's empty wooden Captain's Chair.",
       "Freddie pushes back his side chair and walks out under the humming stove clock.",
       "Sanitizes 'Slowly sets' into deliberate real-time placement."),
    _s(19, "Act I", "p. 16", "July 1981", "INT. FLORES HOUSE - SISTERS' BEDROOM - NIGHT",
       "Unplugged Curling Iron & Untouched Plush", "fh_hallway_sisters", ("freddie_barrio",),
       "Wall switch clicks on over twin beds, Erik Estrada's highway-patrol poster, and Esperanza's unplugged curling iron on the bureau.",
       "Freddie extends two fingers toward the felt ear of a plush doll on Lorene's bedspread, stops half an inch short without touching it, and steps backward out the doorway.",
       "freddie", SpeechMode.NONE, None,
       "Unplugged chrome curling iron resting neatly on the wooden bureau beside Esperanza's hairbrush.",
       "Freddie retreats into the hall, leaving the bedroom light burning.",
       "Avoids duplicate Snoopy quantifier phrasing."),
    _s(20, "Act I", "pp. 16-17", "July 1981", "INT. FLORES HOUSE - PARENTS' BEDROOM - NIGHT",
       "Collapse Across the Crocheted Bedspread", "fh_hallway_sisters", ("freddie_barrio",),
       "Streetlight filters across the crocheted double bedspread beneath a brass crucifix and Jose and Irene's hand-tinted wedding portrait.",
       "Freddie stops dead on the rug, chest hitching twice, then drops face-first across his parents' mattress, burying his mouth into the quilt in silent heaving sobs.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Mama! Papa!",
       "Three dime-store school photo frames sitting undisturbed on the wooden bureau in pale streetlight.",
       None, "Replaces DISSOLVE TO and 'slowly pales' with straight cut."),
    _s(21, "Act I", "p. 17", "July 1981", "INT. FLORES HOUSE - PARENTS' BEDROOM - MORNING",
       "Blinding Sun & Empty Pillow", "fh_hallway_sisters", ("freddie_barrio",),
       "Blinding morning sun slants across the crocheted bedspread where Freddie lies sprawled diagonally.",
       "Freddie opens his eyes blankly for three beats, then reaches out until his palm touches his mother's empty indentation on the pillow.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "For one crazy minute, I didn't know whose room I was in. Then I knew. I was alone in that house. And I always would be.",
       "Freddie's open hand resting flat on Irene's sunlit linen pillowcase."),
    _s(22, "Act I", "pp. 17-18", "July 1981", "INT. FLORES HOUSE - BATHROOM - MORNING",
       "Hollow Mirror & Scalding Shower", "fh_hallway_sisters", ("freddie_barrio",),
       "In an undershirt at the tiled bathroom sink, Freddie mechanically brushes his teeth while flicking his eyes toward the hall phone whenever a truck downshifts outside.",
       "Freddie spits, rinses, checks a dry-eyed grimace in the medicine-cabinet mirror, then stands motionless beneath steaming shower water.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Looked just like the house from the street. Clean paint, trimmed grass, nobody home inside. Whatever tears I had in me, I left 'em soaked into my parents' pillows.",
       "Chrome faucet and wet toothbrush resting on white porcelain as warm shower steam rises behind frosted glass."),
    _s(23, "Act I", "pp. 18-21", "July 1981", "INT. FLORES HOUSE - KITCHEN - MORNING (AIRLINE & MEXICO CALLS)",
       "Is This Mr. Flores?", "fh_kitchen", ("freddie_barrio",),
       "In clean jeans and tee, Freddie pours out last night's warm milk, drops the dried cake into the metal trash bin, and snatches the ringing wall phone.",
       "Glancing at Jose's empty Captain's Chair when Nannette Wilson calls him 'Mr. Flores,' Freddie slams the receiver down in fury, then snatches up the immediate long-distance call from Aunt Tilda.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Yes -- this is Mr. Flores! Is there some news about my parents and sisters?",
       "Freddie leaning his forehead against yellow kitchen tiles while gripping the coiled wall-phone cord.",
       "Freddie stares past the doorway toward the brass crucifix down the hall."),
    _s(24, "Act I", "pp. 21-23", "July 1981", "INT. AUNT TILDA'S HOUSE - COURTYARD GALLERY / SANTA AMELIA KITCHEN - MORNING",
       "Aunt Tilda's Matriarchal Iron & Kitchen Sink", "tilda_mexico_city", ("tilda", "freddie_barrio"),
       "Beside rainwater-streaked Mexico City courtyard glass, 74-year-old Aunt Tilda in black mourning wool and silk headscarf grips a Bakelite phone beside amber anti-nausea vials.",
       "Aunt Tilda braces her blue-veined hand on her cane ordering Freddie to call Señor Callen; after hanging up in Santa Amelia, Freddie gulps chocolate milk and doubles over at the kitchen sink.",
       "tilda", SpeechMode.ONSCREEN_LIP_SYNC, "If you ship them to los Estados Unidos, Alfredito, you will only be shipping boxes of ashes. Your Abuelo Wilfredo is buried here.",
       "White gauze tape peeking beneath Aunt Tilda's black wool cuff beside an untouched chamomile teacup.",
       "Wiping his mouth with a torn paper towel, Freddie stares at the clean porcelain sink.",
       "Sanitizes 'slowly' glances into crisp beats."),
    _s(25, "Act I", "p. 23", "July 1981", "INT. FLORES HOUSE - FREDDIE'S BEDROOM - AFTERNOON",
       "Tearing the Hands Drawing & Opening Address Book", "fh_freddie_bedroom", ("freddie_barrio",),
       "Amber afternoon shadows stretch across Freddie's bedroom floor as he sits on the bed edge holding his crowded charcoal hands drawing.",
       "Freddie tears the heavy charcoal sheet straight down the middle, drops both halves into the paper sack, waits out the ringing hall phone, and at 4:32 P.M. opens Jose's vinyl address book.",
       "freddie", SpeechMode.NONE, None,
       "Torn charcoal forearm halves settling inside the brown paper sack beside Jose's worn vinyl address book.",
       None, "Sanitizes 'Slowly, deliberately' into decisive real-time tear."),
    _s(26, "Act I", "pp. 23-24", "July 1981", "EXT. PANTEÓN FAMILIAR - MEXICO CITY - DAY",
       "Four Bronze Urns Beside Wilfredo's Stone", "tilda_mexico_city", ("freddie_suit", "tilda"),
       "Under gray high-altitude mist among dark cypresses, a priest in black vestments sprinkles holy water over four small bronze urns beside Wilfredo's mossy headstone.",
       "Dry-eyed Freddie in a short-cuffed dark suit supports feather-light Aunt Tilda on his forearm without blinking.",
       "tilda", SpeechMode.ONSCREEN_LIP_SYNC, "Tan valiente, como un hombre.",
       "Four small bronze urns glistening with droplets of holy water beside mossy carved stone.",
       None, "Sanitizes 'quietly' into hushed graveside stillness."),
    _s(27, "Act I", "pp. 24-25", "July 1981", "INT. AUNT TILDA'S HOUSE - PARLOR - MEXICO CITY - LATE AFTERNOON",
       "Aunt Tilda's Laugh Through Tears", "tilda_mexico_city", ("freddie_suit", "tilda"),
       "Rain taps terracotta courtyard tiles beyond tall shutters as exhausted Aunt Tilda waves off Lupe's wool blanket from her velvet parlor chair.",
       "Freddie hands across the folded Santa Amelia Spanish letter; slipping on wire spectacles, Aunt Tilda spots Jose's red-pencil correction and shakes with a raspy, genuine laugh through tears.",
       "tilda", SpeechMode.ONSCREEN_LIP_SYNC, "Go home tomorrow and finish school, Alfredito. You have your father's hands and your grandfather's eyes.",
       "Aunt Tilda's paper-thin fingers resting atop Freddie's wrist as her eyelids flutter closed to the sound of courtyard rain.",
       None, "Sanitizes 'steadily' rain adverb."),

    # ACT II-A — CALLEN, SANTA AMELIA & THE YELLOW CORVETTE (SCENES 28–47, PP. 25–48)
    _s(28, "Act II-A", "pp. 25-26", "Sept 1981", "INT. JOHN J. CALLEN'S LAW OFFICE - DAY",
       "Life Goes On & The Scratched Watch", "callen_law_office", ("freddie_barrio", "callen"),
       "John J. Callen strikes his pink palm flat on his mahogany probate desk beneath dusty second-story downtown windows.",
       "Thinner than in July, slouched in jeans and scuffed sneakers, Freddie gazes out at a pawnshop sign while rubbing the scratched crystal of his small stainless wristwatch.",
       "callen", SpeechMode.ONSCREEN_LIP_SYNC, "Life goes on. Plans must be made.",
       "Freddie's thumb rubbing the scratched crystal of his tenth-birthday stainless watch beside Callen's brass desk clock."),
    _s(29, "Act II-A", "pp. 26-27", "1971 (Flashback)", "INT. JOHN J. CALLEN'S LAW OFFICE - DAY (FLASHBACK - 1971)",
       "Between Colleagues, Jack? Never.", "callen_law_office", ("wilfredo", "callen", "freddie_child"),
       "In 1971, late-60s Wilfredo Flores in an immaculate dark suit translates a municipal property deed aloud for a relieved Chicano couple while seven-year-old Freddie watches from the corner chair.",
       "Once the clients depart, younger Callen extends a cigar and offers payroll, which Wilfredo declines with a courtly nod.",
       "wilfredo", SpeechMode.ONSCREEN_LIP_SYNC, "Between colleagues, Jack? Never.",
       "Callen's cigar resting beside municipal deed papers and Wilfredo's work-roughened lawyer hands."),
    _s(30, "Act II-A", "pp. 27-35", "Sept 1981", "INT. JOHN J. CALLEN'S LAW OFFICE - DAY (PRESENT)",
       "Stanford Challenge, Valverde & Mrs. Fernandez's Roof", "callen_law_office", ("freddie_barrio", "callen"),
       "Callen taps thick probate and airline-claim folders on his blotter, then paces his Oriental rug lecturing Freddie on unequal school budgets before dialing Dean Allen Schuler.",
       "Freddie lifts his chin with Wilfredo's stubborn tilt, refuses to sell or rent his family's rooms, insists Mrs. Fernandez move in as caretaker, and pockets Andy Grober's card.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "I went seventeen years with empty pockets, Mr. Callen. What good's being rich if I gotta auction off my sisters' beds?",
       "Engraved Grober Chevrolet business card sliding across polished mahogany toward Freddie's hand."),
    _s(31, "Act II-A", "p. 35", "Aug 1981 (Flashback)", "EXT. SANTA AMELIA PARISH CHURCH - DAY (WEEKS EARLIER)",
       "Foil Casseroles on the Parish Steps", "santa_amelia_downtown", ("freddie_barrio",),
       "On sunlit church steps, black-clad neighborhood women press foil-wrapped casserole dishes into Freddie's arms and pat his cheeks.",
       "Freddie balances three warm foil baking pans politely while parishoners murmur condolences around him.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "First week, the whole parish treated me like spun glass. Then the Register ran a two-column story on Callen's fifteen-million-dollar lawsuit -- and the mailman started needing a wheelbarrow.",
       "Stacked aluminum-foil casserole pans cradled in Freddie's forearms."),
    _s(32, "Act II-A", "pp. 35-36", "Aug 1981", "INT. FLORES HOUSE - FRONT HALLWAY / LIVING ROOM - DAY",
       "Wheelbarrow Mail & Closed Bedroom Doors", "fh_living_porch_drive", ("freddie_barrio", "consuelo"),
       "Rubber-banded mail bundles thwack through the brass slot onto entryway linoleum while Mrs. Fernandez dusts around the closed bedroom doors.",
       "Cross-legged on the living-room rug beside a muted black-and-white rerun, Freddie skims another stranger's letter and sweeps the entire pile into a grocery carton.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Flores is like Smith in Spanish -- overnight I had four hundred broke cousins I'd never met.",
       "Rubber-banded stacks of unopened airmail envelopes dropping into a brown cardboard grocery carton."),
    _s(33, "Act II-A", "pp. 36-38", "Aug 1981 (Flashback)", "INT. LARA'S DRIVE-IN - SANTA AMELIA - NIGHT (TWO WEEKS EARLIER)",
       "Fries, Muscle Salt Shaker & The Green Check Rift", "laras_drive_in", ("freddie_barrio", "ray_artie"),
       "Pink and turquoise neon hums across red vinyl booths as Ray flicks a French fry into Artie's cup and Artie holds up Freddie's muscular salt-shaker napkin sketch.",
       "When the waitress drops the green check and neither friend reaches for it, Freddie lays down crumpled ones, trades bitter words with Artie, and refuses Ray's dollar as their primer-gray Chevy leaves.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Keep it. I got the whole check. Looks like even old friends come with a price tag lately.",
       "Two crumpled dollar bills and coins resting beside the salt shaker and three half-eaten fry baskets."),
    _s(34, "Act II-A", "pp. 38-40", "Sept 1981", "INT. JOHN J. CALLEN'S LAW OFFICE - DAY (PRESENT)",
       "Fitzgerald in Comic Books & The Unshaken Hand", "callen_law_office", ("freddie_barrio", "callen"),
       "Callen steeples his fingers in his leather chair, then roars with laughter when Freddie quotes F. Scott Fitzgerald from Classics Illustrated.",
       "Callen extends his plump pink hand across the desk offering a $500 wardrobe check; Freddie clasps his palm while realizing Callen never once shook Jose's hand.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Funny thing hit me right while our palms touched: in seventeen years, I'd seen Jack Callen shake my grandfather's hand plenty of times. Never once saw him shake my dad's.",
       "Freddie's brown hand clasping Callen's pink hand above the mahogany probate blotter."),
    _s(35, "Act II-A", "p. 40", "Sept 1981", "INT. SANTA AMELIA TRUST BANK - DAY",
       "Five Crisp Hundred-Dollar Bills", "santa_amelia_downtown", ("freddie_barrio",),
       "Behind a brass teller cage, a bank teller snaps five crisp hundred-dollar bills onto the marble counter.",
       "Freddie lifts one bill toward the lobby chandelier to inspect the engraving watermark, then tucks all five cleanly into his T-shirt pocket.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Seventeen years old, and I'd never seen a hundred-dollar bill outside of Monopoly. Asked for all five of 'em in hundreds -- just to see if they felt heavier than ones.",
       "Five crisp hundred-dollar bills fanned cleanly across veined bank marble."),
    _s(36, "Act II-A", "p. 40", "Sept 1981", "EXT. GROBER CHEVROLET - DOWNTOWN SANTA AMELIA - DAY",
       "Snapping Pennants & The '69 Oldsmobile", "grober_chevrolet", ("freddie_barrio",),
       "Plastic dealership pennants snap in hot Santa Amelia wind above sensible Chevettes as Freddie parks Jose's faded green '69 Oldsmobile in a visitor stall.",
       "Freddie climbs out in scuffed sneakers and walks straight toward the plate-glass showroom entrance.",
       "freddie", SpeechMode.NONE, None,
       "Faded green '69 Oldsmobile fender parked beneath colourful wind-whipped dealership pennants."),
    _s(37, "Act II-A", "pp. 40-41", "Sept 1981", "INT. GROBER CHEVROLET - SHOWROOM - CONTINUOUS",
       "Canary-Yellow Corvette & Lara's Daydream Flash", "grober_chevrolet", ("freddie_barrio", "ray_artie"),
       "Dead center on waxed terrazzo beneath showroom spotlights gleams a canary-yellow Corvette Stingray with red-and-black racing stripes and lipstick-red leather buckets.",
       "Freddie stops in his tracks staring at the four-on-the-floor Hurst shifter and T-tops, picturing a brief daydream flash under Lara's pink neon canopy as Ray, Artie, and twenty neighborhood kids freeze mid-bite.",
       "freddie", SpeechMode.NONE, None,
       "Chrome Stingray emblem, lipstick-red leather bucket seat, and four-speed Hurst shifter ball gleaming under showroom spots.",
       None, "Includes p. 41 inline QUICK FANTASY FLASH inside Scene 037 without breaking screenplay slugline numbering."),
    _s(38, "Act II-A", "pp. 41-44", "Sept 1981", "INT. GROBER CHEVROLET - SHOWROOM - DAY",
       "Hundred-Dollar Confetti & Mister Flores", "grober_chevrolet", ("freddie_barrio", "george", "grober"),
       "Beefy salesman George Fleischer refuses to unlock the Corvette for Freddie and tells him used junkers are out back by the alley.",
       "Smiling dangerously, Freddie plucks one crisp hundred-dollar bill from his fan of five, rips it methodically into eighths, tosses the green confetti into the air, presses Callen's card into George's palm, and greets owner Andy Grober.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Confetti. Now you walk back there and get Mr. Grober. Oh, yeah -- tell him Mister Flores is waiting.",
       "Shredded green eighths of a hundred-dollar bill settling across George Fleischer's polished black shoes."),
    _s(39, "Act II-A", "p. 44", "Sept 1981", "EXT. HARBOR BOULEVARD - SANTA AMELIA - DAY",
       "Test-Drive Rocket Out the Apron", "grober_chevrolet", ("freddie_barrio", "grober"),
       "Afternoon sunlight blazes across Harbor Boulevard outside Grober Chevrolet.",
       "The canary-yellow Corvette rockets out of the dealership apron into traffic with Freddie grinning at the wheel while Andy Grober clutches his hat in the passenger bucket.",
       "freddie", SpeechMode.NONE, None,
       "Freddie's hand shifting the chrome four-on-the-floor Hurst lever cleanly into third gear."),
    _s(40, "Act II-A", "pp. 44-45", "Sept 1981", "INT. GROBER CHEVROLET - GROBER'S PRIVATE OFFICE - LATER",
       "Jose's Trade-In Keys & Delivery Favor", "grober_chevrolet", ("freddie_barrio", "grober"),
       "Under Chamber of Commerce plaques, Andy Grober deducts George's commission straight off the yellow bill of sale.",
       "Freddie's fingertips brush Jose's worn brass Oldsmobile keys on the desk for half a beat, then he asks Grober for one special favor on delivery.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Actually, Mr. Grober... there is one favor. Have George deliver the car to my house.",
       "Jose's worn brass Oldsmobile key tag resting beside Grober's fountain pen on the wood desk.",
       "Grober erupts into a wall-shaking laugh and shakes Freddie's hand."),
    _s(41, "Act II-A", "pp. 45-46", "Sept 1981", "EXT. HARBOR BOULEVARD - DAY",
       "Caged Bull Behind Plate Glass", "grober_chevrolet", ("freddie_barrio", "george"),
       "Whistling across the Harbor Boulevard crosswalk toward downtown shops, Freddie glances back at the dealership.",
       "Spotting George Fleischer glaring through the vast showroom glass like a caged bull, Freddie beams a sunny smile and flips a crisp middle finger.",
       "freddie", SpeechMode.NONE, None,
       "George Fleischer's brick-red scowl framed behind sunlit dealership plate glass."),
    _s(42, "Act II-A", "p. 46", "Sept 1981", "INT. CORTEZ MEN'S WEAR - DOWNTOWN SANTA AMELIA - DAY",
       "Twelve Glossy Qiana Shirts", "santa_amelia_downtown", ("freddie_qiana",),
       "Shimmering polyester Qiana shirts in electric blue, paisley burgundy, and sunset gold part across chrome rails.",
       "Freddie steps out of the fitting curtain in glossy electric blue and stacked heels while a salesman with a yellow tape measure claps both hands.",
       "ensemble", SpeechMode.ONSCREEN_LIP_SYNC, "Don't touch a thread, champ -- John Travolta walks in here tomorrow, he cries!",
       "Shimmering electric-blue Qiana collar and stacked leather dress heels on fitting-room carpet."),
    _s(43, "Act II-A", "p. 46", "Sept 1981", "INT. FOURTH STREET PAWN SHOP - DAY",
       "Gold Chains & Pocketing Callen's Watch", "santa_amelia_downtown", ("freddie_qiana",),
       "Behind scratched glass cases of forfeited trumpets and velvet jewelry trays, a pawnbroker loops two heavy gold chains around Freddie's collar.",
       "Freddie unclasps Callen's small tenth-birthday stainless watch, hesitates one beat, and tucks it safely deep into his trouser pocket before flexing a flashy gold-filled watch.",
       "freddie", SpeechMode.NONE, None,
       "Small scratched stainless-steel watch slipping safely into Freddie's pocket beside velvet ring trays."),
    _s(44, "Act II-A", "pp. 46-47", "Sept 1981", "EXT. ALLEY BEHIND CORTEZ MEN'S WEAR - LATE AFTERNOON",
       "Good Soles & Five Dollars in the Alley", "santa_amelia_downtown", ("freddie_qiana",),
       "Clicking down the broken alley asphalt in stacked heels, Freddie lifts a galvanized trash lid to toss his twine-tied bundle of old clothes and freezes.",
       "Seeing a frail 70-year-old Anglo woman sorting deposit bottles into a split sack, Freddie lowers the lid silently, tucks a five-dollar bill under the twine, and hands her the clean bundle.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Here, ma'am. Sneakers've still got good soles.",
       "Folded five-dollar bill tucked beneath brown twine atop clean folded denim and canvas sneakers."),
    _s(45, "Act II-A", "p. 47", "Sept 1981", "EXT. MAPLE STREET - SANTA AMELIA - LATE AFTERNOON",
       "One-Mile Hobble in Stacked Heels", "fh_living_porch_drive", ("freddie_qiana",),
       "Golden five-o'clock sun slants down Maple Street's quiet sidewalk beneath jacaranda trees.",
       "Freddie hobbles up his block wincing with every stiff step inside his brand-new high-heeled dress shoes.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Walking a mile home in brand-new stacked heels after you just gave away your sneakers is how God teaches humility.",
       "Stiff stacked dress heels scuffing painfully along sunlit Maple Street concrete."),
    _s(46, "Act II-A", "pp. 47-48", "Sept 1981", "INT. / EXT. FLORES HOUSE - FRONT PORCH - MOMENTS LATER",
       "Cab Fare Back, George", "fh_living_porch_drive", ("freddie_qiana", "george"),
       "Wiggling blistered toes in white athletic socks, Freddie opens the screen door to find the canary-yellow Corvette in the driveway and sweating George Fleischer stranded on the mat.",
       "George hands over the keys and pink slip; Freddie holds out a five-dollar bill for cab fare, watches George pocket it with a ghastly smile, and stands sobered on his father's porch.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Standing on my dad's empty porch watching him pocket it, I knew Callen had called it straight. Money makes you somebody else. And money is power.",
       "Sweating George Fleischer plucking a five-dollar bill from Freddie's fingers beside the cooling yellow Corvette."),

    # ACT II-B — SAN MARTÍN, VALVERDE, LENNY, SCHWARTZBERG & NATALIE (SCENES 48–95, PP. 48–106)
    _s(47, "Act II-B", "p. 48", "Sept 1981", "EXT. PALACIO NACIONAL - CIUDAD SAN MARTÍN - DUSK",
       "Colonnades & Offshore Drilling Derricks", "palacio_san_martin", (),
       "Tropical dusk settles beyond neoclassical limestone colonnades and motionless olive-tunicked Presidential Guards.",
       "Out across the manicured harbor horizon, three lit offshore oil-drilling derricks glitter like steel cathedrals.",
       "castillo", SpeechMode.NONE, None,
       "Crisp Presidential Guard rifle strap and wrought-iron balcony overlooking three illuminated offshore rigs."),
    _s(48, "Act II-B", "pp. 48-50", "Sept 1981", "INT. PALACIO NACIONAL - PRIVATE STATE DINING SALON - DUSK",
       "Tolerate Zero Familiarity", "palacio_san_martin", ("castillo", "roddie"),
       "Under Velázquez ancestral portraits, Generalissimo Castillo in Savile Row wool dismisses Houston oil executives and pours two fingers of espresso.",
       "Sliding a cream Valverde envelope across the mahogany table to ramrod-straight Roddie, the Generalissimo warns him about disgraced brother Carlos and his spring class rank.",
       "castillo", SpeechMode.ONSCREEN_LIP_SYNC, "Tolerate zero familiarity. Permit zero stain on your name. Clear?",
       "West Point class ring glinting beside an espresso cup and cream Valverde Academy envelope."),
    _s(49, "Act II-B", "pp. 50-51", "Sept 1981", "EXT. VALVERDE ACADEMY - PALOS VERDES PENINSULA - DAY",
       "Yellow Stingray Through the Gates", "valverde_gates_quad", ("freddie_qiana",),
       "Pacific wind stirs towering eucalyptus trees past a smoked-glass black Cadillac limousine and a Chicano groundskeeper trimming hibiscus.",
       "Freddie's canary-yellow Corvette rumbles through the stone arch; the groundskeeper lowers his shears in astonishment while Lacoste-clad preppy teens stop mid-stride across the lawn.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Five hundred rich kids, and every pair of eyeballs on the peninsula locked straight onto yours truly. Now they knew Freddie Flores was in the building.",
       "Rearview mirror framing staring golden-haired students in tennis whites as Freddie grins."),
    _s(50, "Act II-B", "pp. 51-53", "Sept 1981", "INT. VALVERDE ACADEMY - DEAN SCHULER'S OFFICE - DAY",
       "The Hot Seat at Schuler's", "valverde_admin_schuler", ("freddie_qiana", "schuler"),
       "Blinding late-morning sun blasts through twin windows straight into Freddie's squinting eyes on an unpadded chair before silhouetted gray Dean Allen Schuler.",
       "Steepling gray fingers over his gold Phi Beta Kappa key, Schuler lectures on Socratic rigor and assigns Freddie to Harbour House Room 208 with Roderigo Alondra y Castillo.",
       "schuler", SpeechMode.ONSCREEN_LIP_SYNC, "Every confidence you will prove a credit to Valverde in this Adventure in Learning, young man.",
       "Gold Phi Beta Kappa key glinting on Schuler's gray wool vest beside Freddie's admission dossier."),
    _s(51, "Act II-B", "pp. 53-54", "Sept 1981", "INT. ADMINISTRATION BUILDING - RECEPTION AREA - CONTINUOUS",
       "The VV Indoctrination Pamphlet", "valverde_admin_schuler", ("freddie_qiana",),
       "In the sunlit reception lobby, a brisk thirtyish secretary hands Freddie a thick stamped orientation packet.",
       "Hearing 'VV indoctrination pamphlet,' Freddie freezes with scarlet ears until she clarifies VV means Valverde and points him down Campus Center Drive.",
       "ensemble", SpeechMode.ONSCREEN_LIP_SYNC, "VV. Valverde. Shorter to say -- VV. Get it?",
       "Thick manila orientation packet clutched in Freddie's hand as crimson embarrassment flushes his collar."),
    _s(52, "Act II-B", "pp. 54-56", "Sept 1981", "INT. HARBOUR HOUSE - FOYER / SITTING ROOM - DAY",
       "Mistaken for the Houseboy", "harbour_house_common", ("freddie_qiana", "lester", "hargrove", "lenny_scruffy"),
       "Freddie lugs two Sears Hardshell suitcases into the cedar-and-glass lodge foyer while sandal-clad Lenny peeks over a magazine by the stone fireplace.",
       "Tapped from behind, Freddie whips around with cocked fist; blond Lester directs him to the servants' quarters until Mrs. Hargrove introduces him, and Lenny snickers aloud.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Not Alfredo. Freddie. Freddie Flores.",
       "Freddie extending a clean handshake to crimson-faced Lester beside two Sears Hardshell suitcases."),
    _s(53, "Act II-B", "pp. 56-60", "Sept 1981", "INT. HARBOUR HOUSE - ROOM 208 - CONTINUOUS",
       "Roddie's Gilded Half & Karate Kick", "harbour_house_208", ("freddie_qiana", "roddie", "hargrove", "lenny_scruffy"),
       "Hospital-bare left half contrasts with Roddie's alpaca fur coverlet, ceiling Trinitron, rosewood VCR wall unit, and Generalissimo portrait.",
       "Once Mrs. Hargrove leaves, Roddie sneers at Freddie as a peón; Freddie grabs his cardigan and gets dropped flat by a lightning karate shin-kick and palm-heel, before 6'4\" Lenny knocks.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "Freddie Flores. News travels fast when a man invades Palos Verdes in a radioactive banana.",
       "Solid-gold ingot watch and cashmere cuff adjusted smoothly by Roddie before Lenny fills the open doorframe."),
    _s(54, "Act II-B", "pp. 61-66", "Sept 1981", "INT. HARBOUR HOUSE - CORRIDOR / ROOM 204 - CONTINUOUS",
       "Bach, Modular Moog & Sticky Pepsi", "harbour_house_204", ("freddie_qiana", "lenny_scruffy"),
       "Behind tin Keep Out signs, laundry drifts surround an immaculate rosewood chess set under a Bach bust and a towering modular Moog synthesizer.",
       "Lenny pulls a warm foaming Pepsi from the laundry, reveals his mother's 51% Galactic Pictures trust, warns Freddie never to fight Roddie physically, and shakes Freddie's hand.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "Because the machine hasn't chewed you up yet, Freddie. You're still an actual human being.",
       "Sticky Pepsi-foamed handshake beside carved rosewood chess pieces and modular Moog patch cables."),
    _s(55, "Act II-B", "pp. 66-67", "Sept 1981", "INT. GALACTIC PICTURES / MELODY CORP. TOWER - SCREENING ROOM - LATE AFTERNOON",
       "Harry Rosenfeld & The Staggered Delaware Board", "century_city_galactic", ("harry",),
       "In a plush Century City screening room, Harry Rosenfeld in gray worsted and silk Charvet tie snaps off the projector and trims a director's reel.",
       "General Counsel Milton Kaufman briefs Harry on Lenny's diluted 38.4% block and fifth-term Senior Civics drop; Harry caps his gold fountain pen without flinching.",
       "harry", SpeechMode.ONSCREEN_LIP_SYNC, "Come March, if my son wants a lesson in how a publicly traded studio actually works, better he learns it across my boardroom table than from corporate raiders.",
       "Harry's gold fountain pen pausing half a beat above a synthesizer invoice before capping cleanly."),
    _s(56, "Act II-B", "pp. 67-69", "Sept 1981", "INT. HARBOUR HOUSE - GROUND-FLOOR PANTRY / KITCHEN - LATE NIGHT",
       "Midnight Water & Dong's Calculus Advice", "harbour_house_common", ("freddie_barrio", "dong"),
       "Moonlight slants across stainless commercial counters where 21-year-old Vietnamese student-worker Dong works differential equations under a gooseneck lamp.",
       "Barefoot Freddie pours tap water, shares a quiet laugh over Lester's ignorance, and raises his glass in salute as Dong taps his temple with a pencil.",
       "dong", SpeechMode.ONSCREEN_LIP_SYNC, "Take everything their library and labs have bolted to the floor, Freddie. Ignore the rest.",
       "White serving jacket hung neatly beside open vector-analysis pages and Freddie's raised water glass."),
    _s(57, "Act II-B", "p. 69", "Sept 1981", "INT. VALVERDE ACADEMY - MATH CLASSROOM - DAY",
       "Binomial Dust Storm", "valverde_classrooms", ("freddie_qiana",),
       "Chalk dust hangs across twenty feet of green slate while fourteen preppy students take rapid notes.",
       "In the back row, Freddie scrambles furiously in his notebook before a felt eraser sweeps a section of slate clean.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Valverde zeroes straight in on your weakest muscle -- in my case, two separate three-hour math courses a week.",
       "Chalk-dusted wooden eraser sweeping clean green slate while Freddie grips his pencil tight.",
       None, "Omits readable algebraic text generation on chalkboard."),
    _s(58, "Act II-B", "p. 69", "Sept 1981", "INT. VALVERDE ACADEMY - HUMANITIES SEMINAR ROOM - DAY",
       "The 1:58 Hegelian Clock-Killer", "valverde_classrooms", ("freddie_qiana", "lenny_scruffy"),
       "As the brass seminar clock clicks to 1:58, a tanned preppy senior in a navy blazer raises a solemn hand to stall weekend reading.",
       "Freddie looks across the oak table to Lenny slumped in the corner, who mouths a silent three-beat countdown right into the period bell.",
       "ensemble", SpeechMode.ONSCREEN_LIP_SYNC, "Dr. Hollis, wouldn't any synthesis of post-industrial agrarianism inherently negate its own Hegelian premise?",
       "Brass wall clock minute hand clicking onto two o'clock as the school bell clangs."),
    _s(59, "Act II-B", "p. 70", "Sept 1981", "EXT. VALVERDE ACADEMY - ARTS & THEATER BUILDING - DAY",
       "Approaching the Glass-and-Cedar Pavilion", "valverde_gates_quad", ("freddie_qiana",),
       "Afternoon coastal light gleams off the soaring glass-and-cedar modernist Arts pavilion.",
       "Clutching his portfolio pad and charcoal tin, Freddie hurries across the courtyard flagstones and pushes through the studio doors.",
       "freddie", SpeechMode.NONE, None,
       "Portfolio pad and metal vine-charcoal tin tucked securely under Freddie's arm."),
    _s(60, "Act II-B", "pp. 70-72", "Sept 1981", "INT. ARTS BUILDING - LIFE DRAWING STUDIO - CONTINUOUS",
       "North Light, Natalie's Chin-Click & Living Line", "valverde_life_studio", ("freddie_qiana", "schwartzberg", "natalie"),
       "Thirty-foot north glass floods twenty easels as gaunt Mr. Schwartzberg introduces life model Ms. Lester on the timber dais.",
       "When Freddie's jaw drops, Natalie Simpson at the neighboring easel clicks his mouth shut with two fingertips; absorbed in north light, Freddie sweeps bold anatomical strokes from shoulder to living fingers.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "Relax. You haven't lived till you've seen it in basic black.",
       "Bold unbroken vine-charcoal strokes connecting forearm radius into warm articulate fingers on toothy newsprint.",
       "Schwartzberg stops behind Freddie's shoulder and asks him to stay after class."),
    _s(61, "Act II-B", "pp. 72-74", "Sept 1981", "INT. LIFE DRAWING STUDIO - SCHWARTZBERG'S CORNER - MOMENTS LATER",
       "Giotto's Circle & Glorified Bookkeeper", "valverde_life_studio", ("freddie_qiana", "schwartzberg"),
       "Among canvases stacked three-deep, Schwartzberg scrapes a palette knife clean, his classroom stammer disappearing completely one-on-one.",
       "Hearing about Freddie's plastics-plant father and July loss, Schwartzberg tells him the story of Giotto's freehand circle and reacts in horror at Stanford Business.",
       "schwartzberg", SpeechMode.ONSCREEN_LIP_SYNC, "I don't need twenty portfolios to recognize a living line, Freddie. You have a shot at being something rare and permanent, Flores! Don't you dare throw it away!",
       "Paint-scarred steel palette knife resting beside linen oil tubes in cool north light."),
    _s(62, "Act II-B", "pp. 74-76", "Sept 1981", "EXT. VALVERDE QUAD / EUCALYPTUS COURTYARD - LATE AFTERNOON",
       "Hidden Oil-Pastel Portrait & Dance Invite", "valverde_gates_quad", ("freddie_qiana", "natalie"),
       "Under peeling silver eucalyptus trees, Natalie sits cross-legged on a limestone wall kneading charcoal off her fingertips with putty rubber.",
       "A Pacific gust lifts the back flap of Natalie's leather portfolio, revealing a blazing oil-pastel portrait of her eighty-year-old Black-and-Chinese great-aunt before she folds it shyly shut and invites Freddie to Friday's dance.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "Welcome Dance is Friday night over at Levinson Pavilion, by the way. Wear your loudest shirt, Flores. Let's give the boat-shoe brigade cardiac arrest.",
       "Unmounted black rag paper blazing with raw cadmium and burnt-sienna oil-pastel cheekbones."),
    _s(63, "Act II-B", "pp. 76-77", "Sept 1981", "INT. HARBOUR HOUSE - ROOM 208 - NIGHT",
       "Stereo Sabotage During Study Hours", "harbour_house_208", ("freddie_qiana", "roddie"),
       "Blue Trinitron VCR light flickers across Roddie's alpaca coverlet while loud stereo speakers rattle the dorm room.",
       "Hunched over his narrow desk, Freddie clamps both hands tightly over his ears above his open math textbook and glares over his shoulder.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Where I grew up, you don't rat -- not even on a pint-sized dictator.",
       "Freddie's palms pressed tight against both ears above geometric math diagrams."),
    _s(64, "Act II-B", "p. 77", "Sept 1981", "INT. HARBOUR HOUSE - ROOM 204 - LATER THAT NIGHT",
       "Lenny's Blindfolded Mnemonic Grid", "harbour_house_204", ("freddie_qiana", "lenny_scruffy"),
       "Exhausted Freddie slumps in Lenny's rickety chair beside the plaster Bach bust.",
       "Offering Freddie study floor space, Lenny shuts both eyes, plunges an arm deep into a waist-high drift of crumpled shirts, and hoists a Pepsi can in triumph.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "What appears to the untrained eye as squalor is an intricate mnemonic grid. Behold!",
       "Lenny's hand emerging blindfolded from laundry drifts holding an unopened Pepsi can.",
       None, "Replaces SMASH CUT TO with straight cut."),
    _s(65, "Act II-B", "pp. 77-78", "Sept 1981", "INT. HARBOUR HOUSE - ROOM 204 - NEXT DAY",
       "Spotless Carpet & Closet Avalanche", "harbour_house_204", ("freddie_qiana", "lenny_scruffy"),
       "Freddie freezes on the threshold with math textbooks: every inch of carpet is vacuumed bare with space cleared under the window for an easel.",
       "Lenny bows grandly and turns his walk-in closet knob, unleashing a crashing avalanche of LPs, hangers, and gym socks up to his shins.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "Would you believe I know the precise coordinates of every sock in this pile?",
       "Tangled coat hangers and vinyl LP sleeves spilled around Lenny's sandals on vacuumed carpet."),
    _s(66, "Act II-B", "pp. 78-81", "Sept 1981", "INT. HARBOUR HOUSE - ROOM 204 - LATE NIGHT (1:30 A.M.)",
       "Pyramid on Glass, 60Hz Breaker Pop & 68.9 Civics", "harbour_house_204", ("freddie_qiana", "lenny_scruffy"),
       "At 1:30 A.M., Lenny sketches a glowing yellow china-marker pyramid of dots and branching curves on the dark balcony glass so Freddie sees binomial symmetry visually.",
       "Lenny clamps a wired brass transducer to the cast-iron radiator pipe and flicks a 60Hz Moog spike that pops Room 208's stereo dark down the hall, then snaps shut his blue Galactic proxy binder.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "Sixty-eight-point-nine keeps me safely incarcerated in Room 204 while I assemble institutional proxy math for my twenty-first birthday.",
       "Brass transducer clamped to cast-iron baseboard pipe beside glowing green oscilloscope wave.",
       None, "Visualizes Pascal dot-pyramid without text and omits readable registrar slip text."),
    _s(67, "Act II-B", "pp. 81-82", "Oct 1981", "INT. VALVERDE ACADEMY - COMPARATIVE GOVERNMENT SEMINAR - DAY",
       "Where Did the Constitutional Lawyers Go?", "valverde_classrooms", ("freddie_qiana", "roddie", "natalie"),
       "Military-straight in navy VV blazer at the Central America wall map, Roddie praises his father's executive rule while Dr. Hollis nods.",
       "Trading a look with Natalie by the window, Freddie raises his pencil and asks whether constitutional lawyers stood against courtyard walls or mowed California lawns.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Did they count those guys in your twelve percent literacy jump, or did they stop needing books?",
       "Roddie's thumb pressing bone-white against his solid-gold ingot watchband while maintaining a smooth mask."),
    _s(68, "Act II-B", "p. 82", "Oct 1981", "INT. HUMANITIES BUILDING - CORRIDOR - CONTINUOUS",
       "Novelty Pets Amuse People Three Weeks", "valverde_classrooms", ("freddie_qiana", "roddie"),
       "Students spill past a marble corridor bust toward the sunlit quad.",
       "Roddie steps cleanly into Freddie's path, delivers a hushed warning about Ms. Simpson, and strolls off toward the dining hall.",
       "roddie", SpeechMode.ONSCREEN_LIP_SYNC, "At Valverde, novelty pets amuse people for approximately three weeks -- right up until they track mud on the rug.",
       "Freddie gripping his canvas bookbag strap beside the white marble bust as Roddie exits."),
    _s(69, "Act II-B", "pp. 83-84", "Oct 1981", "INT. BENJAMIN LEVINSON THEATER PAVILION - NIGHT (WELCOME DANCE)",
       "First Dance to an Artist", "levinson_pavilion", ("freddie_qiana", "natalie", "roddie", "lester", "schuler", "schwartzberg"),
       "Japanese lanterns glow over two hundred students in blazers and cocktail dresses while Freddie stands near the punchbowl in sunset-gold Qiana.",
       "Entering in a sleeveless black silk dress, Natalie walks straight past bowing Roddie across fifty feet of parquet to pull Freddie onto the dance floor.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "Save my chair, Roddie. I promised the first dance to an artist.",
       "Natalie's thin gold wrist bangle catching warm lantern light as Freddie relaxes into the horn beat."),
    _s(70, "Act II-B", "p. 84", "Oct 1981", "EXT. LEVINSON PAVILION - OCEAN TERRACE - LATER THAT NIGHT",
       "Easter-Island Schuler & Honest Grief", "levinson_pavilion", ("freddie_qiana", "natalie"),
       "Cool salt mist rises from Palos Verdes surf below the stone ocean balustrade.",
       "Freddie finishes a ten-second ballpoint caricature of Dean Schuler as an Easter Island stone head on a dance card; Natalie laughs, then brushes Freddie's hand as they talk honestly about July.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Honestly? Half the day I forget, and then I feel rotten for forgetting. Rest of the time... drawing helps. Talking to you helps a lot.",
       "Folded dance card showing a crisp ballpoint Easter Island head caricature wearing a tiny vest key."),
    _s(71, "Act II-B", "pp. 84-86", "Oct 1981", "INT. HARBOUR HOUSE - DINING ROOM - NIGHT",
       "Peter Carl Fabergé & Soap and Hot Water", "harbour_house_common", ("freddie_qiana", "roddie", "hargrove", "lester", "dong"),
       "Candlelight glints off crystal goblets and sterling flatware as Dong ladles consommé and Roddie boasts of Imperial Fabergé Easter eggs.",
       "Without looking up from buttering his roll, Freddie corrects Roddie on Fabergé's objets d'art to Mrs. Hargrove's delight, then twists the knife about soap and hot water.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Calling Fabergé a jeweler is like calling Benvenuto Cellini a silversmith.",
       "Freddie taking a polite sip from his crystal water goblet while Lester chokes into his linen napkin."),
    _s(72, "Act II-B", "pp. 86-87", "Oct 1981", "INT. HARBOUR HOUSE - ROOM 208 - LATE NIGHT",
       "I Never Forget an Insult", "harbour_house_208", ("freddie_barrio", "roddie"),
       "Blue television light flickers across darkened Room 208 as Freddie slides under his sheets and clicks off his reading lamp.",
       "Without looking away from the screen, Roddie issues a razor-quiet warning; Freddie props up on one elbow and rolls over to sleep.",
       "roddie", SpeechMode.ONSCREEN_LIP_SYNC, "Now that you fancy yourself a dinner-table wit, Flores, remember one rule: I never forget an insult.",
       "Reading lamp toggle clicking dark beside Freddie's pillow while blue TV glare edges Roddie's profile."),
    _s(73, "Act II-B", "p. 87", "Oct 1981", "EXT. RODEO DRIVE - BEVERLY HILLS - DAY",
       "Corvette Among the Rolls-Royces", "beverly_hills_rodeo", ("freddie_qiana", "lenny_scruffy"),
       "Palm trees tower over Rolls-Royces and price-tag-free Rodeo Drive boutiques.",
       "Freddie noses the canary-yellow Corvette into a metered space and climbs out behind sandal-clad Lenny.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Then Lenny marched me into Beverly Hills -- where getting change for a dollar costs five bucks.",
       "Worn tire-tread sandals stepping onto manicured Rodeo Drive sidewalk beside a chrome Rolls-Royce bumper."),
    _s(74, "Act II-B", "p. 87", "Oct 1981", "INT. SIGNOR GUIDO'S SALON - BEVERLY HILLS - DAY",
       "Shearing the Santa Amelia D.A.", "beverly_hills_rodeo", ("freddie_westside",),
       "Italian stylists surround Freddie's salon chair with flashing scissors, blow-dryers, and misting cologne atomizers.",
       "Dark locks of Freddie's Santa Amelia D.A. drop onto white marble tile as he squints like a cornered middleweight.",
       "freddie", SpeechMode.NONE, None,
       "Snipped dark hair locks resting on white marble tile beside gleaming barber shears."),
    _s(75, "Act II-B", "pp. 87-88", "Oct 1981", "INT. LORENZO'S CLOTHIERS - RODEO DRIVE - DAY",
       "Three-Way Mirror Stranger", "beverly_hills_rodeo", ("freddie_westside", "lenny_scruffy"),
       "Liveried salesmen bow to Lenny's unwashed sandals as he unfurls a two-foot accordion of gold and platinum cards.",
       "Before a gilded three-way mirror in dove-gray suede, white turtleneck, charcoal wool slacks, and Gucci loafers, Freddie touches his own lapel staring at the feathered-haired Westside stranger.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Looks like somebody I bumped into once in an elevator. That's about all.",
       "Three simultaneous mirror reflections of Freddie's hand touching his dove-gray Italian suede lapel."),
    _s(76, "Act II-B", "pp. 88-91", "Oct 1981", "INT. LE BISTRO - BEVERLY HILLS - DAY",
       "Why Lenny Never Wears a Necktie", "beverly_hills_rodeo", ("freddie_westside", "lenny_scruffy"),
       "In a dim crystal-lit corner booth near the kitchen doors, Lenny eats spinach quiche across from newly tailored Freddie.",
       "Asked why he dresses Army-Navy and owns no car, Lenny drops his comedy, explains his mother's Seconal death and Harry's Charvet ties, and grips his water goblet until the surface shivers.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "At her funeral I looked across the grave at Harry -- a man who probably showers in a silk Charvet tie -- and something snapped inside me.",
       "Lenny's long pianist fingers tightening around a crystal water goblet until concentric tremors cross the water."),
    _s(77, "Act II-B", "pp. 91-92", "1976 (Flashback)", "INT. ROSENFELD BEL-AIR ESTATE - CONSERVATORY & TERRACE - NIGHT (1976)",
       "Bach Duet Above the Cabana Party", "bel_air_rosenfeld", ("lenny_teen", "harry"),
       "Behind soundproofed Bel-Air conservatory glass above sixty Hollywood guests on the torch-lit pool terrace, fragile Rachel Rosenfeld and clean-shaven 15-year-old Lenny play a Bach duet.",
       "Glancing down at Harry resting a palm on a young blonde actress's waist by the cabana, Rachel misses a chord and stops dead beside an amber Seconal vial.",
       "ensemble", SpeechMode.ONSCREEN_LIP_SYNC, "Play it for me, darling. My head's swimming tonight.",
       "Rachel's trembling hand smoothing young Lenny's Savile Row silk tie beside the Steinway fallboard."),
    _s(78, "Act II-B", "pp. 92-93", "Spring 1977 (Flashback)", "INT. ROSENFELD BEL-AIR STUDY / FOYER - NIGHT (SPRING 1977)",
       "Dismissed Score & 4:00 A.M. Paramedic Strobes", "bel_air_rosenfeld", ("lenny_teen", "harry"),
       "In his rain-streaked study, phone-busy Harry barely glances at young Lenny's synthesizer notebook; later at 4:00 A.M., silent red-and-amber strobes pulse across the wet travertine foyer.",
       "Sixteen-year-old Lenny stands frozen on the bottom stair as attendants wheel a sheet-covered gurney past the silent Steinway while tie-knotted Harry manages press spin by the door.",
       "harry", SpeechMode.ONSCREEN_LIP_SYNC, "Terrific, kiddo, real neat handwriting. Close the door tight on your way out, Tokyo's coming on line two.",
       "Graph-paper synthesizer notebook clutched tight against young Lenny's ribs under silent red-and-amber foyer strobes.",
       None, "Replaces SMASH CUT TO with clean two-cut progression."),
    _s(79, "Act II-B", "pp. 93-94", "Spring 1977 (Flashback)", "INT. ROSENFELD BEL-AIR DINING ROOM & GARAGE - NIGHT (1977)",
       "Ripped Silk Tie & Silver Jaguar V12", "bel_air_rosenfeld", ("lenny_teen", "harry"),
       "Hearing laughter around his mother's dining table fourteen nights after her funeral, sixteen-year-old Lenny backs silently into the six-car garage.",
       "Ragged-breathing Lenny rips off his Savile Row silk tie, flings it onto concrete, swallows capsules with scotch inside Harry's new silver Jaguar XJS V12, and slams reverse through the mahogany door.",
       "harry", SpeechMode.ONSCREEN_LIP_SYNC, "Lenny! Come say hello to Lew -- domestic gross just cleared forty million in three weeks!",
       "Discarded Savile Row silk tie lying on garage concrete as red Jaguar reverse lights flare."),
    _s(80, "Act II-B", "p. 94", "Spring 1977 (Flashback)", "INT. / EXT. HARRY'S SILVER JAGUAR - SAN DIEGO FREEWAY - NIGHT (1977)",
       "Sodium Glare & Station Wagon Brake Lights", "bel_air_rosenfeld", ("lenny_teen",),
       "Overhead amber sodium freeway lamps smear across the Jaguar windshield as green dashboard needles climb toward ninety-eight.",
       "Ahead in the center lane, red brake lights flare enormous on a wood-paneled family station wagon; Lenny's polished loafer slams the brake pedal to the floorboard.",
       "lenny", SpeechMode.NONE, None,
       "Polished leather loafer stomping the brake pedal hard as red tail-lamp glare floods the windshield.",
       None, "Replaces CUT TO BLACK with clean hard cut."),
    _s(81, "Act II-B", "pp. 94-95", "Spring 1977 (Flashback)", "INT. WESTWOOD PRIVATE PSYCHIATRIC & DETOX CLINIC - DAY (AFTERMATH)",
       "Unseen Forehead Against the Doorjamb", "bel_air_rosenfeld", ("lenny_teen", "harry"),
       "Inside a harsh fluorescent room, sixteen-year-old Lenny shivers in pale scrubs facing cinderblock while Harry stands unseen outside the narrow wired-glass window.",
       "Harry lowers his forehead against his knuckles on the steel doorjamb for two silent beats, then straightens his Charvet tie, signs the ninety-day commitment order, and walks to the elevator.",
       "harry", SpeechMode.NONE, None,
       "Harry's gold fountain pen signing the three-page commitment clipboard before handing it briskly to the psychiatrist."),
    _s(82, "Act II-B", "p. 95", "Oct 1981", "INT. LE BISTRO - BEVERLY HILLS - DAY (PRESENT)",
       "Kept Both Vows", "beverly_hills_rodeo", ("freddie_westside", "lenny_scruffy"),
       "A French waiter sets a café filtre saucer onto the white linen beside Lenny's untouched cup.",
       "Keeping his eyes flat on the tablecloth, Lenny finishes his confession and signals quietly for the check.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "Once Harry's doctors finished detoxifying me behind locked doors, I swore I'd never touch a steering wheel or dope or liquor again. Kept both vows.",
       "Untouched porcelain coffee cup resting beside Lenny's still hand on crisp white linen."),
    _s(83, "Act II-B", "p. 95", "Oct 1981", "EXT. PACIFIC COAST HIGHWAY / INT. FREDDIE'S CORVETTE - LATE AFTERNOON",
       "Station Wagon Grab-Bar & Gull-Wing Bike", "coastal_lacma_bluffs", ("freddie_westside", "lenny_scruffy"),
       "Surf crashes below sunlit PCH cliffs as a wood-paneled station wagon cruises past the Corvette.",
       "Seeing Lenny's right hand tighten white-knuckled on the padded grab-bar, Freddie eases five miles off the throttle and spots a twelve-year-old boy coasting no-handed on a chrome Stingray bike.",
       "freddie", SpeechMode.NONE, None,
       "Side-view mirror framing a coasting kid throwing both skinny arms wide into the coastal wind."),
    _s(84, "Act II-B", "p. 96", "1976 (Flashback)", "EXT. SANTA AMELIA ALLEY / GARAGE ROOF - DAY (1976)",
       "Billy Ramos on the Garage Roof", "santa_amelia_downtown", ("freddie_child",),
       "In blazing inland alley glare, twelve-year-old Freddie drops his bicycle in gravel staring up at a peaked single-car garage roof.",
       "Up on the shingles, twelve-year-old Billy Ramos spreads both skinny arms toward the telephone wires with a wide-eyed grin while a distant siren rises.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "When I was twelve, my best pal Billy Ramos dropped a hit of Fourth Street windowpane acid and climbed his folks' garage convinced he could fly.",
       "Dropped kid's bicycle wheel spinning to a stop in sunlit alley gravel.",
       None, "Replaces CUT TO BLACK with solemn coastal sound bridge."),
    _s(85, "Act II-B", "p. 96", "Oct 1981", "INT. FREDDIE'S CORVETTE - PACIFIC COAST HIGHWAY - LATE AFTERNOON",
       "Kept Me Off It for Good", "coastal_lacma_bluffs", ("freddie_westside", "lenny_scruffy"),
       "Sea wind rushes through the open T-tops as the Palos Verdes eucalyptus headlands rise ahead.",
       "Lenny asks without turning his head if Freddie ever touched drugs; Freddie answers plainly, and Lenny gives one quiet nod of brotherhood.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Billy Ramos didn't make it to the emergency room when we were twelve. Kept me off it for good.",
       "Freddie's steady hand on the Corvette steering wheel climbing into dappled eucalyptus shade."),
    _s(86, "Act II-B", "pp. 96-97", "Oct 1981", "INT. LOS ANGELES COUNTY MUSEUM OF ART (LACMA) - GALLERY - DAY (OCTOBER)",
       "Tuna-Melt Joke & Diego Rivera's Quarrymen", "coastal_lacma_bluffs", ("freddie_westside", "natalie"),
       "Strolling cool travertine Wilshire galleries, Natalie whispers a deadpan curator joke beside a white-on-white canvas that makes Freddie snort aloud.",
       "Tugging Freddie into the Latin American room, both stop cold in silent awe before a monumental Diego Rivera canvas of Mexican quarrymen straining gnarly hands against rope.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "Notice how the artist ran clean out of titanium white right before lunch, symbolizing man's existential hunger for a tuna melt.",
       "Natalie watching Freddie's absorbed profile reflected faintly beside Rivera's painted sculptural hands."),
    _s(87, "Act II-B", "pp. 97-98", "Oct 1981", "EXT. PALISADES PARK BLUFFS - SANTA MONICA - SUNSET",
       "Olvera Street Churros & First Sunset Kiss", "coastal_lacma_bluffs", ("freddie_westside", "natalie"),
       "Sitting side by side atop the warm yellow Corvette hood above golden Pacific surf, Freddie and Natalie share a white paper bag of churros.",
       "Freddie tells her about tearing his hands drawing; Natalie slides her brown fingers between his, confesses her forty hidden oil pastels, and they kiss in amber sunset light.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "Don't apologize to me for loving your people, Freddie Flores. Ever. Around you is the only hour all week I don't feel like I'm studying for somebody else's bar exam.",
       "Interlaced brown fingers resting on the warm yellow fiberglass hood beside the paper churro bag.",
       None, "Sanitizes 'gently, unhurriedly' into natural warm real-time kiss."),
    _s(88, "Act II-B", "pp. 98-99", "Nov 1981", "EXT. SIMPSON RESIDENCE - VIEW PARK HILLS, LOS ANGELES - SUNDAY AFTERNOON",
       "Champagne Splits & Cymbidium Orchids", "simpson_view_park", ("freddie_westside", "natalie", "simpson_parents"),
       "Outside a sweeping Paul R. Williams mid-century residence in View Park, a flustered catering captain thrusts chilled champagne splits at blazer-clad Freddie.",
       "Natalie hurries down the terrace steps introducing Freddie as her guest to silver-mustached bank president Arthur Simpson and poised municipal-bond partner Eleanor Chen-Simpson.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "Mr. Miller, this is Freddie Flores. My guest from Valverde.",
       "Freddie extending a florist's box of white Cymbidium orchids respectfully to Eleanor on the upper loggia."),
    _s(89, "Act II-B", "pp. 99-100", "Nov 1981", "EXT. SIMPSON GARDEN PATIO - LATER THAT AFTERNOON",
       "How Bohemian!", "simpson_view_park", ("freddie_westside", "natalie"),
       "Sixty distinguished Black judges, surgeons, and councilmen converse over string-quartet jazz across the View Park patio.",
       "Beaming matron Mrs. Vance mentions Marcus Vance making Harvard Law Review and assumes Freddie is an Eastside bank teller intern until Natalie stiffens and corrects her.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "Freddie's in the top ten of our senior class at Valverde, Aunt Evelyn. He paints with Herman Schwartzberg.",
       "Mrs. Vance's polite glassy blink over her crystal punch cup beside stiff-spined Natalie."),
    _s(90, "Act II-B", "pp. 100-101", "Nov 1981", "INT. SIMPSON RESIDENCE - DINING ROOM - EVENING",
       "Hold the Wall vs. Painting Inside the Fort", "simpson_view_park", ("freddie_westside", "natalie", "simpson_parents"),
       "Under heirloom oil portraits by candlelight, Arthur carves roast beef while Eleanor lays a velvet-steel hand over silent Natalie's wrist.",
       "When Eleanor insists fourth-generation Simpsons marry in, pass the bar, and hold the wall, Freddie answers courteously without bowing his head, earning Arthur's grudging respect.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "I respect holding a wall. Only I figure if nobody inside the fort ever paints what people actually look like, pretty soon all you've got left is bricks.",
       "Natalie's eyes fixed silently on her folded linen napkin beside silver flatware."),
    _s(91, "Act II-B", "p. 102", "Nov 1981", "INT. FREDDIE'S CORVETTE (PARKED OUTSIDE BRICE HOUSE) - NIGHT",
       "Nobody Breathing Down Your Neck", "valverde_gates_quad", ("freddie_westside", "natalie"),
       "Light rain patters on the Corvette T-tops under dark eucalyptus trees outside Brice House.",
       "Pressed on why she stayed silent about law school, Natalie blurts out that Freddie has 'nobody breathing down your neck anymore,' freezes in horror, and Freddie unlocks her door latch.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Yeah, I know what you meant. Getting late, Nat. See you in life class.",
       "Freddie's hand flicking the chrome passenger door lock up with controlled calm."),
    _s(92, "Act II-B", "pp. 102-103", "Nov 1981", "INT. ARTS BUILDING - CORRIDOR / NORTH-LIGHT STUDIO - LATE AFTERNOON",
       "Dropped Hand Behind Studio Glass", "valverde_life_studio", ("freddie_westside", "natalie", "schuler"),
       "November rain sheets down thirty-foot north glass as Natalie brings a cup of hot chocolate and kisses Freddie's charcoal-smudged knuckles.",
       "Hearing heels in the glazed corridor as Dean Schuler escorts two Black alumnae trustees past the window, Natalie reflexively drops Freddie's hand like hot iron and steps sideways.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "I missed you all week, Flores. It scared me how much.",
       "Freddie looking down at his empty charcoal-stained right hand after Schuler waves blandly past the glass."),
    _s(93, "Act II-B", "p. 103", "Nov 1981", "INT. VALVERDE LITTLE THEATER - NIGHT (LATE NOVEMBER)",
       "Alexander Calder's Fragile Equilibrium", "valverde_classrooms", ("freddie_westside", "natalie"),
       "In the darkened half-empty campus theater, a 16mm art film projects delicately balanced red-and-black sheet-metal mobiles turning in air.",
       "Freddie in his suede jacket and Natalie sit with shoulders almost brushing, watching the silent suspended balance overhead.",
       "freddie", SpeechMode.NONE, None,
       "Flickering 16mm red-and-black mobile reflection glinting in Freddie and Natalie's quiet eyes."),
    _s(94, "Act II-B", "pp. 103-106", "Nov 1981", "EXT. VALVERDE CAMPUS - WALKWAY TO BRICE HOUSE - LATER THAT NIGHT",
       "Streetlamp Confrontation & Sprint Into Mist", "valverde_gates_quad", ("freddie_westside", "natalie"),
       "Under a misty cast-iron streetlamp two yards before Brice House, Freddie stops and confronts Natalie over her invisible tripwire.",
       "After a fierce tearful kiss, Natalie lays a sad palm on his cheek explaining her four-generation family contract and race; stone-still Freddie spins on his heel and sprints into the mist.",
       "natalie", SpeechMode.ONSCREEN_LIP_SYNC, "It isn't money. It's race. You're kind, you're gifted, you're wonderful -- darling, you just aren't Black.",
       "Natalie's tear-wet palm resting against Freddie's stone-still cheek under the amber streetlamp cone."),

    # ACT III — THE FRAME-UP, HIGH SIERRAS, CAPTAIN'S CHAIR & NEW YORK (SCENES 96–135, PP. 106–150)
    _s(95, "Act III", "pp. 106-107", "Nov 1981", "INT. HARBOUR HOUSE - ROOM 208 - NIGHT",
       "Roddie's Diplomatic Pouch", "harbour_house_208", ("freddie_westside", "roddie"),
       "Raw-eyed Freddie bursts into Room 208 to find Roddie speaking quiet Spanish on the phone beside an open leather Hartmann suitcase.",
       "Clocking Freddie's heartbreak with cold satisfaction, Roddie zips a black diplomatic-seal pouch into his bag while Freddie slams his fist into his own closet door.",
       "roddie", SpeechMode.ONSCREEN_LIP_SYNC, "Trouble in paradise, Flores? Do try not to weep on the rug while I'm in San Martín -- the housemaids charge extra.",
       "Black leather diplomatic-seal pouch zipping into the bottom of Roddie's Hartmann suitcase."),
    _s(96, "Act III", "p. 107", "Nov 1981", "EXT. VALVERDE ACADEMY - ARTS CORRIDOR & MAIN GATES - DAY",
       "Strangers in the Hall & Thanksgiving Exodus", "valverde_gates_quad", ("freddie_westside", "natalie", "roddie"),
       "Freddie and Natalie pass within three feet going opposite directions in the pre-holiday corridor without speaking.",
       "Outside the main gates, suitcases load into the black San Martín Cadillac limousine as Roddie departs and campus walkways empty completely.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Two days of walking past Natalie like strangers in a bus depot, and then Thanksgiving emptied Valverde out like a neutron bomb.",
       "Black Cadillac limousine gliding away past deserted stone gateposts."),
    _s(97, "Act III", "pp. 107-108", "Nov 1981", "INT. HARBOUR HOUSE - ROOM 208 / CORRIDOR - DAY",
       "Daydream Castle & Eerie Floorboard Wail", "harbour_house_208", ("freddie_westside",),
       "Alone in quiet Room 208, Freddie sketches a soaring organic complex of curved stone towers and arched plazas on Bristol board.",
       "When an eerie electronic wail vibrates through the floorboards, Freddie steps into the deserted corridor, listens at Room 204, and eases the door open.",
       "freddie", SpeechMode.NONE, None,
       "Bristol-board drawing of parabolic bone-like stone towers and plazas clipped to Freddie's board."),
    _s(98, "Act III", "pp. 108-111", "Nov 1981", "INT. HARBOUR HOUSE - ROOM 204 - CONTINUOUS",
       "Antoni Gaudí, Toccata in D Minor & Turkey Tacos", "harbour_house_204", ("freddie_westside", "lenny_scruffy"),
       "Wearing studio headphones at his Moog keyboards, Lenny spots Freddie's castle sketch, dives into his closet, and thrusts an Antoni Gaudí Barcelona monograph into Freddie's hands.",
       "Connecting Gaudí's curves to Freddie's childhood memory of Watts Towers, Lenny steps into jockey shorts, blasts Bach's Toccata and Fugue at pipe-organ volume, and dances singing 'Turkey tacos!'",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "Childhood imprints outlast granite, Freddie. Oh, Turkey Ta-co, ta-co, ta-co!",
       "Oversized monograph photograph of Antoni Gaudí's undulating stone facades held beside Freddie's Bristol sketch."),
    _s(99, "Act III", "p. 112", "Nov 1981", "INT. PALACIO NACIONAL - SAN MARTÍN - GENERALISSIMO'S STUDY - NIGHT",
       "Provisional Ninth & The Courier Key", "palacio_san_martin", ("castillo", "roddie"),
       "Beneath mahogany study fans two thousand miles south, Generalissimo Castillo reviews a telexed Valverde report showing Roddie ninth behind #7 Alfredo Flores.",
       "Cut off with a raised finger and ordered to clear obstacles discreetly without fingerprints, humiliated Roddie steps onto the balcony fingering his diplomatic-valise brass key.",
       "castillo", SpeechMode.ONSCREEN_LIP_SYNC, "I expect obstacles in your house cleared -- discreetly, permanently, without your fingerprints anywhere near the broom.",
       "Roddie's fingers turning the small brass key to his diplomatic-exempt courier valise above dark palace gardens."),
    _s(100, "Act III", "pp. 112-114", "Nov 1981", "EXT. MAPLE STREET / FLORES PORCH - NIGHT (9:30 P.M.)",
       "Señor Gipi on the Front Porch", "fh_living_porch_drive", ("freddie_westside", "lenny_scruffy", "consuelo"),
       "The yellow Corvette purrs to the dark Maple Street curb; Freddie rings his own front bell so he won't frighten Mrs. Fernandez.",
       "Opening the brass chain in bathrobe and hairnet, tiny Mrs. Fernandez gasps mistaking Westside-tailored Freddie for an Anglo and 6'4\" Lenny for 'un gípi' before ushering them inside.",
       "consuelo", SpeechMode.ONSCREEN_LIP_SYNC, "¡Freddie! Forgive me, mijo, you look just like an Anglo -- ¡Ay, Dios mío! ¡Es un gípi!",
       "Six-foot-four Lenny sweeping a courtly bow under the yellow porch bulb before tiny Mrs. Fernandez."),
    _s(101, "Act III", "pp. 114-117", "Nov 1981", "INT. FLORES HOUSE - KITCHEN - MOMENTS LATER",
       "The Empty Captain's Chair & Beverly Hilton Call", "fh_kitchen", ("freddie_westside", "lenny_scruffy", "consuelo"),
       "Lenny charms Mrs. Fernandez in fluent Castilian Spanish as she sets steaming turkey plates on the oak table, standing back deferentially from her nineteen-year-old landlord.",
       "Mrs. Fernandez whispers in Spanish for Freddie to sit in Jose's Captain's Chair; seeing Freddie freeze stricken at the empty armed chair, Lenny dials the Beverly Hilton to rescue him.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Died. You can say the word out loud, Lenny. Half of me keeps waiting to hear Dad's Olds pull in the drive.",
       "Jose's empty curved-arm wooden Captain's Chair standing untouched under the humming kitchen light."),
    _s(102, "Act III", "pp. 117-118", "Nov 1981", "EXT. / INT. BEVERLY HILTON - POOLSIDE VIP BUNGALOW - NIGHT",
       "Diving-Board Toast Above the Pool", "beverly_hills_rodeo", ("freddie_westside", "lenny_scruffy"),
       "While twenty studio kids raid room service to a New Wave band behind glass doors, Freddie and Lenny sit cross-legged in hotel bathrobes at the tip of the diving board.",
       "Three feet above shimmering turquoise water, the two friends pass a basket of French fries and clink cans of ginger ale and Pepsi.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "To absent fathers -- and turkey tacos!",
       "Ginger ale can clinking crisply against a Pepsi can above lit turquoise pool ripples."),
    _s(103, "Act III", "pp. 118-119", "Nov 1981", "INT. VALVERDE ACADEMY - ADMINISTRATION CORRIDOR - DAY",
       "Midterm Standings: Number Seven", "valverde_admin_schuler", ("freddie_westside", "lester", "roddie"),
       "Students in navy blazers crowd around the glass midterm standings case in the Administration corridor.",
       "Freddie traces line seven confirming his 93.4 average above #8 Lester and #9 Roddie; Lester shakes Freddie's hand warmly while Roddie watches with Mr. Cassidy and Campus Security.",
       "lester", SpeechMode.ONSCREEN_LIP_SYNC, "Well, I'll be dipped. Reckon you didn't need that back service drive after all, Flores. Nice going.",
       "Lester shaking Freddie's hand beside the glass display case while Roddie watches unblinking down the hall.",
       None, "Omits readable small-print roster text generation."),
    _s(104, "Act III", "pp. 119-121", "Nov 1981", "INT. HARBOUR HOUSE - UPSTAIRS CORRIDOR / ROOM 208 - CONTINUOUS",
       "Twelve Planted Ziploc Bags & Unbowed Walkout", "harbour_house_208", ("freddie_westside", "roddie", "schuler", "hargrove"),
       "Inside Room 208, Schuler, Cassidy, pale Mrs. Hargrove, Security, and serene Roddie stand around Freddie's flipped mattress exposing twelve planted bags while Roddie's VCR shelf sits wiped clean.",
       "Refusing Schuler's offer to beg 'mitigation,' Freddie stands upright with Wilfredo's iron dignity, locks eyes with Roddie, and walks straight out empty-handed.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "I don't smoke marijuana. Never have. You've got your minds made up. So do I. Goodbye.",
       "Wiped-clean rosewood shelf beneath Roddie's VCR contrasted with the black limousine waiting beyond the window."),
    _s(105, "Act III", "pp. 121-122", "Nov 1981", "INT. HARBOUR HOUSE - STAIRWAY / FOYER - CONTINUOUS",
       "Lenny's Clumsy Abrazo on the Stairs", "harbour_house_common", ("freddie_westside", "lenny_scruffy"),
       "Freddie descends the cedar stairs fast and steady as heavy sandals clatter down behind him.",
       "Skidding to a halt, Lenny reads Freddie's face, drops his argument, and wraps his long arms around Freddie in a fierce, clumsy hug.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "Adiós, amigo. This isn't finished. I won't let them railroad you.",
       "Six-foot-four Lenny embracing Freddie at the foot of the cedar Harbour House staircase."),
    _s(106, "Act III", "p. 122", "Nov 1981", "EXT. HARBOUR HOUSE PARKING LOT - CONTINUOUS",
       "Twin Black Ribbons Out the Gate", "valverde_gates_quad", ("freddie_westside",),
       "In bright coastal sun, Freddie slides empty-handed into the red leather bucket of the canary-yellow Corvette.",
       "Exhaling once, Freddie twists the key, roars the V8 to life, and rockets past the stone gatehouse leaving twin black rubber marks.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Everything upstairs was just stuff money bought. Money could buy more.",
       "Freddie's hands resting steady on the steering wheel before twisting the ignition key."),
    _s(107, "Act III", "pp. 122-123", "Nov 1981", "INT. FLORES HOUSE - GARAGE & FREDDIE'S BEDROOM - DAY",
       "Back Into Barrio Plaid & Yo Entiendo", "fh_freddie_bedroom", ("freddie_sierra", "consuelo"),
       "After shutting the wooden garage door over the Corvette, Freddie peels off his Rodeo Drive suede and straps Callen's scratched tenth-birthday stainless watch back onto his wrist.",
       "In plaid flannel, khakis, and sneakers, Freddie snags his allowance check and nearly collides with Mrs. Fernandez, hugging her tight when she asks zero prying questions.",
       "consuelo", SpeechMode.ONSCREEN_LIP_SYNC, "Yo entiendo, Freddie. I understand.",
       "Callen's small scratched stainless wristwatch buckling cleanly back onto Freddie's left wrist."),
    _s(108, "Act III", "p. 123", "Nov 1981", "EXT. FLORES HOUSE - DRIVEWAY - MOMENTS LATER",
       "Mrs. Fernandez in the Rearview Mirror", "fh_living_porch_drive", ("freddie_sierra", "consuelo"),
       "The canary-yellow Corvette backs down the Maple Street concrete apron into afternoon light.",
       "Glancing up into his rearview mirror, Freddie sees tiny Mrs. Fernandez standing beside her groceries touching her fingertips to the cheek he kissed.",
       "freddie", SpeechMode.NONE, None,
       "Interior rearview mirror framing tiny Mrs. Fernandez on the porch lifting fingertips to her cheek."),
    _s(109, "Act III", "pp. 123-124", "Nov 1981", "EXT. HIGHWAY 395 / MOJAVE HIGH DESERT - AFTERNOON",
       "North on 395 Toward the Granite Wall", "high_sierras_395", ("freddie_sierra",),
       "Endless blacktop arrows across Joshua trees and bleached alkali flats toward the jagged granite wall of the Eastern Sierra.",
       "Wind tears through the open T-tops as Freddie pilots the yellow Corvette north at eighty-five.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Two hours out of Orange County you hit desert; another ninety minutes and the High Sierras stand straight up out of the earth.",
       "Yellow Corvette silhouette slicing north toward snow-dusted Sierra granite peaks."),
    _s(110, "Act III", "p. 124", "Nov 1981", "EXT. MAMMOTH LAKES - MAIN STREET - DUSK",
       "Pulled Over at Twenty-Four MPH", "high_sierras_395", ("freddie_sierra",),
       "Red-and-blue roof cherries flare behind the Corvette cruising at twenty-four MPH down pine-lined Mammoth Lakes Main Street.",
       "A crew-cut town policeman sweeps his flashlight suspiciously over the red leather interior and Freddie's plaid flannel as Freddie silently hands over Grober's pink slip.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Is there one square mile on this planet where nobody grades my skin before I say hello?",
       "Flashlight beam glinting across license, registration, and pink slip in Freddie's calm hand."),
    _s(111, "Act III", "pp. 124-125", "Dec 1981", "EXT. / INT. BEAR LODGE - HIGH SIERRAS - DAWN TO NIGHT",
       "Cabin Four, Diner Meatloaf & Sierra Waterfall", "high_sierras_395", ("freddie_sierra",),
       "Breath smokes in thirty-degree pine air around glass-still Bear Lodge Lake as Freddie pays cash for Cabin Four.",
       "Zipped into a navy White Stag fleece-lined ski parka, Freddie eats diner meatloaf unbothered and crosses a frosted timber footbridge to watch a sheer half-mile waterfall.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "No phone calls, no messages. Don't care who asks.",
       "Brass Cabin Four key sliding across rustic timber counter beside frosted pine window."),
    _s(112, "Act III", "p. 125", "Dec 1981", "EXT. SIERRA GRANITE OVERLOOK - LATE AFTERNOON (DAY TEN)",
       "Ten Days of Silence Thawing", "high_sierras_395", ("freddie_sierra",),
       "High above the timberline lake, Freddie sits alone on a flat granite boulder at the lip of a vast alpine valley.",
       "Knees drawn up against his ski parka as mountain wind tugs his hair, Freddie's months-long numbness thaws into quiet, unguarded ache.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "First time since Flight 245 went down that I stopped running long enough to think straight. God, I wished my dad was sitting on that rock beside me.",
       "Freddie's wind-chapped hands clasped around his knees above the sheer granite valley."),
    _s(113, "Act III", "p. 125", "1974 (Memory)", "INT. FLORES HOUSE - KITCHEN - LATE NIGHT (MEMORY - 1974)",
       "Jose's Midnight Magnet on the Frigidaire", "fh_kitchen", ("jose", "freddie_child"),
       "Under a single yellow stove bulb in a sleeping house, ten-year-old barefoot Freddie pauses unseen in the dark hall doorway.",
       "Exhausted from the plastics plant beside his empty metal lunchpail, Jose smooths out a creased school drawing of Freddie's and fastens it under a magnet on the Frigidaire with a private half-smile.",
       "freddie", SpeechMode.NONE, None,
       "Jose's oil-creased thumb pressing a small magnet over Freddie's childhood drawing on white Frigidaire enamel."),
    _s(114, "Act III", "pp. 125-126", "Dec 1981", "EXT. SIERRA GRANITE OVERLOOK - LATE AFTERNOON (PRESENT)",
       "Carry That Forward Yourself", "high_sierras_395", ("freddie_sierra",),
       "Golden late-afternoon light crosses the vast Sierra granite valley.",
       "Freddie stands upright on the boulder, brushes granite dust crisply off his chinos, and hikes down the trail toward his car.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "When midnight hits and someday is gone, nobody's left to carry that forward except you.",
       "Scuffed canvas sneakers stepping firmly down frosted granite trail stones."),
    _s(115, "Act III", "pp. 126-128", "Dec 1981", "EXT. HIGHWAY 395 - SOUTH OF MAMMOTH - DAY",
       "Ten-Thousand-Dollar Christmas Reward", "high_sierras_395", ("freddie_sierra",),
       "Pulled onto the gravel shoulder south of Mammoth, Freddie plants his right hand on the steering-wheel rim as a burly CHP Patrolman approaches with unsnapped holster.",
       "Recognizing 'Alfredo Flores' from the teletype, the Patrolman leaves his holster and pleads to claim Callen's $10,000 kidnapping reward before Christmas.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Call it in however you want. Merry Christmas.",
       "Freddie's left hand pinching license and registration cleanly outside the open window."),
    _s(116, "Act III", "p. 128", "Dec 1981", "EXT. BISHOP GAS STATION - PAYPHONE BOOTH - DAY",
       "Call Off the FBI, Mr. Callen", "high_sierras_395", ("freddie_sierra",),
       "Semi-trailers roar past on Highway 395 outside a glass Bishop gas-station payphone booth.",
       "Holding the receiver two inches from his ear as Callen explodes on the line, Freddie tells him calmly he's heading home in due time and hangs up.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Call 'em off, Mr. Callen. Nobody kidnapped me. I needed ten days of quiet to think things out.",
       "Chrome payphone receiver clicking decisively onto its metal hook inside the glass booth."),
    _s(117, "Act III", "p. 128", "Dec 1981", "EXT. FLORES HOUSE - SANTA AMELIA - LATE AFTERNOON",
       "Lincoln Town Car & Silver Porsche Targa", "fh_living_porch_drive", ("freddie_sierra",),
       "Parked nose-to-tail in the Flores driveway sit Callen's black Lincoln Town Car and a sleek silver Porsche 911 Targa.",
       "Pulling the yellow Corvette to the Maple Street curb, Freddie eyes the silver Porsche curiously and walks up the front steps.",
       "freddie", SpeechMode.NONE, None,
       "Silver Porsche 911 Targa bumper parked behind Callen's black Lincoln in the Santa Amelia driveway."),
    _s(118, "Act III", "pp. 128-130", "Dec 1981", "INT. FLORES HOUSE - LIVING ROOM - MOMENTS LATER",
       "Natalie's Bearhug, Exoneration Letter & Press Strobe", "fh_living_porch_drive", ("freddie_sierra", "natalie", "lenny_scruffy", "callen"),
       "Callen sits stiffly in Jose's recliner and Lenny sprawls on the sofa as Natalie sprints from the kitchen into a rib-cracking welcome-home kiss.",
       "Callen hands over Schuler's embossed apology letter; a press strobe flashes through the front curtains, and Freddie decides to drop all lawsuits and payback.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "I'll call him first thing in the morning. No lawsuits, no payback. Not even against Roddie. None of it matters anymore.",
       "Embossed Valverde crest envelope unfolded in Freddie's hand as a camera flash brightens the sheer window curtain."),
    _s(119, "Act III", "pp. 130-131", "Dec 1981", "INT. FLORES HOUSE - LIVING ROOM - EVENING",
       "Oracle of Probate & Request for the Kitchen", "fh_living_porch_drive", ("freddie_sierra", "natalie", "lenny_scruffy", "callen"),
       "Center-rug in the living room, Lenny hooks his thumbs into imaginary vest pockets doing a dead-on gray-toothed impersonation of Dean Schuler while Freddie and Natalie laugh.",
       "Callen taps his gold signet ring against an end table and requests a private word with his ward in the kitchen.",
       "callen", SpeechMode.ONSCREEN_LIP_SYNC, "If you don't mind, Mr. Rosenfeld, I wish a private word with my ward.",
       "Callen's gold signet ring tapping once against the wooden living-room end table."),
    _s(120, "Act III", "pp. 131-136", "Dec 1981", "INT. FLORES HOUSE - KITCHEN - CONTINUOUS",
       "Claiming the Captain's Chair & The Me Inside of Me", "fh_kitchen", ("freddie_sierra", "callen"),
       "Under humming kitchen fluorescent light, Freddie pours Jose's Canadian Club into a small Kraft cheese glass for Callen and sits squarely in Jose's armed wooden Captain's Chair.",
       "Confronting Callen head-on, Freddie tells the story of the terrier-in-pajamas paperback poem 'The Me Inside of Me,' earning Callen's honest respect for Wilfredo's grandson before Callen charges out through alley flashbulbs.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "That's what I want. One place where people look at me and see the me inside of me. Not a label. Just Freddie Flores.",
       "Freddie's both forearms resting squarely along the worn curved wooden arms of Jose's Captain's Chair."),
    _s(121, "Act III", "p. 136", "Dec 1981", "INT. FLORES HOUSE - LIVING ROOM - MOMENTS LATER",
       "Who Were the Certain Other Sources?", "fh_living_porch_drive", ("freddie_sierra", "natalie", "lenny_scruffy"),
       "Headlights sweep away outside as Freddie walks back into the living room to Natalie and Lenny.",
       "Smiling at Mrs. Fernandez watching Happy Days down the hall, Freddie demands both friends spill how Schuler folded.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Okay, spill it -- both of you! Tonight Schuler's begging my pardon on embossed bond. Who were the 'certain other sources'?",
       "Natalie and Lenny trading a conspiratorial glance across the Flores living-room sofa."),
    _s(122, "Act III", "pp. 136-137", "Dec 1981 (Flashback)", "INT. VALVERDE ACADEMY - DEAN SCHULER'S OFFICE - DAY (DAYS EARLIER)",
       "Schwartzberg's Portfolio Slam & Lenny's Galactic Bluff", "valverde_admin_schuler", ("schwartzberg", "lenny_scruffy", "schuler"),
       "In his paint-crusted smock, unstammering Mr. Schwartzberg slams Freddie's charcoal anatomy portfolio flat onto Schuler's blotter.",
       "Later that afternoon in the 'hot seat' wearing dark sunglasses, Lenny gestures grandly toward the main gate while sweating Schuler dabs his upper lip with a handkerchief.",
       "schwartzberg", SpeechMode.ONSCREEN_LIP_SYNC, "Touch Flores's transcript, Allen, and you replace your Art Department before lunch!",
       "Freddie's charcoal anatomy portfolio lying open across Schuler's blotter beside Schuler's damp handkerchief.",
       None, "Replaces WHIP PAN with two locked-tripod cuts."),
    _s(123, "Act III", "pp. 137-138", "Dec 1981", "INT. FLORES HOUSE - LIVING ROOM - EVENING (PRESENT)",
       "Dirty Lie Backed by Studio Money", "fh_living_porch_drive", ("freddie_sierra", "natalie", "lenny_scruffy"),
       "Freddie's smile freezes when Lenny beams that he fabricated witnessing Roddie at the back gate using Galactic Pictures' clout.",
       "Seeing neither Lenny nor Natalie inhabits a world where that moral distinction registers, Freddie lets it go with a warm laugh and grabs his coat for Restaurant Row.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "Roddie nailed me with a dirty lie, and you bought me off with a bigger dirty lie backed by studio money.",
       "Freddie looking from Lenny's wounded pride to Natalie's earnest eyes before forcing an easy grin."),
    _s(124, "Act III", "p. 139", "Dec 1981", "INT. LA CIENEGA SUPPER CLUB & DISCOTHEQUE - NIGHT",
       "Slow Ballad Before Goodbye", "beverly_hills_rodeo", ("freddie_westside", "natalie", "lenny_scruffy"),
       "Colored lights wheel across a La Cienega dance floor while Lenny fires rapid philosophical lines by the punchbowl.",
       "Freddie holds Natalie close to a slow soul ballad, eyes open and quiet over her shoulder carrying what he must say.",
       "freddie", SpeechMode.NONE, None,
       "Freddie's quiet open eyes over Natalie's shoulder as warm amber supper-club lights reflect."),
    _s(125, "Act III", "pp. 139-141", "Dec 1981", "EXT. VALVERDE ACADEMY - BRICE HOUSE WALKWAY - LATE NIGHT",
       "Mrs. Fernandez Knows Where to Find Me", "valverde_gates_quad", ("freddie_westside", "natalie"),
       "Stopping dead at the bottom step of Brice House, unwilling to cross a Valverde threshold again, Freddie holds out his hand.",
       "Telling Natalie gently that hiding behind four generations of Simpsons would suffocate the person inside him, Freddie walks away into the mist while unseen Natalie presses trembling knuckles to her lips.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "I love you, Nat. If you ever decide your life belongs to you, Mrs. Fernandez knows where to find me. So long.",
       "Natalie's trembling knuckles pressed to her lips under the amber porch globe as distant taillights vanish.",
       None, "Replaces DISSOLVE TO with straight cut."),
    _s(126, "Act III", "pp. 141-142", "Spring 1982", "INT. GALACTIC PICTURES / MELODY CORP. BOARDROOM - CENTURY CITY - DAY",
       "Proxy Count 60.9% Against", "century_city_galactic", ("lenny_boardroom", "harry"),
       "At the foot of forty feet of walnut thirty stories above Century City, washed clean-shaven 21-year-old Lenny in bespoke suit and choking maroon tie moves to unseat Harry.",
       "Without raising his voice, Harry illuminates a +22.4% ROE slide and Milton Kaufman reads Fidelity, Putnam, and CalPERS voting 60.9% Against.",
       "harry", SpeechMode.ONSCREEN_LIP_SYNC, "Thank you for the arithmetic, Leonard. Milt -- read the certified Delaware proxy count.",
       "Lenny standing motionless behind three-inch shareholder schedules as directors snap briefcases shut."),
    _s(127, "Act III", "pp. 142-144", "Spring 1982", "INT. GALACTIC EXECUTIVE ELEVATOR LOBBY - MOMENTS LATER",
       "Draping the Maroon Silk Tie Over Harry's Wrist", "century_city_galactic", ("lenny_boardroom", "harry"),
       "Alone in the hushed travertine elevator lobby, Harry extends a brass keycard for Suite 1420 Associate Producer.",
       "Seeing his suited reflection in the bronze doors, Lenny laughs aloud, unknots his maroon silk tie, drapes it over Harry's outstretched wrist, and gives a cheerful two-finger salute as the elevator doors shut.",
       "lenny", SpeechMode.ONSCREEN_LIP_SYNC, "Six years I wasted failing Senior Civics just to turn into you across a walnut table. God, Freddie nailed me cold.",
       "Maroon silk necktie draped neatly across Harry's outstretched wrist beside the untouched brass keycard."),
    _s(128, "Act III", "p. 144", "May 1982", "INT. UCLA SCHOOL OF LAW - MOOT COURT AUDITORIUM - DAY (MAY 1982)",
       "Charcoal Custodian Hands on the Legal Pad", "simpson_view_park", ("natalie", "simpson_parents"),
       "Among two hundred pre-law seniors on tiered mahogany benches, Eleanor leans over proudly to glance at 18-year-old Natalie's yellow legal pad and freezes.",
       "Filling the entire page with zero words are bold charcoal strokes of a Latina custodian's gnarled hands wringing a mop outside the tall window -- and Natalie does not close the cover.",
       "natalie", SpeechMode.NONE, None,
       "Bold charcoal portrait of work-gnarled hands wringing a mop bucket across a lined yellow pad with zero words.",
       None, "Zero text on legal pad by screenplay design."),
    _s(129, "Act III", "pp. 144-146", "May 1982", "INT. SIMPSON RESIDENCE - VIEW PARK STUDY - NIGHT",
       "Eight Unmounted Portraits & Sarah Lawrence", "simpson_view_park", ("natalie", "simpson_parents"),
       "Propped out of hiding down the length of Arthur's leather study sofa stand eight luminous oil-pastel and charcoal portraits.",
       "Natalie stands rock-steady before furious Eleanor; Arthur touches the portrait of his late father on South Broadway, and Eleanor relents with a tearful hug -- plus one contract-law seminar.",
       "arthur", SpeechMode.ONSCREEN_LIP_SYNC, "Nobody draws a spine like that chasing a boy, Ellie. Be a hell of a note if we turned into the people telling our own kid to play scared.",
       "Oil-pastel portrait of Arthur's father before his 1947 South Broadway storefront propped center-sofa."),
    _s(130, "Act III", "pp. 146-147", "Aug 1982", "INT. ART STUDENTS LEAGUE OF NEW YORK - STUDIO - DAY",
       "Painting Jose's Hands on the Captain's Chair", "nyc_village_league", ("freddie_nyc",),
       "Soot-streaked Manhattan north-light skylights pour cool daylight onto forty crowded easels at the Art Students League.",
       "Eighteen-year-old Freddie in an oil-splattered chambray shirt and Callen's tenth-birthday watch builds rich umber and ochre oil strokes of Jose's working hands resting on the Captain's Chair arm.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Learned more about oil and bone in six months here than three lifetimes of Palos Verdes.",
       "Stretched linen canvas showing weathered grease-creased hands resting alive atop a curved wooden chair arm.",
       None, "Replaces 'Pull back' with separate Close-Up and Medium locked tripod cuts."),
    _s(131, "Act III", "p. 147", "Aug 1982", "EXT. BLEECKER STREET / GREENWICH VILLAGE - EARLY EVENING",
       "Despacio Pero Seguro on Bleecker Street", "nyc_village_league", ("freddie_nyc",),
       "Late-August Manhattan twilight hums with corner bodega salsa percussion beneath cast-iron fire escapes.",
       "Carrying a baguette and mail bundle up his brownstone stoop, Freddie trades rapid-fire waves and grins with two Puerto Rican domino players.",
       "freddie", SpeechMode.ONSCREEN_LIP_SYNC, "¡Despacio pero seguro, mano!",
       "Ivory domino tiles slapping a wooden crate beside Freddie's brownstone stoop steps."),
    _s(132, "Act III", "pp. 147-148", "Aug 1982", "INT. FREDDIE'S GREENWICH VILLAGE APARTMENT - NIGHT (TWO LETTERS)",
       "Aunt Tilda's Bequest, Sable Brushes & Natalie's Letter", "nyc_village_league", ("freddie_nyc",),
       "Clean whitewashed third-floor walk-up with zero television set, Gaudí's monograph, Wilfredo and Matilda's sepia portrait on brick, and stacked manuscript pads.",
       "Freddie touches the Mexican lawyer's airmail envelope, rinses two oil-stained sable brushes in turpentine beneath Wilfredo's portrait, and smiles opening Natalie's cream stationery letter.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "More millions than I could burn with a blowtorch -- for a life where all I need is canvas and north light.",
       "Two sable brushes swirling clean in a glass turpentine jar beneath the sepia Wilfredo-Matilda portrait."),
    _s(133, "Act III", "p. 149", "Aug 1982", "INT. SIMPSON RESIDENCE - FOYER - LOS ANGELES - DAY (AUGUST 1982)",
       "Sarah Lawrence Steamer Trunk & Contract-Law Book", "simpson_view_park", ("natalie", "simpson_parents"),
       "In the sunlit View Park foyer, Natalie snaps shut a steamer trunk stenciled SARAH LAWRENCE COLLEGE packed with wooden stretchers and sable brushes.",
       "Arthur hands Natalie a leather portfolio case while Eleanor slips an Entertainment Contract Law textbook under her arm with an affectionate arch of one eyebrow.",
       "natalie", SpeechMode.OFFSCREEN_VOICEOVER, "Twelve weeks at Valverde wasn't long to really know somebody, Freddie -- come September, let's find out.",
       "Brass steamer-trunk latch clicking shut beside Natalie's leather portfolio case and contract-law volume."),
    _s(134, "Act III", "p. 149", "Aug 1982", "INT. HOLLYWOOD SOUNDSTAGE - DAY",
       "Rosenfeld Videoworks & Open Collar", "century_city_galactic", ("lenny_boardroom",),
       "Dry-ice fog and neon grids illuminate a punk-funk band lip-syncing under blazing soundstage arcs.",
       "Twenty-one-year-old Lenny, collar wide open with studio headset crooked over one ear, conducts the video shoot with both long arms beside his modular Moog rack.",
       "natalie", SpeechMode.OFFSCREEN_VOICEOVER, "Lenny launched his own outfit shooting music videos for cable television, making a small fortune on his own name without a necktie in sight.",
       "Open-collared Lenny grinning beside his modular Moog rack with zero necktie in sight.",
       None, "Frames soundstage as wide locked tripod tableau rather than moving camera crane."),
    _s(135, "Act III", "pp. 149-150", "Aug 1982", "INT. FREDDIE'S GREENWICH VILLAGE APARTMENT - NIGHT (FINALE)",
       "Curious Integrity & Without a TV Set", "nyc_village_league", ("freddie_nyc",),
       "Freddie folds Natalie's letter atop his handwritten manuscript stack, clicks off the gooseneck drawing lamp, and leans both elbows on the open windowsill.",
       "Laughter and radio music drift through summer sycamore leaves as Freddie studies his steady paint-stained right hand in streetlight, then lowers the window sash halfway.",
       "freddie", SpeechMode.OFFSCREEN_VOICEOVER, "Wonder how Mrs. Fernandez is making out tonight back in her house -- my old one. Ten to one she's sitting in the glow of Fonzie on Happy Days. Me too. Only without a TV set.",
       "Freddie's paint-stained right hand resting relaxed, steady, and unmistakably his own on the sunlit-warm wooden sill.",
       "Freddie lowers the wooden sash halfway as Manhattan lights shimmer across the glass in a calm Ghibli Ma hold.",
       "Replaces FADE OUT with locked Ghibli Ma stillness."),
)


_DAMPING_REPLACEMENTS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bgently\b", re.IGNORECASE), "deftly"),
    (re.compile(r"\bcalmly\b", re.IGNORECASE), "composedly"),
    (re.compile(r"\bquietly\b", re.IGNORECASE), "hushed"),
    (re.compile(r"\bsteadily\b", re.IGNORECASE), "with measured pace"),
    (re.compile(r"\bslowly\b", re.IGNORECASE), "deliberately"),
    (re.compile(r"\bgradually\b", re.IGNORECASE), "progressively"),
    (re.compile(r"\bdreamy\b", re.IGNORECASE), "warm"),
    (re.compile(r"\bethereal\b", re.IGNORECASE), "luminous"),
    (re.compile(r"\bfloating\b", re.IGNORECASE), "suspended"),
    (re.compile(r"\bhovering\b", re.IGNORECASE), "poised"),
    (re.compile(r"\bunhurriedly\b", re.IGNORECASE), "with measured composure"),
)


def sanitize_screenplay_text_for_locked_2d(raw_text: str) -> str:
    """Neutralizes live-action camera moves, optical dissolves, readable paper text, and damping adverbs."""
    cleaned = raw_text
    cleaned = PAN_PATTERN.sub("locked tripod framing", cleaned)
    cleaned = TILT_PATTERN.sub("locked level horizon", cleaned)
    cleaned = ZOOM_PATTERN.sub("fixed focal length", cleaned)
    cleaned = PAPER_TEXT_PATTERN.sub("non-textual charcoal tonal shading", cleaned)
    cleaned = TRANSITION_PATTERN.sub("straight editorial cut", cleaned)
    cleaned = MULTI_SNOOPY_PATTERN.sub("the single Aviator Snoopy plush", cleaned)
    cleaned = INDOOR_DEBRIS_PATTERN.sub("dry sunlit dust motes", cleaned)
    for pattern, replacement in _DAMPING_REPLACEMENTS:
        cleaned = pattern.sub(replacement, cleaned)
    return " ".join(cleaned.split())


def resolve_screenplay_scene(scene_query: int | str) -> ScreenplaySceneSpec:
    """Resolves a scene number (1..135) or string query ('2', 'Scene 02', 'S120') to its ScreenplaySceneSpec."""
    if isinstance(scene_query, int):
        target_num = scene_query
    else:
        raw = str(scene_query).strip()
        digits = re.search(r"(\d+)", raw)
        if not digits:
            raise PipelineValidationError(
                f"Could not parse scene number from {scene_query!r}; expected 1..{len(SCREENPLAY_135_SCENES)}."
            )
        target_num = int(digits.group(1))

    for spec in SCREENPLAY_135_SCENES:
        if spec.scene_number == target_num:
            return spec
    raise PipelineValidationError(
        f"Scene {target_num} is out of range; screenplay contains scenes 1..{len(SCREENPLAY_135_SCENES)}."
    )


def compile_scene_shot_list(scene_query: int | str) -> tuple[CutAnimationSpec, ...]:
    """Compiles a standardized, continuity-safe 15s locked-tripod shot list for any of the 135 scenes."""
    spec = resolve_screenplay_scene(scene_query)
    if spec.scene_number == 1:
        return SCENE_01_17_CUTS

    loc = MASTER_LOCATION_BIBLE[spec.location_key]
    look_refs = tuple(
        CHARACTER_REFERENCE_BIBLE[ch_key].look_ref_id
        for ch_key in spec.character_keys
        if ch_key in CHARACTER_REFERENCE_BIBLE
    )
    prefix = f"S{spec.scene_number:03d}"

    est_clean = sanitize_screenplay_text_for_locked_2d(spec.establishing_beat)
    act_clean = sanitize_screenplay_text_for_locked_2d(spec.staging_action_beat)
    prop_clean = sanitize_screenplay_text_for_locked_2d(spec.insert_prop_detail)
    coda_clean = sanitize_screenplay_text_for_locked_2d(spec.closing_coda) if spec.closing_coda else None
    env_clock = sanitize_screenplay_text_for_locked_2d(loc.environmental_clock)
    fg_anchor = sanitize_screenplay_text_for_locked_2d(loc.foreground_anchor)
    bg_anchor = sanitize_screenplay_text_for_locked_2d(loc.background_anchor)
    arch_light = sanitize_screenplay_text_for_locked_2d(loc.architecture_and_lighting)

    cuts: list[CutAnimationSpec] = [
        # Cut 01: WIDE (24mm) Establishing Master
        CutAnimationSpec(
            cut_id=f"{prefix}-01",
            title=f"{spec.title} — Wide Establishing Master",
            single_keyframe_ref=f"{loc.canonical_room_ref}-{prefix.lower()}-wide-01",
            action_prompt=(
                f"Locked 24mm wide establishing tableau in {loc.name} ({spec.era}). {est_clean} "
                "Zero camera movement; crisp real-time staging across foreground, midground, and background."
            ),
            spoken_line=None,
            speech_mode=SpeechMode.NONE,
            voice_profile_id=spec.dialogue_speaker_id,
            framing_lens="24mm wide establishing master, deep three-plane staging",
            shot_scale=ShotScale.WIDE,
            is_interior=loc.is_interior,
            canonical_room_ref=loc.canonical_room_ref,
            canonical_prop_refs=loc.canonical_props,
            character_look_refs=look_refs,
            prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
            frame0_plate_rule=(
                f"Frame 0 establishes {loc.canonical_room_ref} with anchored props cleanly placed and zero mid-air objects."
            ),
            exit_or_entry_vector="",
            depth_staging=DepthStagingSpec(
                foreground=fg_anchor,
                midground=est_clean,
                background=bg_anchor,
                lighting_and_dof=f"{arch_light}; deep 24mm architectural focus",
                environmental_clock=env_clock,
            ),
            timed_beats=(
                TimedBeatSpec("0.0s-3.5s", "anticipation", "Establishing room stillness and ambient secondary motion settle cleanly."),
                TimedBeatSpec("3.5s-11.0s", "real_time_action", est_clean),
                TimedBeatSpec("11.0s-15.0s", "ma_hold", "Composed Studio Ghibli observational hold across the room."),
            ),
            micro_acting_note="Posture and breathing establish period mood before close blocking begins.",
            recommended_cel_cadence=CelCadence.TWOS_12IN24,
        ),
        # Cut 02: MEDIUM (35mm) Two-Shot / Physical Action Staging
        CutAnimationSpec(
            cut_id=f"{prefix}-02",
            title=f"{spec.title} — Medium Physical Staging",
            single_keyframe_ref=f"{loc.canonical_room_ref}-{prefix.lower()}-med-02",
            action_prompt=(
                f"Locked 35mm waist-up medium staging in {loc.name}. {act_clean} "
                "Natural human timing with crisp acceleration and firm contact settle; zero slow-motion drift."
            ),
            spoken_line=None,
            speech_mode=SpeechMode.NONE,
            voice_profile_id=spec.dialogue_speaker_id,
            framing_lens="35mm waist-up medium staging, natural spatial separation",
            shot_scale=ShotScale.MEDIUM,
            is_interior=loc.is_interior,
            canonical_room_ref=loc.canonical_room_ref,
            canonical_prop_refs=loc.canonical_props,
            character_look_refs=look_refs,
            prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
            frame0_plate_rule=(
                "Frame 0 shows characters in balanced medium framing with active hand props firmly gripped through 15.0s."
            ),
            exit_or_entry_vector="",
            depth_staging=DepthStagingSpec(
                foreground=fg_anchor,
                midground=act_clean,
                background=bg_anchor,
                lighting_and_dof=f"{arch_light}; 35mm medium focus with soft rear separation",
                environmental_clock=env_clock,
            ),
            timed_beats=(
                TimedBeatSpec("0.0s-2.5s", "anticipation", "Weight shift and eye-line preparation precede physical action."),
                TimedBeatSpec("2.5s-11.5s", "real_time_action", act_clean),
                TimedBeatSpec("11.5s-15.0s", "ma_hold", "Clean physical settle holding active props securely in hand."),
            ),
            micro_acting_note="Crisp tactile hand-prop weight and believable shoulder mechanics.",
            recommended_cel_cadence=CelCadence.ADAPTIVE_TWOS,
        ),
        # Cut 03: MEDIUM-CLOSE (50mm) Dialogue / Reaction Single
        CutAnimationSpec(
            cut_id=f"{prefix}-03",
            title=f"{spec.title} — Medium-Close Performance Single",
            single_keyframe_ref=f"{loc.canonical_room_ref}-{prefix.lower()}-mcu-03",
            action_prompt=(
                f"Locked 50mm chest-up medium close-up in {loc.name}. "
                + (
                    f"Speaker delivers dialogue with restrained jaw and brow nuance while maintaining eye-line: {act_clean}"
                    if spec.dialogue_mode == SpeechMode.ONSCREEN_LIP_SYNC
                    else f"Expressive silent listening and eye-line shift over continuous ambient room tone: {act_clean}"
                )
            ),
            spoken_line=spec.dialogue_line,
            speech_mode=spec.dialogue_mode,
            voice_profile_id=spec.dialogue_speaker_id,
            framing_lens="50mm chest-up medium close-up, shallow background softness",
            shot_scale=ShotScale.MEDIUM_CLOSE,
            is_interior=loc.is_interior,
            canonical_room_ref=loc.canonical_room_ref,
            canonical_prop_refs=loc.canonical_props,
            character_look_refs=look_refs,
            prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
            frame0_plate_rule="Frame 0 locks chest-up portrait framing with consistent wardrobe collar and hair silhouette.",
            exit_or_entry_vector="",
            depth_staging=DepthStagingSpec(
                foreground="subtle out-of-focus foreground shoulder or table edge",
                midground="expressive chest-up character face, eyes, and collar in sharp 50mm focus",
                background=f"softly defocused {bg_anchor}",
                lighting_and_dof=f"{arch_light}; intimate 50mm portrait separation",
                environmental_clock=env_clock,
            ),
            timed_beats=(
                TimedBeatSpec("0.0s-2.0s", "anticipation", "Inhale and subtle eye-line lock before speaking or reacting."),
                TimedBeatSpec("2.0s-11.5s", "real_time_action", "Restrained facial performance and natural breath cadence."),
                TimedBeatSpec("11.5s-15.0s", "ma_hold", "Quiet emotional settle holding eye-line without head drift."),
            ),
            micro_acting_note="Subtle eyelid blink, micro-nod, and honest throat swallow.",
            recommended_cel_cadence=CelCadence.TWOS_12IN24,
        ),
        # Cut 04: CLOSE-UP (65mm) Tactile Prop / Hand Accentuation Insert
        CutAnimationSpec(
            cut_id=f"{prefix}-04",
            title=f"{spec.title} — Close-Up Tactile Prop Insert",
            single_keyframe_ref=f"{loc.canonical_room_ref}-{prefix.lower()}-cu-04",
            action_prompt=(
                f"Locked 65mm close-up prop and hand insert in {loc.name} (no full bodies required): {prop_clean} "
                "Zero readable text generation; crisp hand-painted surface texture and real-time contact physics."
            ),
            spoken_line=None,
            speech_mode=SpeechMode.NONE,
            voice_profile_id=spec.dialogue_speaker_id,
            framing_lens="65mm close-up tactile object and hand insert, shallow macro depth",
            shot_scale=ShotScale.CLOSE_UP,
            is_interior=loc.is_interior,
            canonical_room_ref=loc.canonical_room_ref,
            canonical_prop_refs=loc.canonical_props,
            character_look_refs=look_refs[:1],
            prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
            frame0_plate_rule=(
                "Frame 0 isolates the tactile prop surface in crisp close-up with zero legible lettering or floating artifacts."
            ),
            exit_or_entry_vector="",
            depth_staging=DepthStagingSpec(
                foreground="subtle foreground rim edge in shallow blur",
                midground=prop_clean,
                background=f"warmly defocused {loc.name} surface texture",
                lighting_and_dof=f"{arch_light}; crisp 65mm tactile close-up focus",
                environmental_clock=env_clock,
            ),
            timed_beats=(
                TimedBeatSpec("0.0s-3.0s", "anticipation", "Close-up surface texture and light reflections hold steady."),
                TimedBeatSpec("3.0s-11.0s", "real_time_action", prop_clean),
                TimedBeatSpec("11.0s-15.0s", "ma_hold", "Still observational hold letting tactile detail resonate."),
            ),
            micro_acting_note="Finger knuckle tension and authentic material contact weight.",
            recommended_cel_cadence=CelCadence.TWOS_12IN24,
        ),
    ]

    if coda_clean:
        is_exit = any(
            kw in coda_clean.lower()
            for kw in ("walks out", "steps out", "retreats", "leaves", "turns the corner", "disappear", "sprints")
        )
        cuts.append(
            CutAnimationSpec(
                cut_id=f"{prefix}-05",
                title=f"{spec.title} — Medium-Wide Coda & Transition Beat",
                single_keyframe_ref=f"{loc.canonical_room_ref}-{prefix.lower()}-mw-05",
                action_prompt=(
                    f"Locked 28mm medium-wide coda in {loc.name}. {coda_clean} "
                    "Locked camera holds on the space after movement completes."
                ),
                spoken_line=None,
                speech_mode=SpeechMode.NONE,
                voice_profile_id=spec.dialogue_speaker_id,
                framing_lens="28mm knee-up medium-wide doorway and room coda",
                shot_scale=ShotScale.MEDIUM_WIDE,
                is_interior=loc.is_interior,
                canonical_room_ref=loc.canonical_room_ref,
                canonical_prop_refs=loc.canonical_props,
                character_look_refs=look_refs,
                prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN if is_exit else PropTrajectoryMode.STATIC_IN_PLACE,
                frame0_plate_rule="Frame 0 anchors medium-wide room geometry cleanly prior to closing beat.",
                exit_or_entry_vector=(
                    "Subject crosses cleanly past the doorway/frame edge and remains 100% off-screen through 15.0s."
                    if is_exit
                    else ""
                ),
                depth_staging=DepthStagingSpec(
                    foreground=fg_anchor,
                    midground=coda_clean,
                    background=bg_anchor,
                    lighting_and_dof=f"{arch_light}; balanced 28mm medium-wide focus",
                    environmental_clock=env_clock,
                ),
                timed_beats=(
                    TimedBeatSpec("0.0s-2.5s", "anticipation", "Closing beat posture settles before final movement."),
                    TimedBeatSpec(
                        "2.5s-10.5s",
                        "frame_exit" if is_exit else "real_time_action",
                        coda_clean,
                    ),
                    TimedBeatSpec("10.5s-15.0s", "ma_hold", "Quiet Studio Ghibli Ma hold on the room before straight cut."),
                ),
                micro_acting_note="Clean unhurried follow-through into stillness.",
                recommended_cel_cadence=CelCadence.TWOS_12IN24,
            )
        )

    return tuple(cuts)


def export_movie_bible() -> dict[str, Any]:
    """Exports the complete 135-scene screenplay index, Master Location Bible, and Character Wardrobe Bible."""
    location_usage: dict[str, list[int]] = {k: [] for k in MASTER_LOCATION_BIBLE}
    for sc in SCREENPLAY_135_SCENES:
        location_usage[sc.location_key].append(sc.scene_number)

    return {
        "project_title": "THE ME INSIDE OF ME — Full 135-Scene 2D Animation Production Bible",
        "screenplay_credit": "Screenplay Adaptation by Robert M Sawin III (based upon the 1985 novel by T. Ernesto Bethancourt)",
        "period_setting": "July 1981 – August 1982 (with flashbacks to late 1920s, 1955, 1969, 1971, 1974, 1976, 1977)",
        "total_scenes": len(SCREENPLAY_135_SCENES),
        "total_master_locations": len(MASTER_LOCATION_BIBLE),
        "total_character_sheets": len(CHARACTER_REFERENCE_BIBLE),
        "characters": {k: asdict(v) for k, v in CHARACTER_REFERENCE_BIBLE.items()},
        "master_locations": {
            k: {
                **asdict(v),
                "canonical_props": list(v.canonical_props),
                "used_in_scenes": location_usage[k],
                "scene_count": len(location_usage[k]),
            }
            for k, v in MASTER_LOCATION_BIBLE.items()
        },
        "scenes": [
            {
                **asdict(sc),
                "dialogue_mode": SpeechMode(sc.dialogue_mode).value,
                "character_keys": list(sc.character_keys),
                "canonical_room_ref": MASTER_LOCATION_BIBLE[sc.location_key].canonical_room_ref,
                "generated_cut_count": len(compile_scene_shot_list(sc.scene_number)),
            }
            for sc in SCREENPLAY_135_SCENES
        ],
    }


def export_scene_manifest(
    cuts: Sequence[CutAnimationSpec] = SCENE_01_17_CUTS,
    rules: AnimationRulesConfig | None = None,
    *,
    scene_id: str = "SCENE_01_FLORES_HOUSE",
    scene_metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Generates a deterministic JSON-serializable manifest of all cuts, Frame-0 rules, VO stems, and prompts."""
    active_rules = rules or AnimationRulesConfig()
    baseline_rules = AnimationRulesConfig(
        clip_duration_sec=active_rules.clip_duration_sec,
        camera_mode=active_rules.camera_mode,
        max_image_references_per_clip=active_rules.max_image_references_per_clip,
        allow_pan=active_rules.allow_pan,
        allow_tilt=active_rules.allow_tilt,
        allow_zoom=active_rules.allow_zoom,
        allow_text_writing_on_paper=active_rules.allow_text_writing_on_paper,
        allow_transitions_or_dissolves=active_rules.allow_transitions_or_dissolves,
        forbid_indoor_weather_debris=active_rules.forbid_indoor_weather_debris,
        max_snoopy_plush_count=active_rules.max_snoopy_plush_count,
        car_free_front_window=active_rules.car_free_front_window,
        prompt_profile=PromptProfile.BASELINE,
        voice_continuity_strategy=active_rules.voice_continuity_strategy,
    )
    compiled_active = validate_scene_cuts(cuts, active_rules)
    compiled_baseline = validate_scene_cuts(cuts, baseline_rules)

    serialized_cuts: list[dict[str, Any]] = []
    for cut in cuts:
        cut_dict = asdict(cut)
        cut_dict["speech_mode"] = SpeechMode(cut.speech_mode).value
        cut_dict["shot_scale"] = ShotScale(cut.shot_scale).value
        cut_dict["prop_trajectory"] = PropTrajectoryMode(cut.prop_trajectory).value
        cut_dict["recommended_cel_cadence"] = CelCadence(cut.recommended_cel_cadence).value
        cut_dict["canonical_prop_refs"] = list(cut.canonical_prop_refs)
        cut_dict["character_look_refs"] = list(cut.character_look_refs)
        cut_dict["timed_beats"] = [asdict(b) for b in cut.timed_beats]
        cut_dict["motion_depth_audit"] = audit_prompt_motion_and_depth(cut)
        cut_dict["compiled_15s_prompt"] = compiled_active[cut.cut_id]
        cut_dict["compiled_baseline_prompt"] = compiled_baseline[cut.cut_id]
        serialized_cuts.append(cut_dict)

    rules_dict = asdict(active_rules)
    rules_dict["camera_mode"] = CameraMode(active_rules.camera_mode).value
    rules_dict["prompt_profile"] = PromptProfile(active_rules.prompt_profile).value
    rules_dict["voice_continuity_strategy"] = VoiceContinuityStrategy(
        active_rules.voice_continuity_strategy
    ).value

    payload: dict[str, Any] = {
        "scene_id": scene_id,
        "total_cuts": len(cuts),
        "total_runtime_sec": len(cuts) * active_rules.clip_duration_sec,
        "master_target": {
            "width": UHD_WIDTH,
            "height": UHD_HEIGHT,
            "fps": TARGET_FPS,
            "audio_sample_rate_hz": AUDIO_SR,
        },
        "rules": rules_dict,
        "continuity_audit": audit_scene_continuity(cuts),
        "voiceover_cue_sheet": export_voiceover_script(cuts, active_rules.clip_duration_sec),
        "cuts": serialized_cuts,
    }
    if scene_metadata is not None:
        payload["scene_metadata"] = scene_metadata
    return payload


def run_self_test() -> dict[str, Any]:
    """Runs runtime-safe self-tests across Scene 01 (17 cuts) and all 135 screenplay scenes."""
    enriched_rules = AnimationRulesConfig(prompt_profile=PromptProfile.ENRICHED_GHIBLI)
    baseline_rules = AnimationRulesConfig(prompt_profile=PromptProfile.BASELINE)

    if len(SCENE_01_17_CUTS) != 17:
        raise PipelineValidationError(
            f"Expected exactly 17 cuts in SCENE_01_17_CUTS, got {len(SCENE_01_17_CUTS)}."
        )
    if len(SCREENPLAY_135_SCENES) != 135:
        raise PipelineValidationError(
            f"Expected exactly 135 scenes in SCREENPLAY_135_SCENES, got {len(SCREENPLAY_135_SCENES)}."
        )

    compiled_enriched = validate_scene_cuts(SCENE_01_17_CUTS, enriched_rules)
    compiled_baseline = validate_scene_cuts(SCENE_01_17_CUTS, baseline_rules)

    for cut in SCENE_01_17_CUTS:
        enriched_p = compiled_enriched[cut.cut_id]
        baseline_p = compiled_baseline[cut.cut_id]
        if not enriched_p.startswith("15-second ") or not baseline_p.startswith("15-second "):
            raise PipelineValidationError(f"Cut {cut.cut_id}: missing '15-second' prefix.")

        audit = audit_prompt_motion_and_depth(cut)
        if not audit["has_three_plane_depth"] or not audit["has_timestamped_beats"] or not audit["has_frame0_plate_rule"]:
            raise PipelineValidationError(
                f"Cut {cut.cut_id}: missing 3-plane depth, timestamped beats, or Frame-0 plate hygiene rule."
            )
        if audit["damping_adverbs_in_action"]:
            raise PipelineValidationError(
                f"Cut {cut.cut_id}: action_prompt contains damping adverbs: {audit['damping_adverbs_in_action']}"
            )

    continuity = audit_scene_continuity(SCENE_01_17_CUTS)
    if continuity["scale_step_warnings"] or continuity["voice_profile_warnings"]:
        raise PipelineValidationError(
            f"Scene 01 continuity audit reported warnings: {continuity}"
        )

    # Validate every single scene (1..135) across the entire feature screenplay!
    total_movie_cuts = 0
    for idx, sc in enumerate(SCREENPLAY_135_SCENES, start=1):
        if sc.scene_number != idx:
            raise PipelineValidationError(
                f"Screenplay scene numbering gap: expected {idx}, got {sc.scene_number}."
            )
        scene_cuts = compile_scene_shot_list(sc.scene_number)
        total_movie_cuts += len(scene_cuts)
        validate_scene_cuts(scene_cuts, enriched_rules)
        sc_continuity = audit_scene_continuity(scene_cuts)
        if sc_continuity["scale_step_warnings"] or sc_continuity["voice_profile_warnings"]:
            raise PipelineValidationError(
                f"Scene {sc.scene_number:03d} ({sc.title}) continuity warnings: {sc_continuity}"
            )
        for cut in scene_cuts:
            cut_audit = audit_prompt_motion_and_depth(cut)
            if cut_audit["damping_adverbs_in_action"]:
                raise PipelineValidationError(
                    f"Scene {sc.scene_number:03d} Cut {cut.cut_id} contains damping adverbs: "
                    f"{cut_audit['damping_adverbs_in_action']}"
                )

    # 1. Ensure multi-image snap-back bug is blocked
    snapback_blocked = False
    try:
        compile_15s_cut_prompt(SCENE_01_17_CUTS[14], ["img1.jpg", "img2.jpg"], enriched_rules)
    except PipelineValidationError:
        snapback_blocked = True
    if not snapback_blocked:
        raise PipelineValidationError("Multi-image snap-back guard failed to reject 2 references.")

    # 2. Ensure camera movement / paper text / dissolve / indoor blowing leaves violations are blocked
    forbidden_probes = (
        "Camera pans right across the sunlit oak desk.",
        "Slowly zoom in toward the charcoal sketch.",
        "Freddie writes the words POWER TO THE PEOPLE in block letters.",
        "Shot crossfades into the hallway.",
        "Empty hallway with autumn leaves blowing across the floor.",
    )
    for bad_prompt in forbidden_probes:
        probe_cut = CutAnimationSpec("TEST", "Forbidden probe", "fh-test-01", bad_prompt)
        blocked = False
        try:
            compile_15s_cut_prompt(probe_cut, ["fh-test-01"], enriched_rules)
        except PipelineValidationError:
            blocked = True
        if not blocked:
            raise PipelineValidationError(f"Forbidden prompt guard failed to block: {bad_prompt!r}")

    # 3. Ensure mixed silent + audio + external VO stem + cel-twos filtergraph synthesis succeeds
    sample_filtergraph = build_ffmpeg_mastering_filtergraph(
        [
            ClipMediaInfo(Path("cut00.mp4"), 1920, 1080, 15.0, has_audio=False, fps="24/1"),
            ClipMediaInfo(Path("cut07.mp4"), 1920, 1080, 15.0, has_audio=True, fps="24/1"),
        ],
        cel_cadence=CelCadence.TWOS_12IN24,
        motion_tighten_factor=1.08,
        external_vo_input_map={1: 2},
    )
    if (
        "anullsrc=" not in sample_filtergraph
        or "fps=12,fps=24" not in sample_filtergraph
        or "amix=inputs=2" not in sample_filtergraph
    ):
        raise PipelineValidationError("Filtergraph self-test failed silent-audio, VO mix, or cel-twos check.")

    summary: dict[str, Any] = {
        "status": "ALL_135_SCENES_AND_17_CUT_PILOT_VALIDATED",
        "total_screenplay_scenes": len(SCREENPLAY_135_SCENES),
        "total_master_locations": len(MASTER_LOCATION_BIBLE),
        "total_character_sheets": len(CHARACTER_REFERENCE_BIBLE),
        "total_compiled_movie_cuts": total_movie_cuts,
        "total_scene_01_cuts": len(SCENE_01_17_CUTS),
        "clip_duration_sec": enriched_rules.clip_duration_sec,
        "total_scene_duration_sec": len(SCENE_01_17_CUTS) * enriched_rules.clip_duration_sec,
        "single_keyframe_snapback_guard": snapback_blocked,
        "same_room_shot_scale_stepping_verified": True,
        "voiceover_continuity_lock_verified": True,
        "indoor_debris_guard_verified": True,
        "silent_audio_vo_mix_and_cel_twos_verified": True,
        "cut_ids": [c.cut_id for c in SCENE_01_17_CUTS],
    }
    print(json.dumps(summary, indent=2))
    return summary


def parse_vo_track_mappings(raw_items: Sequence[str] | None) -> dict[int, str]:
    """Parses CLI `--vo-tracks INDEX=WAV_PATH` pairs for unified external voiceover mixing."""
    result: dict[int, str] = {}
    for item in raw_items or ():
        if "=" not in item:
            raise PipelineValidationError(
                f"Invalid --vo-tracks entry {item!r}; expected CLIP_INDEX=AUDIO_PATH (e.g. 7=freddie_vo_07.wav)."
            )
        idx_str, path_str = item.split("=", 1)
        try:
            clip_idx = int(idx_str.strip())
        except ValueError as exc:
            raise PipelineValidationError(
                f"Invalid clip index {idx_str!r} in --vo-tracks {item!r}; expected integer."
            ) from exc
        if not path_str.strip():
            raise PipelineValidationError(f"Empty audio path in --vo-tracks {item!r}.")
        result[clip_idx] = path_str.strip()
    return result


def build_arg_parser() -> argparse.ArgumentParser:
    """Constructs the CLI argument parser."""
    parser = argparse.ArgumentParser(
        description=(
            "The Me Inside of Me — 135-scene screenplay shot-sheet compiler, locked-camera continuity validator, "
            "and 4K 24fps cel mastering pipeline."
        )
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Validate Scene 01 (17 cuts), all 135 screenplay scenes, continuity rules, and FFmpeg synthesis.",
    )
    parser.add_argument(
        "--scene",
        "--compile-scene",
        dest="scene",
        metavar="SCENE_NUM",
        help="Compile and print/export the standardized shot breakdown for any scene 1..135 (e.g. --scene 2 or --scene 120).",
    )
    parser.add_argument(
        "--list-scenes",
        action="store_true",
        help="Print a compact summary of all 135 screenplay scenes and canonical Master Location IDs.",
    )
    parser.add_argument(
        "--export-movie-bible",
        metavar="JSON_PATH",
        help="Export the full 135-scene Master Location & Character Reference Bible to JSON.",
    )
    parser.add_argument(
        "--prompt-profile",
        default=PromptProfile.ENRICHED_GHIBLI.value,
        choices=tuple(p.value for p in PromptProfile),
        help="Prompt compilation detail profile (default: enriched_ghibli).",
    )
    parser.add_argument(
        "--vo-strategy",
        default=VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM.value,
        choices=tuple(v.value for v in VoiceContinuityStrategy),
        help="Offscreen VO handling: 'external_unified_stem' (recommended) or 'inline_locked_timbre'.",
    )
    parser.add_argument(
        "--export-manifest",
        "--export-scene-json",
        dest="export_manifest",
        metavar="JSON_PATH",
        help="Write the validated scene manifest (defaults to Scene 01, or uses --scene N if specified) to JSON.",
    )
    parser.add_argument(
        "--export-vo-script",
        metavar="JSON_PATH",
        help="Export the unified voiceover cue sheet (defaults to Scene 01, or uses --scene N) to JSON.",
    )
    parser.add_argument(
        "--clips",
        nargs="+",
        metavar="CLIP_MP4",
        help="Ordered list of rendered 15s MP4 clips to join and master to 3840x2160 @ 24fps.",
    )
    parser.add_argument(
        "--vo-tracks",
        nargs="*",
        metavar="CLIP_IDX=AUDIO_PATH",
        help="Optional unified voiceover audio slices mixed onto specific 0-based clip indices (e.g. 7=vo07.wav 9=vo09.wav).",
    )
    parser.add_argument(
        "--output",
        metavar="MASTER_MP4",
        help="Destination path for the mastered 4K 24fps MP4 file.",
    )
    parser.add_argument(
        "--cel-cadence",
        default=CelCadence.ONES_24FPS.value,
        choices=tuple(c.value for c in CelCadence),
        help="Frame-stepping mode inside 24fps CFR: 'ones', 'twos' (12fps-in-24fps), or 'adaptive_twos'.",
    )
    parser.add_argument(
        "--motion-tighten",
        type=float,
        default=1.0,
        metavar="FACTOR",
        help="Optional pace multiplier (1.00-1.25) using setpts+atempo to tighten sluggish AI motion (default: 1.0).",
    )
    parser.add_argument(
        "--preset",
        default="veryfast",
        choices=ALLOWED_X264_PRESETS,
        help="x264 encoding speed/compression preset (default: veryfast).",
    )
    parser.add_argument(
        "--crf",
        type=int,
        default=18,
        help="x264 Constant Rate Factor quality target, 0-51 (default: 18).",
    )
    parser.add_argument(
        "--log-level",
        default="INFO",
        choices=("DEBUG", "INFO", "WARNING", "ERROR"),
        help="Structured logging verbosity (default: INFO).",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point with explicit exit codes and clean error reporting."""
    parser = build_arg_parser()
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=getattr(logging, args.log_level),
        format="%(levelname)s [%(name)s] %(message)s",
    )

    has_action = bool(
        args.self_test
        or args.scene
        or args.list_scenes
        or args.export_movie_bible
        or args.export_manifest
        or args.export_vo_script
        or args.clips
        or args.output
    )
    if not has_action:
        parser.print_help(sys.stderr)
        return 2

    if bool(args.clips) != bool(args.output):
        parser.error("Both --clips and --output must be provided together when mastering video.")

    try:
        if args.self_test:
            run_self_test()

        rules = AnimationRulesConfig(
            prompt_profile=PromptProfile(args.prompt_profile),
            voice_continuity_strategy=VoiceContinuityStrategy(args.vo_strategy),
        )

        if args.list_scenes:
            listing = [
                {
                    "scene_number": sc.scene_number,
                    "act": sc.act,
                    "pages": sc.pages,
                    "era": sc.era,
                    "slugline": sc.slugline,
                    "title": sc.title,
                    "canonical_room_ref": MASTER_LOCATION_BIBLE[sc.location_key].canonical_room_ref,
                }
                for sc in SCREENPLAY_135_SCENES
            ]
            print(json.dumps(listing, indent=2))

        if args.export_movie_bible:
            bible_path = _validate_cli_path(args.export_movie_bible, "--export-movie-bible")
            bible_path.parent.mkdir(parents=True, exist_ok=True)
            bible_path.write_text(json.dumps(export_movie_bible(), indent=2) + "\n", encoding="utf-8")
            LOGGER.info("Exported 135-scene Master Movie Bible to %s", bible_path)

        active_cuts: Sequence[CutAnimationSpec] = SCENE_01_17_CUTS
        active_scene_id = "SCENE_01_FLORES_HOUSE"
        active_scene_meta: dict[str, Any] | None = None

        if args.scene:
            sc_spec = resolve_screenplay_scene(args.scene)
            active_cuts = compile_scene_shot_list(sc_spec.scene_number)
            active_scene_id = f"SCENE_{sc_spec.scene_number:03d}_{sc_spec.location_key.upper()}"
            loc_spec = MASTER_LOCATION_BIBLE[sc_spec.location_key]
            active_scene_meta = {
                "scene_number": sc_spec.scene_number,
                "act": sc_spec.act,
                "pages": sc_spec.pages,
                "era": sc_spec.era,
                "slugline": sc_spec.slugline,
                "title": sc_spec.title,
                "canonical_room_ref": loc_spec.canonical_room_ref,
                "location_name": loc_spec.name,
                "character_look_refs": [
                    CHARACTER_REFERENCE_BIBLE[c].look_ref_id
                    for c in sc_spec.character_keys
                    if c in CHARACTER_REFERENCE_BIBLE
                ],
                "script_hazard_note": sc_spec.script_hazard_note,
            }
            if not args.export_manifest and not args.export_vo_script:
                manifest_preview = export_scene_manifest(
                    active_cuts,
                    rules=rules,
                    scene_id=active_scene_id,
                    scene_metadata=active_scene_meta,
                )
                print(json.dumps(manifest_preview, indent=2))

        if args.export_manifest:
            manifest_path = _validate_cli_path(args.export_manifest, "--export-manifest")
            manifest_path.parent.mkdir(parents=True, exist_ok=True)
            manifest_data = export_scene_manifest(
                active_cuts,
                rules=rules,
                scene_id=active_scene_id,
                scene_metadata=active_scene_meta,
            )
            manifest_path.write_text(json.dumps(manifest_data, indent=2) + "\n", encoding="utf-8")
            LOGGER.info("Exported %s (%d cuts) to %s", active_scene_id, len(active_cuts), manifest_path)

        if args.export_vo_script:
            vo_script_path = _validate_cli_path(args.export_vo_script, "--export-vo-script")
            vo_script_path.parent.mkdir(parents=True, exist_ok=True)
            vo_data = export_voiceover_script(active_cuts, rules.clip_duration_sec)
            vo_script_path.write_text(json.dumps(vo_data, indent=2) + "\n", encoding="utf-8")
            LOGGER.info("Exported unified voiceover cue sheet to %s", vo_script_path)

        if args.clips and args.output:
            vo_map = parse_vo_track_mappings(args.vo_tracks)
            report = master_animated_clips_to_4k_24fps(
                args.clips,
                args.output,
                preset=args.preset,
                crf=args.crf,
                cel_cadence=CelCadence(args.cel_cadence),
                motion_tighten_factor=args.motion_tighten,
                vo_tracks_by_clip_index=vo_map,
            )
            print(json.dumps(report, indent=2))
    except (PipelineValidationError, FFmpegMasteringError, FileNotFoundError) as exc:
        LOGGER.error("%s", exc)
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
