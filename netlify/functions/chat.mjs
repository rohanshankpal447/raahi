// /api/chat: the travel agent chat on the home page, and one-shot AI tasks ({ task, input }) such as
// fixing a misspelt place, a local guide's list for a remote town, and a brief fitted to one trip.
// Providers: see ../lib/chat-core.mjs. Task prompts: ../lib/ai-tasks.mjs.
// Guards: only this site's pages may call it, capped input, a per-device hourly limit, a daily dollar
// cap on the one provider that costs anything (Netlify AI Gateway credits), and a shared cache so the
// same task is never paid for twice.
import { getStore } from '@netlify/blobs';
import { providers, request, readAnswer, parseJson, clean, gatewayUsd } from '../lib/chat-core.mjs';
import { TASKS, BadTask, taskRequest, fromClaudeTask } from '../lib/ai-tasks.mjs';
import { Limiter, DayBudget, memoryStore, originOk, TASKS as CLAUDE_TASKS, SYSTEM as CLAUDE_SYSTEM, BadInput } from '../lib/claude-core.mjs';

const env = k => (globalThis.Netlify?.env?.get?.(k) ?? process.env[k]);
const off = v => /^(off|no|false|0)$/i.test(String(v ?? '').trim());
const limiter = new Limiter({ perIpHour: +env('RAAHI_AI_PER_DEVICE_HOUR') || 60, perDay: +env('RAAHI_AI_DAILY') || 800 });
const TTL_DAYS = { resolve: 180, places: 60, brief: 14, transport: 7, 'claude:refine': 30, 'claude:pack': 7, 'claude:eats': 3 };

function store(name) {
  const mem = memoryStore();
  let blobs = null;
  try { blobs = getStore(name); } catch { /* not on Netlify */ }
  return {
    get: (k, o) => (blobs ? blobs.get(k, o).catch(() => mem.get(k)) : mem.get(k)),
    setJSON: async (k, v) => { await mem.setJSON(k, v); if (blobs) await blobs.setJSON(k, v).catch(() => null); }
  };
}
let chatBudget = null, taskBudget = null, cache = null;
// Netlify credits (180 to the dollar): the chat and the one-shot tasks each have their own daily cap,
// so a busy day of local guides and briefs never stops the chat. About 6 credits a day at most.
const gatewayBudget = kind => kind === 'chat'
  ? (chatBudget ||= new DayBudget({ store: store('raahi-chat'), perDay: +env('RAAHI_AI_DAILY') || 800, usdPerDay: +env('RAAHI_AI_DAILY_USD') || 0.015 }))
  : (taskBudget ||= new DayBudget({ store: store('raahi-ai-budget'), perDay: +env('RAAHI_AI_DAILY') || 800, usdPerDay: +env('RAAHI_AI_TASKS_DAILY_USD') || 0.02 }));
const answers = () => (cache ||= store('raahi-ai'));

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'netlify-cdn-cache-control': 'no-store' } });
const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].slice(0, 16).map(x => x.toString(16).padStart(2, '0')).join(''); }

// One provider: its model, then the next model names when one is not found (404).
async function callProvider(p, build, signal) {
  const models = [p.model, ...(p.alt || [])];
  for (let i = 0; i < models.length; i++) {
    const q = { ...p, model: models[i] };
    try { return { ...(await callModel(q, build(q), signal)), model: q.model }; }
    catch (e) { if (e.status !== 404 || i === models.length - 1) throw e; console.error(`ai ${p.id}: ${q.model} not found, trying the next model`); }
  }
}
async function callModel(p, r, signal) {
  const res = await fetch(r.url, { method: 'POST', headers: r.headers, body: JSON.stringify(r.body), signal });
  if (!res.ok) {
    const e = new Error(`${p.id} answered ${res.status}`); e.status = res.status;
    e.detail = (await res.text().catch(() => '')).slice(0, 300);
    throw e;
  }
  return readAnswer(p, await res.json());
}

// Try each provider in order; the paid one only within its daily cap.
async function run(list, attempt, kind = 'task') {
  const tried = [];
  for (const p of list) {
    if (!p.free) {
      const no = await gatewayBudget(kind).take().catch(() => null);
      if (no) { tried.push('gateway: daily cap reached'); continue; }
    }
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), 40000);
    try {
      const out = await attempt(p, ac.signal);
      if (!p.free) await gatewayBudget(kind).spend(gatewayUsd(out.usage || { input: 0, output: 0 })).catch(() => null);
      return { ...out, provider: p.id, free: p.free };
    } catch (e) {
      console.error(`ai ${p.id}:`, e.status ?? '', e.message, e.detail || '');
      tried.push(`${p.id}: ${e.status || e.name || 'error'} ${String(e.detail || '').replace(/\s+/g, ' ').slice(0, 160)}`.trim());
    } finally { clearTimeout(timer); }
  }
  if (tried.length && tried.every(t => /daily cap/.test(t))) return { error: 'Raahi\'s free AI allowance for today is used up. It is back after midnight, India time; plans still work with Raahi\'s own rules.', capped: true, tried };
  return { error: 'The AI is busy right now. Raahi uses its own rules for now.', tried };
}

// A streamed answer may run longer than a plain one on Netlify: send spaces while the model works.
function streamed(work) {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    async start(ctrl) {
      const beat = setInterval(() => ctrl.enqueue(enc.encode(' ')), 3000);
      let out;
      try { out = await work(); } catch (e) { out = { error: e.message || 'Something went wrong' }; }
      clearInterval(beat);
      ctrl.enqueue(enc.encode(JSON.stringify(out)));
      ctrl.close();
    }
  }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

export default async (req, context) => {
  const list = providers(env);
  if (req.method === 'GET') {
    // Only the paid gateway has a cap: with no free provider, say when today's allowance is gone.
    const paidOnly = list.length > 0 && !list.some(p => p.free);
    const capped = paidOnly ? { tasks: !(await gatewayBudget('task').left().catch(() => true)), chat: !(await gatewayBudget('chat').left().catch(() => true)) } : { tasks: false, chat: false };
    return json(200, { enabled: list.length > 0, capped, providers: list.map(p => ({ id: p.id, model: p.model, free: p.free })), tasks: Object.keys(TASKS), at: new Date().toISOString() });
  }
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!list.length) return json(503, { error: 'The AI is off for this site', off: true });
  const hosts = (env('CLAUDE_ALLOWED_HOSTS') || 'raahi-sai7.netlify.app').split(',').map(s => s.trim()).filter(Boolean);
  if (!originOk(req.headers.get('origin') || '', hosts)) return json(403, { error: 'Only Raahi pages can use this' });

  const raw = await req.text();
  if (raw.length > 24000) return json(413, { error: 'That is too long. Start a new trip.' });
  let body;
  try { body = JSON.parse(raw); } catch { return json(400, { error: 'Bad request' }); }
  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';

  // One-shot tasks, answered from the shared cache when anyone asked the same before.
  if (body.task && body.task !== 'chat') {
    const ct = String(body.task).startsWith('claude:') ? CLAUDE_TASKS[String(body.task).slice(7)] : null;
    const T = ct ? fromClaudeTask(ct, CLAUDE_SYSTEM) : TASKS[body.task];
    if (!T) return json(400, { error: 'Unknown task' });
    let built;
    try { built = T.build(body.input || {}); } catch (e) { return json(400, { error: e instanceof BadTask || e instanceof BadInput ? e.message : 'Bad request' }); }
    const ck = `${body.task}-${await sha(built.key)}`;
    const hit = await answers().get(ck, { type: 'json' }).catch(() => null);
    if (hit && Date.now() - hit.at < (TTL_DAYS[body.task] || 30) * 864e5) return json(200, { result: hit.result, provider: hit.provider, cached: true });
    if (limiter.take(ip)) return json(429, { error: 'Too many AI requests from this device in the last hour.' });
    const ground = !off(env('RAAHI_GEMINI_GROUND'));
    return streamed(async () => {
      const out = await run(list, async (p, signal) => {
        const g = ground && p.id === 'gemini' && !!T.ground;
        let ans;
        try { ans = await callProvider(p, q => taskRequest(q, T, built.text, { ground: g }), signal); }
        catch (e) { if (!g || ![400, 403, 429].includes(e.status)) throw e; ans = await callProvider(p, q => taskRequest(q, T, built.text), signal); }
        return { result: T.clean(parseJson(ans.text), built.known), usage: ans.usage, model: ans.model, grounded: g };
      });
      if (out.result) await answers().setJSON(ck, { at: Date.now(), result: out.result, provider: out.provider }).catch(() => null);
      return out;
    });
  }

  // The trip chat.
  const today = isYmd(body.today) ? body.today : new Date().toISOString().slice(0, 10);
  const input = { messages: Array.isArray(body.messages) ? body.messages : [], trip: body.trip && typeof body.trip === 'object' ? body.trip : {}, today };
  if (!input.messages.length) return json(400, { error: 'Say something first' });
  if (limiter.take(ip)) return json(429, { error: 'Too many chat messages from this device in the last hour. Raahi reads your trip with its own rules for now.' });
  return streamed(async () => run(list, async (p, signal) => {
    const ans = await callProvider(p, q => request(q, input), signal);
    return { ...clean(parseJson(ans.text)), usage: ans.usage, model: ans.model };
  }, 'chat'));
};

export const config = { path: '/api/chat' };
