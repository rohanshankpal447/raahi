// Pure helpers for the trip map and restaurant picks: where each stop of a day is, how you get
// from one to the next (mode, minutes, rough cost) and where chosen restaurants sit in the day.
const rad = d => d * Math.PI / 180;
export function kmBetween(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const round10 = x => Math.round(x / 10) * 10;

// Mode, time and cost between two stops. Assumed values say so in the reasons.
export function legInfo(a, b, { india = true, drive = null, roadKm = null } = {}) {
  if (drive) return { mode: 'Drive', short: 'Car', km: drive.km, min: Math.round(drive.hrs * 60), cost: null, why: [`${drive.km} km by road, about ${drive.hrs} h${drive.estimated ? ', estimated from straight-line distance' : ''}`, 'Cost is in the cab line of the trip budget'] };
  const air = kmBetween(a, b), road = roadKm != null && roadKm > 0 ? roadKm : air * 1.3; // real road distance when routed
  if (air < 1 && road < 2.5) {
    const min = Math.max(3, Math.round(road / 4.5 * 60));
    return { mode: 'Walk', short: 'Walk', km: +road.toFixed(1), min, cost: 0, why: [`${road.toFixed(1)} km at an easy 4.5 km/h`, 'Under 1 km in a straight line, so walking beats waiting for a ride'] };
  }
  if (india && road < 7) {
    const min = Math.round(road / 18 * 60 + 5);
    const cost = Math.max(40, round10(road * 18));
    return { mode: 'Auto rickshaw', short: 'Auto', km: +road.toFixed(1), min, cost, why: [`${road.toFixed(1)} km at about 18 km/h in town traffic, plus 5 min to find one`, `About Rs 18 a km with a Rs 40 minimum, close to city meter rates (Mumbai and Bengaluru, 2026): agree the fare or use a ride app`] };
  }
  if (road >= 350) {
    const min = Math.round((road / 55 + 1.5) * 60);
    return { mode: 'Train or flight', short: 'Long', km: Math.round(road), min, cost: null, why: [`About ${Math.round(road)} km by road: too far for a comfortable drive`, 'Time is a rough door-to-door train figure; compare options in Flights and trains'] };
  }
  const speed = road < 40 ? 25 : 45;
  const min = Math.round(road / speed * 60 + 5);
  return { mode: india ? 'Cab' : 'Taxi', short: india ? 'Cab' : 'Taxi', km: +road.toFixed(1), min, cost: india ? Math.max(150, round10(road * 14)) : null, why: [`${road.toFixed(1)} km at about ${speed} km/h`, india ? 'About Rs 14 a km for a sedan; free if your hired cab is with you all day' : 'Local taxi fares vary: check a ride app'] };
}

const pt = (o, extra) => o && o.lat != null && o.lng != null && !o.approx ? { lat: +o.lat, lng: +o.lng, ...extra } : null;

// The stops of one day in order, starting where the night was spent.
export function dayStops(day, pack) {
  const town = id => pack.towns.find(t => t.id === id);
  const startTown = town(day.from || day.to) || town(day.to);
  const out = [];
  const home = pt(startTown, { id: 'stay:' + (startTown?.id || ''), name: `Your stay in ${startTown?.name || 'town'}`, kind: 'stay', time: null });
  if (home) out.push(home);
  for (const it of day.items) {
    if (it.kind === 'travel' && it.to && it.from && it.to !== it.from) {
      const t = town(it.to);
      const p = pt(t, { id: 'town:' + t.id, name: t.name, kind: 'travel', time: it.e, drive: { from: it.from, to: it.to } });
      if (p) out.push(p);
      continue;
    }
    // Fixed events (a safari, a wedding) show on the day at their town, so the map and PDF keep them.
    if (it.kind === 'event' && it.town && !/^(Rest and get ready|Get to the start point)$/.test(it.title)) {
      const t = town(it.town);
      const p = pt(t, { id: `ev:${it.town}:${it.s}`, name: it.title, kind: 'event', time: it.s, end: it.e, place: { name: it.title, tip: (it.why || []).filter(w => w !== 'Fixed by you').join('. ') } });
      if (p) out.push(p);
      continue;
    }
    const p = pt(it.place, { id: it.place?.id, name: it.place?.name, kind: it.kind, time: it.s, end: it.e, place: it.place, pinned: !!it.pinned, eat: !!it.place?.eat });
    if (p) out.push(p);
  }
  return out;
}

// Legs between consecutive stops, using the planner's road legs for town to town drives.
export function dayLegs(stops, pack, legBetween) {
  const india = !!pack.costs;
  const legs = [];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i];
    const drive = b.drive ? legBetween(pack, b.drive.from, b.drive.to) : null;
    legs.push({ from: i - 1, to: i, ...legInfo(a, b, { india, drive }) });
  }
  return legs;
}

export const nearestStop = (p, stops) => stops.reduce((best, s) => { const k = kmBetween(p, s); return k < best.km ? { km: k, stop: s } : best; }, { km: Infinity, stop: null });

const LUNCH = [11 * 60, 16 * 60], DINNER = 18 * 60;
const MEALS = { lunch: { s: 13 * 60, e: 13 * 60 + 60 }, dinner: { s: 20 * 60, e: 20 * 60 + 75 } };

// Put restaurants the traveller chose into the plan: they take the place of a lunch break, or
// become dinner. trip.eats = [{ id, name, lat, lng, cuisine, date, meal: 'lunch' | 'dinner' }].
export function applyEats(plan, trip) {
  const eats = trip.eats || [];
  if (!eats.length) return plan;
  plan.days.forEach(d => {
    eats.filter(x => x.date === d.date).forEach(x => {
      const place = { id: x.id, name: x.name, lat: x.lat, lng: x.lng, q: x.q || x.name, kind: 'meal', cat: ['food'], eat: true, gUrl: x.url || '', tip: (x.cuisine || []).length ? `Cuisine: ${x.cuisine.join(', ')}` : '' };
      const title = `${x.meal === 'dinner' ? 'Dinner' : 'Lunch'} at ${x.name}`;
      const why = ['Picked by you in Eat', x.why].filter(Boolean);
      const slot = x.meal === 'dinner'
        ? d.items.find(it => it.kind === 'meal' && it.s >= DINNER && !it.place?.eat)
        : d.items.find(it => it.kind === 'meal' && it.s >= LUNCH[0] && it.s <= LUNCH[1] && !it.place);
      if (slot) Object.assign(slot, { title, place, why, pinned: true });
      else d.items.push({ ...MEALS[x.meal === 'dinner' ? 'dinner' : 'lunch'], kind: 'meal', title, place, why, pinned: true });
    });
    d.items.sort((a, b) => a.s - b.s);
  });
  return plan;
}

// Links for one leg: Google Maps directions in the right mode, and a ride app with both ends filled.
export function legLinks(a, b, leg, opts = {}) {
  const ll = p => `${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}`;
  const mode = leg.short === 'Walk' ? 'walking' : leg.short === 'Long' ? 'transit' : 'driving';
  const out = { directions: `https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=${mode}&hl=en` };
  // Buses, metro and trains between the two, wherever Google has the timetable.
  if (leg.short !== 'Walk') out.transit = `https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=transit&hl=en`;
  if (['Auto', 'Cab', 'Taxi'].includes(leg.short)) {
    out.uber = `https://m.uber.com/ul/?action=setPickup&pickup[latitude]=${(+a.lat).toFixed(6)}&pickup[longitude]=${(+a.lng).toFixed(6)}&dropoff[latitude]=${(+b.lat).toFixed(6)}&dropoff[longitude]=${(+b.lng).toFixed(6)}&dropoff[nickname]=${encodeURIComponent(b.name || '')}`;
    if (opts.india !== false) out.ola = `https://book.olacabs.com/?lat=${(+a.lat).toFixed(6)}&lng=${(+a.lng).toFixed(6)}&drop_lat=${(+b.lat).toFixed(6)}&drop_lng=${(+b.lng).toFixed(6)}&drop_name=${encodeURIComponent(b.name || '')}`;
  }
  return out;
}
