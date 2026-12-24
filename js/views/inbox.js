// The owner's feedback inbox: everything travellers sent, newest first. Needs the inbox key once per device.
import { esc, $, toast, fresh, copy } from '../ui.js';

const KEY = 'raahi.inboxKey';
export async function render(el) {
  el = fresh(el);
  const saved = (() => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } })();
  el.innerHTML = `<section class="band"><div class="wrap" style="max-width:860px">
    <h1>Feedback inbox</h1>
    <form class="row" id="ib" autocomplete="off"><label class="f" style="flex:1 1 260px">Inbox key<input id="ib-key" type="password" value="${esc(saved)}" autocomplete="off"></label><button class="btn" type="submit">Open</button><button class="ghost" id="ib-copy" type="button">Copy all as text</button></form>
    <div id="ib-list"><p class="small mute">${saved ? 'Loading.' : 'Enter the inbox key.'}</p></div></div></section>`;
  let items = [];
  const load = async () => {
    const key = $('#ib-key', el).value.trim(); if (!key) return;
    const box = $('#ib-list', el); box.innerHTML = '<p class="small mute">Loading.</p>';
    try {
      const r = await fetch('/api/feedback', { headers: { 'x-raahi-key': key }, cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      try { localStorage.setItem(KEY, key); } catch { /* private mode */ }
      items = j.items || [];
      box.innerHTML = items.length ? items.map(x => `<article class="card fbi"><p class="small mute">${esc(new Date(x.at).toLocaleString('en-IN'))} · <b>${esc(x.kind)}</b>${x.voice ? ' · spoken' : ''}${x.page ? ` · from ${esc(x.page)}` : ''}${x.name ? ` · ${esc(x.name)}` : ''}${x.contact ? ` (${esc(x.contact)})` : ''}</p><p>${esc(x.text)}</p><p class="small mute">${esc(x.device)}</p></article>`).join('') : '<p class="mute">No feedback yet.</p>';
    } catch (e) { box.innerHTML = `<p class="mute">${esc(e.message || 'Could not open the inbox')}</p>`; }
  };
  $('#ib', el).addEventListener('submit', e => { e.preventDefault(); load(); });
  $('#ib-copy', el).addEventListener('click', () => { if (!items.length) { toast('Open the inbox first'); return; } copy(items.map(x => `[${x.at}] ${x.kind}${x.page ? ` (${x.page})` : ''}: ${x.text}`).join('\n')); });
  if (saved) load();
}
