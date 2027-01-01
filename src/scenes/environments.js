import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DOOR_ACTION, RIG } from '../engine/characterSystem/heroCharacter.js';
import { OUTLINE_COLOR, toonMaterial } from '../engine/characterSystem/toon.js';

/*
 * Sets for the stories: 14 American locations, standing on y = 0 around the origin, where
 * the characters act. Everything in a set follows from its location and the episode's seed,
 * so the parts of a video rendered on different days match exactly.
 *
 * Rooms are open towards the camera (+z), like a stage. The space in front of the back wall
 * and around the origin stays free for the characters.
 */

export const TIMES_OF_DAY = { day: 'Day', sunset: 'Sunset', night: 'Night' };
export const DEFAULT_SEED = 'EP-1001';
export const OPEN_FIELD = 'open_field';

const INK = 0.02;
const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;

const mix = (from, to, amount) => `#${new THREE.Color(from).lerp(new THREE.Color(to), amount).getHexString()}`;
const darker = (color, amount = 0.2) => mix(color, '#3A2E5C', amount);
const lighter = (color, amount = 0.4) => mix(color, '#FFFFFF', amount);

/* ---------------------------------- Seeds --------------------------------- */

/** Dice that always fall the same way for the same text. */
function createDice(text) {
  let state = 2166136261;
  for (let i = 0; i < text.length; i += 1) state = Math.imul(state ^ text.charCodeAt(i), 16777619);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next();
  const dice = {
    next,
    range: (from, to) => from + (to - from) * next(),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (probability) => next() < probability,
    shuffle(list) {
      const result = [...list];
      for (let i = result.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    },
  };
  return dice;
}

/** A seed for a brand-new episode. Only call this when the user asks for a new look. */
export function newEpisodeSeed(previous) {
  let seed;
  do seed = `EP-${100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)}`;
  while (seed === previous);
  return seed;
}

/* --------------------------------- Lighting ------------------------------- */

/*
 * `shade` is what surfaces get out of the light, `sun` the main light, `fill` a softer one
 * from the other side and `lamp` a pool of light from above. They add up to about 1, which
 * shows colors unchanged and keeps white heads white.
 */
const LIGHTING = {
  field: {
    day: { shade: [0.58, 0.57, 0.68], sun: [0.42, 0.43, 0.32] },
    sunset: { shade: [0.6, 0.5, 0.58], sun: [0.4, 0.33, 0.2] },
    night: { shade: [0.4, 0.44, 0.68], sun: [0.25, 0.27, 0.27] },
  },
  sunny: {
    day: { shade: [0.6, 0.61, 0.7], sun: [0.4, 0.38, 0.28] },
    sunset: { shade: [0.58, 0.49, 0.56], sun: [0.38, 0.31, 0.2], fill: [0.04, 0.02, 0.04] },
    night: { shade: [0.4, 0.44, 0.66], sun: [0.22, 0.24, 0.26], fill: [0.1, 0.07, 0.02] },
  },
  cozy: {
    day: { shade: [0.72, 0.69, 0.67], sun: [0.24, 0.24, 0.21], fill: [0.04, 0.04, 0.05] },
    sunset: { shade: [0.71, 0.63, 0.6], sun: [0.25, 0.23, 0.18], fill: [0.04, 0.03, 0.03] },
    night: { shade: [0.68, 0.62, 0.61], sun: [0.27, 0.26, 0.2], fill: [0.03, 0.03, 0.03] },
  },
  crisp: {
    day: { shade: [0.7, 0.72, 0.76], sun: [0.26, 0.25, 0.21], fill: [0.03, 0.03, 0.03] },
    sunset: { shade: [0.71, 0.68, 0.69], sun: [0.26, 0.24, 0.2], fill: [0.03, 0.02, 0.02] },
    night: { shade: [0.66, 0.69, 0.76], sun: [0.25, 0.24, 0.2], fill: [0.03, 0.03, 0.02] },
  },
  workshop: {
    day: { shade: [0.5, 0.48, 0.53], sun: [0.18, 0.17, 0.16], lamp: [0.32, 0.31, 0.25] },
    sunset: { shade: [0.49, 0.43, 0.47], sun: [0.18, 0.16, 0.13], lamp: [0.33, 0.31, 0.23] },
    night: { shade: [0.4, 0.39, 0.5], sun: [0.16, 0.16, 0.17], lamp: [0.42, 0.39, 0.28] },
  },
};

const SKIES = {
  day: { top: '#6FC3F2', low: '#D6F0FB', cloud: '#FFFFFF', window: '#A9DFF7', hill: '#A9D9B0', city: '#BCD5EC' },
  sunset: { top: '#8E7CC9', low: '#FFC59A', cloud: '#FFE0D2', window: '#FFB98A', hill: '#B79CB0', city: '#C79DBB' },
  night: { top: '#16204F', low: '#3A4A8C', cloud: '#55649F', window: '#2C3A78', hill: '#2A3A6C', city: '#2B3670' },
};
const FIELD = {
  day: { sky: '#b9dcf2', ground: '#a9dba0' },
  sunset: { sky: '#FFC9A3', ground: '#B9CF8E' },
  night: { sky: '#2C3A78', ground: '#7FB49A' },
};

const SUN = {
  field: [-3.2, 6.5, 5.5],
  sunny: [-8, 16, 13.5],
  cozy: [-7, 17, 13],
  crisp: [-5, 18, 13],
  workshop: [-3, 20, 9],
};
const WIDE_SHADOW = [-12, 12, 12, -10, 1, 50];

/* ------------------------------ Building blocks --------------------------- */

/** 3 × 5 pixel letters, one octal digit per row. Drawn, so they never depend on a font. */
const LETTERS = {
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227',
  K: '55655', L: '44447', M: '57755', N: '65555', O: '25552', P: '65644', R: '65655', S: '34216', T: '72222',
  U: '55557', V: '55552', W: '55775', X: '55255', Y: '55222', Z: '71247', 1: '26227', 2: '61247', 3: '61216',
};

/**
 * Collects the parts of a set and bakes them into a few meshes: a whole location then
 * takes no more draw calls than one character. Boxes and cylinders are placed by the
 * middle of their bottom, balls by their middle.
 */
class Kit {
  constructor() {
    this.matrix = new THREE.Matrix4();
    this.parts = { solid: [], still: [], ink: [], glow: [], haze: [] };
  }

  /** Runs `build` with everything it adds moved to x, y, z and turned around there. */
  at(x, y, z, turn, build) {
    const outer = this.matrix;
    this.matrix = outer.clone().multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z));
    build();
    this.matrix = outer;
  }

  push(layer, source, matrix, color) {
    const geometry = source.index ? source.toNonIndexed() : source;
    geometry.deleteAttribute('uv');
    if (color) {
      const { r, g, b } = new THREE.Color(color);
      const { count } = geometry.attributes.position;
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) colors.set([r, g, b], i * 3);
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    if (matrix) geometry.applyMatrix4(matrix);
    geometry.applyMatrix4(this.matrix);
    this.parts[layer].push(geometry);
  }

  /**
   * `layer` is 'solid', 'still' (casts no shadow) or 'glow' (shines by itself). `r` rounds
   * the edges, `ink` is the width of the outline and `tilt` turns it around its middle.
   */
  box([w, h, d], [x, y, z], color, { r = 0.04, ink = INK, tilt, layer = 'solid' } = {}) {
    const matrix = new THREE.Matrix4();
    if (tilt) matrix.makeRotationFromEuler(new THREE.Euler(...tilt));
    matrix.setPosition(x, y + h / 2, z);
    const radius = Math.min(r, Math.min(w, h, d) * 0.45);
    const shape = (grow) => (radius > 0.012
      ? new RoundedBoxGeometry(w + 2 * grow, h + 2 * grow, d + 2 * grow, radius > 0.08 ? 3 : 1, radius + grow)
      : new THREE.BoxGeometry(w + 2 * grow, h + 2 * grow, d + 2 * grow));
    this.push(layer, shape(0), matrix, color);
    if (ink) this.push('ink', shape(ink), matrix);
  }

  cyl([top, bottom, h], [x, y, z], color, { ink = INK, tilt, layer = 'solid', sides = 18 } = {}) {
    const matrix = new THREE.Matrix4();
    if (tilt) matrix.makeRotationFromEuler(new THREE.Euler(...tilt));
    matrix.setPosition(x, y + h / 2, z);
    this.push(layer, new THREE.CylinderGeometry(top, bottom, h, sides), matrix, color);
    if (ink) this.push('ink', new THREE.CylinderGeometry(top + ink, bottom + ink, h + 2 * ink, sides), matrix);
  }

  ball([rx, ry, rz], [x, y, z], color, { ink = INK, layer = 'solid' } = {}) {
    const matrix = new THREE.Matrix4().setPosition(x, y, z);
    const shape = (grow) => new THREE.SphereGeometry(1, 18, 12).scale(rx + grow, ry + grow, rz + grow);
    this.push(layer, shape(0), matrix, color);
    if (ink) this.push('ink', shape(ink), matrix);
  }

  rod(from, to, radius, color, { ink = INK * 0.7, layer = 'solid', sides = 10 } = {}) {
    const start = new THREE.Vector3(...from);
    const along = new THREE.Vector3(...to).sub(start);
    const length = along.length();
    const matrix = new THREE.Matrix4().compose(
      start.addScaledVector(along, 0.5),
      new THREE.Quaternion().setFromUnitVectors(UP, along.normalize()),
      new THREE.Vector3(1, 1, 1),
    );
    this.push(layer, new THREE.CylinderGeometry(radius, radius, length, sides), matrix, color);
    if (ink) this.push('ink', new THREE.CylinderGeometry(radius + ink, radius + ink, length + 2 * ink, sides), matrix);
  }

  /** A patch on the floor. Higher levels cover lower ones. */
  flat([w, d], [x, z], color, level = 1) {
    const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, 0.005 * level, z);
    this.push('still', new THREE.PlaneGeometry(w, d), matrix, color);
  }

  disc(radius, [x, z], color, level = 1, stretch = 1) {
    const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, 0.005 * level, z);
    this.push('still', new THREE.CircleGeometry(radius, 48).scale(1, stretch, 1), matrix, color);
  }

  /** A strip between two edges, counterclockwise, fading from one color to another. */
  fade(corners, from, to) {
    const [a, b, c, d] = corners;
    const start = new THREE.Color(from).toArray();
    const end = new THREE.Color(to).toArray();
    const geometry = new THREE.BufferGeometry();
    const attribute = (values) => new THREE.BufferAttribute(new Float32Array(values.flat()), 3);
    geometry.setAttribute('position', attribute([a, b, c, a, c, d]));
    geometry.computeVertexNormals();
    geometry.setAttribute('color', attribute([start, start, end, start, end, end]));
    this.push('still', geometry);
  }

  /** See-through glass. */
  pane(size, [x, y, z], color, alpha) {
    this.haze(new THREE.BoxGeometry(...size), new THREE.Matrix4().setPosition(x, y + size[1] / 2, z), color, () => alpha);
  }

  /** A soft pool of light on the ground. */
  pool(radius, [x, z], color, alpha = 0.4) {
    const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, 0.045, z);
    this.haze(new THREE.CircleGeometry(radius, 32), matrix, color, (i) => (i === 0 ? alpha : 0));
  }

  /** The glow around a lamp, facing the camera. */
  halo(radius, [x, y, z], color, alpha = 0.55) {
    const matrix = new THREE.Matrix4().setPosition(x, y, z);
    this.haze(new THREE.CircleGeometry(radius, 32), matrix, color, (i) => (i === 0 ? alpha : 0));
  }

  haze(geometry, matrix, color, alphaAt) {
    const { r, g, b } = new THREE.Color(color);
    const { count } = geometry.attributes.position;
    const colors = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) colors.set([r, g, b, alphaAt(i)], i * 4);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.push('haze', geometry, matrix);
  }

  /** Block letters facing +z, centered on x, with their bottom at y. `size` is one pixel. */
  text(words, [x, y, z], size, color, options = {}) {
    const left = x - ((words.length * 4 - 1) * size) / 2;
    [...words].forEach((letter, index) => {
      [...(LETTERS[letter] ?? '00000')].forEach((digit, row) => {
        const bits = Number(digit);
        for (let column = 0; column < 3; column += 1) {
          let run = 0;
          while (column + run < 3 && bits & (4 >> (column + run))) run += 1;
          if (!run) continue;
          this.box(
            [run * size, size, 0.03],
            [left + (index * 4 + column + run / 2) * size, y + (4 - row) * size, z],
            color, { r: 0, ink: 0, layer: 'still', ...options },
          );
          column += run;
        }
      });
    });
  }

  bake(materials) {
    const group = new THREE.Group();
    for (const [layer, parts] of Object.entries(this.parts)) {
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(parts), materials[layer]);
      mesh.castShadow = layer === 'solid';
      mesh.receiveShadow = layer === 'solid' || layer === 'still';
      group.add(mesh);
    }
    return group;
  }
}

function createMaterials(options = {}) {
  const basic = (settings) => new THREE.MeshBasicMaterial({ toneMapped: false, ...options, ...settings });
  const toon = toonMaterial('#FFFFFF', { vertexColors: true, ...options });
  return {
    solid: toon,
    still: toon,
    ink: basic({ color: OUTLINE_COLOR, side: THREE.BackSide }),
    glow: basic({ vertexColors: true }),
    haze: basic({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  };
}

/* --------------------------------- Palettes ------------------------------- */

// Never near white: the characters' white heads have to stand out.
const WALLS = {
  cozy: ['#F6C9A0', '#F2B3A2', '#B5D9BA', '#A9CFE4', '#CDBAE6', '#F3D484', '#EFB5C3', '#9FD1C9'],
  crisp: ['#AFD3E5', '#B4DBC0', '#F0D793', '#C5C3E8', '#EBBFA6', '#A6D2CD'],
  workshop: ['#AEBBC9', '#C7B59E', '#9DBCC4', '#B8AFC9'],
  sunny: ['#F2A98F', '#8FC7E0', '#F3CF7A', '#A5D3A0', '#C3ABE0', '#EFA6BA', '#8ED0C4'],
};
const FLOORS = {
  cozy: ['#DDA96E', '#CF965F', '#E4B988', '#C98E63'],
  crisp: ['#D3DDE4', '#E2D9C6', '#CBDDD5', '#D9D3E4'],
  workshop: ['#B9BECB', '#C2BBB4', '#AEBBBF'],
};
const ACCENTS = ['#FF6B6B', '#4D96FF', '#FFC93C', '#5CC26E', '#9B5DE5', '#FF9F45', '#2EC4B6', '#F06BA8'];
const WOODS = ['#C98B54', '#B5764A', '#D9A066', '#A9745B'];
const METAL = '#B9C2D0';
const DARK = '#4A3F63';
const PAPER = '#F4F1E8';
const LEAF = '#5DB56B';
const GOLD = '#FFD766';
const LAMPLIGHT = '#FFE9A8';

function createPalette(dice, kind, wallColor) {
  const [a, b, c, d, e] = dice.shuffle(ACCENTS);
  const wall = dice.pick(WALLS[kind] ?? WALLS.sunny);
  const floor = dice.pick(FLOORS[kind] ?? FLOORS.crisp);
  const wood = dice.pick(WOODS);
  return { a, b, c, d, e, accents: [a, b, c, d, e], wall: wallColor ?? wall, floor, wood, trim: '#FBF6EC' };
}

/* ----------------------------------- Props -------------------------------- */

/*
 * Every prop faces +z. Those marked (wall) have their back at the origin, and the others
 * their middle. `k` is the kit, `p` the palette, `dice` the prop's own, and `color` its main
 * color. Sizes suit the characters: a seat is 0.5 high, a table 0.95 and a counter 1.25.
 */

const legs = (k, w, d, h, color, radius = 0.045) => {
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) k.rod([x, 0, z], [x, h, z], radius, color);
};

/** Small things on shelves. They fill the width from -w / 2 to w / 2. */
function stock(k, dice, colors, w, y, z, tallest = 0.5) {
  for (let x = -w / 2 + 0.16; x < w / 2 - 0.1; x += 0.3) {
    const color = dice.pick(colors);
    const h = tallest * dice.range(0.65, 1);
    if (dice.chance(0.35)) k.cyl([0.11, 0.11, h], [x, y, z], color, { ink: 0.012, sides: 12 });
    else k.box([0.24, h, 0.26], [x, y, z], color, { ink: 0.012, r: 0.02 });
  }
}

const PROPS = {
  /* Anywhere */
  rug({ k, color, w = 4.4, d = 2.6, round = false }) {
    if (round) {
      k.disc(w / 2, [0, 0], OUTLINE_COLOR, 2);
      k.disc(w / 2 - 0.03, [0, 0], color, 3);
      k.disc(w / 2 - 0.3, [0, 0], lighter(color, 0.45), 4);
      return;
    }
    k.flat([w, d], [0, 0], OUTLINE_COLOR, 2);
    k.flat([w - 0.06, d - 0.06], [0, 0], color, 3);
    k.flat([w - 0.5, d - 0.5], [0, 0], lighter(color, 0.45), 4);
  },
  plant({ k, dice, color }) {
    k.cyl([0.3, 0.22, 0.5], [0, 0, 0], color);
    const tall = dice.chance(0.5);
    if (tall) {
      k.rod([0, 0.5, 0], [0, 1.3, 0], 0.05, '#9C7250');
      for (const [x, y, z, r] of [[0, 1.9, 0, 0.5], [-0.3, 1.5, 0.05, 0.34], [0.32, 1.55, 0.05, 0.36]]) k.ball([r, r, r], [x, y, z], LEAF);
    } else {
      for (let i = 0; i < 6; i += 1) {
        const angle = (i / 6) * TAU;
        k.ball([0.17, 0.5, 0.17], [Math.cos(angle) * 0.2, 0.95 + (i % 2) * 0.2, Math.sin(angle) * 0.2], LEAF, { ink: 0.015 });
      }
    }
  },
  trash_can({ k, color = '#8A93A8' }) {
    k.cyl([0.3, 0.25, 0.85], [0, 0, 0], color);
    k.cyl([0.33, 0.33, 0.1], [0, 0.85, 0], darker(color));
  },
  cardboard_boxes({ k, dice }) {
    k.box([0.95, 0.7, 0.8], [0, 0, 0], '#D9A066');
    k.box([0.14, 0.71, 0.81], [0, 0, 0], '#F0D49C', { ink: 0 });
    k.at(dice.range(-0.12, 0.12), 0.72, 0, dice.range(-0.3, 0.3), () => {
      k.box([0.7, 0.55, 0.6], [0, 0, 0], '#CF935A');
      k.box([0.12, 0.56, 0.61], [0, 0, 0], '#F0D49C', { ink: 0 });
    });
  },
  /** (wall) */
  window({ k, sky, time, p, w = 2.2, h = 1.9, curtains, outside = false, color = p.trim }) {
    k.box([w + 0.24, h + 0.24, 0.1], [0, -0.12, 0.03], color);
    const pane = outside && time === 'night' ? GOLD : outside ? '#9FD3EA' : sky.window;
    k.box([w, h, 0.04], [0, 0, 0.09], pane, { r: 0, ink: 0.012, layer: 'glow' });
    if (!outside && time === 'night') {
      k.ball([0.17, 0.17, 0.02], [w * 0.27, h * 0.74, 0.12], '#FFF3C4', { ink: 0, layer: 'glow' });
      for (const [x, y] of [[-0.35, 0.8], [-0.15, 0.55], [-0.4, 0.35]]) k.ball([0.025, 0.025, 0.01], [x * w, y * h, 0.12], '#FFFFFF', { ink: 0, layer: 'glow' });
    } else if (!outside) {
      for (const [x, y, s] of [[-0.24, 0.66, 1], [0.24, 0.4, 0.75]]) {
        for (const [dx, r] of [[-0.2, 0.13], [0, 0.19], [0.2, 0.13]]) k.ball([r * s, r * s * 0.8, 0.01], [x * w + dx * s, y * h, 0.12], sky.cloud, { ink: 0, layer: 'glow' });
      }
    }
    k.box([0.07, h, 0.05], [0, 0, 0.13], color, { ink: 0.01, r: 0 });
    k.box([w, 0.07, 0.05], [0, h / 2, 0.13], color, { ink: 0.01, r: 0 });
    k.box([w + 0.45, 0.1, 0.24], [0, -0.2, 0.1], color);
    if (!curtains) return;
    k.rod([-w / 2 - 0.55, h + 0.3, 0.2], [w / 2 + 0.55, h + 0.3, 0.2], 0.035, DARK);
    for (const side of [-1, 1]) for (const i of [0, 1, 2]) {
      k.cyl([0.11, 0.13, h + 0.65], [side * (w / 2 + 0.02 + i * 0.18), -0.35, 0.2], i % 2 ? darker(curtains, 0.1) : curtains, { ink: 0.014, sides: 12 });
    }
  },
  /** (wall) */
  picture({ k, dice, color, w = 1.1, h = 0.9 }) {
    k.box([w + 0.14, h + 0.14, 0.07], [0, -0.07, 0.03], DARK);
    k.box([w, h, 0.03], [0, 0, 0.07], lighter(color, 0.6), { r: 0, ink: 0 });
    const kind = dice.pick(['hills', 'sun', 'star']);
    if (kind === 'hills') {
      k.ball([w * 0.24, h * 0.22, 0.01], [-w * 0.2, h * 0.25, 0.09], LEAF, { ink: 0 });
      k.ball([w * 0.2, h * 0.16, 0.01], [w * 0.2, h * 0.2, 0.09], darker(LEAF), { ink: 0 });
    } else if (kind === 'sun') k.ball([h * 0.24, h * 0.24, 0.01], [0, h / 2, 0.09], GOLD, { ink: 0 });
    else for (const x of [-0.25, 0, 0.25]) k.box([w * 0.16, h * (0.4 + x), 0.01], [x * w, h * 0.2, 0.09], color, { ink: 0, r: 0 });
  },
  /** (wall) */
  clock({ k }) {
    const tilt = [Math.PI / 2, 0, 0];
    k.cyl([0.36, 0.36, 0.08], [0, 0, 0.05], DARK, { tilt });
    k.cyl([0.3, 0.3, 0.02], [0, 0.03, 0.1], PAPER, { tilt, ink: 0 });
    k.rod([0, 0.04, 0.13], [0, 0.24, 0.13], 0.018, DARK, { ink: 0 });
    k.rod([0, 0.04, 0.13], [0.14, 0.1, 0.13], 0.018, DARK, { ink: 0 });
  },
  /** Hangs from above. Its origin is the bottom of the shade. */
  pendant_lamp({ k, color }) {
    k.rod([0, 0.3, 0], [0, 5, 0], 0.02, DARK, { ink: 0 });
    k.cyl([0.12, 0.42, 0.4], [0, 0, 0], color);
    k.ball([0.2, 0.14, 0.2], [0, 0, 0], LAMPLIGHT, { ink: 0, layer: 'glow' });
  },
  floor_lamp({ k, time, color }) {
    k.cyl([0.28, 0.32, 0.08], [0, 0, 0], DARK);
    k.rod([0, 0.08, 0], [0, 2.5, 0], 0.035, DARK);
    k.cyl([0.24, 0.42, 0.55], [0, 2.4, 0], time === 'day' ? lighter(color, 0.5) : LAMPLIGHT, { layer: time === 'day' ? 'solid' : 'glow' });
    if (time !== 'day') k.halo(1.1, [0, 2.65, 0.45], LAMPLIGHT, 0.3);
  },
  /** (wall) */
  bookshelf({ k, p, dice, color = p.wood, w = 1.9, h = 3.1 }) {
    k.box([w, h, 0.12], [0, 0, 0.06], darker(color, 0.15));
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) k.box([0.1, h, 0.6], [x, 0, 0.3], color);
    for (let i = 0; i < 5; i += 1) k.box([w, 0.09, 0.6], [0, (i * (h - 0.09)) / 4, 0.3], color);
    for (let i = 0; i < 4; i += 1) {
      let x = -w / 2 + 0.2;
      while (x < w / 2 - 0.25) {
        const thick = dice.range(0.1, 0.18);
        if (dice.chance(0.82)) k.box([thick, dice.range(0.4, 0.56), 0.34], [x, (i * (h - 0.09)) / 4 + 0.09, 0.32], dice.pick(p.accents), { ink: 0.012, r: 0.01 });
        x += thick + 0.03;
      }
    }
  },
  /** (wall) */
  bench({ k, p, color = p.wood, w = 2.4 }) {
    k.box([w, 0.12, 0.6], [0, 0.46, 0.34], color);
    k.box([w, 0.5, 0.1], [0, 0.72, 0.06], color);
    for (const x of [-w / 2 + 0.25, w / 2 - 0.25]) k.box([0.1, 0.46, 0.5], [x, 0, 0.34], DARK);
  },
  chair({ k, p, color = p.wood }) {
    legs(k, 0.56, 0.5, 0.5, darker(color));
    k.box([0.72, 0.1, 0.66], [0, 0.48, 0], color);
    for (const x of [-0.28, 0.28]) k.rod([x, 0.55, -0.29], [x, 1.3, -0.33], 0.04, darker(color));
    k.box([0.72, 0.36, 0.08], [0, 1, -0.32], color);
  },

  /* Living room */
  /** (wall) */
  sofa({ k, p, color, w = 3.4 }) {
    k.box([w, 0.42, 1.25], [0, 0.12, 0.65], darker(color, 0.12), { r: 0.1 });
    k.box([w, 1.15, 0.42], [0, 0.35, 0.22], color, { r: 0.16 });
    const seats = w > 2 ? 2 : 1;
    const wide = (w - 0.75) / seats;
    for (let i = 0; i < seats; i += 1) k.box([wide, 0.26, 0.95], [(i - (seats - 1) / 2) * wide, 0.5, 0.78], lighter(color, 0.2), { r: 0.1 });
    for (const side of [-1, 1]) k.box([0.42, 0.88, 1.3], [side * (w / 2 - 0.1), 0.08, 0.66], color, { r: 0.16 });
    if (seats > 1) k.box([0.55, 0.5, 0.2], [-w / 2 + 0.72, 0.76, 0.56], p.c, { r: 0.1, tilt: [-0.25, 0, 0.12] });
  },
  coffee_table({ k, p, color = p.wood, w = 1.6 }) {
    legs(k, w - 0.25, 0.6, 0.5, darker(color));
    k.box([w, 0.12, 0.9], [0, 0.5, 0], color);
    k.cyl([0.09, 0.07, 0.17], [0.35, 0.62, 0], p.b, { ink: 0.014, sides: 12 });
    k.box([0.4, 0.07, 0.3], [-0.3, 0.62, 0.05], p.d, { ink: 0.014, r: 0.01 });
  },
  /** (wall) */
  tv_stand({ k, p, color = p.wood }) {
    k.box([2.7, 0.65, 0.6], [0, 0.1, 0.32], color);
    for (const x of [-0.68, 0.68]) {
      k.box([1.2, 0.45, 0.04], [x, 0.2, 0.63], lighter(color, 0.2), { ink: 0.012 });
      k.ball([0.04, 0.04, 0.04], [x, 0.43, 0.67], DARK, { ink: 0 });
    }
    k.box([0.7, 0.08, 0.35], [0, 0.75, 0.3], DARK);
    k.box([2.3, 1.35, 0.1], [0, 0.88, 0.3], DARK);
    k.box([2.12, 1.17, 0.02], [0, 0.97, 0.36], '#6E8FC4', { ink: 0, r: 0 });
    k.box([0.14, 1.3, 0.01], [0.5, 0.9, 0.375], '#8FAEDB', { ink: 0, r: 0, tilt: [0, 0, -0.35] });
  },

  /* Kitchen */
  /** (wall) */
  counter({ k, p, color, w = 1.3, drawers = false }) {
    k.box([w, 0.14, 1], [0, 0, 0.5], DARK, { r: 0 });
    k.box([w, 1, 1.05], [0, 0.14, 0.53], color, { r: 0.02 });
    const panels = drawers ? 3 : 1;
    for (let i = 0; i < panels; i += 1) {
      const h = (0.86 - (panels - 1) * 0.06) / panels;
      const y = 0.21 + i * (h + 0.06);
      k.box([w - 0.16, h, 0.04], [0, y, 1.07], lighter(color, 0.22), { ink: 0.012 });
      k.rod([-0.14, y + h * 0.75, 1.12], [0.14, y + h * 0.75, 1.12], 0.025, METAL, { ink: 0.01 });
    }
    k.box([w + 0.01, 0.12, 1.15], [0, 1.14, 0.56], p.trim, { r: 0.02 });
  },
  /** (wall) */
  upper_cabinet({ k, color, w = 1.3, h = 1.25 }) {
    k.box([w, h, 0.6], [0, 0, 0.3], color, { r: 0.02 });
    for (const side of [-1, 1]) {
      k.box([w / 2 - 0.1, h - 0.14, 0.04], [side * w * 0.25, 0.07, 0.62], lighter(color, 0.22), { ink: 0.012 });
      k.ball([0.04, 0.04, 0.04], [side * 0.09, 0.2, 0.67], METAL, { ink: 0.01 });
    }
  },
  /** (wall) */
  kitchen_sink({ k, p, color, w = 1.6 }) {
    PROPS.counter({ k, p, color, w });
    k.box([w * 0.65, 0.03, 0.66], [0, 1.255, 0.6], METAL, { ink: 0.014 });
    k.box([w * 0.55, 0.02, 0.54], [0, 1.275, 0.6], '#8C97AB', { ink: 0 });
    k.rod([0, 1.26, 0.18], [0, 1.72, 0.18], 0.04, METAL);
    k.rod([0, 1.72, 0.18], [0, 1.66, 0.5], 0.04, METAL);
  },
  /** (wall) */
  stove({ k, p, w = 1.4 }) {
    k.box([w, 1.2, 1.08], [0, 0.02, 0.54], '#DCE2EA');
    k.box([w - 0.25, 0.6, 0.04], [0, 0.24, 1.09], DARK);
    k.rod([-w / 2 + 0.25, 0.95, 1.14], [w / 2 - 0.25, 0.95, 1.14], 0.03, METAL);
    for (const x of [-0.42, -0.14, 0.14, 0.42]) k.ball([0.05, 0.05, 0.04], [x, 1.1, 1.1], p.a, { ink: 0.01 });
    for (const x of [-0.33, 0.33]) for (const z of [0.3, 0.78]) k.cyl([0.2, 0.2, 0.03], [x, 1.22, z], DARK, { ink: 0 });
    k.cyl([0.24, 0.22, 0.3], [0.33, 1.25, 0.78], p.b);
    k.rod([0.55, 1.45, 0.78], [0.85, 1.45, 0.9], 0.03, DARK);
    k.box([w, 0.3, 0.1], [0, 1.22, 0.06], '#C3CBD8');
  },
  /** (wall) */
  range_hood({ k }) {
    k.cyl([0.32, 0.9, 0.6], [0, 0, 0.5], METAL, { sides: 4, tilt: [0, Math.PI / 4, 0] });
    k.box([0.45, 2.2, 0.45], [0, 0.6, 0.35], METAL);
  },
  /** (wall) */
  fridge({ k, p, dice, color = '#DDE6EE' }) {
    k.box([1.45, 3.3, 1.15], [0, 0.04, 0.58], color, { r: 0.1 });
    k.box([1.4, 0.04, 0.03], [0, 2.1, 1.16], DARK, { ink: 0, r: 0 });
    for (const [from, to] of [[1.2, 1.95], [2.25, 2.85]]) k.rod([-0.55, from, 1.22], [-0.55, to, 1.22], 0.035, METAL);
    for (let i = 0; i < 4; i += 1) k.box([0.17, 0.17, 0.02], [dice.range(-0.2, 0.5), 2.35 + i * 0.18, 1.17], p.accents[i], { ink: 0, r: 0 });
  },
  dining_table({ k, p, color = p.wood, w = 1.9, round = false }) {
    if (round) {
      k.cyl([0.32, 0.38, 0.08], [0, 0, 0], DARK);
      k.cyl([0.07, 0.07, 0.85], [0, 0.06, 0], DARK);
      k.cyl([w / 2, w / 2, 0.1], [0, 0.9, 0], color, { sides: 28 });
    } else {
      legs(k, w - 0.25, 0.85, 0.9, darker(color), 0.06);
      k.box([w, 0.12, 1.15], [0, 0.88, 0], color);
    }
    k.cyl([0.26, 0.14, 0.17], [0, 1, 0], p.b, { ink: 0.014 });
    for (const [x, z, fruit] of [[-0.09, 0, '#FF6B6B'], [0.1, 0.03, '#FFC93C'], [0, -0.08, '#7CC84E']]) k.ball([0.1, 0.1, 0.1], [x, 1.2, z], fruit, { ink: 0.012 });
  },

  /* Bedroom */
  /** (wall) Its head is against the wall. */
  bed({ k, p, color }) {
    k.box([2.3, 1.7, 0.16], [0, 0, 0.08], p.wood, { r: 0.07 });
    k.box([2.2, 0.35, 3.2], [0, 0.12, 1.7], p.wood);
    k.box([2.1, 0.3, 3.1], [0, 0.45, 1.68], PAPER, { r: 0.12 });
    for (const x of [-0.5, 0.5]) k.box([0.82, 0.24, 0.52], [x, 0.74, 0.5], lighter(p.c, 0.65), { r: 0.1, tilt: [0.25, 0, 0] });
    k.box([2.24, 0.42, 2.15], [0, 0.43, 2.2], color, { r: 0.12 });
    k.box([2.26, 0.1, 0.4], [0, 0.79, 1.25], lighter(color, 0.5), { r: 0.04 });
  },
  /** (wall) */
  nightstand({ k, p, time, color = p.wood }) {
    k.box([0.75, 0.75, 0.65], [0, 0, 0.35], color);
    k.box([0.6, 0.26, 0.04], [0, 0.4, 0.68], lighter(color, 0.2), { ink: 0.012 });
    k.ball([0.04, 0.04, 0.04], [0, 0.53, 0.72], DARK, { ink: 0 });
    k.cyl([0.06, 0.13, 0.25], [0, 0.75, 0.32], p.b);
    k.cyl([0.15, 0.26, 0.34], [0, 1, 0.32], time === 'day' ? PAPER : LAMPLIGHT, { layer: time === 'day' ? 'solid' : 'glow' });
    if (time !== 'day') k.halo(0.9, [0, 1.17, 0.62], LAMPLIGHT, 0.3);
  },
  /** (wall) */
  dresser({ k, p, color = p.wood, w = 1.9, mirror = true }) {
    k.box([w, 1.25, 0.75], [0, 0.06, 0.4], color);
    for (const y of [0.14, 0.52, 0.9]) for (const side of [-1, 1]) {
      k.box([w / 2 - 0.12, 0.31, 0.04], [side * w * 0.245, y, 0.78], lighter(color, 0.2), { ink: 0.012 });
      k.ball([0.04, 0.04, 0.04], [side * w * 0.245, y + 0.16, 0.82], DARK, { ink: 0 });
    }
    if (!mirror) return;
    k.box([1.3, 1.4, 0.09], [0, 1.5, 0.08], color, { r: 0.04 });
    k.box([1.1, 1.2, 0.02], [0, 1.6, 0.14], '#BFE3F0', { ink: 0, r: 0 });
  },
  /** (wall) */
  wardrobe({ k, p, color = p.wood }) {
    k.box([1.7, 3.3, 0.85], [0, 0.05, 0.45], color);
    for (const side of [-1, 1]) {
      k.box([0.72, 3, 0.04], [side * 0.4, 0.2, 0.89], lighter(color, 0.2), { ink: 0.012 });
      k.rod([side * 0.1, 1.5, 0.95], [side * 0.1, 1.9, 0.95], 0.025, METAL);
    }
  },

  /* School */
  /** (wall) */
  whiteboard({ k, p, dice, w = 4.6 }) {
    k.box([w + 0.2, 2.1, 0.08], [0, 0, 0.04], METAL);
    k.box([w, 1.9, 0.03], [0, 0.1, 0.09], '#D3E5ED', { ink: 0, r: 0 });
    const lesson = dice.pick(['ABC', '1 2 3', 'MATH', 'HELLO']);
    k.text(lesson, [-w * 0.22, 1.05, 0.11], 0.11, p.a);
    for (const [y, length] of [[0.75, 1.5], [0.5, 1.1]]) k.box([length, 0.045, 0.02], [-w * 0.24, y, 0.11], DARK, { ink: 0, r: 0 });
    k.ball([0.3, 0.3, 0.01], [w * 0.3, 1.25, 0.11], p.b, { ink: 0 });
    k.box([0.5, 0.45, 0.02], [w * 0.16, 0.45, 0.11], p.d, { ink: 0, r: 0 });
    k.box([w * 0.6, 0.06, 0.2], [0, 0, 0.14], METAL);
  },
  teacher_desk({ k, p, color = p.wood }) {
    k.box([2.2, 0.85, 0.9], [0, 0, 0], color);
    k.box([1.9, 0.6, 0.04], [0, 0.12, 0.46], lighter(color, 0.2), { ink: 0.012 });
    k.box([2.4, 0.1, 1.05], [0, 0.86, 0], darker(color, 0.1));
    k.box([0.5, 0.16, 0.36], [-0.65, 0.96, 0], p.a, { ink: 0.014 });
    k.box([0.44, 0.12, 0.34], [-0.63, 1.12, 0], p.b, { ink: 0.014 });
    k.ball([0.12, 0.12, 0.12], [0.75, 1.08, 0.1], '#FF6B6B', { ink: 0.014 });
    k.rod([0.75, 1.19, 0.1], [0.79, 1.27, 0.1], 0.015, '#7A5236', { ink: 0 });
  },
  student_desk({ k, p, color = p.b }) {
    legs(k, 1, 0.55, 0.85, METAL);
    k.box([1.2, 0.2, 0.78], [0, 0.78, 0], p.wood);
    k.box([0.4, 0.05, 0.3], [0.1, 0.98, 0.05], color, { ink: 0.012, r: 0.01 });
    k.at(0, 0, -0.85, 0, () => PROPS.chair({ k, p, color }));
  },
  globe({ k }) {
    k.cyl([0.2, 0.24, 0.07], [0, 0, 0], DARK);
    k.rod([0, 0.07, 0], [0, 0.2, 0], 0.03, DARK);
    k.ball([0.3, 0.3, 0.3], [0, 0.48, 0], '#5FB4E8');
    for (const [x, y] of [[-0.1, 0.55], [0.12, 0.4]]) k.ball([0.12, 0.1, 0.05], [x, y, 0.25], LEAF, { ink: 0 });
  },
  /** (wall) The Stars and Stripes on an angled pole. */
  us_flag({ k }) {
    k.rod([0, -0.1, 0.05], [0, 1.9, 0.22], 0.03, '#C98B54');
    k.ball([0.06, 0.06, 0.06], [0, 1.95, 0.22], GOLD, { ink: 0.01 });
    k.box([1.4, 0.91, 0.03], [0.72, 0.94, 0.2], '#F7F4EE', { r: 0 });
    for (let i = 0; i < 7; i += 1) k.box([1.4, 0.07, 0.04], [0.72, 0.94 + i * 0.14, 0.2], '#DB4A50', { r: 0, ink: 0 });
    k.box([0.58, 0.49, 0.05], [0.31, 1.36, 0.2], '#3E5BA9', { r: 0, ink: 0 });
    for (let row = 0; row < 3; row += 1) for (let i = 0; i < 4; i += 1) k.ball([0.022, 0.022, 0.01], [0.11 + i * 0.13, 1.44 + row * 0.16, 0.23], '#FFFFFF', { ink: 0 });
  },
  /** (wall) */
  lockers({ k, dice, color, count = 5 }) {
    const w = 0.85;
    k.box([count * w + 0.1, 3.5, 0.7], [0, 0, 0.35], darker(color, 0.18));
    for (let i = 0; i < count; i += 1) {
      const x = (i - (count - 1) / 2) * w;
      k.box([w - 0.08, 3.25, 0.05], [x, 0.14, 0.71], i % 2 ? color : lighter(color, 0.14), { ink: 0.014, r: 0.02 });
      for (const y of [2.75, 2.88, 3.01]) k.box([0.4, 0.045, 0.02], [x, y, 0.74], darker(color, 0.4), { ink: 0, r: 0 });
      k.box([0.07, 0.3, 0.06], [x + 0.25, 1.6, 0.76], METAL, { ink: 0.01 });
      if (dice.chance(0.25)) k.box([0.22, 0.22, 0.02], [x - 0.08, 2.15, 0.74], dice.pick(ACCENTS), { ink: 0, r: 0 });
    }
  },
  /** (wall) */
  bulletin_board({ k, p, dice, w = 2.6, h = 1.6 }) {
    k.box([w + 0.16, h + 0.16, 0.08], [0, -0.08, 0.04], p.wood);
    k.box([w, h, 0.03], [0, 0, 0.08], '#E2B27C', { ink: 0, r: 0 });
    const columns = Math.floor(w / 0.62);
    for (let i = 0; i < columns; i += 1) for (const y of [0.14, h / 2 + 0.06]) {
      const x = (i - (columns - 1) / 2) * 0.62 + dice.range(-0.05, 0.05);
      k.box([0.42, dice.range(0.4, 0.58), 0.02], [x, y, 0.1], dice.pick([PAPER, p.a, p.b, p.c, p.d]), { ink: 0.008, r: 0 });
    }
  },
  /** (wall) */
  water_fountain({ k }) {
    k.box([0.8, 0.9, 0.55], [0, 0.55, 0.3], METAL, { r: 0.1 });
    k.box([0.6, 0.06, 0.4], [0, 1.44, 0.3], '#8FCBE8', { ink: 0.01 });
    k.rod([0.22, 1.45, 0.15], [0.16, 1.62, 0.22], 0.03, DARK);
  },
  /** (wall) */
  exit_sign({ k }) {
    k.box([1, 0.42, 0.12], [0, 0, 0.07], '#F7F4EE');
    k.text('EXIT', [0, 0.085, 0.14], 0.05, '#E8453C', { layer: 'glow' });
  },
  cafeteria_table({ k, p, color, w = 2.7 }) {
    legs(k, w - 0.6, 0.5, 0.88, METAL);
    k.box([w, 0.1, 0.95], [0, 0.88, 0], color);
    for (const z of [-0.95, 0.95]) {
      k.box([w, 0.09, 0.42], [0, 0.47, z], lighter(color, 0.3));
      for (const x of [-w / 2 + 0.4, w / 2 - 0.4]) k.rod([x, 0, z], [x, 0.47, z], 0.05, METAL);
    }
    k.box([0.65, 0.05, 0.45], [-0.6, 0.98, 0.1], p.b, { ink: 0.012 });
    k.ball([0.1, 0.1, 0.1], [-0.72, 1.13, 0.1], '#FF6B6B', { ink: 0.012 });
    k.box([0.17, 0.28, 0.17], [-0.45, 1.03, 0.1], PAPER, { ink: 0.012 });
  },
  /** (wall) */
  serving_counter({ k, p, color, w = 4.6 }) {
    k.box([w, 1.1, 1], [0, 0, 0.55], color);
    k.box([w - 0.3, 0.5, 0.04], [0, 0.3, 1.06], lighter(color, 0.3), { ink: 0.012 });
    k.box([w + 0.1, 0.1, 1.2], [0, 1.1, 0.55], METAL);
    for (let x = -w / 2 + 0.6, i = 0; x < w / 2 - 0.3; x += 0.95, i += 1) {
      k.box([0.75, 0.08, 0.6], [x, 1.2, 0.5], '#DFE5EC', { ink: 0.012 });
      k.ball([0.3, 0.13, 0.22], [x, 1.28, 0.5], ['#F2C14E', '#7CC84E', '#E5743E', '#F6E3B4'][i % 4], { ink: 0.012 });
    }
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) k.rod([x, 1.2, 0.9], [x, 2, 0.9], 0.03, METAL);
    k.pane([w, 0.55, 0.03], [0, 1.45, 0.9], '#CDEBFA', 0.35);
    k.rod([-w / 2, 2, 0.9], [w / 2, 2, 0.9], 0.03, METAL);
  },
  /** (wall) */
  menu_board({ k, p, w = 3.6, title = 'MENU' }) {
    k.box([w, 1.25, 0.09], [0, 0, 0.05], DARK);
    k.text(title, [0, 0.82, 0.11], 0.06, GOLD);
    for (const column of [-1, 0, 1]) for (const y of [0.18, 0.36, 0.54]) {
      k.box([w * 0.17, 0.05, 0.02], [column * w * 0.31 - w * 0.03, y, 0.1], PAPER, { ink: 0, r: 0 });
      k.box([w * 0.04, 0.05, 0.02], [column * w * 0.31 + w * 0.1, y, 0.1], p.c, { ink: 0, r: 0 });
    }
  },
  /** (wall) */
  vending_machine({ k, dice, color }) {
    k.box([1.5, 3.2, 1], [0, 0.04, 0.52], color, { r: 0.07 });
    k.box([1, 2.1, 0.03], [-0.15, 0.85, 1.03], '#DDF1FA', { ink: 0.014, r: 0, layer: 'glow' });
    for (let row = 0; row < 4; row += 1) for (let i = 0; i < 3; i += 1) k.box([0.2, 0.34, 0.03], [-0.45 + i * 0.3, 0.95 + row * 0.5, 1.06], dice.pick(ACCENTS), { ink: 0.01, r: 0 });
    k.box([0.24, 0.6, 0.04], [0.55, 1.5, 1.03], DARK);
    k.box([1, 0.3, 0.04], [-0.15, 0.3, 1.03], DARK);
  },

  /* Supermarket */
  grocery_shelf({ k, p, dice, color, w = 2.9 }) {
    k.box([w, 2.5, 0.12], [0, 0, 0], lighter(color, 0.3));
    for (const x of [-w / 2, w / 2]) k.box([0.09, 2.6, 0.9], [x, 0, 0], color);
    for (let i = 0; i < 4; i += 1) {
      const y = 0.12 + i * 0.6;
      k.box([w, 0.07, 0.86], [0, y, 0], PAPER);
      if (i < 4) stock(k, dice, [...p.accents, PAPER], w - 0.1, y + 0.07, 0.24, 0.44);
      k.box([w, 0.1, 0.03], [0, y - 0.015, 0.445], color, { ink: 0, r: 0 });
    }
  },
  /** (wall) */
  fridge_case({ k, p, dice, w = 4.4 }) {
    k.box([w, 3.3, 0.9], [0, 0, 0.45], '#8FA6BF');
    const doors = Math.round(w / 1.1);
    const wide = (w - 0.1) / doors;
    for (let i = 0; i < doors; i += 1) {
      const x = (i - (doors - 1) / 2) * wide;
      k.box([wide - 0.12, 2.55, 0.03], [x, 0.3, 0.91], '#D6EEF7', { ink: 0.014, r: 0, layer: 'glow' });
      for (const y of [0.35, 0.98, 1.61, 2.24]) {
        for (const dx of [-0.28, 0, 0.28]) k.box([0.2, 0.42, 0.03], [x + dx * wide, y, 0.94], dice.pick([...p.accents, PAPER]), { ink: 0.01, r: 0 });
        k.box([wide - 0.14, 0.05, 0.02], [x, y - 0.06, 0.94], METAL, { ink: 0, r: 0 });
      }
      k.rod([x + wide * 0.4, 1.2, 1], [x + wide * 0.4, 1.9, 1], 0.025, DARK, { ink: 0 });
    }
    k.box([w, 0.34, 0.95], [0, 2.98, 0.48], p.a);
  },
  /** (wall) A hanging sign. */
  sign({ k, color, words = 'OPEN', size = 0.09 }) {
    const w = (words.length * 4 + 3) * size;
    k.box([w, size * 8, 0.1], [0, 0, 0.06], color);
    k.text(words, [0, size * 1.5, 0.12], size, '#FFFFFF');
  },
  checkout({ k, p, color }) {
    k.box([2.1, 1.05, 0.85], [0, 0, 0], color);
    k.box([2.2, 0.09, 0.95], [0, 1.05, 0], METAL);
    k.box([1.3, 0.04, 0.6], [-0.35, 1.14, 0], DARK, { ink: 0 });
    for (const [x, c, h] of [[-0.75, p.c, 0.34], [-0.4, p.d, 0.24], [-0.05, p.b, 0.4]]) k.box([0.26, h, 0.24], [x, 1.18, 0.02], c, { ink: 0.012 });
    k.box([0.5, 0.2, 0.45], [0.75, 1.14, 0], DARK);
    k.box([0.45, 0.36, 0.06], [0.75, 1.36, 0], '#8FD3F7');
    k.rod([0.98, 1.1, -0.35], [0.98, 3, -0.35], 0.035, METAL);
    k.box([0.42, 0.42, 0.14], [0.98, 2.9, -0.35], GOLD, { layer: 'glow' });
    k.text('1', [0.98, 2.985, -0.27], 0.05, DARK);
  },
  fruit_stand({ k, p, color = p.wood }) {
    k.box([2.3, 0.8, 1], [0, 0, 0], color);
    for (const [i, fruit] of ['#FF6B6B', '#FF9F45', '#7CC84E'].entries()) {
      const x = (i - 1) * 0.74;
      k.box([0.7, 0.22, 0.95], [x, 0.8, 0], lighter(color, 0.3), { ink: 0.014 });
      for (const dx of [-0.2, 0, 0.2]) for (const z of [-0.28, 0, 0.28]) k.ball([0.13, 0.13, 0.13], [x + dx, 1.06, z], fruit, { ink: 0.012 });
    }
  },
  shopping_cart({ k, color }) {
    for (const x of [-0.3, 0.3]) for (const z of [-0.4, 0.4]) k.ball([0.08, 0.08, 0.08], [x, 0.08, z], DARK, { ink: 0 });
    k.box([0.72, 0.06, 1], [0, 0.3, 0], METAL);
    k.box([0.78, 0.5, 1.05], [0, 0.66, 0], lighter(METAL, 0.35));
    for (const y of [0.78, 0.92, 1.06]) k.box([0.8, 0.03, 1.07], [0, y, 0], DARK, { ink: 0, r: 0 });
    for (const x of [-0.34, 0.34]) k.rod([x, 0.1, -0.45], [x, 1.3, -0.68], 0.03, METAL);
    k.rod([-0.38, 1.3, -0.68], [0.38, 1.3, -0.68], 0.045, color);
  },

  /* Office */
  office_desk({ k, p, color = p.wood }) {
    for (const x of [-0.95, 0.95]) k.box([0.1, 0.9, 0.9], [x, 0, 0], PAPER);
    k.box([2.1, 0.1, 1.05], [0, 0.9, 0], color);
    k.box([0.45, 0.6, 0.8], [0.66, 0.28, 0], PAPER);
    k.box([0.36, 0.05, 0.26], [-0.15, 1, -0.22], DARK);
    k.rod([-0.15, 1, -0.25], [-0.15, 1.3, -0.25], 0.04, DARK);
    k.box([1.1, 0.68, 0.07], [-0.15, 1.22, -0.18], DARK);
    k.box([1, 0.58, 0.02], [-0.15, 1.27, -0.135], '#8FD3F7', { ink: 0, r: 0, layer: 'glow' });
    for (const [y, w, c] of [[1.62, 0.5, '#FFFFFF'], [1.5, 0.7, p.a], [1.38, 0.35, '#FFFFFF']]) k.box([w, 0.05, 0.01], [-0.15, y, -0.12], c, { ink: 0, r: 0, layer: 'glow' });
    k.box([0.8, 0.04, 0.26], [-0.15, 1, 0.2], PAPER, { ink: 0.012 });
    k.cyl([0.08, 0.07, 0.18], [0.65, 1, 0.1], p.c, { ink: 0.012, sides: 12 });
  },
  swivel_chair({ k, color }) {
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * TAU;
      k.rod([0, 0.12, 0], [Math.cos(angle) * 0.36, 0.07, Math.sin(angle) * 0.36], 0.035, DARK);
    }
    k.rod([0, 0.1, 0], [0, 0.48, 0], 0.05, METAL);
    k.box([0.75, 0.14, 0.7], [0, 0.48, 0], color, { r: 0.06 });
    k.box([0.68, 0.85, 0.12], [0, 0.72, -0.34], color, { r: 0.05 });
  },
  /** Stands along x. */
  glass_partition({ k, w = 2.9, h = 3.6 }) {
    k.box([w, 0.12, 0.12], [0, 0, 0], METAL);
    k.box([w, 0.1, 0.12], [0, h, 0], METAL);
    const panels = Math.round(w / 1.4);
    for (let i = 0; i <= panels; i += 1) k.box([0.08, h, 0.12], [-w / 2 + (i * w) / panels, 0, 0], METAL);
    k.pane([w, h - 0.12, 0.03], [0, 0.12, 0], '#CDEBFA', 0.32);
    k.pane([w, 0.35, 0.035], [0, 1.5, 0], '#FFFFFF', 0.45);
  },
  /** (wall) */
  filing_cabinet({ k, color = '#9AA6BD' }) {
    k.box([0.9, 1.9, 0.85], [0, 0, 0.45], color);
    for (const y of [0.1, 0.7, 1.3]) {
      k.box([0.76, 0.52, 0.04], [0, y, 0.88], lighter(color, 0.25), { ink: 0.012 });
      k.rod([-0.13, y + 0.34, 0.94], [0.13, y + 0.34, 0.94], 0.025, DARK, { ink: 0 });
    }
  },
  /** (wall) */
  water_cooler({ k }) {
    k.box([0.65, 1.25, 0.6], [0, 0, 0.32], PAPER);
    k.box([0.4, 0.3, 0.04], [0, 0.8, 0.62], DARK);
    k.cyl([0.24, 0.27, 0.65], [0, 1.27, 0.32], '#8FCBE8');
  },
  /** (wall) */
  chart({ k, p, dice, w = 1.7, h = 1.2 }) {
    k.box([w, h, 0.07], [0, 0, 0.04], PAPER);
    for (let i = 0; i < 5; i += 1) k.box([w * 0.11, h * dice.range(0.2, 0.7), 0.02], [(i - 2) * w * 0.17, h * 0.13, 0.08], p.accents[i], { ink: 0, r: 0 });
  },

  /* Restaurant */
  /** (wall) */
  cafe_counter({ k, p, dice, color, w = 4.2 }) {
    k.box([w, 1.2, 0.95], [0, 0, 0.55], color);
    for (let x = -w / 2 + 0.35; x < w / 2; x += 0.5) k.box([0.38, 0.9, 0.04], [x - 0.02, 0.15, 1.03], lighter(color, 0.2), { ink: 0.01 });
    k.box([w + 0.15, 0.12, 1.15], [0, 1.2, 0.55], p.wood);
    const side = dice.pick([-1, 1]);
    // Coffee machine, cups and a case of pastries.
    k.box([1, 0.8, 0.6], [side * w * 0.3, 1.32, 0.45], METAL, { r: 0.08 });
    k.box([0.8, 0.28, 0.04], [side * w * 0.3, 1.42, 0.76], DARK);
    k.box([0.8, 0.14, 0.04], [side * w * 0.3, 1.86, 0.76], p.a, { ink: 0.01 });
    k.cyl([0.09, 0.07, 0.17], [side * w * 0.3, 1.42, 0.84], PAPER, { ink: 0.012, sides: 12 });
    k.box([1.4, 0.08, 0.7], [-side * w * 0.22, 1.32, 0.5], p.wood);
    for (let i = 0; i < 4; i += 1) k.ball([0.14, 0.1, 0.14], [-side * w * 0.22 + (i - 1.5) * 0.32, 1.48, 0.55], ['#E0A05A', '#F4A7B9'][i % 2], { ink: 0.012 });
    k.pane([1.4, 0.5, 0.7], [-side * w * 0.22, 1.4, 0.5], '#CDEBFA', 0.25);
  },
  /** (wall) Two benches with a table between them, its end against the wall. */
  booth({ k, p, color }) {
    for (const side of [-1, 1]) {
      k.box([0.6, 0.55, 1.7], [side * 1.05, 0, 0.9], darker(color, 0.15));
      k.box([0.66, 0.18, 1.7], [side * 1.02, 0.5, 0.9], color, { r: 0.07 });
      k.box([0.24, 1.7, 1.7], [side * 1.36, 0, 0.9], color, { r: 0.09 });
    }
    k.cyl([0.07, 0.07, 0.9], [0, 0, 0.9], METAL);
    k.box([1.1, 0.1, 1.5], [0, 0.9, 0.8], p.wood);
    k.cyl([0.06, 0.06, 0.28], [-0.12, 1, 0.3], '#E8453C', { ink: 0.012, sides: 10 });
    k.cyl([0.06, 0.06, 0.28], [0.06, 1, 0.3], GOLD, { ink: 0.012, sides: 10 });
  },

  /* Hospital */
  /** (wall) Its head is against the wall. */
  hospital_bed({ k, p, color }) {
    k.box([1.8, 1.45, 0.12], [0, 0.35, 0.12], PAPER, { r: 0.05 });
    for (const x of [-0.75, 0.75]) for (const z of [0.4, 2.9]) {
      k.rod([x, 0.1, z], [x, 0.55, z], 0.045, METAL);
      k.ball([0.1, 0.1, 0.1], [x, 0.1, z], DARK, { ink: 0 });
    }
    k.box([1.75, 0.16, 3.05], [0, 0.52, 1.65], METAL);
    k.box([1.65, 0.26, 2.95], [0, 0.68, 1.62], PAPER, { r: 0.1 });
    k.box([1.1, 0.22, 0.55], [0, 0.95, 0.5], '#DCEAF5', { r: 0.1, tilt: [0.25, 0, 0] });
    k.box([1.72, 0.34, 1.9], [0, 0.66, 2.1], color, { r: 0.1 });
    k.box([1.74, 0.08, 0.32], [0, 0.95, 1.25], lighter(color, 0.5));
    for (const side of [-1, 1]) {
      k.rod([side * 0.92, 1.25, 1], [side * 0.92, 1.25, 2.3], 0.035, p.b);
      for (const z of [1, 1.65, 2.3]) k.rod([side * 0.92, 0.6, z], [side * 0.92, 1.25, z], 0.025, METAL);
    }
    k.box([1.8, 0.85, 0.1], [0, 0.35, 3.15], PAPER, { r: 0.05 });
  },
  iv_stand({ k }) {
    for (const angle of [0, TAU / 3, (2 * TAU) / 3]) k.rod([0, 0.15, 0], [Math.cos(angle) * 0.32, 0.05, Math.sin(angle) * 0.32], 0.025, METAL);
    k.rod([0, 0.1, 0], [0, 2.8, 0], 0.028, METAL);
    k.rod([-0.25, 2.8, 0], [0.25, 2.8, 0], 0.025, METAL);
    k.box([0.32, 0.5, 0.12], [0.2, 2.22, 0], '#A8DCF0', { r: 0.05 });
    k.rod([0.2, 2.2, 0], [0.08, 1.4, 0.05], 0.012, '#8FCBE8', { ink: 0 });
  },
  heart_monitor({ k }) {
    k.cyl([0.26, 0.3, 0.08], [0, 0, 0], DARK);
    k.rod([0, 0.08, 0], [0, 1.6, 0], 0.045, METAL);
    k.box([0.95, 0.75, 0.25], [0, 1.6, 0], PAPER, { r: 0.05 });
    k.box([0.8, 0.5, 0.02], [0, 1.75, 0.13], '#2F4858', { ink: 0, r: 0 });
    const beat = [[-0.36, 0], [-0.16, 0], [-0.09, 0.16], [0, -0.13], [0.08, 0.06], [0.14, 0], [0.36, 0]];
    for (let i = 1; i < beat.length; i += 1) {
      k.rod([beat[i - 1][0], 2 + beat[i - 1][1], 0.15], [beat[i][0], 2 + beat[i][1], 0.15], 0.014, '#6BF08F', { ink: 0, layer: 'glow' });
    }
  },
  /** Hangs from a rail along x. */
  privacy_curtain({ k, color, w = 1.8 }) {
    for (const x of [-w / 2, w / 2]) k.rod([x, 0, 0], [x, 3.7, 0], 0.035, METAL);
    k.rod([-w / 2, 3.7, 0], [w / 2, 3.7, 0], 0.035, METAL);
    for (let x = -w / 2 + 0.16, i = 0; x < w / 2; x += 0.22, i += 1) k.cyl([0.12, 0.13, 3.1], [x, 0.5, 0], i % 2 ? lighter(color, 0.45) : lighter(color, 0.3), { ink: 0.014, sides: 12 });
  },
  /** (wall) */
  medical_cabinet({ k, color = '#A9BFD4' }) {
    k.box([1.5, 1.2, 0.8], [0, 0, 0.42], color);
    for (const side of [-1, 1]) k.box([0.64, 0.95, 0.04], [side * 0.36, 0.12, 0.83], lighter(color, 0.35), { ink: 0.012 });
    k.box([1.55, 0.09, 0.88], [0, 1.2, 0.43], PAPER);
    for (const [x, c] of [[-0.45, '#FF6B6B'], [-0.15, '#5FB4E8'], [0.15, '#FFC93C']]) k.cyl([0.1, 0.1, 0.32], [x, 1.29, 0.4], c, { ink: 0.012, sides: 12 });
    k.box([0.45, 0.2, 0.3], [0.5, 1.29, 0.4], PAPER, { ink: 0.012 });
  },
  /** (wall) */
  red_cross({ k }) {
    k.box([1, 1, 0.08], [0, 0, 0.05], '#F7F4EE');
    k.box([0.2, 0.66, 0.03], [0, 0.17, 0.1], '#E8453C', { ink: 0, r: 0 });
    k.box([0.66, 0.2, 0.03], [0, 0.4, 0.1], '#E8453C', { ink: 0, r: 0 });
  },

  /* Garage */
  /** (wall) */
  garage_door({ k, sky, color = '#E6DDCB', w = 4.5 }) {
    k.box([w + 0.3, 3.95, 0.14], [0, 0, 0.05], DARK);
    for (let i = 0; i < 4; i += 1) {
      k.box([w, 0.9, 0.08], [0, 0.03 + i * 0.95, 0.14], color);
      for (let j = 0; j < 4; j += 1) {
        const glass = i === 3;
        k.box([w / 4 - 0.25, 0.54, 0.03], [(j - 1.5) * (w / 4), 0.2 + i * 0.95, 0.185], glass ? sky.window : darker(color, 0.1), { ink: 0.012, r: 0, layer: glass ? 'glow' : 'solid' });
      }
    }
    k.box([0.5, 0.08, 0.08], [0, 0.5, 0.25], DARK);
  },
  /** (wall) */
  workbench({ k, p, color = p.wood, w = 3.2 }) {
    for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) for (const z of [0.15, 0.9]) k.box([0.16, 1.05, 0.16], [x, 0, z], darker(color));
    k.box([w - 0.2, 0.08, 0.85], [0, 0.35, 0.52], color);
    k.box([w, 0.14, 1.1], [0, 1.05, 0.55], color);
    k.box([0.7, 0.4, 0.45], [-w * 0.3, 1.19, 0.5], p.a);
    k.rod([-w * 0.3 - 0.2, 1.66, 0.5], [-w * 0.3 + 0.2, 1.66, 0.5], 0.03, DARK);
    for (const [x, c] of [[0.2, p.b], [0.55, p.c]]) k.cyl([0.14, 0.14, 0.32], [x, 1.19, 0.45], c, { ink: 0.014 });
    k.box([0.5, 0.4, 0.5], [w * 0.28, 0.43, 0.5], p.d);
  },
  /** (wall) */
  tool_board({ k, p, w = 2.8 }) {
    k.box([w, 1.45, 0.07], [0, 0, 0.04], lighter(p.wood, 0.35));
    const handles = [p.a, p.b, p.c, p.d];
    for (let i = 0; i < 5; i += 1) {
      const x = (i - 2) * w * 0.18;
      k.rod([x, 0.25, 0.12], [x, 0.7, 0.12], 0.05, handles[i % 4], { ink: 0.012 });
      k.rod([x, 0.7, 0.12], [x, 1.1, 0.12], 0.025, METAL, { ink: 0.01 });
      if (i % 2 === 0) k.box([0.34, 0.15, 0.1], [x, 1.08, 0.12], '#8C97AB', { ink: 0.012 });
    }
  },
  /** (wall) */
  tool_chest({ k, color = '#E8453C' }) {
    k.box([1.3, 1.6, 0.8], [0, 0.14, 0.45], color);
    for (let i = 0; i < 5; i += 1) {
      k.box([1.14, 0.24, 0.04], [0, 0.22 + i * 0.3, 0.86], lighter(color, 0.15), { ink: 0.012 });
      k.rod([-0.3, 0.38 + i * 0.3, 0.91], [0.3, 0.38 + i * 0.3, 0.91], 0.022, METAL, { ink: 0 });
    }
    for (const x of [-0.5, 0.5]) k.ball([0.09, 0.09, 0.09], [x, 0.09, 0.7], DARK, { ink: 0 });
  },
  tire_stack({ k, count = 3 }) {
    for (let i = 0; i < count; i += 1) {
      k.cyl([0.55, 0.55, 0.32], [0, i * 0.35, 0], '#5B5470', { sides: 24 });
      k.cyl([0.28, 0.28, 0.33], [0, i * 0.35, 0], METAL, { ink: 0 });
    }
  },
  /** Hangs from above. Its origin is the bottom of the shade. */
  shop_lamp({ k, color = '#3F8F6B' }) {
    k.rod([0, 0.4, 0], [0, 5, 0], 0.025, DARK, { ink: 0 });
    k.cyl([0.16, 0.7, 0.45], [0, 0, 0], color, { sides: 24 });
    k.ball([0.3, 0.16, 0.3], [0, 0, 0], LAMPLIGHT, { ink: 0, layer: 'glow' });
    k.halo(1.2, [0, -0.1, 0.4], LAMPLIGHT, 0.35);
  },

  /* Outdoors */
  tree({ k, dice, size = 1, color }) {
    const s = size * dice.range(0.9, 1.15);
    const leaf = color ?? dice.pick(['#6CC07A', '#7DCB6F', '#5DB58A']);
    k.cyl([0.2 * s, 0.28 * s, 2 * s], [0, 0, 0], '#A9745B');
    for (const [x, y, z, r] of [[0, 3.1, 0, 1.15], [-0.8, 2.5, 0.1, 0.8], [0.8, 2.6, 0.1, 0.85]]) k.ball([r * s, r * s * 0.9, r * s], [x * s, y * s, z * s], leaf, { ink: 0.025 });
  },
  bush({ k, dice, color = '#6CC07A' }) {
    for (const [x, r] of [[-0.45, 0.42], [0.45, 0.4], [0, 0.55]]) k.ball([r, r * 0.9, r], [x, r * 0.6, x ? 0 : 0.1], color);
    if (dice.chance(0.5)) for (const [x, y, z] of [[-0.4, 0.5, 0.36], [0.05, 0.6, 0.55], [0.42, 0.42, 0.34]]) k.ball([0.08, 0.08, 0.08], [x, y, z], '#FF8FB1', { ink: 0.01 });
  },
  /** Runs along x from the origin. */
  picket_fence({ k, w = 6, color = '#F7F3EA' }) {
    for (const y of [0.28, 0.7]) k.box([w, 0.1, 0.05], [w / 2, y, -0.05], color);
    const count = Math.round(w / 0.36);
    for (let i = 0; i <= count; i += 1) {
      const x = (i * w) / count;
      k.box([0.2, 0.92, 0.06], [x, 0, 0], color, { ink: 0.016, r: 0.01 });
      k.cyl([0, 0.13, 0.15], [x, 0.92, 0], color, { ink: 0.014, sides: 4, tilt: [0, Math.PI / 4, 0] });
    }
  },
  mailbox({ k, color }) {
    k.box([0.14, 1.15, 0.14], [0, 0, 0], '#C98B54');
    k.box([0.42, 0.3, 0.75], [0, 1.15, 0], color);
    k.cyl([0.21, 0.21, 0.75], [0, 1.075, 0], color, { tilt: [Math.PI / 2, 0, 0] });
    k.box([0.05, 0.3, 0.05], [0.25, 1.35, 0.1], '#E8453C', { ink: 0.01 });
    k.box([0.05, 0.13, 0.22], [0.25, 1.56, 0.02], '#E8453C', { ink: 0.01 });
  },
  streetlight({ k, time, h = 4.6, reach = 1 }) {
    k.cyl([0.14, 0.2, 0.35], [0, 0, 0], DARK);
    k.rod([0, 0.3, 0], [0, h, 0], 0.07, DARK);
    k.rod([0, h, 0], [0, h + 0.1, reach], 0.06, DARK);
    k.box([0.36, 0.14, 0.7], [0, h + 0.05, reach], DARK);
    const on = time !== 'day';
    k.box([0.28, 0.08, 0.58], [0, h - 0.03, reach], on ? LAMPLIGHT : PAPER, { ink: 0, layer: on ? 'glow' : 'still' });
    if (!on) return;
    k.halo(1.3, [0, h - 0.05, reach + 0.36], LAMPLIGHT, time === 'night' ? 0.6 : 0.3);
    k.pool(2.6, [0, reach], LAMPLIGHT, time === 'night' ? 0.45 : 0.15);
  },
  fire_hydrant({ k, color = '#E8453C' }) {
    k.cyl([0.26, 0.26, 0.1], [0, 0, 0], color);
    k.cyl([0.19, 0.19, 0.7], [0, 0.1, 0], color);
    k.ball([0.22, 0.18, 0.22], [0, 0.82, 0], color);
    k.rod([-0.32, 0.55, 0], [0.32, 0.55, 0], 0.09, GOLD);
  },
  swing_set({ k, p, color }) {
    for (const x of [-1.7, 1.7]) for (const z of [-0.8, 0.8]) k.rod([x, 0, z], [x, 2.9, 0], 0.07, color);
    k.rod([-1.85, 2.9, 0], [1.85, 2.9, 0], 0.08, color);
    for (const [x, seat] of [[-0.8, p.b], [0.8, p.c]]) {
      for (const dx of [-0.28, 0.28]) k.rod([x + dx, 0.68, 0], [x + dx, 2.9, 0], 0.018, DARK, { ink: 0 });
      k.box([0.7, 0.09, 0.32], [x, 0.6, 0], seat);
    }
  },
  /** Runs down towards +z. */
  slide({ k, p, color }) {
    for (const x of [-0.45, 0.45]) for (const z of [-1.9, -1]) k.rod([x, 0, z], [x, 2.9, z], 0.06, p.b);
    k.box([1.05, 0.12, 1.05], [0, 1.95, -1.45], p.c);
    for (const y of [0.45, 0.9, 1.35, 1.8]) k.rod([-0.45, y, -1.95], [0.45, y, -1.95], 0.045, p.b);
    k.cyl([0, 0.95, 0.75], [0, 2.9, -1.45], color, { sides: 4, tilt: [0, Math.PI / 4, 0] });
    const length = Math.hypot(1.8, 2.5);
    const tilt = [Math.atan2(1.8, 2.5), 0, 0];
    k.box([0.95, 0.09, length], [0, 1.08, 0.32], color, { tilt });
    for (const x of [-0.5, 0.5]) k.box([0.1, 0.3, length], [x, 1.05, 0.32], lighter(color, 0.25), { tilt });
  },
  seesaw({ k, p, color }) {
    k.cyl([0.12, 0.32, 0.6], [0, 0, 0], p.b);
    k.box([3, 0.12, 0.36], [0, 0.56, 0], color, { tilt: [0, 0, 0.16] });
    for (const side of [-1, 1]) k.rod([side * 1.05, 0.62 + side * 0.17, -0.14], [side * 1.05, 1.02 + side * 0.17, -0.14], 0.04, DARK);
  },
  sandbox({ k, p, color }) {
    k.box([2.5, 0.16, 1.5], [0, 0, 0], '#F6DDA0', { ink: 0 });
    for (const z of [-0.8, 0.8]) k.box([2.8, 0.3, 0.18], [0, 0, z], color);
    for (const x of [-1.32, 1.32]) k.box([0.18, 0.3, 1.6], [x, 0, 0], color);
    k.cyl([0.24, 0.18, 0.36], [-0.5, 0.16, 0.1], p.b);
    k.cyl([0.12, 0.32, 0.36], [0.35, 0.16, 0], '#EBC97F');
  },
  monkey_bars({ k, color }) {
    for (const x of [-1.4, 1.4]) for (const z of [-0.45, 0.45]) k.rod([x, 0, z], [x, 2.7, z], 0.065, color);
    for (const z of [-0.45, 0.45]) k.rod([-1.4, 2.7, z], [1.4, 2.7, z], 0.065, color);
    for (let x = -1.05; x < 1.1; x += 0.35) k.rod([x, 2.7, -0.45], [x, 2.7, 0.45], 0.04, lighter(color, 0.3));
  },
  basketball_hoop({ k }) {
    k.rod([0, 0, 0], [0, 3.4, 0], 0.08, DARK);
    k.box([1.7, 1.15, 0.1], [0, 3.1, 0.2], PAPER);
    k.box([0.6, 0.45, 0.02], [0, 3.3, 0.26], '#E8453C', { ink: 0, r: 0 });
    k.box([0.46, 0.33, 0.03], [0, 3.36, 0.26], PAPER, { ink: 0, r: 0 });
    k.cyl([0.3, 0.3, 0.05], [0, 3.2, 0.58], '#FF7B3E');
    k.cyl([0.28, 0.18, 0.4], [0, 2.8, 0.58], '#E9EDF3', { ink: 0.01, sides: 10 });
  },
};

export const PROP_TYPES = Object.keys(PROPS);

/* ------------------------------- Walls and doors -------------------------- */

const WALL_HEIGHT = 5.8;
const DOOR_SCALE = RIG.scale * 1.1; // Fits an adult.
const DOOR_TOP = 2.95 * DOOR_SCALE;
const DOOR_BEFORE = 0.05 * DOOR_SCALE; // How far the opening goes past the hinge...
const DOOR_AFTER = 1.13 * DOOR_SCALE; // ...and the other way.

/** Turns a wall's own axes, x along it and z into the room, into a position. */
function wallFrame(x, z, turn) {
  return (along, out) => [
    x + along * Math.cos(turn) + out * Math.sin(turn),
    z - along * Math.sin(turn) + out * Math.cos(turn),
  ];
}

/**
 * A wall along x from the origin, facing +z, with an opening where a door hangs at `hinge`.
 * `lift` keeps the shadows of neighboring walls from flickering where they overlap.
 */
function buildWall(k, length, {
  color, floor, panel, height = WALL_HEIGHT, thick = 0.2, hinge = null, trim = '#FBF6EC', shade = 0.16, lift = 0,
}) {
  const block = (from, to, bottom, top) => {
    k.box([to - from, top - bottom, thick], [(from + to) / 2, bottom, -thick / 2], color, { r: 0, ink: 0, layer: 'still' });
  };
  const pieces = hinge === null ? [[0, length]] : [[0, hinge - DOOR_BEFORE], [hinge + DOOR_AFTER, length]];
  for (const [from, to] of pieces) {
    block(from, to, 0, height);
    const middle = (from + to) / 2;
    if (panel) {
      k.box([to - from, 1.35, 0.03], [middle, 0, 0.015], panel, { r: 0, ink: 0, layer: 'still' });
      k.box([to - from, 0.09, 0.07], [middle, 1.35, 0.03], trim, { ink: 0.012 });
    }
    k.box([to - from, 0.24, 0.07], [middle, 0, 0.03], trim, { ink: 0.014 });
    if (!shade) continue;
    // Soft shadows where walls meet the floor.
    const low = panel ?? color;
    k.fade([[from, 0.24, 0.032], [to, 0.24, 0.032], [to, 0.85, 0.032], [from, 0.85, 0.032]], darker(low, shade), low);
    const y = 0.003 + lift * 0.001;
    k.fade([[to, y, 0.06], [from, y, 0.06], [from, y, 1.1], [to, y, 1.1]], darker(floor, shade), floor);
  }
  if (hinge !== null) block(hinge - DOOR_BEFORE, hinge + DOOR_AFTER, DOOR_TOP, height);
  k.box([length, 0.16, thick + 0.12], [length / 2, height, -thick / 2], trim, { layer: 'still' });
}

/**
 * A door that open_door can open. `hinge` is where it hangs and `turn` the way someone who
 * opens it faces. All of it has the same proportions as the action's own door.
 */
function buildDoor(k, materials, p, { hinge: [x, y, z], turn, style = 'panel', color = p.a, orbit = 0 }) {
  const s = DOOR_SCALE;
  k.at(x, y, z, turn, () => {
    for (const at of [0.07, -1.15]) k.box([0.1 * s, 2.98 * s, 0.3], [at * s, 0, 0], p.trim, { ink: 0.016 });
    k.box([1.32 * s, 0.1 * s, 0.3], [-0.54 * s, 2.95 * s, 0], p.trim, { ink: 0.016 });
  });

  const leaf = new Kit();
  leaf.box([1.06 * s, 2.88 * s, 0.07 * s], [-0.54 * s, 0.03 * s, 0], color);
  for (const side of [-1, 1]) {
    const face = side * 0.04 * s;
    const inset = (w, h, at, paint, layer = 'solid') => leaf.box([w * s, h * s, 0.02], [-0.53 * s, at * s, face], paint, { ink: 0.012, r: 0, layer });
    if (style === 'glass') inset(0.76, 2.2, 0.45, '#BFE6F5');
    else if (style === 'school') inset(0.3, 0.95, 1.6, '#BFE6F5');
    else for (const at of [0.25, 1.65]) inset(0.72, 1.02, at, lighter(color, 0.25));
  }
  const lever = new Kit();
  for (const side of [-1, 1]) {
    const out = side * DOOR_ACTION.handleZ * s;
    lever.rod([0, 0, 0], [0, 0, out], 0.022 * s, METAL);
    lever.rod([-0.01 * s, 0, out], [0.19 * s, 0, out], 0.024 * s, METAL);
  }

  const object = new THREE.Group();
  object.position.set(x, y, z);
  object.rotation.y = turn;
  const swinging = new THREE.Group();
  swinging.add(leaf.bake(materials));
  const handle = lever.bake(materials);
  handle.position.set(-DOOR_ACTION.handleX * s, DOOR_ACTION.handleY * s, 0);
  swinging.add(handle);
  object.add(swinging);
  return { object, swinging, handle, hinge: new THREE.Vector3(x, y, z), turn, orbit };
}

/* --------------------------------- Locations ------------------------------ */

/** Every room's outline. The door is in an angled corner, where its front can be seen. */
const ROOM = { left: -6.2, back: -6, front: 2.6, corner: 3.7, doorTurn: 2.1, doorWall: 3.4 };

/** Walls, floor and door of a room. Locations furnish it. */
function buildRoom({ k, p, setDoor }, { lines = 'tiles', panel, door = {} } = {}) {
  const { left, back, front, corner, doorTurn, doorWall } = ROOM;
  const turn = doorTurn - Math.PI;
  const endX = corner + Math.cos(turn) * doorWall;
  const endZ = back - Math.sin(turn) * doorWall;
  const look = { color: p.wall, floor: p.floor, panel, trim: p.trim };
  const hinge = (doorWall - 1.08 * DOOR_SCALE) / 2;

  k.at(corner, 0, back, turn, () => buildWall(k, doorWall, { ...look, hinge, lift: 1 }));
  k.at(left, 0, back, 0, () => buildWall(k, corner - left, look));
  k.at(left, 0, front, Math.PI / 2, () => buildWall(k, front - back, { ...look, lift: 2 }));
  k.at(endX, 0, endZ, -Math.PI / 2, () => buildWall(k, front - endZ, { ...look, lift: 3 }));
  for (const [x, z] of [[left, back], [corner, back], [endX, endZ]]) {
    k.rod([x, 0, z], [x, WALL_HEIGHT, z], 0.022, OUTLINE_COLOR, { ink: 0, layer: 'still', sides: 6 });
  }

  // A few quiet lines on the floor.
  const line = darker(p.floor, 0.13);
  for (let z = back + 1.1; z < 6; z += lines === 'planks' ? 0.9 : 1.3) k.flat([11.6, 0.025], [-0.4, z], line, 1.4);
  if (lines === 'tiles') for (let x = left + 1.3; x < endX; x += 1.3) k.flat([0.025, 12], [x, 0], line, 1.4);

  const at = wallFrame(corner, back, turn);
  const [x, z] = at(hinge, -0.1);
  setDoor({ hinge: [x, 0, z], turn: doorTurn, ...door });
  const [signX, signZ] = at(doorWall / 2, 0.02);
  return { backZ: back + 0.01, leftX: left + 0.01, sign: [signX, signZ, turn] };
}

/** A building's front, `w` wide from x, with an opening if `door` is set. */
function buildFacade(k, { x, z, w, h, color, door = null, trim = '#FBF6EC', time }) {
  k.at(x, 0, z, 0, () => {
    buildWall(k, w, { color, height: h, thick: 3, hinge: door, trim, shade: 0 });
    for (const edge of [0, w]) k.rod([edge, 0, 0], [edge, h, 0], 0.025, OUTLINE_COLOR, { ink: 0, layer: 'still', sides: 6 });
    // What shows behind the open door.
    if (door === null) return;
    k.box([2, 5, 0.1], [door + 0.5, 0, -1.7], time === 'night' ? GOLD : '#F7DDAE', { r: 0, ink: 0, layer: 'glow' });
    k.box([2, 0.04, 1.7], [door + 0.5, -0.02, -0.85], '#D9A066', { r: 0, ink: 0, layer: 'still' });
  });
}

const LOCATIONS = {
  /* Home & yard */
  living_room: {
    label: 'Living room', kind: 'cozy',
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { lines: 'planks' });
      const [left, right] = dice.shuffle(['bookshelf', 'window']);
      place('rug', 0, -1.4, 0, { color: p.b, round: dice.chance(0.4), w: 4.8, d: 3 });
      place('sofa', -0.5, backZ + 0.05, 0, { color: p.a });
      for (const x of dice.pick([[-1.35, 0.35], [-0.5]])) place('picture', x, backZ, 0, { y: 2.3, color: p.d, w: 1.2, h: 1 });
      place(left, -4.2, backZ, 0, left === 'window' ? { y: 1.7, curtains: p.c } : {});
      place(right, 2.4, backZ, 0, right === 'window' ? { y: 1.7, w: 1.4, curtains: p.c } : { w: 1.5 });
      place('floor_lamp', -2.75, backZ + 0.55, 0, { color: p.c });
      place('tv_stand', leftX, -3, Math.PI / 2);
      place('coffee_table', -3.5, -3.2, Math.PI / 2);
      place('plant', left === 'window' ? -4.4 : -5.5, backZ + 0.75, 0, { color: p.d });
    },
  },
  kitchen: {
    label: 'Kitchen', kind: 'cozy',
    build(c) {
      const { p, place, dice } = c;
      const { backZ } = buildRoom(c, { door: { style: 'glass' } });
      const cabinets = dice.pick([p.a, p.b, mix(p.wood, '#FFFFFF', 0.15)]);
      const soft = lighter(cabinets, 0.3);
      // The sink stays in the middle, below the window.
      const sides = dice.pick([
        [['fridge', 1.55], ['counter', 1.1], ['stove', 1.4], ['counter', 0.9]],
        [['counter', 0.9], ['stove', 1.4], ['counter', 1.1], ['fridge', 1.55]],
        [['fridge', 1.55], ['stove', 1.4], ['counter', 2]],
      ]);
      let x = -5.85;
      for (const [type, w] of sides) {
        place(type, x + w / 2, backZ, 0, type === 'fridge' ? {} : { w, color: soft, drawers: w < 1 });
        if (type === 'counter') place('upper_cabinet', x + w / 2, backZ, 0, { y: 2.5, w, color: soft });
        if (type === 'stove') place('range_hood', x + w / 2, backZ, 0, { y: 2.7 });
        x += w;
      }
      place('kitchen_sink', x + 0.9, backZ, 0, { w: 1.8, color: soft });
      place('window', x + 0.9, backZ, 0, { y: 1.95, w: 1.3, h: 1.6 });
      x += 1.8;
      place('counter', x + 0.9, backZ, 0, { w: 1.8, color: soft, drawers: true });
      place('upper_cabinet', x + 1, backZ, 0, { y: 2.5, w: 1.5, color: soft });
      place('dining_table', -4.1, -2.9, 0, { round: dice.chance(0.5) });
      place('pendant_lamp', -4.1, -2.9, 0, { y: 3.5, color: p.a });
      for (const side of [-1, 1]) place('chair', -4.1 + side * 1.3, -2.9, -side * (Math.PI / 2), { color: p.d });
    },
  },
  bedroom: {
    label: 'Bedroom', kind: 'cozy',
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { lines: 'planks' });
      place('rug', 0, -1.3, 0, { color: p.c, round: dice.chance(0.5), w: 4.2, d: 2.6 });
      place('bed', -3.5, backZ, 0, { color: p.a });
      for (const x of [-5.25, -1.75]) place('nightstand', x, backZ, 0);
      place('picture', -3.5, backZ, 0, { y: 2.3, w: 1.6, h: 1, color: p.b });
      place('window', 0.1, backZ, 0, { y: 1.7, w: 1.8, curtains: p.b });
      place(dice.pick(['dresser', 'wardrobe', 'bookshelf']), 2.45, backZ, 0, { w: 1.7 });
      place('plant', leftX + 0.6, -1.6, 0, { color: p.d });
    },
  },
  porch_yard: {
    label: 'Front porch & yard', kind: 'sunny', ground: '#9AD38F', clear: 2.7, far: 'hills',
    build(c) {
      const { k, near, p, place, dice, time, setDoor } = c;
      const front = -8;
      const deck = 0.36;
      const siding = p.wall;
      const roof = dice.pick(['#8A6FA8', '#B5645A', '#5F7FA8', '#6E8C7A']);
      const hinge = 0.54 * DOOR_SCALE; // Centers the door.
      k.at(0, deck, 0, 0, () => buildFacade(k, { x: -6.5, z: front, w: 13, h: 4.9, color: siding, door: 6.5 - hinge, time }));
      k.box([13.1, deck, 0.3], [0, 0, front - 0.1], '#B9B3C4');
      for (let y = 1.6; y < 5; y += 0.55) for (const side of [-1, 1]) k.box([5.4, 0.03, 0.02], [side * 3.75, y, front + 0.01], darker(siding, 0.14), { ink: 0, r: 0, layer: 'still' });
      k.box([14, 0.25, 4.2], [0, 6.35, front - 1.35], roof, { tilt: [0.6, 0, 0] });
      for (const x of [-4.9, -2.3, 2.3, 4.9]) place('window', x, front + 0.02, 0, { y: 1.75, w: 1.3, h: 1.6, outside: true });
      // The porch, with steps up to the door.
      k.box([7.4, deck, 2.2], [0, 0, front + 1.1], '#D8B48A');
      k.box([2.7, deck / 2, 0.55], [0, 0, front + 2.45], '#E4C6A0');
      k.box([7.8, 0.2, 2.9], [0, 4.45, front + 1.2], roof, { tilt: [0.16, 0, 0] });
      for (const x of [-3.5, 3.5]) k.box([0.24, 4, 0.24], [x, deck, front + 2], p.trim);
      for (const side of [-1, 1]) {
        k.box([2, 0.1, 0.12], [side * 2.45, 1.2, front + 2], p.trim);
        for (let i = 0; i < 6; i += 1) k.box([0.08, 0.85, 0.08], [side * (1.55 + i * 0.34), deck, front + 2], p.trim, { ink: 0.014 });
      }
      place('plant', -2.9, front + 1.2, 0, { y: deck, color: p.b });
      setDoor({ hinge: [-hinge, deck, front - 0.1], turn: Math.PI, orbit: 0.6, color: p.a });

      near.flat([2.1, 9], [0, -1], '#DCD3C4', 1);
      for (let z = -5; z < 3; z += 1.3) near.flat([2.1, 0.03], [0, z], '#B9AFA2', 2);
      place('picket_fence', -11, -3.7, 0, { w: 9.6 });
      place('picket_fence', 1.4, -3.7, 0, { w: 9.6 });
      place('mailbox', dice.pick([-1.85, 1.95]), -3.15, 0, { color: p.b });
      for (const x of [-5.4, -4.2, 4.5, 5.7]) place('bush', x, front + 0.75, 0);
      for (const [x, z, size] of [[-9.2, -6.5, 1.25], [9.4, -7.5, 1.35], [-14, -9, 1.5], [14.5, -10, 1.4], [-19, -7, 1.5], [19.5, -8, 1.6]]) place('tree', x + dice.range(-0.6, 0.6), z, 0, { size });
    },
  },
  garage: {
    label: 'Garage', kind: 'workshop', clear: 2.4,
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { door: { color: p.b } });
      place('garage_door', 1, backZ, 0);
      place('workbench', -3.9, backZ, 0);
      place('tool_board', -3.9, backZ, 0, { y: 2.1 });
      const [first, second] = dice.shuffle(['tool_chest', 'cardboard_boxes']);
      const along = { tool_chest: [leftX, Math.PI / 2], cardboard_boxes: [leftX + 0.6, Math.PI / 2] };
      place(first, along[first][0], -3.9, along[first][1]);
      place(second, along[second][0], -2.6, along[second][1]);
      place('tire_stack', -1.7, backZ + 0.75, 0, { count: dice.pick([2, 3, 4]) });
      for (const x of [-3.9, 0.6]) place('shop_lamp', x, -4.4, 0, { y: 4.15 });
    },
  },

  /* School & campus */
  classroom: {
    label: 'Classroom', kind: 'crisp',
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { panel: mix(p.wall, p.b, 0.25), door: { style: 'school' } });
      place('whiteboard', -0.3, backZ, 0, { y: 1.65 });
      place('us_flag', 2.2, backZ, 0, { y: 2.6 });
      place('clock', -0.3, backZ, 0, { y: 4.25 });
      const side = dice.pick([-3.5, -3.1]);
      place('teacher_desk', side, -5, 0);
      place('globe', side + 0.15, -5, 0, { y: 0.96 });
      for (const [x, z] of [[-4.7, -2.7], [-2.8, -2.7], [2, -2.9]]) place('student_desk', x, z, Math.PI, { color: dice.pick(p.accents) });
      place('bulletin_board', leftX, -3.4, Math.PI / 2, { y: 1.8 });
      place('bookshelf', -5.3, backZ, 0, { w: 1, h: 2.3 });
      place('plant', 3, backZ + 0.5, 0, { color: p.c });
    },
  },
  school_hallway: {
    label: 'School hallway', kind: 'crisp',
    build(c) {
      const { k, p, place, dice } = c;
      const { backZ, leftX, sign } = buildRoom(c, { door: { style: 'school' } });
      place('lockers', -4, backZ, 0, { color: p.a, count: 5 });
      place('bulletin_board', 0, backZ, 0, { y: 1.9 });
      place('lockers', 2.6, backZ, 0, { color: p.a, count: 2 });
      place(dice.pick(['bench', 'water_fountain']), 0, backZ, 0, { w: 2.2 });
      place('clock', 0, backZ, 0, { y: 4.1 });
      place('sign', -4, backZ, 0, { y: 4.3, words: dice.pick(['GO TEAM', 'WELCOME', 'BE KIND']), color: p.b });
      place('exit_sign', sign[0], sign[1], sign[2], { y: 4.15 });
      place('lockers', leftX, -2.6, Math.PI / 2, { color: p.a, count: 6 });
      place('trash_can', -1.5, backZ + 0.45, 0, { color: p.d });
      k.flat([11.4, 0.35], [-0.4, -3.9], lighter(p.a, 0.35), 2);
    },
  },
  school_cafeteria: {
    label: 'School cafeteria', kind: 'crisp',
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { panel: mix(p.wall, p.a, 0.25), door: { style: 'school' } });
      place('serving_counter', -0.7, backZ, 0, { color: p.b });
      place('menu_board', -0.7, backZ, 0, { y: 2.9, title: 'LUNCH' });
      place('vending_machine', 2.75, backZ, 0, { color: p.a });
      place('window', -4.6, backZ, 0, { y: 1.8, w: 1.9 });
      place('trash_can', -3.7, backZ + 0.5, 0);
      place('cafeteria_table', -4.1, -3.1, 0, { color: p.c });
      place(dice.pick(['bulletin_board', 'chart']), leftX, -3.2, Math.PI / 2, { y: 2 });
    },
  },
  playground: {
    label: 'Playground', kind: 'sunny', ground: '#9AD38F', clear: 2.6, far: 'hills',
    build(c) {
      const { k, p, place, dice, time, setDoor } = c;
      k.disc(8.2, [-0.5, -4.5], '#E9C98E', 1, 0.62);
      const [first, second] = dice.shuffle(['swing_set', 'monkey_bars']);
      place(first, -4, -4.7, 0, { color: p.a });
      place(second, -8, -7.2, 0.2, { color: p.d });
      place('slide', 2.9, -4.9, -0.25, { color: p.b });
      place('sandbox', -0.5, -6.3, 0, { color: p.c });
      place('basketball_hoop', 0.3, -8.6, 0);
      place('seesaw', -8.3, -3.6, 0.3, { color: p.c });

      // The school, with the door to the yard.
      const front = -10;
      const hinge = 5;
      buildFacade(k, { x: hinge - 3.2, z: front, w: 14, h: 5, color: p.wall, door: 3.2, time });
      for (const x of [3.1, 8.6, 11, 13.4]) place('window', x, front + 0.02, 0, { y: 1.6, w: 1.6, outside: true });
      place('sign', hinge + 0.6, front + 0.02, 0, { y: 4.1, words: 'SCHOOL', color: p.a, size: 0.085 });
      setDoor({ hinge: [hinge, 0, front - 0.1], turn: Math.PI, orbit: 0.6, style: 'school', color: p.a });

      for (const [x, z, size] of [[-4.5, -11, 1.3], [-9.5, -11.5, 1.5], [-14, -8, 1.4], [-19, -11, 1.6], [18, -9, 1.5], [22, -11, 1.5]]) place('tree', x + dice.range(-0.6, 0.6), z, 0, { size });
      place('picket_fence', -22, -9.4, 0, { w: 23.5, color: '#F2E4C8' });
      place('bench', -2.6, -8.9, 0);
      for (const x of [-6.2, 2]) place('streetlight', x, -8.9, 0);
    },
  },

  /* Market, office & city */
  supermarket: {
    label: 'Supermarket', kind: 'crisp',
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { door: { style: 'glass' } });
      place('fridge_case', -0.2, backZ, 0);
      place('sign', -0.2, backZ, 0, { y: 4, words: dice.pick(['FRESH FOOD', 'MILK', 'DAIRY']), color: p.b });
      for (const x of [-4.2, 2.95]) place('grocery_shelf', x, backZ + 0.5, 0, { color: p.a, w: x < 0 ? 2.9 : 1.2 });
      place('grocery_shelf', leftX + 0.5, -2.8, Math.PI / 2, { color: p.a });
      place(dice.pick(['fruit_stand', 'grocery_shelf']), -3.4, -3, 0, { w: 2.3 });
      place('checkout', 2, -2.9, Math.PI / 2, { color: p.b });
      place('shopping_cart', -1.75, -3.9, 0.5, { color: p.a });
    },
  },
  office: {
    label: 'Office', kind: 'crisp',
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { door: { style: 'glass' } });
      for (const x of [-4.4, 0]) place('window', x, backZ, 0, { y: 1.7, w: 2.6, h: 2.2 });
      place('glass_partition', -2.3, -4.55, Math.PI / 2);
      place('office_desk', -4.3, -4.5, 0);
      place('swivel_chair', -4.45, -3.45, Math.PI + 0.3, { color: p.a });
      place('office_desk', 0.2, backZ + 0.65, 0);
      const [first, second] = dice.shuffle(['filing_cabinet', 'water_cooler', 'plant']);
      for (const [type, x] of [[first, -1.5], [second, 2.1]]) place(type, x, backZ + (type === 'plant' ? 0.5 : 0), 0, type === 'plant' ? { color: p.d } : {});
      place('chart', 2.5, backZ, 0, { y: 2.5 });
      place('bookshelf', leftX, -2.6, Math.PI / 2, { h: 2.4 });
    },
  },
  city_street: {
    label: 'City street', kind: 'sunny', ground: '#8D90A6', clear: 6.3, far: 'city',
    build(c) {
      const { k, near, p, place, dice, time, setDoor } = c;
      const front = -8.6;
      const curb = -6.6;
      const walk = '#DAD5DC';
      // The far sidewalk, and the near one where the characters stand. All is level with
      // the floor, so they can cross.
      k.flat([60, 2.1], [0, curb - 1], walk, 1);
      k.flat([60, 0.2], [0, curb], '#B4AEBD', 2);
      for (let x = -29; x < 30; x += 1.6) k.flat([0.03, 2], [x, curb - 1.1], '#B4AEBD', 2);
      near.flat([60, 12], [0, 4.7], walk, 1);
      near.flat([60, 0.2], [0, -1.3], '#B4AEBD', 2);
      for (let x = -29; x < 30; x += 1.6) near.flat([0.03, 12], [x, 4.8], '#B4AEBD', 2);
      // Lane markings, and a crosswalk in the middle.
      for (const z of [-4.02, -3.86]) for (const side of [-1, 1]) k.flat([28, 0.07], [side * 16, z], GOLD, 2);
      for (let z = curb + 0.5; z < -1.6; z += 0.72) near.flat([2.8, 0.4], [0, z], '#F4F1EA', 2);

      const shops = dice.shuffle(['CAFE', 'PIZZA', 'BOOKS', 'TOYS', 'BAKERY', 'MUSIC', 'DINER', 'FLOWERS', 'GAMES', 'PETS', 'SHOES']);
      const paints = dice.shuffle(WALLS.sunny);
      const shop = (x, w, index, doorAt = null) => {
        const color = index === 0 ? p.wall : paints[index % paints.length];
        const accent = p.accents[index % p.accents.length];
        const h = doorAt === null ? dice.range(4.9, 7.4) : 5.3;
        buildFacade(k, { x, z: front, w, h, color, door: doorAt, time });
        const glassWidth = w - 2.7;
        const glassAt = x + 0.4 + glassWidth / 2;
        place('window', glassAt, front + 0.02, 0, { y: 0.8, w: glassWidth, h: 2, outside: true });
        if (doorAt === null) {
          k.box([1.3, 3.4, 0.08], [x + w - 1.05, 0, front + 0.04], accent);
          k.box([0.9, 2.3, 0.03], [x + w - 1.05, 0.7, front + 0.09], time === 'night' ? GOLD : '#9FD3EA', { ink: 0.012, r: 0, layer: 'glow' });
        }
        // A striped awning over the shop window, and the sign.
        const stripes = Math.round(glassWidth / 0.4);
        for (let i = 0; i < stripes; i += 1) {
          k.box([glassWidth / stripes, 0.08, 1], [glassAt + ((i + 0.5) / stripes - 0.5) * glassWidth, 3.25, front + 0.45], i % 2 ? PAPER : accent, { r: 0, ink: 0.014, tilt: [0.45, 0, 0] });
        }
        k.box([w - 0.4, 0.75, 0.12], [x + w / 2, 4.02, front + 0.06], darker(accent, 0.12));
        k.text(shops[index % shops.length], [x + w / 2, 4.17, front + 0.14], 0.09, '#FFFFFF', { layer: time === 'night' ? 'glow' : 'still' });
        if (h > 6.3) for (const side of [-1, 1]) place('window', x + w / 2 + side * w * 0.22, front + 0.02, 0, { y: 5.25, w: 0.9, h: 0.8, outside: true });
      };
      const hinge = 1.15;
      shop(-2.5, 5.4, 0, hinge + 2.5);
      setDoor({ hinge: [hinge, 0, front - 0.1], turn: Math.PI, orbit: 0.6, style: 'glass', color: p.a });
      let index = 1;
      for (const side of [-1, 1]) {
        let edge = side < 0 ? -2.5 : 2.9;
        while (Math.abs(edge) < 24) {
          const w = dice.range(4.6, 5.8);
          shop(side < 0 ? edge - w : edge, w, index);
          edge += side * w;
          index += 1;
        }
      }

      for (const x of [-18.6, -10.6, -2.6, 5.6, 13.4, 21.4]) place('streetlight', x, curb - 0.35, 0);
      place('fire_hydrant', dice.pick([-1.75, -3.6]), curb - 0.4, 0);
      place('trash_can', 4.4, curb - 0.45, 0, { color: p.d });
      place('bench', -5.4, front + 0.2, 0);
      for (const x of [-7.5, 9.4, 17]) place('tree', x, curb - 0.45, 0, { size: 0.95 });
    },
  },
  restaurant_cafe: {
    label: 'Restaurant & café', kind: 'cozy',
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { lines: dice.pick(['planks', 'tiles']), panel: darker(p.wall, 0.16), door: { style: 'glass' } });
      place('cafe_counter', -0.3, backZ, 0, { color: p.a });
      place('menu_board', -0.3, backZ, 0, { y: 2.75, title: dice.pick(['CAFE', 'DINER', 'MENU']) });
      place('window', -4.4, backZ, 0, { y: 1.75, w: 2.3, curtains: p.b });
      place('window', 2.75, backZ, 0, { y: 1.75, w: 1.2 });
      place('booth', leftX, -3, Math.PI / 2, { color: p.b });
      for (const [x, z] of [[-2.9, -3], [1.95, -2.9]]) {
        place('dining_table', x, z, 0, { round: true, w: 1.2 });
        place('chair', x, z - 0.95, 0, { color: p.c });
      }
      for (const x of [-2.9, -0.3, 2.2]) place('pendant_lamp', x, -4.2, 0, { y: 4, color: p.a });
      place('plant', 2.9, backZ + 0.55, 0, { color: p.d });
    },
  },
  hospital_room: {
    label: 'Hospital room', kind: 'crisp',
    build(c) {
      const { p, place, dice } = c;
      const { backZ, leftX } = buildRoom(c, { panel: mix(p.wall, '#FFFFFF', 0.3), door: { style: 'school', color: mix(p.b, '#FFFFFF', 0.25) } });
      place('hospital_bed', -3.5, backZ, 0, { color: p.b });
      place('heart_monitor', -1.95, backZ + 0.6, 0);
      place('iv_stand', -4.85, backZ + 0.7, 0);
      place('red_cross', -3.5, backZ, 0, { y: 2.9 });
      place('window', 0.2, backZ, 0, { y: 1.75, w: 2, curtains: dice.chance(0.5) ? p.c : undefined });
      place('medical_cabinet', 2.6, backZ, 0);
      place(dice.pick(['clock', 'picture']), 2.6, backZ, 0, { y: 2.5, color: p.d });
      place('privacy_curtain', leftX + 0.5, -2.9, Math.PI / 2, { color: p.d });
      place('chair', -1.9, -3, -0.6, { color: p.a });
      place('plant', 1.45, backZ + 0.5, 0, { color: p.c });
    },
  },
};

/** The Environment menu's sections. */
export const ENVIRONMENT_SECTIONS = Object.fromEntries(Object.entries({
  'Home & yard': ['living_room', 'kitchen', 'bedroom', 'porch_yard', 'garage'],
  'School & campus': ['classroom', 'school_hallway', 'school_cafeteria', 'playground'],
  'Market, office & city': ['supermarket', 'office', 'city_street', 'restaurant_cafe', 'hospital_room'],
}).map(([title, names]) => [title, names.map((name) => ({ name, label: LOCATIONS[name].label }))]));

/**
 * A dome with clouds or stars, and hills or a skyline on the horizon. `details` are dice for
 * what only shows at some times of day, so that everything else stays where it is.
 */
function buildSky(dice, details, time, far) {
  const sky = SKIES[time];
  const k = new Kit();
  if (far === 'hills') {
    for (let i = 0; i < 9; i += 1) k.ball([dice.range(8, 12), dice.range(2.5, 4.6), 4], [(i - 4) * 9, -0.5, -38 - (i % 3) * 2], i % 2 ? sky.hill : mix(sky.hill, sky.low, 0.25), { ink: 0, layer: 'glow' });
  } else {
    for (let i = 0; i < 17; i += 1) {
      const x = (i - 8) * 4.4;
      const h = dice.range(7, 15);
      const z = -32 - (i % 3) * 2;
      k.box([4, h, 3], [x, 0, z], mix(sky.city, sky.low, (i % 3) * 0.2), { ink: 0, r: 0, layer: 'glow' });
      if (time === 'day') continue;
      for (let j = 0; j < 8; j += 1) if (details.chance(0.6)) k.box([0.5, 0.6, 0.1], [x - 0.9 + (j % 3) * 0.9, h - 1.4 - Math.floor(j / 3) * 1.5, z + 1.55], GOLD, { ink: 0, r: 0, layer: 'glow' });
    }
  }
  for (const [x, y, s] of [[-15, 9.5, 1.3], [-4, 13, 1], [8, 10.5, 1.5], [20, 13.5, 1.2], [-25, 14, 1.4], [1, 18, 1.5]]) {
    const left = x + dice.range(-1.5, 1.5);
    for (const [dx, dy, r] of [[0, 0, 1.5], [-1.5, -0.35, 1], [1.5, -0.3, 1.1], [0.6, 0.5, 1.1]]) {
      k.ball([r * s * 1.1, r * s * 0.8, r * 0.6], [left + dx * s, y + dy * s, -43], sky.cloud, { ink: 0, layer: 'glow' });
    }
  }
  if (time === 'night') {
    k.ball([1.7, 1.7, 0.4], [13, 15.5, -46], '#FFF3C4', { ink: 0, layer: 'glow' });
    for (let i = 0; i < 70; i += 1) {
      const r = details.range(0.06, 0.14);
      k.ball([r, r, r], [details.range(-34, 34), details.range(7, 30), -42], '#FFFFFF', { ink: 0, layer: 'glow' });
    }
  }

  const dome = new THREE.SphereGeometry(56, 32, 24);
  const { position } = dome.attributes;
  const colors = new Float32Array(position.count * 3);
  const top = new THREE.Color(sky.top);
  const low = new THREE.Color(sky.low);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i += 1) {
    color.lerpColors(low, top, THREE.MathUtils.smoothstep(position.getY(i) / 56, 0.02, 0.5)).toArray(colors, i * 3);
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return { kit: k, dome };
}

/* -------------------------------- The builder ----------------------------- */

/**
 * The set of a scene. Add `object` to it, and light it by `look`.
 *
 * env.build({ location, seed, wallColor, timeOfDay, props }) replaces the set. The seed and
 * time of day stay locked when left out, and so do the wall color and props while the
 * location is the same. `props` changes the furniture:
 *
 *   { hide: ['rug'], add: [{ type: 'plant', at: [2, -3], turn: 0.5, color: '#4D96FF' }] }
 *
 * and a list alone is what to add. PROP_TYPES has every type. Other settings of an added
 * prop, like `y` or `w`, go to the prop itself.
 */
export function createEnvironment() {
  const object = new THREE.Group();
  object.name = 'environment';
  const set = new THREE.Group(); // Steps back for vehicles.
  const sky = new THREE.Group(); // Grows with the distance of the camera.
  const fill = new THREE.DirectionalLight('#FFFFFF', Math.PI);
  fill.position.set(6, 5, 8);
  const lamp = new THREE.SpotLight('#FFFFFF', Math.PI, 0, 0.72, 0.9, 0);
  object.add(set, sky, fill, fill.target, lamp, lamp.target);

  const materials = createMaterials();
  const skyMaterials = createMaterials({ fog: false });
  const domeMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false,
  });

  let settings = { location: OPEN_FIELD, seed: DEFAULT_SEED, wallColor: null, timeOfDay: 'day', props: null };
  let look = null;
  let door = null;
  let nearby = null; // What vehicles would stand on.

  function clear(group) {
    group.traverse(({ geometry }) => geometry?.dispose());
    group.clear();
  }

  function lookOf(kind, time, { ground, indoor, backdrop }) {
    const { shade, sun, fill: soft = null, lamp: pool = null } = LIGHTING[kind][time];
    const color = (values) => new THREE.Color().setRGB(...values);
    return {
      ambient: color(shade), sun: color(sun), fill: soft && color(soft), lamp: pool && color(pool),
      ground, backdrop, indoor,
      fog: indoor ? [1000, 2000] : [20, 58],
      sunAt: SUN[kind],
      shadow: WIDE_SHADOW,
    };
  }
  /** The open field: the look without a set, null where the scene keeps its own. */
  const fieldLook = (time) => ({
    ...lookOf('field', time, { ground: FIELD[time].ground, backdrop: FIELD[time].sky, indoor: false }),
    fog: null, shadow: null,
  });

  function check(next) {
    if (next.location !== OPEN_FIELD && !Object.hasOwn(LOCATIONS, next.location)) {
      throw new Error(`Unknown location "${next.location}". Use one of: ${[OPEN_FIELD, ...Object.keys(LOCATIONS)].join(', ')}.`);
    }
    if (!Object.hasOwn(TIMES_OF_DAY, next.timeOfDay)) {
      throw new Error(`Unknown time of day "${next.timeOfDay}". Use one of: ${Object.keys(TIMES_OF_DAY).join(', ')}.`);
    }
    for (const type of [...next.hide, ...next.add.map((item) => item.type)]) {
      if (!Object.hasOwn(PROPS, type)) throw new Error(`Unknown prop "${type}". Use one of: ${PROP_TYPES.join(', ')}.`);
    }
  }

  function build(options = {}) {
    const given = Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
    const moved = given.location !== undefined && given.location !== settings.location;
    const next = { ...settings, ...(moved && { wallColor: null, props: null }), ...given };
    next.seed = String(next.seed);
    next.timeOfDay = String(next.timeOfDay).toLowerCase();
    const list = Array.isArray(next.props) ? { add: next.props } : next.props ?? {};
    const hide = list.hide ?? [];
    const add = (list.add ?? []).map((item) => (typeof item === 'string' ? { type: item } : item));
    check({ ...next, hide, add });
    settings = next;

    const { location, seed, timeOfDay: time } = settings;
    clear(set);
    clear(sky);
    door = null;
    nearby = null;
    if (location === OPEN_FIELD) {
      look = fieldLook(time);
      object.visible = false;
      unframe();
      return env;
    }

    const { kind, ground, far, build: furnish } = LOCATIONS[location];
    // Every part has dice of its own, so an override or another time of day changes
    // nothing else.
    const diceFor = (part) => createDice(`${seed}|${location}|${part}`);
    const p = createPalette(diceFor('palette'), kind, settings.wallColor);
    const k = new Kit();
    const near = new Kit();
    const counts = {};
    const put = (type, x, z, turn, { y = 0, ...details }) => {
      counts[type] = (counts[type] ?? 0) + 1;
      const dice = diceFor(`${type} ${counts[type]}`);
      const own = dice.pick(p.accents);
      // Props with a color of their own keep it unless they get another.
      const color = details.color ?? (OWN_COLOR.has(type) ? undefined : own);
      if (!details.added && hide.includes(type)) return;
      k.at(x, y, z, turn, () => PROPS[type]({ k, p, dice, time, sky: SKIES[time], ...details, color }));
    };
    const place = (type, x, z, turn = 0, details = {}) => put(type, x, z, turn, details);
    const setDoor = (spec) => {
      door = buildDoor(k, materials, p, spec);
    };
    furnish({ k, near, p, time, place, setDoor, dice: diceFor('layout') });
    add.forEach(({ type, at: [x, z] = [2.2, -3.2], turn = 0, ...details }) => put(type, x, z, turn, { ...details, added: true }));

    set.add(k.bake(materials));
    nearby = near.bake(materials);
    set.add(nearby, door.object);
    if (far) {
      const { kit, dome } = buildSky(diceFor('sky'), diceFor('night sky'), time, far);
      const mesh = new THREE.Mesh(dome, domeMaterial);
      mesh.renderOrder = -1;
      sky.add(mesh, kit.bake(skyMaterials));
    }

    const indoor = !far;
    look = lookOf(kind, time, {
      indoor,
      ground: ground ?? p.floor,
      backdrop: indoor ? mix(p.wall, '#FFFFFF', 0.55) : SKIES[time].low,
    });
    if (look.fill) fill.color.copy(look.fill);
    if (look.lamp) lamp.color.copy(look.lamp);
    fill.visible = Boolean(look.fill);
    lamp.visible = Boolean(look.lamp);
    object.visible = true;
    unframe();
    return env;
  }

  /** The set in its normal place, around the characters. */
  function unframe() {
    set.scale.setScalar(1);
    set.position.set(0, 0, 0);
    sky.scale.setScalar(1);
    lamp.position.set(0, 9, 3.5);
    lamp.target.position.set(0, 0, -1.2);
    if (nearby) nearby.visible = true;
  }

  const env = {
    object,
    build,
    unframe,

    get location() { return settings.location; },
    get seed() { return settings.seed; },
    get timeOfDay() { return settings.timeOfDay; },

    /** Whether the characters are in a set rather than the open field. */
    get active() { return settings.location !== OPEN_FIELD; },

    /** Whether there is a door for open_door. */
    get hasDoor() { return Boolean(door); },

    /** Only streets, yards and the garage have room for a vehicle. */
    get fitsVehicles() { return LOCATIONS[settings.location]?.clear !== undefined; },

    /** Colors of the lights, the sky and the ground. The scene applies them. */
    get look() { return look; },

    /** The open field's look at the same time of day, for vehicles that fit nowhere else. */
    get fieldLook() { return fieldLook(settings.timeOfDay); },

    /**
     * Makes room for a vehicle at the origin. `reach` is how far it gets from there, and
     * `tanX` half the width of the picture at a distance of 1. `size` is how much farther
     * away the camera is than usual.
     */
    frameVehicle({ reach, distance, tanX, size }) {
      const { clear: room, far } = LOCATIONS[settings.location];
      const halfWidth = far ? 23 : 5.4;
      const scale = Math.max(1, ((distance + reach + 6) * tanX) / halfWidth);
      set.scale.setScalar(scale);
      set.position.z = -Math.max(0, reach + 0.6 - room * scale);
      sky.scale.setScalar(Math.max(1, size));
      lamp.position.set(0, 9 * size, 3.5 * size);
      lamp.target.position.set(0, 0, 0);
      nearby.visible = false;
    },

    /**
     * Poses a hero `time` seconds into open_door at the set's own door, and swings it with
     * him. Returns where he is and the `orbit` of a camera that sees both.
     */
    useDoor(hero, time) {
      const { x, z, handleX, handleY, handleZ, leverTurn, pushed, angle, pressed } = DOOR_ACTION;
      const tall = RIG.scale * hero.height;
      const wide = tall * hero.width;
      // He stands where his hand meets the lever.
      const stand = new THREE.Vector3(
        -handleX * DOOR_SCALE - (x - handleX) * wide,
        0,
        -handleZ * DOOR_SCALE - (z - handleZ) * tall,
      ).applyAxisAngle(UP, door.turn).add(door.hinge);
      hero.setAction('open_door', time, { turn: door.turn, x: stand.x });
      hero.object.position.y += stand.y;
      hero.object.position.z = stand.z;

      // The lever moves as far as his arm does, whatever his size.
      const push = Math.asin(Math.min(1, (Math.sin(pushed(time)) * tall) / DOOR_SCALE));
      door.swinging.rotation.y = push + angle(time) - pushed(time);
      door.handle.position.y = handleY * tall;
      door.handle.rotation.z = leverTurn * pressed(time);
      return { position: stand, orbit: door.orbit };
    },

    closeDoor() {
      if (!door) return;
      door.swinging.rotation.y = 0;
      door.handle.position.y = DOOR_ACTION.handleY * DOOR_SCALE;
      door.handle.rotation.z = 0;
    },
  };
  return build();
}

/** Props that come in a color of their own, like wood. Accents go to all the others. */
const OWN_COLOR = new Set([
  'trash_can', 'window', 'bookshelf', 'bench', 'chair', 'coffee_table', 'tv_stand', 'fridge', 'dining_table',
  'nightstand', 'dresser', 'wardrobe', 'teacher_desk', 'student_desk', 'fruit_stand', 'office_desk', 'filing_cabinet',
  'medical_cabinet', 'garage_door', 'workbench', 'tool_chest', 'shop_lamp', 'tree', 'bush', 'picket_fence', 'fire_hydrant',
]);
