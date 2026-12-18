// The export: one file a person can read, keep or send. Pure: no screen, no
// storage, no clock of its own. Orbit never sends it anywhere.
//
// The file is a page drawn from a block of data that sits inside the same
// file, and from nothing else: exportPage(readExport(file)) is the file again.
// So what a person reads before sending is exactly what is sent.
//
// It carries no name, and no code for the person or the phone. Orbit's own
// ids stay behind: passages and check-ins are numbered from 1 in each file.
//
//   data    { format, format_version, orbit, made, tz, sample?, scope, left_out, counts, key, passages[] }
//   passage { n, named, name?, kind?, started, ended, open, echoes, checkins[], reports[] }
//   checkin { n, at, tz, phase, echo, tone, charge, far, open, time, body, senses, clear, meaning, hard, pull, match, note?, how }
//   report  { about, set, orbit, tz, started, touched, answers }
//
// `name` and `kind` are absent when what it was is left out; `note` and the
// written answers are absent when own words are left out (see left_out).

import {
  DIMS, CORE, SIDES, DIM_INFO, ECHOES, INSTRUMENT, MATCH, MATCH_INFO, TURN_BY, DEEP_ITEMS, DEEP_TEXTS, DEEP_TIME, DEEP_SET,
  deepForm, screenKeys, deepOf, deepTable, describe, wordFor, matchWords, howWords, passageShift, pullOf, groundShift,
} from './model.js';
import { kindLine } from './kinds.js';
import { palette, css } from './color.js';
import { orbStops, span, signed } from './ui.js';

// 2: the sides (time, body, senses, meaning, hard) beside each check-in, and in
// `how` the dial's steps, its ticks, and one record for each dial turned.
export const EXPORT_FORMAT = 2;

const VALUES = [...DIMS, 'pull'];
const REPORT_AT = ['after', ...ECHOES.map(e => e.key)];
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const iso = ms => (Number.isFinite(ms) ? `${new Date(Math.floor(ms / 1000) * 1000).toISOString().slice(0, 19)}Z` : null);

// ---- the data ---------------------------------------------------------------

// options: passageId (one passage instead of everything), words and names
// (false leaves them out), now, tz (this clock's offset from UTC in minutes,
// east positive), sample (true when the record is Orbit's sample data).
export function exportData(state, { passageId = null, words = true, names = true, now, tz = 0, sample = false } = {}) {
  const chosen = (state?.passages || []).filter(p => passageId === null || p.id === passageId).sort((a, b) => a.startedAt - b.startedAt);
  const passages = chosen.map((p, i) => passageOut(p, i + 1, { words, names }));
  const data = { format: 'orbit-export', format_version: EXPORT_FORMAT, orbit: INSTRUMENT, made: iso(now), tz: num(tz) ?? 0 };
  if (sample) data.sample = true;
  data.scope = passageId === null ? 'all' : 'passage';
  data.left_out = { words: !words, names: !names };
  data.counts = {
    passages: passages.length,
    checkins: passages.reduce((n, p) => n + p.checkins.length, 0),
    reports: passages.reduce((n, p) => n + p.reports.length, 0),
  };
  data.key = keyOut();
  data.passages = passages;
  return data;
}

function passageOut(p, n, { words, names }) {
  const out = { n, named: Boolean(p.name) };
  if (names) {
    out.name = p.name || null;
    out.kind = p.kind ? { family: p.kind.family, type: p.kind.type, details: { ...(p.kind.details || {}) }, raw: p.kind.raw ?? '' } : null;
  }
  out.started = iso(p.startedAt);
  out.ended = p.endedAt === null || p.endedAt === undefined ? null : iso(p.endedAt);
  out.open = Boolean(p.open);
  out.echoes = Boolean(p.echo);
  out.checkins = [...p.points].sort((a, b) => a.t - b.t).map((pt, i) => checkinOut(pt, i + 1, words));
  out.reports = REPORT_AT.map(at => deepOf(p, at)).filter(Boolean).map(r => reportOut(r, words));
  return out;
}

function checkinOut(pt, n, words) {
  const how = pt.how && typeof pt.how === 'object' ? pt.how : null;
  const out = { n, at: iso(pt.t), tz: num(how?.tz), phase: pt.phase, echo: pt.phase === 'echo' ? pt.echoKey ?? null : null };
  for (const k of VALUES) out[k] = num(pt[k]);
  out.match = pt.match ? Object.fromEntries(MATCH.map(k => [k, num(pt.match[k])])) : null;
  if (words) out.note = pt.note || null;
  out.how = how ? {
    orbit: num(how.v), made_by: how.by ?? null, hold_ms: num(how.holdMs), far_when_released: num(how.farHeld),
    sound: how.sound ?? null, reduced_motion: typeof how.reduced === 'boolean' ? how.reduced : null,
    steps: num(how.steps), ticks: how.ticks ?? null, turns: turnsOut(how.turns),
  } : null;
  return out;
}

// One record for each dial that was turned, by the dial's name.
function turnsOut(turns) {
  if (!turns || typeof turns !== 'object') return null;
  const out = {};
  for (const [key, t] of Object.entries(turns)) {
    if (t && typeof t === 'object') out[key] = { by: t.by ?? null, from: num(t.from), moves: num(t.moves), ms: num(t.ms), kept_itself: typeof t.rest === 'boolean' ? t.rest : null };
  }
  return out;
}
const turnsIn = turns => (turns && typeof turns === 'object'
  ? Object.fromEntries(Object.entries(turns).map(([key, t]) => [key, { by: t.by, from: t.from, moves: t.moves, ms: t.ms, rest: t.kept_itself }]))
  : null);

// Answers in the order they were asked. Null (shown and left) and absent
// (never shown) both pass through exactly as they are.
function reportOut(r, words) {
  const answers = {};
  for (const k of deepForm(r.at).flatMap(screenKeys)) {
    if (!(k in r.a) || (!words && k.endsWith('_text'))) continue;
    answers[k] = r.a[k] ?? null;
  }
  return { about: r.at, set: r.set ?? null, orbit: num(r.v), tz: num(r.tz), started: iso(r.startedAt), touched: iso(r.t), answers };
}

// What the numbers mean, kept beside them so the data explains itself.
function keyOut() {
  const scales = {}, match = {}, items = {};
  for (const k of VALUES) scales[k] = { label: DIM_INFO[k].label, low: DIM_INFO[k].low, high: DIM_INFO[k].high, min: 0, max: 100 };
  for (const k of MATCH) match[k] = { label: MATCH_INFO[k].label, low: MATCH_INFO[k].low, high: MATCH_INFO[k].high, min: 0, max: 100 };
  for (const [k, it] of Object.entries(DEEP_ITEMS)) items[k] = { label: it.label, prompt: it.prompt, low: it.low, high: it.high };
  return {
    scales, match,
    questions: { set: DEEP_SET, min: 0, max: 10, items, time_direction: [...DEEP_TIME], texts: { ...DEEP_TEXTS } },
    unanswered: 'null: it was shown and left. A name that is absent: it was not asked at that moment.',
  };
}

// ---- the file ---------------------------------------------------------------

export function exportName(data) {
  const d = new Date(Date.parse(data.made) + (data.tz || 0) * 60e3);
  const day = `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`;
  return data.scope === 'passage' ? `orbit-passage-${day}.html` : `orbit-${day}.html`;
}

export function sizeWords(bytes) {
  return bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`;
}

const OPEN_DATA = '<script type="application/json" id="orbit-data">';

export function exportPage(data) {
  // "<" never appears raw inside the data block, so nothing in it can close it
  const json = JSON.stringify(data, null, 1).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="dark">
<title>Orbit record</title>
<style>${EXPORT_CSS}</style>
</head>
<body>
<div class="orbit-file">
${exportBody(data)}
</div>
${OPEN_DATA}
${json}
</script>
</body>
</html>
`;
}

export function readExport(file) {
  const from = file.indexOf(OPEN_DATA);
  const to = file.indexOf('</script>', from);
  if (from < 0 || to < 0) throw new Error('This is not an Orbit file.');
  return JSON.parse(file.slice(from + OPEN_DATA.length, to));
}

// ---- the page, drawn from the data and nothing else ---------------------------

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const two = n => String(n).padStart(2, '0');
const capital = text => (text ? text[0].toUpperCase() + text.slice(1) : '');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const dash = v => (v === null || v === undefined ? '–' : v);
const dots = items => items.filter(Boolean).map(text => `<span class="nw">${esc(text)}</span>`).join(' · '); // each item stays whole when the line breaks
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const there = (ms, tz) => new Date(ms + tz * 60e3); // read with the UTC getters
const day = (ms, tz) => { const d = there(ms, tz); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const clock = (ms, tz) => { const d = there(ms, tz); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
const weekday = (ms, tz) => WEEK[there(ms, tz).getUTCDay()];

const PHASE = { pulse: 'Check-in', before: 'Before', during: 'During', after: 'After', echo: 'Echo' };
const SAID = [['free_text', 'In their own words'], ['unfolding_text', 'Since then'], ['challenge_text', 'The difficult part'], ['residual_text', 'What the scales missed']];
const COLUMN = { after: 'After', '1d': '1 day', '1w': '1 week', '1m': '1 month', '3m': '3 months' };

// The data, back in the shape the rest of Orbit reads, so the page says what
// the app would say about the same numbers.
function revive(p) {
  const points = p.checkins.map(c => ({
    n: c.n, t: Date.parse(c.at), tz: c.tz, phase: c.phase, echoKey: c.echo,
    ...Object.fromEntries(VALUES.map(k => [k, c[k] ?? null])), // a file made before a dial existed simply has no answer for it
    match: c.match, note: c.note ?? null,
    how: c.how ? {
      v: c.how.orbit, tz: c.tz, by: c.how.made_by, holdMs: c.how.hold_ms, farHeld: c.how.far_when_released, sound: c.how.sound, reduced: c.how.reduced_motion,
      steps: c.how.steps ?? null, ticks: c.how.ticks ?? null, turns: turnsIn(c.how.turns),
    } : null,
  }));
  return {
    n: p.n, name: p.name ?? (p.named ? '' : null), kind: p.kind ?? null, open: p.open, echo: p.echoes,
    startedAt: Date.parse(p.started), endedAt: p.ended ? Date.parse(p.ended) : null,
    points, deep: p.reports.map(r => ({ at: r.about, a: r.answers })),
  };
}

const own = p => p.points.filter(pt => pt.phase !== 'echo');
const isBody = p => p.name !== null || own(p).length > 1;
const titleOf = p => p.name || `Passage ${p.n}`;
function kindWords(kind) {
  try { return kindLine(kind); } catch { return kind?.type || ''; }
}

export function exportBody(data) {
  const tz = data.tz || 0;
  const passages = data.passages.map(revive);
  const bodies = passages.filter(isBody);
  const quiet = passages.filter(p => !isBody(p));
  const made = Date.parse(data.made);
  let orbs = 0;
  const nextId = () => `fo${++orbs}`;
  const at = pt => pt.tz ?? tz; // the clock it was made on, or else the one that made this file
  const out = [];

  // the top
  const times = passages.flatMap(p => p.points.map(pt => pt.t));
  const counts = [plural(bodies.length, 'passage'), plural(data.counts.checkins, 'check-in'), plural(data.counts.reports, 'deep report')];
  out.push('<p class="mark">Orbit</p>',
    `<h1>${data.scope === 'passage' ? 'One passage, kept in Orbit' : 'A record kept in Orbit'}</h1>`);
  if (times.length) {
    const first = Math.min(...times), last = Math.max(...times);
    const a = day(first, at(passages.flatMap(p => p.points).find(pt => pt.t === first)));
    const b = day(last, at(passages.flatMap(p => p.points).find(pt => pt.t === last)));
    out.push(`<p class="lede">${counts.map(text => `<span class="nw">${esc(text)}</span>`).join(', ')}.</p>`, `<p class="soft">${a === b ? a : `${a} to ${b}`}</p>`);
  } else {
    out.push('<p class="lede">Nothing has been kept in this record yet.</p>');
  }
  if (data.sample) out.push('<p class="banner">Sample data. This is not a real person’s record.</p>');
  out.push('<p>Orbit is a private tracker for moments out of the ordinary. It has no account and no server, so this file exists only because the person who kept this record made it and sent it themselves. It carries no name, and no code for them or their phone.</p>');
  const left = [data.left_out.words ? 'their own words' : null, data.left_out.names ? 'what each passage was (its name and kind)' : null].filter(Boolean);
  if (left.length) out.push(`<p>Left out of this file by choice: ${left.join(', and ')}.</p>`);
  out.push(`<p class="fine">Made ${day(made, tz)} by Orbit version ${esc(data.orbit)}.</p>`);

  // one check-in, said the way the app says it
  const checkin = (p, pt, { quietly = false } = {}) => {
    const z = at(pt);
    const first = own(p)[0];
    const echo = pt.phase === 'echo' ? ECHOES.find(e => e.key === pt.echoKey)?.label || 'later' : null;
    const when = dots([
      quietly ? `Passage ${p.n}` : String(pt.n),
      echo ? `Echo, ${echo}` : PHASE[pt.phase] || pt.phase,
      `${day(pt.t, z)}, ${clock(pt.t, z)}`,
      !quietly && !echo && first && pt !== first ? `${span(pt.t - first.t)} in` : null,
    ]);
    // the first three always, then the sides that were taken (and the pull, at an echo)
    const taken = SIDES.filter(d => pt[d] !== null && pt[d] !== undefined);
    const extra = taken.map(d => wordFor(d, pt[d])).filter(Boolean).join(', ');
    const nums = dots([...CORE, ...taken, ...(pt.phase === 'echo' ? ['pull'] : [])].map(d => `${DIM_INFO[d].label} ${dash(pt[d])}`));
    const seen = pt.match ? MATCH.filter(k => pt.match[k] !== null && pt.match[k] !== undefined) : [];
    const matched = seen.length ? `${matchWords(pt.match) ? `What it looked like: ${esc(matchWords(pt.match))}. ` : ''}${dots(seen.map(k => `${MATCH_INFO[k].label} ${pt.match[k]}`))}` : '';
    return `<li><span class="dot">${orbSvg(pt, 28, nextId())}</span><div>`
      + `<p class="when">${when}</p>`
      + `<p>${esc(describe(pt))}${extra ? ` ${esc(capital(extra))}.` : ''}</p>`
      + `<p class="nums">${nums}</p>`
      + (matched ? `<p class="when">${matched}</p>` : '')
      + (pt.note ? `<p class="note">${esc(pt.note)}</p>` : '')
      + (howWords(pt) ? `<p class="how">${esc(howWords(pt))}</p>` : '')
      + '</div></li>';
  };

  // the ground, across the whole record
  if (data.scope === 'all' && passages.length) {
    const g = groundShift({ passages });
    out.push('<h2>The ground</h2>',
      '<p>The ground is where this person was when nothing special was happening: unnamed check-ins, the before of each passage, and echoes.</p>');
    if (!g.enough) {
      out.push('<p class="soft">There are too few of those yet to say whether it has moved.</p>');
    } else {
      const rows = DIMS.filter(d => g.deltas[d] !== null).map(d =>
        `<tr><th scope="row">${DIM_INFO[d].label} <span class="th-note">${esc(DIM_INFO[d].low)} to ${esc(DIM_INFO[d].high)}</span></th><td>${Math.round(g.then[d])}</td><td>${Math.round(g.now[d])}</td><td class="delta">${signed(g.deltas[d])}</td></tr>`);
      out.push(`<p class="soft">The first ${g.k} ground check-ins (from ${day(g.from, tz)}) against the latest ${g.k} (since ${day(g.recentFrom, tz)}).</p>`,
        `<table><thead><tr><th scope="col"></th><th scope="col">Then</th><th scope="col">Now</th><th scope="col">Shift</th></tr></thead><tbody>${rows.join('')}</tbody></table>`,
        '<p class="fine">Each number is a median on a 0 to 100 scale. A shift under 8 is treated as noise. This is one person: a mirror, not a measurement.</p>');
    }
  }

  // each passage
  if (bodies.length && data.scope === 'all') out.push('<h2>Passages</h2>');
  for (const p of bodies) {
    const mine = own(p);
    const z = at(p.points[0] || {});
    const w = pullOf(p);
    const meta = [
      p.name ? `Passage ${p.n}` : null,
      `${weekday(p.startedAt, z)} ${day(p.startedAt, z)}, ${clock(p.startedAt, z)}`,
      mine.length > 1 && p.endedAt ? span(p.endedAt - p.startedAt) : null,
      p.open ? 'still open' : w.weighed ? `Pull ${w.pull}, ${wordFor('pull', w.pull)}, at the latest echo` : p.echo ? 'not weighed by an echo yet' : null,
    ].filter(Boolean).join(' · ');
    out.push('<section class="passage">', `<h2>${esc(titleOf(p))}</h2>`);
    if (p.kind) out.push(`<p class="soft">${esc(kindWords(p.kind))}</p>`);
    out.push(`<p class="soft">${esc(meta)}</p>`);
    if (p.points.length > 1) {
      out.push(mapSvg(p), '<p class="fine">Where each check-in sat on the field, in order. Bigger is further from ordinary. A ring is an echo.</p>');
    }
    out.push('<h3>Check-ins</h3>', `<ol class="points">${p.points.map(pt => checkin(p, pt)).join('')}</ol>`);

    const shift = passageShift(p);
    if (shift) {
      const rows = DIMS.filter(d => shift.deltas[d] !== null).map(d =>
        `<tr><th scope="row">${DIM_INFO[d].label} <span class="th-note">${esc(DIM_INFO[d].low)} to ${esc(DIM_INFO[d].high)}</span></th><td>${shift.before[d]}</td><td>${shift.after[d]}</td><td class="delta">${signed(shift.deltas[d])}</td></tr>`);
      out.push('<h3>Before and after</h3>',
        `<table><thead><tr><th scope="col"></th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Shift</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);
    }

    if (p.deep.length) {
      out.push('<h3>Deeper</h3>');
      const table = deepTable(p);
      if (table) {
        const cell = v => (v === null ? '<td>–</td>' : `<td>${v ?? ''}</td>`);
        out.push(`<div class="scroll"><table><thead><tr><th scope="col"></th>${table.columns.map(c => `<th scope="col">${COLUMN[c.at]}</th>`).join('')}</tr></thead>`
          + `<tbody>${table.rows.map(r => `<tr><th scope="row">${esc(r.label)}</th>${r.values.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`,
          '<p class="fine">Each is from 0 to 10. A dash was shown and left. A blank was not asked at that moment.</p>');
      }
      for (const r of p.deep) {
        const later = r.at === 'after' ? '' : `, ${ECHOES.find(e => e.key === r.at)?.label || 'later'}`;
        if (r.a.time_direction) out.push(`<p class="when">Time felt${esc(later)}</p><p>${esc(capital(r.a.time_direction))}.</p>`);
        for (const [k, label] of SAID) if (r.a[k]) out.push(`<p class="when">${label}${esc(later)}</p>`, `<p class="note">${esc(r.a[k])}</p>`);
      }
    }
    out.push('</section>');
  }

  if (quiet.length) {
    out.push(`<h2>Quiet check-ins</h2>`,
      '<p class="soft">Single check-ins with no name. Together with befores and echoes, they are the ground.</p>',
      `<ol class="points">${quiet.flatMap(p => p.points.map(pt => checkin(p, pt, { quietly: true }))).join('')}</ol>`);
  }

  out.push(keyHtml(data));
  return out.join('\n');
}

// A still orb: the same colour and softness of edge as in the app.
function orbSvg(dims, size, id) {
  const st = orbStops(dims);
  const r = size / 2;
  return `<svg class="orb" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><defs><radialGradient id="${id}" cx="50%" cy="44%" r="56%">`
    + `<stop offset="0" stop-color="${st.core}"/><stop offset="${(st.hard * 0.6).toFixed(3)}" stop-color="${st.body}"/>`
    + `<stop offset="${Math.min(0.98, st.hard * 0.98 + 0.02).toFixed(3)}" stop-color="${st.body}"/>`
    + `<stop offset="1" stop-color="${st.body}" stop-opacity="${st.hard > 0.9 ? 1 : 0}"/></radialGradient></defs>`
    + `<circle cx="${r}" cy="${r}" r="${r}" fill="url(#${id})"/></svg>`;
}

// The path of a passage across the field: tone left to right, charge bottom to
// top, each check-in sized by how far out it was.
function mapSvg(p) {
  const W = 320, H = 212, L = 14, R = 14, T = 22, B = 24;
  const x = v => +(L + ((v ?? 50) / 100) * (W - L - R)).toFixed(1);
  const y = v => +(H - B - ((v ?? 50) / 100) * (H - T - B)).toFixed(1);
  const mine = own(p);
  const echoes = p.points.filter(pt => pt.phase === 'echo');
  const line = pts => pts.map((pt, i) => `${i ? 'L' : 'M'}${x(pt.tone)} ${y(pt.charge)}`).join(' ');
  const parts = [
    `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="The path of this passage across the field, ${plural(p.points.length, 'check-in')} in order.">`,
    `<rect class="map-frame" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" rx="14"/>`,
    `<text x="${W / 2}" y="14" text-anchor="middle">electric</text><text x="${W / 2}" y="${H - 7}" text-anchor="middle">still</text>`,
    `<text class="map-edge" x="${L + 8}" y="${(T + H - B) / 2 + 4}">rough</text><text class="map-edge" x="${W - R - 8}" y="${(T + H - B) / 2 + 4}" text-anchor="end">radiant</text>`,
  ];
  const labels = [];
  if (mine.length > 1) parts.push(`<path class="map-path" d="${line(mine)}"/>`);
  if (echoes.length && mine.length) parts.push(`<path class="map-path map-later" d="${line([mine.at(-1), ...echoes])}"/>`);
  for (const pt of p.points) {
    const r = +(4 + (pt.far ?? 0) * 0.1).toFixed(1);
    const c = palette(pt);
    const cx = x(pt.tone), cy = y(pt.charge);
    parts.push(pt.phase === 'echo'
      ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${css(c.raw.orb, 0.14)}" stroke="${c.orb}"/>`
      : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c.orb}" stroke="${c.core}" stroke-opacity="0.6"/>`);
    labels.push(`<text class="map-n" x="${cx > W - 40 ? +(cx - r - 4).toFixed(1) : +(cx + r + 4).toFixed(1)}" y="${+(cy + 4).toFixed(1)}"${cx > W - 40 ? ' text-anchor="end"' : ''}>${pt.n}</text>`);
  }
  parts.push(...labels, '</svg>');
  return parts.join('');
}

// How to read the page, and then the data under it.
function keyHtml(data) {
  const row = (name, text) => `<tr><th scope="row">${name}</th><td>${text}</td></tr>`;
  const ends = k => `${esc(DIM_INFO[k].low)} to ${esc(DIM_INFO[k].high)}`;
  const q = data.key.questions;
  const field = (name, text) => `<tr><th scope="row"><code>${name}</code></th><td>${text}</td></tr>`;
  return [
    '<h2>How to read this</h2>',
    '<h3>A check-in</h3>',
    '<p>The orb asks three things, one dial at a time: tone, charge, and how far from ordinary. After those the person may take any of the sides below. Each is one more dial, and a side not taken is not listed. A dial is turned by voice (a hum that slides up or down), or by dragging, pinching, twisting, the buttons or the keys.</p>',
    '<p>Every dial has eleven places, 0 to 10. They are written here as 0 to 100 in steps of ten, so that check-ins made before version 9, on a finer scale, line up with them. A dash means it was not answered. It is never filled in with a middle value.</p>',
    `<table class="key"><tbody>${CORE.map(k => row(DIM_INFO[k].label, ends(k))).join('')}</tbody></table>`,
    '<h3>The sides</h3>',
    `<table class="key"><tbody>${SIDES.map(k => row(DIM_INFO[k].label, `${esc(DIM_INFO[k].ask)}<span class="ends">${ends(k)}</span>`)).join('')}${row('Pull', `${esc(DIM_INFO.pull.ask)}<span class="ends">${ends('pull')}. Asked only at an echo.</span>`)}</tbody></table>`,
    '<p class="fine">The sides ask about the same things as a longer research question set, in one dial each and in the moment. That set asks afterwards and at more length. Its own questions, word for word, are in the deep report below.</p>',
    '<h3>Where it sits</h3>',
    `<table class="key"><tbody>${[
      row('Check-in', 'Standing alone, not part of a longer passage. It is kept as a passage of one, so it has a passage number too.'),
      row('Before', 'The first check-in of a passage, made before it began.'),
      row('During', 'Made while the passage was open.'),
      row('After', 'The last one, on landing.'),
      row('Echo', 'Asked again one day, one week, one month and three months after landing: where the person is now, and how much the experience still pulls.'),
    ].join('')}</tbody></table>`,
    '<h3>What it looked like</h3>',
    '<p>Three more sides, for what was seen. The person turned each until the orb looked like the moment did.</p>',
    `<table class="key"><tbody>${MATCH.map(k => row(MATCH_INFO[k].label, `${esc(MATCH_INFO[k].low)} to ${esc(MATCH_INFO[k].high)}`)).join('')}</tbody></table>`,
    '<h3>How it was made</h3>',
    '<p>Noted by Orbit as each dial was kept, never asked. It is here so the numbers can be read honestly. Check-ins made before version 6 have none of it.</p>',
    `<table class="key"><tbody>${[
      row('Turned', 'The way most of the dials were turned, and how long the first three took together.'),
      row('Kept as it stood', 'A dial kept exactly where it started: the middle for tone, charge and clarity, none for the rest. The answer may be meant, or may be the start.'),
      row('Listening', 'The dials were turned by voice. Orbit heard pitch only, recorded nothing, and made no sound of its own until the end.'),
      row('Sound', 'Whether Orbit’s score was on, off, or on but not playing. A phone on silent cannot be told from on.'),
      row('Held', 'Before version 9 a check-in was one long touch. This is how long it lasted.'),
      row('Far moved', 'Before version 9: far was changed on its string after letting go. The value on letting go is kept beside it.'),
      row('Reduced motion', 'The phone asked for less movement.'),
    ].join('')}</tbody></table>`,
    '<h3>The deep report</h3>',
    `<p>Optional, and every question can be skipped. Each is answered from ${q.min} to ${q.max}, in the words below, which are kept unchanged from a longer research question set (version ${esc(q.set)}). “After” is about the experience itself. The later columns ask about the last few days at that echo. A dash was shown and left. A blank was not asked at that moment.</p>`,
    `<dl class="qs">${Object.entries(q.items).map(([k, it]) => `<dt>${esc(it.label)} <code>${k}</code></dt><dd>${esc(it.prompt)}<span class="ends">${q.min}: ${esc(it.low)} · ${q.max}: ${esc(it.high)}</span></dd>`).join('')}`
      + `<dt>Which way time went <code>time_direction</code></dt><dd>Asked only when time was altered at all.<span class="ends">${q.time_direction.map(esc).join(' · ')}</span></dd>`
      + `${Object.entries(q.texts).map(([k, text]) => `<dt>In words <code>${k}</code></dt><dd>${esc(text)}</dd>`).join('')}</dl>`,
    '<h3>Times</h3>',
    '<p>Times on this page are in the clock of the person’s phone at that moment. From version 6 on, each check-in keeps how far that clock was from world time (an offset in minutes, not a place). Earlier ones are shown in the clock of the phone that made this file.</p>',
    '<h3>What is not in this file</h3>',
    '<p>No name, no account, no location, and no code for the person or their phone. Passages and check-ins are numbered from 1 in each file, so the numbers in two files do not line up. Two files that hold the same check-ins could still be matched by their times and numbers.</p>',
    '<h2>For analysis</h2>',
    '<p>The exact record this page was drawn from is inside this file as JSON, in the block with the id <code>orbit-data</code>. Open the file in a text editor to see it. Nothing on this page comes from anywhere else.</p>',
    `<div class="scroll"><table class="key fields"><tbody>${[
      field('format, format_version', `What this is. The layout of the data is version ${EXPORT_FORMAT}. Version 1 had no sides, and no steps, ticks or turns.`),
      field('orbit', 'The version of Orbit that made the file.'),
      field('made, tz', 'When the file was made, in world time (UTC), and that clock’s offset in minutes, east positive.'),
      field('sample', 'Present and true only when this is Orbit’s sample data, not a person’s.'),
      field('scope', '<code>all</code> for the whole record, <code>passage</code> for one.'),
      field('left_out', 'What the person chose to leave out: <code>words</code>, <code>names</code>. When true, those names are absent everywhere below.'),
      field('counts', 'How many passages, check-ins and deep reports follow.'),
      field('key', 'The scales and the questions, as printed above.'),
      field('passages[]', '<code>n</code> its number in this file. <code>named</code> whether it was given a name. <code>name</code>, <code>kind</code> what it was. <code>started</code>, <code>ended</code> in UTC. <code>open</code> not yet landed. <code>echoes</code> whether later check-ins are being asked for.'),
      field('checkins[]', '<code>n</code>, <code>at</code> (UTC), <code>tz</code> (offset, or null if not noted), <code>phase</code> (pulse is a check-in standing alone; before, during, after, echo), <code>echo</code> (1d, 1w, 1m, 3m), then <code>tone charge far</code>, the sides <code>open time body senses clear meaning hard</code>, <code>pull</code>, <code>match</code> (trails, symmetry, curve), <code>note</code>.'),
      field('how', `<code>orbit</code> version. <code>made_by</code> ${TURN_BY.join(', ')}, or hold before version 9. <code>sound</code> on, off, blocked or listening. <code>reduced_motion</code>. <code>steps</code> how many places each dial had. <code>ticks</code> whether a step was felt, heard or seen. <code>hold_ms</code>, <code>far_when_released</code> only before version 9.`),
      field('how.turns', 'One entry for each dial turned, by its name: <code>by</code> the way it was turned, or none if it was kept where it started. <code>from</code> where it started. <code>moves</code> steps moved, counting back and forth. <code>ms</code> how long it was open. <code>kept_itself</code> true when it was left alone until it kept itself, false when the person kept it.'),
      field('reports[]', '<code>about</code> after, 1d, 1w, 1m or 3m. <code>set</code> the question set’s version. <code>started</code>, <code>touched</code> first and last change, UTC. <code>answers</code> by question name.'),
      field('null', 'It was shown and left. A name that is absent was not asked at that moment.'),
    ].join('')}</tbody></table></div>`,
  ].join('\n');
}

// Orbit's night, as a still page. Read on a phone first; prints on white.
export const EXPORT_CSS = `
html{background:rgb(0 5 12);color-scheme:dark}
body{margin:0}
.orbit-file{--ink:rgb(228 243 252);--soft:rgb(171 201 218);--line:rgb(171 201 218 / .28);--glow:rgb(84 190 241);
box-sizing:border-box;padding:48px max(22px,calc(50% - 310px)) 80px;color:var(--ink);
background:rgb(0 5 12) radial-gradient(140% 460px at 50% -120px,rgb(0 38 64) 0%,rgb(0 5 12) 100%) no-repeat;
font:400 17px/1.55 -apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI",Roboto,"Noto Sans",Arial,sans-serif;
-webkit-text-size-adjust:100%;text-size-adjust:100%;-webkit-font-smoothing:antialiased;overflow-wrap:break-word}
.orbit-file *{box-sizing:border-box}
h1,h2,h3,p,ol,dl,dd,table{margin:0}
ol{padding:0;list-style:none}
p{margin-top:12px;text-wrap:pretty}
.mark{margin:0;color:var(--soft);letter-spacing:.04em}
h1{margin-top:10px;font-size:clamp(32px,9vw,46px);font-weight:700;line-height:1.08;letter-spacing:-.022em;text-wrap:balance}
h2{margin-top:64px;font-size:22px;font-weight:700;line-height:1.2}
h3{margin-top:34px;font-size:17px;font-weight:700}
.lede{margin-top:16px;font-size:20px;line-height:1.42}
.soft{margin-top:6px;color:var(--soft)}
.fine{font-size:15px;color:var(--soft)}
.banner{margin-top:22px;padding:12px 0;border-block:1px solid var(--line)}
.passage{margin-top:64px;padding-top:36px;border-top:1px solid var(--line)}
.passage>h2{margin-top:0;font-size:clamp(28px,8vw,36px);font-weight:400;line-height:1.1;letter-spacing:-.015em;text-wrap:balance}
.map{display:block;width:100%;max-width:440px;height:auto;margin-top:26px}
.map text{fill:var(--soft);font-size:11px}
.map .map-edge{opacity:.6}
.map .map-n{fill:var(--ink);paint-order:stroke;stroke:rgb(0 5 12);stroke-width:3px;stroke-linejoin:round}
.map-frame{fill:rgb(171 201 218 / .04);stroke:var(--line)}
.map-path{fill:none;stroke:rgb(228 243 252 / .5);stroke-width:1.2;stroke-linecap:round;stroke-linejoin:round}
.map-later{stroke-dasharray:2 5}
.points li{display:flex;gap:16px;padding:16px 0 14px;border-bottom:1px solid var(--line);break-inside:avoid}
.dot{flex:none;padding-top:4px}
.orb{display:block}
.points div{flex:1;min-width:0}
.points p{margin-top:2px}
.when{font-size:15px;color:var(--soft)}
.nums{font-variant-numeric:tabular-nums}
.nw{white-space:nowrap}
.how{font-size:14px;color:var(--soft)}
.note{font-style:italic;overflow-wrap:anywhere;white-space:pre-wrap}
.when+.note{margin-top:2px}
table{width:100%;margin-top:14px;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:11px 0;border-bottom:1px solid var(--line);text-align:right;font-weight:400;vertical-align:baseline}
th:first-child{text-align:left}
thead th{padding:0 0 6px;font-size:15px;color:var(--soft)}
td{width:4.4em;padding-left:10px;color:var(--soft)}
td.delta{color:var(--ink);font-weight:700}
.th-note{display:block;font-size:14px;color:var(--soft)}
.key th{width:7.5em;padding-right:14px}
.key td{width:auto;text-align:left;padding-left:0}
.fields th{width:9.5em}
.scroll{overflow-x:auto}
code{font:14px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--soft)}
td code{color:var(--ink)}
.qs dt{margin-top:22px;font-weight:700}
.qs dd{margin-top:2px}
.ends{display:block;margin-top:2px;font-size:15px;color:var(--soft)}
@media print{
html{background:#fff}
.orbit-file{--ink:#111;--soft:#444;--line:#bbb;background:#fff;padding:0}
.map-path{stroke:#444}
.map .map-n{stroke:#fff}
.passage{break-before:auto}
}
`;
