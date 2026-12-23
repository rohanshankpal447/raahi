// Place search (Photon, falling back to Nominatim), distances and sunrise or sunset times.
import { parseYmd } from '../ui.js';
import { relayJSON } from './net.js';

const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

// Place search. Photon first (built for type-ahead), then Open-Meteo's city search.
// Nominatim is used only for a submitted search, never per keystroke, as its usage policy asks.
// A failed source is skipped for a few minutes, then tried again (public servers recover).
const downUntil = { photon: 0, openmeteo: 0 };
const isDown = k => Date.now() < downUntil[k];
const markDown = k => { downUntil[k] = Date.now() + 3 * 60 * 1000; };
const timeout = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);
const PLACE_RANK = { city: 0, town: 0, village: 1, hamlet: 2, suburb: 2, national_park: 1, protected_area: 1, island: 1, county: 3, state_district: 3, administrative: 4, state: 5, country: 6 };
const rank = p => PLACE_RANK[p.type] ?? 2;

async function photon(text, limit, near) {
  if (isDown('photon')) throw new Error('photon down');
  try {
    const bias = near ? `&lat=${(+near.lat).toFixed(3)}&lon=${(+near.lng).toFixed(3)}&location_bias_scale=0.2` : '';
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&limit=${limit}&lang=en${bias}`, { signal: timeout(3500) });
    if (!r.ok) throw new Error('photon');
    const j = await r.json();
    return (j.features || []).map(f => {
      const p = f.properties || {}, [lng, lat] = f.geometry.coordinates;
      const region = [p.state, p.country].filter(Boolean).join(', ');
      return { name: p.name || p.city || text, label: [p.name, p.county !== p.name ? p.county : '', region].filter(Boolean).join(', '), lat, lng, region, country: p.country || '', type: p.osm_value || p.type || '' };
    });
  } catch (e) { markDown('photon'); throw e; }
}

async function openMeteo(text, limit, near) {
  if (isDown('openmeteo')) throw new Error('open-meteo down');
  let j;
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=${near ? 40 : limit + 4}&language=en&format=json`, { signal: timeout(6000) });
    if (!r.ok) throw new Error('open-meteo');
    j = await r.json();
  } catch (e) { markDown('openmeteo'); throw e; }
  return (j.results || []).map(x => {
    const fc = x.feature_code || '';
    const type = /^PCL/.test(fc) ? 'country' : fc === 'ADM1' ? 'state' : /^PPL/.test(fc) ? (x.population > 300000 || fc === 'PPLC' ? 'city' : x.population > 3000 ? 'town' : 'village') : /^ADM/.test(fc) ? 'county' : fc === 'PRK' || fc === 'RESN' ? 'national_park' : /^(MT|MTS|HLL|PK)$/.test(fc) ? 'peak' : 'town';
    const name = x.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const region = [x.admin1, x.country].filter(Boolean).join(', ');
    return { name, label: [name, x.admin2, region].filter(Boolean).join(', '), lat: x.latitude, lng: x.longitude, region, country: x.country || '', type, pop: x.population || 0 };
  }).sort((a, b) => near ? km(a, near) - km(b, near) : b.pop - a.pop).slice(0, limit);
}

async function nominatim(text, limit, near) {
  const box = near ? `&viewbox=${+near.lng - 4},${+near.lat + 4},${+near.lng + 4},${+near.lat - 4}` : '';
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=${limit}&q=${encodeURIComponent(text)}${box}`, { signal: timeout(8000) });
  if (!r.ok) throw new Error('Place search is busy, try again in a minute');
  const j = await r.json();
  return j.map(x => {
    const a = x.address || {};
    const region = [a.state, a.country].filter(Boolean).join(', ');
    return { name: x.name || text, label: x.display_name, lat: +x.lat, lng: +x.lon, region, country: a.country || '', type: x.category === 'boundary' && x.type === 'administrative' ? 'administrative' : x.type || '' };
  }).sort((a, b) => rank(a) - rank(b));
}

// near: { lat, lng } puts results around a known area first (Kaza in Spiti before Kazakhstan).
export async function searchPlaces(text, limit = 6, { typing = false, near = null } = {}) {
  text = text.trim();
  if (!text) return [];
  const nearFirst = r => near ? r.slice().sort((a, b) => km(a, near) - km(b, near)) : r;
  try { const r = await photon(text, limit, near); if (r.length && (!near || r.some(x => km(x, near) < 600))) return nearFirst(r); } catch { /* next source */ }
  try { const r = await openMeteo(text, limit, near); if (r.length || typing) return nearFirst(r); } catch { if (typing) throw new Error('Place search is busy'); }
  try { return nearFirst(await nominatim(text, limit, near)); } catch (e) {
    // Last try through Raahi's relay, for networks that cannot reach the map services directly.
    const j = await relayJSON(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&limit=${limit}&lang=en`).catch(() => null);
    if (!j?.features?.length) throw e;
    return j.features.map(f => { const p = f.properties || {}, [lng, lat] = f.geometry.coordinates; const region = [p.state, p.country].filter(Boolean).join(', '); return { name: p.name || text, label: [p.name, region].filter(Boolean).join(', '), lat, lng, region, country: p.country || '', type: p.osm_value || '' }; });
  }
}

// The Himalaya and its foothills, where roads wind: about 1.8 times the straight line at 25 km/h.
export function hilly(p) {
  if (!p || p.lat == null) return false;
  const { lat, lng } = p;
  return (lat >= 29.6 && lat <= 37 && lng >= 73 && lng <= 81.2) || (lat >= 27 && lat <= 30.6 && lng > 81.2 && lng <= 88.3) || (lat >= 26.7 && lat <= 29.5 && lng > 88.3 && lng <= 97.5);
}

export function km(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Time zone: India uses +5:30 everywhere; elsewhere approximate from longitude.
export const tzHours = (lat, lng) => (lat > 6 && lat < 37.5 && lng > 68 && lng < 97.5) ? 5.5 : Math.round(lng / 15 * 2) / 2;

// NOAA approximation; good to a few minutes.
export function sunTimes(lat, lng, ymd) {
  const d = parseYmd(ymd);
  const n = Math.round((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (n - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(dec)) - Math.tan(rad(lat)) * Math.tan(dec);
  const ha = deg(Math.acos(Math.max(-1, Math.min(1, cosH))));
  const tz = tzHours(lat, lng) * 60;
  const hm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  return { rise: hm(720 - 4 * (lng + ha) - eq + tz), set: hm(720 - 4 * (lng - ha) - eq + tz) };
}

export function sunTable(lat, lng, year = new Date().getFullYear()) {
  const rise = [], set = [];
  for (let m = 1; m <= 12; m++) { const t = sunTimes(lat, lng, `${year}-${String(m).padStart(2, '0')}-15`); rise.push(t.rise); set.push(t.set); }
  return { rise, set };
}

// A place in a link: name|lat|lng|region|type
export const toParam = p => [p.name, (+p.lat).toFixed(5), (+p.lng).toFixed(5), p.region || '', p.type || ''].map(x => String(x).replace(/\|/g, ' ')).join('|');
export function fromParam(s) {
  if (!s) return null;
  const [name, lat, lng, region, type] = s.split('|');
  return isFinite(+lat) && isFinite(+lng) && name ? { name, lat: +lat, lng: +lng, region: region || '', type: type || '', label: [name, region].filter(Boolean).join(', ') } : null;
}

// Wikipedia's own search forgives spelling and knows small temples and villages: the first articles
// with coordinates, after its "did you mean" suggestion if the words as typed find nothing.
export async function wikiFind(text) {
  const go = async q => {
    const r = await fetch(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&prop=coordinates|description&coprimary=all&list=search&srsearch=${encodeURIComponent(q)}&srlimit=1&srinfo=suggestion`, { signal: timeout(7000) });
    if (!r.ok) throw new Error('wikipedia');
    return r.json();
  };
  let j = await go(text);
  const sugg = j.query?.searchinfo?.suggestion;
  let pages = Object.values(j.query?.pages || {});
  if (!pages.some(p => p.coordinates) && sugg) { j = await go(sugg); pages = Object.values(j.query?.pages || {}); }
  return pages.filter(p => p.coordinates?.length).sort((a, b) => a.index - b.index).map(p => ({
    name: p.title.replace(/\s*\(.*\)$/, ''), label: [p.title, p.description].filter(Boolean).join(', '), lat: p.coordinates[0].lat, lng: p.coordinates[0].lon,
    region: '', country: '', type: /village|town|city|district/i.test(p.description || '') ? 'town' : 'other', via: 'Wikipedia', desc: p.description || ''
  }));
}

// Find the place a traveller means, typos and all: map search, then Wikipedia, then the AI (which also
// knows local spellings), whose answer is checked against the map. near: { lat, lng } to prefer close matches.
// Map search can put a clinic, shop or bus stop named after a place first ("SubCentre, Jageshwar Dham").
// Towns, villages, parks and sights win; amenities lose; names that match the words typed win.
const GOOD = /^(city|town|village|hamlet|locality|suburb|neighbourhood|quarter|municipality|county|district|state|region|province|island|archipelago|administrative|national_park|nature_reserve|protected_area|park|attraction|place_of_worship|temple|monument|castle|fort|ruins|archaeological_site|lake|peak|mountain|volcano|beach|valley|glacier|waterfall|viewpoint|other)$/;
const BAD = /^(clinic|hospital|doctors|dentist|pharmacy|bank|atm|school|college|university|kindergarten|office|government|shop|supermarket|restaurant|cafe|fast_food|fuel|bus_stop|platform|post_office|police|toilets|parking|house|residential|street|road|yes|company|hotel|guest_house)$/;
export function rankPlaces(list, q) {
  const want = String(q).toLowerCase().split(',')[0].split(/\s+/).filter(w => w.length > 3);
  // A whole-word match counts: "Kaza" is not "Kazakhstan". A country or state for a town's name is a miss.
  const esc = w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = String(q).toLowerCase().split(',')[0].trim();
  const whole = p => words && new RegExp(`(^|[^a-z])${esc(words.split(/\s+/)[0])}([^a-z]|$)`).test(String(p.name).toLowerCase());
  const score = p => (GOOD.test(p.type || '') ? 2 : 0) - (BAD.test(p.type || '') ? 3 : 0) + (whole(p) ? 1.5 : 0) - (/^(country|state|region|continent)$/i.test(p.type || '') && !whole(p) ? 4 : 0) + (want.some(w => String(p.name).toLowerCase().includes(w.slice(0, 5))) ? 0.5 : 0) - (/^(sub ?centre|phc|chc|po|post office|atm|school)\b/i.test(p.name) ? 3 : 0);
  return list.map((p, i) => [p, score(p) - i * 0.01]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
}

export async function findPlace(name, { near = null, region = '', ai = null, hint = null, radius = 400 } = {}) {
  const close = (list, km0) => rankPlaces(near ? list.filter(p => km(p, near) < Math.max(km0, radius)).sort((a, b) => km(a, near) - km(b, near)) : list, name);
  const q = region && !name.includes(',') ? `${name}, ${region}` : name;
  const first = await searchPlaces(q, 5, { near }).catch(() => []);
  if (first.length) { const c = close(first, 400); if (c.length || !near) return c[0] || rankPlaces(first, name)[0]; }
  const plain = q !== name ? await searchPlaces(name, 5, { near }).catch(() => []) : [];
  if (plain.length) { const c = close(plain, 400); if (c.length) return c[0]; }
  const wp = await wikiFind(q).catch(() => []);
  if (wp.length) { const c = close(wp, 400); if (c.length || !near) return { ...(c[0] || wp[0]), fixed: (c[0] || wp[0]).name }; }
  // The chat AI already guessed coordinates for this stop: check them against the map once.
  const tryAi = async p => {
    const check = await searchPlaces(`${p.name}${p.region ? ', ' + p.region : ''}`, 5).catch(() => []);
    const ok = check.find(x => km(x, p) < 30);
    return ok ? { ...ok, fixed: p.name } : { name: p.name, label: [p.name, p.region].filter(Boolean).join(', '), lat: p.lat, lng: p.lng, region: p.region || '', country: '', type: p.kind || 'other', approx: true, fixed: p.name, via: 'AI' };
  };
  if (hint?.lat != null) return tryAi({ name: hint.name || name, region: hint.region || region, lat: hint.lat, lng: hint.lng });
  if (ai) {
    const r = await ai('resolve', { name, context: region }).catch(() => null);
    const p = r?.places?.[0];
    if (p) return tryAi(p);
  }
  // Near a known area, a far-off match is a wrong match: better none than Kazakhstan for Kaza.
  if (near) return null;
  return rankPlaces([...first, ...plain], name)[0] || null;
}
