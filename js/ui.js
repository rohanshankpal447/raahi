// Small UI helpers shared by every view.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
// Swap a container for an empty copy so delegated listeners never pile up across re-renders.
export function fresh(el) { const n = el.cloneNode(false); el.replaceWith(n); return n; }
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const inr = v => '₹' + Math.round(v).toLocaleString('en-IN');

// Dates are handled as local YYYY-MM-DD strings to avoid UTC shifts.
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

// "Why" chips: <button class="why" data-why='["reason 1","reason 2"]'>Why</button>
export function whyChip(reasons, label = 'Why') {
  const list = (Array.isArray(reasons) ? reasons : [reasons]).filter(Boolean);
  if (!list.length) return '';
  return `<button class="why" type="button" data-why="${esc(JSON.stringify(list))}">${esc(label)}</button>`;
}

let popFor = null, shownAt = 0;
function showPop(btn) {
  const pop = $('#pop');
  shownAt = Date.now();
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
  addEventListener('scroll', hidePop, { passive: true });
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
