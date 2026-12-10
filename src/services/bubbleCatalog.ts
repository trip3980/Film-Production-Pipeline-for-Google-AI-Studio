// SPDX-License-Identifier: Apache-2.0
import type {
  BubbleCategoryId,
  FilmDisciplineSpec,
  PromptBubble,
} from '../types/promptBubbles';

export interface BubbleCategoryMeta {
  id: BubbleCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  subCategories: string[];
  allowCustomOther: true;
}

export const CUSTOM_OTHER_OPTION_META = {
  idSuffix: 'other_custom',
  chipLabel: '+ Other / Custom...',
  promptPlaceholder: 'Write exact Flow / Reference prompt phrase or @Handle token...',
  descriptionPlaceholder:
    'Describe the visual look, feel, lighting, motion, or continuity rule in plain English...',
} as const;

export const BUBBLE_CATEGORIES_META: ReadonlyArray<BubbleCategoryMeta> = [
  {
    id: 'visual_style',
    label: '01 · Visual Style & Medium',
    shortLabel: 'Visual Style',
    description: 'Hand-drawn 2D cel animation, poster-color gouache, or live-action 35mm medium locks.',
    subCategories: ['2D Cel & Gouache', 'Theatrical Anime', 'Painterly Cinema', 'Live-Action 35mm'],
    allowCustomOther: true,
  },
  {
    id: 'cutting_rhythm',
    label: '02 · Cutting Rhythm & Pacing',
    shortLabel: 'Cutting Rhythm',
    description: 'Contemplative Ma stillness, 1.0x dialogue cadence, or rapid crisis montage pacing.',
    subCategories: ['Ma Stillness', 'Conversational 1.0x', 'Montage Acceleration'],
    allowCustomOther: true,
  },
  {
    id: 'story_beat',
    label: '03 · Story Beat & Dramatic Turn',
    shortLabel: 'Story Beat',
    description: 'Architectural geography, emotional turning point, tactile prop proof, or quiet coda.',
    subCategories: ['Establishing', 'Dramatic Turn', 'Tactile Insert', 'Emotional Coda'],
    allowCustomOther: true,
  },
  {
    id: 'camera_motion',
    label: '04 · Camera & Multiplane Stand',
    shortLabel: 'Camera Motion',
    description: 'Locked 2D multiplane stand, fixed tripod prime focal length, or chair-free POV.',
    subCategories: ['Multiplane Stand', 'Cinema Prime', 'Subjective POV'],
    allowCustomOther: true,
  },
  {
    id: 'film_discipline',
    label: '05 · 24-Film Stylistic Discipline',
    shortLabel: 'Film Discipline',
    description: 'Translates proven cinema references into copyright-safe Flow & 3D previz camera grammar.',
    subCategories: ['Global Baseline (5)', 'Grief, Family & Memory (8)', 'Momentum, V.O. & 1980s Youth (11)'],
    allowCustomOther: true,
  },
  {
    id: 'character_look',
    label: '06 · Character / Pet Look & Chronology',
    shortLabel: 'Character Look',
    description: 'Chronological wardrobe locks, watchless vs. 10th-birthday watch, and daytime/nocturnal pets.',
    subCategories: ['Freddie Chronology', 'Flores Household', 'School & Mentor', 'Animal / Pet'],
    allowCustomOther: true,
  },
  {
    id: 'location_lighting',
    label: '07 · Location 360° & Lighting Clock',
    shortLabel: 'Location & Light',
    description: 'Era light quality, practical outlets/appliances, windows, and 4-wall room anchors.',
    subCategories: ['1981 Warm Afternoon', 'Nocturnal Indigo', 'Neon & Practical', 'North-Light & Coastal'],
    allowCustomOther: true,
  },
  {
    id: 'props_locks',
    label: '08 · Props & Physical Continuity Locks',
    shortLabel: 'Props & Locks',
    description: 'Say-Dog-See-Dog tactile inserts, non-gibberish print lock, and single-prop retention.',
    subCategories: ['Print & Paper Lock', 'Tactile Hero Props', 'Vehicles & Travel'],
    allowCustomOther: true,
  },
  {
    id: 'audio_dialogue',
    label: '09 · Audio, Voiceover & Lip State',
    shortLabel: 'Audio & Lips',
    description: 'Closed-lip off-screen (V.O.) repose, quote-free lip-sync spoken dialogue, or quiet foley.',
    subCategories: ['Off-Screen V.O.', 'On-Screen Spoken', 'Room Tone & Foley'],
    allowCustomOther: true,
  },
  {
    id: 'previz_3d',
    label: '10 · Blender + Higgsfield 3D Previz',
    shortLabel: '3D Previz Rig',
    description: 'Low-poly greybox room shells, simple 24fps armature keyframes, and Higgsfield phone tracking.',
    subCategories: ['Greybox Shell', '24fps Armature Rig', 'Higgsfield Phone Track'],
    allowCustomOther: true,
  },
  {
    id: 'wildcard_custom',
    label: 'Wildcard · Director Custom Bubble',
    shortLabel: 'Custom Wildcard',
    description: 'Freeform director visual rule, motif, or custom continuity token added on the fly.',
    subCategories: ['Director Custom'],
    allowCustomOther: true,
  },
];

export const FILM_DISCIPLINE_REGISTRY: ReadonlyArray<FilmDisciplineSpec> = [
  // Global Baseline (5)
  {
    id: 'whisper_of_the_heart_1995',
    filmTitleYear: 'Whisper of the Heart (1995)',
    group: 'global_baseline',
    whyDiscipline: 'Lived-in teenage neighborhood sketchbooks, warm sunlit interior craftsmanship, and gentle creative longing.',
    flowVisualTranslation:
      'Sun-warmed lived-in neighborhood brushwork with tactile sketchbooks, brass desk clutter, open window breezes, and unhurried teenage creative concentration in late afternoon golden light.',
    blenderCameraTranslation:
      'Locked 35mm-50mm tripod prime at desk eye-level framing sketchbook hand paths against window depth markers.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['art room', 'sketch', 'charcoal', 'desk', 'bedroom', 'drawing', 'notebook', 'teen', 'santa amelia'],
    sceneHints: [1, 2, 3, 25, 49, 60, 122, 132, 135],
  },
  {
    id: 'from_up_on_poppy_hill_2011',
    filmTitleYear: 'From Up on Poppy Hill (2011)',
    group: 'global_baseline',
    whyDiscipline: 'Historic coastal wood-and-plaster community architecture, morning light beams, and dignified domestic routine.',
    flowVisualTranslation:
      'Rich poster-color gouache architectural walls with amber morning light shafts across worn timber floorboards, communal tables, and dignified everyday household ritual.',
    blenderCameraTranslation:
      'Balanced 28mm-35mm level tripod architectural master framing three-point depth across room doors and dining table.',
    blenderFocalMm: '28mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['kitchen', 'porch', 'hallway', 'breakfast', 'stairs', 'clubhouse', 'campus', 'courtyard', 'harbor'],
    sceneHints: [4, 5, 11, 51, 58, 120],
  },
  {
    id: 'juno_2007',
    filmTitleYear: 'Juno (2007)',
    group: 'global_baseline',
    whyDiscipline: 'Wry teen self-awareness, honest two-person conversational rhythm, and uncluttered middle-class residential warmth.',
    flowVisualTranslation:
      'Grounded wry teen eye-level staging in uncluttered middle-class daylight rooms with crisp conversational reaction timing, subtle deadpan eyebrow beats, and tactile everyday props.',
    blenderCameraTranslation:
      'Clean 50mm single-subject tripod setups alternating cleanly on the 180-degree eyeline axis with zero float.',
    blenderFocalMm: '50mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['lorene', 'esperanza', 'teasing', 'bedroom', 'hallway', 'phone', 'diner', 'honest'],
    sceneHints: [1, 3, 4, 22, 46, 56],
  },
  {
    id: 'ready_player_one_2018',
    filmTitleYear: 'Ready Player One (2018)',
    group: 'global_baseline',
    whyDiscipline: 'Visual scale contrast, kinetic treasure-hunt momentum, and tactile pop-culture object reverence.',
    flowVisualTranslation:
      'High-clarity kinetic object focus with crisp silhouette contrast between cramped modest rooms and bright aspirational treasures gleaming in focused key light.',
    blenderCameraTranslation:
      'Dynamic 24mm-35mm tracked spatial reveal moving cleanly from tight tactile prop box to full room scale.',
    blenderFocalMm: '24mm',
    blenderRigMode: 'dolly_pan_track',
    keywords: ['showroom', 'corvette', 'moog', 'neon', 'marquee', 'city', 'manhattan', 'arcade'],
    sceneHints: [37, 38, 55, 126],
  },
  {
    id: 'memento_2000',
    filmTitleYear: 'Memento (2000)',
    group: 'global_baseline',
    whyDiscipline: 'Fragmented memory reconstruction, tactile evidence close-ups (photographs, notes, wristwatches), and chronological locks.',
    flowVisualTranslation:
      'Sharp forensic close-ups of tactile evidence keepsakes—wristwatches, sepia photographs, folded paper, and motel keys—anchored cleanly in crisp memory lighting without readable printed text.',
    blenderCameraTranslation:
      'Locked 65mm-85mm macro-insert tripod camera square to tabletop prop plane with tight key-light shadow falloff.',
    blenderFocalMm: '85mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['watch', 'wristwatch', 'photograph', 'portrait', 'flashback', 'memory', 'probate', 'evidence', 'back to'],
    sceneHints: [2, 7, 9, 28, 29, 80, 81],
  },

  // Grief, Family, Animals & Memory (8)
  {
    id: 'grave_of_the_fireflies_1988',
    filmTitleYear: 'Grave of the Fireflies (1988)',
    group: 'grief_family_animals_memory',
    whyDiscipline: 'Tender stillness inside grief, quiet breathing room around sibling loss, and luminous memory motifs.',
    flowVisualTranslation:
      'Hushed tender stillness inside grief with warm twilight glow, quiet breathing room around small hands and silent faces, muted earth pigments, and dignified contemplative pacing.',
    blenderCameraTranslation:
      'Slow stationary 50mm-65mm tripod hold leaving generous negative architectural space above seated or bowed rigs.',
    blenderFocalMm: '50mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['grief', 'mourning', 'flight 245', 'cemetery', 'panteon', 'tilda', 'hospital', 'funeral', 'empty chair', 'sierra'],
    sceneHints: [13, 14, 15, 16, 17, 18, 24, 26, 27, 109, 113],
  },
  {
    id: 'kikis_delivery_service_1989',
    filmTitleYear: "Kiki's Delivery Service (1989)",
    group: 'grief_family_animals_memory',
    whyDiscipline: 'Expressive silent animal companion observation, bustling youthful independence, and breezy coastal light.',
    flowVisualTranslation:
      'Expressive small animal companion observation in quiet doorways paired with breezy coastal daylight, weathered wood textures, and self-reliant teenage determination.',
    blenderCameraTranslation:
      'Low floor-height 50mm tripod plate tracking subtle cat/pet head-turn arcs at 14-inch eye height.',
    blenderFocalMm: '50mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['cat', 'calico', 'kitty', 'animal', 'coastal', 'palos verdes', 'painting', 'easel', 'studio', 'alone'],
    sceneHints: [1, 4, 13, 18, 60, 61, 130],
  },
  {
    id: 'the_sixth_sense_1999',
    filmTitleYear: 'The Sixth Sense (1999)',
    group: 'grief_family_animals_memory',
    whyDiscipline: 'Architectural chill, lingering empty doorways, breath held before painful truth, and isolated warm red accents.',
    flowVisualTranslation:
      'Controlled architectural chill in still hallways with lingering doorways, subtle cool indigo shadows offset by a single warm tungsten lamp, and motionless dread or grief.',
    blenderCameraTranslation:
      'Rigid centered 35mm hallway tripod placement aligned down doorway thresholds toward darkened room interiors.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['midnight', '12:28', 'night', 'hallway', 'dark', 'shadow', 'ghost', 'chill', 'knock', 'nocturnal'],
    sceneHints: [13, 16, 17, 19, 20, 21, 63],
  },
  {
    id: 'stand_by_me_1986',
    filmTitleYear: 'Stand by Me (1986)',
    group: 'grief_family_animals_memory',
    whyDiscipline: 'Sun-dappled 1950s-1980s boyhood friendship, reflective adult-style V.O. memory, and open road/ridge candor.',
    flowVisualTranslation:
      'Sun-dappled golden youth candor with honest dusty street-level perspective, quiet reflective pauses between friends, and bittersweet nostalgia around growing up too fast.',
    blenderCameraTranslation:
      'Eye-level 35mm-50mm steady tripod two-shot and single rigs aligned across street curbs and granite ridges.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['ray', 'artie', 'friends', 'drive-in', '1969', 'watts', '1955', 'sierra', 'ridge', 'boyhood'],
    sceneHints: [9, 32, 33, 34, 110, 112, 114],
  },
  {
    id: 'big_fish_2003',
    filmTitleYear: 'Big Fish (2003)',
    group: 'grief_family_animals_memory',
    whyDiscipline: 'Mythic father-son storytelling warmth, larger-than-life family legend softening hard truth.',
    flowVisualTranslation:
      'Luminous warm family-legend glow where weathered kitchen light or sepia lawn sunlight heightens mythic storytelling tenderness between father and son.',
    blenderCameraTranslation:
      'Balanced 35mm medium-wide frame placing elder and youth rigs across oak table axis under warm key beam.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['jose', 'wilfredo', 'abuelo', 'story', 'legend', '1920', 'mexico city', 'father', 'captain'],
    sceneHints: [5, 6, 7, 8, 113, 120],
  },
  {
    id: 'forrest_gump_1994',
    filmTitleYear: 'Forrest Gump (1994)',
    group: 'grief_family_animals_memory',
    whyDiscipline: 'Earnest chronological sweep across decades, symbolic keepsakes floating on quiet air, and uncluttered Americana backdrops.',
    flowVisualTranslation:
      'Clear earnest chronological storytelling across distinct American eras with clean foreground keepsakes, calm centered eyelines, and gentle breeze movement through stillness.',
    blenderCameraTranslation:
      'Straight-on centered 35mm-50mm tripod framing preserving foreground bench/porch anchor against era backdrop.',
    blenderFocalMm: '50mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['bench', 'bus', 'airport', 'lax', 'journey', 'highway', 'decade', '1974', '1969'],
    sceneHints: [12, 36, 109, 125],
  },
  {
    id: 'steel_magnolias_1989',
    filmTitleYear: 'Steel Magnolias (1989)',
    group: 'grief_family_animals_memory',
    whyDiscipline: 'Warm multi-generational household banter masking deep family resilience and sudden shared sorrow.',
    flowVisualTranslation:
      'Warm domestic ensemble interplay where overlapping affection, kitchen ritual humor, and shared tears unfold in bright lived-in family rooms.',
    blenderCameraTranslation:
      'Grouped 35mm-50mm ensemble tripod layout keeping four household rigs clearly separated across room perimeter.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['irene', 'esperanza', 'lorene', 'consuelo', 'family', 'living room', 'porch', 'kitchen', 'sisters'],
    sceneHints: [1, 10, 11, 20, 46, 118, 121],
  },
  {
    id: 'blow_2001',
    filmTitleYear: 'Blow (2001)',
    group: 'grief_family_animals_memory',
    whyDiscipline: 'Rise-and-fall nostalgic color decay, lonely consequence after fast money, and quiet tape-recorder confession warmth.',
    flowVisualTranslation:
      'Warm amber 1970s-80s memory saturation cooling toward stark shadow as glittering excess gives way to solitary regret and quiet family reckoning.',
    blenderCameraTranslation:
      'Controlled 50mm-65mm close-single tripod camera isolating lone protagonist rig inside sparse room light.',
    blenderFocalMm: '65mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['freeway', 'jaguar', 'detox', 'crash', 'westwood', 'pawn', 'regret', 'alone', 'hotel'],
    sceneHints: [78, 79, 80, 81, 106, 108],
  },

  // Momentum, V.O., 1980s Youth & Institutional Irony (11)
  {
    id: 'catch_me_if_you_can_2002',
    filmTitleYear: 'Catch Me If You Can (2002)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'Nimble teenage masquerade, crisp suits and checks, breezy confidence hiding loneliness beneath crisp surfaces.',
    flowVisualTranslation:
      'Crisp tailored mid-century-to-1981 poise with confident stride geometry, gleaming brass bank windows, crisp checkbooks, and poised teen charm masking vulnerability.',
    blenderCameraTranslation:
      'Smooth 35mm eye-level tracking rig following brisk upright walk cycle past bank counter and doorway.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'dolly_pan_track',
    keywords: ['check', 'bank', 'suit', 'airport', 'hotel', 'tailor', 'rodeo', 'teller', 'cash', 'checkbook'],
    sceneHints: [35, 39, 41, 42, 43, 74, 75],
  },
  {
    id: 'goodfellas_1990',
    filmTitleYear: 'Goodfellas (1990)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'Propulsive rhythmic voiceover narration paired with tight back-room glances, cash drops, and booth table power.',
    flowVisualTranslation:
      'Propulsive narrative swagger pairing crisp closed-lip reflective narration cues with tight vinyl booth power angles, knowing glances, and deliberate hand-prop punctuation.',
    blenderCameraTranslation:
      'Phone-tracked 35mm-50mm Higgsfield foreground booth framing gliding cleanly to tight reaction eye-line.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'handheld_phone_track',
    keywords: ['booth', 'restaurant', 'diner', 'voiceover', 'narrator', 'spree', 'money', 'car', 'club'],
    sceneHints: [32, 33, 45, 76, 86, 87],
  },
  {
    id: 'casino_1995',
    filmTitleYear: 'Casino (1995)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'Symmetrical neon sheen, analytical power scrutiny, and cold luxury lighting over unspoken threat.',
    flowVisualTranslation:
      'Balanced symmetrical neon-and-mahogany framing with crisp rim reflections on polished lacquer, tailored lapels, and measured stillness masking unspoken power.',
    blenderCameraTranslation:
      'Dead-level symmetrical 28mm-35mm tripod camera centering power desk or desert horizon on frame axis.',
    blenderFocalMm: '28mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['castillo', 'palacio', 'bel-air', 'harry', 'conservatory', 'neon', 'champagne', 'suit'],
    sceneHints: [47, 48, 77, 83, 84],
  },
  {
    id: 'the_wolf_of_wall_street_2013',
    filmTitleYear: 'The Wolf of Wall Street (2013)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'High-velocity luxury spree acceleration, glittering excess montage pacing, and unapologetic bravado.',
    flowVisualTranslation:
      'Rapid glittering boutique-and-showroom momentum with crisp bright specular highlights on silk shirts, leather interiors, and brisk kinetic gesture.',
    blenderCameraTranslation:
      'Handheld Higgsfield 28mm-35mm phone-tracked kinetic sweep snapping rapidly onto crisp prop handoff poses.',
    blenderFocalMm: '28mm',
    blenderRigMode: 'handheld_phone_track',
    keywords: ['spree', 'rodeo drive', 'qiana', 'suede', 'salon', 'boutique', 'champagne', 'excess', 'montage'],
    sceneHints: [38, 42, 74, 75, 77],
  },
  {
    id: 'war_dogs_2016',
    filmTitleYear: 'War Dogs (2016)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'Two young outsiders bluffing big rooms, desert/coastal bravado, and sudden reality checks.',
    flowVisualTranslation:
      'Sardonic sun-bleached institutional realism showing two young bluffers stepping into oversized walnut offices and bright parking lots over escalating stakes.',
    blenderCameraTranslation:
      'Balanced 35mm-50mm phone-tracked two-shot contrasting foreground visitor rig with broad executive table.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'handheld_phone_track',
    keywords: ['dealership', 'grober', 'fleischer', 'salesman', 'bluff', 'contract', 'office'],
    sceneHints: [37, 38, 40, 41, 66],
  },
  {
    id: 'lord_of_war_2005',
    filmTitleYear: 'Lord of War (2005)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'Dry clinical voiceover detachment, geopolitical cold-irony tableaux, and spotless formal portraits above violence.',
    flowVisualTranslation:
      'Dry clinical detachment framing formal state portraits, polished mahogany tables, and nocturnal oil-derrick harbors with cool composed geometry.',
    blenderCameraTranslation:
      'Clinical centered 35mm-50mm tripod framing aligned squarely with state portrait wall and desk edges.',
    blenderFocalMm: '50mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['castillo', 'generalissimo', 'palacio', 'san martin', 'state', 'colonnade', 'diplomat', 'military'],
    sceneHints: [47, 53, 63, 72],
  },
  {
    id: 'stranger_than_fiction_2006',
    filmTitleYear: 'Stranger Than Fiction (2006)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'Precision wristwatch focus, neat symmetrical bureaucracy, and dry inner narration bumping against real life.',
    flowVisualTranslation:
      'Crisp geometric precision centering analog wristwatches, orderly desks, chalkboards, and dry reflective inner-voice stillness inside structured rooms.',
    blenderCameraTranslation:
      'Locked 50mm-85mm symmetrical tripod placement snapping from upright posture grid to exact wrist-level prop box.',
    blenderFocalMm: '65mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['wristwatch', 'clock', 'probate', 'callen', 'math', 'chalkboard', 'schuler', 'dean', 'schedule'],
    sceneHints: [28, 30, 52, 54, 57],
  },
  {
    id: 'real_genius_1985',
    filmTitleYear: 'Real Genius (1985)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: '1980s dorm-hall eccentricity, analog synthesizer tech clutter, late-night intellect, and deadpan academic rebellion.',
    flowVisualTranslation:
      '1981 prep-dorm tactile eccentricity packed with patch cords, chess boards, analog electronics, chalkboard glare, and sly late-night intellectual wit.',
    blenderCameraTranslation:
      'Grounded 28mm-35mm dorm room master showing twin halves contrast and dense desk prop bounding volumes.',
    blenderFocalMm: '28mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['moog', 'chess', 'dorm', 'room 204', 'room 208', 'lenny', 'physics', 'dong', 'valverde', 'slate'],
    sceneHints: [53, 55, 57, 59, 64, 71],
  },
  {
    id: 'weird_science_1985',
    filmTitleYear: 'Weird Science (1985)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: '1980s teenage bedroom alchemy, mismatched roommate awkwardness, and neon suburban night absurdism.',
    flowVisualTranslation:
      'Crisp 1980s suburban teen absurdism balancing awkward bedroom props, mismatched roommate spaces, and bright neon roadside humor.',
    blenderCameraTranslation:
      'Wide 28mm split-room tripod composition isolating contrasting left and right bedroom prop clusters.',
    blenderFocalMm: '28mm',
    blenderRigMode: 'tripod_locked',
    keywords: ['roommate', 'roddie', 'alpaca', 'tv', 'drive-in', '1981', 'teen', 'bedroom', 'lester'],
    sceneHints: [31, 53, 56, 62],
  },
  {
    id: 'ferris_buellers_day_off_1986',
    filmTitleYear: "Ferris Bueller's Day Off (1986)",
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'Sunlit California/Chicago hooky exhilaration, museum/art contemplation pause, and gleaming sports-car freedom.',
    flowVisualTranslation:
      'Sun-drenched hooky exhilaration pairing gleaming open-top sports-car highway freedom with hushed wide-eyed museum gallery awe and knowing glances.',
    blenderCameraTranslation:
      'Clean 24mm-35mm exterior vehicle profile rig paired with calm stationary 50mm gallery contemplation hold.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'dolly_pan_track',
    keywords: ['corvette', 'museum', 'gallery', 'pch', 'highway', 'hooky', 'freedom', 'sports car', 'art'],
    sceneHints: [36, 38, 44, 45, 73, 127],
  },
  {
    id: 'the_secret_of_my_success_1987',
    filmTitleYear: 'The Secret of My Success (1987)',
    group: 'momentum_vo_youth_irony',
    whyDiscipline: 'Scrappy outsider climbing Manhattan/Beverly Hills corporate corridors, quick suit-change hustle, and NYC loft grit.',
    flowVisualTranslation:
      'Brisk 1980s striver hustle weaving past mirrored dressing rooms, Manhattan brick walk-ups, corporate corridors, and resourceful upward reinvention.',
    blenderCameraTranslation:
      'Measured 35mm corridor tracking shot framing protagonist entry through threshold doors into bright loft light.',
    blenderFocalMm: '35mm',
    blenderRigMode: 'handheld_phone_track',
    keywords: ['greenwich', 'new york', 'nyc', 'walk-up', 'studio', 'elevator', 'view park', 'simpson', 'suit', 'reinvention'],
    sceneHints: [74, 75, 88, 91, 125, 131, 132, 134, 135],
  },
];

export const BASE_CATALOG_BUBBLES: ReadonlyArray<PromptBubble> = [
  // Category 1: visual_style
  {
    id: 'style_ghibli_1980s_cel_gouache',
    category: 'visual_style',
    subCategory: '2D Cel & Gouache',
    label: '1980s 2D Cel & Poster Gouache',
    promptClause:
      '1980s Studio Ghibli hand-drawn 2D cel animation over hand-painted poster-color watercolor-gouache backgrounds with crisp cel ink outlines',
    artistDescription:
      'Warm nostalgia of late-1980s hand-inked animation cels over sunlit tactile gouache architecture; zero plastic 3D shading.',
    blenderClause:
      'Flat matte shader greybox walls with crisp silhouette lighting contrast (2D reference plate stand-in only).',
    authorityMode: 'blend_both',
  },
  {
    id: 'style_modern_2d_anime',
    category: 'visual_style',
    subCategory: 'Theatrical Anime',
    label: 'Modern Theatrical 2D Anime',
    promptClause:
      'Modern theatrical hand-drawn 2D anime aesthetic with fine ink linework and luminous window light shafts',
    artistDescription:
      'Clean contemporary feature anime light falloff with atmospheric dust motes and delicate cel shadows.',
    blenderClause:
      'Clean directional sun lamp beam angled through window opening primitive onto floor plane.',
    authorityMode: 'blend_both',
  },
  {
    id: 'style_painterly_cinema',
    category: 'visual_style',
    subCategory: 'Painterly Cinema',
    label: 'Painterly Dry-Brush 2D Cinema',
    promptClause:
      'Hand-painted theatrical 2D illustration cinema with expressive gouache and dry-brush pigment texture',
    artistDescription:
      'Organic visible brushstroke warmth for emotional memory flashbacks and introspective character portraits.',
    blenderClause:
      'Warm key/fill two-point studio lamp lighting with soft silhouette rim around primary armature.',
    authorityMode: 'blend_both',
  },
  {
    id: 'style_live_action_35mm',
    category: 'visual_style',
    subCategory: 'Live-Action 35mm',
    label: '35mm Motion-Picture Cinema',
    promptClause:
      'Photorealistic 35mm theatrical cinema photography with practical tungsten and window light plus subtle film grain',
    artistDescription:
      'Grounded live-action photographic naturalism for custom live-action screenplay projects.',
    blenderClause:
      'Physically accurate 35mm cinema prime frustum with motivated practical light bulbs and window portal.',
    authorityMode: 'blend_both',
  },

  // Category 2: cutting_rhythm
  {
    id: 'rhythm_ma_stillness',
    category: 'cutting_rhythm',
    subCategory: 'Ma Stillness',
    label: 'Contemplative Ma Hold (4.5s-7.5s)',
    promptClause:
      'unhurried 1.0x real-time contemplative breathing stillness allowing room air, dust motes, and silent emotion to settle cleanly',
    artistDescription:
      'Classic Ma breathing pause before or after a painful emotional turn—no frantic fidgeting.',
    blenderClause:
      'Keyframes spaced cleanly across F001 -> F180 -> F360 with minimal subtle torso breathing shift.',
    authorityMode: 'blend_both',
  },
  {
    id: 'rhythm_conversational_1x',
    category: 'cutting_rhythm',
    subCategory: 'Conversational 1.0x',
    label: 'Conversational 12s Turn Grammar',
    promptClause:
      'natural 1.0x real-time conversational beat anchored on a single speaker or silent listener reaction with clean turn follow-through',
    artistDescription:
      'Keeps every spoken clip crisp and inside natural 12s speech pacing so faces never swim.',
    blenderClause:
      'Alternating A/B head-rig eyeline holds across F001 -> F180 -> F360 without simultaneous crowd chatter.',
    authorityMode: 'blend_both',
  },
  {
    id: 'rhythm_montage_acceleration',
    category: 'cutting_rhythm',
    subCategory: 'Montage Acceleration',
    label: 'Crisp Kinetic / Crisis Fragment',
    promptClause:
      'decisive brisk 1.0x real-time single-beat physical impact settling firmly without slow-motion stretch',
    artistDescription:
      'Used for turbulence, showroom sprees, and rapid turning-point fragments while staying 1.0x real-time.',
    blenderClause:
      'Crisp 24fps pose-to-pose action timing resolving inside F001..F180 with firm settle hold to F360.',
    authorityMode: 'blend_both',
  },

  // Category 3: story_beat
  {
    id: 'beat_establishing_geography',
    category: 'story_beat',
    subCategory: 'Establishing',
    label: '24mm Architectural Establisher',
    promptClause:
      'wide architectural geography establishing floor layout, doors, windows, lighting clock, and grounded character placement',
    artistDescription:
      'Locks the audience onto where everyone sits or stands before moving closer for emotion or dialogue.',
    blenderClause:
      '24mm room master framing all 4 walls, door threshold, window light source, and standing/seated rigs.',
    authorityMode: 'blend_both',
    blenderFocalMm: '24mm',
  },
  {
    id: 'beat_tactile_say_dog_see_dog',
    category: 'story_beat',
    subCategory: 'Tactile Insert',
    label: 'Say-Dog-See-Dog 85mm Insert',
    promptClause:
      'tight tactile close-up spotlighting the exact named physical object in real hand contact or resting cleanly on the tabletop',
    artistDescription:
      'Whenever dialogue or V.O. names an object—watch, Snoopy, portrait, check, charcoal—the camera shows that exact proof.',
    blenderClause:
      '85mm macro-insert tripod camera centered directly on 3D prop primitive bounding box and hand bone target.',
    authorityMode: 'blend_both',
    blenderFocalMm: '85mm',
  },
  {
    id: 'beat_listener_reaction_ma',
    category: 'story_beat',
    subCategory: 'Dramatic Turn',
    label: 'Silent Listener / Reaction Beat',
    promptClause:
      'focused single medium close-up capturing subtle unspoken eyebrow, blink, and shoulder reaction while mouth stays gently closed',
    artistDescription:
      'Cuts away from the speaker onto the listener who carries the heavier emotional truth.',
    blenderClause:
      '50mm tight head-and-shoulders armature framing subtle neck tilt and blink posture without jaw motion.',
    authorityMode: 'blend_both',
    blenderFocalMm: '50mm',
  },

  // Category 4: camera_motion
  {
    id: 'cam_locked_2d_multiplane',
    category: 'camera_motion',
    subCategory: 'Multiplane Stand',
    label: 'Locked 2D Multiplane Stand',
    promptClause:
      'on a locked 2D multiplane animation stand with fixed focal length, level horizon, zero camera pan, zero zoom, and zero background drift',
    artistDescription:
      'Protects hand-painted background stability so walls and props never rubber-warp during 15s Flow renders.',
    blenderClause:
      'Stationary locked camera object parented to floor tripod empty with zero translation or rotation keyframes.',
    authorityMode: 'blend_both',
    blenderCameraRig: 'tripod_locked',
  },
  {
    id: 'cam_locked_cinema_tripod',
    category: 'camera_motion',
    subCategory: 'Cinema Prime',
    label: 'Locked Fluid-Head Tripod Prime',
    promptClause:
      'on a locked fluid-head cinema tripod with fixed prime lens, level horizon, and steady architectural spatial continuity',
    artistDescription:
      'Live-action prime stability ensuring zero accidental whip-pans or unmotivated zoom creep.',
    blenderClause:
      'Locked tripod camera empty with constrained Track-To neutral subject null and zero dolly translation.',
    authorityMode: 'blend_both',
    blenderCameraRig: 'tripod_locked',
  },
  {
    id: 'cam_chair_free_pov',
    category: 'camera_motion',
    subCategory: 'Subjective POV',
    label: 'Chair-Free POV Sightline',
    promptClause:
      'clean subjective POV sightline framed cleanly past any foreground furniture so zero empty-chair continuity mismatch appears',
    artistDescription:
      'Avoids phantom empty chairs when cutting to what a seated character sees through a window or across a room.',
    blenderClause:
      'Camera placed cleanly forward of chair collider at 48-inch seated eye height looking directly toward window/target.',
    authorityMode: 'blend_both',
    blenderCameraRig: 'tripod_locked',
  },

  // Category 6: character_look
  {
    id: 'char_freddie_watchless_pre28',
    category: 'character_look',
    subCategory: 'Freddie Chronology',
    label: 'Pre-SC28 Bare Watchless Left Wrist',
    promptClause:
      'Freddie maintains a bare watchless left wrist in natural summer/night repose',
    artistDescription:
      'Strict chronology invariant: Freddie has NOT received his 10th-birthday watch on-screen in pre-SC028 or childhood flashback scenes.',
    blenderClause:
      'Left wrist bone clean cylinder geometry with zero watch band accessory attached prior to Scene 028.',
    authorityMode: 'blend_both',
  },
  {
    id: 'char_freddie_scratched_watch_28plus',
    category: 'character_look',
    subCategory: 'Freddie Chronology',
    label: 'SC28+ Scratched 10th-Birthday Watch',
    promptClause:
      'Freddie wears his small scratched stainless-steel 10th-birthday wristwatch on his left wrist',
    artistDescription:
      'Introduced in Callen Probate Office Scene 028 onward as an inherited physical reminder of Jose.',
    blenderClause:
      'Small steel watch torus/cylinder attached cleanly to left forearm wrist socket bone from Scene 028 onward.',
    authorityMode: 'blend_both',
  },
  {
    id: 'char_flores_cat_day_or_night',
    category: 'character_look',
    subCategory: 'Animal / Pet',
    label: 'Flores Calico Cat (Day / Nocturnal Lock)',
    promptClause:
      'expressive patched calico cat moving quietly with natural feline weight and amber-green gaze',
    artistDescription:
      'Keeps daytime Look 01 separate from nocturnal hallway Look 01b—living motif bridging empty rooms.',
    blenderClause:
      'Low 14-inch quadruped feline armature moving across hallway floor markers at measured 0.4 m/s pace.',
    authorityMode: 'blend_both',
  },

  // Category 7: location_lighting
  {
    id: 'loc_1981_warm_july_afternoon',
    category: 'location_lighting',
    subCategory: '1981 Warm Afternoon',
    label: '1981 Warm July Afternoon Light',
    promptClause:
      'warm dusty July 1981 Santa Amelia afternoon sunlight slanting across stucco plaster and worn oak floorboards',
    artistDescription:
      'Naturalistic 1981 working-class Southern California heat without glossy digital bloom.',
    blenderClause:
      'Warm 3800K directional sun lamp at 28-degree elevation casting sharp window frame shadows across floor grid.',
    authorityMode: 'blend_both',
  },
  {
    id: 'loc_nocturnal_indigo_1228am',
    category: 'location_lighting',
    subCategory: 'Nocturnal Indigo',
    label: '12:28 A.M. Nocturnal Indigo & Brass Lamp',
    promptClause:
      'quiet nocturnal 1981 indigo shadow lit softly by one warm bedside brass lamp and uncovered plaster wall outlets',
    artistDescription:
      'Creates intimate midnight stillness before and after Flight 245 without pitch-black muddiness.',
    blenderClause:
      'Cool 6500K ambient moonlight fill + single 2400K bedside lamp point light inside night bedroom greybox.',
    authorityMode: 'blend_both',
  },
  {
    id: 'loc_neon_or_northlight',
    category: 'location_lighting',
    subCategory: 'North-Light & Coastal',
    label: 'Cool North-Light / Coastal Glass',
    promptClause:
      'crisp overcast north-light studio sky and cool coastal ocean fog illuminating easels and timber rafters evenly',
    artistDescription:
      'Clean shadow-free north light for Valverde Life Drawing Studio and Palos Verdes campus exterior scenes.',
    blenderClause:
      'Large soft cool 5800K area portal along north window wall primitive casting diffused even studio shadows.',
    authorityMode: 'blend_both',
  },

  // Category 8: props_locks
  {
    id: 'prop_painterly_nongibberish_print',
    category: 'props_locks',
    subCategory: 'Print & Paper Lock',
    label: 'Blank / Non-Gibberish Print Lock',
    promptClause:
      'blank cream paper surfaces, notebooks, folders, and signage rendered with clean painterly tonal marks and zero legible printed letters',
    artistDescription:
      'Stops Flow from hallucinating scrambled AI gibberish text on letters, newspapers, or chalkboards.',
    blenderClause:
      'Flat cream rectangular sheet primitive marked paper_prop_blank with clean UV bounding rectangle.',
    authorityMode: 'blend_both',
  },
  {
    id: 'prop_single_plush_retained',
    category: 'props_locks',
    subCategory: 'Tactile Hero Props',
    label: 'Single Retained Hand-Prop Trajectory',
    promptClause:
      'single hero prop stays continuously gripped cleanly in hand through the closing frame with natural physical weight',
    artistDescription:
      'Prevents objects from duplicating into two copies or snapping back onto the table at frame 350.',
    blenderClause:
      'Prop cube parent-constrained cleanly to hand IK socket bone from F001 through F360.',
    authorityMode: 'blend_both',
  },

  // Category 9: audio_dialogue
  {
    id: 'audio_vo_closed_lip_repose',
    category: 'audio_dialogue',
    subCategory: 'Off-Screen V.O.',
    label: 'Off-Screen (V.O.) - Closed-Lip Repose',
    promptClause:
      'Visible character keeps lips completely closed in silent physical repose while inner narration plays on editorial A2; diegetic room tone only',
    artistDescription:
      'Critical rule: Flow must generate silence and closed lips on (V.O.) shots so Premiere handles the narrator stem cleanly.',
    blenderClause:
      'Jaw bone locked neutral closed at 0.0 deg rotation across F001..F360; audio lane marked A2_VO_MARKER.',
    authorityMode: 'blend_both',
  },
  {
    id: 'audio_onscreen_quote_free',
    category: 'audio_dialogue',
    subCategory: 'On-Screen Spoken',
    label: 'On-Screen Spoken (Quote-Free Flow)',
    promptClause:
      'diegetic room tone and subtle foley only, zero musical score, clear natural 1.0x spoken delivery without quotation marks',
    artistDescription:
      'Strips quotation marks and keeps spoken words inside 12s-15s comfort limits so mouth sync stays clean.',
    blenderClause:
      'Character jaw bone opens cleanly across spoken dialogue window inside F024..F324; lane marked A1_LIPSYNC.',
    authorityMode: 'blend_both',
  },
  {
    id: 'audio_silent_foley_only',
    category: 'audio_dialogue',
    subCategory: 'Room Tone & Foley',
    label: 'Pure Silent Room Tone & Foley',
    promptClause:
      'diegetic natural room tone and subtle physical foley only with silent relaxed closed lips and zero background score',
    artistDescription:
      'Gives pure emotional silence room to breathe with authentic chair creak, footsteps, or wind.',
    blenderClause:
      'Neutral closed jaw rig across all frames; editorial audio lane marked A3_FOLEY_ROOMTONE.',
    authorityMode: 'blend_both',
  },

  // Category 10: previz_3d
  {
    id: 'previz_greybox_mannequin_default',
    category: 'previz_3d',
    subCategory: 'Greybox Shell',
    label: 'Standard Greybox Shell + Mannequin Rig',
    promptClause:
      'clean architectural room blocking and clear human path from start mark to resting mark',
    artistDescription:
      'Default Blender greybox stage: minimal walls, floor scale grid, bounding furniture boxes, and simple humanoid armatures.',
    blenderClause:
      'Low-poly greybox 4-wall room shell (scale 1m grid), primitive furniture boxes, and clean humanoid mannequin armature.',
    authorityMode: 'blend_both',
  },
  {
    id: 'previz_higgsfield_phone_track',
    category: 'previz_3d',
    subCategory: 'Higgsfield Phone Track',
    label: 'Higgsfield Phone-Tracked Camera',
    promptClause:
      'organic eye-level camera poise locked to clear subject sightlines',
    artistDescription:
      'Exports natural subtle handheld breathing micro-motion and clean Higgsfield 3D camera path keyframes.',
    blenderClause:
      'Higgsfield phone-tracked camera path with gentle 2mm handheld breathing noise on Z/pitch and 24fps keyframe baking.',
    authorityMode: 'blend_both',
    blenderCameraRig: 'handheld_phone_track',
  },
  {
    id: 'previz_tripod_prime_grid',
    category: 'previz_3d',
    subCategory: '24fps Armature Rig',
    label: 'Tripod-Locked 24fps Keyframe Grid',
    promptClause:
      'disciplined three-stage motion arc settling cleanly at frame 360',
    artistDescription:
      'Locks camera position to floor tripod markers while animating exact F001 -> F180 -> F360 character transforms.',
    blenderClause:
      'Stationary tripod camera rig at fixed focal mm; character armature transforms keyed at F001, F180, and F360.',
    authorityMode: 'blend_both',
    blenderCameraRig: 'tripod_locked',
  },
];

export function filmDisciplineToBubble(spec: FilmDisciplineSpec): PromptBubble {
  return {
    id: `film_${spec.id}`,
    category: 'film_discipline',
    subCategory:
      spec.group === 'global_baseline'
        ? 'Global Baseline (5)'
        : spec.group === 'grief_family_animals_memory'
          ? 'Grief, Family & Memory (8)'
          : 'Momentum, V.O. & 1980s Youth (11)',
    label: spec.filmTitleYear,
    promptClause: spec.flowVisualTranslation,
    artistDescription: spec.whyDiscipline,
    blenderClause: spec.blenderCameraTranslation,
    authorityMode: 'blend_both',
    filmDisciplineId: spec.id,
    blenderFocalMm: spec.blenderFocalMm,
    blenderCameraRig: spec.blenderRigMode,
    sceneNumbers: spec.sceneHints,
  };
}

export const ALL_CATALOG_BUBBLES: ReadonlyArray<PromptBubble> = [
  ...BASE_CATALOG_BUBBLES,
  ...FILM_DISCIPLINE_REGISTRY.map(filmDisciplineToBubble),
];

export function getBubblesByCategory(category: BubbleCategoryId): PromptBubble[] {
  return ALL_CATALOG_BUBBLES.filter((b) => b.category === category);
}

export function getSubCategoriesForCategory(category: BubbleCategoryId): string[] {
  const meta = BUBBLE_CATEGORIES_META.find((c) => c.id === category);
  if (meta) return [...meta.subCategories];
  return [];
}

export function findFilmDiscipline(id: string): FilmDisciplineSpec | undefined {
  return FILM_DISCIPLINE_REGISTRY.find((f) => f.id === id);
}

/**
 * Generates an editable "+ Other / Custom..." bubble template in any category,
 * sub-category, or the root wildcard menu (wildcard_custom).
 */
export function createCustomBubbleTemplate(
  category: BubbleCategoryId,
  subCategory?: string,
  overrides: Partial<PromptBubble> = {},
): PromptBubble {
  const meta = BUBBLE_CATEGORIES_META.find((c) => c.id === category);
  const resolvedSub = subCategory || meta?.subCategories[0] || 'Custom';
  const uid =
    overrides.id ??
    `custom_${category}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const customTitle = (overrides.customTitle ?? overrides.label ?? 'Custom Director Note').trim();

  const cleanShortLabel = (meta?.shortLabel ?? 'director').replace(/^custom\s+/i, '');

  return {
    id: uid,
    category,
    subCategory: resolvedSub,
    label: customTitle,
    customTitle,
    promptClause:
      overrides.promptClause ??
      `Custom ${cleanShortLabel} visual lock for this shot`,
    artistDescription:
      overrides.artistDescription ??
      `Plain-English artist guidance explaining why this custom ${cleanShortLabel.toLowerCase()} bubble fits the scene.`,
    blenderClause:
      overrides.blenderClause ??
      `3D previz proxy constraint reflecting ${customTitle} in greybox room blocking.`,
    authorityMode: overrides.authorityMode ?? 'blend_both',
    isCustomOther: true,
    handleRef: overrides.handleRef,
    sceneNumbers: overrides.sceneNumbers,
    blenderFocalMm: overrides.blenderFocalMm,
    blenderCameraRig: overrides.blenderCameraRig,
  };
}

/**
 * Automatically selects 1-2 curated stylistic film disciplines for any scene based on
 * sceneNumber hints, pacing mode, slugline, and prose keywords.
 */
export function matchFilmDisciplinesForScene(params: {
  sceneNumber: number;
  slugline: string;
  era: string;
  combinedText: string;
  pacingMode?: string;
}): FilmDisciplineSpec[] {
  const { sceneNumber, slugline, era, combinedText, pacingMode } = params;
  const hay = `${slugline} ${era} ${combinedText}`.toLowerCase();

  const scored = FILM_DISCIPLINE_REGISTRY.map((spec) => {
    let score = 0;
    if (spec.sceneHints.includes(sceneNumber)) {
      score += 6;
    }
    for (const kw of spec.keywords) {
      if (hay.includes(kw.toLowerCase())) {
        score += 2;
      }
    }
    if (
      pacingMode === 'CONTEMPLATIVE_HOLD' &&
      spec.group === 'grief_family_animals_memory'
    ) {
      score += 2;
    }
    if (
      (pacingMode === 'SPREE_MONTAGE' || pacingMode === 'CRISIS_MONTAGE') &&
      spec.group === 'momentum_vo_youth_irony'
    ) {
      score += 2;
    }
    return { spec, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return [FILM_DISCIPLINE_REGISTRY[0], FILM_DISCIPLINE_REGISTRY[2]];
  }
  return scored.slice(0, 2).map((s) => s.spec);
}
