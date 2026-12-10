// SPDX-License-Identifier: Apache-2.0
import rawBible from '../../public/movie_bible_135.json';
import type { DialogueDeliveryType, PromptBubble } from '../types/promptBubbles';
import type { SpeechMode } from './pipelineRules';

export interface CharacterReferenceSpec {
  key: string;
  lookRefId: string;
  characterName: string;
  ageEra: string;
  wardrobeSummary: string;
  voiceProfileId: string;
  referenceSheetPdf: string | null;
  visualDescriptor?: string;
  nameAliases?: string[];
}

export interface ExtraCharacterAliasSpec {
  aliases: string[];
  visualDescriptor: string;
}

export interface MasterLocationSpec {
  key: string;
  canonicalRoomRef: string;
  name: string;
  region: string;
  isInterior: boolean;
  architectureAndLighting: string;
  foregroundAnchor: string;
  backgroundAnchor: string;
  environmentalClock: string;
  canonicalProps: string[];
}

export type ScenePacingMode =
  | 'STANDARD_DIALOGUE'
  | 'CONTEMPLATIVE_HOLD'
  | 'CRISIS_MONTAGE'
  | 'SPREE_MONTAGE';

export type CutawayTier = 'CORE' | 'OPTIONAL_MOTIF';

export type EditorialLens = 'JUNO' | 'GRAVE_OF_THE_FIREFLIES';

export interface ScriptBeatSpec {
  beatId: string;
  speakerId: string | null;
  speechMode: SpeechMode;
  line: string | null;
  action: string;
  cutawayTier?: CutawayTier;
  saySeeTrigger?: string | null;
  bridgePurpose?: string | null;
  referenceHighlightRef?: string | null;
  threeStageArc?: string | null;
  deliveryType?: Exclude<DialogueDeliveryType, 'silent'>;
  parenthetical?: string | null;
}

export interface ScreenplaySceneSpec {
  sceneNumber: number;
  act: string;
  pages: string;
  era: string;
  slugline: string;
  title: string;
  locationKey: string;
  characterKeys: string[];
  establishingBeat: string;
  stagingActionBeat: string;
  dialogueSpeakerId: string;
  dialogueMode: SpeechMode;
  dialogueLine: string | null;
  insertPropDetail: string;
  closingCoda: string | null;
  scriptHazardNote: string;
  scenePacingMode?: ScenePacingMode;
  scriptBeats?: ScriptBeatSpec[];
  bubbles?: PromptBubble[];
}

export interface ApprovedSceneLockSpec {
  status: 'LOCKED_APPROVED' | 'IN_PROGRESS';
  locationKey: string;
  canonicalRoomRef: string;
  approvedCharacterRefs: string[];
  approvedPropRefs: string[];
}

export interface EngineeringProtocolSpec {
  strict4k15s24fpsOnly: boolean;
  currentSceneNumber: number;
  approvedScenes: Record<string, ApprovedSceneLockSpec>;
}

interface RawMovieBibleJson {
  version: string;
  engineeringProtocol?: EngineeringProtocolSpec;
  characters: Record<string, CharacterReferenceSpec>;
  extraCharacterAliases?: ExtraCharacterAliasSpec[];
  locations: Record<string, MasterLocationSpec>;
  scenes: ScreenplaySceneSpec[];
}

const MOVIE_BIBLE_JSON = rawBible as unknown as RawMovieBibleJson;

export const MOVIE_BIBLE_VERSION: string = MOVIE_BIBLE_JSON.version;

export const MOVIE_BIBLE_ENGINEERING_PROTOCOL: EngineeringProtocolSpec =
  MOVIE_BIBLE_JSON.engineeringProtocol ?? {
    strict4k15s24fpsOnly: true,
    currentSceneNumber: 3,
    approvedScenes: {},
  };

export const CHARACTER_REFERENCE_BIBLE: Record<string, CharacterReferenceSpec> =
  MOVIE_BIBLE_JSON.characters;

export const EXTRA_CHARACTER_ALIASES: ExtraCharacterAliasSpec[] =
  MOVIE_BIBLE_JSON.extraCharacterAliases ?? [];

export const MASTER_LOCATION_BIBLE: Record<string, MasterLocationSpec> =
  MOVIE_BIBLE_JSON.locations;

export const SCREENPLAY_135_SCENES: ScreenplaySceneSpec[] =
  MOVIE_BIBLE_JSON.scenes;

const LEGACY_LOOK_REF_TO_KEY: Record<string, string> = {
  'look-alfredo-freddie-flores-01': 'freddie_barrio',
  'fh-freddie-full-arms-01': 'freddie_barrio',
  'char-freddie-1981-summer': 'freddie_barrio',
  'look-irene-flores-01': 'irene',
  'char-irene-1981-travel': 'irene',
  'look-lorene-flores-01': 'lorene',
  'char-lorene-1981': 'lorene',
  'look-esperanza-flores-01': 'esperanza',
  'char-esperanza-1981': 'esperanza',
};

const LOOK_REF_INDEX: Record<string, CharacterReferenceSpec> = (() => {
  const index: Record<string, CharacterReferenceSpec> = {};
  for (const [key, spec] of Object.entries(CHARACTER_REFERENCE_BIBLE)) {
    index[key] = spec;
    index[spec.lookRefId] = spec;
  }
  for (const [legacyId, targetKey] of Object.entries(LEGACY_LOOK_REF_TO_KEY)) {
    if (CHARACTER_REFERENCE_BIBLE[targetKey]) {
      index[legacyId] = CHARACTER_REFERENCE_BIBLE[targetKey];
    }
  }
  return index;
})();

export function resolveCharacterLookSpecs(
  characterLookRefs: string[] = [],
): CharacterReferenceSpec[] {
  const seenKeys = new Set<string>();
  const resolved: CharacterReferenceSpec[] = [];
  for (const rawRef of characterLookRefs) {
    const clean = rawRef?.trim();
    if (!clean) continue;
    const spec = LOOK_REF_INDEX[clean];
    if (spec && !seenKeys.has(spec.key)) {
      seenKeys.add(spec.key);
      resolved.push(spec);
    }
  }
  return resolved;
}

const SHORT_CAST_LABEL_BY_PREFIX: [string, string][] = [
  ['freddie', 'Freddie'],
  ['irene', 'Irene'],
  ['lorene', 'Lorene'],
  ['esperanza', 'Esperanza'],
  ['jose', 'Jose'],
  ['callen', 'Callen'],
  ['wilfredo', 'Wilfredo'],
  ['tilda', 'Tilda'],
  ['consuelo', 'Consuelo'],
  ['lenny', 'Lenny'],
  ['natalie', 'Natalie'],
  ['roddie', 'Roddie'],
  ['schuler', 'Schuler'],
  ['schwartzberg', 'Schwartzberg'],
  ['landesman', 'Landesman'],
  ['grober', 'Grober'],
  ['george', 'George'],
  ['harry', 'Harry'],
  ['arthur', 'Arthur'],
  ['eleanor', 'Eleanor'],
  ['ray_artie', 'Ray & Artie'],
];

export function getShortCastLabel(spec: CharacterReferenceSpec): string {
  for (const [prefix, label] of SHORT_CAST_LABEL_BY_PREFIX) {
    if (spec.key === prefix || spec.key.startsWith(`${prefix}_`)) {
      return label;
    }
  }
  const nicknameMatch = /['"]([A-Za-zÀ-ÿ]+)['"]/.exec(spec.characterName);
  if (nicknameMatch) {
    return nicknameMatch[1];
  }
  const parts = spec.characterName.trim().split(/\s+/);
  return parts[parts.length - 1] || spec.key;
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFallbackVisualDescriptor(spec: CharacterReferenceSpec): string {
  if (spec.visualDescriptor?.trim()) {
    return spec.visualDescriptor.trim().replace(/\.+$/, '');
  }
  return `${spec.ageEra} character wearing ${spec.wardrobeSummary}`.replace(/\.+$/, '');
}

/**
 * Resolves `cut.characterLookRefs` against `CHARACTER_REFERENCE_BIBLE` and emits
 * a single concise `Cast visuals: Name = [descriptor]; ...` clause once per cut
 * so 35-word wardrobe blocks are never repeated inline across action/depth/timing
 * fields and location names like "Callen's Probate Law Office" remain intact.
 */
export function formatCastVisualsLine(characterLookRefs: string[] = []): string {
  const specs = resolveCharacterLookSpecs(characterLookRefs);
  if (specs.length === 0) {
    return '';
  }
  const seenLabels = new Set<string>();
  const clauses: string[] = [];
  for (const spec of specs) {
    const label = getShortCastLabel(spec);
    if (seenLabels.has(label)) continue;
    seenLabels.add(label);
    clauses.push(`${label} = ${buildFallbackVisualDescriptor(spec)}`);
  }
  return clauses.length > 0 ? `Cast visuals: ${clauses.join('; ')}.` : '';
}

/**
 * Replaces bare character proper names (e.g., "Freddie", "Irene", "Lorene",
 * "Esperanza", "Jose", "Callen", "Roddie", "Lenny", "Natalie") in visual prompt
 * fields with anonymous, full era-accurate visual descriptors (age, ethnicity,
 * hair, exact wardrobe) resolved first from `characterLookRefs` and then from
 * the full `CHARACTER_REFERENCE_BIBLE`.
 *
 * Uses a single-pass longest-alias-first alternation regex so replacements never
 * re-trigger on already-expanded descriptor text.
 */
export function expandBareCharacterNames(
  text: string,
  characterLookRefs: string[] = [],
): string {
  if (!text || !text.trim()) {
    return text;
  }

  const aliasToDescriptor = new Map<string, { alias: string; descriptor: string }>();
  const registerAlias = (alias: string, descriptor: string) => {
    const trimmed = alias.trim();
    if (!trimmed || !descriptor.trim()) return;
    const normKey = trimmed.toLowerCase();
    if (!aliasToDescriptor.has(normKey)) {
      aliasToDescriptor.set(normKey, { alias: trimmed, descriptor: descriptor.trim() });
    }
  };

  // 1. Active cut characterLookRefs win priority for multi-era characters (Freddie, Lenny)
  const activeSpecs = resolveCharacterLookSpecs(characterLookRefs);
  for (const spec of activeSpecs) {
    const desc = buildFallbackVisualDescriptor(spec);
    for (const alias of spec.nameAliases ?? [spec.characterName]) {
      registerAlias(alias, desc);
    }
    if (spec.key.startsWith('freddie_')) {
      registerAlias('Mr. Flores', desc);
      registerAlias('Mister Flores', desc);
    }
  }

  // 2. Specific secondary aliases (e.g. "Ms. Lester" before bare "Lester", "Arthur", "Eleanor", "Ray", "Artie")
  for (const extra of EXTRA_CHARACTER_ALIASES) {
    for (const alias of extra.aliases) {
      registerAlias(alias, extra.visualDescriptor);
    }
  }

  // 3. Remaining bible characters as fallback so off-ref mentions never leak bare proper names
  for (const spec of Object.values(CHARACTER_REFERENCE_BIBLE)) {
    const desc = buildFallbackVisualDescriptor(spec);
    for (const alias of spec.nameAliases ?? [spec.characterName]) {
      registerAlias(alias, desc);
    }
  }
  registerAlias(
    'Mr. Flores',
    buildFallbackVisualDescriptor(CHARACTER_REFERENCE_BIBLE.freddie_barrio),
  );
  registerAlias(
    'Mister Flores',
    buildFallbackVisualDescriptor(CHARACTER_REFERENCE_BIBLE.freddie_barrio),
  );

  const sortedEntries = Array.from(aliasToDescriptor.values()).sort(
    (a, b) => b.alias.length - a.alias.length,
  );
  if (sortedEntries.length === 0) {
    return text;
  }

  const descriptorByLower = new Map<string, string>();
  const patterns: string[] = [];

  for (const entry of sortedEntries) {
    descriptorByLower.set(entry.alias.toLowerCase(), entry.descriptor);
    const escaped = escapeRegExp(entry.alias);
    const startsWord = /[A-Za-z0-9\u00C0-\u024F]/.test(entry.alias[0]);
    const endsWord = /[A-Za-z0-9\u00C0-\u024F]/.test(entry.alias[entry.alias.length - 1]);
    const prefix = startsWord ? '(?<![A-Za-z0-9\u00C0-\u024F])' : '';
    const suffix = endsWord ? '(?![A-Za-z0-9\u00C0-\u024F])' : '';
    patterns.push(`${prefix}${escaped}${suffix}`);
  }

  const combinedRegex = new RegExp(`(\\b[Tt]he\\s+)?(${patterns.join('|')})`, 'gi');

  return text.replace(combinedRegex, (fullMatch, leadingThe: string | undefined, matchedName: string) => {
    const descriptor = descriptorByLower.get(matchedName.toLowerCase());
    if (!descriptor) {
      return fullMatch;
    }
    const useCapitalThe =
      leadingThe ? leadingThe.trimStart().startsWith('T') : false;
    const article = leadingThe
      ? useCapitalThe
        ? 'The '
        : 'the '
      : 'the ';
    return `${article}${descriptor}`;
  });
}
