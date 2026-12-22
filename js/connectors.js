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
    { id: 'momondo', name: 'momondo', kind: 'link', url: f => `https://www.momondo.in/flight-search/${f.from}-${f.to}/${f.dep}${f.ret ? '/' + f.ret : ''}/${f.adults}adults?sort=bestflight_a` },
    { id: 'travelpayouts', name: 'Cheapest fares (Aviasales data)', kind: 'live', needs: 'travelpayouts' }
  ],
  stays: [
    { id: 'agoda', name: 'Agoda', kind: 'link', url: h => withId(`https://www.agoda.com/search?textToSearch=${q(h.city)}&checkIn=${h.inD}&checkOut=${h.outD}&rooms=${h.rooms}&adults=${h.adults}`, 'cid', cfg().ids.agoda) },
    { id: 'booking', name: 'Booking.com', kind: 'link', url: h => withId(`https://www.booking.com/searchresults.html?ss=${q(h.city)}&checkin=${h.inD}&checkout=${h.outD}&group_adults=${h.adults}&no_rooms=${h.rooms}`, 'aid', cfg().ids.booking) },
    { id: 'makemytrip', name: 'MakeMyTrip', kind: 'link', url: h => `https://www.makemytrip.com/hotels/hotel-listing/?checkin=${mmddyyyy(h.inD)}&checkout=${mmddyyyy(h.outD)}&searchText=${q(h.city)}&roomStayQualifier=${h.adults}e0e` },
    { id: 'airbnb', name: 'Airbnb', kind: 'link', url: h => `https://www.airbnb.co.in/s/${q(h.city)}/homes?checkin=${h.inD}&checkout=${h.outD}&adults=${h.adults}` },
    { id: 'expedia', name: 'Expedia', kind: 'link', url: h => `https://www.expedia.co.in/Hotel-Search?destination=${q(h.city)}&startDate=${h.inD}&endDate=${h.outD}&adults=${h.adults}&rooms=${h.rooms}` },
    { id: 'hotelscom', name: 'Hotels.com', kind: 'link', url: h => `https://www.hotels.com/Hotel-Search?destination=${q(h.city)}&startDate=${h.inD}&endDate=${h.outD}&adults=${h.adults}&rooms=${h.rooms}` },
    { id: 'googlehotels', name: 'Google Hotels', kind: 'link', url: h => `https://www.google.com/travel/search?q=${q('hotels in ' + h.city)}` }
  ],
  activities: [
    { id: 'klook', name: 'Klook', kind: 'link', url: a => withId(`https://www.klook.com/en-IN/search/result/?query=${q(a.query)}`, 'aid', cfg().ids.klook) },
    { id: 'getyourguide', name: 'GetYourGuide', kind: 'link', url: a => withId(`https://www.getyourguide.com/s/?q=${q(a.query)}`, 'partner_id', cfg().ids.gyg) },
    { id: 'viator', name: 'Viator', kind: 'link', url: a => withId(`https://www.viator.com/searchResults/all?text=${q(a.query)}`, 'pid', cfg().ids.viator) },
    { id: 'tripadvisor', name: 'Tripadvisor', kind: 'link', url: a => `https://www.tripadvisor.in/Search?q=${q(a.query)}` },
    { id: 'airbnbexp', name: 'Airbnb Experiences', kind: 'link', url: a => `https://www.airbnb.co.in/s/${q(a.query)}/experiences` },
    { id: 'atlasobscura', name: 'Atlas Obscura (hidden wonders)', kind: 'link', url: a => `https://www.atlasobscura.com/search?q=${q(a.query.replace(/ things to do$/, ''))}` },
    { id: 'viatorlive', name: 'Viator tours inside Raahi', kind: 'live', needs: 'viator' }
  ],
  trains: [
    { id: 'irctc', name: 'IRCTC', kind: 'link', url: () => 'https://www.irctc.co.in/nget/train-search' },
    { id: 'redbus', name: 'redBus (buses)', kind: 'link', url: t => `https://www.redbus.in/bus-tickets/${slug(t.from)}-to-${slug(t.to)}` },
    { id: 'timetable', name: 'Timetable search', kind: 'link', url: t => `https://www.google.com/search?q=${q(`trains from ${t.from} to ${t.to}`)}` },
    { id: 'rome2rio', name: 'Rome2rio (every way there)', kind: 'link', url: t => `https://www.rome2rio.com/map/${q(t.from)}/${q(t.to)}` },
    { id: 'twelvego', name: '12Go (South East Asia)', kind: 'link', url: t => `https://12go.asia/en/travel/${slug(t.from)}/${slug(t.to)}` },
  ],
  // Rides to a place. c = { lat, lng, name } for the drop; pickup is the rider's current location.
  cabs: [
    { id: 'uber', name: 'Uber', kind: 'link', url: c => `https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff[latitude]=${(+c.lat).toFixed(6)}&dropoff[longitude]=${(+c.lng).toFixed(6)}&dropoff[nickname]=${q(c.name)}` },
    { id: 'ola', name: 'Ola', kind: 'link', url: c => `https://book.olacabs.com/?drop_lat=${(+c.lat).toFixed(6)}&drop_lng=${(+c.lng).toFixed(6)}&drop_name=${q(c.name)}` },
    { id: 'gmdrive', name: 'Google Maps directions', kind: 'link', url: c => `https://www.google.com/maps/dir/?api=1&destination=${(+c.lat).toFixed(6)},${(+c.lng).toFixed(6)}&travelmode=driving&hl=en` },
    { id: 'applemaps', name: 'Apple Maps', kind: 'link', url: c => `https://maps.apple.com/?daddr=${(+c.lat).toFixed(6)},${(+c.lng).toFixed(6)}&q=${q(c.name)}` },
    { id: 'waze', name: 'Waze', kind: 'link', url: c => `https://waze.com/ul?ll=${(+c.lat).toFixed(6)},${(+c.lng).toFixed(6)}&navigate=yes` },
    { id: 'citymapper', name: 'Citymapper (public transport)', kind: 'link', url: c => `https://citymapper.com/directions?endcoord=${(+c.lat).toFixed(6)},${(+c.lng).toFixed(6)}&endname=${q(c.name)}` },
    { id: 'moovit', name: 'Moovit (public transport)', kind: 'link', url: c => `https://moovit.com/?to=${q(c.name)}&tll=${(+c.lat).toFixed(6)}_${(+c.lng).toFixed(6)}&lang=en` },
  ],
  // Live weather maps for a place. w = { lat, lng, name }
  weather: [
    { id: 'windy', name: 'Windy radar', kind: 'link', url: w => `https://www.windy.com/?${(+w.lat).toFixed(3)},${(+w.lng).toFixed(3)},10` },
    { id: 'ventusky', name: 'Ventusky forecast map', kind: 'link', url: w => `https://www.ventusky.com/?p=${(+w.lat).toFixed(3)};${(+w.lng).toFixed(3)};10&l=temperature-2m` },
    { id: 'googleweather', name: 'Google weather', kind: 'link', url: w => `https://www.google.com/search?q=${q('weather ' + w.name)}` }
  ],
  // Food beyond the live list. f = { town, query }
  food: [
    { id: 'gmfood', name: 'Google Maps restaurants', kind: 'link', url: f => `https://www.google.com/maps/search/?api=1&query=${q(f.query || `restaurants near ${f.town}`)}&hl=en` },
    { id: 'tafood', name: 'Tripadvisor restaurants', kind: 'link', url: f => `https://www.tripadvisor.in/Search?q=${q(f.query || `restaurants ${f.town}`)}` },
    { id: 'happycow', name: 'HappyCow (vegan and vegetarian)', kind: 'link', url: f => `https://www.happycow.net/searchmap?location=${q(f.town)}` }
  ],
  // What is on while you are there. e = { town, country }
  events: [
    { id: 'googleevents', name: 'Google events', kind: 'link', url: e => `https://www.google.com/search?q=${q(`events in ${e.town}`)}&ibp=htl;events` },
    { id: 'eventbrite', name: 'Eventbrite', kind: 'link', url: e => `https://www.eventbrite.com/d/${slug(e.country || 'india')}--${slug(e.town)}/events/` }
  ],
  // Trains and flights on the day. s = { train, pnr, flight }
  status: [
    { id: 'railyatri', name: 'RailYatri live train status', kind: 'link', for: 'train', url: s => `https://www.railyatri.in/live-train-status/${q(s.train)}` },
    { id: 'gtrain', name: 'Google train running status', kind: 'link', for: 'train', url: s => `https://www.google.com/search?q=${q(`${s.train} train running status`)}` },
    { id: 'confirmtkt', name: 'ConfirmTkt PNR status (paste the PNR)', kind: 'link', for: 'pnr', url: () => 'https://www.confirmtkt.com/pnr-status' },
    { id: 'fr24', name: 'Flightradar24 flight status', kind: 'link', for: 'flight', url: s => `https://www.flightradar24.com/data/flights/${q(String(s.flight).replace(/\s+/g, '').toLowerCase())}` },
    { id: 'gstatus', name: 'Google flight status', kind: 'link', for: 'flight', url: s => `https://www.google.com/search?q=${q(`${s.flight} flight status`)}` }
  ],
  // Before you go abroad. b = { country, from, to }
  prep: [
    { id: 'airalo', name: 'Airalo eSIM', kind: 'link', url: b => `https://www.airalo.com/${slug(b.country)}-esim` },
    { id: 'passportindex', name: 'Visa rules for Indian passports', kind: 'link', url: () => 'https://www.passportindex.org/passport/india/' },
    { id: 'wise', name: 'Wise exchange rate', kind: 'link', url: b => `https://wise.com/in/currency-converter/${String(b.from || 'inr').toLowerCase()}-to-${String(b.to || 'usd').toLowerCase()}-rate` }
  ],
  maps: [
    { id: 'google', name: 'Google Maps', kind: 'link' },
    { id: 'googleplaces', name: 'Google ratings, hours and photos', kind: 'live', needs: 'google' },
    { id: 'osm', name: 'OpenStreetMap places', kind: 'live' },
    { id: 'wikivoyage', name: 'Wikivoyage and Wikipedia', kind: 'live' },
    { id: 'aiguide', name: 'AI local guide for places the maps know little about (Gemini)', kind: 'live' },
    { id: 'routing', name: 'Road and footpath routes (OSRM)', kind: 'live' },
    { id: 'countries', name: 'Country facts (REST Countries)', kind: 'live' },
    { id: 'holidays', name: 'Public holidays abroad (Nager.Date)', kind: 'live' },
    { id: 'rates', name: 'Exchange rates (ExchangeRate-API, ECB)', kind: 'live' },
    { id: 'openmeteo', name: 'Weather and air (Open-Meteo)', kind: 'live' }
  ],
  ai: [
    { id: 'claude', name: 'Claude refines plans', kind: 'live', needs: 'claude', site: true }
  ]
};

export const CAT_LABEL = { flights: 'Flights', stays: 'Stays', activities: 'Tours, activities and hidden gems', trains: 'Trains, buses and every way there', cabs: 'Cabs and directions', weather: 'Weather', food: 'Food', events: 'Events', status: 'Train and flight status', prep: 'Before you go abroad', maps: 'Live data sources', ai: 'AI' };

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
