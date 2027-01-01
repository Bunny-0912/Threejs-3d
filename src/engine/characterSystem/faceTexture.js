import * as THREE from 'three';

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

const SKIN = '#FFFFFF';
const INK = '#1C1129'; // Near-black with a hint of purple.
const IRIS_GLOW = '#563A85';
const MOUTH = '#4A1230';
const TONGUE = '#F0717F';
const TEETH = '#FFFFFF';

/*
 * eyeW, eyeH      eye radii             iris     pupil size, 1 fills the whole eye
 * lid             0 open to 1 closed    lidTilt  positive slants the lids down to the nose
 * sparkle         extra star-shaped shine
 * browL, browR    brow heights          browTilt positive pulls the inner ends down
 * browArch        brow curvature
 * mouthW, mouthY  half width, height    lipTop, lipBottom  how far each lip bows down
 * cornerL, cornerR  offsets of the mouth's corners
 * teeth, tongue   0 to 1                grit     0 to 1, clenched teeth
 */
const HAPPY = {
  eyeW: 62, eyeH: 104, iris: 1, lid: 0, lidTilt: 0, sparkle: 0,
  browL: -168, browR: -168, browTilt: -8, browArch: 36,
  mouthW: 112, mouthY: 168, lipTop: 20, lipBottom: 138, cornerL: 0, cornerR: 0,
  teeth: 1, tongue: 1, grit: 0,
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

export function createFaceTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let drawn = '';

  return {
    texture,

    /** Draws `expression`, or the blend `mix` (0 to 1) of the way there from another face. */
    setExpression(expression, { from = expression, mix = 1, blink = 0 } = {}) {
      const start = faceOf(from);
      const end = faceOf(expression);
      const face = {};
      for (const key of Object.keys(end)) {
        face[key] = THREE.MathUtils.lerp(start[key], end[key], mix);
      }
      face.blink = blink;

      const signature = Object.values(face).map((value) => value.toFixed(2)).join();
      if (signature === drawn) return;
      drawn = signature;
      drawFace(context, face);
      texture.needsUpdate = true;
    },
  };
}

function drawFace(ctx, face) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = SKIN;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.translate(SIZE / 2, SIZE / 2 - 34); // Keeps open mouths clear of the collar.
  ctx.scale(1.14, 1.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const side of [-1, 1]) {
    drawEye(ctx, face, side);
    drawBrow(ctx, face, side);
  }
  drawMouth(ctx, face);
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
  const rx = face.eyeW;
  const ry = face.eyeH;
  const lid = Math.max(face.lid, face.blink);
  const line = 13;

  // The lid is a slanted line: everything above it is hidden.
  const reach = rx + 16;
  const lidY = y - ry - line + lid * (ry * 2 + line) * 0.97;
  const slant = face.lidTilt * (1 - face.blink);
  const outerY = lidY - slant;
  const innerY = lidY + slant;
  const leftY = side < 0 ? outerY : innerY;
  const rightY = side < 0 ? innerY : outerY;

  ctx.save();
  if (lid > 0.01) {
    ctx.beginPath();
    ctx.moveTo(x - reach, leftY);
    ctx.lineTo(x + reach, rightY);
    ctx.lineTo(x + reach, y + ry + 40);
    ctx.lineTo(x - reach, y + ry + 40);
    ctx.clip();
  }

  fillEllipse(ctx, x, y, rx, ry, '#FFFFFF');
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.clip();
  const irisW = rx * face.iris;
  const irisH = ry * face.iris;
  fillEllipse(ctx, x, y, irisW, irisH, INK);
  const glow = ctx.createLinearGradient(0, y, 0, y + irisH);
  glow.addColorStop(0, INK);
  glow.addColorStop(1, IRIS_GLOW);
  fillEllipse(ctx, x, y + irisH * 0.46, irisW * 0.76, irisH * 0.46, glow);
  ctx.restore();

  // Shine. A lowered lid pushes the big dot down so it stays visible.
  const shineY = y - irisH * 0.42 + lid * irisH * 0.9;
  fillEllipse(ctx, x - irisW * 0.28, shineY, irisW * 0.32, irisH * 0.25, '#FFFFFF');
  fillEllipse(ctx, x + irisW * 0.36, y + irisH * 0.44, irisW * 0.17, irisH * 0.11, '#FFFFFF');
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
    ctx.moveTo(x - reach, leftY);
    ctx.lineTo(x + reach, rightY);
    ctx.lineWidth = 17 * Math.min(1, lid * 8);
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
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

function drawBrow(ctx, face, side) {
  const x = side * 150;
  const y = side < 0 ? face.browL : face.browR;
  const half = 68;
  ctx.beginPath();
  ctx.moveTo(x - side * half, y + face.browTilt);
  ctx.quadraticCurveTo(x, y - face.browArch * 1.6, x + side * half, y - face.browTilt);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 38;
  ctx.stroke();
}

function drawMouth(ctx, face) {
  const { mouthW: w, mouthY: y } = face;
  const left = y + face.cornerL;
  const right = y + face.cornerR;
  // A cubic's middle only reaches 3/4 of the way to its control points.
  const top = (face.lipTop * 4) / 3;
  const bottom = (face.lipBottom * 4) / 3;
  const inset = w * 0.16;

  const mouth = new Path2D();
  mouth.moveTo(-w, left);
  mouth.bezierCurveTo(-w + inset, left + top, w - inset, right + top, w, right);
  mouth.bezierCurveTo(w - inset * 0.2, right + bottom, -w + inset * 0.2, left + bottom, -w, left);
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
  ctx.lineWidth = 15;
  ctx.stroke(mouth);
}
