const CACHE = 'drive-wild-__BUILD__';
const PRECACHE = ['./', './index.html', './manifest.webmanifest', './favicon.svg', './sw.js'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const navigate = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/sw.js');
  event.respondWith(
    (navigate ? fetch(req).catch(() => caches.match(req)) : caches.match(req).then((hit) => hit || fetch(req))).then((res) => {
      if (res && res.ok && req.method === 'GET') {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res || caches.match('./index.html');
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data?.type === 'CACHE_URLS') {
    const urls = event.data.urls || [];
    event.waitUntil(
      caches.open(CACHE).then(async (cache) => {
        for (const url of urls) {
          try {
            const res = await fetch(url);
            if (res.ok) await cache.put(url, res);
          } catch {
            /* ignore missing optional assets */
          }
        }
      }),
    );
  }
});
