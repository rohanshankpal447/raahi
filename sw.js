// Offline support: app shell cached on install, data fetched fresh when online.
// Live place data is cached by the app itself (localStorage), not here.
const CACHE = 'raahi-v13';
const SHELL = ['./', 'index.html', 'assets/styles.css', 'assets/icon.svg', 'js/app.js', 'js/store.js', 'js/ui.js', 'js/links.js', 'js/engine.js', 'js/money.js', 'js/weather.js',
  'js/config.js', 'js/connectors.js', 'js/legacy.js',
  'js/live/geo.js', 'js/live/hours.js', 'js/live/osm.js', 'js/live/wikivoyage.js', 'js/live/wiki.js', 'js/live/google.js', 'js/live/ai.js', 'js/live/build.js', 'js/live/trip.js', 'js/live/ac.js', 'js/live/partners.js', 'js/live/modes.js', 'js/live/wikidata.js', 'js/live/net.js', 'js/live/food.js', 'js/live/findstops.js', 'js/tripgeo.js', 'js/custom.js', 'js/ics.js', 'js/pack.js', 'js/budget.js', 'js/essentials.js', 'js/missed.js',
  'js/views/home.js', 'js/views/trip.js', 'js/views/travel.js', 'js/views/stays.js', 'js/views/explore.js', 'js/views/settings.js', 'js/views/split.js', 'js/views/weekends.js', 'js/views/profile.js', 'js/views/about.js', 'js/views/tripmap.js', 'js/views/eat.js', 'js/views/import.js', 'js/views/pack.js',
  'data/holidays-2027.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/.netlify/') || url.pathname.startsWith('/api/')) return;
  // Network first so new deploys show up; fall back to cache offline.
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
