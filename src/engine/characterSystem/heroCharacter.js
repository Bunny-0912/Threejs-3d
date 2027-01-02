import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { characterPreset, DEFAULT_CHARACTER, LOOK_KEYS } from './characterPresets.js';
import { createFaceTexture, DEFAULT_EXPRESSION, projectFaceUVs } from './faceTexture.js';
import { createHeadwear } from './headwear.js';
import { clothMaterial, blobGeometry, headMaterial, OUTLINE_COLOR, ribTexture, skinMaterial, Sweep, toonMaterial, toonMesh, tubeGeometry } from './toon.js';

/*
 * The 3D toon hero, and everyone else in characterPresets.js: they share his body, so what
 * is said about him here goes for all of them. He stands on his origin, looks towards +z and is about 3.25 units
 * tall. His left is +x, so `side` is +1 for left and -1 for right.
 *
 * Sizes below are before SCALE, which enlarges all of him. Body parts above the legs
 * are measured from the hips.
 *
 * Props: add any Object3D to `rightHandGrip`, `leftHandGrip` or `bothHandsGrip`.
 * Actions: setAction('carry_box_both', time). HERO_ACTIONS lists them all.
 * Clothes and skin: setLook({ outfitStyle: 'hoodie', skinColor: '#FDE2D2' }), also per scene.
 * Small lifelike movements: set `life.time` before each frame. See LIFE_DEFAULTS.
 */

const GOLD = '#FFC93C';

const SCALE = 1.15;
const HIP_HEIGHT = 0.92;
const HEAD_RADIUS = 0.55;
const HEAD_CENTER = HEAD_RADIUS - 0.02; // Above the neck.
/** Scales the finished head, hair and hat included, to a third of his height. */
const HEAD_SIZE = 0.79;
/** Base of the neck, from the hips: the middle of the collar. The head turns around it. */
const NECK = { y: 0.825, z: -0.03 };
const SHOULDER = { x: 0.255, y: 0.63 };
const ARM_BONE = 0.345;
const LEG_BONE = 0.31;
const ANKLE_HEIGHT = 0.3;
// The torso's width and its depth, front to back, compared with its profile's radius.
const TORSO_WIDTH = 0.7225;
const TORSO_DEPTH = 0.697;

/** His size for things built around him, like vehicles. `height` is the teen's with a head of HEAD_RADIUS. */
export const RIG = { scale: SCALE, hipHeight: HIP_HEIGHT, height: SCALE * (HIP_HEIGHT + NECK.y + HEAD_CENTER + HEAD_RADIUS) };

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
  // 1 puts each foot where the scene says instead of along the walk: GoX and GoZ are its place
  // on the stage, seen from his, and Air runs from 0 to 1 while it swings through the air.
  grounded: 0,
  leftGoX: 0, leftGoZ: 0, leftAir: 0, rightGoX: 0, rightGoZ: 0, rightAir: 0,
  forward: 0, // 1 steps the way he faces instead of along x.
  run: 0, // Turns the walk into a run, with both feet off the floor between steps.
  hipsBack: 0, // Moves the hips behind the feet, to squat or sit.
  // Tips all of him over, feet first: negative falls on his back, positive on his
  // front. He stays on top of the floor.
  pitch: 0,
  slide: 0, // Moves him the way he faces.
  // Each foot, added to the walk: up and forwards.
  leftFootY: 0, leftFootZ: 0, rightFootY: 0, rightFootZ: 0,
  // Also for each foot: sideways (positive is his left), and its tilt in radians, where
  // negative lifts the toes. legAt() works these out for a raised leg.
  leftFootX: 0, leftFootRoll: 0, rightFootX: 0, rightFootRoll: 0,
  kneesUp: 0, // 1 points the knees up instead of forwards, to sit on a bike.
  hipsX: 0, // Shifts his weight sideways over his feet. Positive is his left.
  altitude: 0, // Height in the sky. Unlike `jump`, it leaves the feet alone.
  bank: 0, // Leans all of him sideways around his feet, like a motorcycle in a curve.
  shrug: 0, // Raises the shoulders.
  asleep: 0, // 1 shuts his eyes and keeps his head still.
  // Each hand: position, finger curl from 0 to 1, and palm from 0 (facing the body)
  // to 1 (facing forwards when raised).
  leftX: 0.43, leftY: 0.02, leftZ: 0.1, leftCurl: 0.35, leftPalm: 0,
  rightX: -0.43, rightY: 0.02, rightZ: 0.1, rightCurl: 0.35, rightPalm: 0,
  // Each arm: how much it swings while walking, how far the elbow sticks out, how much
  // the thumb is kept on top (1 holds things level, more tips them towards him), a
  // stretched index finger, a stretched thumb, an elbow hanging below the hand, and a
  // palm facing down with the thumb inwards, as on handlebars.
  leftSwing: 1, leftElbow: 1, leftUpright: 0, leftPoint: 0, leftThumb: 0, leftDrop: 0, leftBar: 0,
  rightSwing: 1, rightElbow: 1, rightUpright: 0, rightPoint: 0, rightThumb: 0, rightDrop: 0, rightBar: 0,
  // Also for each arm: 1 turns the thumb of a raised hand back towards the chest, with the
  // palm inwards, as in a boxer's guard. AtGrip 1 makes the hand's position that of its
  // grip instead of its wrist, to put it exactly on a handle.
  leftBack: 0, leftAtGrip: 0, rightBack: 0, rightAtGrip: 0,
};

/**
 * Small movements that keep him alive, added to any pose, action or expression. All are
 * functions of `time`, so set it to the video's time before posing him. Everything but
 * the blinks repeats after 5 seconds, so videos of 5, 10, 15... seconds loop cleanly.
 */
export const LIFE_DEFAULTS = {
  time: 0, // Seconds into the video.
  autoBlink: true, // A blink every 3 seconds, instead of any the scene asks for.
  blink: null, // 0 open to 1 closed, instead of those automatic blinks.
  lookAround: true, // The eyes glance left, right, up and at the camera.
  lookX: 0, lookY: 0, // Added to the glances, -1 to 1: positive is screen right and up.
  isTalking: false, // Moves the mouth, and any hand that is free, with a shrug now and then.
  mouth: null, // While talking: the lips of a recording, { open, round } from 0 to 1.
  gestures: 1, // Strength of the talking hands.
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

/** Conversational hands, nods and a shrug, repeating every 5 seconds. Changes `pose`. */
function addTalkingGestures(pose, time, strength = 1) {
  const t = euclideanModulo(time, GLANCES_LENGTH);
  const during = (from, to) => THREE.MathUtils.smoothstep(t, from, from + 0.35)
    * (1 - THREE.MathUtils.smoothstep(t, to - 0.4, to));
  const both = during(3.2, 4.7);
  const gesture = { right: Math.max(during(0.2, 2), both), left: Math.max(during(1.7, 3.1), both) };
  const beat = wave(time, 0.625);
  const upright = (1 - Math.abs(Math.sin(pose.pitch))) * (1 - pose.asleep) * strength;
  const shrug = during(3.4, 4.3) * upright;

  for (const name of ['left', 'right']) {
    // Only a relaxed hand by his side joins in, never one that holds or hits something.
    const away = Math.hypot(...['X', 'Y', 'Z'].map((axis) => pose[name + axis] - REST_POSE[name + axis]));
    const free = (1 - THREE.MathUtils.smoothstep(away, 0.05, 0.3))
      * (1 - THREE.MathUtils.smoothstep(pose[`${name}Curl`], 0.5, 0.8));
    const open = hand(name, 0.44 + 0.06 * shrug, 0.36 + 0.05 * beat + 0.06 * shrug, 0.36, {
      curl: 0.15, palm: -0.8, swing: 0,
    });
    const amount = gesture[name] * free * upright;
    for (const [key, value] of Object.entries(open)) pose[key] = lerp(pose[key], value, amount);
  }
  pose.shrug += 0.8 * shrug;
  pose.headTilt += 0.07 * shrug;
  pose.headNod += 0.02 * beat * Math.max(gesture.left, gesture.right) * upright;
}

/** How far back in time the drawstrings remember his movement, in seconds. */
export const TRAIL = [0.12, 0.28];

/**
 * How far his movement leaves the drawstrings behind. `trail` holds his poses at the times
 * in TRAIL: the strings drag after the latest movement and swing back from the one before.
 * Being a function of poses, not of the last frame drawn, it is the same in every export.
 */
function dragOf(pose, trail) {
  const drag = { x: 0, y: 0, z: 0 };
  let after = pose;
  trail.forEach((past, i) => {
    const before = { ...REST_POSE, ...past };
    const now = after;
    const moved = (key) => (now[key] - before[key]) * (i === 0 ? 1 : -0.45);
    drag.x += moved('sway') * 0.5 - (moved('turn') + moved('twist')) * 0.33 - moved('hipsX');
    drag.y += moved('crouch') - moved('jump') - moved('altitude');
    drag.z += moved('hipsBack') - moved('lean') * 0.5;
    after = before;
  });
  // Dropping down makes them fly up, away from the chest.
  drag.z += Math.max(0, drag.y) * 0.6;
  return drag;
}

/** Clothes only: nothing here knows the skin's color, nor the skin theirs. */
function clothMaterials(outfit) {
  return {
    hoodie: toonMaterial(outfit.top),
    sleeves: clothMaterial(outfit.sleeves ?? outfit.top, { gloss: true }),
    joggers: clothMaterial(outfit.pants),
    skirt: toonMaterial(outfit.skirt?.color ?? outfit.pants),
    sneaker: toonMaterial(outfit.shoes),
    sole: toonMaterial(outfit.sole),
    lace: toonMaterial(outfit.lace),
    seam: new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, toneMapped: false }),
  };
}

/** Frees an object and everything in it, except the materials in `keep`. */
function discard(object, keep = []) {
  object.removeFromParent();
  object.traverse(({ geometry, material }) => {
    geometry?.dispose();
    for (const item of [material ?? []].flat()) {
      if (keep.includes(item)) continue;
      item.map?.dispose();
      item.dispose();
    }
  });
}

/**
 * Creates the hero, or anyone else from CHARACTER_PRESETS. Pass another character's `life`
 * to share its settings. `look` replaces parts of the preset's look: see setLook().
 */
export function createHeroCharacter(character = DEFAULT_CHARACTER, { life = { ...LIFE_DEFAULTS }, look = {}, flatLids } = {}) {
  const preset = characterPreset(character, look);
  const body = flatLids === undefined ? preset : { ...preset, flatLids };
  const bodyScale = SCALE * body.height;
  const skin = skinMaterial(body.skinColor);

  const root = new THREE.Group();
  root.scale.set(bodyScale * body.width, bodyScale, bodyScale);
  const hips = new THREE.Group();
  const head = createHead(body);
  const headTop = new THREE.Box3().setFromObject(head.group).max.y;
  hips.add(head.group);
  root.add(hips);
  const arms = [-1, 1].map((side) => createArm(side, skin, body.ring && side > 0));
  for (const arm of arms) root.add(...arm.objects);

  // Everything he wears, and can change.
  let pelvis;
  let torso;
  let drawstrings;
  let legs;
  let skirt;
  let worn = []; // All of it that isn't on his arms.
  let storyLook = { ...look };
  let wornOutfit = null;
  let lastPose = null;

  function dress(outfit) {
    worn.forEach((part) => discard(part, [skin]));
    const materials = { ...clothMaterials(outfit), skin };
    pelvis = toonMesh(blobGeometry(0.272, 0.2, 0.255, { squareness: 0.15 }), materials.skirt);
    pelvis.position.y = -0.03;
    ({ group: torso, drawstrings } = createTorso(materials, outfit));
    hips.add(pelvis, torso);
    arms.forEach((arm) => arm.dress(materials, outfit));
    legs = [-1, 1].map((side) => createLeg(side, materials, outfit));
    skirt = outfit.skirt && createSkirt(legs, outfit.skirt.length, materials);
    const lower = legs.flatMap((leg) => leg.objects);
    if (skirt) lower.push(skirt.mesh);
    root.add(...lower);
    worn = [pelvis, torso, ...lower];
  }

  /** Puts on the story's look, under whatever the interface tries out. */
  function refreshLook() {
    const { skinColor, outfit } = characterPreset(character, storyLook);
    skin.color.set(skinColor);
    head.face.setSkinColor(skinColor);
    const signature = JSON.stringify(outfit);
    if (signature === wornOutfit) return;
    wornOutfit = signature;
    dress(outfit);
    if (lastPose) applyPose(...lastPose); // New clothes still have to follow the body.
  }

  const face = head.face;
  face.setExpression(DEFAULT_EXPRESSION);

  // Lets an interface find these settings through the scene.
  root.name = 'hero';
  root.userData.life = life;
  root.userData.refreshLook = refreshLook;
  let facing = 0; // Which way the head points, before it follows a glance.
  let asleep = 0;
  let gaze = null; // Where an action keeps his eyes, instead of glancing around.

  const shoulder = vec();
  const hand = vec();
  const pole = vec();
  const backwards = vec();
  const hanging = vec();
  const posture = new THREE.Quaternion();
  const upright = new THREE.Matrix4(); // The hips without an elder's stoop.
  const stooped = vec();

  const [rightHandGrip, leftHandGrip] = arms.map((arm) => arm.grip);
  const bothHandsGrip = new THREE.Group();
  bothHandsGrip.name = 'bothHandsGrip';
  root.add(bothHandsGrip);
  let props = null; // Built by the first action that shows one.
  refreshLook();

  function applyPose(settings, trail = []) {
    lastPose = [settings, trail];
    const pose = { ...REST_POSE, ...settings };
    const drag = dragOf(pose, trail);
    if (life.isTalking) addTalkingGestures(pose, life.time, life.gestures);
    asleep = pose.asleep;

    const breath = wave(life.time, 2.5) * life.breathing;
    // His weight moves from foot to foot only while he stands on both: not when walking,
    // sitting, crouching, lying down or flying.
    const standing = (1 - pose.walk)
      * (1 - THREE.MathUtils.smoothstep(pose.crouch, 0.05, 0.25))
      * (1 - Math.abs(Math.sin(pose.pitch)))
      * (1 - THREE.MathUtils.smoothstep(pose.altitude, 0, 0.3));
    const shift = wave(life.time, GLANCES_LENGTH) * life.breathing * standing;
    pose.sway += shift * 0.014;
    torso.scale.set(1 + breath * 0.01, 1 + breath * 0.014, 1 + breath * 0.03);

    facing = pose.turn + pose.twist + pose.headTurn;
    const glance = life.headTurning && !asleep && !gaze ? glanceAt(life.time, 0.6, facing) : { x: 0, y: 0 };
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
      pose.x + Math.sin(pose.turn) * pose.slide * body.height,
      (pose.jump + pose.altitude + clearance) * body.height,
      Math.cos(pose.turn) * pose.slide * body.height,
    );
    root.rotation.set(pose.pitch, pose.turn, pose.bank, 'YXZ');
    hips.position.set(pose.hipsX + shift * 0.02, HIP_HEIGHT - 0.035 * walk - pose.crouch + bounce, -pose.hipsBack);
    hips.rotation.set(
      pose.lean + walk * 0.05,
      pose.twist + walk * 0.12 * Math.cos(phase),
      pose.sway + walk * 0.04 * Math.sin(phase),
    );
    hips.updateMatrix();
    upright.copy(hips.matrix);
    // Elders bend forwards, unless they lie down. Their hands stay where the action needs them.
    const stoop = body.hunch * (1 - Math.abs(Math.sin(pose.pitch)));
    hips.rotation.x += stoop;
    head.group.position.y = NECK.y * torso.scale.y;
    head.group.rotation.set(
      pose.headNod - pose.lean * 0.5 - stoop * 0.7,
      pose.headTurn - walk * 0.1 * Math.cos(phase),
      pose.headTilt - pose.sway * 0.5,
      'YXZ',
    );
    hips.updateMatrix();

    // The drawstrings hang down whichever way he leans, and lag behind his movement.
    posture.copy(root.quaternion).multiply(hips.quaternion).invert();
    hanging.set(0, -DRAWSTRING_LENGTH, 0).applyQuaternion(posture);
    const idle = wave(life.time, 2.5) * 0.012 * life.breathing;
    const swinging = walk * (1 + run);
    drawstrings.forEach((string) => string.update(
      hanging.x + drag.x + idle + swinging * 0.03 * Math.sin(phase - 0.8),
      hanging.z + drag.z + swinging * 0.025 * (1 + Math.sin(phase * 2 - 0.8 + string.side * 0.3)),
    ));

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
      // A walking foot takes off and lands at the speed of the floor, so the leg never
      // stops between steps.
      const swingReach = lerp(
        -1 - 2 * half + 12 * half ** 2 - 8 * half ** 3,
        -Math.cos(half * Math.PI),
        run,
      );
      const reach = planted ? 1 - 2 * half : swingReach;
      // The stage isn't scaled, so neither is the distance a planted foot slides back.
      const travel = walk * (pose.stride / 2 / bodyScale) * reach;
      const airborne = pose.grounded ? pose[`${name}Air`] : planted ? 0 : half;
      const lifted = pose.grounded ? 1 : walk;
      const lift = airborne && lifted * Math.sin(airborne * Math.PI) * (0.15 + 0.23 * run);
      const roll = airborne && lifted * Math.sin(airborne * Math.PI * 2) * (0.45 + 0.25 * run);
      let footX = leg.side * THREE.MathUtils.lerp(pose.stance, 0.15, walk) + alongX * travel;
      let footZ = alongZ * travel;
      if (pose.grounded) {
        // From the stage into his own, turned and scaled directions.
        const [goX, goZ] = [pose[`${name}GoX`], pose[`${name}GoZ`]];
        footX = (goX * Math.cos(pose.turn) - goZ * Math.sin(pose.turn)) / bodyScale / body.width;
        footZ = (goX * Math.sin(pose.turn) + goZ * Math.cos(pose.turn)) / bodyScale;
      }
      leg.update(
        hips,
        footX + pose[`${name}FootX`],
        lift + pose[`${name}FootY`],
        footZ + pose[`${name}FootZ`],
        roll - pose.jump * 0.5,
        pose[`${name}FootRoll`],
        pose.kneesUp,
      );
    });
    skirt?.update(hips);

    // A little upwards, so a hand held straight out still has its thumb on top.
    backwards.set(0, 0.35, -1).transformDirection(hips.matrix);
    arms.forEach((arm) => {
      const name = arm.side > 0 ? 'left' : 'right';
      const swing = walk * 0.24 * Math.cos(phase) * -arm.side * pose[`${name}Swing`];
      hand.set(
        pose[`${name}X`] - arm.side * Math.abs(swing) * 0.2,
        pose[`${name}Y`] + Math.abs(swing) * 0.3,
        pose[`${name}Z`] + swing,
      );
      shoulder.set(arm.side * SHOULDER.x, SHOULDER.y + breath * 0.016 + pose.shrug * 0.07, 0).applyMatrix4(hips.matrix);
      // A hand at the head keeps touching it, whatever the head's size and stoop.
      const atHead = 1 - THREE.MathUtils.smoothstep(
        Math.hypot(hand.x, hand.y - NECK.y - HEAD_CENTER, hand.z - NECK.z) / HEAD_RADIUS, 1.6, 2,
      );
      const spread = lerp(1, body.headScale * HEAD_SIZE, atHead);
      hand.set(hand.x * spread, NECK.y + (hand.y - NECK.y) * spread, NECK.z + (hand.z - NECK.z) * spread);
      stooped.copy(hand).applyMatrix4(hips.matrix);
      hand.applyMatrix4(upright).lerp(stooped, atHead);
      // Elbows point out and back.
      const drop = pose[`${name}Drop`];
      pole.set(
        arm.side * lerp(0.7, 0.35, drop) * pose[`${name}Elbow`],
        lerp(-0.35, -1, drop),
        lerp(-0.7, 0.1, drop),
      ).transformDirection(hips.matrix);
      arm.update(shoulder, hand, pole, {
        curl: pose[`${name}Curl`],
        palm: pose[`${name}Palm`],
        upright: pose[`${name}Upright`],
        point: pose[`${name}Point`],
        thumbOut: pose[`${name}Thumb`],
        bar: pose[`${name}Bar`],
        back: pose[`${name}Back`],
        backwards,
        hips,
        atGrip: pose[`${name}AtGrip`],
      });
    });
    placeBetween(bothHandsGrip, rightHandGrip, leftHandGrip);
  }

  return {
    object: root,

    /** Size compared with the hero, who is 1. */
    height: body.height,

    /** How much wider than his height suggests he is. */
    width: body.width,

    /** From his hips to the top of his hair or hat, before RIG.scale and `height`. */
    headTop,

    /** Frees everything he is made of. Remove him from the scene first. */
    dispose() {
      discard(root);
    },

    /**
     * Changes his skin or clothes, for a scene or for good. Settings left out are the
     * preset's own, and none depends on another:
     * setLook({ skinColor, outfitStyle, bottoms, topColor, pantsColor, shoeColor }).
     * A story may call it in every update(): it only does something when the look changes.
     * What the interface's menus choose goes before it.
     */
    setLook(look = {}) {
      if (LOOK_KEYS.every((key) => look[key] === storyLook[key])) return;
      const previous = storyLook;
      storyLook = { ...look };
      try {
        refreshLook();
      } catch (error) {
        storyLook = previous;
        throw error;
      }
    },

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
     * Props grow with the character: the hero is scaled by 1.15, and others also by `height`.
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
      const glance = gaze ?? (life.lookAround && !asleep ? glanceAt(life.time, 0.22, facing) : { x: 0, y: 0 });
      face.setExpression(expression, {
        ...options,
        blink: Math.max(asleep, life.blink ?? (life.autoBlink ? blinkAt(life.time) : options.blink) ?? 0),
        lookX: (options.lookX ?? 0) + glance.x + life.lookX,
        lookY: (options.lookY ?? 0) + glance.y + life.lookY,
        flatLids: Boolean(body.flatLids),
        talk: life.isTalking && !asleep ? life.mouth ?? speechAt(life.time) : options.talk,
        time: life.time,
      });
    },

    /** Blinking, glancing, talking, breathing and head turns. See LIFE_DEFAULTS. */
    life,

    /**
     * Poses the whole body. Settings left out take their value from REST_POSE. `trail`
     * may hold his poses at the times in TRAIL before this one, for the drawstrings.
     */
    setPose(settings, trail) {
      gaze = null;
      applyPose(settings, trail);
      props?.show(null);
    },

    /**
     * Poses him `time` seconds into one of HERO_ACTIONS. `settings` override the
     * action's own pose, and `showProps` adds its example props (bag, box, chair...).
     * Leave it off to attach your own.
     *
     * Looping actions repeat forever and the others hold their last pose. Walks and runs
     * stay on the spot: to travel without sliding feet, pass
     * { slide: time * HERO_ACTIONS.walk.speed }. Both grow with his `height`.
     */
    setAction(name, time = 0, { showProps = false, ...settings } = {}) {
      const { once } = HERO_ACTIONS[name] ?? {};
      const poseAt = (at) => {
        const pose = { ...actionPose(name, once ? Math.max(0, at) : at), ...settings };
        pose.stride *= body.height;
        // The phone goes against the hair, not into it.
        if (name === 'call_phone') pose.rightX -= head.clearance * HEAD_SIZE;
        return pose;
      };
      if (showProps && !props) {
        const { breathing } = life;
        life.breathing = 0; // Props are measured against him holding still.
        props = createActionProps({
          root, bodyScale, rightHandGrip, leftHandGrip, bothHandsGrip, poseFor: (...action) => applyPose(actionPose(...action)),
        });
        life.breathing = breathing;
      }
      gaze = HERO_ACTIONS[name]?.gaze ?? null;
      applyPose(poseAt(time), TRAIL.map((ago) => poseAt(time - ago)));
      props?.show(showProps ? name : null, time);
    },
  };
}

/* --------------------------------- Actions -------------------------------- */

const { lerp, clamp, euclideanModulo } = THREE.MathUtils;
const wave = (time, period) => Math.sin((time / period) * Math.PI * 2);

/** Settings for one hand. `x` counts outwards from the middle of the body. */
export function hand(name, x, y, z, {
  curl, palm, swing, elbow, upright, point, thumb, drop, bar, back, atGrip,
} = {}) {
  const settings = {
    X: name === 'left' ? x : -x, Y: y, Z: z,
    Curl: curl, Palm: palm, Swing: swing, Elbow: elbow, Upright: upright, Point: point,
    Thumb: thumb, Drop: drop, Bar: bar, Back: back, AtGrip: atGrip,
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

/* Fighting: feet planted, left foot and fist leading, right side turned away. */

const FIST = { curl: 1, swing: 0, elbow: 1, drop: 1, back: 1 };
const PUNCH = { curl: 1, swing: 0, elbow: 0.5, bar: 1 };
const FIGHT = {
  stance: 0.2, leftFootZ: 0.2, rightFootZ: -0.2,
  crouch: 0.1, lean: 0.12, twist: -0.35, headTurn: 0.35, headNod: 0.05,
  ...hand('left', 0.2, 0.74, 0.44, FIST), ...hand('right', 0.22, 0.67, 0.38, FIST),
};
/**
 * A punch turns the shoulder behind it forwards by `twist`, while his eyes stay on the
 * target. The arm goes straight out in front of him, as far as it reaches.
 */
function punchWith(name, twist, settings) {
  const side = name === 'left' ? 1 : -1;
  // From the shoulder, turned back into the twisted body's directions.
  const [across, ahead] = [-side * 0.1, 0.7];
  return {
    twist, headTurn: -twist, ...settings,
    ...hand(
      name,
      SHOULDER.x + side * (across * Math.cos(twist) - ahead * Math.sin(twist)),
      0.76,
      across * Math.sin(twist) + ahead * Math.cos(twist),
      PUNCH,
    ),
  };
}
const JAB = punchWith('left', -0.75, { lean: 0.2, hipsBack: -0.05 });
const CROSS = punchWith('right', 0.7, { lean: 0.22, hipsBack: -0.1 });

/**
 * Settings for a leg in the air, straight from hip to sole. `angle` is 0 hanging down,
 * PI / 2 level in front of him and negative behind. `length`, hip to ankle, is 0.6 for a
 * stretched leg and less for a bent knee. The crouch and hipsBack must match the pose's.
 */
function legAt(name, angle, length, { x = 0, crouch = 0, hipsBack = 0 } = {}) {
  const reach = length + ANKLE_HEIGHT - 0.01;
  return {
    [`${name}FootX`]: x,
    [`${name}FootY`]: HIP_HEIGHT - 0.03 - crouch - reach * Math.cos(angle),
    [`${name}FootZ`]: reach * Math.sin(angle) - hipsBack,
    [`${name}FootRoll`]: -angle,
  };
}

/** How high the kick goes: 85 degrees, just short of level. */
const KICK_ANGLE = THREE.MathUtils.degToRad(85);

/** Steps a foot across the floor, [from, to, x, z]: it lifts, moves and is set down again. */
function stepping(pose, name, time, steps) {
  const foot = { X: pose[`${name}FootX`], Y: pose[`${name}FootY`], Z: pose[`${name}FootZ`] };
  for (const [from, to, x, z] of steps) {
    const part = clamp((time - from) / (to - from), 0, 1);
    foot.X += x * easeInOut(part);
    foot.Y += 0.07 * Math.sin(part * Math.PI);
    foot.Z += z * easeInOut(part);
  }
  return { ...pose, [`${name}FootX`]: foot.X, [`${name}FootY`]: foot.Y, [`${name}FootZ`]: foot.Z };
}

/** A straight leg behind him in flight, toes pointed. `kick` moves the ankle forwards. */
function trailingFoot(name, kick) {
  const roll = 0.9;
  const sole = ANKLE_HEIGHT - 0.01;
  return {
    [`${name}FootY`]: sole * (1 - Math.cos(roll)),
    [`${name}FootZ`]: kick - sole * Math.sin(roll),
    [`${name}FootRoll`]: roll,
  };
}

/** Hovering, fists up and legs dangling. */
const AIR = {
  ...FIGHT, crouch: 0, altitude: 1.3, lean: 0.15,
  ...legAt('left', 0.55, 0.42), ...legAt('right', -0.45, 0.45),
};
/** How high slam_fall starts, when he starts dropping, and gravity for someone his size. */
const SLAM = { height: 1.6, drop: 0.7, gravity: 17.7, bounces: [0.28, 0.06] };
const SLAM_IMPACT = SLAM.drop + Math.sqrt((2 * SLAM.height) / SLAM.gravity);

/** Free fall from the sky, then bounces that each rise and drop under the same gravity. */
function slamAltitude(time) {
  const { height, drop, gravity, bounces } = SLAM;
  if (time < drop) return height + 0.05 * Math.sin((time / drop) * Math.PI);
  if (time < SLAM_IMPACT) return height - (gravity / 2) * (time - drop) ** 2;
  let since = time - SLAM_IMPACT;
  for (const bounce of bounces) {
    const length = 2 * Math.sqrt((2 * bounce) / gravity);
    if (since < length) return (gravity / 2) * since * (length - since);
    since -= length;
  }
  return 0;
}

/* Riding and driving. Measurements are shared with the props. */

const turns = (time, perSecond) => time * perSecond * Math.PI * 2;
const PEDALS = { y: 0.25, z: 0.1, radius: 0.1, x: 0.19, perSecond: 1.2 };
const BIKE_HIPS = -0.28;
const MOTORCYCLE_HIPS = -0.3;
const CAR_HIPS = -0.31;
const STEERING_WHEEL = { y: 0.99, z: 0.31, radius: 0.22, tilt: 0.35 };
const steering = (time) => 0.55 * wave(time, 2.5);

/** The door in front of him. Its hinge is on his left and it opens away from him. */
const DOOR = { x: 0.72, z: 1.35, handleY: 1.2, handleX: 0.94, handleZ: 0.19, holdAt: 0.1 };
const DOOR_PUSHED = 0.25; // How far his arm takes it. It swings on by itself.
const doorPushed = (time) => DOOR_PUSHED * easeInOut(clamp((time - 1.5) / 1.2, 0, 1));
const doorAngle = (time) => doorPushed(time) + 0.8 * easeInOut(clamp((time - 2.6) / 1, 0, 1));
const DOOR_LEVER_TURN = -0.6; // Its angle when pressed all the way down.
/** 0 to 1: how far the handle is pressed down. */
const doorHandle = (time) => easeInOut(clamp((time - 1) / 0.35, 0, 1)) * (1 - easeInOut(clamp((time - 2.4) / 0.25, 0, 1)));

/** The open_door action's measurements and timing, in his own units, for doors of a set. */
export const DOOR_ACTION = {
  ...DOOR, leverTurn: DOOR_LEVER_TURN, pushed: doorPushed, angle: doorAngle, pressed: doorHandle,
};

/** A point on the stage floor's axes, for a hand of a pose that keeps his root in place. */
export function fromHips({ lean = 0, twist = 0, sway = 0, crouch = 0, hipsBack = 0, hipsX = 0 }, x, y, z) {
  const turned = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, twist, sway)).invert();
  return vec(x - hipsX, y - (HIP_HEIGHT - crouch), z + hipsBack).applyQuaternion(turned);
}

const SLEEP = { pitch: -1.4, slide: 1.45 };
const BED_TOP = 0.42;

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
 * (`once`) finish within 5 and hold. `speed` is the distance walked per second, and `turn`
 * the way to face that shows it best. `gaze` keeps the eyes still, { x, y } like lookX and
 * lookY, added to where the expression looks by itself.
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

  /* Fighting on the ground. The standing foot never leaves its spot. */
  fight_stance: {
    expression: 'determined',
    pose: (time) => {
      const bob = Math.abs(wave(time, 1.25));
      const pose = breathe({ ...STANDING, ...FIGHT, crouch: 0.1 + 0.035 * bob, hipsX: 0.03 * wave(time, 2.5) }, time);
      return { ...pose, leftZ: pose.leftZ + 0.025 * wave(time, 1.25), rightZ: pose.rightZ - 0.02 * wave(time, 1.25) };
    },
  },
  punch: {
    expression: 'angry',
    pose: (time) => sequence(euclideanModulo(time, 1.25), [
      [0, FIGHT],
      [0.12, { ...FIGHT, twist: -0.25, headTurn: 0.25, ...hand('left', 0.24, 0.68, 0.36, FIST) }],
      [0.23, { ...FIGHT, ...JAB }, easeOut],
      [0.3, { ...FIGHT, ...JAB }],
      [0.48, { ...FIGHT, twist: -0.5, headTurn: 0.5, ...hand('right', 0.26, 0.62, 0.26, FIST) }],
      [0.61, { ...FIGHT, ...CROSS }, easeOut],
      [0.72, { ...FIGHT, ...CROSS }],
      [1.02, FIGHT],
      [1.25, FIGHT],
    ]),
  },
  kick: {
    expression: 'determined',
    pose: (time) => {
      // His weight goes over the left foot first.
      const over = { crouch: 0.06, hipsBack: -0.12, hipsX: 0.08 };
      const guard = { ...hand('left', 0.24, 0.66, 0.44, FIST), ...hand('right', 0.3, 0.59, 0.32, FIST) };
      const chamber = {
        ...FIGHT, ...over, lean: -0.1, twist: 0.05, headTurn: -0.05, ...legAt('right', 1.15, 0.3, { ...over, x: 0.04 }), ...guard,
      };
      const high = {
        ...FIGHT, ...over, lean: -0.34, twist: 0.35, headTurn: -0.35, headNod: 0.1,
        ...legAt('right', KICK_ANGLE, 0.6, { ...over, x: 0.16 }), ...guard,
      };
      return sequence(euclideanModulo(time, 1.25), [
        [0.08, FIGHT],
        [0.2, { ...FIGHT, ...over, crouch: 0.12 }, easeOut],
        [0.32, chamber, easeOut],
        // Out in a tenth of a second, and back almost as fast.
        [0.42, high, easeOut],
        [0.5, high],
        [0.62, chamber, easeOut],
        [0.82, FIGHT],
        [1.25, FIGHT],
      ]);
    },
  },
  block: {
    expression: 'determined',
    pose: (time) => {
      const forearms = (z) => bothHands(0.17, 0.85, z, FIST);
      const up = { ...FIGHT, twist: -0.1, headTurn: 0.1, crouch: 0.16, lean: 0.1, headNod: 0.12, ...forearms(0.5) };
      const hit = { ...up, crouch: 0.19, lean: 0.02, hipsBack: 0.05, shrug: 0.4, ...forearms(0.47) };
      return sequence(euclideanModulo(time, 2.5), [
        [0.1, FIGHT],
        [0.3, up, easeOut],
        // Two hits land on his arms.
        [0.5, up],
        [0.57, hit, easeOut],
        [0.8, up],
        [1, up],
        [1.07, { ...hit, twist: 0.02, headTurn: -0.02 }, easeOut],
        [1.35, up],
        [1.65, up],
        [2, FIGHT],
        [2.5, FIGHT],
      ]);
    },
  },
  dodge: {
    expression: 'sneaky',
    pose: (time) => {
      const t = euclideanModulo(time, 2.5);
      const duck = { ...FIGHT, crouch: 0.28, lean: 0.35, sway: -0.2, hipsX: 0.2, headTilt: -0.05, headNod: -0.05 };
      const pose = sequence(t, [
        [0.15, FIGHT],
        [0.42, duck, easeOut],
        [0.65, { ...duck, hipsX: 0.22, sway: -0.12 }],
        [1, { ...FIGHT, hipsX: 0.2 }],
        [1.35, { ...FIGHT, hipsX: 0.2 }],
        [1.75, FIGHT],
        [2.5, FIGHT],
      ]);
      return stepping(pose, 'left', t, [[0.15, 0.4, 0.22, 0], [1.4, 1.7, -0.22, 0]]);
    },
  },
  hit_react: {
    expression: 'shocked',
    pose: (time) => {
      const t = euclideanModulo(time, 2.5);
      const pose = sequence(t, [
        [0.15, FIGHT],
        // The head snaps back first, and the body follows.
        [0.25, { ...FIGHT, lean: -0.18, twist: -0.1, headTurn: -0.2, headNod: -0.35, headTilt: 0.16, hipsBack: 0.06, shrug: 0.5 }, easeOut],
        [0.42, {
          ...FIGHT, lean: -0.36, twist: 0.05, headTurn: -0.3, headNod: -0.22, headTilt: 0.2, hipsBack: 0.14, crouch: 0.12,
          ...hand('left', 0.56, 0.62, 0.3, { curl: 0.6 }), ...hand('right', 0.58, 0.5, 0.16, { curl: 0.6 }),
        }, easeOut],
        [0.85, {
          ...FIGHT, lean: 0.3, headNod: 0.2, headTilt: -0.08, hipsBack: 0.14, crouch: 0.17,
          ...hand('left', 0.36, 0.4, 0.36, FIST), ...hand('right', 0.36, 0.36, 0.3, FIST),
        }],
        [1.2, { ...FIGHT, lean: 0.2, hipsBack: 0.1, crouch: 0.14, headTilt: 0.05 }],
        [1.75, FIGHT],
        [2.5, FIGHT],
      ]);
      // One step back catches him.
      return stepping(pose, 'right', t, [[0.28, 0.5, 0, -0.18], [1.35, 1.65, 0, 0.18]]);
    },
  },

  /* In the sky. */
  superman_fly: {
    expression: 'determined',
    turn: 0.9,
    pose: (time) => {
      const glide = wave(time, 2.5);
      const flutter = 0.04 * wave(time, 1.25);
      return {
        ...STANDING,
        altitude: 1 + 0.08 * glide, pitch: 1.15 + 0.04 * wave(time, 5), slide: -1.3,
        lean: -0.25, sway: 0.05 * wave(time, 5), headNod: -0.8, stance: 0.13,
        ...trailingFoot('left', flutter), ...trailingFoot('right', -flutter),
        // Both fists ahead, clear of his head.
        ...bothHands(0.25, 1.16, 0.42, { curl: 1, swing: 0, elbow: 1, bar: 1 }),
      };
    },
  },
  aerial_clash: {
    expression: 'angry',
    pose: (time) => {
      const kicking = { ...AIR, lean: -0.22, twist: 0, headTurn: 0 };
      const jab = { ...AIR, ...JAB, hipsBack: 0 };
      const cross = { ...AIR, ...CROSS, hipsBack: 0 };
      const pose = sequence(euclideanModulo(time, 2.5), [
        [0, AIR],
        [0.14, jab, easeOut],
        [0.34, cross, easeOut],
        [0.52, jab, easeOut],
        [0.72, { ...kicking, ...legAt('right', 1, 0.32) }],
        [0.86, { ...kicking, lean: -0.34, ...legAt('right', 1.7, 0.58, { x: 0.12 }) }, easeOut],
        [1.1, AIR],
        [1.26, cross, easeOut],
        [1.44, jab, easeOut],
        [1.62, cross, easeOut],
        [1.84, { ...kicking, ...legAt('left', 1, 0.32), ...legAt('right', -0.45, 0.45) }],
        [1.98, { ...kicking, lean: -0.34, ...legAt('left', 1.6, 0.58, { x: -0.1 }), ...legAt('right', -0.45, 0.45) }, easeOut],
        [2.25, AIR],
        [2.5, AIR],
      ]);
      return {
        ...pose,
        altitude: 1.3 + 0.12 * wave(time, 2.5) + 0.03 * wave(time, 0.625),
        slide: 0.12 * wave(time, 1.25),
        bank: 0.05 * wave(time, 2.5),
      };
    },
  },
  slam_fall: {
    once: true,
    expression: 'shocked',
    pose: (time) => {
      const flail = (x, y, z) => bothHands(x, y, z, { curl: 0, palm: 1 });
      const down = { pitch: -1.4, slide: 1.45, headNod: 0.1, ...flail(0.64, 0.72, -0.08) };
      const pose = sequence(time, [
        [0.4, AIR],
        // Struck in mid-air...
        [0.52, { ...AIR, lean: -0.3, twist: 0.1, headTurn: -0.1, headNod: -0.3, ...flail(0.6, 0.6, 0.3) }, easeOut],
        [SLAM.drop, { pitch: -0.3, slide: 0.35, lean: -0.1, headNod: 0.1, ...legAt('left', 0.9, 0.5), ...legAt('right', 0.5, 0.5), ...flail(0.6, 0.85, 0.3) }],
        // ...he plummets, back first, limbs trailing above him...
        [SLAM_IMPACT, {
          ...down, headNod: 0.3, leftFootY: 0.26, leftFootZ: 0.34, rightFootY: 0.18, rightFootZ: 0.26, ...flail(0.5, 0.75, 0.42),
        }],
        // ...and the ground throws him up again.
        [SLAM_IMPACT + 0.08, { ...down, headNod: -0.05, leftFootY: 0.12, leftFootZ: 0.04 }, easeOut],
        [SLAM_IMPACT + 0.22, { ...down, headNod: 0.25, leftFootY: 0.28, leftFootZ: 0.3, rightFootY: 0.2, rightFootZ: 0.22, ...flail(0.58, 0.74, 0.16) }],
        [SLAM_IMPACT + 0.42, { ...down, leftFootY: 0.22, leftFootZ: 0.1, rightFootY: 0.05 }, easeIn],
        [SLAM_IMPACT + 0.9, { ...down, leftFootY: 0.2 }],
      ]);
      return {
        ...pose,
        altitude: slamAltitude(time),
        headTurn: pose.headTurn + wave(time, 2.5) * 0.12 * clamp(time - 2.5, 0, 1),
      };
    },
  },

  /* Vehicles. */
  ride_bicycle: {
    expression: 'happy',
    props: ['bicycle'],
    pose: (time) => {
      const angle = turns(time, PEDALS.perSecond);
      const foot = (name, sign) => ({
        [`${name}FootY`]: PEDALS.y + 0.035 - sign * PEDALS.radius * Math.sin(angle),
        // The ball of the foot is on the pedal.
        [`${name}FootZ`]: PEDALS.z - 0.1 + sign * PEDALS.radius * Math.cos(angle),
      });
      return {
        ...STANDING,
        crouch: 0.02, hipsBack: -BIKE_HIPS, lean: 0.35, headNod: -0.12, kneesUp: 1, stance: PEDALS.x,
        sway: 0.03 * Math.cos(angle), bank: 0.03 * wave(time, 2.5),
        ...foot('left', 1), ...foot('right', -1),
        ...bothHands(0.34, 0.28, 0.5, { curl: 0.95, swing: 0, elbow: 1, bar: 1 }),
      };
    },
  },
  ride_motorcycle: {
    expression: 'determined',
    props: ['motorcycle'],
    pose: (time) => {
      const curve = wave(time, 5);
      return {
        ...STANDING,
        crouch: 0.3 + 0.004 * wave(time, 0.125), hipsBack: -MOTORCYCLE_HIPS, lean: 0.35, headNod: -0.14,
        kneesUp: 1, stance: 0.27, bank: 0.16 * curve, headTilt: -0.08 * curve, headTurn: -0.14 * curve,
        leftFootY: 0.19, leftFootZ: 0.08, rightFootY: 0.19, rightFootZ: 0.08,
        ...bothHands(0.4, 0.36, 0.5, { curl: 0.95, swing: 0, elbow: 1.2, bar: 1 }),
      };
    },
  },
  drive_car: {
    expression: 'happy',
    props: ['car'],
    pose: (time) => {
      const angle = steering(time);
      const body = {
        ...STANDING,
        crouch: 0.29 + 0.005 * wave(time, 0.3125), hipsBack: -CAR_HIPS, lean: -0.05, kneesUp: 0.5,
        sway: 0.06 * angle, headTurn: -0.25 * angle, headTilt: 0.05 * angle,
        leftFootY: 0.18, leftFootZ: 0.18, rightFootY: 0.18, rightFootZ: 0.18,
      };
      // Hands at 9 and 3 o'clock, closed around the rim and turning with it.
      const { radius, tilt } = STEERING_WHEEL;
      const rim = (name, side) => {
        const up = side * radius * Math.sin(angle);
        const { x, y, z } = fromHips(
          body,
          side * radius * Math.cos(angle),
          STEERING_WHEEL.y + up * Math.cos(tilt),
          STEERING_WHEEL.z + up * Math.sin(tilt),
        );
        // Rolls the thumb along the rim.
        const roll = side * Math.tan(angle);
        return hand(name, side * x, y, z, {
          curl: 0.95, swing: 0, elbow: 1, drop: 0.5, upright: 1, bar: roll / (1 + roll), atGrip: 1,
        });
      };
      return { ...body, ...rim('left', 1), ...rim('right', -1) };
    },
  },

  /* Everyday life. */
  open_door: {
    once: true,
    expression: 'happy',
    turn: 1.35,
    props: ['door'],
    pose: (time) => {
      // He stays well back, and leans in with his right shoulder to reach the handle.
      const reach = { crouch: 0.05, lean: 0.26, twist: 0.4, headTurn: -0.35, headNod: -0.05, hipsBack: -0.2 };
      const body = sequence(time, [
        [0.2, STANDING],
        [0.9, reach],
        [1.5, reach],
        [2.7, { ...reach, hipsBack: -0.44 }],
        [3.5, { crouch: 0.02, lean: 0.02, hipsBack: -0.36 }],
      ]);
      const reaching = clamp((time - 0.2) / 0.7, 0, 1);
      const holding = easeInOut(reaching) * (1 - easeInOut(clamp((time - 2.6) / 0.7, 0, 1)));
      const angle = doorPushed(time);
      // The middle of the lever, as far as it is pressed down and the door is open.
      const press = DOOR_LEVER_TURN * doorHandle(time);
      const along = DOOR.holdAt * Math.cos(press) - DOOR.handleX;
      const { x, y, z } = fromHips(
        body,
        DOOR.x + along * Math.cos(angle) - DOOR.handleZ * Math.sin(angle),
        // Comes down onto it from above.
        DOOR.handleY + DOOR.holdAt * Math.sin(press) + 0.16 * Math.sin(reaching * Math.PI),
        DOOR.z - along * Math.sin(angle) - DOOR.handleZ * Math.cos(angle),
      );
      const grip = hand('right', -x, y, z, { curl: 0.9, swing: 0, elbow: 0.8, bar: 1, atGrip: 1 });
      const pose = { ...body };
      for (const [key, value] of Object.entries(grip)) pose[key] = lerp(body[key], value, holding);
      pose.rightCurl = lerp(body.rightCurl, 0.15 + 0.75 * clamp((time - 0.6) / 0.25, 0, 1), holding);
      return stepping(stepping(pose, 'left', time, [[0.25, 0.7, 0, 0.3]]), 'right', time, [[1.6, 2.1, 0, 0.42]]);
    },
  },
  use_phone: {
    expression: 'happy',
    props: ['phone'],
    pose: (time) => {
      // Taps and scrolls.
      const t = euclideanModulo(time, 2.5);
      const tap = Math.max(0, wave(t, 0.5)) ** 3 * (t < 1.5 ? 1 : 0);
      const scroll = t < 1.5 ? 0 : Math.sin(((t - 1.5) / 1) * Math.PI * 2) * 0.03;
      return breathe({
        ...STANDING, headNod: 0.34, headTurn: -0.05,
        ...hand('right', 0.16, 0.42, 0.4, { curl: 0.6, swing: 0, elbow: 0.8, upright: 1 }),
        ...hand('left', 0.2, 0.45 + scroll, 0.3 + 0.03 * tap, { curl: 1, point: 1, swing: 0, elbow: 1.5 }),
      }, time, 0.5);
    },
  },
  call_phone: {
    expression: 'happy',
    props: ['phone'],
    pose: (time) => {
      const chat = Math.max(0, wave(time, 5));
      const headTilt = 0.08 + 0.03 * wave(time, 2.5);
      return breathe({
        ...STANDING, headTilt, headNod: 0.03 * wave(time, 1.25), sway: 0.02 * wave(time, 5),
        // The phone is at his ear, and stays there as the head tilts.
        ...hand('right', 0.645 + HEAD_RADIUS * Math.sin(headTilt), 1.27, 0.02, {
          curl: 0.2, swing: 0, elbow: 1, drop: 0.5, back: 1, atGrip: 1,
        }),
        // The other hand talks along.
        ...hand('left', 0.43, lerp(0.02, 0.36 + 0.04 * wave(time, 0.625), chat), lerp(0.1, 0.36, chat), {
          curl: lerp(0.35, 0.15, chat), palm: -0.8 * chat, swing: 0,
        }),
      }, time, 0.5);
    },
  },
  think_pose: {
    expression: 'suspicious',
    gaze: { x: 0.1, y: 0.45 }, // Up and to the side, away from the hand at his chin.
    pose: (time) => {
      const tap = Math.max(0, wave(time, 0.625)) * (euclideanModulo(time, 5) < 2.5 ? 1 : 0);
      return breathe({
        ...STANDING, headTilt: 0.1 + 0.03 * wave(time, 5), headTurn: 0.1 * wave(time, 5), headNod: -0.04, sway: -0.03,
        ...hand('right', 0.14, 0.615, 0.3, { curl: 0.85, point: 0.5 + 0.3 * tap, swing: 0, elbow: 0.8, drop: 0.5, back: 1 }),
        ...hand('left', 0.05, 0.3, 0.44, { curl: 0.5, swing: 0, elbow: 1 }),
      }, time, 0.6);
    },
  },
  clap: {
    expression: 'excited',
    pose: (time) => {
      const apart = Math.abs(Math.sin((time / 0.5) * Math.PI));
      return {
        ...breathe({ ...STANDING, headNod: -0.03 + 0.03 * apart, sway: 0.03 * wave(time, 2.5) }, time),
        ...bothHands(0.19 + 0.15 * apart, 0.5 - 0.02 * apart, 0.42, { curl: 0.05, swing: 0, elbow: 1, upright: 0.6 }),
      };
    },
  },
  thumbs_up: {
    expression: 'proud',
    pose: (time) => {
      const push = Math.max(0, wave(time, 2.5)) ** 2;
      return breathe({
        ...STANDING, lean: 0.03 * push, headTilt: -0.07, headNod: 0.05 * push,
        ...hand('right', 0.42, 0.52 + 0.03 * push, 0.57 + 0.06 * push, { curl: 1, thumb: 1, swing: 0, elbow: 0.6, drop: 0.3, upright: 1 }),
      }, time);
    },
  },
  sleep: {
    expression: 'proud', // Eyes shut and a small smile.
    turn: 1.2,
    props: ['bed'],
    pose: (time) => {
      const breath = wave(time, 5);
      return {
        ...STANDING, ...SLEEP, altitude: BED_TOP * SCALE, asleep: 1,
        headNod: 0.16 + 0.015 * breath, headTurn: -1.05, lean: 0.015 * breath,
        ...bothHands(0.45, 0.1, 0.12 + 0.01 * breath, { curl: 0.3, swing: 0 }),
      };
    },
  },
  stretch: {
    expression: 'yawning',
    pose: (time) => {
      const t = euclideanModulo(time, 5);
      const up = { lean: -0.12, headNod: -0.1, shrug: 0.6, ...bothHands(0.6, 1.2, 0.04, { curl: 0.9, palm: 1 }) };
      return sequence(t, [
        [0.3, STANDING],
        [0.9, { crouch: 0.04, lean: 0.08, ...bothHands(0.5, 0.5, 0.36, { curl: 0.8, palm: 0.5 }) }],
        [1.6, up],
        // Bends to both sides.
        [2.3, { ...up, sway: 0.16, hipsX: 0.03 }],
        [3.1, { ...up, sway: -0.16, hipsX: -0.03 }],
        [3.6, up],
        [4.5, STANDING],
      ]);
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
const PHONE_TILT = 0.3; // Its top towards the back of his head, in radians.
const PEN_NIB = 0.16;
const PEN_AXIS = vec(-0.3, 0.8, -0.4).normalize();

/**
 * Simple props for previewing the actions, attached to the grips like any other.
 * `poseFor` poses him for an action, so each prop is built to fit his hands.
 */
function createActionProps({ root, bodyScale, rightHandGrip, leftHandGrip, bothHandsGrip, poseFor }) {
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

  // The box waits on the floor exactly where his hands will meet it.
  poseFor('lift_heavy', GRAB);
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

  const metal = toonMaterial('#C3C9D4');
  const rubber = toonMaterial('#3A3346');
  const rod = (parent, from, to, radius, material) => {
    // The tube's sides start from a direction it doesn't run along.
    const reference = Math.abs(to.x - from.x) > from.distanceTo(to) * 0.9 ? UP : vec(1, 0, 0);
    const mesh = toonMesh(
      tubeGeometry([from, from.clone().lerp(to, 0.5), to], radius, { samples: 12, reference }),
      material,
      { outline: 0.009 },
    );
    parent.add(mesh);
    return mesh;
  };
  const blob = (parent, [rx, ry, rz], [x, y, z], material, squareness = 0.2) => {
    const mesh = toonMesh(blobGeometry(rx, ry, rz, { squareness }), material, { outline: 0.011 });
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  /** A wheel standing on the floor, turned by its rotation.x. */
  const wheel = (parent, radius, tire, x, z) => {
    const object = new THREE.Group();
    object.position.set(x, radius, z);
    object.add(toonMesh(new THREE.TorusGeometry(radius - tire, tire, 14, 44).rotateY(Math.PI / 2), rubber, { outline: 0.009 }));
    for (let i = 0; i < 3; i += 1) {
      const spoke = vec(0, Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)).multiplyScalar(radius - tire);
      rod(object, spoke.clone().negate(), spoke, 0.011, metal);
    }
    blob(object, [tire * 1.1, 0.045, 0.045], [0, 0, 0], metal);
    parent.add(object);
    return object;
  };
  /**
   * Handlebars that stay in his hands. Returns their middle at the start of the action,
   * for a frame that meets them.
   */
  const handlebars = (action) => {
    poseFor(action);
    const width = inRoot(rightHandGrip).distanceTo(inRoot(leftHandGrip)) / 2;
    const bars = group(bothHandsGrip);
    rod(bars, vec(-width, 0, 0), vec(width, 0, 0), 0.02, metal);
    for (const side of [-1, 1]) rod(bars, vec(side * (width - 0.09), 0, 0), vec(side * (width + 0.11), 0, 0), 0.032, rubber);
    return { bars, middle: bothHandsGrip.position.clone() };
  };

  const bicycle = group(root);
  const bicyclePaint = toonMaterial('#E8453C');
  const { bars: bicycleBars, middle: bicycleMiddle } = handlebars('ride_bicycle');
  const crank = new THREE.Group();
  const pedals = [-1, 1].map((side) => {
    // The left pedal starts in front.
    rod(crank, vec(side * 0.05, 0, 0), vec(side * 0.05, 0, side * PEDALS.radius), 0.014, metal);
    rod(crank, vec(side * 0.04, 0, side * PEDALS.radius), vec(side * PEDALS.x, 0, side * PEDALS.radius), 0.012, metal);
    return block(crank, [0.15, 0.03, 0.12], [side * PEDALS.x, 0, side * PEDALS.radius], rubber);
  });
  crank.position.set(0, PEDALS.y, PEDALS.z);
  bicycle.add(crank);
  const bicycleWheels = [wheel(bicycle, 0.28, 0.035, 0, -0.62), wheel(bicycle, 0.28, 0.035, 0, 0.8)];
  {
    const axle = PEDALS.y;
    const head = bicycleMiddle.clone().add(vec(0, -0.16, 0.07));
    const neck = head.clone().add(vec(0, -0.12, 0.05));
    const bottom = vec(0, axle, PEDALS.z);
    const seat = vec(0, 0.58, BIKE_HIPS + 0.03);
    rod(bicycleBars, vec(0, 0, 0), vec(0, -0.18, 0.08), 0.022, metal);
    rod(bicycle, head, neck, 0.034, bicyclePaint);
    rod(bicycle, head, seat, 0.024, bicyclePaint);
    rod(bicycle, neck, bottom, 0.028, bicyclePaint);
    rod(bicycle, seat, bottom, 0.026, bicyclePaint);
    rod(bicycle, seat, seat.clone().add(vec(0, 0.08, -0.03)), 0.02, metal);
    for (const side of [-1, 1]) {
      const rear = vec(side * 0.05, 0.28, -0.62);
      rod(bicycle, bottom, rear, 0.016, bicyclePaint);
      rod(bicycle, seat, rear, 0.016, bicyclePaint);
      rod(bicycle, neck, vec(side * 0.05, 0.28, 0.8), 0.018, metal);
    }
  }
  blob(bicycle, [0.12, 0.04, 0.17], [0, 0.66, BIKE_HIPS], dark);

  const motorcycle = group(root);
  const motorcyclePaint = toonMaterial('#FF9F1C');
  const { bars: motorcycleBars, middle: motorcycleMiddle } = handlebars('ride_motorcycle');
  const motorcycleWheels = [wheel(motorcycle, 0.27, 0.075, 0, -0.74), wheel(motorcycle, 0.27, 0.075, 0, 0.86)];
  for (const side of [-1, 1]) {
    const top = motorcycleMiddle.clone().add(vec(side * 0.1, -0.01, 0.03));
    rod(motorcycle, top, vec(side * 0.1, 0.27, 0.86), 0.026, metal);
    rod(motorcycle, vec(side * 0.1, 0.3, -0.1), vec(side * 0.1, 0.27, -0.74), 0.026, metal);
    rod(motorcycle, vec(side * 0.14, 0.2, 0.1), vec(side * 0.16, 0.24, -0.78), 0.04, metal); // Exhausts.
    rod(motorcycle, vec(side * 0.1, 0.16, 0.18), vec(side * 0.37, 0.16, 0.18), 0.022, dark); // Foot pegs.
  }
  block(motorcycle, [0.24, 0.26, 0.36], [0, 0.29, 0.1], metal);
  blob(motorcycle, [0.14, 0.13, 0.25], [0, 0.54, 0.25], motorcyclePaint);
  block(motorcycle, [0.28, 0.1, 0.66], [0, 0.35, -0.38], dark);
  blob(motorcycle, [0.11, 0.06, 0.2], [0, 0.55, -0.78], motorcyclePaint);
  const headlight = motorcycleMiddle.clone().add(vec(0, -0.08, 0.17)).toArray();
  blob(motorcycle, [0.1, 0.1, 0.09], headlight, toonMaterial('#FFF1B8'), 0);

  const car = group(root);
  const carPaint = toonMaterial('#4D96FF');
  const carWheels = [-0.9, 0.84].flatMap((z) => [-1, 1].map((side) => wheel(car, 0.21, 0.07, side * 0.69, z)));
  block(car, [1.18, 0.05, 1.5], [0, 0.145, -0.1], dark);
  block(car, [1.26, 0.36, 0.62], [0, 0.37, 0.88], carPaint);
  block(car, [1.26, 0.38, 0.34], [0, 0.38, -0.96], carPaint);
  for (const side of [-1, 1]) {
    block(car, [0.08, 0.38, 1.5], [side * 0.59, 0.36, -0.12], carPaint);
    blob(car, [0.09, 0.09, 0.05], [side * 0.44, 0.42, 1.18], toonMaterial('#FFF1B8'), 0);
  }
  block(car, [1.18, 0.1, 0.14], [0, 0.59, 0.54], dark);
  block(car, [1.28, 0.08, 0.08], [0, 0.22, 1.2], metal);
  block(car, [0.6, 0.16, 0.5], [0, 0.3, CAR_HIPS + 0.02], wood);
  block(car, [0.6, 0.6, 0.1], [0, 0.66, CAR_HIPS - 0.38], wood);
  // His hands hold the rim on both sides and turn with it.
  const steeringColumn = new THREE.Group();
  steeringColumn.position.set(0, STEERING_WHEEL.y, STEERING_WHEEL.z);
  steeringColumn.rotation.x = STEERING_WHEEL.tilt;
  const steeringRim = new THREE.Group();
  const rimRadius = STEERING_WHEEL.radius;
  steeringRim.add(toonMesh(new THREE.TorusGeometry(rimRadius, 0.022, 12, 44), dark, { outline: 0.009 }));
  rod(steeringRim, vec(-rimRadius, 0, 0), vec(rimRadius, 0, 0), 0.018, dark);
  rod(steeringRim, vec(0, 0, 0), vec(0, -rimRadius, 0), 0.018, dark);
  rod(steeringColumn, vec(0, 0, 0), vec(0, -0.12, 0.3), 0.025, metal);
  steeringColumn.add(steeringRim);
  car.add(steeringColumn);

  const door = group(root);
  const doorPanel = new THREE.Group();
  doorPanel.position.set(DOOR.x, 0, DOOR.z);
  block(doorPanel, [1.06, 2.88, 0.07], [-0.54, 1.47, 0], wood);
  for (const y of [0.78, 2.1]) block(doorPanel, [0.7, 0.95, 0.04], [-0.52, y, -0.025], toonMaterial('#DDA673'));
  const doorLever = new THREE.Group();
  doorLever.position.set(-DOOR.handleX, DOOR.handleY, -DOOR.handleZ);
  rod(doorLever, vec(0, 0, DOOR.handleZ - 0.03), vec(0, 0, 0), 0.022, metal);
  rod(doorLever, vec(-0.01, 0, 0), vec(0.19, 0, 0), 0.024, metal);
  doorPanel.add(doorLever);
  door.add(doorPanel);
  for (const x of [DOOR.x + 0.07, DOOR.x - 1.15]) block(door, [0.1, 2.98, 0.14], [x, 1.5, DOOR.z], paper);
  block(door, [1.32, 0.1, 0.14], [DOOR.x - 0.54, 3, DOOR.z], paper);

  // Upright, with the screen towards -z.
  const phone = group(root);
  block(phone, [0.17, 0.33, 0.035], [0, 0, 0], dark);
  block(phone, [0.14, 0.27, 0.012], [0, 0, -0.027], toonMaterial('#8FD3F7'));
  blob(phone, [0.022, 0.022, 0.012], [0.045, 0.12, 0.02], metal, 0);

  const phoneAtEar = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    vec(0, -Math.sin(PHONE_TILT), -Math.cos(PHONE_TILT)),
    vec(0, -Math.cos(PHONE_TILT), Math.sin(PHONE_TILT)),
    vec(-1, 0, 0),
  ));

  // Stands level on the floor while he lies on it.
  const bed = group(root);
  const bedMiddle = (SLEEP.slide / SCALE) - 1.42;
  block(bed, [1.36, 0.16, 3.2], [0, 0.17, bedMiddle], wood);
  block(bed, [1.3, 0.2, 3.1], [0, BED_TOP - 0.112, bedMiddle], paper);
  block(bed, [1.36, 1, 0.1], [0, 0.52, bedMiddle - 1.6], wood);
  block(bed, [1, 0.2, 0.62], [0, BED_TOP + 0.08, bedMiddle - 0.95], toonMaterial('#CFE6FF'));
  block(bed, [1.36, 0.64, 1.1], [0, BED_TOP + 0.24, bedMiddle + 1.04], toonMaterial('#9B5DE5'));
  const tipped = new THREE.Euler();

  const all = {
    bag, box, pen, cup, food, chair, desk, bicycle, bicycleBars, motorcycle, motorcycleBars, car, door, phone, bed,
  };
  /** Some props come in two parts, one of them in his hands. */
  const partOf = new Map([[bicycleBars, 'bicycle'], [motorcycleBars, 'motorcycle']]);
  return {
    /** Shows the props of one action, or none with null. */
    show(name, time) {
      const shown = HERO_ACTIONS[name]?.props ?? [];
      for (const [key, prop] of Object.entries(all)) prop.visible = shown.includes(partOf.get(prop) ?? key);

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
      if (bicycle.visible) {
        const angle = turns(time, PEDALS.perSecond);
        crank.rotation.x = angle;
        for (const pedal of pedals) pedal.rotation.x = -angle; // They stay level.
        for (const { rotation } of bicycleWheels) rotation.x = angle;
      }
      if (motorcycle.visible) for (const { rotation } of motorcycleWheels) rotation.x = turns(time, 3);
      if (car.visible) {
        steeringRim.rotation.z = steering(time);
        for (const { rotation } of carWheels) rotation.x = turns(time, 2);
      }
      if (door.visible) {
        doorPanel.rotation.y = doorAngle(time);
        doorLever.rotation.z = DOOR_LEVER_TURN * doorHandle(time);
      }
      if (phone.visible) {
        const calling = name === 'call_phone';
        (calling ? rightHandGrip : root).add(phone);
        if (calling) {
          // Its back flat against his palm and its screen against the ear, reaching down
          // towards the mouth.
          phone.position.set(0.012, 0, 0);
          phone.quaternion.copy(phoneAtEar);
        } else {
          // Held by its edge, tilted up towards his eyes.
          phone.position.copy(inRoot(rightHandGrip)).add({ x: 0.06, y: 0.07, z: 0.02 });
          phone.rotation.set(0.5, 0, 0);
        }
      }
      if (bed.visible) {
        bed.quaternion.setFromEuler(tipped.set(root.rotation.x, 0, root.rotation.z, 'YXZ')).invert();
        bed.position.set(0, -root.position.y / bodyScale, -SLEEP.slide / SCALE).applyQuaternion(bed.quaternion);
      }
    },
  };
}

/* ---------------------------------- Head ---------------------------------- */

/** The head, with its hair, hat and glasses fixed to the ball itself. */
function createHead(body) {
  const face = createFaceTexture({
    skinColor: body.skinColor,
    wrinkles: body.wrinkles,
    mustache: body.mustache && body.hairColor,
    browColor: body.ageStage === 'elderly' ? body.hairColor : null,
  });
  const geometry = new THREE.SphereGeometry(HEAD_RADIUS, 72, 48);
  projectFaceUVs(geometry);
  // No shadows on the head: it stays clean and bright.
  // The texture brings the skin's color, also beyond the face: its edge covers the rest.
  const ball = toonMesh(geometry, headMaterial(face.texture), {
    outline: 0.02,
    receiveShadow: false,
  });
  ball.position.y = HEAD_CENTER;
  const headwear = createHeadwear(HEAD_RADIUS, body);
  ball.add(headwear.group);
  const group = new THREE.Group();
  group.position.set(0, NECK.y - 0.045, NECK.z); // Sunk into the collar: there is no neck.
  group.scale.setScalar(body.headScale * HEAD_SIZE);
  group.add(ball);
  return { group, face, clearance: headwear.clearance };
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

function createTorso(materials, outfit) {
  const group = new THREE.Group();
  const add = (geometry, material, options) => {
    const mesh = toonMesh(geometry, material, options);
    group.add(mesh);
    return mesh;
  };

  add(
    latheGeometry(torsoProfile, TORSO_WIDTH, TORSO_DEPTH),
    outfit.knit ? toonMaterial(outfit.top, { map: ribTexture(64) }) : materials.hoodie,
  );
  const hem = add(
    bandGeometry(0.415, 0.13, TORSO_WIDTH, TORSO_DEPTH),
    toonMaterial(outfit.belt ?? outfit.trim, outfit.belt || outfit.plain ? {} : { map: ribTexture(44) }),
  );
  hem.position.y = -0.09;
  if (outfit.stripes) {
    for (const y of [0.035, 0.075]) {
      const stripe = add(bandGeometry(0.42, 0.02, TORSO_WIDTH, TORSO_DEPTH), toonMaterial(outfit.stripes), { outline: 0 });
      stripe.position.y = hem.position.y + y;
    }
  }

  if (outfit.hood) addHood(add, materials);
  else addCollar(add, outfit);
  addChestDetails(group, materials, outfit);
  if (outfit.pocket) group.add(createPocket(materials));
  const drawstrings = outfit.strings ? createDrawstrings(group, toonMaterial(outfit.strings)) : [];
  return { group, drawstrings };
}

/** A tube around the neck, lowest in front. */
function neckRing({ x, z, y, drop, radius }) {
  const ring = [];
  for (let i = 0; i < 14; i += 1) {
    const angle = (i / 14) * Math.PI * 2; // 0 is the front.
    ring.push(vec(Math.sin(angle) * x, y - drop * ((1 + Math.cos(angle)) / 2), Math.cos(angle) * z + NECK.z));
  }
  return tubeGeometry(ring, radius, { closed: true, samples: 64, sides: 18, reference: vec(0, 1, 0) });
}

/** A hood: a thick rolled edge around the neck and the empty hood hanging behind it. */
function addHood(add, materials) {
  // The front edge ends level with the bottom of the head, clear of the chin.
  add(
    neckRing({ x: 0.248, z: 0.24, y: 0.835, drop: 0.08, radius: (t) => 0.076 - 0.016 * Math.cos(t * Math.PI * 2) }),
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
}

function addCollar(add, outfit) {
  const material = toonMaterial(outfit.collarColor ?? (outfit.collar === 'fold' ? outfit.top : outfit.trim));
  const fold = outfit.collar === 'fold';
  add(neckRing({ x: 0.212, z: 0.205, y: 0.785, drop: 0.045, radius: fold ? 0.052 : 0.042 }), material);
  // Fills the collar, where a gap would show under the head.
  add(blobGeometry(0.205, 0.09, 0.198), material, { outline: 0 }).position.set(0, 0.772, NECK.z);
  if (outfit.stripes) {
    add(neckRing({ x: 0.246, z: 0.239, y: 0.807, drop: 0.045, radius: 0.012 }), toonMaterial(outfit.stripes), { outline: 0 });
  }
}

/**
 * A patch of cloth that follows the chest from `bottom` to `top`, between the sides
 * `from(v)` and `to(v)`, where v goes from 0 to 1 upwards.
 */
function chestPanel(material, seam, { bottom, top, from, to, lift }) {
  const columns = 14;
  const rows = 16;
  const surface = (u, v) => {
    const x = lerp(from(v), to(v), u);
    const y = lerp(bottom, top, v);
    return vec(x, y, chestZ(x, y) + lift);
  };
  const positions = [];
  const index = [];
  for (let j = 0; j <= rows; j += 1) {
    for (let i = 0; i <= columns; i += 1) {
      positions.push(...surface(i / columns, j / rows).toArray());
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
  const patch = new THREE.Mesh(geometry, material);
  patch.receiveShadow = true;
  const group = new THREE.Group();
  group.add(patch);
  // Inked along both sides and the bottom. The collar covers the top.
  const edges = [0, 1].map((u) => Array.from({ length: 9 }, (_, i) => surface(u, i / 8)));
  if (to(0) - from(0) > 0.02) edges.push(Array.from({ length: 5 }, (_, i) => surface(i / 4, 0)));
  for (const edge of edges) {
    const reference = Math.abs(edge.at(-1).x - edge[0].x) > Math.abs(edge.at(-1).y - edge[0].y) ? UP : vec(1, 0, 0);
    group.add(new THREE.Mesh(tubeGeometry(edge, 0.0075, { samples: 28, sides: 6, reference }), seam));
  }
  return group;
}

/** Whatever an outfit shows on its front: shirt, lapels, tie, zip, buttons, badge... */
function addChestDetails(group, materials, outfit) {
  const panel = (color, shape) => group.add(chestPanel(toonMaterial(color), materials.seam, shape));
  /** The same panel on both sides of the chest. `from` is the edge nearer the middle. */
  const pair = (color, { from, to, ...shape }) => {
    panel(color, { ...shape, from, to });
    panel(color, { ...shape, from: (v) => -to(v), to: (v) => -from(v) });
  };
  const pin = (geometry, color, x, y, lift, outline = 0.008) => {
    const mesh = toonMesh(geometry, toonMaterial(color), { outline });
    mesh.position.set(x, y, chestZ(x, y) + lift);
    group.add(mesh);
  };
  const { open } = outfit;
  const opening = (v) => lerp(open.low, open.high, v);

  if (open) panel(open.color, { bottom: open.bottom, top: 0.76, from: (v) => -opening(v), to: opening, lift: 0.01 });
  if (outfit.placket) {
    const at = (v) => opening(v) - 0.004;
    pair(outfit.placket, { bottom: open.bottom, top: 0.76, from: at, to: (v) => at(v) + 0.04, lift: 0.016 });
  }
  if (outfit.lapels) {
    const bottom = Math.max(0.36, open.bottom);
    const side = (v) => opening((lerp(bottom, 0.755, v) - open.bottom) / (0.76 - open.bottom));
    pair(outfit.lapels, { bottom, top: 0.755, from: side, to: (v) => side(v) + 0.07 * Math.sin(Math.PI * Math.min(v, 0.6)), lift: 0.02 });
  }
  if (outfit.collar === 'fold') {
    pair(outfit.collarColor ?? outfit.top, {
      bottom: 0.625, top: 0.752, from: (v) => 0.1 - 0.075 * v, to: (v) => 0.105 + 0.075 * v, lift: 0.026,
    });
  }
  if (outfit.chestPockets) {
    pair(outfit.trim, { bottom: 0.4, top: 0.5, from: () => 0.075, to: () => 0.18, lift: 0.01 });
  }
  if (outfit.tie) {
    panel(outfit.tie, { bottom: 0.3, top: 0.735, from: (v) => -lerp(0.042, 0.02, v), to: (v) => lerp(0.042, 0.02, v), lift: 0.022 });
    pin(blobGeometry(0.036, 0.03, 0.022, { squareness: 0.3 }), outfit.tie, 0, 0.71, 0.03);
  }
  if (outfit.zip) {
    const top = outfit.closed ?? 0.715;
    const points = Array.from({ length: 8 }, (_, i) => lerp(0.05, top, i / 7)).map((y) => vec(0, y, chestZ(0, y) + 0.008));
    group.add(toonMesh(tubeGeometry(points, 0.01, { samples: 30, sides: 8 }), toonMaterial(outfit.zip), { outline: 0.007 }));
    pin(blobGeometry(0.014, 0.03, 0.01), outfit.zip, 0, Math.min(0.66, top - 0.02), 0.024, 0.006);
  } else if (outfit.closed) {
    // Where the two halves of a jacket meet.
    const points = Array.from({ length: 4 }, (_, i) => lerp(0.05, outfit.closed, i / 3)).map((y) => vec(0, y, chestZ(0, y) + 0.004));
    group.add(new THREE.Mesh(tubeGeometry(points, 0.0075, { samples: 14, sides: 6 }), materials.seam));
  }
  if (outfit.buttons) {
    const heights = outfit.buttonHeights ?? [0.12, 0.25, 0.38, 0.51, 0.64];
    for (const y of heights) {
      let x = outfit.tie ? 0.06 : 0; // A tie hides the middle.
      if (outfit.closed) x = 0.035;
      if (outfit.placket) x = opening((y - open.bottom) / (0.76 - open.bottom)) + 0.016;
      pin(blobGeometry(0.018, 0.018, 0.01), outfit.buttons, x, y, outfit.placket ? 0.02 : 0.012, 0.006);
    }
  }
  if (outfit.badge) pin(blobGeometry(0.042, 0.05, 0.018, { squareness: 0.1 }), GOLD, 0.13, 0.56, 0.014);
  if (outfit.letter) {
    const points = [[-0.035, 0.57], [-0.035, 0.5], [0, 0.465], [0.035, 0.5], [0.035, 0.57]]
      .map(([x, y]) => vec(0.13 + x, y, chestZ(0.13 + x, y) + 0.012));
    group.add(toonMesh(tubeGeometry(points, 0.014, { samples: 26, sides: 8, reference: vec(0, 0, 1) }), toonMaterial(outfit.letter), { outline: 0.008 }));
  }
  if (outfit.belt) {
    const buckle = toonMesh(blobGeometry(0.055, 0.045, 0.016, { squareness: 0.5 }), toonMaterial(outfit.buckle ?? GOLD), { outline: 0.009 });
    buckle.position.set(0, -0.025, 0.415 * TORSO_DEPTH + 0.006);
    group.add(buckle);
  }
  if (outfit.pouches) {
    const material = toonMaterial(outfit.pouches);
    for (const angle of [-0.95, -0.5, 0.5, 0.95, 2.4, -2.4]) {
      const pouch = toonMesh(blobGeometry(0.042, 0.055, 0.022, { squareness: 0.55 }), material, { outline: 0.009 });
      pouch.position.set(Math.sin(angle) * 0.415 * TORSO_WIDTH, -0.03, Math.cos(angle) * 0.415 * TORSO_DEPTH);
      pouch.rotation.y = angle;
      group.add(pouch);
    }
  }
}

function createDrawstrings(group, material) {
  return [-1, 1].map((side) => {
    const x = side * 0.095;
    const string = createDrawstring(side, [
      vec(x, 0.71, chestZ(x, 0.71) + 0.03),
      vec(x * 1.06, 0.64, chestZ(x, 0.64) + 0.045),
      vec(x * 1.12, 0.54, chestZ(x, 0.54) + 0.03),
      vec(x * 1.16, 0.41, chestZ(x, 0.41) + 0.028),
    ], material);
    group.add(string.mesh);
    return string;
  });
}

const DRAWSTRING_LENGTH = 0.3;

/** A hoodie string tied at its top. `points` is how it lies on the chest at rest. */
function createDrawstring(side, points, material) {
  const SAMPLES = 32;
  const sweep = new Sweep(SAMPLES, { sides: 10 });
  const rest = new THREE.CatmullRomCurve3(points, false, 'centripetal').getSpacedPoints(SAMPLES - 1);
  const bent = rest.map((point) => point.clone());
  // A knot at the end.
  const radii = rest.map((_, i) => (i / (SAMPLES - 1) > 0.88 ? 0.024 : 0.015) * (i > 0 && i < SAMPLES - 1 ? 1 : 0.05));
  const mesh = toonMesh(sweep.update(bent, radii).geometry, material, { outline: 0.009 });
  mesh.frustumCulled = false; // Its shape changes every frame.
  mesh.children[0].frustumCulled = false;

  return {
    side,
    mesh,
    /** Moves the loose end sideways, and forwards: never back into the chest. */
    update(x, z) {
      const endX = clamp(x, -0.16, 0.16);
      const endZ = clamp(z, 0, 0.2);
      // It doesn't stretch, so the end rises as it swings out.
      const rise = DRAWSTRING_LENGTH - Math.sqrt(DRAWSTRING_LENGTH ** 2 - endX ** 2 - endZ ** 2);
      rest.forEach((point, i) => {
        const loose = (i / (SAMPLES - 1)) ** 1.5;
        bent[i].set(point.x + endX * loose, point.y + rise * loose, point.z + endZ * loose);
      });
      sweep.update(bent, radii);
    },
  };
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

/**
 * A sleeve or trouser leg that bends softly through three joints. With `bare`, a material,
 * the cloth ends after `clothed` of the limb's samples.
 */
function createLimb(material, radiusAt, { bare = null, clothed = 0 } = {}) {
  const sides = 20;
  const sweep = new Sweep(LIMB_SAMPLES, { sides });
  if (bare) {
    const split = clothed * sides * 6;
    sweep.geometry.addGroup(0, split, 0);
    sweep.geometry.addGroup(split, (LIMB_SAMPLES - 1) * sides * 6 - split, 1);
  }
  const mesh = toonMesh(sweep.geometry, bare ? [material, bare] : material);
  mesh.frustumCulled = false; // Its shape changes every frame.
  mesh.children[0].frustumCulled = false;
  const points = Array.from({ length: LIMB_SAMPLES }, () => vec());
  const radii = points.map((_, i) => radiusAt(i / (LIMB_SAMPLES - 1)));
  const control = vec();
  const inside = vec();
  const outwards = vec();
  const fold = new THREE.BufferAttribute(new Float32Array(LIMB_SAMPLES * sides * 3), 3);
  sweep.geometry.setAttribute('fold', fold);

  return {
    mesh,
    points,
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
      // Where the cloth creases: on the inside of the joint, the more the further it bends.
      inside.copy(start).add(end).multiplyScalar(0.5).sub(joint);
      const bent = THREE.MathUtils.smoothstep(inside.length() / Math.max(0.01, start.distanceTo(joint)), 0.12, 0.6);
      inside.normalize();
      const { position } = sweep.geometry.attributes;
      for (let i = 0; i < position.count; i += 1) {
        const ring = Math.floor(i / sides);
        outwards.fromBufferAttribute(position, i).sub(points[ring]).normalize();
        fold.setXYZ(i, ring / (LIMB_SAMPLES - 1), outwards.dot(inside), bent);
      }
      fold.needsUpdate = true;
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

/** A bare arm's hand, plus whatever sleeve dress() puts on it. */
function createArm(side, skin, ring) {
  const hand = createHand(side, skin, ring);
  const clothes = new THREE.Group();
  let sleeve = null;
  let cuff = null;
  let patch = null;

  function dress(materials, outfit) {
    for (const part of [...clothes.children, cuff]) if (part) discard(part, [skin]);
    const short = outfit.shortSleeves;
    sleeve = short
      ? createLimb(
        materials.sleeves,
        stops([[0, 0.02], [0.06, 0.128], [0.3, 0.136], [0.43, 0.14], [0.475, 0.096], [0.92, 0.088], [1, 0.02]]),
        { bare: skin, clothed: 10 },
      )
      : createLimb(
        materials.sleeves,
        stops([[0, 0.02], [0.06, 0.128], [0.3, 0.134], [0.75, 0.123], [0.92, 0.115], [1, 0.02]]),
      );
    clothes.add(sleeve.mesh);
    cuff = short
      ? toonMesh(blobGeometry(0.07, 0.1, 0.07), skin, { outline: 0.012 }) // His wrist.
      : toonMesh(
        bandGeometry(0.088, 0.1),
        toonMaterial(outfit.sleeveCuffs ?? outfit.trim, outfit.plain ? {} : { map: ribTexture(14) }),
      );
    cuff.position.y = -0.04;
    if (outfit.stripes && !short) {
      for (const y of [0.022, 0.058]) {
        const stripe = toonMesh(bandGeometry(0.092, 0.018), toonMaterial(outfit.stripes), { outline: 0 });
        stripe.position.y = y;
        cuff.add(stripe);
      }
    }
    hand.group.add(cuff);
    patch = outfit.patches ? createShoulderPatch(outfit.patches, outfit.top) : null;
    if (patch) clothes.add(patch);
  }

  // Just off the palm, in the loop the curled fingers make.
  const grip = new THREE.Group();
  grip.name = side > 0 ? 'leftHandGrip' : 'rightHandGrip';
  grip.position.set(-side * GRIP_DEPTH, -0.185, 0);
  hand.group.add(grip);

  const joint = vec();
  const along = vec();
  const thumb = vec();
  const across = vec();
  const inward = vec(-side, 0, 0);
  const wanted = vec();
  const toGrip = vec();
  const matrix = new THREE.Matrix4();

  return {
    side,
    grip,
    objects: [clothes, hand.group],
    dress,
    update(shoulder, target, pole, {
      curl, palm, upright, point, thumbOut, bar, back, backwards, hips, atGrip,
    }) {
      wanted.copy(target);
      // Where the grip ends up depends on how the arm bends, so close in on it.
      for (let i = atGrip > 0 ? 12 : 1; i > 0; i -= 1) {
        solveJoint(shoulder, target, ARM_BONE, pole, joint);
        // The hand continues the forearm; `palm`, `upright`, `back` and `bar` roll it
        // around that line.
        along.subVectors(joint, target).normalize();
        thumb.set(-side * palm, Math.abs(along.z) * 0.9, 1 - palm)
          .lerp(UP, upright).lerp(backwards, back).lerp(inward, bar);
        thumb.addScaledVector(along, -thumb.dot(along)).normalize();
        across.crossVectors(along, thumb);
        hand.group.quaternion.setFromRotationMatrix(matrix.makeBasis(across, along, thumb));
        if (i > 1) {
          toGrip.copy(grip.position).applyQuaternion(hand.group.quaternion);
          target.copy(wanted).addScaledVector(toGrip, -atGrip);
        }
      }
      sleeve.update(shoulder, joint, target);
      if (patch) {
        // On the outside of the upper arm, and on top of a raised one.
        along.subVectors(sleeve.points[4], sleeve.points[6]).normalize();
        across.set(side, 0.3, 0).transformDirection(hips.matrix);
        across.addScaledVector(along, -across.dot(along)).normalize();
        thumb.crossVectors(along, across);
        patch.quaternion.setFromRotationMatrix(matrix.makeBasis(thumb, along, across));
        patch.position.copy(sleeve.points[5]).addScaledVector(across, 0.13);
      }
      hand.group.position.copy(target);
      hand.curl(curl, point, thumbOut);
    },
  };
}

/** A police department's emblem, facing +z. */
function createShoulderPatch(color, inside) {
  const patch = new THREE.Group();
  const edge = toonMesh(blobGeometry(0.05, 0.06, 0.016, { squareness: 0.3 }), toonMaterial(color), { outline: 0.008 });
  const middle = toonMesh(blobGeometry(0.03, 0.038, 0.01, { squareness: 0.2 }), toonMaterial(inside), { outline: 0 });
  middle.position.z = 0.01;
  patch.add(edge, middle);
  return patch;
}

/**
 * A cartoon hand in the color of his skin: four fingers hanging along -y and a thumb at +z. The fingers
 * stand just far enough apart for their outlines to draw a line between them.
 */
function createHand(side, skin, ring) {
  const group = new THREE.Group();
  const palm = toonMesh(blobGeometry(0.056, 0.095, 0.116, {
    squareness: 0.25,
    deform: (p) => {
      p.z *= 1 - 0.3 * THREE.MathUtils.smoothstep(p.y, -0.02, 0.095); // Narrow at the wrist.
    },
  }), skin, { outline: 0.012 });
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
    const mesh = toonMesh(sweep.geometry, skin, { outline: 0.011 });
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

  let band = null;
  if (ring) {
    band = toonMesh(new THREE.TorusGeometry(0.029, 0.008, 10, 24), toonMaterial(GOLD), { outline: 0.005 });
    group.add(band);
  }

  let current = null;
  let currentPoint = null;
  let currentThumb = null;
  return {
    group,
    /** Curls the fingers. `point` keeps the index finger out of it, and `thumbOut` the thumb. */
    curl(curled, point, thumbOut) {
      if (curled === current && point === currentPoint && thumbOut === currentThumb) return;
      current = curled;
      currentPoint = point;
      currentThumb = thumbOut;
      for (const [i, { base, length, thumb, sweep, points, radii }] of fingers.entries()) {
        const amount = curled * (1 - (i === 0 ? point : 0)) * (1 - (thumb ? thumbOut : 0));
        const step = length / (SAMPLES - 1);
        points[0].copy(base);
        for (let j = 1; j < SAMPLES; j += 1) {
          const bent = amount * (0.35 + (j / (SAMPLES - 1)) * (thumb ? 1 : 2.5));
          // The thumb starts out pointing away from the fingers.
          const out = thumb ? lerp(0.75 * (1 - amount * 0.8), 1.45, thumbOut) : base.z * 2.6 * (1 - amount);
          points[j].copy(points[j - 1]).add({
            x: inward * Math.sin(bent) * step,
            y: -Math.cos(bent) * Math.cos(out) * step,
            z: Math.cos(bent) * Math.sin(out) * step,
          });
        }
        sweep.update(points, radii, vec(0, 0, 1));
        if (band && i === 2) {
          band.position.copy(points[5]);
          band.quaternion.setFromUnitVectors(vec(0, 0, 1), points[6].clone().sub(points[4]).normalize());
        }
      }
    },
  };
}

function createLeg(side, materials, outfit) {
  const cuffs = outfit.cuffs ?? outfit.pants;
  let trouser;
  if (outfit.shorts) {
    trouser = createLimb(
      materials.joggers,
      stops([[0, 0.05], [0.1, 0.162], [0.525, 0.162], [0.57, 0.112], [0.93, 0.105], [1, 0.03]]),
      { bare: materials.skin, clothed: 12 },
    );
  } else if (outfit.skirt) {
    trouser = createLimb(materials.joggers, stops([[0, 0.05], [0.1, 0.13], [0.5, 0.12], [0.93, 0.108], [1, 0.03]]));
  } else {
    trouser = createLimb(
      materials.joggers,
      stops([[0, 0.05], [0.1, 0.162], [0.4, 0.151], [0.8, 0.145], [0.93, 0.128], [1, 0.03]]),
    );
  }
  const foot = new THREE.Group();
  foot.name = side > 0 ? 'leftFoot' : 'rightFoot';
  foot.add(...createSneaker(materials));
  const cuff = toonMesh(
    bandGeometry(0.102, 0.1),
    outfit.ribbed ? toonMaterial(cuffs, { map: ribTexture(16) }) : toonMaterial(cuffs),
  );
  cuff.position.y = ANKLE_HEIGHT - 0.095;
  foot.add(cuff);
  foot.rotation.y = side * 0.16; // Toes slightly out.

  const hip = vec();
  const ankle = vec();
  const knee = vec();
  const pole = vec();

  return {
    side,
    points: trouser.points,
    objects: [trouser.mesh, foot],
    update(hips, x, y, z, roll, raised, kneesUp) {
      foot.position.set(x, y, z);
      foot.rotation.x = roll + raised;
      // The knee bends the way the toes of a raised leg point.
      pole.set(side * 0.12, kneesUp - Math.sin(raised), Math.cos(raised));
      foot.updateMatrix();
      hip.set(side * 0.145, -0.03, 0).applyMatrix4(hips.matrix);
      ankle.set(0, ANKLE_HEIGHT - 0.01, 0).applyMatrix4(foot.matrix);
      trouser.update(hip, solveJoint(hip, ankle, LEG_BONE, pole, knee), ankle);
    },
  };
}

/**
 * A skirt wrapped around both legs on every frame: half of each ring follows one leg, half
 * the other. So legs never poke through it, whether they walk, sit, pedal or kick.
 */
function createSkirt(legs, length, materials) {
  const HALF = 14; // Points around each leg.
  const rings = Math.round(length * (LIMB_SAMPLES - 1));
  const around = HALF * 2;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings * around * 3), 3));
  const index = [];
  for (let i = 0; i < rings - 1; i += 1) {
    for (let j = 0; j < around; j += 1) {
      const a = i * around + j;
      const b = i * around + ((j + 1) % around);
      index.push(a, b, a + around, b, b + around, a + around);
    }
  }
  geometry.setIndex(index);
  const mesh = toonMesh(geometry, materials.skirt);
  mesh.frustumCulled = false; // Its shape changes every frame.
  mesh.children[0].frustumCulled = false;

  const ordered = [1, -1].map((side) => legs.find((leg) => leg.side === side));
  const sideways = vec();
  const along = vec();
  const out = vec();
  const front = vec();
  return {
    mesh,
    update(hips) {
      const { position } = geometry.attributes;
      for (let i = 0; i < rings; i += 1) {
        // Flares a little towards the hem.
        const radius = lerp(0.172, 0.2, i / (rings - 1));
        ordered.forEach(({ side, points }, half) => {
          const center = points[i + 1];
          along.subVectors(points[i + 2], points[i]).normalize();
          sideways.setFromMatrixColumn(hips.matrix, 0);
          out.copy(sideways).addScaledVector(along, -sideways.dot(along)).normalize();
          front.crossVectors(along, out);
          for (let j = 0; j < HALF; j += 1) {
            // Back to front around his left leg, then front to back around the right one.
            const angle = (j / (HALF - 1) - 0.5) * Math.PI * side;
            const u = Math.cos(angle) * radius * side;
            const v = Math.sin(angle) * radius;
            position.setXYZ(
              i * around + half * HALF + j,
              center.x + out.x * u + front.x * v,
              center.y + out.y * u + front.y * v,
              center.z + out.z * u + front.z * v,
            );
          }
        });
      }
      position.needsUpdate = true;
      geometry.computeVertexNormals();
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
