import * as S from '../store.js';
import { esc, $, $$, addDays, today, inr, whyChip, toast } from '../ui.js';
import { hotelSites, maps } from '../links.js';
import { listPacks, getPack } from '../packs.js';

const BANDS = ['budget', 'mid', 'upper', 'luxury'];
const BUDGET_TO_BAND = { budget: 'budget', mid: 'mid', premium: 'upper' };
let map = null;

export async function render(el, r) {
  const prof = S.active();
  const packs = await listPacks();
  const q = r.query;
  const pack = await getPack(q.pack || packs[0]?.id).catch(() => null);
  const inD = q.in || addDays(today(), 30), outD = q.out || addDays(inD, 1);
  const towns = pack?.towns || [];
  const state = { town: q.town || 'all', band: 'all', sort: 'fit', view: 'list' };

  el.innerHTML = `
  <section class="hero"><div class="wrap">
    <h1>Stays</h1>
    <p>Pick one booking site or search them all. Raahi lists curated stays per town with a Google Maps link for ratings and reviews.</p>
    <form class="search" id="hf">
      <label>Where<input id="h-city" list="h-towns" value="${esc(towns[0]?.q || 'Bundi')}" required><datalist id="h-towns">${towns.map(t => `<option value="${esc(t.q)}">`).join('')}</datalist></label>
      <label>Check in<input id="h-in" type="date" value="${esc(inD)}" required></label>
      <label>Check out<input id="h-out" type="date" value="${esc(outD)}" required></label>
      <label>Adults<input id="h-ad" type="number" min="1" max="12" value="${esc(q.n || 2)}"></label>
      <label>Rooms<input id="h-rm" type="number" min="1" max="6" value="1"></label>
      <label>Search on<select id="h-site"><option value="all">All sites</option>${hotelSites.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
      <div class="go"><button class="btn" type="submit">Search stays</button></div>
    </form>
  </div></section>
  <section class="band"><div class="wrap">
    <div id="sites"></div>
    <h2>Curated in ${esc(pack?.name.split(':')[0] || 'this destination')}</h2>
    <div class="row" style="margin-bottom:12px">
      <label class="f">Town<select id="fl-town"><option value="all">All towns</option>${towns.map(t => `<option value="${esc(t.id)}" ${t.id === state.town ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <label class="f">Price band<select id="fl-band"><option value="all">Any</option>${BANDS.map(b => `<option value="${b}">${b}</option>`).join('')}</select></label>
      <label class="f">Sort<select id="fl-sort"><option value="fit">Best fit for ${esc(prof.name)}</option><option value="low">Price band, low to high</option><option value="high">Price band, high to low</option><option value="name">Name</option></select></label>
      <div class="tabs" style="margin:22px 0 0"><button type="button" data-v="list" class="on">List</button><button type="button" data-v="map">Map</button></div>
    </div>
    <div id="out"></div>
    <div class="card" style="margin-top:18px"><h3>Final price with taxes ${whyChip(['Showing an all-in price on this page needs each site\'s partner API (Agoda, Booking.com and others approve partners case by case).', 'Until then, compare the amount on the payment step: Indian hotel tax and site fees are often added late.'])}</h3>
      <p class="mute">Bands are typical per-night room prices before tax for that kind of stay, not live quotes. Check the payable total on the last step.</p></div>
  </div></section>`;

  const params = () => ({ city: $('#h-city').value.trim(), inD: $('#h-in').value, outD: $('#h-out').value, adults: +$('#h-ad').value || 2, rooms: +$('#h-rm').value || 1 });
  $('#hf').addEventListener('submit', e => {
    e.preventDefault();
    const h = params();
    if (h.outD <= h.inD) { toast('Check out must be after check in'); return; }
    const site = $('#h-site').value;
    if (site !== 'all') { window.open(hotelSites.find(s => s.id === site).url(h), '_blank', 'noopener'); return; }
    $('#sites').innerHTML = `<h2>${esc(h.city)}: open on</h2><div class="grid g4" style="margin-bottom:22px">${hotelSites.map(s => `<a class="card" style="text-decoration:none;color:inherit" href="${esc(s.url(h))}" target="_blank" rel="noopener"><h3>${esc(s.name)}</h3><p class="small mute">Dates and guests filled in where supported</p></a>`).join('')}</div>`;
  });

  const draw = () => {
    if (!pack) { $('#out').innerHTML = '<p class="mute">No curated stays for this destination yet.</p>'; return; }
    const want = BUDGET_TO_BAND[prof.budget] || 'mid';
    let list = pack.stays.filter(s => (state.town === 'all' || s.town === state.town) && (state.band === 'all' || s.band === state.band));
    const bi = b => BANDS.indexOf(b);
    if (state.sort === 'low') list.sort((a, b) => bi(a.band) - bi(b.band));
    if (state.sort === 'high') list.sort((a, b) => bi(b.band) - bi(a.band));
    if (state.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    if (state.sort === 'fit') list.sort((a, b) => Math.abs(bi(a.band) - bi(want)) - Math.abs(bi(b.band) - bi(want)));
    const h = params();
    if (state.view === 'list') {
      if (map) { map.remove(); map = null; }
      $('#out').innerHTML = list.length ? `<div class="grid" style="gap:10px">${list.map(s => {
        const band = pack.bands?.[s.band];
        const t = towns.find(x => x.id === s.town);
        const hh = { ...h, city: `${s.name} ${t?.q || ''}`.trim() };
        return `<div class="hotel"><div><h3>${esc(s.name)}</h3><p class="small mute">${esc(s.type)} · ${esc(t?.name || '')}</p><p>${esc(s.note)}</p>
          <div class="row"><a class="ghost sm" href="${esc(maps(s.q))}" target="_blank" rel="noopener">Google rating and reviews</a>${hotelSites.slice(0, 3).map(x => `<a class="ghost sm" href="${esc(x.url(hh))}" target="_blank" rel="noopener">${esc(x.name)}</a>`).join('')}</div></div>
          <div class="price"><span class="small mute">${esc(s.band)}</span>${band ? `<b>${inr(band[0])} to ${inr(band[1])}</b><span class="small mute">per night, typical</span>` : ''}${s.band === want ? '<br><span class="chip acc">Fits your budget</span>' : ''}</div></div>`;
      }).join('')}</div>` : '<p class="mute">Nothing matches these filters.</p>';
    } else {
      $('#out').innerHTML = '<div id="map" role="region" aria-label="Map of towns with stays"></div><p class="small mute">Pins mark towns; each stay links to its exact place in Google Maps.</p>';
      if (!window.L) { $('#out').insertAdjacentHTML('beforeend', '<p class="mute">Map library did not load.</p>'); return; }
      map = L.map('map').setView(pack.center || [towns[0].lat, towns[0].lng], 8);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
      towns.forEach(t => {
        const here = list.filter(s => s.town === t.id);
        if (!here.length) return;
        L.circleMarker([t.lat, t.lng], { radius: 10 + here.length * 2, color: '#2340a8', fillColor: '#ff6a13', fillOpacity: .85 }).addTo(map)
          .bindPopup(`<b>${esc(t.name)}</b><br>${here.map(s => `<a href="${esc(maps(s.q))}" target="_blank" rel="noopener">${esc(s.name)}</a> (${esc(s.band)})`).join('<br>')}`);
      });
    }
  };
  $('#fl-town').addEventListener('change', e => { state.town = e.target.value; draw(); });
  $('#fl-band').addEventListener('change', e => { state.band = e.target.value; draw(); });
  $('#fl-sort').addEventListener('change', e => { state.sort = e.target.value; draw(); });
  $$('[data-v]').forEach(b => b.addEventListener('click', () => { state.view = b.dataset.v; $$('[data-v]').forEach(x => x.classList.toggle('on', x === b)); draw(); }));
  draw();
}
