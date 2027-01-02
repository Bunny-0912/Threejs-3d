import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blobGeometry, hairMaterial, toonMaterial, toonMesh, tubeGeometry } from './toon.js';

/*
 * Hair, hats and glasses. Everything is measured from the middle of the round head and
 * attached to it, so it follows every nod and turn.
 *
 * Hair starts as a cap grown out of the skull itself: its rim sinks into the skin, so it
 * can't float, and its hairline stays above the highest brows any expression draws
 * (about 57 degrees up from the front) and behind the cheeks.
 */

const { clamp, degToRad, lerp, smoothstep } = THREE.MathUtils;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const Z = vec(0, 0, 1);

const GOLD = '#FFC93C';

/** The only colors hair comes in. They have nothing to do with the outfit. */
export const HAIR_COLORS = {
  'Jet Black': '#1A1A1D',
  'Light Brown': '#7A5234',
  'Faded Elderly White': '#D6DAE2', // For elderly characters.
};

/** Every hat, with the color it has unless a preset says otherwise. */
export const HATS = { police_cap: '#22315C', delivery_cap: '#F28C1E' };

/**
 * Where hair grows. `top` and `side` are the hairline's angles away from the front, in
 * degrees. `burn` and `nape` are its lowest heights beside and behind the face, and
 * `crown` its highest, all from -1 to 1. `pole` is the cap's middle: degrees up from the
 * back of the head.
 */
const SHORT = { top: 60, side: 74, burn: -0.12, nape: -0.6, crown: 2, pole: 50, thickness: 0.045, flare: 0 };

function grows(direction, { top, side, burn, nape, crown }) {
  const angle = THREE.MathUtils.radToDeg(Math.acos(clamp(direction.z, -1, 1)));
  const up = direction.y / (Math.hypot(direction.x, direction.y) || 1);
  if (angle < lerp(side, top, smoothstep(up, 0.2, 1))) return false;
  return direction.y < crown && direction.y > lerp(burn, nape, smoothstep(-direction.z, -0.25, 0.5));
}

/** The hair cap: a shell over the region where hair grows, rounded off at its rim. */
function capGeometry(R, region) {
  const COLUMNS = 96;
  const ROWS = 26;
  const pole = degToRad(region.pole);
  const center = vec(0, Math.sin(pole), -Math.cos(pole));
  const across = vec(1, 0, 0);
  const down = vec().crossVectors(center, across);
  const direction = vec();
  const aim = (angle, around) => direction
    .copy(center).multiplyScalar(Math.cos(angle))
    .addScaledVector(across, Math.sin(angle) * Math.cos(around))
    .addScaledVector(down, Math.sin(angle) * Math.sin(around));

  // How far the hair reaches in every direction from its middle, with rounded corners.
  let reach = Array.from({ length: COLUMNS }, (_, j) => {
    const around = (j / COLUMNS) * Math.PI * 2;
    let angle = 0.05;
    while (angle < 3 && grows(aim(angle, around), region)) angle += 0.01;
    return angle;
  });
  for (let pass = 0; pass < 4; pass += 1) {
    reach = reach.map((value, j) => (reach.at(j - 1) + value * 2 + reach[(j + 1) % COLUMNS]) / 4);
  }

  const positions = [];
  const index = [];
  for (let i = 0; i <= ROWS; i += 1) {
    const t = 1 - (1 - i / ROWS) ** 1.7; // More rows near the rim.
    for (let j = 0; j < COLUMNS; j += 1) {
      aim(reach[j] * t, (j / COLUMNS) * Math.PI * 2);
      const thickness = region.thickness + region.flare * smoothstep(-direction.y, 0, 0.6);
      const radius = R - 0.012 + (thickness + 0.012) * Math.sqrt(1 - t ** 8);
      positions.push(direction.x * radius, direction.y * radius, direction.z * radius);
      if (i < ROWS) {
        const a = i * COLUMNS + j;
        const b = i * COLUMNS + ((j + 1) % COLUMNS);
        index.push(a, a + COLUMNS, b, b, a + COLUMNS, b + COLUMNS);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A direction `x` (-1 to 1) to his left and `angle` degrees from the front over the top. */
function over(x, angle) {
  const rest = Math.sqrt(1 - x * x);
  return vec(x, rest * Math.sin(degToRad(angle)), rest * Math.cos(degToRad(angle)));
}

function ball(center, radius) {
  const geometry = new THREE.SphereGeometry(radius, 20, 14);
  geometry.deleteAttribute('uv');
  return geometry.translate(center.x, center.y, center.z);
}

/** Thick in the middle with rounded ends. */
const plump = (radius) => (t) => radius * Math.sqrt(Math.max(0.01, Math.sin(Math.PI * t)));

/** Full at the root, ending in a point. */
const pointed = (radius) => (t) => radius * Math.min(1, 0.5 + t * 2) * (1 - t) ** 0.55;

/** Even all the way down, with rounded ends. */
const falling = (radius) => (t) => radius * Math.sqrt(clamp(Math.min(t / 0.12, (1 - t) / 0.3), 0.01, 1));

/** Where a tail is tied, as a part of its length. */
const KNOT = 0.12;
/** Narrow up to the knot, full below it, ending in a soft point. */
const tail = (radius) => (t) => lerp(0.055, radius, smoothstep(t, KNOT, 0.4)) * Math.sqrt(clamp((1 - t) / 0.45, 0.01, 1));

/** A strand lying on the skull through a list of over() arguments. */
function lock(R, path, radius, { lift = 0.035, shape = plump } = {}) {
  const points = path.map(([x, angle]) => over(x, angle).multiplyScalar(R + lift));
  return tubeGeometry(points, shape(radius), { samples: 30, sides: 14, reference: Z });
}

/** Points measured on the cast's head, which has a radius of 0.55. */
const onHead = (R, points) => points.map(([x, y, z]) => vec(x, y, z).multiplyScalar(R / 0.55));

const curveThrough = (points) => new THREE.CatmullRomCurve3(points, false, 'centripetal');

/** Pointed tufts in rows over the head. `sweep(x, i)` is the way each one leans. */
function spikes(R, rows, sweep) {
  return rows.flatMap(({ angle, length, radius, xs }) => xs.map((x, i) => {
    const root = over(x, angle);
    const tip = root.clone().add(sweep(x, i)).normalize().multiplyScalar(R + length);
    const middle = root.clone().multiplyScalar(R + length * 0.45);
    return tubeGeometry([root.clone().multiplyScalar(R - 0.04), middle, tip], (t) => radius * (1 - t) ** 0.75 + 0.004, {
      samples: 16, sides: 14, reference: Z.clone().cross(root).lengthSq() > 0.3 ? Z : vec(1, 0, 0),
    });
  }));
}

const SPIKY_ROWS = [
  { angle: 74, length: 0.2, radius: 0.12, xs: [-0.45, -0.15, 0.15, 0.45] },
  { angle: 99, length: 0.23, radius: 0.13, xs: [-0.6, -0.3, 0, 0.3, 0.6] },
  { angle: 126, length: 0.18, radius: 0.13, xs: [-0.5, -0.17, 0.17, 0.5] },
  { angle: 152, length: 0.12, radius: 0.12, xs: [-0.35, 0, 0.35] },
];
const MESSY_ROWS = [
  { angle: 98, length: 0.11, radius: 0.13, xs: [-0.55, -0.2, 0.15, 0.5] },
  { angle: 124, length: 0.12, radius: 0.13, xs: [-0.5, -0.15, 0.2, 0.55] },
  { angle: 152, length: 0.1, radius: 0.12, xs: [-0.35, 0, 0.35] },
];
/** Each strand of the fringe, from the crown to its tip above the brows. */
const FRINGE = [
  [[-0.5, 100], [-0.64, 86], [-0.74, 75]],
  [[-0.36, 100], [-0.44, 82], [-0.57, 67]],
  [[-0.18, 100], [-0.22, 81], [-0.35, 63]],
  [[0, 100], [0, 82], [-0.11, 65]],
  [[0.16, 100], [0.21, 81], [0.15, 62.5]],
  [[0.34, 100], [0.43, 82], [0.4, 66]],
  [[0.5, 100], [0.63, 86], [0.71, 74]],
];

/** Parted in the middle and combed to both sides. */
const centerParting = (R) => [-1, 1].map(
  (side) => lock(R, [[side * 0.02, 72], [side * 0.34, 69], [side * 0.72, 82]], 0.06),
);

/** Combed from a parting on his left. */
const sideParting = (R) => [
  lock(R, [[0.24, 70], [-0.1, 69], [-0.45, 67], [-0.78, 78]], 0.07),
  lock(R, [[0.28, 70], [0.52, 70], [0.78, 80]], 0.055),
];

/**
 * Loose hair: strands side by side from the back of the head down to the height `bottom`,
 * reaching `spread` degrees around each side.
 */
function curtain(R, { spread, count, bottom }) {
  return Array.from({ length: count }, (_, i) => {
    const around = degToRad(lerp(-spread, spread, i / (count - 1)));
    const end = bottom + 0.04 * (i % 2);
    const points = [[0.54, 0.05], [0.53, -0.25], [0.53, -0.5], [0.52, (end - 0.5) / 2], [0.47, end]]
      .map(([out, y]) => [out * Math.sin(around), y, -out * Math.cos(around)]);
    return tubeGeometry(onHead(R, points), falling(0.09), { samples: 30, sides: 14 });
  });
}

/** The bob's ends, curled under from cheek to cheek. */
function curledEnds(R) {
  const points = Array.from({ length: 13 }, (_, i) => {
    const around = degToRad(lerp(-105, 105, i / 12));
    return [0.415 * Math.sin(around), -0.43, -0.415 * Math.cos(around)];
  });
  return tubeGeometry(onHead(R, points), falling(0.09), { samples: 48, sides: 16, reference: vec(0, 1, 0) });
}

const ponytail = (R) => onHead(R, [
  [0, 0.366, -0.333], [0, 0.56, -0.52], [0, 0.56, -0.74], [0, 0.32, -0.9], [0, 0, -0.9], [0, -0.3, -0.8],
]);

/** Behind the ears, out of the way of raised hands. */
const pigtail = (R, side) => onHead(R, [
  [side * 0.4, 0.22, -0.26], [side * 0.6, 0.34, -0.32], [side * 0.78, 0.2, -0.36], [side * 0.82, -0.08, -0.34],
  [side * 0.76, -0.3, -0.3],
]);

/** From behind the ear, over the front of the shoulder and down the chest. */
const braid = (R, side) => curveThrough(onHead(R, [
  [side * 0.45, -0.13, -0.12], [side * 0.52, -0.36, 0.03], [side * 0.42, -0.56, 0.2], [side * 0.29, -0.7, 0.31],
  [side * 0.23, -0.82, 0.35], [side * 0.22, -1.04, 0.38],
]));

const BRAID_TIE = 0.88;

/** Plump lobes, left and right in turn, and a loose tuft below the tie. */
function braidGeometries(R, side) {
  const curve = braid(R, side);
  const LOBES = 14;
  const lobes = Array.from({ length: LOBES }, (_, i) => {
    const t = (i / (LOBES - 1)) * (BRAID_TIE - 0.04);
    const center = curve.getPointAt(t);
    const across = curve.getTangentAt(t).cross(vec(center.x, 0, center.z)).normalize();
    return ball(center.addScaledVector(across, i % 2 ? 0.028 : -0.028), lerp(0.072, 0.056, t));
  });
  const tuft = [BRAID_TIE - 0.03, 0.94, 1].map((t) => curve.getPointAt(t));
  return [...lobes, tubeGeometry(tuft, plump(0.055), { samples: 16, sides: 14 })];
}

function curls(R, region) {
  const geometries = [];
  const count = 96;
  // Keeps the curls' own width out of the face.
  const inner = { ...region, top: region.top + 11, side: region.side + 8, burn: 0.02, nape: -0.45 };
  for (let i = 0; i < count; i += 1) {
    // Golden angle: even spread without randomness.
    const y = 1 - (2 * i + 1) / count;
    const ring = Math.sqrt(1 - y * y);
    const direction = vec(Math.sin(i * 2.39996) * ring, y, Math.cos(i * 2.39996) * ring);
    if (grows(direction, inner)) geometries.push(ball(direction.multiplyScalar(R + 0.03), 0.105 + 0.006 * (i % 4)));
  }
  return geometries;
}

const BAND = '#FF5C8A';
const RIBBON = '#E0263C';

/** A hair tie around `curve` at `t`, from 0 to 1 along it. */
function tie(curve, t, radius, color = BAND) {
  const mesh = toonMesh(new THREE.TorusGeometry(radius, 0.024, 12, 28), toonMaterial(color), {
    outline: 0.009, receiveShadow: false,
  });
  mesh.position.copy(curve.getPointAt(t));
  mesh.quaternion.setFromUnitVectors(Z, curve.getTangentAt(t));
  return mesh;
}

/** A tie with a bow: two loops beside it and two ends hanging down behind the head. */
function bow(curve, t) {
  const knot = tie(curve, t, 0.065, RIBBON);
  const add = (geometry, [x, y], roll) => {
    const mesh = toonMesh(geometry, toonMaterial(RIBBON), { outline: 0.011, receiveShadow: false });
    mesh.position.set(x, y, 0);
    mesh.rotation.z = roll;
    knot.add(mesh);
  };
  // The ring lies across the tail, and its +y points down the back of the head.
  for (const side of [-1, 1]) {
    add(blobGeometry(0.14, 0.1, 0.045, {
      deform: (p) => { p.y *= lerp(0.3, 1, (side * p.x / 0.14 + 1) / 2); }, // Pinched at the knot.
    }), [side * 0.18, -0.02], side * -0.2);
    add(blobGeometry(0.036, 0.11, 0.02, { squareness: 0.3 }), [side * 0.085, 0.14], side * -0.35);
  }
  return knot;
}

const TOP_BUN = vec(0, 0.9, -0.43).normalize();

/**
 * Each style gives its cap's `region`, the `parts` joined to it in the same color, and
 * `extras`: meshes of their own. `clearance` is how far it stands out beside the ears,
 * if that is more than the cap's thickness.
 */
export const HAIR_STYLES = {
  spiky: {
    region: SHORT,
    parts: (R) => spikes(R, SPIKY_ROWS, () => vec(0, 0.3, -0.12)), // Swept up and a little back.
  },
  messy_fringe: {
    region: { ...SHORT, top: 66 },
    parts: (R) => [
      ...FRINGE.map((path) => lock(R, path, 0.085, { lift: 0.03, shape: pointed })),
      ...spikes(R, MESSY_ROWS, (x, i) => vec(i % 2 ? 0.32 : -0.28, 0.1, -0.15)),
    ],
  },
  side_part: {
    region: SHORT,
    parts: (R) => [
      // Combed from the parting, on his left, across the forehead.
      lock(R, [[0.24, 70], [-0.1, 69], [-0.45, 67], [-0.76, 78]], 0.075),
      lock(R, [[0.22, 86], [-0.12, 84], [-0.5, 84], [-0.8, 96]], 0.08),
      lock(R, [[0.28, 70], [0.5, 71], [0.74, 82]], 0.055),
    ],
  },
  curly: { region: SHORT, parts: (R, region) => curls(R, region), clearance: 0.13 },
  /** Cut short enough to fit under a hat. */
  short_crop: { region: { ...SHORT, top: 64, thickness: 0.028 }, parts: () => [] },
  elder_sides: {
    region: { ...SHORT, side: 80, crown: 0.34, pole: 0, burn: -0.3, thickness: 0.06 },
    parts: (R) => [-1, 1].flatMap((side) => [
      ball(vec(side * 0.97, 0.12, -0.2).normalize().multiplyScalar(R), 0.11),
      ball(vec(side * 0.94, -0.08, -0.3).normalize().multiplyScalar(R), 0.11),
      ball(vec(side * 0.86, 0.14, -0.48).normalize().multiplyScalar(R), 0.11),
    ]),
    clearance: 0.11,
  },

  ponytail: {
    region: { ...SHORT, burn: 0 },
    parts: (R) => [...sideParting(R), tubeGeometry(ponytail(R), tail(0.125), { samples: 40, sides: 16 })],
    extras: (R) => [tie(curveThrough(ponytail(R)), KNOT, 0.065)],
  },
  ribbon_ponytail: {
    region: { ...SHORT, burn: 0 },
    parts: (R) => [...centerParting(R), tubeGeometry(ponytail(R), tail(0.125), { samples: 40, sides: 16 })],
    extras: (R) => [bow(curveThrough(ponytail(R)), KNOT)],
  },
  pigtails: {
    region: { ...SHORT, burn: 0 },
    parts: (R) => [
      ...centerParting(R),
      ...[-1, 1].map((side) => tubeGeometry(pigtail(R, side), tail(0.1), { samples: 34, sides: 14, reference: Z })),
    ],
    extras: (R) => [-1, 1].map((side) => tie(curveThrough(pigtail(R, side)), KNOT, 0.062)),
  },
  half_up_bun: {
    region: { ...SHORT, side: 70, burn: -0.55, nape: -0.7 },
    parts: (R) => [
      ...curtain(R, { spread: 85, count: 11, bottom: -0.7 }),
      // Drawn up from the temples to the bun.
      ...[-1, 1].flatMap((side) => [
        lock(R, [[side * 0.05, 70], [side * 0.1, 88], [side * 0.05, 108]], 0.065),
        lock(R, [[side * 0.4, 70], [side * 0.34, 90], [side * 0.12, 110]], 0.065),
        lock(R, [[side * 0.76, 80], [side * 0.56, 97], [side * 0.16, 114]], 0.065),
      ]),
      ball(TOP_BUN.clone().multiplyScalar(R + 0.15), 0.16),
    ],
    extras: (R) => [tie(new THREE.LineCurve3(vec(0, 0, 0), TOP_BUN.clone().multiplyScalar(R + 0.07)), 1, 0.13)],
    clearance: 0.1,
  },
  braids: {
    region: { ...SHORT, burn: -0.35 },
    parts: (R) => [...centerParting(R), ...braidGeometries(R, -1), ...braidGeometries(R, 1)],
    extras: (R) => [-1, 1].map((side) => tie(braid(R, side), BRAID_TIE, 0.045)),
  },
  long_straight: {
    region: { ...SHORT, side: 70, burn: -0.55, nape: -0.7 },
    parts: (R) => [...sideParting(R), ...curtain(R, { spread: 60, count: 9, bottom: -1.08 })],
  },
  bob: {
    // Frames the face down to the collar, fuller towards the tips.
    region: { ...SHORT, side: 68, burn: -0.74, nape: -0.76, flare: 0.05 },
    parts: (R) => [...sideParting(R), curledEnds(R)],
  },
  bun: {
    region: { ...SHORT, burn: -0.02 },
    parts: (R) => [...centerParting(R), ball(vec(0, 0.68, -0.74).normalize().multiplyScalar(R + 0.13), 0.17)],
  },
};

function createHair(R, style, color) {
  if (!Object.hasOwn(HAIR_STYLES, style)) {
    throw new Error(`Unknown hair "${style}". Use one of: none, ${Object.keys(HAIR_STYLES).join(', ')}.`);
  }
  if (!Object.values(HAIR_COLORS).includes(color)) {
    throw new Error(`Unknown hair color "${color}". Use one of: ${Object.values(HAIR_COLORS).join(', ')}.`);
  }
  const { region, parts, extras } = HAIR_STYLES[style];
  const geometry = mergeGeometries([capGeometry(R, region), ...parts(R, region)]);
  const group = new THREE.Group();
  group.add(toonMesh(geometry, hairMaterial(color, { strands: style !== 'curly' }), { receiveShadow: false }));
  if (extras) group.add(...extras(R));
  return group;
}

/* ---------------------------------- Hats ---------------------------------- */

/** Hats sit on a circle around the head, tipped back to leave the brows free. */
const HAT_SIZE = degToRad(58); // From the circle's middle to its edge.
const HAT_TILT = degToRad(22);

const lathe = (points) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 64);

function createHat(R, style, color = HATS[style]) {
  const hat = new THREE.Group();
  hat.rotation.x = -HAT_TILT;
  const height = R * Math.cos(HAT_SIZE);
  hat.position.set(0, height * Math.cos(HAT_TILT), -height * Math.sin(HAT_TILT));
  const main = toonMaterial(color);
  const dark = toonMaterial('#23222B');
  const gold = toonMaterial(GOLD);
  const add = (geometry, material, [x, y, z] = [0, 0, 0], tilt = 0, outline = 0.015) => {
    const mesh = toonMesh(geometry, material, { outline, receiveShadow: false });
    mesh.position.set(x, y, z);
    mesh.rotation.x = tilt;
    hat.add(mesh);
  };
  // The back of the visor is inside the head.
  const visor = (material, length) => add(
    blobGeometry(0.4, 0.022, length, { squareness: 0.1 }), material, [0, 0.005, 0.46], 0.1,
  );

  if (style === 'police_cap') {
    add(lathe([[0.01, 0], [0.515, 0], [0.525, 0.02], [0.525, 0.09], [0.01, 0.09]]), dark);
    add(lathe([[0.01, 0.07], [0.51, 0.07], [0.62, 0.165], [0.635, 0.19], [0.61, 0.225], [0.5, 0.265], [0.3, 0.3], [0.001, 0.315]]), main, [0, 0, 0], -0.1);
    visor(dark, 0.25);
    add(blobGeometry(0.062, 0.075, 0.03, { squareness: 0.1 }), gold, [0, 0.18, 0.6], 0.5, 0.01);
    for (const side of [-1, 1]) add(blobGeometry(0.022, 0.022, 0.016), gold, [side * 0.37, 0.05, 0.375], 0, 0.008);
  } else if (style === 'delivery_cap') {
    const dome = [[0.01, 0], [0.525, 0]];
    for (let i = 0; i <= 14; i += 1) {
      const angle = (i / 14) * (Math.PI / 2);
      dome.push([Math.max(0.001, 0.53 * Math.cos(angle)), 0.01 + 0.35 * Math.sin(angle)]);
    }
    add(lathe(dome), main);
    visor(toonMaterial('#2F3B52'), 0.27);
    add(blobGeometry(0.035, 0.02, 0.035), toonMaterial('#2F3B52'), [0, 0.365, 0], 0, 0.01);
    add(blobGeometry(0.1, 0.065, 0.02, { squareness: 0.4 }), toonMaterial('#FFFFFF'), [0, 0.18, 0.462], -0.55, 0.009);
  } else {
    throw new Error(`Unknown hat "${style}". Use one of: ${Object.keys(HATS).join(', ')}.`);
  }
  return hat;
}

/* --------------------------------- Glasses -------------------------------- */

/** Round frames around the drawn eyes, just off the skin. */
function createGlasses(R) {
  const group = new THREE.Group();
  const material = toonMaterial('#4A3A5E');
  const add = (geometry) => {
    const mesh = toonMesh(geometry, material, { outline: 0.005, receiveShadow: false });
    group.add(mesh);
    return mesh;
  };
  const rim = 0.2;
  const turn = degToRad(24.3); // Where the face texture puts the eyes.
  const rise = degToRad(4.3);
  const height = Math.sin(rise) * (R + 0.015);
  for (const side of [-1, 1]) {
    const direction = vec(side * Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise));
    const ring = add(new THREE.TorusGeometry(rim, 0.012, 10, 48));
    ring.position.copy(direction).multiplyScalar(R + 0.015);
    ring.quaternion.setFromUnitVectors(Z, direction);
    const outer = ring.position.clone().add(vec(side * Math.cos(turn) * rim, 0, -Math.sin(turn) * rim));
    // The arms end over his ears, under the hair.
    add(tubeGeometry(
      [outer, vec(side * (R + 0.005), height, R * 0.36), vec(side * (R + 0.02), height, -0.02)],
      0.011,
      { samples: 18, reference: vec(0, 1, 0) },
    ));
  }
  const inner = Math.sin(turn) * (R + 0.015) - Math.cos(turn) * rim;
  add(tubeGeometry([vec(-inner, height, R + 0.04), vec(0, height + 0.02, R + 0.05), vec(inner, height, R + 0.04)], 0.011, {
    samples: 10, reference: vec(0, 1, 0),
  }));
  return group;
}

/**
 * Everything a preset wears on a head of radius `R`. `clearance` is how far it stands out
 * beside the ears, for things held against them.
 */
export function createHeadwear(R, { hair = 'none', hairColor, hat, hatColor, glasses }) {
  const group = new THREE.Group();
  let clearance = 0;
  if (hair !== 'none') {
    group.add(createHair(R, hair, hairColor));
    clearance = HAIR_STYLES[hair].clearance ?? HAIR_STYLES[hair].region.thickness;
  }
  if (hat) group.add(createHat(R, hat, hatColor));
  if (glasses) group.add(createGlasses(R));
  return { group, clearance };
}
