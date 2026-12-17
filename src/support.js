// Support: a short calm note and people to talk to, one tap from every screen.
// The links open the phone or the browser. Orbit itself sends nothing, and
// says nothing about you to anyone.
//
// Each line below was read at the service's own site on the date in CHECKED.
// Re-read them before changing that date.

import { h, s } from './ui.js';

const CHECKED = '16 Dec 2026';

const PEOPLE = [
  {
    name: 'Find a Helpline', where: 'Anywhere',
    text: 'Free helplines in more than 175 countries, by phone, text or chat.',
    links: [['Open findahelpline.com', 'https://findahelpline.com']],
  },
  {
    name: '988 Lifeline', where: 'United States',
    text: 'Any hour, any day. Free and confidential.',
    links: [['Call 988', 'tel:988'], ['Text 988', 'sms:988']],
  },
  {
    name: 'Fireside Project', where: 'United States',
    text: 'Peer support during or after a psychedelic experience. Every day, 11 a.m. to 11 p.m. Pacific. Free and confidential.',
    links: [['Call 62-FIRESIDE', 'tel:+16234737433'], ['Text', 'sms:+16234737433']],
  },
];

// The few words that are always there. In the deep report it is a bar that
// stays at the top of the screen however far the page is scrolled.
export function supportBar() {
  return h('a', { class: 'support-bar', href: '#support' },
    h('span', {}, 'Too much right now?'), h('span', { class: 'support-go' }, 'Find support'));
}

export function supportView(app) {
  const leave = () => (history.length > 1 ? history.back() : app.go('#'));
  return h('section', { class: 'view support', 'aria-labelledby': 'support-title' },
    h('button', { class: 'back', type: 'button', onclick: leave },
      s('svg', { viewBox: '0 0 12 20', width: '9', height: '15', 'aria-hidden': 'true' },
        s('path', { d: 'M10 2 2 10l8 8', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })),
      'Back'),
    h('h1', { id: 'support-title' }, 'Support'),
    h('p', { class: 'lede' }, 'Hard states pass. You do not have to hold this alone.'),
    h('p', {}, 'Breathe out slowly. Feel the ground under you. Tell someone near you what is happening.'),

    h('h2', {}, 'People to talk to'),
    h('ul', { class: 'people' }, PEOPLE.map(person => h('li', {},
      h('p', { class: 'people-name' }, person.name, h('span', { class: 'row-meta' }, ` · ${person.where}`)),
      h('p', { class: 'soft' }, person.text),
      h('p', { class: 'btn-row' }, person.links.map(([label, href]) => h('a', {
        class: 'btn', href, ...(href.startsWith('https:') ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
      }, label)))))),

    h('p', {}, 'If you are at a retreat or with a guide, they are the fastest help you have.'),
    h('p', {}, 'If you or someone else is in danger, call your local emergency number.'),
    h('p', { class: 'fine' }, `These open your phone or your browser. Orbit tells them nothing about you. Details checked on ${CHECKED}.`));
}
