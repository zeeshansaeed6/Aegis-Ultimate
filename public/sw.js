/**
 * Aegis PWA Service Worker
 * Ensures fast asset caching and standalone desktop app installability
 */

const CACHE_NAME = 'aegis-cache-v3';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/theme.css',
  '/pages.css',
  '/app.js',
  '/qr.js',
  '/pattern.svg',
  '/fonts/atkinson-hyperlegible-next-latin-wght-normal.woff2',
  '/fonts/atkinson-hyperlegible-mono-latin-wght-normal.woff2',
  '/icons/logo-96.png',
  '/manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('Pre-caching non-critical asset failed:', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Do not cache search queries or dynamic proxy requests (privacy first!)
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/browser/')) {
    return; // Pass through to network with zero caching
  }

  // Network first with cache fallback for static shell assets
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        // "/?q=..." is the app shell with a search in its address. Storing it would write the
        // search to disk, so only addresses without a query are kept.
        if (response && response.status === 200 && event.request.method === 'GET' && url.origin === self.location.origin && !url.search) {
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
