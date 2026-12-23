// Connectors: which sites Raahi searches, in what order, and the keys that switch on live data.
import * as S from '../store.js';
import { serverStatus, aiWanted, setAiWanted } from '../live/ai.js';
import { chatWanted, setChatWanted, chatStatus } from '../live/chat.js';
import { esc, $, $$, toast, fresh, sheet } from '../ui.js';
import { icon } from '../icons.js';
import * as C from '../connectors.js';
import { clearCache } from '../live/build.js';
import { forgetAll } from '../live/trip.js';
import { attach, resolve } from '../live/ac.js';
import { fxPicker, fxConverter, bindFx } from '../fxui.js';

const KEYS = [
  ['google', 'Google Maps API key', 'Ratings, review counts, opening hours and photos from Google, and better hidden-gem detection.', 'https://console.cloud.google.com/google/maps-apis/credentials', 'Create a key with Maps JavaScript API and Places API (New) enabled, then restrict it to the website https://raahi-sai7.netlify.app/*. Google gives a monthly free allowance; a billing account is required.'],
  ['travelpayouts', 'Travelpayouts token', 'Recent fares inside the Flights tab, with booking links.', 'https://www.travelpayouts.com/', 'Free sign-up; the token is under Profile, API token.'],
  ['viator', 'Viator partner API key', 'Tours with prices, ratings and photos on Explore.', 'https://partnerresources.viator.com/', 'Join the Viator affiliate programme; basic API access comes with it.'],
  ['claude', 'Claude API key', 'Optional. Used from this browser when Claude-powered planning is on and the site owner has not switched Claude on for everyone.', 'https://console.anthropic.com/', 'Pay as you go. The key is sent from your browser straight to Anthropic.']
];
const IDS = [['agoda', 'Agoda partner ID (cid)'], ['booking', 'Booking.com affiliate ID (aid)'], ['gyg', 'GetYourGuide partner ID'], ['klook', 'Klook affiliate ID'], ['viator', 'Viator partner ID (pid)'], ['travelpayouts', 'Travelpayouts marker']];

export async function render(el) {
  el = fresh(el);
  const st = structuredClone(S.settings());
  st.order ||= {}; st.off ||= {}; st.keys ||= {}; st.ids ||= {};
  const prof = S.active();
  const order = cat => st.order[cat] || C.PROVIDERS[cat].map(p => p.id);
  const save = msg => { S.saveSettings(st); if (msg) toast(msg); };

  // One kind of site per row, like iOS Settings; the list itself opens in a sheet where it can be switched and reordered.
  const catList = cat => {
    const list = order(cat).map(id => C.PROVIDERS[cat].find(p => p.id === id)).filter(Boolean);
    C.PROVIDERS[cat].forEach(p => { if (!list.includes(p)) list.push(p); });
    return list;
  };
  const catSum = cat => { const l = catList(cat), on = l.filter(p => !st.off[`${cat}.${p.id}`]); return on.length ? `${on.slice(0, 2).map(p => p.name).join(', ')}${on.length > 2 ? ` and ${on.length - 2} more` : ''}` : 'All off'; };
  const catRows = cat => `<div class="stops" data-cat="${cat}">${catList(cat).map((p, k) => {
    const s = C.status(p), on = !st.off[`${cat}.${p.id}`];
    return `<div class="stopr" data-id="${p.id}"><label class="srow"><span><b>${esc(p.name)}</b>${p.kind === 'link' ? '' : `<span class="small ${s.ok ? 'mute' : 'warn'}" data-st="${cat}.${p.id}">${esc(s.text)}</span>`}</span>
      <span class="switch sm"><input type="checkbox" ${on ? 'checked' : ''} aria-label="${esc(p.name)}"><span class="track" aria-hidden="true"></span></span></label>
      <button class="icbtn up" type="button" data-mv="-1" aria-label="Move ${esc(p.name)} up"${k ? '' : ' disabled'}>${icon('chev')}</button></div>`;
  }).join('')}</div>`;
  const CATS = Object.keys(C.PROVIDERS);
  const sw = (id, on, word, title, what, stId) => `<div class="setrow sw"><label class="switch"><input type="checkbox" id="${id}" role="switch" ${on ? 'checked' : ''}><span class="track" aria-hidden="true"></span>
      <span><b>${esc(title)}: <span id="${word}">${on ? 'On' : 'Off'}</span></b><span class="small mute">${esc(what)}</span><span class="small" id="${stId}">Checking.</span></span></label></div>`;

  el.innerHTML = `
  <section class="band zone"><div class="wrap setwrap">
    <h1>Settings</h1>
    <p class="mute">Saved on this device only.</p>

    <h2 class="set-h">AI</h2>
    <div class="setgroup" id="aisw">
      ${sw('ai-on', aiWanted(), 'ai-word', 'Claude-powered planning', 'Claude tunes each plan, picks restaurants and reads pasted itineraries. Off: Raahi uses its own rules.', 'ai-st')}
      ${sw('chat-on', chatWanted(), 'chat-word', 'AI trip chat', 'The chat reads your trip the way a person would, using a free AI model. Off: Raahi reads it with its own rules.', 'chat-st')}
    </div>

    <h2 class="set-h">You</h2>
    <div class="setgroup">
      <label class="setrow f">Home city<input id="home" value="${esc(prof.home || '')}" placeholder="Where trips start"></label>
      <label class="setrow f">Partner prices come in<select id="cur">${['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map(c => `<option ${c === (st.currency || 'INR') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <div class="setrow f">${fxPicker('Also show budgets in')}</div>
    </div>

    <h2 class="set-h">Sites Raahi opens</h2>
    <div class="setgroup">${CATS.map(cat => `<button class="setrow nav" type="button" data-catopen="${cat}"><span><b>${esc(C.CAT_LABEL[cat])}</b><span class="small mute" data-catsum="${cat}">${esc(catSum(cat))}</span></span>${icon('chev')}</button>`).join('')}</div>

    <details class="setadv"><summary class="set-h">Advanced: keys and partner IDs</summary>
      <p class="small mute">Keys stay in this browser. Google and Claude keys are used straight from your browser; Travelpayouts and Viator keys pass through a small relay on this site that stores nothing. Partner IDs are added to booking links so bookings are credited to you.</p>
      <div class="setgroup">${KEYS.map(([id, label, what, url, how]) => `<label class="setrow f">${esc(label)}<input type="password" data-key="${id}" value="${esc(st.keys[id] || '')}" autocomplete="off" spellcheck="false"><span class="small mute">${esc(what)} ${esc(how)} <a href="${esc(url)}" target="_blank" rel="noopener">Get one</a></span></label>`).join('')}</div>
      <div class="setgroup">${IDS.map(([id, label]) => `<label class="setrow f">${esc(label)}<input data-id="${id}" value="${esc(st.ids[id] || '')}" autocomplete="off"></label>`).join('')}</div>
      <div class="row"><button class="btn" id="save" type="button">Save keys and IDs</button><button class="ghost sm" id="clear" type="button">Clear cached destination data</button></div>
    </details>
  </div></section>`;

  // The sites of one kind: switch each on or off, move it up to try it sooner.
  const bindStops = root => {
    root.addEventListener('change', e => {
      const box = e.target.closest('.stops[data-cat] input[type=checkbox]');
      if (!box) return;
      const cat = box.closest('[data-cat]').dataset.cat, id = box.closest('[data-id]').dataset.id;
      if (box.checked) delete st.off[`${cat}.${id}`]; else st.off[`${cat}.${id}`] = true;
      save(); const sum = el.querySelector(`[data-catsum="${cat}"]`); if (sum) sum.textContent = catSum(cat);
    });
    root.addEventListener('click', e => {
      const b = e.target.closest('[data-mv]'); if (!b) return;
      e.preventDefault();
      const row = b.closest('.stopr'), box = row.parentNode;
      if (row.previousElementSibling) box.insertBefore(row, row.previousElementSibling);
      $$('.stopr', box).forEach((r, k) => { const u = r.querySelector('[data-mv]'); if (u) u.disabled = !k; });
      st.order[box.dataset.cat] = $$('.stopr', box).map(r => r.dataset.id); save();
      const sum = el.querySelector(`[data-catsum="${box.dataset.cat}"]`); if (sum) sum.textContent = catSum(box.dataset.cat);
    });
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-catopen]'); if (!b) return;
    const cat = b.dataset.catopen;
    sheet({ title: C.CAT_LABEL[cat], sub: 'Switch a site off to hide it. Move one up to try it first.', html: catRows(cat), onOpen: sh => bindStops(sh) });
  });
  bindFx(el, () => toast('Budgets now also show in that currency'));
  attach($('#home'), null);
  // Home city and currency save as soon as they change; only keys wait for the Save button.
  $('#cur').addEventListener('change', () => { st.currency = $('#cur').value; save('Saved'); });
  $('#home').addEventListener('change', async () => {
    const h = $('#home').value.trim(); if (!h || h === prof.home) return;
    prof.home = h; try { prof.homeGeo = await resolve($('#home')); } catch {} S.upsertProfile(prof); toast(`Trips now start from ${h}`);
  });
  showClaudeStatus();
  showChatStatus();
  $('#chat-on').addEventListener('change', e => {
    setChatWanted(e.target.checked);
    $('#chat-word').textContent = e.target.checked ? 'On' : 'Off';
    toast(e.target.checked ? 'AI trip chat is on for this device' : 'AI trip chat is off: Raahi reads trips with its own rules');
    showChatStatus();
  });
  $('#ai-on').addEventListener('change', e => {
    setAiWanted(e.target.checked); st.ai = e.target.checked;
    $('#ai-word').textContent = e.target.checked ? 'On' : 'Off';
    toast(e.target.checked ? 'Claude-powered planning is on for this device' : 'Claude is off: Raahi uses its own rules');
    showClaudeStatus();
  });
  $('#save').addEventListener('click', async () => {
    $$('[data-key]').forEach(i => { const v = i.value.trim(); if (v) st.keys[i.dataset.key] = v; else delete st.keys[i.dataset.key]; });
    $$('[data-id]', el).filter(i => i.tagName === 'INPUT').forEach(i => { const v = i.value.trim(); if (v) st.ids[i.dataset.id] = v; else delete st.ids[i.dataset.id]; });
    st.ai = aiWanted(); st.currency = $('#cur').value;
    const h = $('#home').value.trim();
    if (h && h !== prof.home) { prof.home = h; try { prof.homeGeo = await resolve($('#home')); } catch {} S.upsertProfile(prof); }
    save('Saved'); clearCache(); forgetAll(); render(el);
  });
  $('#clear').addEventListener('click', () => { clearCache(); forgetAll(); toast('Cached places cleared: they reload live next time'); });
}

// Which AI reads the trip chat, as the site reports it.
const AI_NAME = { groq: 'Groq', gemini: 'Google Gemini (free key)', pollen: 'Pollinations', gateway: 'Google Gemini through Netlify' };
async function showChatStatus() {
  const box = document.getElementById('chat-st'); if (!box) return;
  if (!chatWanted()) { box.textContent = 'Off on this device. Nothing is sent to an AI.'; return; }
  const s = await chatStatus();
  const p = s.providers?.[0];
  box.textContent = s.enabled && p ? `On, using ${AI_NAME[p.id] || p.id} (${p.model})${s.providers.length > 1 ? `, with ${s.providers.slice(1).map(x => AI_NAME[x.id] || x.id).join(' and ')} as backup` : ''}.` : `The site has no chat AI right now${s.error ? ` (${s.error})` : ''}, so Raahi uses its own rules.`;
}

// Shows whether the site's own Claude is switched on, as this browser sees it.
const cfgKey = () => !!C.cfg().keys.claude;
async function showClaudeStatus() {
  const box = document.getElementById('ai-st'); if (!box) return;
  const s = await serverStatus();
  const spent = S.settings().aiSpend;
  const row = document.querySelector('[data-st="ai.claude"]');
  if (row && s.enabled && aiWanted()) { row.textContent = 'Live for every visitor'; row.classList.add('mute'); }
  const want = aiWanted();
  box.textContent = !want
    ? 'Off on this device. Nothing is sent to Claude.'
    : s.enabled ? `On. The site's Claude answers (model ${s.model}), paid by the site owner.${spent ? ` This device has used about $${spent.usd.toFixed(3)} over ${spent.n} answer${spent.n > 1 ? 's' : ''}.` : ''}`
    : s.locked ? `On here, but the site's Claude is locked off by the owner${cfgKey() ? ', so your own Claude key under Advanced is used from this browser.' : '. Add your own Claude key under Advanced to use it from this browser, or ask the owner to set RAAHI_CLAUDE=on in Netlify.'}`
    : (s.error ? `This browser could not reach the site's Claude (${s.error}).` : 'The site has no Claude key yet.') + (cfgKey() ? ' Your own Claude key under Advanced is used instead.' : ' Add your own Claude key under Advanced to use it from this browser.');
}
