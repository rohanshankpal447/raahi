// The travel agent: read a trip described in plain words (typed or spoken) and work out
// what is still missing, one question at a time. No AI needed; Claude can refine it when on.
//   "From Mumbai to Rajasthan for 5 days in February, mid budget, 2 of us,
//    must see Ranthambore, Bundi and Chittorgarh"
import { addDays, today } from './ui.js';

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, couple: 2 };
const pad = n => String(n).padStart(2, '0');
const num = w => /^\d+$/.test(w) ? +w : NUM[w.toLowerCase()];
const cap = s => s.replace(/\s+/g, ' ').trim().replace(/^(the|a)\s+/i, '').replace(/[.,;:!?]+$/, '').replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
// Words that end a place name.
const STOP = '(?=\\s+(?:to|for|in|on|from|with|over|during|this|next|by|and|then|starting|leaving|around|within|under|on a|budget|mid|low|high|luxury|must|shortlist|covering|including|we|i|me|my)\\b|[,.;!?]|$)';
const PLACE = "([A-Za-z][A-Za-z .'()&-]{1,40}?)";

function nextDate(month, day, now) {
  const y = +now.slice(0, 4);
  let d = `${y}-${pad(month)}-${pad(day)}`;
  if (d < now) d = `${y + 1}-${pad(month)}-${pad(day)}`;
  return d;
}
const weekday = ymd => new Date(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)).getDay();
const nextFriday = from => { let d = addDays(from, 1); while (weekday(d) !== 5) d = addDays(d, 1); return d; };

export function parseTripPrompt(raw, now = today()) {
  const text = ` ${String(raw || '').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim()} `;
  const t = text.toLowerCase();
  const out = { text: raw, home: '', dest: '', places: [], days: 0, start: '', end: '', month: 0, budget: '', amount: 0, travellers: 0, kids: false, pace: '', interests: [] };
  // Drop "want to", "planning to" and the must-see clause, so "must visit Tokyo" is not read as the destination.
  const mustRe = /\b(?:must[\s-]?(?:see|visit|do|haves?)|must include|shortlist(?:ed)?(?: places)?|want to see|wish ?list|covering|cover|including|places?:)\s*(?:are|is|:)?\s*([^.;!?]+)/i;
  const mm = text.match(mustRe);
  // The must-see list ends where the sentence moves on: "in June", "for 10 days", "from Chandigarh".
  const mustBody = mm ? mm[1].split(/\s+(?:in|for|from|on|this|next|with|by|during|starting|leaving|under|within)\s+/i)[0] : '';
  const clean = (mm ? text.replace(mm[0].slice(0, mm[0].length - mm[1].length) + mustBody, ' . ') : text).replace(/\b(?:(?:i|we)\s+)?(?:want|would like|wanna|need|plan|am planning|are planning|planning|have)\s+to\s+/gi, ' ').replace(/\b(?:going|like|love)\s+to\s+/gi, ' ');

  // Base home: "from Mumbai", "based in Pune", "I live in Delhi", "home is Bengaluru".
  const home = clean.match(new RegExp(`\\b(?:from|based in|based out of|live in|living in|home is|home in|base is|base location is|starting from|leaving from|start from)\\s+${PLACE}${STOP}`, 'i'));
  if (home) out.home = cap(home[1]);
  // Destination: "to Rajasthan", "trip to Kerala", "visit Japan", "go to Goa".
  const dest = clean.match(new RegExp(`\\b(?:to|visit|visiting|explore|exploring|holiday in|vacation in|trip in|travel(?:ling)? in)\\s+${PLACE}${STOP}`, 'i'));
  if (dest && !/^(see|visit|go|do|be|the|a)$/i.test(dest[1].trim())) out.dest = cap(dest[1]);
  // "Kerala trip ...", "Japan 8 days ...", "Udaipur 20 to 24 Feb": the place leads the sentence.
  if (!out.dest) {
    const lead = clean.match(/^\s*([A-Z][A-Za-z.'-]+(?: [A-Z][A-Za-z.'-]+){0,2})\s+(?:trip|getaway|holiday|vacation|tour|road ?trip|for|in|on|this|next|\d)/) || clean.match(/\b([A-Z][a-z]+(?: [A-Z][a-z]+)?)\s+(?:trip|getaway|holiday|vacation|tour|road ?trip)\b/);
    if (lead && !/^(I|We|My|Our|A|The|Weekend|Family|Solo|Honeymoon|Long|Plan|Trip)$/.test(lead[1])) out.dest = cap(lead[1]);
  }

  // Must-see places: "must see A, B and C", "shortlisted: A, B", "covering A and B".
  if (mustBody) {
    out.places = mustBody.split(/,|\band\b|&|\/|\+/i).map(x => x.replace(/\b(?:etc|also|too|places?)\b/gi, '')).map(cap)
      .filter(x => x.length > 1 && !/^(\d+|days?|nights?|budget|low|high|mid)$/i.test(x)).slice(0, 10);
  }

  // Length: "5 days", "4 nights", "a week", "long weekend", "weekend".
  const dd = t.match(/\b(\d{1,2}|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen)\s*(?:-|\s)?(days?|nights?|weeks?)\b/);
  if (dd) { const n = num(dd[1]); out.days = /night/.test(dd[2]) ? n + 1 : /week/.test(dd[2]) ? n * 7 : n; }
  else if (/\blong weekend\b/.test(t)) out.days = 3;
  else if (/\bweekend\b/.test(t)) out.days = 2;

  // Dates: "20 to 24 Feb", "Feb 20 to 24", "20 Feb to 3 Mar", "on 20 Feb", "2027-02-20".
  let m;
  if ((m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]{3,9})?\s*(?:to|-|till|until)\s*(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b/)) && MON[m[4].slice(0, 3)]) {
    const m2 = MON[m[4].slice(0, 3)], m1 = m[2] && MON[m[2].slice(0, 3)] ? MON[m[2].slice(0, 3)] : m2;
    out.start = nextDate(m1, +m[1], now); out.end = nextDate(m2, +m[3], out.start);
  } else if ((m = t.match(/\b([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|-|till|until)\s*(\d{1,2})(?:st|nd|rd|th)?\b/)) && MON[m[1].slice(0, 3)]) {
    out.start = nextDate(MON[m[1].slice(0, 3)], +m[2], now); out.end = nextDate(MON[m[1].slice(0, 3)], +m[3], out.start);
  } else if ((m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/))) {
    out.start = `${m[1]}-${m[2]}-${m[3]}`;
  } else if ((m = t.match(/\b(?:on|from|starting)\s+(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\b/)) && MON[m[2].slice(0, 3)]) {
    out.start = nextDate(MON[m[2].slice(0, 3)], +m[1], now);
  }
  if (!out.start) {
    if (/\bthis weekend\b/.test(t)) out.start = weekday(now) === 5 || weekday(now) === 6 ? now : nextFriday(now);
    else if (/\bnext weekend\b/.test(t)) out.start = addDays(nextFriday(now), 7);
    else if (/\btomorrow\b/.test(t)) out.start = addDays(now, 1);
    else if (/\bnext week\b/.test(t)) { let d = addDays(now, 1); while (weekday(d) !== 1) d = addDays(d, 1); out.start = d; }
    else if (/\bnext month\b/.test(t)) { const y = +now.slice(0, 4), mo = +now.slice(5, 7); out.month = mo === 12 ? 1 : mo + 1; void y; }
    const mm = t.match(/\b(?:in|during|this|next|for)\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\b/);
    if (mm && !out.month) out.month = MON[mm[1].slice(0, 3)];
  }
  if (out.start && !out.end && out.days) out.end = addDays(out.start, out.days - 1);
  if (out.start && out.end && !out.days) out.days = Math.round((Date.parse(out.end) - Date.parse(out.start)) / 864e5) + 1;

  // Budget: words, or an amount like "under 30k", "budget of ₹50,000", "1.5 lakh".
  if (/\b(low|tight|shoestring|backpack(?:er|ing)?|cheap|economical|frugal)\b/.test(t)) out.budget = 'low';
  else if (/\b(high|luxury|luxurious|lavish|premium|splurge|5 ?star|five star|fancy)\b/.test(t)) out.budget = 'high';
  else if (/\b(mid|medium|moderate|comfortable|mid-range|midrange|normal|standard)\b/.test(t)) out.budget = 'mid';
  const amt = t.match(/(?:₹|rs\.?|inr|budget(?: of| is)?|under|within|around|about)\s*([\d,.]+)\s*(k|thousand|l|lakh|lakhs|lac)?\b/);
  if (amt) {
    let v = parseFloat(amt[1].replace(/,/g, ''));
    if (/^k|thousand/.test(amt[2] || '')) v *= 1000; else if (/^l/.test(amt[2] || '')) v *= 100000;
    if (v >= 500) out.amount = Math.round(v);
  }

  // Who: "solo", "couple", "2 of us", "family of 4", "with kids", "5 friends".
  const who = t.match(/\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s*(?:of us|people|persons|adults|pax|travell?ers|friends|members)\b/) || t.match(/\bfamily of (\d{1,2}|two|three|four|five|six|seven|eight)\b/) || t.match(/\bgroup of (\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\b/);
  const forN = !who && t.match(/\bfor (\d{1,2}|two|three|four|five|six)\b(?!\s*(?:days?|nights?|weeks?|hours?|k\b|lakh|thousand))/);
  if (who) out.travellers = num(who[1]);
  else if (forN) out.travellers = num(forN[1]);
  else if (/\b(solo|alone|by myself|on my own|just me)\b/.test(t)) out.travellers = 1;
  else if (/\b(couple|honeymoon|my wife|my husband|my partner|girlfriend|boyfriend|anniversary)\b/.test(t)) out.travellers = 2;
  else if (/\bfamily\b/.test(t)) out.travellers = 4;
  else if (/\bfriends\b/.test(t)) out.travellers = 4;
  out.kids = /\b(kids?|children|child|toddler|baby|son|daughter)\b/.test(t);

  if (/\b(relaxed|slow|chill|easy|laid back|leisurely|no rush)\b/.test(t)) out.pace = 'light';
  else if (/\b(packed|intense|cover a lot|maximum|as much as|fast)\b/.test(t)) out.pace = 'intense';
  out.interests = ['wildlife', 'forts', 'palaces', 'beaches', 'trek', 'hiking', 'food', 'temples', 'nightlife', 'shopping', 'museums', 'photography', 'nature', 'adventure'].filter(w => t.includes(w));
  return out;
}

// Budget per person per day, to a band the planner understands.
export function budgetBand(p) {
  if (p.budget) return p.budget;
  if (p.amount && p.days) { const per = p.amount / Math.max(1, p.travellers || 1) / p.days; return per < 2500 ? 'low' : per < 7000 ? 'mid' : 'high'; }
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
