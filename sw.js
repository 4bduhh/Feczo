// Feczo service worker: installable app shell + push notifications
const CACHE = 'feczo-shell-v18';
const SHELL = ['./', './index.html', './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/badge-96.png', './icons/android-maskable-512.png', './icons/splash-portrait.jpg', './icons/splash-landscape.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Same-origin files only. Supabase, fonts and CDNs always go straight to the network.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); return res;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});

// Push notifications: payload is JSON { title, body, url, tag }
// Makes every alert eye-catching: clean time (no seconds), brand badge, vibration, action buttons.
function fzStyle(d) {
  const t = String(d.title || 'Feczo').toLowerCase();
  const urgent = /meeting|bill|maintenance|due|payment/.test(t);
  // 11:35:00 -> 11:35
  const body = String(d.body || '').replace(/\b(\d{1,2}:\d{2}):\d{2}\b/g, '$1');
  return { title: String(d.title || 'Feczo'), body, urgent };
}

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const s = fzStyle(d);
  e.waitUntil(self.registration.showNotification(s.title, {
    body: s.body,
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',       // small status-bar / left icon (white F silhouette)
    vibrate: s.urgent ? [200, 100, 200, 100, 400] : [150, 80, 150],
    requireInteraction: s.urgent,      // stays until tapped for meetings and bills
    renotify: !!d.tag,
    timestamp: Date.now(),
    actions: [{ action: 'open', title: 'Open Feczo' }, { action: 'dismiss', title: 'Dismiss' }],
    data: { url: d.url || '/' },
    tag: d.tag || undefined
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (e.action === 'dismiss') return;
  let url = (e.notification.data && e.notification.data.url) || '/';
  if (url === '/' || url === './') url = self.registration.scope;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) return c.focus(); }
    return clients.openWindow(url);
  }));
});