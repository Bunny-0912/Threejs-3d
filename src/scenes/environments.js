import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { actionPose, DOOR_ACTION, RIG } from '../engine/characterSystem/heroCharacter.js';
import { paintRamp, toonMaterial } from '../engine/characterSystem/toon.js';
import { PAINT_TILE, paintGround, paintMaterial } from './paint.js';

/*
 * Sets for the stories: 18 American locations, standing on y = 0. Everything in a set
 * follows from its location and the episode's seed, so the parts of a video rendered on
 * different days match exactly. The seed only arranges small things: colors are fixed.
 *
 * Rooms are 15 wide, 13 deep and 8 high, and open towards the camera (+z) like a stage. The
 * characters stand at `characterAnchor`. The floor around it, and the way from there to the
 * back (up to z = -3), stay free for them.
 */

export const TIMES_OF_DAY = { day: 'Day', sunset: 'Sunset', night: 'Night' };
export const DEFAULT_SEED = 'EP-1001';
export const OPEN_FIELD = 'open_field';
/** Where vehicles drive, whatever location is chosen. */
export const VEHICLE_LOCATION = 'city_street';

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const { clamp, lerp } = THREE.MathUtils;

/** Sizes for a character about 3 high. */
const SEAT = 1.1;
const SEAT_DEPTH = 1.85;
const TABLE = 1.75;
const TABLE_DEPTH = 2.2;
const TALL = 5.2; // Shelves, lockers and fridges.
const DOOR = { width: 2.3, height: 4.8, open: THREE.MathUtils.degToRad(85), handle: 2.05, grip: 0.24 };
const ROOM = { left: -7.5, right: 7.5, back: -7, front: 6, height: 8, thick: 0.35, overlap: 0.1, door: -5.3 };

/** Fewer sides for what is small, to keep phones fast. */
const roundness = (size) => (size < 0.12 ? 8 : size < 0.3 ? 12 : 16);
const mix = (from, to, amount) => `#${new THREE.Color(from).lerp(new THREE.Color(to), amount).getHexString()}`;
const darker = (color, amount = 0.2) => mix(color, '#3A2E5C', amount);
const lighter = (color, amount = 0.4) => mix(color, '#FFFFFF', amount);
const easeInOut = (t) => t * t * (3 - 2 * t);
const progress = (time, from, to) => easeInOut(clamp((time - from) / (to - from), 0, 1));

/* ---------------------------------- Seeds --------------------------------- */

/**
 * Dice that always fall the same way for the same text. Those of a seed only decide shapes
 * and places. Colors come from `dice.colors`, which every seed shares: see `part`.
 */
function createDice(text, part = null) {
  let state = 2166136261;
  for (let i = 0; i < text.length; i += 1) state = Math.imul(state ^ text.charCodeAt(i), 16777619);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next();
  return {
    ...(part && { colors: createDice(part) }),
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
 * `shade` is what surfaces get out of the light and `sun` the main light. `lamp` is the
 * strength of up to two warm lamps, which make pools of light around them. Together they
 * stay near 1, which shows colors unchanged and keeps white heads white.
 */
const LIGHTING = {
  field: {
    day: { shade: [0.58, 0.57, 0.68], sun: [0.42, 0.43, 0.32] },
    sunset: { shade: [0.6, 0.5, 0.58], sun: [0.4, 0.33, 0.2] },
    night: { shade: [0.4, 0.44, 0.68], sun: [0.25, 0.27, 0.27] },
  },
  sunny: {
    day: { shade: [0.6, 0.61, 0.7], sun: [0.4, 0.38, 0.29], lamp: 0 },
    sunset: { shade: [0.6, 0.5, 0.57], sun: [0.38, 0.31, 0.2], lamp: 0.08 },
    night: { shade: [0.38, 0.42, 0.64], sun: [0.22, 0.24, 0.26], lamp: 0.28 },
  },
  cozy: {
    day: { shade: [0.74, 0.72, 0.72], sun: [0.26, 0.27, 0.25], lamp: 0 },
    sunset: { shade: [0.68, 0.59, 0.57], sun: [0.25, 0.22, 0.17], lamp: 0.12 },
    night: { shade: [0.56, 0.52, 0.57], sun: [0.24, 0.23, 0.2], lamp: 0.24 },
  },
  crisp: {
    day: { shade: [0.72, 0.74, 0.78], sun: [0.27, 0.26, 0.22], lamp: 0 },
    sunset: { shade: [0.71, 0.66, 0.67], sun: [0.26, 0.23, 0.19], lamp: 0.06 },
    night: { shade: [0.62, 0.65, 0.74], sun: [0.25, 0.24, 0.21], lamp: 0.13 },
  },
  workshop: {
    day: { shade: [0.57, 0.55, 0.6], sun: [0.22, 0.21, 0.2], lamp: 0.22 },
    sunset: { shade: [0.54, 0.47, 0.51], sun: [0.22, 0.19, 0.16], lamp: 0.26 },
    night: { shade: [0.43, 0.43, 0.54], sun: [0.2, 0.2, 0.2], lamp: 0.36 },
  },
  cinema: {
    day: { shade: [0.6, 0.57, 0.68], sun: [0.24, 0.24, 0.25], lamp: 0.14 },
    sunset: { shade: [0.58, 0.53, 0.64], sun: [0.24, 0.22, 0.22], lamp: 0.16 },
    night: { shade: [0.5, 0.5, 0.64], sun: [0.24, 0.24, 0.26], lamp: 0.18 },
  },
};
const LAMP_COLOR = [1, 0.84, 0.5];

const SKIES = {
  day: { top: '#6FC3F2', low: '#D6F0FB', cloud: '#FFFFFF', hill: '#A9D9B0', city: '#BCD5EC', tree: '#7CC58A', roof: '#E39A84', wall: '#F3DDB8' },
  sunset: { top: '#8E7CC9', low: '#FFC59A', cloud: '#FFE0D2', hill: '#C6A3A8', city: '#D3A5B5', tree: '#9A9A7C', roof: '#B5708A', wall: '#F2BE9C' },
  night: { top: '#16204F', low: '#3A4A8C', cloud: '#55649F', hill: '#2F3F76', city: '#303C7A', tree: '#2E4A6E', roof: '#3C3A70', wall: '#4A5292' },
};
const FIELD = {
  day: { sky: '#b9dcf2', ground: '#a9dba0' },
  sunset: { sky: '#FFC9A3', ground: '#B9CF8E' },
  night: { sky: '#2C3A78', ground: '#7FB49A' },
};
/** High up, so that shadows are short and stay on the floor. */
const SUN = { indoor: [-5, 20, 8], outdoor: [-7, 19, 10] };
const WIDE_SHADOW = [-11, 11, 11, -9, 1, 48];
const HORIZON = 120;

/* ------------------------------ Building blocks --------------------------- */

/** Pixel letters, five rows each. Drawn, so they never depend on a font. */
const LETTERS = Object.fromEntries(Object.entries({
  A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227',
  J: '11152', K: '55655', L: '44447', O: '25552', P: '65644', R: '65655', S: '34216', T: '72222', U: '55557',
  V: '55552', X: '55255', Y: '55222', Z: '71247', 0: '25552', 1: '26227', 2: '61247', 3: '61216', 4: '55711',
  '+': '02720', '=': '07070', ' ': '00000',
}).map(([letter, rows]) => [letter, [...rows].map((digit) => Number(digit).toString(2).padStart(3, '0'))]));
// These need more room to read well.
Object.assign(LETTERS, {
  M: ['10001', '11011', '10101', '10001', '10001'],
  N: ['1001', '1101', '1011', '1001', '1001'],
  W: ['10001', '10001', '10101', '11011', '10001'],
});
const glyph = (letter) => LETTERS[letter] ?? LETTERS[' '];
/** The width of a text in pixels. */
const textWidth = (words) => [...words].reduce((sum, letter) => sum + glyph(letter)[0].length + 1, -1);

/** Same numbers for the same place, so what is painted there never moves. */
const scatter = (...at) => {
  const value = Math.sin(at.reduce((sum, part, i) => sum + part * [12.9898, 78.233, 37.719, 9.151][i], 0.5)) * 43758.5453;
  return value - Math.floor(value);
};
const HSL = {};
const isLeaf = (color) => {
  const { h, s } = new THREE.Color(color).getHSL(HSL);
  return h > 0.3 && h < 0.43 && s > 0.27;
};
const isWood = (color) => {
  const { h, s, l } = new THREE.Color(color).getHSL(HSL);
  return h > 0.035 && h < 0.115 && s > 0.2 && s < 0.68 && l > 0.3 && l < 0.76;
};
/** How much of the brush, the wood grain and the leaves a surface takes. */
const PAINTS = { brush: [0.2, 0, 0], wood: [0.12, 0.72, 0], leaf: [0.15, 0, 0.8], faint: [0.1, 0, 0], none: [0, 0, 0] };

/**
 * Collects the parts of a set and bakes them into a few meshes: a whole location then
 * takes no more draw calls than one character. Boxes and cylinders are placed by the
 * middle of their bottom, balls by their middle.
 *
 * Layers: 'solid' casts shadows, 'floor' receives them, 'wall' does neither, 'glow' shines
 * by itself and 'haze' is see-through. Nothing has an
 * outline: only characters do. Shapes read by their painted light and shade instead.
 */
class Kit {
  constructor() {
    this.matrix = new THREE.Matrix4();
    this.parts = { solid: [], floor: [], wall: [], glow: [], haze: [] };
  }

  within(matrix, build) {
    const outer = this.matrix;
    this.matrix = outer.clone().multiply(matrix);
    build();
    this.matrix = outer;
  }

  /** Runs `build` with everything it adds moved to x, y, z and turned around there. */
  at(x, y, z, turn, build) {
    this.within(new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z), build);
  }

  push(layer, source, matrix, color, paint) {
    const geometry = source.index ? source.toNonIndexed() : source;
    geometry.userData.round = source.type === 'SphereGeometry' || source.type === 'CylinderGeometry';
    geometry.userData.ball = source.type === 'SphereGeometry';
    this.paint(geometry, layer, matrix, color, paint);
    if (color) {
      const { r, g, b } = new THREE.Color(color);
      const { count } = geometry.attributes.position;
      const colors = new Float32Array(count * 3);
      if (matrix) geometry.applyMatrix4(matrix);
      const { position } = geometry.attributes;
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      const tall = max.y - min.y;
      // Painted by hand, so to speak: warm and light at the top, cooler and darker below.
      // Small things only get a little of it, or they would look dirty.
      const depth = layer === 'solid' || layer === 'wall' ? clamp(tall / 1.6, 0, 1) * 0.27 : 0;
      for (let i = 0; i < count; i += 1) {
        const low = depth * (1 - (position.getY(i) - min.y) / (tall || 1)) ** 1.4;
        colors.set([r * (1 - low * 1.15), g * (1 - low * 1.1), b * (1 - low * 0.55)], i * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    } else if (matrix) geometry.applyMatrix4(matrix);
    geometry.applyMatrix4(this.matrix);
    this.parts[layer].push(geometry);
  }

  /**
   * Lays the paint on a shape: `uv` in the picture of the strokes, and how much of which. Flat
   * sides get it straight on with the grain along the longest side, round ones all around.
   */
  paint(geometry, layer, matrix, color, paint) {
    const { position, normal, uv } = geometry.attributes;
    geometry.computeBoundingBox();
    const size = geometry.boundingBox.getSize(new THREE.Vector3()).toArray();
    const biggest = Math.max(...size);
    const { ball } = geometry.userData;
    let kind = paint ?? 'none';
    if (!paint && color && layer !== 'haze') {
      if (ball && isLeaf(color)) kind = 'leaf';
      else if (layer === 'glow' || biggest < 0.45 || size.filter((side) => side < 0.3).length > 1) kind = 'faint';
      else kind = isWood(color) ? 'wood' : 'brush';
    }
    const { elements } = matrix ? this.matrix.clone().multiply(matrix) : this.matrix;
    const shift = [scatter(elements[12], elements[13], elements[14]), scatter(elements[14], elements[12], elements[13])];
    const round = geometry.userData.round && kind !== 'leaf';
    const at = new Float32Array(position.count * 2);
    const amounts = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i += 1) {
      amounts.set(PAINTS[kind], i * 3);
      if (round) {
        at.set([uv.getY(i) * size[1] / PAINT_TILE + shift[0], uv.getX(i) * Math.max(size[0], size[2]) * 3 / PAINT_TILE + shift[1]], i * 2);
        continue;
      }
      // All three corners of a triangle look the same way.
      const first = i - (i % 3);
      const facing = [0, 1, 2].map((axis) => Math.abs(normal.getComponent(first, axis) + normal.getComponent(first + 1, axis) + normal.getComponent(first + 2, axis)));
      const skip = facing.indexOf(Math.max(...facing));
      const axes = [0, 1, 2].filter((axis) => axis !== skip).sort((a, b) => size[b] - size[a]);
      at.set(axes.map((axis, j) => position.getComponent(i, axis) / PAINT_TILE + shift[j]), i * 2);
    }
    geometry.setAttribute('uv', new THREE.BufferAttribute(at, 2));
    geometry.setAttribute('paint', new THREE.BufferAttribute(amounts, 3));
  }

  /** `r` rounds the edges and `tilt` turns it around its middle. */
  box([w, h, d], [x, y, z], color, { r = 0.04, tilt, layer = 'solid' } = {}) {
    const matrix = new THREE.Matrix4();
    if (tilt) matrix.makeRotationFromEuler(new THREE.Euler(...tilt));
    matrix.setPosition(x, y + h / 2, z);
    const radius = Math.min(r, Math.min(w, h, d) * 0.45);
    const shape = radius > 0.012 ? new RoundedBoxGeometry(w, h, d, radius > 0.08 ? 3 : 1, radius) : new THREE.BoxGeometry(w, h, d);
    this.push(layer, shape, matrix, color);
  }

  cyl([top, bottom, h], [x, y, z], color, { tilt, layer = 'solid', sides = 18 } = {}) {
    const matrix = new THREE.Matrix4();
    if (tilt) matrix.makeRotationFromEuler(new THREE.Euler(...tilt));
    matrix.setPosition(x, y + h / 2, z);
    this.push(layer, new THREE.CylinderGeometry(top, bottom, h, sides), matrix, color);
  }

  ball([rx, ry, rz], [x, y, z], color, { layer = 'solid', sides = roundness(Math.max(rx, ry, rz)), crown = true } = {}) {
    const matrix = new THREE.Matrix4().setPosition(x, y, z);
    this.push(layer, new THREE.SphereGeometry(1, sides, Math.ceil(sides * 0.6)).scale(rx, ry, rz), matrix, color);
    if (crown && Math.min(rx, ry, rz) > 0.28 && isLeaf(color)) this.foliage([rx, ry, rz], [x, y, z], color, layer);
  }

  /** Clumps of leaves all over a crown, lit from above, so its edge is ragged like a painted one. */
  foliage([rx, ry, rz], [x, y, z], color, layer) {
    const count = layer === 'glow' ? 22 : 64;
    for (let i = 0; i < count; i += 1) {
      const up = 1 - (2 * (i + 0.5)) / count;
      const angle = i * 2.39996 + scatter(x, y, z) * TAU;
      const ring = Math.sqrt(1 - up * up);
      const s = lerp(0.17, 0.3, scatter(i, x, z));
      const tone = scatter(z, i, y) * 0.16;
      const paint = up > -0.1 ? lighter(color, clamp(up, 0, 1) * 0.16 + tone * 0.7) : darker(color, 0.1 - up * 0.16 + tone);
      const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(up * 0.9, angle, scatter(i, y) * 3));
      tilt.setPosition(x + Math.cos(angle) * ring * rx * 0.88, y + up * ry * 0.88, z + Math.sin(angle) * ring * rz * 0.88);
      const clump = new THREE.SphereGeometry(1, 8, 6).scale(rx * s, ry * s * 0.7, rz * s).applyMatrix4(tilt);
      // Lit as one crown rather than as many little balls.
      const { position, normal } = clump.attributes;
      const out = new THREE.Vector3();
      for (let j = 0; j < position.count; j += 1) {
        out.set((position.getX(j) - x) / rx, (position.getY(j) - y) / ry, (position.getZ(j) - z) / rz).normalize();
        out.lerp(new THREE.Vector3().fromBufferAttribute(normal, j), 0.3).normalize();
        normal.setXYZ(j, out.x, out.y, out.z);
      }
      this.push(layer, clump, null, paint, 'leaf');
    }
  }

  /** Bricks, with bare plaster here and there, on a wall that faces +z, `w` wide around x. */
  bricks(w, [low, high], [x, z], color) {
    for (let y = low, row = 0; y < high - 0.3; y += 0.32, row += 1) {
      for (let at = -w / 2 + 0.5 + (row % 2) * 0.4; at < w / 2 - 0.5; at += 0.8) {
        // In patches, rather than evenly.
        if (scatter(Math.floor((at + x) / 2.4), Math.floor(y / 1.3), z) > 0.8 || scatter(at, y, x) > 0.94) continue;
        this.box([0.72, 0.25, 0.02], [x + at, y, z], mix(darker(color, 0.14), lighter(color, 0.12), scatter(y, at)), { r: 0, layer: 'wall' });
      }
    }
  }

  /** Blades of grass around x, z. */
  tuft(x, z, color, size = 1) {
    for (let i = 0; i < 5; i += 1) {
      const lean = (i - 2) * 0.2;
      const h = (0.5 - Math.abs(i - 2) * 0.07) * size;
      this.cyl([0, 0.055 * size, h], [x + lean * 0.4 * size, 0, z + (i % 2) * 0.06], i % 2 ? darker(color, 0.16) : lighter(color, 0.06), { tilt: [0, 0, -lean * 1.4], layer: 'floor', sides: 4 });
    }
  }

  rod(from, to, radius, color, { layer = 'solid', sides = 10 } = {}) {
    const start = new THREE.Vector3(...from);
    const along = new THREE.Vector3(...to).sub(start);
    const length = along.length();
    const matrix = new THREE.Matrix4().compose(
      start.addScaledVector(along, 0.5),
      new THREE.Quaternion().setFromUnitVectors(UP, along.normalize()),
      new THREE.Vector3(1, 1, 1),
    );
    this.push(layer, new THREE.CylinderGeometry(radius, radius, length, sides), matrix, color);
  }

  /** A flat disc that faces +z, like a wheel or a dial. */
  dial(radius, thick, [x, y, z], color, options = {}) {
    this.cyl([radius, radius, thick], [x, y - thick / 2, z], color, { tilt: [Math.PI / 2, 0, 0], sides: 24, ...options });
  }

  /** A patch on the floor. Higher levels, up to 5, cover lower ones, and contact shadows cover all. */
  flat([w, d], [x, z], color, level = 2, paint = 'brush') {
    const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, 0.0008 * level, z);
    this.push('floor', new THREE.PlaneGeometry(w, d), matrix, color, paint);
  }

  disc(radius, [x, z], color, level = 2, stretch = 1) {
    const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, 0.0008 * level, z);
    this.push('floor', new THREE.CircleGeometry(radius, 48).scale(1, stretch, 1), matrix, color);
  }

  /** A strip between two edges, counterclockwise, fading from one color to another. */
  fade([a, b, c, d], from, to, layer = 'wall') {
    const start = new THREE.Color(from).toArray();
    const end = new THREE.Color(to).toArray();
    const geometry = new THREE.BufferGeometry();
    const attribute = (values) => new THREE.BufferAttribute(new Float32Array(values.flat()), 3);
    geometry.setAttribute('position', attribute([a, b, c, a, c, d]));
    geometry.computeVertexNormals();
    geometry.setAttribute('color', attribute([start, start, end, start, end, end]));
    this.push(layer, geometry);
  }

  haze(geometry, matrix, color, alphaAt) {
    const { r, g, b } = new THREE.Color(color);
    const { count } = geometry.attributes.position;
    const colors = new Float32Array(count * 4);
    for (let i = 0; i < count; i += 1) colors.set([r, g, b, alphaAt(i)], i * 4);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    this.push('haze', geometry, matrix);
  }

  /** The soft dark shadow right under a piece of furniture. */
  shadow(w, d, z = 0, x = 0) {
    const geometry = new THREE.PlaneGeometry(1, 1, 3, 3);
    const { position } = geometry.attributes;
    const edge = 0.16;
    const spread = (size) => [-size / 2 - edge, -size / 2 + edge, size / 2 - edge, size / 2 + edge];
    for (let i = 0; i < 16; i += 1) position.setXYZ(i, x + spread(w)[i % 4], 0.005, z + spread(d)[Math.floor(i / 4)]);
    const inside = (i) => i === 1 || i === 2;
    this.haze(geometry, null, '#2B1B48', (i) => (inside(i % 4) && inside(Math.floor(i / 4)) ? 0.34 : 0));
  }

  /**
   * A patch with soft edges between four corners, counterclockwise. `alpha` may be two
   * numbers, for the edge from the first corner to the second and the one across.
   */
  glimmer([a, b, c, d], color, alpha, soft = 0.18) {
    const [near, far] = [alpha].flat().length > 1 ? alpha : [alpha, alpha];
    const corners = [a, b, c, d].map((corner) => new THREE.Vector3(...corner));
    const steps = [0, soft, 1 - soft, 1];
    const geometry = new THREE.PlaneGeometry(1, 1, 3, 3);
    const { position } = geometry.attributes;
    const [low, high] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < 16; i += 1) {
      const [u, v] = [steps[i % 4], steps[Math.floor(i / 4)]];
      low.lerpVectors(corners[0], corners[1], u);
      high.lerpVectors(corners[3], corners[2], u);
      position.setXYZ(i, ...low.lerp(high, v).toArray());
    }
    const inside = (i) => i % 4 === 1 || i % 4 === 2;
    this.haze(geometry, null, color, (i) => {
      const row = Math.floor(i / 4);
      const level = lerp(near, far, steps[row]);
      // Light that fades out along its way starts at full strength.
      return inside(i) && (row === 1 || row === 2 || (row === 0 && near > far)) ? level : 0;
    });
  }

  /** See-through glass. */
  pane(size, [x, y, z], color, alpha, tilt = 0) {
    const matrix = new THREE.Matrix4().makeRotationZ(tilt).setPosition(x, y + size[1] / 2, z);
    this.haze(new THREE.BoxGeometry(...size), matrix, color, () => alpha);
  }

  /** A soft pool of light on the ground. */
  pool(radius, [x, z], color, alpha = 0.4, y = 0.03) {
    const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(x, y, z);
    this.haze(new THREE.CircleGeometry(radius, 32), matrix, color, (i) => (i === 0 ? alpha : 0));
  }

  /** The glow around a lamp, facing the camera. */
  halo(radius, [x, y, z], color, alpha = 0.55) {
    this.haze(new THREE.CircleGeometry(radius, 32), new THREE.Matrix4().setPosition(x, y, z), color, (i) => (i === 0 ? alpha : 0));
  }

  /** Block letters facing +z, centered on x, with their bottom at y. `size` is one pixel. */
  text(words, [x, y, z], size, color, options = {}) {
    let left = x - (textWidth(words) * size) / 2;
    for (const letter of words) {
      const rows = glyph(letter);
      rows.forEach((bits, row) => {
        for (const { 0: run, index } of bits.matchAll(/1+/g)) {
          this.box(
            [run.length * size, size, 0.02],
            [left + (index + run.length / 2) * size, y + (4 - row) * size, z],
            color, { r: 0, layer: 'wall', ...options },
          );
        }
      });
      left += (rows[0].length + 1) * size;
    }
  }

  /**
   * A wall along x from the origin with its front at z = 0. It is one piece, with holes for
   * a `door`, [from, to, top], and `windows`, [from, to, bottom, top].
   */
  wall(length, height, color, { door, windows = [], thick = ROOM.thick } = {}) {
    const shape = new THREE.Shape();
    const points = [[0, 0]];
    if (door) points.push([door[0], 0], [door[0], door[2]], [door[1], door[2]], [door[1], 0]);
    points.push([length, 0], [length, height], [0, height]);
    shape.setFromPoints(points.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const [from, to, bottom, top] of windows) {
      const hole = [[from, bottom], [from, top], [to, top], [to, bottom]];
      shape.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
    }
    this.push('wall', new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick), null, color, 'brush');
  }

  bake(materials) {
    const group = new THREE.Group();
    for (const [layer, parts] of Object.entries(this.parts)) {
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(parts), materials[layer]);
      mesh.castShadow = layer === 'solid';
      mesh.receiveShadow = layer === 'floor' || layer === 'wall';
      group.add(mesh);
      for (const part of parts) part.dispose();
    }
    return group;
  }
}

/** One of each for all sets, so switching locations compiles nothing again. */
function createMaterials(room, options = {}) {
  const basic = (settings) => new THREE.MeshBasicMaterial({ toneMapped: false, ...options, ...settings });
  const toon = paintMaterial(toonMaterial('#FFFFFF', { vertexColors: true, gradientMap: paintRamp, ...options }), { room });
  return {
    solid: toon,
    floor: toon,
    wall: toon,
    glow: paintMaterial(basic({ vertexColors: true }), { room, corners: false }),
    haze: basic({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  };
}

/* --------------------------------- Palettes ------------------------------- */

/*
 * The colors of each location. They are the same in every shot, part and episode: a seed
 * never changes them, only a story's own `wallColor` does. Walls are soft pastels, but never
 * near white, as the characters' white heads have to stand out. `accents` are a to e, for
 * doors, furniture and decoration.
 */
const PASTEL = {
  coral: '#EE9A8B', sky: '#8DBCE0', butter: '#F3D489', mint: '#9BD0B0', lilac: '#BBA8DC', peach: '#F2B98C', teal: '#88C7C1', rose: '#EBAABF',
};
const { coral, sky: blue, butter, mint, lilac, peach, teal, rose } = PASTEL;
const OAK = '#D3A577';
const BIRCH = '#DFBB90';
const PALETTES = {
  living_room: { wall: '#F0CFAB', floor: '#D9AE80', wood: OAK, accents: [teal, coral, butter, blue, rose] },
  kitchen: { wall: '#F3DC9F', floor: '#DCD0BC', wood: BIRCH, accents: [mint, peach, coral, blue, teal] },
  bedroom: { wall: '#CDBFE6', floor: '#D7B189', wood: BIRCH, accents: [blue, rose, butter, lilac, mint] },
  porch_yard: { wall: '#F2C2AE', floor: '#D9AE80', wood: OAK, accents: [teal, '#D98F80', butter, blue, rose] },
  garage: { wall: '#B5C4D2', floor: '#C5C6CE', wood: OAK, accents: [coral, blue, butter, mint, peach] },
  classroom: { wall: '#B2D9C0', floor: '#DDC7A4', wood: BIRCH, accents: [coral, blue, butter, peach, lilac] },
  school_hallway: { wall: '#F0DDB0', floor: '#CDD6DC', wood: OAK, accents: [blue, coral, teal, mint, butter] },
  school_cafeteria: { wall: '#F4CFAE', floor: '#D8D4C8', wood: BIRCH, accents: [mint, blue, butter, coral, lilac] },
  playground: { wall: '#F2BFA9', floor: '#E0A688', wood: OAK, accents: [coral, blue, butter, mint, lilac] },
  school_restroom: { wall: '#AFD8E0', floor: '#D3DADF', wood: BIRCH, accents: [teal, blue, mint, butter, coral] },
  supermarket: { wall: '#CBE3BC', floor: '#DAD9D2', wood: OAK, accents: [mint, blue, butter, coral, peach] },
  office: { wall: '#BCD3E8', floor: '#CFD4DC', wood: BIRCH, accents: [blue, teal, peach, mint, butter] },
  restaurant_cafe: { wall: '#F1C6B0', floor: '#D0A37A', wood: OAK, accents: [teal, coral, butter, mint, peach] },
  hospital_room: { wall: '#BFE0DC', floor: '#D5DDE0', wood: BIRCH, accents: [blue, teal, mint, rose, butter] },
  gym_fitness: { wall: '#C4CDE8', floor: '#D8B68F', wood: OAK, accents: [coral, blue, butter, teal, lilac] },
  cinema_hall: { wall: '#8F80B5', floor: '#76688F', wood: OAK, accents: [coral, lilac, butter, blue, rose] },
  city_street: { wall: '#F2C9A8', floor: '#D2CDC6', wood: OAK, accents: [coral, blue, mint, butter, lilac] },
  railway_crossing: { wall: '#F2C9A8', floor: '#D8CDB4', wood: OAK, accents: [coral, blue, butter, mint, peach] },
};
const SHOP_WALLS = ['#F2C2AE', '#AFD3E8', '#F4DDA4', '#BCDDB8', '#CFC0E8', '#F2C3D0', '#AEDAD3'];
const ACCENTS = Object.values(PASTEL);
const METAL = '#B9C2D0';
const STEEL = '#8C97AB';
const DARK = '#4A3F63';
const PAPER = '#F4F1E8';
const LEAF = '#5DB56B';
const GOLD = '#FFD766';
const RED = '#E8453C';
const GLASS = '#CDEBFA';
const LAMPLIGHT = '#FFE9A8';
const SCREEN = '#8FD3F7';

/** Keeps a chosen wall color dark enough for white heads. */
function wallTint(color) {
  const { r, g, b } = new THREE.Color(color);
  return Math.min(r, g, b) > 0.72 ? mix(color, '#9DC9E0', 0.5) : color;
}

/** The fixed colors of a location, with a story's own wall color if it has one. */
function paletteOf(location, wallColor) {
  const { wall, accents, ...more } = PALETTES[location];
  const [a, b, c, d, e] = accents;
  return { ...more, a, b, c, d, e, accents, wall: wallColor ? wallTint(wallColor) : wall, trim: '#FBF6EC' };
}

/* ----------------------------------- Props -------------------------------- */

/*
 * Every prop faces +z and stands on y = 0. Those marked (wall) have their back at the
 * origin, and the others their middle. `k` is the kit, `p` the palette, `dice` the prop's
 * own, and `color` its main color.
 */

const legs = (k, w, d, h, color, radius = 0.07) => {
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) k.rod([x, 0, z], [x, h, z], radius, color);
};
const mug = (k, [x, y, z], color) => {
  k.cyl([0.12, 0.1, 0.24], [x, y, z], color, { sides: 12 });
  k.rod([x + 0.11, y + 0.06, z], [x + 0.11, y + 0.19, z], 0.025, color);
};
const books = (k, [x, y, z], colors) => colors.forEach((color, i) => {
  k.box([0.62 - i * 0.06, 0.1, 0.44], [x + (i % 2) * 0.03, y + i * 0.11, z], color, { r: 0.01 });
});
const monitor = (k, [x, y, z], accent, turn = 0) => k.at(x, y, z, turn, () => {
  k.box([0.6, 0.05, 0.4], [0, 0, 0], DARK);
  k.rod([0, 0, -0.03], [0, 0.35, -0.03], 0.05, DARK);
  k.box([1.45, 0.9, 0.09], [0, 0.28, 0.02], DARK);
  k.box([1.33, 0.78, 0.02], [0, 0.34, 0.075], SCREEN, { r: 0, layer: 'glow' });
  for (const [dy, w, c] of [[0.86, 0.7, '#FFFFFF'], [0.7, 0.95, accent], [0.54, 0.5, '#FFFFFF']]) k.box([w, 0.06, 0.01], [-0.1, dy, 0.09], c, { r: 0, layer: 'glow' });
});
/** Slanted white lines that make a surface look like glass. */
const shine = (k, w, h, [x, y, z], alpha = 0.55) => {
  const size = Math.min(w, h);
  for (const [at, thick] of [[-0.16, 0.09], [0.04, 0.04]]) k.pane([size * thick, size * 0.6, 0.006], [x + at * w, y + h * 0.5 - size * 0.3, z], '#FFFFFF', alpha, -0.5);
};
/** A board with room around its text, so nothing is ever cut off. */
const signSize = (words, size) => [(textWidth(words) + 8) * size, 11 * size];

const PROPS = {
  /* Anywhere */
  rug({ k, color, p, w = 6, d = 3.6, round = false }) {
    const light = lighter(color, 0.45);
    if (round) {
      [[0, darker(color, 0.18)], [0.08, color], [0.35, light], [0.8, color], [0.95, light]].forEach(([less, paint], i) => {
        k.disc(w / 2 - less, [0, 0], paint, 2 + i, d / w);
      });
      return;
    }
    k.flat([w, d], [0, 0], darker(color, 0.18), 2);
    k.flat([w - 0.14, d - 0.14], [0, 0], color, 3);
    k.flat([w - 0.6, d - 0.6], [0, 0], light, 4);
    for (const x of [-0.3, 0, 0.3]) k.at(x * w, 0, 0, Math.PI / 4, () => k.flat([0.75, 0.75], [0, 0], x ? color : p.c, 5));
  },
  plant({ k, dice, color }) {
    k.shadow(0.9, 0.9);
    k.cyl([0.46, 0.34, 0.8], [0, 0, 0], color);
    k.cyl([0.5, 0.5, 0.14], [0, 0.72, 0], color);
    k.cyl([0.42, 0.42, 0.04], [0, 0.85, 0], '#7A5236');
    if (dice.chance(0.5)) {
      k.rod([0, 0.85, 0], [0, 2, 0], 0.07, '#9C7250');
      for (const [x, y, r] of [[0, 2.9, 0.62], [-0.38, 2.3, 0.42], [0.4, 2.4, 0.44]]) k.ball([r, r, r * 0.9], [x, y, 0.05], LEAF);
    } else {
      for (let i = 0; i < 7; i += 1) {
        const angle = (i / 7) * TAU;
        k.ball([0.19, 0.75, 0.19], [Math.cos(angle) * 0.27, 1.5 + (i % 2) * 0.3, Math.sin(angle) * 0.27], i % 2 ? LEAF : darker(LEAF, 0.12));
      }
    }
  },
  trash_can({ k, color = '#8A93A8' }) {
    k.shadow(0.8, 0.8);
    k.cyl([0.42, 0.34, 1.35], [0, 0, 0], color);
    k.cyl([0.46, 0.46, 0.14], [0, 1.35, 0], darker(color));
  },
  cardboard_boxes({ k, dice }) {
    k.shadow(1.6, 1.3);
    k.box([1.6, 1.15, 1.3], [0, 0, 0], '#D9A066');
    k.box([0.2, 1.16, 1.31], [0, 0, 0], '#F0D49C');
    k.at(dice.range(-0.15, 0.15), 1.16, 0, dice.range(-0.3, 0.3), () => {
      k.box([1.15, 0.85, 1], [0, 0, 0], '#CF935A');
      k.box([0.17, 0.86, 1.01], [0, 0, 0], '#F0D49C');
    });
  },
  /** (wall) The frame, glass, sill and curtains of a window `w` × `h`. */
  window({ k, p, time, w = 2.2, h = 2.4, curtains, outside = false, flowers = false }) {
    const t = 0.16;
    for (const side of [-1, 1]) k.box([t, h + 2 * t, 0.16], [side * (w + t) / 2, -t, 0.02], p.trim);
    for (const y of [-t, h]) k.box([w, t, 0.16], [0, y, 0.02], p.trim);
    if (outside) k.box([w, h, 0.04], [0, 0, 0.015], time === 'night' ? GOLD : time === 'sunset' ? '#FFC98A' : '#8FC6DE', { r: 0, layer: 'glow' });
    const glass = outside ? 0.05 : -0.14;
    k.pane([w, h, 0.02], [0, 0, glass], GLASS, 0.32);
    shine(k, w / 2, h / 2, [-w / 4, h / 2, glass + 0.02]);
    shine(k, w / 2, h / 2, [w / 4, 0, glass + 0.02]);
    k.box([0.08, h, 0.06], [0, 0, glass + 0.03], p.trim, { r: 0 });
    k.box([w, 0.08, 0.06], [0, h / 2, glass + 0.03], p.trim, { r: 0 });
    // Behind curtains, the sill is too shallow to poke through them.
    k.box([w + 0.7, 0.13, curtains ? 0.14 : 0.46], [0, -t - 0.13, curtains ? 0.07 : 0.18], p.trim);
    if (flowers) {
      k.box([w + 0.2, 0.42, 0.5], [0, -t - 0.55, 0.3], p.wood);
      // Two rows of leaves, a few that hang over the front, and flowers on stems.
      const top = -t - 0.13;
      const colors = ['#FF8FB1', GOLD, RED, '#FFFFFF', '#B78CF2'];
      for (let x = -w / 2, i = 0; x <= w / 2 + 0.01; x += w / 7, i += 1) {
        k.ball([0.17, 0.17, 0.14], [x, top + 0.05, 0.22], darker(LEAF, 0.15));
        k.ball([0.16, 0.14, 0.14], [x, top + 0.02, 0.44], LEAF);
        if (i % 3 === 1) k.ball([0.1, 0.17, 0.05], [x, top - 0.14, 0.57], LEAF);
        const [y, z] = i % 2 ? [top + 0.42, 0.24] : [top + 0.27, 0.46];
        k.rod([x, top, z], [x, y, z], 0.018, darker(LEAF, 0.15), { sides: 5 });
        for (let petal = 0; petal < 5; petal += 1) {
          const angle = (petal / 5) * TAU;
          k.ball([0.055, 0.055, 0.03], [x + Math.sin(angle) * 0.065, y + Math.cos(angle) * 0.065, z], colors[i % 5], { sides: 8 });
        }
        k.ball([0.04, 0.04, 0.03], [x, y, z + 0.03], i % 5 === 1 ? '#FF9F45' : GOLD, { sides: 8 });
      }
    }
    if (!curtains) return;
    const rod = h + 0.5;
    const reach = w / 2 + 0.62;
    k.rod([-reach, rod, 0.34], [reach, rod, 0.34], 0.05, DARK);
    for (const side of [-1, 1]) {
      k.ball([0.1, 0.1, 0.1], [side * reach, rod, 0.34], DARK);
      k.rod([side * (reach - 0.12), rod, 0], [side * (reach - 0.12), rod, 0.34], 0.035, DARK);
      for (let i = 0; i < 4; i += 1) k.cyl([0.125, 0.13, h + 0.95], [side * (w / 2 - 0.06 + i * 0.17), -0.5, 0.3 + (i % 2) * 0.08], i % 2 ? darker(curtains, 0.1) : curtains, { sides: 12 });
      k.box([0.8, 0.1, 0.34], [side * (w / 2 + 0.195), h * 0.3, 0.36], GOLD);
    }
  },
  /** (wall) */
  picture({ k, dice, color, w = 1.6, h = 1.3 }) {
    k.box([w + 0.2, h + 0.2, 0.08], [0, -0.1, 0.04], DARK);
    k.box([w, h, 0.03], [0, 0, 0.08], lighter(color, 0.6), { r: 0 });
    const kind = dice.pick(['hills', 'sun', 'shapes']);
    if (kind === 'hills') {
      k.ball([w * 0.24, h * 0.22, 0.01], [-w * 0.2, h * 0.25, 0.1], LEAF);
      k.ball([w * 0.2, h * 0.16, 0.01], [w * 0.2, h * 0.2, 0.1], darker(LEAF));
    } else if (kind === 'sun') k.ball([h * 0.24, h * 0.24, 0.01], [0, h / 2, 0.1], GOLD);
    else for (const x of [-0.25, 0, 0.25]) k.box([w * 0.16, h * (0.4 + x), 0.01], [x * w, h * 0.2, 0.1], color, { r: 0 });
  },
  /** (wall) A light switch, and an outlet below it. */
  switches({ k }) {
    k.box([0.24, 0.36, 0.05], [0, 2.1, 0.02], PAPER);
    k.box([0.08, 0.15, 0.05], [0, 2.22, 0.05], METAL);
    k.box([0.26, 0.36, 0.05], [0, 0.62, 0.02], PAPER);
    for (const y of [0.7, 0.85]) for (const x of [-0.045, 0.045]) k.box([0.025, 0.07, 0.01], [x, y, 0.05], DARK, { r: 0 });
  },
  /** (wall) */
  wall_ac({ k, p }) {
    k.box([2.3, 0.72, 0.5], [0, 0, 0.26], PAPER, { r: 0.1 });
    k.box([2, 0.1, 0.04], [0, 0.1, 0.5], STEEL);
    for (const y of [0.32, 0.42, 0.52]) k.box([1.5, 0.025, 0.01], [-0.15, y, 0.515], METAL, { r: 0 });
    k.ball([0.04, 0.04, 0.02], [0.92, 0.45, 0.52], p.d, { layer: 'glow' });
  },
  /** (wall) Shows ten past ten. */
  clock({ k }) {
    k.dial(0.56, 0.1, [0, 0.56, 0.06], DARK);
    k.dial(0.48, 0.03, [0, 0.56, 0.11], PAPER);
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * TAU;
      k.dial(i % 3 ? 0.018 : 0.035, 0.01, [Math.sin(angle) * 0.4, 0.56 + Math.cos(angle) * 0.4, 0.13], DARK);
    }
    k.rod([0, 0.56, 0.15], [-0.2, 0.7, 0.15], 0.03, DARK);
    k.rod([0, 0.56, 0.15], [0.28, 0.76, 0.15], 0.022, DARK);
    k.ball([0.05, 0.05, 0.03], [0, 0.56, 0.15], RED);
  },
  /** Hangs from the ceiling. Its origin is the bottom of the shade. */
  pendant_lamp({ k, color, time, y }) {
    k.rod([0, 0.5, 0], [0, ROOM.height - y, 0], 0.025, DARK, { layer: 'wall' });
    k.cyl([0.18, 0.62, 0.55], [0, 0, 0], color, { layer: 'wall' });
    k.ball([0.28, 0.18, 0.28], [0, 0.02, 0], LAMPLIGHT, { layer: 'glow' });
    if (time !== 'day') k.halo(1.5, [0, -0.1, 0.7], LAMPLIGHT, 0.35);
  },
  floor_lamp({ k, time, color }) {
    k.shadow(0.8, 0.8);
    k.cyl([0.4, 0.44, 0.1], [0, 0, 0], DARK);
    k.rod([0, 0.1, 0], [0, 3.9, 0], 0.045, DARK);
    k.cyl([0.28, 0.5, 0.75], [0, 3.7, 0], time === 'day' ? lighter(color, 0.5) : LAMPLIGHT, { layer: time === 'day' ? 'solid' : 'glow' });
    if (time === 'day') return;
    k.halo(1.8, [0, 4, 0.6], LAMPLIGHT, 0.35);
    k.pool(1.8, [0, 0], LAMPLIGHT, 0.3);
  },
  /** (wall) */
  bookshelf({ k, p, dice, color = p.wood, w = 1.7 }) {
    k.shadow(w, 0.9, 0.45);
    k.box([w, TALL, 0.12], [0, 0, 0.06], darker(color, 0.15));
    for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) k.box([0.12, TALL, 0.9], [x, 0, 0.45], color);
    const step = (TALL - 0.12) / 5;
    for (let i = 0; i <= 5; i += 1) k.box([w, 0.12, 0.9], [0, i * step, 0.45], color);
    for (let i = 0; i < 5; i += 1) {
      const y = i * step + 0.12;
      let x = -w / 2 + 0.24;
      while (x < w / 2 - 0.25) {
        const thick = dice.range(0.13, 0.22);
        // Some stick out further than others.
        if (dice.chance(0.85)) k.box([thick, dice.range(0.55, 0.8), dice.range(0.45, 0.66)], [x, y, 0.45], dice.colors.pick(p.accents), { r: 0.015 });
        x += thick + 0.04;
      }
    }
  },
  /** (wall) */
  bench({ k, p, color = p.wood, w = 2.6 }) {
    k.shadow(w, 1.2, 0.62);
    for (const z of [0.3, 0.65, 1]) k.box([w, 0.1, 0.3], [0, SEAT - 0.1, z], color);
    for (const y of [1.45, 1.85]) k.box([w, 0.3, 0.1], [0, y, 0.08], color);
    for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) {
      k.box([0.12, SEAT - 0.1, 1], [x, 0, 0.62], DARK);
      k.box([0.12, 1.2, 0.1], [x, 0.95, 0.02], DARK);
    }
  },
  /** 1.5 wide and as deep as every seat. */
  chair({ k, p, color = p.wood }) {
    k.shadow(1.3, 1.6);
    legs(k, 1.15, 1.5, SEAT - 0.14, darker(color));
    k.box([1.4, 0.16, SEAT_DEPTH], [0, SEAT - 0.16, 0], color, { r: 0.07 });
    for (const x of [-0.58, 0.58]) k.rod([x, SEAT, -0.84], [x, 2.55, -0.9], 0.06, darker(color));
    k.box([1.4, 0.55, 0.1], [0, 2, -0.88], color, { r: 0.05 });
    k.box([1.3, 0.14, 0.08], [0, 1.6, -0.87], color);
  },
  stool({ k, color }) {
    k.shadow(0.8, 0.8);
    k.cyl([0.35, 0.4, 0.08], [0, 0, 0], DARK);
    k.rod([0, 0.08, 0], [0, 1, 0], 0.07, METAL);
    k.cyl([0.5, 0.46, 0.18], [0, SEAT - 0.18, 0], color);
  },
  /** (wall) */
  sign({ k, color, words = 'OPEN', size = 0.1 }) {
    const [w, h] = signSize(words, size);
    k.box([w, h, 0.12], [0, 0, 0.07], color, { layer: 'wall' });
    k.text(words, [0, size * 3, 0.14], size, '#FFFFFF');
  },
  /** (wall) A door that only belongs to the picture. */
  closed_door({ k, p, color, number }) {
    const { width: w, height: h } = DOOR;
    for (const side of [-1, 1]) k.box([0.2, h + 0.2, 0.14], [side * (w / 2 + 0.1), 0, 0.05], p.trim, { layer: 'wall' });
    k.box([w, 0.2, 0.14], [0, h, 0.05], p.trim, { layer: 'wall' });
    k.box([w, h, 0.08], [0, 0, 0.03], color, { layer: 'wall' });
    k.box([0.55, 1.7, 0.02], [0.45, 2.5, 0.08], '#BFE6F5', { layer: 'wall', r: 0 });
    k.rod([0.68, 2.1, 0.14], [1, 2.1, 0.14], 0.045, METAL);
    if (!number) return;
    const [sw, sh] = signSize(number, 0.055);
    k.box([sw, sh, 0.04], [-0.42, 3.3, 0.08], DARK);
    k.text(number, [-0.42, 3.3 + 0.165, 0.11], 0.055, PAPER);
  },

  /* Living room */
  /** (wall) */
  sofa({ k, p, color, w = 4.6 }) {
    k.shadow(w, SEAT_DEPTH, SEAT_DEPTH / 2);
    for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) for (const z of [0.25, 1.6]) k.cyl([0.08, 0.06, 0.16], [x, 0, z], p.wood);
    k.box([w, 0.72, SEAT_DEPTH - 0.05], [0, 0.14, SEAT_DEPTH / 2], darker(color, 0.1), { r: 0.1 });
    k.box([w - 0.2, 1.6, 0.46], [0, 0.9, 0.24], color, { r: 0.18 });
    const seats = w > 3 ? 2 : 1;
    const wide = (w - 1) / seats;
    for (let i = 0; i < seats; i += 1) k.box([wide - 0.02, 0.28, 1.42], [(i - (seats - 1) / 2) * wide, SEAT - 0.28, 1.14], lighter(color, 0.2), { r: 0.1 });
    for (const side of [-1, 1]) k.box([0.56, 1.2, SEAT_DEPTH], [side * (w / 2 - 0.22), 0.15, SEAT_DEPTH / 2], color, { r: 0.16 });
    for (const [side, c] of [[-1, p.c], [1, p.d]]) k.box([0.8, 0.75, 0.26], [side * (w / 2 - 0.92), SEAT + 0.02, 0.6], c, { r: 0.12, tilt: [-0.25, 0, side * -0.12] });
  },
  side_table({ k, p, color = p.wood }) {
    k.shadow(1, 1);
    legs(k, 0.7, 0.7, SEAT - 0.1, darker(color), 0.05);
    k.box([1, 0.1, 1], [0, SEAT - 0.1, 0], color);
    mug(k, [-0.2, SEAT, 0.15], p.b);
    books(k, [0.18, SEAT, -0.15], [p.a, p.d]);
  },
  coffee_table({ k, p, color = p.wood, w = 2.6 }) {
    k.shadow(w, 1.4);
    legs(k, w - 0.3, 1.1, SEAT - 0.12, darker(color));
    k.box([w, 0.12, 1.4], [0, SEAT - 0.12, 0], color);
    k.box([w - 0.5, 0.07, 1], [0, 0.4, 0], darker(color, 0.1));
    // A magazine, the remote control and a mug.
    k.box([0.62, 0.04, 0.8], [-0.7, SEAT, 0.05], p.a, { r: 0 });
    k.box([0.45, 0.01, 0.3], [-0.7, SEAT + 0.04, -0.05], PAPER, { r: 0 });
    k.at(0.15, SEAT, 0.2, 0.5, () => {
      k.box([0.18, 0.08, 0.55], [0, 0, 0], DARK);
      for (const z of [-0.12, 0, 0.12]) k.box([0.05, 0.02, 0.05], [0, 0.08, z], z < 0 ? RED : METAL, { r: 0 });
    });
    mug(k, [0.8, SEAT, -0.15], p.c);
  },
  /** (wall) */
  tv_stand({ k, p, color = p.wood }) {
    k.shadow(3.2, 0.9, 0.46);
    k.box([3.2, 0.95, 0.9], [0, 0.15, 0.46], color);
    for (const x of [-1.4, 1.4]) k.box([0.14, 0.15, 0.7], [x, 0, 0.46], DARK);
    for (const x of [-0.8, 0.8]) {
      k.box([1.4, 0.7, 0.04], [x, 0.28, 0.92], lighter(color, 0.2));
      k.ball([0.05, 0.05, 0.05], [x, 0.63, 0.97], DARK);
    }
    k.box([0.9, 0.08, 0.45], [0, SEAT, 0.45], DARK);
    k.box([0.3, 0.2, 0.12], [0, SEAT + 0.08, 0.42], DARK);
    k.box([3, 1.75, 0.12], [0, SEAT + 0.22, 0.45], DARK);
    k.box([2.82, 1.57, 0.02], [0, SEAT + 0.31, 0.52], '#7FB6F0', { r: 0, layer: 'glow' });
    k.ball([0.5, 0.3, 0.005], [-0.6, SEAT + 0.75, 0.535], '#A8E08F', { layer: 'glow' });
    k.ball([0.2, 0.2, 0.005], [0.8, SEAT + 1.4, 0.535], GOLD, { layer: 'glow' });
    k.halo(2.3, [0, SEAT + 1.1, 0.7], '#BFE3FF', 0.22);
  },

  /* Kitchen */
  /** (wall) */
  counter({ k, p, color, w = 1.5, drawers = false }) {
    const d = TABLE_DEPTH;
    k.shadow(w, d, d / 2);
    k.box([w, 0.2, d - 0.3], [0, 0, d / 2 - 0.15], DARK, { r: 0 });
    k.box([w, 1.4, d - 0.1], [0, 0.2, d / 2 - 0.05], color, { r: 0.02 });
    const panels = drawers ? 3 : 1;
    for (let i = 0; i < panels; i += 1) {
      const h = (1.24 - (panels - 1) * 0.07) / panels;
      const y = 0.28 + i * (h + 0.07);
      k.box([w - 0.2, h, 0.05], [0, y, d - 0.08], lighter(color, 0.22));
      k.rod([-0.2, y + h * 0.75, d], [0.2, y + h * 0.75, d], 0.035, METAL);
    }
    k.box([w + 0.01, 0.15, d + 0.05], [0, TABLE - 0.15, d / 2], p.trim, { r: 0.02 });
  },
  /** (wall) */
  upper_cabinet({ k, color, w = 1.5, h = 1.6 }) {
    k.box([w, h, 0.95], [0, 0, 0.48], color, { r: 0.02 });
    for (const side of [-1, 1]) {
      k.box([w / 2 - 0.12, h - 0.18, 0.05], [side * w * 0.25, 0.09, 0.97], lighter(color, 0.22));
      k.ball([0.05, 0.05, 0.05], [side * 0.11, 0.28, 1.03], METAL);
    }
  },
  /** (wall) */
  kitchen_sink({ k, p, color, w = 2.4 }) {
    PROPS.counter({ k, p, color, w });
    k.box([1.5, 0.03, 1.2], [0, TABLE, 1.25], METAL);
    k.box([1.32, 0.02, 1.02], [0, TABLE + 0.025, 1.25], STEEL);
    k.cyl([0.07, 0.09, 0.14], [0, TABLE, 0.4], METAL);
    k.rod([0, TABLE + 0.1, 0.4], [0, TABLE + 0.75, 0.4], 0.055, METAL);
    k.rod([0, TABLE + 0.75, 0.4], [0, TABLE + 0.68, 0.95], 0.055, METAL);
    for (const x of [-0.3, 0.3]) k.ball([0.08, 0.08, 0.08], [x, TABLE + 0.08, 0.4], METAL);
    k.cyl([0.1, 0.12, 0.36], [0.95, TABLE, 0.6], p.d);
  },
  /** (wall) With a frying pan on it. */
  stove({ k, p, w = 1.8 }) {
    const d = TABLE_DEPTH;
    k.shadow(w, d, d / 2);
    k.box([w, TABLE - 0.04, d - 0.02], [0, 0, d / 2], '#CFD8E3');
    k.box([w - 0.3, 0.8, 0.04], [0, 0.35, d], DARK);
    k.box([w - 0.6, 0.45, 0.02], [0, 0.5, d + 0.025], '#6B5A86');
    k.rod([-w / 2 + 0.3, 1.28, d + 0.08], [w / 2 - 0.3, 1.28, d + 0.08], 0.045, METAL);
    for (const x of [-0.6, -0.2, 0.2, 0.6]) k.ball([0.07, 0.07, 0.06], [x, 1.5, d + 0.02], p.a);
    k.box([w, 0.04, d], [0, TABLE - 0.04, d / 2], DARK);
    for (const x of [-0.42, 0.42]) for (const z of [0.65, 1.6]) k.cyl([0.3, 0.3, 0.03], [x, TABLE, z], STEEL);
    k.box([w, 0.45, 0.14], [0, TABLE, 0.09], '#C3CBD8');
    // The pan, with an egg.
    k.cyl([0.4, 0.33, 0.12], [0.42, TABLE + 0.03, 1.6], DARK);
    k.cyl([0.33, 0.33, 0.01], [0.42, TABLE + 0.15, 1.6], '#6A5E80');
    k.cyl([0.2, 0.2, 0.015], [0.4, TABLE + 0.16, 1.62], '#FFFFFF');
    k.ball([0.08, 0.05, 0.08], [0.4, TABLE + 0.18, 1.62], '#FFC93C');
    k.rod([0.72, TABLE + 0.12, 1.75], [1.15, TABLE + 0.18, 2.05], 0.045, DARK);
    k.cyl([0.34, 0.32, 0.42], [-0.42, TABLE + 0.03, 0.75], p.b);
    k.cyl([0.36, 0.36, 0.05], [-0.42, TABLE + 0.45, 0.75], lighter(p.b, 0.3));
    k.ball([0.06, 0.06, 0.06], [-0.42, TABLE + 0.55, 0.75], DARK);
  },
  /** (wall) The chimney goes up to the ceiling. */
  range_hood({ k, y }) {
    k.cyl([0.5, 1.22, 0.7], [0, 0, 0.85], METAL, { sides: 4, tilt: [0, Math.PI / 4, 0], layer: 'wall' });
    k.box([1.72, 0.12, 1.72], [0, -0.12, 0.86], STEEL, { layer: 'wall' });
    k.box([0.7, ROOM.height - y - 0.7, 0.7], [0, 0.7, 0.5], METAL, { layer: 'wall' });
  },
  /** (wall) A rail with a ladle, a spatula and a whisk. */
  hanging_utensils({ k, p }) {
    k.rod([-0.55, 1.1, 0.16], [0.55, 1.1, 0.16], 0.03, DARK);
    for (const x of [-0.5, 0.5]) k.rod([x, 1.1, 0], [x, 1.1, 0.16], 0.025, DARK);
    for (const x of [-0.36, 0, 0.36]) k.rod([x, 0.35, 0.2], [x, 1.08, 0.2], 0.022, METAL);
    k.ball([0.13, 0.1, 0.1], [-0.36, 0.28, 0.22], METAL);
    k.box([0.2, 0.32, 0.03], [0, 0.08, 0.2], p.a);
    k.ball([0.1, 0.19, 0.1], [0.36, 0.24, 0.2], STEEL);
  },
  toaster({ k, color }) {
    k.box([0.75, 0.5, 0.45], [0, 0, 0], color, { r: 0.1 });
    for (const z of [-0.09, 0.09]) k.box([0.5, 0.22, 0.09], [0, 0.42, z], '#D9964E', { r: 0.03 });
    k.box([0.07, 0.12, 0.1], [0.4, 0.26, 0], DARK);
  },
  coffee_maker({ k, p, color = DARK }) {
    k.box([0.7, 0.12, 0.75], [0, 0, 0], color);
    k.box([0.7, 1, 0.28], [0, 0.1, -0.24], color);
    k.box([0.7, 0.3, 0.75], [0, 0.95, 0], color, { r: 0.07 });
    k.cyl([0.2, 0.24, 0.42], [0, 0.14, 0.12], '#7A4A32');
    k.cyl([0.21, 0.21, 0.06], [0, 0.56, 0.12], DARK);
    k.ball([0.04, 0.04, 0.02], [0.2, 1.1, 0.38], p.a, { layer: 'glow' });
  },
  /** (wall) */
  fridge({ k, p, dice, color = '#C9D9E6' }) {
    k.shadow(1.9, 1.95, 1);
    k.box([1.85, TALL, 1.9], [0, 0, 0.97], color, { r: 0.1 });
    k.box([1.8, 0.05, 0.03], [0, 3.35, 1.92], DARK, { r: 0 });
    for (const [from, to] of [[1.9, 3.1], [3.6, 4.5]]) k.rod([-0.7, from, 2], [-0.7, to, 2], 0.05, METAL);
    for (let i = 0; i < 6; i += 1) k.box([0.22, 0.22, 0.03], [dice.range(-0.35, 0.7), 2 + i * 0.42 + (i > 2 ? 0.2 : 0), 1.93], p.accents[i % 5], { r: 0.02 });
    k.box([0.5, 0.65, 0.01], [0.3, 2.4, 1.925], PAPER, { r: 0 });
  },
  /** With a fruit bowl and a pitcher of water. */
  dining_table({ k, p, color = p.wood, w = 2.8, d = TABLE_DEPTH, round = false }) {
    k.shadow(w, d);
    if (round) {
      k.cyl([0.55, 0.65, 0.1], [0, 0, 0], DARK);
      k.cyl([0.1, 0.1, TABLE - 0.2], [0, 0.08, 0], DARK);
      k.cyl([w / 2, w / 2, 0.1], [0, TABLE - 0.1, 0], color, { sides: 32 });
    } else {
      legs(k, w - 0.35, d - 0.35, TABLE - 0.1, darker(color), 0.1);
      k.box([w, 0.1, d], [0, TABLE - 0.1, 0], color);
    }
    const side = w * 0.25;
    k.cyl([0.4, 0.22, 0.26], [-side, TABLE, 0.4], p.b);
    for (const [x, z, fruit] of [[-0.14, 0, RED], [0.15, 0.05, '#FFC93C'], [0, -0.13, '#7CC84E'], [0.02, 0.16, '#FF9F45']]) k.ball([0.15, 0.15, 0.15], [x - side, TABLE + 0.32, z + 0.4], fruit);
    k.cyl([0.17, 0.2, 0.55], [side, TABLE, 0.4], '#9FDCF2');
    k.cyl([0.19, 0.17, 0.1], [side, TABLE + 0.55, 0.4], GLASS);
    k.rod([side + 0.24, TABLE + 0.15, 0.4], [side + 0.24, TABLE + 0.5, 0.4], 0.035, GLASS);
  },

  /* Bedroom */
  /** (wall) Along the wall, 5.6 wide and 3.2 deep, with its head at -x. */
  bed({ k, p, color }) {
    const [l, w] = [5.6, 3.2];
    k.shadow(l, w, w / 2);
    k.box([0.2, 2.5, w], [-l / 2 + 0.1, 0, w / 2], p.wood, { r: 0.08 });
    k.box([0.16, 1.35, w], [l / 2 - 0.08, 0, w / 2], p.wood, { r: 0.06 });
    k.box([l - 0.3, 0.5, w - 0.1], [0, 0.18, w / 2], p.wood);
    k.box([l - 0.35, 0.46, w - 0.16], [0, SEAT - 0.46, w / 2], lighter(color, 0.68), { r: 0.14 });
    for (const z of [0.87, 2.33]) k.box([0.95, 0.24, 1.25], [-l / 2 + 0.85, SEAT, z], lighter(p.c, 0.5), { r: 0.11 });
    // The blanket, folded at the foot.
    k.box([1.15, 0.24, w], [l / 2 - 0.8, SEAT - 0.03, w / 2], color, { r: 0.1 });
    k.box([1, 0.14, w - 0.1], [l / 2 - 0.85, SEAT + 0.2, w / 2], lighter(color, 0.3), { r: 0.06 });
  },
  /** (wall) */
  nightstand({ k, p, time, color = p.wood }) {
    k.shadow(1, 1, 0.52);
    k.box([1, SEAT, 1], [0, 0, 0.52], color);
    for (const y of [0.14, 0.6]) {
      k.box([0.8, 0.38, 0.05], [0, y, 1.03], lighter(color, 0.2));
      k.ball([0.05, 0.05, 0.05], [0, y + 0.19, 1.08], DARK);
    }
    // An alarm clock with two bells, and a small lamp.
    k.dial(0.17, 0.14, [0.25, SEAT + 0.2, 0.78], RED);
    k.dial(0.13, 0.02, [0.25, SEAT + 0.2, 0.86], PAPER);
    k.rod([0.25, SEAT + 0.2, 0.88], [0.25, SEAT + 0.29, 0.88], 0.012, DARK);
    for (const x of [0.15, 0.35]) k.ball([0.06, 0.05, 0.06], [x, SEAT + 0.38, 0.78], GOLD);
    k.cyl([0.08, 0.17, 0.35], [-0.22, SEAT, 0.4], p.b);
    k.cyl([0.18, 0.32, 0.42], [-0.22, SEAT + 0.33, 0.4], time === 'day' ? PAPER : LAMPLIGHT, { layer: time === 'day' ? 'solid' : 'glow' });
    if (time !== 'day') k.halo(1.2, [-0.22, SEAT + 0.55, 0.85], LAMPLIGHT, 0.35);
  },
  /** Its user sits on the -z side and looks over it. The middle stays free to write. */
  study_desk({ k, p, time, color = p.wood, w = 4 }) {
    k.shadow(w, TABLE_DEPTH);
    for (const side of [-1, 1]) k.box([0.14, TABLE - 0.1, TABLE_DEPTH - 0.2], [side * (w / 2 - 0.12), 0, 0], darker(color, 0.1));
    k.box([w, 0.1, TABLE_DEPTH], [0, TABLE - 0.1, 0], color);
    k.box([w - 0.4, 0.7, 0.06], [0, 0.85, TABLE_DEPTH / 2 - 0.2], darker(color, 0.1));
    monitor(k, [w / 2 - 0.75, TABLE, 0.3], p.a, Math.PI + 0.75);
    books(k, [-w / 2 + 0.55, TABLE, 0.6], [p.a, p.b, p.c, p.d]);
    k.cyl([0.2, 0.22, 0.06], [-w / 2 + 0.45, TABLE, -0.25], DARK);
    k.rod([-w / 2 + 0.45, TABLE, -0.25], [-w / 2 + 0.3, TABLE + 0.7, -0.25], 0.03, DARK);
    k.rod([-w / 2 + 0.3, TABLE + 0.7, -0.25], [-w / 2 + 0.65, TABLE + 1, -0.25], 0.03, DARK);
    k.cyl([0.1, 0.24, 0.26], [-w / 2 + 0.7, TABLE + 0.78, -0.25], p.b);
    k.ball([0.11, 0.07, 0.11], [-w / 2 + 0.7, TABLE + 0.78, -0.25], LAMPLIGHT, { layer: 'glow' });
    if (time !== 'day') k.pool(0.6, [-w / 2 + 0.7, -0.25], LAMPLIGHT, 0.6, TABLE + 0.01);
  },
  /** (wall) */
  wardrobe({ k, p, color = p.wood }) {
    k.shadow(2.3, 1.4, 0.72);
    k.box([2.3, TALL, 1.4], [0, 0, 0.72], color);
    for (const side of [-1, 1]) {
      k.box([1, 3.6, 0.05], [side * 0.54, 1.35, 1.44], lighter(color, 0.2));
      k.box([1, 0.95, 0.05], [side * 0.54, 0.2, 1.44], lighter(color, 0.2));
      k.rod([side * 0.14, 2.4, 1.52], [side * 0.14, 3.1, 1.52], 0.04, METAL);
      k.rod([side * 0.54 - 0.15, 0.7, 1.52], [side * 0.54 + 0.15, 0.7, 1.52], 0.035, METAL);
    }
  },
  /** (wall) */
  poster({ k, p, color, size = 1 }) {
    k.within(new THREE.Matrix4().makeScale(size, size, 1), () => {
      k.box([1.5, 2, 0.03], [0, 0, 0.02], color);
      k.ball([0.45, 0.45, 0.01], [0, 1.15, 0.045], GOLD);
      k.box([0.24, 0.75, 0.02], [0, 0.72, 0.05], PAPER, { r: 0.1 });
      for (const x of [-0.2, 0.2]) k.box([0.14, 0.3, 0.02], [x, 0.65, 0.05], p.a, { r: 0.04 });
      k.text('GO', [0, 0.15, 0.045], 0.07, '#FFFFFF');
    });
  },

  /* Garage */
  /** (wall) Rolls up into the box above it. */
  garage_door({ k, color = '#D8CDB8', w = 6 }) {
    const h = TALL;
    const wall = { layer: 'wall' };
    // The shutter is inside its opening in the wall, and a thick frame stands out around it.
    for (const side of [-1, 1]) k.box([0.34, h + 0.1, 0.5], [side * (w / 2 + 0.17), 0, 0.09], DARK, wall);
    k.box([w + 0.74, 0.55, 0.6], [0, h, 0.2], STEEL, wall);
    k.box([w, h, 0.04], [0, 0, -0.16], darker(color, 0.5), { ...wall, r: 0 });
    for (let i = 0; i < 8; i += 1) k.box([w, h / 8 - 0.02, 0.1], [0, (i * h) / 8, -0.06], i % 2 ? color : darker(color, 0.06), { ...wall, r: 0.05 });
    for (const x of [-0.36, -0.12, 0.12, 0.36]) k.box([w * 0.18, 0.5, 0.04], [x * w, h * 0.77, 0], '#BFE6F5', { ...wall, r: 0 });
    k.box([0.7, 0.12, 0.1], [0, 0.5, 0.04], DARK);
  },
  /** (wall) */
  workbench({ k, p, color = p.wood, w = 3.4 }) {
    k.shadow(w, TABLE_DEPTH, TABLE_DEPTH / 2);
    for (const x of [-w / 2 + 0.16, w / 2 - 0.16]) for (const z of [0.18, TABLE_DEPTH - 0.18]) k.box([0.22, TABLE - 0.16, 0.22], [x, 0, z], darker(color));
    k.box([w - 0.2, 0.1, TABLE_DEPTH - 0.2], [0, 0.5, TABLE_DEPTH / 2], color);
    k.box([w, 0.16, TABLE_DEPTH], [0, TABLE - 0.16, TABLE_DEPTH / 2], color);
    k.box([1.05, 0.6, 0.6], [-w * 0.27, TABLE, 1.1], p.a);
    k.rod([-w * 0.27 - 0.3, TABLE + 0.7, 1.1], [-w * 0.27 + 0.3, TABLE + 0.7, 1.1], 0.045, DARK);
    for (const [x, c] of [[0.3, p.b], [0.8, p.c]]) k.cyl([0.2, 0.2, 0.48], [x, TABLE, 0.8], c);
    k.at(0.9, TABLE, 1.6, 0.5, () => {
      k.rod([-0.35, 0.05, 0], [0.25, 0.05, 0], 0.045, p.wood);
      k.box([0.14, 0.12, 0.4], [0.3, 0, 0], STEEL);
    });
    k.box([0.8, 0.65, 0.9], [w * 0.25, 0.6, 1.1], p.d);
  },
  /** (wall) */
  tool_rack({ k, p, w = 3.2 }) {
    k.box([w, 2, 0.08], [0, 0, 0.05], lighter(p.wood, 0.35), { layer: 'wall' });
    for (let i = 0; i < 6; i += 1) {
      const x = ((i - 2.5) * w) / 6.6;
      k.rod([x, 0.35, 0.16], [x, 1, 0.16], 0.07, p.accents[i % 5]);
      k.rod([x, 1, 0.16], [x, 1.55, 0.16], 0.035, METAL);
      if (i % 3 === 0) k.box([0.44, 0.2, 0.14], [x, 1.5, 0.16], STEEL);
      if (i % 3 === 1) k.dial(0.15, 0.08, [x, 1.6, 0.16], METAL);
    }
  },
  /** (wall) */
  tool_chest({ k, color = '#DE7F74' }) {
    k.shadow(1.9, 1.3, 0.7);
    k.box([1.9, 2.4, 1.3], [0, 0.2, 0.7], color);
    for (let i = 0; i < 5; i += 1) {
      k.box([1.65, 0.36, 0.05], [0, 0.32 + i * 0.44, 1.37], lighter(color, 0.15));
      k.rod([-0.45, 0.58 + i * 0.44, 1.44], [0.45, 0.58 + i * 0.44, 1.44], 0.03, METAL);
    }
    for (const x of [-0.7, 0.7]) k.ball([0.13, 0.13, 0.13], [x, 0.13, 1.1], DARK);
  },
  tire_stack({ k, count = 3 }) {
    k.shadow(1.6, 1.6);
    for (let i = 0; i < count; i += 1) {
      k.cyl([0.82, 0.82, 0.48], [0, i * 0.52, 0], '#5B5470', { sides: 24 });
      k.cyl([0.42, 0.42, 0.5], [0, i * 0.52, 0], METAL);
      k.cyl([0.14, 0.14, 0.52], [0, i * 0.52, 0], DARK);
    }
  },
  /** Hangs from the ceiling. Its origin is the bottom of the shade. */
  shop_lamp({ k, color = '#3F8F6B', y }) {
    k.rod([0, 0.6, 0], [0, ROOM.height - y, 0], 0.03, DARK, { layer: 'wall' });
    k.cyl([0.22, 1, 0.62], [0, 0, 0], color, { sides: 24, layer: 'wall' });
    k.ball([0.42, 0.2, 0.42], [0, 0.02, 0], LAMPLIGHT, { layer: 'glow' });
    k.halo(1.9, [0, -0.1, 1.05], LAMPLIGHT, 0.4);
    k.pool(3, [0, 0], LAMPLIGHT, 0.3, 0.03 - y);
  },

  /* School */
  /** (wall) With a diagram, sums, and a tray for the markers and the eraser. */
  whiteboard({ k, p, dice, w = 6.2, h = 2.6 }) {
    k.box([w + 0.24, h + 0.24, 0.1], [0, -0.12, 0.05], METAL, { layer: 'wall' });
    k.box([w, h, 0.03], [0, 0, 0.1], '#C9DFEA', { r: 0, layer: 'wall' });
    k.text(dice.pick(['2 + 2 = 4', '3 + 1 = 4', 'A + B = C']), [-w * 0.24, h * 0.66, 0.12], 0.085, p.a);
    for (const [y, length] of [[0.44, 2], [0.3, 1.5]]) k.box([length, 0.06, 0.02], [-w * 0.25, h * y, 0.12], DARK, { r: 0 });
    // A right triangle with its sides marked, a pie and a graph.
    const line = (from, to, color = DARK) => k.rod([...from, 0.13], [...to, 0.13], 0.028, color, { layer: 'wall' });
    const x = w * 0.14;
    line([x, 0.6], [x, 1.9]);
    line([x, 0.6], [x + 1.4, 0.6]);
    line([x, 1.9], [x + 1.4, 0.6], p.b);
    line([x, 0.8], [x + 0.2, 0.8]);
    line([x + 0.2, 0.8], [x + 0.2, 0.6]);
    k.dial(0.42, 0.02, [w * 0.41, h * 0.68, 0.12], p.c, { layer: 'wall' });
    line([w * 0.41, h * 0.68], [w * 0.41, h * 0.68 + 0.42]);
    line([w * 0.41, h * 0.68], [w * 0.41 + 0.36, h * 0.68 - 0.2]);
    k.box([w * 0.7, 0.08, 0.34], [0, -0.16, 0.24], METAL);
    [p.a, p.b, p.d].forEach((c, i) => k.rod([-0.9 + i * 0.45, -0.03, 0.27], [-0.6 + i * 0.45, -0.03, 0.27], 0.045, c));
    k.box([0.5, 0.15, 0.2], [1, -0.08, 0.26], DARK);
    k.box([0.5, 0.05, 0.2], [1, -0.08, 0.262], p.c);
  },
  /** Its teacher sits on the -z side and looks at the class. */
  teacher_desk({ k, p, color = p.wood, w = 3.4 }) {
    k.shadow(w, TABLE_DEPTH);
    for (const side of [-1, 1]) k.box([0.5, TABLE - 0.1, TABLE_DEPTH - 0.2], [side * (w / 2 - 0.35), 0, 0], color);
    k.box([w - 0.3, 1.2, 0.08], [0, 0.35, TABLE_DEPTH / 2 - 0.16], lighter(color, 0.15));
    k.box([w, 0.1, TABLE_DEPTH], [0, TABLE - 0.1, 0], darker(color, 0.1));
    k.at(-w / 2 + 0.6, TABLE, 0.3, 0, () => {
      k.cyl([0.28, 0.34, 0.08], [0, 0, 0], DARK);
      k.rod([0, 0.08, 0], [0, 0.25, 0], 0.04, DARK);
      k.ball([0.42, 0.42, 0.42], [0, 0.66, 0], '#5FB4E8');
      for (const [x, y] of [[-0.14, 0.76], [0.16, 0.54]]) k.ball([0.17, 0.14, 0.07], [x, y, 0.35], LEAF);
    });
    k.ball([0.18, 0.17, 0.18], [w / 2 - 0.45, TABLE + 0.17, 0.55], RED);
    k.rod([w / 2 - 0.45, TABLE + 0.33, 0.55], [w / 2 - 0.4, TABLE + 0.46, 0.55], 0.022, '#7A5236');
    books(k, [w / 2 - 0.55, TABLE, -0.25], [p.a, p.b, p.c]);
  },
  /** With its chair on the -z side. */
  student_desk({ k, p, color = p.b }) {
    k.shadow(1.7, 1.2);
    legs(k, 1.4, 0.9, TABLE - 0.25, METAL, 0.05);
    k.box([1.7, 0.25, 1.2], [0, TABLE - 0.25, 0], p.wood);
    k.box([0.55, 0.06, 0.42], [0.25, TABLE, 0], color, { r: 0.01 });
    k.rod([-0.45, TABLE + 0.03, -0.15], [-0.25, TABLE + 0.03, 0.2], 0.025, GOLD);
    k.at(0, 0, -1.72, 0, () => PROPS.chair({ k, p, color }));
  },
  /** (wall) The Stars and Stripes on an angled pole. */
  us_flag({ k }) {
    k.rod([0, 0, 0.06], [0, 2.1, 0.24], 0.04, '#C98B54');
    k.ball([0.08, 0.08, 0.08], [0, 2.16, 0.24], GOLD);
    k.box([1.5, 0.98, 0.03], [0.78, 1.06, 0.22], '#F7F4EE', { r: 0 });
    for (let i = 0; i < 7; i += 1) k.box([1.5, 0.075, 0.04], [0.78, 1.06 + i * 0.151, 0.22], '#DB4A50', { r: 0 });
    k.box([0.62, 0.53, 0.05], [0.34, 1.51, 0.22], '#3E5BA9', { r: 0 });
    for (let row = 0; row < 3; row += 1) for (let i = 0; i < 4; i += 1) k.ball([0.025, 0.025, 0.01], [0.12 + i * 0.145, 1.6 + row * 0.17, 0.25], '#FFFFFF');
  },
  /** (wall) A simple map of the world. */
  wall_map({ k }) {
    k.rod([-1.1, 1.5, 0.06], [1.1, 1.5, 0.06], 0.05, '#C98B54');
    k.box([2, 1.4, 0.04], [0, 0.08, 0.03], '#8CCBEA', { layer: 'wall', r: 0 });
    for (const [x, y, rx, ry] of [[-0.65, 1.02, 0.25, 0.18], [-0.45, 0.5, 0.13, 0.24], [0.1, 1.1, 0.16, 0.1], [0.14, 0.66, 0.17, 0.25], [0.58, 1.02, 0.31, 0.2], [0.74, 0.46, 0.14, 0.1]]) k.ball([rx, ry, 0.01], [x, y, 0.055], LEAF, { layer: 'wall' });
    k.rod([-1.1, 0.06, 0.06], [1.1, 0.06, 0.06], 0.05, '#C98B54');
  },
  /** (wall) */
  calendar({ k, color }) {
    k.box([0.9, 1.05, 0.04], [0, 0, 0.03], PAPER, { layer: 'wall' });
    k.box([0.9, 0.26, 0.05], [0, 0.79, 0.03], color, { r: 0 });
    for (let row = 0; row < 4; row += 1) for (let i = 0; i < 5; i += 1) k.box([0.1, 0.1, 0.01], [(i - 2) * 0.16, 0.1 + row * 0.16, 0.055], row === 2 && i === 3 ? RED : METAL, { r: 0 });
  },
  /** (wall) */
  lockers({ k, dice, color, count = 4 }) {
    const w = 0.96;
    k.shadow(count * w, 1.1, 0.55);
    k.box([count * w + 0.1, TALL, 1.1], [0, 0, 0.56], darker(color, 0.18));
    for (let i = 0; i < count; i += 1) {
      const x = (i - (count - 1) / 2) * w;
      k.box([w - 0.08, TALL - 0.34, 0.06], [x, 0.2, 1.12], i % 2 ? color : lighter(color, 0.16), { r: 0.02 });
      for (const y of [4.3, 4.48, 4.66]) k.box([0.5, 0.07, 0.02], [x, y, 1.155], darker(color, 0.4), { r: 0 });
      k.box([0.1, 0.42, 0.08], [x + 0.28, 2.4, 1.18], METAL);
      if (dice.chance(0.4)) k.box([0.28, 0.28, 0.02], [x - 0.1, dice.range(3, 3.6), 1.16], dice.colors.pick(ACCENTS), { r: 0 });
    }
  },
  /** (wall) */
  bulletin_board({ k, p, dice, w = 2.8, h = 2 }) {
    k.box([w + 0.2, h + 0.2, 0.09], [0, -0.1, 0.05], p.wood, { layer: 'wall' });
    k.box([w, h, 0.03], [0, 0, 0.09], '#DFAA70', { r: 0, layer: 'wall' });
    const columns = Math.floor(w / 0.68);
    for (let i = 0; i < columns; i += 1) for (const y of [0.16, h / 2 + 0.06]) {
      const x = (i - (columns - 1) / 2) * 0.68 + dice.range(-0.04, 0.04);
      const tall = dice.range(0.52, 0.74);
      k.box([0.5, tall, 0.02], [x, y, 0.11], dice.colors.pick([PAPER, p.a, p.b, p.c, p.d]), { r: 0 });
      k.ball([0.04, 0.04, 0.03], [x, y + tall - 0.07, 0.14], RED);
    }
  },
  /** (wall) */
  fire_extinguisher({ k }) {
    k.box([0.5, 0.1, 0.06], [0, 2.75, 0.03], DARK);
    k.cyl([0.2, 0.22, 0.95], [0, 1.65, 0.28], RED);
    k.ball([0.2, 0.12, 0.2], [0, 2.6, 0.28], RED);
    k.box([0.3, 0.1, 0.12], [0, 2.7, 0.28], DARK);
    k.rod([0.14, 2.7, 0.28], [0.3, 2.1, 0.34], 0.035, DARK);
    k.box([0.24, 0.32, 0.02], [0, 1.95, 0.5], PAPER, { r: 0 });
  },
  /** (wall) */
  exit_sign({ k }) {
    const size = 0.07;
    const [w, h] = signSize('EXIT', size);
    k.box([w, h, 0.14], [0, 0, 0.08], '#F7F4EE', { layer: 'wall' });
    k.text('EXIT', [0, size * 3, 0.16], size, RED, { layer: 'glow' });
  },
  /** Long, with a bench on both sides. */
  cafeteria_table({ k, p, color, w = 3.4 }) {
    k.shadow(w, 4.4);
    legs(k, w - 0.7, 1.4, TABLE - 0.1, METAL, 0.06);
    k.box([w, 0.1, TABLE_DEPTH], [0, TABLE - 0.1, 0], color);
    for (const z of [-1.85, 1.85]) {
      k.box([w, 0.12, 0.95], [0, SEAT - 0.12, z], lighter(color, 0.3));
      for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) k.box([0.12, SEAT - 0.12, 0.7], [x, 0, z], METAL);
    }
    for (const x of [-w * 0.27, w * 0.27]) k.at(x, TABLE, 0.25, 0, () => PROPS.food_tray({ k, p }));
  },
  food_tray({ k, p }) {
    k.box([1.05, 0.06, 0.72], [0, 0, 0], p.b);
    k.box([0.4, 0.05, 0.4], [-0.25, 0.06, 0], PAPER);
    k.box([0.34, 0.15, 0.3], [-0.25, 0.1, 0], '#E0A05A', { r: 0.07 });
    k.ball([0.14, 0.14, 0.14], [0.15, 0.2, 0.15], RED);
    k.box([0.2, 0.36, 0.2], [0.36, 0.06, -0.1], '#8FCBE8');
  },
  /** (wall) */
  serving_counter({ k, p, color, w = 5.6 }) {
    k.shadow(w, TABLE_DEPTH, TABLE_DEPTH / 2);
    k.box([w, TABLE - 0.12, TABLE_DEPTH - 0.1], [0, 0, TABLE_DEPTH / 2], color);
    for (let i = 0; i < 4; i += 1) k.box([w / 4 - 0.2, 1, 0.05], [(i - 1.5) * (w / 4), 0.35, TABLE_DEPTH - 0.04], lighter(color, 0.3));
    k.box([w + 0.1, 0.12, TABLE_DEPTH + 0.1], [0, TABLE - 0.12, TABLE_DEPTH / 2], METAL);
    const foods = ['#F2C14E', '#7CC84E', '#E5743E', '#F6E3B4'];
    for (let i = 0; i < 4; i += 1) {
      const x = -w / 2 + 0.65 + i * 1.1;
      k.box([0.95, 0.12, 0.85], [x, TABLE, 0.8], '#D5DCE5');
      for (const [dx, dz] of [[-0.2, 0], [0.2, 0.05], [0, -0.18], [0.02, 0.2]]) k.ball([0.2, 0.16, 0.18], [x + dx, TABLE + 0.16, 0.8 + dz], foods[i]);
    }
    const glass = 4.5;
    const middle = -w / 2 + glass / 2;
    for (const x of [-w / 2 + 0.06, -w / 2 + glass]) k.rod([x, TABLE, 1.45], [x, TABLE + 1.1, 1.45], 0.045, METAL);
    k.pane([glass, 0.75, 0.03], [middle, TABLE + 0.3, 1.45], GLASS, 0.32);
    shine(k, glass, 0.75, [middle, TABLE + 0.3, 1.47]);
    k.rod([-w / 2, TABLE + 1.1, 1.45], [-w / 2 + glass, TABLE + 1.1, 1.45], 0.045, METAL);
    for (let i = 0; i < 3; i += 1) k.box([0.9, 0.05, 0.6], [w / 2 - 1.7, TABLE + i * 0.07, 1.85], p.b);
  },
  juice_dispenser({ k, p }) {
    k.box([1, 0.16, 0.85], [0, 0, 0], DARK);
    for (const [x, c] of [[-0.25, '#FF9F45'], [0.25, '#E8556D']]) {
      k.box([0.42, 0.85, 0.5], [x, 0.5, -0.1], c, { r: 0.05 });
      k.box([0.44, 0.1, 0.52], [x, 1.35, -0.1], PAPER);
      k.box([0.12, 0.16, 0.16], [x, 0.44, 0.2], DARK);
    }
    k.box([0.95, 0.4, 0.3], [0, 0.14, -0.2], METAL);
    k.cyl([0.1, 0.08, 0.22], [-0.25, 0.16, 0.25], p.c, { sides: 12 });
  },
  /** (wall) */
  menu_board({ k, p, w = 4.6, title = 'MENU' }) {
    const h = 1.7;
    k.box([w, h, 0.1], [0, 0, 0.06], DARK, { layer: 'wall' });
    k.text(title, [0, h - 0.66, 0.12], 0.08, GOLD);
    for (const column of [-1, 0, 1]) for (const y of [0.22, 0.46, 0.7]) {
      k.box([w * 0.17, 0.07, 0.02], [column * w * 0.3 - w * 0.03, y, 0.12], PAPER, { r: 0, layer: 'wall' });
      k.box([w * 0.04, 0.07, 0.02], [column * w * 0.3 + w * 0.1, y, 0.12], p.c, { r: 0, layer: 'wall' });
    }
  },
  /** (wall) */
  vending_machine({ k, dice, color }) {
    k.shadow(2.1, 1.6, 0.82);
    k.box([2.1, TALL, 1.6], [0, 0, 0.82], color, { r: 0.08 });
    k.box([1.45, 3.3, 0.03], [-0.2, 1.5, 1.63], '#CDE9F5', { r: 0, layer: 'glow' });
    for (let row = 0; row < 5; row += 1) {
      for (let i = 0; i < 4; i += 1) k.box([0.24, 0.45, 0.05], [-0.71 + i * 0.34, 1.6 + row * 0.64, 1.67], dice.colors.pick(ACCENTS), { r: 0.02 });
      k.box([1.4, 0.05, 0.03], [-0.2, 1.54 + row * 0.64, 1.66], METAL, { r: 0 });
    }
    k.box([0.34, 0.9, 0.05], [0.8, 2.6, 1.63], DARK);
    k.box([1.45, 0.5, 0.05], [-0.2, 0.5, 1.63], DARK);
  },

  /* Playground */
  basketball_hoop({ k }) {
    k.shadow(0.6, 0.6);
    k.rod([0, 0, 0], [0, 5.6, 0], 0.13, DARK);
    k.rod([0, 5.4, 0], [0, 5.9, 0.9], 0.08, DARK);
    k.box([3, 2, 0.12], [0, 5, 0.95], PAPER);
    k.box([1.1, 0.8, 0.02], [0, 5.35, 1.02], RED, { r: 0 });
    k.box([0.88, 0.58, 0.03], [0, 5.46, 1.02], PAPER, { r: 0 });
    k.cyl([0.48, 0.48, 0.08], [0, 5.2, 1.55], '#FF7B3E');
    k.cyl([0.45, 0.28, 0.7], [0, 4.5, 1.55], '#E3E8EF', { sides: 10 });
  },
  swing_set({ k, p, color }) {
    k.shadow(4.4, 2.4);
    for (const x of [-2.2, 2.2]) for (const z of [-1.2, 1.2]) k.rod([x, 0, z], [x, 4.6, 0], 0.1, color);
    k.rod([-2.4, 4.6, 0], [2.4, 4.6, 0], 0.11, color);
    for (const [x, seat] of [[-1.05, p.b], [1.05, p.c]]) {
      for (const dx of [-0.42, 0.42]) k.rod([x + dx, SEAT, 0], [x + dx, 4.6, 0], 0.028, DARK);
      k.box([1.05, 0.12, 0.55], [x, SEAT - 0.12, 0], seat);
    }
  },
  /** Runs down towards +z. */
  slide({ k, p, color }) {
    k.shadow(1.6, 5);
    for (const x of [-0.7, 0.7]) for (const z of [-2.4, -1]) k.rod([x, 0, z], [x, 4.7, z], 0.09, p.b);
    k.box([1.6, 0.16, 1.6], [0, 3, -1.7], p.c);
    for (const y of [0.6, 1.2, 1.8, 2.4]) k.rod([-0.7, y, -2.45], [0.7, y, -2.45], 0.06, p.b);
    k.cyl([0, 1.45, 1.1], [0, 4.7, -1.7], color, { sides: 4, tilt: [0, Math.PI / 4, 0] });
    const length = Math.hypot(2.85, 3.5);
    const tilt = [Math.atan2(2.85, 3.5), 0, 0];
    k.box([1.4, 0.12, length], [0, 1.62, 0.8], color, { tilt });
    for (const x of [-0.72, 0.72]) k.box([0.14, 0.45, length], [x, 1.6, 0.8], lighter(color, 0.25), { tilt });
  },
  /** (wall) */
  drinking_fountain({ k, p }) {
    k.shadow(1, 1, 0.5);
    k.cyl([0.3, 0.38, 1.35], [0, 0, 0.5], p.b);
    k.cyl([0.55, 0.36, 0.35], [0, 1.35, 0.5], METAL);
    k.cyl([0.44, 0.44, 0.03], [0, 1.69, 0.5], '#8FCBE8');
    k.rod([0.28, 1.68, 0.5], [0.2, 1.95, 0.5], 0.05, DARK);
    k.rod([0.18, 1.95, 0.5], [-0.12, 1.72, 0.5], 0.025, '#BFE6F5');
  },

  /* Restroom */
  /** (wall) Sinks with faucets, soap dispensers and a mirror above each. */
  sink_row({ k, p, color, w = 5.2, count = 3 }) {
    const d = TABLE_DEPTH - 0.4;
    k.shadow(w, d, d / 2);
    k.box([w, TABLE - 0.5, d - 0.2], [0, 0.35, d / 2], color);
    k.box([w + 0.05, 0.16, d], [0, TABLE - 0.16, d / 2], p.trim);
    for (let i = 0; i < count; i += 1) {
      const x = (i - (count - 1) / 2) * (w / count);
      k.ball([0.58, 0.05, 0.48], [x, TABLE, 1.05], '#FFFFFF');
      k.ball([0.47, 0.03, 0.38], [x, TABLE + 0.035, 1.05], '#A9D9EC');
      k.cyl([0.08, 0.1, 0.12], [x, TABLE, 0.36], METAL);
      k.rod([x, TABLE + 0.1, 0.36], [x, TABLE + 0.5, 0.36], 0.05, METAL);
      k.rod([x, TABLE + 0.5, 0.36], [x, TABLE + 0.42, 0.78], 0.05, METAL);
      for (const dx of [-0.25, 0.25]) k.ball([0.08, 0.07, 0.08], [x + dx, TABLE + 0.07, 0.36], METAL);
      PROPS.mirror({ k, w: w / count - 0.35, h: 2.3, x, bottom: 2.75 });
    }
    for (let i = 1; i < count; i += 1) {
      const x = (i - count / 2) * (w / count);
      k.cyl([0.12, 0.14, 0.34], [x, TABLE, 0.6], p.c);
      k.rod([x, TABLE + 0.34, 0.6], [x, TABLE + 0.46, 0.6], 0.025, DARK);
      k.rod([x, TABLE + 0.46, 0.6], [x, TABLE + 0.45, 0.76], 0.03, DARK);
    }
  },
  /** (wall) */
  mirror({ k, w = 5.6, h = 4, x = 0, bottom: y = 0 }) {
    k.box([w + 0.14, h + 0.14, 0.08], [x, y - 0.07, 0.04], STEEL, { layer: 'wall' });
    k.fade([[x - w / 2, y, 0.09], [x + w / 2, y, 0.09], [x + w / 2, y + h, 0.09], [x - w / 2, y + h, 0.09]], '#9CC8DC', '#CDE8F2');
    shine(k, w, h, [x, y, 0.1], 0.5);
  },
  /** (wall) Two stalls, one of them with its door ajar. */
  toilet_stalls({ k, color, w = 4.2 }) {
    const d = 2.6;
    const h = 4.4;
    const wide = w / 2;
    k.shadow(w, d, d / 2);
    for (const x of [-wide, 0, wide]) k.box([0.1, h - 0.4, d], [x, 0.4, d / 2], lighter(color, 0.15));
    for (const x of [-wide, 0, wide]) k.box([0.14, h, 0.14], [x, 0, d], STEEL);
    k.box([w + 0.14, 0.16, 0.14], [0, h, d], STEEL);
    for (const [i, turn] of [0.95, 0].entries()) {
      const left = (i - 1) * wide;
      k.at(left + wide / 2, 0, 0, 0, () => {
        k.box([0.85, 0.95, 0.42], [0, 1, 0.26], '#FFFFFF', { r: 0.07 });
        k.cyl([0.3, 0.24, 0.8], [0, 0, 0.9], '#FFFFFF');
        k.cyl([0.48, 0.38, 0.28], [0, 0.72, 0.95], '#FFFFFF');
        k.cyl([0.5, 0.5, 0.08], [0, 1, 0.95], lighter(color, 0.5));
        k.rod([0.22, 1.75, 0.5], [0.36, 1.75, 0.5], 0.04, METAL);
      });
      // Hangs on hinges at its left and opens inwards.
      k.at(left + 0.08, 0, d, turn, () => {
        k.box([wide - 0.2, h - 0.75, 0.08], [wide / 2 - 0.08, 0.5, 0], color);
        for (const y of [1, 3.6]) k.cyl([0.05, 0.05, 0.25], [0, y, 0.04], METAL);
        k.box([0.12, 0.3, 0.08], [wide - 0.42, 2.2, 0.07], turn ? LEAF : RED);
      });
    }
  },
  /** (wall) */
  hand_dryer({ k }) {
    k.box([0.8, 0.8, 0.5], [0, 2.3, 0.26], PAPER, { r: 0.12 });
    k.box([0.4, 0.1, 0.25], [0, 2.24, 0.3], DARK);
    k.ball([0.09, 0.09, 0.03], [0, 2.75, 0.52], METAL);
  },

  /* Supermarket */
  /** Shelves with bottles, cans and boxes. */
  grocery_shelf({ k, p, dice, color, w = 3.6 }) {
    k.shadow(w, 1.2);
    k.box([w, TALL, 0.12], [0, 0, -0.5], lighter(color, 0.3));
    for (const x of [-w / 2, w / 2]) k.box([0.1, TALL, 1.15], [x, 0, 0], color);
    const colors = [...p.accents, PAPER];
    for (let i = 0; i < 5; i += 1) {
      const y = 0.16 + i * 1.02;
      k.box([w, 0.08, 1.1], [0, y, 0], PAPER);
      k.box([w, 0.14, 0.03], [0, y - 0.03, 0.57], color, { r: 0 });
      const kind = dice.pick(['bottle', 'box', 'can']);
      for (let x = -w / 2 + 0.28; x < w / 2 - 0.15; x += 0.42) {
        const c = dice.colors.pick(colors);
        if (kind === 'bottle') {
          k.cyl([0.14, 0.14, 0.42], [x, y + 0.08, 0.25], c, { sides: 10 });
          k.cyl([0.05, 0.13, 0.14], [x, y + 0.5, 0.25], c, { sides: 10 });
          k.cyl([0.07, 0.07, 0.07], [x, y + 0.64, 0.25], DARK, { sides: 8 });
        } else if (kind === 'can') {
          for (const dy of [0.08, 0.42]) k.cyl([0.15, 0.15, 0.32], [x, y + dy, 0.25], c, { sides: 12 });
        } else {
          k.box([0.34, dice.range(0.55, 0.75), 0.4], [x, y + 0.08, 0.22], c, { r: 0.01 });
          k.box([0.2, 0.16, 0.01], [x, y + 0.3, 0.425], PAPER, { r: 0 });
        }
      }
    }
  },
  /** Bins of fruit and vegetables on a slant. */
  produce_bins({ k, p, color = p.wood, w = 3 }) {
    k.shadow(w, 1.8);
    k.box([w, SEAT, 1.8], [0, 0, 0], color);
    for (const [i, fruit] of [RED, '#FF9F45', '#7CC84E'].entries()) {
      const x = ((i - 1) * w) / 3;
      k.box([w / 3 - 0.06, 0.35, 1.7], [x, SEAT, 0], lighter(color, 0.3));
      for (const dx of [-0.27, 0, 0.27]) for (const z of [-0.55, -0.18, 0.19, 0.56]) k.ball([0.19, 0.19, 0.19], [x + dx, SEAT + 0.38 - z * 0.12, z], fruit);
      k.box([0.5, 0.32, 0.03], [x, SEAT + 0.05, 0.88], PAPER);
    }
  },
  /** (wall) */
  fridge_case({ k, p, dice, w = 4.4 }) {
    const h = 4.2;
    k.shadow(w, 1.4, 0.7);
    k.box([w, h, 1.4], [0, 0, 0.72], STEEL);
    const doors = Math.round(w / 1.4);
    const wide = (w - 0.1) / doors;
    for (let i = 0; i < doors; i += 1) {
      const x = (i - (doors - 1) / 2) * wide;
      k.box([wide - 0.14, 3.2, 0.03], [x, 0.4, 1.43], '#CDE9F5', { r: 0, layer: 'glow' });
      for (let row = 0; row < 4; row += 1) {
        for (const dx of [-0.3, 0, 0.3]) k.box([0.27, 0.55, 0.04], [x + dx * wide * 0.9, 0.5 + row * 0.79, 1.47], dice.colors.pick([...p.accents, PAPER]), { r: 0.02 });
        k.box([wide - 0.16, 0.06, 0.03], [x, 0.43 + row * 0.79, 1.465], METAL, { r: 0 });
      }
      k.rod([x + wide * 0.42, 1.5, 1.56], [x + wide * 0.42, 2.5, 1.56], 0.04, DARK);
    }
    k.box([w, 0.42, 1.46], [0, h - 0.42, 0.74], p.a);
  },
  /** Hangs from the ceiling. Its origin is the bottom of the board. */
  aisle_sign({ k, color, words = 'AISLE 1', y }) {
    const size = 0.075;
    const [w, h] = signSize(words, size);
    for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) k.rod([x, h, 0], [x, ROOM.height - y, 0], 0.02, DARK, { layer: 'wall' });
    k.box([w, h, 0.1], [0, 0, 0], color, { layer: 'wall' });
    k.text(words, [0, size * 3, 0.07], size, '#FFFFFF');
  },
  /** The register, with its conveyor belt along x. */
  checkout({ k, p, color, w = 3.6 }) {
    k.shadow(w, 1.5);
    k.box([w, TABLE - 0.12, 1.5], [0, 0, 0], color);
    k.box([w - 0.4, 0.7, 0.05], [0, 0.5, 0.76], lighter(color, 0.25));
    k.box([w + 0.1, 0.12, 1.6], [0, TABLE - 0.12, 0], METAL);
    k.box([w * 0.58, 0.05, 1.1], [-w * 0.18, TABLE, 0], DARK);
    for (let i = 0; i < 6; i += 1) k.box([0.03, 0.01, 1.08], [-w * 0.43 + i * w * 0.1, TABLE + 0.05, 0], STEEL, { r: 0 });
    for (const [x, c, h] of [[-1.25, p.c, 0.5], [-0.75, p.d, 0.34], [-0.25, p.b, 0.6]]) k.box([0.36, h, 0.34], [x, TABLE + 0.05, 0.1], c);
    k.at(w * 0.33, TABLE, 0, 0, () => {
      k.box([0.9, 0.3, 0.8], [0, 0, 0], DARK);
      k.box([0.75, 0.55, 0.1], [0, 0.36, -0.15], DARK, { tilt: [-0.2, 0, 0] });
      k.box([0.62, 0.4, 0.02], [0, 0.43, -0.085], SCREEN, { r: 0, layer: 'glow', tilt: [-0.2, 0, 0] });
      for (let row = 0; row < 3; row += 1) for (const x of [-0.2, 0, 0.2]) k.box([0.13, 0.04, 0.1], [x, 0.3, 0.02 + row * 0.13], row ? PAPER : p.a, { r: 0 });
    });
    k.rod([w / 2 - 0.1, TABLE, -0.6], [w / 2 - 0.1, 4, -0.6], 0.05, METAL);
    k.box([0.75, 0.75, 0.2], [w / 2 - 0.1, 3.9, -0.6], GOLD, { layer: 'glow' });
    k.text('1', [w / 2 - 0.1, 4.06, -0.48], 0.085, DARK);
  },
  shopping_cart({ k, color }) {
    k.shadow(1.2, 1.7);
    for (const x of [-0.5, 0.5]) for (const z of [-0.65, 0.65]) k.ball([0.13, 0.13, 0.13], [x, 0.13, z], DARK);
    k.box([1.2, 0.08, 1.65], [0, 0.4, 0], METAL);
    k.box([1.25, 0.08, 1.75], [0, 1, 0], METAL);
    for (const y of [1.2, 1.45, 1.7, 1.95]) {
      for (const x of [-0.62, 0.62]) k.rod([x, y, -0.87], [x, y, 0.87], 0.03, METAL);
      for (const z of [-0.87, 0.87]) k.rod([-0.62, y, z], [0.62, y, z], 0.03, METAL);
    }
    for (const x of [-0.62, 0, 0.62]) for (const z of [-0.87, 0.87]) k.rod([x, 1, z], [x, 1.95, z], 0.03, METAL);
    for (const x of [-0.55, 0.55]) k.rod([x, 0.4, -0.75], [x, 2.15, -1.1], 0.045, METAL);
    k.rod([-0.62, 2.15, -1.1], [0.62, 2.15, -1.1], 0.075, color);
    k.box([0.45, 0.65, 0.4], [-0.25, 1.08, 0.2], '#FFC93C');
    k.ball([0.25, 0.25, 0.25], [0.3, 1.33, 0.1], LEAF);
  },

  /* Office */
  /** Its user sits on the -z side and looks over it. The middle stays free to write. */
  office_desk({ k, p, color = p.wood, w = 4 }) {
    k.shadow(w, TABLE_DEPTH);
    for (const side of [-1, 1]) k.box([0.12, TABLE - 0.1, TABLE_DEPTH - 0.1], [side * (w / 2 - 0.1), 0, 0], METAL);
    k.box([w - 0.3, 1, 0.06], [0, 0.55, TABLE_DEPTH / 2 - 0.2], lighter(p.a, 0.35));
    k.box([w, 0.1, TABLE_DEPTH], [0, TABLE - 0.1, 0], color);
    monitor(k, [w / 2 - 0.8, TABLE, 0.25], p.a, Math.PI + 0.75);
    k.box([0.85, 0.05, 0.3], [w / 2 - 0.95, TABLE, -0.55], PAPER);
    // Folders in a stand, and a mug.
    k.box([1, 0.12, 0.6], [-w / 2 + 0.7, TABLE, 0.55], DARK);
    [p.a, p.b, p.c, p.d].forEach((c, i) => k.box([0.16, 0.75, 0.5], [-w / 2 + 0.38 + i * 0.21, TABLE + 0.1, 0.55], c, { r: 0.01 }));
    mug(k, [-w / 2 + 0.45, TABLE, -0.25], p.c);
  },
  swivel_chair({ k, color }) {
    k.shadow(1.3, 1.3);
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * TAU;
      k.rod([0, 0.2, 0], [Math.cos(angle) * 0.68, 0.13, Math.sin(angle) * 0.68], 0.055, DARK);
      k.ball([0.1, 0.1, 0.1], [Math.cos(angle) * 0.68, 0.1, Math.sin(angle) * 0.68], DARK);
    }
    k.rod([0, 0.2, 0], [0, SEAT - 0.15, 0], 0.08, METAL);
    k.box([1.45, 0.22, 1.6], [0, SEAT - 0.22, 0.12], color, { r: 0.09 });
    k.box([1.3, 1.5, 0.2], [0, SEAT + 0.25, -0.78], color, { r: 0.09 });
    for (const x of [-0.78, 0.78]) k.box([0.14, 0.1, 0.9], [x, 1.35, 0], DARK);
  },
  /** Stands along x. */
  glass_partition({ k, w = 2.8, h = 5.2 }) {
    k.box([w, 0.16, 0.16], [0, 0, 0], STEEL);
    k.box([w, 0.16, 0.16], [0, h, 0], STEEL);
    const panels = Math.round(w / 1.4);
    for (let i = 0; i <= panels; i += 1) k.box([0.12, h, 0.16], [-w / 2 + (i * w) / panels, 0, 0], STEEL);
    k.pane([w, h - 0.16, 0.03], [0, 0.16, 0], GLASS, 0.32);
    k.pane([w, 0.5, 0.035], [0, 2.2, 0], '#FFFFFF', 0.45);
  },
  /** (wall) */
  water_cooler({ k }) {
    k.shadow(1, 1, 0.52);
    k.box([1, 2.3, 1], [0, 0, 0.52], PAPER);
    k.box([0.7, 0.55, 0.05], [0, 1.35, 1.02], DARK);
    for (const [x, c] of [[-0.15, '#5FB4E8'], [0.15, RED]]) k.box([0.12, 0.14, 0.12], [x, 1.68, 1.07], c);
    k.cyl([0.2, 0.3, 0.15], [0, 2.3, 0.52], GLASS);
    k.cyl([0.4, 0.42, 1], [0, 2.42, 0.52], '#8FCBE8');
  },
  /** (wall) On a cabinet of its own. */
  printer({ k, p }) {
    k.shadow(1.5, 1.3, 0.67);
    k.box([1.5, SEAT, 1.3], [0, 0, 0.67], STEEL);
    for (const y of [0.1, 0.58]) {
      k.box([1.3, 0.42, 0.05], [0, y, 1.33], lighter(STEEL, 0.25));
      k.rod([-0.2, y + 0.28, 1.4], [0.2, y + 0.28, 1.4], 0.03, DARK);
    }
    k.box([1.3, 0.65, 1.05], [0, SEAT, 0.62], PAPER, { r: 0.07 });
    k.box([0.9, 0.12, 0.05], [0, SEAT + 0.2, 1.15], DARK);
    k.box([0.75, 0.03, 0.45], [0, SEAT + 0.2, 1.3], '#FFFFFF', { r: 0 });
    k.box([0.3, 0.14, 0.02], [0.4, SEAT + 0.44, 1.16], SCREEN, { r: 0, layer: 'glow' });
    k.ball([0.04, 0.04, 0.02], [-0.45, SEAT + 0.5, 1.16], p.d, { layer: 'glow' });
  },
  /** (wall) */
  chart({ k, p, dice, w = 2.4, h = 1.7 }) {
    k.box([w, h, 0.08], [0, 0, 0.05], PAPER, { layer: 'wall' });
    for (let i = 0; i < 5; i += 1) k.box([w * 0.11, h * dice.range(0.2, 0.7), 0.02], [(i - 2) * w * 0.17, h * 0.13, 0.1], p.accents[i], { r: 0 });
  },

  /* City */
  streetlight({ k, time, h = 7.2, reach = 1.5 }) {
    k.shadow(0.5, 0.5);
    k.cyl([0.2, 0.3, 0.55], [0, 0, 0], DARK);
    k.rod([0, 0.5, 0], [0, h, 0], 0.1, DARK);
    k.rod([0, h, 0], [0, h + 0.15, reach], 0.08, DARK);
    k.box([0.55, 0.2, 1.05], [0, h + 0.08, reach], DARK);
    const on = time !== 'day';
    k.box([0.42, 0.1, 0.85], [0, h - 0.02, reach], on ? LAMPLIGHT : PAPER, { layer: on ? 'glow' : 'solid' });
    if (!on) return;
    k.halo(2.2, [0, h - 0.05, reach + 0.55], LAMPLIGHT, time === 'night' ? 0.6 : 0.3);
    k.pool(4, [0, reach], LAMPLIGHT, time === 'night' ? 0.45 : 0.15, 0.06);
  },
  /** Hangs over the road from a pole. */
  traffic_light({ k, dice, arm = 2.4 }) {
    k.shadow(0.5, 0.5);
    k.cyl([0.2, 0.26, 0.4], [0, 0, 0], DARK);
    k.rod([0, 0.4, 0], [0, 6.2, 0], 0.11, DARK);
    k.rod([0, 6, 0], [arm, 6, 0], 0.08, DARK);
    const lit = dice.pick([0, 1, 2]);
    for (const [x, y] of [[arm, 4.4], [0, 3.6]]) {
      k.box([0.62, 1.65, 0.45], [x, y, 0.15], '#3A3346');
      [LEAF, GOLD, RED].forEach((c, i) => {
        const on = i === lit;
        k.dial(0.19, 0.05, [x, y + 0.3 + i * 0.52, 0.4], on ? c : darker(c, 0.6), { layer: on ? 'glow' : 'solid' });
        if (on) k.halo(0.7, [x, y + 0.3 + i * 0.52, 0.5], c, 0.5);
      });
    }
  },
  stop_sign({ k }) {
    k.shadow(0.3, 0.3);
    k.rod([0, 0, 0], [0, 4.2, 0], 0.07, METAL);
    const octagon = (radius, thick, z, color) => k.cyl([radius, radius, thick], [0, 4 - thick / 2, z], color, { tilt: [Math.PI / 2, Math.PI / 8, 0], sides: 8 });
    octagon(0.95, 0.08, 0.1, PAPER);
    octagon(0.85, 0.1, 0.105, RED, 0);
    k.text('STOP', [0, 3.79, 0.17], 0.085, '#FFFFFF');
  },
  fire_hydrant({ k, color = RED }) {
    k.shadow(0.8, 0.8);
    k.cyl([0.4, 0.4, 0.15], [0, 0, 0], color);
    k.cyl([0.3, 0.3, 1.05], [0, 0.15, 0], color);
    k.cyl([0.36, 0.36, 0.1], [0, 1.15, 0], color);
    k.ball([0.32, 0.26, 0.32], [0, 1.25, 0], color);
    k.rod([-0.48, 0.8, 0], [0.48, 0.8, 0], 0.14, GOLD);
  },
  /** (wall) A bench under a roof, with its sign. */
  bus_stop({ k, p, color }) {
    for (const x of [-1.9, 1.9]) k.rod([x, 0, 0.1], [x, 4.8, 0.1], 0.09, DARK);
    k.box([4.4, 0.16, 2], [0, 4.8, 0.85], color);
    k.pane([3.7, 3.4, 0.03], [0, 1, 0.08], GLASS, 0.32);
    shine(k, 3.7, 3.4, [0, 1, 0.1], 0.4);
    PROPS.bench({ k, p, w: 2.8 });
    k.rod([2.5, 0, 0.3], [2.5, 5, 0.3], 0.07, METAL);
    const size = 0.07;
    const [w, h] = signSize('BUS', size);
    k.box([w, h, 0.08], [2.5, 4.3, 0.36], '#3E7BD6');
    k.text('BUS', [2.5, 4.3 + size * 3, 0.42], size, '#FFFFFF');
  },
  tree({ k, dice, size = 1, color }) {
    const s = size * dice.range(0.92, 1.12);
    const leaf = color ?? dice.colors.pick(['#6CC07A', '#7DCB6F', '#5DB58A']);
    k.shadow(1, 1);
    k.cyl([0.3 * s, 0.42 * s, 3.2 * s], [0, 0, 0], '#A9745B');
    for (const [x, y, z, r] of [[0, 5.2, 0, 1.8], [-1.3, 4.2, 0.15, 1.25], [1.3, 4.4, 0.15, 1.3]]) k.ball([r * s, r * s * 0.9, r * s], [x * s, y * s, z * s], leaf);
  },
  bush({ k, dice, color = '#6CC07A' }) {
    k.shadow(1.8, 1);
    for (const [x, r] of [[-0.7, 0.62], [0.7, 0.6], [0, 0.82]]) k.ball([r, r * 0.9, r], [x, r * 0.62, x ? 0 : 0.1], color);
    if (dice.chance(0.5)) for (const [x, y, z] of [[-0.6, 0.75, 0.52], [0.05, 0.9, 0.82], [0.65, 0.65, 0.5]]) k.ball([0.12, 0.12, 0.12], [x, y, z], '#FF8FB1');
  },
  /** Runs along x from the origin. */
  picket_fence({ k, w = 8, color = '#F7F3EA' }) {
    for (const y of [0.4, 1.05]) k.box([w, 0.15, 0.07], [w / 2, y, -0.07], color);
    const count = Math.round(w / 0.55);
    for (let i = 0; i <= count; i += 1) {
      const x = (i * w) / count;
      k.box([0.32, 1.35, 0.09], [x, 0, 0], color, { r: 0.01 });
      k.cyl([0, 0.21, 0.24], [x, 1.35, 0], color, { sides: 4, tilt: [0, Math.PI / 4, 0] });
    }
  },
  mailbox({ k, color }) {
    k.shadow(0.5, 0.5);
    k.box([0.2, 1.75, 0.2], [0, 0, 0], '#C98B54');
    k.box([0.66, 0.42, 1.1], [0, 1.75, 0], color);
    k.cyl([0.33, 0.33, 1.1], [0, 1.62, 0], color, { tilt: [Math.PI / 2, 0, 0] });
    k.box([0.07, 0.48, 0.07], [0.38, 2, 0.15], RED);
    k.box([0.07, 0.2, 0.32], [0.38, 2.4, 0.03], RED);
  },

  /* Restaurant */
  /** (wall) With an espresso machine and a case of pastries. */
  cafe_counter({ k, p, color, w = 5.6 }) {
    const d = TABLE_DEPTH;
    k.shadow(w, d, d / 2);
    k.box([w, TABLE - 0.14, d - 0.15], [0, 0, d / 2], color);
    const panels = Math.round(w / 0.75);
    for (let i = 0; i < panels; i += 1) k.box([w / panels - 0.16, 1.25, 0.05], [(i - (panels - 1) / 2) * (w / panels), 0.18, d - 0.06], lighter(color, 0.2));
    k.box([w + 0.15, 0.14, d + 0.1], [0, TABLE - 0.14, d / 2], p.wood);
    k.at(w * 0.27, TABLE, 1, 0, () => {
      k.box([1.7, 0.16, 1], [0, 0, 0], STEEL);
      k.box([1.7, 1, 0.5], [0, 0.14, -0.25], METAL, { r: 0.08 });
      k.box([1.7, 0.4, 1], [0, 0.85, 0], METAL, { r: 0.1 });
      k.box([1.5, 0.16, 0.04], [0, 0.98, 0.5], p.a);
      for (const x of [-0.42, 0.42]) {
        k.cyl([0.14, 0.12, 0.16], [x, 0.7, 0.25], DARK);
        k.rod([x, 0.76, 0.3], [x, 0.74, 0.72], 0.045, DARK);
        mug(k, [x, 0.17, 0.25], PAPER);
      }
      k.rod([0.72, 0.85, 0.4], [0.8, 0.35, 0.45], 0.03, STEEL);
      for (const x of [-0.5, -0.15, 0.2]) k.cyl([0.13, 0.11, 0.2], [x, 1.25, 0], PAPER, { sides: 12 });
    });
    k.at(-w * 0.2, TABLE, 1.05, 0, () => {
      k.box([2.2, 0.12, 1.3], [0, 0, 0], p.wood);
      for (const y of [0.12, 0.62]) {
        k.box([2.1, 0.04, 1.1], [0, y, 0], PAPER);
        for (let i = 0; i < 5; i += 1) {
          const x = (i - 2) * 0.4;
          if (i % 2) {
            k.cyl([0.13, 0.1, 0.16], [x, y + 0.04, 0.25], '#C98B54', { sides: 10 });
            k.ball([0.16, 0.12, 0.16], [x, y + 0.22, 0.25], p.c);
          } else k.ball([0.18, 0.11, 0.15], [x, y + 0.14, 0.25], '#E0A05A');
        }
      }
      k.pane([2.15, 1.05, 1.2], [0, 0.12, 0], GLASS, 0.2);
      shine(k, 2.15, 1.05, [0, 0.12, 0.62], 0.5);
      for (const x of [-1.07, 1.07]) k.rod([x, 0.1, 0.6], [x, 1.2, 0.6], 0.035, METAL);
      k.box([2.25, 0.1, 1.3], [0, 1.17, 0], p.wood);
    });
  },
  /** (wall) A padded bench along the wall, with a table in front. */
  booth({ k, p, color, w = 3.4 }) {
    k.shadow(w, SEAT_DEPTH, SEAT_DEPTH / 2);
    k.box([w, 0.82, SEAT_DEPTH - 0.1], [0, 0, SEAT_DEPTH / 2], darker(color, 0.15));
    k.box([w, 0.3, SEAT_DEPTH - 0.4], [0, SEAT - 0.3, 1.1], color, { r: 0.1 });
    for (let i = 0; i < 4; i += 1) k.box([w / 4, 1.75, 0.45], [(i - 1.5) * (w / 4), SEAT - 0.1, 0.24], color, { r: 0.13 });
    k.at(0, 0, SEAT_DEPTH + 0.2 + TABLE_DEPTH / 2, 0, () => {
      k.shadow(1.1, 1.1);
      k.cyl([0.5, 0.6, 0.1], [0, 0, 0], DARK);
      k.cyl([0.1, 0.1, TABLE - 0.18], [0, 0.08, 0], METAL);
      k.box([w - 0.5, 0.1, TABLE_DEPTH], [0, TABLE - 0.1, 0], p.wood);
      k.cyl([0.1, 0.1, 0.45], [0.95, TABLE, 0.3], RED, { sides: 10 });
      k.cyl([0.1, 0.1, 0.45], [1.22, TABLE, 0.3], GOLD, { sides: 10 });
      k.cyl([0.35, 0.28, 0.06], [-0.9, TABLE, 0.2], PAPER);
      k.ball([0.24, 0.14, 0.24], [-0.9, TABLE + 0.14, 0.2], '#E0A05A');
    });
  },

  /* Hospital */
  /** (wall) Along the wall like the other bed, with its head at -x, raised rails and wheels. */
  hospital_bed({ k, p, color }) {
    const [l, w] = [5.6, 3];
    k.shadow(l, w, w / 2);
    for (const x of [-l / 2 + 0.5, l / 2 - 0.5]) for (const z of [0.3, w - 0.3]) {
      k.rod([x, 0.15, z], [x, 0.5, z], 0.07, METAL);
      k.ball([0.15, 0.15, 0.15], [x, 0.15, z], DARK);
    }
    k.box([l - 0.2, 0.2, w - 0.1], [0, 0.45, w / 2], METAL);
    k.box([l - 0.3, 0.46, w - 0.14], [0, SEAT - 0.46, w / 2], '#DCEAF5', { r: 0.13 });
    k.box([0.16, 2.1, w], [-l / 2 + 0.08, 0.4, w / 2], PAPER, { r: 0.07 });
    k.box([0.16, 1.15, w], [l / 2 - 0.08, 0.4, w / 2], PAPER, { r: 0.07 });
    k.box([0.95, 0.24, 1.6], [-l / 2 + 0.8, SEAT, w / 2], '#FFFFFF', { r: 0.11 });
    k.box([1.2, 0.26, w], [l / 2 - 0.8, SEAT - 0.03, w / 2], color, { r: 0.1 });
    // Rails: low in front, so that whoever lies there stays in view.
    for (const [z, y] of [[0.08, 1.75], [w - 0.02, 1.3]]) {
      k.rod([-1.5, y, z], [1, y, z], 0.05, p.b);
      for (const x of [-1.5, -0.25, 1]) k.rod([x, 0.6, z], [x, y, z], 0.04, METAL);
    }
  },
  iv_stand({ k }) {
    k.shadow(0.9, 0.9);
    for (let i = 0; i < 5; i += 1) k.rod([0, 0.22, 0], [Math.cos((i / 5) * TAU) * 0.45, 0.07, Math.sin((i / 5) * TAU) * 0.45], 0.04, METAL);
    k.rod([0, 0.1, 0], [0, 4.5, 0], 0.045, METAL);
    k.rod([-0.38, 4.5, 0], [0.38, 4.5, 0], 0.04, METAL);
    k.box([0.5, 0.8, 0.18], [0.3, 3.6, 0], '#A8DCF0', { r: 0.07 });
    k.rod([0.3, 3.6, 0], [0.1, 2.2, 0.08], 0.02, '#6FB4D6');
  },
  heart_monitor({ k }) {
    k.shadow(0.9, 0.9);
    k.cyl([0.42, 0.48, 0.12], [0, 0, 0], DARK);
    k.rod([0, 0.1, 0], [0, 2.5, 0], 0.07, METAL);
    k.box([1.45, 1.15, 0.38], [0, 2.5, 0], PAPER, { r: 0.07 });
    k.box([1.22, 0.78, 0.02], [0, 2.74, 0.2], '#2F4858', { r: 0 });
    const beat = [[-0.55, 0], [-0.25, 0], [-0.14, 0.25], [0, -0.2], [0.12, 0.1], [0.22, 0], [0.55, 0]];
    for (let i = 1; i < beat.length; i += 1) k.rod([beat[i - 1][0], 3.1 + beat[i - 1][1], 0.225], [beat[i][0], 3.1 + beat[i][1], 0.225], 0.022, '#6BF08F', { layer: 'glow' });
    for (const [x, c] of [[-0.4, RED], [-0.2, GOLD], [0, LEAF]]) k.ball([0.05, 0.05, 0.03], [x, 2.62, 0.2], c);
  },
  medicine_cart({ k, p, color }) {
    k.shadow(1.6, 1.1);
    for (const x of [-0.65, 0.65]) for (const z of [-0.4, 0.4]) k.ball([0.12, 0.12, 0.12], [x, 0.12, z], DARK);
    k.box([1.6, 1.4, 1.1], [0, 0.22, 0], PAPER);
    for (let i = 0; i < 3; i += 1) {
      k.box([1.42, 0.38, 0.05], [0, 0.3 + i * 0.44, 0.56], lighter(color, 0.3));
      k.rod([-0.25, 0.53 + i * 0.44, 0.63], [0.25, 0.53 + i * 0.44, 0.63], 0.03, METAL);
    }
    k.box([1.7, 0.12, 1.2], [0, TABLE - 0.12, 0], METAL);
    for (const [x, c] of [[-0.55, RED], [-0.22, '#5FB4E8'], [0.1, '#FFC93C']]) {
      k.cyl([0.13, 0.13, 0.34], [x, TABLE, 0.1], c, { sides: 12 });
      k.cyl([0.14, 0.14, 0.1], [x, TABLE + 0.34, 0.1], PAPER, { sides: 12 });
    }
    k.box([0.5, 0.25, 0.4], [0.5, TABLE, 0], p.b);
  },
  /** Hangs from a rail along x. */
  privacy_curtain({ k, color, w = 2.8 }) {
    for (const x of [-w / 2, w / 2]) k.rod([x, 0, 0], [x, 5.4, 0], 0.05, METAL);
    k.rod([-w / 2, 5.4, 0], [w / 2, 5.4, 0], 0.05, METAL);
    for (let x = -w / 2 + 0.2, i = 0; x < w / 2; x += 0.27, i += 1) k.cyl([0.15, 0.17, 4.6], [x, 0.7, (i % 2) * 0.07], i % 2 ? lighter(color, 0.45) : lighter(color, 0.3), { sides: 10 });
  },
  /** (wall) */
  red_cross({ k }) {
    k.box([1.4, 1.4, 0.1], [0, 0, 0.06], '#F7F4EE', { layer: 'wall' });
    k.box([0.3, 0.95, 0.03], [0, 0.22, 0.12], RED, { r: 0 });
    k.box([0.95, 0.3, 0.03], [0, 0.55, 0.12], RED, { r: 0 });
  },

  /* Gym */
  /** Runs along z. Its bar is over the -z end. */
  bench_press({ k, p, color }) {
    k.shadow(1.8, 3.4);
    for (const z of [-1.3, 1.2]) {
      k.box([1, 0.1, 0.16], [0, 0, z], DARK);
      k.box([0.16, SEAT - 0.25, 0.16], [0, 0.05, z], DARK);
    }
    k.box([1.05, 0.26, 3.2], [0, SEAT - 0.26, 0], color, { r: 0.1 });
    for (const x of [-0.85, 0.85]) {
      k.box([0.14, 2.6, 0.14], [x, 0, -1.5], STEEL);
      k.box([0.16, 0.14, 0.34], [x, 2.55, -1.4], STEEL);
    }
    k.at(0, 2.78, -1.4, 0, () => PROPS.barbell({ k, p }));
  },
  barbell({ k, p, w = 3.4 }) {
    k.rod([-w / 2, 0, 0], [w / 2, 0, 0], 0.05, METAL);
    const tilt = [0, 0, Math.PI / 2];
    for (const side of [-1, 1]) {
      k.cyl([0.55, 0.55, 0.14], [side * (w / 2 - 0.35), -0.07, 0], p.b, { tilt, sides: 24 });
      k.cyl([0.4, 0.4, 0.14], [side * (w / 2 - 0.18), -0.07, 0], p.a, { tilt, sides: 24 });
    }
  },
  /** (wall) */
  barbell_rack({ k, p }) {
    k.shadow(3, 1.4, 0.7);
    for (const x of [-1.1, 1.1]) {
      k.box([0.16, 4.2, 0.16], [x, 0, 0.3], DARK);
      k.box([0.16, 0.12, 1.4], [x, 0, 0.7], DARK);
      for (const y of [1, 2.2, 3.4]) k.box([0.14, 0.14, 0.4], [x, y, 0.5], DARK);
    }
    for (const y of [1.2, 2.4, 3.6]) k.at(0, y, 0.55, 0, () => PROPS.barbell({ k, p, w: 3 }));
  },
  /** (wall) */
  dumbbell_rack({ k, p, w = 3.8 }) {
    k.shadow(w, 1.3, 0.66);
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) k.box([0.16, 1.9, 1.2], [x, 0, 0.66], DARK);
    for (const [row, [y, z]] of [[0.5, 0.9], [1.25, 0.65], [1.9, 0.4]].entries()) {
      k.box([w, 0.1, 0.55], [0, y, z], STEEL);
      for (let x = -w / 2 + 0.5; x < w / 2 - 0.3; x += 0.62) {
        k.rod([x, y + 0.25, z - 0.2], [x, y + 0.25, z + 0.2], 0.05, METAL);
        for (const dz of [-0.2, 0.2]) k.dial(0.17, 0.16, [x, y + 0.25, z + dz], p.accents[row]);
      }
    }
  },
  gym_mat({ k, color, w = 2.2, d = 3.6 }) {
    k.box([w, 0.07, d], [0, 0, 0], color, { r: 0.02 });
    k.box([w - 0.4, 0.01, 0.1], [0, 0.07, d / 2 - 0.3], lighter(color, 0.4), { r: 0 });
    k.box([w - 0.4, 0.01, 0.1], [0, 0.07, -d / 2 + 0.3], lighter(color, 0.4), { r: 0 });
  },

  /* Cinema */
  /** (wall) */
  cinema_screen({ k, time, dice, w = 9.6, h = 4 }) {
    k.box([w + 0.5, h + 0.5, 0.14], [0, -0.25, 0.08], '#3A2E5C', { layer: 'wall' });
    const sky = SKIES[time];
    k.fade([[-w / 2, 0, 0.17], [w / 2, 0, 0.17], [w / 2, h, 0.17], [-w / 2, h, 0.17]], lighter(sky.low, 0.15), sky.top, 'glow');
    // The film: a sun over some hills, with a rocket.
    const glow = { layer: 'glow' };
    k.ball([0.6, 0.6, 0.005], [w * dice.pick([-0.3, 0.3]), h * 0.68, 0.18], GOLD, glow);
    for (const [x, half, tall] of [[0.16, 0.2, 0.42], [0.3, 0.17, 0.32], [-0.26, 0.2, 0.3]]) {
      const hill = new THREE.Shape([[x - half, 0], [x + half, 0], [x, tall]].map(([at, up]) => new THREE.Vector2(at * w, up * h)));
      k.push('glow', new THREE.ShapeGeometry(hill), new THREE.Matrix4().setPosition(0, 0, 0.185), x === 0.3 ? darker(sky.hill, 0.1) : sky.hill);
    }
    k.box([w, h * 0.17, 0.01], [0, 0, 0.2], sky.tree, { ...glow, r: 0 });
    k.at(-w * 0.1, h * 0.34, 0.2, 0, () => {
      k.ball([0.28, 0.75, 0.01], [0, 0.6, 0], '#FFFFFF', { layer: 'glow' });
      k.ball([0.13, 0.13, 0.01], [0, 0.75, 0.01], SCREEN, glow);
      for (const x of [-0.25, 0.25]) k.box([0.2, 0.35, 0.01], [x, 0, 0], RED, { ...glow, r: 0 });
      k.ball([0.13, 0.3, 0.01], [0, -0.25, 0], '#FF9F45', glow);
    });
    k.halo(w * 0.75, [0, h / 2, 0.6], '#CFE6FF', 0.16);
    for (const side of [-1, 1]) for (let i = 0; i < 4; i += 1) k.cyl([0.17, 0.2, h + 1.9], [side * (w / 2 + 0.38 + i * 0.27), -1.2, 0.3 + (i % 2) * 0.08], i % 2 ? '#B8323A' : RED, { sides: 10, layer: 'wall' });
  },
  /** A row of red seats on a step `rise` high. */
  theater_row({ k, count = 3, rise = 0, color = '#CC6B74' }) {
    const wide = 1.55;
    const w = count * wide + 0.2;
    k.shadow(w, 2.3);
    if (rise) k.box([w + 0.1, rise, 2.4], [0, 0, 0], '#5B4A7C');
    k.at(0, rise, 0, 0, () => {
      for (let i = 0; i < count; i += 1) {
        const x = (i - (count - 1) / 2) * wide;
        k.box([1.2, 0.6, 1.3], [x, 0.2, 0.05], darker(color, 0.25));
        k.box([1.25, 0.3, 1.5], [x, SEAT - 0.3, 0.17], color, { r: 0.12 });
        k.box([1.3, 1.8, 0.35], [x, SEAT - 0.25, -0.75], color, { r: 0.15 });
      }
      for (let i = 0; i <= count; i += 1) {
        const x = (i - count / 2) * wide;
        k.box([0.2, 1.35, 1.5], [x, 0, 0], DARK, { r: 0.07 });
      }
    });
  },
  /** Small lights along the floor, `w` long on x. */
  aisle_lights({ k, w = 6 }) {
    k.box([w, 0.05, 0.1], [0, 0, 0], DARK, { r: 0.01 });
    for (let x = -w / 2 + 0.25; x < w / 2; x += 0.6) {
      k.ball([0.08, 0.06, 0.08], [x, 0.07, 0], GOLD, { layer: 'glow' });
      k.pool(0.5, [x, 0], LAMPLIGHT, 0.5);
    }
  },

  /* Railway */
  /** With an arm `w` long towards +x, lifted by `angle`. */
  crossing_gate({ k, w = 4.6, angle = 0 }) {
    k.shadow(0.8, 0.8);
    k.box([0.7, 1.5, 0.7], [0, 0, 0], STEEL);
    k.box([0.5, 0.6, 0.5], [0, 1.4, 0.1], DARK);
    k.within(new THREE.Matrix4().makeRotationZ(angle).setPosition(0, 1.75, 0.42), () => {
      const parts = 8;
      for (let i = 0; i < parts; i += 1) k.box([w / parts, 0.26, 0.1], [((i + 0.5) * w) / parts, -0.13, 0], i % 2 ? PAPER : RED, { r: 0 });
      k.box([0.9, 0.45, 0.2], [-0.5, -0.22, 0], DARK);
      for (const at of [0.35, 0.68, 0.98]) k.ball([0.09, 0.09, 0.09], [at * w, 0.2, 0], RED, { layer: 'glow' });
    });
  },
  /** The X, with two red lights that take turns to blink. */
  crossing_signal({ k, blink }) {
    k.shadow(0.5, 0.5);
    k.cyl([0.24, 0.3, 0.4], [0, 0, 0], STEEL);
    k.rod([0, 0.4, 0], [0, 5.9, 0], 0.1, METAL);
    for (const turn of [Math.PI / 4, -Math.PI / 4]) k.box([2.5, 0.46, 0.07], [0, 4.97, turn > 0 ? 0.14 : 0.2], '#FFFFFF', { r: 0.01, tilt: [0, 0, turn] });
    k.box([1.7, 0.16, 0.14], [0, 3.55, 0.1], DARK);
    [-0.65, 0.65].forEach((x, i) => {
      k.dial(0.42, 0.1, [x, 3.63, 0.2], DARK);
      k.dial(0.25, 0.1, [x, 3.63, 0.24], '#8C3A48');
      blink[i].within(k.matrix, () => {
        blink[i].dial(0.27, 0.1, [x, 3.63, 0.26], '#FF3B3B', { layer: 'glow' });
        blink[i].halo(1, [x, 3.63, 0.4], '#FF4A4A', 0.6);
      });
    });
  },
  utility_pole({ k }) {
    k.shadow(0.5, 0.5);
    k.cyl([0.16, 0.22, 10], [0, 0, 0], '#9C7250');
    for (const y of [9.3, 8.5]) {
      k.box([3, 0.18, 0.18], [0, y, 0], '#8A6247');
      for (const x of [-1.3, -0.6, 0.6, 1.3]) k.cyl([0.07, 0.09, 0.22], [x, y + 0.18, 0], '#8FCBE8');
    }
  },
};

export const PROP_TYPES = Object.keys(PROPS);

/** Props that come in a color of their own, like wood. Accents go to all the others. */
const OWN_COLOR = new Set([
  'trash_can', 'bookshelf', 'bench', 'chair', 'side_table', 'coffee_table', 'tv_stand', 'coffee_maker', 'fridge',
  'dining_table', 'nightstand', 'study_desk', 'wardrobe', 'garage_door', 'workbench', 'tool_chest', 'shop_lamp',
  'teacher_desk', 'student_desk', 'produce_bins', 'office_desk', 'fire_hydrant', 'tree', 'bush', 'picket_fence', 'theater_row',
]);

/* ------------------------------ Rooms and doors --------------------------- */

/** A crescent moon facing +z. */
function crescent(k, radius, [x, y, z]) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0.5, TAU - 0.5, false);
  shape.absarc(radius * 0.55, 0, radius * 0.58, TAU - 1, 1, true);
  const matrix = new THREE.Matrix4().makeRotationZ(0.5).setPosition(x, y, z);
  k.push('glow', new THREE.ShapeGeometry(shape, 24), matrix, '#FFF3C4');
}

/** What shows outside the windows of a room: trees, rooftops and clouds, or the moon and stars. */
function buildOutside({ k, diceFor, time, sky }, windows) {
  const dice = diceFor('outside');
  const stars = diceFor('outside at night');
  const glow = { r: 0, layer: 'glow' };
  const far = ROOM.back - 7;
  k.fade([[-24, -1, far], [24, -1, far], [24, 11, far], [-24, 11, far]], sky.low, sky.top, 'glow');
  for (let i = 0; i < 12; i += 1) {
    const x = (i - 5.5) * 3 + dice.range(-0.5, 0.5);
    const h = dice.range(3, 4.1);
    if (i % 2) {
      k.box([2.3, h, 1], [x, 0, far + 1.5], sky.wall, glow);
      k.cyl([0, 1.8, 1.1], [x, h, far + 1.5], sky.roof, { ...glow, sides: 4, tilt: [0, Math.PI / 4, 0] });
      k.box([0.5, 0.6, 0.1], [x, h - 1, far + 2.05], time === 'day' ? '#8FC6DE' : GOLD, glow);
    } else {
      k.box([0.35, 3, 0.35], [x, 0, far + 2], darker(sky.tree, 0.3), glow);
      k.ball([1.15, 1.35, 0.6], [x, h + 0.2, far + 2], sky.tree, glow);
      k.ball([0.8, 0.9, 0.5], [x + 0.6, h - 0.5, far + 2.1], darker(sky.tree, 0.1), glow);
    }
  }
  windows.forEach(({ x, y, h }, i) => {
    // Seen from the camera, this far out is behind the window.
    const at = x * 1.38 + (i % 2 ? -0.5 : 0.5);
    const top = 2.1 + (y + h - 2.1) * 1.38;
    if (time === 'night') {
      if (!i) crescent(k, 0.5, [at, top - 0.9, far + 0.4]);
      for (let j = 0; j < 9; j += 1) {
        const r = stars.range(0.03, 0.06);
        k.ball([r, r, 0.02], [at + stars.range(-2.4, 2.4), top - stars.range(0.1, 2), far + 0.3], '#FFFFFF', glow);
      }
    } else for (const [dx, dy, r] of [[0, 0, 0.5], [-0.55, -0.1, 0.34], [0.55, -0.08, 0.38]]) k.ball([r * 1.2, r * 0.8, 0.05], [at + dx, top - 0.9 + dy, far + 0.4], sky.cloud, glow);
  });
}

/** What shows behind an open door: a short hallway with a picture and a lamp. */
function buildHallway(k, p, x, y = 0) {
  const w = DOOR.width + 1.3;
  const [front, back] = [ROOM.back - ROOM.thick, ROOM.back - 3.8];
  const h = 5.5;
  const color = mix(p.wall, '#6A5A8C', 0.25);
  const wall = { r: 0, layer: 'wall' };
  const middle = (front + back) / 2;
  k.at(x, y, 0, 0, () => {
    k.flat([w, front - back + ROOM.thick], [0, middle + ROOM.thick / 2], darker(p.floor, 0.12), 2);
    k.box([w, h, 0.1], [0, 0, back], color, wall);
    for (const side of [-1, 1]) k.box([0.1, h, front - back], [side * w / 2, 0, middle], darker(color, 0.12), wall);
    k.box([w, 0.1, front - back], [0, h, middle], darker(color, 0.2), wall);
    k.box([w, 0.28, 0.06], [0, 0, back + 0.08], p.trim, { layer: 'wall', r: 0 });
    k.at(0.35, 2.5, back + 0.05, 0, () => {
      k.box([1.1, 1.3, 0.08], [0, 0, 0.04], DARK, { layer: 'wall' });
      k.box([0.9, 1.1, 0.02], [0, 0.1, 0.09], p.c, wall);
    });
    k.ball([0.3, 0.14, 0.3], [0, h - 0.1, middle], LAMPLIGHT, { layer: 'glow' });
  });
}

/**
 * A door that fills its opening in the back wall. Its hinges are on the inner edge of the
 * left jamb, and it swings away from whoever stands in front of it. Everything turns
 * around the hinge, with +z pointing away from the camera and the leaf along -x.
 */
function buildDoor(c, materials, { x = ROOM.door, y = 0, style = 'panel', color = c.p.a } = {}) {
  const { k, p } = c;
  const { width: w, height: h } = DOOR;
  const thick = 0.12;
  const left = x - w / 2;
  const trim = { layer: 'wall', r: 0.03 };
  for (const side of [-1, 1]) k.box([0.2, h + 0.2, 0.12], [x + side * (w / 2 + 0.1), y, ROOM.back + 0.05], p.trim, trim);
  k.box([w, 0.2, 0.12], [x, y + h, ROOM.back + 0.05], p.trim, trim);
  buildHallway(k, p, x, y);

  const leaf = new Kit();
  const flat = { layer: 'wall', r: 0 };
  leaf.box([w - 0.04, h - 0.05, thick], [-w / 2, 0.03, -thick / 2], color, { layer: 'wall', r: 0.02 });
  const inset = (width, height, at, bottom, paint) => leaf.box([width, height, thick + 0.04], [at, bottom, -thick / 2], paint, flat);
  if (style === 'glass') {
    inset(w - 0.7, 2.6, -w / 2, 1.75, GLASS);
    inset(w - 0.7, 0.85, -w / 2, 0.35, darker(color, 0.15));
  } else if (style === 'school') {
    inset(0.6, 1.9, -0.65, 2.4, GLASS);
    inset(w - 0.5, 0.5, -w / 2, 0.2, METAL);
  } else for (const side of [0.29, 0.71]) {
    inset(0.75, 1.9, -w * side, 2.5, lighter(color, 0.2));
    inset(0.75, 1.5, -w * side, 0.45, lighter(color, 0.2));
  }
  // Hinge plates, and the lock's plate on both faces. All of it is on the leaf, so it swings along.
  for (const at of [0.6, 2.4, 4.2]) leaf.box([0.14, 0.34, 0.03], [-0.12, at, -thick - 0.01], METAL, { layer: 'wall', r: 0.01 });
  const grip = DOOR_ACTION.handleY * RIG.scale;
  for (const z of [-thick - 0.02, 0.02]) {
    leaf.box([0.2, 0.86, 0.03], [-DOOR.handle, grip - 0.5, z], lighter(METAL, 0.25), { layer: 'wall', r: 0.01 });
    leaf.dial(0.035, 0.04, [-DOOR.handle, grip - 0.32, z], DARK, { layer: 'wall', sides: 10 });
  }

  const lever = new Kit();
  lever.rod([0, 0, 0], [0, 0, DOOR.grip - thick], 0.035, METAL, { layer: 'wall' });
  lever.rod([-0.02, 0, 0], [0.3, 0, 0], 0.04, METAL, { layer: 'wall' });

  const object = new THREE.Group();
  object.position.set(left, y, ROOM.back - 0.05 - thick);
  object.rotation.y = Math.PI;
  const pivot = new THREE.Group();
  pivot.name = 'doorPivot';
  const handle = lever.bake(materials);
  handle.position.set(-DOOR.handle, grip, -DOOR.grip);
  pivot.add(leaf.bake(materials), handle);
  object.add(pivot);
  return { object, pivot, handle };
}

/**
 * Four-square walls with a ceiling with a trim, and a door on the left
 * of the back wall. `windows` are [{ x, y, w, h, curtains }], also in the back wall,
 * and `opening` is [from, to, top] of a hole in it that reaches the floor.
 */
function buildRoom(c, { lines = 'planks', panel, tiled = false, windows = [], opening, door = {}, sunlit = true } = {}) {
  const { k, p, place, setDoor } = c;
  const { left, right, back, front, height, overlap, door: doorX } = ROOM;
  const width = right - left;
  const depth = front - back + overlap;
  const start = left - overlap;
  const doorway = [doorX - DOOR.width / 2, doorX + DOOR.width / 2];
  const flat = { r: 0, layer: 'wall' };

  k.at(start, 0, back, 0, () => k.wall(width + 2 * overlap, height, p.wall, {
    door: [doorway[0] - start, doorway[1] - start, DOOR.height],
    windows: [
      ...windows.map(({ x, y, w, h }) => [x - w / 2 - start, x + w / 2 - start, y, y + h]),
      ...(opening ? [[opening[0] - start, opening[1] - start, 0.005, opening[2]]] : []),
    ],
  }));
  // The side walls are about 6% darker than the back wall, so the corners have depth.
  const shade = (color) => `#${new THREE.Color(color).multiplyScalar(0.94 ** 2.2).getHexString()}`;
  const side = shade(p.wall);
  k.at(left, 0, front, Math.PI / 2, () => k.wall(depth, height, side));
  k.at(right, 0, back - overlap, -Math.PI / 2, () => k.wall(depth, height, side));
  k.box([width + 0.7, 0.3, depth + 0.35], [0, height, (front + back) / 2], lighter(p.wall, 0.55), { ...flat });

  // Strips along the walls, which leave the doorway free.
  const strip = (h, d, y, color, doors) => {
    const end = doorway[1] + 0.2;
    const beside = opening ? [[end, opening[0]], [opening[1], right]] : [[end, right]];
    const parts = doors ? [[left, doorway[0] - 0.2], ...beside] : [[left, right]];
    for (const [from, to] of parts) k.box([to - from, h, d], [(from + to) / 2, y, back + d / 2], color, flat);
    for (const edge of [-1, 1]) k.box([d, h, front - back], [edge * (right - d / 2), y, (front + back) / 2], color === panel ? shade(color) : color, flat);
  };
  if (panel) {
    strip(1.5, 0.03, 0, panel, true);
    strip(0.1, 0.07, 1.5, p.trim, true);
  }
  strip(0.3, 0.08, 0, p.trim, true);
  strip(0.28, 0.2, height - 0.28, p.trim, false);
  strip(0.14, 0.1, height - 0.45, p.trim, false);
  for (const x of [left, right]) k.rod([x, 0, back], [x, height, back], 0.03, darker(p.wall, 0.16), { layer: 'wall', sides: 6 });

  const tint = darker(p.wall, 0.14);
  if (tiled) {
    const free = (x, y) => (x < doorway[0] || x > doorway[1] || y > DOOR.height)
      && windows.every((hole) => Math.abs(x - hole.x) > hole.w / 2 || y < hole.y || y > hole.y + hole.h);
    for (let y = 0.3; y < 5; y += 0.75) for (let x = left; x < right; x += 0.75) {
      if (scatter(x, y) > 0.72 && [0.01, 0.37, 0.74].every((along) => [0.01, 0.37, 0.74].every((up) => free(x + along, y + up)))) {
        k.box([0.75, 0.75, 0.004], [x + 0.375, y, back + 0.002], scatter(y, x) > 0.5 ? lighter(p.wall, 0.22) : darker(p.wall, 0.07), flat);
      }
      if ([0.01, 0.375, 0.74].every((along) => free(x + along, y + 0.01))) k.box([0.75, 0.025, 0.01], [x + 0.375, y, back + 0.005], tint, flat);
      if ([0.01, 0.37, 0.74].every((up) => free(x + 0.01, y + up))) k.box([0.025, 0.75, 0.01], [x, y, back + 0.005], tint, flat);
    }
    k.box([right - doorway[1] - 0.2, 0.12, 0.05], [(right + doorway[1] + 0.2) / 2, 5.5, back + 0.02], p.a, flat);
  }

  // Every plank and tile is a little different, and the gaps between them are dark.
  const line = darker(p.floor, 0.26);
  const tone = (x, z) => {
    const value = scatter(x, z, 3);
    return value < 0.5 ? darker(p.floor, (0.5 - value) * 0.24) : lighter(p.floor, (value - 0.5) * 0.3);
  };
  const piece = (from, to, near, far, paint) => {
    const [a, b] = [Math.max(from, left), Math.min(to, right)];
    const [c0, d0] = [Math.max(near, back), Math.min(far, front)];
    if (b > a && d0 > c0) k.flat([b - a, d0 - c0], [(a + b) / 2, (c0 + d0) / 2], tone(from, near), 1, paint);
  };
  if (lines === 'planks') {
    for (let z = back, row = 0; z < front; z += 1, row += 1) {
      for (let x = left - 2.5 + (row % 2) * 2; x < right; x += 4) {
        piece(x, x + 4, z, z + 1, 'wood');
        if (x > left) k.flat([0.035, 1], [x, z + 0.5], line, 1.5, 'none');
      }
      if (row) k.flat([width, 0.035], [0, z], line, 1.5, 'none');
    }
  } else if (lines === 'tiles') {
    for (let z = back; z < front; z += 1.3) for (let x = left; x < right; x += 1.25) piece(x, x + 1.25, z, z + 1.3, 'brush');
    for (let z = back + 1.3; z < front; z += 1.3) k.flat([width, 0.035], [0, z], line, 1.5, 'none');
    for (let x = left + 1.25; x < right; x += 1.25) k.flat([0.035, front - back], [x, (front + back) / 2], line, 1.5, 'none');
  } else {
    k.flat([width, front - back], [0, (front + back) / 2], p.floor, 1, 'brush');
  }

  if (windows.length) buildOutside(c, windows);
  for (const { x, ...details } of windows) place('window', x, back, 0, details);
  if (sunlit) buildDaylight(c, windows);
  setDoor({ x: doorX, ...door });
}

/** The light that comes in through windows: [color, strength]. */
const DAYLIGHT = { day: ['#FFE9A8', 0.6], sunset: ['#FFB070', 0.5], night: ['#A9BEFF', 0.2] };

/**
 * Warm light from the windows: pools on the floor in the shape of their panes, and the rays
 * that lead there. Rooms without a window get theirs from one behind the camera.
 */
function buildDaylight({ k, time }, windows) {
  const [color, strength] = DAYLIGHT[time];
  const y = 0.008; // Above rugs and contact shadows.
  const pool = (x, z, w, d, lean, alpha) => {
    const at = (u, v) => [x + (u - 0.5) * w + v * lean, y, z + v * d];
    for (const [u0, u1] of [[0, 0.47], [0.53, 1]]) for (const [v0, v1] of [[0, 0.47], [0.53, 1]]) {
      k.glimmer([at(u0, v1), at(u1, v1), at(u1, v0), at(u0, v0)], color, alpha, 0.12);
    }
  };
  for (const { x, y: sill, w, h } of windows) {
    const [near, far] = [ROOM.back + 3.5, ROOM.back + 7];
    pool(x + 1.5, near, w * 1.15, far - near, 1, strength);
    const z = ROOM.back + 0.5;
    k.glimmer([
      [x - w * 0.45, sill + h * 0.5, z], [x + w * 0.45, sill + h * 0.5, z], [x + 2.4 + w * 0.6, 0.1, far], [x + 2.4 - w * 0.6, 0.1, far],
    ], color, [strength * 0.34, 0], 0.22);
  }
  pool(windows.length ? -4.6 : 1.2, -2.4, 2.8, 3.6, windows.length ? 0.8 : 1.4, strength * (windows.length ? 0.6 : 0.95));
  // And a slanted glow high on the back wall.
  const wall = ROOM.back + 0.03;
  k.glimmer([[-3.6, 3.2, wall], [3.4, 3.2, wall], [5.6, 7.4, wall], [-1.4, 7.4, wall]], color, strength * 0.42, 0.3);
}

/** Trees, fences and pastel buildings all around, which the fog blends into the horizon. */
function buildSurroundings({ k, front, sky, diceFor }, kind) {
  const dice = diceFor('surroundings');
  const glow = { r: 0, layer: 'glow', sides: 10 };
  const count = 64;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TAU;
    const radius = [52, 66, 82][i % 3] + dice.range(-3, 3);
    const [x, z] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    const tree = i % 3 === 0 || (kind === 'rural' && i % 3 === 1);
    const h = kind === 'city' ? dice.range(11, 26) : dice.range(5, 8);
    const color = mix(dice.colors.pick([sky.wall, sky.city, sky.roof]), dice.colors.pick(ACCENTS), 0.12);
    // What is behind the camera can go when it backs away from a vehicle.
    (z > 8 ? front : k).at(x, 0, z, Math.PI / 2 - angle + Math.PI, () => {
      const part = z > 8 ? front : k;
      if (tree) {
        const s = dice.range(1.2, 1.9);
        part.cyl([0.4, 0.5, 3.2 * s], [0, 0, 0], darker(sky.tree, 0.3), { ...glow, sides: 8 });
        part.ball([2.5 * s, 2.3 * s, 2.3 * s], [0, 4.3 * s, 0], sky.tree, glow);
        part.ball([1.7 * s, 1.5 * s, 1.6 * s], [1.7 * s, 3.5 * s, 0.3], darker(sky.tree, 0.08), glow);
        return;
      }
      const w = dice.range(6, 9);
      part.box([w, h, 4], [0, 0, 0], color, glow);
      if (kind !== 'city') part.cyl([0, w * 0.78, 3], [0, h, 0], sky.roof, { ...glow, sides: 4, tilt: [0, Math.PI / 4, 0] });
      const lit = sky === SKIES.day ? lighter(sky.top, 0.45) : GOLD;
      for (let y = 1.6; y < h - 1.6; y += 2.6) for (const at of [-0.28, 0, 0.28]) part.box([1, 1.2, 0.1], [at * w, y, 2.05], lit, glow);
    });
  }
  // A low fence far out.
  for (let i = 0; i < 48; i += 1) {
    const angle = (i / 48) * TAU;
    const [x, z] = [Math.cos(angle) * 44, Math.sin(angle) * 44];
    if (kind === 'city') break;
    const part = z > 8 ? front : k;
    part.at(x, 0, z, Math.PI / 2 - angle, () => {
      for (const y of [0.6, 1.3]) part.box([5.9, 0.2, 0.1], [0, y, 0], lighter(sky.wall, 0.3), glow);
      for (let post = -2.5; post <= 2.5; post += 1.25) part.box([0.3, 1.8, 0.14], [post, 0, 0], lighter(sky.wall, 0.3), glow);
    });
  }
}

/**
 * The sky: a dome with clouds, or the moon and stars. `details` are dice for what only
 * shows at night, so that everything else stays where it is.
 */
function buildSky(dice, details, time) {
  const sky = SKIES[time];
  const k = new Kit();
  const glow = { layer: 'glow' };
  for (let i = 0; i < 16; i += 1) {
    const angle = (i / 16) * TAU + dice.range(-0.12, 0.12);
    const y = dice.range(21, 46);
    const s = dice.range(2, 3.4);
    k.at(Math.cos(angle) * 92, y, Math.sin(angle) * 92, Math.PI / 2 - angle + Math.PI, () => {
      for (const [dx, dy, r] of [[0, 0, 1.5], [-1.6, -0.35, 1], [1.6, -0.3, 1.1], [0.6, 0.5, 1.1]]) k.ball([r * s * 1.15, r * s * 0.8, r], [dx * s, dy * s, 0], sky.cloud, glow);
    });
  }
  // Ridges of hills behind everything, each paler than the one before it.
  [[104, 31, 0.72], [99, 22, 0.5], [94, 14, 0.28]].forEach(([away, tall, pale], ridge) => {
    const color = mix(sky.hill, sky.low, pale);
    for (let i = 0; i < 40; i += 1) {
      const angle = ((i + ridge * 0.4) / 40) * TAU;
      const h = tall * (0.62 + 0.38 * Math.sin(i * 1.7 + ridge * 2.1) * Math.sin(i * 0.63 + ridge));
      k.ball([12, h, 3], [Math.cos(angle) * away, 0, Math.sin(angle) * away], color, { ...glow, sides: 14, crown: false });
    }
  });
  if (time === 'night') {
    crescent(k, 4.2, [25, 33, -84]);
    for (let i = 0; i < 180; i += 1) {
      const angle = details.range(0, TAU);
      const up = details.range(0.16, 1.2);
      const r = details.range(0.14, 0.32);
      k.ball([r, r, r], [Math.cos(angle) * Math.cos(up) * 110, Math.sin(up) * 110, Math.sin(angle) * Math.cos(up) * 110], '#FFFFFF', { ...glow, sides: 5 });
    }
  }
  const dome = new THREE.SphereGeometry(HORIZON, 32, 24);
  const { position } = dome.attributes;
  const colors = new Float32Array(position.count * 3);
  const top = new THREE.Color(sky.top);
  const low = new THREE.Color(sky.low);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i += 1) {
    color.lerpColors(low, top, THREE.MathUtils.smoothstep(position.getY(i) / HORIZON, 0.02, 0.5)).toArray(colors, i * 3);
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return { kit: k, dome };
}

/* --------------------------------- Locations ------------------------------ */

const BACK = ROOM.back;
const ROOM_LAMPS = [[-2.5, 5.2, -3], [3.5, 5.2, -3]];
/** From the middle of a desk to the front of the seat behind it, and to the middle of its chair. */
const DESK_SEAT = -(TABLE_DEPTH / 2 + 0.3);
const DESK_CHAIR = DESK_SEAT - SEAT_DEPTH / 2;
/** The street of city_street: two lanes between curbs, and the far one's middle. */
const STREET = { near: -2.8, far: -13.2, lane: -10.6, curb: 0.15, shops: -16.4 };

/** A desk whose user faces the camera, with a chair, moved `tuck` closer to the camera. */
function workplace({ place, setSeat }, type, x, z, { chair = 'chair', color, tuck = 0 } = {}) {
  place(type, x, z);
  place(chair, x, z + DESK_CHAIR + tuck, 0, { color });
  setSeat(x, z + DESK_SEAT, 0, { desk: true });
}

/**
 * `kind` picks the lights and wall colors. Outdoor locations have `far`, what is on the
 * horizon, and the color of the `ground`. `lamps` are where up to two warm lights hang, and
 * `camera` changes the default camera pose. Everything stays clear of the characters: see
 * the top of this file.
 */
const LOCATIONS = {
  living_room: {
    label: 'Living room', kind: 'cozy', lamps: [[3.9, 4.2, -5.4], [-2.8, 4.5, -3]],
    build(c) {
      const { p, place, setSeat, dice } = c;
      buildRoom(c, { panel: darker(p.wall, 0.12), windows: [{ x: 0.6, y: 3, w: 2.4, h: 2.3, curtains: p.b }] });
      place('side_table', -2.8, BACK + 0.6);
      place('picture', -3.22, BACK, 0, { y: 3.1, w: 1.1, h: 1.3, color: p.d });
      place('sofa', 0.6, BACK, 0, { w: 4.2, color: p.a });
      setSeat(0.6 - 0.8, BACK + SEAT_DEPTH, 0);
      place('rug', 0.6, -3.1, 0, { color: p.b, w: 6.4, d: 4, round: dice.chance(0.5) });
      place('coffee_table', 0.6, -4.05, 0, { w: 2.6 });
      place('floor_lamp', 3.9, BACK + 0.8, 0, { color: p.c });
      place('wall_ac', 3.9, BACK, 0, { y: 5.15 });
      place('bookshelf', 5.95, BACK);
      place('tv_stand', 6.2, -2.4, -1.15);
      place('plant', -5.4, -2, 0, { color: p.e });
      place('switches', -3.62, BACK);
    },
  },
  kitchen: {
    label: 'Kitchen', kind: 'cozy', lamps: [[4.3, 4.4, -0.9], [0.5, 5, -3.8]],
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { lines: 'tiles', tiled: true, windows: [{ x: -0.05, y: 3.1, w: 1.5, h: 2, curtains: p.b }] });
      const cabinet = p.a;
      // The fridge is far from the door, so it never hides who stands there.
      place('counter', -1.85, BACK, 0, { color: cabinet, drawers: true });
      place('kitchen_sink', 0.1, BACK, 0, { color: cabinet });
      place('stove', 2.2, BACK);
      place('counter', 4.2, BACK, 0, { color: cabinet, w: 2.2 });
      place('fridge', 6.35, BACK);
      place('upper_cabinet', -2.3, BACK, 0, { y: 3.6, color: cabinet });
      place('upper_cabinet', 4.25, BACK, 0, { y: 3.6, color: cabinet });
      place('range_hood', 2.2, BACK, 0, { y: 4.1 });
      place('hanging_utensils', 2.2, BACK, 0, { y: 2.45 });
      place('toaster', -1.9, BACK + 1, 0.15, { y: TABLE, color: p.c });
      place('coffee_maker', 4.3, BACK + 1, 0, { y: TABLE });
      place('dining_table', 4.3, -0.7, 0, { w: 3.4 });
      for (const x of [-0.85, 0.85]) place('chair', 4.3 + x, -1.1 + DESK_CHAIR, 0, { color: p.d });
      setSeat(4.3 - 0.85, -1.1 + DESK_SEAT, 0, { desk: true, reach: 0.3 });
      place('pendant_lamp', 4.3, -0.9, 0, { y: 4.9, color: p.b });
      place('plant', -5.4, -2, 0, { color: p.e });
      place('switches', -3.62, BACK);
    },
  },
  bedroom: {
    label: 'Bedroom', kind: 'cozy', lamps: [[-2.6, 3, -6], [4, 4, -3]],
    build(c) {
      const { p, place, setBed } = c;
      buildRoom(c, { windows: [{ x: -0.7, y: 3, w: 2.2, h: 2.2, curtains: p.c }] });
      place('nightstand', -2.6, BACK);
      place('bed', 0.9, BACK, 0, { color: p.a });
      setBed(0.9, BACK + 1.6);
      place('poster', -3.24, BACK, 0, { y: 3.1, color: p.b, size: 0.76 }); // Between the door and the curtains.
      place('wardrobe', 5.05, BACK);
      workplace(c, 'study_desk', 4.9, -1.5, { color: p.d, tuck: 0.55 });
      place('rug', -0.4, -1.5, 0, { color: p.e, w: 5, d: 3.2, round: true });
      place('plant', -5.4, -2, 0, { color: p.b });
      place('switches', -3.75, BACK);
    },
  },
  porch_yard: {
    label: 'Front porch & yard', kind: 'sunny', far: 'town', ground: '#A4D68F',
    lamps: [[-2.6, 5, -5], [4.6, 4.5, -4.5]], camera: { zoom: 1.14, y: 1.95 },
    build(c) {
      const { k, p, place, setDoor, setSeat, time } = c;
      const door = -2.9;
      const step = 0.3;
      const flat = { r: 0, layer: 'wall' };
      const front = { layer: 'wall' };
      const from = door - DOOR.width / 2 - ROOM.left;
      k.at(ROOM.left, 0, BACK, 0, () => k.wall(15, ROOM.height, p.wall, { door: [from, from + DOOR.width, DOOR.height + step] }));
      for (let y = 0.75; y < 7.4; y += 0.6) {
        for (const [a, b] of y < DOOR.height + step + 0.25 ? [[-7.5, door - 1.35], [door + 1.35, 7.5]] : [[-7.5, 7.5]]) k.box([b - a, 0.035, 0.02], [(a + b) / 2, y, BACK + 0.01], darker(p.wall, 0.16), flat);
      }
      for (const x of [-7.4, 7.4]) k.box([0.35, 8, 0.1], [x, 0, BACK + 0.05], p.trim, { layer: 'wall' });
      // The roof, its gutter and the downspout.
      k.box([17, 0.3, 7], [0, 9.3, -9.1], p.b, { ...front, tilt: [0.5, 0, 0] });
      k.box([17, 0.34, 1.4], [0, 7.75, BACK + 0.6], p.trim, front);
      k.rod([-8.4, 7.85, BACK + 1.4], [8.4, 7.85, BACK + 1.4], 0.15, PAPER, { layer: 'wall' });
      k.rod([6.9, 7.7, BACK + 1.35], [6.9, 7, BACK + 0.2], 0.1, PAPER, { layer: 'wall' });
      k.rod([6.9, 7.05, BACK + 0.2], [6.9, 0.35, BACK + 0.2], 0.1, PAPER, { layer: 'wall' });
      k.rod([6.9, 0.35, BACK + 0.2], [6.9, 0.14, BACK + 0.7], 0.1, PAPER, { layer: 'wall' });

      // The porch, with steps down to the path.
      const [w, deep] = [7.7, 3];
      const porch = door + 1.05; // Wider on the right, where the camera looks at the door from.
      k.box([w, step, deep], [porch, 0, BACK + deep / 2], p.wood, { layer: 'floor', r: 0.02 });
      for (let x = -w / 2 + 0.7; x < w / 2; x += 0.7) k.box([0.03, 0.005, deep], [porch + x, step, BACK + deep / 2], darker(p.wood, 0.25), { r: 0, layer: 'floor' });
      k.box([3, step / 2, 0.6], [door, 0, BACK + deep + 0.3], lighter(p.wood, 0.15), { layer: 'floor', r: 0.02 });
      for (const side of [-1, 1]) {
        const x = porch + side * (w / 2 - 0.2);
        k.box([0.28, 6, 0.28], [x, step, BACK + deep - 0.25], p.trim);
        k.box([0.1, 0.1, deep - 0.5], [x, 1.5, BACK + deep / 2], p.trim);
        for (let z = 0.35; z < deep - 0.4; z += 0.4) k.box([0.08, 1.2, 0.08], [x, step, BACK + z], p.trim, { r: 0 });
      }
      k.box([w + 0.6, 0.3, deep + 0.4], [porch, 6.3, BACK + deep / 2], p.b, front);
      k.rod([door + 1.9, 5.2, BACK + 1.6], [door + 1.9, 6.3, BACK + 1.6], 0.03, DARK, { layer: 'wall' });
      const on = time !== 'day';
      k.box([0.42, 0.6, 0.42], [door + 1.9, 4.6, BACK + 1.6], on ? LAMPLIGHT : GLASS, { layer: on ? 'glow' : 'wall' });
      k.cyl([0.06, 0.36, 0.2], [door + 1.9, 5.2, BACK + 1.6], DARK, { sides: 6, layer: 'wall' });
      if (on) {
        k.halo(1.6, [door + 1.9, 4.9, BACK + 2], LAMPLIGHT, 0.55);
        k.pool(2.2, [door + 1, BACK + 1.6], LAMPLIGHT, 0.3, step + 0.03);
      }
      setDoor({ x: door, y: step, color: p.a });
      // The doormat lies in front of the door, so its letters face up.
      k.at(door, step, BACK + 1.15, 0, () => {
        k.box([2.3, 0.04, 1], [0, 0, 0], '#8A5A3C', { layer: 'floor', r: 0.01 });
        k.within(new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0.045, 0.17), () => k.text('WELCOME', [0, 0, 0], 0.062, '#FFF3D6', { layer: 'floor' }));
      });
      for (const x of [1.9, 5.1]) place('window', x, BACK, 0, { y: 3.3, w: 1.7, h: 2, outside: true, flowers: true });
      for (let z = -2.9, i = 0; z < 9; z += 1.25, i += 1) k.box([2.3, 0.02, 1.05], [door + Math.min(1, i * 0.14), 0, z], i % 2 ? '#D9D3C7' : '#CCC5B8', { layer: 'floor', r: 0 });
      for (let i = 0; i < 46; i += 1) {
        const [x, z] = [lerp(-15, 15, scatter(i, 1)), lerp(-3.4, -0.4, scatter(i, 2))];
        if (Math.abs(x - door) > 1.6 && (Math.abs(x) > 4.6 || z < -2.4)) k.tuft(x, z, '#8CC878', lerp(0.6, 1.1, scatter(i, 3)));
      }
      place('bench', 4.2, BACK);
      setSeat(4.2, BACK + 1.15, 0);
      place('bush', 6.6, BACK + 1.6);
      place('mailbox', 4.9, -1.2, 0.3, { color: p.d });
      place('picket_fence', -17, -6.2, 0, { w: 9 });
      place('picket_fence', 8, -6.2, 0, { w: 9 });
      place('tree', -10.4, -8.2, 0, { size: 1.3 });
      place('tree', 11, -8.6, 0, { size: 1.4 });
      place('bush', -9.2, -4.4);
      place('bush', 9.6, -4.6);
    },
  },
  garage: {
    label: 'Garage', kind: 'workshop', lamps: [[-0.7, 5, -3.6], [4.6, 5, -3.4]],
    build(c) {
      const { k, p, place } = c;
      buildRoom(c, { lines: 'tiles', panel: darker(p.wall, 0.14), door: { color: p.b }, opening: [2.1, 7.1, TALL] });
      place('workbench', -0.9, BACK, 0, { w: 3.8 });
      place('tool_rack', -0.9, BACK, 0, { y: 2.9, w: 3.6 });
      place('garage_door', 4.6, BACK, 0, { w: 5 });
      place('tire_stack', 2.8, BACK + 1.5);
      place('tire_stack', 6.3, BACK + 1.5, 0, { count: 2 });
      place('tool_chest', 5.9, -3, -0.9);
      place('cardboard_boxes', -5.5, -2, 0.2);
      place('shop_lamp', -0.9, -4.4, 0, { y: 5.5 });
      place('shop_lamp', 4.6, -3.4, 0, { y: 5.5 });
      place('switches', -3.62, BACK);
      k.disc(0.8, [3.6, -2.6], darker(p.floor, 0.22), 2, 0.55);
      k.disc(0.3, [2.7, -2], darker(p.floor, 0.22), 2, 0.6);
    },
  },
  classroom: {
    label: 'Classroom', kind: 'crisp',
    build(c) {
      const { p, place } = c;
      buildRoom(c, { panel: darker(p.wall, 0.12), door: { style: 'school', color: p.b } });
      place('sign', ROOM.door, BACK, 0, { y: 5.1, words: 'ROOM 101', size: 0.05, color: DARK });
      place('whiteboard', 0.3, BACK, 0, { y: 2.6, w: 6 });
      place('us_flag', 3.9, BACK, 0, { y: 3.7 });
      place('calendar', 4.3, BACK, 0, { y: 2.5, color: p.a });
      place('wall_map', 6.1, BACK, 0, { y: 2.9 });
      place('clock', 6.65, BACK, 0, { y: 4.75 });
      workplace(c, 'teacher_desk', 4.7, -3.3, { color: p.a });
      // The class is turned toward the whiteboard.
      const turn = Math.PI - 0.3;
      place('student_desk', -6.05, -2.3, turn, { color: p.b });
      place('student_desk', -3.9, -2.3, turn, { color: p.b });
      place('student_desk', -6.05, 1.4, turn, { color: p.b });
      place('switches', -3.55, BACK);
    },
  },
  school_hallway: {
    label: 'School hallway', kind: 'crisp',
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { lines: 'tiles', panel: darker(p.wall, 0.12), door: { style: 'school', color: p.b } });
      place('exit_sign', ROOM.door, BACK, 0, { y: 5.1 });
      place('fire_extinguisher', -3.55, BACK);
      place('lockers', -1.1, BACK, 0, { color: p.a });
      place('bulletin_board', 2.55, BACK, 0, { y: 2.6, w: 2.5 });
      place('sign', 2.55, BACK, 0, { y: 5, words: 'WELCOME', size: 0.065, color: p.d });
      place('bench', 2.55, BACK, 0, { w: 2.1 });
      setSeat(2.55, BACK + 1.15, 0);
      place('closed_door', 5.6, BACK, 0, { color: p.b, number: '102' });
      place('sign', 5.6, BACK, 0, { y: 5.1, words: 'MUSIC', size: 0.06, color: DARK });
      place('trash_can', -5.8, -2.4, 0, { color: p.c });
      place('lockers', 6.9, -2.6, -Math.PI / 2, { color: p.a, count: 2 });
    },
  },
  school_cafeteria: {
    label: 'School cafeteria', kind: 'crisp',
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { lines: 'tiles', door: { style: 'school', color: p.b }, windows: [{ x: -2.55, y: 2.6, w: 1.2, h: 2.4 }] });
      place('serving_counter', 1.4, BACK, 0, { color: p.a });
      place('menu_board', 1.4, BACK, 0, { y: 3.3, w: 4.4 });
      place('sign', 1.4, BACK, 0, { y: 5.15, words: 'LUNCH', size: 0.075, color: p.d });
      place('juice_dispenser', 3.6, BACK + 0.9, 0, { y: TABLE });
      place('vending_machine', 6.1, BACK, 0, { color: p.b });
      place('cafeteria_table', -5.5, -0.9, 0, { color: p.c, w: 3.2 });
      place('cafeteria_table', 5, -0.9, 0, { color: p.c, w: 3.4 });
      setSeat(5, -0.9 - 1.375, 0, { desk: true });
    },
  },
  playground: {
    label: 'Playground & court', kind: 'sunny', far: 'town', ground: '#A4D68F',
    lamps: [[-5, 6, -4], [5, 6, -4]], camera: { zoom: 1.2, y: 2 },
    build(c) {
      const { k, p, place, setSeat } = c;
      // The court, with its lines.
      const court = '#D98F6A';
      const white = '#FFF6E6';
      k.flat([17.5, 20.5], [0, 1], darker(court, 0.2), 1);
      k.flat([17.3, 20.3], [0, 1], court, 2);
      const box = (w, d, z) => {
        k.flat([w, 0.12], [0, z - d / 2], white, 4);
        k.flat([w, 0.12], [0, z + d / 2], white, 4);
        for (const x of [-w / 2, w / 2]) k.flat([0.12, d], [x, z], white, 4);
      };
      box(16, 19, 1);
      k.flat([4.2, 5.4], [0, -5.8], mix(court, p.b, 0.6), 3);
      box(4.2, 5.4, -5.8);
      k.disc(2.1, [0, 1.5], white, 3);
      k.disc(1.98, [0, 1.5], mix(court, p.b, 0.6), 4);

      place('basketball_hoop', 0, -10.8);
      place('drinking_fountain', -3.9, -7.6);
      place('bench', 4.6, -7.8, 0, { w: 2.8 });
      setSeat(4.6, -7.8 + 1.15, 0);
      place('trash_can', 7.1, -7.2, 0, { color: p.d });
      place('bench', -6.8, -7.8, 0, { w: 2.8 });
      place('swing_set', -12.2, -7, 0.3, { color: p.a });
      place('slide', 12, -7.5, -0.5, { color: p.a });
      // The fence around it.
      const fence = (x, z, turn, w) => k.at(x, 0, z, turn, () => {
        for (let post = -w / 2; post <= w / 2 + 0.01; post += w / Math.round(w / 3)) k.rod([post, 0, 0], [post, 3.6, 0], 0.07, STEEL);
        for (const y of [0.2, 3.6]) k.rod([-w / 2, y, 0], [w / 2, y, 0], 0.05, STEEL);
        for (let wire = -w / 2 + 0.5; wire < w / 2; wire += 0.5) k.rod([wire, 0.2, 0], [wire, 3.6, 0], 0.012, METAL, { sides: 4 });
        for (let y = 0.7; y < 3.5; y += 0.5) k.rod([-w / 2, y, 0], [w / 2, y, 0], 0.012, METAL, { sides: 4 });
      });
      fence(0, -11.5, 0, 36);
      fence(-18, -2.5, Math.PI / 2, 18);
      fence(18, -2.5, Math.PI / 2, 18);
      // The school behind it.
      k.at(0, 0, -24, 0, () => {
        k.box([30, 8.5, 6], [0, 0, 0], p.wall);
        k.bricks(30, [0.3, 8.3], [0, 3.01], p.wall);
        k.box([31, 0.6, 6.6], [0, 8.5, 0], p.b);
        for (let x = -12; x <= 12; x += 4) for (const y of [1.2, 5]) if (x || y > 2) k.box([2.4, 2.2, 0.2], [x, y, 3], '#9ED3EA', { r: 0 });
        k.box([2.6, 3.4, 0.2], [0, 0, 3], p.a, { r: 0 });
        k.at(0, 3.6, 3, 0, () => PROPS.sign({ k, color: p.d, words: 'SCHOOL', size: 0.11 }));
      });
      for (const [x, z] of [[-15, -14.5], [-7.5, -14.5], [8, -14.8], [15.5, -14.5]]) place('tree', x, z, 0, { size: 1.2 });
    },
  },
  school_restroom: {
    label: 'School restroom', kind: 'crisp',
    build(c) {
      const { p, place } = c;
      buildRoom(c, { lines: 'tiles', tiled: true, door: { style: 'school', color: p.b } });
      place('sign', ROOM.door, BACK, 0, { y: 5.1, words: 'RESTROOM', size: 0.05, color: p.b });
      place('sink_row', -0.5, BACK, 0, { color: p.a });
      place('hand_dryer', 2.55, BACK);
      place('toilet_stalls', 5.2, BACK, 0, { color: p.b });
      place('trash_can', -5.6, -2.4);
      place('plant', 5.9, -2.3, 0, { color: p.c });
    },
  },
  supermarket: {
    label: 'Supermarket', kind: 'crisp',
    build(c) {
      const { p, place } = c;
      buildRoom(c, { lines: 'tiles', panel: lighter(p.a, 0.25), door: { style: 'glass', color: p.b } });
      place('fridge_case', -1, BACK);
      place('sign', -1, BACK, 0, { y: 4.75, words: 'FRESH FOOD', size: 0.075, color: LEAF });
      place('grocery_shelf', 3.85, BACK + 0.65, 0, { color: p.b });
      place('aisle_sign', 3.85, BACK + 1.5, 0, { y: 4.8, words: 'AISLE 1', color: p.b });
      place('produce_bins', 4.9, -3.2, -0.25);
      place('checkout', -5.6, -1.2, 0, { color: p.a });
      place('shopping_cart', 4.6, 0, -0.5, { color: p.a });
      place('cardboard_boxes', 6.5, BACK + 0.9);
    },
  },
  office: {
    label: 'Office', kind: 'crisp',
    build(c) {
      const { p, place } = c;
      buildRoom(c, {
        lines: 'tiles', panel: darker(p.wall, 0.12), door: { style: 'glass', color: p.b },
        windows: [{ x: 4.3, y: 2.9, w: 2.6, h: 2.3, curtains: p.c }],
      });
      place('water_cooler', -2.8, BACK);
      place('printer', -0.7, BACK, 0);
      place('chart', -0.8, BACK, 0, { y: 3 });
      place('clock', 1, BACK, 0, { y: 4.7 });
      place('glass_partition', 1.9, -5.2, Math.PI / 2);
      workplace(c, 'office_desk', 4.7, -3.3, { chair: 'swivel_chair', color: p.a });
      place('office_desk', -5.4, -0.9);
      place('swivel_chair', -5.4, -0.9 + DESK_CHAIR, 0, { color: p.a });
      place('plant', 6.9, -6.3, 0, { color: p.d });
      place('switches', -3.62, BACK);
    },
  },
  city_street: {
    label: 'City street', kind: 'sunny', far: 'city', ground: '#D2CDC6', lift: STREET.curb,
    lamps: [[-4.5, 6, -1], [5.5, 6, -4]], camera: { zoom: 1.26, y: 2.15 },
    build(c) {
      const { k, front, p, place, setSeat, dice, time } = c;
      const { near, far, curb, shops: face } = STREET;
      const long = 2 * HORIZON;
      const road = '#77798C';
      const ground = { layer: 'floor', r: 0 };
      // Two sidewalks with curbs, and the asphalt between them.
      k.flat([long, near - far], [0, (near + far) / 2], road, 1);
      for (const [edge, side, deep] of [[near, 1, 80], [far, -1, 30]]) {
        k.box([long, curb, deep], [0, 0, edge + (side * deep) / 2], '#D2CDC6', ground);
        k.box([long, curb + 0.01, 0.3], [0, 0, edge + side * 0.15], '#F0ECE4', { ...ground });
        k.flat([long, 0.5], [0, edge - side * 0.25], darker(road, 0.2), 2);
      }
      k.at(0, curb, 0, 0, () => {
        for (let x = -30; x <= 30; x += 2) {
          k.flat([0.04, 13], [x, near + 6.8], '#B8B2AA', 1);
          k.flat([0.04, 3], [x, far - 1.8], '#B8B2AA', 1);
        }
        for (let z = near + 2.3; z < 10; z += 2) k.flat([60, 0.04], [0, z], '#B8B2AA', 1);
      });
      const middle = (near + far) / 2;
      for (const side of [-1, 1]) k.flat([long, 0.13], [0, middle + side * 0.16], GOLD, 3);
      // Crosswalks, with a stop line before each.
      for (const x of [7.4, -22]) {
        k.flat([3.6, 0.7], [x, middle], road, 4);
        for (let z = near - 0.9; z > far + 0.6; z -= 1.1) k.flat([3, 0.55], [x, z], '#FFFFFF', 5);
        k.flat([0.3, 4.6], [x - 2.4, middle + 2.6], '#FFFFFF', 4);
        k.flat([0.3, 4.6], [x + 2.4, middle - 2.6], '#FFFFFF', 4);
      }

      // The shops across the street. Those far down are plain houses.
      const names = dice.shuffle(['BAKERY', 'BOOKS', 'GAMES', 'PIZZA', 'TOYS', 'CAFE', 'MUSIC', 'DELI', 'MARKET', 'SHOES']);
      const colors = dice.colors.shuffle(SHOP_WALLS);
      const night = time === 'night';
      const shop = (x, w, index) => k.at(x, curb, face, 0, () => {
        const h = dice.range(8, 11.5);
        const wall = colors[index % colors.length];
        const accent = p.accents[index % p.accents.length];
        const flat = { layer: 'wall', r: 0 };
        const glass = time === 'day' ? '#9ED3EA' : LAMPLIGHT;
        k.box([w - 0.05, h, 5], [0, 0, -2.5], wall, { ...flat });
        k.bricks(w, [5.6, h], [0, 0.01], wall);
        k.box([w + 0.15, 0.4, 5.3], [0, h, -2.4], darker(wall, 0.2), { ...flat });
        k.box([w - 0.05, 0.5, 0.1], [0, 0, 0.05], darker(wall, 0.25), flat);
        // A door, a display window, and an awning with stripes.
        const doorX = -w / 2 + 1.05;
        k.box([1.5, 3.3, 0.12], [doorX, 0, 0.06], accent, flat);
        k.box([1.05, 2.1, 0.04], [doorX, 0.85, 0.12], glass, { ...flat, layer: 'glow' });
        k.rod([doorX + 0.55, 1.3, 0.2], [doorX + 0.55, 1.9, 0.2], 0.04, METAL, { layer: 'wall' });
        const wide = w - 2.5;
        const showX = w / 2 - wide / 2 - 0.3;
        k.box([wide + 0.2, 2.6, 0.12], [showX, 0.7, 0.06], PAPER, flat);
        k.box([wide, 2.4, 0.04], [showX, 0.8, 0.12], glass, { ...flat, layer: 'glow' });
        for (let i = 0; i < 3; i += 1) k.box([0.45, 0.4 + 0.25 * (i % 2), 0.1], [showX + (i - 1) * wide * 0.3, 0.8, 0.17], p.accents[(index + i + 1) % 5], { layer: 'wall' });
        const stripes = 2 * Math.round(w / 0.9) + 1;
        const stripe = (w - 0.4) / stripes;
        for (let i = 0; i < stripes; i += 1) k.box([stripe, 0.1, 1.5], [(i - (stripes - 1) / 2) * stripe, 3.72, 0.72], i % 2 ? PAPER : accent, { ...flat, tilt: [0.45, 0, 0] });
        const words = names[index % names.length];
        const size = Math.min(0.13, (w - 0.8) / (textWidth(words) + 8));
        const [signW, signH] = signSize(words, size);
        k.box([signW, signH, 0.12], [0, 4.4, 0.1], darker(accent, 0.15), { layer: 'wall' });
        k.text(words, [0, 4.4 + size * 3, 0.18], size, '#FFFFFF', { layer: night ? 'glow' : 'wall' });
        for (let y = 6.3; y < h - 1.5; y += 2.2) for (const at of [-0.27, 0.27]) k.at(at * w, y, 0, 0, () => PROPS.window({ k, p, time, w: 1, h: 1.3, outside: true }));
      });
      let index = 0;
      for (const side of [-1, 1]) {
        let edge = -2.8;
        while (Math.abs(edge) < 27) {
          const w = dice.range(5.2, 6.4);
          shop(edge + (side * w) / 2, w, index);
          edge += side * w;
          index += 1;
        }
        while (Math.abs(edge) < 62) {
          const w = dice.range(6, 9);
          k.box([w - 0.1, dice.range(8, 13), 5], [edge + (side * w) / 2, 0, face - 2.5], dice.colors.pick(colors), { layer: 'wall', r: 0 });
          edge += side * w;
        }
      }

      const y = curb;
      for (const x of [-20, -8.6, 3.4, 15, 27]) place('streetlight', x, far - 0.6, 0, { y });
      for (const x of [-14.5, 13, 21]) place('tree', x, far - 0.9, 0, { y, size: 0.8 });
      place('fire_hydrant', 0.5, far - 0.7, 0, { y });
      place('trash_can', -5.6, far - 0.7, 0, { y, color: p.d });
      place('traffic_light', 10.2, far - 0.6, 0, { y, arm: -2.4 });
      // On this side of the street, which vehicles hide from the camera.
      const here = { y, kit: front };
      place('bus_stop', -6.3, near + 0.4, 0, { ...here, color: p.a });
      setSeat(-6.3, near + 0.4 + 1.15, 0, { y });
      place('fire_hydrant', 3.3, near + 0.9, 0, here);
      place('traffic_light', 4.9, near + 0.6, 0, here);
      place('trash_can', -2.4, near + 0.7, 0, { ...here, color: p.d });
      place('stop_sign', 9.6, near + 0.6, 0, here);
      place('streetlight', -10.6, near + 0.6, Math.PI, here);
      place('streetlight', 11.4, near + 0.6, Math.PI, here);
    },
  },
  railway_crossing: {
    label: 'Railway crossing', kind: 'sunny', far: 'rural', ground: '#B2D58E',
    lamps: [[-5, 6, -3], [5, 6, -3]], camera: { zoom: 1.2, y: 2.05 },
    build(c) {
      const { k, p, place, setSeat } = c;
      const track = -7;
      const road = '#77798C';
      const floor = { layer: 'floor', r: 0 };
      k.flat([8.4, 2 * HORIZON], [0, 0], '#D8CDB4', 1);
      k.flat([7, 2 * HORIZON], [0, 0], road, 2);
      for (let z = -60; z < 20; z += 3) if (Math.abs(z - track) > 3.5) for (const x of [-0.14, 0.14]) k.flat([0.1, 2], [x, z], GOLD, 3);
      for (const z of [track + 3.9, track - 3.9]) k.flat([6.6, 0.35], [0, z], '#FFFFFF', 3);
      // Gravel, ties and rails, with planks where the road crosses.
      for (const side of [-1, 1]) k.box([56, 0.1, 4.6], [side * 31.5, 0, track], '#B9AFA6', { ...floor });
      for (let x = -56; x <= 56; x += 1.1) if (Math.abs(x) > 3.7) k.box([0.5, 0.2, 3.9], [x, 0.06, track], '#8A6247', floor);
      k.box([7, 0.2, 4.2], [0, 0, track], '#9C7250', floor);
      for (let z = -1.5; z <= 1.5; z += 0.6) k.box([7, 0.005, 0.04], [0, 0.2, track + z], '#6E4C36', { ...floor });
      for (const z of [-1.25, 1.25]) {
        k.box([116, 0.12, 0.3], [0, 0.18, track + z], STEEL, { r: 0 });
        k.box([116, 0.12, 0.14], [0, 0.28, track + z], METAL, { r: 0 });
      }

      for (let i = 0; i < 90; i += 1) {
        const [x, z] = [lerp(-24, 24, scatter(i, 1)), lerp(-16, 1, scatter(i, 2))];
        if (Math.abs(x) > 4.7 && Math.abs(z - track) > 2.6) k.tuft(x, z, '#9CCB7C', lerp(0.6, 1.3, scatter(i, 3)));
      }
      place('crossing_gate', -4.5, track + 3.3, 0, { w: 7.2 });
      place('crossing_gate', 4.5, track - 3.3, Math.PI, { w: 7.2 });
      place('crossing_signal', 4.9, track + 3.3, 0, { y: -0.7 });
      place('crossing_signal', -5.4, track - 3.3);
      const poles = [-34, -20, -7.5, 7.5, 20, 34];
      for (const x of poles) place('utility_pole', x, track - 5.4);
      for (let i = 1; i < poles.length; i += 1) for (const dx of [-1.3, 1.3]) {
        // Each wire hangs down a little in the middle.
        const at = (t) => [lerp(poles[i - 1], poles[i], t) + dx, 9.7 - 2.6 * t * (1 - t), track - 5.4];
        for (let part = 0; part < 6; part += 1) k.rod(at(part / 6), at((part + 1) / 6), 0.022, DARK, { sides: 4, layer: 'wall' });
      }
      place('stop_sign', -6.3, -4.6);
      place('bench', 7.6, -3.4);
      setSeat(7.6, -3.4 + 1.15, 0);
      place('picket_fence', -19, -3.6, 0, { w: 10 });
      place('picket_fence', 10.4, -3.6, 0, { w: 10 });
      for (const [x, z] of [[-12, -16], [11, -15.5], [-22, -18], [21, -19], [15.5, -4.8]]) place('tree', x, z, 0, { size: 1.3 });
      for (const [x, z] of [[-11, -11], [13.5, -11], [-8.8, -1.5]]) place('bush', x, z);
      k.at(-15.5, 0, -24, 0.2, () => {
        k.box([7, 5, 6], [0, 0, 0], p.a);
        k.cyl([0, 5.4, 3], [0, 5, 0], p.b, { sides: 4, tilt: [0, Math.PI / 4, 0] });
        k.box([2, 3, 0.1], [0, 0, 3.05], PAPER);
      });
    },
  },
  restaurant_cafe: {
    label: 'Restaurant & café', kind: 'cozy', lamps: [[5.5, 4, -3.6], [0.3, 4.5, -4]],
    build(c) {
      const { p, place, setSeat, dice } = c;
      buildRoom(c, {
        lines: dice.pick(['planks', 'tiles']), panel: darker(p.wall, 0.16), door: { style: 'glass' },
        windows: [{ x: 5.5, y: 3.3, w: 1.9, h: 2.1, curtains: p.b }],
      });
      place('plant', -3.05, BACK + 0.7, 0, { color: p.d });
      place('cafe_counter', 0.35, BACK, 0, { color: p.a, w: 4.8 });
      place('menu_board', 0.35, BACK, 0, { y: 3.75, w: 4.4, title: dice.pick(['MENU', 'CAFE MENU', 'DINER MENU']) });
      place('booth', 5.5, BACK, 0, { color: p.b });
      setSeat(5.5, BACK + 1.82, 0, { desk: true });
      place('pendant_lamp', 5.5, -3.8, 0, { y: 4.9, color: p.a });
      place('pendant_lamp', 0.35, -4.9, 0, { y: 5.7, color: p.a });
      place('dining_table', -5.5, -0.6, 0, { round: true, w: 1.9 });
      place('chair', -5.5, -0.6 - 0.95 - 0.3 - SEAT_DEPTH / 2, 0, { color: p.c });
      place('stool', 3.25, -3.6, 0, { color: p.c });
    },
  },
  hospital_room: {
    label: 'Hospital room', kind: 'crisp',
    build(c) {
      const { p, place, setBed, setSeat } = c;
      buildRoom(c, {
        lines: 'tiles', panel: lighter(p.wall, 0.25), door: { style: 'school', color: lighter(p.b, 0.25) },
        windows: [{ x: -0.9, y: 3, w: 2, h: 2.2, curtains: p.c }],
      });
      place('iv_stand', -3.15, BACK + 0.7);
      place('hospital_bed', 0.9, BACK, 0, { color: p.b });
      setBed(0.9, BACK + 1.5);
      place('red_cross', 2.1, BACK, 0, { y: 3.6 });
      place('heart_monitor', 4.6, BACK + 0.7);
      place('clock', 4.6, BACK, 0, { y: 4.6 });
      place('medicine_cart', 6.3, BACK + 0.9, 0, { color: p.a });
      const turn = -0.35;
      place('chair', 4.6, -2.5, turn, { color: p.a });
      setSeat(4.6 + Math.sin(turn) * SEAT_DEPTH / 2, -2.5 + Math.cos(turn) * SEAT_DEPTH / 2, turn);
      place('privacy_curtain', 6.5, -3.3, Math.PI / 2, { color: p.d });
      place('plant', -5.5, -2.2, 0, { color: p.c });
      place('switches', -3.75, BACK);
    },
  },
  gym_fitness: {
    label: 'Gym', kind: 'crisp',
    build(c) {
      const { k, p, place, setSeat } = c;
      buildRoom(c, { lines: 'planks', panel: darker(p.wall, 0.14), door: { style: 'glass', color: p.b } });
      place('mirror', -0.5, BACK, 0, { y: 1.7, w: 5.2, h: 3.3 });
      place('sign', -0.5, BACK, 0, { y: 5.15, words: 'GYM', size: 0.075, color: p.a });
      place('dumbbell_rack', -0.5, BACK);
      place('barbell_rack', 4.1, BACK);
      place('water_cooler', 6.85, BACK);
      place('clock', 6.75, BACK, 0, { y: 4.3 });
      place('bench_press', 4.5, -2, 0, { color: p.a });
      setSeat(4.5, -2 + 1.6, 0);
      place('gym_mat', -4.7, -1.9, 0, { color: p.d });
      k.cyl([0.1, 0.1, 0.5], [-3.9, 0.07, -3.2], p.c, { sides: 12 });
      k.cyl([0.27, 0.27, 1.6], [-6.6, 0, -2.5], p.e);
    },
  },
  cinema_hall: {
    label: 'Cinema hall', kind: 'cinema', lamps: [[1.7, 4, -4.5], [0, 5, 1.5]],
    build(c) {
      const { p, place, setSeat } = c;
      buildRoom(c, { lines: 'none', sunlit: false, panel: darker(p.wall, 0.2), door: { color: '#8C3A48' } });
      place('exit_sign', ROOM.door, BACK, 0, { y: 5.1 });
      place('cinema_screen', 1.7, BACK, 0, { y: 1.5, w: 7.8, h: 4.2 });
      // Two tiers on both sides of the aisle, half turned to the screen.
      for (const side of [-1, 1]) for (const [x, rise] of [[3.9, 0], [6.25, 0.45]]) place('theater_row', side * x, -0.1, -side * Math.PI / 2, { rise });
      setSeat(3.9 - 0.92, -0.1, -Math.PI / 2);
      for (const side of [-1, 1]) place('aisle_lights', side * 2.3, -0.1, Math.PI / 2, { w: 4.6 });
      place('aisle_lights', 1.7, -4.9, 0, { w: 7.8 });
    },
  },
};

/** The Environment menu's sections. */
export const ENVIRONMENT_SECTIONS = Object.fromEntries(Object.entries({
  'Home & yard': ['living_room', 'kitchen', 'bedroom', 'porch_yard', 'garage'],
  'School & campus': ['classroom', 'school_hallway', 'school_cafeteria', 'playground', 'school_restroom'],
  'Market, office & leisure': ['supermarket', 'office', 'restaurant_cafe', 'hospital_room', 'gym_fitness', 'cinema_hall'],
  'City & outdoors': ['city_street', 'railway_crossing'],
}).map(([title, names]) => [title, names.map((name) => ({ name, label: LOCATIONS[name].label }))]));

/* -------------------------------- Reflections ----------------------------- */

/** How much polished floors reflect, where it isn't the usual 0.2. Outdoors nothing does. */
const GLOSS = { living_room: 0.16, bedroom: 0.14, garage: 0.12, cinema_hall: 0.16, supermarket: 0.28, school_hallway: 0.28, hospital_room: 0.26, gym_fitness: 0.24 };

/** What a polished floor mirrors, blurred and a little wavy. It lies on top of the floor. */
function createFloorReflection() {
  const geometry = new THREE.PlaneGeometry(ROOM.right - ROOM.left, ROOM.front - ROOM.back);
  const mirror = new Reflector(geometry, {
    textureWidth: 640, textureHeight: 360, multisample: 0,
    shader: {
      name: 'FloorReflection',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, strength: { value: 0.2 } },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 vAt;
        void main() {
          vAt = textureMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float strength;
        varying vec4 vAt;
        void main() {
          vec2 at = vAt.xy / vAt.w;
          vec3 sum = vec3(0.0);
          float total = 0.0;
          for (int i = -3; i <= 3; i++) for (int j = -1; j <= 1; j++) {
            float weight = 1.0 / (1.0 + float(i * i) * 0.35 + float(j * j));
            sum += weight * texture2D(tDiffuse, at + vec2(float(j) * 0.0035, float(i) * 0.008)).rgb;
            total += weight;
          }
          gl_FragColor = vec4(sum / total, strength);
          #include <colorspace_fragment>
        }`,
    },
  });
  mirror.material.transparent = true;
  mirror.material.depthWrite = false;
  mirror.rotation.x = -Math.PI / 2;
  mirror.position.set((ROOM.left + ROOM.right) / 2, 0.0045, (ROOM.front + ROOM.back) / 2);
  mirror.renderOrder = -1; // Under contact shadows and pools of light.
  return mirror;
}

/* --------------------------------- Foreground ----------------------------- */

/** What peeks into the picture right in front of the camera, out of focus. */
const FOREGROUND = {
  living_room: 'plant', bedroom: 'plant', restaurant_cafe: 'plant', office: 'plant', hospital_room: 'plant',
  porch_yard: 'leaves', playground: 'leaves', railway_crossing: 'leaves', city_street: 'leaves',
};

/** Draws one corner piece, blurred: leaves, or the rounded back of a chair. */
function foregroundTexture(kind, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.filter = 'blur(7px)';
  if (kind === 'chair') {
    ctx.fillStyle = darker(color, 0.35);
    ctx.beginPath();
    ctx.roundRect(40, 90, 176, 220, 46);
    ctx.fill();
    ctx.fillStyle = darker(color, 0.12);
    ctx.beginPath();
    ctx.roundRect(58, 106, 140, 200, 34);
    ctx.fill();
  } else {
    ctx.translate(128, 262);
    ctx.scale(0.72, 0.85); // Leaves no leaf cut off at the sides.
    const count = kind === 'plant' ? 9 : 13;
    for (let i = 0; i < count; i += 1) {
      const lean = (i / (count - 1) - 0.5) * 2.3;
      const long = (kind === 'plant' ? 165 : 120) * (1 - 0.16 * ((i * 3) % 4) / 3);
      ctx.save();
      ctx.translate(kind === 'plant' ? 0 : lean * 40, 0);
      ctx.rotate(lean * 0.62);
      ctx.fillStyle = i % 2 ? darker(LEAF, 0.18) : darker(LEAF, 0.38);
      ctx.beginPath();
      ctx.ellipse(0, -long * 0.72, 25, long * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/* -------------------------------- The builder ----------------------------- */

/** How much of the scene shows by default. `fov` and `tallFov` are for 16:9 and 9:16. */
const CAMERA_POSE = { fov: 32, tallFov: 42, zoom: 1.08, y: 1.85, above: 0.4 };
const CHARACTER_SPOT = { x: 0, y: 0, z: 1.5 };

/**
 * The set of a scene. Add `object` to it, and light it by `look`.
 *
 * env.build({ location, seed, wallColor, timeOfDay, props }) replaces the set. The seed and
 * time of day stay locked when left out, and so do the wall color and props while the
 * location is the same. `props` changes the furniture:
 *
 *   { hide: ['rug'], add: [{ type: 'plant', at: [3, -3.6], turn: 0.5, color: '#4D96FF' }] }
 *
 * and a list alone is what to add. PROP_TYPES has every type. Other settings of an added
 * prop, like `y` or `w`, go to the prop itself.
 */
export function createEnvironment() {
  const object = new THREE.Group();
  object.name = 'environment';
  const set = new THREE.Group(); // Turns and moves under vehicles.
  object.add(set);

  // With the scene's own two, these are all the lights there are.
  const lamps = [0, 1].map(() => {
    const light = new THREE.PointLight('#000000', Math.PI, 11, 0);
    set.add(light);
    return light;
  });
  const content = new THREE.Group();
  const reflection = createFloorReflection();
  set.add(content, reflection);

  // In front of everything, so it takes no light and no depth.
  const foreground = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }),
  );
  foreground.layers.set(1); // Mirrors only see layer 0.
  foreground.renderOrder = 100;
  foreground.visible = false;
  foreground.frustumCulled = false;
  object.add(foreground);

  const room = { value: new THREE.Vector3() }; // Where its corners are. Zero outdoors.
  const materials = createMaterials(room);
  const skyMaterials = createMaterials(room, { fog: false });
  const domeMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false,
  });

  // For writing at the desks: a pen that goes into his hand, and a sheet of paper.
  const pen = new THREE.Group();
  const penKit = new Kit();
  penKit.cyl([0.018, 0.018, 0.34], [0, -0.11, 0], '#4D96FF', { sides: 10 });
  penKit.cyl([0.018, 0.003, 0.05], [0, -0.16, 0], DARK, { sides: 10 });
  pen.add(penKit.bake(materials));
  const paperKit = new Kit();
  paperKit.box([0.42, 0.01, 0.52], [0, 0, 0], '#FFFFFF', { r: 0, layer: 'wall' });
  const paper = paperKit.bake(materials);
  pen.visible = false;
  paper.visible = false;
  object.add(paper);

  let settings = { location: OPEN_FIELD, seed: DEFAULT_SEED, wallColor: null, timeOfDay: 'day', props: null };
  let driving = false; // A vehicle is on the road, which takes the city street.
  let built = null; // What the set was built from.
  let shown = settings;
  let look = null;
  let door = null;
  let seat = null;
  let bed = null;
  let nearby = null; // What would hide a vehicle.
  let blinking = [];
  let doorHeld = false;

  function clear() {
    content.traverse(({ geometry }) => geometry?.dispose());
    content.clear();
    door = null;
    seat = null;
    bed = null;
    nearby = null;
    blinking = [];
  }

  function lookOf(kind, time, { ground, indoor, backdrop }) {
    const { shade, sun } = LIGHTING[kind][time];
    return {
      ambient: new THREE.Color().setRGB(...shade), sun: new THREE.Color().setRGB(...sun),
      ground, backdrop, indoor,
      fog: indoor ? [11, 54] : [15, 88], // Hazier the further away.
      sunAt: indoor ? SUN.indoor : SUN.outdoor,
      shadow: WIDE_SHADOW,
    };
  }
  /** The open field: the look without a set, null where the scene keeps its own. */
  const fieldLook = (time) => ({
    ...lookOf('field', time, { ground: FIELD[time].ground, backdrop: FIELD[time].sky, indoor: false }),
    fog: null, sunAt: null, shadow: null,
  });

  const listOf = (props) => {
    const list = Array.isArray(props) ? { add: props } : props ?? {};
    return {
      hide: list.hide ?? [],
      add: (list.add ?? []).map((item) => (typeof item === 'string' ? { type: item } : item)),
    };
  };

  function check({ location, timeOfDay, props }) {
    if (location !== OPEN_FIELD && !Object.hasOwn(LOCATIONS, location)) {
      throw new Error(`Unknown location "${location}". Use one of: ${[OPEN_FIELD, ...Object.keys(LOCATIONS)].join(', ')}.`);
    }
    if (!Object.hasOwn(TIMES_OF_DAY, timeOfDay)) {
      throw new Error(`Unknown time of day "${timeOfDay}". Use one of: ${Object.keys(TIMES_OF_DAY).join(', ')}.`);
    }
    const { hide, add } = listOf(props);
    for (const type of [...hide, ...add.map((item) => item.type)]) {
      if (!Object.hasOwn(PROPS, type)) throw new Error(`Unknown prop "${type}". Use one of: ${PROP_TYPES.join(', ')}.`);
    }
  }

  function build(options = {}) {
    const given = Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined));
    const moved = given.location !== undefined && given.location !== settings.location;
    const next = { ...settings, ...(moved && { wallColor: null, props: null }), ...given };
    next.seed = String(next.seed);
    next.timeOfDay = String(next.timeOfDay).toLowerCase();
    check(next);
    settings = next;
    if (moved) doorHeld = false;
    return refresh();
  }

  /** Builds what has to show now, unless it is there already. */
  function refresh() {
    const away = driving && settings.location !== VEHICLE_LOCATION;
    shown = away ? { ...settings, location: VEHICLE_LOCATION, wallColor: null, props: null } : settings;
    const key = JSON.stringify(shown);
    if (key !== built) {
      clear();
      construct(shown);
      built = key;
    }
    rest();
    unframe();
    return env;
  }

  function construct({ location, seed, timeOfDay: time, wallColor, props }) {
    if (location === OPEN_FIELD) {
      room.value.set(0, 0, 0);
      look = fieldLook(time);
      object.visible = false;
      return;
    }
    const { hide, add } = listOf(props);
    const { kind, ground, far, lamps: spots = ROOM_LAMPS, build: furnish } = LOCATIONS[location];
    // Every part has dice of its own, so an override or another time of day changes
    // nothing else.
    const diceFor = (part) => createDice(`${seed}|${location}|${part}`, `${location}|${part}`);
    const p = paletteOf(location, wallColor);
    const sky = SKIES[time];
    if (far) room.value.set(0, 0, 0);
    else room.value.set(ROOM.right, ROOM.back, ROOM.height);
    const k = new Kit();
    const front = new Kit(); // Between a vehicle and its camera.
    const blink = [new Kit(), new Kit()];
    const counts = {};
    const put = (type, x, z, turn, { y = 0, kit = k, added = false, ...details }) => {
      counts[type] = (counts[type] ?? 0) + 1;
      const dice = diceFor(`${type} ${counts[type]}`);
      const own = dice.colors.pick(p.accents);
      // Props with a color of their own keep it unless they get another.
      const color = details.color ?? (OWN_COLOR.has(type) ? undefined : own);
      if (!added && hide.includes(type)) return;
      kit.at(x, y, z, turn, () => PROPS[type]({ k: kit, p, dice, time, sky, blink, y, ...details, color }));
    };
    const c = {
      k, front, p, time, sky, diceFor, dice: diceFor('layout'),
      place: (type, x, z, turn = 0, details = {}) => put(type, x, z, turn, details),
      setDoor(spec) {
        door = { ...buildDoor(c, materials, spec), x: spec.x ?? ROOM.door, y: spec.y ?? 0 };
      },
      /** `x` and `z` are the middle of the seat's front edge. */
      setSeat(x, z, rotationY, { y = 0, desk = false, reach } = {}) {
        seat = { position: new THREE.Vector3(x, SEAT + y, z), rotationY, desk, reach };
      },
      /** `x` and `z` are the middle of the bed, whose head is at -x. */
      setBed(x, z) {
        bed = { position: new THREE.Vector3(x - 0.72, SEAT, z), rotationY: Math.PI / 2 };
      },
    };
    furnish(c);
    if (far) buildSurroundings(c, far);
    add.forEach(({ type, at: [x, z] = [3.2, -3.6], turn = 0, ...details }) => put(type, x, z, turn, { ...details, added: true }));

    nearby = front.bake(materials);
    blinking = blink.map((kit) => kit.bake(materials));
    content.add(k.bake(materials), nearby, ...blinking);
    if (door) content.add(door.object);
    if (far) {
      const { kit, dome } = buildSky(diceFor('sky'), diceFor('night sky'), time);
      const mesh = new THREE.Mesh(dome, domeMaterial);
      mesh.renderOrder = -1;
      content.add(mesh, kit.bake(skyMaterials));
    }

    const strength = LIGHTING[kind][time].lamp;
    lamps.forEach((light, i) => {
      light.position.set(...spots[i]);
      light.color.setRGB(...LAMP_COLOR.map((value) => value * strength));
    });
    look = lookOf(kind, time, {
      indoor: !far,
      ground: ground ?? p.floor,
      backdrop: far ? sky.low : lighter(p.wall, 0.55),
    });
    reflection.visible = !far;
    reflection.material.uniforms.strength.value = GLOSS[location] ?? 0.2;
    foreground.material.map?.dispose();
    foreground.material.map = foregroundTexture(FOREGROUND[location] ?? 'chair', p.b);
    foreground.material.color.copy(look.ambient).add(look.sun);
    object.visible = true;
  }

  /** The set in its normal place, around the characters. */
  function unframe() {
    set.position.set(0, 0, 0);
    set.rotation.y = 0;
    if (nearby) nearby.visible = true;
  }

  /** Puts away what only an action uses, and the door where it was left. */
  function rest() {
    pen.visible = false;
    paper.visible = false;
    if (!door) return;
    door.pivot.rotation.y = doorHeld ? DOOR.open : 0;
    door.handle.position.y = DOOR_ACTION.handleY * RIG.scale;
    door.handle.rotation.z = 0;
  }

  const env = {
    object,
    build,
    unframe,
    /** Lets the floor, which belongs to the scene, look painted like the set on it. */
    paintFloor: (material) => paintGround(material, room.value, shown.location !== OPEN_FIELD),

    get location() { return settings.location; },
    get seed() { return settings.seed; },
    get timeOfDay() { return settings.timeOfDay; },

    /** Whether the characters are in a set rather than the open field. */
    get active() { return shown.location !== OPEN_FIELD; },

    /** Takes vehicles to the city street, and everybody back to the chosen location. */
    setDriving(value) {
      driving = Boolean(value);
      return refresh();
    },

    /** Where the characters stand: the open middle of the stage. */
    get characterAnchor() {
      if (!env.active) return { x: 0, y: 0, z: 0 };
      return { ...CHARACTER_SPOT, y: LOCATIONS[shown.location].lift ?? 0 };
    },
    /** On the sidewalk of city_street, null elsewhere. */
    get sidewalkAnchor() { return shown.location === VEHICLE_LOCATION ? env.characterAnchor : null; },
    /** In front of the door, for open_door. Null where there is none. */
    get doorAnchor() {
      if (!door) return null;
      return { position: new THREE.Vector3(door.x - DOOR.width / 2 + 1.8, door.y, BACK + 1.5), rotationY: Math.PI };
    },
    /** The middle of a seat's front edge: { position, rotationY, desk }. Null without one. */
    get seatAnchor() { return seat; },
    /** On top of a mattress, with the feet towards `rotationY`. Null without one. */
    get bedAnchor() { return bed; },

    /** Framing for this location at an aspect ratio: { fov, zoom, y, above }. */
    defaultCameraPose(aspect) {
      const { fov, tallFov, ...pose } = { ...CAMERA_POSE, ...LOCATIONS[shown.location]?.camera };
      return { ...pose, fov: lerp(tallFov, fov, THREE.MathUtils.smoothstep(aspect, 0.5625, 1.4)) };
    },

    /** Whether there is a door for open_door. */
    get hasDoor() { return Boolean(door); },

    /** Keeps the door open, or closed. It lasts until the location changes. */
    setDoorOpen(isOpen) {
      doorHeld = Boolean(isOpen);
      rest();
    },

    /** Swings the door for this frame, from 0 (closed) to 1 (open). Call it after update(). */
    swingDoor(amount) {
      if (door) door.pivot.rotation.y = DOOR.open * clamp(amount, 0, 1);
    },

    /** Hides what stands between the camera and the street, for shots of the traffic. */
    showNearby(visible) {
      if (nearby) nearby.visible = visible;
    },

    /**
     * Puts a blurred piece of the set into a bottom corner of the picture, left (-1) or
     * right (1), or takes it away (0). It reaches `room` of the picture's width into it. Call it once the camera stands where it films from.
     */
    frameForeground(camera, side, room = 0.16) {
      foreground.visible = Boolean(side) && env.active;
      if (!foreground.visible) return;
      camera.layers.enable(1);
      const depth = 1;
      const high = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const wide = high * camera.aspect;
      const size = Math.min(high * 0.62, wide * 0.5);
      foreground.scale.set(size * side, size, 1);
      foreground.position.set(side * (wide * (0.5 - room) + size * 0.42), -high / 2 + size * 0.3, -depth).applyMatrix4(camera.matrixWorld);
      foreground.quaternion.copy(camera.quaternion);
    },

    /** Colors of the lights, the sky and the ground. The scene applies them. */
    get look() { return look; },

    /** Call this first in every frame, before the others here. */
    update(time) {
      rest();
      blinking.forEach((group, i) => {
        group.visible = Math.floor(time / 0.5) % 2 === i;
      });
    },

    /** Turns the street so that a vehicle at the origin, turned by `yaw`, drives in its lane. */
    frameVehicle({ yaw }) {
      const turn = Math.PI / 2 + yaw;
      set.rotation.y = turn;
      set.position.set(-STREET.lane * Math.sin(turn), 0, -STREET.lane * Math.cos(turn));
      nearby.visible = false;
    },

    /**
     * Poses a hero `time` seconds into open_door at the set's own door, and swings it with
     * him from 0 to 85 degrees. Returns where he is, and the `orbit` of a camera that sees
     * both.
     */
    useDoor(hero, time) {
      const { x, z, handleX, handleY, handleZ, leverTurn, pushed, angle, pressed } = DOOR_ACTION;
      const tall = RIG.scale * hero.height;
      const wide = tall * hero.width;
      // He stands where his hand meets the lever.
      const stand = new THREE.Vector3(
        -DOOR.handle - (x - handleX) * wide,
        0,
        -DOOR.grip - (z - handleZ) * tall,
      ).applyAxisAngle(UP, Math.PI).add(door.object.position);
      hero.setAction('open_door', time, { turn: Math.PI, x: stand.x });
      hero.object.position.y += stand.y;
      hero.object.position.z = stand.z;

      // His hand takes it the first bit of the way, and then it swings on by itself.
      const reach = (at) => Math.asin(Math.min(1, (Math.sin(pushed(at)) * (handleX - 0.1) * tall) / DOOR.handle));
      const last = 10;
      const swung = (angle(time) - pushed(time)) / (angle(last) - pushed(last));
      const push = reach(time);
      door.pivot.rotation.y = push + (DOOR.open - push) * swung;
      door.handle.position.y = handleY * tall;
      door.handle.rotation.z = leverTurn * pressed(time);
      return { position: stand, orbit: 0.7 };
    },

    /** Poses a hero for sit, stand or write on the set's own seat. Returns where he is. */
    useSeat(hero, name, time) {
      const tall = RIG.scale * hero.height;
      const { position: edge, rotationY: turn, reach = 0 } = seat; // `reach` is for a desk further away.
      const base = edge.y - SEAT;
      const forward = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
      const root = edge.clone().addScaledVector(forward, 0.2).setY(base);
      const pose = { turn, x: root.x };
      if (name === 'write') {
        // The desk is higher above the seat than in the action's own props.
        const lean = 0.2;
        const raise = (TABLE - SEAT) / tall - 0.41;
        const stoop = 0.5; // How far his shoulders are bent over the desk.
        const further = reach / tall;
        const { leftY, leftZ, rightY, rightZ } = actionPose(name, time);
        Object.assign(pose, {
          leftY: leftY + raise * Math.cos(lean) + further * Math.sin(stoop), leftZ: leftZ - raise * Math.sin(lean) + further * Math.cos(stoop),
          rightY: rightY + raise * Math.cos(lean) + further * Math.sin(stoop), rightZ: rightZ - raise * Math.sin(lean) + further * Math.cos(stoop),
        });
      }
      hero.setAction(name, time, pose);
      // His feet only leave the floor once he sits.
      const seated = { sit: progress(time, 0.5, 1.4), stand: 1 - progress(time, 0.4, 1.4) }[name] ?? 1;
      hero.object.position.y += base + (SEAT - 0.42 * tall) * seated;
      hero.object.position.z = root.z;
      if (name === 'write') {
        holdPen(hero, (TABLE + base - hero.object.position.y) / tall);
        paper.visible = true;
        paper.position.copy(root).addScaledVector(forward, 0.5 + reach).setY(TABLE + base);
        paper.rotation.y = turn;
      }
      // Seats that face the side are seen from there.
      const orbit = Math.abs(turn) > 1 ? turn * 0.62 : turn * 0.3;
      return { position: root.clone().setY(base + 0.3), orbit };
    },

    /** Poses a hero for sleep or stretch on top of the set's own bed. Returns where he is. */
    useBed(hero, name, time) {
      const { position, rotationY } = bed;
      const asleep = name === 'sleep';
      // Everybody's head lands on the pillow, whatever their height.
      const x = asleep ? position.x - 1.28 * (1 - hero.height) : position.x + 0.5;
      hero.setAction(name, time, { turn: asleep ? rotationY : 0.15, x });
      const lift = asleep ? SEAT - 0.42 * RIG.scale * hero.height : SEAT;
      hero.object.position.y += lift;
      hero.object.position.z = position.z;
      return { position: new THREE.Vector3(x, lift, position.z), orbit: 0 };
    },
  };

  /** The pen leans back over his hand, with its nib on a desk `deskY` above his root. */
  function holdPen(hero, deskY) {
    const nib = 0.16;
    const lean = new THREE.Vector3(-0.3, 0.8, -0.4).normalize();
    const grip = hero.rightHandGrip;
    grip.add(pen);
    grip.parent.updateMatrix();
    const above = grip.position.clone().applyMatrix4(grip.parent.matrix).y - deskY - 0.014;
    const axis = lean.clone().applyQuaternion(grip.parent.quaternion.clone().invert());
    pen.position.copy(axis).multiplyScalar(nib - above / lean.y);
    pen.quaternion.setFromUnitVectors(UP, axis);
    pen.visible = true;
  }

  return build();
}
