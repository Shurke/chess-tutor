// Офлайн и мгновенный запуск: отвечаем из кэша сразу, а свежую версию тихо докачиваем в фоне
// (stale-while-revalidate). Обновление видно со следующего открытия; после изменения файлов меняйте VERSION.
const VERSION = 'chess-tutor-v25';
const ASSETS = [
  './', 'index.html', 'css/style.css', 'js/app.js', 'js/chess.js', 'js/lessons.js', 'js/puzzles.js', 'js/rating.js',
  'js/icons.js', 'js/palette.js', 'js/sound.js', 'js/engine.js', 'js/engine-worker.js', 'js/progress.js', 'js/tablebase.js',
  'js/ai.js', 'js/review.js', 'js/drills.js', 'js/arcade.js', 'js/sprint-puzzles.js', 'js/openings.js', 'js/openings-ui.js', 'js/fx.js', 'js/coach.js', 'js/coach-ui.js', 'js/explain.js',
  'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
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
    // мимо HTTP-кэша браузера (no-cache = сверка по ETag), иначе можно надолго закэшировать смесь старых и новых модулей
    const net = fetch(e.request, e.request.mode === 'navigate' ? undefined : { cache: 'no-cache' })
      .then((res) => { if (res.ok && res.type === 'basic') cache.put(e.request, res.clone()); return res; })
      .catch(() => hit);
    if (hit) { e.waitUntil(net); return hit; }
    // Нет в кэше и нет сети: страницу открываем из кэша главной (любой адрес приложения — это index.html),
    // а для прочего отдаём честную ошибку 504, а не «сломанный» ответ.
    const res = await net;
    if (res) return res;
    if (e.request.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
    return new Response('', { status: 504, statusText: 'Offline' });
  }));
});
