// Sights near a day's stops that the plan leaves out, from Wikipedia's map of articles.
// Pure ranking here; the map view fetches the articles and draws them.
import { kmBetween } from './tripgeo.js';

const SIGHT = /\b(fort|palace|mahal|temple|mandir|lake|museum|step ?well|stepwell|baori|kund|garden|bagh|monument|mosque|masjid|dargah|church|cathedral|gurudwara|haveli|tomb|ghat|market|bazaar|cenotaph|chhatri|waterfall|falls|hill|viewpoint|wildlife|sanctuary|national park|dam|gate|darwaza|observatory|cave|beach|ruins|archaeological|heritage|memorial|tower|bridge|square|park)\b/i;
const NOT = /\b(broadcast|tv|radio|transmitter|telecom|mobile|village|town|city|district|tehsil|constituency|railway station|station|airport|school|college|university|hospital|company|neighbourhood|suburb|ward|panchayat|census|river|road|highway|bus|stadium|cricket|film|born|politician|actor|singer|cinema|hotel)\b/i;
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(the|of|ki|ka|ke|at|in)\b/g, ' ').replace(/\s+/g, ' ').trim();

// Places worth it in rain or heat: under a roof, mostly.
const INDOOR = /\b(museum|palace|mahal|temple|mandir|haveli|gallery|mosque|masjid|dargah|church|cathedral|gurudwara|tomb|observatory|cave|memorial|library|art)\b/i;

export function missedSights(rows, stops, { max = 8, maxKm = 6, indoor = false } = {}) {
  const have = stops.map(s => norm(s.found || s.name)).filter(Boolean);
  const planned = t => { const n = norm(t); return have.some(h => h && (n.includes(h) || h.includes(n))); };
  return rows
    .filter(r => r.lat != null && SIGHT.test(`${r.title} ${r.desc}`) && !NOT.test(r.desc) && !planned(r.title) && (!indoor || INDOOR.test(`${r.title} ${r.desc}`)))
    .map(r => {
      let best = { km: Infinity, near: '' };
      for (const s of stops) { const km = kmBetween(r, s); if (km < best.km) best = { km, near: s.name }; }
      // Longer articles are better known; nearby ones cost less time to add.
      const star = /\b(fort|palace|mahal|step ?well|baori|chhatri|cenotaph|lake|sagar|museum|garden|observatory|waterfall|ghat|haveli)\b/i.test(`${r.title} ${r.desc}`) ? 1 : 0;
      return { ...r, km: best.km, near: best.near, score: Math.log10((r.length || 1000) + 10) * 2 - best.km * 0.6 + (r.photo ? 0.5 : 0) + star };
    })
    .filter(r => r.km <= maxKm)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}
