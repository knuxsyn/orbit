// The sheet that rises after you let go. The check-in is already kept by the
// time it appears; everything here is optional depth: what it is (from the
// menu), three strings, Match it, a few words, and what kind of moment this is.
//
// Match it is the playground that is also a record. The sheet steps aside,
// the orb comes down and drifts, and three more strings change how it looks
// and sounds until it is like the moment was. Keeping stores those three
// numbers on the check-in.

import {
  DIM_INFO, MATCH, MATCH_INFO, findPassage, updatePoint, removePoint, beginPassage, setEcho, setMatch, matchWords, describe,
} from './model.js';
import { h, string, clock, span } from './ui.js';
import { kindRow } from './kindpick.js';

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

  // what is this? One row that opens the menu of non-ordinary states.
  let echoToggle = null;
  if (kind === 'fresh') {
    echoToggle = h('button', { class: 'toggle', type: 'button', 'aria-pressed': 'false', hidden: true, onclick: () => {
      setEcho(state, passageId, !passage.echo);
      sync();
      app.saveSoon();
    } }, h('span', { class: 'toggle-mark' }), 'Ask me again in a day, a week, a month and three months');
    body.append(kindRow(app, passage, { showName: true, onChange: () => sync() }).el);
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

  // Match it
  const matchTitle = h('span', { class: 'what-label' });
  const matchHint = h('span', { class: 'what-hint' });
  const matchRow = h('button', { class: 'what match-row', type: 'button', onclick: () => openMatch() }, matchTitle, matchHint);
  const showMatch = () => {
    const words = matchWords(point.match);
    matchTitle.textContent = words ? 'Matched' : 'Match it';
    matchHint.textContent = words ? `${words[0].toUpperCase()}${words.slice(1)}. Tap to change.` : 'Make the orb look and sound like it did.';
  };
  showMatch();
  body.append(matchRow);

  function openMatch() {
    const draft = { trails: null, symmetry: null, curve: null, ...point.match };
    const live = () => app.matchLive(point, draft);
    const strings = MATCH.map(k => string({
      name: MATCH_INFO[k].label, low: MATCH_INFO[k].low, high: MATCH_INFO[k].high, value: draft[k],
      onInput: v => { draft[k] = v; live(); },
    }));
    const close = keep => {
      if (keep) { setMatch(state, passageId, pointId, draft); app.saveSoon(); }
      panel.remove();
      sheet.hidden = false;
      app.matchEnd(point, keep);
      showMatch();
      matchRow.focus();
    };
    const panel = h('section', { class: 'sheet match', 'aria-label': 'Match it' },
      h('div', { class: 'sheet-body' }, strings,
        h('button', { class: 'link quiet-link', type: 'button', onclick: () => {
          MATCH.forEach((k, i) => { draft[k] = null; strings[i].set(null); });
          live();
        } }, 'Clear all three')),
      h('div', { class: 'sheet-actions' },
        h('button', { class: 'btn btn-solid', type: 'button', onclick: () => close(true) }, 'Keep'),
        h('button', { class: 'btn', type: 'button', onclick: () => close(false) }, 'Back')));
    sheet.hidden = true;
    sheet.parentNode.append(panel);
    app.matchStart(point, draft, panel);
    strings[0].querySelector('.string-track').focus();
  }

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
      h('button', { class: 'btn', type: 'button', onclick: () => app.land(passageId) }, 'I’ve landed'));
  } else {
    actions.append(h('button', { class: 'btn btn-solid', type: 'button', onclick: () => app.closeSheet() }, 'Done'));
  }

  function sync() {
    if (!echoToggle) return;
    echoToggle.hidden = !passage.name;
    echoToggle.setAttribute('aria-pressed', String(passage.echo));
  }

  const sheet = h('section', { class: 'sheet', 'aria-labelledby': 'sheet-caption' }, body, actions);
  return sheet;
}
