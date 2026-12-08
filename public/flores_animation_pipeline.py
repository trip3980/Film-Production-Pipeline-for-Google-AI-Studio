#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Film Production Pipeline for Google AI Studio — Python CLI & Mastering Engine (v1.4.0).

Single-sources the 135-scene screenplay, 32 character look sheets, and 28 master
locations from ``movie_bible_135.json`` and symbolic asset bindings from
``reference_manifest.json`` alongside the TypeScript workbench.

Key v1.4.0 capabilities (building on v1.3.1, v1.3.0 & v1.2.0):
  1. Dual Editorial Reference Model (``EditorialLens.JUNO`` + ``EditorialLens.GRAVE_OF_THE_FIREFLIES``):
     Pairs *Juno* (sharp dialogue turns, deadpan teen reactions) with *Grave of the Fireflies*
     (memory-carrying domestic objects, restrained crisis framing, ``CONTEMPLATIVE_HOLD`` *Ma*
     aftermath beats) with strict non-fabricated timecode disclosure.
  2. Continuous 15s 3-Stage Scrubbing Rolls & Multi-Slice EDL Reuse:
     Compiles 15.0s raw takes as 3-stage progressions (``Stage 1 -> Stage 2 -> Stage 3``)
     with 6-12 frame (``0.25s-0.50s``) head/tail handles, allowing ``edl.json`` to slice
     multiple non-overlapping ``inSec -> outSec`` segments from the same ``clipIndex``.
  3. ``ScenePacingMode`` & Flight 245 ``CRISIS_MONTAGE`` Fragmentation (Scenes 14-15):
     Separates 15.0s raw camera roll from editorial cut rhythm: ``STANDARD_DIALOGUE``
     (``2.5s-6.5s``), ``CRISIS_MONTAGE`` (``1.5s-3.5s``), ``CONTEMPLATIVE_HOLD`` (``8.0s-14.5s``).
  4. Purposeful Bridge Cutaway Tiers, Empty-Chair POV Guard & Completed-Movement Physics Guard:
     Tags ``CORE`` vs ``OPTIONAL_MOTIF`` bridges (requiring ``say_see_trigger`` / ``bridge_purpose``),
     blocks exposed empty seats in non-character room/window POV cutaways, and rejects truncated
     mid-air movement or incomplete ``EXIT_FRAME_CLEAN`` / ``ENTER_FROM_OFFSCREEN`` arcs.
"""

from __future__ import annotations

import argparse
import csv
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from enum import Enum
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys
from typing import Any, Callable, Mapping, Sequence
from xml.sax.saxutils import escape as xml_escape
import zlib

PIPELINE_VERSION = "1.4.0"
MODULE_DIR = Path(__file__).resolve().parent
WORKSPACE_ROOT = MODULE_DIR.parent
MOVIE_BIBLE_JSON_PATH = MODULE_DIR / "movie_bible_135.json"
REFERENCE_MANIFEST_JSON_PATH = MODULE_DIR / "reference_manifest.json"


class PipelineValidationError(ValueError):
    """Raised when a cut prompt, clip path, or mastering parameter violates guardrails."""


class SpeechMode(str, Enum):
    SILENT = "silent"
    ONSCREEN_LIP_SYNC = "onscreen_lip_sync"
    OFFSCREEN_VOICEOVER = "offscreen_voiceover"


class VoiceContinuityStrategy(str, Enum):
    EXTERNAL_UNIFIED_STEM = "external_unified_stem"
    INLINE_LOCKED_TIMBRE = "inline_locked_timbre"


class ShotScale(str, Enum):
    WIDE = "wide"
    MEDIUM_WIDE = "medium_wide"
    MEDIUM = "medium"
    MEDIUM_CLOSE = "medium_close"
    CLOSE_UP = "close_up"
    EXTREME_CLOSE = "extreme_close"


class PropTrajectoryMode(str, Enum):
    STATIC_IN_PLACE = "static_in_place"
    RETAINED_IN_HAND = "retained_in_hand"
    EXIT_FRAME_CLEAN = "exit_frame_clean"
    ENTER_FROM_OFFSCREEN = "enter_from_offscreen"
    HAND_PUPPETED_ARC = "hand_puppeted_arc"


class CelCadence(str, Enum):
    ONES_24FPS = "ones"
    TWOS_12IN24 = "twos"
    ADAPTIVE_TWOS = "adaptive_twos"


class PlanMode(str, Enum):
    COVERAGE_REELS = "COVERAGE_REELS"
    INTERCUT_TIMELINE = "INTERCUT_TIMELINE"


class ScenePacingMode(str, Enum):
    STANDARD_DIALOGUE = "STANDARD_DIALOGUE"
    CONTEMPLATIVE_HOLD = "CONTEMPLATIVE_HOLD"
    CRISIS_MONTAGE = "CRISIS_MONTAGE"
    SPREE_MONTAGE = "SPREE_MONTAGE"


STRICT_4K_15S_24FPS_ONLY: bool = True


class CutawayTier(str, Enum):
    CORE = "CORE"
    OPTIONAL_MOTIF = "OPTIONAL_MOTIF"


class EditorialLens(str, Enum):
    JUNO = "JUNO"
    GRAVE_OF_THE_FIREFLIES = "GRAVE_OF_THE_FIREFLIES"


JUNO_EDITORIAL_REFERENCE: dict[str, Any] = {
    "lens": EditorialLens.JUNO.value,
    "filmTitle": "Juno (2007, dir. Jason Reitman, ed. Dana E. Glauberman, written by Diablo Cody)",
    "coverageAvailabilityStatement": (
        "No finished Juno film video file, timecoded footage, or licensed Juno screenplay excerpt is "
        "present in the workspace filesystem. Zero unverified film timecodes or shot-by-shot camera "
        "measurements from Juno are fabricated."
    ),
    "editorialPatterns": (
        {
            "patternId": "JUNO-PAT-01",
            "title": "Pre-Lap Reaction Cut Before Dialogue Period",
            "editorialInterpretation": (
                "Editorial Interpretation: Cutting to the listener before or immediately at a rhetorical "
                "turn reveals silent cognitive impact rather than redundant lip motion."
            ),
        },
        {
            "patternId": "JUNO-PAT-02",
            "title": "Two-Shot Shared Comedic/Awkward Space Hold",
            "editorialInterpretation": (
                "Editorial Interpretation: Holding two characters in the same medium-wide frame lets posture "
                "contrast and deadpan silence play in real time without manufactured cut pace."
            ),
        },
    ),
}

GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE: dict[str, Any] = {
    "lens": EditorialLens.GRAVE_OF_THE_FIREFLIES.value,
    "filmTitle": "Grave of the Fireflies (1988, dir. & written by Isao Takahata, ed. Takeshi Seyama)",
    "coverageAvailabilityStatement": (
        "No finished Grave of the Fireflies film video file, timecoded footage, or licensed script file "
        "is present in the workspace filesystem. Zero unverified film timecodes or shot-by-shot camera "
        "measurements from Grave of the Fireflies are fabricated."
    ),
    "editorialPatterns": (
        {
            "patternId": "FIREFLIES-PAT-01",
            "title": "Memory-Carrying Domestic Object Pillow Bridge",
            "editorialInterpretation": (
                "Editorial Interpretation: Holding on an ordinary domestic object charged by prior life "
                "(goggled plush pilot beagle on cabin carpet, untouched milk and coffee cake, amber pharmacy "
                "bottles, Jose's empty Captain's Chair) lets physical absence speak without melodrama."
            ),
        },
        {
            "patternId": "FIREFLIES-PAT-02",
            "title": "Restrained Crisis Fragmentation (Hands, Posture & Sudden Silence)",
            "editorialInterpretation": (
                "Editorial Interpretation: Fragmenting sudden catastrophe into rapid 1.5s-3.5s non-cut-in "
                "human details (trembling water rings, clasped hands, bracing forearm, silent distant flame) "
                "conveys irreversible shock while preserving human dignity."
            ),
        },
        {
            "patternId": "FIREFLIES-PAT-03",
            "title": "Contemplative Ma Aftermath Hold (8.0s-14.5s Stillness)",
            "editorialInterpretation": (
                "Editorial Interpretation: Extending locked aftermath frames to 8.0s-14.5s gives grief room "
                "to settle inside still 1981 rooms without restless cutting."
            ),
        },
    ),
}

EDITORIAL_REFERENCE_MODELS: dict[str, dict[str, Any]] = {
    EditorialLens.JUNO.value: JUNO_EDITORIAL_REFERENCE,
    EditorialLens.GRAVE_OF_THE_FIREFLIES.value: GRAVE_OF_THE_FIREFLIES_EDITORIAL_REFERENCE,
}


ALLOWED_NON_CUTIN_SCALES: tuple[ShotScale, ...] = (
    ShotScale.WIDE,
    ShotScale.MEDIUM_WIDE,
    ShotScale.MEDIUM,
    ShotScale.MEDIUM_CLOSE,
)

DISALLOWED_CUTIN_SCALES: frozenset[ShotScale] = frozenset(
    {ShotScale.CLOSE_UP, ShotScale.EXTREME_CLOSE}
)

SCALE_TO_LENS_MM: dict[ShotScale, str] = {
    ShotScale.WIDE: "24mm",
    ShotScale.MEDIUM_WIDE: "28mm",
    ShotScale.MEDIUM: "35mm",
    ShotScale.MEDIUM_CLOSE: "50mm",
    ShotScale.CLOSE_UP: "65mm",
    ShotScale.EXTREME_CLOSE: "85mm",
}

ALLOWED_X264_PRESETS: frozenset[str] = frozenset(
    {
        "ultrafast",
        "superfast",
        "veryfast",
        "faster",
        "fast",
        "medium",
        "slow",
        "slower",
        "veryslow",
    }
)


@dataclass(frozen=True)
class AnimationRulesConfig:
    allow_pan: bool = False
    allow_tilt: bool = False
    allow_zoom: bool = False
    allow_text_writing_on_paper: bool = False
    allow_transitions_or_dissolves: bool = False
    forbid_indoor_weather_debris: bool = True
    allow_cut_ins: bool = False
    voice_continuity_strategy: VoiceContinuityStrategy = (
        VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM
    )
    strict_4k_15s_24fps_only: bool = STRICT_4K_15S_24FPS_ONLY
    allow_slow_motion_in_generation: bool = False
    linear_chronological_generation: bool = True
    enforce_composed_keyframe_bridge: bool = True
    multiplane_2d_lock: bool = True
    mid_motion_negative_surface_lock: bool = True
    single_micro_stroke_insert_lock: bool = True
    diegetic_foley_only_lock: bool = True
    video_spec_override: Mapping[str, Any] | None = None
    negative_surface_locks: tuple[str, ...] = ()


@dataclass(frozen=True)
class DepthStagingSpec:
    foreground: str
    midground: str
    background: str


@dataclass(frozen=True)
class TimedActionBeat:
    window: str
    action: str


@dataclass(frozen=True)
class CutAnimationSpec:
    cut_id: str
    label: str
    single_keyframe_ref: str
    action_prompt: str
    spoken_line: str | None = None
    speech_mode: SpeechMode | str = SpeechMode.SILENT
    voice_profile_id: str | None = None
    framing_lens: str = "35mm"
    shot_scale: ShotScale | str = ShotScale.MEDIUM
    composition: str = "single"
    is_interior: bool = True
    prop_trajectory: PropTrajectoryMode | str = PropTrajectoryMode.STATIC_IN_PLACE
    frame0_plate_rule: str = ""
    depth_staging: DepthStagingSpec | None = None
    timed_beats: Sequence[TimedActionBeat] = ()
    micro_acting_note: str = ""
    recommended_cel_cadence: CelCadence | str = CelCadence.TWOS_12IN24
    canonical_room_ref: str = ""
    character_look_refs: Sequence[str] = ()
    canonical_prop_refs: Sequence[str] = ()
    exit_or_entry_vector: str | None = None
    cutaway_tier: CutawayTier | str = CutawayTier.CORE
    say_see_trigger: str | None = None
    bridge_purpose: str | None = None
    reference_highlight_ref: str | None = None
    editorial_lens: EditorialLens | str = EditorialLens.JUNO


@dataclass(frozen=True)
class CharacterReferenceSpec:
    key: str
    name: str
    look_ref_id: str
    age_and_era: str
    wardrobe_and_design: str
    voice_profile_id: str | None
    visual_descriptor: str = ""
    name_aliases: tuple[str, ...] = ()


@dataclass(frozen=True)
class MasterLocationSpec:
    key: str
    canonical_room_ref: str
    name: str
    is_interior: bool
    region: str
    visual_anchor: str
    canonical_props: tuple[str, ...]


@dataclass(frozen=True)
class ScriptBeatSpec:
    beat_id: str
    speaker_id: str | None
    speech_mode: SpeechMode
    line: str | None
    action: str
    cutaway_tier: CutawayTier = CutawayTier.CORE
    say_see_trigger: str | None = None
    bridge_purpose: str | None = None
    reference_highlight_ref: str | None = None
    three_stage_arc: str | None = None


@dataclass(frozen=True)
class ScreenplaySceneSpec:
    scene_number: int
    act: str
    pages: str
    slugline: str
    location_key: str
    era: str
    title: str
    character_keys: tuple[str, ...]
    establishing_beat: str
    staging_action_beat: str
    insert_prop_detail: str
    dialogue_speaker_key: str | None
    dialogue_mode: SpeechMode
    dialogue_line: str | None
    closing_beat: str | None = None
    script_beats: tuple[ScriptBeatSpec, ...] = ()
    scene_pacing_mode: ScenePacingMode = ScenePacingMode.STANDARD_DIALOGUE


VOICE_PROFILE_REGISTRY: dict[str, str] = {
    "freddie_17_congested": (
        "17-year-old Mexican-American teen boy with a warm observant Southern California voice "
        "and slight summer-head-cold nasal congestion"
    ),
    "irene_40s_mother": (
        "early-40s Mexican-American mother with brisk, warm, affectionate household authority"
    ),
    "lorene_12_sister": (
        "12-year-old Mexican-American younger sister with bright, pleading, energetic pre-teen warmth"
    ),
    "esperanza_14_sister": (
        "14-year-old Mexican-American sister with sharp, teasing adolescent dignity"
    ),
    "jose_45_father": (
        "mid-40s Mexican-American workingman father with steady, dry-witted baritone calm"
    ),
    "callen_72_lawyer": (
        "early-70s Anglo probate attorney with resonant, clipped courtroom baritone"
    ),
    "lenny_20_genius": (
        "20-year-old crisp East Coast prodigy with rapid, sardonic theatrical wit"
    ),
    "natalie_17_artist": (
        "17-year-old poised Black-and-Cantonese-Californian young woman with dry warmth"
    ),
    "roddie_18_aristocrat": (
        "18-year-old Latin American aristocrat with velvet-low, clipped patrician diction"
    ),
    "tilda_74_matriarch": (
        "74-year-old frail yet iron-willed Mexican matriarch speaking softly accented English and Spanish"
    ),
    "consuelo_55_neighbor": (
        "50s warm Chicana family neighbor speaking affectionate bilingual Spanish and English"
    ),
    "schwartzberg_52_painter": (
        "early-50s gaunt fine-arts professor with gentle intensity and slight classroom stammer"
    ),
    "schuler_58_dean": (
        "late-50s prep-school dean with dry, pedantic academic formality"
    ),
    "harry_52_mogul": (
        "52-year-old polished Hollywood studio chairman with brisk executive authority"
    ),
    "arthur_52_banker": (
        "52-year-old dignified View Park savings-and-loan president with measured baritone warmth"
    ),
    "eleanor_49_attorney": (
        "49-year-old composed municipal-bond partner with velvet courtroom precision"
    ),
    # Short single-source bible voiceProfileId aliases
    "freddie": (
        "17-year-old Mexican-American teen boy with a warm observant Southern California voice "
        "and slight summer-head-cold nasal congestion"
    ),
    "irene": "early-40s Mexican-American mother with brisk, warm, affectionate household authority",
    "lorene": "12-year-old Mexican-American younger sister with bright, pleading, energetic pre-teen warmth",
    "esperanza": "14-year-old Mexican-American sister with sharp, teasing adolescent dignity",
    "jose": "mid-40s Mexican-American workingman father with steady, dry-witted baritone calm",
    "wilfredo": "dignified Mexican constitutional attorney with calm, formal bilingual authority",
    "callen": "early-70s Anglo probate attorney with resonant, clipped courtroom baritone",
    "lenny": "20-year-old crisp East Coast prodigy with rapid, sardonic theatrical wit",
    "natalie": "17-year-old poised Black-and-Cantonese-Californian young woman with dry warmth",
    "roddie": "18-year-old Latin American aristocrat with velvet-low, clipped patrician diction",
    "tilda": "74-year-old frail yet iron-willed Mexican matriarch speaking softly accented English and Spanish",
    "consuelo": "50s warm Chicana family neighbor speaking affectionate bilingual Spanish and English",
    "schwartzberg": "early-50s gaunt fine-arts professor with gentle intensity and slight classroom stammer",
    "schuler": "late-50s prep-school dean with dry, pedantic academic formality",
    "harry": "52-year-old polished Hollywood studio chairman with brisk executive authority",
    "arthur": "52-year-old dignified View Park savings-and-loan president with measured baritone warmth",
    "eleanor": "49-year-old composed municipal-bond partner with velvet courtroom precision",
}


def _map_json_dialogue_mode(raw_mode: str | None) -> SpeechMode:
    if not raw_mode or raw_mode in ("none", "silent"):
        return SpeechMode.SILENT
    return SpeechMode(raw_mode)


def _load_single_source_movie_bible() -> tuple[
    dict[str, CharacterReferenceSpec],
    dict[str, MasterLocationSpec],
    list[ScreenplaySceneSpec],
    dict[str, str],
]:
    if not MOVIE_BIBLE_JSON_PATH.is_file():
        raise FileNotFoundError(f"Single-source bible JSON missing: {MOVIE_BIBLE_JSON_PATH}")
    raw = json.loads(MOVIE_BIBLE_JSON_PATH.read_text(encoding="utf-8"))

    characters: dict[str, CharacterReferenceSpec] = {}
    for key, c in raw["characters"].items():
        characters[key] = CharacterReferenceSpec(
            key=c["key"],
            name=c.get("name") or c["characterName"],
            look_ref_id=c["lookRefId"],
            age_and_era=c.get("ageAndEra") or c["ageEra"],
            wardrobe_and_design=c.get("wardrobeAndDesign") or c["wardrobeSummary"],
            voice_profile_id=c.get("voiceProfileId"),
            visual_descriptor=c.get("visualDescriptor", ""),
            name_aliases=tuple(c.get("nameAliases", [])),
        )

    locations: dict[str, MasterLocationSpec] = {}
    for key, loc in raw["locations"].items():
        locations[key] = MasterLocationSpec(
            key=loc["key"],
            canonical_room_ref=loc["canonicalRoomRef"],
            name=loc["name"],
            is_interior=bool(loc["isInterior"]),
            region=loc["region"],
            visual_anchor=loc.get("visualAnchor") or loc["architectureAndLighting"],
            canonical_props=tuple(loc.get("canonicalProps", [])),
        )

    scenes: list[ScreenplaySceneSpec] = []
    for s in raw["scenes"]:
        raw_beats = s.get("scriptBeats") or ()
        parsed_beats = tuple(
            ScriptBeatSpec(
                beat_id=str(b["beatId"]),
                speaker_id=str(b["speakerId"]).strip() if b.get("speakerId") else None,
                speech_mode=_map_json_dialogue_mode(b.get("speechMode")),
                line=str(b["line"]) if b.get("line") is not None else None,
                action=str(b.get("action") or ""),
                cutaway_tier=(
                    CutawayTier(str(b["cutawayTier"]))
                    if b.get("cutawayTier") in (CutawayTier.CORE.value, CutawayTier.OPTIONAL_MOTIF.value)
                    else CutawayTier.CORE
                ),
                say_see_trigger=str(b["saySeeTrigger"]) if b.get("saySeeTrigger") else None,
                bridge_purpose=str(b["bridgePurpose"]) if b.get("bridgePurpose") else None,
                reference_highlight_ref=(
                    str(b["referenceHighlightRef"]) if b.get("referenceHighlightRef") else None
                ),
                three_stage_arc=str(b["threeStageArc"]) if b.get("threeStageArc") else None,
            )
            for b in raw_beats
            if isinstance(b, Mapping) and b.get("beatId")
        )
        raw_pacing = str(s.get("scenePacingMode") or ScenePacingMode.STANDARD_DIALOGUE.value)
        pacing_mode = (
            ScenePacingMode(raw_pacing)
            if raw_pacing in {m.value for m in ScenePacingMode}
            else ScenePacingMode.STANDARD_DIALOGUE
        )
        scenes.append(
            ScreenplaySceneSpec(
                scene_number=int(s["sceneNumber"]),
                act=s["act"],
                pages=s["pages"],
                slugline=s["slugline"],
                location_key=s["locationKey"],
                era=s["era"],
                title=s["title"],
                character_keys=tuple(s.get("characterKeys", [])),
                establishing_beat=s["establishingBeat"],
                staging_action_beat=s["stagingActionBeat"],
                insert_prop_detail=s["insertPropDetail"],
                dialogue_speaker_key=s.get("dialogueSpeakerKey") or s.get("dialogueSpeakerId"),
                dialogue_mode=_map_json_dialogue_mode(s.get("dialogueMode")),
                dialogue_line=s.get("dialogueLine"),
                closing_beat=s.get("closingBeat") or s.get("closingCoda"),
                script_beats=parsed_beats,
                scene_pacing_mode=pacing_mode,
            )
        )

    extra_aliases: dict[str, str] = {}
    raw_extra = raw.get("extraCharacterAliases", {})
    if isinstance(raw_extra, Mapping):
        for alias, desc in raw_extra.items():
            extra_aliases[str(alias)] = str(desc)
    elif isinstance(raw_extra, list):
        for item in raw_extra:
            if isinstance(item, Mapping):
                desc = str(item.get("visualDescriptor", "")).strip()
                for alias in item.get("aliases", []):
                    if str(alias).strip() and desc:
                        extra_aliases[str(alias).strip()] = desc

    return characters, locations, scenes, extra_aliases


def _load_reference_manifest() -> dict[str, Any]:
    if not REFERENCE_MANIFEST_JSON_PATH.is_file():
        raise FileNotFoundError(
            f"Reference manifest JSON missing: {REFERENCE_MANIFEST_JSON_PATH}"
        )
    return json.loads(REFERENCE_MANIFEST_JSON_PATH.read_text(encoding="utf-8"))


(
    CHARACTER_REFERENCE_BIBLE,
    MASTER_LOCATION_BIBLE,
    SCREENPLAY_135_SCENES,
    EXTRA_CHARACTER_ALIASES,
) = _load_single_source_movie_bible()

REFERENCE_MANIFEST: dict[str, Any] = _load_reference_manifest()

_LOOK_REF_TO_CHARACTER: dict[str, CharacterReferenceSpec] = {
    spec.look_ref_id: spec for spec in CHARACTER_REFERENCE_BIBLE.values()
}
for _legacy_ref, _char_key in (
    ("char-freddie-1981-summer", "freddie_barrio"),
    ("look-alfredo-freddie-flores-01", "freddie_barrio"),
    ("fh-freddie-full-arms-01", "freddie_barrio"),
    ("char-irene-1981-travel", "irene"),
    ("look-irene-flores-01", "irene"),
    ("char-lorene-1981", "lorene"),
    ("look-lorene-flores-01", "lorene"),
    ("char-esperanza-1981", "esperanza"),
    ("look-esperanza-flores-01", "esperanza"),
):
    if _char_key in CHARACTER_REFERENCE_BIBLE:
        _LOOK_REF_TO_CHARACTER[_legacy_ref] = CHARACTER_REFERENCE_BIBLE[_char_key]


def _escape_regex(literal: str) -> str:
    return re.escape(literal)


def get_short_cast_label(spec: CharacterReferenceSpec) -> str:
    quoted = re.search(r"['\"]([^'\"]+)['\"]", spec.name)
    if quoted and quoted.group(1).strip():
        return quoted.group(1).strip()
    single_word = [
        a.strip()
        for a in spec.name_aliases
        if a.strip() and " " not in a.strip() and "." not in a.strip()
    ]
    if single_word:
        return single_word[0]
    cleaned = re.sub(r"\([^)]*\)", "", spec.name).strip()
    return cleaned.split()[0] if cleaned else spec.key


def format_cast_visuals_line(character_look_refs: Sequence[str] = ()) -> str:
    """Resolves ``character_look_refs`` into a single concise ``Cast visuals:`` clause once per cut."""
    if not character_look_refs:
        return ""
    seen_keys: set[str] = set()
    entries: list[str] = []
    for ref_id in character_look_refs:
        spec = _LOOK_REF_TO_CHARACTER.get(ref_id)
        if spec is None or spec.key in seen_keys:
            continue
        seen_keys.add(spec.key)
        label = get_short_cast_label(spec)
        descriptor = (
            spec.visual_descriptor.strip()
            if spec.visual_descriptor and spec.visual_descriptor.strip()
            else f"{spec.age_and_era} ({spec.wardrobe_and_design})"
        )
        entries.append(f"{label} = {descriptor}")
    if not entries:
        return ""
    return f"Cast visuals: {'; '.join(entries)}."


def expand_bare_character_names(
    text: str, character_look_refs: Sequence[str] = ()
) -> str:
    """Legacy helper retained for direct callers; v1.3.0 ``compile_15s_cut_prompt`` uses ``format_cast_visuals_line``."""
    if not text or not text.strip():
        return text

    active_specs = [
        _LOOK_REF_TO_CHARACTER[ref]
        for ref in character_look_refs
        if ref in _LOOK_REF_TO_CHARACTER
    ]
    active_keys = {s.key for s in active_specs}
    ordered_specs = active_specs + [
        s for s in CHARACTER_REFERENCE_BIBLE.values() if s.key not in active_keys
    ]

    alias_pairs: list[tuple[str, str]] = []
    seen_lower: set[str] = set()

    for spec in ordered_specs:
        descriptor = (
            spec.visual_descriptor.strip()
            if spec.visual_descriptor
            else f"{spec.age_and_era} ({spec.wardrobe_and_design})"
        )
        for alias in spec.name_aliases:
            trimmed = alias.strip()
            if not trimmed or trimmed.lower() in seen_lower:
                continue
            seen_lower.add(trimmed.lower())
            alias_pairs.append((trimmed, descriptor))

    for alias, desc in EXTRA_CHARACTER_ALIASES.items():
        trimmed = alias.strip()
        if not trimmed or trimmed.lower() in seen_lower:
            continue
        seen_lower.add(trimmed.lower())
        alias_pairs.append((trimmed, desc))

    alias_pairs.sort(key=lambda pair: len(pair[0]), reverse=True)

    output = text
    for alias, descriptor in alias_pairs:
        possessive_pat = re.compile(
            rf"(?<![A-Za-z0-9_-]){_escape_regex(alias)}(?:'s|\u2019s)(?![A-Za-z0-9_-])"
        )
        output = possessive_pat.sub(f"{descriptor}'s", output)

        bare_pat = re.compile(
            rf"(?<![A-Za-z0-9_-]){_escape_regex(alias)}(?![A-Za-z0-9_-])"
        )
        output = bare_pat.sub(descriptor, output)

    return output


def _extract_manifest_file_path(entry: Any, fallback: str) -> str:
    if isinstance(entry, str) and entry.strip():
        return entry.strip()
    if isinstance(entry, Mapping):
        fp = entry.get("filePath")
        if isinstance(fp, str) and fp.strip():
            return fp.strip()
    return fallback


def resolve_cut_reference_files(
    scene_or_cut: int | CutAnimationSpec,
    cut_or_scene: CutAnimationSpec | int = 1,
    *,
    drive_root: str | None = None,
    codec: str = "prores_lt",
) -> dict[str, Any]:
    """Maps symbolic room, character, prop, and keyframe IDs to real PNG/JPG and SC_NNN paths."""
    if isinstance(scene_or_cut, CutAnimationSpec):
        cut = scene_or_cut
        scene_number = int(cut_or_scene)  # type: ignore[arg-type]
    else:
        scene_number = int(scene_or_cut)
        if not isinstance(cut_or_scene, CutAnimationSpec):
            raise TypeError("Expected CutAnimationSpec in resolve_cut_reference_files")
        cut = cut_or_scene
    pad3 = f"{scene_number:03d}"
    scene_dir = f"scene_{pad3}"
    sc_folder = f"SC_{pad3}"
    droot = _sanitize_drive_root(
        drive_root or os.environ.get("FLORES_DRIVE_ROOT") or "production_drive",
        "production_drive",
    ).rstrip("/")
    clip_ext = ".mp4" if codec == "h264" else ".mov"

    def _apply_tpl(tpl: str) -> str:
        out = (
            tpl.replace("{driveRoot}", droot)
            .replace("{scFolder}", sc_folder)
            .replace("{sceneDir}", scene_dir)
            .replace("{cutId}", cut.cut_id)
        )
        if droot != "production_drive" and out.startswith("production_drive/"):
            out = f"{droot}/{out[len('production_drive/'):]}"
        return out

    rooms_map: Mapping[str, Any] = REFERENCE_MANIFEST.get("rooms", {})
    chars_map: Mapping[str, Any] = REFERENCE_MANIFEST.get("characters", {})
    props_map: Mapping[str, Any] = REFERENCE_MANIFEST.get("props", {})
    keyframes_map: Mapping[str, Any] = REFERENCE_MANIFEST.get("keyframes", {})
    kf_tpl: str = REFERENCE_MANIFEST.get(
        "keyframePathTemplate", "production_drive/{scFolder}/02_KEYFRAMES/{cutId}.png"
    )
    clip_tpl: str = REFERENCE_MANIFEST.get(
        "clipPathTemplate", "production_drive/{scFolder}/03_RAW_15S_4K_ROLLS/{cutId}.mov"
    )

    room_file = _extract_manifest_file_path(
        rooms_map.get(cut.canonical_room_ref),
        f"public/references/rooms/{cut.canonical_room_ref}.png",
    )
    char_files = [
        {
            "refId": ref_id,
            "filePath": _extract_manifest_file_path(
                chars_map.get(ref_id),
                f"public/references/characters/{ref_id}.png",
            ),
        }
        for ref_id in cut.character_look_refs
    ]
    prop_files = [
        {
            "refId": ref_id,
            "filePath": _extract_manifest_file_path(
                props_map.get(ref_id),
                f"public/references/props/{ref_id}.png",
            ),
        }
        for ref_id in cut.canonical_prop_refs
    ]
    explicit_kf = keyframes_map.get(cut.single_keyframe_ref)
    if explicit_kf is not None:
        keyframe_file = _apply_tpl(
            _extract_manifest_file_path(explicit_kf, _apply_tpl(kf_tpl))
        )
    else:
        keyframe_file = _apply_tpl(kf_tpl)
    clip_file = re.sub(r"\.(mov|mp4)$", clip_ext, _apply_tpl(clip_tpl), flags=re.IGNORECASE)
    stage1_refs = [room_file] + [c["filePath"] for c in char_files] + [
        p["filePath"] for p in prop_files
    ]
    char_path_list = [c["filePath"] for c in char_files]
    prop_path_list = [p["filePath"] for p in prop_files]
    return {
        "sceneDir": scene_dir,
        "scene_dir": scene_dir,
        "scFolder": sc_folder,
        "sc_folder": sc_folder,
        "roomRefId": cut.canonical_room_ref,
        "room_ref_id": cut.canonical_room_ref,
        "roomFilePath": room_file,
        "room_file_path": room_file,
        "characterFilePaths": char_path_list,
        "character_file_paths": char_path_list,
        "propFilePaths": prop_path_list,
        "prop_file_paths": prop_path_list,
        "characterEntries": char_files,
        "propEntries": prop_files,
        "keyframeRefId": cut.single_keyframe_ref,
        "keyframe_ref_id": cut.single_keyframe_ref,
        "keyframeFilePath": keyframe_file,
        "keyframe_file_path": keyframe_file,
        "renderedClipFilePath": clip_file,
        "rendered_clip_file_path": clip_file,
        "stage1ReferenceBundle": stage1_refs,
        "stage1_reference_bundle": stage1_refs,
    }


# ---------------------------------------------------------------------------
# Preserved 17-cut Scene 001 Pilot & Non-Cut-In Clamped Active Scene 001
# ---------------------------------------------------------------------------

LEGACY_SCENE_01_17_CUTS: tuple[CutAnimationSpec, ...] = (
    CutAnimationSpec(
        cut_id="00",
        label="Establishing Bedroom Geography",
        single_keyframe_ref="fh-bed-00-start",
        action_prompt=(
            "Locked wide interior shot of Freddie seated at his wooden drafting desk in his 1981 Santa Amelia bedroom, "
            "hunched over heavy drawing paper while holding a stick of vine charcoal."
        ),
        framing_lens="24mm",
        shot_scale=ShotScale.WIDE,
        composition="establishing_wide",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Frame 0 shows Freddie seated at desk with charcoal already in right hand and paper taped flat.",
        depth_staging=DepthStagingSpec(
            foreground="Three-quarter bed corner and brown paper grocery sack near frame-left.",
            midground="Freddie at wooden desk under warm July afternoon window light.",
            background="Unplugged wall-mounted A/C unit with coiled cord and closed closet door.",
        ),
        timed_beats=(
            TimedActionBeat("0.0s-5.0s", "Freddie leans over the drawing sheet studying his own left knuckles."),
            TimedActionBeat("5.0s-10.0s", "He flexes his left fingers slowly as anatomy reference."),
            TimedActionBeat("10.0s-15.0s", "He lowers the vine charcoal tip cleanly onto the lower sketch margin."),
        ),
        micro_acting_note="Congested shallow breathing, focused brow furrow.",
        recommended_cel_cadence=CelCadence.TWOS_12IN24,
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=("char-freddie-1981-summer",),
        canonical_prop_refs=("prop-charcoal-sketch-pad", "prop-kleenex-box"),
    ),
    CutAnimationSpec(
        cut_id="01",
        label="Vine Charcoal Hovering Over Forearm Sketch",
        single_keyframe_ref="fh-bed-01-start",
        action_prompt=(
            "Locked close-up on Freddie's hand holding vine charcoal poised above stark black-and-white forearm sketches "
            "already drawn on heavy paper."
        ),
        framing_lens="65mm",
        shot_scale=ShotScale.CLOSE_UP,
        composition="tactile_insert",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Frame 0 already contains the finished charcoal forearm and tool drawings on paper.",
        depth_staging=DepthStagingSpec(
            foreground="Charcoal-stained right thumb and vine stick.",
            midground="Crowded charcoal forearm and tool studies on heavy toothy paper.",
            background="Warm scarred wood desk edge.",
        ),
        timed_beats=(
            TimedActionBeat("0.0s-6.0s", "Charcoal tip hovers above a drawn wrist tendon."),
            TimedActionBeat("6.0s-15.0s", "Hand shades two crisp dark contour strokes without writing any letters."),
        ),
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=("char-freddie-1981-summer",),
        canonical_prop_refs=("prop-charcoal-sketch-pad",),
    ),
    CutAnimationSpec(
        cut_id="02",
        label="Studying Own Left Knuckles at Desk",
        single_keyframe_ref="fh-bed-02-start",
        action_prompt=(
            "Locked medium-close shot of Freddie squinting at his raised left hand beside his drawing board, "
            "pink congested nose wrinkling slightly."
        ),
        framing_lens="50mm",
        shot_scale=ShotScale.MEDIUM_CLOSE,
        composition="single",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Frame 0 shows Freddie chest-up with left hand raised near shoulder height.",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=("char-freddie-1981-summer",),
        canonical_prop_refs=("prop-charcoal-sketch-pad",),
    ),
    CutAnimationSpec(
        cut_id="03",
        label="Frowning at Stiff Drawn Joint",
        single_keyframe_ref="fh-bed-03-start",
        action_prompt=(
            "Locked medium shot of Freddie sketching a quick knuckle line on his taped drawing pad, "
            "frowning, and reaching for his gray kneaded eraser."
        ),
        framing_lens="35mm",
        shot_scale=ShotScale.MEDIUM,
        composition="single",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Frame 0 shows gray kneaded eraser resting beside the Kleenex box within arm's reach.",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=("char-freddie-1981-summer",),
        canonical_prop_refs=("prop-charcoal-sketch-pad", "prop-kneaded-eraser"),
    ),
    CutAnimationSpec(
        cut_id="04",
        label="Kneaded Eraser Scrubbing Out Knuckles",
        single_keyframe_ref="fh-bed-04-start",
        action_prompt=(
            "Locked close-up of Freddie's fingers scrubbing gray kneaded rubber across the charcoal knuckle lines "
            "and lifting the eraser cleanly off-frame top-right still gripped in his hand."
        ),
        framing_lens="65mm",
        shot_scale=ShotScale.CLOSE_UP,
        composition="tactile_insert",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="Frame 0 shows kneaded rubber pressed directly onto smudged charcoal joint.",
        exit_or_entry_vector="exit_top_right_in_hand",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=("char-freddie-1981-summer",),
        canonical_prop_refs=("prop-charcoal-sketch-pad", "prop-kneaded-eraser"),
    ),
    CutAnimationSpec(
        cut_id="05",
        label="Sudden Summer Cold Sneeze & Tissue Toss",
        single_keyframe_ref="fh-bed-05-start",
        action_prompt=(
            "Locked medium shot of Freddie ambushed by a sudden sneeze at his desk, plucking a white tissue from the box, "
            "wiping his pink nose, and tossing the crumpled ball downward off-frame bottom-left."
        ),
        framing_lens="35mm",
        shot_scale=ShotScale.MEDIUM,
        composition="single",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="Frame 0 shows tissue box on desk corner with white tissue sheet peeking up.",
        exit_or_entry_vector="exit_bottom_left_arc",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=("char-freddie-1981-summer",),
        canonical_prop_refs=("prop-kleenex-box",),
    ),
    CutAnimationSpec(
        cut_id="06",
        label="Crumpled Tissue Landing Beside Grocery Sack",
        single_keyframe_ref="fh-bed-06-start",
        action_prompt=(
            "Locked medium-wide low floor shot beside Freddie's three-quarter bed as a crumpled white tissue arcs in "
            "from off-screen top-right under gravity and settles beside the brown paper grocery sack."
        ),
        framing_lens="28mm",
        shot_scale=ShotScale.MEDIUM_WIDE,
        composition="environmental_cutaway",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.ENTER_FROM_OFFSCREEN,
        frame0_plate_rule="Frame 0 floor beside brown grocery sack is clear of the incoming tissue ball.",
        exit_or_entry_vector="enter_top_right_ballistic",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=(),
        canonical_prop_refs=("prop-grocery-kleenex-sack",),
    ),
    CutAnimationSpec(
        cut_id="07",
        label="Open Bedroom Window Shimmering July Heat (VO 1)",
        single_keyframe_ref="fh-bed-07-start",
        action_prompt=(
            "Locked medium-close shot framed past the desk corner onto the open bedroom window screen where "
            "bright July Santa Amelia sunlight shimmers across stucco rooftops outside."
        ),
        spoken_line=(
            "If you've never spent July in Santa Amelia, California, with a summer head cold and the air conditioner unplugged, "
            "take my word for it: you don't breathe air, you chew it."
        ),
        speech_mode=SpeechMode.OFFSCREEN_VOICEOVER,
        voice_profile_id="freddie_17_congested",
        framing_lens="50mm",
        shot_scale=ShotScale.MEDIUM_CLOSE,
        composition="environmental_cutaway",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="Frame 0 frames strictly past the desk chair so no empty chair contradiction is visible.",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=(),
        canonical_prop_refs=("prop-open-window-screen",),
        cutaway_tier=CutawayTier.OPTIONAL_MOTIF,
        say_see_trigger="spent July in Santa Amelia, California ... you don't breathe air, you chew it",
        bridge_purpose="Say-see environmental VO bridge illustrating oppressive Santa Amelia July heat outside the open window screen while excluding the occupied desk chair.",
        reference_highlight_ref="fh-window-pov-01",
        editorial_lens=EditorialLens.JUNO,
    ),
    CutAnimationSpec(
        cut_id="08",
        label="Unplugged Wall Air Conditioner Coiled Cord (VO 2)",
        single_keyframe_ref="fh-bed-08-start",
        action_prompt=(
            "Locked medium shot of the wall-mounted beige air conditioner switched off with its power cord coiled neatly "
            "around the unplugged three-prong plug against the bedroom wall."
        ),
        spoken_line="Even healthy, air conditioning stuffs me right up.",
        speech_mode=SpeechMode.OFFSCREEN_VOICEOVER,
        voice_profile_id="freddie_17_congested",
        framing_lens="35mm",
        shot_scale=ShotScale.MEDIUM,
        composition="environmental_cutaway",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="Frame 0 shows A/C rotary dial at OFF and cord wrapped neatly around wall hook.",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=(),
        canonical_prop_refs=("prop-unplugged-wall-ac",),
        cutaway_tier=CutawayTier.OPTIONAL_MOTIF,
        say_see_trigger="the air conditioner unplugged ... air conditioning stuffs me right up",
        bridge_purpose="Say-see environmental VO bridge visually verifying the unplugged wall A/C cord.",
        reference_highlight_ref="fh-wall-ac-unplugged-01",
        editorial_lens=EditorialLens.JUNO,
    ),
    CutAnimationSpec(
        cut_id="09",
        label="Nightstand Row of Cold Medicine Bottles (VO 3)",
        single_keyframe_ref="fh-bed-09-start",
        action_prompt=(
            "Locked close-up of three amber pharmacy bottles and nasal spray standing beside a water glass on the bedroom "
            "wooden nightstand in warm late-afternoon light."
        ),
        spoken_line="Mom says bad sinuses are the one heirloom the Flores family brought intact across the border.",
        speech_mode=SpeechMode.OFFSCREEN_VOICEOVER,
        voice_profile_id="freddie_17_congested",
        framing_lens="65mm",
        shot_scale=ShotScale.CLOSE_UP,
        composition="tactile_insert",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="Frame 0 shows three amber medicine bottles aligned beside half-full glass of water.",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=(),
        canonical_prop_refs=("prop-nightstand-meds",),
        cutaway_tier=CutawayTier.OPTIONAL_MOTIF,
        say_see_trigger="bad sinuses are the one heirloom the Flores family brought intact",
        bridge_purpose="Grave of the Fireflies domestic object bridge pairing amber pharmacy bottles with family memory.",
        reference_highlight_ref="prop-nightstand-meds",
        editorial_lens=EditorialLens.GRAVE_OF_THE_FIREFLIES,
    ),
    CutAnimationSpec(
        cut_id="10A",
        label="Freddie Listening Toward Open Bedroom Doorway",
        single_keyframe_ref="fh-bed-10a-start",
        action_prompt=(
            "Locked medium-wide shot of Freddie turning his head at his desk toward his open bedroom doorway as lively "
            "household bustle echoes down the hallway."
        ),
        framing_lens="28mm",
        shot_scale=ShotScale.MEDIUM_WIDE,
        composition="single",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Frame 0 shows Freddie seated in three-quarter profile with charcoal held calmly.",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=("char-freddie-1981-summer",),
        canonical_prop_refs=("prop-charcoal-sketch-pad",),
    ),
    CutAnimationSpec(
        cut_id="10B",
        label="Irene Calling Down Hallway in Navy Travel Suit",
        single_keyframe_ref="fh-hall-10b-start",
        action_prompt=(
            "Locked wide hallway shot of Irene in her Sunday navy travel suit stepping briskly past the hallway telephone "
            "table while calling toward the sisters' open bedroom door."
        ),
        spoken_line="Lorene! Leave the Snoopy! Your Aunt Matilda is dying, we're not opening a toy store in Mexico City!",
        speech_mode=SpeechMode.ONSCREEN_LIP_SYNC,
        voice_profile_id="irene_40s_mother",
        framing_lens="24mm",
        shot_scale=ShotScale.WIDE,
        composition="single",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Frame 0 shows clean polished hallway floor and Irene holding leather purse with rosary case.",
        canonical_room_ref="fh-hallway-4walls-01",
        character_look_refs=("char-irene-1981-travel",),
        canonical_prop_refs=("prop-irene-rosary-purse",),
    ),
    CutAnimationSpec(
        cut_id="10C",
        label="Family Tabby Cat Trotting Past Hallway Threshold",
        single_keyframe_ref="fh-hall-10c-start",
        action_prompt=(
            "Locked close-up near the hallway baseboard threshold as the family tabby cat trots briskly left-to-right "
            "and exits completely off-frame right."
        ),
        framing_lens="65mm",
        shot_scale=ShotScale.CLOSE_UP,
        composition="environmental_cutaway",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="Frame 0 shows clean indoor baseboard and hardwood floor with zero outdoor debris.",
        exit_or_entry_vector="exit_right_clean",
        canonical_room_ref="fh-hallway-4walls-01",
        character_look_refs=(),
        canonical_prop_refs=(),
        cutaway_tier=CutawayTier.OPTIONAL_MOTIF,
        say_see_trigger="Hallway acoustic call-and-response spatial bridge between Irene and the sisters' bedroom",
        bridge_purpose="Spatial breathing pillow shot bridging hallway doorway geography via complete feline left-to-right exit.",
        reference_highlight_ref="fh-hallway-4walls-01",
        editorial_lens=EditorialLens.GRAVE_OF_THE_FIREFLIES,
    ),
    CutAnimationSpec(
        cut_id="10D",
        label="Lorene Hand-Puppeting Aviator Plush in Hallway Doorway",
        single_keyframe_ref="fh-hall-10d-start",
        action_prompt=(
            "Locked medium shot in the hallway doorway as Lorene holds up a small white plush beagle wearing tiny "
            "brown leatherette pilot goggles, banking it cleanly in her hand in pretend flight."
        ),
        framing_lens="35mm",
        shot_scale=ShotScale.MEDIUM,
        composition="single",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.HAND_PUPPETED_ARC,
        frame0_plate_rule="Frame 0 shows Lorene gripping the goggled white plush dog securely in her right hand.",
        canonical_room_ref="fh-hallway-4walls-01",
        character_look_refs=("look-lorene-12-travel-01",),
        canonical_prop_refs=("prop-aviator-plush-dog",),
    ),
    CutAnimationSpec(
        cut_id="11A",
        label="Lorene & Esperanza Packing Open Vinyl Suitcase in Sisters' Room",
        single_keyframe_ref="fh-sis-11a-start",
        action_prompt=(
            "Locked wide two-shot of the sisters' shared bedroom with an open vinyl suitcase split across twin beds "
            "as Esperanza folds church dresses neatly while her silver charm bracelet glints and Lorene holds up her "
            "goggled white plush beagle to answer her mother."
        ),
        spoken_line="Just the pilot one, Mama! He's got goggles, he likes airplanes!",
        speech_mode=SpeechMode.ONSCREEN_LIP_SYNC,
        voice_profile_id="lorene_12_sister",
        framing_lens="24mm",
        shot_scale=ShotScale.WIDE,
        composition="two_shot",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
        frame0_plate_rule="Frame 0 shows twin beds, Esperanza and Lorene beside the open suitcase, highway patrol poster on left wall, and plush dogs lined on right bed.",
        canonical_room_ref="fh-sisters-room-4walls-01",
        character_look_refs=("look-lorene-12-travel-01", "look-esperanza-14-travel-01"),
        canonical_prop_refs=("prop-vinyl-suitcase", "prop-aviator-plush-dog"),
    ),
    CutAnimationSpec(
        cut_id="11B",
        label="Lorene Tucking Goggled Plush Dog Into Suitcase",
        single_keyframe_ref="fh-sis-11b-start",
        action_prompt=(
            "Locked medium-close shot of Lorene adjusting tiny brown pilot goggles on her white plush dog, "
            "lifting it cleanly from the bed and stepping off-frame top-right with it."
        ),
        framing_lens="50mm",
        shot_scale=ShotScale.MEDIUM_CLOSE,
        composition="single",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        frame0_plate_rule="Frame 0 shows Lorene waist-up beside the open suitcase holding the goggled plush dog.",
        exit_or_entry_vector="exit_top_right_in_hand",
        canonical_room_ref="fh-sisters-room-4walls-01",
        character_look_refs=("char-lorene-1981",),
        canonical_prop_refs=("prop-aviator-plush-dog", "prop-vinyl-suitcase"),
    ),
    CutAnimationSpec(
        cut_id="12",
        label="Freddie Smiling Back at Completed Margin Sketch (VO 4)",
        single_keyframe_ref="fh-bed-12-start",
        action_prompt=(
            "Locked medium shot of Freddie back at his bedroom desk, mouth twitching in an affectionate half-smile "
            "as he rests his vine charcoal beside the pre-lettered bottom margin of his forearm drawing."
        ),
        spoken_line=(
            "Hands were my hangup. Back in June, before summer vacation let out over at Santa Amelia High, "
            "Mr. Landesman caught me erasing the same set of knuckles six times..."
        ),
        speech_mode=SpeechMode.OFFSCREEN_VOICEOVER,
        voice_profile_id="freddie_17_congested",
        framing_lens="35mm",
        shot_scale=ShotScale.MEDIUM,
        composition="single",
        is_interior=True,
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule="Frame 0 already shows block margin lettering pre-printed on the bottom edge of the paper.",
        canonical_room_ref="fh-bedroom-4walls-01",
        character_look_refs=("char-freddie-1981-summer",),
        canonical_prop_refs=("prop-charcoal-sketch-pad",),
    ),
)

_NON_CUTIN_OVERRIDES_S01: dict[str, tuple[ShotScale, str, str, str]] = {
    "01": (
        ShotScale.MEDIUM_WIDE,
        "28mm",
        "single",
        (
            "Locked medium-wide waist-up shot of Freddie leaning over his taped drawing board with both arms and "
            "charcoal-stained hands clearly in frame, shading two dark forearm tendon strokes on the pre-drawn sheet."
        ),
    ),
    "04": (
        ShotScale.MEDIUM_CLOSE,
        "50mm",
        "single",
        (
            "Locked medium-close chest-up shot of Freddie keeping full arms and drawing pad in frame as he scrubs "
            "gray kneaded rubber over a sketched knuckle joint and lifts his hand cleanly off-frame top-right."
        ),
    ),
    "09": (
        ShotScale.MEDIUM_CLOSE,
        "50mm",
        "environmental_cutaway",
        (
            "Locked medium-close shot of the bedroom wooden nightstand and lamp beside the bed head, showing three amber "
            "pharmacy bottles, nasal spray, and a water glass in warm late-afternoon light."
        ),
    ),
    "10C": (
        ShotScale.MEDIUM_WIDE,
        "28mm",
        "environmental_cutaway",
        (
            "Locked medium-wide low hallway shot showing polished hardwood and bedroom doorframes as the family tabby cat "
            "trots briskly left-to-right and exits completely off-frame right."
        ),
    ),
}


def get_scene_01_cuts(allow_cut_ins: bool = False) -> tuple[CutAnimationSpec, ...]:
    if allow_cut_ins:
        return LEGACY_SCENE_01_17_CUTS
    clamped: list[CutAnimationSpec] = []
    for cut in LEGACY_SCENE_01_17_CUTS:
        if cut.cut_id in _NON_CUTIN_OVERRIDES_S01:
            new_scale, new_lens, new_comp, new_prompt = _NON_CUTIN_OVERRIDES_S01[cut.cut_id]
            clamped.append(
                CutAnimationSpec(
                    **{
                        **asdict(cut),
                        "shot_scale": new_scale,
                        "framing_lens": new_lens,
                        "composition": new_comp,
                        "action_prompt": new_prompt,
                        "depth_staging": cut.depth_staging,
                        "timed_beats": cut.timed_beats,
                    }
                )
            )
        else:
            clamped.append(cut)
    return tuple(clamped)


SCENE_01_17_CUTS: tuple[CutAnimationSpec, ...] = get_scene_01_cuts(allow_cut_ins=False)


# ---------------------------------------------------------------------------
# Sanitizer, Continuity Auditor, Shot Compiler & 15s Prompt Validator
# ---------------------------------------------------------------------------

_HAZARD_REPLACEMENTS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\bwhip[\s-]?pans?(?:\s+to)?\b", re.I), "frames"),
    (re.compile(r"\b(?:camera\s+)?(?:pans?|panning)(?:\s+(?:across|to|left|right))?\b", re.I), "holds steady on"),
    (re.compile(r"\b(?:camera\s+)?(?:tilts?|tilting)(?:\s+(?:up|down))?\b", re.I), "angles"),
    (re.compile(r"\bpull(?:s|ing)?[\s-]?back\b", re.I), "framing wide on"),
    (re.compile(r"\bpush(?:es|ing)?[\s-]?in\b", re.I), "holding steady on"),
    (re.compile(r"\b(?:zooms?|zooming)(?:\s+(?:in|out))?\b", re.I), "holding focus"),
    (re.compile(r"\b(?:track(?:s|ing)?|crane)\s+shot\b", re.I), "locked static framing"),
    (re.compile(r"\bdolly(?:ing)?\b", re.I), "static tripod"),
    (re.compile(r"\b(?:dissolve\s+to|cross[\s-]?dissolve|smash\s+cut\s+to|match\s+cut\s+to|fade\s+to\s+black|fade\s+in|fade\s+out|wipe\s+to):?", re.I), ""),
    (re.compile(r"\b(?:writes?|writing|scribbles?|penciling|scrawls?|letters?\s+appear)\b([^.]{0,60})\b(?:words?|letters?|paper|page|margin|power\s+to\s+the\s+people)\b", re.I), "rests charcoal beside pre-printed layout details"),
    (re.compile(r"\bsnoopy\b", re.I), "vintage white plush beagle"),
    (re.compile(r"\berik\s+estrada\b", re.I), "vintage California highway-patrol poster hero"),
    (re.compile(r"\bchips\b", re.I), "highway patrol"),
    (re.compile(r"\b(?:(?:indoor\s+)?leaves?\s+blowing|blowing\s+leaves|autumn\s+leaves\s+drifting|snow\s+drifting\s+indoors|confetti\s+wind)\b", re.I), "still indoor air"),
    (re.compile(r"\bslowly\b", re.I), "steadily"),
    (re.compile(r"\bgently\b", re.I), "cleanly"),
    (re.compile(r"\blazily\b", re.I), "steadily"),
    (re.compile(r"\bcalmly\b", re.I), "steadily"),
    (re.compile(r"\bquietly\b", re.I), "silently"),
    (re.compile(r"\bsoftly\b", re.I), "lightly"),
    (re.compile(r"\bhovering\b", re.I), "poised"),
)


def sanitize_screenplay_text_for_locked_2d(raw: str) -> str:
    cleaned = raw
    for pat, repl in _HAZARD_REPLACEMENTS:
        cleaned = pat.sub(repl, cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned).strip()
    return cleaned


def _normalize_scale(scale: ShotScale | str) -> ShotScale:
    return scale if isinstance(scale, ShotScale) else ShotScale(str(scale))


def _normalize_speech_mode(mode: SpeechMode | str) -> SpeechMode:
    return mode if isinstance(mode, SpeechMode) else SpeechMode(str(mode))


def _normalize_cel_cadence(cadence: CelCadence | str) -> CelCadence:
    return cadence if isinstance(cadence, CelCadence) else CelCadence(str(cadence))


def audit_scene_continuity(cuts: Sequence[CutAnimationSpec]) -> dict[str, list[str]]:
    scale_warnings: list[str] = []
    voice_warnings: list[str] = []
    freddie_vo_profiles: set[str] = set()

    for idx in range(1, len(cuts)):
        prev_cut = cuts[idx - 1]
        curr_cut = cuts[idx]
        if (
            prev_cut.canonical_room_ref
            and prev_cut.canonical_room_ref == curr_cut.canonical_room_ref
            and _normalize_scale(prev_cut.shot_scale) == _normalize_scale(curr_cut.shot_scale)
        ):
            scale_warnings.append(
                f"Adjacent cuts {prev_cut.cut_id} -> {curr_cut.cut_id} in room "
                f"'{curr_cut.canonical_room_ref}' share identical shot_scale "
                f"'{_normalize_scale(curr_cut.shot_scale).value}' (20mm/30-degree jump-cut risk)."
            )

    for cut in cuts:
        mode = _normalize_speech_mode(cut.speech_mode)
        if mode != SpeechMode.SILENT and not cut.voice_profile_id:
            voice_warnings.append(
                f"Cut {cut.cut_id} has speech_mode={mode.value} without voice_profile_id."
            )
        if mode == SpeechMode.OFFSCREEN_VOICEOVER and cut.voice_profile_id:
            freddie_vo_profiles.add(cut.voice_profile_id)

    if len(freddie_vo_profiles) > 1:
        voice_warnings.append(
            f"Multiple conflicting narrator VO voice_profile_ids in same scene: {sorted(freddie_vo_profiles)}"
        )

    return {
        "scale_step_warnings": scale_warnings,
        "voice_profile_warnings": voice_warnings,
    }


def _pick_distinct_non_cutin_scale(
    desired: ShotScale, prev_scale: ShotScale | None, allow_cut_ins: bool
) -> ShotScale:
    scale = desired
    if not allow_cut_ins and scale in DISALLOWED_CUTIN_SCALES:
        scale = ShotScale.MEDIUM_CLOSE
    if prev_scale is not None and scale == prev_scale:
        fallback_order = (
            (ShotScale.MEDIUM_CLOSE, ShotScale.MEDIUM, ShotScale.MEDIUM_WIDE, ShotScale.WIDE)
            if scale != ShotScale.MEDIUM_CLOSE
            else (ShotScale.MEDIUM, ShotScale.MEDIUM_WIDE, ShotScale.WIDE)
        )
        for candidate in fallback_order:
            if candidate != prev_scale:
                return candidate
    return scale


def resolve_screenplay_scene(scene_query: int | str) -> ScreenplaySceneSpec:
    if isinstance(scene_query, int) or str(scene_query).strip().isdigit():
        num = int(str(scene_query).strip())
        for s in SCREENPLAY_135_SCENES:
            if s.scene_number == num:
                return s
        raise PipelineValidationError(f"Scene number {num} out of range 1..135.")
    q = str(scene_query).strip().lower()
    for s in SCREENPLAY_135_SCENES:
        if q in s.title.lower() or q in s.slugline.lower():
            return s
    raise PipelineValidationError(f"No screenplay scene matched query: {scene_query!r}")


def get_distinct_beat_speakers(beats: Sequence[ScriptBeatSpec]) -> list[str]:
    seen: set[str] = set()
    ordered: list[str] = []
    for b in beats:
        spk = (b.speaker_id or "").strip()
        if spk and b.line and b.line.strip() and b.speech_mode != SpeechMode.SILENT and spk not in seen:
            seen.add(spk)
            ordered.append(spk)
    return ordered


def resolve_default_plan_mode(scene: ScreenplaySceneSpec) -> PlanMode:
    return (
        PlanMode.COVERAGE_REELS
        if len(get_distinct_beat_speakers(scene.script_beats)) >= 2
        else PlanMode.INTERCUT_TIMELINE
    )


def synthesize_fallback_script_beats(scene: ScreenplaySceneSpec) -> tuple[ScriptBeatSpec, ...]:
    prefix = f"S{scene.scene_number:03d}"
    beats: list[ScriptBeatSpec] = [
        ScriptBeatSpec(
            beat_id=f"{prefix}-B01",
            speaker_id=None,
            speech_mode=SpeechMode.SILENT,
            line=None,
            action=scene.establishing_beat,
        )
    ]
    if scene.dialogue_line and scene.dialogue_mode != SpeechMode.SILENT:
        beats.append(
            ScriptBeatSpec(
                beat_id=f"{prefix}-B02",
                speaker_id=scene.dialogue_speaker_key or "freddie",
                speech_mode=scene.dialogue_mode,
                line=scene.dialogue_line,
                action=scene.staging_action_beat,
            )
        )
    else:
        beats.append(
            ScriptBeatSpec(
                beat_id=f"{prefix}-B02",
                speaker_id=None,
                speech_mode=SpeechMode.SILENT,
                line=None,
                action=f"{scene.staging_action_beat} {scene.insert_prop_detail}",
            )
        )
    if scene.closing_beat:
        beats.append(
            ScriptBeatSpec(
                beat_id=f"{prefix}-B03",
                speaker_id=None,
                speech_mode=SpeechMode.SILENT,
                line=None,
                action=scene.closing_beat,
            )
        )
    return tuple(beats)


def _count_spoken_words(text: str | None) -> int:
    if not text:
        return 0
    cleaned = re.sub(r"\([^)]*\)", " ", text).strip()
    return len(cleaned.split()) if cleaned else 0


def _split_long_line_into_chunks(line: str, max_words: int = 28) -> list[str]:
    if _count_spoken_words(line) <= max_words:
        return [line.strip()]
    sentences = [
        s.strip()
        for s in re.findall(r"[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$", line)
        if s.strip()
    ] or [line.strip()]
    chunks: list[str] = []
    acc: list[str] = []
    acc_words = 0
    for sent in sentences:
        sw = _count_spoken_words(sent)
        if sw > max_words:
            if acc:
                chunks.append(" ".join(acc))
                acc = []
                acc_words = 0
            tokens = sent.split()
            for i in range(0, len(tokens), max_words):
                chunks.append(" ".join(tokens[i : i + max_words]))
            continue
        if acc and acc_words + sw > max_words:
            chunks.append(" ".join(acc))
            acc = [sent]
            acc_words = sw
        else:
            acc.append(sent)
            acc_words += sw
    if acc:
        chunks.append(" ".join(acc))
    return chunks or [line.strip()]


def _resolve_character_spec_for_speaker(
    speaker_id: str, scene_character_keys: Sequence[str]
) -> CharacterReferenceSpec | None:
    for ck in scene_character_keys:
        spec = CHARACTER_REFERENCE_BIBLE.get(ck)
        if spec and (
            spec.voice_profile_id == speaker_id
            or spec.key == speaker_id
            or spec.key.startswith(f"{speaker_id}_")
        ):
            return spec
    if speaker_id in CHARACTER_REFERENCE_BIBLE:
        return CHARACTER_REFERENCE_BIBLE[speaker_id]
    for spec in CHARACTER_REFERENCE_BIBLE.values():
        if spec.voice_profile_id == speaker_id:
            return spec
    return None


def resolve_scene_pacing_mode(scene: ScreenplaySceneSpec) -> ScenePacingMode:
    if isinstance(scene.scene_pacing_mode, ScenePacingMode):
        return scene.scene_pacing_mode
    return ScenePacingMode.STANDARD_DIALOGUE


def resolve_scene_editorial_lens(scene: ScreenplaySceneSpec) -> EditorialLens:
    pacing = resolve_scene_pacing_mode(scene)
    if pacing in (ScenePacingMode.CRISIS_MONTAGE, ScenePacingMode.CONTEMPLATIVE_HOLD):
        return EditorialLens.GRAVE_OF_THE_FIREFLIES
    grief_text = f"{scene.title} {scene.establishing_beat} {scene.insert_prop_detail}".lower()
    if re.search(
        r"\b(?:grief|funeral|cemetery|mourning|untouched|captain's\s+chair|memorial|crash|empty\s+house|torn\s+charcoal)\b",
        grief_text,
    ):
        return EditorialLens.GRAVE_OF_THE_FIREFLIES
    return EditorialLens.JUNO


def get_pacing_duration_bounds_sec(mode: ScenePacingMode) -> tuple[float, float]:
    if mode in (ScenePacingMode.CRISIS_MONTAGE, ScenePacingMode.SPREE_MONTAGE):
        return (1.5, 3.5)
    if mode == ScenePacingMode.CONTEMPLATIVE_HOLD:
        return (8.0, 14.5)
    return (2.5, 6.5)


def compile_scene_coverage_reels_and_edl(
    scene_query: int | str,
    allow_cut_ins: bool = False,
    *,
    default_motion_tighten: float = 1.08,
    default_cel_cadence: CelCadence = CelCadence.TWOS_12IN24,
) -> dict[str, Any]:
    """Compiles COVERAGE_REELS (3-stage 15s raw rolls + multi-slice 1/24s edl.json with 6-12f handles)."""
    _ = allow_cut_ins  # COVERAGE_REELS always clamps to non-cut-in scales (24mm/28mm/35mm/50mm)
    scene = resolve_screenplay_scene(scene_query)
    loc = MASTER_LOCATION_BIBLE[scene.location_key]
    pad3 = f"{scene.scene_number:03d}"
    prefix = f"S{pad3}"
    pacing_mode = resolve_scene_pacing_mode(scene)
    editorial_lens = resolve_scene_editorial_lens(scene)
    min_slice_sec, max_slice_sec = get_pacing_duration_bounds_sec(pacing_mode)
    effective_beats = (
        scene.script_beats if scene.script_beats else synthesize_fallback_script_beats(scene)
    )
    distinct_speakers = get_distinct_beat_speakers(effective_beats)
    scene_look_refs = tuple(
        CHARACTER_REFERENCE_BIBLE[k].look_ref_id
        for k in scene.character_keys
        if k in CHARACTER_REFERENCE_BIBLE
    )

    all_reel_cuts: list[CutAnimationSpec] = []
    next_global_clip_idx = 0
    head_handle_sec = snap_to_frame_24(6.0 / 24.0)  # 0.25s = 6 frames
    tail_limit_sec = snap_to_frame_24(14.75)  # >= 6 frames tail handle inside 15.0s take
    gap_pad_sec = snap_to_frame_24(6.0 / 24.0)

    # 1. Wide Master Reel (locked 24mm 15s 3-stage anchor + stepped crisis/motif plates when needed)
    master_reel_id = f"{prefix}-REEL-MASTER"
    master_comp = (
        "group_tableau"
        if len(scene.character_keys) >= 3
        else ("two_shot" if len(scene.character_keys) == 2 else "shared_depth_frame")
    )
    est_clean = sanitize_screenplay_text_for_locked_2d(scene.establishing_beat)
    act_clean = sanitize_screenplay_text_for_locked_2d(scene.staging_action_beat)
    prop_clean = sanitize_screenplay_text_for_locked_2d(scene.insert_prop_detail)
    master_arc = (
        "Stage 1 (0.0s-5.0s, 6f head handle): room geography settles -> "
        "Stage 2 (5.0s-10.0s): spatial blocking shift across depth planes -> "
        "Stage 3 (10.0s-15.0s, 6f tail handle): sustained room hold for clean match-on-action cutting"
    )

    master_clips: list[dict[str, Any]] = []
    master_clip_id = f"{prefix}-MASTER-C00"
    master_clip_file = f"production_drive/SC_{pad3}/03_RAW_15S_4K_ROLLS/{master_clip_id}.mov"
    master_kf = f"production_drive/SC_{pad3}/02_KEYFRAMES/{master_clip_id}.png"
    master_cut = CutAnimationSpec(
        cut_id=master_clip_id,
        label=f"Scene {pad3} — Wide Master 3-Stage Roll ({loc.name})",
        single_keyframe_ref=master_kf,
        action_prompt=(
            f"Locked 24mm wide ({master_comp.replace('_', '-')}) 3-stage master roll inside {loc.name} ({scene.era}). "
            f"{est_clean} Continuous 3-stage progression: {master_arc}."
        ),
        spoken_line=None,
        speech_mode=SpeechMode.SILENT,
        voice_profile_id=scene.dialogue_speaker_key or "freddie",
        framing_lens="24mm",
        shot_scale=ShotScale.WIDE,
        composition=master_comp,
        is_interior=loc.is_interior,
        prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
        frame0_plate_rule=f"Frame 0 locks full 16:9 spatial geography and blocking in {loc.name}.",
        timed_beats=(
            TimedActionBeat("0.00s-5.00s", est_clean),
            TimedActionBeat("5.00s-10.00s", act_clean),
            TimedActionBeat("10.00s-15.00s", prop_clean),
        ),
        canonical_room_ref=loc.canonical_room_ref,
        character_look_refs=scene_look_refs,
        canonical_prop_refs=loc.canonical_props[:2],
        editorial_lens=editorial_lens,
    )
    all_reel_cuts.append(master_cut)
    master_clip_dict: dict[str, Any] = {
        "reelId": master_reel_id,
        "clipIndex": 0,
        "globalClipIndex": next_global_clip_idx,
        "clipId": master_clip_id,
        "clipRole": "master_anchor",
        "clipFile": master_clip_file,
        "durationSec": 15.0,
        "speechMode": SpeechMode.SILENT.value,
        "imageReferences": [master_kf],
        "threeStageArc": master_arc,
    }
    master_clips.append(master_clip_dict)
    next_global_clip_idx += 1

    # Additional stepped non-cut-in crisis / motif roll on master reel so CRISIS_MONTAGE or OPTIONAL_MOTIF beats
    # intercut across distinct locked scales while reusing multiple non-overlapping slices per 15s take.
    is_rapid_montage = pacing_mode in (
        ScenePacingMode.CRISIS_MONTAGE,
        ScenePacingMode.SPREE_MONTAGE,
    )
    secondary_master_clip_dict: dict[str, Any] | None = None
    if is_rapid_montage or pacing_mode == ScenePacingMode.CONTEMPLATIVE_HOLD:
        sec_clip_id = f"{prefix}-MASTER-C01"
        sec_clip_file = f"production_drive/SC_{pad3}/03_RAW_15S_4K_ROLLS/{sec_clip_id}.mov"
        sec_kf = f"production_drive/SC_{pad3}/02_KEYFRAMES/{sec_clip_id}.png"
        sec_arc = (
            "Stage 1 (0.0s-5.0s): upbeat kinetic setup -> "
            "Stage 2 (5.0s-10.0s): brisk spree handoff or prop reveal -> "
            "Stage 3 (10.0s-15.0s): buoyant aftermath hold with 6-12f tail handle"
            if pacing_mode == ScenePacingMode.SPREE_MONTAGE
            else (
                "Stage 1 (0.0s-5.0s): routine calm poise -> "
                "Stage 2 (5.0s-10.0s): sudden physical shift or tactile alarm -> "
                "Stage 3 (10.0s-15.0s): silent aftermath stillness with 6-12f tail handle"
            )
        )
        sec_cut = CutAnimationSpec(
            cut_id=sec_clip_id,
            label=f"Scene {pad3} — Stepped 35mm Detail/Crisis 3-Stage Roll ({loc.name})",
            single_keyframe_ref=sec_kf,
            action_prompt=(
                f"Locked 35mm medium performance/detail 3-stage roll in {loc.name} keeping torso, hands, and active props in frame. "
                f"{act_clean} {prop_clean} Continuous 3-stage progression: {sec_arc}."
            ),
            spoken_line=None,
            speech_mode=SpeechMode.SILENT,
            voice_profile_id=scene.dialogue_speaker_key or "freddie",
            framing_lens="35mm",
            shot_scale=ShotScale.MEDIUM,
            composition="two_shot" if len(scene_look_refs) >= 2 else "single",
            is_interior=loc.is_interior,
            prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
            frame0_plate_rule=f"Frame 0 steps cleanly from 24mm wide to 35mm medium inside {loc.name} with zero cut-in cropping.",
            timed_beats=(
                TimedActionBeat("0.00s-5.00s", act_clean),
                TimedActionBeat("5.00s-10.00s", prop_clean),
                TimedActionBeat("10.00s-15.00s", sanitize_screenplay_text_for_locked_2d(scene.closing_beat or prop_clean)),
            ),
            canonical_room_ref=loc.canonical_room_ref,
            character_look_refs=scene_look_refs,
            canonical_prop_refs=loc.canonical_props[:2],
            editorial_lens=editorial_lens,
        )
        all_reel_cuts.append(sec_cut)
        secondary_master_clip_dict = {
            "reelId": master_reel_id,
            "clipIndex": 1,
            "globalClipIndex": next_global_clip_idx,
            "clipId": sec_clip_id,
            "clipRole": "motif_bridge",
            "clipFile": sec_clip_file,
            "durationSec": 15.0,
            "speechMode": SpeechMode.SILENT.value,
            "imageReferences": [sec_kf],
            "threeStageArc": sec_arc,
        }
        master_clips.append(secondary_master_clip_dict)
        next_global_clip_idx += 1

    wide_master_reel: dict[str, Any] = {
        "reelId": master_reel_id,
        "reelType": "WIDE_MASTER",
        "speakerId": None,
        "displayLabel": f"Wide Master ({loc.name})",
        "cameraSetupId": f"SETUP-{prefix}-MASTER-WIDE",
        "shotScale": ShotScale.WIDE.value,
        "composition": master_comp,
        "clips": master_clips,
    }

    # 2. Character Coverage Reels (3-stage 15s rolls + 6-12f handles)
    character_reels: list[dict[str, Any]] = []
    speaker_slice_lookup: dict[str, list[dict[str, Any]]] = {}
    non_cutin_scales = (ShotScale.MEDIUM_CLOSE, ShotScale.MEDIUM, ShotScale.MEDIUM_WIDE)

    for s_idx, speaker_id in enumerate(distinct_speakers):
        char_spec = _resolve_character_spec_for_speaker(speaker_id, scene.character_keys)
        short_label = (
            get_short_cast_label(char_spec) if char_spec else speaker_id.capitalize()
        )
        look_refs = (char_spec.look_ref_id,) if char_spec else ()
        voice_id = (
            speaker_id
            if speaker_id in VOICE_PROFILE_REGISTRY
            else (
                char_spec.voice_profile_id
                if char_spec and char_spec.voice_profile_id in VOICE_PROFILE_REGISTRY
                else "freddie"
            )
        )
        reel_scale = non_cutin_scales[s_idx % len(non_cutin_scales)]
        reel_lens = SCALE_TO_LENS_MM[reel_scale]
        reel_comp = (
            "over_the_shoulder"
            if len(distinct_speakers) >= 2 and s_idx % 2 == 1
            else "single"
        )
        reel_id = f"{prefix}-REEL-{speaker_id.upper()}"
        setup_id = f"SETUP-{prefix}-{speaker_id.upper()}-{reel_scale.value.upper()}"

        speaker_beats = [
            b
            for b in effective_beats
            if b.speaker_id == speaker_id and b.line and b.line.strip() and b.speech_mode != SpeechMode.SILENT
        ]

        chunks: list[dict[str, Any]] = []
        for beat in speaker_beats:
            for seg_line in _split_long_line_into_chunks(beat.line.strip(), 28):  # type: ignore[union-attr]
                raw_dur = min(13.5, max(min_slice_sec, _count_spoken_words(seg_line) * 0.4 + 0.6))
                seg_dur = snap_to_frame_24(raw_dur)
                if (
                    not chunks
                    or chunks[-1]["speech_mode"] != beat.speech_mode
                    or snap_to_frame_24(chunks[-1]["cursor_sec"] + seg_dur) > tail_limit_sec
                ):
                    chunks.append(
                        {
                            "speech_mode": beat.speech_mode,
                            "cursor_sec": head_handle_sec,
                            "items": [],
                        }
                    )
                cur_chunk = chunks[-1]
                in_sec = snap_to_frame_24(cur_chunk["cursor_sec"])
                out_sec = snap_to_frame_24(min(tail_limit_sec, in_sec + seg_dur))
                cur_chunk["items"].append(
                    {
                        "beat_id": beat.beat_id,
                        "in_sec": in_sec,
                        "out_sec": out_sec,
                        "duration_sec": snap_to_frame_24(out_sec - in_sec),
                        "spoken_line": seg_line,
                        "action": beat.action,
                        "three_stage_arc": beat.three_stage_arc,
                    }
                )
                cur_chunk["cursor_sec"] = snap_to_frame_24(min(tail_limit_sec, out_sec + gap_pad_sec))

        reel_clips: list[dict[str, Any]] = []
        for c_idx, ch in enumerate(chunks):
            clip_id = f"{prefix}-{speaker_id.upper()}-C{c_idx:02d}"
            clip_file = f"production_drive/SC_{pad3}/03_RAW_15S_4K_ROLLS/{clip_id}.mov"
            kf_ref = f"production_drive/SC_{pad3}/02_KEYFRAMES/{clip_id}.png"
            combined_spoken = " ".join(it["spoken_line"] for it in ch["items"])
            combined_action = sanitize_screenplay_text_for_locked_2d(
                " ".join(it["action"] for it in ch["items"])
            )
            dlg_arc = (
                ch["items"][0].get("three_stage_arc")
                or f"Stage 1 (0.0s-0.5s, 6-12f head handle): {short_label} inhales and locks eyeline -> "
                f"Stage 2 (0.5s-12.5s): continuous spoken delivery and upper-body weight shift -> "
                f"Stage 3 (12.5s-15.0s, 6-12f tail handle): post-line listening settle with closed mouth"
            )
            g_idx = next_global_clip_idx
            next_global_clip_idx += 1

            cut_spec = CutAnimationSpec(
                cut_id=clip_id,
                label=f"Scene {pad3} — {short_label} Coverage 3-Stage Roll {c_idx + 1}",
                single_keyframe_ref=kf_ref,
                action_prompt=(
                    f"Locked {reel_lens} {reel_scale.value.replace('_', '-')} ({reel_comp.replace('_', '-')}) "
                    f"3-stage coverage roll on {short_label} inside {loc.name} keeping torso, arms, and props in frame. "
                    f"{combined_action} Continuous 3-stage progression: {dlg_arc}."
                ),
                spoken_line=combined_spoken,
                speech_mode=ch["speech_mode"],
                voice_profile_id=voice_id,
                framing_lens=reel_lens,
                shot_scale=reel_scale,
                composition=reel_comp,
                is_interior=loc.is_interior,
                prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
                frame0_plate_rule=f"Frame 0 locks {short_label} in {setup_id} with 6-12f head/tail handles for straight-cut scrubbing.",
                timed_beats=tuple(
                    TimedActionBeat(
                        f"{it['in_sec']:.2f}s-{it['out_sec']:.2f}s",
                        sanitize_screenplay_text_for_locked_2d(it["action"]),
                    )
                    for it in ch["items"]
                ),
                recommended_cel_cadence=(
                    CelCadence.ONES_24FPS
                    if ch["speech_mode"] == SpeechMode.ONSCREEN_LIP_SYNC
                    else CelCadence.TWOS_12IN24
                ),
                canonical_room_ref=loc.canonical_room_ref,
                character_look_refs=look_refs,
                canonical_prop_refs=loc.canonical_props[:2],
                editorial_lens=editorial_lens,
            )
            all_reel_cuts.append(cut_spec)

            for it in ch["items"]:
                speaker_slice_lookup.setdefault(it["beat_id"], []).append(
                    {
                        "reelId": reel_id,
                        "clipIndex": c_idx,
                        "globalClipIndex": g_idx,
                        "clipId": clip_id,
                        "clipFile": clip_file,
                        "inSec": it["in_sec"],
                        "outSec": it["out_sec"],
                        "durationSec": it["duration_sec"],
                        "speechMode": ch["speech_mode"].value,
                        "spokenLine": it["spoken_line"],
                        "threeStageArc": dlg_arc,
                    }
                )

            reel_clips.append(
                {
                    "reelId": reel_id,
                    "clipIndex": c_idx,
                    "globalClipIndex": g_idx,
                    "clipId": clip_id,
                    "clipRole": "dialogue_chunk",
                    "clipFile": clip_file,
                    "durationSec": 15.0,
                    "speechMode": ch["speech_mode"].value,
                    "imageReferences": [kf_ref],
                    "threeStageArc": dlg_arc,
                }
            )

        reaction_count = 2 if len(speaker_beats) >= 4 else 1
        for r_idx in range(reaction_count):
            clip_idx = len(reel_clips)
            clip_id = f"{prefix}-{speaker_id.upper()}-RX{r_idx + 1:02d}"
            clip_file = f"production_drive/SC_{pad3}/03_RAW_15S_4K_ROLLS/{clip_id}.mov"
            kf_ref = f"production_drive/SC_{pad3}/02_KEYFRAMES/{clip_id}.png"
            rx_arc = (
                f"Stage 1 (0.0s-5.0s): {short_label} listens in guarded stillness -> "
                f"Stage 2 (5.0s-10.0s): subtle brow/eye-line recognition shift -> "
                f"Stage 3 (10.0s-15.0s): quiet exhale settle with closed mouth and 6-12f tail handle"
            )
            g_idx = next_global_clip_idx
            next_global_clip_idx += 1

            rx_cut = CutAnimationSpec(
                cut_id=clip_id,
                label=f"Scene {pad3} — {short_label} Silent 3-Stage Reaction Roll {r_idx + 1}",
                single_keyframe_ref=kf_ref,
                action_prompt=(
                    f"Locked {reel_lens} {reel_scale.value.replace('_', '-')} ({reel_comp.replace('_', '-')}) "
                    f"silent 3-stage listening reaction roll on {short_label} inside {loc.name} with closed mouth. "
                    f"Continuous 3-stage progression: {rx_arc}."
                ),
                spoken_line=None,
                speech_mode=SpeechMode.SILENT,
                voice_profile_id=voice_id,
                framing_lens=reel_lens,
                shot_scale=reel_scale,
                composition=reel_comp,
                is_interior=loc.is_interior,
                prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
                frame0_plate_rule=f"Frame 0 matches {setup_id} framing identically so multiple non-overlapping reaction slices scrub cleanly.",
                canonical_room_ref=loc.canonical_room_ref,
                character_look_refs=look_refs,
                canonical_prop_refs=loc.canonical_props[:1],
                editorial_lens=editorial_lens,
            )
            all_reel_cuts.append(rx_cut)
            reel_clips.append(
                {
                    "reelId": reel_id,
                    "clipIndex": clip_idx,
                    "globalClipIndex": g_idx,
                    "clipId": clip_id,
                    "clipRole": "listening_reaction",
                    "clipFile": clip_file,
                    "durationSec": 15.0,
                    "speechMode": SpeechMode.SILENT.value,
                    "imageReferences": [kf_ref],
                    "threeStageArc": rx_arc,
                }
            )

        character_reels.append(
            {
                "reelId": reel_id,
                "reelType": "CHARACTER_COVERAGE",
                "speakerId": speaker_id,
                "displayLabel": f"{short_label} Coverage Reel",
                "cameraSetupId": setup_id,
                "shotScale": reel_scale.value,
                "composition": reel_comp,
                "clips": reel_clips,
            }
        )

    # 3. Straight-Cut Intercut EDL (edl.json) enforcing scenePacingMode bounds & non-overlapping multi-slice reuse
    events: list[dict[str, Any]] = []
    timeline_cursor = 0.0
    used_windows_by_clip_id: dict[str, list[tuple[float, float]]] = {}

    def _allocate_non_overlapping_window(clip_id: str, desired_dur: float) -> tuple[float, float]:
        dur = snap_to_frame_24(min(14.5, max(1.0 / 24.0, desired_dur)))
        existing = sorted(used_windows_by_clip_id.get(clip_id, []), key=lambda pair: pair[0])
        cursor = head_handle_sec
        for w_start, w_end in existing:
            if snap_to_frame_24(cursor + dur) <= snap_to_frame_24(w_start - gap_pad_sec + 1e-6):
                break
            cursor = snap_to_frame_24(w_end + gap_pad_sec)
        if snap_to_frame_24(cursor + dur) > tail_limit_sec:
            cursor = head_handle_sec
            dur = snap_to_frame_24(min(dur, tail_limit_sec - cursor))
        out_s = snap_to_frame_24(cursor + dur)
        used_windows_by_clip_id.setdefault(clip_id, []).append((cursor, out_s))
        return cursor, out_s

    def _append_event(
        *,
        beat_id: str,
        slice_role: str,
        clip_dict: Mapping[str, Any],
        in_sec: float,
        out_sec: float,
        speaker_id: str | None,
        speech_mode_str: str,
        spoken_line: str | None,
        cutaway_tier: CutawayTier = CutawayTier.CORE,
        say_see_trigger: str | None = None,
        bridge_purpose: str | None = None,
        reference_highlight_ref: str | None = None,
    ) -> None:
        nonlocal timeline_cursor
        s_in = snap_to_frame_24(max(head_handle_sec, in_sec))
        s_out = snap_to_frame_24(min(tail_limit_sec, out_sec))
        if s_out - s_in < (1.0 / 24.0) - 1e-6:
            s_out = snap_to_frame_24(min(tail_limit_sec, s_in + min_slice_sec))
        raw_dur = snap_to_frame_24(max(1.0 / 24.0, s_out - s_in))
        is_lip = speech_mode_str == SpeechMode.ONSCREEN_LIP_SYNC.value
        tighten = 1.0 if is_lip else float(default_motion_tighten)
        cadence = CelCadence.ONES_24FPS if is_lip else default_cel_cadence
        post_dur = snap_to_frame_24(max(1.0 / 24.0, raw_dur / tighten))
        tl_in = snap_to_frame_24(timeline_cursor)
        tl_out = snap_to_frame_24(tl_in + post_dur)
        timeline_cursor = tl_out
        head_frames = max(6, int(round(s_in * 24)))
        tail_frames = max(6, int(round((15.0 - s_out) * 24)))
        events.append(
            {
                "editIndex": len(events),
                "beatId": beat_id,
                "sliceRole": slice_role,
                "reelId": clip_dict["reelId"],
                "clipIndex": int(clip_dict["clipIndex"]),
                "globalClipIndex": int(clip_dict["globalClipIndex"]),
                "clipId": clip_dict["clipId"],
                "clipFile": clip_dict["clipFile"],
                "inSec": s_in,
                "outSec": s_out,
                "durationSec": raw_dur,
                "handleHeadFrames": head_frames,
                "handleTailFrames": tail_frames,
                "timelineInSec": tl_in,
                "timelineOutSec": tl_out,
                "speakerId": speaker_id,
                "speechMode": speech_mode_str,
                "spokenLine": spoken_line,
                "motionTighten": tighten,
                "celCadence": cadence.value,
                "cutawayTier": cutaway_tier.value,
                "saySeeTrigger": say_see_trigger,
                "bridgePurpose": bridge_purpose,
                "referenceHighlightRef": reference_highlight_ref,
                "threeStageArc": clip_dict.get("threeStageArc", master_arc),
            }
        )

    def _emit_listener_reaction(after_beat_id: str, current_speaker_id: str | None, turn_idx: int) -> None:
        if len(distinct_speakers) < 2:
            return
        listener_id = next((s for s in distinct_speakers if s != current_speaker_id), None)
        if not listener_id:
            return
        listener_reel = next((r for r in character_reels if r["speakerId"] == listener_id), None)
        rx_clips = (
            [c for c in listener_reel["clips"] if c["clipRole"] == "listening_reaction"]
            if listener_reel
            else []
        )
        if not rx_clips:
            return
        rx_target = snap_to_frame_24(max(min_slice_sec, min(max_slice_sec, 2.5)))
        chosen_clip = None
        for off in range(len(rx_clips)):
            cand = rx_clips[(turn_idx + off) % len(rx_clips)]
            existing = sorted(used_windows_by_clip_id.get(cand["clipId"], []), key=lambda pair: pair[0])
            last_end = existing[-1][1] if existing else 0.0
            next_start = snap_to_frame_24(last_end + gap_pad_sec) if existing else head_handle_sec
            if snap_to_frame_24(next_start + rx_target) <= tail_limit_sec:
                chosen_clip = cand
                break
        if chosen_clip is None:
            return
        rx_in, rx_out = _allocate_non_overlapping_window(chosen_clip["clipId"], rx_target)
        _append_event(
            beat_id=f"{after_beat_id}-RX",
            slice_role="listener_reaction",
            clip_dict=chosen_clip,
            in_sec=rx_in,
            out_sec=rx_out,
            speaker_id=listener_id,
            speech_mode_str=SpeechMode.SILENT.value,
            spoken_line=None,
        )

    first_is_action = bool(
        effective_beats
        and (not effective_beats[0].speaker_id or not effective_beats[0].line)
    )
    if not first_is_action:
        est_dur = snap_to_frame_24(
            9.0
            if pacing_mode == ScenePacingMode.CONTEMPLATIVE_HOLD
            else (2.0 if is_rapid_montage else 2.75)
        )
        e_in, e_out = _allocate_non_overlapping_window(master_clip_dict["clipId"], est_dur)
        _append_event(
            beat_id=f"{prefix}-ESTABLISH",
            slice_role="master_establish",
            clip_dict=master_clip_dict,
            in_sec=e_in,
            out_sec=e_out,
            speaker_id=None,
            speech_mode_str=SpeechMode.SILENT.value,
            spoken_line=None,
        )

    spoken_turn_count = 0
    for b_idx, beat in enumerate(effective_beats):
        if not beat.speaker_id or not beat.line or not beat.line.strip() or beat.speech_mode == SpeechMode.SILENT:
            if is_rapid_montage:
                frag_dur = snap_to_frame_24(2.0 + (b_idx % 3) * 0.5)  # 2.0s, 2.5s, 3.0s within [1.5s, 3.5s]
                target_plate = (
                    secondary_master_clip_dict
                    if (secondary_master_clip_dict is not None and b_idx % 2 == 1)
                    else master_clip_dict
                )
                f_in, f_out = _allocate_non_overlapping_window(target_plate["clipId"], frag_dur)
                _append_event(
                    beat_id=beat.beat_id,
                    slice_role="spree_fragment" if pacing_mode == ScenePacingMode.SPREE_MONTAGE else "crisis_fragment",
                    clip_dict=target_plate,
                    in_sec=f_in,
                    out_sec=f_out,
                    speaker_id=None,
                    speech_mode_str=SpeechMode.SILENT.value,
                    spoken_line=None,
                    cutaway_tier=beat.cutaway_tier,
                    say_see_trigger=beat.say_see_trigger,
                    bridge_purpose=beat.bridge_purpose,
                    reference_highlight_ref=beat.reference_highlight_ref,
                )
                continue

            if pacing_mode == ScenePacingMode.CONTEMPLATIVE_HOLD:
                hold_dur = snap_to_frame_24(9.5 if b_idx == 0 else 8.5)
                target_plate = (
                    secondary_master_clip_dict
                    if (secondary_master_clip_dict is not None and b_idx % 2 == 1)
                    else master_clip_dict
                )
                h_in, h_out = _allocate_non_overlapping_window(target_plate["clipId"], hold_dur)
                _append_event(
                    beat_id=beat.beat_id,
                    slice_role="contemplative_hold",
                    clip_dict=target_plate,
                    in_sec=h_in,
                    out_sec=h_out,
                    speaker_id=None,
                    speech_mode_str=SpeechMode.SILENT.value,
                    spoken_line=None,
                    cutaway_tier=beat.cutaway_tier,
                    say_see_trigger=beat.say_see_trigger,
                    bridge_purpose=beat.bridge_purpose,
                    reference_highlight_ref=beat.reference_highlight_ref,
                )
                continue

            # STANDARD_DIALOGUE silent / bridge beat
            is_motif = beat.cutaway_tier == CutawayTier.OPTIONAL_MOTIF
            target_plate = (
                secondary_master_clip_dict
                if (is_motif and secondary_master_clip_dict is not None)
                else master_clip_dict
            )
            act_dur = snap_to_frame_24(3.0)
            a_in, a_out = _allocate_non_overlapping_window(target_plate["clipId"], act_dur)
            _append_event(
                beat_id=beat.beat_id,
                slice_role="motif_bridge" if is_motif else ("master_establish" if b_idx == 0 else "action_master"),
                clip_dict=target_plate,
                in_sec=a_in,
                out_sec=a_out,
                speaker_id=None,
                speech_mode_str=SpeechMode.SILENT.value,
                spoken_line=None,
                cutaway_tier=beat.cutaway_tier,
                say_see_trigger=beat.say_see_trigger,
                bridge_purpose=beat.bridge_purpose,
                reference_highlight_ref=beat.reference_highlight_ref,
            )
            continue

        # Spoken turn: enforce pacing bounds (e.g. 2.5s..6.5s for STANDARD_DIALOGUE) by sub-slicing long takes
        # across non-overlapping timestamps of the SAME 15s clipIndex intercut with listener reaction slices!
        did_emit_mid_rx = False
        for sl in speaker_slice_lookup.get(beat.beat_id, []):
            reel_obj = next(r for r in character_reels if r["reelId"] == sl["reelId"])
            clip_obj = reel_obj["clips"][sl["clipIndex"]]
            sl_in = float(sl["inSec"])
            sl_out = float(sl["outSec"])
            sl_dur = snap_to_frame_24(sl_out - sl_in)

            if pacing_mode == ScenePacingMode.STANDARD_DIALOGUE and sl_dur > max_slice_sec:
                # Split into 2 or 3 non-overlapping slices within [min_slice_sec, max_slice_sec]
                num_parts = 2 if sl_dur <= max_slice_sec * 2 else 3
                part_dur = snap_to_frame_24(max(min_slice_sec, min(max_slice_sec, sl_dur / num_parts)))
                words = (sl["spokenLine"] or "").split()
                part_cursor = sl_in
                for p_idx in range(num_parts):
                    p_in = snap_to_frame_24(part_cursor)
                    remaining = snap_to_frame_24(sl_out - p_in)
                    if remaining < min_slice_sec - 1e-6:
                        break
                    p_out = (
                        snap_to_frame_24(min(sl_out, p_in + max_slice_sec))
                        if p_idx == num_parts - 1
                        else snap_to_frame_24(min(sl_out - min_slice_sec, p_in + part_dur))
                    )
                    if p_out - p_in < min_slice_sec - 1e-6:
                        p_out = snap_to_frame_24(min(tail_limit_sec, p_in + min_slice_sec))
                    w_start = int(round(len(words) * (p_idx / num_parts)))
                    w_end = int(round(len(words) * ((p_idx + 1) / num_parts)))
                    sub_line = " ".join(words[w_start:w_end]).strip() or sl["spokenLine"]
                    _append_event(
                        beat_id=f"{beat.beat_id}-P{p_idx + 1}",
                        slice_role="spoken_turn",
                        clip_dict=clip_obj,
                        in_sec=p_in,
                        out_sec=p_out,
                        speaker_id=beat.speaker_id,
                        speech_mode_str=sl["speechMode"],
                        spoken_line=sub_line,
                        cutaway_tier=beat.cutaway_tier,
                        say_see_trigger=beat.say_see_trigger,
                        bridge_purpose=beat.bridge_purpose,
                        reference_highlight_ref=beat.reference_highlight_ref,
                    )
                    part_cursor = p_out
                    if p_idx < num_parts - 1:
                        _emit_listener_reaction(f"{beat.beat_id}-P{p_idx + 1}", beat.speaker_id, spoken_turn_count + p_idx)
                        did_emit_mid_rx = True
            else:
                clamped_out = snap_to_frame_24(
                    min(tail_limit_sec, max(sl_in + min_slice_sec, min(sl_out, sl_in + max_slice_sec)))
                )
                _append_event(
                    beat_id=beat.beat_id,
                    slice_role="spoken_turn",
                    clip_dict=clip_obj,
                    in_sec=sl_in,
                    out_sec=clamped_out,
                    speaker_id=beat.speaker_id,
                    speech_mode_str=sl["speechMode"],
                    spoken_line=sl["spokenLine"],
                    cutaway_tier=beat.cutaway_tier,
                    say_see_trigger=beat.say_see_trigger,
                    bridge_purpose=beat.bridge_purpose,
                    reference_highlight_ref=beat.reference_highlight_ref,
                )

        spoken_turn_count += 1
        if (
            not did_emit_mid_rx
            and len(distinct_speakers) >= 2
            and (spoken_turn_count % 2 == 1 or b_idx == len(effective_beats) - 1)
        ):
            _emit_listener_reaction(beat.beat_id, beat.speaker_id, spoken_turn_count)

    clip_slice_counts: dict[str, int] = {}
    for ev in events:
        cid = str(ev["clipId"])
        clip_slice_counts[cid] = clip_slice_counts.get(cid, 0) + 1
    multi_slice_clip_ids = [cid for cid, cnt in clip_slice_counts.items() if cnt >= 2]

    edl_doc: dict[str, Any] = {
        "version": PIPELINE_VERSION,
        "pipeline": "Film Production Pipeline for Google AI Studio",
        "planMode": PlanMode.COVERAGE_REELS.value,
        "scenePacingMode": pacing_mode.value,
        "editorialLens": editorial_lens.value,
        "targetSliceDurationRangeSec": [min_slice_sec, max_slice_sec],
        "sceneNumber": scene.scene_number,
        "slugline": scene.slugline,
        "title": scene.title,
        "fps": 24,
        "resolution": "3840x2160",
        "totalDurationSec": snap_to_frame_24(timeline_cursor),
        "multiSliceClipIds": multi_slice_clip_ids,
        "reels": [wide_master_reel, *character_reels],
        "events": events,
    }
    return {
        "scene_number": scene.scene_number,
        "plan_mode": PlanMode.COVERAGE_REELS.value,
        "scene_pacing_mode": pacing_mode.value,
        "editorial_lens": editorial_lens.value,
        "distinct_speaker_ids": distinct_speakers,
        "wide_master_reel": wide_master_reel,
        "character_reels": character_reels,
        "all_reel_cuts": all_reel_cuts,
        "edl": edl_doc,
    }


def build_intercut_timeline_edl(
    scene_query: int | str,
    allow_cut_ins: bool = False,
) -> dict[str, Any]:
    """Builds a canonical 1/24s SceneEdlDocument from INTERCUT_TIMELINE cuts so queue IDs match EDL clipIds 1:1."""
    scene = resolve_screenplay_scene(scene_query)
    cuts = compile_scene_shot_list(
        scene.scene_number,
        allow_cut_ins=allow_cut_ins,
        plan_mode=PlanMode.INTERCUT_TIMELINE,
    )
    pad3 = f"{scene.scene_number:03d}"
    pacing_mode = resolve_scene_pacing_mode(scene)
    editorial_lens = resolve_scene_editorial_lens(scene)
    min_slice_sec, max_slice_sec = get_pacing_duration_bounds_sec(pacing_mode)

    events: list[dict[str, Any]] = []
    timeline_cursor = 0.0
    reel_clips: list[dict[str, Any]] = []
    clip_usage: dict[str, int] = {}

    for idx, cut in enumerate(cuts):
        clip_id = cut.cut_id
        clip_file = f"production_drive/SC_{pad3}/03_RAW_15S_4K_ROLLS/{clip_id}.mov"
        s_mode = _normalize_speech_mode(cut.speech_mode)
        tier = _normalize_cutaway_tier(cut.cutaway_tier)
        is_lip_sync = s_mode == SpeechMode.ONSCREEN_LIP_SYNC
        is_vo = s_mode == SpeechMode.OFFSCREEN_VOICEOVER

        if tier == CutawayTier.OPTIONAL_MOTIF:
            slice_role = "motif_bridge"
        elif pacing_mode in (ScenePacingMode.CRISIS_MONTAGE, ScenePacingMode.SPREE_MONTAGE):
            slice_role = "crisis_fragment"
        elif pacing_mode == ScenePacingMode.CONTEMPLATIVE_HOLD:
            slice_role = "contemplative_hold"
        elif is_lip_sync or is_vo:
            slice_role = "spoken_turn"
        else:
            slice_role = "master_establish" if idx == 0 else "action_master"

        words = _count_spoken_words(cut.spoken_line or "")
        est_dur = max(3.5, words * 0.4 + 1.2)
        in_sec = snap_to_frame_24(0.25)
        dur = snap_to_frame_24(max(1.5, min(14.5, est_dur)))
        out_sec = snap_to_frame_24(min(14.75, in_sec + dur))
        actual_dur = snap_to_frame_24(out_sec - in_sec)
        tl_in = snap_to_frame_24(timeline_cursor)
        tl_out = snap_to_frame_24(tl_in + actual_dur)
        timeline_cursor = tl_out

        speaker_id: str | None = None
        if s_mode != SpeechMode.SILENT:
            vp = (cut.voice_profile_id or "").strip()
            speaker_id = vp.split("_")[0] if vp else (scene.dialogue_speaker_key or "freddie")

        arc_text = (
            " -> ".join(f"{tb.window}: {tb.instruction}" for tb in cut.timed_beats)
            if cut.timed_beats
            else cut.action_prompt
        )
        reel_clips.append(
            {
                "clipIndex": idx,
                "globalClipIndex": idx,
                "clipId": clip_id,
                "clipRole": "master_anchor",
                "clipFile": clip_file,
                "durationSec": 15.0,
                "speechMode": s_mode.value,
                "imageReferences": [cut.single_keyframe_ref],
                "threeStageArc": arc_text,
            }
        )
        clip_usage[clip_id] = clip_usage.get(clip_id, 0) + 1
        events.append(
            {
                "editIndex": len(events),
                "beatId": clip_id,
                "sliceRole": slice_role,
                "reelId": f"S{pad3}-INTERCUT",
                "clipIndex": idx,
                "globalClipIndex": idx,
                "clipId": clip_id,
                "clipFile": clip_file,
                "inSec": in_sec,
                "outSec": out_sec,
                "durationSec": actual_dur,
                "handleHeadFrames": 6,
                "handleTailFrames": max(6, int(round((15.0 - out_sec) * 24))),
                "timelineInSec": tl_in,
                "timelineOutSec": tl_out,
                "speakerId": speaker_id,
                "speechMode": s_mode.value,
                "spokenLine": cut.spoken_line,
                "motionTighten": 1.0 if is_lip_sync else 1.08,
                "celCadence": (
                    CelCadence.ONES_24FPS.value
                    if is_lip_sync
                    else _normalize_cel_cadence(cut.recommended_cel_cadence).value
                ),
                "cutawayTier": tier.value,
                "saySeeTrigger": cut.say_see_trigger,
                "bridgePurpose": cut.bridge_purpose,
                "referenceHighlightRef": cut.reference_highlight_ref,
                "threeStageArc": arc_text,
            }
        )

    return {
        "version": PIPELINE_VERSION,
        "pipeline": "Film Production Pipeline for Google AI Studio",
        "planMode": PlanMode.INTERCUT_TIMELINE.value,
        "scenePacingMode": pacing_mode.value,
        "editorialLens": editorial_lens.value,
        "targetSliceDurationRangeSec": [min_slice_sec, max_slice_sec],
        "sceneNumber": scene.scene_number,
        "slugline": scene.slugline,
        "title": scene.title,
        "fps": 24,
        "resolution": "3840x2160",
        "totalDurationSec": snap_to_frame_24(timeline_cursor),
        "multiSliceClipIds": [cid for cid, cnt in clip_usage.items() if cnt >= 2],
        "reels": [
            {
                "reelId": f"S{pad3}-INTERCUT",
                "reelType": "WIDE_MASTER",
                "speakerId": None,
                "displayLabel": f"Intercut Timeline ({scene.title})",
                "cameraSetupId": f"SETUP-S{pad3}-INTERCUT",
                "shotScale": _normalize_scale(cuts[0].shot_scale).value if cuts else ShotScale.WIDE.value,
                "composition": cuts[0].composition if cuts else "establishing_wide",
                "clips": reel_clips,
            }
        ],
        "events": events,
    }


def build_canonical_scene_edl(
    scene_query: int | str,
    *,
    plan_mode: PlanMode | str | None = None,
    allow_cut_ins: bool = False,
) -> dict[str, Any]:
    """Resolves the canonical EDL matching the active scene's PlanMode (COVERAGE_REELS or INTERCUT_TIMELINE)."""
    scene = resolve_screenplay_scene(scene_query)
    if plan_mode is not None:
        effective_mode = (
            plan_mode if isinstance(plan_mode, PlanMode) else PlanMode(str(plan_mode).strip().upper())
        )
    else:
        effective_mode = resolve_default_plan_mode(scene)

    if effective_mode == PlanMode.COVERAGE_REELS:
        return compile_scene_coverage_reels_and_edl(
            scene.scene_number, allow_cut_ins=allow_cut_ins
        )["edl"]
    return build_intercut_timeline_edl(scene.scene_number, allow_cut_ins=allow_cut_ins)


def compile_scene_shot_list(
    scene_query: int | str,
    allow_cut_ins: bool = False,
    plan_mode: PlanMode | str | None = None,
) -> list[CutAnimationSpec]:
    """Compiles the ordered locked-camera CutAnimationSpec list for any scene 1..135."""
    scene = resolve_screenplay_scene(scene_query)
    if plan_mode is not None:
        normalized_mode = (
            plan_mode
            if isinstance(plan_mode, PlanMode)
            else PlanMode(str(plan_mode).strip().upper())
        )
        if normalized_mode == PlanMode.COVERAGE_REELS:
            return compile_scene_coverage_reels_and_edl(
                scene.scene_number, allow_cut_ins=allow_cut_ins
            )["all_reel_cuts"]
    if scene.scene_number == 1:
        return list(get_scene_01_cuts(allow_cut_ins=allow_cut_ins))

    loc = MASTER_LOCATION_BIBLE[scene.location_key]
    look_refs = tuple(
        CHARACTER_REFERENCE_BIBLE[k].look_ref_id
        for k in scene.character_keys
        if k in CHARACTER_REFERENCE_BIBLE
    )
    prefix = f"S{scene.scene_number:03d}"
    editorial_lens = resolve_scene_editorial_lens(scene)

    # Flight 245 Cabin Crisis Montage (Scene 14): 6 stepped non-cut-in dramatic fragments
    if scene.scene_number == 14 and scene.script_beats:
        crisis_scales = (
            ShotScale.WIDE,
            ShotScale.MEDIUM,
            ShotScale.MEDIUM_WIDE,
            ShotScale.MEDIUM_CLOSE,
            ShotScale.MEDIUM,
            ShotScale.MEDIUM_CLOSE,
        )
        crisis_cuts: list[CutAnimationSpec] = []
        for idx, beat in enumerate(scene.script_beats):
            sc = crisis_scales[idx % len(crisis_scales)]
            b_clean = sanitize_screenplay_text_for_locked_2d(beat.action)
            arc_note = beat.three_stage_arc or "Stage 1: routine cabin vibration -> Stage 2: sudden pitch drop -> Stage 3: bracing stillness"
            crisis_cuts.append(
                CutAnimationSpec(
                    cut_id=f"{prefix}-M{idx + 1:02d}",
                    label=f"{scene.title} — Crisis Fragment {idx + 1}",
                    single_keyframe_ref=f"production_drive/SC_{scene.scene_number:03d}/02_KEYFRAMES/{prefix}-M{idx + 1:02d}.png",
                    action_prompt=(
                        f"Locked {SCALE_TO_LENS_MM[sc]} {sc.value.replace('_', '-')} Flight 245 cabin crisis shot keeping figures and props in frame. "
                        f"{b_clean} Continuous 3-stage progression: {arc_note}."
                    ),
                    framing_lens=SCALE_TO_LENS_MM[sc],
                    shot_scale=sc,
                    composition="two_shot" if len(look_refs) >= 2 else "single",
                    is_interior=loc.is_interior,
                    prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
                    frame0_plate_rule=f"Frame 0 steps to {SCALE_TO_LENS_MM[sc]} inside {loc.name} without 65mm/85mm cut-ins.",
                    canonical_room_ref=loc.canonical_room_ref,
                    character_look_refs=look_refs,
                    canonical_prop_refs=loc.canonical_props[:2],
                    cutaway_tier=beat.cutaway_tier,
                    say_see_trigger=beat.say_see_trigger,
                    bridge_purpose=beat.bridge_purpose,
                    reference_highlight_ref=beat.reference_highlight_ref,
                    editorial_lens=EditorialLens.GRAVE_OF_THE_FIREFLIES,
                )
            )
        return crisis_cuts

    est_clean = sanitize_screenplay_text_for_locked_2d(scene.establishing_beat)
    act_clean = sanitize_screenplay_text_for_locked_2d(scene.staging_action_beat)
    prop_clean = sanitize_screenplay_text_for_locked_2d(scene.insert_prop_detail)
    close_clean = (
        sanitize_screenplay_text_for_locked_2d(scene.closing_beat)
        if scene.closing_beat
        else ""
    )

    cuts: list[CutAnimationSpec] = []
    prev_scale: ShotScale | None = None

    # Shot A: Geography / Spatial Orientation
    s_a = _pick_distinct_non_cutin_scale(ShotScale.WIDE, prev_scale, allow_cut_ins)
    prev_scale = s_a
    cuts.append(
        CutAnimationSpec(
            cut_id=f"{prefix}-A",
            label=f"{scene.title} — Establishing Geography",
            single_keyframe_ref=f"production_drive/SC_{scene.scene_number:03d}/02_KEYFRAMES/{prefix}-A.png",
            action_prompt=(
                f"Locked {s_a.value.replace('_', '-')} shot inside {loc.name} ({scene.era}). "
                f"{est_clean} Visual anchor: {sanitize_screenplay_text_for_locked_2d(loc.visual_anchor)}."
            ),
            framing_lens=SCALE_TO_LENS_MM[s_a],
            shot_scale=s_a,
            composition="establishing_wide",
            is_interior=loc.is_interior,
            prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
            frame0_plate_rule=f"Frame 0 establishes {loc.name} geography and character placement.",
            canonical_room_ref=loc.canonical_room_ref,
            character_look_refs=look_refs,
            canonical_prop_refs=loc.canonical_props[:2],
        )
    )

    # Shot B: Staging & Prop Performance (folds prop action into character performance when allow_cut_ins=False)
    s_b = _pick_distinct_non_cutin_scale(ShotScale.MEDIUM_WIDE, prev_scale, allow_cut_ins)
    prev_scale = s_b
    comp_b = "two_shot" if len(look_refs) >= 2 else "single"
    cuts.append(
        CutAnimationSpec(
            cut_id=f"{prefix}-B",
            label=f"{scene.title} — Staging & Blocking",
            single_keyframe_ref=f"production_drive/SC_{scene.scene_number:03d}/02_KEYFRAMES/{prefix}-B.png",
            action_prompt=(
                f"Locked {s_b.value.replace('_', '-')} {comp_b.replace('_', '-')} in {loc.name}. "
                f"{act_clean}"
            ),
            framing_lens=SCALE_TO_LENS_MM[s_b],
            shot_scale=s_b,
            composition=comp_b,
            is_interior=loc.is_interior,
            prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
            frame0_plate_rule="Frame 0 holds active scene props in character hands or anchored surfaces.",
            canonical_room_ref=loc.canonical_room_ref,
            character_look_refs=look_refs,
            canonical_prop_refs=loc.canonical_props[:2],
        )
    )

    # Shot C: Prop-Integrated Character Performance (no object/hand cut-in when allow_cut_ins=False)
    desired_c = ShotScale.CLOSE_UP if allow_cut_ins else ShotScale.MEDIUM_CLOSE
    s_c = _pick_distinct_non_cutin_scale(desired_c, prev_scale, allow_cut_ins)
    prev_scale = s_c
    comp_c = "tactile_insert" if allow_cut_ins else ("two_shot" if len(look_refs) >= 2 else "single")
    prop_framing_clause = (
        f"Locked close-up detail in {loc.name}: {prop_clean}"
        if allow_cut_ins
        else (
            f"Locked {s_c.value.replace('_', '-')} waist-up performance shot in {loc.name} keeping full arms, "
            f"hands, and prop business integrated in frame: {prop_clean}"
        )
    )
    cuts.append(
        CutAnimationSpec(
            cut_id=f"{prefix}-C",
            label=(
                f"{scene.title} — Tactile Insert"
                if allow_cut_ins
                else f"{scene.title} — Prop-Integrated Performance"
            ),
            single_keyframe_ref=f"production_drive/SC_{scene.scene_number:03d}/02_KEYFRAMES/{prefix}-C.png",
            action_prompt=prop_framing_clause,
            framing_lens=SCALE_TO_LENS_MM[s_c],
            shot_scale=s_c,
            composition=comp_c,
            is_interior=loc.is_interior,
            prop_trajectory=PropTrajectoryMode.RETAINED_IN_HAND,
            frame0_plate_rule="Frame 0 keeps character torso, arms, and handled prop visible together without cut-in cropping.",
            canonical_room_ref=loc.canonical_room_ref,
            character_look_refs=look_refs,
            canonical_prop_refs=loc.canonical_props,
        )
    )

    # Shot D: Primary Spoken Line / Dramatic Turn
    s_d = _pick_distinct_non_cutin_scale(ShotScale.MEDIUM, prev_scale, allow_cut_ins)
    prev_scale = s_d
    speaker_spec = (
        CHARACTER_REFERENCE_BIBLE.get(scene.dialogue_speaker_key)
        if scene.dialogue_speaker_key
        else None
    )
    voice_id: str | None = None
    if scene.dialogue_mode != SpeechMode.SILENT:
        if scene.dialogue_speaker_key and scene.dialogue_speaker_key in VOICE_PROFILE_REGISTRY:
            voice_id = scene.dialogue_speaker_key
        elif speaker_spec and speaker_spec.voice_profile_id:
            voice_id = speaker_spec.voice_profile_id
        else:
            for ck in scene.character_keys:
                cspec = CHARACTER_REFERENCE_BIBLE.get(ck)
                if cspec and cspec.voice_profile_id:
                    voice_id = cspec.voice_profile_id
                    break
            if not voice_id:
                voice_id = "freddie_17_congested"
    comp_d = (
        "over_the_shoulder"
        if len(look_refs) >= 2 and scene.dialogue_mode == SpeechMode.ONSCREEN_LIP_SYNC
        else "single"
    )
    cuts.append(
        CutAnimationSpec(
            cut_id=f"{prefix}-D",
            label=f"{scene.title} — Key Turn & Reaction",
            single_keyframe_ref=f"production_drive/SC_{scene.scene_number:03d}/02_KEYFRAMES/{prefix}-D.png",
            action_prompt=(
                f"Locked {s_d.value.replace('_', '-')} {comp_d.replace('_', '-')} inside {loc.name} holding on "
                f"facial micro-acting, posture shift, and eye-line reaction across the beat."
            ),
            spoken_line=scene.dialogue_line,
            speech_mode=scene.dialogue_mode,
            voice_profile_id=voice_id,
            framing_lens=SCALE_TO_LENS_MM[s_d],
            shot_scale=s_d,
            composition=comp_d,
            is_interior=loc.is_interior,
            prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
            frame0_plate_rule="Frame 0 holds balanced conversational headroom and clean eyeline.",
            canonical_room_ref=loc.canonical_room_ref,
            character_look_refs=look_refs,
            canonical_prop_refs=loc.canonical_props[:1],
        )
    )

    # Optional Shot E: Closing Hold / Button Beat
    if close_clean:
        s_e = _pick_distinct_non_cutin_scale(ShotScale.MEDIUM_CLOSE, prev_scale, allow_cut_ins)
        cuts.append(
            CutAnimationSpec(
                cut_id=f"{prefix}-E",
                label=f"{scene.title} — Closing Button Hold",
                single_keyframe_ref=f"production_drive/SC_{scene.scene_number:03d}/02_KEYFRAMES/{prefix}-E.png",
                action_prompt=(
                    f"Locked {s_e.value.replace('_', '-')} closing hold in {loc.name}. {close_clean}"
                ),
                framing_lens=SCALE_TO_LENS_MM[s_e],
                shot_scale=s_e,
                composition="two_shot" if len(look_refs) >= 2 else "single",
                is_interior=loc.is_interior,
                prop_trajectory=PropTrajectoryMode.STATIC_IN_PLACE,
                frame0_plate_rule="Frame 0 holds final emotional button posture before straight cut.",
                canonical_room_ref=loc.canonical_room_ref,
                character_look_refs=look_refs,
                canonical_prop_refs=loc.canonical_props[:1],
            )
        )

    return cuts


_BANNED_CAMERA_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("pan", re.compile(r"\bpans?\b|\bpanning\b|\bwhip[\s-]?pan\b", re.I)),
    ("tilt", re.compile(r"\btilts?\b|\btilting\b", re.I)),
    ("zoom", re.compile(r"\bzooms?\b|\bzooming\b|\bpush[\s-]?in\b|\bpull[\s-]?back\b", re.I)),
    ("dolly/track", re.compile(r"\bdolly\b|\btracking\s+shot\b|\bcrane\s+shot\b", re.I)),
)

_BANNED_TEXT_WRITING_REGEX = re.compile(
    r"\b(?:writes?|writing|scribbles?|penciling|scrawls?|letters?\s+appear)\b[^.]{0,55}\b(?:words?|letters?|paper|page|margin|power\s+to\s+the\s+people)\b",
    re.I,
)
_BANNED_TRANSITION_REGEX = re.compile(
    r"\b(?:dissolve\s+to|cross[\s-]?dissolve|smash\s+cut\s+to|match\s+cut\s+to|fade\s+to\s+black|wipe\s+to)\b",
    re.I,
)
_BANNED_INDOOR_DEBRIS_REGEX = re.compile(
    r"\b(?:leaves?\s+blowing|blowing\s+leaves|autumn\s+leaves\s+drifting|snow\s+drifting\s+indoors|confetti\s+wind)\b",
    re.I,
)
_BANNED_TRADEMARK_REGEX = re.compile(r"\bsnoopy\b", re.I)

_EXPOSED_EMPTY_CHAIR_REGEX = re.compile(
    r"\b(?:(?:empty|vacant|unoccupied)\s+(?!captain'?s\s+chair)(?:[a-z-]+\s+){0,2}(?:chair|seat)"
    r"|shows?\s+(?:the\s+|an?\s+|his\s+|her\s+)?empty\s+(?!captain'?s\s+chair)(?:[a-z-]+\s+){0,2}(?:chair|seat))\b",
    re.I,
)
_CHAIR_EXCLUSION_REGEX = re.compile(
    r"\b(?:chair\s+(?:is\s+|completely\s+)?behind\s+(?:the\s+)?camera"
    r"|past\s+the\s+(?:desk\s+)?chairs?"
    r"|never\s+shown\s+empty"
    r"|no\s+empty\s+chair"
    r"|chair\s+(?:is\s+)?excluded"
    r"|excludes?\s+(?:[a-z']+\s+)?chair"
    r"|without\s+(?:showing|exposing)\s+(?:an?\s+|the\s+)?(?:empty\s+)?chair)\b",
    re.I,
)
_SUSPENDED_MOTION_REGEX = re.compile(
    r"\b(?:hangs?\s+in\s+mid[- ]?air"
    r"|suspended\s+(?:in\s+)?mid[- ]?(?:air|arc|throw)"
    r"|stops?\s+mid[- ]?(?:air|arc|throw|toss|fall)"
    r"|freezes?\s+mid[- ]?(?:air|arc|throw|fall)"
    r"|incomplete\s+(?:arc|toss|throw|movement)"
    r"|without\s+(?:ever\s+)?landing)\b",
    re.I,
)
_TRUNCATED_TOSS_REGEX = re.compile(
    r"\b(?:toss(?:es|ing)?|throws?|throwing|flings?|flinging|pitches?|pitching|hurls?|hurling)\b"
    r"[^.!?]{0,70}\binto\s+the\s+air\b"
    r"(?![^.!?]*\b(?:lands?|settles?|flutters?\s+down|drops?\s+(?:down|into|onto)|falls?\s+(?:down|into|onto)"
    r"|arcs?\s+(?:down|into|off)|exits?|clears?\b|off[- ]?(?:frame|screen)|out\s+of\s+frame|onto\b)\b)",
    re.I,
)
_COMPLETED_EXIT_REGEX = re.compile(
    r"\b(?:off[- ]?(?:frame|screen)"
    r"|out\s+of\s+(?:frame|sight|corridor\s+view)"
    r"|exits?\s+(?:cleanly|completely|past|frame|off|through|out|the)"
    r"|exit\s+(?:past|off|frame)"
    r"|lifts?\s+clear"
    r"|clears?\s+(?:the\s+)?(?:lower\s+|upper\s+)?(?:frame|corridor|doorway)"
    r"|past\s+the\s+(?:[a-z-]+\s+){0,2}(?:border|doorway|frame)"
    r"|below\s+(?:the\s+)?(?:dark\s+|black\s+)?ridge"
    r"|behind\s+the\s+(?:low\s+)?(?:dark\s+|black\s+)?ridge"
    r"|walks?\s+out"
    r"|retreats?\s+into)\b",
    re.I,
)
_COMPLETED_LANDING_REGEX = re.compile(
    r"\b(?:settles?\b|lands?\b|drops?\s+(?:briskly\s+|cleanly\s+|rapidly\s+)?(?:in|into|onto|straight)"
    r"|rests?\s+(?:inside|on|against|motionless))\b",
    re.I,
)


RAW_SHEET_IMAGE_REF_REGEX = re.compile(
    r"(?:4[-_]?walls(?:[-_]\d+)?(?:\.(?:png|jpe?g|webp))?$|2x2[_-]?grid|turnaround|(?:^|/)(?:char|prop)[_-]sheet|faf5e8|references/(?:rooms|characters|props)/)",
    re.I,
)
_SLOW_MOTION_GENERATION_REGEX = re.compile(
    r"\b(?<!zero\s)(?<!no\s)(?:slow[- ]?motion(?:\s+(?:generation|clip|footage|drift))?|0\.[1-9]\d*x\s*(?:speed|slow)|stretch\s+(?:8s\s+|10s\s+)?to\s+15s|slomo|time[- ]?stretch(?:ed|ing)?)\b",
    re.I,
)
_SELF_DRAWING_INSERT_REGEX = re.compile(
    r"\b(?:draw\s+a\s+picture|draws?\s+(?:the\s+whole|itself|by\s+itself)|self[- ]?drawing|strokes?\s+appear\s+without\s+(?:a\s+)?hand)\b",
    re.I,
)
_DRAWING_MICRO_STROKE_ACTION_REGEX = re.compile(
    r"\b(?:charcoal|sketch(?:ing)?|pencil|kneaded\s+eraser|contour\s+line|drawing\s+(?:sheet|pad|paper))\b",
    re.I,
)


def _normalize_prop_trajectory(traj: PropTrajectoryMode | str) -> PropTrajectoryMode:
    return traj if isinstance(traj, PropTrajectoryMode) else PropTrajectoryMode(str(traj))


def _normalize_cutaway_tier(tier: CutawayTier | str) -> CutawayTier:
    return tier if isinstance(tier, CutawayTier) else CutawayTier(str(tier))


def compile_15s_cut_prompt(
    cut: CutAnimationSpec,
    image_references: Sequence[str],
    rules: AnimationRulesConfig | None = None,
) -> str:
    """Validates all locked-camera 2D guardrails and compiles a 15-second Veo prompt."""
    cfg = rules or AnimationRulesConfig()
    errors: list[str] = []

    if len(image_references) != 1 or not str(image_references[0]).strip():
        errors.append(
            f"[{cut.cut_id}] Single-Keyframe Reference Guard: expected strictly 1 starting keyframe "
            f"reference (got {len(image_references)}) to prevent end-frame interpolation snap-back."
        )
    elif cfg.enforce_composed_keyframe_bridge and RAW_SHEET_IMAGE_REF_REGEX.search(str(image_references[0]).strip()):
        errors.append(
            f"[{cut.cut_id}] SHOT_FIRST_FRAME_KEYFRAME Composed Keyframe Bridge: "
            f"'{str(image_references[0]).strip()}' is a raw turnaround/prop/4-wall sheet. "
            "Stage 2 video MUST receive a composed 16:9 starting keyframe PNG only."
        )

    scale = _normalize_scale(cut.shot_scale)
    lens_norm = cut.framing_lens.strip().lower()
    if not cfg.allow_cut_ins:
        if (
            scale in DISALLOWED_CUTIN_SCALES
            or cut.composition == "tactile_insert"
            or lens_norm in {"65mm", "85mm"}
        ):
            errors.append(
                f"[{cut.cut_id}] No Cut-In Scale & Insert Guard: shot_scale='{scale.value}', "
                f"composition='{cut.composition}', lens='{cut.framing_lens}' violates allow_cut_ins=False. "
                "Clamp to wide (24mm), medium_wide (28mm), medium (35mm), or medium_close (50mm)."
            )

    prompt_text = cut.action_prompt or ""
    combined_visual_text = " ".join(
        part
        for part in (
            prompt_text,
            cut.frame0_plate_rule or "",
            cut.depth_staging.foreground if cut.depth_staging else "",
            cut.depth_staging.midground if cut.depth_staging else "",
            cut.depth_staging.background if cut.depth_staging else "",
            *(b.action for b in cut.timed_beats),
            cut.micro_acting_note or "",
        )
        if part
    )
    for kind, pat in _BANNED_CAMERA_PATTERNS:
        allowed = (
            (kind == "pan" and cfg.allow_pan)
            or (kind == "tilt" and cfg.allow_tilt)
            or (kind == "zoom" and cfg.allow_zoom)
        )
        if not allowed and pat.search(prompt_text):
            errors.append(
                f"[{cut.cut_id}] Locked-Camera Guard: banned '{kind}' movement token in action_prompt."
            )

    if not cfg.allow_text_writing_on_paper and _BANNED_TEXT_WRITING_REGEX.search(prompt_text):
        errors.append(
            f"[{cut.cut_id}] No Text-Writing Guard: live handwriting/letter generation on paper causes glyph gibberish."
        )

    if not cfg.allow_transitions_or_dissolves and _BANNED_TRANSITION_REGEX.search(prompt_text):
        errors.append(
            f"[{cut.cut_id}] Straight-Cut Guard: multi-clip transition/dissolve directive found inside single cut prompt."
        )

    if cut.is_interior and cfg.forbid_indoor_weather_debris and _BANNED_INDOOR_DEBRIS_REGEX.search(prompt_text):
        errors.append(
            f"[{cut.cut_id}] Indoor Debris Guard: outdoor blowing leaves/debris hallucination forbidden inside interior room."
        )

    if _BANNED_TRADEMARK_REGEX.search(prompt_text):
        errors.append(
            f"[{cut.cut_id}] Trademark Safe-Prop Guard: replace 'Snoopy' in visual action_prompt with generic 'white plush beagle'."
        )

    if not cfg.allow_slow_motion_in_generation and not cfg.video_spec_override:
        slow_mo = _SLOW_MOTION_GENERATION_REGEX.search(combined_visual_text)
        if slow_mo:
            errors.append(
                f"[{cut.cut_id}] No Slow-Motion Generation Guard: matched '{slow_mo.group(0)}'. "
                "Render real-time 1.0x motion only (never slow-mo/stretch to fill 15.0s)."
            )

    if cfg.single_micro_stroke_insert_lock:
        self_draw = _SELF_DRAWING_INSERT_REGEX.search(combined_visual_text)
        if self_draw:
            errors.append(
                f"[{cut.cut_id}] Single Micro-Stroke Insert Choreography Lock: matched '{self_draw.group(0)}'. "
                "Specify one intentional hand stroke on pre-drawn artwork instead of self-drawing lines."
            )

    # v1.3.1 Guard 1: Empty-Chair POV Continuity Guard
    look_refs = tuple(cut.character_look_refs)
    chair_check_text = " ".join(
        part
        for part in (
            prompt_text,
            cut.frame0_plate_rule or "",
            cut.depth_staging.foreground if cut.depth_staging else "",
            cut.depth_staging.midground if cut.depth_staging else "",
            cut.depth_staging.background if cut.depth_staging else "",
        )
        if part
    )
    if not look_refs:
        empty_chair_match = _EXPOSED_EMPTY_CHAIR_REGEX.search(chair_check_text)
        if empty_chair_match and not _CHAIR_EXCLUSION_REGEX.search(chair_check_text):
            errors.append(
                f"[{cut.cut_id}] Empty-Chair POV Continuity Guard: non-character cutaway exposes "
                f"'{empty_chair_match.group(0)}' without framing past/excluding the occupied seat."
            )

    # v1.3.1 Guard 2: Completed-Movement Physics Guard
    prop_traj = _normalize_prop_trajectory(cut.prop_trajectory)
    traj_text = " ".join(
        [prompt_text, cut.frame0_plate_rule or ""]
        + [b.action for b in cut.timed_beats]
    )
    suspended_match = _SUSPENDED_MOTION_REGEX.search(traj_text) or _TRUNCATED_TOSS_REGEX.search(traj_text)
    if suspended_match:
        errors.append(
            f"[{cut.cut_id}] Completed-Movement Physics Guard: truncated or mid-air suspended motion "
            f"('{suspended_match.group(0)}') blocked."
        )
    elif prop_traj == PropTrajectoryMode.EXIT_FRAME_CLEAN and not _COMPLETED_EXIT_REGEX.search(traj_text):
        errors.append(
            f"[{cut.cut_id}] Completed-Movement Physics Guard: prop_trajectory='exit_frame_clean' "
            "requires an explicit off-frame exit or clear completion."
        )
    elif prop_traj == PropTrajectoryMode.ENTER_FROM_OFFSCREEN and not _COMPLETED_LANDING_REGEX.search(traj_text):
        errors.append(
            f"[{cut.cut_id}] Completed-Movement Physics Guard: prop_trajectory='enter_from_offscreen' "
            "requires an explicit landing or settle completion."
        )

    # v1.3.1 Guard 3: Purposeful Bridge Cutaway Guard
    tier = _normalize_cutaway_tier(cut.cutaway_tier)
    if tier == CutawayTier.OPTIONAL_MOTIF and not (
        (cut.say_see_trigger and cut.say_see_trigger.strip())
        or (cut.bridge_purpose and cut.bridge_purpose.strip())
    ):
        errors.append(
            f"[{cut.cut_id}] Purposeful Bridge Cutaway Guard: cutaway_tier='OPTIONAL_MOTIF' requires "
            "a say_see_trigger or bridge_purpose."
        )

    if errors:
        raise PipelineValidationError(" | ".join(errors))

    # v1.3.0: Emit a single concise `Cast visuals:` line once per cut — never expand
    # 35-word wardrobe blocks inline across action_prompt, depth_staging, timed_beats, or location names!
    cast_visuals_clause = format_cast_visuals_line(look_refs)

    parts: list[str] = [
        (
            f"15-second locked-off {cut.framing_lens} static-camera traditional 2D hand-drawn cel-animated shot "
            f"(1980s Studio Ghibli / warm watercolor background plates, crisp ink linework, {scale.value} framing, "
            "zero camera pan, zero tilt, zero zoom, edge-to-edge 16:9 composition with zero black letterbox bars)."
        ),
    ]
    if cast_visuals_clause:
        parts.append(cast_visuals_clause)

    if cfg.multiplane_2d_lock:
        parts.append(
            "Multiplane 2D lock: crisp flat cel planes over hand-painted matte plates only, zero 3D CGI mesh extrusion or orbital camera drift."
        )

    parts.append(prompt_text.strip())

    if cfg.single_micro_stroke_insert_lock and _DRAWING_MICRO_STROKE_ACTION_REGEX.search(combined_visual_text):
        parts.append(
            "Micro-stroke choreography lock: hand executes one crisp intentional stroke only on pre-drawn artwork (no auto-completing sketch)."
        )

    if cfg.mid_motion_negative_surface_lock:
        if cfg.negative_surface_locks:
            surface_items = list(cfg.negative_surface_locks)
        else:
            surface_items = []
            if any("freddie" in r or "alfredo" in r for r in look_refs):
                surface_items.append("bare watchless left wrist")
            surface_items.extend(
                ["locked wardrobe collars/cuffs", "zero spontaneous wristwatches or added props/furniture"]
            )
        parts.append(f"Mid-motion negative surface lock: {', '.join(surface_items)}.")

    if cut.frame0_plate_rule and cut.frame0_plate_rule.strip():
        parts.append(f"Frame-0 continuity plate: {cut.frame0_plate_rule.strip()}")

    if cut.depth_staging is not None:
        parts.append(
            f"Depth staging — Foreground: {cut.depth_staging.foreground} "
            f"Midground: {cut.depth_staging.midground} "
            f"Background: {cut.depth_staging.background}"
        )

    if cut.timed_beats:
        beats_str = "; ".join(f"[{b.window}] {b.action}" for b in cut.timed_beats)
        parts.append(f"Timing beats: {beats_str}")

    if cut.micro_acting_note and cut.micro_acting_note.strip():
        parts.append(f"Micro-acting: {cut.micro_acting_note.strip()}")

    speech_mode = _normalize_speech_mode(cut.speech_mode)
    voice_desc = (
        VOICE_PROFILE_REGISTRY.get(cut.voice_profile_id, "natural period character voice")
        if cut.voice_profile_id
        else "natural period character voice"
    )
    foley_suffix = (
        ", zero musical score, zero unprompted speech or vocal sighs"
        if cfg.diegetic_foley_only_lock
        else ""
    )

    if speech_mode == SpeechMode.SILENT or not cut.spoken_line:
        parts.append(
            f"Audio: quiet natural 1981 analog room tone and subtle diegetic foley only (zero spoken dialogue{foley_suffix}, mouths remain closed)."
        )
    elif speech_mode == SpeechMode.ONSCREEN_LIP_SYNC:
        parts.append(
            f'Audio (onscreen 1.0x frame-accurate lip-sync, {voice_desc}): character speaks onscreen: "{cut.spoken_line.strip()}"'
        )
    elif speech_mode == SpeechMode.OFFSCREEN_VOICEOVER:
        if cfg.voice_continuity_strategy == VoiceContinuityStrategy.EXTERNAL_UNIFIED_STEM:
            parts.append(
                "Audio: subtle 1981 room tone and diegetic foley only (zero generated speech; "
                f"continuous narrator master voice-over stem is mixed in post{foley_suffix}; onscreen mouths remain closed)."
            )
        else:
            parts.append(
                f'Audio (offscreen narrator voice-over, {voice_desc}; onscreen mouths remain closed): "{cut.spoken_line.strip()}"'
            )

    return " ".join(parts)


def export_voiceover_script(
    cuts: Sequence[CutAnimationSpec] | None = None,
) -> dict[str, Any]:
    target_cuts = cuts if cuts is not None else SCENE_01_17_CUTS
    cues: list[dict[str, Any]] = []
    lines: list[str] = []
    for idx, cut in enumerate(target_cuts):
        if _normalize_speech_mode(cut.speech_mode) == SpeechMode.OFFSCREEN_VOICEOVER and cut.spoken_line:
            start_s = idx * 15
            end_s = start_s + 15
            cues.append(
                {
                    "cut_id": cut.cut_id,
                    "clip_index": idx,
                    "timeline_window": f"{start_s:02d}s-{end_s:02d}s",
                    "voice_profile_id": cut.voice_profile_id or "freddie_17_congested",
                    "spoken_line": cut.spoken_line,
                }
            )
            lines.append(cut.spoken_line.strip())
    return {
        "voice_profile_id": "freddie_17_congested",
        "voice_description": VOICE_PROFILE_REGISTRY["freddie_17_congested"],
        "offscreen_voiceover_cues": cues,
        "combined_freddie_master_narration": " ".join(lines),
    }


# ---------------------------------------------------------------------------
# Pure-Python PNG <28-Luma Letterbox Auto-Cropper (Stage 1 Frame-0 Hygiene)
# ---------------------------------------------------------------------------

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _paeth_predictor(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def _make_png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def build_test_letterboxed_png(
    width: int,
    height: int,
    top_bar: int = 0,
    bottom_bar: int = 0,
    bar_rgb: tuple[int, int, int] = (8, 8, 8),
    body_rgb: tuple[int, int, int] = (186, 142, 92),
) -> bytes:
    raw_rows = bytearray()
    for y in range(height):
        raw_rows.append(0)  # Filter type 0 (None)
        is_bar = y < top_bar or y >= (height - bottom_bar)
        r, g, b = bar_rgb if is_bar else body_rgb
        raw_rows.extend(bytes((r, g, b)) * width)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows))
    return (
        PNG_SIGNATURE
        + _make_png_chunk(b"IHDR", ihdr)
        + _make_png_chunk(b"IDAT", idat)
        + _make_png_chunk(b"IEND", b"")
    )


def auto_crop_png_letterbox_bars(
    png_bytes: bytes, luma_threshold: int = 28
) -> tuple[bytes, dict[str, Any]]:
    """Detects and strips thin top/bottom <28-luma black letterbox bars from 8-bit RGB/RGBA PNGs."""
    passthrough_stats = {
        "cropped": False,
        "top_rows_removed": 0,
        "bottom_rows_removed": 0,
    }
    if len(png_bytes) < 33 or png_bytes[:8] != PNG_SIGNATURE:
        return png_bytes, passthrough_stats

    pos = 8
    width = height = bit_depth = color_type = interlace = 0
    idat_parts: list[bytes] = []
    while pos + 8 <= len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        ctype = png_bytes[pos + 4 : pos + 8]
        chunk_end = pos + 8 + length
        if chunk_end + 4 > len(png_bytes):
            return png_bytes, passthrough_stats
        cdata = png_bytes[pos + 8 : chunk_end]
        if ctype == b"IHDR" and length >= 13:
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack(
                ">IIBBBBB", cdata[:13]
            )
        elif ctype == b"IDAT":
            idat_parts.append(cdata)
        elif ctype == b"IEND":
            break
        pos = chunk_end + 4

    if (
        width <= 0
        or height < 16
        or bit_depth != 8
        or interlace != 0
        or color_type not in (2, 6)
        or not idat_parts
    ):
        return png_bytes, passthrough_stats

    bpp = 3 if color_type == 2 else 4
    stride = width * bpp
    decompressed = zlib.decompress(b"".join(idat_parts))
    if len(decompressed) < height * (1 + stride):
        return png_bytes, passthrough_stats

    rows: list[bytearray] = []
    prev = bytearray(stride)
    offset = 0
    for _ in range(height):
        ftype = decompressed[offset]
        offset += 1
        cur = bytearray(decompressed[offset : offset + stride])
        offset += stride
        if ftype == 1:
            for i in range(bpp, stride):
                cur[i] = (cur[i] + cur[i - bpp]) & 0xFF
        elif ftype == 2:
            for i in range(stride):
                cur[i] = (cur[i] + prev[i]) & 0xFF
        elif ftype == 3:
            for i in range(stride):
                left = cur[i - bpp] if i >= bpp else 0
                cur[i] = (cur[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif ftype == 4:
            for i in range(stride):
                left = cur[i - bpp] if i >= bpp else 0
                up = prev[i]
                up_left = prev[i - bpp] if i >= bpp else 0
                cur[i] = (cur[i] + _paeth_predictor(left, up, up_left)) & 0xFF
        elif ftype != 0:
            return png_bytes, passthrough_stats
        rows.append(cur)
        prev = cur

    def _row_is_dark_bar(row: bytearray) -> bool:
        total_luma = 0.0
        bright_pixels = 0
        for x in range(0, stride, bpp):
            luma = 0.2126 * row[x] + 0.7152 * row[x + 1] + 0.0722 * row[x + 2]
            total_luma += luma
            if luma >= luma_threshold + 14:
                bright_pixels += 1
        mean_luma = total_luma / width
        return mean_luma < luma_threshold and (bright_pixels / width) < 0.02

    max_bar = max(1, int(height * 0.18))
    top_trim = 0
    while top_trim < max_bar and _row_is_dark_bar(rows[top_trim]):
        top_trim += 1

    bottom_trim = 0
    while (
        bottom_trim < max_bar
        and (height - 1 - bottom_trim) > top_trim
        and _row_is_dark_bar(rows[height - 1 - bottom_trim])
    ):
        bottom_trim += 1

    new_height = height - top_trim - bottom_trim
    if (top_trim == 0 and bottom_trim == 0) or new_height < int(height * 0.64):
        return png_bytes, {
            "cropped": False,
            "original_width": width,
            "original_height": height,
            "cropped_width": width,
            "cropped_height": height,
            "top_rows_removed": 0,
            "bottom_rows_removed": 0,
        }

    out_raw = bytearray()
    for row in rows[top_trim : height - bottom_trim]:
        out_raw.append(0)
        out_raw.extend(row)

    ihdr = struct.pack(">IIBBBBB", width, new_height, 8, color_type, 0, 0, 0)
    cropped_png = (
        PNG_SIGNATURE
        + _make_png_chunk(b"IHDR", ihdr)
        + _make_png_chunk(b"IDAT", zlib.compress(bytes(out_raw)))
        + _make_png_chunk(b"IEND", b"")
    )
    return cropped_png, {
        "cropped": True,
        "original_width": width,
        "original_height": height,
        "cropped_width": width,
        "cropped_height": new_height,
        "top_rows_removed": top_trim,
        "bottom_rows_removed": bottom_trim,
    }


# ---------------------------------------------------------------------------
# Phase 2: SceneAutoResolver & Reference Sheet / Room360 Engine + 2x2 PNG Grid
# ---------------------------------------------------------------------------

NEUTRAL_PLATE_HEX: str = "#FAF5E8"
NEUTRAL_PLATE_RGB: tuple[int, int, int] = (250, 245, 232)

EIGHT_ARM_REQUIRED_ANGLES: tuple[str, ...] = (
    "front_neutral",
    "three_quarter_front_left",
    "profile_left",
    "back_rear",
    "three_quarter_back_right",
    "profile_right",
    "hands_and_arms_study",
    "full_body_action_pose",
)

_ANTI_CAD_CLICHE_REGEX = re.compile(
    r"\b(?:orthographic\s+cad(?:\s+elevation)?|cad\s+elevation|architectural\s+blueprint|auto[- ]?cad|technical\s+wireframe|3d\s+iso\s+cutaway)\b",
    re.I,
)
_MULTI_CHAR_REGEX = re.compile(
    r"\b(?:multi[- ]?character|two\s+characters?\s+grid|duo\s+turnaround|group\s+lineup)\b",
    re.I,
)
_CHARACTER_PRESENCE_IN_EMPTY_PLATE_REGEX = re.compile(
    r"\b(?:freddie|irene|lorene|esperanza|jose|landesman|callen|lenny|natalie|roddie|boy\s+sitting|girl\s+standing|teenager|figure\s+seated)\b",
    re.I,
)
_PLUGGED_IN_REGEX = re.compile(
    r"\b(?:plugged\s+into\s+(?:the\s+)?(?:wall\s+)?outlet|cord\s+inserted\s+in\s+socket)\b",
    re.I,
)
_STAIRS_OR_SECOND_STORY_REGEX = re.compile(
    r"\b(?:staircase|stairwell|second[- ]?story|upstairs\s+landing|upper\s+balcony\s+stairs|spiral\s+stairs)\b",
    re.I,
)


@dataclass(frozen=True)
class CharacterSheetSpec:
    sheet_id: str
    character_key: str
    look_ref_id: str
    display_name: str
    visual_descriptor: str
    single_character_only: bool = True
    looks_count: int = 1
    multi_character_grid: bool = False
    eight_arm_multi_angle_lock: bool = True
    required_angles: tuple[str, ...] = EIGHT_ARM_REQUIRED_ANGLES
    background_hex: str = NEUTRAL_PLATE_HEX
    negative_surface_locks: tuple[str, ...] = ()


@dataclass(frozen=True)
class SceneSheetSpec:
    sheet_id: str
    canonical_room_ref: str
    room_title: str
    architecture_description: str
    strict_sheet_count: int = 1
    character_free: bool = True
    ghibli_gouache_style_lock: bool = True
    chair_free_pov: bool = False
    partial_desk_edge_only: bool = False


@dataclass(frozen=True)
class WallArtBinding:
    art_id: str
    label: str
    bound_wall: str


@dataclass(frozen=True)
class RoomWallSpec:
    angle_deg: int
    wall_direction: str
    description: str
    adjacent_left_overlap_cue: str
    adjacent_right_overlap_cue: str
    door_count: int
    window_count: int
    desk_count: int = 0
    appliance_ids: tuple[str, ...] = ()
    art_ids_present: tuple[str, ...] = ()


@dataclass(frozen=True)
class Room360Spec:
    room_ref_id: str
    room_title: str
    expected_door_count: int
    expected_window_count: int
    walls: tuple[RoomWallSpec, ...]
    single_story_only: bool = False
    unplugged_empty_outlet: bool = False
    single_continuous_desk: bool = False
    chair_free_pov: bool = False
    partial_desk_edge_only: bool = False
    wall_art_bindings: tuple[WallArtBinding, ...] = ()
    single_pass_2x2_prompt: bool = False


def load_engineering_protocol() -> dict[str, Any]:
    if not MOVIE_BIBLE_JSON_PATH.is_file():
        return {"strict4k15s24fpsOnly": True, "currentSceneNumber": 3, "approvedScenes": {}}
    raw = json.loads(MOVIE_BIBLE_JSON_PATH.read_text(encoding="utf-8"))
    proto = raw.get("engineeringProtocol")
    if isinstance(proto, Mapping):
        return dict(proto)
    return {"strict4k15s24fpsOnly": True, "currentSceneNumber": 3, "approvedScenes": {}}


def resolve_scene_asset_reuse(
    scene_number: int,
    *,
    approved_scenes: Mapping[str, Mapping[str, Any]] | None = None,
    existing_file_paths: Sequence[str] | None = None,
    allow_cut_ins: bool = False,
    plan_mode: PlanMode | str | None = None,
    drive_root: str | None = None,
) -> dict[str, Any]:
    """Resolves strictly earlier LOCKED_APPROVED assets as REUSED_LOCKED vs missing DELTA_TO_GENERATE."""
    scene = resolve_screenplay_scene(scene_number)
    loc = MASTER_LOCATION_BIBLE[scene.location_key]
    proto = load_engineering_protocol()
    approved_map: Mapping[str, Any] = (
        approved_scenes if approved_scenes is not None else proto.get("approvedScenes", {})
    )
    existing_set = {str(p).strip().lstrip("/") for p in (existing_file_paths or ())}

    locked_room_src: dict[str, int] = {}
    locked_char_src: dict[str, int] = {}
    locked_prop_src: dict[str, int] = {}

    for scene_key, lock in approved_map.items():
        if not str(scene_key).isdigit():
            continue
        locked_num = int(scene_key)
        if locked_num >= scene.scene_number or lock.get("status") != "LOCKED_APPROVED":
            continue
        room_ref_l = str(lock.get("canonicalRoomRef") or "").strip()
        if room_ref_l and room_ref_l not in locked_room_src:
            locked_room_src[room_ref_l] = locked_num
        for cref in lock.get("approvedCharacterRefs") or ():
            if cref and cref not in locked_char_src:
                locked_char_src[str(cref)] = locked_num
        for pref in lock.get("approvedPropRefs") or ():
            if pref and pref not in locked_prop_src:
                locked_prop_src[str(pref)] = locked_num

    rooms_manifest: Mapping[str, Any] = REFERENCE_MANIFEST.get("rooms", {})
    chars_manifest: Mapping[str, Any] = REFERENCE_MANIFEST.get("characters", {})
    props_manifest: Mapping[str, Any] = REFERENCE_MANIFEST.get("props", {})

    room_ref = loc.canonical_room_ref
    room_file = _extract_manifest_file_path(
        rooms_manifest.get(room_ref),
        f"public/references/rooms/{room_ref}.png",
    )
    room_inherited = locked_room_src.get(room_ref)
    room_reused = room_inherited is not None or room_file in existing_set
    room_delta = {
        "assetKind": "room",
        "refId": room_ref,
        "filePath": room_file,
        "status": "REUSED_LOCKED" if room_reused else "DELTA_TO_GENERATE",
        "inheritedFromScene": room_inherited,
        "reason": (
            f"Reusing locked room 360° master from approved Scene {room_inherited:03d}"
            if room_inherited is not None
            else ("Found verified room file on disk" if room_file in existing_set else "New location plate required before Stage 1 keyframes")
        ),
    }

    char_deltas: list[dict[str, Any]] = []
    for ck in scene.character_keys:
        cspec = CHARACTER_REFERENCE_BIBLE.get(ck)
        if not cspec:
            continue
        cfile = _extract_manifest_file_path(
            chars_manifest.get(cspec.look_ref_id),
            f"public/references/characters/{cspec.look_ref_id}.png",
        )
        cinherited = locked_char_src.get(cspec.look_ref_id)
        creused = cinherited is not None or cfile in existing_set
        char_deltas.append(
            {
                "assetKind": "character",
                "refId": cspec.look_ref_id,
                "filePath": cfile,
                "status": "REUSED_LOCKED" if creused else "DELTA_TO_GENERATE",
                "inheritedFromScene": cinherited,
                "reason": (
                    f"Reusing locked character turnaround from approved Scene {cinherited:03d}"
                    if cinherited is not None
                    else ("Found verified character sheet on disk" if cfile in existing_set else f"Generate new single-character look sheet for '{cspec.look_ref_id}'")
                ),
            }
        )

    prop_deltas: list[dict[str, Any]] = []
    for pref in loc.canonical_props:
        pfile = _extract_manifest_file_path(
            props_manifest.get(pref),
            f"public/references/props/{pref}.png",
        )
        pinherited = locked_prop_src.get(pref)
        preused = pinherited is not None or pfile in existing_set
        prop_deltas.append(
            {
                "assetKind": "prop",
                "refId": pref,
                "filePath": pfile,
                "status": "REUSED_LOCKED" if preused else "DELTA_TO_GENERATE",
                "inheritedFromScene": pinherited,
                "reason": (
                    f"Reusing locked prop sheet from approved Scene {pinherited:03d}"
                    if pinherited is not None
                    else ("Found verified prop sheet on disk" if pfile in existing_set else f"Generate missing prop sheet delta '{pref}'")
                ),
            }
        )

    all_deltas = [room_delta, *char_deltas, *prop_deltas]
    reused_count = sum(1 for d in all_deltas if d["status"] == "REUSED_LOCKED")
    delta_count = sum(1 for d in all_deltas if d["status"] == "DELTA_TO_GENERATE")

    if plan_mode is not None:
        effective_mode = (
            plan_mode if isinstance(plan_mode, PlanMode) else PlanMode(str(plan_mode).strip().upper())
        )
    else:
        effective_mode = resolve_default_plan_mode(scene)

    droot = _sanitize_drive_root(
        drive_root or os.environ.get("FLORES_DRIVE_ROOT") or "production_drive",
        "production_drive",
    )
    sc_folder = f"SC_{scene.scene_number:03d}"
    cuts = compile_scene_shot_list(
        scene.scene_number, allow_cut_ins=allow_cut_ins, plan_mode=effective_mode
    )
    linear_ids = [c.cut_id for c in cuts]
    assert_linear_chronological_order(linear_ids)
    linear_items = [
        {
            "queueIndex": idx,
            "cutId": c.cut_id,
            "title": c.label,
            "singleKeyframeRef": c.single_keyframe_ref,
            "outputClipPath": f"{droot}/{sc_folder}/03_RAW_15S_4K_ROLLS/{c.cut_id}.mov",
        }
        for idx, c in enumerate(cuts)
    ]

    return {
        "sceneNumber": scene.scene_number,
        "sceneTitle": scene.title,
        "slugline": scene.slugline,
        "locationKey": scene.location_key,
        "planMode": effective_mode.value,
        "room": room_delta,
        "characters": char_deltas,
        "props": prop_deltas,
        "reusedLockedCount": reused_count,
        "deltaToGenerateCount": delta_count,
        "linearQueueCutIds": linear_ids,
        "linearQueueItems": linear_items,
        "readyForLinearShotQueue": delta_count == 0,
    }


def compile_character_sheet_prompt(spec: CharacterSheetSpec) -> dict[str, Any]:
    errors: list[str] = []
    bg = spec.background_hex.strip().upper()
    angles = spec.required_angles
    if not spec.single_character_only or spec.multi_character_grid or spec.looks_count != 1:
        errors.append(
            f"Character sheet '{spec.sheet_id}' must contain strictly 1 character and 1 look per sheet (banned multi-character grid or looks_count={spec.looks_count})."
        )
    if _MULTI_CHAR_REGEX.search(spec.visual_descriptor) or _MULTI_CHAR_REGEX.search(spec.display_name):
        errors.append(
            f"Character sheet '{spec.sheet_id}' describes multiple characters on a single turnaround plate."
        )
    if bg != NEUTRAL_PLATE_HEX:
        errors.append(
            f"Character sheet '{spec.sheet_id}' background must be neutral {NEUTRAL_PLATE_HEX} plate (got '{bg}')."
        )
    if spec.eight_arm_multi_angle_lock and len(angles) < 8:
        errors.append(
            f"Character sheet '{spec.sheet_id}' violates 8-arm multi-angle lock: expected >= 8 turnaround views (got {len(angles)})."
        )

    if spec.negative_surface_locks:
        neg_locks = list(spec.negative_surface_locks)
    else:
        neg_locks = []
        if "freddie" in spec.character_key or "freddie" in spec.look_ref_id:
            neg_locks.append("bare watchless left wrist")
        neg_locks.extend(
            [
                "consistent collar and cuff geometry across all 8 panels",
                "zero added props or extra background furniture",
            ]
        )

    if errors:
        return {"valid": False, "errors": errors, "compiledPrompt": None}

    prompt = " ".join(
        [
            f"Single-character 1-look model turnaround sheet on solid matte {NEUTRAL_PLATE_HEX} warm paper plate ({spec.display_name} — lookRefId {spec.look_ref_id}).",
            f"8-arm multi-angle lock ({len(angles)} views cleanly spaced: {', '.join(angles)}).",
            f"Character visual lock: {spec.visual_descriptor.strip()}.",
            "Warm 1980s Studio Ghibli hand-drawn ink linework and soft matte cel shading; identical silhouette proportion across every angle.",
            f"Negative surface locks: {', '.join(neg_locks)}.",
        ]
    )
    return {"valid": True, "errors": [], "compiledPrompt": prompt}


def compile_scene_sheet_prompt(spec: SceneSheetSpec) -> dict[str, Any]:
    errors: list[str] = []
    if not (1 <= spec.strict_sheet_count <= 4):
        errors.append(
            f"Scene sheet '{spec.sheet_id}' strict_sheet_count must be 1..4 (got {spec.strict_sheet_count})."
        )
    if spec.ghibli_gouache_style_lock and _ANTI_CAD_CLICHE_REGEX.search(spec.architecture_description):
        errors.append(
            f"Scene sheet '{spec.sheet_id}' violates Anti-CAD Ghibli Gouache Style Lock: remove CAD/blueprint clichés."
        )
    if spec.character_free and _CHARACTER_PRESENCE_IN_EMPTY_PLATE_REGEX.search(spec.architecture_description):
        errors.append(
            f"Scene sheet '{spec.sheet_id}' must be character-free clean background art (no characters/figures in room plate)."
        )
    if errors:
        return {"valid": False, "errors": errors, "compiledPrompt": None}

    extra: list[str] = []
    if spec.chair_free_pov:
        extra.append("chair-free POV camera sightline (desk chair excluded behind camera)")
    if spec.partial_desk_edge_only:
        extra.append("partial desk edge anchored in lower corner only")

    parts = [
        f"Character-free ({spec.strict_sheet_count}-plate) Studio Ghibli hand-painted gouache and watercolor background plate for {spec.room_title} ({spec.canonical_room_ref}).",
        "Warm textured watercolor paper grain, sunlit architectural volumes, crisp ink keylines, zero architectural CAD blueprints or technical wireframe grids.",
        spec.architecture_description.strip(),
    ]
    if extra:
        parts.append(f"Framing locks: {'; '.join(extra)}.")
    return {"valid": True, "errors": [], "compiledPrompt": " ".join(parts)}


def validate_room_360_spec(spec: Room360Spec) -> dict[str, Any]:
    errors: list[str] = []
    if spec.single_pass_2x2_prompt:
        errors.append(
            f"Room360Spec '{spec.room_ref_id}' bans single-pass 2x2 prompts; compile 4 sequential 0° -> 90° -> 180° -> 270° passes and stitch externally."
        )
    expected_angles = (0, 90, 180, 270)
    if len(spec.walls) != 4:
        errors.append(f"Room360Spec '{spec.room_ref_id}' must define exactly 4 ordered walls.")
    else:
        for idx, wall in enumerate(spec.walls):
            if wall.angle_deg != expected_angles[idx]:
                errors.append(
                    f"Wall index {idx} angle_deg={wall.angle_deg} violates anchor-first 0° -> 90° -> 180° -> 270° order."
                )
            if not wall.adjacent_left_overlap_cue.strip() or not wall.adjacent_right_overlap_cue.strip():
                errors.append(
                    f"Wall {wall.angle_deg}° ({wall.wall_direction}) must declare non-empty adjacent overlap cues."
                )
            if _ANTI_CAD_CLICHE_REGEX.search(wall.description):
                errors.append(f"Wall {wall.angle_deg}° violates Anti-CAD Ghibli Gouache Style Lock.")
            if _CHARACTER_PRESENCE_IN_EMPTY_PLATE_REGEX.search(wall.description):
                errors.append(f"Wall {wall.angle_deg}° must remain character-free empty set plate.")
            if spec.unplugged_empty_outlet and _PLUGGED_IN_REGEX.search(wall.description):
                errors.append(
                    f"Wall {wall.angle_deg}° violates unpluggedEmptyOutletGuard: phantom plugged-in outlet found."
                )
            if spec.single_story_only and _STAIRS_OR_SECOND_STORY_REGEX.search(wall.description):
                errors.append(
                    f"Wall {wall.angle_deg}° violates singleStoryNoStairsGuard: second-story staircase forbidden in single-story room."
                )

    total_doors = sum(w.door_count for w in spec.walls)
    if total_doors != spec.expected_door_count:
        errors.append(
            f"exactDoorAndWindowCountGuard failed: total doorCount={total_doors} != expectedDoorCount={spec.expected_door_count}."
        )
    total_windows = sum(w.window_count for w in spec.walls)
    if total_windows != spec.expected_window_count:
        errors.append(
            f"exactDoorAndWindowCountGuard failed: total windowCount={total_windows} != expectedWindowCount={spec.expected_window_count}."
        )

    if spec.single_continuous_desk:
        total_desks = sum(w.desk_count for w in spec.walls)
        if total_desks > 1:
            errors.append(
                f"singleContinuousDeskGuard failed: deskCount summed to {total_desks} across walls (max 1)."
            )

    seen_appliances: dict[str, int] = {}
    for w in spec.walls:
        for app_id in w.appliance_ids:
            if app_id in seen_appliances:
                errors.append(
                    f"noDuplicateAppliancesGuard failed: appliance '{app_id}' duplicated on {seen_appliances[app_id]}° and {w.angle_deg}° walls."
                )
            else:
                seen_appliances[app_id] = w.angle_deg

    bindings_by_id = {b.art_id: b for b in spec.wall_art_bindings}
    for w in spec.walls:
        for art_id in w.art_ids_present:
            binding = bindings_by_id.get(art_id)
            if binding and binding.bound_wall != w.wall_direction:
                errors.append(
                    f"wallArtBindings violation: artwork '{art_id}' ({binding.label}) is bound to '{binding.bound_wall}' wall but placed on '{w.wall_direction}' ({w.angle_deg}°) wall."
                )

    return {"valid": len(errors) == 0, "errors": errors}


def compile_room_360_wall_passes(spec: Room360Spec) -> dict[str, Any]:
    check = validate_room_360_spec(spec)
    if not check["valid"]:
        return {"valid": False, "errors": check["errors"], "passes": []}

    guards: list[str] = []
    if spec.unplugged_empty_outlet:
        guards.append("unplugged empty electrical outlets (zero plugs inserted)")
    if spec.single_story_only:
        guards.append("strictly single-story architecture (zero staircases)")
    if spec.chair_free_pov:
        guards.append("chair-free camera sightline (desk chair excluded)")
    if spec.partial_desk_edge_only:
        guards.append("partial desk edge anchored in lower corner")
    guards_summary = "; ".join(guards)

    passes: list[dict[str, Any]] = []
    for idx, wall in enumerate(spec.walls):
        pass_order = idx + 1
        overlap_src = None if idx == 0 else spec.walls[idx - 1].angle_deg
        anchor_clause = (
            f"Anchor Pass 1 (0° North Anchor) establishing master palette and architectural proportions for {spec.room_title}."
            if idx == 0
            else (
                f'Sequential Pass {pass_order} ({wall.angle_deg}° {wall.wall_direction}) locked to {overlap_src}° anchor image reference; '
                f'left edge overlaps "{wall.adjacent_left_overlap_cue}", right edge connects into "{wall.adjacent_right_overlap_cue}".'
            )
        )
        parts = [
            f"Character-free Studio Ghibli hand-painted gouache 16:9 interior plate — {spec.room_title} ({spec.room_ref_id}).",
            anchor_clause,
            wall.description.strip(),
            f"Architectural inventory: doors={wall.door_count}, windows={wall.window_count}"
            + (f", bound artworks=[{', '.join(wall.art_ids_present)}]." if wall.art_ids_present else "."),
        ]
        if guards_summary:
            parts.append(f"Continuity locks: {guards_summary}.")
        passes.append(
            {
                "passOrder": pass_order,
                "angleDeg": wall.angle_deg,
                "wallDirection": wall.wall_direction,
                "prompt": " ".join(parts),
                "overlapSourceAngleDeg": overlap_src,
            }
        )

    return {"valid": True, "errors": [], "passes": passes}


def audit_reference_sheet_continuity(
    *,
    character_sheets: Sequence[CharacterSheetSpec] = (),
    scene_sheets: Sequence[SceneSheetSpec] = (),
    room_360_specs: Sequence[Room360Spec] = (),
) -> dict[str, Any]:
    errors: list[str] = []
    for cs in character_sheets:
        errors.extend(compile_character_sheet_prompt(cs)["errors"])
    for ss in scene_sheets:
        errors.extend(compile_scene_sheet_prompt(ss)["errors"])
    for r360 in room_360_specs:
        errors.extend(validate_room_360_spec(r360)["errors"])
    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "checkedCharacterSheets": len(character_sheets),
        "checkedSceneSheets": len(scene_sheets),
        "checkedRoom360Specs": len(room_360_specs),
    }


def _decode_png_to_rgb(png_bytes: bytes) -> tuple[int, int, bytearray]:
    if len(png_bytes) < 33 or png_bytes[:8] != PNG_SIGNATURE:
        raise PipelineValidationError("Invalid PNG signature in compose_2x2_png_grid input.")
    pos = 8
    width = height = bit_depth = color_type = interlace = 0
    idat_parts: list[bytes] = []
    while pos + 8 <= len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        ctype = png_bytes[pos + 4 : pos + 8]
        chunk_end = pos + 8 + length
        if chunk_end + 4 > len(png_bytes):
            raise PipelineValidationError("Truncated PNG chunk in compose_2x2_png_grid input.")
        cdata = png_bytes[pos + 8 : chunk_end]
        if ctype == b"IHDR" and length >= 13:
            width, height, bit_depth, color_type, _, _, interlace = struct.unpack(
                ">IIBBBBB", cdata[:13]
            )
        elif ctype == b"IDAT":
            idat_parts.append(cdata)
        elif ctype == b"IEND":
            break
        pos = chunk_end + 4

    if (
        width <= 0
        or height <= 0
        or bit_depth != 8
        or interlace != 0
        or color_type not in (2, 6)
        or not idat_parts
    ):
        raise PipelineValidationError(
            f"Unsupported PNG format for compose_2x2_png_grid: {width}x{height} depth={bit_depth} colorType={color_type}."
        )

    bpp = 3 if color_type == 2 else 4
    stride = width * bpp
    decompressed = zlib.decompress(b"".join(idat_parts))
    if len(decompressed) < height * (1 + stride):
        raise PipelineValidationError("Corrupt PNG IDAT stream in compose_2x2_png_grid.")

    rgb_pixels = bytearray(width * height * 3)
    prev = bytearray(stride)
    offset = 0
    for y in range(height):
        ftype = decompressed[offset]
        offset += 1
        cur = bytearray(decompressed[offset : offset + stride])
        offset += stride
        if ftype == 1:
            for i in range(bpp, stride):
                cur[i] = (cur[i] + cur[i - bpp]) & 0xFF
        elif ftype == 2:
            for i in range(stride):
                cur[i] = (cur[i] + prev[i]) & 0xFF
        elif ftype == 3:
            for i in range(stride):
                left = cur[i - bpp] if i >= bpp else 0
                cur[i] = (cur[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif ftype == 4:
            for i in range(stride):
                left = cur[i - bpp] if i >= bpp else 0
                up = prev[i]
                up_left = prev[i - bpp] if i >= bpp else 0
                cur[i] = (cur[i] + _paeth_predictor(left, up, up_left)) & 0xFF
        elif ftype != 0:
            raise PipelineValidationError(f"Unsupported PNG scanline filter type {ftype}.")
        for x in range(width):
            dst = (y * width + x) * 3
            src = x * bpp
            rgb_pixels[dst] = cur[src]
            rgb_pixels[dst + 1] = cur[src + 1]
            rgb_pixels[dst + 2] = cur[src + 2]
        prev = cur

    return width, height, rgb_pixels


def compose_2x2_png_grid(
    top_left_png: bytes,
    top_right_png: bytes,
    bottom_left_png: bytes,
    bottom_right_png: bytes,
    *,
    gutter_px: int = 8,
    background_rgb: tuple[int, int, int] = NEUTRAL_PLATE_RGB,
) -> dict[str, Any]:
    tiles = [
        _decode_png_to_rgb(top_left_png),
        _decode_png_to_rgb(top_right_png),
        _decode_png_to_rgb(bottom_left_png),
        _decode_png_to_rgb(bottom_right_png),
    ]
    gutter = max(0, int(gutter_px))
    cell_width = max(t[0] for t in tiles)
    cell_height = max(t[1] for t in tiles)
    total_width = cell_width * 2 + gutter * 3
    total_height = cell_height * 2 + gutter * 3

    row_stride = total_width * 3
    raw_canvas = bytearray(total_height * (1 + row_stride))
    bg_row = bytes(background_rgb) * total_width
    for y in range(total_height):
        rs = y * (1 + row_stride)
        raw_canvas[rs] = 0
        raw_canvas[rs + 1 : rs + 1 + row_stride] = bg_row

    placements = (
        (gutter, gutter),
        (gutter * 2 + cell_width, gutter),
        (gutter, gutter * 2 + cell_height),
        (gutter * 2 + cell_width, gutter * 2 + cell_height),
    )
    for (tw, th, trgb), (ox, oy) in zip(tiles, placements):
        tstride = tw * 3
        for ty in range(th):
            dst_start = (oy + ty) * (1 + row_stride) + 1 + ox * 3
            src_start = ty * tstride
            raw_canvas[dst_start : dst_start + tstride] = trgb[src_start : src_start + tstride]

    ihdr = struct.pack(">IIBBBBB", total_width, total_height, 8, 2, 0, 0, 0)
    png_bytes = (
        PNG_SIGNATURE
        + _make_png_chunk(b"IHDR", ihdr)
        + _make_png_chunk(b"IDAT", zlib.compress(bytes(raw_canvas)))
        + _make_png_chunk(b"IEND", b"")
    )
    return {
        "pngBytes": png_bytes,
        "width": total_width,
        "height": total_height,
        "cellWidth": cell_width,
        "cellHeight": cell_height,
    }


# ---------------------------------------------------------------------------
# Frame-Exact 1/24s Trimming & 4K 24fps Straight-Cut FFmpeg Mastering
# ---------------------------------------------------------------------------


def snap_to_frame_24(seconds: float) -> float:
    if seconds < 0:
        raise PipelineValidationError(f"Trim timestamp cannot be negative: {seconds}")
    return round(round(seconds * 24.0) / 24.0, 6)


def parse_trims_spec(
    spec: str,
) -> dict[int, tuple[float | None, float | None]]:
    """Parses ``--trims '0=0.25:12.5,2=0:9.125'`` into 1/24s-snapped (in_sec, out_sec) tuples."""
    result: dict[int, tuple[float | None, float | None]] = {}
    if not spec or not spec.strip():
        return result
    for entry in spec.split(","):
        token = entry.strip()
        if not token:
            continue
        if "=" not in token or ":" not in token:
            raise PipelineValidationError(
                f"Malformed --trims entry {token!r}; expected CLIP_IDX=START:END (e.g. 0=0.25:11.5)."
            )
        idx_part, range_part = token.split("=", 1)
        if not idx_part.strip().isdigit():
            raise PipelineValidationError(f"Invalid clip index in --trims: {idx_part!r}")
        clip_idx = int(idx_part.strip())
        start_str, end_str = range_part.split(":", 1)
        in_sec = snap_to_frame_24(float(start_str.strip())) if start_str.strip() else None
        out_sec = snap_to_frame_24(float(end_str.strip())) if end_str.strip() else None
        if in_sec is not None and out_sec is not None and out_sec - in_sec < (1.0 / 24.0) - 1e-6:
            raise PipelineValidationError(
                f"Clip {clip_idx} trim end ({out_sec}s) must exceed start ({in_sec}s) by >= 1 frame (1/24s)."
            )
        result[clip_idx] = (in_sec, out_sec)
    return result


def parse_cli_trims(
    entries: Sequence[str] | str,
) -> dict[int, tuple[float | None, float | None]]:
    """Accepts either a comma-delimited string or a list of ``CLIP_IDX=START:END`` tokens."""
    if isinstance(entries, str):
        return parse_trims_spec(entries)
    return parse_trims_spec(",".join(entries))


def _validate_safe_fs_path(raw_path: str | Path, label: str) -> Path:
    s = str(raw_path)
    if not s.strip() or any(ord(ch) < 32 or ord(ch) == 127 for ch in s):
        raise PipelineValidationError(
            f"Invalid {label}: empty path or ASCII control character detected."
        )
    return Path(s)


def _probe_clip_info(clip_path: Path) -> dict[str, Any]:
    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,width,height:format=duration",
            "-of",
            "json",
            str(clip_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout or "{}")
    streams = data.get("streams", [])
    has_video = any(s.get("codec_type") == "video" for s in streams)
    if not has_video:
        raise PipelineValidationError(f"Input clip lacks a video stream: {clip_path}")
    has_audio = any(s.get("codec_type") == "audio" for s in streams)
    duration = float(data.get("format", {}).get("duration") or 15.0)
    return {"has_audio": has_audio, "duration": max(0.05, duration)}


def build_ffmpeg_mastering_filter_and_cmd(
    clip_paths: Sequence[str | Path],
    output_path: str | Path,
    *,
    clip_infos: Sequence[Mapping[str, Any]],
    crf: int = 16,
    preset: str = "slow",
    cel_cadence: CelCadence | str = CelCadence.TWOS_12IN24,
    motion_tighten_factor: float = 1.0,
    vo_tracks_by_clip_index: Mapping[int, str | Path] | None = None,
    trims_by_clip_index: Mapping[int, tuple[float | None, float | None]] | None = None,
    speech_modes_by_clip_index: Mapping[int, SpeechMode | str] | None = None,
) -> tuple[list[str], str, int, int]:
    if isinstance(crf, bool) or not isinstance(crf, int) or not (0 <= crf <= 51):
        raise PipelineValidationError(f"Invalid CRF {crf!r}: expected integer 0..51.")
    if not isinstance(preset, str) or preset not in ALLOWED_X264_PRESETS:
        raise PipelineValidationError(
            f"Invalid x264 preset {preset!r}: expected one of {sorted(ALLOWED_X264_PRESETS)}."
        )
    if isinstance(motion_tighten_factor, bool) or not (1.0 <= float(motion_tighten_factor) <= 1.35):
        raise PipelineValidationError(
            f"Invalid motion_tighten_factor {motion_tighten_factor!r}: expected 1.0..1.35."
        )
    if not clip_paths:
        raise PipelineValidationError("At least one input clip is required for 4K mastering.")

    cadence = cel_cadence if isinstance(cel_cadence, CelCadence) else CelCadence(str(cel_cadence))
    out_p = _validate_safe_fs_path(output_path, "output_path")
    safe_clips = [_validate_safe_fs_path(p, f"clip[{i}]") for i, p in enumerate(clip_paths)]
    vo_map = dict(vo_tracks_by_clip_index or {})
    trims_map = dict(trims_by_clip_index or {})
    modes_map = dict(speech_modes_by_clip_index or {})

    input_args: list[str] = []
    for cp in safe_clips:
        str_cp = str(cp)
        if str_cp.startswith("-"):
            str_cp = f"./{str_cp}"
        input_args.extend(["-i", str_cp])

    vo_input_idx_by_clip: dict[int, int] = {}
    next_input_idx = len(safe_clips)
    for clip_idx in sorted(vo_map.keys()):
        if 0 <= clip_idx < len(safe_clips):
            vo_p = _validate_safe_fs_path(vo_map[clip_idx], f"vo_track[{clip_idx}]")
            str_vo = str(vo_p)
            if str_vo.startswith("-"):
                str_vo = f"./{str_vo}"
            input_args.extend(["-i", str_vo])
            vo_input_idx_by_clip[clip_idx] = next_input_idx
            next_input_idx += 1

    filter_chains: list[str] = []
    concat_inputs: list[str] = []
    silent_fallbacks = 0
    external_vo_mixed = 0

    for i, info in enumerate(clip_infos):
        raw_dur = float(info.get("duration", 15.0))
        has_audio = bool(info.get("has_audio", False))
        mode = _normalize_speech_mode(modes_map.get(i, SpeechMode.SILENT))
        is_lip_sync = mode == SpeechMode.ONSCREEN_LIP_SYNC

        in_trim, out_trim = trims_map.get(i, (None, None))
        snapped_in = snap_to_frame_24(in_trim) if in_trim is not None else None
        snapped_out = snap_to_frame_24(out_trim) if out_trim is not None else None
        if snapped_in is not None and snapped_out is not None and snapped_out - snapped_in < (1.0 / 24.0) - 1e-6:
            raise PipelineValidationError(
                f"Clip [{i}] trim out ({snapped_out}s) must exceed trim in ({snapped_in}s) by >= 1/24s."
            )

        effective_start = snapped_in if snapped_in is not None else 0.0
        effective_end = snapped_out if snapped_out is not None else raw_dur
        trimmed_dur = max(1.0 / 24.0, effective_end - effective_start)

        v_steps: list[str] = []
        if snapped_in is not None or snapped_out is not None:
            t_parts: list[str] = []
            if snapped_in is not None:
                t_parts.append(f"start={snapped_in:.6f}")
            if snapped_out is not None:
                t_parts.append(f"end={snapped_out:.6f}")
            v_steps.append(f"trim={':'.join(t_parts)}")
            v_steps.append("setpts=PTS-STARTPTS")

        # Protect onscreen lip-sync: lock to 1.0x speed AND ONES_24FPS (fps=24)
        effective_tighten = 1.0 if is_lip_sync else float(motion_tighten_factor)
        effective_cadence = CelCadence.ONES_24FPS if is_lip_sync else cadence
        if effective_tighten > 1.0001:
            v_steps.append(f"setpts=PTS/{effective_tighten:.4f}")

        if effective_cadence == CelCadence.TWOS_12IN24:
            v_steps.append("fps=12,fps=24")
        elif effective_cadence == CelCadence.ADAPTIVE_TWOS:
            v_steps.append("mpdecimate=hi=64*12:lo=64*5:frac=0.33,fps=12,fps=24")
        else:
            v_steps.append("fps=24")

        # Edge-to-edge 3840x2160 cover scaling + center crop (zero black pad bars!)
        v_steps.extend(
            [
                "scale=3840:2160:force_original_aspect_ratio=increase:flags=lanczos",
                "crop=3840:2160:(iw-3840)/2:(ih-2160)/2",
                "setsar=1",
                "format=yuv420p",
            ]
        )
        filter_chains.append(f"[{i}:v]{','.join(v_steps)}[v{i}]")

        post_speed_dur = max(1.0 / 24.0, trimmed_dur / effective_tighten)
        base_a_label = f"abase{i}"
        if has_audio:
            a_steps: list[str] = []
            if snapped_in is not None or snapped_out is not None:
                at_parts: list[str] = []
                if snapped_in is not None:
                    at_parts.append(f"start={snapped_in:.6f}")
                if snapped_out is not None:
                    at_parts.append(f"end={snapped_out:.6f}")
                a_steps.append(f"atrim={':'.join(at_parts)}")
                a_steps.append("asetpts=PTS-STARTPTS")
            if effective_tighten > 1.0001:
                a_steps.append(f"atempo={effective_tighten:.4f}")
            a_steps.extend(
                [
                    "aresample=48000:async=1:first_pts=0",
                    "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo",
                ]
            )
            filter_chains.append(f"[{i}:a]{','.join(a_steps)}[{base_a_label}]")
        else:
            silent_fallbacks += 1
            filter_chains.append(
                f"anullsrc=channel_layout=stereo:sample_rate=48000:d={post_speed_dur:.6f}[{base_a_label}]"
            )

        if i in vo_input_idx_by_clip:
            external_vo_mixed += 1
            vo_idx = vo_input_idx_by_clip[i]
            filter_chains.append(f"[{base_a_label}]volume=0.28[aduck{i}]")
            filter_chains.append(
                f"[{vo_idx}:a]aresample=48000:async=1:first_pts=0,"
                f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
                f"apad=whole_dur={post_speed_dur:.6f},atrim=0:{post_speed_dur:.6f},asetpts=PTS-STARTPTS[avo{i}]"
            )
            filter_chains.append(
                f"[aduck{i}][avo{i}]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a{i}]"
            )
        else:
            filter_chains.append(f"[{base_a_label}]anull[a{i}]")

        concat_inputs.append(f"[v{i}][a{i}]")

    filter_chains.append(
        f"{''.join(concat_inputs)}concat=n={len(safe_clips)}:v=1:a=1[vout][aout]"
    )
    filter_complex = ";".join(filter_chains)

    out_str = str(out_p)
    if out_str.startswith("-"):
        out_str = f"./{out_str}"

    cmd = [
        "ffmpeg",
        "-nostdin",
        "-y",
        "-v",
        "error",
        *input_args,
        "-filter_complex",
        filter_complex,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-r",
        "24",
        "-vsync",
        "cfr",
        "-c:v",
        "libx264",
        "-preset",
        preset,
        "-crf",
        str(crf),
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "320k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        out_str,
    ]
    return cmd, filter_complex, silent_fallbacks, external_vo_mixed


def _load_edl_payload(edl_source: str | Path | Mapping[str, Any]) -> tuple[dict[str, Any], Path | None]:
    if isinstance(edl_source, Mapping):
        return dict(edl_source), None
    edl_path = _validate_safe_fs_path(edl_source, "edl_path")
    if not edl_path.is_file():
        raise PipelineValidationError(f"EDL JSON file does not exist on disk: {edl_path}")
    return json.loads(edl_path.read_text(encoding="utf-8")), edl_path.parent


def _resolve_edl_clip_files(
    edl_doc: Mapping[str, Any],
    *,
    edl_base_dir: Path | None = None,
    clip_paths_override: Sequence[str | Path] | None = None,
) -> tuple[list[Path], dict[str, int]]:
    events = edl_doc.get("events")
    if not isinstance(events, Sequence) or len(events) == 0:
        raise PipelineValidationError("EDL document must contain a non-empty 'events' array.")

    override_by_name: dict[str, Path] = {}
    override_list: list[Path] = []
    if clip_paths_override:
        for idx, raw_cp in enumerate(clip_paths_override):
            cp = _validate_safe_fs_path(raw_cp, f"clip_paths[{idx}]")
            override_list.append(cp)
            override_by_name[cp.name] = cp
            override_by_name[cp.stem] = cp

    unique_paths: list[Path] = []
    input_idx_by_key: dict[str, int] = {}

    for idx, ev in enumerate(events):
        if not isinstance(ev, Mapping):
            raise PipelineValidationError(f"EDL event [{idx}] must be an object.")
        raw_cf = str(ev.get("clipFile") or "").strip()
        clip_id = str(ev.get("clipId") or "").strip()
        g_idx = ev.get("globalClipIndex")
        if not raw_cf and not override_list:
            raise PipelineValidationError(f"EDL event [{idx}] missing 'clipFile'.")

        resolved: Path | None = None
        if raw_cf:
            candidate = _validate_safe_fs_path(raw_cf, f"edl.events[{idx}].clipFile")
            if candidate.is_file():
                resolved = candidate
            elif edl_base_dir is not None and (edl_base_dir / candidate).is_file():
                resolved = edl_base_dir / candidate
            elif candidate.name in override_by_name:
                resolved = override_by_name[candidate.name]
            elif candidate.stem in override_by_name:
                resolved = override_by_name[candidate.stem]
        if resolved is None and clip_id and clip_id in override_by_name:
            resolved = override_by_name[clip_id]
        if resolved is None and isinstance(g_idx, int) and 0 <= g_idx < len(override_list):
            resolved = override_list[g_idx]
        if resolved is None:
            resolved = _validate_safe_fs_path(
                (edl_base_dir / raw_cf) if (edl_base_dir and raw_cf) else raw_cf,
                f"edl.events[{idx}].clipFile",
            )

        key = str(resolved)
        if key not in input_idx_by_key:
            input_idx_by_key[key] = len(unique_paths)
            unique_paths.append(resolved)

    return unique_paths, input_idx_by_key


def build_edl_ffmpeg_mastering_filter_and_cmd(
    edl_doc: Mapping[str, Any],
    output_path: str | Path,
    *,
    unique_clip_paths: Sequence[Path],
    clip_input_idx_by_resolved: Mapping[str, int],
    event_resolved_paths: Sequence[Path],
    clip_infos_by_input_idx: Mapping[int, Mapping[str, Any]],
    crf: int = 16,
    preset: str = "slow",
    cel_cadence: CelCadence | str = CelCadence.TWOS_12IN24,
    motion_tighten_factor: float = 1.0,
    vo_tracks_by_speaker: Mapping[str, str | Path] | None = None,
    vo_tracks_by_event_index: Mapping[int, str | Path] | None = None,
) -> tuple[list[str], str, int, int]:
    if isinstance(crf, bool) or not isinstance(crf, int) or not (0 <= crf <= 51):
        raise PipelineValidationError(f"Invalid CRF {crf!r}: expected integer 0..51.")
    if not isinstance(preset, str) or preset not in ALLOWED_X264_PRESETS:
        raise PipelineValidationError(f"Invalid x264 preset {preset!r}.")
    if isinstance(motion_tighten_factor, bool) or not (1.0 <= float(motion_tighten_factor) <= 1.35):
        raise PipelineValidationError(
            f"Invalid motion_tighten_factor {motion_tighten_factor!r}: expected 1.0..1.35."
        )

    base_cadence = cel_cadence if isinstance(cel_cadence, CelCadence) else CelCadence(str(cel_cadence))
    out_p = _validate_safe_fs_path(output_path, "output_path")
    events = list(edl_doc.get("events") or [])
    if not events:
        raise PipelineValidationError("EDL contains zero events.")

    input_args: list[str] = []
    for cp in unique_clip_paths:
        str_cp = str(cp)
        if str_cp.startswith("-"):
            str_cp = f"./{str_cp}"
        input_args.extend(["-i", str_cp])

    next_input_idx = len(unique_clip_paths)
    vo_input_idx_by_speaker: dict[str, int] = {}
    for spk in sorted((vo_tracks_by_speaker or {}).keys()):
        vo_p = _validate_safe_fs_path(vo_tracks_by_speaker[spk], f"vo_track[{spk}]")  # type: ignore[index]
        str_vo = str(vo_p)
        if str_vo.startswith("-"):
            str_vo = f"./{str_vo}"
        input_args.extend(["-i", str_vo])
        vo_input_idx_by_speaker[spk] = next_input_idx
        next_input_idx += 1

    vo_input_idx_by_event: dict[int, int] = {}
    for ev_idx in sorted((vo_tracks_by_event_index or {}).keys()):
        vo_p = _validate_safe_fs_path(vo_tracks_by_event_index[ev_idx], f"vo_track[{ev_idx}]")  # type: ignore[index]
        str_vo = str(vo_p)
        if str_vo.startswith("-"):
            str_vo = f"./{str_vo}"
        input_args.extend(["-i", str_vo])
        vo_input_idx_by_event[ev_idx] = next_input_idx
        next_input_idx += 1

    vo_cursor_by_speaker: dict[str, float] = {}
    filter_chains: list[str] = []
    concat_inputs: list[str] = []
    silent_fallbacks = 0
    external_vo_mixed = 0

    for idx, ev in enumerate(events):
        resolved_cp = event_resolved_paths[idx]
        src_idx = clip_input_idx_by_resolved[str(resolved_cp)]
        info = clip_infos_by_input_idx[src_idx]
        has_audio = bool(info.get("has_audio", False))

        in_sec = snap_to_frame_24(float(ev.get("inSec", 0.0)))
        out_sec = snap_to_frame_24(float(ev.get("outSec", 0.0)))
        if out_sec - in_sec < (1.0 / 24.0) - 1e-6:
            raise PipelineValidationError(
                f"EDL event [{idx}] ({ev.get('beatId')}) invalid 1/24s slice [{in_sec}, {out_sec}]."
            )
        trimmed_dur = out_sec - in_sec

        mode = _map_json_dialogue_mode(ev.get("speechMode"))
        is_lip_sync = mode == SpeechMode.ONSCREEN_LIP_SYNC
        # Lock motionTighten=1.0 AND ONES_24FPS (fps=24) on ONSCREEN_LIP_SYNC segments
        ev_tighten_raw = float(ev.get("motionTighten", motion_tighten_factor))
        effective_tighten = 1.0 if is_lip_sync else (
            float(motion_tighten_factor) if motion_tighten_factor > 1.0001 else ev_tighten_raw
        )
        if effective_tighten < 1.0 or effective_tighten > 1.35:
            effective_tighten = 1.0
        effective_cadence = CelCadence.ONES_24FPS if is_lip_sync else base_cadence

        v_steps: list[str] = [
            f"trim=start={in_sec:.6f}:end={out_sec:.6f}",
            "setpts=PTS-STARTPTS",
        ]
        if effective_tighten > 1.0001:
            v_steps.append(f"setpts=PTS/{effective_tighten:.4f}")

        if effective_cadence == CelCadence.TWOS_12IN24:
            v_steps.append("fps=12,fps=24")
        elif effective_cadence == CelCadence.ADAPTIVE_TWOS:
            v_steps.append("mpdecimate=hi=64*12:lo=64*5:frac=0.33,fps=12,fps=24")
        else:
            v_steps.append("fps=24")

        v_steps.extend(
            [
                "scale=3840:2160:force_original_aspect_ratio=increase:flags=lanczos",
                "crop=3840:2160:(iw-3840)/2:(ih-2160)/2",
                "setsar=1",
                "format=yuv420p",
            ]
        )
        filter_chains.append(f"[{src_idx}:v]{','.join(v_steps)}[v{idx}]")

        post_speed_dur = max(1.0 / 24.0, trimmed_dur / effective_tighten)
        base_a_label = f"abase{idx}"
        if has_audio:
            a_steps: list[str] = [
                f"atrim=start={in_sec:.6f}:end={out_sec:.6f}",
                "asetpts=PTS-STARTPTS",
            ]
            if effective_tighten > 1.0001:
                a_steps.append(f"atempo={effective_tighten:.4f}")
            a_steps.extend(
                [
                    "aresample=48000:async=1:first_pts=0",
                    "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo",
                ]
            )
            filter_chains.append(f"[{src_idx}:a]{','.join(a_steps)}[{base_a_label}]")
        else:
            silent_fallbacks += 1
            filter_chains.append(
                f"anullsrc=channel_layout=stereo:sample_rate=48000:d={post_speed_dur:.6f}[{base_a_label}]"
            )

        speaker_id = str(ev.get("speakerId") or "").strip()
        matched_vo_idx: int | None = None
        vo_slice_start: float | None = None
        vo_slice_end: float | None = None

        if idx in vo_input_idx_by_event:
            matched_vo_idx = vo_input_idx_by_event[idx]
        elif (
            speaker_id
            and speaker_id in vo_input_idx_by_speaker
            and mode in (SpeechMode.OFFSCREEN_VOICEOVER, SpeechMode.ONSCREEN_LIP_SYNC)
        ):
            matched_vo_idx = vo_input_idx_by_speaker[speaker_id]
            cur_vo = snap_to_frame_24(vo_cursor_by_speaker.get(speaker_id, 0.0))
            vo_slice_start = cur_vo
            vo_slice_end = snap_to_frame_24(cur_vo + post_speed_dur)
            vo_cursor_by_speaker[speaker_id] = vo_slice_end

        if matched_vo_idx is not None:
            external_vo_mixed += 1
            filter_chains.append(f"[{base_a_label}]volume=0.28[aduck{idx}]")
            vo_trim_prefix = (
                f"atrim=start={vo_slice_start:.6f}:end={vo_slice_end:.6f},asetpts=PTS-STARTPTS,"
                if vo_slice_start is not None and vo_slice_end is not None
                else ""
            )
            filter_chains.append(
                f"[{matched_vo_idx}:a]{vo_trim_prefix}aresample=48000:async=1:first_pts=0,"
                f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
                f"apad=whole_dur={post_speed_dur:.6f},atrim=0:{post_speed_dur:.6f},asetpts=PTS-STARTPTS[avo{idx}]"
            )
            filter_chains.append(
                f"[aduck{idx}][avo{idx}]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a{idx}]"
            )
        else:
            filter_chains.append(f"[{base_a_label}]anull[a{idx}]")

        concat_inputs.append(f"[v{idx}][a{idx}]")

    filter_chains.append(
        f"{''.join(concat_inputs)}concat=n={len(events)}:v=1:a=1[vout][aout]"
    )
    filter_complex = ";".join(filter_chains)

    out_str = str(out_p)
    if out_str.startswith("-"):
        out_str = f"./{out_str}"

    cmd = [
        "ffmpeg",
        "-nostdin",
        "-y",
        "-v",
        "error",
        *input_args,
        "-filter_complex",
        filter_complex,
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-r",
        "24",
        "-vsync",
        "cfr",
        "-c:v",
        "libx264",
        "-preset",
        preset,
        "-crf",
        str(crf),
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "320k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-movflags",
        "+faststart",
        out_str,
    ]
    return cmd, filter_complex, silent_fallbacks, external_vo_mixed


def master_animated_clips_to_4k_24fps(
    clip_paths: Sequence[str | Path] = (),
    output_path: str | Path = "scene_master_4k24.mp4",
    *,
    crf: int = 16,
    preset: str = "slow",
    cel_cadence: CelCadence | str = CelCadence.TWOS_12IN24,
    motion_tighten_factor: float = 1.0,
    vo_tracks_by_clip_index: Mapping[int, str | Path] | None = None,
    vo_tracks_by_speaker: Mapping[str, str | Path] | None = None,
    trims_by_clip_index: Mapping[int, tuple[float | None, float | None]] | None = None,
    speech_modes_by_clip_index: Mapping[int, SpeechMode | str] | None = None,
    clip_trims: Mapping[int, tuple[float | None, float | None]] | None = None,
    clip_speech_modes: Mapping[int, SpeechMode | str] | None = None,
    edl: str | Path | Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Probes input clips (or slices an ``edl.json`` timeline) and masters a 3840x2160 24.000fps CFR MP4 atomically."""
    # Validate parameters up front before probing files so unit tests catch bad presets/types immediately
    if isinstance(crf, bool) or not isinstance(crf, int) or not (0 <= crf <= 51):
        raise PipelineValidationError(f"Invalid CRF {crf!r}: expected integer 0..51.")
    if not isinstance(preset, str) or preset not in ALLOWED_X264_PRESETS:
        raise PipelineValidationError(f"Invalid x264 preset {preset!r}.")
    out_p = _validate_safe_fs_path(output_path, "output_path")

    if edl is not None:
        edl_doc, edl_base = _load_edl_payload(edl)
        unique_clips, idx_by_resolved = _resolve_edl_clip_files(
            edl_doc,
            edl_base_dir=edl_base,
            clip_paths_override=clip_paths if clip_paths else None,
        )
        for cp in unique_clips:
            if not cp.is_file():
                raise PipelineValidationError(f"EDL source clip does not exist on disk: {cp}")

        # Build per-event resolved path list aligned with edl_doc["events"]
        override_by_name = {Path(p).name: Path(p) for p in clip_paths}
        override_by_stem = {Path(p).stem: Path(p) for p in clip_paths}
        override_list = [Path(p) for p in clip_paths]
        event_paths: list[Path] = []
        for idx, ev in enumerate(edl_doc["events"]):
            raw_cf = str(ev.get("clipFile") or "").strip()
            clip_id = str(ev.get("clipId") or "").strip()
            g_idx = ev.get("globalClipIndex")
            cand = Path(raw_cf) if raw_cf else None
            if cand and cand.is_file():
                event_paths.append(cand)
            elif cand and edl_base and (edl_base / cand).is_file():
                event_paths.append(edl_base / cand)
            elif cand and cand.name in override_by_name:
                event_paths.append(override_by_name[cand.name])
            elif cand and cand.stem in override_by_stem:
                event_paths.append(override_by_stem[cand.stem])
            elif clip_id and clip_id in override_by_stem:
                event_paths.append(override_by_stem[clip_id])
            elif isinstance(g_idx, int) and 0 <= g_idx < len(override_list):
                event_paths.append(override_list[g_idx])
            else:
                raise PipelineValidationError(
                    f"Could not resolve EDL event [{idx}] clipFile {raw_cf!r}."
                )

        infos_by_idx = {i: _probe_clip_info(cp) for i, cp in enumerate(unique_clips)}
        out_p.parent.mkdir(parents=True, exist_ok=True)
        tmp_out = out_p.with_name(f"{out_p.stem}.tmp{out_p.suffix or '.mp4'}")
        cmd, filter_complex, silent_count, vo_count = build_edl_ffmpeg_mastering_filter_and_cmd(
            edl_doc,
            tmp_out,
            unique_clip_paths=unique_clips,
            clip_input_idx_by_resolved=idx_by_resolved,
            event_resolved_paths=event_paths,
            clip_infos_by_input_idx=infos_by_idx,
            crf=crf,
            preset=preset,
            cel_cadence=cel_cadence,
            motion_tighten_factor=motion_tighten_factor,
            vo_tracks_by_speaker=vo_tracks_by_speaker,
            vo_tracks_by_event_index=vo_tracks_by_clip_index,
        )
        try:
            subprocess.run(cmd, check=True)
            os.replace(tmp_out, out_p)
        except Exception:
            if tmp_out.exists():
                tmp_out.unlink(missing_ok=True)
            raise

        probe_out = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height,r_frame_rate:format=duration",
                "-of",
                "json",
                str(out_p),
            ],
            capture_output=True,
            text=True,
            check=True,
        )
        parsed_probe = json.loads(probe_out.stdout or "{}")
        vstream = (parsed_probe.get("streams") or [{}])[0]
        fmt = parsed_probe.get("format") or {}
        return {
            "output_path": str(out_p),
            "plan_mode": PlanMode.COVERAGE_REELS.value,
            "width": int(vstream.get("width", 0)),
            "height": int(vstream.get("height", 0)),
            "r_frame_rate": vstream.get("r_frame_rate", "24/1"),
            "duration_sec": float(fmt.get("duration") or 0.0),
            "clip_count": len(unique_clips),
            "edl_event_count": len(edl_doc["events"]),
            "silent_fallbacks_synthesized": silent_count,
            "external_vo_stems_mixed": vo_count,
            "filter_complex": filter_complex,
        }

    safe_clips = [_validate_safe_fs_path(p, f"clip[{i}]") for i, p in enumerate(clip_paths)]
    if not safe_clips:
        raise PipelineValidationError("clip_paths cannot be empty.")

    for cp in safe_clips:
        if not cp.is_file():
            raise PipelineValidationError(f"Input clip does not exist on disk: {cp}")

    effective_trims = trims_by_clip_index if trims_by_clip_index is not None else clip_trims
    effective_speech_modes = (
        speech_modes_by_clip_index if speech_modes_by_clip_index is not None else clip_speech_modes
    )

    infos = [_probe_clip_info(cp) for cp in safe_clips]
    out_p.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = out_p.with_name(f"{out_p.stem}.tmp{out_p.suffix or '.mp4'}")

    cmd, filter_complex, silent_count, vo_count = build_ffmpeg_mastering_filter_and_cmd(
        safe_clips,
        tmp_out,
        clip_infos=infos,
        crf=crf,
        preset=preset,
        cel_cadence=cel_cadence,
        motion_tighten_factor=motion_tighten_factor,
        vo_tracks_by_clip_index=vo_tracks_by_clip_index,
        trims_by_clip_index=effective_trims,
        speech_modes_by_clip_index=effective_speech_modes,
    )

    try:
        subprocess.run(cmd, check=True)
        os.replace(tmp_out, out_p)
    except Exception:
        if tmp_out.exists():
            tmp_out.unlink(missing_ok=True)
        raise

    probe_out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,r_frame_rate:format=duration",
            "-of",
            "json",
            str(out_p),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    parsed_probe = json.loads(probe_out.stdout or "{}")
    vstream = (parsed_probe.get("streams") or [{}])[0]
    fmt = parsed_probe.get("format") or {}
    return {
        "output_path": str(out_p),
        "width": int(vstream.get("width", 0)),
        "height": int(vstream.get("height", 0)),
        "r_frame_rate": vstream.get("r_frame_rate", "24/1"),
        "duration_sec": float(fmt.get("duration") or 0.0),
        "clip_count": len(safe_clips),
        "silent_fallbacks_synthesized": silent_count,
        "external_vo_stems_mixed": vo_count,
        "filter_complex": filter_complex,
    }


# ---------------------------------------------------------------------------
# Strict 4K / 15s / 24fps Deliverable Spec Gate & Single-Clip Extension Master
# ---------------------------------------------------------------------------


def probe_video_ffprobe_metadata(clip_path: str | Path) -> dict[str, Any]:
    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,width,height,r_frame_rate,nb_frames,sample_rate:format=duration",
            "-of",
            "json",
            str(clip_path),
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    parsed = json.loads(proc.stdout or "{}")
    streams = parsed.get("streams") or []
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), {})
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)
    duration_sec = float((parsed.get("format") or {}).get("duration") or 0.0)
    r_rate = str(v_stream.get("r_frame_rate") or "0/1")
    if "/" in r_rate:
        num_s, den_s = r_rate.split("/", 1)
        fps_val = float(num_s) / (float(den_s) or 1.0)
    else:
        fps_val = float(r_rate or 24.0)
    raw_nb = v_stream.get("nb_frames")
    nb_frames = (
        int(raw_nb)
        if raw_nb is not None and str(raw_nb).isdigit() and int(raw_nb) > 0
        else int(round(duration_sec * (fps_val if fps_val > 0 else 24.0)))
    )
    sr_raw = a_stream.get("sample_rate") if a_stream else None
    sample_rate_hz = int(sr_raw) if sr_raw is not None and str(sr_raw).isdigit() else None
    return {
        "width": int(v_stream.get("width") or 0),
        "height": int(v_stream.get("height") or 0),
        "rFrameRate": r_rate,
        "nbFrames": nb_frames,
        "durationSec": duration_sec,
        "sampleRateHz": sample_rate_hz,
    }


def validate_video_ffprobe_spec(
    probe: Mapping[str, Any],
    *,
    strict_4k_15s_24fps_only: bool = STRICT_4K_15S_24FPS_ONLY,
    video_spec_override: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    ov = dict(video_spec_override) if video_spec_override else {}
    target_w = int(ov.get("width") or 3840)
    target_h = int(ov.get("height") or 2160)
    target_fps = int(ov.get("fps") or 24)
    target_dur = float(ov.get("durationSec") or 15.0)
    target_frames = int(round(target_dur * target_fps))

    width = int(probe.get("width") or 0)
    height = int(probe.get("height") or 0)
    r_frame_rate = str(probe.get("rFrameRate") or probe.get("r_frame_rate") or "0/1").strip()
    nb_frames = int(probe.get("nbFrames") or probe.get("nb_frames") or 0)
    duration_sec = float(probe.get("durationSec") or probe.get("duration_sec") or 0.0)
    sample_rate = probe.get("sampleRateHz") if "sampleRateHz" in probe else probe.get("sample_rate_hz")

    if not strict_4k_15s_24fps_only and not ov:
        return {
            "valid": True,
            "status": "COMPLETED_LOCKED",
            "errors": [],
            "targetWidth": width,
            "targetHeight": height,
            "targetFps": target_fps,
            "targetDurationSec": duration_sec,
            "targetFrames": nb_frames,
        }

    errors: list[str] = []
    if width != target_w or height != target_h:
        errors.append(
            f"Resolution {width}x{height} violates mandatory {target_w}x{target_h} 4K UHD lock."
        )
    expected_rate = f"{target_fps}/1"
    if "/" in r_frame_rate:
        n_s, d_s = r_frame_rate.split("/", 1)
        parsed_rate = float(n_s) / (float(d_s) or 1.0)
    else:
        parsed_rate = float(r_frame_rate or 0.0)
    if r_frame_rate != expected_rate and abs(parsed_rate - target_fps) > 1e-4:
        errors.append(
            f"Frame rate '{r_frame_rate}' violates mandatory CFR {expected_rate} fps lock."
        )
    if nb_frames != target_frames:
        errors.append(
            f"Frame count nb_frames={nb_frames} violates mandatory {target_frames}-frame ({target_dur:.1f}s) lock."
        )
    if abs(duration_sec - target_dur) > (1.0 / target_fps + 1e-4):
        errors.append(
            f"Duration {duration_sec:.4f}s violates mandatory {target_dur:.3f}s +/- 1 frame lock."
        )
    if sample_rate is not None and int(sample_rate) != 48000:
        errors.append(f"Audio sample rate {sample_rate} Hz violates 48000 Hz broadcast lock.")

    return {
        "valid": len(errors) == 0,
        "status": "COMPLETED_LOCKED" if not errors else "FAILED_SPEC_GATE",
        "errors": errors,
        "targetWidth": target_w,
        "targetHeight": target_h,
        "targetFps": target_fps,
        "targetDurationSec": target_dur,
        "targetFrames": target_frames,
    }


def clamp_premiere_in_out_frames(
    in_frame: int,
    out_frame: int,
    verified_nb_frames: int,
    *,
    video_spec_override: Mapping[str, Any] | None = None,
) -> tuple[int, int]:
    min_frames = (
        int(round(float(video_spec_override.get("durationSec", 15.0)) * float(video_spec_override.get("fps", 24))))
        if video_spec_override
        else 360
    )
    if verified_nb_frames < min_frames:
        raise PipelineValidationError(
            f"Cannot write Premiere xmeml <in>/<out> bounds: verified clip has {verified_nb_frames} frames (< {min_frames} required)."
        )
    safe_in = max(0, min(verified_nb_frames - 1, int(round(in_frame))))
    safe_out = max(safe_in + 1, min(verified_nb_frames, int(round(out_frame))))
    return safe_in, safe_out


def assert_linear_chronological_order(cut_ids: Sequence[str]) -> None:
    seen: set[str] = set()
    for cid in cut_ids:
        if not str(cid).strip():
            raise PipelineValidationError("Linear chronological cut list cannot contain empty cut_id.")
        if cid in seen:
            raise PipelineValidationError(f"Duplicate cut_id '{cid}' breaks linear chronological queue.")
        seen.add(cid)


def master_single_clip_to_4k_15s_24fps(
    input_clip_paths: Sequence[str | Path],
    output_path: str | Path,
    *,
    preset: str = "medium",
    crf: int = 16,
    codec: str = "h264",
    video_spec_override: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    if not input_clip_paths:
        raise PipelineValidationError("input_clip_paths cannot be empty.")
    if codec not in ("prores_lt", "prores", "h264"):
        raise PipelineValidationError(
            f"Unsupported mastering codec '{codec}': expected 'prores_lt', 'prores', or 'h264'."
        )
    ov = dict(video_spec_override) if video_spec_override else {}
    target_w = int(ov.get("width") or 3840)
    target_h = int(ov.get("height") or 2160)
    target_fps = int(ov.get("fps") or 24)
    target_dur = float(ov.get("durationSec") or 15.0)
    target_frames = int(round(target_dur * target_fps))
    is_prores = codec in ("prores_lt", "prores")
    target_pix_fmt = "yuv422p10le" if is_prores else "yuv420p"

    safe_inputs = [_validate_safe_fs_path(p, f"input_clip[{i}]") for i, p in enumerate(input_clip_paths)]
    out_p = _validate_safe_fs_path(output_path, "output_path")
    out_p.parent.mkdir(parents=True, exist_ok=True)
    tmp_ext = ".mov" if is_prores else (out_p.suffix or ".mp4")
    tmp_out = out_p.with_name(f"{out_p.stem}.tmp{tmp_ext}")

    probes = [probe_video_ffprobe_metadata(p) for p in safe_inputs]
    cmd_inputs: list[str] = []
    chains: list[str] = []
    concat_labels: list[str] = []
    for idx, (clip_p, pr) in enumerate(zip(safe_inputs, probes)):
        cmd_inputs.extend(["-i", str(clip_p)])
        chains.append(
            f"[{idx}:v]fps={target_fps},scale={target_w}:{target_h}:force_original_aspect_ratio=increase:flags=lanczos,"
            f"crop={target_w}:{target_h}:(iw-{target_w})/2:(ih-{target_h})/2,setsar=1,format={target_pix_fmt}[v{idx}]"
        )
        if pr.get("sampleRateHz") is not None:
            chains.append(
                f"[{idx}:a]aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[a{idx}]"
            )
        else:
            d = max(0.1, float(pr.get("durationSec") or target_dur))
            chains.append(f"anullsrc=channel_layout=stereo:sample_rate=48000:d={d:.6f}[a{idx}]")
        concat_labels.append(f"[v{idx}][a{idx}]")

    if len(safe_inputs) > 1:
        chains.append(f"{''.join(concat_labels)}concat=n={len(safe_inputs)}:v=1:a=1[vcat][acat]")
        chains.append(f"[vcat]trim=start_frame=0:end_frame={target_frames},setpts=PTS-STARTPTS[vout]")
        chains.append(f"[acat]atrim=0:{target_dur:.6f},asetpts=PTS-STARTPTS[aout]")
    else:
        chains.append(f"[v0]trim=start_frame=0:end_frame={target_frames},setpts=PTS-STARTPTS[vout]")
        chains.append(f"[a0]apad=whole_dur={target_dur:.6f},atrim=0:{target_dur:.6f},asetpts=PTS-STARTPTS[aout]")

    if is_prores:
        prores_profile = "1" if codec == "prores_lt" else "3"
        codec_args = [
            "-c:v", "prores_ks", "-profile:v", prores_profile, "-vendor", "apl0", "-pix_fmt", "yuv422p10le",
            "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2",
        ]
    else:
        codec_args = [
            "-c:v", "libx264", "-preset", preset, "-crf", str(crf), "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "320k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
        ]

    cmd = [
        "ffmpeg",
        "-nostdin",
        "-y",
        "-v",
        "error",
        *cmd_inputs,
        "-filter_complex",
        ";".join(chains),
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-r",
        str(target_fps),
        "-vsync",
        "cfr",
        "-frames:v",
        str(target_frames),
        *codec_args,
        str(tmp_out),
    ]
    try:
        subprocess.run(cmd, check=True)
        os.replace(tmp_out, out_p)
    except Exception:
        if tmp_out.exists():
            tmp_out.unlink(missing_ok=True)
        raise

    final_probe = probe_video_ffprobe_metadata(out_p)
    gate = validate_video_ffprobe_spec(
        final_probe,
        strict_4k_15s_24fps_only=True,
        video_spec_override=video_spec_override,
    )
    if not gate["valid"]:
        raise PipelineValidationError(
            f"4K/15s/24fps deliverable gate FAILED_SPEC_GATE: {' | '.join(gate['errors'])}"
        )
    return {"status": gate["status"], "codec": codec, "probe": final_probe, "gate": gate, "output_path": str(out_p)}


# ---------------------------------------------------------------------------
# Optional Live Two-Stage google-genai Runner (--render-scene)
# ---------------------------------------------------------------------------


def _extract_interaction_media_b64(interaction: Any, media_kind: str) -> str | None:
    """Extract base64 image/video payload from top-level output_* or steps[].content[]."""
    direct_attr = "output_image" if media_kind == "image" else "output_video"
    direct_obj = (
        interaction.get(direct_attr)
        if isinstance(interaction, Mapping)
        else getattr(interaction, direct_attr, None)
    )
    if direct_obj is not None:
        data = (
            direct_obj.get("data")
            if isinstance(direct_obj, Mapping)
            else getattr(direct_obj, "data", None)
        )
        if isinstance(data, str) and data.strip():
            return data

    steps = (
        interaction.get("steps")
        if isinstance(interaction, Mapping)
        else getattr(interaction, "steps", None)
    ) or ()
    for step in steps:
        s_type = step.get("type") if isinstance(step, Mapping) else getattr(step, "type", None)
        if s_type != "model_output":
            continue
        content = (
            step.get("content")
            if isinstance(step, Mapping)
            else getattr(step, "content", None)
        ) or ()
        for part in content:
            p_type = part.get("type") if isinstance(part, Mapping) else getattr(part, "type", None)
            p_data = part.get("data") if isinstance(part, Mapping) else getattr(part, "data", None)
            if p_type == media_kind and isinstance(p_data, str) and p_data.strip():
                return p_data
    return None


def render_scene_two_stage_genai(
    scene_number: int,
    output_dir: str | Path | None = None,
    *,
    allow_cut_ins: bool = False,
    cut_filter: str | None = None,
    only_rolls: Sequence[str] | None = None,
    batch_size: int | None = None,
    resume: bool = True,
    plan_mode: PlanMode | str | None = None,
    codec: str = "prores_lt",
    gcs_bucket: str | None = None,
    gcs_prefix: str | None = None,
    drive_root: str | Path | None = None,
    image_model: str = "gemini-3.1-flash-lite-image",
    video_model: str = "gemini-omni-1.2-flash",
    video_spec_override: Mapping[str, Any] | None = None,
    genai_client: Any = None,
) -> dict[str, Any]:
    """Unified Antigravity live runner: Stage 1 16:9 Frame-0 (+ <28-luma crop) -> Stage 2 1-ref Veo + temp scratch 4K/15s/24fps ProRes mastering -> Zero-Local-Bloat upload/purge -> scene_checkpoint & production_state ledgers."""
    if genai_client is None:
        api_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if not api_key:
            raise PipelineValidationError(
                "GEMINI_API_KEY environment variable is not set; cannot run --render-scene."
            )
        try:
            from google import genai  # type: ignore[import-not-found]
        except ImportError as exc:
            raise PipelineValidationError(
                "Optional 'google-genai' Python SDK is not installed (pip install google-genai)."
            ) from exc
        client = genai.Client(api_key=api_key)
    else:
        client = genai_client

    import base64
    import tempfile

    if codec not in ("prores_lt", "prores", "h264"):
        raise PipelineValidationError(
            f"Unsupported render codec '{codec}': expected 'prores_lt', 'prores', or 'h264'."
        )
    clip_ext = ".mov" if codec in ("prores_lt", "prores") else ".mp4"
    effective_drive_root = str(
        drive_root
        if drive_root is not None
        else (output_dir if output_dir is not None else (os.environ.get("FLORES_DRIVE_ROOT") or "production_drive"))
    )
    routes = build_cloud_drive_storage_routes(
        scene_number,
        gcs_bucket=gcs_bucket,
        gcs_prefix=gcs_prefix,
        drive_root=effective_drive_root,
    )
    ckpt_path = Path(routes["sceneCheckpointFile"])
    existing_ckpt = load_scene_checkpoint(ckpt_path) if resume else None

    effective_only_rolls = [str(r).strip() for r in (only_rolls or ()) if str(r).strip()]
    if cut_filter and cut_filter not in effective_only_rolls:
        effective_only_rolls.append(cut_filter)

    plan_preview = plan_sequential_batch_queue(
        scene_number,
        existing_checkpoint=existing_ckpt,
        only_rolls=effective_only_rolls or None,
        batch_size=batch_size,
        max_video_concurrency=1,
        allow_cut_ins=allow_cut_ins,
        plan_mode=plan_mode,
        gcs_bucket=gcs_bucket,
        gcs_prefix=gcs_prefix,
        drive_root=effective_drive_root,
    )
    if cut_filter and cut_filter not in plan_preview["assetResolution"]["linearQueueCutIds"]:
        raise PipelineValidationError(
            f"Cut ID {cut_filter!r} not found in Scene {scene_number:03d}."
        )

    effective_plan_mode = plan_preview["assetResolution"]["planMode"]
    compiled_cuts = {
        c.cut_id: c
        for c in compile_scene_shot_list(
            scene_number, allow_cut_ins=allow_cut_ins, plan_mode=effective_plan_mode
        )
    }
    rules = AnimationRulesConfig(
        allow_cut_ins=allow_cut_ins,
        video_spec_override=video_spec_override,
    )
    sc_kf_dir = _validate_safe_fs_path(routes["scKeyframesDir"], "scKeyframesDir")
    raw_rolls_dir = _validate_safe_fs_path(routes["rawRollsDir"], "rawRollsDir")
    sc_kf_dir.mkdir(parents=True, exist_ok=True)
    raw_rolls_dir.mkdir(parents=True, exist_ok=True)

    target_dur = float((video_spec_override or {}).get("durationSec") or 15.0)
    target_fps = int((video_spec_override or {}).get("fps") or 24)
    rendered_clips: list[dict[str, Any]] = []
    roll_ctx: dict[str, dict[str, Any]] = {}

    def _cleanup_roll_ctx(cid: str) -> None:
        st = roll_ctx.pop(cid, None)
        if st and st.get("tmpdir"):
            shutil.rmtree(str(st["tmpdir"]), ignore_errors=True)

    def _on_step(step_ctx: dict[str, Any]) -> dict[str, Any]:
        cid = str(step_ctx["cutId"])
        step = str(step_ctx["step"])
        cut = compiled_cuts[cid]
        st = roll_ctx.setdefault(cid, {})

        if step == "PREFLIGHT":
            st["compiledPrompt"] = compile_15s_cut_prompt(
                cut, [cut.single_keyframe_ref], rules
            )
            return {}

        compiled_prompt = str(
            st.get("compiledPrompt")
            or compile_15s_cut_prompt(cut, [cut.single_keyframe_ref], rules)
        )
        kf_path = sc_kf_dir / f"{cid}.png"

        if step == "COMPOSED_KEYFRAME":
            if not kf_path.is_file():
                kf_prompt = (
                    "Full-bleed 16:9 traditional 2D hand-drawn cel-animation starting keyframe plate "
                    f"(Frame 0), edge-to-edge composition with zero black letterbox bars: {compiled_prompt}"
                )
                image_cfg: dict[str, str] = {"aspect_ratio": "16:9"}
                if image_model in ("gemini-nano-banana-2.1", "gemini-3-pro-image"):
                    image_cfg["image_size"] = "1K"
                img_interaction = client.interactions.create(
                    model=image_model,
                    input=kf_prompt,
                    response_modalities=["image", "text"],
                    generation_config={"image_config": image_cfg},
                )
                img_b64 = _extract_interaction_media_b64(img_interaction, "image")
                if not img_b64:
                    raise PipelineValidationError(
                        f"[{cid}] Stage 1 keyframe generation returned no image data."
                    )
                raw_png = base64.b64decode(img_b64)
                clean_png, _ = auto_crop_png_letterbox_bars(raw_png, 28)
                kf_path.write_bytes(clean_png)

            if RAW_SHEET_IMAGE_REF_REGEX.search(str(kf_path)):
                raise PipelineValidationError(
                    f"[{cid}] SHOT_FIRST_FRAME_KEYFRAME violation: '{kf_path}' is a raw reference sheet."
                )
            st["kfPath"] = str(kf_path)
            return {"keyframePath": str(kf_path)}

        if step == "VEO_EXTEND_15S":
            if not kf_path.is_file():
                raise PipelineValidationError(
                    f"[{cid}] Missing composed Frame-0 keyframe '{kf_path}' before Stage 2 Veo."
                )
            stage2_image_refs = [kf_path]
            if len(stage2_image_refs) != 1:
                raise PipelineValidationError("Stage 2 strictly requires len(image_references) == 1.")
            tmpdir = Path(tempfile.mkdtemp(prefix=f"flores-{cid}-"))
            st["tmpdir"] = str(tmpdir)
            raw_segments: list[Path] = []
            total_raw_dur = 0.0
            cur_frame_b64 = base64.b64encode(kf_path.read_bytes()).decode("ascii")
            ext_passes = 0

            for pass_idx in range(3):
                pass_prompt = (
                    compiled_prompt
                    if pass_idx == 0
                    else (
                        "Real-time 1.0x seamless chronological continuation from this exact final frame "
                        f"(zero slow-motion, zero snap-back): {compiled_prompt}"
                    )
                )
                vid_interaction = client.interactions.create(
                    model=video_model,
                    input=[
                        {"type": "image", "mime_type": "image/png", "data": cur_frame_b64},
                        {"type": "text", "text": pass_prompt},
                    ],
                    background=False,
                    store=False,
                    stream=False,
                    response_format={
                        "type": "video",
                        "aspect_ratio": "16:9",
                        "duration": "15s",
                        "resolution": "720p",
                    },
                )
                vid_b64 = _extract_interaction_media_b64(vid_interaction, "video")
                if not vid_b64:
                    raise PipelineValidationError(
                        f"[{cid}] Stage 2 video generation pass {pass_idx} returned no video bytes."
                    )
                seg_path = tmpdir / f"{cid}.raw{pass_idx}.mp4"
                seg_path.write_bytes(base64.b64decode(vid_b64))
                raw_segments.append(seg_path)
                if pass_idx > 0:
                    ext_passes += 1

                seg_probe = probe_video_ffprobe_metadata(seg_path)
                total_raw_dur += float(seg_probe["durationSec"])
                if total_raw_dur >= target_dur - (1.0 / target_fps):
                    break

                tail_png = tmpdir / f"{cid}.tail{pass_idx}.png"
                subprocess.run(
                    [
                        "ffmpeg", "-nostdin", "-y", "-v", "error",
                        "-sseof", "-0.05", "-i", str(seg_path),
                        "-frames:v", "1", "-update", "1", str(tail_png),
                    ],
                    check=True,
                )
                cur_frame_b64 = base64.b64encode(tail_png.read_bytes()).decode("ascii")

            st["rawSegments"] = raw_segments
            st["extPasses"] = ext_passes
            return {}

        if step == "FFMPEG_4K_MASTER":
            tmpdir_raw = st.get("tmpdir")
            raw_segments = st.get("rawSegments") or []
            if not tmpdir_raw or not raw_segments:
                raise PipelineValidationError(
                    f"[{cid}] Missing temp Veo segments at FFMPEG_4K_MASTER."
                )
            tmpdir = Path(str(tmpdir_raw))
            scratch_master = tmpdir / f"{cid}.scratch{clip_ext}"
            dest_clip = raw_rolls_dir / f"{cid}{clip_ext}"
            try:
                mastered = master_single_clip_to_4k_15s_24fps(
                    raw_segments,
                    scratch_master,
                    codec=codec,
                    video_spec_override=video_spec_override,
                )
                purge_receipt = execute_zero_local_bloat_upload_and_purge(
                    scratch_master,
                    ffprobe_spec=mastered["probe"],
                    video_spec_override=video_spec_override,
                    remote_dest_file_path=dest_clip,
                )
                st["probe"] = mastered["probe"]
                st["destClip"] = str(dest_clip)
                st["purgeReceipt"] = purge_receipt
                rendered_clips.append(
                    {
                        "cut_id": cid,
                        "keyframe_path": str(kf_path),
                        "clip_path": str(dest_clip),
                        "status": mastered["status"],
                        "codec": codec,
                        "extension_passes_run": int(st.get("extPasses", 0)),
                        "local_scratch_purged": purge_receipt["localPurged"],
                        "sha256": purge_receipt["sha256"],
                        "ffprobe_spec": mastered["probe"],
                    }
                )
            finally:
                _cleanup_roll_ctx(cid)
            return {
                "keyframePath": str(kf_path),
                "outputClipPath": str(dest_clip),
                "ffprobeSpec": st["probe"],
                "videoSpecOverride": video_spec_override,
            }

        if step == "FFPROBE_GATE_LOCKED":
            dest_clip = Path(str(st.get("destClip") or (raw_rolls_dir / f"{cid}{clip_ext}")))
            probe_spec = st.get("probe") or probe_video_ffprobe_metadata(dest_clip)
            return {
                "keyframePath": str(kf_path),
                "outputClipPath": str(dest_clip),
                "ffprobeSpec": probe_spec,
                "videoSpecOverride": video_spec_override,
            }

        return {}

    try:
        exec_res = execute_sequential_batch_with_checkpoint(
            scene_number,
            existing_checkpoint=existing_ckpt,
            only_rolls=effective_only_rolls or None,
            batch_size=batch_size,
            allow_cut_ins=allow_cut_ins,
            plan_mode=effective_plan_mode,
            on_step=_on_step,
            checkpoint_path=ckpt_path,
            gcs_bucket=gcs_bucket,
            gcs_prefix=gcs_prefix,
            drive_root=effective_drive_root,
        )
    finally:
        for leftover_cid in list(roll_ctx.keys()):
            _cleanup_roll_ctx(leftover_cid)

    record_project_state_ledgers(
        routes,
        checkpoint=exec_res["checkpoint"],
        total_rolls=len(plan_preview["assetResolution"]["linearQueueCutIds"]),
    )

    return {
        "scene_number": scene_number,
        "plan_mode": effective_plan_mode,
        "codec": codec,
        "status": "FAILED_SPEC_GATE" if exec_res["haltedOnFailure"] else "COMPLETED_LOCKED",
        "halted_on_failure": exec_res["haltedOnFailure"],
        "routes": routes,
        "checkpoint_file": str(ckpt_path),
        "rendered_clips": rendered_clips,
        "executed_roll_ids": exec_res["executedRollIds"],
        "preserved_completed_roll_ids": exec_res["preservedCompletedRollIds"],
        "failed_roll_ids": exec_res["failedRollIds"],
        "image_reference_count_per_cut": 1,
    }


# ---------------------------------------------------------------------------
# Phase 3: BatchRenderOrchestrator, Cloud/Drive Routes & Premiere Exporter
# ---------------------------------------------------------------------------

BATCH_PIPELINE_STEPS: tuple[str, ...] = (
    "PREFLIGHT",
    "COMPOSED_KEYFRAME",
    "VEO_EXTEND_15S",
    "FFMPEG_4K_MASTER",
    "FFPROBE_GATE_LOCKED",
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _sanitize_route_segment(raw: str, fallback: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._/-]+", "-", raw.strip()).strip("/")
    return cleaned or fallback


RESERVED_RELATIVE_DRIVE_DIRS: frozenset[str] = frozenset({
    "src",
    "public",
    "tests",
    "node_modules",
    "dist",
    "build",
    "coverage",
    "renders",
    "venv",
    "scripts",
})


def _sanitize_drive_root(raw: str, fallback: str) -> str:
    stripped = raw.strip()
    if not stripped:
        return fallback
    if "\0" in stripped or any(ord(ch) < 32 or ord(ch) == 127 for ch in stripped):
        raise PipelineValidationError("drive_root contains disallowed control characters.")
    is_abs = stripped.startswith("/")
    parts = [p for p in re.split(r"[/\\]+", stripped) if p and p != "."]
    if any(p == ".." for p in parts):
        raise PipelineValidationError("drive_root cannot contain '..' traversal segments.")
    safe_parts = [re.sub(r"[^A-Za-z0-9._ @-]+", "-", p).strip() for p in parts]
    safe_parts = [p for p in safe_parts if p]
    if not safe_parts:
        return fallback
    if not is_abs:
        if any(p.startswith(".") for p in safe_parts):
            raise PipelineValidationError("Relative drive_root cannot use dot-prefixed segments.")
        if safe_parts[0].lower() in RESERVED_RELATIVE_DRIVE_DIRS:
            raise PipelineValidationError(
                f"Relative drive_root cannot target reserved workspace folder '{safe_parts[0]}'."
            )
    joined = "/".join(safe_parts)
    return f"/{joined}" if is_abs else joined


def build_cloud_drive_storage_routes(
    scene_number: int,
    *,
    gcs_bucket: str | None = None,
    gcs_prefix: str | None = None,
    drive_root: str | None = None,
) -> dict[str, Any]:
    pad3 = f"{int(scene_number):03d}"
    scene_dir = f"scene_{pad3}"
    sc_folder = f"SC_{pad3}"
    bucket = _sanitize_route_segment(
        gcs_bucket or os.environ.get("FLORES_GCS_BUCKET") or "flores-movie-pipeline-artifacts",
        "flores-movie-pipeline-artifacts",
    ).replace("/", "-")
    prefix = _sanitize_route_segment(
        gcs_prefix or os.environ.get("FLORES_GCS_PREFIX") or "flores-feature",
        "flores-feature",
    )
    droot = _sanitize_drive_root(
        drive_root or os.environ.get("FLORES_DRIVE_ROOT") or "production_drive",
        "production_drive",
    )
    state_dir = f"{droot}/00_PROJECT_STATE"
    sc_root = f"{droot}/{sc_folder}"
    feature_assembly_dir = f"{droot}/00_FEATURE_ASSEMBLY"
    return {
        "sceneNumber": int(scene_number),
        "sceneDir": scene_dir,
        "scFolder": sc_folder,
        "gcsBucket": bucket,
        "gcsPrefix": prefix,
        "driveRoot": droot,
        "driveStreamPolicy": "STREAM_FILES_NEVER_MIRROR",
        "zeroLocalBloatPolicy": "RENDER_VERIFY_UPLOAD_PURGE_SCRATCH",
        "premiereProductionName": "The_Me_Inside_of_Me_Production",
        "sceneProjectName": f"SC{pad3}.prproj",
        "featureProjectName": "00_FEATURE_ASSEMBLY.prproj",
        "stateDir": state_dir,
        "productionStateFile": f"{state_dir}/production_state.json",
        "directorLessonsFile": f"{state_dir}/director_lessons.json",
        "systemicBugEscalationsFile": f"{state_dir}/systemic_bug_escalations.json",
        "sceneRootDrive": sc_root,
        "scRootDrive": sc_root,
        "sceneRootGcs": f"gs://{bucket}/{prefix}/{sc_folder}",
        "sceneCheckpointFile": f"{sc_root}/scene_checkpoint.json",
        "keyframesDir": f"{sc_root}/02_KEYFRAMES",
        "scKeyframesDir": f"{sc_root}/02_KEYFRAMES",
        "clipsDir": f"{sc_root}/03_RAW_15S_4K_ROLLS",
        "rawRollsDir": f"{sc_root}/03_RAW_15S_4K_ROLLS",
        "premiereDir": f"{sc_root}/04_PREMIERE",
        "scPremiereDir": f"{sc_root}/04_PREMIERE",
        "audioStemsDir": f"{sc_root}/05_AUDIO_STEMS",
        "featureAssemblyDir": feature_assembly_dir,
        "featureAssemblyXmlFile": f"{feature_assembly_dir}/FEATURE_ASSEMBLY_24fps.xml",
    }


def compute_file_sha256(file_path: str | Path) -> tuple[str, int]:
    p = _validate_safe_fs_path(file_path, "file_path")
    if not p.is_file():
        raise PipelineValidationError(
            f"Zero-Local-Bloat blocked: local scratch clip '{p}' does not exist."
        )
    size_bytes = p.stat().st_size
    if size_bytes <= 0:
        raise PipelineValidationError(
            f"Zero-Local-Bloat blocked: local scratch clip '{p}' is empty."
        )
    digest = hashlib.sha256()
    with p.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest(), size_bytes


def execute_zero_local_bloat_upload_and_purge(
    local_scratch_path: str | Path,
    *,
    ffprobe_spec: Mapping[str, Any] | None = None,
    video_spec_override: Mapping[str, Any] | None = None,
    remote_dest_file_path: str | Path | None = None,
    upload_and_verify_remote: Callable[[Path, str, int], Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Render -> FFprobe Verify -> Upload -> Confirm Remote Match -> Purge Local Temp."""
    scratch_p = _validate_safe_fs_path(local_scratch_path, "local_scratch_path")
    if not scratch_p.is_file():
        raise PipelineValidationError(
            f"Zero-Local-Bloat blocked: local scratch clip does not exist at '{scratch_p}'."
        )

    effective_probe = (
        dict(ffprobe_spec) if ffprobe_spec is not None else probe_video_ffprobe_metadata(scratch_p)
    )
    gate = validate_video_ffprobe_spec(
        effective_probe,
        strict_4k_15s_24fps_only=STRICT_4K_15S_24FPS_ONLY,
        video_spec_override=video_spec_override,
    )
    if not gate["valid"]:
        raise PipelineValidationError(
            f"Zero-Local-Bloat FFprobe gate failed ({gate['status']}) — local scratch retained: {' | '.join(gate['errors'])}"
        )

    local_sha256, local_size = compute_file_sha256(scratch_p)

    if upload_and_verify_remote is not None:
        remote_ver = upload_and_verify_remote(scratch_p, local_sha256, local_size)
    elif remote_dest_file_path is not None:
        dest_p = _validate_safe_fs_path(remote_dest_file_path, "remote_dest_file_path")
        if dest_p.resolve() == scratch_p.resolve():
            raise PipelineValidationError(
                "Zero-Local-Bloat blocked: remote_dest_file_path cannot equal local_scratch_path."
            )
        dest_p.parent.mkdir(parents=True, exist_ok=True)
        tmp_dest = dest_p.with_name(f"{dest_p.name}.uploading.tmp")
        shutil.copyfile(scratch_p, tmp_dest)
        os.replace(tmp_dest, dest_p)
        rem_sha, rem_size = compute_file_sha256(dest_p)
        remote_ver = {
            "remoteUri": str(dest_p),
            "remoteSha256": rem_sha,
            "remoteSizeBytes": rem_size,
        }
    else:
        raise PipelineValidationError(
            "Zero-Local-Bloat requires either upload_and_verify_remote or remote_dest_file_path."
        )

    rem_size_val = int(remote_ver.get("remoteSizeBytes", -1))
    rem_sha_val = str(remote_ver.get("remoteSha256", "")).lower()
    if rem_size_val != local_size or rem_sha_val != local_sha256.lower():
        raise PipelineValidationError(
            f"Zero-Local-Bloat verification mismatch — local temp preserved: expected {local_sha256} ({local_size}B), remote reported {rem_sha_val} ({rem_size_val}B)."
        )

    scratch_p.unlink()
    return {
        "status": "UPLOADED_VERIFIED_PURGED",
        "localScratchPath": str(scratch_p),
        "localPurged": not scratch_p.exists(),
        "sha256": local_sha256,
        "sizeBytes": local_size,
        "remoteUri": str(remote_ver["remoteUri"]),
        "ffprobeVerified": True,
        "verifiedAtUtc": _utc_now_iso(),
    }


def create_initial_scene_checkpoint(scene_number: int) -> dict[str, Any]:
    return {
        "version": PIPELINE_VERSION,
        "sceneNumber": int(scene_number),
        "strict4k15s24fpsOnly": STRICT_4K_15S_24FPS_ONLY,
        "maxVideoConcurrency": 1,
        "currentRollId": None,
        "completedRolls": {},
        "failedRolls": {},
        "updatedAtUtc": _utc_now_iso(),
    }


def load_scene_checkpoint(checkpoint_path: str | Path) -> dict[str, Any] | None:
    p = _validate_safe_fs_path(checkpoint_path, "checkpoint_path")
    if not p.is_file():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def save_scene_checkpoint(checkpoint_path: str | Path, checkpoint: Mapping[str, Any]) -> Path:
    p = _validate_safe_fs_path(checkpoint_path, "checkpoint_path")
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(f"{p.stem}.tmp.json")
    tmp.write_text(json.dumps(checkpoint, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, p)
    return p


def plan_sequential_batch_queue(
    scene_number: int,
    *,
    existing_checkpoint: Mapping[str, Any] | None = None,
    only_rolls: Sequence[str] | None = None,
    batch_size: int | None = None,
    max_video_concurrency: int = 1,
    existing_file_paths: Sequence[str] | None = None,
    allow_cut_ins: bool = False,
    plan_mode: PlanMode | str | None = None,
    gcs_bucket: str | None = None,
    gcs_prefix: str | None = None,
    drive_root: str | None = None,
) -> dict[str, Any]:
    if max_video_concurrency != 1:
        raise PipelineValidationError(
            f"Sequential Veo Lock violation: max_video_concurrency must be strictly 1 (got {max_video_concurrency})."
        )
    resolution = resolve_scene_asset_reuse(
        scene_number,
        existing_file_paths=existing_file_paths,
        allow_cut_ins=allow_cut_ins,
        plan_mode=plan_mode,
        drive_root=drive_root,
    )
    assert_linear_chronological_order(resolution["linearQueueCutIds"])
    routes = build_cloud_drive_storage_routes(
        scene_number, gcs_bucket=gcs_bucket, gcs_prefix=gcs_prefix, drive_root=drive_root
    )
    only_set = {str(r).strip() for r in (only_rolls or ()) if str(r).strip()}
    completed_map: Mapping[str, Any] = (
        existing_checkpoint.get("completedRolls", {}) if existing_checkpoint else {}
    )
    preserved: list[str] = []
    skipped: list[str] = []
    candidates: list[dict[str, Any]] = []

    for item in resolution["linearQueueItems"]:
        roll_id = item["cutId"]
        prev_locked = completed_map.get(roll_id)
        is_locked = isinstance(prev_locked, Mapping) and prev_locked.get("status") == "COMPLETED_LOCKED"

        if only_set:
            if roll_id in only_set:
                candidates.append({"rollId": roll_id, **item})
            elif is_locked:
                preserved.append(roll_id)
                skipped.append(roll_id)
            else:
                skipped.append(roll_id)
            continue

        if is_locked:
            preserved.append(roll_id)
            skipped.append(roll_id)
        else:
            candidates.append({"rollId": roll_id, **item})

    req_batch = max(1, int(batch_size)) if batch_size is not None else max(1, len(candidates))
    queued = candidates[:req_batch]
    return {
        "sceneNumber": int(scene_number),
        "planMode": resolution["planMode"],
        "maxVideoConcurrency": 1,
        "batchSize": req_batch,
        "assetResolution": resolution,
        "routes": routes,
        "preservedCompletedRollIds": preserved,
        "queuedRolls": queued,
        "skippedLockedRollIds": skipped,
        "blockedByAssetDeltaCount": resolution["deltaToGenerateCount"],
    }


def execute_sequential_batch_with_checkpoint(
    scene_number: int,
    *,
    existing_checkpoint: Mapping[str, Any] | None = None,
    only_rolls: Sequence[str] | None = None,
    batch_size: int | None = None,
    existing_file_paths: Sequence[str] | None = None,
    allow_cut_ins: bool = False,
    plan_mode: PlanMode | str | None = None,
    on_step: Callable[[dict[str, Any]], dict[str, Any]] | None = None,
    checkpoint_path: str | Path | None = None,
    gcs_bucket: str | None = None,
    gcs_prefix: str | None = None,
    drive_root: str | None = None,
) -> dict[str, Any]:
    checkpoint: dict[str, Any] = (
        {
            **existing_checkpoint,
            "completedRolls": dict(existing_checkpoint.get("completedRolls", {})),
            "failedRolls": dict(existing_checkpoint.get("failedRolls", {})),
        }
        if existing_checkpoint is not None
        else create_initial_scene_checkpoint(scene_number)
    )
    plan = plan_sequential_batch_queue(
        scene_number,
        existing_checkpoint=checkpoint,
        only_rolls=only_rolls,
        batch_size=batch_size,
        max_video_concurrency=1,
        existing_file_paths=existing_file_paths,
        allow_cut_ins=allow_cut_ins,
        plan_mode=plan_mode,
        gcs_bucket=gcs_bucket,
        gcs_prefix=gcs_prefix,
        drive_root=drive_root,
    )
    executed_ids: list[str] = []
    failed_ids: list[str] = []
    halted = False

    def _persist() -> None:
        if checkpoint_path is not None:
            save_scene_checkpoint(checkpoint_path, checkpoint)

    for roll in plan["queuedRolls"]:
        roll_id = roll["rollId"]
        prev_fail = checkpoint["failedRolls"].get(roll_id)
        start_idx = (
            int(prev_fail["completedStepIndex"]) + 1
            if isinstance(prev_fail, Mapping)
            and 0 <= int(prev_fail.get("completedStepIndex", -1)) < len(BATCH_PIPELINE_STEPS) - 1
            else 0
        )
        kf_path = (
            prev_fail.get("keyframePath")
            if isinstance(prev_fail, Mapping) and prev_fail.get("keyframePath")
            else f"{plan['routes']['scKeyframesDir']}/{roll['cutId']}.png"
        )
        out_clip = (
            prev_fail.get("outputClipPath")
            if isinstance(prev_fail, Mapping) and prev_fail.get("outputClipPath")
            else f"{plan['routes']['rawRollsDir']}/{roll['cutId']}.mov"
        )
        probe_spec: dict[str, Any] | None = (
            dict(prev_fail["ffprobeSpec"])
            if isinstance(prev_fail, Mapping) and prev_fail.get("ffprobeSpec")
            else None
        )
        override_spec: Mapping[str, Any] | None = None

        checkpoint["currentRollId"] = roll_id
        checkpoint["failedRolls"].pop(roll_id, None)
        completed_idx = start_idx - 1
        roll_failed = False

        for s_idx in range(start_idx, len(BATCH_PIPELINE_STEPS)):
            step_name = BATCH_PIPELINE_STEPS[s_idx]
            try:
                res = (
                    on_step(
                        {
                            "sceneNumber": scene_number,
                            "rollId": roll_id,
                            "cutId": roll["cutId"],
                            "queueIndex": roll["queueIndex"],
                            "step": step_name,
                            "stepIndex": s_idx,
                            "routes": plan["routes"],
                        }
                    )
                    if on_step is not None
                    else {}
                )
                if res.get("keyframePath"):
                    kf_path = str(res["keyframePath"])
                if res.get("outputClipPath"):
                    out_clip = str(res["outputClipPath"])
                if res.get("ffprobeSpec"):
                    probe_spec = dict(res["ffprobeSpec"])
                if "videoSpecOverride" in res:
                    override_spec = res["videoSpecOverride"]

                if step_name == "FFPROBE_GATE_LOCKED":
                    if not probe_spec:
                        raise PipelineValidationError(
                            f"Missing ffprobe metadata at FFPROBE_GATE_LOCKED for roll '{roll_id}'."
                        )
                    gate = validate_video_ffprobe_spec(
                        probe_spec,
                        strict_4k_15s_24fps_only=STRICT_4K_15S_24FPS_ONLY,
                        video_spec_override=override_spec,
                    )
                    if not gate["valid"]:
                        raise PipelineValidationError(
                            f"FAILED_SPEC_GATE: {' | '.join(gate['errors'])}"
                        )

                completed_idx = s_idx
                checkpoint["updatedAtUtc"] = _utc_now_iso()
                _persist()
            except Exception as exc:
                checkpoint["failedRolls"][roll_id] = {
                    "rollId": roll_id,
                    "cutId": roll["cutId"],
                    "queueIndex": roll["queueIndex"],
                    "status": "FAILED_SPEC_GATE",
                    "completedStepIndex": completed_idx,
                    "lastCompletedStep": (
                        BATCH_PIPELINE_STEPS[completed_idx] if completed_idx >= 0 else None
                    ),
                    "keyframePath": kf_path,
                    "outputClipPath": out_clip,
                    "ffprobeSpec": probe_spec,
                    "errorMessage": str(exc),
                    "updatedAtUtc": _utc_now_iso(),
                }
                checkpoint["completedRolls"].pop(roll_id, None)
                checkpoint["currentRollId"] = None
                checkpoint["updatedAtUtc"] = _utc_now_iso()
                _persist()
                failed_ids.append(roll_id)
                roll_failed = True
                halted = True
                break

        if roll_failed:
            break

        checkpoint["completedRolls"][roll_id] = {
            "rollId": roll_id,
            "cutId": roll["cutId"],
            "queueIndex": roll["queueIndex"],
            "status": "COMPLETED_LOCKED",
            "completedStepIndex": len(BATCH_PIPELINE_STEPS) - 1,
            "lastCompletedStep": "FFPROBE_GATE_LOCKED",
            "keyframePath": kf_path,
            "outputClipPath": out_clip,
            "ffprobeSpec": probe_spec,
            "errorMessage": None,
            "updatedAtUtc": _utc_now_iso(),
        }
        checkpoint["currentRollId"] = None
        checkpoint["updatedAtUtc"] = _utc_now_iso()
        _persist()
        executed_ids.append(roll_id)

    return {
        "checkpoint": checkpoint,
        "executedRollIds": executed_ids,
        "preservedCompletedRollIds": plan["preservedCompletedRollIds"],
        "failedRollIds": failed_ids,
        "haltedOnFailure": halted,
    }


def record_project_state_ledgers(
    routes: Mapping[str, Any],
    *,
    checkpoint: Mapping[str, Any] | None = None,
    total_rolls: int = 0,
    director_lesson: Mapping[str, Any] | None = None,
    systemic_bug: Mapping[str, Any] | None = None,
) -> dict[str, str]:
    state_dir = _validate_safe_fs_path(routes["stateDir"], "stateDir")
    state_dir.mkdir(parents=True, exist_ok=True)
    proto = load_engineering_protocol()
    state_path = Path(routes["productionStateFile"])
    lessons_path = Path(routes["directorLessonsFile"])
    bugs_path = Path(routes["systemicBugEscalationsFile"])

    if state_path.is_file():
        state_doc = json.loads(state_path.read_text(encoding="utf-8"))
    else:
        approved_nums = sorted(
            int(k)
            for k, v in proto.get("approvedScenes", {}).items()
            if str(k).isdigit() and v.get("status") == "LOCKED_APPROVED"
        )
        state_doc = {
            "version": PIPELINE_VERSION,
            "strict4k15s24fpsOnly": STRICT_4K_15S_24FPS_ONLY,
            "currentSceneNumber": int(proto.get("currentSceneNumber", 3)),
            "approvedSceneNumbers": approved_nums,
            "sceneStatuses": {},
            "updatedAtUtc": _utc_now_iso(),
        }

    if checkpoint is not None:
        s_num = str(checkpoint["sceneNumber"])
        comp_cnt = sum(
            1
            for r in checkpoint.get("completedRolls", {}).values()
            if r.get("status") == "COMPLETED_LOCKED"
        )
        fail_cnt = len(checkpoint.get("failedRolls", {}))
        st_label = (
            "FAILED_SPEC_GATE"
            if fail_cnt > 0
            else (
                "COMPLETED_LOCKED"
                if total_rolls > 0 and comp_cnt >= total_rolls
                else ("IN_PROGRESS" if comp_cnt > 0 else "PENDING")
            )
        )
        state_doc.setdefault("sceneStatuses", {})[s_num] = {
            "status": st_label,
            "completedRolls": comp_cnt,
            "totalRolls": int(total_rolls),
            "updatedAtUtc": _utc_now_iso(),
        }
    state_doc["version"] = PIPELINE_VERSION
    state_doc["updatedAtUtc"] = _utc_now_iso()
    state_path.write_text(json.dumps(state_doc, indent=2) + "\n", encoding="utf-8")

    lessons_list: list[Any] = (
        json.loads(lessons_path.read_text(encoding="utf-8"))
        if lessons_path.is_file()
        else []
    )
    if director_lesson:
        lessons_list.append(
            {
                "lessonId": f"LESSON-{len(lessons_list) + 1:03d}",
                **dict(director_lesson),
                "recordedAtUtc": _utc_now_iso(),
            }
        )
    lessons_path.write_text(json.dumps(lessons_list, indent=2) + "\n", encoding="utf-8")

    bugs_list: list[dict[str, Any]] = (
        json.loads(bugs_path.read_text(encoding="utf-8")) if bugs_path.is_file() else []
    )
    if systemic_bug:
        sym = str(systemic_bug["symptomKey"])
        matched = next((b for b in bugs_list if b.get("symptomKey") == sym), None)
        if matched is not None:
            matched["occurrenceCount"] = int(matched.get("occurrenceCount", 1)) + 1
            sc_list = set(matched.get("affectedScenes", []))
            sc_list.add(int(systemic_bug.get("sceneNumber", routes["sceneNumber"])))
            matched["affectedScenes"] = sorted(sc_list)
            if matched["occurrenceCount"] >= 2 or systemic_bug.get("forceBlocker"):
                matched["severity"] = "BLOCKER"
            matched["rootCause"] = str(systemic_bug.get("rootCause", matched.get("rootCause", "")))
            matched["recommendedFix"] = str(
                systemic_bug.get("recommendedFix", matched.get("recommendedFix", ""))
            )
            matched["recordedAtUtc"] = _utc_now_iso()
        else:
            bugs_list.append(
                {
                    "bugId": f"BUG-{len(bugs_list) + 1:03d}",
                    "symptomKey": sym,
                    "occurrenceCount": 1,
                    "severity": "BLOCKER" if systemic_bug.get("forceBlocker") else "WARNING",
                    "affectedScenes": [int(systemic_bug.get("sceneNumber", routes["sceneNumber"]))],
                    "rootCause": str(systemic_bug.get("rootCause", "")),
                    "recommendedFix": str(systemic_bug.get("recommendedFix", "")),
                    "recordedAtUtc": _utc_now_iso(),
                }
            )
    bugs_path.write_text(json.dumps(bugs_list, indent=2) + "\n", encoding="utf-8")

    return {
        "productionStateFile": str(state_path),
        "directorLessonsFile": str(lessons_path),
        "systemicBugEscalationsFile": str(bugs_path),
    }


LOCKED_PREMIERE_TRACK_MAPPING: dict[str, str] = {
    "V1": "Primary cuts (CORE / Wide Master / Dialogue & Action)",
    "V2": "Cutaways (OPTIONAL_MOTIF / Listener Reactions / Motif Bridges)",
    "A1": "Dialogue (Synced onscreen lip-sync & primary roll audio)",
    "A2": "VO (Offscreen voiceover stems from ../05_AUDIO_STEMS/)",
    "A3": "Room tone / Foley (Continuous scene bed from ../05_AUDIO_STEMS/)",
    "A4": "Music (Scene score stem from ../05_AUDIO_STEMS/)",
}


def get_codec_container_extension(codec: str) -> str:
    return ".mp4" if codec == "h264" else ".mov"


def get_codec_description(codec: str) -> str:
    if codec == "prores_lt":
        return "Apple ProRes 422 LT 4K UHD (3840x2160)"
    if codec == "prores":
        return "Apple ProRes 422 HQ 4K UHD (3840x2160)"
    return "H.264 4K UHD (3840x2160)"


def scene_start_frame_at_24fps(scene_number: int) -> int:
    return max(1, int(round(scene_number))) * 86400


def _rewrite_clip_filename_for_codec(raw_clip_file: Any, clip_id: str, codec: str) -> str:
    ext = get_codec_container_extension(codec)
    base = Path(str(raw_clip_file or f"{clip_id}{ext}")).name
    stem = re.sub(r"\.(mp4|mov|mkv|webm)$", "", base, flags=re.IGNORECASE)
    return f"{stem or clip_id}{ext}"


def _is_cutaway_track_event(ev: Mapping[str, Any]) -> bool:
    role = str(ev.get("sliceRole") or "")
    tier = str(ev.get("cutawayTier") or "")
    return role in ("listener_reaction", "motif_bridge") or tier == "OPTIONAL_MOTIF"


def _build_audio_bed_clipitem_xml(
    *,
    item_id: str,
    file_id: str,
    name: str,
    path_url: str,
    duration_frames: int,
    start_frame: int,
    end_frame: int,
    in_frame: int,
    out_frame: int,
    master_comment: str,
) -> str:
    return "\n".join(
        [
            f'          <clipitem id="{xml_escape(item_id)}">',
            f"            <name>{xml_escape(name)}</name>",
            f"            <duration>{duration_frames}</duration>",
            "            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
            f"            <start>{start_frame}</start>",
            f"            <end>{end_frame}</end>",
            f"            <in>{in_frame}</in>",
            f"            <out>{out_frame}</out>",
            f"            <comments><mastercomment1>{xml_escape(master_comment)}</mastercomment1></comments>",
            f'            <file id="{xml_escape(file_id)}">',
            f"              <name>{xml_escape(name)}</name>",
            f"              <pathurl>{xml_escape(path_url)}</pathurl>",
            "              <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
            f"              <duration>{duration_frames}</duration>",
            "              <media>",
            "                <audio>",
            "                  <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>",
            "                  <channelcount>2</channelcount>",
            "                </audio>",
            "              </media>",
            "            </file>",
            "            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>",
            "          </clipitem>",
        ]
    )


def frames_to_smpte_24(total_frames: int) -> str:
    safe = max(0, int(round(total_frames)))
    ff = safe % 24
    total_sec = safe // 24
    ss = total_sec % 60
    mm = (total_sec // 60) % 60
    hh = total_sec // 3600
    return f"{hh:02d}:{mm:02d}:{ss:02d}:{ff:02d}"


def _resolve_and_validate_premiere_probe(
    clip_id: str,
    verified_clip_probes: Mapping[str, Mapping[str, Any]],
    video_spec_override: Mapping[str, Any] | None = None,
) -> Mapping[str, Any]:
    probe = verified_clip_probes.get(clip_id)
    if not probe:
        raise PipelineValidationError(
            f"Premiere export blocked: missing verified ffprobe deliverable metadata for clip '{clip_id}'."
        )
    gate = validate_video_ffprobe_spec(
        probe,
        strict_4k_15s_24fps_only=STRICT_4K_15S_24FPS_ONLY,
        video_spec_override=video_spec_override,
    )
    if not gate["valid"]:
        raise PipelineValidationError(
            f"Premiere export blocked for clip '{clip_id}' ({gate['status']}): {' | '.join(gate['errors'])}"
        )
    return probe


def build_premiere_xmeml_xml(
    edl_doc: Mapping[str, Any],
    verified_clip_probes: Mapping[str, Mapping[str, Any]],
    *,
    codec: str = "prores_lt",
    sequence_name: str | None = None,
    clip_media_root_prefix: str | None = None,
    audio_stem_root_prefix: str | None = None,
    video_spec_override: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    if codec not in ("prores_lt", "prores", "h264"):
        raise PipelineValidationError(
            f"Unsupported Premiere codec '{codec}': expected 'prores_lt', 'prores', or 'h264'."
        )
    scene_num = int(edl_doc["sceneNumber"])
    scene_pad3 = f"{scene_num:03d}"
    scene_start_frame = scene_start_frame_at_24fps(scene_num)
    scene_start_tc = frames_to_smpte_24(scene_start_frame)
    codec_tag = (
        "ProRes422LT" if codec == "prores_lt" else ("ProRes422HQ" if codec == "prores" else "H264")
    )
    seq_name = sequence_name or f"SC{scene_pad3}_{codec_tag}_24fps"
    media_prefix = (clip_media_root_prefix or "../03_RAW_15S_4K_ROLLS").rstrip("/")
    stem_prefix = (audio_stem_root_prefix or "../05_AUDIO_STEMS").rstrip("/")

    unique_clips: set[str] = set()
    v1_items: list[str] = []
    v2_items: list[str] = []
    a1_items: list[str] = []
    a2_items: list[str] = []
    markers: list[str] = []
    cursor = 0

    for idx, ev in enumerate(edl_doc.get("events", ())):
        clip_id = str(ev["clipId"])
        probe = _resolve_and_validate_premiere_probe(
            clip_id, verified_clip_probes, video_spec_override
        )
        unique_clips.add(clip_id)
        clamped_in, clamped_out = clamp_premiere_in_out_frames(
            round(float(ev["inSec"]) * 24.0),
            round(float(ev["outSec"]) * 24.0),
            int(probe["nbFrames"]),
        )
        dur_f = max(1, clamped_out - clamped_in)
        start_f = cursor
        end_f = cursor + dur_f
        cursor = end_f

        clip_filename = _rewrite_clip_filename_for_codec(ev.get("clipFile"), clip_id, codec)
        file_id = f"file-{xml_escape(clip_id)}-{idx + 1}"
        file_url = f"{media_prefix}/{xml_escape(clip_filename)}"
        item_name = f"{xml_escape(str(ev['beatId']))}_{xml_escape(clip_id)}"
        is_cutaway = _is_cutaway_track_event(ev)

        file_block = "\n".join(
            [
                f'            <file id="{file_id}">',
                f"              <name>{xml_escape(clip_filename)}</name>",
                f"              <pathurl>{file_url}</pathurl>",
                "              <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
                f"              <duration>{int(probe['nbFrames'])}</duration>",
                "              <media>",
                "                <video>",
                "                  <samplecharacteristics>",
                "                    <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
                f"                    <width>{int(probe['width'])}</width>",
                f"                    <height>{int(probe['height'])}</height>",
                "                    <pixelaspectratio>square</pixelaspectratio>",
                "                  </samplecharacteristics>",
                "                </video>",
                "                <audio>",
                "                  <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>",
                "                  <channelcount>2</channelcount>",
                "                </audio>",
                "              </media>",
                "            </file>",
            ]
        )

        track_tag = "V2_CUTAWAY" if is_cutaway else "V1_PRIMARY"
        master_comment_text = (
            f"track={track_tag} | codec={codec} | mode={ev.get('speechMode')} | sliceRole={ev.get('sliceRole')}"
        )
        v_item_xml = "\n".join(
            [
                f'          <clipitem id="vclip-{idx + 1}">',
                f"            <name>{item_name}</name>",
                f"            <duration>{dur_f}</duration>",
                "            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
                f"            <start>{start_f}</start>",
                f"            <end>{end_f}</end>",
                f"            <in>{clamped_in}</in>",
                f"            <out>{clamped_out}</out>",
                "            <anamorphic>FALSE</anamorphic>",
                "            <pixelaspectratio>square</pixelaspectratio>",
                f"            <comments><mastercomment1>{xml_escape(master_comment_text)}</mastercomment1></comments>",
                file_block,
                "          </clipitem>",
            ]
        )
        if is_cutaway:
            v2_items.append(v_item_xml)
        else:
            v1_items.append(v_item_xml)

        if ev.get("speechMode") != "offscreen_voiceover":
            a1_items.append(
                "\n".join(
                    [
                        f'          <clipitem id="a1-dlg-{idx + 1}">',
                        f"            <name>{item_name}_A1_DIALOGUE</name>",
                        f"            <duration>{dur_f}</duration>",
                        "            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
                        f"            <start>{start_f}</start>",
                        f"            <end>{end_f}</end>",
                        f"            <in>{clamped_in}</in>",
                        f"            <out>{clamped_out}</out>",
                        f'            <file id="{file_id}" />',
                        "            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>",
                        "          </clipitem>",
                    ]
                )
            )
        else:
            speaker_slug = re.sub(r"[^A-Za-z0-9_-]+", "_", str(ev.get("speakerId") or "narrator"))
            vo_stem_name = f"SC{scene_pad3}_{speaker_slug}_VO.wav"
            a2_items.append(
                _build_audio_bed_clipitem_xml(
                    item_id=f"a2-vo-{idx + 1}",
                    file_id=f"file-vo-{scene_pad3}-{speaker_slug}-{idx + 1}",
                    name=f"{vo_stem_name} ({ev['beatId']})",
                    path_url=f"{stem_prefix}/{vo_stem_name}",
                    duration_frames=dur_f,
                    start_frame=start_f,
                    end_frame=end_f,
                    in_frame=0,
                    out_frame=dur_f,
                    master_comment=f"A2_VO | speaker={speaker_slug} | beat={ev['beatId']}",
                )
            )

        marker_label = f"{ev['beatId']} ({ev['sliceRole']})"
        marker_comment = str(ev.get("spokenLine") or ev.get("threeStageArc") or clip_id)
        markers.append(
            "\n".join(
                [
                    "      <marker>",
                    f"        <name>{xml_escape(marker_label)}</name>",
                    f"        <comment>{xml_escape(marker_comment)}</comment>",
                    f"        <in>{start_f}</in>",
                    f"        <out>{end_f}</out>",
                    "      </marker>",
                ]
            )
        )

    scene_dur_frames = max(1, cursor)
    a3_room_tone = _build_audio_bed_clipitem_xml(
        item_id=f"a3-roomtone-sc{scene_pad3}",
        file_id=f"file-a3-roomtone-sc{scene_pad3}",
        name=f"SC{scene_pad3}_room_tone_foley.wav",
        path_url=f"{stem_prefix}/SC{scene_pad3}_room_tone_foley.wav",
        duration_frames=scene_dur_frames,
        start_frame=0,
        end_frame=scene_dur_frames,
        in_frame=0,
        out_frame=scene_dur_frames,
        master_comment="A3_ROOM_TONE_FOLEY",
    )
    a4_music = _build_audio_bed_clipitem_xml(
        item_id=f"a4-music-sc{scene_pad3}",
        file_id=f"file-a4-music-sc{scene_pad3}",
        name=f"SC{scene_pad3}_score_music.wav",
        path_url=f"{stem_prefix}/SC{scene_pad3}_score_music.wav",
        duration_frames=scene_dur_frames,
        start_frame=0,
        end_frame=scene_dur_frames,
        in_frame=0,
        out_frame=scene_dur_frames,
        master_comment="A4_MUSIC_SCORE",
    )

    codec_desc = get_codec_description(codec)
    xml_content = "\n".join(
        [
            '<?xml version="1.0" encoding="UTF-8"?>',
            "<!DOCTYPE xmeml>",
            '<xmeml version="4">',
            f'  <sequence id="seq-scene-{scene_pad3}">',
            f"    <name>{xml_escape(seq_name)}</name>",
            f"    <duration>{cursor}</duration>",
            "    <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
            "    <timecode>",
            "      <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
            f"      <string>{scene_start_tc}</string>",
            f"      <frame>{scene_start_frame}</frame>",
            "      <displayformat>NDF</displayformat>",
            "    </timecode>",
            "    <media>",
            "      <video>",
            "        <format>",
            "          <samplecharacteristics>",
            "            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
            "            <width>3840</width>",
            "            <height>2160</height>",
            "            <anamorphic>FALSE</anamorphic>",
            "            <pixelaspectratio>square</pixelaspectratio>",
            "            <fielddominance>none</fielddominance>",
            f"            <codec><name>{xml_escape(codec_desc)}</name></codec>",
            "          </samplecharacteristics>",
            "        </format>",
            "        <!-- V1: Primary Cuts -->",
            "        <track>",
            *v1_items,
            "        </track>",
            "        <!-- V2: Cutaways & Listener Reactions -->",
            "        <track>",
            *v2_items,
            "        </track>",
            "      </video>",
            "      <audio>",
            "        <format>",
            "          <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>",
            "        </format>",
            "        <!-- A1: Dialogue -->",
            "        <track>",
            *a1_items,
            "        </track>",
            "        <!-- A2: Voiceover (VO) -->",
            "        <track>",
            *a2_items,
            "        </track>",
            "        <!-- A3: Room Tone / Foley -->",
            "        <track>",
            a3_room_tone,
            "        </track>",
            "        <!-- A4: Music -->",
            "        <track>",
            a4_music,
            "        </track>",
            "      </audio>",
            "    </media>",
            *markers,
            "  </sequence>",
            "</xmeml>",
            "",
        ]
    )
    return {
        "xmlContent": xml_content,
        "verifiedClipCount": len(unique_clips),
        "totalTimelineFrames": cursor,
        "sceneStartFrame": scene_start_frame,
        "sceneStartTimecode": scene_start_tc,
    }


def build_feature_assembly_xmeml_xml(
    scenes: Sequence[Mapping[str, Any]],
    *,
    codec: str = "prores_lt",
    sequence_name: str | None = None,
) -> dict[str, Any]:
    if not scenes:
        raise PipelineValidationError(
            "Feature assembly export blocked: at least one verified scene is required."
        )
    if codec not in ("prores_lt", "prores", "h264"):
        raise PipelineValidationError(f"Unsupported Premiere codec '{codec}'.")

    sorted_scenes = sorted(scenes, key=lambda item: int(item["edlDoc"]["sceneNumber"]))
    seq_name = sequence_name or "The_Me_Inside_of_Me_FEATURE_ASSEMBLY_24fps"
    start_frame_offset = scene_start_frame_at_24fps(1)
    start_tc = frames_to_smpte_24(start_frame_offset)

    unique_clips: set[str] = set()
    v1_items: list[str] = []
    v2_items: list[str] = []
    a1_items: list[str] = []
    a2_items: list[str] = []
    a3_items: list[str] = []
    a4_items: list[str] = []
    markers: list[str] = []

    cursor = 0
    edit_seq = 0
    included_scenes: list[int] = []

    for entry in sorted_scenes:
        edl_doc = entry["edlDoc"]
        probes = entry["verifiedClipProbes"]
        v_override = entry.get("videoSpecOverride")
        s_num = int(edl_doc["sceneNumber"])
        included_scenes.append(s_num)
        s_pad3 = f"{s_num:03d}"
        scene_in_f = cursor
        media_prefix = f"../SC_{s_pad3}/03_RAW_15S_4K_ROLLS"
        stem_prefix = f"../SC_{s_pad3}/05_AUDIO_STEMS"

        for ev in edl_doc.get("events", ()):
            edit_seq += 1
            clip_id = str(ev["clipId"])
            probe = _resolve_and_validate_premiere_probe(clip_id, probes, v_override)
            unique_clips.add(f"SC{s_pad3}:{clip_id}")

            clamped_in, clamped_out = clamp_premiere_in_out_frames(
                round(float(ev["inSec"]) * 24.0),
                round(float(ev["outSec"]) * 24.0),
                int(probe["nbFrames"]),
            )
            dur_f = max(1, clamped_out - clamped_in)
            start_f = cursor
            end_f = cursor + dur_f
            cursor = end_f

            clip_filename = _rewrite_clip_filename_for_codec(ev.get("clipFile"), clip_id, codec)
            file_id = f"file-sc{s_pad3}-{xml_escape(clip_id)}-{edit_seq}"
            file_url = f"{media_prefix}/{xml_escape(clip_filename)}"
            item_name = f"SC{s_pad3}_{xml_escape(str(ev['beatId']))}_{xml_escape(clip_id)}"
            is_cutaway = _is_cutaway_track_event(ev)

            file_block = "\n".join(
                [
                    f'            <file id="{file_id}">',
                    f"              <name>{xml_escape(clip_filename)}</name>",
                    f"              <pathurl>{file_url}</pathurl>",
                    "              <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
                    f"              <duration>{int(probe['nbFrames'])}</duration>",
                    "              <media>",
                    "                <video>",
                    "                  <samplecharacteristics>",
                    "                    <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
                    f"                    <width>{int(probe['width'])}</width>",
                    f"                    <height>{int(probe['height'])}</height>",
                    "                    <pixelaspectratio>square</pixelaspectratio>",
                    "                  </samplecharacteristics>",
                    "                </video>",
                    "                <audio>",
                    "                  <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>",
                    "                  <channelcount>2</channelcount>",
                    "                </audio>",
                    "              </media>",
                    "            </file>",
                ]
            )
            track_tag = "V2_CUTAWAY" if is_cutaway else "V1_PRIMARY"
            v_comment = f"SC{s_pad3} | track={track_tag} | codec={codec}"
            v_item_xml = "\n".join(
                [
                    f'          <clipitem id="vclip-{edit_seq}">',
                    f"            <name>{item_name}</name>",
                    f"            <duration>{dur_f}</duration>",
                    "            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
                    f"            <start>{start_f}</start>",
                    f"            <end>{end_f}</end>",
                    f"            <in>{clamped_in}</in>",
                    f"            <out>{clamped_out}</out>",
                    "            <anamorphic>FALSE</anamorphic>",
                    "            <pixelaspectratio>square</pixelaspectratio>",
                    f"            <comments><mastercomment1>{xml_escape(v_comment)}</mastercomment1></comments>",
                    file_block,
                    "          </clipitem>",
                ]
            )
            if is_cutaway:
                v2_items.append(v_item_xml)
            else:
                v1_items.append(v_item_xml)

            if ev.get("speechMode") != "offscreen_voiceover":
                a1_items.append(
                    "\n".join(
                        [
                            f'          <clipitem id="a1-dlg-{edit_seq}">',
                            f"            <name>{item_name}_A1</name>",
                            f"            <duration>{dur_f}</duration>",
                            "            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
                            f"            <start>{start_f}</start>",
                            f"            <end>{end_f}</end>",
                            f"            <in>{clamped_in}</in>",
                            f"            <out>{clamped_out}</out>",
                            f'            <file id="{file_id}" />',
                            "            <sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack>",
                            "          </clipitem>",
                        ]
                    )
                )
            else:
                speaker_slug = re.sub(r"[^A-Za-z0-9_-]+", "_", str(ev.get("speakerId") or "narrator"))
                vo_stem_name = f"SC{s_pad3}_{speaker_slug}_VO.wav"
                a2_items.append(
                    _build_audio_bed_clipitem_xml(
                        item_id=f"a2-vo-{edit_seq}",
                        file_id=f"file-vo-sc{s_pad3}-{edit_seq}",
                        name=f"{vo_stem_name} ({ev['beatId']})",
                        path_url=f"{stem_prefix}/{vo_stem_name}",
                        duration_frames=dur_f,
                        start_frame=start_f,
                        end_frame=end_f,
                        in_frame=0,
                        out_frame=dur_f,
                        master_comment=f"SC{s_pad3} A2_VO | speaker={speaker_slug}",
                    )
                )

        scene_out_f = cursor
        scene_dur_f = max(1, scene_out_f - scene_in_f)
        a3_items.append(
            _build_audio_bed_clipitem_xml(
                item_id=f"a3-roomtone-sc{s_pad3}",
                file_id=f"file-a3-roomtone-sc{s_pad3}",
                name=f"SC{s_pad3}_room_tone_foley.wav",
                path_url=f"{stem_prefix}/SC{s_pad3}_room_tone_foley.wav",
                duration_frames=scene_dur_f,
                start_frame=scene_in_f,
                end_frame=scene_out_f,
                in_frame=0,
                out_frame=scene_dur_f,
                master_comment=f"SC{s_pad3} A3_ROOM_TONE_FOLEY",
            )
        )
        a4_items.append(
            _build_audio_bed_clipitem_xml(
                item_id=f"a4-music-sc{s_pad3}",
                file_id=f"file-a4-music-sc{s_pad3}",
                name=f"SC{s_pad3}_score_music.wav",
                path_url=f"{stem_prefix}/SC{s_pad3}_score_music.wav",
                duration_frames=scene_dur_f,
                start_frame=scene_in_f,
                end_frame=scene_out_f,
                in_frame=0,
                out_frame=scene_dur_f,
                master_comment=f"SC{s_pad3} A4_MUSIC_SCORE",
            )
        )
        src_tc = frames_to_smpte_24(scene_start_frame_at_24fps(s_num))
        sc_title = str(edl_doc.get("title", ""))
        sc_slug = str(edl_doc.get("slugline", ""))
        markers.append(
            "\n".join(
                [
                    "      <marker>",
                    f"        <name>{xml_escape(f'SC{s_pad3}: {sc_title}')}</name>",
                    f"        <comment>{xml_escape(f'{sc_slug} | Source TC {src_tc}')}</comment>",
                    f"        <in>{scene_in_f}</in>",
                    f"        <out>{scene_out_f}</out>",
                    "      </marker>",
                ]
            )
        )

    codec_desc = get_codec_description(codec)
    xml_content = "\n".join(
        [
            '<?xml version="1.0" encoding="UTF-8"?>',
            "<!DOCTYPE xmeml>",
            '<xmeml version="4">',
            '  <sequence id="seq-feature-assembly">',
            f"    <name>{xml_escape(seq_name)}</name>",
            f"    <duration>{cursor}</duration>",
            "    <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
            "    <timecode>",
            "      <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
            f"      <string>{start_tc}</string>",
            f"      <frame>{start_frame_offset}</frame>",
            "      <displayformat>NDF</displayformat>",
            "    </timecode>",
            "    <media>",
            "      <video>",
            "        <format>",
            "          <samplecharacteristics>",
            "            <rate><timebase>24</timebase><ntsc>FALSE</ntsc></rate>",
            "            <width>3840</width>",
            "            <height>2160</height>",
            "            <anamorphic>FALSE</anamorphic>",
            "            <pixelaspectratio>square</pixelaspectratio>",
            "            <fielddominance>none</fielddominance>",
            f"            <codec><name>{xml_escape(codec_desc)}</name></codec>",
            "          </samplecharacteristics>",
            "        </format>",
            "        <!-- V1: Primary Cuts -->",
            "        <track>",
            *v1_items,
            "        </track>",
            "        <!-- V2: Cutaways & Listener Reactions -->",
            "        <track>",
            *v2_items,
            "        </track>",
            "      </video>",
            "      <audio>",
            "        <format>",
            "          <samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics>",
            "        </format>",
            "        <!-- A1: Dialogue -->",
            "        <track>",
            *a1_items,
            "        </track>",
            "        <!-- A2: Voiceover (VO) -->",
            "        <track>",
            *a2_items,
            "        </track>",
            "        <!-- A3: Room Tone / Foley -->",
            "        <track>",
            *a3_items,
            "        </track>",
            "        <!-- A4: Music -->",
            "        <track>",
            *a4_items,
            "        </track>",
            "      </audio>",
            "    </media>",
            *markers,
            "  </sequence>",
            "</xmeml>",
            "",
        ]
    )
    return {
        "xmlFilename": "FEATURE_ASSEMBLY_24fps.xml",
        "xmlContent": xml_content,
        "codec": codec,
        "includedSceneNumbers": included_scenes,
        "verifiedClipCount": len(unique_clips),
        "totalTimelineFrames": cursor,
        "totalTimelineSec": round(cursor / 24.0, 3),
        "startTimecode": start_tc,
        "premiereProductionName": "The_Me_Inside_of_Me_Production",
        "featureProjectFilename": "00_FEATURE_ASSEMBLY.prproj",
    }


def build_cmx3600_edl_text(edl_doc: Mapping[str, Any], *, codec: str = "prores_lt") -> str:
    scene_num = int(edl_doc["sceneNumber"])
    scene_pad3 = f"{scene_num:03d}"
    lines = [f"TITLE: FLORES_SCENE_{scene_pad3}_4K24", "FCM: NON-DROP FRAME", ""]
    rec_cursor = scene_start_frame_at_24fps(scene_num)
    for idx, ev in enumerate(edl_doc.get("events", ())):
        src_in = round(float(ev["inSec"]) * 24.0)
        src_out = round(float(ev["outSec"]) * 24.0)
        dur = max(1, src_out - src_in)
        rec_in = rec_cursor
        rec_out = rec_cursor + dur
        rec_cursor = rec_out
        reel = re.sub(r"[^A-Za-z0-9]", "", str(ev["clipId"]))[:8].ljust(8)
        clip_label = _rewrite_clip_filename_for_codec(ev.get("clipFile"), str(ev["clipId"]), codec)
        lines.append(
            f"{idx + 1:03d}  {reel} V     C        {frames_to_smpte_24(src_in)} {frames_to_smpte_24(src_out)} {frames_to_smpte_24(rec_in)} {frames_to_smpte_24(rec_out)}"
        )
        lines.append(f"* FROM CLIP NAME: {clip_label}")
        lines.append(
            f"* COMMENT: BEAT={ev['beatId']} ROLE={ev['sliceRole']} MODE={ev['speechMode']}"
        )
    lines.append("")
    return "\n".join(lines)


def build_otio_timeline_json(
    edl_doc: Mapping[str, Any],
    verified_clip_probes: Mapping[str, Mapping[str, Any]],
    *,
    codec: str = "prores_lt",
    video_spec_override: Mapping[str, Any] | None = None,
) -> str:
    scene_num = int(edl_doc["sceneNumber"])
    scene_pad3 = f"{scene_num:03d}"
    start_frame = scene_start_frame_at_24fps(scene_num)
    v1_children: list[dict[str, Any]] = []
    v2_children: list[dict[str, Any]] = []
    a1_children: list[dict[str, Any]] = []
    a2_children: list[dict[str, Any]] = []
    for ev in edl_doc.get("events", ()):
        clip_id = str(ev["clipId"])
        probe = _resolve_and_validate_premiere_probe(
            clip_id, verified_clip_probes, video_spec_override
        )
        c_in, c_out = clamp_premiere_in_out_frames(
            round(float(ev["inSec"]) * 24.0),
            round(float(ev["outSec"]) * 24.0),
            int(probe["nbFrames"]),
        )
        dur_f = max(1, c_out - c_in)
        clip_filename = _rewrite_clip_filename_for_codec(ev.get("clipFile"), clip_id, codec)
        item = {
            "OTIO_SCHEMA": "Clip.2",
            "name": f"{ev['beatId']}_{clip_id}",
            "source_range": {
                "OTIO_SCHEMA": "TimeRange.1",
                "start_time": {"OTIO_SCHEMA": "RationalTime.1", "value": c_in, "rate": 24},
                "duration": {"OTIO_SCHEMA": "RationalTime.1", "value": dur_f, "rate": 24},
            },
            "media_reference": {
                "OTIO_SCHEMA": "ExternalReference.1",
                "target_url": f"../03_RAW_15S_4K_ROLLS/{clip_filename}",
                "available_range": {
                    "OTIO_SCHEMA": "TimeRange.1",
                    "start_time": {"OTIO_SCHEMA": "RationalTime.1", "value": 0, "rate": 24},
                    "duration": {
                        "OTIO_SCHEMA": "RationalTime.1",
                        "value": int(probe["nbFrames"]),
                        "rate": 24,
                    },
                },
            },
            "metadata": {
                "beatId": ev["beatId"],
                "sliceRole": ev["sliceRole"],
                "speechMode": ev["speechMode"],
                "width": int(probe["width"]),
                "height": int(probe["height"]),
                "codec": codec,
            },
        }
        if _is_cutaway_track_event(ev):
            v2_children.append(item)
        else:
            v1_children.append(item)
        if ev.get("speechMode") == "offscreen_voiceover":
            a2_children.append({**item, "name": f"{ev['beatId']}_{clip_id}_A2_VO"})
        else:
            a1_children.append({**item, "name": f"{ev['beatId']}_{clip_id}_A1_DLG"})

    doc = {
        "OTIO_SCHEMA": "Timeline.1",
        "name": f"SC{scene_pad3}_Premiere_Timeline_24fps",
        "global_start_time": {"OTIO_SCHEMA": "RationalTime.1", "value": start_frame, "rate": 24},
        "tracks": {
            "OTIO_SCHEMA": "Stack.1",
            "name": "tracks",
            "children": [
                {"OTIO_SCHEMA": "Track.1", "name": "V1", "kind": "Video", "children": v1_children},
                {"OTIO_SCHEMA": "Track.1", "name": "V2", "kind": "Video", "children": v2_children},
                {"OTIO_SCHEMA": "Track.1", "name": "A1", "kind": "Audio", "children": a1_children},
                {"OTIO_SCHEMA": "Track.1", "name": "A2", "kind": "Audio", "children": a2_children},
            ],
        },
    }
    return json.dumps(doc, indent=2) + "\n"


def build_premiere_markers_csv(edl_doc: Mapping[str, Any]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf, lineterminator="\n")
    writer.writerow(["Marker Name", "Description", "In", "Out", "Duration", "Marker Type"])
    cursor = scene_start_frame_at_24fps(int(edl_doc["sceneNumber"]))
    for ev in edl_doc.get("events", ()):
        dur_f = max(1, round((float(ev["outSec"]) - float(ev["inSec"])) * 24.0))
        in_tc = frames_to_smpte_24(cursor)
        out_tc = frames_to_smpte_24(cursor + dur_f)
        dur_tc = frames_to_smpte_24(dur_f)
        cursor += dur_f
        desc = str(ev.get("spokenLine") or ev.get("threeStageArc") or f"{ev['sliceRole']} ({ev['clipId']})")
        m_type = "Green" if ev.get("speechMode") == "onscreen_lip_sync" else "Comment"
        writer.writerow([f"{ev['beatId']} · {ev['sliceRole']}", desc, in_tc, out_tc, dur_tc, m_type])
    return buf.getvalue()


def compile_premiere_package(
    edl_doc: Mapping[str, Any],
    verified_clip_probes: Mapping[str, Mapping[str, Any]],
    *,
    codec: str = "prores_lt",
    clip_media_root_prefix: str | None = None,
    audio_stem_root_prefix: str | None = None,
    video_spec_override: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    scene_num = int(edl_doc["sceneNumber"])
    scene_pad3 = f"{scene_num:03d}"
    xmeml = build_premiere_xmeml_xml(
        edl_doc,
        verified_clip_probes,
        codec=codec,
        clip_media_root_prefix=clip_media_root_prefix,
        audio_stem_root_prefix=audio_stem_root_prefix,
        video_spec_override=video_spec_override,
    )
    return {
        "sceneNumber": scene_num,
        "codec": codec,
        "xmlFilename": f"SC{scene_pad3}_Premiere_Timeline_24fps.xml",
        "xmlContent": xmeml["xmlContent"],
        "edlFilename": f"SC{scene_pad3}_CMX3600.edl",
        "edlContent": build_cmx3600_edl_text(edl_doc, codec=codec),
        "otioFilename": f"SC{scene_pad3}_Premiere.otio",
        "otioContent": build_otio_timeline_json(
            edl_doc, verified_clip_probes, codec=codec, video_spec_override=video_spec_override
        ),
        "markersCsvFilename": f"SC{scene_pad3}_Premiere_Markers.csv",
        "markersCsvContent": build_premiere_markers_csv(edl_doc),
        "verifiedClipCount": xmeml["verifiedClipCount"],
        "totalTimelineFrames": xmeml["totalTimelineFrames"],
        "totalTimelineSec": round(xmeml["totalTimelineFrames"] / 24.0, 3),
        "sceneStartFrame": xmeml["sceneStartFrame"],
        "sceneStartTimecode": xmeml["sceneStartTimecode"],
        "premiereProduction": {
            "productionName": "The_Me_Inside_of_Me_Production",
            "sceneProjectFilename": f"SC{scene_pad3}.prproj",
            "featureProjectFilename": "00_FEATURE_ASSEMBLY.prproj",
            "usesXmemlOverBinaryPrproj": True,
            "driveStreamMode": "STREAM_FILES_NEVER_MIRROR",
            "sceneStartTimecode": xmeml["sceneStartTimecode"],
            "sceneStartFrame": xmeml["sceneStartFrame"],
            "trackMapping": LOCKED_PREMIERE_TRACK_MAPPING,
        },
    }


# ---------------------------------------------------------------------------
# Manifest Builders, Self-Test & CLI Entrypoint
# ---------------------------------------------------------------------------


def build_scene_manifest_dict(
    scene_query: int | str,
    *,
    allow_cut_ins: bool = False,
    plan_mode: PlanMode | str | None = None,
) -> dict[str, Any]:
    scene = resolve_screenplay_scene(scene_query)
    loc = MASTER_LOCATION_BIBLE[scene.location_key]
    default_mode = resolve_default_plan_mode(scene)
    effective_mode = (
        (
            plan_mode
            if isinstance(plan_mode, PlanMode)
            else PlanMode(str(plan_mode).strip().upper())
        )
        if plan_mode is not None
        else default_mode
    )
    cuts = compile_scene_shot_list(
        scene.scene_number, allow_cut_ins=allow_cut_ins, plan_mode=effective_mode
    )
    rules = AnimationRulesConfig(allow_cut_ins=allow_cut_ins)
    audit = audit_scene_continuity(cuts)
    coverage_reels = (
        compile_scene_coverage_reels_and_edl(scene.scene_number, allow_cut_ins=allow_cut_ins)
        if effective_mode == PlanMode.COVERAGE_REELS
        else None
    )

    compiled_cuts: list[dict[str, Any]] = []
    for cut in cuts:
        prompt = compile_15s_cut_prompt(cut, [cut.single_keyframe_ref], rules)
        compiled_cuts.append(
            {
                "cut_id": cut.cut_id,
                "label": cut.label,
                "shot_scale": _normalize_scale(cut.shot_scale).value,
                "composition": cut.composition,
                "framing_lens": cut.framing_lens,
                "speech_mode": _normalize_speech_mode(cut.speech_mode).value,
                "spoken_line": cut.spoken_line,
                "voice_profile_id": cut.voice_profile_id,
                "single_keyframe_ref": cut.single_keyframe_ref,
                "canonical_room_ref": cut.canonical_room_ref,
                "character_look_refs": list(cut.character_look_refs),
                "canonical_prop_refs": list(cut.canonical_prop_refs),
                "cutaway_tier": _normalize_cutaway_tier(cut.cutaway_tier).value,
                "say_see_trigger": cut.say_see_trigger,
                "bridge_purpose": cut.bridge_purpose,
                "reference_highlight_ref": cut.reference_highlight_ref,
                "editorial_lens": (
                    cut.editorial_lens.value
                    if isinstance(cut.editorial_lens, EditorialLens)
                    else str(cut.editorial_lens)
                ),
                "reference_files": resolve_cut_reference_files(scene.scene_number, cut),
                "compiled_prompt": prompt,
            }
        )

    pacing_mode = resolve_scene_pacing_mode(scene)
    editorial_lens = resolve_scene_editorial_lens(scene)

    return {
        "pipeline": "Film Production Pipeline for Google AI Studio",
        "version": PIPELINE_VERSION,
        "allow_cut_ins": allow_cut_ins,
        "plan_mode": effective_mode.value,
        "default_plan_mode": default_mode.value,
        "scene_pacing_mode": pacing_mode.value,
        "editorial_lens": editorial_lens.value,
        "scene_number": scene.scene_number,
        "act": scene.act,
        "pages": scene.pages,
        "era": scene.era,
        "slugline": scene.slugline,
        "title": scene.title,
        "location": asdict(loc),
        "continuity_audit": audit,
        "cut_count": len(compiled_cuts),
        "edl": coverage_reels["edl"] if coverage_reels else None,
        "cuts": compiled_cuts,
    }


def run_self_test() -> dict[str, Any]:
    if len(SCREENPLAY_135_SCENES) != 135:
        raise PipelineValidationError("Expected 135 scenes")
    total_cuts = 0
    coverage_reels_scenes = 0
    for scene_num in range(1, 136):
        cuts = compile_scene_shot_list(scene_num, allow_cut_ins=False)
        audit = audit_scene_continuity(cuts)
        if audit["scale_step_warnings"]:
            raise PipelineValidationError(f"Scale step collision in scene {scene_num}: {audit['scale_step_warnings']}")
        if audit["voice_profile_warnings"]:
            raise PipelineValidationError(f"Voice profile warning in scene {scene_num}: {audit['voice_profile_warnings']}")
        for cut in cuts:
            scale = _normalize_scale(cut.shot_scale)
            if scale not in ALLOWED_NON_CUTIN_SCALES:
                raise PipelineValidationError(f"Cut-in scale leaked in {cut.cut_id}")
            if cut.composition == "tactile_insert":
                raise PipelineValidationError(f"Tactile insert leaked in {cut.cut_id}")
            prompt = compile_15s_cut_prompt(cut, [cut.single_keyframe_ref])
            if not prompt.startswith("15-second"):
                raise PipelineValidationError(f"Bad prompt header in {cut.cut_id}")
            if cut.character_look_refs and prompt.count("Cast visuals:") != 1:
                raise PipelineValidationError(f"Cast visuals repeated in {cut.cut_id}")
        total_cuts += len(cuts)

        sc_spec = resolve_screenplay_scene(scene_num)
        if resolve_default_plan_mode(sc_spec) == PlanMode.COVERAGE_REELS:
            coverage_reels_scenes += 1
            reels_bundle = compile_scene_coverage_reels_and_edl(scene_num, allow_cut_ins=False)
            if len(reels_bundle["character_reels"]) < 2:
                raise PipelineValidationError(f"Expected >= 2 character reels in scene {scene_num}")
            for r_cut in reels_bundle["all_reel_cuts"]:
                r_prompt = compile_15s_cut_prompt(r_cut, [r_cut.single_keyframe_ref])
                if not r_prompt.startswith("15-second"):
                    raise PipelineValidationError(f"Bad reel prompt header in {r_cut.cut_id}")
            for ev in reels_bundle["edl"]["events"]:
                if abs(ev["inSec"] * 24 - round(ev["inSec"] * 24)) >= 1e-4:
                    raise PipelineValidationError(f"Non-1/24s inSec in {ev['beatId']}")
                if abs(ev["outSec"] * 24 - round(ev["outSec"] * 24)) >= 1e-4:
                    raise PipelineValidationError(f"Non-1/24s outSec in {ev['beatId']}")
                if ev["handleHeadFrames"] < 6 or ev["handleTailFrames"] < 6:
                    raise PipelineValidationError(f"Missing 6-12f handle in {ev['beatId']}")

    # Verify v1.3.1 Scene Pacing Bounds (Scenes 14/15 CRISIS_MONTAGE, Scene 18 CONTEMPLATIVE_HOLD, Scene 30 STANDARD_DIALOGUE)
    for crisis_num in (14, 15):
        crisis_edl = compile_scene_coverage_reels_and_edl(crisis_num)["edl"]
        if crisis_edl["scenePacingMode"] != ScenePacingMode.CRISIS_MONTAGE.value:
            raise PipelineValidationError(f"Scene {crisis_num} expected CRISIS_MONTAGE")
        for ev in crisis_edl["events"]:
            if not (1.5 - 1e-4 <= ev["durationSec"] <= 3.5 + 1e-4):
                raise PipelineValidationError(
                    f"Scene {crisis_num} event {ev['beatId']} duration {ev['durationSec']}s outside 1.5s-3.5s"
                )

    hold_edl = compile_scene_coverage_reels_and_edl(18)["edl"]
    if hold_edl["scenePacingMode"] != ScenePacingMode.CONTEMPLATIVE_HOLD.value:
        raise PipelineValidationError("Scene 18 expected CONTEMPLATIVE_HOLD")
    for ev in hold_edl["events"]:
        if not (8.0 - 1e-4 <= ev["durationSec"] <= 14.5 + 1e-4):
            raise PipelineValidationError(
                f"Scene 18 event {ev['beatId']} duration {ev['durationSec']}s outside 8.0s-14.5s"
            )

    s30_edl = compile_scene_coverage_reels_and_edl(30)["edl"]
    for ev in s30_edl["events"]:
        if not (2.5 - 1e-4 <= ev["durationSec"] <= 6.5 + 1e-4):
            raise PipelineValidationError(
                f"Scene 30 event {ev['beatId']} duration {ev['durationSec']}s outside 2.5s-6.5s"
            )

    # Verify Empty-Chair POV & Completed-Movement guards fire on invalid specs
    bad_chair = CutAnimationSpec(
        cut_id="TEST-CHAIR",
        label="Bad Empty Desk Chair POV",
        single_keyframe_ref="kf-test",
        action_prompt="Locked medium window shot showing the empty desk chair beside the drafting table.",
        framing_lens="35mm",
        shot_scale=ShotScale.MEDIUM,
        character_look_refs=(),
    )
    chair_blocked = False
    try:
        compile_15s_cut_prompt(bad_chair, ["kf-test"])
    except PipelineValidationError:
        chair_blocked = True
    if not chair_blocked:
        raise PipelineValidationError("Empty-Chair POV Continuity Guard failed to block exposed empty desk chair.")

    bad_toss = CutAnimationSpec(
        cut_id="TEST-TOSS",
        label="Bad Mid-Air Toss",
        single_keyframe_ref="kf-test",
        action_prompt="Locked medium shot as Freddie tosses a tissue ball into the air.",
        framing_lens="35mm",
        shot_scale=ShotScale.MEDIUM,
        prop_trajectory=PropTrajectoryMode.EXIT_FRAME_CLEAN,
        character_look_refs=("char-freddie-1981-summer",),
    )
    toss_blocked = False
    try:
        compile_15s_cut_prompt(bad_toss, ["kf-test"])
    except PipelineValidationError:
        toss_blocked = True
    if not toss_blocked:
        raise PipelineValidationError("Completed-Movement Physics Guard failed to block truncated mid-air toss.")

    sample_png = build_test_letterboxed_png(320, 180, top_bar=10, bottom_bar=10)
    _, crop_stats = auto_crop_png_letterbox_bars(sample_png, 28)
    if not (crop_stats["cropped"] is True and crop_stats["cropped_height"] == 160):
        raise PipelineValidationError("PNG letterbox auto-crop self-test failed.")

    return {
        "ok": True,
        "version": PIPELINE_VERSION,
        "scenes_verified": 135,
        "compiled_cuts_verified": total_cuts,
        "coverage_reels_scenes_verified": coverage_reels_scenes,
        "editorial_lenses": list(EDITORIAL_REFERENCE_MODELS.keys()),
        "allow_cut_ins_default": False,
    }


def _parse_vo_tracks_spec(spec: str) -> tuple[dict[int, Path], dict[str, Path]]:
    by_index: dict[int, Path] = {}
    by_speaker: dict[str, Path] = {}
    if not spec or not spec.strip():
        return by_index, by_speaker
    for token in spec.split(","):
        item = token.strip()
        if not item:
            continue
        if "=" not in item:
            raise PipelineValidationError(
                f"Malformed --vo-tracks entry {item!r}; expected CLIP_IDX=WAV_PATH or SPEAKER_ID=WAV_PATH."
            )
        key_s, wav_s = item.split("=", 1)
        clean_key = key_s.strip()
        if not clean_key:
            raise PipelineValidationError(f"Empty key in --vo-tracks: {item!r}")
        safe_wav = _validate_safe_fs_path(wav_s.strip(), "vo_track")
        if clean_key.isdigit():
            by_index[int(clean_key)] = safe_wav
        elif re.fullmatch(r"[A-Za-z_][A-Za-z0-9_-]*", clean_key):
            by_speaker[clean_key] = safe_wav
        else:
            raise PipelineValidationError(f"Invalid key in --vo-tracks: {clean_key!r}")
    return by_index, by_speaker


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Film Production Pipeline for Google AI Studio — 135-Scene Locked-2D Compiler & 4K Mastering CLI (v1.4.0)"
    )
    parser.add_argument("--scene", "--compile-scene", dest="scene", default=None, help="Scene number (1..135) or title query")
    parser.add_argument(
        "--plan-mode",
        default=None,
        choices=[m.value for m in PlanMode],
        help="Coverage planning mode: COVERAGE_REELS (per-character 15s reels + 1/24s EDL) or INTERCUT_TIMELINE",
    )
    parser.add_argument("--allow-cut-ins", action="store_true", default=False, help="Opt in to close-up / tactile_insert cut-ins (default: False)")
    parser.add_argument("--export-manifest", "--export-scene-json", dest="export_manifest", default=None, help="Write compiled scene manifest JSON to path")
    parser.add_argument("--export-edl", default=None, help="Write compiled 1/24s Straight-Cut Intercut EDL (edl.json) for --scene to path")
    parser.add_argument("--export-movie-bible", default=None, help="Export full 135-scene movie bible summary JSON to path")
    parser.add_argument("--export-vo-script", default=None, help="Export unified Freddie voice-over cue sheet JSON to path")
    parser.add_argument("--render-scene", type=int, default=None, help="Run live 2-stage google-genai keyframe + 1-ref Veo generation for scene 1..135")
    parser.add_argument("--render-out-dir", default=None, help="Drive root override for --render-scene (defaults to --drive-root or production_drive)")
    parser.add_argument("--cut-id", default=None, help="Optional single cut ID filter for --render-scene")
    parser.add_argument("--edl", default=None, help="Path to edl.json for 1/24s straight-cut 4K 24fps EDL mastering")
    parser.add_argument("--master-clips", nargs="+", default=None, help="Input MP4 clip paths to master into 4K 24fps CFR (or clip search pool for --edl)")
    parser.add_argument("--output", default="scene_master_4k24.mp4", help="Output path for --master-clips / --edl")
    parser.add_argument("--crf", type=int, default=16, help="x264 CRF quality 0..51 (default: 16)")
    parser.add_argument("--preset", default="slow", help="x264 preset (default: slow)")
    parser.add_argument("--cel-cadence", default=CelCadence.TWOS_12IN24.value, choices=[c.value for c in CelCadence])
    parser.add_argument("--motion-tighten", type=float, default=1.0, help="Subtle pacing factor 1.0..1.35 (locked to 1.0 + ONES_24FPS on onscreen_lip_sync)")
    parser.add_argument("--vo-tracks", default="", help="Comma-separated CLIP_IDX=WAV_PATH or SPEAKER_ID=WAV_PATH external VO stems")
    parser.add_argument("--trims", default="", help="Comma-separated CLIP_IDX=START:END 1/24s frame-snapped trims")
    parser.add_argument("--self-test", action="store_true", help="Run 135-scene guardrail, COVERAGE_REELS, & PNG crop self-test")
    parser.add_argument("--status", action="store_true", help="Print SceneAutoResolver + sequential queue status for --scene (or currentSceneNumber)")
    parser.add_argument("--prep", action="store_true", help="Run SceneAutoResolver + checkpoint preflight & update 00_PROJECT_STATE ledgers")
    parser.add_argument("--premiere", action="store_true", help="Export Adobe Premiere Pro XMEML v4 XML (SC<NNN>_Premiere_Timeline_24fps.xml) + CMX3600 EDL + OTIO + Markers CSV for --scene (requires verified 4K/15s/24fps clips)")
    parser.add_argument("--feature-assembly", action="store_true", help="Export gated 00_FEATURE_ASSEMBLY/FEATURE_ASSEMBLY_24fps.xml spanning verified scenes (--scenes 1,2,3)")
    parser.add_argument("--scenes", default=None, help="Comma-separated scene numbers for --feature-assembly (default: auto-detect verified scenes)")
    parser.add_argument("--next-scene", action="store_true", help="Advance currentSceneNumber in 00_PROJECT_STATE ledger after verifying --scene")
    parser.add_argument("--batch-size", type=int, default=None, help="Maximum sequential rolls to queue per batch")
    parser.add_argument("--rolls", default=None, help="Comma-separated roll/cut IDs to include")
    parser.add_argument("--only-roll", action="append", default=[], help="Selectively re-roll a single cut/roll ID without wiping sibling COMPLETED_LOCKED clips")
    parser.add_argument("--resume", action="store_true", default=False, help="Resume sequential batch execution from scene_checkpoint.json")
    parser.add_argument("--codec", default="prores_lt", choices=["prores_lt", "prores", "h264"], help="Premiere timeline target codec profile (default: prores_lt)")
    parser.add_argument("--gcs-bucket", default=None, help="GCS bucket name (defaults to FLORES_GCS_BUCKET)")
    parser.add_argument("--gcs-prefix", default=None, help="GCS key prefix (defaults to FLORES_GCS_PREFIX)")
    parser.add_argument("--drive-root", default=None, help="Google Drive Stream root (defaults to FLORES_DRIVE_ROOT)")

    args = parser.parse_args(list(argv) if argv is not None else None)

    try:
        if args.self_test:
            report = run_self_test()
            print(json.dumps(report, indent=2))
            return 0

        if args.export_vo_script:
            out_vo = _validate_safe_fs_path(args.export_vo_script, "export_vo_script")
            out_vo.parent.mkdir(parents=True, exist_ok=True)
            out_vo.write_text(json.dumps(export_voiceover_script(), indent=2), encoding="utf-8")

        if args.export_movie_bible:
            out_bible = _validate_safe_fs_path(args.export_movie_bible, "export_movie_bible")
            out_bible.parent.mkdir(parents=True, exist_ok=True)
            payload = {
                "pipeline": "Film Production Pipeline for Google AI Studio",
                "version": PIPELINE_VERSION,
                "scene_count": len(SCREENPLAY_135_SCENES),
                "character_count": len(CHARACTER_REFERENCE_BIBLE),
                "location_count": len(MASTER_LOCATION_BIBLE),
                "scenes": [
                    {
                        **asdict(s),
                        "dialogue_mode": s.dialogue_mode.value,
                        "script_beats": [
                            {
                                **asdict(b),
                                "speech_mode": b.speech_mode.value,
                            }
                            for b in s.script_beats
                        ],
                    }
                    for s in SCREENPLAY_135_SCENES
                ],
            }
            out_bible.write_text(json.dumps(payload, indent=2), encoding="utf-8")

        only_rolls_list = list(args.only_roll or ())
        if args.rolls:
            only_rolls_list.extend(r.strip() for r in args.rolls.split(",") if r.strip())

        proto = load_engineering_protocol()
        active_scene_num = (
            resolve_screenplay_scene(args.scene).scene_number
            if args.scene is not None
            else int(proto.get("currentSceneNumber", 3))
        )
        effective_drive_root = args.drive_root or args.render_out_dir

        if args.status or args.prep or args.next_scene:
            routes = build_cloud_drive_storage_routes(
                active_scene_num,
                gcs_bucket=args.gcs_bucket,
                gcs_prefix=args.gcs_prefix,
                drive_root=effective_drive_root,
            )
            ckpt_existing = load_scene_checkpoint(routes["sceneCheckpointFile"])
            plan = plan_sequential_batch_queue(
                active_scene_num,
                existing_checkpoint=ckpt_existing,
                only_rolls=only_rolls_list,
                batch_size=args.batch_size,
                max_video_concurrency=1,
                allow_cut_ins=bool(args.allow_cut_ins),
                plan_mode=args.plan_mode,
                gcs_bucket=args.gcs_bucket,
                gcs_prefix=args.gcs_prefix,
                drive_root=effective_drive_root,
            )
            if args.prep:
                ckpt_to_save = ckpt_existing or create_initial_scene_checkpoint(active_scene_num)
                save_scene_checkpoint(routes["sceneCheckpointFile"], ckpt_to_save)
                record_project_state_ledgers(
                    routes,
                    checkpoint=ckpt_to_save,
                    total_rolls=len(plan["assetResolution"]["linearQueueCutIds"]),
                )
            elif args.next_scene:
                nxt = min(135, active_scene_num + 1)
                ledgers = record_project_state_ledgers(routes)
                st_path = Path(ledgers["productionStateFile"])
                st_doc = json.loads(st_path.read_text(encoding="utf-8"))
                st_doc["currentSceneNumber"] = nxt
                st_doc["updatedAtUtc"] = _utc_now_iso()
                st_path.write_text(json.dumps(st_doc, indent=2) + "\n", encoding="utf-8")
                plan["nextSceneNumber"] = nxt
            print(json.dumps(plan, indent=2))
            return 0

        if args.premiere:
            routes = build_cloud_drive_storage_routes(
                active_scene_num,
                gcs_bucket=args.gcs_bucket,
                gcs_prefix=args.gcs_prefix,
                drive_root=effective_drive_root,
            )
            edl_doc = build_canonical_scene_edl(
                active_scene_num,
                plan_mode=args.plan_mode,
                allow_cut_ins=bool(args.allow_cut_ins),
            )
            probes_by_clip: dict[str, dict[str, Any]] = {}
            for ev in edl_doc["events"]:
                cid = str(ev["clipId"])
                if cid in probes_by_clip:
                    continue
                search_dirs = [Path(routes["rawRollsDir"])]
                if args.render_out_dir:
                    search_dirs.append(
                        Path(args.render_out_dir) / routes["scFolder"] / "03_RAW_15S_4K_ROLLS"
                    )
                for base_dir in search_dirs:
                    for ext in (".mov", ".mp4"):
                        cand = base_dir / f"{cid}{ext}"
                        if cand.is_file():
                            probes_by_clip[cid] = probe_video_ffprobe_metadata(cand)
                            break
                    if cid in probes_by_clip:
                        break
            pkg = compile_premiere_package(
                edl_doc,
                probes_by_clip,
                codec=args.codec,
            )
            prem_dir = Path(routes["scPremiereDir"])
            prem_dir.mkdir(parents=True, exist_ok=True)
            (prem_dir / pkg["xmlFilename"]).write_text(pkg["xmlContent"], encoding="utf-8")
            (prem_dir / pkg["edlFilename"]).write_text(pkg["edlContent"], encoding="utf-8")
            (prem_dir / pkg["otioFilename"]).write_text(pkg["otioContent"], encoding="utf-8")
            (prem_dir / pkg["markersCsvFilename"]).write_text(pkg["markersCsvContent"], encoding="utf-8")
            print(
                json.dumps(
                    {
                        "ok": True,
                        "sceneNumber": active_scene_num,
                        "planMode": edl_doc["planMode"],
                        "codec": args.codec,
                        "premiereDir": str(prem_dir),
                        "premiereProduction": pkg["premiereProduction"],
                        "files": [
                            pkg["xmlFilename"],
                            pkg["edlFilename"],
                            pkg["otioFilename"],
                            pkg["markersCsvFilename"],
                        ],
                        "verifiedClipCount": pkg["verifiedClipCount"],
                        "totalTimelineFrames": pkg["totalTimelineFrames"],
                    },
                    indent=2,
                )
            )
            return 0

        if args.feature_assembly:
            target_scenes = (
                [int(s.strip()) for s in args.scenes.split(",") if s.strip()]
                if args.scenes
                else [active_scene_num]
            )
            assembly_entries: list[dict[str, Any]] = []
            assembly_routes: dict[str, Any] | None = None
            for s_num in target_scenes:
                routes = build_cloud_drive_storage_routes(
                    s_num,
                    gcs_bucket=args.gcs_bucket,
                    gcs_prefix=args.gcs_prefix,
                    drive_root=effective_drive_root,
                )
                if assembly_routes is None:
                    assembly_routes = routes
                edl_doc = build_canonical_scene_edl(
                    s_num,
                    plan_mode=args.plan_mode,
                    allow_cut_ins=bool(args.allow_cut_ins),
                )
                probes_by_clip: dict[str, dict[str, Any]] = {}
                for ev in edl_doc["events"]:
                    cid = str(ev["clipId"])
                    if cid in probes_by_clip:
                        continue
                    search_dirs = [Path(routes["rawRollsDir"])]
                    if args.render_out_dir:
                        search_dirs.append(
                            Path(args.render_out_dir) / routes["scFolder"] / "03_RAW_15S_4K_ROLLS"
                        )
                    for base_dir in search_dirs:
                        for ext in (".mov", ".mp4"):
                            cand = base_dir / f"{cid}{ext}"
                            if cand.is_file():
                                probes_by_clip[cid] = probe_video_ffprobe_metadata(cand)
                                break
                        if cid in probes_by_clip:
                            break
                assembly_entries.append({"edlDoc": edl_doc, "verifiedClipProbes": probes_by_clip})
            assert assembly_routes is not None
            res_asm = build_feature_assembly_xmeml_xml(assembly_entries, codec=args.codec)
            asm_dir = Path(assembly_routes["featureAssemblyDir"])
            asm_dir.mkdir(parents=True, exist_ok=True)
            out_asm = asm_dir / res_asm["xmlFilename"]
            out_asm.write_text(res_asm["xmlContent"], encoding="utf-8")
            print(
                json.dumps(
                    {
                        "ok": True,
                        "featureAssemblyXmlFile": str(out_asm),
                        "codec": args.codec,
                        "includedSceneNumbers": res_asm["includedSceneNumbers"],
                        "verifiedClipCount": res_asm["verifiedClipCount"],
                        "totalTimelineFrames": res_asm["totalTimelineFrames"],
                    },
                    indent=2,
                )
            )
            return 0

        if args.scene is not None and args.render_scene is None:
            if args.export_edl:
                out_edl = _validate_safe_fs_path(args.export_edl, "export_edl")
                out_edl.parent.mkdir(parents=True, exist_ok=True)
                edl_doc = build_canonical_scene_edl(
                    args.scene,
                    plan_mode=args.plan_mode,
                    allow_cut_ins=bool(args.allow_cut_ins),
                )
                out_edl.write_text(json.dumps(edl_doc, indent=2), encoding="utf-8")

            manifest = build_scene_manifest_dict(
                args.scene,
                allow_cut_ins=bool(args.allow_cut_ins),
                plan_mode=args.plan_mode,
            )
            if args.export_manifest:
                out_man = _validate_safe_fs_path(args.export_manifest, "export_manifest")
                out_man.parent.mkdir(parents=True, exist_ok=True)
                out_man.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
            elif not args.export_edl:
                print(json.dumps(manifest, indent=2))

        if args.render_scene is not None:
            out_dir = (
                _validate_safe_fs_path(effective_drive_root, "drive_root")
                if effective_drive_root
                else None
            )
            effective_cut_filter = args.cut_id or (only_rolls_list[0] if len(only_rolls_list) == 1 else None)
            render_report = render_scene_two_stage_genai(
                args.render_scene,
                out_dir,
                allow_cut_ins=bool(args.allow_cut_ins),
                cut_filter=effective_cut_filter,
                only_rolls=only_rolls_list or None,
                batch_size=args.batch_size,
                resume=bool(args.resume),
                plan_mode=args.plan_mode,
                codec=args.codec,
                gcs_bucket=args.gcs_bucket,
                gcs_prefix=args.gcs_prefix,
                drive_root=out_dir,
            )
            print(json.dumps(render_report, indent=2))
            if render_report.get("halted_on_failure"):
                return 1

        if args.edl:
            vo_by_idx, vo_by_speaker = _parse_vo_tracks_spec(args.vo_tracks)
            report = master_animated_clips_to_4k_24fps(
                args.master_clips or (),
                args.output,
                crf=args.crf,
                preset=args.preset,
                cel_cadence=CelCadence(args.cel_cadence),
                motion_tighten_factor=args.motion_tighten,
                vo_tracks_by_clip_index=vo_by_idx,
                vo_tracks_by_speaker=vo_by_speaker,
                edl=args.edl,
            )
            print(json.dumps(report, indent=2))
        elif args.master_clips:
            vo_by_idx, _ = _parse_vo_tracks_spec(args.vo_tracks)
            trims_map = parse_trims_spec(args.trims)
            report = master_animated_clips_to_4k_24fps(
                args.master_clips,
                args.output,
                crf=args.crf,
                preset=args.preset,
                cel_cadence=CelCadence(args.cel_cadence),
                motion_tighten_factor=args.motion_tighten,
                vo_tracks_by_clip_index=vo_by_idx,
                trims_by_clip_index=trims_map,
            )
            print(json.dumps(report, indent=2))

        return 0
    except PipelineValidationError as exc:
        print(f"PipelineValidationError: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
