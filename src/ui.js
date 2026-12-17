// Small building blocks shared by every view: element helpers, the "string"
// (Orbit's one input control), orb portraits, and plain-language time.

import { palette, css } from './color.js';

// h('button', { class: 'x', onclick: fn }, 'Label', child, ...)
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'hidden' || k === 'disabled' || k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, children);
  return el;
}

const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  add(el, children);
  return el;
}

function add(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
}

// ---- the string ---------------------------------------------------------
// A line you touch to place a bead: low word at one end, high word at the
// other. Untouched it holds no value at all, and looks like it.

export function string({ name, low, high, value = null, onInput, max = 100 }) {
  const bead = h('div', { class: 'string-bead' });
  const track = h('div', {
    class: 'string-track', role: 'slider', tabindex: '0',
    'aria-label': `${name}: from ${low} to ${high}`, 'aria-valuemin': '0', 'aria-valuemax': String(max),
  }, h('div', { class: 'string-line' }), bead);
  const el = h('div', { class: 'string' }, track, h('div', { class: 'string-ends' }, h('span', {}, low), h('span', {}, high)));

  let current = value;
  const show = () => {
    el.dataset.set = current === null ? 'no' : 'yes';
    bead.style.left = `calc(12px + (100% - 24px) * ${(current ?? max / 2) / max})`;
    if (current === null) { track.removeAttribute('aria-valuenow'); track.setAttribute('aria-valuetext', 'not answered'); }
    else { track.setAttribute('aria-valuenow', String(current)); track.removeAttribute('aria-valuetext'); }
  };
  const set = (v, quiet) => {
    current = v === null ? null : Math.max(0, Math.min(max, Math.round(v)));
    show();
    if (!quiet) onInput?.(current);
  };
  const fromPointer = e => {
    const r = track.getBoundingClientRect();
    const inset = 12;
    set(((e.clientX - r.left - inset) / (r.width - 2 * inset)) * max);
  };

  track.addEventListener('pointerdown', e => {
    try { track.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    el.dataset.touch = 'yes';
    fromPointer(e);
  });
  track.addEventListener('pointermove', e => { if (el.dataset.touch) fromPointer(e); });
  const end = () => { delete el.dataset.touch; };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  track.addEventListener('keydown', e => {
    const unit = max > 10 ? 5 : 1;
    const step = { ArrowLeft: -unit, ArrowDown: -unit, ArrowRight: unit, ArrowUp: unit }[e.key];
    if (step) set((current ?? max / 2) + step);
    else if (e.key === 'Home') set(0);
    else if (e.key === 'End') set(max);
    else if (e.key === 'Backspace' || e.key === 'Delete') set(null);
    else return;
    e.preventDefault();
  });

  show();
  el.set = v => set(v, true);
  return el;
}

// ---- orb portraits ------------------------------------------------------
// The same legend as the field, as a still: colour, softness of edge. Size is
// chosen by the caller (it means "far" in one place and "pull" in another).

export function orbStops(dims) {
  const p = palette(dims);
  const open = (dims.open ?? 35) / 100;
  const hard = 1 - 0.78 * open; // where the solid body ends, as a share of the radius
  return { p, core: p.core, body: p.orb, hard, clear: css(p.raw.orb, 0) };
}

export function orb(dims, size, { hollow = false } = {}) {
  const { p, core, body, hard, clear } = orbStops(dims);
  const el = h('div', { class: hollow ? 'orb orb-hollow' : 'orb', 'aria-hidden': 'true' });
  el.style.width = el.style.height = `${size}px`;
  if (hollow) {
    el.style.borderColor = css(p.raw.orb, 0.8);
    el.style.background = css(p.raw.orb, 0.16);
  } else {
    const a = Math.round(hard * 34);
    const b = Math.round(hard * 68);
    el.style.background = `radial-gradient(circle at 50% 44%, ${core} 0%, ${body} ${a}%, ${body} ${b}%, ${css(p.raw.orb, 0.3)} 70%, ${clear} 100%)`;
  }
  return el;
}

// ---- time, in words -----------------------------------------------------

const fmt = (opts) => new Intl.DateTimeFormat(undefined, opts);
const DAY = 864e5;

export const clock = ms => fmt({ hour: 'numeric', minute: '2-digit' }).format(ms);
export const shortDate = (ms, now = Date.now()) =>
  fmt(new Date(ms).getFullYear() === new Date(now).getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(ms);
export const weekday = ms => fmt({ weekday: 'short', day: 'numeric', month: 'short' }).format(ms);
export const monthName = ms => fmt({ month: 'short' }).format(ms);

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function ago(ms, now) {
  const d = now - ms;
  if (d < 60e3) return 'just now';
  if (d < 36e5) return `${plural(Math.round(d / 60e3), 'minute')} ago`;
  if (d < DAY) return `${plural(Math.round(d / 36e5), 'hour')} ago`;
  if (d < 2 * DAY) return 'yesterday';
  if (d < 14 * DAY) return `${Math.round(d / DAY)} days ago`;
  return shortDate(ms, now);
}

export function span(ms) {
  const m = Math.max(0, Math.round(ms / 60e3));
  if (m < 1) return 'under a minute';
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  return plural(Math.round(m / 1440), 'day');
}

export function inTime(ms, now) {
  const d = ms - now;
  if (d < 36e5) return 'within the hour';
  if (d < DAY) return `in ${plural(Math.round(d / 36e5), 'hour')}`;
  return `in ${plural(Math.round(d / DAY), 'day')}`;
}

export const signed = n => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

// Hand a small text file to the person: the share sheet where it exists
// (so it can go straight to Files), otherwise a download.
export async function giveFile(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10e3);
}
