import * as THREE from 'three';
import { HAIR_COLORS, HATS } from './headwear.js';

/*
 * The cast. Every preset shares the hero's body, so all actions, grips and expressions
 * work for all of them. A preset is data only:
 *
 * ageStage   body size, head size, stoop and wrinkles. See AGE_STAGES.
 * height     replaces the age stage's height, and `width` widens the body further
 * hair       a style from HAIR_STYLES in headwear.js, or 'none'; hairColor is one of HAIR_COLORS
 * hat        'police_cap' or 'delivery_cap', with hatColor
 * flatLids   heavy, straight upper lids, for tough characters
 * glasses, mustache, ring (on the left hand)
 *
 * Its look is made of independent settings, which a story or the interface may replace
 * one by one (see LOOK_KEYS):
 *
 * skinColor    head, hands and whatever else is bare. Never derived from the clothes, nor
 *              they from it. DEFAULT_SKIN for everyone.
 * outfitStyle  one of OUTFIT_STYLES
 * bottoms      'long', 'shorts' or 'skirt', where the style has a choice
 * topColor, pantsColor (also the skirt's), shoeColor
 *
 * details      parts that replace the style's own, as long as the character wears that style:
 *   sleeves, trim         colors. Sleeves follow the top, trim (cuffs and hem) is darker
 *   stripes               color of the stripes on collar, cuffs and hem
 *   plain                 cuffs and hem aren't ribbed
 *   sleeveCuffs           color of the cuffs, if not the trim's
 *   hood, strings, pocket hoodie parts. strings is a color
 *   knit                  ribbed all over
 *   shortSleeves          bare forearms
 *   collar                'crew' or 'fold', with collarColor
 *   open                  { color, bottom, low, high }: shirt showing in front, with its
 *                         half widths at the bottom and top
 *   placket               color of the bands along that opening
 *   lapels, tie, zip, buttons, belt, buckle   colors
 *   buttonHeights, closed where the buttons go, and how high a jacket is closed
 *   badge, letter, chestPockets, patches, pouches   small details
 *   pants, cuffs, ribbed  legs, their cuffs, and whether those are knitted
 *   shorts, skirt         bare knees, or { color, length } from 0 to 1 down the legs
 *   sole, lace
 */

export const AGE_STAGES = {
  kid: { height: 0.66, headScale: 1.12, hunch: 0, wrinkles: false },
  teen: { height: 1, headScale: 1, hunch: 0, wrinkles: false },
  adult: { height: 1.1, headScale: 1, hunch: 0, wrinkles: false },
  elderly: { height: 0.95, headScale: 1, hunch: 0.15, wrinkles: true },
};

const {
  'Jet Black': JET_BLACK, 'Light Brown': LIGHT_BROWN, 'Faded Elderly White': ELDERLY_WHITE,
} = HAIR_COLORS;
const GOLD = '#FFC93C';
const SILVER = '#E3E6EC';
const WHITE = '#FFFFFF';
const CREAM = '#F5EBD7';
const BLACK = '#2B2B33';
const JEANS = '#3E64A8';
const DARK_JEANS = '#2C3E66';
const NAVY = '#22315C';

/* ---------------------------------- Skin ---------------------------------- */

export const SKIN_COLORS = {
  'Pure White': '#FFFFFF',
  'Fair Peach': '#FDE2D2',
  'Warm Light': '#F1C27D',
  'Medium Tan': '#C68642',
  'Dark Brown': '#8D5524',
};
export const DEFAULT_SKIN = SKIN_COLORS['Pure White'];

/* --------------------------------- Outfits -------------------------------- */

const shade = (color, amount = 0.68) => `#${new THREE.Color(color).multiplyScalar(amount).getHexString()}`;
const tint = (color, amount = 0.17) => `#${new THREE.Color(color).lerp(new THREE.Color(WHITE), amount).getHexString()}`;
/** From 0 (black) to 1 (white). */
const brightness = (color) => {
  const { r, g, b } = new THREE.Color(color);
  return 0.21 * r + 0.72 * g + 0.07 * b;
};
/** A color that stands out against `color`. */
const contrasting = (color) => (brightness(color) > 0.55 ? BLACK : CREAM);

/** Trousers, shorts or a skirt with what goes under it. */
function bottomHalf(kind, color, { skirtLength = 0.8, tights = '#E9DCD2' } = {}) {
  if (kind === 'shorts') return { pants: color, shorts: true, cuffs: WHITE, ribbed: true };
  if (kind === 'skirt') return { pants: tights, skirt: { color, length: skirtLength } };
  return { pants: color, cuffs: tint(color) }; // Rolled up jeans.
}

/**
 * What characters can wear. `build` turns their colors into outfit parts. `bottoms` lists
 * the kinds it goes with, the usual one first. `colors` are what it comes in on someone who
 * normally wears another style. `palette` is what a random outfit picks from.
 */
export const OUTFIT_STYLES = {
  hoodie: {
    label: 'Hoodie & joggers',
    bottoms: ['long'],
    palette: {
      top: ['#2E8B57', '#2F5FE0', '#D9263E', '#FFD02E', '#8547D6', '#FF7DB0', '#FF8A1F', '#17B3BF', '#4B4F58'],
      pants: ['#7A7E85', '#C3C7CF', '#4B4F58', BLACK, '#27365F'],
      shoes: [WHITE, BLACK, '#D9263E', '#2F5FE0'],
    },
    build: ({ pantsColor }) => ({ hood: true, strings: WHITE, pocket: true, pants: pantsColor, ribbed: true }),
  },
  varsity_jacket: {
    label: 'Varsity jacket & jeans',
    bottoms: ['long'],
    palette: {
      top: ['#B3263A', '#1F3A7A', '#1E6B45', '#2A2A32', '#5B2A86', '#E0A100'],
      pants: [JEANS, DARK_JEANS, '#6F8FC4', BLACK],
      shoes: [WHITE, '#D9263E', BLACK],
    },
    build: ({ topColor, pantsColor }) => {
      const second = contrasting(topColor);
      return {
        sleeves: second, trim: topColor, stripes: second, letter: second, buttons: second, collar: 'crew',
        ...bottomHalf('long', pantsColor),
      };
    },
  },
  tshirt_shorts: {
    label: 'T-shirt',
    bottoms: ['shorts', 'long', 'skirt'],
    palette: {
      top: ['#EF3E3E', '#FF8A1F', '#FFD02E', '#3FB56B', '#17B3BF', '#3B78C9', '#FF8FC0', '#F4F4F6', BLACK],
      pants: [JEANS, DARK_JEANS, '#CDB386', '#7A7E85', '#5E6B3C', BLACK],
      shoes: [WHITE, '#D9263E', '#2F5FE0', BLACK],
    },
    build: ({ pantsColor, bottoms }) => ({
      collar: 'crew', shortSleeves: true, ...bottomHalf(bottoms, pantsColor, { skirtLength: 0.48 }),
    }),
  },
  cardigan_top: {
    label: 'Cardigan',
    bottoms: ['long', 'skirt'],
    palette: {
      top: ['#E58A7B', '#B784C9', '#5B86C9', '#7FA98A', '#C9923E', '#A8485E', '#8C7B6B'],
      pants: [JEANS, DARK_JEANS, '#6C5A94', '#3C4560', '#8A5A3A'],
      shoes: [WHITE, '#8C5A72', '#6B4A32', '#3A3038'],
    },
    build: ({ topColor, pantsColor, bottoms }) => ({
      knit: true, placket: shade(topColor), buttons: '#FFF3E0', collar: 'crew', collarColor: '#FFF6EA',
      open: { color: '#FFF6EA', bottom: 0.05, low: 0.07, high: 0.12 },
      ...bottomHalf(bottoms, pantsColor),
    }),
  },
  formal_suit: {
    label: 'Suit & tie',
    bottoms: ['long'],
    colors: { topColor: '#3A4358', pantsColor: '#343C50', shoeColor: '#3A2A22' },
    palette: {
      top: ['#3A4358', '#22315C', '#4A4D57', BLACK, '#6B5444', '#5A6B7F'],
      pants: ['#343C50', '#22315C', '#4A4D57', BLACK],
      shoes: ['#3A2A22', '#6B3F26', BLACK],
    },
    build: ({ topColor, pantsColor }) => ({
      trim: topColor, sleeveCuffs: WHITE, plain: true, collar: 'fold', collarColor: WHITE,
      open: { color: WHITE, bottom: 0.2, low: 0.03, high: 0.125 }, lapels: shade(topColor), tie: '#C2384D',
      closed: 0.2, buttons: shade(topColor, 0.35), buttonHeights: [0.08, 0.16],
      pants: pantsColor,
    }),
  },
  police_uniform: {
    label: 'Police uniform',
    bottoms: ['long'],
    colors: { topColor: '#2B3F78', pantsColor: NAVY, shoeColor: BLACK },
    palette: {
      top: ['#2B3F78', '#1F2F5E', '#26304A'],
      pants: [NAVY, '#1B2440', '#2A2E3A'],
      shoes: [BLACK, '#1F2026'],
    },
    build: ({ pantsColor }) => ({
      collar: 'fold', plain: true, buttons: GOLD, tie: '#1A2240', badge: true, chestPockets: true, patches: GOLD,
      belt: '#23222B', pouches: '#34333E', pants: pantsColor,
    }),
  },
  leather_jacket: {
    label: 'Leather jacket & dark jeans',
    bottoms: ['long'],
    colors: { topColor: '#33313C', pantsColor: '#2A3450', shoeColor: '#26242C' },
    palette: {
      top: ['#33313C', '#4A2F26', '#5C1F2B', '#3A3F4A'],
      pants: ['#2A3450', DARK_JEANS, BLACK],
      shoes: ['#26242C', '#4A2F26', WHITE],
    },
    build: ({ topColor, pantsColor }) => ({
      collar: 'fold', plain: true, lapels: shade(topColor, 0.5), zip: SILVER, closed: 0.4,
      open: { color: '#E9E9EE', bottom: 0.4, low: 0.02, high: 0.11 },
      belt: shade(topColor, 0.4), buckle: SILVER, ...bottomHalf('long', pantsColor),
    }),
  },
};

/** Soles and laces: pale on sneakers, and dark on dark dress shoes. */
function shoeParts(color, casual) {
  if (brightness(color) > 0.55) return { shoes: color, sole: '#D3D6DB', lace: '#B4B9C1' };
  if (casual) return { shoes: color, sole: '#EEF0F3', lace: WHITE };
  return { shoes: color, sole: shade(color, 0.4), lace: brightness(color) < 0.04 ? '#55525E' : shade(color, 0.4) };
}

/* ----------------------------------- Cast --------------------------------- */

const wear = (outfitStyle, topColor, pantsColor, shoeColor = WHITE, more = {}) => ({
  outfitStyle, topColor, pantsColor, shoeColor, ...more,
});
const friend = (label, hair, hairColor, look) => ({ label, ageStage: 'teen', hair, hairColor, ...look });

export const CHARACTER_PRESETS = {
  hero: {
    label: 'Hero',
    ageStage: 'teen',
    hair: 'none',
    ...wear('hoodie', '#2E8B57', '#7A7E85'),
  },

  friend_blue: friend('Friend Blue', 'spiky', JET_BLACK, wear('hoodie', '#2F5FE0', BLACK)),
  friend_red: friend('Friend Red', 'side_part', LIGHT_BROWN, wear('varsity_jacket', '#D9263E', JEANS)),
  friend_yellow: friend('Friend Yellow', 'curly', JET_BLACK, wear('hoodie', '#FFD02E', '#4B4F58')),
  friend_orange: friend('Friend Orange', 'messy_fringe', LIGHT_BROWN, wear('tshirt_shorts', '#FF8A1F', DARK_JEANS, WHITE, { bottoms: 'long' })),
  friend_purple: friend('Friend Purple', 'ponytail', JET_BLACK, wear('hoodie', '#8547D6', '#C3C7CF')),
  friend_cyan: friend('Friend Cyan', 'braids', LIGHT_BROWN, wear('tshirt_shorts', '#17B3BF', BLACK, WHITE, { bottoms: 'shorts' })),
  friend_pink: friend('Friend Pink', 'ribbon_ponytail', JET_BLACK, wear('hoodie', '#FF7DB0', DARK_JEANS)),
  friend_monochrome: friend('Friend Black & White', 'bob', LIGHT_BROWN, wear('varsity_jacket', '#2A2A32', '#8B8F98')),

  dad: {
    label: 'Dad',
    ageStage: 'adult',
    hair: 'short_crop',
    hairColor: LIGHT_BROWN,
    mustache: true,
    ...wear('formal_suit', '#3F5F8F', '#CDB386', '#8A5A3A'),
  },
  mom: {
    label: 'Mom',
    ageStage: 'adult',
    hair: 'bun',
    hairColor: LIGHT_BROWN,
    ring: true,
    ...wear('cardigan_top', '#E58A7B', JEANS),
  },
  elder_brother: {
    label: 'Elder Brother',
    ageStage: 'adult',
    height: 1.06,
    hair: 'messy_fringe',
    hairColor: JET_BLACK,
    ...wear('varsity_jacket', '#B3263A', JEANS),
  },
  elder_sister: {
    label: 'Elder Sister',
    ageStage: 'adult',
    height: 1.06,
    hair: 'long_straight',
    hairColor: JET_BLACK,
    ...wear('cardigan_top', '#5B86C9', DARK_JEANS),
  },
  younger_brother: {
    label: 'Younger Brother',
    ageStage: 'kid',
    hair: 'spiky',
    hairColor: LIGHT_BROWN,
    ...wear('tshirt_shorts', '#EF3E3E', '#3D6FC4', WHITE, { bottoms: 'shorts' }),
  },
  younger_sister: {
    label: 'Younger Sister',
    ageStage: 'kid',
    hair: 'pigtails',
    hairColor: LIGHT_BROWN,
    ...wear('tshirt_shorts', '#FF8FC0', '#4F7BC4', WHITE, { bottoms: 'skirt' }),
  },
  grandpa: {
    label: 'Grandpa',
    ageStage: 'elderly',
    hair: 'elder_sides',
    hairColor: ELDERLY_WHITE,
    glasses: true,
    ...wear('cardigan_top', '#8C6A4A', '#6E6A62', '#6B4A32'),
    // A sweater vest over a shirt.
    details: {
      sleeves: '#DCE8F5', collar: 'fold', collarColor: '#DCE8F5', placket: null, buttons: null,
      open: { color: '#DCE8F5', bottom: 0.46, low: 0.005, high: 0.12 }, cuffs: '#6E6A62',
    },
  },
  grandma: {
    label: 'Grandma',
    ageStage: 'elderly',
    hair: 'bun',
    hairColor: ELDERLY_WHITE,
    glasses: true,
    ...wear('cardigan_top', '#B784C9', '#6C5A94', '#8C5A72', { bottoms: 'skirt' }),
  },

  female_teacher: {
    label: 'Teacher (female)',
    ageStage: 'adult',
    hair: 'bun',
    hairColor: JET_BLACK,
    glasses: true,
    ...wear('cardigan_top', '#47557A', '#3C4560', '#3A3038', { bottoms: 'skirt' }),
  },
  male_teacher: {
    label: 'Teacher (male)',
    ageStage: 'adult',
    hair: 'side_part',
    hairColor: LIGHT_BROWN,
    glasses: true,
    ...wear('formal_suit', '#6B5444', '#4A4D57', '#6B3F26', { details: { tie: '#2F6B4F' } }),
  },
  principal: {
    label: 'Principal',
    ageStage: 'adult',
    hair: 'elder_sides',
    hairColor: ELDERLY_WHITE,
    glasses: true,
    ...wear('formal_suit', '#4A4D57', '#3F424B', BLACK, { details: { tie: '#2B3F78' } }),
  },
  businessman: {
    label: 'Businessman',
    ageStage: 'adult',
    hair: 'short_crop',
    hairColor: JET_BLACK,
    ...wear('formal_suit', NAVY, NAVY, BLACK),
  },
  police: {
    label: 'Police Officer',
    ageStage: 'adult',
    hair: 'short_crop',
    hairColor: JET_BLACK,
    hat: 'police_cap',
    hatColor: '#22315C',
    ...wear('police_uniform', '#2B3F78', NAVY, BLACK),
  },
  villain: {
    label: 'Villain',
    ageStage: 'adult',
    flatLids: true,
    width: 1.16 / 1.1, // 1.16 in all, next to a height of 1.1.
    hair: 'spiky',
    hairColor: JET_BLACK,
    ...wear('leather_jacket', '#33313C', '#2A3450', '#26242C', {
      details: { open: { color: '#8E1F33', bottom: 0.4, low: 0.02, high: 0.11 } },
    }),
  },
  delivery_boy: {
    label: 'Delivery Boy',
    ageStage: 'adult',
    hair: 'short_crop',
    hairColor: LIGHT_BROWN,
    hat: 'delivery_cap',
    hatColor: '#F28C1E',
    ...wear('tshirt_shorts', '#F28C1E', '#2F3B52', WHITE, { bottoms: 'long' }),
    // His company's jacket.
    details: {
      shortSleeves: false, collar: 'fold', collarColor: '#2F3B52', zip: SILVER, chestPockets: true, trim: '#2F3B52', cuffs: '#2F3B52',
    },
  },
};
/** The teacher's name in older stories. */
CHARACTER_PRESETS.teacher = CHARACTER_PRESETS.female_teacher;

export const DEFAULT_CHARACTER = 'hero';

/** The Character menu's sections. */
export const CHARACTER_SECTIONS = {
  'Hero & friends': [
    'hero', 'friend_blue', 'friend_red', 'friend_yellow', 'friend_orange', 'friend_purple', 'friend_cyan', 'friend_pink',
    'friend_monochrome',
  ],
  Family: [
    'dad', 'mom', 'elder_brother', 'elder_sister', 'younger_brother', 'younger_sister', 'grandpa', 'grandma',
  ],
  'School & city': [
    'female_teacher', 'male_teacher', 'principal', 'businessman', 'police', 'villain', 'delivery_boy',
  ],
};

let hairPreview = {};

/**
 * Tries out another hairstyle or hair color on everyone created from now on. `style` is
 * one of HAIR_STYLES, 'none', or one of HATS, which is worn over short hair. Without a
 * style or a color, characters keep their own.
 */
export function setHairPreview({ style, color } = {}) {
  hairPreview = {};
  // Other hairstyles don't fit under a hat, so choosing one takes it off.
  if (Object.hasOwn(HATS, style ?? '')) hairPreview = { hair: 'short_crop', hat: style, hatColor: HATS[style] };
  else if (style) hairPreview = { hair: style, hat: undefined };
  if (color) hairPreview.hairColor = color;
}

/** The parts of a look that can be replaced, each without touching the others. */
export const LOOK_KEYS = ['skinColor', 'outfitStyle', 'bottoms', 'topColor', 'pantsColor', 'shoeColor'];

function checkedLook(look) {
  const chosen = {};
  for (const [key, value] of Object.entries(look)) {
    if (!LOOK_KEYS.includes(key)) throw new Error(`Unknown look setting "${key}". Use: ${LOOK_KEYS.join(', ')}.`);
    if (value) chosen[key] = value;
  }
  if (chosen.outfitStyle && !Object.hasOwn(OUTFIT_STYLES, chosen.outfitStyle)) {
    throw new Error(`Unknown outfit style "${chosen.outfitStyle}". Use one of: ${Object.keys(OUTFIT_STYLES).join(', ')}.`);
  }
  return chosen;
}

let lookPreview = {};

/**
 * Tries out LOOK_KEYS on everyone, over their own look and any that a story gives them.
 * What is left out stays as it is. Characters that exist already follow after refreshLook().
 */
export function setLookPreview(look = {}) {
  lookPreview = checkedLook(look);
}

/** A random outfitStyle, topColor, pantsColor and shoeColor. Never touches skin or hair. */
export function randomOutfit(random = Math.random) {
  const pick = (list) => list[Math.floor(random() * list.length)];
  const outfitStyle = pick(Object.keys(OUTFIT_STYLES));
  const { top, pants, shoes } = OUTFIT_STYLES[outfitStyle].palette;
  return { outfitStyle, topColor: pick(top), pantsColor: pick(pants), shoeColor: pick(shoes) };
}

/**
 * A preset with its age stage, its `look` (any of LOOK_KEYS) and the interface's previews
 * filled in, and the `outfit` parts that follow from them.
 */
export function characterPreset(name, look = {}) {
  if (!Object.hasOwn(CHARACTER_PRESETS, name)) {
    throw new Error(`Unknown character "${name}". Use one of: ${Object.keys(CHARACTER_PRESETS).join(', ')}.`);
  }
  const preset = CHARACTER_PRESETS[name];
  const chosen = { ...checkedLook(look), ...lookPreview };
  const outfitStyle = chosen.outfitStyle ?? preset.outfitStyle;
  const style = OUTFIT_STYLES[outfitStyle];
  const own = outfitStyle === preset.outfitStyle;
  const { topColor, pantsColor, shoeColor } = { ...preset, ...(own ? {} : style.colors), ...chosen };
  // A kind this style doesn't come with gives way to one it does.
  const bottoms = [chosen.bottoms, preset.bottoms, style.bottoms[0]].find((kind) => style.bottoms.includes(kind));
  const casual = ['hoodie', 'varsity_jacket', 'tshirt_shorts'].includes(outfitStyle);
  const outfit = {
    top: topColor,
    trim: shade(topColor),
    ...style.build({ topColor, pantsColor, bottoms }),
    ...shoeParts(shoeColor, casual),
    ...(own ? preset.details : {}),
  };
  return {
    width: 1,
    hairColor: JET_BLACK,
    ...AGE_STAGES[preset.ageStage],
    ...preset,
    ...hairPreview,
    skinColor: chosen.skinColor ?? preset.skinColor ?? DEFAULT_SKIN,
    outfitStyle,
    bottoms,
    topColor,
    pantsColor,
    shoeColor,
    outfit,
  };
}
