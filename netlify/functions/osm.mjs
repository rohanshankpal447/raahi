// Relay for the free map services (Photon, Overpass, Nominatim, Open-Meteo geocoding) for when a
// visitor's network cannot reach them directly. Used only as a fallback, so normal traffic still goes
// straight from each browser and the services' fair-use limits are respected. Answers are cached.
import { originOk } from '../lib/claude-core.mjs';

const HOSTS = ['photon.komoot.io', 'overpass-api.de', 'overpass.kumi.systems', 'maps.mail.ru', 'overpass.private.coffee', 'nominatim.openstreetmap.org', 'geocoding-api.open-meteo.com', 'api.open-meteo.com', 'archive-api.open-meteo.com', 'air-quality-api.open-meteo.com'];
const env = k => (globalThis.Netlify?.env?.get?.(k) ?? process.env[k]);
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
let lastNominatim = 0;

export default async req => {
  const hosts = (env('CLAUDE_ALLOWED_HOSTS') || 'raahi-sai7.netlify.app').split(',').map(s => s.trim()).filter(Boolean);
  if (!originOk(req.headers.get('origin') || req.headers.get('referer') || '', hosts)) return json(403, { error: 'Only Raahi pages can use this' });
  let target;
  try { target = new URL(new URL(req.url).searchParams.get('u') || ''); } catch { return json(400, { error: 'Bad target' }); }
  if (target.protocol !== 'https:' || !HOSTS.includes(target.hostname)) return json(403, { error: 'Not an allowed map service' });
  if (target.hostname.startsWith('nominatim')) {
    const wait = 1100 - (Date.now() - lastNominatim);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastNominatim = Date.now();
  }
  const init = { method: req.method === 'POST' ? 'POST' : 'GET', headers: { 'User-Agent': 'Raahi trip planner (https://raahi-sai7.netlify.app)', Accept: 'application/json' }, signal: AbortSignal.timeout(50000) };
  if (init.method === 'POST') { init.body = (await req.text()).slice(0, 8000); init.headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  // Streamed, so a slow Overpass answer may take up to 60 seconds instead of the 10 a plain reply gets.
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const beat = setInterval(() => ctrl.enqueue(enc.encode(' ')), 4000);
      let out;
      try {
        const r = await fetch(target, init);
        const body = await r.text();
        out = r.ok && /^\s*[[{]/.test(body) ? body : JSON.stringify({ error: `${target.hostname} answered ${r.status}` });
      } catch { out = JSON.stringify({ error: `${target.hostname} did not answer` }); }
      clearInterval(beat);
      ctrl.enqueue(enc.encode(out));
      ctrl.close();
    }
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};

export const config = { path: '/api/osm' };
