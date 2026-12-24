// Packing list for a trip: built from each day's weather and the places on the plan, ticked off as you pack.
// Claude can tailor it when the site has Claude on; the quick list works without it.
import * as S from '../store.js';
import { esc, $, $$, fmtDay, toast, fresh, copy } from '../ui.js';
import { loadModel } from './tripmap.js';
import { tripWeather } from '../weather.js';
import { packList } from '../pack.js';
import { aiOn, claude, profileFor } from '../live/ai.js';

const key = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60);

export async function render(el, r) {
  const trip = S.getTrip(r.id);
  if (!trip) { el.innerHTML = '<div class="wrap band"><h2>Trip not found</h2><p><a href="#/">Plan a new trip</a></p></div>'; return; }
  el.innerHTML = `<section class="band"><div class="wrap"><h2>Packing for ${esc(trip.title)}</h2><div class="card loading"><p id="ld">Reading your days and the weather.</p></div></div></section>`;
  let M;
  try { M = await loadModel(trip, m => { const x = document.getElementById('ld'); if (x) x.textContent = m; }); }
  catch (e) { el.innerHTML = `<section class="band"><div class="wrap"><h2>Could not load the trip</h2><p>${esc(e.message || e)}</p></div></section>`; return; }
  el = fresh(el);
  const prof = S.active();
  const days = M.days.map(d => {
    const p = d.stops.find(s => s.lat != null);
    return { date: d.date, town: M.town(d.i) || d.title || '', lat: p?.lat, lng: p?.lng, stops: d.stops.filter(s => s.kind !== 'stay').map(s => [s.name, s.note].filter(Boolean).join(' ')) };
  });
  let wx = { mode: 'none', rows: [] };
  const pts = days.filter(d => d.date && d.lat != null).map(d => ({ date: d.date, town: d.town || 'here', lat: d.lat, lng: d.lng }));
  try { if (pts.length) wx = await tripWeather(pts); } catch { /* list still works without weather */ }
  days.forEach(d => { const w = wx.rows.find(x => x.date === d.date); if (w) Object.assign(d, { max: w.max, min: w.min, rain: w.rain, rainMode: wx.mode === 'forecast' ? 'pct' : 'mm' }); });

  if (trip.packList?.by === 'raahi' && !trip.packList.wx && wx.rows.length) trip.packList = null;
  const flying = [trip.outMode, trip.retMode].includes('flight') || (trip.custom?.legs || []).some(l => /flight|fly/i.test(l.mode || ''));
  if (!trip.packList) trip.packList = { by: 'raahi', wx: !!wx.rows.length, ...packList({ days, prof, intl: M.india === false, flying }) };
  trip.packed ||= {};
  const extra = () => (trip.packExtra ||= []);
  const save = () => S.saveTrip(trip);
  const all = () => [...trip.packList.groups.flatMap(g => g.items.map(i => i.item)), ...extra()];
  const wxLine = () => {
    const r2 = wx.rows; if (!r2.length) return 'Weather was not available, so the list leans on the places only.';
    const lo = Math.round(Math.min(...r2.map(x => x.min))), hi = Math.round(Math.max(...r2.map(x => x.max)));
    return `${wx.mode === 'forecast' ? 'Forecast' : 'Same dates last year'}: ${lo} to ${hi} C across the trip.`;
  };

  const draw = () => {
    const items = all(), done = items.filter(i => trip.packed[key(i)]).length;
    el.innerHTML = `
    <section class="band zone" style="padding-bottom:12px"><div class="wrap">
      <p class="small mute"><a href="#/">Plan</a> / <a href="${esc(M.back)}">${esc(M.backLabel)}</a> / Packing</p>
      <h1>Packing for ${esc(trip.title)}</h1>
      <p class="mute">${esc(wxLine())} ${days.length} day${days.length > 1 ? 's' : ''}${days[0]?.date ? ` from ${esc(fmtDay(days[0].date))}` : ''}. ${trip.packList.by === 'claude' ? 'Tailored by Claude for these days and places.' : wx.rows.length ? 'Built from your weather and the places on your plan.' : 'Built from the places on your plan.'}</p>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${items.length}" aria-valuenow="${done}"><i style="width:${items.length ? Math.round(done / items.length * 100) : 0}%"></i></div>
      <p class="small mute">${done} of ${items.length} packed</p>
    </div></section>
    <section class="band" style="padding-top:12px"><div class="wrap grid g21">
      <div>
        ${trip.packList.groups.map(g => `<div class="card packg"><h3>${esc(g.name)}</h3>${g.items.map(i => `<label class="packi"><input type="checkbox" data-k="${esc(key(i.item))}" ${trip.packed[key(i.item)] ? 'checked' : ''}><span><b>${esc(i.item)}</b>${i.why ? `<br><span class="small mute">${esc(i.why)}</span>` : ''}</span></label>`).join('')}</div>`).join('')}
        <div class="card packg"><h3>Your own items</h3>
          ${extra().map((t, n) => `<label class="packi"><input type="checkbox" data-k="${esc(key(t))}" ${trip.packed[key(t)] ? 'checked' : ''}><span><b>${esc(t)}</b> <button class="linkish small" data-rm="${n}" type="button">Remove</button></span></label>`).join('') || '<p class="small mute">Add anything else you never travel without.</p>'}
          <form id="addi" class="row" style="margin-top:8px"><input id="newi" placeholder="Add an item" aria-label="Add an item" style="flex:1"><button class="ghost sm" type="submit">Add</button></form>
        </div>
        ${trip.packList.tip ? `<p class="mute">${esc(trip.packList.tip)}</p>` : ''}
      </div>
      <aside class="card" style="align-self:start">
        <h3>Tailor it</h3>
        <p class="small mute" id="ai-why">Claude reads your days, places and weather and rewrites the list.</p>
        <label class="f">Anything to keep in mind (optional)<input id="ask" maxlength="200" placeholder="Travelling with a toddler, hand luggage only"></label>
        <button class="btn" id="tailor" type="button" disabled>Tailor with Claude</button>
        <p class="small" id="ai-st" aria-live="polite"></p>
        <hr>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button class="ghost sm" id="copy" type="button">Copy as text</button>
          <button class="ghost sm" id="print" type="button">Print</button>
          <button class="ghost sm" id="reset" type="button">Start the ticks again</button>
          <button class="ghost sm" id="quick" type="button">Use the quick list</button>
        </div>
      </aside>
    </div></section>`;
    aiOn().then(on => { const b = $('#tailor'); if (b) b.disabled = !on; if (!on) { const w = $('#ai-why'); if (w) w.textContent = 'The AI is off for this browser. The quick list above still fits your weather and places.'; } });
  };
  draw();

  el.addEventListener('change', e => {
    const k = e.target.dataset?.k; if (!k) return;
    trip.packed[k] = e.target.checked; save();
    const items = all(), done = items.filter(i => trip.packed[key(i)]).length;
    const bar = $('.progress i', el); if (bar) bar.style.width = `${Math.round(done / items.length * 100)}%`;
    const p = $('.progress + p', el); if (p) p.textContent = `${done} of ${items.length} packed`;
    if (done === items.length) toast('All packed. Have a great trip!');
  });
  el.addEventListener('submit', e => {
    if (e.target.id !== 'addi') return; e.preventDefault();
    const v = $('#newi').value.trim(); if (!v) return;
    extra().push(v.slice(0, 80)); save(); draw();
  });
  el.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.rm != null) { extra().splice(+t.dataset.rm, 1); save(); draw(); return; }
    if (t.id === 'print') { print(); return; }
    if (t.id === 'reset') { trip.packed = {}; save(); draw(); return; }
    if (t.id === 'quick') { trip.packList = { by: 'raahi', wx: !!wx.rows.length, ...packList({ days, prof, intl: M.india === false, flying }) }; save(); draw(); return; }
    if (t.id === 'copy') {
      const txt = [`Packing for ${trip.title}`, ...trip.packList.groups.flatMap(g => ['', g.name, ...g.items.map(i => `${trip.packed[key(i.item)] ? '[x]' : '[ ]'} ${i.item}`)]), ...(extra().length ? ['', 'Own items', ...extra().map(i => `${trip.packed[key(i)] ? '[x]' : '[ ]'} ${i}`)] : [])].join('\n');
      copy(txt); toast('Copied. Paste it into WhatsApp or Notes.'); return;
    }
    if (t.id === 'tailor') {
      const st = $('#ai-st'); t.disabled = true; st.textContent = 'Claude is reading your trip.';
      try {
        const j = await claude('pack', { days: days.map(d => ({ date: d.date, town: d.town, max: d.max, min: d.min, rain: d.rain, stops: d.stops })), weather: wx.mode, travellers: trip.travellers || 1, profile: profileFor(prof), ask: $('#ask').value });
        if (!j.result?.groups?.length) throw new Error('Claude returned an empty list');
        trip.packList = { by: 'claude', groups: j.result.groups, tip: j.result.tip }; save(); draw();
        toast(`List tailored by the AI${j.cached || j.free ? '' : `, cost about $${j.usage.usd.toFixed(4)}`}.`);
      } catch (err) { st.textContent = err.message || 'Claude is not available right now'; t.disabled = false; }
    }
  });
}
