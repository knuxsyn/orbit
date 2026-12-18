// What the hand can feel. A phone that lets a web page buzz gives a short
// tick at every step of a dial and a longer one when the dial is kept. An
// iPhone does not let a web page do this at all, so there each step is only
// heard and seen. Which of the three it was is kept with the check-in.

const buzz = ms => {
  try { globalThis.navigator?.vibrate?.(ms); } catch { /* not allowed just now: nothing is lost */ }
};

export const Feel = {
  get can() { return typeof globalThis.navigator?.vibrate === 'function'; },
  tick: () => buzz(8),
  thud: () => buzz(22),
};
