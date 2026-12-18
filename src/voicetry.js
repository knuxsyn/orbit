// Try your voice: a plain check, in Vault, that Orbit can hear a hum and turn
// a dial with it. It shows how loud it hears you, the note, and one dial that
// moves; and when something is wrong it says what, in words. It makes no
// check-in, and like the rest of Orbit it records, keeps and sends nothing.

import { Mic } from './voice.js';
import { Glide, noteName } from './pitch.js';
import { TOP } from './turn.js';
import { h } from './ui.js';

const QUIET_MS = 2500; // this long with nothing heard before saying so
const NOISE_MS = 1500; // this long with sound but no note before saying so
const HOLD_MS = 400; // a note stays on show this long after it is last heard
const START = TOP / 2; // the dial starts in the middle, so it can go either way
const WORKED = 2; // steps moved by voice before it is called working

// What to say, from what is known. Pure, so every line of it can be tested.
export function sayWhat({ status, stalled = false, level = 0, floor = 0, hz = null, quietMs = 0, unclearMs = 0, moved = 0 }) {
  if (status === 'off') return moved >= WORKED ? 'It worked. Switch it on above to use your voice in a check-in.' : 'Tap Start, then hum one steady note.';
  if (status === 'asking') return 'Your device is asking. Choose Allow.';
  if (status === 'denied') return 'This browser will not give Orbit the microphone. If Orbit is open inside another app, open it in Safari or Chrome instead. Otherwise, allow the microphone for this site in the browser’s settings and try again.';
  if (status === 'none') return 'No microphone was found here.';
  if (status === 'failed') return 'The microphone would not open. Something else may be using it. Close that, then try again.';
  if (stalled) return 'Tap anywhere once, so Orbit can hear you.';
  if (moved >= WORKED) return 'It works. Your voice turns the dial.';
  if (hz !== null) return 'It hears you. Slide higher for more, lower for less.';
  if (level >= floor && unclearMs >= NOISE_MS) return 'It hears sound, but not one steady note. Hum, rather than whisper or speak.';
  if (quietMs >= QUIET_MS) return 'Listening, but it hears almost nothing. Hum louder, or come closer.';
  return 'Listening. Hum one steady note.';
}

// Where a loudness sits along the bar: 0.001 at the left end, 0.3 at the
// right, each step to the right about three times louder.
export const across = level => Math.max(0, Math.min(1, Math.log10(Math.max(level, 0.001) / 0.001) / Math.log10(300)));

export function voiceTry() {
  const mic = new Mic();
  const glide = new Glide();
  let value = START, moved = 0;
  let running = false;
  let last = null; // the latest reading
  let quietSince = null, noisySince = null, noteAt = -Infinity, noteHz = null, techAt = -Infinity;

  const say = h('p', { class: 'vt-say', role: 'status' });
  const level = h('i', { class: 'vt-level' });
  const line = h('i', { class: 'vt-floor' });
  const note = h('p', { class: 'vt-note' });
  const num = h('b', { class: 'vt-num' });
  const marks = Array.from({ length: TOP }, () => h('i', {}));
  const dial = h('div', { class: 'vt-dial', role: 'img' }, num, h('span', { class: 'vt-marks' }, marks));
  const live = h('div', { class: 'vt-live', hidden: true },
    h('div', { class: 'vt-meter', 'aria-hidden': 'true' }, level, line), note, dial);
  const button = h('button', { class: 'btn btn-solid', type: 'button', onclick: () => (mic.status === 'on' || mic.status === 'asking' ? stop() : start()) });
  const tech = h('p', { class: 'fine vt-tech' });
  const box = h('div', { class: 'voice-try' }, say, live, h('p', { class: 'btn-row' }, button), tech);

  const set = (el, text) => { if (el.textContent !== text) el.textContent = text; }; // unchanged words are not said again

  const draw = now => {
    const on = mic.status === 'on';
    set(button, on ? 'Stop listening' : mic.status === 'asking' ? 'Asking…' : 'Start listening');
    live.hidden = !on;
    set(num, String(value));
    marks.forEach((mark, i) => mark.classList.toggle('lit', i < value));
    dial.setAttribute('aria-label', `The dial is at ${value} of ${TOP}`);
    level.style.width = `${Math.round(across(on && last ? last.level : 0) * 100)}%`;
    line.style.left = `${Math.round(across(on && last ? last.floor : mic.floor) * 100)}%`;
    const shown = now - noteAt < HOLD_MS ? noteHz : null;
    set(note, shown ? `${noteName(shown)} · ${Math.round(shown)} Hz` : 'No note yet');
    set(say, sayWhat({
      status: mic.status, stalled: mic.stalled, moved,
      level: last?.level ?? 0, floor: last?.floor ?? mic.floor, hz: shown,
      quietMs: quietSince === null ? 0 : now - quietSince, unclearMs: noisySince === null ? 0 : now - noisySince,
    }));
    // A line to read back when something is wrong. Numbers settle four times a second.
    if (now - techAt > 250 || !on) {
      techAt = now;
      const { state, rate } = mic.engine;
      const parts = mic.status === 'off' && !mic.reason ? [] : [
        `microphone ${mic.status}${mic.reason ? ` (${mic.reason})` : ''}`,
        on ? `sound engine ${state}` : null, on && rate ? `${rate} Hz` : null,
        on && last ? `level ${last.level.toFixed(3)}, line ${last.floor.toFixed(3)}` : null,
      ].filter(Boolean);
      set(tech, parts.length ? `For fixing: ${parts.join(' · ')}` : '');
    }
  };

  const tick = now => {
    if (!running) return;
    if (!box.isConnected) return stop(); // the page moved on
    const heard = mic.read(now);
    if (heard) {
      last = heard;
      const loud = heard.level >= heard.floor;
      quietSince = loud ? null : quietSince ?? now;
      noisySince = loud && heard.hz === null ? noisySince ?? now : null;
      if (heard.hz !== null) { noteAt = now; noteHz = heard.hz; }
      const went = glide.feed(heard.hz, now);
      if (went) {
        const next = Math.max(0, Math.min(TOP, value + went));
        moved += Math.abs(next - value);
        value = next;
      }
    }
    draw(now);
    requestAnimationFrame(tick);
  };

  // Never from the background: leaving the screen hangs up.
  const hidden = () => { if (document.hidden) stop(); };
  const tapped = () => mic.nudge();

  async function start() {
    value = START;
    moved = 0;
    last = null;
    quietSince = noisySince = null;
    noteAt = -Infinity;
    glide.reset();
    const opening = mic.open(); // inside the tap
    draw(performance.now());
    const ok = await opening;
    if (!box.isConnected) return mic.close();
    if (ok) {
      running = true;
      document.addEventListener('visibilitychange', hidden);
      document.addEventListener('pointerup', tapped, true);
      requestAnimationFrame(tick);
    }
    draw(performance.now());
  }

  function stop() {
    running = false;
    mic.close();
    document.removeEventListener('visibilitychange', hidden);
    document.removeEventListener('pointerup', tapped, true);
    if (box.isConnected) draw(performance.now());
  }

  draw(0);
  return box;
}
