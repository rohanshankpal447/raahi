// The live destination for a trip, kept in memory while the app is open.
import { migrate } from '../legacy.js';
import { buildDest } from './build.js';
import { refine } from './ai.js';
import * as S from '../store.js';

const mem = {};
export const tripKey = trip => (trip.dests || []).map(d => `${d.name}@${(+d.lat).toFixed(2)},${(+d.lng).toFixed(2)}`).join('|');

export async function tripPack(trip, onStep) {
  if (trip.packId) { migrate(trip); S.saveTrip(trip); }
  if (!trip.dests?.length) throw new Error('This trip has no destinations yet');
  const key = tripKey(trip);
  const pack = mem[key] || (mem[key] = await buildDest(trip.dests, onStep).catch(e => { delete mem[key]; throw e; }));
  return applyAi(structuredClone(pack), trip);
}
export const forget = trip => { delete mem[tripKey(trip)]; };
export const forgetAll = () => Object.keys(mem).forEach(k => delete mem[k]);

function applyAi(pack, trip) {
  const ai = trip.ai?.places || {};
  pack.places.forEach(p => {
    const a = ai[p.id]; if (!a) return;
    if (a.dur > 0 && a.dur < 10) p.dur = a.dur;
    if (['sunrise', 'morning', 'afternoon', 'sunset', 'evening'].includes(a.best) && !p.slots) p.best = a.best;
    if (a.gem && p.prio < 3) p.gem = true;
    if (a.skip) p.prio = 1;
    if (a.tip) p.tip = [p.tip, a.tip].filter(Boolean).join('. ');
    p.why = [p.why, 'Durations and timing reviewed by Claude'].filter(Boolean).join('. ');
  });
  if (trip.ai?.tips?.length) pack.tips = [...trip.ai.tips, ...pack.tips];
  return pack;
}

export async function aiRefine(trip, pack, prof) {
  const out = await refine(pack.name, pack.places.filter(p => p.kind !== 'meal'), prof);
  trip.ai = { places: Object.fromEntries((out.places || []).map(x => [x.id, x])), tips: (out.tips || []).slice(0, 4), at: Date.now() };
  S.saveTrip(trip);
}
