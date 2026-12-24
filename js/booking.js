// How far ahead each planned activity needs booking, with a reason and a book-by date.
// Levels, most urgent first:
//   open  : limited permits or seats that sell out; book the day sales open
//   week  : guided tours, classes, rides with small groups; book 3 to 7 days ahead
//   day   : shows and popular dinner tables; book a day ahead in busy weeks
//   gate  : tickets sold at the entrance (or a same-day e-ticket)
//   free  : no ticket needed
import { addDays, today, parseYmd, fmtDay, diffDays } from './ui.js';
import { trainWindows } from './links.js';

export const LEVELS = {
  open: { label: 'Book when sales open', short: 'Book early', rank: 0 },
  week: { label: 'Book a few days ahead', short: 'Book ahead', rank: 1 },
  day: { label: 'Book a day ahead', short: 'Book a day ahead', rank: 2 },
  gate: { label: 'Buy on the day', short: 'At the gate', rank: 3 },
  free: { label: 'Just walk in', short: 'Walk in', rank: 4 }
};

// Official sales windows we have checked. Anything else gets a general rule and says so.
// Ranthambore: forestrajasthan.com FAQ, checked 22 Dec 2026 (seasonal releases at 12:00 noon).
const OFFICIAL = [
  { test: /ranthamb/i, url: 'https://booking.forestrajasthan.com/', site: 'booking.forestrajasthan.com',
    opens: d => { const m = parseYmd(d).getMonth() + 1, y = parseYmd(d).getFullYear();
      return m >= 10 ? `${y}-08-01` : m <= 3 ? `${y - 1}-11-01` : m <= 6 ? `${y}-02-01` : null; },
    rule: 'Ranthambore releases each season in one go: 1 August for October to December, 1 November for January to March, 1 February for April to June, at 12:00 noon. Gypsy seats in zones 1 to 5 go first.' }
];

const TOUR = /balloon|paraglid|rafting|scuba|snorkel|zip ?line|bungee|parasail|cooking class|heritage walk|guided walk|food walk|walking tour|camel safari|jeep safari|boat safari|kayak|trek(king)?\b|cruise|houseboat|desert camp|village tour/i;
const SHOW = /light and sound|sound and light|son et lumi|cultural show|folk show|dance show|puppet|concert|performance|theatre|theater|aarti ticket/i;
const FREE_CAT = ['spiritual', 'nature', 'shopping'];

// Parks that sell timed jeep or canter drives, which sell out.
export const BIG_PARK = /national park|tiger|safari|jeep|canter|gypsy|ranthambore|corbett|kanha|bandhavgarh|tadoba|gir\b|kaziranga|pench|sariska|periyar|bandipur|nagarhole|serengeti|masai mara|kruger|yala/i;

export function bookingNeed(p, date, now = today()) {
  if (!p) return null;
  const name = `${p.name} ${p.blurb || ''}`;
  const off = OFFICIAL.find(o => o.test.test(p.name) || o.test.test(p.q || ''));
  // Big-name parks sell timed drives that sell out; a hill sanctuary or reserve is usually a ticket at the gate.
  const bigPark = off || BIG_PARK.test(`${p.name} ${p.q || ''}`);
  if ((p.permit || p.kind === 'safari') && !bigPark) {
    return { level: 'gate', why: ['Entry is usually a ticket at the gate for a sanctuary or reserve like this (an estimate). Guided walks or jeeps inside, where offered, are booked on the spot.', 'Check the forest department site for closures and timings.'] };
  }
  if (p.permit || p.kind === 'safari') {
    const opens = off?.opens(date) || addDays(date, -90);
    const by = opens > now ? opens : now;
    return { level: 'open', by, opensLater: opens > now, url: off?.url || '', site: off?.site || '',
      why: [off ? off.rule : 'Parks sell a fixed number of drives and permits. In season they sell out within days of opening. Most open about 90 days ahead: check the official site for the exact day.',
        opens > now ? `Sales open ${opens}: set a reminder for that morning.` : 'Sales are already open: book now.'] };
  }
  const mustBook = /must be booked|book(ed)? in advance|advance booking|prior booking|reservation (is )?required|pre-?book/i.test(`${p.blurb || ''} ${p.tip || ''}`);
  if (TOUR.test(p.name) || mustBook || (p.cat || []).includes('adventure') && /tour|ride|class|safari/i.test(p.name)) {
    return { level: 'week', by: addDays(date, -5), why: ['Guided tours, classes and rides run with small groups and fixed start times, so they fill up.', 'Booking 3 to 7 days ahead usually gets a slot; in December, January and long weekends go earlier.'] };
  }
  if (p.kind === 'show' || SHOW.test(p.name) || /light and sound|sound and light/i.test(p.blurb || '')) {
    return { level: 'day', by: addDays(date, -1), why: ['Shows have one or two timed sittings a day. Counters sell on the day, but busy weeks sell out: buy a day ahead online or at the counter.'] };
  }
  if (p.kind === 'meal') {
    const busy = (p.reviews || 0) > 800 || (p.rating || 0) >= 4.5;
    return busy ? { level: 'day', by: addDays(date, -1), why: ['Popular dinner spot: reserve a table the day before, especially on a weekend.'] }
      : { level: 'free', why: ['Walk in. For a group of six or more, call ahead.'] };
  }
  const ticketed = /entry|ticket|₹|rs\.?\s?\d|inr|\$\d|€/i.test(`${p.tip || ''} ${p.fee || ''} ${p.price || ''}`) || /museum|fort|palace|monument|zoo|gallery/i.test(name) || (p.cat || []).includes('heritage');
  if (ticketed) return { level: 'gate', why: ['Tickets are sold at the entrance; many Indian monuments also sell a same-day e-ticket with a shorter queue.', 'Arrive early on weekends and holidays.'] };
  if ((p.cat || []).some(c => FREE_CAT.includes(c))) return { level: 'free', why: ['No ticket is usually needed. Temples may ask you to leave shoes and phones outside.'] };
  return { level: 'gate', why: ['No booking is known to be needed. If there is a fee, it is paid on arrival.'] };
}

// Everything in a plan that needs a decision, grouped by urgency and sorted by deadline.
export function bookingPlan(plan, now = today()) {
  const seen = new Map();
  plan.days.forEach(d => d.items.forEach(it => {
    const p = it.place; if (!p) return;
    const n = bookingNeed(p, d.date, now); if (!n) return;
    const k = (p.name || p.id).toLowerCase();
    if (seen.has(k)) { const r = seen.get(k); if (!r.dates.includes(d.date)) r.dates.push(d.date); return; }
    seen.set(k, { place: p, dates: [d.date], ...n });
  }));
  const rows = [...seen.values()].sort((a, b) => LEVELS[a.level].rank - LEVELS[b.level].rank || (a.by || '9').localeCompare(b.by || '9'));
  const late = r => r.by && r.by < now;
  return { rows, ahead: rows.filter(r => r.level === 'open' || r.level === 'week' || r.level === 'day'), onDay: rows.filter(r => r.level === 'gate' || r.level === 'free'), late };
}

// The next booking window that matters, on the trip card: train tickets open 60 days ahead at 08:00, and
// they sell out in minutes on busy routes. Shown in the three weeks before, until marked booked.
export function nextOpen(t, now = today()) {
  if (t.custom || !t.start) return '';
  const legs = [['out', t.outDate, t.outMode], ['back', t.retDate, t.retMode]].filter(([, d, m]) => d && (!m || m === 'train'));
  const due = legs.map(([w, d]) => ({ w, d, at: trainWindows(d).general.date, key: `train:Train ${w}, journey ${fmtDay(d)}` }))
    .filter(x => !t.booked?.[x.key] && x.at >= now && diffDays(now, x.at) <= 21).sort((a, b) => a.at.localeCompare(b.at))[0];
  if (!due) return '';
  const n = diffDays(now, due.at);
  return `Train tickets ${due.w === 'out' ? 'there' : 'back'} open ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : fmtDay(due.at)} 08:00`;
}
