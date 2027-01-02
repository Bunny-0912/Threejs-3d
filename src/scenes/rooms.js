import * as THREE from 'three';
import { DOOR_ACTION, RIG } from '../engine/characterSystem/heroCharacter.js';
import {
  ACCENTS, DARK, DOOR, GLASS, GOLD, HORIZON, Kit, LAMPLIGHT, METAL, ROOM, SKIES, TAU, darker, lerp, lighter, mix, scatter, textWidth,
} from './kit.js';
import { PROPS } from './props.js';

/* ------------------------------ Rooms and doors --------------------------- */

/** A crescent moon facing +z. */
export function crescent(k, radius, [x, y, z]) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0.5, TAU - 0.5, false);
  shape.absarc(radius * 0.55, 0, radius * 0.58, TAU - 1, 1, true);
  const matrix = new THREE.Matrix4().makeRotationZ(0.5).setPosition(x, y, z);
  k.push('glow', new THREE.ShapeGeometry(shape, 24), matrix, '#FFF3C4');
}

/** What shows outside the windows of a room: hills, trees and red roofs, or the moon and stars. */
export function buildOutside({ k, diceFor, time, sky }, windows) {
  const dice = diceFor('outside');
  const stars = diceFor('outside at night');
  const glow = { r: 0, layer: 'glow' };
  const far = ROOM.back - 7;
  k.fade([[-24, -1, far], [24, -1, far], [24, 11, far], [-24, 11, far]], sky.low, sky.top, 'glow');
  for (let i = 0; i < 7; i += 1) k.ball([5.5, 3 + 0.9 * Math.sin(i * 2.3), 0.3], [(i - 3) * 6.4, 0, far + 0.5], mix(sky.hill, sky.low, 0.25), { ...glow, crown: false });
  for (let i = 0; i < 12; i += 1) {
    const x = (i - 5.5) * 3 + dice.range(-0.5, 0.5);
    const h = dice.range(2.9, 3.8);
    if (i % 2) k.at(x, 0, far + 1.5, 0, () => {
      k.box([2.5, h, 1], [0, 0, 0], sky.wall, glow);
      k.gable([2.5, 1.2, 1], [0, h, 0], sky.roof, { layer: 'glow', over: 0.2 });
      for (const at of [-0.6, 0.6]) {
        k.box([0.5, 0.75, 0.05], [at, h - 1.05, 0.52], sky.glass, glow);
        for (const side of [-1, 1]) k.box([0.18, 0.75, 0.05], [at + side * 0.36, h - 1.05, 0.53], darker(sky.roof, 0.25), glow);
      }
    });
    else {
      k.box([0.35, 3, 0.35], [x, 0, far + 2], darker(sky.tree, 0.3), glow);
      k.ball([1.3, 1.4, 0.6], [x, h + 0.2, far + 2], sky.tree, glow);
    }
  }
  windows.forEach(({ x, y, h }, i) => {
    // Seen from the camera, this far out is behind the window.
    const at = x * 1.38 + (i % 2 ? -0.5 : 0.5);
    const top = 2.1 + (y + h - 2.1) * 1.38;
    if (time === 'night') {
      if (!i) crescent(k, 0.5, [at, top - 0.9, far + 0.9]);
      for (let j = 0; j < 9; j += 1) {
        const size = stars.range(0.03, 0.06);
        k.ball([size, size, 0.02], [at + stars.range(-2.4, 2.4), top - stars.range(0.1, 2), far + 0.9], '#FFFFFF', glow);
      }
    } else for (const [dx, dy, size] of [[0, 0, 0.5], [-0.55, -0.1, 0.34], [0.55, -0.08, 0.38]]) k.ball([size * 1.2, size * 0.8, 0.05], [at + dx, top - 0.8 + dy, far + 0.9], sky.cloud, glow);
  });
}

/** What shows behind an open door: a short hallway with a picture and a lamp. */
export function buildHallway(k, p, x, y = 0) {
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
export function buildDoor(c, materials, { x = ROOM.door, y = 0, style = 'panel', color = c.p.a } = {}) {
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
 * One covering of a wall that faces +z: `w` is [from, to] and `h` [low, high]. `style` is
 * plain, brick, blocks, metro, tiles, boards, planks, stripes, panels, dots, diamonds, stars
 * or leaves. `accent` is the second color of a pattern.
 */
export function coverWall(k, { w, h, z = 0.004, style = 'plain', color, accent = lighter(color, 0.22), holes = [] }) {
  const laid = (options) => k.courses({ w, h, z, color, holes, ...options });
  const tall = h[1] - h[0];
  if (style === 'brick') return laid({ size: [0.86, 0.32], gap: 0.055, joint: mix(color, '#F0DFC4', 0.62), vary: 0.26 });
  if (style === 'blocks') return laid({ size: [1.5, 0.75], gap: 0.05, joint: darker(color, 0.16), vary: 0.06 });
  if (style === 'metro') return laid({ size: [0.72, 0.36], gap: 0.04, joint: lighter(color, 0.5), vary: 0.14 });
  if (style === 'tiles') return laid({ size: [0.62, 0.62], shift: 0, gap: 0.045, joint: lighter(color, 0.45), vary: 0.12 });
  if (style === 'boards') return laid({ size: [3.4, 0.52], shift: 0.4, gap: 0.035, joint: darker(color, 0.32), vary: 0.1 });
  if (style === 'planks') return laid({ size: [0.46, tall + 1], shift: 0, gap: 0.035, joint: darker(color, 0.28), vary: 0.06 });
  if (style === 'stripes') return laid({ size: [0.52, tall + 1], shift: 0, gap: 0, joint: color, vary: 0, colorAt: (column) => (column % 2 ? accent : color) });
  laid({ size: [99, 99], shift: 0, gap: 0, joint: color, vary: 0 });
  const free = (x0, x1, y0, y1) => holes.every(([a, b, c, d]) => x1 <= a || x0 >= b || y1 <= c || y0 >= d);
  if (style === 'panels') {
    const count = Math.round((w[1] - w[0]) / 1.25);
    const wide = (w[1] - w[0]) / count;
    for (let i = 0; i < count; i += 1) {
      const x = w[0] + (i + 0.5) * wide;
      if (!free(x - wide * 0.42, x + wide * 0.42, h[0] + 0.1, h[1] - 0.1)) continue;
      k.box([wide - 0.26, tall - 0.5, 0.05], [x, h[0] + 0.3, z + 0.02], darker(color, 0.14), { r: 0.02, layer: 'wall' });
      k.box([wide - 0.4, tall - 0.64, 0.05], [x, h[0] + 0.37, z + 0.035], lighter(color, 0.08), { r: 0.02, layer: 'wall' });
    }
    return undefined;
  }
  if (style === 'plain') return undefined;
  const step = 0.92;
  for (let row = 0, y = h[0] + 0.5; y < h[1] - 0.25; y += step * 0.72, row += 1) for (let x = w[0] + 0.4 + (row % 2) * step * 0.5; x < w[1] - 0.2; x += step) {
    if (!free(x - 0.16, x + 0.16, y - 0.16, y + 0.16)) continue;
    const at = { layer: 'wall', sides: 8, crown: false };
    if (style === 'dots') k.ball([0.075, 0.075, 0.004], [x, y, z + 0.006], accent, at);
    else if (style === 'diamonds') k.box([0.17, 0.17, 0.006], [x, y - 0.085, z + 0.005], accent, { r: 0, layer: 'wall', tilt: [0, 0, Math.PI / 4] });
    else if (style === 'leaves') for (const turn of [-0.7, 0.7]) k.ball([0.05, 0.13, 0.004], [0, 0, 0], accent, { ...at, tilt: [0, 0, turn], shift: [x - turn * 0.1, y, z + 0.006] });
    else for (const turn of [0, Math.PI / 4]) k.box([0.12, 0.12, 0.006], [x, y - 0.06, z + 0.005 + turn * 0.001], accent, { r: 0, layer: 'wall', tilt: [0, 0, turn] });
  }
  return undefined;
}

/** The floor of a room: planks, herringbone, tiles, checker, terrazzo, slabs or carpet. */
export function coverFloor(k, { w, h, style = 'planks', color, accent = lighter(color, 0.5) }) {
  const laid = (options) => k.courses({ w, h, z: 1, color, floor: true, ...options });
  if (style === 'planks') {
    // Real boards with grain, over their dark joints.
    k.flat([w[1] - w[0], h[1] - h[0]], [(w[0] + w[1]) / 2, (h[0] + h[1]) / 2], darker(color, 0.42), 1, 'none');
    for (let z = h[0], row = 0; z < h[1] - 0.01; z += 0.72, row += 1) for (let x = w[0] - (row % 3) * 1.3; x < w[1]; x += 3.9) {
      const [a, b] = [Math.max(x, w[0]) + 0.015, Math.min(x + 3.9, w[1]) - 0.015];
      const end = Math.min(z + 0.72, h[1]);
      const tone = scatter(x, row, 3) - 0.5;
      if (b - a > 0.05) k.flat([b - a, end - z - 0.03], [(a + b) / 2, (z + end) / 2], tone < 0 ? darker(color, -tone * 0.26) : lighter(color, tone * 0.2), 1.6, 'wood');
    }
  } else if (style === 'herringbone') laid({ size: [0.5, 1.5], shift: 0.5, gap: 0.03, joint: darker(color, 0.35), vary: 0.24 });
  else if (style === 'checker') laid({ size: [1.1, 1.1], shift: 0, gap: 0.03, joint: darker(color, 0.2), vary: 0.04, colorAt: (column, row) => ((column + row) % 2 ? accent : color) });
  else if (style === 'slabs') laid({ size: [2.5, 2.2], shift: 0, gap: 0.05, joint: darker(color, 0.3), vary: 0.07 });
  else if (style === 'tiles') laid({ size: [1.15, 1.15], shift: 0, gap: 0.04, joint: darker(color, 0.16), vary: 0.09 });
  else k.flat([w[1] - w[0], h[1] - h[0]], [(w[0] + w[1]) / 2, (h[0] + h[1]) / 2], color, 1, 'none');
  if (style !== 'terrazzo') return;
  for (let i = 0; i < 420; i += 1) {
    const [x, z] = [lerp(w[0] + 0.1, w[1] - 0.1, scatter(i, 1)), lerp(h[0] + 0.1, h[1] - 0.1, scatter(i, 2))];
    const s = lerp(0.04, 0.1, scatter(i, 3));
    k.at(x, 0, z, scatter(i, 4) * 3, () => k.flat([s, s * 0.7], [0, 0], [darker(color, 0.3), accent, '#FFFFFF', '#C98A6B'][i % 4], 1.6, 'none'));
  }
}

/**
 * Four-square walls with a ceiling, and a door on the left of the back wall. Each wall has an
 * `upper` covering and, up to the `rail`, a `lower` one: see coverWall(). `windows` are
 * [{ x, y, w, h, curtains }], in the back wall, and `opening` is [from, to, top] of a hole in
 * it that reaches the floor. `beams` adds wooden beams to the ceiling.
 */
export function buildRoom(c, {
  floor = 'planks', floorAccent, upper = 'plain', lower, rail = 2.1, lowerColor = darker(c.p.wall, 0.24), accent, trim = c.p.trim,
  windows = [], opening, door = {}, sunlit = true, beams = false,
} = {}) {
  const { k, p, place, setDoor } = c;
  const { left, right, back, front, height, overlap, door: doorX } = ROOM;
  const width = right - left;
  const depth = front - back + overlap;
  const start = left - overlap;
  const doorway = [doorX - DOOR.width / 2, doorX + DOOR.width / 2];
  const flat = { r: 0, layer: 'wall' };
  const shade = (color) => `#${new THREE.Color(color).multiplyScalar(0.86).getHexString()}`;

  k.at(start, 0, back, 0, () => k.wall(width + 2 * overlap, height, p.wall, {
    door: [doorway[0] - start, doorway[1] - start, DOOR.height],
    windows: [
      ...windows.map(({ x, y, w, h }) => [x - w / 2 - start, x + w / 2 - start, y, y + h]),
      ...(opening ? [[opening[0] - start, opening[1] - start, 0.005, opening[2]]] : []),
    ],
  }));
  k.at(left, 0, front, Math.PI / 2, () => k.wall(depth, height, shade(p.wall)));
  k.at(right, 0, back - overlap, -Math.PI / 2, () => k.wall(depth, height, shade(p.wall)));
  k.box([width + 0.7, 0.3, depth + 0.35], [0, height, (front + back) / 2], beams ? '#E9D3A8' : lighter(p.wall, 0.62), { ...flat });

  const holes = [
    [doorway[0] - 0.2, doorway[1] + 0.2, -1, DOOR.height + 0.2],
    ...windows.map(({ x, y, w, h }) => [x - w / 2, x + w / 2, y, y + h]),
    ...(opening ? [[opening[0], opening[1], -1, opening[2]]] : []),
  ];
  const low = lower ? rail : 0;
  const walls = [
    { at: [0, back, 0], w: [left, right], holes, tone: (color) => color },
    { at: [left, 0, Math.PI / 2], w: [-front, -back], holes: [], tone: shade },
    { at: [right, 0, -Math.PI / 2], w: [back, front], holes: [], tone: shade },
  ];
  for (const { at: [x, z, turn], w, holes: free, tone } of walls) k.at(x, 0, z, turn, () => {
    coverWall(k, { w, h: [low, height], style: upper, color: tone(p.wall), accent: accent && tone(accent), holes: free });
    if (lower) coverWall(k, { w, h: [0, rail], style: lower, color: tone(lowerColor), holes: free });
    const strip = (y, tall, deep, color) => {
      let parts = [w];
      for (const [a, b, c0, d0] of free) if (d0 > y + 0.01 && c0 < y + tall) parts = parts.flatMap(([from, to]) => [[from, Math.min(to, a)], [Math.max(from, b), to]].filter(([m, n]) => n - m > 0.02));
      for (const [from, to] of parts) k.box([to - from, tall, deep], [(from + to) / 2, y, deep / 2], tone(color), flat);
    };
    if (lower) {
      strip(rail, 0.13, 0.1, trim);
      strip(rail - 0.05, 0.05, 0.06, darker(trim, 0.2));
    }
    strip(0, 0.32, 0.09, trim);
    strip(height - 0.3, 0.3, 0.22, trim);
    strip(height - 0.42, 0.12, 0.12, darker(trim, 0.14));
  });
  for (const x of [left, right]) k.rod([x, 0, back], [x, height, back], 0.025, darker(p.wall, 0.3), { layer: 'wall', sides: 6 });
  if (beams) for (let x = left + 1.2; x < right; x += 2.5) k.box([0.42, 0.5, depth], [x, height - 0.62, (front + back) / 2], '#8A5330', { layer: 'wall' });

  coverFloor(k, { w: [left, right], h: [back, front], style: floor, color: p.floor, accent: floorAccent });
  if (windows.length) buildOutside(c, windows);
  for (const { x, ...details } of windows) place('window', x, back, 0, details);
  if (sunlit) buildDaylight(c, windows);
  setDoor({ x: doorX, ...door });
}

/** The light that comes in through windows: [color, strength]. */
const DAYLIGHT = { day: ['#FFF0B0', 0.62], sunset: ['#FFA757', 0.6], night: ['#9DB4FF', 0.2] };

/**
 * Hard, slanted sunlight: the shape of a window with its bars high on the back wall, and
 * another on the floor in front of every window.
 */
export function buildDaylight({ k, time }, windows) {
  const [color, strength] = DAYLIGHT[time];
  const y = 0.008; // Above rugs and contact shadows.
  const panes = (corner, alpha) => {
    for (const [u0, u1] of [[0, 0.47], [0.53, 1]]) for (const [v0, v1] of [[0, 0.47], [0.53, 1]]) {
      k.glimmer([corner(u0, v0), corner(u1, v0), corner(u1, v1), corner(u0, v1)], color, alpha, 0.025);
    }
  };
  const pool = (x, z, w, d, lean, alpha) => panes((u, v) => [x + (u - 0.5) * w + (1 - v) * lean, y, z + (1 - v) * d], alpha);
  for (const { x, w } of windows) pool(x + 1.3, ROOM.back + 3.4, w * 1.2, 3.4, 1.1, strength * 0.85);
  if (!windows.length) pool(1.4, -3, 3, 3.4, 1.4, strength * 0.8);
  // On the back wall, leaning with the sun.
  const wall = ROOM.back + 0.06;
  for (const [x, w] of [[-3.3, 2.1], [-0.6, 2.1]]) panes((u, v) => [x + u * w + v * 1.5, 4.3 + v * 2.9 - u * 0.25, wall], strength * 0.5);
}

/* ------------------------------ Streets and land -------------------------- */

const DRESS = ['#F4D9A0', '#EDB88A', '#F2C6B4', '#DDE3C4', '#E9A88E', '#F7E8C8'];
export const ROOFS = ['#D9633F', '#C9532F', '#B8503C'];

/**
 * A house facing +z, its middle at the origin. `wall` and `roof` are colors, `style` covers
 * the front, `shutters` is a color or null, and `floors` how many rows of windows it has.
 */
export function house(c, { w = 6, h = 5.5, d = 5, wall = DRESS[0], roof = ROOFS[0], style = 'plain', shutters = '#3E7F78', door = '#2F6FB0', floors = 2, layer = 'solid', chimney = true }) {
  const { k, time } = c;
  const lit = time === 'day' ? '#7CC0E4' : LAMPLIGHT;
  const flat = { r: 0, layer: layer === 'solid' ? 'solid' : layer };
  k.box([w, h, d], [0, 0, 0], wall, { ...flat });
  if (style !== 'plain') k.at(0, 0, d / 2, 0, () => coverWall(k, { w: [-w / 2, w / 2], h: [0, h], style, color: wall, z: 0.012 }));
  k.box([w + 0.06, 0.5, d + 0.06], [0, 0, 0], '#B9AE9C', flat);
  k.gable([w, d * 0.42, d], [0, h, 0], roof, { layer });
  for (let row = 1; row < 5; row += 1) k.box([w + 0.72, 0.05, 0.06], [0, h + d * 0.42 * (1 - row / 5) - 0.02, (d / 2 + 0.35) * (row / 5) + 0.03], darker(roof, 0.2), { r: 0, layer: layer === 'solid' ? 'wall' : layer });
  if (chimney) {
    k.box([0.7, 1.6, 0.7], [w * 0.28, h + d * 0.16, -d * 0.12], '#B8503C', flat);
    k.box([0.86, 0.18, 0.86], [w * 0.28, h + d * 0.16 + 1.6, -d * 0.12], '#CFC4B2', flat);
  }
  const z = d / 2;
  const count = Math.max(2, Math.round(w / 2.1));
  for (let floor = 0; floor < floors; floor += 1) for (let i = 0; i < count; i += 1) {
    const x = (i - (count - 1) / 2) * (w / count);
    const y = 1.1 + floor * (h - 0.7) / floors;
    if (!floor && door && i === Math.floor(count / 2)) {
      k.box([1.35, 2.5, 0.1], [x, 0, z + 0.03], '#F7F1E0', flat);
      k.box([1.1, 2.3, 0.1], [x, 0, z + 0.07], door, flat);
      k.ball([0.06, 0.06, 0.06], [x + 0.38, 1.1, z + 0.16], GOLD, { layer });
      continue;
    }
    k.box([1.05, 1.45, 0.08], [x, y - 0.1, z + 0.03], '#F7F1E0', flat);
    k.box([0.82, 1.22, 0.06], [x, y, z + 0.07], lit, { ...flat, layer: 'glow' });
    k.box([0.06, 1.22, 0.06], [x, y, z + 0.09], '#F7F1E0', flat);
    k.box([0.82, 0.06, 0.06], [x, y + 0.6, z + 0.09], '#F7F1E0', flat);
    k.box([1.25, 0.12, 0.28], [x, y - 0.2, z + 0.12], '#E9DFC8', flat);
    if (shutters) for (const side of [-1, 1]) {
      k.box([0.42, 1.4, 0.08], [x + side * 0.74, y - 0.08, z + 0.08], shutters, flat);
      if (layer === 'solid') for (let bar = 0; bar < 5; bar += 1) k.box([0.32, 0.05, 0.02], [x + side * 0.74, y + 0.06 + bar * 0.25, z + 0.125], darker(shutters, 0.25), { r: 0, layer: 'wall' });
    }
  }
}

/**
 * A tall town house with a shop on its ground floor: awning, sign, display and door below,
 * windows with shutters or balconies above. Its front is at the origin and faces +z.
 */
export function shopHouse(c, { w = 6, h = 11, wall, accent, words, style = 'plain', shutters, balcony = false, roof = ROOFS[0], show = 0 }) {
  const { k, time, p } = c;
  const day = time === 'day';
  const glass = day ? '#8FD0EE' : LAMPLIGHT;
  const flat = { layer: 'wall', r: 0 };
  k.box([w - 0.04, h, 5], [0, 0, -2.5], wall, { r: 0 });
  if (style !== 'plain') coverWall(k, { w: [-w / 2 + 0.02, w / 2 - 0.02], h: [4.9, h], style, color: wall, z: 0.012 });
  // Corner stones, a cornice, and the roof.
  for (const side of [-1, 1]) for (let y = 5, i = 0; y < h - 0.5; y += 0.55, i += 1) k.box([i % 2 ? 0.4 : 0.6, 0.48, 0.06], [side * (w / 2 - (i % 2 ? 0.2 : 0.3)), y, 0.03], '#EFE3C9', flat);
  k.box([w + 0.1, 0.35, 5.3], [0, h - 0.1, -2.45], '#EFE3C9', { r: 0 });
  k.gable([w - 0.7, 2.1, 5], [0, h + 0.25, -2.5], roof);
  k.box([w, 0.22, 0.22], [0, 4.75, 0.1], '#EFE3C9', { r: 0 });
  // The shop.
  k.box([w - 0.1, 4.7, 0.12], [0, 0, 0.06], accent, { r: 0 });
  const doorX = -w / 2 + 1.05;
  k.box([1.35, 3, 0.08], [doorX, 0.1, 0.15], darker(accent, 0.3), { r: 0 });
  k.box([1, 2, 0.05], [doorX, 0.85, 0.19], glass, { ...flat, layer: 'glow' });
  k.rod([doorX + 0.52, 1.2, 0.28], [doorX + 0.52, 1.9, 0.28], 0.04, GOLD);
  const wide = w - 2.5;
  const showX = w / 2 - wide / 2 - 0.35;
  k.box([wide + 0.24, 2.5, 0.1], [showX, 0.65, 0.16], '#F7F1E0', { r: 0 });
  k.box([wide, 2.26, 0.04], [showX, 0.77, 0.2], glass, { ...flat, layer: 'glow' });
  for (let i = 0; i < 4; i += 1) {
    const x = showX + (i - 1.5) * wide * 0.23;
    const tint = ACCENTS[(show + i * 3) % 8];
    if ((show + i) % 3 === 0) k.ball([0.26, 0.26, 0.05], [x, 1.1, 0.24], tint, { layer: 'wall' });
    else k.box([0.42, 0.4 + 0.3 * ((i + show) % 3), 0.06], [x, 0.8, 0.24], tint, { layer: 'wall' });
  }
  k.pane([wide * 0.16, 2.1, 0.01], [showX - wide * 0.2, 0.85, 0.28], '#FFFFFF', day ? 0.4 : 0.12, -0.35);
  const stripes = 2 * Math.round(w / 0.9) + 1;
  const stripe = (w - 0.3) / stripes;
  for (let i = 0; i < stripes; i += 1) {
    const x = (i - (stripes - 1) / 2) * stripe;
    k.box([stripe, 0.09, 1.55], [x, 3.52, 0.8], i % 2 ? '#FBF3E0' : accent, { r: 0, tilt: [0.42, 0, 0] });
    k.box([stripe, 0.34, 0.05], [x, 2.98, 1.52], i % 2 ? '#FBF3E0' : accent, { r: 0.02 });
  }
  const size = Math.min(0.11, (w - 0.8) / (textWidth(words) + 8));
  k.text(words, [0, 3.98, 0.16], size, '#FFF6DC', { layer: day ? 'wall' : 'glow' });
  // The floors above.
  const count = w > 6.2 ? 3 : 2;
  for (let y = 5.6, floor = 0; y < h - 1.7; y += 2.75, floor += 1) for (let i = 0; i < count; i += 1) k.at((i - (count - 1) / 2) * (w / count), y, 0, 0, () => {
    PROPS.window({ k, p, time, w: 0.95, h: 1.45, outside: true });
    if (shutters) for (const side of [-1, 1]) k.box([0.42, 1.6, 0.08], [side * 0.86, -0.08, 0.06], shutters, { r: 0.01 });
    if (!balcony || floor) return;
    k.box([2, 0.12, 0.7], [0, -0.42, 0.35], '#EFE3C9');
    for (let x = -0.95; x < 1; x += 0.19) k.rod([x, -0.3, 0.66], [x, 0.4, 0.66], 0.02, DARK, { sides: 5 });
    k.rod([-1, 0.42, 0.66], [1, 0.42, 0.66], 0.035, DARK);
    for (const x of [-0.6, 0, 0.6]) k.ball([0.24, 0.16, 0.14], [x, 0.3, 0.72], x ? '#E0483A' : '#F26D8F', { sides: 9 });
  });
}

/** The street that cars drive on: two lanes between curbs, and the far lane's middle. */
export const STREET = { near: -2.8, far: -13.2, lane: -10.6, curb: 0.15, shops: -16.4 };

/** Two sidewalks of pale slabs, with the asphalt between them and crossings at `crossings`. */
export function street({ k }, { crossings = [7.4, -22], paving = '#DCCFB8' } = {}) {
  const { near, far, curb } = STREET;
  const long = 2 * HORIZON;
  const road = '#666A80';
  const ground = { layer: 'floor', r: 0 };
  k.flat([long, near - far], [0, (near + far) / 2], road, 1, 'none');
  for (const [edge, side, deep] of [[near, 1, 80], [far, -1, 30]]) {
    k.box([long, curb, deep], [0, 0, edge + (side * deep) / 2], paving, ground);
    for (let x = -40; x < 40; x += 2) k.box([1.96, curb + 0.012, 0.32], [x + 1, 0, edge + side * 0.16], '#F1E9D8', { layer: 'floor', r: 0.02 });
    k.flat([long, 0.45], [0, edge - side * 0.24], darker(road, 0.3), 2, 'none');
  }
  k.at(0, curb, 0, 0, () => {
    k.courses({ w: [-32, 32], h: [near + 0.35, 12], z: 2, size: [1.5, 1], gap: 0.05, color: paving, joint: darker(paving, 0.22), vary: 0.1, floor: true });
    k.courses({ w: [-32, 32], h: [STREET.shops, far - 0.35], z: 2, size: [1.5, 1], gap: 0.05, color: paving, joint: darker(paving, 0.22), vary: 0.1, floor: true });
  });
  const middle = (near + far) / 2;
  for (let x = -60; x < 60; x += 3.4) k.flat([1.9, 0.16], [x, middle], '#F7F1E0', 3, 'none');
  for (const x of crossings) for (let z = near - 0.9; z > far + 0.6; z -= 1.1) k.flat([3, 0.55], [x, z], '#FFFFFF', 5, 'none');
}

/** Tufts of grass over `w` × `h`, [from, to] on x and z, except where `skip(x, z)`. */
export function lawn({ k, sky }, { w = [-22, 22], h = [-16, 1.5], count = 210, skip = () => false, color = sky.grass }) {
  for (let i = 0; i < count; i += 1) {
    const [x, z] = [lerp(...w, scatter(i, 1)), lerp(...h, scatter(i, 2))];
    if (!skip(x, z)) k.tuft(x, z, color, lerp(0.55, 1.05, scatter(i, 3)));
  }
  // Little flowers between them.
  for (let i = 0; i < count / 7; i += 1) {
    const [x, z] = [lerp(...w, scatter(i, 5)), lerp(...h, scatter(i, 6))];
    if (skip(x, z)) continue;
    k.rod([x, 0, z], [x, 0.3, z], 0.018, darker(color, 0.2), { layer: 'floor', sides: 4 });
    k.ball([0.085, 0.07, 0.085], [x, 0.32, z], ['#FFFFFF', '#F5D02E', '#F26D8F'][i % 3], { layer: 'floor', sides: 7, crown: false });
  }
}

/** Flat stones from one point to another. */
export function stones({ k }, [x0, z0], [x1, z1], { count = 8, color = '#D9CDB6', size = [1.9, 0.95] } = {}) {
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    k.at(lerp(x0, x1, t) + (scatter(i, 9) - 0.5) * 0.25, 0, lerp(z0, z1, t), (scatter(i, 7) - 0.5) * 0.3, () => k.box([size[0], 0.06, size[1]], [0, 0, 0], i % 2 ? color : lighter(color, 0.15), { layer: 'floor', r: 0.03 }));
  }
}

/** The land all around: `kind` is village, city, country, forest, coast or lake. */
export function buildSurroundings({ k, front, sky, diceFor }, kind) {
  const dice = diceFor('surroundings');
  const glow = { r: 0, layer: 'glow', sides: 10 };
  const wooded = { village: 0.45, city: 0.15, country: 0.85, forest: 1, coast: 0, lake: 1 }[kind];
  const count = 78;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * TAU;
    const radius = [44, 56, 70][i % 3] + dice.range(-3, 3);
    const [x, z] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
    const [woods, size, tone, tall] = [scatter(i, 5) < wooded, dice.range(1.3, 2), dice.range(0, 0.16), dice.range(0, 1)];
    if (kind === 'coast' && z < 10) continue;
    if (kind === 'lake' && z < -20 && Math.abs(x) < 34) continue;
    // What is behind the camera can go when it backs away from a vehicle.
    const part = z > 8 ? front : k;
    part.at(x, 0, z, Math.PI / 2 - angle + Math.PI, () => {
      if (woods) {
        const color = mix(sky.tree, tone > 0.08 ? '#E4F06A' : '#12384A', tone);
        if ((kind === 'forest' || kind === 'lake') && i % 2) {
          for (let j = 0; j < 4; j += 1) part.cyl([0, (2.6 - j * 0.5) * size, 3 * size], [0, (0.8 + j * 1.6) * size, 0], darker(color, 0.16 - j * 0.04), { ...glow, sides: 9 });
          return;
        }
        part.cyl([0.4, 0.5, 3.2 * size], [0, 0, 0], darker(sky.tree, 0.4), { ...glow, sides: 8 });
        part.ball([2.7 * size, 2.4 * size, 2.4 * size], [0, 4 * size, 0], color, glow);
        return;
      }
      if (kind === 'city') {
        const [w, h] = [lerp(7, 11, tall), lerp(12, 30, scatter(i, 8))];
        const color = mix([sky.city, sky.wall, '#D98A6A', '#8FA0C4'][i % 4], sky.low, 0.28);
        part.box([w, h, 4], [0, 0, 0], color, glow);
        part.box([w + 0.5, 0.6, 4.4], [0, h, 0], lighter(color, 0.25), glow);
        for (let y = 1.6; y < h - 1.6; y += 2.3) for (const at of [-0.36, -0.12, 0.12, 0.36]) part.box([1.1, 1.3, 0.1], [at * w, y, 2.05], scatter(i, y, at) > 0.45 || sky === SKIES.day ? mix(sky.glass, color, 0.25) : darker(color, 0.2), glow);
        return;
      }
      const [w, h] = [lerp(6, 9, tall), lerp(4.5, 7.5, scatter(i, 8))];
      const color = mix([sky.wall, '#E9A88E', '#F7E8C8', '#F2C6B4'][i % 4], sky.wall, sky === SKIES.day ? 0.2 : 0.75);
      part.box([w, h, 4], [0, 0, 0], color, glow);
      part.gable([w, 2.6, 4], [0, h, 0], i % 2 ? sky.roof : darker(sky.roof, 0.14), { layer: 'glow' });
      for (let y = 1.3; y < h - 1.2; y += 2.3) for (const at of [-0.3, 0, 0.3]) {
        part.box([0.85, 1.2, 0.1], [at * w, y, 2.05], sky.glass, glow);
        for (const side of [-1, 1]) part.box([0.32, 1.2, 0.1], [at * w + side * 0.62, y, 2.07], darker(sky.roof, 0.3), glow);
      }
    });
  }
}

/**
 * The sky: a vivid dome with piled-up clouds, or the moon and stars, above mountains and hills.
 * `details` are dice for what only shows at night, so that everything else stays where it is.
 */
export function buildSky(dice, details, time, kind) {
  const sky = SKIES[time];
  const k = new Kit();
  const glow = { layer: 'glow' };
  for (let i = 0; i < 15; i += 1) {
    const angle = (i / 15) * TAU + dice.range(-0.14, 0.14);
    const y = dice.range(25, 48);
    const s = dice.range(2.1, 3.6);
    k.at(Math.cos(angle) * 96, y, Math.sin(angle) * 96, Math.PI / 2 - angle + Math.PI, () => {
      for (const [dx, dy, r] of [[0, 0.4, 1.5], [-1.5, 0, 1.05], [1.5, 0.05, 1.15], [0.7, 0.95, 1.05], [-0.7, 0.85, 0.9], [2.5, -0.15, 0.7], [-2.4, -0.2, 0.65]]) {
        k.ball([r * s * 1.1, r * s * 0.86, r], [dx * s, dy * s, 0], sky.cloud, glow);
        k.ball([r * s * 1.08, r * s * 0.7, r], [dx * s, (dy - 0.26) * s, -0.4], mix(sky.cloud, sky.top, 0.16), glow);
      }
    });
  }
  // Mountains with snow, their left sides in the sun.
  if (kind !== 'city' && kind !== 'coast') for (let i = 0; i < 20; i += 1) {
    const angle = (i / 20) * TAU + (scatter(i, 2) - 0.5) * 0.12;
    const [h, w] = [lerp(24, 42, scatter(i, 3)) * (kind === 'lake' ? 1.1 : 1), lerp(24, 34, scatter(i, 4)) * (kind === 'lake' ? 0.72 : 1)];
    k.at(Math.cos(angle) * 108, 0, Math.sin(angle) * 108, Math.PI / 2 - angle + Math.PI, () => {
      const rock = mix(sky.peak, sky.low, 0.24);
      const side = (points, color, z) => k.push('glow', new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.Matrix4().setPosition(0, 0, z), color);
      const ridge = [[0, h], [w * 0.07, h * 0.72], [-w * 0.03, h * 0.45], [w * 0.1, 0]];
      side([[-w, 0], [w * 0.1, 0], [-w * 0.03, h * 0.45], [w * 0.07, h * 0.72], [0, h], [-w * 0.32, h * 0.62], [-w * 0.52, h * 0.5]], lighter(rock, 0.2), 0);
      side([...ridge, [w, 0], [w * 0.55, h * 0.42], [w * 0.28, h * 0.66]], darker(rock, 0.14), 0);
      side([[0, h], [-w * 0.24, h * 0.72], [-w * 0.13, h * 0.68], [-w * 0.08, h * 0.74], [w * 0.01, h * 0.64], [w * 0.07, h * 0.72]], sky.snow, 0.1);
      side([[0, h], [w * 0.07, h * 0.72], [w * 0.12, h * 0.76], [w * 0.2, h * 0.76]], mix(sky.snow, sky.peak, 0.4), 0.1);
    });
  }
  if (kind !== 'coast') [[100, 15, 0.34], [94, 9, 0.1]].forEach(([away, tall, pale], ridge) => {
    for (let i = 0; i < 34; i += 1) {
      const angle = ((i + ridge * 0.4) / 34) * TAU;
      const h = tall * (0.62 + 0.38 * Math.sin(i * 1.7 + ridge * 2.1) * Math.sin(i * 0.63 + ridge));
      const at = [Math.cos(angle) * away, 0, Math.sin(angle) * away];
      k.ball([14, h, 3], at, mix(i % 2 ? sky.hill : darker(sky.hill, 0.08), sky.low, pale), { ...glow, sides: 16, crown: false });
      for (let j = 0; j < 3; j += 1) k.ball([1.5, 1.4, 1], [at[0] * 0.985 + Math.sin(angle) * (j * 5 - 5), h * (j === 1 ? 0.98 : 0.91), at[2] * 0.985 - Math.cos(angle) * (j * 5 - 5)], mix(sky.tree, sky.low, pale + 0.08), { ...glow, crown: false });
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
    color.lerpColors(low, top, THREE.MathUtils.smoothstep(position.getY(i) / HORIZON, 0, 0.42)).toArray(colors, i * 3);
  }
  dome.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return { kit: k, dome };
}
