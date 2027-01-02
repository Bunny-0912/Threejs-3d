/*
 * All sound except the voiceover, made from scratch: 43 sound effects and the background
 * music. There are no samples and no borrowed melodies, so there is nothing to license.
 *
 * The synthesizer calculates plain samples, which is what lets the headless renderer mix an
 * episode in Node exactly as a page would play it. createSoundEngine() plays the same
 * samples through the Web Audio API.
 *
 * Everything follows from names, seeds and times: the same episode always sounds the same.
 */

export const SAMPLE_RATE = 48000;
/** How loud the music stays while somebody speaks. */
export const DUCKED = 0.55;
/** The loudness of speech in the mix, -18 dB below full scale. */
export const VOICE_LEVEL = 0.125;
/** Under speech no effect gets louder than this share of the voice: 9 dB below it. */
const EFFECT_ROOM = 0.35;

const TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const lerp = (from, to, t) => from + (to - from) * t;

/** Random numbers from 0 to 1 that are always the same for the same text. */
export function createRandom(text) {
  let state = 2166136261;
  for (const letter of String(text)) state = Math.imul(state ^ letter.codePointAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------- Synthesizer ------------------------------ */

const SHAPES = {
  sine: (phase) => Math.sin(phase * TAU),
  triangle: (phase) => 1 - 4 * Math.abs(phase - 0.5),
  // Rounded off, so they don't alias into harsh tones.
  square: (phase) => Math.tanh(4 * Math.sin(phase * TAU)),
  saw: (phase) => {
    let sum = 0;
    for (let i = 1; i <= 6; i += 1) sum += Math.sin(phase * TAU * i) / i;
    return sum * 0.6;
  },
};

/** A setting over time: a number, [from, to] (an even glide) or a function of seconds. */
function curve(value, length) {
  if (typeof value === 'function') return value;
  if (!Array.isArray(value)) return () => value;
  const [from, to] = value;
  return (t) => from * (to / from) ** clamp(t / length, 0, 1);
}

/** Adds sounds to `output`, which is at `rate` samples per second. */
class Synth {
  constructor(output, rate, random) {
    Object.assign(this, { output, rate, random });
  }

  /** Calls `sample(t)` for each moment of a sound, with its envelope applied. */
  play({ at = 0, length, gain = 1, attack = 0.004, release = 0.03, decay = 0, tremolo = null }, sample) {
    const { output, rate } = this;
    const first = Math.round(at * rate);
    const count = Math.min(Math.round(length * rate), output.length - first);
    const loudness = curve(gain, length);
    for (let i = 0; i < count; i += 1) {
      const t = i / rate;
      let level = loudness(t) * Math.min(1, t / attack, (length - t) / release);
      if (decay) level *= Math.exp(-t / decay);
      if (tremolo) level *= 1 - tremolo[1] * (0.5 + 0.5 * Math.sin(t * tremolo[0] * TAU));
      const value = sample(t, i);
      if (first + i >= 0) output[first + i] += value * level;
    }
  }

  tone({ freq, shape = 'sine', vibrato = null, ...envelope }) {
    const pitch = curve(freq, envelope.length);
    const wave = SHAPES[shape];
    let phase = 0;
    this.play(envelope, (t) => {
      const value = wave(phase);
      const bend = vibrato ? 1 + vibrato[1] * Math.sin(t * vibrato[0] * TAU) : 1;
      phase = (phase + (pitch(t) * bend) / this.rate) % 1;
      return value;
    });
  }

  /** Filtered noise. `filter` is 'low', 'band' or 'high', around `freq`. */
  noise({ freq = 1000, filter = 'band', q = 0.8, ...envelope }) {
    const cutoff = curve(freq, envelope.length);
    let [a, b] = [0, 0];
    let [g, k, h] = [0, 1 / q, 0];
    this.play(envelope, (t, i) => {
      if (i % 16 === 0) {
        g = Math.tan((Math.PI * clamp(cutoff(t), 20, this.rate * 0.45)) / this.rate);
        h = 1 / (1 + g * (g + k));
      }
      const input = this.random() * 2 - 1;
      const high = (input - (g + k) * a - b) * h;
      const band = g * high + a;
      a = g * high + band;
      const low = g * band + b;
      b = g * band + low;
      return filter === 'low' ? low : filter === 'high' ? high : band * 1.6;
    });
  }

  /** Several ringing partials at once: bells, glass and metal. */
  ring({ freq, partials = [[1, 1], [2.76, 0.5], [5.4, 0.25]], decay = 0.5, gain = 1, ...rest }) {
    for (const [ratio, level] of partials) {
      this.tone({ freq: freq * ratio, decay: decay / Math.sqrt(ratio), gain: gain * level, ...rest });
    }
  }
}

/* ------------------------------ Sound effects ----------------------------- */

const note = (semitones) => 440 * 2 ** (semitones / 12); // From the A above middle C.
const times = (count, play) => Array.from({ length: count }, (_, i) => play(i));

/** A body blow: a thump, a smack and the air it moves. */
function blow(s, { at = 0, low = 130, weight = 1, snap = 1900 } = {}) {
  s.tone({ at, length: 0.28 * weight, freq: [low * 1.5, low * 0.4], gain: 1, decay: 0.1 * weight, attack: 0.002 });
  s.noise({ at, length: 0.12, freq: [snap, snap * 0.35], gain: 0.9, decay: 0.03, attack: 0.001 });
}

function footsteps(s, length, { every, gain, low }) {
  for (let at = 0.03, i = 0; at < length - 0.1; at += every, i += 1) {
    const soft = i % 2 ? 0.85 : 1;
    s.tone({ at, length: 0.09, freq: [low * (i % 2 ? 1.1 : 1), low * 0.5], gain: gain * soft, decay: 0.03 });
    s.noise({ at, length: 0.07, freq: 900 + 180 * (i % 2), gain: gain * 0.55 * soft, decay: 0.018 });
  }
}

/** Rising and falling tones, `cycle` seconds long. */
const siren = (s, length, low, high, cycle, shape) => s.tone({
  length, shape: 'square', gain: 0.5, attack: 0.08, release: 0.3, freq: (t) => lerp(low, high, shape((t / cycle) % 1)),
});

/**
 * Every sound effect: its usual `length` in seconds, how loud it is in the mix, and how to
 * play it. `loop` marks those that may last as long as a story needs.
 */
const EFFECTS = {
  punch_heavy: { length: 0.5, gain: 1, play: (s) => blow(s, { low: 120, weight: 1.5 }) },
  punch_light: { length: 0.3, gain: 0.75, play: (s) => blow(s, { low: 210, weight: 0.7, snap: 2800 }) },
  kick: {
    length: 0.45, gain: 0.95,
    play(s) {
      s.noise({ length: 0.16, freq: [500, 1800], gain: 0.35, attack: 0.1 });
      blow(s, { at: 0.12, low: 95, weight: 1.2, snap: 1300 });
    },
  },
  whoosh_fast: {
    length: 0.42, gain: 0.7,
    play: (s) => s.noise({ length: 0.4, q: 1.6, freq: (t) => 400 + 3200 * Math.sin((t / 0.4) * Math.PI) ** 2, gain: 1, attack: 0.16, release: 0.2 }),
  },
  slam_thud: {
    length: 0.9, gain: 1,
    play(s) {
      s.tone({ length: 0.7, freq: [95, 32], gain: 1, decay: 0.2, attack: 0.002 });
      s.noise({ length: 0.5, filter: 'low', freq: [900, 120], gain: 0.9, decay: 0.11, attack: 0.001 });
    },
  },
  block_parry: {
    length: 0.5, gain: 0.7,
    play(s) {
      s.ring({ freq: 940, length: 0.45, decay: 0.12, gain: 0.5, attack: 0.001 });
      blow(s, { low: 240, weight: 0.5, snap: 3600 });
    },
  },
  explosion: {
    length: 2.4, gain: 1,
    play(s) {
      s.noise({ length: 2.3, filter: 'low', freq: [2600, 70], gain: 1.3, decay: 0.55, attack: 0.002, release: 0.5 });
      s.tone({ length: 1.4, freq: [85, 24], gain: 1, decay: 0.45, attack: 0.002 });
      times(14, (i) => s.noise({ at: 0.35 + i * 0.1, length: 0.05, freq: 700 + 260 * (i % 5), gain: 0.28 / (1 + i * 0.2), decay: 0.015 }));
    },
  },
  power_charge: {
    length: 1.8, gain: 0.7,
    play(s) {
      s.tone({ length: 1.75, shape: 'saw', freq: [70, 620], gain: [0.15, 0.7], attack: 0.2, tremolo: [22, 0.5] });
      s.tone({ length: 1.75, freq: [280, 2480], gain: [0.05, 0.4], attack: 0.2, vibrato: [14, 0.03] });
      s.noise({ length: 1.75, freq: [500, 5200], q: 2, gain: [0.05, 0.4], attack: 0.3 });
    },
  },
  super_sonic: {
    length: 1.5, gain: 0.95,
    play(s) {
      s.noise({ length: 0.5, freq: [300, 6500], q: 2, gain: 0.5, attack: 0.35, release: 0.05 });
      s.tone({ at: 0.45, length: 0.9, freq: [110, 28], gain: 1.1, decay: 0.25, attack: 0.002 });
      s.noise({ at: 0.45, length: 1, filter: 'low', freq: [5000, 200], gain: 1, decay: 0.22, attack: 0.001 });
    },
  },
  sword_slash: {
    length: 0.7, gain: 0.7,
    play(s) {
      s.noise({ length: 0.22, freq: [1500, 7000], q: 2, gain: 0.9, attack: 0.08, release: 0.1 });
      s.ring({ at: 0.1, freq: 2350, length: 0.55, decay: 0.22, gain: 0.3, partials: [[1, 1], [1.51, 0.7], [2.32, 0.4]] });
    },
  },
  shock_gasp: {
    length: 0.75, gain: 0.75,
    play(s) {
      // Air drawn in quickly, over two vowels' resonances.
      for (const freq of [[620, 980], [1300, 2100]]) s.noise({ length: 0.5, freq, q: 5, gain: 0.8, attack: 0.3, release: 0.08 });
      s.tone({ at: 0.42, length: 0.3, shape: 'triangle', freq: [392, 1175], gain: 0.5, decay: 0.16 });
    },
  },
  record_scratch: {
    length: 0.75, gain: 0.75,
    play(s) {
      times(3, (i) => s.noise({ at: [0, 0.16, 0.3][i], length: [0.15, 0.13, 0.36][i], freq: i % 2 ? [3200, 700] : [700, 3400], q: 4, gain: 1, attack: 0.02, release: 0.06 }));
      s.tone({ at: 0.3, length: 0.34, shape: 'saw', freq: [900, 110], gain: 0.35, release: 0.1 });
    },
  },
  pop_ding: {
    length: 0.9, gain: 0.6,
    play(s) {
      s.tone({ length: 0.09, freq: [280, 1150], gain: 0.8, decay: 0.05 });
      s.ring({ at: 0.08, freq: note(15), length: 0.8, decay: 0.25, gain: 0.5 });
    },
  },
  dizzy_birds: {
    length: 2, gain: 0.5,
    play: (s) => times(9, (i) => times(2, (j) => s.tone({
      at: i * 0.21 + j * 0.075, length: 0.07, freq: [2300 + 420 * (i % 3), 3300 + 300 * ((i + j) % 2)], gain: 0.7, attack: 0.012, release: 0.03,
    }))),
  },
  banana_slip: {
    length: 1.1, gain: 0.75,
    play(s) {
      s.tone({ length: 0.5, freq: (t) => 420 + 2600 * (t / 0.5) ** 2, gain: 0.7, vibrato: [30, 0.02], attack: 0.01 });
      blow(s, { at: 0.66, low: 105, weight: 1.3 });
    },
  },
  heartbeat_fast: {
    length: 2.4, gain: 0.95, loop: true,
    play(s, length) {
      for (let at = 0.02; at < length - 0.3; at += 0.48) for (const [dt, gain] of [[0, 1], [0.15, 0.7]]) s.tone({ at: at + dt, length: 0.13, freq: [78, 42], gain, decay: 0.05 });
    },
  },
  suspense_sting: {
    length: 2.6, gain: 0.8,
    play(s) {
      for (const semitones of [-33, -27, -21, -20]) s.tone({ length: 2.5, shape: 'saw', freq: note(semitones), gain: 0.4, decay: 1.1, attack: 0.006, vibrato: [5.5, 0.006] });
      s.noise({ length: 0.5, filter: 'low', freq: [1600, 120], gain: 0.8, decay: 0.1, attack: 0.001 });
    },
  },
  victory_fanfare: {
    length: 2.3, gain: 0.65,
    play(s) {
      const brass = (at, length, semitones, gain) => s.tone({ at, length, shape: 'saw', freq: note(semitones), gain, attack: 0.025, release: 0.12, vibrato: [5, 0.004] });
      [[0, 0.14], [0.17, 0.14], [0.34, 0.14]].forEach(([at, length]) => brass(at, length, -2, 0.6));
      brass(0.52, 0.3, 2, 0.6);
      brass(0.86, 0.24, 0, 0.6);
      for (const semitones of [-14, -2, 2, 5, 10]) brass(1.14, 1.1, semitones, 0.38);
    },
  },
  sad_trombone: {
    length: 2.7, gain: 0.7,
    play: (s) => [-7, -8, -9, -10].forEach((semitones, i) => s.tone({
      at: i * 0.43, length: i === 3 ? 1.3 : 0.38, shape: 'saw', freq: i === 3 ? [note(semitones), note(semitones - 1)] : note(semitones),
      gain: 0.7, attack: 0.05, release: 0.1, vibrato: i === 3 ? [6, 0.025] : [5, 0.006],
    })),
  },
  crowd_laugh: {
    length: 2.6, gain: 0.6,
    play(s, length) {
      // A dozen people, each laughing at a pitch and pace of their own.
      times(13, (i) => {
        const pitch = 130 + 210 * s.random();
        const pace = 0.15 + 0.06 * s.random();
        const start = 0.35 * s.random();
        for (let at = start, n = 0; at < length - 0.5; at += pace, n += 1) {
          const gain = 0.16 * (1 - 0.6 * (at / length)) * (0.7 + 0.3 * s.random());
          s.tone({ at, length: pace * 0.62, shape: 'saw', freq: [pitch * 1.15 * 0.985 ** n, pitch * 0.9 * 0.985 ** n], gain, attack: 0.02, release: 0.04 });
          s.noise({ at, length: pace * 0.6, freq: 850 + 90 * (i % 7), q: 4, gain: gain * 1.5, attack: 0.015, release: 0.05 });
        }
      });
    },
  },
  applause: {
    length: 3, gain: 0.55, loop: true,
    play(s, length) {
      const claps = Math.round(length * 75);
      times(claps, () => {
        const at = s.random() * (length - 0.05);
        const swell = Math.min(1, at / 0.4, (length - at) / 0.9);
        s.noise({ at, length: 0.035, freq: 900 + 1500 * s.random(), q: 1.5, gain: 0.5 * swell, decay: 0.009, attack: 0.001, release: 0.005 });
      });
    },
  },
  boing_jump: {
    length: 0.8, gain: 0.7,
    play: (s) => s.tone({ length: 0.75, shape: 'triangle', freq: (t) => (190 + 360 * Math.min(1, t * 4)) * (1 + 0.28 * Math.exp(-t * 4) * Math.sin(t * 70)), gain: 1, decay: 0.28 }),
  },
  door_creak: {
    length: 1.3, gain: 0.55,
    play(s) {
      // Wood sticking and slipping, faster as the door swings.
      s.tone({ length: 1.2, shape: 'saw', freq: (t) => 230 + 190 * Math.sin(t * 2.4) + 40 * Math.sin(t * 19), gain: 0.5, attack: 0.08, release: 0.25, tremolo: [34, 0.95] });
      s.noise({ length: 1.2, freq: (t) => 1100 + 700 * Math.sin(t * 2.4), q: 7, gain: 0.5, attack: 0.1, release: 0.3, tremolo: [34, 0.9] });
    },
  },
  door_slam: {
    length: 0.8, gain: 1,
    play(s) {
      blow(s, { low: 88, weight: 1.9, snap: 1100 });
      s.noise({ at: 0.03, length: 0.5, filter: 'low', freq: [1200, 150], gain: 0.5, decay: 0.1 });
      s.ring({ at: 0.05, freq: 610, length: 0.2, decay: 0.03, gain: 0.25 });
    },
  },
  lock_click: {
    length: 0.3, gain: 0.55,
    play: (s) => times(2, (i) => {
      s.noise({ at: i * 0.11, length: 0.03, freq: 3200 - 900 * i, q: 3, gain: 1, decay: 0.006, attack: 0.001 });
      s.ring({ at: i * 0.11, freq: 1500 - 400 * i, length: 0.06, decay: 0.014, gain: 0.5, attack: 0.001 });
    }),
  },
  school_bell: {
    length: 2.4, gain: 0.5, loop: true,
    play(s, length) {
      for (let at = 0; at < length - 0.35; at += 0.06) s.ring({ at, freq: 1180, length: 0.3, decay: 0.09, gain: 0.3, attack: 0.001, partials: [[1, 1], [2.1, 0.6], [3.7, 0.35]] });
    },
  },
  phone_ring: {
    length: 2, gain: 0.5, loop: true,
    play(s, length) {
      // A marimba figure, like a ringtone of no phone in particular.
      for (let at = 0; at < length - 0.3; at += 1) [7, 14, 11, 14, 7].forEach((semitones, i) => s.ring({ at: at + i * 0.12, freq: note(semitones), length: 0.24, decay: 0.09, gain: 0.5, partials: [[1, 1], [4, 0.25]] }));
    },
  },
  text_ding: {
    length: 0.7, gain: 0.5,
    play: (s) => [12, 19].forEach((semitones, i) => s.ring({ at: i * 0.1, freq: note(semitones), length: 0.55, decay: 0.16, gain: 0.6, partials: [[1, 1], [2, 0.3]] })),
  },
  keyboard_type: {
    length: 1.6, gain: 0.45, loop: true,
    play(s, length) {
      for (let at = 0.02; at < length - 0.06; at += 0.07 + 0.11 * s.random()) {
        s.noise({ at, length: 0.03, freq: 2100 + 1500 * s.random(), q: 2, gain: 0.9, decay: 0.006, attack: 0.001 });
        s.tone({ at, length: 0.04, freq: 260, gain: 0.3, decay: 0.01 });
      }
    },
  },
  glass_shatter: {
    length: 1.3, gain: 0.75,
    play(s) {
      s.noise({ length: 0.25, filter: 'high', freq: 3200, gain: 0.8, decay: 0.05, attack: 0.001 });
      times(26, (i) => s.ring({ at: 0.9 * s.random() ** 2, freq: 2100 + 4200 * s.random(), length: 0.3, decay: 0.05 + 0.05 * s.random(), gain: 0.24 / (1 + i * 0.05), attack: 0.001, partials: [[1, 1], [1.47, 0.5]] }));
    },
  },
  water_splash: {
    length: 1.3, gain: 0.75,
    play(s) {
      s.noise({ length: 0.9, freq: [2600, 600], gain: 1, decay: 0.2, attack: 0.01 });
      times(12, () => {
        const freq = 380 + 900 * s.random();
        s.tone({ at: 0.15 + 0.9 * s.random(), length: 0.08, freq: [freq, freq * 1.8], gain: 0.25, decay: 0.03 });
      });
    },
  },
  clock_tick: {
    length: 2, gain: 0.5, loop: true,
    play(s, length) {
      for (let at = 0, i = 0; at < length - 0.05; at += 0.5, i += 1) s.ring({ at, freq: i % 2 ? 1500 : 1950, length: 0.06, decay: 0.014, gain: 0.9, attack: 0.001, partials: [[1, 1], [2.9, 0.5]] });
    },
  },
  car_engine: {
    length: 3, gain: 0.5, loop: true,
    play(s, length) {
      const rev = (t) => 46 + 34 * Math.min(1, t / 1.4) + 3 * Math.sin(t * 5);
      s.tone({ length, shape: 'saw', freq: rev, gain: 0.7, attack: 0.15, release: 0.4, tremolo: [27, 0.35] });
      s.tone({ length, shape: 'square', freq: (t) => rev(t) * 2.01, gain: 0.25, attack: 0.15, release: 0.4 });
      s.noise({ length, filter: 'low', freq: 340, gain: 0.5, attack: 0.2, release: 0.4 });
    },
  },
  car_horn: {
    length: 0.9, gain: 0.55,
    play: (s) => [[0, 0.22], [0.32, 0.52]].forEach(([at, length]) => [415, 522].forEach((freq) => s.tone({ at, length, shape: 'saw', freq, gain: 0.5, attack: 0.015, release: 0.05 }))),
  },
  tire_screech: {
    length: 1.3, gain: 0.55,
    play(s) {
      for (const freq of [[1150, 820], [1730, 1290]]) s.tone({ length: 1.25, shape: 'saw', freq, gain: 0.32, attack: 0.05, release: 0.35, vibrato: [37, 0.035] });
      s.noise({ length: 1.25, freq: [2300, 1500], q: 4, gain: 0.55, attack: 0.05, release: 0.35 });
    },
  },
  car_crash: {
    length: 1.9, gain: 1,
    play(s) {
      blow(s, { low: 75, weight: 2.2, snap: 1500 });
      s.noise({ length: 0.9, filter: 'low', freq: [4200, 250], gain: 1, decay: 0.2, attack: 0.001 });
      times(7, (i) => s.ring({ at: 0.03 + i * 0.07, freq: 320 + 460 * s.random(), length: 0.4, decay: 0.09, gain: 0.25, partials: [[1, 1], [1.7, 0.8], [2.9, 0.5]] }));
      times(14, () => s.ring({ at: 0.15 + 1.1 * s.random(), freq: 2600 + 3200 * s.random(), length: 0.2, decay: 0.05, gain: 0.13, attack: 0.001 }));
    },
  },
  police_siren: { length: 3.2, gain: 0.45, loop: true, play: (s, length) => siren(s, length, 620, 1350, 1.6, (t) => 0.5 - 0.5 * Math.cos(t * TAU)) },
  ambulance_siren: { length: 3.2, gain: 0.45, loop: true, play: (s, length) => siren(s, length, 660, 880, 1, (t) => (t < 0.5 ? 1 : 0)) },
  train_horn: {
    length: 2, gain: 0.65,
    play: (s) => [-18, -14, -11, -7, -2].forEach((semitones) => s.tone({ length: 1.9, shape: 'saw', freq: note(semitones), gain: 0.32, attack: 0.08, release: 0.35 })),
  },
  train_pass: {
    length: 4, gain: 0.8, loop: true,
    play(s, length) {
      const swell = (t) => 0.25 + 0.75 * Math.sin(clamp(t / length, 0, 1) * Math.PI);
      s.noise({ length, filter: 'low', freq: 420, gain: swell, attack: 0.3, release: 0.5 });
      for (let at = 0.1; at < length - 0.3; at += 0.5) for (const dt of [0, 0.13]) {
        s.tone({ at: at + dt, length: 0.1, freq: [150, 70], gain: 0.9 * swell(at), decay: 0.035 });
        s.noise({ at: at + dt, length: 0.06, freq: 1700, gain: 0.5 * swell(at), decay: 0.014 });
      }
    },
  },
  bicycle_bell: {
    length: 1.1, gain: 0.5,
    play: (s) => times(2, (i) => times(5, (j) => s.ring({ at: i * 0.32 + j * 0.035, freq: 2350, length: 0.5, decay: 0.16, gain: 0.3, attack: 0.001, partials: [[1, 1], [2.4, 0.5]] }))),
  },
  footsteps_walk: { length: 2, gain: 0.4, loop: true, play: (s, length) => footsteps(s, length, { every: 0.3, gain: 0.8, low: 140 }) },
  footsteps_run: { length: 1.6, gain: 0.5, loop: true, play: (s, length) => footsteps(s, length, { every: 0.17, gain: 1, low: 165 }) },
};

export const SOUND_EFFECTS = Object.keys(EFFECTS);

/**
 * The samples of one sound effect, at the level it has in the mix. `length` makes looping
 * ones, such as sirens and footsteps, last longer or shorter.
 */
export function renderEffect(name, { length, rate = SAMPLE_RATE } = {}) {
  if (!Object.hasOwn(EFFECTS, name)) throw new Error(`Unknown sound effect "${name}". Use one of: ${SOUND_EFFECTS.join(', ')}.`);
  const effect = EFFECTS[name];
  const seconds = effect.loop && length ? Math.max(0.4, length) : effect.length;
  const samples = new Float32Array(Math.ceil(seconds * rate));
  effect.play(new Synth(samples, rate, createRandom(name)), seconds);
  let peak = 1e-6;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  const level = (0.9 * effect.gain) / peak;
  for (let i = 0; i < samples.length; i += 1) samples[i] *= level;
  return samples;
}

/* ---------------------------------- Music --------------------------------- */

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];

/**
 * How each mood plays the episode's theme: `pace` compared with its tempo, `steps` the
 * eighths in which the theme sounds, and the strength of each part.
 */
const MOODS = {
  comedy_playful: { scale: MAJOR, pace: 1.08, lead: 'pluck', octave: 1, steps: [1, 0, 1, 1, 0, 1, 1, 0], bass: 'bounce', pad: 0.14, drums: 0.55, kit: 'light', chords: [0, 3, 4, 0] },
  suspense_mystery: { scale: MINOR, pace: 0.8, lead: 'bell', octave: 1, steps: [1, 0, 0, 1, 0, 0, 1, 0], bass: 'pulse', pad: 0.5, drums: 0.2, kit: 'ticks', chords: [0, 0, 5, 4] },
  epic_action: { scale: MINOR, pace: 1.28, lead: 'brass', octave: 0, steps: [1, 0, 0, 1, 0, 0, 1, 1], bass: 'drive', pad: 0.3, drums: 1, kit: 'big', chords: [0, 5, 2, 6] },
  emotional_sad: { scale: MINOR, pace: 0.66, lead: 'piano', octave: 0, steps: [1, 0, 0, 0, 1, 0, 1, 0], bass: 'long', pad: 0.45, drums: 0, kit: null, chords: [0, 5, 3, 4] },
  happy_upbeat: { scale: MAJOR, pace: 1.15, lead: 'pluck', octave: 1, steps: [1, 1, 0, 1, 0, 1, 1, 0], bass: 'bounce', pad: 0.25, drums: 0.8, kit: 'pop', chords: [0, 4, 5, 3] },
  horror_dark: { scale: PHRYGIAN, pace: 0.55, lead: 'bell', octave: -1, steps: [1, 0, 0, 0, 0, 1, 0, 0], bass: 'drone', pad: 0.6, drums: 0.35, kit: 'heart', chords: [0, 1, 0, 1] },
};
export const MUSIC_MOODS = Object.keys(MOODS);
export const DEFAULT_MOOD = 'comedy_playful';

/** What makes an episode's music its own: a key, a tempo, a melody, chords and a sound. */
function composeTheme(seed) {
  const random = createRandom(`${seed}|music`);
  const pick = (list) => list[Math.floor(random() * list.length)];
  // Two bars of theme, moving mostly by small steps, and two that answer them.
  const melody = [pick([0, 2, 4])];
  for (let i = 1; i < 16; i += 1) {
    const next = melody[i - 1] + pick([-2, -1, -1, 0, 1, 1, 2, 3]);
    melody.push(clamp(next, -3, 8));
  }
  const answer = melody.map((degree, i) => (i < 10 ? degree : clamp(degree + pick([-2, -1, 1, 2]), -3, 7)));
  answer[14] = 0;
  return {
    key: -21 + Math.floor(random() * 12), // Semitones from the A above middle C.
    tempo: 98 + Math.floor(random() * 25),
    melody: [...melody, ...answer],
    swing: pick([0, 0, 0.06, 0.12]),
    turn: Math.floor(random() * 4), // Where in the chord progression it starts.
    bright: 0.35 + 0.4 * random(),
    arpeggio: pick([[0, 2, 4, 2], [0, 4, 2, 4], [4, 2, 0, 2], [0, 2, 4, 7]]),
  };
}

const LEADS = {
  pluck: (s, note_, bright) => {
    s.tone({ ...note_, shape: 'triangle', decay: 0.16, release: 0.04 });
    s.tone({ ...note_, freq: note_.freq * 2, gain: note_.gain * bright * 0.6, decay: 0.07, release: 0.04 });
  },
  bell: (s, { length, ...note_ }, bright) => s.ring({ ...note_, length: length * 2.4, decay: 0.55, partials: [[1, 1], [2.01, 0.35], [3.9, 0.3 * bright]], release: 0.2 }),
  brass: (s, note_, bright) => {
    s.tone({ ...note_, shape: 'saw', attack: 0.03, release: 0.07, vibrato: [5, 0.004] });
    s.tone({ ...note_, freq: note_.freq * 1.004, shape: 'saw', gain: note_.gain * bright, attack: 0.04, release: 0.07 });
  },
  piano: (s, { length, ...note_ }, bright) => s.ring({ ...note_, length: length * 2.6, decay: 0.8, partials: [[1, 1], [2, 0.4 * bright + 0.1], [3, 0.14], [4.02, 0.06]], release: 0.25 }),
};

/** One stretch of music in one mood, from `from` to `to` seconds, added to both channels. */
function playMood([left, right], rate, theme, seed, { mood, from, to }, last) {
  const style = MOODS[mood];
  const random = createRandom(`${seed}|${mood}|${from.toFixed(2)}`);
  const step = 30 / (theme.tempo * style.pace); // An eighth, in seconds.
  const bar = step * 8;
  const end = to + (last ? 0 : 0.9); // Notes ring on into the next mood.
  const start = Math.round(from * rate);
  const length = Math.min(left.length - start, Math.ceil((end - from) * rate));
  if (length <= 0) return;
  const channels = [new Float32Array(length), new Float32Array(length), new Float32Array(length)];
  const [center, wideLeft, wideRight] = channels.map((channel) => new Synth(channel, rate, random));
  const pitch = (degree, octave = 0) => {
    const size = style.scale.length;
    const index = ((degree % size) + size) % size;
    return note(theme.key + style.scale[index] + 12 * (Math.floor(degree / size) + octave));
  };

  for (let i = 0; from + i * bar < to; i += 1) {
    const at = i * bar;
    const root = style.chords[(i + theme.turn) % 4];
    const quiet = i % 8 === 7 ? 0.6 : 1; // Takes a breath every eight bars.

    if (style.pad) [0, 2, 4].forEach((third, voice) => {
      const pad = { at, length: bar * 1.06, gain: style.pad * 0.16, attack: bar * 0.22, release: bar * 0.3, shape: mood === 'horror_dark' ? 'saw' : 'triangle' };
      wideLeft.tone({ ...pad, freq: pitch(root + third, 1) * (1 - 0.0015 * voice) });
      wideRight.tone({ ...pad, freq: pitch(root + third, 1) * (1 + 0.0022 * voice) });
    });

    const bass = (beat, size, degree = root, gain = 0.34) => center.tone({
      at: at + beat * step, length: step * size, freq: pitch(degree, 0), shape: 'triangle', gain: gain * quiet, attack: 0.008, release: 0.05,
    });
    switch (style.bass) {
      case 'bounce': bass(0, 1.2); bass(4, 1.2, root + 4); [2, 6].forEach((beat) => bass(beat, 0.5, root + 7, 0.15)); break;
      case 'drive': times(8, (beat) => bass(beat, 0.8, root, beat % 4 ? 0.26 : 0.38)); break;
      case 'pulse': [0, 3, 6].forEach((beat) => bass(beat, 0.9)); break;
      case 'long': bass(0, 7.6, root, 0.26); break;
      default: center.tone({ at, length: bar * 1.04, freq: pitch(root, 0) / 2, shape: 'saw', gain: 0.24, attack: bar * 0.2, release: bar * 0.2 });
    }

    const swung = (beat) => at + (beat + (beat % 2 ? theme.swing : 0)) * step;
    style.steps.forEach((plays, beat) => {
      if (!plays || (quiet < 1 && beat > 3)) return;
      const degree = theme.melody[(i % 4) * 8 + beat] + root;
      const side = beat % 2 ? wideLeft : wideRight;
      for (const [synth, gain] of [[center, 0.16], [side, 0.07]]) LEADS[style.lead](synth, { at: swung(beat), length: step * 1.5, freq: pitch(degree, style.octave + 1), gain }, theme.bright);
    });
    // The accompaniment enters after the first four bars.
    if (i > 3 && !['brass', 'bell'].includes(style.lead)) times(8, (beat) => {
      LEADS.pluck(beat % 2 ? wideRight : wideLeft, { at: swung(beat), length: step, freq: pitch(root + theme.arpeggio[beat % 4], 1), gain: 0.05 }, theme.bright);
    });

    const hit = style.drums;
    if (!hit) continue;
    const kick = (beat, gain = 0.5) => center.tone({ at: at + beat * step, length: 0.22, freq: [120, 42], gain: gain * hit, decay: 0.07 });
    const snare = (beat, gain = 0.26) => center.noise({ at: at + beat * step, length: 0.16, freq: 1900, gain: gain * hit, decay: 0.045, attack: 0.001 });
    const hat = (beat, gain = 0.08) => wideRight.noise({ at: swung(beat), length: 0.05, filter: 'high', freq: 7000, gain: gain * hit, decay: 0.014, attack: 0.001 });
    switch (style.kit) {
      case 'light': kick(0); kick(4, 0.35); [2, 6].forEach((beat) => snare(beat, 0.13)); [1, 3, 5, 7].forEach((beat) => hat(beat)); break;
      case 'pop': [0, 2, 4, 6].forEach((beat) => kick(beat, 0.42)); [2, 6].forEach((beat) => snare(beat)); [1, 3, 5, 7].forEach((beat) => hat(beat, 0.13)); break;
      case 'big': [0, 3, 4, 6].forEach((beat) => kick(beat, beat % 4 ? 0.4 : 0.62)); [2, 6].forEach((beat) => snare(beat, 0.34)); times(8, (beat) => hat(beat)); break;
      case 'ticks': times(4, (beat) => hat(beat * 2, 0.35)); kick(0, 0.9); break;
      default: [0, 0.7].forEach((beat) => kick(beat, 1)); // A heartbeat.
    }
  }

  const fadeIn = from > 0 ? 0.5 : 0.25;
  for (let i = 0; i < length; i += 1) {
    const t = i / rate;
    const level = Math.min(1, t / fadeIn, Math.max(0, (end - from - t) / (last ? 1.8 : 0.9)));
    left[start + i] += (channels[0][i] + channels[1][i]) * level;
    right[start + i] += (channels[0][i] + channels[2][i]) * level;
  }
}

/**
 * The background music of a whole episode: one theme per seed, which changes its mood at
 * each of `moods`, [{ t, mood }] sorted by time. Returns the samples of both channels.
 */
export function renderMusic({ seed, duration, moods = [], rate = SAMPLE_RATE }) {
  const theme = composeTheme(seed);
  const changes = moods.filter(({ mood }, i) => i === 0 || mood !== moods[i - 1].mood);
  if (!changes.length || changes[0].t > 0) changes.unshift({ t: 0, mood: changes[0]?.mood ?? DEFAULT_MOOD });
  for (const { mood } of changes) if (!Object.hasOwn(MOODS, mood)) throw new Error(`Unknown mood "${mood}". Use one of: ${MUSIC_MOODS.join(', ')}.`);
  const channels = [0, 1].map(() => new Float32Array(Math.ceil(duration * rate)));
  changes.forEach(({ t, mood }, i) => {
    playMood(channels, rate, theme, seed, { mood, from: t, to: changes[i + 1]?.t ?? duration }, i === changes.length - 1);
  });
  // Moods are equally loud as far as the listener can tell.
  let sum = 0;
  for (const channel of channels) for (const value of channel) sum += value * value;
  const level = 0.13 / Math.max(1e-6, Math.sqrt(sum / (2 * channels[0].length)));
  for (const channel of channels) for (let i = 0; i < channel.length; i += 1) channel[i] = Math.tanh(channel[i] * level);
  return channels;
}

/* ----------------------------------- Mix ---------------------------------- */

/** How loud the music is at each of `count` control steps, 100 a second. */
function duckingCurve(speech, count, silences) {
  const wanted = new Float32Array(count).fill(1);
  // Ducks just before the words and stays down through short pauses between them.
  for (const [from, to] of speech) wanted.fill(DUCKED, Math.max(0, Math.floor((from - 0.12) * 100)), Math.min(count, Math.ceil((to + 0.35) * 100)));
  let level = wanted[0] ?? 1;
  return wanted.map((goal) => {
    level += (goal - level) * (goal < level ? 0.14 : 0.03); // And back up slowly.
    return level;
  }).map((value, i) => {
    // Before a reveal the music breaks off, and is back with it at once.
    const at = i / 100;
    return silences.reduce((loud, [from, to]) => loud * (at < from - 0.06 || at > to + 0.05 ? 1 : at < from ? (from - at) / 0.06 : at > to ? (at - to) / 0.05 : 0), value);
  });
}

/**
 * Keeps effects out of the way of the words: turns down what is too loud while somebody talks,
 * only as far as needed, so quiet ones stay as they are. Changes `samples`.
 */
function makeRoomForWords(samples, speech, rate) {
  const step = Math.round(rate / 100);
  const count = Math.ceil(samples.length / step) + 1;
  const loud = Float32Array.from({ length: count }, (_, i) => {
    const end = Math.min(samples.length, (i + 1) * step);
    let sum = 0;
    for (let at = i * step; at < end; at += 1) sum += samples[at] * samples[at];
    return Math.sqrt(sum / step);
  });
  const wanted = new Float32Array(count).fill(1);
  for (const [from, to] of speech) {
    for (let i = Math.max(0, Math.floor((from - 0.05) * 100)); i < Math.min(count, Math.ceil((to + 0.08) * 100)); i += 1) {
      // The loudest moment nearby counts, so that the level does not flutter with the wave.
      let peak = 0;
      for (let near = Math.max(0, i - 4); near <= Math.min(count - 1, i + 4); near += 1) peak = Math.max(peak, loud[near]);
      if (peak > EFFECT_ROOM * VOICE_LEVEL) wanted[i] = (EFFECT_ROOM * VOICE_LEVEL) / peak;
    }
  }
  // Down within 30 ms before it is needed, and back up within about a quarter of a second.
  for (let i = count - 2; i >= 0; i -= 1) wanted[i] = Math.min(wanted[i], wanted[i + 1] + 0.3);
  for (let i = 1; i < count; i += 1) wanted[i] = Math.min(wanted[i], wanted[i - 1] + 0.04);
  for (let i = 0; i < samples.length; i += 1) {
    const at = Math.floor(i / step);
    samples[i] *= wanted[at] + (wanted[at + 1] - wanted[at]) * (i / step - at);
  }
}

/**
 * Mixes a soundtrack. `voices` are [{ at, samples }], `effects` are [{ t, name, gain,
 * length }], the music breaks off during `silences`, [from, to], and `speech` lists when somebody talks, [from, to], which ducks the music and loud effects.
 * Returns the samples of both channels, which never clip.
 */
export function mixSoundtrack({
  duration, seed, moods, voices = [], speech = [], effects = [], silences = [],
  musicVolume = 0.35, effectVolume = 0.3, fade = 5, rate = SAMPLE_RATE,
}) {
  const count = Math.round(duration * rate);
  const channels = musicVolume > 0 ? renderMusic({ seed, duration, moods, rate }) : [0, 1].map(() => new Float32Array(count));
  const ends = Math.max(0.01, Math.min(fade, duration / 5));
  const ducking = duckingCurve(speech, Math.ceil(duration * 100) + 1, silences);
  for (const channel of channels) for (let i = 0; i < count; i += 1) {
    const t = i / rate;
    // The music comes in and goes out slowly. Short videos have less time for it.
    const edge = Math.min(1, t / ends, (duration - t) / ends);
    channel[i] *= musicVolume * ducking[Math.floor(t * 100)] * edge;
  }

  const add = (targets, samples, at, gain, until = duration) => {
    const first = Math.round(at * rate);
    const last = Math.min(count, Math.round(until * rate));
    const fading = until < duration ? 0.05 * rate : 0; // Cut off without a click.
    for (let i = Math.max(0, -first); i < samples.length && first + i < last; i += 1) {
      const edge = fading ? Math.min(1, (last - first - i) / fading) : 1;
      for (const target of targets) target[first + i] += samples[i] * gain * edge;
    }
  };
  const bus = new Float32Array(count); // All effects together.
  const cache = new Map();
  for (const { t, name, gain = 1, length } of effects) {
    const key = `${name}|${length ?? ''}`;
    if (!cache.has(key)) cache.set(key, renderEffect(name, { length, rate }));
    // What still sounds when the silence before a reveal begins, ends there.
    add([bus], cache.get(key), t, gain * effectVolume, silences.find(([from]) => from > t)?.[0]);
  }
  makeRoomForWords(bus, speech, rate);
  add(channels, bus, 0, 1);
  for (const { at, samples } of voices) add(channels, samples, at, 1);

  // Loud moments are pressed below full scale instead of cut off.
  const press = (value) => {
    const size = Math.abs(value);
    return size < 0.75 ? value : Math.sign(value) * (0.75 + 0.22 * Math.tanh((size - 0.75) / 0.22));
  };
  for (const channel of channels) for (let i = 0; i < channel.length; i += 1) channel[i] = press(channel[i]);
  return channels.map((channel) => channel.subarray(0, count));
}

/* -------------------------------- Web Audio ------------------------------- */

/**
 * Plays the same sounds in a page, through the Web Audio API. Browsers only allow sound
 * after a tap or a key press.
 *
 *   const sound = createSoundEngine({ seed: 'EP-1001' });
 *   sound.playMusic(30, [{ t: 0, mood: 'horror_dark' }]);
 *   sound.play('door_creak');
 *   sound.setSpeaking(true); // Ducks the music and effects.
 */
export function createSoundEngine({ seed = 'EP-1001', context = new AudioContext(), musicVolume = 0.35, effectVolume = 0.3 } = {}) {
  const musicGain = context.createGain();
  const effectGain = context.createGain();
  musicGain.gain.value = musicVolume;
  effectGain.gain.value = effectVolume;
  for (const gain of [musicGain, effectGain]) gain.connect(context.destination);
  let music = null;

  function start(channels, output, { at = 0, loop = false } = {}) {
    const buffer = context.createBuffer(channels.length, channels[0].length, context.sampleRate);
    channels.forEach((samples, i) => buffer.copyToChannel(samples, i));
    const source = context.createBufferSource();
    Object.assign(source, { buffer, loop });
    source.connect(output);
    source.start(context.currentTime + at);
    return source;
  }

  const engine = {
    context,
    play: (name, { length, at } = {}) => start([renderEffect(name, { length, rate: context.sampleRate })], effectGain, { at }),
    stopMusic() {
      music?.stop();
      music = null;
    },
    playMusic(duration, moods) {
      engine.stopMusic();
      music = start(renderMusic({ seed, duration, moods, rate: context.sampleRate }), musicGain, { loop: true });
      return music;
    },
    setSpeaking(speaking) {
      musicGain.gain.setTargetAtTime(musicVolume * (speaking ? DUCKED : 1), context.currentTime, speaking ? 0.06 : 0.3);
      effectGain.gain.setTargetAtTime(effectVolume * (speaking ? EFFECT_ROOM : 1), context.currentTime, speaking ? 0.02 : 0.1);
    },
  };
  return engine;
}
