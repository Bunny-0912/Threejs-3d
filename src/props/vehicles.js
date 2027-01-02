import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { fromHips, hand, RIG } from '../engine/characterSystem/heroCharacter.js';
import { outlineMaterial, toonMaterial } from '../engine/characterSystem/toon.js';

/*
 * American vehicles for the toon characters.
 *
 * Everything here is measured as if a teen were 1.65 units tall, so 1 unit is about a
 * meter. The teen really is RIG.height tall on stage, and VEHICLE_SCALE makes up for it.
 * Vehicles face +z like the characters, with the driver's side at +x, and stand on y = 0.
 *
 *   const taxi = createVehicle('taxi', { color: '#FFC20E' });
 *   scene.add(taxi.object);
 *   driveVehicle(taxi, hero, time, yaw); // In update(time). Seats the hero and turns the wheels.
 */

const TEEN_HEIGHT = 1.65;
export const VEHICLE_SCALE = RIG.height / TEEN_HEIGHT;

const { clamp } = THREE.MathUtils;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = vec(0, 1, 0);
const SIDES = [-1, 1];
const TAU = Math.PI * 2;
const wave = (time, period) => Math.sin((time / period) * TAU);

const INK = { small: 0.01, car: 0.013, large: 0.021 };
const YELLOW = '#FFC20E';
const LAMP = '#FFF1B8';
const RED = '#E8453C';
const SILVER = '#C9CFDA';
const DARK = '#3A3346';
const GREY = '#8C90A3';

/* ------------------------------ Building blocks --------------------------- */

/** The same shape without split corners, so its outline has no cracks. */
function hullOf(geometry) {
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', geometry.attributes.position.clone());
  if (geometry.index) hull.setIndex(geometry.index.clone());
  const merged = mergeVertices(hull, 1e-4);
  merged.computeVertexNormals();
  return merged;
}

/** A closed shape from corners [z, y, radius]. */
function roundedShape(corners) {
  const shape = new THREE.Shape();
  corners.forEach(([z, y, radius = 0], i) => {
    const towards = ([otherZ, otherY]) => {
      const length = Math.hypot(otherZ - z, otherY - y) || 1;
      const cut = Math.min(radius, length * 0.45) / length;
      return [z + (otherZ - z) * cut, y + (otherY - y) * cut];
    };
    const start = towards(corners.at(i - 1));
    if (i === 0) shape.moveTo(...start);
    else shape.lineTo(...start);
    if (radius > 0) shape.quadraticCurveTo(z, y, ...towards(corners[(i + 1) % corners.length]));
  });
  return shape;
}

/** A side view, as corners [z, y, radius], made `width` wide with softened edges. */
function slabGeometry(corners, width, bevel) {
  const geometry = new THREE.ExtrudeGeometry(roundedShape(corners), {
    depth: width - 2 * bevel,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 6,
  });
  geometry.translate(0, 0, bevel - width / 2);
  geometry.rotateY(-Math.PI / 2); // The drawing's x becomes z.
  return geometry;
}

/** Everything a vehicle is built with. Parts are added to `shell` unless told otherwise. */
function createKit(color, ink) {
  const shell = new THREE.Group();
  const inkMaterial = outlineMaterial(ink);
  const thinInk = outlineMaterial(ink * 0.6);
  const paint = toonMaterial(color);
  const glass = new THREE.MeshBasicMaterial({
    color: '#CDEBFA', transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
  });
  const materials = new Map();
  const toon = (hex) => {
    if (!materials.has(hex)) materials.set(hex, toonMaterial(hex));
    return materials.get(hex);
  };
  const wheels = [];
  const tickers = [];

  /** `outline` is 1 for the normal ink, 0.6 for small parts and 0 for none. */
  function add(geometry, material, [x, y, z] = [0, 0, 0], { parent = shell, outline = 1, shadow = true } = {}) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    if (outline > 0) mesh.add(new THREE.Mesh(hullOf(geometry), outline < 1 ? thinInk : inkMaterial));
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  const kit = {
    shell, paint, glass, toon, wheels, tickers, add,

    box([w, h, d], at, material, { radius = 0.25, ...options } = {}) {
      return add(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * radius), material, at, options);
    },

    /** A side view stretched across the vehicle. */
    slab(corners, width, material, { x = 0, bevel = 0.03, ...options } = {}) {
      const geometry = slabGeometry(corners, width, bevel);
      const mesh = add(geometry, material, [x, 0, 0], options);
      mesh.geometry = toCreasedNormals(geometry, 0.6);
      return mesh;
    },

    ball([rx, ry, rz], at, material, options = {}) {
      const geometry = new THREE.SphereGeometry(1, 20, 14).scale(rx, ry, rz);
      return add(geometry, material, at, { outline: 0.6, ...options });
    },

    rod(from, to, radius, material, options = {}) {
      const along = to.clone().sub(from);
      const geometry = new THREE.CapsuleGeometry(radius, along.length(), 4, 12);
      const mesh = add(geometry, material, from.clone().lerp(to, 0.5).toArray(), { outline: 0.6, ...options });
      mesh.quaternion.setFromUnitVectors(UP, along.normalize());
      return mesh;
    },

    /** The same on both sides: build(side), where +1 is the driver's. */
    both(build) {
      SIDES.forEach(build);
    },

    /**
     * A car or truck wheel standing on the road. `steers` lets it follow the steering
     * wheel.
     */
    wheel(radius, width, x, z, { steers = false, hub = SILVER } = {}) {
      const mount = new THREE.Group();
      mount.position.set(x, radius, z);
      const spin = new THREE.Group();
      mount.add(spin);
      shell.add(mount);
      const disc = (r, w, material, outline) => add(
        new THREE.CylinderGeometry(r, r, w, 36).rotateZ(Math.PI / 2), material, [0, 0, 0], { parent: spin, outline },
      );
      disc(radius, width, toon('#2E2938'), 1);
      disc(radius * 0.64, width + 0.02, toon(hub), 0);
      const out = Math.sign(x) * (width / 2 + 0.012);
      for (let i = 0; i < 5; i += 1) {
        const hole = kit.ball([0.012, radius * 0.13, radius * 0.13], [
          out, Math.cos((i / 5) * TAU) * radius * 0.4, Math.sin((i / 5) * TAU) * radius * 0.4,
        ], toon(DARK), { parent: spin, outline: 0 });
        hole.castShadow = false;
      }
      kit.ball([0.03, radius * 0.16, radius * 0.16], [out, 0, 0], toon('#F2F4F8'), { parent: spin, outline: 0 });
      wheels.push({ mount, spin, radius, steers });
    },

    /** Both wheels of an axle, flush with the body's sides. */
    axle(z, radius, width, bodyWidth, options) {
      kit.both((side) => kit.wheel(radius, width, side * (bodyWidth / 2 - width / 2 - 0.015), z, options));
    },

    /** A bike wheel with spokes. */
    bikeWheel(radius, tire, z, { parent = shell, spokes = 4, hub = 0.04 } = {}) {
      const spin = new THREE.Group();
      spin.position.set(0, radius, z);
      parent.add(spin);
      add(new THREE.TorusGeometry(radius - tire, tire, 12, 40).rotateY(Math.PI / 2), toon('#2E2938'), [0, 0, 0], { parent: spin });
      for (let i = 0; i < spokes; i += 1) {
        const spoke = vec(0, Math.cos((i * Math.PI) / spokes), Math.sin((i * Math.PI) / spokes)).multiplyScalar(radius - tire * 1.5);
        kit.rod(spoke.clone().negate(), spoke, 0.007, toon(SILVER), { parent: spin });
      }
      kit.ball([hub * 1.3, hub, hub], [0, 0, 0], toon(SILVER), { parent: spin });
      wheels.push({ spin, radius });
    },

    /** Letters, facing `turn` radians around from the front. */
    sign(text, [width, height], at, turn, { ink: inked = DARK, back = null, parent = shell } = {}) {
      const canvas = document.createElement('canvas');
      canvas.height = 128;
      canvas.width = Math.round((128 * width) / height);
      const context = canvas.getContext('2d');
      if (back) {
        context.fillStyle = back;
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.fillStyle = inked;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = '900 104px Arial, Helvetica, sans-serif';
      context.translate(canvas.width / 2, canvas.height / 2 + 6);
      context.scale(Math.min(1, (canvas.width * 0.94) / context.measureText(text).width), 1);
      context.fillText(text, 0, 0);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      const material = new THREE.MeshBasicMaterial({ map, transparent: !back, toneMapped: false });
      const mesh = add(new THREE.PlaneGeometry(width, height), material, at, { parent, outline: 0, shadow: false });
      mesh.rotation.y = turn;
      return mesh;
    },

    /** The same letters on both sides, `x` from the middle. */
    sideSigns(text, size, x, y, z, options) {
      kit.both((side) => kit.sign(text, size, [side * x, y, z], (side * Math.PI) / 2, options));
    },

    /** A flat stripe or panel on both sides. */
    sidePanels([height, length], x, y, z, material) {
      kit.both((side) => kit.box([0.016, height, length], [side * x, y, z], material, { outline: 0 }));
    },

    /** A glowing lamp that flashes twice a second. `phase` 0.5 takes turns with 0. */
    beacon(at, size, color, phase, parent = shell) {
      const lit = new THREE.Color(color);
      const unlit = lit.clone().multiplyScalar(0.45);
      const lens = new THREE.MeshBasicMaterial({ color, toneMapped: false });
      add(new RoundedBoxGeometry(...size, 2, Math.min(...size) * 0.35), lens, at, { parent, outline: 0.6 });
      const glow = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false });
      const halos = [1, 1.7].map((spread) => {
        const reach = size.map((length) => length / 2 + 0.07 * spread);
        return add(new THREE.SphereGeometry(1, 20, 14).scale(...reach), glow, at, { parent, outline: 0, shadow: false });
      });
      tickers.push((time) => {
        const power = THREE.MathUtils.smoothstep(Math.sin((time * 2 + phase) * TAU), -0.25, 0.25);
        lens.color.lerpColors(unlit, lit, power);
        glow.opacity = 0.32 * power;
        for (const halo of halos) halo.visible = power > 0.02;
      });
    },

    lightbar(y, z, width, x = 0) {
      kit.box([width, 0.05, 0.2], [x, y + 0.025, z], toon(DARK));
      kit.beacon([x - width * 0.27, y + 0.105, z], [width * 0.42, 0.12, 0.17], '#FF2D3D', 0);
      kit.beacon([x + width * 0.27, y + 0.105, z], [width * 0.42, 0.12, 0.17], '#2D6BFF', 0.5);
      kit.box([width * 0.1, 0.11, 0.17], [x, y + 0.1, z], toon('#FFFFFF'), { outline: 0.6 });
    },
  };
  return kit;
}

/**
 * A body with a cabin one can look into, from its side view (positions are z and y):
 * `tail`, `split`, `cowl` and `nose` divide it into a solid back, a hollow cabin and a
 * solid front. `belt` is the bottom of the windows. The windshield goes from the cowl to
 * `topFront` and the rear window from `rearBase` to `topRear`. `rear` is the outline of
 * the back from the cabin to the tail, 'bed' for an open one or 'none'.
 * Returns where things are, for what is added later.
 */
function addBody(kit, {
  W, y0, belt, tail, split, cowl, nose, noseY, axles, r, gap = 0.05, tire = 0.22, floor,
  roofY = 0, roofT = 0.09, topFront, topRear, rearBase = split, pillars = [], rear, open = false,
  frontPaint = kit.paint, roofPaint = kit.paint, hub,
}) {
  const dark = kit.toon(DARK);
  // The underside from `from` to `to`, with an arch over each wheel.
  const underside = (from, to) => {
    const points = [[from, y0, 0.06]];
    const reach = r + gap;
    const low = Math.asin(clamp((y0 - r) / reach, -1, 1));
    for (const axle of axles) {
      if (axle < from || axle > to) continue;
      for (let i = 0; i <= 16; i += 1) {
        const angle = Math.PI - low + ((2 * low - Math.PI) * i) / 16;
        points.push([axle + reach * Math.cos(angle), r + reach * Math.sin(angle)]);
      }
    }
    return [...points, [to, y0, 0.06]];
  };

  kit.slab([...underside(cowl, nose), [nose, noseY, 0.12], [cowl, belt]], W, frontPaint);
  const sidePanels = (from, to, top) => kit.both((side) => kit.slab(
    [...underside(from, to), [to, top], [from, top]], 0.08, kit.paint, { x: side * (W / 2 - 0.04), bevel: 0.02 },
  ));
  sidePanels(split, cowl, belt);
  kit.box([W - 0.1, 0.06, cowl - split], [0, floor - 0.03, (cowl + split) / 2], dark, { outline: 0 });
  if (Array.isArray(rear)) kit.slab([...underside(tail, split), ...rear], W, kit.paint);
  else kit.box([W - 0.06, belt - y0, 0.07], [0, (belt + y0) / 2, split], kit.paint);
  if (rear === 'bed') {
    sidePanels(tail, split, belt);
    kit.box([W - 0.04, belt - y0 - 0.1, 0.07], [0, (belt + y0) / 2 + 0.05, tail + 0.035], kit.paint);
    kit.box([W - 0.12, 0.06, split - tail - 0.06], [0, y0 + 0.22, (split + tail) / 2], dark, { outline: 0 });
  }
  for (const axle of axles) {
    kit.axle(axle, r, tire, W, { steers: axle === Math.max(...axles), hub });
    kit.box([W - 2 * tire - 0.1, 0.16, 0.16], [0, r, axle], dark, { outline: 0 });
  }

  // The dashboard, just under the windshield.
  kit.box([W - 0.18, 0.15, 0.26], [0, belt - 0.07, cowl - 0.1], dark, { outline: 0.6 });

  const gx = W / 2 - 0.06;
  if (!open) {
    const top = roofY - roofT;
    kit.slab([
      [topRear - 0.05, top], [topFront + 0.05, top], [topFront, roofY, 0.1], [topRear, roofY, 0.1],
    ], 2 * gx + 0.09, roofPaint);
    const post = (side, fromZ, toZ, material = kit.paint) => kit.rod(
      vec(side * gx, belt - 0.02, fromZ), vec(side * gx, top + 0.02, toZ), 0.038, material,
    );
    const pane = (width, [z, y], [toZ, toY]) => {
      const mesh = kit.add(new THREE.PlaneGeometry(width, Math.hypot(toZ - z, toY - y)), kit.glass, [0, (y + toY) / 2, (z + toZ) / 2], {
        outline: 0, shadow: false,
      });
      mesh.rotation.x = Math.atan2(toZ - z, toY - y);
    };
    pane(2 * gx, [cowl - 0.02, belt], [topFront, top]);
    pane(2 * gx, [rearBase, belt], [topRear, top]);
    kit.both((side) => {
      post(side, cowl - 0.02, topFront);
      post(side, rearBase, topRear);
      for (const z of pillars) post(side, z, z);
      const window = new THREE.ShapeGeometry(roundedShape([[rearBase, belt], [cowl, belt], [topFront, top], [topRear, top]]));
      kit.add(window.rotateY(-Math.PI / 2), kit.glass, [side * gx, 0, 0], { outline: 0, shadow: false });
    });
  }
  return { side: W / 2 + 0.004, ceiling: open ? Infinity : roofY - roofT };
}

/** Lamps, grille, bumpers and a license plate on the ends of a body. */
function addEnds(kit, { W, nose, tail, lampY, tailY = lampY, bumperY, lamp = 0.1, grille = [0.8, 0.16], grilleY = lampY, bumper = SILVER, plate = true }) {
  const chrome = kit.toon(bumper);
  kit.box([W + 0.04, 0.15, 0.16], [0, bumperY, nose + 0.01], chrome);
  kit.box([W + 0.04, 0.15, 0.16], [0, bumperY, tail - 0.01], chrome);
  const [width, height] = grille;
  kit.box([width, height, 0.05], [0, grilleY, nose], kit.toon(DARK), { outline: 0.6 });
  for (const share of [-0.22, 0.22]) {
    kit.box([width * 0.94, height * 0.14, 0.03], [0, grilleY + share * height, nose + 0.025], kit.toon(SILVER), { outline: 0 });
  }
  kit.both((side) => {
    kit.ball([lamp, lamp, 0.05], [side * (W / 2 - lamp - 0.1), lampY, nose], kit.toon(LAMP));
    kit.box([0.06, 0.06, 0.04], [side * (W / 2 - 0.06), lampY - lamp - 0.05, nose], kit.toon('#FF9F1C'), { outline: 0.6 });
    kit.box([0.14, 0.18, 0.05], [side * (W / 2 - 0.15), tailY, tail], kit.toon(RED), { outline: 0.6 });
  });
  if (plate) {
    kit.sign('USA 1776', [0.34, 0.15], [0, bumperY, nose + 0.1], 0, { ink: '#1D3F8F', back: '#FFFFFF' });
    kit.sign('USA 1776', [0.34, 0.15], [0, bumperY, tail - 0.1], Math.PI, { ink: '#1D3F8F', back: '#FFFFFF' });
  }
}

/** Gaps and a handle for each door, [from, to] along z, and the mirrors. */
function addDoors(kit, { side, y0, belt, doors, mirror, skip = () => false }) {
  const dark = kit.toon(DARK);
  const height = belt - y0 - 0.1;
  for (const [from, to] of doors) {
    kit.both((which) => {
      if (skip(which, from)) return;
      for (const z of [from, to]) {
        kit.box([0.014, height, 0.014], [which * side, y0 + 0.06 + height / 2, z], dark, { outline: 0 });
      }
      kit.box([0.05, 0.035, 0.14], [which * (side + 0.01), belt - 0.12, from + 0.14], kit.toon(SILVER), { outline: 0.6 });
    });
  }
  kit.both((which) => {
    kit.ball([0.07, 0.085, 0.05], [which * (side + 0.08), belt + 0.1, mirror], kit.paint);
    kit.box([0.1, 0.03, 0.03], [which * (side + 0.02), belt + 0.06, mirror], dark, { outline: 0 });
  });
}

/** A bench across the cabin. `height` is its seat's. */
function addBench(kit, z, width, height, { x = 0, back = 0.5, color = '#6B5A80' } = {}) {
  kit.box([width, 0.16, 0.42], [x, height - 0.08, z], kit.toon(color));
  kit.box([width, back, 0.1], [x, height + back / 2 - 0.05, z - 0.24], kit.toon(color));
}

/* -------------------------------- The vehicles ---------------------------- */

const CAR = {
  W: 1.86, y0: 0.19, belt: 0.82, tail: -2.1, split: -0.93, cowl: 0.95, nose: 2.15, noseY: 0.72,
  axles: [-1.35, 1.42], r: 0.3, floor: 0.16,
};

/** The sedan, which the taxi and the police car share. */
function buildSedan(kit, { doorPaint = null, stretch = 0, pillars = [-0.42] } = {}) {
  const split = CAR.split - stretch;
  const tail = CAR.tail - stretch;
  const body = {
    ...CAR, split, tail, axles: [-1.35 - stretch, 1.42],
    roofY: 1.68, topFront: 0.52, topRear: -0.95 - stretch, rearBase: -1.45 - stretch, pillars,
    rear: [[split, 0.82], [-1.48 - stretch, 0.82, 0.05], [tail, 0.78, 0.12]],
  };
  const { side, ceiling } = addBody(kit, body);
  if (doorPaint) kit.sidePanels([CAR.belt - CAR.y0 - 0.08, 1.8], side, (CAR.belt + CAR.y0) / 2 + 0.01, 0.01, doorPaint);
  addEnds(kit, { W: CAR.W, nose: CAR.nose, tail, lampY: 0.57, tailY: 0.62, bumperY: 0.32 });
  const doors = stretch ? [[split + 0.1, split + 1.05], [0.02, 0.9]] : [[-0.88, -0.02], [0.02, 0.9]];
  addDoors(kit, { side: side + (doorPaint ? 0.008 : 0), y0: CAR.y0, belt: CAR.belt, doors, mirror: 0.78 });
  addBench(kit, split + 0.3, 1.5, 0.5);
  return {
    side,
    roofY: body.roofY,
    driver: { x: 0.42, floor: CAR.floor, ceiling, wheel: { y: 0.84, z: 0.38, radius: 0.15, tilt: 0.35 }, arms: 0.6 },
  };
}

function buildSUV(kit) {
  const body = {
    W: 1.94, y0: 0.25, belt: 0.9, tail: -2.2, split: -0.98, cowl: 1.15, nose: 2.35, noseY: 0.86,
    axles: [-1.55, 1.66], r: 0.36, floor: 0.2, tire: 0.25,
    roofY: 1.75, topFront: 0.74, topRear: -1.95, rearBase: -2.1, pillars: [-0.3, -1.2],
    rear: [[-0.98, 0.9], [-2.2, 0.9, 0.06]],
  };
  const { side, ceiling } = addBody(kit, body);
  addEnds(kit, { ...body, lampY: 0.68, bumperY: 0.4, grille: [0.9, 0.24], bumper: GREY });
  addDoors(kit, { side, y0: body.y0, belt: body.belt, doors: [[-0.92, 0], [0.06, 1.1]], mirror: 0.95 });
  addBench(kit, -0.7, 1.6, 0.56);
  kit.both((which) => {
    kit.rod(vec(which * 0.74, 1.8, -1.7), vec(which * 0.74, 1.8, 0.5), 0.025, kit.toon(DARK));
    kit.box([0.1, 0.05, 1.9], [which * (side + 0.02), 0.25, 0.05], kit.toon(DARK), { outline: 0.6 }); // Running board.
  });
  return { driver: { x: 0.44, floor: 0.2, ceiling, wheel: { y: 0.92, z: 0.58, radius: 0.15, tilt: 0.35 }, arms: 0.6 } };
}

function buildPickup(kit) {
  const body = {
    W: 1.95, y0: 0.27, belt: 0.9, tail: -2.6, split: -0.6, cowl: 1.15, nose: 2.45, noseY: 0.86,
    axles: [-1.65, 1.76], r: 0.36, floor: 0.2, tire: 0.25,
    roofY: 1.75, topFront: 0.74, topRear: -0.5, rearBase: -0.58, rear: 'bed',
  };
  const { side, ceiling } = addBody(kit, body);
  addEnds(kit, { ...body, lampY: 0.68, bumperY: 0.42, grille: [1, 0.26] });
  addDoors(kit, { side, y0: body.y0, belt: body.belt, doors: [[-0.5, 1.08]], mirror: 0.95 });
  kit.both((which) => {
    kit.box([0.3, 0.3, 0.94], [which * 0.74, 0.66, -1.65], kit.toon(DARK), { outline: 0 }); // Wheel wells.
    kit.box([0.12, 0.05, 1.96], [which * 0.92, 0.92, -1.6], kit.toon(DARK), { outline: 0.6 }); // Bed rails.
  });
  kit.sign('PICKUP', [0.9, 0.2], [0, 0.72, body.tail - 0.008], Math.PI, { ink: '#FFFFFF' });
  // Something to haul.
  kit.box([0.62, 0.42, 0.62], [0.24, 0.74, -1.2], kit.toon('#D9A066'));
  kit.box([0.46, 0.32, 0.46], [-0.32, 0.69, -1.95], kit.toon('#C98B54'));
  return { driver: { x: 0.44, floor: 0.2, ceiling, wheel: { y: 0.92, z: 0.58, radius: 0.15, tilt: 0.35 }, arms: 0.6 } };
}

/** Open, so that big toon heads have room under a roof line this low. */
function buildSportsCar(kit) {
  const body = {
    W: 1.86, y0: 0.14, belt: 0.74, tail: -2, split: -0.62, cowl: 0.92, nose: 2.15, noseY: 0.67,
    axles: [-1.32, 1.42], r: 0.29, gap: 0.035, floor: 0.12, tire: 0.27, open: true,
    rear: [[-0.62, 0.74], [-1.3, 0.78, 0.2], [-2, 0.74, 0.1]],
  };
  const { side } = addBody(kit, body);
  addEnds(kit, { ...body, lampY: 0.5, tailY: 0.6, bumperY: 0.24, lamp: 0.085, grille: [0.7, 0.12], grilleY: 0.42, bumper: DARK });
  addDoors(kit, { side, y0: body.y0, belt: body.belt, doors: [[-0.4, 0.86]], mirror: 0.72 });
  for (const x of [-0.16, 0.16]) kit.slab([[0.96, 0.742], [2.1, 0.68], [2.1, 0.7], [0.96, 0.765]], 0.16, kit.toon('#FFFFFF'), { x, bevel: 0.003, outline: 0 });
  // Windshield and its frame.
  const [low, high] = [vec(0, 0.74, 0.88), vec(0, 1.16, 0.62)];
  const at = (x, point) => point.clone().setX(x);
  kit.both((which) => kit.rod(at(which * 0.84, low), at(which * 0.78, high), 0.028, kit.toon(DARK)));
  kit.rod(at(-0.78, high), at(0.78, high), 0.028, kit.toon(DARK));
  const screen = kit.add(new THREE.PlaneGeometry(1.6, low.distanceTo(high)), kit.glass, low.clone().lerp(high, 0.5).toArray(), { outline: 0, shadow: false });
  screen.rotation.x = Math.atan2(high.z - low.z, high.y - low.y);
  // Roll hoops and a spoiler.
  for (const x of [-0.42, 0.42]) {
    kit.both((which) => kit.rod(vec(x + which * 0.24, 0.72, -0.6), vec(x + which * 0.2, 1.42, -0.6), 0.032, kit.toon(SILVER)));
    kit.rod(vec(x - 0.2, 1.42, -0.6), vec(x + 0.2, 1.42, -0.6), 0.032, kit.toon(SILVER));
  }
  kit.both((which) => kit.box([0.06, 0.24, 0.12], [which * 0.6, 0.86, -1.82], kit.toon(DARK)));
  kit.box([1.7, 0.05, 0.3], [0, 0.99, -1.85], kit.paint);
  kit.both((which) => kit.rod(vec(which * 0.45, 0.24, -2.08), vec(which * 0.45, 0.24, -1.95), 0.05, kit.toon(SILVER)));
  return { driver: { x: 0.42, floor: 0.12, ceiling: Infinity, wheel: { y: 0.77, z: 0.36, radius: 0.15, tilt: 0.35 }, arms: 0.6 } };
}

function buildLimousine(kit) {
  const { side, driver } = buildSedan(kit, { stretch: 2.5, pillars: [-0.42, -0.5, -1.4, -2.3] });
  addBench(kit, -2.1, 1.5, 0.5, { color: '#A33B4A' });
  kit.sidePanels([0.035, 5], side, 0.5, -1.25, kit.toon(SILVER));
  kit.both((which) => { // Little flags, as on a state car.
    kit.rod(vec(which * 0.78, 0.72, 1.98), vec(which * 0.78, 1.08, 1.98), 0.012, kit.toon(SILVER));
    kit.box([0.014, 0.15, 0.24], [which * 0.78, 1, 1.85], kit.toon(which > 0 ? '#3D5FC4' : RED), { outline: 0.6 });
  });
  return { driver };
}

function buildPoliceCar(kit) {
  const { side, roofY, driver } = buildSedan(kit, { doorPaint: kit.toon('#FFFFFF') });
  kit.lightbar(roofY, -0.15, 1.2);
  kit.sideSigns('POLICE', [1.05, 0.25], side + 0.014, 0.56, 0);
  kit.sign('POLICE', [0.8, 0.14], [0, 0.69, CAR.tail - 0.01], Math.PI, { ink: '#FFFFFF' });
  kit.both((which) => kit.rod(vec(which * 0.3, 0.25, 2.3), vec(which * 0.3, 0.7, 2.27), 0.035, kit.toon(DARK)));
  for (const y of [0.45, 0.66]) kit.rod(vec(-0.5, y, 2.29), vec(0.5, y, 2.29), 0.03, kit.toon(DARK));
  return { driver };
}

function buildTaxi(kit) {
  const { side, roofY, driver } = buildSedan(kit);
  kit.box([0.72, 0.06, 0.24], [0, roofY + 0.03, -0.15], kit.toon(DARK));
  kit.box([0.66, 0.22, 0.2], [0, roofY + 0.16, -0.15], kit.toon('#FFFFFF'));
  for (const [z, turn] of [[-0.045, 0], [-0.255, Math.PI]]) kit.sign('TAXI', [0.58, 0.18], [0, roofY + 0.16, z], turn);
  // A checkered stripe.
  for (let i = 0; i < 20; i += 1) {
    kit.sidePanels([0.05, 0.088], side, 0.6 + (i % 2 ? 0.025 : -0.025), -0.84 + i * 0.088, kit.toon(DARK));
  }
  kit.sideSigns('TAXI', [0.5, 0.18], side + 0.006, 0.42, 0.45);
  return { driver };
}

function buildAmbulance(kit) {
  const body = {
    W: 2.05, y0: 0.35, belt: 1.12, tail: -2.6, split: 0.12, cowl: 1.6, nose: 2.55, noseY: 1.0,
    axles: [-1.55, 2.08], r: 0.38, gap: 0.05, floor: 0.54, tire: 0.26,
    roofY: 2.38, roofT: 0.1, topFront: 1.34, topRear: 0.12, pillars: [],
    rear: [[0.12, 2.68, 0.06], [-2.6, 2.68, 0.1]],
  };
  const { side, ceiling } = addBody(kit, body);
  const red = kit.toon(RED);
  addEnds(kit, { ...body, lampY: 0.78, bumperY: 0.48, grille: [0.9, 0.22] });
  addDoors(kit, { side, y0: body.y0, belt: body.belt, doors: [[0.2, 1.52]], mirror: 1.42 });
  kit.sidePanels([0.2, 2.6], side, 1.22, -1.24, red);
  kit.sidePanels([0.16, 1.4], side, 0.92, 0.86, red);
  kit.sideSigns('AMBULANCE', [1.7, 0.3], side + 0.006, 1.62, -1.1);
  kit.both((which) => { // A red cross.
    kit.box([0.016, 0.42, 0.14], [which * side, 2.14, -1.1], red, { outline: 0 });
    kit.box([0.018, 0.14, 0.42], [which * side, 2.14, -1.1], red, { outline: 0 });
    kit.box([0.62, 1.7, 0.02], [which * 0.36, 1.5, body.tail], kit.toon('#F1F4FA'), { outline: 0.6 }); // Rear doors.
    kit.box([0.4, 0.4, 0.03], [which * 0.36, 1.95, body.tail - 0.01], kit.toon('#8FC4E0'), { outline: 0.6 });
  });
  kit.sign('AMBULANCE', [1.2, 0.17], [0, 1.06, 2.3], 0, { ink: RED }).rotation.x = -1.44; // On the hood.
  kit.lightbar(body.roofY, 0.85, 1.5);
  kit.both((which) => {
    kit.beacon([which * 0.8, 2.58, body.tail - 0.02], [0.2, 0.1, 0.06], which > 0 ? '#2D6BFF' : '#FF2D3D', which > 0 ? 0.5 : 0);
  });
  return { driver: { x: 0.48, floor: 0.54, ceiling, wheel: { y: 1.2, z: 1.04, radius: 0.17, tilt: 0.6 } } };
}

function buildDeliveryVan(kit) {
  const body = {
    W: 2.05, y0: 0.35, belt: 1.12, tail: -2.6, split: 0.2, cowl: 1.72, nose: 2.65, noseY: 1.0,
    axles: [-1.5, 2.17], r: 0.38, gap: 0.05, floor: 0.54, tire: 0.26,
    roofY: 2.62, roofT: 0.26, topFront: 1.5, topRear: 0.2,
    rear: [[0.2, 2.62], [-2.6, 2.62, 0.14]],
  };
  const { side, ceiling } = addBody(kit, body);
  const gold = kit.toon(YELLOW);
  addEnds(kit, { ...body, lampY: 0.78, bumperY: 0.48, grille: [0.8, 0.2], bumper: DARK });
  addDoors(kit, { side, y0: body.y0, belt: body.belt, doors: [[0.3, 1.64]], mirror: 1.56 });
  kit.sidePanels([0.1, 2.7], side, 1.18, -1.2, gold);
  kit.sideSigns('EXPRESS', [1.7, 0.4], side + 0.006, 1.86, -1.2, { ink: '#FFFFFF' });
  kit.sideSigns('DELIVERY', [1.2, 0.2], side + 0.006, 1.46, -1.2, { ink: YELLOW });
  kit.box([1.5, 1.8, 0.03], [0, 1.5, body.tail], kit.toon('#E7E2DA'), { outline: 0.6 }); // Roller door.
  for (let i = 0; i < 5; i += 1) kit.box([1.46, 0.02, 0.02], [0, 0.9 + i * 0.3, body.tail - 0.02], kit.toon(GREY), { outline: 0 });
  return { driver: { x: 0.48, floor: 0.54, ceiling, wheel: { y: 1.2, z: 1.16, radius: 0.17, tilt: 0.6 } } };
}

function buildFireTruck(kit) {
  const body = {
    W: 2.25, y0: 0.42, belt: 1.3, tail: -3.6, split: 1.0, cowl: 3.4, nose: 3.6, noseY: 1.28,
    axles: [-2.1, 1.72], r: 0.48, gap: 0.05, floor: 0.72, tire: 0.3,
    roofY: 2.62, roofT: 0.12, topFront: 3.34, topRear: 1.0, pillars: [2.05], roofPaint: kit.toon('#FFFFFF'),
    rear: [[1.0, 2.34, 0.05], [-3.6, 2.34, 0.08]],
  };
  const { side, ceiling } = addBody(kit, body);
  const silver = kit.toon(SILVER);
  addEnds(kit, { ...body, lampY: 0.86, bumperY: 0.55, lamp: 0.12, grille: [1, 0.34] });
  addDoors(kit, { side, y0: 0.85, belt: body.belt, doors: [[2.3, 3.3]], mirror: 3.28 });
  kit.sidePanels([0.12, 4.5], side, 1.24, -1.3, kit.toon('#FFFFFF'));
  kit.sidePanels([0.04, 4.5], side + 0.006, 1.24, -1.3, kit.toon(YELLOW));
  for (const z of [-3, -1.15, -0.1]) { // Equipment behind roller shutters, and the pump panel.
    kit.sidePanels([0.72, 0.9], side, 1.78, z, silver);
    for (let i = 0; i < 4; i += 1) kit.sidePanels([0.016, 0.88], side + 0.006, 1.54 + i * 0.16, z, kit.toon(GREY));
  }
  kit.sideSigns('FIRE', [0.9, 0.34], side + 0.006, 0.86, 0.3, { ink: '#FFFFFF' });
  kit.sideSigns('911', [0.5, 0.26], side + 0.006, 0.95, 2.8, { ink: '#FFFFFF' });
  kit.both((which) => {
    for (const [i, color] of ['#FF9F1C', '#4D96FF', '#5BC47A'].entries()) {
      kit.ball([0.03, 0.06, 0.06], [which * side, 1.02, -0.75 - i * 0.2], kit.toon(color));
    }
  });
  // The ladder rests on two stands, clear of the cab's roof.
  const [back, front] = [-3.5, 2.3];
  const ladderY = 2.86;
  for (const z of [-2.8, 0.5]) kit.box([0.8, ladderY - 2.3, 0.14], [0, (ladderY + 2.3) / 2 - 0.04, z], kit.toon(DARK));
  kit.both((which) => kit.box([0.07, 0.12, front - back], [which * 0.34, ladderY, (front + back) / 2], silver));
  for (let z = back + 0.2; z < front; z += 0.34) kit.rod(vec(-0.34, ladderY, z), vec(0.34, ladderY, z), 0.026, silver);
  kit.lightbar(body.roofY, 2.85, 1.7);
  kit.both((which) => kit.beacon(
    [which * 0.98, 2.42, body.tail + 0.15], [0.14, 0.14, 0.14], which > 0 ? '#2D6BFF' : '#FF2D3D', which > 0 ? 0.5 : 0,
  ));
  return { driver: { x: 0.58, floor: 0.72, ceiling, wheel: { y: 1.38, z: 2.84, radius: 0.19, tilt: 0.85 } } };
}

/** What both buses share: rows of benches with an aisle between them. */
function addBusSeats(kit, from, to, floor, color) {
  for (let z = from; z <= to; z += 0.85) for (const x of [-0.62, 0.62]) addBench(kit, z, 0.78, floor + 0.42, { x, back: 0.62, color });
}

function buildSchoolBus(kit) {
  const body = {
    W: 2.25, y0: 0.42, belt: 1.3, tail: -3.8, split: -3.3, cowl: 2.4, nose: 3.65, noseY: 1.12,
    axles: [-2.1, 3.02], r: 0.45, gap: 0.05, floor: 0.72, tire: 0.28,
    roofY: 2.95, roofT: 0.45, topFront: 2.28, topRear: -3.7, rearBase: -3.76,
    pillars: [1.3, 0.5, -0.3, -1.1, -1.9, -2.7], rear: [[-3.3, 1.3], [-3.8, 1.3, 0.04]],
  };
  const { side, ceiling } = addBody(kit, body);
  const black = kit.toon(DARK);
  addEnds(kit, { ...body, lampY: 0.88, tailY: 1.05, bumperY: 0.55, lamp: 0.12, grille: [0.9, 0.4], bumper: DARK });
  addDoors(kit, { side, y0: body.y0, belt: body.belt, doors: [], mirror: 2.3 });
  for (const y of [0.72, 1.2]) kit.sidePanels([0.055, 6.1], side, y, -0.7, black);
  kit.sideSigns('SCHOOL BUS', [2.6, 0.27], side - 0.01, 2.72, -0.7);
  kit.sign('SCHOOL BUS', [1.5, 0.22], [0, 2.72, 2.345], 0);
  kit.sign('SCHOOL BUS', [1.5, 0.22], [0, 2.72, -3.765], Math.PI);
  kit.both((which) => { // Warning lamps at the top corners.
    for (const [x, color] of [[0.94, RED], [0.82, '#FF9F1C']]) {
      kit.ball([0.055, 0.055, 0.03], [which * x, 2.74, 2.33], kit.toon(color));
      kit.ball([0.055, 0.055, 0.03], [which * x, 2.74, -3.73], kit.toon(color));
    }
    kit.rod(vec(which * 0.95, 1.1, 3.35), vec(which * 1.05, 1.42, 3.45), 0.02, black);
    kit.ball([0.09, 0.12, 0.05], [which * 1.05, 1.46, 3.46], black);
  });
  // The folding door is on the curb's side, and the stop sign on the driver's.
  kit.box([0.03, 1.7, 0.8], [-side - 0.01, 1.42, 1.85], black, { outline: 0.6 });
  for (const z of [1.66, 2.04]) kit.box([0.03, 1.5, 0.3], [-side - 0.025, 1.42, z], kit.toon('#8FC4E0'), { outline: 0 });
  const stop = new THREE.CylinderGeometry(0.24, 0.24, 0.03, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2);
  kit.add(stop, kit.toon(RED), [side + 0.3, 1.02, 0.9], { outline: 0.6 });
  kit.box([0.14, 0.05, 0.04], [side + 0.04, 1.02, 0.9], black, { outline: 0 });
  for (const [z, turn] of [[0.92, 0], [0.88, Math.PI]]) kit.sign('STOP', [0.38, 0.15], [side + 0.3, 1.02, z], turn, { ink: '#FFFFFF' });
  addBusSeats(kit, -2.8, 0.7, body.floor, '#3F7D5A');
  return { driver: { x: 0.58, floor: 0.72, ceiling, wheel: { y: 1.38, z: 1.86, radius: 0.19, tilt: 0.85 } } };
}

function buildCityBus(kit) {
  const body = {
    W: 2.3, y0: 0.28, belt: 1.12, tail: -4, split: -3.4, cowl: 3.8, nose: 4, noseY: 1.1,
    axles: [-2.3, 1.95], r: 0.42, gap: 0.05, floor: 0.54, tire: 0.28,
    roofY: 2.85, roofT: 0.45, topFront: 3.76, topRear: -3.9, rearBase: -3.95,
    pillars: [2.5, 1.2, 0, -1.2, -2.4, -3.4], rear: [[-3.4, 1.12], [-4, 1.12, 0.05]], roofPaint: kit.toon('#F4F6FA'),
  };
  const { side, ceiling } = addBody(kit, body);
  const black = kit.toon(DARK);
  addEnds(kit, { ...body, lampY: 0.72, tailY: 0.85, bumperY: 0.42, lamp: 0.11, grille: [0.9, 0.12], bumper: DARK });
  addDoors(kit, { side, y0: body.y0, belt: body.belt, doors: [], mirror: 3.78 });
  kit.sidePanels([0.14, 7.3], side, 1.0, 0.1, kit.toon('#FFFFFF'));
  kit.box([1.7, 0.3, 0.04], [0, 2.64, 3.79], black, { outline: 0.6 }); // The destination.
  kit.sign('25 DOWNTOWN', [1.6, 0.22], [0, 2.64, 3.82], 0, { ink: '#FFB627' });
  kit.sideSigns('CITY TRANSIT', [2.2, 0.27], side - 0.01, 2.62, 0.4, { ink: '#1D3F8F' });
  for (const z of [3, -0.6]) { // Doors, on the curb's side.
    kit.box([0.03, 1.95, 1], [-side - 0.01, 1.36, z], black, { outline: 0.6 });
    for (const shift of [-0.24, 0.24]) kit.box([0.03, 1.75, 0.4], [-side - 0.025, 1.36, z + shift], kit.toon('#8FC4E0'), { outline: 0 });
  }
  kit.box([1.5, 0.2, 1.6], [0, 2.92, -1.6], kit.toon('#DCE1EA')); // Air conditioning.
  addBusSeats(kit, -2.9, 1.6, body.floor, '#3D5FC4');
  return { driver: { x: 0.58, floor: 0.54, ceiling, wheel: { y: 1.2, z: 3.22, radius: 0.19, tilt: 0.85 } } };
}

function buildSemiTruck(kit) {
  const body = {
    W: 2.15, y0: 0.5, belt: 1.55, tail: 1.7, split: 1.7, cowl: 3.4, nose: 4.65, noseY: 1.36,
    axles: [4.02], r: 0.46, gap: 0.05, floor: 0.97, tire: 0.28,
    roofY: 2.98, roofT: 0.13, topFront: 3.2, topRear: 1.74, rear: 'none',
  };
  const { side, ceiling } = addBody(kit, body);
  const chrome = kit.toon(SILVER);
  const dark = kit.toon(DARK);
  kit.box([2, body.roofY - body.belt - 0.08, 0.08], [0, (body.roofY + body.belt) / 2 - 0.02, 1.72], kit.paint);
  kit.both((which) => kit.box([0.08, 1.34, 0.3], [which * 1.03, 2.2, 1.86], kit.paint)); // The sleeper's sides.
  kit.slab([[1.72, 2.96], [3.0, 2.96], [2.2, 3.2, 0.1], [1.72, 3.2, 0.05]], 1.9, kit.paint); // Air deflector.
  kit.box([2.2, 0.24, 0.18], [0, 0.55, 4.68], chrome);
  kit.box([1, 0.78, 0.06], [0, 0.98, 4.65], chrome);
  for (let i = 0; i < 6; i += 1) kit.box([0.06, 0.66, 0.03], [-0.38 + i * 0.152, 0.98, 4.685], dark, { outline: 0 });
  kit.both((which) => {
    kit.ball([0.13, 0.13, 0.06], [which * 0.82, 0.98, 4.65], kit.toon(LAMP));
    kit.rod(vec(which * 0.96, 0.95, 1.52), vec(which * 0.96, 3.14, 1.52), 0.065, chrome); // Exhaust stacks.
    kit.rod(vec(which * 0.98, 0.72, 1.95), vec(which * 0.98, 0.72, 2.95), 0.2, chrome); // Fuel tanks.
    for (const x of [0.25, 0.7]) kit.ball([0.06, 0.04, 0.05], [which * x, 3.0, 3.12], kit.toon('#FF9F1C'));
  });
  addDoors(kit, { side, y0: 0.95, belt: body.belt, doors: [[2.1, 3.3]], mirror: 3.25 });
  // The chassis and its drive axles, and the trailer behind.
  kit.box([0.9, 0.2, 2.7], [0, 0.72, 0.7], dark);
  for (const z of [-0.08, 0.92]) kit.axle(z, 0.46, 0.4, 2.15);
  kit.box([2.25, 2.15, 6], [0, 2.1, -1.65], kit.toon('#F4F6FA'), { radius: 0.03 });
  kit.sidePanels([0.3, 5.9], 1.128, 1.3, -1.65, kit.paint);
  kit.sideSigns('AMERICAN FREIGHT', [4.4, 0.55], 1.14, 2.2, -1.65, { ink: '#1D3F8F' });
  kit.box([0.9, 0.16, 2.2], [0, 0.94, -3.5], dark);
  for (const z of [-4.05, -3.05]) kit.axle(z, 0.46, 0.4, 2.2);
  kit.both((which) => {
    kit.rod(vec(which * 0.6, 1.02, -1.4), vec(which * 0.6, 0.5, -1.4), 0.05, dark); // Landing gear.
    kit.box([0.98, 1.95, 0.03], [which * 0.52, 2.1, -4.66], kit.toon('#DCE1EA'), { outline: 0.6 });
    kit.box([0.16, 0.12, 0.05], [which * 0.9, 0.96, -4.64], kit.toon(RED), { outline: 0.6 });
  });
  return { driver: { x: 0.52, floor: 0.97, ceiling, wheel: { y: 1.63, z: 2.84, radius: 0.19, tilt: 0.8 } } };
}

/* Two-wheelers. `pivot` is the z of the steering axis, which the front wheel turns around. */

const BIKE_TURN = 0.09;
const barTurn = (time) => BIKE_TURN * wave(time, 2.5);

/** Handlebars between both grips, [half width, height, z], all turning with the front wheel. */
function addBars(kit, steer, pivot, [x, y, z]) {
  kit.rod(vec(-x, y, z - pivot), vec(x, y, z - pivot), 0.013, kit.toon(SILVER), { parent: steer });
  kit.both((side) => kit.rod(
    vec(side * (x - 0.06), y, z - pivot), vec(side * (x + 0.06), y, z - pivot), 0.019, kit.toon(DARK), { parent: steer },
  ));
}

function createSteer(kit, pivot) {
  const steer = new THREE.Group();
  steer.position.z = pivot;
  kit.shell.add(steer);
  kit.tickers.push((time) => {
    steer.rotation.y = barTurn(time);
  });
  return steer;
}

function buildBicycle(kit) {
  const { paint } = kit;
  const metal = kit.toon(SILVER);
  const pivot = 0.36;
  const grips = [0.21, 0.93, 0.205];
  const pedals = { y: 0.485, z: 0.05, radius: 0.08, x: 0.11, perSecond: 1.2 };
  const steer = createSteer(kit, pivot);
  addBars(kit, steer, pivot, grips);
  kit.bikeWheel(0.34, 0.022, 0.56 - pivot, { parent: steer, spokes: 6, hub: 0.025 });
  kit.bikeWheel(0.34, 0.022, -0.5, { spokes: 6, hub: 0.025 });
  const [top, neck] = [vec(0, 0.84, 0.33), vec(0, 0.68, 0.38)];
  const [bottom, seat] = [vec(0, pedals.y, pedals.z), vec(0, 0.66, -0.14)];
  const inSteer = (point) => point.clone().setZ(point.z - pivot);
  kit.rod(vec(0, 0.93, 0.205 - pivot), inSteer(top), 0.013, metal, { parent: steer });
  kit.rod(top, neck, 0.024, paint);
  kit.rod(top, seat, 0.017, paint);
  kit.rod(neck, bottom, 0.02, paint);
  kit.rod(seat, bottom, 0.018, paint);
  kit.rod(seat, vec(0, 0.73, -0.17), 0.013, metal);
  kit.both((side) => {
    const rear = vec(side * 0.035, 0.34, -0.5);
    kit.rod(bottom, rear, 0.011, paint);
    kit.rod(seat, rear, 0.011, paint);
    kit.rod(inSteer(neck), vec(side * 0.035, 0.34, 0.56 - pivot), 0.013, metal, { parent: steer });
  });
  kit.ball([0.075, 0.025, 0.11], [0, 0.745, -0.17], kit.toon(DARK));
  kit.ball([0.03, 0.03, 0.025], [0, 0.85, 0.42 - pivot], kit.toon(LAMP), { parent: steer });

  const crank = new THREE.Group();
  crank.position.set(0, pedals.y, pedals.z);
  kit.shell.add(crank);
  kit.add(new THREE.TorusGeometry(0.055, 0.008, 8, 28).rotateY(Math.PI / 2), metal, [-0.03, 0, 0], { parent: crank, outline: 0.6 });
  // The left pedal starts in front.
  const plates = SIDES.map((side) => {
    const z = side * pedals.radius;
    kit.rod(vec(side * 0.045, 0, 0), vec(side * 0.045, 0, z), 0.01, metal, { parent: crank });
    kit.rod(vec(side * 0.045, 0, z), vec(side * pedals.x, 0, z), 0.007, metal, { parent: crank });
    return kit.box([0.085, 0.018, 0.07], [side * pedals.x, 0, z], kit.toon(DARK), { parent: crank, outline: 0.6 });
  });
  const pedalAngle = (time) => time * pedals.perSecond * TAU;
  kit.tickers.push((time) => {
    crank.rotation.x = pedalAngle(time);
    for (const plate of plates) plate.rotation.x = -pedalAngle(time); // They stay level.
  });
  return {
    speed: pedals.perSecond * 0.34 * TAU,
    rider: {
      hips: [0.86, -0.17], lean: 0.35, grips, pivot, stance: pedals.x,
      sway: (time) => 0.03 * Math.cos(pedalAngle(time)),
      foot: (side, time) => [
        pedals.y + 0.016 - side * pedals.radius * Math.sin(pedalAngle(time)),
        pedals.z + side * pedals.radius * Math.cos(pedalAngle(time)),
      ],
    },
  };
}

function buildMotorcycle(kit) {
  const { paint } = kit;
  const metal = kit.toon(SILVER);
  const dark = kit.toon(DARK);
  const pivot = 0.42;
  const grips = [0.25, 0.94, 0.215];
  const steer = createSteer(kit, pivot);
  addBars(kit, steer, pivot, grips);
  kit.bikeWheel(0.33, 0.065, 0.78 - pivot, { parent: steer, hub: 0.05 });
  kit.bikeWheel(0.33, 0.075, -0.66, { hub: 0.06 });
  kit.both((side) => {
    kit.rod(vec(side * 0.085, 0.92, 0.3 - pivot), vec(side * 0.085, 0.33, 0.78 - pivot), 0.02, metal, { parent: steer });
    kit.rod(vec(side * 0.1, 0.42, -0.1), vec(side * 0.1, 0.33, -0.66), 0.02, metal);
    kit.rod(vec(side * 0.13, 0.27, 0.12), vec(side * 0.14, 0.3, -0.84), 0.035, metal); // Exhausts.
    kit.rod(vec(side * 0.08, 0.385, 0.08), vec(side * 0.22, 0.385, 0.08), 0.016, dark); // Foot pegs.
    kit.ball([0.03, 0.025, 0.02], [side * 0.15, 0.62, -0.72], kit.toon('#FF9F1C'));
  });
  kit.box([0.2, 0.28, 0.3], [0, 0.4, 0.14], metal);
  for (const y of [0.34, 0.41, 0.48]) kit.box([0.24, 0.022, 0.26], [0, y, 0.14], dark, { outline: 0 });
  kit.rod(vec(0, 0.8, 0.33), vec(0, 0.3, 0.3), 0.025, dark);
  kit.ball([0.1, 0.11, 0.2], [0, 0.72, 0.15], paint);
  kit.box([0.2, 0.09, 0.5], [0, 0.71, -0.26], dark, { radius: 0.45 });
  kit.box([0.16, 0.16, 0.5], [0, 0.57, -0.26], paint, { radius: 0.4 });
  const fender = (parent, z) => {
    const arch = new THREE.TorusGeometry(0.395, 0.05, 8, 20, Math.PI * 0.55).rotateZ(Math.PI * 0.22).rotateY(-Math.PI / 2);
    kit.add(arch, paint, [0, 0.33, z], { parent });
  };
  fender(steer, 0.78 - pivot);
  fender(kit.shell, -0.66);
  kit.ball([0.085, 0.085, 0.07], [0, 0.83, 0.5 - pivot], kit.toon(LAMP), { parent: steer });
  kit.ball([0.05, 0.035, 0.03], [0, 0.64, -0.92], kit.toon(RED));
  return {
    speed: 5,
    rider: { hips: [0.865, -0.16], lean: 0.35, grips, pivot, stance: 0.165, foot: () => [0.405, 0.1] },
  };
}

function buildDeliveryScooter(kit) {
  const { paint } = kit;
  const dark = kit.toon(DARK);
  const pivot = 0.42;
  const grips = [0.23, 0.95, 0.24];
  const steer = createSteer(kit, pivot);
  addBars(kit, steer, pivot, grips);
  kit.bikeWheel(0.22, 0.055, 0.62 - pivot, { parent: steer, hub: 0.07 });
  kit.bikeWheel(0.22, 0.055, -0.52, { hub: 0.07 });
  kit.ball([0.085, 0.11, 0.2], [0, 0.4, 0.62 - pivot], paint, { parent: steer }); // Front fender.
  kit.rod(vec(0, 0.45, 0.58 - pivot), vec(0, 0.93, 0.34 - pivot), 0.03, paint, { parent: steer });
  kit.ball([0.12, 0.08, 0.1], [0, 0.93, 0.33 - pivot], paint, { parent: steer });
  kit.ball([0.055, 0.055, 0.04], [0, 0.93, 0.43 - pivot], kit.toon(LAMP), { parent: steer });
  // Leg shield, floorboard and body.
  kit.slab([[0.4, 0.34], [0.5, 0.36], [0.4, 0.84, 0.04], [0.33, 0.84, 0.03]], 0.44, paint, { bevel: 0.02 });
  kit.box([0.42, 0.07, 0.56], [0, 0.365, 0.17], dark);
  kit.slab([[-0.78, 0.4, 0.06], [-0.72, 0.3], [-0.1, 0.3, 0.05], [-0.02, 0.68, 0.06], [-0.74, 0.68, 0.1]], 0.3, paint);
  kit.box([0.26, 0.09, 0.5], [0, 0.715, -0.26], dark, { radius: 0.45 });
  kit.ball([0.06, 0.035, 0.03], [0, 0.52, -0.78], kit.toon(RED));
  kit.both((side) => kit.ball([0.03, 0.025, 0.02], [side * 0.12, 0.52, -0.76], kit.toon('#FF9F1C')));
  kit.rod(vec(-0.16, 0.28, -0.2), vec(-0.16, 0.3, -0.72), 0.035, kit.toon(SILVER));
  // The delivery box on its rack.
  kit.box([0.32, 0.04, 0.4], [0, 0.78, -0.72], kit.toon(SILVER));
  kit.box([0.48, 0.46, 0.46], [0, 1.04, -0.74], kit.toon(RED), { radius: 0.1 });
  kit.box([0.5, 0.05, 0.48], [0, 1.24, -0.74], kit.toon('#FFFFFF'));
  kit.sideSigns('DELIVERY', [0.4, 0.12], 0.246, 1.04, -0.74, { ink: '#FFFFFF' });
  kit.sign('PIZZA', [0.38, 0.14], [0, 1.04, -0.976], Math.PI, { ink: '#FFFFFF' });
  return {
    speed: 3.5,
    rider: { hips: [0.865, -0.14], lean: 0.25, grips, pivot, stance: 0.11, foot: () => [0.402, 0.15] },
  };
}

/** Every vehicle: its name in the menu, its own color and how to build it. */
export const VEHICLES = {
  sedan: { label: 'Sedan', color: '#4D96FF', size: 'car', build: (kit) => buildSedan(kit) },
  suv: { label: 'SUV', color: '#3E9B6E', size: 'car', build: buildSUV },
  pickup_truck: { label: 'Pickup truck', color: '#D8433B', size: 'car', build: buildPickup },
  sports_car: { label: 'Sports car', color: '#FF5A36', size: 'car', build: buildSportsCar },
  limousine: { label: 'Limousine', color: '#2A2733', size: 'car', build: buildLimousine },
  usa_police_car: { label: 'USA police car', color: '#2B3350', size: 'car', build: buildPoliceCar },
  ambulance: { label: 'Ambulance', color: '#FFFFFF', size: 'large', build: buildAmbulance },
  fire_truck: { label: 'Fire truck', color: '#E0352B', size: 'large', build: buildFireTruck },
  yellow_school_bus: { label: 'Yellow school bus', color: YELLOW, size: 'large', build: buildSchoolBus },
  city_bus: { label: 'City bus', color: '#3F8FDB', size: 'large', build: buildCityBus },
  taxi: { label: 'Taxi', color: YELLOW, size: 'car', build: buildTaxi },
  delivery_van: { label: 'Delivery van', color: '#7A4A2B', size: 'large', build: buildDeliveryVan },
  semi_truck: { label: 'Semi truck', color: '#2F6FD0', size: 'large', build: buildSemiTruck },
  bicycle: { label: 'Bicycle', color: RED, size: 'small', build: buildBicycle },
  motorcycle: { label: 'Motorcycle', color: '#FF9F1C', size: 'small', build: buildMotorcycle },
  delivery_scooter: { label: 'Delivery scooter', color: '#35B7A6', size: 'small', build: buildDeliveryScooter },
};

/** The sections of a menu. */
export const VEHICLE_SECTIONS = {
  'Everyday cars': ['sedan', 'suv', 'pickup_truck', 'sports_car', 'limousine'],
  Emergency: ['usa_police_car', 'ambulance', 'fire_truck'],
  'School, transit & delivery': ['yellow_school_bus', 'city_bus', 'taxi', 'delivery_van', 'semi_truck'],
  'Two-wheelers': ['bicycle', 'motorcycle', 'delivery_scooter'],
};

/** A seat whose cushion's top is its origin, so it can slide to fit its driver. */
function createSeat(kit) {
  const seat = new THREE.Group();
  const fabric = kit.toon('#6B5A80');
  kit.box([0.5, 0.12, 0.42], [0, -0.06, 0.02], fabric, { parent: seat });
  kit.box([0.48, 0.52, 0.09], [0, 0.22, -0.25], fabric, { parent: seat });
  kit.shell.add(seat);
  return seat;
}

/** The steering wheel, which turns around its middle. */
function createSteeringWheel(kit, { x, wheel }) {
  const column = new THREE.Group();
  column.name = 'steeringWheel';
  column.position.set(x, wheel.y, wheel.z);
  column.rotation.x = wheel.tilt;
  const rim = new THREE.Group();
  const dark = kit.toon('#4A3A5E');
  const { radius } = wheel;
  kit.add(new THREE.TorusGeometry(radius, 0.014, 10, 36), dark, [0, 0, 0], { parent: rim, outline: 0.6 });
  kit.rod(vec(-radius, 0, 0), vec(radius, 0, 0), 0.011, dark, { parent: rim, outline: 0 });
  kit.rod(vec(0, 0, 0), vec(0, -radius, 0), 0.011, dark, { parent: rim, outline: 0 });
  kit.ball([0.045, 0.045, 0.02], [0, 0, 0], dark, { parent: rim });
  kit.rod(vec(0, 0, 0.02), vec(0, -0.03, 0.34), 0.02, kit.toon(GREY), { parent: column });
  column.add(rim);
  kit.shell.add(column);
  return rim;
}

const STEERING = 0.3; // Radians each way.
const steering = (time) => STEERING * wave(time, 2.5);

/**
 * Builds one of VEHICLES. `object` goes into the scene, standing on y = 0 with its middle
 * at the origin. Its children `driverSeat` and `steeringWheel` (or `handlebars`) mark where
 * the driver goes. `update(time)` turns everything that moves.
 */
export function createVehicle(name, { color } = {}) {
  if (!Object.hasOwn(VEHICLES, name)) {
    throw new Error(`Unknown vehicle "${name}". Use one of: ${Object.keys(VEHICLES).join(', ')}.`);
  }
  const { size, build, color: ownColor } = VEHICLES[name];
  const kit = createKit(color ?? ownColor, INK[size]);
  const { driver, rider, speed = size === 'large' ? 4.5 : 4 } = build(kit);
  const { shell, wheels, tickers } = kit;
  const rim = driver && createSteeringWheel(kit, driver);
  const seat = driver ? createSeat(kit) : new THREE.Group();
  seat.name = 'driverSeat';
  if (driver) seat.position.set(driver.x, driver.wheel.y - 0.35, driver.wheel.z - 0.36);
  else {
    seat.position.set(0, rider.hips[0] - 0.105, rider.hips[1]);
    const handlebars = new THREE.Group();
    handlebars.name = 'handlebars';
    handlebars.position.set(0, rider.grips[1], rider.grips[2]);
    shell.add(seat, handlebars);
  }
  for (const wheel of wheels) {
    // Whole turns in 5 seconds, so that videos loop.
    wheel.perSecond = Math.round((speed / (TAU * wheel.radius)) * 5) / 5;
  }

  const object = new THREE.Group();
  object.name = name;
  object.add(shell);

  /** `roll` turns the wheels by another clock, for a vehicle that speeds up or stops. */
  function update(time, roll = time) {
    const angle = steering(time);
    if (rim) rim.rotation.z = angle;
    for (const { mount, spin, perSecond, steers } of wheels) {
      spin.rotation.x = roll * perSecond * TAU;
      if (steers) mount.rotation.y = -angle * 0.4;
    }
    for (const tick of tickers) tick(time);
  }
  update(0);

  // On its tires and centered, whatever its parts measure.
  const box = new THREE.Box3().setFromObject(shell);
  shell.position.set(0, -box.min.y, -(box.min.z + box.max.z) / 2);
  box.translate(shell.position);

  return {
    name, object, shell, seat, driver, rider, update,
    /** What it covers in a second of `roll`, in its own units. */
    speed,
    /** Its size in its own units, before VEHICLE_SCALE. */
    box,
    color: ownColor,
    setColor(chosen) {
      kit.paint.color.set(chosen ?? ownColor);
    },
    dispose() {
      object.removeFromParent();
      const materials = new Set();
      object.traverse(({ geometry, material }) => {
        geometry?.dispose();
        if (material) materials.add(material);
      });
      for (const material of materials) {
        material.map?.dispose();
        material.dispose();
      }
    },
  };
}

/* --------------------------------- Driving -------------------------------- */

// The driver sits with his hips this far off the floor he stands on in his own units.
const CROUCH = 0.3;
const SITTING = RIG.hipHeight - CROUCH;
const ARM_REACH = 0.62; // From the hips forwards to the steering wheel.
const PELVIS = 0.23; // From the hips down to the cushion.
const HEADROOM = 0.03;

/**
 * Seats a hero at the wheel and turns everything to `time`. `yaw` is the way the vehicle
 * faces: 0 is the camera and negative is screen left, which shows the driver's side.
 * Returns a box around both on the vehicle's own axes, in world units.
 *
 * Cars are the same for everyone: the seat slides to fit, and a driver too tall for the
 * roof is made a little smaller. Two-wheelers come in the rider's size.
 */
export function driveVehicle(vehicle, hero, time, yaw = 0, roll = time) {
  const { object, shell, seat, driver, rider, box } = vehicle;
  const scale = VEHICLE_SCALE * (rider ? hero.height : 1);
  object.scale.setScalar(scale);
  object.rotation.y = yaw;
  vehicle.update(time, roll);

  // `unit` is the size of one of the hero's own units here.
  let unit = (RIG.scale * hero.height) / scale;
  let hips;
  if (rider) hips = vec(0, ...rider.hips);
  else {
    const { wheel, floor, ceiling, arms = 0.36 } = driver;
    const room = ceiling - floor - HEADROOM - 0.02;
    unit = Math.min(unit, room / (hero.headTop + PELVIS));
    const highest = ceiling - HEADROOM - hero.headTop * unit;
    hips = vec(driver.x, Math.min(wheel.y - arms * unit, highest), wheel.z - ARM_REACH * unit);
    seat.position.set(hips.x, hips.y - (PELVIS - 0.04) * unit, hips.z);
    seat.scale.setScalar(unit / (RIG.scale / VEHICLE_SCALE));
  }
  const root = vec(hips.x, hips.y - SITTING * unit, hips.z);

  const angle = steering(time);
  const body = {
    crouch: CROUCH,
    lean: rider?.lean ?? -0.04,
    sway: rider?.sway?.(time) ?? 0.05 * angle,
  };
  const pose = {
    ...body,
    turn: yaw,
    stance: (rider?.stance ?? 0.09) / unit,
    kneesUp: rider ? 1 : 0.5,
    // Keeps an eye on the road and his face towards the camera.
    headTurn: clamp(-yaw * 0.45, -0.45, 0.45) - 0.15 * angle,
    headTilt: 0.06 * angle,
    headNod: rider ? -0.12 : 0,
  };

  for (const side of SIDES) {
    const name = side > 0 ? 'left' : 'right';
    if (rider) {
      const [y, z] = rider.foot(side, time);
      pose[`${name}FootY`] = (y - root.y) / unit;
      pose[`${name}FootZ`] = (z - root.z) / unit - 0.1; // The ball of the foot carries him.
    } else {
      // As far down as the floor or his legs go, and the rest of them forwards.
      const drop = clamp((hips.y - driver.floor - 0.02) / unit, 0.3, 0.7);
      pose[`${name}FootY`] = SITTING - drop;
      pose[`${name}FootZ`] = Math.sqrt(0.53 ** 2 - Math.max(0, drop - 0.32) ** 2);
    }

    // Hands at 9 and 3 o'clock, closed around the rim or the grips and moving with them.
    const grip = vec(0, 0, 0);
    let hold;
    if (rider) {
      const [x, y, z] = rider.grips;
      grip.set(side * x, 0, z - rider.pivot).applyAxisAngle(UP, barTurn(time));
      grip.y = y;
      grip.z += rider.pivot;
      hold = { elbow: 1, bar: 1 };
    } else {
      const { y, z, radius, tilt } = driver.wheel;
      const up = side * radius * Math.sin(angle);
      grip.set(driver.x + side * radius * Math.cos(angle), y + up * Math.cos(tilt), z + up * Math.sin(tilt));
      const roll = side * Math.tan(angle); // Takes the thumb along the rim.
      hold = { elbow: 1, drop: 0.5, upright: 1, bar: roll / (1 + roll) };
    }
    const at = fromHips(body, (grip.x - root.x) / (unit * hero.width), (grip.y - root.y) / unit, (grip.z - root.z) / unit);
    Object.assign(pose, hand(name, side * at.x, at.y, at.z, { curl: 0.95, swing: 0, atGrip: 1, ...hold }));
  }

  hero.setPose(pose);
  object.updateMatrixWorld();
  hero.object.position.copy(root.add(shell.position)).applyMatrix4(object.matrixWorld);
  hero.object.scale.set(unit * scale * hero.width, unit * scale, unit * scale);

  const middle = hips.add(shell.position);
  const around = new THREE.Box3(
    vec(middle.x - 0.8 * unit, middle.y, middle.z - 0.75 * unit),
    vec(middle.x + 0.8 * unit, middle.y + (hero.headTop + 0.05) * unit, middle.z + 0.85 * unit),
  ).union(box);
  around.min.multiplyScalar(scale);
  around.max.multiplyScalar(scale);
  return around;
}

/** Gives a hero who got out his own size back. */
export function leaveVehicle(hero) {
  const scale = RIG.scale * hero.height;
  hero.object.scale.set(scale * hero.width, scale, scale);
}

/* --------------------------------- Framing -------------------------------- */

/**
 * The angle that shows a vehicle best: three-quarters from the front on the driver's side.
 * The narrower the picture and the longer the vehicle, the more it faces the camera.
 */
export function vehicleAngle({ box }, aspect) {
  const size = box.getSize(vec(0, 0, 0));
  const long = THREE.MathUtils.smoothstep(size.z, 2, 7);
  const wide = THREE.MathUtils.smoothstep(aspect, 0.56, 1.78);
  return {
    yaw: -THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.72, 0.45, long), 0.92, wide),
    elevation: THREE.MathUtils.lerp(0.13, 0.19, long),
  };
}

/**
 * Where a camera has to be to see all of a Box3 that is turned by `yaw`. Every corner ends
 * up within the middle `fillX` and `fillY` of the picture, whatever its shape. Returns the
 * camera's `position`, its `target` and the `distance` between them.
 */
export function frameBox(box, { yaw, elevation, aspect, fov, fillX = 0.86, fillY = 0.76 }) {
  const back = vec(0, Math.sin(elevation), Math.cos(elevation));
  const up = vec(0, Math.cos(elevation), -Math.sin(elevation));
  const tanY = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const tanX = tanY * aspect;
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const corner = vec(x, y, z).applyAxisAngle(UP, yaw);
    corners.push({ x: corner.x, y: corner.dot(up), near: corner.dot(back) });
  }
  const center = vec(0, 0, 0);
  const distanceFor = () => Math.max(...corners.map(({ x, y, near }) => near + Math.max(
    Math.abs(x - center.x) / (tanX * fillX),
    Math.abs(y - center.y) / (tanY * fillY),
  )));
  let distance = distanceFor();
  // Perspective makes near corners larger, so close in on the middle of what is seen.
  for (let i = 0; i < 12; i += 1) {
    for (const axis of ['x', 'y']) {
      const seen = corners.map((corner) => (corner[axis] - center[axis]) / (distance - corner.near));
      center[axis] += ((Math.min(...seen) + Math.max(...seen)) / 2) * distance;
    }
    distance = distanceFor();
  }
  const target = up.multiplyScalar(center.y).setX(center.x);
  return { target, distance, position: back.multiplyScalar(distance).add(target) };
}
