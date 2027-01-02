#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mixSoundtrack, SAMPLE_RATE } from '../src/audio/soundEngine.js';
import { chooseDesigns, DETAILS } from '../src/scenes/design.js';
import { designFacts } from '../src/scenes/locations.js';
import { checkEpisode, FORMATS, parseScript, timeEpisode } from '../src/story/scriptParser.js';
import { createStateFile } from './episodeState.mjs';
import { directEpisode } from '../src/story/storyDirector.js';
import { matchVoiceovers, noiseWarning, prepareVoice } from '../src/story/voiceover.js';

/*
 * Films an episode without a screen. Run it from anywhere:
 *
 *   npm run episode -- --plan       checks the storyboard and prints its timing
 *   npm run episode -- --part 1     films one part, to episodes/output/part_1.mp4
 *   npm run episode -- --preview 1  one part in 720p, with its numbered contact sheet
 *   npm run episode -- --approve 1  locks a part once the user has said yes to its preview
 *   npm run episode -- --status     what is done and what comes next, from episodes/state.json
 *   npm run episode -- --final      films what is missing and assembles final_episode.mp4
 *   npm run episode -- --sheet      draws every shot small into one picture, sheet.png
 *                                   With --part 1: the start, middle and end of its shots
 *
 * --episode <file>  another storyboard than episodes/episode.json (or episodes/script.txt)
 * --draft           half the size and 15 frames a second, in episodes/output/draft
 * --note <text>     with --preview or --approve: remembers a correction to that part
 * --skip-approval   lets --final run although not every part is approved
 * --force           films parts again that are up to date
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EPISODES = path.join(ROOT, 'episodes');
const AUDIO = /\.(mp3|m4a|wav)$/i;

function readOptions(args) {
  const options = { part: null, preview: null, approve: null, note: null, status: false, 'skip-approval': false, final: false, plan: false, sheet: false, draft: false, force: false, episode: null };
  for (let i = 0; i < args.length; i += 1) {
    const name = args[i].replace(/^--/, '');
    if (['part', 'preview', 'approve'].includes(name)) options[name] = Number(args[(i += 1)]);
    else if (name === 'note') options.note = args[(i += 1)];
    else if (name === 'episode') options.episode = args[(i += 1)];
    else if (typeof options[name] === 'boolean') options[name] = true;
    else throw new Error(`Unknown option "${args[i]}". Use --plan, --sheet, --preview <number>, --approve <number>, --status, --part <number>, --final, --episode <file>, --note <text>, --skip-approval, --draft or --force.`);
  }
  if ([options.part, options.preview, options.approve].every((part) => part === null) && !['final', 'plan', 'sheet', 'status'].some((name) => options[name])) {
    throw new Error('Choose --plan, --sheet, --preview <number>, --approve <number>, --status, --part <number> or --final.');
  }
  return options;
}

/* ---------------------------------- FFmpeg -------------------------------- */

/** Starts ffmpeg. `done` resolves with its output, and rejects with its own error message. */
function ffmpeg(args, { report = false } = {}) {
  const child = spawn('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', report ? 'info' : 'error', '-y', ...args]);
  const output = [];
  let message = '';
  child.stdout.on('data', (data) => output.push(data));
  child.stderr.on('data', (data) => (message += data));
  child.stdin.on('error', () => {}); // The exit code tells why it stopped reading.
  const done = new Promise((resolve, reject) => {
    child.on('error', (error) => reject(new Error(error.code === 'ENOENT' ? 'ffmpeg is not installed.' : error.message)));
    child.on('close', (code) => (code ? reject(new Error(`ffmpeg failed: ${message.trim()}`)) : resolve(report ? message : Buffer.concat(output))));
  });
  done.catch(() => {}); // Whoever waits for it still gets the error.
  return { child, done };
}

const RAW_SOUND = ['-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le'];

/** Runs sound through ffmpeg and returns its samples. `input` goes to ffmpeg's pipe:0. */
async function readSound(args, input) {
  const { child, done } = ffmpeg([...args, ...RAW_SOUND, 'pipe:1']);
  child.stdin.end(input);
  const bytes = await done;
  const samples = new Float32Array(Math.floor(bytes.length / 4));
  Buffer.from(samples.buffer).set(bytes.subarray(0, samples.length * 4));
  return samples;
}

const decode = (file) => readSound(['-i', file, '-vn']);

/** Makes a voice faster or slower at the same pitch. */
const changeTempo = (samples, speed) => readSound(
  [...RAW_SOUND, '-i', 'pipe:0', '-af', `atempo=${speed}`],
  Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength),
);

/** Writes both channels from `from` to `to` seconds as a 16-bit WAV file. */
async function writeWav(file, [left, right], from, to) {
  const first = Math.round(from * SAMPLE_RATE);
  const count = Math.round(to * SAMPLE_RATE) - first;
  const data = Buffer.alloc(44 + count * 4);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + count * 4, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(2, 22);
  data.writeUInt32LE(SAMPLE_RATE, 24);
  data.writeUInt32LE(SAMPLE_RATE * 4, 28);
  data.writeUInt16LE(4, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(count * 4, 40);
  const level = (value = 0) => Math.round(Math.max(-1, Math.min(1, value)) * 32767);
  for (let i = 0; i < count; i += 1) {
    data.writeInt16LE(level(left[first + i]), 44 + i * 4);
    data.writeInt16LE(level(right[first + i]), 46 + i * 4);
  }
  await writeFile(file, data);
}

const LOUDNESS = -14; // LUFS, what video sites play at.
const PEAK = -1; // dB

/** Loudness of a sound file, in LUFS, and its highest peak in dB. */
async function measure(file) {
  const { child, done } = ffmpeg(['-i', file, '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { report: true });
  child.stdin.end();
  const text = await done;
  const last = (pattern) => Number([...text.matchAll(pattern)].at(-1)?.[1] ?? NaN);
  return { loudness: last(/I:\s+(-?[\d.]+|-inf) LUFS/g), peak: last(/Peak:\s+(-?[\d.]+|-inf) dBFS/g) };
}

/** Brings the soundtrack of the whole episode to LOUDNESS, with its peaks held below PEAK. */
async function master(channels, folder) {
  const [raw, loud] = ['mix.wav', 'master.wav'].map((name) => path.join(folder, name));
  const seconds = channels[0].length / SAMPLE_RATE;
  await writeWav(raw, channels, 0, seconds);
  let result = await measure(raw);
  if (!Number.isFinite(result.loudness)) return channels; // Silence stays silent.
  let gain = LOUDNESS - result.loudness;
  for (let i = 0; i < 4; i += 1) {
    const limit = 10 ** ((PEAK - 0.4) / 20);
    const { child, done } = ffmpeg(['-i', raw, '-af', `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=${limit.toFixed(3)}:level=disabled:attack=2:release=60,aresample=${SAMPLE_RATE}`, '-c:a', 'pcm_f32le', loud]);
    child.stdin.end();
    await done;
    result = await measure(loud);
    if (Math.abs(LOUDNESS - result.loudness) < 0.3) break;
    gain += LOUDNESS - result.loudness;
  }
  console.log(`Sound: ${result.loudness.toFixed(1)} LUFS, peak ${result.peak.toFixed(1)} dB`);
  const { child, done } = ffmpeg(['-i', loud, '-f', 'f32le', '-ac', '2', '-ar', String(SAMPLE_RATE), 'pipe:1']);
  child.stdin.end();
  const bytes = await done;
  const count = channels[0].length;
  const both = [new Float32Array(count), new Float32Array(count)];
  for (let i = 0; i < count && i * 8 + 8 <= bytes.length; i += 1) {
    both[0][i] = bytes.readFloatLE(i * 8);
    both[1][i] = bytes.readFloatLE(i * 8 + 4);
  }
  await Promise.all([raw, loud].map((file) => rm(file, { force: true })));
  return both;
}

/** Looks for black and frozen stretches in a finished video, and returns what it found. */
async function inspect(file) {
  const { child, done } = ffmpeg(['-i', file, '-an', '-vf', 'blackdetect=d=0.75:pix_th=0.05,freezedetect=n=-70dB:d=0.5', '-f', 'null', '-'], { report: true });
  child.stdin.end();
  const text = await done;
  return [
    ...[...text.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map(([, from, to]) => `black from ${from} to ${to} s`),
    ...[...text.matchAll(/freeze_start: ([\d.]+)/g)].map(([, from]) => `frozen from ${from} s`),
  ];
}

/* -------------------------------- Storyboard ------------------------------ */

async function readEpisode(chosen) {
  const candidates = chosen ? [path.resolve(chosen)] : ['episode.json', 'script.txt'].map((name) => path.join(EPISODES, name));
  const file = candidates.find(existsSync);
  if (!file) throw new Error(`No storyboard found. Write ${candidates.join(' or ')} first: see CLAUDE.md.`);
  const text = await readFile(file, 'utf8');
  return { file, episode: checkEpisode(file.endsWith('.json') ? JSON.parse(text) : parseScript(text)) };
}

async function listen({ parts, autoTrimSilence, voiceSpeed }) {
  const files = (await readdir(EPISODES)).filter((name) => AUDIO.test(name));
  return Promise.all(matchVoiceovers(files, parts).map(async ({ parts: own, files: names }) => {
    const pieces = await Promise.all(names.map((name) => decode(path.join(EPISODES, name))));
    const samples = new Float32Array(pieces.reduce((sum, { length }) => sum + length, 0));
    let at = 0;
    for (const piece of pieces) {
      samples.set(piece, at);
      at += piece.length;
    }
    return { parts: own, files: names, ...await prepareVoice(samples, SAMPLE_RATE, { autoTrimSilence, voiceSpeed, changeTempo }) };
  }));
}

/** The mouth in every frame of the video, or null without a voiceover. */
function readLips(voices, { fps, frames }) {
  if (!voices.length) return null;
  const mouth = { open: new Array(frames).fill(0), round: new Array(frames).fill(0) };
  for (const { at, duration, lips } of voices) {
    const first = Math.round(at * fps);
    for (let i = 0; i < Math.ceil(duration * fps) && first + i < frames; i += 1) {
      const { open, round } = lips(i / fps);
      mouth.open[first + i] = Number(open.toFixed(3));
      mouth.round[first + i] = Number(round.toFixed(3));
    }
  }
  return mouth;
}

function printPlan(timeline, voices) {
  for (const { parts, files, at, source, piece } of voices) {
    if (piece) continue; // The rest of a recording that pauses for a reveal.
    console.log(`\nVoiceover ${files.join(' + ')}: part ${parts.join(', ')}, ${source.duration.toFixed(2)} s, starts at ${at.toFixed(2)} s.`);
    console.log(`  Speech, in seconds of the uploaded recording, for "at": ${source.speech.map(([from, to]) => `${from.toFixed(2)}-${to.toFixed(2)}`).join('  ')}`);
  }
  for (const { part, from, to } of timeline.parts) {
    console.log(`\nPart ${part}: ${(from / timeline.fps).toFixed(2)} to ${(to / timeline.fps).toFixed(2)} s, ${to - from} frames`);
    for (const beat of timeline.beats.filter((item) => item.part === part)) {
      const sounds = timeline.sounds.filter(({ t }) => t >= beat.from && t < beat.to).map(({ name, word, t }) => (word ? `${name} on "${word}" at ${t.toFixed(2)}` : name));
      console.log(`  ${String(timeline.beats.indexOf(beat) + 1).padStart(4)}  ${beat.from.toFixed(2).padStart(7)}  ${(beat.to - beat.from).toFixed(2).padStart(5)} s  ${timeline.scenes[beat.scene].location}  ${beat.camera.shot} + ${beat.camera.move}  ${[
        beat.reveal && '(0.3 s of silence before)', beat.transition !== 'cut' && `<${beat.transition}>`,
        // A line that runs through several shots is printed once.
        beat.from === beat.span[0] ? [beat.speaker && `${beat.speaker}:`, beat.text && `"${beat.text}"`].filter(Boolean).join(' ') : '...', beat.title && `title "${beat.title.text}"`, sounds.length && `[${sounds.join(', ')}]`,
      ].filter(Boolean).join(' ')}`);
    }
  }
}

/**
 * Decides what every place of the story looks like, so that none repeats the one of another
 * story, and returns the entry for the record in episodes/designs.json. `save` writes it.
 */
async function lockDesigns(episode) {
  const file = path.join(EPISODES, 'designs.json');
  let record = {};
  try {
    record = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`${file} cannot be read: ${error.message}`);
  }
  const own = chooseDesigns(episode, record, designFacts);
  return {
    own,
    others: Object.keys(record).filter((seed) => seed !== episode.seed).length,
    async save() {
      if (!own || JSON.stringify(record[episode.seed]) === JSON.stringify(own)) return;
      await writeFile(`${file}.unfinished`, `${JSON.stringify({ ...record, [episode.seed]: own }, null, 1)}\n`);
      await rename(`${file}.unfinished`, file);
    },
  };
}

/** What every place looks like, and what of it the script decided. */
function printDesigns({ own, others }, { scenes, beats }) {
  if (!own) {
    console.log('\nPlaces: the fixed sets, the same as in every other story with "designs": "fixed".');
    return;
  }
  console.log(`\nPlaces, unlike those of ${others} other ${others === 1 ? 'story' : 'stories'} in episodes/designs.json:`);
  const all = [...scenes, ...beats.flatMap(({ split }) => split ?? [])];
  for (const [key, { location, signature }] of Object.entries(own.places)) {
    const scene = all.find(({ design, location: at }) => design && at === location && [design.home, design.name, at].filter(Boolean).join(' / ') === key);
    const told = [...Object.keys(DETAILS).filter((name) => scene?.design[name] != null).map((name) => `${name} ${scene.design[name]}`), ...(scene?.wallColor ? [`wallColor ${scene.wallColor}`] : [])];
    console.log(`  ${key}: ${signature.slice(0, 4).filter((word) => !['true', 'false'].includes(word)).join(', ')}. ${told.length ? `From the script: ${told.join(', ')}` : 'Nothing about it from the script'}`);
  }
}

/** Every shot where the storyboard left something open and the engine chose by itself. */
function printUnplanned({ beats }) {
  const shotsWith = (...kinds) => beats.flatMap(({ unplanned }, i) => (unplanned.some((kind) => kinds.includes(kind)) ? [i + 1] : []));
  const lists = [
    ['No camera at all', shotsWith('camera')], ['No camera shot', shotsWith('shot')], ['No camera move', shotsWith('move')],
    ['Nobody is told what to do', shotsWith('action')], ['Nobody is told what to feel', shotsWith('expression')],
    ['Extra cuts inside a long beat ("hold": true stops them)', shotsWith('cutaway')],
  ].filter(([, shots]) => shots.length);
  console.log('\nNot planned, so the engine chose by itself:');
  console.log(lists.length ? lists.map(([what, shots]) => `  ${what}: shot ${shots.join(', ')}`).join('\n') : '  Nothing. Every shot is planned.');
}

/** What keeps viewers watching, checked against the finished timing. Prints advice, stops nothing. */
function printReview({ beats, scenes, sounds, moods, silences, duration, hero, cast }, episode) {
  const advice = [];
  const shots = beats.map(({ from, to }) => to - from);
  const long = beats.flatMap(({ from, to }, i) => (to - from > 2.35 ? [i + 1] : []));
  console.log(`\nReview: ${beats.length} shots, ${(duration / beats.length).toFixed(2)} s on average, ${(shots.filter((length) => length >= 0.95 && length <= 2.35).length / shots.length * 100).toFixed(0)}% between 1.0 and 2.3 s`);
  if (long.length) advice.push(`Longer than 2.3 s: shot ${long.join(', ')}. Fine for entrances, orbits and titles, otherwise split the beat.`);
  const short = beats.flatMap(({ from, to }, i) => (to - from < 0.9 ? [i + 1] : []));
  if (short.length) advice.push(`Shorter than 0.9 s: shot ${short.join(', ')}.`);

  const [first] = beats;
  const there = first.split?.some(({ who }) => who === hero) || (scenes[first.scene].actors[hero]?.from <= 0 && (!first.camera.on || first.camera.on === hero || first.camera.shot === 'wide') && first.title?.style !== 'card' && !(first.title && !first.title.style));
  if (!there) advice.push(`"${hero}" is not clearly in the very first picture. Open on the main character, without a title card.`);
  if (!beats.some(({ from, text }) => from < 2.5 && text)) advice.push('Nobody speaks in the first 2.5 seconds: the contradiction that hooks viewers belongs there.');

  const moments = sounds.map(({ t }) => t).filter((t, i, all) => !i || t - all[i - 1] > 0.35);
  const rate = (moments.length / duration) * 60;
  const early = moments.filter((t) => t < 20).length;
  console.log(`  Sounds: ${moments.length} moments, ${rate.toFixed(1)} a minute, ${early} in the first 20 s. Silent pauses before reveals: ${silences.length}`);
  if (duration > 30 && (rate > 24 || rate < 8)) advice.push(`${rate.toFixed(0)} sounds a minute. Aim for 10 to 15, and up to 24 with reactions, each for something that is seen.`);
  if (early > 7) advice.push(`${early} sounds in the first 20 s. Keep 2 to 4, and up to 3 reactions.`);

  const [from, to] = [duration * 0.47, duration * 0.63];
  const turns = [...silences.map(([, t]) => t), ...moods.slice(1).map(({ t }) => t)].some((t) => t > from && t < to);
  if (duration > 30 && !turns) advice.push(`Nothing turns around ${(duration * 0.55).toFixed(0)} s (55%). Put the physical turn there, with "reveal": true or a new mood.`);
  if (duration > 30 && !silences.length) advice.push('No beat has "reveal": true. Mark the big reveals and punchlines.');
  if (episode.subtitles) advice.push('Subtitles are on. The look this engine aims for has none.');
  const unused = Object.keys(cast).filter((id) => !scenes.some(({ actors }) => actors[id]) && !beats.some(({ split }) => split?.some(({ who }) => who === id)));
  if (unused.length) advice.push(`Never seen: ${unused.join(', ')}.`);
  console.log(advice.length ? `  To look at:\n${advice.map((line) => `  - ${line}`).join('\n')}` : '  Nothing to improve.');
}

/* ---------------------------------- Filming ------------------------------- */

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

/** Builds the page and serves it on this machine only. */
async function serveApp() {
  const folder = path.join(EPISODES, 'output', '.app');
  const { build } = await import('vite');
  await build({ root: ROOT, logLevel: 'warn', build: { outDir: folder, emptyOutDir: true } });
  const server = createServer(async (request, response) => {
    const file = path.join(folder, path.normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname)));
    try {
      if (!file.startsWith(folder + path.sep)) throw new Error('Outside the page.');
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: `http://127.0.0.1:${server.address().port}/episode.html`,
    // The names carry a hash of what is in the files, so this changes with the engine.
    version: (await readdir(path.join(folder, 'assets'))).sort().join(),
    close: () => server.close(),
  };
}

async function openBrowser() {
  const require = createRequire(import.meta.url);
  let chromium;
  for (const name of ['playwright', 'playwright-core', '@playwright/test']) {
    try {
      ({ chromium } = require(name));
      break;
    } catch {
      // Try the next one.
    }
  }
  if (!chromium) throw new Error('Playwright is not installed here. Claude Code on the web has it. Elsewhere, run: npm install --no-save playwright && npx playwright install chromium');
  return chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb'],
  });
}

/** Everything that decides what a part looks like. If this is the same, so is the video. */
function fingerprint({ timeline, mouth, size, version }, { part, from, to }) {
  const beats = timeline.beats.filter((beat) => beat.part === part);
  const next = timeline.beats[timeline.beats.indexOf(beats.at(-1)) + 1];
  return createHash('sha256').update(JSON.stringify({
    version, size, from, to, beats, next: next?.transition, scenes: timeline.scenes.filter((scene) => scene.part === part),
    cast: timeline.cast, seed: timeline.seed, fps: timeline.fps,
    windows: timeline.windows.filter(([start]) => start * timeline.fps < to),
    shakes: timeline.shakes.filter(({ t }) => t * timeline.fps > from - timeline.fps && t * timeline.fps < to),
    mouth: mouth && [mouth.open.slice(from, to), mouth.round.slice(from, to)],
  })).digest('hex');
}

/** Films frames `from` to `to` into a video without sound. */
async function film(pages, { from, to, part }, fps, file, { quick = false } = {}) {
  const { child, done } = ffmpeg([
    '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
    // JPEGs and videos store colors differently.
    '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', quick ? 'veryfast' : 'medium', '-crf', quick ? '23' : '18', '-g', String(fps * 2), '-video_track_timescale', '90000', '-an', file,
  ]);
  const started = Date.now();
  let reported = 0;
  let next = from; // To be drawn.
  let written = from; // To be sent to ffmpeg, strictly in order.
  let sending = Promise.resolve();
  const waiting = new Map();
  const send = async () => {
    while (waiting.has(written)) {
      const image = waiting.get(written);
      waiting.delete(written);
      written += 1;
      if (!child.stdin.write(image)) await Promise.race([once(child.stdin, 'drain'), done]);
      const count = written - from;
      const share = count / (to - from);
      if (share >= reported + 0.1 || count === 20) {
        reported = Math.max(reported, Math.floor(share * 10) / 10);
        console.log(`Part ${part}: frame ${count} of ${to - from}, about ${(((Date.now() - started) / 60000 / count) * (to - written)).toFixed(1)} min left`);
      }
    }
  };
  // A frame depends on nothing but its time, so each browser takes whichever is next.
  await Promise.all(pages.map(async (page) => {
    while (next < to && child.exitCode === null) {
      const frame = next;
      next += 1;
      const image = await page.evaluate((time) => window.captureFrame(time), frame / fps);
      waiting.set(frame, Buffer.from(image, 'base64'));
      sending = sending.then(send);
      await sending;
    }
  }));
  child.stdin.end();
  await done;
}

/** The start, middle and end of every shot, or only its middle when there are many. */
function shotsOf({ beats, scenes, fps }, part = null) {
  const spots = part === null && beats.length > 24 ? [0.5] : [0.04, 0.5, 0.96];
  return beats.flatMap(({ from, to, scene, camera, split, part: own }, i) => (part !== null && own !== part ? [] : spots).map((share) => {
    const time = Math.min(from + (to - from) * share, to - 1 / fps);
    const place = split ? split.map(({ location }) => location).join(' + ') : scenes[scene].location;
    return { time, label: `${i + 1}  ${time.toFixed(1)}s  ${place}, ${scenes[scene].timeOfDay}  ${camera.shot} + ${camera.move}` };
  }));
}

const ON_A_SHEET = 90; // 30 shots with three pictures each. More go on another sheet.

/** Draws contact sheets and returns their files. */
async function drawSheets(page, shots, file) {
  const files = [];
  for (let i = 0; i < shots.length; i += ON_A_SHEET) {
    const target = shots.length > ON_A_SHEET ? file.replace(/\.png$/, `_${i / ON_A_SHEET + 1}.png`) : file;
    const picture = await page.evaluate((list) => window.captureSheet(list), shots.slice(i, i + ON_A_SHEET));
    await writeFile(target, Buffer.from(picture, 'base64'));
    files.push(target);
    console.log(`Saved ${path.relative(process.cwd(), target)}: ${Math.min(ON_A_SHEET, shots.length - i)} pictures`);
  }
  return files;
}

const joinSound = async (videoArgs, wav, file) => {
  const unfinished = file.replace(/\.mp4$/, '.unfinished.mp4');
  const { child, done } = ffmpeg([...videoArgs, '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', unfinished]);
  child.stdin.end();
  await done;
  await rename(unfinished, file);
};

async function main() {
  const options = readOptions(process.argv.slice(2));
  const previewing = options.preview !== null;
  const output = path.join(EPISODES, 'output', ...(previewing ? ['preview'] : options.draft ? ['draft'] : []));
  const work = path.join(output, '.parts');
  await mkdir(work, { recursive: true });

  const { file, episode } = await readEpisode(options.episode);
  if (options.draft && !previewing) episode.fps = 15;
  const size = FORMATS[episode.format].map((length) => (options.sheet ? length / 3 : previewing ? (length * 2) / 3 : options.draft ? length / 2 : length));
  const only = options.part ?? options.preview ?? options.approve;
  if (only !== null && !episode.parts[only - 1]) throw new Error(`There is no part ${only}: the episode has ${episode.parts.length}.`);

  const designs = await lockDesigns(episode); // Before the state: a part's approval counts for its design too.
  const recordings = await listen(episode);
  const state = await createStateFile(path.join(EPISODES, 'state.json'), { episode, recordings, storyboard: path.relative(ROOT, file) });
  if (options.status) {
    state.print();
    return;
  }
  if (options.approve !== null) {
    await state.approve(options.approve, options.note);
    state.print();
    return;
  }
  if (options.final && !options.draft && !options['skip-approval']) state.requireApproval();

  const timed = timeEpisode(episode, recordings);
  const timeline = directEpisode(timed);
  const { voices } = timed;
  console.log(`${path.relative(process.cwd(), file)}: "${episode.title}", seed ${episode.seed}, ${episode.parts.length} part(s), ${timeline.duration.toFixed(2)} s at ${size.join('x')}`);
  const silent = episode.parts.filter(({ part }) => !voices.some(({ parts }) => parts.includes(part))).map(({ part }) => part);
  if (silent.length) console.warn(`Warning: no voiceover for part ${silent.join(', ')}. Its timing follows the text. Put the recording in episodes/, such as part${silent[0]}.mp3.`);
  // Said again at the end of the plan, where it cannot be missed.
  const noisy = recordings.map(noiseWarning).filter(Boolean);
  for (const warning of noisy) console.warn(`\n!!! ${warning}`);
  if (options.plan) {
    printPlan(timeline, voices);
    printDesigns(designs, timeline);
    printUnplanned(timeline);
    printReview(timeline, episode);
    for (const warning of noisy) console.warn(`\n!!! ${warning}`);
    return;
  }
  // From the first pictures on, this story keeps its designs. Test sheets and drafts leave no trace.
  if (!options.draft && !(options.sheet && options.episode)) await designs.save();

  const mouth = readLips(voices, timeline);
  const app = await serveApp();
  const browsers = [];
  const pages = [];
  try {
    const openPage = async () => {
      const browser = await openBrowser();
      browsers.push(browser);
      const page = await browser.newPage();
      page.on('pageerror', (error) => console.error(`Page: ${error.message}`));
      page.on('console', (message) => message.type() === 'error' && console.error(`Page: ${message.text()}`));
      await page.goto(app.url);
      await page.waitForFunction(() => window.loadEpisode);
      await page.evaluate((setup) => window.loadEpisode(setup), { timeline, mouth, width: size[0], height: size[1] });
      pages.push(page);
    };
    const closeAll = () => Promise.all(browsers.splice(0).map((browser) => browser.close()));
    /** Drawing keeps about one core busy, and ffmpeg needs some too. */
    const openAll = () => Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 1)) - pages.length }, openPage));

    if (options.sheet) {
      await openPage();
      await drawSheets(pages[0], shotsOf(timeline, options.part), path.join(output, options.part === null ? 'sheet.png' : `part_${options.part}_sheet.png`));
      return;
    }

    const wanted = timeline.parts.filter(({ part }) => options.final || part === only);
    const pictureOf = ({ part }) => path.join(work, `part_${part}.mp4`);
    for (const range of wanted) {
      const mark = pictureOf(range).replace(/\.mp4$/, '.sha256');
      const print = fingerprint({ timeline, mouth, size, version: app.version }, range);
      const ready = existsSync(pictureOf(range)) && existsSync(mark) && (await readFile(mark, 'utf8')) === print;
      if (ready && !options.force) {
        console.log(`Part ${range.part} is up to date.`);
        continue;
      }
      await openAll();
      const unfinished = path.join(work, `part_${range.part}.unfinished.mp4`);
      await rm(mark, { force: true });
      await film(pages, range, timeline.fps, unfinished, { quick: previewing });
      await rename(unfinished, pictureOf(range));
      await writeFile(mark, print);
    }
    let sheets = [];
    if (previewing) {
      if (!pages.length) await openPage();
      sheets = await drawSheets(pages[0], shotsOf(timeline, only), path.join(output, `part_${only}_sheet.png`));
    }
    await closeAll();

    // One soundtrack for the whole episode, so the music runs on from part to part.
    const channels = await master(mixSoundtrack({
      duration: timeline.duration, seed: timeline.seed, moods: timeline.moods, effects: timeline.sounds,
      voices, speech: voices.flatMap(({ at, speech }) => speech.map(([from, to]) => [at + from, at + to])),
      musicVolume: episode.music.volume, silences: timeline.silences,
    }), work);
    const wav = path.join(work, 'sound.wav');
    for (const range of wanted) {
      await writeWav(wav, channels, range.from / timeline.fps, range.to / timeline.fps);
      const target = path.join(output, `part_${range.part}.mp4`);
      await joinSound(['-i', pictureOf(range)], wav, target);
      console.log(`Saved ${path.relative(process.cwd(), target)}`);
      if (previewing) {
        await state.previewed(range.part, { video: target, sheets, seconds: (range.to - range.from) / timeline.fps, note: options.note });
        console.log(`Show the user the sheet and the preview, and wait. After a yes: npm run episode -- --approve ${range.part}`);
      } else if (!options.draft) await state.rendered(range.part);
    }
    if (options.final) {
      const list = path.join(work, 'parts.txt');
      await writeFile(list, timeline.parts.map((range) => `file '${path.basename(pictureOf(range))}'\n`).join(''));
      await writeWav(wav, channels, 0, timeline.duration);
      const target = path.join(output, 'final_episode.mp4');
      await joinSound(['-f', 'concat', '-safe', '0', '-i', list], wav, target);
      console.log(`Saved ${path.relative(process.cwd(), target)}: ${timeline.duration.toFixed(2)} s, ${timeline.parts.length} part(s), music from seed ${timeline.seed}`);
      const faults = await inspect(target);
      console.log(faults.length ? `Check these: ${faults.join('; ')}` : 'No black or frozen pictures.');
      if (!options.draft) await state.finished(target);
    }
    await rm(wav, { force: true });
  } finally {
    await Promise.all(browsers.map((browser) => browser.close()));
    app.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
