// The start of every trip: talk to Raahi like a travel agent. Type or speak the whole trip,
// Raahi says what it understood and asks only for what is missing, one question at a time.
import * as S from '../store.js';
import { esc, $, fmtDay, addDays, today, toast, slug } from '../ui.js';
import { parseTripPrompt, budgetBand, missing, startInMonth, BUDGET_LABEL, PROFILE_BUDGET } from '../agent.js';
import { searchPlaces, km } from '../live/geo.js';
import { regionPicks } from '../live/wikivoyage.js';
import { whereIs } from '../live/where.js';
import { micButton, bindMics } from '../voice.js';
import { icon } from '../icons.js';
import { go } from '../app.js';

const EXAMPLES = [
  'From Mumbai to Rajasthan for 5 days in February, comfortable budget, 2 of us, must see Ranthambore, Bundi and Chittorgarh',
  'Weekend from Bengaluru, cheap, with friends, somewhere with hills',
  'Kerala for a family of 4 with kids, 6 nights in March, from Chennai',
  'Japan 8 days in April from Delhi, luxury, must visit Tokyo, Kyoto and Osaka'
];
const WEEKEND_FROM = ['Goa', 'Rajasthan', 'Kerala', 'Himachal Pradesh', 'Japan', 'Bali'];

export function agentHero(prof) {
  return `<div class="agent" id="agent">
    <div class="chat" id="chat" aria-live="polite"></div>
    <form class="composer" id="ask" autocomplete="off">
      <label class="sr" for="ask-in">Describe your trip</label>
      <textarea id="ask-in" rows="2" placeholder="From ${esc(prof.home || 'Mumbai')} to Rajasthan for 5 days in February, comfortable budget, 2 of us, must see Bundi and Chittorgarh"></textarea>
      ${micButton('ask-in', 'Speak your trip')}
      <button class="send" type="submit" aria-label="Send">${icon('send')}</button>
    </form>
    <div class="examples" id="examples"><span class="small">Try:</span>${EXAMPLES.map((x, i) => `<button type="button" class="ex" data-ex="${i}">${esc(x.length > 58 ? x.slice(0, 56) + '...' : x)}</button>`).join('')}</div>
  </div>`;
}

export function bindAgent(root, prof, startWith = '') {
  const chat = $('#chat', root), input = $('#ask-in', root);
  const s = { home: '', dest: '', places: [], days: 0, start: '', end: '', month: 0, budget: '', amount: 0, travellers: 0, kids: false, pace: '', interests: [], region: null, homeGeo: null, step: '' };
  let busy = false;

  const bubble = (html, who = 'bot', cls = '') => {
    const d = document.createElement('div'); d.className = `msg ${who} ${cls}`; d.innerHTML = html; chat.append(d);
    $('#examples', root)?.remove();
    requestAnimationFrame(() => d.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    return d;
  };
  const typing = () => bubble('<span class="dots"><i></i><i></i><i></i></span>', 'bot', 'typing');
  const clearAsk = () => chat.querySelectorAll('.msg .quick').forEach(q => q.remove());
  const chips = (items, multi = false) => `<div class="quick${multi ? ' multi' : ''}">${items.map(([v, l, on]) => `<button type="button" class="qr${on ? ' on' : ''}" data-q="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

  const summary = () => {
    const rows = [
      ['home', icon('home'), s.home ? `From ${s.home}` : ''],
      ['dest', icon('compass'), s.places.length ? s.places.join(', ') : s.dest],
      ['when', icon('calendar'), s.start ? `${fmtDay(s.start)} to ${fmtDay(s.end || addDays(s.start, Math.max(1, s.days) - 1))}` : s.days ? `${s.days} days${s.month ? ` in ${new Date(2026, s.month - 1, 1).toLocaleString('en-IN', { month: 'long' })}` : ''}` : ''],
      ['budget', '₹', s.budget ? BUDGET_LABEL[s.budget] : ''],
      ['who', icon('user'), s.travellers ? `${s.travellers === 1 ? 'Solo' : `${s.travellers} travellers`}${s.kids ? ', with kids' : ''}` : '']
    ].filter(r => r[2]);
    return rows.length ? `<div class="understood">${rows.map(([k, ic, t]) => `<button type="button" class="u-chip" data-change="${k}" title="Change">${ic}<span>${esc(t)}</span></button>`).join('')}</div>` : '';
  };

  const ask = async step => {
    s.step = step; clearAsk();
    const n = Math.max(1, Math.min(4, Math.round((s.days || 4) / 2)));
    if (step === 'dest') bubble(`Where would you like to go? A town, a state or a country is fine.${chips(WEEKEND_FROM.map(x => [x, x]))}`);
    else if (step === 'picks') bubble(`${esc(s.region.title)} is big. Which places should I build around? For ${s.days || 'a few'} days I would pick about ${n}.${chips([...new Set([...s.region.cities, ...s.region.other])].slice(0, 16).map(x => [x, x, s.places.includes(x)]), true)}<div class="quick"><button type="button" class="qr go" data-q="__done">Done</button><button type="button" class="qr" data-q="__auto">You choose</button></div><p class="small mute">Towns from <a href="${esc(s.region.url)}" target="_blank" rel="noopener">Wikivoyage</a>.</p>`);
    else if (step === 'home') bubble(`Where does the journey start and end? Your home city or base.${chips([...(prof.home ? [[prof.home, prof.home]] : []), ['__here', 'Use my location']])}`);
    else if (step === 'when') bubble(`How many days?${chips([['2', 'A weekend'], ['3', '3 days'], ['5', '5 days'], ['7', 'A week'], ['10', '10 days']])}`);
    else if (step === 'start') {
      const opts = [];
      if (s.month) { const a = startInMonth(s.month); opts.push([a, `From ${fmtDay(a)}`], [addDays(a, 7), `From ${fmtDay(addDays(a, 7))}`]); }
      let f = addDays(today(), 1); while (new Date(f).getDay() !== 5) f = addDays(f, 1);
      if (!s.month) opts.push([f, `This Friday, ${fmtDay(f)}`], [addDays(f, 14), `In two weeks, ${fmtDay(addDays(f, 14))}`], [addDays(f, 28), `In a month, ${fmtDay(addDays(f, 28))}`]);
      bubble(`Which day do you set off?${chips(opts)}<div class="quick"><label class="qdate"><span class="sr">Pick a date</span><input type="date" id="ag-date" min="${today()}" value="${esc(opts[0]?.[0] || '')}"></label><button type="button" class="qr go" data-q="__date">Use this date</button></div>`);
    }
    else if (step === 'budget') bubble(`What kind of budget?${chips([['low', 'Easy on the wallet'], ['mid', 'Comfortable'], ['high', 'Luxury']])}`);
    else if (step === 'who') bubble(`Who is coming?${chips([['1', 'Just me'], ['2', 'Two of us'], ['family', 'Family with kids'], ['4', 'Friends, about 4']])}`);
    else if (step === 'review') {
      const end = s.end || addDays(s.start, Math.max(1, s.days) - 1);
      bubble(`Here is your trip. Tap anything to change it.${summary()}
        <p class="small mute">${s.home ? `It starts and ends in ${esc(s.home)}. ` : ''}${s.places.length > 1 ? `${s.places.length} places in this order; I will split the nights between them.` : ''}</p>
        <div class="quick"><button type="button" class="btn build" data-q="__build">${icon('route')}Build my plan</button></div>`);
      void end;
    }
    input.placeholder = { dest: 'Type a place, or tap one', picks: 'Or type the places, separated by commas', home: 'Type your city', when: 'Or type: 4 days', start: 'Or type a date: 14 Feb', budget: 'Or type: under 40k', who: 'Or type: 3 of us', review: 'Anything to change? Type it, like: make it 6 days' }[step] || input.placeholder;
  };

  const next = async () => {
    s.budget = budgetBand(s) || s.budget;
    if (s.start && !s.end && s.days) s.end = addDays(s.start, s.days - 1);
    if (s.start && s.end && !s.days) s.days = Math.round((Date.parse(s.end) - Date.parse(s.start)) / 864e5) + 1;
    // A region or country with no towns named: offer its towns before anything else.
    if (s.dest && !s.places.length && s.region === null) {
      const t = typing();
      s.region = await regionPicks(s.dest).catch(() => null) || false;
      t.remove();
      if (!s.region) s.places = [s.dest];
    }
    if (s.dest && !s.places.length && s.region) return ask('picks');
    const need = missing(s);
    return ask(need[0] || 'review');
  };

  // Read what the traveller typed or said, against the question on screen.
  const take = async (text, fromChip = false) => {
    text = String(text || '').trim(); if (!text || busy) return;
    if (!s.text && !fromChip) s.text = text;
    const p = parseTripPrompt(text);
    for (const k of ['home', 'dest', 'start', 'end', 'budget', 'pace']) if (p[k]) s[k] = p[k];
    for (const k of ['days', 'month', 'amount', 'travellers']) if (p[k]) s[k] = p[k];
    if (p.kids) s.kids = true;
    if (p.places.length) s.places = p.places;
    if (p.dest && p.dest !== s.dest) s.region = null;
    if (p.start && !p.end) s.end = '';
    const got = Object.entries(p).some(([k, v]) => !['text', 'interests', 'kids', 'month'].includes(k) && (Array.isArray(v) ? v.length : v));
    // Short answers to the question asked: "Pune", "4", "luxury".
    if (!got || fromChip) {
      const st = s.step;
      if (st === 'dest') { s.dest = text.replace(/\b\w/g, c => c.toUpperCase()); s.region = null; s.places = []; }
      else if (st === 'home') s.home = text.replace(/\b\w/g, c => c.toUpperCase());
      else if (st === 'when' && /^\d{1,2}$/.test(text)) s.days = +text;
      else if (st === 'picks') s.places = text.split(/,|\band\b/).map(x => x.trim()).filter(Boolean).map(x => x.replace(/\b\w/g, c => c.toUpperCase()));
      else if (st === 'who' && /^\d{1,2}$/.test(text)) s.travellers = +text;
    }
    await next();
  };

  root.addEventListener('submit', e => {
    if (e.target.id !== 'ask') return;
    e.preventDefault();
    const text = input.value.trim(); if (!text) return;
    bubble(esc(text), 'me'); input.value = '';
    if (chat.querySelectorAll('.msg.me').length === 1) {
      const p = parseTripPrompt(text);
      const said = [p.home && `from ${p.home}`, (p.places.length ? p.places.join(', ') : p.dest), p.days && `${p.days} days`, budgetBand(p) && BUDGET_LABEL[budgetBand(p)].toLowerCase(), p.travellers && `${p.travellers} traveller${p.travellers > 1 ? 's' : ''}`].filter(Boolean);
      if (said.length) bubble(`Got it: ${esc(said.join(', '))}.`);
    }
    take(text);
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#ask', root).requestSubmit(); } });
  input.addEventListener('voice-done', () => $('#ask', root).requestSubmit());
  bindMics(root);
  if (startWith) { input.value = startWith; setTimeout(() => $('#ask', root).requestSubmit(), 50); }

  root.addEventListener('click', async e => {
    const ex = e.target.closest('[data-ex]');
    if (ex) { input.value = EXAMPLES[+ex.dataset.ex]; $('#ask', root).requestSubmit(); return; }
    const ch = e.target.closest('[data-change]');
    if (ch) {
      const k = ch.dataset.change;
      if (k === 'when') { s.start = ''; s.end = ''; } else if (k === 'dest') { s.dest = ''; s.places = []; s.region = null; } else if (k === 'who') { s.travellers = 0; s.kids = false; } else if (k === 'home') { s.home = ''; s.homeGeo = null; } else if (k === 'budget') { s.budget = ''; s.amount = 0; }
      return ask(k === 'when' ? (s.days ? 'start' : 'when') : k);
    }
    const q = e.target.closest('[data-q]'); if (!q) return;
    const v = q.dataset.q;
    if (s.step === 'picks' && !v.startsWith('__')) { q.classList.toggle('on'); const set = new Set(s.places); set.has(v) ? set.delete(v) : set.add(v); s.places = [...set]; return; }
    if (v === '__done') { if (!s.places.length) { toast('Tap a place or two first'); return; } bubble(esc(s.places.join(', ')), 'me'); return next(); }
    if (v === '__auto') { s.places = s.region.cities.slice(0, Math.max(1, Math.min(4, Math.round((s.days || 4) / 2)))); bubble(`You choose. ${esc(s.places.join(', '))}.`, 'me'); return next(); }
    if (v === '__here') {
      if (!navigator.geolocation) { toast('This browser cannot share your location'); return; }
      const t = typing();
      navigator.geolocation.getCurrentPosition(async pos => {
        const w = await whereIs(pos.coords.latitude, pos.coords.longitude).catch(() => null);
        t.remove();
        if (w?.town) { s.home = w.town; s.homeGeo = { name: w.town, lat: pos.coords.latitude, lng: pos.coords.longitude, region: [w.state, w.country].filter(Boolean).join(', ') }; bubble(esc(`From ${w.town}`), 'me'); next(); }
        else toast('Could not tell the town. Type it instead.');
      }, () => { t.remove(); toast('Location is off. Type your city instead.'); }, { timeout: 12000 });
      return;
    }
    if (v === '__date') { const d = $('#ag-date', root)?.value; if (!d || d < today()) { toast('Pick a date from today on'); return; } s.start = d; s.end = ''; bubble(esc(`From ${fmtDay(d)}`), 'me'); return next(); }
    if (v === '__build') return build(q);
    clearAsk();
    if (s.step === 'start' && /^\d{4}-/.test(v)) { s.start = v; s.end = ''; bubble(esc(q.textContent), 'me'); return next(); }
    if (s.step === 'budget') { s.budget = v; bubble(esc(q.textContent), 'me'); return next(); }
    if (s.step === 'who') { if (v === 'family') { s.travellers = 4; s.kids = true; } else s.travellers = +v; bubble(esc(q.textContent), 'me'); return next(); }
    bubble(esc(q.textContent), 'me');
    take(v, true);
  });

  async function build(btn) {
    if (busy) return; busy = true; btn.disabled = true;
    const t = typing();
    try {
      const near = name => s.dest && s.dest !== name && !name.includes(',') ? `${name}, ${s.dest}` : name;
      const find = async name => (await searchPlaces(near(name), 1).catch(() => []))[0] || (await searchPlaces(name, 1).catch(() => []))[0];
      const places = (await Promise.all(s.places.map(find))).filter(Boolean);
      const seen = new Set(), dests = places.filter(p => { const k = slug(p.name); if (seen.has(k)) return false; seen.add(k); return true; });
      if (!dests.length) { t.remove(); bubble('I could not find those places on the map. Check the spelling, or type them again.'); busy = false; btn.disabled = false; return; }
      // Home is never searched near the destination ("Mumbai, Rajasthan" finds a highway). Prefer a town or city.
      const findHome = async name => { const r = await searchPlaces(name, 5).catch(() => []); return r.find(x => /city|town|village|locality|district|county|municipality|administrative/i.test(x.type || '')) || r[0]; };
      const home = s.homeGeo || (s.home ? await findHome(s.home) : null);
      const days = Math.max(1, s.days || 3), start = s.start || addDays(today(), 30), end = s.end || addDays(start, days - 1);
      const far = home ? km(home, dests[0]) : 0;
      const ids = dests.map(d => slug(d.name));
      const p = S.active();
      if (home && !p.home) { p.home = home.name; p.homeGeo = home; }
      if (s.budget) p.budget = PROFILE_BUDGET[s.budget];
      S.upsertProfile(p);
      const trip = {
        id: S.uid(), created: Date.now(),
        title: `${s.dest && dests.length > 1 && !dests.some(d => d.name === s.dest) ? s.dest : dests.map(d => d.name).join(', ')}, ${days} day${days > 1 ? 's' : ''}`,
        prompt: s.text || '',
        home: home ? { name: home.name, lat: home.lat, lng: home.lng, region: home.region || '' } : null,
        dests: dests.map(d => ({ name: d.name, lat: d.lat, lng: d.lng, region: d.region, type: d.type, label: d.label })),
        // Far from home: arrive early after an overnight train or a morning flight; near: arrive mid-morning by road.
        start: { date: start, time: far > 450 ? '09:00' : '11:00', town: ids[0], label: '' },
        end: { date: end, time: far > 450 ? '17:00' : '16:00', town: ids[ids.length - 1], label: '' },
        towns: ids, nights: [], events: [], travellers: s.travellers || 2, kids: s.kids, pace: s.pace || p.pace || 'medium', budget: s.budget || 'mid',
        profileIds: [p.id], quick: true, outDate: far > 450 ? addDays(start, -1) : start, retDate: end
      };
      S.saveTrip(trip); t.remove();
      go(`#/trip/${trip.id}`);
    } catch (err) { t.remove(); bubble(esc(`${err.message || 'Place search is busy'}. Try again in a minute.`)); }
    finally { busy = false; btn.disabled = false; }
  }
}
