// SPDX-License-Identifier: Apache-2.0
/**
 * Pure TypeScript ArtCraft, `storytold/craft-libs` & Google Flow Stage-to-4K Production Engine.
 * Zero `"three"` imports, zero React imports, zero external workflow JSONs, and zero music/SFX/foley generation.
 *
 * Enforces the Two Ironclad Filmmaker Program Rules across all 135 scenes (1,914 cuts):
 * 1. `PURE_VIDEO_AND_DRY_DIALOGUE_ONLY`: Zero music, zero score, zero sound effects (SFX),
 *    zero room tone, and zero diegetic foley anywhere in prompts, directory paths, or audio stems.
 * 2. `FRAMES_SINGLE_SHOT_LOCK` vs `FRAMES_TWO_SHOT_TRANSITION_BRIDGE`: Every standalone shot executes
 *    one single clean beat from `Image 1 = StageRef.png`. Multi-beat sequence composition (`Image 1` + `Image 2`)
 *    is permitted ONLY across the 48 validated two-shot natural doorway/threshold transitions (or user-validated
 *    natural room/zone/scene crossings).
 */

import {
  buildCanonicalDryDialogueStemRelPath,
  buildCanonicalPlateRelPath,
  buildCanonicalStageRefRelPath,
  buildCanonicalTakeMediaRelPaths,
  buildDeterministicPkzipBytes,
  craftSafeFileName,
  encodeMinimalPlaceholderPngBytes,
  type DeterministicPkzipEntryInput,
} from '../craftNaming';
import {
  parseShotStageFrameFilename,
  type ParsedShotStageFrameFilename,
} from '../../services/plateAutoMatcher';
import type {
  ArtCraftShotProductionSpec,
  EnvironmentLineageNode,
  FlowAssignedVoiceLockRecord,
  FlowVideoInputMode,
  StageFrameApprovalTier,
  StageLocationLayoutSpec,
  TwoShotNaturalTransitionBridge,
} from './stageTypes';

export { parseShotStageFrameFilename, type ParsedShotStageFrameFilename };

function parseShotCodeNumbers(shotId: string): { sceneNumber: number; shotNumber: number } {
  const m = /^SC(\d{1,4})_SH(\d{1,3})$/i.exec(shotId.trim());
  if (!m) {
    return { sceneNumber: 1, shotNumber: 1 };
  }
  return {
    sceneNumber: Number.parseInt(m[1]!, 10),
    shotNumber: Number.parseInt(m[2]!, 10),
  };
}

function makeBridge(
  bridgeId: string,
  scope: 'intra_scene' | 'cross_scene',
  departureShotId: string,
  arrivalShotId: string,
  departureLocationZoneKey: string,
  arrivalLocationZoneKey: string,
  naturalThresholdPortalLabel: string,
  departureActionBeat: string,
  arrivalActionBeat: string,
): TwoShotNaturalTransitionBridge {
  const dep = parseShotCodeNumbers(departureShotId);
  const arr = parseShotCodeNumbers(arrivalShotId);
  return {
    bridgeId,
    scope,
    departureShotId,
    departureSceneNumber: dep.sceneNumber,
    departureShotNumber: dep.shotNumber,
    departureLocationZoneKey,
    departureStageRefRelPath: buildCanonicalStageRefRelPath(dep.sceneNumber, dep.shotNumber, 'start'),
    departureActionBeat,
    arrivalShotId,
    arrivalSceneNumber: arr.sceneNumber,
    arrivalShotNumber: arr.shotNumber,
    arrivalLocationZoneKey,
    arrivalStageRefRelPath: buildCanonicalStageRefRelPath(arr.sceneNumber, arr.shotNumber, 'start'),
    arrivalActionBeat,
    naturalThresholdPortalLabel,
  };
}

/**
 * Complete 135-Scene Two-Shot Natural Doorway & Threshold Transition Registry (`TB_01`..`TB_48`):
 * - `48` validated two-shot bridges (`19` intra-scene room/portal crossings + `29` cross-scene continuous thresholds = `96` bridged cuts / `5.0%` of 1,914 cuts).
 * - Remaining `1,818` cuts (`95.0%`) remain strictly locked to `FRAMES_SINGLE_SHOT_LOCK`.
 */
export const CANONICAL_135_SCENE_THRESHOLD_BRIDGES: readonly TwoShotNaturalTransitionBridge[] = [
  // Act I — Santa Amelia, July Departure, Midnight Crash & Morning Aftermath (SC001–SC027 · 14 Bridges)
  makeBridge(
    'TB_01',
    'intra_scene',
    'SC001_SH12',
    'SC001_SH13',
    'fh_parents_bedroom',
    'fh_hallway_threshold',
    "Parents' bedroom open oak doorway onto polished Flores hallway floor",
    'Irene calls down the hall beside the crocheted bedspread as the Flores calico cat pads to the open oak doorway.',
    'Calico cat crosses smoothly over the oak doorway sill out onto the sunlit Flores hallway floorboards.',
  ),
  makeBridge(
    'TB_02',
    'intra_scene',
    'SC001_SH14',
    'SC001_SH15',
    'fh_hallway_threshold',
    'fh_sisters_bedroom',
    "Sisters' bedroom open wooden doorway off the Flores House hallway",
    'Lorene pretend-flies goggled Aviator Snoopy along the Flores hallway and steps through the open bedroom doorway.',
    "Lorene holding Aviator Snoopy emerges continuously into the sisters' twin-bed room beside Esperanza's open red suitcase.",
  ),
  makeBridge(
    'TB_03',
    'intra_scene',
    'SC003_SH01',
    'SC003_SH02',
    'fh_hallway_sisters',
    'fh_freddie_bedroom',
    "Freddie's open wooden bedroom doorway from the Flores hallway",
    'Irene approaches down the hallway in her navy Sunday travel suit carrying a pharmacy paper bag and rosary purse.',
    "Irene marches crisply across the bedroom doorway threshold toward watchless Freddie's nightstand.",
  ),
  makeBridge(
    'TB_04',
    'cross_scene',
    'SC003_SH13',
    'SC004_SH01',
    'fh_freddie_bedroom',
    'fh_hallway_sisters',
    "Freddie's bedroom doorway out into the Flores hallway and sisters' open doorway",
    "Irene steps briskly out of Freddie's bedroom doorway as watchless Freddie follows into the hall holding his tea mug.",
    "Freddie arrives in the open sisters' bedroom doorway along the hallway as Esperanza wrestles the overstuffed suitcase.",
  ),
  makeBridge(
    'TB_05',
    'cross_scene',
    'SC004_SH13',
    'SC005_SH01',
    'fh_hallway_sisters',
    'fh_living_porch_drive',
    'Flores House front hallway and wooden screen door onto the concrete porch stoop',
    "After Lorene tugs his sleeve, watchless Freddie steps back out of the sisters' doorway down the front hall toward the screen door.",
    'Freddie steps out onto the sunlit concrete stoop overlooking Jose by the raised hood of the green 1969 Oldsmobile Cutlass.',
  ),
  makeBridge(
    'TB_06',
    'cross_scene',
    'SC005_SH13',
    'SC006_SH02',
    'fh_living_porch_drive',
    'fh_kitchen',
    'Flores House side wooden screen door into the family kitchen',
    'Jose lowers the Oldsmobile steel hood, wipes his hands on a shop rag, and gestures watchless Freddie through the kitchen screen door.',
    "Freddie and Jose step across the kitchen doorway threshold toward the scarred oak table and armed Captain's Chair.",
  ),
  makeBridge(
    'TB_07',
    'cross_scene',
    'SC010_SH13',
    'SC011_SH01',
    'fh_kitchen',
    'fh_living_porch_drive',
    'Flores House front interior doorway onto the purple-dusk Maple Street porch',
    "Having left the spare Oldsmobile keys on the oak table, Jose squeezes watchless Freddie's neck and leads him toward the front door.",
    "The Flores family steps out onto the purple-dusk front porch and sidewalk beside the neighbor's waiting station wagon.",
  ),
  makeBridge(
    'TB_08',
    'intra_scene',
    'SC012_SH16',
    'SC012_SH17',
    'lax_terminal2_gate14_concourse',
    'lax_flight245_jetway_corridor',
    'LAX Terminal 2 Gate Fourteen boarding portal into the enclosed jetway corridor',
    "Jose taps his thumb twice over Irene's knuckles at the Gate Fourteen podium as the family turns into the open jetway doorway.",
    'Jose, Irene, Esperanza, and Lorene walk together across the boarding threshold down the sloped Flight 245 jetway corridor.',
  ),
  makeBridge(
    'TB_09',
    'cross_scene',
    'SC016_SH17',
    'SC017_SH02',
    'fh_freddie_bedroom',
    'fh_hallway_sisters',
    "Freddie's dark bedroom doorway into the unlit plaster hallway",
    'Chalk-pale watchless Freddie twists the 13-inch television knob dark and rises barefoot toward his open bedroom doorway.',
    'Barefoot Freddie steps across the dark bedroom threshold into the plaster hallway beside the rotary telephone table.',
  ),
  makeBridge(
    'TB_10',
    'cross_scene',
    'SC017_SH18',
    'SC018_SH02',
    'fh_hallway_sisters',
    'fh_kitchen',
    'Dark Flores hallway archway into the fluorescent-lit family kitchen',
    'Lowering the black rotary telephone receiver in stunned silence, watchless Freddie walks down the dark hallway toward the kitchen arch.',
    "Freddie crosses the kitchen threshold as overhead fluorescent light illuminates Jose's empty armed Captain's Chair.",
  ),
  makeBridge(
    'TB_11',
    'cross_scene',
    'SC018_SH13',
    'SC019_SH01',
    'fh_kitchen',
    'fh_sisters_bedroom',
    "Kitchen doorway down the night hallway into the sisters' twin-bed bedroom doorway",
    'Leaving the milk and coffee cake untouched, watchless Freddie pushes back his chair and walks out the kitchen doorway.',
    "Freddie steps onto the sisters' bedroom doorway threshold and flips the wall switch on over the empty twin beds.",
  ),
  makeBridge(
    'TB_12',
    'cross_scene',
    'SC019_SH10',
    'SC020_SH01',
    'fh_sisters_bedroom',
    'fh_parents_bedroom',
    "Sisters' open bedroom doorway across the narrow hall into the parents' dark bedroom doorway",
    "Stopping half an inch short of Lorene's plush doll, watchless Freddie steps backward out the sisters' doorway into the hall.",
    "Freddie turns across the narrow hallway and crosses the parents' bedroom threshold before the streetlight-lit crocheted bedspread.",
  ),
  makeBridge(
    'TB_13',
    'cross_scene',
    'SC021_SH10',
    'SC022_SH01',
    'fh_parents_bedroom',
    'fh_hallway_bathroom',
    "Parents' sunlit bedroom doorway across the hall into the tiled Flores bathroom doorway",
    "Rising in his undershirt from his parents' morning-lit bedspread, watchless Freddie steps slowly out the bedroom door.",
    'Freddie crosses the tiled bathroom doorway threshold and halts before the porcelain sink and medicine-cabinet mirror.',
  ),
  makeBridge(
    'TB_14',
    'cross_scene',
    'SC022_SH14',
    'SC023_SH02',
    'fh_hallway_bathroom',
    'fh_kitchen',
    'Flores hallway archway into the morning-lit family kitchen',
    'Dressed in clean jeans and white tee, watchless Freddie steps out of the hallway bathroom toward the ringing kitchen wall phone.',
    'Freddie strides across the kitchen doorway threshold past the oak table toward the wall telephone.',
  ),

  // Act IIA — Probate, Corvette Spree, Harbour House Arrival & North-Light Studio (SC028–SC072 · 14 Bridges)
  makeBridge(
    'TB_15',
    'intra_scene',
    'SC032_SH01',
    'SC032_SH02',
    'fh_front_entry_vestibule',
    'fh_living_porch_drive',
    'Flores House linoleum front-entry vestibule archway into the living room',
    'Freddie wearing his scratched wristwatch scoops rubber-banded mail bundles off the entryway linoleum past closed bedroom doors.',
    'Carrying the mail stack, Freddie crosses the vestibule archway onto the living-room rug beside the grocery carton.',
  ),
  makeBridge(
    'TB_16',
    'cross_scene',
    'SC036_SH10',
    'SC037_SH01',
    'grober_chevrolet_lot_ext',
    'grober_chevrolet_showroom_int',
    'Grober Chevrolet chrome-and-plate-glass showroom entrance doors',
    "After parking Jose's green Oldsmobile under snapping dealership pennants, Freddie wearing his wristwatch pushes open the glass showroom door.",
    'Freddie steps onto waxed terrazzo inside the showroom and stops dead before the canary-yellow 1981 Corvette Stingray.',
  ),
  makeBridge(
    'TB_17',
    'cross_scene',
    'SC038_SH22',
    'SC039_SH01',
    'grober_chevrolet_showroom_int',
    'harbor_blvd_apron_ext',
    'Grober Chevrolet wide open glass service-and-showroom rollout bay onto the Harbor Boulevard apron',
    'With Andy Grober seated in the red leather passenger bucket, Freddie wearing his wristwatch eases the yellow Corvette toward the open bay.',
    'The canary-yellow Corvette accelerates smoothly across the dealership apron threshold out into Harbor Boulevard sunlight.',
  ),
  makeBridge(
    'TB_18',
    'intra_scene',
    'SC042_SH01',
    'SC042_SH02',
    'cortez_fitting_alcove',
    'cortez_menswear_sales_floor',
    "Cortez Men's Wear heavy fabric fitting-booth curtain onto the mirrored sales floor",
    'Behind chrome racks of Qiana shirts, Freddie draws back the heavy fitting-room curtain.',
    'Freddie steps across the curtain threshold onto the mirrored sales floor in glossy electric-blue Qiana and stacked heels.',
  ),
  makeBridge(
    'TB_19',
    'intra_scene',
    'SC046_SH01',
    'SC046_SH02',
    'fh_living_room_int',
    'fh_living_porch_drive',
    'Flores House wooden front door and mesh screen door onto the concrete porch',
    'In white athletic socks inside the entry, Freddie wearing his wristwatch unlatches and pushes open the wooden front screen door.',
    'Freddie steps across the front-door sill onto the concrete porch facing sweating George Fleischer and the parked yellow Corvette.',
  ),
  makeBridge(
    'TB_20',
    'intra_scene',
    'SC049_SH02',
    'SC049_SH03',
    'palos_verdes_approach_road',
    'valverde_gates_quad',
    'Valverde Academy carved stone main entrance archway past the parked black limousine',
    "Freddie pilots the canary-yellow Corvette up the eucalyptus drive toward Valverde Academy's carved stone gatehouse arch.",
    'The yellow Corvette glides across the stone archway threshold onto the manicured inner campus drive as students stop mid-stride.',
  ),
  makeBridge(
    'TB_21',
    'cross_scene',
    'SC050_SH18',
    'SC051_SH02',
    'valverde_schuler_private_office',
    'valverde_admin_reception_lobby',
    "Dean Allen Schuler's heavy panelled oak office door into the sunlit Administration reception lobby",
    "Rising from the unpadded chair with his Room 208 slip, Freddie wearing his wristwatch pulls open Dean Schuler's panelled oak door.",
    "Freddie steps out across the office threshold into the sunlit reception lobby toward the secretary's counter.",
  ),
  makeBridge(
    'TB_22',
    'intra_scene',
    'SC052_SH01',
    'SC052_SH02',
    'valverde_dorm_walkway_ext',
    'harbour_house_common',
    'Harbour House heavy cedar-and-leaded-glass lodge front entrance doors',
    'Freddie wearing his wristwatch lugs two Sears Hardshell suitcases up the stone steps and shoulders open the cedar lodge door.',
    "Freddie crosses the heavy entrance threshold into the cedar-and-glass Harbour House foyer past Lenny's fireplace chair.",
  ),
  makeBridge(
    'TB_23',
    'cross_scene',
    'SC052_SH17',
    'SC053_SH02',
    'harbour_house_common',
    'harbour_house_208',
    'Upstairs Harbour House corridor oak doorway into split Dorm Room 208',
    'Carrying both Sears suitcases behind Mrs. Hargrove up from the foyer, Freddie reaches the open oak doorway of Room 208.',
    "Freddie crosses the Room 208 doorway threshold taking in the bare left bed beside Roddie's alpaca-and-rosewood half.",
  ),
  makeBridge(
    'TB_24',
    'cross_scene',
    'SC053_SH17',
    'SC054_SH02',
    'harbour_house_208',
    'harbour_house_204',
    "Room 208 doorway across the upstairs corridor through the tin Keep-Out door of Lenny's Room 204",
    'Rising off the floor at 6\'4" Lenny\'s knock, Freddie wearing his wristwatch steps out of Room 208 into the corridor beside Lenny.',
    'Lenny guides Freddie across the tin-signed doorway threshold into laundry-piled Room 204 beside the Bach bust and modular Moog.',
  ),
  makeBridge(
    'TB_25',
    'cross_scene',
    'SC059_SH10',
    'SC060_SH02',
    'valverde_gates_quad',
    'valverde_life_studio',
    'Modernist cedar-and-glass Arts Building double studio entrance doors',
    'Clutching his portfolio pad and charcoal tin across the courtyard flagstones, Freddie wearing his wristwatch pushes open the studio doors.',
    'Freddie steps across the doorway threshold into thirty-foot north daylight flooding twenty easels and the central model dais.',
  ),
  makeBridge(
    'TB_26',
    'intra_scene',
    'SC065_SH01',
    'SC065_SH02',
    'harbour_house_upstairs_corridor',
    'harbour_house_204',
    'Harbour House upstairs corridor doorway into newly vacuumed Room 204',
    "Carrying math textbooks down the upstairs dorm corridor, Freddie wearing his wristwatch reaches Lenny's open Room 204 door.",
    'Freddie steps onto the Room 204 doorway threshold and freezes seeing every inch of floor vacuumed bare for an easel.',
  ),
  makeBridge(
    'TB_27',
    'cross_scene',
    'SC067_SH13',
    'SC068_SH02',
    'valverde_seminar_classroom',
    'valverde_humanities_corridor',
    'Comparative Government oak seminar doorway into the marble-bust Humanities corridor',
    'Gathering his seminar notebook at dismissal, Freddie wearing his wristwatch walks toward the open oak classroom doorway.',
    'Freddie steps out across the classroom threshold into the sunlit Humanities corridor as Roddie intercepts his path.',
  ),
  makeBridge(
    'TB_28',
    'cross_scene',
    'SC069_SH17',
    'SC070_SH01',
    'levinson_pavilion_parquet_hall',
    'levinson_ocean_terrace_ext',
    'Levinson Pavilion tall glass French doors out onto the stone Palos Verdes ocean terrace',
    'Stepping off the lantern-lit parquet dance floor, Natalie and Freddie push through the tall glass French terrace doors.',
    'Freddie and Natalie emerge onto the stone ocean balustrade terrace above moonlit Palos Verdes surf mist.',
  ),

  // Act IIB — Rodeo Drive, Bel-Air 1977 Memory, LACMA, Thanksgiving & Unbowed Walkout (SC073–SC108 · 14 Bridges)
  makeBridge(
    'TB_29',
    'cross_scene',
    'SC073_SH10',
    'SC074_SH01',
    'beverly_hills_rodeo_sidewalk',
    'signor_guidos_salon_int',
    "Signor Guido's brass-and-plate-glass Rodeo Drive salon entrance door",
    "Stepping onto the palm-lined Rodeo Drive sidewalk from the yellow Corvette, Freddie follows sandal-clad Lenny through Guido's glass door.",
    'Lenny and Freddie cross onto white marble salon tile as Italian stylists surround the central styling chair.',
  ),
  makeBridge(
    'TB_30',
    'intra_scene',
    'SC078_SH01',
    'SC078_SH02',
    'bel_air_harry_study',
    'bel_air_travertine_stair_foyer',
    'Rosenfeld Bel-Air mahogany study doorway onto the lower staircase and travertine foyer',
    "Sixteen-year-old Lenny retreats quietly from phone-busy Harry's rain-streaked study doorway into the hall.",
    'Lenny steps onto the bottom foyer stair threshold under silent red-and-amber paramedic strobes pulsing across wet travertine.',
  ),
  makeBridge(
    'TB_31',
    'intra_scene',
    'SC079_SH01',
    'SC079_SH02',
    'bel_air_dining_hall',
    'bel_air_six_car_garage',
    'Interior service door connecting the Bel-Air dining corridor to the six-car concrete garage',
    'Backing silently away from dinner laughter in the Bel-Air dining hall, sixteen-year-old Lenny slips through the interior garage door.',
    "Lenny steps onto the concrete six-car garage floor tearing off his silk tie beside Harry's silver Jaguar XJS V12.",
  ),
  makeBridge(
    'TB_32',
    'intra_scene',
    'SC081_SH12',
    'SC081_SH13',
    'westwood_clinic_room_doorjamb',
    'westwood_clinic_elevator_corridor',
    'Westwood psychiatric room wired-glass doorjamb down the linoleum corridor to the steel elevator alcove',
    "Unseen outside Lenny's wired-glass room door, Harry Rosenfeld straightens his Charvet tie and hands back the signed commitment clipboard.",
    'Harry turns from the observation doorjamb and walks steadily down the fluorescent corridor into the waiting elevator alcove.',
  ),
  makeBridge(
    'TB_33',
    'intra_scene',
    'SC086_SH04',
    'SC086_SH05',
    'lacma_modern_travertine_gallery',
    'lacma_latin_american_rivera_gallery',
    'Tall travertine museum portal arch from the minimalist white gallery into the Latin American room',
    "Sharing a quiet grin beside the white-on-white canvas, Natalie tugs Freddie's sleeve toward the tall travertine gallery archway.",
    "Natalie and Freddie step through the archway threshold and halt in silent awe before Diego Rivera's quarrymen mural canvas.",
  ),
  makeBridge(
    'TB_34',
    'intra_scene',
    'SC092_SH01',
    'SC092_SH02',
    'valverde_arts_glazed_corridor',
    'valverde_life_studio',
    'Glazed interior Arts corridor door into the rain-streaked north-light Life Drawing Studio',
    "Carrying warm cups down the glazed Arts corridor, Natalie pushes open the studio door toward Freddie's easel.",
    "Natalie crosses the studio doorway threshold to kiss Freddie's charcoal-smudged knuckles beside the tall corridor glass.",
  ),
  makeBridge(
    'TB_35',
    'intra_scene',
    'SC095_SH01',
    'SC095_SH02',
    'harbour_house_upstairs_corridor',
    'harbour_house_208',
    'Harbour House upstairs corridor oak door into Room 208',
    "Hurrying up the night corridor from the misty Brice walkway, raw-eyed Freddie wearing his wristwatch pushes open Room 208's door.",
    'Freddie bursts across the Room 208 doorway threshold finding Roddie on the phone beside his open leather Hartmann suitcase.',
  ),
  makeBridge(
    'TB_36',
    'cross_scene',
    'SC097_SH13',
    'SC098_SH02',
    'harbour_house_208',
    'harbour_house_204',
    "Deserted Thanksgiving corridor from Room 208 through the ajar oak door of Lenny's Room 204",
    "Holding his curved-tower Bristol-board sketch in the deserted corridor, Freddie wearing his wristwatch eases open Room 204's door.",
    'Freddie steps across the Room 204 doorway threshold as headphone-wearing Lenny turns from his Moog keyboards.',
  ),
  makeBridge(
    'TB_37',
    'intra_scene',
    'SC099_SH09',
    'SC099_SH10',
    'palacio_castillo_mahogany_study',
    'palacio_night_stone_balcony',
    "Tall shuttered French doors of Generalissimo Castillo's study out onto the stone palace balcony",
    "Silenced by his father's raised finger over the Valverde class-rank telex, humiliated Roddie turns toward the open study shutters.",
    'Roddie steps across the shuttered threshold onto the night stone balcony turning the diplomatic-valise brass key in his fingers.',
  ),
  makeBridge(
    'TB_38',
    'cross_scene',
    'SC100_SH18',
    'SC101_SH02',
    'fh_living_porch_drive',
    'fh_kitchen',
    'Flores House unchained front door and hallway arch into the warm family kitchen',
    'Unhooking the brass door chain in bathrobe and hairnet on the night porch, tiny Mrs. Fernandez ushers Freddie and Lenny inside.',
    'Freddie and 6\'4" Lenny cross the kitchen doorway threshold toward steaming turkey plates and Jose\'s empty Captain\'s Chair.',
  ),
  makeBridge(
    'TB_39',
    'cross_scene',
    'SC103_SH13',
    'SC104_SH02',
    'valverde_admin_schuler',
    'harbour_house_208',
    'Harbour House upstairs corridor doorway into raided Dorm Room 208',
    'Walking calmly ahead of Mr. Cassidy and Campus Security from the standings corridor, Freddie wearing his wristwatch reaches Room 208.',
    'Freddie steps across the open Room 208 doorway threshold facing Schuler, Roddie, pale Mrs. Hargrove, and his flipped mattress.',
  ),
  makeBridge(
    'TB_40',
    'cross_scene',
    'SC104_SH17',
    'SC105_SH02',
    'harbour_house_208',
    'harbour_house_common',
    'Room 208 open doorway across the upstairs landing onto the Harbour House cedar stairway',
    "Refusing Schuler's mitigation offer with Wilfredo's iron dignity, Freddie walks empty-handed straight out the open Room 208 door.",
    "Freddie crosses onto the cedar stairway descending steady into the foyer as Lenny's sandals clatter down behind him.",
  ),
  makeBridge(
    'TB_41',
    'cross_scene',
    'SC105_SH13',
    'SC106_SH01',
    'harbour_house_common',
    'valverde_gates_quad',
    'Harbour House heavy cedar-and-glass front doors out onto the sunlit dormitory parking lot',
    "Stepping back from Lenny's fierce hug at the foot of the cedar stairs, Freddie pushes open the heavy front lodge door.",
    'Freddie emerges empty-handed into bright coastal sun across the parking lot toward the canary-yellow Corvette.',
  ),
  makeBridge(
    'TB_42',
    'intra_scene',
    'SC107_SH04',
    'SC107_SH05',
    'fh_wooden_garage_int',
    'fh_freddie_bedroom',
    "Flores House interior side door from the wooden garage into Freddie's bedroom hallway",
    'Shutting the wooden garage door over the yellow Corvette, Freddie steps through the interior house door shedding his suede jacket.',
    "Changed into barrio plaid flannel and khakis, Freddie crosses his bedroom doorway strapping Callen's scratched watch onto his wrist.",
  ),

  // Act III — 1974 Kitchen Memory, Captain's Chair, Galactic 30th Floor & Greenwich Village (SC109–SC135 · 6 Bridges)
  makeBridge(
    'TB_43',
    'intra_scene',
    'SC113_SH01',
    'SC113_SH02',
    'fh_dark_night_hallway_1974',
    'fh_kitchen',
    'Dark 1974 sleeping hallway doorway framing the yellow stove-bulb glow of the Flores kitchen',
    'Ten-year-old barefoot Freddie pads quietly down the dark 1974 hallway toward the warm slit of yellow kitchen light.',
    'Young Freddie halts unseen on the kitchen doorway threshold watching Jose fasten his school drawing onto the Frigidaire with a magnet.',
  ),
  makeBridge(
    'TB_44',
    'cross_scene',
    'SC117_SH10',
    'SC118_SH02',
    'fh_front_porch_ext',
    'fh_living_room_int',
    'Flores House concrete porch steps and wooden front door into the living room',
    "Looking past Callen's Lincoln Town Car and the silver Porsche Targa, Freddie climbs his porch steps and pushes open the front door.",
    'Freddie crosses the living-room threshold as Natalie sprints from the kitchen archway into his arms before Callen and Lenny.',
  ),
  makeBridge(
    'TB_45',
    'cross_scene',
    'SC119_SH17',
    'SC120_SH02',
    'fh_living_porch_drive',
    'fh_kitchen',
    'Flores House interior archway from the evening living room into the fluorescent-lit family kitchen',
    "Answering Callen's request for a private word, Freddie leads Callen from the living-room rug toward the kitchen archway.",
    "Freddie and Callen cross the kitchen threshold as Freddie pours Jose's Canadian Club and claims the armed wooden Captain's Chair.",
  ),
  makeBridge(
    'TB_46',
    'cross_scene',
    'SC120_SH22',
    'SC121_SH01',
    'fh_kitchen',
    'fh_living_porch_drive',
    'Flores House kitchen archway back into the warm evening living room',
    "After Callen charges out the back alley door through press flashbulbs, Freddie rises from the Captain's Chair toward the kitchen arch.",
    'Freddie steps through the archway back into the living room facing waiting Natalie and Lenny as headlights sweep outside.',
  ),
  makeBridge(
    'TB_47',
    'cross_scene',
    'SC126_SH13',
    'SC127_SH02',
    'century_city_walnut_boardroom',
    'century_city_elevator_lobby',
    'Heavy double walnut boardroom doors out into the 30th-floor travertine executive elevator lobby',
    'Following the 60.9% proxy vote defeat, suited 21-year-old Lenny walks out through the heavy walnut boardroom doors ahead of Harry.',
    'Lenny and Harry cross onto the hushed travertine elevator lobby floor before the reflective bronze elevator doors.',
  ),
  makeBridge(
    'TB_48',
    'cross_scene',
    'SC131_SH10',
    'SC132_SH01',
    'bleecker_brownstone_stoop_ext',
    'greenwich_village_walkup_int',
    'Greenwich Village brownstone front stoop vestibule and third-floor walk-up apartment doorway',
    'Waving to the Bleecker Street domino players, 18-year-old Freddie carries his baguette and mail bundle up the brownstone stoop indoors.',
    "Freddie crosses his third-floor apartment doorway threshold into his whitewashed Greenwich Village walk-up beneath Wilfredo's portrait.",
  ),
];

const CANONICAL_DEPARTURE_INDEX = new Map<string, TwoShotNaturalTransitionBridge>();
const CANONICAL_ARRIVAL_INDEX = new Map<string, TwoShotNaturalTransitionBridge>();

for (const bridge of CANONICAL_135_SCENE_THRESHOLD_BRIDGES) {
  CANONICAL_DEPARTURE_INDEX.set(bridge.departureShotId.toUpperCase(), bridge);
  CANONICAL_ARRIVAL_INDEX.set(bridge.arrivalShotId.toUpperCase(), bridge);
}

/**
 * Looks up a canonical 135-scene threshold transition bridge where `shotId` is the departure shot (`Image 1`),
 * or optionally returns arrival membership metadata via `lookupCanonicalBibleTransitionRole`.
 */
export function lookupCanonicalBibleTransitionBridge(
  shotId: string,
): TwoShotNaturalTransitionBridge | null {
  if (!shotId) return null;
  return CANONICAL_DEPARTURE_INDEX.get(shotId.trim().toUpperCase()) ?? null;
}

export function lookupCanonicalBibleTransitionRole(shotId: string): {
  role: 'departure' | 'arrival';
  bridge: TwoShotNaturalTransitionBridge;
} | null {
  if (!shotId) return null;
  const upper = shotId.trim().toUpperCase();
  const dep = CANONICAL_DEPARTURE_INDEX.get(upper);
  if (dep) return { role: 'departure', bridge: dep };
  const arr = CANONICAL_ARRIVAL_INDEX.get(upper);
  if (arr) return { role: 'arrival', bridge: arr };
  return null;
}

export function seedCanonical135ThresholdBridgesMap(): Record<string, TwoShotNaturalTransitionBridge> {
  const out: Record<string, TwoShotNaturalTransitionBridge> = {};
  for (const bridge of CANONICAL_135_SCENE_THRESHOLD_BRIDGES) {
    out[bridge.departureShotId] = bridge;
  }
  return out;
}

// ============================================================================
// 1. `relatedTo` Parent-Child Environment Lineage Graph
// ============================================================================

const KNOWN_COMPOUND_LINEAGE_PARENTS: Readonly<
  Record<
    string,
    {
      parentKey: string;
      parentName: string;
      compoundFamilyName: string;
    }
  >
> = {
  fh_freddie_bedroom: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  valverde_gates_quad: {
    parentKey: 'valverde_gates_quad',
    parentName: 'Valverde Academy — Carved Stone Gates & Quad',
    compoundFamilyName: 'Valverde Academy & Harbour House',
  },
  santa_amelia_downtown: {
    parentKey: 'santa_amelia_downtown',
    parentName: 'Santa Amelia — Harbor Boulevard & Downtown Corridor',
    compoundFamilyName: 'Santa Amelia Barrio & Downtown',
  },
  tilda_mexico_city: {
    parentKey: 'tilda_mexico_city',
    parentName: 'Mexico City — Tilda Courtyard & Colonia Roma Street',
    compoundFamilyName: 'Mexico City & Ancestral Courtyard',
  },
  fh_hallway_sisters: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  fh_hallway_threshold: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  fh_sisters_bedroom: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  fh_parents_bedroom: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  fh_hallway_bathroom: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  fh_kitchen: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  fh_living_porch_drive: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  fh_living_room_int: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  fh_wooden_garage_int: {
    parentKey: 'fh_freddie_bedroom',
    parentName: "Flores House — Freddie's Bedroom",
    compoundFamilyName: 'Flores House Compound (Santa Amelia)',
  },
  harbour_house_208: {
    parentKey: 'harbour_house_common',
    parentName: 'Harbour House Dormitory — Common Lodge Foyer',
    compoundFamilyName: 'Valverde Academy & Harbour House',
  },
  harbour_house_204: {
    parentKey: 'harbour_house_common',
    parentName: 'Harbour House Dormitory — Common Lodge Foyer',
    compoundFamilyName: 'Valverde Academy & Harbour House',
  },
  harbour_house_common: {
    parentKey: 'valverde_gates_quad',
    parentName: 'Valverde Academy — Carved Stone Gates & Quad',
    compoundFamilyName: 'Valverde Academy & Harbour House',
  },
  valverde_life_studio: {
    parentKey: 'valverde_gates_quad',
    parentName: 'Valverde Academy — Carved Stone Gates & Quad',
    compoundFamilyName: 'Valverde Academy & Harbour House',
  },
  valverde_admin_schuler: {
    parentKey: 'valverde_gates_quad',
    parentName: 'Valverde Academy — Carved Stone Gates & Quad',
    compoundFamilyName: 'Valverde Academy & Harbour House',
  },
  callen_law_office: {
    parentKey: 'santa_amelia_downtown',
    parentName: 'Santa Amelia — Harbor Boulevard & Downtown Corridor',
    compoundFamilyName: 'Santa Amelia Barrio & Downtown',
  },
  grober_chevrolet: {
    parentKey: 'santa_amelia_downtown',
    parentName: 'Santa Amelia — Harbor Boulevard & Downtown Corridor',
    compoundFamilyName: 'Santa Amelia Barrio & Downtown',
  },
  grober_chevrolet_showroom_int: {
    parentKey: 'santa_amelia_downtown',
    parentName: 'Santa Amelia — Harbor Boulevard & Downtown Corridor',
    compoundFamilyName: 'Santa Amelia Barrio & Downtown',
  },
  cortez_menswear: {
    parentKey: 'santa_amelia_downtown',
    parentName: 'Santa Amelia — Harbor Boulevard & Downtown Corridor',
    compoundFamilyName: 'Santa Amelia Barrio & Downtown',
  },
  mexico_historical: {
    parentKey: 'tilda_mexico_city',
    parentName: 'Mexico City — Tilda Courtyard & Colonia Roma Street',
    compoundFamilyName: 'Mexico City & Ancestral Courtyard',
  },
};

export interface LineageLocationEntryInput {
  locationKey: string;
  locationName: string;
  compoundFamilyName?: string;
  relatedToLocationKey?: string | null;
}

/**
 * Builds the deterministic `relatedTo` parent-child Environment Lineage Graph across Bible compounds
 * (`fh_*`, `harbour_house_*`, `valverde_*`, `santa_amelia_downtown`, `tilda_mexico_city`) AND
 * custom screenplays sharing `"Building — Room"` or `"Building - Room"` stem prefixes.
 */
export function buildEnvironmentLineageGraph(
  locationsInput:
    | Record<string, StageLocationLayoutSpec | LineageLocationEntryInput>
    | ReadonlyArray<StageLocationLayoutSpec | LineageLocationEntryInput>,
): Record<string, EnvironmentLineageNode> {
  const list: LineageLocationEntryInput[] = Array.isArray(locationsInput)
    ? locationsInput
    : Object.values(locationsInput);

  const byKey = new Map<string, LineageLocationEntryInput>();
  for (const item of list) {
    if (item && item.locationKey) {
      byKey.set(item.locationKey, item);
    }
  }

  // Group custom `"Building — Room"` stems so the first room becomes the anchor parent for sibling rooms
  const stemAnchorByPrefix = new Map<string, LineageLocationEntryInput>();
  for (const item of list) {
    const dashParts = item.locationName.split(/\s*(?:—|–|-|:)\s*/);
    if (dashParts.length >= 2 && dashParts[0]!.trim().length >= 3) {
      const prefix = dashParts[0]!.trim().toLowerCase();
      if (!stemAnchorByPrefix.has(prefix)) {
        stemAnchorByPrefix.set(prefix, item);
      }
    }
  }

  const graph: Record<string, EnvironmentLineageNode> = {};

  for (const item of list) {
    const known = KNOWN_COMPOUND_LINEAGE_PARENTS[item.locationKey];
    let relatedToKey: string | null = item.relatedToLocationKey ?? null;
    let relatedToName: string | null = null;
    let compoundFamilyName = item.compoundFamilyName || item.locationName;

    if (known) {
      compoundFamilyName = known.compoundFamilyName;
      if (known.parentKey !== item.locationKey) {
        relatedToKey = known.parentKey;
        relatedToName = byKey.get(known.parentKey)?.locationName ?? known.parentName;
      }
    } else if (relatedToKey && relatedToKey !== item.locationKey) {
      relatedToName = byKey.get(relatedToKey)?.locationName ?? relatedToKey;
    } else {
      const dashParts = item.locationName.split(/\s*(?:—|–|-|:)\s*/);
      if (dashParts.length >= 2 && dashParts[0]!.trim().length >= 3) {
        const stem = dashParts[0]!.trim();
        compoundFamilyName = stem;
        const anchor = stemAnchorByPrefix.get(stem.toLowerCase());
        if (anchor && anchor.locationKey !== item.locationKey) {
          relatedToKey = anchor.locationKey;
          relatedToName = anchor.locationName;
        }
      }
    }

    const anchorSubjectKey = relatedToKey ?? item.locationKey;
    const canonicalAnchorPlateFilename =
      buildCanonicalPlateRelPath({
        category: 'scene',
        subject: anchorSubjectKey,
        clock: 'DAY',
        ext: 'png',
      })
        .split('/')
        .pop() ?? `LOC_${craftSafeFileName(anchorSubjectKey)}_DAY_Master.png`;

    const addToPromptLineageDirective =
      relatedToKey && relatedToName
        ? `ADD TO PROMPT (REFERENCE 1 — PARENT COMPOUND ANCHOR ${canonicalAnchorPlateFilename} / "${relatedToName}"): Preserve identical wall plaster palette, oak doorway trim, wood-grain floorboards, window muntins, ceiling height, and cel line-weight continuity from ${relatedToName} across ${compoundFamilyName}.`
        : null;

    graph[item.locationKey] = {
      locationKey: item.locationKey,
      locationName: item.locationName,
      relatedToLocationKey: relatedToKey,
      relatedToLocationName: relatedToName,
      compoundFamilyName,
      canonicalAnchorPlateFilename,
      addToPromptLineageDirective,
    };
  }

  return graph;
}

// ============================================================================
// 2. Strict Single-Shot vs 2-Shot Natural Threshold Transition Validation
// ============================================================================

export interface TwoShotBridgeValidationResult {
  valid: boolean;
  reasons: string[];
  blockedSingleShotMultiBeatAttempt: boolean;
}

/**
 * Validates Hard Program Rule 2:
 * `FRAMES_TWO_SHOT_TRANSITION_BRIDGE` (`Image 1` + `Image 2`) is ONLY permitted when:
 * 1. `departureShotId !== arrivalShotId` (two distinct separate shots — never a single shot!)
 * 2. `departureStageRefRelPath !== arrivalStageRefRelPath` (two distinct `02_STAGE_REFS/` keyframes)
 * 3. `(departureSceneNumber !== arrivalSceneNumber || departureLocationZoneKey !== arrivalLocationZoneKey)`
 * 4. A non-empty `naturalThresholdPortalLabel` names the physical doorway/arch/portal traversed.
 */
export function validateTwoShotNaturalTransitionBridge(
  bridge: TwoShotNaturalTransitionBridge | null | undefined,
): TwoShotBridgeValidationResult {
  if (!bridge) {
    return {
      valid: false,
      reasons: ['No two-shot transition bridge provided.'],
      blockedSingleShotMultiBeatAttempt: false,
    };
  }

  const reasons: string[] = [];
  const depId = (bridge.departureShotId ?? '').trim().toUpperCase();
  const arrId = (bridge.arrivalShotId ?? '').trim().toUpperCase();
  let blockedSingleShotMultiBeatAttempt = false;

  if (!depId || !arrId) {
    reasons.push('Both departureShotId and arrivalShotId are required.');
  } else if (depId === arrId) {
    blockedSingleShotMultiBeatAttempt = true;
    reasons.push(
      `Single-shot multi-beat composition blocked on ${depId}: Image 1 + Image 2 sequences require two separate distinct shots.`,
    );
  }

  const depPath = (bridge.departureStageRefRelPath ?? '').trim();
  const arrPath = (bridge.arrivalStageRefRelPath ?? '').trim();
  if (!depPath || !arrPath) {
    reasons.push('Both departureStageRefRelPath and arrivalStageRefRelPath are required.');
  } else if (depPath === arrPath) {
    blockedSingleShotMultiBeatAttempt = true;
    reasons.push('Departure and arrival StageRef paths must point to two distinct shot keyframes.');
  }

  const sameScene = bridge.departureSceneNumber === bridge.arrivalSceneNumber;
  const sameZone =
    (bridge.departureLocationZoneKey ?? '').trim().toLowerCase() ===
    (bridge.arrivalLocationZoneKey ?? '').trim().toLowerCase();

  if (sameScene && sameZone) {
    reasons.push(
      `Same-room / same-zone coverage cut (${bridge.departureLocationZoneKey}) cannot use 2-shot transition bridge; keep strictly on FRAMES_SINGLE_SHOT_LOCK.`,
    );
  }

  if (!bridge.naturalThresholdPortalLabel || bridge.naturalThresholdPortalLabel.trim().length < 4) {
    reasons.push('naturalThresholdPortalLabel must describe the physical doorway, arch, or portal.');
  }

  return {
    valid: reasons.length === 0,
    reasons,
    blockedSingleShotMultiBeatAttempt,
  };
}

export interface ClassifyFlowInputModeResult {
  flowInputMode: FlowVideoInputMode;
  validatedBridge: TwoShotNaturalTransitionBridge | null;
  blockedSingleShotMultiBeatAttempt: boolean;
  rejectionReasons: string[];
}

export function classifyShotFlowVideoInputMode(params: {
  shotId: string;
  candidateBridge?: TwoShotNaturalTransitionBridge | null;
  useCanonicalBibleRegistry?: boolean;
  attemptedSingleShotMultiBeat?: boolean;
}): ClassifyFlowInputModeResult {
  const bridge =
    params.candidateBridge ??
    (params.useCanonicalBibleRegistry ? lookupCanonicalBibleTransitionBridge(params.shotId) : null);

  if (params.attemptedSingleShotMultiBeat && !bridge) {
    return {
      flowInputMode: 'FRAMES_SINGLE_SHOT_LOCK',
      validatedBridge: null,
      blockedSingleShotMultiBeatAttempt: true,
      rejectionReasons: [
        `Blocked single-shot multi-beat sequence attempt on ${params.shotId}; standalone cuts must execute one single clean beat from Frame 0.`,
      ],
    };
  }

  if (!bridge) {
    return {
      flowInputMode: 'FRAMES_SINGLE_SHOT_LOCK',
      validatedBridge: null,
      blockedSingleShotMultiBeatAttempt: false,
      rejectionReasons: [],
    };
  }

  // Only the departure shot initiates the 2-shot Image 1 -> Image 2 bridge in Google Flow
  if (bridge.departureShotId.trim().toUpperCase() !== params.shotId.trim().toUpperCase()) {
    return {
      flowInputMode: 'FRAMES_SINGLE_SHOT_LOCK',
      validatedBridge: null,
      blockedSingleShotMultiBeatAttempt: false,
      rejectionReasons: [],
    };
  }

  const check = validateTwoShotNaturalTransitionBridge(bridge);
  if (!check.valid) {
    return {
      flowInputMode: 'FRAMES_SINGLE_SHOT_LOCK',
      validatedBridge: null,
      blockedSingleShotMultiBeatAttempt: check.blockedSingleShotMultiBeatAttempt,
      rejectionReasons: check.reasons,
    };
  }

  return {
    flowInputMode: 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE',
    validatedBridge: bridge,
    blockedSingleShotMultiBeatAttempt: false,
    rejectionReasons: [],
  };
}

// ============================================================================
// 3. Speaking `@Character` Voice-Lock Carryover & Pure Video + Dry Dialogue Rules
// ============================================================================

export interface VoiceCarryoverResolution {
  voiceLockedHandles: `@${string}`[];
  assignedVoiceNamesByHandle: Record<string, string>;
  primaryAssignedVoiceName: string | null;
}

/**
 * Resolves speaking `@Character` voice-locked handles for `Frame-0` (`Frames`) video generation:
 * - On onscreen speaking cuts (`deliveryType === 'onscreen'` and non-empty spoken words): attaches the speaking
 *   character's `@Handle` (max `2` handles so `Image 1` + `Image 2` + `@Character` stays safely within Flow limits
 *   and `<= 3` handles for `MAX_3_HANDLES`!).
 * - On silent, `(V.O.)`, or `(O.S.)` cuts: attaches `0` character voice handles so silent mouths never hallucinate speech.
 */
export function resolveSpeakingCharacterVoiceCarryover(params: {
  deliveryType: 'onscreen' | 'voiceover_vo' | 'offscreen_os' | 'silent' | 'vocal_nonverbal';
  speakerName?: string | null;
  spokenText?: string | null;
  candidateCharacterHandles?: ReadonlyArray<`@${string}`>;
  flowVoiceLocksByGroup?: Record<string, FlowAssignedVoiceLockRecord>;
}): VoiceCarryoverResolution {
  if (
    (params.deliveryType !== 'onscreen' && params.deliveryType !== 'vocal_nonverbal') ||
    !params.spokenText ||
    params.spokenText.trim().length === 0
  ) {
    return {
      voiceLockedHandles: [],
      assignedVoiceNamesByHandle: {},
      primaryAssignedVoiceName: null,
    };
  }

  const speakerNorm = (params.speakerName ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

  const locks = Object.values(params.flowVoiceLocksByGroup ?? {});
  const matchedHandles: `@${string}`[] = [];
  const assignedVoiceNamesByHandle: Record<string, string> = {};

  // 1. Match against registered FlowAssignedVoiceLockRecord entries first
  for (const lock of locks) {
    const lockNorm = lock.characterDisplayName.toLowerCase().replace(/[^a-z0-9]+/g, '');
    const groupNorm = lock.voiceGroupId.toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (
      speakerNorm &&
      (lockNorm.includes(speakerNorm) ||
        speakerNorm.includes(lockNorm) ||
        groupNorm.includes(speakerNorm))
    ) {
      const h = lock.primaryVoiceLockedHandle;
      if (!matchedHandles.includes(h)) {
        matchedHandles.push(h);
        if (lock.flowUiAssignedVoiceName) {
          assignedVoiceNamesByHandle[h] = lock.flowUiAssignedVoiceName;
        }
      }
    }
  }

  // 2. Match against shot candidate `@Character` handles
  for (const rawH of params.candidateCharacterHandles ?? []) {
    const cleanH = (rawH.startsWith('@') ? rawH : `@${rawH}`) as `@${string}`;
    const handleNorm = cleanH.toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!speakerNorm || handleNorm.includes(speakerNorm) || speakerNorm.includes(handleNorm)) {
      if (!matchedHandles.includes(cleanH)) {
        matchedHandles.push(cleanH);
      }
    }
  }

  // Fallback: if speakerName is present and we have at least one candidate character handle, take the first
  if (matchedHandles.length === 0 && (params.candidateCharacterHandles?.length ?? 0) > 0) {
    matchedHandles.push(params.candidateCharacterHandles![0]!);
  }

  const capped = matchedHandles.slice(0, 2);
  for (const h of capped) {
    if (!assignedVoiceNamesByHandle[h]) {
      const matchingLock = locks.find(
        (l) =>
          l.primaryVoiceLockedHandle.toLowerCase() === h.toLowerCase() ||
          l.linkedHandles?.some((lh) => lh.toLowerCase() === h.toLowerCase()),
      );
      if (matchingLock?.flowUiAssignedVoiceName) {
        assignedVoiceNamesByHandle[h] = matchingLock.flowUiAssignedVoiceName;
      }
    }
  }

  const primaryAssignedVoiceName =
    (capped[0] && assignedVoiceNamesByHandle[capped[0]]) || null;

  return {
    voiceLockedHandles: capped,
    assignedVoiceNamesByHandle,
    primaryAssignedVoiceName,
  };
}

// Strip explicitly negated audio discipline phrases BEFORE scanning for positive music/SFX/foley leaks
const EXPLICITLY_NEGATED_AUDIO_CLAUSES_REGEX =
  /\b(?:zero|no|without|free\s+of)\s+(?:background\s+|ambient\s+|diegetic\s+|instrumental\s+|synthetic\s+|real\s+|mechanical\s+|engine\s+|external\s+)?(?:musical\s+score|background\s+music|music\s+cues?|music|score|soundtrack|sound\s+effects?|sfx|ambient\s+foley|diegetic\s+foley|foley|room\s+tone|reverb)\b/gi;

const FORBIDDEN_POSITIVE_AUDIO_POLLUTION_REGEX =
  /\b(?:diegetic\s+room\s+tone|room\s+tone|diegetic\s+foley|ambient\s+foley|subtle\s+foley|quiet\s+foley|foley|sound\s+effects?|\bsfx\b|musical\s+score|background\s+music|instrumental\s+score|soundtrack\s+swell|orchestral\s+swell|ambient\s+hum)\b/i;

const UNAUTHORIZED_MULTI_BEAT_IMAGE2_REGEX =
  /\bImage\s*2\b[^.\n]{0,120}\b(?:controls\s+final\s+arrival|arrival\s+composition|transition\s+sequence|multi-beat\s+sequence)\b/i;

export interface PureVideoAndDryDialogueAuditResult {
  passed: boolean;
  violations: string[];
}

/**
 * Audits a compiled Google Flow prompt against Hard Program Rules 1 & 2 (`PURE_VIDEO_AND_DRY_DIALOGUE_ONLY`):
 * 1. Flags any non-negated music, score, sound effect (SFX), room-tone, or foley cue anywhere in the prompt.
 * 2. Verifies the `AUDIO:` line explicitly enforces pure silent video, dry isolated dialogue, or clean dry solo human vocal sound.
 * 3. Flags any `Image 1` + `Image 2` multi-beat transition composition on a shot that does NOT carry a validated `TwoShotNaturalTransitionBridge`.
 */
export function auditPureVideoAndDryDialogueDiscipline(params: {
  promptText: string;
  flowInputMode?: FlowVideoInputMode;
  transitionBridge?: TwoShotNaturalTransitionBridge | null;
}): PureVideoAndDryDialogueAuditResult {
  const violations: string[] = [];
  const raw = params.promptText ?? '';

  // Remove NLE guide suffix metadata before positive lexicon scan so dialogue words like "music" in script lines don't false-trigger if inside spoken dialogue,
  // while still auditing the non-spoken prompt body and AUDIO header strictly.
  const audioIdx = raw.search(/\bAUDIO:\s*/);
  const visualBody = audioIdx >= 0 ? raw.slice(0, audioIdx) : raw;
  const audioLine = audioIdx >= 0 ? raw.slice(audioIdx) : '';

  const scrubbedVisual = visualBody.replace(EXPLICITLY_NEGATED_AUDIO_CLAUSES_REGEX, ' ');
  const visualLeak = FORBIDDEN_POSITIVE_AUDIO_POLLUTION_REGEX.exec(scrubbedVisual);
  if (visualLeak) {
    violations.push(
      `Forbidden audio/music/SFX/foley cue "${visualLeak[0]}" found in visual prompt body (post-production sound must never be prompted in Flow).`,
    );
  }

  if (!audioLine) {
    violations.push('Missing mandatory AUDIO: discipline line.');
  } else {
    // Strip spoken clause after "says:" / "making ..." up to ", no background music" or "NLE " so character dialogue/onomatopoeia aren't false-positives
    const audioPrefixOnly = audioLine
      .replace(
        /\b(?:says(?:\s+steadily|\s+in\s+an?\s+[^:]+?\s+voice)?|calls\s+out(?:\s+in\s+an?\s+[^:]+?\s+voice)?):\s*.*?(?=,\s*no\s+background\s+music|\s+Zero\s+(?:synthetic\s+)?sound\s+effects|\s+NLE\s+|$)/i,
        ' ',
      )
      .replace(
        /\bmaking\s+.*?(?=synced\s+naturally\s+to\s+their\s+mouth|\s+Zero\s+(?:synthetic\s+)?sound\s+effects|$)/i,
        ' ',
      )
      .replace(/\bNLE\s+(?:V\.O\.|O\.S\.)\s+(?:GUIDE|DIALOGUE)\s+TRACK\s*—.*$/i, ' ')
      .replace(EXPLICITLY_NEGATED_AUDIO_CLAUSES_REGEX, ' ');

    const audioLeak = FORBIDDEN_POSITIVE_AUDIO_POLLUTION_REGEX.exec(audioPrefixOnly);
    if (audioLeak) {
      violations.push(
        `Forbidden positive foley/room-tone/SFX/music cue "${audioLeak[0]}" found in AUDIO: line.`,
      );
    }

    if (
      !/\b(?:Pure\s+silent\s+video\s+output\s+only|Dry\s+isolated\s+dialogue\s+voice\s+track\s+only|Clean\s+dry\s+solo\s+human\s+voice\s+of)\b/i.test(
        audioLine,
      )
    ) {
      violations.push(
        'AUDIO: line must declare "Pure silent video output only", "Dry isolated dialogue voice track only", or "Clean dry solo human voice of ...".',
      );
    }
  }

  const effectiveMode = params.flowInputMode ?? 'FRAMES_SINGLE_SHOT_LOCK';
  if (effectiveMode === 'FRAMES_SINGLE_SHOT_LOCK') {
    if (UNAUTHORIZED_MULTI_BEAT_IMAGE2_REGEX.test(visualBody)) {
      violations.push(
        'Unauthorized multi-beat Image 1 + Image 2 sequence on a standalone FRAMES_SINGLE_SHOT_LOCK cut.',
      );
    }
  } else if (effectiveMode === 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE') {
    const check = validateTwoShotNaturalTransitionBridge(params.transitionBridge);
    if (!check.valid) {
      violations.push(
        `Invalid FRAMES_TWO_SHOT_TRANSITION_BRIDGE: ${check.reasons.join(' ')}`,
      );
    }
  }

  return {
    passed: violations.length === 0,
    violations,
  };
}

/**
 * Strips any leaked positive music, score, SFX, room-tone, or diegetic foley clauses from a prompt
 * and normalizes the `AUDIO:` line to strict Hard Rule 1 compliance (used by `oneSwoopAgentBus` auto-healer).
 */
export function stripForbiddenAudioMusicAndSfxLexicon(rawPrompt: string): string {
  if (!rawPrompt) return '';
  const lines = rawPrompt.split('\n');
  const cleanedLines = lines.map((line) => {
    if (/^\s*AUDIO:\s*/i.test(line)) {
      if (/\bClean\s+dry\s+solo\s+human\s+voice\s+of\b/i.test(line)) {
        const cleanVocal = line
          .replace(/["“”'‘’«»\u2026]/g, '')
          .replace(/\s{2,}/g, ' ')
          .trim();
        return /zero\s+(?:synthetic\s+)?sound\s+effects/i.test(cleanVocal)
          ? cleanVocal
          : `${cleanVocal.replace(/\.+$/, '')}. Zero synthetic sound effects, zero other voices, and no background music.`;
      }
      const saysMatch =
        /\b([@A-Za-z0-9_' -]+?)\s+says(?:\s+steadily)?:\s*(.+?)(?:,\s*no\s+background\s+music\.?|\.\s*$|$)/i.exec(
          line,
        );
      if (saysMatch && !/\bno\s+spoken\s+dialogue\b/i.test(line)) {
        const speaker = saysMatch[1]!.trim();
        const spoken = saysMatch[2]!
          .replace(/["“”'‘’«»\u2026]/g, '')
          .replace(/,\s*no\s+background\s+music.*$/i, '')
          .trim();
        return `AUDIO: Dry isolated dialogue voice track only with zero sound effects and zero ambient foley; ${speaker} says: ${spoken}, no background music.`;
      }
      const nleMatch = /(\s+NLE\s+(?:V\.O\.|O\.S\.)\s+(?:GUIDE|DIALOGUE)\s+TRACK\s*—.*)$/i.exec(
        line,
      );
      const suffix = nleMatch ? nleMatch[1]!.replace(/["“”'‘’«»\u2026]/g, '') : '';
      return `AUDIO: Pure silent video output only, silent closed lips (natural closed silent lips). No spoken dialogue, zero sound effects, zero ambient foley, no background music.${suffix}`;
    }
    return line
      .replace(
        /\b(?:diegetic\s+room\s+tone|room\s+tone|diegetic\s+foley|ambient\s+foley|subtle\s+foley|quiet\s+foley|foley|sound\s+effects?|\bsfx\b|orchestral(?:\s+background)?(?:\s+music)?(?:\s+score|\s+swell)?|background\s+music(?:\s+score)?|background\s+score|musical\s+score|instrumental\s+score|soundtrack\s+swell|ambient\s+hum)\b/gi,
        'pure silent atmosphere',
      )
      .replace(/\u2026/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  });
  return cleanedLines.join('\n');
}

export function buildPureAudioLineForShot(params: {
  deliveryType: 'onscreen' | 'voiceover_vo' | 'offscreen_os' | 'silent' | 'vocal_nonverbal';
  speakerWithOptionalHandle?: string;
  quoteFreeSpokenWords?: string;
  vocalDescriptor?: string | null;
  voFlowMode?: 'nle_track' | 'scratch_flow';
  hasVisibleHumans?: boolean;
}): string {
  const words = (params.quoteFreeSpokenWords ?? '')
    .replace(/["“”'‘’«»`\u2026]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const speaker = (params.speakerWithOptionalHandle ?? 'CHARACTER').trim();
  const hasVisibleHumans = params.hasVisibleHumans !== false;

  if (params.deliveryType === 'vocal_nonverbal') {
    if (!hasVisibleHumans) {
      return 'AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.';
    }
    const rawDesc = (params.vocalDescriptor ?? 'playful vocal sound')
      .replace(/["“”'‘’«»`()\u2026]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const descPhrase = rawDesc
      ? `${/^[aeiou]/i.test(rawDesc) ? 'an' : 'a'} ${rawDesc}`
      : 'a vocal sound';
    const vocalTail = words ? ` ${words}` : '';
    return `AUDIO: Clean dry solo human voice of ${speaker} making ${descPhrase}${vocalTail} synced naturally to their mouth, settling into quiet silence when finished. Zero synthetic sound effects, zero other voices, and no background music.`;
  }

  if (params.deliveryType === 'onscreen' && words.length > 0) {
    return `AUDIO: Dry isolated dialogue voice track only with zero sound effects and zero ambient foley; ${speaker} says: ${words}, no background music.`;
  }

  if (
    params.deliveryType === 'voiceover_vo' &&
    params.voFlowMode === 'scratch_flow' &&
    words.length > 0
  ) {
    const narratorNoHandle = speaker.replace(/@[A-Za-z0-9_]+/g, '').replace(/\s+/g, ' ').trim() || 'NARRATOR';
    const onscreenClause = hasVisibleHumans
      ? ', while onscreen character keeps silent closed lips'
      : ' over a completely unpopulated frame with zero human presence onscreen';
    return `AUDIO: Dry isolated dialogue voice track only with zero sound effects and zero ambient foley; unseen off-camera narrator ${narratorNoHandle} says steadily: ${words}${onscreenClause}, no background music.`;
  }

  let guideSuffix = '';
  if (params.deliveryType === 'voiceover_vo' && words.length > 0) {
    const cleanSpeaker = speaker.replace(/@[A-Za-z0-9_]+/g, '').trim().toUpperCase() || 'NARRATOR';
    guideSuffix = ` NLE V.O. GUIDE TRACK — ${cleanSpeaker} (V.O.): ${words}`;
  } else if (params.deliveryType === 'offscreen_os' && words.length > 0) {
    const cleanSpeaker = speaker.replace(/@[A-Za-z0-9_]+/g, '').trim().toUpperCase() || 'SPEAKER';
    guideSuffix = ` NLE O.S. DIALOGUE TRACK — ${cleanSpeaker} (O.S.): ${words}`;
  }

  if (!hasVisibleHumans) {
    return `AUDIO: Pure silent video output only on a completely unpopulated frame with zero human presence onscreen. No spoken dialogue, zero sound effects, zero ambient foley, no background music.${guideSuffix}`;
  }

  return `AUDIO: Pure silent video output only, silent closed lips (natural closed silent lips). No spoken dialogue, zero sound effects, zero ambient foley, no background music.${guideSuffix}`;
}

/**
 * Compiles a `renderSafetyAuditor`-compliant `Locked Frame-0` Google Flow video prompt:
 * - `FRAMES_SINGLE_SHOT_LOCK`: Executes one single clean beat directly from `Image 1` (`StageRef.png`).
 * - `FRAMES_TWO_SHOT_TRANSITION_BRIDGE`: Composes `Image 1` (Departure Shot `StageRef.png`) -> `Image 2`
 *   (Arrival Shot `StageRef.png`) continuously across `naturalThresholdPortalLabel`.
 * - Preserves Freddie Flores watch chronology (`watchless bare wrists` in `SC001..SC027` vs `scratched wristwatch` in `SC028+`)
 *   whenever Freddie appears in the cut, and carries over speaking `@Character` voice-locked handles (`<= 2` handles).
 */
export function compileLockedFrame0MotionOnlyFlowPrompt(params: {
  shotId: string;
  sceneNumber: number;
  durationSeconds: number;
  focalMm?: number;
  cameraMoveClause: string;
  singleBeatActionClause: string;
  involvesFreddie?: boolean;
  hasVisibleHumans?: boolean;
  populationLockClause?: string;
  turnaroundAntiCloningClause?: string;
  speakerGenderAgeTag?: string | null;
  deliveryType: 'onscreen' | 'voiceover_vo' | 'offscreen_os' | 'silent' | 'vocal_nonverbal';
  speakerName?: string | null;
  quoteFreeSpokenWords?: string | null;
  vocalDescriptor?: string | null;
  voFlowMode?: 'nle_track' | 'scratch_flow';
  voiceLockedHandles?: ReadonlyArray<`@${string}`>;
  transitionBridge?: TwoShotNaturalTransitionBridge | null;
}): {
  flowInputMode: FlowVideoInputMode;
  compiledPrompt: string;
  pureAudioLine: string;
} {
  const modeCheck = classifyShotFlowVideoInputMode({
    shotId: params.shotId,
    candidateBridge: params.transitionBridge ?? null,
    useCanonicalBibleRegistry: false,
  });

  const hasVisibleHumans = params.hasVisibleHumans !== false;
  const lensLabel = params.focalMm ? `${params.focalMm}mm cinema prime` : '35mm cinema prime';
  const freddieWatchGuard = params.involvesFreddie
    ? params.sceneNumber < 28
      ? ' 17-year-old teenage male boy Freddie Flores has bare wrists (watchless, no wristwatch).'
      : ' 17-year-old teenage male boy Freddie Flores wears his father Callen-delivered scratched silver wristwatch on his left wrist.'
    : '';

  const handles = (params.voiceLockedHandles ?? []).slice(0, 2);
  const primaryHandle = handles[0] ?? null;
  const speakerDisplay = (params.speakerName ?? 'CHARACTER').trim();
  const speakerPrefix = params.speakerGenderAgeTag ? `${params.speakerGenderAgeTag} ` : '';
  const speakerWithHandle =
    (params.deliveryType === 'onscreen' || params.deliveryType === 'vocal_nonverbal') && primaryHandle
      ? `${speakerPrefix}${speakerDisplay} (${primaryHandle})`
      : `${speakerPrefix}${speakerDisplay}`;

  const silentMouthClause =
    params.deliveryType === 'vocal_nonverbal'
      ? hasVisibleHumans
        ? ` ${speakerPrefix}${speakerDisplay} animates mouth naturally while making the playful vocal sound, then settles into quiet composure when finished.`
        : ' Completely unpopulated frame with zero human presence onscreen.'
      : params.deliveryType !== 'onscreen'
        ? hasVisibleHumans
          ? ' Onscreen characters maintain natural closed-lip repose with silent closed mouths.'
          : ' Completely unpopulated frame with zero human presence onscreen.'
        : '';
  const popLockSuffix = params.populationLockClause ? ` ${params.populationLockClause}` : '';
  const turnaroundSuffix = params.turnaroundAntiCloningClause
    ? ` ${params.turnaroundAntiCloningClause}`
    : '';

  const cleanCamera = params.cameraMoveClause
    .replace(/\b(?:keyframe|armature|gizmo|raycast|mesh|quaternion|bezier|f-curve|viewport|bounding\s+box|frustum|euler)\b/gi, 'frame')
    .replace(/\u2026/g, '')
    .trim();
  const cleanAction = params.singleBeatActionClause
    .replace(/\b(?:keyframe|armature|gizmo|raycast|mesh|quaternion|bezier|f-curve|viewport|bounding\s+box|frustum|euler)\b/gi, 'motion')
    .replace(/\u2026/g, '')
    .trim();

  const visualHeader =
    modeCheck.flowInputMode === 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' && modeCheck.validatedBridge
      ? `Image 1 (${modeCheck.validatedBridge.departureShotId}) controls opening departure composition; Image 2 (${modeCheck.validatedBridge.arrivalShotId}) controls final arrival composition across ${modeCheck.validatedBridge.naturalThresholdPortalLabel}. Compose these two separate shots into one coherent continuous transition sequence over ${params.durationSeconds}s at 24fps on a ${lensLabel}: ${modeCheck.validatedBridge.departureActionBeat} ${modeCheck.validatedBridge.arrivalActionBeat} Camera: ${cleanCamera}.${freddieWatchGuard}${silentMouthClause}${popLockSuffix}${turnaroundSuffix} Maintain cel-shaded 2D hand-painted anime linework and painted background fidelity from the approved frames.`
      : `Image 1 (${params.shotId}) controls opening composition; execute this single clean performance beat directly from the approved painted frame over ${params.durationSeconds}s at 24fps on a ${lensLabel}: ${cleanAction} Camera: ${cleanCamera}.${freddieWatchGuard}${silentMouthClause}${popLockSuffix}${turnaroundSuffix} Maintain cel-shaded 2D hand-painted anime linework and exact room lighting continuity from Image 1.`;

  const pureAudioLine = buildPureAudioLineForShot({
    deliveryType: params.deliveryType,
    speakerWithOptionalHandle: speakerWithHandle,
    quoteFreeSpokenWords: params.quoteFreeSpokenWords ?? '',
    vocalDescriptor: params.vocalDescriptor ?? null,
    voFlowMode: params.voFlowMode,
    hasVisibleHumans,
  });

  const compiledPrompt = `${visualHeader}\n${pureAudioLine}`;
  return {
    flowInputMode: modeCheck.flowInputMode,
    compiledPrompt,
    pureAudioLine,
  };
}

export function compileArtCraftShotProductionSpec(params: {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  stageFrameTier: StageFrameApprovalTier;
  durationSeconds: number;
  focalMm?: number;
  cameraMoveClause: string;
  singleBeatActionClause: string;
  involvesFreddie?: boolean;
  deliveryType: 'onscreen' | 'voiceover_vo' | 'offscreen_os' | 'silent' | 'vocal_nonverbal';
  speakerName?: string | null;
  quoteFreeSpokenWords?: string | null;
  vocalDescriptor?: string | null;
  voFlowMode?: 'nle_track' | 'scratch_flow';
  candidateCharacterHandles?: ReadonlyArray<`@${string}`>;
  flowVoiceLocksByGroup?: Record<string, FlowAssignedVoiceLockRecord>;
  candidateBridge?: TwoShotNaturalTransitionBridge | null;
  useCanonicalBibleRegistry?: boolean;
  nowIso?: string;
}): ArtCraftShotProductionSpec {
  const voice = resolveSpeakingCharacterVoiceCarryover({
    deliveryType: params.deliveryType,
    speakerName: params.speakerName,
    spokenText: params.quoteFreeSpokenWords,
    candidateCharacterHandles: params.candidateCharacterHandles,
    flowVoiceLocksByGroup: params.flowVoiceLocksByGroup,
  });

  const modeCheck = classifyShotFlowVideoInputMode({
    shotId: params.shotId,
    candidateBridge: params.candidateBridge,
    useCanonicalBibleRegistry: params.useCanonicalBibleRegistry,
  });

  const compiled = compileLockedFrame0MotionOnlyFlowPrompt({
    shotId: params.shotId,
    sceneNumber: params.sceneNumber,
    durationSeconds: params.durationSeconds,
    focalMm: params.focalMm,
    cameraMoveClause: params.cameraMoveClause,
    singleBeatActionClause: params.singleBeatActionClause,
    involvesFreddie: params.involvesFreddie,
    deliveryType: params.deliveryType,
    speakerName: params.speakerName,
    quoteFreeSpokenWords: params.quoteFreeSpokenWords,
    vocalDescriptor: params.vocalDescriptor ?? null,
    voFlowMode: params.voFlowMode,
    voiceLockedHandles: voice.voiceLockedHandles,
    transitionBridge: modeCheck.validatedBridge,
  });

  const audit = auditPureVideoAndDryDialogueDiscipline({
    promptText: compiled.compiledPrompt,
    flowInputMode: compiled.flowInputMode,
    transitionBridge: modeCheck.validatedBridge,
  });

  const takePaths = buildCanonicalTakeMediaRelPaths(params.sceneNumber, params.shotNumber, 1);
  const hasDialogueOrVo =
    Boolean(params.quoteFreeSpokenWords && params.quoteFreeSpokenWords.trim().length > 0) &&
    params.deliveryType !== 'silent';

  return {
    shotId: params.shotId,
    sceneNumber: params.sceneNumber,
    shotNumber: params.shotNumber,
    stageFrameTier: params.stageFrameTier,
    flowInputMode: compiled.flowInputMode,
    image1StageRefRelPath: takePaths.stageRefPngRelPath,
    image2ArrivalStageRefRelPath: modeCheck.validatedBridge?.arrivalStageRefRelPath,
    transitionBridge: modeCheck.validatedBridge,
    voiceLockedCharacterHandles: voice.voiceLockedHandles,
    assignedVoiceNamesByHandle: voice.assignedVoiceNamesByHandle,
    dryDialogueStemRelPath: hasDialogueOrVo ? takePaths.dryDialogueWavRelPath : undefined,
    mezzanine4kRelPath: takePaths.mezzanineMovRelPath,
    compiledMotionOnlyFlowPrompt: compiled.compiledPrompt,
    pureAudioLine: compiled.pureAudioLine,
    passesAll8SafetyRules: audit.passed,
    updatedAtIso: params.nowIso ?? new Date().toISOString(),
  };
}

// ============================================================================
// 4. Clay-to-Painted Still Plate Spec & Flow Credit-Safe Batch Schedule
// ============================================================================

export interface StillPlateProductionSpec {
  locationKey: string;
  targetCanonicalPlateRelPath: string;
  parentAnchorPlateFilename: string | null;
  addToPromptLineageDirective: string | null;
  clayToGhibliPrompt: string;
}

export interface StillPlateLocationQuickParams {
  locationKey: string;
  locationName: string;
  lightingClock: 'DAY' | 'DUSK' | 'NIGHT';
  lineageNode?: EnvironmentLineageNode | null;
  weatherSummary?: string;
}

function compileLocationQuickStillPlateSpec(
  params: StillPlateLocationQuickParams,
): StillPlateProductionSpec {
  const targetCanonicalPlateRelPath = buildCanonicalPlateRelPath({
    category: 'scene',
    subject: params.locationKey,
    clock: params.lightingClock,
    ext: 'png',
  });
  const lineage = params.lineageNode ?? null;
  const lineageClause = lineage?.addToPromptLineageDirective
    ? `${lineage.addToPromptLineageDirective} `
    : '';
  const weatherClause = params.weatherSummary ? `Atmosphere: ${params.weatherSummary}. ` : '';

  return {
    locationKey: params.locationKey,
    targetCanonicalPlateRelPath,
    parentAnchorPlateFilename: lineage?.relatedToLocationKey
      ? lineage.canonicalAnchorPlateFilename
      : null,
    addToPromptLineageDirective: lineage?.addToPromptLineageDirective ?? null,
    clayToGhibliPrompt: `${lineageClause}Transform this 3D architectural blueprint blockout of ${params.locationName} (${params.lightingClock}) into a 16:9 hand-painted 1980s Studio Ghibli / Kazuo Oga background plate on #FAF5E8 cel paper stock. ${weatherClause}Empty set with People: OFF — zero characters, zero text labels, exact wall/doorway geometry preserved 1:1.`,
  };
}

export interface FlowCreditSafeBatchWave {
  waveIndex: number;
  shotIds: string[];
  recommendedClipDurationSec: 4 | 8;
  estimatedCredits: number;
  pacingDelaySeconds: number;
}

export interface FlowCreditSafeBatchPlan {
  tier: 'free_omni_flash' | 'studio_pro';
  batchSize: number;
  totalShots: number;
  bridgedTwoShotCount: number;
  singleShotFrame0Count: number;
  totalEstimatedCredits: number;
  waves: FlowCreditSafeBatchWave[];
}

export function planFlowCreditSafeBatchSchedule(params: {
  shots: ReadonlyArray<{
    shotId: string;
    flowInputMode: FlowVideoInputMode;
    durationSeconds?: number;
  }>;
  tier: 'free_omni_flash' | 'studio_pro';
}): FlowCreditSafeBatchPlan {
  const batchSize = params.tier === 'free_omni_flash' ? 2 : 6;
  const pacingDelaySeconds = params.tier === 'free_omni_flash' ? 12 : 3;
  const creditPerClip = params.tier === 'free_omni_flash' ? 10 : 20;

  let bridgedTwoShotCount = 0;
  let singleShotFrame0Count = 0;
  for (const s of params.shots) {
    if (s.flowInputMode === 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE') {
      bridgedTwoShotCount += 1;
    } else {
      singleShotFrame0Count += 1;
    }
  }

  const waves: FlowCreditSafeBatchWave[] = [];
  for (let i = 0; i < params.shots.length; i += batchSize) {
    const slice = params.shots.slice(i, i + batchSize);
    waves.push({
      waveIndex: waves.length + 1,
      shotIds: slice.map((s) => s.shotId),
      recommendedClipDurationSec: params.tier === 'free_omni_flash' ? 4 : 8,
      estimatedCredits: slice.length * creditPerClip,
      pacingDelaySeconds,
    });
  }

  return {
    tier: params.tier,
    batchSize,
    totalShots: params.shots.length,
    bridgedTwoShotCount,
    singleShotFrame0Count,
    totalEstimatedCredits: params.shots.length * creditPerClip,
    waves,
  };
}

// ============================================================================
// 5. 1-Scene Frame-Bake `.zip` Packet Exporter & Media Manager `.zip` Router
// ============================================================================

export interface SceneFrameBakeShotEntryInput {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  stageRefPngBytes?: Uint8Array;
  directorArrowsPngBytes?: Uint8Array;
  keyframeBakePrompt: string;
  flowInputMode: FlowVideoInputMode;
  transitionBridge?: TwoShotNaturalTransitionBridge | null;
  referencedPlateHandles?: ReadonlyArray<`@${string}`>;
}

export interface SceneFrameBakeSharedPlateInput {
  canonicalRelPath: string;
  pngBytes: Uint8Array;
  handle?: `@${string}`;
  label: string;
}

export interface SceneFrameBakeZipPacketResult {
  zipFilename: string;
  zipBytes: Uint8Array;
  manifestMarkdown: string;
  includedFiles: string[];
}

/**
 * Bundles Scene `SC<NNN>`'s deduplicated shared `01_PLATES/*` + all Three.js `SC<NNN>_SH01..SH<NN>_StageRef.png`
 * + `00_SC<NNN>_GEMINI_BAKE_PROMPT.md` into one deterministic PKZIP archive ready to drop into Gemini
 * to paint `#FAF5E8`/Ghibli `Frame 0` keyframes.
 */
export function buildSceneFrameBakeZipPacket(params: {
  projectTitle: string;
  sceneNumber: number;
  sceneTitle: string;
  lineageNode?: EnvironmentLineageNode | null;
  sharedPlates?: ReadonlyArray<SceneFrameBakeSharedPlateInput>;
  shots: ReadonlyArray<SceneFrameBakeShotEntryInput>;
}): SceneFrameBakeZipPacketResult {
  const scCode = `SC${String(Math.max(1, Math.trunc(params.sceneNumber))).padStart(3, '0')}`;
  const entries: DeterministicPkzipEntryInput[] = [];
  const seenPaths = new Set<string>();

  const addEntry = (path: string, data: Uint8Array | string) => {
    if (seenPaths.has(path)) return;
    seenPaths.add(path);
    entries.push({ path, data });
  };

  for (const plate of params.sharedPlates ?? []) {
    addEntry(plate.canonicalRelPath, plate.pngBytes);
  }

  const mdLines: string[] = [
    `# ${params.projectTitle} — ${scCode} Frame-0 Keyframe Bake Packet`,
    ``,
    `**Scene:** \`${scCode}\` — ${params.sceneTitle}`,
    `**Total Cuts in Packet:** \`${params.shots.length}\``,
    `**Return Archive Convention:** Save painted 16:9 PNGs keeping exact \`${scCode}_SH<NN>_StageRef.png\` filenames inside \`${scCode}_Approved_StageRefs.zip\` and drop back into Carbon Media Manager.`,
    ``,
  ];

  if (params.lineageNode?.addToPromptLineageDirective) {
    mdLines.push(`## Compound Environment Lineage Lock`);
    mdLines.push(`- ${params.lineageNode.addToPromptLineageDirective}`);
    mdLines.push(``);
  }

  if ((params.sharedPlates?.length ?? 0) > 0) {
    mdLines.push(`## Deduplicated Shared 01_PLATES Anchors`);
    for (const p of params.sharedPlates ?? []) {
      mdLines.push(`- \`${p.canonicalRelPath}\` (${p.handle ? `${p.handle} — ` : ''}${p.label})`);
    }
    mdLines.push(``);
  }

  mdLines.push(`## Shot-by-Shot Frame-0 Painting Prompts`);
  mdLines.push(``);

  const fallbackPlaceholderPng = encodeMinimalPlaceholderPngBytes(64, 36);

  for (const shot of params.shots) {
    const stageRel = buildCanonicalStageRefRelPath(shot.sceneNumber, shot.shotNumber, 'start');
    addEntry(stageRel, shot.stageRefPngBytes ?? fallbackPlaceholderPng);

    if (shot.directorArrowsPngBytes) {
      const arrowsRel = buildCanonicalStageRefRelPath(
        shot.sceneNumber,
        shot.shotNumber,
        'director_arrows',
      );
      addEntry(arrowsRel, shot.directorArrowsPngBytes);
    }

    const modeBadge =
      shot.flowInputMode === 'FRAMES_TWO_SHOT_TRANSITION_BRIDGE' && shot.transitionBridge
        ? `FLOW: 2-SHOT TRANSITION BRIDGE (${shot.transitionBridge.departureShotId} -> ${shot.transitionBridge.arrivalShotId} via ${shot.transitionBridge.naturalThresholdPortalLabel})`
        : 'FLOW: SINGLE-SHOT FRAME 0';

    mdLines.push(`### ${shot.shotId} — \`${stageRel}\``);
    mdLines.push(`- **Google Flow Routing:** \`${modeBadge}\``);
    if (shot.referencedPlateHandles && shot.referencedPlateHandles.length > 0) {
      mdLines.push(`- **Locked Reference Handles:** ${shot.referencedPlateHandles.join(', ')}`);
    }
    mdLines.push(`- **Frame-0 Bake Prompt:** ${shot.keyframeBakePrompt}`);
    mdLines.push(``);
  }

  const manifestMarkdown = mdLines.join('\n');
  const manifestPath = `00_${scCode}_GEMINI_BAKE_PROMPT.md`;
  entries.unshift({ path: manifestPath, data: manifestMarkdown });

  const zipBytes = buildDeterministicPkzipBytes(entries);
  return {
    zipFilename: `${scCode}_FrameBake_Packet.zip`,
    zipBytes,
    manifestMarkdown,
    includedFiles: [manifestPath, ...Array.from(seenPaths)],
  };
}

export interface RoutedZipStageFrameItem {
  originalEntryPath: string;
  cleanFilename: string;
  canonicalRelPath: string;
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  variant: 'start' | 'end' | 'director_arrows';
  bytes: Uint8Array;
}

export interface RoutedZipMasterPlateItem {
  originalEntryPath: string;
  cleanFilename: string;
  bytes: Uint8Array;
}

export interface MediaManagerZipRoutingResult {
  stageFrames: RoutedZipStageFrameItem[];
  masterPlates: RoutedZipMasterPlateItem[];
  skippedManifestPaths: string[];
}

/**
 * Deterministically routes extracted `.zip` entries (`readZipEntries` from `src/utils/zipReader.ts`):
 * - Shot-level frames (`SC001_SH01_StageRef.png`, `_EndStageRef.png`, `_Frame0.png`) route 1-for-1 into `02_STAGE_REFS/SC<NNN>/`.
 * - Master character/location/prop/environment plates route to `masterPlates` (`01_PLATES/*`).
 * - `.md`, `.json`, `.txt`, and `__MACOSX` sidecar manifests are cleanly skipped without error.
 */
export function routeMediaManagerExtractedEntries(
  entries: ReadonlyArray<{ path: string; bytes: Uint8Array }>,
): MediaManagerZipRoutingResult {
  const stageFrames: RoutedZipStageFrameItem[] = [];
  const masterPlates: RoutedZipMasterPlateItem[] = [];
  const skippedManifestPaths: string[] = [];

  for (const entry of entries) {
    const normPath = entry.path.replace(/\\/g, '/').trim();
    if (!normPath || normPath.endsWith('/') || normPath.includes('__MACOSX/')) {
      skippedManifestPaths.push(normPath);
      continue;
    }
    const baseName = normPath.split('/').pop() ?? '';
    if (!baseName || baseName.startsWith('.')) {
      skippedManifestPaths.push(normPath);
      continue;
    }
    if (!/\.(?:png|jpe?g|webp)$/i.test(baseName)) {
      skippedManifestPaths.push(normPath);
      continue;
    }

    const parsedStage = parseShotStageFrameFilename(baseName);
    if (parsedStage) {
      const canonicalRelPath = buildCanonicalStageRefRelPath(
        parsedStage.sceneNumber,
        parsedStage.shotNumber,
        parsedStage.variant,
      );
      stageFrames.push({
        originalEntryPath: normPath,
        cleanFilename: parsedStage.cleanFilename,
        canonicalRelPath,
        shotId: parsedStage.shotId,
        sceneNumber: parsedStage.sceneNumber,
        shotNumber: parsedStage.shotNumber,
        variant: parsedStage.variant,
        bytes: entry.bytes,
      });
    } else {
      masterPlates.push({
        originalEntryPath: normPath,
        cleanFilename: craftSafeFileName(baseName),
        bytes: entry.bytes,
      });
    }
  }

  return {
    stageFrames,
    masterPlates,
    skippedManifestPaths,
  };
}

// ============================================================================
// 6. Frame-0 (`00:00.300`) Dry Booth Dialogue Stems, 8-View (`45°`) Turnarounds,
//    2x2 Grid Composer/Slicer & `1x2` Linear-Feather `3840x2160` 4K Mastering
// ============================================================================

export interface DryDialogueBoothStemPlan {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  canonicalWavRelPath: string;
  fps: 24;
  preRollFrames: 7;
  preRollTimecodeMs: 300;
  totalDurationFrames: number;
  speakerDisplayName: string;
  assignedFlowVoiceName: string | null;
  quoteFreeTranscript: string;
  acousticProfile: 'DRY_CLOSE_MIC_VOCAL_BOOTH_ZERO_REVERB_ZERO_SFX_ZERO_MUSIC';
  boothDirectionLine: string;
}

/**
 * Compiles a pure dry vocal-booth dialogue stem plan (`03_OCF_DAILIES/SC<NNN>/SC<NNN>_SH<NN>_VO_DryBooth.wav`)
 * with exact `7`-frame (`00:00.300` @ `24 fps`) editorial pre-roll and zero music/SFX/foley/reverb.
 */
export function compileDryDialogueBoothStemPlan(params: {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  durationSeconds: number;
  speakerDisplayName: string;
  quoteFreeTranscript: string;
  assignedFlowVoiceName?: string | null;
}): DryDialogueBoothStemPlan {
  const cleanWords = params.quoteFreeTranscript
    .replace(/["“”'‘’«»`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const totalDurationFrames = Math.max(24, Math.round(params.durationSeconds * 24));
  const canonicalWavRelPath = buildCanonicalDryDialogueStemRelPath(
    params.sceneNumber,
    params.shotNumber,
  );
  const voiceTag = params.assignedFlowVoiceName
    ? `Assigned Voice Preset: ${params.assignedFlowVoiceName}`
    : 'Assigned Voice Preset: Unassigned (Dry Close-Mic Booth)';

  return {
    shotId: params.shotId,
    sceneNumber: params.sceneNumber,
    shotNumber: params.shotNumber,
    canonicalWavRelPath,
    fps: 24,
    preRollFrames: 7,
    preRollTimecodeMs: 300,
    totalDurationFrames,
    speakerDisplayName: params.speakerDisplayName,
    assignedFlowVoiceName: params.assignedFlowVoiceName ?? null,
    quoteFreeTranscript: cleanWords,
    acousticProfile: 'DRY_CLOSE_MIC_VOCAL_BOOTH_ZERO_REVERB_ZERO_SFX_ZERO_MUSIC',
    boothDirectionLine: `48kHz/24-bit mono dry close-mic vocal booth stem (00:00.300 / 7f silent pre-roll, 0 reverb, 0 room tone, 0 SFX, 0 music) — ${params.speakerDisplayName} (${voiceTag}): ${cleanWords}`,
  };
}

export interface EightViewTurnaroundKeyframe {
  frameIndex: number;
  azimuthDeg: number;
  isCardinal45Stop: boolean;
  label: string;
}

export interface EightViewTurnaroundOrbitPlan {
  subjectName: string;
  category: 'character' | 'pet' | 'vehicle' | 'prop';
  totalOrbitFrames: 73;
  cardinalStops: ReadonlyArray<{
    stopIndex: number;
    frameIndex: number;
    azimuthDeg: number;
    viewLabel: string;
  }>;
  frames: EightViewTurnaroundKeyframe[];
  targetSheetRelPath: string;
  backgroundHex: '#FAF5E8';
}

const EIGHT_VIEW_LABELS: readonly string[] = [
  '0° Front Orthographic',
  '45° Front-Right 3/4',
  '90° Right Profile',
  '135° Rear-Right 3/4',
  '180° Back Orthographic',
  '225° Rear-Left 3/4',
  '270° Left Profile',
  '315° Front-Left 3/4',
];

/**
 * Plans a 73-frame (`0..72`, `5°` per step) 360° turntable orbit with `8` exact stops every `45°` (`9` frames apart)
 * outputting a canonical `01_PLATES/<CATEGORY>/<Subject>_8ViewTurnaround.png` sheet on `#FAF5E8` cel paper.
 */
export function planEightViewTurnaroundOrbit(params: {
  subjectName: string;
  category: 'character' | 'pet' | 'vehicle' | 'prop';
  look?: string;
}): EightViewTurnaroundOrbitPlan {
  const frames: EightViewTurnaroundKeyframe[] = [];
  const cardinalStops: Array<{
    stopIndex: number;
    frameIndex: number;
    azimuthDeg: number;
    viewLabel: string;
  }> = [];

  for (let f = 0; f < 73; f += 1) {
    const azimuthDeg = (f * 5) % 360;
    const isStop = f < 72 && f % 9 === 0;
    const stopIdx = Math.floor(f / 9);
    const label =
      f === 72
        ? '360° Loop Closure (0°)'
        : isStop
          ? EIGHT_VIEW_LABELS[stopIdx]!
          : `${azimuthDeg}° Turntable Step`;
    frames.push({
      frameIndex: f,
      azimuthDeg,
      isCardinal45Stop: isStop,
      label,
    });
    if (isStop) {
      cardinalStops.push({
        stopIndex: stopIdx,
        frameIndex: f,
        azimuthDeg,
        viewLabel: EIGHT_VIEW_LABELS[stopIdx]!,
      });
    }
  }

  const targetSheetRelPath = buildCanonicalPlateRelPath({
    category: params.category,
    subject: params.subjectName,
    look: params.look ?? 'Master',
    clock: 'OUTFIT',
    isTurnaround8View: true,
    ext: 'png',
  });

  return {
    subjectName: params.subjectName,
    category: params.category,
    totalOrbitFrames: 73,
    cardinalStops,
    frames,
    targetSheetRelPath,
    backgroundHex: '#FAF5E8',
  };
}

/**
 * Composes 8 turntable view `<canvas>` captures into a single `4x2` `3840x2160` `#FAF5E8` turnaround master sheet.
 */
export function composeEightViewTurnaroundSheetCanvases(
  viewCanvases: ReadonlyArray<HTMLCanvasElement>,
  sheetWidth = 3840,
  sheetHeight = 2160,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = sheetWidth;
  out.height = sheetHeight;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  ctx.fillStyle = '#FAF5E8';
  ctx.fillRect(0, 0, sheetWidth, sheetHeight);

  const cols = 4;
  const rows = 2;
  const cellW = Math.floor(sheetWidth / cols);
  const cellH = Math.floor(sheetHeight / rows);
  const pad = Math.round(sheetWidth * 0.008);

  for (let i = 0; i < Math.min(8, viewCanvases.length); i += 1) {
    const src = viewCanvases[i]!;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const dstX = col * cellW + pad;
    const dstY = row * cellH + pad;
    const dstW = cellW - pad * 2;
    const dstH = cellH - pad * 2;
    ctx.drawImage(src, 0, 0, src.width, src.height, dstX, dstY, dstW, dstH);
  }

  return out;
}

/**
 * Composes up to 4 `16:9` Three.js stage frames into a borderless `2x2` layout grid (`3840x2160` default)
 * for single-pass batch painting, then `slice2x2PaintedGridIntoShotCanvases` slices the painted return 1:1.
 */
export function compose2x2StageLayoutGridCanvas(
  shotCanvases: ReadonlyArray<HTMLCanvasElement>,
  gridWidth = 3840,
  gridHeight = 2160,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = gridWidth;
  out.height = gridHeight;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  ctx.fillStyle = '#FAF5E8';
  ctx.fillRect(0, 0, gridWidth, gridHeight);

  const cellW = Math.floor(gridWidth / 2);
  const cellH = Math.floor(gridHeight / 2);

  for (let i = 0; i < Math.min(4, shotCanvases.length); i += 1) {
    const src = shotCanvases[i]!;
    const col = i % 2;
    const row = Math.floor(i / 2);
    ctx.drawImage(src, 0, 0, src.width, src.height, col * cellW, row * cellH, cellW, cellH);
  }

  return out;
}

export function slice2x2PaintedGridIntoShotCanvases(
  paintedGridSource: HTMLCanvasElement | HTMLImageElement,
  activeQuadrantCount = 4,
): HTMLCanvasElement[] {
  const srcW =
    paintedGridSource instanceof HTMLCanvasElement
      ? paintedGridSource.width
      : paintedGridSource.naturalWidth;
  const srcH =
    paintedGridSource instanceof HTMLCanvasElement
      ? paintedGridSource.height
      : paintedGridSource.naturalHeight;

  const cellW = Math.max(1, Math.floor(srcW / 2));
  const cellH = Math.max(1, Math.floor(srcH / 2));
  const count = Math.max(1, Math.min(4, Math.trunc(activeQuadrantCount)));
  const results: HTMLCanvasElement[] = [];

  for (let i = 0; i < count; i += 1) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cell = document.createElement('canvas');
    cell.width = cellW;
    cell.height = cellH;
    const ctx = cell.getContext('2d');
    if (ctx) {
      ctx.drawImage(
        paintedGridSource,
        col * cellW,
        row * cellH,
        cellW,
        cellH,
        0,
        0,
        cellW,
        cellH,
      );
    }
    results.push(cell);
  }

  return results;
}

export interface True4kTileRegionSpec {
  tileIndex: 0 | 1;
  label: 'LEFT_HALF_OVERLAP_TILE' | 'RIGHT_HALF_OVERLAP_TILE';
  tileRenderWidth: 2688;
  tileRenderHeight: 1536;
  destStartX: number;
  destEndX: number;
  destHeight: 2160;
}

export interface True4kMasteringPlan {
  shotId: string;
  targetWidth: 3840;
  targetHeight: 2160;
  aspectRatio: '16:9';
  tileGrid: '1x2';
  tileRenderWidth: 2688;
  tileRenderHeight: 1536;
  scaledTileWidthAt2160p: number;
  centerFeatherOverlapPx: number;
  targetMezzanineRelPath: string;
  tiles: readonly [True4kTileRegionSpec, True4kTileRegionSpec];
}

/**
 * Plans on-model `1x2` spatial linear-feather tiling (`2688x1536` left/right tiles scaled proportionally to `2160p`
 * height -> `3780px` wide each, yielding a generous `3720px` -> `1720px` configurable center feather seam across `3840x2160`).
 */
export function planOnModelTrue4kMastering(params: {
  shotId: string;
  sceneNumber: number;
  shotNumber: number;
  takeNumber?: number;
}): True4kMasteringPlan {
  const tileRenderWidth = 2688 as const;
  const tileRenderHeight = 1536 as const;
  const targetWidth = 3840 as const;
  const targetHeight = 2160 as const;
  // Scale 2688x1536 -> height 2160 => width = 2688 * (2160 / 1536) = 3780? No: 2688 * 1.40625 = 3780!
  // Wait: if left tile covers x=[0..2160] or [0..2304] with center overlap:
  // Using exact half-frame + overlap crop: each 2688x1536 tile maps to 2304x2160 or 2688->2304 horizontal span
  // Let's keep aspect-accurate 16:9 crop or full 1.40625 uniform scale:
  // At uniform scale s = 2160 / 1536 = 1.40625, each 2688x1536 tile covers 3780x2160;
  // placing Left at x=0..2304 (cropped inner overlap) and Right at x=1536..3840 gives an exact 768px linear feather zone [1536..2304]!
  const featherStart = 1536;
  const featherEnd = 2304;
  const centerFeatherOverlapPx = featherEnd - featherStart; // 768 px smooth linear alpha ramp
  const takePaths = buildCanonicalTakeMediaRelPaths(
    params.sceneNumber,
    params.shotNumber,
    params.takeNumber ?? 1,
  );

  return {
    shotId: params.shotId,
    targetWidth,
    targetHeight,
    aspectRatio: '16:9',
    tileGrid: '1x2',
    tileRenderWidth,
    tileRenderHeight,
    scaledTileWidthAt2160p: 2304,
    centerFeatherOverlapPx,
    targetMezzanineRelPath: takePaths.mezzanineMovRelPath,
    tiles: [
      {
        tileIndex: 0,
        label: 'LEFT_HALF_OVERLAP_TILE',
        tileRenderWidth,
        tileRenderHeight,
        destStartX: 0,
        destEndX: featherEnd,
        destHeight: targetHeight,
      },
      {
        tileIndex: 1,
        label: 'RIGHT_HALF_OVERLAP_TILE',
        tileRenderWidth,
        tileRenderHeight,
        destStartX: featherStart,
        destEndX: targetWidth,
        destHeight: targetHeight,
      },
    ],
  };
}

/**
 * Stitches Left and Right `2688x1536` (`1x2`) high-detail tiles into a seamless `3840x2160` (`16:9`) 4K master `<canvas>`
 * using a linear alpha-feather ramp across the center overlap band `[1536..2304]`.
 */
export function stitchAndMasterTrue4kFrameCanvas(
  leftTile: HTMLCanvasElement,
  rightTile: HTMLCanvasElement,
): HTMLCanvasElement {
  const W = 3840;
  const H = 2160;
  const featherStart = 1536;
  const featherEnd = 2304;
  const spanW = 2304;

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  // Draw left tile [0..2304]
  ctx.drawImage(leftTile, 0, 0, leftTile.width, leftTile.height, 0, 0, spanW, H);

  // Prepare right tile on an offscreen buffer with a linear alpha ramp across [0..768] (global [1536..2304])
  const rightBuf = document.createElement('canvas');
  rightBuf.width = spanW;
  rightBuf.height = H;
  const rCtx = rightBuf.getContext('2d');
  if (rCtx) {
    rCtx.drawImage(rightTile, 0, 0, rightTile.width, rightTile.height, 0, 0, spanW, H);
    rCtx.globalCompositeOperation = 'destination-in';
    const grad = rCtx.createLinearGradient(0, 0, featherEnd - featherStart, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,1)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(0, 0, spanW, H);
  }

  ctx.drawImage(rightBuf, featherStart, 0);
  return out;
}

// ============================================================================
// 7. Complete `craft-docpath`, `craft-time`, Clay-to-Ghibli Still-Plate Spec,
//    Vanishing `#FF00FF` Arrows, Browser `<canvas>` Letterbox Crop & `stage.*` Catalog
// ============================================================================

export { craftSafeFileName, buildDeterministicPkzipBytes };

export const FPS_24 = 24 as const;
export const STUDIO_CREAM_BACKDROP_HEX = '#FAF5E8' as const;
export const DIRECTOR_VANISHING_MAGENTA_HEX = '#FF00FF' as const;
export const STAGE_LAYOUT_GUIDE_WIDTH = 1344 as const;
export const STAGE_LAYOUT_GUIDE_HEIGHT = 768 as const;
export const TRUE_4K_WIDTH = 3840 as const;
export const TRUE_4K_HEIGHT = 2160 as const;

export type VisualStylePresetId =
  | 'GHIBLI_1980S_2D_CEL_GOUACHE'
  | 'MODERN_2D_ANIME'
  | 'PAINTERLY_CINEMA'
  | 'CUSTOM_LIVE_ACTION_STYLE';

export interface RationalTime24 {
  readonly value: number;
  readonly rate: 24;
}

export interface OtioRationalTimeSchema {
  readonly OTIO_SCHEMA: 'RationalTime.1';
  readonly value: number;
  readonly rate: 24;
}

export interface OtioTimeRangeSchema {
  readonly OTIO_SCHEMA: 'TimeRange.1';
  readonly start_time: OtioRationalTimeSchema;
  readonly duration: OtioRationalTimeSchema;
}

export interface CraftStageShotRelPaths {
  readonly sceneCode: string;
  readonly slateCode: string;
  readonly takeCode: string;
  readonly canonicalStartFrameFilename: string;
  readonly canonicalEndFrameFilename: string;
  readonly startStageRefRelPath: string;
  readonly startDirectorArrowsRelPath: string;
  readonly endStageRefRelPath: string;
  readonly layoutPlayblastRelPath: string;
  readonly dryVoiceStemRelPath: string;
  readonly ocfDailyRelPath: string;
  readonly refined1536DailyRelPath: string;
  readonly mezzanineTrue4kRelPath: string;
  readonly artCraftScene3dRelPath: string;
}

function padStageZero(value: number, width: number): string {
  return String(Math.max(0, Math.trunc(value))).padStart(width, '0');
}

export function buildCraftStageShotRelPaths(
  sceneNumber: number,
  shotNumber: number,
  takeNumber = 1,
): CraftStageShotRelPaths {
  const sceneCode = `SC${padStageZero(sceneNumber, 3)}`;
  const shotCode = `SH${padStageZero(shotNumber, 2)}`;
  const takeCode = `T${padStageZero(takeNumber, 2)}`;
  const slateCode = `${sceneCode}_${shotCode}`;
  const canonicalStartFrameFilename = `${slateCode}_StageRef.png`;
  const canonicalEndFrameFilename = `${slateCode}_EndStageRef.png`;

  return {
    sceneCode,
    slateCode,
    takeCode,
    canonicalStartFrameFilename,
    canonicalEndFrameFilename,
    startStageRefRelPath: buildCanonicalStageRefRelPath(sceneNumber, shotNumber, 'start'),
    startDirectorArrowsRelPath: buildCanonicalStageRefRelPath(
      sceneNumber,
      shotNumber,
      'director_arrows',
    ),
    endStageRefRelPath: buildCanonicalStageRefRelPath(sceneNumber, shotNumber, 'end'),
    layoutPlayblastRelPath: `02_STAGE_REFS/${sceneCode}/${slateCode}_LayoutGuide_1344x768_24fps.webm`,
    dryVoiceStemRelPath: buildCanonicalDryDialogueStemRelPath(sceneNumber, shotNumber),
    ocfDailyRelPath: `03_OCF_DAILIES/${sceneCode}/${slateCode}_${takeCode}.mp4`,
    refined1536DailyRelPath: `03_OCF_DAILIES/${sceneCode}/${slateCode}_${takeCode}_1536p.mp4`,
    mezzanineTrue4kRelPath: `05_EDITORIAL_MEZZANINE/${sceneCode}/${slateCode}_${takeCode}_4K.mp4`,
    artCraftScene3dRelPath: `07_ARTCRAFT_NATIVE/Scenes/${sceneCode}_ArtCraft_Stage3D.json`,
  };
}

export function buildTurnaroundSheetRelPath(
  category: 'CHARACTERS' | 'VEHICLES_PROPS' | 'PETS',
  subjectName: string,
  lookLabel = 'Master',
): string {
  const mappedCategory =
    category === 'CHARACTERS' ? 'character' : category === 'PETS' ? 'pet' : 'prop';
  return buildCanonicalPlateRelPath({
    category: mappedCategory,
    subject: subjectName,
    look: lookLabel,
    clock: 'OUTFIT',
    isTurnaround8View: true,
    ext: 'png',
  });
}

export function frames24ToSmpteTimecode(totalFrames24: number): string {
  const safe = Math.max(0, Math.round(totalFrames24));
  const ff = safe % FPS_24;
  const totalSec = Math.floor(safe / FPS_24);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  const hhStr = hh < 100 ? padStageZero(hh, 2) : String(hh);
  return `${hhStr}:${padStageZero(mm, 2)}:${padStageZero(ss, 2)}:${padStageZero(ff, 2)}`;
}

export function formatSecondsAsMmSs(totalSeconds: number): string {
  const clamped = Math.max(1, Math.round(totalSeconds));
  const mm = Math.floor(clamped / 60);
  const ss = clamped % 60;
  return `${padStageZero(mm, 2)}:${padStageZero(ss, 2)}`;
}

export function makeOtioTimeRange24(
  startFrames24: number,
  durationFrames24: number,
): OtioTimeRangeSchema {
  return {
    OTIO_SCHEMA: 'TimeRange.1',
    start_time: {
      OTIO_SCHEMA: 'RationalTime.1',
      value: Math.round(startFrames24),
      rate: FPS_24,
    },
    duration: {
      OTIO_SCHEMA: 'RationalTime.1',
      value: Math.round(durationFrames24),
      rate: FPS_24,
    },
  };
}

export interface AnchoredTakeFrameBudget {
  readonly fps: 24;
  readonly targetEditorialFrames24: number;
  readonly targetEditorialDurationSec: number;
  readonly hasPinnedStartAnchor: boolean;
  readonly startAnchorHeadTrimFrames24: 0 | 16;
  readonly quantizedGenerationFrames24: number;
  readonly quantizedGenerationDurationSec: number;
  readonly deliveredNetFrames24: number;
  readonly tailHandleFrames24: number;
  readonly otioEditorialSourceRange: OtioTimeRangeSchema;
}

/**
 * Exact `17k + 5` (`5, 22, 39, 56, 73, 90, 107, 124...`) integer 24fps frame budget planner
 * with `+16`-frame pinned-start head-settle compensation.
 */
export function planAnchoredTakeFrameBudget(
  durationInput: { editorialFrames24?: number; editorialSeconds?: number },
  hasPinnedStartAnchor: boolean,
): AnchoredTakeFrameBudget {
  const editorialFrames =
    durationInput.editorialFrames24 !== undefined
      ? Math.max(5, Math.round(durationInput.editorialFrames24))
      : Math.max(5, Math.round((durationInput.editorialSeconds ?? 4.0) * FPS_24));

  const startAnchorHeadTrimFrames24: 0 | 16 = hasPinnedStartAnchor ? 16 : 0;
  const requiredRawFrames = editorialFrames + startAnchorHeadTrimFrames24;

  const base = Math.max(5, requiredRawFrames);
  const remainderTo5 = (((5 - (base % 17)) % 17) + 17) % 17;
  const quantizedGenerationFrames24 = base + remainderTo5;
  const deliveredNetFrames24 = quantizedGenerationFrames24 - startAnchorHeadTrimFrames24;

  return {
    fps: FPS_24,
    targetEditorialFrames24: editorialFrames,
    targetEditorialDurationSec: Number((editorialFrames / FPS_24).toFixed(4)),
    hasPinnedStartAnchor,
    startAnchorHeadTrimFrames24,
    quantizedGenerationFrames24,
    quantizedGenerationDurationSec: Number((quantizedGenerationFrames24 / FPS_24).toFixed(4)),
    deliveredNetFrames24,
    tailHandleFrames24: Math.max(0, deliveredNetFrames24 - editorialFrames),
    otioEditorialSourceRange: makeOtioTimeRange24(0, editorialFrames),
  };
}

export interface TemporalMasteringWindow24 {
  readonly segmentIndex: number;
  readonly startFrame24: number;
  readonly endFrameExclusive24: number;
  readonly lengthFrames24: number;
  readonly overlapWithPreviousFrames24: number;
  readonly incomingBlendWeights: readonly number[];
}

export function planTemporalChunkWindows24(params: {
  totalFrames24: number;
  chunkFrames24?: 68 | 34 | number;
  overlapFrames24?: number;
}): TemporalMasteringWindow24[] {
  const total = Math.max(1, Math.round(params.totalFrames24));
  const chunk = Math.max(8, Math.round(params.chunkFrames24 ?? 68));
  const overlap = Math.min(
    chunk - 4,
    Math.max(0, Math.round(params.overlapFrames24 ?? 17)),
  );
  const stride = chunk - overlap;

  const windows: TemporalMasteringWindow24[] = [];
  let cursor = 0;
  let segIdx = 0;

  while (cursor < total) {
    const end = Math.min(total, cursor + chunk);
    const len = end - cursor;
    const actualOverlap = segIdx === 0 ? 0 : overlap;

    const weights: number[] = [];
    for (let i = 0; i < len; i += 1) {
      if (i < actualOverlap && actualOverlap > 0) {
        weights.push(Number(((i + 1) / (actualOverlap + 1)).toFixed(4)));
      } else {
        weights.push(1.0);
      }
    }

    windows.push({
      segmentIndex: segIdx,
      startFrame24: cursor,
      endFrameExclusive24: end,
      lengthFrames24: len,
      overlapWithPreviousFrames24: actualOverlap,
      incomingBlendWeights: weights,
    });

    if (end >= total) break;
    cursor += stride;
    segIdx += 1;
  }

  return windows;
}

const VISUAL_STYLE_BLOCKS: Readonly<Record<VisualStylePresetId, string>> = {
  GHIBLI_1980S_2D_CEL_GOUACHE:
    '1980s Studio Ghibli theatrical 2D hand-drawn cel animation over poster-color watercolor-gouache backgrounds (Whisper of the Heart and From Up on Poppy Hill aesthetic). Delicate warm hand-inked pencil and cel contour lines, tactile watercolor-gouache paper washes on architecture, streets, skies and foliage, and clean two-tone cel shading on characters and vehicles with warm organic shadow separation. Clean uncaptioned theatrical frame with blank painterly tonal surfaces on paper and signs.',
  MODERN_2D_ANIME:
    'Modern theatrical hand-drawn 2D anime feature aesthetic (Makoto Shinkai and Kyoto Animation atmospheric lighting). Fine ink linework, multi-layered painted sky and interior light shafts, subtle cel-shaded skin and wardrobe tones, organic 35mm film grain, and blank painterly tonal surfaces on paper and signs.',
  PAINTERLY_CINEMA:
    'Hand-painted theatrical 2D illustration cinema with tactile gouache and dry-brush pigment texture, warm expressive character silhouettes, rich naturalistic light and shadow washes, and blank painterly tonal surfaces on paper and signs.',
  CUSTOM_LIVE_ACTION_STYLE:
    'Photorealistic 35mm theatrical motion-picture photography on Kodak Vision3 color negative stock, natural practical tungsten and window daylight, lived-in 1980s wardrobe and set dressing, subtle organic film grain, and blank painterly tonal surfaces on paper and signs.',
};

export function compileReusableStyleBlock(
  presetId: VisualStylePresetId,
  customStyleNotes?: string,
): string {
  const base =
    VISUAL_STYLE_BLOCKS[presetId] ?? VISUAL_STYLE_BLOCKS.GHIBLI_1980S_2D_CEL_GOUACHE;
  const notes = (customStyleNotes ?? '').trim();
  return notes ? `${base} ${notes}` : base;
}

export interface CraftLocationRecord {
  readonly key: string;
  readonly name: string;
  readonly region?: string;
  readonly isInterior: boolean;
  readonly architectureAndLighting: string;
  readonly foregroundAnchor: string;
  readonly backgroundAnchor: string;
  readonly environmentalClock?: string;
  readonly canonicalProps?: readonly string[];
  readonly relatedToLocationKey?: string;
}

export interface CraftSceneRecord {
  readonly sceneNumber: number;
  readonly era?: string;
  readonly slugline: string;
  readonly title: string;
  readonly locationKey: string;
  readonly characterKeys: readonly string[];
  readonly establishingBeat?: string;
  readonly stagingActionBeat?: string;
}

export interface CraftWeatherLightingSlice {
  readonly presetId?: string;
  readonly sunCol?: readonly [number, number, number];
  readonly rimCol?: readonly [number, number, number];
  readonly shadow?: readonly [number, number, number];
  readonly haze?: number;
  readonly wind?: number;
  readonly rain?: number;
  readonly fog?: number;
  readonly snow?: number;
  readonly warmth?: number;
}

function classifyLightTemperaturePhrase(
  rgb?: readonly [number, number, number],
): string | null {
  if (!rgb) return null;
  const [r, g, b] = rgb;
  if (r > b + 45) return 'warm golden-amber directional light';
  if (b > r + 35) return 'cool violet-slate atmospheric light';
  if (r < 70 && g < 70 && b < 90) return 'deep nocturnal shadow';
  return 'natural balanced daylight';
}

export function compileLocationWorldContinuityBlock(params: {
  scene: CraftSceneRecord;
  location?: CraftLocationRecord | null;
  lightingClock?: 'DAY' | 'DUSK' | 'NIGHT';
  weather?: CraftWeatherLightingSlice | null;
  lineageNode?: EnvironmentLineageNode | null;
  overrideWorldBlock?: string | null;
}): string {
  if (params.overrideWorldBlock && params.overrideWorldBlock.trim()) {
    return params.overrideWorldBlock.trim();
  }

  const { scene, location, lightingClock, weather, lineageNode } = params;
  const clockPhrase =
    lightingClock === 'NIGHT'
      ? 'at night'
      : lightingClock === 'DUSK'
        ? 'at golden-hour dusk'
        : 'in clear natural daylight';

  const clauses: string[] = [];
  if (location) {
    const kindLabel = location.isInterior ? 'Interior set' : 'Exterior world';
    clauses.push(
      `${kindLabel} — ${location.name}${scene.era ? ` (${scene.era})` : ''}, ${clockPhrase}: ${location.architectureAndLighting.trim().replace(/\.$/, '')}.`,
    );
    if (lineageNode?.relatedToLocationKey) {
      clauses.push(
        `Connected architectural lineage with ${lineageNode.relatedToLocationKey} (${lineageNode.compoundFamilyName}).`,
      );
    }
    if (location.foregroundAnchor.trim()) {
      clauses.push(
        `Foreground anchor: ${location.foregroundAnchor.trim().replace(/\.$/, '')}.`,
      );
    }
    if (location.backgroundAnchor.trim()) {
      clauses.push(
        `Background vista: ${location.backgroundAnchor.trim().replace(/\.$/, '')}.`,
      );
    }
    if (location.canonicalProps && location.canonicalProps.length > 0) {
      clauses.push(`Locked set props: ${location.canonicalProps.slice(0, 6).join(', ')}.`);
    }
  } else {
    clauses.push(
      `${scene.slugline}${scene.era ? ` (${scene.era})` : ''}, ${clockPhrase}. ${(scene.establishingBeat ?? '').trim()}`,
    );
  }

  if (weather) {
    const envTags: string[] = [];
    const sunTag = classifyLightTemperaturePhrase(weather.sunCol);
    const shadowTag = classifyLightTemperaturePhrase(weather.shadow);
    if (sunTag) envTags.push(`key light in ${sunTag}`);
    if (shadowTag) envTags.push(`shadows in ${shadowTag}`);
    if ((weather.rain ?? 0) > 0.25) {
      envTags.push('active rainfall with wet reflective pavement and window sheen');
    }
    if ((weather.fog ?? 0) > 0.25) {
      envTags.push('depth-layered mist separating midground and background planes');
    }
    if ((weather.snow ?? 0) > 0.3) {
      envTags.push('falling snow and settled snow caps on horizontal ledges');
    }
    if ((weather.wind ?? 0) > 0.7) {
      envTags.push('layered wind sway across branches, leaves and utility wires');
    }
    if (envTags.length > 0) {
      clauses.push(`Weather lock: ${envTags.join(', ')}.`);
    }
  }

  clauses.push('Signs, labels and papers show blank painterly tonal brush marks.');
  return stripForbiddenAudioMusicAndSfxLexicon(
    clauses.join(' ').replace(/\s+/g, ' ').trim(),
  );
}

export type StillPlateProductionMode =
  | 'clay_3d_layout_to_painted_plate'
  | 'related_child_environment_from_parent'
  | 'same_location_new_camera_angle'
  | 'shot_start_keyframe'
  | 'shot_end_keyframe'
  | 'lighting_mood_style_frame'
  | 'time_or_weather_edit';

export interface CompiledStillPlateSpec {
  readonly mode: StillPlateProductionMode;
  readonly targetWidth: 3840;
  readonly targetHeight: 2160;
  readonly styleBlock: string;
  readonly worldBlock: string;
  readonly instructionClause: string;
  readonly compiledPrompt: string;
  readonly activeReferenceLabels: readonly string[];
  readonly chainedParentLocationKey: string | null;
}

export interface StillPlateModeSpecParams {
  mode: StillPlateProductionMode;
  styleBlock: string;
  worldBlock: string;
  instructionDetails: string;
  referenceLabels?: readonly string[];
  lineageNode?: EnvironmentLineageNode | null;
}

export function compileStillPlateProductionSpec(
  params: StillPlateModeSpecParams,
): CompiledStillPlateSpec;
export function compileStillPlateProductionSpec(
  params: StillPlateLocationQuickParams,
): StillPlateProductionSpec;
export function compileStillPlateProductionSpec(
  params: StillPlateModeSpecParams | StillPlateLocationQuickParams,
): CompiledStillPlateSpec | StillPlateProductionSpec {
  if (!('mode' in params)) {
    return compileLocationQuickStillPlateSpec(params);
  }
  const baseRefs = (params.referenceLabels ?? []).filter((r) => r.trim().length > 0);
  const lineage = params.lineageNode ?? null;
  const parentAnchorFile = lineage?.relatedToLocationKey
    ? craftSafeFileName(`LOC_${lineage.relatedToLocationKey}_DAY_Master.png`)
    : null;

  const refs: string[] = [];
  if (parentAnchorFile && !baseRefs.includes(parentAnchorFile)) {
    refs.push(`${parentAnchorFile} (Parent Anchor: ${lineage?.relatedToLocationKey})`);
  }
  for (const r of baseRefs) {
    refs.push(r);
  }

  const detail = stripForbiddenAudioMusicAndSfxLexicon(
    params.instructionDetails.trim().replace(/\.$/, ''),
  );
  const lineageSentence = lineage?.addToPromptLineageDirective
    ? ` ${lineage.addToPromptLineageDirective}`
    : '';

  let instructionClause: string;
  switch (params.mode) {
    case 'clay_3d_layout_to_painted_plate':
      instructionClause =
        'Untextured architectural stage layout (People: OFF): ' +
        `Trace and paint every wall, doorway cutout, casement window, road curb, building facade, and piece of furniture in this exact camera lens, horizon, and perspective as a finished 2D painted background plate with zero characters present: ${detail}.${lineageSentence}`;
      break;
    case 'related_child_environment_from_parent':
      instructionClause =
        `Pulling Reference 1 (${lineage?.relatedToLocationKey ?? 'parent location plate'}) via Add to prompt: ` +
        `Generate the connected space (${detail}) belonging to this exact same house, building, or campus with identical architectural materials, palette, and anime style.${lineageSentence}`;
      break;
    case 'same_location_new_camera_angle':
      instructionClause =
        `Reference 1 shows this exact set from an earlier camera setup. Move the camera to a bold new setup (${detail}) ` +
        'while preserving the exact same architecture, wall colours, furniture placement, street furniture, and lighting direction.';
      break;
    case 'shot_start_keyframe':
      instructionClause = `Opening keyframe composition (Frame 0): ${detail}.`;
      break;
    case 'shot_end_keyframe':
      instructionClause = `Closing keyframe continuing directly from Reference 1 in the identical camera position and light, showing only what moved: ${detail}.`;
      break;
    case 'lighting_mood_style_frame':
      instructionClause = `Atmospheric lighting and color-script keyframe: ${detail}.`;
      break;
    case 'time_or_weather_edit':
      instructionClause = `Keep every architectural line, camera angle, and object from Reference 1 identical; change only the time-of-day and weather state: ${detail}.`;
      break;
  }

  const refBlock =
    refs.length > 0
      ? `Active Visual References (${refs.length} — Add to Prompt): ${refs
          .map((label, i) => `[Reference ${i + 1}: ${label}]`)
          .join(', ')}.\n` +
        'Retention Lock: Every character, vehicle, prop, and architectural surface drawn from an active reference keeps its exact design, proportions, and palette.'
      : '';

  const compiledPrompt = [
    refBlock,
    `Style Lock:\n${params.styleBlock}`,
    `World Continuity Lock (Shared Across All Setups at This Location):\n${params.worldBlock}`,
    `Frame Direction (Static 3840x2160 16:9 Master Plate):\n${instructionClause}`,
  ]
    .filter((s) => s.length > 0)
    .join('\n\n');

  return {
    mode: params.mode,
    targetWidth: TRUE_4K_WIDTH,
    targetHeight: TRUE_4K_HEIGHT,
    styleBlock: params.styleBlock,
    worldBlock: params.worldBlock,
    instructionClause,
    compiledPrompt,
    activeReferenceLabels: refs,
    chainedParentLocationKey: lineage?.relatedToLocationKey ?? null,
  };
}

export function sanitizeQuoteFreeAudioLineText(rawText: string): string {
  return stripForbiddenAudioMusicAndSfxLexicon(rawText)
    .replace(/["'“”‘’«»`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '');
}

export interface DirectorMotionArrowStroke {
  readonly id: string;
  readonly pointsNorm: ReadonlyArray<readonly [number, number]>;
  readonly motionCue?: string;
}

export function renderVanishingMagentaDirectorArrowsCanvas(
  cleanStartFrameCanvas: HTMLCanvasElement,
  arrows: readonly DirectorMotionArrowStroke[],
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = cleanStartFrameCanvas.width;
  out.height = cleanStartFrameCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return out;

  ctx.drawImage(cleanStartFrameCanvas, 0, 0);
  if (arrows.length === 0) return out;

  const lineWidth = Math.max(4, Math.round(out.width * 0.0045));
  const headSize = lineWidth * 3.5;

  ctx.save();
  ctx.strokeStyle = DIRECTOR_VANISHING_MAGENTA_HEX;
  ctx.fillStyle = DIRECTOR_VANISHING_MAGENTA_HEX;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of arrows) {
    if (stroke.pointsNorm.length < 2) continue;
    const pts = stroke.pointsNorm.map(
      ([nx, ny]) => [nx * out.width, ny * out.height] as const,
    );

    ctx.beginPath();
    ctx.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length; i += 1) {
      ctx.lineTo(pts[i]![0], pts[i]![1]);
    }
    ctx.stroke();

    const [tipX, tipY] = pts[pts.length - 1]!;
    const [prevX, prevY] = pts[pts.length - 2]!;
    const angle = Math.atan2(tipY - prevY, tipX - prevX);

    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(
      tipX - headSize * Math.cos(angle - Math.PI / 6),
      tipY - headSize * Math.sin(angle - Math.PI / 6),
    );
    ctx.lineTo(
      tipX - headSize * Math.cos(angle + Math.PI / 6),
      tipY - headSize * Math.sin(angle + Math.PI / 6),
    );
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
  return out;
}

export interface ThreeStageFrameRendererAdapter {
  readonly renderClayLayoutAtProgress: (
    progress01: number,
    width: number,
    height: number,
  ) => HTMLCanvasElement;
  readonly renderCompositeKeyframeAtProgress: (
    progress01: number,
    width: number,
    height: number,
  ) => HTMLCanvasElement;
}

export interface CapturedStageShotBundle {
  readonly layoutGuideVideoBlob: Blob;
  readonly layoutGuideMimeType: string;
  readonly cleanStartFramePng: Blob;
  readonly directorArrowsStartFramePng: Blob | null;
  readonly cleanEndFramePng: Blob;
  readonly recordedFrames24: number;
}

function encodeStageCanvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode stage keyframe canvas to PNG.'));
    }, 'image/png');
  });
}

export async function captureThreeStageLayoutAndKeyframes24fps(params: {
  stage: ThreeStageFrameRendererAdapter;
  frameBudget: AnchoredTakeFrameBudget;
  directorArrows?: readonly DirectorMotionArrowStroke[];
  keyframeWidth?: number;
  keyframeHeight?: number;
}): Promise<CapturedStageShotBundle> {
  const kfWidth = params.keyframeWidth ?? TRUE_4K_WIDTH;
  const kfHeight = params.keyframeHeight ?? TRUE_4K_HEIGHT;
  const totalFrames = params.frameBudget.quantizedGenerationFrames24;

  const startCanvas = params.stage.renderCompositeKeyframeAtProgress(0, kfWidth, kfHeight);
  const cleanStartFramePng = await encodeStageCanvasPng(startCanvas);

  let directorArrowsStartFramePng: Blob | null = null;
  if (params.directorArrows && params.directorArrows.length > 0) {
    const arrowCanvas = renderVanishingMagentaDirectorArrowsCanvas(
      startCanvas,
      params.directorArrows,
    );
    directorArrowsStartFramePng = await encodeStageCanvasPng(arrowCanvas);
  }

  const endCanvas = params.stage.renderCompositeKeyframeAtProgress(1, kfWidth, kfHeight);
  const cleanEndFramePng = await encodeStageCanvasPng(endCanvas);

  const playblastCanvas = document.createElement('canvas');
  playblastCanvas.width = STAGE_LAYOUT_GUIDE_WIDTH;
  playblastCanvas.height = STAGE_LAYOUT_GUIDE_HEIGHT;
  const ctx = playblastCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable for 24fps stage layout capture.');
  }

  const supportedMimes = [
    'video/webm;codecs=vp9',
    'video/webm',
    'video/mp4;codecs=avc1',
  ];
  const mimeType =
    supportedMimes.find(
      (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
    ) ?? 'video/webm';

  const stream = playblastCanvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & {
    requestFrame?: () => void;
  };
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 14_000_000,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };
  const completed = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
  });

  recorder.start();
  const frameStepMs = 1000 / FPS_24;
  for (let f = 0; f < totalFrames; f += 1) {
    const progress01 = totalFrames <= 1 ? 0 : f / (totalFrames - 1);
    const clayFrame = params.stage.renderClayLayoutAtProgress(
      progress01,
      STAGE_LAYOUT_GUIDE_WIDTH,
      STAGE_LAYOUT_GUIDE_HEIGHT,
    );
    ctx.drawImage(
      clayFrame,
      0,
      0,
      STAGE_LAYOUT_GUIDE_WIDTH,
      STAGE_LAYOUT_GUIDE_HEIGHT,
    );
    if (typeof track?.requestFrame === 'function') {
      track.requestFrame();
    }
    await new Promise((r) => setTimeout(r, frameStepMs));
  }
  recorder.stop();
  const layoutGuideVideoBlob = await completed;

  return {
    layoutGuideVideoBlob,
    layoutGuideMimeType: mimeType,
    cleanStartFramePng,
    directorArrowsStartFramePng,
    cleanEndFramePng,
    recordedFrames24: totalFrames,
  };
}

/**
 * Pure browser-safe `<canvas>` black/white letterbox bar cropper (`0` `node:zlib` or Node
 * `Buffer` imports!) so frontend Media Manager `.zip` / PNG drops never pull Node built-ins
 * into the Vite browser bundle (while `src/lib/pngLetterboxCrop.ts` remains available for Node CLI).
 */
export async function cropLetterboxBarsBrowserCanvas(
  imageBytes: Uint8Array,
  mimeType = 'image/png',
): Promise<Uint8Array> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return imageBytes;
  }

  const blob = new Blob([imageBytes.slice()], { type: mimeType });
  const bitmap = await createImageBitmap(blob);
  try {
    const w = bitmap.width;
    const h = bitmap.height;
    if (w < 64 || h < 64) return imageBytes;

    const probe = document.createElement('canvas');
    probe.width = w;
    probe.height = h;
    const ctx = probe.getContext('2d');
    if (!ctx) return imageBytes;
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, w, h).data;

    const isUniformBarRow = (y: number): boolean => {
      const stepX = Math.max(1, Math.floor(w / 64));
      const baseIdx = y * w * 4;
      const r0 = data[baseIdx]!;
      const g0 = data[baseIdx + 1]!;
      const b0 = data[baseIdx + 2]!;
      const isNearBlack = r0 < 14 && g0 < 14 && b0 < 14;
      const isNearWhite = r0 > 244 && g0 > 244 && b0 > 244;
      if (!isNearBlack && !isNearWhite) return false;
      for (let x = 0; x < w; x += stepX) {
        const i = (y * w + x) * 4;
        if (
          Math.abs(data[i]! - r0) > 10 ||
          Math.abs(data[i + 1]! - g0) > 10 ||
          Math.abs(data[i + 2]! - b0) > 10
        ) {
          return false;
        }
      }
      return true;
    };

    const maxCropRows = Math.floor(h * 0.22);
    let top = 0;
    while (top < maxCropRows && isUniformBarRow(top)) top += 1;
    let bottom = h - 1;
    while (h - 1 - bottom < maxCropRows && bottom > top && isUniformBarRow(bottom)) {
      bottom -= 1;
    }

    const croppedH = bottom - top + 1;
    if (top === 0 && bottom === h - 1) return imageBytes;
    if (croppedH < Math.floor(h * 0.5)) return imageBytes;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = croppedH;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return imageBytes;
    outCtx.drawImage(probe, 0, top, w, croppedH, 0, 0, w, croppedH);

    const outBlob = await new Promise<Blob | null>((resolve) =>
      outCanvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!outBlob) return imageBytes;
    return new Uint8Array(await outBlob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}

const STAGE_PKZIP_CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function computePkzipCrc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = STAGE_PKZIP_CRC32_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export type CraftStageProductionCommandId =
  | 'stage.turnaround8View'
  | 'stage.clayToPaintedPlate'
  | 'stage.exportSceneFrameBakeZip'
  | 'stage.importApprovedSceneFramesZip'
  | 'stage.linkTwoShotTransitionBridge'
  | 'stage.lockShotWithLayoutGuide'
  | 'stage.planDialogueStem'
  | 'stage.masterTrue4kMezzanine';

export interface CraftStageCommandDescriptor {
  readonly id: CraftStageProductionCommandId;
  readonly category: 'Scene' | 'Ingredients' | 'Export';
  readonly label: string;
  readonly defaultChord: string | null;
}

export const CRAFT_STAGE_PRODUCTION_COMMANDS: readonly CraftStageCommandDescriptor[] = [
  {
    id: 'stage.turnaround8View',
    category: 'Ingredients',
    label: 'Generate 8-View (45°) Turnaround Sheet',
    defaultChord: 'Alt+Shift+8',
  },
  {
    id: 'stage.clayToPaintedPlate',
    category: 'Scene',
    label: 'Trace 3D Clay Blueprint to 4K Ghibli Plate',
    defaultChord: 'Alt+Shift+B',
  },
  {
    id: 'stage.exportSceneFrameBakeZip',
    category: 'Export',
    label: 'Export Scene Frame-0 Bake Packet (.zip for Gemini)',
    defaultChord: 'Alt+Shift+Z',
  },
  {
    id: 'stage.importApprovedSceneFramesZip',
    category: 'Ingredients',
    label: 'Import Approved Scene Frame-0 Archive (.zip via Media Manager)',
    defaultChord: 'Alt+Shift+I',
  },
  {
    id: 'stage.linkTwoShotTransitionBridge',
    category: 'Scene',
    label: 'Link Two Separate Shots as Natural Threshold Transition Bridge',
    defaultChord: 'Alt+Shift+T',
  },
  {
    id: 'stage.lockShotWithLayoutGuide',
    category: 'Scene',
    label: 'Lock Single-Shot Frame 0 & 24fps Layout Guide',
    defaultChord: 'Alt+Shift+L',
  },
  {
    id: 'stage.planDialogueStem',
    category: 'Scene',
    label: 'Compile Frame-0 Dry Booth Dialogue Stem (Zero Music / Zero SFX)',
    defaultChord: 'Alt+Shift+V',
  },
  {
    id: 'stage.masterTrue4kMezzanine',
    category: 'Export',
    label: 'Master Circled Shot to True 4K (3840×2160) Mezzanine',
    defaultChord: 'Alt+Shift+4',
  },
];

export interface CraftAiCoreCompatibleTextRequest {
  readonly scopeKey: string;
  readonly contents: string;
  readonly systemInstruction: string;
  readonly responseMimeType: 'text/plain' | 'application/json';
}

export function buildCraftAiCoreShotRefinementRequest(
  shotSpec: Pick<ArtCraftShotProductionSpec, 'shotId' | 'compiledMotionOnlyFlowPrompt'>,
): CraftAiCoreCompatibleTextRequest {
  return {
    scopeKey: `stage.shotDirection.${shotSpec.shotId}`,
    contents: shotSpec.compiledMotionOnlyFlowPrompt,
    systemInstruction:
      'You are Carbon Studio’s Script Supervisor and 2D Cel Animation Director. ' +
      'Polish the staging action into concise theatrical visual camera-and-performance prose while preserving ' +
      'every Character/Location reference binding, Freddie watch chronology rule, closed-mouth voiceover rule, ' +
      'and World continuity detail verbatim. Strictly omit all music, score, sound effects, and foley cues, ' +
      'and never emit 3D mesh, bone, polygon, gizmo, or software jargon.',
    responseMimeType: 'text/plain',
  };
}

export interface CraftSceneStageShotInput {
  readonly shotId: string;
  readonly shotNumber: number;
  readonly durationSeconds: number;
  readonly focalMm?: number;
  readonly cameraMoveClause?: string;
  readonly singleBeatActionClause: string;
  readonly involvesFreddie?: boolean;
  readonly deliveryType: 'onscreen' | 'voiceover_vo' | 'offscreen_os' | 'silent';
  readonly speakerName?: string | null;
  readonly quoteFreeSpokenWords?: string | null;
  readonly candidateCharacterHandles?: ReadonlyArray<`@${string}`>;
  readonly stageFrameTier?: StageFrameApprovalTier;
  readonly candidateBridge?: TwoShotNaturalTransitionBridge | null;
}

export interface CraftSceneStageProductionManifest {
  readonly schema: 'craft-stage-production-v2.3';
  readonly projectId: string;
  readonly sceneNumber: number;
  readonly sceneCode: string;
  readonly environmentLineage: EnvironmentLineageNode | null;
  readonly creditBatchPlan: FlowCreditSafeBatchPlan;
  readonly sharedStyleBlock: string;
  readonly sharedWorldBlock: string;
  readonly shots: readonly {
    readonly shotSpec: ArtCraftShotProductionSpec;
    readonly dialogueStemPlan: DryDialogueBoothStemPlan | null;
    readonly mastering4kPlan: True4kMasteringPlan;
  }[];
}

export function compileSceneStageProductionManifest(params: {
  projectId: string;
  scene: CraftSceneRecord;
  location?: CraftLocationRecord | null;
  lightingClock?: 'DAY' | 'DUSK' | 'NIGHT';
  visualStylePreset?: VisualStylePresetId;
  customStyleNotes?: string;
  weather?: CraftWeatherLightingSlice | null;
  locations?:
    | ReadonlyArray<LineageLocationEntryInput | StageLocationLayoutSpec>
    | Record<string, LineageLocationEntryInput | StageLocationLayoutSpec>;
  flowVoiceLocksByGroup?: Record<string, FlowAssignedVoiceLockRecord>;
  useCanonicalBibleRegistry?: boolean;
  creditTier?: 'free_omni_flash' | 'studio_pro';
  shots: readonly CraftSceneStageShotInput[];
}): CraftSceneStageProductionManifest {
  const lineageGraph = params.locations ? buildEnvironmentLineageGraph(params.locations) : {};
  const environmentLineage = lineageGraph[params.scene.locationKey] ?? null;

  const sharedStyleBlock = compileReusableStyleBlock(
    params.visualStylePreset ?? 'GHIBLI_1980S_2D_CEL_GOUACHE',
    params.customStyleNotes,
  );
  const sharedWorldBlock = compileLocationWorldContinuityBlock({
    scene: params.scene,
    location: params.location ?? null,
    lightingClock: params.lightingClock ?? 'DAY',
    weather: params.weather ?? null,
    lineageNode: environmentLineage,
  });

  const compiledShots = params.shots.map((shot) => {
    const shotSpec = compileArtCraftShotProductionSpec({
      shotId: shot.shotId,
      sceneNumber: params.scene.sceneNumber,
      shotNumber: shot.shotNumber,
      stageFrameTier: shot.stageFrameTier ?? 'threejs_3d_blockout',
      durationSeconds: shot.durationSeconds,
      focalMm: shot.focalMm,
      cameraMoveClause: shot.cameraMoveClause ?? 'Locked 35mm cinema prime tripod frame',
      singleBeatActionClause: shot.singleBeatActionClause,
      involvesFreddie: shot.involvesFreddie,
      deliveryType: shot.deliveryType,
      speakerName: shot.speakerName,
      quoteFreeSpokenWords: shot.quoteFreeSpokenWords,
      candidateCharacterHandles: shot.candidateCharacterHandles,
      flowVoiceLocksByGroup: params.flowVoiceLocksByGroup,
      candidateBridge: shot.candidateBridge,
      useCanonicalBibleRegistry: params.useCanonicalBibleRegistry,
    });

    const hasSpoken =
      shot.deliveryType !== 'silent' &&
      Boolean(shot.quoteFreeSpokenWords && shot.quoteFreeSpokenWords.trim().length > 0);

    const dialogueStemPlan = hasSpoken
      ? compileDryDialogueBoothStemPlan({
          shotId: shot.shotId,
          sceneNumber: params.scene.sceneNumber,
          shotNumber: shot.shotNumber,
          durationSeconds: shot.durationSeconds,
          speakerDisplayName: shot.speakerName ?? 'Character',
          quoteFreeTranscript: shot.quoteFreeSpokenWords ?? '',
        })
      : null;

    const mastering4kPlan = planOnModelTrue4kMastering({
      shotId: shot.shotId,
      sceneNumber: params.scene.sceneNumber,
      shotNumber: shot.shotNumber,
    });

    return {
      shotSpec,
      dialogueStemPlan,
      mastering4kPlan,
    };
  });

  const creditBatchPlan = planFlowCreditSafeBatchSchedule({
    tier: params.creditTier ?? 'free_omni_flash',
    shots: compiledShots.map((entry, idx) => ({
      shotId: entry.shotSpec.shotId,
      flowInputMode: entry.shotSpec.flowInputMode,
      durationSeconds: params.shots[idx]?.durationSeconds ?? 6,
    })),
  });

  return {
    schema: 'craft-stage-production-v2.3',
    projectId: params.projectId,
    sceneNumber: params.scene.sceneNumber,
    sceneCode: `SC${String(params.scene.sceneNumber).padStart(3, '0')}`,
    environmentLineage,
    creditBatchPlan,
    sharedStyleBlock,
    sharedWorldBlock,
    shots: compiledShots,
  };
}


