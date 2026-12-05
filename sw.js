// cache pentru folosire offline; la fiecare deschidere cu internet ia versiunea noua
const C = 'borcane-v3';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'import.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
