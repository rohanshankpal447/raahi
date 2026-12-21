// Towns from the retired built-in packs, so trips made before the live switch still open.
export const LEGACY = {
  hadoti: { swm: ['Sawai Madhopur', 26.0, 76.37], bundi: ['Bundi', 25.4385, 75.6372], cor: ['Chittorgarh', 24.8887, 74.6269], kota: ['Kota', 25.18, 75.83], region: 'Rajasthan, India' },
  hampi: { hpt: ['Hosapete', 15.2689, 76.3909], hampi: ['Hampi', 15.335, 76.46], anegundi: ['Anegundi', 15.349, 76.493], badami: ['Badami', 15.918, 75.676], region: 'Karnataka, India' },
  kutch: { bhuj: ['Bhuj', 23.242, 69.6669], dhordo: ['Dhordo', 23.83, 69.66], mandvi: ['Mandvi', 22.8333, 69.35], dholavira: ['Dholavira', 23.887, 70.213], region: 'Gujarat, India' }
};
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Convert an old pack trip to live destinations, renaming town ids everywhere they appear.
export function migrate(trip) {
  const L = LEGACY[trip.packId];
  if (!L || trip.dests) return trip;
  const ids = Object.keys(L).filter(k => k !== 'region');
  const map = Object.fromEntries(ids.map(id => [id, slug(L[id][0])]));
  const used = [...new Set([...(trip.towns || []), ...(trip.nights || []), trip.start?.town, trip.end?.town, ...(trip.events || []).map(e => e.town)].filter(Boolean))];
  trip.dests = used.filter(id => L[id]).map(id => ({ name: L[id][0], lat: L[id][1], lng: L[id][2], region: L[id].region || L.region, type: 'town', label: `${L[id][0]}, ${L.region}` }));
  const m = id => map[id] || id;
  trip.towns = (trip.towns || []).map(m); trip.nights = (trip.nights || []).map(m);
  if (trip.start) trip.start.town = m(trip.start.town);
  if (trip.end) trip.end.town = m(trip.end.town);
  (trip.events || []).forEach(e => e.town = m(e.town));
  trip.pins = {}; trip.skip = [];
  delete trip.packId;
  return trip;
}
