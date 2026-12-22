// Animated trip map, for Raahi's own plans and for itineraries you paste in.
// Numbered pins in visiting order, moving arrows on each leg (thicker for longer rides, coloured by
// cost) with mode, time and rough cost, a Play button that walks the day, and edits on the map:
// drag a pin, tap the map to add a stop, move, reorder or remove stops, add restaurants as meals.
import * as S from '../store.js';
import { needLeaflet } from '../lazy.js';
import { esc, $, $$, fmtDay, toHM, toMin, toast, whyChip, fresh, inr, enc, copy, download, csvRow, addDays, loadJSON, sheet } from '../ui.js';
import { tripPack } from '../live/trip.js';
import { buildPlan, legBetween } from '../engine.js';
import { dayStops, dayLegs, applyEats, legInfo, legLinks, kmBetween } from '../tripgeo.js';
import { tripWeather, dayAir } from '../weather.js';
import { fillTimes, removeStop, moveStop, shiftStop, addStop, bestOrder, dayCheck } from '../custom.js';
import { locate } from '../live/findstops.js';
import { findFood, filterFood } from '../live/food.js';
import { mapsSearch, hopLinks } from '../connectors.js';
import { tripIcs } from '../ics.js';
import { tripBudget } from '../budget.js';
import { aiOn, claude, profileFor } from '../live/ai.js';
import { essentials as osmEssentials } from '../live/osm.js';
import { ESS, EMERGENCY, nearestEssentials } from '../essentials.js';
import { missedSights } from '../missed.js';
import { DIETS, vegFor } from './eat.js';
import { nearby as wikiNearby } from '../live/wiki.js';
import { addBase } from '../mapbase.js';
import { roadRoute, footRoute, bearing } from '../live/route.js';
import { icon } from '../icons.js';

let map = null, layer = null, foodLayer = null, essLayer = null, missLayer = null, missRows = [], timer = null, foodRows = [];
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const DAYCOL = ['#2340a8', '#ff6a13', '#0c7a4a', '#8a3ffc', '#b3261e', '#0b7285', '#a0522d'];
// Legs coloured by what the ride costs; width grows with minutes on the road.
export const costColour = c => c == null ? '#6b75a6' : c === 0 ? '#1f9d55' : c < 200 ? '#2340a8' : c < 800 ? '#ff6a13' : '#b3261e';
export const legWeight = min => Math.round((3 + Math.min(7, min / 20)) * 10) / 10;

const profFor = trip => {
  const list = S.profiles().filter(p => (trip.profileIds || []).includes(p.id));
  const base = S.blend(list.length ? list : [S.active()]);
  return Object.assign({}, base, { pace: trip.pace || base.pace });
};

export async function render(el, r) {
  await needLeaflet().catch(() => {});
  const trip = S.getTrip(r.id);
  if (!trip) { el.innerHTML = '<div class="wrap band"><h2>Trip not found</h2><p><a href="#/">Plan a new trip</a></p></div>'; return; }
  if (trip.custom) return draw(fresh(el), trip, customModel(trip), r);
  el.innerHTML = `<section class="band"><div class="wrap"><h2>${esc(trip.title)}</h2><div class="card loading"><p id="ld">Loading the trip map.</p></div></div></section>`;
  let pack;
  try { pack = await tripPack(trip, m => { const x = document.getElementById('ld'); if (x) x.textContent = m; }); }
  catch (e) { el.innerHTML = `<section class="band"><div class="wrap"><h2>Could not load live data</h2><p>${esc(e.message || e)}</p><p><a class="ghost" href="#/trip/${esc(trip.id)}">Back to the plan</a></p></div></section>`; return; }
  if (!trip.nights?.length && !trip.ready) { location.hash = `#/trip/${trip.id}/setup`; return; }
  draw(fresh(el), trip, planModel(trip, pack), r);
}

// The trip's days and stops for other pages (packing list, calendar), whichever kind of trip it is.
export async function loadModel(trip, onStep) {
  if (trip.custom) return customModel(trip);
  const pack = await tripPack(trip, onStep);
  return planModel(trip, pack);
}

/* ---------- models: the same map for planned trips and pasted itineraries ---------- */
function planModel(trip, pack) {
  const plan = applyEats(buildPlan(pack, trip, profFor(trip)), trip);
  return {
    custom: false, back: `#/trip/${trip.id}`, backLabel: trip.title, india: !!pack.costs, plan, pack, trip,
    rebuild: () => planModel(trip, pack),
    town: di => pack.towns.find(t => t.id === plan.days[di].to)?.name || pack.name,
    days: plan.days.map((d, i) => { const stops = dayStops(d, pack).map(s => ({ ...s, at: s.time })); return { i, date: d.date, stops, legs: dayLegs(stops, pack, legBetween) }; }),
    canMove: s => s.place && !s.eat && s.kind !== 'travel' && s.kind !== 'stay' && s.kind !== 'event',
    remove(di, s) { if (s.eat) trip.eats = (trip.eats || []).filter(x => !(x.id === s.id && x.date === plan.days[di].date)); else { trip.skip = [...new Set([...(trip.skip || []), s.id])]; if (trip.pins) delete trip.pins[s.id]; } },
    move(di, s, to) { trip.pins = { ...(trip.pins || {}), [s.id]: plan.days[to].date }; trip.skip = (trip.skip || []).filter(x => x !== s.id); },
    addEat(di, f, meal) {
      const date = plan.days[di].date;
      trip.eats = (trip.eats || []).filter(x => !(x.date === date && x.meal === meal));
      trip.eats.push({ id: f.id, name: f.name, lat: f.lat, lng: f.lng, cuisine: f.cuisine || [], url: f.url || '', date, meal, why: f.why || '' });
    }
  };
}

function customModel(trip) {
  const c = trip.custom, india = c.india !== false;
  return {
    custom: true, back: '#/', backLabel: 'Your trips', india, trip,
    rebuild: () => customModel(trip),
    town: di => c.days[di]?.town || '',
    days: c.days.map((d, i) => {
      const stops = fillTimes(d.stops.filter(s => s.lat != null), india).map(s => ({ ...s, place: { blurb: s.found && s.found !== s.name ? `Found on the map as ${s.found}` : '', q: `${s.name} ${d.town || ''}`.trim() }, eat: s.kind === 'meal', time: s.at }));
      const legs = stops.slice(1).map((b, k) => ({ from: k, to: k + 1, ...legInfo(stops[k], b, { india }) }));
      return { i, date: d.date, title: d.town, stops, legs, missing: d.stops.filter(s => s.lat == null).length };
    }),
    canMove: () => true, canShift: true, draggable: true,
    remove(di, s) { removeStop(trip, di, s.id); },
    optimize(di) { return bestOrder(trip, di); },
    move(di, s, to) { moveStop(trip, di, s.id, to); },
    shift(di, s, by) { shiftStop(trip, di, s.id, by); },
    drag(di, s, ll) { const x = c.days[di].stops.find(y => y.id === s.id); if (x) Object.assign(x, { lat: ll.lat, lng: ll.lng, approx: false }); },
    setTime(di, s, min) { const x = c.days[di].stops.find(y => y.id === s.id); if (x) x.time = min; },
    add(di, stop) { addStop(trip, di, stop); },
    addEat(di, f, meal) { addStop(trip, di, { name: f.name, lat: f.lat, lng: f.lng, kind: 'meal', time: meal === 'dinner' ? 20 * 60 : 13 * 60, note: meal, url: f.url || '' }); }
  };
}

/* ---------- page ---------- */
// The element the map view is drawn in right now; edits replace it, so Undo must not keep an old one.
let live = null;
function draw(el, trip, M, r) {
  live = el;
  const all = r.query.day === 'all';
  const di = all ? -1 : Math.min(M.days.length - 1, Math.max(0, +(r.query.day || 0)));
  const cur = all ? null : M.days[di];
  const hrefDay = i => `#/map/${esc(trip.id)}?day=${i}`;
  const total = cur ? cur.legs.reduce((s, l) => ({ min: s.min + l.min, cost: s.cost + (l.cost || 0) }), { min: 0, cost: 0 }) : null;
  const dayName = d => `Day ${d.i + 1}${d.date ? `, ${fmtDay(d.date)}` : ''}`;

  el.innerHTML = `
  <section class="band zone" style="padding-bottom:12px"><div class="wrap">
    <p class="small mute"><a href="#/">Plan</a> / <a href="${esc(M.back)}">${esc(M.backLabel)}</a> / Map</p>
    <h1>${esc(trip.title)}</h1>
    ${M.custom ? '' : `<div class="vseg noprint" role="tablist" aria-label="View" style="margin:2px 0 10px"><a role="tab" aria-selected="false" href="#/trip/${esc(trip.id)}">${icon('calendar')}List</a><a class="on" role="tab" aria-selected="true" href="#/map/${esc(trip.id)}?day=${all ? 'all' : di}">${icon('route')}Map</a></div>`}
    <div class="daytabs noprint" role="tablist">
      <a role="tab" class="${all ? 'on' : ''}" href="#/map/${esc(trip.id)}?day=all"><b>All days</b><span class="small mute">${M.days.length} day${M.days.length > 1 ? 's' : ''}</span></a>
      ${M.days.map(d => `<a role="tab" class="${d.i === di ? 'on' : ''}" href="${hrefDay(d.i)}"><b>Day ${d.i + 1}</b><span class="small mute">${esc(d.date ? fmtDay(d.date) : d.title || '')}</span></a>`).join('')}
    </div>
  </div></section>
  <section class="band" style="padding-top:12px"><div class="wrap grid g21 tmgrid">
    <div>
      <div class="row tmbar">
        ${cur ? `
        <span class="small mute">${cur.stops.length} stops · ${Math.round(total.min)} min on the move${total.cost ? ` · about ${inr(total.cost)} in rides` : ''} ${whyChip(['Legs under 1 km are walks; short hops in Indian towns are autos; longer ones cabs.', 'Thicker arrows mean longer rides. Colour shows cost: green free, blue under Rs 200, orange under Rs 800, red above.', 'Times assume normal traffic. Costs are per ride, not per person.'])}</span>
        <span class="nearby" role="group" aria-label="Show near these stops"><span class="small mute">Near these stops:</span>
          <button class="ghost sm" id="eatnear" type="button" aria-pressed="false">${CHIP.food}</button>
          <button class="ghost sm" id="ess" type="button" aria-pressed="false">${CHIP.ess}</button>
          ${M.custom ? `<button class="ghost sm" id="miss" type="button" aria-pressed="false">${CHIP.miss}</button>` : ''}</span>
        ${M.custom && cur.stops.length > 2 ? '<button class="ghost sm" id="opt" type="button">Shortest route</button>' : ''}
        <span class="small" id="wxday" aria-live="polite"></span>` : `<span class="small mute" id="holi" aria-live="polite"></span><span class="small mute">Each colour is one day. Pick a day to play its route and edit it.${(() => { const t = M.days.flatMap(d => d.legs).reduce((s, l) => ({ min: s.min + l.min, cost: s.cost + (l.cost || 0), km: s.km + (+l.km || 0) }), { min: 0, cost: 0, km: 0 }); return t.min ? ` Whole trip: about ${Math.round(t.km)} km and ${t.min < 90 ? `${Math.round(t.min)} minutes` : `${Math.round(t.min / 60 * 10) / 10} hours`} on the move${t.cost ? `, about ${inr(t.cost)} in local rides` : ''}.` : ''; })()}</span>`}
        <a class="ghost sm" href="#/pack/${esc(trip.id)}">Packing list</a>
        <button class="ghost sm" id="saveshare" type="button">${icon('send')}Save or share</button>
        <div hidden><button id="ics" type="button"></button><button id="wa" type="button"></button><button id="share" type="button"></button><button id="csv" type="button"></button><button id="prt" type="button"></button></div>
      </div>
      ${cur ? `<div class="legend small mute" aria-hidden="true"><span><i style="background:#1f9d55"></i>Free</span><span><i style="background:#2340a8"></i>Under Rs 200</span><span><i style="background:#ff6a13"></i>Under Rs 800</span><span><i style="background:#b3261e"></i>More</span><span><i class="thin"></i>Short ride</span><span><i class="thick"></i>Long ride</span></div>` : ''}
      ${cur ? '<div id="dcheck" class="dcheck small" aria-live="polite"></div>' : ''}
      <div class="tmwrap"><div id="tmap" role="region" aria-label="Map of the trip"></div>
        ${cur ? `<div class="tmfloat"><button class="tmplay" id="play2" type="button" aria-label="Play ${esc(dayName(cur))}">${icon('play')}<span>Play the day</span></button><span class="tmstat">${cur.stops.length} stops · ${Math.round(total.min)} min moving${total.cost ? ` · ${inr(total.cost)}` : ''}</span></div>` : ''}
        <div class="rstat small" id="rstat" aria-live="polite"></div></div>
      <p class="small mute">${M.draggable && cur ? 'Drag a pin to correct its spot. Tap anywhere on the map to add a stop there. ' : ''}Pins are numbered in visiting order. Routes follow real roads, with arrows in the direction of travel. Routes: OSRM on OpenStreetMap data.</p>
    </div>
    <aside class="card tmside" aria-label="Stops in order">
      ${!cur && M.india && M.custom ? budgetCard(trip, M) : ''}
      ${!cur && M.custom ? stayCard(trip, M) : ''}
      ${!cur && M.custom ? hopCard(M) : ''}
      <div id="missout" aria-live="polite"></div>
      <div id="essout" aria-live="polite"></div>
      ${cur ? sideList(cur, M, trip) : M.days.map(d => `<p><a href="${hrefDay(d.i)}"><b>${esc(dayName(d))}</b>${d.title ? ` · ${esc(d.title)}` : ''}</a><br><span class="small mute">${esc(d.stops.filter(s => s.kind !== 'stay' || M.custom).map(s => s.name).join(', ') || 'Rest or travel')}</span></p>`).join('')}
      ${M.custom ? `<div class="askbox" id="askbox" hidden><h3>Ask about this trip</h3><textarea id="mq" rows="2" maxlength="600" placeholder="Is Day 1 too packed? What am I missing near Udaipur? Swap something for a sunset spot."></textarea><button class="btn sm" id="mask" type="button">Ask</button><div id="mout" aria-live="polite"></div></div>` : ''}
      ${M.custom ? `<p class="small mute" style="margin-top:12px"><a href="#/eat?trip=${esc(trip.id)}&day=${Math.max(0, di)}">Find food for this day</a> · <button class="linkish small" id="del" type="button">Delete this itinerary</button></p>` : ''}
    </aside>
  </div></section>`;

  if (map) { map.remove(); map = null; }
  foodLayer = null; essLayer = null; missLayer = null;
  if (timer) { cancelAnimationFrame(timer); timer = null; }
  if (!window.L) { $('#tmap').innerHTML = '<p class="mute" style="padding:16px">The map library did not load. Check the connection and reload.</p>'; return; }
  map = L.map('tmap', { zoomControl: true });
  addBase(map);
  layer = L.layerGroup().addTo(map);
  // Every edit can be undone once: the trip as it was drawn is kept until the next edit.
  const before = JSON.stringify({ custom: trip.custom, skip: trip.skip, pins: trip.pins, eats: trip.eats });
  const save = msg => {
    S.saveTrip(trip);
    toast(msg, { label: 'Undo', fn: () => { Object.assign(trip, { custom: undefined, skip: undefined, pins: undefined, eats: undefined }, JSON.parse(before)); if (!trip.custom) delete trip.custom; S.saveTrip(trip); if (live && live.isConnected && location.hash.includes(trip.id)) draw(fresh(live), trip, M.rebuild(), r); toast('Undone'); } });
    draw(fresh(el), trip, M.rebuild(), r);
  };
  if (M.custom) aiOn().then(on => { const b2 = document.getElementById('askbox'); if (b2 && on) b2.hidden = false; });
  const pts = [];
  (cur ? [cur] : M.days).forEach(day => {
    const col = DAYCOL[day.i % DAYCOL.length];
    day.legs.forEach((l, k) => drawLeg(day.stops[l.from], day.stops[l.to], l, cur ? costColour(l.cost) : col, !!cur, k));
    day.stops.forEach((s, k) => {
      pts.push([s.lat, s.lng]);
      const label = s.kind === 'stay' && !M.custom ? 'H' : cur ? String(M.custom ? k + 1 : k) : String(day.i + 1);
      const m = L.marker([s.lat, s.lng], {
        icon: L.divIcon({ className: '', html: `<span class="pin k-${esc(s.eat ? 'eat' : s.kind)}${s.approx ? ' approx' : ''}" style="--c:${col}"><b>${esc(label)}</b></span>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
        title: s.name, keyboard: true, draggable: !!(cur && M.draggable)
      });
      m.bindPopup(popup(s, day, M, trip), { maxWidth: 280 });
      if (cur && M.draggable) m.on('dragend', () => { M.drag(day.i, s, m.getLatLng()); save('Pin moved. Times and rides updated.'); });
      m.addTo(layer); s.marker = m;
    });
  });
  // All days of a pasted trip: a dashed arrow from where one day ends to where the next begins, when the town changes.
  if (!cur && M.custom) M.days.slice(1).forEach((d, k) => {
    const prev = M.days[k], a = [...prev.stops].reverse().find(x => x.lat != null), z = d.stops.find(x => x.lat != null);
    if (!a || !z || kmBetween(a, z) < 25) return;
    const leg = legInfo(a, z, { india: M.india });
    L.polyline(arc(a, z), { color: '#6b75a6', weight: 3, opacity: 0.9, dashArray: '8 8', interactive: false }).addTo(layer);
    const mid = arc(a, z)[Math.floor(arc(a, z).length / 2)];
    L.marker(mid, { interactive: false, icon: L.divIcon({ className: '', html: `<span class="leglbl" style="--lc:#6b75a6">Day ${k + 1} to ${k + 2} · ${esc(leg.short === 'Long' ? 'train or flight' : leg.short)} · ${Math.round(leg.km)} km</span>`, iconSize: null }) }).addTo(layer);
  });
  if (pts.length > 1) map.fitBounds(pts, { padding: [36, 36], maxZoom: 15 }); else if (pts.length) map.setView(pts[0], 14);
  else { const t = trip.custom?.days.find(d => d.lat != null); map.setView(t ? [t.lat, t.lng] : [22.5, 79], t ? 12 : 4); }
  touched = false; setTimeout(() => map?.once('dragstart zoomstart', () => { touched = true; }), 400);

  if (cur) { drawCheck(cur, null); dayWeather(cur, M); } else tripHolidays(M);
  if (cur && M.add) map.on('click', e => {
    L.popup().setLatLng(e.latlng).setContent(`<form class="tmpop" id="addhere"><label class="f small">Add a stop here<input id="addname" maxlength="80" placeholder="Name of the place" required></label><div class="row" style="gap:6px;margin-top:6px"><button class="ghost sm" type="submit">Add to ${esc(dayName(cur))}</button></div></form>`).openOn(map);
    setTimeout(() => {
      const f = document.getElementById('addhere'); if (!f) return;
      $('#addname').focus();
      f.addEventListener('submit', ev => { ev.preventDefault(); const n = $('#addname').value.trim(); if (!n) return; M.add(cur.i, { name: n, lat: e.latlng.lat, lng: e.latlng.lng }); save(`${n} added to ${dayName(cur)}`); });
    }, 0);
  });

  const stopOf = id => cur?.stops.find(s => String(s.id) === id);
  el.addEventListener('click', async e => {
    if (e.target.closest('#saveshare')) {
      const id = esc(trip.id);
      const v = await sheet({ title: 'Save or share', items: [
        { value: 'wa', label: 'Copy for WhatsApp', sub: 'The day by day plan as text', icon: icon('send') },
        { value: 'ics', label: 'Add to my calendar', sub: 'Every stop with its time', icon: icon('calendar') },
        { href: `#/doc/${id}?print=1`, label: 'PDF of the whole trip', sub: 'Summary first, then each day', icon: icon('ticket') },
        { href: `#/kit/${id}`, label: 'Trip kit', sub: 'Checklist and bookings', icon: icon('check') },
        ...(M.custom ? [{ value: 'share', label: 'Copy a share link', icon: icon('pin') }, { value: 'csv', label: 'Google My Maps file', icon: icon('pin') }] : []),
        { value: 'prt', label: 'Print this page', icon: icon('ticket') }
      ] });
      if (v && !String(v).startsWith('#')) el.querySelector('#' + v)?.click();
      return;
    }
    const t = e.target;
    if (t.id === 'opt') { const o = M.optimize(cur.i); return save(o.after < o.before - 0.05 ? `Reordered: ${o.after} km of rides instead of ${o.before} km. Timed stops and meals stayed put.` : 'This order is already the shortest.'); }
    const rm = t.closest('[data-rm]'); if (rm) { const s = stopOf(rm.dataset.rm); if (s) { M.remove(cur.i, s); return save(`${s.name} removed`); } }
    const sh = t.closest('[data-shift]'); if (sh) { const s = stopOf(sh.dataset.id); if (s) { M.shift(cur.i, s, +sh.dataset.shift); return save('Order changed'); } }
    const ad = t.closest('[data-addeat]'); if (ad) { const f = foodRows.find(x => x.id === ad.dataset.addeat); if (f) { M.addEat(cur.i, f, ad.dataset.meal); return save(`${f.name} is your ${ad.dataset.meal} on Day ${cur.i + 1}`); } }
    const ts = t.closest('[data-tstep]'); if (ts) { const s = stopOf(ts.dataset.id); if (s) { const base = s.at ?? s.time ?? 9 * 60; M.setTime(cur.i, s, Math.max(0, Math.min(23 * 60 + 45, base + +ts.dataset.tstep))); return save(`${s.name} at ${toHM(Math.max(0, Math.min(23 * 60 + 45, base + +ts.dataset.tstep)))}. Later stops shift to fit.`); } }
    const mb = t.closest('[data-movebtn]'); if (mb) { const box = el.querySelector(`[data-pills="${CSS.escape(mb.dataset.movebtn)}"]`); if (box) { box.hidden = !box.hidden; mb.setAttribute('aria-expanded', String(!box.hidden)); } return; }
    const mt = t.closest('[data-moveto]'); if (mt) { const s = stopOf(mt.dataset.id); if (s) { M.move(cur.i, s, +mt.dataset.moveto); return save(`${s.name} moved to Day ${+mt.dataset.moveto + 1}`); } }
    const go = t.closest('[data-go]'); if (go) { const s = stopOf(go.dataset.go); if (s) { map.flyTo([s.lat, s.lng], Math.max(map.getZoom(), 15), { duration: reduce() ? 0 : 0.8 }); s.marker.openPopup(); } return; }
    if (t.id === 'play' || t.closest('#play2')) return play(cur);
    if (t.id === 'share') { const x = { ...trip }; delete x.profileIds; copy(`${location.origin}${location.pathname}#/trip/import?d=${enc(x)}`); return; }
    if (t.closest('details.more .menu')) t.closest('details.more').open = false;
    if (t.id === 'prt') { print(); return; }
    if (t.id === 'wa') {
      const lines = [`*${trip.title}*`];
      M.days.forEach(d => {
        lines.push('', `*${dayName(d)}*${d.title ? ` · ${d.title}` : ''}`);
        d.stops.filter(x => x.kind !== 'stay').forEach((x, k) => { lines.push(`${x.at != null ? toHM(x.at) : '•'} ${x.name}${x.lat != null ? ` https://maps.google.com/?q=${(+x.lat).toFixed(5)},${(+x.lng).toFixed(5)}` : ''}`); const n = myNote(trip, x); if (n) lines.push(`   Note: ${n}`); });
      });
      lines.push('', 'Planned on Raahi');
      copy(lines.join('\n')); toast('Copied. Paste it into your group chat.'); return;
    }
    if (t.id === 'ics') { download(`${trip.title.replace(/[^\w ]+/g, '')}.ics`, tripIcs(trip.title, withNotes(trip, M.days)), 'text/calendar'); toast('Calendar file saved. Open it to add every stop to your calendar.'); return; }
    if (t.id === 'csv') { download(`${trip.title.replace(/[^\w ]+/g, '')} places.csv`, [csvRow(['Name', 'Latitude', 'Longitude', 'Day', 'Time', 'Description']), ...M.days.flatMap(d => d.stops.map(s => csvRow([s.name, s.lat, s.lng, `Day ${d.i + 1}`, s.at != null ? toHM(s.at) : '', s.note || ''])))].join('\n'), 'text/csv'); return; }
    if (t.id === 'eatnear') return showFood(cur, M, t);
    if (t.id === 'ess') return showEssentials(cur, M, t);
    if (t.id === 'miss') return showMissed(cur, M, t);
    if (t.id === 'indoor') { const mb = document.getElementById('miss'); if (!mb) return; if (missLayer) { map.removeLayer(missLayer); missLayer = null; } return showMissed(cur, M, mb, { indoor: true }); }
    const mz = t.closest('[data-missadd]');
    if (mz) { const m2 = missRows[+mz.dataset.missadd]; if (m2) { M.add(cur.i, { name: m2.title, lat: m2.lat, lng: m2.lng, found: m2.title }); return save(`${m2.title} added to Day ${cur.i + 1}. Shortest route can fit it in.`); } }
    if (t.id === 'del' && confirm('Delete this itinerary?')) { S.deleteTrip(trip.id); location.hash = '#/'; return; }
    if (t.id === 'mask') return askClaude(trip, M, cur, t, save);
    const ma = t.closest('[data-madd]');
    if (ma) {
      const di2 = +ma.dataset.madd, n = ma.dataset.name, d = trip.custom.days[di2];
      ma.disabled = true; ma.textContent = 'Finding';
      const hit = await locate(n, d?.lat != null ? { lat: d.lat, lng: d.lng, name: d.town } : null);
      if (!hit) { toast(`Could not find ${n} on the map`); ma.textContent = 'Not found'; return; }
      M.add(di2, { name: n, lat: hit.lat, lng: hit.lng, found: hit.found }); return save(`${n} added to Day ${di2 + 1}`);
    }
    const mr = t.closest('[data-mrm]');
    if (mr) { const [di2, id] = mr.dataset.mrm.split('|'); const s2 = M.days[+di2]?.stops.find(x => String(x.id) === id); if (s2) { M.remove(+di2, s2); return save(`${s2.name} removed`); } }
    if (t.id === 'find-add') {
      const n = $('#find-name').value.trim(); if (!n) return;
      t.disabled = true; t.textContent = 'Finding';
      const d = trip.custom.days[cur.i];
      const hit = await locate(n, d.lat != null ? { lat: d.lat, lng: d.lng, name: d.town } : null);
      if (!hit) { toast(`Could not find ${n}. Tap the map where it is instead.`); t.disabled = false; t.textContent = 'Add'; return; }
      M.add(cur.i, { name: n, lat: hit.lat, lng: hit.lng, found: hit.found }); save(`${n} added`);
    }
  });
  if (cur && M.canShift) dragReorder(el, cur, M, save);
  if (cur || M.days.length) traceRoads(cur ? [cur] : M.days.slice(0, 8), M, !!cur);
  el.addEventListener('change', e => {
    const nt = e.target.closest('textarea[data-mynote]');
    if (nt) { const v = nt.value.trim().slice(0, 300); const all = { ...(trip.mynotes || {}) }; if (v) all[nt.dataset.mynote] = v; else delete all[nt.dataset.mynote]; trip.mynotes = all; S.saveTrip(trip); const sm = nt.closest('details')?.querySelector('summary'); if (sm) sm.textContent = v ? 'My note' : 'Add a note'; toast(v ? 'Note saved on this phone' : 'Note removed'); return; }
    const bk = e.target.closest('input[data-book]');
    if (bk) { trip.booked = { ...(trip.booked || {}), [bk.dataset.book]: bk.checked }; S.saveTrip(trip); const n = Object.values(trip.booked).filter(Boolean).length; toast(bk.checked ? `Marked booked. ${n} booking${n === 1 ? '' : 's'} done for this trip.` : 'Marked not booked'); return; }
    if (e.target.id === 'bud-n') { trip.travellers = Math.max(1, Math.min(20, +e.target.value || 1)); return save('Budget updated'); }
    const mv = e.target.closest('select[data-move]');
    if (mv && mv.value !== '') { const s = stopOf(mv.dataset.move); if (s) { M.move(cur.i, s, +mv.value); save(`${s.name} moved to Day ${+mv.value + 1}`); } return; }
    const tm = e.target.closest('input[data-time]');
    if (tm) { const s = stopOf(tm.dataset.time); if (s) { M.setTime(cur.i, s, tm.value ? toMin(tm.value) : null); save('Time set. Later stops shift to fit.'); } }
  });
}

// Claude on a pasted itinerary: an answer, plus stops to add or drop that the traveller applies with a tap.
async function askClaude(trip, M, cur, btn, save) {
  const q = $('#mq').value.trim(), out = $('#mout');
  if (q.length < 3) { $('#mq').focus(); return; }
  btn.disabled = true; out.innerHTML = '<p class="small mute">Claude is reading your days.</p>';
  try {
    const days = M.days.map(d => ({ date: d.date || '', town: d.title || M.town(d.i) || '', stops: d.stops.map(x => ({ id: String(x.id), name: x.name, time: x.at != null ? toHM(x.at) : '', kind: x.kind || 'place' })) }));
    const j = await claude('mapask', { question: q, days, profile: profileFor(S.active()) });
    const r2 = j.result, byId = id => M.days.flatMap(d => d.stops.map(x => ({ d, x }))).find(o => String(o.x.id) === id);
    out.innerHTML = `<p>${esc(r2.answer)}</p>
      ${r2.add.map(a => `<p class="small"><button class="ghost sm" type="button" data-madd="${a.day - 1}" data-name="${esc(a.name)}">Add ${esc(a.name)} to Day ${a.day}</button> <span class="mute">${esc(a.why)}</span></p>`).join('')}
      ${r2.remove.map(id => { const o = byId(id); return o ? `<p class="small"><button class="ghost sm" type="button" data-mrm="${o.d.i}|${esc(id)}">Remove ${esc(o.x.name)} from Day ${o.d.i + 1}</button></p>` : ''; }).join('')}
      <p class="small mute">${j.cached ? 'Saved answer, no cost.' : j.free ? 'Answered by Raahi AI.' : `Cost about $${j.usage.usd.toFixed(4)}.`}</p>`;
  } catch (e) { out.innerHTML = `<p class="small">${esc(e.message || 'Claude is not available right now')}</p>`; }
  btn.disabled = false;
}

// Where to sleep: for each run of days in one town, the middle of those days' stops and the stop nearest it.
// A "Booked" tick next to each stay and town to town move, kept on the trip.
const bookBox = (trip, key) => trip ? `<label class="booked"><input type="checkbox" data-book="${esc(key)}" ${trip.booked?.[key] ? 'checked' : ''}> Booked</label>` : '';

function stayCard(trip, M) {
  const runs = [];
  M.days.forEach(d => {
    const town = d.title || M.town(d.i) || '';
    const pts = d.stops.filter(x => x.lat != null && x.kind !== 'travel');
    const last = runs[runs.length - 1];
    if (last && last.town === town) { last.days.push(d); last.pts.push(...pts); } else runs.push({ town, days: [d], pts: [...pts] });
  });
  const rows = runs.filter(r2 => r2.pts.length).map(r2 => {
    const c = { lat: r2.pts.reduce((t, x) => t + x.lat, 0) / r2.pts.length, lng: r2.pts.reduce((t, x) => t + x.lng, 0) / r2.pts.length };
    const near = r2.pts.reduce((b, x) => (kmBetween(c, x) < kmBetween(c, b) ? x : b), r2.pts[0]);
    const avg = r2.pts.reduce((t, x) => t + kmBetween(near, x), 0) / r2.pts.length;
    const inD = r2.days[0].date, outD = r2.days[r2.days.length - 1].date;
    const out = outD ? addDays(outD, 1) : '';
    const p = `${`${near.name}${r2.town ? `, ${r2.town}` : ''}`.replace(/\|/g, ' ')}|${near.lat.toFixed(5)}|${near.lng.toFixed(5)}`;
    return `<li><b>${esc(r2.town || `Day ${r2.days[0].i + 1}`)}</b>: stay near ${esc(near.name)}, about ${avg.toFixed(1)} km on average to that town's stops. <a href="#/stays?p=${encodeURIComponent(p)}${inD ? `&in=${inD}&out=${out}` : ''}&n=${trip.travellers || 2}">See stays there</a> ${bookBox(trip, `stay:${r2.town || r2.days[0].i}`)}</li>`;
  });
  return rows.length ? `<div class="budget"><h3>Where to stay ${whyChip(['The middle of each town\'s stops, so rides each day stay short.', 'Opens Stays with your dates; compare prices on your booking sites.'])}</h3><ul class="small" style="padding-left:18px;margin:6px 0">${rows.join('')}</ul></div>` : '';
}

// Town to town moves in a pasted itinerary: the last stop of one day to the first of the next, over 25 km.
function hops(M) {
  const out = [];
  M.days.slice(1).forEach((d, k) => { const prev = M.days[k], a = [...prev.stops].reverse().find(x => x.lat != null), z = d.stops.find(x => x.lat != null); if (a && z && kmBetween(a, z) >= 25) { const leg = legInfo(a, z, { india: M.india }); out.push({ day: k + 2, from: prev.title || M.town(prev.i) || a.name, to: d.title || M.town(d.i) || z.name, km: +leg.km, min: leg.min }); } });
  return out;
}

function hopCard(M) {
  const list = hops(M);
  if (!list.length) return '';
  return `<div class="budget"><h3>Between towns</h3><ul class="small">${list.map(h => { const L2 = hopLinks(h.from, h.to, M.india); const hrs = (h.min || h.km / (M.india ? 50 : 70) * 60) / 60; return `<li><b>Day ${h.day}: ${esc(h.from)} to ${esc(h.to)}</b>, about ${Math.round(h.km)} km by road, ${hrs < 1 ? 'under an hour' : `${Math.round(hrs * 2) / 2} hours`} driving. <a href="${esc(L2.road)}" target="_blank" rel="noopener">Drive</a> · <a href="${esc(L2.trains)}" target="_blank" rel="noopener">Trains</a> · <a href="${esc(L2.bus)}" target="_blank" rel="noopener">${M.india ? 'Buses on redBus' : 'All options'}</a> ${bookBox(M.trip, `hop:${h.day}`)}</li>`; }).join('')}</ul><p class="small mute">Road distance is estimated from the map. Book trains early in peak season.</p></div>`;
}

function budgetCard(trip, M) {
  const band = profFor(trip).budget || 'mid';
  const transfers = [];
  if (M.custom) hops(M).forEach(h => transfers.push(h));
  else M.days.forEach(d => d.legs.forEach((l, k) => { if (l.short === 'Car' && l.km) transfers.push({ from: d.stops[k]?.name?.replace(/^Your stay in /, '') || 'town', to: d.stops[k + 1]?.name || 'town', km: l.km }); }));
  const b = tripBudget({ days: M.days, travellers: trip.travellers || 1, band, transfers });
  return `<div class="budget"><h3>Rough budget: ${inr(b.total)}</h3><p class="small mute">About ${inr(b.perPerson)} a person for ${trip.travellers || 1} traveller${(trip.travellers || 1) > 1 ? 's' : ''}, before flights and trains. <label class="small">Travellers <input id="bud-n" type="number" min="1" max="20" value="${esc(trip.travellers || 1)}" style="width:64px;min-height:32px"></label> ${whyChip(['Stays follow the stay style in your profile (simple, comfortable or special).', 'Rides add up every leg on this map. Tickets assume about Rs 150 a stop; forts and palaces can cost more.', 'A planning guide, not a quote. Check prices on the booking sites.'])}</p>
    <table class="small">${b.lines.map(([k, v, why]) => `<tr><th>${esc(k)}</th><td>${inr(v)}</td><td class="mute">${esc(why)}</td></tr>`).join('')}</table></div>`;
}

// Your own note on a stop (booking number, who to ask for, what to order). Kept by place name, so it follows the stop to another day.
const noteKey = s => String(s.name || '').trim().toLowerCase().slice(0, 80);
const myNote = (trip, s) => (trip.mynotes && trip.mynotes[noteKey(s)]) || '';
const withNotes = (trip, days) => days.map(d => ({ ...d, stops: d.stops.map(s => ({ ...s, mine: myNote(trip, s) })) }));

// Where the journey starts and ends: the traveller's home, on the first and last day.
function homeRow(trip, M, cur, dir) {
  const h = trip.home; if (!h?.name || h.lat == null) return '';
  const last = M.days[M.days.length - 1];
  if ((dir === 'out' && cur.i !== 0) || (dir === 'back' && cur !== last)) return '';
  const end = dir === 'out' ? cur.stops.find(s => s.lat != null) : [...cur.stops].reverse().find(s => s.lat != null);
  if (!end || kmBetween(h, end) < 15) return '';
  const [a, b] = dir === 'out' ? [h, end] : [end, h];
  const ll = p => `${(+p.lat).toFixed(5)},${(+p.lng).toFixed(5)}`;
  const road = Math.round(kmBetween(h, end) * 1.25);
  return `<div class="tmhome ${dir}">${icon('home')}<span><b>${dir === 'out' ? `From home: ${esc(h.name)}` : `Back home to ${esc(h.name)}`}</b><span class="small mute">About ${road} km by road · <a href="https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=transit&hl=en" target="_blank" rel="noopener">Bus or train</a> · <a href="https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=driving&hl=en" target="_blank" rel="noopener">Drive</a>${trip.custom ? '' : ` · <a href="#/travel?trip=${esc(trip.id)}">Trains and flights</a>`}</span></span></div>`;
}

function sideList(cur, M, trip) {
  const days = M.days;
  return `<h3>Day ${cur.i + 1}${cur.date ? ` · ${esc(fmtDay(cur.date))}` : ''}${cur.title ? ` · ${esc(cur.title)}` : ''}</h3>
  ${cur.missing ? `<p class="small" style="color:var(--bad)">${cur.missing} place${cur.missing > 1 ? 's' : ''} could not be found and ${cur.missing > 1 ? 'are' : 'is'} not on the map.</p>` : ''}
  ${homeRow(trip, M, cur, 'out')}
  <ol class="tmlist${M.canShift ? ' can-drag' : ''}">${cur.stops.map((s, k) => {
    const leg = cur.legs[k - 1];
    const id = esc(String(s.id));
    const num = s.kind === 'stay' && !M.custom ? 'H' : M.custom ? k + 1 : k;
    const t = s.at ?? s.time;
    const L2 = leg ? legLinks(cur.stops[k - 1], s, leg, { india: M.india }) : null;
    const modeIc = leg ? legIcon(leg) : '';
    const legRow = leg ? `<li class="tmleg" data-leg="${k - 1}" style="--lc:${costColour(leg.cost)}"><span class="lgic">${icon(modeIc)}</span><span class="lgtxt">${legText(leg)}</span> ${whyChip(leg.why)}<span class="leglinks"><a href="${esc(L2.directions)}" target="_blank" rel="noopener">Directions</a>${L2.transit ? ` <a href="${esc(L2.transit)}" target="_blank" rel="noopener">Bus or metro</a>` : ''}${L2.uber ? ` <a href="${esc(L2.uber)}" target="_blank" rel="noopener">Uber</a>` : ''}${L2.ola ? ` <a href="${esc(L2.ola)}" target="_blank" rel="noopener">Ola</a>` : ''}</span></li>` : '';
    const timeUi = M.setTime
      ? `<span class="tchip" role="group" aria-label="Time for ${esc(s.name)}"><button type="button" class="tstep" data-tstep="-15" data-id="${id}" aria-label="15 minutes earlier">${icon('minus')}</button><b>${t != null ? esc(toHM(t)) : 'Any time'}</b><button type="button" class="tstep" data-tstep="15" data-id="${id}" aria-label="15 minutes later">${icon('plus')}</button></span>${s.est ? '<span class="small mute">estimated</span>' : ''}`
      : t != null ? `<span class="tchip ro"><b>${esc(toHM(t))}</b>${s.end && s.end !== s.time ? `<span class="small mute">to ${esc(toHM(s.end))}</span>` : ''}</span>` : '';
    const moveUi = M.canMove(s) && days.length > 1 ? `<div class="daypills" hidden data-pills="${id}">${days.map(d => d.i === cur.i ? '' : `<button type="button" class="pill" data-moveto="${d.i}" data-id="${id}">Day ${d.i + 1}</button>`).join('')}</div>` : '';
    const thumb = s.place?.photo ? `<img class="tmthumb" src="${esc(s.place.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '';
    return `${legRow}
    <li class="tmstop" data-stop="${k}" data-sid="${id}">
      <div class="tmcard">
        ${M.canShift ? `<button type="button" class="grip" data-grip="${id}" aria-label="Drag to reorder ${esc(s.name)}, or use the arrow keys">${icon('grip')}</button>` : ''}
        <button type="button" class="tmnum linkish" data-go="${id}" aria-label="Show ${esc(s.name)} on the map"><span class="pin sm k-${esc(s.eat ? 'eat' : s.kind)}">${num}</span></button>
        <div class="tmbody">
          <button type="button" class="linkish tmname" data-go="${id}"><b>${esc(s.name)}</b></button>
          <div class="tmmeta">${timeUi}${s.approx ? '<span class="chip">Approximate spot: drag the pin</span>' : ''}${s.note ? `<span class="chip">${esc(s.note)}</span>` : ''}</div>
          ${s.place?.blurb ? `<details><summary class="small">About</summary><p class="small">${esc(s.place.blurb)}</p>${s.place.tip ? `<p class="small mute">${esc(s.place.tip)}</p>` : ''}</details>` : ''}
          ${s.kind === 'travel' ? '' : (() => { const n = myNote(trip, s); return `<details class="mynote"${n ? ' open' : ''}><summary class="small">${n ? 'My note' : 'Add a note'}</summary><label><span class="sr">Your note on ${esc(s.name)}</span><textarea data-mynote="${esc(noteKey(s))}" rows="2" maxlength="300" placeholder="Booking number, who to ask for, what to order">${esc(n)}</textarea></label></details>`; })()}
          ${moveUi}
        </div>
        ${thumb}
        <div class="tmacts">${M.canMove(s) && days.length > 1 ? `<button type="button" class="iconbtn" data-movebtn="${id}" aria-label="Move ${esc(s.name)} to another day" title="Move to another day">${icon('calendar')}</button>` : ''}${(s.place && s.kind !== 'travel' && s.kind !== 'stay') || M.custom ? `<button type="button" class="iconbtn" data-rm="${id}" aria-label="Remove ${esc(s.name)}" title="Remove">${icon('close')}</button>` : ''}</div>
      </div>
    </li>`;
  }).join('')}</ol>
  ${homeRow(trip, M, cur, 'back')}
  ${M.add ? `<form class="addstop" onsubmit="return false"><span class="addic">${icon('plus')}</span><label class="sr" for="find-name">Add a place to this day</label><input id="find-name" placeholder="Add a place, for example Sajjangarh" autocomplete="off"><button class="btn sm" id="find-add" type="button">Add</button></form>` : ''}
  ${M.custom ? '' : `<p class="small mute">Changes rebuild the day around what you keep. <a href="${esc(M.back)}">Back to the full plan</a></p>`}`;
}

function popup(s, day, M, trip) {
  const p = s.place;
  const mine = trip ? myNote(trip, s) : '';
  const id = esc(String(s.id));
  return `<div class="tmpop"><b>${esc(s.name)}</b>${s.time != null ? `<br><span class="small">Day ${day.i + 1}, ${esc(toHM(s.time))}${s.est ? ' (estimated)' : ''}</span>` : ''}
    ${p?.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
    ${p?.blurb ? `<p class="small">${esc(p.blurb.slice(0, 220))}${p.blurb.length > 220 ? '…' : ''}</p>` : ''}
    ${p?.tip ? `<p class="small mute">${esc(p.tip)}</p>` : ''}
    ${mine ? `<p class="small"><b>My note:</b> ${esc(mine)}</p>` : ''}
    <p class="small"><a href="${esc(p?.gUrl || s.url || mapsSearch(p?.q || s.name))}" target="_blank" rel="noopener">Open in Google Maps</a></p>
    ${(p && s.kind !== 'travel' && s.kind !== 'stay') || M.custom ? `<button class="ghost sm" type="button" data-rm="${id}">Remove</button>` : ''}</div>`;
}

// A gentle arc from a to b, so legs that double back stay visible.
function arc(a, b, n = 28) {
  const mx = (a.lat + b.lat) / 2, my = (a.lng + b.lng) / 2;
  const dx = b.lat - a.lat, dy = b.lng - a.lng;
  const c = { lat: mx - dy * 0.18, lng: my + dx * 0.18 };
  return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a.lat + 2 * u * t * c.lat + t * t * b.lat, u * u * a.lng + 2 * u * t * c.lng + t * t * b.lng]; });
}

function drawLeg(a, b, l, col, labels, k) {
  const line = arc(a, b);
  l.line = line;
  const w = labels ? legWeight(l.min) : 3.5;
  l.layers = [];
  l.col = col; l.labels = labels; l.k = k;
  l.layers.push(L.polyline(line, { color: col, weight: w + 6, opacity: 0.12, interactive: false }).addTo(layer));
  l.layers.push(L.polyline(line, { color: col, weight: Math.max(2, w - 1), opacity: 0.55, dashArray: '4 8', className: 'leg-line leg-pending', interactive: false }).addTo(layer));
  const mid = line[Math.floor(line.length * 0.6)], prev = line[Math.floor(line.length * 0.6) - 1];
  const ang = Math.atan2(mid[0] - prev[0], mid[1] - prev[1]) * -180 / Math.PI + 90;
  l.layers.push(L.marker(mid, { icon: L.divIcon({ className: '', html: `<span class="arrowhead" style="--c:${col};transform:rotate(${ang}deg)"></span>`, iconSize: [14, 14], iconAnchor: [7, 7] }), interactive: false, keyboard: false }).addTo(layer));
  if (labels) {
    const at = line[Math.floor(line.length * 0.35)];
    l.layers.push(L.marker(at, { icon: L.divIcon({ className: '', html: `<span class="leglbl" data-leg="${k}" style="--lc:${col}">${esc(l.short)} ${esc(l.min)}m${l.cost ? ` · ${inr(l.cost)}` : ''}</span>`, iconSize: null }), interactive: false, keyboard: false }).addTo(layer));
  }
}

// Walk the day: a dot travels each leg in turn while its row and label light up.
function play(cur) {
  if (!cur || !cur.legs.length) { toast('This day has only one stop, so there is nothing to play'); return; }
  if (timer) cancelAnimationFrame(timer);
  const dot = L.marker([cur.stops[0].lat, cur.stops[0].lng], { icon: L.divIcon({ className: '', html: '<span class="mover"></span>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(layer);
  const btn = $('#play2'), lbl = btn?.querySelector('span'); if (btn) { btn.disabled = true; btn.classList.add('is-playing'); lbl.textContent = 'Playing'; }
  const per = l => reduce() ? 700 : Math.min(2600, 1000 + l.min * 12);
  let k = 0, t0 = null;
  const light = i => {
    $$('.tmleg, .leglbl').forEach(x => x.classList.toggle('on', +x.dataset.leg === i));
    $$('.tmstop').forEach(x => x.classList.toggle('on', +x.dataset.stop === i + 1));
    document.querySelector(`.tmleg[data-leg="${i}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduce() ? 'auto' : 'smooth' });
  };
  light(0);
  map.closePopup();
  const step = ts => {
    if (!document.getElementById('tmap')) return;
    t0 ??= ts;
    const leg = cur.legs[k], f = Math.min(1, (ts - t0) / per(leg));
    const e = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
    dot.setLatLng(reduce() ? leg.line[leg.line.length - 1] : along(leg.line, e));
    if (f >= 1) {
      cur.stops[leg.to].marker.openPopup();
      k++; t0 = null;
      if (k >= cur.legs.length) { setTimeout(() => { layer.removeLayer(dot); $$('.tmleg.on, .leglbl.on').forEach(x => x.classList.remove('on')); if (btn) { btn.disabled = false; btn.classList.remove('is-playing'); lbl.textContent = 'Play again'; } }, 700); return; }
      light(k);
    }
    timer = requestAnimationFrame(step);
  };
  timer = requestAnimationFrame(step);
}

async function showFood(cur, M, btn) {
  if (foodLayer) { map.removeLayer(foodLayer); foodLayer = null; chip(btn, 'food', false); return; }
  const stops = cur.stops.filter(s => s.kind !== 'travel');
  if (!stops.length) return;
  const c = { lat: stops.reduce((s, x) => s + x.lat, 0) / stops.length, lng: stops.reduce((s, x) => s + x.lng, 0) / stops.length };
  // Ask the diet once, before the first search, so the pins suit the traveller.
  const box = document.getElementById('essout');
  if (!S.active().dietSet && (S.active().diet || 'any') === 'any') {
    if (box) box.innerHTML = `<div class="essbox"><h3>What do you eat?</h3><p class="small mute">Raahi shows places that suit it, and remembers it for every trip.</p><div class="row" style="gap:6px">${DIETS.map(([v, l]) => `<button class="ghost sm" type="button" data-diet="${v}">${esc(l)}</button>`).join('')}</div></div>`;
    box?.querySelectorAll('[data-diet]').forEach(b => b.addEventListener('click', () => { const p = S.active(); p.diet = b.dataset.diet; p.dietSet = true; S.upsertProfile(p); box.innerHTML = ''; showFood(cur, M, btn); }));
    box?.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'nearest' });
    return;
  }
  btn.disabled = true; btn.textContent = 'Finding';
  const diet = S.active().diet || 'any';
  const vf = vegFor(diet), veg = vf === 'only';
  try {
    const town = M.town(cur.i);
    const { rows } = await findFood(c, town, 3);
    foodRows = filterFood(rows, { km: 1.5, veg: vf, sort: 'best', diet }, stops).slice(0, 60);
    // Few places are tagged pure veg on the map; when that leaves too few, show the rest too, marked unchecked.
    let widened = 0;
    if (vf && foodRows.length < 6) { const more = filterFood(rows, { km: 1.5, sort: 'best', diet }, stops).filter(x => x.veg !== 'no' && !foodRows.some(y => y.id === x.id)).slice(0, 30).map(x => ({ ...x, unsure: true })); widened = more.length; foodRows = [...foodRows, ...more]; }
    foodLayer = L.layerGroup().addTo(map);
    foodRows.forEach(f => L.marker([f.lat, f.lng], { icon: L.divIcon({ className: '', html: `<span class="pin cand${f.veg === 'only' ? ' veg' : ''}"></span>`, iconSize: [16, 16], iconAnchor: [8, 8] }), title: f.name })
      .bindPopup(`<div class="tmpop"><b>${esc(f.name)}</b><br><span class="small">${esc([f.kind, ...f.cuisine].join(', '))}${f.veg === 'only' ? ' · Pure veg' : f.veg === 'yes' ? ' · Veg options' : f.unsure ? ' · Veg food not confirmed on the map, ask before you order' : ''}${f.rating ? ` · ${f.rating} on Google` : ''}</span><br><span class="small mute">${f.km.toFixed(1)} km from ${esc(f.near)}</span>
        <div class="row" style="gap:6px;margin-top:6px"><button class="ghost sm" type="button" data-addeat="${esc(f.id)}" data-meal="lunch">Lunch here</button><button class="ghost sm" type="button" data-addeat="${esc(f.id)}" data-meal="dinner">Dinner here</button></div>
        <p class="small"><a href="${esc(f.url || mapsSearch(`${f.name} ${town}`))}" target="_blank" rel="noopener">Google Maps</a></p></div>`, { maxWidth: 260 }).addTo(foodLayer));
    toast(widened && foodRows.length === widened ? `No place within 1.5 km is tagged ${veg ? 'pure veg' : 'veg friendly'} on the map. These ${widened} (gold) may serve veg food; ask before you order.` : widened ? `${foodRows.length - widened} tagged ${veg ? 'pure veg' : 'veg friendly'} (green) and ${widened} more where veg food is not confirmed (gold), within 1.5 km.` : foodRows.length ? `${foodRows.length} ${veg ? 'vegetarian ' : vf ? 'veg friendly ' : ''}places within 1.5 km. Tap one to make it lunch or dinner.` : 'No mapped restaurants within 1.5 km of these stops');
    chip(btn, 'food', true);
  } catch (e) { toast(e.message || 'Restaurant search is busy'); chip(btn, 'food', false); }
  btn.disabled = false;
}

// The three "near these stops" layers are toggles: the label stays, the pressed state shows it is on.
const CHIP = { food: 'Food', ess: 'ATM and medical', miss: 'Sights to add' };
function chip(btn, k, on) { btn.textContent = CHIP[k]; btn.setAttribute('aria-pressed', on ? 'true' : 'false'); btn.classList.toggle('on', on); }

async function showMissed(cur, M, btn, { indoor = false } = {}) {
  const box = document.getElementById('missout');
  if (missLayer) { map.removeLayer(missLayer); missLayer = null; chip(btn, 'miss', false); if (box) box.innerHTML = ''; return; }
  const stops = cur.stops.filter(s => s.kind !== 'travel' && s.lat != null);
  if (!stops.length) return;
  const c = { lat: stops.reduce((s, x) => s + x.lat, 0) / stops.length, lng: stops.reduce((s, x) => s + x.lng, 0) / stops.length };
  const spread = Math.max(...stops.map(s => kmBetween(s, c)));
  btn.disabled = true; btn.textContent = 'Finding';
  try {
    const rows = await wikiNearby(c.lat, c.lng, Math.min(10, spread + 3) * 1000, 120);
    missRows = missedSights(rows, stops, { indoor, maxKm: indoor ? 8 : 6 });
    missLayer = L.layerGroup().addTo(map);
    missRows.forEach((m2, k) => L.marker([m2.lat, m2.lng], { icon: L.divIcon({ className: '', html: '<span class="pin miss">★</span>', iconSize: [22, 22], iconAnchor: [11, 11] }), title: m2.title })
      .bindPopup(`<div class="tmpop">${m2.photo ? `<img src="${esc(m2.photo)}" alt="" style="width:100%;max-height:120px;object-fit:cover;border-radius:8px">` : ''}<b>${esc(m2.title)}</b><br><span class="small">${esc(m2.desc || '')}</span><br><span class="small mute">${m2.km.toFixed(1)} km from ${esc(m2.near)}</span>
        <div class="row" style="gap:6px;margin-top:6px"><button class="ghost sm" type="button" data-missadd="${k}">Add to Day ${cur.i + 1}</button> <a class="small" href="${esc(m2.url)}" target="_blank" rel="noopener">Read more</a></div></div>`, { maxWidth: 260 }).addTo(missLayer));
    if (box) box.innerHTML = missRows.length ? `<div class="essbox"><h3>${indoor ? 'Indoor sights' : 'Sights you might miss'} near Day ${cur.i + 1}</h3><ul class="small">${missRows.map((m2, k) => `<li><b>${esc(m2.title)}</b>${m2.desc ? `, ${esc(m2.desc)}` : ''}. ${m2.km.toFixed(1)} km from ${esc(m2.near)}. <button class="linkish small" type="button" data-missadd="${k}">Add</button></li>`).join('')}</ul><p class="small mute">From Wikipedia articles near your stops. Better known places come first.</p></div>` : '<p class="small mute">Nothing well known nearby that your plan leaves out.</p>';
    toast(missRows.length ? `${missRows.length} ${indoor ? 'indoor ' : ''}sights near your stops that the plan leaves out` : indoor ? 'No well known indoor sights near these stops' : 'Your plan already covers the well known sights here');
    chip(btn, 'miss', true);
  } catch (e) { toast('Wikipedia did not answer. Try again in a minute.'); chip(btn, 'miss', false); }
  btn.disabled = false;
}

async function showEssentials(cur, M, btn) {
  const box = document.getElementById('essout');
  if (essLayer) { map.removeLayer(essLayer); essLayer = null; chip(btn, 'ess', false); if (box) box.innerHTML = ''; return; }
  const stops = cur.stops.filter(s => s.kind !== 'travel' && s.lat != null);
  if (!stops.length) return;
  btn.disabled = true; btn.textContent = 'Finding';
  try {
    const els = await osmEssentials(stops, 2000);
    const near = nearestEssentials(els, stops);
    essLayer = L.layerGroup().addTo(map);
    const dir = r => `https://www.google.com/maps/dir/?api=1&destination=${(+r.lat).toFixed(6)},${(+r.lng).toFixed(6)}&hl=en`;
    const rows = [];
    for (const kind of ESS) {
      const list = near[kind.k] || [];
      list.forEach(r => L.marker([r.lat, r.lng], { icon: L.divIcon({ className: '', html: `<span class="pin ess" style="--ec:${kind.col}">${kind.short}</span>`, iconSize: [26, 20], iconAnchor: [13, 10] }), title: r.name })
        .bindPopup(`<div class="tmpop"><b>${esc(r.name)}</b><br><span class="small">${esc(kind.label)}${r.open24 ? ' · open 24 hours' : ''}${r.emergency ? ' · emergency' : ''}</span><br><span class="small mute">${r.km.toFixed(1)} km from ${esc(r.near)}</span><p class="small"><a href="${esc(dir(r))}" target="_blank" rel="noopener">Directions</a></p></div>`, { maxWidth: 240 }).addTo(essLayer));
      if (list[0]) rows.push(`<li><b>${esc(kind.label)}:</b> <a href="${esc(dir(list[0]))}" target="_blank" rel="noopener">${esc(list[0].name)}</a>, ${list[0].km < 0.1 ? 'right at' : `${list[0].km.toFixed(1)} km from`} ${esc(list[0].near)}${list[0].open24 ? ', 24 hours' : ''}</li>`);
    }
    if (box) box.innerHTML = `<div class="essbox"><h3>Essentials near Day ${cur.i + 1}</h3>${rows.length ? `<ul class="small">${rows.join('')}</ul>` : '<p class="small mute">None mapped within 3 km of these stops.</p>'}${M.india ? `<p class="small">${EMERGENCY.india.map(([n, x]) => `${esc(n)} <a href="tel:${x}">${x}</a>`).join(' · ')}</p>` : '<p class="small">Emergency: <a href="tel:112">112</a> works across the EU and on most mobile phones.</p>'}<p class="small mute">From OpenStreetMap. Hours are not always mapped, so call ahead at night.</p></div>`;
    toast(rows.length ? 'Nearest ATM, pharmacy, hospital and more are on the map.' : 'Nothing mapped nearby');
    chip(btn, 'ess', true);
  } catch (e) { toast(e.message || 'Map search is busy'); chip(btn, 'ess', false); }
  btn.disabled = false;
}

function drawCheck(cur, sunset, wx = null) {
  const box = document.getElementById('dcheck'); if (!box) return;
  const items = dayCheck(cur.stops, cur.legs, { sunset, wx });
  const plan = items.some(x => x.indoor) && document.getElementById('miss') ? ' <button class="ghost sm" id="indoor" type="button">Show indoor sights nearby</button>' : '';
  box.innerHTML = items.length ? `<b>Day check</b><ul>${items.map(x => `<li class="dc-${x.level}">${esc(x.text)}</li>`).join('')}</ul>${plan}` : '';
}

// Public holidays that fall on the trip: expect crowds, closed offices and higher prices.
async function tripHolidays(M) {
  const dates = M.days.map(d => d.date).filter(Boolean);
  if (!dates.length || !M.india) return;
  try {
    const data = await loadJSON('data/holidays-2027.json');
    const hits = data.list.filter(h => dates.includes(h.date));
    const box = document.getElementById('holi');
    if (box && hits.length) box.innerHTML = `<b>Holiday on your trip:</b> ${hits.map(h => `${esc(h.name)} (Day ${dates.indexOf(h.date) + 1})`).join(', ')}. Expect crowds at big sights and book rides and tables early. `;
  } catch { /* optional */ }
}

// The day's weather where its first stop is: forecast within 16 days, else the same date last year.
async function dayWeather(cur, M) {
  const box = document.getElementById('wxday'); if (!box || !cur.date || !cur.stops.length) return;
  try {
    const p = cur.stops.find(s => s.kind !== 'stay') || cur.stops[0];
    const w = await tripWeather([{ date: cur.date, town: M.town(cur.i) || 'here', lat: p.lat, lng: p.lng }]);
    const x = w.rows[0]; if (!x || !document.getElementById('wxday')) return;
    drawCheck(cur, x.sunset ? toMin(x.sunset) : null, { max: x.max, min: x.min, rainPct: w.mode === 'forecast' ? x.rain : null });
    box.innerHTML = `${Math.round(x.min)}° to ${Math.round(x.max)}°${x.rain != null ? w.mode === 'forecast' ? `, rain ${Math.round(x.rain)}%` : `, ${x.rain.toFixed(0)} mm rain` : ''}${x.sunrise ? `, sunrise ${esc(x.sunrise)}, sunset ${esc(x.sunset)}` : ''} ${whyChip([w.mode === 'forecast' ? 'Open-Meteo forecast for this day.' : 'More than 16 days away, so this is the same date last year from the Open-Meteo archive, not a forecast.'])}`;
    dayAir(p.lat, p.lng, cur.date).then(a => { const b2 = document.getElementById('wxday'); if (a && b2) b2.insertAdjacentHTML('beforeend', ` <span class="aqi aqi-${a.level}">AQI ${a.aqi}, ${esc(a.text)}</span>`); }).catch(() => {});
  } catch { /* weather is a nice extra; the map works without it */ }
}


// Replace each leg's straight line with the real road route, one routing call per day.
let touched = false;
async function traceRoads(days, M, labels) {
  const myMap = map, stat = document.getElementById('rstat');
  const say = m => { if (stat && map === myMap) stat.textContent = m; };
  say('Tracing the roads');
  let ok = 0, tried = 0;
  for (const day of days) {
    // Road chains: consecutive stops joined by legs short enough to drive. Long hops stay as arcs.
    const chains = []; let cur = [];
    day.legs.forEach(l => {
      const a = day.stops[l.from], b = day.stops[l.to];
      if (l.short === 'Long' || a.lat == null || b.lat == null) { if (cur.length) chains.push(cur); cur = []; return; }
      cur.push(l);
    });
    if (cur.length) chains.push(cur);
    for (const ch of chains) {
      const pts = [day.stops[ch[0].from], ...ch.map(l => day.stops[l.to])];
      tried++;
      const r = await roadRoute(pts);
      if (map !== myMap) return; // the map was redrawn meanwhile
      if (!r) continue;
      ok++;
      // Where the car road loops far round a short hop, check the footpath and walk it if it is much shorter.
      for (let i = 0; i < ch.length; i++) {
        const seg = r[i], A = day.stops[ch[i].from], B = day.stops[ch[i].to], air = kmBetween(A, B);
        if (!seg || air > 3 || seg.km < 2.5 * air + 0.5) continue;
        const f = await footRoute(A, B);
        if (map !== myMap) return;
        if (f && f.km < 0.6 * seg.km && f.km <= 4) r[i] = { ...f, foot: true, carKm: seg.km };
      }
      ch.forEach((l, i) => {
        const seg = r[i]; if (!seg || seg.line.length < 2) return;
        (l.layers || []).forEach(x => layer.removeLayer(x));
        l.line = seg.line;
        const info = legInfo(day.stops[l.from], day.stops[l.to], { india: M.india, roadKm: seg.km });
        if (seg.foot) Object.assign(l, { mode: 'Walk', short: 'Walk', min: seg.min, cost: 0, why: [`${seg.km} km on foot at an easy 4.5 km/h`, `By car the road goes round: ${seg.carKm} km, so walking is quicker here`, 'Footpath from OpenStreetMap; check it is open before you set out'] });
        else if (info.short !== 'Long') Object.assign(l, { mode: info.mode, short: info.short, min: info.min, cost: info.cost, why: info.why });
        l.km = seg.km; l.road = true;
        drawRoad(l, labels, day.stops[l.from], day.stops[l.to]);
        const row = labels && document.querySelector(`.tmleg[data-leg="${l.k}"] .lgtxt`);
        if (row) { row.innerHTML = legText(l); const li = row.parentElement, ic = li.querySelector('.lgic'); if (ic) ic.innerHTML = icon(legIcon(l)); li.querySelectorAll('.leglinks a:not(:first-child)').forEach(x => { x.hidden = l.short === 'Walk'; }); }
      });
    }
  }
  if (ok && !touched) {
    const all = days.flatMap(d => d.legs.flatMap(l => l.road ? l.line : [])).concat(days.flatMap(d => d.stops.filter(x => x.lat != null).map(x => [x.lat, x.lng])));
    if (all.length > 1) map.flyToBounds(all, { padding: [36, 36], maxZoom: 15, duration: reduce() ? 0 : 0.8 });
  }
  const st = labels && document.querySelector('.tmstat');
  if (st && days[0]) { const t = days[0].legs.reduce((a, l) => ({ min: a.min + (+l.min || 0), cost: a.cost + (+l.cost || 0) }), { min: 0, cost: 0 }); st.textContent = `${days[0].stops.length} stops · ${Math.round(t.min)} min moving${t.cost ? ` · ${inr(t.cost)}` : ''}`; }
  say(!tried ? '' : ok === tried ? 'Routes follow real roads' : ok ? 'Some legs show straight lines: the road service did not answer for them' : 'Road routes are not available right now, so legs show straight lines');
  if (ok === tried) setTimeout(() => { if (map === myMap && stat) stat.classList.add('fade'); }, 2500);
}

// A road leg: soft halo, solid line, a flow of dots in the direction of travel, and arrows along it.
function drawRoad(l, labels, a, b) {
  const line = l.line, col = labels ? costColour(l.cost) : l.col, w = labels ? legWeight(l.min) : 3.5;
  l.col = col;
  l.layers = [
    L.polyline(line, { color: col, weight: w + 7, opacity: 0.14, interactive: false, lineJoin: 'round' }).addTo(layer),
    L.polyline(line, { color: col, weight: w, opacity: 0.95, interactive: false, lineJoin: 'round', className: 'leg-road' }).addTo(layer),
    L.polyline(line, { color: '#ffffff', weight: Math.max(2, w - 2.5), opacity: 0.9, dashArray: '1 14', lineCap: 'round', interactive: false, className: reduce() ? '' : 'leg-flow' }).addTo(layer)
  ];
  // A place off the road network (a hilltop fort, a lake shore): a short dotted link from the road to the pin.
  [[a, line[0]], [b, line[line.length - 1]]].forEach(([s, end]) => {
    if (s?.lat != null && kmBetween(s, { lat: end[0], lng: end[1] }) > 0.04) l.layers.push(L.polyline([[s.lat, s.lng], end], { color: col, weight: 2, opacity: 0.7, dashArray: '2 6', interactive: false }).addTo(layer));
  });
  const n = line.length;
  [0.33, 0.66].forEach(f => {
    const i = Math.max(1, Math.min(n - 1, Math.floor(n * f)));
    const ang = bearing(line[i - 1], line[i]);
    l.layers.push(L.marker(line[i], { icon: L.divIcon({ className: '', html: `<span class="arrowhead" style="--c:${col};transform:rotate(${ang}deg)"></span>`, iconSize: [14, 14], iconAnchor: [7, 7] }), interactive: false, keyboard: false }).addTo(layer));
  });
  if (labels) {
    const at = line[Math.floor(n * 0.45)];
    l.layers.push(L.marker(at, { icon: L.divIcon({ className: '', html: `<span class="leglbl" data-leg="${l.k}" style="--lc:${col}">${esc(l.short)} ${esc(l.min)}m · ${esc(l.km)} km${l.cost ? ` · ${inr(l.cost)}` : ''}</span>`, iconSize: null }), interactive: false, keyboard: false }).addTo(layer));
  }
}

// Drag a stop card by its grip to reorder the day. Arrow keys on the grip do the same.
function dragReorder(el, cur, M, save) {
  const list = el.querySelector('.tmlist.can-drag'); if (!list) return;
  const move = (s, by) => { const step = Math.sign(by); for (let i = 0; i < Math.abs(by); i++) M.shift(cur.i, s, step); };
  list.addEventListener('keydown', e => {
    const g = e.target.closest('[data-grip]'); if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const s = cur.stops.find(x => String(x.id) === g.dataset.grip); if (!s) return;
    const k = cur.stops.indexOf(s), to = k + (e.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= cur.stops.length) return;
    move(s, to - k); save(`${s.name} moved ${e.key === 'ArrowUp' ? 'earlier' : 'later'}`);
    setTimeout(() => document.querySelector(`[data-grip="${CSS.escape(g.dataset.grip)}"]`)?.focus(), 50);
  });
  list.addEventListener('pointerdown', e => {
    const g = e.target.closest('[data-grip]'); if (!g) return;
    const li = g.closest('.tmstop'); const s = cur.stops.find(x => String(x.id) === g.dataset.grip); if (!li || !s) return;
    e.preventDefault(); g.setPointerCapture(e.pointerId);
    const cards = [...list.querySelectorAll('.tmstop')];
    const from = cards.indexOf(li);
    const rect = li.getBoundingClientRect(), y0 = e.clientY;
    li.classList.add('dragging'); list.classList.add('is-dragging');
    let to = from;
    const onMove = ev => {
      const dy = ev.clientY - y0;
      li.style.transform = `translateY(${dy}px) scale(1.02)`;
      const mid = rect.top + rect.height / 2 + dy;
      to = cards.reduce((best, c, i) => { const r = c.getBoundingClientRect(); return mid > r.top + r.height / 2 ? i : best; }, 0);
      if (to < from) to = Math.max(0, cards.findIndex(c => mid < c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2));
      cards.forEach((c, i) => c.classList.toggle('drop-before', i === to && to < from));
      cards.forEach((c, i) => c.classList.toggle('drop-after', i === to && to > from));
    };
    const onUp = () => {
      g.removeEventListener('pointermove', onMove); g.removeEventListener('pointerup', onUp); g.removeEventListener('pointercancel', onUp);
      li.classList.remove('dragging'); list.classList.remove('is-dragging'); li.style.transform = '';
      cards.forEach(c => c.classList.remove('drop-before', 'drop-after'));
      if (to !== from && to >= 0) { move(s, to - from); save(`${s.name} moved to stop ${to + 1}. Times and rides updated.`); }
    };
    g.addEventListener('pointermove', onMove); g.addEventListener('pointerup', onUp); g.addEventListener('pointercancel', onUp);
  });
}

const legText = leg => `<b>${esc(leg.short)}</b> ${esc(leg.min)} min · ${esc(leg.km)} km${leg.road ? (leg.short === 'Walk' ? ' on foot' : ' by road') : ''}${leg.cost ? ` · about ${inr(leg.cost)}` : leg.cost === 0 ? ' · free' : ''}`;

// The point a fraction f of the way along a line, by distance, so the dot moves at an even pace on winding roads.
function along(line, f) {
  if (!line.cum) { let d = 0; line.cum = line.map((p, i) => (d += i ? Math.hypot(p[0] - line[i - 1][0], (p[1] - line[i - 1][1]) * Math.cos(p[0] * Math.PI / 180)) : 0)); }
  const c = line.cum, want = f * c[c.length - 1];
  let i = 1; while (i < c.length - 1 && c[i] < want) i++;
  const a = line[i - 1], b = line[i], seg = c[i] - c[i - 1] || 1, t = Math.max(0, Math.min(1, (want - c[i - 1]) / seg));
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
const legIcon = leg => ({ Walk: 'user', Auto: 'car', Cab: 'car', Taxi: 'car', Car: 'car', Long: 'train' }[leg.short] || 'route');
