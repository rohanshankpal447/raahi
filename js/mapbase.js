// Base map with English labels for everyone. Uses OpenFreeMap vector tiles (free, no key) drawn by
// MapLibre inside Leaflet, with every label switched to its English or Latin-script name.
// If that cannot load within a few seconds, plain OpenStreetMap tiles are used instead.
const ML_JS = 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.min.js';
const ML_CSS = 'https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/4.7.1/maplibre-gl.min.css';
const ML_LEAFLET = 'https://cdn.jsdelivr.net/npm/@maplibre/maplibre-gl-leaflet@0.1.3/leaflet-maplibre-gl.min.js';
export const EN_LABEL = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']];
const ATTR = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; OpenMapTiles &copy; OpenStreetMap contributors';

let loading = null;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
function loadGl() {
  if (!loading) loading = (async () => {
    if (!document.querySelector(`link[href="${ML_CSS}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = ML_CSS; document.head.append(l); }
    if (!window.maplibregl) await script(ML_JS);
    if (!window.L?.maplibreGL) await script(ML_LEAFLET);
  })().catch(e => { loading = null; throw e; });
  return loading;
}

// Switch every text label in a MapLibre style to English.
export function englishLabels(m) {
  // Only layers that show a name; road shields show a route number and keep it.
  (m.getStyle()?.layers || []).forEach(l => { if (l.type === 'symbol' && l.layout?.['text-field'] && JSON.stringify(l.layout['text-field']).includes('name')) { try { m.setLayoutProperty(l.id, 'text-field', EN_LABEL); } catch { /* layer without text */ } } });
}

export function addBase(map, { maxZoom = 19 } = {}) {
  if (!window.L || !map) return;
  let done = false;
  const raster = () => { if (done) return; done = true; L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom, attribution: '&copy; OpenStreetMap contributors', crossOrigin: true }).addTo(map); };
  const timer = setTimeout(raster, 6000);
  loadGl().then(() => {
    if (done || !map.getContainer()?.isConnected) return;
    const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const gl = L.maplibreGL({ style: `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'positron'}`, attribution: ATTR, maxZoom }).addTo(map);
    const m = gl.getMaplibreMap();
    m.once('load', () => { done = true; clearTimeout(timer); englishLabels(m); });
    m.once('error', () => { if (!done) { map.removeLayer(gl); clearTimeout(timer); raster(); } });
  }).catch(() => { clearTimeout(timer); raster(); });
}
