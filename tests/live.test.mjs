// Run with: node --test tests/live.test.mjs  (all network calls are mocked)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installMocks } from './fixtures/live-mocks.mjs';

const calls = installMocks();
const { parseOsm, parseText, parseGoogle } = await import('../js/live/hours.js');
const { parseListings, clean } = await import('../js/live/wikivoyage.js');
const { buildTown, buildDest, buildStays, classify, same, wpIsSight } = await import('../js/live/build.js');
const { sunTimes, toParam, fromParam } = await import('../js/live/geo.js');
const { buildPlan, suggestRoute } = await import('../js/engine.js');
const { migrate } = await import('../js/legacy.js');
const { modes } = await import('../js/live/modes.js');
const C = await import('../js/connectors.js');
const S = await import('../js/store.js');

const bundi = { name: 'Bundi', lat: 25.4385, lng: 75.6372, region: 'Rajasthan, India', type: 'town', label: 'Bundi, Rajasthan' };
const prof = { name: 'T', pace: 'medium', earlyRiser: true, gems: true, visited: [], feedback: {}, weights: { heritage: .8, nature: .6, wildlife: .5, food: .6, spiritual: .5, adventure: .5, shopping: .4, photography: .6, art: .6 } };

test('opening hours parse from OSM, free text and Google', () => {
  assert.deepEqual(parseOsm('Mo-Su 09:00-17:00'), { open: '09:00', close: '17:00', closed: [] });
  assert.deepEqual(parseOsm('Tu-Su 10:00-13:00,14:00-17:00; Mo off'), { sessions: [['10:00', '13:00'], ['14:00', '17:00']], closed: [1] });
  assert.deepEqual(parseText('Daily 9AM-5:30PM, closed on Fridays'), { open: '09:00', close: '17:30', closed: [5] });
  assert.equal(parseText('Free entry'), null);
  const g = parseGoogle([1, 2, 3, 4, 5, 6].map(d => ({ open: { day: d, hour: 9, minute: 30 }, close: { day: d, hour: 18, minute: 0 } })));
  assert.deepEqual(g, { open: '09:30', close: '18:00', closed: [0] });
});

test('Wikivoyage listings parse, including nested templates and links', () => {
  const l = parseListings('==See==\n* {{see | name=[[Taragarh Fort]] | lat=25.44 | long=75.63 | content=Old {{IATA|JAI}} fort.}}\n==Eat==\n* {{eat|name=Cafe X|price=Rs 300}}');
  assert.equal(l.length, 2);
  assert.equal(l[0].name, 'Taragarh Fort'); assert.equal(l[0].lat, 25.44); assert.equal(l[1].type, 'eat');
  assert.equal(clean("'''Bold''' [[A|B]] text ."), 'Bold B text.');
});

test('classifier and name matching', () => {
  assert.equal(classify('Ranthambore National Park').kind, 'safari');
  assert.equal(classify('Sunset Point').best, 'sunset');
  assert.ok(classify('Raniji ki Baori').cat.includes('heritage'));
  assert.ok(same('Raniji ki Baori', 'Rani ji ki Baori'));
  assert.ok(!same('Sukh Mahal', 'Moti Mahal'));
});

test('Wikipedia filter keeps sights and drops towns, stations and festivals', () => {
  assert.ok(wpIsSight('Raniji ki Baori', 'Stepwell in Rajasthan', 'Bundi'));
  assert.ok(!wpIsSight('Bundi TV Tower', 'TV and Radio(FM) Broadcast in Bundi, Rajasthan', 'Bundi'));
  assert.ok(!wpIsSight('Bundi State', 'Princely state of India', 'Bundi'));
  assert.ok(wpIsSight('Jantar Mantar, Jaipur', 'Astronomical observation site', 'Jaipur'));
});

test('sunrise and sunset are plausible for Rajasthan in February', () => {
  const t = sunTimes(25.44, 75.64, '2027-02-21');
  assert.ok(t.rise > '06:45' && t.rise < '07:15', t.rise);
  assert.ok(t.set > '18:10' && t.set < '18:40', t.set);
  assert.deepEqual(fromParam(toParam(bundi)).name, 'Bundi');
});

test('a town builds live from mocked sources, merged and explained', async () => {
  const t = await buildTown(bundi);
  const byName = n => t.places.find(p => p.name === n);
  const fort = byName('Taragarh Fort');
  assert.ok(fort.src.includes('OpenStreetMap') && fort.src.includes('Wikivoyage'), 'fort merged from both');
  assert.equal(fort.photo, 'https://upload.wikimedia.org/taragarh.jpg');
  assert.equal(fort.prio, 3);
  assert.ok(!t.places.some(p => p.name === 'Rani ji ki Baori'), 'Wikivoyage duplicate merged into OSM name');
  assert.equal(byName('Raniji ki Baori').open, '09:00');
  assert.deepEqual(byName('84 Pillared Cenotaph').closed, [1]);
  assert.equal(byName('84 Pillared Cenotaph').photo, '', 'wrong-town Wikipedia photo rejected');
  assert.equal(byName('Garh Palace').approx, true);
  assert.equal(byName('Sukh Mahal').photo, 'https://upload.wikimedia.org/sukh.jpg');
  assert.ok(t.places.some(p => p.kind === 'meal' && p.name === 'Rainbow Cafe'));
  assert.ok(t.places.every(p => p.why || p.kind === 'meal'), 'every place carries a reason');
  assert.equal(new Set(t.places.map(p => p.id)).size, t.places.length, 'ids unique');
  assert.equal(t.town.airports[0].iata, 'JAI', 'bigger airport ranks above the nearer small one'); assert.equal(t.town.stations[0].code, 'BUDI');
  assert.ok(byName('Chauth Mata Temple').src.includes('Wikipedia'), 'Wikipedia nearby article added');
  assert.ok(byName('Chauth Mata Temple').cat.includes('spiritual'));
  assert.ok(!t.places.some(p => /railway station|Teej|^Bundi$/.test(p.name)), 'non-sights filtered out');
  assert.ok(fort.src.includes('Wikipedia'));
  const tiger = byName('Ramgarh Vishdhari Tiger Reserve');
  assert.ok(tiger && tiger.kind === 'safari' && tiger.permit, 'far reserve from Wikidata becomes a safari');
  const n = calls.length; await buildTown(bundi); assert.equal(calls.length, n, 'second build comes from cache');
});

test('a live destination plans a full trip without overlaps', async () => {
  const pack = await buildDest([bundi]);
  const trip = { start: { date: '2027-02-21', time: '09:00', town: 'bundi' }, end: { date: '2027-02-23', time: '20:00', town: 'bundi' }, towns: ['bundi'], events: [] };
  trip.nights = suggestRoute(pack, trip, prof).nights;
  const plan = buildPlan(pack, trip, prof);
  const placed = plan.days.flatMap(d => d.items).filter(x => x.place);
  assert.ok(placed.length >= 5, `only ${placed.length} placed`);
  assert.ok(placed.some(x => x.place.name === 'Taragarh Fort'));
  for (const d of plan.days) {
    const st = d.items.filter(x => x.place).sort((a, b) => a.s - b.s);
    for (let i = 1; i < st.length; i++) assert.ok(st[i].s >= st[i - 1].e, `overlap ${st[i - 1].title} / ${st[i].title}`);
    st.forEach(x => assert.ok(x.why.length, 'reason'));
  }
  const cen = placed.find(x => x.place.name === '84 Pillared Cenotaph');
  if (cen) assert.notEqual(new Date(cen.place && plan.days.find(d => d.items.includes(cen)).date + 'T12:00').getDay(), 1, 'not on its closed Monday');
});

test('stays come back with bands and distances', async () => {
  const s = await buildStays(bundi);
  assert.equal(s.length, 2);
  assert.equal(s.find(x => x.name === 'Bundi Vilas').band, 'upper');
  assert.ok(s.every(x => x.dist >= 0));
});

test('connectors follow the user order and switches, and add partner IDs', () => {
  S.saveSettings({ order: { stays: ['booking', 'agoda'] }, off: { 'stays.airbnb': true }, ids: { agoda: '12345' }, keys: {} });
  const list = C.list('stays', 'link').map(p => p.id);
  assert.equal(list[0], 'booking'); assert.ok(!list.includes('airbnb'));
  const agoda = C.PROVIDERS.stays.find(p => p.id === 'agoda').url({ city: 'Bundi', inD: '2027-02-21', outD: '2027-02-23', rooms: 1, adults: 2 });
  assert.ok(agoda.includes('cid=12345'));
  const sky = C.PROVIDERS.flights[0].url({ from: 'BOM', to: 'JAI', dep: '2027-02-19', ret: '', adults: 2, cabin: 'economy' });
  assert.ok(sky.includes('/bom/jai/270219/'), sky);
  S.saveSettings({ keys: { claude: 'secret-key' } });
  assert.ok(!S.exportAll().includes('secret-key'), 'backups never include keys');
});

test('mode comparison prefers sensible options and explains each', () => {
  const c = { n: 2, hf: { airports: [{ iata: 'BOM', km: 20 }], stations: [{ code: 'MMCT' }] }, ht: { airports: [{ iata: 'JAI', km: 150 }], stations: [{ code: 'BUDI' }] } };
  const rows = modes(700, c);
  assert.ok(rows.some(r => r.mode.startsWith('Fly')) && rows.some(r => r.mode.includes('train')));
  assert.ok(rows.every(r => r.why.length && r.hrs > 0 && r.cost > 0));
});

test('trips made with the retired packs migrate to live destinations', () => {
  const t = migrate({ packId: 'hadoti', towns: ['swm', 'bundi'], nights: ['swm', 'bundi'], start: { town: 'swm' }, end: { town: 'kota' }, events: [{ town: 'bundi' }], pins: { x: '2027-01-01' } });
  assert.equal(t.packId, undefined);
  assert.deepEqual(t.towns, ['sawai-madhopur', 'bundi']);
  assert.equal(t.end.town, 'kota');
  assert.ok(t.dests.some(d => d.name === 'Kota'));
});

test('fixes from the live browser test (21 Dec 2026)', async () => {
  // Spelling variants of one monument are one place.
  assert.ok(same('Vijay Stambh', 'Vijaya Stambha'));
  // Two different palaces that share only "Mahal" are not merged.
  assert.ok(!same('Aina Mahal', 'Prag Mahal'));
  // Places with no telling name are read from their description, and churches by any name are spiritual.
  assert.ok(classify('Zanana Enclosure', {}, [], '', 'A walled area of the Vijayanagara empire with a royal pavilion').cat.includes('heritage'));
  assert.ok(classify('Estrela Basilica').cat.includes('spiritual'));
  assert.ok(classify('Matanga Hill').cat.includes('nature'));

  // Weather for a town you leave and come back to: each day gets its own row, once.
  const { tripWeather } = await import('../js/weather.js');
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ daily: { time: ['2026-01-20', '2026-01-21', '2026-01-22', '2026-01-23', '2026-01-24'], temperature_2m_max: [30, 31, 32, 33, 34], temperature_2m_min: [10, 11, 12, 13, 14], precipitation_sum: [0, 0, 0, 0, 0] } }) });
  try {
    const w = await tripWeather(['2027-01-20', '2027-01-21', '2027-01-22', '2027-01-24'].map(date => ({ date, town: 'Hampi', lat: 15.3, lng: 76.4 })));
    assert.deepEqual(w.rows.map(r => [r.date, r.max]), [['2027-01-20', 30], ['2027-01-21', 31], ['2027-01-22', 32], ['2027-01-24', 34]]);
  } finally { globalThis.fetch = real; }
});

test('plans: no sights before sunrise except sunrise spots, one food pick a day', () => {
  const t = { start: { date: '2027-01-20', time: '10:00', town: 'bundi' }, end: { date: '2027-01-23', time: '18:00', town: 'bundi' }, towns: ['bundi'], nights: ['bundi', 'bundi', 'bundi'], events: [], travellers: 2, pace: 'medium' };
  const pack = { towns: [{ id: 'bundi', name: 'Bundi', lat: 25.44, lng: 75.64 }], legs: [], loop: ['bundi'], sun: { rise: Array(12).fill('07:06'), set: Array(12).fill('17:40') },
    places: [
      { id: 'a', town: 'bundi', name: 'Old Temple', cat: ['spiritual'], dur: 1, prio: 3, open: '06:00', close: '20:00', best: 'morning' },
      { id: 'b', town: 'bundi', name: 'Sunrise Hill', cat: ['nature'], dur: 1, prio: 2, best: 'sunrise', open: '05:00', close: '19:00' },
      { id: 'c', town: 'bundi', name: 'Cafe One', cat: ['food'], kind: 'meal', dur: 1, prio: 1, open: '12:00', close: '22:30', best: 'evening' },
      { id: 'd', town: 'bundi', name: 'Cafe Two', cat: ['food'], kind: 'meal', dur: 1, prio: 1, open: '12:00', close: '22:30', best: 'evening' }
    ] };
  const plan = buildPlan(pack, t, prof);
  for (const d of plan.days) {
    for (const x of d.items.filter(x => x.place && x.place.best !== 'sunrise')) assert.ok(x.s >= 7 * 60 + 6, `${x.title} starts before sunrise`);
    assert.ok(d.items.filter(x => x.kind === 'meal' && x.place).length <= 1, 'two dinners in one day');
  }
});

test('new connectors build working links', () => {
  const by = (cat, id) => C.PROVIDERS[cat].find(p => p.id === id);
  assert.equal(by('flights', 'kayak').url({ from: 'BOM', to: 'JAI', dep: '2027-02-19', ret: '2027-02-24', adults: 2 }), 'https://www.kayak.co.in/flights/BOM-JAI/2027-02-19/2027-02-24/2adults?sort=bestflight_a');
  assert.ok(by('stays', 'expedia').url({ city: 'Bundi', inD: '2027-02-21', outD: '2027-02-23', adults: 2, rooms: 1 }).includes('destination=Bundi&startDate=2027-02-21&endDate=2027-02-23'));
  assert.ok(by('cabs', 'uber').url({ lat: 25.4419, lng: 75.6378, name: 'Taragarh Fort' }).includes('dropoff[latitude]=25.441900'));
  assert.ok(by('weather', 'windy').url({ lat: 25.44, lng: 75.64, name: 'Bundi' }).endsWith('?25.440,75.640,10'));
  assert.ok(C.CAT_LABEL.cabs && C.CAT_LABEL.weather);
});

test('reader: leave words and travel mode around the date', async () => {
  const { parseTripPrompt } = await import('../js/agent.js');
  const a = parseTripPrompt('mumbai to ranthambore 4 days, leaving 12 feb by train', '2026-12-23');
  assert.equal(a.outDate, '2027-02-12'); assert.equal(a.outMode, 'train');
  const b = parseTripPrompt('mumbai to bundi, 4 days by train from 12 feb', '2026-12-23');
  assert.equal(b.outDate, ''); assert.equal(b.outMode, 'train'); assert.equal(b.start, '2027-02-12');
  const c = parseTripPrompt('delhi to jaipur by overnight train on 12 feb, 3 days', '2026-12-23');
  assert.equal(c.outDate, '2027-02-12'); assert.equal(c.start, '2027-02-13');
});

test('reader: friends in text speak, bikes and road trips, budget said once', async () => {
  const { parseTripPrompt } = await import('../js/agent.js');
  const a = parseTripPrompt('spiti valley 7 days from delhi in june on bikes, 3 frnds, budget', '2026-12-23');
  assert.equal(a.travellers, 3); assert.equal(a.outMode, 'bike'); assert.equal(a.retMode, 'bike'); assert.equal(a.budget, 'low');
  const b = parseTripPrompt('road trip from bangalore to coorg this weekend', '2026-12-23');
  assert.equal(b.outMode, 'car'); assert.equal(b.start, '2026-12-26');
  const c = parseTripPrompt('mumbai to ranthambore 4 days, leaving 12 feb by train', '2026-12-23');
  assert.equal(c.retMode, '');
});

test('a Wikipedia article that says it is in another state is not a sight here', async () => {
  const b = await import('../js/live/build.js');
  assert.equal(b.elsewhere('Agasthyavanam Biological Park is a protected area in the Western Ghats in Kerala State, India.', 'Rajasthan, India'), true);
  assert.equal(b.elsewhere('Chittorgarh Fort was captured by Alauddin Khalji, the Sultan of Delhi, in 1303.', 'Rajasthan, India'), false);
  assert.equal(b.elsewhere('The temple lies in Madhya Pradesh and Rajasthan border region.', 'Rajasthan, India'), false);
  assert.equal(b.elsewhere('Fort Kochi is a region in the city of Kochi in Kerala, India.', 'Kerala, India'), false);
  assert.equal(b.wpIsSight('Diocese of Udaipur', 'Roman Catholic diocese in Rajasthan', 'Udaipur'), false);
});

test('a town named after its fort keeps the fort, and a sanctuary is not a jeep safari', async () => {
  const b = await import('../js/live/build.js');
  assert.equal(b.wpIsSight('Kumbhalgarh', 'Fort at Rajsamand District of Rajasthan', 'Kumbhalgarh'), true);
  assert.equal(b.wpIsSight('Udaipur', 'City in Rajasthan, India', 'Udaipur'), false);
  assert.equal(b.wpIsSight('Hampi', 'Village and temple town in Karnataka, India', 'Hampi'), false);
  assert.equal(b.classify('Kumbhalgarh Wildlife Sanctuary').kind, null);
  assert.equal(b.classify('Ranthambore National Park').kind, 'safari');
});

test('stops on the way: a well-known fort near the road on a long drive', async () => {
  const b = await import('../js/live/build.js');
  const A = { id: 'jaipur', name: 'Jaipur', lat: 26.91, lng: 75.79, region: 'Rajasthan, India' }, B = { id: 'ajmer', name: 'Ajmer', lat: 26.45, lng: 74.64, region: 'Rajasthan, India' };
  const line = Array.from({ length: 60 }, (_, i) => [+(A.lat + (B.lat - A.lat) * i / 59).toFixed(5), +(A.lng + (B.lng - A.lng) * i / 59).toFixed(5)]);
  const real = globalThis.fetch;
  globalThis.fetch = async u => {
    u = String(u);
    const ok = body => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
    if (u.includes('list=geosearch')) return ok({ query: { geosearch: [{ title: 'Roopangarh Fort', lat: 26.70, lon: 75.215 }, { title: 'Kishangarh railway station', lat: 26.6, lon: 74.9 }, { title: 'Far Fort', lat: 27.2, lon: 75.2 }] } });
    if (u.includes('description')) return ok({ query: { pages: [{ title: 'Roopangarh Fort', description: 'Fort in Rajasthan, India', length: 17000, thumbnail: { source: 'https://upload.wikimedia.org/r.jpg' } }, { title: 'Kishangarh railway station', description: 'Railway station in Rajasthan', length: 9000 }, { title: 'Far Fort', description: 'Fort in Rajasthan, India', length: 30000 }] } });
    if (u.includes('extracts')) return ok({ query: { pages: [{ title: 'Roopangarh Fort', extract: 'Roopangarh Fort is a 17th century fort in Rajasthan.' }, { title: 'Far Fort', extract: 'A fort.' }] } });
    return { ok: false, status: 404, json: async () => ({}) };
  };
  try {
    const got = await b.wayStops(A, B, line, 135);
    assert.equal(got.length, 1, JSON.stringify(got.map(x => x.name)));
    const f = got[0];
    assert.equal(f.name, 'Roopangarh Fort'); assert.equal(f.onRoute, 'jaipur~ajmer'); assert.equal(f.town, 'jaipur'); assert.equal(f.prio, 3);
    assert.ok(f.detour >= 2 && f.detour <= 8, `detour ${f.detour}`);
    assert.match(f.why, /off the Jaipur to Ajmer road/); assert.match(f.why, /assumed/);
    assert.deepEqual(await b.wayStops(A, B, line, 80), [], 'short drives get no stops');
  } finally { globalThis.fetch = real; }
});
