/**
 * FILE: client/public/sw.js
 * The service worker. It saves the app's own files so Settlr opens fast and the shell loads offline.
 * It NEVER saves /api answers: money data always comes fresh from the server.
 */
const CACHE = 'settlr-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/manifest.webmanifest', '/pwa-192.png'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

async function save(key, response) {
  if (response.ok) (await caches.open(CACHE)).put(key, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: newest version first, saved copy when offline
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((r) => save('/', r)).catch(() => caches.match('/')));
    return;
  }

  // Built files have a unique name per version, so a saved copy is always safe
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request).then((r) => save(request, r))));
    return;
  }

  event.respondWith(fetch(request).then((r) => save(request, r)).catch(() => caches.match(request)));
});
