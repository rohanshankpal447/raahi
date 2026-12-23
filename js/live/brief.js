// The trip brief: what a seasoned travel agent would tell this traveller about this trip.
// Food plan (what to look for, what to carry and how much), stay types and local chains, SIM card,
// money, getting around each city, and alerts. Written by the AI from the trip and the profile.
import { aiTask, aiCached } from './aitask.js';
import { esc } from '../ui.js';
import { icon } from '../icons.js';

const BUDGET = { budget: 'low', mid: 'mid', premium: 'high' };
export const tripBudget = (trip, prof) => trip.budget || BUDGET[prof.budget] || 'mid';

export function briefInput(trip, pack, prof) {
  const country = s => String(s || '').split(',').pop().trim();
  return { trip: {
    dests: pack.towns.map(t => ({ name: t.name, region: t.region || '' })), start: trip.start.date, end: trip.end.date,
    home: trip.home?.name || prof.home || '', homeCountry: country(trip.home?.region) || 'India',
    travellers: trip.travellers || 2, kids: !!trip.kids, solo: (trip.travellers || 2) === 1, budget: tripBudget(trip, prof),
    diet: prof.diet || 'any', cuisines: (prof.themes || []).slice(0, 4),
    interests: Object.entries(prof.weights || {}).filter(([, w]) => w >= 0.7).map(([k]) => k).slice(0, 6), pace: prof.pace || 'medium'
  } };
}
export const briefCached = (trip, pack, prof) => aiCached('brief', briefInput(trip, pack, prof));
export const getBrief = (trip, pack, prof) => aiTask('brief', briefInput(trip, pack, prof));

const AI_NOTE = '<p class="small mute">Written by an AI travel agent for this trip. Prices and rules change: check before you rely on them.</p>';
const li = (k, v) => v ? `<li><b>${esc(k)}</b> ${esc(v)}</li>` : '';

// The brief as cards: food, stays, SIM and money, alerts. Getting around is drawn by transit.js.
export function briefHtml(b, { compact = false } = {}) {
  if (!b) return '';
  const food = b.food || {}, stay = b.stay || {}, sim = b.sim || {};
  const cards = [];
  if (food.plan || food.carry?.length) cards.push(`<div class="card bf"><h3>${icon('food')}Food plan</h3><p>${esc(food.plan)}</p>
    ${food.look_for?.length ? `<p class="small">Look for: ${food.look_for.map(x => `<span class="chip sm">${esc(x)}</span>`).join(' ')}</p>` : ''}
    ${food.carry?.length ? `<p class="small"><b>Carry from home</b></p><ul class="clean small">${food.carry.map(c => `<li><b>${esc(c.item)}</b>${c.qty ? `: ${esc(c.qty)}` : ''}${c.why ? ` <span class="mute">(${esc(c.why)})</span>` : ''}</li>`).join('')}</ul>` : ''}
    ${!compact && food.say?.length ? `<p class="small"><b>Useful words</b></p><ul class="clean small">${food.say.map(c => `<li><b>${esc(c.phrase)}</b>: ${esc(c.means)}</li>`).join('')}</ul>` : ''}</div>`);
  if (stay.plan || stay.chains?.length) cards.push(`<div class="card bf"><h3>${icon('bed')}Where to stay</h3><p>${esc(stay.plan)}</p>
    ${stay.types?.length ? `<p class="small">Search for: ${stay.types.map(x => `<span class="chip sm">${esc(x)}</span>`).join(' ')}</p>` : ''}
    ${stay.chains?.length ? `<ul class="clean small">${stay.chains.map(c => `<li><b>${esc(c.name)}</b> ${c.where ? `in ${esc(c.where)}` : ''}${c.price ? `, ${esc(c.price)}` : ''}</li>`).join('')}</ul>` : ''}
    ${!compact && stay.areas?.length ? `<p class="small"><b>Areas</b></p><ul class="clean small">${stay.areas.map(a => `<li><b>${esc(a.town)}: ${esc(a.area)}</b> ${esc(a.why)}</li>`).join('')}</ul>` : ''}</div>`);
  if (sim.plan || sim.options?.length || b.money?.plan) cards.push(`<div class="card bf"><h3>${icon('plug')}Phone and money</h3>
    ${sim.plan ? `<p>${esc(sim.plan)}</p>` : ''}
    ${sim.options?.length ? `<ul class="clean small">${sim.options.map(o => `<li><b>${esc(o.name)}</b>${o.cost ? `, ${esc(o.cost)}` : ''}${o.where ? `. ${esc(o.where)}` : ''}${o.note ? ` <span class="mute">(${esc(o.note)})</span>` : ''}</li>`).join('')}</ul>` : ''}
    ${b.money?.plan ? `<p class="small"><b>Money</b> ${esc(b.money.plan)}</p>` : ''}</div>`);
  if (b.alerts?.length) cards.push(`<div class="card bf alert"><h3>${icon('info')}Before you go</h3><ul class="clean small">${b.alerts.map(a => li(a.title + ':', a.text)).join('')}</ul></div>`);
  return cards.length ? `<div class="grid g2 brief">${cards.join('')}</div>${AI_NOTE}` : '';
}

// One line for a folded summary: "Pure veg and Indian food, hostels like Zostel, Airtel SIM".
export function briefLine(b) {
  if (!b) return '';
  const look = [];
  (b.food?.look_for || []).forEach(x => { const k = String(x).toLowerCase().replace(/vegeterian|vegetarian/g, 'veg').replace(/pure /g, '').replace(/restaurants?|eater(y|ies)|places?/g, '').trim(); if (!look.some(y => y.k === k || y.k.includes(k) || k.includes(y.k))) look.push({ x: String(x).replace(/vegeterian/gi, 'vegetarian'), k }); });
  return [look.slice(0, 2).map(y => y.x).join(' and '), b.stay?.chains?.[0]?.name ? `stays like ${b.stay.chains[0].name}` : b.stay?.types?.[0], b.sim?.needed && b.sim.options?.[0]?.name ? `${b.sim.options[0].name} SIM` : '', b.alerts?.length ? `${b.alerts.length} alert${b.alerts.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
}
