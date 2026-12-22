// /api/chat: the travel agent chat on the home page. Sends the conversation to a free AI model
// and returns the updated trip plus the next question. See ../lib/chat-core.mjs for providers.
// Guards: only this site's pages may call it, capped input, a per-device hourly limit, and a
// daily dollar cap on the one provider that costs anything (Netlify AI Gateway credits).
import { getStore } from '@netlify/blobs';
import { providers, request, readAnswer, parseJson, clean, gatewayUsd } from '../lib/chat-core.mjs';
import { Limiter, DayBudget, memoryStore, originOk } from '../lib/claude-core.mjs';

const env = k => (globalThis.Netlify?.env?.get?.(k) ?? process.env[k]);
const limiter = new Limiter({ perIpHour: +env('RAAHI_AI_PER_DEVICE_HOUR') || 40, perDay: +env('RAAHI_AI_DAILY') || 600 });
let budget = null;
function gatewayBudget() {
  if (budget) return budget;
  const mem = memoryStore();
  let blobs = null;
  try { blobs = getStore('raahi-chat'); } catch { /* not on Netlify */ }
  const store = {
    get: (k, o) => (blobs ? blobs.get(k, o).catch(() => mem.get(k)) : mem.get(k)),
    setJSON: async (k, v) => { await mem.setJSON(k, v); if (blobs) await blobs.setJSON(k, v).catch(() => null); }
  };
  // About 5 Netlify credits a day at most (180 credits to the dollar).
  budget = new DayBudget({ store, perDay: +env('RAAHI_AI_DAILY') || 600, usdPerDay: +env('RAAHI_AI_DAILY_USD') || 0.03 });
  return budget;
}

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'netlify-cdn-cache-control': 'no-store' } });
const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

async function callOne(p, input, signal) {
  for (const model of [p.model, ...(p.alt || [])]) {
    try { return { ...(await callModel({ ...p, model }, input, signal)), model }; }
    catch (e) { if (e.status !== 404 || model === (p.alt || []).at(-1) || !(p.alt || []).length) throw e; console.error(`chat ${p.id}: ${model} not found, trying the next model`); }
  }
}
async function callModel(p, input, signal) {
  const r = request(p, input);
  const res = await fetch(r.url, { method: 'POST', headers: r.headers, body: JSON.stringify(r.body), signal });
  if (!res.ok) {
    const e = new Error(`${p.id} answered ${res.status}`); e.status = res.status;
    e.detail = (await res.text().catch(() => '')).slice(0, 300);
    throw e;
  }
  const ans = readAnswer(p, await res.json());
  return { ...clean(parseJson(ans.text)), usage: ans.usage };
}

export default async (req, context) => {
  const list = providers(env);
  if (req.method === 'GET') return json(200, { enabled: list.length > 0, providers: list.map(p => ({ id: p.id, model: p.model, free: p.free })), at: new Date().toISOString() });
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!list.length) return json(503, { error: 'The chat AI is off for this site', off: true });
  const hosts = (env('CLAUDE_ALLOWED_HOSTS') || 'raahi-sai7.netlify.app').split(',').map(s => s.trim()).filter(Boolean);
  if (!originOk(req.headers.get('origin') || '', hosts)) return json(403, { error: 'Only Raahi pages can use this' });

  const raw = await req.text();
  if (raw.length > 24000) return json(413, { error: 'That chat is too long. Start a new trip.' });
  let body;
  try { body = JSON.parse(raw); } catch { return json(400, { error: 'Bad request' }); }
  const today = isYmd(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const input = { messages: Array.isArray(body.messages) ? body.messages : [], trip: body.trip && typeof body.trip === 'object' ? body.trip : {}, today };
  if (!input.messages.length) return json(400, { error: 'Say something first' });

  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
  const stop = limiter.take(ip);
  if (stop) return json(429, { error: 'Too many chat messages from this device in the last hour. Raahi reads your trip with its own rules for now.' });

  // A streamed answer may run longer than a plain one on Netlify: send spaces while the model works.
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const beat = setInterval(() => ctrl.enqueue(enc.encode(' ')), 3000);
      let out = null; const tried = [];
      for (const p of list) {
        if (!p.free) {
          const no = await gatewayBudget().take().catch(() => null);
          if (no) { tried.push('gateway: daily cap reached'); continue; }
        }
        const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 25000);
        try {
          const ans = await callOne(p, input, ac.signal);
          if (!p.free) await gatewayBudget().spend(gatewayUsd(ans.usage)).catch(() => null);
          out = { ...ans, provider: p.id, free: p.free };
          break;
        } catch (e) {
          console.error(`chat ${p.id}:`, e.status ?? '', e.message, e.detail || '');
          tried.push(`${p.id}: ${e.status || e.name || 'error'} ${String(e.detail || '').replace(/\s+/g, ' ').slice(0, 160)}`.trim());
        } finally { clearTimeout(timer); }
      }
      clearInterval(beat);
      ctrl.enqueue(enc.encode(JSON.stringify(out || { error: 'The chat AI is busy right now. Raahi reads your trip with its own rules for now.', tried })));
      ctrl.close();
    }
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};

export const config = { path: '/api/chat' };
