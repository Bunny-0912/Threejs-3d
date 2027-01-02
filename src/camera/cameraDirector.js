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
  'bullet_time_orbit', 'follow_track', 'drone_orbit', 'drone_flyover', 'camera_shake', 'floor_rise', 'focus_pull',
];

/** How fast everybody moves during a bullet_time_orbit. */
export const BULLET_TIME = 0.3;
/** Eye level of a character with a height of 1. */
export const EYE_LEVEL = 2.48;
/** People stand between these, and no closer together: so none is cut off and no heads touch. */
export const SAFE_X = [-2.6, 2.6];
export const MIN_DISTANCE = 1.65;
/** Rooms are 15 x 13 x 8. Within these bounds the camera never touches a wall. */
export const ROOM_BOUNDS = { x: [-6.5, 6.5], y: [0.35, 7.3], z: [-5.5, 5.5] };
const OUTDOOR_BOUNDS = { x: [-60, 60], y: [0.45, 30], z: [-60, 60] };

const { clamp, lerp, degToRad } = THREE.MathUtils;
const TAU = Math.PI * 2;
const SHAKE = 0.4; // Seconds until an impact no longer shakes the picture.
const DUTCH = degToRad(15);
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const easeInOut = (t) => t * t * (3 - 2 * t);
/** Sets off gently and is still travelling at the cut, so no shot ever comes to a stop. */
const underway = (t) => 0.55 * t + 0.45 * t * t;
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
  // A number above the head needs room too.
  const above = focus.countdown ? 1 : 0;
  const single = (height, width, y, more) => ({
    target: vec(focus.x, focus.y + y * focus.height + 0.47 * above, focus.z),
    // Two who fight stand side-on, and are seen from straight ahead.
    azimuth: Math.abs(focus.turn) > 1 ? 0 : clamp(focus.turn * 0.45, -0.5, 0.5),
    elevation: 0.05,
    frame: Math.max(height * focus.height + 0.75 * above, width / aspect),
    fov: 30,
    roll: 0,
    ...more,
  });

  // Close shots come around to where he looks, so that both eyes show.
  const face = { azimuth: clamp((focus.turn + (focus.headYaw ?? 0)) * 0.62, -0.9, 0.9) };
  switch (shot) {
    case 'closeup': return single(1.8, 1.6, EYE_LEVEL - 0.06, { elevation: 0.02, fov: 26, ...face });
    case 'dutch_tilt': return single(2.5, 2.1, EYE_LEVEL - 0.35, { roll: DUTCH * side, ...face });
    case 'low_angle': return single(3.5, 2.5, 2, { elevation: -0.3, fov: 36 });
    case 'over_shoulder': {
      if (!partner) break;
      const other = eyeOf(partner);
      const away = vec(other.x - eye.x, 0, other.z - eye.z);
      if (away.lengthSq() < 0.01) break;
      away.normalize();
      const beside = vec(-away.z, 0, away.x);
      if (beside.z < 0 || (Math.abs(beside.z) < 0.2 && beside.x * side < 0)) beside.negate();
      // Behind the partner and well to the side, so that his head is whole and hides nobody.
      const position = other.clone().addScaledVector(away, 2.1).addScaledVector(beside, 3.1).add(vec(0, 0.15, 0));
      const target = eye.clone().lerp(other, 0.45).add(vec(0, -0.3 + 0.4 * above, 0));
      return { target, position, frame: 2 * position.distanceTo(target) * tanHalf(30), roll: 0 };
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
  const crowned = subjects.some(({ countdown }) => countdown) ? 1 : 0;
  const frame = Math.max(4.5 * tallest + 0.7 * crowned, (spread + 2.8) / aspect);
  return { target: middle.clone().add(vec(0, Math.min(frame * 0.42, 2.6) + 0.15 * crowned, 0)), azimuth: 0, elevation: 0.08, frame, fov: 32, roll: 0 };
}

/* ---------------------------- Nobody is cut off --------------------------- */

const HEAD = 0.56; // Half a head's width, hair included.
const BODY = 0.82; // Half a body's width, arms included.
/** Shots of one person, which those who stand next to him may join. */
const SHARED = ['medium', 'low_angle'];
/** Shots and moves that pass by people on purpose. */
const PASSING = ['group_reaction_pan', 'bullet_time_orbit'];

/** Points around the head, and around the shoulders and the shoes too. */
function outlineOf({ x, y, z, height }, { body = true, feet = false } = {}) {
  const eye = y + EYE_LEVEL * height;
  return [
    ...[-HEAD, HEAD].flatMap((dx) => [vec(x + dx * height, eye, z), vec(x, eye + dx * height * 1.15, z)]),
    ...(body ? [-BODY, BODY].map((dx) => vec(x + dx * height, eye - 1.1 * height, z)) : []),
    ...(feet ? [vec(x, y - 0.12, z + 0.3)] : []),
  ];
}

/** Who a shot is about, and its `target` and `frame` once all of them fit. */
function castOf(shot, base, { subjects, focus, partner, aspect, alone }) {
  const still = subjects.find(({ id }) => id === focus.id) ?? focus;
  if (shot === 'wide' || shot === 'top_down' || shot === 'side_angle_doorway') return { group: subjects, base };
  if (shot === 'over_shoulder') return { group: [focus, partner].filter(Boolean), base };
  if (shot === 'pov') return { group: [partner].filter(Boolean), base };
  if (alone || !SHARED.includes(shot)) return { group: [focus], base };
  const group = [still];
  const reach = (people) => Math.max(...people.map(({ x }) => x)) - Math.min(...people.map(({ x }) => x)) + 2 * BODY + 0.3;
  // Somebody far behind or in front would be tiny or in the way.
  const others = subjects.filter(({ id, z }) => id !== still.id && Math.abs(z - still.z) < 2.6).sort((a, b) => Math.abs(a.x - still.x) - Math.abs(b.x - still.x));
  for (const other of others) {
    if (reach([...group, other]) > base.frame * aspect * 1.15) break;
    group.push(other);
  }
  if (group.length === 1) return { group: [focus], base };
  const xs = group.map(({ x }) => x);
  const target = base.target.clone();
  target.x += (Math.min(...xs) + Math.max(...xs)) / 2 - still.x;
  return {
    group: group.map((one) => (one === still ? focus : one)),
    base: { ...base, target, frame: Math.max(base.frame, reach(group) / aspect) },
  };
}

/** Where somebody is from side to side of a picture, whose edges are at -1 and 1. */
function across({ position, target, fov }, aspect) {
  const ahead = target.clone().sub(position).normalize();
  const right = ahead.clone().cross(vec(0, 1, 0)).normalize();
  const edge = tanHalf(fov) * aspect;
  return ({ x, y, z, height }, half) => {
    const at = vec(x, y + EYE_LEVEL * height, z).sub(position);
    const depth = at.dot(ahead);
    return { depth, x: at.dot(right) / depth / edge, half: (half * height) / depth / edge };
  };
}

/** Whether the edge of the picture cuts somebody, or his head is behind another's in `group`. */
function spoils(one, group, view, aspect) {
  const place = across(view, aspect);
  const body = place(one, BODY);
  if (body.depth < 0.4) return true;
  if (Math.abs(body.x) - body.half > 1) return false;
  if (Math.abs(body.x) + body.half > 1) return true;
  const head = place(one, HEAD);
  return group.some((other) => {
    const hers = place(other, HEAD);
    return hers.depth > 0.4 && Math.abs(head.x - hers.x) < head.half + hers.half;
  });
}

/**
 * The camera `time` seconds into a shot of `duration` seconds.
 *
 * subjects  who is in the picture: [{ id, x, y, z, height, turn, vehicle }], left to right.
 *           `vehicle` is { length, height } for one
 * focus     the one the shot is about, and `partner` who he talks to
 * door      { x, y } of the location's door, if it has one
 * alone     leaves those next to the focus out of a medium or low shot
 * clock     seconds into the video, for the hand-held sway
 * side      1 or -1, mirrors orbits, slides and tilts, for variety
 * shakes    [{ age, power }], impacts that still shake the camera
 *
 * Returns { position, target, fov, roll, hide, aside }: `hide` is the id of a character whose
 * eyes the camera looks through. `room`, { left, right }, is the share of the picture's width
 * that stays free beside everybody. `aside` has the ids of those who would be cut in half by the
 * `lens`, { near, far, blur }, says between which distances the picture is sharp, and how
 * strongly the rest is blurred, or is null if all of it is sharp. `aside` has the ids of those who would be cut in half by the
 * edge of this shot, or stand right behind its people: leave them out of the picture.
 */
export function cameraAt({
  shot = 'medium', move = 'handheld_breathe', subjects, focus = subjects[0], partner = null, door = null,
  alone = false, time = 0, duration = 3, clock = time, aspect = 16 / 9, indoor = true, side = 1, shakes = [],
}) {
  if (!CAMERA_SHOTS.includes(shot)) throw new Error(`Unknown camera shot "${shot}". Use one of: ${CAMERA_SHOTS.join(', ')}.`);
  if (!CAMERA_MOVES.includes(move)) throw new Error(`Unknown camera move "${move}". Use one of: ${CAMERA_MOVES.join(', ')}.`);
  const first = frameShot(shot, { subjects, focus, partner, door, aspect, side });
  // What a shot falls back to without a partner or a door is a wide one.
  const fallback = (shot === 'over_shoulder' && !first.position) || (shot === 'side_angle_doorway' && !door);
  const { group, base } = focus.vehicle
    ? { group: [], base: first } : castOf(fallback ? 'wide' : shot, first, { subjects, focus, partner, aspect, alone });
  const filmed = { shot, move, base, group, subjects, duration, aspect, indoor, side };
  const view = travel({ ...filmed, time, clock, shakes });
  let aside = [];
  let room = null;
  if (!focus.vehicle && !PASSING.includes(move)) {
    // Decided once for the whole shot, so that nobody comes and goes while it lasts.
    const views = [0, 0.25, 0.5, 0.75, 1].map((share) => travel({ ...filmed, time: share * duration, clock: 0, shakes: [] }));
    const standing = group.map((one) => subjects.find(({ id }) => id === one.id) ?? one);
    const sides = views.flatMap((seen) => standing.map((one) => across(seen, aspect)(one, BODY)));
    room = {
      left: (1 + Math.min(...sides.map(({ x, half }) => x - half))) / 2,
      right: (1 - Math.max(...sides.map(({ x, half }) => x + half))) / 2,
    };
    const member = (one) => group.some(({ id }) => id === one.id);
    aside = subjects.filter((one) => one.id !== focus.id && one.id !== partner?.id)
      .concat(partner && !member(partner) ? subjects.filter(({ id }) => id === partner.id) : [])
      .filter((one) => views.some((seen) => spoils(one, member(one) ? [] : group, seen, aspect))).map(({ id }) => id);
  }
  return { ...view, hide: base.hide ?? null, aside, room, lens: focus.vehicle ? null : lensOf({ shot, move, group, focus, partner, view, time, duration }) };
}

/** How much each shot blurs what is out of focus. All others are sharp throughout. */
const BLUR = { closeup: 1, over_shoulder: 0.9, medium: 0.45, low_angle: 0.45, dutch_tilt: 0.6 };

/** What a shot is focused on. */
function lensOf({ shot, move, group, focus, partner, view, time, duration }) {
  const blur = move === 'focus_pull' ? Math.max(0.9, BLUR[shot] ?? 0) : BLUR[shot];
  if (!blur || PASSING.includes(move)) return null;
  const ahead = view.target.clone().sub(view.position).normalize();
  const depthOf = ({ x, y, z, height }) => Math.max(0.5, vec(x, y + EYE_LEVEL * height, z).sub(view.position).dot(ahead));
  const sharp = (people) => {
    const depths = people.map(depthOf);
    return { near: Math.max(0.3, Math.min(...depths) - 1), far: Math.max(...depths) + 1 };
  };
  // Over a shoulder, only the face beyond it is sharp.
  const end = sharp(shot === 'over_shoulder' || !group.length ? [focus] : group);
  if (move !== 'focus_pull') return { ...end, blur };
  // From whoever is closer, or from nothing at all, to the one who counts.
  const start = partner && Math.abs(depthOf(partner) - depthOf(focus)) > 1 ? sharp([partner]) : { near: end.near * 0.25, far: end.near * 0.4 };
  const pulled = easeInOut(clamp((time / duration - 0.2) / 0.35, 0, 1));
  return { near: lerp(start.near, end.near, pulled), far: lerp(start.far, end.far, pulled), blur };
}

/** Moves the camera of a shot. */
function travel({ shot, move, base, group, subjects, duration, aspect, indoor, side, time, clock, shakes }) {
  const target = base.target.clone();
  const along = clamp(time / Math.max(duration, 0.01), 0, 1);
  const smooth = underway(along);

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
      frame *= lerp(1.25, 0.72, 1 - (1 - snap) ** 3) * lerp(1, 0.94, along); // And creeps on.
      break;
    }
    case 'dolly_zoom': {
      // The subject keeps its size while the room behind it stretches.
      const shock = underway(along);
      distance *= lerp(1.15, 0.52, shock);
      break;
    }
    case 'pan_slide':
      slide = side * lerp(-0.16, 0.16, smooth) * frame * Math.min(aspect, 1.4);
      break;
    case 'group_reaction_pan': {
      const first = subjects[0];
      const last = subjects.at(-1);
      const at = underway(along);
      const from = side > 0 ? first : last;
      const to = side > 0 ? last : first;
      target.set(lerp(from.x, to.x, at), lerp(from.y + 2.35 * from.height, to.y + 2.35 * to.height, at), lerp(from.z, to.z, at));
      const crowned = subjects.some(({ countdown }) => countdown) ? 1 : 0;
      target.y += 0.42 * crowned;
      frame = Math.max(2.5 + 0.75 * crowned, 1.9 / aspect);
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
    case 'focus_pull':
    case 'floor_rise':
      distance *= lerp(1.08, 0.94, smooth);
      frame *= lerp(1.08, 0.94, smooth);
      break;
    default: // Calm, but never frozen.
      frame *= lerp(1, 0.96, along);
  }

  const level = Math.cos(elevation) * distance;
  const position = vec(Math.sin(azimuth) * level, Math.sin(elevation) * distance, Math.cos(azimuth) * level).add(target);
  if (slide) {
    const sideways = vec(Math.cos(azimuth), 0, -Math.sin(azimuth)).multiplyScalar(slide);
    position.add(sideways);
    target.addScaledVector(sideways, 0.45);
  }

  if (move === 'floor_rise') {
    // Starts at the shoes, looking up, and rises to the faces.
    const risen = underway(along);
    const floor = target.y - frame * 0.5;
    position.y = lerp(Math.max(0.45, floor + 0.4), position.y, risen);
    target.y = lerp(target.y - frame * 0.12, target.y, risen);
  }

  // Everything that sways stays inside the room too, so this comes before the clamp.
  const sway = handheldBreathe(clock, clamp(frame / 4, 0.35, 1.6));
  const right = vec(Math.cos(azimuth), 0, -Math.sin(azimuth));
  position.addScaledVector(right, sway.x).add(vec(0, sway.y, 0));
  target.addScaledVector(right, sway.x * 0.25);
  roll += sway.roll;
  for (const { age, power } of impacts) {
    if (age < 0 || age > SHAKE) continue;
    const strength = power * 0.05 * Math.min(frame, 6) * Math.exp(-age * 5) * (1 - age / SHAKE);
    const shiver = vec(Math.sin(age * 71), Math.sin(age * 89 + 1), 0).multiplyScalar(strength);
    position.addScaledVector(right, shiver.x).add(vec(0, shiver.y, 0));
    target.addScaledVector(right, shiver.x * 0.5).add(vec(0, shiver.y * 0.6, 0));
    roll += Math.sin(age * 63) * strength * 0.06;
  }

  clampCamera(position, indoor);
  // A camera stopped by a wall looks wider instead, and still shows all of the shot.
  let fov = THREE.MathUtils.radToDeg(2 * Math.atan(frame / 2 / Math.max(0.4, position.distanceTo(target))));
  // Whoever the shot is about stays whole, however the camera moves.
  if (group.length && !PASSING.includes(move)) {
    const points = group.flatMap((one) => outlineOf(one, { body: group.length > 1, feet: shot === 'wide' }));
    fov = Math.max(fov, fovFor(position, target, points, aspect, roll > 0.1 || roll < -0.1 ? 1.25 : 1.05));
  }
  return { position, target, fov: clamp(fov, 10, 78), roll };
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

