// One turn of a dial, and what the orb offers next. Pure: no screen, no clock.
//
// A dial has eleven places, 0 to 10. Anything can turn it, up or down: a thumb
// dragged along the glass, two fingers twisted or spread, a voice sliding
// higher or lower, the arrow keys. They all push the same dial, so a turn begun
// one way can be finished another, and whatever was turned up can be turned
// back down.

import { CORE, SIDES, MATCH, TWO_ENDED, STEP, valueAt } from './model.js';

export const TOP = 10;

// What one step costs: pixels of drag, degrees of twist, and the natural log
// of how much two fingers spread (0.16 is about a sixth wider).
export const UNIT = { drag: 26, twist: 30, pinch: 0.16 };
const WHOLE = ['voice', 'tap', 'keys']; // these arrive already counted in steps

const hold = v => Math.max(0, Math.min(TOP, Math.round(Number(v) || 0)));

export class Dial {
  #value; #from; #t0; #by = 'none'; #moves = 0; #part = {};

  constructor(start, now) {
    this.#value = this.#from = hold(start);
    this.#t0 = now;
  }

  get value() { return this.#value; }
  get moved() { return this.#moves > 0; }

  #move(kind, steps) {
    const to = Math.max(0, Math.min(TOP, this.#value + steps));
    const went = to - this.#value;
    if (went) {
      this.#value = to;
      this.#by = kind;
      this.#moves += Math.abs(went);
    }
    return went;
  }

  // A stretch of drag, twist or pinch, in its own unit. Part-steps are carried
  // over to the next push. At either end nothing is carried, so the dial turns
  // back the moment the hand does.
  push(kind, amount) {
    if (!(kind in UNIT) || !Number.isFinite(amount)) return 0;
    const sum = (this.#part[kind] || 0) + amount / UNIT[kind];
    const steps = Math.trunc(sum);
    const went = this.#move(kind, steps);
    this.#part[kind] = went === steps ? sum - steps : 0;
    return went;
  }

  // Whole steps, from the voice, the two buttons or the keyboard.
  nudge(kind, steps) {
    if (!WHOLE.includes(kind) || !Number.isFinite(steps)) return 0;
    return this.#move(kind, Math.trunc(steps));
  }

  // How this turn was made (see `turns` in model.js).
  record(now) {
    return { by: this.#by, from: this.#from * STEP, moves: this.#moves, ms: Math.max(0, now - this.#t0) };
  }
}

// Where a dial starts. One already turned starts where it was left. Otherwise
// a two-ended dial starts in the middle and the rest start at none. The start
// is kept with the turn, so an answer left at its start can be told apart.
export function startOf(key, pt) {
  const had = valueAt(pt, key);
  if (had !== null) return Math.round(had / STEP);
  return TWO_ENDED.includes(key) ? TOP / 2 : 0;
}

// What the orb offers next, from what it has been told so far: up to three
// sides, most fitting first. Nothing already answered is offered again.
//   rough            -> difficulty
//   real difficulty  -> the body
//   changed senses   -> what they looked like (trails, symmetry, curvature)
//   far out          -> self and time, then senses and meaning
//   very charged, or very still -> the body
//   and otherwise the plain sides, in an order that suits an ordinary day
const PLAIN = ['clear', 'body', 'meaning', 'open', 'time', 'senses', 'hard'];

export function offerFor(pt, { echo = false, limit = 3 } = {}) {
  const at = key => valueAt(pt, key);
  const want = [];
  if (echo) want.push('pull');
  if (at('tone') !== null && at('tone') <= 30) want.push('hard');
  if ((at('hard') ?? 0) >= 40) want.push('body');
  if ((at('senses') ?? 0) >= 10) want.push(...MATCH);
  if ((at('far') ?? 0) >= 60) want.push('open', 'time');
  if (at('charge') !== null && (at('charge') >= 80 || at('charge') <= 20)) want.push('body');
  if ((at('far') ?? 0) >= 40) want.push('senses', 'meaning');
  want.push(...PLAIN);
  return [...new Set(want)].filter(key => at(key) === null).slice(0, limit);
}

// Every side there is, said or not, for choosing one by hand.
export function ringFor(pt, { echo = false } = {}) {
  return [...(echo ? ['pull'] : []), ...SIDES, ...MATCH].map(key => ({ key, value: valueAt(pt, key) }));
}

// A great deal of difficulty: the way to help comes into reach.
export const tooMuch = pt => (valueAt(pt, 'hard') ?? 0) >= 80;

// The three turns every check-in begins with, and which comes after which.
export const nextCore = key => CORE[CORE.indexOf(key) + 1] ?? null;
