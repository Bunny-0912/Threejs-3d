import gsap from 'gsap';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  CHARACTER_PRESETS, CHARACTER_SECTIONS, characterPreset, DEFAULT_CHARACTER,
} from '../engine/characterSystem/characterPresets.js';
import { EXPRESSIONS, expressionAt } from '../engine/characterSystem/faceTexture.js';
import { applyCamera, cameraAt, CAMERA_MOVES, CAMERA_SHOTS, handheldBreathe, ROOM_BOUNDS } from '../camera/cameraDirector.js';
import { createHeroCharacter, HERO_ACTIONS, REST_POSE, TRAIL } from '../engine/characterSystem/heroCharacter.js';
import {
  createVehicle, driveVehicle, frameBox, leaveVehicle, VEHICLE_SECTIONS, VEHICLES, vehicleAngle,
} from '../props/vehicles.js';
import { createEnvironment, ENVIRONMENT_SECTIONS, OPEN_FIELD, TIMES_OF_DAY } from '../scenes/environments.js';
import { blobGeometry, createToonLights, lightSkin, toonMaterial, toonMesh } from '../engine/characterSystem/toon.js';

const BACKDROP = '#b9dcf2';
const FOV = 28;
const STORY_LENGTH = 10; // Seconds. Other durations repeat or stretch it.
const FRAME_HEIGHT = 4.2; // Room for the hero and his highest jump.
const FRAME_CENTER = 1.74;
const HOME = -1.25;
const BOX_X = 1.3;
const BOX_SIZE = 0.8;
const BURST = 7.12; // When the box pops.
const ACTION_LENGTH = 5; // Seconds. Every hero action loops or finishes within this.
const ACTION_TURN = 0.75;
const WALK_CADENCE = 1.3; // Step cycles (two steps) per second in the directional walks.
/** How everything but the vehicle is set up. Vehicles need more room: see showVehicle(). */
export const STAGE = { distance: 8.4, near: 0.1, far: 80, fog: [14, 34], sun: [-3.2, 6.5, 5.5], shadow: [-4.5, 4.5, 5, -4, 1, 18], bias: 0.03 };
const VEHICLE_SUN = new THREE.Vector3(-1.2, 6.5, 6).normalize(); // Lights the front and the driver's side.
export const SKY_FAR = 300; // Reaches past the sky of the locations outdoors.
const WALK_ZOOM = 1.15; // Keeps his feet in the picture when he comes close.

/**
 * Framing for actions that need their own: `y` is the height in the middle of the picture,
 * `zoom` how much more of the scene is visible, `x` a shift to screen right and `above`
 * how far the camera looks down from.
 */
const ACTION_VIEWS = {
  superman_fly: { y: 2.1, zoom: 1.1 },
  aerial_clash: { y: 2.35, zoom: 1.25 },
  slam_fall: { y: 2.4, zoom: 1.3 },
  drive_car: { zoom: 1.06 },
  open_door: { x: 0.75, zoom: 1.15 },
  sleep: { x: -0.15, y: 1.1, zoom: 1.1, above: 1.5 },
};

/** The same at a location's own door and bed, measured from the floor or mattress there. */
const SET_VIEWS = {
  open_door: { x: 0.3, y: 2.3, zoom: 1.4 },
  sleep: { x: 0.2, y: 0.9, zoom: 1.2, above: 1.5 },
  stretch: { y: 1.9, zoom: 1.15 },
};
/** What the characters do on a location's own seat or bed. */
const SEAT_ACTIONS = ['sit', 'stand', 'write'];
const BED_ACTIONS = ['sleep', 'stretch'];

/** The Action menu's sections. Hero actions not listed here come first, as "Basics". */
const ACTION_SECTIONS = {
  'Ground fighting': ['fight_stance', 'punch', 'kick', 'block', 'dodge', 'hit_react'],
  'Aerial & superhero': ['superman_fly', 'aerial_clash', 'slam_fall'],
  Vehicles: ['ride_bicycle', 'ride_motorcycle', 'drive_car'],
  Everyday: ['open_door', 'use_phone', 'call_phone', 'think_pose', 'clap', 'thumbs_up', 'sleep', 'stretch'],
};

/** The hero's face through the story. Add, move or change keyframes here. */
const EXPRESSION_KEYFRAMES = [
  { at: 0, expression: 'happy' },
  { at: 2.9, expression: 'shocked' },
  { at: 4.2, expression: 'smug' },
  { at: 5.35, expression: 'angry' },
  { at: 6.25, expression: 'determined' },
  { at: BURST, expression: 'excited' },
  { at: 8.6, expression: 'happy' },
];
const BLINKS = [0.9, 2.2, 4.75, 9.3];

/**
 * Walks towards and away from the camera, for the Action menu and for stories. `length`
 * is in seconds, and `track` is how much of his movement the camera follows. `move`
 * gives his position `z` (and `x`), his `speed` and his `turn` (0 faces the camera). The
 * speed never changes along the way, so neither does the rhythm of his legs.
 */
export const DIRECTIONAL_WALKS = {
  walk_toward_camera: { length: 5, track: 0, move: (time) => walkStraight(time, -4, 1.5, 5) },
  walk_away: { length: 5, track: 0, move: (time) => walkStraight(time, 1.5, -4, 5) },
  walk_turn_away: { length: 10, track: 0.25, move: walkTurnAway },
};

/**
 * Poses the hero `time` seconds into one of DIRECTIONAL_WALKS, and returns his z. To use
 * one in a story, call it in update() instead of hero.setPose():
 * poseDirectionalWalk(hero, 'walk_away', storyTime - 3). `settings` override the pose.
 */
export function poseDirectionalWalk(hero, name, time, settings = {}) {
  const { length, move } = DIRECTIONAL_WALKS[name];
  const t = THREE.MathUtils.clamp(time, 0, length);
  const { x = 0, z, speed, turn, headTurn = 0 } = move(t);
  // Each cycle covers two strides, so this stride keeps the planted foot in place.
  const stride = speed / (2 * WALK_CADENCE);
  const swing = 0.5 + 0.5 * Math.min(1, speed);
  hero.setPose({
    walk: 1, forward: 1, step: t * WALK_CADENCE, stride, turn, headTurn,
    crouch: 0.03, leftSwing: swing, rightSwing: swing, ...settings, x: x + (settings.x ?? 0),
  });
  hero.object.position.z = z; // The pose only places him along x.
  return z;
}

function walkStraight(time, from, to, length) {
  const velocity = (to - from) / length;
  return {
    z: from + velocity * time,
    speed: Math.abs(velocity),
    turn: to > from ? 0 : Math.PI,
  };
}

/** Walks up to the camera, around a tight half circle and off again, without slowing down. */
function walkTurnAway(time) {
  const [start, near, far] = [-3, 1, -4];
  const length = 10;
  const radius = 0.4; // Of the half circle.
  const speed = (near - start + Math.PI * radius + near - far) / length;
  const turnAt = (near - start) / speed;
  const turnLength = (Math.PI * radius) / speed;

  const turned = THREE.MathUtils.clamp((time - turnAt) / turnLength, 0, 1);
  const turn = Math.PI * turned;
  const straight = time < turnAt
    ? start + speed * time
    : near - speed * Math.max(0, time - turnAt - turnLength);
  return {
    x: -radius * Math.cos(turn),
    z: straight + radius * Math.sin(turn),
    speed,
    turn,
    headTurn: 0.35 * Math.sin(turn) ** 2, // The head leads the turn.
  };
}

/**
 * The demo scene. To make your own video, replace this file with one returning the
 * same interface: { scene, camera, setAspect, setDuration, update }. Optional extras:
 * `ready`, a promise for anything that loads before the first frame, `expressions` with
 * setExpression(name), which fill the Expression menu, and `actions` with
 * setAction(name), which fill the Action menu: { 'Section title': [names] }, and
 * `characters` with setCharacter(name), which fill the Character menu:
 * { 'Section title': [{ name, label }] }. `vehicles`, in the same form, fills the Vehicle
 * menu and needs setVehicle(name), setVehicleColor(color) and vehicleColor. `environments`,
 * also in that form, fills the Environment menu and needs `timesOfDay`, { name: label },
 * `environment`, { location, seed, timeOfDay }, and setEnvironment(options).
 *
 * Stories set the stage with setEnvironment(location, options), setTimeOfDay(mode) and
 * setDoorOpen(isOpen), and the camera with setCamera({ shot, move }).
 *
 * Rule for clean exports: everything drawn must be a function of time. No
 * Math.random(), no clocks and no "+= delta" inside update().
 */
export function createDemoScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BACKDROP);
  scene.fog = new THREE.Fog(BACKDROP, ...STAGE.fog);
  const camera = new THREE.PerspectiveCamera(FOV, 1, STAGE.near, STAGE.far);

  const { ambient, sun } = createToonLights();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 2;
  function lightArea([left, right, top, bottom, near, far], bias) {
    Object.assign(sun.shadow.camera, { left, right, top, bottom, near, far });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = bias;
  }

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(130, 96),
    new THREE.MeshLambertMaterial({ color: '#a9dba0', toneMapped: false }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;

  let hero;
  let fit; // How much larger than the hero the picture has to be.
  let boxX; // Keeps the box within reach of his fist.
  function cast(name) {
    const previous = hero;
    hero = createHeroCharacter(name, { life: previous?.life });
    const { hair } = characterPreset(name);
    fit = Math.max(1, hero.height + (hair === 'none' ? 0 : 0.08));
    boxX = (BOX_X - HOME - 1.4) * (hero.height - 1);
    scene.add(hero.object);
    previous?.object.removeFromParent();
    previous?.dispose();
  }
  cast(DEFAULT_CHARACTER);
  const box = createMysteryBox();
  const confetti = createConfetti();
  const clouds = createClouds();
  const env = createEnvironment();
  let vehicle = null;
  scene.add(ambient, sun, floor, clouds, box, confetti.group, env.object);
  resetStage();

  const { timeline, pose, prop, view } = createStory();
  let duration = STORY_LENGTH;
  let frame = { width: 1, height: 1 };
  let chosenExpression = null;
  let chosenAction = null;
  let chosenCamera = null;

  /** The stage at the size that suits the characters, in the colors of the location. */
  function resetStage() {
    const set = env.active;
    const { look } = env;
    env.unframe();
    clouds.visible = !set;
    scene.background.set(look.backdrop);
    scene.fog.color.set(look.backdrop);
    floor.material.color.set(look.ground);
    env.paintFloor(floor.material);
    ambient.color.copy(look.ambient);
    sun.color.copy(look.sun);
    lightSkin(look.skin, look.ambient, look.sun);

    Object.assign(camera, { fov: FOV, near: STAGE.near, far: set ? SKY_FAR : STAGE.far });
    camera.updateProjectionMatrix();
    [scene.fog.near, scene.fog.far] = look.fog ?? STAGE.fog;
    floor.scale.setScalar(1);
    floor.position.y = 0;
    clouds.scale.setScalar(1);
    clouds.position.set(0, 0, 0);
    sun.position.set(...(look.sunAt ?? STAGE.sun));
    lightArea(look.shadow ?? STAGE.shadow, STAGE.bias);
  }

  /** How the location wants to be seen: wider than the open field, above all in 9:16. */
  function cameraPose() {
    const pose = env.active
      ? env.defaultCameraPose(camera.aspect)
      : { fov: FOV, zoom: 1, y: FRAME_CENTER, above: 0.35 };
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    return { ...pose, slope: Math.tan(THREE.MathUtils.degToRad(pose.fov / 2)) };
  }

  /** Aims at `target` from where the camera is, with a little sway, and never through a wall. */
  function aim(target, time, amount = 1) {
    const sway = handheldBreathe(time, amount);
    camera.position.x += sway.x;
    camera.position.y += sway.y;
    if (env.active && env.look.indoor && !vehicle) {
      camera.position.x = THREE.MathUtils.clamp(camera.position.x, ...ROOM_BOUNDS.x);
      // The room has no front wall, so there the camera may stand back.
      camera.position.z = Math.max(camera.position.z, ROOM_BOUNDS.z[0]);
    }
    camera.lookAt(target);
    camera.rotateZ(sway.roll);
  }

  /** The hero in one of the director's shots, if setCamera() chose one. */
  function directCamera(time) {
    if (!chosenCamera) return;
    const { x, y, z } = hero.object.position;
    const length = chosenCamera.duration ?? ACTION_LENGTH;
    applyCamera(camera, cameraAt({
      ...chosenCamera,
      subjects: [{ id: 'hero', x, y, z, height: hero.height, turn: hero.object.rotation.y }],
      time: time % length, duration: length, clock: time, aspect: camera.aspect, indoor: Boolean(env.active && env.look.indoor),
    }));
  }

  /** The hero at the wheel, with the camera as far away as the vehicle and the format need. */
  function showVehicle(time) {
    const { yaw, elevation } = vehicleAngle(vehicle, camera.aspect);
    const bounds = driveVehicle(vehicle, hero, time, yaw);
    const blink = Math.max(0, 1 - Math.abs((time % ACTION_LENGTH) - 2.2) / 0.09);
    hero.setExpression(chosenExpression ?? 'happy', { blink });
    box.visible = false;
    confetti.group.visible = false;

    const { position, target, distance } = frameBox(bounds, { yaw, elevation, aspect: camera.aspect, fov: FOV });
    camera.position.copy(position);
    aim(target, time, distance / STAGE.distance);

    // The ground has to reach the horizon behind a bicycle and a bus.
    const size = distance / STAGE.distance;
    const reach = Math.max(bounds.min.length(), bounds.max.length());
    camera.fov = FOV;
    camera.near = distance * 0.1; // Close to the street, so that its markings never flicker.
    camera.far = Math.max(distance * 12, SKY_FAR);
    camera.updateProjectionMatrix();
    env.frameVehicle({ yaw });
    scene.fog.near = distance + reach * 1.5;
    scene.fog.far = scene.fog.near + Math.max(distance * 2.5, 90);
    floor.scale.setScalar(Math.max(1, size));
    floor.position.y = -0.05 * Math.max(1, size); // Well below the asphalt, seen from afar.

    // Shadows have to cover all of it too.
    sun.position.copy(VEHICLE_SUN).multiplyScalar(reach * 2.5);
    lightArea([-reach, reach, reach, -reach, reach, reach * 5], STAGE.bias * Math.max(1, reach / 4.5));
  }

  function removeVehicle() {
    if (!vehicle) return;
    vehicle.dispose();
    vehicle = null;
    leaveVehicle(hero);
    env.setDriving(false);
    resetStage();
  }

  /** From the middle of the floor, where every pose puts him, to a spot on the set. */
  function moveTo({ x, y, z }) {
    hero.object.position.x += x;
    hero.object.position.y += y;
    hero.object.position.z += z;
  }

  /** The hero alone, in the middle of the picture. */
  function showAction(videoTime) {
    const walk = DIRECTIONAL_WALKS[chosenAction];
    const time = videoTime % (walk?.length ?? ACTION_LENGTH);
    const spot = env.characterAnchor;
    let tracked = 0; // How far the camera follows him along z.
    let place = null; // The location's own door, seat or bed, if he uses that.
    if (chosenAction === 'open_door' && env.hasDoor) place = env.useDoor(hero, time);
    else if (BED_ACTIONS.includes(chosenAction) && env.bedAnchor) place = env.useBed(hero, chosenAction, time);
    else if (SEAT_ACTIONS.includes(chosenAction) && env.seatAnchor && (chosenAction !== 'write' || env.seatAnchor.desk)) {
      place = env.useSeat(hero, chosenAction, time);
    } else {
      if (walk) tracked = poseDirectionalWalk(hero, chosenAction, time) * walk.track;
      else {
        const turn = HERO_ACTIONS[chosenAction].turn ?? ACTION_TURN;
        hero.setAction(chosenAction, time, { turn, showProps: true });
      }
      moveTo(spot);
    }
    const blink = Math.max(0, 1 - Math.abs(time - 2.2) / 0.09);
    hero.setExpression(chosenExpression ?? HERO_ACTIONS[chosenAction]?.expression ?? 'happy', { blink });
    box.visible = false;
    confetti.group.visible = false;
    const pose = cameraPose();
    const view = (place && SET_VIEWS[chosenAction]) ?? ACTION_VIEWS[chosenAction] ?? {};
    const { zoom = walk ? WALK_ZOOM : 1, above = pose.above } = view;
    const x = (view.x ?? 0) * hero.height;
    const y = (view.y ?? (place ? FRAME_CENTER : pose.y)) * fit;
    const height = frame.height * zoom * (place ? 1 : pose.zoom) * fit;
    const distance = height / 2 / pose.slope;
    const center = place?.position ?? { x: spot.x, y: spot.y, z: spot.z + tracked };
    const orbit = place?.orbit ?? 0;
    const target = new THREE.Vector3(
      center.x + x * Math.cos(orbit), center.y + y, center.z - x * Math.sin(orbit),
    );
    camera.position.set(Math.sin(orbit) * distance, above, Math.cos(orbit) * distance).add(target);
    aim(target, videoTime);
    directCamera(videoTime);
  }

  return {
    scene,
    camera,
    expressions: EXPRESSIONS,

    /** Holds one expression for the whole video, or follows the story again with null. */
    setExpression(name) {
      chosenExpression = name;
    },

    characters: Object.fromEntries(Object.entries(CHARACTER_SECTIONS).map(([title, names]) => [
      title, names.map((name) => ({ name, label: CHARACTER_PRESETS[name].label })),
    ])),

    /** Recasts the video. The expression, action and lifelike motion stay as they are. */
    setCharacter: cast,

    actions: {
      Basics: Object.keys(HERO_ACTIONS).filter((name) => !Object.values(ACTION_SECTIONS).flat().includes(name)),
      'Directional walks': Object.keys(DIRECTIONAL_WALKS),
      ...ACTION_SECTIONS,
    },

    /** Shows one action for the whole video, or follows the story again with null. */
    setAction(name) {
      chosenAction = name;
      removeVehicle();
    },

    vehicles: Object.fromEntries(Object.entries(VEHICLE_SECTIONS).map(([title, names]) => [
      title, names.map((name) => ({ name, label: VEHICLES[name].label })),
    ])),

    /**
     * Puts the character at the wheel of a vehicle, in its own color, instead of the story
     * or action. Vehicles always drive in the city street. Everything comes back with null.
     */
    setVehicle(name) {
      const next = name ? createVehicle(name) : null;
      removeVehicle();
      vehicle = next;
      if (vehicle) {
        scene.add(vehicle.object);
        env.setDriving(true);
      }
      resetStage();
    },

    /** Repaints the vehicle, or gives it back its own color with null. */
    setVehicleColor(color) {
      vehicle?.setColor(color);
    },

    /** The color the chosen vehicle came in. */
    get vehicleColor() {
      return vehicle?.color ?? null;
    },

    environments: {
      '': [{ name: OPEN_FIELD, label: 'Open Field / Default' }],
      ...ENVIRONMENT_SECTIONS,
    },
    timesOfDay: TIMES_OF_DAY,

    /** The builder itself. To change the set use setEnvironment(), which also lights it. */
    get environment() {
      return env;
    },

    /**
     * Changes the set: setEnvironment('kitchen', { seed, wallColor, timeOfDay, props }), or
     * all of it in one object, with `location`. What is left out stays locked: see
     * createEnvironment().
     */
    setEnvironment(location, options = {}) {
      env.build(typeof location === 'string' ? { ...options, location } : location);
      resetStage();
    },

    /** Changes only the light: 'day', 'sunset' or 'night'. */
    setTimeOfDay(mode) {
      env.build({ timeOfDay: mode });
      resetStage();
    },

    /** Leaves the location's door open, or closes it again. */
    setDoorOpen(isOpen) {
      env.setDoorOpen(isOpen);
    },

    cameraShots: CAMERA_SHOTS,
    cameraMoves: CAMERA_MOVES,

    /**
     * Films the hero with the camera director: setCamera({ shot: 'closeup', move:
     * 'slow_push_in', duration: 3 }). Goes back to the scene's own camera with null.
     */
    setCamera(options) {
      chosenCamera = options ?? null;
    },

    setAspect(aspect) {
      // Fit the action's width and the hero's height, whichever needs more room.
      const height = Math.max(FRAME_HEIGHT, 3.2 / aspect);
      frame = { height, width: height * aspect };
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },

    setDuration(seconds) {
      duration = seconds;
    },

    update(time) {
      env.update(time);
      if (vehicle) {
        showVehicle(time);
        return;
      }
      if (chosenAction) {
        showAction(time);
        return;
      }
      const repeats = Math.max(1, Math.round(duration / STORY_LENGTH));
      const storyTime = ((time / duration) * repeats * STORY_LENGTH) % STORY_LENGTH;
      // His poses a moment ago, for the drawstrings.
      const trail = TRAIL.map((ago) => {
        timeline.time(Math.max(0, storyTime - ago));
        return { ...pose };
      });
      timeline.time(storyTime);

      const breath = Math.sin((storyTime / STORY_LENGTH) * Math.PI * 2 * 5);
      hero.setPose({
        ...pose,
        crouch: pose.crouch + 0.008 * (1 + breath),
        leftY: pose.leftY + breath * 0.012,
        rightY: pose.rightY + breath * 0.012 + pose.wave * 0.02,
        rightX: pose.rightX + pose.wave * 0.13,
      }, trail);
      // In a location he starts out right in the middle.
      const anchor = env.characterAnchor;
      const spot = env.active ? { ...anchor, x: anchor.x - HOME } : anchor;
      moveTo(spot);

      const { expression, from, mix } = chosenExpression
        ? { expression: chosenExpression }
        : expressionAt(EXPRESSION_KEYFRAMES, storyTime);
      const blink = Math.max(...BLINKS.map((at) => 1 - Math.min(1, Math.abs(storyTime - at) / 0.09)));
      hero.setExpression(expression, { from, mix, blink });

      box.visible = prop.size > 0.001 && prop.y < 6;
      box.position.set(spot.x + BOX_X + boxX + prop.shake * Math.sin(storyTime * 55) * 0.03, spot.y + prop.y, spot.z + 0.05);
      box.rotation.y = -0.35;
      box.scale.set(prop.size * (2 - prop.squash), prop.size * prop.squash, prop.size * (2 - prop.squash));
      confetti.group.position.set(spot.x + boxX, spot.y, spot.z);
      confetti.update(storyTime - BURST);

      // Close-ups may not crop the action in narrow formats.
      const shot = cameraPose();
      const zoom = Math.max(view.zoom, Math.min(1, 2.5 / frame.width));
      const distance = (frame.height * zoom * shot.zoom * fit) / 2 / shot.slope;
      const centerY = spot.y + THREE.MathUtils.lerp(shot.y, view.y, (1 - zoom) / (1 - view.zoom || 1)) * fit;
      const x = spot.x + view.x;
      camera.position.set(x + view.orbit * distance, centerY + shot.above, spot.z + distance);
      aim(new THREE.Vector3(x, centerY, spot.z), time);
      directCamera(time);
    },
  };
}

/* ---------------------------------- Story --------------------------------- */

const hands = (side, x, y, z, curl = 0.35, palm = 0) => {
  const sign = side === 'left' ? 1 : -1;
  return {
    [`${side}X`]: sign * x, [`${side}Y`]: y, [`${side}Z`]: z, [`${side}Curl`]: curl, [`${side}Palm`]: palm,
  };
};
const REST_LEFT = hands('left', REST_POSE.leftX, REST_POSE.leftY, REST_POSE.leftZ);
const REST_RIGHT = hands('right', -REST_POSE.rightX, REST_POSE.rightY, REST_POSE.rightZ);

/** GSAP keyframes. Every track ends on its starting value, so the video loops. */
function createStory() {
  const waving = hands('right', 0.66, 1.12, 0.16, 0.02, 1);
  // Both arms hang at his sides unless a keyframe below moves them.
  const pose = { ...REST_POSE, x: HOME, turn: 0.12, headTilt: -0.06, wave: 0 };
  const prop = { y: 8, size: 1, squash: 1, shake: 0 };
  const view = { x: -0.95, y: FRAME_CENTER, zoom: 1, orbit: 0 };
  const start = { ...pose };

  const timeline = gsap.timeline({ paused: true });
  const act = (at, duration, values, ease = 'power2.inOut') => timeline.to(pose, { ...values, duration, ease }, at);
  const show = (at, duration, values, ease = 'sine.inOut') => timeline.to(view, { ...values, duration, ease }, at);
  const move = (at, duration, values, ease = 'none') => timeline.to(prop, { ...values, duration, ease }, at);

  // Hello!
  act(0.05, 0.3, { ...waving, headTilt: -0.1 });
  act(0.3, 0.2, { wave: 1 }, 'sine.inOut');
  act(0.5, 0.2, { wave: -1 }, 'sine.inOut');
  act(0.7, 0.2, { wave: 1 }, 'sine.inOut');
  act(0.9, 0.15, { wave: 0 }, 'sine.inOut');

  // Strolls across. Two cycles of 0.7 units, matched by `stride`, so no foot slides.
  act(1, 0.35, { ...REST_RIGHT, turn: 1.05, headTilt: 0, headTurn: -0.45 });
  act(1.15, 0.25, { walk: 1 }, 'sine.inOut');
  act(1.2, 1.5, { x: HOME + 1.4, step: 2 }, 'sine.inOut');
  act(2.5, 0.25, { walk: 0 }, 'sine.inOut');
  show(1.1, 1.7, { x: 0.68 });

  // A mystery box crashes down: shock.
  move(2.55, 0.35, { y: 0 }, 'power2.in');
  move(2.9, 0.07, { squash: 0.72 });
  move(2.97, 0.45, { squash: 1 }, 'elastic.out(1, 0.35)');
  act(2.9, 0.16, {
    jump: 0.24, lean: -0.16, turn: 0.55, headTurn: -0.1, headNod: -0.08,
    ...hands('left', 0.62, 0.98, 0.3, 0, 1), ...hands('right', 0.62, 0.98, 0.3, 0, 1),
  }, 'power2.out');
  act(3.06, 0.16, { jump: 0 }, 'power2.in');
  act(3.22, 0.1, { crouch: 0.07 }, 'power1.out');
  act(3.32, 0.25, { crouch: 0.02 });
  show(2.95, 0.4, { zoom: 0.95, x: 0.55, y: 1.68 }, 'power2.out');

  // Oh, just a box. Arms relaxed at his sides.
  act(4.1, 0.4, {
    lean: -0.05, crouch: 0, turn: 0.25, sway: 0.06, headTilt: 0.2, headTurn: 0.1,
    ...REST_LEFT, ...REST_RIGHT,
  });
  show(4.1, 0.6, { zoom: 0.8, x: 0.42, y: 1.78, orbit: -0.08 });

  // The box rattles at him: anger, with fists and a stamp.
  move(5.2, 0.1, { shake: 1 });
  move(5.9, 0.15, { shake: 0 });
  act(5.3, 0.25, {
    turn: 0.6, lean: 0.18, sway: 0, headTilt: 0, headTurn: -0.15, headNod: -0.04, stance: 0.24,
    ...hands('left', 0.48, 0.12, 0.26, 1), ...hands('right', 0.48, 0.12, 0.26, 1),
  }, 'power3.out');
  act(5.6, 0.12, { jump: 0.09 }, 'power1.out');
  act(5.72, 0.1, { jump: 0, crouch: 0.06 }, 'power2.in');
  act(5.82, 0.2, { crouch: 0.02 });
  show(5.2, 0.5, { zoom: 0.92, x: 0.6, y: 1.62, orbit: 0.05 });

  // Determined: winds up...
  act(6.2, 0.45, {
    turn: 0.8, twist: -0.5, headTurn: 0.15, lean: 0.12, crouch: 0.1,
    ...hands('right', 0.6, 0.85, -0.2, 1), ...hands('left', 0.3, 0.55, 0.46, 1),
  });
  // ...and slams the box, which bursts into confetti.
  act(6.9, 0.14, { twist: 0.45, headTurn: -0.65, lean: 0.24, ...hands('right', 0.06, -0.02, 0.72, 1) }, 'power3.in');
  move(7.03, 0.08, { size: 1.2, squash: 0.8 }, 'power2.out');
  move(7.11, 0.05, { size: 0 }, 'power2.in');

  // Excited: two big jumps.
  act(7.2, 0.25, {
    turn: 0.15, twist: 0, headTurn: 0, lean: 0, crouch: 0.12, stance: 0.2,
    ...hands('left', 0.68, 1.16, 0.1, 0.05, 1), ...hands('right', 0.68, 1.16, 0.1, 0.05, 1),
  });
  for (const at of [7.45, 8]) {
    act(at, 0.2, { jump: 0.42, crouch: 0 }, 'power2.out');
    act(at + 0.2, 0.2, { jump: 0 }, 'power2.in');
    act(at + 0.4, 0.15, { crouch: at < 8 ? 0.12 : 0 }, 'sine.out');
  }
  act(7.45, 0.27, { headTilt: 0.16 });
  act(8, 0.27, { headTilt: -0.12 });
  show(BURST, 0.5, { zoom: 1, x: 0.4, y: FRAME_CENTER, orbit: 0 }, 'power2.out');

  // Strolls home, ready to wave again.
  timeline.set(pose, { heading: -1, step: 0 }, 8.4);
  act(8.45, 0.3, { turn: -1.05, headTilt: 0, headTurn: 0.45, stance: REST_POSE.stance, ...REST_LEFT, ...REST_RIGHT });
  act(8.55, 0.2, { walk: 1 }, 'sine.inOut');
  act(8.55, 1.05, { x: HOME, step: 2 }, 'sine.inOut');
  act(9.45, 0.2, { walk: 0 }, 'sine.inOut');
  act(9.55, 0.4, { turn: start.turn, headTurn: 0, headTilt: start.headTilt, headNod: 0 });
  show(8.5, 1.3, { x: -0.95 });
  timeline.set(pose, { heading: 1, step: 0 }, 9.99);
  timeline.set(prop, { y: 8, size: 1, squash: 1 }, 9.99);

  // Play through once so every tween records its start value in order. After this,
  // seeking to any time gives the same result whichever way you get there.
  timeline.time(STORY_LENGTH).time(0);
  return { timeline, pose, prop, view };
}

/* ---------------------------------- Props --------------------------------- */

function createMysteryBox() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  context.fillStyle = '#FFC93C';
  context.fillRect(0, 0, 256, 256);
  // Drawn rather than typed, so it looks the same with any system font.
  context.strokeStyle = '#FFFFFF';
  context.lineWidth = 34;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.arc(128, 92, 42, Math.PI, Math.PI * 2.3);
  context.quadraticCurveTo(128, 132, 128, 158);
  context.stroke();
  context.beginPath();
  context.arc(128, 208, 19, 0, Math.PI * 2);
  context.fillStyle = '#FFFFFF';
  context.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  const geometry = new RoundedBoxGeometry(BOX_SIZE, BOX_SIZE, BOX_SIZE, 5, 0.09);
  geometry.translate(0, BOX_SIZE / 2 + 0.018, 0); // Squash towards the floor.
  return toonMesh(geometry, toonMaterial('#FFFFFF', { map: texture }), { outline: 0.018 });
}

function createConfetti() {
  const group = new THREE.Group();
  const geometry = blobGeometry(0.05, 0.05, 0.016, { squareness: 0.4 });
  const colors = ['#FFC93C', '#FF6B6B', '#4D96FF', '#FFFFFF', '#9B5DE5'].map((color) => toonMaterial(color));
  const pieces = Array.from({ length: 46 }, (_, i) => {
    const mesh = toonMesh(geometry, colors[i % colors.length], { outline: 0.008, receiveShadow: false });
    group.add(mesh);
    const angle = i * 2.39996; // Golden angle: even spread without randomness.
    const spread = Math.sqrt((i + 0.5) / 46);
    return {
      mesh,
      spin: 4 + (i % 7),
      velocity: new THREE.Vector3(
        Math.cos(angle) * spread * 2.1,
        3.1 + ((i * 7) % 11) * 0.22,
        Math.sin(angle) * spread * 1.6,
      ),
    };
  });

  return {
    group,
    /** `age` is the time since the burst. */
    update(age) {
      group.visible = age > 0 && age < 2;
      if (!group.visible) return;
      for (const { mesh, velocity, spin } of pieces) {
        mesh.position.set(
          BOX_X + velocity.x * age,
          Math.max(0.02, 0.45 + velocity.y * age - 3.4 * age ** 2),
          velocity.z * age,
        );
        mesh.rotation.set(age * spin, age * spin * 0.7, 0);
        mesh.scale.setScalar(Math.min(1, age * 12) * (1 - THREE.MathUtils.smoothstep(age, 1.3, 2)));
      }
    },
  };
}

export function createClouds() {
  const group = new THREE.Group();
  const material = toonMaterial('#FFFFFF', { fog: false });
  const puffs = [[0, 0, 1], [-0.85, -0.16, 0.66], [0.85, -0.12, 0.72]];
  for (const [x, y, scale] of [[-5.2, 4.6, 1], [4.6, 5.6, 1.15], [0.4, 7.4, 0.8]]) {
    for (const [dx, dy, size] of puffs) {
      const puff = toonMesh(blobGeometry(0.95 * size, 0.62 * size, 0.5 * size), material, {
        outline: 0,
        receiveShadow: false,
      });
      puff.castShadow = false;
      puff.position.set(x + dx * scale, y + dy * scale, -11);
      puff.scale.setScalar(scale);
      group.add(puff);
    }
  }
  return group;
}
