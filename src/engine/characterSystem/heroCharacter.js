import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createFaceTexture, DEFAULT_EXPRESSION, projectFaceUVs } from './faceTexture.js';
import { blobGeometry, OUTLINE_COLOR, ribTexture, softRamp, Sweep, toonMaterial, toonMesh, tubeGeometry } from './toon.js';

/*
 * The 3D toon hero. He stands on his origin, looks towards +z and is about 3.25 units
 * tall. His left is +x, so `side` is +1 for left and -1 for right.
 *
 * Sizes below are before SCALE, which enlarges all of him. Body parts above the legs
 * are measured from the hips.
 *
 * Props: add any Object3D to `rightHandGrip`, `leftHandGrip` or `bothHandsGrip`.
 * Actions: setAction('carry_box_both', time). HERO_ACTIONS lists them all.
 * Small lifelike movements: set `life.time` before each frame. See LIFE_DEFAULTS.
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

/** From the middle of the hand to its grip. The palm's surface is at 0.056. */
const GRIP_DEPTH = 0.072;
const RUN_DUTY = 0.35;

const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = vec(0, 1, 0);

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
  forward: 0, // 1 steps the way he faces instead of along x.
  run: 0, // Turns the walk into a run, with both feet off the floor between steps.
  hipsBack: 0, // Moves the hips behind the feet, to squat or sit.
  // Tips all of him over, feet first: negative falls on his back, positive on his
  // front. He stays on top of the floor.
  pitch: 0,
  slide: 0, // Moves him the way he faces.
  // Each foot, added to the walk: up and forwards.
  leftFootY: 0, leftFootZ: 0, rightFootY: 0, rightFootZ: 0,
  // Each hand: position, finger curl from 0 to 1, and palm from 0 (facing the body)
  // to 1 (facing forwards when raised).
  leftX: 0.43, leftY: 0.02, leftZ: 0.1, leftCurl: 0.35, leftPalm: 0,
  rightX: -0.43, rightY: 0.02, rightZ: 0.1, rightCurl: 0.35, rightPalm: 0,
  // Each arm: how much it swings while walking, how far the elbow sticks out, how much
  // the thumb is kept on top (1 holds things level, more tips them towards him) and a
  // stretched index finger.
  leftSwing: 1, leftElbow: 1, leftUpright: 0, leftPoint: 0,
  rightSwing: 1, rightElbow: 1, rightUpright: 0, rightPoint: 0,
};

/**
 * Small movements that keep him alive, added to any pose, action or expression. All are
 * functions of `time`, so set it to the video's time before posing him. Everything but
 * the blinks repeats after 5 seconds, so videos of 5, 10, 15... seconds loop cleanly.
 */
export const LIFE_DEFAULTS = {
  time: 0, // Seconds into the video.
  autoBlink: true, // A blink every 3 seconds, instead of any the scene asks for.
  lookAround: true, // The eyes glance left, right, up and at the camera.
  lookX: 0, lookY: 0, // Added to the glances, -1 to 1: positive is screen right and up.
  isTalking: false,
  breathing: 1, // Strength of the breathing and weight shifting. 0 is off.
  headTurning: true, // The head follows the glances.
  headYaw: 0, headPitch: 0, // Added to the head, in radians: positive is screen right and up.
};

const BLINK_EVERY = 3;
const BLINK_LENGTH = 0.18;

/** 0 open to 1 closed. The first blink comes after one full interval. */
function blinkAt(time) {
  const since = time % BLINK_EVERY;
  return time < BLINK_EVERY || since > BLINK_LENGTH ? 0 : Math.sin((since / BLINK_LENGTH) * Math.PI) ** 2;
}

const GLANCES_LENGTH = 5;
const GLANCES = [
  { at: 0, x: 0, y: 0 },
  { at: 1, x: -0.8, y: 0.1 },
  { at: 2, x: 0.8, y: 0 },
  { at: 3, x: 0.25, y: 0.8 },
  { at: 3.8, camera: true },
];

/**
 * Where he looks. `travel` is how long it takes to get there, and `facing` the angle
 * away from the camera, which a glance at the camera makes up for.
 */
function glanceAt(time, travel, facing) {
  const t = euclideanModulo(time, GLANCES_LENGTH);
  const index = GLANCES.findLastIndex(({ at }) => at <= t);
  const target = (glance) => (glance.camera ? { x: clamp(-facing / 0.9, -1, 1), y: 0 } : glance);
  const from = target(GLANCES.at(index - 1));
  const to = target(GLANCES[index]);
  const mix = THREE.MathUtils.smoothstep(t - GLANCES[index].at, 0, travel);
  return { x: lerp(from.x, to.x, mix), y: lerp(from.y, to.y, mix) };
}

/** The mouth while talking: about 4 uneven syllables a second, with a pause for air. */
function speechAt(time) {
  const t = euclideanModulo(time, 2.5);
  const speaking = clamp(Math.min(t / 0.12, (2.2 - t) / 0.12), 0, 1);
  const loudness = 0.68 + 0.32 * Math.sin(time * Math.PI * 2 * 1.4);
  return {
    open: speaking * loudness * Math.sin(time * Math.PI * 4.4) ** 2,
    round: speaking * (0.5 + 0.5 * Math.sin(time * Math.PI * 2 * 1.8 + 1)),
  };
}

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
  const torso = createTorso(materials);
  hips.add(pelvis, torso, head.group);
  root.add(hips);

  const arms = [-1, 1].map((side) => createArm(side, materials));
  const legs = [-1, 1].map((side) => createLeg(side, materials));
  for (const limb of [...arms, ...legs]) root.add(...limb.objects);

  const face = head.face;
  face.setExpression(DEFAULT_EXPRESSION);

  const life = { ...LIFE_DEFAULTS };
  // Lets an interface find these settings through the scene.
  root.name = 'hero';
  root.userData.life = life;
  let facing = 0; // Which way the head points, before it follows a glance.

  const shoulder = vec();
  const hand = vec();
  const pole = vec();

  const [rightHandGrip, leftHandGrip] = arms.map((arm) => arm.grip);
  const bothHandsGrip = new THREE.Group();
  bothHandsGrip.name = 'bothHandsGrip';
  root.add(bothHandsGrip);
  let props = null; // Built by the first action that shows one.

  function applyPose(settings) {
    const pose = { ...REST_POSE, ...settings };

    const breath = wave(life.time, 2.5) * life.breathing;
    // His weight moves from foot to foot only while he stands on both: not when walking,
    // sitting, crouching or lying down.
    const standing = (1 - pose.walk)
      * (1 - THREE.MathUtils.smoothstep(pose.crouch, 0.05, 0.25))
      * (1 - Math.abs(Math.sin(pose.pitch)));
    const shift = wave(life.time, GLANCES_LENGTH) * life.breathing * standing;
    pose.sway += shift * 0.014;
    torso.scale.set(1 + breath * 0.01, 1 + breath * 0.014, 1 + breath * 0.03);

    facing = pose.turn + pose.twist + pose.headTurn;
    const glance = life.headTurning ? glanceAt(life.time, 0.6, facing) : { x: 0, y: 0 };
    facing += life.headYaw;
    pose.headTurn = clamp(pose.headTurn + life.headYaw + glance.x * 0.16, -1.2, 1.2);
    pose.headNod -= life.headPitch + glance.y * 0.09;

    const phase = pose.step * Math.PI * 2;
    const { walk, run } = pose;
    // The part of each cycle a foot spends on the floor. Below half, he takes off.
    const duty = THREE.MathUtils.lerp(0.5, RUN_DUTY, run);
    // A walk is highest over the standing leg, a run in mid-air.
    const bounce = walk * THREE.MathUtils.lerp(
      0.035 * (0.5 - 0.5 * Math.cos(phase * 2)),
      0.09 * (0.5 + 0.5 * Math.cos(phase * 2 - (duty + 0.5) * Math.PI * 2)),
      run,
    );

    // Lying down he rests on his back, or on his toes and face.
    const clearance = Math.abs(Math.sin(pose.pitch)) * (pose.pitch < 0 ? 0.25 : 0.42);
    root.position.set(
      pose.x + Math.sin(pose.turn) * pose.slide,
      pose.jump + clearance,
      Math.cos(pose.turn) * pose.slide,
    );
    root.rotation.set(pose.pitch, pose.turn, 0, 'YXZ');
    hips.position.set(shift * 0.02, HIP_HEIGHT - 0.035 * walk - pose.crouch + bounce, -pose.hipsBack);
    hips.rotation.set(
      pose.lean + walk * 0.05,
      pose.twist + walk * 0.12 * Math.cos(phase),
      pose.sway + walk * 0.04 * Math.sin(phase),
    );
    head.group.position.y = NECK.y * torso.scale.y;
    head.group.rotation.set(
      pose.headNod - pose.lean * 0.5,
      pose.headTurn - walk * 0.1 * Math.cos(phase),
      pose.headTilt - pose.sway * 0.5,
      'YXZ',
    );
    hips.updateMatrix();

    // Travel direction along the stage, seen from the turned body.
    const alongX = THREE.MathUtils.lerp(Math.cos(pose.turn) * pose.heading, 0, pose.forward);
    const alongZ = THREE.MathUtils.lerp(Math.sin(pose.turn) * pose.heading, 1, pose.forward);
    legs.forEach((leg) => {
      const name = leg.side > 0 ? 'left' : 'right';
      const cycle = THREE.MathUtils.euclideanModulo(pose.step + (leg.side > 0 ? 0 : 0.5), 1);
      // First part: planted, sliding back exactly as fast as the body moves on.
      // Second part: swinging forwards through the air.
      const planted = cycle < duty;
      const half = planted ? cycle / duty : (cycle - duty) / (1 - duty);
      const reach = planted ? 1 - 2 * half : -Math.cos(half * Math.PI);
      // The stage isn't scaled, so neither is the distance a planted foot slides back.
      const travel = walk * (pose.stride / 2 / SCALE) * reach;
      const lift = planted ? 0 : walk * Math.sin(half * Math.PI) * (0.15 + 0.23 * run);
      const roll = planted ? 0 : walk * Math.sin(half * Math.PI * 2) * (0.45 + 0.25 * run);
      leg.update(
        hips,
        leg.side * THREE.MathUtils.lerp(pose.stance, 0.15, walk) + alongX * travel,
        lift + pose[`${name}FootY`],
        alongZ * travel + pose[`${name}FootZ`],
        roll - pose.jump * 0.5,
      );
    });

    arms.forEach((arm) => {
      const name = arm.side > 0 ? 'left' : 'right';
      const swing = walk * 0.24 * Math.cos(phase) * -arm.side * pose[`${name}Swing`];
      hand.set(
        pose[`${name}X`] - arm.side * Math.abs(swing) * 0.2,
        pose[`${name}Y`] + Math.abs(swing) * 0.3,
        pose[`${name}Z`] + swing,
      );
      shoulder.set(arm.side * SHOULDER.x, SHOULDER.y + breath * 0.016, 0).applyMatrix4(hips.matrix);
      hand.applyMatrix4(hips.matrix);
      // Elbows point out and back.
      pole.set(arm.side * 0.7 * pose[`${name}Elbow`], -0.35, -0.7).transformDirection(hips.matrix);
      arm.update(shoulder, hand, pole, {
        curl: pose[`${name}Curl`],
        palm: pose[`${name}Palm`],
        upright: pose[`${name}Upright`],
        point: pose[`${name}Point`],
      });
    });
    placeBetween(bothHandsGrip, rightHandGrip, leftHandGrip);
  }

  return {
    object: root,

    /**
     * Attachment points for props: rightHandGrip.add(pen). Each hand's grip is in the
     * palm, where the fingers close. Its axes are the hand's: +y to the wrist, +z to the
     * thumb. So on a hanging arm a prop stands upright and faces forwards, and a handle
     * or stick lies along z. In a hand held out in front, rotation.x = Math.PI / 2 stands
     * a bottle upright.
     *
     * bothHandsGrip is halfway between the two hands and always level, with +x to his
     * left and +z forwards.
     *
     * Props grow with the hero: he is scaled by 1.15.
     */
    rightHandGrip,
    leftHandGrip,
    bothHandsGrip,

    /**
     * Switches the face, at once or part of the way there:
     * setExpression('shocked'), or setExpression('shocked', { from: 'happy', mix: 0.5 }).
     * Pose him first: his eyes find the camera from there.
     */
    setExpression(expression, options = {}) {
      const glance = life.lookAround ? glanceAt(life.time, 0.22, facing) : { x: 0, y: 0 };
      face.setExpression(expression, {
        ...options,
        blink: life.autoBlink ? blinkAt(life.time) : options.blink,
        lookX: (options.lookX ?? 0) + glance.x + life.lookX,
        lookY: (options.lookY ?? 0) + glance.y + life.lookY,
        talk: life.isTalking ? speechAt(life.time) : options.talk,
        time: life.time,
      });
    },

    /** Blinking, glancing, talking, breathing and head turns. See LIFE_DEFAULTS. */
    life,

    /** Poses the whole body. Settings left out take their value from REST_POSE. */
    setPose(settings) {
      applyPose(settings);
      props?.show(null);
    },

    /**
     * Poses him `time` seconds into one of HERO_ACTIONS. `settings` override the
     * action's own pose, and `showProps` adds its example props (bag, box, chair...).
     * Leave it off to attach your own.
     *
     * Looping actions repeat forever and the others hold their last pose. Walks and runs
     * stay on the spot: to travel without sliding feet, pass
     * { slide: time * HERO_ACTIONS.walk.speed }.
     */
    setAction(name, time = 0, { showProps = false, ...settings } = {}) {
      const pose = { ...actionPose(name, time), ...settings };
      if (showProps && !props) {
        // The box waits on the floor exactly where his hands will meet it.
        applyPose(actionPose('lift_heavy', GRAB));
        props = createActionProps({ root, rightHandGrip, leftHandGrip, bothHandsGrip });
      }
      applyPose(pose);
      props?.show(showProps ? name : null, time);
    },
  };
}

/* --------------------------------- Actions -------------------------------- */

const { lerp, clamp, euclideanModulo } = THREE.MathUtils;
const wave = (time, period) => Math.sin((time / period) * Math.PI * 2);

/** Settings for one hand. `x` counts outwards from the middle of the body. */
function hand(name, x, y, z, { curl, palm, swing, elbow, upright, point } = {}) {
  const settings = {
    X: name === 'left' ? x : -x, Y: y, Z: z,
    Curl: curl, Palm: palm, Swing: swing, Elbow: elbow, Upright: upright, Point: point,
  };
  return Object.fromEntries(
    Object.entries(settings).filter(([, value]) => value !== undefined).map(([key, value]) => [name + key, value]),
  );
}
const bothHands = (...settings) => ({ ...hand('left', ...settings), ...hand('right', ...settings) });

const easeInOut = (t) => t * t * (3 - 2 * t);
const easeIn = (t) => t * t;
const easeOut = (t) => t * (2 - t);

/**
 * Blends through poses, [seconds, pose, ease], sorted by time. Settings a pose leaves
 * out are at rest. Before the first and after the last pose, that one holds.
 */
function sequence(time, poses) {
  const next = poses.findIndex(([at]) => at > time);
  if (next === 0) return { ...REST_POSE, ...poses[0][1] };
  if (next < 0) return { ...REST_POSE, ...poses.at(-1)[1] };
  const [start, before] = poses[next - 1];
  const [end, after, ease = easeInOut] = poses[next];
  const mix = ease((time - start) / (end - start));
  const from = { ...REST_POSE, ...before };
  const to = { ...REST_POSE, ...after };
  return Object.fromEntries(Object.keys(REST_POSE).map((key) => [key, lerp(from[key], to[key], mix)]));
}

/** Slow breathing, added to a pose that otherwise stands still. */
function breathe(pose, time, amount = 1) {
  const breath = wave(time, 2.5) * amount;
  return {
    ...pose,
    crouch: pose.crouch + 0.008 * (amount + breath),
    headNod: pose.headNod + breath * 0.012,
    leftY: pose.leftY + breath * 0.012,
    rightY: pose.rightY + breath * 0.012,
  };
}

const STANDING = { ...REST_POSE };
const WALKING = { ...REST_POSE, walk: 1, forward: 1 };
/** Palms flat against the sides of a box in front of the chest. */
const HOLDING = bothHands(0.36, 0.27, 0.42, { curl: 0.12, swing: 0, elbow: 0.45, upright: 1 });
const SEATED = {
  crouch: 0.29,
  hipsBack: 0.31,
  ...bothHands(0.27, 0.25, 0.2, { curl: 0.25, palm: 0.9 }),
};
/** Halfway on or off the chair, weight over the feet. */
const LEANING = {
  crouch: 0.17,
  hipsBack: 0.24,
  lean: 0.5,
  headNod: -0.1,
  ...bothHands(0.36, 0.16, 0.3, { curl: 0.3, palm: 0.5 }),
};
const SQUAT = { crouch: 0.35, hipsBack: 0.24, lean: 0.85, headNod: -0.1, stance: 0.2 };
/** When the hands close on the box, in seconds. */
const GRAB = 1.1;

const carryBag = (side) => (time) => {
  const sign = side === 'left' ? 1 : -1;
  return {
    ...WALKING,
    step: time,
    // Leans away from the weight.
    sway: sign * 0.06,
    headTilt: sign * -0.03,
    ...hand(side, 0.47, 0.01, 0.05, { curl: 0.95, swing: 0.2 }),
  };
};

/**
 * Every action: `pose` gives the settings at a time in seconds, and `expression` suits
 * it. Looping ones repeat after a length that fits evenly into 5 seconds; the others
 * (`once`) finish within 5 and hold. `speed` is the distance walked per second.
 */
export const HERO_ACTIONS = {
  idle: {
    expression: 'happy',
    pose: (time) => {
      const shift = wave(time, 5);
      return breathe({ ...STANDING, sway: shift * 0.02, headTilt: shift * 0.04, headTurn: shift * 0.06 }, time);
    },
  },
  walk: {
    expression: 'happy',
    speed: 2 * REST_POSE.stride,
    pose: (time) => ({ ...WALKING, step: time }),
  },
  run: {
    expression: 'determined',
    speed: (0.58 / RUN_DUTY) * 1.6,
    pose: (time) => {
      const step = time * 1.6;
      const pump = Math.cos(step * Math.PI * 2);
      // Bent elbows, fists pumping from the hips up to the chest.
      const arm = (name, swing) => hand(name, 0.37 - 0.07 * Math.abs(swing), 0.3 + 0.17 * swing, 0.2 + 0.26 * swing, {
        curl: 0.95, swing: 0, elbow: 0.6, upright: 0.5,
      });
      return {
        ...WALKING, run: 1, step, stride: 0.58, crouch: 0.1, lean: 0.3, headNod: -0.08,
        ...arm('left', -pump), ...arm('right', pump),
      };
    },
  },
  carry_bag_left: { expression: 'happy', speed: 2 * REST_POSE.stride, props: ['bag'], pose: carryBag('left') },
  carry_bag_right: { expression: 'happy', speed: 2 * REST_POSE.stride, props: ['bag'], pose: carryBag('right') },
  carry_box_both: {
    expression: 'determined',
    speed: 2 * 0.22,
    props: ['box'],
    pose: (time) => ({ ...WALKING, step: time, stride: 0.22, crouch: 0.02, lean: -0.07, ...HOLDING }),
  },
  lift_heavy: {
    once: true,
    expression: 'determined',
    props: ['box'],
    pose: (time) => {
      const reach = { curl: 0.12, swing: 0, elbow: 0.45, upright: 1 };
      const low = { ...SQUAT, ...bothHands(0.36, 0.41, 0.58, reach) };
      const pose = sequence(time, [
        [0.1, STANDING],
        [0.85, { ...SQUAT, ...bothHands(0.47, 0.42, 0.55, { ...reach, curl: 0 }) }],
        [GRAB, low],
        [1.4, { ...low, crouch: 0.33, headNod: -0.25 }],
        // Straining: the legs push up first, then the back straightens.
        [2.5, { crouch: 0.14, hipsBack: 0.14, lean: 0.36, headNod: -0.2, stance: 0.2, ...bothHands(0.36, 0.24, 0.51, reach) }],
        [3.3, { crouch: 0, lean: -0.12, ...HOLDING }, easeOut],
        [3.8, { crouch: 0.02, lean: -0.07, ...HOLDING }],
      ]);
      const strain = clamp(Math.min((time - GRAB) / 0.3, (3.3 - time) / 0.5), 0, 1);
      return { ...pose, sway: wave(time, 0.125) * 0.012 * strain, headTilt: wave(time, 0.25) * 0.02 * strain };
    },
  },
  sit: {
    once: true,
    expression: 'happy',
    props: ['chair'],
    pose: (time) => breathe(
      sequence(time, [[0.2, STANDING], [0.8, LEANING], [1.4, SEATED, easeOut]]),
      time,
      clamp(time - 1.4, 0, 1) * 0.6,
    ),
  },
  stand: {
    once: true,
    expression: 'happy',
    props: ['chair'],
    pose: (time) => breathe(
      sequence(time, [[0.4, SEATED], [1, LEANING], [1.7, STANDING]]),
      time,
      clamp(time - 1.7, 0, 1),
    ),
  },
  write: {
    expression: 'determined',
    props: ['chair', 'desk', 'pen'],
    pose: (time) => {
      // One line of small strokes from his left to his right, then back for the next.
      const t = euclideanModulo(time, 2.5) / 2.5;
      const back = clamp((t - 0.8) / 0.2, 0, 1);
      const line = t < 0.8 ? t / 0.8 : 1 - easeInOut(back);
      const writing = t < 0.8 ? Math.sin(Math.PI * clamp(t / 0.8, 0, 1)) ** 0.5 : 0;
      const stroke = wave(time, 0.25);
      return breathe({
        ...STANDING, ...SEATED,
        lean: 0.2, headNod: 0.16, headTurn: 0.08 - 0.12 * line, headTilt: 0.05,
        ...hand('left', 0.41, 0.43, 0.44, { curl: 0.1, palm: 1, elbow: 1.2 }),
        ...hand('right', 0.16 + 0.1 * line, 0.42 + 0.03 * Math.sin(back * Math.PI), 0.46 + 0.012 * stroke * writing, {
          curl: 0.75, palm: 0.6, elbow: 1.2,
        }),
      }, time, 0.3);
    },
  },
  eat: {
    expression: 'happy',
    props: ['food'],
    pose: (time) => {
      const t = euclideanModulo(time, 2.5);
      const low = hand('right', 0.3, 0.3, 0.42, { curl: 0.5, upright: 1, elbow: 1 });
      const high = hand('right', 0.28, 0.95, 0.52, { curl: 0.5, upright: 1, elbow: 1.8 });
      const pose = sequence(t, [
        [0.1, low],
        [0.7, { ...high, headNod: 0.06 }],
        [0.95, { ...high, headNod: 0.14 }],
        [1.5, low],
      ]);
      const chew = clamp(Math.min((t - 1.1) / 0.2, (2.4 - t) / 0.2), 0, 1);
      return { ...pose, headNod: pose.headNod + 0.03 * chew * wave(t, 0.3125), headTilt: 0.05 * chew };
    },
  },
  drink: {
    expression: 'happy',
    props: ['cup'],
    pose: (time) => {
      const t = euclideanModulo(time, 5);
      const low = hand('right', 0.3, 0.3, 0.42, { curl: 0.55, upright: 1, elbow: 1 });
      const high = hand('right', 0.3, 0.93, 0.49, { curl: 0.55, upright: 1, elbow: 1.8 });
      const pose = sequence(t, [
        [0.6, low],
        [1.5, high],
        // Tips his head and back along with the cup.
        [2, { ...high, rightUpright: 1.4, lean: -0.06, headNod: -0.1 }],
        [3.2, { ...high, rightUpright: 1.6, lean: -0.09, headNod: -0.14 }],
        [4.2, low],
      ]);
      return breathe(pose, time, 0.5);
    },
  },
  point: {
    expression: 'excited',
    pose: (time) => {
      const jab = Math.max(0, wave(time, 1.25)) ** 2;
      return breathe({
        ...STANDING, lean: 0.04 + 0.03 * jab,
        ...hand('right', 0.34, 0.62, 0.58 + 0.06 * jab, { curl: 1, point: 1, upright: 0.8, elbow: 0.3 }),
      }, time);
    },
  },
  wave: {
    expression: 'happy',
    pose: (time) => {
      const side = wave(time, 0.625);
      return breathe({
        ...STANDING, headTilt: -0.08, sway: 0.03,
        ...hand('right', 0.66 - side * 0.13, 1.12 + side * 0.02, 0.16, { curl: 0.02, palm: 1 }),
      }, time);
    },
  },
  jump: {
    expression: 'excited',
    pose: (time) => {
      const t = euclideanModulo(time, 1.25);
      const ready = { crouch: 0.17, hipsBack: 0.08, lean: 0.28, ...bothHands(0.48, 0.1, -0.16, { curl: 0.6 }) };
      const high = bothHands(0.64, 1.1, 0.12, { curl: 0.05, palm: 1 });
      const air = clamp((t - 0.42) / 0.45, 0, 1);
      return {
        ...sequence(t, [
          [0, STANDING],
          [0.28, ready],
          // The arms swing up in front of him.
          [0.42, { lean: 0.06, ...bothHands(0.52, 0.45, 0.42, { curl: 0.3, palm: 0.5 }) }],
          [0.64, { ...high, leftFootY: 0.07, rightFootY: 0.07 }],
          [0.87, bothHands(0.6, 0.6, 0.2, { curl: 0.1, palm: 0.5 })],
          [0.99, { crouch: 0.14, hipsBack: 0.06, lean: 0.18, ...bothHands(0.52, 0.16, 0.16) }, easeOut],
          [1.25, STANDING],
        ]),
        jump: 0.55 * 4 * air * (1 - air),
      };
    },
  },
  fall: {
    once: true,
    expression: 'shocked',
    pose: (time) => {
      const flail = (x, y, z) => bothHands(x, y, z, { curl: 0, palm: 1 });
      const down = { pitch: -1.4, slide: 1.45, headNod: 0.1, ...flail(0.64, 0.72, -0.08) };
      const pose = sequence(time, [
        [0.25, STANDING],
        // His feet shoot away from under him...
        [0.5, { pitch: -0.25, slide: 0.35, lean: 0.25, leftFootY: 0.1, leftFootZ: 0.2, ...flail(0.62, 0.85, 0.3) }],
        [0.95, { ...down, headNod: 0.25, leftFootY: 0.3, leftFootZ: 0.26, rightFootY: 0.2, rightFootZ: 0.16 }, easeIn],
        // ...he bounces once and stays down, one knee up.
        [1.15, { ...down, jump: 0.1, leftFootY: 0.3, leftFootZ: 0.3, rightFootY: 0.24, rightFootZ: 0.26 }, easeOut],
        [1.35, { ...down, leftFootY: 0.24, leftFootZ: 0.1, rightFootY: 0.06 }, easeIn],
        [1.8, { ...down, leftFootY: 0.2 }],
      ]);
      return { ...pose, headTurn: wave(time, 2.5) * 0.12 * clamp(time - 1.8, 0, 1) };
    },
  },
};

/** The settings for setPose() at `time` seconds into an action. */
export function actionPose(name, time = 0) {
  if (!Object.hasOwn(HERO_ACTIONS, name)) {
    throw new Error(`Unknown action "${name}". Use one of: ${Object.keys(HERO_ACTIONS).join(', ')}.`);
  }
  return { ...REST_POSE, ...HERO_ACTIONS[name].pose(time) };
}

const placing = { right: vec(), left: vec(), x: vec(), y: vec(), z: vec(), matrix: new THREE.Matrix4() };

/** Puts `target` halfway between the hands' grips, upright and turned along with them. */
function placeBetween(target, rightGrip, leftGrip) {
  const { right, left, x, y, z, matrix } = placing;
  for (const [point, grip] of [[right, rightGrip], [left, leftGrip]]) {
    grip.parent.updateMatrix();
    point.copy(grip.position).applyMatrix4(grip.parent.matrix);
  }
  target.position.addVectors(right, left).multiplyScalar(0.5);
  x.subVectors(left, right).setY(0);
  // Hands right above each other don't say which way to turn.
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  x.normalize();
  y.copy(UP);
  z.crossVectors(x, y);
  target.quaternion.setFromRotationMatrix(matrix.makeBasis(x, y, z));
}

/* ------------------------------ Example props ----------------------------- */

const SEAT_HEIGHT = 0.42;
const DESK_HEIGHT = 0.83;
const PEN_NIB = 0.16;
const PEN_AXIS = vec(-0.3, 0.8, -0.4).normalize();

/**
 * Simple props for previewing the actions, attached to the grips like any other.
 * Call it while he is posed at GRAB: that is where the box stands on the floor.
 */
function createActionProps({ root, rightHandGrip, leftHandGrip, bothHandsGrip }) {
  const wood = toonMaterial('#C98B54');
  const paper = toonMaterial('#FFFFFF');
  const dark = toonMaterial('#4A3A5E');
  const block = (parent, [width, height, depth], [x, y, z], material) => {
    const radius = Math.min(width, height, depth) * 0.25;
    const mesh = toonMesh(new RoundedBoxGeometry(width, height, depth, 3, radius), material, { outline: 0 });
    // The box's own normals are split at its seams, so ink it with a slightly larger one.
    const ink = new THREE.Mesh(
      new RoundedBoxGeometry(width + 0.024, height + 0.024, depth + 0.024, 3, radius + 0.012),
      new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide, toneMapped: false }),
    );
    mesh.add(ink);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const group = (parent) => {
    const object = new THREE.Group();
    object.visible = false;
    parent.add(object);
    return object;
  };

  const bag = group(rightHandGrip);
  bag.add(toonMesh(
    tubeGeometry([vec(0, -0.1, -0.11), vec(0, -0.02, -0.1), vec(0, 0, 0), vec(0, -0.02, 0.1), vec(0, -0.1, 0.11)], 0.02),
    dark,
    { outline: 0.009 },
  ));
  block(bag, [0.15, 0.34, 0.52], [0, -0.27, 0], toonMaterial('#B5643C'));
  block(bag, [0.17, 0.05, 0.07], [0, -0.2, 0.13], toonMaterial('#FFC93C'));
  block(bag, [0.17, 0.05, 0.07], [0, -0.2, -0.13], toonMaterial('#FFC93C'));

  // As wide as the gap between the palms, and resting on the floor when he grabs it.
  const box = group(bothHandsGrip);
  const inRoot = (grip) => grip.position.clone().applyMatrix4(grip.parent.matrix);
  const gap = inRoot(rightHandGrip).distanceTo(inRoot(leftHandGrip));
  const boxHeight = 0.46;
  const boxBody = group(box);
  boxBody.visible = true;
  boxBody.position.y = boxHeight / 2 + 0.014 - bothHandsGrip.position.y;
  block(boxBody, [gap, boxHeight, 0.42], [0, 0, 0], toonMaterial('#D9A066'));
  block(boxBody, [0.1, boxHeight + 0.01, 0.43], [0, 0, 0], toonMaterial('#F3D9A4'));
  const boxOnFloor = { position: bothHandsGrip.position.clone(), quaternion: bothHandsGrip.quaternion.clone() };

  const pen = group(rightHandGrip);
  pen.add(
    toonMesh(tubeGeometry([vec(0, 0.16, 0), vec(0, 0, 0), vec(0, -0.12, 0)], 0.018), toonMaterial('#4D96FF'), { outline: 0.008 }),
    toonMesh(tubeGeometry([vec(0, -0.11, 0), vec(0, -PEN_NIB, 0)], (t) => 0.016 * (1 - t) + 0.003), dark, { outline: 0.006 }),
  );

  // Held around the side, so the middle is further out from the palm.
  const cup = group(rightHandGrip);
  const cupBody = toonMesh(
    latheGeometry([[0.001, -0.11], [0.075, -0.11], [0.085, -0.1], [0.098, 0.11], [0.085, 0.115], [0.08, 0.09], [0.001, 0.09]]
      .map(([x, y]) => ({ x, y }))),
    toonMaterial('#FF6B6B'),
    { outline: 0.01 },
  );
  cupBody.position.x = 0.085;
  cup.add(cupBody);
  cup.rotation.x = Math.PI / 2;

  const food = group(rightHandGrip);
  const apple = toonMesh(blobGeometry(0.1, 0.095, 0.1, { squareness: 0.1 }), toonMaterial('#E8453C'), { outline: 0.01 });
  const stem = toonMesh(tubeGeometry([vec(0, 0.08, 0), vec(0.005, 0.11, 0), vec(0.02, 0.14, 0)], 0.01), dark, { outline: 0 });
  food.add(apple, stem);
  food.position.x = 0.075;
  food.rotation.x = Math.PI / 2;

  const chair = group(root);
  block(chair, [0.6, 0.06, 0.56], [0, SEAT_HEIGHT - 0.03, -0.45], wood);
  block(chair, [0.56, 0.2, 0.05], [0, 0.88, -0.78], wood);
  for (const x of [-0.25, 0.25]) {
    block(chair, [0.055, SEAT_HEIGHT - 0.07, 0.055], [x, (SEAT_HEIGHT - 0.05) / 2 + 0.01, -0.22], wood);
    block(chair, [0.055, 0.95, 0.055], [x, 0.49, -0.78], wood);
  }

  const desk = group(root);
  block(desk, [1.3, 0.06, 0.62], [0, DESK_HEIGHT - 0.03, 0.43], wood);
  for (const x of [-0.58, 0.58]) {
    for (const z of [0.19, 0.67]) {
      block(desk, [0.06, DESK_HEIGHT - 0.08, 0.06], [x, (DESK_HEIGHT - 0.06) / 2 + 0.01, z], wood);
    }
  }
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.008, 0.42), paper);
  sheet.receiveShadow = true;
  sheet.position.set(-0.03, DESK_HEIGHT + 0.006, 0.4);
  desk.add(sheet);

  const all = { bag, box, pen, cup, food, chair, desk };
  return {
    /** Shows the props of one action, or none with null. */
    show(name, time) {
      const shown = HERO_ACTIONS[name]?.props ?? [];
      for (const [key, prop] of Object.entries(all)) prop.visible = shown.includes(key);

      if (bag.visible) {
        const grip = name === 'carry_bag_left' ? leftHandGrip : rightHandGrip;
        grip.add(bag);
        // Hangs straight down, however the arm swings.
        bag.quaternion.copy(grip.parent.quaternion).invert();
      }
      if (box.visible) {
        const waiting = name === 'lift_heavy' && time < GRAB;
        (waiting ? root : bothHandsGrip).add(box);
        box.position.set(0, 0, 0);
        box.quaternion.identity();
        if (waiting) {
          box.position.copy(boxOnFloor.position);
          box.quaternion.copy(boxOnFloor.quaternion);
        }
      }
      if (pen.visible) {
        // Leans back over his hand, with the nib on the paper.
        const { matrix, quaternion } = rightHandGrip.parent;
        const above = pen.position.set(0, 0, 0).add(rightHandGrip.position).applyMatrix4(matrix).y - DESK_HEIGHT - 0.014;
        pen.quaternion.copy(quaternion).invert();
        const axis = PEN_AXIS.clone().applyQuaternion(pen.quaternion);
        pen.position.copy(axis).multiplyScalar(PEN_NIB - above / PEN_AXIS.y);
        pen.quaternion.setFromUnitVectors(UP, axis);
      }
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

  // Just off the palm, in the loop the curled fingers make.
  const grip = new THREE.Group();
  grip.name = side > 0 ? 'leftHandGrip' : 'rightHandGrip';
  grip.position.set(-side * GRIP_DEPTH, -0.185, 0);
  hand.group.add(grip);

  const joint = vec();
  const along = vec();
  const thumb = vec();
  const across = vec();
  const matrix = new THREE.Matrix4();

  return {
    side,
    grip,
    objects: [sleeve.mesh, hand.group],
    update(shoulder, target, pole, { curl, palm, upright, point }) {
      solveJoint(shoulder, target, ARM_BONE, pole, joint);
      sleeve.update(shoulder, joint, target);

      // The hand continues the forearm; `palm` and `upright` roll it around that line.
      along.subVectors(joint, target).normalize();
      thumb.set(-side * palm, Math.abs(along.z) * 0.9, 1 - palm).lerp(UP, upright);
      thumb.addScaledVector(along, -thumb.dot(along)).normalize();
      across.crossVectors(along, thumb);
      hand.group.position.copy(target);
      hand.group.quaternion.setFromRotationMatrix(matrix.makeBasis(across, along, thumb));
      hand.curl(curl, point);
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
  let currentPoint = null;
  return {
    group,
    /** Curls the fingers. `point` keeps the index finger out of it. */
    curl(curled, point) {
      if (curled === current && point === currentPoint) return;
      current = curled;
      currentPoint = point;
      for (const [i, { base, length, thumb, sweep, points, radii }] of fingers.entries()) {
        const amount = i === 0 ? curled * (1 - point) : curled;
        const step = length / (SAMPLES - 1);
        points[0].copy(base);
        for (let j = 1; j < SAMPLES; j += 1) {
          const bent = amount * (0.35 + (j / (SAMPLES - 1)) * (thumb ? 1 : 2.5));
          // The thumb starts out pointing away from the fingers.
          const out = thumb ? 0.75 * (1 - amount * 0.8) : base.z * 2.6 * (1 - amount);
          points[j].copy(points[j - 1]).add({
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
