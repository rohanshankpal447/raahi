// The travel agent: read a trip described in plain words (typed or spoken) and work out
// what is still missing, one question at a time. No AI needed; Claude can refine it when on.
//   "From Mumbai to Rajasthan for 5 days in February, mid budget, 2 of us,
//    must see Ranthambore, Bundi and Chittorgarh"
import { addDays, today } from './ui.js';

// A whole word that is a month ("mar", "march"), not a place that starts like one (Margao, Junagadh, Mayapur).
const isMonth = w => /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?)$/i.test(String(w || '').trim().split(/\s+/)[0]);
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, couple: 2 };
const pad = n => String(n).padStart(2, '0');
const num = w => /^\d+$/.test(w) ? +w : NUM[w.toLowerCase()];
const cap = s => s.replace(/\s+/g, ' ').trim().replace(/^(the|a)\s+/i, '').replace(/[.,;:!?]+$/, '').replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
// Words that end a place name.
const STOP = '(?=\\s+(?:to|for|in|on|from|with|over|during|this|next|by|and|then|starting|leaving|around|within|under|on a|budget|mid|low|high|luxury|must|shortlist|covering|including|we|i|me|my)\\b|\\s+\\d|[,.;!?]|$)';
const PLACE = "([A-Za-z][A-Za-z .'()&-]{1,40}?)";

function nextDate(month, day, now) {
  const y = +now.slice(0, 4);
  let d = `${y}-${pad(month)}-${pad(day)}`;
  if (d < now) d = `${y + 1}-${pad(month)}-${pad(day)}`;
  return d;
}
const weekday = ymd => new Date(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)).getDay();
const nextFriday = from => { let d = addDays(from, 1); while (weekday(d) !== 5) d = addDays(d, 1); return d; };

const WDS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WD_RE = /\b(sunday|monday|tuesday|tues|wednesday|weds|thursday|thurs|friday|saturday)\b/g;
const wdIndex = w => WDS.findIndex(x => x.startsWith(w.slice(0, 3)));
// The first date on or after `from` that falls on weekday `w`.
const onOrAfter = (from, w) => { let d = from; for (let i = 0; i < 7 && weekday(d) !== w; i++) d = addDays(d, 1); return d; };
// "5pm", "9 pm", "17:30", "9:15 am" to HH:MM.
function clock(s) {
  const m = String(s || '').match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b|\b(\d{1,2}):(\d{2})\b/i);
  if (!m) return '';
  let h = +(m[1] || m[4]); const mi = +(m[2] || m[5] || 0);
  if (m[3]) { if (/pm/i.test(m[3]) && h < 12) h += 12; if (/am/i.test(m[3]) && h === 12) h = 0; }
  return h < 24 && mi < 60 ? `${pad(h)}:${pad(mi)}` : '';
}
const modeOf = s => /\btrain|rail\b/.test(s) ? 'train' : /\bfl(?:y|ight)\b/.test(s) ? 'flight' : /\bbus\b/.test(s) ? 'bus' : /\b(?:bikes?|motorbikes?|motorcycles?|bullet|royal enfield|riding|ride)\b/.test(s) ? 'bike' : /\b(?:drive|driving|car|road ?trip|self drive)\b/.test(s) ? 'car' : '';
const TRIP_WORDS = 'backpacking|backpack|road|roadtrip|bike|biking|motorbike|motorcycle|cycling|family|families|solo|honeymoon|babymoon|diwali|deepavali|holi|christmas|xmas|eid|navratri|durga puja|pongal|onam|weekend|rafting|yoga|trekking|trek|camping|taking|first|girls|boys|friends|office|college|work|business|anniversary|birthday|bachelor|bachelorette|pilgrimage|spiritual|wildlife|beach|beaches|hill|hills|mountain|mountains|snow|heritage|foodie|shopping|adventure|luxury|budget|cheap|relaxing|vacation|holiday|tour|trip|long|short|quick|plan|planning|summer|winter|monsoon|new year|scuba|diving|skiing|paragliding';
const TRIP_WORD = new RegExp(`^(?:${TRIP_WORDS})$`, 'i');
// "Leh Ladakh bike" is Leh Ladakh; "Rishikesh rafting" is Rishikesh.
const trimTrip = s => { const w = String(s || '').trim().split(/\s+/); while (w.length > 1 && TRIP_WORD.test(w[w.length - 1])) w.pop(); return w.join(' '); };
const NOT_PLACE = new RegExp(`^(?:${[...WDS, 'morning', 'afternoon', 'evening', 'night', 'safari', 'safaris', 'wedding', 'back', 'home', 'train', 'flight', 'bus', 'day', 'days', 'we', 'i', 'it', 'there', 'both', 'next', 'the', 'a', 'our', 'my', 'friend', 'friends', 'attend', 'leave', 'return', 'come', 'reach', 'stay', 'rest', 'explore', 'just', 'also', 'go', 'head', 'drive', 'take', 'catch', 'by', 'in', 'on', 'at', 'for'].join('|')})$`, 'i');

export function parseTripPrompt(raw, now = today()) {
  const text = ` ${String(raw || '').replace(/[\u2013\u2014]/g, '-').replace(/\.{2,}/g, '. ').replace(/\s+/g, ' ').trim()} `;
  const t = text.toLowerCase();
  const out = { text: raw, home: '', dest: '', places: [], days: 0, start: '', end: '', month: 0, budget: '', amount: 0, travellers: 0, kids: false, pace: '', interests: [], outDate: '', outMode: '', retDate: '', retTime: '', retMode: '', retFrom: '', events: [], diet: '' };
  // Drop "want to", "planning to" and the must-see clause, so "must visit Tokyo" is not read as the destination.
  const mustRe = /\b(?:must[\s-]?(?:see|visit|do|haves?)|must include|shortlist(?:ed)?(?: places)?|want to see|wish ?list|covering|cover|including|places?:)\s*(?:are|is|:)?\s*([^.;!?]+)/i;
  const mm = text.match(mustRe);
  // The must-see list ends where the sentence moves on: "in June", "for 10 days", "from Chandigarh".
  const mustBody = mm ? mm[1].split(/\s+(?:in|for|from|on|this|next|with|by|during|starting|leaving|under|within)\s+/i)[0] : '';
  const clean = (mm ? text.replace(mm[0].slice(0, mm[0].length - mm[1].length) + mustBody, ' . ') : text).replace(/\b(?:(?:i|we)\s+)?(?:want|would like|wanna|need|plan|am planning|are planning|planning|have)\s+to\s+/gi, ' ').replace(/\b(?:going|like|love)\s+to\s+/gi, ' ');

  // Base home: "from Mumbai", "based in Pune", "I live in Delhi", "home is Bengaluru".
  const home = clean.match(new RegExp(`\\b(?:from|based in|based out of|live in|living in|home is|home in|base is|base location is|starting from|leaving from|start from)\\s+${PLACE}${STOP}`, 'i'));
  if (home && !isMonth(home[1]) && !/^\d/.test(home[1])) out.home = cap(home[1]);
  // Destination: "to Rajasthan", "trip to Kerala", "visit Japan", "go to Goa".
  // Every match, not just the first: in "trip in june for 5 days to coorg" the month is skipped and Coorg is kept.
  const dests = [...clean.matchAll(new RegExp(`\\b(?:to|visit|visiting|explore|exploring|holiday in|vacation in|trip in|travel(?:ling)? in)\\s+${PLACE}${STOP}`, 'gi'))];
  const dest = dests.find(d => !/^(see|visit|go|do|be|the|a|mon|tues?|wed|thur?s?|fri|sat|sun)$/i.test(d[1].trim()) && !NOT_PLACE.test(d[1].trim().split(' ')[0]) && !isMonth(d[1]) && !TRIP_WORD.test(d[1].trim().split(' ')[0]));
  if (dest) out.dest = cap(trimTrip(dest[1]));
  // "rajasthan trip - feb 19 ... to sawai madhopur": the region leads, the "to" place is the first stop.
  const leadLow = clean.match(/^\s*([a-z][a-z.'-]+(?: [a-z][a-z.'-]+){0,2})\s+(?:trip|getaway|holiday|vacation|tour|road ?trip)\b/i);
  let firstStop = '';
  if (leadLow && !TRIP_WORD.test(leadLow[1].split(' ')[0]) && !/^(i|we|my|our|a|the|weekend|family|solo|honeymoon|long|plan|trip|this|next|one|day|short|quick|road|vegetarian|veg|vegan|jain|budget|cheap|luxury|backpacking|girls|boys|friends|office|college|work|business|anniversary|birthday)$/i.test(leadLow[1].split(' ')[0])) {
    const region = cap(trimTrip(leadLow[1]));
    if (out.dest && out.dest.toLowerCase() !== region.toLowerCase()) firstStop = out.dest;
    out.dest = region;
  }
  // "Kerala trip ...", "Japan 8 days ...", "Udaipur 20 to 24 Feb": the place leads the sentence.
  if (!out.dest) {
    const lead = clean.match(/^\s*([A-Z][A-Za-z.'-]+(?: [A-Z][A-Za-z.'-]+){0,2})\s+(?:trip|getaway|holiday|vacation|tour|road ?trip|for|in|on|this|next|\d+|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\s+(?:to|till|-))/) || clean.match(/\b([A-Z][a-z]+(?: [A-Z][a-z]+)?)\s+(?:trip|getaway|holiday|vacation|tour|road ?trip)\b/);
    if (lead && !/^(I|We|My|Our|A|The|Weekend|Family|Solo|Honeymoon|Long|Plan|Trip)$/.test(lead[1]) && !TRIP_WORD.test(lead[1].split(' ')[0])) out.dest = cap(trimTrip(lead[1]));
  }
  // "4 days in munnar", "a week in Ladakh".
  if (!out.dest) {
    const din = clean.match(new RegExp(`\\b(?:days?|nights?|week|weekend|time|honeymoon|vacation|holiday|trip|getaway|tour|break|babymoon|workation)\\s+(?:in|to)\\s+${PLACE}${STOP}`, 'i'));
    if (din && !NOT_PLACE.test(din[1].split(' ')[0]) && !isMonth(din[1])) out.dest = cap(din[1]);
  }
  // A list leads the sentence: "bundi, chittorgarh and udaipur for 6 days".
  if (!out.dest) {
    const W = "(?!(?:and|for|in|on|from|with|this|next|trip|to|by|over|during)\\b)[a-z][a-z.'-]+", X = `${W}(?: ${W}){0,2}`;
    const list = clean.match(new RegExp(`^\\s*(${X}(?:\\s*,\\s*${X})*\\s*(?:,\\s*)?(?:,|\\band\\b|&)\\s*${X})\\s+(?:trip|getaway|holiday|tour|for|in|on|this|next|from|with|\\d)\\b`, 'i'));
    const raw = list ? list[1].split(/\s*(?:,|\band\b|&)\s*/i).map(x => x.trim()).filter(Boolean) : [];
    // "rishikesh rafting and yoga": the activities are not stops.
    const parts = raw.map(trimTrip).filter(x => !TRIP_WORD.test(x));
    if (parts.length === 1 && raw.length > 1 && !NOT_PLACE.test(parts[0].split(' ')[0])) out.dest = cap(parts[0]);
    if (parts.length > 1 && parts.every(x => !NOT_PLACE.test(x.split(' ')[0]) && !/^(i|we|my|our|me|us|you|plan|planning|trip|days?|weekend|family|friends|kids|parents)$/i.test(x.split(' ')[0]))) { out.places = parts.map(cap); out.dest = out.places[0]; }
  }
  // Typed in lower case on a phone: "jageswar dham 3 days from delhi", "kasol for a week".
  if (!out.dest) {
    const low = clean.match(/^\s*([a-z][a-z.'-]+(?: [a-z][a-z.'-]+){0,2}?)\s+(?:trip|getaway|holiday|vacation|tour|road ?trip|for|in|on|this|next|from|with|\d+|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\s+(?:to|till|-))\b/i);
    const w = low?.[1].toLowerCase().split(' ')[0];
    if (low && !NOT_PLACE.test(w) && !TRIP_WORD.test(w) && !/^(i|we|my|our|plan|planning|want|wanna|need|going|go|visit|weekend|family|solo|honeymoon|long|trip|this|next|one|two|three|a|an|the|me|us|budget|cheap|luxury)$/.test(w) && !isMonth(w) && !/^\d/.test(w)) out.dest = cap(trimTrip(low[1]));
  }
  // "backpacking in Himachal", "Diwali in Jaipur", "rafting in Rishikesh": the kind of trip, then the place.
  if (!out.dest) {
    const tw = clean.match(new RegExp(`\\b(?:${TRIP_WORDS})\\s+(?:trip\\s+)?(?:in|to|at|around)\\s+${PLACE}${STOP}`, 'i'));
    if (tw && !NOT_PLACE.test(tw[1].split(' ')[0]) && !TRIP_WORD.test(tw[1].split(' ')[0]) && !isMonth(tw[1])) out.dest = cap(tw[1]);
  }
  // A place first, then a comma: "Udaipur, 4 days, from Pune".
  if (!out.dest && !out.places.length) {
    const lc = clean.match(/^\s*([a-z][a-z'-]+(?:\s+[a-z][a-z'-]+){0,2})\s*,/i);
    const w0 = lc?.[1].split(/\s+/)[0] || '';
    if (lc && !NOT_PLACE.test(w0.toLowerCase()) && !TRIP_WORD.test(w0) && !isMonth(w0) && !/^(hi|hello|hey|ok|okay|yes|no|so|well|please|plan|i|we|my|our)$/i.test(w0)) out.dest = cap(trimTrip(lc[1]));
  }
  // Last try: "march 3 to 7 in Udaipur", "20 to 24 dec at Mount Abu".
  if (!out.dest) {
    const inx = clean.match(new RegExp(`\\b(?:in|at)\\s+${PLACE}${STOP}`, 'i'));
    const w0 = inx?.[1].split(' ')[0] || '';
    if (inx && !NOT_PLACE.test(w0.toLowerCase()) && !TRIP_WORD.test(w0) && !isMonth(w0) && !/^(a|an|the|my|our|least|most|all|total|mind|advance|time|budget|between|about|around)$/i.test(w0)) out.dest = cap(trimTrip(inx[1]));
  }
  // "road trip Jaipur to Udaipur": both ends are stops.
  if (!out.places.length) {
    const rt = clean.match(new RegExp(`\\b(?:road ?trip|drive|driving|ride|bike trip|trip)\\s+(?:from\\s+)?([A-Za-z][a-z]+(?: [A-Za-z][a-z]+)?)\\s+to\\s+${PLACE}${STOP}`, 'i'));
    if (rt && !TRIP_WORD.test(rt[1].split(' ')[0]) && !NOT_PLACE.test(rt[1].split(' ')[0]) && !NOT_PLACE.test(rt[2].split(' ')[0])) { out.places = [cap(rt[1]), cap(rt[2])]; out.dest = out.places[0]; }
  }
  // A lowercase list at the end: "meghalaya 7 days, living root bridges, cherrapunji, shillong, dawki".
  // Things to see (bridges, temples, falls) stay out: they are sights, not stops.
  if (!out.places.length) {
    const parts = clean.split(/\s*,\s*/).slice(1).map(x => x.replace(/\band\b\s*/g, '').trim()).filter(Boolean);
    const tail = []; for (let i = parts.length - 1; i >= 0; i--) { const x = parts[i]; if (/^[a-z][a-z ]{2,24}$/i.test(x) && x.split(' ').length <= 2 && !/\d/.test(x)) tail.unshift(x); else break; }
    const names = tail.filter(x => !TRIP_WORD.test(x) && !NOT_PLACE.test(x.split(' ')[0].toLowerCase()) && !isMonth(x) && !/\b(bridges?|temples?|falls|beach(es)?|forts?|caves?|lakes?|food|shopping|trek|views?|sunset|sunrise|aarti|market|nightlife|cafes?)\b/i.test(x));
    if (names.length > 1) out.places = names.map(cap);
  }
  // Names side by side at the start, three or more: "Udaipur Mount Abu Jodhpur 6 days". Mount, Port, New,
  // Old and the like join the next word, so Mount Abu stays one place.
  if (!out.places.length) {
    const lead3 = text.match(/^\s*((?:[A-Z][a-z]+\s+){2,6}[A-Z][a-z]+)\s+(?:\d|for\b|in\b|trip\b|tour\b|road\b)/);
    if (lead3) {
      const w = lead3[1].split(/\s+/), names = [];
      for (let i = 0; i < w.length; i++) { if (/^(Mount|Mt|Port|New|Old|Navi|Sawai|Bodh|Rann|Fort|Little|Great|North|South|East|West|Nainital?)$/.test(w[i]) && w[i + 1] && !/^Nainital?$/.test(w[i])) { names.push(`${w[i]} ${w[i + 1]}`); i++; } else names.push(w[i]); }
      const ok = names.filter(x => !TRIP_WORD.test(x.split(' ')[0]) && !NOT_PLACE.test(x.split(' ')[0].toLowerCase()));
      if (ok.length >= 3) { out.places = ok; if (!out.dest || out.dest === cap(lead3[1])) out.dest = ok[0]; }
    }
  }
  // A list of names to end the message: "..., Manali Kasol Tosh" or "..., Manali, Kasol and Tosh".
  if (!out.places.length) {
    const tail = text.match(/,\s*((?:[A-Z][a-z]+)(?:\s*(?:,|\band\b|&)?\s*[A-Z][a-z]+){1,4})\s*[.!]?\s*$/);
    const names = tail ? tail[1].split(/\s*(?:,|\band\b|&)\s*|\s+/).filter(x => x && !TRIP_WORD.test(x) && !NOT_PLACE.test(x.toLowerCase())) : [];
    if (names.length > 1) out.places = names.map(cap);
  }
  // "to Bangkok and Chiang Mai": both are stops.
  if (out.dest && !out.places.length) {
    const and = clean.match(new RegExp(`\\b(?:to|visit|visiting)\\s+${out.dest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+(?:and|&)\\s+${PLACE}${STOP}`, 'i'));
    if (and && !NOT_PLACE.test(and[1].split(' ')[0])) out.places = [out.dest, cap(and[1])];
  }
  // "Bundi and Chittorgarh from Mumbai": a leading list is several stops, not one place called "Bundi And Chittorgarh".
  if (out.dest && !out.places.length && /\s(?:and|&)\s|,/i.test(out.dest)) {
    const parts = out.dest.split(/\s*(?:,|\band\b|&)\s*/i).map(x => x.trim()).filter(x => x.length > 1 && !NOT_PLACE.test(x.split(' ')[0])).map(cap);
    if (parts.length > 1) { out.places = parts; out.dest = parts[0]; }
  }

  // Must-see places: "must see A, B and C", "shortlisted: A, B", "covering A and B".
  if (mustBody) {
    out.places = mustBody.split(/,|\band\b|&|\/|\+/i).map(x => x.replace(/\b(?:etc|also|too|places?)\b/gi, '')).map(cap)
      .filter(x => x.length > 1 && !/^(\d+|days?|nights?|budget|low|high|mid)$/i.test(x) && !TRIP_WORD.test(x) && !/^(the )?(snow|sea|beach(es)?|mountains?|hills?|lakes?|temples?|forts?|palaces?|wildlife|tigers?|sunsets?|sunrises?|waterfalls?|nature|culture|food)$/i.test(x)).slice(0, 10);
  }
  // Stops told as a story: "visit ranthambore ... then visit bundi ... then chittorgarh".
  if (!out.places.length) {
    const chain = firstStop ? [firstStop] : [];
    for (const m of clean.matchAll(new RegExp(`\\b(?:visit|visiting|explore|exploring|then|stay in|stay at|go to|head to|reach|reaching)\\s+(?:visit\\s+|explore\\s+|to\\s+)?${PLACE}${STOP}`, 'gi'))) {
      const c = cap(m[1]), first = c.split(' ')[0];
      if (c.length < 2 || NOT_PLACE.test(first) || c.toLowerCase() === (out.home || '').toLowerCase() || c.toLowerCase() === (out.dest || '').toLowerCase()) continue;
      if (!chain.some(x => x.toLowerCase() === c.toLowerCase())) chain.push(c);
    }
    if (chain.length > (firstStop ? 1 : 0)) out.places = chain.slice(0, 10);
    else if (firstStop) out.places = [firstStop];
  }

  // Length: "5 days", "4 nights", "a week", "long weekend", "weekend".
  // Hinglish too: "5 din", "4 raat".
  const dd = t.match(/\b(\d{1,2}|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen)\s*(?:-|\s)?(days?|nights?|weeks?|din|raat|raatein)\b/);
  // Package style: "3N4D", "4D/3N", "3n 4d".
  const nd = t.match(/\b(\d{1,2})\s*n\s*\/?\s*(\d{1,2})\s*d\b/) || t.match(/\b(\d{1,2})\s*d\s*\/?\s*(\d{1,2})\s*n\b/);
  if (nd) { const a = +nd[1], b = +nd[2]; out.days = Math.min(60, Math.max(a, b)); }
  else if (dd) { const n = num(dd[1]); out.days = Math.min(60, /night|raat/.test(dd[2]) ? n + 1 : /week/.test(dd[2]) ? n * 7 : n); }
  else if (/\blong weekend\b/.test(t)) out.days = 3;
  else if (/\bweekend\b/.test(t)) out.days = 2;

  // Dates: "20 to 24 Feb", "Feb 20 to 24", "20 Feb to 3 Mar", "on 20 Feb", "2027-02-20".
  let m;
  if ((m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]{3,9})?\s*(?:to|-|till|until)\s*(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b/)) && isMonth(m[4]) && MON[m[4].slice(0, 3)]) {
    const m2 = MON[m[4].slice(0, 3)], m1 = m[2] && isMonth(m[2]) && MON[m[2].slice(0, 3)] ? MON[m[2].slice(0, 3)] : m2;
    out.start = nextDate(m1, +m[1], now); out.end = nextDate(m2, +m[3], out.start);
  } else if ((m = t.match(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|-|till|until)\s*(\d{1,2})(?:st|nd|rd|th)?\b/)) && isMonth(m[1]) && MON[m[1].slice(0, 3)]) {
    out.start = nextDate(MON[m[1].slice(0, 3)], +m[2], now); out.end = nextDate(MON[m[1].slice(0, 3)], +m[3], out.start);
  } else if ((m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) {
    out.start = `${m[1]}-${m[2]}-${m[3]}`;
  } else if ((m = t.match(/\b(?:on|from|starting)\s+(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b/)) && isMonth(m[2]) && MON[m[2].slice(0, 3)]) {
    out.start = nextDate(MON[m[2].slice(0, 3)], +m[1], now);
  }
  const fromAt = m && out.start ? m.index + m[0].search(/\d/) : -1;
  // A lone date anywhere: "feb 19", "19th feb". An evening or night train or bus right after it
  // means leaving home that day and reaching the first stop the next morning.
  let dateAt = fromAt;
  if (!out.start) {
    const found = [...t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\b/g)].filter(x => isMonth(x[2]) && MON[x[2].slice(0, 3)]).map(x => [nextDate(MON[x[2].slice(0, 3)], +x[1], now), x.index])
      .concat([...t.matchAll(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b/g)].filter(x => isMonth(x[1]) && MON[x[1].slice(0, 3)]).map(x => [nextDate(MON[x[1].slice(0, 3)], +x[2], now), x.index]))
      .sort((a, b) => a[1] - b[1]);
    if (found.length) { out.start = found[0][0]; dateAt = found[0][1]; }
  }
  if (out.start && dateAt >= 0) {
    const near = t.slice(dateAt, dateAt + 50), before = t.slice(Math.max(0, dateAt - 40), dateAt), around = before + near;
    if (/\b(?:evening|night|overnight|late)\b/.test(around) && /\b(?:train|bus|flight|fly)\b/.test(around)) { out.outDate = out.start; out.start = addDays(out.start, 1); }
    // "leaving 12 feb": that is the day you set off from home.
    else if (/\b(?:leav(?:e|ing)|depart(?:ing|s)?|set(?:ting)? off|head(?:ing)? out)\b(?:\s+(?:on|from|home))?\s*$/.test(before)) out.outDate = out.start;
    out.outMode = modeOf(near) || modeOf(before);
  }
  // Weekdays after the first date ("saturday safari", "back by wednesday") pin the last day.
  if (out.start && !out.end) {
    const base = out.outDate || out.start;
    const wds = [...t.matchAll(WD_RE)].map(x => onOrAfter(base, wdIndex(x[1])));
    const last = wds.sort().pop();
    if (last && last >= out.start) out.end = last;
  }
  // A way of travelling said anywhere: "on bikes", "by car", "road trip", "self drive".
  if (!out.outMode) {
    const how = t.match(/\b(?:by|on|via|in (?:a|an|our|my))\s+(?:our\s+|my\s+)?(train|rail|flights?|plane|bus|car|cab|taxi|suv|bikes?|motorbikes?|motorcycles?|bullets?|road)\b/);
    out.outMode = how ? (modeOf(how[1]) || (/plane/.test(how[1]) ? 'flight' : 'car')) : /\b(?:road ?trip|self[- ]drive|driving down|bike trip|ride to)\b/.test(t) ? modeOf(t.match(/\b(?:road ?trip|self[- ]drive|driving down|bike trip|ride to)\b/)[0]) : '';
  }
  // The way home: "leave bundi to mumbai by wednesday night 9pm train".
  const back = [...t.matchAll(/\b(?:leave|leaving|return(?:ing)?|back home|head(?:ing)? home|depart(?:ing)?|train back|flight back|fly back)\b[^.;!?]*/g)].pop();
  if (back) {
    const b = back[0];
    out.retTime = clock(b); out.retMode = modeOf(b);
    // "leaving 12 feb by train" is the way out, not home.
    if (out.outDate && /^(?:leave|leaving|depart(?:ing)?)\s+(?:on\s+)?\d/.test(b)) { out.retTime = ''; out.retMode = ''; }
    const from = b.match(/^(?:leave|leaving|depart(?:ing)?)\s+(?:from\s+)?([a-z][a-z ]{1,30}?)(?=\s+(?:to|for|by|on|at|and|in)\b|$)/);
    if (from && !NOT_PLACE.test(from[1].trim())) out.retFrom = cap(from[1]);
    const w = b.match(/\b(sunday|monday|tuesday|tues|wednesday|weds|thursday|thurs|friday|saturday)\b/);
    if (w && (out.outDate || out.start)) out.retDate = onOrAfter(out.outDate || out.start, wdIndex(w[1]));
  }

  if (!out.retMode && (out.outMode === 'car' || out.outMode === 'bike')) out.retMode = out.outMode;

  // Fixed times: "saturday afternoon safari", "wedding by tuesday evening 5pm".
  const base = out.outDate || out.start;
  if (base) {
    const names = [...out.places, out.dest].filter(Boolean);
    const placeBefore = i => names.map(n => [n, t.lastIndexOf(n.toLowerCase(), i)]).filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    const SLOT = { morning: ['06:30', '10:00'], afternoon: ['14:30', '18:00'], evening: ['14:30', '18:00'] };
    for (const m of t.matchAll(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+(morning|afternoon|evening)\s+(?:jeep\s+|canter\s+|gypsy\s+)?safari/g)) {
      const date = onOrAfter(base, wdIndex(m[1])), mo = +date.slice(5, 7), summer = mo >= 3 && mo <= 6;
      const [s, e] = m[2] === 'morning' ? (summer ? ['06:00', '09:30'] : SLOT.morning) : (summer ? ['15:00', '18:30'] : SLOT.afternoon);
      out.events.push({ title: `${m[2][0].toUpperCase()}${m[2].slice(1)} safari`, place: placeBefore(m.index), date, start: s, endDate: date, end: e, note: 'Time assumed: the usual safari slot for that month. Check your permit.' });
    }
    const big = t.match(/\b(wedding|reception|marriage|sangeet|engagement|haldi|mehendi)\b[^.;!?]{0,40}?\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b(?:\s+(morning|afternoon|evening|night))?([^.;!?]{0,14})/);
    if (big) {
      const date = onOrAfter(base, wdIndex(big[2]));
      const at = clock(big[4]) || { morning: '10:00', afternoon: '14:00', evening: '18:00', night: '20:00' }[big[3]] || '18:00';
      out.events.push({ title: big[1][0].toUpperCase() + big[1].slice(1), place: out.retFrom || placeBefore(big.index) || out.places[out.places.length - 1] || '', date, start: at, endDate: addDays(date, 1), end: '12:00', note: `From ${at}${clock(big[4]) ? '' : ' (time assumed)'}; end time assumed.` });
    }
  }
  if (!out.start) {
    // A two-day weekend is Saturday and Sunday; a long weekend starts on the Friday.
    const sat = d => weekday(d) === 6 ? d : weekday(d) === 0 ? d : addDays(nextFriday(d), 1);
    const long = /\blong weekend\b/.test(t);
    if (/\bthis (?:long )?weekend\b/.test(t)) out.start = long ? (weekday(now) >= 5 || weekday(now) === 0 ? now : nextFriday(now)) : sat(now);
    else if (/\bnext (?:long )?weekend\b/.test(t)) out.start = long ? addDays(nextFriday(now), 7) : addDays(sat(weekday(now) === 0 ? addDays(now, 1) : now), 7);
    else if ((m = t.match(/\b(?:(this|next|coming)\s+)?(mon|tue|wed|thu|fri|sat|sun)[a-z]*\s+(?:to|till|until|-)\s+(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/))) {
      // "this Friday to Sunday", "next fri to mon": the first such weekday from today (a week later for "next").
      const first = onOrAfter(addDays(now, m[1] === 'next' ? 7 : 0), wdIndex(m[2]));
      out.start = first; out.end = onOrAfter(addDays(first, 1), wdIndex(m[3]));
    }
    else if (/\btomorrow\b/.test(t)) out.start = addDays(now, 1);
    else if (/\bnext week\b/.test(t)) { let d = addDays(now, 1); while (weekday(d) !== 1) d = addDays(d, 1); out.start = d; }
    else if (/\bnext month\b/.test(t)) { const y = +now.slice(0, 4), mo = +now.slice(5, 7); out.month = mo === 12 ? 1 : mo + 1; void y; }
    const mm = t.match(/\b(?:in|during|this|next|for)\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b/)
      || t.match(/\b(?:days?|nights?|weeks?|din|weekend)\s+(january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b/);
    if (mm && !out.month) out.month = MON[mm[1].slice(0, 3)];
  }
  if (out.start && !out.end && out.days) out.end = addDays(out.start, out.days - 1);
  if (out.start && out.end && !out.days) out.days = Math.round((Date.parse(out.end) - Date.parse(out.start)) / 864e5) + 1;

  // Budget: words, or an amount like "under 30k", "budget of ₹50,000", "1.5 lakh".
  if (/\b(high|luxury|luxurious|lavish|premium|splurge|5 ?star|five star|fancy)\b/.test(t)) out.budget = 'high';
  else if (/\b(mid|medium|moderate|comfortable|mid-range|midrange|normal|standard)\b/.test(t)) out.budget = 'mid';
  else if (/\b(low|tight|shoestring|backpack(?:er|ing)?|cheap|economical|frugal|budget (?:trip|travel|stay|hotels?)|on a budget)\b|,\s*budget\s*(?:,|$)|\bbudget\s*(?:,|$)/.test(t)) out.budget = 'low';
  const amt = t.match(/(?:₹|rs\.?|inr|budget(?: of| is)?|under|within|around|about)\s*([\d,.]+)\s*(k|thousand|l|lakh|lakhs|lac)?\b/);
  if (amt) {
    let v = parseFloat(amt[1].replace(/,/g, ''));
    if (/^k|thousand/.test(amt[2] || '')) v *= 1000; else if (/^l/.test(amt[2] || '')) v *= 100000;
    if (v >= 500) out.amount = Math.round(v);
    // "15k each", "per person", "per head", "pp": the amount is already per traveller.
    if (/\b(each|per person|per head|per pax|a head|pp)\b/.test(t.slice(amt.index, amt.index + amt[0].length + 24))) out.amountEach = true;
  }

  // Who: "solo", "couple", "2 of us", "family of 4", "with kids", "5 friends".
  const who = t.match(/\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s*(?:of us|people|persons|adults|pax|travell?ers|friends|frnds|frands|buddies|mates|members|guys|girls|bikers|riders)\b/) || t.match(/\bfamily of (\d{1,2}|two|three|four|five|six|seven|eight)\b/) || t.match(/\bgroup of (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\b/);
  const forN = !who && t.match(/\bfor (\d{1,2}|two|three|four|five|six)\b(?!\s*(?:days?|nights?|weeks?|hours?|k\b|lakh|thousand))/);
  const couples = t.match(/\b(\d|two|three|four|five)\s+couples?\b/);
  if (couples) out.travellers = num(couples[1]) * 2;
  else if (who) out.travellers = num(who[1]);
  else if (forN && !couples) out.travellers = num(forN[1]);
  else if (/\b(solo|alone|by myself|on my own|just me)\b/.test(t)) out.travellers = 1;
  else if (/\b(?:with|taking|take|bring(?:ing)?)\s+(?:my |our )?(?:parents|mom and dad|mum and dad|in-?laws|grandparents)\b/.test(t)) out.travellers = 3;
  else if (/\b(couple|honeymoon|(?:my |with )(?:wife|husband|partner|spouse|fiance|fiancee|hubby|missus)|girlfriend|boyfriend|anniversary|with (?:my )?(?:mom|mum|mother|dad|father|brother|sister|friend))\b/.test(t)) out.travellers = 2;
  else if (/\bfamily\b/.test(t)) out.travellers = 4;
  else if (/\b(friends|frnds|buddies)\b/.test(t)) out.travellers = 4;
  out.kids = /\b(kids?|children|child|toddler|baby|son|daughter)\b/.test(t);

  if (/\b(relaxed|slow|chill|easy|laid back|leisurely|no rush)\b/.test(t)) out.pace = 'light';
  // Someone who cannot walk far, or older travellers: an easy pace, said in the plan.
  else if (/\b(?:can'?t|cannot|can not|not able to|unable to|don'?t|do not|won'?t)\s+walk\b|\bknees?\b|\bwheelchair|\bwalking stick|\belderly\b|\bseniors?\b|\bsenior citizens?\b|\bgrandparents\b/.test(t)) out.pace = 'light';
  else if (/\b(packed|intense|cover a lot|maximum|as much as|fast)\b/.test(t)) out.pace = 'intense';
  // Diet, so food picks and the trip brief fit from the first message.
  out.diet = /\bjain\b/.test(t) ? 'jain' : /\bvegan\b/.test(t) ? 'vegan' : /\b(eggetarian|veg but eggs|eggs? (?:is|are) fine)\b/.test(t) ? 'eggetarian' : /\bhalal\b/.test(t) ? 'halal' : /\b(non[- ]?veg(?:etarian)?|meat lover|seafood)\b/.test(t) ? 'nonveg' : /\b(vegetarian|pure veg|veggie|veg)\b/.test(t) ? 'vegetarian' : '';
  out.interests = likesOf(t);
  return out;
}

// Budget per person per day, to a band the planner understands.
export function budgetBand(p) {
  if (p.budget) return p.budget;
  if (p.amount && p.days) { const per = p.amount / (p.amountEach ? 1 : Math.max(1, p.travellers || 1)) / p.days; return per < 2500 ? 'low' : per < 7000 ? 'mid' : 'high'; }
  return '';
}
export const BUDGET_LABEL = { low: 'Easy on the wallet', mid: 'Comfortable', high: 'Luxury' };
export const PROFILE_BUDGET = { low: 'budget', mid: 'mid', high: 'premium' };

// What the agent still needs to ask, in order.
export function missing(s) {
  const out = [];
  if (!s.dest && !s.places.length) out.push('dest');
  if (!s.home) out.push('home');
  if (!s.start) out.push(s.days ? 'start' : 'when');
  if (!s.budget) out.push('budget');
  if (!s.travellers) out.push('who');
  return out;
}

// Dates for a month: the first Friday in it, or the next one from today if it is this month.
export function startInMonth(month, now = today()) {
  const y = +now.slice(0, 4), mo = +now.slice(5, 7);
  const first = `${month < mo ? y + 1 : y}-${pad(month)}-01`;
  let d = first < now ? now : first;
  while (weekday(d) !== 5) d = addDays(d, 1);
  return d;
}

// Everyday words for what someone loves, mapped to the planner's interest keys, so "coffee estates and waterfalls" lifts nature.
const LIKES = {
  heritage: /\b(forts?|palaces?|heritage|histor\w*|monuments?|ruins|castles?|architecture|havelis?|old city|stepwells?|cenotaphs?)\b/,
  nature: /\b(nature|hills?|mountains?|lakes?|waterfalls?|falls|beach(es)?|coffee estates?|tea gardens?|valleys?|forests?|gardens?|backwaters|islands?|snow|countryside|scenery|greenery)\b/,
  wildlife: /\b(wildlife|safaris?|birds?|birding|tigers?|elephants?|national parks?|jungle)\b/,
  food: /\b(food\w*|street food|cafes?|cuisine|eat(ing)?|restaurants?|thalis?|dhabas?)\b/,
  spiritual: /\b(temples?|spiritual|shrines?|churches|mosques?|monaster\w*|ghats?|pilgrimage|dargah)\b/,
  adventure: /\b(treks?|trekking|hik\w*|rafting|paragliding|adventure|climb\w*|scuba|diving|camping|surf\w*|zip ?line)\b/,
  shopping: /\b(shopping|markets?|bazaars?|crafts?|souvenirs?)\b/,
  photography: /\b(photo\w*|sunrises?|sunsets?|views?|viewpoints?|instagram\w*)\b/,
  art: /\b(art|galler\w*|museums?|culture|music|dance|theatre|crafts? villages?)\b/
};
export const likesOf = text => Object.keys(LIKES).filter(k => LIKES[k].test(String(text || '').toLowerCase()));

// A pasted WhatsApp (or similar) group chat: "12/01/27, 9:14 pm - Asha: Udaipur in Feb?" or
// "[12/01/27, 21:14:05] Asha: ...". Reads who is in it (each sender is a traveller unless someone says
// "5 of us"), the place named most often, and the latest word on dates, length and budget.
// Returns null when the text is not a chat. The result is a plain sentence the normal reader understands.
const CHAT_LINE = /^\[?\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?m\.?)?\]?\s*(?:[-\u2013]\s*)?([^:\n]{1,40}?):\s(.+)$/i;
export function readGroupChat(text, now) {
  const lines = String(text || '').split(/\r?\n/);
  const msgs = [];
  for (const l of lines) {
    const m = l.trim().match(CHAT_LINE);
    if (m) msgs.push({ who: m[1].trim(), text: m[2].trim() });
    else if (msgs.length && l.trim() && !/^\[?\d{1,2}[\/.-]\d{1,2}/.test(l.trim())) msgs[msgs.length - 1].text += ` ${l.trim()}`;
  }
  if (msgs.length < 3) return null;
  const said = msgs.filter(m => !/<media omitted>|this message was deleted|messages and calls are end-to-end encrypted|joined using this group|added|left$/i.test(m.text));
  const people = [...new Set(said.map(m => m.who).filter(w => !/^(you|meta ai)$/i.test(w)))];
  const reads = said.map(m => parseTripPrompt(m.text, now));
  // Chat lines run on: "udaipur works for me", "udaipur and kumbhalgarh would be amazing". A name stops at
  // the first word that is not part of a place, and greetings are never places.
  const CUT = /^(works?|sounds?|is|are|was|would|will|looks?|seems?|for|be|amazing|awesome|please|pls|na|yaar|bhai|then|too|also|it|me|works|max|done|right|nice|ok|okay)$/i;
  const NOT = /^(guys|folks|everyone|all|team|gang|bro|bros|ok|okay|yes|no|maybe|hmm|lol|haha|trip|plan|lets|let's|so|or|and|any|which|where|what|when|how|why|who|from|to|in|at|by|via|the|a|an)$/i;
  const clean = pl => { const w = []; for (const x of String(pl).split(/\s+/)) { if (CUT.test(x)) break; w.push(x); } return w.slice(0, 3).join(' '); };
  const cands = [...new Set(reads.flatMap(r => [r.dest, ...r.places]).filter(Boolean).map(clean).filter(x => x.length > 2 && !NOT.test(x.split(' ')[0]) && !TRIP_WORD.test(x.split(' ')[0]) && !isMonth(x)))];
  // Count every message that names a candidate, even a bare "Udaipur!"; the most named wins, a later mention breaks a tie.
  const tally = new Map(cands.map(c => [c, { n: 0, last: -1 }]));
  said.forEach((m, i) => cands.forEach(c => { if (new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(m.text)) { const t = tally.get(c); t.n++; t.last = i; } }));
  const homeOf = reads.map(r => r.home).filter(Boolean).map(x => x.toLowerCase());
  const ranked = [...tally.entries()].filter(([c, v]) => v.n > 0 && !homeOf.includes(c.toLowerCase())).sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last);
  const where = ranked.length ? ranked[0][0] : '';
  // A place said in the same breath as the winner ("udaipur and kumbhalgarh") comes along as a stop.
  const along = [];
  if (where) said.forEach(m => { const x = m.text.match(new RegExp(`\\b${where}\\s+(?:and|&|\\+)\\s+([a-z][a-z'-]{2,20}(?:\\s+[a-z][a-z'-]{2,20})?)`, 'i'));
    const c = x ? clean(x[1]) : ''; if (c && !NOT.test(c.split(' ')[0]) && !TRIP_WORD.test(c.split(' ')[0]) && !CUT.test(c) && !isMonth(c) && !along.some(a => a.toLowerCase() === c.toLowerCase())) along.push(cap(c)); });
  const latest = k => { for (let i = reads.length - 1; i >= 0; i--) if (reads[i][k]) return reads[i]; return null; };
  const st = latest('start'), dy = latest('days'), am = latest('amount'), hm = latest('home'), tr = latest('travellers'), mo = latest('month');
  const n = tr ? tr.travellers : people.length;
  const MON = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const bits = [where ? `trip to ${[where, ...along].join(' and ')}${dy ? ` for ${dy.days} days` : ''}` : `a trip${dy ? ` for ${dy.days} days` : ''}`];
  if (st) bits.push(`starting ${+st.start.slice(8)} ${MON[+st.start.slice(5, 7)]} ${st.start.slice(0, 4)}`); else if (mo) bits.push(`in ${MON[mo.month]}`);
  if (n > 1) bits.push(`${n} of us`);
  if (hm) bits.push(`from ${hm.home}`);
  if (am) bits.push(`budget ${am.amount}${am.amountEach ? ' each' : ''}`);
  return { sentence: bits.join(', '), people, messages: said.length, where, options: ranked.slice(0, 3).map(([k, v]) => ({ place: k, mentions: v.n })) };
}
