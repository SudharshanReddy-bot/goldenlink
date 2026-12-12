/* GoldenLink — offline shell (network-first, runtime cache)
   Registered only over http(s) from main.js. Same-origin GET responses are
   cached after a successful network fetch; when the network fails the cached
   copy is served so the demo still opens offline. Writes (REST/Auth) are
   never intercepted — the app queues those in its outbox instead. */
/* Bump together with GL_CONFIG.version (tools/build_all.py checks it).
   A new cache name makes activate() delete the previous shell. */
const VERSION = 'v1.1.0';
const CACHE = 'goldenlink-' + VERSION;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // fonts / Supabase pass through

  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
