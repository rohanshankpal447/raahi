// Destination packs: built-in JSON files plus packs the user imported (kept in this browser).
import { loadJSON } from './ui.js';
import { customPacks } from './store.js';

export async function listPacks() {
  let built = [];
  try { built = await loadJSON('data/packs/index.json'); } catch (e) { built = []; }
  const custom = customPacks().map(p => ({ id: p.id, name: p.name, region: p.region, custom: true, bestMonths: p.bestMonths || [] }));
  return [...built, ...custom];
}

export async function getPack(id) {
  const c = customPacks().find(p => p.id === id);
  if (c) return c;
  const list = await loadJSON('data/packs/index.json');
  const meta = list.find(p => p.id === id);
  if (!meta) throw new Error('Unknown destination: ' + id);
  return loadJSON(meta.file);
}

// Minimal schema check for imported packs.
export function validatePack(p) {
  const errs = [];
  if (!p || typeof p !== 'object') return ['Not a JSON object'];
  ['id', 'name', 'towns', 'places'].forEach(k => { if (!p[k]) errs.push('Missing ' + k); });
  if (Array.isArray(p.towns)) p.towns.forEach((t, i) => { if (!t.id || !t.name || typeof t.lat !== 'number' || typeof t.lng !== 'number') errs.push(`Town ${i + 1} needs id, name, lat, lng`); });
  if (Array.isArray(p.places)) p.places.forEach((x, i) => { if (!x.id || !x.town || !x.name || !x.dur || !x.prio) errs.push(`Place ${i + 1} needs id, town, name, dur, prio`); });
  p.legs = p.legs || []; p.stays = p.stays || []; p.bookings = p.bookings || []; p.loop = p.loop || (p.towns || []).map(t => t.id);
  return errs;
}
