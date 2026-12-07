// The shop tablet's offline shell: keeps the counter page and the files it runs on, so the counter opens without
// internet. Its data lives in the page's own database (IndexedDB), not here. Sync requests (/api) always go to the network.
// shortcut: files from older builds stay in the cache until the browser clears it; bump CACHE if it ever grows too big.
const CACHE = 'counter-v1';
// Weak signal: past this, the counter opens from its kept copy rather than wait for the browser to give up.
const SLOW_MS = 4000;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.add('/counter')).catch(() => undefined));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const keep = (request, response) => {
  if (response.ok) {
    const copy = response.clone();
    caches.open(CACHE).then((c) => c.put(request, copy));
  }
  // The shop's server or database down is no better than no internet: the kept copy if there is one. Redirects (a
  // disconnected tablet sent to sign in) and other answers still go through.
  if (response.status >= 500) return caches.match(request).then((hit) => hit || response);
  return response;
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // The counter page, whatever screen its query asks for: fresh when online, the kept copy when not, or when the
  // network is too slow to answer in SLOW_MS (with no kept copy yet it waits for the network).
  if (req.mode === 'navigate' && url.pathname === '/counter') {
    const fresh = fetch(req).then((res) => keep('/counter', res));
    const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(() => caches.match('/counter')).then((hit) => hit || fresh);
    // A slow answer that arrives after the kept copy was shown still refreshes it for next time.
    event.waitUntil(fresh.catch(() => undefined));
    event.respondWith(Promise.race([fresh, slow]).catch(() => caches.match('/counter').then((hit) => hit || Response.error())));
    return;
  }

  // Built files never change under the same name, so a kept copy is always right.
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/_next/image') || /\.(png|webp|ico|woff2?)$/.test(url.pathname)) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => keep(req, res))));
  }
});

// Files the page loaded before this worker took over (all of them, on the very first visit) never passed through it:
// the page lists them once the worker is ready, so the counter can open offline from the start.
self.addEventListener('message', (event) => {
  const urls = (Array.isArray(event.data?.keep) ? event.data.keep : [])
    .filter((u) => typeof u === 'string')
    .map((u) => new URL(u, self.location.origin))
    .filter((u) => u.origin === self.location.origin && u.pathname.startsWith('/_next/static/'));
  event.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.map((u) => c.match(u).then((hit) => hit || c.add(u))))).catch(() => undefined));
});
