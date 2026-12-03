const scope = new URL(self.registration.scope);
const prefix = 'glowtalk-' + scope.pathname + '-v';
const version = 3;
const cacheName = prefix + version;
const entry = new URL('./index.html', scope).href;
const files = [
  './index.html', './css/style.css', './js/env.js', './js/data.js', './js/store.js', './js/speech.js',
  './js/ai.js', './js/app.js', './manifest.webmanifest', './icons/icon.svg',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    files.map(file => new Request(new URL(file, scope), { cache: 'reload' })),
  )));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName
      && /^\d+$/.test(name.slice(prefix.length))).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'glowtalk-activate') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const key = url.pathname === scope.pathname || url.pathname === new URL(entry).pathname ? entry : url.href;
  event.respondWith(caches.open(cacheName).then(async cache => (
    await cache.match(key) || fetch(event.request)
  )));
});
