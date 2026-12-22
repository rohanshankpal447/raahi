// Food and stay picks for each day of a plan: a few names, fitted to diet, budget, group and region.
// Restaurants and stays come from the map (OpenStreetMap, Google with a key) and, for places the map
// knows little about, from the AI local guide. The trip brief adds what to look for ("Indian", "pure veg")
// and local chains (Zostel in India, other hostel chains abroad).
import { findFood, foodScore } from './food.js';
import { buildStays } from './build.js';
import { km } from './geo.js';
import * as C from '../connectors.js';

const foodCache = new Map(), stayCache = new Map();
const lc = s => String(s || '').toLowerCase();

async function foodNear(town) {
  if (!foodCache.has(town.id)) foodCache.set(town.id, findFood({ lat: town.lat, lng: town.lng }, town.name, 3).then(r => r.rows).catch(() => []));
  return foodCache.get(town.id);
}
async function staysIn(town) {
  if (!stayCache.has(town.id)) stayCache.set(town.id, buildStays(town).catch(() => []));
  return stayCache.get(town.id);
}

const VEG_DIETS = ['vegetarian', 'jain', 'vegan', 'eggetarian'];
// Up to n restaurants for a meal near a town, best first, with the reasons.
export async function mealPicks({ town, diet = 'any', budget = 'mid', lookFor = [], guide = null, skip = 0, n = 3 }) {
  const rows = (await foodNear(town)).map(r => ({ ...r, km: km(r, town) }));
  (guide?.eat || []).forEach(e => {
    if (rows.some(r => lc(r.name) === lc(e.name))) { const r = rows.find(x => lc(x.name) === lc(e.name)); r.ai = e; return; }
    rows.push({ name: e.name, lat: e.lat ?? town.lat, lng: e.lng ?? town.lng, km: e.lat != null ? km(e, town) : 0.5, kind: e.kind || 'Restaurant', cuisine: [e.known_for].filter(Boolean), veg: e.veg ? 'only' : '', ai: e, priceBand: e.price });
  });
  const want = lookFor.map(lc).filter(w => w.length > 2);
  const scored = rows.filter(r => r.name && r.km < 6).map(r => {
    let s = foodScore(r, diet);
    const text = lc(`${r.name} ${(r.cuisine || []).join(' ')} ${r.ai?.known_for || ''}`);
    const hits = want.filter(w => text.includes(w.replace(/^pure /, '')));
    s += hits.length * 1.5;
    if (r.ai) s += 1.2;
    if (r.priceBand && budget !== 'mid') s += r.priceBand === budget ? 0.8 : -0.6;
    if (VEG_DIETS.includes(diet) && r.veg === 'no') s -= 4;
    return { r, s, hits };
  }).sort((a, b) => b.s - a.s);
  const out = [], seen = new Set();
  for (const x of [...scored.slice(skip), ...scored.slice(0, skip)]) {
    const k = lc(x.r.name).replace(/[^a-z]/g, '');
    if (seen.has(k)) continue; seen.add(k);
    out.push({
      name: x.r.name, matched: x.hits.length > 0, url: x.r.url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${x.r.name}, ${town.name}`)}`,
      tag: x.r.veg === 'only' ? 'Pure veg' : (x.r.cuisine || [])[0]?.replace(/_/g, ' ') || x.r.kind || '',
      why: [x.hits.length ? `Matches what you look for: ${x.hits.join(', ')}` : '', x.r.veg === 'only' && VEG_DIETS.includes(diet) ? 'Pure vegetarian kitchen' : '', x.r.ai ? `AI local guide: ${x.r.ai.known_for || 'well liked locally'}` : '', x.r.rating ? `${x.r.rating} on Google` : '', `${x.r.km < 1 ? `${Math.round(x.r.km * 1000)} m` : `${x.r.km.toFixed(1)} km`} from the centre`].filter(Boolean)
    });
    if (out.length >= n) break;
  }
  return out;
}

// Stay types by budget, from cheapest; the first matching type ranks first.
const STAY_FIT = {
  low: /hostel|guest ?house|homestay|dharamshala|ashram|camp|rest house|lodge/,
  mid: /hotel|guest ?house|homestay|resort|rest house/,
  high: /resort|palace|heritage|hotel|villa/
};
const BAND_FIT = { low: ['budget'], mid: ['mid', 'upper'], high: ['upper', 'luxury'] };
export async function stayPicks({ town, budget = 'mid', travellers = 2, kids = false, chains = [], guide = null, n = 3 }) {
  const rows = (await staysIn(town)).map(s => ({ ...s }));
  (guide?.stay || []).forEach(e => {
    const m = rows.find(x => lc(x.name) === lc(e.name));
    if (m) { m.ai = e; return; }
    rows.push({ name: e.name, lat: e.lat ?? town.lat, lng: e.lng ?? town.lng, type: e.kind || 'stay', band: { low: 'budget', mid: 'mid', high: 'upper' }[e.price] || 'mid', ai: e, dist: e.lat != null ? Math.round(km(e, town) * 10) / 10 : null });
  });
  const chainWords = chains.map(c => lc(c.name).split(/\s+/)[0]).filter(w => w.length > 3);
  const scored = rows.filter(r => r.name && (r.dist == null || r.dist < 25)).map(r => {
    let s = 0;
    const t = lc(`${r.type} ${r.name}`);
    if (STAY_FIT[budget]?.test(t)) s += 1.5;
    if (BAND_FIT[budget]?.includes(r.band)) s += 1.2;
    if (budget === 'low' && travellers <= 2 && /hostel/.test(t)) s += 0.8;
    if (kids && /hostel/.test(t)) s -= 2;
    if (chainWords.some(w => t.includes(w))) s += 2;
    if (r.ai) s += 1;
    if (r.rating) s += (r.rating - 3.8) * 1.5;
    if (r.dist != null) s -= Math.min(2, r.dist * 0.3);
    return { r, s };
  }).sort((a, b) => b.s - a.s);
  return scored.slice(0, n).map(({ r }) => ({
    name: r.name, url: r.gUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name}, ${town.name}`)}`,
    tag: r.ai?.per_night || (r.type || '').replace(/_/g, ' '),
    why: [r.ai ? `AI local guide: ${r.ai.why || 'a good fit here'}` : '', chainWords.some(w => lc(r.name).includes(w)) ? 'A chain your trip brief suggests' : '', r.band ? `${r.band} band (estimate)` : '', r.rating ? `${r.rating} on Google` : '', r.dist != null ? `${r.dist} km from the centre` : ''].filter(Boolean)
  }));
}

// Booking sites with the dates and guests filled in, in the traveller's own order.
export function stayLinks({ town, inD, outD, travellers = 2 }) {
  const h = { city: town.name, inD, outD, adults: travellers, rooms: Math.max(1, Math.ceil(travellers / 2)) };
  return C.list('stays', 'link').slice(0, 2).map(p => ({ name: p.name, url: p.url(h) }));
}
