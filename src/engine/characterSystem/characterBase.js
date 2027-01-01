import * as THREE from 'three';

/*
 * 2.5D characters: flat SVG drawings on upright planes that turn to face the camera
 * and cast real shadows.
 *
 * Drawings use SVG pixels with x = 0 at the body's center and y = 0 on the ground,
 * so "up" is negative y. Turned characters look towards +x (screen right).
 */

export const OUTLINE_COLOR = '#2B1B48';
export const OUTLINE_WIDTH = 5;
/** SVG pixels per world unit. The default teen is about 2.5 units tall. */
export const PIXELS_PER_UNIT = 160;

const SKIN = '#FFFFFF';
const SKIN_SHADE = '#D8D1EA';

export const CHARACTERS = {
  hero_green_hoodie: {
    hoodie: '#3DDC5B',
    hoodieShade: '#22B04A',
    hoodieInside: '#14803A',
    drawstring: '#FFFFFF',
    pants: '#26305E',
    pantsShade: '#1B2249',
    sneaker: '#8B5CF6',
    sneakerShade: '#6D3FD9',
    sneakerTrim: '#FFFFFF',
  },
};

/**
 * Body proportions in SVG pixels. `shoulder`, `waist` and `hip` are half widths seen
 * from the front; `depth` scales them for the side view. `stoop` pushes the head
 * forward and down.
 */
export const BODY_PRESETS = {
  baby: {
    head: 76, torso: 70, leg: 20, shoulder: 42, waist: 54, hip: 48, depth: 0.92,
    armWidth: 28, legWidth: 36, shoe: 0.8, eye: 1.12, brow: 7, stoop: 0, blush: true,
  },
  kid: {
    head: 82, torso: 92, leg: 48, shoulder: 46, waist: 50, hip: 46, depth: 0.82,
    armWidth: 29, legWidth: 34, shoe: 0.92, eye: 1.06, brow: 9, stoop: 0,
  },
  teen: {
    head: 84, torso: 122, leg: 84, shoulder: 56, waist: 54, hip: 50, depth: 0.74,
    armWidth: 32, legWidth: 37, shoe: 1, eye: 1, brow: 10, stoop: 0,
  },
  elder: {
    head: 80, torso: 108, leg: 62, shoulder: 50, waist: 60, hip: 52, depth: 0.86,
    armWidth: 29, legWidth: 33, shoe: 0.96, eye: 0.84, brow: 11, stoop: 14,
    browColor: '#BDB4D2', wrinkles: true,
  },
  bulky: {
    head: 80, torso: 142, leg: 72, shoulder: 96, waist: 88, hip: 74, depth: 0.74,
    armWidth: 50, legWidth: 54, shoe: 1.22, eye: 0.94, brow: 13, stoop: 0,
  },
  slim: {
    head: 78, torso: 130, leg: 128, shoulder: 41, waist: 36, hip: 35, depth: 0.84,
    armWidth: 23, legWidth: 25, shoe: 0.94, eye: 0.98, brow: 8, stoop: 0,
  },
};

export const ANGLES = ['front', 'three_quarter', 'side_profile'];

export const DEFAULT_CHARACTER = 'hero_green_hoodie';
export const DEFAULT_PRESET = 'teen';
export const DEFAULT_ANGLE = 'front';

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
} = {}) {
  const colors = lookup(CHARACTERS, character, 'character');
  const body = lookup(BODY_PRESETS, preset, 'body preset');
  if (!ANGLES.includes(angle)) {
    throw new Error(`Unknown angle "${angle}". Use one of: ${ANGLES.join(', ')}.`);
  }

  const widthScale = { front: 1, three_quarter: (1 + body.depth) / 2, side_profile: body.depth }[angle];
  const figure = {
    angle,
    colors,
    body,
    ...landmarks(body),
    shoulder: body.shoulder * widthScale,
    waist: body.waist * widthScale,
    hip: body.hip * widthScale,
    headX: { front: 0, three_quarter: 0.6, side_profile: 1 }[angle] * body.stoop,
    // Unique ids keep several drawings apart when inlined in one page.
    id: `${character}-${preset}-${angle}`,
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
  const ankleY = -shoeHeight + 5;

  return legs
    .map(([hipX, ankleX, direction], index) => {
      const far = angle !== 'front' && index === 0;
      const d = `M${hipX} ${hipY - 16}L${ankleX} ${ankleY}`;
      return (
        limb(d, far ? colors.pantsShade : colors.pants, body.legWidth, 'butt') +
        (angle === 'front'
          ? drawFrontShoe(ankleX, direction, body.shoe, colors)
          : drawSideShoe(ankleX, angle === 'side_profile' ? 1 : 0.86, body.shoe, colors))
      );
    })
    .join('');
}

// Shoes are drawn resting on y = 0, outline included.
function drawFrontShoe(x, direction, scale, colors) {
  const w = 29 * scale;
  const h = SHOE_HEIGHT * scale;
  const base = -OUTLINE_WIDTH / 2;
  const cx = x + direction * 3;
  return [
    path(
      `M${cx - w} ${base - 9}C${cx - w} ${-h * 0.72} ${cx - w * 0.62} ${-h} ${cx} ${-h}S${cx + w} ${-h * 0.72} ${cx + w} ${base - 9}Z`,
      colors.sneaker,
    ),
    line(`M${cx - 8 * scale} ${-h * 0.8}H${cx + 8 * scale}`, colors.sneakerTrim, 4),
    // White toe cap and sole.
    path(
      `M${cx - w * 0.74} ${base - 8}Q${cx} ${-h * 1.12} ${cx + w * 0.74} ${base - 8}Z`,
      colors.sneakerTrim,
    ),
    `<rect x="${cx - w - 2}" y="${base - 10}" width="${w * 2 + 4}" height="10" rx="5" fill="${colors.sneakerTrim}" ${INK}/>`,
  ].join('');
}

function drawSideShoe(x, length, scale, colors) {
  const h = SHOE_HEIGHT * scale;
  const base = -OUTLINE_WIDTH / 2;
  const heel = x - 23 * scale;
  const toe = x + 46 * scale * length;
  const ankle = x + 16 * scale;
  const sole = base - 8;
  return [
    path(
      `M${heel} ${sole}L${heel + 1} ${-h - 2}H${ankle}C${ankle + 6 * scale} ${-h * 0.72} ${toe} ${-h * 0.86} ${toe} ${sole}Z`,
      colors.sneaker,
    ),
    line(`M${heel + 9 * scale} ${sole - 7}H${ankle - 4 * scale}`, colors.sneakerShade, 6),
    path(
      `M${toe - 19 * scale} ${sole}Q${toe - 17 * scale} ${-h * 0.66} ${toe - 9 * scale} ${-h * 0.62}Q${toe} ${-h * 0.52} ${toe} ${sole}Z`,
      colors.sneakerTrim,
    ),
    line(
      `M${ankle - 3 * scale} ${-h * 0.84}l${7 * scale} ${4 * scale}M${ankle + 5 * scale} ${-h * 0.68}l${5 * scale} ${4 * scale}`,
      colors.sneakerTrim,
      4,
    ),
    `<rect x="${heel - 3}" y="${base - 10}" width="${toe - heel + 6}" height="10" rx="5" fill="${colors.sneakerTrim}" ${INK}/>`,
  ].join('');
}

/** The lowered hood, bunched up behind the head. */
function drawHood({ angle, body, colors, neckY, headX }) {
  const r = body.head;
  const shift = { front: 0, three_quarter: -r * 0.2, side_profile: -r * 0.44 }[angle];
  const rx = { front: r * 0.86, three_quarter: r * 0.76, side_profile: r * 0.54 }[angle];
  const cx = headX * 0.5 + shift;
  return (
    ellipse(cx, neckY - r * 0.1, rx, r * 0.36, colors.hoodieShade, INK) +
    ellipse(cx, neckY - r * 0.17, rx * 0.76, r * 0.22, colors.hoodieInside)
  );
}

function drawTorso({ angle, body, colors, shoulder, waist, hip, neckY, hipY, id }) {
  const neck = shoulder * 0.5;
  const height = hipY - neckY;
  const hem = 13;
  const shape =
    `M${-neck} ${neckY}Q${-shoulder} ${neckY} ${-shoulder} ${neckY + 28}` +
    `C${-waist} ${neckY + height * 0.5} ${-waist} ${neckY + height * 0.75} ${-hip} ${hipY}` +
    `H${hip}C${waist} ${neckY + height * 0.75} ${waist} ${neckY + height * 0.5} ${shoulder} ${neckY + 28}` +
    `Q${shoulder} ${neckY} ${neck} ${neckY}Z`;

  // Front details slide towards the viewing direction as the body turns.
  const front = { front: 0, three_quarter: waist * 0.3, side_profile: waist * 0.96 }[angle];
  const squeeze = { front: 1, three_quarter: 0.84, side_profile: 0.66 }[angle];
  const pocketTop = hipY - hem - Math.min(44, height * 0.4);
  const pocketBottom = hipY - hem + 4;
  const topHalf = waist * 0.42 * squeeze;
  const bottomHalf = waist * 0.72 * squeeze;
  const pocketMiddle = pocketTop + (pocketBottom - pocketTop) * 0.62;
  const pocket =
    `M${front - topHalf} ${pocketTop}H${front + topHalf}L${front + bottomHalf} ${pocketMiddle}` +
    `V${pocketBottom}H${front - bottomHalf}V${pocketMiddle}Z`;

  const stringGap = Math.min(15, neck * 0.55);
  const stringLength = Math.min(46, height * 0.36);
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
    ellipse(0, neckY + 2, shoulder * 0.86, 17, colors.hoodieShade),
    path(
      `M${-waist - 20} ${neckY + 10}H${-shoulder + 9}Q${-waist + 17} ${neckY + height * 0.6} ${-hip + 15} ${hipY}H${-waist - 20}Z`,
      colors.hoodieShade,
      '',
    ),
    path(pocket, colors.hoodie),
    `<rect x="${-waist - 20}" y="${hipY - hem}" width="${waist * 2 + 40}" height="${hem + 10}" fill="${colors.hoodieShade}" ${INK}/>`,
    '</g>',
    path(shape, 'none'),
    ...strings.map((x) => {
      const d = `M${x} ${neckY + 6}q${x < front ? -3 : 3} ${stringLength / 2} 0 ${stringLength}`;
      return limb(d, colors.drawstring, 4);
    }),
  ].join('');
}

function drawArms({ angle, body, colors, shoulder, waist, neckY, hipY }) {
  const width = body.armWidth;
  const shoulderY = neckY + width / 2 + 7;
  const handY = hipY + 1;
  const elbowY = (shoulderY + handY) / 2;
  const reach = Math.max(shoulder, waist);

  const arm = (x, elbowX, handX, thumb, color = colors.hoodie, y = handY) => {
    const wristY = y - width * 0.5;
    const d = `M${x} ${shoulderY}Q${elbowX} ${elbowY} ${handX} ${wristY}`;
    return (
      limb(d, color, width) +
      drawHand(handX, y + 2, width * 0.5 + 3, thumb) +
      // Cuff.
      limb(`M${handX - width * 0.36} ${wristY}H${handX + width * 0.36}`, colors.hoodieShade, 8)
    );
  };

  if (angle === 'front') {
    const x = shoulder - width / 2 + 2;
    const hand = reach + width * 0.42;
    return {
      behind: arm(-x, -hand - 5, -hand, -1) + arm(x, hand + 5, hand, 1),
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

/** A rounded mitten hand. `thumb` is 1 or -1, the side the thumb points to. */
function drawHand(x, y, r, thumb) {
  const thumbX = x + thumb * r * 0.62;
  return [
    ellipse(x, y + r * 0.2, r, r * 1.04, SKIN_SHADE, INK),
    ellipse(x + 1, y + r * 0.02, r - 4, r * 0.84, SKIN),
    line(
      `M${x - r * 0.3} ${y + r * 0.66}v${r * 0.34}M${x + r * 0.28} ${y + r * 0.66}v${r * 0.34}`,
      OUTLINE_COLOR,
      3,
    ),
    ellipse(
      thumbX, y + r * 0.05, r * 0.34, r * 0.56, SKIN,
      `${INK} transform="rotate(${-thumb * 24} ${thumbX} ${y})"`,
    ),
  ].join('');
}

function drawHead({ angle, body, headX: x, headY: y, id }) {
  const r = body.head;
  return [
    `<clipPath id="${id}-head"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath>`,
    `<g clip-path="url(#${id}-head)">`,
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${SKIN_SHADE}"/>`,
    `<circle cx="${x + r * 0.05}" cy="${y - r * 0.15}" r="${r * 1.01}" fill="${SKIN}"/>`,
    drawFace({ angle, body, x, y, r }),
    '</g>',
    `<circle cx="${x}" cy="${y}" r="${r}" fill="none" ${INK}/>`,
  ].join('');
}

function drawFace({ angle, body, x, y, r }) {
  // Each eye is [x offset, width factor]; offsets are fractions of the head radius.
  const { eyes, mouth } = {
    front: { eyes: [[-0.35, 1], [0.35, 1]], mouth: 0 },
    three_quarter: { eyes: [[0.04, 1], [0.64, 0.8]], mouth: 0.36 },
    side_profile: { eyes: [[0.56, 0.74]], mouth: 0.7 },
  }[angle];
  const eyeY = y + r * 0.1;
  const ry = r * 0.27 * body.eye;
  const parts = [];

  for (const [offset, factor] of eyes) {
    const ex = x + offset * r;
    const rx = r * 0.18 * body.eye * factor;
    parts.push(
      ellipse(ex, eyeY, rx, ry, OUTLINE_COLOR),
      // Violet reflection in the lower half, then the two highlights.
      ellipse(ex, eyeY + ry * 0.48, rx * 0.66, ry * 0.36, '#6B4BB8'),
      ellipse(ex - rx * 0.26, eyeY - ry * 0.4, rx * 0.42, ry * 0.3, '#FFFFFF'),
      ellipse(ex + rx * 0.34, eyeY + ry * 0.42, rx * 0.2, ry * 0.14, '#FFFFFF'),
    );

    // Brows slope gently down towards the outside of the face.
    const side = { front: Math.sign(offset), three_quarter: offset > 0.5 ? 1 : -1, side_profile: -1 }[angle];
    const half = r * 0.19 * factor;
    const browY = eyeY - ry - r * 0.17;
    const brow = `M${ex - half} ${browY + (side < 0 ? 4 : 0)}Q${ex} ${browY - r * 0.09} ${ex + half} ${browY + (side > 0 ? 4 : 0)}`;
    parts.push(
      body.browColor
        ? limb(brow, body.browColor, body.brow)
        : line(brow, OUTLINE_COLOR, body.brow),
    );

    if (body.wrinkles) {
      const outer = ex + side * (rx + 7);
      parts.push(
        line(`M${ex - rx * 0.8} ${eyeY + ry + 7}q${rx * 0.8} 6 ${rx * 1.6} 0`, '#A99FC4', 3),
        line(`M${outer} ${eyeY + 2}l${side * 7} -3M${outer} ${eyeY + 9}l${side * 7} 3`, '#A99FC4', 3),
      );
    }
    if (body.blush) {
      const cheek = ex + side * r * (angle === 'three_quarter' && side > 0 ? 0.12 : 0.18);
      parts.push(ellipse(cheek, eyeY + ry + r * 0.1, r * 0.13, r * 0.07, '#FFB3C7'));
    }
  }

  if (body.wrinkles) {
    const fx = x + { front: 0, three_quarter: 0.3, side_profile: 0.5 }[angle] * r;
    parts.push(
      line(`M${fx - 20} ${y - r * 0.6}q20 -7 40 0M${fx - 13} ${y - r * 0.73}q13 -5 26 0`, '#A99FC4', 3),
    );
  }

  const mx = x + mouth * r;
  const mw = r * (angle === 'side_profile' ? 0.1 : 0.14);
  parts.push(line(`M${mx - mw} ${y + r * 0.53}q${mw} ${r * 0.12} ${mw * 2} 0`, OUTLINE_COLOR, 5));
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
 * Returns { mesh, ready, setAngle, faceCamera, dispose }. All angles are drawn up
 * front: once `ready` resolves, setAngle() is instant, so exported frames depend only
 * on time. The mesh stays hidden until then.
 *
 * `resolution` is texture pixels per SVG pixel.
 */
export function createCharacter({
  character = DEFAULT_CHARACTER,
  preset = DEFAULT_PRESET,
  angle = DEFAULT_ANGLE,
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
  let current;
  let disposed = false;

  function setAngle(next) {
    if (!ANGLES.includes(next)) {
      throw new Error(`Unknown angle "${next}". Use one of: ${ANGLES.join(', ')}.`);
    }
    current = next;
    if (textures.has(next)) material.map = textures.get(next);
  }
  setAngle(angle);

  const ready = Promise.all(
    ANGLES.map(async (name) => {
      const svg = createCharacterSVG({ character, preset, angle: name });
      const texture = await createTexture(svg, bounds, resolution);
      if (disposed) texture.dispose();
      else textures.set(name, texture);
    }),
  ).then(() => {
    if (disposed) return;
    setAngle(current);
    material.needsUpdate = true; // The shader was possibly compiled without a map.
    mesh.visible = true;
  });

  const cameraPosition = new THREE.Vector3();
  const ownPosition = new THREE.Vector3();

  return {
    mesh,
    ready,
    setAngle,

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
