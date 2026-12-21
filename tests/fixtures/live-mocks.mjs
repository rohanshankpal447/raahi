// Canned answers from OpenStreetMap, Wikivoyage, Wikipedia and Photon, for tests that run offline.
export const overpassSights = { elements: [
  { type: 'way', id: 1, center: { lat: 25.4417, lon: 75.6376 }, tags: { name: 'Taragarh Fort', historic: 'castle', tourism: 'attraction', wikidata: 'Q7685809', wikipedia: 'en:Taragarh Fort, Bundi' } },
  { type: 'node', id: 2, lat: 25.4402, lon: 75.6423, tags: { name: 'Raniji ki Baori', historic: 'monument', opening_hours: 'Mo-Su 09:00-17:00', wikidata: 'Q7292786', fee: 'yes' } },
  { type: 'node', id: 3, lat: 25.4466, lon: 75.6392, tags: { name: 'Sukh Mahal', tourism: 'attraction', wikidata: 'Q7634761' } },
  { type: 'node', id: 4, lat: 25.4581, lon: 75.6383, tags: { name: 'Jait Sagar Lake', tourism: 'attraction' } },
  { type: 'node', id: 5, lat: 25.4285, lon: 75.6466, tags: { name: '84 Pillared Cenotaph', historic: 'memorial', wikidata: 'Q4641011', opening_hours: 'Tu-Su 10:00-13:00,14:00-17:00; Mo off' } },
  { type: 'node', id: 6, lat: 25.3507, lon: 75.6029, tags: { name: 'Bhimlat Falls', waterway: 'waterfall', wikidata: 'Q48766712' } },
  { type: 'node', id: 7, lat: 25.4399, lon: 75.6431, tags: { name: 'Nawal Sagar', tourism: 'viewpoint' } },
  { type: 'node', id: 8, lat: 25.437, lon: 75.64, tags: { name: 'Dabhai Kund', historic: 'stepwell', wikidata: 'Q5208213' } }
] };
export const overpassHubs = { elements: [
  { type: 'node', id: 20, lat: 26.8242, lon: 75.8122, tags: { name: 'Jaipur International Airport', aeroway: 'aerodrome', iata: 'JAI' } },
  { type: 'node', id: 21, lat: 24.6177, lon: 73.8961, tags: { name: 'Maharana Pratap Airport', aeroway: 'aerodrome', iata: 'UDR' } },
  { type: 'node', id: 22, lat: 25.4227, lon: 75.6466, tags: { name: 'Bundi', railway: 'station', 'railway:ref': 'BUDI' } }
] };
export const overpassStays = { elements: [
  { type: 'node', id: 30, lat: 25.4421, lon: 75.6409, tags: { name: 'Haveli Braj Bhushanjee', tourism: 'guest_house' } },
  { type: 'node', id: 31, lat: 25.4433, lon: 75.6395, tags: { name: 'Bundi Vilas', tourism: 'hotel', stars: '4' } }
] };
export const wvSearch = { query: { search: [{ title: 'Bundi' }] } };
export const wvParse = { parse: { title: 'Bundi', wikitext: `==Understand==
Bundi is a town in Rajasthan.
==See==
* {{see | name=Taragarh Fort | lat=25.4417 | long=75.6376 | hours=8AM-6PM | price=Rs 100 | wikipedia=Taragarh Fort, Bundi | content=The star fort above the town, with monkeys and huge views.}}
* {{see | name=Rani ji ki Baori | hours=9AM-5PM | content=A deep stepwell with carved pillars.}}
* {{see | name=Garh Palace | hours=8AM-5PM | content=Home of the Chitrashala murals.}}
==Do==
* {{do | name=Stepwell walk | content=Walk the old town wells.}}
==Eat==
* {{eat | name=Rainbow Cafe | price=Rs 400 for two | content=Rooftop views of the palace.}}
` } };
export const wikiSummaries = { query: { normalized: [], pages: {
  1: { title: 'Taragarh Fort, Bundi', extract: 'Taragarh Fort is a fort in Bundi, Rajasthan.', thumbnail: { source: 'https://upload.wikimedia.org/taragarh.jpg' } },
  2: { title: 'Sukh Mahal', extract: 'Sukh Mahal is a summer palace on Jait Sagar lake in Bundi.', thumbnail: { source: 'https://upload.wikimedia.org/sukh.jpg' } },
  3: { title: '84 Pillared Cenotaph', extract: 'A cenotaph in a city in Gujarat.', thumbnail: { source: 'https://upload.wikimedia.org/wrong.jpg' } }
} } };

export const wpGeo = { query: { geosearch: [
  { title: 'Bundi', lat: 25.4385, lon: 75.6372 },
  { title: 'Taragarh Fort, Bundi', lat: 25.4419, lon: 75.6378 },
  { title: 'Chauth Mata Temple, Bundi', lat: 25.452, lon: 75.646 },
  { title: 'Bundi railway station', lat: 25.4227, lon: 75.6466 },
  { title: 'Kajali Teej Mela', lat: 25.44, lon: 75.64 }
] } };
export const wpProps = { query: { pages: [
  { title: 'Bundi', description: 'City in Rajasthan, India', length: 20201 },
  { title: 'Taragarh Fort, Bundi', description: 'Fort and palace in Rajasthan, India', length: 9053, thumbnail: { source: 'https://upload.wikimedia.org/taragarh.jpg' } },
  { title: 'Chauth Mata Temple, Bundi', description: 'Hindu temple in Rajasthan, India', length: 4795, thumbnail: { source: 'https://upload.wikimedia.org/chauth.jpg' } },
  { title: 'Bundi railway station', description: 'Railway Station in Rajasthan, India', length: 2972 },
  { title: 'Kajali Teej Mela', description: 'Indian festival', length: 9682 }
] } };
const bind = (label, key, code, lng, lat, links) => ({ itemLabel: { value: label }, [key]: { value: code }, loc: { value: `Point(${lng} ${lat})` }, links: { value: String(links) } });
export const wdAir = { results: { bindings: [bind('Jaipur International Airport', 'iata', 'JAI', 75.8122, 26.8242, 30), bind('Kota Airport', 'iata', 'KTU', 75.8456, 25.16, 6), bind('Maharana Pratap Airport', 'iata', 'UDR', 73.8961, 24.6177, 20)] } };
export const wdRail = { results: { bindings: [bind('Bundi railway station', 'code', 'BUDI', 75.6466, 25.4227, 4), bind('Kota Junction', 'code', 'KOTA', 75.88, 25.21, 12)] } };

export const wdSights = { results: { bindings: [
  { article: { value: 'https://en.wikipedia.org/wiki/Ramgarh_Vishdhari_Tiger_Reserve' }, desc: { value: 'Tiger reserve in Rajasthan, India' }, links: { value: '8' }, loc: { value: 'Point(75.55 25.58)' } },
  { article: { value: 'https://en.wikipedia.org/wiki/Taragarh_Fort,_Bundi' }, desc: { value: 'Fort and palace in Rajasthan, India' }, links: { value: '9' }, loc: { value: 'Point(75.6378 25.4419)' } },
  { article: { value: 'https://en.wikipedia.org/wiki/Bundi' }, desc: { value: 'City in Rajasthan, India' }, links: { value: '60' }, loc: { value: 'Point(75.6372 25.4385)' } }
] } };

export function installMocks() {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url); calls.push(u);
    const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
    if (u.includes('overpass')) {
      const b = decodeURIComponent(init.body || '');
      return ok(b.includes('aerodrome') ? { elements: overpassHubs.elements.filter(e => e.tags.aeroway) } : b.includes('"railway"="station"') ? { elements: overpassHubs.elements.filter(e => e.tags.railway) } : b.includes('guest_house') ? overpassStays : overpassSights);
    }
    if (u.includes('wikivoyage') && u.includes('list=search')) return ok(wvSearch);
    if (u.includes('wikivoyage') && u.includes('action=parse')) return ok(wvParse);
    if (u.includes('query.wikidata.org')) { const d = decodeURIComponent(u); return ok(d.includes('P238') ? wdAir : d.includes('P5696') ? wdRail : wdSights); }
    if (u.includes('wikipedia.org') && u.includes('list=geosearch')) return ok(wpGeo);
    if (u.includes('wikipedia.org') && u.includes('description')) return ok(wpProps);
    if (u.includes('wikipedia.org')) return ok(wikiSummaries);
    if (u.includes('photon')) return ok({ features: [{ geometry: { coordinates: [75.6372, 25.4385] }, properties: { name: 'Bundi', state: 'Rajasthan', country: 'India', osm_value: 'town' } }] });
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const mem = {};
  globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
  return calls;
}
