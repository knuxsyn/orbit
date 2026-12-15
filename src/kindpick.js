// What it is: one row that opens the menu of non-ordinary states and, for a
// substance, how much and how. Nothing here is required, and whatever is
// typed into the menu's search stays on the device like everything else.

import { MENU, suggest, kindFrom, chipLabel, entryFor, UNITS, ROUTES } from './kinds.js';
import { setKind, namePassage } from './model.js';
import { h, s } from './ui.js';

const chevron = () => s('svg', { viewBox: '0 0 12 20', width: '9', height: '15', 'aria-hidden': 'true' },
  s('path', { d: 'M2 2l8 8-8 8', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));

// The kinds this person has used lately, newest first.
function recentEntries(state, exceptId, limit = 6) {
  const out = [];
  for (const p of [...state.passages].sort((a, b) => b.startedAt - a.startedAt)) {
    const entry = p.id !== exceptId && p.kind ? entryFor(p.kind.type) : null;
    if (entry && !out.includes(entry)) out.push(entry);
    if (out.length >= limit) break;
  }
  return out;
}

// showName: with no kind chosen, show the passage's own name on the row (the
// sheet does; the passage page already has the name as its title).
export function kindRow(app, passage, { showName = false, onChange = () => {} } = {}) {
  const { state } = app;
  const el = h('div', { class: 'kind' });
  let picked = null; // a unit chosen before any amount is typed; stored once there is an amount

  function save(kind) {
    setKind(state, passage.id, kind);
    app.saveSoon();
  }

  function patch(change) {
    save({ ...passage.kind, details: { ...passage.kind.details, ...change } });
  }

  function choose(entry, typed) {
    const follows = !passage.name || passage.name === passage.kind?.type; // the name follows the choice unless it was written by hand
    picked = null;
    save(kindFrom(entry, typed || entry.type));
    if (follows) namePassage(state, passage.id, entry.type);
    app.hearKind(passage.kind); // a substance with a known chord lets it be heard
    draw();
    onChange();
  }

  function keepWords(text) {
    namePassage(state, passage.id, text);
    save(null);
    draw();
    onChange();
  }

  function clear() {
    if (passage.name === passage.kind?.type) namePassage(state, passage.id, '');
    save(null);
    draw();
    onChange();
  }

  function chip(label, pressed, onclick) {
    return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(pressed), onclick }, label);
  }

  // for a substance: how much, in what unit, and how it was taken
  function more(kind) {
    const d = kind.details;
    const unit = () => passage.kind.details.unit || picked || entryFor(kind.type)?.unit || 'mg';
    const amount = h('input', {
      class: 'amount-input', type: 'text', inputmode: 'decimal', placeholder: 'Amount', 'aria-label': 'Amount',
      maxlength: '8', autocomplete: 'off', value: d.amount ?? '',
      oninput: () => {
        const n = Number(amount.value.replace(',', '.'));
        if (amount.value.trim() !== '' && Number.isFinite(n) && n >= 0) patch({ amount: n, unit: unit(), unsure: undefined });
        else patch({ amount: undefined, unit: undefined });
      },
      onchange: () => draw(),
      onkeydown: e => { if (e.key === 'Enter') amount.blur(); },
    });
    const units = UNITS.map(u => chip(u, !d.unsure && unit() === u, () => {
      picked = u;
      patch(passage.kind.details.amount === undefined ? { unsure: undefined } : { unit: u });
      draw();
    }));
    const unsure = chip('Not sure', Boolean(d.unsure), () => {
      patch(d.unsure ? { unsure: undefined } : { unsure: true, amount: undefined, unit: undefined });
      draw();
    });
    const routes = Object.entries(ROUTES).map(([key, label]) => chip(label, d.route === key, () => {
      patch({ route: d.route === key ? undefined : key });
      draw();
    }));
    return h('div', { class: 'kind-more' },
      h('div', { class: 'amount-row' }, amount, h('div', { class: 'chips', role: 'group', 'aria-label': 'Unit' }, units, unsure)),
      h('div', { class: 'chips', role: 'group', 'aria-label': 'How it was taken' }, routes));
  }

  function openMenu() {
    const before = document.activeElement;
    const list = h('div', { class: 'menu-list' });
    const search = h('input', {
      class: 'menu-search', type: 'text', placeholder: 'Search, or type your own', 'aria-label': 'Search, or type your own',
      maxlength: '60', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search',
      oninput: () => render(),
    });
    const layer = h('section', { class: 'menu', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'menu-title' },
      h('header', { class: 'menu-top' },
        h('h2', { id: 'menu-title', tabindex: '-1' }, 'What is it?'),
        h('button', { class: 'link', type: 'button', onclick: () => close() }, 'Close')),
      search, list);

    const onKey = e => { if (e.key === 'Escape') close(); };
    function close() {
      layer.remove();
      document.removeEventListener('keydown', onKey);
      removeEventListener('hashchange', close);
      before?.focus?.();
    }

    const item = (entry, typed) => h('button', {
      class: 'menu-item', type: 'button', 'aria-current': passage.kind?.type === entry.type ? 'true' : null,
      onclick: () => { close(); choose(entry, typed); },
    }, h('span', {}, entry.type), entry.also ? h('span', { class: 'menu-also' }, entry.also) : null);

    function render() {
      const q = search.value.trim();
      const rows = [];
      if (q.length >= 2) {
        for (const found of suggest(q, 30, 2)) rows.push(item(found.entry, q));
        rows.push(h('button', { class: 'menu-item menu-own', type: 'button', onclick: () => { close(); keepWords(q); } }, `Keep “${q}” as written`));
      } else {
        if (passage.kind || passage.name) {
          rows.push(h('button', { class: 'menu-item menu-own', type: 'button', onclick: () => { close(); clear(); } },
            `Remove “${passage.kind?.type || passage.name}”`));
        }
        const recent = recentEntries(state, passage.id);
        if (recent.length) {
          rows.push(h('div', { class: 'chips', role: 'group', 'aria-label': 'Recent' },
            recent.map(e => h('button', { class: 'chip', type: 'button', onclick: () => { close(); choose(e); } }, e.type))));
        }
        for (const section of MENU) {
          rows.push(h('details', { class: 'menu-section', open: section.entries.some(e => e.type === passage.kind?.type) },
            h('summary', {}, h('span', {}, section.title), h('span', { class: 'menu-count' }, section.entries.length)),
            section.entries.map(e => item(e))));
        }
      }
      list.replaceChildren(...rows);
      list.scrollTop = 0;
    }

    render();
    document.body.append(layer);
    document.addEventListener('keydown', onKey);
    addEventListener('hashchange', close);
    layer.querySelector('#menu-title').focus();
  }

  function draw() {
    const kind = passage.kind;
    const entry = kind && entryFor(kind.type);
    const label = kind ? (entry ? chipLabel(entry) : kind.type) : showName ? passage.name : null;
    const parts = [h('button', { class: 'what', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openMenu() },
      h('span', { class: label ? 'what-label' : 'what-label soft' }, label || 'What is it?'), chevron())];
    if (kind?.family === 'substances') parts.push(more(kind));
    el.replaceChildren(...parts);
  }

  draw();
  return { el };
}
