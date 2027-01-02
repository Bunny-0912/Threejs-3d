#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mixSoundtrack, SAMPLE_RATE } from '../src/audio/soundEngine.js';
import { checkEpisode, FORMATS, parseScript, timeEpisode } from '../src/story/scriptParser.js';
import { directEpisode } from '../src/story/storyDirector.js';
import { matchVoiceovers, prepareVoice } from '../src/story/voiceover.js';

/*
 * Films an episode without a screen. Run it from anywhere:
 *
 *   npm run episode -- --plan       checks the storyboard and prints its timing
 *   npm run episode -- --part 1     films one part, to episodes/output/part_1.mp4
 *   npm run episode -- --final      films what is missing and assembles final_episode.mp4
 *   npm run episode -- --sheet      draws every shot small into one picture, sheet.png
 *
 * --episode <file>  another storyboard than episodes/episode.json (or episodes/script.txt)
 * --draft           half the size and 15 frames a second, in episodes/output/draft
 * --force           films parts again that are up to date
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const EPISODES = path.join(ROOT, 'episodes');
const AUDIO = /\.(mp3|m4a|wav)$/i;

function readOptions(args) {
  const options = { part: null, final: false, plan: false, sheet: false, draft: false, force: false, episode: null };
  for (let i = 0; i < args.length; i += 1) {
    const name = args[i].replace(/^--/, '');
    if (name === 'part') options.part = Number(args[(i += 1)]);
    else if (name === 'episode') options.episode = args[(i += 1)];
    else if (typeof options[name] === 'boolean') options[name] = true;
    else throw new Error(`Unknown option "${args[i]}". Use --plan, --part <number>, --final, --sheet, --episode <file>, --draft or --force.`);
  }
  if (options.part === null && !options.final && !options.plan && !options.sheet) throw new Error('Choose --plan, --sheet, --part <number> or --final.');
  return options;
}

/* ---------------------------------- FFmpeg -------------------------------- */

/** Starts ffmpeg. `done` resolves with its output, and rejects with its own error message. */
function ffmpeg(args) {
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  const output = [];
  let message = '';
  child.stdout.on('data', (data) => output.push(data));
  child.stderr.on('data', (data) => (message += data));
  child.stdin.on('error', () => {}); // The exit code tells why it stopped reading.
  const done = new Promise((resolve, reject) => {
    child.on('error', (error) => reject(new Error(error.code === 'ENOENT' ? 'ffmpeg is not installed.' : error.message)));
    child.on('close', (code) => (code ? reject(new Error(`ffmpeg failed: ${message.trim()}`)) : resolve(Buffer.concat(output))));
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
  for (const { parts, files, at, duration, source } of voices) {
    console.log(`\nVoiceover ${files.join(' + ')}: part ${parts.join(', ')}, ${source.duration.toFixed(2)} s, now ${duration.toFixed(2)} s, starts at ${at.toFixed(2)} s.`);
    console.log(`  Speech, in seconds of the uploaded recording, for "at": ${source.speech.map(([from, to]) => `${from.toFixed(2)}-${to.toFixed(2)}`).join('  ')}`);
  }
  for (const { part, from, to } of timeline.parts) {
    console.log(`\nPart ${part}: ${(from / timeline.fps).toFixed(2)} to ${(to / timeline.fps).toFixed(2)} s, ${to - from} frames`);
    for (const beat of timeline.beats.filter((item) => item.part === part)) {
      const sounds = timeline.sounds.filter(({ t }) => t >= beat.from && t < beat.to).map(({ name }) => name);
      console.log(`  ${beat.from.toFixed(2).padStart(7)}  ${(beat.to - beat.from).toFixed(2).padStart(5)} s  ${timeline.scenes[beat.scene].location}  ${beat.camera.shot} + ${beat.camera.move}  ${[
        beat.transition !== 'cut' && `<${beat.transition}>`, beat.speaker && `${beat.speaker}:`, beat.text && `"${beat.text}"`, beat.title && `title "${beat.title.text}"`, sounds.length && `[${sounds.join(', ')}]`,
      ].filter(Boolean).join(' ')}`);
    }
  }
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
async function film(page, { from, to, part }, fps, file) {
  const { child, done } = ffmpeg([
    '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
    // JPEGs and videos store colors differently.
    '-vf', 'scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-g', String(fps * 2), '-video_track_timescale', '90000', '-an', file,
  ]);
  const started = Date.now();
  let reported = 0;
  for (let frame = from; frame < to; frame += 1) {
    const image = await page.evaluate((time) => window.captureFrame(time), frame / fps);
    if (child.exitCode !== null) break;
    if (!child.stdin.write(Buffer.from(image, 'base64'))) await Promise.race([once(child.stdin, 'drain'), done]);
    const share = (frame - from + 1) / (to - from);
    if (share >= reported + 0.1 || frame === from + 4) {
      reported = Math.max(reported, Math.floor(share * 10) / 10);
      const left = ((Date.now() - started) / 60000 / (frame - from + 1)) * (to - frame - 1);
      console.log(`Part ${part}: frame ${frame - from + 1} of ${to - from}, about ${left.toFixed(1)} min left`);
    }
  }
  child.stdin.end();
  await done;
}

/** The start, middle and end of every shot, or only its middle when there are many. */
function shotsOf({ beats, scenes, fps }) {
  const spots = beats.length > 24 ? [0.5] : [0.04, 0.5, 0.96];
  return beats.flatMap(({ from, to, scene, camera, split }, i) => spots.map((share) => {
    const time = Math.min(from + (to - from) * share, to - 1 / fps);
    const place = split ? split.map(({ location }) => location).join(' + ') : scenes[scene].location;
    return { time, label: `${i + 1}  ${time.toFixed(1)}s  ${place}, ${scenes[scene].timeOfDay}  ${camera.shot} + ${camera.move}` };
  }));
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
  const output = path.join(EPISODES, 'output', ...(options.draft ? ['draft'] : []));
  const work = path.join(output, '.parts');
  await mkdir(work, { recursive: true });

  const { file, episode } = await readEpisode(options.episode);
  if (options.draft) episode.fps = 15;
  const size = FORMATS[episode.format].map((length) => (options.sheet ? length / 3 : options.draft ? length / 2 : length));
  if (options.part !== null && !episode.parts[options.part - 1]) throw new Error(`There is no part ${options.part}: the episode has ${episode.parts.length}.`);

  const recordings = await listen(episode);
  const timed = timeEpisode(episode, recordings);
  const timeline = directEpisode(timed);
  const { voices } = timed;
  console.log(`${path.relative(process.cwd(), file)}: "${episode.title}", seed ${episode.seed}, ${episode.parts.length} part(s), ${timeline.duration.toFixed(2)} s at ${size.join('x')}`);
  const silent = episode.parts.filter(({ part }) => !voices.some(({ parts }) => parts.includes(part))).map(({ part }) => part);
  if (silent.length) console.warn(`Warning: no voiceover for part ${silent.join(', ')}. Its timing follows the text. Put the recording in episodes/, such as part${silent[0]}.mp3.`);
  if (options.plan) {
    printPlan(timeline, voices);
    return;
  }

  const mouth = readLips(voices, timeline);
  const app = await serveApp();
  let browser = null;
  let page = null;
  try {
    const openPage = async () => {
      browser = await openBrowser();
      page = await browser.newPage();
      page.on('pageerror', (error) => console.error(`Page: ${error.message}`));
      page.on('console', (message) => message.type() === 'error' && console.error(`Page: ${message.text()}`));
      await page.goto(app.url);
      await page.waitForFunction(() => window.loadEpisode);
      await page.evaluate((setup) => window.loadEpisode(setup), { timeline, mouth, width: size[0], height: size[1] });
    };

    if (options.sheet) {
      await openPage();
      const shots = shotsOf(timeline);
      const picture = await page.evaluate((list) => window.captureSheet(list), shots);
      const target = path.join(output, 'sheet.png');
      await writeFile(target, Buffer.from(picture, 'base64'));
      console.log(`Saved ${path.relative(process.cwd(), target)}: ${shots.length} pictures of ${timeline.beats.length} shots`);
      return;
    }

    const wanted = timeline.parts.filter(({ part }) => options.final || part === options.part);
    const pictureOf = ({ part }) => path.join(work, `part_${part}.mp4`);
    for (const range of wanted) {
      const mark = pictureOf(range).replace(/\.mp4$/, '.sha256');
      const print = fingerprint({ timeline, mouth, size, version: app.version }, range);
      const ready = existsSync(pictureOf(range)) && existsSync(mark) && (await readFile(mark, 'utf8')) === print;
      if (ready && !options.force) {
        console.log(`Part ${range.part} is up to date.`);
        continue;
      }
      if (!page) await openPage();
      const unfinished = path.join(work, `part_${range.part}.unfinished.mp4`);
      await rm(mark, { force: true });
      await film(page, range, timeline.fps, unfinished);
      await rename(unfinished, pictureOf(range));
      await writeFile(mark, print);
    }
    await browser?.close();
    browser = null;

    // One soundtrack for the whole episode, so the music runs on from part to part.
    const channels = mixSoundtrack({
      duration: timeline.duration, seed: timeline.seed, moods: timeline.moods, effects: timeline.sounds,
      voices, speech: voices.flatMap(({ at, speech }) => speech.map(([from, to]) => [at + from, at + to])),
      musicVolume: episode.music.volume,
    });
    const wav = path.join(work, 'sound.wav');
    for (const range of wanted) {
      await writeWav(wav, channels, range.from / timeline.fps, range.to / timeline.fps);
      const target = path.join(output, `part_${range.part}.mp4`);
      await joinSound(['-i', pictureOf(range)], wav, target);
      console.log(`Saved ${path.relative(process.cwd(), target)}`);
    }
    if (options.final) {
      const list = path.join(work, 'parts.txt');
      await writeFile(list, timeline.parts.map((range) => `file '${path.basename(pictureOf(range))}'\n`).join(''));
      await writeWav(wav, channels, 0, timeline.duration);
      const target = path.join(output, 'final_episode.mp4');
      await joinSound(['-f', 'concat', '-safe', '0', '-i', list], wav, target);
      console.log(`Saved ${path.relative(process.cwd(), target)}: ${timeline.duration.toFixed(2)} s, ${timeline.parts.length} part(s), music from seed ${timeline.seed}`);
    }
    await rm(wav, { force: true });
  } finally {
    await browser?.close();
    app.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
