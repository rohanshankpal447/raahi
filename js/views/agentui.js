// The start of every trip: talk to Raahi like a travel agent. Type or speak the whole trip.
// A chat AI (/api/chat) reads the conversation like a person would and keeps the trip up to date;
// when it is off or busy, Raahi's own reader (agent.js) takes over. Either way Raahi asks only for
// what is still missing, one question at a time, and never the same question twice in a row.
import * as S from '../store.js';
import { esc, $, fmtDay, addDays, today, toast, slug, toMin, toHM } from '../ui.js';
import { parseTripPrompt, budgetBand, missing, startInMonth, BUDGET_LABEL, PROFILE_BUDGET, likesOf, readGroupChat } from '../agent.js';
import { searchPlaces, km, findPlace, rankPlaces, hilly } from '../live/geo.js';
import { aiTask } from '../live/aitask.js';
import { regionPicks } from '../live/wikivoyage.js';
import { whereIs } from '../live/where.js';
import { chatWanted, chatStatus, chatTurn } from '../live/chat.js';
import { micButton, bindMics } from '../voice.js';
import { icon } from '../icons.js';
import { go } from '../app.js';

const EXAMPLES = [
  'From Mumbai to Rajasthan for 5 days in February, comfortable budget, 2 of us, must see Ranthambore, Bundi and Chittorgarh',
  'Coorg for the weekend from Bengaluru, cheap, 4 friends, coffee estates and waterfalls',
  'Kerala for a family of 4 with kids, 6 nights in March, from Chennai',
  'Japan 8 days in April from Delhi, luxury, must visit Tokyo, Kyoto and Osaka'
];
const EX_LABEL = ['Rajasthan, 5 days', 'A weekend in Coorg', 'Kerala with kids', 'Japan in April'];
const WEEKEND_FROM = ['Goa', 'Rajasthan', 'Kerala', 'Himachal Pradesh', 'Japan', 'Bali'];
const MODE = { train: 'train', flight: 'flight', bus: 'bus', car: 'road', bike: 'motorbike' };
// Wikivoyage lists that are not towns to stay in.
const NOT_TOWN = /^(the )?(himalayas?|mountains?|hills|coast|beaches|islands|desert|region|india|nepal)$|\b(range|district|division|state|province)$/i;
const SCALARS = ['home', 'dest', 'start', 'end', 'budget', 'pace', 'outDate', 'outTime', 'outMode', 'arriveTime', 'retFrom', 'retDate', 'retTime', 'retMode', 'diet'];
const DIET_WORD = { vegetarian: 'Vegetarian', vegan: 'Vegan', jain: 'Jain', eggetarian: 'Veg, eggs fine', halal: 'Halal', nonveg: 'Non-veg' };
const NUMBERS = ['days', 'month', 'amount', 'travellers'];

export function agentHero(prof) {
  return `<div class="agent" id="agent">
    <div class="chat" id="chat" aria-live="polite"></div>
    <form class="composer" id="ask" autocomplete="off">
      <label class="sr" for="ask-in">Describe your trip</label>
      <textarea id="ask-in" rows="1" placeholder="Describe your trip"></textarea>
      ${micButton('ask-in', 'Speak your trip')}
      <button class="send" type="submit" aria-label="Send">${icon('send')}</button>
    </form>
    <div class="examples" id="examples">${EXAMPLES.map((x, i) => `<button type="button" class="ex" data-ex="${i}">${esc(EX_LABEL[i])}</button>`).join('')}</div>
  </div>`;
}

export function bindAgent(root, prof, startWith = '') {
  const chat = $('#chat', root), input = $('#ask-in', root);
  const blank = () => ({ diet: '', home: '', dest: '', places: [], info: {}, days: 0, start: '', end: '', month: 0, budget: '', amount: 0, travellers: 0, kids: false, pace: '', interests: [], outDate: '', outTime: '', outMode: '', arriveTime: '', retFrom: '', retDate: '', retTime: '', retMode: '', events: [], notes: [], assumed: {}, region: null, homeGeo: null, step: '' });
  const s = blank();
  const hist = [];                 // the conversation, for the chat AI
  let busy = false, aiFails = 0, toldLocal = false, lastAsk = '', lastSnap = '';

  const bubble = (html, who = 'bot', cls = '') => {
    const d = document.createElement('div'); d.className = `msg ${who} ${cls}`; d.innerHTML = html; chat.append(d);
    $('#examples', root)?.remove();
    requestAnimationFrame(() => d.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    return d;
  };
  const typing = () => bubble('<span class="dots"><i></i><i></i><i></i></span>', 'bot', 'typing');
  const clearAsk = () => chat.querySelectorAll('.msg .quick').forEach(q => q.remove());
  const chips = (items, multi = false) => `<div class="quick${multi ? ' multi' : ''}">${items.map(([v, l, on]) => `<button type="button" class="qr${on ? ' on' : ''}" data-q="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
  const sayChips = items => items.length ? `<div class="quick">${items.map(x => `<button type="button" class="qr" data-say="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : '';
  // What the traveller tapped also goes into the conversation, so the chat AI knows it.
  const said = text => { bubble(esc(text), 'me'); hist.push({ role: 'user', content: text }); };
  const snap = () => JSON.stringify([s.home, s.dest, s.places, s.start, s.end, s.days, s.month, s.budget, s.travellers]);
  const endDay = () => s.end || (s.start ? addDays(s.start, Math.max(1, s.days) - 1) : '');

  // The trip as the chat AI sees it.
  const compact = () => ({
    home: s.home, dest: s.dest, places: s.places.map(n => ({ name: n, search: s.info[n]?.search || '', note: s.info[n]?.note || '' })),
    start: s.start, end: s.end, days: s.days, month: s.month, outDate: s.outDate, outTime: s.outTime, outMode: s.outMode, arriveTime: s.arriveTime,
    retFrom: s.retFrom, retDate: s.retDate, retTime: s.retTime, retMode: s.retMode, budget: s.budget, amount: s.amount,
    travellers: s.travellers, kids: s.kids, pace: s.pace, diet: s.diet, events: s.events, notes: s.notes
  });

  // Fold what was understood (from the chat AI or Raahi's reader) into the trip.
  const merge = p => {
    if (!p) return;
    const oldDest = s.dest;
    for (const k of SCALARS) if (p[k]) s[k] = p[k];
    for (const k of NUMBERS) if (p[k]) s[k] = p[k];
    if (p.kids) s.kids = true;
    if (p.budget) delete s.assumed.budget;
    if (p.travellers) delete s.assumed.who;
    if (p.places?.length) {
      s.places = p.places.map(x => typeof x === 'string' ? x : x.name);
      p.places.forEach(x => { if (typeof x !== 'string' && (x.search || x.note || x.lat != null)) s.info[x.name] = { search: x.search || '', note: x.note || '', lat: x.lat ?? null, lng: x.lng ?? null }; });
    }
    if (p.events?.length) s.events = p.events;
    if (p.notes?.length) s.notes = p.notes;
    // The AI hands back short words; map them to the planner's keys the same way the rules do.
    if (p.interests?.length) s.interests = [...new Set([...(s.interests || []), ...likesOf(p.interests.join(' '))])];
    if (p.dest && p.dest !== oldDest) s.region = null;
    if (p.start && !p.end && !p.days) s.end = '';
  };

  const summary = () => {
    const rows = [
      ['home', icon('home'), s.home ? `From ${s.home}` : ''],
      ['dest', icon('compass'), s.places.length ? s.places.join(', ') : s.dest],
      ['when', icon('calendar'), s.start ? `${fmtDay(s.start)} to ${fmtDay(endDay())}${s.days ? ` (${s.days} days)` : ''}` : s.days ? `${s.days} days${s.month ? ` in ${new Date(2026, s.month - 1, 1).toLocaleString('en-IN', { month: 'long' })}` : ''}` : ''],
      ['budget', '₹', s.budget ? `${BUDGET_LABEL[s.budget]}${s.assumed.budget ? ' (assumed)' : ''}` : ''],
      ['who', icon('user'), s.travellers ? `${s.travellers === 1 ? 'Solo' : `${s.travellers} travellers`}${s.kids ? ', with kids' : ''}${s.assumed.who ? ' (assumed)' : ''}` : ''],
      ['diet', icon('food'), DIET_WORD[s.diet] || '']
    ].filter(r => r[2]);
    const LIKE_WORD = { heritage: 'history', nature: 'nature', wildlife: 'wildlife', food: 'food', spiritual: 'temples', adventure: 'adventure', shopping: 'markets', photography: 'views', art: 'art' };
    const likes = (s.interests || []).map(k => LIKE_WORD[k]).filter(Boolean);
    return rows.length ? `<div class="understood">${rows.map(([k, ic, t]) => `<button type="button" class="u-chip" data-change="${k}" title="Change">${ic}<span>${esc(t)}</span></button>`).join('')}${likes.length ? `<span class="u-chip" title="The plan leans this way">${icon('spark')}<span>More ${esc(likes.join(', '))}</span></span>` : ''}</div>` : '';
  };

  // The journey, stops and fixed times, in small type under the summary.
  const details = () => {
    const out = [];
    if (s.home && (s.outDate || s.outMode || s.retTime || s.retMode)) {
      const there = `Leave ${s.home}${s.outDate ? ` ${fmtDay(s.outDate)}` : ''}${s.outTime ? ` at ${s.outTime}` : ''}${s.outMode ? ` by ${MODE[s.outMode]}` : ''}${s.arriveTime && s.start ? `, reach ${s.places[0] || s.dest} ${fmtDay(s.start)} about ${s.arriveTime}` : ''}`;
      const back = `back${s.retFrom ? ` from ${s.retFrom}` : ''}${s.retDate || s.end ? ` ${fmtDay(s.retDate || endDay())}` : ''}${s.retTime ? ` at ${s.retTime}` : ''}${s.retMode ? ` by ${MODE[s.retMode]}` : ''}`;
      out.push(`<li>${icon('route')}<span>${esc(there)}; ${esc(back)}.</span></li>`);
    }
    const other = (n, x) => x?.search && !x.search.toLowerCase().startsWith(n.toLowerCase());
    if (s.places.some(n => s.info[n]?.note || other(n, s.info[n]))) s.places.forEach((n, i) => { const x = s.info[n] || {}; out.push(`<li><b>${i + 1}</b><span>${esc(n)}${other(n, x) ? ` (stay near ${esc(x.search.split(',')[0])})` : ''}${x.note ? `: ${esc(x.note)}` : ''}</span></li>`); });
    s.events.forEach(e => out.push(`<li>${icon('clock')}<span>${esc(fmtDay(e.date))} ${esc(e.start)}${e.end && (e.endDate || e.date) === e.date ? ` to ${esc(e.end)}` : ''}: ${esc(e.title)}${e.place ? `, ${esc(e.place)}` : ''}</span></li>`));
    s.notes.forEach(n => out.push(`<li>${icon('info')}<span>${esc(n)}</span></li>`));
    // The summary chips say the trip; the rest of what Raahi understood folds away, one tap to check.
    return out.length ? `<details class="rv-more"><summary>${out.length} detail${out.length > 1 ? 's' : ''} Raahi understood</summary><ul class="rv small">${out.join('')}</ul></details>` : '';
  };

  const ask = async (step, o = {}) => {
    const again = step === lastAsk && snap() === lastSnap && step !== 'review';
    lastAsk = step; lastSnap = snap();
    s.step = step; clearAsk();
    const lead = o.q || (again ? 'Sorry, I could not read that. ' : '');
    const n = Math.max(1, Math.min(4, Math.round((s.days || 4) / 2)));
    if (step === 'clarify') bubble(`${esc(o.q)}${sayChips(o.opts || [])}<div class="quick"><button type="button" class="qr go" data-q="__review">Looks right, show the trip</button></div>`);
    else if (step === 'dest') bubble(`${esc(o.q || `${lead}Where would you like to go? A town, a state or a country is fine.`)}${chips(WEEKEND_FROM.map(x => [x, x]))}`);
    else if (step === 'picks') bubble(`${esc(o.q || `${s.region.title} is big. Which places should I build around? For ${s.days || 'a few'} days I would pick about ${n}.`)}${chips([...new Set([...s.region.cities, ...s.region.other])].filter(x => !NOT_TOWN.test(x)).slice(0, 16).map(x => [x, x, s.places.includes(x)]), true)}<div class="quick"><button type="button" class="qr go" data-q="__done">Done</button><button type="button" class="qr" data-q="__auto">You choose</button></div><p class="small mute">Towns from <a href="${esc(s.region.url)}" target="_blank" rel="noopener">Wikivoyage</a>.</p>`);
    else if (step === 'home') bubble(`${esc(o.q || `${lead}Where does the journey start and end? Your home city or base.`)}${chips([...(prof.home ? [[prof.home, prof.home]] : []), ['__here', 'Use my location']])}`);
    else if (step === 'when' && again) bubble(`${esc(o.q || 'Sorry, I could not read the dates. Pick the first and last day here:')}<div class="quick"><label class="qdate"><span class="small">First day</span><input type="date" id="ag-d1" min="${today()}"></label><label class="qdate"><span class="small">Last day</span><input type="date" id="ag-d2" min="${today()}"></label><button type="button" class="qr go" data-q="__range">Use these dates</button></div>`);
    else if (step === 'when') bubble(`${esc(o.q || 'How many days? Or tell me the dates.')}${chips([['2', 'A weekend'], ['3', '3 days'], ['5', '5 days'], ['7', 'A week'], ['10', '10 days']])}`);
    else if (step === 'start') {
      const opts = [];
      if (s.month) { const a = startInMonth(s.month); opts.push([a, `From ${fmtDay(a)}`], [addDays(a, 7), `From ${fmtDay(addDays(a, 7))}`]); }
      let f = addDays(today(), 1); while (new Date(f).getDay() !== 5) f = addDays(f, 1);
      if (!s.month) opts.push([f, `This Friday, ${fmtDay(f)}`], [addDays(f, 14), `In two weeks, ${fmtDay(addDays(f, 14))}`], [addDays(f, 28), `In a month, ${fmtDay(addDays(f, 28))}`]);
      bubble(`${esc(o.q || `${lead}Which day do you set off?`)}${chips(opts)}<div class="quick"><label class="qdate"><span class="sr">Pick a date</span><input type="date" id="ag-date" min="${today()}" value="${esc(opts[0]?.[0] || '')}"></label><button type="button" class="qr go" data-q="__date">Use this date</button></div>`);
    }
    else if (step === 'budget') bubble(`${esc(o.q || `${lead}What kind of budget?`)}${chips([['low', 'Easy on the wallet'], ['mid', 'Comfortable'], ['high', 'Luxury']])}`);
    else if (step === 'who') bubble(`${esc(o.q || `${lead}Who is coming?`)}${chips([['1', 'Just me'], ['2', 'Two of us'], ['family', 'Family with kids'], ['4', 'Friends, about 4']])}`);
    else if (step === 'review') {
      bubble(`<p class="rv-lead">Your trip, ready to plan. Tap anything to change it.</p>${summary()}${details()}
        <div class="quick"><button type="button" class="btn build" data-q="__build">${icon('route')}Build my plan</button></div>
        <div class="quick tweaks">${sayChips(['Relaxed pace', 'Add a day', s.diet ? 'Hidden gems please' : 'I am vegetarian'])}</div>`, 'bot', 'review');
    }
    input.placeholder = { dest: 'Type a place, or tap one', picks: 'Or type the places, separated by commas', home: 'Type your city', when: 'Or type: 4 days, or 20 to 24 Feb', start: 'Or type a date: 14 Feb', budget: 'Or type: under 40k', who: 'Or type: 3 of us', clarify: 'Type your answer', review: 'Anything to change? Like: make it 6 days' }[step] || input.placeholder;
  };

  const next = async (ai = null) => {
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
    if (s.dest && !s.places.length && s.region) return ask('picks', { q: ai?.question });
    // Budget and group size are never asked: sensible defaults show in the review, one tap to change.
    const need = missing(s).filter(x => x !== 'budget' && x !== 'who');
    if (!need.length) {
      if (!s.budget) { s.budget = 'mid'; s.assumed.budget = true; }
      if (!s.travellers) { s.travellers = 2; s.assumed.who = true; }
    }
    if (!need.length && ai && !ai.ready && ai.question) return ask('clarify', { q: ai.question, opts: ai.options });
    const step = need[0] || 'review';
    const map = { dest: 'dest', picks: 'picks', home: 'home', dates: s.days ? 'start' : 'when', budget: 'budget', who: 'who' };
    // Use the AI's own wording when it asks about the same thing Raahi still needs.
    const q = ai && !ai.ready && ai.question && (map[ai.ask] === step || (ai.ask === 'dates' && ['when', 'start'].includes(step))) ? ai.question : '';
    return ask(step, { q });
  };

  // Raahi's own reader: this message, then the whole conversation for anything still missing.
  const readLocal = (text, fromChip) => {
    const before = snap();
    const p = parseTripPrompt(text);
    // "Make it 4 days": the length changes, so the last day follows from the first.
    if (p.days && !p.start && !p.end && s.start) { s.end = ''; s.retDate = ''; }
    merge(p);
    // "Change to Kerala", "Kerala instead", "go to Goa instead": a new destination.
    const sw = text.match(/\b(?:change|switch)(?: it| the place| destination)? to ([a-z][a-z .'-]{2,30})$/i) || text.match(/^(?:no,? |actually,? )?(?:go to |make it )?([a-z][a-z .'-]{2,30}) instead$/i);
    if (sw && !/^(train|bus|car|bike|flight|plane|road|budget|luxury|cheap|comfortable|veg|vegetarian|non ?veg|jain|morning|evening|night|\d.*)$/i.test(sw[1].trim())) {
      s.dest = sw[1].trim().replace(/\b\w/g, c => c.toUpperCase()); s.places = []; s.region = null; s.info = {};
    }
    const all = parseTripPrompt(hist.filter(m => m.role === 'user').map(m => m.content).join('. '));
    for (const k of SCALARS) if (!s[k] && all[k]) s[k] = all[k];
    for (const k of NUMBERS) if (!s[k] && all[k]) s[k] = all[k];
    if (!s.places.length && all.places.length) s.places = all.places;
    if (!s.events.length && all.events.length) s.events = all.events;
    // Tweaks: one day more or less, hidden gems.
    const tl = text.toLowerCase();
    if (/\b(add|one more|extra|another) (a )?day\b/.test(tl) && s.start) { s.end = addDays(endDay(), 1); s.days = 0; if (s.retDate) s.retDate = s.end; }
    else if (/\b(one|a) day (less|fewer|shorter)\b|\bremove a day\b/.test(tl) && s.start && (s.days || 2) > 1) { s.end = addDays(endDay(), -1); s.days = 0; if (s.retDate) s.retDate = s.end; }
    if (/hidden gems?/.test(tl)) s.gems = true;
    // Short answers to the question on screen: "Pune", "4", "luxury".
    if (snap() === before || fromChip) {
      // A first message of just a place ("kerala", "Spiti valley"): that is where they want to go.
      const st = s.step || (!s.dest && !s.places.length && text.split(/\s+/).length <= 4 && /^[a-z][a-z .'-]+$/i.test(text) ? 'dest' : '');
      if (st === 'dest') { s.dest = text.replace(/\b\w/g, c => c.toUpperCase()); s.region = null; s.places = []; }
      else if (st === 'home') s.home = text.replace(/\b\w/g, c => c.toUpperCase());
      else if (st === 'when' && /^\d{1,2}$/.test(text)) s.days = +text;
      // A place typed where a date was asked ("goa"): they are changing where to go.
      else if ((st === 'when' || st === 'start') && /^[a-z][a-z .'-]+$/i.test(text) && text.split(/\s+/).length <= 3 && !/\b(today|tomorrow|tonight|week|weekend|month|day|days|night|nights|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun|next|this|soon|later|any|flexible|whenever|not sure)/i.test(text)) { s.dest = text.replace(/\b\w/g, c => c.toUpperCase()); s.places = []; s.region = null; }
      else if (st === 'picks') s.places = text.split(/,|\band\b/).map(x => x.trim()).filter(Boolean).map(x => x.replace(/\b\w/g, c => c.toUpperCase()));
      else if (st === 'who' && /^\d{1,2}$/.test(text)) s.travellers = +text;
    }
  };

  const aiReady = async () => {
    if (!chatWanted() || aiFails >= 2) return false;
    const st = await chatStatus();
    return !!st.enabled;
  };

  // One message from the traveller, typed, spoken or tapped.
  const turn = async (text, fromChip = false) => {
    text = String(text || '').trim(); if (!text || busy) return;
    // "Start over": a clean slate, no AI call needed.
    if (/^(start (over|again)|restart|reset|new trip|clear( it| all)?|cancel( that| it)?)[.!]?$/i.test(text)) {
      Object.assign(s, blank()); hist.length = 0; lastAsk = ''; lastSnap = '';
      bubble('Fresh start. Where would you like to go, and from where?');
      return;
    }
    busy = true;
    try {
      if (!s.text && !fromChip) s.text = text;
      if (await aiReady()) {
        const t = typing();
        try {
          const r = await chatTurn(hist, compact());
          t.remove();
          aiFails = 0;
          merge(r.trip);
          // Only what was said: the AI may invent a start date for "in April", or train and arrival times.
          const said = hist.filter(m => m.role === 'user').map(m => m.content).join('. ');
          const heard = parseTripPrompt(said);
          // What the traveller said in plain words wins over the AI's reading of it.
          // The latest message that says it counts, so "actually 4 of us" corrects "3 friends".
          const each = hist.filter(m => m.role === 'user').map(m => parseTripPrompt(m.content)).reverse();
          const last = k => each.find(x => x[k])?.[k];
          if (last('budget')) { s.budget = last('budget'); delete s.assumed.budget; }
          if (last('travellers')) { s.travellers = last('travellers'); delete s.assumed.who; }
          if (last('outMode') && !s.outMode) s.outMode = last('outMode');
          if (last('retMode') && !s.retMode) s.retMode = last('retMode');
          if (!heard.start && !/\b(today|tomorrow|tonight|weekend|next week|this week|\d{1,2}(st|nd|rd|th)?\s+(of\s+)?[a-z]{3,9}|[a-z]{3,9}\s+\d{1,2}(st|nd|rd|th)?\b)/i.test(said)) {
            const days = s.days || (s.start && s.end ? Math.round((Date.parse(s.end) - Date.parse(s.start)) / 864e5) + 1 : 0);
            Object.assign(s, { start: '', end: '', outDate: '', retDate: '', days, month: s.month || +(r.trip.start || '').slice(5, 7) || 0 });
          }
          if (!/\b(\d{1,2}\s*(am|pm)|\d{1,2}:\d{2}|morning|evening|night|noon|afternoon|overnight|early|late)\b/i.test(said)) Object.assign(s, { outTime: '', arriveTime: '', retTime: '' });
          // Dates written in this message come from Raahi's own reader: calendar sums are where AI models slip.
          const loc = parseTripPrompt(text);
          if (loc.start) {
            const end = loc.end || (loc.days ? addDays(loc.start, loc.days - 1) : (s.end && s.end >= loc.start ? s.end : ''));
            Object.assign(s, { start: loc.start, end, days: 0 });
            // A leave date only when the traveller said one ("leaving 12 feb"): the AI often copies the start date.
            if (loc.outDate) s.outDate = loc.outDate; else if (s.outDate >= loc.start) s.outDate = '';
            if (loc.retDate) s.retDate = loc.retDate; else if (s.retDate && end && s.retDate !== end) s.retDate = end;
            if (loc.events.length && end && s.events.some(e => e.date < loc.start || e.date > end)) s.events = loc.events;
          }
          hist.push({ role: 'assistant', content: [r.reply, r.question].filter(Boolean).join(' ') });
          // The question gets its own bubble with answers to tap, so the reply drops any question of its own.
          const rep = String(r.reply || '').split(/(?<=[.!?])\s+/).filter(x => !/\?\s*$/.test(x)).join(' ').trim();
          // The reply appears word by word, the way a person types (ChatGPT's streaming feel).
          if (rep && rep !== r.question) bubble(String(rep).split(/(\s+)/).map((w, i) => (/\s/.test(w) ? w : `<span class="w" style="--i:${Math.min(i, 120)}">${esc(w)}</span>`)).join(''), 'bot', 'stream');
          busy = false;
          return next(r);
        } catch (e) {
          t.remove(); aiFails++;
          console.warn('chat AI:', e.message);
          if (!toldLocal) { toldLocal = true; bubble(/used up|allowance|daily cap/i.test(e.message) ? 'My AI helper is out for today (back after midnight), so I am reading this with my own rules.' : 'My AI helper is busy, so I am reading this with my own rules for now.', 'bot', 'note'); }
        }
      }
      readLocal(text, fromChip);
      if (hist.filter(m => m.role === 'user').length === 1) {
        const got = [s.home && `from ${s.home}`, (s.places.length ? s.places.join(', ') : s.dest), s.start ? `${fmtDay(s.start)} to ${fmtDay(endDay())}` : s.days && `${s.days} days`, s.events.length && `${s.events.length} fixed time${s.events.length > 1 ? 's' : ''}`, budgetBand(s) && BUDGET_LABEL[budgetBand(s)].toLowerCase(), s.travellers && `${s.travellers} traveller${s.travellers > 1 ? 's' : ''}`].filter(Boolean);
        if (got.length) bubble(`Got it: ${esc(got.join(', '))}.`);
      }
      busy = false;
      return next();
    } finally { busy = false; }
  };

  root.addEventListener('submit', e => {
    if (e.target.id !== 'ask') return;
    e.preventDefault();
    let text = input.value.trim(); if (!text || busy) return;
    // A pasted group chat: read it, show what was understood, and carry on from that one line.
    const gc = readGroupChat(text);
    if (gc) {
      bubble(`<span class="gc">${icon('chat')}<span>Your group chat: ${esc(gc.messages)} messages from ${esc(gc.people.length)} ${gc.people.length === 1 ? 'person' : 'people'}${gc.options.length > 1 ? `. Talked about ${esc(gc.options.map(o => `${o.place} (${o.mentions})`).join(', '))}` : ''}</span></span>`, 'me');
      text = gc.sentence; hist.push({ role: 'user', content: text }); input.value = '';
      turn(text); return;
    }
    said(text); input.value = '';
    turn(text);
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#ask', root).requestSubmit(); } });
  input.addEventListener('voice-done', () => $('#ask', root).requestSubmit());
  bindMics(root);
  // A friendly opening line, like a travel agent looking up from the desk.
  // No greeting bubble: the headline and the box already say what to do (as on ChatGPT and Mindtrip).
  if (startWith) { input.value = startWith; setTimeout(() => $('#ask', root).requestSubmit(), 50); }

  root.addEventListener('click', async e => {
    const ex = e.target.closest('[data-ex]');
    if (ex) { input.value = EXAMPLES[+ex.dataset.ex]; $('#ask', root).requestSubmit(); return; }
    const sy = e.target.closest('[data-say]');
    if (sy) { if (busy) return; clearAsk(); said(sy.dataset.say); turn(sy.dataset.say, true); return; }
    const ch = e.target.closest('[data-change]');
    if (ch) {
      const k = ch.dataset.change;
      if (k === 'when') { s.start = ''; s.end = ''; s.outDate = ''; s.retDate = ''; } else if (k === 'dest') { s.dest = ''; s.places = []; s.region = null; } else if (k === 'who') { s.travellers = 0; s.kids = false; } else if (k === 'home') { s.home = ''; s.homeGeo = null; } else if (k === 'budget') { s.budget = ''; s.amount = 0; } else if (k === 'diet') { s.diet = ''; toast('Diet removed: tell me another, like "vegetarian"'); lastAsk = ''; return ask(missing(s)[0] || 'review'); }
      lastAsk = '';
      return ask(k === 'when' ? (s.days ? 'start' : 'when') : k);
    }
    const q = e.target.closest('[data-q]'); if (!q) return;
    const v = q.dataset.q;
    if (s.step === 'picks' && !v.startsWith('__')) { q.classList.toggle('on'); const set = new Set(s.places); set.has(v) ? set.delete(v) : set.add(v); s.places = [...set]; return; }
    if (v === '__done') { if (!s.places.length) { toast('Tap a place or two first'); return; } said(s.places.join(', ')); return next(); }
    if (v === '__auto') {
      // Raahi's pick: the first few towns, then in an order you can travel, starting nearest home.
      const n = Math.max(1, Math.min(4, Math.round((s.days || 4) / 2)));
      const pool = s.region.cities.filter(c => !NOT_TOWN.test(c)).slice(0, n);
      q.disabled = true;
      const [homeAt, ...at] = await Promise.all([s.homeGeo || (s.home ? findPlace(s.home).catch(() => null) : null), ...pool.map(c => searchPlaces(`${c}, ${s.region.title}`, 1).then(r => r[0] || null).catch(() => null))]);
      let order = pool;
      if (homeAt && at.every(Boolean)) {
        const left = pool.map((name, i) => ({ name, at: at[i] })); order = []; let cur = homeAt;
        while (left.length) { left.sort((a, b) => km(cur, a.at) - km(cur, b.at)); const x = left.shift(); order.push(x.name); cur = x.at; }
      }
      s.places = order; said(`You choose. ${s.places.join(', ')}.`); return next();
    }
    if (v === '__review') { clearAsk(); lastAsk = ''; return ask(missing(s)[0] || 'review'); }
    if (v === '__here') {
      if (!navigator.geolocation) { toast('This browser cannot share your location'); return; }
      const t = typing();
      navigator.geolocation.getCurrentPosition(async pos => {
        const w = await whereIs(pos.coords.latitude, pos.coords.longitude).catch(() => null);
        t.remove();
        if (w?.town) { s.home = w.town; s.homeGeo = { name: w.town, lat: pos.coords.latitude, lng: pos.coords.longitude, region: [w.state, w.country].filter(Boolean).join(', ') }; said(`From ${w.town}`); next(); }
        else toast('Could not tell the town. Type it instead.');
      }, () => { t.remove(); toast('Location is off. Type your city instead.'); }, { timeout: 12000 });
      return;
    }
    if (v === '__date') { const d = $('#ag-date', root)?.value; if (!d || d < today()) { toast('Pick a date from today on'); return; } s.start = d; s.end = ''; said(`From ${fmtDay(d)}`); return next(); }
    if (v === '__range') {
      const a = $('#ag-d1', root)?.value, b = $('#ag-d2', root)?.value;
      if (!a || !b || a < today() || b < a) { toast('Pick a first day from today on, and a last day after it'); return; }
      s.start = a; s.end = b; s.days = 0; said(`${fmtDay(a)} to ${fmtDay(b)}`); return next();
    }
    if (v === '__build') return build(q);
    clearAsk();
    if (s.step === 'start' && /^\d{4}-/.test(v)) { s.start = v; s.end = ''; said(q.textContent); return next(); }
    if (s.step === 'budget') { s.budget = v; delete s.assumed.budget; said(q.textContent); return next(); }
    if (s.step === 'who') { if (v === 'family') { s.travellers = 4; s.kids = true; } else s.travellers = +v; delete s.assumed.who; said(q.textContent); return next(); }
    if (s.step === 'when' && /^\d{1,2}$/.test(v)) { s.days = +v; said(q.textContent); return next(); }
    said(q.textContent);
    if (s.step === 'dest') { s.dest = v; s.region = null; s.places = []; return next(); }
    if (s.step === 'home') { s.home = v; s.homeGeo = null; return next(); }
    turn(v, true);
  });

  async function build(btn) {
    if (busy) return; busy = true; btn.disabled = true;
    const t = typing();
    try {
      // "manali kasol" or "darjeeling gangtok": towns typed side by side. When the whole phrase is not one place on the map
      // and each word is a place within a day's drive of the others, they are separate stops.
      if (s.places?.length) {
        const norm = v => String(v || '').toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '');
        const out = [];
        for (const n of s.places) {
          const w = n.split(/\s+/).filter(x => x.length >= 4);
          if (w.length >= 2 && w.length <= 3 && w.length === n.split(/\s+/).length && !s.info?.[n]) {
            const whole = await searchPlaces(n, 3).catch(() => []);
            const ws = norm(n).split(' ');
            if (!whole.some(p => ws.every(x => norm(p.name).includes(x)))) {
              const each = await Promise.all(w.map(x => searchPlaces(x, 3).then(r => rankPlaces(r, x)[0] || null).catch(() => null)));
              if (each.every(p => p && norm(p.name).startsWith(norm(w[each.indexOf(p)]).slice(0, 4))) && each.every(p => km(p, each[0]) < 400)) { out.push(...w.map(x => x[0].toUpperCase() + x.slice(1))); continue; }
            }
          }
          out.push(n);
        }
        if (out.length !== s.places.length) { s.places = out; if (s.dest && !out.includes(s.dest)) s.dest = out[0]; }
      }
      // Typos, local spellings and remote places: map search, then Wikipedia, then the AI, checked against the map.
      // Where the trip is, on the map, so "Kaza" is found in Spiti and not as Kazakhstan.
      const isStop = n => s.places.some(x => String(x).toLowerCase() === String(n).toLowerCase());
      const anchorOf = async n => n && !isStop(n) ? searchPlaces(n, 3).then(r => rankPlaces(r, n)[0] || null).catch(() => null) : null;
      let anchorName = s.region?.title || s.dest, anchor = await anchorOf(anchorName);
      if (!anchor && s.dest && s.dest !== anchorName) { anchorName = s.dest; anchor = await anchorOf(s.dest); }
      const radius = /country/i.test(anchor?.type || '') ? 1800 : /state|region|province|county|district/i.test(anchor?.type || '') ? 700 : 450;
      const find = async name => {
        const x = s.info[name] || {};
        const hint = x.lat != null ? { name: x.search?.split(',')[0] || name, lat: x.lat, lng: x.lng, region: x.search?.split(',').slice(1).join(',').trim() } : null;
        const near = hint ? { lat: hint.lat, lng: hint.lng } : anchor ? { lat: anchor.lat, lng: anchor.lng } : null;
        const a = x.search ? await findPlace(x.search, { near }).catch(() => null) : null;
        if (a && (!near || km(a, near) < 150)) return a;
        // The destination narrows the search only when it is an area (Rajasthan), never another stop: "Kumbhalgarh, Udaipur" finds the wildlife sanctuary, not the town.
        const area = s.dest && s.dest !== name && !(s.places || []).includes(s.dest) ? s.dest : '';
        const p = await findPlace(name, { near, radius: hint ? 400 : radius, region: area, ai: aiTask, hint }).catch(() => null);
        // The map may answer with something next door (a pass, a hotel): keep the traveller's name for the stop.
        const stem = v => String(v || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1').replace(/h/g, '').slice(0, 3);
        return p && stem(p.name) !== stem(name) && !/^(city|town|village|hamlet|locality|suburb)$/i.test(p.type || '') ? { ...p, name: name.replace(/\b\w/g, c => c.toUpperCase()), fixed: '' } : p;
      };
      const found = await Promise.all(s.places.map(find));
      const lost = s.places.filter((n, i) => !found[i]);
      if (lost.length && found.some(Boolean)) bubble(esc(`I could not place ${lost.join(', ')} on the map near ${anchorName || 'the rest of the trip'}, so the plan leaves ${lost.length > 1 ? 'them' : 'it'} out. Type ${lost.length > 1 ? 'them' : 'it'} again with the district to add ${lost.length > 1 ? 'them' : 'it'}.`));
      // Two names for one spot (Sawai Madhopur and Ranthambore) become one stop.
      const dests = [], idOf = {};
      found.forEach((p, i) => {
        if (!p) return;
        // Two names for one spot: the same map result, or within a few km (Sawai Madhopur and its park gate).
        // Without the AI's hints, a park next to its gateway town is the same base too.
        const park = x => /national_park|nature_reserve|protected_area|park|wildlife|sanctuary/i.test(`${x.type} ${x.name}`);
        const same = dests.find(d => { const j = found.indexOf(d), hi = s.info[s.places[i]]?.search, hj = s.info[s.places[j]]?.search, k = km(d, p);
          return k < 6 || (hi && hi === hj) || (!hi && !hj && k < 20 && (park(d) || park(p))); });
        if (same) { idOf[s.places[i]] = slug(same.name); return; }
        dests.push(p); idOf[s.places[i]] = slug(p.name);
      });
      if (!dests.length) {
        // A wrong spelling and a dead connection look the same from here: check the map answers at all before blaming the spelling.
        const up = navigator.onLine !== false && await searchPlaces('Delhi', 1).then(r => r.length > 0).catch(() => false);
        t.remove();
        bubble(up ? 'I could not find those places on the map. Check the spelling, or type them again.' : 'I cannot reach the map right now, so I cannot place these yet. Check your connection and tap Build again.');
        busy = false; btn.disabled = false; return;
      }
      // Home is never searched near the destination ("Mumbai, Rajasthan" finds a highway). Prefer a town or city.
      const findHome = async name => { const r = await searchPlaces(name, 5).catch(() => []); return r.find(x => /city|town|village|locality|district|county|municipality|administrative/i.test(x.type || '')) || r[0] || findPlace(name, { ai: aiTask }).catch(() => null); };
      const home = s.homeGeo || (s.home ? await findHome(s.home) : null);
      const days = Math.max(1, s.days || 3), end0 = s.end; let start = s.start || addDays(today(), 30); const end = end0 || addDays(start, days - 1);
      const far = home ? km(home, dests[0]) : 0;
      // By road, the drive sets the day: about 45 km/h on Indian highways and hill roads, with a break
      // every 200 km (an estimate). Leave early; arrive when the drive ends, not at a fixed hour.
      const lastTown = dests[dests.length - 1];
      // Into the hills the road winds and slows: more road per straight km and a slower average (an estimate).
      const roadKm = x => home ? km(home, x) * (hilly(x) ? 1.6 : 1.3) : 0;
      const speed = x => (hilly(x) ? 32 : roadKm(x) > 250 ? 45 : 50) - (s.outMode === 'bike' ? 4 : 0);
      const roadHrs = x => roadKm(x) / speed(x) + Math.floor(roadKm(x) / 200) * 0.5;
      const byRoad = dir => { const m = dir === 'out' ? s.outMode : s.retMode; return m === 'car' || m === 'bike' || m === 'bus' || (!m && roadKm(dir === 'out' ? dests[0] : lastTown) < 500); };
      const hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60 / 15) * 15 % 60).padStart(2, '0')}`;
      let arrive = s.arriveTime, outTime = s.outTime, leaveBack = s.retTime, driveNote = '';
      let halt = '';
      if (!arrive && home && byRoad('out') && roadKm(dests[0]) > 120) {
        const go = toMin(outTime || '06:00'), hrs = roadHrs(dests[0]);
        outTime ||= '06:00';
        arrive = hm(Math.min(20 * 60, Math.ceil((go + hrs * 60) / 15) * 15));
        // Over about 11 hours on the road: a night on the way, and the plan starts the day you get there.
        if (hrs > 11 && start < end) {
          halt = start; start = addDays(start, 1);
          arrive = hm(Math.min(18 * 60, Math.ceil((6 * 60 + (hrs - 10) * 60) / 15) * 15));
        }
        driveNote = `About ${Math.round(hrs)} h by ${s.outMode === 'bike' ? 'motorbike' : 'road'} (${Math.round(roadKm(dests[0]))} km at about ${speed(dests[0])} km/h with breaks${hilly(dests[0]) ? ', slower on mountain roads' : ''}, an estimate)${halt ? `: too long for one day, so you stop for the night on the way and reach ${dests[0].name.split(',')[0]} on ${fmtDay(start)}` : ''}`;
      }
      // A long train or bus that sets off on the first day gets in the next day: the plan starts there.
      // About 55 km/h door to door for Indian express trains, an evening departure (an estimate).
      if (home && s.outDate && s.outDate === start && start < end && !byRoad('out') && s.outMode !== 'flight' && roadKm(dests[0]) > 600 && !s.arriveTime) {
        const hrs = roadKm(dests[0]) / 55;
        start = addDays(start, 1);
        arrive = hm(Math.max(6 * 60, Math.min(14 * 60, 17 * 60 + hrs * 60 - 24 * 60)));
        driveNote = `You leave ${fmtDay(s.outDate)}: about ${Math.round(hrs)} h by ${s.outMode === 'bus' ? 'bus' : 'train'} for ${Math.round(roadKm(dests[0]))} km, so you reach ${dests[0].name.split(',')[0]} on ${fmtDay(start)} (an estimate; pick a real train on the trip page)`;
      }
      if (!leaveBack && home && byRoad('back') && roadKm(lastTown) > 120) leaveBack = hm(Math.max(7 * 60, Math.min(16 * 60, 21 * 60 - roadHrs(lastTown) * 60)));
      const ids = dests.map(d => slug(d.name));
      // A name the traveller used, to the stop it became.
      const lc = x => String(x || '').toLowerCase();
      const townFor = name => {
        if (!name) return '';
        if (idOf[name]) return idOf[name];
        const k = Object.keys(idOf).find(n => lc(n).includes(lc(name)) || lc(name).includes(lc(n)));
        return k ? idOf[k] : (ids.find(id => id.includes(slug(name))) || '');
      };
      const events = s.events.filter(e => e.date >= start && e.date <= end).map(e => {
        const st = e.start, sameDay = !e.endDate || e.endDate === e.date;
        let en = e.end || toHM(Math.min(toMin(st) + 180, 23 * 60 + 30));
        if (sameDay && toMin(en) <= toMin(st)) en = toHM(Math.min(toMin(st) + 180, 23 * 60 + 30));
        const big = /wedding|reception|marriage|sangeet|haldi|mehendi|party|function/i.test(e.title);
        return { title: e.title, town: townFor(e.place) || ids[0], startDate: e.date, startTime: st, endDate: sameDay ? e.date : (e.endDate > end ? end : e.endDate), endTime: en, prepHrs: big ? 2 : 0.5, note: e.note || '' };
      });
      // Sleep where the evening ends or where tomorrow's early start is.
      const nightAt = {}, nightWhy = {};
      events.forEach(ev => {
        const m = toMin(ev.startTime);
        if (m >= 15 * 60 && ev.startDate < end) { nightAt[ev.startDate] ||= ev.town; nightWhy[ev.startDate] ||= `${ev.title} runs into the evening there`; }
        if (m <= 10 * 60 && ev.startDate > start) { const d = addDays(ev.startDate, -1); nightAt[d] ||= ev.town; nightWhy[d] ||= `${ev.title} starts at ${ev.startTime} the next morning`; }
      });
      const endTown = townFor(s.retFrom) || ids[ids.length - 1];
      const p = S.active();
      if (home && !p.home) { p.home = home.name; p.homeGeo = home; }
      if (s.budget && !s.assumed.budget) p.budget = PROFILE_BUDGET[s.budget];
      S.upsertProfile(p);
      const stopNotes = Object.fromEntries(s.places.filter(n => s.info[n]?.note && idOf[n]).map(n => [idOf[n], s.info[n].note]));
      const trip = {
        id: S.uid(), created: Date.now(),
        // Up to three stops are named ("Udaipur and Kumbhalgarh"); a longer route goes by its region ("Rajasthan").
        title: `${s.dest && dests.length > 3 && !dests.some(d => d.name === s.dest) ? s.dest : dests.length === 2 ? `${dests[0].name} and ${dests[1].name}` : dests.map(d => d.name).join(', ')}, ${days} day${days > 1 ? 's' : ''}`,
        prompt: s.text || '',
        home: home ? { name: home.name, lat: home.lat, lng: home.lng, region: home.region || '' } : null,
        dests: dests.map(d => ({ name: d.name, lat: d.lat, lng: d.lng, region: d.region, type: d.type, label: d.label })),
        // Far from home: arrive early after an overnight train or a morning flight; near: arrive mid-morning by road.
        start: { date: start, time: arrive || (far > 450 ? '09:00' : '11:00'), town: ids[0], label: '' },
        end: { date: end, time: leaveBack || (far > 450 ? '17:00' : '16:00'), town: ids.includes(endTown) ? endTown : ids[ids.length - 1], label: '' }, driveNote,
        towns: ids, nights: [], events, nightAt, nightWhy, gems: !!s.gems, travellers: s.travellers || 2, kids: s.kids, pace: s.pace || p.pace || 'medium', budget: s.budget || 'mid', diet: s.diet || '', likes: s.interests?.length ? s.interests : undefined,
        profileIds: [p.id], quick: true,
        outDate: s.outDate || halt || (far > 450 && !byRoad('out') ? addDays(start, -1) : start), outTime, outMode: s.outMode,
        retDate: s.retDate || end, retMode: s.retMode, notes: s.notes, stopNotes
      };
      S.saveTrip(trip); t.remove();
      go(`#/trip/${trip.id}`);
    } catch (err) { t.remove(); bubble(esc(`${err.message || 'Place search is busy'}. Try again in a minute.`)); }
    finally { busy = false; btn.disabled = false; }
  }
}
