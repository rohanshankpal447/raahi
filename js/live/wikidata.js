import { getJSON } from './net.js';

// Wikidata: airports with IATA codes and Indian railway stations with their codes, near a point.
const SPARQL = 'https://query.wikidata.org/sparql?format=json&query=';
const point = s => { const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(s || ''); return m ? { lng: +m[1], lat: +m[2] } : null; };
const kmTo = (a, b) => { const r = d => d * Math.PI / 180; const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)); };

async function run(q) {
  const j = await getJSON(SPARQL + encodeURIComponent(q), { max: 2, timeout: 25000, init: { headers: { Accept: 'application/sparql-results+json' } } });
  return j.results?.bindings || [];
}
const around = (lat, lng, km) => `SERVICE wikibase:around { ?item wdt:P625 ?loc . bd:serviceParam wikibase:center "Point(${lng} ${lat})"^^geo:wktLiteral . bd:serviceParam wikibase:radius "${km}" . }`;

export async function hubs(lat, lng) {
  const here = { lat, lng };
  const [air, rail] = await Promise.all([
    run(`SELECT ?item ?itemLabel ?iata ?loc ?links WHERE { ${around(lat, lng, 220)} ?item wdt:P238 ?iata ; wikibase:sitelinks ?links . FILTER NOT EXISTS { ?item wdt:P576 [] } SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } LIMIT 60`),
    run(`SELECT ?item ?itemLabel ?code ?loc ?links WHERE { ${around(lat, lng, 35)} ?item wdt:P5696 ?code ; wikibase:sitelinks ?links . SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } LIMIT 80`)
  ]);
  const pack = (rows, codeKey, weight) => {
    const seen = new Set();
    return rows.map(b => { const p = point(b.loc?.value); const km = p ? Math.round(kmTo(here, p)) : 999; return { name: b.itemLabel?.value || '', code: b[codeKey]?.value || '', km, links: +(b.links?.value || 0) }; })
      .filter(x => x.code && !seen.has(x.code) && seen.add(x.code))
      .sort((a, b) => (b.links - b.km / weight) - (a.links - a.km / weight));
  };
  const airports = pack(air, 'iata', 12).slice(0, 3).map(a => ({ name: a.name, iata: a.code, km: a.km }));
  const stations = pack(rail, 'code', 3).slice(0, 3).map(s => ({ name: s.name, code: s.code, km: s.km }));
  return { airports, stations };
}

// Notable places with an English Wikipedia article in a wider circle than Wikipedia's 10 km search.
export async function sights(lat, lng, km = 25) {
  const rows = await run(`SELECT ?item ?article ?desc ?image ?loc ?links WHERE { ${around(lat, lng, km)}
    ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> .
    ?item wikibase:sitelinks ?links . FILTER(?links >= 2)
    OPTIONAL { ?item schema:description ?desc FILTER(lang(?desc) = "en") }
    OPTIONAL { ?item wdt:P18 ?image } } ORDER BY DESC(?links) LIMIT 120`);
  const seen = new Set();
  return rows.map(b => {
    const p = point(b.loc?.value), url = b.article?.value || '';
    const title = decodeURIComponent(url.split('/wiki/')[1] || '').replace(/_/g, ' ');
    const file = (b.image?.value || '').split('/Special:FilePath/')[1];
    return { title, desc: b.desc?.value || '', links: +(b.links?.value || 0), lat: p?.lat, lng: p?.lng, url,
      photo: file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${file}?width=480` : '' };
  }).filter(x => x.title && x.lat != null && !seen.has(x.title) && seen.add(x.title));
}

// Country facts from Wikidata, used when REST Countries does not answer.
export async function countryFacts(name) {
  const n = String(name).replace(/["\\]/g, '');
  const rows = await run(`SELECT ?iso ?capLabel ?curCode ?curLabel ?langLabel ?call ?driveLabel WHERE {
    ?c wdt:P297 ?iso; rdfs:label "${n}"@en.
    OPTIONAL { ?c wdt:P36 ?cap. } OPTIONAL { ?c wdt:P38 ?cur. ?cur wdt:P498 ?curCode. } OPTIONAL { ?c wdt:P37 ?lang. }
    OPTIONAL { ?c wdt:P474 ?call. } OPTIONAL { ?c wdt:P1622 ?drive. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } LIMIT 60`);
  if (!rows.length) return null;
  const v = k => [...new Set(rows.map(r => r[k]?.value).filter(Boolean))];
  return { name, cca2: v('iso')[0] || '', capital: v('capLabel')[0] || '', flag: '',
    currencies: v('curCode').map(code => ({ code, name: rows.find(r => r.curCode?.value === code)?.curLabel?.value || code, symbol: '' })),
    languages: v('langLabel').slice(0, 4), calling: v('call')[0] ? `+${String(v('call')[0]).replace(/^\+/, '')}` : '',
    drive: (v('driveLabel')[0] || '').replace(/-hand traffic$/, '').replace(/^right.*$/i, 'right').replace(/^left.*$/i, 'left'), timezones: [] };
}
