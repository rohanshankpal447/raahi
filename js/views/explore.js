// Tripadvisor-style destination page, built live: sights, things to do, food, stays, map, getting there.
import * as S from '../store.js';
import { needLeaflet } from '../lazy.js';
import { esc, $, $$, toast, whyChip, addDays, today, fresh, sheet, fmtDay } from '../ui.js';
import { buildTown, slug } from '../live/build.js';
import { tripPack } from '../live/trip.js';
import { fromParam, toParam, searchPlaces } from '../live/geo.js';
import * as C from '../connectors.js';
import { viatorSearch } from '../live/partners.js';
import { go } from '../app.js';
import { addBase } from '../mapbase.js';
import { icon, catIcon } from '../icons.js';
import { heart, bindHearts } from '../saved.js';
import { bookingNeed, LEVELS } from '../booking.js';

const TABS = [['see', 'Top sights', 'spark'], ['do', 'Things to do', 'ticket'], ['eat', 'Food', 'food'], ['map', 'Map', 'pin'], ['go', 'Getting there', 'route']];
const CATS = ['heritage', 'nature', 'wildlife', 'spiritual', 'art', 'photography', 'adventure', 'shopping', 'food'];
let map = null;

export async function render(el, r) {
  await needLeaflet().catch(() => {});
  el = fresh(el);
  const q = r.query;
  el.innerHTML = `<section class="band"><div class="wrap"><div class="card loading"><p id="ld">Gathering live places, hours and photos.</p></div></div></section>`;
  let parts;
  try {
    if (q.trip) {
      const trip = S.getTrip(q.trip); if (!trip) throw new Error('Trip not found');
      const pack = await tripPack(trip, m => { const x = $('#ld'); if (x) x.textContent = m; });
      parts = pack.towns.map(t => ({ town: t, places: pack.places.filter(p => p.town === t.id), wv: pack.links?.find(l => l.label.endsWith(t.name))?.url, notes: [] }));
    } else {
      // ?p= is a picked place; ?q= is a typed name (shared links, bookmarks), looked up here.
      const p = fromParam(q.p) || (q.q ? (await searchPlaces(q.q, 1).catch(() => []))[0] : null);
      if (!p) { location.replace('#/?tab=explore'); return; }
      parts = [await buildTown(p, m => { const x = $('#ld'); if (x) x.textContent = m; })];
    }
    // Nothing came back and the sources did not answer: that is a connection problem, not an empty town.
    if (parts.every(x => !x.places.length) && (navigator.onLine === false || parts.some(x => (x.notes || []).some(n => /did not answer|busy/i.test(n))))) throw new Error(navigator.onLine === false ? 'You are offline. Places you have opened before still work; this one needs a connection.' : 'Wikipedia, Wikivoyage and OpenStreetMap did not answer. Try again in a minute.');
  } catch (e) {
    el.innerHTML = `<section class="band"><div class="wrap"><h2>Could not load live data</h2><p>${esc(e.message || e)}</p><button class="btn" id="retry" type="button">Try again</button></div></section>`;
    $('#retry').addEventListener('click', () => render(el, r)); return;
  }
  const ti = Math.min(+(q.town || 0), parts.length - 1);
  const part = parts[ti], town = part.town;
  const tab = TABS.some(t => t[0] === q.tab) ? q.tab : 'see';
  const prof = S.active();
  // The hero shows the second-best photo, so it does not repeat the first card right below it.
  const withPhoto = part.places.filter(p => p.photo && p.kind !== 'meal').sort((a, b) => b.score - a.score);
  const hero = withPhoto[1] || withPhoto[0];
  const sights = part.places.filter(p => p.kind !== 'meal');
  const link = (o = {}) => '#/explore?' + new URLSearchParams({ ...(q.trip ? { trip: q.trip } : { p: q.p }), town: ti, tab, ...o });

  el.innerHTML = `
  <section class="xhero" style="${hero ? `--ph:url('${esc(hero.photo)}')` : ''}"><div class="wrap">
    <h1>${esc(town.name)}</h1>
    <p>${esc(town.region || '')} · ${sights.length} places</p>
    ${parts.length > 1 ? `<div class="row">${parts.map((p, i) => `<a class="chip ${i === ti ? 'acc' : ''}" href="${esc(link({ town: i }))}">${esc(p.town.name)}</a>`).join('')}</div>` : ''}
    <div class="row" style="margin-top:12px">
      ${q.trip ? `<a class="btn" href="#/trip/${esc(q.trip)}">Back to the plan</a>` : `<button class="btn" id="plan" type="button">Plan a trip here</button>`}
      <button class="icbtn onph" id="xmore" type="button" aria-label="More for ${esc(town.name)}">${icon('more')}</button>
    </div>
  </div></section>
  <section class="band"><div class="wrap">
    <div class="xtabs" role="tablist">${TABS.map(([id, l]) => `<a role="tab" class="tabl ${id === tab ? 'on' : ''}" aria-selected="${id === tab}" href="${esc(link({ tab: id }))}">${l}</a>`).join('')}</div>
    <div id="body"></div>
  </div></section>`;

  $('#xmore')?.addEventListener('click', async () => {
    const v = await sheet({ title: town.name, cols: 1, items: [
      { href: `#/stays?p=${encodeURIComponent(toParam(town))}`, label: 'Stays here', icon: icon('bed') },
      { href: C.mapsSearch(town.q || town.name), label: 'Open in Google Maps', icon: icon('map') },
      ...(part.wv ? [{ href: part.wv, label: 'Wikivoyage guide', icon: icon('compass') }] : [])
    ] });
    if (v && v.startsWith('#')) go(v);
  });
  $('#plan')?.addEventListener('click', () => {
    const s = addDays(today(), 30), id = slug(town.name);
    const trip = { id: S.uid(), title: `${town.name} trip`, created: Date.now(), dests: [{ name: town.name, lat: town.lat, lng: town.lng, region: town.region, type: '', label: town.full }],
      start: { date: s, time: '10:00', town: id, label: '' }, end: { date: addDays(s, 3), time: '18:00', town: id, label: '' }, towns: [id], nights: [], events: [], travellers: 2, pace: prof.pace, profileIds: [prof.id] };
    S.saveTrip(trip); go(`#/trip/${trip.id}/setup`);
  });

  const body = $('#body');
  if (tab === 'see') sightsTab(body, sights, prof, town);
  if (tab === 'do') doTab(body, sights, town);
  if (tab === 'eat') eatTab(body, part.places.filter(p => p.kind === 'meal'), town, prof);
  if (tab === 'map') mapTab(body, part.places, town);
  if (tab === 'go') goTab(body, town, prof);
}

const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
export const fit = (p, prof) => p.score + avg((p.cat || []).map(c => prof.weights[c] ?? 0.5)) * 2 + (p.gem && prof.gems ? 0.7 : 0) + (prof.feedback?.[p.id] === 'like' ? 1 : prof.feedback?.[p.id] === 'skip' ? -3 : 0);

// A card is a photo, a name, one line on why and one line on when; the rest opens in a sheet on tap.
function card(p, prof, town) {
  const hrs = p.sessions ? p.sessions.map(s => s.join(' to ')).join(', ') : p.slots ? p.slots.map(s => s.join(' to ')).join(', ') : p.open ? `${p.open} to ${p.close}` : '';
  const need = bookingNeed(p, addDays(today(), 30));
  const badge = p.prio === 3 ? '<span class="chip acc">Must-see</span>' : p.gem ? '<span class="chip gem">Hidden gem</span>' : need && ['open', 'week'].includes(need.level) ? `<span class="chip bk bk-${need.level}">${esc(LEVELS[need.level].short)}</span>` : '';
  const meta = [p.rating ? `${p.rating}★` : '', `about ${p.dur} h`, p.best ? `best ${p.best}` : ''].filter(Boolean).join(' · ');
  return `<article class="pcard">${heart({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, town: town.name, region: town.region || '', url: p.gUrl || C.mapsSearch(p.q), photo: p.photo, kind: p.cat?.[0] || '' })}
    <button type="button" class="pc-tap" data-pc="${esc(p.id)}" aria-label="${esc(p.name)}">
    ${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer"><div class="noph c-${esc(p.cat?.[0] || 'place')} if-broken" hidden>${icon(catIcon(p.cat?.[0]))}</div>` : `<div class="noph c-${esc(p.cat?.[0] || 'place')}">${icon(catIcon(p.cat?.[0]))}</div>`}
    <span class="pc-b"><span class="pc-t">${esc(p.name)}</span>${badge}
      ${p.blurb ? `<span class="pc-d">${esc(p.blurb)}</span>` : ''}
      <span class="pc-m">${esc(meta)}${hrs ? ` · ${p.slots ? 'drives' : 'open'} ${esc(hrs)}` : ''}</span></span></button></article>`;
}

// Your trips that stay in this town: a place found here can go straight onto one of their days.
function tripsHere(town) {
  const tid = slug(town.name);
  return S.trips().filter(t => !t.custom && (t.towns || []).includes(tid) && t.end?.date >= today());
}
function townDays(t, tid) {
  const out = [];
  const n = (t.nights || []).length;
  for (let i = 0; i <= n; i++) {
    const d = addDays(t.start.date, i);
    if (d > t.end.date) break;
    if ((t.nights || [])[i] === tid || (t.nights || [])[i - 1] === tid || (!n && t.towns[0] === tid)) out.push([i, d]);
  }
  return out;
}
async function openPlace(p, prof, town) {
  const mine = tripsHere(town);
  const v = await sheet({ ...placeSheet(p, prof, town), cols: 1, items: mine.map(t => ({ value: t.id, label: `Add to ${t.title}`, sub: 'Pick the day next', icon: icon('plus') })) });
  const t = v && mine.find(x => x.id === v); if (!t) return;
  const tid = slug(town.name), days = townDays(t, tid);
  const d = days.length === 1 ? days[0][1] : await sheet({ title: `Add ${p.name} to`, cols: 2, items: (days.length ? days : [[0, t.start.date]]).map(([i, date]) => ({ value: date, label: `Day ${i + 1}`, sub: fmtDay(date), icon: icon('calendar') })) });
  if (!d) return;
  t.pins = { ...(t.pins || {}), [p.id]: d };
  t.skip = (t.skip || []).filter(x => x !== p.id);
  S.saveTrip(t);
  toast(`${p.name} added to ${t.title}`, { label: 'Open', fn: () => go(`#/trip/${t.id}`) });
}

function placeSheet(p, prof, town) {
  const tours = C.list('activities', 'link').slice(0, 2);
  const hrs = p.sessions ? p.sessions.map(s => s.join(' to ')).join(', ') : p.slots ? p.slots.map(s => s.join(' to ')).join(', ') : p.open ? `${p.open} to ${p.close}` : '';
  const need = bookingNeed(p, addDays(today(), 30));
  const links = [[p.gUrl || C.mapsSearch(p.q), 'Google Maps'], ...tours.map(t => [t.url({ query: `${p.name} ${town.name}` }), t.name]), ...(p.wiki ? [[p.wiki, 'Wikipedia']] : [])];
  return { title: p.name, sub: [p.cat?.slice(0, 2).join(', '), p.rating ? `${p.rating}★ on Google (${Number(p.reviews || 0).toLocaleString('en-IN')})` : ''].filter(Boolean).join(' · '),
    html: `${p.photo ? `<img class="ps-img" src="${esc(p.photo)}" alt="" referrerpolicy="no-referrer">` : ''}
      ${p.blurb ? `<p>${esc(p.blurb)}</p>` : ''}
      <div class="ps-notes"><p>${hrs ? `${p.slots ? 'Drives' : 'Open'} ${esc(hrs)}${p.hoursGuess ? ' (assumed: check before going)' : ''}. ` : ''}About ${esc(p.dur)} h${p.best ? `, best in the ${esc(p.best)}` : ''}.</p>${need ? `<p>${esc(need.why[0])}</p>` : ''}${p.tip ? `<p>${esc(p.tip)}</p>` : ''}</div>
      ${p.why ? `<p class="small mute">${esc(p.why)}</p>` : ''}
      <div class="ps-links">${links.map(([u, l]) => `<a class="pill" href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join('')}</div>` };
}

function sightsTab(body, sights, prof, town) {
  let cat = 'all', sort = 'fit', gems = false;
  const SORTS = { fit: 'Best for you', rating: 'Google rating', name: 'Name' };
  const present = CATS.filter(c => sights.some(p => p.cat.includes(c)));
  const draw = () => {
    let list = sights.filter(p => (cat === 'all' || p.cat.includes(cat)) && (!gems || p.gem));
    list.sort(sort === 'rating' ? (a, b) => (b.rating || 0) - (a.rating || 0) || b.reviews - a.reviews : sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => fit(b, prof) - fit(a, prof));
    $('#list').innerHTML = list.length ? list.map(p => card(p, prof, town)).join('') : '<p class="mute">Nothing in this filter.</p>';
    $$('.xcat [data-cat]', body).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cat === cat || (b.dataset.cat === 'gems' && gems))));
    $('#f-sort').textContent = SORTS[sort];
  };
  // One line of filters (Airbnb's category bar) and one sort button, instead of three rows of controls.
  body.innerHTML = `<div class="xbar"><div class="xcat">${[['all', 'Everything'], ...present.map(c => [c, c[0].toUpperCase() + c.slice(1)]), ...(sights.some(p => p.gem) ? [['gems', 'Hidden gems']] : [])].map(([v, l]) => `<button type="button" data-cat="${v}">${esc(l)}</button>`).join('')}</div>
    <button type="button" class="sortbtn" id="f-sort-b"><span class="mute">Sort</span> <b id="f-sort">Best for you</b></button></div>
  <div class="pgrid" id="list"></div>
  ${sights.length ? '' : '<p class="mute">No sights found nearby. Try a larger town nearby, or add a Google key in Settings for wider coverage.</p>'}`;
  $$('.xcat [data-cat]', body).forEach(b => b.addEventListener('click', () => { if (b.dataset.cat === 'gems') gems = !gems; else cat = b.dataset.cat; draw(); }));
  $('#f-sort-b').addEventListener('click', async () => { const v = await sheet({ title: 'Sort by', cols: 1, items: Object.entries(SORTS).map(([value, label]) => ({ value, label, on: value === sort })) }); if (v) { sort = v; draw(); } });
  bindHearts(body, on => toast(on ? 'Saved. Find it under Saved places.' : 'Removed from saved places'));
  body.addEventListener('click', e => {
    const c = e.target.closest('[data-pc]'); if (!c) return;
    const p = sights.find(x => x.id === c.dataset.pc); if (p) openPlace(p, prof, town);
  });
  draw();
}

async function doTab(body, sights, town) {
  const provs = C.list('activities', 'link');
  const act = sights.filter(p => p.cat.some(c => ['adventure', 'wildlife'].includes(c)) || p.kind === 'safari');
  const ids = C.cfg().ids;
  body.innerHTML = `
    <h2>Tours, tickets and experiences</h2>
    <p class="mute">Searches open on each site with ${esc(town.name)} filled in, in the order you set in <a href="#/settings">Settings</a>.</p>
    <div class="grid g4">${provs.map(pv => `<a class="card prov" href="${esc(pv.url({ query: town.name }))}" target="_blank" rel="noopener"><h3>${esc(pv.name)}</h3><p class="small mute">Things to do in ${esc(town.name)}</p></a>`).join('')}</div>
    <div id="viator"></div>
    ${ids.gyg ? `<div style="margin-top:18px" data-gyg-widget="activities" data-gyg-partner-id="${esc(ids.gyg)}" data-gyg-q="${esc(town.name)}" data-gyg-number-of-items="6" data-gyg-locale-code="en-IN" data-gyg-currency="${esc(C.cfg().currency)}"></div>` : ''}
    ${act.length ? `<h2 style="margin-top:22px">Active and wild near ${esc(town.name)}</h2><ul class="clean">${act.map(p => `<li><a href="${esc(p.gUrl || C.mapsSearch(p.q))}" target="_blank" rel="noopener">${esc(p.name)}</a> ${whyChip([p.why])}</li>`).join('')}</ul>` : ''}`;
  if (ids.gyg && !document.querySelector('script[data-gyg]')) { const s = document.createElement('script'); s.src = 'https://widget.getyourguide.com/dist/pa.umd.production.min.js'; s.async = true; s.dataset.gyg = '1'; s.setAttribute('data-gyg-partner-id', ids.gyg); document.body.append(s); }
  if (C.cfg().keys.viator && C.isOn('activities', 'viatorlive')) {
    $('#viator').innerHTML = '<p class="small mute">Loading Viator tours.</p>';
    try {
      const tours = await viatorSearch(town.name);
      $('#viator').innerHTML = tours.length ? `<h2 style="margin-top:22px">Viator tours</h2><div class="pgrid">${tours.map(t => `<article class="pcard">${t.photo ? `<img src="${esc(t.photo)}" alt="" loading="lazy">` : ''}<div class="pc-b"><h3><a href="${esc(t.url)}" target="_blank" rel="noopener">${esc(t.title)}</a></h3><p class="small">${t.price ? `From <b>${esc(t.price)}</b> · ` : ''}${t.rating ? `${esc(t.rating.toFixed(1))} from ${esc(t.reviews)} reviews · ` : ''}${esc(t.duration || '')}</p></div></article>`).join('')}</div>` : '<p class="small mute">Viator returned no tours here.</p>';
    } catch (e) { $('#viator').innerHTML = `<p class="small mute">Viator tours did not load: ${esc(e.message)}</p>`; }
  }
}

function eatTab(body, meals, town, prof) {
  const veg = /veg/i.test(prof.diet || '');
  const searches = [['Best restaurants', 'best restaurants'], ['Local food', 'local thali and regional food'], ['Street food', 'street food'], ['Cafes', 'cafes'], ...(veg ? [['Pure vegetarian', 'pure vegetarian restaurants']] : []), ['Rooftop dinners', 'rooftop restaurant']];
  body.innerHTML = `<h2>Eat in ${esc(town.name)}</h2>
    ${meals.length ? `<div class="pgrid">${meals.map(m => `<article class="pcard"><div class="pc-b"><h3><a href="${esc(C.mapsSearch(m.q))}" target="_blank" rel="noopener">${esc(m.name)}</a></h3><p class="small mute">${esc(m.blurb || '')}</p>${m.tip ? `<p class="small">${esc(m.tip)}</p>` : ''}<p class="small mute">From Wikivoyage</p></div></article>`).join('')}</div>` : '<p class="mute">No food listings on Wikivoyage for this place.</p>'}
    <h3 style="margin-top:18px">Search live on Google Maps ${whyChip(['Google Maps shows current ratings, opening hours and photos.', veg ? 'Pure vegetarian added because your profile diet is vegetarian.' : 'Set your diet in Profile to add matching searches.'])}</h3>
    <div class="row">${searches.map(([l, s]) => `<a class="ghost" href="${esc(C.mapsSearch(`${s} in ${town.name}`))}" target="_blank" rel="noopener">${esc(l)}</a>`).join('')}</div>`;
}

function mapTab(body, places, town) {
  body.innerHTML = `<div id="map" role="region" aria-label="Map of places in ${esc(town.name)}"></div><p class="small mute">Gold: must-see. Green: hidden gem. Places with approximate locations are not pinned.</p>
    <details style="margin-top:12px"><summary>Google Maps view</summary><iframe title="Google Maps" src="${esc(C.mapsEmbed(town.q || town.name, 12))}" style="width:100%;height:380px;border:0;border-radius:12px" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></details>`;
  if (map) { map.remove(); map = null; }
  if (!window.L) { $('#map').innerHTML = '<p class="mute">Map library did not load.</p>'; return; }
  map = L.map('map').setView([town.lat, town.lng], 12);
  addBase(map);
  const pts = [];
  places.filter(p => !p.approx && p.lat).forEach(p => {
    pts.push([p.lat, p.lng]);
    L.circleMarker([p.lat, p.lng], { radius: p.prio === 3 ? 9 : 6, color: '#0e1736', weight: 1.5, fillColor: p.gem ? '#1f9d55' : p.prio === 3 ? '#3355ff' : '#2340a8', fillOpacity: .85 }).addTo(map)
      .bindPopup(`<b>${esc(p.name)}</b><br>${esc((p.cat || []).join(', '))}<br><a href="${esc(p.gUrl || C.mapsSearch(p.q))}" target="_blank" rel="noopener">Open in Google Maps</a>`);
  });
  if (pts.length > 1) map.fitBounds(pts, { padding: [24, 24], maxZoom: 14 });
}

function goTab(body, town, prof) {
  const home = prof.home || '';
  body.innerHTML = `<div class="grid g2">
    <div class="card"><h3>Airports near ${esc(town.name)}</h3>${town.airports?.length ? `<ul class="clean">${town.airports.map(a => `<li><b>${esc(a.iata)}</b> ${esc(a.name)} · ${esc(a.km)} km away</li>`).join('')}</ul>` : '<p class="small mute">No airport with scheduled flights found within 220 km.</p>'}</div>
    <div class="card"><h3>Railway stations</h3>${town.stations?.length ? `<ul class="clean">${town.stations.map(s => `<li>${s.code ? `<b>${esc(s.code)}</b> ` : ''}${esc(s.name)} · ${esc(s.km)} km</li>`).join('')}</ul>` : '<p class="small mute">No station found within 35 km.</p>'}</div>
  </div>
  <div class="card" style="margin-top:14px"><h3>${icon('car')} Ride there or around</h3><div class="row">${C.list('cabs', 'link').map(c => `<a class="ghost sm" href="${esc(c.url({ lat: town.lat, lng: town.lng, name: town.name }))}" target="_blank" rel="noopener">${esc(c.name)}</a>`).join('')}</div>
    <h3 style="margin-top:12px">${icon('sun')} Weather now</h3><div class="row">${C.list('weather', 'link').map(c => `<a class="ghost sm" href="${esc(c.url({ lat: town.lat, lng: town.lng, name: town.name }))}" target="_blank" rel="noopener">${esc(c.name)}</a>`).join('')}</div></div>
  <p style="margin-top:14px"><a class="btn" href="#/travel?to=${esc(encodeURIComponent(toParam(town)))}">Compare ways to get here${home ? ` from ${esc(home)}` : ''}</a></p>`;
}
