// The three views that sit over the field: Sky (the long view), a single
// Passage, and the Vault (privacy, lock, backup). Each function returns a
// fresh DOM tree; the app re-renders the open view whenever data changes.

import {
  DIMS, DIM_INFO, DAY, ECHOES, echoSchedule, groundPoints, groundShift, passageShift, pullOf, wordFor, describe,
  namePassage, removePassage, removePoint, setEcho, timelapseOf, matchWords, howWords, captureStats, seconds, INSTRUMENT,
  deepOf, deepProgress, deepTable, sidesOf, MATCH, TURN_BY,
} from './model.js';
import { palette, css } from './color.js';
import { buildCalendar } from './ics.js';
import { kindRow } from './kindpick.js';
import { Mic } from './voice.js';
import { voiceTry } from './voicetry.js';
import { TONES, FAR_TONE, MOLECULES } from './tuning.js';
import { h, s, orb, orbStops, ago, clock, shortDate, weekday, monthName, span, inTime, signed, giveFile } from './ui.js';

const own = p => p.points.filter(pt => pt.phase !== 'echo');
const peak = p => own(p).reduce((a, b) => ((b.far ?? 0) > (a.far ?? 0) ? b : a), own(p)[0]);
const isBody = p => Boolean(p.name) || own(p).length > 1;
const title = p => p.name || (own(p).length > 1 ? 'Unnamed passage' : 'Quiet check-in');
export const passageTitle = title;

// The top of every view: the way back, and the way to support. (The deep
// report leaves the link out: it keeps a support bar on screen instead.)
export function back(label, href, support = true) {
  return h('div', { class: 'top-row' },
    h('a', { class: 'back', href },
      s('svg', { viewBox: '0 0 12 20', width: '9', height: '15', 'aria-hidden': 'true' },
        s('path', { d: 'M10 2 2 10l8 8', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })),
      label),
    support ? h('a', { class: 'support-link', href: '#support' }, 'Support') : null);
}

export function sampleBanner(app) {
  if (!app.vault.demo) return null;
  return h('p', { class: 'banner' }, 'Sample data. None of this is yours, and none of it is saved. ',
    h('button', { class: 'link', onclick: () => app.leaveDemo() }, 'Leave the sample'));
}

// ---- Sky ----------------------------------------------------------------

const RANGES = [[30, '30 days'], [90, '90 days'], [365, 'A year']];

export function skyView(app) {
  const { state } = app;
  const now = app.now();
  const range = app.ui.range;
  const bodies = state.passages.filter(isBody).sort((a, b) => b.startedAt - a.startedAt);
  const quiet = state.passages.filter(p => !isBody(p)).sort((a, b) => b.startedAt - a.startedAt);

  const view = h('section', { class: 'view', 'aria-labelledby': 'sky-title' },
    back('Field', '#'),
    sampleBanner(app),
    h('h1', { id: 'sky-title' }, 'Sky'));

  if (!state.passages.length) {
    view.append(
      h('p', { class: 'lede' }, 'Nothing is up here yet. Each check-in you keep adds to this sky, and over weeks it shows what moved and what stayed.'),
      h('p', {}, h('button', { class: 'btn', onclick: () => app.enterDemo() }, 'See a sample sky')));
    return view;
  }

  view.append(
    h('div', { class: 'ranges', role: 'group', 'aria-label': 'Time range' },
      RANGES.map(([days, label]) => h('button', {
        class: 'range', 'aria-pressed': String(days === range), onclick: () => { app.ui.range = days; app.render(); },
      }, label))),
    skyChart(app, now, range),
    h('p', { class: 'legend' }, 'The band is your ground. Each body is something you named: bigger means it is still pulling on you, a dashed outline means it has not been weighed by an echo yet.'),
    timelapseOf(state, { from: now - range * DAY, to: now }).length > 1
      ? h('p', { class: 'watch' }, h('button', { class: 'btn', onclick: () => app.playSky() }, range === 365 ? 'Watch this year move' : `Watch these ${range} days move`))
      : null,
    groundSection(state, now, range),
    h('h2', {}, 'Passages'),
    bodies.length
      ? h('ul', { class: 'rows' }, bodies.map(p => passageRow(p, now)))
      : h('p', { class: 'soft' }, 'Name a check-in and it appears here.'));

  if (quiet.length) {
    view.append(h('details', { class: 'quiet' },
      h('summary', {}, `Quiet check-ins (${quiet.length})`),
      h('ul', { class: 'rows' }, quiet.slice(0, 200).map(p => passageRow(p, now)))));
  }
  return view;
}

function passageRow(p, now) {
  const pk = peak(p);
  const w = pullOf(p);
  const size = w.weighed ? 22 + 0.3 * w.pull : 22 + 0.12 * (w.peakFar ?? 0);
  let line;
  if (p.open) line = 'Open now';
  else if (w.weighed) line = `Pull ${w.pull}, ${wordFor('pull', w.pull)}`;
  else if (p.echo) line = 'Not weighed yet';
  else line = describe(pk).replace(/\.$/, '');
  return h('li', {},
    h('a', { class: 'row', href: `#passage/${p.id}` },
      h('span', { class: 'row-orb' }, orb(pk, Math.round(size), { hollow: p.echo && !w.weighed })),
      h('span', { class: 'row-text' },
        h('span', { class: 'row-name' }, title(p)),
        h('span', { class: 'row-meta' }, `${ago(p.startedAt, now)} · ${line}`))));
}

function groundSection(state, now, range) {
  const g = groundShift(state, { from: now - range * DAY });
  const period = range === 365 ? 'this year' : `these ${range} days`;
  const box = h('div', { class: 'ground' }, h('h2', {}, 'Your ground'));
  if (!g.enough) {
    box.append(h('p', {}, `Too early to tell for ${period}. Orbit reads your ground from unnamed check-ins, the before of each passage, and echoes. ${g.need === 1 ? 'One more' : `${g.need} more`} and it can say whether anything has moved.`));
    return box;
  }
  const moved = DIMS.filter(d => g.deltas[d] !== null && Math.abs(g.deltas[d]) >= 8);
  const steady = DIMS.filter(d => g.deltas[d] !== null && Math.abs(g.deltas[d]) < 8);
  box.append(h('p', { class: 'soft' }, `Your first ${g.k} ground check-ins of ${period} (from ${shortDate(g.from, now)}), against your latest ${g.k} (since ${shortDate(g.recentFrom, now)}).`));
  if (moved.length) {
    box.append(h('table', { class: 'shift' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'What moved'), h('th', { scope: 'col' }, 'Then'), h('th', { scope: 'col' }, 'Now'), h('th', { scope: 'col' }, 'Shift'))),
      h('tbody', {}, moved.map(d => h('tr', {},
        h('th', { scope: 'row' }, g.deltas[d] > 0 ? DIM_INFO[d].more : DIM_INFO[d].less),
        h('td', {}, Math.round(g.then[d])), h('td', {}, Math.round(g.now[d])),
        h('td', { class: 'delta' }, signed(g.deltas[d])))))));
  } else {
    box.append(h('p', {}, `Nothing has moved by more than a few points across ${period}. Your ground is holding.`));
  }
  if (moved.length && steady.length) {
    box.append(h('p', { class: 'soft' }, `Holding steady: ${steady.map(d => DIM_INFO[d].label.toLowerCase()).join(', ')}.`));
  }
  box.append(h('p', { class: 'fine' }, 'Each number is a median on a 0 to 100 scale. A shift under 8 is treated as noise. This is a small sample of one person: a mirror, not a measurement.'));
  return box;
}

function skyChart(app, now, rangeDays) {
  const { state } = app;
  const W = Math.max(280, Math.min(640, document.documentElement.clientWidth - 48));
  const H = 300;
  const pad = 16;
  const yG = H - 58;
  const t0 = now - rangeDays * DAY;
  const x = t => pad + ((t - t0) / (now - t0)) * (W - 2 * pad);
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'group', 'aria-label': `Your sky over the last ${rangeDays} days` });
  const defs = s('defs', {}, s('filter', { id: 'soft', x: '-10%', y: '-400%', width: '120%', height: '900%' }, s('feGaussianBlur', { stdDeviation: '8' })));
  svg.append(defs);

  // time axis
  svg.append(s('line', { x1: pad, x2: W - pad, y1: yG, y2: yG, class: 'axis' }));
  const ticks = [];
  if (rangeDays <= 45) {
    for (let d = 7; d < rangeDays; d += 7) ticks.push([now - d * DAY, shortDate(now - d * DAY, now)]);
  } else {
    const m = new Date(now); m.setDate(1); m.setHours(0, 0, 0, 0);
    const every = rangeDays > 200 && W < 400 ? 2 : 1;
    for (let i = 0; m.getTime() > t0; i++, m.setMonth(m.getMonth() - 1)) if (i % every === 0) ticks.push([m.getTime(), monthName(m.getTime())]);
  }
  for (const [t, label] of ticks) {
    if (x(t) > W - pad - 44 || x(t) < pad + 6) continue;
    svg.append(s('line', { x1: x(t), x2: x(t), y1: yG + 9, y2: yG + 15, class: 'axis' }),
      s('text', { x: x(t), y: yG + 34, class: 'tick', 'text-anchor': 'middle' }, label));
  }
  svg.append(s('text', { x: W - pad, y: yG + 34, class: 'tick', 'text-anchor': 'end' }, 'now'));

  // the ground: a band coloured by where you were, each time you checked in
  const ground = groundPoints(state).filter(pt => pt.t >= t0);
  if (ground.length >= 2) {
    const a = x(ground[0].t), b = Math.max(x(ground.at(-1).t), a + 10);
    const grad = s('linearGradient', { id: 'ground-band', gradientUnits: 'userSpaceOnUse', x1: a, x2: b, y1: 0, y2: 0 });
    for (const pt of ground) grad.append(s('stop', { offset: ((x(pt.t) - a) / (b - a)).toFixed(4), 'stop-color': palette(pt).orb }));
    defs.append(grad);
    svg.append(s('rect', { x: a, y: yG - 9, width: b - a, height: 18, rx: 9, fill: 'url(#ground-band)', opacity: '0.6', filter: 'url(#soft)' }), // its glow
      s('rect', { x: a, y: yG - 6, width: b - a, height: 12, rx: 6, fill: 'url(#ground-band)' }));
  } else if (ground.length === 1) {
    svg.append(s('circle', { cx: x(ground[0].t), cy: yG, r: 6, fill: palette(ground[0]).orb }));
  }

  // the bodies
  const bodies = state.passages.filter(p => isBody(p) && p.startedAt >= t0).map(p => {
    const pk = peak(p);
    const w = pullOf(p);
    const r = w.weighed ? 7 + 0.27 * w.pull : 6 + 0.1 * (w.peakFar ?? 0);
    const rings = w.weighed ? Math.floor(w.pull / 30) : 0;
    return { p, pk, w, r, rings, outer: r + rings * 5, x: x(p.startedAt), y: 0 };
  }).sort((a, b) => a.x - b.x);

  const placed = [];
  for (const b of bodies) {
    let y = yG - 24 - b.outer;
    for (let i = 0; i < 40; i++) {
      const hit = placed.find(o => Math.hypot(o.x - b.x, o.y - y) < o.outer + b.outer + 7);
      if (!hit) break;
      y = hit.y - hit.outer - b.outer - 9;
    }
    b.y = Math.max(b.outer + 22, y);
    placed.push(b);
  }

  const labelled = new Set([...bodies].sort((a, b) => (b.w.pull ?? -1) - (a.w.pull ?? -1)).slice(0, 4).filter(b => b.w.weighed));
  bodies.forEach((b, i) => {
    const { p: stops } = orbStops(b.pk);
    const g = s('a', { href: `#passage/${b.p.id}`, class: 'body', 'aria-label': `${title(b.p)}, ${shortDate(b.p.startedAt, now)}${b.w.weighed ? `, pull ${b.w.pull}` : ', not weighed yet'}` });
    g.append(s('line', { x1: b.x, x2: b.x, y1: b.y + b.r, y2: yG - 8, class: 'stem' }));
    defs.append(s('radialGradient', { id: `glow-${i}` },
      s('stop', { offset: '0.3', 'stop-color': stops.orb, 'stop-opacity': b.w.weighed ? '0.4' : '0.16' }),
      s('stop', { offset: '1', 'stop-color': stops.orb, 'stop-opacity': '0' })));
    g.append(s('circle', { cx: b.x, cy: b.y, r: b.r * 2.3 + 8, fill: `url(#glow-${i})` }));
    for (let k = 1; k <= b.rings; k++) {
      g.append(s('circle', { cx: b.x, cy: b.y, r: b.r + k * 5, fill: 'none', stroke: css(stops.raw.orb, 0.42 - k * 0.1), 'stroke-width': 1 }));
    }
    if (b.w.weighed) {
      const id = `body-${i}`;
      const soft = orbStops(b.pk);
      defs.append(s('radialGradient', { id, cx: '50%', cy: '44%', r: '56%' },
        s('stop', { offset: '0', 'stop-color': soft.core }),
        s('stop', { offset: (soft.hard * 0.6).toFixed(3), 'stop-color': soft.body }),
        s('stop', { offset: Math.min(0.98, soft.hard * 0.98 + 0.02).toFixed(3), 'stop-color': soft.body }),
        s('stop', { offset: '1', 'stop-color': soft.body, 'stop-opacity': soft.hard > 0.9 ? 1 : 0 })));
      g.append(s('circle', { cx: b.x, cy: b.y, r: b.r, fill: `url(#${id})` }));
    } else {
      g.append(s('circle', { cx: b.x, cy: b.y, r: b.r, fill: css(stops.raw.orb, 0.16), stroke: css(stops.raw.orb, 0.85), 'stroke-width': 1, 'stroke-dasharray': '2.5 3' }));
    }
    g.append(s('circle', { cx: b.x, cy: b.y, r: Math.max(22, b.outer + 6), fill: 'transparent' }));
    if (labelled.has(b)) {
      const anchor = b.x < 70 ? 'start' : b.x > W - 70 ? 'end' : 'middle';
      const tx = anchor === 'start' ? pad : anchor === 'end' ? W - pad : b.x;
      g.append(s('text', { x: tx, y: b.y - b.outer - 8, class: 'body-name', 'text-anchor': anchor }, title(b.p)));
    }
    svg.append(g);
  });

  return h('div', { class: 'chart-wrap' }, svg);
}

// ---- Passage ------------------------------------------------------------

const PHASE = { pulse: 'Check-in', before: 'Before', during: 'During', after: 'After', echo: 'Echo' };
const capital = text => text[0].toUpperCase() + text.slice(1);

// The line under the orb's description while a replay passes through a
// check-in. Inside one passage it says where in the passage this is; across a
// stretch of time it says what it belonged to and when.
export function stepWords({ pt, passage }, { within = false, now = pt.t } = {}) {
  const echo = pt.phase === 'echo' ? ECHOES.find(e => e.key === pt.echoKey)?.label || 'later' : null;
  if (within) {
    if (echo) return `${capital(echo)}.`;
    const first = own(passage)[0];
    return pt === first || pt.phase === 'pulse' ? `${PHASE[pt.phase]}, ${clock(pt.t)}.` : `${PHASE[pt.phase]}, ${span(pt.t - first.t)} in.`;
  }
  const what = echo ? `${title(passage)}, ${echo}` : title(passage);
  return `${what} · ${shortDate(pt.t, now)}`;
}

export function passageView(app, id) {
  const { state } = app;
  const now = app.now();
  const p = state.passages.find(x => x.id === id);
  const view = h('section', { class: 'view', 'aria-labelledby': 'passage-title' }, back('Sky', '#sky'), sampleBanner(app));
  if (!p) {
    view.append(h('h1', { id: 'passage-title' }, 'Gone'), h('p', {}, 'That passage is no longer here.'));
    return view;
  }
  const mine = own(p);
  const length = (p.endedAt ?? now) - p.startedAt;

  // title, renamed in place
  const nameInput = h('input', {
    class: 'title-input', id: 'passage-title', value: p.name || '', placeholder: title(p), 'aria-label': 'Name',
    maxlength: '60', autocomplete: 'off', enterkeyhint: 'done',
    onchange: e => { namePassage(state, p.id, e.target.value); app.commit(); },
    onkeydown: e => { if (e.key === 'Enter') e.target.blur(); },
  });
  view.append(nameInput,
    h('p', { class: 'soft' }, [weekday(p.startedAt), mine.length > 1 ? span(length) : clock(p.startedAt), p.open ? 'open now' : null].filter(Boolean).join(' · ')),
    kindRow(app, p, { onChange: () => app.commit() }).el); // what it is, from the menu

  // the arc: each check-in as its own orb, in order
  if (mine.length) {
    view.append(h('ol', { class: 'arc', 'aria-label': 'Check-ins in order' }, mine.map(pt =>
      h('li', {}, h('span', { class: 'arc-orb' }, orb(pt, Math.round(26 + 0.5 * (pt.far ?? 0)))),
        h('span', { class: 'arc-phase' }, PHASE[pt.phase]), h('span', { class: 'arc-time' }, clock(pt.t))))));
  }
  if (p.points.length > 1) {
    view.append(h('p', { class: 'watch' }, h('button', { class: 'btn', onclick: () => app.playPassage(p.id) }, 'Watch it move')));
  }

  const shift = passageShift(p);
  if (shift) {
    const rows = DIMS.filter(d => shift.deltas[d] !== null);
    view.append(h('h2', {}, 'Before and after'),
      h('table', { class: 'shift' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, ''), h('th', { scope: 'col' }, 'Before'), h('th', { scope: 'col' }, 'After'), h('th', { scope: 'col' }, 'Shift'))),
        h('tbody', {}, rows.map(d => h('tr', {},
          h('th', { scope: 'row' }, DIM_INFO[d].label, h('span', { class: 'th-note' }, ` ${DIM_INFO[d].low} to ${DIM_INFO[d].high}`)),
          h('td', {}, shift.before[d]), h('td', {}, shift.after[d]), h('td', { class: 'delta' }, signed(shift.deltas[d])))))));
  }

  // deeper: the optional report, about the experience and then at each answered echo
  const schedule = echoSchedule(p, now);
  view.append(h('h2', {}, 'Deeper'));
  if (p.open) {
    view.append(h('p', {}, 'The deep report opens once you land.'));
  } else {
    const row = (at, label, fresh) => {
      const g = deepProgress(p, at);
      const hint = deepOf(p, at) ? `${g.answered} of ${g.of} answered. Tap to ${g.seen < g.of ? 'go on' : 'change'}.` : fresh;
      return h('a', { class: 'what match-row', href: `#deep/${p.id}/${at}` }, h('span', { class: 'what-label' }, label), h('span', { class: 'what-hint' }, hint));
    };
    const answered = schedule.filter(e => e.status === 'done');
    view.append(row('after', 'About the experience', 'Twelve questions and your own words. Skip anything.'),
      ...answered.map(e => row(e.key, capital(e.label), 'How the last few days have been. Seven questions.')));

    const table = deepTable(p);
    if (table) {
      const cell = v => (v === null ? h('td', { 'aria-label': 'left unanswered' }, '–') : h('td', {}, v ?? ''));
      const head = h('tr', {}, h('th', { scope: 'col' }, ''), table.columns.map(c => h('th', { scope: 'col' }, c.label)));
      const body = table.rows.map(r => h('tr', {}, h('th', { scope: 'row' }, r.label), r.values.map(cell)));
      view.append(h('div', { class: 'table-scroll' }, h('table', { class: 'shift deep-table' }, h('thead', {}, head), h('tbody', {}, body))),
        h('p', { class: 'fine' }, 'Each is from 0 to 10. A dash is a question you left.'));
    }
    const said = [['free_text', 'In your own words'], ['unfolding_text', 'Since then'], ['challenge_text', 'The difficult part'], ['residual_text', 'What the scales missed']];
    for (const at of ['after', ...ECHOES.map(e => e.key)]) {
      const a = deepOf(p, at)?.a;
      if (!a) continue;
      const when = at === 'after' ? '' : `, ${ECHOES.find(e => e.key === at).label}`;
      for (const [k, label] of said) if (a[k]) view.append(h('p', { class: 'point-when deep-said' }, `${label}${when}`), h('p', { class: 'note' }, a[k]));
    }
  }

  // echoes
  view.append(h('h2', {}, 'Echoes'));
  if (p.open) {
    view.append(h('p', {}, 'Echoes begin once you land.'),
      h('p', {}, h('button', { class: 'btn', onclick: () => app.land(p.id, { watch: false }) }, 'Land without a check-in')));
  } else if (!schedule.length) {
    view.append(h('p', {}, 'Orbit can ask you again after a day, a week, a month and three months, to see how much of this stays with you.'),
      h('p', {}, h('button', { class: 'btn', onclick: () => { setEcho(state, p.id, true); app.commit(); } }, 'Ask me again later')));
  } else {
    view.append(h('ul', { class: 'echoes' }, schedule.map(e => {
      const label = e.label[0].toUpperCase() + e.label.slice(1);
      if (e.status === 'done') {
        const pull = e.point.pull;
        return h('li', { class: 'echo' }, h('span', { class: 'echo-orb' }, orb(e.point, Math.round(14 + 0.3 * (pull ?? 20)))),
          h('span', { class: 'echo-text' }, h('span', {}, label),
            h('span', { class: 'row-meta' }, pull === null ? `${describe(e.point).replace(/\.$/, '')} · pull not given` : `Pull ${pull / 10} of 10, ${wordFor('pull', pull)}`)));
      }
      const text = e.status === 'due' ? 'Waiting for you now' : e.status === 'waiting' ? `${shortDate(e.dueAt, now)}, ${inTime(e.dueAt, now)}` : 'Passed unanswered';
      return h('li', { class: `echo echo-${e.status}` }, h('span', { class: 'echo-orb' }, h('span', { class: 'echo-dot' })),
        h('span', { class: 'echo-text' }, h('span', {}, label), h('span', { class: 'row-meta' }, text)),
        e.status === 'due' ? h('button', { class: 'btn btn-solid', onclick: () => app.answerEcho(p.id, e.key) }, 'Answer') : null);
    })));
    const waiting = schedule.filter(e => e.status === 'waiting');
    if (waiting.length) {
      view.append(h('p', {}, h('button', { class: 'btn', onclick: () => giveFile('orbit-echoes.ics', buildCalendar(waiting, { now: app.now() }), 'text/calendar') }, 'Add reminders to my calendar')),
        h('p', { class: 'fine' }, 'The calendar entries say only that an echo is waiting. They never name this passage, because calendars sync.'));
    }
  }

  // every check-in, with its words
  view.append(h('h2', {}, 'Check-ins'),
    h('ul', { class: 'points' }, [...p.points].sort((a, b) => a.t - b.t).map(pt => {
      const extra = sidesOf(pt).filter(side => side.key !== 'pull' && !MATCH.includes(side.key)).map(side => wordFor(side.key, side.value)).filter(Boolean);
      return h('li', { class: 'point' },
        h('span', { class: 'point-orb' }, orb(pt, 28)),
        h('div', { class: 'point-text' },
          h('p', { class: 'point-when' }, `${PHASE[pt.phase]} · ${mine.length > 1 || pt.phase === 'echo' ? `${shortDate(pt.t, now)}, ` : ''}${clock(pt.t)}`),
          h('p', {}, describe(pt), extra.length ? ` ${extra.join(', ')[0].toUpperCase()}${extra.join(', ').slice(1)}.` : ''),
          pt.match && matchWords(pt.match) ? h('p', { class: 'point-when' }, `What it looked like: ${matchWords(pt.match)}`) : null,
          pt.note ? h('p', { class: 'note' }, pt.note) : null,
          howWords(pt) ? h('p', { class: 'point-how' }, howWords(pt)) : null, // how it was made, quietly
          confirmButton('Remove', 'Tap again to remove', () => { removePoint(state, p.id, pt.id); app.commit(); })));
    })));

  view.append(h('p', { class: 'file-row' }, h('a', { class: 'btn', href: `#export/${p.id}` }, 'Make a file of this passage')));

  view.append(h('p', { class: 'danger-row' }, confirmButton('Delete this passage', 'Tap again to delete it for good', () => {
    removePassage(state, p.id);
    app.commit();
    app.go('#sky');
  })));
  return view;
}

const BY_NAME = { voice: 'voice', drag: 'drag', pinch: 'pinch', twist: 'twist', tap: 'buttons', keys: 'keys' };

// A destructive action that needs two taps, with no dialog.
export function confirmButton(label, confirm, action) {
  let armed = false, timer;
  const b = h('button', { class: 'link quiet-link', type: 'button' }, label);
  b.addEventListener('click', () => {
    if (armed) { clearTimeout(timer); action(); return; }
    armed = true;
    b.textContent = confirm;
    b.classList.add('armed');
    timer = setTimeout(() => { armed = false; b.textContent = label; b.classList.remove('armed'); }, 4000);
  });
  return b;
}

// ---- Vault --------------------------------------------------------------

export function vaultView(app) {
  const { vault } = app;
  const view = h('section', { class: 'view', 'aria-labelledby': 'vault-title' }, back('Field', '#'), sampleBanner(app),
    h('h1', { id: 'vault-title' }, 'Vault'),
    h('p', { class: 'lede' }, 'Everything you keep in Orbit stays on this device. There is no account, no server and no analytics, and this page is barred by its own security policy from opening any network connection.'));

  if (vault.memoryOnly) view.append(h('p', { class: 'banner' }, 'This browser is not letting Orbit store anything (private browsing does this). Check-ins will vanish when you close the page.'));

  // lock
  view.append(h('h2', {}, 'Lock'));
  if (!vault.canSeal) {
    view.append(h('p', {}, 'Sealing needs a secure (https) page, so the lock and sealed backups are switched off here. Your check-ins still stay on this device.'));
  } else if (!vault.sealed) {
    const msg = h('p', { class: 'form-msg', role: 'status' });
    const a = passInput('New passphrase', 'new-password');
    const b = passInput('Again', 'new-password');
    view.append(h('p', {}, 'Without a passphrase, your phone’s own lock is what protects this. With one, Orbit seals everything and asks for it each time it opens. There is no recovery if you forget it.'),
      h('form', { class: 'form', onsubmit: async e => {
        e.preventDefault();
        if (a.input.value.length < 8) { msg.textContent = 'Use at least 8 characters. A short sentence works well.'; return; }
        if (a.input.value !== b.input.value) { msg.textContent = 'The two do not match.'; return; }
        msg.textContent = 'Sealing…';
        await vault.setPassphrase(a.input.value);
        app.toast('Sealed. Orbit will ask for the passphrase when it opens.');
        app.render();
      } }, a.el, b.el, h('button', { class: 'btn', type: 'submit' }, 'Seal with this passphrase'), msg));
  } else {
    view.append(h('p', {}, 'Sealed with your passphrase (AES-256, key stretched 600,000 times). Orbit asks for it each time it opens.'),
      h('p', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => app.lock() }, 'Lock now'),
        confirmButton('Remove the passphrase', 'Tap again to store unsealed', async () => { await vault.removePassphrase(); app.toast('Passphrase removed.'); app.render(); })));
  }

  // backup
  view.append(h('h2', {}, 'Backup'),
    h('p', {}, 'A phone can be lost, and a browser can clear a site’s data. A backup is one sealed file that you put wherever you trust.'));
  if (vault.canSeal) {
    const msg = h('p', { class: 'form-msg', role: 'status' });
    const pass = passInput('Passphrase for this backup', 'new-password');
    view.append(h('form', { class: 'form', onsubmit: async e => {
      e.preventDefault();
      if (pass.input.value.length < 8) { msg.textContent = 'Use at least 8 characters.'; return; }
      msg.textContent = 'Sealing…';
      const text = await vault.exportSealed(pass.input.value);
      pass.input.value = '';
      msg.textContent = '';
      await giveFile(`orbit-${new Date(app.now()).toISOString().slice(0, 10)}.orbit`, text, 'application/json');
    } }, pass.el, h('button', { class: 'btn', type: 'submit' }, 'Save a sealed backup'), msg));
  }

  // restore
  const rmsg = h('p', { class: 'form-msg', role: 'status' });
  const rpass = passInput('Passphrase of that backup', 'current-password');
  rpass.el.hidden = true;
  const open = h('button', { class: 'btn', type: 'submit', hidden: true }, 'Replace what is here with this backup');
  let pending = null;
  const file = h('input', { type: 'file', id: 'restore-file', class: 'file', accept: '.orbit,.json,application/json', onchange: async e => {
    const f = e.target.files[0];
    if (!f) return;
    pending = await f.text();
    let sealed = false;
    try { sealed = JSON.parse(pending).orbit === 1; } catch { /* reported on submit */ }
    rpass.el.hidden = !sealed;
    open.hidden = false;
    rmsg.textContent = `${f.name} is ready. Restoring replaces everything on this device.`;
  } });
  view.append(h('form', { class: 'form', onsubmit: async e => {
    e.preventDefault();
    if (!pending) return;
    try {
      await vault.importText(pending, rpass.input.value);
      app.toast('Restored.');
      app.commit();
      app.go('#sky');
    } catch (err) { rmsg.textContent = err.message; }
  } }, h('label', { class: 'btn file-label', for: 'restore-file' }, 'Restore from a backup'), file, rpass.el, open, rmsg));

  view.append(h('p', {}, h('button', { class: 'link', onclick: () => giveFile(`orbit-${new Date(app.now()).toISOString().slice(0, 10)}.json`, vault.exportReadable(), 'application/json') }, 'Save an unsealed backup instead'),
    h('span', { class: 'fine' }, ' Plain text that Orbit can restore. Anyone who has it can read it.')));

  // a file to read or send
  view.append(h('h2', {}, 'A file to read or send'),
    h('p', {}, 'One page with what you choose to put in it: your passages, your check-ins, your deep reports, and a key to what each number means. You read it in full first. Orbit never sends it anywhere. It leaves when you share it yourself.'),
    h('p', { class: 'file-row' }, h('a', { class: 'btn', href: '#export' }, 'Make a file')));

  // on your phone
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (!standalone) {
    view.append(h('h2', {}, 'On your Home Screen'),
      h('p', {}, 'In Safari, tap Share, then Add to Home Screen. Orbit then opens full screen, works with no signal, and keeps its data for as long as it stays installed.'));
  }

  // sound
  view.append(h('h2', {}, 'Sound'),
    h('p', {}, 'A soft score follows each dial as you turn it, ticks at every step, and rings out when the three are kept. It is made on this device as you move: there are no sound files, and nothing is downloaded.'),
    h('button', { class: 'toggle', type: 'button', 'aria-pressed': String(app.soundOn), onclick: () => app.setSound(!app.soundOn) },
      h('span', { class: 'toggle-mark' }), 'Play the score'),
    h('p', { class: 'fine' }, 'It also goes quiet whenever your phone is on silent.'));

  // the voice
  view.append(h('h2', {}, 'Your voice'),
    h('p', {}, 'Your voice can turn the dials. Hum, and slide higher for more, lower for less. It listens for pitch only, the way a tuner does: no words are understood, and nothing is recorded, kept or sent.'));
  if (Mic.possible) {
    view.append(
      h('button', { class: 'toggle', type: 'button', 'aria-pressed': String(app.voiceOn), onclick: () => { app.setVoice(!app.voiceOn); app.render(); } },
        h('span', { class: 'toggle-mark' }), 'Turn the dials with my voice'),
      h('p', {}, 'Try it here first. This makes no check-in.'),
      voiceTry(),
      h('p', { class: 'fine' }, 'The microphone opens when a check-in starts and closes when it ends. It never listens in the background. Orbit is silent while it listens, and answers with one bell at the end. On an iPhone, the Home Screen app asks for the microphone each time it is opened. A browser built into another app may refuse the microphone altogether; Safari and Chrome do not.'));
  } else {
    view.append(h('p', { class: 'fine' }, 'This browser has no way to give a page the microphone, so the voice is not available here. Safari and Chrome can.'));
  }

  // where the notes come from
  const heardFor = Object.values(MOLECULES).map(m => m.name).filter(n => n !== 'Psilocin').join(', ').replace('Ethanol', 'alcohol');
  view.append(h('h2', {}, 'Where the notes come from'),
    h('table', { class: 'shift legend-table' }, h('tbody', {},
      [...TONES, FAR_TONE].map(t => h('tr', {}, h('th', { scope: 'row' }, `${t.word[0].toUpperCase()}${t.word.slice(1)}`), h('td', {}, `${t.hz} Hz`), h('td', {}, t.meaning))))),
    h('p', { class: 'fine' }, 'These are the solfeggio tones, with the meanings their tradition gives them. Each plays with its lower octaves and a pure fifth, and beats slowly like a singing bowl: slower when you are still, quicker when you are charged.'),
    h('p', { class: 'fine' }, `When you name a substance, it adds a chord of its own: the frequencies its molecule absorbs in infrared light, measured in reference spectra and brought down 36 octaves so they can be heard. So far: ${heardFor}. For LSD the chord flutters 15 times a second, the rate one study proposed for its visual trails; for DMT and 2C-B the flutter follows informal reports.`),
    h('p', { class: 'fine' }, 'No one has shown that any of these tones heals. They are here to give the sound meaning, not to treat anything.'));

  // what the three seen sides draw
  view.append(h('h2', {}, 'What trails, symmetry and curvature draw'),
    h('table', { class: 'shift legend-table' }, h('tbody', {},
      h('tr', {}, h('th', { scope: 'row' }, 'Trails'), h('td', {}, 'Afterimages that follow the orb and fade. They fade smoothly; nothing in Orbit flashes.')),
      h('tr', {}, h('th', { scope: 'row' }, 'Symmetry'), h('td', {}, 'The orb falls into a pattern that repeats three, four, six, eight or twelve times around, and the sound gains two pure thirds, so more order is heard as more consonance.')),
      h('tr', {}, h('th', { scope: 'row' }, 'Curvature'), h('td', {}, 'The rings become a picture of curved space: arcs that halve and crowd toward the rim, where there is more room than a flat circle has.')))),
    h('p', { class: 'fine' }, 'These come from how people describe non-ordinary states, and from open ideas about them: that symmetry and consonance go with how good a state feels, and that some states look curved the way hyperbolic space is. They are ideas, not findings. Each is a side like any other: one dial, turned until the orb looks like what you saw, and kept with the check-in.'));

  // what the numbers are
  view.append(h('h2', {}, 'What Orbit records'),
    h('table', { class: 'shift legend-table' }, h('tbody', {},
      [...DIMS, 'pull'].map(d => h('tr', {}, h('th', { scope: 'row' }, DIM_INFO[d].label), h('td', {}, `${DIM_INFO[d].low} to ${DIM_INFO[d].high}`))))),
    h('p', { class: 'fine' }, 'Tone, charge and how far out are asked every time. The rest are sides: each is one more dial, and you take the ones that fit. Every dial has eleven places, 0 to 10, the same scale the longer question set uses. It is stored as 0 to 100 in steps of ten, so check-ins made on the finer scale of earlier versions still line up. A dial you never turn is stored as unanswered, never as a middle value.'));

  view.append(h('p', {}, 'The deep report is optional: twelve questions from 0 to 10 and your own words, offered when a passage lands, and again more briefly at an echo. A question you leave is stored as left. The questions come from a longer research question set and are kept word for word, so an answer means the same here as it does there.'));

  // how each one was made
  const note = (name, text) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, text));
  view.append(h('p', {}, 'Beside each check-in, Orbit also notes how it was made. None of this is asked. It is written down as each dial is kept.'),
    h('table', { class: 'shift legend-table' }, h('tbody', {},
      note('Version', `Which version of Orbit made it. This is version ${INSTRUMENT}.`),
      note('Time zone', 'How far your clock was from world time (UTC), so the hour still means the same after you travel. It is an offset, not a place.'),
      note('Each dial', 'How it was turned (voice, drag, pinch, twist, the buttons or the keys), where it started, how many steps it moved, how long it took, and whether you kept it or it kept itself after being left alone. A dial kept exactly where it started is marked as that.'),
      note('Steps', 'How many places the dial had, and whether each step could be felt in the hand, heard, or only seen.'),
      note('Sound', 'Whether the score was on, off, switched on but not playing, or silent because Orbit was listening to your voice. Orbit cannot tell if your phone was on silent.'),
      note('Motion', 'Whether your phone asked for reduced motion.'))),
    h('p', { class: 'fine' }, 'This is here so the numbers can be read honestly later. Whether colour and sound that answer your hand nudge what you record is an open question, and this is how it gets tested. Check-ins made before version 6 do not have these notes, and they are never filled in afterwards. Check-ins made before version 9 were made by one long hold, and say so.'));

  const made = captureStats(app.state);
  if (made.n) {
    const cell = (v, show = String) => h('td', {}, v === null ? 'none' : show(v));
    view.append(h('p', {}, 'So far, on this device:'),
      h('table', { class: 'shift' },
        h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, ''), h('th', { scope: 'col' }, 'Sound on'), h('th', { scope: 'col' }, 'Sound off'))),
        h('tbody', {},
          h('tr', {}, h('th', { scope: 'row' }, 'Check-ins'), cell(made.on.n), cell(made.off.n)),
          made.turned ? h('tr', {}, h('th', { scope: 'row' }, 'Typical three turns'), cell(made.on.turnMs, seconds), cell(made.off.turnMs, seconds)) : null,
          made.held ? h('tr', {}, h('th', { scope: 'row' }, 'Typical hold, before version 9'), cell(made.on.holdMs, seconds), cell(made.off.holdMs, seconds)) : null,
          h('tr', {}, h('th', { scope: 'row' }, 'Average tone'), cell(made.on.tone), cell(made.off.tone)))),
      h('p', { class: 'fine' },
        made.turned ? `Of ${made.turned} made by turning: ${TURN_BY.map(by => `${BY_NAME[by]} ${made.by[by]}`).join(', ')}. At least one dial was kept where it started in ${made.unturned}. ` : '',
        made.listening ? `Orbit was listening, and silent, for ${made.listening}. ` : '',
        made.held ? `Far was changed on its string after letting go in ${made.farMoved} of ${made.held} made by a hold. ` : '',
        made.blocked ? `Sound was switched on but not playing for ${made.blocked}. ` : '',
        made.on.n < 20 || made.off.n < 20 ? 'With fewer than 20 check-ins each way, a difference between the two columns means little yet.' : ''));
  }

  // sample + erase
  view.append(h('h2', {}, 'Start over'),
    h('p', { class: 'btn-row' },
      vault.demo ? null : h('button', { class: 'btn', onclick: () => app.enterDemo() }, 'Look around with sample data'),
      confirmButton('Erase everything on this device', 'Tap again. This cannot be undone', async () => { await app.erase(); })));
  return view;
}

function passInput(label, autocomplete) {
  const input = h('input', { type: 'password', autocomplete, autocapitalize: 'off', spellcheck: 'false' });
  return { input, el: h('label', { class: 'field-label' }, h('span', {}, label), input) };
}

// ---- Locked -------------------------------------------------------------

export function lockedView(app) {
  const msg = h('p', { class: 'form-msg', role: 'alert' });
  const pass = passInput('Passphrase', 'current-password');
  return h('section', { class: 'view view-locked', 'aria-labelledby': 'locked-title' },
    h('h1', { id: 'locked-title' }, 'Sealed'),
    h('p', { class: 'lede' }, 'Orbit is locked with your passphrase.'),
    h('form', { class: 'form', onsubmit: async e => {
      e.preventDefault();
      msg.textContent = 'Opening…';
      try { await app.unlock(pass.input.value); } catch (err) { msg.textContent = err.message; pass.input.select(); }
    } }, pass.el, h('button', { class: 'btn btn-solid', type: 'submit' }, 'Open'), msg),
    h('p', { class: 'fine' }, 'There is no recovery for a forgotten passphrase. You can restore a backup after erasing. ',
      confirmButton('Erase and start again', 'Tap again. Everything sealed here is lost', async () => { await app.erase(); })));
}
