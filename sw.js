/**
 * Spac2 Orbit — PWA Service Worker
 * Bump CACHE_VERSION & ASSET_VERSION (e.g. 'v2') when deploying updates to purge old caches.
 */

const CACHE_VERSION = 'v2';
const ASSET_VERSION = 'v=2';
const STATIC_CACHE = `orbit-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `orbit-runtime-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  '/',
  `/index.html?${ASSET_VERSION}`,
  `/manifest.json?${ASSET_VERSION}`,
  `/css/main.css?${ASSET_VERSION}`,
  `/js/main.js?${ASSET_VERSION}`,
  `/js/image-worker.js?${ASSET_VERSION}`,
  `/android-chrome-192x192.png?${ASSET_VERSION}`,
  `/android-chrome-512x512.png?${ASSET_VERSION}`,
  `/apple-touch-icon.png?${ASSET_VERSION}`,
  `/favicon.ico?${ASSET_VERSION}`,
  `/favicon-48x48.png?${ASSET_VERSION}`,
  `/favicon-32x32.png?${ASSET_VERSION}`,
  `/favicon-16x16.png?${ASSET_VERSION}`,
  `/browserconfig.xml?${ASSET_VERSION}`,
];

const NETWORK_ONLY_HOSTS = new Set([
  'api.orbit.spac2.com',
  'www.googletagmanager.com',
  'www.google-analytics.com',
  'team.spac2.com',
]);

const FONT_HOSTS = new Set([
  'fonts.googleapis.com',
  'fonts.gstatic.com',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        cache.addAll(
          PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' }))
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith('orbit-') &&
                key !== STATIC_CACHE &&
                key !== RUNTIME_CACHE
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (NETWORK_ONLY_HOSTS.has(url.hostname)) return;

  // Navigation: Network-first, fallback to cached app shell offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          return (
            (await caches.match(request)) ||
            (await caches.match(`/index.html?${ASSET_VERSION}`)) ||
            (await caches.match('/'))
          );
        })
    );
    return;
  }

  // Google Fonts: Stale-while-revalidate
  if (FONT_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && (response.ok || response.type === 'opaque')) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  // Same-origin static assets: Cache-first (exact ?v=2 match), fallback to network + ignoreSearch
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;

        return fetch(request)
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => caches.match(request, { ignoreSearch: true }));
      })
    );
  }
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_CACHE') {
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith('orbit-'))
              .map((key) => caches.delete(key))
          )
        )
    );
  }
});

// Web Push Notifications (iOS 16.4+ PWA, Android, Desktop)
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'Spac2 Orbit';
  const options = {
    body: payload.body || 'You have a new notification.',
    icon: payload.icon || '/android-chrome-192x192.png?v=2',
    badge: '/favicon-48x48.png?v=2',
    tag: payload.tag || 'orbit-notif',
    renotify: true,
    data: {
      url: payload.url || '/#notifications',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetPath = (event.notification.data && event.notification.data.url) || '/#notifications';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
