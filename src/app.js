// Orbit: wiring. Opens the vault, runs the field, and decides which view is up.

import {
  addPoint, autoClose, dueEchoes, lastPoint, openPassage, landPassage, findPassage, describe,
  threadOf, replayOf, timelapseOf, deepOffer, DAY, INSTRUMENT,
} from './model.js';
import { palette } from './color.js';
import { Vault, askToPersist } from './store.js';
import { Field } from './field.js';
import { Score } from './sound.js';
import { voiceFor } from './tuning.js';
import { keptSheet } from './sheet.js';
import { skyView, passageView, vaultView, lockedView, stepWords } from './views.js';
import { deepView } from './deep.js';
import { supportView } from './support.js';
import { exportView } from './exportview.js';
import { sampleState } from './demo.js';
import { ago, span } from './ui.js';

const $ = id => document.getElementById(id);
const root = document.documentElement;
const el = {
  home: $('home'), line: $('now-line'), sub: $('now-sub'), action: $('top-action'),
  echo: $('echo-line'), offer: $('deep-line'), panel: $('panel'), sheetHost: $('sheet-host'), toast: $('toast'), theme: $('theme-color'),
};

const app = {
  vault: new Vault(),
  field: null,
  score: new Score(),
  ui: { range: 90, echo: null, sheet: false, holding: false, replay: null, matching: false, deep: null, file: null },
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
    this.showRest();
    this.render();
  },

  // what the field shows at rest: the last check-in, and the thread leading to it
  showRest() {
    const state = this.vault.locked ? null : this.state;
    this.field.setRest(state ? lastPoint(state) : null);
    this.field.setThread(state ? threadOf(state) : []);
  },

  toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.toast.classList.remove('show'), 3600);
  },

  // ---- the check-in ------------------------------------------------------

  // `made` is how the hold was made; the rest of the record is read here, as
  // it is kept. None of it is asked, and none of it changes the gesture.
  released(dims, made) {
    const echo = this.ui.echo;
    const now = this.now();
    const how = {
      v: INSTRUMENT,
      tz: -new Date(now).getTimezoneOffset(),
      by: made.by,
      holdMs: made.holdMs,
      farHeld: dims.far,
      sound: made.sound,
      reduced: this.field.reduced,
    };
    const ref = addPoint(this.state, { dims, now, how, echoOf: echo ? { passageId: echo.passageId, key: echo.key } : null });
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

  // ---- Match it ---------------------------------------------------------
  // Opened from the kept sheet (sheet.js). The orb comes down and drifts
  // while three strings change how it looks and sounds.

  matchStart(point, match, panel) {
    this.ui.matching = true;
    // halfway between the words at the top and the strings at the bottom
    const top = this.field.insets.top - 70, bottom = innerHeight - panel.offsetHeight;
    this.field.tune(match, (top + bottom) / 2 / innerHeight, (bottom - top) / 2);
    this.score.setMatch(match);
    this.score.begin(point);
    this.home();
  },

  matchLive(point, match) {
    this.field.setMatch(match);
    this.score.setMatch(match);
    this.score.follow(point);
  },

  matchEnd(point, kept) {
    this.ui.matching = false;
    this.field.endTune(point.match);
    if (kept) this.score.resolve(point); else this.score.hush();
    this.score.setMatch(null);
    this.home();
  },

  // ---- the trajectory ---------------------------------------------------

  // Replay a run of check-ins on the field: the orb travels through them,
  // changing as it goes, and the words at the top follow. The view that was
  // up waits underneath. Any touch stops it.
  replay(steps, { voice = null, seconds = 14, words }) {
    if (steps.length < 2 || this.ui.replay || this.ui.sheet) return;
    this.ui.replay = { steps, i: 0, words };
    this.render();
    this.score.setVoice(voice);
    this.score.setMatch(steps[0].pt.match);
    this.score.begin(steps[0].pt);
    this.field.play(steps.map(step => step.pt), {
      seconds,
      onStep: i => { this.ui.replay.i = i; this.home(); },
      onLive: dims => { this.theme(dims); this.score.setMatch(dims); this.score.follow(dims); },
      onDone: finished => {
        if (finished) this.score.resolve(steps.at(-1).pt); else this.score.hush();
        this.score.setMatch(null);
        this.ui.replay = null;
        this.render();
      },
    });
  },

  playPassage(id) {
    const passage = findPassage(this.state, id);
    if (passage) this.replay(replayOf(passage), { voice: voiceFor(passage.kind), words: step => stepWords(step, { within: true }) });
  },

  // the time range chosen in Sky, as one journey
  playSky() {
    const now = this.now();
    const steps = timelapseOf(this.state, { from: now - this.ui.range * DAY, to: now });
    this.replay(steps, { seconds: Math.max(10, Math.min(30, steps.length * 0.9)), words: step => stepWords(step, { now }) });
  },

  // Landing closes the passage, and shows once where it went.
  land(passageId, { watch = true } = {}) {
    landPassage(this.state, passageId, this.now());
    if (this.ui.sheet) this.closeSheet('Landed. The first echo comes tomorrow.');
    else { this.commit(); this.toast('Landed. The first echo comes tomorrow.'); }
    if (watch && !this.field.reduced) this.playPassage(passageId);
  },

  // ---- vault doors -------------------------------------------------------

  async unlock(passphrase) {
    await this.vault.unlock(passphrase);
    this.begin();
  },

  lock() {
    this.vault.lock();
    this.showRest();
    this.render();
  },

  async erase() {
    if (this.vault.demo) this.vault.leaveDemo();
    await this.vault.erase(this.now());
    this.ui.echo = null;
    this.showRest();
    this.toast('Erased. This device holds nothing of yours now.');
    this.go('#');
  },

  enterDemo() {
    this.vault.enterDemo(sampleState(this.now()));
    this.ui.echo = null;
    this.showRest();
    this.go('#sky');
  },

  leaveDemo() {
    this.vault.leaveDemo();
    this.ui.echo = null;
    this.showRest();
    this.go('#');
  },

  // ---- drawing the chrome ------------------------------------------------

  route() {
    const hash = location.hash.slice(1);
    if (hash === 'support') return { view: 'support' }; // open to anyone, locked or not
    if (this.vault.locked) return { view: 'locked' };
    if (hash.startsWith('deep/')) {
      const [, pid, at] = hash.split('/');
      return { view: 'deep', id: `${pid}/${at}`, pid, at };
    }
    if (hash === 'export' || hash.startsWith('export/')) return { view: 'export', id: hash.slice(7), pid: hash.slice(7) || null };
    if (hash === 'sky') return { view: 'sky' };
    if (hash === 'vault') return { view: 'vault' };
    if (hash.startsWith('passage/')) return { view: 'passage', id: hash.slice(8) };
    return { view: 'field' };
  },

  render() {
    const r = this.route();
    const same = this.shown === `${r.view}:${r.id || ''}`;
    const scroll = el.panel.scrollTop;
    const replaying = Boolean(this.ui.replay);
    this.shown = `${r.view}:${r.id || ''}`;

    // During a replay the view underneath is left as it is, out of sight.
    el.panel.classList.toggle('under', replaying);
    el.panel.inert = replaying;
    if (replaying) {
      // nothing to redraw
    } else if (r.view === 'field') {
      el.panel.hidden = true;
      el.panel.replaceChildren();
    } else {
      const tree = r.view === 'sky' ? skyView(this) : r.view === 'vault' ? vaultView(this)
        : r.view === 'passage' ? passageView(this, r.id) : r.view === 'deep' ? deepView(this, r.pid, r.at)
          : r.view === 'support' ? supportView(this) : r.view === 'export' ? exportView(this, r.pid) : lockedView(this);
      if (same) tree.classList.add('still');
      el.panel.replaceChildren(tree);
      el.panel.hidden = false;
      el.panel.scrollTop = same ? scroll : 0;
    }
    const onField = r.view === 'field' || replaying;
    el.home.inert = !onField;
    el.home.classList.toggle('away', !onField);
    this.field.setVeil(!onField);
    this.field.enabled = onField && !this.ui.sheet && !replaying;
    this.score.setEnabled(this.soundOn);
    this.home();
  },

  // the words at the top of the field
  home() {
    const state = this.state;
    const cls = el.home.classList;
    const replay = this.ui.replay;
    cls.toggle('has-sheet', this.ui.sheet && !this.ui.matching);
    cls.toggle('holding', this.ui.holding);
    cls.toggle('replaying', Boolean(replay));
    cls.toggle('matching', this.ui.matching);
    if (!state || this.ui.holding) return;

    if (this.ui.matching) {
      el.line.textContent = 'Match it.';
      el.sub.textContent = 'Make it look and sound like it did.';
      el.action.hidden = true;
      el.echo.hidden = el.offer.hidden = true;
      return;
    }

    if (replay) {
      const step = replay.steps[replay.i];
      this.theme(step.pt);
      el.line.textContent = describe(step.pt);
      el.sub.textContent = replay.words(step);
      el.action.hidden = false;
      el.action.textContent = 'Stop';
      el.action.onclick = () => this.field.stop();
      el.echo.hidden = el.offer.hidden = true;
      return;
    }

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
      action = ['Land', () => this.land(open.id)];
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

    // Two quiet lines above the links. An echo that is due:
    const due = echo ? [] : dueEchoes(state, now);
    el.echo.hidden = !due.length;
    if (due.length) {
      const d = due[0];
      el.echo.textContent = `An echo is waiting: ${d.passage.name || 'unnamed passage'}, ${d.label}`;
      el.echo.onclick = () => this.answerEcho(d.passage.id, d.key);
    }
    // and an offer to go deeper, when what was just done gives a reason (see deepOffer).
    const offer = echo ? null : deepOffer(state, now);
    el.offer.hidden = !offer;
    if (offer) {
      const name = findPassage(state, offer.passageId).name;
      el.offer.textContent = {
        landed: `${name || 'That passage'} has landed. Go deeper?`,
        far: 'That went far out. Go deeper?',
        matched: 'You matched that one. Go deeper?',
        pull: `${name || 'That passage'} still pulls. How is it now?`,
      }[offer.reason];
      el.offer.onclick = () => this.go(`#deep/${offer.passageId}/${offer.at}`);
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
    this.showRest();
    this.render();
  },

  async start() {
    this.field = new Field($('field'), {
      onStart: dims => { this.ui.holding = true; this.liveText = ''; this.score.setVoice(this.voiceNow()); this.score.setMatch(null); this.score.begin(dims); this.home(); },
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
      onRelease: (dims, made) => {
        this.ui.holding = false;
        const sound = this.score.status; // as it was while rating, before the bell is struck
        this.score.resolve(dims);
        this.released(dims, { ...made, sound });
      },
      onTooShort: cancelled => { this.ui.holding = false; this.score.hush(); this.home(); if (!cancelled) this.toast('Hold a little longer, then let go.'); },
    });
    this.measure();
    addEventListener('resize', () => this.measure());
    addEventListener('hashchange', () => { this.field.stop(); this.render(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.field.stop(); this.save(); this.score.rest(); }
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
    if (this.state) this.showRest();
  },
};

app.start();
