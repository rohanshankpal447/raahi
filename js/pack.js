// Packing list from the trip itself: weather by day, the kinds of places on the plan and the traveller's style.
// This is the quick list that works offline; Claude can tailor it further when the site has it switched on.
const has = (stops, re) => stops.some(s => re.test(s));

export function packList({ days = [], prof = {}, intl = false, flying = false } = {}) {
  const stops = days.flatMap(d => d.stops || []).map(s => String(s).toLowerCase());
  const maxes = days.map(d => d.max).filter(x => x != null), mins = days.map(d => d.min).filter(x => x != null);
  const hot = maxes.length && Math.max(...maxes) >= 32, cold = mins.length && Math.min(...mins) <= 14, freezing = mins.length && Math.min(...mins) <= 3;
  const wet = days.some(d => d.rain != null && (d.rainMode === 'mm' ? d.rain >= 2 : d.rain >= 40));
  const lo = mins.length ? Math.round(Math.min(...mins)) : null, hi = maxes.length ? Math.round(Math.max(...maxes)) : null;
  const n = days.length;
  const G = {};
  const add = (g, item, why) => (G[g] ||= []).push({ item, why });

  add('Clothes', `${Math.min(n, 5)} days of easy outfits${n > 5 ? ', plus laundry soap for a mid-trip wash' : ''}`, `${n} day${n > 1 ? 's' : ''} on the road`);
  add('Clothes', 'Comfortable walking shoes, already broken in', 'Forts, old towns and markets mean a lot of walking');
  if (cold) add('Clothes', freezing ? 'Warm jacket, thermals, cap and gloves' : 'Light fleece or jacket for mornings and nights', `Lows near ${lo} C`);
  if (hot) add('Clothes', 'Loose cotton or linen, a sun hat and sunglasses', `Highs near ${hi} C`);
  if (wet) add('Clothes', 'Compact umbrella or rain jacket, quick-dry shoes', 'Rain is likely on some days');
  if (has(stops, /temple|mandir|dargah|mosque|masjid|gurudwara|gurdwara|church|jain|ghat|monastery|stupa/)) {
    add('For the places you visit', 'Scarf or stole to cover shoulders and head', 'Temples, dargahs and gurudwaras ask for it');
    add('Clothes', 'Slip-on shoes and a pair of socks', 'Shoes come off at shrines; stone floors get hot or cold');
  }
  if (has(stops, /safari|national park|tiger|sanctuary|reserve|ranthambore|jawai|leopard|bird/)) {
    add('For the places you visit', 'Neutral coloured clothes (khaki, olive, brown)', 'Bright colours are discouraged on safaris');
    add('For the places you visit', 'Binoculars and a dust scarf', 'Open safari jeeps are dusty');
  }
  if (has(stops, /trek|hike|peak|summit|waterfall|falls|trail|climb|hill/)) add('For the places you visit', 'Small daypack, grippy shoes and a refillable bottle', 'Trails and climbs on the plan');
  if (has(stops, /lake|boat|beach|river|dam|backwater|fort.*step|stepwell|baori/)) add('For the places you visit', 'Dry bag or zip pouch for phone', 'Boat rides and water edges');
  if (has(stops, /sunrise|sunset|desert|dune|camp/)) add('For the places you visit', 'Torch or headlamp', 'Early starts and evenings out of town');
  if (has(stops, /desert|dune|camp|sam|khuri|thar/)) add('For the places you visit', 'Lip balm, moisturiser and a warm layer for the desert night', 'Deserts are dry and cold after dark');

  add('Health', 'Sunscreen SPF 30 or more', hot ? `Highs near ${hi} C` : 'Long hours outdoors');
  add('Health', 'ORS sachets, antacid and any regular medicines', 'Heat, travel and new food');
  add('Health', 'Hand sanitiser and tissue packs', 'Street food and public washrooms');
  if (prof.diet && /veg|jain|vegan/.test(prof.diet)) add('Health', 'A few dry snacks you trust', `Your ${prof.diet} diet is not always easy on highways`);

  add('Documents and money', 'Photo ID (Aadhaar, driving licence or passport) and copies on your phone', 'Hotels and trains ask for ID');
  if (intl) add('Documents and money', 'Passport, visa printout and travel insurance', 'International trip');
  // Bag rules are the most stressful part of booking for urban Indians (YouGov India 2025). The common
  // domestic economy rule in 2026, and the trap: the cheapest cabin-only fares include no checked bag.
  if (flying && !intl) add('Documents and money', 'Weigh your bags at home: most domestic economy fares allow one 7 kg cabin bag and 15 kg checked', 'The cheapest cabin-only fares include no checked bag, and extra kilos cost less bought online than at the airport. Check your own fare');
  add('Documents and money', 'Some cash in small notes', 'Autos, tips, temple shoe stands and small shops');
  add('Gadgets', 'Power bank and charging cables', 'Maps and photos drain the battery');
  if (has(stops, /fort|palace|view|sunset|sunrise|lake/) || (prof.interests || []).includes('photography')) add('Gadgets', 'Spare memory card', 'Lots of photo stops on this plan');
  if (n >= 3) add('Gadgets', 'Offline maps downloaded for each town', 'Signal drops between towns');

  return { groups: Object.entries(G).map(([name, items]) => ({ name, items })), tip: wet ? 'Keep the rain layer at the top of your bag.' : cold ? 'Layers work better than one heavy jacket: mornings are cold, afternoons warm.' : 'Pack one bag per person you can carry up stairs: many heritage hotels have no lift.' };
}
