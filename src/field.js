// The field: the full-screen canvas, the orb in it, and the night around it
// that wakes to the orb's light.
//
// A check-in happens in one place. Touch the field and the orb comes to the
// middle; then one dial at a time is turned, and the orb is the dial:
//
//   tone    its colour                               rough ... radiant
//   charge  its pulse                                still ... electric
//   far     its size, and how much night it lights   ordinary ... another world
//
// After those three, each further side of the experience is a small orb of
// its own, turned the same way, which stays in orbit round the first. How big
// and heavy a side is, and how close in it rests, is its answer. The pull
// between them is a picture of the answers and nothing else (see orbits.js).
//
// Every dial has eleven places. The field reports the hand and nothing more:
// a drag (up, or to the right, for more), two fingers spread or twisted, a
// tap, the arrow keys. What the dial is, and what turning it means, live in
// turn.js and checkin.js, where the voice pushes the same dial.
//
// How the orb is drawn is the legend for everything else in Orbit:
//   colour = tone and charge, size = far, how far its edge and filaments
//   reach = self, grain in the air = (lack of) clear, rings = the well it
//   sits in. The world around it carries no data; it only answers: the
//   further from ordinary you are, the more of the night you light.
//
// The trajectory is drawn here too. At rest a thread joins the last few
// check-ins, each node in its own colour. In a replay the orb travels the
// thread point to point, becoming each check-in in turn.
//
// Three of the sides change the picture itself, wherever a check-in has them:
//   trails    -> fading afterimages along the way the orb came. They fade
//                smoothly; nothing here flashes.
//   symmetry  -> the filaments fall into petals and a rosette forms round the
//                orb: three folds, then four, six, eight, twelve
//   curvature -> the plain rings of the well give way to a tiling of curved
//                space, deeper and more crowded at the rim as it rises

import { palette, css, sideColour } from './color.js';
import { World } from './world.js';
import { foldOf, sidesOf, CORE, DIM_INFO, MATCH_INFO } from './model.js';
import { rosette, tiling, arcsAt } from './figures.js';
import { put, take, step as stepSides, hold, letGo, hit, sizeOf, ringOf } from './orbits.js';
import { UNIT, TOP } from './turn.js';

const REST = { tone: 50, charge: 35, far: 15, open: 35, clear: 70 };
const TAU = Math.PI * 2;
const FILAMENTS = 72; // divides by every fold the symmetry can take
const MATCHED = ['trails', 'symmetry', 'curve'];
const PLAIN = { trails: 0, symmetry: 0, curve: 0 }; // unmatched: the orb as it always was
const SHAPE = ['tone', 'charge', 'far', 'open', 'clear', ...MATCHED]; // everything about the orb that eases
const GHOST_EVERY = 0.04; // seconds between afterimages
const ARCS_MAX = 200; // the tiling stops dividing before it has more arcs than this
const TAIL = 12; // how many check-ins a replay leaves drawn behind the orb
const SLOP = 8; // pixels a finger may wander and still be a tap
const DECIDE = 0.5; // how far two fingers must twist or spread, in steps, before they are taken to mean one or the other
const SIDE_FONT = '600 12px -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif';
const ALONE = 2.3; // the stage is this many core radii from middle to edge while the orb is alone,
const COMPANY = 3.75; // and this many once it has sides, so their rings fit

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
  constructor(canvas, { onWake, onDial, onTap, onKey, onLift, onFrame }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.handlers = { onWake, onDial, onTap, onKey, onLift, onFrame };
    this.mode = 'idle'; // idle | stage (a check-in is open) | play
    this.enabled = true;
    this.insets = { top: 96, bottom: 104, side: 30 };
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => { this.reduced = e.matches; this.wake(); });

    // What is shown (cur) eases toward what should be shown (target).
    this.target = { x: 0.5, y: 0.5, presence: 0.3, veil: 0, ...REST, ...PLAIN };
    this.cur = { ...this.target };
    this.restAt = { x: 0.5, y: 0.5 };
    this.restSides = [];
    this.live = null; // the dial being turned: { key, step, settle }
    this.stage = { top: 150, bottom: 600, sides: false }; // where a check-in happens, in pixels
    this.bodies = []; // the sides in orbit (see orbits.js)
    this.lean = { x: 0, y: 0 };
    this.orb = null; // where the orb was drawn last, for finding what a finger is on
    this.pointers = new Map();
    this.two = null; // two fingers down: how far apart and at what angle they were
    this.thread = []; // the recent check-ins, oldest first
    this.playing = null; // a replay in progress
    this.ghosts = []; // where the orb has just been, for its trails
    this.clock = 0;

    this.world = new World();
    this.grain = makeGrain();
    this.sprites = { a: makeGlow(), b: makeGlow(), c: makeGlow() };
    this.spriteKey = '';
    this.tips = new Float32Array(FILAMENTS * 2);
    this.pattern = null;
    this.scale = Math.min(2, devicePixelRatio || 1);

    this.heldK = 0; // 0 at rest, 1 while a dial is being turned: how strongly the world answers
    this.staged = 0; // 0 at rest, 1 while a check-in is open: the map and the thread step back
    this.limit = 0.345; // the largest the orb may be, as a share of the screen's short side
    this.bloom = 0; // the moment a check-in becomes whole, fading
    this.intro = this.reduced ? 1 : 0; // the opening fade from dark
    this.opened = this.reduced;
    this.beat = 0; // time to the next pulse while a dial is live
    this.ripple = 5; // time to the next slow ripple at rest
    this.after = null; // the second wave of a keep
    this.slow = 0;
    this.last = 0;
    this.running = false;
    this.calm = false;

    this.resize();
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this.wake());

    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e, true));
    canvas.addEventListener('pointercancel', e => this.up(e, false));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    // Safari has a two-finger zoom and turn of its own; on the field those belong to the dial
    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) canvas.addEventListener(type, e => e.preventDefault());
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
    if (this.mode === 'stage') this.centre();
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

  // The orb of the most recent check-in rests where it was placed, with its sides.
  setRest(pt) {
    this.rest = pt ? whole(pt) : null;
    this.restSides = pt ? sidesOf(pt) : [];
    this.restAt = pt ? this.place(pt) : { x: 0.5, y: 0.5 };
    if (this.mode === 'idle') this.settle();
  }

  // Where a check-in happens: between the words at the top and whatever is
  // at the bottom. `sides` leaves room round the orb for its sides.
  setStage(top, bottom, sides = false) {
    if (!(bottom - top >= 120)) return;
    this.stage = { top, bottom, sides };
    if (this.mode === 'stage') this.centre();
    this.wake();
  }

  centre() {
    Object.assign(this.target, { x: 0.5, y: (this.stage.top + this.stage.bottom) / 2 / this.h, presence: 1 });
  }

  // A check-in opens: the orb comes to the middle, looking like `pt` so far.
  open(pt) {
    if (this.playing) this.stop();
    this.mode = 'stage';
    this.live = null;
    this.ghosts = [];
    this.centre();
    this.shape(pt);
  }

  // What the open check-in looks like now: the orb's own look, and its sides.
  shape(pt) {
    if (this.mode !== 'stage') return;
    Object.assign(this.target, whole(pt));
    this.sync(sidesOf(pt));
    this.wake();
  }

  // Which dial is being turned, if any: { key, step, settle }. `settle` runs
  // from 0 to 1 as a dial that has been left alone gets ready to keep itself.
  // A side turned for the first time buds off the orb's rim and swings out.
  setLive(live) {
    this.live = live;
    if (live && !CORE.includes(live.key)) {
      const fresh = !this.bodies.some(b => b.id === live.key);
      const b = put(this.bodies, live.key, live.step);
      if (fresh) {
        const k = (1 + sizeOf(live.step) + 0.14) / (Math.hypot(b.x, b.y) || 1);
        b.x *= k;
        b.y *= k;
      }
    }
    this.wake();
  }

  // A dial was kept, and the night answers. `big` is the third turn, when
  // the check-in has all three of its first numbers.
  thud(big = false) {
    if (this.reduced || !this.orb) return;
    const at = this.spotOf(this.live?.key);
    this.world.pulse(at.x, at.y, big ? 1 : 0.5, big ? 600 : 380, big ? 170 : 90);
    if (!big) return;
    this.bloom = 1;
    this.world.scatter(at.x, at.y, at.r);
    this.after = { at: this.world.t + 0.34, x: at.x, y: at.y };
    this.wake();
  }

  // The check-in is over: the orb goes to its place on the map.
  close() {
    this.mode = 'idle';
    this.live = null;
    this.pointers.clear();
    this.two = null;
    this.settle();
  }

  // The sides in orbit become these. One being turned stays whatever the list says.
  sync(sides) {
    const want = new Map(sides.map(side => [side.key, side.value / 10]));
    if (this.live && !CORE.includes(this.live.key)) want.set(this.live.key, this.live.step);
    for (const b of [...this.bodies]) if (!want.has(b.id)) take(this.bodies, b.id);
    for (const [id, value] of want) put(this.bodies, id, value);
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
    if (this.mode === 'stage') return false;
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
    this.sync(pts[0].sides);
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
    this.sync(this.restSides);
    this.wake();
  }

  place(dims) {
    const { top, bottom, side } = this.insets;
    const x = side + ((dims.tone ?? 50) / 100) * (this.w - 2 * side);
    const y = top + (1 - (dims.charge ?? 35) / 100) * (this.h - top - bottom);
    return { x: x / this.w, y: y / this.h };
  }

  // ---- the hand ----------------------------------------------------------

  at(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  // Where a dial is drawn: the orb itself, or one of its sides. Pixels.
  spotOf(key) {
    const o = this.orb || { x: this.w / 2, y: this.h / 2, cx: this.w / 2, cy: this.h / 2, R: 40 };
    const b = this.bodies.find(body => body.id === key);
    if (!b) return { x: o.x, y: o.y, r: o.R, side: false };
    return { x: o.cx + b.x * o.R, y: o.cy + b.y * o.R, r: Math.max(3.5, sizeOf(b.value) * o.R), side: true };
  }

  // What is under a finger: 'core', the key of a side, or null for open space.
  // Small things are given a finger's width.
  whatAt(p) {
    const o = this.orb;
    if (!o) return null;
    const side = hit(this.bodies, (p.x - o.cx) / o.R, (p.y - o.cy) / o.R, Math.max(0.25, 26 / o.R - 0.16));
    if (side) return side;
    return Math.hypot(p.x - o.x, p.y - o.y) <= Math.max(o.R * 1.3, 46) ? 'core' : null;
  }

  // how far apart the first two fingers are, and at what angle
  pair() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.max(24, Math.hypot(b.x - a.x, b.y - a.y)), a: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  get touching() { return this.pointers.size > 0; }

  down(e) {
    if (this.mode === 'play') { e.preventDefault(); this.stop(); return; } // any touch ends a replay
    if (!this.enabled) return;
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* not capturable; moves still arrive */ }
    const p = this.at(e);
    let woke = false;
    if (this.mode === 'idle') {
      this.handlers.onWake?.(); // the app opens the check-in, and this same touch can go on to turn the first dial
      if (this.mode !== 'stage') return;
      woke = true;
    }
    // with no dial live, a side can be taken hold of and pushed about
    const on = woke ? null : this.whatAt(p);
    this.pointers.set(e.pointerId, { ...p, x0: p.x, y0: p.y, far: 0, on, woke, grab: !this.live && on && on !== 'core' ? on : null, drag: false, spent: false });
    if (this.pointers.size === 2) {
      this.two = { ...this.pair(), kind: null, twist: 0, pinch: 0 };
      for (const ptr of this.pointers.values()) { ptr.spent = true; if (ptr.grab) { letGo(this.bodies, ptr.grab); ptr.grab = null; } }
    }
    this.wake();
  }

  move(e) {
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) return;
    const p = this.at(e);
    const dx = p.x - ptr.x, dy = p.y - ptr.y;
    ptr.x = p.x;
    ptr.y = p.y;
    ptr.far = Math.max(ptr.far, Math.hypot(p.x - ptr.x0, p.y - ptr.y0));

    // Two fingers: spread and twist arrive together, so the first to amount to
    // half a step is what this gesture means until the fingers lift.
    if (this.two && this.pointers.size >= 2) {
      const now = this.pair(), two = this.two;
      const pinch = Math.log(now.d / two.d);
      let twist = ((now.a - two.a) * 180) / Math.PI;
      if (twist > 180) twist -= 360; else if (twist < -180) twist += 360;
      two.d = now.d;
      two.a = now.a;
      if (two.kind) this.handlers.onDial?.(two.kind, two.kind === 'twist' ? twist : pinch);
      else {
        two.twist += twist;
        two.pinch += pinch;
        const t = Math.abs(two.twist) / UNIT.twist, s = Math.abs(two.pinch) / UNIT.pinch;
        if (Math.max(t, s) >= DECIDE) {
          two.kind = t > s ? 'twist' : 'pinch';
          this.handlers.onDial?.(two.kind, two[two.kind]);
        }
      }
      return;
    }
    if (ptr.spent) return;

    if (ptr.grab) {
      if (ptr.far > SLOP) {
        ptr.drag = true;
        const o = this.orb;
        hold(this.bodies, ptr.grab, (p.x - o.cx) / o.R, (p.y - o.cy) / o.R);
        this.wake();
      }
      return;
    }
    // One finger: a drag. Whichever way it first sets off, along or up, is the way it turns.
    if (!ptr.drag) {
      if (ptr.far <= SLOP) return;
      ptr.drag = true;
      ptr.axis = Math.abs(p.x - ptr.x0) > Math.abs(p.y - ptr.y0) ? 'x' : 'y';
      this.handlers.onDial?.('drag', ptr.axis === 'x' ? p.x - ptr.x0 : ptr.y0 - p.y);
    } else this.handlers.onDial?.('drag', ptr.axis === 'x' ? dx : -dy);
  }

  up(e, landed) {
    const ptr = this.pointers.get(e.pointerId);
    if (!ptr) return;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.two = null;
    if (ptr.grab) letGo(this.bodies, ptr.grab);
    // a touch that went nowhere is a tap; the touch that woke the field is not
    if (landed && !ptr.drag && !ptr.spent && !ptr.woke && ptr.far <= SLOP && this.mode === 'stage') this.handlers.onTap?.(ptr.on);
    if (!this.pointers.size) this.handlers.onLift?.();
    this.wake();
  }

  // Keyboard: Enter opens a check-in; arrows turn the dial, Enter keeps it,
  // Escape steps back.
  key(e) {
    if (this.mode === 'play') { if (e.key === 'Escape' || e.key === 'Enter') this.stop(); return; }
    if (!this.enabled) return;
    const turn = { ArrowUp: 1, ArrowRight: 1, '+': 1, '=': 1, ArrowDown: -1, ArrowLeft: -1, '-': -1 }[e.key];
    const keep = e.key === 'Enter' || e.key === ' ';
    if (!turn && !keep && e.key !== 'Escape') return;
    if (this.mode === 'idle') {
      if (e.key === 'Escape') return;
      e.preventDefault();
      this.handlers.onWake?.();
      if (this.mode !== 'stage' || !turn) return;
    }
    e.preventDefault();
    this.handlers.onKey?.(turn ? (turn > 0 ? 'more' : 'less') : keep ? 'keep' : 'back');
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
    const { cur, target, world, w, h } = this;
    const still = this.reduced;
    const staged = this.mode === 'stage';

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

    // The app's turn: it reads the voice here and counts down a dial left alone.
    if (staged) this.handlers.onFrame?.(now);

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
          this.sync(b.sides);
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

    // While its trails are being turned the orb drifts from side to side, so they can be seen.
    this.clock += dt;
    const drifting = staged && this.live?.key === 'trails';
    if (staged) target.x = 0.5 + (drifting && !still ? 0.13 * Math.sin(this.clock * 1.1) : 0);

    // Ease. Everything breathes toward where it should be.
    const fast = 1 - Math.exp(-ms / 320);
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
    const answer = staged ? (this.live ? 1 : 0.55) : play ? 0.8 : 0;
    if (Math.abs(answer - this.heldK) > 0.01) moving = true;
    this.heldK = lerp(this.heldK, answer, 1 - Math.exp(-ms / (staged ? 520 : 900)));
    this.staged = lerp(this.staged, staged ? 1 : 0, slow);
    this.bloom *= Math.exp(-ms / 750);
    if (this.bloom > 0.02) moving = true; else this.bloom = 0;
    if (this.intro < 1) { this.intro = Math.min(1, this.intro + dt / 2); moving = true; }

    // How big the orb may be. On the stage it has to fit, with its sides if it has any.
    const unit = Math.min(w, h);
    const room = Math.min(w / 2 - 6, (this.stage.bottom - this.stage.top) / 2);
    const limit = staged ? clamp(room / (this.stage.sides || this.bodies.length ? COMPANY : ALONE) / unit, 0.09, 0.345) : 0.345;
    this.limit = lerp(this.limit, limit, slow);

    // Where the orb is and how big, in pixels. Its size is how far out it is.
    const far = cur.far / 100, charge = cur.charge / 100;
    const breath = still ? 0 : (0.016 + 0.014 * charge) * Math.sin(world.t * TAU * (0.11 + 0.5 * charge));
    const R = unit * (0.075 + (this.limit - 0.075) * far) * (0.35 + 0.65 * cur.presence) * (1 + breath);

    // The sides pull on each other and on the orb, which leans toward its heavier company.
    this.lean = stepSides(this.bodies, dt, { still });
    const orb = {
      cx: cur.x * w, cy: cur.y * h,
      x: cur.x * w + this.lean.x * R, y: cur.y * h + this.lean.y * R, R, charge,
      presence: cur.presence * (1 - cur.veil), // behind another view the orb withdraws
      held: this.heldK,
      gather: this.live || play ? this.heldK : 0,
      reach: R * 1.4 + unit * (0.1 + (0.14 + 0.9 * far) * this.heldK),
    };
    this.orb = orb;

    // Trails: remember where the orb has just been, for as long as the trail is.
    const trails = cur.trails / 100;
    const ghosts = this.ghosts;
    while (ghosts.length && (trails < 0.02 || this.clock - ghosts[0].t > trailSpan(trails))) ghosts.shift();
    if (trails >= 0.02 && !still) {
      const lastGhost = ghosts.at(-1);
      const went = lastGhost ? Math.hypot(orb.x - lastGhost.x, orb.y - lastGhost.y) : Infinity;
      if (went > 1.5 && (!lastGhost || this.clock - lastGhost.t >= GHOST_EVERY)) ghosts.push({ x: orb.x, y: orb.y, R, t: this.clock });
    }

    // The world's own pulse: a heartbeat while a dial is live, a slow ripple at rest.
    if (!still && orb.presence > 0.05) {
      if (this.live || this.playing) {
        this.beat -= dt;
        if (this.beat <= 0) {
          this.beat = 1.3 - 0.6 * charge;
          world.pulse(orb.x, orb.y, 0.3 + 0.35 * far, 250 + 250 * charge, 64);
        }
      } else if (this.mode === 'idle') {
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
    this.draw(orb, drifting);

    const lively = staged || this.playing || moving || this.after || ghosts.length || world.waves.some(wv => wv.speed > 200);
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

  // The sides: each a small orb in its own colour, on a faint ring that shows
  // where it rests. An answer of none is an empty ring; anything more is lit.
  drawSides(orb, seen) {
    if (!this.bodies.length) return;
    const { ctx } = this;
    const { cx, cy, R } = orb;
    for (const b of this.bodies) {
      const rgb = sideColour(b.id);
      const live = this.live?.key === b.id;
      const x = cx + b.x * R, y = cy + b.y * R, r = Math.max(3.5, sizeOf(b.value) * R);
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 1;
      ctx.strokeStyle = css(rgb, (live ? 0.26 : 0.1) * seen);
      ctx.beginPath();
      ctx.arc(cx, cy, ringOf(b.value) * R, 0, TAU);
      ctx.stroke();
      const glow = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 3.2);
      glow.addColorStop(0, css(rgb, (live ? 0.5 : 0.28) * seen));
      glow.addColorStop(1, css(rgb, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(x - r * 3.2, y - r * 3.2, r * 6.4, r * 6.4);
      ctx.globalCompositeOperation = 'source-over';
      if (b.value < 0.5) {
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = css(rgb, 0.85 * seen);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.stroke();
      } else {
        const body = ctx.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
        body.addColorStop(0, css(mix(rgb, [1, 1, 1], 0.7), seen));
        body.addColorStop(0.7, css(rgb, seen));
        body.addColorStop(1, css(rgb, 0.85 * seen));
        ctx.fillStyle = body;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
    }
    // While a check-in is open each side carries its name and where it stands,
    // set just outside it, away from the orb.
    const named = this.staged * seen;
    if (named > 0.05) {
      ctx.font = SIDE_FONT;
      for (const b of this.bodies) {
        const live = this.live?.key === b.id;
        const x = cx + b.x * R, y = cy + b.y * R, r = Math.max(3.5, sizeOf(b.value) * R);
        const d = Math.hypot(b.x, b.y) || 1, ux = b.x / d, uy = b.y / d;
        const out = r + (live ? 24 : 8);
        const text = `${(DIM_INFO[b.id] || MATCH_INFO[b.id]).label} ${Math.round(live ? this.live.step : b.value)}`;
        const wide = ctx.measureText(text).width;
        ctx.textAlign = ux > 0.4 ? 'left' : ux < -0.4 ? 'right' : 'center';
        ctx.textBaseline = uy > 0.4 ? 'top' : uy < -0.4 ? 'bottom' : 'middle';
        const lo = ctx.textAlign === 'left' ? 6 : ctx.textAlign === 'right' ? 6 + wide : 6 + wide / 2;
        const hi = this.w - (ctx.textAlign === 'right' ? 6 : ctx.textAlign === 'left' ? 6 + wide : 6 + wide / 2);
        ctx.fillStyle = css(mix(sideColour(b.id), [1, 1, 1], 0.55), (live ? 1 : 0.82) * named);
        ctx.fillText(text, clamp(x + ux * out, lo, Math.max(lo, hi)), y + uy * out);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
  }

  // The dial: ten marks round whatever is being turned, lit up to where it
  // stands. Outside them, a thin line closes as a dial left alone gets ready
  // to keep itself.
  drawDial(p, seen) {
    const { ctx, live } = this;
    const at = this.spotOf(live.key);
    const rgb = at.side ? sideColour(live.key) : p.raw.core;
    const rr = at.r + (at.side ? 9 : Math.max(13, at.r * 0.36));
    const each = TAU / TOP, gap = at.side ? 0.2 : 0.1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'butt';
    ctx.lineWidth = at.side ? 3 : 4.5;
    for (let i = 0; i < TOP; i++) {
      const from = -Math.PI / 2 + i * each + gap / 2;
      ctx.strokeStyle = i < live.step ? css(rgb, 0.96 * seen) : css(p.raw.inkSoft, 0.2 * seen);
      ctx.beginPath();
      ctx.arc(at.x, at.y, rr, from, from + each - gap);
      ctx.stroke();
    }
    if (live.settle > 0) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = css(p.raw.ink, 0.75 * seen);
      ctx.beginPath();
      ctx.arc(at.x, at.y, rr + 8, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(live.settle));
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter';
  }

  draw(orb, drifting) {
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
    // While a check-in is open the thread steps back: the orb has left the map.
    const shown = (1 - cur.veil) * (1 - this.staged);
    const run = this.playing;
    if (run) {
      this.drawThread(run.pts.slice(Math.max(0, run.i + 1 - TAIL), run.i + 1), run.moving ? { x: ox, y: oy, e: run.e, next: run.pts[run.i + 1] } : null, 0.95 * shown);
    } else if (this.thread.length > 1) {
      this.drawThread(this.thread, null, 0.62 * shown);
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
      if (this.ghosts.length || (still && trails >= 0.02 && drifting)) {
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
        if (still && drifting) {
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

      this.drawSides(orb, seen);
      if (this.live && this.mode === 'stage') this.drawDial(p, seen);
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
    const shade = (0.22 + 0.45 * far * cur.presence) * (1 - cur.veil);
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

// everything the orb needs to be drawn as this check-in: the five things it wears,
// with the usual values where one was not given, and its match if it has one
function whole(pt) {
  const out = { ...REST, ...PLAIN, ...clean(pt) };
  for (const k of MATCHED) if (pt.match?.[k] !== null && pt.match?.[k] !== undefined) out[k] = pt.match[k];
  return out;
}

// a check-in as the thread keeps it: all of the above, and its colour
function node(pt) {
  const dims = whole(pt);
  return { ...dims, rgb: palette(dims).raw.accent, sides: sidesOf(pt) };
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
