// Rough per-person trip costs for India: beds, getting around, park drives, entries and food.
import { addDays } from './ui.js';
import { kmBetween } from './tripgeo.js';
import { hilly } from './live/geo.js';
import { legBetween } from './engine.js';

// Your own car or motorbike: fuel for every km instead of a hired cab (rough Indian prices).
function ownRide(trip, pack, plan, n) {
  const mode = trip.outMode === 'bike' || trip.outMode === 'car' ? trip.outMode : '';
  if (!mode) return null;
  const towns = id => pack.towns.find(t => t.id === id);
  const homeKm = t => trip.home?.lat != null && t?.lat != null ? kmBetween(trip.home, t) * (hilly(t) ? 1.6 : 1.3) : 0;
  let total = homeKm(towns(trip.start.town)) + homeKm(towns(trip.end.town));
  plan.days.forEach(d => { if (d.from && d.to && d.from !== d.to) total += legBetween(pack, d.from, d.to)?.km || 0; });
  total += plan.days.length * 30;
  const vehicles = mode === 'bike' ? Math.ceil(n / 2) : Math.ceil(n / 4), perKm = mode === 'bike' ? 3.5 : 8;
  return [mode === 'bike' ? 'Fuel for the bikes' : 'Fuel for the car', total * perKm * vehicles / n, `About ${Math.round(total / 10) * 10} km, ${vehicles} ${mode === 'bike' ? `bike${vehicles > 1 ? 's' : ''} (2 a bike)` : `car${vehicles > 1 ? 's' : ''}`} at about Rs ${perKm} a km, split ${n} ways; tolls and parking extra`];
}

export function costLines(trip, pack, plan, prof) {
  if (!pack.costs) return null;
  const c = pack.costs;
  const n = Math.max(1, trip.travellers || 1);
  const band = { budget: 'budget', mid: 'mid', premium: 'upper' }[prof.budget] || 'mid';
  const [lo, hi] = pack.bands?.[band] || [3000, 6000];
  const hosted = trip.nights.filter((x, i) => { const d = addDays(trip.start.date, i); return (trip.events || []).some(e => d >= e.startDate && d < e.endDate); }).length;
  const paidNights = trip.nights.length - (trip.hostsCoverEvent === false ? 0 : hosted);
  const days = plan.days.length;
  const drives = plan.days.flatMap(d => d.items).filter(x => x.place?.kind === 'safari').length;
  const fees = drives * 2500;
  const lines = [
    ['Stays', paidNights * Math.ceil(n / 2) * ((lo + hi) / 2) / n, `${paidNights} paid night${paidNights === 1 ? '' : 's'}, ${band} band, 2 a room${hosted ? '; event nights assumed covered by hosts' : ''}`],
    ownRide(trip, pack, plan, n) || ['Cab with driver', days * (n > 4 ? c.suvDay : c.cabDay) / n, `${days} days, ${n > 4 ? 'SUV' : 'sedan'}, split ${n} ways`],
    ['Park drives', fees, drives ? `${drives} drive${drives > 1 ? 's' : ''} at a rough Rs 2,500 a seat` : 'None planned'],
    ['Other entries', days * c.entriesDay, 'Monument tickets and guides, rough'],
    ['Food', days * c.foodDay, `${days} days`]
  ];
  const total = lines.reduce((s, l) => s + l[1], 0);
  return { lines, total, n, note: c.note };
}

