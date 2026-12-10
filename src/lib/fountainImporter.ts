// SPDX-License-Identifier: Apache-2.0
import { CHARACTER_REFERENCE_BIBLE, type ScriptBeatSpec } from './movieBibleData';
import { SpeechMode, VOICE_PROFILES } from './pipelineRules';
import { fdxXmlToFountainText, isLikelyFdxXml } from './scriptcraft/scriptDoc';

export interface ParsedFountainSceneResult {
  slugline: string | null;
  scriptBeats: ScriptBeatSpec[];
  distinctSpeakerIds: string[];
  matchedCharacterKeys: string[];
}

export type FountainImportResult = ParsedFountainSceneResult;

const SLUGLINE_REGEX = /^(?:INT\.|EXT\.|INT\.\/EXT\.|EXT\.\/INT\.|I\/E\.)\s+.+/i;
const TRANSITION_LINE_REGEX = /^(?:FADE\s+(?:IN|OUT)|CUT\s+TO:|SMASH\s+CUT\s+TO:|DISSOLVE\s+TO:|MATCH\s+CUT\s+TO:)\s*$/i;
const METADATA_KEY_REGEX = /^(?:Title|Credit|Author|Authors|Source|Draft date|Contact|Copyright|Notes)\s*:/i;

const CHARACTER_CUE_TO_SPEAKER: Record<string, { speakerId: string; characterKey?: string }> = {
  FREDDIE: { speakerId: 'freddie', characterKey: 'freddie_barrio' },
  'ALFREDO FLORES': { speakerId: 'freddie', characterKey: 'freddie_barrio' },
  'FREDDIE FLORES': { speakerId: 'freddie', characterKey: 'freddie_barrio' },
  ALFREDO: { speakerId: 'freddie', characterKey: 'freddie_barrio' },
  CALLEN: { speakerId: 'callen', characterKey: 'callen' },
  'JOHN CALLEN': { speakerId: 'callen', characterKey: 'callen' },
  'JOHN J. CALLEN': { speakerId: 'callen', characterKey: 'callen' },
  'JACK CALLEN': { speakerId: 'callen', characterKey: 'callen' },
  IRENE: { speakerId: 'irene', characterKey: 'irene' },
  'IRENE FLORES': { speakerId: 'irene', characterKey: 'irene' },
  LORENE: { speakerId: 'lorene', characterKey: 'lorene' },
  'LORENE FLORES': { speakerId: 'lorene', characterKey: 'lorene' },
  ESPERANZA: { speakerId: 'esperanza', characterKey: 'esperanza' },
  'ESPERANZA FLORES': { speakerId: 'esperanza', characterKey: 'esperanza' },
  JOSE: { speakerId: 'jose', characterKey: 'jose' },
  'JOSE FLORES': { speakerId: 'jose', characterKey: 'jose' },
  WILFREDO: { speakerId: 'wilfredo', characterKey: 'wilfredo' },
  'WILFREDO FLORES': { speakerId: 'wilfredo', characterKey: 'wilfredo' },
  TILDA: { speakerId: 'tilda', characterKey: 'tilda' },
  'AUNT MATILDA': { speakerId: 'tilda', characterKey: 'tilda' },
  'AUNT TILDA': { speakerId: 'tilda', characterKey: 'tilda' },
  MATILDA: { speakerId: 'tilda', characterKey: 'tilda' },
  'MATILDA FLORES': { speakerId: 'tilda', characterKey: 'tilda' },
  CONSUELO: { speakerId: 'consuelo', characterKey: 'consuelo' },
  'MRS. FERNANDEZ': { speakerId: 'consuelo', characterKey: 'consuelo' },
  GEORGE: { speakerId: 'george', characterKey: 'george' },
  'GEORGE FLEISCHER': { speakerId: 'george', characterKey: 'george' },
  GROBER: { speakerId: 'grober', characterKey: 'grober' },
  'ANDY GROBER': { speakerId: 'grober', characterKey: 'grober' },
  LENNY: { speakerId: 'lenny', characterKey: 'lenny_valverde' },
  'LEONARD ROSENFELD': { speakerId: 'lenny', characterKey: 'lenny_valverde' },
  'LENNY ROSENFELD': { speakerId: 'lenny', characterKey: 'lenny_valverde' },
  NATALIE: { speakerId: 'natalie', characterKey: 'natalie' },
  'NATALIE SIMPSON': { speakerId: 'natalie', characterKey: 'natalie' },
  RODDIE: { speakerId: 'roddie', characterKey: 'roddie' },
  'RODERIGO ALONDRA': { speakerId: 'roddie', characterKey: 'roddie' },
  'RODDIE ALONDRA': { speakerId: 'roddie', characterKey: 'roddie' },
  'GENERALISSIMO ALONDRA': { speakerId: 'generalissimo_alondra', characterKey: 'generalissimo_alondra' },
  DONG: { speakerId: 'dong', characterKey: 'dong' },
  LESTER: { speakerId: 'lester', characterKey: 'lester' },
  'LESTER WORTHINGTON': { speakerId: 'lester', characterKey: 'lester' },
  SCHULER: { speakerId: 'schuler', characterKey: 'schuler' },
  'ALLEN SCHULER': { speakerId: 'schuler', characterKey: 'schuler' },
  SCHWARTZBERG: { speakerId: 'schwartzberg', characterKey: 'schwartzberg' },
  LANDESMAN: { speakerId: 'landesman', characterKey: 'landesman' },
  'MR. LANDESMAN': { speakerId: 'landesman', characterKey: 'landesman' },
  HARRY: { speakerId: 'harry', characterKey: 'harry' },
  'HARRY ROSENFELD': { speakerId: 'harry', characterKey: 'harry' },
  ARTHUR: { speakerId: 'arthur', characterKey: 'arthur' },
  ELEANOR: { speakerId: 'eleanor', characterKey: 'eleanor' },
};

function resolveSpeakerCue(
  rawCueLine: string,
  preferredCharacterKeys: string[] = [],
): {
  speakerId: string;
  speechMode: SpeechMode;
  deliveryType: 'onscreen' | 'offscreen_os' | 'voiceover_vo';
  characterKey: string | null;
} {
  const withoutAt = rawCueLine.trim().replace(/^@/, '').trim();
  const isOffscreenOs = /\(\s*(?:O\.?S\.?|OFF|O\.?C\.?)\s*\)/i.test(withoutAt);
  const isVoiceoverVo = !isOffscreenOs && /\(\s*V\.?O\.?\s*\)/i.test(withoutAt);
  const deliveryType: 'onscreen' | 'offscreen_os' | 'voiceover_vo' = isOffscreenOs
    ? 'offscreen_os'
    : isVoiceoverVo
      ? 'voiceover_vo'
      : 'onscreen';
  const speechMode = isVoiceoverVo ? SpeechMode.OFFSCREEN_VOICEOVER : SpeechMode.ONSCREEN_LIP_SYNC;
  const baseName = withoutAt.replace(/\([^)]*\)/g, '').replace(/\^$/, '').trim().toUpperCase();

  const known = CHARACTER_CUE_TO_SPEAKER[baseName];
  if (known) {
    let resolvedCharKey = known.characterKey ?? null;
    if (known.speakerId === 'freddie') {
      const sceneFreddieKey = preferredCharacterKeys.find((k) => k.startsWith('freddie_'));
      if (sceneFreddieKey) resolvedCharKey = sceneFreddieKey;
    } else if (known.speakerId === 'lenny') {
      const sceneLennyKey = preferredCharacterKeys.find((k) => k.startsWith('lenny_'));
      if (sceneLennyKey) resolvedCharKey = sceneLennyKey;
    }
    return {
      speakerId: known.speakerId,
      speechMode,
      deliveryType,
      characterKey: resolvedCharKey,
    };
  }

  for (const [key, spec] of Object.entries(CHARACTER_REFERENCE_BIBLE)) {
    const matchesAlias = (spec.nameAliases ?? [spec.characterName]).some(
      (alias) => alias.trim().toUpperCase() === baseName,
    );
    if (matchesAlias) {
      return {
        speakerId: spec.voiceProfileId || key,
        speechMode,
        deliveryType,
        characterKey: key,
      };
    }
  }

  const normalized = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const fallbackId = VOICE_PROFILES[normalized] ? normalized : normalized || 'freddie';

  return {
    speakerId: fallbackId,
    speechMode,
    deliveryType,
    characterKey: CHARACTER_REFERENCE_BIBLE[fallbackId] ? fallbackId : null,
  };
}

function isCharacterCueLine(trimmed: string): boolean {
  if (!trimmed || trimmed.length > 64) return false;
  if (SLUGLINE_REGEX.test(trimmed) || TRANSITION_LINE_REGEX.test(trimmed)) return false;
  if (trimmed.startsWith('.') || trimmed.startsWith('!') || trimmed.startsWith('>')) return false;
  if (trimmed.startsWith('@')) return true;
  const withoutParens = trimmed.replace(/\([^)]*\)/g, '').replace(/\^$/, '').trim();
  if (!withoutParens) return false;
  const hasCasedLetters =
    withoutParens.toLocaleLowerCase() !== withoutParens.toLocaleUpperCase();
  if (!hasCasedLetters) return false;
  if (withoutParens !== withoutParens.toLocaleUpperCase()) return false;
  if (/[!?]$/.test(withoutParens)) return false;
  return true;
}

/**
 * Parses a standard `.fountain` screenplay scene excerpt into ordered `ScriptBeatSpec[]`
 * beats preserving every action paragraph, parenthetical direction, on-screen spoken turn,
 * and `(V.O.)` / `(O.S.)` voiceover cue.
 */
export function parseFountainSceneToScriptBeats(
  fountainText: string,
  options: {
    sceneNumber?: number;
    preferredCharacterKeys?: string[];
  } = {},
): ParsedFountainSceneResult {
  const prefix = `S${String(options.sceneNumber ?? 1).padStart(3, '0')}`;
  const preferredKeys = options.preferredCharacterKeys ?? [];
  const normalizedInput = (
    isLikelyFdxXml(fountainText) ? fdxXmlToFountainText(fountainText) : fountainText
  )
    .replace(/\r\n/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\[\[[\s\S]*?\]\]/g, '');
  const rawLines = normalizedInput.split('\n');

  let slugline: string | null = null;
  const beats: ScriptBeatSpec[] = [];
  const speakerSet = new Set<string>();
  const charKeySet = new Set<string>(preferredKeys);

  let idx = 0;
  // Skip optional Fountain title-page key:value headers before first blank line
  if (rawLines.length > 0 && METADATA_KEY_REGEX.test(rawLines[0].trim())) {
    while (idx < rawLines.length && rawLines[idx].trim() !== '') {
      idx += 1;
    }
  }

  let pendingActionLines: string[] = [];
  const flushPendingAction = () => {
    const joined = pendingActionLines.join(' ').replace(/\s+/g, ' ').trim();
    pendingActionLines = [];
    if (!joined) return;
    const beatNum = String(beats.length + 1).padStart(2, '0');
    beats.push({
      beatId: `${prefix}-B${beatNum}`,
      speakerId: null,
      speechMode: SpeechMode.NONE,
      line: null,
      action: joined,
    });
  };

  while (idx < rawLines.length) {
    const raw = rawLines[idx];
    const trimmed = raw.trim();

    if (!trimmed) {
      flushPendingAction();
      idx += 1;
      continue;
    }

    // Ignore Boneyard single-line comments or section/synopsis markers
    if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('=')) {
      idx += 1;
      continue;
    }

    // Scene heading (INT./EXT. or forced leading dot `.INT.`, stripping optional #SceneNumber# tag)
    if (
      SLUGLINE_REGEX.test(trimmed) ||
      (trimmed.startsWith('.') && trimmed.length > 2 && !trimmed.startsWith('..'))
    ) {
      flushPendingAction();
      const rawSlug = trimmed.startsWith('.') ? trimmed.slice(1).trim() : trimmed;
      const cleanedSlug = rawSlug.replace(/\s*#[A-Za-z0-9.-]+#\s*$/, '').trim();
      if (!slugline) {
        slugline = cleanedSlug;
      }
      idx += 1;
      continue;
    }

    if (TRANSITION_LINE_REGEX.test(trimmed) || trimmed.startsWith('>')) {
      flushPendingAction();
      idx += 1;
      continue;
    }

    // Check if this line starts a CHARACTER dialogue block (must be followed by non-empty line)
    const nextTrimmed = idx + 1 < rawLines.length ? rawLines[idx + 1].trim() : '';
    if (isCharacterCueLine(trimmed) && nextTrimmed.length > 0) {
      const priorAction = pendingActionLines.join(' ').replace(/\s+/g, ' ').trim();
      pendingActionLines = [];
      if (priorAction) {
        const beatNum = String(beats.length + 1).padStart(2, '0');
        beats.push({
          beatId: `${prefix}-B${beatNum}`,
          speakerId: null,
          speechMode: SpeechMode.NONE,
          line: null,
          action: priorAction,
        });
      }

      const resolved = resolveSpeakerCue(trimmed, preferredKeys);
      speakerSet.add(resolved.speakerId);
      if (resolved.characterKey) {
        charKeySet.add(resolved.characterKey);
      }

      idx += 1;
      const parentheticals: string[] = [];
      const spokenLines: string[] = [];
      while (idx < rawLines.length && rawLines[idx].trim() !== '') {
        const dLine = rawLines[idx].trim();
        if (dLine.startsWith('(') && dLine.endsWith(')')) {
          parentheticals.push(dLine.slice(1, -1).trim());
        } else {
          spokenLines.push(dLine);
        }
        idx += 1;
      }

      const joinedLine = spokenLines.join(' ').replace(/\s+/g, ' ').trim();
      if (joinedLine) {
        const beatNum = String(beats.length + 1).padStart(2, '0');
        const actionDesc =
          parentheticals.length > 0
            ? `${resolved.speakerId.charAt(0).toUpperCase()}${resolved.speakerId.slice(1)} (${parentheticals.join('; ')}) delivers dialogue in locked framing.`
            : `${resolved.speakerId.charAt(0).toUpperCase()}${resolved.speakerId.slice(1)} delivers line in steady locked-camera performance framing.`;
        beats.push({
          beatId: `${prefix}-B${beatNum}`,
          speakerId: resolved.speakerId,
          speechMode: resolved.speechMode,
          deliveryType: resolved.deliveryType,
          parenthetical: parentheticals.length > 0 ? parentheticals.join('; ') : null,
          line: joinedLine,
          action: actionDesc,
        });
      }
      continue;
    }

    // Action line (strip optional leading `!` forced action token)
    pendingActionLines.push(trimmed.startsWith('!') ? trimmed.slice(1).trim() : trimmed);
    idx += 1;
  }

  flushPendingAction();

  return {
    slugline,
    scriptBeats: beats,
    distinctSpeakerIds: Array.from(speakerSet),
    matchedCharacterKeys: Array.from(charKeySet),
  };
}

export const SAMPLE_FOUNTAIN_SCENE_030 = `INT. JOHN J. CALLEN'S LAW OFFICE - DAY

Callen taps two thick manila probate folders on his mahogany blotter while Freddie sits across the desk in his faded white T-shirt.

CALLEN
(clearing his throat)
I was saying that the court has appointed me your legal guardian, with your Aunt Matilda's written consent. Since your parents were native-born Americans --

FREDDIE
(dry snort)
That's a laugh. All their lives they got called Mexicans. Had to die in a plane crash to get promoted to native-born Americans, huh?

FREDDIE (V.O.)
Quarter of a million cash right off the top from Mom's quarters in those airport machines, plus fifteen million Callen was suing West Coastal for.

CALLEN
(slapping palm flat onto desk)
Dammit, boy! Mooning around that house won't bring your family back! You could easily be my own grandson!

FREDDIE
(eyes narrowing, sitting up one inch)
Where does your grandson go to school? Top twenty in my class. B-pluses and A's. I want Stanford.

CALLEN
(pacing the worn Oriental rug)
You attend a high school in a working-class district where half the faculty passes bodies through to June to keep peace.

FREDDIE
(lifting his chin in Wilfredo's stubborn tilt)
You say my schooling won't get me through Stanford's front door. How do I get ready anyway?

CALLEN
(lifting desk receiver with a deliberate wink)
Mrs. Cooper, get me Allen Schuler out at Valverde Academy. Now, there's the question of disposing of your parents' house.

FREDDIE
(leaning forward fiercely)
No way. Nobody's selling my house. Then Mrs. Fernandez moves in! What good's being rich if I gotta auction off my sisters' beds?
`;
