// The deep report: optional depth for a passage, one short screen at a time.
// Every question can be left alone; leaving one is stored as a skip, never as
// a middle value. Answers are kept as they are given, so stopping anywhere
// loses nothing. The questions and their rules live in model.js (DEEP_ITEMS).
//
// Two forms share this view: 'after' (about the experience, once it has
// landed) and one per echo (about the last few days).

import {
  findPassage, deepForm, deepOf, screenKeys, answerDeep, seenDeep, removeDeep, needsCare, wasHard,
  DEEP_ITEMS, DEEP_TEXTS, DEEP_TIME, ECHOES, INSTRUMENT,
} from './model.js';
import { h, string, orb } from './ui.js';
import { back, confirmButton, passageTitle } from './views.js';
import { supportBar } from './support.js';

const own = p => p.points.filter(pt => pt.phase !== 'echo');

// the first screen with something not yet seen, so a report reopens where it stopped
function resumeAt(passage, at) {
  const a = deepOf(passage, at)?.a;
  if (!a) return 0;
  const i = deepForm(at).findIndex(screen => [screen.text, ...(screen.items || []), screen.last].filter(Boolean).some(k => !(k in a)));
  return i < 0 ? 0 : i;
}

export function deepView(app, passageId, at) {
  const { state } = app;
  const p = findPassage(state, passageId);
  const echo = ECHOES.find(e => e.key === at);
  const home = `#passage/${passageId}`;
  const view = h('section', { class: 'view deep', 'aria-labelledby': 'deep-title' });

  const point = !p ? null : echo ? p.points.find(pt => pt.echoKey === at)
    : own(p).reduce((a, b) => ((b.far ?? 0) > (a.far ?? 0) ? b : a), own(p)[0]);
  if (!p || (at !== 'after' && !echo) || !point || p.open) {
    view.append(back(p ? passageTitle(p) : 'Sky', p ? home : '#sky'), h('h1', { id: 'deep-title' }, 'Not yet'),
      h('p', { class: 'lede' }, p?.open ? 'The deep report opens once this has landed.' : 'There is nothing to go deeper into here yet.'));
    return view;
  }

  const form = deepForm(at);
  const key = `${passageId}/${at}`;
  if (app.ui.deep?.key !== key) app.ui.deep = { key, step: resumeAt(p, at) };
  const step = Math.max(0, Math.min(form.length - 1, app.ui.deep.step));
  const screen = form[step];
  const lastStep = step === form.length - 1;

  const meta = () => ({ now: app.now(), v: INSTRUMENT, tz: -new Date(app.now()).getTimezoneOffset() });
  const answers = () => deepOf(p, at)?.a || {};
  const put = (k, v) => { answerDeep(state, passageId, at, k, v, meta()); app.saveSoon(); };

  // what is on screen right now (some questions only appear after an answer)
  const shown = () => screenKeys(screen).filter(k =>
    k === 'time_direction' ? (answers().time_distortion ?? 0) > 0 : k === screen.hard ? wasHard(deepOf(p, at)) : true);
  const leave = to => {
    seenDeep(state, passageId, at, shown(), meta());
    app.saveSoon();
    if (to === null) { app.go(home); app.toast('Kept.'); return; }
    app.ui.deep.step = to;
    app.render();
    document.getElementById('panel').scrollTop = 0;
    document.getElementById('deep-title')?.focus();
  };

  // ---- top: where this belongs, and how far through -----------------------
  view.append(back(passageTitle(p), home, false), supportBar(),
    h('div', { class: 'deep-head' }, h('span', { class: 'deep-orb' }, orb(point, 54)),
      h('p', { class: 'soft' }, echo ? `${echo.label[0].toUpperCase()}${echo.label.slice(1)}` : 'About the experience')),
    h('ol', { class: 'deep-dots', role: 'img', 'aria-label': `Part ${step + 1} of ${form.length}` },
      form.map((_, i) => h('li', { class: i < step ? 'done' : i === step ? 'here' : null }))),
    h('h1', { id: 'deep-title', tabindex: '-1' }, screen.title));
  if (echo && screen.items) view.append(h('p', { class: 'soft' }, 'About the last few days, not the experience itself.'));

  const words = k => {
    const box = h('textarea', {
      class: 'note-input deep-words', rows: k === screen.text ? '4' : '2', 'aria-label': DEEP_TEXTS[k], maxlength: '4000',
      oninput: () => put(k, box.value),
    });
    box.value = answers()[k] || '';
    return box;
  };

  // ---- own words first ----------------------------------------------------
  if (screen.text) {
    view.append(h('p', { class: 'deep-q' }, DEEP_TEXTS[screen.text]), words(screen.text),
      h('p', { class: 'fine' }, 'You can speak instead of typing: tap the microphone on your keyboard.'));
  }

  // ---- the strings --------------------------------------------------------
  const care = h('p', { class: 'care', role: 'status', hidden: true },
    'That is a lot to have been through. It can settle, and you do not have to hold it alone. ',
    h('a', { class: 'link', href: '#support' }, 'Find support'));
  const hard = screen.hard ? h('div', { class: 'deep-item', hidden: true }, h('p', { class: 'deep-q' }, DEEP_TEXTS[screen.hard]), words(screen.hard)) : null;
  const way = h('div', { class: 'deep-way', hidden: true });
  const sync = () => {
    const report = deepOf(p, at);
    care.hidden = !needsCare(report);
    if (hard) hard.hidden = !wasHard(report);
    way.hidden = !((answers().time_distortion ?? 0) > 0);
    for (const chip of way.querySelectorAll('.chip')) chip.setAttribute('aria-pressed', String(answers().time_direction === chip.textContent));
  };

  for (const k of screen.items || []) {
    const item = DEEP_ITEMS[k];
    const value = h('span', { class: 'deep-val', 'aria-hidden': 'true' });
    const clear = h('button', { class: 'link quiet-link deep-clear', type: 'button', hidden: true, 'aria-label': `Clear ${item.label}` }, 'Clear');
    const show = v => { value.textContent = v === null || v === undefined ? '' : String(v); clear.hidden = v === null || v === undefined; };
    const line = string({ name: item.label, low: item.low, high: item.high, value: answers()[k] ?? null, max: 10, onInput: v => { put(k, v); show(v); sync(); } });
    clear.onclick = () => { line.set(null); put(k, null); show(null); sync(); };
    show(answers()[k]);
    view.append(h('div', { class: 'deep-item' }, h('p', { class: 'deep-q' }, item.prompt), h('p', { class: 'deep-meta' }, value, clear), line));

    if (k === 'time_distortion') {
      way.append(h('p', { class: 'deep-q' }, 'In which way?'),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'In which way?' }, DEEP_TIME.map(name => h('button', {
          class: 'chip', type: 'button', 'aria-pressed': 'false',
          onclick: () => { put('time_direction', answers().time_direction === name ? null : name); sync(); },
        }, name))));
      view.append(way);
    }
    if (k === 'challenge_destabilising') view.append(care);
  }
  if (hard) view.append(hard);
  if (screen.last) view.append(h('div', { class: 'deep-item' }, h('p', { class: 'deep-q' }, DEEP_TEXTS[screen.last]), words(screen.last)));
  sync();

  // ---- onward -------------------------------------------------------------
  view.append(h('div', { class: 'deep-actions' },
    step > 0 ? h('button', { class: 'btn', type: 'button', onclick: () => leave(step - 1) }, 'Back') : null,
    h('button', { class: 'btn btn-solid', type: 'button', onclick: () => leave(lastStep ? null : step + 1) }, lastStep ? 'Done' : 'Next')));
  view.append(h('p', { class: 'deep-foot' },
    lastStep ? null : h('button', { class: 'link quiet-link', type: 'button', onclick: () => leave(null) }, 'Stop here'),
    deepOf(p, at) ? confirmButton('Remove this report', 'Tap again to remove it', () => {
      removeDeep(state, passageId, at);
      app.ui.deep = null;
      app.saveSoon();
      app.go(home);
      app.toast('Removed.');
    }) : null));
  return view;
}
