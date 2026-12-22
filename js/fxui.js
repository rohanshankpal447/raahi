// The currency picker and the small converter, used on the trip, in live travel mode and in settings.
import * as S from './store.js';
import { esc } from './ui.js';
import { CURRENCIES, shown, setShown, loadRates, convert, fmt, rateInfo } from './fx.js';

const opts = sel => Object.entries(CURRENCIES).map(([c, [, name]]) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${c} · ${esc(name)}</option>`).join('');

// "Also show prices in": changes every rupee amount on the site.
export const fxPicker = (label = 'Also show prices in') => `<label class="f fxpick">${esc(label)}<select data-keep data-fxshow>${opts(shown())}</select></label>`;

export function fxConverter({ from = 'INR', to = shown() === 'INR' ? 'USD' : shown(), amount = 1000 } = {}) {
  return `<div class="fxconv" data-fx>
    <div class="fxrow"><label class="f"><span class="sr">Amount</span><input type="number" inputmode="decimal" min="0" step="any" value="${esc(amount)}" data-fxamt></label>
      <label class="f"><span class="sr">From</span><select data-keep data-fxfrom>${opts(from)}</select></label>
      <button type="button" class="iconbtn fxswap" data-fxswap aria-label="Swap currencies">⇄</button>
      <label class="f"><span class="sr">To</span><select data-keep data-fxto>${opts(to)}</select></label></div>
    <p class="fxout" data-fxout aria-live="polite"></p>
    <div class="fxquick" data-fxquick></div>
    <p class="small mute" data-fxsrc></p></div>`;
}

export function bindFx(root, onShow) {
  root.querySelectorAll('[data-fxshow]').forEach(sel => sel.addEventListener('change', async () => {
    const st = S.settings(); st.show = sel.value; S.saveSettings(st); setShown(sel.value);
    await loadRates(); onShow?.(sel.value);
  }));
  root.querySelectorAll('[data-fx]').forEach(box => {
    const $ = s => box.querySelector(s);
    const paint = () => {
      const a = +$('[data-fxamt]').value || 0, f = $('[data-fxfrom]').value, t = $('[data-fxto]').value;
      const v = convert(a, f, t);
      $('[data-fxout]').innerHTML = v == null ? '<span class="mute">Getting today\'s rate.</span>' : `${esc(fmt(a, f))} = <b>${esc(fmt(v, t))}</b>`;
      const q = [100, 500, 1000, 5000].map(n => { const x = convert(n, f, t); return x == null ? '' : `<button type="button" class="seg-b" data-fxq="${n}">${esc(fmt(n, f))} = ${esc(fmt(x, t))}</button>`; }).join('');
      $('[data-fxquick]').innerHTML = q;
      const ri = rateInfo();
      $('[data-fxsrc]').textContent = ri ? `Rates from ${ri.source}, updated ${new Date(ri.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Banks and cards add a margin on top.` : 'Rates load from a free public source.';
    };
    box.addEventListener('input', paint);
    box.addEventListener('change', paint);
    box.addEventListener('click', e => {
      if (e.target.closest('[data-fxswap]')) { const f = $('[data-fxfrom]'), t = $('[data-fxto]'), x = f.value; f.value = t.value; t.value = x; paint(); }
      const q = e.target.closest('[data-fxq]'); if (q) { $('[data-fxamt]').value = q.dataset.fxq; paint(); }
    });
    paint();
    loadRates().then(paint);
  });
}
