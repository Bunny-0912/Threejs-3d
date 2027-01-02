import { MUSIC_MOODS, SOUND_EFFECTS } from '../audio/soundEngine.js';
import { CAMERA_MOVES, CAMERA_SHOTS } from '../camera/cameraDirector.js';
import { CHARACTER_PRESETS, LOOK_KEYS } from '../engine/characterSystem/characterPresets.js';
import { EXPRESSIONS } from '../engine/characterSystem/faceTexture.js';
import { HAIR_STYLES } from '../engine/characterSystem/headwear.js';
import { HERO_ACTIONS } from '../engine/characterSystem/heroCharacter.js';
import { VEHICLES } from '../props/vehicles.js';
import { ENVIRONMENT_SECTIONS, OPEN_FIELD, TIMES_OF_DAY } from '../scenes/environments.js';

/* Every name a storyboard may use. The script parser checks stories against these lists. */

export const TRANSITIONS = ['cut', 'fade_black', 'whip_pan', 'iris_wipe'];
export const FILTERS = ['letterbox_bars', 'flashback_sepia', 'bw_memory'];
export const EFFECTS = ['impact_burst', 'running_dust', 'sweat_drop', 'anger_vein', 'question_mark', 'heart_pop'];
export const HAND_PROPS = ['phone', 'money_bag', 'book', 'paper'];

/**
 * Things characters do on top of HERO_ACTIONS: walking somewhere, entering and leaving
 * through the door, turning the head, bouncing, and driving the scene's vehicle.
 */
export const STORY_ACTIONS = [
  'walk_toward_camera', 'walk_away', 'walk_turn_away', 'walk_through_door', 'leave_through_door', 'head_turn', 'pop_bounce', 'drive_forward',
];

export const CATALOG = {
  character: Object.keys(CHARACTER_PRESETS),
  hair: ['none', ...Object.keys(HAIR_STYLES)],
  look: LOOK_KEYS,
  expression: EXPRESSIONS,
  action: [...Object.keys(HERO_ACTIONS), ...STORY_ACTIONS],
  vehicle: Object.keys(VEHICLES),
  location: [OPEN_FIELD, ...Object.values(ENVIRONMENT_SECTIONS).flat().map(({ name }) => name)],
  timeOfDay: Object.keys(TIMES_OF_DAY),
  shot: CAMERA_SHOTS,
  move: CAMERA_MOVES,
  transition: TRANSITIONS,
  filter: FILTERS,
  vfx: EFFECTS,
  prop: HAND_PROPS,
  mood: MUSIC_MOODS,
  sfx: SOUND_EFFECTS,
};

/** Where characters stand, [x, z]. 'seat', 'bed' and 'door' depend on the location. */
export const SPOTS = {
  center: [0, -0.5], left: [-1.35, -0.5], right: [1.35, -0.5], far_left: [-2.75, 0.1], far_right: [2.75, 0.1],
  back: [0, -2.7], back_left: [-1.7, -2.6], back_right: [1.7, -2.6], front: [0, 1.2],
  door: null, seat: null, bed: null,
};
/** The usual places for one, two, three... characters. */
export const GROUPS = [
  ['center'], ['left', 'right'], ['far_left', 'center', 'far_right'], ['far_left', 'left', 'right', 'far_right'],
  ['far_left', 'left', 'center', 'right', 'far_right'],
];

const NO_DOOR = [OPEN_FIELD, 'playground', 'city_street', 'railway_crossing'];
const OUTDOORS = [...NO_DOOR, 'porch_yard'];
export const BACK_WALL = -7;

/** The middle of a location's door, { x, y }, or null where there is none. */
export const doorOf = (location) => (NO_DOOR.includes(location) ? null : location === 'porch_yard' ? { x: -2.9, y: 0.3 } : { x: -5.3, y: 0 });
export const isIndoor = (location) => !OUTDOORS.includes(location);

/**
 * Where vehicles drive: along `axis`, in the lane at `lane` of the other axis. Like in the
 * US they keep to the right, so the direction decides the lane.
 */
export const ROADS = {
  city_street: { axis: 'x', forward: -5.4, backward: -10.6, y: 0 },
  open_field: { axis: 'x', forward: -5, backward: -9.5, y: 0 },
  railway_crossing: { axis: 'z', forward: -1.75, backward: 1.75, y: 0 },
};
