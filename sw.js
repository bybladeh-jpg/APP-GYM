/* Service worker: la app funciona sin conexión.
   Estrategia: archivos de la app desde caché y actualización en segundo plano.
   Al cambiar la app, sube el número de VERSION para que los móviles la actualicen. */
const VERSION = 'entreno-v1.0.0';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/styles.css',
  './js/main.js', './js/app.js', './js/util.js', './js/icons.js', './js/catalog.js', './js/seed.js', './js/model.js',
  './js/storage.js', './js/store.js', './js/backup.js', './js/ui.js', './js/rest.js',
  './js/views/common.js', './js/views/home.js', './js/views/workout.js', './js/views/progress.js', './js/views/plan.js', './js/views/settings.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req).then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (cached) { network.catch(() => {}); return cached; }
      const res = await network;
      return res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
    }));
});
