// Tripadvisor-style destination page, built live: sights, things to do, food, stays, map, getting there.
import * as S from '../store.js';
import { needLeaflet } from '../lazy.js';
import { esc, $, $$, toast, whyChip, addDays, today, fresh } from '../ui.js';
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
  } catch (e) {
    el.innerHTML = `<section class="band"><div class="wrap"><h2>Could not load live data</h2><p>${esc(e.message || e)}</p><button class="btn" id="retry" type="button">Try again</button></div></section>`;
    $('#retry').addEventListener('click', () => render(el, r)); return;
  }
  const ti = Math.min(+(q.town || 0), parts.length - 1);
  const part = parts[ti], town = part.town;
  const tab = TABS.some(t => t[0] === q.tab) ? q.tab : 'see';
  const prof = S.active();
  const hero = part.places.filter(p => p.photo && p.kind !== 'meal').sort((a, b) => b.score - a.score)[0];
  const sights = part.places.filter(p => p.kind !== 'meal');
  const link = (o = {}) => '#/explore?' + new URLSearchParams({ ...(q.trip ? { trip: q.trip } : { p: q.p }), town: ti, tab, ...o });

  el.innerHTML = `
  <section class="xhero" style="${hero ? `--ph:url('${esc(hero.photo)}')` : ''}"><div class="wrap">
    <p class="small"><a href="#/">Home</a> / Explore</p>
    <h1>${esc(town.name)}</h1>
    <p>${esc(town.region || '')} · ${sights.length} places found live ${whyChip(['Places come from OpenStreetMap and Wikivoyage, with photos from Wikipedia' + (sights.some(p => p.rating) ? ' and ratings from Google' : '') + '.', 'Ranking blends how often travellers and guides mention a place with your interests.', ...part.notes])}</p>
    ${parts.length > 1 ? `<div class="row">${parts.map((p, i) => `<a class="chip ${i === ti ? 'acc' : ''}" href="${esc(link({ town: i }))}">${esc(p.town.name)}</a>`).join('')}</div>` : ''}
    <div class="row" style="margin-top:12px">
      ${q.trip ? `<a class="btn" href="#/trip/${esc(q.trip)}">Back to the plan</a>` : `<button class="btn" id="plan" type="button">Plan a trip here</button>`}
      <a class="ghost onph" href="#/stays?p=${esc(encodeURIComponent(toParam(town)))}">Stays</a>
      <a class="ghost onph" href="${esc(C.mapsSearch(town.q || town.name))}" target="_blank" rel="noopener">Google Maps</a>
      ${part.wv ? `<a class="ghost onph" href="${esc(part.wv)}" target="_blank" rel="noopener">Wikivoyage guide</a>` : ''}
    </div>
  </div></section>
  <section class="band"><div class="wrap">
    <div class="tabs" role="tablist">${TABS.map(([id, l, ic]) => `<a role="tab" class="tabl ${id === tab ? 'on' : ''}" href="${esc(link({ tab: id }))}">${icon(ic)}${l}</a>`).join('')}</div>
    <div id="body"></div>
  </div></section>`;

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

function card(p, prof, town) {
  const tours = C.list('activities', 'link').slice(0, 2);
  const hrs = p.sessions ? p.sessions.map(s => s.join(' to ')).join(', ') : p.slots ? p.slots.map(s => s.join(' to ')).join(', ') : p.open ? `${p.open} to ${p.close}` : '';
  return `<article class="pcard">${heart({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, town: town.name, region: town.region || '', url: p.gUrl || C.mapsSearch(p.q), photo: p.photo, kind: p.cat?.[0] || '' })}
    ${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="noph c-${esc(p.cat?.[0] || 'place')}">${icon(catIcon(p.cat?.[0]))}</div>`}
    <div class="pc-b">
      <h3><a href="${esc(p.gUrl || C.mapsSearch(p.q))}" target="_blank" rel="noopener">${esc(p.name)}</a> ${whyChip([p.why, `Raahi score for you: ${fit(p, prof).toFixed(1)}`])}</h3>
      <div class="row" style="gap:6px">${p.prio === 3 ? '<span class="chip acc">Must-see</span>' : ''}${p.gem ? '<span class="chip gem">Hidden gem</span>' : ''}${(n => n && ['open', 'week', 'day'].includes(n.level) ? `<span class="chip bk bk-${n.level}" title="${esc(n.why.join(' '))}">${esc(LEVELS[n.level].short)}</span>` : n ? `<span class="chip">${esc(LEVELS[n.level].short)}</span>` : '')(bookingNeed(p, addDays(today(), 30)))}${(p.cat || []).slice(0, 2).map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
      ${p.rating ? `<p class="small"><b>${esc(p.rating)}</b> on Google · ${esc(p.reviews.toLocaleString('en-IN'))} reviews</p>` : ''}
      ${p.blurb ? `<p class="small mute">${esc(p.blurb.length > 180 ? p.blurb.slice(0, 177) + '...' : p.blurb)}</p>` : ''}
      <p class="small">${hrs ? `${p.slots ? 'Drives' : 'Open'} ${esc(hrs)}${p.hoursGuess ? ' (assumed)' : ''} · ` : ''}about ${esc(p.dur)} h${p.best ? ` · best ${esc(p.best)}` : ''}</p>
      <div class="row" style="gap:6px">${tours.map(t => `<a class="ghost sm" href="${esc(t.url({ query: `${p.name} ${town.name}` }))}" target="_blank" rel="noopener">${esc(t.name)}</a>`).join('')}${p.wiki ? `<a class="ghost sm" href="${esc(p.wiki)}" target="_blank" rel="noopener">Wikipedia</a>` : ''}
        <button class="ghost sm" data-fb="like" data-id="${esc(p.id)}" type="button">${prof.feedback?.[p.id] === 'like' ? 'Loved' : 'Love it'}</button><button class="ghost sm" data-fb="skip" data-id="${esc(p.id)}" type="button">Not for me</button></div>
    </div></article>`;
}

function sightsTab(body, sights, prof, town) {
  let cat = 'all', sort = 'fit', gems = false;
  const draw = () => {
    let list = sights.filter(p => (cat === 'all' || p.cat.includes(cat)) && (!gems || p.gem));
    list.sort(sort === 'rating' ? (a, b) => (b.rating || 0) - (a.rating || 0) || b.reviews - a.reviews : sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => fit(b, prof) - fit(a, prof));
    $('#list').innerHTML = list.length ? list.map(p => card(p, prof, town)).join('') : '<p class="mute">Nothing in this filter.</p>';
  };
  const present = CATS.filter(c => sights.some(p => p.cat.includes(c)));
  body.innerHTML = `<div class="row filt">
    <label class="f">Type<select id="f-cat"><option value="all">Everything</option>${present.map(c => `<option>${c}</option>`).join('')}</select></label>
    <label class="f">Sort<select id="f-sort"><option value="fit">Best for you</option><option value="rating">Google rating</option><option value="name">Name</option></select></label>
    <label class="chip" style="align-self:flex-end"><input type="checkbox" id="f-gem" style="width:auto;min-height:auto"> Hidden gems only</label>
  </div><div class="pgrid" id="list"></div>
  ${sights.length ? '' : '<p class="mute">No sights found nearby. Try a larger town nearby, or add a Google key in Settings for wider coverage.</p>'}`;
  $('#f-cat').addEventListener('change', e => { cat = e.target.value; draw(); });
  $('#f-sort').addEventListener('change', e => { sort = e.target.value; draw(); });
  $('#f-gem').addEventListener('change', e => { gems = e.target.checked; draw(); });
  bindHearts(body, on => toast(on ? 'Saved. Find it under Saved places.' : 'Removed from saved places'));
  body.addEventListener('click', e => {
    const b = e.target.closest('[data-fb]'); if (!b) return;
    const p = sights.find(x => x.id === b.dataset.id); if (!p) return;
    S.learn(prof, p, b.dataset.fb); toast(b.dataset.fb === 'like' ? `Noted: more ${p.cat[0]} for ${prof.name}` : `Noted: ${p.name} will be skipped`); draw();
  });
  draw();
}

async function doTab(body, sights, town) {
  const provs = C.list('activities', 'link');
  const act = sights.filter(p => p.cat.some(c => ['adventure', 'wildlife'].includes(c)) || p.kind === 'safari');
  const ids = C.cfg().ids;
  body.innerHTML = `
    <h2>Tours, tickets and experiences</h2>
    <p class="mute">Searches open on each site with ${esc(town.name)} filled in, in the order you set in <a href="#/settings">Connectors</a>.</p>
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
    L.circleMarker([p.lat, p.lng], { radius: p.prio === 3 ? 9 : 6, color: '#0e1736', weight: 1.5, fillColor: p.gem ? '#1f9d55' : p.prio === 3 ? '#c6a15b' : '#2340a8', fillOpacity: .85 }).addTo(map)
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
