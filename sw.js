// Offline support: app shell cached on install, data fetched fresh when online.
const CACHE = 'raahi-v4';
const SHELL = ['./', 'index.html', 'assets/styles.css', 'assets/icon.svg', 'js/app.js', 'js/store.js', 'js/ui.js', 'js/links.js', 'js/engine.js', 'js/packs.js', 'js/money.js', 'js/weather.js',
  'js/views/home.js', 'js/views/trip.js', 'js/views/travel.js', 'js/views/stays.js', 'js/views/split.js', 'js/views/weekends.js', 'js/views/profile.js', 'js/views/about.js',
  'data/packs/index.json', 'data/packs/hadoti.json', 'data/packs/hampi.json', 'data/packs/kutch.json', 'data/holidays-2027.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Network first so new deploys show up; fall back to cache offline.
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
