// Deep links to booking and map sites. They open the other site with the search filled in
// where that site supports it. No prices are fetched: see docs/ROADMAP.md for live-price options.
import { addDays, pad, parseYmd } from './ui.js';

const q = encodeURIComponent;

export const maps = query => `https://www.google.com/maps/search/?api=1&query=${q(query)}`;
export function mapsRoute(origin, dest, waypoints = []) {
  let u = `https://www.google.com/maps/dir/?api=1&origin=${q(origin)}&destination=${q(dest)}&travelmode=driving`;
  if (waypoints.length) u += `&waypoints=${waypoints.map(q).join('%7C')}`;
  return u;
}

const yymmdd = s => s.slice(2).replace(/-/g, '');
const ddmmyyyy = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
const mmddyyyy = s => { const [y, m, d] = s.split('-'); return `${m}${d}${y}`; };

export const flightSites = [
  { id: 'sky', name: 'Skyscanner', url: f => `https://www.skyscanner.co.in/transport/flights/${f.from.toLowerCase()}/${f.to.toLowerCase()}/${yymmdd(f.dep)}/${f.ret ? yymmdd(f.ret) + '/' : ''}?adultsv2=${f.adults}&cabinclass=${f.cabin}&rtn=${f.ret ? 1 : 0}` },
  { id: 'gf', name: 'Google Flights', url: f => `https://www.google.com/travel/flights?q=${q(`Flights from ${f.from} to ${f.to} on ${f.dep}${f.ret ? ' returning ' + f.ret : ''} ${f.adults} adults ${f.cabin}`)}` },
  { id: 'mmt', name: 'MakeMyTrip', url: f => `https://www.makemytrip.com/flight/search?itinerary=${f.from}-${f.to}-${ddmmyyyy(f.dep)}${f.ret ? `_${f.to}-${f.from}-${ddmmyyyy(f.ret)}` : ''}&tripType=${f.ret ? 'R' : 'O'}&paxType=A-${f.adults}_C-0_I-0&intl=false&cabinClass=${f.cabin === 'business' ? 'B' : f.cabin === 'premiumeconomy' ? 'PE' : 'E'}` }
];

export const trainSites = [
  { id: 'irctc', name: 'IRCTC (book)', url: () => 'https://www.irctc.co.in/nget/train-search' },
  { id: 'g', name: 'Timetable search', url: t => `https://www.google.com/search?q=${q(`trains from ${t.from} to ${t.to}`)}` }
];

export const hotelSites = [
  { id: 'agoda', name: 'Agoda', url: h => `https://www.agoda.com/search?textToSearch=${q(h.city)}&checkIn=${h.inD}&checkOut=${h.outD}&rooms=${h.rooms}&adults=${h.adults}` },
  { id: 'booking', name: 'Booking.com', url: h => `https://www.booking.com/searchresults.html?ss=${q(h.city)}&checkin=${h.inD}&checkout=${h.outD}&group_adults=${h.adults}&no_rooms=${h.rooms}` },
  { id: 'mmt', name: 'MakeMyTrip', url: h => `https://www.makemytrip.com/hotels/hotel-listing/?checkin=${mmddyyyy(h.inD)}&checkout=${mmddyyyy(h.outD)}&searchText=${q(h.city)}&roomStayQualifier=${h.adults}e0e` },
  { id: 'airbnb', name: 'Airbnb', url: h => `https://www.airbnb.co.in/s/${q(h.city)}/homes?checkin=${h.inD}&checkout=${h.outD}&adults=${h.adults}` },
  { id: 'gmaps', name: 'Google Maps hotels', url: h => maps(`hotels in ${h.city}`) }
];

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
