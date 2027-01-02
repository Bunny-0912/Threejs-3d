import * as THREE from 'three';

/*
 * The camera for stories. cameraAt() is a pure function: the same shot, move and time
 * always give the same picture, whichever frame is rendered first.
 *
 * A shot says what is in the picture and a move how the camera travels while it lasts.
 * Every shot also sways a little, as if held by hand, so none is ever frozen.
 */

export const CAMERA_SHOTS = [
  'wide', 'medium', 'closeup', 'over_shoulder', 'side_angle_doorway', 'split_screen', 'low_angle', 'top_down', 'pov', 'dutch_tilt',
];
export const CAMERA_MOVES = [
  'handheld_breathe', 'slow_push_in', 'crash_zoom', 'dolly_zoom', 'pan_slide', 'group_reaction_pan', 'arc_orbit',
  'bullet_time_orbit', 'follow_track', 'drone_orbit', 'drone_flyover', 'camera_shake',
];

/** How fast everybody moves during a bullet_time_orbit. */
export const BULLET_TIME = 0.3;
/** Eye level of a character with a height of 1. */
export const EYE_LEVEL = 2.6;
/** Rooms are 15 x 13 x 8. Within these bounds the camera never touches a wall. */
export const ROOM_BOUNDS = { x: [-6.5, 6.5], y: [0.35, 7.3], z: [-5.5, 5.5] };
const OUTDOOR_BOUNDS = { x: [-60, 60], y: [0.45, 30], z: [-60, 60] };

const { clamp, lerp, degToRad } = THREE.MathUtils;
const TAU = Math.PI * 2;
const DUTCH = degToRad(15);
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const easeInOut = (t) => t * t * (3 - 2 * t);
const tanHalf = (fov) => Math.tan(degToRad(fov / 2));

/** The sway of a hand-held camera, in world units and radians. Repeats after 5 seconds. */
export function handheldBreathe(time, amount = 1) {
  const wave = (cycles, phase) => Math.sin((time / 5) * TAU * cycles + phase);
  return {
    x: amount * (0.034 * wave(1, 0) + 0.014 * wave(3, 1.3)),
    y: amount * (0.026 * wave(2, 0.7) + 0.01 * wave(3, 2.1)),
    roll: amount * 0.0035 * wave(1, 2.4),
  };
}

/** Keeps a camera position inside the room, or above the ground outdoors. Changes it. */
export function clampCamera(position, indoor) {
  const bounds = indoor ? ROOM_BOUNDS : OUTDOOR_BOUNDS;
  for (const axis of ['x', 'y', 'z']) position[axis] = clamp(position[axis], ...bounds[axis]);
  return position;
}

/** The vertical field of view that shows all `points` from `position`, in degrees. */
function fovFor(position, target, points, aspect, margin = 1.14) {
  const ahead = target.clone().sub(position).normalize();
  const right = ahead.clone().cross(vec(0, 1, 0)).normalize();
  const up = right.clone().cross(ahead);
  let tan = 0;
  for (const point of points) {
    const at = point.clone().sub(position);
    const depth = Math.max(0.3, at.dot(ahead));
    tan = Math.max(tan, Math.abs(at.dot(up)) / depth, Math.abs(at.dot(right)) / depth / aspect);
  }
  return THREE.MathUtils.radToDeg(2 * Math.atan(tan * margin));
}

const eyeOf = (subject) => vec(subject.x, subject.y + EYE_LEVEL * subject.height, subject.z);

/**
 * What a shot looks like before it moves: the `target` in the middle of the picture, how
 * much is visible there (`frame`, in world units from top to bottom), and either where the
 * camera is (`position`) or the `azimuth` and `elevation` it looks from, with its `fov`.
 */
function frameShot(shot, { subjects, focus, partner, door, aspect, side }) {
  const xs = subjects.map(({ x }) => x);
  const middle = vec(
    (Math.min(...xs) + Math.max(...xs)) / 2,
    Math.min(...subjects.map(({ y }) => y)),
    subjects.reduce((sum, { z }) => sum + z, 0) / subjects.length,
  );
  const tallest = Math.max(...subjects.map(({ height }) => height));
  const spread = Math.max(...xs) - Math.min(...xs);

  if (focus.vehicle) {
    const { length, height } = focus.vehicle;
    const across = Math.abs(Math.sin(focus.turn));
    const frame = Math.max(height * 1.55, (length * lerp(0.6, 1.12, across) + 1) / aspect);
    const low = shot === 'low_angle';
    return {
      target: vec(focus.x, focus.y + height * 0.5, focus.z),
      azimuth: 0.4 * (Math.sin(focus.turn) >= 0 ? 1 : -1) * (across > 0.5 ? 1 : 1.5),
      elevation: shot === 'top_down' ? 1.1 : low ? -0.05 : 0.14,
      frame: shot === 'wide' ? frame * 1.5 : shot === 'closeup' ? frame * 0.6 : frame,
      fov: 32,
      roll: shot === 'dutch_tilt' ? DUTCH : 0,
    };
  }

  const eye = eyeOf(focus);
  const single = (height, width, y, more) => ({
    target: vec(focus.x, focus.y + y * focus.height, focus.z),
    azimuth: clamp(focus.turn * 0.45, -0.5, 0.5),
    elevation: 0.05,
    frame: Math.max(height * focus.height, width / aspect),
    fov: 30,
    roll: 0,
    ...more,
  });

  switch (shot) {
    case 'closeup': return single(1.95, 1.6, EYE_LEVEL - 0.06, { elevation: 0.02, fov: 26 });
    case 'dutch_tilt': return single(2.7, 2.1, EYE_LEVEL - 0.35, { roll: DUTCH * side });
    case 'low_angle': return single(3.5, 2.5, 2, { elevation: -0.3, fov: 36 });
    case 'over_shoulder': {
      if (!partner) break;
      const other = eyeOf(partner);
      const away = vec(other.x - eye.x, 0, other.z - eye.z);
      if (away.lengthSq() < 0.01) break;
      away.normalize();
      // Beside the partner's head, on the camera's side of the room.
      const beside = vec(-away.z, 0, away.x);
      if (beside.z < 0 || (Math.abs(beside.z) < 0.2 && beside.x * side < 0)) beside.negate();
      const position = other.clone().addScaledVector(away, 1.5).addScaledVector(beside, 1.6).add(vec(0, 0.2, 0));
      const target = eye.clone().addScaledVector(away, 0.25).add(vec(0, -0.12, 0));
      return { target, position, frame: 2 * position.distanceTo(target) * tanHalf(38), roll: 0 };
    }
    case 'pov': {
      const seen = partner ? eyeOf(partner) : door ? vec(door.x, door.y + 2.3, -7) : vec(focus.x, eye.y, focus.z + 5);
      const position = eye.clone().lerp(seen, 0.02);
      return { target: seen, position, frame: 2 * position.distanceTo(seen) * tanHalf(50), roll: 0, hide: focus.id };
    }
    case 'side_angle_doorway': {
      if (!door) break;
      // From here the doorway shows beside the characters instead of behind them.
      const position = vec(lerp(middle.x, door.x, 0.34), middle.y + 2.9, 5.4);
      const points = [
        ...subjects.flatMap(({ x, y, z, height }) => [-0.8, 0.8].flatMap((dx) => [vec(x + dx, y + 0.5, z), vec(x + dx, y + 3.3 * height, z)])),
        ...[-1.2, 1.2].flatMap((dx) => [vec(door.x + dx, door.y, -7), vec(door.x + dx, door.y + 4.8, -7)]),
      ];
      const target = vec((middle.x * 1.4 + door.x) / 2.4, middle.y + 2, lerp(middle.z, -7, 0.4));
      const fov = clamp(fovFor(position, target, points, aspect, 1.06), 24, 74);
      return { target, position, frame: 2 * position.distanceTo(target) * tanHalf(fov), roll: 0 };
    }
    case 'top_down':
      return {
        target: middle.clone().add(vec(0, 1, 0)), azimuth: 0, elevation: 1.3,
        frame: Math.max(5.2, (spread + 3) / aspect), fov: 42, roll: 0,
      };
    case 'wide': break;
    default: return single(2.95, 2.2, EYE_LEVEL - 0.5); // medium and split_screen.
  }

  // Wide, and whatever a shot falls back to without a partner or a door.
  const frame = Math.max(4.5 * tallest, (spread + 2.8) / aspect);
  return { target: middle.clone().add(vec(0, Math.min(frame * 0.42, 2.6), 0)), azimuth: 0, elevation: 0.08, frame, fov: 32, roll: 0 };
}

/**
 * The camera `time` seconds into a shot of `duration` seconds.
 *
 * subjects  who is in the picture: [{ id, x, y, z, height, turn, vehicle }], left to right.
 *           `vehicle` is { length, height } for one
 * focus     the one the shot is about, and `partner` who he talks to
 * door      { x, y } of the location's door, if it has one
 * clock     seconds into the video, for the hand-held sway
 * side      1 or -1, mirrors orbits, slides and tilts, for variety
 * shakes    [{ age, power }], impacts that still shake the camera
 *
 * Returns { position, target, fov, roll, hide }: `hide` is the id of a character whose eyes
 * the camera looks through.
 */
export function cameraAt({
  shot = 'medium', move = 'handheld_breathe', subjects, focus = subjects[0], partner = null, door = null,
  time = 0, duration = 3, clock = time, aspect = 16 / 9, indoor = true, side = 1, shakes = [],
}) {
  if (!CAMERA_SHOTS.includes(shot)) throw new Error(`Unknown camera shot "${shot}". Use one of: ${CAMERA_SHOTS.join(', ')}.`);
  if (!CAMERA_MOVES.includes(move)) throw new Error(`Unknown camera move "${move}". Use one of: ${CAMERA_MOVES.join(', ')}.`);
  const base = frameShot(shot, { subjects, focus, partner, door, aspect, side });
  const { target } = base;
  const along = clamp(time / Math.max(duration, 0.01), 0, 1);
  const smooth = easeInOut(along);

  const offset = base.position ? base.position.clone().sub(target) : null;
  let distance = offset ? offset.length() : base.frame / 2 / tanHalf(base.fov);
  let azimuth = offset ? Math.atan2(offset.x, offset.z) : base.azimuth;
  let elevation = offset ? Math.asin(clamp(offset.y / distance, -1, 1)) : base.elevation;
  let { frame, roll } = base;
  let slide = 0;
  const impacts = [...shakes];

  // Moving closer changes the distance, zooming the frame. A push does both.
  switch (move) {
    case 'slow_push_in': {
      const closer = lerp(1, 0.8, smooth);
      distance *= closer;
      frame *= closer;
      break;
    }
    case 'crash_zoom': {
      const snap = clamp((time - 0.18) / 0.26, 0, 1);
      frame *= lerp(1.25, 0.72, 1 - (1 - snap) ** 3);
      break;
    }
    case 'dolly_zoom': {
      // The subject keeps its size while the room behind it stretches.
      const shock = easeInOut(clamp(time / Math.min(duration, 1.8), 0, 1));
      distance *= lerp(1.15, 0.52, shock);
      break;
    }
    case 'pan_slide':
      slide = side * lerp(-0.16, 0.16, smooth) * frame * Math.min(aspect, 1.4);
      break;
    case 'group_reaction_pan': {
      const first = subjects[0];
      const last = subjects.at(-1);
      const at = easeInOut(clamp((along - 0.1) / 0.8, 0, 1));
      const from = side > 0 ? first : last;
      const to = side > 0 ? last : first;
      target.set(lerp(from.x, to.x, at), lerp(from.y + 2.35 * from.height, to.y + 2.35 * to.height, at), lerp(from.z, to.z, at));
      frame = Math.max(2.5, 1.9 / aspect);
      [azimuth, elevation, distance] = [0, 0.03, frame / 2 / tanHalf(28)];
      break;
    }
    case 'arc_orbit':
      azimuth += side * lerp(-0.42, 0.42, smooth);
      break;
    case 'bullet_time_orbit':
      azimuth += side * lerp(-1.15, 1.15, smooth);
      elevation = Math.max(elevation, 0.1);
      frame *= 1.08;
      break;
    case 'follow_track':
      azimuth += side * 0.16 * Math.sin((clock / 5) * TAU);
      frame *= 1.1;
      break;
    case 'drone_orbit':
      azimuth += side * lerp(-0.7, 0.7, along);
      elevation = 0.5;
      frame = Math.max(frame * 1.25, 6.4);
      distance = Math.max(distance, 10);
      break;
    case 'drone_flyover': {
      const near = lerp(2.3, 1.05, smooth);
      elevation = lerp(0.85, 0.22, smooth);
      azimuth += side * lerp(0.35, 0, smooth);
      frame = Math.max(frame, 5) * near;
      distance = Math.max(distance, 8) * near;
      break;
    }
    case 'camera_shake':
      impacts.push({ age: time, power: 1 });
      break;
    default:
  }

  const level = Math.cos(elevation) * distance;
  const position = vec(Math.sin(azimuth) * level, Math.sin(elevation) * distance, Math.cos(azimuth) * level).add(target);
  if (slide) {
    const sideways = vec(Math.cos(azimuth), 0, -Math.sin(azimuth)).multiplyScalar(slide);
    position.add(sideways);
    target.addScaledVector(sideways, 0.45);
  }

  // Everything that sways stays inside the room too, so this comes before the clamp.
  const sway = handheldBreathe(clock, clamp(frame / 4, 0.35, 1.6));
  const right = vec(Math.cos(azimuth), 0, -Math.sin(azimuth));
  position.addScaledVector(right, sway.x).add(vec(0, sway.y, 0));
  target.addScaledVector(right, sway.x * 0.25);
  roll += sway.roll;
  for (const { age, power } of impacts) {
    if (age < 0 || age > 0.9) continue;
    const strength = power * 0.05 * Math.min(frame, 6) * Math.exp(-age * 5.5);
    const shiver = vec(Math.sin(age * 71), Math.sin(age * 89 + 1), 0).multiplyScalar(strength);
    position.addScaledVector(right, shiver.x).add(vec(0, shiver.y, 0));
    target.addScaledVector(right, shiver.x * 0.5).add(vec(0, shiver.y * 0.6, 0));
    roll += Math.sin(age * 63) * strength * 0.06;
  }

  clampCamera(position, indoor);
  // A camera stopped by a wall looks wider instead, and still shows all of the shot.
  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(frame / 2 / Math.max(0.4, position.distanceTo(target))));
  return { position, target, fov: clamp(fov, 10, 78), roll, hide: base.hide ?? null };
}

/** Points a PerspectiveCamera the way cameraAt() says. */
export function applyCamera(camera, { position, target, fov, roll }) {
  camera.position.copy(position);
  camera.lookAt(target);
  camera.rotateZ(roll);
  if (Math.abs(camera.fov - fov) > 1e-4) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

