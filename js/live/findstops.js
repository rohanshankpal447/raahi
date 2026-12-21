// Find each stop of a pasted itinerary on the map: the town first, then each place near that town.
// Sources, cheapest and most reliable first: Google Places when a key is set, OpenStreetMap by name
// (one request per day), Wikipedia's coordinates, Photon, then Nominatim at its one-a-second pace.
// A stop that cannot be found sits near the town centre, marked approximate, ready to be dragged.
import { searchPlaces } from './geo.js';
import { getJSON } from './net.js';
import * as osm from './osm.js';
import { googleKey, isOn } from '../connectors.js';
import { kmBetween } from '../tripgeo.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const timeout = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);
const down = { photon: 0, nominatim: 0 };
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(the|of|ji|ki|ka|ke)\b/g, ' ').replace(/\s+/g, ' ').trim();

// How well a found name matches what the traveller wrote: 1 for the same words, less for partial.
export function nameScore(want, got) {
  const a = norm(want), b = norm(got);
  if (!a || !b) return 0;
  if (/^[A-Z]{2,5}$/.test(String(want).trim()) && b.split(' ').map(w => w[0]).join('') === a) return 0.75;
  if (a === b) return 1;
  if (b.includes(a) || a.includes(b)) return 0.85;
  const wa = a.split(' '), wb = new Set(b.split(' '));
  const hit = wa.filter(w => wb.has(w)).length;
  return hit / Math.max(wa.length, 1) * 0.8;
}

let lastNom = 0;
async function nominatim(q, box) {
  if (Date.now() < down.nominatim) return [];
  const wait = 1100 - (Date.now() - lastNom); if (wait > 0) await sleep(wait);
  lastNom = Date.now();
  const vb = box ? `&viewbox=${box.join(',')}&bounded=1` : '';
  try { return await getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&q=${encodeURIComponent(q)}${vb}`, { max: 1, tries: 1, timeout: 8000 }); }
  catch { down.nominatim = Date.now() + 3 * 60e3; return []; }
}

async function photonNear(q, near) {
  if (Date.now() < down.photon) return [];
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${near.lat}&lon=${near.lng}&limit=5&lang=en`, { signal: timeout(4000) });
    if (!r.ok) throw new Error('photon');
    const j = await r.json();
    return (j.features || []).map(f => ({ lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], name: f.properties?.name || '' }));
  } catch { down.photon = Date.now() + 3 * 60e3; return []; }
}

async function wikipedia(q, near) {
  try {
    const j = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=search&gsrlimit=5&gsrsearch=${encodeURIComponent(q)}&prop=coordinates`, { max: 2, tries: 1, timeout: 8000 });
    return (j.query?.pages || []).filter(p => p.coordinates?.[0]).map(p => ({ lat: p.coordinates[0].lat, lng: p.coordinates[0].lon, name: p.title.replace(/,.*$/, '').replace(/\s*\(.*\)$/, '') }))
      .filter(h => !near || kmBetween(h, near) < 60);
  } catch { return []; }
}

async function google(q, near) {
  if (!googleKey() || !isOn('maps', 'googleplaces')) return [];
  try { const { textSearch } = await import('./google.js'); return (await textSearch(q, near, 3)).map(g => ({ lat: g.lat, lng: g.lng, name: g.name, url: g.url })); }
  catch { return []; }
}

const best = (name, hits, near, min = 0.35) => hits
  .map(h => ({ ...h, raw: nameScore(name, h.name), far: near ? kmBetween(h, near) : 0 }))
  .filter(h => h.raw >= min && h.far < 60)
  .sort((a, b) => (b.raw - Math.min(0.3, b.far / 200)) - (a.raw - Math.min(0.3, a.far / 200)))[0] || null;

export async function locate(name, town) {
  const near = town?.lat != null ? town : null;
  const q = town?.name ? `${name} ${town.name}` : name;
  for (const src of [() => google(q, near), () => near ? photonNear(name, near) : Promise.resolve([]), () => wikipedia(q, near)]) {
    const h = best(name, await src(), near);
    if (h) return { lat: h.lat, lng: h.lng, found: h.name, url: h.url };
  }
  const d = 0.5;
  const j = await nominatim(near ? name : q, near ? [near.lng - d, near.lat + d, near.lng + d, near.lat - d] : null);
  const h = best(name, j.map(x => ({ lat: +x.lat, lng: +x.lon, name: x.name || x.display_name || '' })), near, 0.3);
  return h ? { lat: h.lat, lng: h.lng, found: h.name } : null;
}

// Fills lat and lng on each day (its town) and each stop. Reports progress through onStep.
export async function findStops(trip, onStep = () => {}) {
  const towns = {};
  const total = trip.custom.days.reduce((s, d) => s + d.stops.length, 0);
  let done = 0, missed = 0;
  for (const d of trip.custom.days) {
    if (d.town && !(d.town in towns)) {
      onStep(`Finding ${d.town}`);
      const r = await searchPlaces(d.town, 1).catch(() => []);
      towns[d.town] = r[0] ? { name: r[0].name, lat: r[0].lat, lng: r[0].lng, region: r[0].region } : null;
    }
    const t = towns[d.town] || null;
    if (t) Object.assign(d, { lat: t.lat, lng: t.lng, region: t.region });
    // One OpenStreetMap request finds most of the day's places by name.
    let mapped = [];
    const todo = d.stops.filter(s => s.lat == null);
    if (t && todo.length) {
      onStep(`Looking up ${d.town || 'the day'} on OpenStreetMap`);
      mapped = await osm.named(t.lat, t.lng, todo.map(s => s.name)).catch(() => []);
    }
    for (const s of d.stops) {
      done++;
      if (s.lat != null) continue;
      onStep(`Finding ${s.name} (${done} of ${total})`);
      const m = best(s.name, mapped.map(e => ({ lat: e.lat, lng: e.lng, name: e.tags.name })), t, 0.6);
      const hit = m ? { lat: m.lat, lng: m.lng, found: m.name } : await locate(s.name, t ? { ...t, name: d.town } : null);
      if (hit) Object.assign(s, { lat: hit.lat, lng: hit.lng, approx: false, found: hit.found, url: hit.url || s.url });
      else if (t) { const k = d.stops.indexOf(s); Object.assign(s, { lat: t.lat + 0.004 * Math.cos(k), lng: t.lng + 0.004 * Math.sin(k), approx: true }); missed++; }
      else missed++;
    }
  }
  // A day without a town borrows the first located stop, so the map still centres on it.
  trip.custom.days.forEach(d => { if (d.lat == null) { const s = d.stops.find(x => x.lat != null && !x.approx); if (s) Object.assign(d, { lat: s.lat, lng: s.lng }); } });
  trip.custom.india = trip.custom.days.some(d => /india/i.test(d.region || '')) || !trip.custom.days.some(d => d.region);
  return { missed };
}
