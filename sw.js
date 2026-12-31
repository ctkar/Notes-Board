/* Notes-Board Service Worker | v9 */
const APP_VER = 'v9';
const CACHE = 'notes-' + APP_VER;
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css?v=v9',
  './js/firebase-config.js?v=v9',
  './js/data.js?v=v9',
  './js/study.js?v=v9',
  './js/idb.js?v=v9',
  './js/engine.js?v=v9',
  './js/net.js?v=v9',
  './js/export.js?v=v9',
  './js/canvas.js?v=v9',
  './js/view.js?v=v9',
  './js/app.js?v=v9'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k.startsWith('notes-') && k !== CACHE).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }))
  );
});
