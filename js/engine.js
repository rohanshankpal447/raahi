// Rule-based itinerary engine. Every placement carries the reasons it was made,
// so the UI can show a "Why" chip next to each choice.
import { addDays, diffDays, weekday, toMin, toHM, parseYmd, WD, fmtDay } from './ui.js';

const PACE = {
  light: { start: '08:30', end: '19:30', cap: 300, travelStart: '08:30', label: 'light' },
  medium: { start: '07:30', end: '20:30', cap: 450, travelStart: '07:30', label: 'medium' },
  intense: { start: '06:00', end: '22:00', cap: 600, travelStart: '07:00', label: 'intense' }
};
// Other words for the same pace, so a "relaxed" from a chat or an old trip never breaks a plan.
const PACE_OF = p => PACE[{ relaxed: 'light', slow: 'light', easy: 'light', packed: 'intense', fast: 'intense', busy: 'intense', normal: 'medium' }[p] || p] || PACE.medium;
const BUFFER = 20;        // minutes between stops in a town
const SAFARI_LEAD = 45;   // pickup before a safari slot
const STATION_BUF = 40;
const ARRIVE_SETTLE = 60; // after arriving by overnight train

const t = toMin;
const nameOf = (pack, id) => pack.towns.find(x => x.id === id)?.name || id;

const hillyAt = ({ lat, lng }) => lat != null && ((lat >= 29.6 && lat <= 37 && lng >= 73 && lng <= 81.2) || (lat >= 27 && lat <= 30.6 && lng > 81.2 && lng <= 88.3) || (lat >= 26.7 && lat <= 29.5 && lng > 88.3 && lng <= 97.5));

export function legBetween(pack, a, b) {
  if (a === b) return null;
  const l = pack.legs.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (l) return l;
  const A = pack.towns.find(x => x.id === a), B = pack.towns.find(x => x.id === b);
  if (!A || !B) return { km: 0, hrs: 0 };
  const R = 6371, rad = d => d * Math.PI / 180;
  const h = Math.sin(rad(B.lat - A.lat) / 2) ** 2 + Math.cos(rad(A.lat)) * Math.cos(rad(B.lat)) * Math.sin(rad(B.lng - A.lng) / 2) ** 2;
  // Mountain roads wind and climb: more road per straight km, and slower (an estimate).
  const hill = (A.hilly || hillyAt(A)) && (B.hilly || hillyAt(B));
  const km = Math.round(2 * R * Math.asin(Math.sqrt(h)) * (hill ? 1.8 : 1.35));
  return { km, hrs: Math.round(km / (hill ? 25 : 50) * 4) / 4, estimated: true, hill };
}

const closeOf = p => p.close || (p.sessions ? p.sessions[p.sessions.length - 1][1] : '23:59');
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const pct = x => Math.round(x * 100) + '%';

function score(p, prof) {
  const w = avg((p.cat || []).map(c => prof.weights[c] ?? 0.5));
  let s = p.prio + w * 2 + (p.gem && prof.gems ? 0.6 : 0) + (p.prio === 3 ? 1 : 0);
  const fb = prof.feedback?.[p.id];
  if (fb === 'like') s += 1; if (fb === 'skip') s -= 3;
  return s;
}

function interestReason(p, prof) {
  const cats = (p.cat || []).map(c => [c, prof.weights[c] ?? 0.5]).sort((a, b) => b[1] - a[1]).slice(0, 2);
  if (!cats.length) return '';
  return 'Matches your interests: ' + cats.map(([c, w]) => `${c} ${pct(w)}`).join(', ');
}

// Nights before, during and after events, filled with the chosen towns in order.
export function suggestRoute(pack, trip, prof) {
  const D = diffDays(trip.start.date, trip.end.date) + 1;
  const N = Math.max(0, D - 1);
  const nights = Array(N).fill(null);
  const notes = [];
  (trip.events || []).forEach(ev => {
    for (let i = 0; i < N; i++) {
      const d = addDays(trip.start.date, i);
      if (d >= ev.startDate && d < ev.endDate) nights[i] = ev.town;
    }
    notes.push(`${ev.title} fixes the nights from ${ev.startDate} to ${ev.endDate} in ${nameOf(pack, ev.town)}.`);
  });
  // Nights pinned by the traveller's own plans, like sleeping near the park before a 6:30 safari.
  Object.entries(trip.nightAt || {}).forEach(([d, town]) => {
    const i = diffDays(trip.start.date, d);
    if (i >= 0 && i < N && nights[i] === null && pack.towns.some(x => x.id === town)) {
      nights[i] = town;
      notes.push(`Night of ${d} in ${nameOf(pack, town)}: ${trip.nightWhy?.[d] || 'fixed by your plans'}.`);
    }
  });
  const free = nights.map((v, i) => v === null ? i : -1).filter(i => i >= 0);
  let towns = trip.towns.slice();
  const need = id => {
    const hrs = pack.places.filter(p => p.town === id && !p.onRoute && p.prio >= 2).reduce((s, p) => s + p.dur * (0.6 + avg((p.cat || []).map(c => prof.weights[c] ?? 0.5))), 0);
    return hrs / (PACE_OF(prof.pace).cap / 60);
  };
  // Short of nights: a town already slept in before the free nights needs no free one; nor, if still
  // short, does a town slept in after them (counting from the end of the route).
  if (free.length && free.length < towns.length) {
    const at = x => nights.map((v, i) => v === x ? i : -1).filter(i => i >= 0);
    let rest = towns.filter(x => !at(x).some(i => i < free[0]));
    for (let k = rest.length - 1; k >= 0 && rest.length > free.length; k--) if (at(rest[k]).some(i => i > free[free.length - 1])) rest.splice(k, 1);
    if (rest.length) towns = rest;
  }
  if (free.length < towns.length) {
    const drop = towns.slice().sort((a, b) => need(a) - need(b)).slice(0, towns.length - free.length);
    towns = towns.filter(x => !drop.includes(x));
    if (drop.length) notes.push(`Not enough free nights for ${drop.map(d => nameOf(pack, d)).join(', ')}: dropped the town with the least to see at your pace.`);
  }
  const count = Object.fromEntries(towns.map(x => [x, 1]));
  let left = free.length - towns.length;
  while (left > 0 && towns.length) {
    const best = towns.slice().sort((a, b) => (need(b) - count[b]) - (need(a) - count[a]))[0];
    count[best]++; left--;
  }
  const seq = towns.flatMap(x => Array(count[x]).fill(x));
  free.forEach((idx, k) => { nights[idx] = seq[k] ?? seq[seq.length - 1] ?? trip.start.town; });
  towns.forEach(x => notes.push(`${count[x]} night${count[x] > 1 ? 's' : ''} in ${nameOf(pack, x)}: about ${need(x).toFixed(1)} days of sights at your ${PACE_OF(prof.pace).label} pace.`));
  return { nights, notes };
}

// Busy-interval helpers
function free(busy, s, e) { return busy.every(b => e + BUFFER <= b.s || s >= b.e + BUFFER || (b.soft && (e <= b.s || s >= b.e))); }
// Weekdays a place is shut: from its hours, or from a tip such as "Closed on Fridays".
const WDX = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function closedDays(p) {
  const said = [...`${p.tip || ''} ${p.hoursText || ''}`.matchAll(/closed (?:on )?(?:every )?(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:days?)?\b/gi)]
    .map(m => WDX.indexOf(m[1].toLowerCase().slice(0, 3))).filter(d => d >= 0);
  return said.length ? [...new Set([...(p.closed || []), ...said])] : (p.closed || []);
}

function firstGap(busy, lo, hi, dur) {
  // Start on a five-minute mark: 17:05 reads better than 17:02.
  for (let s = Math.ceil(lo / 5) * 5; s + dur <= hi; s += 5) if (free(busy, s, s + dur)) return s;
  return null;
}

export function buildPlan(pack, trip, prof) {
  const pace = PACE_OF(prof.pace);
  const D = diffDays(trip.start.date, trip.end.date) + 1;
  const nights = trip.nights;
  const done = {};               // place id -> times scheduled
  const lastFail = {};           // place id -> reason it did not fit
  const visited = (prof.visited || []).map(s => s.toLowerCase());
  const pins = trip.pins || {};
  const pinName = {};
  const skips = new Set(trip.skip || []);
  const days = [];

  const month = parseYmd(trip.start.date).getMonth() + 1;
  const rise = t(pack.sun?.rise?.[month - 1] || '06:30');
  const set = t(pack.sun?.set?.[month - 1] || '18:00');

  const usable = (p, date) => {
    const m = parseYmd(date).getMonth() + 1;
    if (p.closedMonths?.includes(m)) return `Closed in ${['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m]}`;
    if (p.seasonMonths && !p.seasonMonths.includes(m)) return 'Out of season (worth it only in ' + p.seasonMonths.map(x => ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][x]).join(', ') + ')';
    if (skips.has(p.id)) return 'You removed this from the trip';
    if (closedDays(p).includes(weekday(date))) return `Closed on ${WD[weekday(date)]}`;
    if (visited.some(v => p.name.toLowerCase().includes(v) || v === p.town)) return 'You have been here before';
    if (prof.feedback?.[p.id] === 'skip') return 'You marked this "not for me" earlier';
    return '';
  };
  // One real place can sit in two towns' lists (a park between them): schedule it once.
  const nameKey = p => String(p.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const doneName = {}, doneOn = {};
  Object.entries(pins).forEach(([id, d]) => { const p = pack.places.find(x => x.id === id); if (p) pinName[nameKey(p)] = d; });
  // A second safari drive is for the trip's best park only, and never on the same day as the first.
  const twice = pack.places.filter(p => (p.repeat || 1) > 1).sort((a, b) => score(b, prof) - score(a, prof))[0] || null;
  const reps = p => (p.repeat || 1) > 1 && twice && nameKey(p) !== nameKey(twice) ? 1 : (p.repeat || 1);
  const remaining = p => (done[p.id] || 0) < reps(p) && (doneName[nameKey(p)] || 0) < reps(p);

  function place(dayCtx, p, ws, we) {
    const { busy, items, date } = dayCtx;
    const dur = Math.round(p.dur * 60);
    const why = [];
    const m = parseYmd(date).getMonth() + 1;
    const slots = p.slotsByMonth?.[m] || p.slots;
    if (slots) {
      for (const [a, b] of slots) {
        const s = t(a), e = t(b), lead = p.kind === 'safari' ? SAFARI_LEAD : 0;
        if (s - lead < ws || e > we) continue;
        if (s < t(pace.start) && !prof.earlyRiser) { lastFail[p.id] = `The ${a} slot is earlier than you like to start`; continue; }
        if (!free(busy, s - lead, e)) continue;
        busy.push({ s: s - lead, e, id: p.id });
        why.push(`Fixed slot ${a} to ${b}` + (lead ? `, pickup about ${lead} min before` : ''));
        if ((done[p.id] || 0) >= 1) why.push('Second drive in a different slot raises the odds of a sighting');
        return { s, e, why };
      }
      lastFail[p.id] = lastFail[p.id] || 'No fixed slot fits the free time';
      return null;
    }
    // Places with a midday break list their opening sessions; try each in turn.
    const sessions = p.sessions ? p.sessions.map(([a, b]) => [t(a), t(b)]) : [[t(p.open || '00:00'), t(p.close || '23:59')]];
    const strict = ['sunrise', 'sunset', 'evening'].includes(p.best);
    let pref = null, label = '';
    if (p.best === 'sunrise') { pref = [rise - 20, rise + 30]; label = `Best at sunrise (about ${toHM(rise)} this month)`; }
    if (p.best === 'morning') { pref = [0, t('10:30')]; label = 'Best in the morning light and cooler hours'; }
    if (p.best === 'afternoon') { pref = [t('12:00'), t('15:30')]; label = 'Planned for the afternoon'; }
    if (p.best === 'sunset') { const s0 = set - dur + 15; pref = [s0 - 30, s0 + 15]; label = `Timed for sunset (about ${toHM(set)} this month)`; }
    if (p.best === 'evening') { pref = [set + 15, t('21:00')]; label = 'An evening plan'; }
    const evening = p.kind === 'meal' || p.kind === 'show';
    // Only sunrise spots start in the dark: everything else waits for daylight.
    const dawn = p.best === 'sunrise' ? 0 : rise;
    // Dinner and shows may run past the sightseeing day, never past leaving town.
    const bound = ([a, b]) => [Math.max(ws, a, dawn), Math.min(evening ? Math.min(dayCtx.hardEnd ?? 1440, Math.max(we, t('22:30'))) : we, b)];
    let s = null;
    if (pref) for (const w of sessions) {
      const [lo, hi] = bound(w);
      const x = firstGap(busy, Math.max(lo, pref[0]), Math.min(hi, pref[1] + dur), dur);
      if (x !== null && x <= pref[1]) { s = x; why.push(label); break; }
    }
    if (s === null && strict) { lastFail[p.id] = `${label}, and that time was never free in this town`; return null; }
    if (s === null) for (const w of sessions) {
      const [lo, hi] = bound(w);
      const x = firstGap(busy, lo, hi, dur);
      if (x !== null) { s = x; if (pref && p.best !== 'afternoon') why.push(`${label}, but that time was taken, so it moved to the next free gap`); break; }
    }
    const hoursTxt = p.sessions ? p.sessions.map(([a, b]) => `${a} to ${b}`).join(' and ') : (p.open && p.close ? `${p.open} to ${p.close}` : '');
    if (s === null) { lastFail[p.id] = `Needs ${p.dur} h${hoursTxt ? ' within ' + hoursTxt : ''}; not enough free time`; return null; }
    busy.push({ s, e: s + dur, id: p.id });
    if (hoursTxt) why.push(`Open ${hoursTxt}`);
    return { s, e: s + dur, why };
  }

  function fillTown(dayCtx, town, ws, we, opts = {}) {
    const timed = p => p.slots || p.slotsByMonth || ['sunrise', 'sunset', 'evening'].includes(p.best);
    const all = pack.places.filter(p => p.town === town && !p.onRoute && remaining(p))
      .map(p => ({ p, sc: score(p, prof) })).sort((a, b) => b.sc - a.sc);
    // Pass 1 books time-critical stops (fixed slots, sunrise, sunset) so flexible ones flow around them.
    const pinnedHere = x => pins[x.p.id] === dayCtx.date;
    // A place pinned to another day stays off this one, and so do its copies in a nearby town's list.
    const pinnedElse = x => (pins[x.p.id] && pins[x.p.id] !== dayCtx.date) || (!pins[x.p.id] && pinName[nameKey(x.p)] && pinName[nameKey(x.p)] !== dayCtx.date);
    const rest = all.filter(x => !pinnedHere(x) && !pinnedElse(x));
    const must = x => x.p.prio >= 3, keen = x => x.p.prio >= 2 || (x.p.gem && prof.gems);
    // Order: your own additions, timed must-sees, other must-sees (earliest closing first, then longest),
    // timed good stops (sunset and sunrise spots), then everything else by score.
    const mustFlex = rest.filter(x => must(x) && !timed(x.p)).sort((a, b) => closeOf(a.p).localeCompare(closeOf(b.p)) || b.p.dur - a.p.dur);
    const tag = (list, k) => list.map(x => ({ ...x, k }));
    const cands = [...tag(all.filter(pinnedHere), 'pin'), ...tag(rest.filter(x => must(x) && timed(x.p)), 'mt'), ...tag(mustFlex, 'flex'),
      ...tag(rest.filter(x => !must(x) && keen(x) && timed(x.p)), 'kt'), ...tag(rest.filter(x => !must(x) && !(keen(x) && timed(x.p))), 'rest')];
    // While flexible must-sees are placed, hold the sunrise and sunset windows of good timed stops so they are not crowded out.
    const resv = rest.filter(x => !must(x) && keen(x) && timed(x.p) && remaining(x.p) && !usable(x.p, dayCtx.date)).flatMap(x => {
      const d = x.p.dur * 60;
      if (x.p.best === 'sunrise') return [{ s: rise - 20, e: rise + d, soft: true, id: 'resv' }];
      if (x.p.best === 'sunset') return [{ s: set - d - 15, e: set + 30, soft: true, id: 'resv' }];
      return [];
    });
    const hold = on => { dayCtx.busy = dayCtx.busy.filter(b => b.id !== 'resv'); if (on) dayCtx.busy.push(...resv); };
    for (const { p, k } of cands) {
      hold(k === 'flex');
      if (!remaining(p)) continue;
      if (doneOn[nameKey(p)] === dayCtx.date) continue;
      const mine = pins[p.id] === dayCtx.date;
      if (!mine && opts.morningOnly && !(p.slots || p.slotsByMonth || ['sunrise', 'morning'].includes(p.best) || p.prio >= 3)) continue;
      if (!mine && opts.morningOnly && p.prio < 2 && !(p.gem && prof.gems && p.best === 'sunrise')) continue;
      const bad = usable(p, dayCtx.date);
      if (bad) { lastFail[p.id] = bad; continue; }
      const isMeal = p.kind === 'meal' || p.kind === 'show';
      if (!mine && p.kind === 'meal' && dayCtx.items.some(x => x.place?.kind === 'meal')) { lastFail[p.id] = 'One food pick a day is planned; this one is an option'; continue; }
      if (!mine && !isMeal && dayCtx.used + p.dur * 60 > pace.cap && p.prio < 3) { lastFail[p.id] = `Your ${pace.label} pace caps the day at about ${pace.cap / 60} h of sights`; continue; }
      let r = place(dayCtx, p, ws, we);
      if (!r && k === 'flex' && resv.length) { hold(false); r = place(dayCtx, p, ws, we); }
      if (!r) continue;
      if (!isMeal) dayCtx.used += r.e - r.s;
      done[p.id] = (done[p.id] || 0) + 1; doneName[nameKey(p)] = (doneName[nameKey(p)] || 0) + 1; doneOn[nameKey(p)] = dayCtx.date;
      const why = [mine ? 'You added this to this day' : '', interestReason(p, prof), p.prio === 3 ? `Must-see in ${nameOf(pack, town)}` : '', p.gem && prof.gems ? 'Hidden gem: your profile likes quieter places' : '', ...r.why, p.why].filter(Boolean);
      dayCtx.items.push({ s: r.s, e: r.e, kind: p.kind === 'safari' ? 'safari' : p.kind === 'meal' ? 'meal' : 'place', title: p.name, place: p, why, pinned: mine });
    }
    hold(false);
  }

  for (let i = 0; i < D; i++) {
    const date = addDays(trip.start.date, i);
    const first = i === 0, last = i === D - 1;
    const from = first ? trip.start.town : nights[i - 1];
    const to = last ? trip.end.town : nights[i];
    const ctx = { date, from, to, busy: [], items: [], used: 0, notes: [], gapIdeas: [] };
    const rest = (trip.rest || []).includes(date);
    const fill = (...a) => { if (!rest) fillTown(...a); };
    let ws = t(prof.earlyRiser ? '05:45' : pace.start), we = t(pace.end);

    if (first && trip.start.time) {
      ws = Math.max(ws, t(trip.start.time) + ARRIVE_SETTLE);
      ctx.items.push({ s: t(trip.start.time), e: t(trip.start.time), kind: 'travel', title: `Arrive ${trip.start.label || nameOf(pack, from)}`, why: ['Settle in and freshen up for an hour after an overnight journey'] });
    }

    // Events block time.
    (trip.events || []).forEach(ev => {
      if (date < ev.startDate || date > ev.endDate) return;
      const s = date === ev.startDate ? t(ev.startTime) - (ev.prepHrs ?? 2) * 60 : 0;
      const e = date === ev.endDate ? t(ev.endTime) : 24 * 60;
      ctx.busy.push({ s, e, id: 'event' });
      if (date === ev.startDate) ctx.items.push({ s, e: t(ev.startTime), kind: 'event', title: (ev.prepHrs ?? 2) < 1 ? 'Get to the start point' : 'Rest and get ready', why: [`${Math.round((ev.prepHrs ?? 2) * 60)} min buffer before ${ev.title}`] });
      ctx.items.push({ s: date === ev.startDate ? t(ev.startTime) : Math.max(s, t('08:00')), e, kind: 'event', title: date === ev.startDate ? (ev.startDate === ev.endDate ? `${ev.title}, ${ev.startTime} to ${ev.endTime}` : `${ev.title} begins`) : date === ev.endDate ? `${ev.title} until ${ev.endTime}` : `${ev.title} (all day)`, why: ['Fixed by you', ev.note].filter(Boolean), town: ev.town });
      ctx.event = ev;
    });

    // A fixed midday lunch on days spent in one town, so sights flow around it.
    const holdLunch = (lo, hi) => {
      if (rest || lo > t('12:30') || hi < t('14:30') || ctx.busy.some(b => b.s < t('13:45') && b.e > t('13:00'))) return;
      ctx.busy.push({ s: t('13:00'), e: t('13:45'), id: 'lunch', soft: true });
      ctx.items.push({ s: t('13:00'), e: t('13:45'), kind: 'meal', title: 'Lunch', why: ['Kept free so the day has a proper break'] });
    };

    // Drive from one town to the next, with morning plans before and the new town after.
    const moveDay = (from, to, ws, we) => {
      const leg = legBetween(pack, from, to);
      const fromTown = pack.towns.find(x => x.id === from) || { lat: 0, lng: 0 };
      const d2 = p => (p.lat - fromTown.lat) ** 2 + (p.lng - fromTown.lng) ** 2;
      const stops = rest ? [] : pack.places.filter(p => p.onRoute && p.onRoute === leg.route && remaining(p) && !usable(p, date) && score(p, prof) >= 3.2).sort((a, b) => d2(a) - d2(b));
      // Stops on the road only while they still let you arrive before the day ends (a train to catch).
      const slack = we - 60 - (Math.max(t(pace.travelStart), ws) + leg.hrs * 60);
      while (stops.length && stops.reduce((s, p) => s + p.dur * 60 + 15, 0) > slack) stops.pop();
      let stopMins = stops.reduce((s, p) => s + p.dur * 60 + 15, 0);
      let legMins = leg.hrs * 60 + stopMins;
      // Latest arrival: before an event's prep, or early enough for the best sight in the next town.
      const evBusy = ctx.busy.find(b => b.id === 'event');
      const topNext = pack.places.filter(p => p.town === to && !p.onRoute && p.prio === 3 && remaining(p) && !usable(p, date) && (p.close || p.sessions) && !p.slots && !p.slotsByMonth)
        .sort((a, b) => b.dur - a.dur)[0];
      let latestArr = Math.min(t('17:00'), we - 60); let arrWhy = 'Arrive with daylight left';
      if (topNext) { let x = t(closeOf(topNext)) - topNext.dur * 60 - 45; if (x >= t('11:45') && x <= t('15:15')) x -= 45; if (x < latestArr) { latestArr = x; arrWhy = `Arrive by ${toHM(x)} to fit ${topNext.name} (${topNext.dur} h, closes ${closeOf(topNext)})`; } }
      // An event in the town you leave (a morning safari) comes before the drive; one in the next town after it.
      const evHere = evBusy && ctx.event && ctx.event.town === from && ctx.event.town !== to;
      if (evBusy && !evHere && evBusy.s - 30 < latestArr) { latestArr = evBusy.s - 30; arrWhy = `Arrive by ${toHM(latestArr)}, before the event prep`; }
      const latestDep = latestArr - legMins;
      fill(ctx, from, ws, latestDep - 30, { morningOnly: true });
      const lastEnd = Math.max(0, ...ctx.items.filter(x => x.kind !== 'travel' && x.kind !== 'event').map(x => x.e), evHere ? evBusy.e : 0);
      let dep = Math.max(t(pace.travelStart), lastEnd ? lastEnd + 30 : 0, ws);
      if (dep > latestDep && !evHere) dep = Math.max(lastEnd + 15, ws);
      // A late start leaves less daylight on the road: drop stops that would run past the day.
      while (stops.length && dep + leg.hrs * 60 + stopMins > Math.min(we, t('21:00'))) { stops.pop(); stopMins = stops.reduce((s, p) => s + p.dur * 60 + 15, 0); legMins = leg.hrs * 60 + stopMins; }
      let cur = dep;
      const legWhy = [evHere ? `Leave after ${ctx.event.title} in ${nameOf(pack, from)}` : arrWhy, lastEnd ? `Leave after the morning plans in ${nameOf(pack, from)}` : `Early start to make the most of ${nameOf(pack, to)}`].filter((x, i, a) => a.indexOf(x) === i);
      if (leg.estimated) legWhy.push('Drive time estimated from distance; check Google Maps');
      ctx.items.push({ s: cur, e: cur + leg.hrs * 60 + stopMins, kind: 'travel', fromName: nameOf(pack, from), toName: nameOf(pack, to), title: `Drive ${nameOf(pack, from)} to ${nameOf(pack, to)} (${leg.km} km, about ${leg.hrs} h${stops.length ? ' plus stops' : ''})`, why: legWhy, from, to });
      const drive = leg.hrs * 60 / (stops.length + 1);
      stops.forEach(p => {
        cur += drive;
        done[p.id] = (done[p.id] || 0) + 1; doneName[nameKey(p)] = (doneName[nameKey(p)] || 0) + 1;
        ctx.items.push({ s: cur, e: cur + p.dur * 60, kind: 'place', title: p.name, place: p, why: [p.detour ? `On the way from ${nameOf(pack, from)} to ${nameOf(pack, to)}: about ${p.detour} km there and back off the road` : `On the ${nameOf(pack, from)} to ${nameOf(pack, to)} road: no detour`, interestReason(p, prof), p.gem && prof.gems ? 'Hidden gem: your profile likes quieter places' : '', p.why].filter(Boolean) });
        cur += p.dur * 60 + 15;
      });
      const arrive = dep + legMins;
      ctx.busy.push({ s: dep, e: arrive, id: 'leg' });
      let from2 = arrive + 30;
      if (arrive >= t('11:45') && arrive <= t('14:30') && arrive + 60 <= we && !ctx.busy.some(b => b.id !== 'leg' && b.s < arrive + 60 && b.e > arrive + 15)) {
        ctx.busy.push({ s: arrive + 15, e: arrive + 60, id: 'lunch' });
        ctx.items.push({ s: arrive + 15, e: arrive + 60, kind: 'meal', title: `Lunch on arrival in ${nameOf(pack, to)}`, why: ['You arrive around midday, so eat before sightseeing'] });
        from2 = arrive + 60;
      } else if (arrive < t('11:45')) holdLunch(from2, we);
      fill(ctx, to, from2, we);
    };

    if (last && trip.end.time) {
      const endT = t(trip.end.time);
      // Your own car leaves when you are ready; a train or bus needs time at the station.
      // A station outside town (reach: minutes to get there) needs that ride plus 30 minutes there.
      const reach = +trip.end.reach || 0;
      ctx.hardEnd = endT - (reach ? reach + 30 : ['car', 'bike'].includes(trip.retMode) ? 15 : STATION_BUF);
      const STATION_BUFFER = reach ? reach + 30 : ['car', 'bike'].includes(trip.retMode) ? 15 : STATION_BUF;
      const leg = legBetween(pack, from, to);
      ctx.items.push({ s: endT, e: endT, kind: 'travel', title: `Depart ${trip.end.label || nameOf(pack, to)}`, why: [trip.retTrain ? `${[trip.retTrain.number, trip.retTrain.name].filter(Boolean).join(' ')}, the train you picked` : 'Fixed by you'] });
      if (reach) {
        ctx.items.push({ s: endT - STATION_BUFFER, e: endT - 30, kind: 'travel', title: `Head to ${trip.end.label || 'the station'}`, why: [`About ${reach} min away (an estimate), then 30 min at the station before the ${trip.end.time} departure`] });
        ctx.busy.push({ s: endT - STATION_BUFFER, e: endT, id: 'station' });
      }
      const toHasStuff = leg && !ctx.event && pack.places.some(p => p.town === to && !p.onRoute && remaining(p) && !usable(p, date));
      // The drive to the departure town does not fit before you leave: say so plainly instead of a night drive.
      if (leg && endT - STATION_BUFFER - leg.hrs * 60 < ws) {
        ctx.items.push({ s: Math.max(0, endT - 1), e: Math.max(0, endT - 1), kind: 'warn', title: `Not enough time to reach ${nameOf(pack, to)} by ${trip.end.time}`, why: [`The drive from ${nameOf(pack, from)} takes about ${leg.hrs} h${leg.road ? '' : ' (an estimate)'}, and you are there from ${toHM(ws)}.`, `Spend the last night in ${nameOf(pack, to)}, or leave later.`] });
        we = ws;
      } else if (toHasStuff) {
        // Move to the departure town early and use the time there.
        ctx.busy.push({ s: endT - STATION_BUFFER, e: endT, id: 'station' });
        we = Math.min(we, endT - STATION_BUFFER - 30);
        moveDay(from, to, ws, we);
      } else {
        const depT = endT - STATION_BUFFER - (leg ? leg.hrs * 60 : 0);
        if (leg) {
          ctx.busy.push({ s: depT, e: endT, id: 'leg' });
          ctx.items.push({ s: depT, e: depT + leg.hrs * 60, kind: 'travel', title: `Drive to ${trip.end.label || nameOf(pack, to)} (${leg.km} km)`, why: [`Arrive ${STATION_BUFFER} min before the ${trip.end.time} departure`, ctx.event ? `Leave after ${ctx.event.title}` : `Nothing left to see in ${nameOf(pack, to)}, so you stay in ${nameOf(pack, from)} longer`], from, to });
        }
        we = Math.min(we, depT - 30);
        holdLunch(ws, we);
        fill(ctx, from, ws, we);
      }
    } else if (from !== to) {
      moveDay(from, to, ws, we);
    } else {
      holdLunch(ws, we);
      fill(ctx, to, ws, we);
    }
    if (rest) ctx.items.push({ s: Math.max(ws, t('09:00')), e: Math.max(ws, t('09:00')), kind: 'rest', title: 'Rest day: nothing booked', why: ['You marked this a rest day. Only fixed things (travel, events) stay.'] });

    // Lunch where there is a gap around midday and the day is not on the road.
    const hadLunch = ctx.busy.some(b => b.id === 'lunch');
    // Only inside the hours you are actually there: not before you arrive or after you leave.
    const lunchBusy = ctx.busy.filter(b => b.id !== 'leg');
    let lunch = hadLunch ? null : firstGap(lunchBusy, Math.max(t('12:15'), ws), Math.min(t('15:00'), we), 45);
    if (lunch === null && !hadLunch && we >= t('12:00')) lunch = firstGap(lunchBusy, Math.max(t('11:15'), ws), Math.min(we, t('12:30')), 45);
    let quick = false;
    if (lunch === null && !hadLunch) { lunch = firstGap(lunchBusy, Math.max(t('12:00'), ws), Math.min(t('15:30'), we), 30); quick = lunch !== null; }
    const onRoad = ctx.busy.some(b => b.id === 'leg' && b.s < t('14:00') && b.e > t('12:30'));
    const evAll = ctx.busy.some(b => b.id === 'event' && b.s <= t('12:00') && b.e >= t('15:00'));
    if (!rest && lunch !== null && !onRoad && !evAll && ctx.items.some(x => x.kind !== 'travel')) {
      ctx.items.push({ s: lunch, e: lunch + (quick ? 30 : 45), kind: 'meal', title: quick ? 'Quick lunch' : 'Lunch break', why: [quick ? 'The day is full, so only a 30 minute gap is free: eat close by' : lunch < t('12:15') ? 'An early lunch, before the afternoon gets busy or you leave' : 'First 45 minute gap after midday'] });
    }

    // Short sights to slot into gaps on event days.
    if (ctx.event || rest) {
      ctx.gapIdeas = pack.places.filter(p => p.town === (ctx.event ? ctx.event.town : to) && !p.onRoute && remaining(p) && p.dur <= 1 && !usable(p, date) && !p.slots && !p.slotsByMonth)
        .sort((a, b) => score(b, prof) - score(a, prof)).slice(0, 4);
    }
    ctx.items.sort((a, b) => a.s - b.s || (a.kind === 'travel' ? -1 : 1));
    days.push({ date, from, to, items: ctx.items, gapIdeas: ctx.gapIdeas, event: ctx.event || null, rest, used: ctx.used });
  }

  const chosen = new Set([...nights, trip.start.town, trip.end.town]);
  Object.entries(pins).forEach(([id, d]) => { if (!done[id]) lastFail[id] = `You added this to ${fmtDay(d)}, but it did not fit that day: ${lastFail[id] || 'you are not in that town then'}`; });
  const removed = pack.places.filter(p => skips.has(p.id));
  const leftovers = pack.places.filter(p => chosen.has(p.town) && !p.onRoute && !done[p.id] && !doneName[nameKey(p)] && !skips.has(p.id) && (p.prio >= 2 || (p.gem && prof.gems) || pins[p.id]))
    .filter(p => !days.some(d => d.gapIdeas.some(g => g.id === p.id)))
    .map(p => ({ place: p, why: lastFail[p.id] || usable(p, trip.start.date) || 'Lower priority for your interests than what was planned' }));
  return { days, leftovers, removed };
}

export const PACES = PACE;
