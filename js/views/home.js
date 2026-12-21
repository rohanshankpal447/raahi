import * as S from '../store.js';
import { esc, $, fmtDay, addDays, today, toast } from '../ui.js';
import { listPacks, getPack } from '../packs.js';
import { go } from '../app.js';

const MON = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export async function render(el, r) {
  const prof = S.active();
  const packs = await listPacks();
  const q = r.query;
  const start = q.start || addDays(today(), 30), end = q.end || addDays(start, 4);
  const trips = S.trips();

  el.innerHTML = `
  <section class="hero"><div class="wrap">
    <h1>Plan a trip that fits how you travel</h1>
    <p>Tell Raahi where and when. It builds a day-by-day plan around your pace and interests, and every choice has a <b>Why</b> you can open and overrule.</p>
    <form class="search" id="sf" autocomplete="off">
      <label>Destination<select id="s-pack">${packs.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}<option value="__other">Somewhere else</option></select></label>
      <label>Arrive<input id="s-start" type="date" value="${esc(start)}" required></label>
      <label>Leave<input id="s-end" type="date" value="${esc(end)}" required></label>
      <label>Travellers<input id="s-n" type="number" min="1" max="12" value="2"></label>
      <label>Pace<select id="s-pace">${['light', 'medium', 'intense'].map(p => `<option ${p === prof.pace ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <div class="go"><button class="btn" type="submit">Plan trip</button></div>
    </form>
    <p class="small" style="margin-top:12px"><button class="ghost" id="sample" type="button" style="color:#fff;border-color:rgba(255,255,255,.5)">See a sample: Bundi wedding with Ranthambore and Chittorgarh</button></p>
  </div></section>

  ${!prof.quizDone ? `<section class="band" style="padding-bottom:0"><div class="wrap"><div class="card row" style="justify-content:space-between"><span><b>Plans fit better once Raahi knows your style.</b> <span class="mute">Seven questions, under a minute.</span></span><a class="btn ind" href="#/profile?quiz=1">Set my travel style</a></div></div></section>` : ''}

  ${trips.length ? `<section class="band"><div class="wrap">
    <h2>Your trips</h2>
    <div class="grid g3">${trips.map(t => `<a class="card" style="text-decoration:none;color:inherit" href="#/trip/${esc(t.id)}">
      <h3>${esc(t.title)}</h3><p class="mute small">${esc(fmtDay(t.start.date))} to ${esc(fmtDay(t.end.date))} · ${esc(t.travellers)} travellers · ${esc(t.pace)}</p></a>`).join('')}</div>
  </div></section>` : ''}

  <section class="band zone"><div class="wrap">
    <h2>Destinations ready to plan</h2>
    <p class="mute">Each destination is a curated pack: places with opening hours, best time of day, hidden gems, drive times and booking rules. More are added through chat with Claude or from the <a href="#/about">How this works</a> page.</p>
    <div class="grid g3">${packs.map(p => `<div class="card"><h3>${esc(p.name)}</h3>
      <p class="mute small">${esc(p.region || '')}${p.bestMonths?.length ? ' · best ' + p.bestMonths.map(m => MON[m]).join(', ') : ''}${p.custom ? ' · imported' : ''}</p>
      <button class="ghost sm" data-pick="${esc(p.id)}" type="button">Plan here</button></div>`).join('')}</div>
  </div></section>

  <section class="band"><div class="wrap grid g3">
    <div><h3>Long weekends</h3><p class="mute">See which 2027 holidays give you 4 or 5 days off for 1 or 2 days of leave.</p><a class="ghost" href="#/weekends">Find long weekends</a></div>
    <div><h3>Train or flight?</h3><p class="mute">Compare door-to-door time, cost and daylight lost, and see when IRCTC bookings open.</p><a class="ghost" href="#/travel">Compare</a></div>
    <div><h3>Split costs</h3><p class="mute">Track who paid what on a trip and settle up through UPI.</p><a class="ghost" href="#/split">Open splitter</a></div>
  </div></section>`;

  $('#sample').addEventListener('click', () => {
    const trip = {
      id: S.uid(), packId: 'hadoti', title: 'Bundi wedding (sample)', created: Date.now(),
      start: { date: '2027-02-20', time: '09:20', town: 'swm', label: 'Sawai Madhopur Jn by 12955' },
      end: { date: '2027-02-24', time: '22:10', town: 'kota', label: 'Kota Jn by 12954' },
      towns: ['swm', 'bundi', 'cor'], nights: ['swm', 'bundi', 'cor', 'bundi'],
      routeNotes: ['Ranthambore first because the overnight train lands there.', 'Chittorgarh gets a night for the 7 PM light and sound show.', 'The wedding fixes Tuesday night in Bundi.'],
      events: [{ id: S.uid(), title: 'Wedding', town: 'bundi', startDate: '2027-02-23', startTime: '17:00', endDate: '2027-02-24', endTime: '19:00', prepHrs: 2 }],
      outDate: '2027-02-19', retDate: '2027-02-24', travellers: 2, pace: 'medium', profileIds: [prof.id]
    };
    S.saveTrip(trip); go(`#/trip/${trip.id}`);
  });
  el.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => { $('#s-pack').value = b.dataset.pick; $('#s-start').focus(); }));
  $('#sf').addEventListener('submit', async e => {
    e.preventDefault();
    const packId = $('#s-pack').value;
    if (packId === '__other') { go('#/about?want=pack'); return; }
    const s = $('#s-start').value, en = $('#s-end').value;
    if (en < s) { toast('Leave date is before arrive date'); return; }
    const pack = await getPack(packId);
    const loop = pack.loop || pack.towns.map(t => t.id);
    const trip = {
      id: S.uid(), packId, title: `${pack.name.split(':')[0]} trip`, created: Date.now(),
      start: { date: s, time: '09:00', town: loop[0], label: '' },
      end: { date: en, time: '20:00', town: loop[0], label: '' },
      towns: loop.filter(id => pack.places.some(p => p.town === id && p.prio >= 2 && !p.onRoute)).slice(0, 3),
      events: [], nights: [], travellers: +$('#s-n').value || 1, pace: $('#s-pace').value, profileIds: [prof.id]
    };
    S.saveTrip(trip);
    go(`#/trip/${trip.id}/setup`);
  });
}
