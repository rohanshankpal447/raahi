// Food in your own words: "spicy laal maas with a lake view", "cheap rooftop beer and momos",
// "quiet cafe with good coffee to work". The text becomes a diet, cuisines, dishes, kind of place and
// vibe, which then rank the live restaurant list and build the live searches. No AI needed.

// Cuisine themes a traveller can tap. `tags` match OpenStreetMap and Google cuisine words.
export const THEMES = [
  ['local', 'Local food', /regional|rajasthani|marwari|gujarati|punjabi|bengali|kerala|malabar|chettinad|goan|konkani|maharashtrian|kashmiri|hyderabadi|awadhi|bihari|odia|assamese|naga|thali|indian/],
  ['north_indian', 'North Indian', /north indian|punjabi|mughlai|tandoor|indian/],
  ['south_indian', 'South Indian', /south indian|udupi|kerala|chettinad|andhra|tamil|karnataka|dosa|idli/],
  ['mughlai', 'Mughlai and kebabs', /mughlai|kebab|kabab|biryani|awadhi|hyderabadi|barbecue|grill|tandoor/],
  ['street', 'Street food', /street|chaat|snack|fast food|pav|momo|roll|samosa|kachori/],
  ['asian', 'Chinese and Asian', /chinese|asian|tibetan|momo|thai|japanese|sushi|korean|vietnamese|noodle|pan asian|indo chinese|dim sum/],
  ['italian', 'Italian', /italian|pizza|pasta/],
  ['mexican', 'Mexican', /mexican|tex mex|taco|burrito/],
  ['continental', 'Continental', /continental|european|french|american|international|burger|steak|grill|sandwich/],
  ['middle_eastern', 'Middle Eastern', /lebanese|arab|middle eastern|turkish|shawarma|falafel|persian|mediterranean/],
  ['seafood', 'Seafood', /seafood|fish|prawn|crab|coastal|malvani|goan/],
  ['cafe', 'Cafes and coffee', /cafe|coffee|tea|bakery|breakfast|brunch/],
  ['dessert', 'Sweets and desserts', /dessert|sweets|ice cream|bakery|cake|kulfi|mithai|gelato/],
  ['bar', 'Bars and drinks', /bar|pub|brewery|wine|cocktail|beer/]
];
const THEME = Object.fromEntries(THEMES.map(([id, label, re]) => [id, { label, re }]));
export const themeLabel = id => THEME[id]?.label || id;

// Dishes and words to what they say about the meal. diet: 'nonveg' leans to meat or fish, 'veg' to veg.
const DISH = [
  [/laal maas|lal maas|safed maas|jungli maas/, ['local', 'north_indian'], 'nonveg', 'laal maas'],
  [/dal baati|daal baati|churma|gatte|ker sangri|pyaaz kachori|mirchi vada/, ['local'], 'veg', 'Rajasthani'],
  [/biryani|biriyani/, ['mughlai'], 'nonveg', 'biryani'],
  [/kebab|kabab|tikka|seekh|tandoori chicken|galouti|shami/, ['mughlai'], 'nonveg', 'kebabs'],
  [/butter chicken|chicken|mutton|lamb|goat|keema|nihari|rogan josh|meat|non ?veg/, [], 'nonveg', ''],
  [/fish|prawn|shrimp|crab|lobster|seafood|squid|calamari|oyster/, ['seafood'], 'nonveg', 'seafood'],
  [/steak|ribs|pork|bacon|ham\b|sausage/, ['continental'], 'nonveg', ''],
  [/egg|omelette|omelet|anda/, [], 'egg', ''],
  [/thali/, ['local'], 'veg', 'thali'],
  [/dosa|idli|vada|uttapam|sambar|appam|filter coffee/, ['south_indian'], '', 'South Indian'],
  [/chole|paneer|naan|kulcha|dal makhani|paratha|rajma/, ['north_indian'], 'veg', ''],
  [/chaat|pani ?puri|golgappa|bhel|pav bhaji|vada pav|kachori|samosa|street food/, ['street'], 'veg', 'chaat'],
  [/momo|thukpa/, ['asian', 'street'], '', 'momos'],
  [/noodle|manchurian|fried rice|dim sum|dumpling|hakka|chinese/, ['asian'], '', ''],
  [/sushi|ramen|japanese|tempura|udon/, ['asian'], '', 'Japanese'],
  [/thai|pad thai|green curry|tom yum/, ['asian'], '', 'Thai'],
  [/pizza|pasta|risotto|lasagna|italian|gelato/, ['italian'], '', 'Italian'],
  [/taco|burrito|nacho|quesadilla|mexican|enchilada/, ['mexican'], '', 'Mexican'],
  [/burger|fries|sandwich|continental|american/, ['continental'], '', ''],
  [/shawarma|falafel|hummus|lebanese|mezze|kunafa/, ['middle_eastern'], '', 'Middle Eastern'],
  [/coffee|latte|cappuccino|espresso|cafe|café/, ['cafe'], '', 'coffee'],
  [/\btea\b|chai|masala chai/, ['cafe'], '', 'chai'],
  [/breakfast|brunch|pancake|waffle|poha|croissant/, ['cafe'], '', 'breakfast'],
  [/dessert|sweet|ice ?cream|kulfi|cake|pastry|mithai|lassi|falooda|jalebi|rabri|ghewar/, ['dessert'], 'veg', 'desserts'],
  [/beer|cocktail|wine|whisky|drinks|pub|brewery|\bbar\b/, ['bar'], '', 'drinks']
];

const DIET = [
  [/non[\s-]?veg|meat lover|carnivore/, 'nonveg'],
  [/\bjain\b|no onion|without onion|no garlic/, 'jain'],
  [/\bvegan\b|plant based|no dairy/, 'vegan'],
  [/eggetarian|eggs? (are )?(ok|okay|fine)/, 'eggetarian'],
  [/pure veg|vegetarian|\bveg only|\bveggie|no meat|\bveg\b/, 'vegetarian'],
  [/\bhalal\b/, 'halal']
];

const VIBES = [
  ['rooftop', 'Rooftop', /roof ?top|terrace|on the roof/],
  ['view', 'With a view', /view|sunset|lake ?side|lake view|overlook|riverside|sea ?view|beach/],
  ['romantic', 'Romantic', /romantic|date|anniversary|candle/],
  ['family', 'Family friendly', /family|kids|children|parents|elderly/],
  ['quiet', 'Quiet', /quiet|calm|peaceful|work|laptop|wifi|wi-fi|read/],
  ['music', 'Live music', /live music|band|music|dj|ghazal|folk/],
  ['outdoor', 'Outdoor seating', /outdoor|garden|open air|al fresco|courtyard/],
  ['heritage', 'Heritage setting', /heritage|haveli|palace|old city|royal/],
  ['fine', 'Fine dining', /fine dining|upscale|fancy|luxury|special occasion|celebrat/],
  ['budget', 'Cheap and good', /cheap|budget|affordable|inexpensive|pocket|under ₹?\d+|value/],
  ['spicy', 'Spicy', /spicy|hot and|fiery|teekha|mirchi/],
  ['mild', 'Mild', /mild|not spicy|less spicy|no spice|bland/],
  ['quick', 'Quick', /quick|fast|grab|on the go|takeaway|take away/],
  ['late', 'Open late', /late night|after midnight|midnight|open late|late dinner/],
  ['authentic', 'Authentic local', /authentic|local favou?rite|where locals|traditional|homestyle|home style|dhaba/]
];

// text -> { diet, themes, dishes, vibes, budget, summary[], query }
export function parseCrave(text = '', base = {}) {
  const t = ` ${String(text).toLowerCase()} `;
  const out = { text: String(text).trim(), diet: base.diet && base.diet !== 'any' ? base.diet : null, themes: new Set(base.themes || []), dishes: [], vibes: new Set(), lean: '' };
  const said = DIET.find(([re]) => re.test(t));
  if (said) out.diet = said[1];
  for (const [re, themes, lean, label] of DISH) {
    if (!re.test(t)) continue;
    themes.forEach(x => out.themes.add(x));
    if (label && !out.dishes.includes(label)) out.dishes.push(label);
    if (lean === 'nonveg' && !out.lean) out.lean = 'nonveg';
    if (lean === 'veg' && !out.lean) out.lean = 'veg';
  }
  for (const [id, , re] of THEMES) if (new RegExp(`\\b${id.replace('_', '[ _]')}\\b`).test(t)) out.themes.add(id);
  VIBES.forEach(([id, , re]) => { if (re.test(t)) out.vibes.add(id); });
  // "Non-veg" said outright, or meat dishes named, makes a non-veg leaning unless a diet rules it out.
  if (!out.diet && out.lean === 'nonveg') out.diet = 'nonveg';
  out.themes = [...out.themes]; out.vibes = [...out.vibes];
  out.summary = [
    out.diet ? DIET_LABEL[out.diet] : '',
    ...out.dishes, ...out.themes.filter(x => !out.dishes.some(d => THEME[x].label.toLowerCase().includes(d.toLowerCase()))).map(themeLabel),
    ...out.vibes.map(v => VIBES.find(x => x[0] === v)[1])
  ].filter(Boolean);
  return out;
}

export const DIET_LABEL = { any: 'Anything', nonveg: 'Non-veg', halal: 'Halal', vegetarian: 'Vegetarian', eggetarian: 'Veg, eggs fine', jain: 'Jain', vegan: 'Vegan' };
const NONVEG = /chicken|mutton|meat|kebab|kabab|biryani|mughlai|barbecue|bbq|grill|steak|seafood|fish|burger|tandoor|non ?veg|shawarma|wings|pork/;

// How well one place fits what was asked. Returns { s, why[] }.
export function craveScore(r, want) {
  if (!want) return { s: 0, why: [] };
  const words = `${(r.cuisine || []).join(' ')} ${r.kind || ''} ${r.name || ''}`.toLowerCase();
  let s = 0; const why = [];
  for (const id of want.themes || []) if (THEME[id]?.re.test(words)) { s += 2; why.push(themeLabel(id)); }
  for (const d of want.dishes || []) if (words.includes(d.toLowerCase().split(' ')[0])) { s += 1.5; why.push(d); }
  if (want.diet === 'nonveg') { if (r.veg === 'only') s -= 4; else if (NONVEG.test(words)) { s += 1.5; why.push('non-veg dishes'); } }
  if (want.diet === 'halal') { if (r.halal) { s += 2.5; why.push('halal'); } }
  if ((want.themes || []).includes('cafe') && r.kind === 'Cafe') s += 1;
  if ((want.themes || []).includes('bar') && /Bar|Pub/.test(r.kind || '')) s += 1.5;
  const v = new Set(want.vibes || []);
  if (v.has('rooftop') && /roof ?top|terrace/i.test(r.name || '')) { s += 2; why.push('rooftop'); }
  if (v.has('view') && /view|lake|sagar|river|ghat|sunset|terrace|roof/i.test(r.name || '')) { s += 1; why.push('view in the name'); }
  if (v.has('outdoor') && r.outdoor) { s += 1.2; why.push('outdoor seating'); }
  if (v.has('quiet') && (r.wifi || r.kind === 'Cafe')) { s += 1; if (r.wifi) why.push('wifi'); }
  if (v.has('heritage') && /haveli|mahal|palace|heritage|garh|kothi/i.test(r.name || '')) { s += 1.5; why.push('heritage name'); }
  if (v.has('budget') && r.price != null) s += r.price <= 1 ? 1.5 : r.price >= 3 ? -1.5 : 0;
  if (v.has('fine') && r.price != null) s += r.price >= 3 ? 1.5 : -0.5;
  if (v.has('authentic') && /dhaba|bhojnalaya|thali|mess|local/i.test(words)) { s += 1; why.push('local kitchen'); }
  if (v.has('quick') && /Quick bite|Fast food|Cafe/.test(r.kind || '')) s += 0.8;
  return { s, why: [...new Set(why)].slice(0, 3) };
}

// The words a live search engine should get, e.g. "rooftop non veg laal maas restaurant with a view near Bundi".
const QWORD = { local: 'local', north_indian: 'North Indian', south_indian: 'South Indian', mughlai: 'Mughlai', street: 'street food', asian: 'Asian', italian: 'Italian', mexican: 'Mexican', continental: 'continental', middle_eastern: 'Middle Eastern', seafood: 'seafood' };
export function craveQuery(want, town = '') {
  const near = town ? ` near ${town}` : '';
  if (!want) return `restaurants${near}`;
  const v = new Set(want.vibes || []), th = want.themes || [];
  const pre = [['rooftop', 'rooftop'], ['romantic', 'romantic'], ['budget', 'cheap'], ['fine', 'fine dining'], ['authentic', 'authentic'], ['family', 'family'], ['quiet', 'quiet']].filter(([k]) => v.has(k)).map(x => x[1]);
  const diet = want.diet === 'nonveg' ? 'non veg' : want.diet === 'vegetarian' ? 'pure veg' : ['halal', 'jain', 'vegan'].includes(want.diet) ? want.diet : '';
  const what = want.dishes?.length ? want.dishes.slice(0, 2) : th.map(x => QWORD[x]).filter(Boolean).slice(0, 2);
  const kind = th.includes('bar') ? 'bar' : th.includes('cafe') ? 'cafe' : th.includes('dessert') ? 'dessert shop' : 'restaurant';
  const post = [v.has('view') ? 'with a view' : '', v.has('outdoor') ? 'with outdoor seating' : '', v.has('music') ? 'with live music' : '', v.has('late') ? 'open late' : ''].filter(Boolean);
  const words = [...pre, diet, ...what, kind, ...post].filter(Boolean);
  return `${[...new Set(words)].join(' ')}${near}`.replace(/\s+/g, ' ').trim();
}

