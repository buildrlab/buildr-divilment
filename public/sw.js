// Lets the game open with no connection once it has been played. Built files have their own names, so they
// can come straight from the phone; everything else is asked for fresh first.
const NAME = 'divilment-__BUILD__';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('divilment-') && n !== NAME).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(async (c) => {
    const have = await c.match(e.request, { ignoreSearch: true });
    if (have && u.pathname.includes('/assets/')) return have;
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; } catch (err) { if (have) return have; throw err; }
  }));
});
