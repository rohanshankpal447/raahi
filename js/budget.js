// Rough trip budget in rupees: stays by the traveller's stay style, food per person per day,
// local rides from the map's legs, and a small allowance for ticketed sights. A planning guide, not a quote.
export const BANDS = {
  budget: { room: 1800, food: 600, label: 'simple stays' },
  mid: { room: 4500, food: 1200, label: 'comfortable hotels' },
  premium: { room: 12000, food: 3000, label: 'special stays' }
};

// days: [{ stops: [{ kind, place }], legs: [{ cost }] }]
export function tripBudget({ days = [], travellers = 1, band = 'mid', transfers = [] } = {}) {
  const b = BANDS[band] || BANDS.mid, n = Math.max(1, +travellers || 1);
  const nights = Math.max(0, days.length - 1), rooms = Math.ceil(n / 2);
  const stays = nights * rooms * b.room;
  const food = days.length * n * b.food;
  const rides = Math.round(days.flatMap(d => d.legs || []).reduce((t, l) => t + (l.cost || 0), 0) * Math.ceil(n / 4));
  const sights = days.flatMap(d => d.stops || []).filter(s => s.kind !== 'stay' && s.kind !== 'travel' && !s.eat && s.kind !== 'meal').length;
  const tickets = sights * n * 150;
  const cars = Math.ceil(n / 4), moveKm = Math.round(transfers.reduce((t, x) => t + (+x.km || 0), 0));
  const moves = Math.round(moveKm * 13 / 100) * 100 * cars;
  const total = stays + food + rides + tickets + moves;
  return {
    total, perPerson: Math.round(total / n), nights, rooms,
    lines: [
      ['Stays', stays, `${nights} night${nights === 1 ? '' : 's'} × ${rooms} room${rooms > 1 ? 's' : ''} at about ₹${b.room.toLocaleString('en-IN')} (${b.label})`],
      ['Food', food, `${n} × ${days.length} day${days.length > 1 ? 's' : ''} at about ₹${b.food.toLocaleString('en-IN')} a day each`],
      ['Local rides', rides, `From the map's legs${n > 4 ? `, ${Math.ceil(n / 4)} cars` : ''}`],
      ...(moveKm ? [['Between towns', moves, `${transfers.map(x => `${x.from} to ${x.to}`).join(', ')}: about ${moveKm} km by cab at ₹13 a km${cars > 1 ? `, ${cars} cars` : ''}; a train or bus costs less`]] : []),
      ['Entry tickets', tickets, `${sights} stop${sights === 1 ? '' : 's'}, about ₹150 each per person`]
    ]
  };
}
