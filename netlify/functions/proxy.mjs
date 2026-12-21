// Forwards a request to an allowed travel partner with the user's own key.
// The key arrives in a header from the user's browser and is not logged or stored.
const ALLOW = {
  travelpayouts: { hosts: ['api.travelpayouts.com'], headers: k => ({ 'X-Access-Token': k, 'Accept-Encoding': 'gzip, deflate' }) },
  viator: { hosts: ['api.viator.com', 'api.sandbox.viator.com'], headers: k => ({ 'exp-api-key': k, 'Accept': 'application/json;version=2.0', 'Accept-Language': 'en-US', 'Content-Type': 'application/json' }) }
};

export default async (req) => {
  const u = new URL(req.url);
  const p = ALLOW[u.searchParams.get('provider')];
  const key = req.headers.get('x-raahi-key') || '';
  let target;
  try { target = new URL(u.searchParams.get('u') || ''); } catch { return json(400, { error: 'Bad target' }); }
  if (!p || target.protocol !== 'https:' || !p.hosts.includes(target.hostname)) return json(403, { error: 'Not an allowed partner' });
  if (!key || key.length > 200) return json(401, { error: 'Missing key' });
  const init = { method: req.method === 'POST' ? 'POST' : 'GET', headers: p.headers(key) };
  if (init.method === 'POST') init.body = (await req.text()).slice(0, 20000);
  const r = await fetch(target, init);
  const body = await r.text();
  return new Response(body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'application/json', 'cache-control': 'private, max-age=300' } });
};

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
