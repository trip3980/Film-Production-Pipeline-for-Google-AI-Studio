// SPDX-License-Identifier: Apache-2.0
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

// ============================================================================
// DYNAMIC SCRIPT SCANNER & CHAT PROMPT PACKAGE BUILDERS
// ============================================================================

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
  combinedCopyForChatText: string;
  usedGeminiEnrichment: boolean;
}

function compressSceneRanges(nums: readonly number[]): string {
  const sorted = Array.from(new Set(nums)).sort((a, b) => a - b);
  if (sorted.length === 0) return 'All Applicable Scenes';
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

function extractTimeOfDayToken(slugline: string): string {
  const parts = slugline.split(/\s+-\s+/).map((p) => p.trim());
  const tail = parts[parts.length - 1] ?? 'DAY';
  if (/\b(?:NIGHT|MIDNIGHT)\b/i.test(tail)) return 'NIGHT';
  if (/\b(?:DAWN|MORNING)\b/i.test(tail)) return 'MORNING / DAWN';
  if (/\b(?:DUSK|EVENING|SUNSET|LATE AFTERNOON)\b/i.test(tail)) return 'DUSK / EVENING';
  return 'DAY';
}

export function listProjectCharacterTargets(
  project: ProjectPack,
): Array<{ characterKey: string; characterName: string; lookCount: number; sceneCount: number }> {
  const keys = new Set<string>(Object.keys(project.charactersByKey));
  for (const m of project.characterManifest) keys.add(m.characterKey);
  for (const s of project.scenes) {
    for (const ck of s.characterKeys) keys.add(ck);
  }

  return Array.from(keys)
    .map((characterKey) => {
      const spec = project.charactersByKey[characterKey];
      const looks = project.characterManifest.filter((c) => c.characterKey === characterKey);
      const sceneSet = new Set<number>();
      for (const s of project.scenes) {
        if (s.characterKeys.includes(characterKey)) sceneSet.add(s.sceneNumber);
      }
      for (const l of looks) {
        for (const n of l.sceneNumbers) sceneSet.add(n);
      }
      const characterName =
        spec?.characterName ??
        looks[0]?.characterName ??
        characterKey
          .split('_')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');
      return {
        characterKey,
        characterName,
        lookCount: Math.max(1, looks.length),
        sceneCount: sceneSet.size,
      };
    })
    .sort((a, b) => b.sceneCount - a.sceneCount || a.characterName.localeCompare(b.characterName));
}

export function listProjectLocationTargets(
  project: ProjectPack,
): Array<{ locationKey: string; locationName: string; plateCount: number; sceneCount: number }> {
  const keys = new Set<string>(Object.keys(project.locationsByKey));
  for (const s of project.scenes) keys.add(s.locationKey);

  return Array.from(keys)
    .map((locationKey) => {
      const loc = project.locationsByKey[locationKey];
      const sceneNums = project.scenes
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
        locationName: loc?.name ?? plates[0]?.label ?? locationKey,
        plateCount: Math.max(1, plates.length),
        sceneCount: sceneNums.length,
      };
    })
    .sort((a, b) => b.sceneCount - a.sceneCount || a.locationName.localeCompare(b.locationName));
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

  // Identify character-held / tactile props appearing across this character's scenes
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
    .map((s) => `Scene ${s.sceneNumber} (${s.era}, ${extractTimeOfDayToken(s.slugline)}): ${s.stagingActionBeat}`);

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

function composeCombinedChatPayload(dynamicPromptHalf: string, staticPdfCodeHalf: string): string {
  return [
    dynamicPromptHalf.trim(),
    '',
    '---',
    '### FROZEN UNIVERSAL PDF BUILDER CODE (USE VERBATIM — DO NOT ALTER CSS, MARGINS, PALETTE, OR PAGE-1 TABLE COLUMNS)',
    '```python',
    staticPdfCodeHalf,
    '```',
  ].join('\n');
}

/**
 * Builds the Character Reference Sheet Gemini-Chat Prompt + Frozen Static PDF Builder Code package.
 * Strictly separates the Dynamic Character/Wardrobe/Prop Prompt Half from `STATIC_CHARACTER_SHEET_PDF_CODE`.
 */
export function buildCharacterSheetChatPromptPackage(
  project: ProjectPack,
  characterKey: string,
): ReferenceSheetChatPromptPackage {
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const report = scanProjectCharacterAppearances(project, characterKey);
  const sceneRangeText = compressSceneRanges(report.sceneNumbers);

  const lookLines =
    report.looks.length > 0
      ? report.looks.map(
          (look, idx) =>
            `  ${idx + 1}. **${look.label}** (\`look_id: "${look.lookId}"\` · Handle \`${look.handle}\` · Scenes ${compressSceneRanges(look.sceneNumbers)}):\n` +
            `     - Turnaround Lock: Single-character 1-look model sheet on solid matte \`${NEUTRAL_PLATE_HEX}\` plate; 8-arm multi-angle views (${EIGHT_ARM_REQUIRED_ANGLES.join(', ')}).\n` +
            `     - Wardrobe & Proportions: ${look.visualDescriptor}\n` +
            `     - Negative Surface Locks: ${look.negativeSurfaceLock}`,
        )
      : [
          `  1. **${report.characterName} — Primary Screen Wardrobe** (\`look_id: "look-${report.characterKey.replace(/_/g, '-')}-01"\` · Scenes ${sceneRangeText}):\n` +
            `     - Turnaround Lock: Single-character 1-look model sheet on solid matte \`${NEUTRAL_PLATE_HEX}\` plate; 8-arm multi-angle views (${EIGHT_ARM_REQUIRED_ANGLES.join(', ')}).\n` +
            `     - Style Lock: ${styleSpec.stylePromptClause}\n` +
            `     - Negative Surface Locks: ${styleSpec.defaultNegativeLock}`,
        ];

  const propLines =
    report.characterHeldProps.length > 0
      ? report.characterHeldProps.map(
          (p, idx) =>
            `  ${idx + 1}. **${p.label}** (\`look_id: "${p.refId}"\` · Category \`Character Prop\` · Handle \`${p.handle}\` · Scenes ${compressSceneRanges(p.sceneNumbers)}): Isolated object study on solid \`${NEUTRAL_PLATE_HEX}\` background — ${p.visualDescriptor}`,
        )
      : [
          `  - Include any tactile personal hand-prop carried by ${report.characterName} as its own dedicated \`Category: "Character Prop"\` page on solid \`${NEUTRAL_PLATE_HEX}\` so Google Flow Studio auto-wires it cleanly.`,
        ];

  const dynamicPromptHalf = [
    `# Gemini Chat Production Brief — Character Reference Sheet PDF (${report.characterName})`,
    `Project: **${project.projectTitle}** · Visual Aesthetic: **${styleSpec.shortTag}**`,
    `Active Screenplay Footprint: **${report.sceneNumbers.length} Scene(s)** (Scenes ${sceneRangeText})`,
    `Story Eras: **${report.eras.join(' · ')}** · Lighting Conditions: **${report.timesOfDay.join(' · ')}**`,
    '',
    '## 1. Non-Negotiable Visual & Turnaround Rules',
    `- Render **strictly 1 character and 1 outfit per page** on a solid flat \`${NEUTRAL_PLATE_HEX}\` cel-cream paper plate (never multi-character lineup grids).`,
    `- Every character outfit page must show the full **8-arm multi-angle turnaround** (${EIGHT_ARM_REQUIRED_ANGLES.join(', ')}) with identical head-to-shoulder ratio, hair silhouette, and hemline geometry across every angle.`,
    `- Style clause: ${styleSpec.stylePromptClause}.`,
    '- Zero floating typography, zero callout leader lines inside the `#FAF5E8` artwork box, and zero readable English print on clothing or paper.',
    '',
    '## 2. Chronological Outfits (`Category: "Character"`) Required Across the Script',
    ...lookLines,
    '',
    '## 3. Bundled Character-Held Props (`Category: "Character Prop"`) to Include in This PDF',
    ...propLines,
    ...(report.keyActionHighlights.length > 0
      ? [
          '',
          '## 4. Dramatic Staging Context from the Screenplay',
          ...report.keyActionHighlights.map((line) => `- ${line}`),
        ]
      : []),
    '',
    '## 5. Deliverable Execution Instructions for Gemini Chat',
    `1. Generate each image listed in Sections 2 and 3 at 16:9 high resolution on solid \`${NEUTRAL_PLATE_HEX}\`.`,
    '2. Populate `entries = [...]` and execute the **verbatim static Python PDF builder script below** without changing its CSS margins, `#fcfaf5`/`#faf5e8` hex palette, `114mm` artwork frame, or Page-1 `Look Label | Look ID | Category | Scenes | Page` index columns.',
    '3. Drop the exported `.pdf` directly into **Google Flow Studio -> + Add Ingredients (Single or Batch)** to slice and auto-wire every look and prop automatically.',
  ].join('\n');

  return {
    kind: 'character',
    targetKey: report.characterKey,
    targetTitle: report.characterName,
    sceneNumbers: report.sceneNumbers,
    dynamicPromptHalf,
    staticPdfCodeHalf: STATIC_CHARACTER_SHEET_PDF_CODE,
    combinedCopyForChatText: composeCombinedChatPayload(
      dynamicPromptHalf,
      STATIC_CHARACTER_SHEET_PDF_CODE,
    ),
    usedGeminiEnrichment: false,
  };
}

/**
 * Builds the Scene / Location / 360° Wall & Prop Reference Sheet Gemini-Chat Prompt + Frozen Static PDF Code package.
 * Strictly separates the Dynamic Location/360°/POV/Prop Prompt Half from `STATIC_SCENE_SHEET_PDF_CODE`.
 */
export function buildSceneSheetChatPromptPackage(
  project: ProjectPack,
  locationKey: string,
): ReferenceSheetChatPromptPackage {
  const styleSpec = getVisualStylePresetSpec(project.visualStylePreset);
  const report = scanProjectLocationAppearances(project, locationKey);
  const sceneRangeText = compressSceneRanges(report.sceneNumbers);
  const slugBase = report.locationKey.replace(/^loc_/, '').replace(/_/g, '-');

  const plateLines =
    report.roomPlates.length > 0
      ? report.roomPlates.map(
          (plate, idx) =>
            `  ${idx + 1}. **${plate.label}** (\`look_id: "${plate.refId}"\` · Handle \`${plate.handle}\` · Scenes ${compressSceneRanges(plate.sceneNumbers)}): Character-free environment plate — ${plate.visualDescriptor}`,
        )
      : [
          `  1. **${report.locationName} — Wide Establishing Cutaway** (\`look_id: "loc-${slugBase}-master-01"\` · Scenes ${sceneRangeText}): Character-free ${report.intExtSummary} plate — ${report.architecturalLightingNotes}`,
        ];

  const propLines =
    report.isolatedProps.length > 0
      ? report.isolatedProps.map(
          (p, idx) =>
            `  ${idx + 1}. **${p.label}** (\`look_id: "${p.refId}"\` · Category \`Prop\` · Handle \`${p.handle}\` · Scenes ${compressSceneRanges(p.sceneNumbers)}): Isolated hero prop on solid \`${NEUTRAL_PLATE_HEX}\` plate — ${p.visualDescriptor}`,
        )
      : [
          `  - Add dedicated \`Category: "Prop"\` pages on solid \`${NEUTRAL_PLATE_HEX}\` for key set-dressing hero objects handled in Scenes ${sceneRangeText}.`,
        ];

  const dynamicPromptHalf = [
    `# Gemini Chat Production Brief — Scene, 360° 4-Wall & Prop Reference Sheet PDF (${report.locationName})`,
    `Project: **${project.projectTitle}** · Classification: **${report.intExtSummary}** · Visual Aesthetic: **${styleSpec.shortTag}**`,
    `Active Screenplay Footprint: **${report.sceneNumbers.length} Scene(s)** (Scenes ${sceneRangeText})`,
    `Story Eras: **${report.eras.join(' · ')}** · Lighting Clocks Required: **${report.timesOfDay.join(' · ')}**`,
    '',
    '## 1. Non-Negotiable Character-Free Architecture & Anti-CAD Rules',
    '- **100% Character-Free Plates**: Zero human figures, zero silhouettes, and zero pets in any room cutaway, 360° wall render, or POV plate.',
    '- **Anti-CAD Painterly Lock**: Never render orthographic CAD blueprints or wireframes; paint authentic lived-in theatrical background plates matching: ' +
      styleSpec.stylePromptClause +
      '.',
    `- **Architectural & Lighting Continuity**: ${report.architecturalLightingNotes} (Foreground anchor: ${report.foregroundAnchor}; Background anchor: ${report.backgroundAnchor}).`,
    '',
    '## 2. Required Room Cutaways & Lighting Variants (`Category: "Scene"`)',
    ...plateLines,
    '',
    '## 3. Character-Free `Room360Spec` 4-Wall Sequential Renders + Pillow `2x2` Composite (`Category: "Scene"`)',
    `- Render **4 separate 16:9 character-free wall plates** first (never ask the image model for a single-pass 2x2 collage), locking exact door count, window count, and \`wallArtBindings\` across adjacent edges:`,
    `  1. **North Wall (0°)** (\`north_0.png\`): Primary architectural anchor wall (${report.backgroundAnchor}) with left/right corner overlap cues.`,
    `  2. **East Wall (90°)** (\`east_90.png\`): Left 15% edge overlaps the right corner of North (0°); locked window/sconce and wall-art bindings.`,
    `  3. **South Wall (180°)** (\`south_180.png\`): Left 15% edge overlaps the right corner of East (90°); threshold doorway geometry locked.`,
    `  4. **West Wall (270°)** (\`west_270.png\`): Bridges South (180°) back into North (0°) with consistent baseboard, ceiling height, and unplugged wall outlets.`,
    `- Then call \`compose_room_360_2x2_grid(north_0, east_90, south_180, west_270, "renders/loc-${slugBase}-360-grid.png")\` from the frozen static Python helper below to create the \`look_id: "loc-${slugBase}-360-grid"\` sheet page.`,
    '',
    '## 4. Chair-Free / Partial-Desk-Edge POV Sightline Plates (`Category: "Scene"`)',
    `- Include a **Chair-Free Eyeline POV Plate** (\`look_id: "loc-${slugBase}-pov-01"\`) framed from the seated/standing character sightline showing **only the partial leading desk/table edge** and zero empty chair back blocking the foreground lens.`,
    '',
    `## 5. Isolated Set Props on Solid \`${NEUTRAL_PLATE_HEX}\` (\`Category: "Prop"\`)`,
    ...propLines,
    '',
    '## 6. Deliverable Execution Instructions for Gemini Chat',
    '1. Render each character-free wall/cutaway/POV plate and `#FAF5E8` prop study above.',
    '2. Stitch the 4 separate `N/E/S/W` wall renders via `compose_room_360_2x2_grid(...)` and run `build_scene_reference_pdf(...)` using the **verbatim frozen Python code below** without altering its CSS, `#fcfaf5`/`#faf5e8` hex values, `114mm` frame, or Page-1 `Look Label | Look ID | Category | Scenes | Page` columns.',
    '3. Drop the finished `.pdf` into **Google Flow Studio -> + Add Ingredients (Single or Batch)**.',
  ].join('\n');

  return {
    kind: 'scene',
    targetKey: report.locationKey,
    targetTitle: report.locationName,
    sceneNumbers: report.sceneNumbers,
    dynamicPromptHalf,
    staticPdfCodeHalf: STATIC_SCENE_SHEET_PDF_CODE,
    combinedCopyForChatText: composeCombinedChatPayload(
      dynamicPromptHalf,
      STATIC_SCENE_SHEET_PDF_CODE,
    ),
    usedGeminiEnrichment: false,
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
    const { GoogleGenAI } = await import('@google/genai');
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    generator = async (promptDraft: string) => {
      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Enrich this ${basePackage.kind === 'character' ? 'Character Turnaround & Prop' : 'Scene, 360-Wall, Chair-Free POV & Prop'} production brief for "${project.projectTitle}" (${basePackage.targetTitle}) with concrete visual continuity notes while keeping every look_id, scene range, #FAF5E8 plate rule, and section heading intact. Output ONLY the enriched markdown dynamic brief (do NOT output any Python or HTML code):\n\n${promptDraft}`,
      });
      return (resp.text ?? '').trim();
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
