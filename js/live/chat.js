// The chat AI behind the travel agent (/api/chat). It reads a whole conversation like a person
// would; when it is off, busy or unreachable, the agent falls back to Raahi's own rules (agent.js).
import * as S from '../store.js';
import { today } from '../ui.js';

// The device switch in Connectors. On unless this person turns it off.
export const chatWanted = () => S.settings().chatAi !== false;
export function setChatWanted(on) { const s = S.settings(); s.chatAi = !!on; S.saveSettings(s); st = null; }

let st = null, stAt = 0;
export async function chatStatus() {
  if (st && Date.now() - stAt < (st.enabled ? 600e3 : 60e3)) return st;
  try {
    const r = await fetch(`/api/chat?t=${Date.now()}`, { cache: 'no-store' });
    st = r.ok && /json/.test(r.headers.get('content-type') || '') ? await r.json() : { enabled: false, error: `answered ${r.status}` };
  } catch (e) { st = { enabled: false, error: e.message || 'no answer' }; }
  stAt = Date.now();
  return st;
}

// One turn: the chat so far ({ role: 'user'|'assistant', content }) and the trip as Raahi has it.
export async function chatTurn(messages, trip) {
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 45000);
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages, trip, today: today() }), signal: ctl.signal });
    let j;
    try { j = JSON.parse(await r.text()); } catch { throw new Error('The chat AI sent something Raahi could not read'); }
    if (!r.ok || j.error) { if (r.status === 503) st = { enabled: false, off: true }; throw new Error(j.error || `The chat AI answered ${r.status}`); }
    return j;
  } finally { clearTimeout(timer); }
}
