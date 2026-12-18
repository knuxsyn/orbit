// A check-in is a colour. This file is the only place that decides which.
// The palette is a glowing night: everything lives between violet and cyan.
//
//   tone   -> hue and light   deep violet (rough), blue (even), bright cyan-green (radiant)
//   charge -> vividness       still is muted, electric is saturated and brighter
//   far    -> the room        the further from ordinary, the more the night fills with it
//
// Everything is computed in OKLCH, so equal steps look like equal steps, then
// pulled inside sRGB by giving up chroma (never hue).

const HUE_ROUGH = 300;
const HUE_SWEEP = -135; // 300 -> 165: violet, indigo, blue, cyan, cyan-green
const HUE_NIGHT = 250; // the dark itself leans blue whatever the state

export function hueOf(tone) {
  return HUE_ROUGH + (HUE_SWEEP * tone) / 100;
}

// The companion colour: the other end of the range, so cyan light sits among
// violet life and violet light among cyan.
export function companionOf(hue) {
  const mirror = HUE_ROUGH + (HUE_ROUGH + HUE_SWEEP) - hue;
  return Math.abs(mirror - hue) < 50 ? hue + 70 : mirror;
}

export function oklchToLinear(L, C, hDeg) {
  const h = (hDeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const EPS = 1e-4;
const inGamut = rgb => rgb.every(v => v >= -EPS && v <= 1 + EPS);
const gamma = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp01 = v => Math.max(0, Math.min(1, v));

// OKLCH -> gamma-encoded sRGB in 0..1, reducing chroma until it fits.
export function toSrgb(L, C, h) {
  let lin = oklchToLinear(L, C, h);
  if (!inGamut(lin)) {
    let lo = 0, hi = C;
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinear(L, mid, h))) lo = mid; else hi = mid;
    }
    lin = oklchToLinear(L, lo, h);
  }
  return lin.map(v => clamp01(gamma(clamp01(v))));
}

export function css(rgb, alpha = 1) {
  const [r, g, b] = rgb.map(v => Math.round(v * 255));
  return alpha >= 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`;
}

const linear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

// WCAG contrast ratio between two sRGB triples.
export function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// The whole palette for one state. Missing values fall back to a quiet,
// near-ordinary look (for drawing only; nothing here is ever stored).
//
//   orb      the colour of the check-in itself (may be deep)
//   accent   the same colour, kept bright enough to carry dark text (buttons)
//   second   the companion colour, for the life around the orb
export function palette(dims = {}) {
  const tone = dims.tone ?? 50;
  const t = tone / 100;
  const c = (dims.charge ?? 35) / 100;
  const f = (dims.far ?? 15) / 100;
  const edge = Math.abs(2 * t - 1); // 0 at even, 1 at either extreme
  const hue = hueOf(tone);
  const night = hue + (HUE_NIGHT - hue) * 0.35;

  const orbL = 0.58 + 0.12 * t + 0.14 * c;
  const orbC = 0.11 + 0.05 * edge + 0.07 * c;
  const raw = {
    orb: toSrgb(orbL, orbC, hue),
    accent: toSrgb(Math.max(0.76, orbL + 0.06), orbC * 0.9, hue),
    core: toSrgb(0.95, 0.045, hue),
    second: toSrgb(0.62 + 0.1 * c, 0.17, companionOf(hue)),
    ground: toSrgb(0.16 + 0.07 * f, 0.045 + 0.045 * f, night),
    deep: toSrgb(0.105 + 0.04 * f, 0.032 + 0.02 * f, night),
    ink: toSrgb(0.955, 0.02, hue),
    inkSoft: toSrgb(0.82, 0.04, hue),
    lightInk: toSrgb(0.16, 0.04, hue),
  };
  return {
    hue,
    raw,
    orb: css(raw.orb),
    accent: css(raw.accent),
    core: css(raw.core),
    second: css(raw.second),
    ground: css(raw.ground),
    deep: css(raw.deep),
    ink: css(raw.ink),
    inkSoft: css(raw.inkSoft),
    lightInk: css(raw.lightInk),
    line: css(raw.inkSoft, 0.28),
    ring: css(raw.orb, 0.5),
  };
}

// The sides of an experience each have a colour of their own, from all round
// the wheel, so a small orb can be told from the first one and from the others
// at a glance. These never change with the state.
const SIDE_HUE = {
  pull: 350, open: 305, time: 80, body: 40, senses: 200, clear: 245, meaning: 140, hard: 22,
  trails: 220, symmetry: 175, curve: 275,
};
const sideCache = new Map();
export function sideColour(key) {
  if (!sideCache.has(key)) sideCache.set(key, toSrgb(0.8, key === 'clear' ? 0.07 : 0.15, SIDE_HUE[key] ?? 250));
  return sideCache.get(key);
}
