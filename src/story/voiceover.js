import { VOICE_LEVEL } from '../audio/soundEngine.js';

/*
 * Listens to a recorded voiceover: how loud it is, when somebody speaks, and what the lips
 * do. Works on plain samples, one channel.
 */

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const BLOCK = 0.02; // Seconds.
/** Blocks below this share of the loudest speech are pauses. */
const QUIET = 0.1;
/** Background louder than this share of the speech hides pauses, or nearly does: 24 dB below it. */
const NOISY = 0.063;

/** The loudness (RMS) of each block of samples. */
function loudnessOf(samples, rate) {
  const size = Math.round(BLOCK * rate);
  return Float32Array.from({ length: Math.ceil(samples.length / size) }, (_, block) => {
    const end = Math.min(samples.length, (block + 1) * size);
    let sum = 0;
    for (let i = block * size; i < end; i += 1) sum += samples[i] * samples[i];
    return Math.sqrt(sum / (end - block * size));
  });
}

/** The value that a share of all others stay below. */
const percentile = (values, share) => Float32Array.from(values).sort()[Math.floor((values.length - 1) * share)] ?? 0;

/** Only the middle of a voice, where hum, traffic and hiss are weakest. */
function voiceBand(samples, rate) {
  const result = Float32Array.from(samples);
  for (const [kind, freq] of [['high', 180], ['high', 180], ['low', 3400], ['low', 3400]]) {
    const share = 1 - Math.exp((-2 * Math.PI * freq) / rate);
    let low = 0;
    for (let i = 0; i < result.length; i += 1) {
      low += share * (result[i] - low);
      result[i] = kind === 'low' ? low : result[i] - low;
    }
  }
  return result;
}

/**
 * How loud the background is, as a share of the speech, and how to tell pauses in spite of it:
 * { noise, hidden, blocks, limit }. Blocks below `limit` are pauses. In a clean recording they
 * are simply quiet. In a noisy one they are measured where the voice is strongest, and stand out from
 * the steady noise. `hidden` is true if the noise is too loud even for that.
 */
function findQuiet(samples, rate) {
  const blocks = loudnessOf(samples, rate);
  const loud = percentile(blocks, 0.9);
  const noise = percentile(blocks, 0.05) / loud;
  // Real noise goes on for a while. The dips between the syllables of a fast speaker do not.
  let [steady, run] = [0, 0];
  for (const value of blocks) {
    run = value < noise * loud * 1.5 ? run + 1 : 0;
    steady = Math.max(steady, run * BLOCK);
  }
  if (noise < NOISY || steady < 0.12) return { noise: Math.min(noise, NOISY / 2), hidden: false, blocks, limit: loud * QUIET };
  const clear = loudnessOf(voiceBand(samples, rate), rate);
  const top = percentile(clear, 0.9);
  const floor = percentile(clear, 0.05) / top;
  return { noise, hidden: floor > 0.3, blocks: clear, limit: top * Math.max(QUIET, floor * 1.5) };
}

/**
 * Brings a recording to the same loudness as every other, and measures it. Changes
 * `samples`. Returns { duration, speech, lips(time) }: `speech` are the stretches with
 * words in them, [from, to] in seconds, and lips() gives the mouth, { open, round }.
 * `noise` is the background's share of the loudness, and `hidden` says that it covers the
 * pauses. `heard` is the noise, where it was measured before.
 */
export function analyzeVoice(samples, rate, heard = null) {
  const loud = percentile(loudnessOf(samples, rate), 0.9);
  if (loud < 1e-4) throw new Error('The voiceover is silent.');
  const { noise, hidden, blocks, limit } = findQuiet(samples, rate);
  const background = heard ?? noise;
  // Only the words count, or a recording with long pauses would end up too loud.
  const words = loudnessOf(samples, rate).filter((value) => value > loud * Math.max(0.15, Math.min(0.5, background * 1.5)));
  const average = Math.sqrt(words.reduce((sum, value) => sum + value * value, 0) / words.length);
  const gain = clamp(VOICE_LEVEL / average, 0.05, 20);
  for (let i = 0; i < samples.length; i += 1) samples[i] *= gain;

  const voiced = Math.max(0.008, loud * gain * Math.max(QUIET, Math.min(0.5, background * 1.8))); // For the lips.
  const spoken = Math.max(0.008 / gain, limit);
  const speech = [];
  blocks.forEach((value, block) => {
    if (value < spoken) return;
    const from = block * BLOCK;
    const last = speech.at(-1);
    // Short gaps are part of a word.
    if (last && from - last[1] < 0.2) last[1] = from + BLOCK;
    else speech.push([from, from + BLOCK]);
  });

  const window = Math.round(0.045 * rate);
  const duration = samples.length / rate;
  // Noise swallows the soft start and end of words, so a little more is kept around them.
  const spare = noise < NOISY ? 0 : 0.06;
  return {
    duration, noise, hidden,
    speech: speech.filter(([from, to]) => to - from > 0.07).map(([from, to]) => [Math.max(0, from - spare), Math.min(duration, to + spare)]),
    lips(time) {
      const start = Math.round(time * rate) - (window >> 1);
      let [sum, crossings, count] = [0, 0, 0];
      for (let i = Math.max(1, start); i < Math.min(samples.length, start + window); i += 1) {
        sum += samples[i] * samples[i];
        if (samples[i] * samples[i - 1] < 0) crossings += 1;
        count += 1;
      }
      if (!count) return { open: 0, round: 0 };
      const open = clamp((Math.sqrt(sum / count) - voiced * 0.6) / (loud * gain * 1.15), 0, 1) ** 0.75;
      // Dark vowels such as "o" and "u" cross zero rarely, and round the lips.
      const pitch = (crossings / count) * rate;
      return { open, round: open * clamp(1 - (pitch - 700) / 1800, 0, 1) };
    },
  };
}

/** Pauses longer than LONG_PAUSE seconds are cut down to SHORT_PAUSE. */
const LONG_PAUSE = 0.35;
const SHORT_PAUSE = 0.18;

/** The stretches, [from, to] in seconds, to cut out of a recording's long pauses. */
function findCuts(speech, duration) {
  const cuts = [];
  for (let i = 0; i <= speech.length; i += 1) {
    const from = i ? speech[i - 1][1] : 0;
    const to = speech[i]?.[0] ?? duration;
    if (to - from <= LONG_PAUSE) continue;
    // What stays lies next to the words, so that none loses its soft start or end.
    const after = !i ? 0 : i === speech.length ? SHORT_PAUSE : SHORT_PAUSE / 2;
    cuts.push([from + after, to - (SHORT_PAUSE - after)]);
  }
  return cuts;
}

/** Cuts stretches out of samples, and blends the ends into each other so nothing clicks. */
function cutOut(samples, rate, cuts) {
  const ranges = cuts.map((cut) => cut.map((time) => Math.round(time * rate)));
  const result = new Float32Array(samples.length - ranges.reduce((sum, [from, to]) => sum + to - from, 0));
  const blend = Math.round(0.01 * rate);
  let [read, write] = [0, 0];
  for (const [from, to] of [...ranges, [samples.length, samples.length]]) {
    result.set(samples.subarray(read, from), write);
    write += from - read;
    read = to;
    if (to === from) continue;
    for (let i = 1; i <= Math.min(blend, write); i += 1) {
      const old = i / (blend + 1);
      result[write - i] = result[write - i] * old + samples[to - i] * (1 - old);
    }
  }
  return result;
}

/**
 * Prepares a recording for the video: shortens its long pauses, speeds it up and measures
 * it. `changeTempo(samples, speed)` has to keep the pitch. Returns what analyzeVoice() does,
 * for the finished `samples`, and
 *
 * noise, hidden  how loud the background was, and whether it hides the pauses
 * source        the recording as it was uploaded, { duration, speech }
 * timeOf(time)  where a moment of the upload is now, in seconds
 */
export async function prepareVoice(upload, rate, { autoTrimSilence, voiceSpeed, changeTempo }) {
  const { duration, speech, noise, hidden } = analyzeVoice(upload, rate);
  const cuts = autoTrimSilence && speech.length && !hidden ? findCuts(speech, duration) : [];
  const trimmed = cuts.length ? cutOut(upload, rate, cuts) : upload;
  const samples = voiceSpeed === 1 ? trimmed : await changeTempo(trimmed, voiceSpeed);
  const pace = samples.length / trimmed.length;
  const timeOf = (time) => (time - cuts.reduce((sum, [from, to]) => sum + clamp(time - from, 0, to - from), 0)) * pace;
  return {
    ...analyzeVoice(samples, rate, noise),
    // Measured before the cuts: the short pauses that are left would be taken for parts of words.
    speech: speech.map((range) => range.map(timeOf)),
    samples, timeOf, source: { duration, speech }, noise, hidden,
  };
}

/** What the user should know about a recording from prepareVoice(), or null if it is clean. */
export function noiseWarning({ noise, hidden, files }) {
  if (noise < NOISY) return null;
  const name = files.join(' + ');
  const level = `The background is only ${Math.round(-20 * Math.log10(noise))} dB quieter than the voice.`;
  return hidden
    ? `NOISY RECORDING: ${name}. ${level} The pauses cannot be heard through it, so NONE were trimmed, and lips and cuts may be off. Use a clean recording.`
    : `NOISY RECORDING: ${name}. ${level} Pauses were found with the noise filter and trimmed more carefully, so check the timing. The noise itself stays in the video.`;
}

/**
 * Decides which files belong to which parts: [{ parts: [1], files: ['part1.mp3'] }]. Parts
 * may name their own `voiceover`. Otherwise names like part2.mp3 decide, then the order, and
 * a single file with any other name is for the whole episode.
 */
export function matchVoiceovers(files, parts) {
  const inOrder = [...files].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (parts.some(({ voiceover }) => voiceover)) {
    return parts.flatMap(({ voiceover }, i) => {
      if (!voiceover) return [];
      const own = [voiceover].flat();
      for (const file of own) if (!files.includes(file)) throw new Error(`Part ${i + 1} needs "${file}", which is not in episodes/. Found: ${files.join(', ') || 'no audio'}.`);
      return [{ parts: [i + 1], files: own }];
    });
  }
  if (!files.length) return [];
  const numbers = inOrder.map((file) => Number(file.match(/part[\s_-]*(\d+)/i)?.[1] ?? NaN));
  if (numbers.every((number) => number >= 1 && number <= parts.length)) {
    return [...new Set(numbers)].sort((a, b) => a - b).map((number) => ({ parts: [number], files: inOrder.filter((_, i) => numbers[i] === number) }));
  }
  if (files.length === 1) return [{ parts: parts.map((_, i) => i + 1), files: inOrder }];
  if (files.length === parts.length) return inOrder.map((file, i) => ({ parts: [i + 1], files: [file] }));
  throw new Error(`Cannot tell which part each of these belongs to: ${inOrder.join(', ')}. Name them part1.mp3, part2.mp3..., or set "voiceover" in each part.`);
}
