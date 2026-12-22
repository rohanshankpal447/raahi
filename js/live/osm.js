// OpenStreetMap through the Overpass API: named sights and places to stay around a point.
// Public Overpass servers: the first one that answers is remembered for the rest of the session.
import { relayJSON } from './net.js';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
let best = 0;

async function overpass(ql, needName = true) {
  let j = null;
  const direct = async i => {
    try {
      const r = await fetch(OVERPASS[i], { method: 'POST', body: 'data=' + encodeURIComponent(ql), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
      if (r.ok) { const x = await r.json(); best = i; return x; } // a server error page is not JSON, so it falls through
    } catch { /* try the next server */ }
    return null;
  };
  // Best known server first, then Raahi's relay (it reaches servers some networks cannot), then the rest.
  j = await direct(best);
  if (!j) j = await relayJSON(OVERPASS[0], { body: 'data=' + encodeURIComponent(ql) }).catch(() => null);
  for (let k = 1; k < OVERPASS.length && !j; k++) j = await direct((best + k) % OVERPASS.length);
  if (!j) throw new Error('OpenStreetMap is busy, try again in a minute');
  return (j.elements || []).map(e => ({ osm: `${e.type}/${e.id}`, lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, tags: e.tags || {} }))
    .filter(e => e.lat && (!needName || e.tags.name));
}

export function sights(lat, lng, radius = 12000, limit = 600) {
  const a = `(around:${radius},${lat},${lng})`;
  return overpass(`[out:json][timeout:25];(
    nwr["tourism"~"^(attraction|museum|viewpoint|gallery|zoo|theme_park)$"]["name"]${a};
    nwr["historic"~"^(castle|fort|monument|ruins|archaeological_site|palace|memorial|city_gate|tomb|temple|stepwell)$"]["name"]${a};
    nwr["natural"~"^(peak|waterfall|beach|cave_entrance|hot_spring)$"]["name"]${a};
    nwr["waterway"="waterfall"]["name"]${a};
    nwr["leisure"~"^(park|garden|nature_reserve)$"]["name"]["wikidata"]${a};
    nwr["amenity"="place_of_worship"]["name"]["wikidata"]${a};
    nwr["boundary"~"^(protected_area|national_park)$"]["name"]["wikidata"]${a};
  );out tags center ${limit};`);
}

export function stays(lat, lng, radius = 7000, limit = 80) {
  const a = `(around:${radius},${lat},${lng})`;
  return overpass(`[out:json][timeout:25];(nwr["tourism"~"^(hotel|guest_house|hostel|resort|motel|apartment|camp_site)$"]["name"]${a};);out tags center ${limit};`);
}

// Nearest airports with an IATA code and nearest railway stations, for flight and train links.
export async function hubs(lat, lng) {
  const [air, rail] = await Promise.all([
    overpass(`[out:json][timeout:25];nwr["aeroway"="aerodrome"]["iata"](around:220000,${lat},${lng});out tags center 40;`),
    overpass(`[out:json][timeout:25];nwr["railway"="station"]["name"](around:35000,${lat},${lng});out tags center 300;`)
  ]);
  const els = [...air, ...rail];
  const d = e => Math.hypot(e.lat - lat, (e.lng - lng) * Math.cos(lat * Math.PI / 180)) * 111;
  const airports = els.filter(e => e.tags.aeroway === 'aerodrome' && /^[A-Z]{3}$/.test(e.tags.iata || '') && !/military|air force|naval/i.test(e.tags.name + (e.tags['aerodrome:type'] || '')))
    .map(e => ({ name: e.tags['name:en'] || e.tags.name, iata: e.tags.iata, km: Math.round(d(e)) })).sort((a, b) => a.km - b.km).slice(0, 3);
  const stations = els.filter(e => e.tags.railway === 'station' && !/metro|monorail|subway/i.test((e.tags.station || '') + (e.tags.network || '')))
    .map(e => ({ name: e.tags['name:en'] || e.tags.name, code: e.tags['railway:ref'] || e.tags.ref || '', km: Math.round(d(e)) }))
    .sort((a, b) => (b.code ? 1 : 0) - (a.code ? 1 : 0) || a.km - b.km).slice(0, 3);
  return { airports, stations };
}

// Restaurants, cafes and snack places around a point, with cuisine, vegetarian and hours tags when mapped.
export function food(lat, lng, radius = 2500, limit = 250) {
  const a = `(around:${radius},${lat},${lng})`;
  return overpass(`[out:json][timeout:25];(nwr["amenity"~"^(restaurant|cafe|fast_food|food_court|ice_cream|bar|pub)$"]["name"]${a};);out tags center ${limit};`);
}

// Places by name near a point, for finding the stops of a pasted itinerary in one request.
export function named(lat, lng, names, radius = 30000) {
  const clean = n => n.replace(/[^\p{L}\p{N} ']+/gu, ' ').replace(/'/g, '.').replace(/\s+/g, ' ').trim();
  const parts = [...new Set(names.map(clean).filter(n => n.length > 2))].slice(0, 25).map(n => `nwr["name"~"${n}",i](around:${radius},${lat},${lng});`);
  if (!parts.length) return Promise.resolve([]);
  return overpass(`[out:json][timeout:25];(${parts.join('')});out tags center 300;`);
}

// ATMs, pharmacies, hospitals, fuel, toilets and police within a short walk or ride of each point.
// Many have no name, so none is required. One small circle per stop keeps the query light.
export async function essentials(points, radius = 2000, limit = 500) {
  try { return await essentialsOverpass(points, radius, limit); }
  catch { return essentialsPhoton(points); }
}

// Photon's map search, one query per kind near the middle of the day, when Overpass is busy.
const PHOTON_KINDS = [['atm', 'ATM'], ['pharmacy', 'pharmacy'], ['hospital', 'hospital'], ['clinic', 'clinic'], ['fuel', 'petrol pump'], ['toilets', 'toilet'], ['police', 'police']];
async function essentialsPhoton(points) {
  const c = { lat: points.reduce((s, p) => s + +p.lat, 0) / points.length, lng: points.reduce((s, p) => s + +p.lng, 0) / points.length };
  const one = async ([tag, q]) => {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${c.lat.toFixed(5)}&lon=${c.lng.toFixed(5)}&limit=25&lang=en&osm_tag=amenity:${tag}`;
    let j;
    try { const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined }); if (!r.ok) throw new Error('photon'); j = await r.json(); }
    catch { j = await relayJSON(url); }
    return (j.features || []).map(f => ({ osm: `${f.properties.osm_type}/${f.properties.osm_id}`, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], tags: { amenity: f.properties.osm_value || tag, name: f.properties.name || '' } }));
  };
  const got = await Promise.allSettled(PHOTON_KINDS.map(one));
  const els = got.flatMap(g => g.value || []);
  if (!els.length) throw new Error('The map services did not answer');
  return els;
}

function essentialsOverpass(points, radius, limit) {
  const pts = points.slice(0, 12).map(p => `${(+p.lat).toFixed(5)},${(+p.lng).toFixed(5)}`);
  const parts = pts.map(p => `nwr["amenity"~"^(atm|pharmacy|hospital|clinic|fuel|toilets|police)$"](around:${radius},${p});`).join('');
  return overpass(`[out:json][timeout:25];(${parts});out tags center ${limit};`, false);
}
