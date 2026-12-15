const CACHE_NAME = 'tripbalancing-v4';
const OFFLINE_URL = '/offline.html';

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/manifest.webmanifest',
  '/offline.html',
  '/logo.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-192.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
  '/favicon-32x32.png'
];

// Cache only the static application shell and explicitly public assets.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((cache) => cache.startsWith('tripbalancing-') && cache !== CACHE_NAME)
          .map((cache) => caches.delete(cache))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET' || !url.protocol.startsWith('http')) return;

  // Never cache API responses: they may contain account-specific or financial data.
  // Network failures remain failures rather than serving stale private information.
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request));
    return;
  }

  // Navigation responses can vary by session or contain personalized content.
  // Use the network only; fall back to the pre-cached offline document.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const offlineFallback = await caches.match(OFFLINE_URL);
        return offlineFallback || new Response('Offline', {
          status: 503,
          statusText: 'Offline'
        });
      })
    );
    return;
  }

  // Cache only Vite's fingerprinted build assets. Never cache arbitrary same-origin
  // JSON, HTML, account routes, or other potentially personalized responses.
  const isFingerprintableAsset = url.origin === self.location.origin &&
    url.pathname.startsWith('/assets/') &&
    /\.(?:js|css|woff2?|ttf|otf|svg|png|jpe?g|webp)$/i.test(url.pathname);

  if (!isFingerprintableAsset) return;

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
        }
        return networkResponse;
      });

      return cachedResponse || fetchPromise;
    })
  );
});
