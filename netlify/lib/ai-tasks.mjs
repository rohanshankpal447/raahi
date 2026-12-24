// One-shot AI tasks behind /api/chat ({ task, input }), next to the trip chat.
//   resolve: a misspelt or little-known place name to real places with coordinates
//   places:  a local guide's list of sights, food and stays for a town the open data knows little about
//   brief:   advice fitted to one trip: food plan, stay types and local chains, SIM, money, getting around, alerts
// Pure functions only: prompts, input checks and answer cleaning. chat.mjs makes the calls.

const str = (v, n = 120) => String(v ?? '').replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, lo, hi) => { const n = +v; return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const arr = (v, n) => (Array.isArray(v) ? v : []).slice(0, n);
const latlng = o => { const lat = num(o?.lat, -90, 90), lng = num(o?.lng, -180, 180); return lat != null && lng != null && !(lat === 0 && lng === 0) ? { lat: +lat.toFixed(5), lng: +lng.toFixed(5) } : { lat: null, lng: null }; };
const oneOf = (v, list, d = '') => list.includes(String(v || '').toLowerCase()) ? String(v).toLowerCase() : d;
export class BadTask extends Error {}
const need = (v, what, n = 120) => { const s = str(v, n); if (!s) throw new BadTask(`Missing ${what}`); return s; };

const RULES = `Reply with ONLY one JSON object, no other text. Plain words, no emoji, never the characters \u2013 or \u2014. If you are not sure something exists or is open, leave it out rather than guess. Coordinates are decimal degrees; give your best estimate and never 0,0.`;

export const TASKS = {
  resolve: {
    maxTokens: 500, ground: true,
    system: `You find real places on Earth from names that may be misspelt, partial, local or transliterated (Hindi, Marathi, regional names), like a well travelled local would. ${RULES}
{"places":[{"name":"official name in English","also":"other common spellings","kind":"town|village|temple|park|peak|lake|fort|beach|island|region|state|country|other","region":"state or province, country","lat":0,"lng":0,"why":"why this is the one meant, under 15 words"}]}
Give 1 to 3 places, best match first. Use the trip context to choose between places with the same name.`,
    build(i) { return { text: `Name as typed: ${need(i.name, 'name', 90)}\nTrip context: ${str(i.context, 200) || 'none'}`, key: `${str(i.name, 90).toLowerCase()}|${str(i.context, 200).toLowerCase()}` }; },
    clean(o) {
      return { places: arr(o?.places, 3).map(p => ({ name: str(p?.name, 80), also: str(p?.also, 120), kind: str(p?.kind, 20), region: str(p?.region, 90), ...latlng(p), why: str(p?.why, 120) })).filter(p => p.name && p.lat != null) };
    }
  },

  places: {
    maxTokens: 3200, ground: true,
    system: `You are a local guide who knows every town, village, temple and trail, including remote ones in the Himalaya, the North East, Africa or the Andes. List what a visitor should actually see, eat and stay at in and around one place. ${RULES}
{"sights":[{"name":"","kind":"temple|fort|palace|museum|viewpoint|lake|waterfall|trek|park|wildlife|village|market|heritage|beach|cave|garden|other","lat":0,"lng":0,"km":distance from the centre,"hours":"HH:MM-HH:MM or empty","dur":hours on site,"best":"sunrise|morning|afternoon|sunset|evening|any","fee":"short, or empty","why":"why go, under 20 words","tip":"one practical tip, under 20 words"}],
 "eat":[{"name":"","kind":"restaurant|dhaba|cafe|street food|sweet shop|bakery","veg":true or false,"price":"low|mid|high","lat":0,"lng":0,"known_for":"under 12 words"}],
 "stay":[{"name":"","kind":"hotel|homestay|hostel|guest house|government rest house|resort|camp|dharamshala|ashram","price":"low|mid|high","per_night":"rough range in local currency","lat":0,"lng":0,"why":"under 15 words"}],
 "tips":["up to 5 short local tips: best season, permits, network, ATMs, road conditions, dress code"]}
Up to 14 sights within about 40 km, best first; up to 6 places to eat; up to 6 stays across budgets. Include well loved local places, not only famous ones.`,
    build(i) {
      const town = need(i.town, 'town', 80);
      const have = arr(i.have, 30).map(x => str(x, 60)).filter(Boolean);
      return { text: `Place: ${town}, ${str(i.region, 90)}\nCentre: ${num(i.lat, -90, 90) ?? '?'}, ${num(i.lng, -180, 180) ?? '?'}\nAlready found from maps (add better ones, keep the best of these): ${have.join('; ') || 'nothing'}`, key: `${town.toLowerCase()}|${(+i.lat || 0).toFixed(2)},${(+i.lng || 0).toFixed(2)}` };
    },
    clean(o) {
      const KINDS = ['temple', 'fort', 'palace', 'museum', 'viewpoint', 'lake', 'waterfall', 'trek', 'park', 'wildlife', 'village', 'market', 'heritage', 'beach', 'cave', 'garden', 'other'];
      return {
        sights: arr(o?.sights, 14).map(p => ({ name: str(p?.name, 80), kind: oneOf(p?.kind, KINDS, 'other'), ...latlng(p), km: num(p?.km, 0, 200), hours: /^\d{1,2}:\d{2}-\d{1,2}:\d{2}$/.test(str(p?.hours, 11)) ? str(p.hours, 11) : '', dur: num(p?.dur, 0.25, 12) || 1.5, best: oneOf(p?.best, ['sunrise', 'morning', 'afternoon', 'sunset', 'evening', 'any'], 'any'), fee: str(p?.fee, 40), why: str(p?.why, 160), tip: str(p?.tip, 160) })).filter(p => p.name),
        eat: arr(o?.eat, 6).map(p => ({ name: str(p?.name, 70), kind: str(p?.kind, 20), veg: p?.veg === true, price: oneOf(p?.price, ['low', 'mid', 'high'], 'mid'), ...latlng(p), known_for: str(p?.known_for, 100) })).filter(p => p.name),
        stay: arr(o?.stay, 6).map(p => ({ name: str(p?.name, 70), kind: str(p?.kind, 30), price: oneOf(p?.price, ['low', 'mid', 'high'], 'mid'), per_night: str(p?.per_night, 40), ...latlng(p), why: str(p?.why, 120) })).filter(p => p.name),
        tips: arr(o?.tips, 5).map(x => str(x, 200)).filter(Boolean)
      };
    }
  },

  transport: {
    maxTokens: 1800, ground: true,
    system: `You are an Indian Railways and travel timetable expert. List the real scheduled trains (or flights or buses when asked, or when no train fits) that take this traveller from one place to another on that date, with the real station or airport names and codes and the usual departure and arrival times. Prefer direct services; include the nearest railhead or airport to the destination and how to get from it to the town. Never invent a train: if unsure of a number or a time, leave it out. ${RULES}
{"hub":{"name":"station or airport that serves the destination","code":"","kind":"station|airport|bus stand","km":distance to the town,"last_mile":"how to get to the town, time and rough cost"},
 "options":[{"mode":"train|flight|bus","number":"","name":"","from":"departure station or airport with code","dep":"HH:MM","to":"arrival station or airport with code","arr":"HH:MM","days":"day offset of arrival: 0 same day, 1 next day","runs":"days it runs, like Daily or Mon Thu","duration":"like 11 h 40 m","classes":"like 3A 2A SL","fare":"rough fare range in rupees for one adult"}],
 "note":"one line: how sure you are, and what to check"}
Up to 5 options, the best fits first: for an outward trip, arriving at a sensible hour; for a return, leaving after the traveller's last plans.`,
    build(i) {
      const from = need(i.from, 'from', 80), to = need(i.to, 'to', 80);
      const text = [`From: ${from}${i.fromRegion ? `, ${str(i.fromRegion, 60)}` : ''}`, `To: ${to}${i.toRegion ? `, ${str(i.toRegion, 60)}` : ''}`, `Date of travel: ${str(i.date, 10)} (${str(i.weekday, 10)})`, `Direction: ${i.dir === 'back' ? 'return home' : 'outward'}`, `Mode wanted: ${str(i.mode, 10) || 'train, else the best'}`, i.after ? `Leave after: ${str(i.after, 5)}` : '', i.before ? `Arrive before: ${str(i.before, 5)}` : '', `Travellers: ${num(i.travellers, 1, 40) || 2}`].filter(Boolean).join('\n');
      return { text, key: text.toLowerCase() };
    },
    clean(o) {
      const h = o?.hub || {};
      const hm = v => /^\d{1,2}:\d{2}$/.test(str(v, 5)) ? str(v, 5).padStart(5, '0') : '';
      return {
        hub: { name: str(h.name, 80), code: str(h.code, 10), kind: str(h.kind, 20), km: num(h.km, 0, 500), last_mile: str(h.last_mile, 140) },
        options: arr(o?.options, 5).map(x => ({ mode: oneOf(x?.mode, ['train', 'flight', 'bus'], 'train'), number: str(x?.number, 12), name: str(x?.name, 70), from: str(x?.from, 80), dep: hm(x?.dep), to: str(x?.to, 80), arr: hm(x?.arr), days: num(x?.days, 0, 3) || 0, runs: str(x?.runs, 40), duration: str(x?.duration, 20), classes: str(x?.classes, 40), fare: str(x?.fare, 50) })).filter(x => x.dep && x.arr && (x.name || x.number)),
        note: str(o?.note, 200)
      };
    }
  },

  brief: {
    maxTokens: 3000, ground: true,
    system: `You are an experienced travel agent preparing a short brief for one specific traveller and trip. Fit every line to their diet, budget, group, home country and destinations: a vegetarian Indian in Thailand needs Indian or vegetarian restaurants, words to say, and ready to eat packets with quantities; a solo budget traveller in India gets Zostel or goStops style hostels, elsewhere the hostel chains of that region; a family gets family rooms; luxury gets the right hotels. Skip what does not apply. ${RULES}
{"food":{"plan":"2 to 3 sentences","look_for":["short search words for restaurants, like Indian, pure veg, Jain, halal"],"carry":[{"item":"","qty":"for the whole trip and group","why":"under 12 words"}],"say":[{"phrase":"in the local language, Latin letters","means":""}]},
 "stay":{"plan":"1 to 2 sentences","types":["what to search for"],"chains":[{"name":"","where":"which towns or countries","price":"per night, local currency"}],"areas":[{"town":"","area":"neighbourhood","why":"under 12 words"}]},
 "sim":{"needed":true or false,"plan":"1 sentence","options":[{"name":"","cost":"","where":"where to buy","note":"eSIM, ID needed, coverage"}]},
 "money":{"plan":"cash, cards, UPI, ATMs, tipping, in 1 to 2 sentences"},
 "transit":[{"city":"","has":true or false,"system":"official name of the metro, tram or bus network, or empty","hours":"","fares":"typical fares in local currency","card":"travel card or app to buy, or empty","tips":"under 25 words"}],
 "alerts":[{"title":"","text":"under 30 words"}]}
transit: one entry per destination city where public transport is useful to a visitor; system must run inside that city itself (never a network of a different, bigger city); has false for towns where autos, cabs or walking are the way, which is most towns under a million people. alerts: altitude, permits (Inner Line, protected areas), closures, scams, network dead zones, festival crowds, weather risks for the dates. carry: only when the food there will be hard for this traveller's diet (abroad, remote areas, strict Jain or vegan); an empty list for ordinary trips within India where their food is easy to find. Up to 6 carry items, 5 chains, 5 phrases, 5 alerts.`,
    build(i) {
      const t = i.trip || {};
      const dests = arr(t.dests, 8).map(d => `${str(d?.name, 60)} (${str(d?.region, 60)})`).filter(x => x.length > 4);
      if (!dests.length) throw new BadTask('Missing destinations');
      const line = [`Destinations in order: ${dests.join(', ')}`, `Dates: ${str(t.start, 10)} to ${str(t.end, 10)}`, `Home: ${str(t.home, 60) || 'unknown'}, ${str(t.homeCountry, 40) || 'India'}`,
        `Travellers: ${num(t.travellers, 1, 40) || 2}${t.kids ? ' with kids' : ''}${t.solo ? ', solo' : ''}`, `Budget: ${str(t.budget, 20) || 'mid'}`, `Diet: ${str(t.diet, 30) || 'any'}${arr(t.cuisines, 6).length ? `, likes ${arr(t.cuisines, 6).map(x => str(x, 20)).join(', ')}` : ''}`,
        `Interests: ${arr(t.interests, 8).map(x => str(x, 20)).join(', ') || 'general'}`, `Pace: ${str(t.pace, 12) || 'medium'}`].join('\n');
      return { text: line, key: line.toLowerCase() };
    },
    clean(o) {
      const f = o?.food || {}, s = o?.stay || {}, m = o?.sim || {};
      return {
        food: { plan: str(f.plan, 500), look_for: arr(f.look_for, 6).map(x => str(x, 30)).filter(Boolean), carry: arr(f.carry, 6).map(c => ({ item: str(c?.item, 60), qty: str(c?.qty, 60), why: str(c?.why, 100) })).filter(c => c.item), say: arr(f.say, 5).map(c => ({ phrase: str(c?.phrase, 60), means: str(c?.means, 60) })).filter(c => c.phrase) },
        stay: { plan: str(s.plan, 400), types: arr(s.types, 5).map(x => str(x, 30)).filter(Boolean), chains: arr(s.chains, 5).map(c => ({ name: str(c?.name, 50), where: str(c?.where, 80), price: str(c?.price, 40) })).filter(c => c.name), areas: arr(s.areas, 8).map(a => ({ town: str(a?.town, 50), area: str(a?.area, 60), why: str(a?.why, 100) })).filter(a => a.area) },
        sim: { needed: m.needed === true, plan: str(m.plan, 300), options: arr(m.options, 4).map(x => ({ name: str(x?.name, 50), cost: str(x?.cost, 50), where: str(x?.where, 80), note: str(x?.note, 100) })).filter(x => x.name) },
        money: { plan: str(o?.money?.plan, 400) },
        transit: arr(o?.transit, 8).map(x => ({ city: str(x?.city, 50), has: x?.has === true, system: str(x?.system, 70), hours: str(x?.hours, 50), fares: str(x?.fares, 80), card: str(x?.card, 80), tips: str(x?.tips, 200) })).filter(x => x.city),
        alerts: arr(o?.alerts, 5).map(a => ({ title: str(a?.title, 60), text: str(a?.text, 240) })).filter(a => a.title)
      };
    }
  }
};

// Provider request for a one-shot task. Grounding (Google Search) only with the owner's own Gemini key:
// on the Netlify gateway it would be billed per request.
export function taskRequest(p, task, text, { ground = false } = {}) {
  const t = typeof task === 'string' ? TASKS[task] : task;
  if (p.kind === 'gemini') {
    const body = { systemInstruction: { parts: [{ text: t.system }] }, contents: [{ role: 'user', parts: [{ text }] }], generationConfig: { temperature: 0.3, maxOutputTokens: t.maxTokens } };
    if (ground && t.ground) body.tools = [{ google_search: {} }];
    else body.generationConfig.responseMimeType = 'application/json';
    return { url: `${p.base}/v1beta/models/${encodeURIComponent(p.model)}:generateContent`, headers: { 'content-type': 'application/json', 'x-goog-api-key': p.key }, body };
  }
  return { url: `${p.base}/chat/completions`, headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` }, body: { model: p.model, messages: [{ role: 'system', content: t.system }, { role: 'user', content: text }], response_format: { type: 'json_object' }, temperature: 0.3, max_tokens: t.maxTokens } };
}

// The Claude tasks (netlify/lib/claude-core.mjs) answered by the free model instead: same input checks,
// same cleaning, with the JSON schema written into the prompt. So "Ask", "Refine", food picks and the
// packing list work with the AI that is switched on, Claude or not.
export function fromClaudeTask(ct, system) {
  return {
    maxTokens: Math.min(4000, ct.maxTokens || 2000), ground: false,
    system: `${system}\n\nReply with ONLY one JSON object that matches this JSON schema, no other text, never the characters \u2013 or \u2014:\n${JSON.stringify(ct.schema)}`,
    build(i) { const b = ct.build(i); return { text: b.text, key: b.text, known: b.known }; },
    clean: (o, known) => ct.clean(o, known)
  };
}
