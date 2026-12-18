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

export class Mic {
  // off | asking (the device is asking the person) | on | denied | none (no microphone) | failed
  status = 'off';
  #stream = null;
  #ctx = null;
  #node = null;
  #frame = null;
  #last = 0;

  static get possible() {
    return Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && (globalThis.AudioContext || globalThis.webkitAudioContext));
  }

  // Call from inside a tap, so the device may ask. Resolves to whether it is open.
  async open() {
    if (this.status === 'on') return true;
    if (this.status === 'asking') return false;
    if (!Mic.possible) { this.status = 'none'; return false; }
    this.status = 'asking';
    try {
      // The phone's own tidying of the sound is asked to stand down where it
      // can be: Orbit wants the note as it was sung, and plays nothing while
      // it listens, so there is no echo to cancel.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
      if (this.status !== 'asking') { // closed while the question was up
        for (const track of stream.getTracks()) track.stop();
        return false;
      }
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      const ctx = new Ctx();
      const node = ctx.createAnalyser();
      node.fftSize = 2048;
      ctx.createMediaStreamSource(stream).connect(node); // and nowhere else: it is never played back
      // A browser may hold the sound engine back until a tap it counts. Wait
      // a moment for it, then say so rather than listen to nothing.
      if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise(done => setTimeout(done, 1500))]);
      if (ctx.state !== 'running') {
        for (const track of stream.getTracks()) track.stop();
        try { ctx.close(); } catch { /* never started */ }
        this.status = 'failed';
        return false;
      }
      this.#stream = stream;
      this.#ctx = ctx;
      this.#node = node;
      this.#frame = new Float32Array(node.fftSize);
      this.status = 'on';
      return true;
    } catch (err) {
      this.close();
      this.status = ['NotAllowedError', 'SecurityError'].includes(err?.name) ? 'denied' : ['NotFoundError', 'OverconstrainedError'].includes(err?.name) ? 'none' : 'failed';
      return false;
    }
  }

  // The note being sung right now: { hz, level }, with hz null when there is
  // no clear note. Returns null when it is not time to look again, or the
  // microphone is not open.
  read(now) {
    if (this.status !== 'on' || now - this.#last < EVERY_MS) return null;
    this.#last = now;
    this.#node.getFloatTimeDomainData(this.#frame);
    return pitchOf(this.#frame, this.#ctx.sampleRate);
  }

  close() {
    for (const track of this.#stream?.getTracks() || []) track.stop();
    try { this.#ctx?.close(); } catch { /* already closed */ }
    this.#stream = this.#ctx = this.#node = this.#frame = null;
    this.status = 'off';
  }
}
