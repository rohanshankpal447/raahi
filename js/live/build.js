// Builds a plan-ready destination on demand from live sources, in the shape the planner expects.
// Sources: OpenStreetMap (places, hours), Wikivoyage (what travellers rate), Wikipedia (photos, blurbs),
// Google Places when a key is added (ratings, reviews, hours), Claude when a key is added (tips, durations).
import * as osm from './osm.js';
import * as wv from './wikivoyage.js';
import * as wiki from './wiki.js';
import * as wd from './wikidata.js';
import * as gp from './google.js';
import { parseOsm, parseText } from './hours.js';
import { sunTable, km as dist, searchPlaces, hilly } from './geo.js';
import { roadRoute } from './route.js';
import { aiTask } from './aitask.js';
import { googleKey, isOn } from '../connectors.js';
import { today, slug } from '../ui.js';
import { BIG_PARK } from '../booking.js';

const VERSION = 4;
// If OpenStreetMap's servers fail, skip them for five minutes so other towns load fast.
let osmFailAt = 0;
const osmDown = () => Date.now() - osmFailAt < 3e5;
const osmFailed = () => { osmFailAt = Date.now(); };
const TTL = 14 * 864e5;
const CACHE = 'raahi.cache';

export { slug } from '../ui.js';
export const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(the|of|and|shri|sri|shree|ji)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
export function same(a, b) {
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  const cx = x.replace(/ji\b/g, '').replace(/ /g, ''), cy = y.replace(/ji\b/g, '').replace(/ /g, '');
  if (cx === cy) return true;
  if (Math.min(cx.length, cy.length) >= 6 && (cx.includes(cy) || cy.includes(cx))) return true;
  // Words match when equal or when one spelling extends the other (Vijay and Vijaya, Chittor and Chittorgarh).
  const A = [...new Set(x.split(' '))], B = [...new Set(y.split(' '))];
  const eq = (u, v) => u === v || (Math.min(u.length, v.length) >= 5 && (u.startsWith(v) || v.startsWith(u)));
  const inter = A.filter(u => B.some(v => eq(u, v))).length;
  return inter / (A.length + B.length - inter) >= 0.6;
}

// Cache in its own key so trips and profiles stay small in backups.
function cacheGet(k) {
  try { const c = JSON.parse(localStorage.getItem(CACHE) || '{}'); const v = c[k]; return v && Date.now() - v.t < (v.ttl || TTL) && v.ver === VERSION ? v.v : null; } catch { return null; }
}
function cachePut(k, v, ttl = TTL) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE) || '{}');
    c[k] = { t: Date.now(), ver: VERSION, ttl, v };
    const keys = Object.keys(c).sort((a, b) => c[b].t - c[a].t);
    keys.slice(16).forEach(x => delete c[x]);
    localStorage.setItem(CACHE, JSON.stringify(c));
  } catch { /* storage full: carry on without cache */ }
}
export function clearCache() { try { localStorage.removeItem(CACHE); } catch {} }

// What kind of place is it, how long, and when is it best?
export function classify(name, tags = {}, gtypes = [], desc = '', more = '') {
  const n = `${name || ''} ${desc || ''}`.toLowerCase();
  const t = tags, g = gtypes.join(' ');
  const has = re => re.test(n);
  const r = { cat: [], dur: 1, best: null, kind: null, why: '' };
  const add = c => { if (!r.cat.includes(c)) r.cat.push(c); };
  if (has(/national park|tiger reserve|sanctuary|safari|wildlife|reserve forest|\breserve$/) || t.boundary === 'protected_area' && /^(2|4)$/.test(t.protect_class || '') || g.includes('national_park')) {
    add('wildlife'); add('nature'); r.dur = 3.5;
    if (has(/bird/)) { r.best = 'morning'; r.dur = 2.5; r.why = 'Birds are most active early'; }
    // Jeep slots and permits are for national parks and tiger reserves; a wildlife sanctuary is usually a morning drive or walk of a couple of hours.
    else if (has(/national park|tiger reserve|safari|jeep|canter/) || t.protect_class === '2' || g.includes('national_park')) { r.kind = 'safari'; r.slots = [['06:30', '10:00'], ['14:30', '18:00']]; r.permit = true; r.why = 'Drive times shown are typical park slots: confirm on the official booking site'; return r; }
    else { r.best = 'morning'; r.dur = 2; r.why = 'A wildlife sanctuary: mornings give the best chance of sightings. Duration assumed'; }
  } else if (t.tourism === 'zoo' || g.includes('zoo')) { add('wildlife'); r.dur = 2; r.best = 'morning'; }
  // A place inside a fort (its description mentions the fort) is not itself a fort visit.
  if (/fort|qila|kila|castle|\bdurg\b/i.test(name) || /^(hill )?(fort|castle)/i.test(desc) || /^\w+garh$/i.test(name.trim()) || /castle|fort/.test(t.historic || '')) { add('heritage'); add('photography'); r.dur = Math.max(r.dur, 2); r.best ||= 'morning'; r.why ||= 'Forts are hot and shadeless by noon: go early'; }
  if (has(/palace|mahal|haveli|niwas/) || t.historic === 'palace') { add('heritage'); add('art'); r.dur = Math.max(r.dur, 1.5); }
  if (has(/stepwell|baori|baoli|bawdi|vav\b|kund/) || t.historic === 'stepwell') { add('heritage'); add('photography'); r.dur = Math.max(r.dur, 0.75); }
  if (/ruins|archaeological_site|monument|memorial|tomb|city_gate/.test(t.historic || '') || has(/ruins|chhatri|cenotaph|tomb|memorial|gate|darwaza|pol\b|stupa/)) { add('heritage'); r.dur = Math.max(r.dur, 1); }
  if (t.tourism === 'museum' || has(/museum|sangrahalaya/) || g.includes('museum')) { add('heritage'); add('art'); r.dur = Math.max(r.dur, 1.5); r.best ||= 'afternoon'; r.why ||= 'Indoors: a good use of the hot hours'; }
  if (t.tourism === 'gallery' || has(/gallery|chitrashala|art centre|art center/) || g.includes('art_gallery')) { add('art'); r.dur = Math.max(r.dur, 1); }
  if (t.amenity === 'place_of_worship' || has(/temple|mandir|masjid|mosque|church|cathedral|basilica|chapel|convent|abbey|shrine|synagogue|igreja|gurudwara|gurdwara|dargah|monastery|gompa|math\b|jain/) || /place_of_worship|hindu_temple|church|mosque/.test(g)) { add('spiritual'); r.dur = Math.max(r.dur, 0.75); r.best ||= 'morning'; }
  if (has(/ghat|aarti/)) { add('spiritual'); add('photography'); r.best = 'evening'; r.why = 'Ghats come alive in the evening'; }
  if (t.tourism === 'viewpoint' || t.natural === 'peak' || has(/viewpoint|view point|sunset point|sunrise point|\bpoint\b|peak|hill top|hilltop/) || (/\bhill\b/.test((name || '').toLowerCase()) && !has(/temple|fort|palace|garden|station/))) {
    add('nature'); add('photography'); r.dur = Math.max(r.dur, 0.75);
    r.best = has(/sunrise/) ? 'sunrise' : 'sunset'; r.why = has(/sunrise/) ? 'Named for its sunrise' : 'Views are best in the low evening light';
  }
  if (t.natural === 'waterfall' || t.waterway === 'waterfall' || has(/falls|waterfall|jharna|prapat/)) { add('nature'); add('adventure'); r.dur = Math.max(r.dur, 1.5); r.best ||= 'morning'; r.why ||= 'Waterfalls in India run strongest from July to October'; }
  if (t.natural === 'beach' || has(/beach/)) { add('nature'); r.dur = Math.max(r.dur, 1.5); r.best = 'sunset'; }
  if (has(/lake|sagar|sarovar|talab|talao|jheel|tal\b|reservoir/) || t.natural === 'water') { add('nature'); add('photography'); r.dur = Math.max(r.dur, 0.75); r.best ||= 'sunset'; r.why ||= 'Lakes are prettiest at sunset'; }
  if (t.natural === 'cave_entrance' || has(/cave|gufa/)) { add('heritage'); add('adventure'); r.dur = Math.max(r.dur, 1.5); }
  if (/park|garden|nature_reserve/.test(t.leisure || '') || has(/garden|bagh|park\b/)) { add('nature'); r.dur = Math.max(r.dur, 1); r.best ||= 'morning'; }
  if (has(/market|bazaar|bazar|haat/) || g.includes('market')) { add('shopping'); add('food'); r.dur = 1.5; r.best = 'evening'; r.why = 'Markets are liveliest after sunset'; }
  if (has(/trek|rafting|paragliding|zipline|zip line|adventure/)) add('adventure');
  if (!r.cat.length) {
    // Nothing in the name or tags: read the longer description, then fall back by kind of word.
    const m = (more || '').toLowerCase().slice(0, 400);
    if (m && !classify._inner) { classify._inner = true; try { const r2 = classify(name, tags, gtypes, `${desc} ${m}`); if (r2.cat.length) return r2; } finally { classify._inner = false; } }
    const all = `${n} ${m}`;
    if (/archaeolog|monument|ruin|heritage|historic|century|dynasty|empire|architect|statue|sculpture|monolith|enclosure|\bbath\b|pavilion|mandapa|structure|pushkarani|built|square|plaza|praca|piazza|street|quarter|old town|tower|bridge|lighthouse|cenotaph|landmark/.test(all)) add('heritage');
    else if (/river|gorge|valley|forest|island|nature|wildlife|bird|sea|coast|dune|desert|rann|salt|wetland|mangrove/.test(all)) add('nature');
    else add(t.tourism === 'attraction' ? 'heritage' : 'heritage');
  }
  return r;
}

// Which Wikipedia articles near a town are places to visit.
const WP_DROP = /\b(village|census town|city in|town in|city of|district|tehsil|taluka|municipality|municipal|neighbourhood|neighborhood|suburb|locality|human settlement|princely state|constituency|railway station|railway junction|metro station|bus (station|stand|terminal)|airport|school|college|university|institute|hospital|company|festival|fair|tv |radio|broadcast|newspaper|stadium|cricket ground|road|highway|street|river|canal|mine|power (plant|station)|cantonment|office|bank|club|hotel|shopping mall|cinema|court|police|prison|jail|legislat|geological|census|sports|polo)\b/i;
const WP_KEEP = /\b(fort|palace|mahal|haveli|temple|mandir|mosque|masjid|church|cathedral|basilica|gurdwara|dargah|monastery|gompa|stupa|tomb|mausoleum|cenotaph|chhatri|memorial|monument|stepwell|baori|baoli|kund|lake|reservoir|sagar|garden|park|sanctuary|reserve|waterfall|falls|cave|beach|museum|gallery|zoo|hill|peak|viewpoint|ghat|market|bazaar|heritage|archaeolog|ruins|gate|darwaza|observatory|astronomical|national park|island|dam|castle|square|landmark|tourist attraction|old town|shrine)\b/i;
// A town named after its fort (Kumbhalgarh, Golconda): the article with the town's own name is the fort, and it is the main sight.
const SAME_NAME_SIGHT = /\b(fort|fortress|palace|temple|monument|castle|stepwell|caves?|ruins|citadel|shrine|monastery|stupa)\b/i;
export function wpIsSight(title, desc, townName) {
  if (norm(title) === norm(townName)) return SAME_NAME_SIGHT.test(desc || '') && !/^\W*(?:a |the )?(?:\w+ )?(?:city|town|village|municipality|tehsil|district|hill station|census town|neighbourhood|suburb)\b/i.test(desc || '');
  if (/\b(diocese|archdiocese|eparchy|deanery|parish of|bishopric)\b/i.test(title)) return false;
  if (/^(list of|hill forts of|history of|culture of|tourism in|geography of|economy of|siege of|battle of|sack of|treaty of|massacre)\b/i.test(title) || /world heritage site.*(group|serial)|group of/i.test(desc)) return false;
  if (WP_DROP.test(desc)) return false;
  return WP_KEEP.test(`${title} ${desc}`);
}
// Wikipedia sometimes has an article's coordinates wrong (a Kerala park pinned inside Udaipur): an article that says it is in another Indian state is not here.
const STATES = ['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar', 'Chandigarh', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry', 'Sri Lanka', 'Nepal', 'Bangladesh', 'Pakistan', 'Bhutan'];
const STATE_RX = new RegExp(`\\b(?:in|state of)\\s+(?:the\\s+)?(?:Indian\\s+)?(?:state\\s+of\\s+)?(${STATES.join('|')})\\b|\\b(${STATES.join('|')})(?:\\s+[Ss]tate|,\\s*India)\\b`, 'g');
export function elsewhere(intro, townRegion) {
  if (!intro || !townRegion) return false;
  const named = new Set([...String(intro).matchAll(STATE_RX)].map(m => m[1] || m[2]));
  if (!named.size) return false;
  const home = STATES.filter(st => String(townRegion).includes(st));
  if (!home.length && !/india/i.test(townRegion)) return false;
  if (home.some(st => String(intro).includes(st))) return false;
  return ![...named].some(st => home.includes(st));
}
// Wikipedia adds a place after a comma to tell articles apart (Taragarh Fort, Bundi): drop it for display.
const cleanTitle = (title, townName, desc = '') => {
  const t = title.replace(/\s*\([^)]*\)$/, '').replace(/,\s*[^,]+$/, '').trim();
  // "Kumbhalgarh" the fort reads as "Kumbhalgarh Fort" next to the town of the same name.
  if (townName && norm(t) === norm(townName)) { const k = (String(desc).match(SAME_NAME_SIGHT) || [])[1]; if (k) return `${t} ${/fortress|citadel/i.test(k) ? 'Fort' : k[0].toUpperCase() + k.slice(1).toLowerCase()}`; }
  return t;
};

const DEFAULT_HOURS = { heritage: ['09:00', '17:30'], art: ['10:00', '17:00'], spiritual: ['06:00', '20:00'], nature: ['06:00', '18:30'], wildlife: ['06:00', '18:00'], shopping: ['10:00', '21:30'], food: ['11:00', '22:30'], adventure: ['08:00', '17:30'], photography: ['06:00', '19:00'] };

function scoreCand(c) {
  let s = 0;
  if (c.wikidata || c.wikipedia) s += 1;
  if (c.wpLength) s += Math.min(2, c.wpLength / 9000); // a long article marks a landmark
  else if (c.links) s += Math.min(1.2, c.links / 12);
  if (c.wv) s += c.wvType === 'see' ? 1.6 : 1.2;
  if (c.ai) s += 1.3 - Math.min(0.9, (c.aiRank || 0) * 0.08);
  if (c.tags?.tourism === 'attraction') s += 0.4;
  if (/castle|fort|palace/.test(c.tags?.historic || '')) s += 0.4;
  if (c.reviews) s += Math.min(3, Math.log10(c.reviews + 1) - 1) + (c.rating >= 4.5 ? 0.4 : 0) - (c.rating && c.rating < 3.8 ? 1 : 0);
  if (c.photo) s += 0.2;
  return s;
}

// Words that many places share, so they never prove two names are the same place.
const GENERIC = new Set(['mahal', 'palace', 'temple', 'mandir', 'fort', 'lake', 'museum', 'garden', 'park', 'hill', 'church', 'masjid', 'mosque', 'kund', 'sagar', 'gate', 'tower', 'market', 'bazaar', 'beach', 'falls', 'cave', 'caves', 'tomb', 'house', 'square', 'national', 'old', 'new', 'great', 'royal', 'shri', 'shree', 'sri']);
// Not places a traveller visits, even when a map or guide lists them.
const JUNK = /\b(hospital|clinic|post office|police|bank|atm|embassy|consulate|school|college|university|office|petrol|fuel|bus stand|bus stop|railway station|airport|utsav|festival|fair|shop|store|showroom|agency|rental|climbing gym|stadium|cricket ground|vidhan bhavan|vidhan sabha|legislative assembly|secretariat|high court|district court|collectorate|cantonment)\b/i;
const COUNTRY = /^(united states|united kingdom|india|china|japan|france|germany|italy|spain|portugal|canada|australia|russia|brazil|netherlands|belgium|switzerland|austria|ireland)$/i;
// A category, not a place: "Hindu temples", "Tibetan Buddhist temple", "Waterfall".
const NO_NAME = /^(the\s+)?((hindu|buddhist|tibetan|jain|sikh|christian|muslim|local|famous)\s+)*(temples?|monaster(y|ies)|gompas?|churche?s?|mosques?|gurudwaras?|shrines?|waterfalls?|lakes?|villages?|forts?|museums?|viewpoints?|view points?|caves?|parks?|gardens?|markets?)$/i;
const isJunk = name => !name || JUNK.test(name) || COUNTRY.test(name.trim()) || NO_NAME.test(name.trim());

// One town: candidates from every source, merged by name and distance.
export async function buildTown(town, onStep = () => {}) {
  const key = `town:${slug(town.name)}:${town.lat.toFixed(2)},${town.lng.toFixed(2)}:${googleKey() && isOn('maps', 'googleplaces') ? 'g' : ''}:${isOn('maps', 'aiguide') ? 'a' : ''}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const radius = /city|county|district|state_district|region|administrative|national_park|protected_area/.test(town.type) ? 25000 : /village|hamlet/.test(town.type) ? 12000 : 18000;
  onStep(`Reading Wikipedia, Wikivoyage and OpenStreetMap for ${town.name}`);
  const useG = googleKey() && isOn('maps', 'googleplaces');
  const budget = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
  const [wpn, o, art, g1, g2, hub, wds] = await Promise.allSettled([
    isOn('maps', 'wikivoyage') ? wiki.nearby(town.lat, town.lng, 10000) : Promise.resolve([]),
    isOn('maps', 'osm') && !osmDown() ? budget(osm.sights(town.lat, town.lng, Math.min(radius, 15000)), 12000).catch(e => { osmFailed(); throw e; }) : Promise.reject(new Error('skipped')),
    isOn('maps', 'wikivoyage') ? wv.article(town.name) : Promise.resolve(null),
    useG ? gp.textSearch(`top tourist attractions in ${town.name} ${town.region || ''}`, town) : Promise.resolve([]),
    useG ? gp.textSearch(`hidden gems and local favourite places in ${town.name}`, town) : Promise.resolve([]),
    wd.hubs(town.lat, town.lng).catch(() => budget(osm.hubs(town.lat, town.lng), 20000)),
    isOn('maps', 'wikivoyage') ? wd.sights(town.lat, town.lng, Math.round(radius / 1000)) : Promise.resolve([])
  ]);
  const notes = [];
  const cands = [];
  const near = (c, lat, lng, m) => c.lat != null && lat != null && dist(c, { lat, lng }) * 1000 < m;
  // Same name: within 6 km if they share a distinctive word (a fort can be 3 km long), else 1.5 km.
  const distinct = (a, b) => norm(a).split(' ').some(w => w.length >= 5 && !GENERIC.has(w) && norm(b).split(' ').some(v => v.startsWith(w.slice(0, 5))));
  const findMatch = (name, lat, lng) => cands.find(c => same(c.name, name) && (lat == null || c.lat == null || near(c, lat, lng, distinct(c.name, name) ? 6000 : 1500))) || (lat != null ? cands.find(c => near(c, lat, lng, 120) && norm(c.name).split(' ').some(w => w.length > 3 && !GENERIC.has(w) && norm(name).split(' ').includes(w))) : null);

  if (wpn.status === 'fulfilled') wpn.value.filter(x => wpIsSight(x.title, x.desc, town.name)).forEach(x => {
    const name = cleanTitle(x.title, town.name, x.desc);
    if (findMatch(name, x.lat, x.lng)) return;
    cands.push({ name, lat: x.lat, lng: x.lng, tags: {}, wikipedia: x.title, wpLength: x.length, desc: x.desc, photo: x.photo, wiki: x.url, src: ['Wikipedia'] });
  });
  if (wds.status === 'fulfilled') wds.value.filter(x => wpIsSight(x.title, x.desc, town.name)).forEach(x => {
    const name = cleanTitle(x.title, town.name, x.desc);
    const m = cands.find(c => c.wikipedia === x.title) || findMatch(name, x.lat, x.lng);
    if (m) { m.links = x.links; m.photo ||= x.photo; m.desc ||= x.desc; return; }
    cands.push({ name, lat: x.lat, lng: x.lng, tags: {}, wikipedia: x.title, links: x.links, desc: x.desc, photo: x.photo, wiki: x.url, src: ['Wikipedia'] });
  });
  // Check what the articles say about where they are; drop the ones that say another state.
  {
    const titles = cands.filter(c => c.wikipedia && c.src.length === 1 && c.src[0] === 'Wikipedia').map(c => c.wikipedia);
    if (titles.length && /india/i.test(town.region || town.label || '')) {
      const said = await budget(wiki.intros(titles), 6000).catch(() => ({}));
      for (let i = cands.length - 1; i >= 0; i--) if (cands[i].wikipedia && elsewhere(said[cands[i].wikipedia], town.region || town.label)) cands.splice(i, 1);
    }
  }
  const osmOk = o.status === 'fulfilled' && o.value.length > 0;
  if (o.status === 'fulfilled') o.value.forEach(e => {
    const t = e.tags, name = t['name:en'] || t.name;
    const m = findMatch(name, e.lat, e.lng);
    if (m) { m.tags = { ...t, ...m.tags }; m.wikidata ||= t.wikidata || ''; m.ohText ||= t.opening_hours || ''; m.fee ||= t.fee || t.charge || ''; m.web ||= t.website || t['contact:website'] || ''; m.src.push('OpenStreetMap'); return; }
    cands.push({ name, lat: e.lat, lng: e.lng, tags: t, wikidata: t.wikidata || '', wikipedia: (t.wikipedia || '').startsWith('en:') ? t.wikipedia.slice(3) : '', ohText: t.opening_hours || '', fee: t.fee || t.charge || '', web: t.website || t['contact:website'] || '', src: ['OpenStreetMap'] });
  });
  if (wpn.status !== 'fulfilled' && wds.status !== 'fulfilled' && !osmOk) notes.push('Wikipedia and OpenStreetMap did not answer: places may be thin. Try again in a minute.');

  let wvUrl = '';
  let wvEat = [];
  const wvFits = a => a && (norm(a.title).includes(norm(town.name).split(' ')[0]) || norm(a.wikitext.slice(0, 4000)).includes(norm(town.name)));
  if (art.status === 'fulfilled' && wvFits(art.value)) {
    wvUrl = art.value.url;
    wv.parseListings(art.value.wikitext).forEach(l => {
      if (l.type === 'eat' || l.type === 'drink') { wvEat.push(l); return; }
      if (!['see', 'do'].includes(l.type)) return;
      const m = findMatch(l.name, l.lat, l.lng);
      if (m) { m.wv = true; m.wvType = l.type; m.blurb ||= l.content; m.hoursText ||= l.hours; m.price ||= l.price; m.wikipedia ||= l.wikipedia; m.src.push('Wikivoyage'); return; }
      cands.push({ name: l.name, lat: l.lat, lng: l.lng, approx: l.lat == null, tags: {}, wv: true, wvType: l.type, blurb: l.content, hoursText: l.hours, price: l.price, wikipedia: l.wikipedia, wikidata: l.wikidata, web: l.url, src: ['Wikivoyage'] });
    });
  } else if (art.status === 'rejected') notes.push('Wikivoyage did not answer.');

  [g1, g2].forEach((g, gi) => {
    if (g.status !== 'fulfilled') { if (useG && gi === 0) notes.push('Google Places did not answer: check your key in Settings.'); return; }
    g.value.forEach(x => {
      if (/lodging|hotel|restaurant|store|travel_agency/.test(x.types.join(' ')) && !/tourist_attraction|museum|park/.test(x.types.join(' '))) return;
      const m = findMatch(x.name, x.lat, x.lng);
      const add = { rating: x.rating, reviews: x.reviews, gUrl: x.url, gHours: x.hours, gHoursText: x.hoursText, gtypes: x.types, gPhoto: x.photo, blurb: x.summary, gHidden: gi === 1 };
      if (m) { Object.entries(add).forEach(([k, v]) => { if (v && !m[k]) m[k] = v; }); m.lat ??= x.lat; m.lng ??= x.lng; m.approx = false; m.src.push('Google'); }
      else cands.push({ name: x.name, lat: x.lat, lng: x.lng, tags: {}, ...add, src: ['Google'] });
    });
  });

  // Remote or little-mapped places: ask the AI local guide, then check its spots on the map.
  for (let i = cands.length - 1; i >= 0; i--) if (isJunk(cands[i].name) && !cands[i].tags?.historic) cands.splice(i, 1);
  const strong = cands.filter(c => scoreCand(c) >= 1).length;
  let guide = null, guideTried = false;
  if (strong < 10 && isOn('maps', 'aiguide')) {
    guideTried = true;
    onStep(`Asking the AI local guide about ${town.name}`);
    const have = cands.slice().sort((a, b) => scoreCand(b) - scoreCand(a)).slice(0, 20).map(c => c.name);
    guide = await budget(aiTask('places', { town: town.name, region: town.region || '', lat: +town.lat.toFixed(3), lng: +town.lng.toFixed(3), have }), 55000).catch(() => null);
  }
  if (guide?.sights?.length) {
    const fresh = [];
    guide.sights.forEach((x, rank) => {
      // A spot the AI puts far from this town belongs to another town: leave it out here.
      if (x.lat != null && x.lng != null && dist(x, town) >= 70) return;
      const ok = x.lat != null && dist(x, town) < 70;
      const lat = ok ? x.lat : null, lng = ok ? x.lng : null;
      // The AI's spot is an estimate, so a place of the same name nearby is the same place.
      const m = cands.find(c => same(c.name, x.name) && (c.lat == null || dist(c, town) < 70)) || findMatch(x.name, lat, lng);
      const add = { ai: true, aiRank: rank, aiKind: x.kind, aiTip: x.tip, aiDur: x.dur, aiBest: x.best };
      if (m) { Object.assign(m, add); m.blurb ||= x.why; m.hoursText ||= x.hours; m.price ||= x.fee; m.src.push('AI guide'); return; }
      const c = { name: x.name, lat, lng, approx: true, tags: {}, desc: x.kind, blurb: x.why, hoursText: x.hours, price: x.fee, ...add, src: ['AI guide'] };
      cands.push(c); fresh.push(c);
    });
    // The AI's coordinates are estimates: a map search near the town confirms or corrects each one.
    await Promise.all(fresh.slice(0, 12).map(async c => {
      const r = await searchPlaces(`${c.name}, ${town.name}`, 3).catch(() => []);
      const hit = r.find(y => dist(y, town) < 60 && norm(y.name).split(' ').some(w => w.length > 3 && norm(c.name).includes(w)));
      if (hit) { c.lat = hit.lat; c.lng = hit.lng; c.approx = false; c.src.push('OpenStreetMap'); }
    }));
  }

  // One entry per real place: same name, or one name inside the other ("Golu Devata" and
  // "Golu Devata Temple of Chitai") close by or with an estimated spot. The richer entry stays.
  {
    const words = n => norm(n).split(' ').filter(w => w.length > 2 && !GENERIC.has(w));
    const rich = c => (c.src?.length || 0) + (c.approx ? 0 : 1) + (c.wikipedia ? 1 : 0);
    for (let i = cands.length - 1; i >= 0; i--) {
      const a = cands[i], wa = words(a.name);
      const j = cands.findIndex((b, k) => k !== i && (() => {
        const wb = words(b.name); if (!wa.length || !wb.length) return false;
        const sameName = norm(a.name) === norm(b.name);
        const inside = Math.min(wa.length, wb.length) >= 2 && (wa.every(w => wb.includes(w)) || wb.every(w => wa.includes(w)));
        if (!sameName && !inside) return false;
        return a.approx || b.approx || a.lat == null || b.lat == null || dist(a, b) < (sameName ? 15 : 8);
      })());
      if (j < 0) continue;
      const b = cands[j], [keep, drop] = rich(b) >= rich(a) ? [b, a] : [a, b];
      keep.src = [...new Set([...(keep.src || []), ...(drop.src || [])])];
      for (const k of ['blurb', 'hoursText', 'price', 'aiTip', 'wikipedia', 'photo', 'wiki']) keep[k] ||= drop[k];
      if (drop.ai && !keep.ai) Object.assign(keep, { ai: true, aiRank: drop.aiRank, aiKind: drop.aiKind, aiDur: drop.aiDur, aiBest: drop.aiBest });
      if (keep.approx && !drop.approx && drop.lat != null) Object.assign(keep, { lat: drop.lat, lng: drop.lng, approx: false });
      cands.splice(cands.indexOf(drop), 1);
    }
  }

  // Wikipedia photos and blurbs for the strongest candidates.
  cands.forEach(c => c.s0 = scoreCand(c));
  cands.sort((a, b) => b.s0 - a.s0);
  const top = cands.slice(0, 40);
  if (isOn('maps', 'wikivoyage')) {
    onStep(`Fetching photos for ${town.name}`);
    try {
      const need = top.filter(c => !c.blurb || !c.photo);
      const titles = need.map(c => c.wikipedia || (c.wikidata || c.wv ? c.name : '')).filter(Boolean);
      const [sum, sum2] = await Promise.all([wiki.summaries(titles.slice(0, 20)), titles.length > 20 ? wiki.summaries(titles.slice(20, 40)) : {}]);
      const all = { ...sum, ...sum2 };
      const townWord = norm(town.name).split(' ')[0], regionWord = norm(town.region || '').split(' ')[0];
      need.forEach(c => {
        const w = all[c.wikipedia] || all[c.name];
        if (!w) return;
        const ex = norm(w.extract);
        if (!c.wikipedia && !(ex.includes(townWord) || (regionWord && ex.includes(regionWord)))) return; // guessed title, wrong place
        c.photo ||= w.photo; c.wiki ||= w.url; c.blurb ||= w.extract;
      });
    } catch { /* photos are optional */ }
  }

  const tid = slug(town.name);
  const places = top.map(c => {
    const k = classify(c.name, c.tags, c.gtypes || [], c.desc || '', c.blurb || '');
    const h = c.gHours || parseOsm(c.ohText) || parseText(c.hoursText);
    const def = DEFAULT_HOURS[k.cat[0]] || ['09:00', '18:00'];
    if (c.ai && c.aiDur && !k.slots) k.dur = Math.max(0.5, Math.min(8, c.aiDur));
    if (c.ai && c.aiBest && c.aiBest !== 'any' && !k.best) k.best = c.aiBest;
    const p = {
      id: `${tid}-${slug(c.name)}`, town: tid, name: c.name, cat: k.cat, dur: k.dur, best: k.best || undefined,
      lat: c.lat ?? town.lat, lng: c.lng ?? town.lng, approx: c.lat == null || undefined,
      q: `${c.name}, ${town.name}`, tip: [c.price && /\d|free|₹|rs\b|inr/i.test(c.price) ? `Entry: ${c.price}` : (c.fee === 'yes' ? 'Ticketed entry' : ''), c.aiTip].filter(Boolean).join('. '),
      blurb: (c.blurb || c.desc || '').slice(0, 280), photo: c.gPhoto || c.photo || '', wiki: c.wiki || '', web: c.web || '',
      rating: c.rating || null, reviews: c.reviews || 0, gUrl: c.gUrl || '', src: [...new Set(c.src)], score: Math.round((c.s0 || scoreCand(c)) * 10) / 10
    };
    const farKm = c.lat != null ? dist(c, town) : 0;
    if (farKm > 5 && !k.slots) {
      const each = Math.round(farKm / 30 * 60 / 5) * 5;
      p.dur = Math.round((p.dur + each * 2 / 60) * 4) / 4;
      k.why = [k.why, `${Math.round(farKm)} km from the centre: time includes about ${each} min each way`].filter(Boolean).join('. ');
    }
    if (k.kind) p.kind = k.kind;
    if (k.slots) { p.slots = k.slots; p.permit = true; }
    if (h?.sessions) p.sessions = h.sessions; else if (h) { p.open = h.open; p.close = h.close; }
    if (h?.closed?.length && h.closed.length < 7) p.closed = h.closed;
    // "Closed on Fridays" in a tip or description: keep it off that weekday.
    const shut = [...`${c.aiTip || ''} ${c.blurb || ''} ${c.hoursText || ''}`.matchAll(/closed (?:on )?(?:every )?(sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:days?)?\b/gi)]
      .map(m => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[1].toLowerCase().slice(0, 3))).filter(d => d >= 0);
    if (shut.length) p.closed = [...new Set([...(p.closed || []), ...shut])];
    if (!h && !k.slots) { p.open = def[0]; p.close = def[1]; p.hoursGuess = true; }
    const whys = [];
    if (c.wv) whys.push('Recommended by Wikivoyage travellers');
    if (c.ai) whys.push(`Suggested by the AI local guide${c.approx ? '; its map spot is approximate, so check it on Google Maps' : ''}`);
    if (c.wpLength > 6000) whys.push('Well documented on Wikipedia');
    if (c.reviews) whys.push(`${c.rating} on Google from ${c.reviews.toLocaleString('en-IN')} reviews`);
    if (k.why) whys.push(k.why);
    if (p.hoursGuess) whys.push(`Opening hours are not published online: assumed ${def[0]} to ${def[1]}, check before going`);
    else if (c.ai && c.hoursText && !c.gHours && !c.ohText) whys.push('Hours from the AI local guide: check locally');
    p.why = whys.join('. ');
    return p;
  });
  // One wildlife park per area: the best known keeps its safari drives (two allowed), others nearby are the same forest.
  const parks = places.filter(p => p.kind === 'safari').sort((a, b) => b.score - a.score);
  parks.slice(1).forEach(p => { if (dist(p, parks[0]) < 40) places.splice(places.indexOf(p), 1); });
  if (parks[0] && BIG_PARK.test(`${parks[0].name} ${parks[0].q || ''}`)) { parks[0].repeat = 2; parks[0].why += '. Up to two drives: each one is a separate chance to see wildlife'; }
  // Priority: the clear leaders are must-sees, then good, then optional.
  const sorted = places.slice().sort((a, b) => b.score - a.score);
  const s3 = Math.max(2.4, sorted[Math.min(4, sorted.length - 1)]?.score ?? 0);
  sorted.forEach((p, i) => {
    p.prio = (i < 5 && p.score >= s3 && p.score >= 2) ? 3 : p.score >= 1.9 || (i < 8 && p.score >= 1.2) ? 2 : 1;
    const gemG = p.rating >= 4.4 && p.reviews >= 40 && p.reviews <= 2500;
    const gemO = !p.reviews && !p.src.includes('Wikivoyage') && p.score >= 0.9 && p.score < 2 && p.cat.some(c => ['nature', 'heritage', 'art'].includes(c));
    const fromHidden = cands.find(c => c.name === p.name)?.gHidden;
    if ((gemG || fromHidden) && p.prio < 3) { p.gem = true; p.why += (p.why ? '. ' : '') + (gemG ? 'Hidden gem: rated highly by fewer, mostly local visitors' : 'Hidden gem: comes up when locals list their favourites'); }
    else if (gemO && p.prio < 3) { p.gem = true; p.why += (p.why ? '. ' : '') + 'Possible hidden gem: documented, but rarely in travel guides'; }
  });
  const meals = wvEat.slice(0, 4).map(l => ({ id: `${tid}-eat-${slug(l.name)}`, town: tid, name: l.name, cat: ['food'], kind: 'meal', dur: 1, prio: 1, open: '12:00', close: '22:30', best: 'evening', q: `${l.name}, ${town.name}`, lat: l.lat ?? town.lat, lng: l.lng ?? town.lng, approx: l.lat == null || undefined, blurb: l.content.slice(0, 200), tip: l.price ? `Price: ${l.price}` : '', why: 'Food pick from Wikivoyage', src: ['Wikivoyage'] }));
  const out = {
    town: { id: tid, name: town.name, full: town.label || town.name, lat: town.lat, lng: town.lng, region: town.region || '', q: `${town.name}, ${town.region || ''}`.replace(/, $/, ''),
      airports: hub.status === 'fulfilled' ? hub.value.airports : [], stations: hub.status === 'fulfilled' ? hub.value.stations : [] },
    places: [...places, ...meals], wv: wvUrl, notes, built: today(),
    guide: guide ? { eat: guide.eat || [], stay: guide.stay || [], tips: guide.tips || [] } : null
  };
  // A partial result is kept for a day only, so a later visit tries the missing source again.
  if (places.length && !notes.length) cachePut(key, out, osmOk && art.status === 'fulfilled' && (!guideTried || guide) ? TTL : 864e5);
  return out;
}

// Worth a stop on a long drive: well-known sights within a few km of the road (like Google Maps'
// "explore along your route"). line: the road as [[lat, lng], ...]. Returns planner places marked onRoute.
export async function wayStops(a, b, line, roadKm = 0) {
  if (!line?.length || roadKm < 120) return [];
  const at = f => line[Math.min(line.length - 1, Math.round(f * (line.length - 1)))];
  // One look every 60 km or so (Wikipedia searches at most 10 km around a point), three to seven in all.
  const n = Math.max(3, Math.min(7, Math.round(roadKm / 60)));
  const fs = Array.from({ length: n }, (_, i) => 0.15 + 0.7 * i / (n - 1));
  const found = (await Promise.all(fs.map(f => { const [lat, lng] = at(f); return wiki.nearby(lat, lng, 10000, 60).catch(() => []); }))).flat();
  // How far off the road: the nearest of about 200 points along it.
  const step = Math.max(1, Math.floor(line.length / 200));
  const off = x => { let m = Infinity; for (let i = 0; i < line.length; i += step) m = Math.min(m, dist(x, { lat: line[i][0], lng: line[i][1] })); return m; };
  const seen = new Set();
  let c = found.filter(x => { const k = norm(x.title); if (seen.has(k)) return false; seen.add(k); return x.lat != null && x.length >= 6000 && wpIsSight(x.title, x.desc, '') && dist(x, a) > 25 && dist(x, b) > 25; })
    .map(x => ({ ...x, off: off(x) })).filter(x => x.off <= 8).sort((x, y) => y.length - x.length).slice(0, 5);
  // Wikipedia sometimes pins an article in the wrong state: drop those, as for the towns.
  const intro = await wiki.intros(c.map(x => x.title)).catch(() => ({}));
  c = c.filter(x => !elsewhere(intro[x.title], a.region || b.region)).slice(0, 3);
  return c.map(x => {
    const name = cleanTitle(x.title, '', x.desc);
    const k = classify(name, {}, [], x.desc, intro[x.title] || '');
    if (k.kind === 'safari' || k.slots) return null;
    const def = DEFAULT_HOURS[k.cat[0]] || ['09:00', '18:00'];
    const detour = Math.max(1, Math.round(x.off * 2));
    return { id: `way-${a.id || slug(a.name)}-${slug(name)}`, town: a.id || slug(a.name), onRoute: `${a.id || slug(a.name)}~${b.id || slug(b.name)}`, name, cat: k.cat, dur: Math.min(1.5, Math.max(0.75, k.dur)),
      lat: x.lat, lng: x.lng, q: `${name}, ${a.region || b.region || ''}`.replace(/, $/, ''), tip: '', blurb: (intro[x.title] || x.desc || '').slice(0, 280), photo: x.photo || '', wiki: x.url || '', web: '',
      rating: null, reviews: 0, gUrl: '', src: ['Wikipedia'], score: Math.round(Math.min(4, x.length / 8000) * 10) / 10, prio: x.length >= 15000 ? 3 : 2, detour,
      open: def[0], close: def[1], hoursGuess: true,
      why: [`About ${detour} km there and back off the ${a.name} to ${b.name} road`, 'Well documented on Wikipedia', `Opening hours are not published online: assumed ${def[0]} to ${def[1]}, check before going`].join('. ') };
  }).filter(Boolean);
}

// A whole trip: one or more towns combined into the planner's destination shape.
export async function buildDest(towns, onStep) {
  const parts = await Promise.all(towns.map(t => buildTown(t, onStep)));
  // Real road distances between the towns in order (OSRM). Its times are for open roads, so
  // they are stretched: 30 percent more everywhere, and no faster than 25 km/h in the hills.
  const legs = [], way = [];
  if (parts.length > 1) {
    const road = await Promise.race([roadRoute(parts.map(p => p.town)).catch(() => null), new Promise(r => setTimeout(() => r(null), 15000))]);
    (road || []).forEach((l, i) => {
      const a = parts[i].town, b = parts[i + 1].town, hill = hilly(a) && hilly(b);
      const hrs = Math.max(l.min / 60 * 1.3, hill ? l.km / 25 : l.km / 55);
      if (l.km > 0) legs.push({ a: a.id, b: b.id, km: Math.round(l.km), hrs: Math.round(hrs * 4) / 4, road: true, hill });
    });
    // Sights on the way for the long drives; a slow answer is skipped, never waited for.
    await Promise.all((road || []).map(async (l, i) => {
      const a = parts[i].town, b = parts[i + 1].town, leg = legs.find(x => x.a === a.id && x.b === b.id);
      if (!leg || l.km < 120) return;
      onStep?.(`Looking for stops on the road to ${b.name}`);
      const got = await Promise.race([wayStops(a, b, l.line, l.km).catch(() => []), new Promise(r => setTimeout(() => r([]), 9000))]);
      const have = new Set(parts.flatMap(p => p.places.map(x => norm(x.name))));
      const fresh = got.filter(x => !have.has(norm(x.name)));
      if (fresh.length) { leg.route = fresh[0].onRoute; way.push(...fresh); }
    }));
  }
  const first = parts[0].town;
  const sun = sunTable(first.lat, first.lng);
  const india = first.lat > 6 && first.lat < 37.5 && first.lng > 68 && first.lng < 97.5;
  const bookings = [];
  parts.forEach(p => p.places.filter(x => x.permit).forEach(x => bookings.push({ what: `${x.name} safari or entry permits`, for: x.id, alwaysOpen: true, url: `https://www.google.com/search?q=${encodeURIComponent(x.name + ' safari booking official site')}`, rule: 'Parks sell drives through an official forest department site; book as soon as dates are fixed in peak season' })));
  const tips = [`Sunrise is about ${sun.rise[new Date().getMonth()]} and sunset about ${sun.set[new Date().getMonth()]} this month.`, ...parts.flatMap(p => (p.guide?.tips || []).map(t => `${p.town.name}: ${t}`))];
  const guessed = parts.filter(p => p.places.some(x => x.hoursGuess)).map(p => p.town.name);
  if (guessed.length) tips.push(`Some opening hours in ${guessed.join(', ')} are not published online: tap a stop to see if its hours were assumed.`);
  return {
    id: 'live-' + parts.map(p => p.town.id).join('-'), live: true,
    name: parts.map(p => p.town.name).join(', '), region: first.region, center: [first.lat, first.lng],
    loop: parts.map(p => p.town.id), towns: parts.map(p => p.town), legs, places: [...parts.flatMap(p => p.places), ...way],
    sun, bookings, tips, notes: parts.flatMap(p => p.notes),
    guide: Object.fromEntries(parts.filter(p => p.guide).map(p => [p.town.id, p.guide])),
    bands: india ? { budget: [1200, 3000], mid: [3000, 6500], upper: [6500, 13000], luxury: [13000, 35000] } : null,
    costs: india ? { cabDay: 3200, suvDay: 4400, foodDay: 1100, entriesDay: 300 } : null,
    updated: parts.map(p => p.built).sort()[0],
    sources: ['OpenStreetMap contributors (ODbL)', 'Wikivoyage and Wikipedia (CC BY-SA)', ...(parts.some(p => p.places.some(x => x.src?.includes('Google'))) ? ['Google Places'] : []), ...(parts.some(p => p.guide) ? ['AI local guide (Google Gemini), approximate'] : [])],
    links: parts.filter(p => p.wv).map(p => ({ label: `Wikivoyage: ${p.town.name}`, url: p.wv }))
  };
}

// Hotels and guest houses near a point from Nominatim (one request per kind, run one after the other as its usage policy asks).
async function nominatimStays(town) {
  const d = 0.08, box = [town.lng - d, town.lat + d, town.lng + d, town.lat - d].join(',');
  const out = [];
  for (const kind of ['hotel', 'guest house', 'hostel']) {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&extratags=1&limit=40&bounded=1&viewbox=${box}&q=${encodeURIComponent(kind)}`, { signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined });
    if (!r.ok) throw new Error('Nominatim ' + r.status);
    (await r.json()).forEach(x => {
      if (x.category !== 'tourism' || !x.name) return;
      out.push({ lat: +x.lat, lng: +x.lon, tags: { ...(x.extratags || {}), name: x.name, tourism: x.type } });
    });
    if (out.length >= 25) break;
  }
  const seen = new Set();
  return out.filter(e => !seen.has(e.tags.name) && seen.add(e.tags.name));
}

// Stays around a town: OpenStreetMap plus Google when a key is added.
export async function buildStays(town) {
  const key = `stays:${slug(town.name)}:${town.lat.toFixed(2)},${town.lng.toFixed(2)}:${googleKey() ? 'g' : ''}`;
  const hit = cacheGet(key);
  if (hit) return hit;
  const useG = googleKey() && isOn('maps', 'googleplaces');
  const slow = new Promise((_, no) => setTimeout(() => no(new Error('slow')), 20000));
  let [o, g] = await Promise.allSettled([Promise.race([osm.stays(town.lat, town.lng), slow]), useG ? gp.textSearch(`hotels in ${town.name}`, town) : Promise.resolve([])]);
  // Overpass servers are often busy: Nominatim's search of the same OpenStreetMap data is the fallback.
  if (o.status !== 'fulfilled') { try { o = { status: 'fulfilled', value: await nominatimStays(town) }; } catch { /* keep the failure */ } }
  const out = [];
  const band = (stars, type, price) => price != null ? ['budget', 'budget', 'mid', 'upper', 'luxury'][price] : stars >= 5 ? 'luxury' : stars >= 4 ? 'upper' : stars >= 3 ? 'mid' : /hostel|guest_house|camp/.test(type) ? 'budget' : 'mid';
  if (o.status === 'fulfilled') o.value.forEach(e => {
    const t = e.tags, stars = parseFloat(t.stars) || 0;
    out.push({ name: t['name:en'] || t.name, lat: e.lat, lng: e.lng, type: t.tourism.replace('_', ' '), stars, band: band(stars, t.tourism), web: t.website || t['contact:website'] || '', src: ['OpenStreetMap'], town: town.name });
  });
  if (g.status === 'fulfilled') g.value.forEach(x => {
    const m = out.find(s => same(s.name, x.name));
    const add = { rating: x.rating, reviews: x.reviews, gUrl: x.url, photo: x.photo };
    if (m) { Object.assign(m, add); if (x.price != null) m.band = band(0, '', x.price); m.src.push('Google'); }
    else out.push({ name: x.name, lat: x.lat, lng: x.lng, type: 'hotel', stars: 0, band: band(0, '', x.price), ...add, src: ['Google'], town: town.name });
  });
  out.forEach(s => s.dist = Math.round(dist(s, town) * 10) / 10);
  if (!out.length && o.status !== 'fulfilled') throw new Error('OpenStreetMap is busy, so the stay list is empty for now');
  if (out.length) cachePut(key, out, o.status === 'fulfilled' ? TTL : 864e5);
  return out;
}
