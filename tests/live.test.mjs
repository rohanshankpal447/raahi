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
