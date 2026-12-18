// The small orbs ("sides") round the core, as plain physics. Each side carries
// one answer from 0 to 10, and the answer alone decides how big and heavy it is
// and how close in it rests. Units are core radii, the core at (0, 0).
// Nothing here draws; the caller multiplies by the core's radius in pixels.

const TAU = Math.PI * 2;
const clamp10 = v => Math.min(10, Math.max(0, Number(v) || 0)) / 10;
const lerp = (a, b, t) => a + (b - a) * t;

export const sizeOf = value => lerp(0.16, 0.42, clamp10(value));
export const ringOf = value => lerp(3.1, 1.75, clamp10(value)); // stronger sits closer
export const massOf = value => lerp(0.2, 1, clamp10(value));

const GAP = 0.18;       // breathing room kept between two sides
const CLEAR = 0.12;     // and between a side and the core's rim
const SPRING = 16;      // pull back to the ring: settles in about a second
const DAMP = 8;         // 2 * sqrt(SPRING): critically damped, no ringing
const PUSH = 60;        // how firmly sides make room for each other
const TUG = 0.6;        // how strongly a heavy side draws a light one
const TUG_RANGE = 1.0;  // the tug only reaches neighbours, so sides don't all clump
const TUG_MAX = 1.2;    // caps the tug, so nothing is pulled far off its ring
const LEAN = 0.14;      // one side of 10 alone leans the core about 0.08
const LEAN_MAX = 0.12;
const SUB = 1 / 120;    // small inner steps keep the firm push stable at any frame rate

// One turn takes 40 s on the innermost ring and 70 s on the outermost.
const spinOf = r => TAU / lerp(40, 70, Math.min(1, Math.max(0, (r - 1.75) / (3.1 - 1.75))));

// The middle of the widest empty stretch of angle; the first side goes at the top.
function openAngle(bodies) {
  if (!bodies.length) return -Math.PI / 2;
  const as = bodies.map(b => Math.atan2(b.y, b.x)).sort((p, q) => p - q);
  let best = -1, at = 0;
  as.forEach((a, i) => {
    const next = i + 1 < as.length ? as[i + 1] : as[0] + TAU;
    if (next - a > best + 1e-9) { best = next - a; at = a + (next - a) / 2; }
  });
  return Math.atan2(Math.sin(at), Math.cos(at));
}

export function put(bodies, id, value) {
  const had = bodies.find(b => b.id === id);
  if (had) { had.value = value; return had; }
  const a = openAngle(bodies), r = ringOf(value);
  const b = { id, value, x: r * Math.cos(a), y: r * Math.sin(a), vx: 0, vy: 0, held: null };
  bodies.push(b);
  return b;
}

export function take(bodies, id) {
  const i = bodies.findIndex(b => b.id === id);
  if (i < 0) return false;
  bodies.splice(i, 1);
  return true;
}

export function hold(bodies, id, x, y) {
  const b = bodies.find(o => o.id === id);
  if (!b) return;
  b.held = { x, y };
  b.x = x; b.y = y; b.vx = 0; b.vy = 0;
}

export function letGo(bodies, id) {
  const b = bodies.find(o => o.id === id);
  if (b) b.held = null;
}

// The speed a side is meant to have: round the core, or none at all.
function aim(b, still) {
  const r = Math.hypot(b.x, b.y) || 1;
  if (still) return { x: 0, y: 0 };
  const w = spinOf(r);
  return { x: -b.y * w, y: b.x * w };
}

function sub(bodies, dt, still) {
  const n = bodies.length;
  const ax = new Array(n).fill(0), ay = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    if (b.held) continue;
    const r = Math.hypot(b.x, b.y) || 1e-6, ux = b.x / r, uy = b.y / r;
    const pull = SPRING * (ringOf(b.value) - r), v = aim(b, still);
    ax[i] += pull * ux + DAMP * (v.x - b.vx);
    ay[i] += pull * uy + DAMP * (v.y - b.vy);
    let tx = 0, ty = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const o = bodies[j];
      let dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy);
      // two sides in the same spot: part them along a fixed, repeatable line
      if (d < 1e-6) { dx = i < j ? 1 : -1; dy = 0; d = 1e-6; } else { dx /= d; dy /= d; }
      const reach = sizeOf(b.value) + sizeOf(o.value) + GAP;
      const mi = massOf(b.value), mj = massOf(o.value);
      // the lighter of the two gives way more
      if (d < reach) {
        const f = PUSH * (reach - d) * (2 * mj) / (mi + mj);
        ax[i] += f * dx; ay[i] += f * dy;
      } else if (d < reach + TUG_RANGE) {
        const f = TUG * mj * (1 - (d - reach) / TUG_RANGE);
        tx -= f * dx; ty -= f * dy;
      }
    }
    const t = Math.hypot(tx, ty);
    if (t > TUG_MAX) { tx *= TUG_MAX / t; ty *= TUG_MAX / t; }
    ax[i] += tx; ay[i] += ty;
  }
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    if (b.held) { b.x = b.held.x; b.y = b.held.y; b.vx = 0; b.vy = 0; continue; }
    b.vx += ax[i] * dt; b.vy += ay[i] * dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    // never into the core: stop at its rim and drop any inward speed
    const r = Math.hypot(b.x, b.y), min = 1 + sizeOf(b.value) + CLEAR;
    if (r < min) {
      const ux = r > 1e-9 ? b.x / r : 0, uy = r > 1e-9 ? b.y / r : -1;
      b.x = ux * min; b.y = uy * min;
      const inward = b.vx * ux + b.vy * uy;
      if (inward < 0) { b.vx -= inward * ux; b.vy -= inward * uy; }
    }
  }
}

// The core leans toward the heavier side of its company, a little.
function lean(bodies) {
  if (!bodies.length) return { x: 0, y: 0 };
  let x = 0, y = 0;
  for (const b of bodies) {
    const d2 = b.x * b.x + b.y * b.y || 1;
    x += (massOf(b.value) * b.x) / d2; y += (massOf(b.value) * b.y) / d2;
  }
  x *= LEAN / bodies.length; y *= LEAN / bodies.length;
  const l = Math.hypot(x, y);
  return l > LEAN_MAX ? { x: (x * LEAN_MAX) / l, y: (y * LEAN_MAX) / l } : { x, y };
}

export function step(bodies, dt, { still = false } = {}) {
  dt = Math.min(0.05, Math.max(0, Number(dt) || 0));
  if (dt > 0) {
    const k = Math.ceil(dt / SUB - 1e-9);
    for (let i = 0; i < k; i++) sub(bodies, dt / k, still);
  }
  return lean(bodies);
}

// At rest means no side is moving faster than a crawl, counting the slow turn as rest.
export function settled(bodies) {
  return bodies.every(b => {
    if (b.held) return true;
    const v = aim(b, false);
    return Math.min(Math.hypot(b.vx, b.vy), Math.hypot(b.vx - v.x, b.vy - v.y)) < 0.03;
  });
}

export function hit(bodies, x, y, slack = 0.25) {
  let best = null, bestD = Infinity;
  for (const b of bodies) {
    const d = Math.hypot(b.x - x, b.y - y);
    if (d <= sizeOf(b.value) + slack && d < bestD) { best = b.id; bestD = d; }
  }
  return best;
}
