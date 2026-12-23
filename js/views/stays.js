// Agoda-style stays search: live list and map from OpenStreetMap and Google, prices on the sites you choose.
import * as S from '../store.js';
import { needLeaflet } from '../lazy.js';
import { esc, $, $$, addDays, today, fmtDay, toast, fresh, sheet } from '../ui.js';
import { icon } from '../icons.js';
import { buildStays } from '../live/build.js';
import { attach, resolve } from '../live/ac.js';
import { fromParam, toParam } from '../live/geo.js';
import * as C from '../connectors.js';
import { go } from '../app.js';
import { addBase } from '../mapbase.js';

const BANDS = ['budget', 'mid', 'upper', 'luxury'];
const WANT = { budget: 'budget', mid: 'mid', premium: 'upper' };
let map = null;

function tripTowns(trip) {
  const out = [];
  (trip.dests || []).forEach(d => {
    const id = d.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    const idx = (trip.nights || []).map((n, i) => n === id ? i : -1).filter(i => i >= 0);
    if (!idx.length) return;
    out.push({ place: d, in: addDays(trip.start.date, idx[0]), out: addDays(trip.start.date, idx[idx.length - 1] + 1) });
  });
  return out;
}

export async function render(el, r) {
  await needLeaflet().catch(() => {});
  el = fresh(el);
  const q = r.query, prof = S.active();
  const trip = q.trip ? S.getTrip(q.trip) : null;
  const legs = trip ? tripTowns(trip) : [];
  const ti = Math.min(+(q.town || 0), Math.max(0, legs.length - 1));
  const place = legs[ti]?.place || fromParam(q.p);
  const inD = legs[ti]?.in || q.in || addDays(today(), 30), outD = legs[ti]?.out || q.out || addDays(inD, 2);
  const n = +(q.n || trip?.travellers || 2), rooms = Math.max(1, Math.ceil(n / 2));
  const provs = C.list('stays', 'link');
  const site = q.site || 'all';

  el.innerHTML = `
  <section class="hero"><div class="wrap">
    <h1>Stays</h1>
    <p>Hotels, homestays and hostels that fit your budget, with prices from the sites you pick.</p>
    <form class="search" id="hf" autocomplete="off">
      <label>Where<input id="h-where" value="${esc(place?.name || '')}" placeholder="City, town or area" required></label>
      <label>Check in<input id="h-in" type="date" value="${esc(inD)}"></label>
      <label>Check out<input id="h-out" type="date" value="${esc(outD)}"></label>
      <label>Guests<input id="h-n" type="number" min="1" max="20" value="${esc(n)}"></label>
      <input type="hidden" id="h-site" value="${esc(site)}">
      <div class="go"><button class="btn" type="submit">Search</button></div>
    </form>
    ${legs.length > 1 ? `<div class="row" style="margin-top:10px">${legs.map((l, i) => `<a class="chip ${i === ti ? 'acc' : ''}" href="#/stays?trip=${esc(trip.id)}&town=${i}">${esc(l.place.name)}: ${esc(fmtDay(l.in))} to ${esc(fmtDay(l.out))}</a>`).join('')}</div>` : ''}
  </div></section>
  <section class="band"><div class="wrap">
    <div id="sites"></div>
    <div class="xbar filt">
      <label class="f sr-wrap"><span class="sr">Price band</span><select id="f-band"><option value="all">Any price</option>${BANDS.map(b => `<option value="${b}">${b[0].toUpperCase() + b.slice(1)}</option>`).join('')}</select></label>
      <button class="sortbtn" type="button" id="f-more">${icon('more')}<span id="f-more-t">Best for you</span></button>
      <button class="icbtn" type="button" data-v="map" id="f-view" aria-label="Show on a map" aria-pressed="false">${icon('map')}</button>
    </div>
    <div id="f-hold" hidden><div class="f-pan"><label class="f">Type<select id="f-type"><option value="all">Any</option></select></label>
      <label class="f">Sort<select id="f-sort"><option value="fit">Best for you</option><option value="rating">Rating</option><option value="dist">Distance from centre</option><option value="name">Name</option></select></label></div></div>
    <div id="out"><div class="card loading">Pick a place to see stays.</div></div>

  </div></section>`;

  const where = $('#h-where');
  if (place) where.dataset.place = JSON.stringify(place);
  attach(where, null);
  $('#hf').addEventListener('submit', async e => {
    e.preventDefault();
    const p = await resolve(where); if (!p) { toast('Pick a place'); return; }
    go(`#/stays?p=${encodeURIComponent(toParam(p))}&in=${$('#h-in').value}&out=${$('#h-out').value}&n=${$('#h-n').value}&site=${$('#h-site').value}`);
  });
  if (!place) return;

  const city = place.name;
  const h = name => ({ city: name ? `${name}, ${city}` : city, inD: $('#h-in').value, outD: $('#h-out').value, adults: n, rooms });
  const chosen = site === 'all' ? provs : provs.filter(p => p.id === site);
  const pill = x => `<a class="pill" href="${esc(x.url(h()))}" target="_blank" rel="noopener">${esc(x.name)}</a>`;
  $('#sites').innerHTML = `<p class="cmp">Every stay in ${esc(city)} on ${chosen.slice(0, 3).map(pill).join('')}${chosen.length > 3 ? `<button class="pill" type="button" id="cmp-more">${chosen.length - 3} more</button>` : ''}</p>`;
  $('#cmp-more')?.addEventListener('click', () => sheet({ title: `Stays in ${city}`, sub: 'Your dates and guests are filled in.', html: `<div class="ps-links">${chosen.map(pill).join('')}</div>` }));

  $('#out').innerHTML = `<div class="card loading">Finding stays in ${esc(city)}.</div>`;
  let stays = [];
  try { stays = await buildStays(place); } catch (e) { $('#out').innerHTML = `<p class="mute">Stays did not load: ${esc(e.message)}. The site links above still work.</p><p><button class="ghost" type="button" id="st-retry">Try again</button></p>`; $('#st-retry').addEventListener('click', () => render(el, r)); return; }
  const types = [...new Set(stays.map(s => s.type))];
  $('#f-type').innerHTML = '<option value="all">Any</option>' + types.map(t => `<option>${esc(t)}</option>`).join('');
  const want = WANT[prof.budget] || 'mid';
  const fitS = s => (s.band === want ? 2 : Math.abs(BANDS.indexOf(s.band) - BANDS.indexOf(want)) === 1 ? 1 : 0) + (s.rating || 3.8) - s.dist / 10 + Math.log10((s.reviews || 0) + 1) / 2;
  let view = 'list';
  const draw = () => {
    const band = $('#f-band').value, type = $('#f-type').value, sort = $('#f-sort').value;
    const list = stays.filter(s => (band === 'all' || s.band === band) && (type === 'all' || s.type === type))
      .sort(sort === 'rating' ? (a, b) => (b.rating || 0) - (a.rating || 0) : sort === 'dist' ? (a, b) => a.dist - b.dist : sort === 'name' ? (a, b) => a.name.localeCompare(b.name) : (a, b) => fitS(b) - fitS(a));
    if (map) { map.remove(); map = null; }
    if (view === 'map' && window.L) {
      $('#out').innerHTML = '<div id="map" role="region" aria-label="Map of stays"></div>';
      map = L.map('map').setView([place.lat, place.lng], 13);
      addBase(map);
      list.forEach(s => L.circleMarker([s.lat, s.lng], { radius: 7, color: '#0e1736', weight: 1.5, fillColor: s.band === want ? '#3355ff' : '#2340a8', fillOpacity: .85 }).addTo(map)
        .bindPopup(`<b>${esc(s.name)}</b><br>${esc(s.type)} · ${esc(s.band)}${s.rating ? ` · ${esc(s.rating)}` : ''}<br>${chosen.slice(0, 3).map(x => `<a href="${esc(x.url(h(s.name)))}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join(' · ')}`));
      if (list.length > 1) map.fitBounds(list.map(s => [s.lat, s.lng]), { padding: [24, 24], maxZoom: 15 });
      return;
    }
    shown = list;
    // A photo, the name and one line; prices and links are one tap away in a sheet.
    $('#out').innerHTML = list.length ? `<div class="pgrid">${list.map((s, i) => `<article class="pcard"><button type="button" class="pc-tap" data-stay="${i}">
      ${s.photo ? `<img src="${esc(s.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <span class="pc-t">${esc(s.name)}</span>
      <span class="pc-m">${esc([s.type, s.band, s.rating ? `${s.rating} on Google` : '', `${s.dist} km from centre`].filter(Boolean).join(' · '))}</span>${s.band === want ? '<span class="chip acc small">Fits your budget</span>' : ''}</button></article>`).join('')}</div>` : '<p class="mute">No stays listed here in this filter. The sites above search everything.</p>';
  };
  let shown = [];
  $('#out').addEventListener('click', e => {
    const b = e.target.closest('[data-stay]'); if (!b) return;
    const s = shown[+b.dataset.stay]; if (!s) return;
    sheet({ title: s.name, sub: [s.type, s.band, s.stars ? `${s.stars} star` : '', s.rating ? `${s.rating} on Google (${(s.reviews || 0).toLocaleString('en-IN')})` : '', `${s.dist} km from centre`].filter(Boolean).join(' · '),
      html: `${s.photo ? `<img class="ps-img" src="${esc(s.photo)}" alt="" referrerpolicy="no-referrer">` : ''}<p class="ps-h">Prices for your dates</p><div class="ps-links">${chosen.map(x => `<a class="pill" href="${esc(x.url(h(s.name)))}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join('')}</div>
        <p class="ps-h">More</p><div class="ps-links"><a class="pill" href="${esc(s.gUrl || C.mapsSearch(`${s.name}, ${city}`))}" target="_blank" rel="noopener">Google Maps and reviews</a>${s.web ? `<a class="pill" href="${esc(s.web)}" target="_blank" rel="noopener">Their website</a>` : ''}</div>
        <p class="small mute">Bands come from star ratings in OpenStreetMap or Google price levels, so they are estimates. Final prices with taxes show on each site.</p>` });
  });
  const sortName = () => $('#f-sort').selectedOptions[0]?.text || 'Best for you';
  $('#f-more').addEventListener('click', async () => {
    const pan = $('.f-pan'), hold = $('#f-hold');
    await sheet({ title: 'Sort and type', html: '<div class="f-slot"></div>', onOpen: sh => sh.querySelector('.f-slot').append(pan) });
    hold.append(pan); $('#f-more-t').textContent = `${sortName()}${$('#f-type').value !== 'all' ? `, ${$('#f-type').value}` : ''}`;
  });
  ['#f-band', '#f-type', '#f-sort'].forEach(id => $(id).addEventListener('change', draw));
  $('#f-view').addEventListener('click', () => { view = view === 'map' ? 'list' : 'map'; const b = $('#f-view'); b.setAttribute('aria-pressed', String(view === 'map')); b.setAttribute('aria-label', view === 'map' ? 'Show as a list' : 'Show on a map'); b.classList.toggle('on', view === 'map'); draw(); });
  draw();
}
