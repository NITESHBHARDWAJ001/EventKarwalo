/*
 * Event Karwalo service worker: lets the app open with no network (a scanner at a venue with no signal).
 *  - install:   precache every built asset listed in /precache.json (written at build time)
 *  - navigate:  network first, fall back to the cached app shell (the SPA handles routing)
 *  - /assets/*: cache first (filenames are content-hashed, so a cached file is never stale)
 * It never touches API calls (different origin) or non-GET requests.
 */
const VERSION = 'v1';
const CACHE = `ek-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    let files = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];
    try {
      const res = await fetch('/precache.json', { cache: 'no-store' });
      if (res.ok) files = [...new Set([...files, ...(await res.json())])];
    } catch { /* first run without a manifest: runtime caching still works */ }
    // One missing file must not abort the whole install.
    await Promise.all(files.map((f) => cache.add(f).catch(() => undefined)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('ek-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put('/index.html', fresh.clone()).catch(() => undefined);
        return fresh;
      } catch {
        return (await caches.match('/index.html')) ?? (await caches.match('/')) ?? new Response('Offline', { status: 503 });
      }
    })());
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname === '/icon.svg' || url.pathname === '/manifest.webmanifest') {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res.ok) (await caches.open(CACHE)).put(req, res.clone()).catch(() => undefined);
      return res;
    })());
  }
});
