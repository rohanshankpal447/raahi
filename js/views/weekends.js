import * as S from '../store.js';
import { esc, $, addDays, weekday, fmtDay, loadJSON, today, toast, whyChip, fresh } from '../ui.js';

// For each holiday, find the longest run of days off for any number of leave days.
export function longWeekends(holidays, maxLeave = 2) {
  const span = Math.min(24, Math.max(9, maxLeave + 9));
  const hset = new Map(holidays.map(h => [h.date, h.name]));
  const isOff = d => weekday(d) === 0 || weekday(d) === 6 || hset.has(d);
  const seen = new Set(), out = [];
  holidays.forEach(h => {
    if (weekday(h.date) === 0 || weekday(h.date) === 6) return;
    const best = {};
    for (let a = 0; a <= span; a++) for (let b = 0; b <= span - a; b++) {
      const start = addDays(h.date, -a), end = addDays(h.date, b);
      let leave = 0, days = a + b + 1;
      for (let i = 0; i < days; i++) if (!isOff(addDays(start, i))) leave++;
      if (leave > maxLeave || days < 3) continue;
      // Only keep windows that start and end on a day off: a leave day at the edge is wasted.
      if (!isOff(start) || !isOff(end)) continue;
      if (!best[leave] || days > best[leave].days) best[leave] = { start, end, days, leave };
    }
    Object.values(best).forEach(w => {
      const key = w.start + w.end; if (seen.has(key)) return; seen.add(key);
      const names = []; for (let i = 0; i < w.days; i++) { const d = addDays(w.start, i); if (hset.has(d)) names.push(hset.get(d)); }
      out.push({ ...w, names: [...new Set(names)] });
    });
  });
  // Drop windows dominated by another with the same or fewer leave days and more days.
  return out.filter(w => !out.some(o => o !== w && o.leave <= w.leave && o.days > w.days && o.start <= w.start && o.end >= w.end))
    .sort((a, b) => a.start.localeCompare(b.start));
}

export async function render(el, r = { query: {} }) {
  el = fresh(el);
  const data = await loadJSON('data/holidays-2027.json');
  const q = r.query || {};
  const st = S.settings().weekends || {};
  const extra = S.holidaysExtra();
  const all = [...data.list, ...extra].sort((a, b) => a.date.localeCompare(b.date));
  const t0 = today();
  const v = { leave: st.leave ?? 2, from: q.from || st.from || t0, to: q.to || st.to || `${Math.max(2027, +t0.slice(0, 4))}-12-31`, min: st.min ?? 3, find: '' };
  if (v.from < t0) v.from = t0;
  el.innerHTML = `
  <section class="hero"><div class="wrap"><h1>Long weekends</h1>
    <p>Holidays plus weekends, joined with the fewest leave days. Change anything below and the list updates as you type.</p>
    <form class="search" id="wf" onsubmit="return false">
      <label>Leave days you can take<input id="lv" type="number" min="0" max="15" step="1" value="${esc(v.leave)}" inputmode="numeric"></label>
      <label>At least this many days off<input id="mn" type="number" min="2" max="20" step="1" value="${esc(v.min)}" inputmode="numeric"></label>
      <label>From<input id="fr" type="date" value="${esc(v.from)}"></label>
      <label>To<input id="tt" type="date" value="${esc(v.to)}"></label>
      <label>Holiday or month<input id="fd" type="search" placeholder="Diwali, October, Holi"></label>
    </form>
  </div></section>
  <section class="band"><div class="wrap grid g21">
    <div id="wk" aria-live="polite"></div>
    <div><div class="card"><h3>Holidays used ${whyChip([data.source, 'Official holiday lists are published one year at a time. For other years Raahi uses weekends plus the holidays you add.'])}</h3>
      <ul class="clean small">${all.map(h => `<li>${esc(fmtDay(h.date))} ${esc(h.date.slice(0, 4))}: ${esc(h.name)}${extra.some(x => x.date === h.date) ? ' <button class="ghost sm" data-rm="' + esc(h.date) + '" type="button">Remove</button>' : ''}</li>`).join('')}</ul>
      <div class="grid" style="margin-top:10px"><label class="f">Add your state or office holiday<input id="h-d" type="date" value="2027-05-01"></label><input id="h-n" placeholder="Maharashtra Day" aria-label="Holiday name"><button class="ghost" id="h-add" type="button">Add</button></div>
    </div></div>
  </div></section>`;
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const draw = () => {
    v.leave = Math.max(0, Math.min(15, Math.round(+$('#lv').value || 0)));
    v.min = Math.max(2, Math.min(20, Math.round(+$('#mn').value || 3)));
    v.from = $('#fr').value || t0; v.to = $('#tt').value || v.to;
    const find = $('#fd').value.trim().toLowerCase();
    const s2 = S.settings(); s2.weekends = { leave: v.leave, min: v.min, from: v.from, to: v.to }; S.saveSettings(s2);
    const month = MONTHS.findIndex(m => find.length >= 3 && m.startsWith(find));
    const list = longWeekends(all, v.leave).filter(w => w.end >= v.from && w.start <= v.to && w.days >= v.min && w.end >= t0)
      .filter(w => !find || (month >= 0 ? (+w.start.slice(5, 7) === month + 1 || +w.end.slice(5, 7) === month + 1) : w.names.some(n => n.toLowerCase().includes(find))))
      .sort((a, b) => a.start.localeCompare(b.start));
    const beyond = v.to.slice(0, 4) > String(data.year || 2027) ? `<p class="small mute">The official list for ${esc(v.to.slice(0, 4))} is not out yet, so breaks after ${esc(String(data.year || 2027))} use only the holidays you add.</p>` : '';
    $('#wk').innerHTML = `<h2>${list.length} break${list.length === 1 ? '' : 's'}</h2>${beyond}` + (list.length ? list.map((w, i) => {
      let strip = ''; for (let k = 0; k < w.days; k++) { const d = addDays(w.start, k); const wd = weekday(d); const h = all.some(x => x.date === d); strip += `<i class="${h ? 'h' : (wd === 0 || wd === 6) ? 'w' : 'l'}" title="${esc(fmtDay(d))}">${'SMTWTFS'[wd]}</i>`; }
      return `<div class="wk"${i >= 6 && !showAll ? ' hidden' : ''} style="animation-delay:${Math.min(i, 12) * 30}ms"><span class="d">${w.days} days<br><span class="small mute">${w.leave ? w.leave + ' leave' : 'no leave'}</span></span>
        <div><b>${esc(fmtDay(w.start))} to ${esc(fmtDay(w.end))}</b><br><span class="small mute">${esc(w.names.join(', '))}</span><div class="days7" style="margin-top:6px">${strip}</div></div>
        <a class="ghost sm" href="#/?q=${esc(encodeURIComponent(`Trip from ${fmtDay(w.start).replace(/^\w+ /, '')} to ${fmtDay(w.end).replace(/^\w+ /, '')}`))}">Plan a trip</a></div>`;
    }).join('') + (list.length > 6 && !showAll ? `<button class="ghost wk-all" type="button" id="wk-all">Show all ${list.length}</button>` : '') + '<p class="small mute">Gold: holiday. Navy: weekend. Peach: leave day.</p>' : '<p class="mute">No breaks match. Allow more leave days, widen the dates or clear the search.</p>');
    $('#wk-all')?.addEventListener('click', () => { showAll = true; draw(); });
  };
  // The next six breaks first; the rest one tap away.
  let showAll = false;
  let tm = 0;
  $('#wf').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(draw, 120); });
  $('#h-add').addEventListener('click', () => { const d = $('#h-d').value, n = $('#h-n').value.trim() || 'Holiday'; if (!d) return; S.setHolidaysExtra([...extra.filter(x => x.date !== d), { date: d, name: n }]); toast('Added'); render(el, r); });
  el.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { S.setHolidaysExtra(extra.filter(x => x.date !== b.dataset.rm)); render(el, r); } });
  draw();
}
