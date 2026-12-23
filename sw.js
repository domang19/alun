// Service worker Alun: simpan file aplikasi supaya jalan tanpa internet.
// Lagu ada di IndexedDB, jadi tidak lewat sini.
const VERSION = 'alun-v1.3.0';
const FILES = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './js/app.js', './js/db.js', './js/library.js', './js/player.js', './js/queue.js', './js/tags.js', './js/lrc.js', './js/stats.js', './js/catalog.js', './js/ui.js',
  './icons/icon.svg', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Saat online: ambil versi terbaru (maks. 3 detik) lalu simpan. Saat offline atau lambat: pakai simpanan.
self.addEventListener('fetch', e => {
  const req = e.request;
  const u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin || req.headers.has('range') || u.pathname.includes('/samples/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await cache.match('./index.html') : null);
    const net = fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    });
    net.catch(() => { });
    if (!cached) return net.catch(() => Response.error());
    const timeout = new Promise(r => setTimeout(() => r(null), 3000));
    try {
      const res = await Promise.race([net, timeout]);
      return res && res.ok ? res : cached;
    } catch (err) {
      return cached;
    }
  })());
});
