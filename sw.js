/* Notes-Board Service Worker | v14 */
const APP_VER = 'v14';
const CACHE = 'notes-' + APP_VER;
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css?v=v14',
  './js/firebase-config.js?v=v14',
  './js/data.js?v=v14',
  './js/study.js?v=v14',
  './js/idb.js?v=v14',
  './js/engine.js?v=v14',
  './js/net.js?v=v14',
  './js/export.js?v=v14',
  './js/canvas.js?v=v14',
  './js/view.js?v=v14',
  './js/app.js?v=v14'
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
