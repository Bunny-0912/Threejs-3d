import * as THREE from 'three';
import { OUTLINE_COLOR as INK } from './toon.js';

/*
 * Cartoon faces drawn on a canvas and wrapped around the front of a round head.
 *
 * An expression is a set of numbers rather than a picture, so any face can morph
 * smoothly into any other. Lengths are canvas pixels measured from the center of the
 * face, with y pointing down. "Left" is the viewer's left.
 */

const SIZE = 1024;
/** How much of the head the canvas covers, in radians from the front. Beyond it is plain skin. */
const COVERAGE = THREE.MathUtils.degToRad(75);

const IRIS_GLOW = '#4A2A96';
const MOUTH = '#3D0C48';
const TONGUE = '#F0717F';
const TEETH = '#FFFFFF';
const BLUSH = '#FF9FB0';
const WATER = '#8FD3F7';
const GOLD = '#FFC93C';
const CASH = '#2E9E5B';
const VEIN = '#E8453C';
const BURST = '#FF9F1C';
const FROST = '168, 218, 255';
const ENVY = '176, 226, 150';
const WRINKLE = '#A99FC4';

/*
 * eyeW, eyeH      eye radii             iris     pupil size, 1 fills the whole eye
 * lid             0 open to 1 closed    lidTilt  positive slants the lids down to the nose
 * sparkle         extra star-shaped shine
 * browL, browR    brow heights          browTilt positive pulls the inner ends down
 * browArch        brow curvature
 * mouthW, mouthY  half width, height    lipTop, lipBottom  how far each lip bows down
 * cornerL, cornerR  offsets of the mouth's corners
 * teeth, tongue   0 to 1                grit     0 to 1, clenched teeth
 *                 (teeth above 3 fill the whole mouth: a toothy grin)
 *
 * lookX, lookY    where the pupils point, -1 to 1: positive is the viewer's right and up
 * lidSkew         closes the right eye more and the left eye less
 * squint          0 to 1, raises the lower lids
 * lidArc          curves the lids once they close: negative ∩ (joy), positive ∪ (calm)
 * eyeSkew         makes the right eye larger and the left eye smaller
 * wobble          0 to 1, trembling lips
 * The rest are extras that fade in from 0 to 1. cash, spiral and stars replace the pupils.
 */
const HAPPY = {
  eyeW: 62, eyeH: 104, iris: 1, lid: 0, lidTilt: 0, sparkle: 0,
  browL: -168, browR: -168, browTilt: -8, browArch: 36,
  mouthW: 112, mouthY: 168, lipTop: 20, lipBottom: 138, cornerL: 0, cornerR: 0,
  teeth: 1, tongue: 1, grit: 0,
  lookX: 0, lookY: 0, lidSkew: 0, squint: 0, lidArc: 0, eyeSkew: 0, wobble: 0,
  cash: 0, spiral: 0, stars: 0, tears: 0, blush: 0, sweat: 0, vein: 0, burst: 0, frost: 0, envy: 0,
};
const FACES = {
  happy: HAPPY,
  smug: {
    ...HAPPY, eyeH: 96, lid: 0.46, browL: -108, browR: -186, browTilt: 4, browArch: 24,
    mouthW: 92, mouthY: 188, lipTop: 34, lipBottom: 36, cornerL: 14, cornerR: -30,
    teeth: 0, tongue: 0,
  },
  excited: {
    ...HAPPY, eyeW: 78, eyeH: 122, sparkle: 1, browL: -208, browR: -208, browArch: 46,
    mouthW: 128, mouthY: 168, lipTop: 8, lipBottom: 212,
  },
  shocked: {
    ...HAPPY, eyeW: 80, eyeH: 112, iris: 0.26, browL: -212, browR: -212, browTilt: -12, browArch: 56,
    mouthW: 46, mouthY: 232, lipTop: -84, lipBottom: 88, teeth: 0, tongue: 0.6,
  },
  determined: {
    ...HAPPY, eyeH: 98, lid: 0.2, lidTilt: 20, browL: -122, browR: -122, browTilt: 27, browArch: 10,
    mouthW: 72, mouthY: 204, lipTop: -16, lipBottom: -14, teeth: 0, tongue: 0,
  },
  angry: {
    ...HAPPY, eyeH: 96, iris: 0.62, lid: 0.3, lidTilt: 34, browL: -104, browR: -104, browTilt: 40, browArch: 6,
    mouthW: 112, mouthY: 206, lipTop: -50, lipBottom: 44, teeth: 0, tongue: 0, grit: 1,
  },
  panicked: {
    ...HAPPY, eyeW: 82, eyeH: 116, iris: 0.34, browL: -206, browR: -196, browTilt: -30, browArch: 20,
    mouthW: 104, mouthY: 200, lipTop: -34, lipBottom: 44, teeth: 0.8, tongue: 0.5, wobble: 1, sweat: 1,
  },
  sneaky: {
    ...HAPPY, eyeH: 96, iris: 0.6, lid: 0.46, lidTilt: 10, squint: 0.14, lookX: 0.9,
    browL: -112, browR: -140, browTilt: 18, browArch: 16,
    mouthW: 84, mouthY: 190, lipTop: 30, lipBottom: 32, cornerL: -22, cornerR: 6, teeth: 0, tongue: 0,
  },
  proud: {
    ...HAPPY, eyeW: 66, eyeH: 40, lid: 1, lidArc: 18, browL: -176, browR: -176, browTilt: 6, browArch: 40,
    mouthW: 108, mouthY: 176, lipTop: 44, lipBottom: 47, teeth: 0, tongue: 0, blush: 0.4,
  },
  jealous: {
    ...HAPPY, eyeH: 98, iris: 0.6, lid: 0.4, lidTilt: 16, lidSkew: 0.06, lookX: -0.85,
    browL: -112, browR: -128, browTilt: 26, browArch: 8,
    mouthW: 70, mouthY: 208, lipTop: -24, lipBottom: -20, cornerR: 12, teeth: 0, tongue: 0, envy: 1,
  },
  embarrassed: {
    ...HAPPY, iris: 0.72, lid: 0.14, lidTilt: -10, lookX: 0.6, lookY: -0.5,
    browL: -176, browR: -176, browTilt: -26, browArch: 14,
    mouthW: 72, mouthY: 200, lipTop: 8, lipBottom: 11, teeth: 0, tongue: 0, wobble: 0.8, blush: 1, sweat: 0.7,
  },
  bored: {
    ...HAPPY, eyeH: 96, iris: 0.8, lid: 0.55, lookX: -0.4, browL: -124, browR: -124, browTilt: 0, browArch: 4,
    mouthW: 66, mouthY: 204, lipTop: -3, lipBottom: 0, cornerR: 8, teeth: 0, tongue: 0,
  },
  greedy: {
    ...HAPPY, eyeW: 78, eyeH: 108, cash: 1, browL: -182, browR: -182, browTilt: 14, browArch: 30,
    mouthW: 126, mouthY: 164, lipTop: 16, lipBottom: 134,
  },
  hypnotized: {
    ...HAPPY, eyeW: 84, eyeH: 106, spiral: 1, browL: -196, browR: -196, browTilt: -6, browArch: 30,
    mouthW: 50, mouthY: 206, lipTop: -6, lipBottom: 54, teeth: 0, tongue: 0.8,
  },
  frozen: {
    ...HAPPY, eyeW: 74, eyeH: 108, iris: 0.4, browL: -188, browR: -188, browTilt: -22, browArch: 16,
    mouthW: 92, mouthY: 202, lipTop: -34, lipBottom: 36, teeth: 0, tongue: 0, grit: 1, wobble: 0.35, frost: 1,
  },
  mindblown: {
    ...HAPPY, eyeW: 80, eyeH: 112, iris: 0.2, eyeSkew: 0.1, browL: -192, browR: -192, browTilt: -10, browArch: 50,
    mouthW: 74, mouthY: 194, lipTop: -34, lipBottom: 176, teeth: 0.5, tongue: 0.7, burst: 1,
  },
  suspicious: {
    ...HAPPY, eyeH: 98, iris: 0.6, lid: 0.4, lidSkew: -0.14, lidTilt: 8, squint: 0.16, lookX: 0.5,
    browL: -100, browR: -182, browTilt: 14, browArch: 16,
    mouthW: 60, mouthY: 204, lipTop: -10, lipBottom: -7, cornerR: -14, teeth: 0, tongue: 0,
  },
  pleading: {
    ...HAPPY, eyeW: 84, eyeH: 114, sparkle: 0.7, tears: 1, browL: -182, browR: -182, browTilt: -34, browArch: 14,
    mouthW: 40, mouthY: 212, lipTop: -16, lipBottom: -12, teeth: 0, tongue: 0, blush: 0.5,
  },
  yawning: {
    ...HAPPY, eyeW: 64, eyeH: 40, lid: 1, lidArc: 14, browL: -148, browR: -148, browTilt: -20, browArch: 30,
    mouthW: 80, mouthY: 172, lipTop: -40, lipBottom: 196, teeth: 0.35, tongue: 0.9,
  },
  annoyed: {
    ...HAPPY, eyeH: 96, iris: 0.66, lid: 0.42, lidTilt: 12, squint: 0.1, browL: -104, browR: -118, browTilt: 24, browArch: 4,
    mouthW: 72, mouthY: 206, lipTop: -16, lipBottom: -12, cornerL: 10, teeth: 0, tongue: 0, vein: 1,
  },
  relieved: {
    ...HAPPY, eyeW: 64, eyeH: 40, lid: 1, lidArc: 22, browL: -140, browR: -140, browTilt: -18, browArch: 20,
    mouthW: 76, mouthY: 184, lipTop: 14, lipBottom: 66, teeth: 0, tongue: 0.7, sweat: 0.8, blush: 0.35,
  },
  mischievous: {
    ...HAPPY, eyeH: 98, iris: 0.74, lid: 0.32, lidTilt: 26, squint: 0.14, browL: -116, browR: -134, browTilt: 32, browArch: 14,
    mouthW: 118, mouthY: 168, lipTop: 34, lipBottom: 92, cornerL: -6, cornerR: -22, teeth: 3.4, tongue: 0,
  },
  starstruck: {
    ...HAPPY, eyeW: 84, eyeH: 112, stars: 1, browL: -200, browR: -200, browArch: 46,
    mouthW: 108, mouthY: 168, lipTop: 10, lipBottom: 156, blush: 0.8,
  },
  guilty: {
    ...HAPPY, eyeH: 100, iris: 0.62, lid: 0.2, lidTilt: -16, lookX: -0.7, lookY: -0.6,
    browL: -154, browR: -154, browTilt: -32, browArch: 8,
    mouthW: 62, mouthY: 210, lipTop: -18, lipBottom: -14, teeth: 0, tongue: 0, wobble: 0.3, sweat: 0.6,
  },
  victorious: {
    ...HAPPY, eyeW: 72, eyeH: 40, lid: 1, lidArc: -38, browL: -164, browR: -164, browTilt: 12, browArch: 40,
    mouthW: 134, mouthY: 154, lipTop: 12, lipBottom: 184, blush: 0.5,
  },
};

export const EXPRESSIONS = Object.keys(FACES);
export const DEFAULT_EXPRESSION = 'happy';

function faceOf(name) {
  if (!Object.hasOwn(FACES, name)) {
    throw new Error(`Unknown expression "${name}". Use one of: ${EXPRESSIONS.join(', ')}.`);
  }
  return FACES[name];
}

/**
 * Looks up a story's expression keyframes, [{ at, expression }] sorted by time.
 * Returns what setExpression() needs: the face, the one before it and the blend between.
 */
export function expressionAt(keyframes, time, fade = 0.16) {
  let index = 0;
  while (index + 1 < keyframes.length && keyframes[index + 1].at <= time) index += 1;
  const current = keyframes[index];
  const previous = keyframes[Math.max(0, index - 1)];
  return {
    expression: current.expression,
    from: previous.expression,
    mix: THREE.MathUtils.smoothstep(time - current.at, 0, fade),
  };
}

/** Maps the canvas onto the front (+z) of a sphere. Every vertex behind it lands on skin. */
export function projectFaceUVs(geometry) {
  const { position, uv } = geometry.attributes;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i).normalize();
    const distance = Math.acos(THREE.MathUtils.clamp(point.z, -1, 1)) / COVERAGE / 2;
    const length = Math.hypot(point.x, point.y) || 1;
    uv.setXY(i, 0.5 + (point.x / length) * distance, 0.5 + (point.y / length) * distance);
  }
  uv.needsUpdate = true;
}

/**
 * `features` belong to a character rather than an expression: `wrinkles` (true or false),
 * and the colors of a `mustache` and of brows that aren't black, `browColor`. `skinColor`
 * fills everything behind them, and the rest of the head.
 */
export function createFaceTexture({ skinColor = '#FFFFFF', ...features } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let drawn = '';
  let skin = skinColor;
  let lastFace = null;

  function draw(face) {
    lastFace = face;
    drawFace(context, face, { ...features, skin });
    texture.needsUpdate = true;
  }

  return {
    texture,

    setSkinColor(color) {
      if (color === skin) return;
      skin = color;
      if (lastFace) draw(lastFace);
    },

    /**
     * Draws `expression`, or the blend `mix` (0 to 1) of the way there from another face.
     * `lookX` and `lookY` (-1 to 1) move the pupils, on top of where the face looks by
     * itself. `talk` is a mouth shape, { open, round } from 0 to 1, or null when silent.
     * `flatLids` keeps the upper lids low and straight. `time` turns the spirals of hypnotized eyes.
     */
    setExpression(expression, {
      from = expression, mix = 1, blink = 0, lookX = 0, lookY = 0, talk = null, time = 0, flatLids = false,
    } = {}) {
      const start = faceOf(from);
      const end = faceOf(expression);
      const face = {};
      for (const key of Object.keys(end)) {
        face[key] = THREE.MathUtils.lerp(start[key], end[key], mix);
      }
      if (flatLids && face.lid < 0.7) {
        // Tough characters look out from under heavy, straight lids, whatever they feel.
        face.lid = Math.max(face.lid, face.iris < 0.4 ? 0.16 : 0.34);
        face.lidTilt = Math.max(face.lidTilt, 4);
      }
      // Closed eyes have nothing to blink.
      face.blink = blink * (1 - THREE.MathUtils.smoothstep(face.lid, 0.7, 0.9));
      face.lookX = THREE.MathUtils.clamp(face.lookX + lookX, -1, 1);
      face.lookY = THREE.MathUtils.clamp(face.lookY + lookY, -1, 1);
      face.spin = face.spiral > 0.01 ? ((time / 2.5) % 1) * Math.PI * 2 : 0;
      if (talk) shapeSpeech(face, talk);

      // Draws the rounded values it compares, so a face never depends on the one before it.
      for (const key of Object.keys(face)) face[key] = Math.round(face[key] * 200) / 200;
      const signature = Object.values(face).join();
      if (signature === drawn) return;
      drawn = signature;
      draw(face);
    },
  };
}

/** Replaces a face's mouth with a speaking one that keeps its mood: corners, place and smile. */
function shapeSpeech(face, { open, round }) {
  const { lerp, clamp } = THREE.MathUtils;
  // The upper lip stays put while the jaw drops.
  face.lipTop = clamp(face.lipTop, -30, 34);
  face.lipBottom = face.lipTop + lerp(8, 112, open);
  face.mouthW = clamp(face.mouthW, 56, 112) * lerp(1, 0.68, round);
  face.teeth = clamp(face.teeth, 0.6, 1);
  face.tongue = Math.max(face.tongue, 0.8);
  face.grit = 0;
}

function drawFace(ctx, face, { skin, wrinkles, mustache, browColor }) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.translate(SIZE / 2, SIZE / 2 - 34); // Keeps open mouths clear of the collar.
  ctx.scale(1.14, 1.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawWash(ctx, FROST, face.frost);
  drawWash(ctx, ENVY, face.envy);
  drawBlush(ctx, face.blush);
  if (wrinkles) drawWrinkles(ctx, face);
  for (const side of [-1, 1]) {
    drawEye(ctx, face, side);
    drawBrow(ctx, face, side, browColor);
  }
  drawMouth(ctx, face);
  if (mustache) drawMustache(ctx, face, mustache);
  drawSweat(ctx, face.sweat);
  drawVein(ctx, face.vein);
  drawBurst(ctx, face.burst);
}

/** Tints the skin. Fades out before the canvas ends, where plain skin takes over. */
function drawWash(ctx, rgb, amount) {
  if (amount < 0.01) return;
  const glow = ctx.createRadialGradient(0, 30, 0, 0, 30, 410);
  glow.addColorStop(0, `rgba(${rgb}, ${0.8 * amount})`);
  glow.addColorStop(0.55, `rgba(${rgb}, ${0.7 * amount})`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(-SIZE / 2, -SIZE / 2, SIZE, SIZE);
}

function drawBlush(ctx, amount) {
  if (amount < 0.01) return;
  ctx.save();
  ctx.globalAlpha = 0.75 * amount;
  for (const side of [-1, 1]) fillEllipse(ctx, side * 226, 132, 54, 30, BLUSH);
  ctx.restore();
}

/** Soft lines on the forehead, pushed up by the brows, and at the outer corners of the eyes. */
function drawWrinkles(ctx, face) {
  const brows = Math.min(face.browL, face.browR) - face.browArch * 0.8 - 19;
  const y = Math.max(brows - 14, -284);
  ctx.beginPath();
  for (const [half, height] of [[84, y], [54, y - 24]]) {
    ctx.moveTo(-half, height);
    ctx.quadraticCurveTo(0, height - 14, half, height);
  }
  for (const side of [-1, 1]) {
    const x = side * (146 + face.eyeW * (1 + side * face.eyeSkew) + 20);
    for (const rise of [-1, 0, 1]) {
      ctx.moveTo(x, 18 + rise * 12);
      ctx.lineTo(x + side * (rise ? 20 : 25), 18 + rise * 24);
    }
  }
  ctx.strokeStyle = WRINKLE;
  ctx.lineWidth = 7;
  ctx.stroke();
}

/** Two lobes resting on the upper lip, so they move with every mouth. */
function drawMustache(ctx, face, color) {
  const y = face.mouthY + Math.min(face.lipTop, 0) + (face.cornerL + face.cornerR) / 4 - 8;
  ctx.beginPath();
  ctx.moveTo(0, y - 26);
  ctx.bezierCurveTo(34, y - 46, 76, y - 26, 104, y + 8);
  ctx.bezierCurveTo(70, y + 14, 30, y + 16, 0, y - 2);
  ctx.bezierCurveTo(-30, y + 16, -70, y + 14, -104, y + 8);
  ctx.bezierCurveTo(-76, y - 26, -34, y - 46, 0, y - 26);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9;
  ctx.stroke();
}

/** A drop running down the temple. */
function drawSweat(ctx, amount) {
  if (amount < 0.01) return;
  const x = 272;
  const y = -72;
  const r = 28 * amount;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 2.1);
  ctx.bezierCurveTo(x + r * 0.5, y - r * 1.1, x + r, y - r * 0.6, x + r, y);
  ctx.arc(x, y, r, 0, Math.PI);
  ctx.bezierCurveTo(x - r, y - r * 0.6, x - r * 0.5, y - r * 1.1, x, y - r * 2.1);
  ctx.closePath();
  ctx.fillStyle = WATER;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 9 * amount;
  ctx.stroke();
  fillEllipse(ctx, x - r * 0.35, y + r * 0.1, r * 0.2, r * 0.36, '#FFFFFF');
}

/** The throbbing cross of comic book anger. */
function drawVein(ctx, amount) {
  if (amount < 0.01) return;
  const gap = 11 * amount;
  const size = 38 * amount;
  ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(196 + sx * gap, -232 + sy * size);
    ctx.quadraticCurveTo(196 + sx * gap, -232 + sy * gap, 196 + sx * size, -232 + sy * gap);
  }
  ctx.strokeStyle = VEIN;
  ctx.lineWidth = 13 * amount;
  ctx.stroke();
}

/** Rays shooting out of the forehead. */
function drawBurst(ctx, amount) {
  if (amount < 0.01) return;
  ctx.beginPath();
  for (let i = -2; i <= 2; i += 1) {
    const angle = i * 0.38;
    const end = 172 + (i % 2 ? 40 : 58) * amount;
    ctx.moveTo(Math.sin(angle) * 172, -130 - Math.cos(angle) * 172);
    ctx.lineTo(Math.sin(angle) * end, -130 - Math.cos(angle) * end);
  }
  ctx.strokeStyle = BURST;
  ctx.lineWidth = 17 * amount;
  ctx.stroke();
}

function fillEllipse(ctx, x, y, rx, ry, color) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function drawEye(ctx, face, side) {
  const x = side * 146;
  const y = 4;
  // Rounder than the numbers say, and almost all ink.
  const rx = face.eyeW * 1.06 * (1 + side * face.eyeSkew);
  const ry = face.eyeH * 0.84 * (1 + side * face.eyeSkew);
  const lid = Math.max(THREE.MathUtils.clamp(face.lid + side * face.lidSkew, 0, 1), face.blink);
  const line = 13;

  // The lid is a slanted line: everything above it is hidden.
  const reach = rx + 16;
  const lidY = y - ry - line + lid * (ry * 2 + line) * 0.97;
  const slant = face.lidTilt * (1 - face.blink);
  const outerY = lidY - slant;
  const innerY = lidY + slant;
  const leftY = side < 0 ? outerY : innerY;
  const rightY = side < 0 ? innerY : outerY;
  const arc = face.lidArc * THREE.MathUtils.smoothstep(lid, 0.7, 1);
  const traceLid = () => {
    ctx.moveTo(x - reach, leftY);
    if (arc) ctx.quadraticCurveTo(x, (leftY + rightY) / 2 + arc * 2, x + reach, rightY);
    else ctx.lineTo(x + reach, rightY);
  };
  // Lower lids get out of the way of a blink.
  const squint = face.squint * (1 - face.blink);
  const squintY = y + ry + line / 2 - squint * ry * 2;

  ctx.save();
  if (lid > 0.01) {
    ctx.beginPath();
    traceLid();
    ctx.lineTo(x + reach, y + ry + 40);
    ctx.lineTo(x - reach, y + ry + 40);
    ctx.clip();
  }
  if (squint > 0.01) {
    ctx.beginPath();
    ctx.rect(x - reach, y - ry - 40, reach * 2, squintY - (y - ry - 40));
    ctx.clip();
  }
  // Curved lids close completely: nothing of the eye may show below them.
  if (face.lidArc) ctx.globalAlpha = 1 - THREE.MathUtils.smoothstep(lid, 0.85, 0.98);
  const eyeAlpha = ctx.globalAlpha;

  fillEllipse(ctx, x, y, rx, ry, '#FFFFFF');
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();
  const irisW = rx * face.iris;
  const irisH = ry * face.iris;
  // Small pupils have room to travel. Big ones just uncover a sliver of white.
  const range = 0.2 + (1 - face.iris) * 0.45;
  const px = x + face.lookX * rx * range;
  const py = y - face.lookY * ry * range;
  const pupil = eyeAlpha * (1 - Math.max(face.cash, face.spiral, face.stars));
  ctx.globalAlpha = pupil;
  fillEllipse(ctx, px, py, irisW, irisH, INK);
  const glow = ctx.createLinearGradient(0, py, 0, py + irisH);
  glow.addColorStop(0, INK);
  glow.addColorStop(1, IRIS_GLOW);
  fillEllipse(ctx, px, py + irisH * 0.56, irisW * 0.66, irisH * 0.34, glow);
  if (face.tears > 0.01) {
    ctx.globalAlpha = eyeAlpha * face.tears * 0.85;
    fillEllipse(ctx, x, y + ry * 0.94, rx * 0.95, ry * 0.3, WATER);
  }
  for (const [amount, draw] of [[face.cash, drawCash], [face.spiral, drawSpiral], [face.stars, drawStarPupil]]) {
    if (amount < 0.01) continue;
    ctx.globalAlpha = eyeAlpha * amount;
    draw(ctx, px, py, rx, ry, face.spin * side);
  }
  ctx.restore();

  // Shine. A lowered lid pushes the big dot down so it stays visible.
  const shineY = py - irisH * 0.42 + lid * irisH * 0.9;
  ctx.globalAlpha = pupil;
  fillEllipse(ctx, px - irisW * 0.28, shineY, irisW * 0.25, irisH * 0.2, '#FFFFFF');
  fillEllipse(ctx, px + irisW * 0.34, py + irisH * 0.4, irisW * 0.11, irisH * 0.08, '#FFFFFF');
  ctx.globalAlpha = eyeAlpha;
  if (face.sparkle > 0.01) {
    drawStar(ctx, x + rx * 0.34, y - ry * 0.28, 25 * face.sparkle);
    drawStar(ctx, x - rx * 0.28, y + ry * 0.42, 19 * face.sparkle);
  }

  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = line;
  ctx.stroke();
  ctx.restore();

  if (lid > 0.01) {
    ctx.beginPath();
    traceLid();
    ctx.lineWidth = 17 * Math.min(1, lid * 8);
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  if (squint > 0.01) {
    // As wide as the eye is at that height.
    const half = rx * Math.sqrt(Math.max(0, 1 - ((squintY - y) / ry) ** 2)) + 4;
    ctx.beginPath();
    ctx.moveTo(x - half, squintY);
    ctx.lineTo(x + half, squintY);
    ctx.lineWidth = 13 * Math.min(1, squint * 12);
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

/** A dollar sign, drawn rather than typed so it looks the same with any system font. */
function drawCash(ctx, x, y, rx) {
  const at = (...points) => points.map((value, i) => (i % 2 ? y + value * rx * 1.15 : x + value * rx));
  ctx.beginPath();
  ctx.moveTo(...at(0.42, -0.36));
  ctx.bezierCurveTo(...at(0.2, -0.72, -0.5, -0.64, -0.42, -0.26));
  ctx.bezierCurveTo(...at(-0.36, 0.06, 0.4, -0.06, 0.44, 0.28));
  ctx.bezierCurveTo(...at(0.48, 0.68, -0.24, 0.72, -0.46, 0.36));
  ctx.moveTo(...at(0, -0.84));
  ctx.lineTo(...at(0, 0.84));
  ctx.strokeStyle = CASH;
  ctx.lineWidth = rx * 0.2;
  ctx.stroke();
}

function drawSpiral(ctx, x, y, rx, ry, spin) {
  const turns = 3;
  const steps = 90;
  const direction = x < 0 ? -1 : 1;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const angle = direction * t * turns * Math.PI * 2 - spin;
    ctx.lineTo(x + Math.cos(angle) * rx * t, y + Math.sin(angle) * ry * t);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = 11;
  ctx.stroke();
}

function drawStarPupil(ctx, x, y, rx, ry) {
  const radius = Math.min(rx, ry) * 0.84;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? radius * 0.5 : radius;
    ctx.lineTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
  }
  ctx.closePath();
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.stroke();
}

function drawStar(ctx, x, y, radius) {
  ctx.beginPath();
  for (let i = 0; i < 4; i += 1) {
    const angle = (i * Math.PI) / 2;
    ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    const between = angle + Math.PI / 4;
    ctx.lineTo(x + Math.cos(between) * radius * 0.34, y + Math.sin(between) * radius * 0.34);
  }
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
}

function drawBrow(ctx, face, side, color) {
  const x = side * 150;
  const y = side < 0 ? face.browL : face.browR;
  const half = 68;
  ctx.beginPath();
  ctx.moveTo(x - side * half, y + face.browTilt);
  ctx.quadraticCurveTo(x, y - face.browArch * 1.6, x + side * half, y - face.browTilt);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 38;
  ctx.stroke();
  if (!color) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = 22;
  ctx.stroke();
}

/** Follows a cubic curve with three ripples along it. */
function traceWavy(path, [x0, y0, x1, y1, x2, y2, x3, y3], ripple) {
  const steps = 36;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const s = 1 - t;
    const [a, b, c, d] = [s ** 3, 3 * s * s * t, 3 * s * t * t, t ** 3];
    path.lineTo(
      a * x0 + b * x1 + c * x2 + d * x3,
      a * y0 + b * y1 + c * y2 + d * y3 + ripple * Math.sin(t * Math.PI * 6),
    );
  }
}

function drawMouth(ctx, face) {
  const { mouthW: w, mouthY: y } = face;
  // Small next to the eyes.
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(0.86, 0.86);
  ctx.translate(0, -y);
  const left = y + face.cornerL;
  const right = y + face.cornerR;
  // A cubic's middle only reaches 3/4 of the way to its control points.
  const top = (face.lipTop * 4) / 3;
  const bottom = (face.lipBottom * 4) / 3;
  const inset = w * 0.16;

  const mouth = new Path2D();
  mouth.moveTo(-w, left);
  if (face.wobble > 0.01) {
    // Both lips ripple together.
    const ripple = 9 * face.wobble;
    traceWavy(mouth, [-w, left, -w + inset, left + top, w - inset, right + top, w, right], ripple);
    traceWavy(mouth, [w, right, w - inset * 0.2, right + bottom, -w + inset * 0.2, left + bottom, -w, left], -ripple);
  } else {
    mouth.bezierCurveTo(-w + inset, left + top, w - inset, right + top, w, right);
    mouth.bezierCurveTo(w - inset * 0.2, right + bottom, -w + inset * 0.2, left + bottom, -w, left);
  }
  mouth.closePath();

  ctx.fillStyle = MOUTH;
  ctx.fill(mouth);
  ctx.save();
  ctx.clip(mouth);
  const height = face.lipBottom - face.lipTop;
  if (face.tongue > 0.01) {
    const size = face.tongue * height;
    fillEllipse(ctx, 0, y + face.lipBottom, w * 0.6, size * 0.4, TONGUE);
  }
  if (face.teeth > 0.01) {
    // Upper teeth follow the lip.
    const drop = face.teeth * height * 0.3;
    ctx.beginPath();
    ctx.moveTo(-w, left);
    ctx.bezierCurveTo(-w + inset, left + top, w - inset, right + top, w, right);
    ctx.bezierCurveTo(w - inset, right + top + drop * 1.33, -w + inset, left + top + drop * 1.33, -w, left);
    ctx.fillStyle = TEETH;
    ctx.fill();
  }
  if (face.grit > 0.01) {
    ctx.globalAlpha = face.grit;
    ctx.fillStyle = TEETH;
    ctx.fillRect(-w, y - 200, w * 2, 400);
    ctx.beginPath();
    ctx.moveTo(-w, y);
    ctx.lineTo(w, y);
    for (let i = -1; i <= 1; i += 1) {
      ctx.moveTo(i * w * 0.46, y - 100);
      ctx.lineTo(i * w * 0.46, y + 100);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 17;
  ctx.stroke(mouth);
  ctx.restore();
}
