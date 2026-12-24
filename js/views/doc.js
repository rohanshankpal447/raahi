// The whole trip as one clean document, ready to save as a PDF. Every place, ride, booking and
// search is a live link in the PDF. Works for trips Raahi planned and for itineraries you pasted.
import * as S from '../store.js';
import { staticMap } from '../staticmap.js';
import { esc, fmtDay, fmtLong, toHM, addDays, diffDays, inr, today, enc } from '../ui.js';
import { loadModel } from './tripmap.js';
import { legInfo, legLinks } from '../tripgeo.js';
import { bookingPlan, LEVELS } from '../booking.js';
import * as C from '../connectors.js';
import { maps } from '../links.js';
import { langForRegion, langFor, phraseList, hearIt, sosFor } from '../phrases.js';
import { shown, loadRates, CURRENCIES, rateInfo } from '../fx.js';
import { costLines, travellerProfile, bookAheadRows } from './trip.js';
import { roadRoute, footRoute } from '../live/route.js';
import { kmBetween } from '../tripgeo.js';
import { whereIs } from '../live/where.js';
import { briefCached } from '../live/brief.js';

const noteKey = s => String(s.name || '').trim().toLowerCase().slice(0, 80);
const within = (p, ms, fallback = null) => Promise.race([p.catch(() => fallback), new Promise(r => setTimeout(() => r(fallback), ms))]);
const ll = s => `${(+s.lat).toFixed(6)},${(+s.lng).toFixed(6)}`;

export async function render(el, r) {
  const trip = S.getTrip(r.id);
  if (!trip) { el.innerHTML = '<div class="wrap band"><h2>Trip not found</h2><p><a href="#/">Your trips</a></p></div>'; return; }
  el.innerHTML = `<section class="band"><div class="wrap"><div class="card loading"><p id="ld">Putting the trip document together.</p></div></div></section>`;
  let M;
  try { M = await loadModel(trip, m => { const x = document.getElementById('ld'); if (x) x.textContent = m; }); }
  catch (e) { el.innerHTML = `<section class="band"><div class="wrap"><h2>Could not load the trip</h2><p>${esc(e.message || e)}</p><p><a class="ghost" href="#/">Back</a></p></div></section>`; return; }
  if (shown() !== 'INR') await within(loadRates(), 6000);

  const india = M.india !== false;
  // Real road distances where the routing service answers quickly; estimates otherwise.
  await within(Promise.all(M.days.map(async d => {
    const pts = d.stops.filter(s => s.lat != null);
    if (pts.length < 2 || pts.length > 25 || d.legs.some(l => l.short === 'Long')) return;
    const rr = await roadRoute(pts);
    if (!rr || rr.length !== d.legs.length) return;
    for (const [i, l] of d.legs.entries()) {
      const A = d.stops[l.from], B = d.stops[l.to], air = kmBetween(A, B);
      // Same rule as the map: where the car road loops far round a short hop, walk the footpath.
      if (air <= 3 && rr[i].km >= 2.5 * air + 0.5) {
        const f = await footRoute(A, B);
        if (f && f.km < 0.6 * rr[i].km && f.km <= 4) { Object.assign(l, { mode: 'Walk', short: 'Walk', min: f.min, cost: 0, km: f.km, road: true }); continue; }
      }
      Object.assign(l, legInfo(A, B, { india, roadKm: rr[i].km }), { km: rr[i].km, road: true });
    }
  })), 7000);

  // Where each day is, for phrases and emergency numbers.
  const regionOf = name => (trip.dests || []).find(x => x.name === name || name?.startsWith(x.name))?.region || '';
  const places = await within(Promise.all(M.days.map(async (d, i) => {
    const town = M.town(i);
    const reg = regionOf(town);
    if (reg) return { town, ...splitRegion(reg) };
    const c = d.stops.find(s => s.lat != null);
    const w = c ? await within(whereIs(c.lat, c.lng), 5000) : null;
    return { town, state: w?.state || '', country: w?.country || (india ? 'India' : '') };
  })), 9000, M.days.map((d, i) => ({ town: M.town(i), state: '', country: india ? 'India' : '' })));

  document.title = `${trip.title} · Raahi trip plan`;
  const restore = () => { document.title = 'Raahi trip planner'; removeEventListener('hashchange', restore); };
  addEventListener('hashchange', restore);

  el.innerHTML = page(trip, M, places, r);
  el.querySelector('#doc-print')?.addEventListener('click', () => print());
  if (r.query.print === '1') setTimeout(() => print(), 700);
}

// One line for the journey from home to the first base, or from the last base home.
function homeLine(trip, M, dir) {
  const h = trip.home; if (!h?.name || h.lat == null) return '';
  const d = dir === 'out' ? M.days[0] : M.days[M.days.length - 1];
  // The base the traveller starts from or leaves from, not whatever stop the day ends at.
  const base = !M.custom && M.pack ? M.pack.towns.find(t => t.id === (dir === 'out' ? trip.start?.town : trip.end?.town)) : null;
  const p = base || (d && (dir === 'out' ? d.stops.find(s => s.lat != null) : [...d.stops].reverse().find(s => s.lat != null)));
  if (!p || kmBetween(h, p) < 15) return '';
  const road = Math.round(kmBetween(h, p) * 1.25);
  const said = dir === 'out' ? trip.outMode : trip.retMode;
  const when = dir === 'out' ? (trip.outDate ? ` Leave ${fmtDay(trip.outDate)}${trip.outTime ? ` at ${trip.outTime}` : ''}${trip.start?.time ? `, arrive by ${trip.start.time}` : ''}.` : '') : (trip.end?.date ? ` Leave ${fmtDay(trip.end.date)}${trip.end.time ? ` at ${trip.end.time}` : ''}.` : '');
  const how = said ? `by ${{ train: 'train', flight: 'air', bus: 'bus', car: 'road' }[said] || said}, as planned` : road < 250 ? 'best by road' : road < 700 ? 'best by train or bus' : 'best by flight or overnight train';
  const [a, b] = dir === 'out' ? [h, p] : [p, h];
  const ll = x => `${(+x.lat).toFixed(5)},${(+x.lng).toFixed(5)}`;
  return `<p class="d-home"><b>${dir === 'out' ? 'Getting there' : 'Back home'}:</b> ${esc(a.name)} to ${esc(dir === 'out' ? (M.town(0) || b.name) : b.name)}, about ${road} km, ${how}.${esc(when)} <a href="https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=transit&hl=en">Bus or train</a> · <a href="https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=driving&hl=en">Drive</a> · <a href="https://www.rome2rio.com/map/${encodeURIComponent(a.name)}/${encodeURIComponent(dir === 'out' ? (M.town(0) || b.name) : b.name)}">Every way there</a></p>`;
}

const splitRegion = reg => { const p = reg.split(',').map(x => x.trim()); return { state: p.length > 1 ? p[p.length - 2] : '', country: p[p.length - 1] || '' }; };

function page(trip, M, places, r) {
  const prof = M.custom ? S.active() : travellerProfile(trip);
  const days = M.days;
  const first = days[0]?.date || trip.start?.date, last = days[days.length - 1]?.date || trip.end?.date;
  const towns = [...new Set(days.map((d, i) => M.town(i)).filter(Boolean))];
  const share = (() => { const t = { ...trip }; delete t.profileIds; return `${location.origin}${location.pathname}#/trip/import?d=${enc(t)}`; })();
  const n = Math.max(1, trip.travellers || 1);
  const notes = trip.mynotes || {};

  // Bookings: what to buy ahead, from the same rules as the trip page.
  const planLike = M.plan || { days: days.map(d => ({ date: d.date, items: d.stops.filter(s => s.kind !== 'stay' && s.kind !== 'travel').map(s => ({ place: { name: s.name, q: s.place?.q, kind: s.kind, ...(s.place || {}) } })) })) };
  const bp = bookingPlan(planLike, today());
  const tours = C.list('activities', 'link');

  const glance = days.map((d, i) => {
    const sights = d.stops.filter(s => s.kind !== 'stay' && s.kind !== 'travel' && !s.eat).map(s => s.kind === 'event' ? s.name.replace(/ begins$/, '') : s.name);
    return `<tr><td>Day ${i + 1}</td><td>${esc(d.date ? fmtDay(d.date) : '')}</td><td>${esc(M.town(i) || '')}</td><td>${esc(sights.slice(0, 4).join(', ') || 'Rest and travel')}${sights.length > 4 ? ` and ${sights.length - 4} more` : ''}</td></tr>`;
  }).join('');

  const dayHtml = days.map((d, i) => {
    const pts = d.stops.filter(s => s.lat != null);
    const route = pts.length > 1 ? `https://www.google.com/maps/dir/?api=1&origin=${ll(pts[0])}&destination=${ll(pts[pts.length - 1])}${pts.length > 2 ? `&waypoints=${pts.slice(1, -1).slice(0, 9).map(ll).join('%7C')}` : ''}&travelmode=driving&hl=en` : '';
    const moving = d.legs.reduce((a, l) => ({ min: a.min + (+l.min || 0), cost: a.cost + (+l.cost || 0) }), { min: 0, cost: 0 });
    // Numbers on the day map match the numbers in the list.
    let num = 0;
    const numOf = new Map(d.stops.map(s => [s, s.lat != null && s.kind !== 'travel' ? ++num : null]));
    const dayMap = staticMap(d.stops.filter(s => numOf.get(s)).map(s => ({ lat: s.lat, lng: s.lng, n: numOf.get(s), home: false })), { w: 230, h: 150, title: `Day ${i + 1} map` });
    const rows = d.stops.map((s, k) => {
      const leg = d.legs[k - 1];
      const legRow = leg && d.stops[k - 1].lat != null && s.lat != null ? (() => {
        const L = legLinks(d.stops[k - 1], s, leg, { india: M.india });
        return `<tr class="d-leg"><td></td><td colspan="2">${esc(leg.short)} ${esc(leg.min)} min · ${esc(leg.km)} km${leg.road ? (leg.short === 'Walk' ? ' on foot' : ' by road') : ''}${leg.cost ? ` · about ${esc(inr(leg.cost))}` : leg.cost === 0 ? ' · free' : ''} · <a href="${esc(L.directions)}">Directions</a>${L.transit ? ` · <a href="${esc(L.transit)}">Bus or metro</a>` : ''}${L.uber ? ` · <a href="${esc(L.uber)}">Uber</a>` : ''}${L.ola ? ` · <a href="${esc(L.ola)}">Ola</a>` : ''}</td></tr>`;
      })() : '';
      const p = s.place || {};
      const t = s.at ?? s.time;
      const link = p.gUrl || (s.lat != null && s.kind === 'stay' ? `https://www.google.com/maps/search/?api=1&query=${ll(s)}&hl=en` : maps(p.q || `${s.name} ${M.town(i) || ''}`.trim()));
      const need = s.kind === 'stay' || s.kind === 'travel' ? null : bp.rows.find(x => (x.place.name || '').toLowerCase() === (s.name || '').toLowerCase());
      const tour = need && (need.level === 'week' || need.level === 'open') && tours[0] ? tours[0].url({ query: `${s.name} ${M.town(i) || ''}`.trim() }) : '';
      const bits = [
        s.eat ? `<span class="d-tag">${esc(s.note || 'Meal')}</span>` : '',
        need ? `<span class="d-tag d-${esc(need.level)}">${esc(LEVELS[need.level].short)}${need.by && (need.level === 'open' || need.level === 'week' || need.level === 'day') ? ` by ${esc(fmtDay(need.by))}` : ''}</span>` : '',
        need?.url ? `<a href="${esc(need.url)}">Official booking: ${esc(need.site || 'site')}</a>` : '',
        tour ? `<a href="${esc(tour)}">Tickets and tours on ${esc(tours[0].name)}</a>` : '',
        p.rating ? `${esc(p.rating)} on Google` : ''
      ].filter(Boolean).join(' · ');
      const sub = [p.tip, p.fee ? `Entry: ${p.fee}` : '', p.blurb && !p.tip ? p.blurb : ''].filter(Boolean).join(' ');
      const mine = notes[noteKey(s)] || (p.id && trip.notes?.[p.id]) || '';
      return `${legRow}<tr class="d-stop"><td class="d-t">${t != null ? esc(toHM(t)) : ''}${s.end && s.end !== t && s.end < 1440 ? `<br><span>to ${esc(toHM(s.end))}</span>` : ''}</td>
        <td>${numOf.get(s) ? `<b class="d-n">${numOf.get(s)}</b>` : ''}<a class="d-name" href="${esc(link)}">${esc(s.kind === 'stay' ? s.name : s.kind === 'travel' ? `Arrive in ${s.name}` : s.name)}</a>${bits ? `<div class="d-bits">${bits}</div>` : ''}${sub ? `<div class="d-sub">${esc(sub.slice(0, 240))}</div>` : ''}${mine ? `<div class="d-note">My note: ${esc(mine)}</div>` : ''}</td></tr>`;
    }).join('');
    return `<section class="d-day" id="d${i}">${dayMap ? `<div class="d-dmap">${dayMap}</div>` : ''}<h2><span>Day ${i + 1}</span> ${esc(d.date ? fmtLong(d.date) : '')}${M.town(i) ? ` · ${esc(M.town(i))}` : ''}</h2>
      <p class="d-daymeta">${d.stops.filter(s => s.kind !== 'stay').length} stops · ${Math.round(moving.min)} min moving${moving.cost ? ` · rides about ${esc(inr(moving.cost))}` : ''}${route ? ` · <a href="${esc(route)}">Day route in Google Maps</a>` : ''}</p>
      <table class="d-tl"><tbody>${rows}</tbody></table></section>`;
  }).join('');

  // Stays: consecutive nights in one town.
  const stays = [];
  if (!M.custom && trip.nights?.length) trip.nights.forEach((t, i) => { const name = M.pack?.towns.find(x => x.id === t)?.name || t, date = addDays(trip.start.date, i); const lastS = stays[stays.length - 1]; if (lastS && lastS.town === name) lastS.out = addDays(date, 1); else stays.push({ town: name, in: date, out: addDays(date, 1) }); });
  else days.slice(0, -1).forEach((d, i) => { const name = M.town(i); if (!name || !d.date) return; const lastS = stays[stays.length - 1]; if (lastS && lastS.town === name) lastS.out = addDays(d.date, 1); else stays.push({ town: name, in: d.date, out: addDays(d.date, 1) }); });
  const stayLinks = C.list('stays', 'link').slice(0, 3);
  const staysHtml = stays.length ? `<section class="d-sec"><h2>Where to stay</h2><table class="d-tab"><thead><tr><th>Town</th><th>Nights</th><th>Search stays</th></tr></thead><tbody>${stays.map(x => `<tr><td>${esc(x.town)}</td><td>${esc(fmtDay(x.in))} to ${esc(fmtDay(x.out))} (${diffDays(x.in, x.out)})</td><td>${stayLinks.map(p => `<a href="${esc(p.url({ city: x.town, inD: x.in, outD: x.out, rooms: Math.ceil(n / 2), adults: n }))}">${esc(p.name)}</a>`).join(' · ')}</td></tr>`).join('')}</tbody></table></section>` : '';

  // Budget.
  const cl = !M.custom && M.pack ? costLines(trip, M.pack, M.plan, prof) : null;
  const rides = days.reduce((s, d) => s + d.legs.reduce((a, l) => a + (+l.cost || 0), 0), 0);
  const cur = shown(), ri = rateInfo();
  const budgetHtml = cl ? `<section class="d-sec"><h2>Budget, per person</h2><table class="d-tab"><tbody>${cl.lines.map(([l, v, why]) => `<tr><td>${esc(l)}</td><td class="num">${esc(inr(v))}</td><td class="d-sub">${esc(why)}</td></tr>`).join('')}<tr class="d-total"><td>Total each</td><td class="num">${esc(inr(cl.total))}</td><td class="d-sub">${esc(inr(cl.total * cl.n))} for ${cl.n}</td></tr></tbody></table>
      <p class="d-small">Estimates for planning, not quotes.${cur !== 'INR' && ri ? ` ${esc(CURRENCIES[cur][1])} at today's rate from ${esc(ri.source)}.` : ''}</p></section>`
    : rides ? `<section class="d-sec"><h2>Budget</h2><p>Local rides between stops: about <b>${esc(inr(rides))}</b> for the trip, from typical fares.${cur !== 'INR' && ri ? ` ${esc(CURRENCIES[cur][1])} at today's rate from ${esc(ri.source)}.` : ''}</p></section>` : '';

  // Book ahead: the same list as the trip page (beds, trains, tickets, limited seats).
  const ahead = M.plan && M.pack && !M.custom ? bookAheadRows(trip, M.pack, M.plan) : bp.ahead.map(x => ({ what: x.place.name, when: x.dates.map(fmtDay).join(', '), by: x.by, opensLater: x.opensLater, url: x.url || '', label: x.site || (x.url ? 'Official site' : '') }));
  const left = ahead.filter(x => !x.booked);
  const bookHtml = ahead.length ? `<section class="d-sec"><h2>What to book, and where</h2><table class="d-tab"><thead><tr><th>What</th><th>When</th><th>Book by</th><th>Where</th></tr></thead><tbody>${ahead.map(x => `<tr><td>${esc(x.what)}</td><td>${esc(x.when)}</td><td>${x.booked ? '<b>Booked</b>' : `${x.by ? esc(fmtDay(x.by)) : ''}${x.opensLater ? ' (sales open)' : ''}`}</td><td>${x.url ? `<a href="${esc(x.url)}">${esc(x.label || 'Book')}</a>` : ''}</td></tr>`).join('')}</tbody></table>
      <p class="d-small">Everything else on the plan is bought at the gate or needs no ticket.</p></section>` : '';

  // Phrases for each language the trip passes through.
  const langs = [];
  places.forEach(p => { const L = p.state || p.country ? langFor(p) : langForRegion(p.town); if (L?.p && !langs.some(x => x.code === L.code)) langs.push({ ...L, where: p.state || p.country || p.town }); });
  const diet = prof.diet || 'any';
  const phraseHtml = langs.length ? `<section class="d-sec"><h2>Say it locally</h2>${langs.slice(0, 3).map(L => `<h3>${esc(L.name)} <span class="d-small">for ${esc(L.where)}</span></h3>${L.note ? `<p class="d-small">${esc(L.note)}</p>` : ''}
      <table class="d-tab d-ph"><tbody>${phraseList(L, diet).slice(0, 12).map(x => `<tr><td>${esc(x.en)}</td><td class="d-native">${esc(x.native)}</td><td><a href="${esc(hearIt(L, x.en))}">${esc(x.say)}</a></td></tr>`).join('')}</tbody></table>`).join('')}
      <p class="d-small">Tap a pronunciation to hear it on Google Translate.</p></section>` : '';

  const countries = [...new Set(places.map(p => p.country).filter(Boolean))];
  // The AI brief, when it was already written for this trip on the trip page or the kit.
  const brief = !M.custom && M.pack ? briefCached(trip, M.pack, travellerProfile(trip)) : null;
  const briefPdf = brief ? `<section class="d-sec"><h2>Food, stays, SIM and money</h2>
    ${brief.food?.plan ? `<p><b>Food.</b> ${esc(brief.food.plan)}${brief.food.look_for?.length ? ` Look for: ${esc(brief.food.look_for.join(', '))}.` : ''}</p>` : ''}
    ${brief.food?.carry?.length ? `<p><b>Carry from home:</b> ${brief.food.carry.map(c => `${esc(c.item)}${c.qty ? ` (${esc(c.qty)})` : ''}`).join(', ')}.</p>` : ''}
    ${brief.stay?.plan ? `<p><b>Stays.</b> ${esc(brief.stay.plan)}${brief.stay.chains?.length ? ` Try: ${brief.stay.chains.map(c => `${esc(c.name)}${c.price ? ` (${esc(c.price)})` : ''}`).join(', ')}.` : ''}</p>` : ''}
    ${brief.sim?.plan ? `<p><b>Phone.</b> ${esc(brief.sim.plan)}${brief.sim.options?.length ? ` ${brief.sim.options.map(o => `${esc(o.name)}${o.cost ? `, ${esc(o.cost)}` : ''}`).join('; ')}.` : ''}</p>` : ''}
    ${brief.money?.plan ? `<p><b>Money.</b> ${esc(brief.money.plan)}</p>` : ''}
    ${(brief.transit || []).filter(t => t.has).map(t => `<p><b>Getting around ${esc(t.city)}.</b> ${esc([t.system, t.hours, t.fares, t.card].filter(Boolean).join('; '))}.</p>`).join('')}
    ${brief.alerts?.length ? `<p><b>Before you go:</b> ${brief.alerts.map(a => `${esc(a.title)}: ${esc(a.text)}`).join(' ')}</p>` : ''}
    <p class="d-small">Written by an AI travel agent for this trip: check prices and rules before you rely on them.</p></section>` : '';
  const sosHtml = `<section class="d-sec"><h2>Emergency</h2>${(countries.length ? countries : ['India']).map(c => `<p><b>${esc(c)}:</b> ${sosFor(c).map(([num, what]) => `<a href="tel:${esc(num)}">${esc(num)}</a> ${esc(what)}`).join(' · ')}</p>`).join('')}</section>`;

  return `
  <div class="docbar noprint"><div class="wrap row">
    <a class="ghost sm" href="${esc(M.back || '#/')}">Back</a>
    <button class="btn" id="doc-print" type="button">Save as PDF</button>
    <span class="small mute">In the print window choose <b>Save as PDF</b>. Every underlined name stays a working link in the PDF.</span>
  </div></div>
  <article class="doc">
    <header class="d-cover">
      <p class="d-brand">Raahi · Trip plan</p>
      <h1>${esc(trip.title)}</h1>
      <p class="d-meta">${first ? `${esc(fmtLong(first))}${last && last !== first ? ` to ${esc(fmtLong(last))}` : ''} · ` : ''}${days.length} day${days.length > 1 ? 's' : ''} · ${n} traveller${n > 1 ? 's' : ''}${trip.pace ? ` · ${esc(trip.pace)} pace` : ''}</p>
      ${towns.length ? `<p class="d-route">${[...(trip.home?.name ? [trip.home.name] : []), ...towns, ...(trip.home?.name ? [trip.home.name] : [])].map(esc).join(' <span>›</span> ')}</p>` : ''}
      ${trip.start?.label || trip.end?.label ? `<p class="d-small">${trip.start?.label ? `Arrive: ${esc(trip.start.label)}${trip.start.time ? ` at ${esc(trip.start.time)}` : ''}. ` : ''}${trip.end?.label ? `Leave: ${esc(trip.end.label)}${trip.end.time ? ` at ${esc(trip.end.time)}` : ''}.` : ''}</p>` : ''}
      <p class="d-links"><a href="${esc(share)}">Open this trip in Raahi</a></p>
    </header>
    <div class="d-nums">${[[days.length, days.length === 1 ? 'day' : 'days'], [towns.length, towns.length === 1 ? 'base' : 'bases'], [days.reduce((a, d) => a + d.stops.filter(x => x.kind !== 'stay' && x.kind !== 'travel').length, 0), 'stops'], [left.length, left.length < ahead.length ? `still to book, of ${ahead.length}` : 'to book ahead'], ...(cl ? [[inr(cl.total), 'about, each']] : rides ? [[inr(rides), 'local rides']] : [])].map(([v, l]) => `<span><b>${esc(v)}</b>${esc(l)}</span>`).join('')}</div>
    ${(() => { const bases = (M.pack?.towns || []).filter(t => t.lat != null); const pts = bases.length ? bases.map((t, k) => ({ lat: t.lat, lng: t.lng, n: k + 1 })) : days.map((d, k) => { const c = d.stops.find(x => x.lat != null); return c ? { lat: c.lat, lng: c.lng, n: k + 1 } : null; }).filter(Boolean); return pts.length ? `<div class="d-omap">${staticMap(pts, { w: 640, h: 150, maxZoom: 11, title: 'Trip overview map' })}<p class="d-small">${bases.length ? bases.map((t, k) => `${k + 1} ${esc(t.name)}`).join(' · ') : 'Numbers are days.'}${trip.home?.name ? ` · starts and ends in ${esc(trip.home.name)}` : ''}</p></div>` : ''; })()}
    ${homeLine(trip, M, 'out')}
    <section class="d-sec"><h2>Day by day</h2><table class="d-tab"><thead><tr><th>Day</th><th>Date</th><th>Base</th><th>Highlights</th></tr></thead><tbody>${glance}</tbody></table></section>
    ${homeLine(trip, M, 'back')}
    ${left.length ? `<section class="d-sec"><h2>Book these ahead</h2><p>${left.slice(0, 6).map(x => `<b>${esc(x.what)}</b>${x.by ? ` by ${esc(fmtDay(x.by))}` : ''}${x.url ? ` (<a href="${esc(x.url)}">${esc(x.label || 'book')}</a>)` : ''}`).join(' · ')}${left.length > 6 ? ` and ${left.length - 6} more` : ''}</p></section>` : ''}
    <p class="d-small d-next">The detailed plan starts on the next page: every stop with times, rides and links.</p>
    <h2 class="d-detail">Detailed itinerary</h2>
    ${bookHtml}
    ${dayHtml}
    ${staysHtml}
    ${budgetHtml}
    ${briefPdf}
    ${(trip.resv || []).length ? `<section class="d-sec"><h2>Bookings</h2><table class="d-tab"><tbody>${trip.resv.slice().sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).map(x => `<tr><td>${esc(x.date ? fmtDay(x.date) : '')}${x.time ? ` ${esc(x.time)}` : ''}</td><td><b>${esc(x.title)}</b>${x.kind === 'stay' && x.checkout ? ` <span class="d-sub">to ${esc(fmtDay(x.checkout))}</span>` : ''}</td><td>${x.pnr ? `PNR ${esc(x.pnr)} ` : ''}${x.ref ? `Ref ${esc(x.ref)}` : ''}</td><td>${C.list('status', 'link').filter(p => (p.for === 'train' && x.train) || (p.for === 'flight' && x.flight)).slice(0, 1).map(p => `<a href="${esc(p.url(x))}">Live status</a>`).join('')}</td></tr>`).join('')}</tbody></table></section>` : ''}
    ${Object.keys(trip.journal || {}).length ? `<section class="d-sec"><h2>Journal</h2>${Object.entries(trip.journal).sort().map(([d, j]) => `<p><b>${esc(fmtDay(d))}</b> ${'★'.repeat(j.stars || 0)}${j.note ? ` ${esc(j.note)}` : ''}</p>`).join('')}</section>` : ''}
    ${phraseHtml}
    ${sosHtml}
    <footer class="d-foot">Made with Raahi on ${esc(fmtLong(today()))}. Times are planned estimates; hours, prices and rules change, so confirm before you pay.</footer>
  </article>`;
}
