// Command palette: Ctrl K, Cmd K or "/" opens it anywhere. Type to jump to a trip, a day, a page or a place,
// or to start a trip in your own words. Like Raycast, Linear and Spotlight: one box, everything.
import * as S from './store.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

const PAGES = [
  ['#/', 'Plan a new trip', 'spark', 'new trip home start agent'],
  ['#/?tab=explore', 'Explore a place', 'compass', 'explore search place sights'],
  ['#/live', 'Live travel mode', 'clock', 'live today now companion'],
  ['#/travel', 'Flights, trains and buses', 'train', 'flights trains buses irctc travel'],
  ['#/stays', 'Stays', 'bed', 'hotels stays hostels homestays'],
  ['#/eat', 'Food', 'food', 'food eat restaurants lunch dinner'],
  ['#/saved', 'Saved places', 'pin', 'saved hearts places favourites'],
  ['#/split', 'Split costs', 'wallet', 'split costs expenses upi settle'],
  ['#/weekends', 'Long weekends', 'calendar', 'holidays long weekends leave'],
  ['#/profile', 'Your travel style', 'user', 'profile pace budget diet style quiz'],
  ['#/settings', 'Settings', 'gear', 'settings keys ai connectors sites'],
  ['#/about', 'About Raahi', 'info', 'about feedback developer help']
];

// Letters in order, earlier and word-start hits score higher: "udk" finds "Udaipur, Kumbhalgarh".
export function score(q, text) {
  q = q.toLowerCase().trim(); text = String(text).toLowerCase();
  if (!q) return 1;
  const at = text.indexOf(q);
  if (at >= 0) return 100 - at + (at === 0 || /\W/.test(text[at - 1]) ? 20 : 0);
  let i = 0, s = 0, last = -2;
  for (let k = 0; k < text.length && i < q.length; k++) {
    if (text[k] !== q[i]) continue;
    s += k === last + 1 ? 3 : 1; if (k === 0 || /\W/.test(text[k - 1])) s += 2;
    last = k; i++;
  }
  return i === q.length ? s : 0;
}

function commands() {
  const out = [];
  const hash = location.hash;
  const onTrip = /^#\/trip\/([^/?]+)/.exec(hash);
  if (onTrip) {
    const id = onTrip[1];
    const click = sel => () => document.querySelector(sel)?.click();
    out.push(
      { label: 'Ask the AI about this trip', icon: 'chat', keys: 'A', group: 'This trip', run: click('#ask-jump'), words: 'ask ai question change' },
      { label: 'Plan, day by day', icon: 'route', keys: '1', group: 'This trip', run: click('[data-tab=plan]'), words: 'plan days itinerary' },
      { label: 'What to book', icon: 'ticket', keys: '2', group: 'This trip', run: click('[data-tab=book]'), words: 'book bookings tickets' },
      { label: 'Essentials: weather, budget, food', icon: 'sun', keys: '3', group: 'This trip', run: click('[data-tab=more]'), words: 'essentials weather pack budget food stays sim' },
      { label: 'Play the trip, day by day', icon: 'play', keys: 'P', group: 'This trip', run: click('#trailer'), words: 'trailer preview relive stories play video reel' },
      { label: 'Map of the trip', icon: 'map', keys: 'M', group: 'This trip', href: `#/map/${id}?day=0`, words: 'map route' },
      { label: 'PDF of the trip', icon: 'ticket', group: 'This trip', href: `#/doc/${id}?print=1`, words: 'pdf print export' },
      { label: 'Trip kit and checklist', icon: 'bag', group: 'This trip', href: `#/kit/${id}`, words: 'kit checklist wallet pnr' },
      { label: 'More for this trip', icon: 'more', group: 'This trip', run: click('#tools'), words: 'tools edit share calendar delete' },
      // The trip's tools run straight from here.
      ...[['share', 'Share this trip', 'share', 'share link whatsapp send text'], ['story', 'Story picture of this trip', 'camera', 'story image picture instagram poster card jpg'], ['family', 'Send today to family', 'phone', 'family safety check in parents mom dad whatsapp location solo'], ['ics', 'Add every stop to my calendar', 'calendar', 'calendar ics google outlook apple'], ['changed', 'Plans changed: late, rest day, slower', 'spark', 'late delay rest tired slower changed'], ['dup', 'Make a copy of this trip', 'plus', 'copy duplicate version'], ['refine', 'Refine with AI', 'spark', 'ai refine improve durations']]
        .map(([v, label, ic, words]) => ({ label, icon: ic, group: 'This trip', run: () => dispatchEvent(new CustomEvent('raahi:tool', { detail: v })), words })),
      { label: 'Edit dates, places and pace', icon: 'calendar', group: 'This trip', href: `#/trip/${id}/setup`, words: 'edit dates places pace setup change' }
    );
    // Each day on the page, from what is on screen.
    document.querySelectorAll('.day').forEach((d, i) => {
      const k = d.querySelector('.dh-k')?.textContent || `Day ${i + 1}`, date = d.querySelector('.dh h3')?.textContent || '';
      out.push({ label: `${k}${date ? `, ${date}` : ''}`, icon: 'calendar', group: 'Days', keys: i < 9 ? '' : '', run: () => { document.querySelector('[data-tab=plan]')?.click(); setTimeout(() => d.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }, words: `day ${i + 1} ${k} ${date}` });
    });
  }
  S.trips().slice().sort((a, b) => String(b.start?.date || '').localeCompare(String(a.start?.date || ''))).forEach(t => out.push({ label: t.title, icon: 'route', group: 'Your trips', href: t.custom ? `#/map/${t.id}?day=0` : `#/trip/${t.id}`, words: `${t.title} ${t.start?.date || ''}` }));
  PAGES.forEach(([href, label, ic, words]) => out.push({ label, icon: ic, group: 'Go to', href, words }));
  out.push(
    { label: 'Switch traveller', icon: 'user', group: 'Actions', run: () => document.getElementById('who-btn')?.click(), words: 'profile traveller person family friend switch who' },
    { label: 'Keyboard shortcuts', icon: 'spark', group: 'Actions', run: () => document.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true })), words: 'keys shortcuts help keyboard' },
    { label: 'Send feedback to the developer', icon: 'chat', group: 'Actions', href: '#/feedback', words: 'feedback bug idea voice developer' }
  );
  return out;
}

let open = null;
export function openPalette(prefill = '') {
  if (open) { open.querySelector('input').focus(); return; }
  const back = document.createElement('div');
  back.className = 'cmdk-bg';
  back.innerHTML = `<div class="cmdk" role="dialog" aria-modal="true" aria-label="Search Raahi">
    <label class="cmdk-in">${icon('search')}<input type="text" placeholder="Search trips, days, pages, or type a place" autocomplete="off" spellcheck="false" aria-controls="cmdk-list" aria-autocomplete="list"><kbd>Esc</kbd></label>
    <ul class="cmdk-list" id="cmdk-list" role="listbox"></ul>
    <p class="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span><span><kbd>?</kbd> shortcuts</span></p></div>`;
  document.body.append(back);
  open = back;
  const input = back.querySelector('input'), list = back.querySelector('.cmdk-list');
  const all = commands();
  let shown = [], at = 0, places = [], placeQ = '', tm = 0;
  const close = () => { back.remove(); open = null; document.removeEventListener('keydown', onKey, true); };
  const run = c => { close(); if (!c) return; if (c.href) location.hash = c.href.slice(1); else c.run?.(); };
  const draw = () => {
    const q = input.value.trim();
    const hits = all.map(c => [c, Math.max(score(q, c.label), score(q, c.words || '') * 0.8)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, q ? 9 : 14).map(x => x[0]);
    const extra = [];
    if (q.length >= 3) {
      places.forEach(p => extra.push({ label: `Explore ${p.name}`, sub: p.region || '', icon: 'compass', group: 'Places', href: `#/explore?p=${encodeURIComponent(p.param)}` }));
      extra.push({ label: `Plan a trip: "${q}"`, icon: 'spark', group: 'Ask Raahi', href: `#/?q=${encodeURIComponent(q)}` });
    }
    shown = q ? [...hits, ...extra] : hits;
    at = Math.min(at, Math.max(0, shown.length - 1));
    let g = '';
    list.innerHTML = shown.length ? shown.map((c, i) => `${c.group !== g ? `<li class="cmdk-g" role="presentation">${esc(g = c.group)}</li>` : ''}<li class="cmdk-it${i === at ? ' on' : ''}" role="option" id="cmdk-${i}" aria-selected="${i === at}" data-i="${i}">${icon(c.icon)}<span>${esc(c.label)}${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</span>${c.keys ? `<kbd>${esc(c.keys)}</kbd>` : ''}</li>`).join('') : '<li class="cmdk-none">Nothing here yet. Keep typing to search places.</li>';
    input.setAttribute('aria-activedescendant', shown.length ? `cmdk-${at}` : '');
  };
  // Places come from the map as you type, a moment after you stop.
  const findPlaces = () => {
    const q = input.value.trim(); clearTimeout(tm);
    if (q.length < 3 || q === placeQ) { if (q.length < 3) places = []; return; }
    tm = setTimeout(async () => {
      placeQ = q;
      try {
        const g = await import('./live/geo.js');
        const r = await g.searchPlaces(q, 3, { typing: true });
        if (input.value.trim() !== q) return;
        places = r.map(p => ({ name: p.name, region: p.region, param: g.toParam(p) }));
        draw();
      } catch { /* offline: the commands still work */ }
    }, 280);
  };
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) { e.preventDefault(); at = Math.min(shown.length - 1, at + 1); draw(); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) { e.preventDefault(); at = Math.max(0, at - 1); draw(); list.querySelector('.on')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); run(shown[at]); }
  };
  document.addEventListener('keydown', onKey, true);
  input.addEventListener('input', () => { at = 0; draw(); findPlaces(); });
  list.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li) run(shown[+li.dataset.i]); });
  list.addEventListener('mousemove', e => { const li = e.target.closest('[data-i]'); if (li && +li.dataset.i !== at) { at = +li.dataset.i; draw(); } });
  back.addEventListener('click', e => { if (e.target === back) close(); });
  input.value = prefill; draw(); findPlaces();
  // Focus at once, so keys typed right after Ctrl K land in the box.
  input.focus(); requestAnimationFrame(() => { if (document.activeElement !== input) input.focus(); });
}

// The shortcuts, shown with "?".
export const SHORTCUTS = [['Ctrl K or /', 'Search everything'], ['1, 2, 3', 'Plan, Book, Essentials on a trip'], ['J and K', 'Next and previous day'], ['P', 'Play the trip as stories'], ['A', 'Ask the AI about this trip'], ['M', 'Map of the trip'], ['?', 'This list']];
