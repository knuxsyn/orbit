// The sheet that rises after you let go. The check-in is already kept by the
// time it appears; everything here is optional depth: a name, three strings,
// a few words, and what kind of moment this is.

import {
  DIM_INFO, findPassage, updatePoint, removePoint, namePassage, beginPassage, landPassage, setEcho,
  recentNames, describe,
} from './model.js';
import { h, string, clock, span } from './ui.js';

// kind: 'fresh' (a new moment), 'during' (inside an open passage), 'echo'
export function keptSheet(app, { passageId, pointId, kind, echoLabel }) {
  const { state } = app;
  const passage = findPassage(state, passageId);
  const point = passage.points.find(pt => pt.id === pointId);
  const name = passage.name;

  const caption = h('h2', { class: 'caption', id: 'sheet-caption', tabindex: '-1' }, describe(point));
  const patch = change => {
    updatePoint(state, passageId, pointId, change);
    caption.textContent = describe(point);
    app.field.reshape(change);
    app.saveSoon();
  };

  const undo = h('button', { class: 'link', type: 'button', onclick: () => {
    removePoint(state, passageId, pointId);
    app.closeSheet('Removed.');
  } }, 'Undo');

  let status;
  if (kind === 'echo') status = [`${name || 'Unnamed passage'}, ${echoLabel}. `];
  else if (kind === 'during') status = [`In ${name || 'this passage'}, ${span(point.t - passage.startedAt)} in. `];
  else status = [`Kept at ${clock(point.t)}. `];

  const body = h('div', { class: 'sheet-body' }, caption, h('p', { class: 'sheet-status' }, status, undo));

  // what is this?
  let echoToggle = null;
  if (kind === 'fresh') {
    const input = h('input', {
      class: 'name-input', type: 'text', placeholder: 'Name it, if it has a name', 'aria-label': 'What is this?',
      maxlength: '60', autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done',
      oninput: () => { namePassage(state, passageId, input.value); sync(); app.saveSoon(); },
      onkeydown: e => { if (e.key === 'Enter') input.blur(); },
    });
    const names = recentNames(state, 6);
    const chips = names.length
      ? h('div', { class: 'chips' }, names.map(n => h('button', { class: 'chip', type: 'button', onclick: () => {
        input.value = n;
        namePassage(state, passageId, n);
        sync();
        app.saveSoon();
      } }, n)))
      : null;
    echoToggle = h('button', { class: 'toggle', type: 'button', 'aria-pressed': 'false', hidden: true, onclick: () => {
      setEcho(state, passageId, !passage.echo);
      sync();
      app.saveSoon();
    } }, h('span', { class: 'toggle-mark' }), 'Ask me again in a day, a week, a month and three months');
    body.append(input);
    if (chips) body.append(chips);
  }

  // strings
  if (kind === 'echo') {
    body.append(h('p', { class: 'ask' }, 'How much is it still pulling on you?'),
      string({ name: 'Pull', low: DIM_INFO.pull.low, high: DIM_INFO.pull.high, value: point.pull, onInput: v => patch({ pull: v }) }));
  }
  body.append(
    string({ name: 'Far', low: DIM_INFO.far.low, high: DIM_INFO.far.high, value: point.far, onInput: v => patch({ far: v ?? 0 }) }),
    string({ name: 'Open', low: DIM_INFO.open.low, high: DIM_INFO.open.high, value: point.open, onInput: v => patch({ open: v }) }),
    string({ name: 'Clear', low: DIM_INFO.clear.low, high: DIM_INFO.clear.high, value: point.clear, onInput: v => patch({ clear: v }) }));

  const note = h('textarea', {
    class: 'note-input', rows: '1', placeholder: 'A few words, if there are any', 'aria-label': 'A few words', maxlength: '2000',
    oninput: () => {
      note.style.height = 'auto';
      note.style.height = `${note.scrollHeight}px`;
      updatePoint(state, passageId, pointId, { note: note.value });
      app.saveSoon();
    },
  });
  body.append(note);
  if (echoToggle) body.append(echoToggle);

  // what kind of moment
  const actions = h('div', { class: 'sheet-actions' });
  if (kind === 'fresh') {
    actions.append(
      h('button', { class: 'btn btn-solid', type: 'button', onclick: () => app.closeSheet() }, 'Done'),
      h('button', { class: 'btn', type: 'button', onclick: () => {
        beginPassage(state, passageId);
        app.closeSheet('Begun. Check in again whenever something shifts.');
      } }, 'I’m just starting'));
  } else if (kind === 'during') {
    actions.append(
      h('button', { class: 'btn btn-solid', type: 'button', onclick: () => app.closeSheet() }, 'Still in it'),
      h('button', { class: 'btn', type: 'button', onclick: () => {
        landPassage(state, passageId, app.now());
        app.closeSheet('Landed. The first echo comes tomorrow.');
      } }, 'I’ve landed'));
  } else {
    actions.append(h('button', { class: 'btn btn-solid', type: 'button', onclick: () => app.closeSheet() }, 'Done'));
  }

  function sync() {
    if (!echoToggle) return;
    echoToggle.hidden = !passage.name;
    echoToggle.setAttribute('aria-pressed', String(passage.echo));
  }

  return h('section', { class: 'sheet', 'aria-labelledby': 'sheet-caption' }, body, actions);
}
