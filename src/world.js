// The living night around the orb. Nothing here is data; it is the place the
// data lives in, and it answers the orb:
//
//   specks   dormant points of light across the ground. They wake where the
//            orb's light reaches, and when a wave passes through them.
//   strands  hanging vines and rising ferns at the edges of the frame, with
//            beads of light that wake the same way.
//   motes    a few drifting seeds of light. They gather and circle the orb
//            while you hold, and scatter when you let go.
//   haze     slow, far-off colour, for depth.
//   bokeh    a few large, soft lights close to the lens and out of focus.
//   waves    rings of waking light that spread from a touch or a release.
//
// Layout is seeded, so the world is the same place every time you open it.

const TAU = Math.PI * 2;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const FADE = 1.9; // seconds for woken light to die back
const SEGS = 12;

export class World {
  constructor() {
    this.t = 0;
    this.waves = [];
    this.specks = [];
    this.strands = [];
    this.motes = [];
    this.haze = [];
    this.bokeh = [];
    this.quietBelow = 0; // above this line sit the words: light stays low behind them
  }

  layout(w, h) {
    const rand = rng(1977);
    this.w = w;
    this.h = h;

    // specks: clumped into drifts, denser low and toward the edges, thin
    // where the words sit at the top
    const count = Math.round(clamp((w * h) / 1250, 180, 540));
    this.specks = [];
    for (let guard = 0; this.specks.length < count && guard < count * 40; guard++) {
      const x = rand(), y = rand();
      const drift = 0.5 + 0.25 * Math.sin(x * 9.1 + y * 3.3) + 0.25 * Math.sin(x * 4.7 - y * 7.9 + 1.7);
      const edge = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) * 2;
      const words = y < 0.2 && x < 0.85 ? 0.35 : 1;
      if (rand() > (0.14 + 0.5 * drift * drift + 0.22 * edge + 0.22 * smooth(0.4, 1, y)) * words) continue;
      this.specks.push({
        x, y, size: 0.55 + rand() ** 2 * 1.7, depth: 0.25 + rand() * 0.55,
        kind: rand() < 0.34 ? 1 : 0, phase: rand() * TAU, tw: 0.2 + rand() * 0.55, e: 0,
      });
    }

    // strands: a vine cluster in the top right, fronds from both sides, ferns along the bottom
    const strand = o => ({
      ...o, phase: rand() * TAU, sway: 0.07 + rand() * 0.12, speed: 0.18 + rand() * 0.26,
      e: new Float32Array(SEGS + 1), pts: new Float32Array((SEGS + 1) * 2),
    });
    this.strands = [];
    const vines = Math.max(3, Math.round(w / 130));
    for (let i = 0; i < vines; i++) {
      const u = 1 - (i + rand() * 0.7) / vines * 0.24;
      this.strands.push(strand({ x: u * w, y: -8, angle: Math.PI / 2 + 0.12 + rand() * 0.2, length: h * (0.14 + rand() * 0.2), curl: 0.15 + rand() * 0.7, depth: 0.8 + rand() * 0.2, fern: false }));
    }
    for (const side of [0, 1]) {
      for (let i = 0; i < 3; i++) {
        const y = h * (0.34 + i * 0.17 + rand() * 0.08);
        const inward = side ? Math.PI : 0;
        this.strands.push(strand({ x: side ? w + 8 : -8, y, angle: inward + (side ? 1 : -1) * (0.5 + rand() * 0.5), length: Math.min(w, h) * (0.14 + rand() * 0.14), curl: (side ? -1 : 1) * (0.5 + rand() * 0.9), depth: 0.85 + rand() * 0.15, fern: true }));
      }
    }
    const ferns = Math.max(7, Math.round(w / 40));
    for (let i = 0; i < ferns; i++) {
      const u = (i + 0.15 + rand() * 0.7) / ferns;
      const side = Math.abs(u - 0.5) * 2;
      this.strands.push(strand({ x: u * w, y: h + 8, angle: -Math.PI / 2 + (u - 0.5) * 0.7 + (rand() - 0.5) * 0.3, length: h * (0.035 + 0.13 * side * side + rand() * 0.05), curl: (u < 0.5 ? -1 : 1) * (0.2 + rand() * 0.8), depth: 0.78 + rand() * 0.22, fern: rand() < 0.65 }));
    }

    // (when the screen only changes size, the seeds stay where they were)
    const before = this.motes;
    this.motes = Array.from({ length: 13 }, (_, i) => ({
      x: rand() * w, y: rand() * h, vx: 0, vy: 0, depth: 0.35 + rand() * 0.65, size: 0.6 + rand() * 0.9, phase: rand() * TAU,
      ...(before[i] && { x: Math.min(before[i].x, w), y: Math.min(before[i].y, h) }),
    }));

    this.haze = [0, 1, 0].map((kind, i) => ({
      kind, u: 0.2 + rand() * 0.6, v: 0.25 + i * 0.25 + rand() * 0.1, r: 0.55 + rand() * 0.3,
      sx: 0.021 + rand() * 0.02, sy: 0.015 + rand() * 0.02, phase: rand() * TAU,
    }));

    this.bokeh = Array.from({ length: 10 }, () => ({
      u: rand(), v: rand(), r: 22 + rand() * 40, kind: rand() < 0.5 ? 'b' : 'a', depth: 1.3 + rand() * 0.9,
      phase: rand() * TAU, alpha: 0.05 + rand() * 0.07,
    }));
  }

  // A ring of waking light, spreading from (x, y).
  pulse(x, y, strength, speed = 520, width = 90) {
    if (this.waves.length > 7) this.waves.shift();
    this.waves.push({ x, y, t0: this.t, strength, speed, width });
  }

  scatter(x, y, R) {
    for (const m of this.motes) {
      const dx = m.x - x, dy = m.y - y;
      const d = Math.hypot(dx, dy) || 1;
      const push = 170 * smooth(R * 7, R, d);
      m.vx += (dx / d) * push;
      m.vy += (dy / d) * push;
    }
  }

  // How awake a point is: light from the orb reaching it, or a wave passing.
  wake(x, y, orb) {
    let k = 0;
    if (orb.presence > 0.02) {
      const d = Math.hypot(x - orb.x, y - orb.y);
      k = orb.presence * (0.25 + 0.75 * orb.held) * smooth(orb.reach, orb.reach * 0.3, d);
    }
    for (const wv of this.waves) {
      const off = Math.abs(Math.hypot(x - wv.x, y - wv.y) - wv.speed * (this.t - wv.t0));
      if (off < wv.width) k = Math.max(k, wv.strength * (1 - off / wv.width));
    }
    return k;
  }

  // still: nothing drifts or sways, and light follows the orb with no trail.
  update(dt, orb, still) {
    if (!still) this.t += dt;
    const { w, h, t } = this;
    const reachMax = Math.hypot(w, h);
    this.waves = still ? [] : this.waves.filter(wv => wv.speed * (t - wv.t0) < reachMax + wv.width);
    const keep = still ? 0 : Math.exp(-dt / FADE);

    for (const s of this.specks) s.e = Math.max(s.e * keep, this.wake(s.x * w, s.y * h, orb));

    for (const st of this.strands) {
      const seg = st.length / SEGS;
      let x = st.x, y = st.y;
      for (let i = 0; i <= SEGS; i++) {
        const k = i / SEGS;
        const a = st.angle + st.curl * k + (still ? 0 : st.sway * k * Math.sin(t * st.speed + st.phase + i * 0.4));
        st.pts[i * 2] = x;
        st.pts[i * 2 + 1] = y;
        st.e[i] = Math.max(st.e[i] * keep, this.wake(x, y, orb));
        x += Math.cos(a) * seg;
        y += Math.sin(a) * seg;
      }
    }

    if (still) return;
    const ease = 1 - Math.exp(-dt / 0.9);
    for (const m of this.motes) {
      let tx = Math.sin(t * 0.3 + m.phase) * 7 * m.depth;
      let ty = -(4 + 7 * m.depth);
      if (orb.presence > 0.3) {
        const dx = m.x - orb.x, dy = m.y - orb.y;
        const d = Math.hypot(dx, dy) || 1;
        const ring = orb.R * 1.5 + 20 + 34 * m.depth;
        const hold = orb.gather * smooth(ring * 5, ring * 1.4, d);
        const nx = dx / d, ny = dy / d;
        const swirl = 26 + 46 * orb.charge;
        const ox = -nx * (d - ring) * 1.6 - ny * swirl;
        const oy = -ny * (d - ring) * 1.6 + nx * swirl;
        tx += (ox - tx) * hold;
        ty += (oy - ty) * hold;
      }
      m.vx += (tx - m.vx) * ease;
      m.vy += (ty - m.vy) * ease;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -30) { m.y = h + 20; m.x = (m.x * 7.31 + 97) % w; }
      if (m.x < -30) m.x = w + 20;
      if (m.x > w + 30) m.x = -20;
      if (m.y > h + 40) m.y = -20;
    }
  }

  // ---- drawing (the caller sets up additive blending) --------------------

  drawHaze(ctx, tint, cam, amount) {
    const { w, h, t } = this;
    const unit = Math.min(w, h);
    for (const z of this.haze) {
      const x = (z.u + 0.16 * Math.sin(t * z.sx + z.phase)) * w + cam.x * 0.12;
      const y = (z.v + 0.1 * Math.cos(t * z.sy + z.phase)) * h + cam.y * 0.12;
      const r = z.r * unit;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, tint(z.kind, amount));
      g.addColorStop(1, tint(z.kind, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  // Behind the words at the top, light stays low so they stay easy to read.
  quiet(x, y) {
    return y < this.quietBelow && x < this.w * 0.82 ? 0.45 : 1;
  }

  drawSpecks(ctx, sprites, cam, dim) {
    const { w, h, t } = this;
    for (const s of this.specks) {
      const x = s.x * w, y = s.y * h;
      const q = this.quiet(x, y);
      const idle = 0.1 + 0.07 * Math.sin(t * s.tw + s.phase);
      const d = (5 + 12 * s.e * q) * s.size;
      ctx.globalAlpha = clamp((idle + s.e * 0.9) * dim * q);
      ctx.drawImage(s.e * q > 0.75 ? sprites.c : sprites[s.kind ? 'b' : 'a'], x + cam.x * s.depth - d / 2, y + cam.y * s.depth - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
  }

  drawStrands(ctx, sprites, colour, cam, dim) {
    ctx.lineCap = 'round';
    for (const st of this.strands) {
      const ox = cam.x * st.depth, oy = cam.y * st.depth;
      let lit = 0;
      for (let i = 0; i <= SEGS; i++) lit += st.e[i];
      lit /= SEGS + 1;

      // the stem, and for ferns a rib of short leaves either side
      ctx.strokeStyle = colour(1, (0.1 + 0.4 * lit) * dim);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(st.pts[0] + ox, st.pts[1] + oy);
      for (let i = 1; i <= SEGS; i++) ctx.lineTo(st.pts[i * 2] + ox, st.pts[i * 2 + 1] + oy);
      if (st.fern) {
        for (let i = 2; i < SEGS; i++) {
          const x = st.pts[i * 2] + ox, y = st.pts[i * 2 + 1] + oy;
          const a = Math.atan2(st.pts[i * 2 + 3] - st.pts[i * 2 + 1], st.pts[i * 2 + 2] - st.pts[i * 2]);
          const len = (st.length / SEGS) * 1.5 * Math.sin((i / SEGS) * Math.PI);
          for (const turn of [-1.05, 1.05]) {
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(a + turn) * len, y + Math.sin(a + turn) * len);
          }
        }
      }
      ctx.stroke();

      // beads of light along it
      for (let i = 2; i <= SEGS; i += st.fern ? 2 : 1) {
        const q = this.quiet(st.pts[i * 2], st.pts[i * 2 + 1]);
        const e = st.e[i] * q;
        const d = 5 + 13 * e + (i === SEGS ? 4 : 0);
        ctx.globalAlpha = clamp((0.2 + 0.8 * e) * dim * q);
        ctx.drawImage(e > 0.8 ? sprites.c : i % 3 ? sprites.b : sprites.a, st.pts[i * 2] + ox - d / 2, st.pts[i * 2 + 1] + oy - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
    }
  }

  drawMotes(ctx, sprites, cam, dim) {
    const { t } = this;
    for (const m of this.motes) {
      const x = m.x + cam.x * m.depth, y = m.y + cam.y * m.depth;
      const beat = 0.75 + 0.25 * Math.sin(t * 0.9 + m.phase);
      const halo = 30 * m.size * m.depth;
      ctx.globalAlpha = 0.34 * beat * dim;
      ctx.drawImage(sprites.a, x - halo / 2, y - halo / 2, halo, halo);
      const core = 9 * m.size * m.depth;
      ctx.globalAlpha = 0.95 * beat * dim;
      ctx.drawImage(sprites.c, x - core / 2, y - core / 2, core, core);
    }
    ctx.globalAlpha = 1;
  }

  drawBokeh(ctx, sprites, cam, dim) {
    const { w, h, t } = this;
    for (const b of this.bokeh) {
      const v = (((b.v - t * 0.0035 * b.depth) % 1) + 1) % 1; // rising, very slowly
      const x = b.u * w + 12 * Math.sin(t * 0.07 + b.phase) + cam.x * b.depth;
      const y = v * (h + 160) - 80 + cam.y * b.depth;
      ctx.globalAlpha = b.alpha * dim * this.quiet(x, y) * (0.7 + 0.3 * Math.sin(t * 0.23 + b.phase));
      ctx.drawImage(sprites[b.kind], x - b.r, y - b.r, b.r * 2, b.r * 2);
    }
    ctx.globalAlpha = 1;
  }

  drawWaves(ctx, colour, dim) {
    ctx.lineWidth = 1;
    for (const wv of this.waves) {
      const r = wv.speed * (this.t - wv.t0);
      const life = clamp(1 - r / (Math.hypot(this.w, this.h) * 0.8));
      ctx.strokeStyle = colour(0, 0.16 * wv.strength * life * dim);
      ctx.beginPath();
      ctx.arc(wv.x, wv.y, r, 0, TAU);
      ctx.stroke();
    }
  }
}
