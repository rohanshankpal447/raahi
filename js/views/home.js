import * as S from '../store.js';
import { esc, $, $$, fmtDay, addDays, today, toast, diffDays, toHM, slug, sheet } from '../ui.js';
import { attach, resolve } from '../live/ac.js';
import { toParam } from '../live/geo.js';
import { go } from '../app.js';
import { icon } from '../icons.js';
import { fillTimes } from '../custom.js';
import { nextOpen } from '../booking.js';
import { agentHero, bindAgent } from './agentui.js';

const TABS = [['plan', 'Plan a trip', 'route'], ['explore', 'Explore', 'compass'], ['flights', 'Flights', 'plane'], ['stays', 'Stays', 'bed'], ['do', 'Things to do', 'ticket'], ['trains', 'Trains', 'train']];
const TITLES = { plan: 'Plan with a form', explore: 'Explore a place', flights: 'Flights', stays: 'Stays', do: 'Things to do', trains: 'Trains' };

export async function render(el, r) {
  const prof = S.active();
  // The travel agent is the front door. The forms stay for people who want them: #/?tab=form and the other tabs.
  const agent = !r.query.tab || r.query.tab === 'plan';
  const tab = r.query.tab === 'form' ? 'plan' : TABS.some(t => t[0] === r.query.tab) ? r.query.tab : 'plan';
  const okDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d >= today();
  const start = okDate(r.query.start) ? r.query.start : addDays(today(), 30);
  const end = okDate(r.query.end) && r.query.end >= start ? r.query.end : addDays(start, 4);
  // On now first, then the next ones by date, then past trips at the end.
  const t0 = today(), endOf = t => t.end?.date || t.start?.date || '';
  const stage = t => (t.start?.date || '') <= t0 && endOf(t) >= t0 ? 0 : endOf(t) >= t0 || !t.start?.date ? 1 : 2;
  const trips = S.trips().slice().sort((a, b) => stage(a) - stage(b) || (stage(a) === 2 ? endOf(b).localeCompare(endOf(a)) : String(a.start?.date || '9').localeCompare(String(b.start?.date || '9'))));
  let recent = [];
  try { recent = Object.values(JSON.parse(localStorage.getItem('raahi.cache') || '{}')).map(x => x.v?.town).filter(Boolean).slice(0, 6); } catch {}

  el.innerHTML = `
  <section class="hero has-art${agent && !trips.length ? " solo" : ""}"><div class="hero-art" aria-hidden="true">
      <svg viewBox="0 0 600 260" preserveAspectRatio="xMidYMid slice"><path id="hr" d="M20 210 C 140 60, 260 250, 360 120 S 540 40, 590 70" fill="none" stroke="rgba(0,194,255,.55)" stroke-width="2" stroke-dasharray="2 10" stroke-linecap="round"/>
        <circle cx="20" cy="210" r="6" fill="#00c2ff"/><circle cx="360" cy="120" r="4" fill="#bfeaff"/><circle cx="590" cy="70" r="6" fill="#00c2ff"/>
        <g class="hero-plane"><path d="M-9 0l7-2 4-7h2l-1 7 7 2v2l-7 2 1 7h-2l-4-7-7-2z" fill="#fff"/><animateMotion dur="9s" repeatCount="indefinite" rotate="auto"><mpath href="#hr"/></animateMotion></g></svg>
    </div><div class="wrap">
    ${agent ? `<div class="hero-c"><h1>Where to next?</h1>
    <p class="hero-sub">Say it like you would to a travel agent. Raahi plans every day.</p>
    ${agentHero(prof)}
    <p class="hero-alt"><button class="linkish" id="sample" type="button">See a sample trip</button><button class="linkish" id="ways" type="button">More ways to start</button></p></div>` : `<h1>${esc(TITLES[tab])}</h1>
    <form class="search" id="sf" autocomplete="off" data-mode="${tab}">
      <label class="m-where">${tab === 'plan' ? 'Places, in visiting order' : 'Where to?'}<input id="s-where" placeholder="${tab === 'plan' ? 'Add a place: Bundi, Hampi, Kyoto' : 'Bundi, Hampi, Kyoto, Lisbon'}"></label>
      <label class="m-from">From<input id="s-from" value="${esc(prof.home || '')}" placeholder="Your city"></label>
      <label class="m-to">To<input id="s-to" placeholder="City or town"></label>
      <label class="m-d1">${tab === 'stays' ? 'Check in' : tab === 'flights' || tab === 'trains' ? 'Depart' : 'Arrive'}<input id="s-start" type="date" value="${esc(start)}"></label>
      <label class="m-d2">${tab === 'stays' ? 'Check out' : tab === 'flights' ? 'Return (optional)' : 'Leave'}<input id="s-end" type="date" value="${tab === 'flights' ? '' : esc(end)}"></label>
      <label class="m-t1">Arrive at<input id="s-t1" type="time" value="10:00"></label>
      <label class="m-t2">Leave at<input id="s-t2" type="time" value="18:00"></label>
      <label class="m-n">Travellers<input id="s-n" type="number" min="1" max="12" value="2"></label>
      <label class="m-pace">Pace<select id="s-pace">${['light', 'medium', 'intense'].map(p => `<option ${p === prof.pace ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <div class="go"><button class="btn" type="submit">${{ plan: 'Plan trip', explore: 'Explore', flights: 'Search flights', stays: 'Search stays', do: 'Find things to do', trains: 'Find trains' }[tab]}</button></div>
    </form>
    ${tab === 'plan' ? `<div class="stopchips" id="chips" aria-live="polite"></div>
    <details class="planmore" id="pmore"><summary>${icon('plus')} Trains, flights, a fixed event, whose style</summary>
      <div class="pm-grid">
        <label class="f">Trip name<input id="s-title" placeholder="Rajasthan in February"></label>
        <label class="f">How you arrive<input id="s-alabel" placeholder="Train 12955 or flight 6E 211"></label>
        <label class="f">How you leave<input id="s-dlabel" placeholder="Train 12954 or flight 6E 212"></label>
      </div>
      <fieldset class="pm-ev"><legend>A fixed event Raahi plans around (a wedding, a meeting)</legend>
        <div class="pm-grid">
          <label class="f">What<input id="e-title" placeholder="Wedding"></label>
          <label class="f">Where<select id="e-town" data-keep><option value="">Add a place first</option></select></label>
          <label class="f">Starts<input id="e-sd" type="date"></label>
          <label class="f">at<input id="e-st" type="time" value="17:00"></label>
          <label class="f">Ends<input id="e-ed" type="date"></label>
          <label class="f">at<input id="e-et" type="time" value="19:00"></label>
        </div>
      </fieldset>
      ${S.profiles().length > 1 ? `<fieldset class="pm-ev"><legend>Whose travel style to use</legend><div class="row">${S.profiles().map(p => `<label class="chip"><input type="checkbox" class="t-prof" value="${esc(p.id)}" ${p.id === prof.id ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</div></fieldset>` : ''}
    </details>` : ''}
    <p class="small hero-alt"><a href="#/">Back to the travel agent</a></p>`}
  </div></section>


  ${S.settings().live?.on ? `<section class="band" style="padding-bottom:0"><div class="wrap"><a class="card livebanner" href="#/live"><span class="ldot"></span><b>Live travel mode is on.</b> <span class="mute">Open your live view: next stop, food that fits, words to use and help nearby.</span></a></div></section>` : ''}
  ${todayCard(trips)}

  ${trips.length ? `<section class="band"><div class="wrap">
    <h2>Your trips</h2>
    <div class="tripgrid">${trips.map(t => { const id = esc(t.id), first = t.start?.date, away = first ? diffDays(today(), first) : null;
      const href = t.custom ? `#/map/${id}?day=0` : `#/trip/${id}`;
      const when = t.custom ? `${t.custom.days.length} day${t.custom.days.length > 1 ? 's' : ''}${first ? ` from ${fmtDay(first)}` : ''}` : `${fmtDay(t.start.date)} to ${fmtDay(t.end.date)}`;
      const last = t.end?.date || first, total = first && last ? diffDays(first, last) + 1 : 0;
      const soon = away != null && away < 0 && last && diffDays(today(), last) >= 0 ? `Day ${1 - away} of ${total}` : away != null && away >= 0 && away <= 120 ? (away === 0 ? 'Today' : away === 1 ? 'Tomorrow' : `In ${away} days`) : '';
      // A cover photo and the name, like a trip in Airbnb or Apple Photos; everything else is one tap away.
      return `<article class="tcard${last && last < today() ? ' past' : ''}"><a class="tc-a" href="${href}"><span class="tc-fill" style="--h:${[...String(t.title)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7)}"></span>${t.cover ? `<img src="${esc(t.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer" style="view-transition-name:trip-${esc(String(t.id).replace(/[^a-z0-9_-]/gi, ''))}-img">` : ''}
        <span class="tc-txt">${soon ? `<span class="tc-soon">${esc(soon)}</span>` : ''}${nextOpen(t) ? `<span class="tc-open">${esc(nextOpen(t))}</span>` : ''}<b style="view-transition-name:trip-${esc(String(t.id).replace(/[^a-z0-9_-]/gi, ''))}">${esc(t.title)}</b><span>${esc(when)}</span></span></a>
        <button class="icbtn tc-more" type="button" data-tripmore="${id}" aria-label="More for ${esc(t.title)}">${icon('more')}</button></article>`; }).join('')}</div>
  </div></section>` : ''}

  ${!agent && recent.length ? `<section class="band zone"><div class="wrap"><p class="small mute">Recently explored: ${recent.map(t => `<a href="#/explore?p=${esc(encodeURIComponent(toParam({ ...t, region: t.region })))}">${esc(t.name)}</a>`).join(' · ')}</p></div></section>` : ''}

`;

  $('#sample')?.addEventListener('click', () => sample(prof));
  $('#ways')?.addEventListener('click', async () => {
    const v = await sheet({ title: 'More ways to start', cols: 2, items: [
      { value: 'chat', label: 'From a group chat', sub: 'Paste the WhatsApp chat', icon: icon('chat') },
      { href: '#/reels', label: 'From saved reels', sub: 'Paste Instagram links', icon: icon('reel') },
      { href: '#/import', label: 'Map my itinerary', sub: 'Paste a plan you have', icon: icon('route') },
      { href: '#/weekends', label: 'Long weekends', sub: 'Fewest leave days', icon: icon('calendar') },
      { href: '#/?tab=form', label: 'Use a form', sub: 'Fields instead of chat', icon: icon('ticket') }
    ] });
    // A group chat goes straight into the box: Raahi reads who is coming, where and when.
    if (v === 'chat') {
      const box = $('#ask-in'); if (!box) return;
      box.placeholder = 'Paste the group chat here (in WhatsApp: the chat, More, Export chat, Without media)';
      box.focus(); toast('Paste the chat in the box and send it');
      return;
    }
    if (v) go(v);
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-tripmore]'); if (!b) return;
    const id = b.dataset.tripmore;
    sheet({ title: 'This trip', items: [
      { href: `#/map/${id}?day=0`, label: 'Map', sub: 'Each day on real roads', icon: icon('route') },
      { href: `#/kit/${id}`, label: 'Trip kit', sub: 'Bookings, SIM, money, checklist', icon: icon('ticket') },
      { href: `#/eat?trip=${id}&day=0`, label: 'Food', sub: 'Near each day', icon: icon('food') },
      { href: `#/pack/${id}`, label: 'Packing list', sub: 'From weather and places', icon: icon('bag') },
      { href: `#/doc/${id}?print=1`, label: 'PDF', sub: 'Summary, then each day', icon: icon('ticket') }
    ] });
  });
  if (agent) { bindAgent(el, prof, r.query.q || ''); return; }
  const stops = [];
  const drawChips = () => {
    const box = $('#chips'); if (!box) return;
    box.innerHTML = stops.length ? stops.map((p, i) => `<span class="chip stopchip" draggable="true" data-i="${i}"><b class="sn">${i + 1}</b>${esc(p.name)}${i ? `<button type="button" data-up="${i}" aria-label="Visit ${esc(p.name)} earlier">${icon('back')}</button>` : ''}<button type="button" data-rm="${i}" aria-label="Remove ${esc(p.name)}">${icon('close')}</button></span>`).join('<span class="sarrow" aria-hidden="true"></span>') + `<span class="small">${stops.length > 1 ? 'Drag to change the order. ' : ''}Add more places, then press Plan trip.</span>`
      : '<span class="small">Add one place or several. Raahi splits the nights between them and plans each day.</span>';
    const ev = $('#e-town');
    if (ev) { const v = ev.value; ev.innerHTML = stops.length ? stops.map(p => `<option value="${esc(slug(p.name))}">${esc(p.name)}</option>`).join('') : '<option value="">Add a place first</option>'; if (stops.some(p => slug(p.name) === v)) ev.value = v; }
  };
  const where = $('#s-where');
  attach(where, p => { if (tab === 'plan') { if (!stops.some(s => s.name === p.name)) stops.push(p); where.value = ''; delete where.dataset.place; drawChips(); } });
  attach($('#s-from'), null); attach($('#s-to'), null);
  const chips = $('#chips');
  if (chips) {
    drawChips();
    chips.addEventListener('click', e => {
      const rm = e.target.closest('[data-rm]'); if (rm) { stops.splice(+rm.dataset.rm, 1); drawChips(); return; }
      const up = e.target.closest('[data-up]'); if (up) { const i = +up.dataset.up; [stops[i - 1], stops[i]] = [stops[i], stops[i - 1]]; drawChips(); }
    });
    let dragI = null;
    chips.addEventListener('dragstart', e => { const c = e.target.closest('.stopchip'); if (c) { dragI = +c.dataset.i; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; } });
    chips.addEventListener('dragover', e => { if (dragI != null && e.target.closest('.stopchip')) e.preventDefault(); });
    chips.addEventListener('drop', e => { const c = e.target.closest('.stopchip'); if (dragI == null || !c) return; e.preventDefault(); const [m] = stops.splice(dragI, 1); stops.splice(+c.dataset.i, 0, m); dragI = null; drawChips(); });
    chips.addEventListener('dragend', () => { dragI = null; chips.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); });
  }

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
      const val = id => ($(id)?.value || '').trim();
      const events = [];
      if (val('#e-title') || val('#e-sd')) {
        const ev = { id: S.uid(), title: val('#e-title') || 'Event', town: val('#e-town') || ids[0], startDate: val('#e-sd') || d1, startTime: val('#e-st') || '17:00', endDate: val('#e-ed') || val('#e-sd') || d1, endTime: val('#e-et') || '19:00', prepHrs: 2 };
        if (ev.endDate < ev.startDate) { toast('The event ends before it starts'); return; }
        events.push(ev);
      }
      const profs = $$('.t-prof').filter(c => c.checked).map(c => c.value);
      const t1 = val('#s-t1') || '10:00', t2 = val('#s-t2') || '18:00';
      const trip = {
        id: S.uid(), title: val('#s-title') || `${stops.map(s => s.name).join(', ')} trip`, created: Date.now(),
        dests: stops.map(s => ({ name: s.name, lat: s.lat, lng: s.lng, region: s.region, type: s.type, label: s.label })),
        start: { date: d1, time: t1, town: ids[0], label: val('#s-alabel') }, end: { date: d2, time: t2, town: ids[ids.length - 1], label: val('#s-dlabel') },
        towns: ids, nights: [], events, travellers: n, pace: $('#s-pace').value, profileIds: profs.length ? profs : [prof.id],
        home: prof.homeGeo?.lat != null ? { name: prof.homeGeo.name, lat: prof.homeGeo.lat, lng: prof.homeGeo.lng, region: prof.homeGeo.region || '' } : null,
        // One step: the trip page suggests the nights and builds the plan straight away. Edit setup is there after.
        quick: true, outDate: t1 < '12:00' ? addDays(d1, -1) : d1, retDate: d2
      };
      S.saveTrip(trip); go(`#/trip/${trip.id}`);
    } catch (err) { toast(`${err.message || 'Place search is busy'}. Try again in a minute.`); } finally { btn.disabled = false; }
  });

}

function sample(prof) {
  {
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
      home: { name: 'Mumbai', lat: 19.076, lng: 72.8777, region: 'Maharashtra, India' },
      outDate: '2027-02-19', retDate: '2027-02-24', travellers: 2, pace: 'medium', profileIds: [prof.id]
    };
    S.saveTrip(trip); go(`#/trip/${trip.id}`);
  }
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
    return `<div class="card today"><p class="small mute">Today on your trip</p><h3>${esc(t.title)}: Day ${di + 1}</h3>${next}<div class="row" style="gap:6px;flex-wrap:wrap"><a class="btn sm" href="#/live?trip=${id}">Go live</a><a class="ghost sm" href="#/kit/${id}">Bookings</a><a class="ghost sm" href="#/map/${id}?day=${di}">Today's map</a><a class="ghost sm" href="#/eat?trip=${id}&day=${di}&open=1">Food open now</a><a class="ghost sm" href="#/pack/${id}">Packing</a></div></div>`;
  }).join('')}</div></section>`;
}
