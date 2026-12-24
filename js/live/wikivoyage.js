import { getJSON } from './net.js';

// Wikivoyage (CC BY-SA): find a destination's article and read its See, Do and Eat listings.
const API = 'https://en.wikivoyage.org/w/api.php';
const SKIP = /^(get in|get around|sleep|connect|stay safe|stay healthy|cope|go next|talk|understand|respect|drink|buy|eat)$/i;

export async function article(name) {
  const s = await getJSON(`${API}?action=query&list=search&srsearch=${encodeURIComponent(name)}&srlimit=1&format=json&origin=*`);
  const title = s.query?.search?.[0]?.title;
  if (!title) return null;
  const p = await getJSON(`${API}?action=parse&page=${encodeURIComponent(title)}&prop=wikitext&format=json&formatversion=2&redirects=1&origin=*`);
  return p.parse ? { title: p.parse.title, wikitext: p.parse.wikitext, url: `https://en.wikivoyage.org/wiki/${encodeURIComponent(p.parse.title.replace(/ /g, '_'))}` } : null;
}

export function clean(v = '') {
  return v.replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^>]*\/>/g, '').replace(/<[^>]+>/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1').replace(/\[https?:\/\/\S+\]/g, '')
    .replace(/'''?/g, '').replace(/\s+/g, ' ').replace(/\s+([.,;:])/g, '$1').trim();
}

function splitParams(body) {
  const out = []; let depth = 0, cur = '';
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if ((two === '}}' || two === ']]') && depth) { depth--; cur += two; i++; continue; }
    if (body[i] === '|' && !depth) { out.push(cur); cur = ''; continue; }
    cur += body[i];
  }
  out.push(cur);
  return out;
}

export function parseListings(wt) {
  const out = [];
  const re = /\{\{\s*(see|do|eat|buy|drink|sleep|listing|marker|vcard)\s*\|/gi;
  let m;
  while ((m = re.exec(wt))) {
    let i = m.index + 2, depth = 1;
    while (i < wt.length && depth) { if (wt.startsWith('{{', i)) { depth++; i += 2; } else if (wt.startsWith('}}', i)) { depth--; i += 2; } else i++; }
    const body = wt.slice(m.index + 2, i - 2);
    const parts = splitParams(body);
    const kv = { type: m[1].toLowerCase() };
    parts.slice(1).forEach(p => { const k = p.indexOf('='); if (k > 0) kv[p.slice(0, k).trim().toLowerCase()] = p.slice(k + 1).trim(); });
    if (['listing', 'marker', 'vcard'].includes(kv.type)) kv.type = 'see';
    const name = clean(kv.name || '');
    if (!name) continue;
    const lat = parseFloat(kv.lat), lng = parseFloat(kv.long || kv.lon);
    out.push({ type: kv.type, name, alt: clean(kv.alt || ''), lat: isFinite(lat) ? lat : null, lng: isFinite(lng) ? lng : null,
      hours: clean(kv.hours || ''), price: clean(kv.price || ''), url: (kv.url || '').trim(), wikipedia: clean(kv.wikipedia || ''), wikidata: (kv.wikidata || '').trim(), content: clean(kv.content || kv.description || '') });
    re.lastIndex = i;
  }
  if (out.length) return out;
  // Thin articles: bold bullet points outside the practical sections.
  let section = '';
  wt.split('\n').forEach(line => {
    const h = line.match(/^==+\s*([^=]+?)\s*==+/);
    if (h) { section = h[1]; return; }
    if (SKIP.test(section)) return;
    const b = line.match(/^\*+\s*'''(.+?)'''\s*[:,.]?\s*(.*)$/);
    if (b) out.push({ type: /^do$/i.test(section) ? 'do' : 'see', name: clean(b[1]), lat: null, lng: null, hours: '', price: '', url: '', wikipedia: '', wikidata: '', content: clean(b[2]) });
  });
  return out;
}

// For a region or country ("Rajasthan", "Kerala", "Japan"): the towns and other destinations
// Wikivoyage lists for it, so the travel agent can offer them as picks. Null for a single town.
export async function regionPicks(name) {
  const a = await article(name).catch(() => null);
  if (!a?.wikitext) return null;
  const sec = title => { const m = a.wikitext.match(new RegExp(`==\\s*${title}\\s*==([\\s\\S]*?)(?:\\n==[^=]|$)`, 'i')); return m ? m[1] : ''; };
  const links = txt => [...txt.matchAll(/\[\[([^\]|#]+)(?:\|[^\]]*)?\]\]/g)].map(x => x[1].trim()).filter(x => !/^(file|image|category):/i.test(x));
  const cities = [...new Set(links(sec('Cities')))].slice(0, 12), other = [...new Set(links(sec('Other destinations')))].slice(0, 8);
  if (!cities.length && !other.length) return null;
  return { title: a.title, url: a.url, cities, other };
}
