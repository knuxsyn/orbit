// A check-in, from the first touch to Done, in one place.
//
// The orb asks three things, one dial at a time: tone, charge, how far out.
// Each dial has eleven places and is turned by whatever is to hand: the voice
// (slide higher for more, lower for less), a drag, a pinch, a twist, the plus
// and minus buttons, the arrow keys. A dial is kept by tapping the orb, or by
// leaving it alone once it has been turned. Nothing is kept by a dial that was
// never touched unless the person says so with a tap.
//
// The check-in exists from the first dial kept, and each one after is added
// to it as it is kept, so stopping anywhere loses nothing. After the three,
// the orb offers the sides of the experience that what it was told points to
// (see offerFor in turn.js). Each side is one more dial and becomes a small
// orb in orbit. What it is, a few words, and what kind of moment this is sit
// in a tray underneath, and none of it has to be touched.

import {
  addPoint, turnPoint, removePoint, updatePoint, findPassage, beginPassage, setEcho, valueAt, describe, wordFor, matchWords, stepOf,
  CORE, DIM_INFO, MATCH, MATCH_INFO, STEP, INSTRUMENT,
} from './model.js';
import { Dial, startOf, offerFor, ringFor, tooMuch, nextCore, TOP } from './turn.js';
import { Glide } from './pitch.js';
import { Mic } from './voice.js';
import { Feel } from './feel.js';
import { css, sideColour } from './color.js';
import { askToPersist } from './store.js';
import { h, clock, span } from './ui.js';
import { kindRow } from './kindpick.js';

const REST_MS = 2200; // a dial turned and then left alone this long keeps itself
const GIVE_UP_MS = 12000; // a check-in opened and never touched closes itself
const NEW_TO_IT = 8; // how many passages before the hints stop

const infoFor = key => (MATCH.includes(key) ? MATCH_INFO[key] : DIM_INFO[key]);
const wordAt = (key, value) => (MATCH.includes(key) ? matchWords({ [key]: value }) : wordFor(key, value));

export class Checkin {
  on = false; // a check-in is open
  turn = null; // the dial being turned: { key, core, dial, touched, settle }
  ref = null; // the check-in in the record, once its first dial is kept
  kind = 'fresh'; // 'fresh' (a new moment), 'during' (inside an open passage), 'echo'
  more = false; // every side is on show, not only the ones offered
  mic = new Mic();
  glide = new Glide();
  stalled = false; // the microphone is open but the sound engine has not started

  constructor(app, el) {
    this.app = app;
    this.el = el;
    el.keep.onclick = () => this.keep(false);
    el.more.onclick = () => this.nudge('tap', 1);
    el.less.onclick = () => this.nudge('tap', -1);
    el.voice.onclick = () => this.toggleVoice();
    el.voice.hidden = !Mic.possible;
    // Some browsers start the sound engine only from a tap they count, and the
    // touch that woke the orb may not be one. Any tap after it is.
    addEventListener('pointerup', () => this.mic.nudge(), true);
  }

  get point() {
    if (!this.ref) return null;
    return findPassage(this.app.state, this.ref.passageId)?.points.find(pt => pt.id === this.ref.pointId) ?? null;
  }

  // all three of the first dials are kept
  get whole() {
    const pt = this.point;
    return Boolean(pt) && CORE.every(key => pt[key] !== null);
  }

  // The check-in as it looks right now: what is kept, with the live dial on top.
  look() {
    const pt = this.point;
    const out = pt ? { ...pt, match: pt.match ? { ...pt.match } : null } : {};
    const t = this.turn;
    if (t) {
      const value = t.dial.value * STEP;
      if (MATCH.includes(t.key)) out.match = { trails: null, symmetry: null, curve: null, ...out.match, [t.key]: value };
      else out[t.key] = value;
    }
    return out;
  }

  // ---- opening and closing ------------------------------------------------

  // A touch on the resting field. The same touch may go on to turn the first dial.
  wake() {
    const { app } = this;
    if (this.on || !app.state) return;
    this.on = true;
    this.ref = null;
    this.more = false;
    this.kind = app.ui.echo ? 'echo' : 'fresh';
    app.score.setVoice(app.voiceNow());
    app.score.setMatch(null);
    app.field.open({});
    this.begin('tone');
    app.score.begin(this.look());
    if (app.voiceOn && Mic.possible) this.listen(); // chosen before: this touch opens the microphone
  }

  // Done, or stopped, or the app is going elsewhere. Everything kept is kept.
  close(message) {
    if (!this.on) return;
    const { app, el } = this;
    const pt = this.point;
    const heard = this.mic.status === 'on';
    this.on = false;
    this.turn = null;
    this.hang();
    el.sheetHost.replaceChildren();
    el.home.classList.remove('turning', 'kept');
    app.field.setLive(null);
    app.field.close();
    app.score.hush();
    // having listened in silence, the orb answers once
    if (heard && pt) setTimeout(() => { app.score.setMatch(pt.match); app.score.resolve(pt); }, 260);
    app.commit();
    if (message) app.toast(message);
  }

  // End it here. What has been kept stays; the dial in hand is let go.
  stop() {
    const pt = this.point;
    this.close(pt ? `Kept: ${describe(pt)}` : null);
  }

  // The app has left the screen: never listen from the background.
  pause() {
    this.hang();
    if (this.on && !this.ref) this.close();
    else if (this.on) this.words();
  }

  // ---- the voice ------------------------------------------------------------

  async listen() {
    const { app } = this;
    const first = !app.voiceOn;
    const opening = this.mic.open();
    this.words();
    const ok = await opening;
    if (!this.on) return this.hang();
    if (this.turn) this.turn.touched = performance.now(); // the wait for the device's question does not count
    if (ok) {
      app.score.setListening(true);
      app.setVoice(true);
      this.glide.reset();
      if (first) app.toast('Listening on this device only. Nothing is recorded or sent.');
    } else if (this.mic.status !== 'off') {
      app.setVoice(false);
      app.toast({
        denied: 'This browser will not give Orbit the microphone. Drag, pinch or twist instead. Vault has a voice check.',
        none: 'There is no microphone here. Drag, pinch or twist instead.',
      }[this.mic.status] || 'The microphone would not open. Drag, pinch or twist instead. Vault has a voice check.');
    }
    this.words();
  }

  hang() {
    this.mic.close();
    this.app.score.setListening(false);
  }

  toggleVoice() {
    if (this.mic.status === 'asking') return;
    if (this.mic.status !== 'on') return this.listen();
    this.hang();
    this.app.setVoice(false);
    if (this.turn) this.app.score.begin(this.look());
    this.words();
  }

  // ---- one dial -------------------------------------------------------------

  begin(key) {
    const { app } = this;
    const now = performance.now();
    this.turn = { key, core: CORE.includes(key), dial: new Dial(startOf(key, this.point || {}), now), touched: now, settle: 0 };
    this.glide.reset();
    if (this.whole) app.score.begin(this.look()); // after the bell the pad comes back under each new dial
    this.show();
    app.field.canvas.focus({ preventScroll: true }); // so the arrow keys turn it
  }

  // from the field: a stretch of drag, twist or pinch
  push(kind, amount) {
    if (this.turn) this.moved(this.turn.dial.push(kind, amount));
  }

  // whole steps: the voice, the two buttons, the keyboard
  nudge(kind, steps) {
    if (this.turn) this.moved(this.turn.dial.nudge(kind, steps));
  }

  moved(went) {
    const { app } = this, t = this.turn;
    t.touched = performance.now(); // any hand on the dial, even at its end stop, puts off the keep
    if (!went) return;
    const look = this.look();
    Feel.tick();
    app.score.tick(t.dial.value, !t.core);
    app.score.setMatch(look.match);
    app.score.follow(look);
    this.show();
  }

  key(what) {
    if (what === 'more') this.nudge('keys', 1);
    else if (what === 'less') this.nudge('keys', -1);
    else if (what === 'keep') this.keep(false);
    else this.back();
  }

  // A tap on the stage. On what is being turned: keep it. With nothing being
  // turned: a side is turned again, and anywhere else shows every side.
  tap(on) {
    const t = this.turn;
    if (t) {
      if (on === (t.core ? 'core' : t.key)) this.keep(false);
      return;
    }
    if (on && on !== 'core') return this.begin(on);
    this.more = !this.more;
    this.show();
  }

  // Every frame while the check-in is open: hear the voice, and count down a
  // dial that has been turned and then left alone.
  frame(now) {
    const t = this.turn;
    if (!this.on || !t) return;
    let voiced = false;
    if (this.mic.status === 'on') {
      const heard = this.mic.read(now);
      if (heard) {
        const went = this.glide.feed(heard.hz, now);
        if (went) this.nudge('voice', went);
      }
      voiced = this.glide.voiced;
      if (this.mic.stalled !== this.stalled) { this.stalled = this.mic.stalled; this.words(); } // the hint follows the engine
    }
    const busy = voiced || this.app.field.touching || this.mic.status === 'asking';
    if (busy) t.touched = now;
    const settle = t.dial.moved && !busy ? Math.min(1, Math.max(0, (now - t.touched) / REST_MS)) : 0;
    if (settle !== t.settle) {
      t.settle = settle;
      this.app.field.setLive({ key: t.key, step: t.dial.value, settle });
    }
    if (settle >= 1) return this.keep(true);
    if (!this.ref && !t.dial.moved && !busy && now - t.touched > GIVE_UP_MS) this.close(); // woken by a stray touch
  }

  // Keep the dial as it stands. `rested` when it kept itself by being left alone.
  keep(rested) {
    const { app } = this, t = this.turn;
    if (!t) return;
    const value = t.dial.value * STEP;
    const record = { ...t.dial.record(performance.now()), rest: rested };
    const wasWhole = this.whole;
    if (!this.ref) {
      // the first dial kept: from here the check-in exists
      const echo = app.ui.echo;
      const at = app.now();
      const sound = app.score.status;
      const how = {
        v: INSTRUMENT, tz: -new Date(at).getTimezoneOffset(), sound, reduced: app.field.reduced, steps: TOP + 1,
        ticks: Feel.can ? 'felt' : sound === 'on' ? 'heard' : 'seen', turns: { [t.key]: record },
      };
      this.ref = addPoint(app.state, { dims: { [t.key]: value }, now: at, how, echoOf: echo ? { passageId: echo.passageId, key: echo.key } : null });
      const passage = findPassage(app.state, this.ref.passageId);
      this.kind = echo ? 'echo' : passage.open ? 'during' : 'fresh';
      this.echoWords = echo ? `${echo.name}, ${echo.label}.` : '';
      app.ui.echo = null;
      if (app.state.passages.length === 1) askToPersist();
    } else if (t.dial.moved || valueAt(this.point, t.key) === null) {
      turnPoint(app.state, this.ref.passageId, this.ref.pointId, t.key, value, record);
    } // opened again and kept as it stood: the answer and how it was first made stay as they were
    app.saveSoon();
    Feel.thud();

    const pt = this.point;
    const nowWhole = this.whole && !wasWhole;
    app.field.thud(nowWhole);
    if (nowWhole) app.score.resolve(pt); else app.score.drop();
    if (wasWhole) app.score.hush();

    const next = t.core ? nextCore(t.key) : null;
    if (next && pt[next] === null) return this.begin(next);
    // an echo is asked for one thing above all: how much it still pulls
    if (nowWhole && this.kind === 'echo' && pt.pull === null) return this.begin('pull');
    this.turn = null;
    this.more = false;
    this.show();
    this.el.sheetHost.querySelector('button')?.focus({ preventScroll: true });
  }

  // Step back. A dial that already had an answer is left as it was; one of the
  // first three goes back to the dial before it; the very first stops.
  back() {
    const t = this.turn;
    if (!t) return;
    if (!t.core || this.whole) {
      this.turn = null;
      this.app.score.hush();
      return this.show();
    }
    const before = CORE[CORE.indexOf(t.key) - 1];
    if (before) this.begin(before); else this.stop();
  }

  // ---- what is on screen ------------------------------------------------------

  show() {
    const { app } = this, t = this.turn;
    if (!t && !this.whole) return this.close(); // nothing in hand and not yet whole: there is nothing to show
    const look = this.look();
    app.field.setLive(t ? { key: t.key, step: t.dial.value, settle: t.settle } : null);
    app.field.shape(look);
    app.theme(look);
    this.words();
  }

  // The words at the top, the dial's read-out, and the tray. Then tell the
  // field how much room is left for the orb.
  words() {
    if (!this.on) return;
    if (!this.turn && !this.ref) return; // nothing in hand and nothing kept yet: there are no words to show
    const { app, el } = this, t = this.turn, pt = this.point;
    const fresh = app.state.passages.length < NEW_TO_IT;
    el.home.classList.toggle('turning', Boolean(t));
    el.home.classList.toggle('kept', !t);
    el.bar.hidden = !t;

    // the three first dials and what each says so far; tap one that is kept to turn it again
    el.turns.hidden = false;
    el.turns.replaceChildren(...CORE.map(key => {
      const live = t?.key === key;
      const step = live ? t.dial.value : stepOf(valueAt(pt || {}, key));
      return h('button', {
        class: 'turn-chip', type: 'button', 'aria-current': live ? 'step' : null, disabled: step === null,
        'aria-label': `${DIM_INFO[key].label}: ${step === null ? 'not turned yet' : `${step} of ${TOP}`}`,
        onclick: () => { if (!live) this.begin(key); },
      }, DIM_INFO[key].label, h('b', {}, step === null ? '–' : String(step)));
    }));

    if (t) {
      const info = infoFor(t.key), step = t.dial.value;
      el.line.textContent = info.ask;
      el.sub.textContent = !this.ref && app.ui.echo ? `${app.ui.echo.name}, ${app.ui.echo.label}.` : this.kind === 'echo' ? this.echoWords : '';
      el.dialLow.textContent = info.low;
      el.dialHigh.textContent = info.high;
      el.dialNum.textContent = String(step);
      el.dialWord.textContent = wordAt(t.key, step * STEP);
      el.action.hidden = false;
      el.action.textContent = t.core && !this.whole ? 'Stop' : 'Back';
      el.action.onclick = () => (t.core && !this.whole ? this.stop() : this.back());

      const mic = this.mic.status;
      el.voice.textContent = mic === 'on' ? 'Listening' : mic === 'asking' ? 'Asking…' : 'Use your voice';
      el.voice.setAttribute('aria-pressed', String(mic === 'on'));
      el.hint.textContent = mic === 'on' ? (this.mic.stalled ? 'Tap an empty spot once, so Orbit can hear you.' : t.dial.moved ? 'Go quiet, and it keeps itself.' : 'Hum, and slide higher for more, lower for less.')
        : !fresh ? ''
          : t.dial.moved ? 'Leave it, or tap the orb, to keep it.'
            : 'Drag up for more, down for less. Or pinch, or twist.';
      el.sheetHost.replaceChildren();
    } else {
      const passage = findPassage(app.state, this.ref.passageId);
      el.line.textContent = describe(pt);
      el.sub.textContent = this.kind === 'echo' ? this.echoWords
        : this.kind === 'during' ? `In ${passage.name || 'this passage'}, ${span(pt.t - passage.startedAt)} in.`
          : `Kept at ${clock(pt.t)}.`;
      // kept, and still able to be taken back
      el.action.hidden = false;
      el.action.textContent = 'Undo';
      el.action.onclick = () => {
        removePoint(app.state, this.ref.passageId, this.ref.pointId);
        this.ref = null;
        this.close('Removed.');
      };
      const tray = this.tray(passage, pt, fresh);
      if (el.sheetHost.firstElementChild) tray.classList.add('still'); // already up: redrawn, not arriving
      el.sheetHost.replaceChildren(tray);
    }
    this.fit();
  }

  // the stage: from under the words to above whatever is at the bottom
  fit() {
    const top = this.el.top.getBoundingClientRect().bottom + 4;
    // the tray slides in, so it is measured by its height, not by where its entrance has got to
    const tray = this.el.sheetHost.firstElementChild;
    const bottom = (this.turn ? this.el.bar.getBoundingClientRect().top : innerHeight - (tray?.offsetHeight ?? 140)) - 8;
    this.app.field.setStage(top, bottom, this.whole || Boolean(this.turn && !this.turn.core));
  }

  // The tray: the sides on offer, then everything optional about the moment.
  tray(passage, pt, fresh) {
    const { app } = this, { state } = app, { passageId, pointId } = this.ref;
    const echo = this.kind === 'echo';

    const bud = key => {
      const value = valueAt(pt, key);
      const dot = h('i', { class: 'bud-dot' });
      dot.style.background = css(sideColour(key));
      return h('button', { class: `bud${value === null ? '' : ' has'}`, type: 'button', onclick: () => this.begin(key) },
        dot, infoFor(key).label, value === null ? null : h('b', {}, String(stepOf(value))));
    };
    const offered = offerFor(pt, { echo });
    const keys = this.more ? ringFor(pt, { echo }).map(side => side.key) : offered;
    const buds = h('div', { class: `buds${this.more ? ' all' : ''}`, role: 'group', 'aria-label': 'Sides of this moment' }, keys.map(bud));
    const all = h('button', { class: 'link quiet-link all-sides', type: 'button', 'aria-expanded': String(this.more), onclick: () => {
      this.more = !this.more;
      this.show();
      this.el.sheetHost.querySelector('.all-sides')?.focus({ preventScroll: true });
    } }, this.more ? 'Fewer' : 'All sides');

    const body = h('div', { class: 'sheet-body' },
      h('div', { class: 'tray-top' }, h('p', { class: 'tray-hint' }, fresh ? 'Each is one more dial. Take any, or none.' : 'Say more, if there is more.'), all),
      buds,
      tooMuch(pt) ? h('p', { class: 'tray-care' }, 'That is a lot to be with. ', h('a', { href: '#support' }, 'Support is here.')) : null);

    // With every side on show the tray holds only the sides, so the orb keeps its room.
    const rest = !this.more;

    // what is this? One row that opens the menu of non-ordinary states.
    let echoToggle = null;
    const sync = () => {
      if (!echoToggle) return;
      echoToggle.hidden = !passage.name;
      echoToggle.setAttribute('aria-pressed', String(passage.echo));
    };
    if (rest && this.kind === 'fresh') {
      echoToggle = h('button', { class: 'toggle', type: 'button', 'aria-pressed': 'false', hidden: true, onclick: () => {
        setEcho(state, passageId, !passage.echo);
        sync();
        app.saveSoon();
      } }, h('span', { class: 'toggle-mark' }), 'Ask me again in a day, a week, a month and three months');
      body.append(kindRow(app, passage, { showName: true, onChange: () => { sync(); this.fit(); } }).el);
    }

    const note = h('textarea', {
      class: 'note-input', rows: '1', placeholder: 'A few words, if there are any', 'aria-label': 'A few words', maxlength: '2000',
      oninput: () => {
        note.style.height = 'auto';
        note.style.height = `${note.scrollHeight}px`;
        updatePoint(state, passageId, pointId, { note: note.value });
        app.saveSoon();
        this.fit();
      },
    });
    note.value = pt.note || '';
    if (rest) body.append(note);
    if (echoToggle) { body.append(echoToggle); sync(); }
    // what kind of moment
    const actions = h('div', { class: 'sheet-actions' });
    if (this.kind === 'fresh') {
      actions.append(
        h('button', { class: 'btn btn-solid', type: 'button', onclick: () => this.close() }, 'Done'),
        h('button', { class: 'btn', type: 'button', onclick: () => {
          beginPassage(state, passageId);
          this.close('Begun. Touch anywhere whenever something shifts.');
        } }, 'I’m just starting'));
    } else if (this.kind === 'during') {
      actions.append(
        h('button', { class: 'btn btn-solid', type: 'button', onclick: () => this.close() }, 'Still in it'),
        h('button', { class: 'btn', type: 'button', onclick: () => app.land(passageId) }, 'I’ve landed'));
    } else {
      actions.append(h('button', { class: 'btn btn-solid', type: 'button', onclick: () => this.close() }, 'Done'));
    }

    return h('section', { class: 'sheet tray', 'aria-label': 'This check-in' }, body, actions);
  }
}
