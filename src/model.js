// Orbit's data, and every rule about it. Pure functions over one plain object:
// no DOM, no storage, no clock of its own (callers pass `now`).
//
//   state   { v, createdAt, passages[] }
//   passage { id, name, kind, startedAt, endedAt, open, echo, points[], deep[] }
//   kind    { family, type, details, raw }   what it was, if said (see kinds.js)
//   point   { id, t, phase, echoKey, tone, charge, far, open, clear, pull, note, match, how }
//   how     { v, tz, by, holdMs, farHeld, sound, reduced }   how it was made (see INSTRUMENT)
//   deep    { id, at, set, v, tz, startedAt, t, a }          a deep report (see DEEP_ITEMS)
//
// Every dimension is 0..100, or null when it was not answered. Null is never
// replaced with a default: a skipped question must not look like a 50.

export const DAY = 864e5;
const HOUR = 36e5;

// The version of Orbit that makes a check-in, kept on the check-in. It is the
// same number as VERSION in sw.js (a test holds them together): raise both
// with every release, so a number can always be traced to the exact gesture,
// picture and sound that produced it.
export const INSTRUMENT = 7;

export const DIMS = ['tone', 'charge', 'far', 'open', 'clear'];

export const DIM_INFO = {
  tone: { label: 'Tone', low: 'rough', high: 'radiant', more: 'Brighter', less: 'Rougher' },
  charge: { label: 'Charge', low: 'still', high: 'electric', more: 'More charged', less: 'Stiller' },
  far: { label: 'Far', low: 'ordinary', high: 'another world', more: 'Further out', less: 'Closer to ordinary' },
  open: { label: 'Open', low: 'separate', high: 'boundless', more: 'More open', less: 'More separate' },
  clear: { label: 'Clear', low: 'foggy', high: 'lucid', more: 'Clearer', less: 'Foggier' },
  pull: { label: 'Pull', low: 'gone', high: 'still strong' },
};

export const ECHOES = [
  { key: '1d', label: 'one day on', after: DAY, until: 3 * DAY },
  { key: '1w', label: 'one week on', after: 7 * DAY, until: 14 * DAY },
  { key: '1m', label: 'one month on', after: 30 * DAY, until: 50 * DAY },
  { key: '3m', label: 'three months on', after: 90 * DAY, until: 150 * DAY },
];

const QUIET_CLOSE = 18 * HOUR; // an open passage closes itself after this much silence
const GROUND_SIDE_MIN = 3; // fewest ground points on each side before a shift is spoken
const GROUND_SIDE_MAX = 7;
const VALUE_KEYS = [...DIMS, 'pull'];

let counter = 0;
function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  counter += 1;
  return `${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 10)}`;
}

function clampValue(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return null;
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function emptyState(now) {
  return { v: 1, createdAt: now, passages: [] };
}

export function findPassage(state, id) {
  return state.passages.find(p => p.id === id) || null;
}

export function openPassage(state) {
  return state.passages.find(p => p.open) || null;
}

// How a check-in was made, kept beside its numbers so they can be read
// honestly later. Nothing here is asked: the app notes it as you let go.
//
//   v        the version of Orbit that made it
//   tz       the clock's offset from UTC in minutes, east positive
//   by       'hold' (a touch) or 'keys' (the keyboard)
//   holdMs   how long the touch lasted
//   farHeld  what Far was on letting go, before any change on its string
//   sound    'on', 'off' (switched off), or 'blocked' (on, but the device was
//            not letting it play). A phone on silent cannot be told from 'on'.
//   reduced  whether the device asked for reduced motion
//
// As everywhere, what is not known is null. Check-ins made before version 6
// have no record at all (how: null), and are never filled in afterwards.
const HOW_BY = ['hold', 'keys'];
const HOW_SOUND = ['on', 'off', 'blocked'];

function cleanHow(how) {
  if (!how || typeof how !== 'object') return null;
  const whole = (v, low, high) => (Number.isFinite(v) ? Math.max(low, Math.min(high, Math.round(v))) : null);
  const by = HOW_BY.includes(how.by) ? how.by : null;
  return {
    v: whole(how.v, 0, 1e6),
    tz: whole(how.tz, -720, 840), // the world's zones run from 12 hours behind to 14 ahead
    by,
    holdMs: by === 'hold' ? whole(how.holdMs, 0, HOUR) : null,
    farHeld: clampValue(how.farHeld),
    sound: HOW_SOUND.includes(how.sound) ? how.sound : null,
    reduced: typeof how.reduced === 'boolean' ? how.reduced : null,
  };
}

function makePoint(dims, now, phase, { echoKey = null, how = null } = {}) {
  const pt = { id: newId(), t: now, phase, echoKey };
  for (const k of VALUE_KEYS) pt[k] = clampValue(dims[k]);
  pt.note = null;
  pt.match = null;
  pt.how = cleanHow(how);
  return pt;
}

// Record one check-in. It answers an echo, joins the open passage, or stands
// alone as a closed one-point passage. `how` is how it was made, if known.
export function addPoint(state, { dims, now, echoOf = null, how = null }) {
  if (echoOf) {
    const p = findPassage(state, echoOf.passageId);
    if (p) {
      const pt = makePoint(dims, now, 'echo', { echoKey: echoOf.key, how });
      p.points.push(pt);
      return { passageId: p.id, pointId: pt.id };
    }
  }
  const open = openPassage(state);
  if (open) {
    const pt = makePoint(dims, now, 'during', { how });
    open.points.push(pt);
    return { passageId: open.id, pointId: pt.id };
  }
  const pt = makePoint(dims, now, 'pulse', { how });
  const p = { id: newId(), name: null, kind: null, startedAt: now, endedAt: now, open: false, echo: false, points: [pt] };
  state.passages.push(p);
  return { passageId: p.id, pointId: pt.id };
}

export function updatePoint(state, passageId, pointId, patch) {
  const pt = findPassage(state, passageId)?.points.find(x => x.id === pointId);
  if (!pt) return;
  for (const k of VALUE_KEYS) if (k in patch) pt[k] = clampValue(patch[k]);
  if ('note' in patch) {
    const note = (patch.note || '').trim().slice(0, 2000);
    pt.note = note || null;
  }
}

export function removePoint(state, passageId, pointId) {
  const p = findPassage(state, passageId);
  if (!p) return;
  p.points = p.points.filter(x => x.id !== pointId);
  if (!p.points.length) removePassage(state, passageId);
}

export function removePassage(state, passageId) {
  state.passages = state.passages.filter(p => p.id !== passageId);
}

export function namePassage(state, passageId, name) {
  const p = findPassage(state, passageId);
  if (!p) return;
  const clean = (name || '').trim().slice(0, 60);
  p.name = clean || null;
}

// What the passage was. Kept to known fields; anything else is dropped.
const KIND_DETAILS = { group: 'string', amount: 'number', unit: 'string', route: 'string', unsure: 'boolean', minutes: 'number' };
export function setKind(state, passageId, kind) {
  const p = findPassage(state, passageId);
  if (!p) return;
  if (!kind || typeof kind.type !== 'string' || typeof kind.family !== 'string') { p.kind = null; return; }
  const details = {};
  for (const [k, type] of Object.entries(KIND_DETAILS)) {
    const v = kind.details?.[k];
    if (typeof v !== type || (type === 'number' && !(Number.isFinite(v) && v >= 0))) continue;
    details[k] = type === 'string' ? v.slice(0, 40) : v;
  }
  if (details.amount === undefined) delete details.unit; // a unit with no amount says nothing
  p.kind = { family: kind.family.slice(0, 24), type: kind.type.slice(0, 60), details, raw: String(kind.raw ?? '').trim().slice(0, 60) };
}

export function setEcho(state, passageId, on) {
  const p = findPassage(state, passageId);
  if (p) p.echo = Boolean(on);
}

const ownPoints = p => p.points.filter(pt => pt.phase !== 'echo');

// "I'm about to begin something": the check-in just made becomes the Before.
export function beginPassage(state, passageId) {
  const p = findPassage(state, passageId);
  if (!p) return;
  const already = openPassage(state);
  if (already && already.id !== p.id) landPassage(state, already.id, p.startedAt);
  p.open = true;
  p.endedAt = null;
  const first = ownPoints(p)[0];
  if (first) first.phase = 'before';
}

export function landPassage(state, passageId, now) {
  const p = findPassage(state, passageId);
  if (!p) return;
  const own = ownPoints(p);
  if (own.length > 1) own.at(-1).phase = 'after';
  p.open = false;
  p.endedAt = now;
  p.echo = true;
}

export function autoClose(state, now) {
  const p = openPassage(state);
  if (!p) return false;
  const own = ownPoints(p);
  const last = own.at(-1);
  if (!last || now - last.t <= QUIET_CLOSE) return false;
  if (own.length > 1) last.phase = 'after';
  p.open = false;
  p.endedAt = last.t;
  p.echo = true;
  return true;
}

export function echoSchedule(passage, now) {
  if (!passage.echo) return [];
  const anchor = passage.endedAt ?? ownPoints(passage).at(-1)?.t ?? passage.startedAt;
  return ECHOES.map(e => {
    const point = passage.points.find(pt => pt.phase === 'echo' && pt.echoKey === e.key) || null;
    const dueAt = anchor + e.after;
    const endAt = anchor + e.until;
    const status = point ? 'done' : now < dueAt ? 'waiting' : now < endAt ? 'due' : 'passed';
    return { key: e.key, label: e.label, dueAt, endAt, point, status };
  });
}

export function dueEchoes(state, now) {
  const due = [];
  for (const passage of state.passages) {
    for (const e of echoSchedule(passage, now)) {
      if (e.status === 'due') due.push({ passage, key: e.key, label: e.label, dueAt: e.dueAt });
    }
  }
  return due.sort((a, b) => a.dueAt - b.dueAt);
}

// How much an experience still weighs. Only an answered echo can say; until
// then the passage is "unweighed" and shows only how far out it went.
export function pullOf(passage) {
  const fars = ownPoints(passage).map(pt => pt.far).filter(v => v !== null);
  const peakFar = fars.length ? Math.max(...fars) : null;
  const echoes = passage.points.filter(pt => pt.phase === 'echo' && pt.pull !== null).sort((a, b) => a.t - b.t);
  if (!echoes.length) return { weighed: false, pull: null, peakFar };
  return { weighed: true, pull: echoes.at(-1).pull, peakFar };
}

export function passageShift(passage) {
  const own = ownPoints(passage);
  if (own.length < 2) return null;
  const before = own.find(pt => pt.phase === 'before') || own[0];
  const after = own.at(-1);
  if (before === after) return null;
  const deltas = {};
  for (const k of DIMS) deltas[k] = before[k] === null || after[k] === null ? null : after[k] - before[k];
  return { before, after, deltas };
}

export function median(values) {
  const v = values.filter(x => x !== null && x !== undefined).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// The ground is where you are when nothing special is happening: unnamed
// check-ins, the Before of a passage, and echoes. Named moments are weather.
export function groundPoints(state) {
  const pts = [];
  for (const p of state.passages) {
    for (const pt of p.points) {
      if ((pt.phase === 'pulse' && p.name === null) || pt.phase === 'before' || pt.phase === 'echo') pts.push(pt);
    }
  }
  return pts.sort((a, b) => a.t - b.t);
}

// Has the ground moved? Within a period (all time by default), compare the
// median of the earliest ground points with the median of the latest ones.
// Says nothing on thin data.
export function groundShift(state, { from = -Infinity, to = Infinity } = {}) {
  const pts = groundPoints(state).filter(pt => pt.t >= from && pt.t <= to);
  const count = pts.length;
  const k = Math.min(GROUND_SIDE_MAX, Math.floor(count / 2));
  if (k < GROUND_SIDE_MIN) return { enough: false, need: GROUND_SIDE_MIN * 2 - count, count };
  const earlier = pts.slice(0, k);
  const recent = pts.slice(count - k);
  const now = {}, then = {}, deltas = {};
  for (const dim of DIMS) {
    const a = earlier.map(pt => pt[dim]).filter(v => v !== null);
    const b = recent.map(pt => pt[dim]).filter(v => v !== null);
    then[dim] = a.length >= 2 ? median(a) : null;
    now[dim] = b.length >= 2 ? median(b) : null;
    deltas[dim] = then[dim] === null || now[dim] === null ? null : Math.round(now[dim] - then[dim]);
  }
  return { enough: true, need: 0, count, k, now, then, deltas, from: earlier[0].t, since: earlier.at(-1).t, recentFrom: recent[0].t };
}

export function recentNames(state, limit = 8) {
  const seen = new Set();
  const names = [];
  for (const p of [...state.passages].sort((a, b) => b.startedAt - a.startedAt)) {
    if (!p.name) continue;
    const key = p.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(p.name);
    if (names.length >= limit) break;
  }
  return names;
}

// ---- the trajectory -------------------------------------------------------
// Three readings of the same check-ins, each in the order the orb visits them.

const THREAD_MAX = 12;
const byTime = (a, b) => a.t - b.t;

// The thread on the field: the path of the open passage so far, or else the
// last few check-ins of any kind.
export function threadOf(state, limit = 5) {
  const open = openPassage(state);
  const own = open ? ownPoints(open) : [];
  if (own.length) return own.slice(-THREAD_MAX);
  return state.passages.flatMap(p => p.points).sort(byTime).slice(-limit);
}

// One passage replayed: its check-ins in order, then each echo it was given.
export function replayOf(passage) {
  return [...passage.points].sort(byTime).map(pt => ({ pt, passage }));
}

// A stretch of time replayed: every check-in in it, in order. When there are
// too many to watch, each passage keeps its first, its furthest out and its
// last, and after that the list thins evenly.
export function timelapseOf(state, { from = -Infinity, to = Infinity, cap = 40 } = {}) {
  let steps = [];
  for (const passage of state.passages) {
    for (const pt of passage.points) if (pt.t >= from && pt.t <= to) steps.push({ pt, passage });
  }
  steps.sort((a, b) => a.pt.t - b.pt.t);
  if (steps.length > cap) {
    const keep = new Set();
    for (const p of state.passages) {
      const own = ownPoints(p);
      if (!own.length) continue;
      keep.add(own[0]).add(own.at(-1)).add(own.reduce((a, b) => ((b.far ?? 0) > (a.far ?? 0) ? b : a)));
    }
    steps = steps.filter(s => s.pt.phase === 'echo' || keep.has(s.pt));
  }
  if (steps.length > cap) {
    const every = (steps.length - 1) / (cap - 1);
    steps = Array.from({ length: cap }, (_, i) => steps[Math.round(i * every)]);
  }
  return steps;
}

export function lastPoint(state) {
  let best = null;
  for (const p of state.passages) for (const pt of p.points) if (!best || pt.t > best.t) best = pt;
  return best;
}

const bucket = v => Math.min(4, Math.floor(v / 20));
export const WORDS = {
  tone: ['rough', 'uneasy', 'even', 'good', 'radiant'],
  charge: ['still', 'calm', 'awake', 'charged', 'electric'],
  far: ['close to ordinary', 'a little way out', 'well out', 'far out', 'in another world'],
  open: ['separate', 'guarded', 'porous', 'open', 'boundless'],
  clear: ['foggy', 'hazy', 'plain', 'clear', 'lucid'],
  pull: ['gone quiet', 'faint', 'present', 'strong', 'still reshaping things'],
};

export function wordFor(dim, value) {
  return value === null || value === undefined ? null : WORDS[dim][bucket(value)];
}

// One plain sentence for a check-in: "Good and calm, a little way out."
export function describe(dims) {
  const tone = wordFor('tone', dims.tone ?? 50);
  const charge = wordFor('charge', dims.charge ?? 50);
  const far = wordFor('far', dims.far ?? 0);
  return `${tone[0].toUpperCase()}${tone.slice(1)} and ${charge}, ${far}.`;
}

// ---- Match it ---------------------------------------------------------------
// Three more things a check-in can hold, set by tuning the orb until it looks
// and sounds like the moment did. Each is 0 to 100, or null when left alone.

export const MATCH = ['trails', 'symmetry', 'curve'];
export const MATCH_INFO = {
  trails: { label: 'Trails', low: 'no trails', high: 'long trails' },
  symmetry: { label: 'Symmetry', low: 'scattered', high: 'perfect symmetry' },
  curve: { label: 'Curvature', low: 'flat space', high: 'endless curve' },
};

export function setMatch(state, passageId, pointId, match) {
  const pt = findPassage(state, passageId)?.points.find(x => x.id === pointId);
  if (!pt) return;
  const kept = {};
  for (const k of MATCH) kept[k] = clampValue(match?.[k]);
  pt.match = MATCH.some(k => kept[k] !== null) ? kept : null;
}

// How many times the pattern repeats around the orb. Under 10 it does not.
const FOLDS = [3, 4, 6, 8, 12];
export function foldOf(symmetry) {
  if (symmetry === null || symmetry === undefined || symmetry < 10) return 0;
  return FOLDS[Math.min(FOLDS.length - 1, Math.floor((symmetry - 10) / 18))];
}

const TRAIL_WORDS = ['no trails', 'faint trails', 'trails', 'long trails', 'very long trails'];
const FOLD_WORDS = { 0: 'scattered', 3: 'threefold', 4: 'fourfold', 6: 'sixfold', 8: 'eightfold', 12: 'twelvefold' };
const CURVE_WORDS = ['flat', 'gently curved', 'curved', 'deeply curved', 'endlessly curved'];

// A match in words: "long trails, sixfold, deeply curved".
export function matchWords(match) {
  if (!match) return '';
  const parts = [];
  if (match.trails !== null && match.trails !== undefined) parts.push(TRAIL_WORDS[bucket(match.trails)]);
  if (match.symmetry !== null && match.symmetry !== undefined) parts.push(FOLD_WORDS[foldOf(match.symmetry)]);
  if (match.curve !== null && match.curve !== undefined) parts.push(CURVE_WORDS[bucket(match.curve)]);
  return parts.join(', ');
}

// ---- the deep report --------------------------------------------------------
//
// Optional depth for a passage. The questions are a curated part of a longer
// research question set (version DEEP_SET), kept word for word and on its own
// scale, 0 to 10, so an answer here means what it means there. Kept: what a
// person can watch change in themselves over time. Left out: what the gesture
// already says (how intense, how pleasant, how activated, how clear) and what
// Match it already draws (how perception changed).
//
// A report belongs to a passage and to one moment, `at`:
//   'after'              about the experience itself, once it has landed
//   '1d' '1w' '1m' '3m'  about the last few days, when that echo is answered
//
//   report { id, at, set, v, tz, startedAt, t, a }
//   a      { item: 0..10 | null, time_direction: one of DEEP_TIME | null, *_text: string | null }
//
// In `a`, null means the question was shown and left; a key that is missing
// means it was never shown. Neither is ever filled in with a middle value.

export const DEEP_SET = '0.3';
export const DEEP_TIME = ['slower', 'faster', 'timeless', 'fragmented'];
export const CARE_AT = 8; // "losing footing" at or above this brings the calm note
export const HARD_AT = 4; // any difficulty at or above this asks about the hard part
const OFFER_FOR = 2 * DAY; // how long the field goes on offering a report
const FAR_OUT = 60; // a single check-in this far out is worth saying more about
const STRONG_PULL = 60; // and so is an echo that still pulls this hard
const TEXT_MAX = 4000;

const NOT_AT_ALL = { low: 'not at all', high: 'overwhelmingly' };
const APART = { low: 'isolated/separate', high: 'complete unity' };

export const DEEP_ITEMS = {
  ego_dissolution: { label: 'Sense of self', prompt: 'How much did your usual sense of being a separate self loosen or dissolve?', low: 'fully intact ordinary self', high: 'complete dissolution, no self-boundary' },
  absorption: { label: 'Absorption', prompt: 'How absorbed or immersed were you — how much did the rest of the world drop away?', low: 'not at all, easily distracted', high: 'totally absorbed' },
  time_distortion: { label: 'Time', prompt: 'How altered was your sense of time?', low: 'normal', high: 'completely altered/timeless' },
  connectedness_self: { label: 'To yourself', prompt: 'How connected did you feel to yourself — your body, emotions and inner life?', ...APART },
  connectedness_others: { label: 'To other people', prompt: 'How connected did you feel to other people?', ...APART },
  connectedness_world: { label: 'To the world', prompt: 'How connected did you feel to the world around you — nature, the world, or everything?', ...APART },
  insightfulness: { label: 'Insight', prompt: 'How much did you understand something about yourself or your life that you hadn’t understood before?', low: 'flat, nothing meant anything', high: 'everything charged with meaning' },
  noetic: { label: 'Known as true', prompt: 'How much did it feel like you came to know something true about reality — not as a thought, but as direct knowledge?', low: 'not at all', high: 'completely' },
  sacredness: { label: 'Sacred', prompt: 'How much did it feel sacred?', low: 'not at all', high: 'profoundly sacred' },
  challenge_emotional: { label: 'Emotional difficulty', prompt: 'How much fear, anxiety, grief, sadness, shame or despair was there?', ...NOT_AT_ALL },
  challenge_bodily: { label: 'Bodily difficulty', prompt: 'How much nausea, pain, pressure, or feeling physically unwell was there?', ...NOT_AT_ALL },
  challenge_destabilising: { label: 'Losing footing', prompt: 'How much was there a sense that something was going wrong, that you were losing your mind, that you weren’t safe, that you were cut off from everything, or that you or something in you was dying?', ...NOT_AT_ALL },
};

export const DEEP_TEXTS = {
  free_text: 'Before any further rating: describe it in your own words. Take as long as you like. Anything that stands out — sensations, emotions, thoughts, images, sense of self, time, the world.',
  unfolding_text: 'Since the experience, has anything unfolded from it — changes in how you feel, think, relate, or act? Anything that faded?',
  challenge_text: 'Would you say more about the difficult part?',
  residual_text: 'Anything the scales missed?',
};

// One screen at a time. `text` opens a screen with own words; `hard` is asked
// only when a difficulty reached HARD_AT; `last` closes the report.
const DIFFICULT = ['challenge_emotional', 'challenge_bodily', 'challenge_destabilising'];
const DEEP_AFTER = [
  { title: 'In your own words', text: 'free_text' },
  { title: 'Self', items: ['ego_dissolution', 'absorption', 'time_distortion'] },
  { title: 'Connection', items: ['connectedness_self', 'connectedness_others', 'connectedness_world'] },
  { title: 'Meaning', items: ['insightfulness', 'noetic', 'sacredness'] },
  { title: 'Difficulty', items: DIFFICULT, hard: 'challenge_text', last: 'residual_text' },
];
const DEEP_NOW = [
  { title: 'Since then', text: 'unfolding_text' },
  { title: 'Connection', items: ['connectedness_self', 'connectedness_others', 'connectedness_world'] },
  { title: 'Meaning', items: ['insightfulness', 'noetic'] },
  { title: 'Difficulty', items: ['challenge_emotional', 'challenge_destabilising'], hard: 'challenge_text', last: 'residual_text' },
];
const DEEP_AT = ['after', ...ECHOES.map(e => e.key)];

export function deepForm(at) {
  return at === 'after' ? DEEP_AFTER : DEEP_NOW;
}

export function deepRatings(at) {
  return deepForm(at).flatMap(screen => screen.items || []);
}

// every key a screen may store, in the order it asks
export function screenKeys(screen) {
  const items = screen.items || [];
  return [screen.text, ...items, items.includes('time_distortion') ? 'time_direction' : null, screen.hard, screen.last].filter(Boolean);
}

export function deepOf(passage, at) {
  return (Array.isArray(passage?.deep) && passage.deep.find(r => r && r.at === at && r.a && typeof r.a === 'object')) || null;
}

// meta: { now, v, tz }, read by the caller as the report is first touched
function reportFor(state, passageId, at, meta) {
  const p = findPassage(state, passageId);
  if (!p || !DEEP_AT.includes(at)) return null;
  let r = deepOf(p, at);
  if (!r) {
    const whole = v => (Number.isFinite(v) ? Math.round(v) : null);
    r = { id: newId(), at, set: DEEP_SET, v: whole(meta.v), tz: whole(meta.tz), startedAt: meta.now, t: meta.now, a: {} };
    if (!Array.isArray(p.deep)) p.deep = [];
    p.deep.push(r);
  }
  return r;
}

export function answerDeep(state, passageId, at, key, value, meta) {
  if (!DEEP_AT.includes(at) || !deepForm(at).some(screen => screenKeys(screen).includes(key))) return;
  let kept;
  if (key in DEEP_ITEMS) kept = Number.isFinite(value) ? Math.max(0, Math.min(10, Math.round(value))) : null;
  else if (key === 'time_direction') {
    if (value !== null && !DEEP_TIME.includes(value)) return;
    kept = value;
  } else kept = String(value ?? '').trim().slice(0, TEXT_MAX) || null;
  const r = reportFor(state, passageId, at, meta);
  if (!r) return;
  r.a[key] = kept;
  // which way time went is only a question while time was altered at all
  if (key === 'time_distortion' && !kept && 'time_direction' in r.a) r.a.time_direction = null;
  r.t = meta.now;
}

// These questions were on screen. Any left unanswered are stored as skipped.
export function seenDeep(state, passageId, at, keys, meta) {
  const allowed = deepForm(at).flatMap(screenKeys);
  const r = reportFor(state, passageId, at, meta);
  if (!r) return;
  for (const k of keys) {
    if (!allowed.includes(k) || k in r.a) continue;
    r.a[k] = null;
    r.t = meta.now; // reading back through a finished report changes nothing
  }
}

export function removeDeep(state, passageId, at) {
  const p = findPassage(state, passageId);
  if (p && Array.isArray(p.deep)) p.deep = p.deep.filter(r => r?.at !== at);
}

export function deepProgress(passage, at) {
  const a = deepOf(passage, at)?.a || {};
  const keys = deepRatings(at);
  return { answered: keys.filter(k => typeof a[k] === 'number').length, seen: keys.filter(k => k in a).length, of: keys.length };
}

export function needsCare(report) {
  return (report?.a?.challenge_destabilising ?? 0) >= CARE_AT;
}

export function wasHard(report) {
  return DIFFICULT.some(k => (report?.a?.[k] ?? 0) >= HARD_AT);
}

// When the field should offer a report. Only ever about the most recent
// check-in, so the offer ends by itself with the next one, and only when
// something in what was just done gives a reason:
//   'landed'   a passage with more than one check-in has just landed
//   'far'      a single check-in went far out
//   'matched'  a single check-in was matched (it was already being described)
//   'pull'     an echo was answered and it still pulls strongly
export function deepOffer(state, now) {
  let last = null, passage = null;
  for (const p of state.passages) for (const pt of p.points) if (!last || pt.t > last.t) { last = pt; passage = p; }
  if (!last || passage.open) return null;
  const at = last.phase === 'echo' ? last.echoKey : 'after';
  const since = at === 'after' ? Math.max(last.t, passage.endedAt ?? 0) : last.t;
  if (now - since > OFFER_FOR || !DEEP_AT.includes(at) || deepOf(passage, at)) return null;
  let reason = null;
  if (at !== 'after') reason = (last.pull ?? 0) >= STRONG_PULL ? 'pull' : null;
  else if (ownPoints(passage).length > 1) reason = 'landed';
  else if ((last.far ?? 0) >= FAR_OUT) reason = 'far';
  else if (last.match) reason = 'matched';
  return reason ? { passageId: passage.id, at, reason } : null;
}

// Then and now: every rating anyone has seen, after and at each echo, in the
// order they happened. A value is a number, null (skipped), or undefined
// (never asked at that moment).
const DEEP_COLUMN = { after: 'After', '1d': '1 day', '1w': '1 week', '1m': '1 month', '3m': '3 months' };
export function deepTable(passage) {
  const reports = DEEP_AT.map(at => deepOf(passage, at)).filter(Boolean);
  const rows = deepRatings('after')
    .filter(key => reports.some(r => key in r.a))
    .map(key => ({ key, label: DEEP_ITEMS[key].label, values: reports.map(r => r.a[key]) }));
  if (!rows.length) return null;
  return { columns: reports.map(r => ({ at: r.at, label: DEEP_COLUMN[r.at] })), rows };
}

// ---- how it was made ------------------------------------------------------

// Where a check-in's Far came from: 'hold', 'keys', or 'string' when it was
// changed on its string after letting go. Null when that was not recorded.
export function farSetBy(pt) {
  const how = pt?.how;
  if (!how || typeof how !== 'object' || typeof how.farHeld !== 'number') return null;
  if (pt.far !== how.farHeld) return 'string';
  return HOW_BY.includes(how.by) ? how.by : null;
}

// One quiet line for a check-in: "Held 4.2 s · sound on".
export function howWords(pt) {
  const how = pt?.how;
  if (!how || typeof how !== 'object') return '';
  const parts = [];
  if (how.by === 'keys') parts.push('Made with the keyboard');
  else if (typeof how.holdMs === 'number') parts.push(`Held ${seconds(how.holdMs)}`);
  if (HOW_SOUND.includes(how.sound)) parts.push({ on: 'sound on', off: 'sound off', blocked: 'sound not playing' }[how.sound]);
  if (farSetBy(pt) === 'string') parts.push(`far moved from ${how.farHeld} on its string`);
  if (how.reduced === true) parts.push('reduced motion');
  return parts.join(' · ');
}

export function seconds(ms) {
  const sec = ms / 1000;
  return `${sec < 10 ? Math.round(sec * 10) / 10 : Math.round(sec)} s`;
}

// A reading of how the check-ins were made, for the questions the record
// exists to answer: is the hold a usable way to say how far (how often is Far
// changed on its string afterwards), and does the score change what is kept
// or how long the hold lasts (sound on against sound off).
export function captureStats(state) {
  const pts = state.passages.flatMap(p => p.points).filter(pt => pt.how && typeof pt.how === 'object');
  const held = pts.filter(pt => pt.how.by === 'hold' && typeof pt.how.farHeld === 'number');
  const side = sound => {
    const of = pts.filter(pt => pt.how.sound === sound);
    const tones = of.map(pt => pt.tone).filter(v => typeof v === 'number');
    return {
      n: of.length,
      holdMs: median(of.map(pt => pt.how.holdMs)),
      tone: tones.length ? Math.round(tones.reduce((a, b) => a + b, 0) / tones.length) : null,
    };
  };
  return {
    n: pts.length,
    held: held.length,
    farMoved: held.filter(pt => farSetBy(pt) === 'string').length,
    on: side('on'),
    off: side('off'),
    blocked: pts.filter(pt => pt.how.sound === 'blocked').length,
  };
}

// Validate something read from storage or a backup file.
export function migrate(obj) {
  const ok = obj && typeof obj === 'object' && obj.v === 1 && Array.isArray(obj.passages)
    && obj.passages.every(p => p && typeof p.id === 'string' && Array.isArray(p.points)
      && p.points.every(pt => pt && typeof pt.t === 'number' && typeof pt.phase === 'string'));
  if (!ok) throw new Error('This is not an Orbit file.');
  return obj;
}
