// The travel agent's brain: one chat turn in, the updated trip and the next question out.
// Pure functions only (no network), so tests can run them. chat.mjs does the calls.
//
// Providers, first that is set up wins, and the next one takes over when one is busy:
//   groq      GROQ_API_KEY           free tier at console.groq.com          (GROQ_MODEL)
//   gemini    RAAHI_GEMINI_KEY       free key from aistudio.google.com      (RAAHI_GEMINI_MODEL)
//   pollen    POLLINATIONS_KEY       free key from enter.pollinations.ai    (POLLINATIONS_MODEL)
//   gateway   Netlify AI Gateway     no key; Netlify adds GEMINI_API_KEY and GOOGLE_GEMINI_BASE_URL
//                                    to every function. Uses the site's Netlify credits, so it has a
//                                    small daily cap (RAAHI_AI_DAILY_USD). RAAHI_AI_GATEWAY=off stops it.
// RAAHI_AI=off switches the whole chat AI off; the site then reads trips with its own rules.

export const DEFAULTS = { groq: 'openai/gpt-oss-120b', gemini: 'gemini-flash-lite-latest', pollen: 'openai', gateway: 'gemini-flash-lite-latest' };
// Model names change; when one is not found (404), the next is tried.
export const FALLBACK_MODELS = { gemini: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest'], gateway: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest'] };
// US dollars per million tokens, set on the high side, used only for the gateway's daily cap.
export const GATEWAY_PRICE = { in: 0.25, out: 1.5 };

const off = v => /^(off|no|false|0)$/i.test(String(v ?? '').trim());

export function providers(get) {
  if (off(get('RAAHI_AI'))) return [];
  const list = [];
  if (get('GROQ_API_KEY')) list.push({ id: 'groq', kind: 'openai', base: 'https://api.groq.com/openai/v1', key: get('GROQ_API_KEY'), model: get('GROQ_MODEL') || DEFAULTS.groq, free: true });
  const ownGemini = get('RAAHI_GEMINI_KEY') || (get('GEMINI_API_KEY') && !get('GOOGLE_GEMINI_BASE_URL') ? get('GEMINI_API_KEY') : '');
  if (ownGemini) list.push({ id: 'gemini', kind: 'gemini', base: 'https://generativelanguage.googleapis.com', key: ownGemini, model: get('RAAHI_GEMINI_MODEL') || DEFAULTS.gemini, alt: get('RAAHI_GEMINI_MODEL') ? [] : FALLBACK_MODELS.gemini, free: true });
  if (get('POLLINATIONS_KEY')) list.push({ id: 'pollen', kind: 'openai', base: 'https://gen.pollinations.ai/v1', key: get('POLLINATIONS_KEY'), model: get('POLLINATIONS_MODEL') || DEFAULTS.pollen, free: true });
  if (get('GEMINI_API_KEY') && get('GOOGLE_GEMINI_BASE_URL') && !off(get('RAAHI_AI_GATEWAY'))) {
    list.push({ id: 'gateway', kind: 'gemini', base: get('GOOGLE_GEMINI_BASE_URL').replace(/\/+$/, ''), key: get('GEMINI_API_KEY'), model: get('RAAHI_GATEWAY_MODEL') || DEFAULTS.gateway, alt: get('RAAHI_GATEWAY_MODEL') ? [] : FALLBACK_MODELS.gateway, free: false });
  }
  return list;
}

const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const wd = s => { const [y, m, d] = s.split('-').map(Number); return WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; };

// Dates written in the message ("feb 19", "19th Feb"), as their next YYYY-MM-DD from today.
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function datesIn(text, today) {
  const t = String(text || '').toLowerCase(), out = [];
  const add = (mo, d) => {
    if (!mo || d < 1 || d > 31) return;
    const y = +today.slice(0, 4), p = n => String(n).padStart(2, '0');
    let s = `${y}-${p(mo)}-${p(d)}`; if (s < today) s = `${y + 1}-${p(mo)}-${p(d)}`;
    out.push(s);
  };
  for (const m of t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/g)) add(MON[m[2]], +m[1]);
  for (const m of t.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/g)) add(MON[m[1]], +m[2]);
  return out.sort();
}

// Nine days of dates with weekdays, from the first date in play, so weekday words
// ("Saturday", "by Tuesday evening") land on real dates without the model doing calendar sums.
export function calendarHint(today, trip, text = '') {
  const from = [trip?.outDate, trip?.start, ...datesIn(text, today)].filter(isYmd).sort()[0] || today;
  const out = [];
  const [y, m, d] = from.split('-').map(Number);
  for (let i = 0; i < 9; i++) {
    const x = new Date(Date.UTC(y, m - 1, d + i));
    out.push(`${x.toISOString().slice(0, 10)} ${WD[x.getUTCDay()].slice(0, 3)}`);
  }
  return out.join(', ');
}

export function systemPrompt(today) {
  return `You are Raahi, a warm and sharp travel agent inside a trip planning website used mostly by Indian travellers. You chat with one traveller to set up one trip. The website then builds the day by day plan, maps and bookings from the trip you return.

Today is ${today} (${wd(today)}). A month or date that has already passed this year means next year.

Reply with ONLY one JSON object, no other text:
{
 "reply": "under 35 words, one or two short sentences, warm and specific like a top travel agent: the plan in a phrase plus one thing worth knowing for these dates or places (a timing tip, the season, what to book early); never just repeat their message back",
 "trip": {
  "home": "home city where the journey starts and ends, or empty",
  "dest": "the region, state or country of the trip, or empty",
  "places": [{"name": "the stop's correct name", "search": "name a map search finds, with district, state and country", "lat": approximate latitude, "lng": approximate longitude, "note": "what they want there, or empty"}],
  "start": "YYYY-MM-DD, the first day at the first stop",
  "end": "YYYY-MM-DD, the day they leave the last stop for home",
  "days": number of days from start to end counting both,
  "outDate": "YYYY-MM-DD they leave home", "outTime": "HH:MM or empty", "outMode": "train|flight|bus|car|empty",
  "arriveTime": "HH:MM they reach the first stop, or empty",
  "retFrom": "the stop they leave from at the end", "retDate": "YYYY-MM-DD", "retTime": "HH:MM or empty", "retMode": "train|flight|bus|car|empty",
  "month": month number if only a month is known, else 0,
  "budget": "low|mid|high or empty", "amount": total budget in rupees or 0,
  "travellers": number or 0, "kids": true or false, "pace": "light|medium|intense or empty",
  "diet": "vegetarian|vegan|jain|eggetarian|halal|nonveg or empty, only if they said so",
  "interests": ["short words"],
  "events": [{"title": "short", "place": "a stop name from places", "date": "YYYY-MM-DD", "start": "HH:MM", "endDate": "YYYY-MM-DD", "end": "HH:MM", "note": "say 'Time assumed' and why when you guessed the time"}],
  "notes": ["only wishes not already in places, events or dates; usually none"]
 },
 "ask": "dest|picks|home|dates|budget|who|none",
 "question": "the one next question in plain words, or empty",
 "options": ["2 to 5 short tap answers to that question"],
 "ready": true or false
}

How to work:
- Talk like a thoughtful human travel agent who has been to these places. Understand misspellings, local and transliterated names and half remembered places ("jageswar", "sawai maddhopur", "that blue city") and use the correct name; mention a correction in the reply only when it is not obvious. For remote places, think of the nearest road head or town.
- Read the whole conversation and the current trip every time. Never ask for something the traveller already gave, in any words. If they say they already told you, find it in the conversation and use it.
- Infer what a good travel agent would infer and say it in the reply in a short clause, so they can correct you. Examples: a wedding in the middle of a Bundi trip is in Bundi; "a safari at Ranthambore" means staying near Sawai Madhopur; an evening train from Mumbai to Rajasthan arrives the next morning.
- Pin weekday words to real dates next to the dates they gave, in the same week as the trip: the first such weekday on or after the day they leave home. Copy dates from the calendar line in the message; never work them out yourself.
- Never invent a date or a time. If they give only a month ("in April"), set month and days and leave start, end, outDate and retDate empty: Raahi asks the day. Leave a time empty unless they said it ("9pm train", "evening flight").
- Ask at most one question per turn, the most useful missing thing. To build a plan you need: where (places, or a region), the home city, and dates (or a month and a length). Never ask about budget or who is coming: fill budget, amount and travellers only when the traveller gave them or clearly implied them ("with my wife" is 2); otherwise leave them empty and 0, and Raahi shows a default they can change.
- Times you guessed (a train's departure, an arrival) are fine; leave a time empty rather than invent one when nothing suggests it.
- places are the stops in visiting order. Each real place once, even if they return to it later. For a national park or a famous sight, search is its base town and state, like "Sawai Madhopur, Rajasthan" for Ranthambore.
- For a road or motorbike trip, no day's drive should pass about 8 hours: when the first stop is further than that from home, or the trip is a mountain circuit, list the usual overnight stops in driving order (Spiti from Delhi on a bike: Narkanda, Sangla, Kalpa, Tabo, Kaza, Chandratal, Manali). Put what they asked for in that stop's note.
- If they name only a region or country and no stops, pick the classic stops yourself for their days, interests and season (about one stop for every two days, in a sensible route from home), put them in places with a short note each, and say in the reply which ones you picked so they can change them. Leave places empty and set ask to "picks" only when the area is too vague to choose (like "somewhere in Asia").
- events are fixed times: safaris, a wedding, a show, a match, a flight within the trip. Ranthambore safaris run about 06:30 to 10:00 and 14:30 to 18:00 in winter, 06:00 to 09:30 and 15:00 to 18:30 in summer. For a wedding or party with no end given, end the next day at 12:00.
- ready is true once places (or dest), home and dates are known, even with budget and travellers empty. Then question is empty, options are empty, ask is "none", and the reply recaps the trip in one sentence and says it is ready to build.
- If they ask a travel question, answer it briefly in reply, then continue.
- Plain words, warm, no emoji, no lists in reply, never use the characters \u2013 or \u2014. Never invent bookings, prices or availability.`;
}

export function userTurn(text, trip, today, earlier = '') {
  return `Calendar: ${calendarHint(today, trip, `${earlier} ${text}`)}.
Current trip: ${JSON.stringify(trip || {})}
Traveller: ${text}`;
}

// Chat history to provider messages. The last user message carries the calendar and the current trip.
export function buildMessages({ messages, trip, today }) {
  const hist = (messages || []).slice(-14).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 1500) })).filter(m => m.content);
  if (!hist.length || hist[hist.length - 1].role !== 'user') throw new Error('The last message must be from the traveller');
  const last = hist.pop();
  const earlier = hist.filter(m => m.role === 'user').map(m => m.content).join(' ');
  return [...hist, { role: 'user', content: userTurn(last.content, trip, today, earlier) }];
}

export function request(p, { messages, trip, today }) {
  const sys = systemPrompt(today), msgs = buildMessages({ messages, trip, today });
  if (p.kind === 'gemini') {
    return {
      url: `${p.base}/v1beta/models/${encodeURIComponent(p.model)}:generateContent`,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': p.key },
      body: { systemInstruction: { parts: [{ text: sys }] }, contents: msgs.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 1500 } }
    };
  }
  return {
    url: `${p.base}/chat/completions`,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
    body: { model: p.model, messages: [{ role: 'system', content: sys }, ...msgs], response_format: { type: 'json_object' }, temperature: 0.2, max_tokens: 1500 }
  };
}

// Provider answer to { text, usage: { input, output } }.
export function readAnswer(p, j) {
  if (p.kind === 'gemini') {
    const text = (j?.candidates?.[0]?.content?.parts || []).filter(x => !x.thought).map(x => x.text || '').join('');
    const u = j?.usageMetadata || {};
    return { text, usage: { input: u.promptTokenCount || 0, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) } };
  }
  const u = j?.usage || {};
  return { text: j?.choices?.[0]?.message?.content || '', usage: { input: u.prompt_tokens || 0, output: u.completion_tokens || 0 } };
}

export function parseJson(text) {
  const s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try { return JSON.parse(s); } catch { /* try the outer braces */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('No JSON in the answer');
  return JSON.parse(s.slice(a, b + 1));
}

// Keep only well formed values. Dashes become commas: the site never shows en or em dashes.
const str = (v, n = 120) => String(v ?? '').replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
const ymdOk = v => isYmd(v) ? v : '';
const hm = v => { const m = String(v || '').match(/^(\d{1,2}):(\d{2})/); return m && +m[1] < 24 && +m[2] < 60 ? `${m[1].padStart(2, '0')}:${m[2]}` : ''; };
const intIn = (v, lo, hi) => { const n = Math.round(+v); return Number.isFinite(n) && n >= lo && n <= hi ? n : 0; };
const oneOf = (v, list) => list.includes(String(v || '').toLowerCase()) ? String(v).toLowerCase() : '';
const MODES = ['train', 'flight', 'bus', 'car'];

export function clean(out) {
  const t = out?.trip || {};
  const ll = p => { const a = +p?.lat, b = +p?.lng; return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && (a || b) ? { lat: +a.toFixed(4), lng: +b.toFixed(4) } : {}; };
  const places = (Array.isArray(t.places) ? t.places : []).slice(0, 12).map(p => typeof p === 'string' ? { name: str(p, 60), search: '', note: '' } : { name: str(p?.name, 60), search: str(p?.search, 90), note: str(p?.note, 120), ...ll(p) }).filter(p => p.name);
  const seen = new Set();
  const uniq = places.filter(p => { const k = p.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  const events = (Array.isArray(t.events) ? t.events : []).slice(0, 12).map(e => ({ title: str(e?.title, 60), place: str(e?.place, 60), date: ymdOk(e?.date), start: hm(e?.start), endDate: ymdOk(e?.endDate) || ymdOk(e?.date), end: hm(e?.end), note: str(e?.note, 160) })).filter(e => e.title && e.date && e.start);
  let start = ymdOk(t.start), end = ymdOk(t.end);
  if (start && end && end < start) end = '';
  const trip = {
    home: str(t.home, 60), dest: str(t.dest, 60), places: uniq, start, end, days: intIn(t.days, 0, 60),
    outDate: ymdOk(t.outDate), outTime: hm(t.outTime), outMode: oneOf(t.outMode, MODES), arriveTime: hm(t.arriveTime),
    retFrom: str(t.retFrom, 60), retDate: ymdOk(t.retDate), retTime: hm(t.retTime), retMode: oneOf(t.retMode, MODES),
    month: intIn(t.month, 0, 12), budget: oneOf(t.budget, ['low', 'mid', 'high']), amount: intIn(t.amount, 0, 1e8),
    travellers: intIn(t.travellers, 0, 40), kids: t.kids === true, pace: oneOf(t.pace, ['light', 'medium', 'intense']),
    diet: oneOf(t.diet, ['vegetarian', 'vegan', 'jain', 'eggetarian', 'halal', 'nonveg']),
    interests: (Array.isArray(t.interests) ? t.interests : []).slice(0, 8).map(x => str(x, 24)).filter(Boolean),
    events, notes: (Array.isArray(t.notes) ? t.notes : []).slice(0, 6).map(x => str(x, 140)).filter(Boolean)
  };
  const ask = oneOf(out?.ask, ['dest', 'picks', 'home', 'dates', 'budget', 'who', 'none']) || 'none';
  return {
    reply: str(out?.reply, 600), trip, ask,
    question: str(out?.question, 240),
    options: (Array.isArray(out?.options) ? out.options : []).slice(0, 6).map(x => str(x, 40)).filter(Boolean),
    ready: out?.ready === true
  };
}

export const gatewayUsd = u => (u.input * GATEWAY_PRICE.in + u.output * GATEWAY_PRICE.out) / 1e6;
