import { money } from './fx.js';
// Small UI helpers shared by every view.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
// Swap a container for an empty copy so delegated listeners never pile up across re-renders.
export function fresh(el) { const n = el.cloneNode(false); el.replaceWith(n); return n; }
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Rupees, plus the traveller's second currency when one is chosen (see fx.js).
export const inr = v => money(v);

// Dates are handled as local YYYY-MM-DD strings to avoid UTC shifts.
export const slug = s => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
export const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const today = () => ymd(new Date());
export const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 864e5);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const weekday = s => parseYmd(s).getDay();
export const fmtDay = s => { const d = parseYmd(s); return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`; };
export const fmtLong = s => { const d = parseYmd(s); return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]} ${d.getFullYear()}`; };
export const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const toHM = m => `${pad(Math.floor(m / 60) % 24)}:${pad(Math.round(m % 60))}`;
export { WD, MO };

// A short message at the bottom. With an action ({ label, fn }) it shows a button, like Undo, for longer.
export function toast(msg, action = null) {
  const t = $('#toast');
  t.textContent = msg; t.style.display = 'block';
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'toast-act'; b.textContent = action.label;
    b.addEventListener('click', () => { t.style.display = 'none'; action.fn(); });
    t.append(' ', b);
  }
  clearTimeout(toast._t); toast._t = setTimeout(() => t.style.display = 'none', action ? 9000 : 2600);
}

// Delete now, offer Undo for nine seconds (Gmail, Apple Photos): no "Are you sure?" dialog in the way.
export function removeWithUndo(what, remove, restore) {
  remove();
  toast(`${what} deleted`, { label: 'Undo', fn: () => { restore(); toast(`${what} is back`); } });
}

// "Why" chips: <button class="why" data-why='["reason 1","reason 2"]'>Why</button>
export function whyChip(reasons, label = 'Why') {
  const list = (Array.isArray(reasons) ? reasons : [reasons]).filter(Boolean);
  if (!list.length) return '';
  // A small "i": tap or hover for the reasons. The label is for screen readers.
  return `<button class="why" type="button" data-why="${esc(JSON.stringify(list))}" aria-label="${esc(label)}" title="${esc(label)}"><span aria-hidden="true">i</span></button>`;
}

let popFor = null, shownAt = 0, shownY = 0;
function showPop(btn) {
  const pop = $('#pop');
  shownAt = Date.now(); shownY = scrollY;
  const list = JSON.parse(btn.dataset.why || '[]');
  pop.innerHTML = '<b>Why this choice</b>' + (list.length > 1 ? '<ul>' + list.map(r => `<li>${esc(r)}</li>`).join('') + '</ul>' : `<span>${esc(list[0] || '')}</span>`);
  pop.style.display = 'block';
  const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  const x = Math.min(Math.max(12, r.left), innerWidth - w - 12);
  let y = r.bottom + 8; if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 8);
  pop.style.left = x + 'px'; pop.style.top = y + 'px'; popFor = btn;
}
export function hidePop() { const p = $('#pop'); if (p) p.style.display = 'none'; popFor = null; }

export function initWhy() {
  document.addEventListener('click', e => {
    const b = e.target.closest('button.why');
    // A click right after hover or focus opened it keeps it open; a second click closes it.
    if (b) { e.stopPropagation(); popFor === b && Date.now() - shownAt > 400 ? hidePop() : showPop(b); return; }
    hidePop();
  });
  document.addEventListener('mouseover', e => { const b = e.target.closest('button.why'); if (b && matchMedia('(hover:hover)').matches) showPop(b); });
  document.addEventListener('mouseout', e => { const b = e.target.closest('button.why'); if (b && matchMedia('(hover:hover)').matches) hidePop(); });
  document.addEventListener('focusin', e => { const b = e.target.closest('button.why'); if (b) showPop(b); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hidePop(); });
  // Close on a real scroll, not on the small shifts that late images or scroll anchoring cause.
  addEventListener('scroll', () => { if (popFor && Math.abs(scrollY - shownY) > 60) hidePop(); }, { passive: true });
}

export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch (e) { prompt('Copy this:', text); }
}

export function csvRow(cells) {
  return cells.map(c => { const s = String(c ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',');
}

// Encode small JSON objects into a URL-safe string for share links.
export const enc = obj => btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const dec = str => JSON.parse(decodeURIComponent(escape(atob(str.replace(/-/g, '+').replace(/_/g, '/')))));

let packCache = {};
export async function loadJSON(path) {
  if (packCache[path]) return packCache[path];
  const r = await fetch(path);
  if (!r.ok) throw new Error('Could not load ' + path);
  return (packCache[path] = await r.json());
}

// Short dropdowns become rows of tap targets. The select stays in the page, hidden, as the source of truth:
// a tap sets its value and fires 'change', so every existing handler keeps working.
const VALUE = typeof HTMLSelectElement === 'undefined' ? null : Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
export function chipify(root = document) {
  if (!VALUE) return;
  root.querySelectorAll('select:not([data-keep]):not([multiple]):not(.chipped)').forEach(sel => {
    const opts = [...sel.options];
    if (opts.length < 2 || opts.length > 8 || opts.some(o => o.text.length > (opts.length <= 4 ? 48 : 24))) return;
    sel.classList.add('chipped');
    const box = document.createElement('span');
    box.className = 'seg';
    box.setAttribute('role', 'group');
    const lab = sel.closest('label');
    const name = (lab ? [...lab.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ') : sel.getAttribute('aria-label') || '').trim();
    if (name) box.setAttribute('aria-label', name);
    const sync = () => box.querySelectorAll('button').forEach(b => {
      const on = b.dataset.v === VALUE.get.call(sel);
      b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on);
      b.disabled = sel.disabled || b.dataset.off === '1';
    });
    const build = () => {
      box.innerHTML = '';
      [...sel.options].forEach(o => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'seg-b'; b.textContent = o.text; b.dataset.v = o.value;
        if (o.disabled) b.dataset.off = '1';
        b.addEventListener('click', e => {
          e.preventDefault(); e.stopPropagation();
          if (VALUE.get.call(sel) === o.value) return;
          VALUE.set.call(sel, o.value); sync();
          sel.dispatchEvent(new Event('input', { bubbles: true }));
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        });
        box.append(b);
      });
      sync();
    };
    Object.defineProperty(sel, 'value', { configurable: true, get() { return VALUE.get.call(this); }, set(v) { VALUE.set.call(this, v); sync(); } });
    new MutationObserver(build).observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected'] });
    sel.addEventListener('change', sync);
    sel.hidden = true; sel.tabIndex = -1;
    sel.after(box);
    build();
  });
}

// A sheet of big tappable tiles that rises from the bottom, used instead of dropdown menus.
// items: [{ value, label, sub, icon (html), href, danger, on }]. Resolves with the chosen value, or null.
// A bottom sheet (Apple's sheet, the Vaul drawer on the web): a choice list, or rich content via html.
// Drag the handle or the top of the sheet down to close it; Escape and the backdrop close it too.
export function sheet({ title = '', items = [], note = '', cols = 0, html = '', sub = '', onOpen = null } = {}) {
  document.querySelector('.sheet-bg')?.remove();
  return new Promise(resolve => {
    const bg = document.createElement('div');
    bg.className = 'sheet-bg';
    bg.innerHTML = `<div class="sheet${html ? ' rich' : ''}" role="dialog" aria-modal="true" tabindex="-1" aria-label="${esc(title || 'Choose')}">
      <div class="sheet-grab" aria-hidden="true"></div>
      ${title ? `<p class="sheet-t">${esc(title)}</p>` : ''}${sub ? `<p class="sheet-sub">${esc(sub)}</p>` : ''}
      ${html ? `<div class="sheet-body">${html}</div>` : ''}
      ${items.length ? `<div class="sheet-grid${cols ? ` c${cols}` : ''}">` : '<div hidden>'}${items.map((it, i) => {
        const inner = `${it.icon ? `<span class="st-ic">${it.icon}</span>` : ''}<span class="st-l">${esc(it.label)}</span>${it.sub ? `<span class="st-s">${esc(it.sub)}</span>` : ''}`;
        const cls = `st${it.danger ? ' danger' : ''}${it.on ? ' on' : ''}`;
        return it.href ? `<a class="${cls}" href="${esc(it.href)}" data-i="${i}"${/^https?:/.test(it.href) ? ' target="_blank" rel="noopener"' : ''}>${inner}</a>` : `<button type="button" class="${cls}" data-i="${i}">${inner}</button>`;
      }).join('')}</div>
      ${note ? `<p class="sheet-n">${esc(note)}</p>` : ''}
      <button type="button" class="sheet-x" data-close>Close</button>
    </div>`;
    let mv = null, end = null;
    const done = v => { document.removeEventListener('keydown', key); if (mv) { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); } bg.classList.add('out'); setTimeout(() => bg.remove(), 160); resolve(v); };
    const key = e => { if (e.key === 'Escape') done(null); };
    bg.addEventListener('click', e => {
      if (e.target === bg || e.target.closest('[data-close]')) return done(null);
      const t = e.target.closest('[data-i]'); if (!t) return;
      const it = items[+t.dataset.i];
      if (!it.href) e.preventDefault();
      done(it.value ?? it.href ?? it.label);
    });
    document.addEventListener('keydown', key);
    document.body.append(bg);
    // Drag down to dismiss, from the handle or anywhere while the sheet is scrolled to the top.
    const sh = bg.querySelector('.sheet');
    let y0 = null, dy = 0, t0 = 0;
    sh.addEventListener('pointerdown', e => {
      if (e.button || (sh.scrollTop > 0 && !e.target.closest('.sheet-grab')) || e.target.closest('a,button,input,textarea,select,[data-no-drag]')) return;
      y0 = e.clientY; dy = 0; t0 = Date.now(); sh.style.transition = 'none';
    });
    mv = e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sh.style.transform = `translateY(${dy}px)`; };
    window.addEventListener('pointermove', mv, { passive: true });
    end = () => { if (y0 == null) return; y0 = null; sh.style.transition = ''; const fast = dy / Math.max(1, Date.now() - t0) > 0.6;
      if (dy > 110 || (fast && dy > 30)) { sh.style.transform = 'translateY(100%)'; done(null); } else sh.style.transform = ''; };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    if (onOpen) onOpen(sh, done);
    requestAnimationFrame(() => (bg.querySelector('[data-i]') || sh).focus?.({ preventScroll: true }));
  });
}
