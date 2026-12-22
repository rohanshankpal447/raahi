// Router and app shell. Hash routes keep hosting static (works on Netlify, GitHub Pages, any server).
import * as S from './store.js';
import { $, $$, esc, initWhy, hidePop, chipify } from './ui.js';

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
  pack: () => import('./views/pack.js')
};

export function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  return { route: parts[0] || '', id: parts[1], sub: parts[2], query: Object.fromEntries(new URLSearchParams(qs || '')) };
}

export function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

function renderWho() {
  const sel = $('#who-sel');
  const list = S.profiles();
  const act = S.active();
  sel.innerHTML = list.map(p => `<option value="${esc(p.id)}" ${p.id === act.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('') + '<option value="__new">+ New traveller</option>';
}

async function render() {
  hidePop();
  const r = parseHash();
  const main = $('#view');
  const cur = r.route === '' ? (r.query.tab === 'explore' ? 'explore' : 'home') : r.route === 'trip' || r.route === 'map' || r.route === 'pack' ? 'home' : r.route;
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
  S.profiles();
  renderWho();
  $('#who-sel').addEventListener('change', e => {
    if (e.target.value === '__new') { const p = S.newProfile('Traveller ' + (S.profiles().length + 1)); S.upsertProfile(p); S.setActive(p.id); renderWho(); go('#/profile'); return; }
    S.setActive(e.target.value); render();
  });
  addEventListener('hashchange', render);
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
