// Bewaart alleen de app zelf (voor snel openen). Gegevens van GitHub worden nooit door de service worker bewaard.
const VERSIE = 'ne-crew-v25';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png', 'logo.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSIE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSIE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Eerst het netwerk (dan heb je altijd de nieuwste app), anders de bewaarde versie.
  e.respondWith(
    fetch(e.request).then((res) => {
      const kopie = res.clone();
      caches.open(VERSIE).then((c) => c.put(e.request, kopie));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});

// Meldingen: laat zien wat de GitHub-automatisering stuurt, en open de app op de goede plek bij een tik.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'No Existance', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png', data: { url: d.url || './' }, tag: d.tag,
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const doel = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((c) => c.url.startsWith(self.registration.scope));
    if (w) { w.navigate(doel).catch(() => {}); return w.focus(); }
    return self.clients.openWindow(doel);
  }));
});
