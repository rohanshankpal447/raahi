// Saved travel reels: links and captions in, places out. A caption says where a reel was shot
// ("📍 Sajjangarh, Udaipur", "#udaipurdiaries", "Hidden cafe in Bundi"); Raahi pulls those out and
// checks each one on the map before keeping it.
const URL_RE = /https?:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p|tv)\/[A-Za-z0-9_-]{5,40}\/?[^\s]*/gi;
const GENERIC = new Set(['travel', 'travelgram', 'wanderlust', 'india', 'incredibleindia', 'instagood', 'reels', 'reel', 'reelsinstagram', 'explore', 'explorepage', 'trending', 'viral', 'instatravel', 'travelphotography', 'photography', 'nature', 'naturelovers', 'love', 'mountains', 'beach', 'travelblogger', 'traveldiaries', 'indiatravel', 'indianmountains', 'roadtrip', 'trip', 'vacation', 'holiday', 'weekend', 'food', 'foodie', 'cafe', 'hiddengems', 'hiddengem', 'offbeat', 'mustvisit', 'bucketlist', 'travelreels', 'traveltips', 'budgettravel', 'solotravel', 'couplegoals', 'instadaily', 'fyp', 'foryou', 'reelitfeelit', 'gopro', 'drone', 'sunset', 'sunrise', 'monsoon', 'winter', 'summer', 'heritage', 'architecture', 'streetfood', 'travelindia', 'indianfood']);
const SUFFIX = /(diaries|diary|tourism|travels?|gram|trip|vibes|city|blogs?|blogger|explore|lovers?|photography|nights?|food|foodie|cafes?|reels?|stories|clicks|days|tales|insta|official|beauty|calling)$/;
const STOPWORDS = /^(The|This|That|These|Those|My|Our|Your|We|I|It|A|An|And|Or|But|So|If|When|Where|What|Best|Top|Must|Hidden|Places?|Visit|Day|Days|Part|Episode|Follow|Save|Share|Tag|Comment|Like|Watch|Link|Bio|Credits?|Music|Song|Audio|Original|Reel|Instagram|Location|Pin|Guide|Tips?|Budget|Cost|Price|How|Why|Who|Ep|Vlog|Wow|Omg)$/;

export const reelLinks = text => [...String(text || '').matchAll(URL_RE)].map(m => m[0].replace(/[?#].*$/, '').replace(/\/?$/, '/'));

// Likely place names in a caption, strongest first.
export function placeCandidates(text) {
  const t = String(text || '');
  const out = [];
  const add = (x, why) => { x = x.replace(/[^\p{L}\p{N} '&.,-]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/[.,-]+$/, ''); if (x.length > 2 && x.length < 60 && !out.some(o => o.name.toLowerCase() === x.toLowerCase())) out.push({ name: x, why }); };
  // 📍 or "Location:" lines are the strongest signal.
  for (const m of t.matchAll(/(?:📍|📌|🗺️?|location\s*[:\-]|loc\s*[:\-]|place\s*[:\-]|address\s*[:\-])\s*([^\n#@|]{3,80})/giu)) m[1].split(/\s*[|/]\s*/).forEach(x => add(x, 'pin'));
  // "in Bundi", "at Sajjangarh Fort", "near Udaipur"
  for (const m of t.matchAll(/\b(?:in|at|near|visit(?:ed)?|to)\s+((?:[A-Z][\p{L}'.-]+)(?:\s+(?:[A-Z][\p{L}'.-]+|of|de|la)){0,3})/gu)) if (!STOPWORDS.test(m[1].split(' ')[0])) add(m[1], 'said');
  // Hashtags: #udaipurdiaries becomes Udaipur
  for (const m of t.matchAll(/#([\p{L}\p{N}_]{3,40})/gu)) {
    const raw = m[1].toLowerCase().replace(/_/g, '');
    if (GENERIC.has(raw)) continue;
    const base = raw.replace(SUFFIX, '').replace(SUFFIX, '');
    if (base.length >= 3 && !GENERIC.has(base)) add(base.replace(/\b\w/g, c => c.toUpperCase()), 'tag');
  }
  return out.slice(0, 8);
}

// Keep a candidate only when the map finds a place of the same name.
export function sameName(a, b) {
  const n = x => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  const x = n(a), y = n(b);
  return x && y && (x === y || y.startsWith(x) || x.startsWith(y));
}
