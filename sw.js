// Offline support: try the network so updates arrive, fall back to the saved copy.
const CACHE = 'glasses-hub-v4';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/store.js', 'js/ui.js', 'js/icons.js', 'js/embeds.js', 'js/browse.js', 'js/media.js', 'js/work.js', 'js/weather.js', 'js/glasses.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('glasses-hub-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    });
    if (!saved) return fresh;
    // On a weak connection, don't wait more than 3 seconds.
    return Promise.race([fresh, new Promise((_, no) => setTimeout(no, 3000))]).then((r) => (r.ok ? r : saved), () => saved);
  })());
});
