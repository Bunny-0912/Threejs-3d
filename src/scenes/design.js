import * as THREE from 'three';
import { ACCENTS, COLORS, createDice, darker, lighter, mix, wallTint } from './kit.js';

/*
 * What a place looks like in one story. Every story gets designs of its own: colors, wall
 * coverings, floors, windows, furniture styles and the order of the furniture. They follow
 * from the story's seed, whose home it is, and the place, so they are the same in all its
 * parts. What the script says about a place always wins: see DETAILS.
 *
 * A design without any of this, null, is the fixed set as locations.js describes it.
 */

/* ------------------------------ What can be told -------------------------- */

export const WALL_STYLES = ['plain', 'brick', 'blocks', 'metro', 'tiles', 'boards', 'planks', 'stripes', 'panels', 'dots', 'diamonds', 'stars', 'leaves'];
export const FLOOR_STYLES = ['planks', 'herringbone', 'tiles', 'checker', 'terrazzo', 'slabs', 'carpet'];
export const FURNITURE_STYLES = ['classic', 'modern', 'rustic', 'retro', 'luxury'];
export const WOODS = { birch: '#DFAE70', oak: '#C98A4B', walnut: '#8A5330', cherry: '#A9502F', cream: '#E9D9B4', gray: '#A59A92' };
/** Plain words for colors, for scripts that say "a blue kitchen". */
export const COLOR_WORDS = {
  red: '#C9473C', orange: '#E58A45', yellow: '#F0C65E', green: '#6FA864', teal: '#4F9E9A', blue: '#4F7FC0', sky: '#7CB4DC', navy: '#3F5F9C',
  purple: '#8E5BB8', pink: '#DE86A2', brown: '#A9764A', beige: '#DDBF8A', gray: '#97A0B2', grey: '#97A0B2', black: '#4A4560', white: '#E6DCC6', mint: '#7FC4B4', olive: '#A9A552', gold: '#E0A83E',
};

const color = 'a color, such as "blue" or "#4F7FC0"';
/** Everything a story can say about a place: the words it may use, or `color`. */
export const DETAILS = {
  wallColor: color, accentColor: color, doorColor: color, roofColor: color,
  wallStyle: WALL_STYLES, lowerColor: color, lowerStyle: ['none', ...WALL_STYLES], floorColor: color, floorStyle: FLOOR_STYLES,
  curtains: color, windows: ['none', 'small', 'normal', 'large'], furniture: FURNITURE_STYLES, wood: Object.keys(WOODS),
  size: ['small', 'normal'], condition: ['new', 'old', 'messy', 'old_messy'],
};
/** Outdoors only these have something to change. Rooms take all but the roof. */
const OUTDOORS = {
  front_yard: ['wallColor', 'wallStyle', 'roofColor', 'doorColor'], school_gate: ['wallColor', 'wallStyle', 'roofColor'], train_station: ['roofColor'], alley: ['wallColor'],
  backyard: ['roofColor'], playground: ['roofColor'], park: ['roofColor'], railway_crossing: ['roofColor'],
};
const counts = (key, location, outdoors) => (outdoors ? (OUTDOORS[location] ?? []).includes(key) : key !== 'roofColor');

/** What is wrong with a detail of a `location`, or null. A whole home has none. */
export function detailProblem(key, value, location = null, outdoors = false) {
  const allowed = DETAILS[key];
  if (!allowed) return `unknown detail "${key}". Use: location, home, props, ${Object.keys(DETAILS).join(', ')}`;
  if (location && !counts(key, location, outdoors)) return `"${key}" changes nothing in ${location}`;
  if (key === 'curtains' && value === 'none') return null;
  const fits = allowed === color ? /^#[0-9a-f]{6}$/i.test(value) || Object.hasOwn(COLOR_WORDS, String(value).toLowerCase()) : allowed.includes(value);
  return fits ? null : `"${key}" must be ${allowed === color ? `${color}. Words: ${Object.keys(COLOR_WORDS).join(', ')}` : `one of: ${allowed.join(', ')}`}`;
}
export const colorOf = (value) => COLOR_WORDS[String(value).toLowerCase()] ?? value;
/** The details that count at a location, of those told about a whole home. */
export const detailsFor = (details, location, outdoors) => Object.fromEntries(Object.entries(details).filter(([key]) => counts(key, location, outdoors)));

/* ------------------------------- What is chosen --------------------------- */

/** Strong enough for the white heads to stand out. */
const WALLS = {
  ochre: '#E9B562', honey: '#F0C65E', apricot: '#E9A868', coral: '#E0866F', clay: '#D9875A', brick: '#C4633F', rose: '#D9809A', plum: '#8E5BB8', lilac: '#A48AD0', navy: '#3F5F9C',
  blue: '#4F7FC0', sky: '#7CB4DC', teal: '#4F9E9A', mint: '#7FC4B4', sage: '#9DBB7C', olive: '#A9A552', forest: '#4F8A5E', wine: '#8A3F4A', sand: '#DDBF8A', slate: '#6C7FA6',
};
const DARK_WALLS = ['wine', 'plum', 'navy', 'forest', 'brick', 'slate'];
const WOOD_FLOORS = ['#B9763C', '#A8642F', '#D69A58', '#8A5330', '#C98A4B', '#B08A6A'];
const STONE_FLOORS = ['#E6D3AE', '#CFC8B4', '#C79A7A', '#A9B8B0', '#D9B98A', '#B7AEBE'];
const CARPETS = ['#7C6A8C', '#4F6C94', '#8C5A5A', '#5F8472', '#A9764A', '#4B2F55'];
const ROOFS = ['#D9633F', '#B8503C', '#4F6C94', '#4F8A5E', '#7E4F6E', '#8A5A3C'];
const SIDINGS = ['brick', 'boards', 'planks', 'blocks', 'plain'];

const PAPERS = ['stripes', 'dots', 'diamonds', 'leaves', 'plain', 'brick', 'panels'];
/** What suits a kind of room: its upper and lower walls and its floor. */
const TASTES = {
  home: { upper: PAPERS, lower: ['none', 'planks', 'panels', 'boards', 'plain'], floor: ['planks', 'herringbone', 'carpet', 'planks'] },
  kids: { upper: ['stars', 'dots', 'stripes', 'diamonds', 'leaves'], lower: ['none', 'planks', 'plain', 'panels'], floor: ['planks', 'carpet', 'herringbone', 'checker'] },
  wet: { upper: ['plain', 'leaves', 'dots', 'stripes', 'boards'], lower: ['metro', 'tiles', 'boards', 'planks'], floor: ['checker', 'tiles', 'terrazzo', 'slabs'] },
  public: { upper: ['plain', 'blocks', 'stripes', 'brick'], lower: ['plain', 'planks', 'blocks', 'panels', 'tiles'], floor: ['tiles', 'terrazzo', 'planks', 'slabs', 'checker'] },
  eat: { upper: ['brick', 'stripes', 'plain', 'diamonds', 'boards'], lower: ['panels', 'metro', 'planks', 'tiles'], floor: ['planks', 'checker', 'herringbone', 'tiles'] },
  hall: { upper: ['stripes', 'plain', 'diamonds', 'panels'], lower: ['panels', 'planks', 'plain'], floor: ['carpet'] },
  workshop: { upper: ['brick', 'blocks', 'boards', 'planks'], lower: ['none', 'plain', 'blocks', 'metro'], floor: ['slabs', 'tiles'] },
  court: { upper: ['brick', 'blocks', 'plain', 'boards'], lower: ['planks', 'plain', 'blocks'], floor: ['planks'] },
};
const TASTE_OF = {
  living_room: 'home', dining_room: 'home', bedroom: 'home', library: 'home', principal_office: 'home', kids_room: 'kids', toy_shop: 'kids',
  kitchen: 'wet', bathroom: 'wet', restroom: 'wet', science_lab: 'wet', hospital_room: 'wet', bakery: 'wet', supermarket: 'wet',
  classroom: 'public', school_hallway: 'public', school_cafeteria: 'public', office: 'public', meeting_room: 'public', police_station: 'public', gym: 'public',
  cafe: 'eat', restaurant: 'eat', cinema_hall: 'hall', garage: 'workshop', school_gym: 'court',
};

const hueOf = (value) => new THREE.Color(value).getHSL({}).h;
const apart = (a, b) => Math.min(Math.abs(hueOf(a) - hueOf(b)), 1 - Math.abs(hueOf(a) - hueOf(b)));
const isColored = (value) => new THREE.Color(value).getHSL({}).s > 0.15;
/** Seen by many people over many years. */
const faded = (value) => darker(mix(value, '#B7A37E', 0.34), 0.06);

/**
 * The design of a `location`. `spec` is { variant, home, turn, name } and DETAILS: `variant` is another
 * try for the same place, `turn` counts the homes of a story, which take turns with the
 * furniture styles so that they differ, and `name` tells two such places in one home apart.
 */
export function designOf(location, seed, spec, { indoors, original }) {
  if (!spec) return null;
  const { variant = 0, home = '', turn = 0, name = '' } = spec;
  const told = Object.fromEntries(Object.entries(DETAILS).filter(([key]) => spec[key] != null)
    .map(([key, kind]) => [key, kind === color && spec[key] !== 'none' ? colorOf(spec[key]) : spec[key]]));
  const roll = (part) => createDice(`${seed}|${home}|${name}|${location}|${variant}|design ${part}`);
  // A home keeps its style and wood in every room.
  const own = createDice(`${seed}|homes`);
  const furniture = told.furniture ?? own.shuffle(FURNITURE_STYLES.slice(0, 4))[turn % 4];
  const woodName = told.wood ?? own.shuffle(Object.keys(WOODS))[turn % 6];
  const old = told.condition?.startsWith('old') ?? false;
  const worn = (value) => (old ? faded(value) : value);

  const names = location === 'cinema_hall' ? DARK_WALLS : Object.keys(WALLS);
  const wallName = roll('wall').pick(names);
  const wall = worn(wallTint(told.wallColor ?? WALLS[wallName]));
  const accents = roll('accents').shuffle(ACCENTS);
  // Furniture in the color of the wall behind it would not be seen.
  const free = isColored(wall) ? [...accents.filter((value) => apart(value, wall) > 0.07), ...accents.filter((value) => apart(value, wall) <= 0.07)] : accents;
  if (told.accentColor) free.unshift(told.accentColor);
  const common = { seed, location, old, messy: told.condition?.endsWith('messy') ?? false, furniture, told, mirrored: roll('sides').chance(0.5), dice: roll };
  const palette = { ...original, wall, accents: free.slice(0, 5).map(worn), wood: worn(WOODS[woodName]), style: furniture };

  if (!indoors) {
    const siding = told.wallStyle ?? roll('siding').pick(SIDINGS);
    const roof = told.roofColor ?? roll('roof').pick(ROOFS.filter((value) => apart(value, wall) > 0.03 || !isColored(wall)));
    const trees = roll('trees');
    return {
      ...common, siding, roof, palette,
      trees: { round: trees.pick(['round', 'round', 'tall', 'birch']), tall: trees.pick(['tall', 'pine', 'birch']), blossom: trees.pick(['blossom', 'round', 'blossom']), birch: trees.pick(['birch', 'tall', 'round']), pine: trees.pick(['pine', 'pine', 'round']), palm: 'palm' },
      signature: [told.wallColor ?? wallName, siding, roof, common.mirrored, trees.pick([1, 2, 3, 4]), free[0], free[1]].map(String),
    };
  }

  const taste = TASTES[TASTE_OF[location]];
  const walls = roll('walls');
  const upper = told.wallStyle ?? walls.pick(taste.upper);
  const lower = told.lowerStyle ?? walls.pick(taste.lower.filter((style) => style === 'none' || style !== upper));
  const lowerColor = told.lowerColor ?? walls.pick([darker(wall, 0.34), WOODS[woodName], mix(free[0], wall, 0.12), mix(free[1], wall, 0.12), '#EBD9AE'].filter((value) => value !== wall));
  const ground = roll('floor');
  const floor = told.floorStyle ?? ground.pick(taste.floor);
  const floors = ['planks', 'herringbone'].includes(floor) ? WOOD_FLOORS : floor === 'carpet' ? CARPETS : STONE_FLOORS;
  palette.floor = worn(told.floorColor ?? ground.pick(floors));
  palette.trim = worn(roll('trim').pick({ rustic: ['#C98A4B', '#A9662F'], modern: ['#EFE6D2', '#5A5470'], luxury: ['#E0B65A', '#F0DDB4'] }[furniture] ?? ['#F6E9CC', '#E9C88C', '#EFE3C9']));
  const openings = roll('windows');
  const curtains = openings.chance(0.7);
  return {
    ...common, palette,
    room: {
      upper, lower: lower === 'none' ? undefined : lower, floor,
      lowerColor: worn(lowerColor),
      accent: worn(walls.chance(0.6) ? lighter(wall, 0.3) : darker(wall, 0.16)),
      floorAccent: worn(floor === 'checker' ? mix(free[0], '#8A5330', 0.25) : lighter(palette.floor, 0.4)),
      trim: palette.trim, beams: furniture === 'rustic' && roll('beams').chance(0.7),
    },
    rail: lower === 'none' ? 0 : walls.range(0.82, 1.18),
    doorColor: worn(told.doorColor ?? roll('door').pick([free[0], free[1], free[2], WOODS[woodName]])),
    window: {
      count: told.windows === 'none' ? 0 : 1,
      wide: { small: 0.68, large: 1.25 }[told.windows] ?? openings.range(0.85, 1.12),
      tall: { small: 0.66, large: 1.2 }[told.windows] ?? openings.range(0.86, 1.14),
      curtains: told.curtains === 'none' ? null : told.curtains ? worn(told.curtains) : curtains ? worn(openings.pick(free.slice(0, 4))) : null,
      // Curtains that were asked for also hang where the set has none.
      always: Boolean(told.curtains) && told.curtains !== 'none',
    },
    small: told.size === 'small',
    signature: [told.wallColor ?? wallName, upper, lower, floor, palette.floor, lowerColor, free[0], roll('order').pick([1, 2, 3, 4, 5, 6])].map(String),
  };
}

/* ------------------------------- No repeats -------------------------------- */

const placeKey = ({ location, design }) => [design.home, design.name, location].filter(Boolean).join(' / ');
const shared = (a, b) => a.filter((value, i) => value === b[i]).length;
const ALIKE = 3; // Of the 7 or 8 things in a signature. More than these look like the same place.

/**
 * Decides on the designs of all scenes of an episode that checkEpisode() returned, and
 * returns its entry for the record: { homes, places: { key: { variant, signature } } }.
 * `record` has the entries of all stories by seed. Places this story has in it already keep
 * their design. New ones take the first that is not like any other story's, or like the same
 * place in somebody else's home.
 */
export function chooseDesigns(episode, record, describe) {
  const own = structuredClone(record[episode.seed] ?? { homes: [], places: {} });
  if (episode.designs === 'fixed') return null;
  const others = Object.entries(record).filter(([seed]) => seed !== episode.seed).flatMap(([, { places }]) => Object.entries(places));
  const scenes = episode.parts.flatMap((part) => part.scenes.flatMap((scene) => [scene, ...scene.beats.flatMap(({ split }) => split ?? [])]));
  const used = new Set();
  for (const scene of scenes) {
    if (!describe(scene.location)) continue; // The open field has nothing to design.
    const { design, location } = scene;
    if (!own.homes.includes(design.home)) own.homes.push(design.home);
    design.turn = own.homes.indexOf(design.home);
    const key = placeKey(scene);
    used.add(key);
    const at = (variant) => designOf(location, episode.seed, { ...design, variant }, describe(location)).signature;
    if (!own.places[key]) {
      const rivals = [...others, ...Object.entries(own.places)].filter(([, place]) => place.location === location).map(([, { signature }]) => signature);
      let best = null;
      for (let variant = 0; variant < 60 && !(best?.alike <= ALIKE); variant += 1) {
        const signature = at(variant);
        const alike = Math.max(0, ...rivals.map((rival) => shared(signature, rival)));
        if (!best || alike < best.alike) best = { variant, alike };
      }
      own.places[key] = { location, variant: best.variant };
    }
    own.places[key].signature = at(own.places[key].variant);
    design.variant = own.places[key].variant;
  }
  own.places = Object.fromEntries(Object.entries(own.places).filter(([key]) => used.has(key)));
  return own;
}
