import * as S from '../store.js';
import { esc, $, $$, fmtDay, fmtLong, addDays, diffDays, today, toHM, toMin, toast, whyChip, download, csvRow, enc, dec, copy, inr, fresh, sheet } from '../ui.js';
import { tripWeather } from '../weather.js';
import { tripPack, forget, aiRefine } from '../live/trip.js';
import { attach, resolve } from '../live/ac.js';
import { slug } from '../live/build.js';
import * as C from '../connectors.js';
import { bookingPlan, bookingNeed, LEVELS } from '../booking.js';
import { suggestRoute, buildPlan, legBetween, PACES } from '../engine.js';
import { maps, mapsRoute, trainWindows, gcal } from '../links.js';
import { go } from '../app.js';
import { applyEats, kmBetween } from '../tripgeo.js';
import { icon } from '../icons.js';
import { aiOn, claude, profileFor, aiLabel, aiKind, freeIsFree } from '../live/ai.js';
import { chatWanted } from '../live/chat.js';
import { mealPicks, stayPicks, stayLinks } from '../live/picks.js';
import { briefCached, getBrief, briefHtml, briefLine, tripBudget } from '../live/brief.js';
import { fillTransit } from '../live/transit.js';
import { aiTask, aiCached, aiReady, aiWhyNot } from '../live/aitask.js';
import { hilly } from '../live/geo.js';
import { micButton, bindMics } from '../voice.js';
import { wearAdvice } from '../wear.js';
import { fxPicker, fxConverter, bindFx } from '../fxui.js';
import { currencyOf } from '../fx.js';

const townName = (pack, id) => pack.towns.find(t => t.id === id)?.name || id;
export const travellerProfile = trip => {
  const list = S.profiles().filter(p => (trip.profileIds || []).includes(p.id));
  const base = S.blend(list.length ? list : [S.active()]);
  return Object.assign({}, base, { pace: trip.pace || base.pace }, trip.budget ? { budget: { low: 'budget', mid: 'mid', high: 'premium' }[trip.budget] || base.budget } : {}, trip.diet ? { diet: trip.diet } : {}, trip.gems ? { gems: true } : {});
};

export async function render(el, r) {
  if (r.id === 'import') return importTrip(r);
  const trip = S.getTrip(r.id);
  if (trip?.custom) { go(`#/map/${trip.id}?day=0`); return; }
  if (!trip) { el.innerHTML = '<div class="wrap band"><h2>Trip not found</h2><p><a href="#/">Plan a new trip</a></p></div>'; return; }
  el.innerHTML = `<section class="band"><div class="wrap"><h2>${esc(trip.title)}</h2><div class="card loading"><p id="ld">Gathering live places, hours and photos.</p><p class="small mute">First load of a destination takes 5 to 20 seconds; after that it opens instantly for two weeks.</p></div></div></section>`;
  let pack;
  try { pack = await tripPack(trip, m => { const x = document.getElementById('ld'); if (x) x.textContent = m; }); }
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
  const nightsBar = trip.nights.map((n, i) => {
    const d = addDays(trip.start.date, i);
    const ev = (trip.events || []).some(e => d >= e.startDate && d < e.endDate);
    return `<span class="${ev ? 'ev' : ''}">${esc(fmtDay(d))}: ${esc(townName(pack, n))}</span>`;
  }).join('');

  const alarms = bookingAlarms(trip, pack, plan);
  // One list of what to book, so the step, the fold and the card always show the same number.
  const bk = bookCard(trip, pack, plan, alarms);
  const dayLinks = plan.days.map((d, i) => `<button type="button" data-day="${i}"><b>Day ${i + 1}</b><span class="small mute">${esc(fmtDay(d.date))} · ${esc(townName(pack, d.to))}</span></button>`).join('');

  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <p class="small mute"><a href="#/">Plan</a> / ${esc(pack.name)}</p>
    <h1>${esc(trip.title)}</h1>
    <p>${esc(fmtLong(trip.start.date))} to ${esc(fmtLong(trip.end.date))} · ${esc(trip.travellers)} traveller${trip.travellers > 1 ? 's' : ''} · ${esc(prof.pace)} pace${prof.name && !/^(me|you|guest)$/i.test(prof.name) ? ` · ${esc(prof.name)}'s style` : ''} ${whyChip(trip.routeNotes || ['Nights were set by hand.'], 'Why these nights')}</p>
    <div class="nightbar">${nightsBar}</div>
    <ol class="steps noprint" aria-label="Your trip in four steps">
      <li class="on"><a href="#/trip/${esc(trip.id)}" data-scroll="day0"><b>1 Check the plan</b><span>Day by day, below</span></a></li>
      <li><a href="#/kit/${esc(trip.id)}"><b>2 Book</b><span id="bk-step">${bkLine(bk)}</span></a></li>
      <li><a href="#/pack/${esc(trip.id)}"><b>3 Pack</b><span>From the weather and places</span></a></li>
      <li><a href="#/live?trip=${esc(trip.id)}"><b>4 Go</b><span>Live mode on the day</span></a></li>
    </ol>
    <div class="row noprint actrow">
      <div class="vseg" role="tablist" aria-label="View"><a class="on" role="tab" aria-selected="true" href="#/trip/${esc(trip.id)}">${icon('calendar')}List</a><a role="tab" aria-selected="false" href="#/map/${esc(trip.id)}?day=0">${icon('route')}Map</a></div>
      <a class="ghost sm" href="#/trip/${esc(trip.id)}/setup">Edit</a>
      <a class="ghost sm" href="#/doc/${esc(trip.id)}?print=1">PDF</a>
      <span id="ai-slot"></span>
      <button class="ghost sm" id="tools" type="button">${icon('spark')}More tools</button>
    </div>
  </div></section>

  <section class="band" style="padding-bottom:0"><div class="wrap folds">
    ${bk.html ? `<details class="fold"><summary><b>What to book, and when</b><span class="small mute" id="bk-sum">${bk.n ? `${bkLine(bk)}${bk.trains && bk.done < bk.n ? ', trains open 60 days before' : ''}` : 'Nothing needs booking ahead'}</span></summary>${bk.html}</details>` : ''}
    <details class="fold"><summary><b>Weather, packing and what to wear</b><span class="small mute" id="wx-sum">For your towns and dates</span></summary><div class="card" id="wx"><p class="small mute">Loading weather for your towns and dates.</p></div></details>
    <details class="fold" id="bf-fold"><summary><b>Food, stays and SIM for you</b><span class="small mute" id="bf-sum">${chatWanted() ? 'Asking the AI travel agent' : 'Turn on the AI in Connectors for a plan fitted to you'}</span></summary><div id="bf-body"><p class="small mute">Fitted to your diet, budget, group and where you are going.</p></div><h3 style="margin-top:16px">Getting around</h3><div id="transit"><p class="small mute">Public transport, where a city has it worth using.</p></div><p><a class="ghost sm" href="#/kit/${esc(trip.id)}">Full trip kit</a></p></details>
    <details class="fold"><summary><b>Budget</b><span class="small mute">${(() => { const c = costLines(trip, pack, plan, prof); return c ? `About ${esc(inr(c.total))} each` : 'Estimate and currency converter'; })()}</span></summary>${costCard(trip, pack, plan, prof)}</details>
  </div></section>

  <section class="band"><div class="wrap">
    <div class="daytabs noprint">${dayLinks}</div>
    ${homeLeg(trip, pack, 'out')}
    ${plan.days.map((d, i) => dayCard(d, i, pack, prof, trip)).join('')}
    ${homeLeg(trip, pack, 'back')}
    ${plan.leftovers.length ? `<details class="left"><summary><b>${plan.leftovers.length} more place${plan.leftovers.length > 1 ? 's' : ''} did not fit</b> <span class="small mute">Tap to see them and add any to a day</span></summary><ul class="clean">${plan.leftovers.map(l => `<li><a href="${esc(maps(l.place.q || l.place.name))}" target="_blank" rel="noopener">${esc(l.place.name)}</a> <span class="small mute">(${esc(townName(pack, l.place.town))})</span> ${whyChip([l.why, l.place.tip])}
      <button class="ghost sm noprint" type="button" data-addday="${esc(l.place.id)}" data-name="${esc(l.place.name)}">${icon('plus')}Add to a day</button></li>`).join('')}</ul>
    <p class="small mute">Add a stop to a day and Raahi rebuilds that day around it, or change pace and towns in setup.</p></details>` : ''}
    ${plan.removed?.length ? `<p class="small mute noprint" style="margin-top:12px">Removed from this trip: ${plan.removed.map(p => `${esc(p.name)} <button class="ghost sm" data-restore="${esc(p.id)}" type="button">Restore</button>`).join(' ')}</p>` : ''}
    <div class="card noprint" id="ask" hidden style="margin-top:18px"><h3>Ask about this trip ${whyChip(['The AI reads this plan, your travel style and the places not yet in it, then answers and suggests changes.', 'Nothing changes until you press Apply.'])}</h3>
      <div class="row" style="align-items:flex-end"><div class="withmic" style="flex:1 1 280px"><label class="sr" for="ask-q">Your question</label><textarea id="ask-q" rows="2" maxlength="600" placeholder="My parents can't climb much, adjust Day 2. Or: add more food experiences. Or: is Day 3 too packed?"></textarea>${micButton('ask-q', 'Ask by voice')}</div><button class="ghost" id="ask-go" type="button">Ask</button></div>
      <div id="ask-out"></div></div>
    <div class="card" style="margin-top:18px"><h3>Good to know</h3><ul class="clean">${[...(pack.tips || []), ...(pack.notes || [])].map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="small mute">Live data fetched ${esc(pack.updated || '')}. Sources: ${esc((pack.sources || []).join('; '))}. ${(pack.links || []).map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join(' · ')}</p></div>
  </div></section>`;

  $$('.daytabs button', el).forEach(b => b.addEventListener('click', () => document.getElementById('day' + b.dataset.day)?.scrollIntoView({ behavior: 'smooth' })));
  $$('[data-scroll]', el).forEach(a => a.addEventListener('click', e => { e.preventDefault(); document.getElementById(a.dataset.scroll)?.scrollIntoView({ behavior: 'smooth' }); }));
  const rerender = msg => { S.saveTrip(trip); if (msg) toast(msg); render(el, { ...r, query: { keepScroll: 1 } }); };
  el.addEventListener('click', async e => {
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
  $('#tools').addEventListener('click', async () => {
    const id = esc(trip.id);
    const v = await sheet({ title: 'Trip tools', items: [
      { href: `#/eat?trip=${id}&day=0`, label: 'Food near each day', sub: 'Restaurants by your diet and budget', icon: icon('food') },
      { href: `#/stays?trip=${id}`, label: 'Stays', sub: 'Where to sleep each night', icon: icon('bed') },
      { href: `#/travel?trip=${id}`, label: 'Flights, trains, buses', sub: 'Getting there and back', icon: icon('train') },
      { value: 'changed', label: 'Plans changed?', sub: 'Late arrival, rest day, slower pace', icon: icon('spark') },
      ...(document.getElementById('ai') ? [{ value: 'refine', label: trip.ai ? 'Refine again with AI' : 'Refine with AI', sub: 'Better durations, best times and tips', icon: icon('spark') }] : []),
      { href: `#/kit/${id}`, label: 'Trip kit', sub: 'Bookings, SIM, money, checklist', icon: icon('ticket') },
      { href: `#/explore?trip=${id}`, label: 'Explore the area', sub: 'Tours and things to do', icon: icon('compass') },
      { href: `#/split?trip=${id}`, label: 'Split costs', sub: 'Who paid what, settle by UPI', icon: icon('wallet') },
      { value: 'csv', label: 'Google My Maps file', sub: 'All stops as a CSV', icon: icon('pin') },
      { value: 'share', label: 'Copy share link', sub: 'Anyone with it sees this plan', icon: icon('send') },
      { value: 'del', label: 'Delete trip', danger: true, icon: icon('close') }
    ] });
    if (v === 'refine') { toast('The AI is reviewing durations, best times and tips'); document.getElementById('ai')?.click(); return; }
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
        const box = document.getElementById('ask');
        if (box && !box.hidden) { box.scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('#ask-q')?.focus(), 400); } else toast('Turn on the AI in Connectors to ask in your own words');
      }
      return;
    }
    if (v === 'csv') download(`${trip.title.replace(/[^\w ]+/g, '')} places.csv`, myMapsCsv(plan, pack), 'text/csv');
    else if (v === 'share') { const t = { ...trip }; delete t.profileIds; copy(`${location.origin}${location.pathname}#/trip/import?d=${enc(t)}`); }
    else if (v === 'del' && confirm('Delete this trip?')) { S.deleteTrip(trip.id); go('#/'); }
  });
  setupClaude(trip, pack, prof, plan, rerender);
  bindFx(el, () => rerender(''));
  loadWeather(trip, pack, plan);
  fillPicks(el, trip, pack, plan, prof);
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
    if ($('#bk-step')) $('#bk-step').textContent = bkLine(now);
    if ($('#bk-sum')) $('#bk-sum').textContent = bkLine(now);
  });
}

// Food and stay picks under each day, fitted to diet, budget and the trip brief when it is ready.
async function fillPicks(el, trip, pack, plan, prof) {
  const b = briefCached(trip, pack, prof);
  const diet = prof.diet || 'any', budget = tripBudget(trip, prof);
  const lookFor = (b?.food?.look_for || []).map(x => String(x).replace(/vegeterian/gi, 'vegetarian')), chains = b?.stay?.chains || [];
  const lookWords = lookFor.join(' ').toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2 && !/^(restaurants?|food|places?|and|the|for|eatery|eateries|pure|style)$/.test(w)).map(w => w.replace(/etarian$/, ''));
  const chip = x => `<a class="pk" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)}${x.tag ? `<small>${esc(x.tag)}</small>` : ''}</a>`;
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
    const whyFood = list => whyChip([...why, ...list.flatMap(f => f.why.slice(0, 1).map(w => `${f.name}: ${w}`))]);
    // The last day ends at departure: no dinner ideas when you leave before dinner time.
    const leaves = i === plan.days.length - 1 && trip.end?.time && toMin(trip.end.time) < 19 * 60;
    const lunch = lunchBox ? food.slice(0, 3) : [], dinner = leaves ? [] : lunchBox ? food.slice(3, 6) : food.slice(0, 3);
    if (lunchBox && lunch.length) lunchBox.innerHTML = `<p class="dp"><span class="dp-k">Try</span>${lunch.map(chip).join('')} ${whyFood(lunch)}</p>`;
    // The brief asked for something (Indian, pure veg) that the map does not show here: say so, kindly.
    const fits = f => f.matched || lookWords.some(w => `${f.name} ${f.tag || ''}`.toLowerCase().includes(w));
    const miss = lookFor.length && food.length && !food.some(fits) && !before ? `<p class="dp small mute">${icon('info')}No ${esc(lookFor.slice(0, 2).join(' or '))} places on the map near ${esc(town.name)}: ask locally, and keep the food you carry from home handy.</p>` : '';
    box.innerHTML = `${miss}${dinner.length ? `<p class="dp"><span class="dp-k">${icon('food')}${lunchBox ? 'Dinner' : 'Eat'} near ${esc(town.name)}</span>${dinner.map(chip).join('')} ${whyFood(dinner)}</p>` : food.length ? '' : `<p class="dp small mute">${icon('food')}No restaurants on the map near ${esc(town.name)}: ask locally, or see the food plan above.</p>`}
      ${night && !before ? `<p class="dp"><span class="dp-k">${icon('bed')}${nightsHere > 1 ? `${nightsHere} nights` : 'Tonight'} in ${esc(town.name)}</span>${stays.map(chip).join('')}${links.map(l => `<a class="pk book" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('')} ${whyChip([`Fitted to a ${budget} budget for ${trip.travellers || 2}${trip.kids ? ' with kids' : ''}`, chains.length ? `Trip brief suggests ${chains.map(c => c.name).join(', ')}` : '', ...stays.flatMap(x => x.why.slice(0, 1).map(w => `${x.name}: ${w}`)), 'Booking sites open with your dates and guests filled in'].filter(Boolean))}</p>` : ''}`;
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
  if (!b) { const why = chatWanted() ? await aiWhyNot().catch(() => '') : ''; sum.textContent = !chatWanted() ? 'Turn on the AI in Connectors for a plan fitted to you' : /allowance/.test(why) ? `${why}. Open the trip again then for food, stays and SIM tips.` : 'The AI travel agent is busy: try again in a few minutes'; tr.innerHTML = ''; return; }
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
    box.innerHTML = `<h3>Weather ${whyChip([w.mode === 'forecast' ? 'Open-Meteo forecast for each night\'s town.' : 'Your dates are more than 16 days away, so this shows the same dates last year from the Open-Meteo archive. It is history, not a forecast.'])}</h3>
      <p class="small mute">${w.mode === 'forecast' ? 'Forecast' : 'Same dates last year, for a feel of the season'}</p>
      <div class="scroll"><table><thead><tr><th>Day</th><th>Town</th><th class="num">Low</th><th class="num">High</th><th class="num">${w.mode === 'forecast' ? 'Rain' : 'Rain mm'}</th></tr></thead><tbody>
      ${w.rows.map(x => `<tr><td class="nw">${esc(fmtDay(x.date).replace(/\s+[A-Z][a-z]{2}$/, ''))}</td><td>${esc(x.town)}</td><td class="num">${Math.round(x.min)}°</td><td class="num">${Math.round(x.max)}°</td><td class="num">${x.rain == null ? '' : w.mode === 'forecast' ? Math.round(x.rain) + '%' : `${+x.rain < 0.5 ? 0 : (+x.rain).toFixed(+x.rain < 10 ? 1 : 0)}`}</td></tr>`).join('')}</tbody></table></div>
      ${(() => { const a = wearAdvice(w.rows, w.mode, plan, { kids: trip.kids });
        return `<div class="wear"><div><h4>${icon('bag')}What to pack</h4><ul class="clean small">${a.pack.map(x => `<li><b>${esc(x.item)}</b> <span class="mute">${esc(x.why)}</span></li>`).join('')}</ul><a class="ghost sm" href="#/pack/${esc(trip.id)}">Full packing list</a></div>
        <div><h4>${icon('sun')}Day by day</h4><ul class="clean small">${a.days.filter(d => d.lines.length).map(d => `<li><b>Day ${d.day}, ${esc(d.town)}</b> ${esc(d.lines.join(' '))}</li>`).join('') || '<li class="mute">No weather surprises for these plans.</li>'}</ul>${a.history ? '<p class="small mute">From last year\'s weather on these dates: check the forecast a week before you go.</p>' : ''}</div></div>`; })()}`;
    const sum = $('#wx-sum');
    if (sum && w.rows.length) { const lo = Math.round(Math.min(...w.rows.map(x => x.min))), hi = Math.round(Math.max(...w.rows.map(x => x.max))); const a = wearAdvice(w.rows, w.mode, plan, { kids: trip.kids }); sum.textContent = `${lo}° to ${hi}°${w.mode === 'forecast' ? '' : ', last year'}${a.pack[1] ? `. Pack: ${a.pack.slice(1, 3).map(x => x.item.split(',')[0].toLowerCase()).join(', ')}` : ''}`; }
  } catch (e) {
    box.innerHTML = '<h3>Weather</h3><p class="small mute">Weather could not be loaded right now. Try again later.</p>';
  }
}

// Rough cost per person, in rupees, for planned trips in India. Null where it is not calibrated.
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
    ['Cab with driver', days * (n > 4 ? c.suvDay : c.cabDay) / n, `${days} days, ${n > 4 ? 'SUV' : 'sedan'}, split ${n} ways`],
    ['Park drives', fees, drives ? `${drives} drive${drives > 1 ? 's' : ''} at a rough Rs 2,500 a seat` : 'None planned'],
    ['Other entries', days * c.entriesDay, 'Monument tickets and guides, rough'],
    ['Food', days * c.foodDay, `${days} days`]
  ];
  const total = lines.reduce((s, l) => s + l[1], 0);
  return { lines, total, n, note: c.note };
}

function costCard(trip, pack, plan, prof) {
  if (!pack.costs) return `<div class="card"><h3>Cost per person</h3><p class="mute">Cost estimates are calibrated for India so far. Use <a href="#/stays?trip=${esc(trip.id)}">Stays</a> and <a href="#/travel?trip=${esc(trip.id)}">Flights</a> for real prices, and log spends in <a href="#/split?trip=${esc(trip.id)}">Split</a>.</p>${moneyBox(pack)}</div>`;
  const { lines, total, n } = costLines(trip, pack, plan, prof);
  const c = pack.costs;
  const mx = Math.max(...lines.map(l => l[1]), 1);
  return `<div class="card"><h3>Cost per person ${whyChip([c.note || 'Estimates for planning, not quotes.', 'Change travellers, budget or pace to see this move.'])}</h3>
    <p style="margin:0"><b style="font-size:28px">${inr(total)}</b> <span class="mute">each, ${inr(total * n)} for ${n}</span></p>
    <div class="grid" style="gap:6px;margin-top:8px">${lines.map(([l, v, note]) => `<div class="mb" title="${esc(note)}"><span>${esc(l)}</span><div class="bar"><i style="width:${Math.max(2, v / mx * 100)}%"></i></div><span>${inr(v)}</span></div>`).join('')}</div>
    <p class="small mute">Estimate only. Log real spends in <a href="#/split?trip=${esc(trip.id)}">Split</a>.</p>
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
  return `<article class="homeleg ${dir}"><span class="hl-ic">${icon(dir === 'out' ? 'home' : 'home')}</span><div>
    <p class="hl-k">${dir === 'out' ? 'Getting there' : 'Back home'}</p>
    <h3>${esc(a.name)} to ${esc(b.name)}</h3>
    <p class="small">${esc(when)}${road ? ` · about ${road} km` : ''}${how ? ` · ${esc(how)}` : ''} ${whyChip(why)}</p>
    ${(dir === 'out' ? trip.outTrain : trip.retTrain) ? (() => { const x = dir === 'out' ? trip.outTrain : trip.retTrain; return `<p class="small hl-pick">${icon('train')}<b>${esc([x.number, x.name].filter(Boolean).join(' '))}</b> ${esc(x.from)} ${esc(x.dep)} to ${esc(x.to)} ${esc(x.arr)}${x.days ? ` (+${x.days} day)` : ''} <span class="mute">your pick; times from the AI, check on IRCTC</span></p>`; })() : ''}
    <p class="hl-links">${links.map(([u, l]) => `<a class="ghost sm" href="${esc(u)}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${esc(l)}</a>`).join('')}${g('transit') ? `<a class="ghost sm" href="${esc(g('transit'))}" target="_blank" rel="noopener">${icon('bus')}Public transport</a>` : ''}${g('driving') ? `<a class="ghost sm" href="${esc(g('driving'))}" target="_blank" rel="noopener">Drive</a>` : ''}</p>
    ${road != null && road >= 150 && said !== 'car' && said !== 'bike' ? `<div class="legopts noprint" data-legdir="${dir}"></div>` : ''}
    ${long ? `<p class="small hl-warn">${icon('info')}About ${Math.round(long)} h on the road (an estimate): too long for one day. Plan a night on the way${dir === 'back' ? `, so you are home on ${esc(fmtDay(addDays(trip.end.date, 1)))}` : ''}.</p>` : ''}
  </div></article>`;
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
    if (!(await aiReady())) { const why = await aiWhyNot(); box.innerHTML = /allowance/.test(why) && !said ? '<p class="small mute">Real train times need the AI, and today\'s free allowance is used up. They are back tomorrow; for now, use the Trains button.</p>' : ''; said = true; continue; }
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
  return `<article class="day ${d.event ? 'ev' : ''}" id="day${i}">
    <div class="dh"><h3>Day ${i + 1} · ${esc(fmtDay(d.date))}</h3><span>${esc(title)}</span><span class="sp"></span><a class="noprint" href="#/map/${esc(trip.id)}?day=${i}">Map</a> <a class="noprint" href="#/eat?trip=${esc(trip.id)}&day=${i}">Food nearby</a> ${route ? `<a href="${esc(route)}" target="_blank" rel="noopener">Day route in Maps</a>` : ''}<button class="ghost sm noprint" data-rest="${esc(d.date)}" type="button">${d.rest ? 'Plan this day again' : 'Make it a rest day'}</button></div>
    <ol class="tl">${d.items.map(it => item(it, prof, d.date, trip)).join('')}</ol>
    <div class="dpicks noprint" data-dp="${i}"><p class="small mute">${icon('food')}Finding places to eat${i < (trip.nights || []).length ? ' and stay' : ''} near ${esc(townName(pack, d.to))}</p></div>
    ${d.gapIdeas?.length ? `<div class="card" style="margin:0 16px 14px"><b>${d.rest && !d.event ? 'If you feel like a short outing:' : `If ${esc(d.event?.title || 'the event')} leaves a gap:`}</b> ${d.gapIdeas.map(p => `<a href="${esc(maps(p.q || p.name))}" target="_blank" rel="noopener">${esc(p.name)}</a> (${p.dur * 60} min)`).join(', ')} ${whyChip(['Short stops in the event town, closest to your interests, that do not need planning.'])}</div>` : ''}
  </article>`;
}

// "Entry: short." from older AI answers is not a price: drop it.
const cleanTip = s => String(s).replace(/Entry: (?![^.]*(\d|free|₹|rs\b|inr))[^.]*\.?\s*/i, '').trim();

function item(it, prof, date, trip = {}) {
  const pin = it.pinned ? `<span class="chip acc">Added by you</span> <button class="ghost sm noprint" data-unpin="${esc(it.place.id)}" type="button">Undo</button>` : '';
  const p = it.place;
  const end = it.e >= 1440 ? 'late' : toHM(it.e);
  const time = it.s === it.e ? toHM(it.s) : `${toHM(it.s)}<br><span class="small mute">to ${end}</span>`;
  const chips = p ? [
    p.gem ? '<span class="chip gem">Hidden gem</span>' : '',
    bookBadge(p, date),
    ...(p.cat || []).slice(0, 2).map(c => `<span class="chip">${esc(c)}</span>`)
  ].join(' ') : '';
  const fb = p ? prof.feedback?.[p.id] : null;
  const tours = p && p.kind !== 'meal' ? C.list('activities', 'link')[0] : null;
  return `<li><time>${time}</time><div class="${p?.photo ? 'it-ph' : ''}">
    ${p?.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
    <div><span class="it-k k-${esc(it.kind)}"></span><span class="it-t">${p ? `<a href="${esc(p.gUrl || maps(p.q || p.name))}" target="_blank" rel="noopener">${esc(it.title)}</a>` : esc(it.title)}</span>${whyChip(it.why)}
    ${p?.rating ? `<span class="small mute"> ${esc(p.rating)} on Google (${esc(p.reviews.toLocaleString('en-IN'))})</span>` : ''}
    ${chips || pin ? `<div class="row" style="gap:6px;margin-top:4px">${pin}${chips}</div>` : ''}
    ${p?.tip && cleanTip(p.tip) ? `<p class="small mute">${esc(cleanTip(p.tip))}</p>` : ''}${p?.hoursGuess ? '<p class="small mute">Hours not published online: check before going.</p>' : ''}
    ${it.kind === 'meal' && !p ? '<div class="mealpicks noprint" data-meal></div>' : ''}
    ${it.kind === 'travel' && it.fromName && it.toName && !['car', 'bike'].includes(trip.outMode) ? `<p class="small transit noprint">${icon('bus')}<a href="${esc(`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(it.fromName)}&destination=${encodeURIComponent(it.toName)}&travelmode=transit&hl=en`)}" target="_blank" rel="noopener">Bus or train on Google Maps</a> · <a href="${esc(C.list('trains', 'link').find(x => x.id === 'redbus')?.url({ from: it.fromName, to: it.toName }) || '')}" target="_blank" rel="noopener">redBus</a> · <a href="${esc(`https://www.rome2rio.com/map/${encodeURIComponent(it.fromName)}/${encodeURIComponent(it.toName)}`)}" target="_blank" rel="noopener">Every way there</a></p>` : ''}
    ${p?.eat ? `<div class="fb noprint"><a href="${esc(p.gUrl || maps(p.q || p.name))}" target="_blank" rel="noopener">Google Maps</a><button type="button" data-uneat="${esc(p.id)}" data-date="${esc(date)}">Remove</button></div>` : p ? `<details class="acts noprint"><summary aria-label="Options for ${esc(p.name)}">Options</summary><div class="fb">${p.lat && !p.approx ? C.list('cabs', 'link').slice(0, 2).map(c => `<a href="${esc(c.url({ lat: p.lat, lng: p.lng, name: p.name }))}" target="_blank" rel="noopener">${esc(c.name)} here</a>`).join('') : ''}${tours && (p.prio >= 3 || p.tip || p.fee || p.kind === 'safari' || p.cat?.includes('adventure')) ? `<a href="${esc(tours.url({ query: `${p.name} ${p.q.split(', ')[1] || ''}` }))}" target="_blank" rel="noopener">Tickets and tours on ${esc(tours.name)}</a>` : ''}<button type="button" data-skip="${esc(p.id)}">Remove from trip</button></div></details>` : ''}
  </div></div></li>`;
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
  // Off: say nothing here. The switch lives in Connectors and Claude, so the trip page stays simple.
  if (!(await aiOn())) { slot.innerHTML = ''; return; }
  const who = await aiLabel(), kind = await aiKind();
  // One AI entry on the page: Ask. Refining lives in More tools, so the same choice never shows twice.
  slot.innerHTML = `<a class="ghost sm" href="#ask" id="ask-jump">${icon('spark')}Ask ${esc(who)}</a><button hidden id="ai" type="button"></button>`;
  const head = document.querySelector('#ask h3'); if (head) head.firstChild.textContent = `Ask ${who} about this trip `;
  $('#ask-jump').addEventListener('click', e => { e.preventDefault(); document.getElementById('ask')?.scrollIntoView({ behavior: 'smooth' }); setTimeout(() => $('#ask-q')?.focus(), 400); });
  const run = async btn => {
    if (btn) { btn.disabled = true; btn.textContent = `Asking ${who}`; }
    try { await aiRefine(trip, pack, prof); rerender(`${who} reviewed durations, best times and tips for your style`); }
    catch (err) { if (btn) { toast(err.message); btn.disabled = false; btn.textContent = 'Refine with AI'; } }
  };
  $('#ai').addEventListener('click', e => run(e.target));
  // Once per trip by itself, when it costs nothing (Claude has its own spend cap; the free AI on a free key).
  if (!trip.ai && !trip.aiTried && (kind === 'claude' || await freeIsFree())) { trip.aiTried = Date.now(); S.saveTrip(trip); run(null); }
  const box = document.getElementById('ask'); box.hidden = false;
  bindMics(box);
  $('#ask-q').addEventListener('voice-done', () => $('#ask-go').click());
  $('#ask-go').addEventListener('click', async e => {
    const q = $('#ask-q').value.trim(); if (q.length < 3) { toast('Type a question first'); return; }
    const b = e.target; b.disabled = true; b.textContent = 'Thinking';
    const inPlan = new Set(plan.days.flatMap(d => d.items.map(x => x.place?.id).filter(Boolean)));
    try {
      const j = await claude('ask', {
        question: q, dest: pack.name, profile: profileFor(prof),
        days: plan.days.map(d => ({ date: d.date, town: townName(pack, d.to), items: d.items.map(x => ({ id: x.place && !x.place.eat ? x.place.id : undefined, name: x.title, time: toHM(x.s) })) })),
        options: pack.places.filter(p => !inPlan.has(p.id) && !(trip.skip || []).includes(p.id) && p.kind !== 'meal').sort((a, b) => b.prio - a.prio).slice(0, 60).map(p => ({ id: p.id, name: p.name, cat: p.cat }))
      });
      const r = j.result, name = id => pack.places.find(p => p.id === id)?.name || id;
      const changes = [...r.remove.map(id => `Remove ${name(id)}`), ...r.add.map(a => `Add ${name(a.id)} on ${fmtDay(a.date)}`), ...(r.pace !== 'keep' && r.pace !== trip.pace ? [`Change pace to ${r.pace}`] : [])];
      $('#ask-out').innerHTML = `<p>${esc(r.answer)}</p>${changes.length ? `<ul class="clean">${changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul><button class="btn" id="ask-apply" type="button">Apply ${changes.length} change${changes.length > 1 ? 's' : ''}</button>` : ''}<p class="small mute">${j.cached ? 'Saved answer, no cost' : j.free ? `Answered by ${esc(who)}` : `This answer cost about $${j.usage.usd.toFixed(4)}`}</p>`;
      $('#ask-apply')?.addEventListener('click', () => {
        trip.skip = [...new Set([...(trip.skip || []), ...r.remove])];
        r.add.forEach(a => { trip.pins = { ...(trip.pins || {}), [a.id]: a.date }; trip.skip = trip.skip.filter(x => x !== a.id); });
        if (r.pace !== 'keep') trip.pace = r.pace;
        rerender('Changes applied. The plan was rebuilt around them.');
      });
    } catch (err) { $('#ask-out').innerHTML = `<p class="small mute">${esc(err.message || 'No answer right now')}. Your plan is unchanged.</p>`; }
    b.disabled = false; b.textContent = 'Ask';
  });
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
      return `<li class="bkrow"><span class="bkn"><b>${esc(e.title)}</b><span class="small mute">${esc(fmtDay(e.startDate))} ${esc(e.startTime)}${e.note ? `. ${esc(e.note)}` : ''}</span></span><span class="row">${tick()}${by <= now ? '<span class="chip bk-late">Book now</span>' : `<span class="chip bk-open">By ${esc(fmtDay(by))}</span>`}${whyChip([/safari|permit/i.test(e.title) ? 'Safari and park permits sell out: book as soon as sales open (about 90 days ahead for Ranthambore, an estimate for other parks).' : 'Tickets for fixed-time events are safer bought about 3 weeks ahead (an estimate).', 'From the fixed times in your trip'])}<a class="btn sm" href="${esc(`https://www.google.com/search?q=${encodeURIComponent(`${e.title} ${e.place || townName(pack, e.town)} official booking`)}`)}" target="_blank" rel="noopener">Find official booking</a></span></li>`; }),
    ...stays.map(x => { const t = pack.towns.find(y => y.id === x.town); const n = diffDays(x.in, x.out);
      const l = t ? C.list('stays', 'link')[0] : null;
      return `<li class="bkrow"><span class="bkn"><b>Stay in ${esc(townName(pack, x.town))}</b><span class="small mute">${n} night${n > 1 ? 's' : ''}, ${esc(fmtDay(x.in))} to ${esc(fmtDay(x.out))}</span></span><span class="row">${tick()}<span class="chip bk-week">By ${esc(fmtDay(addDays(x.in, -14)))}</span>${whyChip(['Book beds about 2 weeks ahead (an estimate); earlier for weekends, long weekends and festivals.', 'Each night\'s picks are under that day in the plan.'])}${l ? `<a class="btn sm" href="${esc(l.url({ city: t.name, inD: x.in, outD: x.out, adults: trip.travellers || 2, rooms: Math.max(1, Math.ceil((trip.travellers || 2) / 2)) }))}" target="_blank" rel="noopener">${esc(l.name)}</a>` : ''}</span></li>`; }),
    ...trains.map(a => `<li class="bkrow"><span class="bkn"><b>${esc(a.what)}</b><span class="small mute">${esc(a.detail)}</span></span><span class="row">${tick()}${a.open ? '<span class="chip bk-late">Open now</span>' : `<span class="chip bk-open">${esc(a.when)}</span>`}${a.cal ? `<a class="ghost sm" href="${esc(a.cal)}" target="_blank" rel="noopener">Remind me</a>` : ''}</span></li>`),
    ...bp.ahead.map(r => { const l = link(r); const remind = r.by && r.by > now ? gcal(`Book: ${r.place.name}`, r.by, '09:30', 20, r.why.join(' ')) : '';
      return `<li class="bkrow"><span class="bkn"><b>${esc(r.place.name)}</b><span class="small mute">${esc(LEVELS[r.level].label)} · for ${esc(r.dates.map(fmtDay).join(' and '))}</span></span><span class="row">${tick()}${when(r)}${whyChip(r.why)}${l ? `<a class="btn sm" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>` : ''}${remind ? `<a class="ghost sm" href="${esc(remind)}" target="_blank" rel="noopener">Remind me</a>` : ''}</span></li>`; })
  ];
  const later = bp.onDay.map(r => `<li><span>${esc(r.place.name)}</span> <span class="chip">${esc(LEVELS[r.level].short)}</span>${whyChip(r.why)}</li>`);
  return { n: ahead.length, done, keys, trains: trains.length, html: `<section class="band" style="padding-bottom:0"><div class="wrap"><div class="card bookcard">
    <p class="small mute">Sorted by how early each one must be booked ${whyChip(['Raahi sorts every stop by how early it must be booked: permits and limited seats first, then tours and classes, then shows and dinner tables. Everything else is paid on the day or free.', 'Rules are general, except where an official sales window has been checked (Ranthambore). Always confirm on the official site.'])}</p>
    <div class="bkgrid">
      <div><h4><span class="dot bk-open"></span>Book ahead <span class="mute">(${ahead.length})</span></h4>${ahead.length ? `<ul class="clean bklist">${ahead.join('')}</ul>` : '<p class="small mute">Nothing in this plan needs booking ahead.</p>'}</div>
      <div><h4><span class="dot bk-free"></span>Decide on the day <span class="mute">(${later.length})</span></h4>${later.length ? `<details class="bkday"><summary class="small">${later.length} stop${later.length > 1 ? 's' : ''} you pay for at the gate or just walk into</summary><ul class="clean small">${later.join('')}</ul></details>` : '<p class="small mute">None.</p>'}</div>
    </div></div></div></section>` };
}
