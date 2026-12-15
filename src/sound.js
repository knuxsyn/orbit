// The score. Every sound is made on the device, in the moment, from the same
// numbers as the picture. There are no audio files and nothing is downloaded.
//
//   tone   -> the chord    dark and minor when rough, open when even, major when radiant
//   charge -> brightness   a closed, soft pad when still; open and shimmering when electric
//   far    -> presence     louder, wider, with a high voice of air above it
//
// While you hold, a pad follows you. When you let go, the chord is struck once
// as bells and left to ring out. Sound is never essential: nothing here can
// interrupt a check-in. If the device refuses, the reason is kept in `failed`.

const ROOT = 146.83; // D below middle C
const CHORDS = [
  [0, 7, 15, 20], // rough: minor, with a dark sixth
  [0, 7, 15, 22], // uneasy: minor seventh
  [0, 7, 14, 19], // even: open fifths and a ninth, unresolved
  [0, 7, 16, 21], // good: major sixth
  [0, 7, 16, 23], // radiant: major seventh
];
const hz = semitones => ROOT * 2 ** (semitones / 12);
const chordFor = tone => CHORDS[Math.min(4, Math.floor((tone ?? 50) / 20))];

export class Score {
  enabled = true;
  failed = null;
  #ctx = null;
  #n = null; // the nodes, once built
  #last = 0;

  // Call from inside a touch, so the browser lets sound start.
  wake() {
    if (!this.enabled) return false;
    try {
      if (!this.#ctx) this.#build();
      if (this.#ctx.state !== 'running') this.#ctx.resume();
      return true;
    } catch (err) {
      this.failed = err;
      return false;
    }
  }

  #safely(fn) {
    try { fn(); } catch (err) { this.failed = err; }
  }

  #build() {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    const ctx = new Ctx();
    const master = ctx.createGain();
    master.gain.value = 0.8;
    const limit = ctx.createDynamicsCompressor();
    master.connect(limit).connect(ctx.destination);

    // Space: a few seconds of fading noise, used as the echo of a large place.
    const length = Math.floor(ctx.sampleRate * 3.4);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    let seed = 99;
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = (seed / 2147483648 - 1) * (1 - i / length) ** 2.8;
      }
    }
    const space = ctx.createConvolver();
    space.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    space.connect(wet).connect(master);

    // The pad: four voices, each a sine and a slightly detuned triangle.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.3;
    const pad = ctx.createGain();
    pad.gain.value = 0;
    filter.connect(pad);
    pad.connect(master);
    pad.connect(space);

    const voices = chordFor(50).map((semi, i) => {
      const gain = ctx.createGain();
      gain.gain.value = [0.3, 0.2, 0.17, 0.13][i];
      gain.connect(filter);
      return ['sine', 'triangle'].map((type, k) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = hz(semi);
        osc.detune.value = k ? 6 : -5;
        osc.connect(gain);
        osc.start();
        return osc;
      });
    });

    const air = ctx.createOscillator();
    air.type = 'sine';
    air.frequency.value = hz(24);
    const airGain = ctx.createGain();
    airGain.gain.value = 0;
    air.connect(airGain).connect(pad);
    air.start();

    // A slow swell on the pad; quicker and deeper as charge rises.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.15;
    const depth = ctx.createGain();
    depth.gain.value = 0;
    lfo.connect(depth).connect(pad.gain);
    lfo.start();

    this.#ctx = ctx;
    this.#n = { master, space, filter, pad, voices, air, airGain, lfo, depth };
  }

  #shape(dims, glide) {
    const n = this.#n, now = this.#ctx.currentTime;
    const charge = (dims.charge ?? 35) / 100, far = (dims.far ?? 0) / 100;
    chordFor(dims.tone).forEach((semi, i) => {
      for (const osc of n.voices[i]) osc.frequency.setTargetAtTime(hz(semi), now, glide);
    });
    n.filter.frequency.setTargetAtTime(420 + 3400 * charge * charge, now, 0.25);
    n.lfo.frequency.setTargetAtTime(0.12 + 4.2 * charge * charge, now, 0.4);
    n.depth.gain.setTargetAtTime(0.01 + 0.03 * charge, now, 0.4);
    n.airGain.gain.setTargetAtTime(0.05 * far * far, now, 0.5);
    return 0.09 + 0.13 * far;
  }

  // touch down
  begin(dims) {
    if (!this.wake()) return;
    this.#safely(() => {
      const level = this.#shape(dims, 0.02);
      this.#n.pad.gain.setTargetAtTime(level, this.#ctx.currentTime, 0.5);
      this.#last = 0;
    });
  }

  // while holding (called every frame; acts about twelve times a second)
  follow(dims) {
    if (!this.enabled || !this.#n) return;
    const now = this.#ctx.currentTime;
    if (now - this.#last < 0.08) return;
    this.#last = now;
    this.#safely(() => {
      const level = this.#shape(dims, 0.22);
      this.#n.pad.gain.setTargetAtTime(level, now, 0.5);
    });
  }

  // let go: strike the chord once as bells, and let the pad fall away
  resolve(dims) {
    if (!this.wake()) return;
    this.#safely(() => this.#ring(dims));
  }

  #ring(dims) {
    const ctx = this.#ctx, n = this.#n, now = ctx.currentTime;
    const far = (dims.far ?? 0) / 100;
    n.pad.gain.cancelScheduledValues(now);
    n.pad.gain.setTargetAtTime(0, now + 0.15, 1.1);
    const chord = chordFor(dims.tone);
    [...chord, chord[2] + 12].forEach((semi, i) => {
      const at = now + i * 0.09;
      const peak = (0.11 + 0.07 * far) * (1 - i * 0.12);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(peak, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 3.4);
      gain.connect(n.master);
      gain.connect(n.space);
      for (const [ratio, level] of [[1, 1], [2.76, 0.18]]) { // a bell is a tone and one high, inharmonic partial
        const osc = ctx.createOscillator();
        const part = ctx.createGain();
        osc.frequency.value = hz(semi + 12) * ratio;
        part.gain.value = level;
        osc.connect(part).connect(gain);
        osc.start(at);
        osc.stop(at + 3.6);
      }
    });
  }

  // a touch that did not become a check-in
  hush() {
    if (!this.#n) return;
    this.#safely(() => this.#n.pad.gain.setTargetAtTime(0, this.#ctx.currentTime, 0.2));
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (!on) this.hush();
  }

  // the page went to the background: stop using the audio hardware
  rest() {
    this.hush();
    this.#safely(() => this.#ctx?.suspend());
  }
}
