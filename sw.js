// Garde l'application disponible hors connexion (réseau d'abord, cache en secours)
const CACHE = 'pm-v5';
const LEAFLET = ['https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'];
const FILES = ['./', 'index.html', 'styles.css', 'config.js', 'weather.js', 'ui.js', 'main.js', 'sunmap.js', 'releve.js', 'extras.js', 'nav.js', 'accueil.jpg', 'fiabilite.js', 'manifest.webmanifest', ...LEAFLET];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(FILES.map(f => c.add(f)))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('pm-') && n !== CACHE).map(n => caches.delete(n)))));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !LEAFLET.includes(url.href))) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
