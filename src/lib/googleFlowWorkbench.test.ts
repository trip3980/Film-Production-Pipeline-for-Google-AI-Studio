// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  changeDirectorShotFraming,
  deleteDirectorShot,
  editDirectorShotActionAndAudio,
  insertDirectorShotBelow,
  loadDirectorOverridesFromStorage,
  moveDirectorShot,
  resetSceneDirectorOverrides,
  saveDirectorOverridesToStorage,
  splitDirectorShotBeat,
} from './directorOverrides';
import { isPetCharacter } from './characterIdentityRegistry';
import {
  ALL_12_FILM_LANGUAGE_TRIGGER_IDS,
  buildAll135PhysicalSceneStates,
  getPhysicalSceneState,
  splitDialogueBy12SecondRule,
} from './filmLanguageTriggers';
import {
  SAMPLE_FOUNTAIN_SCENE_030,
  parseFountainSceneToScriptBeats,
} from './fountainImporter';
import {
  compileAll135SceneFlowSummary,
  compileSceneFlowPackage,
  exportSceneFlowJson,
  exportSceneFlowMarkdown,
  sanitizeFlowNaturalProse,
  sanitizeSpokenDialogueForFlowAudio,
} from './googleFlowCompiler';
import { SCREENPLAY_135_SCENES } from './movieBibleData';
import {
  buildFlowIngredientsZip,
  computeCrc32,
  detectCentralArtworkCropBox,
  ingredientHandleToPngFilename,
  sanitizeZipEntryFilename,
} from './pdfIngredientSlicer';
import { SpeechMode } from './pipelineRules';
import {
  buildMasterAssemblyPremiereXml,
  buildScenePremiereDailiesXml,
  escapeXml,
  formatSceneStartTimecode24,
} from './premiereDailiesXml';
import { decomposeSceneToTheatricalCuts } from './shotDecisionEngine';

describe('v2.0.0 Full 135-Scene Google Flow Workbench & 12-Trigger Verification Suite', () => {
  it('Gate 1: compiles all 135 scenes into 1,800–2,200 uncapped theatrical cuts with zero <=5-cut scenes and rich silent/(V.O.) scene expansion', () => {
    const summary = compileAll135SceneFlowSummary();
    expect(summary.totalScenes).toBe(135);
    expect(summary.totalFilmCuts).toBeGreaterThanOrEqual(1800);
    expect(summary.totalFilmCuts).toBeLessThanOrEqual(2200);
    expect(summary.minCutsInAnyScene).toBeGreaterThanOrEqual(7);

    for (let n = 1; n <= 135; n += 1) {
      expect(summary.cutCountByScene[n]).toBeGreaterThan(5);
      expect(summary.cutCountByScene[n]).toBeGreaterThanOrEqual(7);
    }

    // Benchmark scene cut counts
    expect(summary.cutCountByScene[1]).toBe(17);
    expect(summary.cutCountByScene[2]).toBeGreaterThanOrEqual(15);
    expect(summary.cutCountByScene[2]).toBeLessThanOrEqual(21);

    // Silent & (V.O.)-heavy scenes must never collapse to 4-5 shots
    for (const silentOrVoScene of [12, 13, 14, 15, 18, 19, 22, 26, 35, 73, 80, 109, 130]) {
      expect(summary.cutCountByScene[silentOrVoScene]).toBeGreaterThanOrEqual(10);
    }

    // Flight 245 & 1977 Jaguar Freeway crisis montage scenes (14, 15, 80) fragment into rapid cuts
    expect(summary.cutCountByScene[14]).toBeGreaterThanOrEqual(22);
    expect(summary.cutCountByScene[15]).toBeGreaterThanOrEqual(22);
    expect(summary.cutCountByScene[80]).toBeGreaterThanOrEqual(16);
  });

  it('Gate 1b: importing .fountain screenplay beats dynamically expands theatrical cut count', () => {
    const baselinePkg = compileSceneFlowPackage(5);
    const parsedFountain = parseFountainSceneToScriptBeats(SAMPLE_FOUNTAIN_SCENE_030, {
      sceneNumber: 5,
      preferredCharacterKeys: ['freddie_barrio', 'jose'],
    });
    expect(parsedFountain.scriptBeats.length).toBeGreaterThanOrEqual(8);

    const expandedPkg = compileSceneFlowPackage(5, {
      customFountainBeats: parsedFountain.scriptBeats,
    });
    expect(expandedPkg.hasCustomFountainBeats).toBe(true);
    expect(expandedPkg.totalCuts).toBeGreaterThan(baselinePkg.totalCuts);
  });

  it('Gate 2: enforces strict chronological character, watch, cat, portrait, and cabin @Ingredient isolation across Scenes 1..135', () => {
    // Scene 1: July 1981 watchless Freddie + Flores House + daytime calico cat + family portrait
    const sc001 = compileSceneFlowPackage(1);
    expect(sc001.roadmap.freddieWatchAllowed).toBe(false);
    const sc001Handles = sc001.activeIngredientsUsed.map((i) => i.handle);
    expect(sc001Handles).toContain('@Freddie_July_01');
    expect(sc001Handles).toContain('@Flores_Bedroom_01');
    expect(sc001Handles).toContain('@Flores_Cat_01');
    expect(sc001Handles).not.toContain('@Flores_Cat_Night_01b');
    expect(sc001Handles).not.toContain('@Callen_10th_Watch_01');

    // Even-numbered daytime Flores House scene weaves Page-2 Calico Cat Action Poses (@Flores_Cat_Poses_01)
    const sc004Handles = compileSceneFlowPackage(4).activeIngredientsUsed.map((i) => i.handle);
    expect(sc004Handles).toContain('@Flores_Cat_Poses_01');
    expect(sc004Handles).not.toContain('@Flores_Cat_Night_01b');

    // Scene 2: June 1981 Santa Amelia High Art Room flashback (watchless plaid Freddie + Mr. Landesman)
    const sc002 = compileSceneFlowPackage(2);
    expect(sc002.roadmap.freddieWatchAllowed).toBe(false);
    const sc002Handles = sc002.activeIngredientsUsed.map((i) => i.handle);
    expect(sc002Handles).toContain('@Freddie_June_Plaid_02');
    expect(sc002Handles).toContain('@Mr_Landesman_01');
    expect(sc002Handles).toContain('@Santa_Amelia_Art_Room_01');
    expect(sc002Handles).not.toContain('@Flores_Cat_01');

    // Scene 14: Flight 245 cabin crisis uses @Lorene_Cabin_01b + @Aviator_Snoopy_Cabin_02
    const sc014 = compileSceneFlowPackage(14);
    const sc014Handles = sc014.activeIngredientsUsed.map((i) => i.handle);
    expect(sc014Handles).toContain('@Lorene_Cabin_01b');
    expect(sc014Handles).toContain('@Aviator_Snoopy_Cabin_02');

    // Nocturnal pajama scenes (13 & 16-21): watchless night pajamas + nocturnal Look 01b cat
    for (const nightScene of [13, 16, 17, 18, 19, 20, 21]) {
      const pkg = compileSceneFlowPackage(nightScene);
      expect(pkg.roadmap.freddieWatchAllowed).toBe(false);
      const charHandles = pkg.roadmap.characterIngredients.map((c) => c.handle);
      if (pkg.roadmap.characterIngredients.some((c) => c.characterKey?.startsWith('freddie_'))) {
        expect(charHandles).toContain('@Freddie_Night_Pajamas_04');
      }
      expect(charHandles).toContain('@Flores_Cat_Night_01b');
      expect(charHandles).not.toContain('@Flores_Cat_01');
    }

    // Every pre-Scene-28 scene and childhood flashback scene forbids Freddie's 10th-birthday watch
    for (let s = 1; s < 28; s += 1) {
      const pkg = compileSceneFlowPackage(s);
      expect(pkg.roadmap.freddieWatchAllowed).toBe(false);
    }
    expect(compileSceneFlowPackage(9).roadmap.freddieWatchAllowed).toBe(false);

    // Scene 28+ introduces Freddie's 10th-birthday scratched stainless wristwatch
    const sc028 = compileSceneFlowPackage(28);
    expect(sc028.roadmap.freddieWatchAllowed).toBe(true);
    expect(sc028.roadmap.characterIngredients.map((c) => c.handle)).toContain(
      '@Freddie_Sept_Watch_08',
    );

    // Mr. Schwartzberg appears in Valverde Life Drawing Studio scenes (60, 61, 122)
    expect(
      compileSceneFlowPackage(60).roadmap.characterIngredients.map((c) => c.handle),
    ).toContain('@Mr_Schwartzberg_01');
    expect(
      compileSceneFlowPackage(122).roadmap.characterIngredients.map((c) => c.handle),
    ).toContain('@Mr_Schwartzberg_01');

    // Scene 135: August 1982 Greenwich Village Walk-Up finale
    const sc135 = compileSceneFlowPackage(135);
    expect(sc135.roadmap.freddieWatchAllowed).toBe(true);
    const sc135Handles = sc135.activeIngredientsUsed.map((i) => i.handle);
    expect(sc135Handles).toContain('@Freddie_NYC_Walkup_23');
    expect(sc135Handles).toContain('@NYC_Village_Walkup_01');
  });

  it('Gate 2b: activates and verifies all 12 Theatrical Film-Language Triggers across the 135-scene state machine', () => {
    const states = buildAll135PhysicalSceneStates();
    expect(Object.keys(states).length).toBe(135);

    const summary = compileAll135SceneFlowSummary();
    let triggerTotal = 0;
    for (const trigId of ALL_12_FILM_LANGUAGE_TRIGGER_IDS) {
      const count = summary.triggerDistribution[trigId] ?? 0;
      expect(count).toBeGreaterThan(0);
      triggerTotal += count;
    }
    expect(triggerTotal).toBe(summary.totalFilmCuts);

    // 1. Std Trigger 1: (V.O.) Closed-Mouth Rule & (O.S.) Ear/Eyeline Turn
    const allShots = SCREENPLAY_135_SCENES.flatMap(
      (s) => compileSceneFlowPackage(s.sceneNumber).shots,
    );
    const voShots = allShots.filter((s) => s.closedMouthOnVoiceover);
    expect(voShots.length).toBeGreaterThanOrEqual(25);
    for (const voShot of voShots) {
      const audioLine = voShot.flowPrompt.split('\n')[4];
      expect(audioLine).toContain('No spoken dialogue');
      expect(audioLine).not.toContain('says:');
      expect(Boolean(voShot.voiceoverEditorialLine?.trim())).toBe(true);
    }
    expect(allShots.some((s) => s.shotPurpose.includes('OS_EAR_EYELINE_TURN'))).toBe(true);

    // 2. Std Trigger 2: 12-Second Speech Splitter & Silent Listener Reactions
    expect(splitDialogueBy12SecondRule('Short reply.').parts).toHaveLength(1);
    const twoPartSpeech = splitDialogueBy12SecondRule(
      'Listen to me carefully right now because your grandfather left this entire family house in trust for the girls. Nobody down at that probate office is going to push us out onto Maple Street while I am standing here.',
    );
    expect(twoPartSpeech.parts.length).toBe(2);
    const threePartMonologue = splitDialogueBy12SecondRule(
      'Every single morning since July I wake up listening for the hallway floorboard outside Mama bedroom door before I remember nobody is walking down those stairs anymore. Then I pick up the vine charcoal stick anyway because Mr Landesman told me the line only tells the truth when your hand stops shaking. And tonight I finally drew the whole porch without erasing a single shadow.',
    );
    expect(threePartMonologue.parts.length).toBe(3);
    expect(allShots.some((s) => s.shotPurpose.includes('SILENT_LISTENER_REACTION'))).toBe(true);

    // 3. Std Trigger 3: Threshold Exit -> Wide Establishing New Space Chain
    expect(allShots.some((s) => s.shotPurpose.includes('THRESHOLD_EXIT'))).toBe(true);
    expect(allShots.some((s) => s.shotPurpose.includes('WIDE_ESTABLISHING_NEW_SPACE'))).toBe(true);

    // 4. Std Trigger 4: 3-Step Causal Vehicle Chain (Approach -> Door Entry -> Interior Settle)
    for (const vehScene of [38, 83]) {
      const vehPurposes = compileSceneFlowPackage(vehScene).shots.map((s) => s.shotPurpose);
      expect(vehPurposes).toContain('CAUSAL_VEHICLE_APPROACH_EXT');
      expect(vehPurposes).toContain('CAUSAL_VEHICLE_DOOR_ENTRY');
      expect(vehPurposes).toContain('CAUSAL_VEHICLE_INTERIOR_SETTLE');
    }

    // 5. Std Trigger 5: Strict "Say Dog, See Dog" 85mm Inserts & Painterly Non-Gibberish Print Lock
    const sayDogShots = allShots.filter((s) => s.shotPurpose.startsWith('SAY_DOG_SEE_DOG:'));
    expect(sayDogShots.length).toBeGreaterThanOrEqual(15);
    expect(
      sayDogShots.every((s) => s.lensMm === '85mm' || s.lensMm === '65mm'),
    ).toBe(true);
    expect(sayDogShots.filter((s) => s.lensMm === '85mm').length).toBeGreaterThanOrEqual(15);
    const printLockedShots = allShots.filter((s) => s.painterlyNonGibberishPrintLock);
    expect(printLockedShots.length).toBeGreaterThanOrEqual(20);
    expect(printLockedShots[0].flowPrompt.toLowerCase()).toContain(
      'painterly non-gibberish print lock',
    );

    // 6. Std Trigger 6: 4-Shot Artist Eye-to-Paper Triad & 2-Shot Mirror Identity Pair
    for (const artScene of [2, 60, 130]) {
      const purposes = compileSceneFlowPackage(artScene).shots.map((s) => s.shotPurpose);
      expect(purposes).toContain('ARTIST_EYE_TO_PAPER_TRIAD: 1/4 Artist Eyeline');
      expect(purposes).toContain(
        'ARTIST_EYE_TO_PAPER_TRIAD: 2/4 Single Micro-Stroke Insert',
      );
      expect(purposes).toContain(
        'ARTIST_EYE_TO_PAPER_TRIAD: 3/4 Observed Subject Reference',
      );
      expect(purposes).toContain(
        'ARTIST_EYE_TO_PAPER_TRIAD: 4/4 Artist Appraisal Reaction',
      );
    }
    for (const mirrorScene of [22, 74, 75]) {
      const purposes = compileSceneFlowPackage(mirrorScene).shots.map((s) => s.shotPurpose);
      expect(purposes).toContain('MIRROR_REFLECTION_PAIR: 1/2 Approach Over-Shoulder');
      expect(purposes).toContain(
        'MIRROR_REFLECTION_PAIR: 2/2 Framed Reflection Identity MCU',
      );
    }

    // 7. Special Trigger 1: 5 Match-Cut Scene Pairs lock identical ShotScale across boundary cuts
    for (const [fromSc, toSc] of [
      [11, 12],
      [27, 28],
      [45, 46],
      [75, 76],
      [120, 121],
    ] as const) {
      const outCuts = decomposeSceneToTheatricalCuts(fromSc);
      const inCuts = decomposeSceneToTheatricalCuts(toSc);
      const lastOut = outCuts[outCuts.length - 1];
      const firstIn = inCuts[0];
      expect(lastOut.shotSize).toBe(firstIn.shotSize);
      expect(lastOut.composition).toBe(firstIn.composition);
      expect(lastOut.triggerId).toBe('SPEC_1_HARD_SCRIPTED_TRANSITION');
      expect(firstIn.triggerId).toBe('SPEC_1_HARD_SCRIPTED_TRANSITION');
    }
    // Smash cuts on 14, 63, 77, 80
    for (const smashSc of [14, 63, 77, 80]) {
      expect(getPhysicalSceneState(smashSc).incomingTransition?.kind).toBe('SMASH_CUT_IN');
    }

    // 8. Special Trigger 2: Framed Portrait 3-Shot Memory Triad
    const sc006 = compileSceneFlowPackage(6);
    const sc006Purposes = sc006.shots.map((s) => s.shotPurpose);
    expect(
      sc006Purposes.some((p) => p.startsWith('PORTRAIT_MEMORY_TRIAD: 1/3 Eyeline to')),
    ).toBe(true);
    expect(
      sc006Purposes.some((p) => p.startsWith('PORTRAIT_MEMORY_TRIAD: 2/3 Framed')),
    ).toBe(true);
    expect(sc006Purposes).toContain('PORTRAIT_MEMORY_TRIAD: 3/3 Memory Reaction MCU');
    expect(sc006.activeIngredientsUsed.map((i) => i.handle)).toContain(
      '@Portrait_Wilfredo_Matilda_01',
    );
    expect(
      compileSceneFlowPackage(1).activeIngredientsUsed.map((i) => i.handle),
    ).toContain('@Portrait_Flores_Family_01');
    expect(
      compileSceneFlowPackage(20).activeIngredientsUsed.map((i) => i.handle),
    ).toContain('@Portrait_Flores_Family_01');
    expect(
      compileSceneFlowPackage(27).activeIngredientsUsed.map((i) => i.handle),
    ).toContain('@Portrait_Wilfredo_Matilda_01');
    expect(
      compileSceneFlowPackage(47).activeIngredientsUsed.map((i) => i.handle),
    ).toContain('@Portrait_Castillo_Official_01');
    expect(
      compileSceneFlowPackage(88).activeIngredientsUsed.map((i) => i.handle),
    ).toContain('@Portrait_Simpson_Study_01');

    // 9. Special Trigger 4: 4+ Speaker Ensemble Geography Re-Anchors & Eyeline Locks
    for (const ensSc of [11, 12, 33, 53, 60, 88, 118, 128]) {
      const pkg = compileSceneFlowPackage(ensSc);
      expect(
        pkg.shots.some(
          (s) =>
            s.triggerId === 'SPEC_4_ENSEMBLE_GEOGRAPHY_REANCHOR' ||
            s.shotPurpose.startsWith('ENSEMBLE_GEOGRAPHY_REANCHOR'),
        ),
      ).toBe(true);
      expect(
        pkg.shots.some(
          (s) =>
            s.flowPrompt.includes('looking screen-left') ||
            s.flowPrompt.includes('looking screen-right'),
        ),
      ).toBe(true);
    }

    // 10. Special Trigger 5: Mid-Sequence Wardrobe Transformation Progression (Scenes 42 & 74)
    const sc074CharHandles = compileSceneFlowPackage(74)
      .shots.map((s) => s.characterIngredient?.handle)
      .filter(Boolean);
    expect(sc074CharHandles).toContain('@Freddie_Valverde_Qiana_11');
    expect(sc074CharHandles).toContain('@Freddie_Guido_Salon_16');
    expect(sc074CharHandles).toContain('@Freddie_Rodeo_Suede_17');

    const sc042CharHandles = compileSceneFlowPackage(42)
      .shots.map((s) => s.characterIngredient?.handle)
      .filter(Boolean);
    expect(sc042CharHandles).toContain('@Freddie_Sept_Watch_08');
    expect(sc042CharHandles).toContain('@Freddie_Qiana_Spree_09');
  }, 30_000);

  it('Gate 3: enforces non-empty shotPurpose, <=3 @Ingredients, 5-slot headers, 1.0x real-time motion, zero code syntax, and quote-free AUDIO across ALL ~2,000 shots', () => {
    expect(
      sanitizeSpokenDialogueForFlowAudio(
        `Lorene! Don't bring "Pilot Snoopy" -- nobody's opening Mom's toy store!`,
      ),
    ).toBe('Lorene! Do not bring Pilot Snoopy, nobody is opening Moms toy store!');

    let checkedShots = 0;
    for (const scene of SCREENPLAY_135_SCENES) {
      const pkg = compileSceneFlowPackage(scene.sceneNumber);
      expect(pkg.shots.length).toBeGreaterThanOrEqual(7);

      for (const shot of pkg.shots) {
        checkedShots += 1;
        // Every shot must carry a human-readable shotPurpose and triggerLabel
        expect(shot.shotPurpose.trim().length).toBeGreaterThan(2);
        expect(shot.triggerLabel.trim().length).toBeGreaterThan(5);

        // Strict 3-Thing Ingredient limits
        const charCount = shot.characterIngredient ? 1 : 0;
        expect(charCount).toBeLessThanOrEqual(1);
        expect(shot.sceneIngredients.length).toBeGreaterThanOrEqual(1);
        expect(shot.sceneIngredients.length).toBeLessThanOrEqual(2);
        expect(shot.totalIngredientCount).toBe(charCount + shot.sceneIngredients.length);
        expect(shot.totalIngredientCount).toBeGreaterThanOrEqual(1);
        expect(shot.totalIngredientCount).toBeLessThanOrEqual(3);

        // Exact 5-line Flow blueprint headers with integer Cut-Matched duration (cutSec + 2s)
        const lines = shot.flowPrompt.split('\n');
        expect(lines.length).toBe(5);
        expect(lines[0].startsWith('CAMERA: ')).toBe(true);
        expect(lines[1].startsWith('INGREDIENTS: ')).toBe(true);
        expect(lines[2]).toMatch(/^ACTION \(\d+s REAL-TIME 1\.0x\): /);
        expect(lines[2]).toContain('From 0s to 1s (Lead-In Handle)');
        expect(lines[2]).toContain('(Core Cut Action —');
        expect(lines[2]).toContain('(Lead-Out Handle)');
        expect(lines[3].startsWith('STYLE & CONTINUITY LOCK: ')).toBe(true);
        expect(lines[4].startsWith('AUDIO: ')).toBe(true);

        // Zero decimal second durations (no .0s / .5s) anywhere in Flow prompts
        expect(/\b\d+\.\d+s\b/.test(shot.flowPrompt)).toBe(false);
        expect(/\b\d+\.\d+s\b/.test(shot.compiledFlowPrompt)).toBe(false);

        // 2D multiplane lock, 1.0x real-time motion, Studio Ghibli aesthetic
        expect(lines[0]).toContain('2D multiplane animation stand');
        expect(lines[2]).toContain('1.0x real-time');
        expect(lines[3]).toContain('1980s Studio Ghibli hand-drawn 2D cel animation');

        // Zero JSON / Python / code brackets or backticks anywhere in prompt
        expect(/[{}\[\]`]/.test(shot.flowPrompt)).toBe(false);

        // Zero double or single quotation marks anywhere in AUDIO line
        expect(/["'“”‘’]/.test(lines[4])).toBe(false);

        // Whole-second Cut-Matched 24fps frame select bounds (24f lead-in + editorialFrames24 + 24f lead-out)
        expect(Number.isInteger(shot.editorialDurationSec)).toBe(true);
        expect(shot.editorialDurationSec).toBeGreaterThanOrEqual(2);
        expect(shot.editorialDurationSec).toBeLessThanOrEqual(13);
        expect(shot.leadInSec).toBe(1);
        expect(shot.leadOutSec).toBe(1);
        expect(shot.dailyTotalDurationSec).toBe(shot.editorialDurationSec + 2);
        expect(shot.editorialFrames24).toBe(shot.editorialDurationSec * 24);
        expect(shot.dailyTotalFrames24).toBe((shot.editorialDurationSec + 2) * 24);
        expect(shot.inFrame24).toBe(24);
        expect(shot.outFrame24).toBe(24 + shot.editorialFrames24);
        expect(shot.outFrame24).toBeGreaterThan(shot.inFrame24);

        // Gate 3b: Explicit Gender & Age-Bracket Lock + 4 Anti-Ghost Rules across ALL ~1,914 shots
        const compiled = shot.compiledFlowPrompt;
        expect(compiled).toContain('POPULATION LOCK:');
        const isZeroPerson = /POPULATION LOCK:\s*Strictly ZERO/i.test(compiled);
        if (isZeroPerson) {
          expect(
            /\b(?:visible\s+character|lips|mouths?|SILENT\s+LIPS\s+IN\s+FLOW)\b/i.test(compiled),
          ).toBe(false);
        } else {
          expect(/\b(?:male|female|boy|girl|man|woman)\b/i.test(compiled)).toBe(true);
          if (shot.characterIngredient && !isPetCharacter(shot.characterIngredient)) {
            expect(compiled).toContain(
              'strictly for single-character identity and outfit reference',
            );
          }
        }
      }
    }
    expect(checkedShots).toBeGreaterThanOrEqual(1800);

    // Verify Credit-Saving Veo 3.1 rule:
    // - Short cut (flowPromptSec <= 8s, e.g. SC001_SH01 5s Cut -> 7s Prompt) emits SINGLE base prompt only (veoExtend7sPrompt = null)
    // - Long cut (flowPromptSec > 8s, e.g. 8s Cut -> 10s Prompt) emits exact +2s Extend prompt with zero decimals
    const veoPkg = compileSceneFlowPackage(1, { flowMode: 'VEO_31_8S_EXTEND' });
    expect(veoPkg.shots[0].dailyTotalDurationSec).toBeLessThanOrEqual(8);
    expect(veoPkg.shots[0].veoBase8sPrompt).toBeTruthy();
    expect(veoPkg.shots[0].veoExtend7sPrompt).toBeNull();
    expect(/\b\d+\.\d+s\b/.test(veoPkg.shots[0].veoBase8sPrompt!)).toBe(false);
    const longVeoShot = veoPkg.shots.find((s) => s.dailyTotalDurationSec > 8)!;
    expect(longVeoShot).toBeDefined();
    expect(longVeoShot.veoBase8sPrompt).toContain('8s VEO 3.1 BASE');
    expect(/\b\d+\.\d+s\b/.test(longVeoShot.veoBase8sPrompt!)).toBe(false);
    expect(longVeoShot.veoExtend7sPrompt).toMatch(
      /VEO 3\.1 EXTEND \(\+\d+s TO \d+s AT 1\.0x REAL-TIME\)/,
    );
    expect(/\b\d+\.\d+s\b/.test(longVeoShot.veoExtend7sPrompt!)).toBe(false);
    expect(/["'“”‘’{}\[\]`]/.test(longVeoShot.veoExtend7sPrompt!)).toBe(false);

    // Spot-check SC001 populated Freddie + SC001_SH13 calico cat reacting to Irene O.S.
    expect(veoPkg.shots[0].compiledFlowPrompt).toContain('17-year-old teenage male boy');
    expect(veoPkg.shots[0].compiledFlowPrompt).toContain('POPULATION LOCK:');
    expect(veoPkg.shots[0].compiledFlowPrompt).toContain(
      'strictly for single-character identity and outfit reference',
    );
    const sc001CatShot = veoPkg.shots.find((s) => s.shotId === 'SC001_SH13')!;
    expect(sc001CatShot).toBeDefined();
    expect(sc001CatShot.characterIngredient?.handle).toBe('@Flores_Cat_01');
    expect(sc001CatShot.compiledFlowPrompt).not.toMatch(/@Irene_/i);
    expect(sc001CatShot.compiledFlowPrompt).toContain(
      'POPULATION LOCK: Strictly ZERO humans and ONE calico housecat (@Flores_Cat_01) only',
    );
    expect(
      /\b(?:visible\s+character|lips|mouths?)\b/i.test(sc001CatShot.compiledFlowPrompt),
    ).toBe(false);

    // Regression checks for adversarial edge cases across the 135-scene corpus
    const sc050ZeroShot = compileSceneFlowPackage(50).shots.find((s) => s.shotId === 'SC050_SH07')!;
    expect(sc050ZeroShot.compiledFlowPrompt).toContain('POPULATION LOCK: Strictly ZERO');
    expect(sc050ZeroShot.compiledFlowPrompt).not.toMatch(/Freddie (?:wears|maintains|has)/i);
    expect(sc050ZeroShot.flowPrompt).not.toMatch(/Freddie (?:wears|maintains|has)/i);

    const sc024OpenShot = compileSceneFlowPackage(24).shots[0];
    expect(sc024OpenShot.flowPrompt).not.toContain("adult female woman Aunt Tilda's Courtyard");
    expect(sc024OpenShot.compiledFlowPrompt).not.toContain(
      "adult female woman Aunt Tilda's Courtyard",
    );

    const sc110HandVerbShot = compileSceneFlowPackage(110).shots.find(
      (s) => s.shotId === 'SC110_SH05',
    )!;
    expect(sc110HandVerbShot.flowPrompt).toContain('hands over Grober');

    const sc133ArthurShot = compileSceneFlowPackage(133).shots.find(
      (s) => s.shotId === 'SC133_SH02',
    )!;
    expect(sc133ArthurShot.flowPrompt).toContain('adult male man @Arthur_Simpson_01');
    expect(sc133ArthurShot.flowPrompt).not.toContain(
      'adult male man and adult female woman @Arthur_Simpson_01',
    );
    expect(sc133ArthurShot.flowPrompt).toContain('hands Natalie a leather portfolio case');

    const sc122HoldShot = compileSceneFlowPackage(122).shots.find(
      (s) => s.shotId === 'SC122_SH06',
    )!;
    expect(sc122HoldShot.flowPrompt).not.toMatch(/From 13\.0s to 15\.0s:\s+Fingers\b/);

    // Markdown & JSON exporters
    const md = exportSceneFlowMarkdown(veoPkg);
    expect(md).toContain('# SC001 —');
    expect(md).toContain('Trigger Purpose:');
    expect(md).toMatch(/Veo 3\.1 \(\+\d+(?:\.\d{1,2})?s Extend Prompt\)/);
    const parsedJson = JSON.parse(exportSceneFlowJson(veoPkg)) as {
      version: string;
      totalCuts: number;
    };
    expect(parsedJson.version).toBe('2.0.0');
    expect(parsedJson.totalCuts).toBe(17);
  }, 30_000);

  it('Gate 4: exports valid Premiere Pro xmeml v4 24fps Dailies with Premiere A2 (V.O.) closed-mouth markers & 135-Scene Master Assembly XMLs', () => {
    expect(formatSceneStartTimecode24(1)).toEqual({
      timecodeString: '01:00:00:00',
      startFrame24: 86400,
    });
    expect(formatSceneStartTimecode24(135)).toEqual({
      timecodeString: '135:00:00:00',
      startFrame24: 11664000,
    });

    for (const sNum of [1, 2, 13, 14, 135]) {
      const pkg = compileSceneFlowPackage(sNum);
      const xml = buildScenePremiereDailiesXml(pkg);
      expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(xml).toContain('<xmeml version="4">');
      expect(xml).toContain('<timebase>24</timebase>');
      expect(xml).toContain('<ntsc>FALSE</ntsc>');
      expect(xml).toContain('<width>3840</width>');
      expect(xml).toContain('<height>2160</height>');
      expect(xml).toContain(`<pathurl>./${pkg.sceneCode}_SH01.mp4</pathurl>`);
      const firstShot = pkg.shots[0];
      expect(xml).toContain(`<duration>${firstShot.dailyTotalFrames24}</duration>`);
      expect(xml).toContain('<in>24</in>');
      expect(xml).toContain(`<out>${24 + firstShot.editorialFrames24}</out>`);
      // Ensure zero raw unescaped ampersands
      expect(/&(?!amp;|lt;|gt;|quot;|apos;)/.test(xml)).toBe(false);

      if (pkg.shots.some((s) => s.closedMouthOnVoiceover && s.voiceoverEditorialLine)) {
        expect(xml).toContain('PREMIERE A2 VOICEOVER PLACEHOLDER (Flow mouth closed)');
        expect(xml).toContain('<marker>');
      }
    }

    const sampleMaster = buildMasterAssemblyPremiereXml([
      compileSceneFlowPackage(1),
      compileSceneFlowPackage(2),
    ]);
    expect(sampleMaster).toContain('<sequence id="ALL_SCENES_Master_Assembly_24fps">');
    expect(sampleMaster).toContain('./SC001_SH01.mp4');
    expect(sampleMaster).toContain('./SC002_SH01.mp4');
  });

  it('Gate 5: auto-crops central #FAF5E8 cel artwork from synthetic PDF sheet buffers and builds valid PKZIP archives', () => {
    expect(ingredientHandleToPngFilename('@Freddie_July_01')).toBe('Freddie_July_01.png');

    const w = 400;
    const h = 300;
    const rgba = new Uint8ClampedArray(w * h * 4);
    rgba.fill(255);

    for (let y = 20; y <= 24; y += 1) {
      for (let x = 45; x < 105; x += 2) {
        const off = (y * w + x) * 4;
        rgba[off] = 30;
        rgba[off + 1] = 30;
        rgba[off + 2] = 30;
      }
    }

    for (let y = 50; y < 210; y += 1) {
      for (let x = 40; x < 360; x += 1) {
        const off = (y * w + x) * 4;
        rgba[off] = 250;
        rgba[off + 1] = 245;
        rgba[off + 2] = 232;
      }
    }

    for (let y = 240; y <= 255; y += 3) {
      for (let x = 45; x < 125; x += 2) {
        const off = (y * w + x) * 4;
        rgba[off] = 40;
        rgba[off + 1] = 40;
        rgba[off + 2] = 40;
      }
    }

    const box = detectCentralArtworkCropBox(rgba, w, h);
    expect(box.x).toBeGreaterThanOrEqual(40);
    expect(box.x).toBeLessThanOrEqual(44);
    expect(box.y).toBeGreaterThanOrEqual(50);
    expect(box.y).toBeLessThanOrEqual(54);
    expect(box.width).toBeGreaterThanOrEqual(312);
    expect(box.width).toBeLessThanOrEqual(320);
    expect(box.height).toBeGreaterThanOrEqual(152);
    expect(box.height).toBeLessThanOrEqual(160);

    const payloadA = new TextEncoder().encode('PNG_MOCK_A');
    const payloadB = new TextEncoder().encode('PNG_MOCK_B');
    const zip = buildFlowIngredientsZip([
      { filename: 'Freddie_July_01.png', data: payloadA },
      { filename: 'Flores_Bedroom_01.png', data: payloadB },
    ]);
    const dv = new DataView(zip.buffer);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    expect(dv.getUint32(14, true)).toBe(computeCrc32(payloadA));
    expect(dv.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(dv.getUint16(zip.length - 12, true)).toBe(2);
  });

  it('Gate 6: supports 1-Click Director Markup overrides (insert, split, framing, edit V.O./dialogue, move, delete, localStorage persistence) while keeping Flow prompts & Premiere XML 100% valid', () => {
    const basePkg = compileSceneFlowPackage(2);
    let cuts = decomposeSceneToTheatricalCuts(2);
    const initialCount = cuts.length;

    // 1. Insert a custom (V.O.) closed-mouth shot below Shot 01
    cuts = insertDirectorShotBelow(2, cuts, 0, {
      framingPreset: 'CU_65MM',
      characterHandle: '@Freddie_June_Plaid_02',
      roomRefOverride: basePkg.roadmap.primarySceneIngredient.refId,
      triggerId: 'STD_1_VO_ACTION_EXPANSION',
      shotPurpose: 'DIRECTOR_CUSTOM_VO_REACTION',
      title: 'Freddie Quiet Charcoal Study',
      actionText: 'Freddie studies the plaster cast shadow in total stillness without speaking.',
      speechMode: SpeechMode.OFFSCREEN_VOICEOVER,
      dialogueOrVoLine: `I didn't know yet that "line" was everything we'd get to keep.`,
      editorialDurationSec: 5.0,
      roadmap: basePkg.roadmap,
    });
    expect(cuts.length).toBe(initialCount + 1);
    expect(cuts[1].cutId).toBe('SC002_SH02');
    expect(cuts[1].closedMouthOnVoiceover).toBe(true);

    // 2. Split Shot 02 into Part A and Part B
    cuts = splitDirectorShotBeat(2, cuts, 1);
    expect(cuts.length).toBe(initialCount + 2);
    expect(cuts[1].title).toContain('(Part A)');
    expect(cuts[2].title).toContain('(Part B)');

    // 3. Change framing on Shot 03 to Chair-Free POV 50mm (clears human character)
    cuts = changeDirectorShotFraming(2, cuts, 2, 'CHAIR_FREE_POV_50MM');
    expect(cuts[2].isChairFreePov).toBe(true);
    expect(cuts[2].includeCharacterInFrame).toBe(false);

    // 4. Edit Shot 01 to onscreen dialogue with contractions & quotes (sanitized by Flow compiler)
    cuts = editDirectorShotActionAndAudio(2, cuts, 0, {
      title: 'Landesman Opening Critique',
      shotPurpose: 'DIRECTOR_EDITED_CRITIQUE',
      speechMode: SpeechMode.ONSCREEN_LIP_SYNC,
      characterHandle: '@Mr_Landesman_01',
      dialogueOrVoLine: `Don't erase the "shadow", Alfredo -- let's trust your eye.`,
      editorialDurationSec: 4.0,
      roadmap: basePkg.roadmap,
    });

    // 5. Move & Delete operations keep sequential SC002_SH01..NN numbering
    cuts = moveDirectorShot(2, cuts, 1, 'DOWN');
    expect(cuts[0].cutId).toBe('SC002_SH01');
    expect(cuts[2].cutId).toBe('SC002_SH03');
    cuts = deleteDirectorShot(2, cuts, 2);
    expect(cuts.length).toBe(initialCount + 1);

    // 6. Persist & reload from mock Storage, then reset
    const memStore = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memStore.set(k, v);
      },
      removeItem: (k: string) => {
        memStore.delete(k);
      },
    };
    saveDirectorOverridesToStorage({ 2: cuts }, mockStorage);
    const loaded = loadDirectorOverridesFromStorage(mockStorage);
    expect(loaded[2]).toHaveLength(cuts.length);

    // 7. Compile overridden scene package & Premiere XML and verify every Flow guardrail holds
    const customPkg = compileSceneFlowPackage(2, { customDirectorCuts: loaded[2] });
    expect(customPkg.hasCustomDirectorCuts).toBe(true);
    expect(customPkg.totalCuts).toBe(initialCount + 1);

    // Shot 01 has sanitized quote-free lip-sync dialogue
    expect(customPkg.shots[0].flowPrompt.split('\n')[4]).toContain(
      'Mr. Landesman says: Do not erase the shadow, Alfredo, let us trust your eye.',
    );
    // Shot 02 (moved down to Shot 02/03) has closed-mouth V.O.
    const customVoShot = customPkg.shots.find((s) => s.closedMouthOnVoiceover);
    expect(customVoShot).toBeDefined();
    expect(customVoShot!.flowPrompt.split('\n')[4]).toContain('No spoken dialogue');

    for (const shot of customPkg.shots) {
      expect(shot.totalIngredientCount).toBeLessThanOrEqual(3);
      expect(/[{}\[\]`]/.test(shot.flowPrompt)).toBe(false);
      expect(/["'“”‘’]/.test(shot.flowPrompt.split('\n')[4])).toBe(false);
    }

    const customXml = buildScenePremiereDailiesXml(customPkg);
    expect(customXml).toContain('PREMIERE A2 VOICEOVER PLACEHOLDER (Flow mouth closed)');
    expect(/&(?!amp;|lt;|gt;|quot;|apos;)/.test(customXml)).toBe(false);

    const afterReset = resetSceneDirectorOverrides(loaded, 2);
    expect(afterReset[2]).toBeUndefined();

    // 8. Editing duration on vocal_nonverbal shot (SC001_SH14) preserves Mouth SFX text & parenthetical
    const sc001Pkg = compileSceneFlowPackage(1);
    let sc001Cuts = decomposeSceneToTheatricalCuts(1);
    sc001Cuts = editDirectorShotActionAndAudio(1, sc001Cuts, 13, {
      editorialDurationSec: 8,
      totalDurationSec: 10,
      deliveryType: sc001Cuts[13].deliveryType,
      roadmap: sc001Pkg.roadmap,
    });
    expect(sc001Cuts[13].editorialDurationSec).toBe(8);
    expect(sc001Cuts[13].totalDurationSec).toBe(10);
    expect(sc001Cuts[13].deliveryType).toBe('vocal_nonverbal');
    expect(sc001Cuts[13].spokenLine).toContain('Vrrrrmmm');
    expect(sc001Cuts[13].dialogueLines?.[0]?.parenthetical).toBe('playful airplane mouth sound');
  });

  it('Gate 7: verifies Veo 3.1 8s base prompt export, English prose preservation, ZIP filename confinement, localStorage schema validation, and XML control-character stripping', () => {
    // 1. Veo 3.1 Markdown export outputs single base prompt for <=8s clips and exact Extend only when Prompt > 8s (zero decimals)
    const veoPkg = compileSceneFlowPackage(1, { flowMode: 'VEO_31_8S_EXTEND' });
    const veoMd = exportSceneFlowMarkdown(veoPkg);
    expect(veoMd).toContain('Cut-Matched Dailies (Cut + 1s Lead-In + 1s Lead-Out)');
    expect(veoMd).toContain('ACTION (8s VEO 3.1 BASE OF');
    expect(veoMd).toMatch(/VEO 3\.1 EXTEND \(\+\d+s TO \d+s AT 1\.0x REAL-TIME\):/);
    expect(/\b\d+\.\d+s\b/.test(veoMd)).toBe(false);

    // 2. sanitizeFlowNaturalProse preserves normal English words ("import", "function") while stripping code brackets
    expect(
      sanitizeFlowNaturalProse(
        'Freddie inspects the {import} crate [stamp] and checks the latch `function` undefined.',
      ),
    ).toBe('Freddie inspects the import crate stamp and checks the latch function .');

    // 3. PKZIP filename confinement neutralizes path traversal sequences
    expect(sanitizeZipEntryFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeZipEntryFilename('..\\..\\Windows\\System32\\cmd.exe')).toBe('cmd.exe');
    expect(sanitizeZipEntryFilename('../../../')).toBe('ingredient_1.png');
    const zipBytes = buildFlowIngredientsZip([
      { filename: '../../unsafe/Freddie_July_01.png', data: new Uint8Array([1, 2, 3]) },
    ]);
    const zipLatin1 = new TextDecoder('utf-8').decode(zipBytes);
    expect(zipLatin1).toContain('Freddie_July_01.png');
    expect(zipLatin1).not.toContain('../');
    expect(zipLatin1).not.toContain('unsafe/');

    // 4. loadDirectorOverridesFromStorage rejects malformed cuts and prototype-pollution keys
    const tamperedJson =
      '{"__proto__":[{"polluted":true}],"1":[{"broken":123}],"2":[{"title":"Valid","coreActionBeat2to13s":"Holds steady.","shotSize":"INVALID_ENUM","composition":"SINGLE","speechMode":"NONE"}]}';
    const safeLoaded = loadDirectorOverridesFromStorage({
      getItem: () => tamperedJson,
    });
    expect(Object.keys(safeLoaded)).toHaveLength(0);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // 5. escapeXml strips illegal XML 1.0 control characters while escaping entities
    expect(escapeXml('Scene\x00 01 & "Cut"\x07 <A>')).toBe(
      'Scene 01 &amp; &quot;Cut&quot; &lt;A&gt;',
    );
  });
});
