// Your travel footprint, from the trips on this device: trips, days, towns, states, countries, distance.
import { diffDays } from './ui.js';
import { kmBetween } from './tripgeo.js';

export function travelStats(trips) {
  const towns = new Set(), states = new Set(), countries = new Set();
  let days = 0, km = 0;
  for (const t of trips) {
    const pts = [];
    if (t.custom) {
      days += t.custom.days.length;
      t.custom.days.forEach(d => {
        if (d.town) towns.add(d.town);
        const s = d.stops.filter(x => x.lat != null);
        if (s.length) pts.push({ lat: s.reduce((a, x) => a + x.lat, 0) / s.length, lng: s.reduce((a, x) => a + x.lng, 0) / s.length });
      });
      if (t.custom.india !== false) countries.add('India');
    } else {
      if (t.start?.date && t.end?.date) days += diffDays(t.start.date, t.end.date) + 1;
      (t.dests || []).forEach(d => {
        towns.add(d.name);
        const r = String(d.region || '').split(',').map(x => x.trim()).filter(Boolean);
        if (r.length) countries.add(r[r.length - 1]);
        if (r.length > 1) states.add(r[r.length - 2]);
        if (d.lat != null) pts.push(d);
      });
    }
    for (let i = 1; i < pts.length; i++) km += kmBetween(pts[i - 1], pts[i]);
  }
  return { trips: trips.length, days, towns: [...towns], states: [...states], countries: [...countries], km: Math.round(km) };
}
