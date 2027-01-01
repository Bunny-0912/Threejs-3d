import * as THREE from 'three';
import { createFaceTexture, DEFAULT_EXPRESSION, projectFaceUVs } from './faceTexture.js';
import { blobGeometry, OUTLINE_COLOR, ribTexture, softRamp, Sweep, toonMaterial, toonMesh, tubeGeometry } from './toon.js';

/*
 * The 3D toon hero. He stands on his origin, looks towards +z and is about 3.25 units
 * tall. His left is +x, so `side` is +1 for left and -1 for right.
 *
 * Sizes below are before SCALE, which enlarges all of him. Body parts above the legs
 * are measured from the hips.
 */

const COLORS = {
  skin: '#FFFFFF',
  hoodie: '#2E8B57',
  hoodieTrim: '#26734D',
  drawstring: '#FFFFFF',
  joggers: '#7A7E85',
  sneaker: '#FFFFFF',
  sole: '#D3D6DB',
  lace: '#B4B9C1',
};

const SCALE = 1.15;
const HIP_HEIGHT = 0.92;
const HEAD_RADIUS = 0.55;
/** Base of the neck, from the hips: the middle of the collar. The head turns around it. */
const NECK = { y: 0.825, z: -0.03 };
const SHOULDER = { x: 0.255, y: 0.63 };
const ARM_BONE = 0.345;
const LEG_BONE = 0.31;
const ANKLE_HEIGHT = 0.3;
// The torso's width and its depth, front to back, compared with its profile's radius.
const TORSO_WIDTH = 0.7225;
const TORSO_DEPTH = 0.697;

const vec = (x, y, z) => new THREE.Vector3(x, y, z);

/** Every pose setting and its resting value. Hands are measured from the hips. */
export const REST_POSE = {
  x: 0, // Position on the stage.
  turn: 0, // Which way he faces: 0 is the camera, positive is screen right.
  jump: 0,
  crouch: 0,
  lean: 0, // Forwards.
  sway: 0, // Sideways.
  twist: 0,
  headTilt: 0,
  headTurn: 0,
  headNod: 0,
  stance: 0.17, // Each foot's distance from the middle.
  // Walking: `walk` fades the cycle in, `step` counts full cycles, `heading` is the
  // direction of travel along x.
  walk: 0,
  step: 0,
  heading: 1,
  stride: 0.35,
  // Each hand: position, finger curl from 0 to 1, and palm from 0 (facing the body)
  // to 1 (facing forwards when raised).
  leftX: 0.43, leftY: 0.02, leftZ: 0.1, leftCurl: 0.35, leftPalm: 0,
  rightX: -0.43, rightY: 0.02, rightZ: 0.1, rightCurl: 0.35, rightPalm: 0,
};

export function createHeroCharacter() {
  const materials = {
    hoodie: toonMaterial(COLORS.hoodie),
    joggers: toonMaterial(COLORS.joggers),
    skin: toonMaterial(COLORS.skin),
    drawstring: toonMaterial(COLORS.drawstring),
    sneaker: toonMaterial(COLORS.sneaker),
    sole: toonMaterial(COLORS.sole),
    lace: toonMaterial(COLORS.lace),
    seam: new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, toneMapped: false }),
  };

  const root = new THREE.Group();
  root.scale.setScalar(SCALE);
  const hips = new THREE.Group();
  const pelvis = toonMesh(blobGeometry(0.272, 0.2, 0.255, { squareness: 0.15 }), materials.joggers);
  pelvis.position.y = -0.03;
  const head = createHead();
  hips.add(pelvis, createTorso(materials), head.group);
  root.add(hips);

  const arms = [-1, 1].map((side) => createArm(side, materials));
  const legs = [-1, 1].map((side) => createLeg(side, materials));
  for (const limb of [...arms, ...legs]) root.add(...limb.objects);

  const face = head.face;
  face.setExpression(DEFAULT_EXPRESSION);

  const shoulder = vec();
  const hand = vec();
  const pole = vec();

  return {
    object: root,

    /**
     * Switches the face, at once or part of the way there:
     * setExpression('shocked'), or setExpression('shocked', { from: 'happy', mix: 0.5 }).
     */
    setExpression: face.setExpression,

    /** Poses the whole body. Settings left out take their value from REST_POSE. */
    setPose(settings) {
      const pose = { ...REST_POSE, ...settings };
      const phase = pose.step * Math.PI * 2;
      const { walk } = pose;
      const bounce = walk * 0.035 * (0.5 - 0.5 * Math.cos(phase * 2));

      root.position.set(pose.x, pose.jump, 0);
      root.rotation.y = pose.turn;
      hips.position.set(0, HIP_HEIGHT - 0.035 * walk - pose.crouch + bounce, 0);
      hips.rotation.set(
        pose.lean + walk * 0.05,
        pose.twist + walk * 0.12 * Math.cos(phase),
        pose.sway + walk * 0.04 * Math.sin(phase),
      );
      head.group.rotation.set(
        pose.headNod - pose.lean * 0.5,
        pose.headTurn - walk * 0.1 * Math.cos(phase),
        pose.headTilt - pose.sway * 0.5,
        'YXZ',
      );
      hips.updateMatrix();

      // Travel direction along the stage, seen from the turned body.
      const alongX = Math.cos(pose.turn) * pose.heading;
      const alongZ = Math.sin(pose.turn) * pose.heading;
      legs.forEach((leg) => {
        const cycle = THREE.MathUtils.euclideanModulo(pose.step + (leg.side > 0 ? 0 : 0.5), 1);
        // First half: planted, sliding back exactly as fast as the body moves on.
        // Second half: swinging forwards through the air.
        const planted = cycle < 0.5;
        const half = planted ? cycle * 2 : cycle * 2 - 1;
        const reach = planted ? 1 - 2 * half : -Math.cos(half * Math.PI);
        // The stage isn't scaled, so neither is the distance a planted foot slides back.
        const travel = walk * (pose.stride / 2 / SCALE) * reach;
        const lift = planted ? 0 : walk * Math.sin(half * Math.PI) * 0.15;
        const roll = planted ? 0 : walk * Math.sin(half * Math.PI * 2) * 0.45;
        leg.update(
          hips,
          leg.side * THREE.MathUtils.lerp(pose.stance, 0.15, walk) + alongX * travel,
          lift,
          alongZ * travel,
          roll - pose.jump * 0.5,
        );
      });

      arms.forEach((arm) => {
        const name = arm.side > 0 ? 'left' : 'right';
        const swing = walk * 0.24 * Math.cos(phase) * -arm.side;
        hand.set(
          pose[`${name}X`] - arm.side * Math.abs(swing) * 0.2,
          pose[`${name}Y`] + Math.abs(swing) * 0.3,
          pose[`${name}Z`] + swing,
        );
        shoulder.set(arm.side * SHOULDER.x, SHOULDER.y, 0).applyMatrix4(hips.matrix);
        hand.applyMatrix4(hips.matrix);
        // Elbows point out and back.
        pole.set(arm.side * 0.7, -0.35, -0.7).transformDirection(hips.matrix);
        arm.update(shoulder, hand, pole, pose[`${name}Curl`], pose[`${name}Palm`]);
      });
    },
  };
}

/* ---------------------------------- Head ---------------------------------- */

function createHead() {
  const face = createFaceTexture();
  const geometry = new THREE.SphereGeometry(HEAD_RADIUS, 72, 48);
  projectFaceUVs(geometry);
  // No shadows on the head: it stays clean and bright.
  const ball = toonMesh(geometry, toonMaterial(COLORS.skin, { map: face.texture, gradientMap: softRamp }), {
    outline: 0.017,
    receiveShadow: false,
  });
  ball.position.y = HEAD_RADIUS - 0.02;
  const group = new THREE.Group();
  group.position.set(0, NECK.y, NECK.z);
  group.add(ball);
  return { group, face };
}

/* ---------------------------------- Torso --------------------------------- */

const torsoProfile = new THREE.CatmullRomCurve3(
  [
    [0.02, -0.03], [0.36, -0.02], [0.43, 0.05], [0.47, 0.17], [0.465, 0.36],
    [0.425, 0.56], [0.36, 0.71], [0.2, 0.81], [0.02, 0.84],
  ].map(([radius, y]) => vec(radius, y, 0)),
).getPoints(60);

/** Depth of the hoodie's front surface at a point of the chest. */
function chestZ(x, y) {
  const above = Math.max(1, torsoProfile.findIndex((point) => point.y >= y));
  const a = torsoProfile[above - 1];
  const b = torsoProfile[above];
  const radius = THREE.MathUtils.lerp(a.x, b.x, (y - a.y) / (b.y - a.y || 1));
  return TORSO_DEPTH * Math.sqrt(Math.max(0, radius ** 2 - (x / TORSO_WIDTH) ** 2));
}

function latheGeometry(points, width = 1, depth = 1) {
  const geometry = new THREE.LatheGeometry(points.map((p) => new THREE.Vector2(p.x, p.y)), 56);
  return geometry.scale(width, 1, depth);
}

/** A ribbed band from y = 0 up to `height`. */
function bandGeometry(radius, height, width = 1, depth = 1) {
  const edge = Math.min(0.025, height / 3);
  const points = [
    [0.01, 0], [radius - edge, 0], [radius - edge * 0.3, edge * 0.3], [radius, edge],
    [radius, height - edge], [radius - edge * 0.3, height - edge * 0.3], [radius - edge, height], [0.01, height],
  ];
  return latheGeometry(points.map(([x, y]) => ({ x, y })), width, depth);
}

function createTorso(materials) {
  const group = new THREE.Group();
  const add = (geometry, material, options) => {
    const mesh = toonMesh(geometry, material, options);
    group.add(mesh);
    return mesh;
  };

  add(latheGeometry(torsoProfile, TORSO_WIDTH, TORSO_DEPTH), materials.hoodie);
  const hem = add(
    bandGeometry(0.415, 0.13, TORSO_WIDTH, TORSO_DEPTH),
    toonMaterial(COLORS.hoodieTrim, { map: ribTexture(44) }),
  );
  hem.position.y = -0.09;

  // Hood: a thick rolled edge around the neck and the empty hood hanging behind it.
  const ring = [];
  for (let i = 0; i < 14; i += 1) {
    const angle = (i / 14) * Math.PI * 2; // 0 is the front.
    const front = (1 + Math.cos(angle)) / 2;
    ring.push(vec(
      Math.sin(angle) * 0.248,
      // The front edge ends level with the bottom of the head, clear of the chin.
      0.835 - 0.08 * front,
      Math.cos(angle) * 0.24 + NECK.z,
    ));
  }
  add(
    tubeGeometry(ring, (t) => 0.076 - 0.016 * Math.cos(t * Math.PI * 2), {
      closed: true,
      samples: 64,
      sides: 18,
      reference: vec(0, 1, 0),
    }),
    materials.hoodie,
  );
  const sack = add(
    blobGeometry(0.23, 0.25, 0.15, {
      deform: (p) => {
        // Narrow towards a soft point at the bottom.
        if (p.y < 0) p.x *= 1 - 0.5 * (p.y / 0.25) ** 2;
      },
    }),
    materials.hoodie,
  );
  sack.position.set(0, 0.64, -0.31);
  sack.rotation.x = 0.16;

  group.add(createPocket(materials));

  for (const side of [-1, 1]) {
    const x = side * 0.095;
    const string = [
      vec(x, 0.71, chestZ(x, 0.71) + 0.03),
      vec(x * 1.06, 0.64, chestZ(x, 0.64) + 0.045),
      vec(x * 1.12, 0.54, chestZ(x, 0.54) + 0.03),
      vec(x * 1.16, 0.41, chestZ(x, 0.41) + 0.028),
    ];
    // A knot at the end.
    add(tubeGeometry(string, (t) => (t > 0.88 ? 0.024 : 0.015)), materials.drawstring, { outline: 0.009 });
  }
  return group;
}

/** The kangaroo pocket: a padded patch that follows the belly, with a stitched edge. */
function createPocket(materials) {
  const bottom = 0.075;
  const top = 0.36;
  const halfWidth = (v) => THREE.MathUtils.lerp(0.217, 0.123, THREE.MathUtils.smoothstep(v, 0.2, 1));
  const surface = (u, v, lift) => {
    const x = (u * 2 - 1) * halfWidth(v);
    const y = THREE.MathUtils.lerp(bottom, top, v);
    return vec(x, y, chestZ(x, y) + lift);
  };

  const columns = 24;
  const rows = 14;
  const positions = [];
  const index = [];
  for (let j = 0; j <= rows; j += 1) {
    for (let i = 0; i <= columns; i += 1) {
      positions.push(...surface(i / columns, j / rows, 0.016).toArray());
      if (i < columns && j < rows) {
        const a = j * (columns + 1) + i;
        const c = a + columns + 1;
        index.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const patch = new THREE.Mesh(geometry, materials.hoodie);
  patch.receiveShadow = true;

  const edge = [];
  for (let i = 0; i <= 12; i += 1) edge.push(surface(0, i / 12, 0.014));
  for (let i = 1; i < 12; i += 1) edge.push(surface(i / 12, 1, 0.014));
  for (let i = 12; i >= 0; i -= 1) edge.push(surface(1, i / 12, 0.014));
  const seam = new THREE.Mesh(tubeGeometry(edge, 0.0085, { samples: 90, sides: 6 }), materials.seam);

  const group = new THREE.Group();
  group.add(patch, seam);
  return group;
}

/* ---------------------------------- Limbs --------------------------------- */

const LIMB_SAMPLES = 22;

/** A sleeve or trouser leg that bends softly through three joints. */
function createLimb(material, radiusAt) {
  const sweep = new Sweep(LIMB_SAMPLES, { sides: 20 });
  const mesh = toonMesh(sweep.geometry, material);
  mesh.frustumCulled = false; // Its shape changes every frame.
  mesh.children[0].frustumCulled = false;
  const points = Array.from({ length: LIMB_SAMPLES }, () => vec());
  const radii = points.map((_, i) => radiusAt(i / (LIMB_SAMPLES - 1)));
  const control = vec();

  return {
    mesh,
    update(start, joint, end) {
      // A curve that passes close to the joint, like a rubber hose.
      control.copy(joint).multiplyScalar(1.7).addScaledVector(start, -0.35).addScaledVector(end, -0.35);
      points.forEach((point, i) => {
        const t = i / (LIMB_SAMPLES - 1);
        point
          .copy(start).multiplyScalar((1 - t) ** 2)
          .addScaledVector(control, 2 * t * (1 - t))
          .addScaledVector(end, t ** 2);
      });
      sweep.update(points, radii);
    },
  };
}

const toEnd = vec();
const bend = vec();

/** Two-bone IK. Pulls `end` into reach if needed and returns the joint between. */
function solveJoint(start, end, bone, pole, joint) {
  toEnd.subVectors(end, start);
  const distance = THREE.MathUtils.clamp(toEnd.length(), 0.05, bone * 1.995);
  toEnd.normalize();
  end.copy(start).addScaledVector(toEnd, distance);
  bend.copy(pole).addScaledVector(toEnd, -pole.dot(toEnd)).normalize();
  const height = Math.sqrt(Math.max(0, bone ** 2 - (distance / 2) ** 2));
  return joint.copy(start).addScaledVector(toEnd, distance / 2).addScaledVector(bend, height);
}

/** Radius from a list of [position, radius] stops. */
const stops = (list) => (t) => {
  const next = Math.max(1, list.findIndex(([at]) => at >= t));
  const [a, from] = list[next - 1];
  const [b, to] = list[next];
  return THREE.MathUtils.lerp(from, to, THREE.MathUtils.smoothstep(t, a, b));
};

function createArm(side, materials) {
  const sleeve = createLimb(
    materials.hoodie,
    stops([[0, 0.02], [0.06, 0.128], [0.3, 0.134], [0.75, 0.123], [0.92, 0.115], [1, 0.02]]),
  );
  const hand = createHand(side, materials);
  const cuff = toonMesh(
    bandGeometry(0.088, 0.1),
    toonMaterial(COLORS.hoodieTrim, { map: ribTexture(14) }),
  );
  cuff.position.y = -0.04;
  hand.group.add(cuff);

  const joint = vec();
  const along = vec();
  const thumb = vec();
  const across = vec();
  const matrix = new THREE.Matrix4();

  return {
    side,
    objects: [sleeve.mesh, hand.group],
    update(shoulder, target, pole, curl, palm) {
      solveJoint(shoulder, target, ARM_BONE, pole, joint);
      sleeve.update(shoulder, joint, target);

      // The hand continues the forearm; `palm` rolls it around that line.
      along.subVectors(joint, target).normalize();
      thumb.set(-side * palm, Math.abs(along.z) * 0.9, 1 - palm);
      thumb.addScaledVector(along, -thumb.dot(along)).normalize();
      across.crossVectors(along, thumb);
      hand.group.position.copy(target);
      hand.group.quaternion.setFromRotationMatrix(matrix.makeBasis(across, along, thumb));
      hand.curl(curl);
    },
  };
}

/**
 * A white cartoon hand: four fingers hanging along -y and a thumb at +z. The fingers
 * stand just far enough apart for their outlines to draw a line between them.
 */
function createHand(side, materials) {
  const group = new THREE.Group();
  const palm = toonMesh(blobGeometry(0.056, 0.095, 0.116, {
    squareness: 0.25,
    deform: (p) => {
      p.z *= 1 - 0.3 * THREE.MathUtils.smoothstep(p.y, -0.02, 0.095); // Narrow at the wrist.
    },
  }), materials.skin, { outline: 0.012 });
  palm.position.y = -0.13;
  group.add(palm);

  const SAMPLES = 18;
  const inward = -side; // The palm's side.
  const fingers = [
    { base: vec(0, -0.185, 0.087), length: 0.14, radius: 0.0265 },
    { base: vec(0, -0.195, 0.029), length: 0.155, radius: 0.0265 },
    { base: vec(0, -0.19, -0.029), length: 0.145, radius: 0.0265 },
    { base: vec(0, -0.175, -0.086), length: 0.12, radius: 0.025 },
    { base: vec(inward * 0.014, -0.095, 0.078), length: 0.14, radius: 0.032, thumb: true },
  ].map((finger) => {
    const sweep = new Sweep(SAMPLES, { sides: 14 });
    const mesh = toonMesh(sweep.geometry, materials.skin, { outline: 0.011 });
    mesh.frustumCulled = false;
    mesh.children[0].frustumCulled = false;
    group.add(mesh);
    const points = Array.from({ length: SAMPLES }, () => vec());
    // Rounded at the tip.
    const radii = points.map((_, i) => {
      const left = (1 - i / (SAMPLES - 1)) * finger.length;
      const inTip = Math.max(0, 1 - left / finger.radius);
      return finger.radius * Math.max(0.005, Math.sqrt(1 - inTip ** 2));
    });
    return { ...finger, sweep, points, radii };
  });

  let current = null;
  return {
    group,
    curl(amount) {
      if (amount === current) return;
      current = amount;
      for (const { base, length, thumb, sweep, points, radii } of fingers) {
        const step = length / (SAMPLES - 1);
        points[0].copy(base);
        for (let i = 1; i < SAMPLES; i += 1) {
          const bent = amount * (0.35 + (i / (SAMPLES - 1)) * (thumb ? 1 : 2.5));
          // The thumb starts out pointing away from the fingers.
          const out = thumb ? 0.75 * (1 - amount * 0.8) : base.z * 2.6 * (1 - amount);
          points[i].copy(points[i - 1]).add({
            x: inward * Math.sin(bent) * step,
            y: -Math.cos(bent) * Math.cos(out) * step,
            z: Math.cos(bent) * Math.sin(out) * step,
          });
        }
        sweep.update(points, radii, vec(0, 0, 1));
      }
    },
  };
}

function createLeg(side, materials) {
  const trouser = createLimb(
    materials.joggers,
    stops([[0, 0.05], [0.1, 0.162], [0.4, 0.151], [0.8, 0.145], [0.93, 0.128], [1, 0.03]]),
  );
  const foot = new THREE.Group();
  foot.add(...createSneaker(materials));
  const cuff = toonMesh(
    bandGeometry(0.102, 0.1),
    toonMaterial(COLORS.joggers, { map: ribTexture(16) }),
  );
  cuff.position.y = ANKLE_HEIGHT - 0.095;
  foot.add(cuff);
  foot.rotation.y = side * 0.16; // Toes slightly out.

  const hip = vec();
  const ankle = vec();
  const knee = vec();
  const pole = vec(side * 0.12, 0, 1);

  return {
    side,
    objects: [trouser.mesh, foot],
    update(hips, x, y, z, roll) {
      foot.position.set(x, y, z);
      foot.rotation.x = roll;
      foot.updateMatrix();
      hip.set(side * 0.145, -0.03, 0).applyMatrix4(hips.matrix);
      ankle.set(0, ANKLE_HEIGHT - 0.01, 0).applyMatrix4(foot.matrix);
      trouser.update(hip, solveJoint(hip, ankle, LEG_BONE, pole, knee), ankle);
    },
  };
}

function createSneaker(materials) {
  const center = vec(0, 0.115, 0.075);
  const size = vec(0.128, 0.155, 0.235);
  // The shoe slopes down from the ankle to the toes.
  const slope = (z) => 1 - 0.42 * THREE.MathUtils.smoothstep(z, -0.06, 0.2);
  const upper = toonMesh(
    blobGeometry(size.x, size.y, size.z, {
      squareness: 0.14,
      deform: (p) => {
        if (p.y > 0) p.y *= slope(p.z);
      },
    }),
    materials.sneaker,
  );
  upper.position.copy(center);
  const sole = toonMesh(blobGeometry(0.142, 0.038, 0.252, { squareness: 0.45 }), materials.sole);
  sole.position.set(0, 0.054, center.z); // Leaves room for its outline.

  const power = 2 / (1 - 0.14);
  const surface = (x, z) => {
    const rest = 1 - Math.abs(x / size.x) ** power - Math.abs(z / size.z) ** power;
    return vec(x, center.y + size.y * Math.max(0, rest) ** (1 / power) * slope(z) + 0.004, center.z + z);
  };
  const laces = [0.02, 0.07, 0.12].map((z) =>
    toonMesh(
      tubeGeometry([-0.07, -0.035, 0, 0.035, 0.07].map((x) => surface(x, z)), 0.012, { samples: 14, sides: 8 }),
      materials.lace,
      { outline: 0 },
    ));
  return [upper, sole, ...laces];
}
