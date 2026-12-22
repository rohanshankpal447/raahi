// Trip kit: everything to do before you go, and everything you booked, in one place.
// A checklist built from the plan, a wallet for confirmations (paste the email or SMS),
// country facts and public holidays for your dates, and what is on while you are there.
import * as S from '../store.js';
import { esc, $, fmtDay, fmtLong, addDays, diffDays, today, toast, copy, loadJSON, fresh } from '../ui.js';
import { loadModel } from './tripmap.js';
import { bookingPlan } from '../booking.js';
import { parseConfirmation } from '../resv.js';
import { countryFacts, holidaysIn } from '../live/country.js';
import { whereIs } from '../live/where.js';
import { trainWindows } from '../links.js';
import * as C from '../connectors.js';
import { icon } from '../icons.js';
import { chatWanted } from '../live/chat.js';
import { briefCached, getBrief, briefHtml } from '../live/brief.js';
import { fillTransit } from '../live/transit.js';
import { travellerProfile } from './trip.js';

const within = (p, ms, fb = null) => Promise.race([p.catch(() => fb), new Promise(r => setTimeout(() => r(fb), ms))]);

export async function render(el, r) {
  const trip = S.getTrip(r.id);
  if (!trip) { el.innerHTML = '<div class="wrap band"><h2>Trip not found</h2><p><a href="#/">Your trips</a></p></div>'; return; }
  el.innerHTML = '<section class="band"><div class="wrap"><div class="card loading"><p>Packing your trip kit.</p></div></div></section>';
  let M = null;
  try { M = await loadModel(trip); } catch (e) { toast(e.message || 'Could not load the trip'); }
  const days = M?.days || [];
  const first = days[0]?.date || trip.start?.date, last = days[days.length - 1]?.date || trip.end?.date || first;
  // Where the trip goes: town, state and country for each base.
  const towns = [];
  days.forEach((d, i) => { const name = M.town(i); if (name && !towns.some(t => t.name === name)) towns.push({ name, from: d.date, stop: d.stops.find(s => s.lat != null) }); });
  await within(Promise.all(towns.map(async t => {
    const reg = (trip.dests || []).find(x => x.name === t.name || t.name.startsWith(x.name))?.region;
    if (reg) { const p = reg.split(',').map(x => x.trim()); t.country = p[p.length - 1]; t.state = p.length > 1 ? p[p.length - 2] : ''; return; }
    const w = t.stop ? await whereIs(t.stop.lat, t.stop.lng) : null;
    t.country = w?.country || (M?.india !== false ? 'India' : ''); t.state = w?.state || '';
  })), 12000);
  towns.forEach(t => { if (t.country == null) t.country = M?.india !== false ? 'India' : ''; });
  draw(fresh(el), trip, M, towns, first, last);
}

function draw(el, trip, M, towns, first, last) {
  const t0 = today();
  const away = first ? diffDays(t0, first) : null;
  const k = (trip.kit ||= { done: {}, extra: [] });
  const resv = (trip.resv ||= []);
  const countries = [...new Set(towns.map(t => t.country).filter(Boolean))];
  const abroad = countries.filter(c => c !== 'India');
  const n = Math.max(1, trip.travellers || 1);

  // The checklist, from the plan itself.
  const items = [];
  const has = kind => resv.some(x => x.kind === kind);
  if (!has('train') && !has('flight')) {
    const w = first && M?.india !== false ? trainWindows(trip.outDate || first) : null;
    items.push({ key: 'getthere', text: 'Book how you get there and back', sub: w ? `Train tickets open ${fmtDay(w.general.date)} at 08:00 (60 days ahead); Tatkal the day before.` : 'Flights, trains and buses side by side.', href: `#/travel?trip=${trip.id}` });
  }
  towns.forEach(t => {
    if (!has('stay')) items.push({ key: `stay:${t.name}`, text: `Book a stay in ${t.name}`, sub: 'Prices from your stay sites, side by side.', href: M?.custom ? (C.list('stays', 'link')[0]?.url({ city: t.name, inD: t.from, outD: addDays(t.from, 1), rooms: Math.ceil(n / 2), adults: n }) || '#/stays') : `#/stays?trip=${trip.id}` });
  });
  const planLike = M?.plan || { days: (M?.days || []).map(d => ({ date: d.date, items: d.stops.filter(s => s.kind !== 'stay' && s.kind !== 'travel').map(s => ({ place: { name: s.name, kind: s.kind, ...(s.place || {}) } })) })) };
  bookingPlan(planLike, t0).ahead.forEach(b => items.push({ key: `book:${b.place.name}`, text: `Book ${b.place.name}${b.by ? ` by ${fmtDay(b.by)}` : ''}`, sub: b.why?.[0] || '', href: b.url || C.list('activities', 'link')[0]?.url({ query: b.place.name }) || '' }));
  towns.forEach(t => items.push({ key: `offline:${t.name}`, text: `Save an offline map of ${t.name}`, sub: 'In the Google Maps app: search the town, tap its name, then Download offline map.', href: C.mapsSearch(t.name) }));
  if (abroad.length) {
    abroad.forEach(c => {
      items.push({ key: `visa:${c}`, text: `Check visa rules for ${c}`, sub: 'For Indian passport holders.', href: C.list('prep', 'link').find(p => p.id === 'passportindex')?.url({}) || '' });
      items.push({ key: `esim:${c}`, text: `Get a data eSIM for ${c}`, sub: 'Set it up at home, switch it on when you land.', href: C.list('prep', 'link').find(p => p.id === 'airalo')?.url({ country: c }) || '' });
    });
    items.push({ key: 'forex', text: 'Carry some local cash and a forex card', sub: 'See today\'s rate in the converter on the trip page.', href: '' });
    items.push({ key: 'insure', text: 'Buy travel insurance', sub: 'Medical cover abroad is expensive without it.', href: '' });
  } else items.push({ key: 'id', text: 'Carry an ID for hotel check-in and monuments', sub: 'Aadhaar, passport or driving licence; foreigners need a passport.', href: '' });
  items.push({ key: 'pack', text: 'Pack, using the trip\'s packing list', sub: 'Built from each day\'s weather and places.', href: `#/pack/${trip.id}` });
  items.push({ key: 'share', text: 'Send the plan to someone at home', sub: 'The PDF has every place and booking as a link.', href: `#/doc/${trip.id}` });
  (k.extra || []).forEach((x, i) => items.push({ key: `x:${i}`, text: x, sub: '', href: '', mine: i }));
  const doneN = items.filter(x => k.done[x.key]).length;

  const statusLinks = x => C.list('status', 'link').filter(p => (p.for === 'train' && x.train) || (p.for === 'pnr' && x.pnr) || (p.for === 'flight' && x.flight))
    .map(p => `<a class="ghost sm" href="${esc(p.url(x))}" target="_blank" rel="noopener">${esc(p.name)}</a>`).join('');

  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <p class="small mute"><a href="${esc(M?.back || '#/')}">${esc(trip.title)}</a> / Trip kit</p>
    <h1>Trip kit</h1>
    <p class="kit-count">${away == null ? '' : away > 1 ? `<b>${away}</b> days to go` : away === 1 ? '<b>Tomorrow</b>' : away === 0 ? '<b>Today</b>, have a great trip' : last && last >= t0 ? '<b>On the road</b>' : 'This trip is over'}${first ? ` · ${esc(fmtLong(first))}${last && last !== first ? ` to ${esc(fmtLong(last))}` : ''}` : ''}</p>
    <div class="kit-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${items.length}" aria-valuenow="${doneN}" aria-label="Checklist progress"><i style="width:${items.length ? Math.round(doneN / items.length * 100) : 0}%"></i></div>
    <p class="small mute">${doneN} of ${items.length} done</p>
  </div></section>
  <section class="band"><div class="wrap kit-grid">
    <div class="card"><h3>${icon('check')} Before you go</h3>
      <ul class="kit-list">${items.map(x => `<li class="${k.done[x.key] ? 'done' : ''}"><button type="button" class="lv-tick" data-kit="${esc(x.key)}" aria-pressed="${!!k.done[x.key]}" aria-label="${k.done[x.key] ? 'Mark not done' : 'Mark done'}: ${esc(x.text)}">${k.done[x.key] ? icon('check') : ''}</button>
        <span><b>${x.href ? `<a href="${esc(x.href)}"${/^https?:/.test(x.href) ? ' target="_blank" rel="noopener"' : ''}>${esc(x.text)}</a>` : esc(x.text)}</b>${x.sub ? `<span class="small mute">${esc(x.sub)}</span>` : ''}</span>${x.mine != null ? `<button type="button" class="iconbtn" data-unextra="${x.mine}" aria-label="Remove">${icon('close')}</button>` : ''}</li>`).join('')}</ul>
      <form class="addstop" id="kit-add" onsubmit="return false"><span class="addic">${icon('plus')}</span><label class="sr" for="kit-new">Add your own item</label><input id="kit-new" maxlength="120" placeholder="Add your own: book a cook, pick up the camera"><button class="btn sm" type="submit">Add</button></form>
    </div>

    <div class="card"><h3>${icon('ticket')} Bookings wallet</h3>
      <p class="small mute">Paste a confirmation email or SMS. Raahi picks out the train, PNR, flight, hotel, dates and reference, and adds live status links. It stays on this device.</p>
      <label class="f"><span class="sr">Confirmation text</span><textarea id="resv-in" rows="4" placeholder="PNR No. 2456789012, Train 12955, 19-Feb-2027, departs 17:40"></textarea></label>
      <p><button class="btn sm" id="resv-add" type="button">Add to wallet</button></p>
      <div class="resv">${resv.length ? resv.slice().sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).map(x => `<article class="resv-c k-${esc(x.kind)}">
        <div class="resv-h"><span class="resv-k">${icon(x.kind === 'train' ? 'train' : x.kind === 'flight' ? 'plane' : x.kind === 'stay' ? 'bed' : 'ticket')}</span><b>${esc(x.title)}</b><button type="button" class="iconbtn" data-unresv="${esc(x.id)}" aria-label="Remove ${esc(x.title)}">${icon('close')}</button></div>
        <p class="small">${x.kind === 'stay' ? `${x.checkin ? esc(fmtDay(x.checkin)) : ''}${x.checkout ? ` to ${esc(fmtDay(x.checkout))}` : ''}` : `${x.date ? esc(fmtDay(x.date)) : ''}${x.time ? ` · ${esc(x.time)}` : ''}`}</p>
        <p class="resv-ids">${x.pnr ? `<button type="button" class="chip" data-copy="${esc(x.pnr)}">PNR ${esc(x.pnr)}</button>` : ''}${x.ref ? `<button type="button" class="chip" data-copy="${esc(x.ref)}">Ref ${esc(x.ref)}</button>` : ''}</p>
        <p class="lv-links">${statusLinks(x)}</p></article>`).join('') : '<p class="small mute">Nothing yet.</p>'}</div>
    </div>

    <div class="card" id="kit-where"><h3>${icon('compass')} Where you are going</h3><p class="small mute">Loading country facts and holidays.</p></div>
  </div></section>
  <section class="band" style="padding-top:0"><div class="wrap">
    <h2>Your food, stay, SIM and money plan</h2>
    <div id="kit-brief"><p class="small mute">${chatWanted() ? 'The AI travel agent is writing a plan for this trip.' : 'Turn on the AI in Connectors for a plan fitted to your diet, budget and group.'}</p></div>
    <h2 style="margin-top:22px">Getting around</h2>
    <div id="kit-transit"><p class="small mute">Public transport maps, hours and fares, for cities where it is worth using.</p></div>
  </div></section>
  <section class="band" style="padding-top:0"><div class="wrap kit-grid">

    <div class="card"><h3>${icon('calendar')} What is on while you are there</h3>
      ${towns.map(t => `<p><b>${esc(t.name)}</b> ${C.list('events', 'link').map(p => `<a class="ghost sm" href="${esc(p.url({ town: t.name, country: t.country }))}" target="_blank" rel="noopener">${esc(p.name)}</a>`).join(' ')}</p>`).join('') || '<p class="small mute">Add places to the trip first.</p>'}
      <p class="small mute">Festivals, concerts and fairs change the feel and the prices of a town: worth a look before you book.</p></div>
  </div></section>`;

  const save = msg => { S.saveTrip(trip); if (msg) toast(msg); draw(fresh(el), trip, M, towns, first, last); };
  el.addEventListener('click', e => {
    const t = e.target;
    const kb = t.closest('[data-kit]'); if (kb) { const key = kb.dataset.kit; k.done[key] = !k.done[key]; if (!k.done[key]) delete k.done[key]; return save(); }
    const ux = t.closest('[data-unextra]'); if (ux) { k.extra.splice(+ux.dataset.unextra, 1); return save(); }
    const ur = t.closest('[data-unresv]'); if (ur) { trip.resv = resv.filter(x => x.id !== ur.dataset.unresv); return save('Removed from the wallet'); }
    const cp = t.closest('[data-copy]'); if (cp) { copy(cp.dataset.copy); return; }
  });
  $('#kit-add', el).addEventListener('submit', () => { const v = $('#kit-new', el).value.trim(); if (!v) return; k.extra = [...(k.extra || []), v]; save('Added'); });
  $('#resv-add', el).addEventListener('click', () => {
    const raw = $('#resv-in', el).value.trim(); if (!raw) { toast('Paste a confirmation first'); return; }
    const x = parseConfirmation(raw);
    trip.resv = [...resv, { id: S.uid(), ...x, added: Date.now() }];
    save(`${x.kind === 'note' ? 'Booking' : x.kind[0].toUpperCase() + x.kind.slice(1)} added${x.pnr ? `, PNR ${x.pnr}` : x.ref ? `, ref ${x.ref}` : ''}`);
  });
  where(trip, towns, countries, first, last);
  kitBrief(el, trip, towns);
}

// The AI brief in full, and transit maps. Uses the same input as the trip page, so it is fetched once.
async function kitBrief(el, trip, towns) {
  const box = el.querySelector('#kit-brief'), tr = el.querySelector('#kit-transit');
  const prof = travellerProfile(trip);
  const pack = { towns: trip.dests?.length ? trip.dests.map(d => ({ name: d.name, region: d.region || '', lat: d.lat, lng: d.lng })) : towns.map(t => ({ name: t.name, region: [t.state, t.country].filter(Boolean).join(', '), lat: t.stop?.lat, lng: t.stop?.lng })) };
  if (!pack.towns.length || !box) return;
  const b = briefCached(trip, pack, prof) || await getBrief(trip, pack, prof).catch(() => null);
  if (!box.isConnected) return;
  if (!b) { box.innerHTML = `<p class="small mute">${chatWanted() ? 'The AI travel agent is busy right now. Open this page again in a minute.' : 'Turn on the AI in Connectors for this plan.'}</p>`; tr.innerHTML = ''; return; }
  box.innerHTML = briefHtml(b);
  fillTransit(tr, b, pack.towns.filter(t => t.lat != null));
}

async function where(trip, towns, countries, first, last) {
  const box = document.getElementById('kit-where'); if (!box) return;
  if (!countries.length && towns.length && towns.every(t => !t.country)) { box.innerHTML = `<h3>${icon('compass')} Where you are going</h3><p class="small mute">The country lookup did not answer in time. <a href="#/kit/${esc(trip.id)}?r=${Date.now()}">Try again</a></p>`; return; }
  const parts = await Promise.all((countries.length ? countries : ['India']).map(async c => {
    if (c === 'India') {
      const h = await loadJSON('data/holidays-2027.json').catch(() => null);
      const hs = (h?.list || []).filter(x => first && x.date >= first && x.date <= (last || first));
      return `<h4>India</h4><p class="small">Emergency <a href="tel:112">112</a> · drives on the left · ₹ rupee · +91 · India Standard Time (UTC+5:30)</p>
        ${hs.length ? `<p><b>Holidays on your dates:</b> ${hs.map(x => `${esc(fmtDay(x.date))} ${esc(x.name)}`).join(', ')}. Expect crowds and closed offices; monuments usually stay open.</p>` : '<p class="small mute">No national holidays on your dates. Regional festivals can still change things: see What is on.</p>'}`;
    }
    const f = await within(countryFacts(c), 16000);
    const hs = f?.cca2 ? await within(holidaysIn(f.cca2, first, last), 9000, []) : [];
    return `<h4>${esc(f?.flag || '')} ${esc(f?.name || c)}</h4>${f ? `<p class="small">${[f.capital ? `Capital ${esc(f.capital)}` : '', f.currencies.map(x => `${esc(x.name)} (${esc(x.code)}${x.symbol ? ` ${esc(x.symbol)}` : ''})`).join(', '), f.languages.length ? `Speaks ${esc(f.languages.slice(0, 3).join(', '))}` : '', f.calling ? `Calling code ${esc(f.calling)}` : '', f.drive ? `Drives on the ${esc(f.drive)}` : '', f.timezones.length ? esc(f.timezones.slice(0, 2).join(', ')) : ''].filter(Boolean).join(' · ')}</p>` : '<p class="small mute">Country facts did not load.</p>'}
      ${hs.length ? `<p><b>Public holidays on your dates:</b> ${hs.map(x => `${esc(fmtDay(x.date))} ${esc(x.name)}${x.local && x.local !== x.name ? ` (${esc(x.local)})` : ''}`).join(', ')}. Shops and offices may close; transport gets busy.</p>` : f?.cca2 ? '<p class="small mute">No public holidays on your dates.</p>' : ''}
      <p class="lv-links">${C.list('prep', 'link').map(p => `<a class="ghost sm" href="${esc(p.url({ country: c, from: 'inr', to: f?.currencies?.[0]?.code || 'usd' }))}" target="_blank" rel="noopener">${esc(p.name)}</a>`).join('')}</p>`;
  }));
  if (!document.getElementById('kit-where')) return;
  box.innerHTML = `<h3>${icon('compass')} Where you are going</h3>${parts.join('')}<p class="small mute">Country facts from REST Countries or Wikidata, holidays abroad from Nager.Date, India's from the central government list.</p>`;
}
