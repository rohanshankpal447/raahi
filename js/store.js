// Local storage for profiles, trips and expense groups.
// Everything stays in this browser until a sync backend is added (see docs/ROADMAP.md).

const KEY = 'raahi.v1';
const INTERESTS = ['heritage', 'nature', 'wildlife', 'food', 'spiritual', 'adventure', 'shopping', 'photography', 'art'];

const blank = () => ({ profiles: [], activeProfile: null, trips: [], groups: [], holidaysExtra: [], settings: {} });

let db = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return Object.assign(blank(), JSON.parse(raw));
  } catch (e) { /* storage blocked or corrupt */ }
  return blank();
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ignore */ }
}

export const uid = () => Math.random().toString(36).slice(2, 9);

export function newProfile(name = 'Me') {
  const weights = {};
  INTERESTS.forEach(k => weights[k] = 0.5);
  Object.assign(weights, { heritage: 0.7, nature: 0.6, food: 0.6 });
  return {
    id: uid(), name, home: 'Mumbai', homeRail: 'MMCT', homeAir: 'BOM',
    pace: 'medium', budget: 'mid', earlyRiser: true, gems: true, diet: 'any',
    weights, visited: [], feedback: {}, tripsDone: 0, created: Date.now()
  };
}

export function profiles() {
  if (!db.profiles.length) {
    const p = newProfile('Me');
    db.profiles.push(p); db.activeProfile = p.id; save();
  }
  return db.profiles;
}

export function active() {
  const list = profiles();
  return list.find(p => p.id === db.activeProfile) || list[0];
}
export function setActive(id) { db.activeProfile = id; save(); }
export function upsertProfile(p) {
  const i = db.profiles.findIndex(x => x.id === p.id);
  if (i >= 0) db.profiles[i] = p; else db.profiles.push(p);
  save();
}
export function deleteProfile(id) {
  db.profiles = db.profiles.filter(p => p.id !== id);
  if (db.activeProfile === id) db.activeProfile = db.profiles[0]?.id || null;
  save();
}

// Learning: a liked or skipped stop nudges the interest weights of its categories.
// Take back a removal's lesson (Undo): the weights move back and the verdict is forgotten.
export function unlearn(profile, place, verdict) {
  const step = verdict === 'like' ? -0.08 : 0.08;
  (place.cat || []).forEach(c => {
    if (c in profile.weights) profile.weights[c] = Math.max(0, Math.min(1, +(profile.weights[c] + step).toFixed(2)));
  });
  delete profile.feedback[place.id]; if (profile.feedbackNames) delete profile.feedbackNames[place.id];
  upsertProfile(profile);
}

export function learn(profile, place, verdict) {
  const step = verdict === 'like' ? 0.08 : -0.08;
  (place.cat || []).forEach(c => {
    if (c in profile.weights) profile.weights[c] = Math.max(0, Math.min(1, +(profile.weights[c] + step).toFixed(2)));
  });
  profile.feedback[place.id] = verdict;
  (profile.feedbackNames ||= {})[place.id] = place.name;
  upsertProfile(profile);
}

// Blend several profiles for a group trip: average weights, slowest pace wins.
export function blend(list) {
  if (list.length === 1) return list[0];
  const order = ['light', 'medium', 'intense'];
  const out = newProfile(list.map(p => p.name).join(' + '));
  INTERESTS.forEach(k => out.weights[k] = +(list.reduce((s, p) => s + (p.weights[k] ?? 0.5), 0) / list.length).toFixed(2));
  out.pace = order[Math.min(...list.map(p => order.indexOf(p.pace)))];
  out.earlyRiser = list.every(p => p.earlyRiser);
  out.gems = list.some(p => p.gems);
  out.visited = [...new Set(list.flatMap(p => p.visited))];
  out.feedback = Object.assign({}, ...list.map(p => p.feedback));
  out.id = 'blend';
  return out;
}

export const trips = () => db.trips;
export function saveTrip(t) {
  const i = db.trips.findIndex(x => x.id === t.id);
  if (i >= 0) db.trips[i] = t; else db.trips.unshift(t);
  save();
}
export function getTrip(id) { return db.trips.find(t => t.id === id); }
export function deleteTrip(id) { db.trips = db.trips.filter(t => t.id !== id); save(); }

export const groups = () => db.groups;
export function getGroup(id) { return db.groups.find(g => g.id === id); }
export function saveGroup(g) {
  const i = db.groups.findIndex(x => x.id === g.id);
  if (i >= 0) db.groups[i] = g; else db.groups.unshift(g);
  save();
}
export function deleteGroup(id) { db.groups = db.groups.filter(g => g.id !== id); save(); }

export const holidaysExtra = () => db.holidaysExtra;
export function setHolidaysExtra(list) { db.holidaysExtra = list; save(); }

// Per-user connector settings: provider order, switches, keys and partner IDs.
export const settings = () => (db.settings ||= {});
export function saveSettings(next) { db.settings = next; save(); }


// Backups leave out API keys, so a shared backup file never leaks them.
export function exportAll() { return JSON.stringify({ ...db, settings: { ...(db.settings || {}), keys: {} } }, null, 2); }
export function importAll(json) {
  const data = JSON.parse(json);
  if (!data || !Array.isArray(data.profiles)) throw new Error('Not a Raahi backup');
  const keys = db.settings?.keys || {};
  db = Object.assign(blank(), data);
  db.settings = { ...(db.settings || {}), keys: { ...keys, ...(data.settings?.keys || {}) } };
  save();
}

export { INTERESTS };
