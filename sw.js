/* sw.js — tiny service worker, used only to show system notifications (works on Android too).
   FLAT LAYOUT: must stay next to index.html so its scope covers the whole site. No caching on purpose. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  let url = self.registration.scope;
  try { const u = new URL((e.notification.data && e.notification.data.url) || '', self.registration.scope); if (u.origin === self.location.origin) url = u.href; } catch (_) {}
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { if ('navigate' in c) c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
