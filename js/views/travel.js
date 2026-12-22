// Skyscanner-style search across your flight and train sites, live fares with a key, and a mode comparison.
import * as S from '../store.js';
import { esc, $, $$, fmtDay, fmtLong, addDays, today, inr, whyChip, toast, fresh } from '../ui.js';
import { trainWindows, gcal } from '../links.js';
import { attach, resolve } from '../live/ac.js';
import { fromParam, toParam, km as dist, searchPlaces } from '../live/geo.js';
import { hubs as osmHubs } from '../live/osm.js';
import { hubs as wdHubs } from '../live/wikidata.js';
import { cheapFares } from '../live/partners.js';
import * as C from '../connectors.js';
import { go } from '../app.js';
import { modes } from '../live/modes.js';

const TABS = [['flights', 'Flights'], ['trains', 'Trains'], ['compare', 'Which mode'], ['windows', 'Booking windows']];
// Wikidata first (one quick query each), OpenStreetMap if that fails. Only good answers are kept for the session.
const hubCache = {};
async function hubs(lat, lng) {
  try { const h = await wdHubs(lat, lng); if (h.airports.length || h.stations.length) return h; } catch { /* next source */ }
  return osmHubs(lat, lng);
}
async function getHubs(p, known) {
  const k = toParam(p);
  if (hubCache[k]) return hubCache[k];
  if (known?.airports?.length || known?.stations?.length) return (hubCache[k] = { airports: known.airports || [], stations: known.stations || [] });
  try { const h = await hubs(p.lat, p.lng); if (h.airports.length || h.stations.length) hubCache[k] = h; return h; }
  catch { return { airports: [], stations: [], failed: true }; }
}
// Airports and stations a trip already found while it was built.
function knownHubs(p) {
  try {
    const c = JSON.parse(localStorage.getItem('raahi.cache') || '{}');
    const t = Object.values(c).map(x => x.v?.town).find(x => x && x.name === p.name && Math.abs(x.lat - p.lat) < 0.05 && Math.abs(x.lng - p.lng) < 0.05);
    return t ? { airports: t.airports, stations: t.stations } : null;
  } catch { return null; }
}

export async function render(el, r) {
  el = fresh(el);
  const q = r.query, prof = S.active();
  const trip = q.trip ? S.getTrip(q.trip) : null;
  let to = fromParam(q.to) || (trip?.dests?.[0] ? { ...trip.dests[0] } : null);
  let from = fromParam(q.from) || (trip?.home?.lat != null ? { ...trip.home } : null);
  if (!from && prof.home) { try { from = prof.homeGeo?.name === prof.home ? prof.homeGeo : (await searchPlaces(prof.home, 1))[0]; if (from) { prof.homeGeo = from; S.upsertProfile(prof); } } catch {} }
  const tab = TABS.some(t => t[0] === q.tab) ? q.tab : 'flights';
  const dep = q.dep || trip?.outDate || trip?.start?.date || addDays(today(), 30);
  const ret = q.ret ?? (trip?.retDate || trip?.end?.date || '');
  const n = +(q.n || trip?.travellers || 1);

  el.innerHTML = `
  <section class="hero"><div class="wrap">
    <h1>Flights and trains</h1>
    <p>One search across the sites you choose, live fares when you add a key, and a plain comparison of time, cost and daylight lost.</p>
    <form class="search" id="tf" autocomplete="off">
      <label>From<input id="t-from" value="${esc(from?.name || '')}" placeholder="Your city" required></label>
      <label>To<input id="t-to" value="${esc(to?.name || '')}" placeholder="Any town" required></label>
      <label>Depart<input id="t-dep" type="date" value="${esc(dep)}" required></label>
      <label>Return<input id="t-ret" type="date" value="${esc(ret)}"></label>
      <label>Travellers<input id="t-n" type="number" min="1" max="9" value="${esc(n)}"></label>
      <div class="go"><button class="btn" type="submit">Search</button></div>
    </form>
    <div class="tabs" role="tablist" style="margin-top:14px">${TABS.map(([id, l]) => `<button type="button" role="tab" data-tab="${id}" class="${id === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
  </div></section>
  <section class="band"><div class="wrap" id="below"><div class="card loading">Pick where from and where to.</div></div></section>`;

  if (from) $('#t-from').dataset.place = JSON.stringify(from);
  if (to) $('#t-to').dataset.place = JSON.stringify(to);
  attach($('#t-from'), null); attach($('#t-to'), null);
  const params = (o = {}) => `#/travel?${new URLSearchParams({ ...(from ? { from: toParam(from) } : {}), ...(to ? { to: toParam(to) } : {}), dep: $('#t-dep').value, ret: $('#t-ret').value, n: $('#t-n').value, tab, ...o })}`;
  $('#tf').addEventListener('submit', async e => {
    e.preventDefault();
    const [a, b] = await Promise.all([resolve($('#t-from')), resolve($('#t-to'))]);
    if (!a || !b) { toast('Pick both places'); return; }
    from = a; to = b; go(params());
  });
  $$('[data-tab]').forEach(b => b.addEventListener('click', () => go(params({ tab: b.dataset.tab }))));
  if (!from || !to) return;

  const below = $('#below');
  below.innerHTML = '<div class="card loading">Finding the nearest airports and stations.</div>';
  // One after the other: the public servers turn away several queries at once from the same browser.
  const hf = await getHubs(from, knownHubs(from));
  const ht = await getHubs(to, knownHubs(to));
  if (hf.failed || ht.failed) { below.innerHTML = `<div class="card"><p>The map servers that list airports and stations did not answer.</p><p><button class="btn" type="button" id="retry">Try again</button></p></div>`; $('#retry').addEventListener('click', () => render(el, r)); return; }
  const ctx = { link: t => params({ tab: t }), from, to, hf, ht, dep: $('#t-dep').value, ret: $('#t-ret').value, n: +$('#t-n').value || 1, prof };
  if (tab === 'flights') flights(below, ctx);
  if (tab === 'trains') trains(below, ctx);
  if (tab === 'compare') compare(below, ctx);
  if (tab === 'windows') windows(below, ctx);
}

// Airport fields are free text: the nearest airports are suggested, and any IATA code or city can be typed.
const airportSel = (id, list) => `<input id="${id}" list="${id}-l" value="${esc(list[0]?.iata || '')}" placeholder="Code or city, e.g. JAI" autocomplete="off" spellcheck="false" style="text-transform:uppercase"><datalist id="${id}-l">${list.map(a => `<option value="${esc(a.iata)}">${esc(a.name)}, ${esc(a.km)} km</option>`).join('')}</datalist>`;
// Turn what was typed into an IATA code: a code as is, a city name via its nearest airport.
async function toIata(input) {
  const raw = input.value.trim();
  const code = /^[A-Za-z]{3}\b/.exec(raw)?.[0];
  if (code && (raw.length === 3 || /^[A-Za-z]{3}\s/.test(raw))) { input.value = code.toUpperCase(); return code.toUpperCase(); }
  if (raw.length < 3) return '';
  const p = (await searchPlaces(raw, 1).catch(() => []))[0];
  if (!p) return '';
  const h = await getHubs(p);
  const a = h.airports[0];
  if (a) { input.value = a.iata; toast(`${p.name}: nearest airport ${a.iata}, ${a.name}`); return a.iata; }
  toast(`No airport found near ${p.name}`); return '';
}

async function flights(below, c) {
  const none = !c.hf.airports.length ? c.from.name : !c.ht.airports.length ? c.to.name : '';
  const provs = C.list('flights', 'link');
  below.innerHTML = `${none ? `<p class="small mute">No airport with scheduled flights found near ${esc(none)}. Type a code or a bigger city in the box, or see <a href="${esc(c.link('trains'))}">trains</a>.</p>` : ''}<div class="row filt">
      <label class="f">From airport${airportSel('a-from', c.hf.airports)}</label>
      <label class="f">To airport ${whyChip([`Nearest airports to ${c.to.name}, with distance to the town centre. A farther airport can be cheaper: switch to compare.`])}${airportSel('a-to', c.ht.airports)}</label>
      <label class="f">Cabin<select id="a-cab"><option value="economy">Economy</option><option value="premiumeconomy">Premium economy</option><option value="business">Business</option></select></label>
    </div>
    <div id="fl-sites"></div><div id="fl-live"></div>`;
  const draw = async () => {
    if (!$('#a-from') || !$('#a-to')) return; // the page changed while a lookup was running
    const f = { from: $('#a-from').value.trim().toUpperCase(), to: $('#a-to').value.trim().toUpperCase(), dep: c.dep, ret: c.ret, adults: c.n, cabin: $('#a-cab').value };
    if (!/^[A-Z]{3}$/.test(f.from) || !/^[A-Z]{3}$/.test(f.to)) { $('#fl-sites').innerHTML = '<p class="mute">Pick or type both airports to see flights.</p>'; $('#fl-live').innerHTML = ''; return; }
    if (f.from === f.to) { $('#fl-sites').innerHTML = '<p class="mute">Both airports are the same. Change one of them.</p>'; $('#fl-live').innerHTML = ''; return; }
    $('#fl-sites').innerHTML = `<h2>${esc(f.from)} to ${esc(f.to)}, ${esc(fmtDay(f.dep))}${f.ret ? ' and back ' + esc(fmtDay(f.ret)) : ''}</h2>
      <div class="grid g4">${provs.map(s => `<a class="card prov" href="${esc(s.url(f))}" target="_blank" rel="noopener"><h3>${esc(s.name)}</h3><p class="small mute">Open this search</p></a>`).join('')}</div>
      <p class="small mute" style="margin-top:10px">Compare the final payable amount after convenience fees, not the first listed fare.</p>`;
    const live = $('#fl-live');
    if (!C.cfg().keys.travelpayouts || !C.isOn('flights', 'travelpayouts')) { live.innerHTML = `<p class="small mute" style="margin-top:14px">Want fares inside Raahi? Add a free Travelpayouts token in <a href="#/settings">Connectors</a>.</p>`; return; }
    live.innerHTML = '<div class="card loading">Loading recent fares.</div>';
    try {
      let fares = await cheapFares(f.from, f.to, f.dep, f.ret);
      let sort = 'price';
      const paint = () => {
        const list = fares.slice().sort(sort === 'price' ? (a, b) => a.price - b.price : sort === 'time' ? (a, b) => (a.mins || 1e9) - (b.mins || 1e9) : (a, b) => a.stops - b.stops || a.price - b.price);
        live.innerHTML = `<h2 style="margin-top:20px">Recent fares ${whyChip(['Fares travellers found on Aviasales in the last few days, cached by Travelpayouts. Confirm the live price on the booking page.'])}</h2>
          <div class="row" style="margin-bottom:10px"><label class="f">Sort<select id="fs"><option value="price">Cheapest</option><option value="time">Fastest</option><option value="stops">Fewest stops</option></select></label></div>
          ${list.length ? `<div class="grid" style="gap:8px">${list.map(x => `<div class="settle"><span><b>${esc(inr(x.price))}</b> per person · ${esc(x.flight)} · ${esc(x.stops ? x.stops + ' stop' + (x.stops > 1 ? 's' : '') : 'non-stop')}${x.mins ? ` · ${Math.floor(x.mins / 60)} h ${x.mins % 60} m` : ''}<br><span class="small mute">${esc(x.dep ? new Date(x.dep).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '')}</span></span>${x.url ? `<a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener">Book</a>` : ''}</div>`).join('')}</div>` : '<p class="mute">No recent fares cached for this route and date.</p>'}`;
        $('#fs').value = sort; $('#fs').addEventListener('change', e => { sort = e.target.value; paint(); });
      };
      paint();
    } catch (e) { live.innerHTML = `<p class="small mute">Live fares did not load: ${esc(e.message)}</p>`; }
  };
  $('#a-cab').addEventListener('change', draw);
  ['#a-from', '#a-to'].forEach(id => $(id).addEventListener('change', async e => { await toIata(e.target); draw(); }));
  draw();
}

function trains(below, c) {
  const provs = C.list('trains', 'link');
  const w = trainWindows(c.dep);
  const sf = c.hf.stations, st = c.ht.stations;
  below.innerHTML = `<div class="grid g2">
    <div class="card"><h3>Stations near ${esc(c.from.name)}</h3>${sf.length ? `<ul class="clean">${sf.map(s => `<li>${s.code ? `<b>${esc(s.code)}</b> ` : ''}${esc(s.name)} · ${esc(s.km)} km</li>`).join('')}</ul>` : '<p class="small mute">None within 35 km.</p>'}</div>
    <div class="card"><h3>Stations near ${esc(c.to.name)}</h3>${st.length ? `<ul class="clean">${st.map(s => `<li>${s.code ? `<b>${esc(s.code)}</b> ` : ''}${esc(s.name)} · ${esc(s.km)} km</li>`).join('')}</ul>` : '<p class="small mute">None within 35 km.</p>'}</div>
  </div>
  <div class="grid g3" style="margin-top:14px">${provs.map(p => `<a class="card prov" href="${esc(p.url({ from: sf[0]?.name || c.from.name, to: st[0]?.name || c.to.name }))}" target="_blank" rel="noopener"><h3>${esc(p.name)}</h3><p class="small mute">${p.id === 'irctc' ? 'Book with your IRCTC login' : p.id === 'redbus' ? 'Buses on this route, often the only direct option' : 'Train list and timings'}</p></a>`).join('')}</div>
  <div class="card" style="margin-top:14px"><h3>When bookings open for ${esc(fmtDay(c.dep))} ${whyChip(['Indian Railways opens reservations 60 days before the journey at 08:00; only Aadhaar-verified IRCTC accounts can book on the opening day.', 'Tatkal opens the day before: 10:00 for AC classes and 11:00 for non-AC.'])}</h3>
    <p>General quota: <b>${esc(fmtLong(w.general.date))}, 08:00</b> ${w.general.date > today() ? `<a class="ghost sm" href="${esc(gcal('IRCTC opens', w.general.date, '07:55', 30, 'Book at irctc.co.in'))}" target="_blank" rel="noopener">Remind me</a>` : '<span class="chip acc">Open now</span>'}<br>Tatkal: ${esc(fmtDay(w.tatkalAC.date))}, 10:00 AC and 11:00 non-AC</p>
    <p class="small mute">IRCTC does not accept prefilled searches from other sites, so station codes are shown above to type in.</p></div>`;
}

function compare(below, c) {
  const kmAir = dist(c.from, c.to);
  const rows = modes(kmAir, c);
  let sort = 'balance';
  const paint = () => {
    const best = rows.slice().sort((a, b) => (a.hrs / 4 + a.cost / 2000 + a.lost / 3 - a.conv) - (b.hrs / 4 + b.cost / 2000 + b.lost / 3 - b.conv))[0];
    const list = rows.slice().sort(sort === 'time' ? (a, b) => a.hrs - b.hrs : sort === 'cost' ? (a, b) => a.cost - b.cost : sort === 'day' ? (a, b) => a.lost - b.lost : (a, b) => (a === best ? -1 : b === best ? 1 : a.hrs - b.hrs));
    below.innerHTML = `<h2>${esc(c.from.name)} to ${esc(c.to.name)}: about ${Math.round(kmAir * 1.3)} km by road</h2>
      <div class="row" style="margin-bottom:10px"><label class="f">Sort<select id="cs"><option value="balance">Best balance</option><option value="time">Fastest</option><option value="cost">Cheapest</option><option value="day">Least daylight lost</option></select></label></div>
      <div class="tablewrap"><table class="cmp"><thead><tr><th>Mode</th><th>Door to door</th><th>Cost per person</th><th>Saved vs costliest</th><th>Daylight lost</th><th>Comfort</th></tr></thead><tbody>
      ${list.map(x => `<tr class="${x === best ? 'best' : ''}"><td><b>${esc(x.mode)}</b> ${x === best ? '<span class="chip acc">Best balance</span>' : ''} ${whyChip(x.why)}</td><td>${esc(x.hrs)} h</td><td>${esc(inr(x.cost))}</td><td>${x.saved ? esc(inr(x.saved)) : 'none'}</td><td>${esc(x.lost)} h</td><td>${'*'.repeat(x.conv)}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="small mute">Rough estimates from distance, for choosing a mode. Book through the Flights and Trains tabs for real prices.</p>`;
    $('#cs').value = sort; $('#cs').addEventListener('change', e => { sort = e.target.value; paint(); });
  };
  paint();
}

function windows(below, c) {
  const rows = [['Outbound', c.dep], ...(c.ret ? [['Return', c.ret]] : [])].map(([l, d]) => {
    const w = trainWindows(d);
    return `<div class="settle"><span><b>${esc(l)} train, ${esc(fmtLong(d))}</b><br><span class="small mute">General quota ${esc(fmtLong(w.general.date))} 08:00 · Tatkal ${esc(fmtDay(w.tatkalAC.date))} 10:00 AC, 11:00 non-AC</span></span>${w.general.date > today() ? `<a class="ghost sm" href="${esc(gcal(`IRCTC opens: ${l.toLowerCase()} train`, w.general.date, '07:55', 30, 'Book at irctc.co.in'))}" target="_blank" rel="noopener">Remind me</a>` : '<span class="chip acc">Open now</span>'}</div>`;
  }).join('');
  below.innerHTML = `<h2>Booking windows</h2><div class="grid" style="gap:8px">${rows}</div>
    <p class="small mute" style="margin-top:12px">Flights have no opening day, but domestic fares in India usually climb inside 3 weeks of departure. Park safaris and other permits show inside each trip plan.</p>`;
}
