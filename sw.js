// Offline support: app shell cached on install, data fetched fresh when online.
// Live place data is cached by the app itself (localStorage), not here.
const CACHE = 'raahi-v23';
const SHELL = ['./', 'index.html', 'assets/styles.css', 'assets/icon.svg', 'js/app.js', 'js/store.js', 'js/ui.js', 'js/links.js', 'js/engine.js', 'js/money.js', 'js/weather.js',
  'js/config.js', 'js/connectors.js', 'js/icons.js', 'js/booking.js', 'js/mapbase.js', 'js/legacy.js',
  'js/live/geo.js', 'js/live/hours.js', 'js/live/osm.js', 'js/live/wikivoyage.js', 'js/live/wiki.js', 'js/live/google.js', 'js/live/ai.js', 'js/live/build.js', 'js/live/trip.js', 'js/live/ac.js', 'js/live/partners.js', 'js/live/modes.js', 'js/live/route.js', 'js/live/where.js', 'js/fx.js', 'js/fxui.js', 'js/crave.js', 'js/phrases.js', 'js/views/doc.js', 'js/views/live.js', 'js/live/wikidata.js', 'js/live/net.js', 'js/live/food.js', 'js/live/findstops.js', 'js/tripgeo.js', 'js/custom.js', 'js/ics.js', 'js/pack.js', 'js/budget.js', 'js/essentials.js', 'js/missed.js',
  'js/views/home.js', 'js/views/trip.js', 'js/views/travel.js', 'js/views/stays.js', 'js/views/explore.js', 'js/views/settings.js', 'js/views/split.js', 'js/views/weekends.js', 'js/views/profile.js', 'js/views/about.js', 'js/views/tripmap.js', 'js/views/eat.js', 'js/views/import.js', 'js/views/pack.js',
  'data/holidays-2027.json'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
// Map tiles you have looked at and the map library stay for offline use; they have their own caches.
const TILES = 'raahi-tiles', LIBS = 'raahi-libs', KEEP = [CACHE, TILES, LIBS], MAX_TILES = 2500;
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => !KEEP.includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
let puts = 0;
async function trim() {
  const c = await caches.open(TILES), keys = await c.keys();
  if (keys.length > MAX_TILES) await Promise.all(keys.slice(0, keys.length - MAX_TILES).map(k => c.delete(k)));
}
async function cacheFirst(req, name) {
  const c = await caches.open(name);
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') { c.put(req, r.clone()); if (name === TILES && ++puts % 100 === 0) trim(); }
  return r;
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'GET' && /(^|\.)tile\.openstreetmap\.org$/.test(url.hostname)) return e.respondWith(cacheFirst(e.request, TILES).catch(() => caches.match(e.request)));
  if (e.request.method === 'GET' && (url.hostname === 'cdnjs.cloudflare.com' || url.hostname === 'fonts.gstatic.com')) return e.respondWith(cacheFirst(e.request, LIBS).catch(() => caches.match(e.request)));
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/.netlify/') || url.pathname.startsWith('/api/')) return;
  // Network first so new deploys show up; fall back to cache offline.
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
