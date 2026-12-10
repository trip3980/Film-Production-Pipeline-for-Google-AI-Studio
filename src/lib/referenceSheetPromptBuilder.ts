import { craftAiCore, Type } from '../craft/craftAiCore';
import { resolveActiveGeminiApiKey } from './studioSettingsStore';

const NEUTRAL_PLATE_HEX = '#FAF5E8';
const EIGHT_ARM_REQUIRED_ANGLES = [
  'front_neutral',
  'three_quarter_front_left',
  'profile_left',
  'back_rear',
  'three_quarter_back_right',
  'profile_right',
  'hands_and_arms_study',
  'full_body_action_pose',
] as const;
import {
  type ProjectCharacterManifestEntry,
  type ProjectPack,
  type ProjectSceneSheetManifestEntry,
  getVisualStylePresetSpec,
} from '../types/projectPack';
import type { PromptBubble } from '../types/promptBubbles';
import {
  ALL_CATALOG_BUBBLES,
  filmDisciplineToBubble,
  matchFilmDisciplinesForScene,
} from '../services/bubbleCatalog';
import {
  strip2DPaintForBlender,
  stripFlowForbiddenTokens,
} from '../services/dualPromptCompiler';

// ============================================================================
// 100% STATIC UNIVERSAL PDF BUILDER CODE CONSTANTS (FROZEN & NEVER MUTATED BY AI)
// ============================================================================

/**
 * Frozen Universal Character Reference Sheet HTML/WeasyPrint PDF Builder Template.
 * Enforces Letter Landscape (`11mm 14mm 13mm`), `#fcfaf5` archival sheet paper,
 * `#faf5e8` cel-cream `114mm` central turnaround frame, Page-1 `Look Label | Look ID | Category | Scenes | Page`
 * index table (parsed automatically by `ingredientAutoPopulator.ts`), and bottom
 * `Drawing Brief` + `Reference & Continuity Details` continuity boxes.
 */
export const STATIC_CHARACTER_SHEET_PDF_CODE: string = `#!/usr/bin/env python3
"""
Universal Static Character Reference Sheet PDF Builder (100% Frozen Studio Spec).
Generates a multi-page Letter-Landscape PDF whose Page-1 Index Table and #FAF5E8
central 114mm artwork frames auto-slice and auto-wire cleanly in Google Flow Studio.
"""
from pathlib import Path
import html

CHARACTER_SHEET_CSS = """
@page {
  size: letter landscape;
  margin: 11mm 14mm 13mm;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: 'Helvetica Neue', Arial, sans-serif;
  background: #fcfaf5;
  color: #1f1b16;
}
.sheet-page {
  page-break-after: always;
  background: #fcfaf5;
  width: 100%;
}
.sheet-page:last-child { page-break-after: auto; }
.sheet-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  border-bottom: 1.5px solid #2a241d;
  padding-bottom: 2.5mm;
  margin-bottom: 3.5mm;
}
.sheet-title { font-size: 13pt; font-weight: 700; letter-spacing: 0.02em; }
.sheet-meta { font-size: 8.5pt; font-family: 'Courier New', monospace; color: #574e42; }
.index-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.5pt;
  margin-top: 3mm;
}
.index-table th {
  background: #efe9dc;
  border: 1px solid #c8beaa;
  padding: 2mm 2.5mm;
  text-align: left;
  font-weight: 700;
}
.index-table td {
  border: 1px solid #d9d0be;
  padding: 1.8mm 2.5mm;
}
.artwork-frame {
  width: 100%;
  height: 114mm;
  background: #faf5e8;
  border: 1px solid #cbbba0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  margin-bottom: 3.5mm;
}
.artwork-frame img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.spec-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4mm;
}
.spec-box {
  background: #ffffff;
  border: 1px solid #d5cbb8;
  padding: 2.8mm 3.5mm;
  min-height: 29mm;
}
.spec-box h4 {
  margin: 0 0 1.5mm 0;
  font-size: 8.5pt;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #4b4237;
}
.spec-box p {
  margin: 0;
  font-size: 8pt;
  line-height: 1.38;
  color: #26211b;
}
"""

def build_character_reference_pdf(character_title: str, entries: list[dict], output_pdf: str) -> None:
    """
    entries schema (populate from the Dynamic Prompt section above):
      {
        "look_label": "Primary Summer Wardrobe",
        "look_id": "look-character-01",
        "category": "Character Turnaround",  # or "Character Prop"
        "scenes": "1-12, 18",
        "image_path": "renders/look-character-01.png",
        "drawing_brief": "Single-character 8-angle turnaround on solid #FAF5E8...",
        "continuity_details": "Exact collar, wrist, footwear, and negative surface locks..."
      }
    """
    rows_html = []
    pages_html = []

    for idx, item in enumerate(entries, start=2):
        rows_html.append(
            f"<tr>"
            f"<td>{html.escape(item['look_label'])}</td>"
            f"<td>{html.escape(item['look_id'])}</td>"
            f"<td>{html.escape(item.get('category', 'Character'))}</td>"
            f"<td>Scenes {html.escape(str(item['scenes']))}</td>"
            f"<td>{idx}</td>"
            f"</tr>"
        )
        img_uri = Path(item["image_path"]).resolve().as_uri()
        pages_html.append(
            f"<section class='sheet-page'>"
            f"<div class='sheet-header'>"
            f"<div class='sheet-title'>{html.escape(character_title)} — {html.escape(item['look_label'])}</div>"
            f"<div class='sheet-meta'>{html.escape(item['look_id'])} | Scenes {html.escape(str(item['scenes']))} | Page {idx}</div>"
            f"</div>"
            f"<div class='artwork-frame'><img src='{img_uri}' alt='{html.escape(item['look_id'])}' /></div>"
            f"<div class='spec-grid'>"
            f"<div class='spec-box'><h4>Drawing Brief</h4><p>{html.escape(item['drawing_brief'])}</p></div>"
            f"<div class='spec-box'><h4>Reference &amp; Continuity Details</h4><p>{html.escape(item['continuity_details'])}</p></div>"
            f"</div>"
            f"</section>"
        )

    index_page = (
        f"<section class='sheet-page'>"
        f"<div class='sheet-header'>"
        f"<div class='sheet-title'>{html.escape(character_title)} — Master Look &amp; Prop Index</div>"
        f"<div class='sheet-meta'>Page 1 Index | Auto-Parsed by Google Flow Studio</div>"
        f"</div>"
        f"<table class='index-table'>"
        f"<thead><tr><th>Look Label</th><th>Look ID</th><th>Category</th><th>Scenes</th><th>Page</th></tr></thead>"
        f"<tbody>{''.join(rows_html)}</tbody>"
        f"</table>"
        f"</section>"
    )

    full_html = f"<!DOCTYPE html><html><head><meta charset='utf-8'><style>{CHARACTER_SHEET_CSS}</style></head><body>{index_page}{''.join(pages_html)}</body></html>"
    out_path = Path(output_pdf)
    out_path.with_suffix(".html").write_text(full_html, encoding="utf-8")
    try:
        from weasyprint import HTML
        HTML(string=full_html, base_url=str(Path.cwd())).write_pdf(str(out_path))
    except ImportError:
        print(f"Wrote {out_path.with_suffix('.html')} (install weasyprint or print to Letter Landscape PDF).")
`;

/**
 * Frozen Universal Scene / Location / 360° Wall & Bundled Prop Reference Sheet PDF Builder Template.
 * Includes the static Python Pillow `2x2` 4-wall (`North 0°`, `East 90°`, `South 180°`, `West 270°`)
 * composite helper + Letter-Landscape `#fcfaf5` / `#faf5e8` `114mm` layout and Page-1 index table.
 */
export const STATIC_SCENE_SHEET_PDF_CODE: string = `#!/usr/bin/env python3
"""
Universal Static Scene, 360-Wall & Prop Reference Sheet PDF Builder (100% Frozen Studio Spec).
Includes static Pillow 2x2 4-wall (North 0°, East 90°, South 180°, West 270°) composite stitching
and Page-1 Look Label | Look ID | Category | Scenes | Page auto-wiring index table.
"""
from pathlib import Path
import html

def compose_room_360_2x2_grid(
    north_0_path: str,
    east_90_path: str,
    south_180_path: str,
    west_270_path: str,
    output_path: str,
    canvas_size: tuple[int, int] = (2560, 1440),
    gutter_px: int = 16,
) -> str:
    """
    Stitches 4 separately rendered character-free architectural wall plates
    (North 0°, East 90°, South 180°, West 270°) into a clean 2x2 #FAF5E8 reference plate.
    """
    from PIL import Image

    bg_rgb = (250, 245, 232)  # #FAF5E8 warm archival cel cream
    grid = Image.new("RGB", canvas_size, bg_rgb)
    cell_w = (canvas_size[0] - gutter_px * 3) // 2
    cell_h = (canvas_size[1] - gutter_px * 3) // 2
    quadrants = [
        (north_0_path, (gutter_px, gutter_px)),
        (east_90_path, (gutter_px * 2 + cell_w, gutter_px)),
        (south_180_path, (gutter_px, gutter_px * 2 + cell_h)),
        (west_270_path, (gutter_px * 2 + cell_w, gutter_px * 2 + cell_h)),
    ]
    for img_path, (qx, qy) in quadrants:
        with Image.open(img_path) as wall_img:
            fitted = wall_img.convert("RGB").resize((cell_w, cell_h), Image.Resampling.LANCZOS)
            grid.paste(fitted, (qx, qy))
    Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    grid.save(output_path, format="PNG")
    return output_path

SCENE_SHEET_CSS = """
@page {
  size: letter landscape;
  margin: 11mm 14mm 13mm;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: 'Helvetica Neue', Arial, sans-serif;
  background: #fcfaf5;
  color: #1f1b16;
}
.sheet-page {
  page-break-after: always;
  background: #fcfaf5;
  width: 100%;
}
.sheet-page:last-child { page-break-after: auto; }
.sheet-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  border-bottom: 1.5px solid #2a241d;
  padding-bottom: 2.5mm;
  margin-bottom: 3.5mm;
}
.sheet-title { font-size: 13pt; font-weight: 700; letter-spacing: 0.02em; }
.sheet-meta { font-size: 8.5pt; font-family: 'Courier New', monospace; color: #574e42; }
.index-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.5pt;
  margin-top: 3mm;
}
.index-table th {
  background: #efe9dc;
  border: 1px solid #c8beaa;
  padding: 2mm 2.5mm;
  text-align: left;
  font-weight: 700;
}
.index-table td {
  border: 1px solid #d9d0be;
  padding: 1.8mm 2.5mm;
}
.artwork-frame {
  width: 100%;
  height: 114mm;
  background: #faf5e8;
  border: 1px solid #cbbba0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  margin-bottom: 3.5mm;
}
.artwork-frame img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.spec-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4mm;
}
.spec-box {
  background: #ffffff;
  border: 1px solid #d5cbb8;
  padding: 2.8mm 3.5mm;
  min-height: 29mm;
}
.spec-box h4 {
  margin: 0 0 1.5mm 0;
  font-size: 8.5pt;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #4b4237;
}
.spec-box p {
  margin: 0;
  font-size: 8pt;
  line-height: 1.38;
  color: #26211b;
}
"""

def build_scene_reference_pdf(location_title: str, entries: list[dict], output_pdf: str) -> None:
    """
    entries schema (populate from the Dynamic Scene & 360° Prompt section above):
      {
        "look_label": "Establishing Cutaway / 360 2x2 Wall Plate / Chair-Free Desk POV / Isolated Prop",
        "look_id": "loc-room-01",
        "category": "Scene",  # or "Prop"
        "scenes": "3-8, 24",
        "image_path": "renders/loc-room-01.png",
        "drawing_brief": "Character-free painted environment plate or #FAF5E8 isolated prop...",
        "continuity_details": "Exact door/window count, wallArtBindings, lighting clock, zero humans..."
      }
    """
    rows_html = []
    pages_html = []

    for idx, item in enumerate(entries, start=2):
        rows_html.append(
            f"<tr>"
            f"<td>{html.escape(item['look_label'])}</td>"
            f"<td>{html.escape(item['look_id'])}</td>"
            f"<td>{html.escape(item.get('category', 'Scene'))}</td>"
            f"<td>Scenes {html.escape(str(item['scenes']))}</td>"
            f"<td>{idx}</td>"
            f"</tr>"
        )
        img_uri = Path(item["image_path"]).resolve().as_uri()
        pages_html.append(
            f"<section class='sheet-page'>"
            f"<div class='sheet-header'>"
            f"<div class='sheet-title'>{html.escape(location_title)} — {html.escape(item['look_label'])}</div>"
            f"<div class='sheet-meta'>{html.escape(item['look_id'])} | Scenes {html.escape(str(item['scenes']))} | Page {idx}</div>"
            f"</div>"
            f"<div class='artwork-frame'><img src='{img_uri}' alt='{html.escape(item['look_id'])}' /></div>"
            f"<div class='spec-grid'>"
            f"<div class='spec-box'><h4>Drawing Brief</h4><p>{html.escape(item['drawing_brief'])}</p></div>"
            f"<div class='spec-box'><h4>Reference &amp; Continuity Details</h4><p>{html.escape(item['continuity_details'])}</p></div>"
            f"</div>"
            f"</section>"
        )

    index_page = (
        f"<section class='sheet-page'>"
        f"<div class='sheet-header'>"
        f"<div class='sheet-title'>{html.escape(location_title)} — Master Room, 360° &amp; Prop Index</div>"
        f"<div class='sheet-meta'>Page 1 Index | Auto-Parsed by Google Flow Studio</div>"
        f"</div>"
        f"<table class='index-table'>"
        f"<thead><tr><th>Look Label</th><th>Look ID</th><th>Category</th><th>Scenes</th><th>Page</th></tr></thead>"
        f"<tbody>{''.join(rows_html)}</tbody>"
        f"</table>"
        f"</section>"
    )

    full_html = f"<!DOCTYPE html><html><head><meta charset='utf-8'><style>{SCENE_SHEET_CSS}</style></head><body>{index_page}{''.join(pages_html)}</body></html>"
    out_path = Path(output_pdf)
    out_path.with_suffix(".html").write_text(full_html, encoding="utf-8")
    try:
        from weasyprint import HTML
        HTML(string=full_html, base_url=str(Path.cwd())).write_pdf(str(out_path))
    except ImportError:
        print(f"Wrote {out_path.with_suffix('.html')} (install weasyprint or print to Letter Landscape PDF).")
`;

/**
 * Pure-Artwork 16:9 Google Flow Master PNG Stitcher (`PIL.Image` / Pillow).
 * Supports both:
 *  - 3-Column Human Character Master (`1340x1980` 4-view turnaround | `1052x1980` 2x2 faces | `1240x1980` 8-pose full-arm/hand/wrist panel)
 *  - 3x2 / 2x2 Pure-Artwork Grid Master for Locations, Hero Vehicles, Pets, and Handheld Prop Groups
 * All outputs render on solid `#FAF5E8` (`rgb(250, 245, 232)`) at `3840 x 2160` (`16:9`, `< 10 MB`)
 * with zero text captions, zero `+` cross-hair dividers, zero tables, and zero border lines.
 */
export const STATIC_FLOW_MASTER_16X9_PILLOW_CODE: string = `from pathlib import Path
from PIL import Image


def flatten_to_faf5e8(
    img: Image.Image,
    bg: tuple[int, int, int] = (250, 245, 232),
) -> Image.Image:
    """Flattens any RGBA transparency onto solid matte #FAF5E8 (rgb(250, 245, 232))."""
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        plate = Image.new("RGBA", rgba.size, (*bg, 255))
        return Image.alpha_composite(plate, rgba).convert("RGB")
    return img.convert("RGB")


def _fit_into_rect(
    sheet: Image.Image,
    src_img: Image.Image,
    rect: tuple[int, int, int, int],
    bg: tuple[int, int, int] = (250, 245, 232),
) -> None:
    rx, ry, rw, rh = rect
    rgb = flatten_to_faf5e8(src_img, bg)
    scale = min(rw / max(1, rgb.width), rh / max(1, rgb.height))
    dw = max(1, round(rgb.width * scale))
    dh = max(1, round(rgb.height * scale))
    resized = rgb.resize((dw, dh), Image.Resampling.LANCZOS)
    dx = rx + (rw - dw) // 2
    dy = ry + (rh - dh) // 2
    sheet.paste(resized, (dx, dy))


def compose_character_3col_master_16x9(
    turnaround_path: str,
    faces_2x2_path: str,
    arms_8pose_path: str,
    out_path: str,
    size: tuple[int, int] = (3840, 2160),
    bg: tuple[int, int, int] = (250, 245, 232),
) -> str:
    """
    Composes a Human Character 3-Column 3840x2160 (16:9) Google Flow Master .png on #FAF5E8:
      - Col 1 (x=72,   y=90, w=1340, h=1980): 4-View Full-Body Orthographic Turnaround
      - Col 2 (x=1444, y=90, w=1052, h=1980): 2x2 Facial Busts (ZERO '+' cross-hair dividers)
      - Col 3 (x=2528, y=90, w=1240, h=1980): Outfit/Age/Sleeve/Wrist-Locked 8-Pose Full-Arm & Hand Panel
    Canonical filename: <Character_Name>_<PlateNN>_Sc<ExactSceneRanges>_<Short_Look_Label>_Master.png
    """
    cols_spec = [
        (turnaround_path, (72, 90, 1340, 1980)),
        (faces_2x2_path, (1444, 90, 1052, 1980)),
        (arms_8pose_path, (2528, 90, 1240, 1980)),
    ]

    def _render_scaled(canvas_size: tuple[int, int]) -> Image.Image:
        cw, ch = canvas_size
        sx = cw / 3840.0
        sy = ch / 2160.0
        sheet = Image.new("RGB", (cw, ch), bg)
        for p_str, (rx, ry, rw, rh) in cols_spec:
            p = Path(p_str)
            if not p.exists():
                raise ValueError(f"Missing character column image plate: {p}")
            scaled_rect = (
                round(rx * sx),
                round(ry * sy),
                max(1, round(rw * sx)),
                max(1, round(rh * sy)),
            )
            with Image.open(p) as src:
                _fit_into_rect(sheet, src, scaled_rect, bg)
        return sheet

    target = Path(out_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    master = _render_scaled(size)
    master.save(target, format="PNG", optimize=True)
    if target.stat().st_size > 10 * 1024 * 1024:
        fallback = _render_scaled((3200, 1800))
        fallback.save(target, format="PNG", optimize=True)
    return str(target)


def compose_flow_master_grid_3x2_16x9(
    plate_paths: list[str],
    out_path: str,
    cols: int = 3,
    rows: int = 2,
    size: tuple[int, int] = (3840, 2160),
    bg: tuple[int, int, int] = (250, 245, 232),
) -> str:
    """
    Composes 2-6 pure-artwork angle plates into a single 3840x2160 (16:9) Google Flow Master .png
    on solid #FAF5E8 (rgb(250, 245, 232)) with 32px breathing gutters and ZERO text, '+' cross-hairs, or borders.
    NEVER mix sunny DAY plates and nocturnal NIGHT plates on the same Master sheet:
      - Locations / Vehicles (Day)   -> <Asset>_Day_Master.png
      - Locations / Vehicles (Night) -> <Asset>_Night_Master.png
      - Handheld Prop Groups         -> <Location_Or_Scene>_Sc<Ranges>_Props_Master.png
      - Pets (Day / Nocturnal 10-pose) -> <Pet>_Day_Master.png / <Pet>_Night_Master.png
    """
    valid_paths = [Path(p) for p in plate_paths[: cols * rows] if Path(p).exists()]
    if not valid_paths:
        raise ValueError("compose_flow_master_grid_3x2_16x9 requires at least 1 existing image plate.")

    eff_cols = 2 if len(valid_paths) <= 4 and cols >= 2 else cols
    eff_rows = rows
    gutter = 32

    def _render_sheet(canvas_size: tuple[int, int], g: int) -> Image.Image:
        cw, ch = canvas_size
        sheet = Image.new("RGB", (cw, ch), bg)
        cell_w = max(1, (cw - g * (eff_cols + 1)) // eff_cols)
        cell_h = max(1, (ch - g * (eff_rows + 1)) // eff_rows)
        for idx, img_path in enumerate(valid_paths[: eff_cols * eff_rows]):
            r, c = divmod(idx, eff_cols)
            rect = (g + c * (cell_w + g), g + r * (cell_h + g), cell_w, cell_h)
            with Image.open(img_path) as src:
                _fit_into_rect(sheet, src, rect, bg)
        return sheet

    target = Path(out_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    master = _render_sheet(size, gutter)
    master.save(target, format="PNG", optimize=True)

    # Enforce < 10 MB crisp PNG target for Google Flow Reference Slots
    if target.stat().st_size > 10 * 1024 * 1024:
        fallback = _render_sheet((3200, 1800), 28)
        fallback.save(target, format="PNG", optimize=True)

    return str(target)


def compose_flow_master_grid_16x9(
    plate_paths: list[str],
    out_path: str,
    cols: int = 3,
    rows: int = 2,
    size: tuple[int, int] = (3840, 2160),
    bg: tuple[int, int, int] = (250, 245, 232),
) -> str:
    """Alias for compose_flow_master_grid_3x2_16x9 preserving existing production notebooks."""
    return compose_flow_master_grid_3x2_16x9(
        plate_paths=plate_paths,
        out_path=out_path,
        cols=cols,
        rows=rows,
        size=size,
        bg=bg,
    )
`;

// ============================================================================
// DYNAMIC SCRIPT SCANNER, BUBBLE PROMPT BUILDER & CHAT PROMPT PACKAGE BUILDERS
// ============================================================================

import type {
  BubbleBundledPropItem,
  BubbleRoomPlateItem,
  BubbleWallArtBinding,
  BubbleWallDirection,
  CharacterBubbleDraftState,
  CharacterBubbleLookItem,
  CharacterLookArchetype,
  ReferenceSubjectType,
  SceneBubbleDraftState,
} from '../types/projectPack';

export type {
  BubbleBundledPropItem,
  BubbleRoomPlateItem,
  BubbleWallArtBinding,
  BubbleWallDirection,
  CharacterBubbleDraftState,
  CharacterBubbleLookItem,
  CharacterLookArchetype,
  ReferenceSubjectType,
  SceneBubbleDraftState,
};

export const CHARACTER_WHY_ROLE_PRESETS: ReadonlyArray<string> = [
  'Primary Dialogue Cast',
  'Living-World Motif',
  'Silent Emotional Comfort',
  'Say Dog, See Dog Trigger',
  'Background Business',
];

export const SCENE_WHY_ROLE_PRESETS: ReadonlyArray<string> = [
  'Primary Dramatic Anchor Set',
  '360° 4-Wall Spatial Continuity',
  'Chair-Free Sightline POV',
  'Say Dog, See Dog Hero Props',
  'Nocturnal / Day Lighting Shift',
];

export const ANIMAL_EXPRESSION_SUGGESTIONS: ReadonlyArray<string> = [
  'Alert Ears Forward',
  'Curled Sleeping',
  'Side-Glancing Skeptical',
  'Arching Stretch',
  'Warm Contented Blink',
  'Quiet Observation',
  'Cautious Stalking Crouch',
];

export const HUMAN_EXPRESSION_SUGGESTIONS: ReadonlyArray<string> = [
  'Calm Neutral',
  'Observant Thoughtfulness',
  'Guarded Tension',
  'Warm Gentle Smile',
  'Quiet Resolve',
];

export const ANIMAL_NEGATIVE_LOCK_SUGGESTIONS: ReadonlyArray<string> = [
  'zero anthropomorphism',
  'zero human clothing or hats',
  'exact coat patches across every angle',
  'solid #FAF5E8 matte background',
  'zero extra limbs or extra tails',
];

export const HUMAN_NEGATIVE_LOCK_SUGGESTIONS: ReadonlyArray<string> = [
  'single character per page',
  'solid #FAF5E8 matte background',
  'zero modern digital gadgets',
  'zero legible printed English text',
];

export interface PromptInlineSlot {
  slotId: string;
  label: string;
  value: string;
  category: 'who' | 'when' | 'where' | 'what' | 'objects' | 'why' | 'wall360' | 'pov';
  editableKind?: 'text' | 'why' | 'scenes';
  focusSection:
    | 'who'
    | 'when_where'
    | 'looks'
    | 'objects'
    | 'why'
    | 'walls360'
    | 'wall_art'
    | 'pov';
  itemIndex?: number;
  subField?: string;
}

export type PromptPreviewSegment =
  | { kind: 'text'; text: string }
  | { kind: 'slot'; slot: PromptInlineSlot };

export interface PromptPreviewLine {
  id: string;
  segments: PromptPreviewSegment[];
}

export interface ScannedCharacterAppearanceReport {
  characterKey: string;
  characterName: string;
  sceneNumbers: number[];
  eras: string[];
  timesOfDay: string[];
  looks: ProjectCharacterManifestEntry[];
  characterHeldProps: Array<{
    refId: string;
    handle: `@${string}`;
    label: string;
    visualDescriptor: string;
    sceneNumbers: number[];
  }>;
  keyActionHighlights: string[];
}

export interface ScannedLocationAppearanceReport {
  locationKey: string;
  locationName: string;
  isInterior: boolean;
  intExtSummary: string;
  sceneNumbers: number[];
  eras: string[];
  timesOfDay: string[];
  roomPlates: ProjectSceneSheetManifestEntry[];
  isolatedProps: ProjectSceneSheetManifestEntry[];
  architecturalLightingNotes: string;
  foregroundAnchor: string;
  backgroundAnchor: string;
}

export interface ReferenceSheetChatPromptPackage {
  kind: 'character' | 'scene';
  targetKey: string;
  targetTitle: string;
  sceneNumbers: number[];
  dynamicPromptHalf: string;
  staticPdfCodeHalf: string;
  flowMasterPillowCode: string;
  combinedCopyForChatText: string;
  blenderTurnaroundPrompt: string;
  usedGeminiEnrichment: boolean;
  previewLines?: PromptPreviewLine[];
}

export interface ProjectPropPickCandidate {
  refId: string;
  handle: `@${string}`;
  label: string;
  visualDescriptor: string;
  pdfName: string;
  pdfPage: number;
  sceneNumbers: number[];
}

export function compressSceneRanges(nums: readonly number[]): string {
  const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
  if (sorted.length === 0) return 'Unlinked (Select Scenes Below)';
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      parts.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(', ');
}

export function parseFlexibleSceneRangeInput(
  rawText: string,
  maxSceneNumber = 500,
): number[] {
  const nums = new Set<number>();
  const cleaned = rawText.replace(/\bSC0*(\d+)\b/gi, '$1').replace(/\bScenes?\s*[:#-]?\s*/gi, '');
  const parts = cleaned.split(/[,;\s]+/).filter(Boolean);
  for (const part of parts) {
    const rangeMatch = /^(\d{1,3})\s*[–—-]\s*(\d{1,3})$/.exec(part.trim());
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const low = Math.max(1, Math.min(a, b));
      const high = Math.min(maxSceneNumber, Math.max(a, b));
      for (let n = low; n <= high; n += 1) nums.add(n);
    } else {
      const single = /^(\d{1,3})$/.exec(part.trim());
      if (single) {
        const val = Number(single[1]);
        if (val >= 1 && val <= maxSceneNumber) nums.add(val);
      }
    }
  }
  return Array.from(nums).sort((a, b) => a - b);
}

function extractTimeOfDayToken(slugline: string): string {
  const parts = slugline.split(/\s+-\s+/).map((p) => p.trim());
  const tail = parts[parts.length - 1] ?? 'DAY';
  if (/\b(?:NIGHT|MIDNIGHT|12:28)\b/i.test(tail)) return 'NIGHT';
  if (/\b(?:DAWN|MORNING)\b/i.test(tail)) return 'MORNING / DAWN';
  if (/\b(?:DUSK|EVENING|SUNSET|LATE AFTERNOON)\b/i.test(tail)) return 'DUSK / EVENING';
  return 'DAY';
}

function slugifySlugToken(raw: string, fallback = 'item'): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || fallback;
}

export function sanitizePascalHandle(raw: string, fallback = 'Custom_Asset_01'): `@${string}` {
  const withoutAt = raw.replace(/^@+/, '').trim();
  const parts = withoutAt
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((p) => (/^\d+[a-z]?$/i.test(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)));
  if (parts.length === 0) return `@${fallback}`;
  const joined = parts.join('_');
  const hasSuffix = /_\d+[a-z]?$/i.test(joined);
  return `@${hasSuffix ? joined : `${joined}_01`}` as `@${string}`;
}

function inferSubjectTypeFromMeta(
  characterKey: string,
  name: string,
  descriptor: string,
): ReferenceSubjectType {
  const combined = `${characterKey} ${name} ${descriptor}`.toLowerCase();
  if (
    characterKey.includes('cat') ||
    characterKey.includes('dog') ||
    /\b(?:cat|kitten|calico|tabby|dog|puppy|hound|horse|bird|owl|pet|animal|fox)\b/i.test(combined)
  ) {
    return 'animal';
  }
  if (
    /\b(?:plush|toy|puppet|robot|marionette|vehicle)\b/i.test(combined) &&
    !/\b(?:boy|girl|man|woman|teen|mother|father|sister|brother)\b/i.test(combined)
  ) {
    return 'prop';
  }
  return 'human';
}

function inferDefaultLookArchetype(
  subjectType: ReferenceSubjectType,
  lookId: string,
  label: string,
): CharacterLookArchetype {
  const lower = `${lookId} ${label}`.toLowerCase();
  if (subjectType === 'animal') {
    if (lower.includes('pose') || lower.includes('10-pose') || lower.includes('behavior')) {
      return 'ten_pose_behavior_sheet';
    }
    if (
      lower.includes('night') ||
      lower.includes('nocturnal') ||
      lower.includes('01b') ||
      lower.includes('closeup')
    ) {
      return 'nocturnal_closeup_study';
    }
    return 'turnaround_2x2_faces';
  }
  if (lower.includes('portrait')) return 'framed_portrait_insert';
  if (subjectType === 'prop') return 'turnaround_2x2_faces';
  return 'eight_arm_sleeve_study';
}

function computeSceneFootprintMetadata(
  project: ProjectPack,
  sceneNumbers: readonly number[],
): {
  validScenes: number[];
  eras: string[];
  timesOfDay: string[];
  locationAnchors: string[];
  keyActionHighlights: string[];
} {
  const validSet = new Set<number>();
  for (const n of sceneNumbers) {
    if (Number.isInteger(n) && n >= 1 && n <= project.scenes.length) {
      validSet.add(n);
    }
  }
  const validScenes = Array.from(validSet).sort((a, b) => a - b);
  const matchingScenes = project.scenes.filter((s) => validSet.has(s.sceneNumber));

  const eras = Array.from(new Set(matchingScenes.map((s) => s.era))).filter(Boolean);
  const timesOfDay = Array.from(
    new Set(matchingScenes.map((s) => extractTimeOfDayToken(s.slugline))),
  );
  const locationAnchors = Array.from(
    new Set(
      matchingScenes.map(
        (s) => project.locationsByKey[s.locationKey]?.name ?? s.slugline,
      ),
    ),
  );
  const keyActionHighlights = matchingScenes
    .slice(0, 6)
    .map(
      (s) =>
        `Scene ${s.sceneNumber} (${s.era}, ${extractTimeOfDayToken(s.slugline)}): ${s.stagingActionBeat}`,
    );

  return {
    validScenes,
    eras: eras.length > 0 ? eras : ['Present Timeline'],
    timesOfDay: timesOfDay.length > 0 ? timesOfDay : ['DAY'],
    locationAnchors,
    keyActionHighlights,
  };
}

export function listProjectCharacterTargets(
  project: ProjectPack,
): Array<{ characterKey: string; characterName: string; lookCount: number; sceneCount: number }> {
  const keys = new Set<string>(Object.keys(project.charactersByKey));
  for (const m of project.characterManifest) keys.add(m.characterKey);
  for (const ck of Object.keys(project.bubbleConfigs?.characters ?? {})) keys.add(ck);
  for (const s of project.scenes) {
    for (const ck of s.characterKeys) keys.add(ck);
  }

  return Array.from(keys)
    .map((characterKey) => {
      const bubbleDraft = project.bubbleConfigs?.characters?.[characterKey];
      const spec = project.charactersByKey[characterKey];
      const looks = project.characterManifest.filter((c) => c.characterKey === characterKey);
      const sceneSet = new Set<number>();
      if (bubbleDraft) {
        for (const n of bubbleDraft.sceneNumbers) sceneSet.add(n);
      } else {
        for (const s of project.scenes) {
          if (s.characterKeys.includes(characterKey)) sceneSet.add(s.sceneNumber);
        }
        for (const l of looks) {
          for (const n of l.sceneNumbers) sceneSet.add(n);
        }
      }
      const characterName =
        bubbleDraft?.characterName ??
        spec?.characterName ??
        looks[0]?.characterName ??
        characterKey
          .split('_')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
      return {
        characterKey,
        characterName,
        lookCount: Math.max(1, bubbleDraft?.looks.length ?? looks.length),
        sceneCount: sceneSet.size,
      };
    })
    .sort((a, b) => b.sceneCount - a.sceneCount || a.characterName.localeCompare(b.characterName));
}

export function listProjectLocationTargets(
  project: ProjectPack,
): Array<{ locationKey: string; locationName: string; plateCount: number; sceneCount: number }> {
  const keys = new Set<string>(Object.keys(project.locationsByKey));
  for (const lk of Object.keys(project.bubbleConfigs?.scenes ?? {})) keys.add(lk);
  for (const s of project.scenes) keys.add(s.locationKey);

  return Array.from(keys)
    .map((locationKey) => {
      const bubbleDraft = project.bubbleConfigs?.scenes?.[locationKey];
      const loc = project.locationsByKey[locationKey];
      const sceneNums = bubbleDraft
        ? bubbleDraft.sceneNumbers
        : project.scenes
            .filter((s) => s.locationKey === locationKey)
            .map((s) => s.sceneNumber);
      const plates = project.sceneSheetManifest.filter(
        (m) =>
          m.kind === 'scene' &&
          (m.locationKey === locationKey ||
            m.sceneNumbers.some((n) => sceneNums.includes(n))),
      );
      return {
        locationKey,
        locationName: bubbleDraft?.locationName ?? loc?.name ?? plates[0]?.label ?? locationKey,
        plateCount: Math.max(1, bubbleDraft?.roomPlates.length ?? plates.length),
        sceneCount: sceneNums.length,
      };
    })
    .sort((a, b) => b.sceneCount - a.sceneCount || a.locationName.localeCompare(b.locationName));
}

export function listAllProjectPropPickCandidates(
  project: ProjectPack,
): ProjectPropPickCandidate[] {
  const map = new Map<string, ProjectPropPickCandidate>();
  for (const s of project.sceneSheetManifest) {
    if (s.kind !== 'prop') continue;
    map.set(s.handle, {
      refId: s.refId,
      handle: s.handle,
      label: s.label,
      visualDescriptor: s.visualDescriptor,
      pdfName: s.pdfName,
      pdfPage: s.pdfPage,
      sceneNumbers: [...s.sceneNumbers],
    });
  }
  for (const p of project.customTriggerProps) {
    if (!map.has(p.handle)) {
      map.set(p.handle, {
        refId: p.propId,
        handle: p.handle,
        label: p.label,
        visualDescriptor: p.visualDescriptor,
        pdfName: p.pdfName,
        pdfPage: p.pdfPage,
        sceneNumbers: [...(p.sceneNumbers ?? [])],
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
}

export function listAllWallArtCandidates(
  project: ProjectPack,
): ProjectPropPickCandidate[] {
  const all = listAllProjectPropPickCandidates(project);
  return all.filter((c) =>
    /\b(?:portrait|painting|canvas|photo|photograph|frame|framed|art|sketch|poster)\b/i.test(
      `${c.refId} ${c.handle} ${c.label} ${c.visualDescriptor}`,
    ),
  );
}

export function scanProjectCharacterAppearances(
  project: ProjectPack,
  characterKey: string,
): ScannedCharacterAppearanceReport {
  const charSpec = project.charactersByKey[characterKey];
  const looks = project.characterManifest.filter(
    (c) => c.characterKey === characterKey || c.speakerId === characterKey,
  );
  const matchingScenes = project.scenes.filter(
    (s) =>
      s.characterKeys.includes(characterKey) ||
      looks.some((l) => l.sceneNumbers.includes(s.sceneNumber)),
  );
  const sceneNumbers = matchingScenes.map((s) => s.sceneNumber);
  const eras = Array.from(new Set(matchingScenes.map((s) => s.era)));
  const timesOfDay = Array.from(
    new Set(matchingScenes.map((s) => extractTimeOfDayToken(s.slugline))),
  );

  const propMap = new Map<
    string,
    {
      refId: string;
      handle: `@${string}`;
      label: string;
      visualDescriptor: string;
      sceneNumbers: number[];
    }
  >();

  for (const pSheet of project.sceneSheetManifest) {
    if (pSheet.kind !== 'prop') continue;
    const overlap = pSheet.sceneNumbers.filter((n) => sceneNumbers.includes(n));
    if (overlap.length > 0) {
      propMap.set(pSheet.refId, {
        refId: pSheet.refId,
        handle: pSheet.handle,
        label: pSheet.label,
        visualDescriptor: pSheet.visualDescriptor,
        sceneNumbers: overlap,
      });
    }
  }

  const keyActionHighlights = matchingScenes
    .slice(0, 6)
    .map(
      (s) =>
        `Scene ${s.sceneNumber} (${s.era}, ${extractTimeOfDayToken(s.slugline)}): ${s.stagingActionBeat}`,
    );

  const characterName =
    charSpec?.characterName ??
    looks[0]?.characterName ??
    characterKey
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

  return {
    characterKey,
    characterName,
    sceneNumbers,
    eras: eras.length > 0 ? eras : ['Present Timeline'],
    timesOfDay: timesOfDay.length > 0 ? timesOfDay : ['DAY'],
    looks,
    characterHeldProps: Array.from(propMap.values()).slice(0, 8),
    keyActionHighlights,
  };
}

export function scanProjectLocationAppearances(
  project: ProjectPack,
  locationKey: string,
): ScannedLocationAppearanceReport {
  const locSpec = project.locationsByKey[locationKey];
  const matchingScenes = project.scenes.filter((s) => s.locationKey === locationKey);
  const sceneNumbers = matchingScenes.map((s) => s.sceneNumber);
  const eras = Array.from(new Set(matchingScenes.map((s) => s.era)));
  const timesOfDay = Array.from(
    new Set(matchingScenes.map((s) => extractTimeOfDayToken(s.slugline))),
  );

  const hasInt = matchingScenes.some((s) => /^INT\./i.test(s.slugline));
  const hasExt = matchingScenes.some((s) => /^EXT\./i.test(s.slugline));
  const intExtSummary =
    hasInt && hasExt
      ? 'INT. & EXT.'
      : hasExt
        ? 'EXT.'
        : locSpec?.isInterior === false
          ? 'EXT.'
          : 'INT.';

  const roomPlates = project.sceneSheetManifest.filter(
    (s) =>
      s.kind === 'scene' &&
      (s.locationKey === locationKey || s.sceneNumbers.some((n) => sceneNumbers.includes(n))),
  );

  const locPropIds = new Set<string>(locSpec?.canonicalProps ?? []);
  const isolatedProps = project.sceneSheetManifest.filter(
    (s) =>
      s.kind === 'prop' &&
      (locPropIds.has(s.refId) || s.sceneNumbers.some((n) => sceneNumbers.includes(n))),
  );

  return {
    locationKey,
    locationName: locSpec?.name ?? roomPlates[0]?.label ?? locationKey,
    isInterior: intExtSummary !== 'EXT.',
    intExtSummary,
    sceneNumbers,
    eras: eras.length > 0 ? eras : ['Present Timeline'],
    timesOfDay: timesOfDay.length > 0 ? timesOfDay : ['DAY'],
    roomPlates,
    isolatedProps: isolatedProps.slice(0, 10),
    architecturalLightingNotes:
      locSpec?.architectureAndLighting ??
      roomPlates[0]?.visualDescriptor ??
      'Hand-painted architectural environment plate with consistent door/window geometry and natural key light.',
    foregroundAnchor: locSpec?.foregroundAnchor ?? 'Architectural foreground depth plane',
    backgroundAnchor: locSpec?.backgroundAnchor ?? 'Primary background wall and natural window light',
  };
}

function makeUniqueCharacterKey(project: ProjectPack, baseName: string): string {
  const baseSlug = slugifySlugToken(baseName, 'custom_character').replace(/-/g, '_');
  const existingKeys = new Set<string>([
    ...Object.keys(project.charactersByKey),
    ...project.characterManifest.map((m) => m.characterKey),
    ...Object.keys(project.bubbleConfigs?.characters ?? {}),
  ]);
  if (!existingKeys.has(baseSlug)) return baseSlug;
  let counter = 2;
  while (existingKeys.has(`${baseSlug}_${counter}`)) {
    counter += 1;
  }
  return `${baseSlug}_${counter}`;
}

function makeUniqueLocationKey(project: ProjectPack, baseName: string): string {
  const baseSlug = `loc_${slugifySlugToken(baseName, 'custom_room').replace(/-/g, '_')}`;
  const existingKeys = new Set<string>([
    ...Object.keys(project.locationsByKey),
    ...Object.keys(project.bubbleConfigs?.scenes ?? {}),
  ]);
  if (!existingKeys.has(baseSlug)) return baseSlug;
  let counter = 2;
  while (existingKeys.has(`${baseSlug}_${counter}`)) {
    counter += 1;
  }
  return `${baseSlug}_${counter}`;
}

function mapVisualStylePresetToBubbleId(presetId: ProjectPack['visualStylePreset']): string {
  switch (presetId) {
    case 'MODERN_2D_ANIME':
      return 'style_modern_2d_anime';
    case 'PAINTERLY_CINEMA':
      return 'style_painterly_cinema';
    case 'CUSTOM_LIVE_ACTION_STYLE':
      return 'style_live_action_35mm';
    case 'GHIBLI_1980S_2D_CEL_GOUACHE':
    default:
      return 'style_ghibli_1980s';
  }
}

function findSheetCatalogBubble(id: string): PromptBubble | undefined {
  return ALL_CATALOG_BUBBLES.find((b) => b.id === id);
}

/**
 * Builds baseline `PromptBubble[]` synced with the active 24-Film Discipline Registry,
 * Freddie pre-SC28 watchless vs SC28+ wristwatch chronology, and Flores Family Cat continuity.
 */
export function buildBaselineBubblesForCharacterDraft(
  project: ProjectPack,
  draft: Pick<
    CharacterBubbleDraftState,
    'characterKey' | 'characterName' | 'subjectType' | 'identitySummary' | 'sceneNumbers' | 'timesOfDay' | 'locationAnchors' | 'looks'
  >,
): PromptBubble[] {
  const result: PromptBubble[] = [];
  const seen = new Set<string>();
  const push = (b?: PromptBubble) => {
    if (b && !seen.has(b.id)) {
      seen.add(b.id);
      result.push({ ...b });
    }
  };

  push(findSheetCatalogBubble(mapVisualStylePresetToBubbleId(project.visualStylePreset)));

  const firstScene = draft.sceneNumbers[0] ?? 13;
  const combinedText = [
    draft.characterKey,
    draft.characterName,
    draft.identitySummary,
    ...draft.locationAnchors,
    ...draft.looks.map((l) => `${l.label} ${l.visualDescriptor}`),
  ].join(' ');

  for (const film of matchFilmDisciplinesForScene({
    sceneNumber: firstScene,
    slugline: draft.locationAnchors[0] ?? draft.characterName,
    era: draft.timesOfDay[0] ?? '1981',
    combinedText,
  }).slice(0, 2)) {
    push(filmDisciplineToBubble(film));
  }

  const lowerKey = draft.characterKey.toLowerCase();
  const isFreddie = lowerKey.startsWith('freddie_');
  const hasPre28 = draft.sceneNumbers.some((n) => n < 28) || draft.looks.some((l) => l.watchAllowed === false);
  const has28Plus = draft.sceneNumbers.some((n) => n >= 28) || draft.looks.some((l) => l.watchAllowed === true);
  if (isFreddie) {
    if (hasPre28 && !has28Plus) {
      push(findSheetCatalogBubble('char_freddie_watchless_pre28'));
    } else if (has28Plus && !hasPre28) {
      push(findSheetCatalogBubble('char_freddie_scratched_watch_28plus'));
    } else if (hasPre28) {
      push(findSheetCatalogBubble('char_freddie_watchless_pre28'));
    }
  }

  if (draft.subjectType === 'animal' || lowerKey.includes('flores_cat') || /flores.*cat/i.test(draft.characterName)) {
    push(findSheetCatalogBubble('char_flores_cat_day_or_night'));
  }

  const hasNight =
    draft.timesOfDay.some((t) => /NIGHT/i.test(t)) ||
    draft.looks.some((l) => l.isNocturnalCounterpart);
  push(
    findSheetCatalogBubble(
      hasNight ? 'loc_nocturnal_indigo_1228am' : 'loc_1981_warm_july_afternoon',
    ),
  );
  push(findSheetCatalogBubble('prop_blank_painterly_surfaces'));
  push(findSheetCatalogBubble('previz_greybox_mannequin_default'));

  return result;
}

/**
 * Builds baseline `PromptBubble[]` for Scene & 360° Room sheets synced with 24-Film Discipline
 * lighting rules, nocturnal vs northlight architecture, and Blender 4-wall greybox previz.
 */
export function buildBaselineBubblesForSceneDraft(
  project: ProjectPack,
  draft: Pick<
    SceneBubbleDraftState,
    'locationKey' | 'locationName' | 'sceneNumbers' | 'timesOfDay' | 'architecturalLightingNotes' | 'foregroundAnchor' | 'backgroundAnchor'
  >,
): PromptBubble[] {
  const result: PromptBubble[] = [];
  const seen = new Set<string>();
  const push = (b?: PromptBubble) => {
    if (b && !seen.has(b.id)) {
      seen.add(b.id);
      result.push({ ...b });
    }
  };

  push(findSheetCatalogBubble(mapVisualStylePresetToBubbleId(project.visualStylePreset)));

  const combinedText = `${draft.locationKey} ${draft.locationName} ${draft.architecturalLightingNotes} ${draft.foregroundAnchor} ${draft.backgroundAnchor}`;
  for (const film of matchFilmDisciplinesForScene({
    sceneNumber: draft.sceneNumbers[0] ?? 13,
    slugline: draft.locationName,
    era: draft.timesOfDay[0] ?? '1981',
    combinedText,
  }).slice(0, 2)) {
    push(filmDisciplineToBubble(film));
  }

  const hasNight =
    draft.timesOfDay.some((t) => /NIGHT/i.test(t)) ||
    /\b(?:midnight|12:28|night|nocturnal)\b/i.test(combinedText);
  const hasNorthOrNeon = /\b(?:art\s*room|northlight|easel|marquee|neon|theatre)\b/i.test(combinedText);
  push(
    findSheetCatalogBubble(
      hasNight
        ? 'loc_nocturnal_indigo_1228am'
        : hasNorthOrNeon
          ? 'loc_neon_or_northlight'
          : 'loc_1981_warm_july_afternoon',
    ),
  );

  push(findSheetCatalogBubble('prop_blank_painterly_surfaces'));
  push(findSheetCatalogBubble('previz_greybox_mannequin_default'));

  return result;
}

export function createCharacterBubbleDraftFromProject(
  project: ProjectPack,
  characterKey: string,
): CharacterBubbleDraftState {
  const saved = project.bubbleConfigs?.characters?.[characterKey];
  if (saved) {
    const footprint = computeSceneFootprintMetadata(project, saved.sceneNumbers);
    const hydrated: CharacterBubbleDraftState = {
      ...saved,
      mode: 'existing',
      sceneNumbers: footprint.validScenes,
      eras: footprint.eras,
      timesOfDay: footprint.timesOfDay,
      locationAnchors: footprint.locationAnchors,
      keyActionHighlights: footprint.keyActionHighlights,
      looks: saved.looks.map((l) => ({
        ...l,
        expressions: [...l.expressions],
        sceneNumbers: [...l.sceneNumbers],
      })),
      bundledProps: saved.bundledProps.map((p) => ({
        ...p,
        sceneNumbers: [...p.sceneNumbers],
      })),
      whyRoles: [...saved.whyRoles],
      hasBubbleEdits: Boolean(saved.hasBubbleEdits),
    };
    hydrated.promptBubbles =
      saved.promptBubbles && (saved.hasBubbleEdits || saved.promptBubbles.length > 0)
        ? saved.promptBubbles.map((b) => ({ ...b }))
        : buildBaselineBubblesForCharacterDraft(project, hydrated);
    return hydrated;
  }

  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const report = scanProjectCharacterAppearances(project, characterKey);
  const charSpec = project.charactersByKey[characterKey];
  const footprint = computeSceneFootprintMetadata(project, report.sceneNumbers);
  const combinedDesc = `${charSpec?.wardrobeSummary ?? ''} ${charSpec?.visualDescriptor ?? ''} ${report.looks.map((l) => l.visualDescriptor).join(' ')}`;
  const subjectType = inferSubjectTypeFromMeta(
    characterKey,
    report.characterName,
    combinedDesc,
  );
  const baseHandle =
    report.looks[0]?.handle ??
    sanitizePascalHandle(report.characterName, 'Custom_Cast_01');
  const slugKey = report.characterKey.replace(/_/g, '-');

  const looks: CharacterBubbleLookItem[] =
    report.looks.length > 0
      ? report.looks.map((l) => {
          const archetype = inferDefaultLookArchetype(subjectType, l.lookId, l.label);
          return {
            lookId: l.lookId,
            handle: l.handle,
            label: l.label,
            archetype,
            visualDescriptor: l.visualDescriptor,
            expressions:
              subjectType === 'animal'
                ? ['Alert Ears Forward', 'Curled Sleeping', 'Side-Glancing Skeptical', 'Warm Contented Blink']
                : ['Calm Neutral', 'Observant Thoughtfulness', 'Quiet Resolve', 'Gentle Warmth'],
            negativeSurfaceLock: l.negativeSurfaceLock,
            sceneNumbers:
              l.sceneNumbers.length > 0 ? [...l.sceneNumbers] : [...footprint.validScenes],
            watchAllowed: subjectType === 'human' ? l.watchAllowed : undefined,
            isNocturnalCounterpart:
              archetype === 'nocturnal_closeup_study' ||
              /\b(?:night|nocturnal|01b)\b/i.test(`${l.lookId} ${l.label}`),
            pdfName: l.pdfName,
            pdfPage: l.pdfPage,
          };
        })
      : [
          {
            lookId: `look-${slugKey}-01`,
            handle: baseHandle,
            label:
              subjectType === 'animal'
                ? `${report.characterName} — Primary 4-View & 2x2 Expression Sheet`
                : `${report.characterName} — Primary Screen Wardrobe`,
            archetype:
              subjectType === 'animal' ? 'turnaround_2x2_faces' : 'eight_arm_sleeve_study',
            visualDescriptor:
              charSpec?.visualDescriptor ??
              charSpec?.wardrobeSummary ??
              `${styleSpec.stylePromptClause}`,
            expressions:
              subjectType === 'animal'
                ? ['Alert Ears Forward', 'Curled Sleeping', 'Side-Glancing Skeptical', 'Warm Contented Blink']
                : ['Calm Neutral', 'Observant Thoughtfulness', 'Quiet Resolve'],
            negativeSurfaceLock:
              subjectType === 'animal'
                ? `zero anthropomorphism, zero human clothing, consistent markings on solid #FAF5E8`
                : styleSpec.defaultNegativeLock,
            sceneNumbers: [...footprint.validScenes],
            watchAllowed: undefined,
            isNocturnalCounterpart: false,
            pdfName: `${report.characterName.replace(/[^A-Za-z0-9]/g, '')}ReferenceSheets.pdf`,
            pdfPage: 2,
          },
        ];

  const bundledProps: BubbleBundledPropItem[] = report.characterHeldProps.map((p, idx) => ({
    refId: p.refId,
    handle: p.handle,
    label: p.label,
    visualDescriptor: p.visualDescriptor,
    negativeSurfaceLock: `isolated tactile object study on solid #FAF5E8, zero legible English print`,
    sceneNumbers: [...p.sceneNumbers],
    pdfName: looks[0]?.pdfName ?? 'PropsReferenceSheets.pdf',
    pdfPage: looks.length + idx + 2,
    sourceCategory: 'Character Prop',
  }));

  const whyRoles =
    subjectType === 'animal'
      ? ['Living-World Motif', 'Silent Emotional Comfort']
      : ['Primary Dialogue Cast'];

  const draft: CharacterBubbleDraftState = {
    mode: 'existing',
    subjectType,
    characterKey: report.characterKey,
    characterName: report.characterName,
    handle: baseHandle,
    identitySummary:
      charSpec?.ageEra ??
      (subjectType === 'animal' ? 'Household Animal Companion' : 'Principal Screen Cast'),
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    locationAnchors: footprint.locationAnchors,
    looks,
    bundledProps,
    whyRoles,
    seedNote: '',
    keyActionHighlights: footprint.keyActionHighlights,
    hasBubbleEdits: false,
  };
  draft.promptBubbles = buildBaselineBubblesForCharacterDraft(project, draft);
  return draft;
}

export function createBlankCharacterBubbleDraft(
  project: ProjectPack,
  options?: {
    subjectType?: ReferenceSubjectType;
    characterName?: string;
    initialScenes?: number[];
  },
): CharacterBubbleDraftState {
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const subjectType: ReferenceSubjectType = options?.subjectType ?? 'animal';
  const defaultName =
    options?.characterName?.trim() ||
    (subjectType === 'animal'
      ? 'New Companion / Pet'
      : subjectType === 'prop'
        ? 'New Animated Creature / Toy'
        : 'New Character');
  const characterKey = makeUniqueCharacterKey(project, defaultName);
  const slugKey = slugifySlugToken(defaultName, 'new-cast');
  const handle = sanitizePascalHandle(
    defaultName,
    subjectType === 'animal' ? 'Custom_Pet_01' : 'Custom_Cast_01',
  );
  const scenes = options?.initialScenes ?? [];
  const footprint = computeSceneFootprintMetadata(project, scenes);
  const pdfName = `${defaultName.replace(/[^A-Za-z0-9]/g, '') || 'CustomCast'}ReferenceSheets.pdf`;

  const blank: CharacterBubbleDraftState = {
    mode: 'create',
    subjectType,
    characterKey,
    characterName: defaultName,
    handle,
    identitySummary:
      subjectType === 'animal'
        ? 'Expressive unscripted companion / living-world animal motif'
        : subjectType === 'prop'
          ? 'Featured expressive toy / tactile motif object'
          : 'Unscripted or newly created supporting character',
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    locationAnchors: footprint.locationAnchors,
    looks: [
      {
        lookId: `look-${slugKey}-01`,
        handle,
        label:
          subjectType === 'animal'
            ? `${defaultName} — Primary Coat & 2x2 Expression Turnaround`
            : `${defaultName} — Primary Screen Look`,
        archetype:
          subjectType === 'animal' ? 'turnaround_2x2_faces' : 'eight_arm_sleeve_study',
        visualDescriptor:
          subjectType === 'animal'
            ? `${styleSpec.stylePromptClause}; consistent natural fur markings, expressive eyes and ear geometry`
            : `${styleSpec.stylePromptClause}; consistent silhouette, proportions, and period-grounded wardrobe`,
        expressions:
          subjectType === 'animal'
            ? ['Alert Ears Forward', 'Curled Sleeping', 'Side-Glancing Skeptical', 'Warm Contented Blink']
            : ['Calm Neutral', 'Observant Thoughtfulness', 'Quiet Resolve'],
        negativeSurfaceLock:
          subjectType === 'animal'
            ? 'zero anthropomorphism, zero human clothing, exact coat markings on solid #FAF5E8 matte background'
            : styleSpec.defaultNegativeLock,
        sceneNumbers: [...footprint.validScenes],
        watchAllowed: undefined,
        isNocturnalCounterpart: false,
        pdfName,
        pdfPage: 2,
      },
    ],
    bundledProps: [],
    whyRoles:
      subjectType === 'animal'
        ? ['Living-World Motif', 'Silent Emotional Comfort']
        : ['Background Business'],
    seedNote: '',
    keyActionHighlights: footprint.keyActionHighlights,
    hasBubbleEdits: false,
  };
  blank.promptBubbles = buildBaselineBubblesForCharacterDraft(project, blank);
  return blank;
}

export function cloneCharacterBubbleDraft(
  project: ProjectPack,
  sourceCharacterKey: string,
): CharacterBubbleDraftState {
  const source = createCharacterBubbleDraftFromProject(project, sourceCharacterKey);
  const clonedName = `${source.characterName} (Variant)`;
  const characterKey = makeUniqueCharacterKey(project, clonedName);
  const slugKey = slugifySlugToken(clonedName, 'variant');
  const clonedPdf = `${clonedName.replace(/[^A-Za-z0-9]/g, '') || 'Variant'}ReferenceSheets.pdf`;

  return {
    ...source,
    mode: 'create',
    characterKey,
    characterName: clonedName,
    handle: sanitizePascalHandle(clonedName, 'Cloned_Cast_01'),
    looks: source.looks.map((l, idx) => ({
      ...l,
      lookId: `look-${slugKey}-${String(idx + 1).padStart(2, '0')}`,
      handle: sanitizePascalHandle(`${clonedName}_${idx + 1}`),
      label: l.label.replace(source.characterName, clonedName),
      pdfName: clonedPdf,
      pdfPage: idx + 2,
      expressions: [...l.expressions],
      sceneNumbers: [...l.sceneNumbers],
    })),
    bundledProps: source.bundledProps.map((p) => ({
      ...p,
      sceneNumbers: [...p.sceneNumbers],
    })),
    whyRoles: [...source.whyRoles],
    promptBubbles: source.promptBubbles?.map((b) => ({ ...b })),
    hasBubbleEdits: Boolean(source.hasBubbleEdits),
  };
}

export function createSceneBubbleDraftFromProject(
  project: ProjectPack,
  locationKey: string,
): SceneBubbleDraftState {
  const saved = project.bubbleConfigs?.scenes?.[locationKey];
  if (saved) {
    const footprint = computeSceneFootprintMetadata(project, saved.sceneNumbers);
    const hydrated: SceneBubbleDraftState = {
      ...saved,
      mode: 'existing',
      sceneNumbers: footprint.validScenes,
      eras: footprint.eras,
      timesOfDay: footprint.timesOfDay,
      room360Walls: { ...saved.room360Walls },
      wallArtBindings: saved.wallArtBindings.map((w) => ({ ...w })),
      chairFreePovNotes: [...saved.chairFreePovNotes],
      roomPlates: saved.roomPlates.map((p) => ({
        ...p,
        sceneNumbers: [...p.sceneNumbers],
      })),
      isolatedProps: saved.isolatedProps.map((p) => ({
        ...p,
        sceneNumbers: [...p.sceneNumbers],
      })),
      whyRoles: [...saved.whyRoles],
      hasBubbleEdits: Boolean(saved.hasBubbleEdits),
    };
    hydrated.promptBubbles =
      saved.promptBubbles && (saved.hasBubbleEdits || saved.promptBubbles.length > 0)
        ? saved.promptBubbles.map((b) => ({ ...b }))
        : buildBaselineBubblesForSceneDraft(project, hydrated);
    return hydrated;
  }

  const report = scanProjectLocationAppearances(project, locationKey);
  const footprint = computeSceneFootprintMetadata(project, report.sceneNumbers);
  const slugBase = report.locationKey.replace(/^loc_/, '').replace(/_/g, '-');
  const baseHandle =
    report.roomPlates[0]?.handle ?? sanitizePascalHandle(report.locationName, 'Scene_Plate_01');
  const intExt: 'INT.' | 'EXT.' | 'INT./EXT.' =
    report.intExtSummary === 'EXT.'
      ? 'EXT.'
      : report.intExtSummary.includes('EXT')
        ? 'INT./EXT.'
        : 'INT.';

  const roomPlates: BubbleRoomPlateItem[] =
    report.roomPlates.length > 0
      ? report.roomPlates.map((p, idx) => ({
          refId: p.refId,
          handle: p.handle,
          label: p.label,
          plateRole:
            /\bpov\b/i.test(`${p.refId} ${p.label}`)
              ? 'Chair-Free POV'
              : idx === 0
                ? 'Primary Cutaway'
                : 'Lighting Variant',
          visualDescriptor: p.visualDescriptor,
          negativeSurfaceLock: p.negativeSurfaceLock,
          sceneNumbers:
            p.sceneNumbers.length > 0 ? [...p.sceneNumbers] : [...footprint.validScenes],
          pdfName: p.pdfName,
          pdfPage: p.pdfPage,
        }))
      : [
          {
            refId: `loc-${slugBase}-master-01`,
            handle: baseHandle,
            label: `${report.locationName} — Wide Establishing Cutaway`,
            plateRole: 'Primary Cutaway',
            visualDescriptor: report.architecturalLightingNotes,
            negativeSurfaceLock: 'character-free architectural environment plate, zero humans or pets',
            sceneNumbers: [...footprint.validScenes],
            pdfName: 'SceneAndLocationReferenceSheets.pdf',
            pdfPage: 2,
          },
        ];

  const wallArtBindings: BubbleWallArtBinding[] = report.isolatedProps
    .filter((p) =>
      /\b(?:portrait|painting|canvas|photo|photograph|frame|art)\b/i.test(
        `${p.refId} ${p.label}`,
      ),
    )
    .map((p, idx) => ({
      artId: p.refId,
      handle: p.handle,
      label: p.label,
      boundWall: idx % 2 === 0 ? 'North (0°)' : 'East (90°)',
      visualDescriptor: p.visualDescriptor,
    }));

  const isolatedProps: BubbleBundledPropItem[] = report.isolatedProps.map((p) => ({
    refId: p.refId,
    handle: p.handle,
    label: p.label,
    visualDescriptor: p.visualDescriptor,
    negativeSurfaceLock: p.negativeSurfaceLock,
    sceneNumbers: [...p.sceneNumbers],
    pdfName: p.pdfName,
    pdfPage: p.pdfPage,
    sourceCategory: 'Prop',
  }));

  const draft: SceneBubbleDraftState = {
    mode: 'existing',
    locationKey: report.locationKey,
    locationName: report.locationName,
    handle: baseHandle,
    intExt,
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    architecturalLightingNotes: report.architecturalLightingNotes,
    foregroundAnchor: report.foregroundAnchor,
    backgroundAnchor: report.backgroundAnchor,
    room360Walls: {
      north0: `Primary architectural anchor wall (${report.backgroundAnchor}) with left/right corner overlap cues`,
      east90: 'Left 15% overlaps right corner of North (0°); locked window/sconce and wall-art bindings',
      south180: 'Left 15% overlaps right corner of East (90°); threshold doorway geometry locked',
      west270: 'Bridges South (180°) back into North (0°) with consistent baseboard, ceiling height, and unplugged wall outlets',
      doorCount: 1,
      windowCount: 1,
    },
    wallArtBindings,
    chairFreePovNotes: [
      `Seated/standing sightline (` +
        `look_id: "loc-${slugBase}-pov-01") showing only the partial leading desk/table edge and zero empty chair back blocking the lens`,
    ],
    roomPlates,
    isolatedProps,
    whyRoles: ['Primary Dramatic Anchor Set', '360° 4-Wall Spatial Continuity', 'Chair-Free Sightline POV'],
    seedNote: '',
    hasBubbleEdits: false,
  };
  draft.promptBubbles = buildBaselineBubblesForSceneDraft(project, draft);
  return draft;
}

export function createBlankSceneBubbleDraft(
  project: ProjectPack,
  options?: { locationName?: string; initialScenes?: number[] },
): SceneBubbleDraftState {
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const locationName = options?.locationName?.trim() || 'New Architectural Room / Set';
  const locationKey = makeUniqueLocationKey(project, locationName);
  const slugBase = slugifySlugToken(locationName, 'new-room');
  const handle = sanitizePascalHandle(locationName, 'Loc_New_Room_01');
  const footprint = computeSceneFootprintMetadata(project, options?.initialScenes ?? []);

  const blank: SceneBubbleDraftState = {
    mode: 'create',
    locationKey,
    locationName,
    handle,
    intExt: 'INT.',
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    architecturalLightingNotes: `${styleSpec.stylePromptClause}; lived-in practical architecture with consistent doors, windows, and warm natural light`,
    foregroundAnchor: 'Partial leading table or architectural doorway edge',
    backgroundAnchor: 'Primary back wall and natural practical window light',
    room360Walls: {
      north0: 'Primary anchor wall with centered window/fixture and left/right corner overlap cues',
      east90: 'Left 15% overlaps North (0°) corner; doorway or side shelving continuity locked',
      south180: 'Left 15% overlaps East (90°) corner; return threshold & baseboard continuity',
      west270: 'Bridges South (180°) into North (0°) with consistent ceiling trim and period wall details',
      doorCount: 1,
      windowCount: 1,
    },
    wallArtBindings: [],
    chairFreePovNotes: [
      `Chair-free eyeline POV (look_id: "loc-${slugBase}-pov-01") showing only the partial leading table edge and zero chair backs blocking foreground`,
    ],
    roomPlates: [
      {
        refId: `loc-${slugBase}-master-01`,
        handle,
        label: `${locationName} — Wide Establishing Cutaway`,
        plateRole: 'Primary Cutaway',
        visualDescriptor: `Character-free ${locationName} architectural cutaway plate in ${styleSpec.shortTag} brushwork`,
        negativeSurfaceLock: 'zero human figures, zero pets, zero CAD blueprint lines',
        sceneNumbers: [...footprint.validScenes],
        pdfName: 'SceneAndLocationReferenceSheets.pdf',
        pdfPage: 2,
      },
    ],
    isolatedProps: [],
    whyRoles: ['360° 4-Wall Spatial Continuity', 'Chair-Free Sightline POV'],
    seedNote: '',
    assignAsPrimaryLocation: false,
    hasBubbleEdits: false,
  };
  blank.promptBubbles = buildBaselineBubblesForSceneDraft(project, blank);
  return blank;
}

export function cloneSceneBubbleDraft(
  project: ProjectPack,
  sourceLocationKey: string,
): SceneBubbleDraftState {
  const source = createSceneBubbleDraftFromProject(project, sourceLocationKey);
  const clonedName = `${source.locationName} (Variant)`;
  const locationKey = makeUniqueLocationKey(project, clonedName);
  const slugBase = slugifySlugToken(clonedName, 'variant-room');

  return {
    ...source,
    mode: 'create',
    locationKey,
    locationName: clonedName,
    handle: sanitizePascalHandle(clonedName, 'Loc_Variant_01'),
    roomPlates: source.roomPlates.map((p, idx) => ({
      ...p,
      refId: `loc-${slugBase}-${String(idx + 1).padStart(2, '0')}`,
      handle: sanitizePascalHandle(`${clonedName}_${idx + 1}`),
      label: p.label.replace(source.locationName, clonedName),
      sceneNumbers: [...p.sceneNumbers],
    })),
    isolatedProps: source.isolatedProps.map((p) => ({
      ...p,
      sceneNumbers: [...p.sceneNumbers],
    })),
    wallArtBindings: source.wallArtBindings.map((w) => ({ ...w })),
    chairFreePovNotes: [...source.chairFreePovNotes],
    whyRoles: [...source.whyRoles],
    assignAsPrimaryLocation: false,
    promptBubbles: source.promptBubbles?.map((b) => ({ ...b })),
    hasBubbleEdits: Boolean(source.hasBubbleEdits),
  };
}

export function recalculateCharacterDraftFromScenes(
  project: ProjectPack,
  draft: CharacterBubbleDraftState,
  nextSceneNumbers: readonly number[],
): CharacterBubbleDraftState {
  const footprint = computeSceneFootprintMetadata(project, nextSceneNumbers);
  const validSet = new Set(footprint.validScenes);
  const prevSet = new Set(draft.sceneNumbers);
  const newlyAdded = footprint.validScenes.filter((n) => !prevSet.has(n));

  // Sync look sceneNumbers cleanly when adding/removing scenes
  const hasMultipleLooks = draft.looks.length > 1;
  const updatedLooks = draft.looks.map((look, idx) => {
    const kept = look.sceneNumbers.filter((n) => validSet.has(n));
    const additions: number[] = [];
    for (const sn of newlyAdded) {
      const sc = project.scenes.find((s) => s.sceneNumber === sn);
      const isNight = sc ? extractTimeOfDayToken(sc.slugline) === 'NIGHT' : false;
      if (!hasMultipleLooks) {
        additions.push(sn);
      } else if (look.isNocturnalCounterpart && isNight) {
        additions.push(sn);
      } else if (!look.isNocturnalCounterpart && idx === 0 && !isNight) {
        additions.push(sn);
      }
    }
    const merged = Array.from(new Set([...kept, ...additions])).sort((a, b) => a - b);
    // Keep nocturnal counterpart assigned if single/no night match? Keep merged or fallback
    return {
      ...look,
      sceneNumbers:
        merged.length > 0
          ? merged
          : !hasMultipleLooks
            ? [...footprint.validScenes]
            : merged,
    };
  });

  // Update existing bundled props' scene overlap & suggest new cross-scene props on newly added scenes
  const existingPropIds = new Set(draft.bundledProps.map((p) => p.refId));
  const updatedProps = draft.bundledProps.map((p) => {
    const manifestProp = project.sceneSheetManifest.find(
      (s) => s.kind === 'prop' && s.refId === p.refId,
    );
    const mergedScenes = manifestProp
      ? Array.from(
          new Set([
            ...p.sceneNumbers.filter((n) => validSet.has(n)),
            ...newlyAdded.filter((n) => manifestProp.sceneNumbers.includes(n)),
          ]),
        ).sort((a, b) => a - b)
      : p.sceneNumbers.filter((n) => validSet.has(n));
    return {
      ...p,
      sceneNumbers:
        mergedScenes.length > 0 ? mergedScenes : [...footprint.validScenes],
    };
  });

  // Auto-surface project props that appear in newlyAdded scenes if not already attached
  for (const pSheet of project.sceneSheetManifest) {
    if (pSheet.kind !== 'prop' || existingPropIds.has(pSheet.refId)) continue;
    const overlap = pSheet.sceneNumbers.filter((n) => newlyAdded.includes(n));
    if (overlap.length > 0 && updatedProps.length < 10) {
      existingPropIds.add(pSheet.refId);
      updatedProps.push({
        refId: pSheet.refId,
        handle: pSheet.handle,
        label: pSheet.label,
        visualDescriptor: pSheet.visualDescriptor,
        negativeSurfaceLock: pSheet.negativeSurfaceLock,
        sceneNumbers: overlap,
        pdfName: draft.looks[0]?.pdfName ?? pSheet.pdfName,
        pdfPage: draft.looks.length + updatedProps.length + 2,
        sourceCategory: 'Character Prop',
      });
    }
  }

  const nextDraft: CharacterBubbleDraftState = {
    ...draft,
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    locationAnchors: footprint.locationAnchors,
    keyActionHighlights: footprint.keyActionHighlights,
    looks: updatedLooks,
    bundledProps: updatedProps,
  };
  if (!draft.hasBubbleEdits) {
    nextDraft.promptBubbles = buildBaselineBubblesForCharacterDraft(project, nextDraft);
  }
  return nextDraft;
}

export function addSceneBubblesToCharacterDraft(
  project: ProjectPack,
  draft: CharacterBubbleDraftState,
  scenesToAdd: readonly number[],
): CharacterBubbleDraftState {
  return recalculateCharacterDraftFromScenes(project, draft, [
    ...draft.sceneNumbers,
    ...scenesToAdd,
  ]);
}

export function removeSceneBubblesFromCharacterDraft(
  project: ProjectPack,
  draft: CharacterBubbleDraftState,
  scenesToRemove: readonly number[],
): CharacterBubbleDraftState {
  const removeSet = new Set(scenesToRemove);
  return recalculateCharacterDraftFromScenes(
    project,
    draft,
    draft.sceneNumbers.filter((n) => !removeSet.has(n)),
  );
}

export function recalculateSceneDraftFromScenes(
  project: ProjectPack,
  draft: SceneBubbleDraftState,
  nextSceneNumbers: readonly number[],
): SceneBubbleDraftState {
  const footprint = computeSceneFootprintMetadata(project, nextSceneNumbers);
  const validSet = new Set(footprint.validScenes);
  const prevSet = new Set(draft.sceneNumbers);
  const newlyAdded = footprint.validScenes.filter((n) => !prevSet.has(n));

  const updatedPlates = draft.roomPlates.map((plate, idx) => {
    const kept = plate.sceneNumbers.filter((n) => validSet.has(n));
    const merged =
      idx === 0
        ? Array.from(new Set([...kept, ...newlyAdded])).sort((a, b) => a - b)
        : kept;
    return {
      ...plate,
      sceneNumbers:
        merged.length > 0 ? merged : idx === 0 ? [...footprint.validScenes] : [],
    };
  });

  const existingPropIds = new Set(draft.isolatedProps.map((p) => p.refId));
  const updatedProps = draft.isolatedProps.map((p) => ({
    ...p,
    sceneNumbers:
      p.sceneNumbers.filter((n) => validSet.has(n)).length > 0
        ? p.sceneNumbers.filter((n) => validSet.has(n))
        : [...footprint.validScenes],
  }));

  for (const pSheet of project.sceneSheetManifest) {
    if (pSheet.kind !== 'prop' || existingPropIds.has(pSheet.refId)) continue;
    const overlap = pSheet.sceneNumbers.filter((n) => newlyAdded.includes(n));
    if (overlap.length > 0 && updatedProps.length < 12) {
      existingPropIds.add(pSheet.refId);
      updatedProps.push({
        refId: pSheet.refId,
        handle: pSheet.handle,
        label: pSheet.label,
        visualDescriptor: pSheet.visualDescriptor,
        negativeSurfaceLock: pSheet.negativeSurfaceLock,
        sceneNumbers: overlap,
        pdfName: pSheet.pdfName,
        pdfPage: pSheet.pdfPage,
        sourceCategory: 'Prop',
      });
    }
  }

  const nextDraft: SceneBubbleDraftState = {
    ...draft,
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    roomPlates: updatedPlates,
    isolatedProps: updatedProps,
  };
  if (!draft.hasBubbleEdits) {
    nextDraft.promptBubbles = buildBaselineBubblesForSceneDraft(project, nextDraft);
  }
  return nextDraft;
}

export function addSceneBubblesToSceneDraft(
  project: ProjectPack,
  draft: SceneBubbleDraftState,
  scenesToAdd: readonly number[],
): SceneBubbleDraftState {
  return recalculateSceneDraftFromScenes(project, draft, [
    ...draft.sceneNumbers,
    ...scenesToAdd,
  ]);
}

export function removeSceneBubblesFromSceneDraft(
  project: ProjectPack,
  draft: SceneBubbleDraftState,
  scenesToRemove: readonly number[],
): SceneBubbleDraftState {
  const removeSet = new Set(scenesToRemove);
  return recalculateSceneDraftFromScenes(
    project,
    draft,
    draft.sceneNumbers.filter((n) => !removeSet.has(n)),
  );
}

function composeCombinedChatPayload(dynamicPromptHalf: string, staticPdfCodeHalf: string): string {
  return [
    dynamicPromptHalf.trim(),
    '',
    '---',
    '### FROZEN UNIVERSAL PDF BUILDER CODE (USE VERBATIM — DO NOT ALTER CSS, MARGINS, PALETTE, OR PAGE-1 TABLE COLUMNS)',
    '```python',
    staticPdfCodeHalf,
    '```',
    '',
    '---',
    '### 16:9 PURE-ARTWORK GOOGLE FLOW MASTER .PNG STITCHER (`3840x2160`, `#FAF5E8`, `< 10 MB`, ZERO TEXT/BORDERS — DELIVER ALONGSIDE PDF)',
    '```python',
    STATIC_FLOW_MASTER_16X9_PILLOW_CODE,
    '```',
  ].join('\n');
}

function lineText(id: string, text: string): PromptPreviewLine {
  return { id, segments: [{ kind: 'text', text }] };
}

function lineSegments(id: string, segments: PromptPreviewSegment[]): PromptPreviewLine {
  return { id, segments };
}

function renderLinesToMarkdown(lines: PromptPreviewLine[]): string {
  return lines
    .map((line) =>
      line.segments.map((s) => (s.kind === 'text' ? s.text : s.slot.value)).join(''),
    )
    .join('\n');
}

function describeLookTurnaroundRule(
  subjectType: ReferenceSubjectType,
  look: CharacterBubbleLookItem,
): string {
  const expressionsText =
    look.expressions.length > 0 ? look.expressions.join(', ') : 'Neutral, Alert, Warm';
  if (subjectType === 'animal') {
    if (look.archetype === 'ten_pose_behavior_sheet') {
      return `10-pose everyday behavior & living-world motif sheet on solid matte \`${NEUTRAL_PLATE_HEX}\` plate (${expressionsText}); identical coat patches, ear silhouette, and tail proportions across every vignette.`;
    }
    if (look.archetype === 'nocturnal_closeup_study' || look.isNocturnalCounterpart) {
      return `Nocturnal moonlight & practical-lamp 10-pose behavior + close-up face/eye/ear study (\`<Pet>_Night_Master.png\`) on solid matte \`${NEUTRAL_PLATE_HEX}\` plate (${expressionsText}); zero daylight brightness wash and zero \`+\` cross-hair dividers.`;
    }
    if (look.archetype === 'framed_portrait_insert') {
      return `Framed/archival inset study on solid matte \`${NEUTRAL_PLATE_HEX}\` plate (${expressionsText}).`;
    }
    return `Single-animal 4-view orthographic turnaround (front neutral, side profile, rear view, 3/4 walk) + 2x2 close-up expression busts (${expressionsText}) on solid matte \`${NEUTRAL_PLATE_HEX}\` plate with zero \`+\` cross-hair dividers.`;
  }

  if (subjectType === 'prop') {
    return `3x2 handheld prop group / 4-view orthographic + tactile detail closeup (${expressionsText}) on solid matte \`${NEUTRAL_PLATE_HEX}\` plate with zero \`+\` cross-hair dividers or cell borders.`;
  }

  if (look.archetype === 'framed_portrait_insert') {
    return `Framed heirloom portrait study on solid matte \`${NEUTRAL_PLATE_HEX}\` plate.`;
  }
  return `3-Column \`3840 x 2160\` (\`16:9\`) Character Master on solid matte \`${NEUTRAL_PLATE_HEX}\` plate — Left Column (\`1340 x 1980\`): 4-view full-body orthographic turnaround (front, 3/4 front, side profile, rear); Center Column (\`1052 x 1980\`): 2x2 facial expression busts (${expressionsText}) separated strictly by clean \`${NEUTRAL_PLATE_HEX}\` space (ZERO \`+\` cross-hair divider lines); Right Column (\`1240 x 1980\`): mandatory outfit-, age-, sleeve- & wrist-locked 8-pose full-arm & hand continuity panel (${EIGHT_ARM_REQUIRED_ANGLES.join(', ')}).`;
}

/**
 * Compiles the Character / Pet Reference Sheet Prompt Package directly from interactive Bubble State.
 * Strictly leaves `STATIC_CHARACTER_SHEET_PDF_CODE` 100% immutable and byte-identical.
 * Guarantees ZERO human "8-arm / wrist / sleeve" language when `subjectType === 'animal'`.
 */
export function buildCharacterPromptFromBubbles(
  project: ProjectPack,
  draft: CharacterBubbleDraftState,
): ReferenceSheetChatPromptPackage {
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const sceneRangeText = compressSceneRanges(draft.sceneNumbers);
  const erasText = draft.eras.length > 0 ? draft.eras.join(' · ') : 'Present Timeline';
  const timesText = draft.timesOfDay.length > 0 ? draft.timesOfDay.join(' · ') : 'DAY';
  const locationsText =
    draft.locationAnchors.length > 0
      ? draft.locationAnchors.slice(0, 6).join(' · ')
      : 'Unassigned / Portable Across Sets';
  const whyText =
    draft.whyRoles.length > 0 ? draft.whyRoles.join(' · ') : 'Living-World Continuity';

  const subjectBadgeText =
    draft.subjectType === 'animal'
      ? 'Animal / Pet Companion Reference Sheet + Flow Image Plates (.png / .jpg)'
      : draft.subjectType === 'prop'
        ? 'Creature / Animated Toy Reference Sheet + Flow Image Plates (.png / .jpg)'
        : 'Character Reference Sheet + Flow Image Plates (.png / .jpg)';

  const previewLines: PromptPreviewLine[] = [
    lineSegments('char-h1', [
      { kind: 'text', text: `# Gemini Chat Production Brief — ${subjectBadgeText} (` },
      {
        kind: 'slot',
        slot: {
          slotId: 'who-name',
          label: 'Who (Character / Pet Name)',
          value: draft.characterName,
          category: 'who',
          editableKind: 'text',
          focusSection: 'who',
          subField: 'characterName',
        },
      },
      { kind: 'text', text: ')' },
    ]),
    lineSegments('char-meta-1', [
      { kind: 'text', text: `Project: **${project.projectTitle}** · Primary Handle: **` },
      {
        kind: 'slot',
        slot: {
          slotId: 'who-handle',
          label: '@Handle',
          value: draft.handle,
          category: 'who',
          editableKind: 'text',
          focusSection: 'who',
          subField: 'handle',
        },
      },
      { kind: 'text', text: `** · Visual Aesthetic: **${styleSpec.shortTag}**` },
    ]),
    lineSegments('char-flow-plate-rule', [
      {
        kind: 'text',
        text: `Google Flow Ingredient Output: Export each #FAF5E8 turnaround & expression pass as an individual **.png / .jpg / .webp Reference Image Plate** (e.g., \`${draft.handle.replace(/^@+/, '')}.png\`) — Google Flow accepts image plates only, never .pdf files.`,
      },
    ]),
    lineSegments('char-meta-2', [
      {
        kind: 'text',
        text: `Active Screenplay Footprint: **${draft.sceneNumbers.length} Scene(s)** (Scenes `,
      },
      {
        kind: 'slot',
        slot: {
          slotId: 'scenes-range',
          label: 'Scenes',
          value: sceneRangeText,
          category: 'when',
          editableKind: 'scenes',
          focusSection: 'when_where',
        },
      },
      { kind: 'text', text: ')' },
    ]),
    lineSegments('char-meta-3', [
      { kind: 'text', text: 'Story Eras: **' },
      {
        kind: 'slot',
        slot: {
          slotId: 'when-eras',
          label: 'Story Eras',
          value: erasText,
          category: 'when',
          focusSection: 'when_where',
        },
      },
      { kind: 'text', text: '** · Lighting Conditions: **' },
      {
        kind: 'slot',
        slot: {
          slotId: 'when-times',
          label: 'Times of Day',
          value: timesText,
          category: 'when',
          focusSection: 'when_where',
        },
      },
      { kind: 'text', text: '**' },
    ]),
    lineSegments('char-meta-4', [
      { kind: 'text', text: 'Where (Location Anchors): **' },
      {
        kind: 'slot',
        slot: {
          slotId: 'where-anchors',
          label: 'Location Anchors',
          value: locationsText,
          category: 'where',
          focusSection: 'when_where',
        },
      },
      { kind: 'text', text: '** · Why (Story Role): **' },
      {
        kind: 'slot',
        slot: {
          slotId: 'why-roles',
          label: 'Story Role (Why)',
          value: whyText,
          category: 'why',
          editableKind: 'why',
          focusSection: 'why',
        },
      },
      { kind: 'text', text: '**' },
    ]),
  ];

  if (draft.identitySummary.trim()) {
    previewLines.push(
      lineSegments('char-identity', [
        { kind: 'text', text: 'Identity Role: ' },
        {
          kind: 'slot',
          slot: {
            slotId: 'who-identity',
            label: 'Identity Role',
            value: draft.identitySummary.trim(),
            category: 'who',
            editableKind: 'text',
            focusSection: 'who',
            subField: 'identitySummary',
          },
        },
      ]),
    );
  }

  previewLines.push(lineText('blank-1', ''));
  previewLines.push(lineText('sec-1-h', '## 1. Non-Negotiable Visual & Turnaround Rules'));

  if (draft.subjectType === 'animal') {
    previewLines.push(
      lineText(
        'sec-1-animal-a',
        `- Render **strictly 1 animal/pet subject and 1 look/lighting sheet per page** on a solid flat \`${NEUTRAL_PLATE_HEX}\` cel-cream paper plate (never anthropomorphized clothing, never human multi-arm sleeve studies, and never multi-character lineup grids).`,
      ),
    );
    previewLines.push(
      lineText(
        'sec-1-animal-b',
        '- Preserve identical fur/feather silhouette, exact coat patch boundaries, ear shape, eye iris geometry, and tail length across orthographic turnarounds, 2x2 expression busts, and multi-pose behavior studies.',
      ),
    );
  } else if (draft.subjectType === 'prop') {
    previewLines.push(
      lineText(
        'sec-1-prop-a',
        `- Render **strictly 1 isolated animated prop/creature per page** on a solid flat \`${NEUTRAL_PLATE_HEX}\` cel-cream paper plate with crisp proportions and surface seams.`,
      ),
    );
  } else {
    previewLines.push(
      lineText(
        'sec-1-human-a',
        `- Render **strictly 1 character and 1 scene-isolated outfit per sheet** on a solid flat \`${NEUTRAL_PLATE_HEX}\` cel-cream paper plate (never multi-character lineup grids, and strict scene-by-scene state isolation — never bleed rain, dirt, tears, blood, or bandages outside their exact scene numbers).`,
      ),
    );
    previewLines.push(
      lineText(
        'sec-1-human-b',
        `- **Uniform \`3840 x 2160\` (\`16:9\`) 3-Column Character Master Layout**: Left Column (\`1340 x 1980\`) = 4-view full-body orthographic turnaround; Center Column (\`1052 x 1980\`) = \`2x2\` facial expression busts with **ZERO \`+\` cross-hair divider lines**; Right Column (\`1240 x 1980\`) = **Mandatory Outfit-, Age-, Sleeve- & Wrist-Locked 8-Pose Full-Arm & Hand Continuity Panel** (${EIGHT_ARM_REQUIRED_ANGLES.join(', ')}) matching exact character age, sleeve length, skin tone, and wrist wearables.`,
      ),
    );
  }

  previewLines.push(
    lineText('sec-1-style', `- Style clause: ${styleSpec.stylePromptClause}.`),
  );
  previewLines.push(
    lineText(
      'sec-1-notext',
      '- Zero floating typography, zero `+` cross-hair grid lines, zero dark cell borders, zero callout leader lines inside the `#FAF5E8` artwork box, and zero readable English print on clothing or paper.',
    ),
  );

  previewLines.push(lineText('blank-2', ''));
  previewLines.push(
    lineText(
      'sec-2-h',
      draft.subjectType === 'animal'
        ? '## 2. Look, Behavior & Lighting Sheets (`Category: "Character"` / Pet Sheet) Across the Script'
        : '## 2. Chronological Outfits (`Category: "Character"`) Required Across the Script',
    ),
  );

  const effectiveLooks =
    draft.looks.length > 0
      ? draft.looks
      : [
          {
            lookId: `look-${draft.characterKey.replace(/_/g, '-')}-01`,
            handle: draft.handle,
            label: `${draft.characterName} — Primary Screen Sheet`,
            archetype: (draft.subjectType === 'animal'
              ? 'turnaround_2x2_faces'
              : 'eight_arm_sleeve_study') as CharacterLookArchetype,
            visualDescriptor: styleSpec.stylePromptClause,
            expressions: ['Neutral', 'Alert'],
            negativeSurfaceLock: styleSpec.defaultNegativeLock,
            sceneNumbers: draft.sceneNumbers,
            pdfName: 'CharacterReferenceSheets.pdf',
            pdfPage: 2,
          },
        ];

  effectiveLooks.forEach((look, idx) => {
    const lookScenesText = compressSceneRanges(
      look.sceneNumbers.length > 0 ? look.sceneNumbers : draft.sceneNumbers,
    );
    previewLines.push(
      lineSegments(`look-${idx}-head`, [
        { kind: 'text', text: `  ${idx + 1}. **` },
        {
          kind: 'slot',
          slot: {
            slotId: `look-${idx}-label`,
            label: `Look ${idx + 1} Label`,
            value: look.label,
            category: 'what',
            editableKind: 'text',
            focusSection: 'looks',
            itemIndex: idx,
            subField: 'label',
          },
        },
        { kind: 'text', text: '** (`look_id: "' },
        {
          kind: 'slot',
          slot: {
            slotId: `look-${idx}-id`,
            label: `Look ${idx + 1} ID`,
            value: look.lookId,
            category: 'what',
            editableKind: 'text',
            focusSection: 'looks',
            itemIndex: idx,
            subField: 'lookId',
          },
        },
        { kind: 'text', text: '"` · Handle `' },
        {
          kind: 'slot',
          slot: {
            slotId: `look-${idx}-handle`,
            label: `Look ${idx + 1} @Handle`,
            value: look.handle,
            category: 'who',
            editableKind: 'text',
            focusSection: 'looks',
            itemIndex: idx,
            subField: 'handle',
          },
        },
        { kind: 'text', text: `\` · Scenes ${lookScenesText}):` },
      ]),
    );
    previewLines.push(
      lineText(
        `look-${idx}-turn`,
        `     - Sheet Layout & Turnaround Lock: ${describeLookTurnaroundRule(draft.subjectType, look)}`,
      ),
    );
    previewLines.push(
      lineSegments(`look-${idx}-desc`, [
        {
          kind: 'text',
          text:
            draft.subjectType === 'animal'
              ? '     - Coat, Silhouette & Proportions: '
              : '     - Wardrobe & Proportions: ',
        },
        {
          kind: 'slot',
          slot: {
            slotId: `look-${idx}-visual`,
            label: `Look ${idx + 1} Description`,
            value: look.visualDescriptor,
            category: 'what',
            editableKind: 'text',
            focusSection: 'looks',
            itemIndex: idx,
            subField: 'visualDescriptor',
          },
        },
      ]),
    );
    previewLines.push(
      lineSegments(`look-${idx}-neg`, [
        { kind: 'text', text: '     - Negative Surface Locks: ' },
        {
          kind: 'slot',
          slot: {
            slotId: `look-${idx}-negval`,
            label: `Look ${idx + 1} Negative Lock`,
            value: look.negativeSurfaceLock,
            category: 'what',
            editableKind: 'text',
            focusSection: 'looks',
            itemIndex: idx,
            subField: 'negativeSurfaceLock',
          },
        },
      ]),
    );
  });

  previewLines.push(lineText('blank-3', ''));
  previewLines.push(
    lineText(
      'sec-3-h',
      '## 3. Bundled Objects & Character-Held Props (`Category: "Character Prop"`) to Include in This PDF',
    ),
  );

  if (draft.bundledProps.length > 0) {
    draft.bundledProps.forEach((p, idx) => {
      const pScenes = compressSceneRanges(
        p.sceneNumbers.length > 0 ? p.sceneNumbers : draft.sceneNumbers,
      );
      previewLines.push(
        lineSegments(`prop-${idx}`, [
          { kind: 'text', text: `  ${idx + 1}. **` },
          {
            kind: 'slot',
            slot: {
              slotId: `prop-${idx}-label`,
              label: `Prop ${idx + 1} Label`,
              value: p.label,
              category: 'objects',
              editableKind: 'text',
              focusSection: 'objects',
              itemIndex: idx,
              subField: 'label',
            },
          },
          {
            kind: 'text',
            text: `** (\`look_id: "${p.refId}"\` · Category \`Character Prop\` · Handle \``,
          },
          {
            kind: 'slot',
            slot: {
              slotId: `prop-${idx}-handle`,
              label: `Prop ${idx + 1} @Handle`,
              value: p.handle,
              category: 'objects',
              editableKind: 'text',
              focusSection: 'objects',
              itemIndex: idx,
              subField: 'handle',
            },
          },
          {
            kind: 'text',
            text: `\` · Scenes ${pScenes}): Isolated object study on solid \`${NEUTRAL_PLATE_HEX}\` background — `,
          },
          {
            kind: 'slot',
            slot: {
              slotId: `prop-${idx}-desc`,
              label: `Prop ${idx + 1} Visual`,
              value: p.visualDescriptor,
              category: 'objects',
              editableKind: 'text',
              focusSection: 'objects',
              itemIndex: idx,
              subField: 'visualDescriptor',
            },
          },
        ]),
      );
    });
  } else {
    previewLines.push(
      lineText(
        'prop-empty',
        `  - Include any tactile personal prop or motif object associated with ${draft.characterName} as its own dedicated \`Category: "Character Prop"\` page on solid \`${NEUTRAL_PLATE_HEX}\` so Google Flow Studio auto-wires it cleanly.`,
      ),
    );
  }

  if (draft.keyActionHighlights.length > 0 || draft.seedNote.trim()) {
    previewLines.push(lineText('blank-4', ''));
    previewLines.push(
      lineText('sec-4-h', '## 4. Dramatic Staging & Narrative Context'),
    );
    if (draft.seedNote.trim()) {
      previewLines.push(
        lineSegments('sec-4-seed', [
          { kind: 'text', text: '- Director Seed Note: ' },
          {
            kind: 'slot',
            slot: {
              slotId: 'seed-note',
              label: 'Director Seed Note',
              value: draft.seedNote.trim(),
              category: 'why',
              editableKind: 'text',
              focusSection: 'who',
              subField: 'seedNote',
            },
          },
        ]),
      );
    }
    draft.keyActionHighlights.forEach((hl, i) => {
      previewLines.push(lineText(`sec-4-hl-${i}`, `- ${hl}`));
    });
  }

  const activeBubbles =
    draft.promptBubbles && (draft.hasBubbleEdits || draft.promptBubbles.length > 0)
      ? draft.promptBubbles
      : buildBaselineBubblesForCharacterDraft(project, draft);

  const briefBubbles = activeBubbles.filter((b) => b.category !== 'previz_3d');
  if (briefBubbles.length > 0) {
    previewLines.push(lineText('blank-bubbles', ''));
    previewLines.push(
      lineText(
        'sec-bubbles-h',
        '## 1B. Style, 24-Film Discipline & Continuity Bubbles (Director Lock)',
      ),
    );
    briefBubbles.forEach((b, bIdx) => {
      const clauseRaw =
        b.authorityMode === 'lock_exact_prompt'
          ? b.promptClause.trim()
          : b.authorityMode === 'description_guides_ai'
            ? b.artistDescription.trim() || b.promptClause.trim()
            : b.promptClause.trim();
      const sanitizedClause = stripFlowForbiddenTokens(clauseRaw).text;
      const cleanLabel = stripFlowForbiddenTokens(b.customTitle ?? b.label).text || b.label;
      if (sanitizedClause) {
        previewLines.push(
          lineText(
            `sec-bubble-${bIdx}`,
            `- **${cleanLabel}**: ${sanitizedClause}`,
          ),
        );
      }
    });
  }

  if (draft.characterKey.toLowerCase().startsWith('freddie_')) {
    const hasPre28 = draft.looks.some((l) => l.watchAllowed === false) || draft.sceneNumbers.some((n) => n < 28);
    const hasPost28 = draft.looks.some((l) => l.watchAllowed === true) || draft.sceneNumbers.some((n) => n >= 28);
    previewLines.push(
      lineText(
        'sec-freddie-watch-chron',
        `- **Chronological Wristwatch Lock**: ${
          hasPre28 && hasPost28
            ? 'Looks pre-Scene 28 enforce bare watchless left wrist; Scene 28+ looks wear his small scratched stainless-steel 10th-birthday wristwatch on his left wrist.'
            : hasPre28
              ? 'Bare watchless left wrist enforced across all pre-Scene 28 plates.'
              : 'Wears his small scratched stainless-steel wristwatch on his left wrist across Scene 28+ plates.'
        }`,
      ),
    );
  }

  previewLines.push(lineText('blank-5', ''));
  previewLines.push(
    lineText('sec-5-h', '## 5. Dual-Deliverable Execution Instructions for Gemini Chat (PDF Packet + 16:9 Pure-Artwork Flow Master PNGs)'),
  );
  previewLines.push(
    lineText(
      'sec-5-1',
      `1. Generate each character turnaround, 2x2 expression bust, and prop plate in Sections 2 and 3 at 16:9 high resolution on solid \`${NEUTRAL_PLATE_HEX}\` (\`rgb(250, 245, 232)\`) with zero text labels or borders inside the artwork.`,
    ),
  );
  previewLines.push(
    lineText(
      'sec-5-2',
      '2. **Deliverable A — Printable Human Reference `.pdf` Packet**: Populate `entries = [...]` and execute the **verbatim static Python PDF builder script below** without changing its CSS margins, `#fcfaf5`/`#faf5e8` hex palette, `114mm` artwork frame, or Page-1 `Look Label | Look ID | Category | Scenes | Page` index columns.',
    ),
  );
  previewLines.push(
    lineText(
      'sec-5-3',
      draft.subjectType === 'animal'
        ? `3. **Deliverable B — Pure-Artwork \`3840 x 2160\` (\`16:9\`, \`< 10 MB\`) Pet Day/Night Master \`.png\` Sheets**: Call \`compose_flow_master_grid_3x2_16x9(...)\` below to export \`<Pet_Name>_Day_Master.png\` and a separate nocturnal 10-pose \`<Pet_Name>_Night_Master.png\` on solid \`${NEUTRAL_PLATE_HEX}\` with \`32px\` gutters and **zero text captions, zero \`+\` cross-hairs, and zero border lines** (never mix Day and Night lighting on the same sheet).`
        : `3. **Deliverable B — Pure-Artwork \`3840 x 2160\` (\`16:9\`, \`< 10 MB\`) 3-Column Human Character Master \`.png\` Sheet(s)**: Call \`compose_character_3col_master_16x9(turnaround_path, faces_2x2_path, arms_8pose_path, out_path)\` below to export one \`<Character_Name>_<PlateNN>_Sc<ExactSceneRanges>_<Short_Look_Label>_Master.png\` per costume on solid \`${NEUTRAL_PLATE_HEX}\` (\`1340x1980\` turnaround | \`1052x1980\` 2x2 faces with zero \`+\` cross-hairs | \`1240x1980\` outfit/age/wrist-locked 8-pose full-arm & hand continuity panel).`,
    ),
  );

  const dynamicPromptHalf = renderLinesToMarkdown(previewLines);
  const isAnimal = draft.subjectType === 'animal';
  const rigSpec = isAnimal
    ? 'Quadruped armature rig (spine, scapulae, hinged ears, balanced tail arc, paw contact plane at Z=0.0m, height ~0.32m).'
    : draft.subjectType === 'prop'
      ? 'Isolated articulated 3D prop proxy mesh with clean pivot origin at base center Z=0.0m.'
      : 'Articulated 1.72m biped mannequin rig with clean shoulder, elbow, pelvis, and ankle joint pivots aligned at Z=0.0m.';
  const props3d =
    draft.bundledProps.length > 0
      ? draft.bundledProps
          .map((p) => `${p.handle} (${strip2DPaintForBlender(p.visualDescriptor)})`)
          .join('; ')
      : 'None required';
  const bubble3dNotes = activeBubbles
    .map((b) => strip2DPaintForBlender(b.blenderClause?.trim() || b.artistDescription || b.promptClause))
    .filter(Boolean)
    .slice(0, 4)
    .join('; ');

  const blenderTurnaroundPrompt = [
    `BLENDER + HIGGSFIELD 3D TURNAROUND BLOCKOUT (${draft.handle} — ${draft.characterName}) AT 24.000 FPS`,
    `SCENE BUILDER / PLINTH: Neutral #808080 greybox turnaround studio plinth (radius 2.2m, Z=0.0m floor grid) under neutral 5200K three-point clay-shader area lamps.`,
    `CHARACTER / CREATURE ARMATURE: ${rigSpec} Looks synced: ${effectiveLooks.map((l) => `${l.handle} [F001-F360]`).join(', ')}.`,
    `ORTHOGRAPHIC TURNAROUND CAMERAS (50mm-85mm): Four locked tripod views at 0 deg Front, 90 deg Profile Right, 180 deg Rear, and 45 deg Three-Quarter Bust plus neutral facial socket targets (${effectiveLooks[0]?.expressions.slice(0, 4).join(', ') || 'Neutral'}).`,
    `PROP PROXY VOLUMES: ${props3d}.`,
    `HIGGSFIELD 3D MODEL NOTES: Clean untextured matte greybox geometry with crisp silhouette volumes; zero 2D paper textures.${bubble3dNotes ? ` ${bubble3dNotes}.` : ''}`,
  ]
    .map((line) => strip2DPaintForBlender(line))
    .join('\n');

  return {
    kind: 'character',
    targetKey: draft.characterKey,
    targetTitle: draft.characterName,
    sceneNumbers: [...draft.sceneNumbers],
    dynamicPromptHalf,
    staticPdfCodeHalf: STATIC_CHARACTER_SHEET_PDF_CODE,
    flowMasterPillowCode: STATIC_FLOW_MASTER_16X9_PILLOW_CODE,
    combinedCopyForChatText: composeCombinedChatPayload(
      dynamicPromptHalf,
      STATIC_CHARACTER_SHEET_PDF_CODE,
    ),
    blenderTurnaroundPrompt,
    usedGeminiEnrichment: false,
    previewLines,
  };
}

/**
 * Compiles the Scene / 360° 4-Wall & Prop Reference Sheet Prompt Package from interactive Bubble State.
 * Strictly leaves `STATIC_SCENE_SHEET_PDF_CODE` 100% immutable and byte-identical.
 */
export function buildScenePromptFromBubbles(
  project: ProjectPack,
  draft: SceneBubbleDraftState,
): ReferenceSheetChatPromptPackage {
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const sceneRangeText = compressSceneRanges(draft.sceneNumbers);
  const erasText = draft.eras.length > 0 ? draft.eras.join(' · ') : 'Present Timeline';
  const timesText = draft.timesOfDay.length > 0 ? draft.timesOfDay.join(' · ') : 'DAY';
  const slugBase = draft.locationKey.replace(/^loc_/, '').replace(/_/g, '-');

  const previewLines: PromptPreviewLine[] = [
    lineSegments('sc-h1', [
      {
        kind: 'text',
        text: '# Gemini Chat Production Brief — Scene, 360° 4-Wall & Prop Reference Image Plates (.png / .jpg) + Sheet (',
      },
      {
        kind: 'slot',
        slot: {
          slotId: 'loc-name',
          label: 'Location Name',
          value: draft.locationName,
          category: 'where',
          editableKind: 'text',
          focusSection: 'who',
          subField: 'locationName',
        },
      },
      { kind: 'text', text: ')' },
    ]),
    lineSegments('sc-meta-1', [
      { kind: 'text', text: `Project: **${project.projectTitle}** · Classification: **` },
      {
        kind: 'slot',
        slot: {
          slotId: 'loc-intext',
          label: 'INT./EXT.',
          value: draft.intExt,
          category: 'where',
          focusSection: 'who',
        },
      },
      { kind: 'text', text: '** · Handle: **`' },
      {
        kind: 'slot',
        slot: {
          slotId: 'loc-handle',
          label: 'Location @Handle',
          value: draft.handle,
          category: 'where',
          editableKind: 'text',
          focusSection: 'who',
          subField: 'handle',
        },
      },
      { kind: 'text', text: `\`** · Visual Aesthetic: **${styleSpec.shortTag}**` },
    ]),
    lineSegments('sc-flow-plate-rule', [
      {
        kind: 'text',
        text: `Google Flow Ingredient Output: Save each 360° 4-wall composite & isolated prop pass as an individual **.png / .jpg / .webp Reference Image Plate** (e.g., \`${draft.handle.replace(/^@+/, '')}.png\`) — Google Flow accepts image plates only, never .pdf files.`,
      },
    ]),
    lineSegments('sc-meta-2', [
      {
        kind: 'text',
        text: `Active Screenplay Footprint: **${draft.sceneNumbers.length} Scene(s)** (Scenes `,
      },
      {
        kind: 'slot',
        slot: {
          slotId: 'sc-scenes-range',
          label: 'Scenes',
          value: sceneRangeText,
          category: 'when',
          editableKind: 'scenes',
          focusSection: 'when_where',
        },
      },
      { kind: 'text', text: ')' },
    ]),
    lineSegments('sc-meta-3', [
      { kind: 'text', text: 'Story Eras: **' },
      {
        kind: 'slot',
        slot: {
          slotId: 'sc-eras',
          label: 'Eras',
          value: erasText,
          category: 'when',
          focusSection: 'when_where',
        },
      },
      { kind: 'text', text: '** · Lighting Clocks Required: **' },
      {
        kind: 'slot',
        slot: {
          slotId: 'sc-times',
          label: 'Lighting Clocks',
          value: timesText,
          category: 'when',
          focusSection: 'when_where',
        },
      },
      { kind: 'text', text: '**' },
    ]),
    lineText('sc-b1', ''),
    lineText('sc-s1-h', '## 1. Non-Negotiable Character-Free Architecture & Anti-CAD Rules'),
    lineText(
      'sc-s1-1',
      '- **100% Character-Free Plates**: Zero human figures, zero silhouettes, and zero pets in any room cutaway, 360° wall render, or POV plate.',
    ),
    lineText(
      'sc-s1-2',
      `- **Anti-CAD Painterly Lock**: Never render orthographic CAD blueprints or wireframes; paint authentic lived-in theatrical background plates matching: ${styleSpec.stylePromptClause}.`,
    ),
    lineSegments('sc-s1-3', [
      { kind: 'text', text: '- **Architectural & Lighting Continuity**: ' },
      {
        kind: 'slot',
        slot: {
          slotId: 'sc-arch-notes',
          label: 'Architectural Lighting Notes',
          value: draft.architecturalLightingNotes,
          category: 'where',
          editableKind: 'text',
          focusSection: 'when_where',
          subField: 'architecturalLightingNotes',
        },
      },
      { kind: 'text', text: ' (Foreground anchor: ' },
      {
        kind: 'slot',
        slot: {
          slotId: 'sc-fg',
          label: 'Foreground Anchor',
          value: draft.foregroundAnchor,
          category: 'where',
          editableKind: 'text',
          focusSection: 'when_where',
          subField: 'foregroundAnchor',
        },
      },
      { kind: 'text', text: '; Background anchor: ' },
      {
        kind: 'slot',
        slot: {
          slotId: 'sc-bg',
          label: 'Background Anchor',
          value: draft.backgroundAnchor,
          category: 'where',
          editableKind: 'text',
          focusSection: 'when_where',
          subField: 'backgroundAnchor',
        },
      },
      { kind: 'text', text: ').' },
    ]),
    lineText('sc-b2', ''),
    lineText('sc-s2-h', '## 2. Required Room Cutaways & Lighting Variants (`Category: "Scene"`)'),
  ];

  const effectivePlates =
    draft.roomPlates.length > 0
      ? draft.roomPlates
      : [
          {
            refId: `loc-${slugBase}-master-01`,
            handle: draft.handle,
            label: `${draft.locationName} — Wide Establishing Cutaway`,
            plateRole: 'Primary Cutaway' as const,
            visualDescriptor: draft.architecturalLightingNotes,
            negativeSurfaceLock: 'character-free architecture',
            sceneNumbers: draft.sceneNumbers,
            pdfName: 'SceneAndLocationReferenceSheets.pdf',
            pdfPage: 2,
          },
        ];

  effectivePlates.forEach((plate, idx) => {
    const pScenes = compressSceneRanges(
      plate.sceneNumbers.length > 0 ? plate.sceneNumbers : draft.sceneNumbers,
    );
    previewLines.push(
      lineSegments(`sc-plate-${idx}`, [
        { kind: 'text', text: `  ${idx + 1}. **` },
        {
          kind: 'slot',
          slot: {
            slotId: `plate-${idx}-label`,
            label: `Room Plate ${idx + 1}`,
            value: plate.label,
            category: 'where',
            editableKind: 'text',
            focusSection: 'looks',
            itemIndex: idx,
            subField: 'label',
          },
        },
        {
          kind: 'text',
          text: `** (\`look_id: "${plate.refId}"\` · Handle \`${plate.handle}\` · Scenes ${pScenes}): Character-free environment plate — `,
        },
        {
          kind: 'slot',
          slot: {
            slotId: `plate-${idx}-desc`,
            label: `Plate ${idx + 1} Description`,
            value: plate.visualDescriptor,
            category: 'where',
            editableKind: 'text',
            focusSection: 'looks',
            itemIndex: idx,
            subField: 'visualDescriptor',
          },
        },
      ]),
    );
  });

  const wallArtDesc =
    draft.wallArtBindings.length > 0
      ? draft.wallArtBindings
          .map((w) => `${w.label} (${w.handle}) locked strictly to ${w.boundWall}`)
          .join('; ')
      : 'locked framed wall art orientation across adjacent corner overlaps';

  previewLines.push(lineText('sc-b3', ''));
  previewLines.push(
    lineText(
      'sc-s3-h',
      '## 3. Character-Free `Room360Spec` 4-Wall Sequential Renders + Pillow `2x2` Composite (`Category: "Scene"`)',
    ),
  );
  previewLines.push(
    lineText(
      'sc-s3-intro',
      `- Render **4 separate 16:9 character-free wall plates** first (never ask the image model for a single-pass 2x2 collage), locking exact **${draft.room360Walls.doorCount} door(s)**, **${draft.room360Walls.windowCount} window(s)**, and \`wallArtBindings\` (${wallArtDesc}):`,
    ),
  );
  previewLines.push(
    lineSegments('sc-w-n', [
      { kind: 'text', text: '  1. **North Wall (0°)** (`north_0.png`): ' },
      {
        kind: 'slot',
        slot: {
          slotId: 'wall-north0',
          label: 'North Wall (0°)',
          value: draft.room360Walls.north0,
          category: 'wall360',
          editableKind: 'text',
          focusSection: 'walls360',
          subField: 'north0',
        },
      },
    ]),
  );
  previewLines.push(
    lineSegments('sc-w-e', [
      { kind: 'text', text: '  2. **East Wall (90°)** (`east_90.png`): ' },
      {
        kind: 'slot',
        slot: {
          slotId: 'wall-east90',
          label: 'East Wall (90°)',
          value: draft.room360Walls.east90,
          category: 'wall360',
          editableKind: 'text',
          focusSection: 'walls360',
          subField: 'east90',
        },
      },
    ]),
  );
  previewLines.push(
    lineSegments('sc-w-s', [
      { kind: 'text', text: '  3. **South Wall (180°)** (`south_180.png`): ' },
      {
        kind: 'slot',
        slot: {
          slotId: 'wall-south180',
          label: 'South Wall (180°)',
          value: draft.room360Walls.south180,
          category: 'wall360',
          editableKind: 'text',
          focusSection: 'walls360',
          subField: 'south180',
        },
      },
    ]),
  );
  previewLines.push(
    lineSegments('sc-w-w', [
      { kind: 'text', text: '  4. **West Wall (270°)** (`west_270.png`): ' },
      {
        kind: 'slot',
        slot: {
          slotId: 'wall-west270',
          label: 'West Wall (270°)',
          value: draft.room360Walls.west270,
          category: 'wall360',
          editableKind: 'text',
          focusSection: 'walls360',
          subField: 'west270',
        },
      },
    ]),
  );
  if (draft.wallArtBindings.length > 0) {
    draft.wallArtBindings.forEach((wb, idx) => {
      previewLines.push(
        lineSegments(`sc-wb-${idx}`, [
          { kind: 'text', text: `  - \`wallArtBinding\`: **${wb.label}** (\`${wb.handle}\`) -> locked on **` },
          {
            kind: 'slot',
            slot: {
              slotId: `wallart-${idx}`,
              label: `${wb.label} Wall Binding`,
              value: wb.boundWall,
              category: 'wall360',
              focusSection: 'wall_art',
              itemIndex: idx,
            },
          },
          { kind: 'text', text: `**` },
        ]),
      );
    });
  }
  previewLines.push(
    lineText(
      'sc-s3-outro',
      `- Then call \`compose_room_360_2x2_grid(north_0, east_90, south_180, west_270, "renders/loc-${slugBase}-360-grid.png")\` from the frozen static Python helper below to create the \`look_id: "loc-${slugBase}-360-grid"\` sheet page.`,
    ),
  );

  previewLines.push(lineText('sc-b4', ''));
  previewLines.push(
    lineText('sc-s4-h', '## 4. Chair-Free / Partial-Desk-Edge POV Sightline Plates (`Category: "Scene"`)'),
  );
  const povs =
    draft.chairFreePovNotes.length > 0
      ? draft.chairFreePovNotes
      : [
          `Seated/standing sightline (look_id: "loc-${slugBase}-pov-01") showing only the partial leading desk/table edge and zero empty chair back blocking the lens`,
        ];
  povs.forEach((pov, idx) => {
    previewLines.push(
      lineSegments(`sc-pov-${idx}`, [
        { kind: 'text', text: `- **Chair-Free Eyeline POV Plate ${idx + 1}**: ` },
        {
          kind: 'slot',
          slot: {
            slotId: `pov-${idx}`,
            label: `Chair-Free POV ${idx + 1}`,
            value: pov,
            category: 'pov',
            editableKind: 'text',
            focusSection: 'pov',
            itemIndex: idx,
          },
        },
      ]),
    );
  });

  previewLines.push(lineText('sc-b5', ''));
  previewLines.push(
    lineText('sc-s5-h', `## 5. Isolated Set Props on Solid \`${NEUTRAL_PLATE_HEX}\` (\`Category: "Prop"\`)`),
  );

  if (draft.isolatedProps.length > 0) {
    draft.isolatedProps.forEach((p, idx) => {
      const pScenes = compressSceneRanges(
        p.sceneNumbers.length > 0 ? p.sceneNumbers : draft.sceneNumbers,
      );
      previewLines.push(
        lineSegments(`sc-prop-${idx}`, [
          { kind: 'text', text: `  ${idx + 1}. **` },
          {
            kind: 'slot',
            slot: {
              slotId: `scprop-${idx}-label`,
              label: `Set Prop ${idx + 1}`,
              value: p.label,
              category: 'objects',
              editableKind: 'text',
              focusSection: 'objects',
              itemIndex: idx,
              subField: 'label',
            },
          },
          { kind: 'text', text: `** (\`look_id: "${p.refId}"\` · Category \`Prop\` · Handle \`` },
          {
            kind: 'slot',
            slot: {
              slotId: `scprop-${idx}-handle`,
              label: `Set Prop ${idx + 1} Handle`,
              value: p.handle,
              category: 'objects',
              editableKind: 'text',
              focusSection: 'objects',
              itemIndex: idx,
              subField: 'handle',
            },
          },
          {
            kind: 'text',
            text: `\` · Scenes ${pScenes}): Isolated hero prop on solid \`${NEUTRAL_PLATE_HEX}\` plate — `,
          },
          {
            kind: 'slot',
            slot: {
              slotId: `scprop-${idx}-desc`,
              label: `Set Prop ${idx + 1} Description`,
              value: p.visualDescriptor,
              category: 'objects',
              editableKind: 'text',
              focusSection: 'objects',
              itemIndex: idx,
              subField: 'visualDescriptor',
            },
          },
        ]),
      );
    });
  } else {
    previewLines.push(
      lineText(
        'sc-prop-empty',
        `  - Add dedicated \`Category: "Prop"\` pages on solid \`${NEUTRAL_PLATE_HEX}\` for key set-dressing hero objects handled in Scenes ${sceneRangeText}.`,
      ),
    );
  }

  if (draft.seedNote.trim()) {
    previewLines.push(lineText('sc-seed-b', ''));
    previewLines.push(
      lineSegments('sc-seed-line', [
        { kind: 'text', text: '- **Director Room & Atmosphere Seed**: ' },
        {
          kind: 'slot',
          slot: {
            slotId: 'sc-seed',
            label: 'Director Room Seed',
            value: draft.seedNote.trim(),
            category: 'why',
            editableKind: 'text',
            focusSection: 'who',
            subField: 'seedNote',
          },
        },
      ]),
    );
  }

  const activeBubbles =
    draft.promptBubbles && (draft.hasBubbleEdits || draft.promptBubbles.length > 0)
      ? draft.promptBubbles
      : buildBaselineBubblesForSceneDraft(project, draft);

  const briefBubbles = activeBubbles.filter((b) => b.category !== 'previz_3d');
  if (briefBubbles.length > 0) {
    previewLines.push(lineText('sc-bubbles-b', ''));
    previewLines.push(
      lineText(
        'sc-bubbles-h',
        '## 5B. Style, 24-Film Discipline & Lighting Bubbles (Director Lock)',
      ),
    );
    briefBubbles.forEach((b, bIdx) => {
      const clauseRaw =
        b.authorityMode === 'lock_exact_prompt'
          ? b.promptClause.trim()
          : b.authorityMode === 'description_guides_ai'
            ? b.artistDescription.trim() || b.promptClause.trim()
            : b.promptClause.trim();
      const sanitizedClause = stripFlowForbiddenTokens(clauseRaw).text;
      const cleanLabel = stripFlowForbiddenTokens(b.customTitle ?? b.label).text || b.label;
      if (sanitizedClause) {
        previewLines.push(
          lineText(
            `sc-bubble-${bIdx}`,
            `- **${cleanLabel}**: ${sanitizedClause}`,
          ),
        );
      }
    });
  }

  previewLines.push(lineText('sc-b6', ''));
  previewLines.push(
    lineText(
      'sc-s6-h',
      '## 6. Dual-Deliverable Execution Instructions for Gemini Chat (PDF Packet + 16:9 Pure-Artwork Day/Night Flow Master PNGs)',
    ),
  );
  previewLines.push(
    lineText(
      'sc-s6-1',
      `1. Render each character-free 2D cel/gouache wall/cutaway/POV plate, straight-on eye-level vehicle study (including 4-quadrant all-open rig — NEVER top-down overhead — plus character-free interior cabin views with **100% pure solid \`${NEUTRAL_PLATE_HEX}\` outside all windshields, side windows, and mirrors**), and isolated handheld prop group study on \`${NEUTRAL_PLATE_HEX}\` with **zero text captions, zero \`+\` cross-hair dividers, and zero dark cell borders**.`,
    ),
  );
  previewLines.push(
    lineText(
      'sc-s6-2',
      '2. **Deliverable A — Printable Human Reference `.pdf` Packet**: Stitch the 4 separate `N/E/S/W` wall renders via `compose_room_360_2x2_grid(...)` and run `build_scene_reference_pdf(...)` using the **verbatim frozen Python code below** without altering its CSS, `#fcfaf5`/`#faf5e8` hex values, `114mm` frame, or Page-1 `Look Label | Look ID | Category | Scenes | Page` columns.',
    ),
  );
  previewLines.push(
    lineText(
      'sc-s6-3',
      `3. **Deliverable B — Strictly Separated \`3840 x 2160\` (\`16:9\`, \`< 10 MB\`) Pure-Artwork \`3x2\` Flow Master \`.png\` Sheets**: Call \`compose_flow_master_grid_3x2_16x9(...)\` below to export **\`${slugBase.replace(/-/g, '_')}_Day_Master.png\`** (daytime plates ONLY), a separate **\`${slugBase.replace(/-/g, '_')}_Night_Master.png\`** when nocturnal scenes exist (nighttime / glowing-headlight / practical-lamp plates ONLY), and **\`${slugBase.replace(/-/g, '_')}_Sc${sceneRangeText.replace(/[^0-9-]+/g, '_')}_Props_Master.png\`** for active handheld props on solid \`${NEUTRAL_PLATE_HEX}\` (\`rgb(250, 245, 232)\`) with \`32px\` gutters and **zero text, zero \`+\` cross-hairs, zero tables, and zero divider lines** — NEVER mix Day and Night renders on the same Master sheet.`,
    ),
  );

  const dynamicPromptHalf = renderLinesToMarkdown(previewLines);
  const isNocturnal =
    draft.timesOfDay.some((t) => /NIGHT/i.test(t)) ||
    /\b(?:night|midnight|12:28|nocturnal)\b/i.test(draft.architecturalLightingNotes);
  const props3d =
    draft.isolatedProps.length > 0
      ? draft.isolatedProps
          .map((p) => `${p.handle} (${strip2DPaintForBlender(p.visualDescriptor)})`)
          .join('; ')
      : 'Tabletop spatial proxy volumes aligned at Z=0.76m';
  const bubble3dNotes = activeBubbles
    .map((b) => strip2DPaintForBlender(b.blenderClause?.trim() || b.artistDescription || b.promptClause))
    .filter(Boolean)
    .slice(0, 4)
    .join('; ');

  const blenderTurnaroundPrompt = [
    `BLENDER + HIGGSFIELD 3D SCENE BUILDER 360 GREYBOX (${draft.handle} — ${draft.locationName}) AT 24.000 FPS`,
    `01_ROOM_SHELL (4-WALL 360 ENCLOSURE): ${draft.intExt} 6.0m x 5.2m greybox room volume (${draft.room360Walls.doorCount} door portal, ${draft.room360Walls.windowCount} window opening). North 0 deg: ${strip2DPaintForBlender(draft.room360Walls.north0)}. East 90 deg: ${strip2DPaintForBlender(draft.room360Walls.east90)}. South 180 deg: ${strip2DPaintForBlender(draft.room360Walls.south180)}. West 270 deg: ${strip2DPaintForBlender(draft.room360Walls.west270)}.`,
    `02_FURNITURE_AND_PROPS: Foreground anchor (${strip2DPaintForBlender(draft.foregroundAnchor)}); background anchor (${strip2DPaintForBlender(draft.backgroundAnchor)}); proxy volumes: ${props3d}.`,
    `03_LIGHTING_MARKERS: ${
      isNocturnal
        ? 'Practical 2400K bedside/hallway point lamp + cool 6500K window fill portal.'
        : 'Directional 4800K window sun area lamp + soft neutral ambient room fill.'
    }`,
    `04_HIGGSFIELD_CAMERAS: Character-free 35mm establishing wide + chair-free 50mm eyeline POV cameras across F001-F360 (${draft.chairFreePovNotes.length} POV sightlines locked cleanly).${bubble3dNotes ? ` ${bubble3dNotes}.` : ''}`,
  ]
    .map((line) => strip2DPaintForBlender(line))
    .join('\n');

  return {
    kind: 'scene',
    targetKey: draft.locationKey,
    targetTitle: draft.locationName,
    sceneNumbers: [...draft.sceneNumbers],
    dynamicPromptHalf,
    staticPdfCodeHalf: STATIC_SCENE_SHEET_PDF_CODE,
    flowMasterPillowCode: STATIC_FLOW_MASTER_16X9_PILLOW_CODE,
    combinedCopyForChatText: composeCombinedChatPayload(
      dynamicPromptHalf,
      STATIC_SCENE_SHEET_PDF_CODE,
    ),
    blenderTurnaroundPrompt,
    usedGeminiEnrichment: false,
    previewLines,
  };
}

/**
 * Builds the Character Reference Sheet Gemini-Chat Prompt + Frozen Static PDF Builder Code package.
 * Strictly separates the Dynamic Character/Wardrobe/Prop Prompt Half from `STATIC_CHARACTER_SHEET_PDF_CODE`.
 */
export function buildCharacterSheetChatPromptPackage(
  project: ProjectPack,
  characterKey: string,
): ReferenceSheetChatPromptPackage {
  const draft = createCharacterBubbleDraftFromProject(project, characterKey);
  return buildCharacterPromptFromBubbles(project, draft);
}

/**
 * Builds the Scene / Location / 360° Wall & Prop Reference Sheet Gemini-Chat Prompt + Frozen Static PDF Code package.
 * Strictly separates the Dynamic Location/360°/POV/Prop Prompt Half from `STATIC_SCENE_SHEET_PDF_CODE`.
 */
export function buildSceneSheetChatPromptPackage(
  project: ProjectPack,
  locationKey: string,
): ReferenceSheetChatPromptPackage {
  const draft = createSceneBubbleDraftFromProject(project, locationKey);
  return buildScenePromptFromBubbles(project, draft);
}

export interface AutoFillCharacterResult {
  draft: CharacterBubbleDraftState;
  usedGemini: boolean;
  summary: string;
}

export interface AutoFillSceneResult {
  draft: SceneBubbleDraftState;
  usedGemini: boolean;
  summary: string;
}

function deterministicAutoFillCharacterFromSeed(
  project: ProjectPack,
  draft: CharacterBubbleDraftState,
  rawSeed: string,
): CharacterBubbleDraftState {
  const seed = rawSeed.trim();
  const footprint = computeSceneFootprintMetadata(project, draft.sceneNumbers);
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const combined = `${draft.characterName} ${seed}`.toLowerCase();

  const isAnimalSeed =
    draft.subjectType === 'animal' ||
    /\b(?:cat|kitten|calico|tabby|dog|puppy|pet|hound|fox|bird|owl|animal)\b/i.test(
      combined,
    );
  const subjectType: ReferenceSubjectType = isAnimalSeed ? 'animal' : draft.subjectType;

  // Infer character name if explicitly specified ("named Churro") or still generic default
  let nextName = draft.characterName;
  const namedMatch = /\b(?:named|called|Named|Called)\s+([A-Z][A-Za-z0-9'-]+(?:\s+[A-Z][A-Za-z0-9'-]+){0,2})/.exec(
    seed,
  );
  const isGenericDefault =
    /^new\s+(?:companion|character|pet|animated)/i.test(draft.characterName);

  if (namedMatch && draft.mode === 'create') {
    const rawExtracted = namedMatch[1].trim();
    nextName = rawExtracted.replace(/\b\w/g, (ch) => ch.toUpperCase());
  } else if (isGenericDefault && seed.length > 0) {
    if (/\bcat\b/i.test(seed) && /\bflores\b/i.test(seed)) {
      nextName = 'Flores Family Cat';
    } else if (/\bcalico\b/i.test(seed) && /\bcat\b/i.test(seed)) {
      nextName = 'Calico Household Cat';
    } else if (/\bcat\b/i.test(seed)) {
      nextName = 'Household Cat';
    } else if (/\bdog\b/i.test(seed)) {
      nextName = 'Family Dog';
    }
  }
  const nextHandle =
    nextName !== draft.characterName ||
    /^@(?:Custom|New)_/i.test(draft.handle) ||
    draft.handle.includes('Companion')
      ? sanitizePascalHandle(nextName, 'Custom_Subject_01')
      : draft.handle;
  const slugBase = slugifySlugToken(nextName, 'custom-subject');
  const pdfName =
    draft.looks[0]?.pdfName && nextName === draft.characterName
      ? draft.looks[0].pdfName
      : `${nextName.replace(/[^A-Za-z0-9]/g, '') || 'Character'}ReferenceSheets.pdf`;

  const dayScenes = footprint.validScenes.filter((n) => {
    const sc = project.scenes.find((s) => s.sceneNumber === n);
    return sc ? extractTimeOfDayToken(sc.slugline) !== 'NIGHT' : true;
  });
  const nightScenes = footprint.validScenes.filter((n) => {
    const sc = project.scenes.find((s) => s.sceneNumber === n);
    return sc ? extractTimeOfDayToken(sc.slugline) === 'NIGHT' : false;
  });

  if (subjectType === 'animal') {
    const coatDesc = seed
      ? `${seed.replace(/\.+$/, '')}; ${styleSpec.stylePromptClause}, consistent coat markings, whiskers, ear geometry, and expressive natural animal body language`
      : `Expressive warm-hearted household animal companion in ${styleSpec.stylePromptClause}, consistent coat patches, expressive eyes, and unforced natural posture`;

    const primaryLook: CharacterBubbleLookItem = {
      lookId: draft.looks[0]?.lookId || `look-${slugBase}-01`,
      handle: nextHandle,
      label: `${nextName} — Primary 4-View & 2x2 Expression Sheet`,
      archetype: 'turnaround_2x2_faces',
      visualDescriptor: coatDesc,
      expressions: [
        'Alert Ears Forward',
        'Curled Sleeping',
        'Side-Glancing Skeptical',
        'Warm Contented Blink',
      ],
      negativeSurfaceLock:
        'zero anthropomorphism, zero human clothing, exact coat patches across all views, solid #FAF5E8 matte background',
      sceneNumbers:
        dayScenes.length > 0 ? dayScenes : [...footprint.validScenes],
      isNocturnalCounterpart: false,
      pdfName,
      pdfPage: 2,
    };

    const poseSheetLook: CharacterBubbleLookItem = {
      lookId: `look-${slugBase}-poses-02`,
      handle: sanitizePascalHandle(`${nextName}_Poses_02`),
      label: `${nextName} — 10-Pose Everyday Behavior & Motif Sheet`,
      archetype: 'ten_pose_behavior_sheet',
      visualDescriptor: `10 everyday silent behavior poses for ${nextName}: doorway threshold perch, window-sill bird watch, curled nap, playful stretch, ankle weave, kitchen milk watch — matching exact markings in ${styleSpec.shortTag}`,
      expressions: [
        'Doorway Perch',
        'Curled Nap',
        'Morning Stretch',
        'Playful Stalk',
        'Threshold Watch',
      ],
      negativeSurfaceLock:
        'zero anthropomorphism, consistent silhouette across all 10 poses, solid #FAF5E8 matte background',
      sceneNumbers: [...footprint.validScenes],
      isNocturnalCounterpart: false,
      pdfName,
      pdfPage: 3,
    };

    const looks: CharacterBubbleLookItem[] = [primaryLook, poseSheetLook];
    if (
      nightScenes.length > 0 ||
      /\b(?:night|nocturnal|moonlit|midnight|hallway|dark)\b/i.test(seed)
    ) {
      looks.push({
        lookId: `look-${slugBase}-night-01b`,
        handle: sanitizePascalHandle(`${nextName}_Night_01b`),
        label: `${nextName} — Nocturnal Shading & Close-Up Face Counterpart`,
        archetype: 'nocturnal_closeup_study',
        visualDescriptor: `Nocturnal cool-indigo and warm practical hallway light counterpart of ${nextName} preserving identical coat markings with luminous dark-adapted pupils and whisker rim light`,
        expressions: ['Dilated Night Gaze', 'Quiet Hallway Watch', 'Moonlit Window Silhouette'],
        negativeSurfaceLock:
          'nocturnal hallway lighting only, zero daylight brightness wash, exact coat patches, solid #FAF5E8 matte plate',
        sceneNumbers:
          nightScenes.length > 0 ? nightScenes : [...footprint.validScenes],
        isNocturnalCounterpart: true,
        pdfName,
        pdfPage: 4,
      });
    }

    const nextProps = [...draft.bundledProps];
    const propHints: Array<{ regex: RegExp; refId: string; handle: `@${string}`; label: string; desc: string }> = [
      {
        regex: /\b(?:saucer|milk|dish|bowl)\b/i,
        refId: `prop-${slugBase}-saucer-01`,
        handle: sanitizePascalHandle(`${nextName}_Saucer_01`),
        label: 'Porcelain Milk Saucer & Food Bowl',
        desc: 'chipped cream-glazed porcelain saucer holding warm milk on solid #FAF5E8',
      },
      {
        regex: /\b(?:collar|bell|ribbon)\b/i,
        refId: `prop-${slugBase}-collar-01`,
        handle: sanitizePascalHandle(`${nextName}_Collar_01`),
        label: 'Woven Collar & Tiny Brass Bell',
        desc: 'worn red woven fabric collar with small tarnished brass bell on solid #FAF5E8',
      },
    ];
    for (const h of propHints) {
      if (h.regex.test(seed) && !nextProps.some((p) => p.refId === h.refId)) {
        nextProps.push({
          refId: h.refId,
          handle: h.handle,
          label: h.label,
          visualDescriptor: h.desc,
          negativeSurfaceLock: 'isolated tactile object on solid #FAF5E8, zero text',
          sceneNumbers: [...footprint.validScenes],
          pdfName,
          pdfPage: looks.length + nextProps.length + 2,
          sourceCategory: 'Character Prop',
        });
      }
    }

    const whyRoles = Array.from(
      new Set([
        ...draft.whyRoles,
        'Living-World Motif',
        'Silent Emotional Comfort',
        ...(nextProps.length > 0 ? ['Say Dog, See Dog Trigger'] : []),
      ]),
    );

    return {
      ...draft,
      subjectType: 'animal',
      characterName: nextName,
      handle: nextHandle,
      identitySummary:
        'Living-world domestic companion witnessing quiet everyday & nocturnal family beats',
      sceneNumbers: footprint.validScenes,
      eras: footprint.eras,
      timesOfDay: footprint.timesOfDay,
      locationAnchors: footprint.locationAnchors,
      keyActionHighlights: footprint.keyActionHighlights,
      looks,
      bundledProps: nextProps,
      whyRoles,
      seedNote: rawSeed,
    };
  }

  // Human / Prop deterministic seed enrichment
  const enrichedDesc = seed
    ? `${seed.replace(/\.+$/, '')}; ${styleSpec.stylePromptClause}`
    : draft.looks[0]?.visualDescriptor ?? styleSpec.stylePromptClause;

  const updatedLooks = draft.looks.map((l, idx) =>
    idx === 0
      ? {
          ...l,
          visualDescriptor: enrichedDesc,
          handle: nextHandle,
        }
      : l,
  );

  return {
    ...draft,
    characterName: nextName,
    handle: nextHandle,
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    locationAnchors: footprint.locationAnchors,
    keyActionHighlights: footprint.keyActionHighlights,
    looks: updatedLooks,
    seedNote: rawSeed,
  };
}

/**
 * Optional Gemini (`'gemini-4-hydrogen'`) + deterministic offline bubble auto-filler for Characters & Pets.
 * Populates ONLY structured bubble state (Who, Looks, Archetype, Props, Why, Negative Locks).
 * Never alters `STATIC_CHARACTER_SHEET_PDF_CODE`.
 */
export async function autoFillCharacterBubblesFromSeed(
  project: ProjectPack,
  draft: CharacterBubbleDraftState,
  seedNote: string,
  options?: {
    aiModelsEnabled?: boolean;
    customAiGenerator?: (prompt: string) => Promise<Partial<CharacterBubbleDraftState>>;
  },
): Promise<AutoFillCharacterResult> {
  const deterministic = deterministicAutoFillCharacterFromSeed(project, draft, seedNote);

  if (options?.customAiGenerator) {
    try {
      const patch = await options.customAiGenerator(
        `Seed: ${seedNote}\nProject: ${project.projectTitle}\nScenes: ${compressSceneRanges(draft.sceneNumbers)}`,
      );
      const merged: CharacterBubbleDraftState = {
        ...deterministic,
        ...patch,
        looks:
          Array.isArray(patch.looks) && patch.looks.length > 0
            ? patch.looks
            : deterministic.looks,
        bundledProps:
          Array.isArray(patch.bundledProps) && patch.bundledProps.length > 0
            ? patch.bundledProps
            : deterministic.bundledProps,
        whyRoles:
          Array.isArray(patch.whyRoles) && patch.whyRoles.length > 0
            ? patch.whyRoles
            : deterministic.whyRoles,
        seedNote,
      };
      return {
        draft: recalculateCharacterDraftFromScenes(project, merged, merged.sceneNumbers),
        usedGemini: true,
        summary: 'Auto-filled prompt bubbles with Gemini + synced scenes.',
      };
    } catch {
      return {
        draft: deterministic,
        usedGemini: false,
        summary: 'Auto-filled prompt bubbles offline from seed & linked scenes.',
      };
    }
  }

  const { apiKey } = resolveActiveGeminiApiKey();
  if (options?.aiModelsEnabled !== false && apiKey && seedNote.trim().length > 0) {
    try {
      const resp = await craftAiCore.requests.generateText({
        scopeKey: 'refSheet.autoFillCharacter',
        aiModelsEnabled: options?.aiModelsEnabled ?? true,
        apiKeyOverride: apiKey,
        contents: `Populate structured reference-sheet bubbles for "${project.projectTitle}" (${getVisualStylePresetSpec(project.visualStylePreset).shortTag}).
Director Seed Note: ${seedNote}
Current Subject Name: ${draft.characterName} (${draft.subjectType})
Linked Scenes: ${compressSceneRanges(draft.sceneNumbers)}
Rules: If subject is an animal or pet, choose archetype "turnaround_2x2_faces", "ten_pose_behavior_sheet", or "nocturnal_closeup_study" and NEVER include human clothing or human arm/wrist turnarounds. Keep all visual cues concise and #FAF5E8 clean.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subjectType: { type: Type.STRING },
            characterName: { type: Type.STRING },
            identitySummary: { type: Type.STRING },
            whyRoles: { type: Type.ARRAY, items: { type: Type.STRING } },
            looks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  archetype: { type: Type.STRING },
                  visualDescriptor: { type: Type.STRING },
                  expressions: { type: Type.ARRAY, items: { type: Type.STRING } },
                  negativeSurfaceLock: { type: Type.STRING },
                  isNocturnalCounterpart: { type: Type.BOOLEAN },
                },
              },
            },
          },
        },
      });
      if (!resp.ok) throw new Error(resp.reason ?? 'AI unavailable');

      const parsed = JSON.parse(resp.text || '{}') as {
        subjectType?: string;
        characterName?: string;
        identitySummary?: string;
        whyRoles?: string[];
        looks?: Array<{
          label?: string;
          archetype?: string;
          visualDescriptor?: string;
          expressions?: string[];
          negativeSurfaceLock?: string;
          isNocturnalCounterpart?: boolean;
        }>;
      };

      const nextType: ReferenceSubjectType =
        parsed.subjectType === 'animal' || parsed.subjectType === 'prop' || parsed.subjectType === 'human'
          ? parsed.subjectType
          : deterministic.subjectType;

      const nextName = parsed.characterName?.trim() || deterministic.characterName;
      const slugBase = slugifySlugToken(nextName, 'custom');
      const nextLooks: CharacterBubbleLookItem[] =
        Array.isArray(parsed.looks) && parsed.looks.length > 0
          ? parsed.looks.slice(0, 4).map((l, idx) => {
              const validArchetypes: CharacterLookArchetype[] = [
                'eight_arm_sleeve_study',
                'turnaround_2x2_faces',
                'ten_pose_behavior_sheet',
                'nocturnal_closeup_study',
                'framed_portrait_insert',
              ];
              const arch = validArchetypes.includes(l.archetype as CharacterLookArchetype)
                ? (l.archetype as CharacterLookArchetype)
                : nextType === 'animal'
                  ? 'turnaround_2x2_faces'
                  : 'eight_arm_sleeve_study';
              return {
                lookId:
                  deterministic.looks[idx]?.lookId ??
                  `look-${slugBase}-${String(idx + 1).padStart(2, '0')}`,
                handle:
                  idx === 0
                    ? sanitizePascalHandle(nextName)
                    : sanitizePascalHandle(`${nextName}_${idx + 1}`),
                label: l.label?.trim() || `${nextName} — Sheet ${idx + 1}`,
                archetype: nextType === 'animal' && arch === 'eight_arm_sleeve_study' ? 'turnaround_2x2_faces' : arch,
                visualDescriptor: l.visualDescriptor?.trim() || deterministic.looks[0].visualDescriptor,
                expressions:
                  Array.isArray(l.expressions) && l.expressions.length > 0
                    ? l.expressions
                    : deterministic.looks[0].expressions,
                negativeSurfaceLock:
                  l.negativeSurfaceLock?.trim() || deterministic.looks[0].negativeSurfaceLock,
                sceneNumbers: [...deterministic.sceneNumbers],
                isNocturnalCounterpart: Boolean(l.isNocturnalCounterpart),
                pdfName: deterministic.looks[0].pdfName,
                pdfPage: idx + 2,
              };
            })
          : deterministic.looks;

      const merged: CharacterBubbleDraftState = {
        ...deterministic,
        subjectType: nextType,
        characterName: nextName,
        handle: sanitizePascalHandle(nextName),
        identitySummary: parsed.identitySummary?.trim() || deterministic.identitySummary,
        whyRoles:
          Array.isArray(parsed.whyRoles) && parsed.whyRoles.length > 0
            ? parsed.whyRoles
            : deterministic.whyRoles,
        looks: nextLooks,
        seedNote,
      };
      return {
        draft: recalculateCharacterDraftFromScenes(project, merged, merged.sceneNumbers),
        usedGemini: true,
        summary: 'Auto-filled prompt bubbles with Gemini.',
      };
    } catch {
      // Deterministic offline fallback
    }
  }

  return {
    draft: deterministic,
    usedGemini: false,
    summary: 'Auto-filled prompt bubbles from seed & linked screenplay scenes.',
  };
}

export async function autoFillSceneBubblesFromSeed(
  project: ProjectPack,
  draft: SceneBubbleDraftState,
  seedNote: string,
  options?: {
    aiModelsEnabled?: boolean;
    customAiGenerator?: (prompt: string) => Promise<Partial<SceneBubbleDraftState>>;
  },
): Promise<AutoFillSceneResult> {
  const seed = seedNote.trim();
  const footprint = computeSceneFootprintMetadata(project, draft.sceneNumbers);
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);

  const deterministic: SceneBubbleDraftState = {
    ...draft,
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    architecturalLightingNotes: seed
      ? `${seed.replace(/\.+$/, '')}; ${styleSpec.stylePromptClause}`
      : draft.architecturalLightingNotes,
    seedNote,
  };

  if (options?.customAiGenerator) {
    try {
      const patch = await options.customAiGenerator(seed);
      const merged: SceneBubbleDraftState = {
        ...deterministic,
        ...patch,
        room360Walls: patch.room360Walls
          ? { ...deterministic.room360Walls, ...patch.room360Walls }
          : deterministic.room360Walls,
        seedNote,
      };
      return {
        draft: recalculateSceneDraftFromScenes(project, merged, merged.sceneNumbers),
        usedGemini: true,
        summary: 'Auto-filled Scene & 360° bubbles with Gemini.',
      };
    } catch {
      return {
        draft: deterministic,
        usedGemini: false,
        summary: 'Auto-filled Scene & 360° bubbles from seed & linked scenes.',
      };
    }
  }

  const { apiKey } = resolveActiveGeminiApiKey();
  if (options?.aiModelsEnabled !== false && apiKey && seed.length > 0) {
    try {
      const resp = await craftAiCore.requests.generateText({
        scopeKey: 'refSheet.autoFillScene',
        aiModelsEnabled: options?.aiModelsEnabled ?? true,
        apiKeyOverride: apiKey,
        contents: `Populate character-free 360-wall architectural bubbles for location "${draft.locationName}" in "${project.projectTitle}" (${styleSpec.shortTag}).
Director Seed: ${seed}
Scenes: ${compressSceneRanges(draft.sceneNumbers)}`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            architecturalLightingNotes: { type: Type.STRING },
            foregroundAnchor: { type: Type.STRING },
            backgroundAnchor: { type: Type.STRING },
            north0: { type: Type.STRING },
            east90: { type: Type.STRING },
            south180: { type: Type.STRING },
            west270: { type: Type.STRING },
          },
        },
      });
      if (!resp.ok) throw new Error(resp.reason ?? 'AI unavailable');
      const parsed = JSON.parse(resp.text || '{}') as Record<string, string>;
      const merged: SceneBubbleDraftState = {
        ...deterministic,
        architecturalLightingNotes:
          parsed.architecturalLightingNotes?.trim() || deterministic.architecturalLightingNotes,
        foregroundAnchor: parsed.foregroundAnchor?.trim() || deterministic.foregroundAnchor,
        backgroundAnchor: parsed.backgroundAnchor?.trim() || deterministic.backgroundAnchor,
        room360Walls: {
          ...deterministic.room360Walls,
          north0: parsed.north0?.trim() || deterministic.room360Walls.north0,
          east90: parsed.east90?.trim() || deterministic.room360Walls.east90,
          south180: parsed.south180?.trim() || deterministic.room360Walls.south180,
          west270: parsed.west270?.trim() || deterministic.room360Walls.west270,
        },
      };
      return {
        draft: merged,
        usedGemini: true,
        summary: 'Auto-filled Scene & 360° bubbles with Gemini.',
      };
    } catch {
      // Fall back deterministically
    }
  }

  return {
    draft: deterministic,
    usedGemini: false,
    summary: 'Auto-filled Scene & 360° bubbles from seed & linked scenes.',
  };
}

/**
 * Persists a Character / Pet Bubble Draft cleanly back into the active `ProjectPack`:
 * - Creates or updates `charactersByKey[characterKey]`
 * - Replaces/inserts `characterManifest` looks
 * - Links or unlinks `characterKey` on `project.scenes`
 * - Upserts bundled `Character Prop` entries into `sceneSheetManifest` & `customTriggerProps`
 * - Saves structured `bubbleConfigs.characters[characterKey]` for lossless IndexedDB reload
 */
export function applyCharacterBubbleDraftToProject(
  project: ProjectPack,
  draft: CharacterBubbleDraftState,
): { updatedProject: ProjectPack; savedKey: string; summaryBanner: string } {
  const cleanName = draft.characterName.trim() || 'Untitled Character';
  const charKey = draft.characterKey.trim() || makeUniqueCharacterKey(project, cleanName);
  const primaryHandle = sanitizePascalHandle(draft.handle || cleanName);
  const footprint = computeSceneFootprintMetadata(project, draft.sceneNumbers);
  const linkedSceneSet = new Set(footprint.validScenes);

  const normalizedDraft: CharacterBubbleDraftState = {
    ...draft,
    mode: 'existing',
    characterKey: charKey,
    characterName: cleanName,
    handle: primaryHandle,
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    locationAnchors: footprint.locationAnchors,
    keyActionHighlights: footprint.keyActionHighlights,
    promptBubbles: draft.promptBubbles?.map((b) => ({ ...b })),
    hasBubbleEdits: Boolean(draft.hasBubbleEdits),
    updatedAtIso: new Date().toISOString(),
  };

  const firstLook = normalizedDraft.looks[0];
  const nextCharactersByKey = {
    ...project.charactersByKey,
    [charKey]: {
      ...(project.charactersByKey[charKey] ?? {}),
      key: charKey,
      lookRefId: firstLook?.lookId ?? `look-${slugifySlugToken(cleanName)}-01`,
      characterName: cleanName,
      ageEra: normalizedDraft.identitySummary || 'Featured Cast',
      wardrobeSummary: firstLook?.visualDescriptor ?? '',
      voiceProfileId: project.charactersByKey[charKey]?.voiceProfileId ?? charKey,
      referenceSheetPdf: firstLook?.pdfName ?? `${cleanName.replace(/[^A-Za-z0-9]/g, '')}ReferenceSheets.pdf`,
      visualDescriptor: firstLook?.visualDescriptor ?? '',
      nameAliases: Array.from(
        new Set([
          ...(project.charactersByKey[charKey]?.nameAliases ?? []),
          cleanName,
        ]),
      ),
    },
  };

  // Replace manifest entries belonging to this characterKey while preserving order of others
  const remainingManifest = project.characterManifest.filter(
    (c) => c.characterKey !== charKey,
  );
  const newEntries: ProjectCharacterManifestEntry[] = normalizedDraft.looks.map((look, idx) => ({
    lookId: look.lookId,
    handle: idx === 0 && normalizedDraft.looks.length === 1 ? primaryHandle : look.handle,
    characterKey: charKey,
    characterName: cleanName,
    speakerId: charKey,
    label: look.label,
    pdfName: look.pdfName,
    pdfPage: look.pdfPage || idx + 2,
    visualDescriptor: look.visualDescriptor,
    negativeSurfaceLock: look.negativeSurfaceLock,
    sceneNumbers:
      look.sceneNumbers.length > 0 ? [...look.sceneNumbers] : [...footprint.validScenes],
    watchAllowed: normalizedDraft.subjectType === 'animal' ? false : look.watchAllowed,
  }));

  const nextCharacterManifest = [...remainingManifest, ...newEntries];

  // Upsert bundled props into sceneSheetManifest & customTriggerProps
  const nextSceneSheetManifest = project.sceneSheetManifest.map((s) => ({
    ...s,
    sceneNumbers: [...s.sceneNumbers],
  }));
  const nextCustomTriggerProps = project.customTriggerProps.map((p) => ({
    ...p,
    keywords: [...p.keywords],
    sceneNumbers: [...(p.sceneNumbers ?? [])],
  }));

  for (const prop of normalizedDraft.bundledProps) {
    const pScenes =
      prop.sceneNumbers.length > 0 ? prop.sceneNumbers : [...footprint.validScenes];
    const sheetIdx = nextSceneSheetManifest.findIndex(
      (s) => s.kind === 'prop' && (s.refId === prop.refId || s.handle === prop.handle),
    );
    if (sheetIdx >= 0) {
      nextSceneSheetManifest[sheetIdx] = {
        ...nextSceneSheetManifest[sheetIdx],
        label: prop.label,
        handle: prop.handle,
        visualDescriptor: prop.visualDescriptor,
        negativeSurfaceLock: prop.negativeSurfaceLock,
        sceneNumbers: Array.from(
          new Set([...nextSceneSheetManifest[sheetIdx].sceneNumbers, ...pScenes]),
        ).sort((a, b) => a - b),
      };
    } else {
      nextSceneSheetManifest.push({
        refId: prop.refId,
        handle: prop.handle,
        kind: 'prop',
        label: prop.label,
        pdfName: prop.pdfName,
        pdfPage: prop.pdfPage,
        visualDescriptor: prop.visualDescriptor,
        negativeSurfaceLock: prop.negativeSurfaceLock,
        sceneNumbers: [...pScenes],
      });
    }

    const trigIdx = nextCustomTriggerProps.findIndex(
      (p) => p.propId === prop.refId || p.handle === prop.handle,
    );
    const kw =
      slugifySlugToken(prop.label)
        .split('-')
        .find((t) => t.length >= 4) ?? prop.refId;
    if (trigIdx >= 0) {
      nextCustomTriggerProps[trigIdx] = {
        ...nextCustomTriggerProps[trigIdx],
        label: prop.label,
        handle: prop.handle,
        visualDescriptor: prop.visualDescriptor,
        sceneNumbers: Array.from(
          new Set([...(nextCustomTriggerProps[trigIdx].sceneNumbers ?? []), ...pScenes]),
        ).sort((a, b) => a - b),
      };
    } else {
      nextCustomTriggerProps.push({
        propId: prop.refId,
        handle: prop.handle,
        label: prop.label,
        keywords: [kw],
        pdfName: prop.pdfName,
        pdfPage: prop.pdfPage,
        visualDescriptor: prop.visualDescriptor,
        negativeSurfaceLock: prop.negativeSurfaceLock,
        sceneNumbers: [...pScenes],
      });
    }
  }

  // Sync scene characterKeys cleanly across all scenes
  const nextScenes = project.scenes.map((scene) => {
    const hasKey = scene.characterKeys.includes(charKey);
    const shouldHaveKey = linkedSceneSet.has(scene.sceneNumber);
    if (shouldHaveKey && !hasKey) {
      return { ...scene, characterKeys: [...scene.characterKeys, charKey] };
    }
    if (!shouldHaveKey && hasKey) {
      return {
        ...scene,
        characterKeys: scene.characterKeys.filter((k) => k !== charKey),
      };
    }
    return scene;
  });

  const updatedProject: ProjectPack = {
    ...project,
    updatedAtIso: new Date().toISOString(),
    scenes: nextScenes,
    charactersByKey: nextCharactersByKey,
    characterManifest: nextCharacterManifest,
    sceneSheetManifest: nextSceneSheetManifest,
    customTriggerProps: nextCustomTriggerProps,
    bubbleConfigs: {
      ...(project.bubbleConfigs ?? {}),
      characters: {
        ...(project.bubbleConfigs?.characters ?? {}),
        [charKey]: normalizedDraft,
      },
    },
  };

  return {
    updatedProject,
    savedKey: charKey,
    summaryBanner: `Saved ${cleanName} (${normalizedDraft.looks.length} sheet look(s) · ${footprint.validScenes.length} linked scene(s)) to ${project.projectTitle}.`,
  };
}

/**
 * Persists a Scene & 360° Bubble Draft cleanly back into the active `ProjectPack`.
 */
export function applySceneBubbleDraftToProject(
  project: ProjectPack,
  draft: SceneBubbleDraftState,
): { updatedProject: ProjectPack; savedKey: string; summaryBanner: string } {
  const cleanName = draft.locationName.trim() || 'Untitled Room';
  const locKey = draft.locationKey.trim() || makeUniqueLocationKey(project, cleanName);
  const primaryHandle = sanitizePascalHandle(draft.handle || cleanName);
  const footprint = computeSceneFootprintMetadata(project, draft.sceneNumbers);
  const linkedSceneSet = new Set(footprint.validScenes);

  const normalizedDraft: SceneBubbleDraftState = {
    ...draft,
    mode: 'existing',
    locationKey: locKey,
    locationName: cleanName,
    handle: primaryHandle,
    sceneNumbers: footprint.validScenes,
    eras: footprint.eras,
    timesOfDay: footprint.timesOfDay,
    promptBubbles: draft.promptBubbles?.map((b) => ({ ...b })),
    hasBubbleEdits: Boolean(draft.hasBubbleEdits),
    updatedAtIso: new Date().toISOString(),
  };

  const propIds = Array.from(
    new Set([
      ...normalizedDraft.isolatedProps.map((p) => p.refId),
      ...normalizedDraft.wallArtBindings.map((w) => w.artId),
    ]),
  );

  const nextLocationsByKey = {
    ...project.locationsByKey,
    [locKey]: {
      ...(project.locationsByKey[locKey] ?? {}),
      key: locKey,
      canonicalRoomRef:
        normalizedDraft.roomPlates[0]?.refId ?? `loc-${slugifySlugToken(cleanName)}-01`,
      name: cleanName,
      region: project.locationsByKey[locKey]?.region ?? 'Feature Production Set',
      isInterior: normalizedDraft.intExt !== 'EXT.',
      architectureAndLighting: normalizedDraft.architecturalLightingNotes,
      foregroundAnchor: normalizedDraft.foregroundAnchor,
      backgroundAnchor: normalizedDraft.backgroundAnchor,
      environmentalClock: footprint.timesOfDay.join(' / '),
      canonicalProps: propIds,
    },
  };

  const nextSceneSheetManifest = project.sceneSheetManifest.filter(
    (s) => !(s.kind === 'scene' && s.locationKey === locKey),
  );
  for (const plate of normalizedDraft.roomPlates) {
    nextSceneSheetManifest.push({
      refId: plate.refId,
      handle: plate.handle,
      kind: 'scene',
      locationKey: locKey,
      label: plate.label,
      pdfName: plate.pdfName,
      pdfPage: plate.pdfPage,
      visualDescriptor: plate.visualDescriptor,
      negativeSurfaceLock: plate.negativeSurfaceLock,
      sceneNumbers:
        plate.sceneNumbers.length > 0 ? [...plate.sceneNumbers] : [...footprint.validScenes],
    });
  }

  const nextCustomTriggerProps = project.customTriggerProps.map((p) => ({
    ...p,
    keywords: [...p.keywords],
    sceneNumbers: [...(p.sceneNumbers ?? [])],
  }));

  for (const prop of normalizedDraft.isolatedProps) {
    const pScenes =
      prop.sceneNumbers.length > 0 ? prop.sceneNumbers : [...footprint.validScenes];
    const sheetIdx = nextSceneSheetManifest.findIndex(
      (s) => s.kind === 'prop' && (s.refId === prop.refId || s.handle === prop.handle),
    );
    if (sheetIdx >= 0) {
      nextSceneSheetManifest[sheetIdx] = {
        ...nextSceneSheetManifest[sheetIdx],
        label: prop.label,
        handle: prop.handle,
        visualDescriptor: prop.visualDescriptor,
        negativeSurfaceLock: prop.negativeSurfaceLock,
        sceneNumbers: Array.from(
          new Set([...nextSceneSheetManifest[sheetIdx].sceneNumbers, ...pScenes]),
        ).sort((a, b) => a - b),
      };
    } else {
      nextSceneSheetManifest.push({
        refId: prop.refId,
        handle: prop.handle,
        kind: 'prop',
        label: prop.label,
        pdfName: prop.pdfName,
        pdfPage: prop.pdfPage,
        visualDescriptor: prop.visualDescriptor,
        negativeSurfaceLock: prop.negativeSurfaceLock,
        sceneNumbers: [...pScenes],
      });
    }

    const trigIdx = nextCustomTriggerProps.findIndex(
      (p) => p.propId === prop.refId || p.handle === prop.handle,
    );
    const kw =
      slugifySlugToken(prop.label)
        .split('-')
        .find((t) => t.length >= 4) ?? prop.refId;
    if (trigIdx >= 0) {
      nextCustomTriggerProps[trigIdx] = {
        ...nextCustomTriggerProps[trigIdx],
        label: prop.label,
        handle: prop.handle,
        visualDescriptor: prop.visualDescriptor,
        sceneNumbers: Array.from(
          new Set([...(nextCustomTriggerProps[trigIdx].sceneNumbers ?? []), ...pScenes]),
        ).sort((a, b) => a - b),
      };
    } else {
      nextCustomTriggerProps.push({
        propId: prop.refId,
        handle: prop.handle,
        label: prop.label,
        keywords: [kw],
        pdfName: prop.pdfName,
        pdfPage: prop.pdfPage,
        visualDescriptor: prop.visualDescriptor,
        negativeSurfaceLock: prop.negativeSurfaceLock,
        sceneNumbers: [...pScenes],
      });
    }
  }

  const nextScenes =
    normalizedDraft.assignAsPrimaryLocation && linkedSceneSet.size > 0
      ? project.scenes.map((s) =>
          linkedSceneSet.has(s.sceneNumber) ? { ...s, locationKey: locKey } : s,
        )
      : project.scenes;

  const updatedProject: ProjectPack = {
    ...project,
    updatedAtIso: new Date().toISOString(),
    scenes: nextScenes,
    locationsByKey: nextLocationsByKey,
    sceneSheetManifest: nextSceneSheetManifest,
    customTriggerProps: nextCustomTriggerProps,
    bubbleConfigs: {
      ...(project.bubbleConfigs ?? {}),
      scenes: {
        ...(project.bubbleConfigs?.scenes ?? {}),
        [locKey]: normalizedDraft,
      },
    },
  };

  return {
    updatedProject,
    savedKey: locKey,
    summaryBanner: `Saved ${cleanName} (${normalizedDraft.roomPlates.length} room plate(s) · ${normalizedDraft.isolatedProps.length} prop(s) · ${footprint.validScenes.length} scene(s)) to ${project.projectTitle}.`,
  };
}

/**
 * Optional `@google/genai` (`'gemini-4-hydrogen'`) refinement of ONLY the Dynamic Prompt Half.
 * Never touches or regenerates `STATIC_CHARACTER_SHEET_PDF_CODE` or `STATIC_SCENE_SHEET_PDF_CODE`—
 * re-attaches the exact frozen static code constant byte-for-byte after AI prompt enrichment!
 */
export async function enrichReferenceSheetDynamicPromptWithGemini(
  basePackage: ReferenceSheetChatPromptPackage,
  project: ProjectPack,
  customGenerator?: (basePrompt: string) => Promise<string>,
): Promise<ReferenceSheetChatPromptPackage> {
  const frozenStaticHalf =
    basePackage.kind === 'character'
      ? STATIC_CHARACTER_SHEET_PDF_CODE
      : STATIC_SCENE_SHEET_PDF_CODE;

  let generator = customGenerator;
  if (!generator) {
    const { apiKey } = resolveActiveGeminiApiKey();
    if (!apiKey) {
      return basePackage;
    }
    generator = async (promptDraft: string) => {
      const resp = await craftAiCore.requests.generateText({
        scopeKey: `refSheet.enrich.${basePackage.targetKey}`,
        apiKeyOverride: apiKey,
        contents: `Enrich this ${basePackage.kind === 'character' ? 'Character Turnaround & Prop' : 'Scene, 360-Wall, Chair-Free POV & Prop'} production brief for "${project.projectTitle}" (${basePackage.targetTitle}) with concrete visual continuity notes while keeping every look_id, scene range, #FAF5E8 plate rule, and section heading intact. Output ONLY the enriched markdown dynamic brief (do NOT output any Python or HTML code):\n\n${promptDraft}`,
      });
      return resp.ok ? resp.text : '';
    };
  }

  try {
    const refinedDynamic = (await generator(basePackage.dynamicPromptHalf)).trim();
    if (!refinedDynamic) return basePackage;

    return {
      ...basePackage,
      dynamicPromptHalf: refinedDynamic,
      staticPdfCodeHalf: frozenStaticHalf,
      combinedCopyForChatText: composeCombinedChatPayload(refinedDynamic, frozenStaticHalf),
      usedGeminiEnrichment: true,
    };
  } catch {
    return basePackage;
  }
}
