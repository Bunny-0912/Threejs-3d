import { createRandom, DEFAULT_MOOD } from '../audio/soundEngine.js';
import { BULLET_TIME, EYE_LEVEL, MIN_DISTANCE, SAFE_X } from '../camera/cameraDirector.js';
import { characterPreset } from '../engine/characterSystem/characterPresets.js';
import { HERO_ACTIONS } from '../engine/characterSystem/heroCharacter.js';
import { BACK_WALL, doorOf, GROUPS, isIndoor, ROADS, SPOTS } from './catalog.js';

/*
 * Directs an episode. directEpisode() turns the timed storyboard into cues: who walks where,
 * looks at what and says something when, what the door does, and every sound. stateAt() then
 * tells what a moment of the video looks like.
 *
 * Both are pure calculations, so Node can mix the sound from the same cues the page draws.
 */

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const lerp = (from, to, t) => from + (to - from) * t;
const easeInOut = (t) => t * t * (3 - 2 * t);
const progress = (time, from, to) => easeInOut(clamp((time - from) / (to - from), 0, 1));

const WALK_SPEED = 2.3;
const RUN_SPEED = 4.6;
/** How far two steps take a character with a height of 1. */
const WALK_CYCLE = 1.24;
const RUN_CYCLE = HERO_ACTIONS.run.speed / 1.6;
const BEHIND_DOOR = BACK_WALL - 3;
const BEFORE_DOOR = BACK_WALL + 1.9;
const VEHICLE_SPEED = 7;
const TURN_LIMIT = 0.85; // Bodies stay turned to the camera, heads go further.
const BLEND = 0.28; // Seconds from one pose to the next.
const DOOR_TIME = { open: 0.75, close: 0.4 };

/** Actions that are over with their beat. Everything else goes on until it is changed. */
const ONE_SHOTS = new Set([
  'punch', 'kick', 'block', 'dodge', 'hit_react', 'jump', 'point', 'wave', 'clap', 'thumbs_up', 'stretch', 'superman_fly',
  'aerial_clash', 'open_door', 'head_turn', 'pop_bounce',
]);

/** The sounds actions make by themselves, [effect, seconds], in beats without `sfx`. */
const ACTION_SOUNDS = {
  punch: [['whoosh_fast', 0.05], ['punch_light', 0.2], ['punch_heavy', 0.59]],
  kick: [['whoosh_fast', 0.2], ['kick', 0.3]],
  block: [['block_parry', 0.5], ['block_parry', 1]],
  dodge: [['whoosh_fast', 0.2]],
  hit_react: [['punch_heavy', 0.16]],
  jump: [['boing_jump', 0.38]],
  fall: [['banana_slip', 0.26]],
  slam_fall: [['whoosh_fast', 0.6], ['slam_thud', 1.12]],
  superman_fly: [['super_sonic', 0]],
  aerial_clash: [['whoosh_fast', 0], ['punch_light', 0.14], ['punch_heavy', 0.34], ['punch_light', 0.52], ['kick', 0.74]],
  clap: [['applause', 0]],
  open_door: [['lock_click', 1.1], ['door_creak', 1.6]],
};
/** How often looping actions repeat, and their sounds with them. */
const PERIODS = { punch: 1.25, kick: 1.25, jump: 1.25, block: 2.5, dodge: 2.5, hit_react: 2.5, aerial_clash: 2.5 };
/** Sounds that shake the camera, and how hard. */
const IMPACTS = { punch_heavy: 0.55, kick: 0.5, slam_thud: 1, explosion: 1.3, car_crash: 1.3, super_sonic: 0.8, door_slam: 0.5, train_pass: 0.3 };

/* --------------------------------- Directing ------------------------------ */

/** The last of `cues`, sorted by `t`, that has started, and the one before. */
function cueAt(cues, time) {
  let index = -1;
  while (index + 1 < cues.length && cues[index + 1].t <= time) index += 1;
  return [cues[Math.max(index, 0)] ?? null, cues[index - 1] ?? null];
}

const pathLength = (path) => path.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - path[i][0], z - path[i][1]), 0);

/** A point `distance` along a path, and the direction walked there. */
function along(path, distance) {
  let left = distance;
  for (let i = 1; i < path.length; i += 1) {
    const [[x0, z0], [x1, z1]] = [path[i - 1], path[i]];
    const length = Math.hypot(x1 - x0, z1 - z0);
    if (left <= length || i === path.length - 1) {
      const t = length ? clamp(left / length, 0, 1) : 1;
      return { x: lerp(x0, x1, t), z: lerp(z0, z1, t), turn: Math.atan2(x1 - x0, z1 - z0) };
    }
    left -= length;
  }
  return { x: path[0][0], z: path[0][1], turn: 0 };
}

/** Where a character is at a time of the clock: a walk starts and stops gently. */
function placeAt(actor, time) {
  const [move] = cueAt(actor.moves, time);
  const t = clamp((time - move.t) / Math.max(move.duration, 0.001), 0, 1);
  const total = pathLength(move.path);
  const ramp = Math.min(0.25, 0.25 / Math.max(move.duration, 0.25));
  // Constant speed between two short ramps.
  const covered = t < ramp ? t ** 2 / (2 * ramp) : t > 1 - ramp ? 1 - ramp - (1 - t) ** 2 / (2 * ramp) : t - ramp / 2;
  const distance = total * (covered / (1 - ramp));
  const spot = along(move.path, distance);
  const moving = total > 0.01 && t < 1;
  return {
    ...spot, distance, moving, run: move.run, spot: move.spot,
    walk: moving ? Math.min(progress(time, move.t, move.t + 0.18), 1 - progress(time, move.t + move.duration - 0.2, move.t + move.duration)) : 0,
  };
}

/**
 * Places people, [{ id, x, z }], so that all of them show: inside SAFE_X, and at least
 * MIN_DISTANCE apart from side to side, so that no head covers another. Everybody keeps his
 * place in the order and moves as little as possible. More than fit side by side stand in
 * rows, each in the gaps of the one in front. Returns { id: [x, z] }.
 */
export function spreadOut(people) {
  const [left, right] = SAFE_X;
  const row = Math.floor((right - left) / MIN_DISTANCE) + 1;
  const inOrder = (list) => [...list].sort((a, b) => a.x - b.x || b.z - a.z);
  if (people.length > row) {
    const front = people.length === row + 1 ? row - 1 : row;
    const gap = (right - left) / (front - 1);
    const queue = [...people].sort((a, b) => b.z - a.z);
    const places = {};
    for (let depth = 0; queue.length; depth += 1) {
      const gaps = depth % 2;
      const line = inOrder(queue.splice(0, front - gaps));
      const start = -((line.length - 1) / 2) * gap + ((front - gaps - line.length) % 2 ? gap / 2 : 0);
      line.forEach(({ id }, i) => { places[id] = [start + i * gap, 0.1 - depth * 1.5]; });
    }
    return places;
  }
  // How far each has to be from the first. Those further back look closer to their neighbors,
  // so they get more room, as far as there is any.
  const line = inOrder(people);
  const extra = line.map(({ z }, i) => (i ? 0.25 * Math.abs(z - line[i - 1].z) : 0));
  const spare = right - left - (line.length - 1) * MIN_DISTANCE;
  const share = Math.min(1, spare / Math.max(0.001, extra.reduce((sum, more) => sum + more, 0)));
  let reach = 0;
  const offsets = line.map((one, i) => (reach += i ? MIN_DISTANCE + extra[i] * share : 0));
  // Without these distances, they only have to be in order.
  const blocks = [];
  line.forEach((one, i) => {
    blocks.push({ sum: one.x - offsets[i], members: [one] });
    const mean = ({ sum, members }) => sum / members.length;
    while (blocks.length > 1 && mean(blocks.at(-2)) > mean(blocks.at(-1))) {
      const { sum, members } = blocks.pop();
      blocks.at(-1).sum += sum;
      blocks.at(-1).members.push(...members);
    }
  });
  const last = right - reach;
  const order = blocks.flatMap(({ sum, members }) => members.map((one) => [one, clamp(sum / members.length, left, last)]));
  return Object.fromEntries(order.map(([{ id, z }, x], i) => [id, [x + offsets[i], z]]));
}

/**
 * Turns the result of timeEpisode() into a timeline for stateAt() and the sound mix:
 * { fps, duration, frames, parts, scenes, beats, sounds, moods... }.
 */
export function directEpisode(timed) {
  const { episode, parts, frames, duration } = timed;
  const scenes = [];
  const beats = [];
  const sounds = [];
  const moods = [];
  const windows = []; // Of bullet time.

  for (const part of episode.parts) for (const scene of part.scenes) for (const beat of scene.beats) {
    if (beat.camera?.move === 'bullet_time_orbit') windows.push([beat.start, beat.end]);
  }
  const clock = (time) => time - windows.reduce((sum, [from, to]) => sum + clamp(time - from, 0, to - from) * (1 - BULLET_TIME), 0);

  const heights = Object.fromEntries(Object.entries(episode.cast).map(([id, { character }]) => [id, characterPreset(character).height]));
  let shotCount = 0;

  episode.parts.forEach((part) => part.scenes.forEach((scene) => {
    const door = doorOf(scene.location);
    const indoor = isIndoor(scene.location);
    const from = scene.beats[0].start;
    const end = scene.beats.at(-1).end;
    const stage = {
      part: part.part, from, to: end, indoor, doorway: door,
      location: scene.location, timeOfDay: scene.timeOfDay, wallColor: scene.wallColor, props: scene.props,
      actors: {}, vehicles: {}, door: [{ t: -1, open: 0 }],
    };
    scenes.push(stage);
    const sceneIndex = scenes.length - 1;
    const sound = (t, name, more = {}) => sounds.push({ t, name, ...more });
    const swing = (t, open, { creak = true, slam = false } = {}) => {
      const last = stage.door.at(-1);
      if (last.open === open) return;
      stage.door.push({ t: Math.max(t, last.t + 0.01), open, slam });
      if (!door) return;
      if (open && creak) sound(t, 'door_creak');
      if (!open) sound(t + (slam ? 0.14 : DOOR_TIME.close - 0.05), slam ? 'door_slam' : 'lock_click');
    };

    /** A spot's place on the floor. */
    const spotOf = (at, actor) => {
      if (Array.isArray(at)) return at;
      if (at === 'door') return door ? [door.x + 0.5, BEFORE_DOOR] : SPOTS.back_left;
      // The location itself seats him. This is only for cameras and looks.
      if (at === 'seat' || at === 'bed') return [1, -4.6];
      return SPOTS[at] ?? actor?.spot ?? SPOTS.center;
    };

    /** Brings a character into the scene, standing at a spot. */
    const appear = (id, settings, t, at) => {
      const spot = spotOf(at);
      const actor = {
        id, height: heights[id], from: t, to: 1e9,
        moves: [{ t: -1, duration: 0, path: [spot], spot: typeof at === 'string' ? at : null }],
        actions: [{ t: clock(t), name: 'idle' }], faces: [{ t: -1, expression: 'happy' }], looks: [{ t: -1, at: 'camera' }],
        props: [{ t: -1, prop: null }], turns: [{ t: -1, turn: null }], pops: [], rides: [], spot, place: at,
      };
      stage.actors[id] = actor;
      return actor;
    };

    const go = (actor, t, to, { run = false, speed, through = [], spot = null } = {}) => {
      const here = placeAt(actor, clock(t)); // Possibly still on his way.
      const path = [[here.x, here.z], ...through, to];
      const pace = speed ?? (run ? RUN_SPEED : WALK_SPEED * Math.max(0.8, actor.height));
      const time = pathLength(path) / pace;
      actor.moves.push({ t: clock(t), duration: time, path, run: run || pace > 3.6, spot });
      actor.spot = to;
      actor.place = spot;
      if (time > 0.5) sound(t + 0.1, run || pace > 3.6 ? 'footsteps_run' : 'footsteps_walk', { length: Math.round(time * 10) / 10, gain: 0.6 });
      return t + time;
    };

    const change = (cues, t, value) => cues.push({ t, ...value });

    /** Applies what a scene or beat tells a character to do, from `t` on. */
    const direct = (id, settings, beat, t, first) => {
      let { action = null, enter, exit, lookAt } = settings;
      if (action === 'walk_through_door') [enter, action] = ['door', null];
      if (action === 'leave_through_door') [exit, action] = ['door', null];
      let actor = stage.actors[id];
      const target = settings.at ?? actor?.place ?? null;

      if (enter) {
        const way = enter === 'door' && !door ? 'left' : enter;
        const destination = settings.at ?? (way === 'door' ? 'back_left' : way);
        const side = way === 'left' ? -1 : 1;
        const origin = way === 'door' ? [door.x + 0.2, BEHIND_DOOR] : indoor ? [side * 6.2, 4] : [side * 9, 0.5];
        actor = appear(id, settings, t, origin);
        const start = t + (way === 'door' ? 0.55 : 0);
        if (way === 'door') swing(t + 0.05, 1);
        const through = way === 'door' ? [[door.x + 0.15, BEFORE_DOOR]] : [];
        const arrived = go(actor, start, spotOf(destination), { run: settings.run, speed: settings.speed ?? (settings.run ? undefined : 2.9), through, spot: destination });
        if (way === 'door') {
          actor.entered = t;
          if (beat?.door !== 'open') swing(Math.min(arrived, start + 2.1), 0);
        }
      } else if (!actor) {
        actor = appear(id, settings, first ? -1 : t, target ?? 'center');
      } else if (settings.at != null) {
        const to = spotOf(settings.at);
        if (Math.hypot(to[0] - actor.spot[0], to[1] - actor.spot[1]) > 0.05) go(actor, t, to, { ...settings, spot: settings.at });
        else actor.place = settings.at;
      }

      if (['walk_toward_camera', 'walk_away', 'walk_turn_away'].includes(action)) {
        const [x] = actor.spot;
        const [near, far] = [[x, 1.9], [x, -2.9]];
        if (action === 'walk_toward_camera') go(actor, t, near, settings);
        else go(actor, t, far, { ...settings, through: action === 'walk_turn_away' ? [near, [x + 0.7, 1.5]] : [] });
        action = null;
      }
      if (action === 'head_turn' && lookAt == null) lookAt = door ? 'door' : 'camera';
      if (action === 'pop_bounce' || settings.pop) actor.pops.push(t);
      if (exit) {
        const way = exit === 'door' && !door ? 'left' : exit;
        const side = way === 'left' ? -1 : 1;
        if (way === 'door') {
          const before = [door.x + 0.15, BEFORE_DOOR];
          const reached = t + pathLength([[placeAt(actor, clock(t)).x, placeAt(actor, clock(t)).z], before]) / (settings.speed ?? (settings.run ? RUN_SPEED : WALK_SPEED * Math.max(0.8, actor.height)));
          const gone = go(actor, t, [door.x + 0.2, BEHIND_DOOR], { ...settings, through: [before] });
          swing(Math.max(t, reached - 0.5), 1);
          swing(gone - 0.35, 0, { slam: beat?.door === 'slam' });
          actor.to = gone;
        } else actor.to = go(actor, t, indoor ? [side * 6.2, 4] : [side * 9, 0.5], settings);
      }

      const standing = ['head_turn', 'pop_bounce', 'drive_forward'].includes(action) ? 'idle' : action;
      if (standing && (standing !== actor.actions.at(-1).name || ONE_SHOTS.has(standing))) {
        change(actor.actions, clock(t), { name: standing });
        const until = beat?.end ?? t + 0.01;
        if (!beat?.sfx) for (let again = t; again < until; again += PERIODS[standing] ?? Infinity) {
          for (const [name, at] of ACTION_SOUNDS[standing] ?? []) if (!beat || again + at < until) sound(again + at, name);
        }
      }
      if (settings.expression) {
        if (actor.faces.at(-1).expression !== settings.expression && !first) actor.pops.push(t);
        change(actor.faces, first ? -1 : t, { expression: settings.expression });
      }
      if (settings.prop !== undefined) change(actor.props, first ? -1 : t, { prop: settings.prop === 'none' ? null : settings.prop });
      if (settings.turn !== undefined) change(actor.turns, first ? -1 : t, { turn: settings.turn });
      if (lookAt != null) actor.told = lookAt;
      return actor;
    };

    /**
     * What to tell everybody, { id: settings }, with the places of all who stand around
     * changed where they would be too close together or leave the picture.
     */
    const withRoom = (told, vehicles = []) => {
      const people = [];
      const driving = new Set(vehicles.map(({ driver }) => driver));
      for (const id of new Set([...Object.keys(stage.actors), ...Object.keys(told)])) {
        const actor = stage.actors[id];
        const { at, enter, exit, action } = told[id] ?? {};
        const gone = actor && actor.to < 1e9 && !enter && action !== 'walk_through_door';
        if (gone || exit || action === 'leave_through_door' || driving.has(id) || actor?.rides.length) continue;
        const arriving = enter ?? (action === 'walk_through_door' ? 'door' : null);
        const place = at ?? (arriving ? (arriving === 'door' && door ? 'back_left' : arriving === 'right' ? 'right' : 'left') : actor?.place ?? actor?.spot ?? 'center');
        if (['seat', 'bed', 'door'].includes(place)) continue;
        const [x, z] = at == null && actor && !arriving ? actor.spot : spotOf(place);
        people.push({ id, x, z });
      }
      const places = spreadOut(people);
      const result = { ...told };
      for (const { id, x, z } of people) {
        const moved = Math.hypot(places[id][0] - x, places[id][1] - z) > 0.05;
        if (moved || (!stage.actors[id] && result[id]?.at == null)) result[id] = { ...result[id], at: places[id] };
      }
      return result;
    };

    const ids = Object.entries(scene.actors).filter(([, { enter }]) => !enter).map(([id]) => id);
    const places = GROUPS[Math.min(ids.length, GROUPS.length) - 1] ?? [];
    const starting = withRoom(Object.fromEntries(Object.entries(scene.actors)
      .map(([id, settings]) => [id, { at: settings.enter ? undefined : places[ids.indexOf(id)], ...settings }])));
    for (const [id, settings] of Object.entries(starting)) direct(id, settings, null, from, !settings.enter);

    scene.beats.forEach((beat, index) => {
      const { start, end: until } = beat;
      const length = until - start;
      // What the last beat asked for only once is over.
      for (const actor of Object.values(stage.actors)) {
        actor.told = null;
        if (index && ONE_SHOTS.has(actor.actions.at(-1).name) && !beat.actors[actor.id]?.action) change(actor.actions, clock(start), { name: 'idle' });
      }
      // Heard before he was seen: he simply stands there from this shot on.
      const unseen = beat.speaker && beat.speaker !== 'narrator' && !stage.actors[beat.speaker] && !beat.actors[beat.speaker];
      const heard = unseen ? { [beat.speaker]: { at: Object.keys(stage.actors).length ? 'right' : 'center' } } : {};
      if (!beat.split) for (const [id, settings] of Object.entries(withRoom({ ...beat.actors, ...heard }, beat.vehicles))) {
        const actor = direct(id, settings, beat, start, false);
        if (settings.turn === undefined && actor.turns.at(-1).turn != null && beat.actors[id]?.at != null) change(actor.turns, start, { turn: null });
      }
      const present = Object.values(stage.actors).filter((actor) => actor.from < until && actor.to > start);
      const talking = stage.actors[beat.speaker] ?? null;
      const entering = present.find((actor) => actor.entered === start);

      // Eyes: as told, or on whoever speaks, and the speaker's on who he talks to.
      const partnerOf = (actor) => stage.actors[beat.to] ?? present.filter((other) => other !== actor)
        .sort((a, b) => Math.hypot(a.spot[0] - actor.spot[0], a.spot[1] - actor.spot[1]) - Math.hypot(b.spot[0] - actor.spot[0], b.spot[1] - actor.spot[1]))[0];
      for (const actor of present) {
        let at = actor.told;
        // Over a shoulder, they have to face each other even while nobody speaks.
        if (at == null && !talking && beat.camera?.shot === 'over_shoulder') at = partnerOf(actor)?.id;
        if (at == null && talking) at = actor === talking ? partnerOf(actor)?.id ?? 'camera' : talking.id;
        if (at != null && actor.looks.at(-1).at !== at) change(actor.looks, index ? start : -1, { at });
        // Everybody notices the door: heads turn to it, and then follow who comes in.
        if (entering && actor !== entering && actor.told == null && beat.react !== false) {
          const back = actor.looks.at(-1).at;
          if (length > 0.3) change(actor.looks, start + 0.3, { at: 'door' });
          if (length > 1.1) change(actor.looks, start + 1.1, { at: entering.id });
          if (back !== entering.id && length > 4) change(actor.looks, start + 3.2, { at: back });
          if (!beat.actors[actor.id]?.expression && length > 0.5) {
            const before = actor.faces.at(-1).expression;
            change(actor.faces, start + 0.45, { expression: 'shocked' });
            actor.pops.push(start + 0.45);
            if (length > 2.6) change(actor.faces, start + 2.4, { expression: before });
          }
        }
      }

      if (beat.door && door) {
        if (beat.door === 'open') swing(start + 0.1, 1);
        else swing(start + 0.1, 0, { slam: beat.door === 'slam' });
      }

      for (const item of beat.vehicles) {
        const id = item.id ?? item.type;
        const road = ROADS[scene.location];
        const known = stage.vehicles[id];
        const forward = (item.direction ?? known?.direction ?? 'forward') !== 'backward';
        const now = known && vehicleAt(known, clock(start));
        const here = item.from ?? now?.[road.axis] ?? (forward ? -15 : 15);
        const speed = item.speed ?? null;
        const goal = item.to ?? (forward ? 1 : -1) * 13;
        const travel = Math.abs(goal - here) / (speed ?? Math.max(VEHICLE_SPEED * 0.5, Math.abs(goal - here) / length));
        const vehicle = known ?? { id, type: item.type, color: item.color ?? null, from: index ? start : -1, axis: road.axis, moves: [] };
        vehicle.direction = forward ? 'forward' : 'backward';
        vehicle.moves.push({ t: clock(start), from: here, to: goal, duration: travel, brake: Boolean(item.brake), lane: forward ? road.forward : road.backward, sign: forward ? 1 : -1 });
        vehicle.driver = item.driver ?? vehicle.driver ?? null;
        stage.vehicles[id] = vehicle;
        if (item.driver) {
          const driver = stage.actors[item.driver] ?? appear(item.driver, {}, start, 'center');
          driver.rides.push({ t: index ? start : -1, vehicle: id });
          if (!present.includes(driver)) present.push(driver);
        }
        if (!beat.sfx) {
          if (['bicycle'].includes(item.type)) sound(start, 'bicycle_bell');
          else sound(start, 'car_engine', { length: Math.max(1, Math.min(travel, length)) });
          if (item.type === 'usa_police_car') sound(start, 'police_siren', { length: Math.max(1.6, length) });
          if (['ambulance', 'fire_truck'].includes(item.type)) sound(start, 'ambulance_siren', { length: Math.max(1.6, length) });
          if (item.brake) sound(start + Math.max(0, travel - 1.1), 'tire_screech');
        }
      }

      for (const { name, at, gain, length: lasts } of beat.sfx ?? []) sound(start + at, name, { gain, length: lasts });
      if (beat.mood || (index === 0 && scene === part.scenes[0])) moods.push({ t: start, mood: beat.mood ?? part.mood ?? moods.at(-1)?.mood ?? DEFAULT_MOOD });

      // The camera, as asked for or the next of a few that suit the moment.
      const camera = { ...beat.camera };
      const driven = beat.vehicles[0];
      if (!camera.on && driven && !talking) camera.on = 'vehicle';
      if (!camera.shot) {
        if (entering) camera.shot = 'side_angle_doorway';
        else if (camera.on === 'vehicle') camera.shot = 'medium';
        else if (talking) camera.shot = (present.length > 1 ? ['medium', 'over_shoulder', 'closeup'] : ['medium', 'closeup'])[shotCount % (present.length > 1 ? 3 : 2)];
        else camera.shot = 'wide';
      }
      if (!camera.move) camera.move = camera.on === 'vehicle' ? 'follow_track' : ['slow_push_in', 'arc_orbit', 'handheld_breathe', 'pan_slide'][shotCount % 4];
      camera.side ??= createRandom(`${episode.seed}|${shotCount}`)() < 0.5 ? -1 : 1;
      shotCount += 1;

      beats.push({
        from: start, to: until, scene: sceneIndex, part: part.part, camera,
        speaker: talking?.id ?? (beat.split ? beat.speaker : null), partner: beat.to ?? null,
        text: beat.text ?? null, subtitle: beat.subtitle ?? (episode.subtitles && !beat.bubble), bubble: beat.bubble ?? null,
        title: beat.title ?? null, filters: beat.filters,
        split: beat.split?.map((half) => {
          const settings = { timeOfDay: 'day', expression: 'happy', ...half, ...beat.actors[half.who] };
          // Nobody walks anywhere in a split picture, so only what can be done on the spot counts.
          return { ...settings, action: HERO_ACTIONS[settings.action] ? settings.action : 'call_phone' };
        }) ?? null,
        transition: beat.transition ?? (index ? 'cut' : beats.length && beats.at(-1).part !== part.part ? 'fade_black' : 'cut'),
        vfx: beat.vfx.map(({ type, on, at, duration: lasts = 1.1, x, z, y }) => ({ type, on: on ?? talking?.id ?? present[0]?.id ?? null, from: start + at, to: start + at + lasts, place: x == null ? null : [x, y ?? 1.5, z ?? 0] })),
      });
    });
  }));

  sounds.sort((a, b) => a.t - b.t);
  return {
    fps: episode.fps, format: episode.format, seed: episode.seed, title: episode.title, cast: episode.cast,
    frames, duration, parts, windows, scenes, beats, sounds, moods,
    shakes: sounds.filter(({ name }) => IMPACTS[name]).map(({ t, name }) => ({ t, power: IMPACTS[name] })),
  };
}

/* ---------------------------------- Playing ------------------------------- */

const angleTo = (from, to) => Math.atan2(to[0] - from.x, to[2] - from.z);
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Cartoon squash and stretch after each of `pops`: 0 at rest. */
function bounceAt(pops, time) {
  return pops.reduce((sum, t) => {
    const age = time - t;
    return age < 0 || age > 0.7 ? sum : sum + 0.11 * Math.exp(-age * 6.5) * Math.sin(age * 24);
  }, 0);
}

/** How far the door is open, 0 to 1. */
function doorAt(cues, time) {
  const [now, before] = cueAt(cues, time);
  const was = before?.open ?? 0;
  const length = now.open ? DOOR_TIME.open : now.slam ? 0.16 : DOOR_TIME.close;
  return lerp(was, now.open, progress(time, now.t, now.t + length));
}

function vehicleAt(vehicle, time) {
  const [move] = cueAt(vehicle.moves, time);
  const t = clamp((time - move.t) / Math.max(move.duration, 0.01), 0, 1);
  const covered = move.brake ? 1 - (1 - t) ** 2 : t;
  const at = lerp(move.from, move.to, covered);
  const rolled = vehicle.moves.slice(0, vehicle.moves.indexOf(move)).reduce((sum, { from, to }) => sum + Math.abs(to - from), 0);
  const alongX = vehicle.axis === 'x';
  return {
    id: vehicle.id, type: vehicle.type, color: vehicle.color, driver: vehicle.driver,
    x: alongX ? at : move.lane, z: alongX ? move.lane : at,
    turn: alongX ? (move.sign * Math.PI) / 2 : move.sign > 0 ? 0 : Math.PI,
    roll: rolled + Math.abs(at - move.from),
  };
}

/**
 * Everything the stage has to show at `time` seconds into the video.
 *
 * { beat, next, time, clock, scene, door, actors, vehicles, shakes }, with each of `actors`
 * as { id, x, z, turn, action, actionTime, before, mix, expression, from, face, prop, bounce,
 * talking, ... }. `anchors` are the location's own { seat, bed, door }, { x, y, z, turn }.
 */
export function stateAt(timeline, time, anchors = {}) {
  const index = Math.max(0, timeline.beats.findLastIndex(({ from }) => from <= time + 1e-6));
  const beat = timeline.beats[index];
  const scene = timeline.scenes[beat.scene];
  const clock = time - timeline.windows.reduce((sum, [from, to]) => sum + clamp(time - from, 0, to - from) * (1 - BULLET_TIME), 0);
  const vehicles = Object.values(scene.vehicles).filter(({ from }) => from <= time).map((vehicle) => vehicleAt(vehicle, clock));

  const present = Object.values(scene.actors).filter(({ from, to }) => from <= time + 1e-6 && time < to);
  const places = new Map(present.map((actor) => {
    const place = placeAt(actor, clock);
    const [ride] = cueAt(actor.rides, time);
    const vehicle = ride && ride.t <= time ? vehicles.find(({ id }) => id === ride.vehicle) : null;
    if (vehicle) return [actor.id, { ...place, x: vehicle.x, z: vehicle.z, moving: false, walk: 0, ride: vehicle.id }];
    const [{ name }] = cueAt(actor.actions, clock);
    const anchor = name === 'open_door' ? anchors.door : ['seat', 'bed'].includes(place.spot) && !place.moving ? anchors[name === 'stretch' && place.spot === 'bed' ? 'mattress' : place.spot] : null;
    return [actor.id, anchor ? { ...place, ...anchor, fixed: true } : place];
  }));
  const deck = scene.doorway?.y ?? 0; // Porches are higher than the yard.
  const levelOf = ({ y, z }) => y ?? (deck && z < -4 ? deck : 0);

  const pointOf = (at, from) => {
    if (Array.isArray(at)) return at.length === 3 ? at : [at[0], EYE_LEVEL, at[1]];
    if (at === 'door' && scene.doorway) return [scene.doorway.x, scene.doorway.y + 2.5, BACK_WALL];
    if (at === 'vehicle' && vehicles[0]) return [vehicles[0].x, 1.8, vehicles[0].z];
    const other = places.get(at);
    if (other) return [other.x, levelOf(other) + EYE_LEVEL * scene.actors[at].height, other.z];
    return [from.x * 0.6, EYE_LEVEL - 0.2, from.z + 6]; // The camera.
  };

  const actors = present.map((actor) => {
    const place = places.get(actor.id);
    const [look, lookBefore] = cueAt(actor.looks, time);
    const mix = progress(time, look.t, look.t + 0.3);
    const now = pointOf(look.at, place);
    const was = lookBefore ? pointOf(lookBefore.at, place) : now;
    const target = now.map((value, i) => lerp(was[i], value, mix));
    const facing = wrap(angleTo(place, target));

    const [turnCue] = cueAt(actor.turns, time);
    const settled = place.fixed ? place.turn : turnCue.turn ?? clamp(facing, -TURN_LIMIT, TURN_LIMIT);
    const turn = place.moving ? settled + wrap(place.turn - settled) * place.walk : settled;
    const headYaw = clamp(wrap(facing - turn), -1, 1) * 0.72;
    const eyes = clamp(wrap(facing - turn - headYaw) / 0.7, -1, 1);
    const eye = levelOf(place) + EYE_LEVEL * actor.height;
    const rise = Math.atan2(target[1] - eye, Math.max(0.8, Math.hypot(target[0] - place.x, target[2] - place.z)));

    const [act, actBefore] = cueAt(actor.actions, clock);
    const [faceCue, faceBefore] = cueAt(actor.faces, time);
    return {
      id: actor.id, height: actor.height, x: place.x, y: levelOf(place), z: place.z, turn,
      spot: place.spot, walk: place.walk, ride: place.ride ?? null,
      gait: place.moving ? (place.run ? 'run' : 'walk') : null,
      cycles: place.distance / ((place.run ? RUN_CYCLE : WALK_CYCLE) * actor.height),
      stride: WALK_CYCLE / 2,
      action: act.name, actionTime: clock - act.t,
      before: actBefore && { action: actBefore.name, actionTime: clock - actBefore.t }, mix: progress(clock, act.t, act.t + BLEND),
      expression: faceCue.expression, from: faceBefore?.expression ?? faceCue.expression, face: progress(time, faceCue.t, faceCue.t + 0.14),
      prop: cueAt(actor.props, time)[0].prop,
      headYaw, headPitch: clamp(rise * 0.5, -0.35, 0.35), lookX: eyes, lookY: clamp(rise * 1.1, -0.8, 0.8),
      bounce: bounceAt(actor.pops, time),
      talking: beat.speaker === actor.id && Boolean(beat.text),
    };
  });

  return {
    index, beat, next: timeline.beats[index + 1] ?? null, time, clock, scene, actors, vehicles, door: doorAt(scene.door, time),
    shakes: timeline.shakes.map(({ t, power }) => ({ age: time - t, power })).filter(({ age }) => age >= 0 && age < 1),
  };
}

/** Where everybody stands at the end of a beat: what wide shots are framed for. */
export function settledAt(timeline, beat, anchors) {
  const last = stateAt(timeline, Math.max(beat.from, beat.to - 1 / timeline.fps), anchors);
  return last.actors.filter((actor) => actor.ride || actor.z > BACK_WALL); // The far lane is beyond it.
}
