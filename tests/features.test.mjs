// Run with: node --test tests/features.test.mjs  (no network: pure helpers only)
// Trip map legs, restaurant filters, pasted itineraries and the Claude function's guards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installMocks } from './fixtures/live-mocks.mjs';

installMocks();
const G = await import('../js/tripgeo.js');
const F = await import('../js/live/food.js');
const C = await import('../js/custom.js');
const K = await import('../netlify/lib/claude-core.mjs');

const fort = { lat: 25.4417, lng: 75.6376 }, baori = { lat: 25.4402, lng: 75.6423 }, falls = { lat: 25.3507, lng: 75.6029 };

test('legs: walk, auto, cab and long trips, with reasons', () => {
  const w = G.legInfo(fort, baori);
  assert.equal(w.mode, 'Walk'); assert.equal(w.cost, 0); assert.ok(w.min >= 3 && w.min < 15);
  const c = G.legInfo(fort, falls);
  assert.equal(c.short, 'Cab'); assert.ok(c.cost >= 150); assert.ok(c.why.length);
  const a = G.legInfo(fort, { lat: 25.465, lng: 75.66 });
  assert.equal(a.short, 'Auto'); assert.ok(a.cost >= 40);
  assert.equal(G.legInfo(fort, falls, { india: false }).cost, null);
  assert.equal(G.legInfo(fort, { lat: 19.07, lng: 72.88 }).short, 'Long');
  assert.equal(G.legInfo(fort, falls, { drive: { km: 120, hrs: 2.5 } }).min, 150);
});

test('restaurants picked in Eat become lunch or dinner in the plan', () => {
  const plan = { days: [{ date: '2027-01-10', items: [{ s: 600, e: 700, kind: 'place', place: { id: 'p1' } }, { s: 780, e: 825, kind: 'meal', title: 'Lunch' }] }] };
  const trip = { eats: [{ id: 'osm:n/1', name: 'Krishna', lat: 25.44, lng: 75.64, date: '2027-01-10', meal: 'lunch' }, { id: 'osm:n/2', name: 'Rooftop', lat: 25.44, lng: 75.64, date: '2027-01-10', meal: 'dinner', cuisine: ['indian'] }] };
  G.applyEats(plan, trip);
  const it = plan.days[0].items;
  assert.equal(it[1].title, 'Lunch at Krishna'); assert.ok(it[1].place.eat);
  assert.equal(it[2].title, 'Dinner at Rooftop'); assert.equal(it[2].s, 1200);
  assert.equal(it.length, 3);
});

test('restaurants: OSM tags, filters by diet, distance, open now and rating', () => {
  const r1 = F.fromOsm({ osm: 'node/1', lat: 25.4405, lng: 75.642, tags: { name: 'Krishna Pure Veg', amenity: 'restaurant', cuisine: 'indian;regional', opening_hours: 'Mo-Su 10:00-22:00' } });
  const r2 = F.fromOsm({ osm: 'node/2', lat: 25.47, lng: 75.66, tags: { name: 'Meat Corner', amenity: 'fast_food', 'diet:vegetarian': 'no', opening_hours: 'Mo-Su 18:00-23:00' } });
  const r3 = F.fromOsm({ osm: 'node/3', lat: 25.442, lng: 75.638, tags: { name: 'Cafe Lake', amenity: 'cafe', 'diet:vegetarian': 'yes', 'diet:jain': 'yes' } });
  assert.equal(r1.veg, 'only'); assert.deepEqual(r1.cuisine, ['indian', 'regional']); assert.equal(r2.veg, 'no'); assert.equal(r3.veg, 'yes'); assert.ok(r3.jain);
  const stops = [{ ...baori, name: 'Raniji ki Baori' }];
  const noonIST = new Date('2027-01-10T06:30:00Z');
  const near = F.filterFood([r1, r2, r3], { km: 1 }, stops, noonIST);
  assert.deepEqual(near.map(x => x.name), ['Krishna Pure Veg', 'Cafe Lake']);
  assert.equal(near[0].near, 'Raniji ki Baori');
  assert.deepEqual(F.filterFood([r1, r2, r3], { veg: 'only' }, stops, noonIST).map(x => x.name), ['Krishna Pure Veg']);
  assert.deepEqual(F.filterFood([r1, r2, r3], { veg: 'yes' }, stops, noonIST).map(x => x.name), ['Krishna Pure Veg', 'Cafe Lake']);
  assert.deepEqual(F.filterFood([r1, r2, r3], { open: true }, stops, noonIST).map(x => x.name), ['Krishna Pure Veg']);
  const g = { ...r1, id: 'g:1', src: 'Google', rating: 4.5, cuisine: [], veg: '' };
  const merged = F.merge([g], [r1, r3]);
  assert.equal(merged.length, 2); assert.equal(merged[0].veg, 'only'); assert.equal(merged[0].rating, 4.5);
  assert.deepEqual(F.filterFood(merged, { rating: 4 }, stops).map(x => x.name), ['Krishna Pure Veg']);
});

test('pasted itinerary: days, towns, times, meals and travel legs', () => {
  const p = C.parseItinerary(`Day 1 (24 Dec) Jaipur: Amber Fort 9am, Jal Mahal, lunch at LMB, Hawa Mahal 4pm, Chokhi Dhani dinner
Day 2 - Drive to Pushkar. Brahma Temple, Pushkar Lake sunset
Day 3: Udaipur - City Palace, boat ride on Lake Pichola, Bagore ki Haveli 7pm`, '2026-12-24');
  assert.equal(p.days.length, 3);
  assert.deepEqual(p.days.map(d => d.town), ['Jaipur', 'Pushkar', 'Udaipur']);
  assert.deepEqual(p.days.map(d => d.date), ['2026-12-24', '2026-12-25', '2026-12-26']);
  assert.deepEqual(p.days[0].stops.map(s => s.name), ['Amber Fort', 'Jal Mahal', 'LMB', 'Hawa Mahal', 'Chokhi Dhani']);
  assert.equal(p.days[0].stops[0].time, 540); assert.equal(p.days[0].stops[2].kind, 'meal');
  assert.deepEqual(p.days[1].stops.map(s => [s.name, s.note]), [['Brahma Temple', ''], ['Pushkar Lake', 'sunset']]);
  assert.equal(p.days[2].stops[2].time, 19 * 60);
  const g = C.parseItinerary('Goa\nFort Aguada, Calangute beach, dinner at Thalassa 8 pm\n\nOld Goa churches; Panjim walk', '2027-01-10');
  assert.equal(g.days.length, 2); assert.equal(g.days[0].town, 'Goa'); assert.equal(g.days[1].town, 'Goa');
  assert.equal(g.days[0].stops[2].name, 'Thalassa'); assert.equal(g.days[0].stops[2].time, 20 * 60);
  assert.equal(C.parseTime('12 am'), 0); assert.equal(C.parseTime('19:45'), 1185); assert.equal(C.parseTime('Hall 3'), null);
  assert.equal(C.parseDate('Dec 24', '2026-12-01'), '2026-12-24'); assert.equal(C.parseDate('3 Jan', '2026-12-20'), '2027-01-03');
});

test('pasted itinerary: estimated times and edits on the map', () => {
  const t = C.fillTimes([{ ...fort, kind: 'place', time: 540 }, { ...baori, kind: 'place', time: null }, { ...falls, kind: 'meal', time: null, name: 'dinner place' }]);
  assert.equal(t[0].at, 540); assert.ok(t[1].at > 540 + 90 && t[1].est); assert.equal(t[2].at, 1200);
  const trip = C.newCustomTrip('', { days: [{ town: 'Bundi', date: '2027-01-10', stops: [{ name: 'A', kind: 'place' }, { name: 'B', kind: 'place' }] }, { town: 'Kota', date: '2027-01-11', stops: [] }] }, 'x1');
  assert.equal(trip.title, 'Bundi, Kota trip'); assert.equal(trip.start.date, '2027-01-10');
  const [a, b] = trip.custom.days[0].stops;
  C.shiftStop(trip, 0, b.id, -1); assert.deepEqual(trip.custom.days[0].stops.map(s => s.name), ['B', 'A']);
  C.moveStop(trip, 0, a.id, 1); assert.equal(trip.custom.days[1].stops[0].name, 'A');
  C.removeStop(trip, 0, b.id); assert.equal(trip.custom.days[0].stops.length, 0);
  C.addStop(trip, 1, { name: 'Lunch spot', kind: 'meal', time: 780 }); assert.equal(trip.custom.days[1].stops.length, 2);
});

test('Claude function: only fixed tasks, capped input, ids checked, no dashes', () => {
  const r = K.TASKS.refine.build({ dest: 'Bundi', profile: { pace: 'zoom', interests: ['heritage'] }, places: [{ id: 'a', name: 'Fort' }, { id: 'b', name: 'Baori' }] });
  assert.match(r.text, /pace medium/);
  const out = K.TASKS.refine.clean({ places: [{ id: 'a', dur: 20, best: 'none', gem: true, skip: false, tip: 'Go early — monkeys' }, { id: 'zz', dur: 1, best: 'morning', gem: false, skip: false, tip: '' }], tips: ['a', 'b', 'c', 'd', 'e'] }, r.known);
  assert.equal(out.places.length, 1); assert.equal(out.places[0].dur, 8); assert.equal(out.places[0].best, null); assert.equal(out.places[0].tip, 'Go early, monkeys'); assert.equal(out.tips.length, 4);
  assert.throws(() => K.TASKS.ask.build({ question: '' }), K.BadInput);
  const a = K.TASKS.ask.build({ question: 'Less walking please', days: [{ date: '2027-01-10', town: 'Bundi', items: [{ id: 'a', name: 'Fort', time: '09:00' }] }], options: [{ id: 'b', name: 'Baori' }] });
  assert.match(a.text, /<question>Less walking please<\/question>/);
  const ac = K.TASKS.ask.clean({ answer: 'Skip the fort.', remove: ['a', 'x'], add: [{ id: 'b', date: '2027-01-10' }, { id: 'b', date: '2030-01-01' }, { id: 'a', date: '2027-01-10' }], pace: 'light' }, a.known);
  assert.deepEqual(ac.remove, ['a']); assert.deepEqual(ac.add, [{ id: 'b', date: '2027-01-10' }]); assert.equal(ac.pace, 'light');
  const p = K.TASKS.parse.clean({ title: 'Trip', days: [{ town: 'Jaipur', date: 'soon', stops: [{ name: 'Amber Fort', time: '09:30', kind: 'place', note: '' }, { name: 'X', time: '25:00', kind: 'odd', note: '' }] }] }, {});
  assert.equal(p.days[0].date, null); assert.equal(p.days[0].stops[0].time, 570); assert.equal(p.days[0].stops.length, 1);
  assert.ok(Object.values(K.TASKS).every(t => t.schema.additionalProperties === false && t.maxTokens <= 4000));
});

test('Claude function: spend guards and allowed pages', () => {
  let now = Date.parse('2027-01-10T10:00:00Z');
  const lim = new K.Limiter({ perIpHour: 2, perDay: 3, now: () => now });
  assert.equal(lim.take('a'), null); assert.equal(lim.take('a'), null);
  assert.match(lim.take('a'), /this device/);
  assert.equal(lim.take('b'), null); assert.match(lim.take('c'), /allowance for today/);
  now += 864e5; assert.equal(lim.take('c'), null);
  assert.ok(K.originOk('https://raahi-sai7.netlify.app'));
  assert.ok(K.originOk('https://deploy-preview-1--raahi-sai7.netlify.app'));
  assert.ok(!K.originOk('https://evil.example')); assert.ok(!K.originOk('')); assert.ok(!K.originOk('https://raahi-sai7.netlify.app.evil.com'));
  assert.equal(K.usd('claude-haiku-5-5', 4000, 2000), 0.0014);
});

test('pasted places match the names found on the map', async () => {
  const { nameScore } = await import('../js/live/findstops.js');
  assert.equal(nameScore('Hawa Mahal', 'Hawa Mahal'), 1);
  assert.ok(nameScore('Jal Mahal', 'Jal Mahal Restaurant') > 0.8);
  assert.ok(nameScore('Lake Pichola', 'Pichola Lake') >= 0.6);
  assert.equal(nameScore('LMB', 'Laxmi Mishthan Bhandar'), 0.75);
  assert.ok(nameScore('City Palace', 'Palace Hotel') < 0.6);
  const p = C.parseItinerary('Day 1 Jaipur: Amber Fort 9am, Chokhi Dhani dinner', '2027-01-10');
  assert.equal(p.days[0].stops[1].note, 'dinner');
  assert.equal(C.fillTimes(p.days[0].stops.map((s, i) => ({ ...s, lat: 26.98 + i * 0.1, lng: 75.85 })))[1].at, 1200);
});

test('each leg links to directions in the right mode and to a ride app', () => {
  const a = { ...fort, name: 'Fort' }, b = { ...falls, name: 'Bhimlat Falls' };
  const cab = G.legLinks(a, b, G.legInfo(a, b));
  assert.match(cab.directions, /travelmode=driving/); assert.match(cab.uber, /dropoff\[nickname\]=Bhimlat%20Falls/);
  const walk = G.legLinks(a, baori, G.legInfo(a, baori));
  assert.match(walk.directions, /travelmode=walking/); assert.equal(walk.uber, undefined);
});

test('Claude function: a site-wide daily cap in requests and dollars', async () => {
  let now = Date.parse('2027-01-10T10:00:00Z');
  const b = new K.DayBudget({ store: K.memoryStore(), perDay: 3, usdPerDay: 0.005, now: () => now });
  assert.equal(await b.take(), null); await b.spend(0.002);
  assert.equal(await b.take(), null); await b.spend(0.004);
  assert.match(await b.take(), /allowance for today/);
  now += 864e5;
  assert.equal(await b.take(), null);
  const c = new K.DayBudget({ store: K.memoryStore(), perDay: 2, usdPerDay: 5, now: () => now });
  await c.take(); await c.take(); assert.match(await c.take(), /allowance/);
});

const I = await import('../js/ics.js');
const P = await import('../js/pack.js');
const CN = await import('../js/connectors.js');

test('calendar file: one timed event per stop, stays left out, text escaped', () => {
  const ics = I.tripIcs('Raj, trip', [{ date: '2027-01-20', stops: [{ name: 'Your stay', kind: 'stay', at: null }, { name: 'Amber Fort, Jaipur', at: 540, lat: 26.98, lng: 75.85 }, { name: 'Lunch', at: 780, kind: 'meal', lat: 26.9, lng: 75.8 }] }], new Date('2026-12-21T00:00:00Z'));
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.match(ics, /DTSTART:20270120T090000\r\n/); assert.match(ics, /SUMMARY:Amber Fort\\, Jaipur/);
  assert.match(ics, /DTSTART:20270120T130000\r\nDTEND:20270120T140000/);
  assert.ok(ics.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75));
});

test('packing list follows weather and places', () => {
  const l = P.packList({ days: [{ max: 24, min: 6, rain: 60, rainMode: 'pct', stops: ['Birla Mandir', 'Ranthambore safari'] }], prof: { diet: 'jain' } });
  const all = l.groups.flatMap(g => g.items.map(i => i.item)).join(' | ');
  assert.match(all, /jacket/i); assert.match(all, /umbrella/i); assert.match(all, /Scarf/); assert.match(all, /Neutral/); assert.match(all, /dry snacks/);
  const hot = P.packList({ days: [{ max: 38, min: 26, stops: ['Beach'] }] });
  assert.doesNotMatch(hot.groups.flatMap(g => g.items.map(i => i.item)).join(' '), /jacket/i);
});

test('Claude packing task checks its input and cleans dashes', () => {
  assert.throws(() => K.TASKS.pack.build({ days: [] }), /No days/);
  const b = K.TASKS.pack.build({ days: [{ date: '2027-01-20', town: 'Jaipur', max: 24, min: 8, stops: ['Amber Fort'] }], profile: { pace: 'light' } });
  assert.match(b.text, /Amber Fort/);
  const out = K.TASKS.pack.clean({ groups: [{ name: 'Clothes', items: [{ item: 'Fleece \u2014 light', why: 'Cold mornings' }, { item: '', why: 'x' }] }], tip: 'Layers' });
  assert.equal(out.groups[0].items.length, 1); assert.doesNotMatch(out.groups[0].items[0].item, /\u2014/);
});

test('bus and ride connectors build working links', () => {
  const rb = CN.PROVIDERS.trains.find(p => p.id === 'redbus');
  assert.equal(rb.url({ from: 'Jaipur Junction', to: 'Udaipur City' }), 'https://www.redbus.in/bus-tickets/jaipur-to-udaipur');
  const ix = CN.PROVIDERS.flights.find(p => p.id === 'ixigo');
  assert.match(ix.url({ from: 'BOM', to: 'JAI', dep: '2027-01-20', adults: 2 }), /from=BOM&to=JAI&date=20012027&adults=2/);
  const a = { lat: 25.44, lng: 75.64, name: 'Fort' }, b = { lat: 25.3, lng: 75.6, name: 'Falls' };
  assert.match(G.legLinks(a, b, G.legInfo(a, b)).ola, /drop_name=Falls/);
  assert.equal(G.legLinks(a, b, G.legInfo(a, b), { india: false }).ola, undefined);
});

test('shortest order keeps timed stops and meals in place and cuts distance', () => {
  const mk = (name, lat, lng, extra = {}) => ({ id: name, name, lat, lng, time: null, kind: 'place', ...extra });
  const trip = { custom: { days: [{ stops: [mk('Hotel', 26.90, 75.80), mk('Far', 26.99, 75.85), mk('Near', 26.91, 75.80), mk('Mid', 26.95, 75.82), mk('Lunch', 26.92, 75.81, { kind: 'meal' }), mk('Late', 26.80, 75.70), mk('Next', 26.89, 75.79)] }] } };
  const r = C.bestOrder(trip, 0);
  const names = trip.custom.days[0].stops.map(s => s.name);
  assert.deepEqual(names.slice(0, 4), ['Hotel', 'Near', 'Mid', 'Far']);
  assert.equal(names[4], 'Lunch'); assert.ok(r.after < r.before);
});

test('Claude on a pasted itinerary only adds to real days and drops real stops', () => {
  const b = K.TASKS.mapask.build({ question: 'Is day 1 too packed?', days: [{ town: 'Jaipur', stops: [{ id: 'a1', name: 'Amber Fort' }] }, { town: 'Udaipur', stops: [] }] });
  const out = K.TASKS.mapask.clean({ answer: 'Fine \u2014 mostly', add: [{ day: 2, name: 'Sajjangarh', why: 'Sunset' }, { day: 5, name: 'Nowhere', why: 'x' }], remove: ['a1', 'zz'] }, b.known);
  assert.deepEqual(out.add.map(a => a.day), [2]); assert.deepEqual(out.remove, ['a1']); assert.doesNotMatch(out.answer, /\u2014/);
});

test('trip budget adds stays, food, rides and tickets', async () => {
  const B = await import('../js/budget.js');
  const days = [{ stops: [{ kind: 'place' }, { kind: 'meal', eat: true }], legs: [{ cost: 100 }] }, { stops: [{ kind: 'place' }], legs: [{ cost: 50 }] }];
  const r = B.tripBudget({ days, travellers: 3, band: 'mid' });
  assert.equal(r.nights, 1); assert.equal(r.rooms, 2);
  assert.equal(r.total, 2 * 4500 + 2 * 3 * 1200 + 150 + 2 * 3 * 150);
});

test('Best for you puts a pure veg place first for a vegetarian, and a closed one last', () => {
  const rows = [
    { id: 'a', name: 'Meat house', lat: 26.92, lng: 75.82, cuisine: ['indian'], veg: 'no', kind: 'Restaurant', hours: null },
    { id: 'b', name: 'Shudh thali', lat: 26.921, lng: 75.821, cuisine: ['thali'], veg: 'only', kind: 'Restaurant', hours: null },
    { id: 'c', name: 'Cafe', lat: 26.9201, lng: 75.8201, cuisine: [], veg: '', kind: 'Cafe', hours: null }
  ];
  const out = F.filterFood(rows, { sort: 'best', diet: 'vegetarian', km: 5 }, [{ lat: 26.92, lng: 75.82, name: 'Stop' }]);
  assert.equal(out[0].id, 'b');
  assert.ok(F.foodScore({ veg: 'only', km: 0.2, open: false }, 'vegetarian') < F.foodScore({ veg: 'only', km: 0.2, open: true }, 'vegetarian'));
});

test('essentials: nearest ATM, pharmacy and hospital per kind, unnamed ones labelled', async () => {
  const E = await import('../js/essentials.js');
  const stops = [{ name: 'Fort', ...fort }];
  const els = [
    { lat: fort.lat + 0.001, lng: fort.lng, tags: { amenity: 'atm', operator: 'SBI' } },
    { lat: fort.lat + 0.0011, lng: fort.lng, tags: { amenity: 'atm' } },
    { lat: fort.lat + 0.01, lng: fort.lng, tags: { amenity: 'pharmacy', name: 'Jan Aushadhi' } },
    { lat: fort.lat + 0.005, lng: fort.lng, tags: { amenity: 'hospital', name: 'District Hospital', emergency: 'yes' } },
    { lat: fort.lat + 0.2, lng: fort.lng, tags: { amenity: 'fuel', name: 'Too far' } },
    { lat: fort.lat, lng: fort.lng, tags: { amenity: 'bench' } }
  ];
  const n = E.nearestEssentials(els, stops);
  assert.equal(n.atm.length, 1, 'two ATMs a few metres apart count once');
  assert.equal(n.atm[0].name, 'SBI');
  assert.equal(n.pharmacy[0].near, 'Fort');
  assert.ok(n.hospital[0].emergency);
  assert.equal(n.fuel, undefined);
});

test('food: stray one-word map entries rank below real restaurants', () => {
  const base = { kind: 'Cafe', cuisine: [], km: 0.3 };
  assert.ok(F.foodScore({ ...base, name: 'chai' }) < F.foodScore({ ...base, name: 'Sahu Ki Chai' }));
  assert.ok(F.foodScore({ ...base, name: 'Кафе' }) < F.foodScore({ ...base, name: 'Noir Cafe' }));
});

test('day check: late for a fixed time, fort after sunset, golden hour, missing lunch', () => {
  const stops = [
    { name: 'Amber Fort', kind: 'place', at: 540, est: false },
    { name: 'Hawa Mahal', kind: 'place', at: 600, est: false },
    { name: 'Nahargarh Fort', kind: 'place', at: 990, est: true },
    { name: 'Taragarh Fort', kind: 'place', at: 1140, est: true }
  ];
  const legs = [{ min: 30 }, { min: 20 }, { min: 40 }];
  const out = C.dayCheck(stops, legs, { sunset: 1058 });
  const t = out.map(x => x.text).join(' | ');
  assert.match(t, /reach Hawa Mahal around 11:00, 60 min after the 10:00/);
  assert.match(t, /Taragarh Fort is at 19:00, after sunset/);
  assert.match(t, /Nahargarh Fort catches the golden hour/);
  assert.match(t, /No lunch stop/);
  assert.equal(C.dayCheck([{ name: 'Lake', kind: 'place', at: 600 }], []).length, 0);
});

test('connectors: town to town links for drive, trains and buses', async () => {
  const X = await import('../js/connectors.js');
  const h = X.hopLinks('Jaipur', 'Pushkar');
  assert.match(h.bus, /redbus\.in\/bus-tickets\/jaipur-to-pushkar$/);
  assert.match(h.road, /origin=Jaipur&destination=Pushkar/);
  assert.match(h.trains, /trains%20from%20Jaipur%20to%20Pushkar/);
  assert.match(X.hopLinks('Lisbon', 'Porto', false).bus, /rome2rio/);
});

test('day check: crowd and opening hour tips', () => {
  const out = C.dayCheck([{ name: 'Amber Fort', kind: 'place', at: 720, est: true }, { name: 'Johari Bazaar', kind: 'place', at: 1000, est: true }, { name: 'Sadar Bazaar', kind: 'place', at: 540, est: false }].sort((a, b) => a.at - b.at), []);
  const t = out.map(x => x.text).join(' | ');
  assert.match(t, /Amber Fort at 12:00 meets the midday crowds/);
  assert.match(t, /Sadar Bazaar open around 11/);
});

test('air quality labels', async () => {
  const W = await import('../js/weather.js');
  assert.equal(W.aqiLabel(40).level, 'good');
  assert.match(W.aqiLabel(180).text, /mask/);
  assert.match(W.aqiLabel(320).text, /N95/);
  assert.equal(W.aqiLabel(null), null);
});

test('paste: dates, weekdays, arrows and time words without Claude', () => {
  const a = C.parseItinerary('21 Dec - Jaipur: Amber fort, city palace; lunch at Rawat kachori\n22 Dec drive to Ranthambore, safari 2pm, stay at Nahargarh resort', '2027-01-20');
  assert.deepEqual(a.days.map(d => [d.town, d.date]), [['Jaipur', '2026-12-21'], ['Ranthambore', '2026-12-22']]);
  assert.equal(a.days[1].stops[0].name, 'Ranthambore safari');
  assert.equal(a.days[1].stops[0].time, 840);
  const b = C.parseItinerary('Rajasthan with family\nJan 20 Bundi\n- Taragarh fort 8am\n- dinner: Bundi Vilas\nJan 21 Chittorgarh day trip\n- Chittorgarh Fort, Vijay Stambh', '2026-12-21');
  assert.deepEqual(b.days.map(d => d.town), ['Bundi', 'Chittorgarh']);
  assert.equal(b.days[0].date, '2027-01-20');
  assert.ok(b.days[0].stops.some(s => s.name === 'Bundi Vilas' && s.kind === 'meal'));
  const c = C.parseItinerary('Day 1 Mumbai -> Goa flight 7am. Check in Taj Fort Aguada. Evening Baga beach, dinner Thalassa 8:30pm', '2027-01-20');
  assert.equal(c.days[0].town, 'Goa');
  assert.deepEqual(c.days[0].stops.map(s => s.name), ['Taj Fort Aguada', 'Baga beach', 'Thalassa']);
  const d = C.parseItinerary('Monday: Hampi. Virupaksha temple at sunrise, Vittala temple, Matanga hill sunset', '2027-01-18');
  assert.equal(d.days[0].town, 'Hampi');
  assert.deepEqual(d.days[0].stops.map(s => s.name), ['Virupaksha temple', 'Vittala temple', 'Matanga hill']);
});

test('day check: a free afternoon is not a long day; a packed one is', () => {
  const easy = C.dayCheck([{ name: 'Taragarh fort', kind: 'place', at: 480 }, { name: 'Raniji ki Baori', kind: 'place', at: 580, est: true }, { name: 'Bundi Vilas', kind: 'meal', at: 1200, est: true, note: 'dinner' }], [{ min: 10 }, { min: 17 }]);
  assert.ok(!easy.some(x => /full day/.test(x.text)));
  const packed = Array.from({ length: 8 }, (_, i) => ({ name: `Sight ${i}`, kind: 'place', at: 480 + i * 100, est: true }));
  assert.ok(C.dayCheck(packed, packed.slice(1).map(() => ({ min: 10 }))).some(x => /full day/.test(x.text)));
});

test('sights you might miss: well known nearby sights not already planned', async () => {
  const Mi = await import('../js/missed.js');
  const stops = [{ name: 'Taragarh fort', ...fort }, { name: 'Raniji ki Baori', ...baori }];
  const rows = [
    { title: 'Taragarh Fort, Bundi', desc: 'Fort in Rajasthan', length: 9000, lat: fort.lat, lng: fort.lng },
    { title: 'Sukh Mahal', desc: 'Palace in Bundi', length: 6000, lat: fort.lat - 0.01, lng: fort.lng, photo: 'x' },
    { title: 'Nawal Sagar', desc: 'Lake in Bundi', length: 2000, lat: fort.lat, lng: fort.lng + 0.005 },
    { title: 'Bundi railway station', desc: 'Railway station in Rajasthan', length: 5000, lat: fort.lat, lng: fort.lng },
    { title: 'Bundi', desc: 'City in Rajasthan, India', length: 30000, lat: fort.lat, lng: fort.lng },
    { title: 'Far Fort', desc: 'Fort', length: 9000, lat: fort.lat + 0.5, lng: fort.lng }
  ];
  const out = Mi.missedSights(rows, stops).map(r => r.title);
  assert.deepEqual(out, ['Sukh Mahal', 'Nawal Sagar']);
});

test('adding a sight puts it next to the closest stop and before dinner', () => {
  const trip = { custom: { days: [{ stops: [
    { id: 'a', name: 'Fort', kind: 'place', lat: fort.lat, lng: fort.lng, time: 480 },
    { id: 'b', name: 'Falls', kind: 'place', lat: falls.lat, lng: falls.lng, time: null },
    { id: 'c', name: 'Dinner', kind: 'meal', note: 'dinner', lat: baori.lat, lng: baori.lng, time: null }
  ] }] } };
  C.addStop(trip, 0, { name: 'Near fort', lat: fort.lat + 0.001, lng: fort.lng });
  assert.deepEqual(trip.custom.days[0].stops.map(s => s.name), ['Fort', 'Near fort', 'Falls', 'Dinner']);
  C.addStop(trip, 0, { name: 'Near baori', lat: baori.lat + 0.0005, lng: baori.lng });
  assert.deepEqual(trip.custom.days[0].stops.map(s => s.name), ['Fort', 'Near fort', 'Falls', 'Near baori', 'Dinner']);
});

test('day check: rain, heat and cold from the forecast', () => {
  const stops = [{ name: 'Amber Fort', kind: 'place', at: 480 }, { name: 'Jal Mahal', kind: 'place', at: 660, est: true }];
  const t = C.dayCheck(stops, [{ min: 20 }], { wx: { rainPct: 80, max: 41, min: 4 } }).map(x => x.text).join(' | ');
  assert.match(t, /Rain is likely \(80%\)\. Keep an indoor plan for Amber Fort/);
  assert.match(t, /A hot day \(41°\)/);
  assert.match(t, /A cold start \(4°\)/);
  assert.equal(C.dayCheck(stops, [{ min: 20 }], { wx: { rainPct: 10, max: 25, min: 12 } }).filter(x => /Rain|hot|cold/.test(x.text)).length, 0);
});

test('calendar file to itinerary text, then to days', () => {
  const ics = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20270120T080000\r\nSUMMARY:Fort walk\r\nLOCATION:Taragarh Fort\\, Bundi\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;TZID=Asia/Kolkata:20270120T200000\r\nSUMMARY:Dinner at Bundi Vilas\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20270121\r\nSUMMARY:Chittorgarh Fort\r\nEND:VEVENT\r\nEND:VCALENDAR';
  const t = C.icsToText(ics);
  assert.equal(t, '2027-01-20: Taragarh Fort 08:00, Dinner at Bundi Vilas 20:00\n2027-01-21: Chittorgarh Fort');
  const p = C.parseItinerary(t, '2027-01-20');
  assert.equal(p.days.length, 2);
  assert.equal(p.days[0].date, '2027-01-20');
  assert.deepEqual(p.days[0].stops.map(s => [s.name, s.time, s.kind]), [['Taragarh Fort', 480, 'place'], ['Bundi Vilas', 1200, 'meal']]);
});

test('calendar file carries your own note on a stop', async () => {
  const { tripIcs } = await import('../js/ics.js');
  const ics = tripIcs('T', [{ date: '2027-01-20', stops: [{ name: 'Taragarh fort', at: 540, kind: 'place', lat: 25.45, lng: 75.63, mine: 'Guide Ramesh at gate' }] }], new Date(Date.UTC(2026, 11, 21)));
  assert.match(ics.replace(/\r\n /g, ''), /DESCRIPTION:Guide Ramesh at gate\\nMap:/);
});

test('rain or heat offers indoor sights only', async () => {
  const { missedSights } = await import('../js/missed.js');
  const { dayCheck } = await import('../js/custom.js');
  const stops = [{ name: 'Taragarh fort', lat: 25.45, lng: 75.63, at: 600, kind: 'place' }, { name: 'Sukh Mahal lake walk', lat: 25.446, lng: 75.64, at: 720, kind: 'place' }];
  const rows = [
    { title: 'Bundi Palace', desc: 'palace in Rajasthan', lat: 25.449, lng: 75.637, length: 9000 },
    { title: 'Nawal Sagar', desc: 'lake in Bundi', lat: 25.447, lng: 75.638, length: 9000 },
    { title: 'Bundi Museum', desc: 'museum', lat: 25.44, lng: 75.64, length: 3000 }];
  const all = missedSights(rows, stops).map(r => r.title);
  const ind = missedSights(rows, stops, { indoor: true }).map(r => r.title);
  assert.ok(all.includes('Nawal Sagar'));
  assert.deepEqual(ind.sort(), ['Bundi Museum', 'Bundi Palace']);
  const items = dayCheck(stops, [], { wx: { rainPct: 80, max: 25, min: 12 } });
  assert.ok(items.some(x => x.indoor));
});

test('Claude is off unless the owner and the device both switch it on', async () => {
  const env = o => k => o[k];
  assert.equal(K.siteSwitchOn(env({ ANTHROPIC_API_KEY: 'gateway-placeholder' })), false, 'a key alone, such as one Netlify injects, is not enough');
  assert.equal(K.siteSwitchOn(env({ RAAHI_CLAUDE: 'on' })), true);
  assert.equal(K.siteSwitchOn(env({ RAAHI_CLAUDE: ' ON ' })), true);
  assert.equal(K.siteSwitchOn(env({ RAAHI_CLAUDE: 'off' })), false);
  const ai = await import('../js/live/ai.js');
  const St = await import('../js/store.js');
  const s = St.settings(); delete s.ai; St.saveSettings(s);
  assert.equal(ai.aiWanted(), false, 'off by default on a device');
  assert.equal(await ai.aiOn(), false);
  await assert.rejects(() => ai.claude('ask', {}), /off on this device/);
  ai.setAiWanted(true); assert.equal(ai.aiWanted(), true);
  ai.setAiWanted(false); assert.equal(ai.aiWanted(), false);
});

test('booking urgency: permits first, tours ahead, shows a day ahead, the rest on the day', async () => {
  const { bookingNeed, bookingPlan } = await import('../js/booking.js');
  const now = '2026-12-22';
  const r = bookingNeed({ id: 'r', name: 'Ranthambore National Park', kind: 'safari', permit: true, cat: ['wildlife'] }, '2027-02-20', now);
  assert.equal(r.level, 'open'); assert.equal(r.by, now, 'January to March sales opened on 1 November, so book now');
  assert.ok(r.url.includes('forestrajasthan.com'));
  const r2 = bookingNeed({ id: 'r', name: 'Ranthambore National Park', kind: 'safari', permit: true }, '2027-11-10', now);
  assert.equal(r2.by, '2027-08-01'); assert.ok(r2.opensLater);
  assert.equal(bookingNeed({ name: 'Hot air balloon ride', cat: ['adventure'] }, '2027-02-20', now).level, 'week');
  assert.equal(bookingNeed({ name: 'Chittorgarh light and sound show', cat: ['heritage'] }, '2027-02-22', now).by, '2027-02-21');
  assert.equal(bookingNeed({ name: 'Chauth Mata Temple', cat: ['spiritual'] }, '2027-02-21', now).level, 'free');
  assert.equal(bookingNeed({ name: 'Taragarh Fort', cat: ['heritage'], tip: 'Entry: Rs 100' }, '2027-02-21', now).level, 'gate');
  assert.equal(bookingNeed({ name: 'Rooftop cafe', kind: 'meal', rating: 4.6, reviews: 1200 }, '2027-02-21', now).level, 'day');
  const plan = { days: [
    { date: '2027-02-20', items: [{ place: { id: 'a', name: 'Ranthambore National Park', kind: 'safari', permit: true } }, { place: { id: 'b', name: 'Ganesh Temple', cat: ['spiritual'] } }] },
    { date: '2027-02-21', items: [{ place: { id: 'a', name: 'Ranthambore National Park', kind: 'safari', permit: true } }] }
  ] };
  const bp = bookingPlan(plan, now);
  assert.equal(bp.ahead.length, 1); assert.deepEqual(bp.ahead[0].dates, ['2027-02-20', '2027-02-21'], 'two drives, one booking row');
  assert.equal(bp.onDay.length, 1);
});

test('road routes split into one piece per leg and are cached', async () => {
  const R = await import('../js/live/route.js');
  const stops = [{ lat: 25.40, lng: 75.60 }, { lat: 25.45, lng: 75.65 }, { lat: 25.50, lng: 75.60 }];
  const line = [[25.40, 75.60], [25.42, 75.62], [25.45, 75.65], [25.47, 75.63], [25.50, 75.60]];
  const segs = R.splitLine(line, stops);
  assert.equal(segs.length, 2);
  assert.deepEqual(segs[0].at(-1), [25.45, 75.65]); assert.deepEqual(segs[1][0], [25.45, 75.65]);
  assert.ok(Math.abs(R.bearing([25, 75], [26, 75]) - 0) < 1, 'north is 0 degrees');
  assert.ok(Math.abs(R.bearing([25, 75], [25, 76]) - 90) < 1, 'east is 90 degrees');
  let calls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async u => { calls++; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ code: 'Ok', routes: [{ geometry: { coordinates: line.map(([a, b]) => [b, a]) }, legs: [{ distance: 8400, duration: 900 }, { distance: 7100, duration: 840 }] }] }) }; };
  const r = await R.roadRoute(stops);
  assert.equal(r.length, 2); assert.equal(r[0].km, 8.4); assert.equal(r[1].min, 14);
  await R.roadRoute(stops); assert.equal(calls, 1, 'second call served from the device cache');
  globalThis.fetch = realFetch;
  const G2 = await import('../js/tripgeo.js');
  assert.equal(G2.legInfo({ lat: 25.40, lng: 75.60 }, { lat: 25.45, lng: 75.65 }, { india: true, roadKm: 8.4 }).km, 8.4, 'road distance replaces the straight-line guess');
});

test('a short hop walks the footpath when the car road loops far round', async () => {
  const R = await import('../js/live/route.js');
  const realFetch = globalThis.fetch;
  let asked = '';
  globalThis.fetch = async u => { asked = String(u); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ code: 'Ok', routes: [{ distance: 1640, geometry: { coordinates: [[75.64, 25.45], [75.645, 25.448], [75.65, 25.44]] } }] }) }; };
  const f = await R.footRoute({ lat: 25.45, lng: 75.64 }, { lat: 25.44, lng: 75.65 });
  globalThis.fetch = realFetch;
  assert.match(asked, /routed-foot\/route\/v1\/foot\//);
  assert.equal(f.km, 1.6); assert.equal(f.min, 21); assert.equal(f.line.length, 3);
});

test('cravings in plain words become diet, dishes, cuisine and mood', async () => {
  const C = await import('../js/crave.js');
  const a = C.parseCrave('spicy laal maas with a lake view');
  assert.equal(a.diet, 'nonveg'); assert.ok(a.dishes.includes('laal maas')); assert.ok(a.vibes.includes('view')); assert.ok(a.vibes.includes('spicy'));
  assert.equal(C.parseCrave('rooftop non-veg please').diet, 'nonveg', 'non-veg is not read as veg');
  assert.equal(C.parseCrave('no meat, eggs fine').diet, 'eggetarian');
  assert.equal(C.parseCrave('jain food no onion garlic').diet, 'jain');
  assert.deepEqual(C.parseCrave('Italian or Mexican, romantic').themes.sort(), ['italian', 'mexican']);
  assert.equal(C.craveQuery(C.parseCrave('cheap rooftop beer and momos'), 'Bundi'), 'rooftop cheap momos drinks bar near Bundi');
  const w = C.parseCrave('rooftop non veg with a view');
  assert.ok(C.craveScore({ name: 'Rooftop Lake View Restaurant', cuisine: ['north indian', 'chicken'], kind: 'Restaurant', veg: '' }, w).s > 3);
  assert.ok(C.craveScore({ name: 'Shree Bhojnalaya', cuisine: ['vegetarian'], kind: 'Restaurant', veg: 'only' }, w).s < 0, 'pure veg kitchens drop for a non-veg craving');
});

test('a craving reorders the live restaurant list', async () => {
  const F = await import('../js/live/food.js');
  const C = await import('../js/crave.js');
  const rows = [
    { id: 'a', name: 'Shree Thali', lat: 25.44, lng: 75.64, kind: 'Restaurant', cuisine: ['vegetarian', 'indian'], veg: 'only', hours: null },
    { id: 'b', name: 'Haveli Rooftop', lat: 25.441, lng: 75.641, kind: 'Restaurant', cuisine: ['rajasthani', 'chicken'], veg: '', hours: null, outdoor: true }
  ];
  const want = C.parseCrave('laal maas on a rooftop');
  const out = F.filterFood(rows, { sort: 'best', diet: want.diet, want }, [{ lat: 25.44, lng: 75.64, name: 'Fort' }]);
  assert.equal(out[0].id, 'b'); assert.ok(out[0].fitWhy.includes('rooftop'));
});

test('phrases follow the state or country of each leg, and the diet', async () => {
  const P = await import('../js/phrases.js');
  const raj = P.langForRegion('Bundi, Rajasthan, India');
  assert.equal(raj.code, 'hi'); assert.match(raj.note, /Khamma ghani/);
  assert.equal(P.langForRegion('Tamil Nadu, India').code, 'ta');
  assert.equal(P.langFor({ state: 'Kyoto', country: 'Japan' }).code, 'ja');
  assert.ok(P.langFor({ country: 'United Kingdom' }).english);
  const veg = P.phraseList(P.langFor({ state: 'Rajasthan', country: 'India' }), 'jain');
  assert.ok(veg.some(x => x.k === 'veg') && veg.some(x => x.k === 'jain'));
  assert.ok(!P.phraseList(P.langFor({ state: 'Rajasthan', country: 'India' }), 'any').some(x => x.k === 'veg'));
  assert.match(P.hearIt(raj, 'Thank you'), /translate\.google\.com\/\?sl=en&tl=hi&text=Thank%20you/);
  assert.equal(P.sosFor('India')[0][0], '112'); assert.equal(P.sosFor('Thailand')[2][0], '1155');
});

test('budget amounts also show in a second currency at a live rate', async () => {
  const fx = await import('../js/fx.js');
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ result: 'success', rates: { INR: 1, USD: 0.012, EUR: 0.011, THB: 0.41 } }) });
  globalThis.dispatchEvent ||= () => true;
  await fx.loadRates(true);
  globalThis.fetch = realFetch;
  fx.setShown('USD');
  assert.equal(fx.money(1000), '₹1,000 (US$12)');
  assert.equal(fx.money(150), '₹150 (US$1.8)');
  assert.equal(Math.round(fx.convert(100, 'THB', 'INR')), 244);
  assert.equal(fx.currencyOf('Bangkok, Thailand'), 'THB');
  fx.setShown('INR');
  assert.equal(fx.money(1000), '₹1,000');
});

test('a pasted confirmation becomes a booking with its PNR, flight or stay dates', async () => {
  const R = await import('../js/resv.js');
  const t = R.parseConfirmation('IRCTC E-Ticket\nPNR No. : 2456789012\nTrain No./Name: 12955/MMCT JP SUPERFAST\nDate of Journey: 19-Feb-2027\nFrom: MUMBAI CENTRAL (MMCT) To: SAWAI MADHOPUR (SWM)\nDeparture* 17:40 19-Feb-2027');
  assert.equal(t.kind, 'train'); assert.equal(t.pnr, '2456789012'); assert.equal(t.train, '12955'); assert.equal(t.date, '2027-02-19'); assert.equal(t.time, '17:40');
  const f = R.parseConfirmation('Your IndiGo booking is confirmed. PNR: K7XQ2M\n6E 2135 Delhi to Jaipur on 20 Feb 2027, departs 06:05');
  assert.equal(f.kind, 'flight'); assert.equal(f.flight, '6E 2135'); assert.equal(f.ref, 'K7XQ2M'); assert.equal(f.date, '2027-02-20');
  const h = R.parseConfirmation('Booking confirmation\nHaveli Braj Bhushanjee\nCheck-in: Mon, 22 Feb 2027 (from 12:00)\nCheck-out: Wed, 24 Feb 2027\nBooking ID: 4512398877');
  assert.equal(h.kind, 'stay'); assert.equal(h.title, 'Haveli Braj Bhushanjee'); assert.equal(h.checkin, '2027-02-22'); assert.equal(h.checkout, '2027-02-24');
  assert.deepEqual(R.datesIn('on 3/4/2027 and March 9, 2027'), ['2027-04-03', '2027-03-09']);
});

test('travel footprint counts trips, days, places and distance', async () => {
  const { travelStats } = await import('../js/stats.js');
  const st = travelStats([
    { start: { date: '2027-02-20' }, end: { date: '2027-02-24' }, dests: [{ name: 'Bundi', region: 'Rajasthan, India', lat: 25.44, lng: 75.64 }, { name: 'Chittorgarh', region: 'Rajasthan, India', lat: 24.89, lng: 74.63 }] },
    { custom: { india: true, days: [{ town: 'Hampi', stops: [{ lat: 15.33, lng: 76.46 }] }] } }
  ]);
  assert.equal(st.trips, 2); assert.equal(st.days, 6); assert.deepEqual(st.states, ['Rajasthan']); assert.deepEqual(st.countries, ['India']);
  assert.ok(st.towns.includes('Hampi')); assert.ok(st.km > 100 && st.km < 140);
});

test('every connector builds an https link', async () => {
  const C = await import('../js/connectors.js');
  const arg = { from: 'DEL', to: 'JAI', dep: '2027-02-20', ret: '', adults: 2, city: 'Bundi', inD: '2027-02-20', outD: '2027-02-22', rooms: 1, query: 'Bundi', lat: 25.44, lng: 75.64, name: 'Bundi', town: 'Bundi', country: 'India', train: '12955', pnr: '2456789012', flight: '6E 2135' };
  let n = 0;
  for (const list of Object.values(C.PROVIDERS)) for (const p of list) if (p.url) { assert.match(p.url(arg), /^https:\/\/[^\s]+$/, p.id); n++; }
  assert.ok(n >= 45, `${n} link connectors`);
});

test('the travel agent reads a whole trip from one sentence and asks only for what is missing', async () => {
  const A = await import('../js/agent.js');
  const p = A.parseTripPrompt('From Mumbai to Rajasthan for 5 days in February, mid budget, 2 of us, must see Ranthambore, Bundi and Chittorgarh', '2026-12-23');
  assert.equal(p.home, 'Mumbai'); assert.equal(p.dest, 'Rajasthan'); assert.deepEqual(p.places, ['Ranthambore', 'Bundi', 'Chittorgarh']);
  assert.equal(p.days, 5); assert.equal(p.month, 2); assert.equal(A.budgetBand(p), 'mid'); assert.equal(p.travellers, 2);
  assert.deepEqual(A.missing({ ...p, budget: A.budgetBand(p) }), ['start']);
  const g = A.parseTripPrompt('I live in Pune and want to go to Goa this weekend with friends, cheap', '2026-12-23');
  assert.equal(g.home, 'Pune'); assert.equal(g.dest, 'Goa'); assert.equal(g.start, '2026-12-26'); assert.equal(g.end, '2026-12-27'); assert.equal(g.budget, 'low');
  const j = A.parseTripPrompt('Japan 8 days in April, budget 2 lakh for 2, must visit Tokyo, Kyoto, Osaka', '2026-12-23');
  assert.equal(j.dest, 'Japan'); assert.equal(j.amount, 200000); assert.equal(j.travellers, 2); assert.equal(A.budgetBand(j), 'high');
  const u = A.parseTripPrompt('Udaipur 20 to 24 Feb, honeymoon, high budget', '2026-12-23');
  assert.equal(u.dest, 'Udaipur'); assert.equal(u.start, '2027-02-20'); assert.equal(u.end, '2027-02-24'); assert.equal(u.days, 5);
  const l = A.parseTripPrompt('Want to see Ladakh in June for 10 days from Chandigarh', '2026-12-23');
  assert.deepEqual(l.places, ['Ladakh']); assert.equal(l.home, 'Chandigarh'); assert.equal(l.month, 6);
  assert.equal(A.startInMonth(2, '2026-12-23'), '2027-02-05');
});

test('travel reels give up their links and place names', async () => {
  const R = await import('../js/reels.js');
  const cap = 'Sunset 📍 Sajjangarh Monsoon Palace, Udaipur\nBest cafe in Bundi!\n#udaipurdiaries #rajasthantourism #travel #reelsinstagram https://www.instagram.com/reel/C9xYz12AbcD/?igsh=abc';
  assert.deepEqual(R.reelLinks(cap), ['https://www.instagram.com/reel/C9xYz12AbcD/']);
  const names = R.placeCandidates(cap).map(x => x.name);
  assert.deepEqual(names, ['Sajjangarh Monsoon Palace, Udaipur', 'Bundi', 'Udaipur', 'Rajasthan']);
  assert.ok(R.sameName('Udaipur', 'Udaipur City')); assert.ok(!R.sameName('Travel', 'Udaipur'));
});

test('every ride gets a public transport link except a walk', async () => {
  const G = await import('../js/tripgeo.js');
  const a = { lat: 25.44, lng: 75.64, name: 'Fort' }, b = { lat: 25.45, lng: 75.66, name: 'Lake' };
  assert.match(G.legLinks(a, b, { short: 'Auto' }).transit, /travelmode=transit/);
  assert.equal(G.legLinks(a, b, { short: 'Walk' }).transit, undefined);
});

test('a long story-like trip message is read without AI', async () => {
  const A = await import('../js/agent.js');
  const msg = 'rajasthan trip - feb 19 evening train from mumbai to sawai maddhopur, we will visit ranthambore for saturday afternoon safari then sunday morning safari, both in canters....then visit bundi to just explore it.... then chittorgarh... then we have to attend friend wedding by tuesday evening 5pm...then leave bundi to mumbai by wednesday night 9pm train';
  const p = A.parseTripPrompt(msg, '2026-12-23');
  assert.equal(p.home, 'Mumbai'); assert.equal(p.dest, 'Rajasthan');
  assert.deepEqual(p.places, ['Sawai Maddhopur', 'Ranthambore', 'Bundi', 'Chittorgarh']);
  assert.equal(p.outDate, '2027-02-19'); assert.equal(p.outMode, 'train');
  assert.equal(p.start, '2027-02-20'); assert.equal(p.end, '2027-02-24'); assert.equal(p.days, 5);
  assert.equal(p.retFrom, 'Bundi'); assert.equal(p.retTime, '21:00'); assert.equal(p.retMode, 'train');
  assert.deepEqual(p.events.map(e => [e.title, e.place, e.date, e.start]), [['Afternoon safari', 'Ranthambore', '2027-02-20', '14:30'], ['Morning safari', 'Ranthambore', '2027-02-21', '06:30'], ['Wedding', 'Bundi', '2027-02-23', '17:00']]);
  assert.ok(p.events[0].note.includes('assumed'));
  assert.deepEqual(A.missing({ ...p }), ['budget', 'who']);
});

test('chat AI: providers, requests, answers and cleaning', async () => {
  const C = await import('../netlify/lib/chat-core.mjs');
  const env = o => k => o[k];
  assert.deepEqual(C.providers(env({})), []);
  assert.deepEqual(C.providers(env({ GEMINI_API_KEY: 'g', GOOGLE_GEMINI_BASE_URL: 'https://gw.netlify/' })).map(p => [p.id, p.free, p.base]), [['gateway', false, 'https://gw.netlify']]);
  assert.deepEqual(C.providers(env({ GEMINI_API_KEY: 'g', GOOGLE_GEMINI_BASE_URL: 'https://gw', RAAHI_AI_GATEWAY: 'off' })), []);
  assert.deepEqual(C.providers(env({ GROQ_API_KEY: 'q', RAAHI_GEMINI_KEY: 'k', GEMINI_API_KEY: 'g', GOOGLE_GEMINI_BASE_URL: 'https://gw' })).map(p => p.id), ['groq', 'gemini', 'gateway']);
  assert.deepEqual(C.providers(env({ GROQ_API_KEY: 'q', RAAHI_AI: 'off' })), []);
  assert.deepEqual(C.datesIn('leave feb 19 and back 24th Feb', '2026-12-23'), ['2027-02-19', '2027-02-24']);
  assert.match(C.calendarHint('2026-12-23', {}, 'feb 19 evening'), /^2027-02-19 Fri, 2027-02-20 Sat/);
  const [groq, gem] = C.providers(env({ GROQ_API_KEY: 'q', RAAHI_GEMINI_KEY: 'k' }));
  const input = { messages: [{ role: 'user', content: 'Goa trip' }, { role: 'assistant', content: 'From where?' }, { role: 'user', content: 'Pune, feb 19' }], trip: { dest: 'Goa' }, today: '2026-12-23' };
  const r1 = C.request(groq, input);
  assert.equal(r1.url, 'https://api.groq.com/openai/v1/chat/completions'); assert.equal(r1.headers.authorization, 'Bearer q');
  assert.equal(r1.body.messages[0].role, 'system'); assert.match(r1.body.messages.at(-1).content, /Current trip: \{"dest":"Goa"\}/);
  assert.match(r1.body.messages.at(-1).content, /2027-02-19 Fri/);
  const r2 = C.request(gem, input);
  assert.match(r2.url, /\/v1beta\/models\/gemini-flash-lite-latest:generateContent$/); assert.equal(r2.headers['x-goog-api-key'], 'k');
  assert.deepEqual(r2.body.contents.map(c => c.role), ['user', 'model', 'user']);
  assert.throws(() => C.request(groq, { ...input, messages: [{ role: 'assistant', content: 'hi' }] }), /traveller/);
  assert.equal(C.readAnswer(gem, { candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }).text, '{"a":1}');
  assert.deepEqual(C.parseJson('```json\n{"x":2}\n```'), { x: 2 });
  const c = C.clean({ reply: 'Lovely \u2014 a safari trip', ask: 'home', question: 'Where from?', options: ['Mumbai'], ready: false,
    trip: { home: 'Mumbai', places: [{ name: 'Ranthambore', search: 'Sawai Madhopur, Rajasthan' }, 'Bundi', { name: 'bundi' }], start: '2027-02-20', end: '2027-02-19', outMode: 'Train', travellers: '2', budget: 'posh',
      events: [{ title: 'Safari', place: 'Ranthambore', date: '2027-02-20', start: '14:30', end: '18:00' }, { title: 'No date', start: '10:00' }] } });
  assert.equal(c.reply, 'Lovely, a safari trip');
  assert.deepEqual(c.trip.places.map(p => p.name), ['Ranthambore', 'Bundi']);
  assert.equal(c.trip.end, ''); assert.equal(c.trip.outMode, 'train'); assert.equal(c.trip.travellers, 2); assert.equal(c.trip.budget, '');
  assert.equal(c.trip.events.length, 1); assert.equal(c.trip.events[0].endDate, '2027-02-20');
  assert.ok(!/[\u2013\u2014]/.test(C.systemPrompt('2026-12-23').replace('\u2013 or \u2014', '')));
});

test('nights follow fixed plans: sleep near the park before a morning safari', async () => {
  const fs = await import('node:fs');
  const E = await import('../js/engine.js');
  const pack = JSON.parse(fs.readFileSync(new URL('./fixtures/hadoti.json', import.meta.url)));
  const prof = { name: 'T', pace: 'medium', weights: { heritage: .7, nature: .6, wildlife: .5 }, visited: [], feedback: {} };
  const t = { start: { date: '2027-02-20', time: '09:00', town: 'swm' }, end: { date: '2027-02-24', time: '21:00', town: 'bundi' }, towns: ['swm', 'bundi', 'cor'],
    events: [{ title: 'Wedding', town: 'bundi', startDate: '2027-02-23', startTime: '17:00', endDate: '2027-02-24', endTime: '12:00', prepHrs: 2 }],
    nightAt: { '2027-02-20': 'swm' }, nightWhy: { '2027-02-20': 'Morning safari starts at 06:30 the next morning' } };
  const r = E.suggestRoute(pack, t, prof);
  assert.deepEqual(r.nights, ['swm', 'bundi', 'cor', 'bundi']);
  t.events.push({ title: 'Morning safari', town: 'swm', startDate: '2027-02-21', startTime: '06:30', endDate: '2027-02-21', endTime: '10:00', prepHrs: 0.5, note: 'Time assumed' });
  t.nights = E.suggestRoute(pack, t, prof).nights;
  const plan = E.buildPlan(pack, t, prof);
  const saf = plan.days[1].items.find(x => x.kind === 'event' && /Morning safari/.test(x.title));
  assert.ok(saf && saf.why.includes('Time assumed'));
  // Short of nights: a town that already has its night is not dropped for lack of one.
  const t2 = { ...t, start: { ...t.start, date: '2027-02-21' }, nightAt: { '2027-02-21': 'swm' } };
  const n2 = E.suggestRoute(pack, t2, prof).nights;
  assert.deepEqual(n2, ['swm', 'cor', 'bundi']);
});

test('AI tasks: inputs checked, answers cleaned, grounding only on request', async () => {
  const T = await import('../netlify/lib/ai-tasks.mjs');
  assert.throws(() => T.TASKS.places.build({}), /Missing town/);
  const b = T.TASKS.places.build({ town: 'Jageshwar', region: 'Uttarakhand, India', lat: 29.637, lng: 79.855, have: ['Jageshwar Temple'] });
  assert.match(b.text, /Jageshwar, Uttarakhand/); assert.match(b.key, /^jageshwar\|29\.64,79\.86$/);
  const c = T.TASKS.places.clean({ sights: [{ name: 'Dandeshwar Temple', kind: 'Temple', lat: 29.63, lng: 79.84, hours: '6:00-19:00', dur: 1, best: 'morning', why: 'Older \u2014 and quieter' }, { name: 'No coords', lat: 0, lng: 0 }, { kind: 'temple' }], eat: [{ name: 'Dhaba', veg: true, price: 'cheap' }], stay: [{ name: 'KMVN Tourist Rest House', kind: 'government rest house', price: 'low' }], tips: ['Carry cash'] });
  assert.equal(c.sights.length, 2); assert.equal(c.sights[0].kind, 'temple'); assert.equal(c.sights[0].hours, '6:00-19:00');
  assert.equal(c.sights[0].why, 'Older, and quieter'); assert.equal(c.sights[1].lat, null);
  assert.equal(c.eat[0].price, 'mid'); assert.equal(c.stay[0].name, 'KMVN Tourist Rest House');
  const r = T.TASKS.resolve.clean({ places: [{ name: 'Jageshwar Dham', lat: 29.637, lng: 79.855, region: 'Uttarakhand' }, { name: 'Bad' }] });
  assert.deepEqual(r.places.map(p => p.name), ['Jageshwar Dham']);
  assert.throws(() => T.TASKS.brief.build({ trip: {} }), /destinations/);
  const br = T.TASKS.brief.build({ trip: { dests: [{ name: 'Bangkok', region: 'Thailand' }], diet: 'vegetarian', travellers: 1, solo: true, budget: 'low' } });
  assert.match(br.text, /Diet: vegetarian/); assert.match(br.text, /solo/);
  const p = { kind: 'gemini', base: 'https://g', key: 'k', model: 'm' };
  const g = T.taskRequest(p, 'places', 'x', { ground: true });
  assert.deepEqual(g.body.tools, [{ google_search: {} }]); assert.equal(g.body.generationConfig.responseMimeType, undefined);
  const n = T.taskRequest(p, 'places', 'x');
  assert.equal(n.body.tools, undefined); assert.equal(n.body.generationConfig.responseMimeType, 'application/json');
});

test('static map fits every pin and numbers them', async () => {
  const { staticMap } = await import('../js/staticmap.js');
  const html = staticMap([{ lat: 25.44, lng: 75.64, n: 1 }, { lat: 25.45, lng: 75.66, n: 2 }, { lat: 25.43, lng: 75.62, n: 3 }], { w: 240, h: 160 });
  assert.match(html, /basemaps\.cartocdn\.com\/rastertiles\/voyager\/1[2-5]\//);
  const pins = [...html.matchAll(/<circle cx="(\d+)" cy="(\d+)"/g)].map(m => [+m[1], +m[2]]);
  assert.equal(pins.length, 3);
  assert.ok(pins.every(([x, y]) => x >= 10 && x <= 230 && y >= 10 && y <= 150), 'pins inside the box');
  assert.equal(staticMap([]), '');
});

test('Claude tasks run on the free AI with the same checks', async () => {
  const T = await import('../netlify/lib/ai-tasks.mjs');
  const K = await import('../netlify/lib/claude-core.mjs');
  const t = T.fromClaudeTask(K.TASKS.ask, K.SYSTEM);
  assert.match(t.system, /JSON schema/); assert.match(t.system, /"answer"/);
  assert.throws(() => t.build({ question: 'x' }), /Type a question/);
  const b = t.build({ question: 'Is day 2 too packed?', dest: 'Bundi', days: [{ date: '2027-02-21', town: 'Bundi', items: [{ id: 'bundi-fort', name: 'Taragarh Fort', time: '10:00' }] }], options: [{ id: 'bundi-lake', name: 'Jait Sagar' }] });
  const out = t.clean({ answer: 'A little \u2014 drop the fort', remove: ['bundi-fort', 'made-up'], add: [{ id: 'bundi-lake', date: '2027-02-21' }, { id: 'x', date: '2027-02-21' }], pace: 'light' }, b.known);
  assert.deepEqual(out.remove, ['bundi-fort']); assert.deepEqual(out.add, [{ id: 'bundi-lake', date: '2027-02-21' }]); assert.equal(out.pace, 'light');
  const r = T.taskRequest({ kind: 'openai', base: 'https://x/v1', key: 'k', model: 'm' }, t, b.text);
  assert.equal(r.body.messages[0].content, t.system); assert.equal(r.body.response_format.type, 'json_object');
});

test('weather advice: what to pack and how each day changes', async () => {
  const { wearAdvice } = await import('../js/wear.js');
  const plan = { days: [
    { date: '2027-02-20', items: [{ s: 870, kind: 'event', title: 'Afternoon safari', place: null }, { s: 600, place: { name: 'Bundi Palace', cat: ['heritage'] } }] },
    { date: '2027-02-21', items: [{ s: 390, place: { name: 'Ranthambore safari', cat: ['wildlife'], kind: 'safari' } }, { s: 780, place: { name: 'Taragarh Fort', cat: ['heritage', 'adventure'] } }] }] };
  const rows = [{ date: '2027-02-20', town: 'Bundi', min: 9, max: 27, rain: 10 }, { date: '2027-02-21', town: 'Sawai Madhopur', min: 8, max: 35, rain: 60 }];
  const a = wearAdvice(rows, 'forecast', plan);
  const items = a.pack.map(x => x.item).join(' | ');
  assert.match(items, /3 tops, 2 bottoms, 3 sets/); assert.match(items, /fleece/); assert.match(items, /Neutral colours/); assert.match(items, /umbrella/); assert.match(items, /Walking shoes/);
  assert.match(a.days[1].lines.join(' '), /Ranthambore safari at 06:30 in about 8°/);
  assert.match(a.days[1].lines.join(' '), /Taragarh Fort falls in the heat \(35°\)/);
  assert.match(a.days[1].lines.join(' '), /Rain likely/);
  assert.equal(wearAdvice([], 'forecast', plan).pack.length, 0);
});

test('timetables: transport task asks for real services and cleans times', async () => {
  const T = await import('../netlify/lib/ai-tasks.mjs');
  assert.throws(() => T.TASKS.transport.build({ from: 'Mumbai' }), /Missing to/);
  const b = T.TASKS.transport.build({ from: 'Mumbai', to: 'Sawai Madhopur', date: '2027-02-19', weekday: 'Friday', dir: 'out', after: '17:00' });
  assert.match(b.text, /Leave after: 17:00/); assert.match(T.TASKS.transport.system, /Never invent a train/);
  const c = T.TASKS.transport.clean({ hub: { name: 'Sawai Madhopur Jn', km: 2 }, options: [{ number: '12955', name: 'JP SF Exp', from: 'Mumbai Central', dep: '18:40', to: 'Sawai Madhopur', arr: '6:25', days: 1 }, { name: 'X', dep: 'evening', arr: '07:00' }] });
  assert.equal(c.options.length, 1); assert.equal(c.options[0].arr, '06:25'); assert.equal(c.options[0].days, 1); assert.equal(c.options[0].mode, 'train');
});

test('AI allowance: left() peeks without taking', async () => {
  const mem = new Map();
  const store = { get: async k => mem.get(k) ?? null, setJSON: async (k, v) => { mem.set(k, v); } };
  const b = new K.DayBudget({ store, perDay: 2, usdPerDay: 1, now: () => Date.parse('2026-12-23T10:00:00Z') });
  assert.equal(await b.left(), true);
  assert.equal(await b.take(), null); assert.equal(await b.left(), true);
  await b.spend(1.2); assert.equal(await b.left(), false);
  assert.ok(await b.take());
});

test('budget: a bike trip pays fuel, not a cab', async () => {
  const T = await import('../js/costs.js');
  const pack = { costs: { cabDay: 3200, suvDay: 4400, foodDay: 1100, entriesDay: 300 }, bands: { mid: [3000, 6500] }, towns: [{ id: 'kaza', name: 'Kaza', lat: 32.23, lng: 78.07 }, { id: 'kalpa', name: 'Kalpa', lat: 31.53, lng: 78.27 }], legs: [] };
  const trip = { travellers: 3, outMode: 'bike', home: { name: 'Delhi', lat: 28.61, lng: 77.21 }, start: { date: '2027-06-12', town: 'kalpa' }, end: { date: '2027-06-13', town: 'kaza' }, nights: ['kalpa'], events: [] };
  const plan = { days: [{ from: 'kalpa', to: 'kalpa', items: [] }, { from: 'kalpa', to: 'kaza', items: [] }] };
  const c = T.costLines(trip, pack, plan, { budget: 'mid' });
  assert.ok(c.lines.some(l => /Fuel for the bikes/.test(l[0])) && !c.lines.some(l => /Cab/.test(l[0])));
});

test('a transit network far from its town is dropped (an AI gave Bundi the Delhi Metro)', async () => {
  const { fillTransit } = await import('../js/live/transit.js');
  const realFetch = globalThis.fetch;
  const at = { 'Delhi Metro': [28.61, 77.21], 'Jaipur Metro': [26.91, 75.79] };
  globalThis.fetch = async u => {
    u = decodeURIComponent(String(u));
    const sys = Object.keys(at).find(k => u.includes(k));
    const id = u.match(/entity=(Q\w+)/)?.[1];
    const body = u.includes('wbsearchentities') ? { search: [{ id: sys === 'Delhi Metro' ? 'Q1' : 'Q2' }] }
      : { claims: { P625: [{ mainsnak: { datavalue: { value: { latitude: id === 'Q1' ? 28.61 : 26.91, longitude: id === 'Q1' ? 77.21 : 75.79 } } } }] } };
    return { ok: true, status: 200, json: async () => body };
  };
  const towns = [{ name: 'Bundi', lat: 25.44, lng: 75.64 }, { name: 'Jaipur', lat: 26.92, lng: 75.79 }];
  const box = { innerHTML: '' };
  await fillTransit(box, { transit: [{ city: 'Bundi', has: true, system: 'Delhi Metro' }, { city: 'Jaipur', has: true, system: 'Jaipur Metro' }] }, towns);
  globalThis.fetch = realFetch;
  assert.ok(!box.innerHTML.includes('Delhi Metro'), 'Delhi Metro dropped for Bundi');
  assert.ok(box.innerHTML.includes('Jaipur Metro'), 'Jaipur Metro kept');
});

test('a leading list of places is several stops, typed any way', async () => {
  const A = await import('../js/agent.js');
  const cases = [
    ['Bundi and Chittorgarh from Mumbai, 20 to 24 Feb, 2 people', ['Bundi', 'Chittorgarh'], 'Mumbai'],
    ['bundi, chittorgarh and udaipur for 6 days', ['Bundi', 'Chittorgarh', 'Udaipur'], ''],
    ['mount abu and kumbhalgarh 3 days', ['Mount Abu', 'Kumbhalgarh'], ''],
  ];
  for (const [q, places, home] of cases) {
    const r = A.parseTripPrompt(q, '2026-12-23');
    assert.deepEqual(r.places, places, q);
    assert.equal(r.home, home, q);
  }
  assert.deepEqual(A.parseTripPrompt('me and my wife to Goa for 4 days', '2026-12-23').places, []);
  assert.equal(A.parseTripPrompt('family and friends trip to Coorg', '2026-12-23').dest, 'Coorg');
});

test('what someone says they love becomes planner interests, and the trip leans that way', async () => {
  const A = await import('../js/agent.js');
  assert.deepEqual(A.parseTripPrompt('Coorg for the weekend from Bengaluru, coffee estates and waterfalls', '2026-12-23').interests, ['nature']);
  assert.deepEqual(A.parseTripPrompt('Rajasthan 5 days, forts, street food and a safari', '2026-12-23').interests.sort(), ['food', 'heritage', 'wildlife']);
  assert.deepEqual(A.likesOf('Kerala with kids'), []);
});

test('everyday phrasings: honeymoon in X, Hinglish days, weekday ranges, a bare month', async () => {
  const A = await import('../js/agent.js');
  const p = q => A.parseTripPrompt(q, '2026-12-24');
  assert.equal(p('Plan a honeymoon in Kerala for 6 days in March').dest, 'Kerala');
  assert.equal(p('manali kasol 5 din').days, 5);
  assert.equal(p('darjeeling gangtok 7 days dec').month, 12);
  const h = p('Hampi from Bengaluru this Friday to Sunday');
  assert.deepEqual([h.dest, h.home, h.start, h.end], ['Hampi', 'Bengaluru', '2026-12-25', '2026-12-27']);
  const c = p('Coorg next fri to mon with friends');
  assert.deepEqual([c.dest, c.start, c.end], ['Coorg', '2027-01-01', '2027-01-04']);
  assert.equal(p('udaipur sat to mon').dest, 'Udaipur');
});

test('persona phrasings: kinds of trip are not places, numbers end names, who comes along', async () => {
  const { parseTripPrompt } = await import('../js/agent.js');
  const P = s => parseTripPrompt(s, '2026-12-24');
  assert.equal(P('family trip with 2 kids to Goa 5 days in january').dest, 'Goa');
  assert.equal(P('solo trip to Hampi 3 nights').dest, 'Hampi');
  const bp = P('backpacking in Himachal for 10 days on a tight budget, Manali Kasol Tosh');
  assert.equal(bp.dest, 'Himachal'); assert.deepEqual(bp.places, ['Manali', 'Kasol', 'Tosh']);
  assert.equal(P('Leh Ladakh bike trip 8 days in June').dest, 'Leh Ladakh');
  assert.equal(P('Rishikesh rafting and yoga 4 days').dest, 'Rishikesh');
  assert.equal(P('Diwali in Jaipur with friends').dest, 'Jaipur');
  assert.deepEqual(P('road trip Jaipur to Udaipur 5 days by car with parents').places, ['Jaipur', 'Udaipur']);
  const par = P('taking my parents to Varanasi for 3 days next month, they cannot walk much');
  assert.equal(par.travellers, 3); assert.equal(par.pace, 'light');
  assert.equal(P('Kerala 6 days with wife from Bengaluru').travellers, 2);
  assert.equal(P('want to see Delhi Agra Jaipur in a week from March 3').home, '');
  assert.equal(P('junagadh 3 days from ahmedabad').dest, 'Junagadh');
  assert.equal(P('a week in Margao from Pune').dest, 'Margao');
});

test('more persona phrasings: package days, per-person budgets, couples, name lists', async () => {
  const { parseTripPrompt, budgetBand } = await import('../js/agent.js');
  const P = s => parseTripPrompt(s, '2026-12-24');
  const g = P('goa trip with 6 friends 3N4D in feb under 15k each');
  assert.equal(g.days, 4); assert.equal(g.travellers, 6); assert.equal(g.amountEach, true); assert.equal(budgetBand(g), 'mid');
  assert.deepEqual(P('want to see snow in december, 5 days, from Bangalore').places, []);
  assert.deepEqual(P('meghalaya 7 days, living root bridges, cherrapunji, shillong, dawki').places, ['Cherrapunji', 'Shillong', 'Dawki']);
  const u = P('Udaipur Mount Abu Jodhpur 6 days, we are 2 couples');
  assert.deepEqual(u.places, ['Udaipur', 'Mount Abu', 'Jodhpur']); assert.equal(u.travellers, 4);
  assert.equal(P('Leh Ladakh bike trip 8 days in June').dest, 'Leh Ladakh');
});

test('home card: the next train booking window, until booked', async () => {
  const { nextOpen } = await import('../js/booking.js');
  const t = { start: { date: '2027-02-20' }, outDate: '2027-02-19', retDate: '2027-02-24' };
  assert.equal(nextOpen(t, '2026-12-24'), 'Train tickets back open Sat 26 Dec 08:00');
  assert.equal(nextOpen(t, '2026-12-26'), 'Train tickets back open today 08:00');
  assert.equal(nextOpen({ ...t, booked: { 'train:Train back, journey Wed 24 Feb': true } }, '2026-12-24'), '');
  assert.equal(nextOpen({ ...t, retMode: 'flight' }, '2026-12-24'), '');
  assert.equal(nextOpen(t, '2026-11-01'), '', 'too early to nag');
});

test('a pasted group chat: who is coming, where most of them want, and the latest dates and budget', async () => {
  const { readGroupChat, parseTripPrompt } = await import('../js/agent.js');
  const chat = ['12/01/27, 9:14 pm - Asha: guys trip in feb?', '12/01/27, 9:15 pm - Rohan: Udaipur! been wanting to go', '12/01/27, 9:16 pm - Neel: or Goa',
    '12/01/27, 9:16 pm - Asha: udaipur and kumbhalgarh would be amazing', '12/01/27, 9:18 pm - Priya: <Media omitted>', '12/01/27, 9:19 pm - Priya: Udaipur works for me, 4 days max',
    '12/01/27, 9:20 pm - Rohan: from Pune, starting 12 feb?', '12/01/27, 9:21 pm - Neel: ok fine udaipur. budget 20k each'].join('\n');
  const g = readGroupChat(chat, '2027-01-12');
  assert.deepEqual(g.people, ['Asha', 'Rohan', 'Neel', 'Priya']);
  assert.equal(g.where, 'Udaipur');
  const p = parseTripPrompt(g.sentence, '2027-01-12');
  assert.deepEqual(p.places, ['Udaipur', 'Kumbhalgarh']); assert.equal(p.days, 4); assert.equal(p.travellers, 4);
  assert.equal(p.start, '2027-02-12'); assert.equal(p.home, 'Pune'); assert.equal(p.amount, 20000); assert.equal(p.amountEach, true);
  const ios = readGroupChat('[12/01/27, 21:14:05] Asha: Kerala in march?\n[12/01/27, 21:15:10] Rohan: yes!\n[12/01/27, 21:16:00] Neel: 5 days, 3 of us', '2027-01-12');
  assert.match(ios.sentence, /Kerala for 5 days, in March, 3 of us/);
  assert.equal(readGroupChat('udaipur 4 days from pune'), null);
  assert.equal(parseTripPrompt('Udaipur, 4 days, from Pune', '2027-01-12').dest, 'Udaipur');
});
