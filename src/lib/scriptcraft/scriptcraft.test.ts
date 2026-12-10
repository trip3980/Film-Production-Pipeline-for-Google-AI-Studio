// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it, vi } from 'vitest';
import {
  BODY_LINES_PER_PAGE,
  COURIER_CPI,
  COURIER_LPI,
  COURIER_PT_SIZE,
  SCRIPT_ELEMENT_GEOMETRY,
  US_LETTER_PAGE_HEIGHT_IN,
  US_LETTER_PAGE_WIDTH_IN,
  computeSceneEighths,
  formatSceneEighthsLabel,
  parseNumericStartPage,
  wrapTextToCharWidth,
} from './scriptGeom';
import {
  buildSceneDocumentFromBibleSpec,
  fdxXmlToFountainText,
  parseFdxXmlToDocument,
  parseFountainDocument,
  parseFountainInlineRuns,
  sliceSingleSceneAst,
} from './scriptDoc';
import { paginateSingleScene } from './scriptLayout';
import {
  createScriptCraftCommandSpecs,
  dispatchScriptCraftCommand,
} from './commandRegistry';
import { buildDefaultGoldStandardProjectPack } from '../projectOnboarder';

const SAMPLE_MULTI_SCENE_FOUNTAIN = `Title: Sunset Harbor
Credit: Written by Studio Test

INT. FLORES KITCHEN - DAY

**FREDDIE** (17) slides the *scratched wristwatch* across the _oak table_. [[Production Note: Keep mug left of frame.]]

FREDDIE
Every mark on the dial is another late bus from Queens.

ELENA^
You're early for once.

INT. CORVETTE CABIN - NIGHT

> CUT TO:

ANGLE ON STEERING WHEEL

${Array.from(
  { length: 18 },
  (_, i) =>
    `FREDDIE (CONT'D) line ${i + 1}: We keep driving past the harbor streetlights until the engine cools down and the rain clears off the windshield.`,
).join(' ')}

FREDDIE
(quietly)
${Array.from(
  { length: 22 },
  (_, i) =>
    `Sentence number ${i + 1} holds across the midnight causeway while neon puddles shimmer along the boulevard shoulder.`,
).join(' ')}

EXT. QUEENS BOULEVARD - NIGHT

Rain taps the hood as taillights stretch toward Manhattan.`;

const SAMPLE_FDX_XML = `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
  <TitlePage><Content><Paragraph><Text>Neon Breakwater</Text></Paragraph></Content></TitlePage>
  <Content>
    <Paragraph Type="Scene Heading" Number="1"><Text>INT. BOATHOUSE - DAY</Text></Paragraph>
    <Paragraph Type="Action"><Text Style="Bold+Italic">Heavy oak shutters</Text><Text> rattle in the wind.</Text><ScriptNote><Text>Camera stays locked 2D</Text></ScriptNote></Paragraph>
    <DualDialogue>
      <Paragraph Type="Character"><Text>MARA</Text></Paragraph>
      <Paragraph Type="Dialogue"><Text>Lock the lower hatch!</Text></Paragraph>
      <Paragraph Type="Character"><Text>DEVON</Text></Paragraph>
      <Paragraph Type="Dialogue"><Text>Already on it!</Text></Paragraph>
    </DualDialogue>
    <Paragraph Type="Scene Heading" Number="2"><Text>EXT. DOCK - NIGHT</Text></Paragraph>
    <Paragraph Type="Transition"><Text>FADE OUT.</Text></Paragraph>
  </Content>
</FinalDraft>`;

describe('ScriptCraft Layered Screenplay Architecture (0 AI calls)', () => {
  it('enforces US Letter 12pt Courier 10cpi/6lpi geometry and deterministic eighths calculation', () => {
    expect(US_LETTER_PAGE_WIDTH_IN).toBe(8.5);
    expect(US_LETTER_PAGE_HEIGHT_IN).toBe(11.0);
    expect(COURIER_PT_SIZE).toBe(12);
    expect(COURIER_CPI).toBe(10);
    expect(COURIER_LPI).toBe(6);
    expect(BODY_LINES_PER_PAGE).toBe(54);
    expect(SCRIPT_ELEMENT_GEOMETRY.dialogue.widthChars).toBe(35);
    expect(SCRIPT_ELEMENT_GEOMETRY.action.widthChars).toBe(60);

    expect(wrapTextToCharWidth('one two three four five six seven', 14)).toEqual([
      'one two three',
      'four five six',
      'seven',
    ]);

    expect(computeSceneEighths(7)).toBe(1);
    expect(computeSceneEighths(54)).toBe(8);
    expect(formatSceneEighthsLabel(3)).toBe('3/8 pg');
    expect(formatSceneEighthsLabel(8)).toBe('1 pg');
    expect(formatSceneEighthsLabel(11)).toBe('1 3/8 pg');
    expect(parseNumericStartPage('14-15')).toBe(14);
    expect(parseNumericStartPage(undefined, 9)).toBe(9);
  });

  it('losslessly parses Fountain inline runs, dual dialogue, [[notes]], and slices strictly Scene N', () => {
    const runs = parseFountainInlineRuns('**Bold** *Italic* _Under_ plain');
    expect(runs.find((r) => r.bold)?.text).toBe('Bold');
    expect(runs.find((r) => r.italic)?.text).toBe('Italic');
    expect(runs.find((r) => r.underline)?.text).toBe('Under');

    const doc = parseFountainDocument(SAMPLE_MULTI_SCENE_FOUNTAIN);
    expect(doc.title).toBe('Sunset Harbor');
    expect(doc.scenes).toHaveLength(3);

    const sc1 = sliceSingleSceneAst(doc, 1)!;
    expect(sc1.sceneNumber).toBe(1);
    expect(sc1.paragraphs.every((p) => p.sceneNumber === 1)).toBe(true);
    expect(sc1.paragraphs.some((p) => p.type === 'dual_dialogue')).toBe(true);
    expect(sc1.hasNotes).toBe(true);

    // Adjacent scene text must NEVER leak into Scene 1's slice
    const sc1Joined = sc1.paragraphs.map((p) => p.text).join(' ');
    expect(sc1Joined).not.toContain('CORVETTE CABIN');
    expect(sc1Joined).not.toContain('QUEENS BOULEVARD');
  });

  it('parses DOM-free Final Draft .fdx XML preserving bold+italic, DualDialogue, ScriptNote, and round-trips to Fountain', () => {
    const ast = parseFdxXmlToDocument(SAMPLE_FDX_XML);
    expect(ast.format).toBe('fdx');
    expect(ast.title).toBe('Neon Breakwater');
    expect(ast.scenes).toHaveLength(2);

    const sc1 = sliceSingleSceneAst(ast, 1)!;
    const action = sc1.paragraphs.find((p) => p.type === 'action')!;
    expect(action.runs[0]?.bold).toBe(true);
    expect(action.runs[0]?.italic).toBe(true);
    expect(sc1.paragraphs.some((p) => p.type === 'dual_dialogue')).toBe(true);
    expect(sc1.paragraphs.some((p) => p.type === 'note' && p.text.includes('2D'))).toBe(true);

    const fountain = fdxXmlToFountainText(SAMPLE_FDX_XML);
    expect(fountain).toContain('INT. BOATHOUSE - DAY');
    expect(fountain).toContain('***Heavy oak shutters***');
    expect(fountain).toContain('DEVON^');
    expect(fountain).toContain('[[Camera stays locked 2D]]');
  });

  it('paginates strictly Scene N with (MORE)/(CONT D) splits across 54 lines and showNotes toggle', () => {
    const doc = parseFountainDocument(SAMPLE_MULTI_SCENE_FOUNTAIN);
    const sc1 = sliceSingleSceneAst(doc, 1)!;
    const sc2 = sliceSingleSceneAst(doc, 2)!;

    const sc1HiddenNotes = paginateSingleScene(sc1, { startPage: 1, showNotes: false });
    expect(
      sc1HiddenNotes.pages.flatMap((pg) => pg.items).some((it) => it.type === 'note'),
    ).toBe(false);

    const sc1WithNotes = paginateSingleScene(sc1, { startPage: 1, showNotes: true });
    expect(
      sc1WithNotes.pages.flatMap((pg) => pg.items).some((it) => it.type === 'note'),
    ).toBe(true);

    // Long Scene 2 dialogue forces a 54-line boundary split with (MORE) and FREDDIE (CONT'D)
    const sc2Paged = paginateSingleScene(sc2, { startPage: 2, showNotes: false });
    expect(sc2Paged.pageCount).toBeGreaterThanOrEqual(2);
    const allItems = sc2Paged.pages.flatMap((pg) => pg.items);
    expect(allItems.some((it) => it.type === 'more_marker')).toBe(true);
    expect(
      allItems.some((it) => it.type === 'character' && it.lines.some((l) => l.includes("(CONT'D)"))),
    ).toBe(true);

    // Performance & safety across Gold-Standard Bible Scene 1
    const pack = buildDefaultGoldStandardProjectPack();
    const t0 = performance.now();
    const sc1Bible = buildSceneDocumentFromBibleSpec(pack.scenes[0]!, {
      charactersByKey: pack.charactersByKey,
    });
    const pagedBible = paginateSingleScene(sc1Bible, { startPage: 1, showNotes: false });
    expect(performance.now() - t0).toBeLessThan(15);
    expect(pagedBible.sceneCode).toBe('SC001');
    expect(pagedBible.eighths).toBeGreaterThanOrEqual(1);
  });

  it('dispatches deterministic ScriptCraft CommandSpecs without AI calls', async () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const onLink = vi.fn();
    const onReset = vi.fn();
    const specs = createScriptCraftCommandSpecs({
      onOpenScriptPreview: onOpen,
      onCloseScriptPreview: onClose,
      onLinkPlatesFolder: onLink,
      onResetShotLinks: onReset,
    });

    expect(await dispatchScriptCraftCommand(specs, 'scene.openScriptPreview', {})).toBe(false);
    expect(await dispatchScriptCraftCommand(specs, 'scene.openScriptPreview', { sceneNumber: 4 })).toBe(true);
    expect(onOpen).toHaveBeenCalledWith(4);

    expect(await dispatchScriptCraftCommand(specs, 'scene.closeScriptPreview')).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);

    expect(await dispatchScriptCraftCommand(specs, 'plates.linkFolder')).toBe(true);
    expect(onLink).toHaveBeenCalledTimes(1);

    expect(await dispatchScriptCraftCommand(specs, 'shot.resetLinks', { shotId: 'SC001_SH01' })).toBe(
      true,
    );
    expect(onReset).toHaveBeenCalledWith('SC001_SH01');
  });

  it('handles UTF-8 uppercase character cues, #SceneNumber# slugline tags, multi-line [[notes]], and out-of-range XML entities safely', () => {
    const fountainEdge = `INT. PALACIO COURTYARD - NIGHT #12A#

[[Continuity Note line one
Line two stays inside the same note block.]]

SEÑORITA (V.O.)
Listen closely across the courtyard.

MARTÍN
Every lantern stays lit until dawn.`;

    const doc = parseFountainDocument(fountainEdge);
    expect(doc.scenes).toHaveLength(1);
    const sc1 = doc.scenes[0]!;
    const heading = sc1.paragraphs.find((p) => p.type === 'scene_heading')!;
    expect(heading.text).toBe('INT. PALACIO COURTYARD - NIGHT');
    expect(heading.meta?.sceneNumberTag).toBe('12A');

    const notes = sc1.paragraphs.filter((p) => p.type === 'note');
    expect(notes).toHaveLength(1);
    expect(notes[0]?.text).toContain('Line two stays inside the same note block.');
    expect(sc1.paragraphs.some((p) => p.type === 'action')).toBe(false);

    const characters = sc1.paragraphs
      .filter((p) => p.type === 'character')
      .map((p) => p.text);
    expect(characters).toEqual(['SEÑORITA (V.O.)', 'MARTÍN']);

    const badEntityFdx = `<?xml version="1.0" encoding="UTF-8"?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
  <Content>
    <Paragraph Type="Scene Heading"><Text>INT. ARCHIVE - DAY</Text></Paragraph>
    <Paragraph Type="Action"><Text>Bad entity &#x9999999; and &#99999999; plus valid &#x41;.</Text></Paragraph>
  </Content>
</FinalDraft>`;
    const parsedBad = parseFdxXmlToDocument(badEntityFdx);
    expect(parsedBad.scenes).toHaveLength(1);
    expect(parsedBad.paragraphs.find((p) => p.type === 'action')?.text).toContain('plus valid A.');
  });

  it('formats single-scene preview pages as clean plain-text sides with dual dialogue and pagination markers', async () => {
    const { formatPaginatedScenePreviewAsText } = await import('./scriptLayout');
    const doc = parseFountainDocument(`INT. RADIO BOOTH - NIGHT

MARCUS sits across from ELENA.

MARCUS
Wait for the cue.

ELENA ^
Rolling tape now.`);

    const preview = paginateSingleScene(doc.scenes[0]!, { startPage: 7 });
    const text = formatPaginatedScenePreviewAsText(preview);
    expect(text).toContain('SC001 ONLY — p. 7');
    expect(text).toContain('INT. RADIO BOOTH - NIGHT');
    expect(text).toContain('MARCUS');
    expect(text).toContain('ELENA');
    expect(text).toContain('Rolling tape now.');
  });
});
