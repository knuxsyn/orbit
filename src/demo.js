// Sample data for looking around before there is any of your own. It is
// generated here, held in memory only, and never saved. Deterministic, so the
// sample sky looks the same every time.

import {
  emptyState, addPoint, turnPoint, namePassage, setKind, beginPassage, landPassage, updatePoint, setMatch, answerDeep, seenDeep, DAY, INSTRUMENT,
} from './model.js';
import { startOf } from './turn.js';
import { suggest, kindFrom } from './kinds.js';

const HOUR = 36e5;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function sampleState(now) {
  const rand = rng(20261214);
  const jitter = spread => (rand() - 0.5) * 2 * spread;
  const start = now - 112 * DAY;
  const s = emptyState(start);

  // The sample spans two ways of checking in, as a real record kept across an
  // update would. Up to twelve weeks in, each check-in was one long hold on a
  // fine scale (version 8). From there on it is three dials of eleven places,
  // turned by voice or hand, with sides (this version).
  const CUT = start + 84 * DAY;
  const HOLD_VERSION = 8;

  // How each sample check-in was "made". It draws from a second run of
  // numbers, so the sky itself is the same as it was before this was added.
  // No effect is built in: sound on and sound off differ only by chance.
  const chance = rng(606);
  const madeAt = (dims, t) => {
    const far = Math.max(0, Math.min(100, Math.round(dims.far)));
    const [a, b, c] = [chance(), chance(), chance()];
    const moved = a < 0.16 ? (far >= 50 ? -1 : 1) * (9 + Math.floor(b * 14)) : 0; // changed on the string afterwards
    return {
      v: HOLD_VERSION, tz: -new Date(t).getTimezoneOffset(), by: 'hold', holdMs: 1500 + far * 55 + b * 2600,
      farHeld: far - moved, sound: c < 0.42 ? 'off' : 'on', reduced: false,
    };
  };

  // And how a turned one was made, from a third run of numbers: one way of
  // turning for the whole check-in, each dial from where it starts.
  const turning = rng(909);
  const WAYS = [['voice', 0.3], ['drag', 0.7], ['twist', 0.8], ['pinch', 0.9], ['tap', 1]];
  const tens = v => Math.max(0, Math.min(100, Math.round(v / 10) * 10));
  const turnOf = (by, key, value) => {
    const from = startOf(key, {}) * 10;
    const moves = Math.abs(value - from) / 10 + (turning() < 0.25 ? 2 : 0); // now and then, past it and back
    const ms = Math.round(700 + moves * 340 + turning() * 1400);
    return moves ? { by, from, moves, ms, rest: turning() < 0.35 } : { by: 'none', from, moves: 0, ms, rest: false };
  };
  const turnedAt = (kept, t) => {
    const pick = turning();
    const by = WAYS.find(([, upTo]) => pick < upTo)[0];
    const sound = by === 'voice' ? 'listening' : turning() < 0.42 ? 'off' : 'on';
    const turns = {};
    for (const [key, value] of Object.entries(kept)) turns[key] = turnOf(by, key, value);
    return { v: INSTRUMENT, tz: -new Date(t).getTimezoneOffset(), sound, reduced: false, steps: 11, ticks: sound === 'on' ? 'heard' : 'seen', turns };
  };

  // `sides` is what was said beyond the first three, in steps of the dial.
  const add = (dims, t, echoOf = null, sides = null) => {
    const hold = madeAt(dims, t); // drawn either way, so the older part of the sample is exactly as it was
    if (t < CUT) return addPoint(s, { dims, now: t, echoOf, how: hold });
    const kept = { tone: tens(dims.tone), charge: tens(dims.charge), far: tens(dims.far) };
    if (dims.pull !== undefined) kept.pull = tens(dims.pull);
    if (sides) for (const [key, step] of Object.entries(sides)) kept[key] = step * 10;
    else {
      if (turning() < 0.5) kept.clear = tens(dims.clear);
      if (turning() < 0.25) kept.open = tens(dims.open);
    }
    return addPoint(s, { dims: kept, now: t, echoOf, how: turnedAt(kept, t) });
  };

  // The ground drifts over sixteen weeks: a little brighter, calmer, more open.
  const ground = day => {
    const k = day / 112;
    return {
      tone: 44 + 16 * k + jitter(7),
      charge: 62 - 20 * k + jitter(8),
      far: 8 + jitter(6),
      open: 30 + 30 * k + jitter(7),
      clear: 46 + 18 * k + jitter(8),
    };
  };

  const passages = [
    { day: 6, name: 'Cold plunge', arc: [[0, 42, 70, 12, 30, 45], [0.2, 58, 88, 55, 40, 80], [0.6, 70, 40, 24, 48, 78]], pulls: [22, 10] },
    { day: 19, name: 'Breathwork', arc: [[0, 46, 58, 10, 32, 50], [0.5, 60, 80, 72, 70, 55], [1.1, 82, 30, 60, 84, 74], [1.6, 76, 24, 28, 66, 80]], pulls: [64, 58, 41] },
    { day: 33, name: 'Hamburger', arc: [[0, 72, 38, 6, 40, 50]], pulls: null },
    { day: 47, name: 'Five-day silent retreat', arc: [[0, 50, 55, 10, 36, 52], [30, 38, 62, 40, 44, 40], [70, 66, 22, 66, 78, 86], [118, 80, 18, 58, 82, 90]], pulls: [88, 84, 79] },
    { day: 71, name: 'Yoga', arc: [[0, 52, 48, 8, 44, 56], [1.3, 70, 28, 22, 58, 72]], pulls: [30] },
    { day: 86, name: 'Mushrooms, 2 g', arc: [[0, 58, 52, 10, 50, 60], [1.2, 40, 78, 82, 72, 34], [2.6, 86, 60, 96, 97, 70], [4.5, 90, 34, 62, 90, 82], [6.5, 80, 22, 30, 76, 84]], pulls: [92, 90],
      sides: [{ clear: 6 }, { hard: 6, body: 6, senses: 7, open: 7, time: 6 }, { open: 10, time: 10, senses: 9, meaning: 10, hard: 2 }, { open: 9, meaning: 9, senses: 5, time: 5 }, { open: 8, clear: 8, meaning: 8, body: 2 }] },
    { day: 104, name: 'Sauna', arc: [[0, 60, 40, 8, 56, 62], [0.7, 74, 22, 34, 66, 74]], pulls: [18], sides: [{ clear: 6 }, { body: 6, clear: 7, open: 7 }] },
  ];
  const echoDays = [1, 7, 30, 90];
  const echoKeys = ['1d', '1w', '1m', '3m'];

  const events = [];
  for (let day = 0; day < 112; day += 2 + Math.floor(rand() * 2)) {
    events.push({ t: start + day * DAY + (8 + rand() * 12) * HOUR, kind: 'ground', day });
  }
  for (const p of passages) events.push({ t: start + p.day * DAY + 15 * HOUR, kind: 'passage', p });
  events.sort((a, b) => a.t - b.t);

  const made = [];
  for (const e of events) {
    if (e.kind === 'ground') {
      add(ground(e.day), e.t);
      continue;
    }
    const { p } = e;
    let id = null;
    p.arc.forEach(([h, tone, charge, far, open, clear], i) => {
      const t = e.t + h * HOUR;
      const r = add({ tone, charge, far, open, clear }, t, null, p.sides?.[i] ?? null);
      if (i === 0) {
        id = r.passageId;
        namePassage(s, id, p.name);
        const what = suggest(p.name)[0];
        if (what?.exact) setKind(s, id, kindFrom(what.entry, p.name));
        if (p.arc.length > 1) beginPassage(s, id);
      }
      if (i === p.arc.length - 1 && p.arc.length > 1) landPassage(s, id, t);
    });
    made.push({ id, p, end: e.t + p.arc.at(-1)[0] * HOUR });
  }

  for (const { id, p, end } of made) {
    if (!p.pulls) continue;
    const passage = s.passages.find(x => x.id === id);
    passage.echo = true;
    p.pulls.forEach((pull, i) => {
      const t = end + echoDays[i] * DAY + 3 * HOUR;
      if (t > now) return;
      const g = ground((t - start) / DAY);
      add({ ...g, pull }, t, { passageId: id, key: echoKeys[i] });
    });
  }

  const retreat = s.passages.find(x => x.name === 'Five-day silent retreat');
  if (retreat) updatePoint(s, retreat.id, retreat.points[2].id, { note: 'Day three. The noise stopped arguing with itself.' });

  // A few of the sample check-ins have been matched: [trails, symmetry, curvature], in the order they were made.
  const matched = {
    'Breathwork': [null, [35, null, null], [20, 58, null]],
    'Five-day silent retreat': [null, null, [null, 70, 22]],
    'Mushrooms, 2 g': [null, [55, 38, 35], [88, 92, 82], [42, 72, 30]],
  };
  for (const [name, list] of Object.entries(matched)) {
    const passage = s.passages.find(x => x.name === name);
    list.forEach((m, i) => {
      const pt = passage?.points[i];
      if (!m || !pt) return;
      if (!pt.how?.turns) return setMatch(s, passage.id, pt.id, { trails: m[0], symmetry: m[1], curve: m[2] });
      // made with dials: each of the three is a side of its own, turned like the rest
      ['trails', 'symmetry', 'curve'].forEach((key, k) => {
        if (m[k] !== null) turnPoint(s, passage.id, pt.id, key, tens(m[k]), turnOf(pt.how.by || 'drag', key, tens(m[k])));
      });
    });
  }

  // Two sample deep reports: one finished and followed at two echoes, one stopped partway.
  const report = (name, at, answers, skipped = []) => {
    const passage = s.passages.find(x => x.name === name);
    const echo = passage?.points.find(pt => pt.echoKey === at);
    if (!passage || (at !== 'after' && !echo)) return;
    const t = at === 'after' ? passage.endedAt + 2 * HOUR : echo.t + 5 * 60e3;
    const meta = { now: t, v: INSTRUMENT, tz: -new Date(t).getTimezoneOffset() };
    for (const [key, value] of Object.entries(answers)) answerDeep(s, passage.id, at, key, value, meta);
    seenDeep(s, passage.id, at, skipped, meta);
  };
  report('Mushrooms, 2 g', 'after', {
    free_text: 'The walls breathed, and then there was no one watching them. I laughed, cried, and came back slowly. It felt like being shown how hard I hold on.',
    ego_dissolution: 8, absorption: 9, time_distortion: 9, time_direction: 'timeless',
    connectedness_self: 7, connectedness_others: 8, connectedness_world: 10,
    insightfulness: 8, noetic: 7, sacredness: 6,
    challenge_emotional: 5, challenge_bodily: 3, challenge_destabilising: 4,
    challenge_text: 'An hour in I was sure I had broken something for good. It passed when I lay down.',
  }, ['residual_text']);
  report('Mushrooms, 2 g', '1d', {
    unfolding_text: 'Quieter. I keep noticing my shoulders drop.',
    connectedness_self: 8, connectedness_others: 8, connectedness_world: 7, insightfulness: 6, noetic: 6,
    challenge_emotional: 2, challenge_destabilising: 1,
  }, ['residual_text']);
  report('Mushrooms, 2 g', '1w', {
    unfolding_text: 'The glow has faded. The slower mornings have not.',
    connectedness_self: 7, connectedness_others: 6, connectedness_world: 6, insightfulness: 5, noetic: 5,
    challenge_emotional: 2, challenge_destabilising: 0,
  }, ['residual_text']);
  report('Breathwork', 'after', {
    free_text: 'Hands went stiff, then a wave of heat, then tears I did not expect.',
    ego_dissolution: 4, absorption: 8, time_distortion: 5, time_direction: 'slower',
    connectedness_others: 6, connectedness_world: 6,
  }, ['connectedness_self']);

  s.passages.sort((a, b) => a.startedAt - b.startedAt);
  return s;
}
