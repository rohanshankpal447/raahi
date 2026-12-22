// Country facts and public holidays, live and keyless: REST Countries and Nager.Date.
// Cached on the device for 30 days.
import { getJSON } from './net.js';
import { countryFacts as wdFacts } from './wikidata.js';

const KEY = 'raahi.country', TTL = 30 * 864e5;
const get = k => { try { const c = JSON.parse(localStorage.getItem(KEY) || '{}')[k]; return c && Date.now() - c.t < TTL ? c.v : null; } catch { return null; } };
const put = (k, v) => { try { const c = JSON.parse(localStorage.getItem(KEY) || '{}'); c[k] = { t: Date.now(), v }; localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(c).slice(-30)))); } catch { /* full */ } };

// { name, cca2, capital, currencies: [{ code, name, symbol }], languages, calling, drive, timezones, flag }
export async function countryFacts(name) {
  if (!name) return null;
  const k = 'c:' + name.toLowerCase();
  const hit = get(k); if (hit) return hit;
  const j = await getJSON(`https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fields=name,cca2,capital,currencies,languages,idd,car,timezones,flag`, { max: 1, tries: 1, timeout: 6000 }).catch(() => null);
  const list = Array.isArray(j) ? j : [];
  const c = list.find(x => x.name?.common?.toLowerCase() === name.toLowerCase()) || list[0];
  if (!c) {
    // REST Countries is down or blocked on some networks: Wikidata has the same facts.
    const w = await wdFacts(name).catch(() => null);
    if (w) put(k, w);
    return w;
  }
  const v = {
    name: c.name.common, cca2: c.cca2, capital: (c.capital || [])[0] || '', flag: c.flag || '',
    currencies: Object.entries(c.currencies || {}).map(([code, x]) => ({ code, name: x.name, symbol: x.symbol || '' })),
    languages: Object.values(c.languages || {}), calling: c.idd?.root ? `${c.idd.root}${(c.idd.suffixes || []).length === 1 ? c.idd.suffixes[0] : ''}` : '',
    drive: c.car?.side || '', timezones: c.timezones || []
  };
  put(k, v);
  return v;
}

// Public holidays between two dates (inclusive), for a two-letter country code.
export async function holidaysIn(cca2, from, to) {
  if (!cca2 || !from) return [];
  const years = [...new Set([from.slice(0, 4), (to || from).slice(0, 4)])];
  const out = [];
  for (const y of years) {
    const k = `h:${cca2}:${y}`;
    let list = get(k);
    if (!list) {
      const j = await getJSON(`https://date.nager.at/api/v3/PublicHolidays/${y}/${cca2}`, { max: 1, tries: 1, timeout: 9000 }).catch(() => null);
      list = Array.isArray(j) ? j.map(h => ({ date: h.date, name: h.name, local: h.localName })) : [];
      put(k, list);
    }
    out.push(...list);
  }
  return out.filter(h => h.date >= from && h.date <= (to || from));
}
