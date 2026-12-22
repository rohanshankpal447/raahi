import * as S from '../store.js';
import { esc, $, $$, fmtDay, addDays, today, toast, diffDays, toHM } from '../ui.js';
import { attach, resolve } from '../live/ac.js';
import { toParam } from '../live/geo.js';
import { slug } from '../live/build.js';
import { go } from '../app.js';
import { icon } from '../icons.js';
import { fillTimes } from '../custom.js';

const TABS = [['plan', 'Plan a trip', 'route'], ['explore', 'Explore', 'compass'], ['flights', 'Flights', 'plane'], ['stays', 'Stays', 'bed'], ['do', 'Things to do', 'ticket'], ['trains', 'Trains', 'train']];

export async function render(el, r) {
  const prof = S.active();
  const tab = TABS.some(t => t[0] === r.query.tab) ? r.query.tab : 'plan';
  const okDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d >= today();
  const start = okDate(r.query.start) ? r.query.start : addDays(today(), 30);
  const end = okDate(r.query.end) && r.query.end >= start ? r.query.end : addDays(start, 4);
  const trips = S.trips();
  let recent = [];
  try { recent = Object.values(JSON.parse(localStorage.getItem('raahi.cache') || '{}')).map(x => x.v?.town).filter(Boolean).slice(0, 6); } catch {}

  el.innerHTML = `
  <section class="hero has-art"><div class="hero-art" aria-hidden="true">
      <svg viewBox="0 0 600 260" preserveAspectRatio="xMidYMid slice"><path id="hr" d="M20 210 C 140 60, 260 250, 360 120 S 540 40, 590 70" fill="none" stroke="rgba(217,184,116,.55)" stroke-width="2" stroke-dasharray="2 10" stroke-linecap="round"/>
        <circle cx="20" cy="210" r="6" fill="#d9b874"/><circle cx="360" cy="120" r="4" fill="#f3e2b8"/><circle cx="590" cy="70" r="6" fill="#d9b874"/>
        <g class="hero-plane"><path d="M-9 0l7-2 4-7h2l-1 7 7 2v2l-7 2 1 7h-2l-4-7-7-2z" fill="#fff"/><animateMotion dur="9s" repeatCount="indefinite" rotate="auto"><mpath href="#hr"/></animateMotion></g></svg>
    </div><div class="wrap">
    <h1>Where to next?</h1>
    <p>Any place on earth, planned around your pace and interests, with a <b>Why</b> on every choice.</p>
    <div class="tabs" role="tablist">${TABS.map(([id, label, ic]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === tab}">${icon(ic)}${label}</button>`).join('')}</div>
    <form class="search" id="sf" autocomplete="off" data-mode="${tab}">
      <label class="m-where">Where to?<input id="s-where" placeholder="Bundi, Hampi, Kyoto, Lisbon"></label>
      <label class="m-from">From<input id="s-from" value="${esc(prof.home || '')}" placeholder="Your city"></label>
      <label class="m-to">To<input id="s-to" placeholder="City or town"></label>
      <label class="m-d1">${tab === 'stays' ? 'Check in' : tab === 'flights' || tab === 'trains' ? 'Depart' : 'Arrive'}<input id="s-start" type="date" value="${esc(start)}"></label>
      <label class="m-d2">${tab === 'stays' ? 'Check out' : tab === 'flights' ? 'Return (optional)' : 'Leave'}<input id="s-end" type="date" value="${tab === 'flights' ? '' : esc(end)}"></label>
      <label class="m-n">Travellers<input id="s-n" type="number" min="1" max="12" value="2"></label>
      <label class="m-pace">Pace<select id="s-pace">${['light', 'medium', 'intense'].map(p => `<option ${p === prof.pace ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <div class="go"><button class="btn" type="submit">${{ plan: 'Plan trip', explore: 'Explore', flights: 'Search flights', stays: 'Search stays', do: 'Find things to do', trains: 'Find trains' }[tab]}</button></div>
    </form>
    <div class="stopchips m-plan-only" id="chips"></div>
    <p class="small row" style="margin-top:12px"><a class="ghost" href="#/import" style="color:#fff;border-color:rgba(255,255,255,.5)">Already have an itinerary? Map it</a><button class="ghost" id="sample" type="button" style="color:#fff;border-color:rgba(255,255,255,.5)">See a sample: Bundi wedding with Ranthambore and Chittorgarh</button></p>
  </div></section>

  ${!prof.quizDone ? `<section class="band" style="padding-bottom:0"><div class="wrap"><div class="card row" style="justify-content:space-between"><span><b>Plans fit better once Raahi knows your style.</b> <span class="mute">Seven questions, under a minute.</span></span><a class="btn ind" href="#/profile?quiz=1">Set my travel style</a></div></div></section>` : ''}

  ${todayCard(trips)}
  <section class="band" style="padding-bottom:0"><div class="wrap starts">
    <a href="#/weekends">${icon('calendar', 'tile')}<b>Find a long weekend</b><span class="small mute">Holidays plus the fewest leave days, then plan straight from the dates.</span></a>
    <a href="#/import">${icon('route', 'tile')}<b>Map my own itinerary</b><span class="small mute">Paste the plan you have. See every stop on one map with ride times and costs, and edit it there.</span></a>
    <a href="#/eat">${icon('food', 'tile')}<b>Find food that fits</b><span class="small mute">Pure veg, Jain or anything: restaurants near each day's stops, and Claude's picks.</span></a>
  </div></section>

  ${trips.length ? `<section class="band"><div class="wrap">
    <h2>Your trips</h2>
    <div class="grid g3">${trips.map(t => { const id = esc(t.id), first = t.start?.date, away = first ? diffDays(today(), first) : null; return `<div class="card tripcard">
      <a class="tc-main" href="${t.custom ? `#/map/${id}?day=0` : `#/trip/${id}`}"><h3>${esc(t.title)}</h3><p class="mute small">${t.custom ? `Your own itinerary · ${t.custom.days.length} day${t.custom.days.length > 1 ? 's' : ''}${first ? ` from ${esc(fmtDay(first))}` : ''}` : `${esc(fmtDay(t.start.date))} to ${esc(fmtDay(t.end.date))} · ${esc(t.travellers)} travellers · ${esc(t.pace)}`}</p>${away != null && away >= 0 && away <= 120 ? `<span class="chip gem small">${away === 0 ? 'Starts today' : away === 1 ? 'Starts tomorrow' : `In ${away} days`}</span>` : ''}${(() => { const n = Object.values(t.booked || {}).filter(Boolean).length; return n ? ` <span class="chip small">${n} booked</span>` : ''; })()}</a>
      <div class="row tc-acts">${t.custom ? '' : `<a class="ghost sm" href="#/trip/${id}">Plan</a>`}<a class="ghost sm" href="#/map/${id}?day=0">Map</a><a class="ghost sm" href="#/eat?trip=${id}&day=0">Food</a><a class="ghost sm" href="#/pack/${id}">Packing</a></div>
    </div>`; }).join('')}</div>
  </div></section>` : ''}

  ${recent.length ? `<section class="band zone"><div class="wrap"><h2>Recently explored</h2><div class="row">${recent.map(t => `<a class="chip" href="#/explore?p=${esc(encodeURIComponent(toParam({ ...t, region: t.region })))}">${esc(t.name)}</a>`).join('')}</div></div></section>` : ''}

`;

  const stops = [];
  const drawChips = () => {
    $('#chips').innerHTML = stops.length ? `<span class="small">Trip stops:</span> ${stops.map((p, i) => `<span class="chip">${esc(p.name)} <button type="button" data-rm="${i}" aria-label="Remove ${esc(p.name)}">x</button></span>`).join(' ')} <span class="small">Add more in the box, or press Plan trip.</span>` : '';
  };
  const where = $('#s-where');
  attach(where, p => { if (tab === 'plan') { if (!stops.some(s => s.name === p.name)) stops.push(p); where.value = ''; delete where.dataset.place; drawChips(); } });
  attach($('#s-from'), null); attach($('#s-to'), null);
  $('#chips').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { stops.splice(+b.dataset.rm, 1); drawChips(); } });
  $$('[data-tab]').forEach(b => b.addEventListener('click', () => go(`#/?tab=${b.dataset.tab}`)));

  $('#sf').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const d1 = $('#s-start').value, d2 = $('#s-end').value, n = +$('#s-n').value || 1;
      if (tab === 'flights' || tab === 'trains') {
        const [a, b] = await Promise.all([resolve($('#s-from')), resolve($('#s-to'))]);
        if (!a || !b) { toast('Pick both places'); return; }
        go(`#/travel?tab=${tab}&from=${encodeURIComponent(toParam(a))}&to=${encodeURIComponent(toParam(b))}&dep=${d1}${d2 ? '&ret=' + d2 : ''}&n=${n}`); return;
      }
      if (tab === 'plan' && where.value.trim()) { const p = await resolve(where); if (p && !stops.some(s => s.name === p.name)) stops.push(p); }
      const p = tab === 'plan' ? stops[0] : await resolve(where);
      if (!p) { toast('Type a destination'); where.focus(); return; }
      const P = encodeURIComponent(toParam(p));
      if (tab === 'explore') return go(`#/explore?p=${P}`);
      if (tab === 'do') return go(`#/explore?p=${P}&tab=do`);
      if (tab === 'stays') return go(`#/stays?p=${P}&in=${d1}&out=${d2}&n=${n}`);
      if (d2 < d1) { toast('Leave date is before arrive date'); return; }
      const ids = stops.map(s => slug(s.name));
      const trip = {
        id: S.uid(), title: `${stops.map(s => s.name).join(', ')} trip`, created: Date.now(),
        dests: stops.map(s => ({ name: s.name, lat: s.lat, lng: s.lng, region: s.region, type: s.type, label: s.label })),
        start: { date: d1, time: '10:00', town: ids[0], label: '' }, end: { date: d2, time: '18:00', town: ids[ids.length - 1], label: '' },
        towns: ids, nights: [], events: [], travellers: n, pace: $('#s-pace').value, profileIds: [prof.id]
      };
      S.saveTrip(trip); go(`#/trip/${trip.id}/setup`);
    } catch (err) { toast(`${err.message || 'Place search is busy'}. Try again in a minute.`); } finally { btn.disabled = false; }
  });

  $('#sample').addEventListener('click', () => {
    const trip = {
      id: S.uid(), title: 'Bundi wedding (sample)', created: Date.now(),
      dests: [
        { name: 'Sawai Madhopur', lat: 26.0173, lng: 76.3526, region: 'Rajasthan, India', type: 'city', label: 'Sawai Madhopur, Rajasthan' },
        { name: 'Bundi', lat: 25.4385, lng: 75.6372, region: 'Rajasthan, India', type: 'town', label: 'Bundi, Rajasthan' },
        { name: 'Chittorgarh', lat: 24.8887, lng: 74.6269, region: 'Rajasthan, India', type: 'town', label: 'Chittorgarh, Rajasthan' }
      ],
      start: { date: '2027-02-20', time: '09:20', town: 'sawai-madhopur', label: 'Sawai Madhopur Jn by overnight train' },
      end: { date: '2027-02-24', time: '22:10', town: 'bundi', label: 'Bundi by overnight train' },
      towns: ['sawai-madhopur', 'bundi', 'chittorgarh'], nights: ['sawai-madhopur', 'bundi', 'chittorgarh', 'bundi'],
      routeNotes: ['Ranthambore first because the overnight train lands at Sawai Madhopur.', 'Chittorgarh gets a night so the fort is not rushed.', 'The wedding fixes Tuesday night in Bundi.'],
      events: [{ id: S.uid(), title: 'Wedding', town: 'bundi', startDate: '2027-02-23', startTime: '17:00', endDate: '2027-02-24', endTime: '19:00', prepHrs: 2 }],
      outDate: '2027-02-19', retDate: '2027-02-24', travellers: 2, pace: 'medium', profileIds: [prof.id]
    };
    S.saveTrip(trip); go(`#/trip/${trip.id}`);
  });
}

// On the road: today's day of a trip in progress, with the next stop for a pasted itinerary.
function todayCard(trips) {
  const t0 = today();
  const live = trips.filter(t => t.start?.date && diffDays(t.start.date, t0) >= 0 && diffDays(t0, t.end?.date || (t.custom ? addDays(t.start.date, t.custom.days.length - 1) : t.start.date)) >= 0);
  if (!live.length) return '';
  return `<section class="band" style="padding-bottom:0"><div class="wrap">${live.slice(0, 2).map(t => {
    const di = diffDays(t.start.date, t0), id = esc(t.id);
    let next = '';
    if (t.custom) {
      const d = t.custom.days[di];
      const now = new Date(), mins = now.getHours() * 60 + now.getMinutes();
      const stops = d ? fillTimes(d.stops.filter(x => x.lat != null), t.custom.india !== false) : [];
      const n = stops.find(x => x.at >= mins - 15);
      if (n) next = `<p><b>Next: ${esc(n.name)}</b> at ${esc(toHM(n.at))}${n.est ? ' (estimated)' : ''}. <a href="https://www.google.com/maps/dir/?api=1&destination=${(+n.lat).toFixed(6)},${(+n.lng).toFixed(6)}&hl=en" target="_blank" rel="noopener">Directions from here</a></p>`;
      else if (stops.length) next = '<p class="mute">That was the last stop for today. Rest well.</p>';
    }
    return `<div class="card today"><p class="small mute">Today on your trip</p><h3>${esc(t.title)}: Day ${di + 1}</h3>${next}<div class="row" style="gap:6px;flex-wrap:wrap"><a class="btn sm" href="#/map/${id}?day=${di}">Today's map</a><a class="ghost sm" href="#/eat?trip=${id}&day=${di}&open=1">Food open now</a><a class="ghost sm" href="#/pack/${id}">Packing</a></div></div>`;
  }).join('')}</div></section>`;
}
