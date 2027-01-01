/* Keeps the mazes working with no internet, once they have loaded online.
   FILES must list every file the app loads, with the same ?v= numbers as index.html.
   The cache name comes from this list, so raising a ?v= number here starts a fresh copy.
   The page itself comes from the internet first, for at most 3 seconds, then from the stored copy. */
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest?v=1',
  'styles.css?v=7',
  'art.js?v=4',
  'mazes.js?v=2',
  'app.js?v=9',
  'icons/icon-192.png?v=1',
  'icons/icon-512.png?v=1',
  'icons/apple-touch-icon.png?v=1',
];

let sum = 2166136261;
for (const letter of FILES.join('|')) sum = Math.imul(sum ^ letter.charCodeAt(0), 16777619) >>> 0;
const CACHE = 'first-mazes-' + sum.toString(36);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(FILES.map(file => new Request(file, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

// The math apps are published at the same address, so only this app's own old copies are cleared.
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name.startsWith('first-mazes-') && name !== CACHE).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

function online(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('slow')), ms);
    fetch(request).then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const stored = file => caches.open(CACHE).then(cache => cache.match(file));
  if (request.mode === 'navigate') {
    event.respondWith(online(request, 3000).then(response => {
      if (!response.ok) throw new Error('not served');
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put('index.html', copy)));
      return response;
    }).catch(() => stored('index.html')));
    return;
  }
  event.respondWith(stored(request).then(found => found || fetch(request)));
});
