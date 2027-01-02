import { detailProblem, detailsFor } from '../scenes/design.js';
import { LOCATION_FACTS } from '../scenes/environments.js';
import { CATALOG, findLocation, ROADS, SPOTS } from './catalog.js';

/*
 * Turns a story into an episode that the director can film:
 *
 *   parseScript(text)        a written screenplay, see its comment for the format
 *   checkEpisode(episode)    fills in what was left out and names every mistake at once
 *   timeEpisode(episode, recordings)  gives each beat its place, as long as the voiceover
 *
 * An episode has parts, which have scenes, which have beats: a beat is one camera shot.
 * CLAUDE.md documents every setting. Nothing here touches files or the browser.
 */

export const FORMATS = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] };
/** The silence before a reveal or punchline, in seconds. */
export const REVEAL_PAUSE = 0.3;
const NARRATOR = 'narrator';
const listOf = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);

/* -------------------------------- Screenplay ------------------------------ */

/**
 * Reads a screenplay:
 *
 *   TITLE: The Lost Phone
 *   SEED: EP-2041
 *   FORMAT: 16:9
 *   VOICE_SPEED: 1.10
 *   AUTO_TRIM_SILENCE: true
 *   CAST: Rafi = friend_blue, Mina = mom
 *
 *   HOME Rafi = furniture: rustic, condition: old
 *   PLACE Rafi's kitchen = kitchen, home: Rafi, size: small, wallColor: blue
 *
 *   PART 1 (suspense_mystery)
 *   SCENE Rafi's kitchen, night
 *   [title: The Lost Phone]
 *   RAFI (angry, closeup, slow_push_in): Where is my phone?
 *   [Mina: walk_through_door, shocked | side_angle_doorway, door_creak]
 *   NARRATOR: Nobody knew.
 *
 * Words in brackets may be any names from the catalog, in any order. In a stage direction,
 * `|` separates what a character does from everything else. A sound in braces inside a line,
 * "Where is my {phone_ring} phone?", is heard with the word behind it.
 */
export function parseScript(text) {
  const episode = { title: '', cast: {}, parts: [] };
  let part = null;
  let scene = null;
  const names = new Map(); // Names as written, in lower case, to cast ids.
  const fail = (line, message) => {
    throw new Error(`Script line ${line}: ${message}`);
  };
  const addPart = () => {
    part = { scenes: [] };
    episode.parts.push(part);
    scene = null;
  };
  const addScene = (settings) => {
    if (!part) addPart();
    scene = { actors: {}, beats: [], ...settings };
    part.scenes.push(scene);
  };
  const who = (name, line) => {
    const key = name.trim().toLowerCase();
    if (key === NARRATOR) return NARRATOR;
    if (names.has(key)) return names.get(key);
    if (!CATALOG.character.includes(key)) fail(line, `"${name.trim()}" is not in the CAST.`);
    episode.cast[key] = { character: key };
    names.set(key, key);
    return key;
  };

  /** Puts catalog names where they belong in a beat. `id` is the character they are about. */
  const direct = (beat, id, words, line) => {
    for (const word of words.map((item) => item.trim()).filter(Boolean)) {
      const setting = word.match(/^(\w+)\s*[:=]\s*(.+)$/);
      if (setting) {
        const [, key, value] = setting;
        if (key === 'title') beat.title = value;
        else if (['duration', 'at'].includes(key)) beat[key] = Number(value);
        else if (id && ['lookAt', 'spot', 'prop', 'target'].includes(key)) actorIn(beat, id)[key === 'spot' ? 'at' : key] = value;
        else fail(line, `"${key}" is not a setting.`);
        continue;
      }
      if (word === 'reveal') {
        beat.reveal = true;
        continue;
      }
      const is = (kind) => CATALOG[kind].includes(word);
      // `camera_shake` and the like are unique, so the first match is the only one.
      if (id && id !== NARRATOR && is('expression')) actorIn(beat, id).expression = word;
      else if (id && id !== NARRATOR && is('action')) actorIn(beat, id).action = word;
      else if (id && id !== NARRATOR && is('prop')) actorIn(beat, id).prop = word;
      else if (id && id !== NARRATOR && Object.hasOwn(SPOTS, word)) actorIn(beat, id).at = word;
      else if (is('shot')) beat.camera = { ...beat.camera, shot: word };
      else if (is('move')) beat.camera = { ...beat.camera, move: word };
      else if (is('transition')) beat.transition = word;
      else if (is('filter')) beat.filters = [...(beat.filters ?? []), word];
      else if (is('mood')) beat.mood = word;
      else if (is('sfx')) beat.sfx = [...(beat.sfx ?? []), word];
      else if (is('vfx')) beat.vfx = [...(beat.vfx ?? []), { type: word, ...(id && id !== NARRATOR && { on: id }) }];
      else if (is('vehicle')) beat.vehicles = [...(beat.vehicles ?? []), { type: word, ...(id && id !== NARRATOR && { driver: id }) }];
      else fail(line, `"${word}" is not in the catalog.`);
    }
    return beat;
  };
  const actorIn = (beat, id) => {
    beat.actors ??= {};
    beat.actors[id] ??= {};
    return beat.actors[id];
  };

  text.split(/\r?\n/).forEach((raw, index) => {
    const line = index + 1;
    const content = raw.trim();
    if (!content || content.startsWith('#')) return;

    const header = content.match(/^(TITLE|SEED|FORMAT|HERO|PACE|DESIGNS|VOICE_SPEED|AUTO_TRIM_SILENCE|CAST)\s*:\s*(.+)$/);
    if (header) {
      const [, key, value] = header;
      if (key === 'VOICE_SPEED') episode.voiceSpeed = Number(value);
      else if (key === 'AUTO_TRIM_SILENCE') {
        if (!['true', 'false'].includes(value.trim())) fail(line, 'AUTO_TRIM_SILENCE must be true or false.');
        episode.autoTrimSilence = value.trim() === 'true';
      } else if (key !== 'CAST') episode[key.toLowerCase()] = value.trim();
      else for (const entry of value.split(',')) {
        const [name, character] = entry.split('=').map((item) => item.trim());
        if (!character) fail(line, 'Write the cast as "Rafi = friend_blue, Mina = mom".');
        episode.cast[name] = { character };
        names.set(name.toLowerCase(), name);
      }
      return;
    }
    const described = content.match(/^(PLACE|HOME)\s+([^=]+?)\s*=\s*(.+)$/);
    if (described) {
      const [, kind, name, words] = described;
      const details = {};
      for (const word of words.split(',').map((item) => item.trim()).filter(Boolean)) {
        const [, key, value] = word.match(/^(\w+)\s*:\s*(.+)$/) ?? [];
        if (key) details[key] = value;
        else if (kind === 'PLACE' && !details.location) details.location = word;
        else fail(line, `"${word}" is not a detail. Write for example "size: small".`);
      }
      (episode[kind === 'PLACE' ? 'places' : 'homes'] ??= {})[name] = details;
      return;
    }
    const partStart = content.match(/^PART\s+\d+\s*(?:\(([^)]*)\))?$/i);
    if (partStart) {
      addPart();
      const mood = partStart[1]?.trim();
      if (mood) part.mood = mood;
      return;
    }
    const sceneStart = content.match(/^SCENE\s+(.+)$/i);
    if (sceneStart) {
      const [place, ...words] = sceneStart[1].split(',').map((item) => item.trim());
      const named = Object.keys(episode.places ?? {}).some((name) => name.toLowerCase() === place.toLowerCase());
      const location = named ? place : findLocation(place);
      if (!location) fail(line, `unknown location "${place}". Use a PLACE of this script or one of: ${CATALOG.location.join(', ')}.`);
      const home = words.find((word) => /^home\s*:/i.test(word))?.replace(/^home\s*:\s*/i, '');
      const timeOfDay = words.find((word) => !/^home\s*:/i.test(word));
      addScene({ location, ...(home && { home }), ...(timeOfDay && { timeOfDay }) });
      return;
    }
    if (!scene) fail(line, 'Say where this happens first, such as "SCENE playground".');

    const direction = content.match(/^\[(.+)\]$/);
    if (direction) {
      const [first, ...rest] = direction[1].split('|');
      const actor = first.match(/^([^:=]+):(.*)$/);
      const beat = {};
      if (actor && names.has(actor[1].trim().toLowerCase())) direct(beat, who(actor[1], line), actor[2].split(','), line);
      else if (/^\s*title\s*[:=]/.test(first)) direct(beat, null, [first], line); // May contain commas.
      else direct(beat, null, first.split(','), line);
      rest.forEach((words) => direct(beat, null, words.split(','), line));
      scene.beats.push(beat);
      return;
    }
    const spoken = content.match(/^([^:()[\]]+?)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/);
    if (!spoken) fail(line, 'Expected "NAME (directions): words", a [stage direction], PART or SCENE.');
    const [, name, words = '', said] = spoken;
    const speaker = who(name, line);
    scene.beats.push(direct({ speaker, text: said.replace(/^["“](.*)["”]$/, '$1') }, speaker, words.split(','), line));
  });
  return episode;
}

/* ---------------------------------- Checks -------------------------------- */

/** What everybody in a scene may be told, by a scene or a beat. */
const ACTOR_KEYS = ['at', 'action', 'expression', 'lookAt', 'turn', 'prop', 'enter', 'exit', 'run', 'speed', 'pop', 'target', 'countdown'];
const BEAT_KEYS = [
  'speaker', 'to', 'text', 'duration', 'at', 'camera', 'actors', 'vehicles', 'door', 'sfx', 'vfx', 'transition', 'filters', 'mood',
  'title', 'bubble', 'subtitle', 'split', 'react', 'reveal',
];
const EPISODE_KEYS = ['title', 'seed', 'format', 'fps', 'subtitles', 'voiceSpeed', 'autoTrimSilence', 'pace', 'hero', 'music', 'cast', 'designs', 'homes', 'places', 'parts'];
const PART_KEYS = ['part', 'mood', 'voiceover', 'scenes'];
const MEMBER_KEYS = ['character', 'hair', 'hairColor', 'look', 'lids'];
const SCENE_KEYS = ['location', 'home', 'timeOfDay', 'wallColor', 'props', 'actors', 'beats'];
const SPLIT_KEYS = ['who', 'location', 'home', 'timeOfDay', 'action', 'expression', 'prop', 'countdown'];
const COUNTDOWN_KEYS = ['text', 'to', 'over', 'color', 'warning'];
/** What can count down: "4:32", or a number with its unit, such as "42 YEARS". */
const COUNT = /^(\d+:[0-5]\d|\d+(\s+\S.*)?)$/;

/**
 * Returns a complete copy of an episode, with every default filled in. Throws one error
 * that lists all mistakes, so that a storyboard can be fixed in one go.
 */
export function checkEpisode(source) {
  const episode = structuredClone(source);
  const problems = [];
  const report = (where, message) => problems.push(`${where}: ${message}`);
  const check = (where, kind, value) => {
    if (value == null || CATALOG[kind].includes(value)) return;
    report(where, `unknown ${kind} "${value}". Use one of: ${CATALOG[kind].join(', ')}`);
  };
  const placeNamed = (name) => Object.entries(episode.places ?? {}).find(([key]) => key.toLowerCase() === String(name).trim().toLowerCase());
  /**
   * The exact location that was asked for, or the one that a place of the story is at. Another
   * one is never used in its place. Also says what is known about its design, if it has one.
   */
  const locate = (where, holder) => {
    const [name, place] = placeNamed(holder.location) ?? [];
    const location = place ? place.location : findLocation(holder.location);
    if (place && holder.home != null && place.home != null && holder.home !== place.home) report(where, `"${name}" belongs to the home "${place.home}", not "${holder.home}"`);
    const home = holder.home ?? place?.home ?? '';
    delete holder.home;
    if (typeof home !== 'string') report(where, '"home" must be a name');
    if (place?.props) holder.props ??= place.props;
    if (location && CATALOG.location.includes(location)) holder.location = location;
    else if (holder.location == null) report(where, 'needs a "location"');
    else if (!place) check(where, 'location', holder.location);
    const { location: at, home: whose, props, ...details } = place ?? {};
    const outdoors = Boolean(LOCATION_FACTS[holder.location]?.outdoors);
    holder.design = episode.designs === 'fixed' ? null : { home, ...(name && { name }), ...detailsFor(episode.homes?.[home] ?? {}, holder.location, outdoors), ...details };
  };
  const checkKeys = (where, object, keys) => {
    for (const key of Object.keys(object)) if (!keys.includes(key)) report(where, `unknown setting "${key}". Use: ${keys.join(', ')}`);
  };

  checkKeys('episode', episode, EPISODE_KEYS);
  episode.title ||= 'Episode';
  episode.format ??= '16:9';
  episode.fps ??= 30;
  episode.subtitles ??= false; // The voice tells the story, without words over the picture.
  episode.pace ??= 'fast';
  if (!['fast', 'as_written'].includes(episode.pace)) report('episode', 'pace must be "fast" or "as_written"');
  episode.autoTrimSilence ??= true;
  episode.voiceSpeed ??= 1.1;
  episode.music = { volume: 0.35, ...episode.music };
  if (!episode.seed) report('episode', 'needs a "seed", such as "EP-2041": it keeps rooms, colors and music the same in every part');
  episode.seed = String(episode.seed);
  if (!Object.hasOwn(FORMATS, episode.format)) report('episode', `unknown format "${episode.format}". Use one of: ${Object.keys(FORMATS).join(', ')}`);
  if (!Number.isInteger(episode.fps) || episode.fps < 10 || episode.fps > 60) report('episode', 'fps must be a whole number from 10 to 60');

  if (typeof episode.autoTrimSilence !== 'boolean') report('episode', 'autoTrimSilence must be true or false');
  if (!(typeof episode.voiceSpeed === 'number' && episode.voiceSpeed >= 0.5 && episode.voiceSpeed <= 2)) report('episode', 'voiceSpeed must be a number from 0.5 to 2, such as 1.1');

  episode.cast ??= {};
  for (const [id, entry] of Object.entries(episode.cast)) {
    const member = typeof entry === 'string' ? { character: entry } : entry;
    episode.cast[id] = member;
    if ([NARRATOR, 'camera', 'door', 'vehicle'].includes(id)) report(`cast ${id}`, 'this name is reserved');
    checkKeys(`cast ${id}`, member, MEMBER_KEYS);
    if (member.lids != null && !['flat', 'normal'].includes(member.lids)) report(`cast ${id}`, '"lids" must be flat or normal');
    if (!member.character) report(`cast ${id}`, 'needs a "character"');
    check(`cast ${id}`, 'character', member.character);
    check(`cast ${id}`, 'hair', member.hair);
    for (const key of Object.keys(member.look ?? {})) check(`cast ${id}`, 'look', key);
  }

  // What the script says about homes and places.
  episode.designs ??= 'per_story';
  if (!['per_story', 'fixed'].includes(episode.designs)) report('episode', 'designs must be "per_story" or "fixed"');
  if (episode.designs === 'fixed' && (episode.homes || episode.places)) report('episode', 'homes and places need "designs": "per_story"');
  const checkDetails = (where, details, location) => {
    for (const [key, value] of Object.entries(details)) {
      const problem = detailProblem(key, value, location, Boolean(LOCATION_FACTS[location]?.outdoors));
      if (problem) report(where, problem);
    }
  };
  for (const [name, details] of Object.entries(episode.homes ?? {})) checkDetails(`home "${name}"`, details);
  for (const [name, place] of Object.entries(episode.places ?? {})) {
    const where = `place "${name}"`;
    const { location, home, props, ...details } = place;
    place.location = findLocation(location ?? name);
    if (!place.location) {
      if (location == null) report(where, 'needs a "location"');
      else check(where, 'location', location);
      continue;
    }
    if (findLocation(name) && findLocation(name) !== place.location) report(where, `is the name of another location, ${findLocation(name)}`);
    if (!LOCATION_FACTS[place.location]) report(where, `${place.location} has nothing to design`);
    if (home != null && typeof home !== 'string') report(where, '"home" must be a name');
    checkDetails(where, details, place.location);
  }
  const known = (where, id) => {
    if (!Object.hasOwn(episode.cast, id)) report(where, `"${id}" is not in the cast`);
  };
  // The main character: as told, else who wears the hero's green hoodie, else the first one.
  if (episode.hero != null) known('episode hero', episode.hero);
  else episode.hero = Object.keys(episode.cast).find((id) => episode.cast[id].character === 'hero') ?? Object.keys(episode.cast)[0] ?? null;
  const checkSpot = (where, at) => {
    const point = Array.isArray(at) && at.length === 2 && at.every(Number.isFinite);
    if (at != null && !point && !Object.hasOwn(SPOTS, at)) report(where, `unknown spot "${at}". Use [x, z] or one of: ${Object.keys(SPOTS).join(', ')}`);
  };

  /** The number above a head: "42 YEARS" or "4:32", or settings, or "none". */
  const checkCountdown = (where, holder) => {
    if (holder.countdown == null) return;
    if (typeof holder.countdown === 'string') holder.countdown = { text: holder.countdown };
    const { text, to, over, color, warning } = holder.countdown;
    checkKeys(`${where} countdown`, holder.countdown, COUNTDOWN_KEYS);
    if (text != null && text !== 'none' && !COUNT.test(text)) report(where, `countdown "${text}" must look like "4:32" or "42 YEARS", or be "none"`);
    if (to != null && !Number.isFinite(to)) report(where, 'countdown "to" must be the number it runs to');
    if (over != null && !(over > 0)) report(where, 'countdown "over" must be a number of seconds');
    if (color != null && !['gold', 'red'].includes(color)) report(where, 'countdown "color" must be gold or red');
    if (warning != null && ![true, false, 'bright'].includes(warning)) report(where, 'countdown "warning" must be true, false or "bright"');
  };

  const checkActor = (where, id, actor) => {
    checkCountdown(where, actor);
    known(where, id);
    checkKeys(where, actor, ACTOR_KEYS);
    check(where, 'action', actor.action);
    check(where, 'expression', actor.expression);
    check(where, 'prop', actor.prop === 'none' ? null : actor.prop);
    checkSpot(where, actor.at);
    if (actor.target != null) known(`${where} target`, actor.target);
    if (actor.target === id) report(where, '"target" must be somebody else');
    for (const key of ['enter', 'exit']) {
      if (actor[key] != null && !['door', 'left', 'right'].includes(actor[key])) report(where, `"${key}" must be door, left or right`);
    }
    if (typeof actor.lookAt === 'string' && !['camera', 'door', 'vehicle'].includes(actor.lookAt)) known(`${where} lookAt`, actor.lookAt);
  };

  if (!Array.isArray(episode.parts) || !episode.parts.length) report('episode', 'needs "parts"');
  listOf(episode.parts).forEach((part, p) => {
    part.part = p + 1;
    checkKeys(`part ${p + 1}`, part, PART_KEYS);
    check(`part ${p + 1}`, 'mood', part.mood);
    if (!part.scenes?.length) report(`part ${p + 1}`, 'needs "scenes"');
    listOf(part.scenes).forEach((scene, s) => {
      const place = `part ${p + 1}, scene ${s + 1}`;
      checkKeys(place, scene, SCENE_KEYS);
      locate(place, scene);
      scene.timeOfDay ??= 'day';
      scene.actors ??= {};
      check(place, 'timeOfDay', scene.timeOfDay);
      for (const [id, actor] of Object.entries(scene.actors)) checkActor(`${place}, ${id}`, id, actor);
      if (!scene.beats?.length) report(place, 'needs "beats"');
      listOf(scene.beats).forEach((beat, b) => {
        const where = `${place}, beat ${b + 1}`;
        checkKeys(where, beat, BEAT_KEYS);
        beat.actors ??= {};
        for (const [id, actor] of Object.entries(beat.actors)) checkActor(`${where}, ${id}`, id, actor);
        if (beat.speaker && beat.speaker !== NARRATOR) known(`${where} speaker`, beat.speaker);
        if (beat.to) known(`${where} to`, beat.to);
        for (const key of ['duration', 'at']) if (beat[key] != null && !(Number.isFinite(beat[key]) && beat[key] >= (key === 'at' ? 0 : 0.1))) report(where, `"${key}" must be a number of seconds`);

        if (beat.camera) checkKeys(`${where} camera`, beat.camera, ['shot', 'move', 'on', 'to', 'side', 'with', 'hold']);
        check(where, 'shot', beat.camera?.shot);
        check(where, 'move', beat.camera?.move);
        if (beat.camera?.on && beat.camera.on !== 'vehicle') known(`${where} camera on`, beat.camera.on);
        if (beat.camera?.to) known(`${where} camera to`, beat.camera.to);
        check(where, 'transition', beat.transition);
        check(where, 'mood', beat.mood);
        beat.filters = listOf(beat.filters);
        beat.filters.forEach((name) => check(where, 'filter', name));
        if (beat.sfx != null) beat.sfx = listOf(beat.sfx).map((cue) => ({ at: 0, ...(typeof cue === 'string' ? { name: cue } : cue) }));
        takeCues(beat);
        beat.sfx?.forEach((cue) => {
          checkKeys(`${where} sfx`, cue, ['name', 'at', 'gain', 'length', 'word', 'nth', 'before']);
          check(where, 'sfx', cue.name);
          if (!cue.name) report(where, 'a sound effect needs a "name"');
          if (!Number.isFinite(cue.at)) report(where, `"at" of ${cue.name} must be a number of seconds`);
          if (cue.word == null || cue.before != null) return;
          const found = findWord(beat.text, cue.word, cue.nth);
          if (found < 0) report(where, `the sound ${cue.name} waits for "${cue.word}"${cue.nth > 1 ? ` number ${cue.nth}` : ''}, which is not in the text "${beat.text ?? ''}"`);
          else cue.before = found;
        });
        beat.vfx = listOf(beat.vfx).map((cue) => ({ at: 0, ...(typeof cue === 'string' ? { type: cue } : cue) }));
        beat.vfx.forEach((cue) => {
          check(where, 'vfx', cue.type);
          if (cue.on) known(`${where} vfx`, cue.on);
        });
        beat.vehicles = listOf(beat.vehicles).map((item) => (typeof item === 'string' ? { type: item } : item));
        beat.vehicles.forEach((item) => {
          checkKeys(`${where} vehicle`, item, ['id', 'type', 'driver', 'color', 'from', 'to', 'direction', 'speed', 'brake']);
          check(where, 'vehicle', item.type);
          if (!item.type) report(where, 'a vehicle needs a "type"');
          if (item.driver) known(`${where} driver`, item.driver);
          if (!Object.hasOwn(ROADS, scene.location)) report(where, `vehicles can only drive in: ${Object.keys(ROADS).join(', ')}`);
        });
        if (Object.values(beat.actors).some(({ action }) => action === 'drive_forward') && !beat.vehicles.length) report(where, 'drive_forward needs "vehicles"');
        if (beat.door != null && !['open', 'close', 'slam'].includes(beat.door)) report(where, '"door" must be open, close or slam');
        if (beat.camera?.shot === 'split_screen' || beat.split) {
          if (beat.split?.length !== 2) report(where, 'split_screen needs "split": two of { who, location, timeOfDay }');
          listOf(beat.split).forEach((half) => {
            known(`${where} split`, half.who);
            checkKeys(`${where} split`, half, SPLIT_KEYS);
            checkCountdown(`${where} split`, half);
            locate(`${where} split`, half);
            check(`${where} split`, 'timeOfDay', half.timeOfDay);
          });
        }
        if (typeof beat.title === 'string') beat.title = { text: beat.title };
      });
    });
  });
  if (problems.length) throw new Error(`The episode has ${problems.length} problem(s):\n- ${problems.join('\n- ')}`);
  return episode;
}

/* ------------------------------ Sounds on words --------------------------- */

const wordsOf = (text) => (text ?? '').split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
const plain = (word) => word.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/**
 * Takes marks such as {phone_ring} out of a beat's text, and makes sounds of them that are
 * heard with the word behind the mark. `before` is how many words come first.
 */
function takeCues(beat) {
  if (!/\{\w+\}/.test(beat.text ?? '')) return;
  let text = '';
  const pieces = beat.text.split(/\{(\w+)\}/);
  pieces.forEach((piece, i) => {
    if (i % 2) (beat.sfx ??= []).push({ name: piece, at: 0, before: wordsOf(text).length });
    else text += piece;
  });
  beat.text = text.replace(/\s+/g, ' ').replace(/ ([,.!?।;:])/g, '$1').trim();
  for (const cue of beat.sfx) if (cue.before != null) cue.word = wordsOf(beat.text)[cue.before] ?? 'the end';
}

/** Which word of a text the `nth` "phone" or "my phone" is, or -1. "phone" also finds "phones". */
function findWord(text, wanted, nth = 1) {
  const words = wordsOf(text).map(plain);
  const parts = wordsOf(String(wanted)).map(plain);
  if (!parts.length) return -1;
  for (const same of [(a, b) => a === b, (a, b) => a.startsWith(b)]) {
    const found = words.flatMap((_, i) => (parts.every((part, j) => words[i + j] != null && same(words[i + j], part)) ? [i] : []));
    if (found[nth - 1] != null) return found[nth - 1];
  }
  return -1;
}

/**
 * When a beat's speaker gets to a word, in seconds of the video. `before` is how many words
 * come first, and `speech` is when somebody is heard, [from, to]. Nobody listens to the words
 * themselves: their lengths and the pauses between them tell where each one is.
 */
export function wordTime(beat, before, speech) {
  const words = wordsOf(beat.text);
  const weigh = (list) => list.reduce((sum, word) => sum + letterTime(word) + 0.04, 0);
  const heard = speech.map(([from, to]) => [Math.max(from, beat.start), Math.min(to, beat.end)]).filter(([from, to]) => to - from > 0.08);
  const ranges = heard.length ? heard : [[beat.start, Math.min(beat.end, beat.start + speakingTime(beat.text))]];
  // The phrases between commas and full stops, and the first word of each.
  const firsts = words.flatMap((_, i) => (!i || /[.!?।…,;:—]["'”’)]*$/.test(words[i - 1]) ? [i] : []));
  const at = (list, ahead, all) => {
    let left = all ? (ahead / all) * list.reduce((sum, [from, to]) => sum + to - from, 0) : 0;
    for (const [from, to] of list) {
      if (left < to - from - 1e-6) return from + left;
      left -= to - from;
    }
    return list.at(-1)[1];
  };
  if (firsts.length === ranges.length) { // Every phrase is one stretch of the voice.
    const phrase = Math.max(0, firsts.findLastIndex((first) => first <= before));
    const own = words.slice(firsts[phrase], firsts[phrase + 1]);
    return at([ranges[phrase]], weigh(words.slice(firsts[phrase], before)), weigh(own));
  }
  const guess = at(ranges, weigh(words.slice(0, before)), weigh(words));
  if (!firsts.includes(before)) return guess;
  // A phrase starts right after a pause.
  const onset = ranges.map(([from]) => from).sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0];
  return Math.abs(onset - guess) < 0.5 ? onset : guess;
}

/* ---------------------------------- Timing -------------------------------- */

/** The time the letters of a text take. Bangla vowel signs count half. */
const letterTime = (text) => ((text.match(/[\p{L}\p{N}]/gu) ?? []).length + (text.match(/\p{M}/gu) ?? []).length * 0.5) * 0.08;

/** How long it takes to say something, in seconds. Used in proportion to a recording. */
export function speakingTime(text = '') {
  const pauses = (text.match(/[.!?।…,;—]/g) ?? []).length;
  return Math.max(0.7, letterTime(text) + pauses * 0.18 + 0.2);
}

/** The natural length of a beat. `fixed` ones keep it when the rest is stretched. */
function lengthOf(beat) {
  if (beat.duration != null) return { length: beat.duration, fixed: true };
  if (beat.text) return { length: speakingTime(beat.text), fixed: false };
  return { length: beat.title ? 2 : 1.6, fixed: false };
}

/**
 * Where beats start, in seconds from the start of their recording. They fill `total`
 * exactly. A beat's own `at` is kept, and the others move to the nearest pause in the
 * voice, one of `speech` [from, to].
 */
function placeBeats(beats, total, speech) {
  const natural = beats.map(lengthOf);
  if (total == null) {
    const starts = [0];
    natural.forEach(({ length }, i) => starts.push(Math.max(starts[i] + length, beats[i + 1]?.at ?? 0)));
    return starts;
  }
  const starts = beats.map((beat, i) => (i === 0 ? 0 : beat.at ?? null));
  starts.push(total);
  let from = 0;
  for (let to = 1; to < starts.length; to += 1) {
    if (starts[to] == null) continue;
    const room = starts[to] - starts[from];
    if (room < 0.1 * (to - from)) {
      throw new Error(`Beat "${beats[from].text ?? `number ${from + 1}`}" has no time. Check its "at" and the next one. autoTrimSilence shortens long pauses, so a silent beat cannot fill one: put it under a line, or turn autoTrimSilence off.`);
    }
    const section = natural.slice(from, to);
    const fixed = section.reduce((sum, item) => sum + (item.fixed ? item.length : 0), 0);
    const free = section.reduce((sum, item) => sum + (item.fixed ? 0 : item.length), 0);
    // Fixed lengths only give way when they leave too little for the rest.
    const keep = free > 0 && room - fixed > free * 0.35;
    const stretch = keep ? (room - fixed) / free : room / (fixed + free);
    for (let i = from; i < to - 1; i += 1) starts[i + 1] = starts[i] + section[i - from].length * (section[i - from].fixed && keep ? 1 : stretch);
    from = to;
  }

  // A new line starts where the voice does, right after a pause.
  const onsets = speech.slice(1).map(([start]) => start - 0.06);
  for (let i = 1; i < beats.length; i += 1) {
    if (beats[i].at != null || natural[i - 1].fixed || natural[i].fixed) continue;
    const reach = 0.4 * Math.min(starts[i] - starts[i - 1], starts[i + 1] - starts[i]);
    const nearest = onsets.reduce((best, at) => (Math.abs(at - starts[i]) < Math.abs(best - starts[i]) ? at : best), Infinity);
    if (Math.abs(nearest - starts[i]) <= reach) starts[i] = nearest;
  }
  return starts;
}

/**
 * Puts REVEAL_PAUSE seconds before each beat with `reveal`, less what the voice already
 * leaves there. Changes `starts`, and returns the [time, length] of each pause in the recording.
 */
function makeRoom(beats, starts, recording) {
  const waits = [];
  let moved = 0;
  beats.forEach((beat, i) => {
    if (beat.reveal && i) {
      const at = starts[i];
      // The gap between two words that the beat starts in, or the closest one to it.
      const gaps = (recording?.speech ?? []).slice(1).map(([next], g) => [recording.speech[g][1], next]);
      const gap = gaps.map(([from, to]) => ({ from, to, off: Math.max(from - at, at - to, 0) })).sort((a, b) => a.off - b.off)[0];
      const close = gap && gap.off < 0.25 ? gap : null;
      const wait = Math.max(0, REVEAL_PAUSE - (close ? Math.min(REVEAL_PAUSE, close.to - close.from) : 0));
      if (wait > 0.02) {
        waits.push([close ? (close.from + close.to) / 2 : at, wait]);
        moved += wait;
      }
    }
    starts[i] += moved;
  });
  starts[beats.length] += moved;
  return waits;
}

/** A recording in pieces, with its `waits` between them. */
function spread(recording, waits, at) {
  const ends = [...waits.map(([time]) => time), recording.duration];
  const rate = recording.samples ? recording.samples.length / recording.duration : 0;
  let waited = 0;
  return ends.map((to, i) => {
    const from = i ? ends[i - 1] : 0;
    if (i) waited += waits[i - 1][1];
    return {
      ...recording, at: at + from + waited, duration: to - from, piece: i,
      speech: recording.speech.map((range) => range.map((time) => Math.min(to, Math.max(from, time)) - from)).filter(([start, end]) => end > start),
      ...(recording.samples && { samples: recording.samples.subarray(Math.round(from * rate), Math.round(to * rate)) }),
      ...(recording.lips && { lips: (time) => recording.lips(time + from) }),
    };
  });
}

/**
 * Gives every beat its `start` and `end` in the finished video, in seconds and on whole
 * frames. `recordings` are the voiceovers in order, [{ parts: [1, 2], duration, speech }]:
 * the parts of each are made exactly as long as it is. A beat's `at` is a time in the uploaded
 * file, and the recording's timeOf() tells where trimming and speeding up have moved it. Parts without one follow the pace
 * of their text.
 *
 * Returns { episode, parts: [{ part, from, to }], voices: [{ at }], frames, duration },
 * with `from` and `to` in frames.
 */
export function timeEpisode(checked, recordings = []) {
  const episode = structuredClone(checked);
  const { fps } = episode;
  const parts = [];
  const voices = [];
  let frame = 0;
  for (let p = 0; p < episode.parts.length;) {
    const recording = recordings.find((item) => item.parts.includes(p + 1)) ?? null;
    const group = recording ? episode.parts.filter(({ part }) => recording.parts.includes(part)) : [episode.parts[p]];
    const beats = group.flatMap((part) => part.scenes.flatMap((scene) => scene.beats));
    const starts = placeBeats(
      recording?.timeOf ? beats.map((beat) => (beat.at == null ? beat : { ...beat, at: recording.timeOf(beat.at) })) : beats,
      recording?.duration, recording?.speech ?? [],
    );
    // Reveals wait for a moment of silence, which is cut into the recording.
    const waits = makeRoom(beats, starts, recording);
    const first = frame;
    // Rounded up at the end, so that the last syllable is never cut off.
    const marks = starts.map((at, i) => first + (i === starts.length - 1 ? Math.ceil(at * fps - 1e-6) : Math.round(at * fps)));
    beats.forEach((beat, i) => {
      if (marks[i + 1] <= marks[i]) throw new Error(`Beat "${beat.text ?? i + 1}" is shorter than a frame. Check its "at" and "duration".`);
      [beat.start, beat.end] = [marks[i] / fps, marks[i + 1] / fps];
    });
    if (recording) voices.push(...spread(recording, waits, first / fps));
    for (const part of group) {
      const own = part.scenes.flatMap((scene) => scene.beats);
      parts.push({ part: part.part, from: Math.round(own[0].start * fps), to: Math.round(own.at(-1).end * fps) });
    }
    frame = marks.at(-1);
    p += group.length;
  }
  return { episode, parts, voices, frames: frame, duration: frame / fps };
}
