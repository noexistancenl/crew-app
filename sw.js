// Bewaart alleen de app zelf (voor snel openen). Gegevens van GitHub worden nooit door de service worker bewaard.
const VERSIE = 'ne-crew-v17';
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
