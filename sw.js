/**
 * Spac2 Orbit — PWA Service Worker (Aggressive No-Cache + Web Push, v139)
 * Deletes all caches on activation and forces fresh network fetches for app shell assets.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (
    request.mode === 'navigate' ||
    /\.(html|css|js|json)(\?.*)?$/i.test(url.pathname) ||
    url.pathname === '/'
  ) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() => fetch(request))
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
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
    );
    return;
  }

  if (data.type === 'DISMISS_NOTIFICATIONS') {
    const tags = Array.isArray(data.tags) ? data.tags.map((t) => String(t).toLowerCase()) : [];
    const urlPrefixes = Array.isArray(data.urlPrefixes) ? data.urlPrefixes.map((u) => String(u).toLowerCase()) : [];
    const excludeChat = Boolean(data.excludeChat);
    const dismissAll = Boolean(data.all);

    event.waitUntil(
      self.registration.getNotifications().then((notifications) => {
        for (const notif of notifications) {
          const nTag = String(notif.tag || '').toLowerCase();
          const nUrl = String((notif.data && notif.data.url) || '').toLowerCase();

          if (dismissAll) {
            notif.close();
            continue;
          }
          if (excludeChat) {
            if (!nTag.startsWith('chat-') && !nUrl.includes('/#chat/')) {
              notif.close();
            }
            continue;
          }
          const matchedTag = tags.length > 0 && tags.some((t) => nTag === t);
          const matchedUrl = urlPrefixes.length > 0 && urlPrefixes.some((p) => nUrl.startsWith(p));
          if (matchedTag || matchedUrl) {
            notif.close();
          }
        }
      })
    );
  }
});

// Web Push Notifications (iOS 16.4+ PWA, Android, Desktop)
self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = parsed && typeof parsed === 'object' ? parsed : { body: String(parsed || '') };
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = (typeof payload.title === 'string' && payload.title.trim()) || 'Spac2 Orbit';
  const bodyText = (typeof payload.body === 'string' && payload.body.trim()) || 'You have a new notification.';
  const rawIcon = typeof payload.icon === 'string' ? payload.icon.trim() : '';
  const icon =
    rawIcon && !/\.svg(?:$|\?)/i.test(rawIcon)
      ? rawIcon
      : '/android-chrome-192x192.png?v=7';
  const options = {
    body: bodyText,
    icon,
    badge: '/badge-monochrome.png?v=22',
    tag: payload.tag || 'orbit-notif',
    renotify: true,
    data: {
      url: payload.url || '/#notifications',
      tag: payload.tag || 'orbit-notif',
    },
  };

  event.waitUntil(
    Promise.all([
      self.registration
        .showNotification(title, options)
        .catch(() =>
          self.registration.showNotification(title, {
            body: bodyText,
            data: options.data,
          })
        ),
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((clients) => {
          clients.forEach((client) => client.postMessage({ type: 'REALTIME_SYNC', payload }));
        })
        .catch(() => {}),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawPath = (event.notification.data && event.notification.data.url) || '/#notifications';
  let targetUrl = `${self.location.origin}/#notifications`;
  try {
    const parsed = new URL(String(rawPath), self.location.origin);
    if (parsed.origin === self.location.origin) {
      targetUrl = parsed.href;
    }
  } catch {
    // Fallback to default notifications route
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus().catch(() => null);
          try {
            client.postMessage({ type: 'OPEN_NOTIFICATION_URL', url: targetUrl });
            return client;
          } catch {
            if ('navigate' in client) {
              return client.navigate(targetUrl).catch(() => client);
            }
            return client;
          }
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
