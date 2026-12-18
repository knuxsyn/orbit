// What the hand can feel. A phone that lets a web page buzz gives a short
// tick at every step of a dial and a longer one when the dial is kept. An
// iPhone does not let a web page do this at all, so there each step is only
// heard and seen. Which of the three it was is kept with the check-in.

const buzz = ms => {
  try { globalThis.navigator?.vibrate?.(ms); } catch { /* not allowed just now: nothing is lost */ }
};

export const Feel = {
  // A laptop's browser has the same call and no motor behind it, so the call
  // alone proves nothing: it has to be a device that is touched.
  get can() {
    const nav = globalThis.navigator;
    return typeof nav?.vibrate === 'function' && (nav.maxTouchPoints ?? 0) > 0;
  },
  tick: () => buzz(8),
  thud: () => buzz(22),
};
