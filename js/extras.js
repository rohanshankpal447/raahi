// Small extras that read a finished plan: the rain plan, golden hour and steps on foot.
// Pure functions, so the tests can run them without a browser.
import { sunTimes } from './live/geo.js';
import { legInfo } from './tripgeo.js';

const txt = p => `${p.name || ''} ${(p.blurb || '').slice(0, 160)}`.toLowerCase();
const kmBetween = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos(a.lat * Math.PI / 180));

// Out in the open: a lake, garden, viewpoint, fort ramparts, ruins, beach or falls.
const OPEN = /\b(lake|sagar|sarovar|talab|garden|bagh|park|viewpoint|view point|sunset point|sunrise point|peak|hill|beach|falls|waterfall|ghat|ruins|stepwell|baori|baoli|dam|reservoir|fort|qila|kila|garh|zoo|trek|valley|meadow|dunes?)\b/;
// Under a roof: museums, galleries, palace interiors, places of worship, caves, covered markets, malls.
const ROOF = /\b(museum|gallery|sangrahalaya|palace|mahal|haveli|niwas|temple|mandir|church|cathedral|basilica|mosque|masjid|gurdwara|gurudwara|dargah|monastery|gompa|cave|gufa|mall|aquarium|planetarium|theatre|theater|cinema|library|cafe|craft|emporium|workshop)\b/;

// A stop the rain would spoil.
export function exposed(p) {
  if (!p || p.kind === 'meal' || p.slots || p.permit || p.kind === 'safari') return false;
  const t = txt(p);
  if (ROOF.test(t) && !/\b(fort|ruins|lake|garden)\b/.test(String(p.name).toLowerCase())) return false;
  return OPEN.test(t) || (p.cat || []).some(c => c === 'nature' || c === 'adventure');
}

// A stop that is fine in the rain.
export function sheltered(p) {
  if (!p || p.kind === 'meal' || p.slots || p.permit) return false;
  // A name that says it is outside (a lake, a garden, a fort) is outside, unless it is the museum or temple there.
  const n = String(p.name).toLowerCase();
  if (OPEN.test(n) && !/\b(museum|gallery|temple|mandir|church|mosque|masjid|cave)\b/.test(n)) return false;
  return ROOF.test(txt(p)) || (p.cat || []).includes('art');
}

// For a wet day: each open-air stop paired with the best covered place in the same town that is not on the plan yet.
// Returns [{ out, in, why }]; a stop with nothing covered nearby is left as it is.
export function rainSwaps(plan, pack, trip, date) {
  const d = plan.days.find(x => x.date === date);
  if (!d) return [];
  const inPlan = new Set(plan.days.flatMap(x => x.items.map(y => y.place?.id).filter(Boolean)));
  const skip = new Set(trip.skip || []), pins = trip.pins || {};
  const pool = pack.places.filter(x => !x.onRoute && x.kind !== 'meal' && !inPlan.has(x.id) && !skip.has(x.id) && sheltered(x) && ((x.prio || 0) >= 1 || x.gem));
  const out = [];
  d.items.filter(it => it.kind === 'place' && it.place && !it.place.onRoute && !pins[it.place.id] && exposed(it.place)).forEach(it => {
    const p = it.place;
    const rank = x => (x.prio || 0) * 2 + (x.score || 0) / 5 + (x.cat || []).filter(c => (p.cat || []).includes(c)).length - kmBetween(x, p) / 6;
    const best = pool.filter(x => x.town === p.town).sort((a, b) => rank(b) - rank(a))[0];
    if (!best) return;
    pool.splice(pool.indexOf(best), 1);
    out.push({ out: p, in: best, why: `${best.name} is under a roof${best.dur ? `, about ${best.dur} h` : ''}; ${p.name} is out in the open` });
  });
  return out;
}

// What to say on a wet day: how many open-air stops it has, and how many have a covered swap.
export function rainNote(plan, pack, trip, date) {
  const d = plan.days.find(x => x.date === date);
  const open = (d?.items || []).filter(it => it.kind === 'place' && it.place && !it.place.onRoute && exposed(it.place)).length;
  const stops = (d?.items || []).filter(it => it.kind === 'place' && it.place).length;
  return { stops, open, swaps: open ? rainSwaps(plan, pack, trip, date) : [] };
}

// Rain worth planning around: a forecast of 50 percent or more, or 10 mm or more on these dates last year.
export function wetDays(w) {
  if (!w?.rows?.length) return [];
  return w.rows.filter(x => x.rain != null && (w.mode === 'forecast' ? +x.rain >= 50 : +x.rain >= 10))
    .map(x => ({ date: x.date, label: w.mode === 'forecast' ? `${Math.round(x.rain)}% chance of rain` : `${(+x.rain).toFixed(0)} mm of rain on this date last year`, forecast: w.mode === 'forecast' }));
}

// Golden hour: outdoor stops you are at in the hour before sunset or the hour after sunrise.
const LIGHT = /\b(lake|sagar|fort|garh|palace|mahal|viewpoint|point|peak|hill|beach|ghat|ruins|dunes?|temple|stepwell|garden|bagh|dam|reservoir|river|valley)\b/;
export function goldenHour(it, town, date) {
  const p = it?.place;
  if (!p || p.kind === 'meal' || !town || town.lat == null || !date) return null;
  if (!LIGHT.test(txt(p)) && !(p.cat || []).some(c => c === 'photography' || c === 'nature')) return null;
  const s = sunTimes(town.lat, town.lng, date);
  const m = x => { const [h, mm] = x.split(':').map(Number); return h * 60 + mm; };
  const set = m(s.set), rise = m(s.rise);
  // Sunset light: outdoors, not inside a temple or museum. Sunrise light: only over water or from a height.
  const n = String(p.name).toLowerCase();
  const indoor = /\b(temple|mandir|museum|gallery|haveli|church|mosque|masjid)\b/.test(n);
  const view = /\b(lake|sagar|sarovar|ghat|beach|river|dam|reservoir|fort|garh|peak|hill|point|viewpoint|dunes?)\b/.test(n);
  if (!indoor && it.s < set + 5 && it.e > set - 50) return { kind: 'sunset', at: s.set, view, why: `You are here at golden hour: sunset is about ${s.set} on this date` };
  if (view && it.s < rise + 50 && it.e > rise - 10) return { kind: 'sunrise', at: s.rise, view, why: `You are here in the soft early light: sunrise is about ${s.rise} on this date` };
  return null;
}

// Walking on site, in km, by kind of place (estimates: a fort's ramparts are a long walk, a viewpoint is a short one).
const ONSITE = [
  [/\b(fort|qila|kila|garh|citadel)\b/, 2.2], [/\b(ruins|archaeolog|heritage site|caves?)\b/, 2], [/\b(market|bazaar|bazar|haat|old city|walk)\b/, 1.6],
  [/\b(garden|bagh|park|zoo)\b/, 1.4], [/\b(palace|mahal|museum|gallery|haveli)\b/, 1.1], [/\b(lake|sagar|ghat|beach)\b/, 0.9],
  [/\b(temple|mandir|church|mosque|masjid|gurdwara|dargah|monastery|stepwell|baori)\b/, 0.5], [/\b(viewpoint|point|peak|tower|memorial|gate)\b/, 0.4]
];
export function daySteps(day) {
  const stops = (day?.items || []).filter(it => it.kind === 'place' && it.place);
  if (!stops.length) return null;
  let km = 0;
  stops.forEach((it, i) => {
    const t = txt(it.place);
    km += (ONSITE.find(([re]) => re.test(t)) || [, 0.7])[1] * Math.min(1, Math.max(0.5, (it.e - it.s) / 90));
    const prev = stops[i - 1]?.place;
    // Two stops close together are usually walked, not driven.
    if (prev && prev.lat != null && it.place.lat != null) { const k = kmBetween(prev, it.place); if (k < 1.2) km += k * 1.3; }
  });
  const steps = Math.round(km * 1350 / 500) * 500;
  return { km: Math.round(km * 10) / 10, steps, heavy: steps >= 12000, why: `About ${Math.round(km * 10) / 10} km on foot: walking inside each place (a fort's ramparts, a palace's rooms) and between stops less than a kilometre apart. An estimate, at about 1,350 steps a km` };
}

// Between two stops in a row: on foot, by auto or by cab, the same rule as the day map (tripgeo.legInfo).
// tight: the plan leaves clearly less time than the hop needs.
export function hop(a, b, india = true) {
  const pa = a?.place, pb = b?.place;
  if (!pa || !pb || a.kind === 'travel' || b.kind === 'travel' || pa.lat == null || pb.lat == null || pa.approx || pb.approx || pa.id === pb.id) return null;
  const leg = legInfo(pa, pb, { india });
  if (leg.km < 0.2 || leg.short === 'Long') return null;
  const gap = b.s - a.e;
  return { leg, walk: leg.short === 'Walk', min: leg.min, km: leg.km, gap, tight: leg.short !== 'Walk' && gap >= 0 && leg.min > gap + 10 };
}

// A fair fare, so nobody pays three times the meter. Meter rates in 2026: Mumbai Rs 27 for the first 1.5 km
// then about Rs 18 a km; Bengaluru Rs 36 for the first 2 km then Rs 18 a km, plus half again from 10 pm to 5 am.
// Elsewhere autos often skip the meter: agree on a price near the meter before you sit.
export function fairFare(leg, atMin = 720) {
  if (!leg || !['Auto', 'Cab'].includes(leg.short) || !leg.cost) return null;
  const night = atMin >= 22 * 60 || atMin < 5 * 60;
  const meter = Math.round(leg.cost * (night ? 1.5 : 1) / 10) * 10;
  const top = Math.round(meter * (leg.short === 'Auto' ? 1.4 : 1.3) / 10) * 10;
  return { short: leg.short, meter, top, night,
    say: leg.short === 'Auto' ? `About Rs ${meter} by the meter. Where autos skip the meter, agree on Rs ${meter} to ${top} before you sit` : `About Rs ${meter} to ${top} in a cab app (prices rise at busy hours)`,
    why: leg.short === 'Auto' ? `City auto meters charge about Rs 27 to 36 for the first 1.5 to 2 km, then about Rs 18 a km (Mumbai and Bengaluru rates, 2026)${night ? ', and half again at night' : ''}. An estimate from the distance, not a quote` : 'About Rs 14 a km with a Rs 150 minimum. An estimate from the distance, not a quote' };
}

// Busy days: a public holiday, or the weekend next to one, fills the big sights. holidays: [{ date, name }].
// Crowds are not measured here: this is an expectation from the calendar, and the reason says so.
const DAY_MS = 864e5;
const shift = (ymd, n) => { const d = new Date(`${ymd}T12:00:00`); d.setTime(d.getTime() + n * DAY_MS); return d.toISOString().slice(0, 10); };
export function busyNote(date, holidays = []) {
  const by = new Map(holidays.map(h => [h.date, h.name]));
  const wd = new Date(`${date}T12:00:00`).getDay();
  let name = by.get(date), kind = 'holiday';
  if (!name && (wd === 6 || wd === 0)) {
    // Saturday or Sunday next to a Friday or Monday holiday: a long weekend.
    const near = [shift(date, -1), shift(date, 1), shift(date, wd === 6 ? -1 : -2), shift(date, wd === 0 ? 1 : 2)].find(x => by.has(x));
    if (near) { name = by.get(near); kind = 'long'; }
  }
  if (!name) return null;
  return { kind, name, say: kind === 'holiday' ? `${name}: expect crowds, go early` : `Long weekend (${name}): expect crowds, go early`,
    why: `${kind === 'holiday' ? `${name} is a public holiday` : `This weekend runs into ${name}`}, so the big sights fill up and stays cost more. Reach the first sight at opening. From the national list of gazetted holidays; crowds are not measured, this is what a holiday usually brings` };
}

// A climb: steep ramps, long flights of steps, a hilltop. Read from the place's own name and description,
// so the note says where it came from. Useful for parents, small children and bad knees.
const CLIMB = /\b(hill ?top|hill fort|on a hill|atop|perched|steep|steps|stairs|staircase|climb|trek|summit|ramparts? walk|\d{3,4} steps)\b/i;
export function climb(p) {
  if (!p || p.kind === 'meal' || p.eat) return null;
  const t = `${p.name} ${p.blurb || ''} ${p.tip || ''}`;
  const m = t.match(CLIMB);
  if (!m) return null;
  const steps = t.match(/(\d[\d,]{2,5})\s+steps/i);
  return { say: steps ? `A climb: about ${steps[1]} steps (from its description)` : `A climb: ${/trek|summit/i.test(m[0]) ? 'a walk uphill' : /step|stair/i.test(m[0]) ? 'many steps' : 'steep ramps or a hilltop'} (from its description). Ask about a jeep, lift or doli at the gate` };
}

// One golden-hour chip a day: the best-placed stop (a lake, fort or viewpoint before a garden), so the chip
// stays special. Returns the place id that gets it, or null.
export function goldenPick(day, townOf) {
  const c = (day?.items || []).map(it => ({ it, g: it.place ? goldenHour(it, townOf(it.place.town), day.date) : null })).filter(x => x.g);
  if (!c.length) return null;
  c.sort((a, b) => (b.g.kind === 'sunset') - (a.g.kind === 'sunset') || b.g.view - a.g.view || (b.it.place.prio || 0) - (a.it.place.prio || 0));
  return c[0].it.place.id;
}
