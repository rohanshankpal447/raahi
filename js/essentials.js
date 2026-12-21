// Travel essentials near a day's stops: cash, medicine, hospitals, fuel, toilets and police,
// from OpenStreetMap. Pure helpers here; the map view fetches and draws them.
import { kmBetween } from './tripgeo.js';

export const ESS = [
  { k: 'atm', label: 'ATM', short: 'ATM', col: '#2340a8', test: t => t.amenity === 'atm' || (t.amenity === 'bank' && t.atm === 'yes') },
  { k: 'pharmacy', label: 'Pharmacy', short: 'Rx', col: '#1f9d55', test: t => t.amenity === 'pharmacy' || t.healthcare === 'pharmacy' },
  { k: 'hospital', label: 'Hospital or clinic', short: 'H', col: '#b3261e', test: t => ['hospital', 'clinic', 'doctors'].includes(t.amenity) },
  { k: 'fuel', label: 'Fuel', short: 'F', col: '#8a3ffc', test: t => t.amenity === 'fuel' },
  { k: 'toilets', label: 'Toilets', short: 'WC', col: '#0b7285', test: t => t.amenity === 'toilets' },
  { k: 'police', label: 'Police', short: 'P', col: '#141a3a', test: t => t.amenity === 'police' }
];

export function essName(t, kind) {
  return t['name:en'] || t.name || t.brand || t.operator || (kind ? kind.label : 'Unnamed');
}

// Group map elements by kind and keep the nearest few of each, measured from the closest stop.
export function nearestEssentials(els, stops, per = 3, maxKm = 3) {
  const out = {};
  for (const e of els) {
    const kind = ESS.find(x => x.test(e.tags || {}));
    if (!kind || e.lat == null) continue;
    let best = { km: Infinity, near: '' };
    for (const s of stops) { const km = kmBetween(e, s); if (km < best.km) best = { km, near: s.name }; }
    if (best.km > maxKm) continue;
    (out[kind.k] ||= []).push({ kind: kind.k, name: essName(e.tags, kind), lat: e.lat, lng: e.lng, km: best.km, near: best.near, open24: /24\/7/.test(e.tags.opening_hours || ''), emergency: e.tags.emergency === 'yes' });
  }
  for (const k of Object.keys(out)) {
    out[k].sort((a, b) => (k === 'hospital' ? (b.emergency - a.emergency) * 0.5 : 0) + a.km - b.km);
    // Unnamed ATMs and toilets repeat; keep distinct spots at least 150 m apart.
    const keep = [];
    for (const r of out[k]) if (!keep.some(x => kmBetween(x, r) < 0.15)) keep.push(r);
    out[k] = keep.slice(0, per);
  }
  return out;
}

export const EMERGENCY = { india: [['All emergencies', '112'], ['Ambulance', '108'], ['Women helpline', '1091'], ['Tourist helpline', '1363']] };
