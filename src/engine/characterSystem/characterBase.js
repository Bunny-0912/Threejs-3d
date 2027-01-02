import * as THREE from 'three';

/*
 * 2.5D characters: flat SVG drawings on upright planes that turn to face the camera
 * and cast real shadows.
 *
 * Drawings use SVG pixels with x = 0 at the body's center and y = 0 on the ground,
 * so "up" is negative y. Turned characters look towards +x (screen right).
 */

export const OUTLINE_COLOR = '#1B1D36';
export const OUTLINE_WIDTH = 5;
/** SVG pixels per world unit. The default teen is about 2.3 units tall. */
export const PIXELS_PER_UNIT = 160;

const SKIN = '#FCFCFC';
const SKIN_SHADE = '#BABDD0';
const EYE_COLOR = '#2D1E49';
const EYE_GLOW_COLOR = '#553D79';
const MOUTH_COLOR = '#2A1D4B';
const TONGUE_COLOR = '#D4797C';

// Colors are exact pixels from the reference sheet, IMG_20270101_115139.png: the most
// common value within each part.
export const CHARACTERS = {
  hero_green_hoodie: {
    hoodie: '#4AA573',
    hoodieShade: '#33755A',
    hoodieCuff: '#49A26F', // Ribbed cuffs and hem.
    hoodieInside: '#296E59',
    drawstring: '#F1F0EE',
    pants: '#9F9FA1',
    pantsShade: '#72727C',
    sneaker: '#F5F5F3',
    sneakerShade: '#BBBFCB',
  },
};

/**
 * Body proportions in SVG pixels. `shoulder`, `waist` and `hip` are half widths seen
 * from the front; `depth` scales them for the side view. `stoop` pushes the head
 * forward and down.
 */
export const BODY_PRESETS = {
  baby: {
    head: 78, torso: 68, leg: 20, shoulder: 42, waist: 54, hip: 48, depth: 0.92,
    armWidth: 28, legWidth: 41, shoe: 0.8, eye: 1.12, brow: 8, stoop: 0, blush: true,
  },
  kid: {
    head: 84, torso: 82, leg: 38, shoulder: 46, waist: 50, hip: 46, depth: 0.84,
    armWidth: 29, legWidth: 39, shoe: 0.9, eye: 1.06, brow: 10, stoop: 0,
  },
  teen: {
    head: 92, torso: 104, leg: 60, shoulder: 55, waist: 55, hip: 50, depth: 0.78,
    armWidth: 33, legWidth: 43, shoe: 1, eye: 1, brow: 12, stoop: 0,
  },
  elder: {
    head: 82, torso: 98, leg: 50, shoulder: 50, waist: 60, hip: 52, depth: 0.86,
    armWidth: 30, legWidth: 42, shoe: 0.96, eye: 0.84, brow: 6, stoop: 14,
    browColor: '#BDB4D2', wrinkles: true,
  },
  bulky: {
    head: 84, torso: 128, leg: 58, shoulder: 94, waist: 88, hip: 74, depth: 0.74,
    armWidth: 50, legWidth: 64, shoe: 1.22, eye: 0.94, brow: 13, stoop: 0,
  },
  slim: {
    head: 80, torso: 120, leg: 104, shoulder: 41, waist: 37, hip: 36, depth: 0.86,
    armWidth: 24, legWidth: 30, shoe: 0.9, eye: 0.98, brow: 9, stoop: 0,
  },
};

export const ANGLES = ['front', 'three_quarter', 'side_profile'];

/** Face settings, as fractions of the head radius. `eyeY` is measured from the head's center. */
const FACES = {
  neutral: { eyeY: 0.2, browLift: 0, browArch: 0.12 },
  happy: { eyeY: 0.14, browLift: 0.05, browArch: 0.15 },
  smug: { eyeY: 0.17, browLift: 0, browArch: 0.08 },
  shocked: { eyeY: 0.15, browLift: 0.1, browArch: 0.17 },
};
export const EXPRESSIONS = Object.keys(FACES);

export const DEFAULT_CHARACTER = 'hero_green_hoodie';
export const DEFAULT_PRESET = 'teen';
export const DEFAULT_ANGLE = 'front';
export const DEFAULT_EXPRESSION = 'neutral';

/* ---------------------------------- SVG ---------------------------------- */

const SHOE_HEIGHT = 32;
const HEAD_OVERLAP = 12; // How far the chin sinks into the collar.
const PADDING = 8;

const INK = `stroke="${OUTLINE_COLOR}" stroke-width="${OUTLINE_WIDTH}" stroke-linecap="round" stroke-linejoin="round"`;

const path = (d, fill, attributes = INK) => `<path d="${d}" fill="${fill}" ${attributes}/>`;
const line = (d, color, width, cap = 'round') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="${cap}" stroke-linejoin="round"/>`;
const ellipse = (cx, cy, rx, ry, fill, attributes = '') =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${attributes}/>`;

/** A constant-width limb with an outline on both sides. */
const limb = (d, color, width, cap = 'round') =>
  line(d, OUTLINE_COLOR, width + OUTLINE_WIDTH * 2, cap) + line(d, color, width, cap);

function lookup(table, key, kind) {
  if (!Object.hasOwn(table, key)) {
    throw new Error(`Unknown ${kind} "${key}". Use one of: ${Object.keys(table).join(', ')}.`);
  }
  return table[key];
}

function assertAngle(angle) {
  if (!ANGLES.includes(angle)) {
    throw new Error(`Unknown angle "${angle}". Use one of: ${ANGLES.join(', ')}.`);
  }
}

/** Evenly spaced vertical knit lines between x1 and x2. */
function ribs(x1, x2, top, bottom, color) {
  const count = Math.max(2, Math.round((x2 - x1) / 9));
  const step = (x2 - x1) / count;
  let d = '';
  for (let i = 1; i < count; i += 1) d += `M${x1 + i * step} ${top}V${bottom}`;
  return line(d, color, 2.5);
}

/** Vertical landmarks shared by every angle of a preset. */
function landmarks(body) {
  const shoeHeight = SHOE_HEIGHT * body.shoe;
  const hipY = -(shoeHeight + body.leg);
  const neckY = hipY - body.torso;
  const headY = neckY - body.head + HEAD_OVERLAP + body.stoop;
  return { shoeHeight, hipY, neckY, headY };
}

/** The drawing's box in SVG pixels. It is the same for all angles, so turning never shifts it. */
export function getCharacterBounds(preset = DEFAULT_PRESET) {
  const body = lookup(BODY_PRESETS, preset, 'body preset');
  const { headY } = landmarks(body);
  const halfWidth = Math.ceil(
    Math.max(body.head + body.stoop, body.shoulder + body.armWidth + 24) + PADDING,
  );
  const top = Math.floor(headY - body.head - PADDING);
  return { x: -halfWidth, y: top, width: halfWidth * 2, height: PADDING - top };
}

/** Returns a complete, standalone SVG document for one character drawing. */
export function createCharacterSVG({
  character = DEFAULT_CHARACTER,
  preset = DEFAULT_PRESET,
  angle = DEFAULT_ANGLE,
  expression = DEFAULT_EXPRESSION,
} = {}) {
  const colors = lookup(CHARACTERS, character, 'character');
  const body = lookup(BODY_PRESETS, preset, 'body preset');
  const face = lookup(FACES, expression, 'expression');
  assertAngle(angle);

  const widthScale = { front: 1, three_quarter: (1 + body.depth) / 2, side_profile: body.depth }[angle];
  const figure = {
    angle,
    expression,
    face,
    colors,
    body,
    ...landmarks(body),
    shoulder: body.shoulder * widthScale,
    waist: body.waist * widthScale,
    hip: body.hip * widthScale,
    headX: { front: 0, three_quarter: 0.6, side_profile: 1 }[angle] * body.stoop,
    // Unique ids keep several drawings apart when inlined in one page.
    id: `${character}-${preset}-${angle}-${expression}`,
  };
  const arms = drawArms(figure);
  const { x, y, width, height } = getCharacterBounds(preset);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}">`,
    drawHood(figure),
    arms.behind,
    drawLegs(figure),
    drawTorso(figure),
    arms.inFront,
    drawHead(figure),
    '</svg>',
  ].join('');
}

function drawLegs({ angle, body, colors, hip, hipY, shoeHeight }) {
  const spread = Math.max(hip - body.legWidth / 2 - 1, 0);
  // [hip x, ankle x, shoe direction], far leg first.
  const legs = {
    front: [[-spread, -spread - 2, -1], [spread, spread + 2, 1]],
    three_quarter: [[spread * 0.8, spread + 4, 1], [-spread * 0.8, -spread, 1]],
    side_profile: [[6, 13, 1], [-6, -11, 1]],
  }[angle];
  const half = body.legWidth / 2;
  const cuffHalf = half * 0.74;
  const cuffHeight = 11;
  const cuffTop = -shoeHeight - cuffHeight + 5;
  const top = hipY - 16;

  return legs
    .map(([hipX, ankleX, direction], index) => {
      const far = angle !== 'front' && index === 0;
      const color = far ? colors.pantsShade : colors.pants;
      // Loose joggers, gathered into the ankle cuff.
      const shape =
        `M${hipX - half} ${top}C${ankleX - half} ${hipY} ${ankleX - half - 3} ${cuffTop - 6} ${ankleX - cuffHalf} ${cuffTop + 2}` +
        `H${ankleX + cuffHalf}C${ankleX + half + 3} ${cuffTop - 6} ${ankleX + half} ${hipY} ${hipX + half} ${top}Z`;
      return [
        path(shape, color),
        far
          ? ''
          : line(
              `M${ankleX - half + 6} ${cuffTop - 5}q7 1 11 -4M${ankleX + half - 6} ${cuffTop - 7}q-6 1 -9 -4`,
              colors.pantsShade,
              3.5,
            ),
        angle === 'front'
          ? drawFrontShoe(ankleX, direction, body.shoe, colors)
          : drawSideShoe(ankleX, angle === 'side_profile' ? 1 : 0.86, body.shoe, colors),
        `<rect x="${ankleX - cuffHalf}" y="${cuffTop}" width="${cuffHalf * 2}" height="${cuffHeight}" rx="4" fill="${colors.pantsShade}" ${INK}/>`,
      ].join('');
    })
    .join('');
}

const sole = (x1, x2, base, colors) =>
  `<rect x="${x1}" y="${base - 9}" width="${x2 - x1}" height="9" rx="4.5" fill="${colors.sneaker}" ${INK}/>`;

// Shoes are drawn resting on y = 0, outline included.
function drawFrontShoe(x, direction, scale, colors) {
  const w = 27 * scale;
  const h = SHOE_HEIGHT * scale;
  const base = -OUTLINE_WIDTH / 2;
  const cx = x + direction * 3;
  const upper = (half, top) =>
    `M${cx - half} ${base - 8}C${cx - half} ${top * 0.66} ${cx - half * 0.62} ${top} ${cx} ${top}S${cx + half} ${top * 0.66} ${cx + half} ${base - 8}Z`;
  return [
    path(upper(w, -h), colors.sneakerShade),
    path(upper(w - 5, -h + 2), colors.sneaker, ''),
    // Laces.
    line(
      `M${cx - 7 * scale} ${-h * 0.66}H${cx + 7 * scale}M${cx - 9 * scale} ${-h * 0.47}H${cx + 9 * scale}`,
      OUTLINE_COLOR,
      3,
    ),
    sole(cx - w - 2, cx + w + 2, base, colors),
  ].join('');
}

function drawSideShoe(x, length, scale, colors) {
  const h = SHOE_HEIGHT * scale;
  const base = -OUTLINE_WIDTH / 2;
  const heel = x - 22 * scale;
  const toe = x + 35 * scale * length;
  const ankle = x + 13 * scale;
  const bottom = base - 8;
  const lace = (lx, ly) => `M${lx} ${ly}l${-7 * scale} ${5 * scale}`;
  return [
    path(
      `M${heel} ${bottom}V${-h * 0.72}Q${heel} ${-h - 1} ${heel + 8 * scale} ${-h - 1}H${ankle}C${toe - 6 * scale} ${-h - 1} ${toe} ${-h * 0.78} ${toe} ${bottom}Z`,
      colors.sneaker,
    ),
    line(`M${heel + 6} ${bottom - 5}H${ankle - 6 * scale}`, colors.sneakerShade, 6),
    line(lace(ankle + 2 * scale, -h * 0.84) + lace(ankle + 9 * scale, -h * 0.72), OUTLINE_COLOR, 3),
    sole(heel - 3, toe + 3, base, colors),
  ].join('');
}

/** The lowered hood, bunched up behind the head. */
function drawHood({ angle, body, colors, neckY, headX }) {
  const r = body.head;
  const shift = { front: 0, three_quarter: -r * 0.13, side_profile: -r * 0.3 }[angle];
  const rx = { front: r * 0.72, three_quarter: r * 0.64, side_profile: r * 0.48 }[angle];
  const cx = headX * 0.5 + shift;
  return (
    ellipse(cx, neckY - r * 0.06, rx, r * 0.3, colors.hoodieShade, INK) +
    ellipse(cx, neckY - r * 0.13, rx * 0.76, r * 0.18, colors.hoodieInside)
  );
}

function drawTorso({ angle, body, colors, shoulder, waist, hip, neckY, hipY, id }) {
  const neck = shoulder * 0.3;
  const height = hipY - neckY;
  const drop = Math.min(56, height * 0.46); // Height of the rounded shoulder.
  const hem = 13;
  const shape =
    `M${-neck} ${neckY}C${-shoulder * 0.74} ${neckY} ${-shoulder} ${neckY + drop * 0.42} ${-shoulder} ${neckY + drop}` +
    `C${-shoulder} ${neckY + (drop + height) / 2} ${-waist} ${neckY + height * 0.75} ${-hip} ${hipY}` +
    `H${hip}C${waist} ${neckY + height * 0.75} ${shoulder} ${neckY + (drop + height) / 2} ${shoulder} ${neckY + drop}` +
    `C${shoulder} ${neckY + drop * 0.42} ${shoulder * 0.74} ${neckY} ${neck} ${neckY}Z`;

  // Front details slide towards the viewing direction as the body turns.
  const front = { front: 0, three_quarter: waist * 0.3, side_profile: waist * 0.96 }[angle];
  const squeeze = { front: 1, three_quarter: 0.84, side_profile: 0.66 }[angle];
  const pocketTop = hipY - hem - Math.min(44, height * 0.34);
  const pocketBottom = hipY - hem + 4;
  const topHalf = waist * 0.42 * squeeze;
  const bottomHalf = waist * 0.72 * squeeze;
  const pocketMiddle = pocketTop + (pocketBottom - pocketTop) * 0.66;
  const pocket =
    `M${front - topHalf} ${pocketTop}H${front + topHalf}Q${front + topHalf + 2} ${pocketMiddle - 4} ${front + bottomHalf} ${pocketMiddle}` +
    `V${pocketBottom}H${front - bottomHalf}V${pocketMiddle}Q${front - topHalf - 2} ${pocketMiddle - 4} ${front - topHalf} ${pocketTop}Z`;

  const stringGap = Math.min(15, shoulder * 0.28);
  const stringLength = Math.min(36, height * 0.27);
  const collarY = neckY + body.stoop;
  const collarX = { front: 0, three_quarter: 4, side_profile: 6 }[angle];
  const strings = {
    front: [-stringGap, stringGap],
    three_quarter: [front - stringGap * 0.7, front + stringGap * 0.9],
    side_profile: [shoulder * 0.66],
  }[angle];

  return [
    `<clipPath id="${id}-torso"><path d="${shape}"/></clipPath>`,
    path(shape, colors.hoodie, ''),
    `<g clip-path="url(#${id}-torso)">`,
    // Cel shadow: under the chin and down the side facing away from the light.
    ellipse(collarX, collarY + 8, body.head * 0.58, 22, colors.hoodieShade),
    path(
      `M${-waist - 20} ${neckY + 10}H${-shoulder + 9}Q${-waist + 17} ${neckY + height * 0.6} ${-hip + 15} ${hipY}H${-waist - 20}Z`,
      colors.hoodieShade,
      '',
    ),
    // Fabric folds: pulled in from the armpits and bunched above the hem.
    line(
      `M${shoulder - 1} ${neckY + drop + 6}q-9 1 -15 8M${shoulder - 1} ${neckY + drop + 17}q-6 0 -9 4` +
        `M${hip + 1} ${hipY - hem - 7}q-7 0 -11 -7M${-hip + 15} ${hipY - hem - 6}q6 -1 9 -7`,
      colors.hoodieShade,
      4,
    ),
    path(pocket, colors.hoodie),
    line(
      `M${front - bottomHalf + 9} ${pocketBottom - 8}H${front + bottomHalf - 9}`,
      colors.hoodieShade,
      4,
    ),
    `<rect x="${-waist - 20}" y="${hipY - hem}" width="${waist * 2 + 40}" height="${hem + 10}" fill="${colors.hoodieCuff}" ${INK}/>`,
    ribs(-hip, hip, hipY - hem + 5, hipY - 5, colors.hoodieInside),
    '</g>',
    path(shape, 'none'),
    // The front of the hood, wrapped under the chin.
    ellipse(collarX, collarY, body.head * 0.54, 21, colors.hoodie, INK),
    ...strings.map((x) => {
      const d = `M${x} ${collarY + 19}q${x < front ? -3 : 3} ${stringLength / 2} 0 ${stringLength}`;
      return limb(d, colors.drawstring, 4);
    }),
  ].join('');
}

function drawArms({ angle, body, colors, shoulder, waist, neckY, hipY }) {
  const width = body.armWidth;
  const shoulderY = neckY + width / 2 + 13;
  const handY = hipY + 1;
  const elbowY = (shoulderY + handY) / 2;
  const reach = Math.max(shoulder, waist);

  const arm = (x, elbowX, handX, thumb, color = colors.hoodie, y = handY) => {
    const wristY = y - width * 0.5;
    const d = `M${x} ${shoulderY}Q${elbowX} ${elbowY} ${handX} ${wristY}`;
    const fold = color === colors.hoodie ? colors.hoodieShade : colors.hoodieInside;
    const cuff = width * 0.36;
    // The curve's middle, where the sleeve creases at the elbow.
    const creaseX = (x + 2 * elbowX + handX) / 4;
    const outer = elbowX < x ? -1 : 1;
    return [
      limb(d, color, width),
      line(
        `M${creaseX + outer * width * 0.44} ${elbowY - 2}q${-outer * width * 0.2} 0 ${-outer * width * 0.34} 6` +
          `M${creaseX + outer * width * 0.42} ${elbowY + 8}q${-outer * width * 0.12} 0 ${-outer * width * 0.2} 4`,
        fold,
        3.5,
      ),
      drawHand(handX, y, width * 0.4 + 4, thumb),
      limb(`M${handX - cuff} ${wristY}H${handX + cuff}`, colors.hoodieCuff, 9),
      ribs(handX - cuff - 3, handX + cuff + 3, wristY - 2, wristY + 2, colors.hoodieInside),
    ].join('');
  };

  if (angle === 'front') {
    const x = shoulder - width / 2 - 3;
    const hand = reach + width * 0.42;
    return {
      behind: arm(-x, -hand - 5, -hand, 1) + arm(x, hand + 5, hand, -1),
      inFront: '',
    };
  }
  if (angle === 'three_quarter') {
    return {
      behind: arm(shoulder - width / 2, reach + 12, reach + width * 0.3, 1, colors.hoodieShade),
      inFront: arm(-shoulder + width * 0.45, -reach - 8, -reach + width * 0.06, 1),
    };
  }
  return {
    behind: arm(shoulder * 0.3, reach, reach + 3, 1, colors.hoodieShade, handY - 9),
    inFront: arm(-shoulder * 0.14, -shoulder * 0.5, shoulder * 0.06, 1),
  };
}

/** A soft mitten hand. `thumb` is 1 or -1, the side the thumb points to. */
function drawHand(x, y, r, thumb) {
  const thumbX = x + thumb * r * 0.72;
  const shapes = (fill, attributes) =>
    ellipse(thumbX, y + r * 0.3, r * 0.52, r * 0.46, fill, attributes) +
    ellipse(x, y + r * 0.24, r, r * 1.04, fill, attributes);
  return [
    // Outlines first, then fills, so thumb and palm merge into one shape.
    shapes(SKIN_SHADE, INK.replace(`"${OUTLINE_WIDTH}"`, `"${OUTLINE_WIDTH * 2}"`)),
    shapes(SKIN_SHADE),
    ellipse(thumbX, y + r * 0.22, r * 0.48, r * 0.36, SKIN),
    ellipse(x + 1, y + r * 0.08, r - 1, r * 0.9, SKIN),
  ].join('');
}

function drawHead({ angle, body, face, expression, headX: x, headY: y, id }) {
  const r = body.head;
  // The shading moves round to the back of the head as it turns.
  const lit = { front: 0.04, three_quarter: 0.1, side_profile: 0.13 }[angle];
  return [
    `<clipPath id="${id}-head"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath>`,
    `<g clip-path="url(#${id}-head)">`,
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${SKIN_SHADE}"/>`,
    `<circle cx="${x + r * lit}" cy="${y - r * 0.18}" r="${r * 1.01}" fill="${SKIN}"/>`,
    drawFace({ angle, body, face, expression, x, y, r }),
    '</g>',
    `<circle cx="${x}" cy="${y}" r="${r}" fill="none" ${INK}/>`,
  ].join('');
}

/** One glossy eye, drawn for the given expression. */
function drawEye(expression, x, y, rx, ry) {
  if (expression === 'shocked') {
    // Small pupils in wide white eyes.
    return [
      ellipse(x, y, rx * 1.06, ry * 1.12, '#FFFFFF', INK),
      ellipse(x, y, rx * 0.56, ry * 0.5, EYE_COLOR),
      ellipse(x - rx * 0.14, y - ry * 0.18, rx * 0.2, ry * 0.15, '#FFFFFF'),
    ].join('');
  }

  const smug = expression === 'smug';
  const shine = smug ? 0.02 : -0.4; // Kept below the lowered eyelid.
  const parts = [
    ellipse(x, y, rx, ry, OUTLINE_COLOR),
    ellipse(x, y + ry * 0.06, rx * 0.82, ry * 0.84, EYE_COLOR),
    ellipse(x, y + ry * 0.52, rx * 0.6, ry * 0.32, EYE_GLOW_COLOR),
    ellipse(x - rx * 0.28, y + ry * shine, rx * 0.4, ry * (smug ? 0.2 : 0.29), '#FFFFFF'),
    ellipse(x + rx * 0.36, y + ry * 0.44, rx * 0.2, ry * 0.14, '#FFFFFF'),
  ];
  if (smug) {
    const lid = y - ry * 0.28;
    parts.push(
      `<rect x="${x - rx - 1}" y="${y - ry - 1}" width="${rx * 2 + 2}" height="${ry * 0.72 + 1}" fill="${SKIN}"/>`,
      line(`M${x - rx - 1} ${lid}H${x + rx + 1}`, OUTLINE_COLOR, 5.5),
    );
  }
  return parts.join('');
}

function drawMouth(expression, angle, x, y, r) {
  const scale = { front: 1, three_quarter: 0.9, side_profile: 0.6 }[angle];
  if (expression === 'happy') {
    const w = r * 0.19 * scale;
    const top = y + r * 0.56;
    const h = r * 0.24;
    return [
      path(`M${x - w} ${top}Q${x} ${top + r * 0.05} ${x + w} ${top}C${x + w} ${top + h} ${x - w} ${top + h} ${x - w} ${top}Z`, MOUTH_COLOR),
      ellipse(x, top + h * 0.56, w * 0.5, h * 0.15, TONGUE_COLOR),
    ].join('');
  }
  if (expression === 'shocked') {
    return ellipse(x, y + r * 0.7, r * 0.09 * scale, r * 0.11, MOUTH_COLOR, INK);
  }
  if (expression === 'smug') {
    // A lopsided smirk, pulled up on the looking side.
    const w = r * 0.15 * scale;
    return line(`M${x - w} ${y + r * 0.68}Q${x + w * 0.4} ${y + r * 0.76} ${x + w} ${y + r * 0.6}`, OUTLINE_COLOR, 4.5);
  }
  const w = r * 0.09 * scale;
  return line(`M${x - w} ${y + r * 0.66}q${w} ${r * 0.08} ${w * 2} 0`, OUTLINE_COLOR, 4.5);
}

function drawFace({ angle, body, face, expression, x, y, r }) {
  // Each eye is [x offset, width factor]; offsets are fractions of the head radius.
  const { eyes, mouth } = {
    front: { eyes: [[-0.28, 1], [0.28, 1]], mouth: 0 },
    three_quarter: { eyes: [[0.12, 1], [0.61, 0.72]], mouth: 0.37 },
    side_profile: { eyes: [[0.64, 0.7]], mouth: 0.56 },
  }[angle];
  const eyeY = y + r * face.eyeY;
  const ry = r * 0.3 * body.eye;
  const parts = [];

  for (const [offset, factor] of eyes) {
    const ex = x + offset * r;
    const rx = r * 0.2 * body.eye * factor;
    parts.push(drawEye(expression, ex, eyeY, rx, ry));

    // Brows slope gently down towards the outside of the face.
    const side = { front: Math.sign(offset), three_quarter: offset > 0.5 ? 1 : -1, side_profile: -1 }[angle];
    // Thick brows are drawn shorter and higher, so they never touch the eyes or each other.
    const thickness = body.brow + (body.browColor ? OUTLINE_WIDTH * 2 : 0);
    const half = r * 0.18 * factor - Math.max(0, thickness - 12) / 2;
    // A smug face lowers one brow onto its eyelid and keeps the other raised.
    const drop = expression === 'smug' && side < 0 ? ry * 0.5 : 0;
    const browY = eyeY - ry - r * (0.05 + face.browLift) - thickness / 2 + drop;
    const arch = r * face.browArch * (drop ? 0.3 : 1);
    const brow = `M${ex - half} ${browY + (side < 0 ? 4 : 0)}Q${ex} ${browY - arch} ${ex + half} ${browY + (side > 0 ? 4 : 0)}`;
    parts.push(
      body.browColor
        ? limb(brow, body.browColor, body.brow)
        : line(brow, OUTLINE_COLOR, body.brow),
    );

    if (body.wrinkles) {
      const outer = ex + side * (rx + 7);
      parts.push(
        line(`M${ex - rx * 0.8} ${eyeY + ry + 5}q${rx * 0.8} 5 ${rx * 1.6} 0`, '#A99FC4', 3),
        line(`M${outer} ${eyeY + 2}l${side * 7} -3M${outer} ${eyeY + 9}l${side * 7} 3`, '#A99FC4', 3),
      );
    }
    if (body.blush || expression === 'happy') {
      const cheek = ex + side * r * (angle === 'three_quarter' && side > 0 ? 0.12 : 0.18);
      parts.push(ellipse(cheek, eyeY + ry + r * 0.1, r * 0.13, r * 0.07, '#FFB3C7'));
    }
  }

  if (body.wrinkles) {
    const fx = x + { front: 0, three_quarter: 0.3, side_profile: 0.5 }[angle] * r;
    parts.push(
      line(`M${fx - 20} ${y - r * 0.5}q20 -7 40 0M${fx - 13} ${y - r * 0.63}q13 -5 26 0`, '#A99FC4', 3),
    );
  }

  parts.push(drawMouth(expression, angle, x + mouth * r, y, r));
  return parts.join('');
}

/* -------------------------------- Three.js -------------------------------- */

async function createTexture(svg, { width, height }, resolution) {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * resolution);
  canvas.height = Math.round(height * resolution);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/**
 * Creates a character standing on its own origin.
 *
 * Returns { mesh, ready, setAngle, setExpression, faceCamera, dispose }. Everything is
 * drawn up front: once `ready` resolves, switching is instant, so exported frames depend
 * only on time. The mesh stays hidden until then.
 *
 * `expressions` lists the faces setExpression() may switch to. Each one costs a texture
 * per angle, so by default only the starting `expression` is loaded.
 * `resolution` is texture pixels per SVG pixel.
 */
export function createCharacter({
  character = DEFAULT_CHARACTER,
  preset = DEFAULT_PRESET,
  angle = DEFAULT_ANGLE,
  expression = DEFAULT_EXPRESSION,
  expressions = [expression],
  resolution = 2,
} = {}) {
  const bounds = getCharacterBounds(preset);
  const width = bounds.width / PIXELS_PER_UNIT;
  const height = bounds.height / PIXELS_PER_UNIT;

  const geometry = new THREE.PlaneGeometry(width, height);
  // Put the soles, not the plane's center, on the origin.
  geometry.translate(0, height / 2 - PADDING / PIXELS_PER_UNIT, 0);

  const material = new THREE.MeshBasicMaterial({
    alphaTest: 0.5, // Also cuts the shadow to the drawing's silhouette.
    alphaToCoverage: true, // Smooth cut-out edges under MSAA.
    side: THREE.DoubleSide, // The light may see the plane from behind.
    toneMapped: false, // Keep the drawing's exact colors.
  });
  // three's own version fades only inwards from the threshold, which eats into the
  // outline and leaves it jagged. Centering the one-pixel fade on it gives clean edges.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `float edge = max(fwidth(diffuseColor.a), 1e-4);
      diffuseColor.a = clamp((diffuseColor.a - alphaTest) / edge + 0.5, 0.0, 1.0);
      if (diffuseColor.a == 0.0) discard;`,
    );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `${character}:${preset}`;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.visible = false;

  const textures = new Map();
  const keyOf = (ofAngle, ofExpression) => `${ofAngle}/${ofExpression}`;
  let currentAngle = angle;
  let currentExpression = expression;
  let disposed = false;

  function showCurrent() {
    const texture = textures.get(keyOf(currentAngle, currentExpression));
    if (texture) material.map = texture;
  }

  function setAngle(next) {
    assertAngle(next);
    currentAngle = next;
    showCurrent();
  }

  function setExpression(next) {
    if (!expressions.includes(next)) {
      throw new Error(`Expression "${next}" is not loaded. Loaded: ${expressions.join(', ')}.`);
    }
    currentExpression = next;
    showCurrent();
  }

  setAngle(angle);
  setExpression(expression);

  const drawings = expressions.flatMap((face) => ANGLES.map((view) => [view, face]));
  const ready = Promise.all(
    drawings.map(async ([view, face]) => {
      const svg = createCharacterSVG({ character, preset, angle: view, expression: face });
      const texture = await createTexture(svg, bounds, resolution);
      if (disposed) texture.dispose();
      else textures.set(keyOf(view, face), texture);
    }),
  ).then(() => {
    if (disposed) return;
    showCurrent();
    material.needsUpdate = true; // The shader was possibly compiled without a map.
    mesh.visible = true;
  });

  const cameraPosition = new THREE.Vector3();
  const ownPosition = new THREE.Vector3();

  return {
    mesh,
    ready,
    setAngle,
    setExpression,

    /** Turns the plane to the camera around the vertical axis only, so the feet stay planted. */
    faceCamera(camera) {
      camera.getWorldPosition(cameraPosition);
      mesh.getWorldPosition(ownPosition);
      mesh.rotation.y = Math.atan2(
        cameraPosition.x - ownPosition.x,
        cameraPosition.z - ownPosition.z,
      );
    },

    dispose() {
      disposed = true;
      textures.forEach((texture) => texture.dispose());
      geometry.dispose();
      material.dispose();
    },
  };
}
