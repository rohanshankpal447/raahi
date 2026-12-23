// Live travel mode: Raahi as a companion while you are on the trip. What is next and how to get
// there, running late, food that fits your mood near where you are, things to do nearby, the words
// you need in the language of this leg, money, weather, sunset and help, all on one screen.
import * as S from '../store.js';
import { esc, $, $$, fmtDay, toHM, diffDays, today, addDays, inr, toast, fresh, sheet } from '../ui.js';
import { loadModel } from './tripmap.js';
import { legInfo, legLinks, kmBetween } from '../tripgeo.js';
import { findFood, filterFood } from '../live/food.js';
import { wantOf, vegFor } from './eat.js';
import { nearby } from '../live/wiki.js';
import { whereIs } from '../live/where.js';
import { langFor, phraseList, hearIt, sosFor } from '../phrases.js';
import { currencyOf } from '../fx.js';
import { fxConverter, bindFx } from '../fxui.js';
import { sunTimes } from '../live/geo.js';
import { getJSON } from '../live/net.js';
import * as C from '../connectors.js';
import { icon } from '../icons.js';
import { heart, bindHearts } from '../saved.js';
import { micButton, bindMics } from '../voice.js';
import { go } from '../app.js';

const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const inHM = m => m <= 0 ? 'now' : m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
const WX = c => c === 0 ? 'Clear' : c <= 3 ? 'Partly cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 99 ? 'Thunderstorm' : '';
const live = () => (S.settings().live ||= {});
let here = null, watch = null, ticker = null;

export function pickTrip(id) {
  const all = S.trips(); if (!all.length) return null;
  if (id) { const t = S.getTrip(id); if (t) return t; }
  const t0 = today();
  const span = t => { const a = t.start?.date || t.custom?.days?.[0]?.date; const b = t.end?.date || (t.custom ? addDays(a, t.custom.days.length - 1) : a); return [a, b]; };
  const on = all.find(t => { const [a, b] = span(t); return a && a <= t0 && t0 <= b; });
  if (on) return on;
  const next = all.filter(t => span(t)[0] >= t0).sort((x, y) => span(x)[0].localeCompare(span(y)[0]))[0];
  return next || all[all.length - 1];
}

export async function render(el, r) {
  clearInterval(ticker);
  const st = live();
  if (!st.on) { st.on = true; S.saveSettings(S.settings()); dispatchEvent(new Event('raahi-live')); }
  const trip = pickTrip(r.query.trip || st.trip);
  el.innerHTML = `<section class="lv-hero"><div class="wrap"><p class="lv-k"><span class="ldot"></span> Live travel mode</p><h1>Getting your day ready</h1></div></section>`;
  let M = null, di = 0, before = 0;
  if (trip) {
    try { M = await loadModel(trip); } catch (e) { toast(e.message || 'Could not load the trip'); }
    if (M?.days.length) {
      const first = M.days[0].date || trip.start?.date;
      const off = first ? diffDays(first, today()) : 0;
      before = off < 0 ? -off : 0;
      di = Math.max(0, Math.min(M.days.length - 1, r.query.day != null ? +r.query.day : off));
    }
  }
  if (st.gps && !here) locate(false);
  draw(el, trip, M, di, before, r);
}

function locate(ask) {
  if (!navigator.geolocation) { if (ask) toast('This browser cannot share your location'); return; }
  navigator.geolocation.getCurrentPosition(p => {
    here = { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), acc: p.coords.accuracy, at: Date.now() };
    const st = S.settings(); st.live = { ...(st.live || {}), gps: true }; S.saveSettings(st);
    dispatchEvent(new Event('raahi-here'));
  }, () => { if (ask) toast('Location is off. Raahi uses your plan instead.'); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
  if (!watch && navigator.geolocation.watchPosition) watch = navigator.geolocation.watchPosition(p => { here = { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), acc: p.coords.accuracy, at: Date.now() }; }, () => {}, { maximumAge: 60000 });
}

// Around you: five tiles, each opening its own sheet (like the Control Center), so the live screen stays on the next stop.
const PANELS = [['food', 'Food', 'food', 'Fits your taste'], ['do', 'Things to do', 'ticket', 'Close by'], ['say', 'Say it', 'chat', 'Local phrases'], ['money', 'Money', 'wallet', 'Converter'], ['help', 'Help', 'phone', 'Emergency numbers']];
const PANEL_TITLE = { food: 'Food nearby', do: 'Things to do nearby', say: 'Say it locally', money: 'Money', help: 'Help and essentials' };

function draw(el, trip, M, di, before, r) {
  el = fresh(el);
  const prof = S.active();
  const day = M?.days[di];
  const date = day?.date || today();
  trip && ((trip.live ||= {}).delay ||= {}, trip.live.done ||= {});
  const delay = trip?.live.delay[date] || 0;
  const done = id => !!trip?.live.done[`${date}:${id}`];
  const stops = (day?.stops || []).map((s, k) => ({ ...s, k, t: (s.at ?? s.time) != null ? (s.at ?? s.time) + delay : null }));
  const todo = stops.filter(s => s.kind !== 'stay' && !done(s.id));
  const now = nowMin();
  const next = before ? todo[0] : todo.find(s => s.t == null || s.t >= now - 20) || todo[0];
  const dayOver = !before && next && next.t != null && next.t < now - 90 && now >= 18 * 60;
  const tomorrow = dayOver && M?.days[di + 1] ? M.days[di + 1].stops.find(s => s.kind !== 'stay') : null;
  const atStop = here ? stops.filter(s => s.lat != null).map(s => ({ s, km: kmBetween(here, s) })).sort((a, b) => a.km - b.km)[0] : null;
  const from = here || (next ? stops[next.k - 1] : null);
  const leg = next && from && next.lat != null && from.lat != null ? legInfo(from, next, { india: M?.india !== false }) : null;
  const links = leg ? legLinks(from, next, leg, { india: M?.india !== false }) : null;
  const centre = here || (next?.lat != null ? next : stops.find(s => s.lat != null)) || null;
  const town = M ? M.town(di) : '';
  const trips = S.trips();

  el.innerHTML = `
  <section class="lv-hero"><div class="wrap">
    <div class="lv-top"><p class="lv-k"><span class="ldot"></span> Live travel mode</p><button class="lv-off" id="lv-off" type="button">Turn off</button></div>
    ${trip ? `<h1>${before ? `${esc(trip.title)} starts in ${before} day${before > 1 ? 's' : ''}` : `Day ${di + 1}${M?.days.length ? ` of ${M.days.length}` : ''}${town ? ` · ${esc(town)}` : ''}`}</h1>
      <p class="lv-sub">${before ? '' : esc(trip.title)}${day?.date ? `${before ? '' : ' · '}${esc(fmtDay(day.date))}` : ''}${trips.length > 1 ? ` · <select id="lv-trip" data-keep aria-label="Trip">${trips.map(t => `<option value="${esc(t.id)}" ${t.id === trip.id ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select>` : ''}</p>`
      : `<h1>Around you</h1><p class="lv-sub">No trip saved yet. Live mode still finds food, sights, words and help around where you are. <a href="#/">Plan a trip</a></p>`}
    <div class="lv-strip"><span id="lv-clock">${esc(toHM(now))}</span><span id="lv-wx">${centre ? 'Weather loading' : ''}</span><span id="lv-sun"></span>
      <button class="lv-loc${here ? ' on' : ''}" id="lv-loc" type="button">${icon('compass')}${here ? 'Using your location' : 'Use my location'}</button></div>
    ${M && M.days.length > 1 ? `<div class="lv-days">${M.days.map((d, i) => `<a class="${i === di ? 'on' : ''}" href="#/live?trip=${esc(trip.id)}&day=${i}">Day ${i + 1}</a>`).join('')}</div>` : ''}
  </div></section>

  <section class="band lv-body"><div class="wrap lv-grid">
    ${dayOver ? `<div class="lv-card lv-next"><p class="lv-label">This evening</p><h2>Today's plan is behind you</h2>
      <p class="lv-when">${todo.length} stop${todo.length > 1 ? 's' : ''} not ticked. Tick what you did below, or leave the rest.</p>
      ${journal(trip, date)}
      ${tomorrow ? `<p class="lv-ride">Tomorrow starts with <b>${esc(tomorrow.name)}</b>${(tomorrow.at ?? tomorrow.time) != null ? ` at ${esc(toHM(tomorrow.at ?? tomorrow.time))}` : ''}.</p><div class="lv-acts"><a class="btn" href="#/live?trip=${esc(trip.id)}&day=${di + 1}">See tomorrow</a></div>` : ''}</div>`
    : next ? `<div class="lv-card lv-next">
      <p class="lv-label">${before ? 'First stop' : 'Next'}${atStop && atStop.km < 0.3 ? ` · you are at ${esc(atStop.s.name)}` : ''}</p>
      <h2>${esc(next.name)}</h2>
      <p class="lv-when">${next.t != null ? `${esc(toHM(next.t))}${before ? '' : next.t < now - 20 ? ` · <b>${esc(inHM(now - next.t).replace('in ', ''))} behind plan</b>` : ` · <b>${esc(inHM(next.t - now))}</b>`}` : 'Any time today'}${delay ? ` <span class="chip">running ${delay} min late</span>` : ''}</p>
      ${leg ? `<p class="lv-ride">${esc(leg.short)} about ${esc(leg.min)} min · ${esc(leg.km)} km${leg.cost ? ` · about ${esc(inr(leg.cost))}` : leg.cost === 0 ? ' · free' : ''}${here ? ' from where you are' : ''}</p>` : ''}
      <div class="lv-acts">${links ? `<a class="btn" href="${esc(links.directions)}" target="_blank" rel="noopener">${icon('route')}Directions</a>` : next.lat != null ? `<a class="btn" href="https://www.google.com/maps/dir/?api=1&destination=${(+next.lat).toFixed(6)},${(+next.lng).toFixed(6)}&hl=en" target="_blank" rel="noopener">${icon('route')}Directions</a>` : ''}
        ${before ? '' : `<button class="ghost" data-done="${esc(next.id)}" type="button">Done, next stop</button>`}</div>
      ${links && (links.transit || links.uber || links.ola) ? `<p class="lv-or">Or ${[links.transit && `<a href="${esc(links.transit)}" target="_blank" rel="noopener">bus or metro</a>`, links.uber && `<a href="${esc(links.uber)}" target="_blank" rel="noopener">Uber</a>`, links.ola && `<a href="${esc(links.ola)}" target="_blank" rel="noopener">Ola</a>`].filter(Boolean).join(', ')}</p>` : ''}
      ${before || !trip ? '' : `<div class="lv-late"><span class="small">${next.t != null && next.t < now - 20 ? 'Shift the rest of the day, or tick this stop off.' : 'Running late?'}</span><button class="seg-b" data-late="15" type="button">+15 min</button><button class="seg-b" data-late="30" type="button">+30 min</button><button class="seg-b" data-late="60" type="button">+1 h</button>${delay ? '<button class="seg-b" data-late="0" type="button">Back on time</button>' : ''}</div>`}
    </div>` : trip && M ? `<div class="lv-card lv-next"><p class="lv-label">Today</p><h2>${todo.length ? 'Free time' : 'All done for today'}</h2><p class="small">${todo.length ? '' : 'Every stop is ticked. Rest well, or find food and things nearby below.'}</p>${todo.length ? '' : journal(trip, date)}</div>` : ''}

    ${(() => { const bk = (trip?.resv || []).filter(x => x.date === date || (x.kind === 'stay' && x.checkin && x.checkin <= date && date < (x.checkout || x.checkin))); return bk.length ? `<div class="lv-card"><h3>${icon('ticket')} Booked for today</h3>${bk.map(x => `<p><b>${esc(x.title)}</b>${x.time ? ` · ${esc(x.time)}` : ''}${x.pnr ? ` · PNR ${esc(x.pnr)}` : ''}${x.ref ? ` · Ref ${esc(x.ref)}` : ''}</p><p class="lv-links">${C.list('status', 'link').filter(p => (p.for === 'train' && x.train) || (p.for === 'pnr' && x.pnr) || (p.for === 'flight' && x.flight)).map(p => `<a class="ghost sm" href="${esc(p.url(x))}" target="_blank" rel="noopener">${esc(p.name)}</a>`).join('')}</p>`).join('')}<p class="small"><a href="#/kit/${esc(trip.id)}">All bookings</a></p></div>` : ''; })()}
    ${stops.length ? `<div class="lv-card"><h3>Today's plan</h3><ol class="lv-tl">${stops.filter(s => s.kind !== 'stay').map(s => { const d0 = done(s.id), isNext = next && s.id === next.id; return `<li class="${d0 ? 'done' : ''}${isNext ? ' next' : ''}"><button type="button" class="lv-tick" data-tick="${esc(s.id)}" aria-pressed="${d0}" aria-label="${d0 ? 'Mark not done' : 'Mark done'}: ${esc(s.name)}">${d0 ? icon('check') : ''}</button><span class="lv-t">${s.t != null ? esc(toHM(s.t)) : ''}</span><span class="lv-n">${esc(s.kind === 'travel' ? `Arrive in ${s.name}` : s.name)}${s.eat ? ` <span class="chip">${esc(s.note || 'meal')}</span>` : ''}</span></li>`; }).join('')}</ol>
      <p class="small"><a href="#/map/${esc(trip.id)}?day=${di}">Open the day on the map</a></p></div>` : ''}

    ${trip?.home?.lat != null && M && (di === M.days.length - 1 || before) && centre ? (() => { const out = before, a = out ? trip.home : centre, b = out ? (stops.find(x => x.lat != null) || centre) : trip.home, ll = p => `${(+p.lat).toFixed(5)},${(+p.lng).toFixed(5)}`; return `<div class="lv-card"><h3>${icon('home')} ${out ? `Getting there from ${esc(trip.home.name)}` : `Going home to ${esc(trip.home.name)}`}</h3><p class="lv-links"><a class="ghost sm" href="https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=transit&hl=en" target="_blank" rel="noopener">${icon('bus')}Bus or train</a><a class="ghost sm" href="https://www.google.com/maps/dir/?api=1&origin=${ll(a)}&destination=${ll(b)}&travelmode=driving&hl=en" target="_blank" rel="noopener">Drive</a>${trip.custom ? '' : `<a class="ghost sm" href="#/travel?trip=${esc(trip.id)}">Trains and flights</a>`}<a class="ghost sm" href="#/kit/${esc(trip.id)}">Your tickets</a></p></div>`; })() : ''}
    <div class="lv-tiles" role="group" aria-label="Around ${here ? 'you' : 'this stop'}">${PANELS.map(([k, label, ic, sub]) => `<button type="button" class="lv-tile${k === 'help' ? ' sos' : ''}" data-pan="${k}"><span class="lv-ti">${icon(ic)}</span><b>${esc(label)}</b><span class="lv-ts" data-pansub="${k}">${esc(sub)}</span></button>`).join('')}</div>
    <div id="lv-panels" hidden>
    <div class="lv-pan lv-food" data-panel="food">
      <label class="f"><span class="sr">What are you in the mood for?</span><span class="withmic"><input id="lv-crave" maxlength="160" placeholder="In the mood for: spicy laal maas, rooftop, cheap" value="${esc(prof.crave || '')}" autocomplete="off">${micButton('lv-crave', 'Say what you feel like eating')}</span></label>
      <div class="readas small" id="lv-readas"></div>
      <div id="lv-food">${centre ? '<p class="small mute">Finding places that fit.</p>' : '<p class="small mute">Use your location, or open a trip day, to see food nearby.</p>'}</div></div>

    <div class="lv-pan" data-panel="do"><div id="lv-do">${centre ? '<p class="small mute">Looking around.</p>' : ''}</div>
      <p class="lv-links">${C.list('activities', 'link').slice(0, 4).map(p => `<a class="ghost sm" href="${esc(p.url({ query: `${town || 'things to do'}${town ? ' things to do' : ''}` }))}" target="_blank" rel="noopener">${esc(p.name)}</a>`).join('')}${centre ? `<a class="ghost sm" href="https://www.google.com/maps/search/${encodeURIComponent('things to do')}/@${(+centre.lat).toFixed(5)},${(+centre.lng).toFixed(5)},14z?hl=en" target="_blank" rel="noopener">Google Maps</a>` : ''}</p></div>

    <div class="lv-pan lv-say" data-panel="say"><div id="lv-say"><p class="small mute">${centre ? 'Finding the language of this leg.' : 'Use your location to get phrases for where you are.'}</p></div></div>

    <div class="lv-pan" data-panel="money"><div id="lv-money"></div></div>

    <div class="lv-pan lv-help" data-panel="help">
      <p class="lv-links">${['ATM', 'Pharmacy', 'Hospital', 'Public toilet', 'Petrol pump', 'Police station'].map(x => `<a class="ghost sm" href="https://www.google.com/maps/search/${encodeURIComponent(x)}${centre ? `/@${(+centre.lat).toFixed(5)},${(+centre.lng).toFixed(5)},15z` : ''}?hl=en" target="_blank" rel="noopener">${esc(x)}</a>`).join('')}</p>
      <div id="lv-sos"></div>
      ${here ? `<p><a class="ghost sm" href="https://wa.me/?text=${encodeURIComponent(`I am here: https://maps.google.com/?q=${here.lat},${here.lng}`)}" target="_blank" rel="noopener">Send my location on WhatsApp</a></p>` : ''}</div>
    </div>
  </div></section>
  <div class="lv-show" id="lv-show" hidden role="dialog" aria-modal="true" aria-label="Show this to someone"><button type="button" class="lv-x" id="lv-x" aria-label="Close">${icon('close')}</button><p class="lv-big" id="lv-big"></p><p class="lv-say2" id="lv-say2"></p><p class="lv-en" id="lv-en"></p></div>`;

  bind(el, trip, M, di, date, prof, centre, next, stops, town);
  if (centre) { weather(centre, date); sideData(centre, stops, town, prof); }
  else { $('#lv-money').innerHTML = fxConverter({ from: 'INR' }); bindFx($('#lv-money')); }
  ticker = setInterval(() => { const c = document.getElementById('lv-clock'); if (!c) { clearInterval(ticker); return; } c.textContent = toHM(nowMin()); }, 30000);
}

function bind(el, trip, M, di, date, prof, centre, next, stops, town) {
  const redraw = () => draw(el, trip, M, di, 0, {});
  $('#lv-off', el).addEventListener('click', () => { const st = S.settings(); st.live = { ...(st.live || {}), on: false }; S.saveSettings(st); dispatchEvent(new Event('raahi-live')); go('#/'); });
  $('#lv-loc', el).addEventListener('click', () => { if (here) return; locate(true); addEventListener('raahi-here', () => draw(el, trip, M, di, 0, {}), { once: true }); });
  $('#lv-trip', el)?.addEventListener('change', e => { const st = S.settings(); st.live = { ...(st.live || {}), trip: e.target.value }; S.saveSettings(st); go(`#/live?trip=${e.target.value}`); });
  el.addEventListener('click', e => {
    const t = e.target;
    const tick = t.closest('[data-tick]') || t.closest('[data-done]');
    if (tick && trip) { const id = tick.dataset.tick || tick.dataset.done, k = `${date}:${id}`; trip.live.done[k] = !trip.live.done[k]; if (!trip.live.done[k]) delete trip.live.done[k]; S.saveTrip(trip); redraw(); return; }
    const late = t.closest('[data-late]');
    if (late && trip) { const v = +late.dataset.late; trip.live.delay[date] = v ? (trip.live.delay[date] || 0) + v : 0; S.saveTrip(trip); toast(v ? `Times from here on moved ${v} min later` : 'Back on the planned times'); redraw(); return; }
    const star = t.closest('[data-star]');
    if (star && trip) { (trip.journal ||= {})[date] = { ...(trip.journal[date] || {}), stars: +star.dataset.star }; S.saveTrip(trip); redraw(); return; }
    const ph = t.closest('[data-show]');
    if (ph) { $('#lv-big').textContent = ph.dataset.native; $('#lv-say2').textContent = ph.dataset.say; $('#lv-en').textContent = ph.dataset.en; $('#lv-show').hidden = false; return; }
    if (t.closest('#lv-x') || t.id === 'lv-show') $('#lv-show').hidden = true;
  });
  // Each panel carries its own listeners, so they keep working while it sits in a sheet.
  $$('.lv-pan', el).forEach(pan => {
    bindHearts(pan, on => toast(on ? 'Saved to your places' : 'Removed from saved places'));
    bindMics(pan);
    pan.addEventListener('click', e => { const ph = e.target.closest('[data-show]'); if (ph) { $('#lv-big').textContent = ph.dataset.native; $('#lv-say2').textContent = ph.dataset.say; $('#lv-en').textContent = ph.dataset.en; $('#lv-show').hidden = false; } });
  });
  el.addEventListener('click', async e => {
    const tile = e.target.closest('[data-pan]'); if (!tile) return;
    const k = tile.dataset.pan, pan = $(`.lv-pan[data-panel="${k}"]`, el), home = $('#lv-panels', el);
    if (!pan || !home) return;
    await sheet({ title: k === 'food' ? `Food near ${here ? 'you' : next?.name || town || 'here'}` : PANEL_TITLE[k], html: '<div class="lv-hold"></div>', onOpen: sh => sh.querySelector('.lv-hold').append(pan) });
    home.append(pan);
  });
  $('#lv-jn', el)?.addEventListener('change', e => { (trip.journal ||= {})[date] = { ...(trip.journal[date] || {}), note: e.target.value.trim().slice(0, 600) }; S.saveTrip(trip); toast('Saved to your trip journal'); });
  const ri = $('#lv-readas', el);
  const readAs = () => { const w = wantOf(S.active()); ri.innerHTML = w.summary.length ? w.summary.map(x => `<span class="chip">${esc(x)}</span>`).join(' ') : ''; };
  readAs();
  let ct = 0;
  $('#lv-crave', el).addEventListener('input', e => { clearTimeout(ct); ct = setTimeout(() => { const p = S.active(); p.crave = e.target.value.trim(); S.upsertProfile(p); readAs(); if (centre) food(centre, stops, town, p); }, 400); });
}

async function weather(c, date) {
  const box = $('#lv-wx'), sun = $('#lv-sun');
  try {
    const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${(+c.lat).toFixed(3)}&longitude=${(+c.lng).toFixed(3)}&current=temperature_2m,weather_code,precipitation_probability&daily=sunset,uv_index_max&timezone=auto&forecast_days=1`, { max: 1, tries: 1, timeout: 9000 });
    const cur = j.current || {};
    if (box) box.textContent = `${Math.round(cur.temperature_2m)}° ${WX(cur.weather_code)}${cur.precipitation_probability >= 40 ? `, ${cur.precipitation_probability}% rain` : ''}`;
    const set = j.daily?.sunset?.[0]?.slice(11, 16);
    if (sun && set) { const [h, m] = set.split(':').map(Number), left = h * 60 + m - nowMin(); sun.textContent = `Sunset ${set}${left > 0 && left < 240 ? ` (${inHM(left)})` : ''}`; }
    if (j.daily?.uv_index_max?.[0] >= 8 && box) box.textContent += ' · strong sun';
  } catch {
    if (box) box.textContent = '';
    const s = sunTimes(c.lat, c.lng, date); if (sun) sun.textContent = `Sunset about ${s.set}`;
  }
}

async function sideData(c, stops, town, prof) {
  food(c, stops, town, prof);
  // Language, money and help for wherever this leg is.
  whereIs(c.lat, c.lng).then(w => {
    const country = w?.country || 'India';
    const L = langFor({ state: w?.state || '', country });
    const say = $('#lv-say'); if (!say) return;
    const rows = phraseList(L, prof.diet || 'any');
    say.innerHTML = L.english ? `<p>English works in ${esc(w?.state || country)}.${L.note ? ` ${esc(L.note)}` : ''}</p>`
      : rows.length ? `<p class="small mute">${esc(L.name)}${w?.state ? ` for ${esc(w.state)}` : ''}. Tap a phrase to show it in large letters to a driver or shopkeeper.${L.note ? ` ${esc(L.note)}` : ''}</p>
        <div class="lv-phr">${rows.map(x => `<button type="button" data-show data-native="${esc(x.native)}" data-say="${esc(x.say)}" data-en="${esc(x.en)}"><span class="en">${esc(x.en)}</span><span class="nat">${esc(x.native)}</span><span class="say">${esc(x.say)}</span></button>`).join('')}</div>
        <p class="small"><a href="${esc(hearIt(L, 'Thank you'))}" target="_blank" rel="noopener">Hear them on Google Translate</a></p>`
      : `<p class="small mute">${esc(L.note || 'No phrase set for this place yet.')}</p>`;
    const sub = (k, t) => { const b = document.querySelector(`[data-pansub="${k}"]`); if (b && t) b.textContent = t; };
    sub('say', L.english ? 'English works' : L.name);
    const local = currencyOf(country) || 'INR';
    sub('money', local === 'INR' ? 'Rupees to any currency' : `${local} to rupees`);
    sub('help', sosFor(country).slice(0, 2).map(x => x[0]).join(', '));
    const mbox = $('#lv-money');
    if (mbox) { mbox.innerHTML = fxConverter({ from: local !== 'INR' ? local : 'INR', to: local !== 'INR' ? 'INR' : undefined, amount: local === 'INR' ? 1000 : 100 }); bindFx(mbox); }
    const sos = $('#lv-sos');
    if (sos) sos.innerHTML = `<p class="lv-sos">${sosFor(country).map(([n, what]) => `<a class="sosn" href="tel:${esc(n)}"><b>${esc(n)}</b><span>${esc(what)}</span></a>`).join('')}</p>${country !== 'India' ? `<p class="small"><a href="https://www.google.com/search?q=${encodeURIComponent(`Indian embassy in ${country}`)}" target="_blank" rel="noopener">Indian embassy in ${esc(country)}</a></p>` : ''}`;
  });
  // Sights within walking or a short ride, not already on today's plan.
  nearby(+c.lat, +c.lng, 4000, 60).then(list => {
    const base = t => t.toLowerCase().replace(/,.*$/, '').replace(/\s*\(.*\)$/, '').trim();
    const planned = new Set(stops.map(s => base(s.name || '')));
    const rows = list.filter(x => !planned.has(base(x.title)) && base(x.title) !== base(town || '') && !/district|tehsil|railway station|constituency|village$|\(lok sabha|^(city|town|village) in|festival|\bmela\b|election|university|school|college|hospital|princely state| state$/i.test(`${x.title} ${x.desc}`) && !/^(a |the )?(city|town|village|municipality|census town|district|capital)\b/i.test(x.desc || ''))
      .map(x => ({ ...x, km: kmBetween(c, x) })).sort((a, b) => (b.length / (1 + b.km)) - (a.length / (1 + a.km))).slice(0, 6);
    const box = $('#lv-do'); if (!box) return;
    const ds = document.querySelector('[data-pansub="do"]'); if (ds) ds.textContent = rows.length ? `${rows.length} close by` : 'Tours and ideas';
    box.innerHTML = rows.length ? `<div class="lv-sights">${rows.map(x => `<div class="lv-sightw"><a class="lv-sight" href="https://www.google.com/maps/dir/?api=1&destination=${x.lat.toFixed(6)},${x.lng.toFixed(6)}&hl=en" target="_blank" rel="noopener">${x.photo ? `<img src="${esc(x.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="noimg"></span>'}<span><b>${esc(x.title)}</b><span class="small mute">${esc(x.km.toFixed(1))} km${x.desc ? ` · ${esc(x.desc.slice(0, 60))}` : ''}</span></span></a>${heart({ id: 'wp:' + x.title, name: x.title.replace(/,.*$/, ''), lat: x.lat, lng: x.lng, town, url: x.url, photo: x.photo, kind: x.desc })}</div>`).join('')}</div>` : '<p class="small mute">Nothing well known within 4 km. Try the activity sites below.</p>';
  }).catch(() => { const box = $('#lv-do'); if (box) box.innerHTML = '<p class="small mute">Nearby sights did not load. The activity sites below still work.</p>'; });
}

async function food(c, stops, town, prof) {
  const box = $('#lv-food'); if (!box) return;
  const want = wantOf(prof), diet = want.diet || prof.diet || 'any';
  try {
    const { rows } = await findFood(c, town || 'here', 2);
    const pick = filterFood(rows, { km: 1.5, sort: 'best', diet, want, veg: vegFor(diet) }, [{ lat: c.lat, lng: c.lng, name: '' }]).filter(x => x.open !== false).slice(0, 5);
    const q = encodeURIComponent((want.summary.length ? want.text || want.summary.join(' ') : 'restaurants'));
    if (!$('#lv-food')) return;
    const fs = document.querySelector('[data-pansub="food"]'); if (fs) fs.textContent = pick.length ? `${pick.length} place${pick.length > 1 ? 's' : ''} fit you` : 'Search nearby';
    box.innerHTML = (pick.length ? `<ul class="lv-food-list">${pick.map(x => `<li><a href="${esc(x.url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${x.name} ${town}`)}&hl=en`)}" target="_blank" rel="noopener"><b>${esc(x.name)}</b></a> <span class="small mute">${esc([x.kind, ...x.cuisine.slice(0, 2)].join(', '))} · ${x.km < 0.05 ? 'right here' : `${x.km.toFixed(1)} km`}${x.open === true ? ' · open now' : ''}${x.rating ? ` · ${x.rating} on Google` : ''}</span>${x.fitWhy?.length ? `<br><span class="small fitline">Fits: ${esc(x.fitWhy.join(', '))}</span>` : x.veg === 'only' ? '<br><span class="small">Pure veg</span>' : ''} <a class="small" href="https://www.google.com/maps/dir/?api=1&destination=${x.lat.toFixed(6)},${x.lng.toFixed(6)}&travelmode=walking&hl=en" target="_blank" rel="noopener">Walk there</a></li>`).join('')}</ul>` : '<p class="small mute">No mapped places match within 1.5 km.</p>')
      + `<p class="lv-links"><a class="ghost sm" href="https://www.google.com/maps/search/${q}/@${(+c.lat).toFixed(5)},${(+c.lng).toFixed(5)},15z?hl=en" target="_blank" rel="noopener">Search this on Google Maps</a><a class="ghost sm" href="#/eat?at=${encodeURIComponent(`Here|${(+c.lat).toFixed(5)}|${(+c.lng).toFixed(5)}||`)}&open=1">More food</a></p>`;
  } catch {
    if ($('#lv-food')) box.innerHTML = `<p class="small mute">Restaurant maps are busy.</p><p class="lv-links"><a class="ghost sm" href="https://www.google.com/maps/search/restaurants/@${(+c.lat).toFixed(5)},${(+c.lng).toFixed(5)},15z?hl=en" target="_blank" rel="noopener">Restaurants on Google Maps</a></p>`;
  }
}

// A line in the trip journal: how the day was, in stars and words. It goes into the PDF too.
function journal(trip, date) {
  if (!trip) return '';
  const j = trip.journal?.[date] || {};
  return `<div class="lv-journal"><p class="lv-label">How was today?</p><div class="stars" role="group" aria-label="Rate today">${[1, 2, 3, 4, 5].map(n => `<button type="button" data-star="${n}" class="${(j.stars || 0) >= n ? 'on' : ''}" aria-label="${n} star${n > 1 ? 's' : ''}" aria-pressed="${(j.stars || 0) >= n}">★</button>`).join('')}</div>
    <label class="f"><span class="sr">A line about today</span><textarea id="lv-jn" rows="2" maxlength="600" placeholder="The best moment, what to tell friends, what you would skip">${esc(j.note || '')}</textarea></label></div>`;
}

export const liveOn = () => !!S.settings().live?.on;
