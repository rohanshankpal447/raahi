// Restaurant search: OpenStreetMap (cuisine, vegetarian, hours) with a Nominatim fallback, and
// Google Places for ratings, price and current hours when a Google key is set.
import * as osm from './osm.js';
import { getJSON, relayJSON } from './net.js';
import { parseOsm } from './hours.js';
import { tzHours } from './geo.js';
import { googleKey, isOn } from '../connectors.js';
import { kmBetween } from '../tripgeo.js';
import { craveScore } from '../crave.js';

const split = s => String(s || '').split(/[;,]/).map(x => x.trim().replace(/_/g, ' ')).filter(Boolean);
const KIND = { restaurant: 'Restaurant', cafe: 'Cafe', fast_food: 'Quick bite', food_court: 'Food court', ice_cream: 'Ice cream', bar: 'Bar', pub: 'Pub' };

export function fromOsm(e) {
  const t = e.tags;
  const vegTag = t['diet:vegetarian'] || (t['diet:vegan'] === 'only' ? 'only' : t['diet:vegan'] === 'yes' ? 'yes' : '');
  const cuisine = split(t.cuisine).slice(0, 4);
  const pureVeg = vegTag === 'only' || /\b(pure veg|shudh|vegetarian)\b/i.test(t.name) || cuisine.includes('vegetarian');
  return {
    id: 'osm:' + e.osm, name: t.name, lat: e.lat, lng: e.lng, kind: KIND[t.amenity] || 'Restaurant', cuisine,
    veg: pureVeg ? 'only' : vegTag === 'yes' ? 'yes' : vegTag === 'no' ? 'no' : '',
    hoursText: t.opening_hours || '', hours: parseOsm(t.opening_hours), rating: null, reviews: 0, price: null,
    jain: t['diet:jain'] === 'yes' || t['diet:jain'] === 'only', vegan: t['diet:vegan'] === 'yes' || t['diet:vegan'] === 'only',
    halal: /^(yes|only)$/.test(t['diet:halal'] || ''), outdoor: t.outdoor_seating === 'yes', wifi: /^(wlan|yes|wifi)$/.test(t.internet_access || ''),
    url: '', web: t.website || t['contact:website'] || '', src: 'OpenStreetMap'
  };
}

async function nominatimFood(lat, lng, radius) {
  const d = radius / 111000;
  const box = [lng - d, lat + d, lng + d, lat - d].join(',');
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=restaurant&viewbox=${box}&bounded=1&limit=40&extratags=1`;
  const j = await getJSON(url, { max: 1, tries: 1 }).catch(() => relayJSON(url));
  // Only real food places with their own name: the text search also returns roads and areas named after one.
  return j.filter(r => r.name && (!r.category || r.category === 'amenity') && /^(restaurant|cafe|fast_food|food_court|ice_cream|bar|pub)$/.test(r.type || ''))
    .map(r => fromOsm({ osm: `${r.osm_type}/${r.osm_id}`, lat: +r.lat, lng: +r.lon, tags: { name: r.name, amenity: r.type, ...(r.extratags || {}) } }));
}

// Photon's map search for food places near a point: names and kinds only, used when Overpass is busy.
async function photonFood(lat, lng) {
  const url = `https://photon.komoot.io/api/?q=restaurant&lat=${lat}&lon=${lng}&limit=50&lang=en&osm_tag=amenity:restaurant&osm_tag=amenity:cafe&osm_tag=amenity:fast_food`;
  let j;
  try { const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined }); if (!r.ok) throw new Error('photon'); j = await r.json(); }
  catch { j = await relayJSON(url); }
  return (j.features || []).filter(f => f.properties?.name).map(f => fromOsm({ osm: `${f.properties.osm_type === 'N' ? 'node' : f.properties.osm_type === 'W' ? 'way' : 'relation'}/${f.properties.osm_id}`, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], tags: { name: f.properties.name, amenity: f.properties.osm_value } }))
    .filter(r => kmBetween(r, { lat, lng }) < 5);
}

const GTYPE = { vegetarian_restaurant: 'vegetarian', vegan_restaurant: 'vegan', indian_restaurant: 'indian', chinese_restaurant: 'chinese', italian_restaurant: 'italian', pizza_restaurant: 'pizza', cafe: 'cafe', coffee_shop: 'coffee', bakery: 'bakery', seafood_restaurant: 'seafood', japanese_restaurant: 'japanese', thai_restaurant: 'thai', mexican_restaurant: 'mexican', fast_food_restaurant: 'fast food', barbecue_restaurant: 'barbecue', mediterranean_restaurant: 'mediterranean', middle_eastern_restaurant: 'middle eastern', korean_restaurant: 'korean', french_restaurant: 'french', american_restaurant: 'american', breakfast_restaurant: 'breakfast', bar: 'bar' };

async function googleFood(center, town) {
  const { textSearch } = await import('./google.js');
  const rows = await textSearch(`restaurants in ${town}`, center, 20);
  return rows.map(g => {
    const cuisine = g.types.map(t => GTYPE[t]).filter(Boolean).slice(0, 3);
    return { id: 'g:' + g.gid, name: g.name, lat: g.lat, lng: g.lng, kind: g.types.includes('cafe') ? 'Cafe' : 'Restaurant', cuisine, veg: cuisine.includes('vegetarian') || cuisine.includes('vegan') ? 'only' : '', hoursText: g.hoursText.join('; '), hours: g.hours, rating: g.rating, reviews: g.reviews, price: g.price, url: g.url, web: '', photo: g.photo, src: 'Google' };
  });
}

const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// One list from all sources: Google rows keep their rating and price and borrow cuisine and veg tags
// from the matching OpenStreetMap row (same name within 200 m).
export function merge(google, osmRows) {
  const out = [...google];
  for (const o of osmRows) {
    const g = out.find(x => x.src === 'Google' && norm(x.name) === norm(o.name) && kmBetween(x, o) < 0.2);
    if (g) { if (!g.cuisine.length) g.cuisine = o.cuisine; if (!g.veg) g.veg = o.veg; if (!g.hours) Object.assign(g, { hours: o.hours, hoursText: o.hoursText }); }
    else if (!out.some(x => norm(x.name) === norm(o.name) && kmBetween(x, o) < 0.2)) out.push(o);
  }
  return out;
}

export async function findFood(center, town, radiusKm = 3) {
  const radius = Math.round(radiusKm * 1000);
  const notes = [];
  const [g, o] = await Promise.allSettled([
    googleKey() && isOn('maps', 'googleplaces') ? googleFood(center, town) : Promise.resolve([]),
    osm.food(center.lat, center.lng, radius).then(rows => rows.map(fromOsm))
  ]);
  let osmRows = o.status === 'fulfilled' ? o.value : null;
  if (!osmRows) {
    notes.push('OpenStreetMap was busy, so the list comes from simpler map searches without cuisine or hours.');
    const [p, n] = await Promise.allSettled([photonFood(center.lat, center.lng), nominatimFood(center.lat, center.lng, radius)]);
    osmRows = merge([], [...(p.value || []), ...(n.value || [])]);
  }
  if (!osmRows.length && !(g.value || []).length) throw new Error('The map services did not answer');
  const gRows = g.status === 'fulfilled' ? g.value : [];
  if (g.status === 'rejected') notes.push('Google did not answer, so ratings and prices are missing.');
  return { rows: merge(gRows, osmRows), notes, google: gRows.length > 0 };
}

// Open at this moment, in the destination's own time. null when hours are unknown.
export function openNow(r, lng, lat, now = new Date()) {
  const h = r.hours;
  if (!h) return null;
  const local = new Date(now.getTime() + (now.getTimezoneOffset() + tzHours(lat, lng) * 60) * 60000);
  if ((h.closed || []).includes(local.getDay())) return false;
  const m = local.getHours() * 60 + local.getMinutes();
  const toM = s => { const [a, b] = s.split(':').map(Number); return a * 60 + b; };
  const spans = h.sessions || [[h.open, h.close]];
  return spans.some(([a, b]) => { const s = toM(a), e = toM(b); return e > s ? m >= s && m < e : m >= s || m < e; });
}

// Filters and order for the list. f = { cuisine, veg, price, open, rating, km, sort }; stops = the day's stops.
// How well a place suits this traveller now: diet first, then rating, closeness, open or not, and a local kitchen.
const LOCAL = /indian|regional|rajasthani|gujarati|punjabi|bengali|kerala|maharashtrian|thali|south_indian|north_indian|chaat|sweets/i;
export function foodScore(r, diet = 'any') {
  let s = 0;
  if (['vegetarian', 'jain', 'vegan'].includes(diet)) s += r.veg === 'only' ? 3 : r.veg === 'yes' ? 0.5 : 0;
  else if (diet === 'eggetarian') s += r.veg === 'only' || r.veg === 'yes' ? 1.5 : 0;
  if (diet === 'jain' && r.jain) s += 1.5;
  if (diet === 'nonveg') s += r.veg === 'only' ? -3 : /chicken|mutton|meat|kebab|kabab|biryani|mughlai|barbecue|grill|steak|seafood|fish|burger|tandoor/i.test(`${(r.cuisine || []).join(' ')} ${r.name}`) ? 1 : 0;
  if (diet === 'halal') s += r.halal ? 2.5 : 0;
  if (diet === 'vegan' && r.vegan) s += 1.5;
  if (r.rating != null) s += (r.rating - 3.8) * 2.5 + Math.min(1, Math.log10((r.reviews || 0) + 1) / 3);
  s -= (r.km || 0) * 0.8;
  if (r.open === true) s += 0.5; else if (r.open === false) s -= 2;
  if (r.cuisine?.some(c => LOCAL.test(c))) s += 0.6;
  s += r.kind === 'Restaurant' ? 0.3 : r.kind === 'Fast food' ? -0.5 : 0;
  if (r.hoursText || r.web) s += 0.2;
  // Names that are only a word like "chai" or "salon", or not in Latin script, are often stray map entries.
  if (/^(chai|tea|cafe|café|coffee|samosa|restaurant|hotel|dhaba|food|snacks|salon|kitchen)$/i.test((r.name || '').trim())) s -= 1.2;
  if (r.name && !/[a-z]/i.test(r.name)) s -= 0.8;
  return Math.round(s * 100) / 100;
}

export function filterFood(rows, f, stops, now = new Date()) {
  const withDist = rows.map(r => {
    const n = stops.length ? stops.reduce((b, s) => { const k = kmBetween(r, s); return k < b.km ? { km: k, name: s.name } : b; }, { km: Infinity, name: '' }) : { km: 0, name: '' };
    const c = craveScore(r, f.want);
    return { ...r, km: n.km, near: n.name, open: openNow(r, r.lng, r.lat, now), fit: c.s, fitWhy: c.why };
  });
  return withDist.filter(r =>
    (!f.cuisine || r.cuisine.includes(f.cuisine)) &&
    (!f.only || r.fit > 0) &&
    (!f.veg || r.veg === 'only' || (f.veg === 'yes' && r.veg === 'yes')) &&
    (!f.price || (r.price != null && r.price <= f.price)) &&
    (!f.open || r.open === true) &&
    (!f.rating || (r.rating != null && r.rating >= f.rating)) &&
    (!f.km || r.km <= f.km)
  ).sort(f.sort === 'rating' ? (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.km - b.km : f.sort === 'best' ? (a, b) => (foodScore(b, f.diet) + b.fit) - (foodScore(a, f.diet) + a.fit) || a.km - b.km : (a, b) => a.km - b.km);
}
