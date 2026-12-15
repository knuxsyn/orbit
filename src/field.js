// The field: the full-screen canvas you touch to check in, the orb that
// answers, and the night around it that wakes to the orb's light.
// One gesture reads three things.
//
//   left  <-> right   tone    (rough ... radiant)
//   down  <-> up      charge  (still ... electric)
//   how long you rest  far    (ordinary ... another world)
//                             resting takes you further out; stirring the
//                             thumb brings you back, so it can go down as well as up
//
// How the orb is drawn is the legend for everything else in Orbit:
//   colour = tone and charge, size = far, how far its edge and filaments
//   reach = open, grain in the air = (lack of) clear, rings = the well it
//   sits in. The world around it carries no data; it only answers: the
//   further from ordinary you are, the more of the night you light.
//
// The trajectory is drawn here too. At rest a thread joins the last few
// check-ins, each node in its own colour. In a replay the orb travels the
// thread point to point, becoming each check-in in turn.
//
// "Match it" adds three things a check-in may carry, drawn whenever it does:
//   trails    -> fading afterimages along the way the orb came. They fade
//                smoothly; nothing here flashes.
//   symmetry  -> the filaments fall into petals and a rosette forms round the
//                orb: three folds, then four, six, eight, twelve
//   curvature -> the plain rings of the well give way to a tiling of curved
//                space, deeper and more crowded at the rim as it rises

import { palette, css } from './color.js';
import { World } from './world.js';
import { foldOf } from './model.js';
import { rosette, tiling, arcsAt } from './figures.js';

const FORM_MS = 280; // a touch shorter than this is not a check-in
const FAR_MS = 5000; // resting this long after forming reaches "another world"
const REST = { tone: 50, charge: 35, far: 15, open: 35, clear: 70 };
const TAU = Math.PI * 2;
const FILAMENTS = 72; // divides by every fold the symmetry can take
const MATCHED = ['trails', 'symmetry', 'curve'];
const PLAIN = { trails: 0, symmetry: 0, curve: 0 }; // unmatched: the orb as it always was
const SHAPE = ['tone', 'charge', 'far', 'open', 'clear', ...MATCHED]; // everything about the orb that eases
const GHOST_EVERY = 0.04; // seconds between afterimages
const ARCS_MAX = 200; // the tiling stops dividing before it has more arcs than this
const TAIL = 12; // how many check-ins a replay leaves drawn behind the orb

const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const hash = n => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); }; // a fixed 0..1 for each n

function makeGrain() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  let seed = 7;
  for (let i = 0; i < img.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const v = 96 + ((seed >>> 24) % 128);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// A soft point of light in one colour. Every speck, bead and seed is one of
// three of these, stretched to size.
function makeGlow() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  return c;
}
function paintGlow(c, rgb) {
  const g = c.getContext('2d');
  g.clearRect(0, 0, 64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, css(rgb, 1));
  grad.addColorStop(0.16, css(rgb, 0.8));
  grad.addColorStop(0.42, css(rgb, 0.22));
  grad.addColorStop(1, css(rgb, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
}

export class Field {
  constructor(canvas, { onStart, onLive, onRelease, onTooShort }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.handlers = { onStart, onLive, onRelease, onTooShort };
    this.mode = 'idle'; // idle | held | kept | play | tune
    this.enabled = true;
    this.insets = { top: 96, bottom: 104, side: 30 };
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => { this.reduced = e.matches; this.wake(); });

    // What is shown (cur) eases toward what should be shown (target).
    this.target = { x: 0.5, y: 0.5, presence: 0.3, veil: 0, ...REST, ...PLAIN };
    this.cur = { ...this.target };
    this.restAt = { x: 0.5, y: 0.5 };
    this.hold = null;
    this.thread = []; // the recent check-ins, oldest first
    this.playing = null; // a replay in progress
    this.ghosts = []; // where the orb has just been, for its trails
    this.clock = 0;
    this.tuneAt = 0.4; // where the orb drifts while it is being matched, as a share of the height
    this.tuneRoom = 160; // and how many pixels it has above and below there

    this.world = new World();
    this.grain = makeGrain();
    this.sprites = { a: makeGlow(), b: makeGlow(), c: makeGlow() };
    this.spriteKey = '';
    this.tips = new Float32Array(FILAMENTS * 2);
    this.pattern = null;
    this.scale = Math.min(2, devicePixelRatio || 1);

    this.heldK = 0; // 0 at rest, 1 while held: how strongly the world answers
    this.bloom = 0; // the moment of letting go, fading
    this.words = 1; // 1 while the words at the top are showing, 0 while the sheet is up
    this.intro = this.reduced ? 1 : 0; // the opening fade from dark
    this.opened = this.reduced;
    this.beat = 0; // time to the next pulse while holding
    this.ripple = 5; // time to the next slow ripple at rest
    this.after = null; // the second wave of a release
    this.slow = 0;
    this.last = 0;
    this.running = false;
    this.calm = false;

    this.resize();
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.wake());

    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', () => this.cancel());
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('keydown', e => this.key(e));
    this.wake();
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    this.fit();
    this.world.layout(w, h);
    this.world.quietBelow = this.insets.top - 30;
    this.wake();
  }

  // size the drawing surface (also called when frames run slow, to draw fewer pixels)
  fit() {
    this.canvas.width = Math.round(this.w * this.scale);
    this.canvas.height = Math.round(this.h * this.scale);
    this.ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    this.pattern = this.ctx.createPattern(this.grain, 'repeat');
  }

  // ---- what the app tells the field -------------------------------------

  // The orb of the most recent check-in rests where it was placed.
  setRest(dims) {
    this.rest = dims ? whole(dims) : null;
    this.restAt = dims ? this.place(dims) : { x: 0.5, y: 0.5 };
    if (this.mode === 'idle') this.settle();
  }

  // After release: lift the orb into the top of the screen while the sheet is up.
  keep(dims) {
    this.mode = 'kept';
    this.kept = whole(dims);
    Object.assign(this.target, this.kept, { x: 0.5, y: 0.165, presence: 1 });
    this.wake();
  }

  // The strings in the sheet reshape the kept orb as they are drawn.
  reshape(patch) {
    if (this.mode !== 'kept') return;
    Object.assign(this.kept, clean(patch));
    Object.assign(this.target, this.kept);
    this.wake();
  }

  release() {
    this.mode = 'idle';
    this.settle();
  }

  // Match it: the kept orb comes down into the open and drifts from side to
  // side, so its trails can be seen while the three strings are drawn.
  tune(match, at = 0.4, room = 160) {
    if (this.mode !== 'kept') return;
    this.mode = 'tune';
    this.tuneAt = at;
    this.tuneRoom = room;
    this.setMatch(match);
  }

  setMatch(match) {
    for (const k of MATCHED) this.target[k] = match?.[k] ?? 0;
    this.wake();
  }

  // Back under the sheet, wearing the match that was kept (or none).
  endTune(match) {
    if (this.mode !== 'tune') return;
    this.mode = 'kept';
    for (const k of MATCHED) this.kept[k] = match?.[k] ?? 0;
    Object.assign(this.target, this.kept, { x: 0.5, y: 0.165, presence: 1 });
    this.wake();
  }

  // Dim the field behind a full-screen view.
  setVeil(on) {
    this.target.veil = on ? 1 : 0;
    this.wake();
  }

  // The thread: the check-ins to join up at rest, oldest first. The app chooses them.
  setThread(points) {
    this.thread = (points || []).map(node);
    this.wake();
  }

  // Replay: the orb travels through these check-ins in order. `onStep(i)` is
  // called on arriving at each, `onLive(dims)` as it changes on the way, and
  // `onDone(finished)` at the end or when it is stopped by a touch.
  play(points, { seconds = 14, onStep, onLive, onDone } = {}) {
    if (this.mode === 'held') this.cancel();
    const pts = (points || []).map(node);
    if (pts.length < 2) return false;
    // A beat at each check-in and a glide between; quicker when there are many.
    const k = Math.min(1, seconds / (pts.length * 0.9 + (pts.length - 1) * 1.6));
    // With motion reduced the orb steps from one to the next, so each one waits longer.
    const dwell = this.reduced ? Math.max(1, 2.2 * k) : Math.max(0.22, 0.9 * k);
    this.playing = { pts, i: 0, t: 0, e: 0, moving: false, dwell, travel: Math.max(0.3, 1.6 * k), onStep, onLive, onDone };
    this.mode = 'play';
    const at = this.place(pts[0]);
    for (const k of SHAPE) this.target[k] = pts[0][k];
    Object.assign(this.target, { x: at.x, y: at.y, presence: 1 });
    Object.assign(this.cur, { x: at.x, y: at.y });
    this.ghosts = [];
    onStep?.(0);
    this.wake();
    return true;
  }

  stop() {
    const play = this.playing;
    if (!play) return;
    this.playing = null;
    this.mode = 'idle';
    this.settle();
    play.onDone?.(false);
  }

  settle() {
    const r = this.rest;
    Object.assign(this.target, r || { ...REST, ...PLAIN }, { x: this.restAt.x, y: this.restAt.y, presence: r ? 0.72 : 0.3 });
    this.wake();
  }

  place(dims) {
    const { top, bottom, side } = this.insets;
    const x = side + ((dims.tone ?? 50) / 100) * (this.w - 2 * side);
    const y = top + (1 - (dims.charge ?? 35) / 100) * (this.h - top - bottom);
    return { x: x / this.w, y: y / this.h };
  }

  // ---- the gesture -------------------------------------------------------

  read(e) {
    const rect = this.canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const { top, bottom, side } = this.insets;
    return {
      x: px / this.w,
      y: py / this.h,
      tone: 100 * clamp((px - side) / (this.w - 2 * side)),
      charge: 100 * (1 - clamp((py - top) / (this.h - top - bottom))),
    };
  }

  down(e) {
    if (this.mode === 'play') { e.preventDefault(); this.stop(); return; } // any touch ends a replay
    if (!this.enabled || this.mode !== 'idle' || !e.isPrimary) return;
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* not capturable; moves still arrive */ }
    const p = this.read(e);
    this.mode = 'held';
    this.hold = { id: e.pointerId, t0: performance.now(), tPrev: performance.now(), ...p, far: 0, formed: false, path: 0, speed: 0 };
    Object.assign(this.target, { x: p.x, y: p.y, tone: p.tone, charge: p.charge, far: 0, open: REST.open, clear: REST.clear, presence: 1 });
    // Start from the touch, not from wherever the resting orb was.
    Object.assign(this.cur, { x: p.x, y: p.y, presence: 0, far: 0 });
    if (!this.reduced) this.world.pulse(p.x * this.w, p.y * this.h, 0.32, 420, 60);
    this.handlers.onStart?.({ tone: p.tone, charge: p.charge, far: 0 });
    this.wake();
  }

  move(e) {
    if (this.mode !== 'held' || e.pointerId !== this.hold.id) return;
    const p = this.read(e);
    this.hold.path += Math.hypot((p.x - this.hold.x) * this.w, (p.y - this.hold.y) * this.h); // how much the thumb has travelled
    Object.assign(this.hold, p);
  }

  up(e) {
    if (this.mode !== 'held' || e.pointerId !== this.hold.id) return;
    this.finish();
  }

  finish() {
    const hold = this.hold;
    this.hold = null;
    if (!hold.formed) {
      this.mode = 'idle';
      this.settle();
      this.handlers.onTooShort?.();
      return;
    }
    const dims = { tone: Math.round(hold.tone), charge: Math.round(hold.charge), far: Math.round(hold.far) };
    // how it was made: by touch and for how long, or with the keyboard
    const made = hold.keys ? { by: 'keys', holdMs: null } : { by: 'hold', holdMs: performance.now() - hold.t0 };
    this.restAt = { x: hold.x, y: hold.y };

    // Letting go: the light you gathered goes out through the whole night.
    if (!this.reduced) {
      const x = hold.x * this.w, y = hold.y * this.h;
      this.bloom = 1;
      this.world.pulse(x, y, 1, 600, 170);
      this.world.scatter(x, y, Math.min(this.w, this.h) * (0.075 + 0.27 * hold.far / 100));
      this.after = { at: this.world.t + 0.34, x, y };
    }
    this.handlers.onRelease?.(dims, made);
  }

  cancel() {
    if (this.mode !== 'held') return;
    this.hold = null;
    this.mode = 'idle';
    this.settle();
    this.handlers.onTooShort?.(true);
  }

  // Keyboard: arrows place, + and - set how far, Enter keeps.
  key(e) {
    if (this.mode === 'play') { if (e.key === 'Escape' || e.key === 'Enter') this.stop(); return; }
    if (!this.enabled || (this.mode !== 'idle' && this.mode !== 'held')) return;
    const step = { ArrowLeft: ['tone', -5], ArrowRight: ['tone', 5], ArrowUp: ['charge', 5], ArrowDown: ['charge', -5], '+': ['far', 5], '=': ['far', 5], '-': ['far', -5] }[e.key];
    if (!step && e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    if (!this.hold) {
      if (!step) return;
      const r = this.rest || REST;
      this.mode = 'held';
      this.hold = { id: 'keys', keys: true, formed: true, tone: r.tone, charge: r.charge, far: 20 };
      this.handlers.onStart?.({ tone: r.tone, charge: r.charge, far: 20 });
    }
    const hold = this.hold;
    if (!hold.keys) return;
    if (e.key === 'Escape') return this.cancel();
    if (e.key === 'Enter') return this.finish();
    hold[step[0]] = clamp(hold[step[0]] + step[1], 0, 100);
    Object.assign(hold, this.place(hold));
    this.wake();
  }

  // ---- time --------------------------------------------------------------

  wake() {
    if (this.running || document.hidden) return;
    this.running = true;
    requestAnimationFrame(t => this.frame(t));
  }

  frame(now) {
    // When nothing is happening the night only drifts; half the frames are plenty.
    if (this.calm && this.last && now - this.last < 30) {
      requestAnimationFrame(t => this.frame(t));
      return;
    }
    const ms = Math.min(250, now - (this.last || now));
    const dt = ms / 1000;
    const { cur, target, hold, world, w, h } = this;
    const still = this.reduced;

    // If this device cannot keep up at full sharpness, draw fewer pixels.
    if (this.last && !this.calm) {
      this.slow = ms > 28 ? this.slow + 1 : Math.max(0, this.slow - 2);
      if (this.slow > 45 && this.scale > 1) {
        this.scale = Math.max(1, this.scale - 0.5);
        this.slow = 0;
        this.fit();
      }
    }
    this.last = now;

    if (hold) {
      if (!hold.keys) {
        const held = now - hold.t0;
        if (!hold.formed && held >= FORM_MS) {
          hold.formed = true;
          if (!still) world.pulse(hold.x * w, hold.y * h, 0.5, 360, 80);
          this.beat = 0.9;
        }
        // Rest to go further out; stir to come back. A slow slide to a new
        // place roughly holds its ground; a quick stir sinks it within two seconds.
        const real = Math.min(1, (now - hold.tPrev) / 1000);
        hold.tPrev = now;
        if (hold.formed && real > 0) {
          hold.speed = lerp(hold.speed, hold.path / real, 0.5); // pixels a second
          const stir = clamp((hold.speed - 40) / 360);
          hold.far = clamp(hold.far + (100000 / FAR_MS) * (1 - 3.2 * stir) * real, 0, 100);
        }
        hold.path = 0;
      }
      Object.assign(target, PLAIN, { x: hold.x, y: hold.y, tone: hold.tone, charge: hold.charge, far: hold.far });
      this.handlers.onLive?.({ tone: hold.tone, charge: hold.charge, far: hold.far }, hold.formed);
    }

    // A replay: wait a beat at each check-in, then glide along the thread to the next.
    const play = this.playing;
    let landed = null;
    if (play) {
      play.t += dt;
      const a = play.pts[play.i], b = play.pts[play.i + 1];
      if (!play.moving && play.t >= play.dwell) {
        if (b) { play.moving = true; play.t = 0; } else landed = play;
      }
      if (play.moving) {
        const k = still ? 1 : clamp(play.t / play.travel);
        const e = k * k * (3 - 2 * k);
        const pa = this.spot(a), pb = this.spot(b), c = bow(pa, pb);
        const x = (1 - e) ** 2 * pa.x + 2 * (1 - e) * e * c.x + e * e * pb.x;
        const y = (1 - e) ** 2 * pa.y + 2 * (1 - e) * e * c.y + e * e * pb.y;
        for (const key of SHAPE) target[key] = lerp(a[key], b[key], e);
        target.x = cur.x = x / w;
        target.y = cur.y = y / h;
        play.e = e;
        if (k >= 1) {
          play.i += 1;
          play.moving = false;
          play.t = 0;
          play.e = 0;
          if (!still) world.pulse(x, y, 0.4, 300, 70);
          play.onStep?.(play.i);
        }
        play.onLive?.({ tone: target.tone, charge: target.charge, far: target.far, symmetry: target.symmetry });
      }
    }
    if (landed) {
      // The end of a replay is a small letting go.
      this.playing = null;
      this.mode = 'idle';
      if (!still) {
        this.bloom = 0.8;
        world.pulse(cur.x * w, cur.y * h, 0.8, 520, 150);
      }
      this.settle();
      queueMicrotask(() => landed.onDone?.(true));
    }

    // Being matched: a slow figure of eight, wide enough for a trail to show.
    this.clock += dt;
    if (this.mode === 'tune') {
      target.x = 0.5 + (still ? 0 : 0.13 * Math.sin(this.clock * 1.1));
      target.y = this.tuneAt + (still ? 0 : 0.025 * Math.sin(this.clock * 2.2));
    }

    // Ease. Position follows the finger tightly; everything else breathes in.
    const fast = 1 - Math.exp(-ms / (hold ? 40 : 320));
    const slow = 1 - Math.exp(-ms / 260);
    let moving = false;
    for (const k of ['x', 'y']) {
      if (Math.abs(target[k] - cur[k]) > 0.0005) moving = true;
      cur[k] = lerp(cur[k], target[k], fast);
    }
    for (const k of [...SHAPE, 'presence', 'veil']) {
      if (Math.abs(target[k] - cur[k]) > 0.05 * (k === 'presence' || k === 'veil' ? 0.02 : 1)) moving = true;
      cur[k] = lerp(cur[k], target[k], slow);
    }
    const answer = hold ? 1 : play ? 0.8 : this.mode === 'tune' ? 0.65 : this.mode === 'kept' ? 0.5 : 0;
    if (Math.abs(answer - this.heldK) > 0.01) moving = true;
    this.heldK = lerp(this.heldK, answer, 1 - Math.exp(-ms / (hold ? 520 : 900)));
    this.words = lerp(this.words, this.mode === 'kept' ? 0 : 1, slow);
    this.bloom *= Math.exp(-ms / 750);
    if (this.bloom > 0.02) moving = true; else this.bloom = 0;
    if (this.intro < 1) { this.intro = Math.min(1, this.intro + dt / 2); moving = true; }

    // Where the orb is and how big, in pixels.
    const unit = Math.min(w, h);
    const far = cur.far / 100, charge = cur.charge / 100;
    const breath = still ? 0 : (0.016 + 0.014 * charge) * Math.sin(world.t * TAU * (0.11 + 0.5 * charge));
    // While it is being matched the orb stays small enough for its whole tiling to fit.
    const limit = this.mode === 'kept' ? 0.16 : this.mode === 'tune' ? Math.min(0.13, this.tuneRoom / 3 / unit) : 0.34;
    const R = unit * Math.min(limit, 0.075 + 0.27 * far) * (0.35 + 0.65 * cur.presence) * (1 + breath);
    const orb = {
      x: cur.x * w, y: cur.y * h, R, charge,
      presence: cur.presence * (1 - cur.veil), // behind another view the orb withdraws
      held: this.heldK,
      gather: hold || play ? this.heldK : 0,
      reach: R * 1.4 + unit * (0.1 + (0.14 + 0.9 * far) * this.heldK),
    };

    // Trails: remember where the orb has just been, for as long as the trail is.
    const trails = cur.trails / 100;
    const ghosts = this.ghosts;
    while (ghosts.length && (trails < 0.02 || this.clock - ghosts[0].t > trailSpan(trails))) ghosts.shift();
    if (trails >= 0.02 && !still) {
      const lastGhost = ghosts.at(-1);
      const went = lastGhost ? Math.hypot(orb.x - lastGhost.x, orb.y - lastGhost.y) : Infinity;
      if (went > 1.5 && (!lastGhost || this.clock - lastGhost.t >= GHOST_EVERY)) ghosts.push({ x: orb.x, y: orb.y, R, t: this.clock });
    }

    // The world's own pulse: a heartbeat while you hold, a slow ripple at rest.
    if (!still && orb.presence > 0.05) {
      if (hold?.formed || this.playing) {
        this.beat -= dt;
        if (this.beat <= 0) {
          this.beat = 1.3 - 0.6 * charge;
          world.pulse(orb.x, orb.y, 0.3 + 0.35 * far, 250 + 250 * charge, 64);
        }
      } else if (!hold && this.mode === 'idle') {
        this.ripple -= dt;
        if (this.ripple <= 0) {
          this.ripple = 9 + 3 * Math.sin(world.t);
          world.pulse(orb.x, orb.y, 0.22 + 0.22 * orb.presence, 105, 130);
        }
      }
      if (!this.opened && this.intro > 0.3) {
        this.opened = true;
        world.pulse(orb.x, orb.y, 0.75, 300, 150); // the night wakes as it opens
      }
    }
    if (this.after && world.t >= this.after.at) {
      world.pulse(this.after.x, this.after.y, 0.55, 400, 120);
      this.after = null;
    }

    world.update(dt, orb, still);
    this.draw(orb);

    const lively = hold || this.playing || moving || this.after || ghosts.length || (this.mode === 'tune' && !still) || world.waves.some(wv => wv.speed > 200);
    if (document.hidden || (!lively && (still || cur.veil > 0.98))) {
      this.running = false;
      this.calm = false;
      this.last = 0;
      return;
    }
    this.calm = !lively;
    requestAnimationFrame(t => this.frame(t));
  }

  // ---- drawing -----------------------------------------------------------

  // The palette for what is on screen, with the three lights repainted when it changes.
  look(cur) {
    const p = palette(cur);
    const key = `${Math.round(cur.tone / 2)}|${Math.round(cur.charge / 4)}`;
    if (key !== this.spriteKey) {
      this.spriteKey = key;
      paintGlow(this.sprites.a, p.raw.accent);
      paintGlow(this.sprites.b, p.raw.second);
      paintGlow(this.sprites.c, p.raw.core);
    }
    return p;
  }

  // where a check-in sits on screen, in pixels
  spot(dims) {
    const at = this.place(dims);
    return { x: at.x * this.w, y: at.y * this.h };
  }

  // Join check-ins in order. Each stretch bows a little to one side, so a path
  // that goes out and comes back draws a loop instead of hiding itself. Older
  // stretches are fainter. `tip` is an unfinished last stretch, to the orb.
  drawThread(nodes, tip, alpha) {
    if (alpha < 0.01 || !nodes.length) return;
    const { ctx } = this;
    const at = nodes.map(n => ({ ...this.spot(n), n }));
    const count = at.length + (tip ? 1 : 0);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.3;
    const stretch = (a, c, to, rgbTo, i) => {
      const k = alpha * (0.2 + 0.55 * (count > 1 ? i / (count - 1) : 1));
      const line = ctx.createLinearGradient(a.x, a.y, to.x, to.y);
      line.addColorStop(0, css(a.n.rgb, k));
      line.addColorStop(1, css(rgbTo, k));
      ctx.strokeStyle = line;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(c.x, c.y, to.x, to.y);
      ctx.stroke();
    };
    for (let i = 1; i < at.length; i++) stretch(at[i - 1], bow(at[i - 1], at[i]), at[i], at[i].n.rgb, i);
    if (tip) {
      const a = at.at(-1), b = this.spot(tip.next), c = bow(a, b);
      // the part of a curve travelled so far is a curve too, with its own control point
      stretch(a, { x: lerp(a.x, c.x, tip.e), y: lerp(a.y, c.y, tip.e) }, tip, a.n.rgb, count - 1);
    }
    at.forEach((q, i) => {
      const age = count > 1 ? i / (count - 1) : 1;
      ctx.fillStyle = css(q.n.rgb, alpha * (0.35 + 0.6 * age));
      ctx.beginPath();
      ctx.arc(q.x, q.y, 2.4 + 4.6 * (q.n.far / 100), 0, TAU);
      ctx.fill();
    });
  }

  draw(orb) {
    const { ctx, w, h, cur, world, sprites } = this;
    const p = this.look(cur);
    const t = world.t;
    const far = cur.far / 100, charge = cur.charge / 100, open = cur.open / 100, clear = cur.clear / 100;
    const trails = cur.trails / 100, curve = cur.curve / 100;
    const fold = foldOf(cur.symmetry), order = fold ? cur.symmetry / 100 : 0;
    const { x: ox, y: oy, R } = orb;
    const seen = orb.presence;
    const still = this.reduced;
    const bloom = this.bloom;
    const dim = 1 - 0.3 * cur.veil;
    const light = (kind, alpha) => css(kind ? p.raw.second : p.raw.accent, alpha);

    // The camera leans a little away from the orb, so near things slide past far ones.
    const cam = {
      x: (0.5 - cur.x) * 28 + (still ? 0 : 5 * Math.sin(t * 0.11)),
      y: (0.5 - cur.y) * 28 + 30 * cur.veil + (still ? 0 : 4 * Math.sin(t * 0.083 + 1)),
    };

    // The room. Its colour is the state; it fills as you go further out.
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const room = ctx.createRadialGradient(ox, oy, 0, ox, oy, Math.max(w, h) * 0.95);
    room.addColorStop(0, css(mix(p.raw.ground, p.raw.orb, 0.1 + 0.22 * far * cur.presence)));
    room.addColorStop(0.45, p.ground);
    room.addColorStop(1, p.deep);
    ctx.fillStyle = room;
    ctx.fillRect(0, 0, w, h);

    // Darker toward the corners, so the light at the edges has night to glow against.
    const corner = ctx.createRadialGradient(w / 2, h * 0.48, Math.min(w, h) * 0.42, w / 2, h * 0.48, Math.hypot(w, h) * 0.6);
    corner.addColorStop(0, 'rgb(0 0 0 / 0)');
    corner.addColorStop(1, 'rgb(0 0 0 / 0.5)');
    ctx.fillStyle = corner;
    ctx.fillRect(0, 0, w, h);

    // From here on, light adds to light.
    ctx.globalCompositeOperation = 'lighter';
    world.drawHaze(ctx, light, cam, (0.05 + 0.1 * far * cur.presence) * dim);
    const floor = ctx.createLinearGradient(0, h, 0, h * 0.6);
    floor.addColorStop(0, light(1, (0.1 + 0.1 * far) * dim));
    floor.addColorStop(1, light(1, 0));
    ctx.fillStyle = floor;
    ctx.fillRect(0, h * 0.6, w, h * 0.4);
    world.drawSpecks(ctx, sprites, cam, dim);

    // The thread: where the last check-ins were, or the path of a replay so far.
    const shown = (1 - cur.veil) * this.words;
    const run = this.playing;
    if (run) {
      this.drawThread(run.pts.slice(Math.max(0, run.i + 1 - TAIL), run.i + 1), run.moving ? { x: ox, y: oy, e: run.e, next: run.pts[run.i + 1] } : null, 0.95 * shown);
    } else if (this.mode !== 'tune' && (this.thread.length > 1 || (this.thread.length && this.hold))) {
      this.drawThread(this.thread, this.hold?.formed ? { x: ox, y: oy, e: 1, next: cur } : null, (this.hold ? 0.5 : 0.62) * shown);
    }

    if (seen > 0.01) {
      // The well: contour rings, closer together near the orb. Charge makes them tremble.
      const rings = 2 + Math.round(far * 5);
      ctx.lineWidth = 1;
      for (let k = 1; k <= rings; k++) {
        const rr = R * (1.16 + 0.3 * k ** 1.5);
        ctx.strokeStyle = css(p.raw.accent, 0.3 * seen * (1 - 0.8 * curve) * (1 - (k - 1) / (rings + 1)) ** 1.4);
        ctx.beginPath();
        const amp = still ? 0 : rr * 0.014 * charge * charge;
        if (amp < 0.15) {
          ctx.arc(ox, oy, rr, 0, TAU);
        } else {
          for (let i = 0; i <= 72; i++) {
            const a = (i / 72) * TAU;
            const wob = amp * (Math.sin(a * 5 + t * (2 + 5 * charge) + k) + 0.6 * Math.sin(a * 9 - t * (3 + 6 * charge) + k * 2));
            const x = ox + (rr + wob) * Math.cos(a), y = oy + (rr + wob) * Math.sin(a);
            if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          }
        }
        ctx.stroke();
      }

      // Curvature: the well becomes a picture of curved space. Each level of
      // arcs is half the size of the last and nearer the rim; the last one
      // arrives gradually, so the string feels continuous.
      if (curve > 0.02) {
        const sides = fold || 3;
        const disc = R * (1.9 + 1.1 * curve);
        const depth = Math.min(curve * 4, Math.log2(ARCS_MAX / sides));
        const turn = still ? 0 : -t * 0.02;
        ctx.lineWidth = 0.8;
        for (let level = 0; level <= Math.ceil(depth) && arcsAt(sides, level) <= ARCS_MAX; level++) {
          const arriving = clamp(depth - level + 1);
          ctx.strokeStyle = light(level % 2, (0.16 + 0.34 * curve) * arriving * (1 - 0.1 * level) * seen);
          ctx.beginPath();
          tiling(ctx, ox, oy, disc, sides, level, turn);
          ctx.stroke();
        }
        ctx.strokeStyle = css(p.raw.accent, 0.28 * curve * seen);
        ctx.beginPath();
        ctx.arc(ox, oy, disc, 0, TAU);
        ctx.stroke();
      }

      // Symmetry: three rosettes round the orb, turning slowly against each other.
      if (order > 0) {
        const turn = still ? 0 : t * 0.03;
        ctx.lineWidth = 0.9;
        [[1.34, 0.08, 1, 0], [1.86, 0.16, -0.7, 1], [2.5, 0.22, 0.45, 0]].forEach(([size, depth, pace, offset], i) => {
          ctx.strokeStyle = light(i % 2, (0.5 - 0.1 * i) * order * seen);
          ctx.beginPath();
          rosette(ctx, ox, oy, R * size, fold, depth * (0.4 + 0.6 * order), turn * pace + offset * Math.PI / fold);
          ctx.stroke();
        });
      }

      // Trails: afterimages along the way it came, fading smoothly as they age.
      if (this.ghosts.length || (still && trails >= 0.02 && this.mode === 'tune')) {
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        glow.addColorStop(0, css(p.raw.core, 0.9));
        glow.addColorStop(0.4, css(p.raw.orb, 0.55));
        glow.addColorStop(1, css(p.raw.orb, 0));
        ctx.fillStyle = glow;
        const ghost = (x, y, size, alpha) => {
          if (alpha < 0.004) return;
          ctx.globalAlpha = alpha;
          ctx.setTransform(this.scale * size, 0, 0, this.scale * size, this.scale * x, this.scale * y);
          ctx.beginPath();
          ctx.arc(0, 0, 1, 0, TAU);
          ctx.fill();
        };
        const span = trailSpan(trails);
        for (const g of this.ghosts) {
          const age = clamp((this.clock - g.t) / span);
          ghost(g.x, g.y, g.R * (1.05 - 0.25 * age), 0.2 * trails * (1 - age) ** 1.5 * seen);
        }
        // With motion reduced the orb stays put, so the trail is drawn as a still fan beside it.
        if (still && this.mode === 'tune') {
          for (let k = 1; k <= 6; k++) ghost(ox - k * R * 0.55 * trails, oy, R * (1.05 - 0.04 * k), 0.34 * trails * (1 - k / 7) ** 1.5 * seen);
        }
        ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);
        ctx.globalAlpha = 1;
      }

      // Light thrown into the room, swelling for a moment when you let go.
      const throwR = R * (2.6 + 1.6 * open) * (1 + 0.7 * bloom);
      const halo = ctx.createRadialGradient(ox, oy, R * 0.6, ox, oy, throwR);
      halo.addColorStop(0, css(p.raw.orb, (0.18 + 0.16 * far + 0.2 * bloom) * seen));
      halo.addColorStop(1, css(p.raw.orb, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(ox - throwR, oy - throwR, throwR * 2, throwR * 2);

      // A thin streak across the lens, as a bright thing gets on film. It grows with far.
      const streak = R * (2.2 + 4.2 * far + 3 * bloom);
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(1, 0.014 + 0.008 * charge);
      const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, streak);
      flare.addColorStop(0, css(p.raw.core, (0.08 + 0.24 * far + 0.26 * bloom) * seen));
      flare.addColorStop(0.35, css(p.raw.accent, (0.04 + 0.1 * far + 0.12 * bloom) * seen));
      flare.addColorStop(1, css(p.raw.accent, 0));
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(0, 0, streak, 0, TAU);
      ctx.fill();
      ctx.restore();

      // Filaments: short and close on a closed self, long and far-reaching on an open one.
      // Fine as hair, every one a different length, all leaning the same way round.
      const reachOut = R * (0.14 + 1.55 * open);
      ctx.lineWidth = 0.7;
      ctx.lineCap = 'round';
      ctx.strokeStyle = css(p.raw.accent, 0.3 * seen);
      ctx.beginPath();
      for (let i = 0; i < FILAMENTS; i++) {
        const spin = still ? 0 : t * 0.02;
        const a = ((i + (hash(i + 91) - 0.5) * (1 - order)) / FILAMENTS) * TAU + spin;
        // with symmetry the lengths stop being each their own and follow the petals
        const vary = lerp(0.28 + 0.72 * hash(i), 0.6 + 0.4 * Math.cos(fold * (a - spin)), order);
        const sway = still ? 0 : (0.1 + 0.3 * charge) * Math.sin(t * (0.5 + 1.6 * charge) + i * 2.1);
        const lean = 0.17 * vary + sway * 0.36;
        const r0 = R * 0.9, r1 = R + reachOut * vary, rm = lerp(r0, r1, 0.55);
        const tipX = ox + Math.cos(a + lean) * r1, tipY = oy + Math.sin(a + lean) * r1;
        ctx.moveTo(ox + Math.cos(a) * r0, oy + Math.sin(a) * r0);
        ctx.quadraticCurveTo(ox + Math.cos(a + lean * 0.3) * rm, oy + Math.sin(a + lean * 0.3) * rm, tipX, tipY);
        this.tips[i * 2] = tipX;
        this.tips[i * 2 + 1] = tipY;
      }
      ctx.stroke();
      ctx.globalAlpha = 0.75 * seen;
      for (let i = 0; i < FILAMENTS; i += 3) {
        const d = 3 + 3 * hash(i + 7);
        ctx.drawImage(sprites.c, this.tips[i * 2] - d / 2, this.tips[i * 2 + 1] - d / 2, d, d);
      }
      ctx.globalAlpha = 1;

      // The orb. A closed self has a definite edge; an open one has none.
      ctx.globalCompositeOperation = 'source-over';
      const reach = R * (1 + 1.15 * open);
      const edge = (1 - 0.8 * open) * (R / reach);
      const body = ctx.createRadialGradient(ox, oy - R * 0.12, 0, ox, oy, reach);
      body.addColorStop(0, css(p.raw.core, seen));
      body.addColorStop(Math.max(0.02, edge * 0.5), css(mix(p.raw.core, p.raw.orb, 0.75), seen));
      body.addColorStop(Math.max(0.04, edge * 0.97), css(p.raw.orb, 0.96 * seen));
      body.addColorStop(Math.min(1, Math.max(0.06, edge + 0.012 + 0.9 * open * (1 - edge))), css(p.raw.orb, 0));
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(ox, oy, reach, 0, TAU);
      ctx.fill();
      ctx.globalCompositeOperation = 'lighter';

      // Its heart, beating with charge.
      const heart = R * (1.05 + (still ? 0 : 0.16 * Math.sin(t * (1.3 + 4.5 * charge))));
      ctx.globalAlpha = 0.5 * seen;
      ctx.drawImage(sprites.c, ox - heart / 2, oy - R * 0.12 - heart / 2, heart, heart);
      ctx.globalAlpha = 1;
    }

    world.drawMotes(ctx, sprites, cam, dim * (0.6 + 0.4 * (1 - cur.veil)));
    world.drawStrands(ctx, sprites, light, cam, dim);
    world.drawBokeh(ctx, sprites, cam, dim);
    world.drawWaves(ctx, light, dim * (1 - cur.veil));
    ctx.globalCompositeOperation = 'source-over';

    // Fog: a veil of the room's own colour, then grain in the air.
    const fog = 1 - clear;
    if (fog > 0.02) {
      ctx.globalAlpha = 0.34 * fog * fog;
      ctx.fillStyle = p.ground;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 0.05 + 0.2 * fog ** 1.4;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = this.pattern;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';

    // A little night kept behind the words at the top; more of it as the scene brightens.
    const shade = (0.22 + 0.45 * far * cur.presence) * this.words * (1 - cur.veil);
    if (shade > 0.01) {
      const top = ctx.createLinearGradient(0, 0, 0, this.insets.top + 10);
      top.addColorStop(0, css(p.raw.deep, shade));
      top.addColorStop(0.55, css(p.raw.deep, shade * 0.7));
      top.addColorStop(1, css(p.raw.deep, 0));
      ctx.fillStyle = top;
      ctx.fillRect(0, 0, w, this.insets.top + 10);
    }

    // Behind another view the night recedes but keeps its colour.
    if (cur.veil > 0.01) {
      ctx.globalAlpha = 0.5 * cur.veil;
      ctx.fillStyle = p.deep;
      ctx.fillRect(0, 0, w, h);
    }

    // The opening: up from dark.
    if (this.intro < 1) {
      ctx.globalAlpha = (1 - this.intro) ** 1.6;
      ctx.fillStyle = p.deep;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 1;
  }
}

// everything the orb needs to be drawn as this check-in: its five dimensions,
// with the usual values where one was not given, and its match if it has one
function whole(pt) {
  const out = { ...REST, ...PLAIN, ...clean(pt) };
  for (const k of MATCHED) if (pt.match?.[k] !== null && pt.match?.[k] !== undefined) out[k] = pt.match[k];
  return out;
}

// a check-in as the thread keeps it: all of the above, and its colour
function node(pt) {
  const dims = whole(pt);
  return { ...dims, rgb: palette(dims).raw.accent };
}

// how many seconds of the orb's path a trail keeps
const trailSpan = trails => 0.2 + 1.5 * trails;

// the control point that bows a stretch of thread to one side
function bow(a, b) {
  return { x: (a.x + b.x) / 2 + (b.y - a.y) * 0.2, y: (a.y + b.y) / 2 - (b.x - a.x) * 0.2 };
}

function clean(dims) {
  const out = {};
  for (const k of ['tone', 'charge', 'far', 'open', 'clear']) if (dims[k] !== null && dims[k] !== undefined) out[k] = dims[k];
  return out;
}
