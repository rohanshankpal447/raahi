// Restaurant search: asks your diet first, then finds live places around a town or around one day's
// stops of your trip (planned or pasted), with filters for cuisine, vegetarian, price, open now,
// rating and distance from the day's stops, Claude's picks, and one tap to make a place that day's
// lunch or dinner (it then shows in the plan and on the trip map).
import * as S from '../store.js';
import { esc, $, $$, fmtDay, toast, whyChip, fresh, sheet } from '../ui.js';
import { icon } from '../icons.js';
import { attach, resolve } from '../live/ac.js';
import { fromParam, toParam } from '../live/geo.js';
import { tripPack } from '../live/trip.js';
import { buildPlan } from '../engine.js';
import { dayStops, applyEats } from '../tripgeo.js';
import { addStop } from '../custom.js';
import { findFood, filterFood } from '../live/food.js';
import { aiOn, claude, profileFor } from '../live/ai.js';
import { mapsSearch, googleKey, list as clist } from '../connectors.js';
import { THEMES, parseCrave, craveQuery } from '../crave.js';
import { micButton, bindMics } from '../voice.js';

const PRICE = ['', '₹', '₹₹', '₹₹₹', '₹₹₹₹'];
export const DIETS = [['any', 'Anything'], ['nonveg', 'Non-veg first'], ['halal', 'Halal'], ['vegetarian', 'Vegetarian'], ['eggetarian', 'Veg, eggs fine'], ['jain', 'Jain'], ['vegan', 'Vegan']];
// What this traveller wants right now: diet, favourite cuisines and the craving typed in their own words.
// One line for the taste button: diet, cuisines and what to avoid.
const tasteLine = p => [(DIETS.find(([v]) => v === (p.diet || 'any')) || [, 'Anything'])[1], (p.themes || []).length ? `${p.themes.length} cuisine${p.themes.length > 1 ? 's' : ''}` : '', p.avoid ? 'with allergies' : ''].filter(Boolean).join(', ');
export const wantOf = p => parseCrave(p.crave || '', { diet: p.diet, themes: p.themes || [] });
let current = null;
// Which places a diet allows: pure vegetarian kitchens for vegetarian, Jain and vegan; veg options for eggetarian.
export const vegFor = diet => (['vegetarian', 'jain', 'vegan'].includes(diet) ? 'only' : diet === 'eggetarian' ? 'yes' : '');

// The stops of one day of a trip, planned by Raahi or pasted in.
async function dayContext(trip, day) {
  if (trip.custom) {
    const days = trip.custom.days;
    const di = Math.min(days.length - 1, Math.max(0, +day || 0)), d = days[di];
    const stops = d.stops.filter(s => s.lat != null).map(s => ({ ...s }));
    const center = stops.length ? { lat: stops.reduce((s, x) => s + x.lat, 0) / stops.length, lng: stops.reduce((s, x) => s + x.lng, 0) / stops.length } : d.lat != null ? { lat: d.lat, lng: d.lng } : null;
    if (!center) return null;
    return { trip, di, date: d.date, town: d.town || trip.title, center, stops, days: days.map((x, i) => ({ i, date: x.date, label: x.town })) };
  }
  if (!trip.nights?.length) return null;
  const pack = await tripPack(trip);
  const plan = applyEats(buildPlan(pack, trip, S.active()), trip);
  const di = Math.min(plan.days.length - 1, Math.max(0, +day || 0)), d = plan.days[di];
  const stops = dayStops(d, pack).filter(s => s.kind !== 'travel');
  const town = pack.towns.find(t => t.id === d.to) || pack.towns[0];
  const center = stops.length ? { lat: stops.reduce((s, x) => s + x.lat, 0) / stops.length, lng: stops.reduce((s, x) => s + x.lng, 0) / stops.length } : { lat: town.lat, lng: town.lng };
  return { trip, di, date: d.date, town: town.name, center, stops, days: plan.days.map((x, i) => ({ i, date: x.date, label: pack.towns.find(t => t.id === x.to)?.name })) };
}

export async function render(el, r) {
  const q = r.query;
  const prof = S.active();
  let ctx = null;
  if (q.trip) {
    const trip = S.getTrip(q.trip);
    if (trip) {
      el.innerHTML = '<section class="band"><div class="wrap"><div class="card loading"><p>Loading the day\'s stops.</p></div></div></section>';
      try { ctx = await dayContext(trip, q.day); } catch (e) { toast(e.message || 'Could not load the trip'); }
    }
  } else if (q.at) {
    const p = fromParam(q.at);
    if (p) ctx = { town: p.name, center: { lat: +p.lat, lng: +p.lng }, stops: [{ lat: +p.lat, lng: +p.lng, name: `${p.name} centre` }] };
  }
  el = fresh(el);
  const trips = S.trips().filter(t => t.nights?.length || t.custom);
  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <h1>Eat</h1>
    <p class="mute">Food near each day of your trip, fitted to your taste. Pick one and it becomes that day's lunch or dinner.</p>
    <div class="card grid" style="margin-top:12px">
      <label class="f craving">What are you in the mood for? ${whyChip(['Type it the way you would say it: "spicy laal maas with a lake view", "cheap rooftop beer and momos", "quiet cafe with good coffee to work".', 'Raahi reads the diet, dishes, cuisine, kind of place and mood from it, ranks the live list by fit, and builds the live searches from it.', 'Saved to your travel style; live travel mode uses it too.'])}
        <span class="withmic"><input id="crave" maxlength="160" placeholder="Spicy laal maas with a lake view" value="${esc(prof.crave || '')}" autocomplete="off">${micButton('crave', 'Say what you feel like eating')}</span></label>
      <div class="readas small" id="readas" aria-live="polite"></div>
      <div class="eat-bar"><button type="button" class="sortbtn" id="taste-btn">${icon('food')}<span id="taste-t">${esc(tasteLine(prof))}</span></button></div>
      <div id="taste-hold" hidden><div class="taste-pan">
      <div class="row" style="align-items:flex-end">
        <label class="f">Your diet<select id="diet">${DIETS.map(([v, l]) => `<option value="${v}" ${v === (prof.diet || 'any') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      </div>
      <div><span class="small" style="font-weight:700">Cuisines you love</span> <span class="small mute">Tap any. They rise to the top.</span>
        <div class="themes" id="themes">${THEMES.map(([id, label]) => `<button type="button" class="seg-b${(prof.themes || []).includes(id) ? ' on' : ''}" aria-pressed="${(prof.themes || []).includes(id)}" data-theme="${id}">${esc(label)}</button>`).join('')}</div></div>
      <div class="row" style="align-items:flex-end">
        <label class="f" style="flex:1 1 220px">Avoid or allergic to (optional)<input id="avoid" maxlength="120" placeholder="Peanuts, very spicy food, onion and garlic" value="${esc(prof.avoid || '')}"></label>
        <span class="small mute">${whyChip(['Saved to your travel style, so plans and picks use it everywhere.', 'Non-veg first puts places known for meat and fish dishes up and pure veg kitchens down. Halal uses the halal tag on the map.', 'Vegetarian, Jain and vegan show pure vegetarian kitchens first; eggs fine also shows places with veg options.', 'Allergies go to Claude\'s picks. Always tell the restaurant too.'])}</span>
      </div>
      </div></div>
      <form class="row" id="eat-f" style="align-items:flex-end">
        <label class="f" style="flex:1 1 240px">Near<input id="eat-where" placeholder="Any town, area or landmark" value="${esc(ctx && !ctx.trip ? ctx.town : '')}"></label>
        <button class="btn" type="submit">Find food</button>
        <button class="ghost" type="button" id="nearme">Near me now</button>
      </form>
      ${trips.length ? `<p class="small">Or near a day of your trip: ${trips.slice(0, 5).map(t => `<a href="#/eat?trip=${esc(t.id)}&day=0" class="${ctx?.trip?.id === t.id ? 'on' : ''}">${esc(t.title)}</a>`).join(' · ')}</p>` : ''}
    </div>
  </div></section>
  <section class="band"><div class="wrap" id="eat-body">${ctx ? '' : '<p class="mute">Search a place, or open a day of your trip, to see food around it.</p>'}</div></section>`;

  const saveDiet = () => { const p = S.active(); p.diet = $('#diet').value; p.dietSet = true; p.avoid = $('#avoid').value.trim(); p.crave = $('#crave').value.trim(); p.themes = $$('#themes [data-theme].on').map(b => b.dataset.theme); S.upsertProfile(p); return p; };
  const readAs = () => {
    const w = wantOf(S.active());
    $('#readas', el).innerHTML = w.summary.length ? `Raahi reads this as: ${w.summary.map(x => `<span class="chip">${esc(x)}</span>`).join(' ')}` : '';
    if (current) { current.f.want = w; if (w.diet && w.diet !== current.f.diet) { current.f.diet = w.diet; current.f.veg = vegFor(w.diet); } current.paint(); }
  };
  readAs();
  bindMics(el);
  $('#diet', el).addEventListener('change', () => { saveDiet(); if (ctx) results($('#eat-body', el), ctx, S.active(), q); readAs(); toast('Diet saved to your travel style'); });
  $('#avoid', el).addEventListener('change', saveDiet);
  let ct = 0;
  $('#crave', el).addEventListener('input', () => { clearTimeout(ct); ct = setTimeout(() => { saveDiet(); readAs(); }, 350); });
  $('#themes', el).addEventListener('click', e => { const b = e.target.closest('[data-theme]'); if (!b) return; const on = !b.classList.contains('on'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); saveDiet(); readAs(); });
  $('#taste-btn', el).addEventListener('click', async () => {
    const pan = $('.taste-pan', el), hold = $('#taste-hold', el);
    await sheet({ title: 'Your taste', sub: 'Saved to your travel style, so plans and picks use it everywhere.', html: '<div class="t-slot"></div>', onOpen: sh => sh.querySelector('.t-slot').append(pan) });
    hold.append(pan); saveDiet(); $('#taste-t', el).textContent = tasteLine(S.active());
  });
  attach($('#eat-where', el), null);
  $('#eat-f', el).addEventListener('submit', async e => {
    e.preventDefault();
    try { const p = await resolve($('#eat-where', el)); if (!p) { toast('Pick a place'); return; } location.hash = `#/eat?at=${encodeURIComponent(toParam(p))}`; }
    catch (err) { toast(`${err.message || 'Place search is busy'}. Try again in a minute.`); }
  });
  $('#nearme', el).addEventListener('click', e => {
    if (!navigator.geolocation) { toast('This browser cannot share your location'); return; }
    e.target.disabled = true; e.target.textContent = 'Finding you';
    navigator.geolocation.getCurrentPosition(
      pos => { location.hash = `#/eat?at=${encodeURIComponent(toParam({ name: 'Where you are', lat: +pos.coords.latitude.toFixed(5), lng: +pos.coords.longitude.toFixed(5) }))}&open=1`; },
      () => { e.target.disabled = false; e.target.textContent = 'Near me now'; toast('Location is off. Type a place instead.'); },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
  });
  if (ctx) results($('#eat-body', el), ctx, prof, q);
}

async function results(box, ctx, prof, q) {
  box = fresh(box);
  const dayBar = ctx.trip ? `<div class="daytabs">${ctx.days.map(d => `<a class="${d.i === ctx.di ? 'on' : ''}" href="#/eat?trip=${esc(ctx.trip.id)}&day=${d.i}"><b>Day ${d.i + 1}</b><span class="small mute">${esc(d.date ? fmtDay(d.date) : d.label || '')}</span></a>`).join('')}</div>` : '';
  const named = ctx.stops.filter(s => s.kind !== 'stay').map(s => s.name);
  const head = `${dayBar}<h2>Food near ${ctx.trip ? `Day ${ctx.di + 1}${ctx.town ? ` in ${esc(ctx.town)}` : ''}` : esc(ctx.town)}</h2>
    ${ctx.trip ? `<p class="small mute">Your stops that day: ${esc(named.join(', ') || ctx.town)}. Distances are from the nearest stop, so lunch fits between sights. <a href="#/map/${esc(ctx.trip.id)}?day=${ctx.di}">See the day on the map</a></p>` : ''}`;
  box.innerHTML = `${head}<div class="card loading"><p>Finding restaurants on the map.</p></div>`;
  let data;
  try { data = await findFood(ctx.center, ctx.town, 3); }
  catch (e) { box.innerHTML = `${head}<p>${esc(e.message || 'Restaurant search is busy')}. <button class="ghost sm" id="eat-retry" type="button">Try again</button></p>`; $('#eat-retry').addEventListener('click', () => results(box, ctx, prof, q)); return; }
  const cuisines = [...new Set(data.rows.flatMap(r => r.cuisine))].sort();
  const want = wantOf(prof);
  const diet = want.diet || prof.diet || 'any';
  const f = { cuisine: '', veg: vegFor(diet), price: 0, open: q.open === '1' || (want.vibes || []).includes('late'), rating: 0, km: ctx.trip ? 2 : q.open === '1' ? 1.5 : 3, sort: 'best', diet, want };
  let picks = null;
  const ai = await aiOn();

  box.innerHTML = `${head.replace('</h2>', ` ${whyChip(['Places, cuisine, vegetarian and hours tags come from OpenStreetMap, where locals map them; many small places have no tags yet.', data.google ? 'Ratings, review counts and price levels come from Google.' : 'Add a Google Maps key in Connectors for ratings, prices and better hours.', ...data.notes])}</h2>`)}
    <div class="eat-bar"><button type="button" class="sortbtn" id="ff-btn">${icon('more')}<span id="ff-t">Filters</span></button>${ai ? `<button type="button" class="sortbtn ai" id="ai-go">${icon('spark')}<span>Let the AI pick three</span></button>` : ''}</div>
    <div id="ff-hold" hidden><div class="filt ff-pan">
      <label class="f">Cuisine<select id="fc"><option value="">Any</option>${cuisines.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
      <label class="f">Vegetarian<select id="fv"><option value="">Any</option><option value="yes" ${f.veg === 'yes' ? 'selected' : ''}>Veg options</option><option value="only" ${f.veg === 'only' ? 'selected' : ''}>Pure veg only</option></select></label>
      <label class="f">Price<select id="fp" ${data.google ? '' : 'disabled title="Needs a Google key"'}><option value="0">Any</option><option value="1">₹ only</option><option value="2">Up to ₹₹</option><option value="3">Up to ₹₹₹</option></select></label>
      <label class="f">Rating<select id="fr" ${data.google ? '' : 'disabled title="Needs a Google key"'}><option value="0">Any</option><option value="4">4.0 and up</option><option value="4.4">4.4 and up</option></select></label>
      <label class="f">Within<select id="fk"><option value="0.5">0.5 km</option><option value="1">1 km</option><option value="1.5" ${f.km === 1.5 ? 'selected' : ''}>1.5 km</option><option value="2" ${f.km === 2 ? 'selected' : ''}>2 km</option><option value="3" ${f.km === 3 ? 'selected' : ''}>3 km</option></select></label>
      <label class="f">Sort<select id="fs"><option value="best">Best for you</option><option value="near">Nearest</option>${data.google ? '<option value="rating">Top rated</option>' : ''}</select></label>
      <label class="setrow swrow"><span>Open now</span><span class="switch sm"><input type="checkbox" id="fo" ${f.open ? 'checked' : ''}><span class="track" aria-hidden="true"></span></span></label>
    </div></div>
    ${ai ? `<input type="hidden" id="ai-wish" value=""><div id="ai-out"></div>` : ''}
    <p class="small mute" id="cnt"></p>
    <div class="pgrid eatgrid" id="eat-list"></div>
    <div class="card livesearch" style="margin-top:14px"><b>Search live for exactly this</b> <span class="small mute">Google Maps has current ratings, photos and hours; TripAdvisor has traveller reviews.</span>
      <p class="row" style="gap:8px;margin:8px 0 0" id="crave-links"></p>
      <p class="small mute" style="margin:8px 0 0">More: ${['best restaurants', 'local food', 'street food', 'cafes', ...(vegFor(diet) ? ['pure vegetarian restaurants'] : []), ...(diet === 'nonveg' ? ['non veg restaurants', 'kebabs and biryani'] : []), ...(diet === 'halal' ? ['halal restaurants'] : []), ...(diet === 'jain' ? ['jain food'] : []), ...(diet === 'vegan' ? ['vegan restaurants'] : [])].map(s => `<a href="${esc(mapsSearch(`${s} near ${ctx.town}`))}" target="_blank" rel="noopener">${esc(s)}</a>`).join(' · ')}</p></div>`;

  const list = () => filterFood(data.rows, f, ctx.stops);
  const card = (x, why) => `<article class="pcard ${why ? 'pick' : ''}">${x.photo ? `<img src="${esc(x.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<div class="pc-b">
      <h3><a href="${esc(x.url || mapsSearch(`${x.name} ${ctx.town}`))}" target="_blank" rel="noopener">${esc(x.name)}</a></h3>
      ${why ? `<p class="small"><b>Claude:</b> ${esc(why)}</p>` : ''}
      ${x.fitWhy?.length ? `<p class="small fitline">Fits what you asked: ${esc(x.fitWhy.join(', '))}</p>` : ''}
      <p class="small pc-tags">${[x.veg === 'only' ? '<span class="veg-dot"></span>Pure veg' : x.veg === 'yes' ? 'Veg options' : '', x.jain ? 'Jain food' : '', x.vegan ? 'Vegan options' : '', x.open === true ? '<b class="open">Open now</b>' : x.open === false ? 'Closed now' : '', ...[x.kind, ...x.cuisine].slice(0, 2).map(c => esc(c))].filter(Boolean).join(' · ')}</p>
      <p class="small mute">${x.rating ? `${esc(x.rating)} on Google (${esc((x.reviews || 0).toLocaleString('en-IN'))}) · ` : ''}${x.price ? `${PRICE[x.price]} · ` : ''}${x.km < 0.05 ? 'right there' : `${x.km.toFixed(1)} km`}${x.near ? ` from ${esc(x.near)}` : ''}</p>
      ${x.hoursText && x.open == null ? `<p class="small mute">Hours: ${esc(x.hoursText.slice(0, 80))}</p>` : ''}
      ${ctx.trip ? `<div class="row" style="gap:6px"><button class="ghost sm" type="button" data-eat="${esc(x.id)}" data-meal="lunch">Lunch on Day ${ctx.di + 1}</button><button class="ghost sm" type="button" data-eat="${esc(x.id)}" data-meal="dinner">Dinner on Day ${ctx.di + 1}</button></div>` : ''}
    </div></article>`;
  const paint = () => {
    const rows = list();
    const cq = craveQuery(f.want, ctx.town);
    $('#crave-links').innerHTML = `<a class="ghost sm" href="${esc(mapsSearch(cq))}" target="_blank" rel="noopener">Google Maps: ${esc(cq.replace(/ near .*$/, ''))}</a>${clist('food', 'link').filter(p => p.id !== 'gmfood' && (p.id !== 'happycow' || ['vegetarian', 'eggetarian', 'jain', 'vegan'].includes(f.diet))).map(p => `<a class="ghost sm" href="${esc(p.url({ town: ctx.town, query: cq.replace(/ near /, ' ') }))}" target="_blank" rel="noopener">${esc(p.name)}</a>`).join('')}`;
    $('#cnt').innerHTML = `${rows.length} of ${data.rows.length} places match${f.veg === 'only' ? ' (pure vegetarian)' : ''}${f.veg === 'only' && rows.length < 6 && data.rows.length > rows.length ? '. Few places are tagged pure veg on the map. <button class="linkish small" id="vegwide" type="button">Show all places, veg ones first</button>' : ''}`;
    $('#vegwide')?.addEventListener('click', () => { const sel = $('#fv'); sel.value = ''; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    const top = picks ? picks.map(p => [rows.find(x => x.id === p.id) || filterFood(data.rows.filter(x => x.id === p.id), {}, ctx.stops)[0], p.why]).filter(([x]) => x) : [];
    const shown = new Set(top.map(([x]) => x.id));
    $('#eat-list').innerHTML = (top.map(([x, w]) => card(x, w)).join('') + rows.filter(x => !shown.has(x.id)).slice(0, 60).map(x => card(x)).join('')) || `<p class="mute">Nothing matches these filters. ${f.veg ? 'Many pure vegetarian places are not tagged on the map yet: try Veg options, a wider distance, or the live searches below.' : 'Widen the distance or clear a filter.'}</p>`;
  };
  const bind = (id, key, conv = v => v) => $(id).addEventListener('change', e => { f[key] = e.target.type === 'checkbox' ? e.target.checked : conv(e.target.value); paint(); });
  current = { f, paint };
  bind('#fc', 'cuisine'); bind('#fv', 'veg'); bind('#fp', 'price', Number); bind('#fr', 'rating', Number); bind('#fk', 'km', Number); bind('#fs', 'sort'); bind('#fo', 'open');
  // The filters live in a sheet; the button says which are set.
  const ffLine = () => ['Within ' + f.km + ' km', f.cuisine, f.veg === 'only' ? 'pure veg' : f.veg === 'yes' ? 'veg options' : '', f.price ? '₹'.repeat(f.price) : '', f.rating ? `${f.rating}+` : '', f.open ? 'open now' : '', f.sort === 'near' ? 'nearest first' : f.sort === 'rating' ? 'top rated' : ''].filter(Boolean).join(', ');
  $('#ff-t').textContent = ffLine();
  $('#ff-btn').addEventListener('click', async () => {
    const pan = $('.ff-pan'), hold = $('#ff-hold');
    await sheet({ title: 'Filters', html: '<div class="t-slot"></div>', onOpen: sh => sh.querySelector('.t-slot').append(pan) });
    hold.append(pan); $('#ff-t').textContent = ffLine();
  });
  paint();

  $('#ai-go')?.addEventListener('click', async e => {
    const b = e.currentTarget, lab = b.querySelector('span') || b; b.disabled = true; lab.textContent = 'Asking the AI';
    try {
      const p = S.active();
      const pool = list().length >= 5 ? list() : filterFood(data.rows, { km: f.km }, ctx.stops);
      const cands = pool.slice(0, 40).map(x => ({ id: x.id, name: x.name, cuisine: x.cuisine, veg: x.veg, rating: x.rating, price: x.price, km: x.km }));
      const wish = [$('#ai-wish').value.trim(), p.crave ? `In the mood for: ${p.crave}` : '', p.avoid ? `Avoid: ${p.avoid}` : ''].filter(Boolean).join('. ');
      const j = await claude('eats', { town: ctx.town, meal: q.meal || 'any', profile: profileFor(p), stops: named, candidates: cands, ask: wish });
      picks = j.result.picks;
      $('#ai-out').innerHTML = `<p class="small">${esc(j.result.note)} <span class="mute">(${j.cached ? 'saved answer' : j.free ? 'Raahi AI' : `cost about $${(j.usage?.usd || 0).toFixed(4)}`})</span></p>`;
      paint();
    } catch (err) { toast(err.message); }
    b.disabled = false; lab.textContent = 'Pick again';
  });

  box.addEventListener('click', e => {
    const b = e.target.closest('[data-eat]'); if (!b || !ctx.trip) return;
    const x = data.rows.find(r => r.id === b.dataset.eat); if (!x) return;
    const meal = b.dataset.meal, trip = ctx.trip;
    const why = picks?.find(p => p.id === x.id)?.why || '';
    if (trip.custom) {
      const day = trip.custom.days[ctx.di];
      day.stops = day.stops.filter(s => !(s.kind === 'meal' && s.note === meal && s.fromEat));
      addStop(trip, ctx.di, { name: x.name, lat: x.lat, lng: x.lng, kind: 'meal', time: meal === 'dinner' ? 20 * 60 : 13 * 60, note: meal, url: x.url || '', fromEat: true });
    } else {
      trip.eats = (trip.eats || []).filter(e2 => !(e2.date === ctx.date && e2.meal === meal));
      trip.eats.push({ id: x.id, name: x.name, lat: x.lat, lng: x.lng, cuisine: x.cuisine, url: x.url || '', date: ctx.date, meal, why });
    }
    S.saveTrip(trip);
    toast(`${x.name} is ${meal} on Day ${ctx.di + 1}. See it on the trip map.`);
    b.textContent = 'Added'; b.disabled = true;
  });
}
