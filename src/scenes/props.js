import * as THREE from 'three';
import {
  ACCENTS, DARK, DOOR, GLASS, GOLD, LAMPLIGHT, LEAF, METAL, PAPER, RED, ROOM, SCREEN, SEAT, SEAT_DEPTH, SKIES, STEEL, TABLE, TABLE_DEPTH, TALL, TAU, darker, lerp, lighter, mix, scatter, textWidth,
} from './kit.js';

/* ----------------------------------- Props -------------------------------- */

/*
 * Every prop faces +z and stands on y = 0. Those marked (wall) have their back at the
 * origin, and the others their middle. `k` is the kit, `p` the palette, `dice` the prop's
 * own, and `color` its main color. `p.style` is the furniture style of a story's design:
 * classic, modern, rustic, retro or luxury. The size of a piece is the same in all of them.
 */

export const legs = (k, w, d, h, color, radius = 0.07) => {
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) k.rod([x, 0, z], [x, h, z], radius, color);
};
/** The feet of a piece of furniture, in its style: [x, z] of each, from the floor up to `h`. */
const feet = (k, p, spots, h, color) => spots.forEach(([x, z]) => {
  if (p.style === 'modern') k.box([0.08, h, 0.08], [x, 0, z], DARK, { r: 0 });
  else if (p.style === 'rustic') k.box([0.22, h, 0.22], [x, 0, z], color, { r: 0.03 });
  else if (p.style === 'retro') k.rod([x * 1.06, 0, z * 1.06], [x * 0.9, h, z * 0.9], 0.065, color);
  else { // Luxury.
    k.cyl([0.12, 0.07, h], [x, 0, z], color, { sides: 12 });
    k.ball([0.1, 0.08, 0.1], [x, 0.08, z], GOLD, { sides: 10 });
  }
});
const corners = (w, d) => [-w / 2, w / 2].flatMap((x) => [-d / 2, d / 2].map((z) => [x, z]));
const isStyled = (p) => p?.style && p.style !== 'classic';
/** The color of handles and knobs. */
const brass = (p, usual) => ({ modern: DARK, rustic: '#5A4636', luxury: GOLD }[p?.style] ?? usual);
export const mug = (k, [x, y, z], color) => {
  k.cyl([0.12, 0.1, 0.24], [x, y, z], color, { sides: 12 });
  k.rod([x + 0.11, y + 0.06, z], [x + 0.11, y + 0.19, z], 0.025, color);
};
export const books = (k, [x, y, z], colors) => colors.forEach((color, i) => {
  k.box([0.62 - i * 0.06, 0.1, 0.44], [x + (i % 2) * 0.03, y + i * 0.11, z], color, { r: 0.01 });
});
export const monitor = (k, [x, y, z], accent, turn = 0) => k.at(x, y, z, turn, () => {
  k.box([0.6, 0.05, 0.4], [0, 0, 0], DARK);
  k.rod([0, 0, -0.03], [0, 0.35, -0.03], 0.05, DARK);
  k.box([1.45, 0.9, 0.09], [0, 0.28, 0.02], DARK);
  k.box([1.33, 0.78, 0.02], [0, 0.34, 0.075], SCREEN, { r: 0, layer: 'glow' });
  for (const [dy, w, c] of [[0.86, 0.7, '#FFFFFF'], [0.7, 0.95, accent], [0.54, 0.5, '#FFFFFF']]) k.box([w, 0.06, 0.01], [-0.1, dy, 0.09], c, { r: 0, layer: 'glow' });
});
/** Slanted white lines that make a surface look like glass. */
export const shine = (k, w, h, [x, y, z], alpha = 0.55) => {
  const size = Math.min(w, h);
  for (const [at, thick] of [[-0.16, 0.09], [0.04, 0.04]]) k.pane([size * thick, size * 0.6, 0.006], [x + at * w, y + h * 0.5 - size * 0.3, z], '#FFFFFF', alpha, -0.5);
};
/** A board with room around its text, so nothing is ever cut off. */
export const signSize = (words, size) => [(textWidth(words) + 8) * size, 11 * size];

/** Sofas in the other styles. All of them are as deep and high to sit on as the classic one. */
function styledSofa({ k, p, color, w }) {
  const seats = w > 3 ? 2 : 1;
  const { style } = p;
  const d = SEAT_DEPTH;
  const low = { modern: 0.34, rustic: 0.3, retro: 0.42, luxury: 0.26 }[style];
  feet(k, p, [-w / 2 + 0.25, w / 2 - 0.25].flatMap((x) => [0.25, 1.6].map((z) => [x, z])), low, p.wood);
  const frame = style === 'rustic' ? p.wood : color;
  k.box([w - 0.1, SEAT - 0.28 - low, d - 0.1], [0, low, d / 2], darker(frame, 0.08), { r: style === 'retro' ? 0.14 : 0.05 });
  const arm = style === 'modern' ? 0.34 : 0.5;
  const wide = (w - 2 * arm) / seats;
  for (let i = 0; i < seats; i += 1) {
    const x = (i - (seats - 1) / 2) * wide;
    k.box([wide - 0.04, 0.3, 1.45], [x, SEAT - 0.3, 1.13], lighter(color, 0.2), { r: 0.1 });
    if (style !== 'luxury') k.box([wide - 0.06, style === 'modern' ? 0.95 : 1.25, 0.34], [x, SEAT - 0.05, 0.36], lighter(color, 0.08), { r: 0.14 });
  }
  k.box([w - 0.2, { modern: 1.2, rustic: 1.5, retro: 1.55, luxury: 1.9 }[style], 0.26], [0, 0.6, 0.15], frame, { r: 0.08 });
  if (style === 'luxury') {
    k.box([w - 2 * arm, 1.25, 0.2], [0, SEAT, 0.34], color, { r: 0.08 });
    for (let x = -w / 2 + arm + 0.25, i = 0; x < w / 2 - arm - 0.1; x += 0.42, i += 1) k.ball([0.05, 0.05, 0.04], [x, SEAT + (i % 2 ? 0.85 : 0.5), 0.45], GOLD, { sides: 8 });
    k.rod([-w / 2 + 0.15, 2.52, 0.18], [w / 2 - 0.15, 2.52, 0.18], 0.06, GOLD);
  }
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - arm / 2);
    if (style === 'rustic') { k.box([arm, 0.14, d], [x, 1.5, d / 2], p.wood); for (const z of [0.3, 1, 1.7]) k.box([0.14, 1.2, 0.14], [x, low, z], p.wood); }
    else if (style === 'modern') k.box([arm, 1.05, d], [x, low, d / 2], color, { r: 0.05 });
    else {
      k.box([arm - 0.06, 1, d - 0.1], [x, low, d / 2], color, { r: 0.1 });
      k.cyl([0.27, 0.27, d], [x, 1.35 - d / 2 + 0.05, d / 2], color, { tilt: [Math.PI / 2, 0, 0] });
      if (style === 'luxury') k.dial(0.17, 0.05, [x, 1.4, d + 0.02], GOLD);
    }
  }
  k.box([0.75, 0.7, 0.24], [-(w / 2 - arm - 0.45), SEAT + 0.02, 0.68], p.c, { r: 0.11, tilt: [-0.25, 0, 0.12] });
}

export const PROPS = {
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
    if (p.style === 'modern') {
      for (const [x, wide, tint] of [[-0.3, 0.16, color], [-0.08, 0.06, p.c], [0.2, 0.22, color]]) k.flat([w * wide, d - 0.6], [x * w, 0], tint, 5);
      return;
    }
    if (p.style === 'rustic') {
      for (let i = -3; i <= 3; i += 1) k.flat([w - 0.6, 0.16], [0, i * (d - 0.9) / 6.4], i % 2 ? color : p.c, 5);
      return;
    }
    if (p.style === 'retro') {
      for (const x of [-0.32, 0, 0.32]) { k.disc(d * 0.24, [x * w, 0], x ? color : p.c, 5); k.disc(d * 0.14, [x * w, 0], light, 6); }
      return;
    }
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
    // The bars: one pane for modern homes, many small ones for rustic ones.
    const bars = { modern: [[0.22], []], rustic: [[-0.17, 0.17], [0.33, 0.67]], retro: [[], [0.3]], luxury: [[-0.25, 0, 0.25], [0.72]] }[p.style] ?? [[0], [0.5]];
    for (const x of bars[0]) k.box([0.08, h, 0.06], [x * w, 0, glass + 0.03], p.trim, { r: 0 });
    for (const y of bars[1]) k.box([w, 0.08, 0.06], [0, y * h, glass + 0.03], p.trim, { r: 0 });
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
    else { // A sailing boat.
      k.box([w, h * 0.3, 0.01], [0, 0, 0.1], color, { r: 0 });
      k.box([w * 0.34, h * 0.1, 0.01], [0, h * 0.27, 0.11], '#8A5330', { r: 0 });
      const sail = new THREE.Shape([[-w * 0.14, h * 0.4], [w * 0.16, h * 0.4], [0, h * 0.88]].map(([x, y]) => new THREE.Vector2(x, y)));
      k.push('wall', new THREE.ShapeGeometry(sail), new THREE.Matrix4().setPosition(0, 0, 0.11), RED);
    }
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
  pendant_lamp({ k, p, color, time, y }) {
    k.rod([0, 0.5, 0], [0, ROOM.height - y, 0], 0.025, DARK, { layer: 'wall' });
    if (p.style === 'modern') k.cyl([0.42, 0.42, 0.42], [0, 0.06, 0], color, { layer: 'wall' });
    else if (p.style === 'retro') { k.ball([0.52, 0.34, 0.52], [0, 0.3, 0], color, { layer: 'wall', crown: false }); k.cyl([0.53, 0.53, 0.06], [0, 0.24, 0], GOLD, { layer: 'wall' }); }
    else if (p.style === 'rustic') {
      k.cyl([0.1, 0.44, 0.24], [0, 0.5, 0], DARK, { layer: 'wall', sides: 6 });
      for (let i = 0; i < 6; i += 1) k.rod([Math.cos(i * TAU / 6) * 0.38, 0.04, Math.sin(i * TAU / 6) * 0.38], [Math.cos(i * TAU / 6) * 0.38, 0.52, Math.sin(i * TAU / 6) * 0.38], 0.025, DARK, { layer: 'wall', sides: 5 });
      k.cyl([0.42, 0.42, 0.05], [0, 0, 0], DARK, { layer: 'wall', sides: 6 });
    } else if (p.style === 'luxury') for (let i = 0; i < 6; i += 1) {
      const [x, z] = [Math.cos(i * TAU / 6) * 0.72, Math.sin(i * TAU / 6) * 0.72];
      k.rod([0, 0.12, 0], [x, 0.16, z], 0.035, GOLD, { layer: 'wall' });
      k.cyl([0.05, 0.05, 0.2], [x, 0.18, z], PAPER, { layer: 'wall', sides: 8 });
      k.ball([0.07, 0.11, 0.07], [x, 0.46, z], LAMPLIGHT, { layer: 'glow', sides: 8 });
    } else k.cyl([0.18, 0.62, 0.55], [0, 0, 0], color, { layer: 'wall' });
    k.ball([0.28, 0.18, 0.28], [0, 0.02, 0], LAMPLIGHT, { layer: 'glow' });
    if (time !== 'day') k.halo(1.5, [0, -0.1, 0.7], LAMPLIGHT, 0.35);
  },
  floor_lamp({ k, p, time, color }) {
    k.shadow(0.8, 0.8);
    if (p.style === 'rustic') for (let i = 0; i < 3; i += 1) k.rod([Math.cos(i * TAU / 3) * 0.5, 0, Math.sin(i * TAU / 3) * 0.5], [0, 3.7, 0], 0.055, p.wood);
    else {
      k.cyl([0.4, 0.44, 0.1], [0, 0, 0], brass(p, DARK));
      k.rod([0, 0.1, 0], [0, 3.9, 0], 0.045, brass(p, DARK));
    }
    if (p.style === 'retro') k.ball([0.46, 0.46, 0.46], [0, 4.1, 0], time === 'day' ? lighter(color, 0.5) : LAMPLIGHT, { layer: time === 'day' ? 'solid' : 'glow', crown: false });
    else k.cyl(p.style === 'modern' ? [0.42, 0.42, 0.7] : [0.28, 0.5, 0.75], [0, 3.7, 0], time === 'day' ? lighter(color, 0.5) : LAMPLIGHT, { layer: time === 'day' ? 'solid' : 'glow' });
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
    if (p.style === 'luxury') { k.box([w + 0.2, 0.2, 1.05], [0, TALL, 0.5], darker(color, 0.12)); k.box([w + 0.1, 0.06, 1], [0, TALL - 0.07, 0.49], GOLD); }
    if (p.style === 'rustic') for (const side of [-1, 1]) k.rod([side * (w / 2 - 0.1), 0.15, 0.03], [-side * (w / 2 - 0.1), TALL - 0.15, 0.03], 0.06, darker(color, 0.25), { layer: 'wall' });
    if (p.style === 'retro') k.cyl([0.24, 0.24, w + 0.02], [0, TALL - w / 2 + 0.08, 0.5], color, { tilt: [0, 0, Math.PI / 2] });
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
    if (isStyled(p)) {
      const wood = p.style === 'modern' ? DARK : p.wood;
      feet(k, p, corners(1.15, 1.5), SEAT - 0.14, wood);
      k.box([1.4, 0.16, SEAT_DEPTH], [0, SEAT - 0.16, 0], color, { r: 0.07 });
      if (p.style === 'modern') k.box([1.36, 1.3, 0.12], [0, SEAT + 0.05, -0.86], color, { r: 0.06 });
      else if (p.style === 'retro') {
        k.rod([0, SEAT, -0.84], [0, 1.9, -0.88], 0.08, wood);
        k.ball([0.7, 0.5, 0.1], [0, 2.15, -0.88], color, { crown: false });
      } else if (p.style === 'rustic') {
        for (const x of [-0.56, 0.56]) k.box([0.18, 1.7, 0.16], [x, SEAT, -0.86], wood, { r: 0.03 });
        for (const y of [1.4, 1.85, 2.3]) k.box([1, 0.24, 0.08], [0, y, -0.86], color, { r: 0.03 });
      } else {
        k.box([1.36, 1.75, 0.14], [0, SEAT, -0.88], wood, { r: 0.07 });
        k.box([1.08, 1.35, 0.1], [0, SEAT + 0.2, -0.79], color, { r: 0.05 });
        for (const x of [-0.6, 0.6]) k.ball([0.1, 0.1, 0.1], [x, 2.9, -0.88], GOLD, { sides: 10 });
      }
      return;
    }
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
    if (isStyled(p)) {
      styledSofa({ k, p, color, w });
      return;
    }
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
      if (p.style === 'rustic' || p.style === 'retro') k.ball([0.07, 0.07, 0.06], [0, y + h * 0.75, d], brass(p, GOLD));
      else k.rod([-0.2, y + h * 0.75, d], [0.2, y + h * 0.75, d], 0.035, brass(p, METAL));
    }
    k.box([w + 0.01, 0.15, d + 0.05], [0, TABLE - 0.15, d / 2], { modern: '#5A5470', rustic: p.wood, luxury: '#EFE6DA' }[p.style] ?? p.trim, { r: 0.02 });
  },
  /** (wall) */
  upper_cabinet({ k, p, color, w = 1.5, h = 1.6 }) {
    if (p.style === 'rustic') { // Open shelves with plates and jars.
      for (const y of [0, 0.85]) {
        k.box([w, 0.1, 0.8], [0, y, 0.42], p.wood);
        for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) k.box([0.08, 0.3, 0.5], [x, y - 0.3, 0.27], darker(p.wood, 0.15));
        for (let i = 0; i < 4; i += 1) {
          const x = (i - 1.5) * (w - 0.3) / 4;
          if ((i + (y ? 1 : 0)) % 2) k.cyl([0.13, 0.13, 0.42], [x, y + 0.1, 0.42], p.accents[i], { sides: 12 });
          else k.dial(0.24, 0.05, [x, y + 0.34, 0.24], lighter(p.accents[i], 0.5));
        }
      }
      return;
    }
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
      if (p.style === 'modern') for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) k.box([0.14, TABLE - 0.1, d - 0.5], [x, 0, 0], DARK);
      else if (p.style === 'rustic') for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) for (const side of [-1, 1]) k.rod([x, 0, side * (d / 2 - 0.25)], [x, TABLE - 0.1, -side * (d / 2 - 0.35)], 0.11, darker(color));
      else if (isStyled(p)) feet(k, p, corners(w - 0.35, d - 0.35), TABLE - 0.1, darker(color));
      else legs(k, w - 0.35, d - 0.35, TABLE - 0.1, darker(color), 0.1);
      k.box([w, 0.1, d], [0, TABLE - 0.1, 0], color);
      if (p.style === 'luxury') k.box([w * 0.34, 0.015, d + 0.06], [0, TABLE, 0], p.a, { r: 0 });
    }
    const side = w * 0.34;
    k.cyl([0.4, 0.22, 0.26], [-side, TABLE, 0.1], p.b);
    for (const [x, z, fruit] of [[-0.14, 0, RED], [0.15, 0.05, '#FFC93C'], [0, -0.13, '#7CC84E'], [0.02, 0.16, '#FF9F45']]) k.ball([0.15, 0.15, 0.15], [x - side, TABLE + 0.32, z + 0.1], fruit);
    if (round) return; // No room for a jug.
    k.cyl([0.17, 0.2, 0.55], [side, TABLE, 0.1], '#9FDCF2');
    k.cyl([0.19, 0.17, 0.1], [side, TABLE + 0.55, 0.1], GLASS);
    k.rod([side + 0.24, TABLE + 0.15, 0.1], [side + 0.24, TABLE + 0.5, 0.1], 0.035, GLASS);
  },

  /* Bedroom */
  /** (wall) Along the wall, 5.6 wide and 3.2 deep, with its head at -x. */
  bed({ k, p, color }) {
    const [l, w] = [5.6, 3.2];
    k.shadow(l, w, w / 2);
    if (p.style === 'modern') {
      k.box([0.34, 2.1, w + 0.2], [-l / 2 + 0.05, 0, w / 2], color, { r: 0.12 });
      k.box([0.16, 0.8, w], [l / 2 - 0.08, 0, w / 2], p.wood, { r: 0.03 });
    } else if (p.style === 'rustic') for (const [x, h] of [[-l / 2 + 0.1, 2.7], [l / 2 - 0.1, 1.7]]) {
      for (const z of [0.12, w - 0.12]) k.cyl([0.13, 0.15, h], [x, 0, z], p.wood);
      for (let y = 0.7; y < h - 0.2; y += 0.42) k.rod([x, y, 0.12], [x, y, w - 0.12], 0.09, p.wood);
    } else if (p.style === 'retro') {
      for (const [x, h] of [[-l / 2 + 0.1, 1.5], [l / 2 - 0.08, 0.7]]) {
        k.box([0.16, h, w], [x, 0, w / 2], p.wood, { r: 0.06 });
        k.cyl([w / 2, w / 2, 0.15], [x, h - 0.08, w / 2], p.wood, { tilt: [0, 0, Math.PI / 2], sides: 28 });
      }
    } else if (p.style === 'luxury') {
      for (const x of [-l / 2 + 0.1, l / 2 - 0.1]) for (const z of [0.12, w - 0.12]) { k.cyl([0.09, 0.12, 4.9], [x, 0, z], p.wood); k.ball([0.14, 0.14, 0.14], [x, 4.95, z], GOLD); }
      for (const z of [0.12, w - 0.12]) k.box([l - 0.2, 0.3, 0.08], [0, 4.5, z], color);
      k.box([0.2, 2.6, w - 0.3], [-l / 2 + 0.12, 0, w / 2], color, { r: 0.08 });
      k.box([0.16, 1.35, w], [l / 2 - 0.08, 0, w / 2], p.wood, { r: 0.06 });
    } else {
      k.box([0.2, 2.5, w], [-l / 2 + 0.1, 0, w / 2], p.wood, { r: 0.08 });
      k.box([0.16, 1.35, w], [l / 2 - 0.08, 0, w / 2], p.wood, { r: 0.06 });
    }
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
      if (p.style === 'rustic') for (const y of [1.5, 4.6]) k.box([0.9, 0.14, 0.03], [side * 0.54, y, 1.47], darker(color, 0.25), { r: 0 });
      if (p.style === 'modern' && side > 0) k.box([0.86, 3.4, 0.02], [side * 0.54, 1.45, 1.475], '#CFE6EE', { r: 0 });
      k.rod([side * 0.14, 2.4, 1.52], [side * 0.14, 3.1, 1.52], 0.04, brass(p, METAL));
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
  tool_chest({ k, color = '#D2382F' }) {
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
    for (const [x, c, h] of [[-1.4, p.c, 0.5], [-1, p.b, 0.6], [-0.6, p.d, 0.34]]) k.box([0.36, h, 0.34], [x, TABLE + 0.05, 0.1], c);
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
  office_desk({ k, p, color = p.wood, w = 4, piled = false }) {
    k.shadow(w, TABLE_DEPTH);
    for (const side of [-1, 1]) k.box([0.12, TABLE - 0.1, TABLE_DEPTH - 0.1], [side * (w / 2 - 0.1), 0, 0], METAL);
    k.box([w - 0.3, 1, 0.06], [0, 0.55, TABLE_DEPTH / 2 - 0.2], lighter(p.a, 0.35));
    k.box([w, 0.1, TABLE_DEPTH], [0, TABLE - 0.1, 0], color);
    monitor(k, [w / 2 - 0.8, TABLE, 0.25], p.a, Math.PI + 0.75);
    k.box([0.85, 0.05, 0.3], [w / 2 - 0.95, TABLE, -0.55], PAPER);
    // Folders, standing or `piled` where they would hide somebody's face, and a mug.
    if (piled) [p.a, p.b, p.c, p.d].forEach((c, i) => k.box([0.75, 0.13, 0.55], [-w / 2 + 0.6 + (i % 2) * 0.06, TABLE + i * 0.13, 0.5], c, { r: 0.01 }));
    else k.box([1, 0.12, 0.6], [-w / 2 + 0.7, TABLE, 0.55], DARK);
    if (!piled) [p.a, p.b, p.c, p.d].forEach((c, i) => k.box([0.16, 0.75, 0.5], [-w / 2 + 0.38 + i * 0.21, TABLE + 0.1, 0.55], c, { r: 0.01 }));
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

  /* Trees and plants */
  /** `kind`: round, tall, blossom, pine, birch or palm. */
  tree({ k, dice, kind = 'round', size = 1, color }) {
    const s = size * dice.range(0.94, 1.1);
    const green = color ?? dice.colors.pick(['#4FA63C', '#5FB043', '#3F9647']);
    const bark = kind === 'birch' ? '#E9E2D2' : '#8A5A3A';
    k.shadow(1.2 * s, 1.2 * s);
    if (kind === 'pine') {
      k.cyl([0.22 * s, 0.34 * s, 1.6 * s], [0, 0, 0], bark);
      for (let i = 0; i < 5; i += 1) k.push('solid', new THREE.ConeGeometry((1.9 - i * 0.33) * s, 2.1 * s, 11), new THREE.Matrix4().setPosition(0, (2.1 + i * 1.12) * s, 0), i % 2 ? '#2F8048' : '#388F4C', 'leaf');
      return;
    }
    if (kind === 'palm') {
      for (let i = 0; i < 9; i += 1) k.cyl([0.2 * s, 0.27 * s, 0.72 * s], [Math.sin(i * 0.16) * 0.9 * s, i * 0.66 * s, 0], i % 2 ? '#B98452' : '#A87344');
      const top = [Math.sin(1.44) * 0.9 * s, 6 * s, 0];
      for (let i = 0; i < 9; i += 1) k.at(...top, (i / 9) * TAU, () => {
        for (const [x, y, tilt, long] of [[0.75, 0.15, -0.1, 1.7], [2, -0.2, -0.5, 1.5], [2.95, -0.95, -0.95, 1.2]]) k.ball([(long / 2) * s, 0.07 * s, 0.34 * s], [0, 0, 0], i % 2 ? '#3F9647' : '#55AE45', { crown: false, tilt: [0, 0, tilt], shift: [x * s, y * s, 0] });
      });
      for (const x of [-0.2, 0.2]) k.ball([0.2 * s, 0.2 * s, 0.2 * s], [top[0] + x, top[1] - 0.25 * s, 0.2], '#8A5330');
      return;
    }
    const tall = kind === 'tall' ? 2 : 3.1;
    k.cyl([0.26 * s, 0.42 * s, tall * s], [0, 0, 0], bark);
    if (kind !== 'tall') for (const side of [-1, 1]) k.rod([0, 2.3 * s, 0], [side * 0.9 * s, 3.5 * s, 0.1], 0.13 * s, bark);
    if (kind === 'birch') for (const y of [0.5, 1.1, 1.9, 2.5]) k.box([0.34 * s, 0.07, 0.1], [0.05, y * s, 0.33 * s], DARK, { r: 0 });
    const leaf = kind === 'blossom' ? color ?? '#F29CB7' : green;
    const crown = (size3, at, c) => (kind === 'blossom' ? k.foliage(size3, at, c, 'solid') : k.ball(size3, at, c));
    if (kind === 'tall') crown([1.05 * s, 3 * s, 1.05 * s], [0, 4.3 * s, 0], leaf);
    else for (const [x, y, z, r] of [[0, 5.1, 0, 1.85], [-1.35, 4.15, 0.15, 1.3], [1.4, 4.35, 0.1, 1.35]]) crown([r * s, r * s * 0.9, r * s], [x * s, y * s, z * s], leaf);
  },
  bush({ k, dice, color = '#4FA63C', flowers }) {
    k.shadow(1.8, 1);
    for (const [x, r] of [[-0.7, 0.62], [0.7, 0.6], [0, 0.82]]) k.ball([r, r * 0.9, r], [x, r * 0.62, x ? 0 : 0.1], color);
    if (flowers ?? dice.chance(0.5)) for (const [x, y, z] of [[-0.75, 0.85, 0.5], [-0.3, 0.62, 0.84], [0.1, 1.05, 0.76], [0.45, 0.6, 0.7], [0.85, 0.78, 0.5]]) k.ball([0.1, 0.1, 0.1], [x, y, z], flowers ?? '#F26D8F');
  },
  /** A trimmed hedge along x, in the middle of its depth. */
  hedge({ k, w = 6, h = 1.7, d = 1.1, color = '#3F9647' }) {
    k.shadow(w, d);
    k.box([w, h, d], [0, 0, 0], color, { r: 0.28, paint: 'leaf' });
    for (let x = -w / 2 + 0.35, i = 0; x < w / 2; x += 0.5, i += 1) {
      for (const [y, z] of [[h - 0.15, 0.3], [h * 0.62, d / 2 - 0.1], [h * 0.25, d / 2 - 0.08]]) k.push('solid', new THREE.SphereGeometry(1, 9, 7).scale(0.38, 0.3, 0.24), new THREE.Matrix4().setPosition(x + scatter(i, y) * 0.2, y, z), mix(color, scatter(y, i) > 0.5 ? '#E4F06A' : '#12384A', 0.14), 'leaf');
    }
  },
  /** Flowers in the ground, `w` wide. */
  flower_bed({ k, w = 3, colors = ['#F26D8F', '#FFD24A', '#FFFFFF', '#E0483A', '#9A6BE0'] }) {
    k.box([w, 0.14, 0.9], [0, 0, 0], '#7A4B30', { layer: 'floor' });
    for (let i = 0; i < w * 5; i += 1) {
      const [x, z] = [-w / 2 + 0.15 + i * 0.2, lerp(-0.3, 0.32, scatter(i, 4))];
      const h = lerp(0.4, 0.75, scatter(i, 8));
      k.ball([0.15, 0.13, 0.13], [x, 0.2, z], LEAF, { crown: false });
      k.rod([x, 0.1, z], [x, h, z], 0.02, '#2F8048', { sides: 5 });
      k.ball([0.12, 0.1, 0.12], [x, h, z], colors[i % colors.length], { sides: 8 });
      k.ball([0.05, 0.05, 0.05], [x, h + 0.05, z + 0.08], GOLD, { sides: 6 });
    }
  },
  rock({ k, dice, size = 1, color = '#98A0AE' }) {
    k.shadow(1.6 * size, size);
    for (const [x, y, z, r] of [[0, 0.3, 0, 0.75], [0.6, 0.15, 0.2, 0.45], [-0.62, 0.12, 0.1, 0.4]]) {
      const turn = new THREE.Matrix4().makeRotationY(dice.range(0, 3)).setPosition(x * size, y * size, z * size);
      k.push('solid', new THREE.DodecahedronGeometry(r * size).scale(1.15, 0.8, 1), turn, mix(color, '#FFFFFF', x ? 0.05 : 0.14), 'none');
    }
  },

  /* Streets and squares */
  /** An old iron lamp with one or two lanterns. */
  lamp_post({ k, time, color = '#28604F', h = 5.2, double = false }) {
    const on = time !== 'day';
    k.shadow(0.6, 0.6);
    k.cyl([0.17, 0.32, 0.7], [0, 0, 0], color);
    k.rod([0, 0.6, 0], [0, h, 0], 0.085, color);
    k.cyl([0.16, 0.16, 0.12], [0, h * 0.72, 0], color);
    if (double) k.rod([-0.8, h, 0], [0.8, h, 0], 0.06, color);
    for (const x of double ? [-0.8, 0.8] : [0]) {
      k.cyl([0.34, 0.2, 0.75], [x, h + 0.05, 0], on ? LAMPLIGHT : '#F6EBC8', { sides: 6, layer: on ? 'glow' : 'solid' });
      k.cyl([0.06, 0.44, 0.34], [x, h + 0.78, 0], color, { sides: 6 });
      k.ball([0.08, 0.1, 0.08], [x, h + 1.18, 0], color);
      if (on) k.halo(1.9, [x, h + 0.4, 0.5], LAMPLIGHT, time === 'night' ? 0.6 : 0.3);
    }
    if (on) k.pool(3.6, [0, 0.4], LAMPLIGHT, time === 'night' ? 0.5 : 0.18, 0.06);
  },
  /** Little flags on a string of `w` along x. Its origin is the left end. */
  bunting({ k, w = 12, sag = 1, colors = ['#E0483A', '#F5B82E', '#2F78D0', '#3E9E58', '#F08A3C'] }) {
    const count = Math.round(w / 0.62);
    const at = (t) => [t * w, -4 * sag * t * (1 - t), 0];
    for (let i = 0; i < count; i += 1) {
      k.rod(at(i / count), at((i + 1) / count), 0.02, '#F7F1E0', { sides: 4, layer: 'wall' });
      const [x, y] = at((i + 0.5) / count);
      const flag = new THREE.Shape([[-0.22, 0], [0, -0.52], [0.22, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
      k.push('solid', new THREE.ExtrudeGeometry(flag, { depth: 0.02, bevelEnabled: false }), new THREE.Matrix4().setPosition(x, y, 0), colors[i % colors.length], 'none');
    }
  },
  fountain({ k, color = '#D8CBB2' }) {
    k.shadow(5.4, 5.4);
    k.cyl([2.6, 2.75, 0.8], [0, 0, 0], color, { sides: 32 });
    k.cyl([2.3, 2.3, 0.05], [0, 0.78, 0], '#4FB4E6', { sides: 32 });
    k.cyl([0.35, 0.5, 1.9], [0, 0.7, 0], lighter(color, 0.2));
    k.cyl([1.25, 0.5, 0.45], [0, 2.3, 0], color, { sides: 28 });
    k.cyl([1.1, 1.1, 0.04], [0, 2.74, 0], '#4FB4E6', { sides: 28 });
    k.cyl([0.16, 0.22, 0.8], [0, 2.7, 0], lighter(color, 0.2));
    k.ball([0.28, 0.28, 0.28], [0, 3.6, 0], color);
    for (let i = 0; i < 10; i += 1) {
      const [x, z] = [Math.cos((i / 10) * TAU), Math.sin((i / 10) * TAU)];
      k.rod([x * 1.15, 2.72, z * 1.15], [x * 1.55, 2, z * 1.55], 0.045, '#BFE9FB', { layer: 'wall' });
      k.rod([x * 1.55, 2, z * 1.55], [x * 1.72, 0.84, z * 1.72], 0.045, '#BFE9FB', { layer: 'wall' });
      k.disc(0.2, [x * 1.72, z * 1.72], '#E6F8FF', 1040);
    }
  },
  /** A stall with a striped roof, selling `goods`: fruit, flowers or hats. */
  market_stall({ k, color, w = 3.6, goods = 'fruit' }) {
    k.shadow(w, 2);
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) for (const z of [-0.85, 0.85]) k.rod([x, 0, z], [x, z > 0 ? 3.9 : 4.5, z], 0.07, '#F7F1E0');
    k.box([w, 1.35, 1.7], [0, 0, 0], '#C98A4B');
    for (let i = 0; i < 5; i += 1) k.box([w / 5 - 0.08, 1.05, 0.05], [(i - 2) * (w / 5), 0.15, 0.87], '#DFA766');
    k.at(0, 1.35, 0.1, 0, () => k.within(new THREE.Matrix4().makeRotationX(0.22), () => {
      const colors = { fruit: ['#E0483A', '#F08A3C', '#8CC63F', '#F5D02E'], flowers: ['#F26D8F', '#FFD24A', '#9A6BE0', '#FFFFFF'], hats: ACCENTS }[goods];
      for (let i = 0; i < 4; i += 1) {
        const x = (i - 1.5) * (w / 4.2);
        k.box([w / 4.5, 0.26, 1.5], [x, 0, 0], '#E2B377');
        for (let j = 0; j < 9; j += 1) {
          const at = [x + ((j % 3) - 1) * w * 0.065, 0.34, (Math.floor(j / 3) - 1) * 0.44];
          k.ball(goods === 'hats' ? [0.23, 0.14, 0.2] : [0.18, 0.18, 0.18], at, colors[(i + (goods === 'fruit' ? 0 : j)) % colors.length], { crown: false, sides: 10 });
          if (goods === 'flowers') k.ball([0.07, 0.07, 0.07], [at[0], 0.5, at[2] + 0.06], GOLD, { sides: 6 });
        }
      }
    }));
    const stripes = 9;
    for (let i = 0; i < stripes; i += 1) {
      const x = (i - (stripes - 1) / 2) * ((w + 0.5) / stripes);
      k.box([(w + 0.5) / stripes, 0.1, 2.5], [x, 4.15, 0.1], i % 2 ? '#FBF3E0' : color, { r: 0, tilt: [0.34, 0, 0] });
      k.box([(w + 0.5) / stripes, 0.4, 0.06], [x, 3.42, 1.28], i % 2 ? '#FBF3E0' : color, { r: 0.02 });
    }
  },
  /** A round table with two chairs under a parasol. */
  cafe_table({ k, color, parasol = true }) {
    k.shadow(2, 2);
    k.cyl([0.4, 0.5, 0.1], [0, 0, 0], DARK);
    k.rod([0, 0.1, 0], [0, parasol ? 4.5 : TABLE - 0.1, 0], 0.06, '#F7F1E0');
    k.cyl([0.95, 0.95, 0.1], [0, TABLE - 0.1, 0], '#F7F1E0', { sides: 28 });
    mug(k, [-0.4, TABLE, 0.3], color);
    k.cyl([0.28, 0.2, 0.06], [0.4, TABLE, 0.25], PAPER);
    k.ball([0.18, 0.12, 0.15], [0.4, TABLE + 0.14, 0.25], '#D98F3F');
    for (const side of [-1, 1]) k.at(side * 1.55, 0, 0, -side * Math.PI / 2, () => PROPS.chair({ k, p: {}, color: '#2F8068' }));
    if (!parasol) return;
    for (let i = 0; i < 8; i += 1) {
      const slice = new THREE.CylinderGeometry(0.06, 2, 0.75, 3, 1, false, (i / 8) * TAU, TAU / 8);
      k.push('solid', slice, new THREE.Matrix4().setPosition(0, 4.3, 0), i % 2 ? '#FBF3E0' : color, 'none');
    }
    k.ball([0.1, 0.12, 0.1], [0, 4.75, 0], color);
  },
  /** (wall) */
  dumpster({ k, color = '#2E8B6B' }) {
    k.shadow(3, 1.7, 0.9);
    k.box([3, 1.7, 1.6], [0, 0.25, 0.9], color, { r: 0.07 });
    for (const x of [-1, -0.33, 0.33, 1]) k.box([0.12, 1.5, 0.08], [x, 0.35, 1.73], darker(color, 0.2));
    for (const x of [-0.76, 0.76]) k.box([1.46, 0.14, 1.75], [x, 1.98, 0.88], darker(color, 0.3), { tilt: [0.12, 0, 0] });
    for (const x of [-1.2, 1.2]) for (const z of [0.3, 1.5]) k.ball([0.14, 0.14, 0.14], [x, 0.14, z], DARK);
    k.ball([0.45, 0.4, 0.4], [1.9, 0.38, 0.6], '#4B4762');
    k.ball([0.1, 0.12, 0.1], [1.9, 0.82, 0.6], '#4B4762');
  },
  /** (wall) Iron balconies and stairs, `floors` high. */
  fire_escape({ k, floors = 2, color = '#4A4A66' }) {
    for (let i = 0; i < floors; i += 1) {
      const y = 4.2 + i * 3.2;
      k.box([3.4, 0.12, 1.3], [0, y, 0.68], color);
      for (let x = -1.65; x <= 1.66; x += 0.3) k.rod([x, y, 1.3], [x, y + 1, 1.3], 0.025, color, { sides: 5 });
      k.rod([-1.7, y + 1, 1.3], [1.7, y + 1, 1.3], 0.05, color);
      for (const x of [-1.7, 1.7]) k.rod([x, y + 1, 0], [x, y + 1, 1.3], 0.05, color);
      if (i < floors - 1) for (const z of [0.5, 1.05]) k.rod([-1.2, y + 0.1, z], [1.1, y + 3.2, z], 0.05, color);
      if (i < floors - 1) for (let t = 0.1; t < 1; t += 0.13) k.box([0.3, 0.05, 0.55], [lerp(-1.2, 1.1, t), y + 0.1 + 3.1 * t, 0.78], color);
    }
    for (const x of [-0.3, 0.3]) k.rod([x + 1.1, 2, 1.2], [x + 1.1, 4.2, 1.2], 0.045, color);
    for (let y = 2.2; y < 4.2; y += 0.4) k.rod([0.8, y, 1.2], [1.4, y, 1.2], 0.035, color);
  },
  crates({ k, dice, color = '#C98A4B' }) {
    k.shadow(1.6, 1.3);
    const crate = (x, y, turn, s) => k.at(x, y, 0, turn, () => {
      k.box([1.2 * s, 1.1 * s, 1.1 * s], [0, 0, 0], darker(color, 0.15));
      for (const dy of [0.03, 0.4, 0.77]) k.box([1.26 * s, 0.28 * s, 1.16 * s], [0, dy * s, 0], lighter(color, 0.12));
      for (const dx of [-0.54, 0.54]) k.box([0.14 * s, 1.12 * s, 1.2 * s], [dx * s, 0, 0], color);
    });
    crate(-0.5, 0, 0.1, 1);
    crate(0.85, 0, -0.2, 0.85);
    crate(0, 1.12, dice.range(-0.3, 0.3), 0.8);
  },
  barrel({ k, color = '#B5733C' }) {
    k.shadow(1, 1);
    k.cyl([0.55, 0.45, 0.75], [0, 0, 0], color);
    k.cyl([0.45, 0.55, 0.75], [0, 0.75, 0], color);
    for (const y of [0.25, 1.15]) k.cyl([0.55, 0.55, 0.12], [0, y, 0], STEEL);
  },
  /** Runs along x from the origin. */
  iron_fence({ k, w = 8, h = 2.2, color = '#28604F' }) {
    for (const y of [0.25, h - 0.3]) k.box([w, 0.09, 0.07], [w / 2, y, 0], color);
    const count = Math.round(w / 0.34);
    for (let i = 0; i <= count; i += 1) {
      const big = i % 8 === 0;
      k.rod([(i * w) / count, 0, 0], [(i * w) / count, h + (big ? 0.15 : 0), 0], big ? 0.075 : 0.032, color, { sides: 6 });
      k.ball(big ? [0.12, 0.12, 0.12] : [0.05, 0.1, 0.05], [(i * w) / count, h + (big ? 0.25 : 0.04), 0], color, { sides: 7 });
    }
  },
  /** Runs along x from the origin. */
  chain_fence({ k, w = 8, h = 3.6, color = '#9AA6B5' }) {
    for (let x = 0; x <= w + 0.01; x += w / Math.round(w / 3)) k.rod([x, 0, 0], [x, h, 0], 0.07, color);
    k.rod([0, h, 0], [w, h, 0], 0.05, color);
    const wire = { sides: 3, layer: 'wall' };
    for (let x = -h; x < w; x += 0.5) {
      const [from, to] = [Math.max(0, x), Math.min(w, x + h)];
      k.rod([from, from - x, 0], [to, to - x, 0], 0.013, color, wire);
      k.rod([from, h - (from - x), 0], [to, h - (to - x), 0], 0.013, color, wire);
    }
  },
  bicycle_rack({ k, color = '#2F78D0' }) {
    for (let i = 0; i < 5; i += 1) {
      const x = (i - 2) * 0.55;
      for (const z of [-0.4, 0.4]) k.rod([x, 0, z], [x, 1, z], 0.05, color);
      k.rod([x, 1, -0.4], [x, 1, 0.4], 0.05, color);
    }
  },
  clothesline({ k, w = 5 }) {
    for (const x of [-w / 2, w / 2]) {
      k.rod([x, 0, 0], [x, 3.2, 0], 0.08, '#F7F1E0');
      k.rod([x, 3.1, -0.5], [x, 3.1, 0.5], 0.06, '#F7F1E0');
    }
    k.rod([-w / 2, 3.1, 0.3], [w / 2, 3.1, 0.3], 0.02, DARK, { sides: 4 });
    ['#E0483A', '#FBF3E0', '#2F78D0', '#F5B82E', '#3E9E58'].forEach((color, i) => {
      const x = (i - 2) * (w / 5.4);
      k.box([0.68, 1, 0.05], [x, 2.08, 0.3], color);
      if (i % 2 === 0) for (const side of [-1, 1]) k.box([0.28, 0.36, 0.05], [x + side * 0.42, 2.66, 0.3], color, { tilt: [0, 0, side * 0.5] });
    });
  },

  /* Home */
  /** (wall) */
  radiator({ k, w = 2.4, color = '#F3EBD8' }) {
    for (let i = 0; i < w / 0.2; i += 1) k.box([0.15, 1.15, 0.3], [-w / 2 + 0.1 + i * 0.2, 0.2, 0.22], color, { r: 0.06 });
    k.rod([-w / 2 - 0.15, 0.35, 0.22], [w / 2, 0.35, 0.22], 0.04, color);
    k.ball([0.08, 0.08, 0.08], [-w / 2 - 0.16, 0.45, 0.22], DARK);
  },
  /** (wall) Stone or brick, with a fire that glows. */
  fireplace({ k, p, color = '#C4633F' }) {
    k.shadow(3.6, 1.1, 0.5);
    k.box([3.6, 3, 0.9], [0, 0, 0.45], color, { r: 0 });
    k.at(0, 0, 0.905, 0, () => k.courses({ w: [-1.8, 1.8], h: [0, 3], size: [0.6, 0.25], color, holes: [[-0.95, 0.95, 0.15, 1.95]] }));
    k.box([1.9, 1.8, 0.06], [0, 0.15, 0.91], '#2A2038', { r: 0 });
    k.box([4, 0.24, 1.25], [0, 3, 0.5], p.wood);
    k.box([2.2, 8 - 3.2, 0.6], [0, 3.24, 0.3], color, { r: 0 });
    k.at(0, 3.24, 0.605, 0, () => k.courses({ w: [-1.1, 1.1], h: [0, 4.7], size: [0.6, 0.25], color }));
    for (const [x, tilt] of [[-0.25, 0.25], [0.25, -0.25]]) k.cyl([0.14, 0.14, 1.1], [x, -0.2, 1.05], '#7A4B30', { tilt: [0, 0, Math.PI / 2 + tilt] });
    for (const [x, h, c] of [[-0.3, 0.9, '#F08A3C'], [0.3, 0.8, '#F08A3C'], [0, 1.2, '#F5B82E'], [0.05, 0.7, '#FFF0B0']]) k.cyl([0, 0.26, h], [x, 0.38, 1.02 + h * 0.02], c, { layer: 'glow', sides: 10 });
    k.halo(2.1, [0, 1, 1.3], '#FFB25A', 0.45);
    k.pool(2.4, [0, 1.8], '#FFB25A', 0.4);
    for (const [x, c] of [[-1.5, p.a], [1.5, p.c]]) k.cyl([0.16, 0.22, 0.5], [x, 3.24, 0.6], c);
    k.at(0, 3.24, 0.7, 0, () => PROPS.picture({ k, dice: { pick: () => 'hills' }, color: p.b, w: 1.3, h: 1.1 }));
  },
  /** (wall) */
  bathtub({ k, color = '#FBF7EE' }) {
    k.shadow(4.4, 2.2, 1.1);
    k.box([4.4, 1.5, 2.1], [0, 0, 1.08], color, { r: 0.2 });
    k.box([4, 0.04, 1.7], [0, 1.48, 1.08], '#BFE6F5', { r: 0.02 });
    for (const [x, z, r] of [[-1.3, 0.9, 0.34], [-0.8, 1.3, 0.42], [-0.2, 0.95, 0.36], [0.4, 1.35, 0.3], [-1.6, 1.4, 0.26]]) k.ball([r, r * 0.8, r], [x, 1.55, z], '#FFFFFF');
    k.rod([1.9, 1.5, 0.4], [1.9, 2.2, 0.4], 0.06, METAL);
    k.rod([1.9, 2.2, 0.4], [1.5, 2.15, 0.7], 0.06, METAL);
    k.ball([0.26, 0.2, 0.2], [1.1, 1.66, 1], '#F5C32E');
    k.ball([0.15, 0.15, 0.15], [1.24, 1.92, 1], '#F5C32E');
    k.ball([0.08, 0.05, 0.06], [1.4, 1.9, 1], '#F08A3C');
  },
  /** (wall) */
  toilet({ k, color = '#FBF7EE' }) {
    k.shadow(1.1, 1.6, 0.8);
    k.box([1.1, 1.1, 0.5], [0, 1, 0.28], color, { r: 0.08 });
    k.cyl([0.4, 0.3, 0.8], [0, 0, 1], color);
    k.cyl([0.56, 0.42, 0.3], [0, 0.72, 1.05], color, { sides: 24 });
    k.cyl([0.58, 0.58, 0.09], [0, 1.02, 1.05], '#C98A4B', { sides: 24 });
    k.ball([0.08, 0.05, 0.08], [0, 2.12, 0.28], METAL);
  },
  /** (wall) One sink on a cabinet, with a mirror above. */
  washstand({ k, p, color, w = 2.4 }) {
    k.shadow(w, 1.6, 0.8);
    k.box([w, 1.5, 1.5], [0, 0.1, 0.78], color);
    for (const x of [-w / 4, w / 4]) {
      k.box([w / 2 - 0.16, 1.2, 0.05], [x, 0.25, 1.54], lighter(color, 0.2));
      k.ball([0.05, 0.05, 0.05], [x * 0.3, 0.95, 1.6], GOLD);
    }
    k.box([w + 0.1, 0.14, 1.65], [0, 1.6, 0.8], '#FBF7EE');
    k.ball([0.68, 0.14, 0.5], [0, 1.74, 0.9], '#FFFFFF');
    k.ball([0.55, 0.05, 0.38], [0, 1.85, 0.9], '#A9D9EC');
    k.rod([0, 1.7, 0.25], [0, 2.25, 0.25], 0.06, METAL);
    k.rod([0, 2.25, 0.25], [0, 2.18, 0.6], 0.06, METAL);
    k.cyl([0.13, 0.12, 0.32], [-w / 2 + 0.3, 1.74, 0.6], p.b);
    for (const [x, c] of [[-0.05, '#E0483A'], [0.05, '#3E9E58']]) k.rod([-w / 2 + 0.3 + x, 1.95, 0.6], [-w / 2 + 0.3 + x * 2.4, 2.42, 0.6], 0.025, c);
    PROPS.mirror({ k, w: w - 0.5, h: 2.1, bottom: 2.8 });
  },
  /** (wall) A towel on a rail. */
  towel({ k, color }) {
    k.rod([-0.6, 1.5, 0.15], [0.6, 1.5, 0.15], 0.035, METAL);
    k.box([0.85, 1.4, 0.1], [0, 0.18, 0.17], color, { r: 0.04 });
    for (const y of [0.35, 0.5]) k.box([0.86, 0.06, 0.11], [0, y, 0.17], '#FBF3E0', { r: 0 });
  },
  /** (wall) A chest of drawers. */
  dresser({ k, p, color = p.wood, w = 2.4 }) {
    k.shadow(w, 1.2, 0.6);
    k.box([w, 2.3, 1.15], [0, 0.12, 0.6], color);
    for (let i = 0; i < 3; i += 1) {
      k.box([w - 0.2, 0.62, 0.05], [0, 0.22 + i * 0.72, 1.19], lighter(color, 0.16));
      if (p.style === 'modern') k.rod([-w / 5, 0.72 + i * 0.72, 1.24], [w / 5, 0.72 + i * 0.72, 1.24], 0.03, DARK);
      else for (const x of [-w / 4, w / 4]) k.ball([0.07, 0.07, 0.06], [x, 0.53 + i * 0.72, 1.25], brass(p, GOLD));
    }
    k.box([w + 0.14, 0.12, 1.28], [0, 2.42, 0.62], darker(color, 0.12));
  },
  /** A box of toys with a ball and a teddy bear. */
  toy_box({ k, color }) {
    k.shadow(2, 1.3);
    k.box([1.9, 1, 1.2], [0, 0, 0], color);
    k.box([1.7, 0.1, 1], [0, 0.95, 0], darker(color, 0.4));
    k.ball([0.36, 0.36, 0.36], [-0.5, 1.15, 0.05], '#E0483A');
    k.box([0.45, 0.45, 0.45], [0.55, 0.95, 0.1], '#F5B82E', { tilt: [0.3, 0.4, 0.2] });
    k.at(1.45, 0, 0.3, -0.2, () => {
      const fur = '#B5733C';
      k.ball([0.36, 0.4, 0.3], [0, 0.4, 0], fur);
      k.ball([0.33, 0.31, 0.3], [0, 0.98, 0], fur);
      for (const x of [-0.26, 0.26]) {
        k.ball([0.13, 0.13, 0.08], [x, 1.24, 0], fur);
        k.ball([0.15, 0.15, 0.28], [x, 0.18, 0.28], fur);
        k.ball([0.05, 0.05, 0.03], [x * 0.45, 1.05, 0.29], DARK);
      }
      k.ball([0.15, 0.11, 0.08], [0, 0.9, 0.27], '#E9C08F');
      k.ball([0.05, 0.04, 0.03], [0, 0.95, 0.35], DARK);
    });
    k.at(-1.35, 0, 0.35, 0.3, () => {
      for (const [x, y, c, letter] of [[-0.25, 0, '#2F78D0', 'A'], [0.25, 0, '#3E9E58', 'B'], [0, 0.46, '#F08A3C', 'C']]) {
        k.box([0.45, 0.45, 0.45], [x, y, 0], c);
        k.text(letter, [x, y + 0.11, 0.235], 0.045, '#FFFFFF');
      }
    });
  },
  /** (wall) A rocket, some stars and a planet. */
  space_poster({ k }) {
    k.box([1.7, 2.3, 0.05], [0, 0, 0.03], '#22307A');
    k.ball([0.34, 0.34, 0.01], [0.42, 1.75, 0.06], '#F08A3C');
    k.ball([0.52, 0.09, 0.01], [0.42, 1.75, 0.07], '#F5D98A');
    k.ball([0.2, 0.55, 0.02], [-0.2, 1, 0.07], '#F7F1E0');
    k.ball([0.09, 0.09, 0.02], [-0.2, 1.15, 0.09], '#4FB4E6');
    for (const x of [-0.42, 0.02]) k.box([0.14, 0.32, 0.02], [x, 0.45, 0.07], '#E0483A');
    k.ball([0.1, 0.26, 0.02], [-0.2, 0.3, 0.07], '#F5B82E');
    for (const [x, y] of [[-0.6, 1.9], [-0.35, 2.05], [0.6, 1.1], [0.55, 0.5], [-0.65, 0.5], [0.2, 0.3]]) k.ball([0.035, 0.035, 0.01], [x, y, 0.06], '#FFFFFF');
  },
  barbecue({ k, color = '#3A3354' }) {
    k.shadow(1.4, 1.1);
    for (const x of [-0.5, 0.5]) for (const z of [-0.3, 0.3]) k.rod([x, 0, z], [x * 0.7, 1.3, z], 0.05, METAL);
    k.ball([0.85, 0.5, 0.7], [0, 1.45, 0], color);
    k.cyl([0.82, 0.82, 0.05], [0, 1.66, 0], STEEL);
    for (const x of [-0.35, 0, 0.35]) k.rod([x, 1.78, -0.25], [x, 1.78, 0.25], 0.08, '#C4633F');
    k.box([0.8, 0.07, 0.7], [1.15, 1.55, 0], '#C98A4B');
    k.cyl([0.12, 0.12, 0.45], [1.2, 1.62, 0], '#E0483A');
  },
  doghouse({ k, color = '#E0483A' }) {
    k.shadow(1.8, 1.8);
    k.box([1.7, 1.3, 1.7], [0, 0, 0], '#DFAE70');
    k.gable([1.7, 0.95, 1.7], [0, 1.3, 0], color);
    k.box([0.85, 0.75, 0.04], [0, 0.05, 0.86], DARK);
    k.dial(0.42, 0.04, [0, 0.78, 0.86], DARK);
  },
  /** A kennel of sand with a bucket in it. */
  sandbox({ k, w = 3.4 }) {
    k.box([w, 0.1, 2.6], [0, 0.16, 0], '#F0CF85', { layer: 'floor' });
    for (const z of [-1.35, 1.35]) k.box([w + 0.3, 0.42, 0.26], [0, 0, z], '#C98A4B');
    for (const x of [-w / 2, w / 2]) k.box([0.26, 0.42, 2.7], [x, 0, 0], '#C98A4B');
    k.cyl([0.3, 0.22, 0.48], [-0.8, 0.26, 0.2], '#E0483A');
    for (const [x, h] of [[0.4, 0.5], [0.9, 0.35]]) k.cyl([0.22, 0.34, h], [x, 0.26, -0.2], '#E2BA68');
  },

  /* School */
  /** (wall) Green, in a wooden frame, with chalk drawings. */
  blackboard({ k, p, dice, w = 6, h = 2.7 }) {
    k.box([w + 0.34, h + 0.34, 0.12], [0, -0.17, 0.06], p.wood);
    k.box([w, h, 0.03], [0, 0, 0.11], '#23614C', { r: 0, layer: 'wall' });
    const chalk = '#EAF4E6';
    const line = (from, to, color = chalk) => k.rod([...from, 0.14], [...to, 0.14], 0.022, color, { layer: 'wall', sides: 5 });
    k.text(dice.pick(['5 + 7 = 12', '9 + 3 = 12', '8 + 4 = 12']), [-w * 0.24, h * 0.66, 0.13], 0.085, chalk);
    k.text('ABC', [-w * 0.28, h * 0.25, 0.13], 0.1, '#F5D98A');
    const x = w * 0.14;
    line([x, 0.6], [x, 1.9]); line([x, 0.6], [x + 1.4, 0.6]); line([x, 1.9], [x + 1.4, 0.6], '#F5D98A');
    for (let i = 0; i < 16; i += 1) line([w * 0.4 + Math.cos(i / 16 * TAU) * 0.4, h * 0.66 + Math.sin(i / 16 * TAU) * 0.4], [w * 0.4 + Math.cos((i + 1) / 16 * TAU) * 0.4, h * 0.66 + Math.sin((i + 1) / 16 * TAU) * 0.4], '#F4A6A0');
    k.box([w * 0.8, 0.09, 0.32], [0, -0.26, 0.2], darker(p.wood));
    ['#FFFFFF', '#F5D98A', '#F4A6A0'].forEach((c, i) => k.rod([-0.9 + i * 0.45, -0.12, 0.27], [-0.65 + i * 0.45, -0.12, 0.27], 0.04, c));
    k.box([0.5, 0.16, 0.2], [1, -0.17, 0.24], p.wood);
  },
  /** With glasses and a burner. Its user stands on the -z side. */
  lab_bench({ k, p, color = '#F3EBD8', w = 3.6 }) {
    k.shadow(w, 1.9);
    k.box([w - 0.2, TABLE - 0.14, 1.7], [0, 0, 0], p.a);
    for (let i = 0; i < 3; i += 1) k.box([w / 3 - 0.25, 1.2, 0.05], [(i - 1) * (w / 3.1), 0.2, 0.87], lighter(p.a, 0.2));
    k.box([w, 0.14, 1.95], [0, TABLE - 0.14, 0], color);
    const flask = (x, z, c, s = 1) => {
      k.cyl([0.1 * s, 0.34 * s, 0.5 * s], [x, TABLE, z], c);
      k.cyl([0.09 * s, 0.09 * s, 0.3 * s], [x, TABLE + 0.48 * s, z], '#DDF2FA');
      k.cyl([0.13 * s, 0.13 * s, 0.05], [x, TABLE + 0.76 * s, z], '#DDF2FA');
    };
    flask(-w * 0.34, 0.3, '#3FB56B');
    flask(-w * 0.14, 0.1, '#E0483A', 0.8);
    k.box([0.9, 0.36, 0.2], [w * 0.2, TABLE, 0.2], '#C98A4B');
    for (const [x, c] of [[-0.28, '#4FB4E6'], [0, '#F5B82E'], [0.28, '#9A6BE0']]) k.cyl([0.09, 0.09, 0.56], [w * 0.2 + x, TABLE + 0.1, 0.34], c);
    k.at(w * 0.37, TABLE, 0.1, 0.3, () => {
      k.box([0.5, 0.08, 0.6], [0, 0, 0], DARK);
      k.box([0.13, 0.75, 0.13], [0, 0.05, -0.2], DARK);
      k.rod([0, 0.35, 0.02], [0, 0.95, -0.12], 0.1, METAL);
      k.box([0.34, 0.05, 0.3], [0, 0.28, 0.08], STEEL);
    });
  },
  /** (wall) */
  periodic_table({ k, w = 3.6 }) {
    k.box([w, 2, 0.06], [0, 0, 0.04], '#F7F1E0');
    const s = (w - 0.3) / 18;
    for (let row = 0; row < 7; row += 1) for (let i = 0; i < 18; i += 1) {
      if ((row === 0 && i > 0 && i < 17) || ((row === 1 || row === 2) && i > 1 && i < 12)) continue;
      k.box([s - 0.03, s - 0.03, 0.02], [(i - 8.5) * s, 1.6 - row * s * 1.1, 0.07], i < 2 ? '#E0483A' : i < 12 ? '#F5B82E' : i < 17 ? '#3E9E58' : '#2F78D0', { r: 0, layer: 'wall' });
    }
  },
  skeleton({ k }) {
    const bone = '#F3EBD8';
    k.shadow(0.9, 0.9);
    k.cyl([0.4, 0.45, 0.1], [0, 0, 0], DARK);
    k.rod([0, 0.1, -0.15], [0, 4.1, -0.15], 0.04, METAL);
    k.ball([0.36, 0.4, 0.36], [0, 3.8, 0], bone);
    k.box([0.34, 0.2, 0.3], [0, 3.28, 0.1], bone, { r: 0.06 });
    for (const x of [-0.14, 0.14]) k.ball([0.1, 0.12, 0.05], [x, 3.78, 0.33], DARK);
    k.rod([0, 1.7, 0], [0, 3.3, 0], 0.07, bone);
    for (let i = 0; i < 4; i += 1) k.ball([0.44 - i * 0.05, 0.05, 0.24], [0, 2.95 - i * 0.22, 0.03], bone);
    k.ball([0.36, 0.17, 0.2], [0, 1.72, 0], bone);
    for (const x of [-1, 1]) {
      k.rod([x * 0.42, 3, 0], [x * 0.56, 2.25, 0], 0.055, bone);
      k.rod([x * 0.56, 2.25, 0], [x * 0.55, 1.55, 0.1], 0.05, bone);
      k.rod([x * 0.22, 1.65, 0], [x * 0.24, 0.9, 0.04], 0.07, bone);
      k.rod([x * 0.24, 0.9, 0.04], [x * 0.24, 0.22, 0], 0.06, bone);
    }
  },
  /** (wall) Cups and medals behind glass. */
  trophy_case({ k, p, color = p.wood, w = 2.8 }) {
    k.shadow(w, 0.9, 0.45);
    k.box([w, 4.6, 0.85], [0, 0, 0.45], color);
    k.box([w - 0.3, 3, 0.04], [0, 1.35, 0.88], '#F3DDA6', { r: 0 });
    k.box([w - 0.3, 0.9, 0.05], [0, 0.2, 0.88], lighter(color, 0.15));
    for (const y of [1.4, 2.9]) {
      k.box([w - 0.3, 0.08, 0.3], [0, y, 0.95], color);
      for (let i = 0; i < 3; i += 1) {
        const x = (i - 1) * (w / 3.4);
        k.box([0.32, 0.16, 0.24], [x, y + 0.08, 0.98], DARK);
        k.cyl([0.05, 0.1, 0.2], [x, y + 0.24, 0.98], GOLD);
        k.cyl([0.24, 0.1, 0.42], [x, y + 0.42, 0.98], i % 2 ? METAL : '#F5B82E');
        for (const side of [-1, 1]) k.ball([0.06, 0.12, 0.05], [x + side * 0.25, y + 0.65, 0.98], i % 2 ? METAL : '#F5B82E');
      }
    }
  },
  /** (wall) Wooden bars to climb on. */
  wall_bars({ k, w = 2.6, color = '#DFAE70' }) {
    for (const x of [-w / 2, 0, w / 2]) k.box([0.14, 5.4, 0.4], [x, 0, 0.2], color);
    for (let y = 0.4; y < 5.4; y += 0.38) k.rod([-w / 2, y, 0.32], [w / 2, y, 0.32], 0.055, lighter(color, 0.15));
  },
  ball_cart({ k }) {
    k.shadow(1.8, 1.2);
    for (const x of [-0.8, 0.8]) for (const z of [-0.5, 0.5]) {
      k.rod([x, 0.15, z], [x, 1.5, z], 0.05, METAL);
      k.ball([0.12, 0.12, 0.12], [x, 0.12, z], DARK);
    }
    for (const y of [0.4, 1.5]) for (const z of [-0.5, 0.5]) k.rod([-0.8, y, z], [0.8, y, z], 0.045, METAL);
    for (const [x, y, z, c] of [[-0.5, 0.78, 0, '#E07A2E'], [0.05, 0.78, 0.15, '#2F78D0'], [0.55, 0.78, -0.1, '#F5B82E'], [-0.25, 1.35, 0, '#F7F1E0'], [0.35, 1.38, 0.05, '#E07A2E']]) k.ball([0.36, 0.36, 0.36], [x, y, z], c);
  },
  /** (wall) Rows of seats that go up towards the back. */
  bleachers({ k, color, w = 8, rows = 3 }) {
    for (let i = 0; i < rows; i += 1) {
      const z = (rows - i) * 1.1;
      k.box([w, 0.16, 0.85], [0, 0.75 + i * 0.75, z], color);
      k.box([w, 0.12, 0.6], [0, 0.3 + i * 0.75, z + 0.3], METAL);
    }
    for (let x = -w / 2 + 0.3; x <= w / 2; x += (w - 0.6) / 4) for (let i = 0; i < rows; i += 1) k.box([0.14, 0.75 + i * 0.75, 0.14], [x, 0, (rows - i) * 1.1], STEEL);
  },
  /** Opens towards +z. */
  soccer_goal({ k, w = 5.4, h = 3 }) {
    const white = '#F7F7F2';
    for (const x of [-w / 2, w / 2]) {
      k.rod([x, 0, 0], [x, h, 0], 0.1, white);
      k.rod([x, h, 0], [x, 0, -1.8], 0.05, white);
      k.rod([x, 0, 0], [x, 0, -1.8], 0.05, white);
    }
    k.rod([-w / 2, h, 0], [w / 2, h, 0], 0.1, white);
    const net = { sides: 3, layer: 'wall' };
    for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.45) k.rod([x, h, 0], [x, 0, -1.8], 0.014, white, net);
    for (let t = 0.12; t < 1; t += 0.14) k.rod([-w / 2, h * (1 - t), -1.8 * t], [w / 2, h * (1 - t), -1.8 * t], 0.014, white, net);
  },
  seesaw({ k, color }) {
    k.shadow(4.6, 0.9);
    k.cyl([0.12, 0.5, 0.95], [0, 0, 0], '#F5B82E', { sides: 4 });
    k.within(new THREE.Matrix4().makeRotationZ(0.2).setPosition(0, 1, 0), () => {
      k.box([4.6, 0.14, 0.5], [0, -0.05, 0], color);
      for (const x of [-1.8, 1.8]) {
        k.rod([x, 0, 0], [x, 0.6, 0], 0.045, DARK);
        k.rod([x, 0.6, -0.3], [x, 0.6, 0.3], 0.045, DARK);
      }
    });
  },
  /** A tower with a roof, a climbing net and a slide that runs down to the left. */
  play_tower({ k }) {
    k.shadow(3, 2.4);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.rod([x, 0, z], [x, 5, z], 0.12, '#C98A4B');
    k.box([2.4, 0.18, 2.4], [0, 2.4, 0], '#DFAE70');
    k.gable([2.4, 1.3, 2.4], [0, 4.9, 0], '#E0483A');
    for (const z of [-1, 1]) for (const y of [3, 3.4]) k.box([2, 0.14, 0.1], [0, y, z], '#F5B82E');
    for (const x of [-0.6, -0.2, 0.2, 0.6]) k.rod([x, 0, 1.05], [x, 2.4, 1.05], 0.03, '#F7F1E0');
    for (const y of [0.4, 0.8, 1.2, 1.6, 2]) k.rod([-0.9, y, 1.05], [0.9, y, 1.05], 0.03, '#F7F1E0');
    const length = Math.hypot(3.4, 2.3);
    const tilt = [0, 0, Math.atan2(2.3, 3.4)];
    k.box([length, 0.1, 1.1], [-2.8, 1.25, 0], '#2F78D0', { tilt });
    for (const z of [-0.55, 0.55]) k.box([length, 0.38, 0.1], [-2.8, 1.3, z], '#4F94E4', { tilt });
  },

  /* Shops and work */
  /** (wall) Bread and baguettes on slanted boards. */
  bread_shelf({ k, p, color = p.wood, w = 3.2 }) {
    k.box([w, 3.2, 0.1], [0, 0, 0.05], darker(color, 0.15));
    for (const x of [-w / 2, w / 2]) k.box([0.12, 3.3, 0.8], [x, 0, 0.42], color);
    for (let row = 0; row < 3; row += 1) {
      const y = 0.15 + row * 1.05;
      k.box([w, 0.1, 0.8], [0, y, 0.45], color);
      if (row === 2) for (let x = -w / 2 + 0.3; x < w / 2 - 0.15; x += 0.24) k.rod([x, y + 0.15, 0.55], [x + 0.06, y + 0.95, 0.25], 0.09, '#D98F3F');
      else for (let x = -w / 2 + 0.42; x < w / 2 - 0.2; x += 0.62) {
        k.ball(row ? [0.27, 0.19, 0.22] : [0.25, 0.23, 0.24], [x, y + 0.26, 0.5], row ? '#D9862F' : '#B96A2A');
        for (const dx of [-0.1, 0.05]) k.box([0.04, 0.03, 0.26], [x + dx, y + (row ? 0.43 : 0.46), 0.5], '#F3D9A2', { r: 0 });
      }
    }
  },
  /** (wall) With a fire behind its door. */
  brick_oven({ k, color = '#C4633F' }) {
    k.shadow(3.2, 1.8, 0.9);
    k.box([3.2, 4, 1.7], [0, 0, 0.86], color, { r: 0 });
    k.at(0, 0, 1.715, 0, () => k.courses({ w: [-1.6, 1.6], h: [0, 4], size: [0.6, 0.26], color }));
    k.box([1.8, 1.1, 0.06], [0, 1.6, 1.74], '#2A2038', { r: 0 });
    k.dial(0.9, 0.06, [0, 2.7, 1.74], '#2A2038');
    for (const [x, h, c] of [[-0.35, 0.7, '#F08A3C'], [0.35, 0.65, '#F08A3C'], [0, 0.95, '#F5B82E']]) k.cyl([0, 0.24, h], [x, 1.62, 1.8], c, { layer: 'glow', sides: 10 });
    k.halo(1.7, [0, 2.2, 2], '#FFB25A', 0.5);
    k.box([2.3, 0.16, 0.5], [0, 1.44, 1.9], '#CFC4B2');
    k.box([1.5, 4.2, 1], [0, 4, 0.6], color, { r: 0 });
    k.at(0, 4, 1.105, 0, () => k.courses({ w: [-0.75, 0.75], h: [0, 3.9], size: [0.6, 0.26], color }));
  },
  /** (wall) Cubby holes full of toys. */
  toy_shelf({ k, dice, color, w = 3.4 }) {
    k.shadow(w, 1, 0.5);
    k.box([w, TALL, 0.1], [0, 0, 0.05], lighter(color, 0.35));
    const columns = Math.round(w / 1.1);
    for (let i = 0; i <= columns; i += 1) k.box([0.1, TALL, 0.95], [-w / 2 + (i * w) / columns, 0, 0.5], color);
    for (let row = 0; row <= 4; row += 1) k.box([w + 0.1, 0.1, 0.95], [0, row * 1.27, 0.5], color);
    for (let row = 0; row < 4; row += 1) for (let i = 0; i < columns; i += 1) k.at(-w / 2 + ((i + 0.5) * w) / columns, 0.1 + row * 1.27, 0.55, 0, () => {
      const c = dice.colors.pick(ACCENTS);
      const kind = (i + row * 2 + dice.pick([0, 1])) % 5;
      if (kind === 0) k.ball([0.38, 0.38, 0.36], [0, 0.38, 0], c);
      else if (kind === 1) {
        k.box([0.75, 0.3, 0.4], [0, 0.14, 0], c);
        k.box([0.4, 0.26, 0.36], [-0.05, 0.42, 0], lighter(c, 0.5));
        for (const x of [-0.24, 0.24]) k.dial(0.13, 0.08, [x, 0.14, 0.2], DARK);
      } else if (kind === 2) {
        for (const [y, r] of [[0.25, 0.28], [0.68, 0.24]]) k.ball([r, r, r], [0, y, 0], '#B5733C');
        for (const x of [-0.18, 0.18]) k.ball([0.1, 0.1, 0.06], [x, 0.88, 0], '#B5733C');
        for (const x of [-0.08, 0.08]) k.ball([0.035, 0.035, 0.03], [x, 0.73, 0.23], DARK);
      } else if (kind === 3) for (let b = 0; b < 4; b += 1) k.cyl([0.34 - b * 0.07, 0.34 - b * 0.07, 0.19], [0, b * 0.2, 0], ACCENTS[(b * 2 + row) % 8]);
      else {
        k.box([0.5, 0.5, 0.36], [0, 0.24, 0], METAL);
        k.box([0.36, 0.3, 0.3], [0, 0.76, 0], c);
        for (const x of [-0.09, 0.09]) k.ball([0.05, 0.05, 0.03], [x, 0.93, 0.16], GOLD);
        for (const x of [-0.14, 0.14]) k.box([0.14, 0.24, 0.2], [x, 0, 0], DARK);
      }
    });
  },
  /** (wall) A cell with bars, a bench and a small window. */
  jail_cell({ k, w = 4, h = 5 }) {
    const d = 2.6;
    k.shadow(w, d, d / 2);
    k.box([w - 0.4, 0.14, 1], [0, 0.95, 0.6], '#8A5330');
    for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) k.box([0.12, 0.95, 0.8], [x, 0, 0.6], STEEL);
    const bar = '#55607A';
    for (const y of [0, 2.4, h]) k.box([w, 0.16, 0.14], [0, y, d], bar);
    for (let x = -w / 2; x <= w / 2 + 0.01; x += 0.36) k.rod([x, 0, d], [x, h, d], 0.055, bar);
    for (const x of [-w / 2, w / 2]) {
      k.box([0.14, 0.16, d], [x, h, d / 2], bar);
      for (let z = 0.3; z < d; z += 0.4) k.rod([x, 0, z], [x, h, z], 0.055, bar);
    }
    k.box([0.4, 0.55, 0.3], [w * 0.16, 2.2, d + 0.03], '#F5B82E');
    k.dial(0.07, 0.05, [w * 0.16, 2.5, d + 0.2], DARK);
  },
  /** (wall) Photos and notes joined by red strings. */
  case_board({ k, w = 3.4, h = 2.3 }) {
    k.box([w + 0.24, h + 0.24, 0.1], [0, -0.12, 0.05], '#8A5330');
    k.box([w, h, 0.03], [0, 0, 0.1], '#D2A15F', { r: 0, layer: 'wall' });
    const pins = [[-1.2, 1.65], [-0.35, 1.75], [0.55, 1.5], [1.25, 1.75], [-1, 0.65], [0.05, 0.75], [1.05, 0.6]];
    pins.forEach(([x, y], i) => {
      k.box([0.5, 0.6, 0.02], [x, y - 0.45, 0.13], i % 2 ? '#F7F1E0' : '#F5D98A', { r: 0, layer: 'wall' });
      if (i % 2) { k.ball([0.13, 0.15, 0.01], [x, y - 0.12, 0.145], STEEL); k.box([0.34, 0.16, 0.01], [x, y - 0.4, 0.145], '#2F4684', { r: 0 }); } else for (const dy of [0.1, 0.2, 0.3]) k.box([0.34, 0.035, 0.01], [x, y - 0.42 + dy, 0.145], DARK, { r: 0 });
      k.ball([0.05, 0.05, 0.05], [x, y + 0.1, 0.17], RED);
    });
    for (const [a, b] of [[0, 1], [1, 5], [5, 2], [2, 3], [4, 5], [5, 6], [6, 3]]) k.rod([pins[a][0], pins[a][1] + 0.1, 0.18], [pins[b][0], pins[b][1] + 0.1, 0.18], 0.015, RED, { sides: 4 });
  },
  /** Long, with a chair on the far side of every place. */
  meeting_table({ k, p, color = p.wood, w = 5 }) {
    k.shadow(w, 2);
    for (const x of [-w / 3, w / 3]) k.box([0.5, TABLE - 0.12, 1.1], [x, 0, 0], DARK);
    k.box([w, 0.14, 2.1], [0, TABLE - 0.14, 0], color, { r: 0.06 });
    for (let i = 0; i < 3; i += 1) {
      const x = (i - 1) * (w / 3.1);
      k.box([0.6, 0.02, 0.45], [x, TABLE, -0.45], '#FFFFFF', { r: 0 });
      k.cyl([0.1, 0.09, 0.34], [x + 0.55, TABLE, -0.3], '#BFE6F5');
    }
    k.cyl([0.3, 0.36, 0.1], [0, TABLE, 0.35], DARK);
  },
  /** (wall) A bar chart that goes up, on a lit screen. */
  projector_screen({ k, w = 5, h = 2.9 }) {
    k.box([w + 0.3, 0.24, 0.26], [0, h, 0.15], STEEL);
    k.box([w, h, 0.05], [0, 0, 0.12], '#DCEBFA', { r: 0, layer: 'glow' });
    [0.25, 0.4, 0.36, 0.55, 0.72].forEach((high, i) => k.box([w * 0.1, h * high, 0.02], [(i - 2) * w * 0.15 - w * 0.08, h * 0.12, 0.15], ACCENTS[i], { r: 0, layer: 'glow' }));
    k.rod([-w * 0.42, h * 0.1, 0.16], [w * 0.34, h * 0.1, 0.16], 0.03, DARK, { layer: 'glow' });
    const up = { layer: 'glow' };
    k.rod([-w * 0.4, h * 0.45, 0.18], [w * 0.36, h * 0.9, 0.18], 0.045, '#E0483A', up);
    for (const end of [[w * 0.28, h * 0.92], [w * 0.335, h * 0.78]]) k.rod([w * 0.36, h * 0.9, 0.18], [...end, 0.18], 0.045, '#E0483A', up);
    k.box([w + 0.1, 0.1, 0.16], [0, -0.1, 0.14], STEEL);
  },
  treadmill({ k, color }) {
    k.shadow(1.6, 3);
    k.box([1.5, 0.3, 2.8], [0, 0, 0], DARK);
    k.box([1.2, 0.03, 2.5], [0, 0.3, 0], '#5A5878');
    for (const x of [-0.68, 0.68]) {
      k.rod([x, 0.2, -1.1], [x, 2.5, -1.35], 0.07, METAL);
      k.rod([x, 2, -1.3], [x, 2, -0.5], 0.06, DARK);
    }
    k.box([1.5, 0.75, 0.16], [0, 2.3, -1.35], color, { tilt: [-0.35, 0, 0] });
    k.box([0.9, 0.4, 0.03], [0, 2.48, -1.24], SCREEN, { layer: 'glow', r: 0, tilt: [-0.35, 0, 0] });
  },
  punching_bag({ k, color, y }) {
    k.rod([0, 2.6, 0], [0, ROOM.height - y, 0], 0.035, DARK);
    k.cyl([0.52, 0.5, 2.5], [0, 0, 0], color);
    for (const at of [0.35, 1.95]) k.cyl([0.54, 0.54, 0.16], [0, at, 0], '#F7F1E0');
    k.ball([0.5, 0.18, 0.5], [0, 2.5, 0], darker(color, 0.25));
  },
  jukebox({ k }) {
    k.shadow(1.8, 1.1, 0.5);
    k.box([1.8, 2.6, 1], [0, 0, 0.52], '#8A5330');
    k.dial(0.9, 1, [0, 2.6, 0.52], '#8A5330');
    k.dial(0.76, 0.05, [0, 2.6, 1.05], '#F5B82E', { layer: 'glow' });
    k.dial(0.6, 0.05, [0, 2.6, 1.08], '#E0483A');
    k.dial(0.34, 0.05, [0, 2.6, 1.11], '#F7F1E0');
    for (const [x, c] of [[-0.78, '#E5709A'], [0.78, '#4FB4E6']]) k.box([0.14, 2.3, 0.06], [x, 0.2, 1.04], c, { layer: 'glow' });
    for (let i = 0; i < 5; i += 1) k.box([1.1, 0.1, 0.05], [0, 0.4 + i * 0.24, 1.04], METAL);
    k.halo(1.5, [0, 2.4, 1.3], '#FFD98A', 0.3);
  },

  /* Trains, water and woods */
  /** A train standing along x: `cars` cars, with its doors facing +z. */
  train({ k, time, color = '#2F78D0', cars = 2 }) {
    const long = 15;
    const glass = time === 'day' ? '#8FD0EE' : LAMPLIGHT;
    for (let car = 0; car < cars; car += 1) k.at((car - (cars - 1) / 2) * (long + 0.5), 0, 0, 0, () => {
      k.box([long, 4.2, 3], [0, 0.9, 0], '#F3EEDF', { r: 0.3 });
      k.box([long - 0.1, 0.9, 3.06], [0, 1, 0], color, { r: 0.06 });
      k.box([long - 0.1, 0.16, 3.08], [0, 2.02, 0], '#F5B82E', { r: 0 });
      k.box([long - 0.8, 0.3, 2.4], [0, 5.05, 0], '#A9B3C2');
      for (let i = 0; i < 7; i += 1) {
        const x = (i - 3) * 2.05;
        if (i === 1 || i === 5) {
          k.box([1.7, 3.3, 0.06], [x, 1.05, 1.53], darker(color, 0.12));
          for (const side of [-0.4, 0.4]) k.box([0.55, 1.4, 0.04], [x + side, 2.4, 1.57], glass, { layer: 'glow' });
          k.box([0.04, 3.3, 0.05], [x, 1.05, 1.56], DARK, { r: 0 });
        } else {
          k.box([1.65, 1.5, 0.05], [x, 2.5, 1.51], DARK, { r: 0.1 });
          k.box([1.5, 1.35, 0.05], [x, 2.57, 1.53], glass, { layer: 'glow', r: 0.08 });
        }
      }
      for (const x of [-5.5, -4, 4, 5.5]) k.dial(0.5, 0.2, [x, 0.5, 1.2], DARK);
      k.box([long - 1, 0.5, 2], [0, 0.5, 0], '#4B4B66');
    });
  },
  parasol({ k, color }) {
    k.shadow(0.5, 0.5);
    k.within(new THREE.Matrix4().makeRotationZ(0.13), () => {
      k.rod([0, 0, 0], [0, 4.3, 0], 0.06, '#F7F1E0');
      for (let i = 0; i < 8; i += 1) k.push('solid', new THREE.CylinderGeometry(0.06, 2.1, 0.95, 3, 1, false, (i / 8) * TAU, TAU / 8), new THREE.Matrix4().setPosition(0, 4, 0), i % 2 ? '#FBF3E0' : color, 'none');
      k.ball([0.1, 0.12, 0.1], [0, 4.55, 0], color);
    });
  },
  /** Its user sits on the front edge. */
  deck_chair({ k, color }) {
    k.shadow(1.5, 2.2);
    for (const x of [-0.7, 0.7]) {
      k.rod([x, 0, 0.9], [x, 2.6, -1.1], 0.06, '#C98A4B');
      k.rod([x, 0, -0.9], [x, SEAT, 0.9], 0.06, '#C98A4B');
    }
    for (let i = 0; i < 5; i += 1) {
      const x = (i - 2) * 0.26;
      k.box([0.26, 0.07, 1.6], [x, SEAT - 0.16, 0.1], i % 2 ? '#FBF3E0' : color, { r: 0, tilt: [-0.1, 0, 0] });
      k.box([0.26, 1.7, 0.07], [x, 1, -0.85], i % 2 ? '#FBF3E0' : color, { r: 0, tilt: [-0.35, 0, 0] });
    }
  },
  lifeguard_tower({ k }) {
    k.shadow(3, 3);
    for (const x of [-1.1, 1.1]) for (const z of [-1, 1]) k.rod([x * 1.2, 0, z * 1.2], [x, 2.6, z], 0.12, '#F7F1E0');
    k.box([3, 0.18, 2.8], [0, 2.5, 0], '#DFAE70');
    k.box([2.3, 1.7, 1.9], [0, 2.68, -0.3], '#E0483A');
    k.box([1.5, 0.9, 0.05], [0, 3.2, 0.67], '#BFE6F5');
    k.gable([2.7, 0.9, 2.4], [0, 4.4, -0.2], '#F7F1E0');
    for (const x of [-1.4, 1.4]) k.rod([x, 2.6, 1.3], [x, 3.5, 1.3], 0.05, '#F7F1E0');
    for (const x of [-0.45, 0.45]) k.rod([x, 0, 2.3], [x, 2.6, 1.3], 0.06, '#DFAE70');
    for (const t of [0.2, 0.42, 0.64, 0.86]) k.rod([-0.45, 2.6 * t, 2.3 - t], [0.45, 2.6 * t, 2.3 - t], 0.05, '#DFAE70');
  },
  sandcastle({ k }) {
    const sand = '#E2B45F';
    k.shadow(1.6, 1.4);
    k.cyl([0.75, 0.9, 0.55], [0, 0, 0], sand);
    for (const [x, z, h] of [[-0.6, 0.3, 0.85], [0.6, 0.3, 0.85], [0, -0.3, 1.25]]) {
      k.cyl([0.24, 0.3, h], [x, 0, z], lighter(sand, 0.1));
      k.cyl([0, 0.3, 0.35], [x, h, z], sand);
    }
    k.rod([0, 1.5, -0.3], [0, 2, -0.3], 0.02, DARK);
    k.box([0.3, 0.2, 0.02], [0.16, 1.78, -0.3], RED);
    k.at(1.35, 0, 0.3, 0, () => k.cyl([0.28, 0.2, 0.42], [0, 0, 0], '#2F78D0'));
  },
  /** Open towards +z. */
  tent({ k, color }) {
    k.shadow(3.6, 3);
    const shape = new THREE.Shape([[-1.8, 0], [1.8, 0], [0, 2.7]].map(([x, y]) => new THREE.Vector2(x, y)));
    k.push('solid', new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false }).translate(0, 0, -1.5), null, color, 'none');
    const inside = new THREE.Shape([[-0.85, 0], [0.85, 0], [0, 2.1]].map(([x, y]) => new THREE.Vector2(x, y)));
    k.push('solid', new THREE.ExtrudeGeometry(inside, { depth: 0.03, bevelEnabled: false }), new THREE.Matrix4().setPosition(0, 0, 1.5), darker(color, 0.6), 'none');
    for (const side of [-1, 1]) k.rod([side * 0.85, 0, 1.56], [0, 2.1, 1.56], 0.05, lighter(color, 0.5));
    for (const x of [-2.5, 2.5]) k.rod([x, 0, 1.6], [x * 0.3, 2, 1.4], 0.02, '#F7F1E0', { sides: 4 });
  },
  campfire({ k, time }) {
    for (let i = 0; i < 9; i += 1) k.ball([0.24, 0.18, 0.22], [Math.cos((i / 9) * TAU) * 0.85, 0.1, Math.sin((i / 9) * TAU) * 0.85], i % 2 ? '#98A0AE' : '#838CA0');
    for (let i = 0; i < 4; i += 1) k.at(0, 0, 0, (i * Math.PI) / 4, () => k.rod([-0.6, 0.12, 0], [0.5, 0.45, 0], 0.1, '#7A4B30'));
    for (const [x, h, r, c] of [[-0.2, 1, 0.26, '#F0702E'], [0.22, 0.9, 0.25, '#F0702E'], [0, 1.35, 0.3, '#F5A52E'], [0.02, 0.75, 0.2, '#FFE9A0']]) k.cyl([0, r, h], [x, 0.3, c === '#FFE9A0' ? 0.16 : 0], c, { layer: 'glow', sides: 10 });
    k.halo(time === 'day' ? 1.3 : 2.6, [0, 0.9, 0.5], '#FFB25A', time === 'day' ? 0.35 : 0.6);
    k.pool(time === 'day' ? 1.6 : 4, [0, 0], '#FFB25A', time === 'day' ? 0.3 : 0.5);
  },
  /** A fallen trunk along x to sit on, its front edge at +z. */
  log({ k, w = 3 }) {
    k.shadow(w, 1);
    k.cyl([0.55, 0.58, w], [0, 0.55 - w / 2, 0], '#8A5A3A', { tilt: [0, 0, Math.PI / 2] });
    for (const side of [-1, 1]) for (const [r, c] of [[0.5, '#E2B377'], [0.33, '#C98A4B'], [0.17, '#E2B377']]) k.cyl([r, r, 0.03], [side * (w / 2 + 0.01 + (0.5 - r) * 0.05), 0.535, 0], c, { tilt: [0, 0, Math.PI / 2] });
    k.ball([0.4, 0.1, 0.35], [-w * 0.2, 1.08, 0], '#5FB043', { crown: false });
  },
  mushrooms({ k, color = '#E0483A' }) {
    for (const [x, z, s] of [[0, 0, 1], [0.5, 0.2, 0.65], [-0.42, 0.25, 0.5]]) {
      k.cyl([0.11 * s, 0.16 * s, 0.5 * s], [x, 0, z], '#F7F1E0');
      k.ball([0.4 * s, 0.27 * s, 0.4 * s], [x, 0.55 * s, z], color);
      for (const [dx, dy, dz] of [[0, 0.24, 0.12], [-0.2, 0.12, 0.28], [0.2, 0.1, 0.3]]) k.ball([0.07 * s, 0.06 * s, 0.05 * s], [x + dx * s, (0.55 + dy) * s, z + dz * s], '#FFFFFF', { sides: 7 });
    }
  },
  rowboat({ k, color = '#E0483A' }) {
    const hull = new THREE.SphereGeometry(1, 20, 10, 0, TAU, Math.PI / 2, Math.PI / 2).scale(2.1, 0.85, 0.85);
    k.push('solid', hull, new THREE.Matrix4().setPosition(0, 0.75, 0), color, 'none');
    k.push('solid', new THREE.CylinderGeometry(1, 1, 0.08, 24).scale(2.12, 1, 0.87), new THREE.Matrix4().setPosition(0, 0.76, 0), '#F7F1E0', 'none');
    k.push('solid', new THREE.CylinderGeometry(1, 1, 0.08, 24).scale(1.95, 1, 0.72), new THREE.Matrix4().setPosition(0, 0.79, 0), '#8A5330', 'none');
    for (const x of [-0.9, 0.5]) k.box([0.45, 0.1, 1.5], [x, 0.8, 0], '#DFAE70');
    k.rod([-0.9, 0.9, 0.2], [1.6, 1.1, 1.3], 0.05, '#DFAE70');
  },
  /** Words on a wooden board between two posts. */
  wood_sign({ k, words = 'PARK', size = 0.085, color = '#C98A4B' }) {
    const [w, h] = signSize(words, size);
    for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) k.box([0.18, 2.1, 0.18], [x, 0, 0], darker(color, 0.25));
    k.box([w, h, 0.16], [0, 1.15, 0.06], color);
    k.text(words, [0, 1.15 + size * 3, 0.15], size, '#FFF6DC');
  },
};

export const PROP_TYPES = Object.keys(PROPS);

/** Props that come in a color of their own, like wood. Accents go to all the others. */
export const OWN_COLOR = new Set([
  'trash_can', 'bookshelf', 'bench', 'chair', 'side_table', 'coffee_table', 'tv_stand', 'coffee_maker', 'fridge',
  'dining_table', 'nightstand', 'study_desk', 'wardrobe', 'garage_door', 'workbench', 'tool_chest', 'shop_lamp',
  'teacher_desk', 'student_desk', 'produce_bins', 'office_desk', 'fire_hydrant', 'tree', 'bush', 'picket_fence', 'theater_row',
  'hedge', 'rock', 'lamp_post', 'fountain', 'dumpster', 'fire_escape', 'crates', 'barrel', 'iron_fence', 'chain_fence', 'bicycle_rack', 'radiator', 'fireplace',
  'bathtub', 'toilet', 'dresser', 'barbecue', 'doghouse', 'lab_bench', 'trophy_case', 'wall_bars', 'bread_shelf', 'brick_oven', 'meeting_table',
  'train', 'mushrooms', 'rowboat', 'wood_sign',
]);
