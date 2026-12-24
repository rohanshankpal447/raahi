// Router and app shell. Hash routes keep hosting static (works on Netlify, GitHub Pages, any server).
import * as S from './store.js';
import { $, $$, esc, initWhy, hidePop, chipify, sheet, toast } from './ui.js';
import { icon } from './icons.js';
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
  live: () => import('./views/live.js'),
  feedback: () => import('./views/feedback.js'),
  inbox: () => import('./views/inbox.js')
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
  const act = S.active();
  const b = $('#who-btn'); if (!b) return;
  b.querySelector('.who-av').textContent = (act.name || '?').trim().charAt(0).toUpperCase();
  b.querySelector('.who-n').textContent = act.name;
}
const avatar = name => `<b class="av">${esc((name || '?').trim().charAt(0).toUpperCase())}</b>`;
const NAV_ICON = { live: 'clock',  travel: 'train', stays: 'bed', eat: 'food', saved: 'pin', weekends: 'calendar', import: 'route', split: 'wallet', profile: 'user', settings: 'plug', about: 'info', feedback: 'mic' };

const VT = typeof document.startViewTransition === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
if (VT) document.documentElement.classList.add('vt');
let lastPage = '';
async function render(keep = false) {
  hidePop();
  const r = parseHash();
  if (keep === true) r.query.keepScroll = 1;
  const main = $('#view');
  const cur = r.route === 'live' ? 'live' : r.route === '' ? (r.query.tab === 'explore' ? 'explore' : 'home') : r.route === 'trip' || r.route === 'map' || r.route === 'pack' || r.route === 'doc' || r.route === 'kit' ? 'home' : r.route;
  $$('nav.main a').forEach(a => a.classList.toggle('on', a.dataset.r === cur));
  const more = $('nav.main details.more');
  if (more) { more.open = false; more.querySelector('summary').classList.toggle('on', !!more.querySelector(`a[data-r="${cur}"]`)); }
  // The page someone was on, sent with feedback so a problem is easy to find.
  if (r.route !== 'feedback') { try { sessionStorage.setItem('raahi.lastPage', `#/${location.hash.replace(/^#\/?/, '').split('?')[0]}`); } catch { /* private mode */ } }
  const loader = routes[r.route] || routes[''];
  try {
    const mod = await loader();
    // A new page glides in (View Transitions) while the header stays put; a redraw of the same page does not move at all.
    const page = `${r.route}/${r.id || ''}/${r.query.tab || ''}`;
    const moving = !r.query.keepScroll && page !== lastPage && VT;
    lastPage = page;
    if (r.query.keepScroll) main.dataset.still = '1'; else delete main.dataset.still;
    const swap = () => { main.innerHTML = ''; if (!r.query.keepScroll) scrollTo(0, 0); return mod.render(main, r); };
    if (moving) {
      let drawn;
      // The new page is captured at its first paint (a skeleton for slow pages), never after waiting for live data.
      const t = document.startViewTransition(() => { drawn = swap(); return Promise.race([drawn, new Promise(res => setTimeout(res, 140))]); });
      t.ready.catch(() => {});
      await drawn;
    } else await swap();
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
  $('#who-btn').addEventListener('click', async () => {
    const act = S.active();
    const v = await sheet({ title: 'Who is planning?', cols: 2, note: 'Each traveller has their own style, diet and saved trips on this device.', items: [
      ...S.profiles().map(p => ({ value: p.id, label: p.name, sub: [p.home, p.diet && p.diet !== 'any' ? p.diet : '', p.budget].filter(Boolean).join(', '), icon: avatar(p.name), on: p.id === act.id })),
      { value: '__new', label: 'New traveller', sub: 'A friend or family member', icon: icon('plus') }
    ] });
    if (!v) return;
    if (v === '__new') { const p = S.newProfile('Traveller ' + (S.profiles().length + 1)); S.upsertProfile(p); S.setActive(p.id); renderWho(); go('#/profile'); return; }
    S.setActive(v); renderWho(); render();
  });
  // The More menu opens as a sheet of tiles; the links stay in the page for browsers without scripts.
  document.addEventListener('click', async e => {
    const sm = e.target.closest('nav.main details.more > summary'); if (!sm) return;
    e.preventDefault();
    const links = [...sm.parentElement.querySelectorAll('.menu a')];
    await sheet({ title: 'More', cols: 2, items: links.map(a => ({ href: a.getAttribute('href'), label: a.textContent, icon: icon(NAV_ICON[a.dataset.r] || 'spark'), on: a.classList.contains('on') })) });
  });
  addEventListener('hashchange', render);
  // A photo that fails to load leaves no empty grey box behind.
  document.addEventListener('error', e => {
    const im = e.target; if (im?.tagName !== 'IMG') return;
    // A wider size than the original photo does not exist: fall back to the size that worked when the plan was made.
    if (im.srcset) { im.removeAttribute('srcset'); im.removeAttribute('sizes'); const s = im.src; im.src = ''; im.src = s; return; }
    im.closest('.it-ph')?.classList.remove('it-ph'); im.style.display = 'none';
    im.closest('.has-cover')?.classList.remove('has-cover');
    const alt = im.nextElementSibling; if (alt?.classList.contains('if-broken')) alt.hidden = false;
  }, true);
  // Live travel mode: a switch in the header. On, the brand opens the live view and the page wears a live accent.
  const liveSync = () => { const on = !!S.settings().live?.on; document.body.classList.toggle('is-live', on); const b = $('#live-sw'); if (b) b.setAttribute('aria-pressed', String(on)); $('.brand')?.setAttribute('href', on ? '#/live' : '#/'); };
  $('#live-sw')?.addEventListener('click', () => {
    const st = S.settings(); const on = !st.live?.on; st.live = { ...(st.live || {}), on }; S.saveSettings(st); liveSync();
    if (on) go('#/live'); else if (parseHash().route === 'live') go('#/');
  });
  addEventListener('raahi-live', liveSync);
  liveSync();
  if (S.settings().live?.on && !location.hash) location.hash = '#/live';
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

// Search everything (Ctrl K, Cmd K or /) and keyboard shortcuts. The palette loads the first time it is used.
const palette = () => import('./palette.js');
// Keys typed while the palette loads are kept and land in its box, so a fast "Ctrl K, udaipur" loses nothing.
let opening = null;
const openSearch = () => {
  if (opening) return opening;
  let buf = '';
  const grab = e => { if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { buf += e.key; e.preventDefault(); e.stopImmediatePropagation(); } };
  document.addEventListener('keydown', grab, true);
  return (opening = palette().then(m => { document.removeEventListener('keydown', grab, true); opening = null; m.openPalette(buf); }, () => { document.removeEventListener('keydown', grab, true); opening = null; }));
};
const showShortcuts = () => palette().then(m => sheet({ title: 'Keyboard shortcuts', html: `<dl class="keys">${m.SHORTCUTS.map(([k, v]) => `<dt>${k.split(/(, | and | or )/).map(x => /^(, | and | or )$/.test(x) ? esc(x) : `<kbd>${esc(x)}</kbd>`).join('')}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` }));
const typingIn = el => el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
  if (e.metaKey || e.ctrlKey || e.altKey || typingIn(document.activeElement) || document.querySelector('.cmdk-bg, .sheet-bg, .lv-show:not([hidden]), .trailer')) return;
  if (e.key === '/') { e.preventDefault(); openSearch(); return; }
  if (e.key === '?') { e.preventDefault(); showShortcuts(); return; }
  if (!/^#\/trip\//.test(location.hash)) return;
  const k = e.key.toLowerCase();
  const tab = { 1: 'plan', 2: 'book', 3: 'more' }[k];
  if (tab) { document.querySelector(`[data-tab=${tab}]`)?.click(); return; }
  if (k === 'a') { document.querySelector('#ask-jump')?.click(); return; }
  if (k === 'p') { document.querySelector('#trailer')?.click(); return; }
  if (k === 'm') { const a = document.querySelector('.tabbar a[href*="#/map/"]'); if (a) location.hash = a.getAttribute('href').slice(1); return; }
  if (k === 'j' || k === 'k') {
    const days = [...document.querySelectorAll('[data-pane=plan] .day')]; if (!days.length) return;
    // Below the sticky header and tab bar, whatever their height on this screen.
    const bar = document.querySelector('.tabbar');
    const line = (bar ? (parseFloat(getComputedStyle(bar).top) || 56) + bar.offsetHeight : 56) + 10;
    const cur = days.reduce((c, d, i) => d.getBoundingClientRect().top <= line + 4 ? i : c, -1);
    const i = k === 'j' ? Math.min(days.length - 1, cur + 1) : Math.max(0, cur - 1);
    scrollTo({ top: days[i].getBoundingClientRect().top + scrollY - line, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
});
document.getElementById('cmdk')?.addEventListener('click', openSearch);
// Mac keyboards say Cmd.
if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) { const k = document.querySelector('.cmdk-k'); if (k) k.textContent = '⌘K'; }

// Offline: a quiet pill, not an error. Saved trips and cached places keep working.
const net = () => {
  let pill = document.getElementById('offline');
  if (navigator.onLine) { pill?.remove(); return; }
  if (!pill) { pill = document.createElement('p'); pill.id = 'offline'; pill.className = 'offline'; pill.setAttribute('role', 'status'); pill.textContent = 'Offline: your saved trips still work'; document.body.append(pill); }
};
addEventListener('online', () => { net(); toast('Back online'); });
addEventListener('offline', net);
net();
