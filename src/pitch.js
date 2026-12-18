// Humming turns a dial. Pure maths only: the microphone is read elsewhere.
//
//   pitchOf  one frame of sound -> the note being sung, if there is one
//   Glide    a stream of notes  -> whole steps of the dial
//
// Pitch is always relative to the note a hum starts on, never absolute, so
// any voice can turn the dial from wherever it sits.

// One frame of sound -> the note being sung, if there is one.
// A normalised difference (YIN-style): how unlike itself the sound is when
// shifted by each lag. A sung note repeats, so the shift of one period gives a
// deep dip. Taking the FIRST dip under the line, not the deepest, is what keeps
// a voice rich in overtones on its own note instead of an octave off.
export function pitchOf(samples, sampleRate, { minHz = 70, maxHz = 900, floor = 0.01, clear = 0.8 } = {}) {
  const n = samples.length;
  let sq = 0;
  for (let i = 0; i < n; i++) sq += samples[i] * samples[i];
  const level = n ? Math.sqrt(sq / n) : 0;
  const none = { hz: null, level, clarity: 0 };
  if (level < floor) return none;

  // A voice needs no more than 24 kHz, and halving the rate quarters the work.
  let x = samples, sr = sampleRate;
  if (sr >= 32000) {
    x = new Float32Array(n >> 1);
    for (let i = 0; i < x.length; i++) x[i] = (samples[2 * i] + samples[2 * i + 1]) / 2;
    sr /= 2;
  }
  const m = x.length;
  const lo = Math.max(2, Math.floor(sr / maxHz));
  const hi = Math.min(Math.floor(sr / minHz), Math.floor(m / 2) - 1);
  if (hi <= lo) return none;
  const w = m - hi;

  // d[tau] divided by the running mean of d below it: 1 means "no likeness".
  // Filled only as far as needed: the search stops at the bottom of the first dip.
  const d = new Float32Array(hi + 2).fill(1);
  let run = 0, filled = 0;
  const fill = (to) => {
    for (let tau = filled + 1; tau <= to; tau++) {
      let s = 0;
      for (let j = 0; j < w; j++) { const v = x[j] - x[j + tau]; s += v * v; }
      run += s;
      d[tau] = run > 0 ? (s * tau) / run : 1;
    }
    filled = Math.max(filled, to);
  };

  const line = 1 - clear;
  let best = -1;
  fill(lo);
  for (let tau = lo; tau <= hi; tau++) {
    fill(tau + 1);
    if (d[tau] < line) {
      while (tau + 1 <= hi && (fill(tau + 2), d[tau + 1] < d[tau])) tau++; // to the bottom of this dip
      best = tau;
      break;
    }
  }
  if (best < 0) { // no clear dip: report how close the deepest one came
    let low = 1;
    for (let tau = lo; tau <= hi; tau++) low = Math.min(low, d[tau]);
    return { hz: null, level, clarity: Math.max(0, 1 - low) };
  }

  // A parabola through the dip and its neighbours finds the period between samples.
  const a = d[best - 1], b = d[best], c = d[best + 1];
  const bend = a - 2 * b + c;
  const shift = bend > 0 ? (a - c) / (2 * bend) : 0;
  const clarity = Math.max(0, Math.min(1, 1 - b));
  const hz = sr / (best + shift);
  return { hz: clarity >= clear ? hz : null, level, clarity };
}

export const SEMIS_PER_STEP = 1.5; // how far the voice slides for one step of the dial
export const semis = (hz, from) => 12 * Math.log2(hz / from);

// The nearest note to a pitch, as a musician would write it: 440 is A4.
const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export function noteName(hz) {
  const n = Math.round(semis(hz, 440)) + 69;
  return `${NOTES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`;
}

const median = (xs) => {
  const s = [...xs].sort((p, q) => p - q);
  return s[(s.length - 1) >> 1];
};

const WILD = 7;     // semitones: further than a voice slides in one frame
const AGREE = 1;    // semitones: wild readings this close together are a real jump
const TRUST = 4;    // that many wild readings in a row are believed
const STICK = 0.2;  // hysteresis, in steps, either side of a boundary

// Turns a stream of readings into dial steps.
export class Glide {
  constructor({ semisPerStep = SEMIS_PER_STEP, gapMs = 250 } = {}) {
    this.semisPerStep = semisPerStep;
    this.gapMs = gapMs;
    this.lastVoicedT = null;
    this.lastT = null;
    this.reset();
  }

  // Forget the anchor; the next voiced reading starts a new hum.
  reset() {
    this.anchor = null;
    this.first = [];   // the first readings of a hum, until there are 3
    this.recent = [];  // the last 3 trusted readings, for the median
    this.wild = [];    // far-off readings waiting to be believed
    this.smooth = null;
    this.step = 0;
  }

  // One reading: hz (number, or null when there is no voice) at time tMs.
  // Returns how many whole steps the dial should move because of it.
  feed(hz, tMs) {
    this.lastT = tMs;
    const ok = typeof hz === 'number' && Number.isFinite(hz) && hz > 0;
    if (!ok) return 0; // silence: whether the hum is over is decided when a voice returns
    if (this.lastVoicedT !== null && tMs - this.lastVoicedT >= this.gapMs) this.reset();
    this.lastVoicedT = tMs;

    // The anchor is the middle of the first three, so a scoop into the note is not counted.
    if (this.anchor === null) {
      this.first.push(hz);
      if (this.first.length === 3) {
        this.anchor = median(this.first);
        this.recent = this.first.slice();
        this.smooth = this.anchor;
      }
      return 0;
    }

    if (Math.abs(semis(hz, this.smooth)) > WILD) {
      this.wild.push(hz);
      const w = this.wild.slice(-TRUST);
      const spread = semis(Math.max(...w), Math.min(...w));
      if (w.length < TRUST || spread > AGREE) return 0; // most likely an octave error
      this.recent = w.slice(-3);
      this.wild = [];
    } else {
      this.wild = [];
      this.recent.push(hz);
      if (this.recent.length > 3) this.recent.shift();
    }

    this.smooth = median(this.recent);
    const pos = semis(this.smooth, this.anchor) / this.semisPerStep;
    const was = this.step;
    // Past the half-way mark by STICK to move on, and back by STICK to return.
    while (pos > this.step + 0.5 + STICK) this.step++;
    while (pos < this.step - 0.5 - STICK) this.step--;
    return this.step - was;
  }

  // True while a voice is sounding; a short dropout still counts.
  get voiced() {
    return this.lastVoicedT !== null && this.lastT - this.lastVoicedT < this.gapMs;
  }

  // Milliseconds since the last voiced reading; Infinity if there has never been one.
  silentFor(tMs) {
    return this.lastVoicedT === null ? Infinity : tMs - this.lastVoicedT;
  }
}
