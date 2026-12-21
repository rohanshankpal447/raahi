// Your own itinerary: turn pasted text ("Day 1 Jaipur: Amber Fort 9am, lunch at LMB, Hawa Mahal")
// into days and stops, find each stop on the map, and keep it editable on the trip map.
// Parsing and editing are pure, so they are tested offline; finding places uses the network.
import { addDays } from './ui.js';
import { legInfo, kmBetween } from './tripgeo.js';

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
const today0 = () => new Date().toISOString().slice(0, 10);
export const sid = () => 's' + Math.random().toString(36).slice(2, 9);

// "9am", "9:30 pm", "14:00", "7 pm" to minutes after midnight.
export function parseTime(s) {
  const m = String(s).match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?![a-z])/i) || String(s).match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!m) return null;
  let h = +m[1]; const mi = +(m[2] || 0), ap = (m[3] || '').toLowerCase();
  if (ap.startsWith('p') && h < 12) h += 12;
  if (ap.startsWith('a') && h === 12) h = 0;
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}

// "24 Dec", "Dec 24", "2026-12-24", "24/12" to YYYY-MM-DD, using the year of `ref` (next year if already past).
export function parseDate(s, ref) {
  const y = +ref.slice(0, 4), mon = w => MON[w.slice(0, 4).toLowerCase()] || MON[w.slice(0, 3).toLowerCase()];
  let mo, d, m = String(s).match(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = String(s).match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b/i);
  if (m && mon(m[2])) { d = +m[1]; mo = mon(m[2]); }
  if (!mo) { m = String(s).match(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b/i); if (m && mon(m[1])) { mo = mon(m[1]); d = +m[2]; } }
  if (!mo) { m = String(s).match(/\b(\d{1,2})\/(\d{1,2})\b/); if (m && +m[2] <= 12) { d = +m[1]; mo = +m[2]; } }
  if (!mo || !d || d > 31) return null;
  // The year that puts the date closest to the reference day, so "21 Dec" next to a January start is last December.
  const r = Date.parse(ref), opts = [y - 1, y, y + 1].map(yy => `${yy}-${pad(mo)}-${pad(d)}`);
  return opts.reduce((b, o) => Math.abs(Date.parse(o) - r) < Math.abs(Date.parse(b) - r) ? o : b, opts[1]);
}

const MEAL = /\b(breakfast|brunch|lunch|dinner|supper|snacks?|chai|coffee|cafe|dhaba|restaurant|eat at|food at|thali)\b/i;
const TRAVEL = /\b(drive|driving|train|flight|fly|flying|bus|cab|taxi|transfer|depart|leave|reach|arrive|arrival|head to|go to|travel to|check[ -]?in|check[ -]?out)\b/i;
const STAY = /\b(check[ -]?in|stay at|night at|overnight at|hotel|resort|homestay|hostel)\b/i;
const FILLER = /^(and\s+)?(then\s+)?(visit|see|explore|go to|head to|morning at|evening at|afternoon at|sunset at|sunrise at|lunch at|dinner at|breakfast at|brunch at|coffee at|chai at|eat at|food at|stay at|night at|overnight at|check[ -]?in at|check[ -]?in|walk (around|through)|walk to|shopping at|shop at|boat ride (on|at)|ride (on|at))\s+/i;

function cleanName(s) {
  let t = s.replace(/\(([^)]*)\)/g, (_, x) => (parseTime(x) != null ? '' : ` ${x} `))
    .replace(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?![a-z])/gi, '')
    .replace(/\b(at|by|around|from|till|until|to)?\s*([01]?\d|2[0-3]):[0-5]\d\b/gi, '')
    .replace(/\s+/g, ' ').trim();
  t = t.replace(/^(early\s+|late\s+)?(morning|evening|afternoon|night|noon)\s*[:,\-]?\s+(at\s+|in\s+|visit\s+)?/i, '')
    .replace(/\s+(in the\s+|at\s+)?(early\s+|late\s+)?(morning|evening|afternoon|night)$/i, '');
  for (let k = 0; k < 3; k++) t = t.replace(FILLER, '');
  t = t.replace(/^(at|in|the)\s+/i, '').replace(/[\s.:!]+$/, '').replace(/^[\s\-*•·#>]+/, '').trim();
  return t;
}

// Free text to { days: [{ town, date, stops: [{ name, time, kind, note }] }] }. Lines that start with
// "Day N" begin a day; without them, blank lines separate days.
export function parseItinerary(text, startDate) {
  const src = String(text || '').replace(/\r/g, '').replace(/[\u2013\u2014]/g, ' - ').slice(0, 8000);
  const lines = src.split('\n');
  const blocks = [];
  const dayHead = /^\s*[*•#\-]*\s*(?:day|d)\s*(\d{1,2})\b[\s.:)\-]*/i;
  // A line that starts with a date ("21 Dec", "Jan 20", "2027-01-20", "21/12") or a weekday and a colon or dash.
  const dateHead = /^\s*[*•#\-]*\s*(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?|20\d\d-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b[\s.,:)\-]*/i;
  const wdHead = /^\s*[*•#\-]*\s*(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\b\s*[:\-,]\s*/i;
  const isHead = l => dayHead.test(l) || dateHead.test(l) || wdHead.test(l);
  const strip = l => l.replace(dayHead, '').replace(dateHead, '').replace(wdHead, '').replace(/^[\s\-:,.]+/, '');
  if (lines.some(isHead)) {
    lines.forEach(l => { if (isHead(l)) blocks.push([l]); else if (blocks.length) blocks[blocks.length - 1].push(l); else if (l.trim()) blocks.push(Object.assign([l], { pre: true })); });
  } else src.split(/\n\s*\n/).forEach(b => { if (b.trim()) blocks.push(b.split('\n')); });

  const days = [];
  let lastTown = '';
  blocks.forEach((bl, bi) => {
    const raw = bl[0];
    let first = strip(raw);
    let town = '', date = null;
    const dm = parseDate(raw.replace(dayHead, ''), startDate || today0());
    if (dm && dateHead.test(raw.replace(dayHead, ''))) date = dm;
    // A header like "Jaipur:" or "(24 Dec) Jaipur -" names the town; the rest of the line is stops.
    const hm = first.match(/^([^:]{1,60}?):(?!\d{2}\b)\s*(.*)$/) || first.match(/^([^,;]{1,40}?)\s+-\s+(.*)$/);
    let rest = first;
    if (!hm && bl.length > 1 && /^[A-Za-z][\w' ]{1,30}$/.test(first.trim()) && first.trim().split(/\s+/).length <= 3) { town = first.trim().replace(/\s+(day trip|trip|sightseeing|tour|local)$/i, ''); rest = ''; }
    // "Hampi. Virupaksha temple at sunrise, ...": a short capitalised name before a full stop is the town.
    const dot = !hm && !town && first.match(/^([A-Z][\w']*(?:\s+[A-Z][\w']*){0,2})\.\s+(.+)$/);
    if (dot) { town = dot[1]; rest = dot[2]; }
    // "Mumbai -> Goa flight 7am" or "Jaipur to Pushkar by car": the place after the arrow is the day's town.
    const mv = rest.match(/([A-Z][\w']*(?:\s+[A-Z][\w']*)?)\s*(?:->|→|\bto\b)\s*([A-Z][\w']*(?:\s+[A-Z][\w']*)?)(?:\s+(?:by\s+)?(?:flight|train|bus|drive|car|cab|road)\b[^,;.\n]*)/);
    if (mv) { if (!town) town = mv[2]; rest = rest.replace(mv[0], ' '); }
    if (hm) {
      const head = hm[1].replace(/\(([^)]*)\)/g, (_, x) => (parseDate(x, '2000-01-01') ? ' ' : ` ${x} `)).replace(/\b\d{1,2}(st|nd|rd|th)?\s+[a-z]{3,9}\b|\b[a-z]{3,9}\s+\d{1,2}\b|\b20\d\d-\d\d-\d\d\b|\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/gi, ' ').trim();
      const tm = head.match(/(?:arrive (?:in|at)|reach|drive to|train to|fly to|travel to|to|in)\s+([A-Z][\w' ]{1,40})$/i);
      town = (tm ? tm[1] : head).replace(/^(arrive|arrival|reach|drive|travel)\b.*$/i, '').trim();
      rest = hm[2];
    }
    const text2 = [rest, ...bl.slice(1)].join('\n');
    const parts = text2.split(/[,;\n]|\.\s+|\s+then\s+|\s*->\s*|\s*→\s*|\s+-\s+|\s+&\s+(?=[A-Z])/).map(s => s.trim()).filter(Boolean);
    const stops = [];
    parts.forEach(p => {
      const time = parseTime(p);
      if (TRAVEL.test(p) && !STAY.test(p)) {
        const to = p.match(/\b(?:to|reach|arrive (?:in|at)|in)\s+([A-Z][\w' ]{1,40}?)(?:\s+(?:by|at|around|from)\b.*)?$/);
        if (to && !town) town = to[1].trim();
        return;
      }
      const kind = STAY.test(p) ? 'stay' : MEAL.test(p) ? 'meal' : 'place';
      const mealWord = kind === 'meal' ? (p.match(/\b(breakfast|brunch|lunch|dinner|supper)\b/i) || [])[0] : '';
      const note = mealWord ? mealWord.toLowerCase() : (p.match(/\b(sunrise|sunset|evening show|light show|boat ride|safari|aarti|trek|hike|walk|shopping|show)\b/i) || [])[0] || '';
      let name = cleanName(p);
      if (kind === 'meal') name = name.replace(/\b(for\s+)?(breakfast|brunch|lunch|dinner|supper)\b/gi, ' ').replace(/\s+/g, ' ').replace(/^[\s:,\-]+/, '').trim();
      if (note) name = name.replace(new RegExp(`\\s+(?:at\\s+|for\\s+|during\\s+)?(?:the\\s+)?${note}$`, 'i'), '').trim();
      name = name.replace(/\s+(at|for|during|in|on)$/i, '').trim();
      if (note && name.toLowerCase() === note.toLowerCase() && town) name = `${town} ${note}`;
      if (name.length < 3 || /^(free time|rest|relax|leisure|sleep|day off|explore|local sightseeing|sightseeing)$/i.test(name)) return;
      stops.push({ name, time, kind, note: note.toLowerCase() });
    });
    if (!town && stops.length && bi === 0 && !hm) { /* first line may be just a town name */ }
    town = town.replace(/^(arrive|arrival|reach)\s+(in|at)\s+/i, '').replace(/\s+(day trip|trip|sightseeing|tour)$/i, '').trim();
    // A title line before the first day ("Rajasthan with family") is not a day.
    if (bl.pre && (!stops.length || (bl.length === 1 && !/[,;]/.test(raw) && parseTime(raw) == null))) return;
    if (!town) town = lastTown;
    lastTown = town || lastTown;
    if (stops.length || town) days.push({ town, date, stops });
  });
  // Dates: from the text where given, else counted from the start date.
  const base = startDate || days.find(d => d.date)?.date || null;
  days.forEach((d, i) => { if (!d.date && base) d.date = addDays(base, i); });
  return { days };
}

// Times for stops without one: start at 09:00 (or after the last known time) and add the visit and the ride.
const DUR = { place: 90, meal: 60, stay: 0, travel: 0 };
export function fillTimes(stops, india = true) {
  let cur = 9 * 60, prev = null;
  return stops.map(s => {
    const leg = prev && s.lat != null && prev.lat != null ? legInfo(prev, s, { india }) : null;
    let t = s.time;
    if (t == null) t = cur + (leg ? leg.min : 0);
    if (s.kind === 'meal' && s.time == null && /dinner|supper/i.test(`${s.name} ${s.note || ''}`)) t = Math.max(t, 20 * 60);
    cur = t + (s.dur ?? DUR[s.kind] ?? 90);
    prev = s;
    return { ...s, at: t, est: s.time == null };
  });
}

// A quick check of one day, no Claude needed: fixed times you cannot make, very long days, too much
// time in rides, outdoor sights after sunset and a missing lunch. Each item is { level, text }.
const OUTDOOR = /\b(fort|qila|garh|lake|sagar|talab|palace|mahal|garden|bagh|park|view ?point|baori|stepwell|ghat|dunes?|falls?|waterfall|tomb|ruins|zoo|sanctuary|safari)\b/i;
const NIGHTOK = /\b(night|light|sound|show|aarti|dinner|bazaar|market|haveli|museum|sunset|dhani)\b/i;
const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m) % 60).padStart(2, '0')}`;
export function dayCheck(stops, legs = [], { sunset = null, wx = null } = {}) {
  const out = [], dur = s => s.dur ?? DUR[s.kind] ?? 90;
  const real = stops.filter(s => s.kind !== 'stay' && s.kind !== 'travel' && s.at != null);
  if (!real.length) return out;
  for (let k = 1; k < stops.length; k++) {
    const p = stops[k - 1], s = stops[k];
    if (s.est || s.at == null || p.at == null || p.kind === 'stay') continue;
    const arrive = p.at + dur(p) + (legs[k - 1]?.min || 0);
    if (arrive > s.at + 10) out.push({ level: 'warn', text: `You would reach ${s.name} around ${hm(arrive)}, ${Math.round(arrive - s.at)} min after the ${hm(s.at)} you set. Cut time at ${p.name} or move a stop to another day.` });
  }
  const first = real[0].at, last = real[real.length - 1];
  const ride = legs.reduce((t, l) => t + (l.min || 0), 0);
  // Busy time is sights, meals and rides; free gaps between them do not count.
  const busy = real.reduce((t, x) => t + dur(x), 0) + ride;
  if (busy > 10.5 * 60) out.push({ level: 'warn', text: `A full day: about ${Math.round(busy / 60)} hours of sights, meals and rides. Moving one stop to another day leaves room to rest.` });
  if (ride > 240) out.push({ level: 'info', text: `About ${Math.round(ride / 6) / 10} hours in rides today. Shortest route may cut it, or split the day.` });
  if (sunset != null) {
    const late = real.filter(s => s.kind !== 'meal' && OUTDOOR.test(s.name) && !NIGHTOK.test(`${s.name} ${s.note || ''}`) && s.at > sunset + 15);
    late.forEach(s => out.push({ level: 'warn', text: `${s.name} is at ${hm(s.at)}, after sunset (${hm(sunset)}). Forts, lakes and gardens often close or go dark by then.` }));
    const golden = real.find(s => OUTDOOR.test(s.name) && s.at <= sunset - 30 && s.at + dur(s) >= sunset - 45);
    if (golden) out.push({ level: 'good', text: `${golden.name} catches the golden hour before sunset at ${hm(sunset)}.` });
  }
  const midday = real.find(s => s.kind !== 'meal' && /\b(fort|qila|garh)\b/i.test(s.name) && s.at >= 11 * 60 && s.at < 15 * 60);
  if (midday) out.push({ level: 'info', text: `${midday.name} at ${hm(midday.at)} meets the midday crowds and heat. Forts are calmer before 10 or after 3.` });
  const early = real.find(s => /\b(bazaar|bazar|market|haat)\b/i.test(s.name) && s.at < 10 * 60 + 30);
  if (early) out.push({ level: 'info', text: `Most shops at ${early.name} open around 11, so ${hm(early.at)} may be quiet.` });
  if (wx) {
    const outdoor = real.filter(s => s.kind !== 'meal' && OUTDOOR.test(s.name));
    if (wx.rainPct != null && wx.rainPct >= 60 && outdoor.length) out.push({ level: 'warn', text: `Rain is likely (${Math.round(wx.rainPct)}%). Keep an indoor plan for ${outdoor[0].name}, like a museum or a long lunch.`, indoor: true });
    if (wx.max != null && wx.max >= 37) out.push({ level: 'warn', text: `A hot day (${Math.round(wx.max)}°). See outdoor sights before 11 or after 4, and carry water.`, indoor: true });
    if (wx.min != null && wx.min <= 6 && first < 9 * 60) out.push({ level: 'info', text: `A cold start (${Math.round(wx.min)}°). Layers for the early stops.` });
  }
  const meals = stops.filter(s => s.kind === 'meal' || /lunch/i.test(`${s.name} ${s.note || ''}`));
  if (first <= 12 * 60 && last.at >= 15 * 60 && !meals.some(m => m.at != null && m.at >= 11 * 60 + 30 && m.at <= 15 * 60 + 30))
    out.push({ level: 'info', text: 'No lunch stop between 12 and 3. Tap Food above to pick one near your stops.' });
  return out;
}

// Edits used by the trip map. Each returns the same trip object, changed.
export function removeStop(trip, di, id) { const d = trip.custom.days[di]; d.stops = d.stops.filter(s => s.id !== id); return trip; }
export function moveStop(trip, di, id, to) {
  const d = trip.custom.days[di], s = d.stops.find(x => x.id === id);
  if (!s || to === di || !trip.custom.days[to]) return trip;
  d.stops = d.stops.filter(x => x.id !== id);
  s.time = null; trip.custom.days[to].stops.push(s); return trip;
}
export function shiftStop(trip, di, id, by) {
  const st = trip.custom.days[di].stops, i = st.findIndex(s => s.id === id), j = i + by;
  if (i < 0 || j < 0 || j >= st.length) return trip;
  [st[i], st[j]] = [st[j], st[i]]; st[i].time = null; st[j].time = null; return trip;
}
export function addStop(trip, di, stop) {
  const st = trip.custom.days[di].stops;
  const s = { id: sid(), time: null, kind: 'place', note: '', ...stop };
  if (s.kind === 'meal' && s.time != null) { const k = st.findIndex(x => x.time != null && x.time > s.time); if (k >= 0) { st.splice(k, 0, s); return trip; } }
  // A new sight goes next to the stop it is closest to, and before an evening meal or the night's stay,
  // so adding it costs the least extra travel.
  if (s.kind === 'place' && s.time == null && s.lat != null) {
    let k = -1, best = Infinity;
    st.forEach((x, i) => { if (x.lat == null) return; const d = kmBetween(x, s); if (d < best) { best = d; k = i; } });
    if (k >= 0) {
      let at = k + 1;
      const late = x => x && (x.kind === 'stay' || (x.kind === 'meal' && ((x.time ?? 0) >= 17 * 60 || /dinner|supper/i.test(`${x.note || ''} ${x.name}`))));
      if (late(st[k])) at = k;
      st.splice(at, 0, s); return trip;
    }
  }
  st.push(s); return trip;
}

// A new custom trip from parsed days. Places are found later (findStops).
export function newCustomTrip(title, parsed, uid, profileId) {
  const days = parsed.days.map(d => ({ town: d.town || '', date: d.date || null, stops: d.stops.map(s => ({ id: sid(), ...s })) }));
  const dates = days.map(d => d.date).filter(Boolean);
  return {
    id: uid, title: title || (days[0]?.town ? `${[...new Set(days.map(d => d.town).filter(Boolean))].slice(0, 3).join(', ')} trip` : 'My itinerary'),
    custom: { days, india: true }, start: { date: dates[0] || '' }, end: { date: dates[dates.length - 1] || '' },
    travellers: 1, pace: 'own plan', profileIds: profileId ? [profileId] : [], created: Date.now()
  };
}

// Shortest visiting order for one day. Stops with a set time, meals, stays and the first stop stay where
// they are; the free stops between them are reordered to cut ride distance. Returns km before and after.
export function bestOrder(trip, di) {
  const st = trip.custom.days[di].stops;
  const fixed = (s, i) => i === 0 || s.time != null || s.kind === 'meal' || s.kind === 'stay' || s.lat == null;
  const pathKm = list => list.slice(1).reduce((t, s, i) => t + kmBetween(list[i], s), 0);
  const before = pathKm(st.filter(s => s.lat != null));
  const out = [];
  let i = 0;
  while (i < st.length) {
    if (fixed(st[i], i)) { out.push(st[i]); i++; continue; }
    const run = []; while (i < st.length && !fixed(st[i], i)) run.push(st[i++]);
    const start = [...out].reverse().find(s => s.lat != null) || null, end = st.slice(i).find(s => s.lat != null) || null;
    const cost = order => { const l = [start, ...order, end].filter(Boolean); return pathKm(l); };
    let best = run;
    if (run.length <= 7) {
      const perm = (a, k = 0) => { if (k === a.length) { if (cost(a) < cost(best) - 1e-9) best = a.slice(); return; } for (let j = k; j < a.length; j++) { [a[k], a[j]] = [a[j], a[k]]; perm(a, k + 1); [a[k], a[j]] = [a[j], a[k]]; } };
      perm(run.slice());
    } else {
      // Nearest neighbour, then 2-opt until nothing improves.
      const left = run.slice(); best = []; let at = start || left.shift();
      if (!start) best.push(at);
      while (left.length) { left.sort((a, b) => kmBetween(at, a) - kmBetween(at, b)); at = left.shift(); best.push(at); }
      for (let improved = true; improved;) {
        improved = false;
        for (let a = 0; a < best.length - 1; a++) for (let b = a + 1; b < best.length; b++) {
          const c = best.slice(0, a).concat(best.slice(a, b + 1).reverse(), best.slice(b + 1));
          if (cost(c) < cost(best) - 1e-9) { best = c; improved = true; }
        }
      }
    }
    out.push(...best);
  }
  trip.custom.days[di].stops = out;
  return { before: Math.round(before * 10) / 10, after: Math.round(pathKm(out.filter(s => s.lat != null)) * 10) / 10 };
}

// A calendar file (.ics) to itinerary text: one line per day, each event as a stop with its time.
// The place is the event's location when it has one, else its title.
export function icsToText(ics) {
  const src = String(ics || '').replace(/\r\n[ \t]/g, '').replace(/\r/g, '');
  const un = v => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  const days = new Map();
  for (const block of src.split('BEGIN:VEVENT').slice(1)) {
    const body = block.split('END:VEVENT')[0];
    const get = k => { const m = body.match(new RegExp(`^${k}(?:;[^:\\n]*)?:(.*)$`, 'm')); return m ? un(m[1]) : ''; };
    const dt = get('DTSTART').match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2}))?/);
    if (!dt) continue;
    const date = `${dt[1]}-${dt[2]}-${dt[3]}`, time = dt[4] ? `${dt[4]}:${dt[5]}` : '';
    const loc = get('LOCATION').split(',')[0].trim(), title = get('SUMMARY');
    const name = (loc && loc.length > 2 ? loc : title).replace(/[,;]/g, ' ').trim();
    if (!name) continue;
    if (!days.has(date)) days.set(date, []);
    days.get(date).push({ time, name });
  }
  return [...days.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([d, list]) => `${d}: ${list.sort((a, b) => a.time.localeCompare(b.time)).map(x => `${x.name}${x.time ? ` ${x.time}` : ''}`).join(', ')}`).join('\n');
}
