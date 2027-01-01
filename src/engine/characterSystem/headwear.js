import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blobGeometry, toonMaterial, toonMesh, tubeGeometry } from './toon.js';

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

/** A strand lying on the skull through a list of over() arguments. */
function lock(R, path, radius, lift = 0.035) {
  const points = path.map(([x, angle]) => over(x, angle).multiplyScalar(R + lift));
  return tubeGeometry(points, plump(radius), { samples: 30, sides: 14, reference: Z });
}

function spikes(R) {
  const rows = [
    { angle: 74, length: 0.2, radius: 0.12, xs: [-0.45, -0.15, 0.15, 0.45] },
    { angle: 99, length: 0.23, radius: 0.13, xs: [-0.6, -0.3, 0, 0.3, 0.6] },
    { angle: 126, length: 0.18, radius: 0.13, xs: [-0.5, -0.17, 0.17, 0.5] },
    { angle: 152, length: 0.12, radius: 0.12, xs: [-0.35, 0, 0.35] },
  ];
  return rows.flatMap(({ angle, length, radius, xs }) => xs.map((x) => {
    const root = over(x, angle);
    // Swept up and a little back.
    const tip = root.clone().add(vec(0, 0.3, -0.12)).normalize().multiplyScalar(R + length);
    const middle = root.clone().multiplyScalar(R + length * 0.45);
    return tubeGeometry([root.clone().multiplyScalar(R - 0.04), middle, tip], (t) => radius * (1 - t) ** 0.75 + 0.004, {
      samples: 16, sides: 14, reference: Z.clone().cross(root).lengthSq() > 0.3 ? Z : vec(1, 0, 0),
    });
  }));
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

/** A hair tie around a tail that starts at `position` and runs along `direction`. */
function tie(position, direction, radius) {
  const mesh = toonMesh(new THREE.TorusGeometry(radius, 0.024, 12, 28), toonMaterial('#FF5C8A'), {
    outline: 0.009, receiveShadow: false,
  });
  mesh.position.copy(position);
  mesh.quaternion.setFromUnitVectors(Z, direction.clone().normalize());
  return mesh;
}

/**
 * Each style gives its cap's `region`, the `parts` joined to it in the same color, and
 * `extras`: meshes of their own.
 */
export const HAIR_STYLES = {
  spiky: { region: SHORT, parts: (R) => spikes(R) },
  side_part: {
    region: SHORT,
    parts: (R) => [
      // Combed from the parting, on his left, across the forehead.
      lock(R, [[0.24, 70], [-0.1, 69], [-0.45, 67], [-0.76, 78]], 0.075),
      lock(R, [[0.22, 86], [-0.12, 84], [-0.5, 84], [-0.8, 96]], 0.08),
      lock(R, [[0.28, 70], [0.5, 71], [0.74, 82]], 0.055),
    ],
  },
  curly: { region: SHORT, parts: (R, region) => curls(R, region) },
  ponytail: {
    region: { ...SHORT, burn: 0 },
    parts: (R) => [
      lock(R, [[0.3, 70], [-0.05, 69], [-0.42, 68], [-0.74, 80]], 0.06),
      tubeGeometry(
        [vec(0, 0.25, -R + 0.05), vec(0, 0.29, -R - 0.14), vec(0, 0.1, -R - 0.27), vec(0, -0.16, -R - 0.25), vec(0, -0.36, -R - 0.17)],
        (t) => 0.02 + 0.1 * Math.sin(Math.PI * clamp(0.16 + t * 0.84, 0, 1)) ** 0.7,
        { samples: 36, sides: 16 },
      ),
    ],
    extras: (R) => [tie(vec(0, 0.275, -R - 0.065), vec(0, 0.15, -1), 0.068)],
  },
  pigtails: {
    region: { ...SHORT, burn: 0 },
    parts: (R) => [
      lock(R, [[0.02, 72], [0.34, 69], [0.72, 82]], 0.06),
      lock(R, [[-0.02, 72], [-0.34, 69], [-0.72, 82]], 0.06),
      ...[-1, 1].map((side) => tubeGeometry(
        // Behind his ears, out of the way of raised hands.
        [vec(side * 0.44, 0.16, -0.3), vec(side * 0.63, 0.2, -0.36), vec(side * 0.76, 0.06, -0.37), vec(side * 0.78, -0.2, -0.33)]
          .map((point) => point.multiplyScalar(R / 0.55)),
        (t) => 0.02 + 0.08 * Math.sin(Math.PI * clamp(0.18 + t * 0.82, 0, 1)) ** 0.7,
        { samples: 30, sides: 14, reference: Z },
      )),
    ],
    extras: () => [-1, 1].map((side) => tie(vec(side * 0.575, 0.19, -0.345), vec(side, 0.18, -0.3), 0.062)),
  },
  long_bob: {
    // Frames the face down to the collar, fuller towards the tips.
    region: { ...SHORT, side: 68, burn: -0.74, nape: -0.76, flare: 0.05 },
    parts: (R) => [
      lock(R, [[0.24, 70], [-0.1, 69], [-0.45, 67], [-0.78, 78]], 0.07),
      lock(R, [[0.28, 70], [0.52, 70], [0.78, 80]], 0.055),
    ],
  },
  bun: {
    region: { ...SHORT, burn: -0.02 },
    parts: (R) => [
      lock(R, [[0.02, 71], [0.36, 69], [0.74, 82]], 0.055),
      lock(R, [[-0.02, 71], [-0.36, 69], [-0.74, 82]], 0.055),
      ball(vec(0, 0.68, -0.74).normalize().multiplyScalar(R + 0.13), 0.17),
    ],
  },
  elder_sides: {
    region: { ...SHORT, side: 80, crown: 0.34, pole: 0, burn: -0.3, thickness: 0.06 },
    parts: (R) => [-1, 1].flatMap((side) => [
      ball(vec(side * 0.97, 0.12, -0.2).normalize().multiplyScalar(R), 0.11),
      ball(vec(side * 0.94, -0.08, -0.3).normalize().multiplyScalar(R), 0.11),
      ball(vec(side * 0.86, 0.14, -0.48).normalize().multiplyScalar(R), 0.11),
    ]),
  },
  /** Cut short enough to fit under a hat. */
  crop: { region: { ...SHORT, top: 64, thickness: 0.028 }, parts: () => [] },
};

function createHair(R, style, color) {
  if (!Object.hasOwn(HAIR_STYLES, style)) {
    throw new Error(`Unknown hair "${style}". Use one of: none, ${Object.keys(HAIR_STYLES).join(', ')}.`);
  }
  const { region, parts, extras } = HAIR_STYLES[style];
  const geometry = mergeGeometries([capGeometry(R, region), ...parts(R, region)]);
  const group = new THREE.Group();
  group.add(toonMesh(geometry, toonMaterial(color), { receiveShadow: false }));
  if (extras) group.add(...extras(R));
  return group;
}

/* ---------------------------------- Hats ---------------------------------- */

/** Hats sit on a circle around the head, tipped back to leave the brows free. */
const HAT_SIZE = degToRad(58); // From the circle's middle to its edge.
const HAT_TILT = degToRad(22);

const lathe = (points) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 64);

function createHat(R, style, color) {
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
    throw new Error(`Unknown hat "${style}". Use police_cap or delivery_cap.`);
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
    clearance = { curly: 0.13, elder_sides: 0.11 }[hair] ?? HAIR_STYLES[hair].region.thickness;
  }
  if (hat) group.add(createHat(R, hat, hatColor));
  if (glasses) group.add(createGlasses(R));
  return { group, clearance };
}
