// Claude for every visitor, paid by the site owner's Anthropic key, which lives only in the
// Netlify environment variable ANTHROPIC_API_KEY and never reaches the browser.
// Guards: only this site's pages may call it, fixed tasks with capped input and output,
// a per-device hourly limit, a daily limit, and a short memory cache for repeated questions.
// The hard money cap is the monthly spend limit set in the Anthropic Console.
// Off unless RAAHI_CLAUDE=on is set: see siteSwitchOn in ../lib/claude-core.mjs.
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { getStore } from '@netlify/blobs';
import { siteSwitchOn, TASKS, SYSTEM, MODEL_DEFAULT, BadInput, Limiter, DayBudget, memoryStore, originOk, usd } from '../lib/claude-core.mjs';

const env = k => (globalThis.Netlify?.env?.get?.(k) ?? process.env[k]);
const limiter = new Limiter({ perIpHour: +env('CLAUDE_PER_DEVICE_HOUR') || 20, perDay: +env('CLAUDE_DAILY_LIMIT') || 400 });
// Shared daily cap: requests and US dollars across every copy of this function. Falls back to memory off Netlify.
let budget = null;
function dayBudget() {
  if (budget) return budget;
  const mem = memoryStore();
  let blobs = null;
  try { blobs = getStore('raahi-claude'); } catch { /* not on Netlify */ }
  const store = {
    get: (k, o) => (blobs ? blobs.get(k, o).catch(() => mem.get(k)) : mem.get(k)),
    setJSON: async (k, v) => { await mem.setJSON(k, v); if (blobs) await blobs.setJSON(k, v).catch(() => null); }
  };
  budget = new DayBudget({ store, perDay: +env('CLAUDE_DAILY_LIMIT') || 400, usdPerDay: +env('CLAUDE_DAILY_USD') || 1 });
  return budget;
}
const cache = new Map();
let client = null;

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'netlify-cdn-cache-control': 'no-store' } });

export default async (req, context) => {
  const key = env('ANTHROPIC_API_KEY') || env('CLAUDE_API_KEY') || env('ANTHROPIC_KEY');
  const model = env('CLAUDE_MODEL') || MODEL_DEFAULT;
  const on = siteSwitchOn(env);
  if (req.method === 'GET') return json(200, { enabled: on && !!key, locked: !on, model, at: new Date().toISOString() });
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!on) return json(503, { error: 'Claude is switched off for this site', locked: true });
  if (!key) return json(503, { error: 'Claude is not switched on for this site yet' });
  const hosts = (env('CLAUDE_ALLOWED_HOSTS') || 'raahi-sai7.netlify.app').split(',').map(s => s.trim()).filter(Boolean);
  if (!originOk(req.headers.get('origin') || '', hosts)) return json(403, { error: 'Only Raahi pages can use this' });

  const raw = await req.text();
  if (raw.length > 40000) return json(413, { error: 'Request too large' });
  let body;
  try { body = JSON.parse(raw); } catch { return json(400, { error: 'Bad request' }); }
  const task = TASKS[body.task];
  if (!task) return json(400, { error: 'Unknown task' });
  let built;
  try { built = task.build(body.input || {}); } catch (e) { return json(400, { error: e instanceof BadInput ? e.message : 'Bad request' }); }

  const ck = body.task + ':' + built.text;
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return json(200, { ...hit.out, cached: true });

  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
  const stop = limiter.take(ip) || await dayBudget().take().catch(() => null);
  if (stop) return json(429, { error: stop });

  client ||= new Anthropic({ apiKey: key, maxRetries: 1, timeout: 50000 });
  // A streamed response may run for 60 seconds on Netlify, against 10 for a plain one,
  // so send a space every few seconds while Claude works, then the JSON answer.
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const beat = setInterval(() => ctrl.enqueue(enc.encode(' ')), 4000);
      let out;
      try {
        const msg = await client.messages.stream({
          model, max_tokens: task.maxTokens, system: SYSTEM,
          messages: [{ role: 'user', content: built.text }],
          output_config: { effort: 'low', format: jsonSchemaOutputFormat(task.schema) }
        }).finalMessage();
        if (msg.stop_reason === 'refusal') out = { error: 'Claude declined this request' };
        else if (msg.stop_reason === 'max_tokens') { console.error(`claude ${body.task}: answer cut at ${task.maxTokens} tokens`); out = { error: 'Claude\'s answer ran too long. Try again with a shorter request.' }; }
        else {
          const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
          const parsed = msg.parsed_output ?? JSON.parse(text);
          const u = msg.usage || {};
          out = { result: task.clean(parsed, built.known), usage: { input: u.input_tokens || 0, output: u.output_tokens || 0, usd: usd(model, u.input_tokens || 0, u.output_tokens || 0) }, model };
          await dayBudget().spend(out.usage.usd).catch(() => null);
          cache.set(ck, { at: Date.now(), out });
          if (cache.size > 300) cache.delete(cache.keys().next().value);
        }
      } catch (e) {
        console.error(`claude ${body.task}:`, e?.status ?? '', e?.message || e);
        out = { error: e instanceof Anthropic.AuthenticationError ? 'The Claude key on the server is not valid'
          : e instanceof Anthropic.PermissionDeniedError ? 'The Claude account has hit its spend limit or lacks access'
          : e instanceof Anthropic.RateLimitError ? 'Claude is busy, try again in a minute'
          : e instanceof Anthropic.APIError ? `Claude could not answer (${e.status ?? 'network'})`
          : 'Claude sent an answer Raahi could not read' };
      } finally { clearInterval(beat); }
      ctrl.enqueue(enc.encode(JSON.stringify(out)));
      ctrl.close();
    }
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};

export const config = { path: '/api/claude' };
