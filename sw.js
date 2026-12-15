// Офлайн и мгновенный запуск: отвечаем из кэша сразу, а свежую версию тихо докачиваем в фоне
// (stale-while-revalidate). Обновление видно со следующего открытия; после изменения файлов меняйте VERSION.
const VERSION = 'chess-tutor-v15';
const ASSETS = [
  './', 'index.html', 'css/style.css', 'js/app.js', 'js/chess.js', 'js/lessons.js', 'js/puzzles.js', 'js/rating.js',
  'js/icons.js', 'js/palette.js', 'js/sound.js', 'js/engine.js', 'js/engine-worker.js', 'js/progress.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request)
      .then((res) => { if (res.ok) cache.put(e.request, res.clone()); return res; })
      .catch(() => hit);
    if (hit) { e.waitUntil(net); return hit; }
    return net;
  }));
});
