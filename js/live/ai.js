// Claude for Raahi. First choice: the site's own server function (/api/claude), which holds the
// owner's key and works for every visitor. Fallback: a visitor's own key from Connectors, sent from
// their browser straight to Anthropic (refine only).
import { cfg } from '../connectors.js';
import * as S from '../store.js';
import { chatWanted, chatStatus } from './chat.js';

// A yes is kept for the session; a no is checked again after a minute (a cold function can fail once).
let st = null, stAt = 0;
export async function serverStatus() {
  if (st && (st.enabled || Date.now() - stAt < 60e3)) return st;
  for (let a = 0; a < 3; a++) {
    if (a) await new Promise(r => setTimeout(r, 700 * a));
    try {
      // A fresh address each time, so no cache between here and the function can answer for it.
      const r = await fetch(`/api/claude?t=${Date.now()}`, { cache: 'no-store' });
      const isJson = /json/.test(r.headers.get('content-type') || '');
      if (r.ok && isJson) { st = await r.json(); break; }
      st = { enabled: false, unknown: true, error: `answered ${r.status}` };
    } catch (e) { st = { enabled: false, unknown: true, error: e.message || 'no answer' }; }
  }
  stAt = Date.now();
  return st;
}
// Only a clear "not switched on" from the site turns Claude off; a failed check lets the request try.
// A request that the site answers with "not switched on" is remembered for this browser session.
const NO = 'raahi.noClaude';
const said = () => { try { return sessionStorage.getItem(NO) === '1'; } catch { return false; } };
// The device switch in Connectors. Off until this person turns it on, so no Claude tokens are used by default.
export const aiWanted = () => S.settings().ai === true;
export function setAiWanted(on) { const s = S.settings(); s.ai = !!on; S.saveSettings(s); st = null; }
// Claude when its switch is on and the site (or this browser's key) has it; otherwise the free AI
// behind the trip chat answers the same tasks.
const claudeOn = async () => {
  if (!aiWanted()) return false;
  if (cfg().keys.claude) return true;
  const x = await serverStatus();
  // A clear answer from the site decides; when the check itself failed, let a request try.
  return x.enabled || (!!x.unknown && !said());
};
const freeOn = async () => chatWanted() && !!(await chatStatus()).enabled;
export const aiOn = async () => (await claudeOn()) || freeOn();
// Which AI answers: 'claude', 'free' or ''. The free one is called "Raahi AI" on screen.
export const aiKind = async () => (await claudeOn()) ? 'claude' : (await freeOn()) ? 'free' : '';
export const aiLabel = async () => ((await aiKind()) === 'claude' ? 'Claude' : 'Raahi AI');
// The free AI is free when the site has its own Gemini or Groq key; on Netlify credits it is not.
export const freeIsFree = async () => !!(await chatStatus()).providers?.[0]?.free;

async function freeTask(task, input) {
  const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: `claude:${task}`, input }) });
  let j;
  try { j = JSON.parse(await r.text()); } catch { throw new Error('The AI sent something Raahi could not read'); }
  if (!r.ok || j.error || !j.result) throw new Error(j.error || 'The AI is not available right now');
  return { result: j.result, cached: !!j.cached, free: true, usage: { usd: 0 }, model: j.model || j.provider };
}

// Running total of what Claude answers cost on this device, shown in Connectors.
function tally(usage) {
  if (!usage) return;
  const s = S.settings();
  const t = s.aiSpend || { usd: 0, n: 0 };
  s.aiSpend = { usd: +(t.usd + (usage.usd || 0)).toFixed(5), n: t.n + 1 };
  S.saveSettings(s);
}

export async function claude(task, input) {
  if (!(await claudeOn())) {
    if (await freeOn()) return freeTask(task, input);
    throw new Error('The AI is off on this device: turn it on in Connectors');
  }
  const r = await fetch('/api/claude', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task, input }) });
  let j;
  try { j = await r.json(); } catch { throw new Error('Claude is not available right now'); }
  if (r.status === 503) { try { sessionStorage.setItem(NO, '1'); } catch { /* private mode */ } }
  else if (r.ok) { try { sessionStorage.removeItem(NO); } catch { /* private mode */ } st = { enabled: true, model: j.model }; stAt = Date.now(); }
  if (!r.ok || j.error) throw new Error(j.error || 'Claude is not available right now');
  tally(j.usage);
  return j;
}

export const profileFor = prof => ({
  pace: prof.pace, gems: !!prof.gems, diet: prof.diet || 'any', budget: prof.budget || 'mid',
  interests: Object.entries(prof.weights || {}).filter(([, w]) => w >= 0.7).map(([k]) => k)
});

const hoursOf = p => p.sessions ? p.sessions.map(s => s.join('-')).join(', ') : p.open ? `${p.open}-${p.close}` : '';

export async function refine(dest, places, prof) {
  if (!(await claudeOn())) {
    if (!(await freeOn())) throw new Error('The AI is off on this device: turn it on in Connectors');
    const list = places.slice(0, 40).map(p => ({ id: p.id, name: p.name, cat: p.cat, hours: hoursOf(p) }));
    return (await freeTask('refine', { dest, places: list, profile: profileFor(prof) })).result;
  }
  const list = places.slice(0, 40).map(p => ({ id: p.id, name: p.name, cat: p.cat, hours: hoursOf(p) }));
  const ss = await serverStatus();
  if (ss.enabled || (ss.unknown && !cfg().keys.claude && !said())) return (await claude('refine', { dest, places: list, profile: profileFor(prof) })).result;
  const key = cfg().keys.claude;
  if (!key) throw new Error('Claude is not switched on for this site yet');
  const prompt = `You help plan a trip to ${dest}. Traveller: pace ${prof.pace}, interests ${profileFor(prof).interests.join(', ') || 'general'}${prof.gems ? ', prefers lesser-known places' : ''}.
For each place below return JSON only: {"places":[{"id":"...","dur":hours on site as a number,"best":"sunrise|morning|afternoon|sunset|evening|null","gem":true if locals love it and tour groups skip it,"skip":true if it is not worth a visitor's time,"tip":"one practical tip under 20 words"}],"tips":["up to 4 destination tips"]}.
Use only places in the list; if unsure, use null and say so in the tip. Places: ${JSON.stringify(list)}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 4000, messages: [{ role: 'user', content: prompt }] })
  });
  if (!r.ok) throw new Error('Claude request failed: ' + r.status);
  const j = await r.json();
  const text = (j.content || []).map(c => c.text || '').join('');
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}
