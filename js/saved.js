// Saved places: a heart on any place (Explore, live mode, food) keeps it in one list across trips,
// like a wishlist. Stored on this device with the rest of Raahi.
import * as S from './store.js';

const key = p => String(p.id || `${p.name}@${(+p.lat).toFixed(3)},${(+p.lng).toFixed(3)}`);
export const saved = () => (S.settings().saved ||= []);
export const isSaved = p => saved().some(x => x.key === key(p));
export function toggleSaved(p) {
  const st = S.settings(), list = st.saved ||= [], k = key(p);
  const i = list.findIndex(x => x.key === k);
  if (i >= 0) list.splice(i, 1);
  else list.unshift({ key: k, name: p.name, lat: +p.lat, lng: +p.lng, town: p.town || '', region: p.region || '', url: p.url || '', photo: p.photo || '', kind: p.kind || '', at: Date.now() });
  S.saveSettings(st);
  return i < 0;
}
// A heart button. data-save carries the place so one click handler can save it anywhere.
export const heart = p => `<button type="button" class="heart${isSaved(p) ? ' on' : ''}" data-save="${encodeURIComponent(JSON.stringify({ id: p.id, name: p.name, lat: p.lat, lng: p.lng, town: p.town, region: p.region, url: p.url, photo: p.photo, kind: p.kind }))}" aria-pressed="${isSaved(p)}" aria-label="${isSaved(p) ? 'Remove from saved places' : 'Save this place'}: ${String(p.name).replace(/"/g, '')}">♥</button>`;
// One handler for every page: tap a heart to save or unsave.
export function bindHearts(root, onChange) {
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-save]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const p = JSON.parse(decodeURIComponent(b.dataset.save));
    const on = toggleSaved(p);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    onChange?.(on, p);
  });
}
