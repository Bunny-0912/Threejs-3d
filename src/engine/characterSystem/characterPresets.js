import { HAIR_COLORS, HATS } from './headwear.js';

/*
 * The cast. Every preset shares the hero's body, so all actions, grips and expressions
 * work for all of them. A preset is data only:
 *
 * ageStage   body size, head size, stoop and wrinkles. See AGE_STAGES.
 * height     replaces the age stage's height, and `width` widens the body further
 * hair       a style from HAIR_STYLES in headwear.js, or 'none'; hairColor is one of HAIR_COLORS
 * hat        'police_cap' or 'delivery_cap', with hatColor
 * glasses, mustache, ring (on the left hand)
 *
 * outfit:
 *   top, sleeves, trim    colors. Sleeves follow the top, trim (cuffs and hem) is darker
 *   hood, strings, pocket hoodie parts. strings is a color
 *   shortSleeves          bare forearms
 *   collar                'crew' or 'fold', with collarColor
 *   open                  { color, bottom, low, high }: shirt showing in front, with its
 *                         half widths at the bottom and top
 *   lapels, tie, zip, buttons, belt   colors
 *   badge, letter, chestPockets       small chest details
 *   pants, cuffs, ribbed  trousers, their cuffs, and whether those are knitted
 *   shorts, skirt         bare knees, or { color, length } from 0 to 1 down the legs
 *   shoes, sole, lace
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
const WHITE = '#FFFFFF';
const BLACK = '#2B2B33';
const JEANS = '#3E64A8';
const JEANS_ROLL = '#7C9BD1';
const DARK_JEANS = '#2C3E66';

const hoodie = (top, pants, extra = {}) => ({
  top, hood: true, strings: WHITE, pocket: true, pants, ribbed: true, ...extra,
});
const jeans = { pants: JEANS, cuffs: JEANS_ROLL };
const varsity = (top, sleeves, extra = {}) => ({
  top, sleeves, trim: sleeves, collar: 'crew', buttons: WHITE, letter: WHITE, ...extra,
});
const friend = (label, hair, hairColor, outfit) => ({ label, ageStage: 'teen', hair, hairColor, outfit });

export const CHARACTER_PRESETS = {
  hero: {
    label: 'Hero',
    ageStage: 'teen',
    hair: 'none',
    outfit: hoodie('#2E8B57', '#7A7E85', { trim: '#26734D' }),
  },

  friend_blue: friend('Friend Blue', 'spiky', JET_BLACK, hoodie('#2F5FE0', BLACK)),
  friend_red: friend('Friend Red', 'side_part', LIGHT_BROWN, {
    top: '#D9263E', collar: 'fold', zip: '#E3E6EC', ribbed: true, ...jeans,
  }),
  friend_yellow: friend('Friend Yellow', 'curly', JET_BLACK, hoodie('#FFD02E', '#4B4F58')),
  friend_orange: friend('Friend Orange', 'messy_fringe', LIGHT_BROWN, {
    top: '#FF8A1F', collar: 'fold', zip: '#E3E6EC', pants: '#27365F',
  }),
  friend_purple: friend('Friend Purple', 'ponytail', JET_BLACK, hoodie('#8547D6', '#C3C7CF')),
  friend_cyan: friend('Friend Cyan', 'braids', LIGHT_BROWN, {
    top: '#17B3BF', collar: 'crew', pants: BLACK, ribbed: true,
  }),
  friend_pink: friend('Friend Pink', 'ribbon_ponytail', JET_BLACK, hoodie('#FF7DB0', DARK_JEANS, { ribbed: false })),
  friend_monochrome: friend('Friend Black & White', 'bob', LIGHT_BROWN, varsity('#2A2A32', '#F4F4F6', { pants: '#8B8F98' })),

  dad: {
    label: 'Dad',
    ageStage: 'adult',
    hair: 'short_crop',
    hairColor: LIGHT_BROWN,
    mustache: true,
    outfit: {
      top: '#3B78C9', collar: 'fold', buttons: WHITE, shortSleeves: true,
      belt: '#6B4A32', pants: '#CDB386', shoes: '#8A5A3A', sole: '#5A3B28', lace: '#5A3B28',
    },
  },
  mom: {
    label: 'Mom',
    ageStage: 'adult',
    hair: 'bun',
    hairColor: LIGHT_BROWN,
    ring: true,
    outfit: {
      top: '#E58A7B', open: { color: '#FFF6EA', bottom: 0.05, low: 0.07, high: 0.12 }, collar: 'crew', ...jeans,
    },
  },
  elder_brother: {
    label: 'Elder Brother',
    ageStage: 'adult',
    height: 1.06,
    hair: 'messy_fringe',
    hairColor: JET_BLACK,
    outfit: varsity('#B3263A', '#F5EBD7', jeans),
  },
  elder_sister: {
    label: 'Elder Sister',
    ageStage: 'adult',
    height: 1.06,
    hair: 'long_straight',
    hairColor: JET_BLACK,
    outfit: {
      top: '#5B86C9', collar: 'fold', open: { color: WHITE, bottom: 0.05, low: 0.06, high: 0.11 },
      pants: DARK_JEANS, cuffs: JEANS_ROLL,
    },
  },
  younger_brother: {
    label: 'Younger Brother',
    ageStage: 'kid',
    hair: 'spiky',
    hairColor: LIGHT_BROWN,
    outfit: { top: '#EF3E3E', collar: 'crew', shortSleeves: true, shorts: true, pants: '#3D6FC4', cuffs: WHITE, ribbed: true },
  },
  younger_sister: {
    label: 'Younger Sister',
    ageStage: 'kid',
    hair: 'pigtails',
    hairColor: LIGHT_BROWN,
    outfit: {
      top: '#FF8FC0', collar: 'crew', skirt: { color: '#4F7BC4', length: 0.48 }, pants: WHITE, cuffs: '#FF8FC0', ribbed: true,
    },
  },
  grandpa: {
    label: 'Grandpa',
    ageStage: 'elderly',
    hair: 'elder_sides',
    hairColor: ELDERLY_WHITE,
    glasses: true,
    outfit: {
      top: '#8C6A4A', sleeves: '#DCE8F5', collar: 'fold', collarColor: '#DCE8F5',
      open: { color: '#DCE8F5', bottom: 0.46, low: 0.005, high: 0.12 },
      pants: '#6E6A62', shoes: '#6B4A32', sole: '#46301F', lace: '#46301F',
    },
  },
  grandma: {
    label: 'Grandma',
    ageStage: 'elderly',
    hair: 'bun',
    hairColor: ELDERLY_WHITE,
    glasses: true,
    outfit: {
      top: '#B784C9', collar: 'crew', open: { color: '#FFF3F7', bottom: 0.05, low: 0.05, high: 0.1 },
      skirt: { color: '#6C5A94', length: 0.84 }, pants: '#E9DCD2', shoes: '#8C5A72', sole: '#5C3A4B', lace: '#5C3A4B',
    },
  },

  teacher: {
    label: 'Teacher',
    ageStage: 'adult',
    hair: 'bun',
    hairColor: JET_BLACK,
    glasses: true,
    outfit: {
      top: '#47557A', open: { color: WHITE, bottom: 0.05, low: 0.04, high: 0.12 }, lapels: '#364263', tie: '#C2384D',
      pants: '#3C4560', shoes: '#3A3038', sole: '#211B22', lace: '#211B22',
    },
  },
  police: {
    label: 'Police Officer',
    ageStage: 'adult',
    hair: 'short_crop',
    hairColor: JET_BLACK,
    hat: 'police_cap',
    hatColor: '#22315C',
    outfit: {
      top: '#2B3F78', collar: 'fold', buttons: GOLD, tie: '#1A2240', badge: true, chestPockets: true,
      belt: '#23222B', pants: '#22315C', shoes: '#2B2B33', sole: '#17171C', lace: '#4A4A55',
    },
  },
  villain: {
    label: 'Villain',
    ageStage: 'adult',
    width: 1.16 / 1.1, // 1.16 in all, next to a height of 1.1.
    hair: 'spiky',
    hairColor: JET_BLACK,
    outfit: {
      top: '#33313C', collar: 'fold', open: { color: '#8E1F33', bottom: 0.05, low: 0.03, high: 0.11 }, lapels: '#1F1D26',
      belt: '#17161C', pants: '#2A3450', shoes: '#26242C', sole: '#131217', lace: '#55525E',
    },
  },
  delivery_boy: {
    label: 'Delivery Boy',
    ageStage: 'adult',
    hair: 'short_crop',
    hairColor: LIGHT_BROWN,
    hat: 'delivery_cap',
    hatColor: '#F28C1E',
    outfit: {
      top: '#F28C1E', collar: 'fold', collarColor: '#2F3B52', zip: '#E3E6EC', chestPockets: true, trim: '#2F3B52', pants: '#2F3B52',
    },
  },
};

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
  'School & city': ['teacher', 'police', 'villain', 'delivery_boy'],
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

/** A preset with its age stage and any hair preview filled in. */
export function characterPreset(name) {
  if (!Object.hasOwn(CHARACTER_PRESETS, name)) {
    throw new Error(`Unknown character "${name}". Use one of: ${Object.keys(CHARACTER_PRESETS).join(', ')}.`);
  }
  const preset = CHARACTER_PRESETS[name];
  return { width: 1, hairColor: JET_BLACK, ...AGE_STAGES[preset.ageStage], ...preset, ...hairPreview };
}
