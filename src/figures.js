// The two figures "Match it" draws around the orb. Geometry only: each adds
// lines to the current path, and the field decides their colour and strength.
//
//   symmetry  -> a rosette   one closed curve with as many petals as the
//                            pattern has folds
//   curvature -> a tiling    arcs that meet the rim of a disc at right angles,
//                            which is how straight lines look in a picture of
//                            a curved (hyperbolic) plane. Each level halves the
//                            arcs and crowds them toward the rim: more room
//                            near the edge than a flat circle has.

const TAU = Math.PI * 2;

// r = R (1 + depth cos(fold a)), turned by `turn`
export function rosette(ctx, x, y, R, fold, depth, turn = 0) {
  const steps = fold * 24;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * TAU;
    const r = R * (1 + depth * Math.cos(fold * a));
    const px = x + r * Math.cos(a + turn), py = y + r * Math.sin(a + turn);
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
}

// How many arcs one level of the tiling has.
export const arcsAt = (sides, level) => sides * 2 ** level;

// One level of the tiling in a disc of radius R: arcs joining neighbouring
// points on the rim. The arc between two rim points half an angle `half` either
// side of a direction lies on a circle centred R / cos(half) out along it, of
// radius R tan(half); that circle crosses the rim at right angles.
export function tiling(ctx, x, y, R, sides, level, turn = 0) {
  const count = arcsAt(sides, level);
  const half = Math.PI / count;
  const out = R / Math.cos(half), r = R * Math.tan(half);
  const sweep = Math.PI / 2 - half;
  for (let i = 0; i < count; i++) {
    const mid = turn + (i + 0.5) * 2 * half;
    const cx = x + out * Math.cos(mid), cy = y + out * Math.sin(mid);
    const from = mid + Math.PI - sweep;
    ctx.moveTo(cx + r * Math.cos(from), cy + r * Math.sin(from));
    ctx.arc(cx, cy, r, from, mid + Math.PI + sweep);
  }
}
