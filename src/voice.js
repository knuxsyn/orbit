// The microphone, read on this device one moment at a time to find the note
// being hummed. Nothing is recorded, kept or sent. Each frame of sound is
// looked at once, for its pitch, and thrown away; no words are understood;
// and the page has no way to send anything anywhere (see the
// Content-Security-Policy in index.html).
//
// The microphone is only ever opened from a tap, and it is closed again when
// the check-in ends or the app leaves the screen.

import { pitchOf } from './pitch.js';

const EVERY_MS = 30; // look about thirty times a second

// How loud a sound must be before it is searched for a note: a few times the
// room's own quiet, within these limits. A fixed line would be too high for a
// soft voice on one microphone and too low for a noisy room on another.
const FLOOR_MIN = 0.003;
const FLOOR_MAX = 0.02;
const OVER_ROOM = 3;

const DENIED = ['NotAllowedError', 'SecurityError', 'PermissionDeniedError'];
const MISSING = ['NotFoundError', 'OverconstrainedError', 'DevicesNotFoundError'];

export class Mic {
  // off | asking (the device is asking the person) | on | denied | none (no microphone) | failed
  status = 'off';
  reason = ''; // the browser's own name for what went wrong, for the voice check in Vault
  #stream = null;
  #ctx = null;
  #node = null;
  #frame = null;
  #last = 0;
  #quiet = null; // the level of the room when nobody is humming

  static get possible() {
    return Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && (globalThis.AudioContext || globalThis.webkitAudioContext));
  }

  // Call from inside a tap, so the device may ask. Resolves to whether it is open.
  async open() {
    if (this.status === 'on') return true;
    if (this.status === 'asking') return false;
    this.reason = '';
    if (!Mic.possible) { this.status = 'none'; this.reason = 'NoSupport'; return false; }
    this.status = 'asking';

    // The sound engine is made now, while the tap still counts. Some browsers
    // start one only from a tap, and by the time the person has answered the
    // device's question the tap is long over.
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    let ctx = null;
    try {
      ctx = new Ctx();
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch { ctx = null; }
    this.#ctx = ctx;

    try {
      // Echo cancelling and noise removal are asked to stand down: Orbit plays
      // nothing while it listens, and noise removal takes a steady hum for
      // noise. Levelling stays on, so a soft voice is still heard; it changes
      // how loud the note is, never which note it is.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true }, video: false });
      if (this.status !== 'asking' || this.#ctx !== ctx) { // closed while the question was up
        for (const track of stream.getTracks()) track.stop();
        return false;
      }
      if (!ctx) throw Object.assign(new Error('no sound engine'), { name: 'NoEngine' });
      const node = ctx.createAnalyser();
      node.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(node); // and nowhere else: it is never played back
      if (ctx.state !== 'running') ctx.resume().catch(() => {}); // now that it is listening, a browser that held back may start
      this.#stream = stream;
      this.#node = node;
      this.#frame = new Float32Array(node.fftSize);
      this.#quiet = null;
      this.status = 'on';
      return true;
    } catch (err) {
      const name = err?.name || 'Error';
      this.close();
      this.reason = name;
      this.status = DENIED.includes(name) ? 'denied' : MISSING.includes(name) ? 'none' : 'failed';
      return false;
    }
  }

  // Open, but the browser has not let the sound engine start. The next tap does it.
  get stalled() {
    return this.status === 'on' && this.#ctx?.state !== 'running';
  }

  // Call from any tap: starts a sound engine that was held back.
  nudge() {
    if (this.#ctx && this.#ctx.state !== 'running' && this.#ctx.state !== 'closed') this.#ctx.resume().catch(() => {});
  }

  // The line a sound must cross to be searched for a note.
  get floor() {
    return Math.max(FLOOR_MIN, Math.min(FLOOR_MAX, (this.#quiet ?? 0) * OVER_ROOM));
  }

  // What is known about the microphone right now, in plain parts.
  get engine() {
    return { state: this.#ctx?.state ?? 'none', rate: this.#ctx?.sampleRate ?? null };
  }

  // The note being sung right now: { hz, level, clarity, floor }, with hz null
  // when there is no clear note. Returns null when it is not time to look
  // again, or the microphone is not open.
  read(now) {
    if (this.status !== 'on' || now - this.#last < EVERY_MS) return null;
    this.#last = now;
    if (this.#ctx.state !== 'running') return { hz: null, level: 0, clarity: 0, floor: this.floor };
    this.#node.getFloatTimeDomainData(this.#frame);
    const floor = this.floor;
    const heard = pitchOf(this.#frame, this.#ctx.sampleRate, { floor });
    // The room's quiet follows the sound down at once and up only slowly, so a
    // long hum is not mistaken for the room.
    this.#quiet = this.#quiet === null ? heard.level : Math.min(heard.level, this.#quiet * 1.002 + 1e-6);
    return { ...heard, floor };
  }

  close() {
    for (const track of this.#stream?.getTracks() || []) track.stop();
    try { this.#ctx?.close()?.catch?.(() => {}); } catch { /* already closed */ }
    this.#stream = this.#ctx = this.#node = this.#frame = null;
    this.#quiet = null;
    this.status = 'off';
  }
}
