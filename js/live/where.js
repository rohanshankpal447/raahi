// Which state and country a point is in, for phrases, money and emergency numbers on the road.
// OpenStreetMap's Nominatim first, then BigDataCloud's free client lookup. Cached on the device.
import { getJSON, relayJSON } from './net.js';

const KEY = 'raahi.where';
const cache = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };

export async function whereIs(lat, lng) {
  if (lat == null || lng == null) return null;
  const k = `${(+lat).toFixed(2)},${(+lng).toFixed(2)}`;
  const c = cache();
  if (c[k]) return c[k];
  // Both sources at once; the first good answer wins.
  const nom = async () => {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=10&accept-language=en`;
    const j = await getJSON(url, { max: 1, tries: 1, timeout: 9000 }).catch(() => relayJSON(url, { timeout: 15000 }));
    const a = j?.address;
    if (!a?.country) throw new Error('no answer');
    return { state: a.state || a.region || a.state_district || '', country: a.country, town: a.city || a.town || a.village || a.county || '' };
  };
  const bdc = async () => {
    const j = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`, { max: 1, tries: 1, timeout: 9000 });
    if (!j?.countryName) throw new Error('no answer');
    return { state: j.principalSubdivision || '', country: j.countryName.replace(/ \(the\)$/, ''), town: j.city || j.locality || '' };
  };
  let out = null;
  try { out = await Promise.any([nom(), bdc()]); } catch { /* neither answered */ }
  if (out) {
    // Names some sources use differently.
    out.country = out.country.replace(/^United States of America$/, 'United States').replace(/^United Kingdom of Great Britain.*$/, 'United Kingdom').replace(/^Republic of Korea$/, 'South Korea');
    c[k] = out;
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(c).slice(-60)))); } catch { /* full */ }
  }
  return out;
}
