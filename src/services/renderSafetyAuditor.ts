// SPDX-License-Identifier: Apache-2.0
import {
  type CompiledSceneFlowPackage,
  type FlowGenerationMode,
  compileProjectSceneFlowPackage,
} from '../lib/googleFlowCompiler';
import { SpeechMode } from '../lib/pipelineRules';
import type { ProjectPack } from '../types/projectPack';
import {
  BLENDER_3D_LEAK_REGEX,
  PAINT_2D_LEAK_REGEX,
  countWords,
  yieldToIdleSlice,
} from './dualPromptCompiler';
import { auditPureVideoAndDryDialogueDiscipline } from '../lib/stagecraft/craftStageProductionEngine';
import {
  BARE_UNTAGGED_HAND_INSERT_REGEX,
  EXPLICIT_GENDER_AGE_TOKEN_REGEX,
  POPULATION_LOCK_REGEX,
  TURNAROUND_ANTI_CLONING_REGEX,
  ZERO_PERSON_FORBIDDEN_LIP_MOUTH_REGEX,
  isPetCharacter,
  resolveShotVisiblePopulation,
} from '../lib/characterIdentityRegistry';

export type RenderSafetyRuleId =
  | 'ZERO_QUOTES_IN_AUDIO'
  | 'WORD_RATE_FIT'
  | 'MAX_3_HANDLES'
  | 'SILENT_VO_CLOSED_LIPS'
  | 'FREDDIE_WATCH_CHRONOLOGY'
  | 'EXACT_24FPS_FRAME_MATCH'
  | 'STRICT_2D_3D_LEXICON_SEPARATION'
  | 'PURE_VIDEO_AND_DRY_DIALOGUE_ONLY'
  | 'EXPLICIT_GENDER_AGE_IDENTITY'
  | 'ANTI_GHOST_ZERO_PERSON_HYGIENE'
  | 'EXACT_POPULATION_LOCK'
  | 'DYNAMIC_CUT_MATCHED_DURATION'
  | 'TRUNCATED_UI_LABEL_LEAK'
  | 'DANGLING_FRAGMENT_TRUNCATION'
  | 'CONTINUITY_STATE_LOCK';

export interface RenderSafetyRuleStatus {
  ruleId: RenderSafetyRuleId;
  label: string;
  passed: boolean;
  violationCount: number;
  summary: string;
}

export interface ShotSafetyViolation {
  shotId: string;
  sceneNumber: number;
  sceneCode: string;
  ruleId: RenderSafetyRuleId;
  severity: 'warning' | 'blocker';
  message: string;
}

export interface SceneRenderSafetyAudit {
  sceneNumber: number;
  sceneCode: string;
  totalShots: number;
  safeShots: number;
  violations: ShotSafetyViolation[];
  ruleBreakdown: RenderSafetyRuleStatus[];
  hasBlockers: boolean;
  hasNotices: boolean;
}

export interface ProjectStressTestAuditReport {
  projectId: string;
  projectTitle: string;
  flowMode: FlowGenerationMode;
  syncedScenesCount: number;
  totalScenesCount: number;
  totalFlowClips: number;
  totalBlenderClips: number;
  customArtistPresetsCount: number;
  totalViolations: number;
  blockerCount: number;
  warningCount: number;
  ruleBreakdown: RenderSafetyRuleStatus[];
  sceneViolationDetails: SceneRenderSafetyAudit[];
  elapsedMs: number;
  aborted: boolean;
}

const RULE_LABELS: Record<RenderSafetyRuleId, string> = {
  ZERO_QUOTES_IN_AUDIO: 'Zero quotation marks in AUDIO dialogue',
  WORD_RATE_FIT: 'Spoken word rate fits clip duration',
  MAX_3_HANDLES: 'Max 3 active @Handles per clip',
  SILENT_VO_CLOSED_LIPS: 'Silent & (V.O.) shots keep closed lips',
  FREDDIE_WATCH_CHRONOLOGY: 'Pre-SC028 watchless vs SC028+ watch lock',
  EXACT_24FPS_FRAME_MATCH: 'Exact 24fps frame sync (Flow = Blender = NLE)',
  STRICT_2D_3D_LEXICON_SEPARATION: 'Strict 2D Flow vs 3D Blender lexicon isolation',
  PURE_VIDEO_AND_DRY_DIALOGUE_ONLY:
    'Pure video & dry dialogue only (0 music/SFX/foley + valid 2-shot bridge)',
  EXPLICIT_GENDER_AGE_IDENTITY:
    'Explicit gender & age-bracket lock (male/female/boy/girl/man/woman + hand inserts)',
  ANTI_GHOST_ZERO_PERSON_HYGIENE:
    'Zero-person lip/mouth hygiene & no off-screen (O.S.)/(V.O.) @Character plates',
  EXACT_POPULATION_LOCK:
    'Exact POPULATION LOCK headcount & turnaround anti-cloning guard',
  DYNAMIC_CUT_MATCHED_DURATION:
    'Dynamic whole-second duration (Cut + 1s lead-in + 1s lead-out, zero decimal seconds)',
  TRUNCATED_UI_LABEL_LEAK:
    'Zero UI-truncated ellipses (… / ...) leaked into plates, ingredients, or prompt prose',
  DANGLING_FRAGMENT_TRUNCATION:
    'Zero mid-sentence truncations or dangling quantifiers/prepositions',
  CONTINUITY_STATE_LOCK:
    'Scale-aware plate cues, canonical cat species, door/prop locks & vocal-SFX mouth state',
};

const ALL_RULE_IDS: readonly RenderSafetyRuleId[] = [
  'ZERO_QUOTES_IN_AUDIO',
  'WORD_RATE_FIT',
  'MAX_3_HANDLES',
  'SILENT_VO_CLOSED_LIPS',
  'FREDDIE_WATCH_CHRONOLOGY',
  'EXACT_24FPS_FRAME_MATCH',
  'STRICT_2D_3D_LEXICON_SEPARATION',
  'PURE_VIDEO_AND_DRY_DIALOGUE_ONLY',
  'EXPLICIT_GENDER_AGE_IDENTITY',
  'ANTI_GHOST_ZERO_PERSON_HYGIENE',
  'EXACT_POPULATION_LOCK',
  'DYNAMIC_CUT_MATCHED_DURATION',
  'TRUNCATED_UI_LABEL_LEAK',
  'DANGLING_FRAGMENT_TRUNCATION',
  'CONTINUITY_STATE_LOCK',
];

const LIP_CONFLICT_IN_SILENT_REGEX =
  /\b(?:mouth\s+opens?\s+to\s+speak|lips\s+part(?:ing)?\s+to\s+speak|speaking\s+aloud|speaks\s+aloud)\b/i;

function extractAudioLine(flowPrompt: string): string {
  const m = /^AUDIO:.*$/m.exec(flowPrompt);
  return m ? m[0] : '';
}

function extractSpokenClauseFromAudioLine(audioLine: string): string {
  const withoutGuide =
    audioLine.split(/\bNLE\s+(?:V\.O\.|O\.S\.)\s+(?:GUIDE|DIALOGUE)\s+TRACK\b/i)[0] ?? audioLine;
  const m =
    /\b(?:says(?:\s+steadily|\s+in\s+[^:]+)?|calls\s+out(?:\s+in\s+[^:]+)?):\s*(.+)$/i.exec(
      withoutGuide,
    );
  if (!m) return '';
  return m[1]
    .replace(/,\s*while\s+onscreen\s+character\s+(?:listens|keeps\s+silent\s+closed\s+lips)[^.]*\.?$/i, '')
    .replace(/,\s*clean\s+uncaptioned\s+anime\s+frame[^.]*\.?$/i, '')
    .replace(/,\s*no\s+background\s+music\.?$/i, '')
    .trim();
}

/**
 * Pure deterministic linter verifying all 8 Flow + Blender + Pure Dry-Dialogue Render-Safety invariants across every shot of a compiled scene.
 */
export function auditCompiledSceneRenderSafety(
  pkg: CompiledSceneFlowPackage,
  options?: { isGoldStandard?: boolean },
): SceneRenderSafetyAudit {
  const violations: ShotSafetyViolation[] = [];
  const ruleCounts: Record<RenderSafetyRuleId, number> = {
    ZERO_QUOTES_IN_AUDIO: 0,
    WORD_RATE_FIT: 0,
    MAX_3_HANDLES: 0,
    SILENT_VO_CLOSED_LIPS: 0,
    FREDDIE_WATCH_CHRONOLOGY: 0,
    EXACT_24FPS_FRAME_MATCH: 0,
    STRICT_2D_3D_LEXICON_SEPARATION: 0,
    PURE_VIDEO_AND_DRY_DIALOGUE_ONLY: 0,
    EXPLICIT_GENDER_AGE_IDENTITY: 0,
    ANTI_GHOST_ZERO_PERSON_HYGIENE: 0,
    EXACT_POPULATION_LOCK: 0,
    DYNAMIC_CUT_MATCHED_DURATION: 0,
    TRUNCATED_UI_LABEL_LEAK: 0,
    DANGLING_FRAGMENT_TRUNCATION: 0,
    CONTINUITY_STATE_LOCK: 0,
  };

  const isGoldStandard = options?.isGoldStandard ?? true;
  let safeShots = 0;

  for (const shot of pkg.shots) {
    const flowText = shot.compiledFlowPrompt ?? shot.flowPrompt;
    const blenderText = shot.compiledBlenderPrompt ?? '';
    let shotHasViolation = false;

    const addViolation = (
      ruleId: RenderSafetyRuleId,
      severity: 'warning' | 'blocker',
      message: string,
    ) => {
      shotHasViolation = true;
      ruleCounts[ruleId] += 1;
      violations.push({
        shotId: shot.shotId,
        sceneNumber: pkg.sceneNumber,
        sceneCode: pkg.sceneCode,
        ruleId,
        severity,
        message,
      });
    };

    // 1. ZERO_QUOTES_IN_AUDIO
    const audioLine = extractAudioLine(flowText);
    if (!audioLine || /["'“”‘’]/.test(audioLine)) {
      addViolation(
        'ZERO_QUOTES_IN_AUDIO',
        'blocker',
        `${shot.shotId}: AUDIO slot contains quotation marks or is missing.`,
      );
    }

    // 2. WORD_RATE_FIT
    const wordCap = shot.flowMode === 'VEO_31_8S_EXTEND' ? 14 : 30;
    const spokenClause = extractSpokenClauseFromAudioLine(audioLine);
    const spokenWordsInPrompt = countWords(spokenClause);
    if (spokenWordsInPrompt > wordCap) {
      addViolation(
        'WORD_RATE_FIT',
        'blocker',
        `${shot.shotId}: Spoken audio in prompt is ${spokenWordsInPrompt} words (exceeds ${wordCap}-word cap).`,
      );
    }

    // 3. MAX_3_HANDLES
    const uniqueHandlesInPrompt = new Set(flowText.match(/@[A-Za-z0-9_]+/g) ?? []);
    if (
      uniqueHandlesInPrompt.size > 3 ||
      (shot.renderSafetyReport && shot.renderSafetyReport.activeHandleCount > 3)
    ) {
      addViolation(
        'MAX_3_HANDLES',
        'blocker',
        `${shot.shotId}: Exceeds maximum 3 active @Handles per clip (${uniqueHandlesInPrompt.size} found).`,
      );
    }

    // 4. SILENT_VO_CLOSED_LIPS
    const isSilentOrVo =
      shot.deliveryType !== 'vocal_nonverbal' &&
      (shot.deliveryType === 'silent' ||
        shot.deliveryType === 'voiceover_vo' ||
        shot.deliveryType === 'offscreen_os' ||
        shot.closedMouthOnVoiceover ||
        shot.speechMode === SpeechMode.NONE ||
        shot.speechMode === SpeechMode.OFFSCREEN_VOICEOVER);
    if (isSilentOrVo) {
      if (LIP_CONFLICT_IN_SILENT_REGEX.test(flowText)) {
        addViolation(
          'SILENT_VO_CLOSED_LIPS',
          'blocker',
          `${shot.shotId}: Silent or (V.O.) shot contains lip-opening / speaking-aloud action.`,
        );
      } else if (!/\b(?:closed|silence|silent)\b/i.test(flowText)) {
        addViolation(
          'SILENT_VO_CLOSED_LIPS',
          'warning',
          `${shot.shotId}: Silent or (V.O.) shot should explicitly reinforce closed silent lips.`,
        );
      }
    }

    // 5. FREDDIE_WATCH_CHRONOLOGY
    const hasFreddieCharacterHandle = /@Freddie_(?!Charcoal_Portfolio)[A-Za-z0-9_]+/i.test(
      flowText,
    );
    const hasFreddie =
      Boolean(shot.characterIngredient?.characterKey?.startsWith('freddie_')) ||
      hasFreddieCharacterHandle;
    if (isGoldStandard && hasFreddie) {
      const watchAllowed = Boolean(pkg.roadmap.freddieWatchAllowed);
      if (!watchAllowed) {
        if (/\bwears\b[^.\n]*\bwristwatch\b/i.test(flowText)) {
          addViolation(
            'FREDDIE_WATCH_CHRONOLOGY',
            'blocker',
            `${shot.shotId}: Pre-SC028 Freddie clip erroneously mentions wearing a wristwatch.`,
          );
        } else if (!/\bwatchless\b/i.test(flowText)) {
          addViolation(
            'FREDDIE_WATCH_CHRONOLOGY',
            'warning',
            `${shot.shotId}: Pre-SC028 Freddie clip is missing the bare watchless left wrist lock.`,
          );
        }
      } else {
        if (/\bwatchless\b/i.test(flowText)) {
          addViolation(
            'FREDDIE_WATCH_CHRONOLOGY',
            'blocker',
            `${shot.shotId}: Scene 28+ Freddie clip erroneously states bare watchless wrist.`,
          );
        } else if (!/\bwristwatch\b/i.test(flowText)) {
          addViolation(
            'FREDDIE_WATCH_CHRONOLOGY',
            'warning',
            `${shot.shotId}: Scene 28+ Freddie clip is missing his scratched wristwatch continuity lock.`,
          );
        }
      }
    }

    // 6. EXACT_24FPS_FRAME_MATCH
    const roundedFrames = Math.round(shot.editorialDurationSec * 24);
    const expectedBlenderEndToken = `F${String(Math.max(24, roundedFrames)).padStart(3, '0')}`;
    if (shot.editorialFrames24 <= 0 || roundedFrames !== shot.editorialFrames24) {
      addViolation(
        'EXACT_24FPS_FRAME_MATCH',
        'blocker',
        `${shot.shotId}: Editorial frame mismatch (${shot.editorialDurationSec}s vs ${shot.editorialFrames24}f).`,
      );
    } else if (
      blenderText &&
      (!blenderText.includes('24.000 fps') ||
        (!blenderText.includes(expectedBlenderEndToken) &&
          !blenderText.includes(`F${String(Math.max(24, roundedFrames)).padStart(4, '0')}`) &&
          !blenderText.includes(`${roundedFrames}f`) &&
          !(
            typeof shot.sceneTimelineEndFrame24 === 'number' &&
            blenderText.includes(`F${String(shot.sceneTimelineEndFrame24).padStart(4, '0')}`)
          )))
    ) {
      addViolation(
        'EXACT_24FPS_FRAME_MATCH',
        'warning',
        `${shot.shotId}: Blender keyframe range (${expectedBlenderEndToken}) out of sync with editorial frames.`,
      );
    }

    // 7. STRICT_2D_3D_LEXICON_SEPARATION
    BLENDER_3D_LEAK_REGEX.lastIndex = 0;
    const has3dInFlow = BLENDER_3D_LEAK_REGEX.test(flowText);
    PAINT_2D_LEAK_REGEX.lastIndex = 0;
    const has2dInBlender = Boolean(blenderText) && PAINT_2D_LEAK_REGEX.test(blenderText);
    if (has3dInFlow || has2dInBlender) {
      addViolation(
        'STRICT_2D_3D_LEXICON_SEPARATION',
        'blocker',
        `${shot.shotId}: Detected ${
          has3dInFlow ? '3D rig vocabulary inside Flow prompt' : '2D cel/gouache vocabulary inside Blender prompt'
        }.`,
      );
    }

    // 8. PURE_VIDEO_AND_DRY_DIALOGUE_ONLY
    const pureAudit = auditPureVideoAndDryDialogueDiscipline({
      promptText: flowText,
      flowInputMode: shot.flowInputMode ?? 'FRAMES_SINGLE_SHOT_LOCK',
      transitionBridge: shot.transitionBridge ?? null,
    });
    if (!pureAudit.passed) {
      for (const msg of pureAudit.violations) {
        addViolation('PURE_VIDEO_AND_DRY_DIALOGUE_ONLY', 'blocker', `${shot.shotId}: ${msg}`);
      }
    }

    // Strip editorial NLE V.O./O.S. guide track text when auditing visual/Flow prose
    const flowWithoutNleGuide = flowText.replace(
      /\s*NLE\s+(?:V\.O\.|O\.S\.)\s+(?:GUIDE|DIALOGUE)\s+TRACK\s*—[^\n]*/gi,
      '',
    );
    const actionLine = /^ACTION\b.*$/m.exec(flowWithoutNleGuide)?.[0] ?? '';

    const shotPopulation = resolveShotVisiblePopulation({
      title: shot.title,
      shotScaleLabel: shot.shotScaleLabel,
      compositionLabel: shot.compositionLabel,
      actionText: actionLine || shot.slots?.actionLine || '',
      hasSpokenOnscreen: shot.deliveryType === 'onscreen' && Boolean(shot.sanitizedSpokenDialogue),
      boundSlots: shot.flowReferenceSlots,
      characterHandle: shot.characterIngredient?.handle ?? null,
      characterLabel: shot.characterIngredient?.label ?? null,
      characterKey: shot.characterIngredient?.characterKey ?? null,
    });

    // 9. ANTI_GHOST_ZERO_PERSON_HYGIENE (Rules A & B)
    if (shotPopulation.visibleHumanCount === 0) {
      if (ZERO_PERSON_FORBIDDEN_LIP_MOUTH_REGEX.test(flowWithoutNleGuide)) {
        addViolation(
          'ANTI_GHOST_ZERO_PERSON_HYGIENE',
          'blocker',
          `${shot.shotId}: 0-person shot mentions "visible character", "lips", or "mouths" which can spawn ghost figures in Google Flow.`,
        );
      }
      const leakedOffscreenHuman = shot.flowReferenceSlots.find(
        (s) =>
          (s.slotRole === 'character_primary_master' ||
            s.slotRole === 'character_secondary_master') &&
          !isPetCharacter({ handle: s.handle, label: s.label }),
      );
      if (leakedOffscreenHuman) {
        addViolation(
          'ANTI_GHOST_ZERO_PERSON_HYGIENE',
          'blocker',
          `${shot.shotId}: 0-person shot erroneously attaches off-screen human @Character plate ${leakedOffscreenHuman.handle}.`,
        );
      }
    } else if (
      (shot.deliveryType === 'offscreen_os' || shot.deliveryType === 'voiceover_vo') &&
      shot.flowReferenceSlots.some((s) => isPetCharacter({ handle: s.handle, label: s.label })) &&
      shot.flowReferenceSlots.some(
        (s) =>
          (s.slotRole === 'character_primary_master' ||
            s.slotRole === 'character_secondary_master') &&
          !isPetCharacter({ handle: s.handle, label: s.label }),
      )
    ) {
      addViolation(
        'ANTI_GHOST_ZERO_PERSON_HYGIENE',
        'blocker',
        `${shot.shotId}: Pet-only shot reacting to off-screen (O.S.)/(V.O.) voice erroneously attaches a human @Character plate.`,
      );
    }

    // 10. EXPLICIT_GENDER_AGE_IDENTITY
    if (shotPopulation.visibleHumanCount >= 1) {
      if (!EXPLICIT_GENDER_AGE_TOKEN_REGEX.test(flowWithoutNleGuide)) {
        addViolation(
          'EXPLICIT_GENDER_AGE_IDENTITY',
          'blocker',
          `${shot.shotId}: Populated or hand-insert shot is missing an explicit gender/age-bracket descriptor (male/female/boy/girl/man/woman).`,
        );
      } else if (
        shotPopulation.isHandOnlyInsert &&
        BARE_UNTAGGED_HAND_INSERT_REGEX.test(actionLine) &&
        !EXPLICIT_GENDER_AGE_TOKEN_REGEX.test(actionLine)
      ) {
        addViolation(
          'EXPLICIT_GENDER_AGE_IDENTITY',
          'blocker',
          `${shot.shotId}: Tactile hand-insert shot uses bare "Fingers"/"Hands"/"Thumb" without explicit male/female/boy/girl/man/woman anatomy tag.`,
        );
      }
    }

    // 11. EXACT_POPULATION_LOCK (Rules C & D)
    if (!POPULATION_LOCK_REGEX.test(flowWithoutNleGuide)) {
      addViolation(
        'EXACT_POPULATION_LOCK',
        'blocker',
        `${shot.shotId}: Shot is missing its mandatory POPULATION LOCK exact human headcount clause.`,
      );
    } else if (
      shotPopulation.attachedHumanTurnaroundHandles.length > 0 &&
      !TURNAROUND_ANTI_CLONING_REGEX.test(flowWithoutNleGuide)
    ) {
      addViolation(
        'EXACT_POPULATION_LOCK',
        'blocker',
        `${shot.shotId}: Human turnaround reference plate attached without Rule D single-character anti-cloning guard.`,
      );
    }

    // 12. DYNAMIC_CUT_MATCHED_DURATION (Whole-second cut [2..13] + 2s handles, zero decimal seconds)
    const cutSec = shot.editorialDurationSec;
    const isWholeCutSec = Number.isInteger(cutSec) && cutSec >= 2 && cutSec <= 13;
    const expectedCutFrames = Math.round(cutSec * 24);
    const expectedDailyFrames = expectedCutFrames + 48;
    const expectedInFrame = 24;
    const expectedOutFrame = 24 + expectedCutFrames;
    const expectedGenSec = cutSec + 2;
    const decimalSecMatch =
      /\b\d+\.\d+s\b/.exec(flowWithoutNleGuide) ??
      (shot.veoExtend7sPrompt ? /\b\d+\.\d+s\b/.exec(shot.veoExtend7sPrompt) : null);

    if (!isWholeCutSec) {
      addViolation(
        'DYNAMIC_CUT_MATCHED_DURATION',
        'blocker',
        `${shot.shotId}: Cut duration ${cutSec}s must be a whole integer between 2s and 13s (use toWholeCutSeconds ceiling).`,
      );
    } else if (
      shot.editorialFrames24 !== expectedCutFrames ||
      shot.dailyTotalDurationSec !== expectedGenSec ||
      shot.dailyTotalFrames24 !== expectedDailyFrames ||
      shot.inFrame24 !== expectedInFrame ||
      shot.outFrame24 !== expectedOutFrame
    ) {
      addViolation(
        'DYNAMIC_CUT_MATCHED_DURATION',
        'blocker',
        `${shot.shotId}: Cut-matched handle frames mismatch (got cut=${shot.editorialFrames24}f, gen=${shot.dailyTotalDurationSec}s/${shot.dailyTotalFrames24}f, in=${shot.inFrame24}f, out=${shot.outFrame24}f; expected cut=${expectedCutFrames}f, gen=${expectedGenSec}s/${expectedDailyFrames}f, in=24f, out=${expectedOutFrame}f).`,
      );
    } else if (decimalSecMatch) {
      addViolation(
        'DYNAMIC_CUT_MATCHED_DURATION',
        'blocker',
        `${shot.shotId}: Decimal second duration token "${decimalSecMatch[0]}" detected in Google Flow prompt; whole integer seconds only (e.g. 0s to 1s, ${expectedGenSec}s).`,
      );
    } else if (
      expectedGenSec !== 15 &&
      /(?:ACTION\s*\(\s*15(?:\.0)?s\s+REAL-TIME|Continuous\s+15(?:\.0)?-?second|\b2(?:\.0)?s\s+to\s+13(?:\.0)?s|\b13(?:\.0)?s\s+to\s+15(?:\.0)?s)/i.test(
        flowWithoutNleGuide,
      )
    ) {
      addViolation(
        'DYNAMIC_CUT_MATCHED_DURATION',
        'blocker',
        `${shot.shotId}: Hardcoded 15s / 2s-to-13s duration padding detected instead of cut-matched ${expectedGenSec}s (${cutSec}s cut + 1s lead-in + 1s lead-out).`,
      );
    } else if (
      shot.flowMode === 'VEO_31_8S_EXTEND' &&
      expectedGenSec <= 8 &&
      shot.veoExtend7sPrompt !== null
    ) {
      addViolation(
        'DYNAMIC_CUT_MATCHED_DURATION',
        'blocker',
        `${shot.shotId}: Gen Clip ${expectedGenSec}s <= 8s must emit a single base Veo prompt with veoExtend7sPrompt = null.`,
      );
    }

    // 13. TRUNCATED_UI_LABEL_LEAK (Zero Unicode … or truncated UI plate/label ASCII ... in visual/plate slots)
    const nonDialogueHeaderLines = flowWithoutNleGuide
      .split('\n')
      .filter((line) => !/^\s*AUDIO:/i.test(line))
      .join('\n');
    const slotTextToCheck = [
      nonDialogueHeaderLines,
      ...(shot.flowReferenceSlots ?? []).flatMap((sl) => [
        sl.humanDisplayBadge ?? '',
        sl.label ?? '',
        sl.masterFilename ?? '',
        sl.resolvedAngleCue ?? '',
      ]),
    ].join('\n');
    const hasUnicodeEllipsis =
      /\u2026/.test(flowText) ||
      /\u2026/.test(slotTextToCheck) ||
      (shot.veoExtend7sPrompt ? /\u2026/.test(shot.veoExtend7sPrompt) : false);
    const asciiTruncMatch = /[A-Za-z]{2,}\.\.\.(?=\s*(?:[,)\];—\n]|$))/.exec(
      nonDialogueHeaderLines,
    );
    if (hasUnicodeEllipsis || asciiTruncMatch) {
      addViolation(
        'TRUNCATED_UI_LABEL_LEAK',
        'blocker',
        `${shot.shotId}: UI-truncated ellipsis (${hasUnicodeEllipsis ? '…' : asciiTruncMatch?.[0]}) leaked into compiled Flow prompt or reference plate slot.`,
      );
    }

    // 14. DANGLING_FRAGMENT_TRUNCATION (No mid-sentence truncation / severed quantifiers/prepositions)
    const danglingMatch =
      /(?:,\s*zero\.|\bin\s+a\s+sweeping\.|\bhold\s+in\s+clean\.|\b(?:with|into|onto|toward|between|beside|across|through)\s+(?:a|an|the)\s*(?:[a-z]+\s+)?(?:sweeping|clean|steady|gentle|quiet|locked)\.|(?:^|\s)(?:a|an|the|my|his|her|their|its)\s*\.(?=\s|$)|\bfrom\s+behind\.(?=\s*(?:Enforce|From\s+\d+s|\n|$)))/i.exec(
        flowWithoutNleGuide,
      );
    if (danglingMatch) {
      addViolation(
        'DANGLING_FRAGMENT_TRUNCATION',
        'blocker',
        `${shot.shotId}: Detected mid-sentence truncated or dangling fragment "${danglingMatch[0].trim()}".`,
      );
    }

    // 15. CONTINUITY_STATE_LOCK (Scale-aware plate cues, canonical cat species, door/prop locks & vocal_nonverbal state)
    const isInsertOrMacro =
      /TACTILE_INSERT|INSERT|MACRO|HAND_INSERT/i.test(shot.compositionLabel ?? '') ||
      /Extreme\s+Close|ECU|Macro|Hand\s+Insert/i.test(shot.shotScaleLabel ?? '') ||
      /Insert/i.test(shot.title ?? '') ||
      Number.parseInt(String(shot.lensMm), 10) >= 85;
    if (
      !isInsertOrMacro &&
      /\barchitectural\s+tabletop\s+and\s+surface\s+grain\s+detail\b/i.test(flowWithoutNleGuide)
    ) {
      addViolation(
        'CONTINUITY_STATE_LOCK',
        'blocker',
        `${shot.shotId}: Wide/medium/MCU non-insert shot erroneously requests "architectural tabletop and surface grain detail" instead of room/doorway geography or background depth plane.`,
      );
    }

    if (
      /@Flores_Cat_/i.test(flowWithoutNleGuide) &&
      /\btabby\b/i.test(flowWithoutNleGuide)
    ) {
      addViolation(
        'CONTINUITY_STATE_LOCK',
        'blocker',
        `${shot.shotId}: @Flores_Cat_ attached with off-model "tabby" breed noun (must be calico housecat).`,
      );
    }

    if (shot.deliveryType === 'vocal_nonverbal' && shotPopulation.visibleHumanCount > 0) {
      if (
        /\b(?:closed\s+silent\s+lips|silent\s+closed\s+lips|mouth\s+completely\s+closed|closed-lip\s+repose)\b/i.test(
          flowWithoutNleGuide,
        )
      ) {
        addViolation(
          'CONTINUITY_STATE_LOCK',
          'blocker',
          `${shot.shotId}: vocal_nonverbal shot must allow natural mouth animation instead of silent closed lips.`,
        );
      }
      if (!/\bClean\s+dry\s+solo\s+human\s+voice\s+of\b/i.test(audioLine)) {
        addViolation(
          'CONTINUITY_STATE_LOCK',
          'blocker',
          `${shot.shotId}: vocal_nonverbal shot AUDIO line must specify "Clean dry solo human voice of ...".`,
        );
      }
    }

    const mentionsStationaryPortal =
      /\b(?:doorway|threshold|hall\s+door|bedroom\s+door|kitchen\s+door|front\s+door|cabinet\s+door|window)\b/i.test(
        actionLine,
      ) &&
      !/\b(?:opens?\s+(?:the\s+)?(?:[a-z]+\s+){0,2}(?:door|cabinet|window)|closes?\s+(?:the\s+)?(?:[a-z]+\s+){0,2}(?:door|cabinet|window)|pulling\s+(?:the\s+)?door\s+open|pushing\s+(?:the\s+)?door|eases?\s+(?:the\s+|a\s+)?(?:[a-z]+\s+){0,2}(?:door|cabinet|window)\s+open|pulls?\s+open\s+(?:the\s+)?door|pushes?\s+open\s+(?:the\s+)?door|latching|unlatching)\b/i.test(
        actionLine,
      );
    if (
      mentionsStationaryPortal &&
      /^STYLE\s*&\s*CONTINUITY\s+LOCK:/im.test(flowWithoutNleGuide) &&
      !/(?:\bDOOR\s*&\s*PROP\s+LOCK:|\bdoor(?:s)?\s+and\s+windows?\s+(?:remain|stay)\s+fixed\s+in\s+their\s+opening\s+state\b)/i.test(
        flowWithoutNleGuide,
      )
    ) {
      addViolation(
        'CONTINUITY_STATE_LOCK',
        'warning',
        `${shot.shotId}: Stationary doorway/threshold/window shot should include explicit DOOR & PROP LOCK continuity.`,
      );
    }

    if (!shotHasViolation) {
      safeShots += 1;
    }
  }

  const ruleBreakdown: RenderSafetyRuleStatus[] = ALL_RULE_IDS.map((ruleId) => {
    const count = ruleCounts[ruleId];
    return {
      ruleId,
      label: RULE_LABELS[ruleId],
      passed: count === 0,
      violationCount: count,
      summary: count === 0 ? 'Pass' : `${count} issue(s)`,
    };
  });

  return {
    sceneNumber: pkg.sceneNumber,
    sceneCode: pkg.sceneCode,
    totalShots: pkg.shots.length,
    safeShots,
    violations,
    ruleBreakdown,
    hasBlockers: violations.some((v) => v.severity === 'blocker'),
    hasNotices: violations.length > 0,
  };
}

/**
 * Non-blocking 135-scene Stress-Test Auditor yielding via `requestIdleCallback`
 * (with `setTimeout(resolve, 0)` fallback) across 15-scene slices so the UI stays 100% responsive.
 */
export async function runProjectStressTestAuditAsync(
  project: ProjectPack,
  flowMode: FlowGenerationMode,
  options: {
    chunkSize?: number;
    signal?: AbortSignal;
    onProgress?: (progress: {
      completedScenes: number;
      totalScenes: number;
      percent: number;
    }) => void;
  } = {},
): Promise<ProjectStressTestAuditReport> {
  const startMs = Date.now();
  const chunkSize = Math.max(1, options.chunkSize ?? 15);
  const totalScenesCount = project.scenes.length;

  let syncedScenesCount = 0;
  let totalFlowClips = 0;
  let totalBlenderClips = 0;
  let blockerCount = 0;
  let warningCount = 0;
  const sceneViolationDetails: SceneRenderSafetyAudit[] = [];

  const aggregateRuleCounts: Record<RenderSafetyRuleId, number> = {
    ZERO_QUOTES_IN_AUDIO: 0,
    WORD_RATE_FIT: 0,
    MAX_3_HANDLES: 0,
    SILENT_VO_CLOSED_LIPS: 0,
    FREDDIE_WATCH_CHRONOLOGY: 0,
    EXACT_24FPS_FRAME_MATCH: 0,
    STRICT_2D_3D_LEXICON_SEPARATION: 0,
    PURE_VIDEO_AND_DRY_DIALOGUE_ONLY: 0,
    EXPLICIT_GENDER_AGE_IDENTITY: 0,
    ANTI_GHOST_ZERO_PERSON_HYGIENE: 0,
    EXACT_POPULATION_LOCK: 0,
    DYNAMIC_CUT_MATCHED_DURATION: 0,
    TRUNCATED_UI_LABEL_LEAK: 0,
    DANGLING_FRAGMENT_TRUNCATION: 0,
    CONTINUITY_STATE_LOCK: 0,
  };

  for (let i = 0; i < totalScenesCount; i += chunkSize) {
    if (options.signal?.aborted) {
      break;
    }

    const slice = project.scenes.slice(i, i + chunkSize);
    for (const scene of slice) {
      const pkg = compileProjectSceneFlowPackage(project, scene.sceneNumber, { flowMode });
      const sceneAudit = auditCompiledSceneRenderSafety(pkg, {
        isGoldStandard: project.isBuiltInGoldStandard,
      });

      syncedScenesCount += 1;
      totalFlowClips += pkg.shots.length;
      totalBlenderClips += pkg.shots.filter((s) => Boolean(s.compiledBlenderPrompt?.trim())).length;

      for (const r of sceneAudit.ruleBreakdown) {
        aggregateRuleCounts[r.ruleId] += r.violationCount;
      }
      for (const v of sceneAudit.violations) {
        if (v.severity === 'blocker') blockerCount += 1;
        else warningCount += 1;
      }
      if (sceneAudit.violations.length > 0) {
        sceneViolationDetails.push(sceneAudit);
      }
    }

    const completedScenes = Math.min(totalScenesCount, i + slice.length);
    options.onProgress?.({
      completedScenes,
      totalScenes: totalScenesCount,
      percent:
        totalScenesCount === 0 ? 100 : Math.round((completedScenes / totalScenesCount) * 100),
    });

    if (completedScenes < totalScenesCount) {
      await yieldToIdleSlice();
    }
  }

  const ruleBreakdown: RenderSafetyRuleStatus[] = ALL_RULE_IDS.map((ruleId) => {
    const count = aggregateRuleCounts[ruleId];
    return {
      ruleId,
      label: RULE_LABELS[ruleId],
      passed: count === 0,
      violationCount: count,
      summary: count === 0 ? '0 violations across all audited clips' : `${count} violation(s)`,
    };
  });

  return {
    projectId: project.projectId,
    projectTitle: project.projectTitle,
    flowMode,
    syncedScenesCount,
    totalScenesCount,
    totalFlowClips,
    totalBlenderClips,
    customArtistPresetsCount: project.customBubblePresets?.length ?? 0,
    totalViolations: blockerCount + warningCount,
    blockerCount,
    warningCount,
    ruleBreakdown,
    sceneViolationDetails,
    elapsedMs: Math.max(1, Date.now() - startMs),
    aborted: Boolean(options.signal?.aborted),
  };
}
