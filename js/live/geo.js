// Place search (Photon, falling back to Nominatim), distances and sunrise or sunset times.
import { parseYmd } from '../ui.js';

const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

export async function searchPlaces(text, limit = 6) {
  const qs = encodeURIComponent(text.trim());
  if (!qs) return [];
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${qs}&limit=${limit}&lang=en`);
    if (!r.ok) throw new Error('photon');
    const j = await r.json();
    return (j.features || []).map(f => {
      const p = f.properties || {}, [lng, lat] = f.geometry.coordinates;
      const region = [p.state, p.country].filter(Boolean).join(', ');
      return { name: p.name || p.city || text, label: [p.name, p.county !== p.name ? p.county : '', region].filter(Boolean).join(', '), lat, lng, region, country: p.country || '', type: p.osm_value || p.type || '' };
    });
  } catch (e) {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=${limit}&q=${qs}`);
    const j = await r.json();
    return j.map(x => {
      const a = x.address || {};
      const region = [a.state, a.country].filter(Boolean).join(', ');
      return { name: x.name || text, label: x.display_name, lat: +x.lat, lng: +x.lon, region, country: a.country || '', type: x.type || '' };
    });
  }
}

export function km(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Time zone: India uses +5:30 everywhere; elsewhere approximate from longitude.
export const tzHours = (lat, lng) => (lat > 6 && lat < 37.5 && lng > 68 && lng < 97.5) ? 5.5 : Math.round(lng / 15 * 2) / 2;

// NOAA approximation; good to a few minutes.
export function sunTimes(lat, lng, ymd) {
  const d = parseYmd(ymd);
  const n = Math.round((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  const g = 2 * Math.PI / 365 * (n - 1);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosH = Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(dec)) - Math.tan(rad(lat)) * Math.tan(dec);
  const ha = deg(Math.acos(Math.max(-1, Math.min(1, cosH))));
  const tz = tzHours(lat, lng) * 60;
  const hm = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  return { rise: hm(720 - 4 * (lng + ha) - eq + tz), set: hm(720 - 4 * (lng - ha) - eq + tz) };
}

export function sunTable(lat, lng, year = new Date().getFullYear()) {
  const rise = [], set = [];
  for (let m = 1; m <= 12; m++) { const t = sunTimes(lat, lng, `${year}-${String(m).padStart(2, '0')}-15`); rise.push(t.rise); set.push(t.set); }
  return { rise, set };
}

// A place in a link: name|lat|lng|region|type
export const toParam = p => [p.name, (+p.lat).toFixed(5), (+p.lng).toFixed(5), p.region || '', p.type || ''].map(x => String(x).replace(/\|/g, ' ')).join('|');
export function fromParam(s) {
  if (!s) return null;
  const [name, lat, lng, region, type] = s.split('|');
  return isFinite(+lat) && isFinite(+lng) && name ? { name, lat: +lat, lng: +lng, region: region || '', type: type || '', label: [name, region].filter(Boolean).join(', ') } : null;
}
