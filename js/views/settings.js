// Connectors: which sites Raahi searches, in what order, and the keys that switch on live data.
import * as S from '../store.js';
import { serverStatus, aiWanted, setAiWanted } from '../live/ai.js';
import { chatWanted, setChatWanted, chatStatus } from '../live/chat.js';
import { esc, $, $$, toast, whyChip, fresh } from '../ui.js';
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

  const catCard = cat => {
    const list = order(cat).map(id => C.PROVIDERS[cat].find(p => p.id === id)).filter(Boolean);
    C.PROVIDERS[cat].forEach(p => { if (!list.includes(p)) list.push(p); });
    return `<div class="card"><h3>${esc(C.CAT_LABEL[cat])}</h3><div class="stops" data-cat="${cat}">${list.map(p => {
      const s = C.status(p), on = !st.off[`${cat}.${p.id}`];
      return `<div class="stopr" data-id="${p.id}"><label class="row"><input type="checkbox" ${on ? 'checked' : ''} style="width:auto;min-height:auto"> <span>${esc(p.name)}<br><span class="small ${s.ok ? 'mute' : ''}" data-st="${cat}.${p.id}">${esc(s.text)}</span></span></label><span class="row"><button class="ghost sm" data-mv="-1" type="button" aria-label="Move ${esc(p.name)} up">Up</button><button class="ghost sm" data-mv="1" type="button" aria-label="Move ${esc(p.name)} down">Down</button></span></div>`;
    }).join('')}</div></div>`;
  };

  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <h1>Connectors</h1>
    <p class="mute">Choose the sites Raahi searches and their order. The first site in each list is the one shown first in plans and stays. Everything here is saved in this browser for ${esc(prof.name)}'s device only.</p>
    <div class="card aisw" id="aisw">
      <label class="switch"><input type="checkbox" id="ai-on" role="switch" ${aiWanted() ? 'checked' : ''}><span class="track" aria-hidden="true"></span>
        <span><b>Claude-powered planning: <span id="ai-word">${aiWanted() ? 'On' : 'Off'}</span></b><br><span class="small mute">When on, Claude tunes each plan, answers trip questions, picks restaurants and reads pasted itineraries. When off, Raahi uses its own rules and no Claude tokens or credits are used.</span></span></label>
      <p class="small" id="ai-st">Checking the site's Claude.</p>
    </div>
    <div class="card aisw" id="chatsw">
      <label class="switch"><input type="checkbox" id="chat-on" role="switch" ${chatWanted() ? 'checked' : ''}><span class="track" aria-hidden="true"></span>
        <span><b>AI trip chat: <span id="chat-word">${chatWanted() ? 'On' : 'Off'}</span></b><br><span class="small mute">When on, the chat on the home page reads your trip the way a person would, using a free AI model. Your messages go to that AI to be read. When off, Raahi reads them with its own rules.</span></span></label>
      <p class="small" id="chat-st">Checking.</p>
    </div>
  </div></section>
  <section class="band"><div class="wrap grid g2">
    ${Object.keys(C.PROVIDERS).map(catCard).join('')}
  </div></section>
  <section class="band zone"><div class="wrap">
    <h2>Keys for live data ${whyChip(['Keys stay in this browser. Google and Claude keys are used directly from your browser; Travelpayouts and Viator keys pass through a small relay on this site, which forwards them to that partner only and stores nothing.', 'Without keys Raahi still works: places come from OpenStreetMap, Wikivoyage and Wikipedia, and every site opens with your search filled in.'])}</h2>
    <div class="grid g2">${KEYS.map(([id, label, what, url, how]) => `<div class="card"><label class="f">${esc(label)}<input type="password" data-key="${id}" value="${esc(st.keys[id] || '')}" autocomplete="off" spellcheck="false"></label><p class="small">${esc(what)}</p><p class="small mute">${esc(how)} <a href="${esc(url)}" target="_blank" rel="noopener">Get one</a></p></div>`).join('')}</div>

    <h2 style="margin-top:24px">Partner IDs ${whyChip(['If you join an affiliate programme, your ID is added to the links Raahi opens so bookings are credited to you. Leave blank otherwise.'])}</h2>
    <div class="grid g3">${IDS.map(([id, label]) => `<label class="f">${esc(label)}<input data-id="${id}" value="${esc(st.ids[id] || '')}" autocomplete="off"></label>`).join('')}</div>
    <h2 style="margin-top:24px">You</h2>
    <div class="grid g3">
      <label class="f">Home city for flights and trains<input id="home" value="${esc(prof.home || '')}"></label>
      <label class="f">Currency partner prices come in<select id="cur">${['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'].map(c => `<option ${c === (st.currency || 'INR') ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      ${fxPicker('Show every budget also in')}
    </div>
    <div class="card" style="margin-top:12px;max-width:560px"><h3>Currency converter</h3>${fxConverter()}</div>
    <div class="row" style="margin-top:16px"><button class="btn" id="save" type="button">Save keys and IDs</button><button class="ghost" id="clear" type="button">Clear cached destination data</button></div>
  </div></section>`;

  bindFx(el, () => toast('Budgets now also show in that currency'));
  el.addEventListener('change', e => {
    const box = e.target.closest('.stops[data-cat] input[type=checkbox]');
    if (!box) return;
    const cat = box.closest('[data-cat]').dataset.cat, id = box.closest('[data-id]').dataset.id;
    if (box.checked) delete st.off[`${cat}.${id}`]; else st.off[`${cat}.${id}`] = true;
    save(box.checked ? 'Switched on' : 'Switched off');
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-mv]'); if (!b) return;
    const row = b.closest('.stopr'), dir = +b.dataset.mv, box = row.parentNode;
    if (dir < 0 && row.previousElementSibling) box.insertBefore(row, row.previousElementSibling);
    if (dir > 0 && row.nextElementSibling) box.insertBefore(row.nextElementSibling, row);
    st.order[box.dataset.cat] = $$('.stopr', box).map(r => r.dataset.id); save();
  });
  attach($('#home'), null);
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
    : s.locked ? `On here, but the site's Claude is locked off by the owner${cfgKey() ? ', so your own Claude key below is used from this browser.' : '. Add your own Claude key below to use it from this browser, or ask the owner to set RAAHI_CLAUDE=on in Netlify.'}`
    : (s.error ? `This browser could not reach the site's Claude (${s.error}).` : 'The site has no Claude key yet.') + (cfgKey() ? ' Your own Claude key below is used instead.' : ' Add your own Claude key below to use it from this browser.');
}
