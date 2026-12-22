// /api/feedback: travellers send feedback (typed or spoken); the owner reads it with the inbox key.
// Kept in Netlify Blobs (store "raahi-feedback"). Reading needs the key whose SHA-256 is below, or the
// Netlify environment variable RAAHI_ADMIN_KEY. A scheduled GitHub Action copies new feedback into the
// repository's "feedback" branch, so the next development session can read it.
import { getStore } from '@netlify/blobs';
import { Limiter, originOk } from '../lib/claude-core.mjs';

const ADMIN_HASH = 'a0219e9b5150e7af7bc01bc3c1f45f8c9462ea6739567590ccc8192c5e397623';
const env = k => (globalThis.Netlify?.env?.get?.(k) ?? process.env[k]);
const limiter = new Limiter({ perIpHour: 12, perDay: 500 });
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
const KINDS = ['bug', 'idea', 'confusing', 'love', 'other'];

export default async (req, context) => {
  let store;
  try { store = getStore('raahi-feedback'); } catch { return json(503, { error: 'Feedback storage is not available here' }); }
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const key = url.searchParams.get('key') || req.headers.get('x-raahi-key') || '';
    if (!key || !((await sha(key)) === ADMIN_HASH || (env('RAAHI_ADMIN_KEY') && key === env('RAAHI_ADMIN_KEY')))) return json(401, { error: 'Wrong or missing inbox key' });
    const since = +(url.searchParams.get('since') || 0);
    const { blobs } = await store.list({ prefix: 'fb/' });
    const keys = blobs.map(b => b.key).filter(k => +k.split('/')[1].split('-')[0] > since).sort().reverse().slice(0, 300);
    const items = (await Promise.all(keys.map(k => store.get(k, { type: 'json' }).then(v => v && { id: k, ...v }).catch(() => null)))).filter(Boolean);
    return json(200, { count: items.length, items });
  }
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  const hosts = (env('CLAUDE_ALLOWED_HOSTS') || 'raahi-sai7.netlify.app').split(',').map(s => s.trim()).filter(Boolean);
  if (!originOk(req.headers.get('origin') || '', hosts)) return json(403, { error: 'Only Raahi pages can send feedback' });
  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown';
  if (limiter.take(ip)) return json(429, { error: 'Thanks! That is a lot of feedback in an hour: try again later.' });
  const raw = await req.text();
  if (raw.length > 12000) return json(413, { error: 'That is too long' });
  let b; try { b = JSON.parse(raw); } catch { return json(400, { error: 'Bad request' }); }
  const text = clip(b.text, 4000);
  if (text.length < 3) return json(400, { error: 'Write or say a little more' });
  const item = { at: new Date().toISOString(), kind: KINDS.includes(b.kind) ? b.kind : 'other', text, voice: !!b.voice, page: clip(b.page, 200), name: clip(b.name, 80), contact: clip(b.contact, 120), device: clip(b.device, 200), version: clip(b.version, 20) };
  const id = `fb/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await store.setJSON(id, item);
  return json(200, { ok: true, id });
};

export const config = { path: '/api/feedback' };
