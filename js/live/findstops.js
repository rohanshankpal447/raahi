// Find each stop of a pasted itinerary on the map: the town first, then each place near that town.
// Photon (biased to the town) first, then a bounded Nominatim search at its polite one-a-second pace.
// A stop that cannot be found sits at the town centre, marked approximate, ready to be dragged.
import { searchPlaces } from './geo.js';
import { getJSON } from './net.js';
import { kmBetween } from '../tripgeo.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
let lastNom = 0;
async function nominatim(q, box) {
  const wait = 1100 - (Date.now() - lastNom); if (wait > 0) await sleep(wait);
  lastNom = Date.now();
  const vb = box ? `&viewbox=${box.join(',')}&bounded=1` : '';
  return getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&q=${encodeURIComponent(q)}${vb}`, { max: 1, tries: 2 });
}

async function photonNear(q, near) {
  const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${near.lat}&lon=${near.lng}&limit=5&lang=en`, { signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined });
  if (!r.ok) throw new Error('photon');
  const j = await r.json();
  return (j.features || []).map(f => ({ lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], name: f.properties?.name || q }));
}

export async function locate(name, town) {
  if (town?.lat != null) {
    try {
      const hits = (await photonNear(name, town)).filter(h => kmBetween(h, town) < 60).sort((a, b) => kmBetween(a, town) - kmBetween(b, town));
      if (hits.length) return { lat: hits[0].lat, lng: hits[0].lng, found: hits[0].name };
    } catch { /* try Nominatim */ }
    try {
      const d = 0.5, box = [town.lng - d, town.lat + d, town.lng + d, town.lat - d];
      const j = await nominatim(name, box);
      if (j.length) return { lat: +j[0].lat, lng: +j[0].lon, found: j[0].name || name };
    } catch { /* fall through */ }
  }
  try {
    const j = await nominatim(town?.name ? `${name}, ${town.name}` : name);
    if (j.length && (!town || kmBetween({ lat: +j[0].lat, lng: +j[0].lon }, town) < 150)) return { lat: +j[0].lat, lng: +j[0].lon, found: j[0].name || name };
  } catch { /* not found */ }
  return null;
}

// Fills lat and lng on each day (its town) and each stop. Reports progress through onStep.
export async function findStops(trip, onStep = () => {}) {
  const towns = {};
  const total = trip.custom.days.reduce((s, d) => s + d.stops.length, 0);
  let done = 0, missed = 0;
  for (const d of trip.custom.days) {
    if (d.town && !towns[d.town]) {
      onStep(`Finding ${d.town}`);
      const r = await searchPlaces(d.town, 1).catch(() => []);
      towns[d.town] = r[0] ? { name: r[0].name, lat: r[0].lat, lng: r[0].lng, region: r[0].region } : null;
    }
    const t = towns[d.town] || null;
    if (t) Object.assign(d, { lat: t.lat, lng: t.lng, region: t.region });
    for (const s of d.stops) {
      done++;
      if (s.lat != null) continue;
      onStep(`Finding ${s.name} (${done} of ${total})`);
      const hit = await locate(s.name, t ? { ...t, name: d.town } : null);
      if (hit) Object.assign(s, { lat: hit.lat, lng: hit.lng, approx: false, found: hit.found });
      else if (t) { const k = d.stops.indexOf(s); Object.assign(s, { lat: t.lat + 0.004 * Math.cos(k), lng: t.lng + 0.004 * Math.sin(k), approx: true }); missed++; }
      else missed++;
    }
  }
  // A day without a town borrows the first located stop, so the map still centres on it.
  trip.custom.days.forEach(d => { if (d.lat == null) { const s = d.stops.find(x => x.lat != null); if (s) Object.assign(d, { lat: s.lat, lng: s.lng }); } });
  trip.custom.india = trip.custom.days.some(d => /india/i.test(d.region || '')) || !trip.custom.days.some(d => d.region);
  return { missed };
}
