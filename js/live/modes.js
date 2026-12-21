// Rough door-to-door model: clear formulas, shown in the Why chips, replaced by live fares where available.
export function modes(kmAir, c) {
  const road = Math.round(kmAir * 1.3);
  const rows = [];
  const a1 = c.hf.airports[0], a2 = c.ht.airports[0];
  if (a1 && a2 && kmAir > 350 && a1.iata !== a2.iata) {
    const air = (a1.km + a2.km) * 1.3;
    const hrs = +(1.5 + kmAir / 650 + 0.5 + air / 40).toFixed(1);
    rows.push({ mode: `Fly ${a1.iata} to ${a2.iata}`, hrs, cost: Math.round(2500 + kmAir * 3.2 + air * 14 / c.n), lost: Math.min(hrs, 10), conv: 4, why: [`About ${Math.round(kmAir)} km in the air at 650 km/h, 1.5 h of airport time, and ${Math.round(air)} km of taxi at each end.`, 'Fare is a rough average for booking 3 to 6 weeks ahead; live fares replace it when a Travelpayouts token is added.'] });
  }
  if (c.hf.stations.length && c.ht.stations.length && road > 60) {
    const hrs = +(road / 52 + 1).toFixed(1), night = hrs >= 7;
    rows.push({ mode: night ? 'Overnight train, 3AC' : 'Train, chair car or 3AC', hrs, cost: Math.round(250 + road * 1.25), lost: night ? 1.5 : hrs, conv: night ? 4 : 3, why: [`About ${road} km by rail at an average 52 km/h including stops, plus 1 h to and from stations.`, night ? 'Long enough to sleep through, so little daylight is lost.' : 'A day train uses daylight hours.', 'Fare is an approximate 3AC fare by distance.'] });
  }
  const bh = +(road / 45 + 0.5).toFixed(1);
  rows.push({ mode: bh >= 7 ? 'Overnight AC sleeper bus' : 'AC bus', hrs: bh, cost: Math.round(road * 1.7), lost: bh >= 7 ? 1.5 : bh, conv: 2, why: [`About ${road} km at 45 km/h average.`, 'Fare is a typical AC sleeper rate by distance.'] });
  const ch = +(road / 50).toFixed(1);
  rows.push({ mode: 'Cab, one way', hrs: ch, cost: Math.round((road * 13 + (ch > 8 ? 600 : 0)) / c.n), lost: Math.min(ch, 10), conv: ch <= 6 ? 5 : 3, why: [`About ${road} km at 50 km/h.`, `About Rs 13 per km for a sedan, split ${c.n} way${c.n > 1 ? 's' : ''}; driver allowance added for long days.`] });
  const cheapest = Math.max(...rows.map(r => r.cost));
  rows.forEach(r => r.saved = cheapest - r.cost);
  return rows;
}
