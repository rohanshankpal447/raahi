// Saved places: everything you hearted, grouped by town, ready to turn into a day on the map.
import * as S from '../store.js';
import { esc, toast, today, fresh } from '../ui.js';
import { saved, bindHearts, heart } from '../saved.js';
import { newCustomTrip } from '../custom.js';
import { go } from '../app.js';
import { icon } from '../icons.js';

export async function render(el) {
  el = fresh(el);
  const list = saved();
  const groups = {};
  list.forEach(p => { const t = p.town || 'Other places'; (groups[t] ||= []).push(p); });
  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <h1>Saved places</h1>
    <p class="mute">Tap the heart on any place in Explore or in live mode to keep it here. Turn a town's saved places into a day on the map in one tap.</p>
  </div></section>
  <section class="band"><div class="wrap">
    ${list.length ? Object.entries(groups).map(([town, ps]) => `<div class="card saved-g">
      <div class="row" style="justify-content:space-between;align-items:center"><h3>${esc(town)} <span class="small mute">${ps.length} saved</span></h3>${ps.filter(p => p.lat).length > 1 ? `<button class="btn sm" data-mapday="${esc(town)}" type="button">${icon('route')}Map these as a day</button>` : ''}</div>
      <div class="saved-list">${ps.map(p => `<div class="saved-i">${p.photo ? `<img src="${esc(p.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="noimg">${icon('pin')}</span>`}
        <span><b><a href="${esc(p.url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${p.town}`)}&hl=en`)}" target="_blank" rel="noopener">${esc(p.name)}</a></b><span class="small mute">${esc(p.kind || '')}${p.lat ? ` · <a href="https://www.google.com/maps/dir/?api=1&destination=${(+p.lat).toFixed(6)},${(+p.lng).toFixed(6)}&hl=en" target="_blank" rel="noopener">Directions</a>` : ''}</span></span>
        ${heart(p)}</div>`).join('')}</div></div>`).join('')
      : `<div class="card"><p>Nothing saved yet.</p><p><a class="btn" href="#/?tab=explore">Explore a place</a></p></div>`}
  </div></section>`;
  bindHearts(el, () => render(el));
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-mapday]'); if (!b) return;
    const town = b.dataset.mapday, ps = (groups[town] || []).filter(p => p.lat);
    const trip = newCustomTrip(`${town === 'Other places' ? 'Saved places' : town}: saved places`, { days: [{ town: town === 'Other places' ? '' : town, date: today(), stops: ps.map(p => ({ name: p.name, lat: p.lat, lng: p.lng, found: p.name })) }] }, S.uid(), S.active().id);
    S.saveTrip(trip); toast('Here they are on the map. Shortest route puts them in order.'); go(`#/map/${trip.id}?day=0`);
  });
}
