const version = /* @version */ null;
const files = /* @files */ null;
const base = new URL(self.registration.scope);
const prefix = 'atipax-kiosk:' + base.pathname + ':';
const cacheName = prefix + version;
const shell = new URL('index.html', base).href;
const assets = new Set(files.map((path) => new URL(path, base).href));
const kioskPath = new URL('kiosco', base).pathname;
const photoRoot = new URL('assets/', base).href;
const isPhoto = (url) => typeof url === 'string' && url.startsWith(photoRoot) && /\.(?:jpe?g|png|webp|avif)(?:\?|$)/i.test(url);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(
    [shell, ...assets].map((url) => new Request(url, { cache: 'reload' })),
  )));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(prefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== base.origin) return;

  if (request.mode === 'navigate' && [kioskPath, kioskPath + '/'].includes(url.pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok || response.status < 500) return response;
      } catch { /* Use the installed copy when the network is unavailable. */ }
      const cache = await caches.open(cacheName);
      return (await cache.match(shell)) || Response.error();
    })());
  } else if (request.destination === 'script' && url.pathname.startsWith(base.pathname + 'assets/vosk-')) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(url.href, { ignoreVary: true });
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(url.href, response.clone()).catch(() => {});
      return response;
    })());
  } else if (assets.has(url.href) || (request.destination === 'image' && isPhoto(url.href))) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(url.href, { ignoreVary: true })) || fetch(request);
    })());
  }
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache-kiosk-photos' || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const urls = [...new Set(event.data.urls)].filter(isPhoto).slice(0, 80);
    await Promise.allSettled(urls.map(async (url) => {
      if (!await cache.match(url, { ignoreVary: true })) await cache.add(url);
    }));
  })());
});

