/* Business360 service worker: opens the app instantly and keeps it working without internet.
   - The app page: served from the device first, refreshed quietly in the background.
   - Libraries, fonts and product pictures: saved on first use, then served from the device.
   - Data calls (the backend) are never touched here; the app handles those itself. */
const VER = 'b360-v9';
const SHELL = VER + '-shell', ASSETS = VER + '-assets', IMGS = VER + '-imgs';
const CDN_HOSTS = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'unpkg.com'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL).then((c) => Promise.all(['./', 'index.html', 'manifest.webmanifest', 'icon-192.png'].map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null)))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.indexOf(VER) !== 0).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trim(cacheName, max) {
  const c = await caches.open(cacheName); const ks = await c.keys();
  for (let i = 0; i < ks.length - max; i++) await c.delete(ks[i]);
}
function okToStore(r) { return r && (r.ok || r.type === 'opaque'); }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (/(^|\.)(accounts\.google\.com|gstatic\.com|googleapis\.com)$/.test(url.hostname)) return; // Google sign-in is never cached

  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const u = new URL(req.url); u.search = ''; u.hash = '';
      const hit = (await cache.match(u.toString())) || (await cache.match(new URL('index.html', self.registration.scope).toString())) || (await cache.match(self.registration.scope));
      const net = fetch(req).then((r) => { if (r && r.ok) cache.put(u.toString(), r.clone()); return r; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('You are offline and the app has not been opened on this device yet. Connect once, then it works offline.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
    })());
    return;
  }

  const sameOrigin = url.origin === self.location.origin;
  if (req.destination === 'image') {
    e.respondWith((async () => {
      const cache = await caches.open(IMGS); const hit = await cache.match(req);
      const net = fetch(req).then((r) => { if (okToStore(r)) { cache.put(req, r.clone()); trim(IMGS, 250); } return r; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || Response.error();
    })());
    return;
  }
  if (sameOrigin || CDN_HOSTS.indexOf(url.hostname) !== -1) {
    e.respondWith((async () => {
      const cache = await caches.open(sameOrigin ? SHELL : ASSETS); const hit = await cache.match(req);
      if (hit) { if (sameOrigin) e.waitUntil(fetch(req).then((r) => { if (okToStore(r)) cache.put(req, r.clone()); }).catch(() => null)); return hit; }
      try { const r = await fetch(req); if (okToStore(r)) cache.put(req, r.clone()); return r; } catch (err) { return Response.error(); }
    })());
  }
});
