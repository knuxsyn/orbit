// Making a file: choose what goes in, read it in full, then hand it over.
// Nothing leaves until the person shares it themselves (see export.js).

import { exportData, exportPage, exportBody, exportName, sizeWords, EXPORT_CSS } from './export.js';
import { h, shortDate, giveFile } from './ui.js';
import { back, passageTitle, sampleBanner } from './views.js';

// The file's own stylesheet, used for the preview exactly as it is in the
// file. It is kept inside the preview's shadow root, so it cannot touch Orbit.
let sheet;
function fileSheet() {
  if (sheet === undefined) {
    try { sheet = new CSSStyleSheet(); sheet.replaceSync(EXPORT_CSS); } catch { sheet = null; }
  }
  return sheet;
}

export function exportView(app, passageId = null) {
  const { state } = app;
  const now = app.now();
  const from = passageId ? state.passages.find(p => p.id === passageId) : null;
  const view = h('section', { class: 'view', 'aria-labelledby': 'file-title' },
    from ? back(passageTitle(from), `#passage/${from.id}`) : back('Vault', '#vault'),
    sampleBanner(app),
    h('h1', { id: 'file-title' }, 'Make a file'),
    h('p', { class: 'lede' }, 'One page you can read, keep or send. It leaves this phone only when you share it yourself.'));

  if (!state.passages.length) {
    view.append(h('p', {}, 'Nothing has been kept yet, so there is nothing to put in a file.'));
    return view;
  }

  // what was chosen stays while this page is open, and starts over when it is opened again
  const key = passageId || '';
  if (app.ui.file?.key !== key) app.ui.file = { key, pid: from ? from.id : null, words: true, names: true };
  const ui = app.ui.file;
  const list = [...state.passages].sort((a, b) => b.startedAt - a.startedAt);
  if (ui.pid && !list.some(p => p.id === ui.pid)) ui.pid = null;
  const redraw = () => app.render();

  // everything, or one passage
  view.append(h('h2', {}, 'What goes in'),
    h('div', { class: 'ranges', role: 'group', 'aria-label': 'How much' },
      h('button', { class: 'range', type: 'button', 'aria-pressed': String(!ui.pid), onclick: () => { ui.pid = null; redraw(); } }, 'Everything'),
      h('button', { class: 'range', type: 'button', 'aria-pressed': String(Boolean(ui.pid)), onclick: () => { ui.pid = ui.pid || (list.find(p => p.name) || list[0]).id; redraw(); } }, 'One passage')));
  if (ui.pid) {
    view.append(h('label', { class: 'pick' },
      h('select', { 'aria-label': 'Which passage', onchange: e => { ui.pid = e.target.value; redraw(); } },
        list.map(p => h('option', { value: p.id, selected: p.id === ui.pid }, `${passageTitle(p)} · ${shortDate(p.startedAt, now)}`)))));
  }

  // what to hold back
  const toggle = (on, label, hint, flip) => h('button', { class: 'toggle', type: 'button', 'aria-pressed': String(on), onclick: () => { flip(); redraw(); } },
    h('span', { class: 'toggle-mark' }), h('span', { class: 'toggle-text' }, label, h('span', { class: 'toggle-hint' }, hint)));
  view.append(
    toggle(!ui.words, 'Leave out my own words', 'Notes on check-ins, and what you wrote in a deep report.', () => { ui.words = !ui.words; }),
    toggle(!ui.names, 'Leave out what it was', 'The name and kind of each passage. Its numbers stay.', () => { ui.names = !ui.names; }));

  // the file itself, made now so that what is shown is what is sent
  const tz = -new Date(now).getTimezoneOffset();
  const data = exportData(state, { passageId: ui.pid, words: ui.words, names: ui.names, now, tz, sample: app.vault.demo });
  const file = exportPage(data);
  const name = exportName(data);
  const c = data.counts;
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const hand = () => h('button', { class: 'btn btn-solid', type: 'button', onclick: () => giveFile(name, file, 'text/html') }, 'Save or share this file');

  const holds = c.reports ? `${count(c.checkins, 'check-in')} and ${count(c.reports, 'deep report')}` : count(c.checkins, 'check-in');
  view.append(
    h('p', { class: 'file-sum' }, `${holds}. ${sizeWords(new Blob([file]).size)}.`),
    h('p', { class: 'file-go' }, hand()),
    h('p', { class: 'fine' }, 'Orbit hands the file to your phone. Where it goes after that is up to you. It carries no name, and no code for you or this phone.'));
  if (app.vault.demo) view.append(h('p', { class: 'fine' }, 'This is sample data, and the file says so.'));
  view.append(
    h('h2', {}, 'The file, in full'),
    h('p', { class: 'fine' }, 'This is exactly what is in it. Read through before it goes anywhere.'));

  const host = h('div', { class: 'file-preview', role: 'region', 'aria-label': 'The file, in full' });
  const root = host.attachShadow({ mode: 'open' });
  if (fileSheet()) root.adoptedStyleSheets = [fileSheet()];
  const page = document.createElement('div');
  page.className = 'orbit-file';
  page.innerHTML = exportBody(data); // Orbit's own page: every word in it was escaped as it was written
  root.append(page);
  view.append(host, h('p', { class: 'file-go' }, hand()));
  return view;
}
