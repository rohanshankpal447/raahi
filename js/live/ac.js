// Place autocomplete for any text input: live suggestions from the geocoder, keyboard friendly.
import { searchPlaces, wikiFind, findPlace } from './geo.js';
import { esc } from '../ui.js';

export function attach(input, onPick, opts = {}) {
  const box = document.createElement('div');
  box.className = 'ac'; box.setAttribute('role', 'listbox'); box.hidden = true;
  input.setAttribute('autocomplete', 'off'); input.setAttribute('aria-autocomplete', 'list');
  input.parentElement.style.position = 'relative';
  input.after(box);
  let items = [], idx = -1, timer = 0, seq = 0;
  const close = () => { box.hidden = true; idx = -1; };
  const draw = () => {
    box.innerHTML = items.length ? items.map((p, i) => `<button type="button" role="option" data-i="${i}" class="${i === idx ? 'on' : ''}"><b>${esc(p.name)}</b><span>${esc(p.region || p.label)}</span></button>`).join('') : '<p class="small mute" style="padding:8px 12px;margin:0">No matches yet</p>';
    box.hidden = false;
  };
  const pick = i => { const p = items[i]; if (!p) return; input.value = opts.keepText ? input.value : p.name; input.dataset.place = JSON.stringify(p); close(); onPick?.(p); };
  input.addEventListener('input', () => {
    delete input.dataset.place;
    clearTimeout(timer);
    const v = input.value.trim();
    if (v.length < 2) { close(); return; }
    timer = setTimeout(async () => {
      const my = ++seq;
      try {
        const r = await searchPlaces(v, 6, { typing: true }); if (my !== seq) return;
        items = r.filter(p => !/^(house|street|road|residential|bus_stop)$/.test(p.type));
        // Nothing on the map for a misspelling: Wikipedia's search forgives typos ("jageswar" finds Jageshwar).
        if (!items.length && v.length >= 4) { const w = await wikiFind(v).catch(() => []); if (my !== seq) return; items = w.slice(0, 4).map(p => ({ ...p, region: p.desc ? `Did you mean this? ${p.desc}` : 'Did you mean this?' })); }
        idx = -1; draw();
      }
      catch { if (my === seq) { items = []; box.innerHTML = '<p class="small mute" style="padding:8px 12px;margin:0">Suggestions are busy right now: press the button and Raahi will look the place up</p>'; box.hidden = false; } }
    }, 280);
  });
  input.addEventListener('keydown', e => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { idx = Math.min(items.length - 1, idx + 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && items.length) { pick(idx < 0 ? 0 : idx); e.preventDefault(); }
    else if (e.key === 'Escape') close();
  });
  box.addEventListener('mousedown', e => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); pick(+b.dataset.i); } });
  input.addEventListener('blur', () => setTimeout(close, 150));
  return { get place() { return input.dataset.place ? JSON.parse(input.dataset.place) : null; } };
}

// Resolve typed text to a place when the user did not pick from the list.
export async function resolve(input) {
  if (input.dataset.place) return JSON.parse(input.dataset.place);
  const v = input.value.trim();
  if (!v) return null;
  const r = await searchPlaces(v, 1).catch(() => []);
  return r[0] || findPlace(v).catch(() => null);
}
