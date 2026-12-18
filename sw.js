// Orbit's service worker. Its only job is to make the app open with no signal:
// it keeps a copy of the app's own files and serves them from the device.
// It never sees your check-ins (those live in IndexedDB) and it only ever
// fetches Orbit's own files from Orbit's own address.

const VERSION = 'orbit-10';
const FILES = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'src/app.js',
  'src/checkin.js',
  'src/color.js',
  'src/crypto.js',
  'src/deep.js',
  'src/demo.js',
  'src/export.js',
  'src/exportview.js',
  'src/feel.js',
  'src/field.js', 'src/figures.js',
  'src/ics.js',
  'src/kindpick.js',
  'src/kinds.js',
  'src/model.js',
  'src/orbits.js',
  'src/pitch.js',
  'src/sound.js',
  'src/store.js',
  'src/support.js',
  'src/tuning.js',
  'src/turn.js',
  'src/ui.js',
  'src/views.js',
  'src/voice.js',
  'src/voicetry.js',
  'src/world.js',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Fresh copy when online (so updates arrive), the kept copy when not.
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' }) // always ask the server whether a file changed
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then(cache => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))),
  );
});
