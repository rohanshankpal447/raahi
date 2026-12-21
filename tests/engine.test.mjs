// Run with: node --test tests/engine.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { suggestRoute, buildPlan } from '../js/engine.js';
import { balances, settleUp } from '../js/money.js';
import { longWeekends } from '../js/views/weekends.js';

const pack = JSON.parse(fs.readFileSync(new URL('../data/packs/hadoti.json', import.meta.url)));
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

test('every pack parses and has required fields', () => {
  const index = JSON.parse(fs.readFileSync(new URL('../data/packs/index.json', import.meta.url)));
  for (const meta of index) {
    const p = JSON.parse(fs.readFileSync(new URL('../' + meta.file, import.meta.url)));
    assert.ok(p.id && p.towns.length && p.places.length, meta.id);
    const towns = new Set(p.towns.map(t => t.id));
    p.places.forEach(x => assert.ok(towns.has(x.town), `${meta.id}: ${x.id} has unknown town`));
    const text = JSON.stringify(p);
    assert.ok(!/[\u2013\u2014]/.test(text), `${meta.id}: contains an en or em dash`);
  }
});

test('Hampi pack plans a 3-day trip with Pattadakal on the road', () => {
  const hp = JSON.parse(fs.readFileSync(new URL('../data/packs/hampi.json', import.meta.url)));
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
  const kp = JSON.parse(fs.readFileSync(new URL('../data/packs/kutch.json', import.meta.url)));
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
