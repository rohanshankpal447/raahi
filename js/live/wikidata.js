// Wikidata: airports with IATA codes and Indian railway stations with their codes, near a point.
const SPARQL = 'https://query.wikidata.org/sparql?format=json&query=';
const point = s => { const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(s || ''); return m ? { lng: +m[1], lat: +m[2] } : null; };
const kmTo = (a, b) => { const r = d => d * Math.PI / 180; const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(h)); };

async function run(q) {
  const r = await fetch(SPARQL + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
  if (!r.ok) throw new Error('Wikidata ' + r.status);
  return (await r.json()).results?.bindings || [];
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
