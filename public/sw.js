// Offline app shell for Finanças MT.
// Static same-origin assets are cached at runtime; navigations fall back to the
// cached index.html. Firebase and other origins are never intercepted.
const CACHE_NAME = 'financas-mt-shell-v7';
const SHELL = ['/', '/index.html', '/theme-init.js', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith("financas-mt-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.pathname.endsWith('.apk')) return;
  if (url.origin !== self.location.origin || url.search || request.headers.has('authorization')) return;
  if (request.mode !== 'navigate' && !SHELL.includes(url.pathname) &&
      !/^\/assets\/[\w.-]+\.(js|css|woff2|svg|png)$/.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!response.ok || response.redirected || !response.headers.get('Content-Type')?.includes('text/html')) return response;
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy)).catch(() => undefined);
          return response;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || Response.error()))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => cached || Response.error());
    })
  );
});
