import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

/*
 * Remembers how far each episode is, in episodes/state.json, so that a new session goes on
 * where the last one stopped. Episodes are told apart by their seed.
 *
 * A part is `previewed`, then `approved` by the user, and `rendered` once its final picture
 * is made. Each step keeps a fingerprint of the part: its storyboard, the cast and its
 * recording. When one of them changes, the part has to be previewed and approved again.
 */

const STEPS = ['new', 'previewed', 'approved', 'rendered'];

export async function createStateFile(file, { episode, recordings, storyboard }) {
  let all = {};
  try {
    all = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`${file} cannot be read: ${error.message}`);
  }
  const own = { title: episode.title, storyboard, parts: {}, ...all[episode.seed] };
  Object.assign(own, { title: episode.title, storyboard });
  const count = episode.parts.length;

  const printOf = (number) => {
    const voice = recordings.find(({ parts }) => parts.includes(number));
    const { cast, format, pace, subtitles, voiceSpeed, autoTrimSilence } = episode;
    return createHash('sha256').update(JSON.stringify({
      part: episode.parts[number - 1], cast, format, pace, subtitles, voiceSpeed, autoTrimSilence,
      voice: voice && createHash('sha256').update(Buffer.from(voice.samples.buffer, voice.samples.byteOffset, voice.samples.byteLength)).digest('hex'),
    })).digest('hex').slice(0, 16);
  };
  /** What is still true of a part: nothing, if it changed since. */
  const stepOf = (number) => {
    const part = own.parts[number];
    return part && part.print === printOf(number) ? part.step : 'new';
  };
  const numbers = Array.from({ length: count }, (_, i) => i + 1);
  const unapproved = () => numbers.filter((number) => STEPS.indexOf(stepOf(number)) < STEPS.indexOf('approved'));

  const save = async () => {
    await writeFile(`${file}.unfinished`, `${JSON.stringify({ ...all, [episode.seed]: own }, null, 2)}\n`);
    await rename(`${file}.unfinished`, file);
  };
  const update = async (number, changes, note) => {
    const before = own.parts[number] ?? {};
    own.parts[number] = { ...before, ...changes, corrections: [...(before.corrections ?? []), ...(note ? [note] : [])] };
    await save();
  };
  const nameOf = (target) => path.relative(path.dirname(file), target);

  return {
    /** Seeing an approved part again does not take its approval back. */
    previewed: (number, { video, sheets, seconds, note }) => update(number, {
      step: stepOf(number) === 'new' ? 'previewed' : stepOf(number), print: printOf(number),
      preview: nameOf(video), sheets: sheets.map(nameOf), seconds: Number(seconds.toFixed(2)),
    }, note),

    async approve(number, note) {
      const step = stepOf(number);
      if (step === 'new') throw new Error(`Part ${number} ${own.parts[number] ? 'has changed since its preview' : 'has no preview yet'}. Run: npm run episode -- --preview ${number}`);
      await update(number, { step: step === 'rendered' ? step : 'approved' }, note);
    },

    rendered: (number) => (stepOf(number) === 'approved' ? update(number, { step: 'rendered' }) : null),

    async finished(target) {
      own.final = nameOf(target);
      await save();
    },

    requireApproval() {
      const missing = unapproved();
      if (missing.length) throw new Error(`Not approved yet: part ${missing.join(', ')}. Preview each with --preview <number>, show it to the user and lock it with --approve <number>. --skip-approval renders anyway.`);
    },

    print() {
      console.log(`"${episode.title}", seed ${episode.seed}, ${storyboard}`);
      for (const number of numbers) {
        const part = own.parts[number];
        const changed = part && part.print !== printOf(number) ? ', changed since' : '';
        console.log(`  Part ${number}: ${changed ? part.step : stepOf(number)}${changed}${part?.corrections?.length ? `. Corrections: ${part.corrections.join('; ')}` : ''}`);
      }
      const next = unapproved()[0];
      console.log(next === undefined ? 'Next: npm run episode -- --final'
        : stepOf(next) === 'previewed' ? `Next: the user's yes to part ${next}, then npm run episode -- --approve ${next}` : `Next: npm run episode -- --preview ${next}`);
    },
  };
}
