// Reels: paste the travel reels you saved on Instagram (link and caption), or share them to Raahi
// from your phone. Raahi finds the places in them, groups them by area and turns them into a trip.
import * as S from '../store.js';
import { esc, $, toast, fresh } from '../ui.js';
import { reelLinks, placeCandidates, sameName } from '../reels.js';
import { searchPlaces } from '../live/geo.js';
import { getJSON } from '../live/net.js';
import { whereIs } from '../live/where.js';
import { toggleSaved, isSaved } from '../saved.js';
import { micButton, bindMics } from '../voice.js';
import { icon } from '../icons.js';
import { go } from '../app.js';

const list = () => (S.settings().reels ||= []);
const save = () => S.saveSettings(S.settings());

export async function render(el) {
  el = fresh(el);
  const shared = (() => { try { const v = sessionStorage.getItem('raahi.share'); sessionStorage.removeItem('raahi.share'); return v; } catch { return null; } })();
  draw(el);
  if (shared) { $('#rl-in', el).value = shared; add(el); }
}

function draw(el) {
  const reels = list();
  const places = [];
  reels.forEach(r => (r.places || []).forEach(p => { const k = p.name.toLowerCase(); const hit = places.find(x => x.name.toLowerCase() === k); if (hit) hit.n++; else places.push({ ...p, n: 1 }); }));
  // Group by state or country, biggest group first.
  const groups = {};
  places.forEach(p => { const parts = String(p.region || '').split(',').map(x => x.trim()).filter(Boolean); const g = parts.length > 1 ? parts[parts.length - 2] : parts[0] || 'Elsewhere'; (groups[g] ||= []).push(p); });
  const order = Object.entries(groups).sort((a, b) => b[1].length - a[1].length);

  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <h1>${icon('reel')} Your travel reels</h1>
    <p class="mute">Saved a reel of a place you want to see? Paste the link with its caption here. Raahi finds the places, keeps them together, and plans a trip around them.</p>
  </div></section>
  <section class="band"><div class="wrap reels-grid">
    <div class="card">
      <h3>Add reels</h3>
      <p class="small mute">In Instagram, open the reel, tap the share arrow and Copy link. Paste one or many links here, with the caption if you can: the caption is where the place usually is.</p>
      <div class="composer light"><label class="sr" for="rl-in">Reel links and captions</label><textarea id="rl-in" rows="4" placeholder="https://www.instagram.com/reel/...  📍 Sajjangarh, Udaipur #udaipurdiaries"></textarea>${micButton('rl-in', 'Say the places instead')}<button class="send" id="rl-add" type="button" aria-label="Add">${icon('send')}</button></div>
      <p class="small mute rl-tip">On Android, install Raahi (Add to home screen) and you can share a reel straight to Raahi from Instagram.</p>
      <div id="rl-st" class="small" aria-live="polite"></div>
    </div>
    <div class="card">
      <h3>Places from your reels <span class="small mute">${places.length}</span></h3>
      ${order.length ? order.map(([g, ps]) => `<div class="rl-group"><div class="row" style="justify-content:space-between;align-items:center"><b>${esc(g)}</b>${ps.length ? `<button class="btn sm" type="button" data-plan="${esc(g)}">${icon('route')}Plan a trip here</button>` : ''}</div>
        <div class="row rl-places">${ps.map(p => `<span class="chip rl-p">${esc(p.name)}${p.n > 1 ? ` <span class="small mute">${p.n} reels</span>` : ''}<button type="button" class="heartmini${isSaved(p) ? ' on' : ''}" data-heart="${esc(p.name)}" aria-label="Save ${esc(p.name)}">♥</button></span>`).join('')}</div></div>`).join('')
      : '<p class="small mute">Nothing yet. Add a reel on the left.</p>'}
    </div>
    ${reels.length ? `<div class="card rl-list"><h3>Reels you added <span class="small mute">${reels.length}</span></h3>${reels.map(r => `<div class="rl-item">
      <a href="${esc(r.url || '#')}" target="_blank" rel="noopener" class="rl-link">${icon('reel')}<span>${esc(r.title || (r.url ? r.url.replace(/^https:\/\/(www\.)?/, '') : 'Typed places'))}</span></a>
      <span class="small mute">${r.places?.length ? esc(r.places.map(p => p.name).join(', ')) : r.hidden ? 'Instagram hid the caption: paste it to find the places' : 'No place found yet'}</span>
      <button type="button" class="iconbtn" data-unreel="${esc(r.id)}" aria-label="Remove this reel">${icon('close')}</button></div>`).join('')}</div>` : ''}
  </div></section>`;

  bindMics(el);
  $('#rl-add', el).addEventListener('click', () => add(el));
  $('#rl-in', el).addEventListener('voice-done', () => add(el));
  el.addEventListener('click', e => {
    const un = e.target.closest('[data-unreel]');
    if (un) { const st = S.settings(); st.reels = list().filter(r => r.id !== un.dataset.unreel); save(); draw(fresh(el)); return; }
    const h = e.target.closest('[data-heart]');
    if (h) { const p = places.find(x => x.name === h.dataset.heart); if (p) { const on = toggleSaved({ ...p, kind: 'From a reel' }); h.classList.toggle('on', on); toast(on ? 'Saved to your places' : 'Removed from saved places'); } return; }
    const pl = e.target.closest('[data-plan]');
    if (pl) {
      const ps = groups[pl.dataset.plan] || [];
      const towns = ps.sort((a, b) => b.n - a.n).slice(0, 5).map(p => p.name.replace(/,.*$/, ''));
      const prompt = `${pl.dataset.plan === 'Elsewhere' ? '' : `Trip to ${pl.dataset.plan}, `}must see ${towns.join(', ')}`;
      go(`#/?q=${encodeURIComponent(prompt)}`);
    }
  });
}

async function add(el) {
  const box = $('#rl-in', el), st = $('#rl-st', el);
  const raw = box.value.trim(); if (!raw) { toast('Paste a reel link or caption first'); return; }
  const links = reelLinks(raw);
  // Text around the links is the caption; with several links, it belongs to all of them.
  const caption = raw.replace(/https?:\/\/\S+/g, ' ').trim();
  const items = links.length ? links.map(url => ({ url, text: caption })) : [{ url: '', text: caption }];
  box.disabled = true;
  for (const [i, it] of items.entries()) {
    st.textContent = `Reading reel ${i + 1} of ${items.length}`;
    let text = it.text, title = '', hidden = false;
    if (it.url) {
      const j = await fetch(`/api/reel?u=${encodeURIComponent(it.url)}`).then(r => r.ok ? r.json() : null).catch(() => null);
      if (j && !j.hidden) { text = `${j.title || ''}\n${j.text || ''}\n${text}`; title = (j.title || '').replace(/ on Instagram.*$/i, '').slice(0, 80); }
      else hidden = !text;
    }
    const cands = placeCandidates(text);
    st.textContent = cands.length ? `Checking ${cands.length} place name${cands.length > 1 ? 's' : ''} on the map` : '';
    const found = [];
    for (const c of cands) {
      const first = c.name.split(',')[0];
      let p = (await searchPlaces(c.name, 1).catch(() => []))[0];
      if (p && !(sameName(first, p.name) || c.why === 'pin')) p = null;
      // Landmarks (a palace, a waterfall, a cafe) are often missing from town search: Wikipedia has them with coordinates.
      if (!p && c.why !== 'tag') p = await landmark(first);
      if (p && !found.some(f => f.name === p.name)) found.push({ name: p.name, lat: p.lat, lng: p.lng, region: p.region || '', type: p.type || '' });
    }
    const stg = S.settings(); (stg.reels ||= []).unshift({ id: S.uid(), url: it.url, title, text: text.slice(0, 600), places: found, hidden, at: Date.now() }); S.saveSettings(stg);
  }
  box.disabled = false; box.value = '';
  const n = list().slice(0, items.length).reduce((a, r) => a + r.places.length, 0);
  toast(n ? `Found ${n} place${n > 1 ? 's' : ''}` : items.some(x => x.url) ? 'Instagram hid this caption. Paste the caption text too.' : 'No place names found in that text');
  draw(fresh(el));
}

async function landmark(name) {
  const words = n => new Set(String(n).toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 5));
  try {
    const j = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(name)}&gsrlimit=3&prop=coordinates|pageprops&coprimary=all&ppprop=wikibase_item&format=json&origin=*`, { max: 2, tries: 1, timeout: 8000 });
    const want = words(name);
    // Top hit first; keep it only if it shares a real word with what the reel said ("Monsoon Palace" for "Sajjangarh Monsoon Palace").
    const pg = Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).find(p => [...words(p.title)].some(w => want.has(w)));
    if (!pg) return null;
    let c = pg.coordinates?.[0] ? { lat: pg.coordinates[0].lat, lng: pg.coordinates[0].lon } : null;
    if (!c && pg.pageprops?.wikibase_item) {
      const q = pg.pageprops.wikibase_item;
      const w = await getJSON(`https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${q}&property=P625&format=json&origin=*`, { max: 2, tries: 1, timeout: 8000 });
      const v = w.claims?.P625?.[0]?.mainsnak?.datavalue?.value;
      if (v) c = { lat: v.latitude, lng: v.longitude };
    }
    if (!c) return null;
    const w = await whereIs(c.lat, c.lng).catch(() => null);
    return { name: pg.title.replace(/\s*\(.*\)$/, ''), lat: c.lat, lng: c.lng, region: w ? [w.state, w.country].filter(Boolean).join(', ') : '', type: 'landmark' };
  } catch { return null; }
}
