// What to wear and pack, and how the weather shapes each day: from the weather rows (forecast or the
// same dates last year) and the stops in the plan. Pure, so tests can check it.
// rows: [{ date, town, min, max, rain }], mode: 'forecast' | 'history' (rain is % in a forecast, mm in history).
const has = (plan, re) => plan.days.some(d => d.items.some(it => re.test(`${(it.place?.cat || []).join(' ')} ${it.place?.kind || ''} ${it.place?.name || ''} ${it.title || ''}`)));
const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function wearAdvice(rows, mode, plan, { kids = false } = {}) {
  if (!rows?.length) return { pack: [], days: [] };
  const lo = Math.min(...rows.map(r => r.min)), hi = Math.max(...rows.map(r => r.max));
  const wet = r => r.rain != null && (mode === 'forecast' ? r.rain >= 40 : r.rain >= 2);
  const days = plan.days.length, rainy = rows.filter(wet).length;
  const pack = [];
  const add = (item, why) => pack.push({ item, why });
  // Clothes for the length of the trip: a fresh top a day up to a week, then laundry.
  const n = Math.min(days, 7);
  add(`${n + 1} tops, ${Math.max(2, Math.ceil(n / 2))} bottoms, ${n + 1} sets of socks and innerwear`, days > 7 ? 'One a day for a week; plan a laundry stop after that' : 'One a day, plus a spare');
  if (hi >= 30) add('Breathable cotton or linen, a cap or hat, sunglasses, sunscreen SPF 50', `Up to ${Math.round(hi)}° in the afternoons`);
  if (lo < 5) add('Thermal top and bottom, gloves, woollen cap, a down or heavy jacket', `Down to ${Math.round(lo)}° at night`);
  else if (lo < 12) add('A fleece or light jacket for mornings and evenings', `Mornings around ${Math.round(lo)}°`);
  if (hi - lo >= 14) add('Layers you can peel off by noon', `${Math.round(hi - lo)}° between dawn and afternoon`);
  if (rainy) add('Compact umbrella or rain jacket, quick-dry clothes, a waterproof pouch for the phone', `${rainy} day${rainy > 1 ? 's' : ''} look wet`);
  if (has(plan, /spiritual|temple|mandir|mosque|masjid|gurudwara|church|dargah|monastery|shrine/i)) add('Clothes that cover shoulders and knees, slip-on shoes, socks for hot temple floors', 'Temples and shrines on the plan');
  if (has(plan, /wildlife|safari|national park|sanctuary|tiger/i)) add('Neutral colours (khaki, olive, beige), a scarf or buff for dust, binoculars', 'Safari or wildlife on the plan');
  if (has(plan, /trek|hike|trail|adventure|peak|viewpoint|waterfall|fort/i)) add('Walking shoes with good grip, a small day pack, 1 litre water bottle', 'Climbs, forts or trails on the plan');
  if (has(plan, /beach|island|snorkel|swim/i)) add('Swimwear, flip-flops, a quick-dry towel, reef-safe sunscreen', 'Beach time on the plan');
  if (kids) add('A change of clothes in the day bag for each child', 'Travelling with kids');

  // Each day: early starts in the cold, hot middays, rain, and what to do about them.
  const byDate = new Map(rows.map(r => [r.date, r]));
  const out = [];
  plan.days.forEach((d, i) => {
    const w = byDate.get(d.date); if (!w) return;
    const stops = d.items.filter(it => it.place && it.kind !== 'travel');
    const early = stops.find(it => it.s < toMin('08:00'));
    const outdoorNoon = stops.filter(it => it.s >= toMin('12:00') && it.s < toMin('16:00') && /nature|wildlife|adventure|viewpoint|fort|trek|beach|garden|park/i.test(`${(it.place.cat || []).join(' ')} ${it.place.name}`));
    const indoor = stops.filter(it => /museum|palace|gallery|temple|market|cafe/i.test(`${(it.place.cat || []).join(' ')} ${it.place.name}`));
    const lines = [];
    if (early && w.min < 14) lines.push(`${early.place.name} at ${hhmm(early.s)} in about ${Math.round(w.min)}°: wear a warm layer you can take off later.`);
    if (w.max >= 34 && outdoorNoon.length) lines.push(`${outdoorNoon.map(x => x.place.name).join(' and ')} fall${outdoorNoon.length > 1 ? '' : 's'} in the heat (${Math.round(w.max)}°): carry water, find shade, or swap with an indoor stop.`);
    else if (w.max >= 34) lines.push(`Hot afternoon (${Math.round(w.max)}°): the plan keeps middays light; rest indoors from about 13:00 to 16:00.`);
    if (wet(w)) lines.push(indoor.length ? `Rain likely: if it pours, do ${indoor[0].place.name} first and move open-air stops later.` : 'Rain likely: keep the umbrella in the day bag; roads to viewpoints can be slippery.');
    if (!lines.length && w.max >= 18 && w.max <= 30 && !wet(w)) lines.push('Pleasant all day: good for walking between nearby stops.');
    out.push({ day: i + 1, date: d.date, town: w.town, lines });
  });
  return { pack, days: out, lo, hi, history: mode !== 'forecast' };
}
