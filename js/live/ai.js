// Optional: Claude refines durations, best times and tips with the user's own API key, called from their browser.
import { cfg } from '../connectors.js';

export async function refine(dest, places, prof) {
  const key = cfg().keys.claude;
  if (!key) throw new Error('Add a Claude API key in Settings');
  const list = places.slice(0, 40).map(p => ({ id: p.id, name: p.name, cat: p.cat, hours: p.sessions ? p.sessions.map(s => s.join('-')).join(', ') : p.open ? `${p.open}-${p.close}` : '' }));
  const prompt = `You help plan a trip to ${dest}. Traveller: pace ${prof.pace}, interests ${Object.entries(prof.weights).filter(([, w]) => w >= 0.7).map(([k]) => k).join(', ') || 'general'}${prof.gems ? ', prefers lesser-known places' : ''}.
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
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  return json;
}
