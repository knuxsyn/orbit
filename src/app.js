// Orbit: wiring. Opens the vault, runs the field, and decides which view is up.

import {
  addPoint, autoClose, dueEchoes, lastPoint, openPassage, landPassage, findPassage, describe,
} from './model.js';
import { palette } from './color.js';
import { Vault, askToPersist } from './store.js';
import { Field } from './field.js';
import { Score } from './sound.js';
import { voiceFor } from './tuning.js';
import { keptSheet } from './sheet.js';
import { skyView, passageView, vaultView, lockedView } from './views.js';
import { sampleState } from './demo.js';
import { ago, span } from './ui.js';

const $ = id => document.getElementById(id);
const root = document.documentElement;
const el = {
  home: $('home'), line: $('now-line'), sub: $('now-sub'), action: $('top-action'),
  echo: $('echo-line'), panel: $('panel'), sheetHost: $('sheet-host'), toast: $('toast'), theme: $('theme-color'),
};

const app = {
  vault: new Vault(),
  field: null,
  score: new Score(),
  ui: { range: 90, echo: null, sheet: false, holding: false },
  get state() { return this.vault.state; },
  now: () => Date.now(),

  go(hash) {
    if (location.hash === hash || (hash === '#' && !location.hash)) this.render();
    else location.hash = hash;
  },

  saveSoon() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.save(), 200);
  },

  async save() {
    clearTimeout(this.saveTimer);
    try { await this.vault.save(); } catch { this.toast('Could not save to this device. Check its storage.'); }
  },

  // data changed: persist, then redraw everything that shows it
  commit() {
    this.saveSoon();
    this.field.setRest(lastPoint(this.state));
    this.render();
  },

  toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.toast.classList.remove('show'), 3600);
  },

  // ---- the check-in ------------------------------------------------------

  released(dims) {
    const echo = this.ui.echo;
    const ref = addPoint(this.state, { dims, now: this.now(), echoOf: echo ? { passageId: echo.passageId, key: echo.key } : null });
    const passage = findPassage(this.state, ref.passageId);
    const kind = echo ? 'echo' : passage.open ? 'during' : 'fresh';
    this.ui.echo = null;
    this.ui.sheet = true;
    this.field.keep(dims);
    this.saveSoon();
    if (this.state.passages.length === 1) askToPersist();
    el.sheetHost.replaceChildren(keptSheet(this, { ...ref, kind, echoLabel: echo?.label }));
    this.render();
    el.sheetHost.firstChild.querySelector('.caption').focus?.();
  },

  closeSheet(message) {
    this.ui.sheet = false;
    el.sheetHost.replaceChildren();
    this.field.release();
    this.commit();
    if (message) this.toast(message);
  },

  answerEcho(passageId, key) {
    const due = dueEchoes(this.state, this.now()).find(e => e.passage.id === passageId && e.key === key);
    if (!due) return;
    this.ui.echo = { passageId, key, label: due.label, name: due.passage.name || 'Unnamed passage' };
    this.go('#');
  },

  // A named substance has a sound of its own. It plays for check-ins made
  // inside that passage and for its echoes.
  hearKind(kind) {
    const voice = voiceFor(kind);
    if (voice) this.score.sample(voice);
  },

  voiceNow() {
    const passage = this.ui.echo ? findPassage(this.state, this.ui.echo.passageId) : openPassage(this.state);
    return voiceFor(passage?.kind);
  },

  // the score: on unless you have switched it off
  get soundOn() { return this.state?.settings?.sound !== false; },

  setSound(on) {
    this.state.settings = { ...this.state.settings, sound: on };
    this.score.setEnabled(on);
    if (on) this.score.resolve(lastPoint(this.state) || { tone: 62, charge: 40, far: 30 }); // let it be heard
    this.saveSoon();
    this.render();
  },

  // ---- vault doors -------------------------------------------------------

  async unlock(passphrase) {
    await this.vault.unlock(passphrase);
    this.begin();
  },

  lock() {
    this.vault.lock();
    this.field.setRest(null);
    this.render();
  },

  async erase() {
    if (this.vault.demo) this.vault.leaveDemo();
    await this.vault.erase(this.now());
    this.ui.echo = null;
    this.field.setRest(null);
    this.toast('Erased. This device holds nothing of yours now.');
    this.go('#');
  },

  enterDemo() {
    this.vault.enterDemo(sampleState(this.now()));
    this.ui.echo = null;
    this.field.setRest(lastPoint(this.state));
    this.go('#sky');
  },

  leaveDemo() {
    this.vault.leaveDemo();
    this.ui.echo = null;
    this.field.setRest(lastPoint(this.state));
    this.go('#');
  },

  // ---- drawing the chrome ------------------------------------------------

  route() {
    if (this.vault.locked) return { view: 'locked' };
    const hash = location.hash.slice(1);
    if (hash === 'sky') return { view: 'sky' };
    if (hash === 'vault') return { view: 'vault' };
    if (hash.startsWith('passage/')) return { view: 'passage', id: hash.slice(8) };
    return { view: 'field' };
  },

  render() {
    const r = this.route();
    const same = this.shown === `${r.view}:${r.id || ''}`;
    const scroll = el.panel.scrollTop;
    this.shown = `${r.view}:${r.id || ''}`;

    if (r.view === 'field') {
      el.panel.hidden = true;
      el.panel.replaceChildren();
    } else {
      const tree = r.view === 'sky' ? skyView(this) : r.view === 'vault' ? vaultView(this)
        : r.view === 'passage' ? passageView(this, r.id) : lockedView(this);
      if (same) tree.classList.add('still');
      el.panel.replaceChildren(tree);
      el.panel.hidden = false;
      el.panel.scrollTop = same ? scroll : 0;
    }
    const onField = r.view === 'field';
    el.home.inert = !onField;
    el.home.classList.toggle('away', !onField);
    this.field.setVeil(!onField);
    this.field.enabled = onField && !this.ui.sheet;
    this.score.setEnabled(this.soundOn);
    this.home();
  },

  // the words at the top of the field
  home() {
    const state = this.state;
    const cls = el.home.classList;
    cls.toggle('has-sheet', this.ui.sheet);
    cls.toggle('holding', this.ui.holding);
    if (!state || this.ui.holding) return;

    const now = this.now();
    const last = lastPoint(state);
    const open = openPassage(state);
    const echo = this.ui.echo;
    cls.toggle('fresh', !last);
    this.theme(last || {});

    let line, sub, action = null;
    if (echo) {
      line = `${echo.name}, ${echo.label}.`;
      sub = 'Hold where you are now.';
      action = ['Not now', () => { this.ui.echo = null; this.home(); }];
    } else if (open) {
      line = `In ${open.name || 'a passage'}.`;
      sub = `${span(now - open.startedAt)} in. Hold whenever something shifts.`.replace(/^./, c => c.toUpperCase());
      action = ['Land', () => { landPassage(state, open.id, this.now()); this.commit(); this.toast('Landed. The first echo comes tomorrow.'); }];
    } else if (last) {
      line = describe(last);
      sub = `${ago(last.t, now)[0].toUpperCase()}${ago(last.t, now).slice(1)}.${state.passages.length < 6 ? ' Hold anywhere to check in.' : ''}`;
    } else {
      line = 'Hold anywhere.';
      sub = 'Slide toward how it feels. Rest your thumb to go further from ordinary, stir it to come back. Let go to keep it.';
    }
    el.line.textContent = line;
    el.sub.textContent = sub;
    el.action.hidden = !action;
    if (action) { el.action.textContent = action[0]; el.action.onclick = action[1]; }

    const due = echo ? [] : dueEchoes(state, now);
    el.echo.hidden = !due.length;
    if (due.length) {
      const d = due[0];
      el.echo.textContent = `An echo is waiting: ${d.passage.name || 'unnamed passage'}, ${d.label}`;
      el.echo.onclick = () => this.answerEcho(d.passage.id, d.key);
    }
  },

  // every colour on screen follows the state
  theme(dims) {
    const key = `${Math.round(dims.tone ?? -1)}|${Math.round(dims.charge ?? -1)}|${Math.round((dims.far ?? -1) / 2)}`;
    if (key === this.themeKey) return;
    this.themeKey = key;
    const p = palette(dims);
    const set = (k, v) => root.style.setProperty(k, v);
    set('--ground', p.ground); set('--deep', p.deep); set('--ink', p.ink); set('--ink-soft', p.inkSoft);
    set('--orb', p.accent); set('--core', p.core); set('--light-ink', p.lightInk); set('--line', p.line);
    el.theme.setAttribute('content', p.deep);
  },

  // ---- start -------------------------------------------------------------

  begin() {
    if (autoClose(this.state, this.now())) this.saveSoon();
    this.field.setRest(lastPoint(this.state));
    this.render();
  },

  async start() {
    this.field = new Field($('field'), {
      onStart: dims => { this.ui.holding = true; this.liveText = ''; this.score.setVoice(this.voiceNow()); this.score.begin(dims); this.home(); },
      onLive: (dims, formed) => {
        this.theme(dims);
        this.score.follow(dims);
        const text = formed ? describe(dims) : 'Keep holding.';
        if (text !== this.liveText) {
          this.liveText = text;
          el.line.textContent = text;
          el.sub.textContent = !formed ? '' : this.state.passages.length < 8 ? 'Rest to go further, stir to come back. Let go to keep it.' : 'Let go to keep it.';
          el.action.hidden = true;
        }
      },
      onRelease: dims => { this.ui.holding = false; this.score.resolve(dims); this.released(dims); },
      onTooShort: cancelled => { this.ui.holding = false; this.score.hush(); this.home(); if (!cancelled) this.toast('Hold a little longer, then let go.'); },
    });
    this.measure();
    addEventListener('resize', () => this.measure());
    addEventListener('hashchange', () => this.render());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.save(); this.score.rest(); }
      else if (this.state && !this.ui.sheet && !this.ui.holding) this.begin();
    });
    addEventListener('pagehide', () => this.save());

    const status = await this.vault.open(this.now());
    if (status === 'locked') this.render(); else this.begin();

    if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  },

  // keep the gesture clear of the words at the top and the links at the bottom
  measure() {
    const cs = getComputedStyle(el.home);
    this.field.insets = { top: parseFloat(cs.paddingTop) + 176, bottom: parseFloat(cs.paddingBottom) + 96, side: 30 };
    this.field.resize();
    if (this.state) this.field.setRest(lastPoint(this.state));
  },
};

app.start();
