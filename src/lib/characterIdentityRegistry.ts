// SPDX-License-Identifier: Apache-2.0
/**
 * Explicit Character Gender / Age-Bracket Identity Registry & Anti-Ghost Population Helpers.
 *
 * Google Flow diffusion models struggle to infer biological sex and age bracket from
 * ambiguous first names (`Freddie`, `Lorene`, `Roddie`, `Lenny`, `Dong`, `Ray`, `Lester`,
 * `Irene`, `Esperanza`) and disembodied hand inserts (`"Fingers..."`, `"Thumb..."`, `"Right hand..."`).
 *
 * This module provides:
 * 1. Explicit `genderAgeTag` and `handAnatomyTag` mappings for all 32 canon Bible characters,
 *    15 extra character aliases, and deterministic fallbacks for custom `.fountain` characters.
 * 2. Exact visible-human population classification (`N === 0`, `N === 0 + pet`, `N === 1 solo`,
 *    `N === 1 hand insert`, `N >= 2`) so every shot carries an unambiguous `POPULATION LOCK`.
 * 3. Rule A/B/C/D Anti-Ghost text guards shared across `googleFlowCompiler.ts`,
 *    `dualPromptCompiler.ts`, `filmLanguageTriggers.ts`, `craftStageProductionEngine.ts`,
 *    `renderSafetyAuditor.ts`, and `oneSwoopAgentBus.ts`.
 */

export type CharacterSexBracket = 'male' | 'female' | 'pet' | 'mixed';

export interface CharacterGenderAgeProfile {
  /** Explicit biological sex + age-bracket descriptor, e.g. "17-year-old teenage male boy" */
  genderAgeTag: string;
  /** Explicit tactile hand/arm insert descriptor, e.g. "17-year-old teenage male boy's masculine hand with short natural fingernails" */
  handAnatomyTag: string;
  /** Quote-free variant safe for AUDIO lines (strictly zero apostrophes or quotation marks) */
  audioSafeGenderAgeTag: string;
  sexBracket: CharacterSexBracket;
  isPet: boolean;
  /** 1 for solo person, 2 for duo sheets (Ray & Artie, Simpson Parents), 0 for pets */
  personCount: number;
}

export interface VisibleHumanIdentity {
  handle: `@${string}` | null;
  displayName: string;
  characterKey?: string | null;
  profile: CharacterGenderAgeProfile;
}

export interface VisiblePetIdentity {
  handle: `@${string}`;
  displayName: string;
}

export interface ShotVisiblePopulationResult {
  visibleHumans: VisibleHumanIdentity[];
  visiblePets: VisiblePetIdentity[];
  /** Exact visible human headcount `N` in frame (0 for empty/prop/pet-only shots) */
  visibleHumanCount: number;
  /** True when the shot shows only hands/forearms of 1 person (no face/full body) */
  isHandOnlyInsert: boolean;
  /** True when the shot has 0 humans and >= 1 pet (e.g. Flores calico housecat) */
  isPetOnlyShot: boolean;
  /** Primary hand-insert owner when `isHandOnlyInsert` is true */
  handOwner: VisibleHumanIdentity | null;
  /** Human character turnaround handles attached to the shot (Rule D target) */
  attachedHumanTurnaroundHandles: `@${string}`[];
}

const TEEN_MALE_17_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: '17-year-old teenage male boy',
  handAnatomyTag: "17-year-old teenage male boy's masculine hand with short natural fingernails",
  audioSafeGenderAgeTag: '17-year-old teenage male boy',
  sexBracket: 'male',
  isPet: false,
  personCount: 1,
};

const CHILD_MALE_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: 'young male boy',
  handAnatomyTag: "young male boy's hand with short natural fingernails",
  audioSafeGenderAgeTag: 'young male boy',
  sexBracket: 'male',
  isPet: false,
  personCount: 1,
};

const BOY_12_MALE_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: '12-year-old young male boy',
  handAnatomyTag: "12-year-old young male boy's hand with short natural fingernails",
  audioSafeGenderAgeTag: '12-year-old young male boy',
  sexBracket: 'male',
  isPet: false,
  personCount: 1,
};

const GIRL_12_FEMALE_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: '12-year-old young female girl',
  handAnatomyTag: "12-year-old young female girl's small hands",
  audioSafeGenderAgeTag: '12-year-old young female girl',
  sexBracket: 'female',
  isPet: false,
  personCount: 1,
};

const TEEN_FEMALE_14_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: '14-year-old teenage female girl',
  handAnatomyTag: "14-year-old teenage female girl's hands",
  audioSafeGenderAgeTag: '14-year-old teenage female girl',
  sexBracket: 'female',
  isPet: false,
  personCount: 1,
};

const TEEN_FEMALE_17_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: '17-year-old teenage female girl',
  handAnatomyTag: "17-year-old teenage female girl's hands",
  audioSafeGenderAgeTag: '17-year-old teenage female girl',
  sexBracket: 'female',
  isPet: false,
  personCount: 1,
};

const ADULT_MALE_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: 'adult male man',
  handAnatomyTag: "adult male man's masculine hand with short natural fingernails",
  audioSafeGenderAgeTag: 'adult male man',
  sexBracket: 'male',
  isPet: false,
  personCount: 1,
};

const ADULT_FEMALE_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: 'adult female woman',
  handAnatomyTag: "adult female woman's hands",
  audioSafeGenderAgeTag: 'adult female woman',
  sexBracket: 'female',
  isPet: false,
  personCount: 1,
};

const TEEN_MALE_DUO_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: 'two 17-year-old teenage male boys',
  handAnatomyTag: "17-year-old teenage male boy's masculine hand with short natural fingernails",
  audioSafeGenderAgeTag: 'two 17-year-old teenage male boys',
  sexBracket: 'male',
  isPet: false,
  personCount: 2,
};

const ADULT_COUPLE_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: 'adult male man and adult female woman',
  handAnatomyTag: "adult male man's masculine hand with short natural fingernails",
  audioSafeGenderAgeTag: 'adult male man and adult female woman',
  sexBracket: 'mixed',
  isPet: false,
  personCount: 2,
};

const CALICO_CAT_PET_PROFILE: CharacterGenderAgeProfile = {
  genderAgeTag: 'calico housecat',
  handAnatomyTag: 'calico housecat paw',
  audioSafeGenderAgeTag: 'calico housecat',
  sexBracket: 'pet',
  isPet: true,
  personCount: 0,
};

/**
 * Exact registry of all 32 canonical Bible character keys in `movie_bible_135.json`.
 */
export const CHARACTER_IDENTITY_BY_KEY: Readonly<Record<string, CharacterGenderAgeProfile>> = {
  // Boys / Teen Males
  freddie_barrio: TEEN_MALE_17_PROFILE,
  freddie_suit: TEEN_MALE_17_PROFILE,
  freddie_qiana: TEEN_MALE_17_PROFILE,
  freddie_westside: TEEN_MALE_17_PROFILE,
  freddie_sierra: TEEN_MALE_17_PROFILE,
  freddie_nyc: TEEN_MALE_17_PROFILE,
  freddie_child: CHILD_MALE_PROFILE,
  lenny_scruffy: TEEN_MALE_17_PROFILE,
  lenny_boardroom: TEEN_MALE_17_PROFILE,
  lenny_teen: TEEN_MALE_17_PROFILE,
  roddie: TEEN_MALE_17_PROFILE,
  lester: TEEN_MALE_17_PROFILE,
  dong: TEEN_MALE_17_PROFILE,
  ray_artie: TEEN_MALE_DUO_PROFILE,

  // Girls / Young & Teen Females
  lorene: GIRL_12_FEMALE_PROFILE,
  esperanza: TEEN_FEMALE_14_PROFILE,
  natalie: TEEN_FEMALE_17_PROFILE,

  // Adult Men
  jose: ADULT_MALE_PROFILE,
  wilfredo: ADULT_MALE_PROFILE,
  harry: ADULT_MALE_PROFILE,
  callen: ADULT_MALE_PROFILE,
  landesman: ADULT_MALE_PROFILE,
  schwartzberg: ADULT_MALE_PROFILE,
  george: ADULT_MALE_PROFILE,
  grober: ADULT_MALE_PROFILE,
  castillo: ADULT_MALE_PROFILE,
  schuler: ADULT_MALE_PROFILE,

  // Adult Women
  irene: ADULT_FEMALE_PROFILE,
  tilda: ADULT_FEMALE_PROFILE,
  consuelo: ADULT_FEMALE_PROFILE,
  hargrove: ADULT_FEMALE_PROFILE,

  // Duo Couple
  simpson_parents: ADULT_COUPLE_PROFILE,

  // Pets (0 humans)
  flores_cat: CALICO_CAT_PET_PROFILE,
};

interface NamePatternRule {
  pattern: RegExp;
  profile: CharacterGenderAgeProfile;
  canonicalDisplayName?: string;
}

const NAME_OR_HANDLE_IDENTITY_RULES: readonly NamePatternRule[] = [
  // Pets first (so cat never resolves as human)
  {
    pattern: /\b(?:flores[_\s-]*cat|calico[_\s-]*(?:house)?cat|family[_\s-]*cat|tabby[_\s-]*cat)\b|^@?flores_cat/i,
    profile: CALICO_CAT_PET_PROFILE,
    canonicalDisplayName: 'Flores Family Calico Cat',
  },
  // Duo plates
  {
    pattern: /\b(?:ray[_\s&-]*artie|ray\s+prieto\s*(?:&|and)\s*artie)\b/i,
    profile: TEEN_MALE_DUO_PROFILE,
    canonicalDisplayName: 'Ray Prieto and Artie Lopez',
  },
  {
    pattern: /\b(?:simpson[_\s-]*parents|arthur\s+simpson\s*(?:&|and)\s*eleanor)\b/i,
    profile: ADULT_COUPLE_PROFILE,
    canonicalDisplayName: 'Arthur Simpson and Eleanor Chen-Simpson',
  },
  // Child Freddie / Billy
  {
    pattern: /\b(?:freddie[_\s-]*child|young\s+freddie|child\s+freddie|freddie\s*\(age\s*[0-9]+\))\b/i,
    profile: CHILD_MALE_PROFILE,
    canonicalDisplayName: 'Freddie Flores',
  },
  {
    pattern: /\bbilly(?:\s+ramos)?\b/i,
    profile: BOY_12_MALE_PROFILE,
    canonicalDisplayName: 'Billy Ramos',
  },
  // Teenage Male Boys (17-year-old)
  {
    pattern: /\bfreddie(?:\s+flores)?\b|^@?freddie_/i,
    profile: TEEN_MALE_17_PROFILE,
    canonicalDisplayName: 'Freddie Flores',
  },
  {
    pattern: /\blenny(?:\s+rosenfeld)?\b|^@?lenny_/i,
    profile: TEEN_MALE_17_PROFILE,
    canonicalDisplayName: 'Lenny Rosenfeld',
  },
  {
    pattern: /\b(?:roddie|roderigo)\b|^@?roddie/i,
    profile: TEEN_MALE_17_PROFILE,
    canonicalDisplayName: 'Roddie',
  },
  // Ms. Lester MUST match before Lester!
  {
    pattern: /\b(?:ms\.?|mrs\.?)\s*lester\b|^@?ms_lester/i,
    profile: ADULT_FEMALE_PROFILE,
    canonicalDisplayName: 'Ms. Lester',
  },
  {
    pattern: /\blester(?:\s+worthington)?\b|^@?lester/i,
    profile: TEEN_MALE_17_PROFILE,
    canonicalDisplayName: 'Lester Worthington',
  },
  {
    pattern: /\bdong\b|^@?dong/i,
    profile: TEEN_MALE_17_PROFILE,
    canonicalDisplayName: 'Dong',
  },
  {
    pattern: /\bray(?:\s+prieto)?\b|^@?ray_/i,
    profile: TEEN_MALE_17_PROFILE,
    canonicalDisplayName: 'Ray Prieto',
  },
  {
    pattern: /\bartie(?:\s+lopez)?\b|^@?artie_/i,
    profile: TEEN_MALE_17_PROFILE,
    canonicalDisplayName: 'Artie Lopez',
  },
  // Girls / Young & Teen Females
  {
    pattern: /\blorene(?:\s+flores)?\b|^@?lorene/i,
    profile: GIRL_12_FEMALE_PROFILE,
    canonicalDisplayName: 'Lorene Flores',
  },
  {
    pattern: /\besperanza(?:\s+flores)?\b|^@?esperanza/i,
    profile: TEEN_FEMALE_14_PROFILE,
    canonicalDisplayName: 'Esperanza Flores',
  },
  {
    pattern: /\bnatalie(?:\s+simpson)?\b|^@?natalie/i,
    profile: TEEN_FEMALE_17_PROFILE,
    canonicalDisplayName: 'Natalie Simpson',
  },
  // Adult Women
  {
    pattern: /\b(?:irene(?:\s+flores)?|mama)\b|^@?irene/i,
    profile: ADULT_FEMALE_PROFILE,
    canonicalDisplayName: 'Irene Flores',
  },
  {
    pattern: /\b(?:matilda|tilda)\b|^@?(?:matilda|tilda)/i,
    profile: ADULT_FEMALE_PROFILE,
    canonicalDisplayName: 'Matilda Flores',
  },
  {
    pattern: /\bconsuelo\b|^@?consuelo/i,
    profile: ADULT_FEMALE_PROFILE,
    canonicalDisplayName: 'Consuelo',
  },
  {
    pattern: /\beleanor(?:\s+chen[-\s]?simpson)?\b|^@?eleanor/i,
    profile: ADULT_FEMALE_PROFILE,
    canonicalDisplayName: 'Eleanor Chen-Simpson',
  },
  {
    pattern: /\b(?:mrs\.?\s*)?hargrove\b|^@?(?:mrs_)?hargrove/i,
    profile: ADULT_FEMALE_PROFILE,
    canonicalDisplayName: 'Mrs. Hargrove',
  },
  {
    pattern: /\b(?:rachel(?:\s+rosenfeld)?|nannette(?:\s+wilson)?|mrs\.?\s*vance|mrs\.?\s*cooper|lupe|gloria(?:\s+flores)?)\b/i,
    profile: ADULT_FEMALE_PROFILE,
  },
  // Adult Men
  {
    pattern: /\b(?:jose(?:\s+flores)?|papa)\b|^@?jose/i,
    profile: ADULT_MALE_PROFILE,
    canonicalDisplayName: 'Jose Flores',
  },
  {
    pattern: /\bwilfredo\b|^@?wilfredo/i,
    profile: ADULT_MALE_PROFILE,
    canonicalDisplayName: 'Wilfredo Flores',
  },
  {
    pattern: /\bharry(?:\s+rosenfeld)?\b|^@?harry/i,
    profile: ADULT_MALE_PROFILE,
    canonicalDisplayName: 'Harry Rosenfeld',
  },
  {
    pattern: /\b(?:john\s+)?callen\b|^@?(?:john_)?callen/i,
    profile: ADULT_MALE_PROFILE,
    canonicalDisplayName: 'John Callen',
  },
  {
    pattern: /\b(?:mr\.?\s*)?landesman\b|^@?(?:mr_)?landesman/i,
    profile: ADULT_MALE_PROFILE,
    canonicalDisplayName: 'Mr. Landesman',
  },
  {
    pattern: /\b(?:mr\.?\s*)?schwartzberg\b|^@?(?:mr_)?schwartzberg/i,
    profile: ADULT_MALE_PROFILE,
    canonicalDisplayName: 'Mr. Schwartzberg',
  },
  {
    pattern: /\b(?:george(?:\s+lopez)?|(?:mr\.?\s*)?grober|(?:president\s+)?castillo|(?:mr\.?\s*)?schuler|arthur\s+simpson|milton\s+kaufman|mr\.?\s*hansen|dr\.?\s*hollis|mr\.?\s*cassidy|alex(?:\s+flores)?)\b/i,
    profile: ADULT_MALE_PROFILE,
  },
];

/**
 * Shared Anti-Ghost & Identity Validation Regexes (consumed by compilers, auditor, and auto-healer).
 */
export const EXPLICIT_GENDER_AGE_TOKEN_REGEX =
  /\b(?:male|female|boy|girl|man|woman|boys|girls|men|women)\b/i;

export const ZERO_PERSON_FORBIDDEN_LIP_MOUTH_REGEX =
  /\b(?:any\s+visible\s+character|visible\s+character|visible\s+mouths?|silent\s+lips\s+in\s+flow|closed\s+silent\s+lips|silent\s+closed\s+lips|closed[- ]lip\s+repose|closed[- ]mouth|lips?\s+(?:comfortably|completely|relaxed|stay|remain)\s+(?:and\s+)?closed|mouth\s+(?:remains?|keeps?|stays?)\s+(?:completely\s+)?closed|\blips\b|\bmouths?\b)\b/i;

export const POPULATION_LOCK_REGEX = /\bPOPULATION LOCK\s*:/i;

export const TURNAROUND_ANTI_CLONING_REGEX =
  /\bstrictly\s+for\s+single-character\s+identity\s+and\s+outfit\s+reference\b/i;

export const BARE_UNTAGGED_HAND_INSERT_REGEX =
  /(?:^|[.!?:\n]\s*)(?:fingers|fingertips|hands?|right\s+hand|left\s+hand|thumb|palm|wrist)\b/i;

/**
 * Checks whether a character key, handle, or label refers to a non-human pet (e.g., Flores calico cat).
 * Carefully avoids false positives on words like "location" or "education".
 */
export function isPetCharacter(input?: {
  characterKey?: string | null;
  handle?: string | null;
  label?: string | null;
} | string | null): boolean {
  if (!input) return false;
  const raw =
    typeof input === 'string'
      ? input
      : `${input.characterKey ?? ''} ${input.handle ?? ''} ${input.label ?? ''}`;
  return /(?:^|[\s_@-])(?:flores_cat|calico|housecat|tabby|pet|cat)(?:$|[\s_0-9a-z]*$|\b)/i.test(
    raw,
  ) && !/\b(?:location|certificate|advocate|educat|dedicat|indicat|communicat|vacation)\b/i.test(raw)
    ? /(?:flores_cat|calico|housecat|tabby|(?:^|[\s_@-])cat(?:$|[\s_0-9]))/i.test(raw)
    : false;
}

/**
 * Resolves the explicit biological sex + age-bracket profile for any character key, `@Handle`, or display name.
 */
export function resolveCharacterGenderAgeProfile(query: {
  characterKey?: string | null;
  handle?: string | null;
  label?: string | null;
  name?: string | null;
  ageEra?: string | null;
}): CharacterGenderAgeProfile {
  const specificSignal = [query.handle ?? '', query.name ?? '', query.label ?? '']
    .join(' ')
    .trim();

  if (isPetCharacter(`${query.characterKey ?? ''} ${specificSignal}`)) {
    return CALICO_CAT_PET_PROFILE;
  }

  // Disambiguate 1-Character Sheets that share a duo characterKey (e.g. simpson_parents -> @Arthur_Simpson_01 / @Eleanor_Simpson_01, ray_artie -> @Ray_Prieto_01 / @Artie_Lopez_01)
  if (specificSignal) {
    const hasArthur = /\barthur(?:[_\s-]+simpson)?\b/i.test(specificSignal);
    const hasEleanor = /\beleanor(?:[_\s-]+(?:chen[_\s-]*)?simpson)?\b/i.test(specificSignal);
    if (hasArthur && !hasEleanor) return ADULT_MALE_PROFILE;
    if (hasEleanor && !hasArthur) return ADULT_FEMALE_PROFILE;

    const hasRay = /\bray(?:[_\s-]+prieto)?\b/i.test(specificSignal);
    const hasArtie = /\bartie(?:[_\s-]+lopez)?\b/i.test(specificSignal);
    if (hasRay && !hasArtie) return TEEN_MALE_17_PROFILE;
    if (hasArtie && !hasRay) return TEEN_MALE_17_PROFILE;
  }

  const keyNorm = (query.characterKey ?? '').trim().toLowerCase();
  if (keyNorm && CHARACTER_IDENTITY_BY_KEY[keyNorm]) {
    return CHARACTER_IDENTITY_BY_KEY[keyNorm];
  }

  const combined = [
    query.characterKey ?? '',
    query.handle ?? '',
    query.name ?? '',
    query.label ?? '',
  ]
    .join(' ')
    .trim();

  for (const rule of NAME_OR_HANDLE_IDENTITY_RULES) {
    if (rule.pattern.test(combined)) {
      return rule.profile;
    }
  }

  // Deterministic inference for custom .fountain project characters
  const lower = `${combined} ${query.ageEra ?? ''}`.toLowerCase();
  const isFemaleHint =
    /\b(?:mrs\.?|ms\.?|miss|woman|female|girl|mother|mom|mama|sister|aunt|grandma|lady|wife|daughter|actress|she|her)\b/.test(
      lower,
    );
  const isYoungTeenHint = /\b(?:teen|teenage|1[3-8][- ]?year|high\s+school|student)\b/.test(lower);
  const isChildHint = /\b(?:child|kid|young|1[0-2][- ]?year|[5-9][- ]?year)\b/.test(lower);

  if (isFemaleHint) {
    if (isChildHint) return GIRL_12_FEMALE_PROFILE;
    if (isYoungTeenHint) return TEEN_FEMALE_17_PROFILE;
    return ADULT_FEMALE_PROFILE;
  }
  if (isChildHint) return CHILD_MALE_PROFILE;
  if (isYoungTeenHint) return TEEN_MALE_17_PROFILE;
  return ADULT_MALE_PROFILE;
}

/**
 * Strips parenthetical metadata and dash suffixes to get a clean character display name.
 */
export function cleanCharacterDisplayName(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .split('—')[0]
    .replace(/\([^)]*\)/g, '')
    .replace(/^Plate\s*#?\d+\s*·\s*/i, '')
    .replace(/^@+/, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Infers a named human character owning a disembodied hand insert when no human slot was bound
 * (e.g. `SC001_SH03` "Freddie's right fingertips...", `SC001_SH16` "Lorene's hands...").
 */
export function inferHandOwnerFromActionText(
  actionText: string,
  fallbackCharacter?: { handle?: `@${string}` | null; label?: string | null; characterKey?: string | null } | null,
): VisibleHumanIdentity | null {
  const text = actionText.trim();
  if (!text) return null;

  // Check explicit possessive or subject hand patterns first: "<Name>'s hand/fingers/thumb"
  const handOwnerPatterns: Array<{
    regex: RegExp;
    displayName: string;
    characterKey: string;
  }> = [
    { regex: /\blorene(?:'s|s)?\b/i, displayName: 'Lorene Flores', characterKey: 'lorene' },
    { regex: /\besperanza(?:'s|s)?\b/i, displayName: 'Esperanza Flores', characterKey: 'esperanza' },
    { regex: /\bnatalie(?:'s|s)?\b/i, displayName: 'Natalie Simpson', characterKey: 'natalie' },
    { regex: /\bfreddie(?:'s|s)?\b/i, displayName: 'Freddie Flores', characterKey: 'freddie_barrio' },
    { regex: /\b(?:irene|mama)(?:'s|s)?\b/i, displayName: 'Irene Flores', characterKey: 'irene' },
    { regex: /\b(?:jose|papa)(?:'s|s)?\b/i, displayName: 'Jose Flores', characterKey: 'jose' },
    { regex: /\blenny(?:'s|s)?\b/i, displayName: 'Lenny Rosenfeld', characterKey: 'lenny_scruffy' },
    { regex: /\broddie(?:'s|s)?\b/i, displayName: 'Roddie', characterKey: 'roddie' },
    { regex: /\blester(?:'s|s)?\b/i, displayName: 'Lester Worthington', characterKey: 'lester' },
    { regex: /\bdong(?:'s|s)?\b/i, displayName: 'Dong', characterKey: 'dong' },
    { regex: /\bray(?:'s|s)?\b/i, displayName: 'Ray Prieto', characterKey: 'ray_artie' },
    { regex: /\bcallen(?:'s|s)?\b/i, displayName: 'John Callen', characterKey: 'callen' },
    { regex: /\bharry(?:'s|s)?\b/i, displayName: 'Harry Rosenfeld', characterKey: 'harry' },
    { regex: /\bwilfredo(?:'s|s)?\b/i, displayName: 'Wilfredo Flores', characterKey: 'wilfredo' },
    { regex: /\b(?:matilda|tilda)(?:'s|s)?\b/i, displayName: 'Matilda Flores', characterKey: 'tilda' },
    { regex: /\bconsuelo(?:'s|s)?\b/i, displayName: 'Consuelo', characterKey: 'consuelo' },
    { regex: /\blandesman(?:'s|s)?\b/i, displayName: 'Mr. Landesman', characterKey: 'landesman' },
    { regex: /\bschwartzberg(?:'s|s)?\b/i, displayName: 'Mr. Schwartzberg', characterKey: 'schwartzberg' },
  ];

  // Must actually show human hand/fingers/arm/wrist/thumb entering or acting in frame
  const hasVisibleHandInAction =
    /\b(?:fingers?|fingertips?|hands?|right\s+hand|left\s+hand|thumb|palm|wrist|forearm|knuckles?)\b/i.test(
      text,
    ) &&
    !/\b(?:clock\s+hands?|sweep\s+hand|second\s+hand|hour\s+hand|minute\s+hand)\b/i.test(text);

  if (!hasVisibleHandInAction) {
    return null;
  }

  for (const candidate of handOwnerPatterns) {
    if (candidate.regex.test(text)) {
      const profile = resolveCharacterGenderAgeProfile({
        characterKey: candidate.characterKey,
        name: candidate.displayName,
      });
      return {
        handle: fallbackCharacter?.handle ?? null,
        displayName: candidate.displayName,
        characterKey: candidate.characterKey,
        profile:
          candidate.characterKey === 'ray_artie'
            ? TEEN_MALE_17_PROFILE
            : profile,
      };
    }
  }

  if (fallbackCharacter && !isPetCharacter(fallbackCharacter)) {
    const profile = resolveCharacterGenderAgeProfile(fallbackCharacter);
    return {
      handle: fallbackCharacter.handle ?? null,
      displayName: cleanCharacterDisplayName(fallbackCharacter.label ?? fallbackCharacter.handle) || 'Character',
      characterKey: fallbackCharacter.characterKey ?? null,
      profile: profile.personCount > 1 ? TEEN_MALE_17_PROFILE : profile,
    };
  }

  return null;
}

/**
 * Determines whether a shot is a tactile hand/forearm-only close-up insert (zero faces/full bodies).
 */
export function isHandOrBodyInsertShot(params: {
  title?: string;
  shotScaleLabel?: string;
  compositionLabel?: string;
  actionText?: string;
  isDrawingOrHandInsert?: boolean;
  hasSpokenOnscreen?: boolean;
}): boolean {
  if (params.hasSpokenOnscreen) return false;

  const scaleLower = (params.shotScaleLabel ?? '').toLowerCase();
  const compLower = (params.compositionLabel ?? '').toLowerCase();
  const actionLower = (params.actionText ?? '').toLowerCase();

  // Exclude clock hands ("bedside clock hands", "wall-clock sweep hand")
  const cleanedAction = actionLower.replace(
    /\b(?:clock\s+hands?|sweep\s+hand|second\s+hand|hour\s+hand|minute\s+hand)\b/g,
    'clock-dial',
  );
  const mentionsHumanHand =
    /\b(?:fingers?|fingertips?|hands?|thumb|palm|wrist|forearm|knuckles?)\b/.test(cleanedAction);

  if (!mentionsHumanHand) {
    return false;
  }

  const isInsertScaleOrComp =
    Boolean(params.isDrawingOrHandInsert) ||
    /\b(?:tactile\s+prop|hand\s+insert|insert|macro)\b/.test(compLower) ||
    /\b(?:extreme\s+close-up|macro|insert)\b/.test(scaleLower) ||
    (/\bclose-up\b/.test(scaleLower) && !/\bmedium\s+close-up\b/.test(scaleLower));

  if (!isInsertScaleOrComp) {
    return false;
  }

  // If the shot clearly stages a face/eyes/full-body expression (e.g. MCU squinting critically), it's NOT hand-only
  const mentionsFaceOrFullBody =
    /\b(?:eyes?\s+(?:dart|widen|narrow|gaze|look|fix)|squint(?:s|ing)|smil(?:es?|ing)|lip-sync|expression|stands?\s+up|walks?\s+(?:across|into|out|down)|turns?\s+(?:toward|back|around)|head\s+turns?|leans?\s+in\s+over)\b/.test(
      cleanedAction,
    );

  return !mentionsFaceOrFullBody;
}

/**
 * Checks whether a character mention in action text is explicitly off-screen (`(O.S.)`, `(V.O.)`, `off-screen`).
 */
export function stripOffscreenMentionClauses(actionText: string): string {
  return actionText
    .replace(
      /\b(?:hearing|reacts?\s+to|listens?\s+to|turns?\s+toward)\s+[^.;,]*\b(?:off-?screen|\(o\.s\.\)|\(v\.o\.\)|voiceover|voice-over|from\s+down\s+the\s+hall|from\s+the\s+other\s+room|calling\s+from\s+off-?screen)[^.;,]*/gi,
      '',
    )
    .replace(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s*\((?:O\.S\.|V\.O\.)\)/g, '')
    .trim();
}

/**
 * Computes the exact visible human & pet population of a shot for Rules A, B, C, and D.
 */
export function resolveShotVisiblePopulation(params: {
  title?: string;
  shotScaleLabel?: string;
  compositionLabel?: string;
  actionText: string;
  isDrawingOrHandInsert?: boolean;
  hasSpokenOnscreen?: boolean;
  boundSlots?: ReadonlyArray<{
    slotRole: string;
    handle: `@${string}`;
    label: string;
    humanDisplayBadge?: string;
  }>;
  characterHandle?: `@${string}` | null;
  characterLabel?: string | null;
  characterKey?: string | null;
  sceneHandles?: readonly `@${string}`[];
  ensembleCastLabels?: string[];
  fallbackHandOwner?: {
    handle?: `@${string}` | null;
    label?: string | null;
    characterKey?: string | null;
  } | null;
}): ShotVisiblePopulationResult {
  const visibleHumans: VisibleHumanIdentity[] = [];
  const visiblePets: VisiblePetIdentity[] = [];
  const attachedHumanTurnaroundHandles: `@${string}`[] = [];
  const seenHandles = new Set<string>();

  const charSlots = (params.boundSlots ?? []).filter(
    (s) =>
      s.slotRole === 'character_primary_master' ||
      s.slotRole === 'character_secondary_master',
  );

  if (charSlots.length > 0) {
    for (const slot of charSlots) {
      if (seenHandles.has(slot.handle)) continue;
      seenHandles.add(slot.handle);
      if (isPetCharacter({ handle: slot.handle, label: slot.label })) {
        visiblePets.push({
          handle: slot.handle,
          displayName: cleanCharacterDisplayName(slot.label) || 'Calico Housecat',
        });
      } else {
        const profile = resolveCharacterGenderAgeProfile({
          handle: slot.handle,
          label: slot.label,
          characterKey:
            slot.handle === params.characterHandle ? params.characterKey : undefined,
        });
        visibleHumans.push({
          handle: slot.handle,
          displayName: cleanCharacterDisplayName(slot.label) || cleanCharacterDisplayName(slot.handle),
          characterKey:
            slot.handle === params.characterHandle ? params.characterKey : undefined,
          profile,
        });
        attachedHumanTurnaroundHandles.push(slot.handle);
      }
    }
  } else if (params.characterHandle) {
    if (
      isPetCharacter({
        handle: params.characterHandle,
        label: params.characterLabel,
        characterKey: params.characterKey,
      })
    ) {
      visiblePets.push({
        handle: params.characterHandle,
        displayName: cleanCharacterDisplayName(params.characterLabel) || 'Calico Housecat',
      });
    } else {
      const profile = resolveCharacterGenderAgeProfile({
        characterKey: params.characterKey,
        handle: params.characterHandle,
        label: params.characterLabel,
      });
      visibleHumans.push({
        handle: params.characterHandle,
        displayName:
          cleanCharacterDisplayName(params.characterLabel) ||
          cleanCharacterDisplayName(params.characterHandle),
        characterKey: params.characterKey ?? null,
        profile,
      });
      attachedHumanTurnaroundHandles.push(params.characterHandle);
    }
  }

  // Also detect pet handles attached in sceneHandles or non-character boundSlots (e.g. @Flores_Cat_01)
  for (const h of params.sceneHandles ?? []) {
    if (seenHandles.has(h)) continue;
    if (isPetCharacter({ handle: h })) {
      seenHandles.add(h);
      visiblePets.push({
        handle: h,
        displayName: cleanCharacterDisplayName(h) || 'Calico Housecat',
      });
    }
  }
  for (const slot of params.boundSlots ?? []) {
    if (seenHandles.has(slot.handle)) continue;
    if (isPetCharacter({ handle: slot.handle, label: slot.label })) {
      seenHandles.add(slot.handle);
      visiblePets.push({
        handle: slot.handle,
        displayName: cleanCharacterDisplayName(slot.label) || 'Calico Housecat',
      });
    }
  }

  // Add overflow ensemble background cast labels if present on GROUP_TABLEAU
  if (visibleHumans.length > 0 && params.ensembleCastLabels && params.ensembleCastLabels.length > 0) {
    const existingNames = new Set(visibleHumans.map((h) => h.displayName.toLowerCase()));
    for (const rawName of params.ensembleCastLabels) {
      const cleanName = cleanCharacterDisplayName(rawName);
      if (!cleanName || existingNames.has(cleanName.toLowerCase()) || isPetCharacter(cleanName)) {
        continue;
      }
      existingNames.add(cleanName.toLowerCase());
      visibleHumans.push({
        handle: null,
        displayName: cleanName,
        profile: resolveCharacterGenderAgeProfile({ name: cleanName }),
      });
    }
  }

  const isHandInsertCandidate = isHandOrBodyInsertShot({
    title: params.title,
    shotScaleLabel: params.shotScaleLabel,
    compositionLabel: params.compositionLabel,
    actionText: params.actionText,
    isDrawingOrHandInsert: params.isDrawingOrHandInsert,
    hasSpokenOnscreen: params.hasSpokenOnscreen,
  });

  // If no human slot was bound, check whether a named human hand enters frame (e.g. SC001_SH03, SC001_SH16)
  let handOwner: VisibleHumanIdentity | null = null;
  if (visibleHumans.length === 0 && isHandInsertCandidate) {
    const inferred = inferHandOwnerFromActionText(params.actionText, params.fallbackHandOwner);
    if (inferred) {
      visibleHumans.push(inferred);
      handOwner = inferred;
    }
  } else if (visibleHumans.length === 1 && isHandInsertCandidate) {
    handOwner = visibleHumans[0];
  }

  const isHandOnlyInsert = Boolean(handOwner && visibleHumans.length === 1);
  const visibleHumanCount = visibleHumans.reduce(
    (sum, h) => sum + (h.profile.isPet ? 0 : Math.max(1, h.profile.personCount)),
    0,
  );
  const isPetOnlyShot = visibleHumanCount === 0 && visiblePets.length > 0;

  return {
    visibleHumans,
    visiblePets,
    visibleHumanCount,
    isHandOnlyInsert,
    isPetOnlyShot,
    handOwner,
    attachedHumanTurnaroundHandles,
  };
}

/**
 * Rewrites bare disembodied hand/finger/thumb/wrist inserts (e.g. `"Fingers press..."`,
 * `"Thumb squeezes..."`, `"Right hand executes..."`, `"Lorene's hands enter..."`) so they
 * ALWAYS carry the explicit `handAnatomyTag` (never leaving gender/age ambiguous).
 */
export function rewriteBareHandInsertMentions(
  text: string,
  handAnatomyTag: string,
  ownerName?: string | null,
): string {
  if (!text.trim() || !handAnatomyTag.trim()) return text;
  // Already contains explicit gender/age hand tag
  if (
    EXPLICIT_GENDER_AGE_TOKEN_REGEX.test(text) &&
    /\b(?:masculine\s+hand|small\s+hands|girl's\s+hands|woman's\s+hands|boy's\s+hand|man's\s+masculine\s+hand)\b/i.test(
      text,
    )
  ) {
    return text;
  }

  let out = text;

  // 1. Named possessive hand phrases: "Freddie's right fingertips", "Lorene's hands", "Freddie's open hand"
  if (ownerName) {
    const firstWord = ownerName.trim().split(/\s+/)[0];
    if (firstWord && firstWord.length >= 3) {
      const esc = firstWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const namedHandRegex = new RegExp(
        `(?:(?:\\d+-year-old\\s+)?(?:(?:young|teenage|adult)\\s+)?(?:male|female)\\s+(?:boy|girl|man|woman)\\s+)?\\b(${esc}(?:\\s+[A-Z][a-z]+)?['’]s)\\s+((?:right|left|open|raised|bare|free)\\s+)?(fingertips|fingers|hands|hand|thumb|palm|wrist)\\b`,
        'i',
      );
      if (namedHandRegex.test(out)) {
        out = out.replace(namedHandRegex, (_m, _owner, adj = '', part) => {
          const adjClean = String(adj).trim();
          const partLower = String(part).toLowerCase();
          if (partLower === 'hand' || partLower === 'hands') {
            return `${handAnatomyTag} (${ownerName}'s ${adjClean ? `${adjClean} ` : ''}${partLower})`;
          }
          return `${handAnatomyTag} (${ownerName}'s ${adjClean ? `${adjClean} ` : ''}${partLower})`;
        });
        return out;
      }
    }
  }

  // 2. Bare leading/standalone hand subjects: "Fingers ...", "Thumb ...", "Right hand ...", "From 2.0s to 13.0s: Right hand ..."
  let replaced = false;
  out = out.replace(
    /(^|[.!?:]\s+)(Right\s+hand|Left\s+hand|Both\s+hands|Hands|Hand)\b/g,
    (_m, lead: string, phrase: string) => {
      replaced = true;
      const lowerPhrase = phrase.toLowerCase();
      const sideNote = lowerPhrase.startsWith('right')
        ? ' (right hand)'
        : lowerPhrase.startsWith('left')
          ? ' (left hand)'
          : lowerPhrase.startsWith('both')
            ? ' (both hands)'
            : '';
      return `${lead}${handAnatomyTag}${sideNote}`;
    },
  );

  out = out.replace(
    /(^|[.!?:]\s+)(Thumb|Fingers|Fingertips|Palm|Wrist)\b/g,
    (_m, lead: string, part: string) => {
      replaced = true;
      return `${lead}${handAnatomyTag} ${part.toLowerCase()}`;
    },
  );

  // If the beat still mentions hands/fingers/thumb without any explicit male/female/boy/girl/man/woman token,
  // qualify the first hand/fingers/thumb mention inline.
  if (!replaced && !EXPLICIT_GENDER_AGE_TOKEN_REGEX.test(out)) {
    const cleanedCheck = out.replace(
      /\b(?:clock\s+hands?|sweep\s+hand|second\s+hand|hour\s+hand|minute\s+hand)\b/gi,
      'clock-dial',
    );
    if (/\b(?:fingers?|fingertips?|hands?|thumb|palm|wrist)\b/i.test(cleanedCheck)) {
      out = out.replace(
        /\b((?:his|her|raised|right|left)\s+)?(fingertips|fingers|hands|hand|thumb)\b/i,
        (_m, det = '', part: string) => {
          const detStr = String(det).trim();
          const partLower = part.toLowerCase();
          if (partLower === 'hand' || partLower === 'hands') {
            return detStr ? `${handAnatomyTag} (${detStr} ${partLower})` : handAnatomyTag;
          }
          return `${handAnatomyTag} ${partLower}`;
        },
      );
    }
  }

  return out;
}

/**
 * Prefixes the first mention of each visible human character's first name in action prose
 * with their explicit `genderAgeTag` (e.g. `"Freddie leans in"` -> `"17-year-old teenage male boy Freddie leans in"`),
 * avoiding double-tagging if already tagged.
 */
export function prefixCharacterNamesWithGenderAge(
  text: string,
  visibleHumans: readonly VisibleHumanIdentity[],
): string {
  if (!text.trim() || visibleHumans.length === 0) return text;
  let out = text;

  for (const human of visibleHumans) {
    if (human.profile.isPet) continue;
    const tag = human.profile.genderAgeTag;
    const rawName = human.displayName.trim();
    if (!rawName) continue;
    // Skip if this exact genderAgeTag already appears in this beat (prevents stutter with handAnatomyTag)
    if (out.toLowerCase().includes(tag.toLowerCase())) continue;

    // Candidate tokens to match (e.g. "Freddie Flores", "Freddie", "Mr. Landesman", "Landesman", "Irene", "Mama")
    const parts = rawName.split(/\s+/).filter(Boolean);
    const candidateNames: string[] = [rawName];
    if (
      parts.length >= 2 &&
      /^(?:Mr\.?|Mrs\.?|Ms\.?|Miss|Dr\.?|President|Aunt|Uncle|Tia|Tía|Tio|Tío|Abuelo|Abuela|Coach|Father|Sister|Brother|Judge|Officer|Captain)$/i.test(
        parts[0],
      )
    ) {
      candidateNames.push(parts.slice(1).join(' '));
    } else if (parts.length >= 1 && parts[0].length >= 3) {
      candidateNames.push(parts[0]);
    }

    for (const cname of candidateNames) {
      const esc = cname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Skip if already preceded by this genderAgeTag or explicit male/female/boy/girl/man/woman right before it
      const alreadyTaggedRegex = new RegExp(
        `\\b(?:male|female|boy|girl|man|woman|boys|girls)\\s+(?:${esc})\\b`,
        'i',
      );
      if (alreadyTaggedRegex.test(out)) {
        break;
      }
      // Match first standalone occurrence (not preceded by @ or Aunt/Uncle location possessive, and not possessive location/prop)
      const nameRegex = new RegExp(
        `(?<!@)(?<!Aunt\\s)(?<!Uncle\\s)\\b(${esc})\\b(?!['’]s\\s+(?:${tag.split(' ')[0]}|Courtyard|House|Bedroom|Kitchen|Room|Office|Study|Porch|Hallway|Residence|Garage|Studio|Apartment|Store|Shop|Car|Desk|Chair|Bed|Door|Window|Portfolio|Drawing|Portrait|Curved-Arm|Empty|Worn|Oldsmobile))`,
        'i',
      );
      if (nameRegex.test(out)) {
        out = out.replace(nameRegex, `${tag} $1`);
        break;
      }
    }
  }

  return out;
}

/**
 * Rule C: Builds the mandatory exact `POPULATION LOCK` clause for every shot.
 * Bracket-free (`no {}[]\``) so it satisfies Google Flow Gate 3 hygiene.
 */
export function buildPopulationLockClause(pop: ShotVisiblePopulationResult): string {
  if (pop.visibleHumanCount === 0) {
    if (pop.isPetOnlyShot) {
      const petLabel =
        pop.visiblePets.length === 1
          ? `ONE calico housecat (${pop.visiblePets[0].handle}) only`
          : `${pop.visiblePets.length} housecats only`;
      return `POPULATION LOCK: Strictly ZERO humans and ${petLabel} in frame — completely free of human presence with no human figures, no background people, no silhouettes, and no human reflections in windows, glass, or mirrors.`;
    }
    return 'POPULATION LOCK: Strictly ZERO people in frame — completely uninhabited space with no human figures, no background people, no silhouettes, and no human reflections in windows, glass, or mirrors.';
  }

  if (pop.isHandOnlyInsert && pop.handOwner) {
    const ownerRef = pop.handOwner.handle
      ? `${pop.handOwner.profile.handAnatomyTag} of ${pop.handOwner.handle}`
      : `${pop.handOwner.profile.handAnatomyTag} of ${pop.handOwner.displayName}`;
    return `POPULATION LOCK: Strictly ONE person's hands/forearms only (${ownerRef}); zero faces, zero full-body figures, and zero background people in frame.`;
  }

  if (pop.visibleHumanCount === 1 && pop.visibleHumans.length === 1) {
    const solo = pop.visibleHumans[0];
    const refToken = solo.handle
      ? `${solo.profile.genderAgeTag} ${solo.handle}`
      : `${solo.profile.genderAgeTag} ${solo.displayName}`;
    return `POPULATION LOCK: Strictly ONE single person in frame only (${refToken} alone); zero other people, zero background bystanders, and zero ghost silhouettes.`;
  }

  // N >= 2 multi-character shot
  const roster = pop.visibleHumans
    .map((h) =>
      h.handle
        ? `${h.profile.genderAgeTag} ${h.handle}`
        : `${h.profile.genderAgeTag} ${h.displayName}`,
    )
    .join(', ');
  return `POPULATION LOCK: Strictly ${pop.visibleHumanCount} people in frame only (${roster}); zero extra background people or phantom silhouettes.`;
}

/**
 * Rule D: Builds the multi-pose turnaround sheet anti-cloning guard whenever
 * one or more human character reference sheets are attached.
 */
export function buildTurnaroundAntiCloningClause(
  humanTurnaroundHandles: readonly `@${string}`[],
): string {
  if (humanTurnaroundHandles.length === 0) return '';
  const handleList =
    humanTurnaroundHandles.length === 1
      ? humanTurnaroundHandles[0]
      : humanTurnaroundHandles.join(' and ');
  return `Use ${handleList} strictly for single-character identity and outfit reference; never render extra turnaround poses or duplicate copies of the character in the background.`;
}

/**
 * Rule A helper: Removes any accidental `"visible character"`, `"lips"`, or `"mouths"`
 * phrases from `0`-person shot text so Flow never hallucinates ghost faces/people.
 */
export function stripZeroPersonLipAndVisibleCharPhrases(text: string): string {
  return text
    .replace(
      /\s*Any\s+visible\s+character\s+keeps\s+(?:lips|mouth)\s+[^.!?\n]*[.!?]?/gi,
      ' ',
    )
    .replace(
      /\s*Visible\s+character\s+keeps\s+(?:lips|mouth)\s+[^.!?\n]*[.!?]?/gi,
      ' ',
    )
    .replace(/\s*Unbroken\s+closed-mouth\s+observational\s+hold\b/gi, ' Unbroken observational hold')
    .replace(/\s+(?:and|with)\s+(?:lips\s+(?:completely\s+)?closed|closed\s+lips|mouth\s+(?:completely\s+)?closed|closed\s+mouth)\b/gi, '')
    .replace(/\bclosed[- ](?:mouth|lips?)\b/gi, 'still')
    .replace(/,?\s*silent\s+closed\s+lips\s*\(natural\s+closed\s+silent\s+lips\)/gi, '')
    .replace(/,?\s*natural\s+closed\s+silent\s+lips\b/gi, '')
    .replace(/,?\s*closed\s+silent\s+lips\b/gi, '')
    .replace(/,?\s*silent\s+closed\s+lips\b/gi, '')
    .replace(/\s*while\s+onscreen\s+character\s+keeps\s+[^,.\n]*/gi, '')
    .replace(/\s*while\s+onscreen\s+lips\s+stay\s+[^,.\n]*/gi, '')
    .replace(/\bSILENT\s+LIPS\s+IN\s+FLOW\b/gi, 'ZERO HUMAN PRESENCE ONSCREEN')
    .replace(/\bvisible\s+mouths?\s+remain\s+closed\b/gi, 'completely unpopulated frame')
    .replace(/\bwith\s+zero\s+onscreen\s+lip-sync\b/gi, 'on a completely unpopulated frame')
    .replace(/\s*\.\s*\./g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}
