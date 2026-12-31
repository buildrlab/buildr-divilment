// Lets the game open with no connection once it has been played. Built files are named after what is in them, so
// they come straight from the phone and are kept from one version to the next; only what has changed is fetched.
// Everything else is asked for fresh first.
const NAME = 'divilment-files', BUILD = '__BUILD__';
const built = (u) => u.pathname.includes('/assets/');
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const c = await caches.open(NAME);
  // versions before this one kept a separate copy each: carry their files over, then let them go
  for (const n of await caches.keys()) if (n.startsWith('divilment-') && n !== NAME) { const o = await caches.open(n); for (const r of await o.keys()) if (built(new URL(r.url)) && !(await c.match(r, { ignoreSearch: true }))) { const have = await o.match(r); if (have) await c.put(r, have); } await caches.delete(n); }
  await self.clients.claim();
})()));
// the page says what it has loaded, so that the first visit is kept too, and files no version uses any more are thrown away
self.addEventListener('message', (e) => { if (e.data?.keep) e.waitUntil((async () => {
  const c = await caches.open(NAME); for (const u of e.data.keep) { const at = new URL(u, self.registration.scope); if (at.origin !== location.origin || (await c.match(at.href, { ignoreSearch: true }))) continue; try { const r = await fetch(at.href, { cache: 'force-cache' }); if (r.ok) await c.put(at.href, r); } catch { /* next time */ } }
  try { const r = await fetch('./now.json?' + BUILD, { cache: 'no-store' }); if (!r.ok) return; const now = new Set(await r.json()); for (const q of await c.keys()) { const u = new URL(q.url); if (built(u) && !now.has(u.pathname.split('/').pop())) await c.delete(q); } } catch { /* no connection: keep it all */ }
})()); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/now.json')) return;
  e.respondWith(caches.open(NAME).then(async (c) => {
    const have = await c.match(e.request, { ignoreSearch: true });
    if (have && built(u)) return have;
    try { const r = await fetch(e.request); if (r.ok && r.status === 200) { const p = c.put(built(u) ? e.request : u.origin + u.pathname, r.clone()).catch(() => {}); e.waitUntil?.(p); } return r; } catch (err) { if (have) return have; throw err; }
  }));
});
