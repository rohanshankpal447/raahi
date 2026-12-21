// Weather from Open-Meteo (free, no key). Within 16 days: forecast. Further out: the same dates last year,
// clearly labelled as history, not a forecast.
import { today, diffDays, addDays } from './ui.js';
import { relayJSON } from './live/net.js';

const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const lastYear = d => { const [y, m, dd] = d.split('-'); return `${+y - 1}-${m}-${m === '02' && dd === '29' ? '28' : dd}`; };

// points: [{ date, town, lat, lng }]
export async function tripWeather(points) {
  if (!points.length) return { mode: 'none', rows: [] };
  const first = points[0].date, last = points[points.length - 1].date;
  const mode = diffDays(today(), first) >= 0 && diffDays(today(), last) <= 15 ? 'forecast' : 'lastyear';
  const byTown = {};
  points.forEach(p => (byTown[p.town] ||= { ...p, dates: [] }).dates.push(p.date));
  const rows = [];
  await Promise.all(Object.values(byTown).map(async t => {
    const s = t.dates[0], e = t.dates[t.dates.length - 1];
    const url = mode === 'forecast'
      ? `${FORECAST}?latitude=${t.lat}&longitude=${t.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=Asia%2FKolkata&start_date=${s}&end_date=${e}`
      : `${ARCHIVE}?latitude=${t.lat}&longitude=${t.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset&timezone=Asia%2FKolkata&start_date=${lastYear(s)}&end_date=${lastYear(e)}`;
    let j;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined });
      if (!r.ok) throw new Error('Weather service unavailable');
      j = await r.json();
    } catch (e) {
      // Some networks block the weather service; the site's relay asks it instead.
      try { j = await relayJSON(url, { timeout: 25000 }); } catch { throw e; }
    }
    if (!j?.daily?.time) throw new Error('Weather service unavailable');
    j.daily.time.forEach((d, i) => {
      // The archive covers every day from the first to the last night here, so day i is s plus i.
      const date = mode === 'forecast' ? d : addDays(s, i);
      if (!t.dates.includes(date)) return;
      rows.push({ date, town: t.town, max: j.daily.temperature_2m_max[i], min: j.daily.temperature_2m_min[i],
        rain: mode === 'forecast' ? j.daily.precipitation_probability_max?.[i] : j.daily.precipitation_sum?.[i],
        sunrise: j.daily.sunrise?.[i]?.slice(11, 16) || null, sunset: j.daily.sunset?.[i]?.slice(11, 16) || null });
    });
  }));
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return { mode, rows };
}

// Air quality for one day from Open-Meteo (free, no key; about 5 days ahead). The day's worst hour
// on the US AQI scale, in daytime hours, with a plain label. null when out of range or unavailable.
export const aqiLabel = v => v == null ? null : v <= 50 ? { text: 'good air', level: 'good' } : v <= 100 ? { text: 'moderate air', level: 'ok' } : v <= 150 ? { text: 'air unhealthy for kids, elders and asthma', level: 'warn' } : v <= 200 ? { text: 'unhealthy air, carry a mask', level: 'warn' } : { text: 'very poor air, wear an N95 outdoors', level: 'bad' };
export async function dayAir(lat, lng, date) {
  if (!date || diffDays(today(), date) < 0 || diffDays(today(), date) > 4) return null;
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${(+lat).toFixed(3)}&longitude=${(+lng).toFixed(3)}&hourly=us_aqi&timezone=auto&start_date=${date}&end_date=${date}`;
  let j;
  try { const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined }); if (!r.ok) throw new Error('aqi'); j = await r.json(); }
  catch { try { j = await relayJSON(url, { timeout: 15000 }); } catch { return null; } }
  const v = (j?.hourly?.us_aqi || []).filter((x, i) => x != null && i >= 8 && i <= 20);
  if (!v.length) return null;
  const max = Math.round(Math.max(...v));
  return { aqi: max, ...aqiLabel(max) };
}
