// Router and app shell. Hash routes keep hosting static (works on Netlify, GitHub Pages, any server).
import * as S from './store.js';
import { $, $$, esc, initWhy, hidePop, chipify } from './ui.js';
import { setShown, shown } from './fx.js';

const routes = {
  '': () => import('./views/home.js'),
  trip: () => import('./views/trip.js'),
  travel: () => import('./views/travel.js'),
  stays: () => import('./views/stays.js'),
  split: () => import('./views/split.js'),
  weekends: () => import('./views/weekends.js'),
  profile: () => import('./views/profile.js'),
  about: () => import('./views/about.js'),
  explore: () => import('./views/explore.js'),
  settings: () => import('./views/settings.js'),
  map: () => import('./views/tripmap.js'),
  eat: () => import('./views/eat.js'),
  import: () => import('./views/import.js'),
  pack: () => import('./views/pack.js'),
  doc: () => import('./views/doc.js'),
  kit: () => import('./views/kit.js'),
  saved: () => import('./views/saved.js'),
  reels: () => import('./views/reels.js'),
  live: () => import('./views/live.js')
};

export function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  return { route: parts[0] || '', id: parts[1], sub: parts[2], query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

export function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
export const refresh = () => render(true);

function renderWho() {
  const sel = $('#who-sel');
  const list = S.profiles();
  const act = S.active();
  sel.innerHTML = list.map(p => `<option value="${esc(p.id)}" ${p.id === act.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('') + '<option value="__new">+ New traveller</option>';
}

async function render(keep = false) {
  hidePop();
  const r = parseHash();
  if (keep === true) r.query.keepScroll = 1;
  const main = $('#view');
  const cur = r.route === 'live' ? 'live' : r.route === '' ? (r.query.tab === 'explore' ? 'explore' : 'home') : r.route === 'trip' || r.route === 'map' || r.route === 'pack' || r.route === 'doc' || r.route === 'kit' ? 'home' : r.route;
  $$('nav.main a').forEach(a => a.classList.toggle('on', a.dataset.r === cur));
  const more = $('nav.main details.more');
  if (more) { more.open = false; more.querySelector('summary').classList.toggle('on', !!more.querySelector(`a[data-r="${cur}"]`)); }
  const loader = routes[r.route] || routes[''];
  try {
    const mod = await loader();
    main.innerHTML = '';
    await mod.render(main, r);
    $('#view').focus({ preventScroll: true });
    if (!r.query.keepScroll) scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="wrap band"><h2>Something went wrong</h2><p class="mute">${esc(e.message)}</p><p><a href="#/">Back to planning</a></p></div>`;
  }
}

function init() {
  // Shared to Raahi from another app (Android share sheet): open Reels with what was shared.
  {
    const q = new URLSearchParams(location.search);
    const shared = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n');
    if (shared) { try { sessionStorage.setItem('raahi.share', shared); } catch { /* private mode */ } history.replaceState(null, '', location.pathname + '#/reels'); }
  }
  S.profiles();
  setShown(S.settings().show || 'INR');
  // Rates arrived after the page was drawn: draw it again with the converted amounts, unless the traveller is typing.
  addEventListener('raahi-fx', () => { if (shown() !== 'INR' && !document.activeElement?.matches('input, textarea, select')) render(true); });
  renderWho();
  $('#who-sel').addEventListener('change', e => {
    if (e.target.value === '__new') { const p = S.newProfile('Traveller ' + (S.profiles().length + 1)); S.upsertProfile(p); S.setActive(p.id); renderWho(); go('#/profile'); return; }
    S.setActive(e.target.value); render();
  });
  addEventListener('hashchange', render);
  // Live travel mode: a switch in the header. On, the brand opens the live view and the page wears a live accent.
  const liveSync = () => { const on = !!S.settings().live?.on; document.body.classList.toggle('is-live', on); const b = $('#live-sw'); if (b) b.setAttribute('aria-pressed', String(on)); $('.brand')?.setAttribute('href', on ? '#/live' : '#/'); };
  $('#live-sw')?.addEventListener('click', () => {
    const st = S.settings(); const on = !st.live?.on; st.live = { ...(st.live || {}), on }; S.saveSettings(st); liveSync();
    if (on) go('#/live'); else if (parseHash().route === 'live') go('#/');
  });
  addEventListener('raahi-live', liveSync);
  liveSync();
  if (S.settings().live?.on && !location.hash.replace(/^#\/?/, '')) location.hash = '#/live';
  addEventListener('raahi:profiles', renderWho);
  initWhy();
  render();

  let deferred;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#install').hidden = false; });
  $('#install').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#install').hidden = true; });
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

init();

// Close the More menu when tapping outside it.
document.addEventListener('click', e => { const m = document.querySelector('nav.main details.more'); if (m?.open && !m.contains(e.target)) m.open = false; });

// Turn short dropdowns into tap rows wherever a view draws them.
{
  // Views may swap the #view element for a fresh one, so watch the whole body.
  let q = 0;
  new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; const v = document.getElementById('view'); if (v) chipify(v); }); }).observe(document.body, { childList: true, subtree: true });
}
