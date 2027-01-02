import * as THREE from 'three';
import { applyCamera, cameraAt, EYE_LEVEL } from '../camera/cameraDirector.js';
import { createDepthOfField } from '../camera/depthOfField.js';
import { setHairPreview } from '../engine/characterSystem/characterPresets.js';
import { actionPose, createHeroCharacter, HERO_ACTIONS, RIG } from '../engine/characterSystem/heroCharacter.js';
import { createToonLights, lightSkin } from '../engine/characterSystem/toon.js';
import { createVehicle, driveVehicle, leaveVehicle, VEHICLE_SCALE } from '../props/vehicles.js';
import { createClouds, SKY_FAR, STAGE } from '../scene/demoScene.js';
import { createEnvironment } from '../scenes/environments.js';
import { Stage } from '../stage.js';
import { BACK_WALL, isIndoor } from './catalog.js';
import { createHandProps, FREE_HANDED, HOLD_POSES } from './handProps.js';
import {
  countdownAt, drawBubble, drawCountdown, drawEffect, drawLetterbox, drawLightning, drawPicture, drawSubtitle, drawTitle, drawTransition, loadFonts, transitionAt,
} from './overlays.js';
import { settledAt, stateAt } from './storyDirector.js';

/*
 * Films a timeline from storyDirector.js. createEpisodeStage() returns { canvas, seek }, and
 * seek(time) draws the finished frame at that time, overlays included. A frame depends on
 * nothing but the timeline and its time, so parts rendered on different days match.
 */

const { clamp, lerp, smoothstep } = THREE.MathUtils;
/** How far walks lean forwards by themselves. */
const WALK_LEAN = { run: 0.3, carry_box_both: -0.07 };
/** Parts of a pose that never shoot past their goal. */
const KEPT = new Set(['pitch', 'asleep', 'jump', 'altitude', 'walk', 'run', 'grounded', 'leftFootY', 'rightFootY', 'leftCurl', 'rightCurl', 'leftAtGrip', 'rightAtGrip']);
const FEARFUL = { panicked: 1, frozen: 0.8, shocked: 0.35 };
const NOBODY = { id: null, x: 0, y: 0, z: -0.5, height: 1, turn: 0 };

/** Where effects sit on a character: [sideways, height, towards the camera]. */
const EFFECT_SPOTS = {
  impact_burst: [0.6, 1.6, 0.7], running_dust: [0, 0.1, 0.2], sweat_drop: [0.66, 2.8, 0.2], anger_vein: [0.85, 2.85, 0.2],
  question_mark: [0.1, 3.5, 0], heart_pop: [0.2, 3.2, 0.2],
};

/** One location with its lighting, and the spots that only the location knows. */
function createSet(scene) {
  const env = createEnvironment();
  env.object.visible = false;
  scene.add(env.object);
  let anchors = {};
  let built = null;
  return {
    env,
    get anchors() { return anchors; },
    build({ location, timeOfDay, wallColor = null, props = null, design = null }, seed) {
      const key = JSON.stringify([location, timeOfDay, wallColor, props, design]);
      if (key === built) return;
      built = key;
      env.build({ location, timeOfDay, wallColor, props, design, seed });
      const { seatAnchor: seat, bedAnchor: bed, doorAnchor: door } = env;
      // Heights are where his feet would be if he stood with his eyes at that level.
      anchors = {
        ...(seat && { seat: { x: seat.position.x + Math.sin(seat.rotationY) * 0.2, y: seat.position.y - 0.8, z: seat.position.z + Math.cos(seat.rotationY) * 0.2, turn: seat.rotationY } }),
        ...(bed && {
          bed: { x: bed.position.x, y: bed.position.y - 2.1, z: bed.position.z, turn: 0.15 },
          mattress: { x: bed.position.x + 0.5, y: bed.position.y, z: bed.position.z, turn: 0.15 },
        }),
        ...(door && { door: { x: door.position.x, y: door.position.y, z: door.position.z, turn: Math.PI } }),
      };
    },
  };
}

/** The 3D scene, in the form that Stage expects. */
function createEpisodeScene(timeline, mouth) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#000000');
  scene.fog = new THREE.Fog('#000000', 10, 100);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, SKY_FAR);
  const { ambient, sun } = createToonLights();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 2;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(130, 96), new THREE.MeshLambertMaterial({
    toneMapped: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8, // So that it never shows through roads and rugs.
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const clouds = createClouds();
  scene.add(ambient, sun, sun.target, floor, clouds);

  const sets = []; // One for the scenes and two for split screens, made when needed.
  const setFor = (index) => (sets[index] ??= createSet(scene));

  // Everybody is made once and wears the same clothes in all parts.
  const cast = Object.fromEntries(Object.entries(timeline.cast).map(([id, { character, look = {}, hair, hairColor, lids }], index) => {
    setHairPreview({ style: hair, color: hairColor });
    const hero = createHeroCharacter(character, { look, ...(lids && { flatLids: lids === 'flat' }) });
    setHairPreview();
    hero.object.name = id;
    hero.object.visible = false;
    Object.assign(hero.life, { lookAround: false, headTurning: false });
    scene.add(hero.object);
    return [id, { hero, props: createHandProps(hero), offset: index * 0.83 }]; // Nobody blinks in step.
  }));

  const vehicles = new Map();
  function vehicleFor({ id, type, color }) {
    const key = `${id}|${type}|${color}`;
    if (!vehicles.has(key)) {
      const vehicle = createVehicle(type, color ? { color } : {});
      scene.add(vehicle.object);
      vehicles.set(key, vehicle);
    }
    return vehicles.get(key);
  }

  function light(env, centerX) {
    const { look, active } = env;
    scene.background.set(look.backdrop);
    scene.fog.color.set(look.backdrop);
    [scene.fog.near, scene.fog.far] = look.fog ?? STAGE.fog;
    floor.material.color.set(look.ground);
    env.paintFloor(floor.material);
    ambient.color.copy(look.ambient);
    sun.color.copy(look.sun);
    lightSkin(look.skin, look.ambient, look.sun);
    clouds.visible = !active;
    const [x, y, z] = look.sunAt ?? STAGE.sun;
    sun.position.set(x + centerX, y, z);
    sun.target.position.set(centerX, 0, 0);
    const [left, right, top, bottom, near, far] = look.shadow ?? STAGE.shadow;
    Object.assign(sun.shadow.camera, { left, right, top, bottom, near, far });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = STAGE.bias;
  }

  /** The lips at a time, from the recording. Null without one, which makes them move anyway. */
  function lipsAt(time) {
    if (!mouth) return null;
    const frame = clamp(Math.round(time * timeline.fps), 0, mouth.open.length - 1);
    return { open: mouth.open[frame], round: mouth.round[frame] };
  }

  /** Poses a character the way stateAt() describes. */
  function pose(actor, { env, time, clock, beat, driven }) {
    const { hero, props, offset } = cast[actor.id];
    const { action, actionTime } = actor;
    const voiced = actor.talking ? lipsAt(time) : null;
    Object.assign(hero.life, {
      time: clock + offset,
      isTalking: actor.talking, mouth: voiced,
      gestures: actor.talking ? smoothstep(time, beat.span[0], beat.span[0] + 0.4) * (1 - smoothstep(time, beat.span[1] - 0.35, beat.span[1])) : 0,
      blink: actor.blink ?? null,
      lookX: actor.lookX, lookY: actor.lookY, headYaw: actor.headYaw, headPitch: actor.headPitch,
      breathing: 1.15,
    });
    leaveVehicle(hero);
    hero.object.visible = true;

    // In a car, only a phone fits into the hand that lets go of the wheel.
    const texting = Boolean(driven && !driven.vehicle.rider && actor.prop === 'phone');
    const holds = texting || (actor.prop && !driven && (actor.gait || FREE_HANDED.includes(action))) ? actor.prop : null;
    const held = holds ? HOLD_POSES[holds] : {};
    const { turn } = actor;
    let placed = false; // By the vehicle or the location itself.
    if (driven) {
      driveVehicle(driven.vehicle, hero, clock, driven.state.turn, driven.roll, { phone: texting });
      placed = true;
    } else if (actor.gait) {
      const settings = { turn, walk: actor.walk, stride: actor.stride, lean: WALK_LEAN[action.startsWith('carry_') ? action : actor.gait] ?? 0, ...held };
      settings.lean = settings.lean * actor.walk + actor.lean;
      settings.grounded = 1;
      actor.feet.forEach(({ x, z, air }, i) => {
        const name = i ? 'right' : 'left';
        Object.assign(settings, { [`${name}GoX`]: x, [`${name}GoZ`]: z, [`${name}Air`]: air });
      });
      if (action.startsWith('carry_')) hero.setAction(action, actor.cycles, { ...settings, showProps: true });
      else if (actor.gait === 'run') hero.setAction('run', actor.cycles / 1.6, settings);
      else hero.setAction('walk', actor.cycles, settings);
    } else if (action === 'open_door' && env.hasDoor) {
      env.useDoor(hero, actionTime);
      placed = true;
    } else if (actor.spot === 'seat' && env.seatAnchor && (['sit', 'stand'].includes(action) || (action === 'write' && env.seatAnchor.desk))) {
      env.useSeat(hero, action, actionTime);
      placed = true;
    } else if (actor.spot === 'bed' && env.bedAnchor && ['sleep', 'stretch'].includes(action)) {
      env.useBed(hero, action, actionTime);
      placed = true;
    } else {
      const settings = {};
      if (actor.before && actor.mix !== 1) {
        // Winds up, moves from one pose into the next, and settles.
        const from = actionPose(actor.before.action, Math.max(0, actor.before.actionTime));
        const to = actionPose(action, Math.max(0, actionTime));
        // Nobody tips over further than he should, or sinks into the floor.
        for (const key of Object.keys(to)) settings[key] = lerp(from[key], to[key], KEPT.has(key) ? clamp(actor.mix, 0, 1) : actor.mix);
      }
      const pose = () => actionPose(action, Math.max(0, actionTime));
      if (actor.lean) settings.lean = (settings.lean ?? pose().lean) + actor.lean;
      if (action === 'idle' && FEARFUL[actor.expression]) {
        // Fear makes small, and trembles.
        const fear = FEARFUL[actor.expression] * actor.face;
        settings.crouch = (settings.crouch ?? pose().crouch) + 0.05 * fear;
        settings.hipsX = (settings.hipsX ?? pose().hipsX) + 0.006 * fear * Math.sin(time * 57);
        settings.shrug = (settings.shrug ?? pose().shrug) + 0.5 * fear;
      }
      Object.assign(settings, held, { x: 0, turn: HERO_ACTIONS[action].turn ?? turn });
      hero.setAction(action, actionTime, { showProps: Boolean(HERO_ACTIONS[action].props), ...settings });
    }
    if (!placed) {
      const { position } = hero.object;
      position.x += actor.x;
      position.y += actor.y;
      position.z += actor.z;
    }
    if (!driven && actor.bounce) {
      const { scale } = hero.object;
      scale.set(scale.x * (1 - actor.bounce * 0.6), scale.y * (1 + actor.bounce), scale.z * (1 - actor.bounce * 0.6));
    }
    props.show(holds, texting ? 1 : 0);
    hero.setExpression(actor.expression, { from: actor.from, mix: actor.face });
  }

  const hideEverybody = () => {
    for (const { hero } of Object.values(cast)) hero.object.visible = false;
    for (const vehicle of vehicles.values()) vehicle.object.visible = false;
  };

  const settled = new Map(); // By beat: it never changes while one lasts.

  /** What the camera of a beat looks at, in cameraAt()'s terms. */
  function subjectsOf(state, anchors) {
    const { beat, index, actors } = state;
    if (!settled.has(index)) {
      const end = settledAt(timeline, beat, anchors);
      const start = new Map(stateAt(timeline, beat.from, anchors).actors.map((actor) => [actor.id, actor]));
      for (const actor of end) {
        const from = start.get(actor.id);
        actor.coming = Boolean(from) && Math.hypot(from.x - actor.x, from.z - actor.z) > 2.5;
      }
      settled.set(index, end);
    }
    const { on, to, with: group } = beat.camera;
    const everybody = settled.get(index).filter(({ id }) => !group || group.includes(id)).sort((a, b) => a.x - b.x);
    const live = (actor) => {
      const now = actors.find(({ id }) => id === actor.id);
      return now && (now.ride || now.z > BACK_WALL) ? { ...actor, x: now.x, y: now.y, z: now.z } : actor;
    };
    let focus;
    if (on === 'vehicle' && state.vehicles.length) {
      const car = state.vehicles.find(({ id }) => id === to) ?? state.vehicles.at(-1);
      const vehicle = vehicleFor(car);
      const size = vehicle.box.getSize(new THREE.Vector3()).multiplyScalar(VEHICLE_SCALE);
      const hero = vehicle.rider && cast[car.driver]?.hero;
      // On two wheels the rider towers above the vehicle, and the picture has to hold him too.
      if (hero) {
        size.multiplyScalar(hero.height);
        size.y = Math.max(size.y, (VEHICLE_SCALE * vehicle.rider.hips[0] + RIG.scale * hero.headTop) * hero.height);
      }
      focus = { id: car.id, x: car.x, y: 0, z: car.z, turn: car.turn, height: 1, vehicle: { length: size.z, height: size.y } };
      return { subjects: [focus], focus, partner: null };
    }
    const chosen = everybody.find(({ id }) => id === (on ?? beat.speaker)) ?? everybody[0] ?? NOBODY;
    focus = live(chosen);
    // Whoever comes from far away has the picture to himself.
    const alone = chosen.coming && !chosen.ride && ['medium', 'low_angle'].includes(beat.camera.shot);
    const others = everybody.filter(({ id }) => id !== chosen.id);
    const near = (a, b) => Math.hypot(a.x - chosen.x, a.z - chosen.z) - Math.hypot(b.x - chosen.x, b.z - chosen.z);
    const partner = others.find(({ id }) => id === (to ?? beat.partner)) ?? others.sort(near)[0] ?? null;
    return { subjects: everybody.length ? everybody : [NOBODY], focus, partner: partner && live(partner), alone };
  }

  /** A point of the picture, in pixels from the top left, and how large a unit is there. */
  function project([x, y, z], view) {
    const point = new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse);
    const depth = -point.z;
    if (depth < 0.2) return null;
    point.applyMatrix4(camera.projectionMatrix);
    return {
      x: view.x + (point.x * 0.5 + 0.5) * view.width, y: view.y + (0.5 - point.y * 0.5) * view.height,
      unit: view.height / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / depth,
    };
  }

  let size = { width: 1, height: 1 };
  let state = null;
  let marks = []; // Where overlays go, worked out while each picture's camera is set.

  const lens = createDepthOfField();

  function film(renderer, view, set, framing, focusX = 0, room = null) {
    for (const other of sets) if (other) other.env.object.visible = other === set && set.env.active;
    light(set.env, focusX);
    // The haze begins behind the people, however far away the camera is.
    const further = Math.max(0, framing.position.distanceTo(framing.target) - 11);
    scene.fog.near += further;
    scene.fog.far += further;
    camera.aspect = view.width / view.height;
    applyCamera(camera, framing);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // It only takes what the people leave free, and nothing when that is little.
    const side = room && room.left > room.right ? -1 : 1;
    const free = room ? Math.min(0.17, Math.max(room.left, room.right)) : 0;
    set.env.frameForeground(camera, free > 0.07 ? side : 0, free);
    // WebGL counts from the bottom.
    const bottom = size.height - view.y - view.height;
    renderer.setViewport(view.x, bottom, view.width, view.height);
    renderer.setScissor(view.x, bottom, view.width, view.height);
    if (framing.lens && view.width === size.width && view.height === size.height) lens.render(renderer, scene, camera, framing.lens);
    else renderer.render(scene, camera);
  }

  /** Dives into an eye at the end of a shot, or comes out of one at the start of the next. */
  function dive(framing, focus) {
    const { type, amount } = transitionAt(state);
    if (type !== 'eye_dive' || amount <= 0 || focus.vehicle) return;
    const deep = amount ** 2;
    const eye = new THREE.Vector3(focus.x, focus.y + EYE_LEVEL * focus.height, focus.z);
    // His own left eye, on the front of his head.
    const turn = (focus.turn ?? 0) + (focus.headYaw ?? 0);
    eye.x += (Math.sin(turn) * 0.5 + Math.cos(turn) * 0.2) * focus.height;
    eye.z += (Math.cos(turn) * 0.5 - Math.sin(turn) * 0.2) * focus.height;
    framing.target.lerp(eye, Math.min(1, amount * 1.6));
    framing.fov = lerp(framing.fov, 1.5, deep);
    framing.roll *= 1 - deep;
  }

  /** The number above somebody's head, with how far away he is: closer ones cover others. */
  function markCountdown(actor, view) {
    if (!actor.countdown) return;
    const head = [actor.x, actor.y + (EYE_LEVEL + 0.72) * actor.height, actor.z];
    const at = project(head, view);
    if (at && at.x > view.x && at.x < view.x + view.width) marks.push({ kind: 'countdown', countdown: actor.countdown, at, top: view.y });
  }

  const markHead = (actor, view) => project([actor.x, actor.y + (EYE_LEVEL + 0.1) * actor.height, actor.z], view);

  function filmSplit(renderer) {
    const { beat, time, clock } = state;
    const upright = size.height > size.width;
    beat.split.forEach((half, i) => {
      const view = upright
        ? { x: 0, y: Math.round((i * size.height) / 2), width: size.width, height: Math.round(size.height / 2) }
        : { x: Math.round((i * size.width) / 2), y: 0, width: Math.round(size.width / 2), height: size.height };
      const set = setFor(i + 1);
      set.build(half, timeline.seed);
      set.env.update(time);
      hideEverybody();
      const { hero } = cast[half.who];
      const lift = set.env.characterAnchor.y;
      // They face each other across the line between the pictures.
      const turn = (i ? -1 : 1) * 0.38;
      const actor = {
        ...NOBODY, id: half.who, y: lift, height: hero.height, turn, action: half.action, actionTime: time - beat.from, before: null, mix: 1,
        countdown: countdownAt(half.countdown, time),
        gait: null, spot: null, expression: half.expression, from: half.expression, face: 1, prop: half.prop ?? null, bounce: 0,
        headYaw: 0, headPitch: 0, lookX: turn, lookY: 0, talking: beat.speaker === half.who && Boolean(beat.text),
      };
      pose(actor, { env: set.env, time, clock, beat, driven: null });
      const indoor = isIndoor(half.location);
      film(renderer, view, set, cameraAt({
        shot: 'split_screen', move: beat.camera.move, subjects: [actor], time: time - beat.from, duration: beat.to - beat.from, clock: time,
        aspect: view.width / view.height, indoor, side: i ? -1 : 1, shakes: state.shakes,
      }));
      if (actor.talking) marks.push({ kind: 'speaker', at: markHead(actor, view) });
      markCountdown(actor, view);
      for (const cue of beat.vfx) if (cue.on === half.who) markEffect(cue, actor, view);
    });
  }

  function markEffect(cue, actor, view) {
    if (state.time < cue.from || state.time >= cue.to) return;
    const side = Math.sin(actor?.turn ?? 1) < 0 ? -1 : 1;
    const [dx, dy, dz] = EFFECT_SPOTS[cue.type];
    const at = cue.place ?? [actor.x + side * dx * actor.height, actor.y + dy * actor.height, actor.z + dz];
    const spot = project(at, view);
    // Whole even above a head at the top of a close shot.
    if (spot && !cue.place) spot.y = Math.max(spot.y, view.y + Math.min(spot.unit * 0.8, view.height * 0.2));
    marks.push({ kind: 'effect', type: cue.type, side, p: (state.time - cue.from) / (cue.to - cue.from), at: spot });
  }

  function filmScene(renderer) {
    const { beat, time, clock, scene: stage } = state;
    const set = setFor(0);
    const { env } = set;
    const view = { x: 0, y: 0, ...size };
    env.update(time);
    env.swingDoor(state.door);
    hideEverybody();

    const driving = new Map();
    for (const car of state.vehicles) {
      const vehicle = vehicleFor(car);
      const rider = vehicle.rider && car.driver && cast[car.driver] ? cast[car.driver].hero.height : 1;
      const scale = VEHICLE_SCALE * rider;
      const roll = car.roll / (vehicle.speed * scale);
      vehicle.object.visible = true;
      vehicle.object.position.set(car.x, 0, car.z);
      vehicle.object.rotation.y = car.turn;
      vehicle.object.scale.setScalar(scale);
      vehicle.update(clock, roll);
      if (car.driver) driving.set(car.driver, { vehicle, state: car, roll });
    }

    const lift = env.characterAnchor.y;
    for (const actor of state.actors) if (!actor.ride && actor.z > -2.8) actor.y += lift;
    for (const actor of state.actors) {
      const driven = driving.get(actor.id) ?? null;
      pose(actor, { env, time, clock, beat, driven });
      if (!driven) continue;
      // The camera finds a driver's eyes where his seat puts them.
      const { position, scale } = cast[actor.id].hero.object;
      Object.assign(actor, { x: position.x, y: position.y + 1.86 * scale.y - EYE_LEVEL * actor.height, z: position.z });
    }
    const { subjects, focus, partner, alone } = subjectsOf(state, set.anchors);

    const framing = cameraAt({
      ...beat.camera, subjects, focus, partner, alone, door: stage.doorway, time: time - beat.from, duration: beat.to - beat.from, clock: time,
      aspect: size.width / size.height, indoor: stage.indoor, shakes: state.shakes,
    });
    dive(framing, { ...focus, headYaw: state.actors.find(({ id }) => id === focus.id)?.headYaw });
    for (const id of [framing.hide, ...framing.aside]) if (id) cast[id].hero.object.visible = false;
    const onRoad = Boolean(focus.vehicle || focus.ride);
    env.showNearby(!onRoad);
    // Something blurred close to the camera gives wider shots depth.
    const layered = !onRoad && ['wide', 'medium'].includes(beat.camera.shot) && beat.camera.move !== 'group_reaction_pan';
    film(renderer, view, set, framing, onRoad ? focus.x : 0, layered ? framing.room : null);

    for (const actor of state.actors) {
      if (!cast[actor.id].hero.object.visible) continue;
      if (actor.talking) marks.push({ kind: 'speaker', at: markHead(actor, view) });
      markCountdown(actor, view);
      if (actor.gait === 'run') {
        const side = Math.sin(actor.turn) < 0 ? -1 : 1;
        marks.push({ kind: 'effect', type: 'running_dust', side, p: (time * 0.45) % 0.8, at: project([actor.x, actor.y + 0.1, actor.z + 0.2], view) });
      }
    }
    for (const cue of beat.vfx) {
      if (cue.type === 'lightning_flash') {
        if (time >= cue.from && time < cue.to) marks.push({ kind: 'lightning', p: (time - cue.from) / (cue.to - cue.from), side: beat.camera.side });
        continue;
      }
      const actor = state.actors.find(({ id }) => id === cue.on);
      if (cue.place || (actor && cast[actor.id].hero.object.visible)) markEffect(cue, actor, view);
    }
  }

  return {
    scene,
    camera,
    get state() { return state; },
    get marks() { return marks; },
    setAspect() {},
    setDuration() {},
    setSize(width, height) { size = { width, height }; },

    update(time) {
      marks = [];
      const beat = stateAt(timeline, time);
      if (!beat.beat.split) {
        setFor(0).build(beat.scene, timeline.seed);
        state = stateAt(timeline, time, setFor(0).anchors);
      } else state = beat;
    },

    draw(renderer) {
      renderer.setScissorTest(true);
      if (state.beat.split) filmSplit(renderer);
      else filmScene(renderer);
    },
  };
}

/**
 * Films a timeline at `width` x `height`. `mouth` has the lips of the recording for each
 * frame of the video, { open, round }, or is null.
 */
export async function createEpisodeStage({ timeline, width, height, mouth = null }) {
  await loadFonts(timeline.beats.flatMap(({ text, title, bubble }) => [text, title?.text, title?.sub, bubble].filter((item) => typeof item === 'string')));
  let content;
  const picture = document.createElement('canvas');
  // Frames are read back after they were drawn, so the buffer has to be kept.
  const stage = new Stage(picture, () => (content = createEpisodeScene(timeline, mouth)), { preserve: true });
  content.setSize(width, height);
  stage.setOutputSize({ width, height });
  await stage.ready;

  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  // Kept out of the graphics card from the start: browsers move a canvas that is read often,
  // and filters would come out slightly different from then on.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  return {
    canvas,

    /** The 3D scene as it was last drawn, for checks. */
    get scene() { return content.scene; },

    /** Draws the finished frame at `time` seconds. */
    seek(time) {
      stage.render(time);
      const { state, marks } = content;
      const { beat } = state;
      // A line may run through several shots.
      const age = time - beat.span[0];
      const length = beat.span[1] - beat.span[0];
      const transition = transitionAt(state);
      drawPicture(ctx, picture, { filters: beat.filters, transition });
      if (beat.split) {
        ctx.fillStyle = '#FFFFFF';
        if (height > width) ctx.fillRect(0, height / 2 - height * 0.004, width, height * 0.008);
        else ctx.fillRect(width / 2 - width * 0.003, 0, width * 0.006, height);
      }
      for (const { kind, p, side } of marks) if (kind === 'lightning') drawLightning(ctx, p, side);
      for (const { kind, type, at, p, side } of marks) if (kind === 'effect' && at) drawEffect(ctx, type, at, p, side);
      for (const { countdown, at, top } of marks.filter(({ kind }) => kind === 'countdown').sort((a, b) => a.at.unit - b.at.unit)) drawCountdown(ctx, countdown, at, top, time);
      if (beat.filters.includes('letterbox_bars')) {
        const before = state.index && timeline.beats[state.index - 1].filters.includes('letterbox_bars');
        drawLetterbox(ctx, before ? 1 : age);
      }
      const bubble = beat.bubble === true ? beat.text : beat.bubble;
      const head = marks.find(({ kind }) => kind === 'speaker')?.at;
      if (bubble && head) drawBubble(ctx, bubble, head, age, length);
      if (beat.title) drawTitle(ctx, beat.title, age, length);
      if (beat.text && beat.subtitle && beat.title?.style !== 'card') drawSubtitle(ctx, beat.text, age / length);
      drawTransition(ctx, transition);
    },
  };
}
