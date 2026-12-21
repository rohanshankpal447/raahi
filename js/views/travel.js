import * as S from '../store.js';
import { esc, $, $$, fmtDay, fmtLong, addDays, today, inr, whyChip } from '../ui.js';
import { flightSites, trainSites, trainWindows, gcal } from '../links.js';
import { listPacks, getPack } from '../packs.js';

export async function render(el, r) {
  const prof = S.active();
  const packs = await listPacks();
  const packId = r.query.pack || packs[0]?.id;
  const pack = packId ? await getPack(packId).catch(() => null) : null;
  const tab = r.query.tab || 'flights';
  const dep = r.query.dep || addDays(today(), 30), ret = r.query.ret || addDays(dep, 5);

  el.innerHTML = `
  <section class="hero"><div class="wrap">
    <h1>Flights and trains</h1>
    <p>Search once and open the same search on each site. Raahi compares modes on what matters for a short trip: hours door to door, cost per person and daylight lost.</p>
    <div class="tabs" role="tablist">${['flights', 'trains', 'compare', 'windows'].map(t => `<button type="button" role="tab" data-tab="${t}" class="${t === tab ? 'on' : ''}">${{ flights: 'Flights', trains: 'Trains', compare: 'Which mode', windows: 'Booking windows' }[t]}</button>`).join('')}</div>
    <div id="pane"></div>
  </div></section>
  <section class="band"><div class="wrap" id="below"></div></section>`;

  const pane = $('#pane'), below = $('#below');
  const show = t => {
    $$('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    if (t === 'flights') flights(pane, below, prof, dep, ret);
    if (t === 'trains') trains(pane, below, prof, pack, dep);
    if (t === 'compare') compare(pane, below, packs, pack);
    if (t === 'windows') windows(pane, below, dep);
  };
  $$('[data-tab]').forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
  show(tab);
}

function flights(pane, below, prof, dep, ret) {
  pane.innerHTML = `<form class="search" id="ff">
    <label>From<input id="f-from" value="${esc(prof.homeAir || 'BOM')}" maxlength="3" required></label>
    <label>To<input id="f-to" value="JAI" maxlength="3" required></label>
    <label>Depart<input id="f-dep" type="date" value="${esc(dep)}" required></label>
    <label>Return<input id="f-ret" type="date" value="${esc(ret)}"></label>
    <label>Adults<input id="f-ad" type="number" min="1" max="9" value="1"></label>
    <label>Cabin<select id="f-cab"><option value="economy">Economy</option><option value="premiumeconomy">Premium economy</option><option value="business">Business</option></select></label>
    <div class="go"><button class="btn" type="submit">Search flights</button></div>
  </form><p class="small" style="opacity:.85">Use airport codes: BOM Mumbai, JAI Jaipur, UDR Udaipur, DEL Delhi. Leave Return empty for one way.</p>`;
  below.innerHTML = '<p class="mute">Results open on each site with your search filled in. Live fares inside Raahi need a partner API; see How this works.</p>';
  $('#ff').addEventListener('submit', e => {
    e.preventDefault();
    const f = { from: $('#f-from').value.trim().toUpperCase(), to: $('#f-to').value.trim().toUpperCase(), dep: $('#f-dep').value, ret: $('#f-ret').value, adults: +$('#f-ad').value || 1, cabin: $('#f-cab').value };
    below.innerHTML = `<h2>${esc(f.from)} to ${esc(f.to)}, ${esc(fmtDay(f.dep))}${f.ret ? ' and back ' + esc(fmtDay(f.ret)) : ''}</h2>
      <div class="grid g3">${flightSites.map(s => `<a class="card" style="text-decoration:none;color:inherit" href="${esc(s.url(f))}" target="_blank" rel="noopener"><h3>${esc(s.name)}</h3><p class="small mute">Open this search</p></a>`).join('')}</div>
      <p class="small mute" style="margin-top:12px">Tip: compare the final payable amount (after convenience fees) on the last step of each site, not the first listed fare.</p>`;
  });
}

function trains(pane, below, prof, pack, dep) {
  pane.innerHTML = `<form class="search" id="tf">
    <label>From station<input id="t-from" value="${esc(prof.homeRail || 'MMCT')}" required></label>
    <label>To station<input id="t-to" value="${esc(pack?.towns?.[0]?.rail || 'KOTA')}" required></label>
    <label>Journey date<input id="t-date" type="date" value="${esc(addDays(dep, -1))}" required></label>
    <div class="go"><button class="btn" type="submit">Check trains</button></div>
  </form>`;
  const draw = (from, to, date) => {
    const w = trainWindows(date), now = today();
    const list = (pack?.trains || []);
    below.innerHTML = `<div class="grid g2">
      <div class="card"><h3>When can you book? ${whyChip(['Indian Railways opens general bookings 60 days before the journey date at 08:00.', 'Since January 2026 only Aadhaar-verified IRCTC accounts can book online on the opening day.', 'Tatkal opens the day before the journey: 10:00 for AC classes, 11:00 for non-AC.'])}</h3>
        <p><b>General quota:</b> ${esc(fmtLong(w.general.date))}, 08:00 ${w.general.date <= now ? '<span class="chip acc">Open now</span>' : ''}</p>
        <p><b>Tatkal:</b> ${esc(fmtLong(w.tatkalAC.date))}, 10:00 AC / 11:00 non-AC</p>
        <div class="row">${w.general.date > now ? `<a class="ghost" href="${esc(gcal(`IRCTC opens: ${from} to ${to}`, w.general.date, '07:55', 30, 'Log in a few minutes early'))}" target="_blank" rel="noopener">Add reminder</a>` : ''}${trainSites.map(s => `<a class="ghost" href="${esc(s.url({ from, to }))}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('')}</div>
      </div>
      <div class="card"><h3>Trains in the ${esc(pack?.name.split(':')[0] || 'destination')} pack</h3>
        ${list.length ? `<div class="scroll"><table><thead><tr><th>Train</th><th>From</th><th>Dep</th><th>To</th><th>Arr</th></tr></thead><tbody>${list.map(x => `<tr><td><b>${esc(x.no)}</b><br><span class="small mute">${esc(x.name)}</span></td><td>${esc(x.from)}</td><td>${esc(x.dep)}</td><td>${esc(x.to)}</td><td>${esc(x.arr)}${x.arr < x.dep ? ' +1' : ''}</td></tr>`).join('')}</tbody></table></div><p class="small mute">Timings from public timetables; confirm running days on IRCTC.</p>` : '<p class="mute">No train list in this pack yet.</p>'}
      </div></div>`;
  };
  $('#tf').addEventListener('submit', e => { e.preventDefault(); draw($('#t-from').value.trim().toUpperCase(), $('#t-to').value.trim().toUpperCase(), $('#t-date').value); });
  draw($('#t-from').value, $('#t-to').value, $('#t-date').value);
}

function compare(pane, below, packs, pack) {
  pane.innerHTML = `<label class="f" style="max-width:420px;color:#fff">Destination<select id="c-pack">${packs.map(p => `<option value="${esc(p.id)}" ${p.id === pack?.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>`;
  $('#c-pack').addEventListener('change', e => location.hash = `#/travel?tab=compare&pack=${e.target.value}`);
  const c = pack?.compare;
  if (!c) { below.innerHTML = '<p class="mute">This destination has no mode comparison yet.</p>'; return; }
  const mx = { hrs: Math.max(...c.rows.map(x => x.hrs)), cost: Math.max(...c.rows.map(x => x.cost)), lost: Math.max(1, ...c.rows.map(x => x.lost)) };
  const bar = (l, v, m, txt, acc) => `<div class="mb"><span>${l}</span><div class="bar ${acc ? 'acc' : ''}"><i style="width:${Math.max(2, v / m * 100)}%"></i></div><span>${txt}</span></div>`;
  below.innerHTML = `<h2>From ${esc(c.from)}: shorter bars are better</h2>
    <div class="grid" style="gap:12px">${c.rows.map(x => `<div class="mode ${x.best ? 'best' : ''}"><div><h3>${esc(x.mode)} ${x.best ? '<span class="chip acc">Pick</span>' : ''}</h3><p class="small mute">${esc(x.note)}</p></div><div>
      ${bar('Hours one way', x.hrs, mx.hrs, '~' + x.hrs + ' h', x.best)}${bar('Cost per person', x.cost, mx.cost, inr(x.cost), x.best)}${bar('Daylight lost', x.lost, mx.lost, x.lost + ' h', x.best)}</div></div>`).join('')}</div>
    <p class="small mute" style="margin-top:10px">${esc(c.caveat || '')}</p>`;
}

function windows(pane, below, dep) {
  pane.innerHTML = `<form class="search" id="wf"><label>Journey date<input id="w-date" type="date" value="${esc(dep)}"></label><div class="go"><button class="btn" type="submit">Show windows</button></div></form>`;
  const draw = d => {
    const w = trainWindows(d);
    below.innerHTML = `<div class="grid g3">
      <div class="card"><h3>Train, general quota</h3><p>${esc(fmtLong(w.general.date))} at 08:00</p><a class="ghost sm" href="${esc(gcal('IRCTC opens', w.general.date, '07:55'))}" target="_blank" rel="noopener">Remind me</a></div>
      <div class="card"><h3>Train, Tatkal</h3><p>${esc(fmtLong(w.tatkalAC.date))}: 10:00 AC, 11:00 non-AC</p></div>
      <div class="card"><h3>Ranthambore safari</h3><p>Advance quota about 90 days ahead: ${esc(fmtLong(addDays(d, -90)))}. Tatkal ${esc(fmtLong(addDays(d, -7)))} at 11:00.</p></div>
    </div>`;
  };
  $('#wf').addEventListener('submit', e => { e.preventDefault(); draw($('#w-date').value); });
  draw(dep);
}
