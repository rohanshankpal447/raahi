// Polite fetching for free public APIs: a few requests at a time per host, and a short
// back-off when a host says it is busy (429 or 503), instead of failing at once.
const pools = {};
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function getJSON(url, { max = 3, init = {}, timeout = 15000, tries = 3 } = {}) {
  const host = new URL(url).host;
  const pool = pools[host] ||= { active: 0, queue: [] };
  if (pool.active >= max) await new Promise(r => pool.queue.push(r));
  pool.active++;
  try {
    for (let a = 0; a < tries; a++) {
      const r = await fetch(url, { ...init, signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeout) : undefined });
      if (r.status === 429 || r.status === 503) { await sleep(Math.min(6000, (+r.headers?.get?.('retry-after') || 0) * 1000 || 1200 * (a + 1) ** 2)); continue; }
      if (!r.ok) throw new Error(`${host} answered ${r.status}`);
      return await r.json();
    }
    throw new Error(`${host} is busy`);
  } finally {
    pool.active--;
    pool.queue.shift()?.();
  }
}

// Fallback through Raahi's own relay (/api/osm) when a free map service will not answer this
// browser directly. Only on the live site; tests and local copies skip it.
export async function relayJSON(url, { body = null, timeout = 55000 } = {}) {
  if (typeof location === 'undefined' || !/^https?:$/.test(location.protocol)) throw new Error('No relay here');
  const r = await fetch(`/api/osm?u=${encodeURIComponent(url)}`, { method: body ? 'POST' : 'GET', body, headers: body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}, signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeout) : undefined });
  const j = r.ok ? await r.json().catch(() => null) : null;
  if (!j || (j.error && !Array.isArray(j))) throw new Error('Map service is busy, try again in a minute');
  return j;
}
