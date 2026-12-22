// Connector registry: every outside service Raahi can open or read, grouped by what it is for.
// "link" providers open the partner's site with the search filled in (no sign-up).
// "live" providers return data inside Raahi once a key or ID is added in Settings.
import { SITE } from './config.js';
import * as S from './store.js';

const q = encodeURIComponent;
const yymmdd = s => s.slice(2).replace(/-/g, '');
const slug = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/ (junction|jn|city|cantt|railway station|station)\b/g, '').trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const ddmmyyyy = s => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };
const mmddyyyy = s => { const [y, m, d] = s.split('-'); return `${m}${d}${y}`; };

export function cfg() {
  const s = S.settings();
  return {
    order: s.order || {},
    off: s.off || {},
    keys: { google: '', travelpayouts: '', viator: '', claude: '', ...(s.keys || {}) },
    ids: { ...SITE.ids, ...Object.fromEntries(Object.entries(s.ids || {}).filter(([, v]) => v)) },
    currency: s.currency || SITE.currency,
    ai: !!s.ai
  };
}
export const googleKey = () => cfg().keys.google || SITE.googleMapsKey;

const withId = (url, key, val) => val ? `${url}${url.includes('?') ? '&' : '?'}${key}=${q(val)}` : url;

export const PROVIDERS = {
  flights: [
    { id: 'skyscanner', name: 'Skyscanner', kind: 'link', url: f => `https://www.skyscanner.co.in/transport/flights/${f.from.toLowerCase()}/${f.to.toLowerCase()}/${yymmdd(f.dep)}/${f.ret ? yymmdd(f.ret) + '/' : ''}?adultsv2=${f.adults}&cabinclass=${f.cabin}&rtn=${f.ret ? 1 : 0}` },
    { id: 'googleflights', name: 'Google Flights', kind: 'link', url: f => `https://www.google.com/travel/flights?q=${q(`Flights from ${f.from} to ${f.to} on ${f.dep}${f.ret ? ' returning ' + f.ret : ''} ${f.adults} adults`)}` },
    { id: 'makemytrip', name: 'MakeMyTrip', kind: 'link', url: f => `https://www.makemytrip.com/flight/search?itinerary=${f.from}-${f.to}-${ddmmyyyy(f.dep)}${f.ret ? `_${f.to}-${f.from}-${ddmmyyyy(f.ret)}` : ''}&tripType=${f.ret ? 'R' : 'O'}&paxType=A-${f.adults}_C-0_I-0&intl=false&cabinClass=E` },
    { id: 'ixigo', name: 'ixigo', kind: 'link', url: f => `https://www.ixigo.com/search/result/flight?from=${f.from}&to=${f.to}&date=${ddmmyyyy(f.dep).replace(/\//g, '')}${f.ret ? `&returnDate=${ddmmyyyy(f.ret).replace(/\//g, '')}` : ''}&adults=${f.adults}&children=0&infants=0&class=e` },
    { id: 'cleartrip', name: 'Cleartrip', kind: 'link', url: f => `https://www.cleartrip.com/flights/results?adults=${f.adults}&childs=0&infants=0&class=Economy&depart_date=${ddmmyyyy(f.dep)}${f.ret ? `&return_date=${ddmmyyyy(f.ret)}` : ''}&from=${f.from}&to=${f.to}&intl=n` },
    { id: 'kayak', name: 'KAYAK', kind: 'link', url: f => `https://www.kayak.co.in/flights/${f.from}-${f.to}/${f.dep}${f.ret ? '/' + f.ret : ''}/${f.adults}adults?sort=bestflight_a` },
    { id: 'travelpayouts', name: 'Cheapest fares (Aviasales data)', kind: 'live', needs: 'travelpayouts' }
  ],
  stays: [
    { id: 'agoda', name: 'Agoda', kind: 'link', url: h => withId(`https://www.agoda.com/search?textToSearch=${q(h.city)}&checkIn=${h.inD}&checkOut=${h.outD}&rooms=${h.rooms}&adults=${h.adults}`, 'cid', cfg().ids.agoda) },
    { id: 'booking', name: 'Booking.com', kind: 'link', url: h => withId(`https://www.booking.com/searchresults.html?ss=${q(h.city)}&checkin=${h.inD}&checkout=${h.outD}&group_adults=${h.adults}&no_rooms=${h.rooms}`, 'aid', cfg().ids.booking) },
    { id: 'makemytrip', name: 'MakeMyTrip', kind: 'link', url: h => `https://www.makemytrip.com/hotels/hotel-listing/?checkin=${mmddyyyy(h.inD)}&checkout=${mmddyyyy(h.outD)}&searchText=${q(h.city)}&roomStayQualifier=${h.adults}e0e` },
    { id: 'airbnb', name: 'Airbnb', kind: 'link', url: h => `https://www.airbnb.co.in/s/${q(h.city)}/homes?checkin=${h.inD}&checkout=${h.outD}&adults=${h.adults}` },
    { id: 'expedia', name: 'Expedia', kind: 'link', url: h => `https://www.expedia.co.in/Hotel-Search?destination=${q(h.city)}&startDate=${h.inD}&endDate=${h.outD}&adults=${h.adults}&rooms=${h.rooms}` },
    { id: 'googlehotels', name: 'Google Hotels', kind: 'link', url: h => `https://www.google.com/travel/search?q=${q('hotels in ' + h.city)}` }
  ],
  activities: [
    { id: 'klook', name: 'Klook', kind: 'link', url: a => withId(`https://www.klook.com/en-IN/search/result/?query=${q(a.query)}`, 'aid', cfg().ids.klook) },
    { id: 'getyourguide', name: 'GetYourGuide', kind: 'link', url: a => withId(`https://www.getyourguide.com/s/?q=${q(a.query)}`, 'partner_id', cfg().ids.gyg) },
    { id: 'viator', name: 'Viator', kind: 'link', url: a => withId(`https://www.viator.com/searchResults/all?text=${q(a.query)}`, 'pid', cfg().ids.viator) },
    { id: 'tripadvisor', name: 'Tripadvisor', kind: 'link', url: a => `https://www.tripadvisor.in/Search?q=${q(a.query)}` },
    { id: 'airbnbexp', name: 'Airbnb Experiences', kind: 'link', url: a => `https://www.airbnb.co.in/s/${q(a.query)}/experiences` },
    { id: 'viatorlive', name: 'Viator tours inside Raahi', kind: 'live', needs: 'viator' }
  ],
  trains: [
    { id: 'irctc', name: 'IRCTC', kind: 'link', url: () => 'https://www.irctc.co.in/nget/train-search' },
    { id: 'redbus', name: 'redBus (buses)', kind: 'link', url: t => `https://www.redbus.in/bus-tickets/${slug(t.from)}-to-${slug(t.to)}` },
    { id: 'timetable', name: 'Timetable search', kind: 'link', url: t => `https://www.google.com/search?q=${q(`trains from ${t.from} to ${t.to}`)}` }
  ],
  // Rides to a place. c = { lat, lng, name } for the drop; pickup is the rider's current location.
  cabs: [
    { id: 'uber', name: 'Uber', kind: 'link', url: c => `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${(+c.lat).toFixed(6)}&dropoff[longitude]=${(+c.lng).toFixed(6)}&dropoff[nickname]=${q(c.name)}` },
    { id: 'ola', name: 'Ola', kind: 'link', url: c => `https://book.olacabs.com/?drop_lat=${(+c.lat).toFixed(6)}&drop_lng=${(+c.lng).toFixed(6)}&drop_name=${q(c.name)}` },
    { id: 'gmdrive', name: 'Google Maps directions', kind: 'link', url: c => `https://www.google.com/maps/dir/?api=1&destination=${(+c.lat).toFixed(6)},${(+c.lng).toFixed(6)}&travelmode=driving&hl=en` }
  ],
  // Live weather maps for a place. w = { lat, lng, name }
  weather: [
    { id: 'windy', name: 'Windy radar', kind: 'link', url: w => `https://www.windy.com/?${(+w.lat).toFixed(3)},${(+w.lng).toFixed(3)},10` },
    { id: 'googleweather', name: 'Google weather', kind: 'link', url: w => `https://www.google.com/search?q=${q('weather ' + w.name)}` }
  ],
  maps: [
    { id: 'google', name: 'Google Maps', kind: 'link' },
    { id: 'googleplaces', name: 'Google ratings, hours and photos', kind: 'live', needs: 'google' },
    { id: 'osm', name: 'OpenStreetMap places', kind: 'live' },
    { id: 'wikivoyage', name: 'Wikivoyage and Wikipedia', kind: 'live' }
  ],
  ai: [
    { id: 'claude', name: 'Claude refines plans', kind: 'live', needs: 'claude', site: true }
  ]
};

export const CAT_LABEL = { flights: 'Flights', stays: 'Stays', activities: 'Tours and activities', trains: 'Trains and buses', cabs: 'Cabs', weather: 'Weather', maps: 'Maps and places', ai: 'AI' };

// Providers in the user's order, without the ones they switched off.
export function list(cat, kind) {
  const c = cfg();
  const all = PROVIDERS[cat] || [];
  const order = c.order[cat] || all.map(p => p.id);
  return all.slice().sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99))
    .filter(p => !c.off[`${cat}.${p.id}`] && (!kind || p.kind === kind));
}
export const isOn = (cat, id) => !cfg().off[`${cat}.${id}`];
export function status(p) {
  if (p.kind === 'link') return { ok: true, text: 'Opens the site' };
  if (!p.needs) return { ok: true, text: 'Live, no sign-up' };
  const has = p.needs === 'google' ? !!googleKey() : !!cfg().keys[p.needs];
  return has ? { ok: true, text: 'Live' } : { ok: false, text: 'Add a key to switch on' };
}

export const mapsSearch = query => `https://www.google.com/maps/search/?api=1&query=${q(query)}&hl=en`;
export const mapsEmbed = (query, zoom = 13) => `https://maps.google.com/maps?q=${q(query)}&z=${zoom}&hl=en&output=embed`;
// Ways to get from one town to the next: train timetables, buses on redBus and the drive.
export function hopLinks(from, to, india = true) {
  return {
    road: mapsRoute(from, to),
    trains: `https://www.google.com/search?q=${q(`trains from ${from} to ${to}`)}`,
    bus: india ? `https://www.redbus.in/bus-tickets/${slug(from)}-to-${slug(to)}` : `https://www.rome2rio.com/map/${encodeURIComponent(from)}/${encodeURIComponent(to)}`
  };
}

export function mapsRoute(origin, dest, waypoints = []) {
  let u = `https://www.google.com/maps/dir/?api=1&origin=${q(origin)}&destination=${q(dest)}&travelmode=driving&hl=en`;
  if (waypoints.length) u += `&waypoints=${waypoints.map(q).join('%7C')}`;
  return u;
}
