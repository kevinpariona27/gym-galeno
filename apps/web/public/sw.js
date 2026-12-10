// Replaced by the production build; this template is not registered in development.
const CACHE = 'gym-static-' + 'BUILD_VERSION';
const ASSETS = 'BUILD_ASSETS';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const path of ASSETS) {
      const request = new Request(new URL(path, self.location.origin), { cache: 'reload', credentials: 'omit', redirect: 'error' });
      const response = await fetch(request);
      if (!response.ok || response.redirected || response.type !== 'basic' || response.url !== request.url) throw new Error('Unsafe static asset response');
      await cache.put(request, response);
    }
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('gym-static-') && name !== CACHE) await caches.delete(name);
    }
  })());
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const path = url.pathname === '/socios' ? '/' : url.pathname;
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search || !ASSETS.includes(path)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = new Request(url.origin + path, { credentials: 'omit' });
    return (await cache.match(key, { ignoreVary: true })) || fetch(event.request);
  })());
});
