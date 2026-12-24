// One-shot AI tasks (see netlify/lib/ai-tasks.mjs): fix a place name, a local guide's list for a
// remote town, a brief fitted to one trip. Answers are kept on this device so a trip never asks twice,
// and the server keeps a shared copy too. Off when the traveller turned the AI off in Settings.
import { chatWanted, chatStatus } from './chat.js';

const KEY = 'raahi.ai';
const DAYS = { resolve: 180, places: 30, brief: 7 };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const keyOf = (task, input) => task + ':' + JSON.stringify(input);
let failedAt = 0, lastErr = '';

export async function aiReady() {
  if (!chatWanted() || Date.now() - failedAt < 120e3) return false;
  const st = await chatStatus();
  return !!st.enabled && !st.capped?.tasks;
}

// Why the AI cannot answer right now, in words for the traveller.
export async function aiWhyNot() {
  if (!chatWanted()) return 'The AI is off in Settings';
  if (Date.now() - failedAt < 120e3 && lastErr) return lastErr;
  const st = await chatStatus();
  if (st.capped?.tasks) return 'Raahi\'s free AI allowance for today is used up; it is back after midnight, India time';
  return st.enabled ? '' : 'The AI is off for this site';
}

export function aiCached(task, input) {
  const hit = load()[keyOf(task, input)];
  return hit && Date.now() - hit.at < (DAYS[task] || 30) * 864e5 ? hit.result : null;
}

const pending = new Map();
export async function aiTask(task, input, { timeout = 50000 } = {}) {
  const k = keyOf(task, input);
  const hit = aiCached(task, input);
  if (hit) return hit;
  if (pending.has(k)) return pending.get(k);
  const p = (async () => {
    if (!(await aiReady())) throw new Error((await aiWhyNot()) || 'The AI is not available right now');
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task, input }), signal: ctl.signal });
      let j;
      try { j = JSON.parse(await r.text()); } catch { throw new Error('The AI sent something Raahi could not read'); }
      if (!r.ok || j.error || !j.result) throw new Error(j.error || `The AI answered ${r.status}`);
      const all = load();
      all[k] = { at: Date.now(), result: j.result };
      // Keep the store small: the newest 60 answers.
      const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
      keys.slice(60).forEach(x => delete all[x]);
      try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* storage full: skip */ }
      return j.result;
    } catch (e) { failedAt = Date.now(); lastErr = e.name === 'AbortError' ? 'The AI took too long to answer' : e.message || ''; throw e; } finally { clearTimeout(t); }
  })();
  pending.set(k, p);
  try { return await p; } finally { pending.delete(k); }
}
