import { createRandom, DEFAULT_MOOD } from '../audio/soundEngine.js';
import { BULLET_TIME, EYE_LEVEL, MIN_DISTANCE, SAFE_X } from '../camera/cameraDirector.js';
import { characterPreset } from '../engine/characterSystem/characterPresets.js';
import { HERO_ACTIONS, RIG } from '../engine/characterSystem/heroCharacter.js';
import { countdownAt } from './overlays.js';
import { REVEAL_PAUSE, wordTime } from './scriptParser.js';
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
/** The share of a cycle that a foot stands on the floor. */
const WALK_DUTY = 0.5;
const RUN_DUTY = 0.35;
const BEHIND_DOOR = BACK_WALL - 3;
const BEFORE_DOOR = BACK_WALL + 1.9;
const VEHICLE_SPEED = 7;
const FIGHT_TURN = 1.3; // Except in a fight, where they face each other.
const TURN_LIMIT = 0.85; // Bodies stay turned to the camera, heads go further.
/** One pose into the next, in seconds: a little the wrong way, the move, and a springy rest. */
const ANTICIPATE = 0.09;
const ACT = 0.17;
const SETTLE = 0.5;
/** Eyes go first, the head follows and the body comes last: [delay, length] in seconds. */
const LEAD = { eyes: [0, 0.1], head: [0.03, 0.24], body: [0.13, 0.36] };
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
/**
 * The sounds of feelings and phones, in beats without `sfx`. `light` is for funny and happy
 * moments, `dark` for all others, and a list of moods says where else the light one fits.
 */
const REACTION_SOUNDS = {
  shocked: { light: 'shock_gasp', dark: 'shock_gasp' },
  mindblown: { light: 'record_scratch', dark: 'suspense_sting' },
  panicked: { light: 'heartbeat_fast', dark: 'heartbeat_fast', gain: 0.7, length: 1.5 },
  victorious: { light: 'victory_fanfare', moods: ['epic_action'] },
  embarrassed: { light: 'sad_trombone' },
  starstruck: { light: 'pop_ding' },
  call_phone: { light: 'phone_ring', dark: 'phone_ring', length: 1 },
  use_phone: { light: 'text_ding', dark: 'text_ding' },
};
/** A phone in use is seen by everybody, so it goes before the faces. */
const PHONES = ['phone_ring', 'text_ding'];
const LIGHT_MOODS = ['comedy_playful', 'happy_upbeat'];
/** The same reaction is not heard again for this long, in seconds. */
const REACTION_REST = 8;
/** Blows, in seconds into the action, and what they do to whoever they are aimed at. */
const BLOWS = { punch: 0.59, kick: 0.4 };
const HIT_AT = 0.16; // When hit_react takes the blow.
/** How often looping actions repeat, and their sounds with them. */
const PERIODS = { punch: 1.25, kick: 1.25, jump: 1.25, block: 2.5, dodge: 2.5, hit_react: 2.5, aerial_clash: 2.5 };
/** Sounds that shake the camera, and how hard. */
const IMPACTS = { punch_heavy: 0.55, kick: 0.5, slam_thud: 1, explosion: 1.3, car_crash: 1.3, super_sonic: 0.8, door_slam: 0.5, train_pass: 0.3 };

/** Sounds that tell nothing new, so they go first when there are too many. */
const QUIET = ['footsteps_walk', 'footsteps_run', 'lock_click', 'whoosh_fast', 'door_creak'];
/** At most this many moments with effects: within any 20 seconds, and within the first 20. */
const SOUNDS_IN_20S = 5;
const SOUNDS_AT_START = 4;
/** And this many more with nothing but a feeling or a phone, within any 20 seconds. */
const REACTIONS_IN_20S = 3;

/** Shots last this long, in seconds. */
const SHOT = { shortest: 1, usual: 1.7, longest: 2.3 };
/** Shots and moves that need their time, and are not cut up. */
const UNCUT = ['split_screen', 'side_angle_doorway', 'pov', 'bullet_time_orbit', 'group_reaction_pan', 'drone_orbit', 'drone_flyover'];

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
  // The body turns through corners instead of snapping around them.
  const [back, ahead] = [along(move.path, Math.max(0, distance - 0.4)), along(move.path, Math.min(total, distance + 0.4))];
  const bend = Math.hypot(ahead.x - back.x, ahead.z - back.z) > 0.05 ? Math.atan2(ahead.x - back.x, ahead.z - back.z) : spot.turn;
  // Leans into the start, back to brake, and sways once after the last step.
  const after = time - move.t - move.duration;
  const lean = total < 0.3 || t <= 0 ? 0
    : t < ramp ? 0.09 * Math.sin((t / ramp) * Math.PI)
      : t >= 1 ? (after < 0.8 ? 0.05 * Math.exp(-after * 5) * Math.sin(after * 15) : 0)
        : t > 1 - ramp ? -0.07 * Math.sin(((1 - t) / ramp) * Math.PI) : 0;
  const moving = total > 0.01 && t < 1;
  return {
    ...spot, turn: bend, lean, distance, total, path: move.path, moving, run: move.run, spot: move.spot,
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
 * Cuts a long beat into shots of 1 to 2.3 seconds: the one that was asked for, and then the
 * speaker, the listener's face and back. A cut comes just before a word where it can.
 * Returns [{ from, to, camera }].
 */
function coverBeat({ camera, start, until, pauses, talking, partner, entering, people, whole }) {
  const length = until - start;
  const needed = Math.max(Math.ceil(length / SHOT.longest - 1e-6), Math.min(Math.round(length / SHOT.usual), Math.floor(length / SHOT.shortest)));
  if (whole || entering || length <= SHOT.longest || UNCUT.includes(camera.shot) || UNCUT.includes(camera.move)) return [{ from: start, to: until, camera }];

  const cuts = [start];
  for (let i = 1; i < needed; i += 1) {
    const last = cuts.at(-1);
    // What is left has to fit the shots that are left.
    const low = Math.max(last + SHOT.shortest, until - (needed - i) * SHOT.longest);
    const high = Math.min(last + SHOT.longest, until - (needed - i) * SHOT.shortest);
    const even = clamp(last + (until - last) / (needed - i + 1), low, high);
    const word = pauses.map((at) => at - 0.1).filter((at) => at >= low && at <= high).sort((a, b) => Math.abs(a - even) - Math.abs(b - even))[0];
    cuts.push(word ?? even);
  }
  cuts.push(until);

  const main = camera.on ?? talking ?? people[0];
  const other = partner && partner !== main && people.includes(partner) ? partner : people.find((id) => id !== main) ?? null;
  const ideas = camera.on === 'vehicle' ? [
    { shot: 'low_angle', move: 'follow_track', on: 'vehicle' }, { shot: 'wide', move: 'follow_track', on: 'vehicle' }, { shot: 'medium', move: 'follow_track', on: 'vehicle' },
  ] : !main ? [{ shot: 'wide', move: 'pan_slide' }, { shot: 'wide', move: 'slow_push_in' }] : other ? [
    { shot: 'closeup', move: 'slow_push_in', on: main }, { shot: 'closeup', move: 'pan_slide', on: other },
    { shot: 'over_shoulder', move: 'focus_pull', on: main, to: other }, { shot: 'medium', move: 'arc_orbit', on: main },
  ] : [{ shot: 'closeup', move: 'slow_push_in', on: main }, { shot: 'medium', move: 'arc_orbit', on: main }, { shot: 'low_angle', move: 'slow_push_in', on: main }];
  // Starts after the kind of shot the beat began with, so that two alike never meet.
  const first = ideas.findIndex(({ shot, on }) => shot === camera.shot && on === (camera.on ?? main));
  return cuts.slice(1).map((to, i) => ({
    from: cuts[i], to,
    camera: i ? { ...(camera.with && { with: camera.with }), ...ideas[(first + i) % ideas.length] } : camera,
  }));
}

/**
 * Leaves out sounds until there are only a few a minute. Those that the storyboard asks for
 * always stay, and of the rest the blows come first and the footsteps last. Reactions have
 * places of their own, so they never silence a door or a car, nor the other way around.
 */
function keepSparse(sounds, silences) {
  const kept = [];
  const moments = []; // Effects within a third of a second make one.
  const reactions = []; // The moments with nothing but a reaction.
  const order = (cue) => (cue.asked ? 0 : IMPACTS[cue.name] ? 1 : cue.reaction ? (PHONES.includes(cue.name) ? 4 : 5) : QUIET.includes(cue.name) ? 3 : 2);
  for (const cue of [...sounds].sort((a, b) => order(a) - order(b) || a.t - b.t)) {
    const own = cue.reaction ? reactions : moments;
    const known = [...moments, ...reactions].some((t) => Math.abs(t - cue.t) < 0.35);
    if (!cue.asked) {
      if (cue.reaction && kept.some(({ name, t }) => name === cue.name && Math.abs(t - cue.t) < REACTION_REST)) continue;
      if (silences.some(([from, to]) => cue.t >= from - 0.05 && cue.t < to)) continue;
      const [most, first] = cue.reaction ? [REACTIONS_IN_20S, REACTIONS_IN_20S] : [SOUNDS_IN_20S, SOUNDS_AT_START];
      const near = (from) => own.filter((t) => t >= from && t < from + 20).length;
      const crowded = [...own, cue.t].some((from) => from <= cue.t && cue.t < from + 20 && near(from) >= most) || (cue.t < 20 && near(0) >= first);
      if (!known && crowded) continue;
    }
    if (!known) own.push(cue.t);
    kept.push(cue);
  }
  return kept.sort((a, b) => a.t - b.t).map(({ asked, reaction, ...cue }) => cue);
}

/**
 * Whether a beat says what somebody does (`key` is action) or feels (expression). In the first
 * beat of a scene, the scene may say it. Going somewhere, a prop, a door or a vehicle is something to do too.
 */
function tells(beat, scene, index, key) {
  const told = [...Object.values(beat.actors), ...(beat.split ?? [])];
  if ([...told, ...(index ? [] : Object.values(scene.actors))].some((settings) => settings[key] != null)) return true;
  if (key !== 'action') return false;
  return beat.vehicles.length > 0 || Boolean(beat.door) || told.some((settings) => ['at', 'enter', 'exit', 'prop', 'lookAt', 'turn'].some((name) => settings[name] != null));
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
  const silences = []; // Before reveals and punchlines.
  const speech = (timed.voices ?? []).flatMap(({ at, speech: ranges = [] }) => ranges.map(([from, to]) => [at + from, at + to]));
  const pauses = speech.map(([from]) => from); // Where words begin.
  const windows = []; // Of bullet time.

  for (const part of episode.parts) for (const scene of part.scenes) for (const beat of scene.beats) {
    if (beat.camera?.move === 'bullet_time_orbit') windows.push([beat.start, beat.end]);
  }
  const clock = (time) => time - windows.reduce((sum, [from, to]) => sum + clamp(time - from, 0, to - from) * (1 - BULLET_TIME), 0);

  /** The moment of the video `wait` seconds of action after `t`: bullet time stretches it. */
  const later = (t, wait) => {
    let [low, high] = [t, t + wait / BULLET_TIME];
    for (let i = 0; windows.length && i < 24; i += 1) {
      const middle = (low + high) / 2;
      if (clock(middle) - clock(t) < wait) low = middle;
      else high = middle;
    }
    return windows.length ? high : t + wait;
  };

  const heights = Object.fromEntries(Object.entries(episode.cast).map(([id, { character }]) => [id, characterPreset(character).height]));
  let shotCount = 0;

  episode.parts.forEach((part) => part.scenes.forEach((scene) => {
    const door = doorOf(scene.location);
    const indoor = isIndoor(scene.location);
    const from = scene.beats[0].start;
    const end = scene.beats.at(-1).end;
    const stage = {
      part: part.part, from, to: end, indoor, doorway: door,
      location: scene.location, timeOfDay: scene.timeOfDay, wallColor: scene.wallColor, props: scene.props, design: scene.design,
      actors: {}, vehicles: {}, door: [{ t: -1, open: 0 }],
    };
    scenes.push(stage);
    const sceneIndex = scenes.length - 1;
    const sound = (t, name, more = {}) => sounds.push({ t, name, asked: false, ...more });
    /** What a feeling or a phone sounds like in the music's mood, if anything. */
    const react = (t, name, beat) => {
      const reaction = REACTION_SOUNDS[name];
      if (!reaction || !beat || beat.sfx) return;
      const { mood } = moods.at(-1);
      const heard = LIGHT_MOODS.includes(mood) || reaction.moods?.includes(mood) ? reaction.light : reaction.dark;
      if (heard) sound(t, heard, { gain: reaction.gain, length: reaction.length, reaction: true });
    };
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
        props: [{ t: -1, prop: null }], turns: [{ t: -1, turn: null }], counts: [], pops: [], rides: [], spot, place: at,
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

    /** Points that lead around whoever stands in the way, so that nobody walks through anybody. */
    const aroundOthers = (actor, t, to) => {
      const { x, z } = placeAt(actor, clock(t));
      const way = Math.sign(to[0] - x);
      if (!way) return [];
      return Object.values(stage.actors)
        .filter((other) => other !== actor && other.to > t && !other.rides.length && (other.spot[0] - x) * way > 0.3 && (to[0] - other.spot[0]) * way > 0.3)
        .map((other) => ({ other, level: lerp(z, to[1], (other.spot[0] - x) / (to[0] - x)) }))
        .filter(({ other, level }) => Math.abs(level - other.spot[1]) < 1.2)
        .sort((a, b) => (a.other.spot[0] - b.other.spot[0]) * way)
        .flatMap(({ other: { spot } }) => {
          const level = spot[1] + (spot[1] < -2 ? 1.4 : -1.4); // Behind people, unless they are at the back.
          return [[spot[0] - way * 0.5, level], [spot[0] + way * 0.5, level]];
        });
    };

    const change = (cues, t, value) => cues.push({ t, ...value });

    /** Applies what a scene or beat tells a character to do, from `t` on. */
    const direct = (id, settings, beat, t, first) => {
      let { action = null, enter, exit, lookAt } = settings;
      if (action === 'walk_through_door') [enter, action] = ['door', null];
      if (action === 'leave_through_door') [exit, action] = ['door', null];
      let actor = stage.actors[id];
      let actAt = t; // Whoever has to get somewhere first, acts once he is there.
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
        if (Math.hypot(to[0] - actor.spot[0], to[1] - actor.spot[1]) > 0.05) {
          const arrived = go(actor, t, to, { ...settings, spot: settings.at, through: aroundOthers(actor, t, to) });
          if (BLOWS[action] && beat) actAt = Math.min(arrived, Math.max(t, beat.end - 0.7));
        }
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
        react(actAt + 0.1, standing, beat);
        change(actor.actions, clock(actAt), { name: standing });
        const until = beat?.end ?? t + 0.01;
        if (!beat?.sfx) for (let again = 0; later(actAt, again) < until; again += PERIODS[standing] ?? Infinity) {
          for (const [name, at] of ACTION_SOUNDS[standing] ?? []) {
            const heard = later(actAt, again + at);
            if (!beat || heard < until) sound(heard, name);
          }
        }
        actor.acted = actAt;
      }
      if (settings.expression) {
        if (actor.faces.at(-1).expression !== settings.expression && !first) {
          actor.pops.push(t);
          react(t + 0.05, settings.expression, beat);
        }
        change(actor.faces, first ? -1 : t, { expression: settings.expression });
      }
      if (settings.prop !== undefined) change(actor.props, first ? -1 : t, { prop: settings.prop === 'none' ? null : settings.prop });
      if (settings.turn !== undefined) change(actor.turns, first ? -1 : t, { turn: settings.turn });
      if (settings.countdown) {
        // What is not told again goes on, so a warning appears beside a number that keeps running.
        const last = actor.counts.at(-1);
        const fresh = settings.countdown.text != null || !last;
        actor.counts.push({ ...last, ...(fresh && { to: undefined, warning: undefined }), ...settings.countdown, t, since: fresh ? t : last.since, still: first });
      }
      if (lookAt != null) actor.told = lookAt;
      return actor;
    };

    /**
     * What to tell everybody, { id: settings }, with the places of all who stand around
     * changed where they would be too close together or leave the picture.
     */
    /** Who a blow is meant for: as told, else who is spoken to, else whoever stands closest. */
    const opponentOf = (id, settings, beat) => {
      const others = Object.values(stage.actors).filter((other) => other.id !== id && other.to > beat.start && !other.rides.length);
      const wanted = settings.target ?? beat.to ?? (beat.speaker !== id ? beat.speaker : null);
      const own = stage.actors[id]?.spot ?? SPOTS.center;
      return others.find((other) => other.id === wanted)
        ?? others.sort((a, b) => Math.hypot(a.spot[0] - own[0], a.spot[1] - own[1]) - Math.hypot(b.spot[0] - own[0], b.spot[1] - own[1]))[0] ?? null;
    };

    /** Brings whoever strikes within reach of the one he means, on the side he comes from. */
    const closeIn = (told, beat) => Object.fromEntries(Object.entries(told).map(([id, settings]) => {
      if (!BLOWS[settings.action]) return [id, settings];
      const opponent = opponentOf(id, settings, beat);
      const actor = stage.actors[id];
      if (!opponent) return [id, settings];
      const aimed = { ...settings, target: opponent.id };
      if (settings.at != null || !actor) return [id, aimed];
      const side = actor.spot[0] <= opponent.spot[0] ? -1 : 1;
      // Where that is beyond the edge, withRoom() moves both of them along.
      const at = [opponent.spot[0] + side * MIN_DISTANCE, opponent.spot[1]];
      return [id, Math.hypot(at[0] - actor.spot[0], at[1] - actor.spot[1]) > 0.25 ? { ...aimed, at, run: true } : aimed];
    }));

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
      if (beat.mood || (index === 0 && scene === part.scenes[0])) moods.push({ t: start, mood: beat.mood ?? part.mood ?? moods.at(-1)?.mood ?? DEFAULT_MOOD });
      // What the last beat asked for only once is over.
      for (const actor of Object.values(stage.actors)) {
        actor.told = null;
        if (index && ONE_SHOTS.has(actor.actions.at(-1).name) && !beat.actors[actor.id]?.action) change(actor.actions, clock(start), { name: 'idle' });
      }
      const fights = [];
      // Heard before he was seen: he simply stands there from this shot on.
      const unseen = beat.speaker && beat.speaker !== 'narrator' && !stage.actors[beat.speaker] && !beat.actors[beat.speaker];
      const heard = unseen ? { [beat.speaker]: { at: Object.keys(stage.actors).length ? 'right' : 'center' } } : {};
      if (!beat.split) for (const [id, settings] of Object.entries(withRoom(closeIn({ ...beat.actors, ...heard }, beat), beat.vehicles))) {
        if (settings.target) fights.push([id, settings]);
        const actor = direct(id, settings, beat, start, false);
        if (settings.turn === undefined && actor.turns.at(-1).turn != null && beat.actors[id]?.at != null) change(actor.turns, start, { turn: null });
      }
      const present = Object.values(stage.actors).filter((actor) => actor.from < until && actor.to > start);
      const talking = stage.actors[beat.speaker] ?? null;
      const entering = present.find((actor) => actor.entered === start);

      // The one who was meant takes the blow, and nobody else. Both face each other.
      const fighting = new Set();
      for (const [id, { action, target }] of fights) {
        const [from, to] = [stage.actors[id], stage.actors[target]];
        if (!from || !to || from === to) continue;
        for (const [one, other] of [[from, to], [to, from]]) {
          const turn = clamp(Math.atan2(other.spot[0] - one.spot[0], other.spot[1] - one.spot[1]), -FIGHT_TURN, FIGHT_TURN);
          if (beat.actors[one.id]?.turn === undefined) change(one.turns, start, { turn });
          one.told ??= other.id;
          fighting.add(one);
        }
        if (!BLOWS[action] || beat.actors[target]?.action) continue;
        for (let again = 0; ; again += PERIODS[action]) {
          const struck = later(from.acted ?? start, again + BLOWS[action] - HIT_AT);
          if (struck > until - 0.2) break;
          change(to.actions, clock(struck), { name: 'hit_react' });
          if (!beat.actors[target]?.expression && !again) change(to.faces, later(struck, HIT_AT), { expression: 'shocked' });
        }
      }
      // Once it is over, they turn back to the picture.
      for (const actor of present) {
        if (actor.fought && !fighting.has(actor) && beat.actors[actor.id]?.turn === undefined) change(actor.turns, start, { turn: null });
        actor.fought = fighting.has(actor);
      }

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
            react(start + 0.5, 'shocked', beat);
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

      for (const { name, at, gain, length: lasts, before, word } of beat.sfx ?? []) {
        const from = before == null ? start : wordTime(beat, before, speech);
        sound(Math.max(0, from + at), name, { gain, length: lasts, asked: true, ...(word && { word }) });
      }
      if (beat.reveal) silences.push([start - REVEAL_PAUSE, start]);

      // The camera, as asked for or the next of a few that suit the moment.
      const camera = { ...beat.camera };
      // What the storyboard leaves to the engine in this beat, for the review of the plan.
      const unplanned = [
        beat.camera?.shot || beat.split ? !beat.camera?.move && 'move' : beat.camera?.move ? 'shot' : 'camera',
        // Somebody is in the picture and nobody is told to do or feel anything.
        (present.length > 0 || beat.split) && ['action', 'expression'].map((key) => !tells(beat, scene, index, key) && key),
      ].flat().filter(Boolean);
      const driven = beat.vehicles[0];
      const opening = shotCount === 0;
      // Somebody dangerous is first seen from below.
      const threat = present.find(({ id, seen }) => !seen && episode.cast[id].character === 'villain');
      if (!camera.on && driven && !talking) camera.on = 'vehicle';
      if (!camera.on && opening && !talking && present.some(({ id }) => id === episode.hero)) camera.on = episode.hero;
      if (!camera.shot) {
        if (entering) camera.shot = 'side_angle_doorway';
        else if (camera.on === 'vehicle') camera.shot = 'medium';
        else if (threat && (!talking || talking === threat)) [camera.shot, camera.on] = ['low_angle', threat.id];
        else if (fights.length) [camera.shot, camera.on] = ['medium', camera.on ?? fights[0][0]];
        else if (talking) camera.shot = (present.length > 1 ? ['medium', 'over_shoulder', 'closeup'] : ['medium', 'closeup'])[shotCount % (present.length > 1 ? 3 : 2)];
        else camera.shot = opening ? 'medium' : 'wide';
      }
      if (!camera.move) {
        camera.move = camera.on === 'vehicle' ? 'follow_track' : opening ? 'floor_rise'
          : fights.length || camera.shot === 'closeup' || camera.shot === 'low_angle' ? 'slow_push_in' // An orbit would bring fighting heads together.
            : ['pan_slide', 'slow_push_in', 'arc_orbit'].find((move) => move !== beats.at(-1)?.camera.move && !(move === 'arc_orbit' && camera.shot === 'over_shoulder'));
      }
      for (const actor of present) actor.seen = true;

      const shots = coverBeat({
        camera, start, until, pauses, talking: talking?.id ?? null, entering: Boolean(entering),
        partner: (talking ? partnerOf(talking)?.id : present.find(({ id }) => id !== camera.on)?.id) ?? null,
        people: present.filter(({ rides }) => !rides.length).map(({ id }) => id).filter((id) => !camera.with || camera.with.includes(id)),
        whole: episode.pace !== 'fast' || beat.split || camera.hold || beat.title?.style === 'card' || (beat.title && !beat.title.style),
      });
      // The phone rings when the picture first splits for a call, and faces may react during it.
      for (const half of beat.split ?? []) {
        const before = scene.beats[index - 1]?.split?.find(({ who }) => who === half.who);
        const { action, expression } = { ...half, ...beat.actors[half.who] };
        if (!before && (action ?? 'call_phone') === 'call_phone') react(start + 0.1, 'call_phone', beat);
        if (before && expression !== before.expression) react(start + 0.05, expression, beat);
      }
      const split = beat.split?.map((half) => {
        const settings = { timeOfDay: 'day', expression: 'happy', ...half, ...beat.actors[half.who] };
        // Nobody walks anywhere in a split picture, so only what can be done on the spot counts.
        const before = scene.beats[index - 1]?.split?.find(({ who }) => who === half.who)?.countdown;
        const { countdown } = settings;
        return {
          ...settings, action: HERO_ACTIONS[settings.action] ? settings.action : 'call_phone',
          countdown: countdown && { ...countdown, t: start, since: start, still: before?.text === countdown.text && before?.warning === countdown.warning },
        };
      }) ?? null;
      const vfx = beat.vfx.map(({ type, on, at, duration: lasts = 1.1, x, z, y }) => ({ type, on: on ?? talking?.id ?? present[0]?.id ?? null, from: start + at, to: start + at + lasts, place: x == null ? null : [x, y ?? 1.5, z ?? 0] }));
      shots.forEach((shot, i) => {
        shot.camera.side ??= createRandom(`${episode.seed}|${shotCount}`)() < 0.5 ? -1 : 1;
        shotCount += 1;
        beats.push({
          from: shot.from, to: shot.to, span: [start, until], scene: sceneIndex, part: part.part, camera: shot.camera,
          speaker: talking?.id ?? (beat.split ? beat.speaker : null), partner: beat.to ?? null,
          text: beat.text ?? null, subtitle: beat.subtitle ?? (episode.subtitles && !beat.bubble), bubble: beat.bubble ?? null,
          title: beat.title ?? null, filters: beat.filters, split, vfx, reveal: Boolean(beat.reveal) && !i, unplanned: i ? ['cutaway'] : unplanned,
          transition: i ? 'cut' : beat.transition ?? (index ? 'cut' : beats.length && beats.at(-1).part !== part.part ? 'fade_black' : 'cut'),
        });
      });
    });
  }));

  sounds.sort((a, b) => a.t - b.t);
  const hits = sounds.filter(({ name }) => IMPACTS[name]);
  return {
    fps: episode.fps, format: episode.format, seed: episode.seed, title: episode.title, cast: episode.cast, hero: episode.hero,
    frames, duration, parts, windows, scenes, beats, moods, silences,
    sounds: keepSparse(sounds, silences),
    // What was left out of the sound still shakes the picture.
    shakes: hits.map(({ t, name }) => ({ t, power: IMPACTS[name] })),
  };
}

/* ---------------------------------- Playing ------------------------------- */

/**
 * Where both feet of somebody walking are, seen from him, { x, z, air }. Every footfall is a
 * fixed point on the floor, and a foot stays there until it swings to its next one.
 */
function feetAt({ path, x, z, distance, total }, { step, steps, duty, height, turnAt }) {
  /** Where a foot lands. The 0th and last footfalls are where he stands, with the feet side by side. */
  const landing = (number, side) => {
    const at = clamp(number, 0, steps);
    const spot = along(path, at * step);
    const ends = at === 0 || at === steps;
    const [back, ahead] = [along(path, Math.max(0, at * step - 0.4)), along(path, Math.min(total, at * step + 0.4))];
    const turn = ends ? turnAt(spot) : Math.atan2(ahead.x - back.x, ahead.z - back.z);
    const wide = side * (ends ? 0.17 : 0.15) * RIG.scale * height;
    return { x: spot.x + Math.cos(turn) * wide, z: spot.z - Math.sin(turn) * wide };
  };
  const walked = distance / step;
  return [1, -1].map((side, odd) => {
    // The left foot takes the even steps, and the right one the odd ones. Each stands on the
    // floor from `duty` steps before he passes it until `duty` steps after.
    let number = 2 * Math.floor((walked + duty - odd) / 2) + odd; // The last one to have landed.
    if (number < 0) number = -1;
    const leaves = number < 0 ? 0 : number + duty;
    const from = landing(number, side);
    if (walked <= leaves && number >= 0) return { x: from.x - x, z: from.z - z, air: 0 };
    const lands = Math.min(steps, number + 2 - duty);
    const air = clamp((walked - leaves) / Math.max(0.01, lands - leaves), 0, 1);
    const to = landing(number + 2, side);
    const moved = easeInOut(air);
    return { x: lerp(from.x, to.x, moved) - x, z: lerp(from.z, to.z, moved) - z, air: number >= steps ? 0 : air };
  });
}

/** How much of the next pose shows `age` seconds after it began: below 0, past 1, and then 1. */
function springAt(age) {
  if (age <= 0) return 0;
  if (age < ANTICIPATE) return -0.07 * Math.sin((age / ANTICIPATE) * (Math.PI / 2));
  if (age < ANTICIPATE + ACT) return lerp(-0.07, 1, easeInOut((age - ANTICIPATE) / ACT));
  const rest = age - ANTICIPATE - ACT;
  return rest > SETTLE ? 1 : 1 + 0.09 * Math.exp(-rest * 8) * Math.sin(rest * 17) * (1 - rest / SETTLE);
}

/** 0 open to 1 closed: every 1.5 to 3 seconds, never two people in step, and with a new look. */
function blinkAt({ id, looks }, time) {
  const own = [...id].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 9973, 7);
  const chance = (n) => { const value = Math.sin(n * 127.1 + own * 3.7) * 43758.5453; return value - Math.floor(value); };
  const turn = Math.floor((time + own) / 2.25);
  const starts = [turn, turn - 1].map((n) => n * 2.25 + chance(n) * 0.75 - own);
  const [look] = cueAt(looks, time);
  if (look.t > 0) starts.push(look.t + 0.02);
  return Math.max(0, ...starts.map((at) => (time < at || time > at + 0.19 ? 0 : Math.sin(((time - at) / 0.19) * Math.PI) ** 2)));
}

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
    const now = pointOf(look.at, place);
    const was = lookBefore ? pointOf(lookBefore.at, place) : now;
    /** What one part of him has turned to by now. */
    const aimOf = ([delay, length]) => now.map((value, i) => lerp(was[i], value, progress(time, look.t + delay, look.t + delay + length)));
    const target = aimOf(LEAD.head);
    const facing = wrap(angleTo(place, target));

    const [turnCue, turnBefore] = cueAt(actor.turns, time);
    const aimed = clamp(wrap(angleTo(place, aimOf(LEAD.body))), -TURN_LIMIT, TURN_LIMIT);
    const turned = lerp((turnBefore ?? turnCue).turn ?? aimed, turnCue.turn ?? aimed, progress(time, turnCue.t, turnCue.t + 0.3));
    const settled = place.fixed ? place.turn : turned;
    const turn = place.moving ? settled + wrap(place.turn - settled) * place.walk : settled;
    const headYaw = clamp(wrap(facing - turn), -1, 1) * 0.72;
    const eyes = clamp(wrap(angleTo(place, aimOf(LEAD.eyes)) - turn - headYaw) / 0.7, -1, 1);
    const eye = levelOf(place) + EYE_LEVEL * actor.height;
    const rise = Math.atan2(target[1] - eye, Math.max(0.8, Math.hypot(target[0] - place.x, target[2] - place.z)));

    const [act, actBefore] = cueAt(actor.actions, clock);
    // Whole steps from start to stop: both begin and end with one foot under him, so the feet
    // stand still on the floor however short the way is.
    const running = place.run && !act.name.startsWith('carry_');
    const duty = running ? RUN_DUTY : WALK_DUTY;
    const steps = Math.max(1, Math.round(place.total / (((running ? RUN_CYCLE : WALK_CYCLE) / 2) * actor.height)));
    const step = Math.max(0.01, place.total / steps);
    const [faceCue, faceBefore] = cueAt(actor.faces, time);
    return {
      id: actor.id, height: actor.height, x: place.x, y: levelOf(place), z: place.z, turn,
      spot: place.spot, walk: place.walk, ride: place.ride ?? null,
      gait: place.moving ? (place.run ? 'run' : 'walk') : null,
      cycles: duty / 2 + place.distance / step / 2,
      stride: (2 * step * duty) / actor.height,
      feet: place.moving ? feetAt(place, { step, steps, duty, height: actor.height, turnAt: (spot) => turnCue.turn ?? clamp(wrap(angleTo(spot, now)), -TURN_LIMIT, TURN_LIMIT) }) : null,
      lean: place.lean ?? 0,
      action: act.name, actionTime: clock - act.t,
      before: actBefore && { action: actBefore.name, actionTime: clock - actBefore.t }, mix: springAt(clock - act.t),
      expression: faceCue.expression, from: faceBefore?.expression ?? faceCue.expression, face: progress(time, faceCue.t, faceCue.t + 0.24), blink: blinkAt(actor, time),
      prop: cueAt(actor.props, time)[0].prop,
      headYaw, headPitch: clamp(rise * 0.5, -0.35, 0.35), lookX: eyes, lookY: clamp(rise * 1.1, -0.8, 0.8),
      bounce: bounceAt(actor.pops, time),
      countdown: countdownAt(cueAt(actor.counts, time)[0], time),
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
