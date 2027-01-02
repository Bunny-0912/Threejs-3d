/*
 * Everything drawn on top of the 3D picture: filters, transitions, title cards, subtitles,
 * speech bubbles and cartoon effects. All of it is a function of time, like the scene.
 *
 * Text is drawn by the browser with Baloo Da 2, which has Bangla and Latin letters, so
 * Bangla conjuncts come out right.
 */

import { OUTLINE_COLOR as INK } from '../engine/characterSystem/toon.js';

export const FONT = '"Baloo Da 2"';
const GOLD = '#FFC93C';
const TAU = Math.PI * 2;

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const lerp = (from, to, t) => from + (to - from) * t;
const easeInOut = (t) => t * t * (3 - 2 * t);
/** Shoots past its goal and settles, like rubber. */
const springy = (t) => (t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(t * 11));
const fade = (age, length, out = 0.2) => clamp(Math.min(1, (length - age) / out));

/** Loads the font for every script that the texts use. Call it before the first frame. */
export async function loadFonts(texts) {
  const sample = `Aa আক্ষ ${texts.join(' ')}`;
  await Promise.all([700, 800].map((weight) => document.fonts.load(`${weight} 48px ${FONT}`, sample)));
  if (!document.fonts.check(`700 48px ${FONT}`, 'আ')) throw new Error('The Bangla font did not load.');
}

/* ------------------------------- Transitions ------------------------------ */

const HALVES = { cut: 0, fade_black: 0.34, whip_pan: 0.17, iris_wipe: 0.42, eye_dive: 0.5 };

/** The transition under way: { type, amount, out }, with `amount` 1 at the cut itself. */
export function transitionAt({ beat, next, time }) {
  const half = (type) => Math.min(HALVES[type], (beat.to - beat.from) / 3);
  const since = time - beat.from;
  const left = beat.to - time;
  if (next && left < half(next.transition)) return { type: next.transition, amount: 1 - left / half(next.transition), out: true };
  if (since < half(beat.transition)) return { type: beat.transition, amount: 1 - since / half(beat.transition), out: false };
  return { type: 'cut', amount: 0, out: false };
}

/** Copies the 3D picture, through the beat's filters and a whip pan's blur. */
export function drawPicture(ctx, source, { filters, transition }) {
  const { width: w, height: h } = ctx.canvas;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = filters.includes('flashback_sepia') ? 'sepia(0.85) contrast(0.95) brightness(1.04)'
    : filters.includes('bw_memory') ? 'grayscale(1) contrast(1.12)' : 'none';
  if (transition.type === 'whip_pan' && transition.amount > 0) {
    // The picture flies out to one side, and the next comes in from the other.
    const speed = transition.amount ** 1.6;
    const shift = (transition.out ? -1 : 1) * speed * w * 0.55;
    const copies = 14;
    for (let i = 0; i < copies; i += 1) {
      ctx.globalAlpha = 1 / (i + 1);
      const x = shift + (i / (copies - 1) - 0.5) * speed * w * 0.5;
      // Neighbors fill what the shift uncovers.
      for (const side of [-1, 0, 1]) ctx.drawImage(source, x + side * w, 0, w + 1, h);
    }
  } else ctx.drawImage(source, 0, 0, w, h);
  ctx.globalAlpha = 1;
  ctx.filter = 'none';

  if (filters.includes('flashback_sepia') || filters.includes('bw_memory')) {
    const glow = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.55);
    glow.addColorStop(0, 'rgba(20, 10, 5, 0)');
    glow.addColorStop(1, 'rgba(20, 10, 5, 0.78)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }
}

/** Darkness of a fade or an iris, over everything else. */
export function drawTransition(ctx, { type, amount }) {
  const { width: w, height: h } = ctx.canvas;
  if (amount <= 0) return;
  if (type === 'fade_black') {
    ctx.fillStyle = `rgba(0, 0, 0, ${easeInOut(clamp(amount))})`;
    ctx.fillRect(0, 0, w, h);
  } else if (type === 'iris_wipe') {
    const radius = Math.hypot(w, h) * 0.52 * (1 - easeInOut(clamp(amount * 1.08)));
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.moveTo(w / 2 + Math.max(0, radius), h * 0.46);
    ctx.arc(w / 2, h * 0.46, Math.max(0, radius), 0, TAU, true);
    ctx.fillStyle = '#000000';
    ctx.fill('evenodd');
  } else if (type === 'eye_dive') {
    // The pupil fills the picture, and the memory opens out of it.
    const dark = clamp((amount - 0.55) / 0.4);
    const glow = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) * 0.5);
    glow.addColorStop(0, `rgba(27, 29, 54, ${dark})`);
    glow.addColorStop(1, `rgba(27, 29, 54, ${clamp(amount * 1.2)})`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }
}

export function drawLetterbox(ctx, age) {
  const { width: w, height: h } = ctx.canvas;
  const bar = h * (h > w ? 0.07 : 0.11) * easeInOut(clamp(age / 0.35));
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, w, bar);
  ctx.fillRect(0, h - bar, w, bar);
}

/* ----------------------------------- Text --------------------------------- */

function wrapText(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const longer = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(longer).width > width) {
        lines.push(line);
        line = word;
      } else line = longer;
    }
    lines.push(line);
  }
  return lines;
}

/** Centered lines around `y`, with an outline that keeps them readable on anything. */
function drawLines(ctx, lines, x, y, size, { color = '#FFFFFF', outline = INK, edge = 0.2, leading = 1.2 } = {}) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  lines.forEach((line, i) => {
    const at = y + (i - (lines.length - 1) / 2) * size * leading;
    if (edge) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = size * edge;
      ctx.strokeText(line, x, at);
    }
    ctx.fillStyle = color;
    ctx.fillText(line, x, at);
  });
}

/** What is being said, two lines at a time, near the bottom. */
export function drawSubtitle(ctx, text, progress) {
  const { width: w, height: h } = ctx.canvas;
  const size = Math.round(Math.min(h * 0.052, w * 0.056));
  ctx.font = `700 ${size}px ${FONT}`;
  const lines = wrapText(ctx, text, w * 0.84);
  const pages = [];
  for (let i = 0; i < lines.length; i += 2) pages.push(lines.slice(i, i + 2));
  // Long lines turn the page in step with the words.
  const total = lines.join('').length || 1;
  let read = 0;
  const page = pages.find((item) => (read += item.join('').length) / total > clamp(progress, 0, 0.999)) ?? pages.at(-1);
  drawLines(ctx, page, w / 2, h * (h > w ? 0.8 : 0.895), size);
}

/** A title that bounces in: over a colored card, or over the scene with `style: 'over'`. */
export function drawTitle(ctx, { text, sub, style = 'card', color = '#4D2FA0', accent = GOLD }, age, length) {
  const { width: w, height: h } = ctx.canvas;
  const visible = fade(age, length, 0.25);
  ctx.save();
  ctx.globalAlpha = visible;
  if (style === 'card') {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    // Rays that slowly turn behind the words.
    ctx.translate(w / 2, h / 2);
    ctx.rotate(age * 0.12);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
    const reach = Math.hypot(w, h);
    for (let i = 0; i < 12; i += 1) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, reach, (i / 12) * TAU, ((i + 0.5) / 12) * TAU);
      ctx.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  let size = Math.min(h * 0.17, w * 0.15);
  let lines;
  do {
    ctx.font = `800 ${size}px ${FONT}`;
    lines = wrapText(ctx, text, w * 0.84);
    size *= 0.93;
  } while (size > 20 && (lines.length > 3 || lines.some((line) => ctx.measureText(line).width > w * 0.86)));
  size /= 0.93;
  const grow = springy(clamp(age / 0.75));
  ctx.translate(w / 2, h * (sub ? 0.45 : 0.5));
  ctx.rotate(-0.035 + 0.012 * Math.sin(age * 2.2));
  ctx.scale(grow, grow);
  drawLines(ctx, lines, 0, 0, size, { color: accent, edge: 0.22 });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (sub) {
    const small = Math.min(h * 0.065, w * 0.06);
    ctx.font = `700 ${small}px ${FONT}`;
    ctx.globalAlpha = visible * clamp((age - 0.4) / 0.3);
    drawLines(ctx, wrapText(ctx, sub, w * 0.84), w / 2, h * 0.45 + (lines.length * size * 0.6) + small * 1.3, small);
  }
  ctx.restore();
}

/** A speech bubble whose tail points at a head. `head` is { x, y, unit } on the picture. */
export function drawBubble(ctx, text, head, age, length) {
  const { width: w, height: h } = ctx.canvas;
  const size = Math.min(h * 0.05, w * 0.05);
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  const lines = wrapText(ctx, text, w * (h > w ? 0.6 : 0.32));
  const wide = Math.max(...lines.map((line) => ctx.measureText(line).width)) + size * 1.5;
  const tall = lines.length * size * 1.2 + size * 0.9;
  // Above the head, towards the emptier side, and always inside the picture.
  const side = head.x < w / 2 ? 1 : -1;
  const x = clamp(head.x + side * (head.unit * 0.55 + wide * 0.4), wide / 2 + w * 0.02, w * 0.98 - wide / 2);
  const y = clamp(head.y - head.unit * 0.95 - tall / 2, tall / 2 + h * 0.03, h * 0.7);
  const grow = springy(clamp(age / 0.45));
  ctx.globalAlpha = fade(age, length, 0.12);
  ctx.translate(x, y);
  ctx.scale(grow, grow);
  ctx.translate(-x, -y);

  const tail = { x: lerp(x, head.x, 0.35), tipX: lerp(x, head.x, 0.78), tipY: Math.min(head.y - head.unit * 0.1, y + tall / 2 + size * 1.7) };
  const shape = new Path2D();
  shape.roundRect(x - wide / 2, y - tall / 2, wide, tall, size * 0.75);
  const point = new Path2D();
  const base = clamp(tail.x, x - wide / 2 + size, x + wide / 2 - size);
  point.moveTo(base - size * 0.45, y + tall / 2 - size * 0.2);
  point.lineTo(tail.tipX, Math.max(tail.tipY, y + tall / 2 + size * 0.5));
  point.lineTo(base + size * 0.45, y + tall / 2 - size * 0.2);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = size * 0.24;
  ctx.stroke(shape);
  ctx.stroke(point);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill(shape);
  ctx.fill(point);
  drawLines(ctx, lines, x, y + size * 0.05, size, { color: INK, edge: 0 });
  ctx.restore();
}

/* ------------------------------ Cartoon effects ---------------------------- */

function inked(ctx, color, width) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
}

function star(ctx, points, outer, inner, turn) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 ? inner : outer * (i % 4 ? 0.82 : 1);
    const angle = turn + (i / (points * 2)) * TAU;
    ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }
  ctx.closePath();
}

/** Each draws around 0, 0 in world units, `p` from 0 to 1 through its life. */
const DRAWINGS = {
  impact_burst(ctx, p) {
    const size = 0.95 * springy(clamp(p * 4)) * (1 - 0.3 * p);
    star(ctx, 9, size, size * 0.52, 0.2);
    inked(ctx, '#FF5A36', 0.1);
    star(ctx, 9, size * 0.68, size * 0.36, 0.5);
    ctx.fillStyle = GOLD;
    ctx.fill();
    star(ctx, 7, size * 0.34, size * 0.2, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
  },
  running_dust(ctx, p, side) {
    for (let i = 0; i < 5; i += 1) {
      const t = (p * 2.2 + i / 5) % 1;
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.beginPath();
      ctx.arc(-side * (0.25 + t * 1.5), -0.12 - t * 0.45 - 0.08 * (i % 2), 0.12 + 0.22 * t, 0, TAU);
      inked(ctx, '#F1E6D6', 0.045);
    }
  },
  sweat_drop(ctx, p) {
    for (const [x, delay, size] of [[0, 0, 1], [0.34, 0.3, 0.72]]) {
      const t = (p * 1.6 + 1 - delay) % 1;
      ctx.save();
      ctx.globalAlpha = clamp((1 - t) * 4);
      ctx.translate(x, -0.1 + t * 0.6);
      ctx.scale(size, size);
      ctx.beginPath();
      ctx.moveTo(0, -0.3);
      ctx.bezierCurveTo(0.06, -0.14, 0.17, -0.05, 0.17, 0.06);
      ctx.arc(0, 0.06, 0.17, 0, Math.PI);
      ctx.bezierCurveTo(-0.17, -0.05, -0.06, -0.14, 0, -0.3);
      inked(ctx, '#8FD3F7', 0.06);
      ctx.restore();
    }
  },
  anger_vein(ctx, p) {
    const size = 0.36 * springy(clamp(p * 5)) * (1 + 0.14 * Math.sin(p * 38));
    for (const [color, width] of [[INK, 0.2], ['#E8453C', 0.11]]) {
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(sx * size * 0.28, sy * size);
        ctx.quadraticCurveTo(sx * size * 0.28, sy * size * 0.28, sx * size, sy * size * 0.28);
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  },
  question_mark(ctx, p) {
    const grow = springy(clamp(p * 4));
    ctx.translate(0, -0.25 - 0.12 * Math.sin(p * 9));
    ctx.rotate(0.16 * Math.sin(p * 7));
    ctx.scale(grow, grow);
    for (const [color, width, dot] of [[INK, 0.3, 0.19], [GOLD, 0.16, 0.12]]) {
      ctx.beginPath();
      ctx.arc(0, -0.34, 0.23, Math.PI, TAU * 1.13);
      ctx.quadraticCurveTo(0, -0.1, 0, 0.06);
      ctx.lineCap = 'round';
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0.34, dot, 0, TAU);
      ctx.fillStyle = color;
      ctx.fill();
    }
  },
  heart_pop(ctx, p) {
    for (const [x, delay, size] of [[-0.3, 0, 0.8], [0.1, 0.12, 1.15], [0.45, 0.24, 0.7]]) {
      const t = clamp((p - delay) / (1 - delay));
      if (t <= 0) continue;
      ctx.save();
      ctx.globalAlpha = clamp((1 - t) * 3);
      ctx.translate(x + 0.08 * Math.sin(t * 9), -t * 1.1);
      const grow = size * springy(clamp(t * 3));
      ctx.scale(grow, grow);
      ctx.beginPath();
      ctx.moveTo(0, 0.24);
      ctx.bezierCurveTo(-0.44, -0.04, -0.26, -0.36, 0, -0.14);
      ctx.bezierCurveTo(0.26, -0.36, 0.44, -0.04, 0, 0.24);
      ctx.closePath();
      inked(ctx, '#FF4D7E', 0.07);
      ctx.restore();
    }
  },
};

/** Draws an effect at { x, y, unit } on the picture. `p` runs from 0 to 1. */
export function drawEffect(ctx, type, { x, y, unit }, p, side = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(unit, unit);
  ctx.globalAlpha = fade(p, 1, 0.18);
  DRAWINGS[type](ctx, p, side);
  ctx.restore();
}

/* -------------------------------- Countdowns ------------------------------- */

/** What the number above a head says at a time: { number, unit, color, warning, age, warned }, or null. */
export function countdownAt(cue, time) {
  if (!cue || cue.t > time || cue.text == null || cue.text === 'none') return null;
  const since = time - cue.since;
  const shown = { color: cue.color ?? 'gold', warning: cue.warning ?? false, age: cue.still ? 9 : since, warned: cue.still ? 9 : time - cue.t };
  if (cue.text.includes(':')) {
    const [minutes, seconds] = cue.text.split(':').map(Number);
    const left = Math.max(0, minutes * 60 + seconds - Math.floor(since));
    return { ...shown, number: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, unit: '' };
  }
  const [number, ...unit] = cue.text.split(/\s+/);
  const value = cue.to == null ? Number(number) : Math.round(lerp(Number(number), cue.to, clamp(since / (cue.over ?? 1.5))));
  return { ...shown, number: String(value), unit: unit.join(' ') };
}

const COUNTDOWN_COLORS = { gold: ['#FFE08A', '#FFB52E'], red: ['#FF6A5E', '#FF2A1F'] };

/** A glowing number on a dark plate, standing on the point { x, y, unit } above a head. */
export function drawCountdown(ctx, { number, unit, color, warning, age, warned }, { x, y, unit: scale }, top, time) {
  const [light, glow] = COUNTDOWN_COLORS[color];
  ctx.save();
  ctx.font = `800 100px ${FONT}`;
  const digits = (ctx.measureText(number).width / 100) * 0.52;
  ctx.font = `700 100px ${FONT}`;
  const words = (ctx.measureText(unit).width / 100) * 0.24;
  const wide = Math.max(digits, words) + 0.3;
  const tall = unit ? 0.72 : 0.56;
  ctx.translate(x, Math.max(y - (tall / 2) * scale, top + (tall / 2 + 0.12) * scale));
  const grow = springy(clamp(age / 0.5)) * (1 + 0.02 * Math.sin(time * 5));
  ctx.scale(scale * grow, scale * grow);
  ctx.beginPath();
  ctx.roundRect(-wide / 2, -tall / 2, wide, tall, 0.14);
  ctx.shadowColor = glow;
  ctx.shadowBlur = scale * (0.22 + 0.06 * Math.sin(time * 5));
  ctx.fillStyle = 'rgba(24, 8, 56, 0.9)';
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = glow;
  ctx.lineWidth = 0.04;
  ctx.stroke();
  // Letters are drawn large and scaled down, as browsers round small font sizes.
  ctx.scale(0.01, 0.01);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = light;
  ctx.font = `800 52px ${FONT}`;
  ctx.fillText(number, 0, unit ? 8 : 18);
  if (unit) {
    ctx.font = `700 24px ${FONT}`;
    ctx.fillText(unit, 0, 29);
  }
  if (warning) {
    const bright = warning === 'bright';
    const pulse = 0.5 + 0.5 * Math.sin(time * (bright ? 16 : 8));
    const size = (bright ? 1.45 + 0.15 * pulse : 1 + 0.08 * pulse) * springy(clamp(warned / 0.5));
    ctx.translate((wide / 2) * 100 + 6 + 27 * size, 2); // Beside the plate, so that the number stays readable.
    ctx.scale(size, size);
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(25, 19);
    ctx.lineTo(-25, 19);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#FF2A1F';
    ctx.shadowBlur = scale * (bright ? 0.45 + 0.35 * pulse : 0.2 + 0.1 * pulse);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 11;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = bright ? '#FF3B2E' : '#E0241B';
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(-3, -11, 6, 17, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 12, 3.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** A bolt out of the sky, and the whole picture lights up twice. */
export function drawLightning(ctx, p, side = 1) {
  const { width: w, height: h } = ctx.canvas;
  const flash = Math.max(1 - p * 5, p > 0.24 ? 0.75 * (1 - (p - 0.24) * 4) : 0, 0);
  ctx.save();
  if (p < 0.6) {
    const points = [[0, -0.02], [-0.035, 0.12], [0.012, 0.14], [-0.04, 0.3], [0.006, 0.31], [-0.05, 0.52]];
    ctx.globalAlpha = clamp((0.6 - p) * 5);
    ctx.lineJoin = 'miter';
    ctx.shadowColor = '#B9A8FF';
    ctx.shadowBlur = h * 0.05;
    for (const [color, width] of [['#8E7BFF', 0.022], ['#FFFFFF', 0.011]]) {
      ctx.beginPath();
      for (const [dx, dy] of points) ctx.lineTo(w * (0.5 + side * 0.27 + dx), h * dy);
      ctx.strokeStyle = color;
      ctx.lineWidth = h * width;
      ctx.stroke();
    }
  }
  ctx.shadowBlur = 0;
  ctx.globalAlpha = clamp(flash) * 0.85;
  ctx.fillStyle = '#F3F0FF';
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
