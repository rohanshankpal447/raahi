// Offline support: a small app shell cached on install, every other file cached when first used.
// Live place data is cached by the app itself (localStorage), not here.
const CACHE = 'raahi-v173';
// Only what the home page needs. Every other file is cached the first time it is used (see fetch below).
const SHELL = ['./', 'index.html', 'assets/styles.css', 'assets/icon.svg', 'manifest.webmanifest', 'js/app.js', 'js/custom.js', 'js/fx.js', 'js/icons.js', 'js/live/ac.js', 'js/live/geo.js', 'js/live/net.js', 'js/store.js', 'js/tripgeo.js', 'js/ui.js', 'js/views/home.js', 'assets/fonts/instrument-serif-400.woff2'];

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
