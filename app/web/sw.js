import { initializeApp } from '@firebase/app';
import { getMessaging, onBackgroundMessage } from '@firebase/messaging/sw';

const scope = new URL(self.registration.scope);
const cachePrefix = `asec-shell:${scope.pathname}:`;
const cacheName = cachePrefix + __ASEC_VERSION__;
const shell = new URL(__ASEC_SHELL__, scope).href;
const files = new Set(__ASEC_ASSETS__.map((file) => new URL(file, scope).href));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll([shell, ...files])));
});
self.addEventListener('message', (event) => {
  if (event.data === 'activate') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const relative = url.pathname.slice(scope.pathname.length);
  if (files.has(url.href)) {
    event.respondWith(caches.open(cacheName).then(async (cache) => (await cache.match(url.href)) ?? fetch(request)));
  } else if (request.mode === 'navigate' && !relative.startsWith('auth/') && !relative.includes('.')) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return (await cache.match(shell)) ?? Response.error();
    }));
  }
});

function notificationPath(raw) {
  return typeof raw === 'string' &&
    /^\/(?:tasks\/[1-9]\d*|approvals\/[1-9]\d*|coordination\/escalations\/[1-9]\d*|festival-tasks\/(?:assigned-by-me|assigned-to-me)\/[1-9]\d*|team|settings|inbox)$/.test(raw)
    ? raw.slice(1) : 'inbox';
}

self.addEventListener('notificationclick', (event) => {
  if (event.notification.data?.asec !== true) return;
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL(notificationPath(event.notification.data.deepLink), scope).href;
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const current = clients.find((client) => client.url.startsWith(scope.href));
    if (current) {
      const navigated = await current.navigate(target);
      if (navigated) return navigated.focus();
    }
    return self.clients.openWindow(target);
  })());
});

try {
  importScripts(new URL('push-config.js', scope).href);
  if (self.ASEC_FIREBASE) {
    const messaging = getMessaging(initializeApp(self.ASEC_FIREBASE));
    onBackgroundMessage(messaging, async ({ data }) => {
      if (!data) return;
      const response = await fetch(new URL('../me', scope), { cache: 'no-store' }).catch(() => null);
      if (!response?.ok || response.headers.get('X-ASEC-Session') !== data.session_binding) return;
      await self.registration.showNotification('ASEC update', {
        body: 'Open ASEC to view your update.',
        icon: new URL('icon-192.png', scope).href,
        tag: `asec-${data.notification_id}`,
        data: { asec: true, deepLink: data.deep_link },
      });
    });
  }
} catch {
  // The static shell and Inbox remain available without browser push.
}
