import * as S from '../store.js';
import { loadJSON, esc, $, $$, fmtDay, fmtLong, addDays, diffDays, today, toHM, toMin, toast, whyChip, download, csvRow, enc, dec, copy, inr, fresh, sheet, removeWithUndo } from '../ui.js';
import { tripIcs, remindersIcs } from '../ics.js';
import { askRules } from '../askrules.js';
import { tripWeather } from '../weather.js';
import { tripPack, forget, aiRefine } from '../live/trip.js';
import { attach, resolve } from '../live/ac.js';
import { slug } from '../live/build.js';
import * as C from '../connectors.js';
import { bookingPlan, bookingNeed, LEVELS } from '../booking.js';
import { suggestRoute, buildPlan, legBetween, PACES } from '../engine.js';
import { maps, mapsRoute, trainWindows, gcal } from '../links.js';
import { go } from '../app.js';
import { applyEats, kmBetween, legLinks } from '../tripgeo.js';
import { icon, catIcon } from '../icons.js';
import { aiOn, claude, profileFor, aiLabel, aiKind, freeIsFree } from '../live/ai.js';
import { chatWanted } from '../live/chat.js';
import { mealPicks, stayPicks, stayLinks } from '../live/picks.js';
import { briefCached, getBrief, briefHtml, briefLine, tripBudget } from '../live/brief.js';
import { fillTransit } from '../live/transit.js';
import { aiTask, aiCached, aiReady, aiWhyNot } from '../live/aitask.js';
import { hilly } from '../live/geo.js';
import { micButton, bindMics } from '../voice.js';
import { wearAdvice } from '../wear.js';
import { rainSwaps, rainNote, wetDays, goldenHour, goldenPick, daySteps, hop, fairFare, busyNote, climb } from '../extras.js';
import { needLeaflet } from '../lazy.js';
import { addBase } from '../mapbase.js';
import { fxPicker, fxConverter, bindFx } from '../fxui.js';
import { currencyOf } from '../fx.js';

const townName = (pack, id) => pack.towns.find(t => t.id === id)?.name || id;
// The head of a list item: up to the first comma that is not inside brackets ("Neutral colours (khaki, olive)" stays whole).
const headOf = t => { t = String(t || ''); let d = 0; for (let i = 0; i < t.length; i++) { const c = t[i]; if (c === '(') d++; else if (c === ')') d = Math.max(0, d - 1); else if (c === ',' && !d) return t.slice(0, i); } return t; };

// The plan as plain text for WhatsApp and other chats: bold days with *, a map link per stop.
// One day for someone at home: where you will be and when, the town you sleep in, and when you will check in.
// The day is today when the trip is on, else the next day of it, else the first.
export function familyText(trip, plan, pack, now = today()) {
  const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
  const d = plan.days.find(x => x.date === now) || plan.days.find(x => x.date > now) || plan.days[0];
  if (!d) return '';
  const stops = d.items.filter(x => x.s != null && (x.place || x.kind === 'travel' || x.kind === 'event'));
  const last = stops[stops.length - 1];
  const back = last ? Math.min(23 * 60, Math.ceil((last.e || last.s) / 60) * 60 + 60) : 21 * 60;
  const ll = p => p && p.lat != null && !p.approx ? ` https://maps.google.com/?q=${(+p.lat).toFixed(5)},${(+p.lng).toFixed(5)}` : '';
  return [`*Where I will be, ${fmtDay(d.date)}*`, ...stops.map(x => `${hm(x.s)} ${shortTitle(x)}${ll(x.place)}`),
    `Night in ${townName(pack, d.to)}.`, `I will check in by ${hm(back)}. If you do not hear from me, call me first, then the stay.`, '', `(${trip.title}, planned on Raahi)`].join('\n');
}

export function planText(trip, plan, { links = true } = {}) {
  const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
  const lines = [`*${trip.title}*`, `${fmtDay(trip.start.date)} to ${fmtDay(trip.end.date)}`, ''];
  plan.days.forEach((d, i) => {
    lines.push(`*Day ${i + 1}, ${fmtDay(d.date)}*`);
    d.items.filter(x => x.s != null && (x.place || x.kind === 'event' || (x.kind === 'travel' && /^(Arrive|Depart|Drive|Train|Bus|Fly)/.test(x.title || '')))).forEach(x => {
      const name = x.place?.name || x.title;
      const map = links && x.place?.lat != null ? ` https://maps.google.com/?q=${(+x.place.lat).toFixed(5)},${(+x.place.lng).toFixed(5)}` : '';
      lines.push(`${hm(x.s)} ${name}${map}`);
      if (x.place?.id && trip.notes?.[x.place.id]) lines.push(`   Note: ${trip.notes[x.place.id]}`);
    });
    lines.push('');
  });
  lines.push('Planned with Raahi');
  return lines.join('\n');
}

// The name a trip's title carries across pages, so its card on the home page grows into this title.
// The open trip's tools, for search (Ctrl K) to run; one listener for the whole app.
let currentTool = null;
addEventListener('raahi:tool', e => { if (currentTool && /^#\/trip\//.test(location.hash)) currentTool(e.detail); });

// The trip's cover photo, full bleed behind its title; it carries the same name as the photo on the home card.
// Wikimedia thumbnails come in set widths: ask for one as wide as the screen, so a full-bleed photo stays sharp.
const coverImg = trip => {
  if (!trip.cover) return '';
  const at = w => trip.cover.replace(/\/\d+px-/, `/${w}px-`);
  const set = /\/\d+px-/.test(trip.cover) && /wikimedia\.org/.test(trip.cover) ? ` srcset="${esc(at(500))} 500w, ${esc(at(960))} 960w, ${esc(at(1280))} 1280w, ${esc(at(1920))} 1920w" sizes="100vw"` : '';
  return `<img class="th-img" src="${esc(trip.cover)}"${set} alt="" referrerpolicy="no-referrer" fetchpriority="high" style="view-transition-name:${vtName(trip.id)}-img">`;
};

export const vtName = id => `trip-${String(id).replace(/[^a-z0-9_-]/gi, '')}`;

export const travellerProfile = trip => {
  const list = S.profiles().filter(p => (trip.profileIds || []).includes(p.id));
  const base = S.blend(list.length ? list : [S.active()]);
  // What they said they love for this trip lifts those interests, without lowering the others.
  const weights = trip.likes?.length ? Object.fromEntries(Object.entries(base.weights || {}).map(([k, v]) => [k, trip.likes.includes(k) ? Math.max(v, 0.9) : v])) : base.weights;
  return Object.assign({}, base, { pace: trip.pace || base.pace, weights }, trip.budget ? { budget: { low: 'budget', mid: 'mid', high: 'premium' }[trip.budget] || base.budget } : {}, trip.diet ? { diet: trip.diet } : {}, trip.gems ? { gems: true } : {});
};

export async function render(el, r) {
  if (r.id === 'import') return importTrip(r);
  const trip = S.getTrip(r.id);
  if (trip?.custom) { go(`#/map/${trip.id}?day=0`); return; }
  if (!trip) { el.innerHTML = '<div class="wrap band"><h2>Trip not found</h2><p><a href="#/">Plan a new trip</a></p></div>'; return; }
  // While live data loads: what Raahi is doing, step by step (as Perplexity shows its work), over quiet skeleton days.
  el.innerHTML = `<section class="trip-hero${trip.cover ? ' has-cover' : ''}">${coverImg(trip)}<div class="wrap"><h1 style="view-transition-name:${vtName(trip.id)}">${esc(trip.title)}</h1><p class="th-meta">Planning your days. The first time takes 5 to 20 seconds.</p>
    <ol class="buildsteps" id="ld" aria-live="polite"><li>Gathering live places, hours and photos</li></ol></div></section>
    <section class="band"><div class="wrap narrow"><div class="skel"></div><div class="skel"></div><div class="skel short"></div></div></section>`;
  const step = m => { const ol = document.getElementById('ld'); if (!ol) return; const last = ol.lastElementChild;
    if (last && last.textContent === m) return; last?.classList.add('done');
    const li = document.createElement('li'); li.textContent = m; ol.append(li); while (ol.children.length > 4) ol.firstElementChild.remove(); };
  let pack;
  try { pack = await tripPack(trip, step); }
  catch (e) { el.innerHTML = `<section class="band"><div class="wrap"><h2>Could not load live data</h2><p>${esc(e.message || e)}</p><p><button class="btn" id="retry" type="button">Try again</button> <a class="ghost" href="#/">Back</a></p></div></section>`; $('#retry').addEventListener('click', () => render(el, r)); return; }
  if (r.sub !== 'setup' && !trip.nights?.length && trip.quick) {
    // Planned from the one-step form: suggest the nights now and go straight to the plan.
    const sr = suggestRoute(pack, trip, travellerProfile(trip));
    trip.nights = sr.nights; trip.routeNotes = sr.notes; trip.ready = true; delete trip.quick; S.saveTrip(trip);
  }
  if (r.sub === 'setup' || (!trip.nights?.length && !trip.ready)) return setup(el, trip, pack);
  return itinerary(el, trip, pack, r);
}

function importTrip(r) {
  try {
    const t = dec(r.query.d);
    t.id = S.uid(); t.title = t.title + ' (shared)'; t.profileIds = [S.active().id];
    S.saveTrip(t); toast('Trip added to your list'); go(`#/trip/${t.id}`);
  } catch (e) { toast('That share link is not valid'); go('#/'); }
}

/* ---------- setup ---------- */
function setup(el, trip, pack) {
  const prof = travellerProfile(trip);
  const townOpts = sel => pack.towns.map(t => `<option value="${esc(t.id)}" ${t.id === sel ? 'selected' : ''}>${esc(t.full || t.name)}</option>`).join('');
  const order = [...trip.towns, ...pack.loop.filter(id => !trip.towns.includes(id))];
  const profs = S.profiles();

  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <p class="small mute"><a href="#/">Plan</a> / ${esc(pack.name)}</p>
    <h1>Edit the trip</h1>
    <p class="mute">Change times, towns, order and nights. Build again and the plan follows.</p>
  </div></section>
  <section class="band"><div class="wrap grid g2">
    <div class="card grid">
      <label class="f">Trip name<input id="t-title" value="${esc(trip.title)}"></label>
      <label class="f">Home: where the journey starts and ends<input id="t-home" value="${esc(trip.home?.name || '')}" placeholder="Your city"></label>
      <h3>Arrive in the region</h3>
      <div class="grid g3">
        <label class="f">Date<input id="a-date" type="date" value="${esc(trip.start.date)}"></label>
        <label class="f">Time<input id="a-time" type="time" value="${esc(trip.start.time)}"></label>
        <label class="f">At<select id="a-town">${townOpts(trip.start.town)}</select></label>
      </div>
      <label class="f">How you arrive (optional)<input id="a-label" placeholder="Train 12955 or flight 6E 211" value="${esc(trip.start.label)}"></label>
      <h3>Leave the region</h3>
      <div class="grid g3">
        <label class="f">Date<input id="d-date" type="date" value="${esc(trip.end.date)}"></label>
        <label class="f">Time<input id="d-time" type="time" value="${esc(trip.end.time)}"></label>
        <label class="f">From<select id="d-town">${townOpts(trip.end.town)}</select></label>
      </div>
      <label class="f">How you leave (optional)<input id="d-label" placeholder="Train 12954 or flight 6E 212" value="${esc(trip.end.label)}"></label>
      <div class="grid g3">
        <label class="f">Travellers<input id="t-n" type="number" min="1" max="12" value="${esc(trip.travellers)}"></label>
        <label class="f">Pace<select id="t-pace">${Object.keys(PACES).map(p => `<option ${p === trip.pace ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      </div>
      <fieldset style="border:0;padding:0"><legend class="small" style="font-weight:600">Whose travel style to use</legend>
        <div class="row">${profs.map(p => `<label class="chip"><input type="checkbox" class="t-prof" value="${esc(p.id)}" style="width:auto;min-height:auto" ${(trip.profileIds || []).includes(p.id) ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</div>
        <p class="small mute">Several travellers: interests are averaged and the slowest pace wins.</p></fieldset>
    </div>
    <div class="grid" style="align-content:start">
      <div class="card">
        <h3>Places to cover ${whyChip(['Ticked places get at least one night each, in this order.', 'Untick one to skip it. Use the arrows to change the order.', 'Add any town, city or park in the world: places, hours and photos are fetched live.'])}</h3>
        <div class="stops" id="towns">${order.map(id => `<div class="stopr" data-id="${esc(id)}"><label class="row"><input type="checkbox" style="width:auto;min-height:auto" ${trip.towns.includes(id) ? 'checked' : ''}> ${esc(townName(pack, id))}</label><span class="row"><button class="ghost sm" data-mv="-1" type="button" aria-label="Move up">Up</button><button class="ghost sm" data-mv="1" type="button" aria-label="Move down">Down</button></span></div>`).join('')}</div>
        <div class="row" style="margin-top:10px;align-items:flex-end"><label class="f" style="flex:1">Add a stop<input id="add-stop" placeholder="Search any town or park"></label><button class="ghost" id="add-go" type="button">Add</button></div>
        <p class="small mute">${esc(pack.notes?.join(' ') || '')}</p>
      </div>
      <div class="card">
        <h3>Fixed events</h3>
        <p class="small mute">A wedding, a meeting, a concert. Raahi plans around it and keeps you in that town.</p>
        <div id="evs">${(trip.events || []).map((ev, i) => `<div class="stopr"><span><b>${esc(ev.title)}</b> in ${esc(townName(pack, ev.town))}<br><span class="small mute">${esc(fmtDay(ev.startDate))} ${esc(ev.startTime)} to ${esc(fmtDay(ev.endDate))} ${esc(ev.endTime)}</span></span><button class="ghost sm" data-del="${i}" type="button">Remove</button></div>`).join('') || '<p class="small mute">None yet.</p>'}</div>
        <details style="margin-top:10px"><summary>Add an event</summary>
          <div class="grid g3" style="margin-top:8px">
            <label class="f">Title<input id="e-title" placeholder="Wedding"></label>
            <label class="f">Town<select id="e-town">${townOpts(pack.loop[1] || pack.loop[0])}</select></label>
            <label class="f">Prep hours<input id="e-prep" type="number" min="0" max="6" step="0.5" value="2"></label>
            <label class="f">Starts<input id="e-sd" type="date" value="${esc(trip.start.date)}"></label>
            <label class="f">at<input id="e-st" type="time" value="17:00"></label>
            <label class="f">Ends<input id="e-ed" type="date" value="${esc(trip.end.date)}"></label>
            <label class="f">at<input id="e-et" type="time" value="19:00"></label>
          </div>
          <p><button class="ghost" id="e-add" type="button">Add event</button></p>
        </details>
      </div>
      <div class="card">
        <h3>Nights</h3>
        <div id="nights"></div>
        <div class="row" style="margin-top:10px"><button class="ghost" id="suggest" type="button">Suggest nights</button><button class="btn" id="build" type="button">Build my plan</button></div>
      </div>
    </div>
  </div></section>`;

  const read = () => {
    trip.title = $('#t-title').value.trim() || trip.title;
    trip.start = { date: $('#a-date').value, time: $('#a-time').value || '09:00', town: $('#a-town').value, label: $('#a-label').value.trim() };
    trip.end = { date: $('#d-date').value, time: $('#d-time').value || '20:00', town: $('#d-town').value, label: $('#d-label').value.trim() };
    trip.travellers = +$('#t-n').value || 1; trip.pace = $('#t-pace').value;
    trip.profileIds = $$('.t-prof').filter(c => c.checked).map(c => c.value);
    trip.towns = $$('#towns .stopr').filter(r => r.querySelector('input').checked).map(r => r.dataset.id);
  };
  const N = () => Math.max(0, diffDays($('#a-date').value, $('#d-date').value));
  const drawNights = notes => {
    const n = N();
    if (trip.nights.length !== n) trip.nights = Array(n).fill(null).map((_, i) => trip.nights[i] || trip.towns[0] || pack.loop[0]);
    $('#nights').innerHTML = (n ? `<div class="grid" style="gap:6px">${trip.nights.map((v, i) => `<label class="sl" style="grid-template-columns:110px minmax(0,1fr)"><span class="small">${esc(fmtDay(addDays($('#a-date').value, i)))}</span><select data-n="${i}">${pack.towns.map(t => `<option value="${esc(t.id)}" ${t.id === v ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>`).join('')}</div>` : '<p class="small mute">Same-day trip: no nights.</p>')
      + (notes ? `<ul class="small mute">${notes.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
    $$('#nights select').forEach(s => s.addEventListener('change', () => { trip.nights[+s.dataset.n] = s.value; S.saveTrip(trip); }));
  };
  const suggest = () => { read(); const r = suggestRoute(pack, trip, travellerProfile(trip)); trip.nights = r.nights; trip.routeNotes = r.notes; S.saveTrip(trip); drawNights(r.notes); };
  if (!trip.nights.length) suggest(); else drawNights(trip.routeNotes);

  $('#towns').addEventListener('click', e => {
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const row = b.closest('.stopr'), dir = +b.dataset.mv;
    if (dir < 0 && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
    if (dir > 0 && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
  });
  $('#evs').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; read(); trip.events.splice(+b.dataset.del, 1); S.saveTrip(trip); setup(el, trip, pack); });
  $('#e-add').addEventListener('click', () => {
    read();
    const ev = { id: S.uid(), title: $('#e-title').value.trim() || 'Event', town: $('#e-town').value, startDate: $('#e-sd').value, startTime: $('#e-st').value, endDate: $('#e-ed').value, endTime: $('#e-et').value, prepHrs: +$('#e-prep').value };
    if (ev.endDate < ev.startDate) { toast('Event ends before it starts'); return; }
    trip.events = [...(trip.events || []), ev]; S.saveTrip(trip); suggest(); setup(el, trip, pack);
  });
  $('#suggest').addEventListener('click', suggest);
  const addStop = async p => {
    try { p = p || await resolve($('#add-stop')); } catch (err) { toast(`${err.message || 'Place search is busy'}. Try again in a minute.`); return; }
    if (!p) { toast('Type a place first'); return; }
    read();
    if ((trip.dests || []).some(d => d.name === p.name)) { toast(`${p.name} is already in the trip`); return; }
    forget(trip);
    // The trip used to end in the last stop: it now ends in the new one, so the plan does not drive back.
    const lastId = trip.towns[trip.towns.length - 1];
    trip.dests = [...trip.dests, { name: p.name, lat: p.lat, lng: p.lng, region: p.region, type: p.type, label: p.label }];
    trip.towns = [...trip.towns, slug(p.name)];
    if (trip.end?.town === lastId) trip.end.town = slug(p.name);
    trip.nights = []; S.saveTrip(trip); go(`#/trip/${trip.id}/setup`);
  };
  attach($('#t-home'), p => { trip.home = { name: p.name, lat: p.lat, lng: p.lng, region: p.region || '' }; S.saveTrip(trip); toast(`Home set to ${p.name}`); });
  $('#t-home').addEventListener('change', e => { if (!e.target.value.trim()) { trip.home = null; S.saveTrip(trip); } });
  attach($('#add-stop'), addStop);
  $('#add-go').addEventListener('click', () => addStop());
  $('#build').addEventListener('click', () => {
    read();
    if (trip.end.date < trip.start.date) { toast('Leave date is before arrive date'); return; }
    if (trip.nights.length !== N()) suggest();
    // Overnight arrival before noon means the train left the day before.
    trip.outDate = trip.start.time < '12:00' ? addDays(trip.start.date, -1) : trip.start.date;
    trip.retDate = trip.end.date;
    trip.ready = true; S.saveTrip(trip); go(`#/trip/${trip.id}`);
  });
}

/* ---------- itinerary ---------- */
function itinerary(el, trip, pack, r) {
  el = fresh(el);
  const prof = travellerProfile(trip);
  const plan = applyEats(buildPlan(pack, trip, prof), trip);
  // The journey at a glance: home, each base with its nights, and home again, on one line.
  const bases = [];
  trip.nights.forEach((n, i) => {
    const d = addDays(trip.start.date, i), last = bases[bases.length - 1];
    const ev = (trip.events || []).find(e => d >= e.startDate && d < e.endDate);
    if (last && last.town === n) { last.nights++; if (ev) last.ev = ev.title; } else bases.push({ town: n, from: d, nights: 1, ev: ev?.title || '' });
  });
  const shortDay = d => fmtDay(d).replace(/\s+[A-Z][a-z]{2}$/, '');
  const nightsBar = `<ol class="journey" aria-label="Your route">${trip.home?.name ? `<li class="jn home"><b>${esc(trip.home.name)}</b><small>${esc(shortDay(trip.outDate || trip.start.date))}</small></li>` : ''}${bases.map(b => `<li class="jn${b.ev ? ' ev' : ''}"><b>${esc(townName(pack, b.town))}</b><small>${b.nights} night${b.nights > 1 ? 's' : ''}${b.ev ? `, ${esc(b.ev)}` : ''}</small></li>`).join('')}${trip.home?.name ? `<li class="jn home"><b>${esc(trip.home.name)}</b><small>${esc(shortDay(trip.end.date))}</small></li>` : ''}</ol>`;

  // The trip's cover on the home page: the first photo in the plan.
  // The cover is the trip's best-known sight with a photo (a must-see before a hidden gem), not just the first photo.
  const cover = plan.days.flatMap(d => d.items).filter(x => x.place?.photo && x.place.kind !== 'meal')
    .sort((a, b) => (b.place.prio || 0) - (a.place.prio || 0) || (b.place.score || 0) - (a.place.score || 0))[0]?.place.photo || '';
  if (cover && trip.cover !== cover) { trip.cover = cover; S.saveTrip(trip); }
  const alarms = bookingAlarms(trip, pack, plan);
  // One list of what to book, so the step, the fold and the card always show the same number.
  const bk = bookCard(trip, pack, plan, alarms);
  const left = Math.max(0, bk.n - (bk.done || 0));
  const dayLinks = plan.days.map((d, i) => `<button type="button" data-day="${i}"><b>${i + 1}</b><span>${esc(fmtDay(d.date).split(' ')[0])}</span></button>`).join('');
  const range = (() => { const a = fmtDay(trip.start.date), b = fmtDay(trip.end.date); const [, d1, m1] = a.split(' '), [, d2, m2] = b.split(' '); return m1 === m2 ? `${a.split(' ')[0]} ${d1} to ${b.split(' ')[0]} ${d2} ${m2}` : `${a} to ${b}`; })();
  const tab = ['plan', 'book', 'more'].includes(r.query?.tab) ? r.query.tab : 'plan';
  const sel = t => (t === tab ? ' aria-selected="true"' : ' aria-selected="false"');

  el.innerHTML = `
  <section class="trip-hero${trip.cover ? ' has-cover' : ''}">${coverImg(trip)}<div class="wrap">
    <h1 style="view-transition-name:${vtName(trip.id)}">${esc(trip.title)}</h1>
    <p class="th-meta">${esc(range)} · ${esc(trip.travellers)} traveller${trip.travellers > 1 ? 's' : ''}</p>
    ${plan.days.flatMap(d => d.items).filter(x => x.place?.photo).length >= 2 ? `<button class="th-play noprint" id="trailer" type="button"><span class="thp-i">${icon('play')}</span>${trip.end.date < today() ? 'Relive the trip' : 'Play the trip'}</button>` : ''}
    <div class="nightbar">${nightsBar}</div>
  </div></section>
  <nav class="tabbar noprint" aria-label="Trip"><div class="wrap">
    <div class="tabs" role="tablist">
      <button type="button" role="tab" data-tab="plan"${sel('plan')}>Plan</button>
      <button type="button" role="tab" data-tab="book"${sel('book')}>Book${left ? ` <span class="tb-n" id="bk-step">${left}</span>` : '<span id="bk-step" hidden></span>'}</button>
      <button type="button" role="tab" data-tab="more"${sel('more')}>Essentials</button>
    </div>
    <a class="icbtn" href="#/map/${esc(trip.id)}?day=0" aria-label="Map">${icon('map')}</a>
    <button class="icbtn" id="tools" type="button" aria-label="More">${icon('more')}</button>
  </div></nav>

  <section class="band pane" data-pane="plan"${tab === 'plan' ? '' : ' hidden'}><div class="wrap split"><div class="plancol">
    ${pack.places.some(p => p.kind !== 'meal') ? '' : `<div class="nodata noprint" role="status"><p><b>Places did not load.</b> ${navigator.onLine === false ? 'You are offline.' : 'The map and travel guides did not answer.'} The days keep your travel and fixed times; sights come in when you try again.</p><button class="btn sm" id="reload-places" type="button">Try again</button></div>`}
    <div class="daytabs noprint">${dayLinks}</div>
    ${homeLeg(trip, pack, 'out')}
    ${plan.days.map((d, i) => dayCard(d, i, pack, prof, trip)).join('')}
    ${homeLeg(trip, pack, 'back')}
    ${plan.leftovers.length ? `<button type="button" class="quiet-row noprint" id="leftovers">${plan.leftovers.length} more place${plan.leftovers.length > 1 ? 's' : ''} did not fit${icon('chev')}</button>` : ''}
    ${plan.removed?.length ? `<p class="small mute noprint" style="margin-top:12px">Removed: ${plan.removed.map(p => `${esc(p.name)} <button class="linkish" data-restore="${esc(p.id)}" type="button">Restore</button>`).join(', ')}</p>` : ''}
  </div><div id="sidemap" class="noprint" aria-label="Map of the day in view"></div></div></section>

  <section class="band pane" data-pane="book"${tab === 'book' ? '' : ' hidden'}><div class="wrap narrow">
    <h2>What to book</h2>
    <p class="mute" id="bk-sum">${bk.n ? `${bkLine(bk)}${bk.trains && bk.done < bk.n ? '. Trains open 60 days before' : ''}` : 'Nothing needs booking ahead'}</p>
    ${bk.n ? `<div class="bkprog" role="progressbar" aria-label="Booked" aria-valuemin="0" aria-valuemax="${bk.n}" aria-valuenow="${bk.done}"><i style="width:${Math.round(bk.done / bk.n * 100)}%"></i></div>` : ''}
    ${bk.html || ''}
  </div></section>

  <section class="band pane" data-pane="more"${tab === 'more' ? '' : ' hidden'}><div class="wrap narrow">
    <div class="ess"><h2>Weather and what to pack</h2><p class="mute" id="wx-sum">For your towns and dates</p><div id="wx"><p class="small mute">Loading weather for your towns and dates.</p></div></div>
    <div class="ess" id="bf-fold"><h2>Food, stays and SIM</h2><p class="mute" id="bf-sum">${chatWanted() ? 'Asking the AI travel agent' : 'Turn on the AI in Settings for a plan fitted to you'}</p><div id="bf-body"></div><h3>Getting around</h3><div id="transit"><p class="small mute">Public transport, where a city has it worth using.</p></div></div>
    <div class="ess"><h2>Budget</h2><p class="mute">${(() => { const c = costLines(trip, pack, plan, prof); return c ? `About ${esc(inr(c.total))} each` : 'Estimate and currency converter'; })()}</p>${costCard(trip, pack, plan, prof)}</div>
    <div class="ess"><h2>Good to know</h2>${(() => {
      // The first four, the rest folded: a list of tips should read in a glance.
      const all = [...(pack.tips || []), ...(pack.notes || [])];
      const li = x => `<li>${esc(x)}</li>`;
      return `<ul class="clean">${all.slice(0, 4).map(li).join('')}</ul>${all.length > 4 ? `<details class="tipsmore"><summary>${all.length - 4} more</summary><ul class="clean">${all.slice(4).map(li).join('')}</ul></details>` : ''}`;
    })()}
      <p class="small mute">Live data fetched ${esc(pack.updated || '')}. Sources: ${esc((pack.sources || []).join('; '))}. ${(pack.links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join(' · ')}</p></div>
  </div></section>
  <div id="ai-slot" class="noprint"></div>`;

  // Tabs: Plan, Book, Essentials. The address keeps the tab, so back and reload land in the same place.
  const show = t => {
    $$('[data-tab]', el).forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
    $$('[data-pane]', el).forEach(p => { p.hidden = p.dataset.pane !== t; });
    history.replaceState(null, '', `#/trip/${trip.id}${t === 'plan' ? '' : `?tab=${t}`}`);
  };
  // The new tab slides in from the side it sits on (Plan, Book, Essentials), like a segmented control on a phone.
  const ORDER = ['plan', 'book', 'more'];
  let current = tab;
  const swap = t => {
    if (t === current) return;
    const dir = ORDER.indexOf(t) > ORDER.indexOf(current) ? 'fwd' : 'back';
    current = t;
    if (typeof document.startViewTransition !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) { show(t); return; }
    const root = document.documentElement; root.dataset.vt = `tab-${dir}`;
    const tr = document.startViewTransition(() => show(t));
    tr.finished.finally(() => { if (root.dataset.vt === `tab-${dir}`) delete root.dataset.vt; });
  };
  $$('[data-tab]', el).forEach(b => b.addEventListener('click', () => {
    swap(b.dataset.tab);
    // Only when scrolled past the trip header: land at the top of the new tab, under the bar.
    const hero = el.querySelector('.trip-hero'); const y = hero ? hero.offsetTop + hero.offsetHeight - 56 : 0;
    if (scrollY > y) scrollTo({ top: y, behavior: 'smooth' });
  }));
  $$('.daytabs button', el).forEach(b => b.addEventListener('click', () => document.getElementById('day' + b.dataset.day)?.scrollIntoView({ behavior: 'smooth' })));
  $('#reload-places', el)?.addEventListener('click', () => render(document.getElementById('view'), r));
  $('#leftovers', el)?.addEventListener('click', async () => {
    const v = await sheet({ title: `${plan.leftovers.length} more places`, sub: 'They did not fit the days. Tap one to add it to a day.', cols: 1, items: plan.leftovers.map(l => ({ value: l.place.id, label: l.place.name, sub: `${townName(pack, l.place.town)}${l.why ? `. ${l.why}` : ''}`, icon: icon(catIcon(l.place.cat?.[0])) })) });
    if (!v) return;
    const place = pack.places.find(p => p.id === v);
    const d = await sheet({ title: `Add ${place?.name || 'it'} to`, cols: 2, items: plan.days.map((x, i) => ({ value: x.date, label: `Day ${i + 1}, ${fmtDay(x.date)}`, sub: townName(pack, x.to), icon: icon('calendar') })) });
    if (d) { trip.pins = { ...(trip.pins || {}), [v]: d }; rerender(`Added to ${fmtDay(d)}`); }
  });
  $$('[data-scroll]', el).forEach(a => a.addEventListener('click', e => { e.preventDefault(); document.getElementById(a.dataset.scroll)?.scrollIntoView({ behavior: 'smooth' }); }));
  const rerender = msg => { S.saveTrip(trip); if (msg) toast(msg); render(el, { ...r, query: { keepScroll: 1 } }); };
  el.addEventListener('click', async e => {
    // A stop: its sheet. A day's three dots: that day's options. The food and stay line: the picks.
    const st = e.target.closest('[data-it]');
    if (st) {
      const [di, k] = st.dataset.it.split(':').map(Number), d = plan.days[di], it = d?.items[k]; if (!it) return;
      const v = await sheet(itemSheet(it, d.date, trip, pack));
      const p = it.place;
      if (v === 'skip' && p) {
        const pinned = trip.pins?.[p.id];
        // The same place can sit in two nearby towns' lists: removing it removes it from the whole trip.
        const key = x => String(x.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
        const ids = pack.places.filter(x => x.id === p.id || key(x) === key(p)).map(x => x.id);
        trip.skip = [...new Set([...(trip.skip || []), ...ids])]; if (trip.pins) delete trip.pins[p.id]; try { S.learn(S.active(), p, 'skip'); } catch { /* profile store busy */ }
        S.saveTrip(trip); render(el, { ...r, query: { keepScroll: 1 } });
        // Gmail-style undo: the stop and its pin come back exactly as they were.
        toast(`${p.name} removed`, { label: 'Undo', fn: () => { const t = S.getTrip(trip.id); if (!t) return; t.skip = (t.skip || []).filter(x => !ids.includes(x)); try { S.unlearn(S.active(), p, 'skip'); } catch { /* profile store busy */ } if (pinned) t.pins = { ...(t.pins || {}), [p.id]: pinned }; S.saveTrip(t); if (location.hash.includes(trip.id)) render(document.getElementById('view'), { ...r, query: { keepScroll: 1 } }); toast(`${p.name} is back`); } });
      }
      else if (v === 'note' && p) {
        const was = trip.notes?.[p.id] || '';
        await sheet({ title: p.name, sub: 'Only you see this, on this device. It also prints in the PDF.', html: `<label class="f"><span class="sr">Note</span><textarea id="note-in" rows="4" maxlength="400" placeholder="PNR 2456789012, meet Rahul at the east gate, carry cash for the boat">${esc(was)}</textarea></label><div class="row"><button class="btn" id="note-ok" type="button">Save note</button>${was ? '<button class="ghost" id="note-del" type="button">Remove note</button>' : ''}</div>`,
          onOpen: (sh, done) => {
            const box = sh.querySelector('#note-in'); box.focus(); box.setSelectionRange(box.value.length, box.value.length);
            const put = v => { const t = S.getTrip(trip.id) || trip; t.notes = { ...(t.notes || {}) }; if (v) t.notes[p.id] = v; else delete t.notes[p.id]; S.saveTrip(t); trip.notes = t.notes; done(null); render(document.getElementById('view'), { ...r, query: { keepScroll: 1 } }); toast(v ? 'Note saved' : 'Note removed'); };
            sh.querySelector('#note-ok').addEventListener('click', () => put(box.value.trim()));
            sh.querySelector('#note-del')?.addEventListener('click', () => put(''));
          } });
      }
      else if ((v === 'move' || v === 'swap') && p) {
        const before = { pins: { ...(trip.pins || {}) }, skip: [...(trip.skip || [])] };
        const undo = () => { const t = S.getTrip(trip.id); if (!t) return; t.pins = before.pins; t.skip = before.skip; S.saveTrip(t); if (location.hash.includes(trip.id)) render(document.getElementById('view'), { ...r, query: { keepScroll: 1 } }); toast('Back as it was'); };
        if (v === 'move') {
          // Days in this place's town first; any day works, the plan adds the travel.
          const here = plan.days.map((x, k) => ({ x, k })).filter(({ x }) => x.date !== d.date);
          const near = here.filter(({ x }) => x.to === p.town || x.from === p.town);
          const date = await sheet({ title: `Move ${p.name} to`, cols: 2, items: (near.length ? near : here).map(({ x, k }) => ({ value: x.date, label: `Day ${k + 1}`, sub: `${fmtDay(x.date)}, ${townName(pack, x.to)}${x.event ? `, ${x.event.title || 'event'}` : x.rest ? ', rest day' : ''}`, icon: icon('calendar') })) });
          if (!date) return;
          // Try it first: a stop that cannot fit that day (hours, pace, not in that town) stays where it is, with the reason.
          const pins = { ...(trip.pins || {}), [p.id]: date };
          const trial = buildPlan(pack, { ...trip, pins }, prof);
          if (!trial.days.find(x => x.date === date)?.items.some(y => y.place?.id === p.id)) {
            const why = trial.leftovers.find(l => l.place.id === p.id)?.why || '';
            const reason = why.replace(/^You added this to [^,]+, but it did not fit that day: /, '');
            toast(`${p.name} does not fit on ${fmtDay(date)}: ${reason && !/^Lower priority/.test(reason) ? reason[0].toLowerCase() + reason.slice(1) : 'that day is already full'}`);
            return;
          }
          trip.pins = pins;
          S.saveTrip(trip); render(el, { ...r, query: { keepScroll: 1 } });
          toast(`${p.name} moved to ${fmtDay(date)}`, { label: 'Undo', fn: undo });
        } else {
          // The best place of the same kind in the same town that is not on the plan yet, as close as possible.
          const inPlan = new Set(plan.days.flatMap(x => x.items.map(y => y.place?.id).filter(Boolean)));
          const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos(a.lat * Math.PI / 180));
          // Most alike first: the same main kind (a garden for a garden), more shared interests, then how good and how close.
          const like = x => { const c = x.cat || [], pc = p.cat || []; return (c[0] && c[0] === pc[0] ? 3 : 0) + c.filter(k => pc.includes(k)).length * 2 + (x.kind === p.kind ? 1 : 0) + (x.prio || 0) + (x.score || 0) / 10 - km(x, p) / 8; };
          const alt = pack.places.filter(x => x.id !== p.id && x.town === p.town && !x.onRoute && x.kind !== 'meal' && !inPlan.has(x.id) && !(trip.skip || []).includes(x.id) && (x.cat || []).some(c => (p.cat || []).includes(c)) && ((x.prio || 0) >= 1 || x.gem))
            .sort((a, b) => like(b) - like(a))[0];
          if (!alt) { toast(`Nothing similar left in ${townName(pack, p.town)}: try Remove instead`); return; }
          trip.skip = [...new Set([...(trip.skip || []), p.id])];
          trip.pins = { ...(trip.pins || {}), [alt.id]: d.date }; delete trip.pins[p.id];
          S.saveTrip(trip); render(el, { ...r, query: { keepScroll: 1 } });
          toast(`${alt.name} instead of ${p.name}`, { label: 'Undo', fn: undo });
        }
      }
      else if (v === 'unpin' && p) { delete trip.pins[p.id]; rerender('Back to the automatic plan'); }
      else if (v === 'uneat' && p) { trip.eats = (trip.eats || []).filter(x => !(x.id === p.id && x.date === d.date)); rerender('Restaurant removed from the day'); }
      return;
    }
    if (e.target.closest('#remind')) {
      const rem = bookReminders(trip, pack, plan);
      if (!rem.length) { toast('Nothing left to remind you about'); return; }
      download(`${trip.title.replace(/[^\w ]+/g, '').trim() || 'Raahi trip'} booking dates.ics`, remindersIcs(trip.title, rem), 'text/calendar');
      toast(`${rem.length} booking date${rem.length > 1 ? 's' : ''} saved: open the file to add them to your calendar`);
      return;
    }
    const hb = e.target.closest('[data-hop]');
    if (hb) {
      const [di, k] = hb.dataset.hop.split(':').map(Number);
      const d = plan.days[di], a = d ? prevStop(d.items, k) : null, b = d?.items[k];
      const h = hop(a, b, !!pack.costs); if (!h) return;
      const ff = pack.costs ? fairFare(h.leg, b.s) : null;
      const L = legLinks(a.place, b.place, h.leg, { india: !!pack.costs });
      const ride = C.list('cabs', 'link').map(x => x.id);
      const items = [{ value: 'dir', label: 'Directions', sub: h.walk ? 'Walking route in Google Maps' : 'Road route in Google Maps', icon: icon('route') }];
      if (L.uber && ride.includes('uber')) items.push({ value: 'uber', label: 'Uber', sub: 'Both ends filled in', icon: icon('car') });
      if (L.ola && ride.includes('ola')) items.push({ value: 'ola', label: 'Ola', sub: 'Both ends filled in', icon: icon('car') });
      if (L.transit && !h.walk) items.push({ value: 'transit', label: 'Bus or metro', sub: 'Where Google has the timetable', icon: icon('bus') });
      const v = await sheet({ title: `${shortTitle(a)} to ${shortTitle(b)}`, sub: `${h.leg.mode}, about ${h.min} min, ${h.km} km`, cols: 1,
        html: `${ff ? `<div class="fare"><p class="fare-k">Fair fare</p><p class="fare-v">${esc(inr(ff.meter))}${ff.top > ff.meter ? ` to ${esc(inr(ff.top))}` : ''}</p><p class="small">${esc(ff.say)}${ff.night ? '. Night rates apply after 10 pm' : ''}</p></div>` : ''}
          ${h.tight ? `<p class="small warnline">The plan leaves ${esc(h.gap)} min for a ${esc(h.min)} min hop: leave the earlier stop a little early.</p>` : ''}
          <ul class="ps-why">${[h.leg.why[0], ...(ff ? [ff.why] : h.leg.why.slice(1))].filter(Boolean).map(w => `<li>${esc(w)}</li>`).join('')}</ul>`, items });
      const url = { dir: L.directions, uber: L.uber, ola: L.ola, transit: L.transit }[v];
      if (url) open(url, '_blank', 'noopener');
      return;
    }
    const rp = e.target.closest('[data-rainplan]');
    if (rp) {
      const date = rp.dataset.rainplan, was = trip.rainPlan?.[date];
      if (was) {
        trip.skip = (trip.skip || []).filter(x => !was.skip.includes(x));
        was.pins.forEach(id => { if (trip.pins?.[id] === date) delete trip.pins[id]; });
        delete trip.rainPlan[date]; rerender('Back to the dry-day plan'); return;
      }
      const sw = rainSwaps(plan, pack, trip, date); if (!sw.length) return;
      const v = await sheet({ title: `Indoor plan, ${fmtDay(date)}`, sub: `${rp.dataset.label}. Open-air stops move to covered places in the same town.`, cols: 1,
        html: `<ul class="swaps">${sw.map(x => `<li><s>${esc(x.out.name)}</s><b>${esc(x.in.name)}</b><small>${esc(x.why)}</small></li>`).join('')}</ul>`,
        items: [{ value: 'go', label: `Use the indoor plan`, sub: `${sw.length} swap${sw.length > 1 ? 's' : ''}; the outdoor stops come back with one tap`, icon: icon('rain') }] });
      if (v !== 'go') return;
      const before = { pins: { ...(trip.pins || {}) }, skip: [...(trip.skip || [])], rain: { ...(trip.rainPlan || {}) } };
      trip.skip = [...new Set([...(trip.skip || []), ...sw.map(x => x.out.id)])];
      trip.pins = { ...(trip.pins || {}), ...Object.fromEntries(sw.map(x => [x.in.id, date])) };
      trip.rainPlan = { ...(trip.rainPlan || {}), [date]: { skip: sw.map(x => x.out.id), pins: sw.map(x => x.in.id) } };
      S.saveTrip(trip); render(el, { ...r, query: { keepScroll: 1 } });
      toast(`Indoor plan for ${fmtDay(date)}`, { label: 'Undo', fn: () => { const t = S.getTrip(trip.id); if (!t) return; t.pins = before.pins; t.skip = before.skip; t.rainPlan = before.rain; S.saveTrip(t); if (location.hash.includes(trip.id)) render(document.getElementById('view'), { ...r, query: { keepScroll: 1 } }); } });
      return;
    }
    const dm = e.target.closest('[data-daymenu]');
    if (dm) {
      const i = +dm.dataset.daymenu, d = plan.days[i];
      const v = await sheet({ title: `Day ${i + 1}, ${fmtDay(d.date)}`, cols: 2, items: [
        { href: `#/map/${trip.id}?day=${i}`, label: 'Map of the day', icon: icon('map') },
        ...(dm.dataset.route ? [{ href: dm.dataset.route, label: 'Route in Google Maps', icon: icon('route') }] : []),
        { href: `#/eat?trip=${trip.id}&day=${i}`, label: 'Food nearby', icon: icon('food') },
        { value: 'copy', label: 'Copy this day', sub: 'Times and map links for a chat', icon: icon('chat') },
        { value: 'rest', label: dm.dataset.restOn ? 'Plan this day again' : 'Make it a rest day', sub: dm.dataset.restOn ? '' : 'Only fixed things stay', icon: icon('bed') }
      ] });
      if (v === 'copy') { const all = planText(trip, plan).split('\n'); const at = all.findIndex(x => x.startsWith(`*Day ${i + 1},`)); const end = all.findIndex((x, k) => k > at && x === ''); copy(all.slice(at, end > at ? end : undefined).join('\n')); toast(`Day ${i + 1} copied`); return; }
      if (v === 'rest') { const set = new Set(trip.rest || []); set.has(d.date) ? set.delete(d.date) : set.add(d.date); trip.rest = [...set]; rerender(set.has(d.date) ? 'Rest day: the plan moved around it' : 'Day planned again'); }
      return;
    }
    const lg = e.target.closest('[data-leg]');
    if (lg) { const tpl = el.querySelector(`template[data-legsheet="${lg.dataset.leg}"]`); sheet({ title: lg.querySelector('b')?.textContent || '', html: tpl?.innerHTML || '' }); return; }
    const pk = e.target.closest('[data-dpick]');
    if (pk) { const x = el._picks?.[pk.dataset.dpick]; if (x) sheet({ title: x.title, sub: x.sub, html: x.html }); return; }
    const ad = e.target.closest('[data-addday]');
    if (ad) {
      const v = await sheet({ title: `Add ${ad.dataset.name} to`, cols: 2, items: plan.days.map((d, i) => ({ value: d.date, label: `Day ${i + 1}, ${fmtDay(d.date)}`, sub: townName(pack, d.to), icon: icon('calendar') })) });
      if (v) { trip.pins = { ...(trip.pins || {}), [ad.dataset.addday]: v }; rerender(`Added to ${fmtDay(v)}`); }
      return;
    }
    const ue = e.target.closest('[data-uneat]');
    if (ue) { trip.eats = (trip.eats || []).filter(x => !(x.id === ue.dataset.uneat && x.date === ue.dataset.date)); rerender('Restaurant removed from the day'); return; }
    const rd = e.target.closest('[data-rest]');
    if (rd) { const d = rd.dataset.rest, set = new Set(trip.rest || []); set.has(d) ? set.delete(d) : set.add(d); trip.rest = [...set]; rerender(set.has(d) ? 'Rest day: the plan moved around it' : 'Day planned again'); return; }
    const sk = e.target.closest('[data-skip]');
    if (sk) {
      trip.skip = [...new Set([...(trip.skip || []), sk.dataset.skip])]; if (trip.pins) delete trip.pins[sk.dataset.skip];
      // A removed stop also teaches the profile a little, so the next plan fits better.
      const place = pack.places.find(p => p.id === sk.dataset.skip); if (place) { try { S.learn(S.active(), place, 'skip'); } catch { /* profile store busy */ } }
      rerender('Removed from this trip'); return;
    }
    const up = e.target.closest('[data-unpin]');
    if (up) { delete trip.pins[up.dataset.unpin]; rerender('Back to the automatic plan'); return; }
    const rs = e.target.closest('[data-restore]');
    if (rs) { trip.skip = (trip.skip || []).filter(x => x !== rs.dataset.restore); rerender('Restored'); return; }
    const b = e.target.closest('[data-fb]'); if (!b) return;
    const place = pack.places.find(p => p.id === b.dataset.id); if (!place) return;
    const me = S.active();
    S.learn(me, place, b.dataset.fb);
    toast(b.dataset.fb === 'like' ? `Noted. ${me.name} gets more ${place.cat[0]} next time` : `Noted. ${place.name} is dropped for ${me.name}`);
    render(el, { ...r, query: { keepScroll: 1 } });
  });
  // The trip as full-screen stories, one day at a time (loaded only when played).
  $('#trailer', el)?.addEventListener('click', async () => {
    const { playTrailer } = await import('./trailer.js');
    playTrailer(trip, pack, plan, { onShare: () => runTool('share'), onStory: () => runTool('story') });
  });
  $('#tools').addEventListener('click', async () => {
    const id = esc(trip.id);
    const v = await sheet({ title: trip.title, cols: 2, items: [
      { href: `#/trip/${id}/setup`, label: 'Edit trip', sub: 'Places, dates, pace', icon: icon('calendar') },
      { href: `#/doc/${id}?print=1`, label: 'PDF', sub: 'One page summary, then days', icon: icon('ticket') },
      { value: 'share', label: 'Share', sub: 'Copy a link to this plan', icon: icon('share') },
      { value: 'story', label: 'Story picture', sub: 'The trip as one photo to post', icon: icon('camera') },
      { value: 'ics', label: 'Add to calendar', sub: 'Every stop with its time', icon: icon('calendar') },
      { href: `#/live?trip=${id}`, label: 'Live mode', sub: 'Your companion on the day', icon: icon('clock') },
      { value: 'changed', label: 'Plans changed?', sub: 'Late arrival, rest day, slower pace', icon: icon('spark') },
      ...(document.getElementById('ai') ? [{ value: 'refine', label: trip.ai ? 'Refine again with AI' : 'Refine with AI', sub: 'Better durations, best times and tips', icon: icon('spark') }] : []),
      { href: `#/kit/${id}`, label: 'Trip kit', sub: 'Bookings, SIM, money, checklist', icon: icon('ticket') },
      { href: `#/split?trip=${id}`, label: 'Split costs', sub: 'Who paid what, settle by UPI', icon: icon('wallet') },
      { value: 'dup', label: 'Make a copy', sub: 'Try another version, keep this one', icon: icon('plus') },
      { value: 'del', label: 'Delete trip', danger: true, icon: icon('close') }
    ] });
    await runTool(v);
  });
  // Every tool can also be run straight from search (Ctrl K), without opening this sheet.
  currentTool = v => runTool(v);
  async function runTool(v) {
    if (!v) return;
    if (v === 'family') {
      const text = familyText(trip, plan, pack);
      if (navigator.share) { try { await navigator.share({ text }); return; } catch (err) { if (err?.name === 'AbortError') return; } }
      open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
      return;
    }
    if (v === 'story') {
      toast('Drawing your story picture');
      try { const { shareStory } = await import('../storycard.js'); const how = await shareStory(trip, pack, plan); if (how === 'saved') toast('Story picture saved to your downloads'); else if (how === 'shared') toast('Shared'); }
      catch { toast('The picture could not be drawn here. Try Share instead'); }
      return;
    }
    if (v === 'refine') { toast('The AI is reviewing durations, best times and tips'); document.getElementById('ai')?.click(); return; }
    if (v === 'dup') {
      const c = JSON.parse(JSON.stringify(trip)); c.id = S.uid(); c.created = Date.now(); c.title = `${trip.title} (copy)`;
      S.saveTrip(c); go(`#/trip/${c.id}`); toast('A copy to play with: the original is unchanged');
      return;
    }
    if (v === 'ics') {
      // Google Calendar, Apple Calendar and Outlook all open this file; times are the destination's local time.
      const days = plan.days.map(d => ({ date: d.date, stops: d.items.filter(x => x.s != null && (x.place || x.kind === 'event' || x.kind === 'travel')).map(x => ({ name: x.place?.name || x.title || x.label || 'Stop', at: x.s, end: x.e, kind: x.kind === 'meal' ? 'meal' : x.place?.kind || x.kind, lat: x.place?.lat, lng: x.place?.lng, note: (x.why || []).slice(0, 2).join('. ') })) }));
      download(`${trip.title.replace(/[^\w ]+/g, '').trim() || 'Raahi trip'}.ics`, tripIcs(trip.title, days), 'text/calendar');
      toast('Calendar file saved: open it to add every stop');
      return;
    }
    if (v === 'changed') {
      const PACE_NEXT = { light: 'medium', medium: 'intense', intense: 'intense' }, PACE_PREV = { intense: 'medium', medium: 'light', light: 'light' };
      const c = await sheet({ title: 'What changed?', cols: 2, items: [
        { value: 'late', label: 'We arrive later', sub: `Now ${trip.start.time} on ${fmtDay(trip.start.date)}`, icon: icon('clock') },
        { value: 'rest', label: 'Make a day a rest day', sub: 'Only fixed things stay', icon: icon('bed') },
        { value: 'slower', label: 'Slower pace', sub: 'Fewer stops each day', icon: icon('leaf') },
        { value: 'faster', label: 'See more each day', sub: 'More stops, earlier starts', icon: icon('route') },
        { value: 'ask', label: 'Something else', sub: 'Tell the AI in your words', icon: icon('mic') }
      ] });
      if (c === 'late') {
        const add = await sheet({ title: 'How much later?', cols: 2, items: [['60', '1 hour'], ['120', '2 hours'], ['240', '4 hours'], ['evening', 'In the evening']].map(([value, label]) => ({ value, label })) });
        if (!add) return;
        const [h, m] = trip.start.time.split(':').map(Number);
        trip.start = { ...trip.start, time: add === 'evening' ? '18:00' : toHM(Math.min(22 * 60, h * 60 + m + +add)) };
        rerender(`Day 1 now starts at ${trip.start.time}: the day was planned again`);
      } else if (c === 'rest') {
        const d = await sheet({ title: 'Which day?', cols: 2, items: plan.days.map((x, i) => ({ value: x.date, label: `Day ${i + 1}, ${fmtDay(x.date)}`, sub: townName(pack, x.to), on: (trip.rest || []).includes(x.date) })) });
        if (d) { const set = new Set(trip.rest || []); set.has(d) ? set.delete(d) : set.add(d); trip.rest = [...set]; rerender(set.has(d) ? 'Rest day: the plan moved around it' : 'Day planned again'); }
      } else if (c === 'slower' || c === 'faster') {
        trip.pace = (c === 'slower' ? PACE_PREV : PACE_NEXT)[trip.pace || prof.pace || 'medium']; rerender(`Pace is now ${trip.pace}: every day was planned again`);
      } else if (c === 'ask') {
        const fab = document.getElementById('ask-jump');
        if (fab) setTimeout(() => fab.click(), 200); else toast('Turn on the AI in Settings to ask in your own words');
      }
      return;
    }
    if (v === 'share') {
      const link = (() => { const t = { ...trip }; delete t.profileIds; return `${location.origin}${location.pathname}#/trip/import?d=${enc(t)}`; })();
      const how = await sheet({ title: 'Share this trip', cols: 1, items: [
        ...(navigator.share ? [{ value: 'native', label: 'Share', sub: 'WhatsApp, Messages, mail: your phone decides', icon: icon('share') }] : []),
        { value: 'family', label: 'Send today to family', sub: 'Where you will be, the night stop and a check-in time', icon: icon('phone') },
        { value: 'text', label: 'Copy the plan as text', sub: 'Day by day with map links, ready for a group chat', icon: icon('chat') },
        { value: 'link', label: 'Copy a link', sub: 'Anyone with it sees this plan', icon: icon('share') },
        { value: 'csv', label: 'Google My Maps file', sub: 'All stops as a CSV to import', icon: icon('pin') }
      ] });
      if (how === 'native') { try { await navigator.share({ title: trip.title, text: planText(trip, plan, { links: false }).split('\n').slice(0, 14).join('\n'), url: link }); } catch { /* closed the share sheet */ } }
      else if (how === 'family') await runTool('family');
      else if (how === 'text') { copy(planText(trip, plan)); toast('Plan copied: paste it in your group chat'); }
      else if (how === 'link') copy(link);
      else if (how === 'csv') download(`${trip.title.replace(/[^\w ]+/g, '')} places.csv`, myMapsCsv(plan, pack), 'text/csv');
      return;
    }
    if (v === 'csv') download(`${trip.title.replace(/[^\w ]+/g, '')} places.csv`, myMapsCsv(plan, pack), 'text/csv');
    else if (v === 'share') { const t = { ...trip }; delete t.profileIds; copy(`${location.origin}${location.pathname}#/trip/import?d=${enc(t)}`); }
    else if (v === 'del') { const keep = JSON.parse(JSON.stringify(trip)); removeWithUndo('Trip', () => { S.deleteTrip(trip.id); go('#/'); }, () => { S.saveTrip(keep); go(`#/trip/${keep.id}`); }); }
  }
  setupClaude(trip, pack, prof, plan, rerender);
  bindFx(el, () => rerender(''));
  loadWeather(trip, pack, plan);
  sideMap(el, plan).catch(() => {});
  fillPicks(el, trip, pack, plan, prof);
  markBusy(el, plan);
  fillLegs(el, trip, pack, rerender);
  loadBrief(el, trip, pack, plan, prof);
  // Tick bookings off as they are made: the step and the fold count what is left.
  $$('.bkrow [data-bkdone][aria-pressed="true"]').forEach(b => b.closest('.bkrow')?.classList.add('is-booked'));
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-bkdone]'); if (!b) return;
    const key = b.dataset.bkdone, on = !trip.booked?.[key];
    trip.booked = { ...(trip.booked || {}) }; if (on) trip.booked[key] = true; else delete trip.booked[key];
    S.saveTrip(trip);
    b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Booked' : 'Mark booked';
    b.closest('.bkrow')?.classList.toggle('is-booked', on);
    const now = { ...bk, done: Object.keys(trip.booked).filter(k => bk.keys.includes(k)).length };
    const st = $('#bk-step'); if (st) { const n = Math.max(0, bk.n - now.done); st.textContent = String(n); st.hidden = !n; st.className = n ? 'tb-n' : ''; }
    if ($('#bk-sum')) $('#bk-sum').textContent = bkLine(now);
    const bar = $('.bkprog'); if (bar) { bar.setAttribute('aria-valuenow', String(now.done)); bar.querySelector('i').style.width = `${Math.round(now.done / bk.n * 100)}%`; bar.classList.toggle('full', now.done >= bk.n); }
    // A small tap you can feel on phones that support it.
    if (on) { b.classList.add('pop'); b.addEventListener('animationend', () => b.classList.remove('pop'), { once: true }); try { navigator.vibrate?.(12); } catch { /* not supported */ } }
  });
}

// On a wide screen the map sits beside the days (as on Mindtrip and Wanderlog): it shows the day
// in view, numbered in visiting order, and a tap on a pin opens that stop.
async function sideMap(el, plan) {
  const box = el.querySelector('#sidemap');
  if (!box || !window.matchMedia?.('(min-width: 1100px)').matches) return;
  await needLeaflet(); if (!box.isConnected) return;
  const map = L.map(box, { zoomControl: false, scrollWheelZoom: false });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  addBase(map);
  const days = plan.days.map((d, i) => d.items.map((x, k) => ({ x, i, k })).filter(({ x }) => x.place?.lat != null && !x.place.approx && !x.place.eat));
  const groups = days.map(pts => {
    const g = L.featureGroup();
    pts.forEach(({ x, i, k }, n) => L.marker([x.place.lat, x.place.lng], { title: x.place.name, icon: L.divIcon({ className: 'smk', html: `<span>${n + 1}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] }) })
      .on('click', () => el.querySelector(`[data-it="${i}:${k}"]`)?.click()).addTo(g));
    if (pts.length > 1) L.polyline(pts.map(({ x }) => [x.place.lat, x.place.lng]), { color: '#3355ff', weight: 3, opacity: .6, dashArray: '2 8', lineCap: 'round' }).addTo(g);
    return g;
  });
  let cur = -1;
  const focus = i => {
    if (i === cur || !groups[i]) return; cur = i;
    groups.forEach((g, k) => (k === i ? g.addTo(map) : map.removeLayer(g)));
    const b = groups[i].getBounds();
    if (b.isValid()) map.flyToBounds(b, { padding: [48, 48], maxZoom: 14, duration: .6 });
  };
  const first = days.findIndex(x => x.length); focus(first < 0 ? 0 : first);
  if (first < 0) { const all = plan.days.flatMap(d => d.items).find(x => x.place?.lat != null); if (all) map.setView([all.place.lat, all.place.lng], 11); }
  const io = new IntersectionObserver(es => { const v = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) focus(+v.target.id.slice(3)); }, { rootMargin: '-35% 0px -55% 0px' });
  el.querySelectorAll('.day').forEach(d => io.observe(d));
}

// Busy days: public holidays and the long weekends around them get a quiet line under the date.
let HOLS = null;
const HOL_YEARS = ['2027'];
async function markBusy(el, plan) {
  try {
    // The holiday lists shipped with the app (data/holidays-YYYY.json); other years have none to read.
    const years = [...new Set(plan.days.map(d => d.date.slice(0, 4)))].filter(y => HOL_YEARS.includes(y));
    if (!HOLS) HOLS = [];
    for (const y of years) if (!HOLS.some(h => h.date.startsWith(y))) { const j = await loadJSON(`data/holidays-${y}.json`).catch(() => null); if (j?.list) HOLS.push(...j.list); }
    const all = [...HOLS, ...(S.holidaysExtra() || [])];
    plan.days.forEach((d, i) => {
      const n = busyNote(d.date, all), host = el.querySelector(`#day${i} .dh-l`);
      if (!n || !host || host.querySelector('.dh-busy')) return;
      host.insertAdjacentHTML('beforeend', `<p class="dh-busy">${esc(n.say)} ${whyChip([n.why], 'Why busy')}</p>`);
    });
  } catch { /* no holiday list for these dates: nothing to say */ }
}

// Food and stay picks under each day, fitted to diet, budget and the trip brief when it is ready.
async function fillPicks(el, trip, pack, plan, prof) {
  const b = briefCached(trip, pack, prof);
  const diet = prof.diet || 'any', budget = tripBudget(trip, prof);
  const lookFor = (b?.food?.look_for || []).map(x => String(x).replace(/vegeterian/gi, 'vegetarian')), chains = b?.stay?.chains || [];
  const lookWords = lookFor.join(' ').toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2 && !/^(restaurants?|food|places?|and|the|for|eatery|eateries|pure|style)$/.test(w)).map(w => w.replace(/etarian$/, ''));
  for (const [i, d] of plan.days.entries()) {
    const box = el.querySelector(`[data-dp="${i}"]`); if (!box || !box.isConnected) return;
    const town = pack.towns.find(t => t.id === d.to); if (!town) continue;
    const guide = pack.guide?.[town.id];
    const before = plan.days.slice(0, i).filter(x => x.to === d.to).length;
    const night = i < (trip.nights || []).length;
    const [food, stays] = await Promise.all([
      mealPicks({ town, diet, budget, lookFor, guide, skip: before * 6, n: 6 }).catch(() => []),
      night && !before ? stayPicks({ town, budget, travellers: trip.travellers || 2, kids: trip.kids, chains, guide }).catch(() => []) : Promise.resolve([])
    ]);
    const nightsHere = (() => { let k = i; while (k + 1 < trip.nights.length && trip.nights[k + 1] === d.to) k++; return k - i + 1; })();
    const links = night && !before ? stayLinks({ town, inD: d.date, outD: addDays(d.date, nightsHere), travellers: trip.travellers || 2 }) : [];
    const why = [diet !== 'any' ? `Your diet: ${diet}` : '', `Budget: ${budget}`, lookFor.length ? `Trip brief says look for ${lookFor.join(', ')}` : '', 'Names come from OpenStreetMap, Google with a key, and the AI local guide for remote places; check hours before going'].filter(Boolean);
    // Lunch ideas sit under the lunch slot; dinner ideas and tonight's stay close the day.
    const lunchBox = box.closest('.day')?.querySelector('[data-meal]');
    // The last day ends at departure: no dinner ideas when you leave before dinner time.
    const leaves = i === plan.days.length - 1 && trip.end?.time && toMin(trip.end.time) < 19 * 60;
    const lunch = lunchBox ? food.slice(0, 3) : [], dinner = leaves ? [] : lunchBox ? food.slice(3, 6) : food.slice(0, 3);
    const link = x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}</a>`;
    if (lunchBox && lunch.length) lunchBox.innerHTML = `<p class="dp">Try ${lunch.slice(0, 2).map(link).join(' or ')}</p>`;
    // Dinner and tonight's bed: one quiet line; the full lists open in a sheet.
    const fits = f => f.matched || lookWords.some(w => `${f.name} ${f.tag || ''}`.toLowerCase().includes(w));
    const miss = lookFor.length && food.length && !food.some(fits) && !before;
    const stayHere = night && !before;
    if (!dinner.length && !stayHere) { box.innerHTML = ''; continue; }
    const row = (list, k) => `<li><a href="${esc(list.url)}" target="_blank" rel="noopener"><b>${esc(list.name)}</b>${list.tag ? `<span>${esc(list.tag)}</span>` : ''}</a></li>`;
    el._picks = el._picks || {};
    el._picks[i] = {
      title: `${stayHere ? (nightsHere > 1 ? `${nightsHere} nights` : 'Tonight') : 'Dinner'} in ${town.name}`,
      sub: [diet !== 'any' ? diet : '', `${budget} budget`, trip.kids ? 'with kids' : ''].filter(Boolean).join(', '),
      html: `${dinner.length ? `<p class="ps-h">Dinner</p><ul class="ps-list">${dinner.map(row).join('')}</ul>` : ''}
        ${miss ? `<p class="small mute">No ${esc(lookFor.slice(0, 2).join(' or '))} places on the map here: ask locally, and keep the food you carry handy.</p>` : ''}
        ${stayHere ? `<p class="ps-h">Where to stay</p>${stays.length ? `<ul class="ps-list">${stays.map(row).join('')}</ul>` : ''}<div class="ps-links">${links.map(l => `<a class="pill" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('')}</div>` : ''}
        <p class="small mute">${esc(why.join('. '))}.</p>`
    };
    const parts = [dinner.length ? `${icon('food')}<span>${esc(dinner.slice(0, 2).map(x => x.name).join(', '))}</span>` : '', stayHere ? `${icon('bed')}<span>${stays.length ? esc(stays[0].name) : `Stays in ${esc(town.name)}`}</span>` : ''].filter(Boolean);
    box.innerHTML = `<button type="button" class="dline" data-dpick="${i}">${parts.join('')}${icon('chev')}</button>`;
  }
}

// The AI brief: fold summary and body, then getting around; picks re-rank once it arrives.
async function loadBrief(el, trip, pack, plan, prof) {
  const sum = el.querySelector('#bf-sum'), body = el.querySelector('#bf-body'), tr = el.querySelector('#transit');
  if (!sum) return;
  const had = briefCached(trip, pack, prof);
  let b = had;
  if (!b) { try { b = await getBrief(trip, pack, prof); } catch { b = null; } }
  if (!sum.isConnected) return;
  if (!b) { const why = chatWanted() ? await aiWhyNot().catch(() => '') : ''; sum.textContent = !chatWanted() ? 'Turn on the AI in Settings for a plan fitted to you' : /allowance/.test(why) ? `${why}. Open the trip again then for food, stays and SIM tips.` : 'The AI travel agent is busy: try again in a few minutes'; tr.innerHTML = ''; return; }
  sum.textContent = briefLine(b) || 'Ready';
  body.innerHTML = briefHtml(b, { compact: true });
  fillTransit(tr, b, pack.towns);
  if (!had) fillPicks(el, trip, pack, plan, prof);
}

async function loadWeather(trip, pack, plan) {
  const box = $('#wx'); if (!box) return;
  const points = plan.days.map(d => { const t = pack.towns.find(x => x.id === d.to) || pack.towns[0]; return { date: d.date, town: t.name, lat: t.lat, lng: t.lng }; });
  try {
    const w = await tripWeather(points);
    if (!$('#wx')) return;
    box.innerHTML = `<p class="small mute">${w.mode === 'forecast' ? 'Open-Meteo forecast for each night\'s town.' : 'Your dates are more than 16 days away, so this is the same dates last year (Open-Meteo archive): history, not a forecast.'}</p>
      <div class="wxrow">${w.rows.map(x => { const rain = x.rain == null ? '' : w.mode === 'forecast' ? (x.rain >= 30 ? `${Math.round(x.rain)}% rain` : '') : (+x.rain >= 1 ? `${(+x.rain).toFixed(+x.rain < 10 ? 1 : 0)} mm rain` : '');
        return `<div class="wxt"><span class="wx-d">${esc(fmtDay(x.date).replace(/\s+[A-Z][a-z]{2}$/, ''))}</span><span class="wx-hi">${Math.round(x.max)}°</span><span class="wx-lo">${Math.round(x.min)}°</span><span class="wx-t">${esc(x.town)}</span>${rain ? `<span class="wx-r">${esc(rain)}</span>` : ''}</div>`; }).join('')}</div>
      ${(() => { const a = wearAdvice(w.rows, w.mode, plan, { kids: trip.kids });
        // The few things that matter: what to pack (top five) and the days the weather changes the plan.
        const notable = a.days.filter(d => d.lines.length && !/^Pleasant/i.test(d.lines[0]));
        return `<h3>What to pack</h3><ul class="packlist">${a.pack.slice(0, 5).map(x => `<li><b>${esc(headOf(x.item))}</b><span>${esc(x.why)}</span></li>`).join('')}</ul><a class="pill" href="#/pack/${esc(trip.id)}">Full packing list</a>
        ${notable.length ? `<h3>Days the weather matters</h3><ul class="packlist">${notable.map(d => `<li><b>Day ${d.day}, ${esc(d.town)}</b><span>${esc(d.lines.join(' '))}</span></li>`).join('')}</ul>` : ''}`; })()}`;
    // Wet days get a line above their plan, with an indoor plan when there is one.
    wetDays(w).forEach(x => {
      const slot = document.querySelector(`[data-rain="${x.date}"]`); if (!slot) return;
      const on = trip.rainPlan?.[x.date];
      const nt = on ? null : rainNote(plan, pack, trip, x.date);
      if (nt && !nt.stops) return; // a travel day with nothing to see: the weather tab says enough
      const head = `<b>${x.forecast ? 'Rain likely' : 'Often wet'}</b> ${esc(x.label)}.`;
      slot.innerHTML = on ? `<button type="button" class="rainchip on" data-rainplan="${esc(x.date)}">${icon('rain')}<span><b>Indoor plan on.</b> ${esc(x.label)}. Back to the dry-day plan</span></button>`
        : nt.swaps.length ? `<button type="button" class="rainchip" data-rainplan="${esc(x.date)}" data-label="${esc(x.label)}">${icon('rain')}<span>${head} See the indoor plan</span></button>`
        : `<p class="rainchip quiet">${icon('rain')}<span>${head} ${nt.open ? 'Nothing covered left nearby to swap in: carry an umbrella and see the open-air stops in the drier hours' : 'Today is mostly under a roof: carry an umbrella'}</span></p>`;
    });
    const sum = $('#wx-sum');
    if (sum && w.rows.length) { const lo = Math.round(Math.min(...w.rows.map(x => x.min))), hi = Math.round(Math.max(...w.rows.map(x => x.max))); const a = wearAdvice(w.rows, w.mode, plan, { kids: trip.kids }); sum.textContent = `${lo}° to ${hi}°${w.mode === 'forecast' ? ' in the forecast' : ' on these dates last year'}`; void a; }
  } catch (e) {
    box.innerHTML = '<p class="small mute">Weather could not be loaded right now. Try again later.</p>';
  }
}

// Rough cost per person, in rupees, for planned trips in India. Null where it is not calibrated.
export { costLines } from '../costs.js';
import { costLines } from '../costs.js';

function costCard(trip, pack, plan, prof) {
  if (!pack.costs) return `<div class="card"><h3>Cost per person</h3><p class="mute">Cost estimates are calibrated for India so far. Use <a href="#/stays?trip=${esc(trip.id)}">Stays</a> and <a href="#/travel?trip=${esc(trip.id)}">Flights</a> for real prices, and log spends in <a href="#/split?trip=${esc(trip.id)}">Split</a>.</p>${moneyBox(pack)}</div>`;
  const { lines, total, n } = costLines(trip, pack, plan, prof);
  const c = pack.costs;
  const mx = Math.max(...lines.map(l => l[1]), 1);
  return `<div class="costcard">
    <p style="margin:0"><b class="big-n">${inr(total)}</b> <span class="mute">each, ${inr(total * n)} for ${n}</span></p>
    <div class="grid" style="gap:6px;margin-top:8px">${lines.map(([l, v, note]) => `<div class="mb" title="${esc(note)}"><span>${esc(l)}</span><div class="bar"><i style="width:${Math.max(2, v / mx * 100)}%"></i></div><span>${inr(v)}</span></div>`).join('')}</div>
    <p class="small mute">${esc(c.note || 'Estimates for planning, not quotes')}. Log real spends in <a href="#/split?trip=${esc(trip.id)}">Split</a>.</p>
    ${moneyBox(pack)}</div>`;
}

// Currency: show every amount in a second currency too, and convert on the spot.
function moneyBox(pack) {
  const local = currencyOf(pack.region || pack.towns?.[0]?.region || '');
  return `<details class="moneybox"><summary>Currency converter</summary>${fxPicker()}${fxConverter({ from: local && local !== 'INR' ? local : 'INR', to: local && local !== 'INR' ? 'INR' : undefined })}</details>`;
}

// The journey from home to the first town, and from the last town back home, with every way to make it.
function homeLeg(trip, pack, dir) {
  const h = trip.home; if (!h?.name) return '';
  const town = pack.towns.find(t => t.id === (dir === 'out' ? trip.start.town : trip.end.town)) || pack.towns[0];
  if (!town) return '';
  const [a, b] = dir === 'out' ? [h, town] : [town, h];
  const road = h.lat != null && town.lat != null ? Math.round(kmBetween(h, town) * (hilly(town) ? 1.6 : 1.25)) : null;
  const same = h.lat != null && town.lat != null && kmBetween(h, town) < 15;
  if (same) return '';
  const india = !!pack.costs;
  const said = dir === 'out' ? trip.outMode : trip.retMode;
  const MODE = { train: 'By train', flight: 'By air', bus: 'By bus', car: 'By road', bike: 'By motorbike' };
  const how = said ? `${MODE[said] || said}, as you planned` : road == null ? '' : road < 250 ? 'By road: a cab, your own car or a bus' : road < 700 ? 'An overnight or day train, or a bus' : india ? 'A flight, or an overnight train' : 'A flight';
  const why = road == null ? ['Distance unknown: Raahi could not place your home on the map.'] : [...(trip.driveNote && dir === 'out' ? [trip.driveNote] : []), `About ${road} km by road (straight line times ${hilly(town) ? '1.6 for winding mountain roads' : '1.25'}, an estimate).`, said ? `You said ${said}, so Raahi keeps it.` : road < 250 ? 'Under about 250 km, road is usually quickest door to door.' : road < 700 ? 'Between 250 and 700 km, a train saves a night of driving and is often cheapest.' : 'Over 700 km, a flight saves most of a day; overnight trains still work in India.'];
  const when = dir === 'out'
    ? (trip.outDate && trip.outDate < trip.start.date
      ? `Leave ${fmtDay(trip.outDate)} ${trip.outTime ? `at ${trip.outTime}` : 'evening'}${['car', 'bike'].includes(trip.outMode) ? ', a night on the way' : ''}, arrive ${fmtDay(trip.start.date)} by ${trip.start.time}`
      : `Leave ${fmtDay(trip.start.date)} ${trip.outTime ? `at ${trip.outTime}` : 'morning'}, arrive by ${trip.start.time}`)
    : `Leave ${fmtDay(trip.end.date)} at ${trip.end.time}`;
  // By your own car or bike, over about 11 hours of driving is two days, not one.
  const ownWheels = said === 'car' || said === 'bike' || (!said && road != null && road < 500);
  const hrsOnRoad = road != null ? road / ((hilly(town) ? 32 : road > 250 ? 45 : 50) - (said === 'bike' ? 4 : 0)) + Math.floor(road / 200) * 0.5 : 0;
  const long = dir === 'back' && ownWheels && hrsOnRoad > 11 ? hrsOnRoad : 0;
  const ll = p => `${(+p.lat).toFixed(5)},${(+p.lng).toFixed(5)}`;
  const g = mode => a.lat != null && b.lat != null ? `https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=${mode}&hl=en` : '';
  const links = [
    [`#/travel?trip=${trip.id}&tab=trains`, 'Trains'], [`#/travel?trip=${trip.id}&tab=flights`, 'Flights'],
    ...C.list('trains', 'link').filter(p => p.id === 'redbus' || p.id === 'rome2rio').map(p => [p.url({ from: a.name, to: b.name }), p.id === 'redbus' ? 'Buses on redBus' : 'Every way there'])
  ].filter(([u]) => u);
  const pick = dir === 'out' ? trip.outTrain : trip.retTrain;
  const mode = pick?.mode || said || (road != null && road < 250 ? 'car' : road < 700 ? 'train' : 'flight');
  const modeIc = { train: 'train', flight: 'plane', bus: 'bus', car: 'car', bike: 'car' }[mode] || 'route';
  const sheetHtml = `<p class="ps-when">${esc(when)}${road ? ` · about ${road} km` : ''}</p>${how ? `<p>${esc(how)}.</p>` : ''}
    <ul class="ps-why">${why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
    <div class="ps-links">${links.map(([u, l]) => `<a class="pill" href="${esc(u)}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${esc(l)}</a>`).join('')}${g('transit') ? `<a class="pill" href="${esc(g('transit'))}" target="_blank" rel="noopener">Public transport</a>` : ''}${g('driving') ? `<a class="pill" href="${esc(g('driving'))}" target="_blank" rel="noopener">Drive</a>` : ''}</div>`;
  return `<article class="homeleg ${dir}">
    <button type="button" class="hl-b" data-leg="${dir}"><span class="hl-ic">${icon(modeIc)}</span>
      <span class="hl-main"><span class="hl-k">${dir === 'out' ? 'Getting there' : 'Back home'}</span><b>${esc(a.name)} to ${esc(b.name)}</b><span class="hl-m">${esc(when)}${road ? ` · ${road} km` : ''}</span></span>${icon('chev')}</button>
    <template data-legsheet="${dir}">${sheetHtml}</template>
    ${pick ? `<p class="hl-pick">${icon('train')}<span><b>${esc([pick.number, pick.name].filter(Boolean).join(' '))}</b> ${esc(pick.from)} ${esc(pick.dep)} to ${esc(pick.to)} ${esc(pick.arr)}${pick.days ? ` (+${pick.days} day)` : ''}. Check on IRCTC.</span></p>` : ''}
    ${road != null && road >= 150 && said !== 'car' && said !== 'bike' ? `<div class="legopts noprint" data-legdir="${dir}"></div>` : ''}
    ${long ? `<p class="hl-warn">${icon('info')}<span>About ${Math.round(long)} h on the road: too long for one day. Plan a night on the way${dir === 'back' ? `, so you are home on ${esc(fmtDay(addDays(trip.end.date, 1)))}` : ''}.</span></p>` : ''}
  </article>`;
}

// Real trains (or flights and buses) for getting there and back, and the arrival time and station
// they set for Day 1. Answers come from the AI (with Google Search on the owner's own Gemini key) and
// are cached; nothing is asked until the traveller taps, unless an answer is already saved.
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function legInput(trip, pack, dir) {
  const town = pack.towns.find(t => t.id === (dir === 'out' ? trip.start.town : trip.end.town)) || pack.towns[0];
  const far = trip.home?.lat != null ? kmBetween(trip.home, town) : 0;
  const date = dir === 'out' ? (trip.outDate || (far > 450 ? addDays(trip.start.date, -1) : trip.start.date)) : (trip.retDate || trip.end.date);
  const first = (trip.events || []).filter(e => e.startDate === trip.start.date).sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
  return { from: dir === 'out' ? trip.home.name : town.name, fromRegion: dir === 'out' ? trip.home.region || '' : town.region || '', to: dir === 'out' ? town.name : trip.home.name, toRegion: dir === 'out' ? town.region || '' : trip.home.region || '',
    date, weekday: WEEKDAY[new Date(`${date}T12:00:00`).getDay()], dir, mode: (dir === 'out' ? trip.outMode : trip.retMode) || '', travellers: trip.travellers || 2,
    before: dir === 'out' && first ? toHM(Math.max(0, toMin(first.startTime) - 120)) : '', after: dir === 'back' && trip.retTime ? toHM(Math.max(0, toMin(trip.retTime) - 90)) : '' };
}
function legOptions(box, trip, pack, dir, res, rerender) {
  const x = res, input = legInput(trip, pack, dir);
  if (!x.options?.length) { box.innerHTML = `<p class="small mute">No timetable found for this route. Use the Trains or Flights buttons above.</p>`; return; }
  const lastMile = (() => { const m = String(x.hub?.last_mile || '').match(/(\d+)\s*(?:min|minutes)/i); return m ? +m[1] : (x.hub?.km > 3 ? 30 : 15); })();
  box.innerHTML = `<p class="small"><b>${dir === 'out' ? 'Trains and times that fit' : 'Trains home that fit'}</b>${x.hub?.name ? ` · arrives at ${esc(x.hub.name)}${x.hub.code ? ` (${esc(x.hub.code)})` : ''}${x.hub.last_mile ? `, then ${esc(x.hub.last_mile)}` : ''}` : ''}</p>
    <ul class="clean legs">${x.options.map((o, i) => `<li><span class="lg-t"><b>${esc(o.dep)}</b> ${esc(o.from)}<br><b>${esc(o.arr)}</b>${o.days ? ` <small>+${o.days} day</small>` : ''} ${esc(o.to)}</span>
      <span class="lg-n">${esc([o.number, o.name].filter(Boolean).join(' '))}<small>${esc([o.duration, o.runs, o.classes, o.fare].filter(Boolean).join(' · '))}</small></span>
      <button type="button" class="ghost sm" data-uselg="${i}">Use this</button></li>`).join('')}</ul>
    <p class="small mute">${esc(x.note || 'Times from the AI')}. Check on IRCTC or the airline before booking.</p>`;
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-uselg]'); if (!b) return;
    const o = x.options[+b.dataset.uselg];
    const pick = { number: o.number, name: o.name, from: o.from, dep: o.dep, to: o.to, arr: o.arr, days: o.days, mode: o.mode };
    if (dir === 'out') {
      const arrive = addDays(input.date, o.days || 0);
      const t = toMin(o.arr) + lastMile;
      Object.assign(trip, { outDate: input.date, outTime: o.dep, outMode: o.mode, outTrain: pick });
      const moved = arrive !== trip.start.date;
      trip.start = { ...trip.start, date: arrive > trip.end.date ? trip.start.date : arrive, time: toHM(Math.min(t, 22 * 60)), label: x.hub?.km > 2 ? '' : o.to.replace(/\s*\(.*\)$/, '') };
      rerender(`Day 1 now starts when ${o.name || o.number} gets in${moved ? `, on ${fmtDay(arrive)}` : ''}`);
    } else {
      Object.assign(trip, { retDate: input.date, retTime: o.dep, retMode: o.mode, retTrain: pick });
      trip.end = { ...trip.end, time: o.dep, label: o.from.replace(/\s*\(.*\)$/, ''), reach: x.hub?.km > 2 ? lastMile : 0 };
      rerender(`The last day now ends for the ${o.dep} ${o.name || o.number}`);
    }
  }, { once: false });
}
async function fillLegs(el, trip, pack, rerender) {
  let said = false;
  for (const box of el.querySelectorAll('[data-legdir]')) {
    const dir = box.dataset.legdir, input = legInput(trip, pack, dir);
    const hit = aiCached('transport', input);
    if (hit) { legOptions(box, trip, pack, dir, hit, rerender); continue; }
    if (!(await aiReady())) { const why = await aiWhyNot(); box.innerHTML = /allowance/.test(why) && !said ? '<p class="small mute">Real train times need the AI, and today\'s free allowance is used up. They are back after midnight, India time; for now, use the Trains button.</p>' : ''; said = true; continue; }
    box.innerHTML = `<button type="button" class="ghost sm" data-findlg>${icon('train')}Find real ${input.mode === 'flight' ? 'flights' : 'trains'} and times</button>`;
    box.querySelector('[data-findlg]').addEventListener('click', async ev => {
      ev.target.disabled = true; ev.target.textContent = 'Looking up timetables';
      try { legOptions(box, trip, pack, dir, await aiTask('transport', input), rerender); }
      catch (e) { box.innerHTML = `<p class="small mute">${esc(e.message || 'Timetables are not available right now')}. Use the Trains button above.</p>`; }
    });
  }
}

function dayCard(d, i, pack, prof, trip) {
  const stops = d.items.filter(x => x.place);
  const origin = d.from === d.to || !d.from ? (pack.towns.find(t => t.id === d.to)?.q || d.to) : (pack.towns.find(t => t.id === d.from)?.q);
  const dest = d.items.some(x => x.kind === 'travel' && x.to) ? (pack.towns.find(t => t.id === d.to)?.q) : origin;
  const withRegion = q => (q && pack.region && !q.includes(pack.region) ? `${q}, ${pack.region}` : q);
  const route = stops.length ? mapsRoute(withRegion(origin), withRegion(dest), stops.slice(0, 8).map(x => withRegion(x.place.q || x.place.name))) : '';
  const title = d.from === d.to ? townName(pack, d.to) : `${townName(pack, d.from)} to ${townName(pack, d.to)}`;
  return `<article class="day ${d.event ? 'ev' : ''}${d.rest ? ' rest' : ''}" id="day${i}">
    <header class="dh"><div class="dh-l"><p class="dh-k">Day ${i + 1} · ${esc(title)}${d.rest ? ' · rest day' : ''}</p><h3>${esc(fmtDay(d.date))}</h3>${(() => { const st = daySteps(d); return st && st.steps >= 1500 ? `<p class="dh-s">${st.heavy ? 'A walking day, about' : 'About'} ${esc(st.steps.toLocaleString('en-IN'))} steps ${whyChip([st.why], 'How steps are worked out')}</p>` : ''; })()}</div>
      <button class="icbtn noprint" type="button" data-daymenu="${i}" data-route="${esc(route)}" data-date="${esc(d.date)}" data-rest-on="${d.rest ? 1 : ''}" aria-label="Day ${i + 1} options">${icon('more')}</button></header>
    <div class="rainslot noprint" data-rain="${esc(d.date)}"></div>
    <ol class="tl">${(() => { const gold = goldenPick(d, id => pack.towns.find(t => t.id === id)); return d.items.map((it, k) => hopLine(prevStop(d.items, k), it, !!pack.costs, i, k) + item(it, prof, d.date, trip, i, k, pack, gold)).join(''); })()}</ol>
    <div class="dpicks noprint" data-dp="${i}"></div>
    ${d.gapIdeas?.length ? `<p class="gapline">${d.rest && !d.event ? 'If you feel like a short outing' : `If ${esc(d.event?.title || 'the event')} leaves a gap`}: ${d.gapIdeas.map(p => `<a href="${esc(maps(p.q || p.name))}" target="_blank" rel="noopener">${esc(p.name)}</a>`).join(', ')}</p>` : ''}
  </article>`;
}

// Between two stops: how far, and on foot or by road (Wanderlog's most loved detail). Estimates from
// straight-line distance; a hop longer than the time the plan leaves says so.
// The stop before item k, looking past a meal with no fixed place (lunch "somewhere near"), never past a journey.
function prevStop(items, k) {
  for (let j = k - 1; j >= 0; j--) { const x = items[j]; if (x.kind === 'travel') return null; if (x.place) return x; if (x.kind !== 'meal') return null; }
  return null;
}

function hopLine(a, b, india, di, k) {
  const h = hop(a, b, india);
  if (!h) return '';
  const ff = india ? fairFare(h.leg, b.s) : null;
  const how = h.walk ? `${h.min} min walk` : `${h.min} min by ${h.leg.short === 'Auto' ? 'auto' : h.leg.short === 'Cab' ? 'cab' : 'road'}${ff ? `, about ${inr(ff.meter)}` : `, ${h.km} km`}`;
  return `<li class="hop${h.tight ? ' tight' : ''} noprint"><button type="button" data-hop="${di}:${k}">${esc(how)}${h.tight ? `<span>, ${esc(h.gap)} min planned: you may run late</span>` : ''}</button></li>`;
}

// "Entry: short." from older AI answers is not a price: drop it.
const cleanTip = s => String(s).replace(/Entry: (?![^.]*(\d|free|₹|rs\b|inr))[^.]*\.?\s*/i, '').trim();
const shortTitle = it => String(it.title).replace(it.kind === 'event' ? /,?\s*\d{1,2}:\d{2}\s*to\s*\d{1,2}:\d{2}$/ : it.kind === 'travel' ? /\s*\([^)]*\d[^)]*\)\s*$/ : /$^/, '');
const durText = m => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

// One calm line per stop: time, name, and at most one signal (book now, hidden gem, added by you).
// Everything else (why, tips, hours, links, remove) opens in a sheet when the stop is tapped.
function item(it, prof, date, trip = {}, di = 0, k = 0, pack = null, gold = null) {
  const p = it.place;
  const gh = p && pack && p.id === gold ? goldenHour(it, pack.towns.find(t => t.id === p.town), date) : null;
  const badge = p ? (bookBadge(p, date) || (it.pinned ? '<span class="chip acc">Added by you</span>' : '') || (gh ? `<span class="chip gold">${gh.kind === 'sunset' ? 'Golden hour' : 'Sunrise light'}</span>` : '') || (p.gem ? '<span class="chip gem">Hidden gem</span>' : '')) : '';
  // "Drive A to B (130 km, about 2.5 h)": the name says where, the small line says how far and how long.
  const kmIn = it.kind === 'travel' ? (it.title.match(/\((\d[\d,]*) km/) || [])[1] : '';
  const meta = [kmIn ? `${kmIn} km` : '', it.e > it.s && it.kind !== 'meal' ? durText(it.e - it.s) : '', p?.rating ? `${p.rating}★` : ''].filter(Boolean).join(' · ');
  return `<li class="it kd-${esc(it.kind)}"><time>${toHM(it.s)}</time>
    <button type="button" class="it-b" data-it="${di}:${k}">
      ${p?.photo ? `<img class="it-img" src="${esc(p.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <span class="it-main"><span class="it-t">${esc(shortTitle(it))}</span>${meta || badge ? `<span class="it-m">${meta ? `<span>${esc(meta)}</span>` : ''}${badge}</span>` : ''}${p && trip.notes?.[p.id] ? `<span class="it-note">${esc(trip.notes[p.id])}</span>` : ''}</span>
    </button>${it.kind === 'meal' && !p ? '<div class="mealpicks noprint" data-meal></div>' : ''}</li>`;
}

// The sheet behind a stop: photo, why it is here and why now, the tip, links, and what you can change.
function itemSheet(it, date, trip, pack) {
  const p = it.place;
  const end = it.e >= 1440 ? 'late' : toHM(it.e);
  const when = it.s === it.e ? toHM(it.s) : `${toHM(it.s)} to ${end}`;
  const tours = p && p.kind !== 'meal' ? C.list('activities', 'link')[0] : null;
  const links = [];
  if (p) links.push([p.gUrl || maps(p.q || p.name), 'Google Maps']);
  if (p && p.lat && !p.approx) C.list('cabs', 'link').slice(0, 2).forEach(c => links.push([c.url({ lat: p.lat, lng: p.lng, name: p.name }), `${c.name} here`]));
  if (tours && p && (p.prio >= 3 || p.tip || p.fee || p.kind === 'safari' || p.cat?.includes('adventure'))) links.push([tours.url({ query: `${p.name} ${(p.q || '').split(', ')[1] || ''}` }), `Tickets on ${tours.name}`]);
  if (it.kind === 'travel' && it.fromName && it.toName && !['car', 'bike'].includes(trip.outMode)) {
    links.push([`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(it.fromName)}&destination=${encodeURIComponent(it.toName)}&travelmode=transit&hl=en`, 'Bus or train']);
    const rb = C.list('trains', 'link').find(x => x.id === 'redbus'); if (rb) links.push([rb.url({ from: it.fromName, to: it.toName }), 'redBus']);
  }
  const need = p ? bookingNeed(p, date) : null;
  const gh = p ? goldenHour(it, pack.towns.find(t => t.id === p.town), date) : null;
  if (gh && !(it.why || []).includes(gh.why)) it.why = [...(it.why || []), gh.why];
  // A long drive: breaks every two hours, for legs, for children and for older travellers.
  const longDrive = it.kind === 'travel' && /^Drive\b/.test(it.title || '') && it.e - it.s >= 150
    ? `About ${Math.floor((it.e - it.s) / 60)} h ${(it.e - it.s) % 60 ? `${(it.e - it.s) % 60} min ` : ''}on the road: plan a break every 2 hours. Highway fuel stations and dhabas usually have toilets.` : '';
  const notes = [longDrive, p?.tip && cleanTip(p.tip), climb(p)?.say, p?.hoursGuess ? 'Hours are not published online: check before going.' : '', need && need.level !== 'gate' && need.level !== 'free' ? need.why[0] : ''].filter(Boolean);
  const html = `${p?.photo ? `<img class="ps-img" src="${esc(p.photo)}" alt="" referrerpolicy="no-referrer">` : ''}
    <p class="ps-when">${esc(when)}${p?.rating ? ` · ${esc(p.rating)}★ on Google${p.reviews ? ` (${esc(Number(p.reviews).toLocaleString('en-IN'))})` : ''}` : ''}${p?.cat?.length ? ` · ${esc(p.cat.slice(0, 2).join(', '))}` : ''}</p>
    ${notes.length ? `<div class="ps-notes">${notes.map(n => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
    ${it.why?.length ? `<p class="ps-h">Why it is here</p><ul class="ps-why">${it.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${links.length ? `<div class="ps-links">${links.map(([u, l]) => `<a class="pill" href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join('')}</div>` : ''}`;
  const items = [];
  if (p?.eat) items.push({ value: 'uneat', label: 'Remove this restaurant', icon: icon('close'), danger: true });
  else if (it.pinned) items.push({ value: 'unpin', label: 'Undo: back to the automatic plan', icon: icon('back') });
  if (p) items.push({ value: 'note', label: trip.notes?.[p.id] ? 'Edit your note' : 'Add a note', sub: trip.notes?.[p.id] ? trip.notes[p.id].slice(0, 60) : 'A booking number, who meets where, a reminder', icon: icon('chat') });
  if (p && !p.eat && p.kind !== 'meal') {
    items.push({ value: 'swap', label: 'Swap for something similar', sub: 'The same kind of place nearby', icon: icon('spark') });
    items.push({ value: 'move', label: 'Move to another day', sub: 'Pick the day; the plan fits around it', icon: icon('calendar') });
  }
  if (p && !p.eat) items.push({ value: 'skip', label: 'Remove from this trip', sub: 'The day is planned again without it', icon: icon('close'), danger: true });
  return { title: shortTitle(it), html, items, cols: 1 };
}

function bookingAlarms(trip, pack, plan) {
  const out = [], now = today();
  const status = (date, time) => ({ open: date <= now, when: date <= now ? 'Open now' : `Opens ${fmtDay(date)} ${time}` });
  const trainy = m => !m || m === 'train';
  if (trip.outDate && trainy(trip.outMode)) {
    const w = trainWindows(trip.outDate);
    out.push({ what: `Train out, journey ${fmtDay(trip.outDate)}`, detail: `General quota opens ${fmtLong(w.general.date)} at 08:00 (Aadhaar-verified accounts only that day). Tatkal: ${fmtDay(w.tatkalAC.date)} 10:00 AC, 11:00 non-AC.`, ...status(w.general.date, '08:00'), cal: w.general.date > now ? gcal('IRCTC opens: outbound train', w.general.date, '07:55', 30, 'Book at irctc.co.in') : '', url: 'https://www.irctc.co.in/nget/train-search' });
  }
  if (trip.retDate && trainy(trip.retMode)) {
    const w = trainWindows(trip.retDate);
    out.push({ what: `Train back, journey ${fmtDay(trip.retDate)}`, detail: `General quota opens ${fmtLong(w.general.date)} at 08:00. Tatkal: ${fmtDay(w.tatkalAC.date)} 10:00 AC, 11:00 non-AC.`, ...status(w.general.date, '08:00'), cal: w.general.date > now ? gcal('IRCTC opens: return train', w.general.date, '07:55', 30, 'Book at irctc.co.in') : '', url: 'https://www.irctc.co.in/nget/train-search' });
  }
  (pack.bookings || []).forEach(b => {
    const days = plan.days.filter(d => d.items.some(x => x.place?.id === b.for));
    const day = days[0];
    if (!day) return;
    const opens = b.alwaysOpen ? now : addDays(day.date, -(b.leadDays || 0));
    out.push({ what: `${b.what} for ${days.map(d => fmtDay(d.date)).join(' and ')}`, detail: `${b.rule} ${b.fees || ''}`, ...status(opens, '10:00'), cal: opens > now ? gcal(`${b.what} opens`, opens, '09:55', 30, b.rule) : '', url: b.url });
  });
  return out;
}

function myMapsCsv(plan, pack) {
  const rows = [csvRow(['Name', 'Address', 'Day', 'Time', 'Type', 'Note'])];
  plan.days.forEach((d, i) => d.items.filter(x => x.place).forEach(x => rows.push(csvRow([x.place.name, `${x.place.q || x.place.name}, ${pack.region}`, `Day ${i + 1} ${fmtDay(d.date)}`, toHM(x.s), x.place.gem ? 'Hidden gem' : 'Planned', x.place.tip || '']))));
  plan.leftovers.forEach(l => rows.push(csvRow([l.place.name, `${l.place.q || l.place.name}, ${pack.region}`, 'Optional', '', 'Optional', l.why])));
  return rows.join('\n');
}

// Claude: refine once per trip automatically, a button to refine again, and a question box.
async function setupClaude(trip, pack, prof, plan, rerender) {
  const slot = document.getElementById('ai-slot'); if (!slot) return;
  // Off: nothing on the page. The switch lives in Settings.
  if (!(await aiOn())) { slot.innerHTML = ''; return; }
  const who = await aiLabel(), kind = await aiKind();
  // One AI entry: a floating Ask button. Refining lives in the trip menu.
  slot.innerHTML = `<button type="button" class="askfab" id="ask-jump">${icon('spark')}<span>Ask ${esc(who.replace(/^Raahi /, ''))}</span></button><button hidden id="ai" type="button"></button>`;
  const run = async btn => {
    if (btn) { btn.disabled = true; btn.textContent = `Asking ${who}`; }
    try { await aiRefine(trip, pack, prof); rerender(`${who} reviewed durations, best times and tips for your style`); }
    catch (err) { if (btn) { toast(err.message); btn.disabled = false; btn.textContent = 'Refine with AI'; } }
  };
  $('#ai').addEventListener('click', e => run(e.target));
  // Once per trip by itself, when it costs nothing (Claude has its own spend cap; the free AI on a free key).
  if (!trip.ai && !trip.aiTried && (kind === 'claude' || await freeIsFree())) { trip.aiTried = Date.now(); S.saveTrip(trip); run(null); }
  const ideas = ['Is any day too packed?', 'Add more food experiences', 'My parents can\'t climb much'];
  $('#ask-jump').addEventListener('click', () => sheet({
    title: `Ask ${who}`, sub: 'About this plan. Nothing changes until you apply it.',
    html: `<div class="ask-box" data-no-drag><div class="withmic"><label class="sr" for="ask-q">Your question</label><textarea id="ask-q" rows="2" maxlength="600" placeholder="Ask anything about this trip"></textarea>${micButton('ask-q', 'Ask by voice')}</div>
      <div class="ask-ideas">${ideas.map(q => `<button type="button" class="pill" data-askq="${esc(q)}">${esc(q)}</button>`).join('')}</div>
      <button class="btn" id="ask-go" type="button">Ask</button><div id="ask-out" aria-live="polite"></div></div>`,
    onOpen: (sh, close) => {
      bindMics(sh);
      sh.querySelectorAll('[data-askq]').forEach(b => b.addEventListener('click', () => { $('#ask-q').value = b.dataset.askq; $('#ask-go').click(); }));
      $('#ask-q').addEventListener('voice-done', () => $('#ask-go').click());
      $('#ask-q').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#ask-go').click(); } });
      setTimeout(() => $('#ask-q')?.focus(), 250);
      $('#ask-go').addEventListener('click', async e => {
        const q = $('#ask-q').value.trim(); if (q.length < 3) { toast('Type a question first'); return; }
        const b = e.target; b.disabled = true; b.textContent = 'Thinking';
        const inPlan = new Set(plan.days.flatMap(d => d.items.map(x => x.place?.id).filter(Boolean)));
        const opts = pack.places.filter(p => !inPlan.has(p.id) && !(trip.skip || []).includes(p.id) && p.kind !== 'meal');
        // Plain commands ("skip X", "add Y") are answered at once by Raahi's own rules; questions go to the AI, with the rules as backup.
        const local = askRules(q, { days: plan.days, options: opts, pace: trip.pace || prof.pace || 'medium', townName: id => townName(pack, id), fmtDay });
        const command = local && (local.remove.length || local.add.length) && /^\s*(skip|remove|drop|cut|delete|add|include|no)\b/i.test(q);
        try {
          const j = command ? { result: local } : await claude('ask', {
            question: q, dest: pack.name, profile: profileFor(prof),
            days: plan.days.map(d => ({ date: d.date, town: townName(pack, d.to), items: d.items.map(x => ({ id: x.place && !x.place.eat ? x.place.id : undefined, name: x.title, time: toHM(x.s) })) })),
            options: opts.slice().sort((a, b) => b.prio - a.prio).slice(0, 60).map(p => ({ id: p.id, name: p.name, cat: p.cat }))
          }).catch(err => { if (local) return { result: local }; throw err; });
          const r = j.result, name = id => pack.places.find(p => p.id === id)?.name || id;
          const changes = [...r.remove.map(id => `Remove ${name(id)}`), ...r.add.map(a => `Add ${name(a.id)} on ${fmtDay(a.date)}`), ...(r.pace !== 'keep' && r.pace !== trip.pace ? [`Change pace to ${r.pace}`] : [])];
          $('#ask-out').innerHTML = `<div class="ask-a"><p>${esc(r.answer)}</p>${changes.length ? `<ul class="clean">${changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul><button class="btn" id="ask-apply" type="button">Apply ${changes.length} change${changes.length > 1 ? 's' : ''}</button>` : ''}<p class="small mute">${r.rules ? 'Answered at once by Raahi\'s own rules.' : `${j.cached ? 'Saved answer' : j.free ? `Answered by ${esc(who)}` : `This answer cost about $${(j.usage?.usd || 0).toFixed(4)}`}. From AI: check before you rely on it.`}</p></div>`;
          $('#ask-apply')?.addEventListener('click', () => {
            trip.skip = [...new Set([...(trip.skip || []), ...r.remove])];
            r.add.forEach(a => { trip.pins = { ...(trip.pins || {}), [a.id]: a.date }; trip.skip = trip.skip.filter(x => x !== a.id); });
            if (r.pace !== 'keep') trip.pace = r.pace;
            close(null); rerender('Changes applied. The plan was rebuilt around them.');
          });
        } catch (err) { $('#ask-out').innerHTML = `<p class="small mute">${esc(err.message || 'No answer right now')}. Your plan is unchanged.</p>`; }
        b.disabled = false; b.textContent = 'Ask';
      });
    }
  }));
}

// A small badge on a plan stop when it needs booking ahead; nothing for walk-in places.
function bookBadge(p, date) {
  const n = bookingNeed(p, date);
  if (!n || n.level === 'gate' || n.level === 'free') return '';
  const late = n.by && n.by <= today();
  return `<span class="chip bk bk-${n.level}${late ? ' bk-late' : ''}" title="${esc(n.why.join(' '))}">${esc(late ? 'Book now' : LEVELS[n.level].short)}${!late && n.by ? ` by ${esc(fmtDay(n.by))}` : ''}</span>`;
}

// Everything to book ahead, one list for the trip page and the PDF so their counts always agree:
// tickets for fixed events, a bed for each base, trains when a leg may be by train, and places
// with limited seats.
export function bookAheadData(trip, pack, plan, alarms = bookingAlarms(trip, pack, plan)) {
  const bp = bookingPlan(plan);
  const trains = alarms.filter(a => /^Train/.test(a.what));
  // Fixed events that need tickets or permits (a safari, a show, a match), and a bed for each base.
  const evs = (trip.events || []).filter(e => /safari|permit|show|concert|match|ticket|trek|cruise|flight|ferry|museum|tour/i.test(e.title));
  const stays = [];
  (trip.nights || []).forEach((t, i) => { const d = addDays(trip.start.date, i); const last = stays[stays.length - 1];
    if (last && last.town === t && last.out === d) last.out = addDays(d, 1); else if (!(trip.events || []).some(e => e.hosted && d >= e.startDate && d < e.endDate)) stays.push({ town: t, in: d, out: addDays(d, 1) }); });
  // A stable key per row so the traveller can tick it off as booked.
  const keys = [...evs.map(e => `ev:${e.title}:${e.startDate}`), ...stays.map(x => `stay:${x.town}:${x.in}`), ...trains.map(a => `train:${a.what}`), ...bp.ahead.map(r => `place:${r.place.name}`)];
  const done = keys.filter(k => trip.booked?.[k]).length;
  return { bp, trains, evs, stays, keys, done, n: keys.length };
}

// The same list as plain rows for the PDF.
export function bookAheadRows(trip, pack, plan) {
  const { bp, trains, evs, stays, keys } = bookAheadData(trip, pack, plan);
  const tours = C.list('activities', 'link')[0], st = C.list('stays', 'link')[0];
  return [
    ...evs.map(e => ({ what: e.title, when: `${fmtDay(e.startDate)} ${e.startTime}`, by: addDays(e.startDate, /safari|permit/i.test(e.title) ? -90 : -21), url: `https://www.google.com/search?q=${encodeURIComponent(`${e.title} ${e.place || townName(pack, e.town)} official booking`)}`, label: 'Find official booking' })),
    ...stays.map(x => { const t = pack.towns.find(y => y.id === x.town); const n = diffDays(x.in, x.out);
      return { what: `Stay in ${townName(pack, x.town)}`, when: `${n} night${n > 1 ? 's' : ''} from ${fmtDay(x.in)}`, by: addDays(x.in, -14), url: t && st ? st.url({ city: t.name, inD: x.in, outD: x.out, adults: trip.travellers || 2, rooms: Math.max(1, Math.ceil((trip.travellers || 2) / 2)) }) : '', label: st?.name || '' }; }),
    ...trains.map(a => ({ what: a.what, when: a.when, by: '', url: 'https://www.irctc.co.in/nget/train-search', label: 'IRCTC' })),
    ...bp.ahead.map(r => ({ what: r.place.name, when: r.dates.map(fmtDay).join(', '), by: r.by, opensLater: r.opensLater, url: r.url || (r.level === 'week' && tours ? tours.url({ query: `${r.place.name} ${townName(pack, r.place.town)}` }) : ''), label: r.url ? (r.site || 'Official site') : r.level === 'week' && tours ? tours.name : '' }))
  ].map((x, i) => ({ ...x, booked: !!trip.booked?.[keys[i]] }));
}

// "9 things to book", "3 of 9 booked", "All 9 booked".
function bkLine(bk) {
  if (!bk.n) return 'Bookings and checklist';
  if (!bk.done) return `${bk.n} thing${bk.n > 1 ? 's' : ''} to book`;
  return bk.done >= bk.n ? `All ${bk.n} booked` : `${bk.done} of ${bk.n} booked`;
}

// The dates bookings open, for the calendar: trains at 08:00 (60 days ahead) and Tatkal the day before,
// tickets and permits from the booking rules, and a bed for each base two weeks ahead. Only rows not yet booked.
export function bookReminders(trip, pack, plan, alarms = bookingAlarms(trip, pack, plan), now = today()) {
  const { bp, trains, evs, stays, keys } = bookAheadData(trip, pack, plan, alarms);
  const out = [];
  let k = 0;
  const open = key => !trip.booked?.[key];
  evs.forEach(e => { const key = keys[k++]; const by = addDays(e.startDate, /safari|permit/i.test(e.title) ? -90 : -21);
    if (open(key) && by > now) out.push({ date: by, time: '09:00', what: `Book: ${e.title}`, detail: `For ${fmtDay(e.startDate)} ${e.startTime || ''}. ${trip.title}` }); });
  stays.forEach(x => { const key = keys[k++]; const by = addDays(x.in, -14);
    if (open(key) && by > now) out.push({ date: by, time: '09:00', what: `Book a stay in ${townName(pack, x.town)}`, detail: `${fmtDay(x.in)} to ${fmtDay(x.out)}. ${trip.title}` }); });
  trains.forEach(a => { const key = keys[k++]; if (!open(key)) return;
    const j = /back/.test(a.what) ? trip.retDate : trip.outDate; if (!j) return;
    const w = trainWindows(j);
    const which = `${/back/.test(a.what) ? 'the train back' : 'the train out'} on ${fmtDay(j)}`;
    if (w.general.date > now) out.push({ date: w.general.date, time: '08:00', what: `Train tickets open: ${which}`, detail: 'General quota opens at 08:00, 60 days before the journey. Log in a few minutes early.', url: 'https://www.irctc.co.in/nget/train-search' });
    if (w.tatkalAC.date > now) out.push({ date: w.tatkalAC.date, time: '10:00', what: `Tatkal opens (AC 10:00, non-AC 11:00): ${which}`, detail: 'Only if the general booking did not confirm. Tatkal tickets are not refunded if cancelled.', url: 'https://www.irctc.co.in/nget/train-search' }); });
  bp.ahead.forEach(r => { const key = keys[k++];
    if (open(key) && r.by && r.by > now) out.push({ date: r.by, time: '09:00', what: `${r.opensLater ? 'Sales open' : 'Book'}: ${r.place.name}`, detail: `For ${r.dates.map(fmtDay).join(' and ')}. ${LEVELS[r.level].label}`, url: r.url || '' }); });
  return out.sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
}

function bookCard(trip, pack, plan, alarms) {
  const { bp, trains, evs, stays, keys, done } = bookAheadData(trip, pack, plan, alarms);
  let k = 0;
  const tick = () => { const key = keys[k++], on = !!trip.booked?.[key]; return `<button type="button" class="bkdone" data-bkdone="${esc(key)}" aria-pressed="${on}">${icon('check')}<span>${on ? 'Booked' : 'Mark booked'}</span></button>`; };
  if (!bp.rows.length && !trains.length && !evs.length && !stays.length) return { html: '', n: 0, trains: 0 };
  const now = today();
  const tours = C.list('activities', 'link')[0];
  const link = r => r.url ? { href: r.url, label: r.site ? 'Official site' : 'Book' } : r.level === 'week' && tours ? { href: tours.url({ query: `${r.place.name} ${townName(pack, r.place.town)}` }), label: `Find on ${tours.name}` } : r.level === 'open' ? { href: `https://www.google.com/search?q=${encodeURIComponent(r.place.name + ' official booking')}`, label: 'Find official site' } : null;
  const when = r => r.by && r.by <= now ? '<span class="chip bk-late">Book now</span>' : r.opensLater ? `<span class="chip bk-open">Sales open ${esc(fmtDay(r.by))}</span>` : r.by ? `<span class="chip bk-${r.level}">By ${esc(fmtDay(r.by))}</span>` : '';
  const ahead = [
    ...evs.map(e => { const by = addDays(e.startDate, /safari|permit/i.test(e.title) ? -90 : -21);
      return `<li class="bkrow"><span class="bkn"><b>${esc(e.title)}</b><span class="small mute">${esc(fmtDay(e.startDate))} ${esc(e.startTime)}${e.note ? `. ${esc(e.note)}` : ''}</span></span><span class="row">${tick()}${by <= now ? '<span class="chip bk-late">Book now</span>' : `<span class="chip bk-open">By ${esc(fmtDay(by))}</span>`}<a class="btn sm" href="${esc(`https://www.google.com/search?q=${encodeURIComponent(`${e.title} ${e.place || townName(pack, e.town)} official booking`)}`)}" target="_blank" rel="noopener">Find official booking</a></span></li>`; }),
    ...stays.map(x => { const t = pack.towns.find(y => y.id === x.town); const n = diffDays(x.in, x.out);
      const l = t ? C.list('stays', 'link')[0] : null;
      return `<li class="bkrow"><span class="bkn"><b>Stay in ${esc(townName(pack, x.town))}</b><span class="small mute">${n} night${n > 1 ? 's' : ''}, ${esc(fmtDay(x.in))} to ${esc(fmtDay(x.out))}</span></span><span class="row">${tick()}<span class="chip bk-week">By ${esc(fmtDay(addDays(x.in, -14)))}</span>${l ? `<a class="btn sm" href="${esc(l.url({ city: t.name, inD: x.in, outD: x.out, adults: trip.travellers || 2, rooms: Math.max(1, Math.ceil((trip.travellers || 2) / 2)) }))}" target="_blank" rel="noopener">${esc(l.name)}</a>` : ''}</span></li>`; }),
    ...trains.map(a => `<li class="bkrow"><span class="bkn"><b>${esc(a.what)}</b><span class="small mute">${esc(a.detail)}</span></span><span class="row">${tick()}${a.open ? '<span class="chip bk-late">Open now</span>' : `<span class="chip bk-open">${esc(a.when)}</span>`}${a.cal ? `<a class="btn sm" href="${esc(a.cal)}" target="_blank" rel="noopener">Remind me</a>` : `<a class="btn sm" href="${esc(a.url)}" target="_blank" rel="noopener">IRCTC</a>`}</span></li>`),
    ...bp.ahead.map(r => { const l = link(r);
      return `<li class="bkrow"><span class="bkn"><b>${esc(r.place.name)}</b><span class="small mute">${esc(LEVELS[r.level].label)} · for ${esc(r.dates.map(fmtDay).join(' and '))}</span></span><span class="row">${tick()}${when(r)}${l ? `<a class="btn sm" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>` : ''}</span></li>`; })
  ];
  const later = bp.onDay.map(r => `<li><span>${esc(r.place.name)}</span> <span class="mute">${esc(LEVELS[r.level].short)}</span></li>`);
  const rem = bookReminders(trip, pack, plan, alarms);
  return { n: ahead.length, done, keys, trains: trains.length, html: `<div class="bookcard">
    ${rem.length ? `<button type="button" class="remind" id="remind">${icon('calendar')}<span><b>Remind me on each date</b><span class="small mute">${rem.length} booking date${rem.length > 1 ? 's' : ''} into your calendar, with alarms. The next: ${esc(fmtDay(rem[0].date))} ${esc(rem[0].time)}</span></span></button>` : ''}
    ${ahead.length ? `<ul class="clean bklist">${ahead.join('')}</ul>` : '<p class="mute">Nothing in this plan needs booking ahead.</p>'}
    ${later.length ? `<details class="bkday"><summary>${later.length} more stop${later.length > 1 ? 's' : ''} need no booking${icon('chev')}</summary><ul class="clean small">${later.join('')}</ul></details>` : ''}
  </div>` };
}
