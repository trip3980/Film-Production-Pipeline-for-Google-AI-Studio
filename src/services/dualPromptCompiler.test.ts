// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  ALL_CATALOG_BUBBLES,
  BUBBLE_CATEGORIES_META,
  FILM_DISCIPLINE_REGISTRY,
  createCustomBubbleTemplate,
  filmDisciplineToBubble,
  findFilmDiscipline,
  getBubblesByCategory,
  getSubCategoriesForCategory,
} from './bubbleCatalog';
import {
  buildSceneBlenderBlockoutPyScript,
  compileAllScenesChunked,
  compileBlenderHiggsfieldScenePrompts,
  compileBlenderHiggsfieldShotPrompt,
  compileBlenderHiggsfieldShotSections,
  compileDualScenePrompts,
  compileDualShotPrompts,
  compileFlowScenePrompts,
  compileFlowShotPrompt,
  polishBubbleDescriptionWithGemini,
  resolveBubblesWithEditProtection,
} from './dualPromptCompiler';
import { compileProjectSceneFlowPackage } from '../lib/googleFlowCompiler';
import { buildDefaultGoldStandardProjectPack } from '../lib/projectOnboarder';
import { normalizeSnapshotProjects } from '../lib/saveSlotStore';
import type { BubbleCategoryId, PromptBubble } from '../types/promptBubbles';

describe('Phase 1 — Cascading Bubble Catalog, 24-Film Registry, Dual Compiler & 135-Scene Sync', () => {
  it('1. exposes all 10 bubble categories + wildcard_custom and + Other / Custom... creation', () => {
    const expectedCategories: BubbleCategoryId[] = [
      'visual_style',
      'cutting_rhythm',
      'story_beat',
      'camera_motion',
      'film_discipline',
      'character_look',
      'location_lighting',
      'props_locks',
      'audio_dialogue',
      'previz_3d',
      'wildcard_custom',
    ];
    expect(BUBBLE_CATEGORIES_META.map((c) => c.id)).toEqual(expectedCategories);
    for (const cat of expectedCategories) {
      expect(getSubCategoriesForCategory(cat).length).toBeGreaterThan(0);
      if (cat !== 'wildcard_custom') {
        expect(getBubblesByCategory(cat).length).toBeGreaterThanOrEqual(2);
      }
      const custom = createCustomBubbleTemplate(cat, undefined, {
        customTitle: `Custom ${cat}`,
        promptClause: `Custom prompt token for ${cat}`,
        artistDescription: `Custom visual description for ${cat}`,
        authorityMode: 'blend_both',
      });
      expect(custom.isCustomOther).toBe(true);
      expect(custom.category).toBe(cat);
      expect(custom.promptClause).toContain(cat);
      expect(custom.artistDescription).toContain(cat);
    }
    expect(ALL_CATALOG_BUBBLES.length).toBeGreaterThanOrEqual(45);
  });

  it('2. encodes the complete 24-Film Stylistic Discipline Registry with zero title leaks into Flow prompts', () => {
    expect(FILM_DISCIPLINE_REGISTRY).toHaveLength(24);
    expect(
      FILM_DISCIPLINE_REGISTRY.filter((f) => f.group === 'global_baseline'),
    ).toHaveLength(5);
    expect(
      FILM_DISCIPLINE_REGISTRY.filter((f) => f.group === 'grief_family_animals_memory'),
    ).toHaveLength(8);
    expect(
      FILM_DISCIPLINE_REGISTRY.filter((f) => f.group === 'momentum_vo_youth_irony'),
    ).toHaveLength(11);

    const requiredIds = [
      'whisper_of_the_heart_1995',
      'from_up_on_poppy_hill_2011',
      'juno_2007',
      'ready_player_one_2018',
      'memento_2000',
      'grave_of_the_fireflies_1988',
      'kikis_delivery_service_1989',
      'the_sixth_sense_1999',
      'stand_by_me_1986',
      'big_fish_2003',
      'forrest_gump_1994',
      'steel_magnolias_1989',
      'blow_2001',
      'catch_me_if_you_can_2002',
      'goodfellas_1990',
      'casino_1995',
      'the_wolf_of_wall_street_2013',
      'war_dogs_2016',
      'lord_of_war_2005',
      'stranger_than_fiction_2006',
      'real_genius_1985',
      'weird_science_1985',
      'ferris_buellers_day_off_1986',
      'the_secret_of_my_success_1987',
    ];
    for (const id of requiredIds) {
      const spec = findFilmDiscipline(id);
      expect(spec).toBeDefined();
      const baseTitle = spec!.filmTitleYear.replace(/\s*\(\d{4}\)\s*$/, '');
      expect(spec!.flowVisualTranslation.toLowerCase()).not.toContain(
        baseTitle.toLowerCase(),
      );

      // Even if a custom bubble accidentally types the copyrighted movie title, compiler strips it cleanly
      const leakBubble: PromptBubble = {
        ...filmDisciplineToBubble(spec!),
        promptClause: `${spec!.flowVisualTranslation} echoing like ${spec!.filmTitleYear}.`,
      };
      const compiled = compileFlowShotPrompt({
        shotId: `TEST_${id}`,
        sceneNumber: 38,
        shotNumber: 1,
        title: 'Discipline Check',
        slugline: 'INT. GROBER CHEVROLET SHOWROOM - DAY',
        era: '1981',
        lensMm: spec!.blenderFocalMm,
        shotScaleLabel: 'Medium',
        compositionLabel: 'Single',
        characterHandle: '@Freddie_Sept_Watch_08',
        sceneHandles: ['@Grober_Chevrolet_01'],
        settleBeat0to2s: 'Freddie adjusts his jacket beside the yellow car.',
        coreActionBeat2to13s: 'He steps smoothly to the desk and rests one hand on the fender.',
        landingHold13to15s: 'Calm eye-line hold through frame 360.',
        speechMode: 'none',
        closedMouthOnVoiceover: false,
        bubbles: [leakBubble],
      });
      expect(compiled.compiledFlowPrompt).not.toContain(spec!.filmTitleYear);
    }
  });

  it('3. enforces all 7 Google Flow Render-Safety Rules and authorityMode (lock_exact_prompt vs blend_both)', () => {
    const overflowHandles: PromptBubble[] = [
      createCustomBubbleTemplate('props_locks', 'Tactile Hero Props', {
        label: 'Extra Watch',
        handleRef: '@Extra_Watch_01',
        promptClause: 'Include @Extra_Watch_01 and @Extra_Letter_02 and @Extra_Cat_03',
        artistDescription: 'Extra prop stack',
      }),
      createCustomBubbleTemplate('wildcard_custom', 'Director Custom', {
        label: 'Locked Exact Token',
        promptClause: 'EXACT_DIRECTOR_LOCK: preserve hand-painted red scarf glint',
        artistDescription: 'Ignored under lock_exact_prompt',
        authorityMode: 'lock_exact_prompt',
      }),
      createCustomBubbleTemplate('location_lighting', 'Neon & Practical', {
        label: 'Negative Token Trap',
        promptClause:
          "no wristwatch on wrist, zero printed text on desk, don't move, cut to closeup in slow-motion with greybox armature rig",
        artistDescription: 'Avoids bad physics',
        authorityMode: 'blend_both',
      }),
    ];

    const longSpeech =
      'Listen to me carefully because your uncle went all the way to the courthouse this morning, signed the custody ledger, paid every fee on the counter, "packed the suitcase", and told me not to leave before dawn under any circumstances whatsoever.';

    const res = compileFlowShotPrompt({
      shotId: 'SC020_SHOT01',
      sceneNumber: 20,
      shotNumber: 1,
      title: 'Safety Torture Test',
      slugline: 'INT. FLORES KITCHEN - DAY',
      era: '1981',
      lensMm: '50mm',
      shotScaleLabel: 'Medium Close-Up',
      compositionLabel: 'Isolated Single',
      characterHandle: '@Irene_Flores_01',
      sceneHandles: ['@Flores_Kitchen_01', '@Kraft_Glass_01'],
      settleBeat0to2s: 'Irene pauses by the oak chair in still morning light.',
      coreActionBeat2to13s: 'She turns calmly toward the kitchen table with greybox mesh collider intact.',
      landingHold13to15s: 'Her hands settle cleanly on the tabletop.',
      speechMode: 'onscreen_lip_sync',
      speakerDisplayName: 'Irene Flores',
      spokenDialogue: longSpeech,
      dialogueTone: 'warm urgent',
      closedMouthOnVoiceover: false,
      bubbles: overflowHandles,
    });

    const p = res.compiledFlowPrompt;
    // Rule 1: Quote-free AUDIO formatted as Character says in a [tone] voice:
    const audioLine = p.split('\n')[4];
    expect(audioLine).toContain('Irene Flores says in a warm urgent voice:');
    expect(/["'“”‘’]/.test(audioLine)).toBe(false);

    // Rule 2: Word-rate exceeded (>34 words) triggers smart clip split recommendation
    expect(res.renderSafetyReport.needsMultiClipSplit).toBe(true);
    expect(res.renderSafetyReport.splitSegments.length).toBeGreaterThanOrEqual(2);
    expect(
      res.renderSafetyReport.issues.some((i) => i.code === 'WORD_RATE_EXCEEDED'),
    ).toBe(true);

    // Rule 4: Strictly <= 3 @Handles active (overflow handles must not leak into prompt)
    expect(res.renderSafetyReport.activeHandleCount).toBeLessThanOrEqual(3);
    expect(p).not.toContain('@Extra_Watch_01');
    expect(p).not.toContain('@Extra_Letter_02');
    expect(p).not.toContain('@Extra_Cat_03');

    // Rule 5 & 6 & 7: Single 1.0x speed, affirmative phrasing, zero 3D/Blender leakage in Flow, lock_exact_prompt verbatim
    expect(p).toContain('EXACT_DIRECTOR_LOCK: preserve hand-painted red scarf glint');
    expect(p).not.toMatch(/\bgreybox\b|\barmature\b|\bslow-motion\b|\bcut to closeup\b/i);
    expect(p).toContain('bare watchless left wrist');
    expect(p).toContain('blank painterly tonal surfaces');

    // Rule 3: Closed-lip V.O. lock strips accidental speaking cues
    const voRes = compileFlowShotPrompt({
      shotId: 'SC001_SHOT07',
      sceneNumber: 1,
      shotNumber: 7,
      title: 'VO Closed Mouth Guard',
      slugline: 'INT. FLORES BEDROOM - DAY',
      era: '1981',
      lensMm: '50mm',
      shotScaleLabel: 'Medium Close-Up',
      compositionLabel: 'Single',
      characterHandle: '@Freddie_July_01',
      sceneHandles: ['@Flores_Bedroom_01'],
      settleBeat0to2s: 'Freddie gazes toward the sunlit window.',
      coreActionBeat2to13s: 'His mouth opens to speak aloud while holding his charcoal stick.',
      landingHold13to15s: 'He exhales calmly.',
      speechMode: 'offscreen_voiceover',
      closedMouthOnVoiceover: true,
      voiceoverEditorialLine: 'That summer the air conditioner stayed unplugged.',
      freddieWatchAllowed: false,
      hasFreddieInShot: true,
    });
    expect(voRes.compiledFlowPrompt).not.toContain('mouth opens to speak');
    expect(voRes.compiledFlowPrompt).toContain('closed');
    expect(voRes.renderSafetyReport.issues.some((i) => i.code === 'CLOSED_LIP_VO_VIOLATION')).toBe(
      true,
    );
  });

  it('4. compiles Default Side-by-Side Blender + Higgsfield 3D Previz Prompts with zero 2D paint leakage', () => {
    const dual = compileDualShotPrompts({
      shotId: 'SC038_SHOT02',
      sceneNumber: 38,
      shotNumber: 2,
      title: 'Corvette Showroom Appraisal',
      slugline: 'INT. GROBER CHEVROLET SHOWROOM - DAY',
      era: '1981',
      locationName: 'Grober Chevrolet Terrazzo Showroom',
      lensMm: '35mm',
      shotScaleLabel: 'Medium (35mm)',
      compositionLabel: 'Shared FG/BG Depth Frame',
      characterHandle: '@Freddie_Sept_Watch_08',
      sceneHandles: ['@Grober_Chevrolet_01', '@Yellow_Corvette_01'],
      settleBeat0to2s: 'Hand-drawn 2D gouache brushwork warms Freddie stepping past the waxed terrazzo pillar.',
      coreActionBeat2to13s: 'He walks deliberately beside the canary-yellow Corvette door and checks his wristwatch.',
      landingHold13to15s: 'Freddie holds poised silhouette against showroom glass.',
      speechMode: 'none',
      closedMouthOnVoiceover: false,
      freddieWatchAllowed: true,
      hasFreddieInShot: true,
      eyelineLock: 'looking screen-right',
    });

    const b = dual.compiledBlenderPrompt;
    expect(b).toContain('Inherited World:');
    expect(b).toContain('01_WORLD_SET_Grober_Chevrolet_01');
    expect(b).toContain('[CAMERA CUT — CAM_A · 35mm]');
    expect(b).toContain('[ACTION / RIG SLICE —');
    expect(b).toContain('F0001 (0.0s):');
    expect(b).toContain('F0360 (15.0s):');
    expect(b).toContain('35mm prime');
    expect(b).toContain('wristwatch torus prop attached');
    // Zero 2D paint vocabulary inside Blender 3D Previz prompt
    expect(b).not.toMatch(/\bwaters?color\b|\bgouache\b|\bcel[- ]shaded\b|\b2d multiplane\b|\bhand-drawn 2d\b/i);

    // Scene-level dual helpers
    const sceneInput = {
      sceneNumber: 38,
      sceneCode: 'SC038',
      slugline: 'INT. GROBER CHEVROLET SHOWROOM - DAY',
      title: 'Corvette Showroom Appraisal',
      era: '1981',
      shots: [
        {
          shotId: 'SC038_SHOT01',
          sceneNumber: 38,
          shotNumber: 1,
          title: 'Wide Showroom',
          slugline: 'INT. GROBER CHEVROLET SHOWROOM - DAY',
          era: '1981',
          lensMm: '24mm',
          shotScaleLabel: 'Wide (24mm)',
          compositionLabel: 'Shared Depth Frame',
          characterHandle: '@Freddie_Sept_Watch_08' as `@${string}`,
          sceneHandles: ['@Grober_Chevrolet_01'] as `@${string}`[],
          settleBeat0to2s: 'Terrazzo floor holds sunlit sheen.',
          coreActionBeat2to13s: 'Freddie enters showroom doors.',
          landingHold13to15s: 'He pauses near the Stingray.',
          speechMode: 'none',
          closedMouthOnVoiceover: false,
        },
      ],
    };
    expect(compileFlowScenePrompts(sceneInput).combinedFlowScenePrompt).toContain('SC038_SHOT01');
    expect(compileBlenderHiggsfieldScenePrompts(sceneInput).combinedBlenderScenePrompt).toContain(
      'SC038_SHOT01 [3D PREVIZ]',
    );
    expect(compileDualScenePrompts(sceneInput).sceneSafetySummary.totalShots).toBe(1);
    // Standalone shot blender compiler works independently
    expect(compileBlenderHiggsfieldShotPrompt(sceneInput.shots[0])).toContain(
      'Inherited World:',
    );
    expect(compileBlenderHiggsfieldShotPrompt(sceneInput.shots[0])).toContain(
      '[CAMERA CUT —',
    );
  });

  it('5. live 135-scene stress test: synchronizes ALL 135 scenes and ~1,914+ shots of The Me Inside of Me through dual compilation', () => {
    const goldPack = buildDefaultGoldStandardProjectPack();
    let totalCheckedShots = 0;

    for (let sceneNum = 1; sceneNum <= 135; sceneNum += 1) {
      const pkg = compileProjectSceneFlowPackage(goldPack, sceneNum);
      expect(pkg.sceneBubbles.length).toBeGreaterThanOrEqual(4);
      expect(pkg.combinedFlowScenePrompt).toContain(`SC${String(sceneNum).padStart(3, '0')}`);
      expect(pkg.combinedBlenderScenePrompt).toContain('3D PREVIZ');
      expect(pkg.sceneSafetySummary.hasBlockers).toBe(false);

      for (const shot of pkg.shots) {
        totalCheckedShots += 1;
        expect(shot.bubbles.length).toBeGreaterThanOrEqual(4);
        expect(shot.compiledFlowPrompt.length).toBeGreaterThan(80);
        expect(shot.compiledBlenderPrompt).toContain('Inherited World:');
        expect(shot.compiledBlenderPrompt).toContain('[CAMERA CUT —');
        expect(shot.compiledBlenderPrompt).toContain('[ACTION / RIG SLICE —');

        // Strict Render-Safety invariants on every shot across all 135 scenes
        expect(shot.renderSafetyReport.activeHandleCount).toBeLessThanOrEqual(3);
        expect(/[{}\[\]`]/.test(shot.compiledFlowPrompt)).toBe(false);
        const audioLine = shot.compiledFlowPrompt.split('\n')[4] ?? '';
        expect(/["'“”‘’]/.test(audioLine)).toBe(false);

        // Zero Blender / Higgsfield 3D terms inside Flow prompt
        expect(
          /\bgreybox\b|\barmature\b|\bhiggsfield\b|\bf001\b|\bf180\b|\bf360\b/i.test(
            shot.compiledFlowPrompt,
          ),
        ).toBe(false);

        // Zero 2D paint terms inside Blender 3D prompt
        expect(
          /\bwatercolor\b|\bgouache\b|\bcel[- ]shaded\b|\b2d multiplane\b/i.test(
            shot.compiledBlenderPrompt,
          ),
        ).toBe(false);

        // Watchless chronology invariant synced into both Flow and Blender prompts
        if (
          sceneNum < 28 &&
          shot.characterIngredient?.characterKey?.startsWith('freddie_')
        ) {
          expect(shot.compiledBlenderPrompt).toContain('bare clean cylinder (zero watch socket)');
        }
      }
    }

    expect(totalCheckedShots).toBeGreaterThanOrEqual(1800);
  }, 30_000);

  it('6. Phase 2: compiles dynamic 24fps Blender sections, ensemble #4+ fallback, and Blender .py blockout script', () => {
    const fourSec = compileBlenderHiggsfieldShotSections({
      shotId: 'SC010_SHOT02',
      sceneNumber: 10,
      shotNumber: 2,
      title: 'Quick Reaction',
      slugline: 'INT. FLORES LIVING ROOM - DAY',
      era: '1981',
      durationSec: 4.0,
      lensMm: '50mm',
      shotScaleLabel: 'Medium Close-Up',
      compositionLabel: 'Single',
      characterHandle: '@Irene_Flores_01',
      sceneHandles: ['@Flores_Living_Room_01'],
      settleBeat0to2s: 'Irene pauses.',
      coreActionBeat2to13s: 'She turns calmly toward the hallway.',
      landingHold13to15s: 'Calm gaze.',
      speechMode: 'none',
      closedMouthOnVoiceover: true,
    });
    expect(fourSec.blenderSections.characterRig).toContain('F0001');
    expect(fourSec.blenderSections.characterRig).toContain('F0096');
    expect(fourSec.blenderSections.worldSetRef).toContain('Inherited World:');
    expect(fourSec.blenderSections.worldSetRef).toContain('01_WORLD_SET_Flores_Living_Room_01');
    expect(fourSec.blenderSections.cameraTrack).toContain('[CAMERA CUT — CAM_A · 50mm]');

    const eightSec = compileBlenderHiggsfieldShotSections({
      shotId: 'SC010_SHOT03',
      sceneNumber: 10,
      shotNumber: 3,
      title: 'Extended Look',
      slugline: 'INT. FLORES LIVING ROOM - DAY',
      era: '1981',
      durationSec: 8.0,
      lensMm: '35mm',
      shotScaleLabel: 'Medium',
      compositionLabel: 'Single',
      characterHandle: '@Freddie_July_01',
      sceneHandles: ['@Flores_Living_Room_01'],
      settleBeat0to2s: 'Freddie stands.',
      coreActionBeat2to13s: 'He steps toward the doorway.',
      landingHold13to15s: 'Quiet stillness.',
      speechMode: 'none',
      closedMouthOnVoiceover: false,
    });
    expect(eightSec.blenderSections.characterRig).toContain('F0001');
    expect(eightSec.blenderSections.characterRig).toContain('F0192');

    // Ensemble #4+ plain-text background fallback (strictly <= 3 @Handles active)
    const ensembleFlow = compileFlowShotPrompt({
      shotId: 'SC012_SHOT01',
      sceneNumber: 12,
      shotNumber: 1,
      title: 'Family Dinner Table',
      slugline: 'INT. FLORES DINING ROOM - NIGHT',
      era: '1981',
      lensMm: '24mm',
      shotScaleLabel: 'Wide',
      compositionLabel: 'Ensemble',
      characterHandle: '@Freddie_July_01',
      sceneHandles: ['@Flores_Dining_Room_01', '@Dinner_Plates_01'],
      ensembleCastLabels: ['Irene Flores', 'Gloria Flores', 'Alex Flores'],
      settleBeat0to2s: 'Family gathers around the warm table.',
      coreActionBeat2to13s: 'Everyone settles quietly before supper.',
      landingHold13to15s: 'Warm evening stillness.',
      speechMode: 'none',
      closedMouthOnVoiceover: false,
    });
    expect(ensembleFlow.renderSafetyReport.activeHandleCount).toBeLessThanOrEqual(3);
    expect(ensembleFlow.compiledFlowPrompt).toContain(
      'softly visible in background depth',
    );

    // Blender Python Blockout Script (.py) and 3-Tier Scene Stage Spec
    const goldPack = buildDefaultGoldStandardProjectPack();
    const sc1Pkg = compileProjectSceneFlowPackage(goldPack, 1);
    expect(sc1Pkg.blenderSceneStage.worldSetPrompt).toContain('TIER 1 LOCATION WORLD SET');
    expect(sc1Pkg.blenderSceneStage.stageLightingAndCastPrompt).toContain(
      'SCENE STAGE & LIGHTING RIG',
    );
    expect(sc1Pkg.deduplicatedBlenderScenePacket).toContain('3-TIER BLENDER + HIGGSFIELD');
    expect(sc1Pkg.deduplicatedBlenderScenePacket).toContain('TIER 3 PER-SHOT CAMERA CUTS');

    const pyScript = buildSceneBlenderBlockoutPyScript(sc1Pkg);
    expect(pyScript).toContain('import bpy');
    expect(pyScript).toContain('scene.render.fps = 24');
    expect(pyScript).toContain('01_WORLD_SET_');
    expect(pyScript).toContain('05_CAMERAS_');
    expect(pyScript).toContain('timeline_markers.new');
  });

  it('7. Phase 2: preserves artist edits across scenes/shots, resets cleanly, round-trips snapshots, and chunks batch compiles', async () => {
    const customRainBubble = createCustomBubbleTemplate('location_lighting', 'Atmosphere', {
      id: 'custom_rain_sheen_01',
      customTitle: 'Rain Glass Sheen',
      promptClause: 'Soft warm rain droplets glimmer along beveled window mullions',
      artistDescription: 'Keeps rainy reflection gentle on window glass',
      authorityMode: 'blend_both',
      isNegativeOrContinuityLock: true,
    });

    const editResult = resolveBubblesWithEditProtection({
      editedBubbles: [customRainBubble],
      hasArtistEdits: true,
      baselineBubbles: [],
    });
    expect(editResult.hasArtistEdits).toBe(true);
    expect(editResult.bubbles).toHaveLength(1);

    // Scene-level bubble addition overlays onto non-dirty shots while preserving shot baseline
    const goldPack = buildDefaultGoldStandardProjectPack();
    const basePkg = compileProjectSceneFlowPackage(goldPack, 1);
    const editedPack = {
      ...goldPack,
      scenePromptBubblesByScene: {
        1: [...basePkg.sceneBubbles, customRainBubble],
      },
      sceneBubbleDirtyByScene: { 1: true },
      customBubblePresets: [customRainBubble],
    };
    const editedPkg = compileProjectSceneFlowPackage(editedPack, 1);
    expect(editedPkg.hasSceneBubbleEdits).toBe(true);
    expect(editedPkg.shots[0].bubbles.some((b) => b.id === 'custom_rain_sheen_01')).toBe(true);
    expect(editedPkg.shots[0].compiledFlowPrompt).toContain('rain droplets');

    // Snapshot normalization preserves bubbles, dirty flags, and customBubblePresets
    const rehydrated = normalizeSnapshotProjects([
      {
        ...editedPack,
        scenes: [],
      },
    ]);
    expect(rehydrated[0].sceneBubbleDirtyByScene?.[1]).toBe(true);
    expect(rehydrated[0].scenePromptBubblesByScene?.[1]?.some((b) => b.id === 'custom_rain_sheen_01')).toBe(true);
    expect(rehydrated[0].customBubblePresets?.[0]?.id).toBe('custom_rain_sheen_01');

    // Chunked non-blocking compilation
    const progressEvents: number[] = [];
    const chunked = await compileAllScenesChunked(
      [1, 2, 3, 4, 5].map((num) => ({
        sceneNumber: num,
        sceneCode: `SC00${num}`,
        slugline: `INT. TEST SCENE ${num} - DAY`,
        title: `Scene ${num}`,
        era: '1981',
        shots: [
          {
            shotId: `SC00${num}_SHOT01`,
            sceneNumber: num,
            shotNumber: 1,
            title: 'Master',
            slugline: `INT. TEST SCENE ${num} - DAY`,
            era: '1981',
            lensMm: '35mm',
            shotScaleLabel: 'Wide',
            compositionLabel: 'Master',
            settleBeat0to2s: 'Quiet beat.',
            coreActionBeat2to13s: 'Calm movement across room.',
            landingHold13to15s: 'Hold stillness.',
            speechMode: 'none',
            closedMouthOnVoiceover: false,
          },
        ],
      })),
      {
        chunkSize: 2,
        onProgress: (p) => progressEvents.push(p.percent),
      },
    );
    expect(chunked).toHaveLength(5);
    expect(progressEvents[progressEvents.length - 1]).toBe(100);

    // Offline / lock_exact_prompt behavior in polishBubbleDescriptionWithGemini
    const offline = await polishBubbleDescriptionWithGemini({
      bubble: customRainBubble,
      sceneContext: 'SC001',
      projectTitle: 'The Me Inside of Me',
      aiModelsEnabled: false,
    });
    expect(offline.usedGemini).toBe(false);
    expect(offline.bubble.promptClause).toBe(customRainBubble.promptClause);

    const lockedBubble: PromptBubble = {
      ...customRainBubble,
      authorityMode: 'lock_exact_prompt',
      promptClause: 'VERBATIM_EXACT_CLAUSE',
    };
    const mockedGemini = await polishBubbleDescriptionWithGemini({
      bubble: lockedBubble,
      sceneContext: 'SC001',
      projectTitle: 'The Me Inside of Me',
      aiModelsEnabled: true,
      customGenerator: async () => ({
        promptClause: 'SHOULD_NOT_OVERWRITE_LOCKED',
        artistDescription: 'Refined plain-English explanation.',
        blenderClause: 'Add translucent window pane sheen shader marker.',
      }),
    });
    expect(mockedGemini.usedGemini).toBe(true);
    expect(mockedGemini.bubble.promptClause).toBe('VERBATIM_EXACT_CLAUSE');
    expect(mockedGemini.bubble.artistDescription).toBe('Refined plain-English explanation.');
  });

  it('8. enforces explicit Gender & Age-Bracket Lock and all 4 Anti-Ghost Rules (A/B/C/D) across human, hand-insert, pet-only, and 0-person shots', () => {
    // A) Explicit biological sex + age bracket for teen boys, girls, adult men/women + Rule D turnaround guard
    const teenBoyShot = compileFlowShotPrompt({
      shotId: 'TEST_TEEN_BOY',
      sceneNumber: 1,
      shotNumber: 1,
      title: 'Freddie Sketching',
      slugline: 'INT. FLORES BEDROOM - DAY',
      era: '1981',
      lensMm: '50mm',
      shotScaleLabel: 'Medium Close-Up',
      compositionLabel: 'Single',
      characterKey: 'freddie_july_1981',
      characterHandle: '@Freddie_July_01',
      sceneHandles: ['@Flores_Bedroom_01'],
      settleBeat0to2s: 'Freddie sits upright at the draft desk.',
      coreActionBeat2to13s: 'He holds the vine charcoal stick steady above newsprint.',
      landingHold13to15s: 'Calm posture holds.',
      speechMode: 'onscreen_lip_sync',
      speakerDisplayName: 'Freddie',
      spokenDialogue: 'Hold still for one second.',
      dialogueTone: 'quiet focused',
      closedMouthOnVoiceover: false,
    });
    expect(teenBoyShot.compiledFlowPrompt).toContain('17-year-old teenage male boy');
    expect(teenBoyShot.compiledFlowPrompt).toContain(
      'POPULATION LOCK: Strictly ONE single person in frame only (17-year-old teenage male boy @Freddie_July_01 alone)',
    );
    expect(teenBoyShot.compiledFlowPrompt).toContain(
      'Use @Freddie_July_01 strictly for single-character identity and outfit reference; never render extra turnaround poses or duplicate copies of the character in the background.',
    );
    expect(teenBoyShot.compiledFlowPrompt).toContain(
      '17-year-old teenage male boy @Freddie_July_01 Freddie says in a quiet focused voice:',
    );

    // B) Bare hand inserts ("Fingers...", "Thumb...", "Right hand...") get explicit handAnatomyTag
    const boyHandInsert = compileFlowShotPrompt({
      shotId: 'TEST_BOY_HAND',
      sceneNumber: 1,
      shotNumber: 2,
      title: 'Charcoal Hand Insert',
      slugline: 'INT. FLORES BEDROOM - DAY',
      era: '1981',
      lensMm: '85mm',
      shotScaleLabel: 'Extreme Close-Up',
      compositionLabel: 'Tactile Insert',
      characterKey: 'freddie_july_1981',
      characterHandle: '@Freddie_July_01',
      sceneHandles: ['@Flores_Bedroom_01'],
      isDrawingOrHandInsert: true,
      settleBeat0to2s: 'Right hand hovers above the textured paper.',
      coreActionBeat2to13s: 'Fingers pull one deliberate charcoal line. Thumb steadies the pad corner.',
      landingHold13to15s: 'Hand lifts cleanly.',
      speechMode: 'none',
      closedMouthOnVoiceover: false,
    });
    expect(boyHandInsert.compiledFlowPrompt).toContain(
      "17-year-old teenage male boy's masculine hand with short natural fingernails",
    );
    expect(boyHandInsert.compiledFlowPrompt).toContain(
      "POPULATION LOCK: Strictly ONE person's hands/forearms only",
    );
    expect(/\b(?:visible\s+character|lips|mouths?)\b/i.test(boyHandInsert.compiledFlowPrompt)).toBe(
      false,
    );

    const girlHandInsert = compileFlowShotPrompt({
      shotId: 'TEST_GIRL_HAND',
      sceneNumber: 2,
      shotNumber: 5,
      title: 'Lorene Snoopy Hand Insert',
      slugline: 'INT. FLORES KITCHEN - DAY',
      era: '1981',
      lensMm: '85mm',
      shotScaleLabel: 'Close-Up',
      compositionLabel: 'Tactile Insert',
      characterKey: 'lorene',
      characterHandle: '@Lorene_01',
      sceneHandles: ['@Flores_Kitchen_01'],
      isDrawingOrHandInsert: true,
      settleBeat0to2s: 'Hands clutch the Snoopy plush straps.',
      coreActionBeat2to13s: 'Fingers tighten around the worn aviator goggles.',
      landingHold13to15s: 'Still hold.',
      speechMode: 'none',
      closedMouthOnVoiceover: false,
    });
    expect(girlHandInsert.compiledFlowPrompt).toContain("12-year-old young female girl's small hands");

    // C) Rule A — 0-person empty / V.O. shot strips ALL visible character / lips / mouths words
    const emptyVoShot = compileFlowShotPrompt({
      shotId: 'TEST_EMPTY_VO',
      sceneNumber: 1,
      shotNumber: 8,
      title: 'Empty Nightstand & Wall A/C',
      slugline: 'INT. FLORES BEDROOM - DAY',
      era: '1981',
      lensMm: '50mm',
      shotScaleLabel: 'Close-Up',
      compositionLabel: 'Still Life',
      characterHandle: null,
      sceneHandles: ['@Flores_Bedroom_01'],
      settleBeat0to2s: 'Unplugged wall air conditioner hums silently beside framed portrait.',
      coreActionBeat2to13s: 'Any visible character keeps lips relaxed and closed while dust motes drift.',
      landingHold13to15s: 'Still architectural composition.',
      speechMode: 'offscreen_voiceover',
      closedMouthOnVoiceover: true,
      voiceoverEditorialLine: 'That summer nobody plugged the wall unit back in.',
    });
    expect(emptyVoShot.compiledFlowPrompt).toContain(
      'POPULATION LOCK: Strictly ZERO people in frame — completely uninhabited space',
    );
    expect(emptyVoShot.compiledFlowPrompt).toContain(
      'Completely unpopulated frame with zero human presence onscreen',
    );
    expect(
      /\b(?:visible\s+character|lips|mouths?|SILENT\s+LIPS\s+IN\s+FLOW)\b/i.test(
        emptyVoShot.compiledFlowPrompt,
      ),
    ).toBe(false);

    // D) Rule B — Cat hallway shot reacting to Irene (O.S.) must strip off-screen human @Irene_01 plate
    const catHallwayShot = compileFlowShotPrompt({
      shotId: 'TEST_CAT_OS',
      sceneNumber: 1,
      shotNumber: 13,
      title: 'Calico Cat Reacts to Irene O.S.',
      slugline: 'INT. FLORES HALLWAY - DAY',
      era: '1981',
      lensMm: '50mm',
      shotScaleLabel: 'Medium',
      compositionLabel: 'Single',
      characterKey: 'irene',
      characterHandle: '@Irene_Flores_01',
      sceneHandles: ['@Flores_Hallway_01', '@Flores_Cat_01'],
      settleBeat0to2s: 'Calico housecat sits alert on the oak floorboards.',
      coreActionBeat2to13s: 'Calico housecat ears swivel toward Irene calling off-screen from the kitchen.',
      landingHold13to15s: 'Cat trots briskly down the hallway.',
      speechMode: 'offscreen_os',
      speakerDisplayName: 'Irene Flores',
      spokenDialogue: 'Freddie, come down to breakfast!',
      dialogueTone: 'warm calling',
      closedMouthOnVoiceover: true,
    });
    expect(catHallwayShot.compiledFlowPrompt).not.toContain('@Irene_Flores_01');
    expect(catHallwayShot.compiledFlowPrompt).toContain('@Flores_Cat_01');
    expect(catHallwayShot.compiledFlowPrompt).toContain(
      'POPULATION LOCK: Strictly ZERO humans and ONE calico housecat (@Flores_Cat_01) only in frame',
    );
    expect(
      /\b(?:visible\s+character|lips|mouths?)\b/i.test(catHallwayShot.compiledFlowPrompt),
    ).toBe(false);
  });

  it('10. enforces whole-second ceiling rounding (toWholeCutSeconds) and +2s integer Flow prompt durations across short, decimal, and Veo Extend cuts', () => {
    const shortCut = compileFlowShotPrompt({
      shotId: 'TEST_SHORT_4S',
      sceneNumber: 1,
      shotNumber: 1,
      title: 'Freddie Short Close-Up',
      slugline: 'INT. FLORES BEDROOM - DAY',
      era: '1981',
      lensMm: '50mm',
      shotScaleLabel: 'Close-Up',
      compositionLabel: 'Single',
      characterKey: 'freddie_july',
      characterHandle: '@Freddie_July_01',
      sceneHandles: ['@Flores_Bedroom_01'],
      settleBeat0to2s: 'Freddie holds poised above the sketchpad.',
      coreActionBeat2to13s: 'Freddie draws one careful charcoal contour.',
      landingHold13to15s: 'He holds stillness at the page margin.',
      speechMode: 'none',
      closedMouthOnVoiceover: false,
      durationSec: 4,
      flowMode: 'OMNI_FLASH_15S_720P',
    });

    expect(shortCut.compiledFlowPrompt).toContain('ACTION (6s REAL-TIME 1.0x):');
    expect(shortCut.compiledFlowPrompt).toContain('From 0s to 1s (Lead-In Handle)');
    expect(shortCut.compiledFlowPrompt).toContain('From 1s to 5s (Core Cut Action — 4s)');
    expect(shortCut.compiledFlowPrompt).toContain('From 5s to 6s (Lead-Out Handle)');
    expect(shortCut.compiledFlowPrompt).not.toContain('ACTION (15s');
    expect(/\b\d+\.\d+s\b/.test(shortCut.compiledFlowPrompt)).toBe(false);

    // Whole-second ceiling rounding checks: 4.1 / 4.5 / 4.8 / 5.0 -> 5s cut (7s prompt); 5.2 / 5.5 / 6.0 -> 6s cut (8s prompt); 6.2 -> 7s cut (9s prompt)
    for (const dec of [4.1, 4.5, 4.8, 5.0]) {
      const compiled = compileFlowShotPrompt({
        shotId: `TEST_ROUND_${dec}`,
        sceneNumber: 1,
        shotNumber: 1,
        title: 'Ceiling Check 5s',
        slugline: 'INT. FLORES BEDROOM - DAY',
        era: '1981',
        lensMm: '50mm',
        shotScaleLabel: 'Close-Up',
        compositionLabel: 'Single',
        characterKey: 'freddie_july',
        characterHandle: '@Freddie_July_01',
        sceneHandles: ['@Flores_Bedroom_01'],
        settleBeat0to2s: 'Freddie settles quietly.',
        coreActionBeat2to13s: 'Freddie holds a charcoal pencil.',
        landingHold13to15s: 'Stillness.',
        speechMode: 'none',
        closedMouthOnVoiceover: false,
        durationSec: dec,
      });
      expect(compiled.compiledFlowPrompt).toContain('ACTION (7s REAL-TIME 1.0x):');
      expect(compiled.compiledFlowPrompt).toContain('From 1s to 6s (Core Cut Action — 5s)');
      expect(compiled.compiledFlowPrompt).toContain('From 6s to 7s (Lead-Out Handle)');
      expect(/\b\d+\.\d+s\b/.test(compiled.compiledFlowPrompt)).toBe(false);
    }

    for (const dec of [5.2, 5.5, 6.0]) {
      const compiled = compileFlowShotPrompt({
        shotId: `TEST_ROUND_${dec}`,
        sceneNumber: 1,
        shotNumber: 1,
        title: 'Ceiling Check 6s',
        slugline: 'INT. FLORES BEDROOM - DAY',
        era: '1981',
        lensMm: '50mm',
        shotScaleLabel: 'Close-Up',
        compositionLabel: 'Single',
        characterKey: 'freddie_july',
        characterHandle: '@Freddie_July_01',
        sceneHandles: ['@Flores_Bedroom_01'],
        settleBeat0to2s: 'Freddie settles quietly.',
        coreActionBeat2to13s: 'Freddie holds a charcoal pencil.',
        landingHold13to15s: 'Stillness.',
        speechMode: 'none',
        closedMouthOnVoiceover: false,
        durationSec: dec,
      });
      expect(compiled.compiledFlowPrompt).toContain('ACTION (8s REAL-TIME 1.0x):');
      expect(compiled.compiledFlowPrompt).toContain('From 1s to 7s (Core Cut Action — 6s)');
      expect(compiled.compiledFlowPrompt).toContain('From 7s to 8s (Lead-Out Handle)');
      expect(/\b\d+\.\d+s\b/.test(compiled.compiledFlowPrompt)).toBe(false);
    }

    const goldPack = buildDefaultGoldStandardProjectPack();
    const veoSc001 = compileProjectSceneFlowPackage(goldPack, 1, {
      flowMode: 'VEO_31_8S_EXTEND',
    });
    expect(veoSc001.combinedFlowScenePrompt).toContain(
      'Cut-Matched Dailies (Cut + 1s Lead-In + 1s Lead-Out)',
    );
    expect(veoSc001.combinedFlowScenePrompt).toContain('s Prompt [');
    expect(veoSc001.combinedFlowScenePrompt).toContain('s Cut + 2s Handles]');
    expect(/\b\d+\.\d+s\b/.test(veoSc001.combinedFlowScenePrompt)).toBe(false);

    for (const sh of veoSc001.shots) {
      expect(Number.isInteger(sh.editorialDurationSec)).toBe(true);
      expect(sh.dailyTotalDurationSec).toBe(sh.editorialDurationSec + 2);
      expect(sh.dailyTotalFrames24).toBe(sh.editorialFrames24 + 48);
      expect(sh.inFrame24).toBe(24);
      expect(sh.outFrame24).toBe(24 + sh.editorialFrames24);
      if (sh.dailyTotalDurationSec <= 8) {
        expect(sh.veoExtend7sPrompt).toBeNull();
      } else {
        expect(sh.veoExtend7sPrompt).toBeTruthy();
        expect(sh.veoExtend7sPrompt).not.toContain('TO 15.0s');
        expect(/\b\d+\.\d+s\b/.test(sh.veoExtend7sPrompt!)).toBe(false);
      }
    }
  });

  it('11. eliminates mid-sentence truncation, preserves CAMERA lock clauses, honors direct totalDurationSec, enforces vocal_nonverbal and door/prop continuity', () => {
    // 1. Long verbose sentences in CAMERA, ACTION, STAGING remain intact without mid-sentence truncation
    const longShot = compileFlowShotPrompt({
      shotId: 'TEST_NO_TRUNC',
      sceneNumber: 1,
      shotNumber: 14,
      title: 'Lorene Banking Aviator Snoopy',
      slugline: 'INT. SISTERS BEDROOM - DAY',
      era: '1981',
      lensMm: '50mm',
      shotScaleLabel: 'Medium Close-Up',
      compositionLabel: 'Single',
      characterKey: 'lorene',
      characterHandle: '@Lorene_01',
      sceneHandles: ['@Flores_Sisters_Bedroom_01', '@Aviator_Snoopy_01'],
      settleBeat0to2s:
        '12-year-old young female girl Lorene holds a single plush Pilot Snoopy with brown leatherette goggles tucked snugly near the cracked bedroom doorway.',
      coreActionBeat2to13s:
        '12-year-old young female girl Lorene banks the single plush Pilot Snoopy sharply across the sunlit air toward the closet door and completes one smooth looping dive without dropping it.',
      landingHold13to15s:
        '12-year-old young female girl Lorene catches her breath and cradles the single plush Pilot Snoopy steady beside her shoulder.',
      speechMode: 'onscreen_lip_sync',
      deliveryType: 'vocal_nonverbal',
      speakerDisplayName: 'Lorene',
      spokenDialogue: 'Vrrrrmmm... neeeooow!',
      dialogueTone: 'playful airplane mouth sound',
      closedMouthOnVoiceover: false,
      totalDurationSec: 10,
    });

    // Direct Total Prompt Duration override: 10s prompt -> 8s cut (1s to 9s Core Cut Action, 9s to 10s Lead-Out)
    expect(longShot.compiledFlowPrompt).toContain('ACTION (10s REAL-TIME 1.0x):');
    expect(longShot.compiledFlowPrompt).toContain('From 1s to 9s (Core Cut Action — 8s):');
    expect(longShot.compiledFlowPrompt).toContain('From 9s to 10s (Lead-Out Handle):');
    expect(longShot.compiledFlowPrompt).toContain(
      'on a locked 2D multiplane animation stand with fixed focal length, level horizon, zero camera pan, zero zoom, and zero background drift',
    );
    const customCamShot = compileFlowShotPrompt({
      shotId: 'TEST_CUSTOM_CAM_LOCK',
      sceneNumber: 1,
      shotNumber: 14,
      title: 'Custom Cam Lock Test',
      slugline: 'INT. SISTERS BEDROOM - DAY',
      era: '1981',
      lensMm: '50mm',
      shotScaleLabel: 'Medium Close-Up',
      compositionLabel: 'Single',
      characterKey: 'lorene',
      characterHandle: '@Lorene_01',
      sceneHandles: ['@Flores_Sisters_Bedroom_01'],
      settleBeat0to2s: 'Lorene stands still in soft daylight.',
      coreActionBeat2to13s: 'Lorene looks toward the bedroom doorway silently.',
      landingHold13to15s: 'Lorene holds a quiet pose.',
      speechMode: 'none',
      closedMouthOnVoiceover: true,
      bubbles: [
        {
          id: 'custom_cam_test',
          category: 'camera_motion',
          label: 'Locked 2D Parallax Lock',
          artistDescription: 'Locked 2D multiplane camera stand with zero parallax drift.',
          promptClause:
            'on a locked 2D multiplane animation stand with level horizon and fixed prime focal length, zero 3D parallax, zero zoom, zero pan, zero tilt, zero rack focus, and zero pixel drift',
          authorityMode: 'lock_exact_prompt',
        },
      ],
    });
    expect(customCamShot.compiledFlowPrompt).toContain(
      'zero 3D parallax, zero zoom, zero pan, zero tilt, zero rack focus, and zero pixel drift',
    );
    expect(longShot.compiledFlowPrompt).toContain('DOOR & PROP LOCK:');
    expect(longShot.compiledFlowPrompt).toContain('PROP CONTINUITY LOCK:');
    expect(longShot.compiledFlowPrompt).toContain(
      'Clean dry solo human voice of 12-year-old young female girl @Lorene_01 Lorene making a playful airplane mouth sound Vrrrrmmm... neeeooow! synced naturally to their mouth, settling into quiet silence when finished. Zero synthetic sound effects, zero other voices, and no background music.',
    );
    expect(longShot.compiledFlowPrompt).not.toMatch(
      /\b(?:closed silent lips|mouth completely closed|closed-lip repose)\b/i,
    );
    expect(longShot.compiledFlowPrompt).not.toContain('…');

    // 2. SC001_SH14 canonical cut uses vocal_nonverbal cleanly
    const pack = buildDefaultGoldStandardProjectPack();
    const sc001 = compileProjectSceneFlowPackage(pack, 1, { flowMode: 'OMNI_FLASH_15S_720P' });
    const sh14 = sc001.shots.find((s) => s.shotId === 'SC001_SH14')!;
    expect(sh14.deliveryType).toBe('vocal_nonverbal');
    expect(sh14.compiledFlowPrompt).toContain('Clean dry solo human voice of');
    expect(sh14.compiledFlowPrompt).toContain('Vrrrrmmm... neeeooow!');
    expect(sh14.compiledFlowPrompt).not.toMatch(/\bclosed silent lips\b/i);

    // 3. Calico cat uses canonical taxonomy (never tabby)
    const sh13 = sc001.shots.find((s) => s.shotId === 'SC001_SH13')!;
    expect(sh13.compiledFlowPrompt).toMatch(/\bcalico\b/i);
    expect(sh13.compiledFlowPrompt).not.toMatch(/\btabby\b/i);
  });
});



