// Road routes between stops, so the map traces the roads you will actually take.
// Uses the free OSRM routing servers that openstreetmap.org itself uses (FOSSGIS), with the
// OSRM project's demo server as a fallback. One request per day, cached on the device.
import { getJSON } from './net.js';

const KEY = 'raahi.routes', TTL = 30 * 864e5, MAX = 80;
const SERVERS = [
  c => `https://routing.openstreetmap.de/routed-car/route/v1/driving/${c}?overview=full&geometries=geojson&steps=false`,
  c => `https://router.project-osrm.org/route/v1/driving/${c}?overview=full&geometries=geojson&steps=false`
];
const coordKey = pts => pts.map(p => `${(+p.lng).toFixed(5)},${(+p.lat).toFixed(5)}`).join(';');

function cacheGet(k) { try { const c = JSON.parse(localStorage.getItem(KEY) || '{}')[k]; return c && Date.now() - c.t < TTL ? c.v : null; } catch { return null; } }
function cachePut(k, v) {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || '{}'); c[k] = { t: Date.now(), v };
    Object.keys(c).sort((a, b) => c[b].t - c[a].t).slice(MAX).forEach(x => delete c[x]);
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch { /* storage full: carry on without caching */ }
}

const d2 = (a, b) => (a[0] - b[0]) ** 2 + ((a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180)) ** 2;
// Cut the day's single road line into one piece per leg, at the points nearest each stop.
export function splitLine(line, stops) {
  const cuts = [0];
  let from = 0;
  for (let i = 1; i < stops.length - 1; i++) {
    const p = [stops[i].lat, stops[i].lng];
    let best = from, bd = Infinity;
    for (let j = from; j < line.length; j++) { const d = d2(line[j], p); if (d < bd) { bd = d; best = j; } }
    cuts.push(best); from = best;
  }
  cuts.push(line.length - 1);
  const segs = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const seg = line.slice(cuts[i], cuts[i + 1] + 1);
    segs.push(seg.length > 1 ? seg : [[stops[i].lat, stops[i].lng], [stops[i + 1].lat, stops[i + 1].lng]]);
  }
  return segs;
}

// stops: [{ lat, lng }, ...] (2 to 25). Returns [{ km, min, line: [[lat, lng], ...] }] per leg, or null.
export async function roadRoute(stops) {
  if (!stops || stops.length < 2 || stops.length > 25 || stops.some(s => s.lat == null)) return null;
  const c = coordKey(stops);
  const hit = cacheGet(c);
  if (hit) return hit;
  for (const url of SERVERS) {
    try {
      const j = await getJSON(url(c), { max: 1, timeout: 12000, tries: 2 });
      const r = j.routes?.[0];
      if (j.code !== 'Ok' || !r?.geometry?.coordinates?.length) continue;
      const line = r.geometry.coordinates.map(([x, y]) => [+y.toFixed(5), +x.toFixed(5)]);
      const segs = splitLine(line, stops);
      const out = r.legs.map((l, i) => ({ km: Math.round(l.distance / 100) / 10, min: Math.round(l.duration / 60), line: segs[i] }));
      cachePut(c, out);
      return out;
    } catch { /* try the next server */ }
  }
  return null;
}

// Bearing in degrees from a to b, for arrows along a road.
export const bearing = (a, b) => {
  const r = d => d * Math.PI / 180, y = Math.sin(r(b[1] - a[1])) * Math.cos(r(b[0])), x = Math.cos(r(a[0])) * Math.sin(r(b[0])) - Math.sin(r(a[0])) * Math.cos(r(b[0])) * Math.cos(r(b[1] - a[1]));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
};

// A walking route between two nearby stops, for when the road for cars goes the long way round
// (a hilltop fort reached by steps, a lake promenade). FOSSGIS foot profile only. Returns { km, min, line } or null.
export async function footRoute(a, b) {
  if (a?.lat == null || b?.lat == null) return null;
  const c = coordKey([a, b]), k = 'foot:' + c;
  const hit = cacheGet(k);
  if (hit) return hit;
  try {
    const j = await getJSON(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${c}?overview=full&geometries=geojson&steps=false`, { max: 1, timeout: 10000, tries: 1 });
    const r = j.routes?.[0];
    if (j.code !== 'Ok' || !r?.geometry?.coordinates?.length) return null;
    const km = Math.round(r.distance / 100) / 10;
    const out = { km, min: Math.max(3, Math.round(km / 4.5 * 60)), line: r.geometry.coordinates.map(([x, y]) => [+y.toFixed(5), +x.toFixed(5)]) };
    cachePut(k, out);
    return out;
  } catch { return null; }
}
