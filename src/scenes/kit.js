import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OUTLINE_COLOR, paintRamp, toonMaterial } from '../engine/characterSystem/toon.js';
import { PAINT_TILE, paintMaterial } from './paint.js';

/*
 * What every set is made of: sizes, dice, lights, skies, colors, and the kit that bakes boxes,
 * bricks, tiles, leaves and letters into a few meshes.
 */

export const UP = new THREE.Vector3(0, 1, 0);
export const TAU = Math.PI * 2;
export const { clamp, lerp } = THREE.MathUtils;

/** Sizes for a character about 3 high. */
export const SEAT = 1.1;
export const SEAT_DEPTH = 1.85;
export const TABLE = 1.75;
export const TABLE_DEPTH = 2.2;
export const TALL = 5.2; // Shelves, lockers and fridges.
export const DOOR = { width: 2.3, height: 4.8, open: THREE.MathUtils.degToRad(85), handle: 2.05, grip: 0.24 };
export const ROOM = { left: -7.5, right: 7.5, back: -7, front: 6, height: 8, thick: 0.35, overlap: 0.1, door: -5.3 };

/** Fewer sides for what is small, to keep phones fast. */
export const roundness = (size) => (size < 0.12 ? 8 : size < 0.3 ? 12 : 16);
export const mix = (from, to, amount) => `#${new THREE.Color(from).lerp(new THREE.Color(to), amount).getHexString()}`;
export const darker = (color, amount = 0.2) => mix(color, '#3A2E5C', amount);
export const lighter = (color, amount = 0.4) => mix(color, '#FFFFFF', amount);
export const easeInOut = (t) => t * t * (3 - 2 * t);
export const progress = (time, from, to) => easeInOut(clamp((time - from) / (to - from), 0, 1));

/* ---------------------------------- Seeds --------------------------------- */

/**
 * Dice that always fall the same way for the same text. Those of a seed only decide shapes
 * and places. Colors come from `dice.colors`, which every seed shares: see `part`.
 */
export function createDice(text, part = null) {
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

/* --------------------------------- Lighting ------------------------------- */

/*
 * `shade` is what surfaces get out of the light and `sun` the main light. `lamp` is the
 * strength of up to two warm lamps, which make pools of light around them. Together they
 * stay near 1, which shows colors unchanged. `skin` is how white skin looks in that light.
 */
export const LIGHTING = {
  field: {
    day: { shade: [0.58, 0.57, 0.68], sun: [0.42, 0.43, 0.32], skin: '#FFFFFF' },
    sunset: { shade: [0.6, 0.5, 0.58], sun: [0.4, 0.33, 0.2], skin: '#FFF0E4' },
    night: { shade: [0.4, 0.44, 0.68], sun: [0.25, 0.27, 0.27], skin: '#D3D9FF' },
  },
  sunny: {
    day: { shade: [0.5, 0.52, 0.66], sun: [0.54, 0.5, 0.34], lamp: 0, skin: '#FFFFFF' },
    sunset: { shade: [0.55, 0.44, 0.54], sun: [0.48, 0.34, 0.16], lamp: 0.08, skin: '#FFF0E2' },
    night: { shade: [0.34, 0.38, 0.62], sun: [0.24, 0.27, 0.3], lamp: 0.3, skin: '#CDD4FF' },
  },
  cozy: {
    day: { shade: [0.62, 0.59, 0.62], sun: [0.4, 0.39, 0.33], lamp: 0, skin: '#FBF1EE' },
    sunset: { shade: [0.6, 0.49, 0.5], sun: [0.38, 0.3, 0.18], lamp: 0.12, skin: '#FFEFE2' },
    night: { shade: [0.47, 0.43, 0.53], sun: [0.26, 0.24, 0.2], lamp: 0.34, skin: '#E3DAEE' },
  },
  crisp: {
    day: { shade: [0.62, 0.63, 0.69], sun: [0.39, 0.37, 0.3], lamp: 0, skin: '#F9F4F8' },
    sunset: { shade: [0.62, 0.53, 0.56], sun: [0.37, 0.3, 0.2], lamp: 0.06, skin: '#FDEFE8' },
    night: { shade: [0.5, 0.54, 0.68], sun: [0.27, 0.26, 0.24], lamp: 0.2, skin: '#DADDF7' },
  },
  workshop: {
    day: { shade: [0.5, 0.48, 0.56], sun: [0.34, 0.32, 0.28], lamp: 0.24, skin: '#F3EAEE' },
    sunset: { shade: [0.5, 0.42, 0.48], sun: [0.32, 0.26, 0.18], lamp: 0.26, skin: '#F9E8DE' },
    night: { shade: [0.38, 0.38, 0.52], sun: [0.22, 0.22, 0.22], lamp: 0.4, skin: '#D6D5F0' },
  },
  cinema: {
    day: { shade: [0.5, 0.45, 0.6], sun: [0.28, 0.27, 0.3], lamp: 0.2, skin: '#E0D7EE' },
    sunset: { shade: [0.49, 0.43, 0.58], sun: [0.28, 0.25, 0.27], lamp: 0.2, skin: '#E2D5E8' },
    night: { shade: [0.44, 0.42, 0.6], sun: [0.26, 0.26, 0.3], lamp: 0.22, skin: '#D5CFF0' },
  },
};
export const LAMP_COLOR = [1, 0.84, 0.5];

export const SKIES = {
  day: {
    top: '#2A8FE8', low: '#BFE6FA', cloud: '#FFFFFF', peak: '#8C9DB8', snow: '#F4F8FF', hill: '#6FBF55', city: '#8FB4DA',
    tree: '#4FA63C', roof: '#D9633F', wall: '#F4D9A0', grass: '#5FB63A', glass: '#7CC7EE',
  },
  sunset: {
    top: '#5E4FB0', low: '#FFB272', cloud: '#FFD2B8', peak: '#8A6C9C', snow: '#FFD9C4', hill: '#A08A4C', city: '#B98AA8',
    tree: '#7F8A3E', roof: '#B34C4A', wall: '#F0AE78', grass: '#8FA23E', glass: '#FFC36A',
  },
  night: {
    top: '#0C1440', low: '#2F4088', cloud: '#46569A', peak: '#3A4A80', snow: '#8E9CCB', hill: '#21405E', city: '#27336E',
    tree: '#1F4A54', roof: '#41305F', wall: '#434E8C', grass: '#3E7A58', glass: '#FFD766',
  },
};
export const FIELD = {
  day: { sky: '#b9dcf2', ground: '#a9dba0' },
  sunset: { sky: '#FFC9A3', ground: '#B9CF8E' },
  night: { sky: '#2C3A78', ground: '#7FB49A' },
};
/** From the front left and halfway up the sky, so that shadows are long, hard and slanted. */
export const SUN = { indoor: [-20, 27, 24], outdoor: [-27, 29, 23] };
export const SHADOWS = { indoor: [-12, 12, 12, -9, 5, 75], outdoor: [-23, 23, 17, -13, 5, 90] };
export const HORIZON = 120;

/* ------------------------------ Building blocks --------------------------- */

/** Pixel letters, five rows each. Drawn, so they never depend on a font. */
export const LETTERS = Object.fromEntries(Object.entries({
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
export const glyph = (letter) => LETTERS[letter] ?? LETTERS[' '];
/** The width of a text in pixels. */
export const textWidth = (words) => [...words].reduce((sum, letter) => sum + glyph(letter)[0].length + 1, -1);

/** Same numbers for the same place, so what is painted there never moves. */
export const scatter = (...at) => {
  const value = Math.sin(at.reduce((sum, part, i) => sum + part * [12.9898, 78.233, 37.719, 9.151][i], 0.5)) * 43758.5453;
  return value - Math.floor(value);
};
export const HSL = {};
export const isLeaf = (color) => {
  const { h, s } = new THREE.Color(color).getHSL(HSL);
  return h > 0.22 && h < 0.43 && s > 0.27;
};
export const isWood = (color) => {
  const { h, s, l } = new THREE.Color(color).getHSL(HSL);
  return h > 0.05 && h < 0.115 && s > 0.2 && s < 0.88 && l > 0.1 && l < 0.5;
};
/** How much of the shading, the wood grain and the leaves a surface takes. */
export const PAINTS = { brush: [0.02, 0, 0], wood: [0, 0.5, 0], leaf: [0, 0, 0.6], faint: [0, 0, 0], none: [0, 0, 0] };

const HERE = new THREE.Vector3();

/**
 * Collects the parts of a set and bakes them into a few meshes: a whole location then
 * takes no more draw calls than one character. Boxes and cylinders are placed by the
 * middle of their bottom, balls by their middle.
 *
 * Layers: 'solid' casts and receives shadows and gets a thin ink line in a dark shade of its
 * own color, 'floor' and 'wall' only receive shadows, 'glow' shines by itself and 'haze' is
 * see-through. Leaves, walls and everything far away stay without a line.
 */
export class Kit {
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
    geometry.userData.type = source instanceof THREE.BoxGeometry ? 'box' : source.type === 'CylinderGeometry' ? 'cylinder' : 'other';
    this.paint(geometry, layer, matrix, color, paint);
    if (layer === 'solid') this.hull(geometry, matrix, paint === 'leaf');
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
      const depth = layer === 'solid' || layer === 'wall' ? clamp(tall / 1.6, 0, 1) * 0.17 : 0;
      for (let i = 0; i < count; i += 1) {
        const low = depth * (1 - (position.getY(i) - min.y) / (tall || 1)) ** 1.4;
        colors.set([r * (1 - low * 1.15), g * (1 - low * 1.1), b * (1 - low * 0.55)], i * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    } else if (matrix) geometry.applyMatrix4(matrix);
    geometry.applyMatrix4(this.matrix);
    this.parts[layer].push(geometry);
  }

  /** Which way each corner moves to make room for the ink line around a shape. */
  hull(geometry, matrix, none) {
    const { position, normal } = geometry.attributes;
    const values = new Float32Array(position.count * 3);
    if (!none) {
      const { type } = geometry.userData;
      geometry.computeBoundingBox();
      const thin = geometry.boundingBox.getSize(new THREE.Vector3()).toArray().sort((a, b) => b - a)[0] < 0.35 ? 0.5 : 1;
      const turn = matrix ? this.matrix.clone().multiply(matrix) : this.matrix;
      const out = new THREE.Vector3();
      for (let i = 0; i < position.count; i += 1) {
        out.fromBufferAttribute(normal, i);
        if (type === 'box') out.set(Math.sign(position.getX(i)), Math.sign(position.getY(i)), Math.sign(position.getZ(i)));
        else if (type === 'cylinder') {
          const round = Math.hypot(position.getX(i), position.getZ(i)) || 1;
          out.set(position.getX(i) / round, Math.sign(position.getY(i)), position.getZ(i) / round);
        }
        out.multiplyScalar(thin).applyMatrix4(turn).sub(HERE.setFromMatrixPosition(turn)).toArray(values, i * 3);
      }
    }
    geometry.setAttribute('hull', new THREE.BufferAttribute(values, 3));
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
  box([w, h, d], [x, y, z], color, { r = 0.04, tilt, layer = 'solid', paint } = {}) {
    const matrix = new THREE.Matrix4();
    if (tilt) matrix.makeRotationFromEuler(new THREE.Euler(...tilt));
    matrix.setPosition(x, y + h / 2, z);
    const radius = Math.min(r, Math.min(w, h, d) * 0.45);
    const shape = radius > 0.012 ? new RoundedBoxGeometry(w, h, d, radius > 0.08 ? 3 : 1, radius) : new THREE.BoxGeometry(w, h, d);
    this.push(layer, shape, matrix, color, paint);
  }

  cyl([top, bottom, h], [x, y, z], color, { tilt, layer = 'solid', sides = 18 } = {}) {
    const matrix = new THREE.Matrix4();
    if (tilt) matrix.makeRotationFromEuler(new THREE.Euler(...tilt));
    matrix.setPosition(x, y + h / 2, z);
    this.push(layer, new THREE.CylinderGeometry(top, bottom, h, sides), matrix, color);
  }

  ball([rx, ry, rz], [x, y, z], color, { layer = 'solid', sides = roundness(Math.max(rx, ry, rz)), crown = true, tilt, shift } = {}) {
    const matrix = new THREE.Matrix4();
    if (tilt) matrix.makeRotationFromEuler(new THREE.Euler(...tilt));
    matrix.setPosition(x + (shift?.[0] ?? 0), y + (shift?.[1] ?? 0), z + (shift?.[2] ?? 0));
    this.push(layer, new THREE.SphereGeometry(1, sides, Math.ceil(sides * 0.6)).scale(rx, ry, rz), matrix, color);
    if (crown && Math.min(rx, ry, rz) > 0.28 && isLeaf(color)) this.foliage([rx, ry, rz], [x, y, z], color, layer);
  }

  /** Round clumps of leaves all over a crown, lit from above as one. */
  foliage([rx, ry, rz], [x, y, z], color, layer) {
    const count = layer === 'glow' ? 14 : 30;
    for (let i = 0; i < count; i += 1) {
      const up = 1 - (2 * (i + 0.5)) / count;
      const angle = i * 2.39996 + scatter(x, y, z) * TAU;
      const ring = Math.sqrt(1 - up * up);
      const s = lerp(0.3, 0.44, scatter(i, x, z));
      const tone = scatter(z, i, y) * 0.14;
      const paint = up > -0.1 ? mix(color, '#E4F06A', clamp(up, 0, 1) * 0.2 + tone * 0.8) : mix(color, '#12384A', 0.14 - up * 0.24 + tone);
      const at = [x + Math.cos(angle) * ring * rx * 0.78, y + up * ry * 0.78, z + Math.sin(angle) * ring * rz * 0.78];
      const clump = new THREE.SphereGeometry(1, 11, 8).scale(rx * s, ry * s * 0.92, rz * s).translate(...at);
      // Lit as one crown rather than as many little balls.
      const { position, normal } = clump.attributes;
      const out = new THREE.Vector3();
      for (let j = 0; j < position.count; j += 1) {
        out.set((position.getX(j) - x) / rx, (position.getY(j) - y) / ry, (position.getZ(j) - z) / rz).normalize();
        out.lerp(new THREE.Vector3().fromBufferAttribute(normal, j), 0.55).normalize();
        normal.setXYZ(j, out.x, out.y, out.z);
      }
      this.push(layer, clump, null, paint, 'leaf');
    }
  }

  /**
   * Bricks, tiles, boards or slabs in rows, over the joints between them. They fill `w`,
   * [from, to], and `h`, [low, high], on a wall that faces +z at `z`, leaving out `holes`,
   * [from, to, low, high]. On a `floor`, `h` is along z and `z` is a level like in flat().
   * `size` is one piece, `shift` how far every other row moves, `gap` the joint, `vary` how
   * different the pieces are and `colorAt(column, row)` gives a piece a color of its own.
   */
  courses({ w, h, z = 0, size, shift = 0.5, gap = 0.05, color, joint = lighter(color, 0.45), vary = 0.16, holes = [], floor = false, colorAt, layer = floor ? 'floor' : 'wall' }) {
    const [points, colors] = [[], []];
    const lift = floor ? 0.0008 * z : z;
    const quad = (x0, x1, y0, y1, raise, paint, relief) => {
      const at = floor
        ? [[x0, lift + raise, y1], [x1, lift + raise, y1], [x1, lift + raise, y0], [x0, lift + raise, y0]]
        : [[x0, y0, lift + raise], [x1, y0, lift + raise], [x1, y1, lift + raise], [x0, y1, lift + raise]];
      const { r, g, b } = new THREE.Color(paint);
      const light = relief ? [0.84, 0.84, 1.06, 1.06] : [1, 1, 1, 1];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        points.push(...at[i]);
        colors.push(r * light[i], g * light[i], b * light[i]);
      }
    };
    const rows = Math.ceil((h[1] - h[0]) / size[1] - 0.001);
    for (let row = 0; row < rows; row += 1) {
      const [y0, y1] = [h[0] + row * size[1], Math.min(h[1], h[0] + (row + 1) * size[1])];
      // Where a hole only takes part of a row, the row is cut there.
      const cuts = [y0, ...holes.flatMap((hole) => [hole[2], hole[3]]).filter((y) => y > y0 + 0.001 && y < y1 - 0.001).sort((a, b) => a - b), y1];
      for (let part = 1; part < cuts.length; part += 1) {
        const [low, high] = [cuts[part - 1], cuts[part]];
        let free = [[...w]];
        for (const [from, to, bottom, top] of holes) {
          if (top <= low + 0.001 || bottom >= high - 0.001) continue;
          free = free.flatMap(([a, b]) => [[a, Math.min(b, from)], [Math.max(a, to), b]].filter(([c, d]) => d - c > 0.01));
        }
        for (const [a, b] of free) {
          quad(a, b, low, high, 0, joint, false);
          const start = w[0] - (row % 2 ? shift * size[0] : 0);
          for (let column = Math.floor((a - start) / size[0]); start + column * size[0] < b; column += 1) {
            const [x0, x1] = [Math.max(a, start + column * size[0] + gap / 2), Math.min(b, start + (column + 1) * size[0] - gap / 2)];
            const [bottom, top] = [Math.max(low, y0 + gap / 2), Math.min(high, y1 - gap / 2)];
            if (x1 - x0 < 0.02 || top - bottom < 0.01) continue;
            const tone = scatter(column, row, size[0]) - 0.5;
            const own = colorAt?.(column, row) ?? color;
            quad(x0, x1, bottom, top, floor ? 0.0004 : 0.006, tone < 0 ? darker(own, -tone * vary * 2) : lighter(own, tone * vary), !floor && size[1] < 0.5);
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
    geometry.computeVertexNormals();
    this.push(layer, geometry);
  }

  /** A roof with two slopes over `w` × `d`, its ridge along x. Its origin is the middle of its bottom. */
  gable([w, h, d], [x, y, z], color, { layer = 'solid', over = 0.35 } = {}) {
    const half = d / 2 + over;
    const shape = new THREE.Shape([[-half, 0], [half, 0], [0, h]].map(([a, b]) => new THREE.Vector2(a, b)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: w + 2 * over, bevelEnabled: false }).translate(0, 0, -w / 2 - over);
    this.push(layer, geometry, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(x, y, z), color, 'none');
  }

  /** Blades of grass around x, z. */
  tuft(x, z, color, size = 1) {
    for (let i = 0; i < 5; i += 1) {
      const lean = (i - 2) * 0.2;
      const h = (0.5 - Math.abs(i - 2) * 0.07) * size;
      this.cyl([0, 0.055 * size, h], [x + lean * 0.4 * size, 0, z + (i % 2) * 0.06], i % 2 ? darker(color, 0.14) : mix(color, '#E4F06A', 0.25), { tilt: [0, 0, -lean * 1.4], layer: 'floor', sides: 4 });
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
    this.push('wall', new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).translate(0, 0, -thick), null, color, 'none');
  }

  bake(materials) {
    const group = new THREE.Group();
    for (const [layer, parts] of Object.entries(this.parts)) {
      if (!parts.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(parts), materials[layer]);
      mesh.castShadow = layer === 'solid';
      mesh.receiveShadow = layer === 'floor' || layer === 'wall' || layer === 'solid';
      group.add(mesh);
      if (layer === 'solid') group.add(new THREE.Mesh(mesh.geometry, materials.ink));
      for (const part of parts) part.dispose();
    }
    return group;
  }
}

/** The line around things: a dark shade of their own color, about as thin far away as close by. */
function inkMaterial(options) {
  const material = new THREE.MeshBasicMaterial({ ...options, vertexColors: true, toneMapped: false, side: THREE.BackSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.ink = { value: new THREE.Color(OUTLINE_COLOR) };
    shader.vertexShader = `attribute vec3 hull;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed += hull * clamp(-0.0015 * (modelViewMatrix * vec4(position, 1.0)).z + 0.004, 0.0, 0.05);`);
    shader.fragmentShader = `uniform vec3 ink;\n${shader.fragmentShader}`.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(ink, diffuseColor.rgb * 0.45, 0.4);`);
  };
  material.customProgramCacheKey = () => 'ink of sets';
  return material;
}

/** One of each for all sets, so switching locations compiles nothing again. */
export function createMaterials(room, options = {}) {
  const basic = (settings) => new THREE.MeshBasicMaterial({ toneMapped: false, ...options, ...settings });
  const toon = paintMaterial(toonMaterial('#FFFFFF', { vertexColors: true, gradientMap: paintRamp, ...options }), { room });
  return {
    solid: toon,
    floor: toon,
    wall: toon,
    ink: inkMaterial(options),
    glow: paintMaterial(basic({ vertexColors: true }), { room, corners: false }),
    haze: basic({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  };
}

export const METAL = '#B4BECD';
export const STEEL = '#76839B';
export const DARK = '#3A3354';
export const PAPER = '#F4F1E8';
export const LEAF = '#4FA83A';
export const GOLD = '#FFD766';
export const RED = '#E8453C';
export const GLASS = '#CDEBFA';
export const LAMPLIGHT = '#FFE9A8';
export const SCREEN = '#8FD3F7';

/** Keeps a chosen wall color dark enough for white heads. */
export function wallTint(color) {
  const { r, g, b } = new THREE.Color(color);
  return Math.min(r, g, b) > 0.72 ? mix(color, '#9DC9E0', 0.5) : color;
}

/** The strong colors of furniture, doors and signs. */
export const COLORS = {
  red: '#E0483A', orange: '#F08A3C', yellow: '#F5B82E', green: '#3E9E58', teal: '#1F9C94', blue: '#2F78D0', navy: '#2F4684',
  purple: '#7E5BC2', pink: '#E5709A', cream: '#F1DDB0', brick: '#C4633F', stone: '#CFC4B2',
};
export const ACCENTS = ['#E0483A', '#F08A3C', '#F5B82E', '#3E9E58', '#1F9C94', '#2F78D0', '#7E5BC2', '#E5709A'];
export const OAK = '#C98A4B';
export const BIRCH = '#DFAE70';
export const WALNUT = '#8A5330';
