// Deep links to booking and map sites. They open the other site with the search filled in
// where that site supports it. No prices are fetched: see docs/ROADMAP.md for live-price options.
import { addDays, pad, parseYmd } from './ui.js';

const q = encodeURIComponent;

export const maps = query => `https://www.google.com/maps/search/?api=1&query=${q(query)}&hl=en`;
export function mapsRoute(origin, dest, waypoints = []) {
  let u = `https://www.google.com/maps/dir/?api=1&origin=${q(origin)}&destination=${q(dest)}&travelmode=driving&hl=en`;
  if (waypoints.length) u += `&waypoints=${waypoints.map(q).join('%7C')}`;
  return u;
}

const yymmdd = s => s.slice(2).replace(/-/g, '');
const ddmmyyyy = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
const mmddyyyy = s => { const [y, m, d] = s.split('-'); return `${m}${d}${y}`; };

export const upi = ({ vpa, name, amount, note }) =>
  `upi://pay?pa=${q(vpa)}&pn=${q(name)}&am=${Number(amount).toFixed(2)}&cu=INR&tn=${q(note || 'Trip settle up')}`;

// Google Calendar "add event" link, times in IST.
export function gcal(title, dateYmd, hm = '08:00', mins = 30, details = '') {
  const [h, m] = hm.split(':').map(Number);
  const start = parseYmd(dateYmd); start.setHours(h, m, 0, 0);
  const end = new Date(start.getTime() + mins * 60000);
  const f = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${q(title)}&dates=${f(start)}/${f(end)}&ctz=Asia/Kolkata&details=${q(details)}`;
}

// Indian Railways: general booking opens 60 days before the journey date (journey date excluded) at 08:00.
// On the opening day only Aadhaar-verified IRCTC accounts can book online (rule since Jan 2026).
// Tatkal opens the day before the journey: 10:00 for AC classes, 11:00 for non-AC.
export function trainWindows(journeyYmd) {
  return {
    general: { date: addDays(journeyYmd, -60), time: '08:00' },
    tatkalAC: { date: addDays(journeyYmd, -1), time: '10:00' },
    tatkalNonAC: { date: addDays(journeyYmd, -1), time: '11:00' }
  };
}
