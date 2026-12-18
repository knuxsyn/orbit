// The score. Every sound is made on the device, in the moment, from the same
// numbers as the picture. There are no audio files and nothing is downloaded.
// Every pitch has a reason, and the reasons live in tuning.js:
//
//   tone   -> the note        a solfeggio tone by its traditional meaning: 396
//                             when rough, 528 when even, 852 when radiant, with
//                             its lower octaves and a pure fifth
//   charge -> the beat        each voice is two notes a few hertz apart, so it
//                             beats like a singing bowl: slow when still, quick
//                             when electric; a closed sound opens as it rises
//   far    -> presence        louder, and 963 Hz rises above it
//   kind   -> the molecule    a named substance adds its own chord, made from
//                             its infrared peaks, fluttering at its trail rate
//                             where one is known
//   match  -> consonance      a check-in matched with symmetry adds two pure
//                             major thirds, which turn the pad's open fifths
//                             into a full chord: the more order, the sweeter
//
//   step   -> a note         each step of a dial is one note of a five-note
//                             ladder, so where the dial stands can be heard
//
// While a dial is being turned the pad follows it and swells six times a
// minute. When the third dial is kept, the notes are struck once and left to
// ring. While the microphone is open Orbit makes no sound at all, so that it
// hears the voice and not itself; it answers when the listening is over.
// Sound is never essential: nothing here can interrupt a check-in. If the
// device refuses, the reason is kept in `failed`.

import { padHz, bellHz, beatHz, tickHz, FAR_TONE, BREATH_HZ } from './tuning.js';

const VOICE_GAIN = [0.3, 0.2, 0.16, 0.1]; // low to high
const BEAT_SPREAD = [1, 1.5, 0.75, 1.25]; // each pair beats at its own pace
const THIRD = 5 / 4; // a pure major third
const THIRD_GAIN = [0.2, 0.09]; // the lower third, and the one an octave above it

export class Score {
  enabled = true;
  failed = null;
  #ctx = null;
  #n = null; // the nodes, once built
  #last = 0;
  #voice = null; // the molecule in play, if any (see tuning.js voiceFor)
  #partials = [];
  #order = 0; // 0 to 1: how much symmetry the check-in in play was matched with
  #listening = false; // the microphone is open: stay quiet

  // Whether the score can be heard right now: 'on', 'off' (switched off),
  // 'listening' (quiet because the microphone is open), or 'blocked' (switched
  // on, but the device is not letting it play). A phone on silent still reads
  // 'on': the page has no way to know.
  get status() {
    if (!this.enabled) return 'off';
    if (this.#listening) return 'listening';
    return this.#ctx?.state === 'running' ? 'on' : 'blocked';
  }

  // The microphone opened or closed. While it is open nothing here sounds.
  setListening(on) {
    this.#listening = Boolean(on);
    if (on) this.hush();
  }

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

    // The pad: four voices, each a sine and a triangle a few hertz apart.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.3;
    const pad = ctx.createGain();
    pad.gain.value = 0;
    filter.connect(pad);
    pad.connect(master);
    pad.connect(space);

    const voices = padHz(50).map((f, i) => {
      const gain = ctx.createGain();
      gain.gain.value = VOICE_GAIN[i];
      gain.connect(filter);
      const pair = ['sine', 'triangle'].map((type, k) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = f + (k ? BEAT_SPREAD[i] : 0);
        osc.connect(gain);
        osc.start();
        return osc;
      });
      return { gain, pair };
    });

    // Consonance: silent until a check-in has been matched with symmetry.
    const sweet = ctx.createGain();
    sweet.gain.value = 0;
    sweet.connect(filter);
    const base = padHz(50);
    const thirds = [base[1], base[3]].map((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f * THIRD;
      const level = ctx.createGain();
      level.gain.value = THIRD_GAIN[i];
      osc.connect(level).connect(sweet);
      osc.start();
      return osc;
    });

    const air = ctx.createOscillator();
    air.type = 'sine';
    air.frequency.value = FAR_TONE.hz;
    const airGain = ctx.createGain();
    airGain.gain.value = 0;
    air.connect(airGain).connect(pad);
    air.start();

    // A slow swell on the pad, at the pace of slow breathing.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = BREATH_HZ;
    const depth = ctx.createGain();
    depth.gain.value = 0;
    lfo.connect(depth).connect(pad.gain);
    lfo.start();

    // The molecule: its own path, outside the pad's filter so each note stays
    // clear. `mol` carries it while you hold; `strike` carries it when struck.
    const mol = ctx.createGain();
    mol.gain.value = 0;
    mol.connect(master);
    mol.connect(space);
    const strike = ctx.createGain();
    strike.gain.value = 1;
    strike.connect(master);
    strike.connect(space);
    const trem = ctx.createOscillator(); // the trail rate, as a flutter in loudness (sound only, never light)
    trem.frequency.value = 15;
    const tremHeld = ctx.createGain();
    tremHeld.gain.value = 0;
    trem.connect(tremHeld).connect(mol.gain);
    const tremStruck = ctx.createGain();
    tremStruck.gain.value = 0;
    trem.connect(tremStruck).connect(strike.gain);
    trem.start();

    this.#ctx = ctx;
    this.#n = { master, space, filter, pad, voices, sweet, thirds, airGain, depth, mol, strike, trem, tremHeld, tremStruck };
    this.#tune();
  }

  // Which molecule, if any, the next sounds carry.
  setVoice(voice) {
    if ((voice?.key ?? null) === (this.#voice?.key ?? null)) return;
    this.#voice = voice || null;
    if (this.#n) this.#safely(() => this.#tune());
  }

  // How much symmetry the sound carries (see "Match it"). None by default.
  setMatch(match) {
    const order = Math.max(0, Math.min(1, (match?.symmetry ?? 0) / 100));
    if (order === this.#order) return;
    this.#order = order;
    if (this.#n) this.#safely(() => this.#n.sweet.gain.setTargetAtTime(order, this.#ctx.currentTime, 0.3));
  }

  #tune() {
    const ctx = this.#ctx, n = this.#n, now = ctx.currentTime;
    for (const osc of this.#partials) osc.stop(now + 0.05);
    this.#partials = [];
    const v = this.#voice;
    n.tremStruck.gain.setValueAtTime(v?.trail ? 0.3 : 0, now);
    if (!v) return;
    if (v.trail) n.trem.frequency.setValueAtTime(v.trail, now);
    const total = v.partials.reduce((sum, p) => sum + p.level, 0);
    for (const p of v.partials) {
      const osc = ctx.createOscillator();
      const part = ctx.createGain();
      osc.frequency.value = p.hz;
      part.gain.value = p.level / total;
      osc.connect(part).connect(n.mol);
      osc.onended = () => part.disconnect();
      osc.start();
      this.#partials.push(osc);
    }
  }

  #shape(dims, glide) {
    const n = this.#n, now = this.#ctx.currentTime;
    const charge = (dims.charge ?? 35) / 100, far = (dims.far ?? 0) / 100;
    const beat = beatHz(dims.charge);
    const v = this.#voice;
    const hz = padHz(dims.tone);
    n.thirds[0].frequency.setTargetAtTime(hz[1] * THIRD, now, glide);
    n.thirds[1].frequency.setTargetAtTime(hz[3] * THIRD, now, glide);
    n.sweet.gain.setTargetAtTime(this.#order, now, 0.4);
    hz.forEach((f, i) => {
      const [a, b] = n.voices[i].pair;
      a.frequency.setTargetAtTime(f, now, glide);
      b.frequency.setTargetAtTime(f + beat * BEAT_SPREAD[i], now, glide);
      n.voices[i].gain.gain.setTargetAtTime(VOICE_GAIN[i] * (v && i > 1 ? 0.5 : 1), now, 0.4); // make room for the molecule
    });
    n.filter.frequency.setTargetAtTime(420 + 3400 * charge * charge, now, 0.25);
    n.depth.gain.setTargetAtTime(0.012 + 0.02 * charge, now, 0.4);
    n.airGain.gain.setTargetAtTime(0.045 * far * far, now, 0.5);
    const mol = v ? 0.02 + 0.07 * far : 0; // the further out, the more the molecule is heard
    n.mol.gain.setTargetAtTime(mol, now, 0.6);
    n.tremHeld.gain.setTargetAtTime(v?.trail ? mol * 0.35 : 0, now, 0.6);
    return 0.09 + 0.13 * far;
  }

  // a dial comes alive
  begin(dims) {
    if (this.#listening || !this.wake()) return;
    this.#safely(() => {
      const level = this.#shape(dims, 0.02);
      this.#n.pad.gain.setTargetAtTime(level, this.#ctx.currentTime, 0.5);
      this.#last = 0;
    });
  }

  // while it is turned (acts at most about twelve times a second)
  follow(dims) {
    if (!this.enabled || this.#listening || !this.#n) return;
    const now = this.#ctx.currentTime;
    if (now - this.#last < 0.08) return;
    this.#last = now;
    this.#safely(() => {
      const level = this.#shape(dims, 0.22);
      this.#n.pad.gain.setTargetAtTime(level, now, 0.5);
    });
  }

  // one step of a dial: a short note, higher as the dial rises
  tick(step, side = false) {
    if (this.#listening || !this.wake()) return;
    this.#safely(() => this.#strike(tickHz(step, side), this.#ctx.currentTime, side ? 0.035 : 0.05, 0.16, [this.#n.master, this.#n.space], false));
  }

  // a dial is kept: one soft low knock
  drop() {
    if (this.#listening || !this.wake()) return;
    this.#safely(() => {
      const ctx = this.#ctx, now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(66, now + 0.16);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.16, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      osc.connect(gain).connect(this.#n.master);
      osc.start(now);
      osc.stop(now + 0.3);
    });
  }

  // the check-in is whole: strike the notes once, and let the pad fall away
  resolve(dims) {
    if (this.#listening || !this.wake()) return;
    this.#safely(() => this.#ring(dims));
  }

  // one struck note: a tone and, for a bowl, one high inharmonic partial
  #strike(hz, at, peak, ring, outs, bowl) {
    const ctx = this.#ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + (bowl ? 0.012 : 0.04));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + ring);
    for (const out of outs) gain.connect(out);
    for (const [ratio, level] of bowl ? [[1, 1], [2.76, 0.14]] : [[1, 1]]) {
      const osc = ctx.createOscillator();
      const part = ctx.createGain();
      osc.frequency.value = hz * ratio;
      part.gain.value = level;
      osc.connect(part).connect(gain);
      osc.start(at);
      osc.stop(at + ring + 0.2);
    }
  }

  // the molecule's chord, lowest note first, struck softly
  #chord(at, peak) {
    this.#voice.partials.forEach((p, i) => this.#strike(p.hz, at + i * 0.16, peak * p.level, 4.6, [this.#n.strike], false));
  }

  #quiet(now, after, fall) {
    const n = this.#n;
    for (const param of [n.pad.gain, n.mol.gain, n.tremHeld.gain]) {
      param.cancelScheduledValues(now);
      param.setTargetAtTime(0, now + after, fall);
    }
  }

  #ring(dims) {
    const n = this.#n, now = this.#ctx.currentTime;
    const far = (dims.far ?? 0) / 100;
    this.#quiet(now, 0.15, 1.1);
    bellHz(dims.tone).forEach((hz, i) => this.#strike(hz, now + i * 0.09, (0.11 + 0.07 * far) * (1 - i * 0.12), 3.4, [n.master, n.space], true));
    if (this.#voice) this.#chord(now + 0.55, 0.06 + 0.05 * far);
  }

  // let one molecule be heard on its own, as when it is first named
  sample(voice) {
    if (!voice || !this.wake()) return;
    this.#safely(() => {
      this.setVoice(voice);
      this.#chord(this.#ctx.currentTime + 0.05, 0.1);
    });
  }

  // let the pad fall away
  hush() {
    if (!this.#n) return;
    this.#safely(() => this.#quiet(this.#ctx.currentTime, 0, 0.2));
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
