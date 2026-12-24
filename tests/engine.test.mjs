// Run with: node --test tests/engine.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { suggestRoute, buildPlan, legBetween } from '../js/engine.js';
import { balances, settleUp } from '../js/money.js';
import { longWeekends } from '../js/views/weekends.js';

const pack = JSON.parse(fs.readFileSync(new URL('./fixtures/hadoti.json', import.meta.url)));
const prof = { name: 'Test', pace: 'medium', earlyRiser: true, gems: true, visited: [], feedback: {},
  weights: { heritage: .7, nature: .6, wildlife: .5, food: .6, spiritual: .5, adventure: .5, shopping: .5, photography: .5, art: .5 } };
const trip = () => ({
  start: { date: '2027-02-20', time: '09:20', town: 'swm' }, end: { date: '2027-02-24', time: '22:10', town: 'kota' },
  towns: ['swm', 'bundi', 'cor'],
  events: [{ title: 'Wedding', town: 'bundi', startDate: '2027-02-23', startTime: '17:00', endDate: '2027-02-24', endTime: '19:00', prepHrs: 2 }]
});

test('route keeps the event town and covers each chosen town', () => {
  const t = trip(); const r = suggestRoute(pack, t, prof);
  assert.deepEqual(r.nights, ['swm', 'bundi', 'cor', 'bundi']);
});

test('plan has no overlapping stops, two safaris and nothing during the event', () => {
  const t = trip(); t.nights = suggestRoute(pack, t, prof).nights;
  const plan = buildPlan(pack, t, prof);
  const safaris = plan.days.flatMap(d => d.items).filter(x => x.place?.id === 'rnp-safari');
  assert.equal(safaris.length, 2);
  for (const d of plan.days) {
    const stops = d.items.filter(x => x.kind === 'place' || x.kind === 'safari').filter(x => !x.place?.onRoute).sort((a, b) => a.s - b.s);
    for (let i = 1; i < stops.length; i++) assert.ok(stops[i].s >= stops[i - 1].e, `overlap on ${d.date}: ${stops[i - 1].title} / ${stops[i].title}`);
    const ev = d.items.filter(x => x.kind === 'event');
    if (d.date === '2027-02-24') assert.ok(stops.every(x => x.s >= 19 * 60), 'stop during the wedding');
    for (const x of d.items) if (x.place) assert.ok(x.why.length > 0, 'every stop needs a reason');
    void ev;
  }
  assert.ok(plan.leftovers.every(l => l.why), 'leftovers need reasons');
});

test('pins and removals are honoured', () => {
  const t = trip(); t.nights = suggestRoute(pack, t, prof).nights;
  t.skip = ['rnp-fort']; t.pins = { 'taragarh': '2027-02-21' };
  const plan = buildPlan(pack, t, prof);
  const all = plan.days.flatMap(d => d.items.map(x => ({ ...x, date: d.date })));
  assert.ok(!all.some(x => x.place?.id === 'rnp-fort'));
  const tg = all.find(x => x.place?.id === 'taragarh');
  assert.ok(!tg || tg.date === '2027-02-21');
  assert.ok(plan.removed.some(p => p.id === 'rnp-fort'));
});

test('settle up clears every balance', () => {
  const g = { members: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], expenses: [
    { amount: 9671, paidBy: 'a', among: ['a', 'b', 'c'], mode: 'equal' },
    { amount: 1800, paidBy: 'b', among: ['a', 'b', 'c'], mode: 'equal' },
    { amount: 500, paidBy: 'c', among: ['a', 'c'], mode: 'exact', shares: { a: 300, c: 200 } }], settlements: [] };
  const net = balances(g);
  assert.ok(Math.abs(Object.values(net).reduce((s, v) => s + v, 0)) < 0.05);
  const pay = settleUp(net);
  pay.forEach(p => { net[p.from] += p.amount; net[p.to] -= p.amount; });
  assert.ok(Object.values(net).every(v => Math.abs(v) < 1));
});

test('long weekends: Republic Day 2027 needs one leave for four days', () => {
  const hol = JSON.parse(fs.readFileSync(new URL('../data/holidays-2027.json', import.meta.url))).list;
  const w = longWeekends(hol, 1).find(x => x.names.includes('Republic Day'));
  assert.equal(w.start, '2027-01-23'); assert.equal(w.days, 4); assert.equal(w.leave, 1);
});

test('engine fixtures parse and have required fields', () => {
  for (const id of ['hadoti', 'hampi', 'kutch']) {
    const p = JSON.parse(fs.readFileSync(new URL(`./fixtures/${id}.json`, import.meta.url)));
    assert.ok(p.id && p.towns.length && p.places.length, id);
    const towns = new Set(p.towns.map(t => t.id));
    p.places.forEach(x => assert.ok(towns.has(x.town), `${id}: ${x.id} has unknown town`));
    assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(p)), `${id}: contains an en or em dash`);
  }
});

test('Hampi pack plans a 3-day trip with Pattadakal on the road', () => {
  const hp = JSON.parse(fs.readFileSync(new URL('./fixtures/hampi.json', import.meta.url)));
  const t = { start: { date: '2027-01-23', time: '12:45', town: 'hpt' }, end: { date: '2027-01-26', time: '13:40', town: 'hpt' }, towns: ['hampi', 'badami'], events: [] };
  t.nights = suggestRoute(hp, t, prof).nights;
  const plan = buildPlan(hp, t, prof);
  const ids = plan.days.flatMap(d => d.items.map(x => x.place?.id)).filter(Boolean);
  assert.ok(ids.includes('vittala') && ids.includes('virupaksha'));
  for (const d of plan.days) for (const x of d.items) if (x.place) assert.ok(x.why.length);
});

test('a rest day keeps fixed items only and the sights move elsewhere', () => {
  const t = trip(); t.nights = suggestRoute(pack, t, prof).nights; t.rest = ['2027-02-21'];
  const plan = buildPlan(pack, t, prof);
  const sun = plan.days.find(d => d.date === '2027-02-21');
  assert.ok(sun.items.every(x => !x.place), 'no sights on the rest day');
  assert.ok(sun.items.some(x => x.kind === 'travel'), 'the drive still happens');
  assert.ok(sun.items.some(x => x.kind === 'rest'));
});

test('Kutch: split opening hours, closed days and an early move to the departure town', () => {
  const kp = JSON.parse(fs.readFileSync(new URL('./fixtures/kutch.json', import.meta.url)));
  const t = { start: { date: '2027-01-23', time: '08:30', town: 'bhuj' }, end: { date: '2027-01-26', time: '20:15', town: 'bhuj' }, towns: ['bhuj', 'dhordo', 'mandvi'], events: [] };
  t.nights = suggestRoute(kp, t, prof).nights;
  const plan = buildPlan(kp, t, prof);
  const all = plan.days.flatMap(d => d.items.map(x => ({ ...x, date: d.date })));
  const aina = all.find(x => x.place?.id === 'aina-mahal');
  assert.ok(aina && ((aina.s >= 540 && aina.e <= 720) || (aina.s >= 900 && aina.e <= 1080)), 'Aina Mahal sits inside an opening session');
  assert.ok(all.some(x => x.place?.id === 'white-rann'));
  const lastDay = plan.days[plan.days.length - 1];
  assert.ok(lastDay.items.some(x => x.place && x.place.town === 'bhuj'), 'uses the time in Bhuj before the train');
  // Thursday closure is respected
  const thu = { ...t, start: { ...t.start, date: '2027-01-28' }, end: { ...t.end, date: '2027-01-28' }, nights: [] };
  const p2 = buildPlan(kp, thu, prof);
  assert.ok(!p2.days[0].items.some(x => x.place?.id === 'aina-mahal'));
});

test('late arrival: no lunch before you arrive; tip "Closed on Fridays" keeps a place off Friday', async () => {
  const { closedDays } = await import('../js/engine.js');
  assert.deepEqual(closedDays({ tip: 'Entry: ₹20. Closed on Fridays, check days before visiting.' }), [5]);
  assert.deepEqual(closedDays({ closed: [1], tip: 'closed every Tuesday' }), [1, 2]);
  const t = trip(); t.start.time = '14:45'; t.nights = suggestRoute(pack, t, prof).nights;
  const p2 = JSON.parse(JSON.stringify(pack));
  const fri = p2.places.find(p => p.town === 'swm' && !p.slots && !p.onRoute);
  fri.tip = 'Closed on Saturdays.';
  const plan = buildPlan(p2, t, prof);
  const d1 = plan.days[0];
  assert.ok(!d1.items.some(x => x.kind === 'meal' && x.s < 14 * 60 + 45), 'lunch before arrival');
  assert.ok(!d1.items.some(x => x.place?.id === fri.id), 'scheduled on a closed Saturday');
});

test('booking: a temple reached by a trek is not a tour; a sanctuary is a gate ticket', async () => {
  const { bookingNeed } = await import('../js/booking.js');
  const temple = { name: 'Vridha Jageshwar', blurb: 'Requires a steep uphill trek of three kilometres through oak forests.', cat: ['spiritual'] };
  assert.notEqual(bookingNeed(temple, '2027-04-03', '2026-12-23').level, 'week');
  assert.equal(bookingNeed({ name: 'Binsar Wildlife Sanctuary', kind: 'safari', cat: ['wildlife'] }, '2027-04-03', '2026-12-23').level, 'gate');
  assert.equal(bookingNeed({ name: 'Ranthambore National Park safari', kind: 'safari', cat: ['wildlife'] }, '2027-04-03', '2026-12-23').level, 'open');
  assert.equal(bookingNeed({ name: 'Old city heritage walk', cat: ['heritage'] }, '2027-04-03', '2026-12-23').level, 'week');
});

test('driving home at 12:45: an early lunch before you leave, no station wait', () => {
  const t = trip(); t.events = []; t.end.time = '12:45'; t.retMode = 'car'; t.nights = suggestRoute(pack, t, prof).nights;
  const plan = buildPlan(pack, t, prof);
  const last = plan.days[plan.days.length - 1];
  const meal = last.items.find(x => x.kind === 'meal');
  assert.ok(meal && meal.e <= 12 * 60 + 45, 'lunch before leaving');
  assert.ok(meal.why.length);
});

test('train home from a station out of town: the ride there is planned', () => {
  const t = trip(); t.events = []; t.end = { ...t.end, time: '17:30', label: 'Kota Junction', reach: 50 }; t.retMode = 'train';
  t.retTrain = { number: '12904', name: 'Golden Temple Mail' }; t.nights = suggestRoute(pack, t, prof).nights;
  const plan = buildPlan(pack, t, prof);
  const last = plan.days[plan.days.length - 1];
  const head = last.items.find(x => /Head to Kota Junction/.test(x.title));
  assert.ok(head && head.s === 17 * 60 + 30 - 80, 'leave 80 min before');
  assert.ok(last.items.filter(x => x.place).every(x => x.e <= head.s), 'nothing after you leave for the station');
  assert.ok(last.items.some(x => /Golden Temple Mail/.test((x.why || []).join(' '))));
});

test('one real place listed under two towns is planned once', () => {
  const t = trip(); t.nights = suggestRoute(pack, t, prof).nights;
  const p2 = JSON.parse(JSON.stringify(pack));
  const orig = p2.places.find(p => p.town === 'bundi' && !p.slots && !p.onRoute && !p.repeat);
  p2.places.push({ ...orig, id: `cor-${orig.id}`, town: 'cor' });
  const plan = buildPlan(p2, t, prof);
  const n = plan.days.flatMap(d => d.items).filter(x => x.place?.name === orig.name).length;
  assert.ok(n <= 1, `${orig.name} planned ${n} times`);
});

test('last day: no dinner after you leave, and stops start on five-minute marks', () => {
  const t = trip(); t.events = []; t.end.time = '17:00'; t.nights = suggestRoute(pack, t, prof).nights;
  const plan = buildPlan(pack, t, prof);
  const last = plan.days[plan.days.length - 1];
  assert.ok(last.items.filter(x => x.place).every(x => x.e <= 17 * 60), 'a stop after departure');
  for (const d of plan.days) for (const x of d.items) if (x.place && !x.place.slots) assert.equal(x.s % 5, 0, `${x.title} at ${x.s}`);
});

test('mountain legs: winding roads take longer than the plains', () => {
  const p = { towns: [{ id: 'kalpa', name: 'Kalpa', lat: 31.53, lng: 78.27 }, { id: 'kaza', name: 'Kaza', lat: 32.23, lng: 78.07 }, { id: 'jaipur', name: 'Jaipur', lat: 26.91, lng: 75.79 }, { id: 'ajmer', name: 'Ajmer', lat: 26.45, lng: 74.64 }], legs: [] };
  const hill = legBetween(p, 'kalpa', 'kaza'), flat = legBetween(p, 'jaipur', 'ajmer');
  assert.ok(hill.hill && hill.hrs >= 5, `hill ${hill.km} km ${hill.hrs} h`);
  assert.ok(!flat.hill && flat.hrs <= 3.5, `flat ${flat.km} km ${flat.hrs} h`);
});

test('random trips keep the rules: no overlaps, nothing before arrival or after leaving, no repeats, no crash', () => {
  const toM = s => +s.slice(0, 2) * 60 + +s.slice(3);
  const add = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  for (let run = 0; run < 300; run++) {
    const n = 1 + Math.floor(rnd() * 6), start = add('2027-02-15', Math.floor(rnd() * 10));
    const tl = [...new Set(Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => pick(['swm', 'bundi', 'cor'])))];
    const st = pick(['06:00', '09:20', '13:00', '17:30', '20:30']), et = pick(['07:00', '12:45', '17:00', '22:10']);
    const t = { start: { date: start, time: st, town: tl[0] }, end: { date: add(start, n - 1), time: et, town: tl[tl.length - 1] }, towns: tl, events: [], retMode: pick(['', 'car', 'train']) };
    const p2 = { ...prof, pace: pick(['light', 'medium', 'intense', 'relaxed', 'packed']) };
    t.nights = suggestRoute(pack, t, p2).nights;
    const plan = buildPlan(pack, t, p2);
    const seen = {};
    plan.days.forEach((d, i) => {
      const stops = d.items.filter(x => x.place && !x.place.onRoute).sort((a, b) => a.s - b.s);
      for (let k = 1; k < stops.length; k++) assert.ok(stops[k].s >= stops[k - 1].e, 'overlap');
      for (const x of d.items) {
        if (i === 0 && n > 1 && (x.kind === 'meal' || (x.place && !x.place.onRoute))) assert.ok(x.s >= toM(st), `before arrival: ${x.title}`);
        if (i === plan.days.length - 1 && n > 1 && (x.kind === 'meal' || (x.place && !x.place.onRoute))) assert.ok(x.e <= toM(et), `after leaving: ${x.title}`);
        if (x.place) { seen[x.place.name] = (seen[x.place.name] || 0) + 1; assert.ok(seen[x.place.name] <= (x.place.repeat || 1), `repeat: ${x.place.name}`); }
      }
    });
  }
});

test('only the best park gets a second drive, and never two drives at one park on the same day', () => {
  const t = trip(); t.nights = suggestRoute(pack, t, prof).nights;
  const rnp = pack.places.find(p => p.id === 'rnp-safari');
  // A second big park in Bundi, as the live data can return (Ramgarh Vishdhari between Bundi and Kota).
  const extra = { ...rnp, id: 'ramgarh-safari', name: 'Ramgarh Vishdhari Tiger Reserve', town: 'bundi', prio: 2, repeat: 2, lat: 25.53, lng: 75.79 };
  const p2 = { ...pack, places: [...pack.places, extra] };
  const plan = buildPlan(p2, t, prof);
  const all = plan.days.flatMap(d => d.items.filter(x => x.place).map(x => ({ d: d.date, n: x.place.name })));
  const count = n => all.filter(x => x.n === n).length;
  assert.ok(count('Ramgarh Vishdhari Tiger Reserve') <= 1, 'the lesser park gets one drive at most');
  for (const d of plan.days) {
    const names = d.items.filter(x => x.place?.kind === 'safari').map(x => x.place.name);
    assert.equal(new Set(names).size, names.length, `two drives at one park on ${d.date}`);
  }
});

test('Ask answers plain commands and common questions with its own rules', async () => {
  const { askRules } = await import('../js/askrules.js');
  const t = trip(); t.nights = suggestRoute(pack, t, prof).nights;
  const plan = buildPlan(pack, t, prof);
  const inPlan = new Set(plan.days.flatMap(d => d.items.map(x => x.place?.id).filter(Boolean)));
  const options = pack.places.filter(p => !inPlan.has(p.id) && p.kind !== 'meal');
  const ctx = { days: plan.days, options, pace: 'medium' };
  const some = plan.days.flatMap(d => d.items).find(x => x.place && x.place.kind !== 'safari' && x.place.kind !== 'meal').place;
  const r1 = askRules(`skip ${some.name}`, ctx);
  assert.deepEqual(r1.remove, [some.id]);
  if (options.length) {
    const o = options[0];
    const r2 = askRules(`add ${o.name}`, ctx);
    assert.equal(r2.add[0].id, o.id);
    assert.ok(plan.days.some(d => d.date === r2.add[0].date));
  }
  const r3 = askRules('My parents can\'t climb much', ctx);
  assert.equal(r3.pace, 'light');
  assert.ok(r3.remove.every(id => inPlan.has(id)));
  const r4 = askRules('Is any day too packed?', ctx);
  assert.ok(r4 && r4.answer.length > 10 && !/[\u2013\u2014]/.test(r4.answer));
  assert.equal(askRules('What is the best street food in Bundi?', ctx), null);
});

test('extras: rain plan swaps open-air stops for covered ones, golden hour and steps', async () => {
  const { exposed, sheltered, rainSwaps, goldenHour, daySteps, wetDays } = await import('../js/extras.js');
  assert.equal(exposed({ name: 'Jait Sagar Lake', cat: ['nature'] }), true);
  assert.equal(exposed({ name: 'City Palace Museum', cat: ['heritage', 'art'] }), false);
  assert.equal(sheltered({ name: 'Bundi Palace', cat: ['heritage'] }), true);
  assert.equal(sheltered({ name: 'Sukh Mahal garden', cat: ['nature'] }), false);
  assert.equal(exposed({ name: 'Ranthambore National Park', kind: 'safari', slots: [['06:30', '10:00']] }), false);
  const town = { id: 'u', name: 'Udaipur', lat: 24.58, lng: 73.68 };
  const lake = { id: 'u-lake', town: 'u', name: 'Fateh Sagar Lake', cat: ['nature', 'photography'], lat: 24.6, lng: 73.67, prio: 3, score: 3 };
  const museum = { id: 'u-mus', town: 'u', name: 'Bagore ki Haveli museum', cat: ['heritage', 'art'], lat: 24.58, lng: 73.68, prio: 2, score: 2, dur: 1.5 };
  const plan = { days: [{ date: '2027-01-10', from: 'u', to: 'u', items: [{ kind: 'place', s: 990, e: 1065, place: lake }] }] };
  const sw = rainSwaps(plan, { towns: [town], places: [lake, museum] }, {}, '2027-01-10');
  assert.equal(sw.length, 1); assert.equal(sw[0].out.id, 'u-lake'); assert.equal(sw[0].in.id, 'u-mus');
  assert.match(sw[0].why, /under a roof/);
  assert.equal(rainSwaps(plan, { towns: [town], places: [lake, museum] }, { skip: ['u-mus'] }, '2027-01-10').length, 0);
  // 16:30 to 17:45 in January in Udaipur takes in the sunset (about 18:00).
  const gh = goldenHour(plan.days[0].items[0], town, '2027-01-10');
  assert.equal(gh?.kind, 'sunset'); assert.match(gh.why, /sunset is about 1[78]:\d\d/);
  assert.equal(goldenHour({ kind: 'place', s: 720, e: 780, place: lake }, town, '2027-01-10'), null);
  const st = daySteps({ items: [{ kind: 'place', s: 540, e: 690, place: { name: 'Kumbhalgarh Fort', lat: 25.15, lng: 73.58 } }, { kind: 'place', s: 720, e: 780, place: { name: 'Badal Mahal palace', lat: 25.152, lng: 73.581 } }] });
  assert.ok(st.steps >= 3000 && st.steps <= 6000, `steps ${st.steps}`); assert.match(st.why, /estimate/i);
  assert.deepEqual(wetDays({ mode: 'forecast', rows: [{ date: 'a', rain: 70 }, { date: 'b', rain: 20 }] }).map(x => x.date), ['a']);
  assert.deepEqual(wetDays({ mode: 'lastyear', rows: [{ date: 'a', rain: 3 }, { date: 'b', rain: 14 }] }).map(x => x.date), ['b']);
});

test('a sight on the road is visited on the drive day, with the detour in its reason', () => {
  const p = JSON.parse(JSON.stringify(pack));
  const t = trip(); t.nights = suggestRoute(p, t, prof).nights;
  const plan = buildPlan(p, t, prof);
  const drive = plan.days.find(d => d.from === 'bundi' && d.to === 'cor');
  assert.ok(drive, 'there is a Bundi to Chittorgarh day');
  const way = drive.items.filter(x => x.place?.onRoute);
  assert.ok(way.length >= 1, 'a stop on the way');
  assert.ok(!plan.leftovers.some(l => l.place.onRoute), 'road stops are not offered as town leftovers');
  p.places.find(x => x.id === way[0].place.id).detour = 6;
  const plan2 = buildPlan(p, t, prof);
  const w2 = plan2.days.flatMap(d => d.items).find(x => x.place?.id === way[0].place.id);
  assert.match(w2.why[0], /about 6 km there and back off the road/);
});

test('between stops: a short walk, a drive, and a hop the plan has too little time for', async () => {
  const { hop } = await import('../js/extras.js');
  const A = { id: 'a', lat: 25.44, lng: 75.64 }, B = { id: 'b', lat: 25.444, lng: 75.642 }, C = { id: 'c', lat: 25.50, lng: 75.70 };
  const w = hop({ kind: 'place', e: 600, place: A }, { kind: 'place', s: 620, place: B });
  assert.equal(w.walk, true); assert.ok(w.min >= 3 && w.min <= 10);
  const d = hop({ kind: 'place', e: 600, place: A }, { kind: 'place', s: 620, place: C });
  assert.equal(d.walk, false); assert.ok(d.km > 10); assert.equal(d.tight, true);
  assert.equal(hop({ kind: 'place', e: 600, place: A }, { kind: 'place', s: 700, place: C }).tight, false);
  assert.equal(hop({ kind: 'travel', e: 600, place: A }, { kind: 'place', s: 620, place: C }), null);
  assert.equal(hop({ kind: 'place', e: 600, place: { ...A, approx: true } }, { kind: 'place', s: 620, place: C }), null);
});

test('fair fares, booking reminders and busy days', async () => {
  const { fairFare, busyNote, hop } = await import('../js/extras.js');
  const auto = fairFare({ short: 'Auto', cost: 70, km: 4 }, 600);
  assert.equal(auto.meter, 70); assert.equal(auto.top, 100); assert.match(auto.say, /agree on Rs 70 to 100/); assert.match(auto.why, /estimate/);
  const night = fairFare({ short: 'Auto', cost: 70, km: 4 }, 23 * 60);
  assert.equal(night.night, true); assert.equal(night.meter, 110);
  assert.equal(fairFare({ short: 'Walk', cost: 0 }), null);
  const h = hop({ kind: 'place', e: 600, place: { id: 'a', lat: 25.44, lng: 75.64 } }, { kind: 'place', s: 640, place: { id: 'b', lat: 25.46, lng: 75.66 } });
  assert.equal(h.leg.short, 'Auto'); assert.ok(fairFare(h.leg).meter >= 40);
  const hol = [{ date: '2027-01-26', name: 'Republic Day' }, { date: '2027-03-26', name: 'Good Friday' }];
  assert.match(busyNote('2027-01-26', hol).say, /Republic Day: expect crowds/); assert.match(busyNote('2027-01-26', hol).why, /public holiday/);
  assert.equal(busyNote('2027-03-27', hol).kind, 'long'); // Saturday after Good Friday
  assert.equal(busyNote('2027-03-28', hol).kind, 'long'); // Sunday
  assert.equal(busyNote('2027-03-31', hol), null);
  assert.equal(busyNote('2027-02-06', hol), null); // an ordinary Saturday
  const { remindersIcs } = await import('../js/ics.js');
  const ics = remindersIcs('Udaipur', [{ date: '2027-01-02', time: '08:00', what: 'Train tickets open', detail: 'General quota', url: 'https://www.irctc.co.in/' }]);
  assert.match(ics, /DTSTART:20270102T080000/); assert.match(ics, /BEGIN:VALARM/); assert.match(ics, /TRIGGER:-PT10M/);
});

test('a climb is read from the description', async () => {
  const { climb } = await import('../js/extras.js');
  assert.match(climb({ name: 'Taragarh Fort', blurb: 'A hill fort above Bundi with steep ramps' }).say, /steep ramps or a hilltop/);
  assert.match(climb({ name: 'Chamundi Hill temple', blurb: 'Reached by 1,008 steps' }).say, /about 1,008 steps/);
  assert.equal(climb({ name: 'City Palace Museum', blurb: 'Galleries of miniature paintings' }), null);
  assert.equal(climb({ name: 'Lunch', kind: 'meal' }), null);
});

test('packing: the bag rule when flying within India', async () => {
  const { packList } = await import('../js/pack.js');
  const has = l => l.groups.flatMap(g => g.items).some(x => /Weigh your bags/.test(x.item || ''));
  assert.equal(has(packList({ days: [{ stops: [] }], flying: true })), true);
  assert.equal(has(packList({ days: [{ stops: [] }], flying: false })), false);
  assert.equal(has(packList({ days: [{ stops: [] }], flying: true, intl: true })), false);
});

test('golden hour: one chip a day, never inside a temple, sunrise only for views', async () => {
  const { goldenHour, goldenPick } = await import('../js/extras.js');
  const town = { id: 'u', lat: 24.58, lng: 73.68 };
  const at = (name, s, e, prio = 2) => ({ kind: 'place', s, e, place: { id: name, town: 'u', name, cat: ['heritage'], prio } });
  assert.equal(goldenHour(at('Jagdish Temple', 1090, 1150), town, '2027-02-15'), null);
  assert.equal(goldenHour(at('Gulab Bagh garden', 425, 485), town, '2027-02-15'), null); // a garden at sunrise: no chip
  assert.equal(goldenHour(at('Fateh Sagar Lake', 425, 485), town, '2027-02-15')?.kind, 'sunrise');
  const day = { date: '2027-02-15', items: [at('Central Park garden', 1015, 1075, 3), at('Fateh Sagar Lake', 1025, 1085, 2)] };
  assert.equal(goldenPick(day, () => town), 'Fateh Sagar Lake');
});
