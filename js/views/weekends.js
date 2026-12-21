import * as S from '../store.js';
import { esc, $, addDays, weekday, fmtDay, loadJSON, today, toast, whyChip, fresh } from '../ui.js';

// For each holiday, find the longest run of days off for 0, 1, 2 or 3 days of leave.
export function longWeekends(holidays, maxLeave = 2) {
  const hset = new Map(holidays.map(h => [h.date, h.name]));
  const isOff = d => weekday(d) === 0 || weekday(d) === 6 || hset.has(d);
  const seen = new Set(), out = [];
  holidays.forEach(h => {
    if (weekday(h.date) === 0 || weekday(h.date) === 6) return;
    const best = {};
    for (let a = 0; a <= 9; a++) for (let b = 0; b <= 9 - a; b++) {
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

export async function render(el) {
  el = fresh(el);
  const data = await loadJSON('data/holidays-2027.json');
  const extra = S.holidaysExtra();
  const all = [...data.list, ...extra].sort((a, b) => a.date.localeCompare(b.date));
  el.innerHTML = `
  <section class="hero"><div class="wrap"><h1>Long weekends in 2027</h1>
    <p>Holidays, weekends and the fewest leave days to join them. Add your state or office holidays to refine it.</p>
    <div class="row"><label class="f" style="color:#fff">Leave days you can take<select id="lv"><option value="0">0</option><option value="1">Up to 1</option><option value="2" selected>Up to 2</option><option value="3">Up to 3</option></select></label></div>
  </div></section>
  <section class="band"><div class="wrap grid g21">
    <div id="wk"></div>
    <div><div class="card"><h3>Holidays used ${whyChip([data.source])}</h3>
      <ul class="clean small">${all.map(h => `<li>${esc(fmtDay(h.date))}: ${esc(h.name)}${extra.some(x => x.date === h.date) ? ' <button class="ghost sm" data-rm="' + esc(h.date) + '" type="button">Remove</button>' : ''}</li>`).join('')}</ul>
      <div class="grid" style="margin-top:10px"><label class="f">Add a holiday<input id="h-d" type="date" value="2027-05-01"></label><input id="h-n" placeholder="Maharashtra Day" aria-label="Holiday name"><button class="ghost" id="h-add" type="button">Add</button></div>
    </div></div>
  </div></section>`;
  const draw = () => {
    const L = +$('#lv').value;
    const list = longWeekends(all, L).filter(w => w.end >= today());
    $('#wk').innerHTML = `<h2>${list.length} breaks</h2>` + list.map(w => {
      let strip = ''; for (let i = 0; i < w.days; i++) { const d = addDays(w.start, i); const wd = weekday(d); const h = all.some(x => x.date === d); strip += `<i class="${h ? 'h' : (wd === 0 || wd === 6) ? 'w' : 'l'}" title="${esc(fmtDay(d))}">${'SMTWTFS'[wd]}</i>`; }
      return `<div class="wk"><span class="d">${w.days} days<br><span class="small mute">${w.leave ? w.leave + ' leave' : 'no leave'}</span></span>
        <div><b>${esc(fmtDay(w.start))} to ${esc(fmtDay(w.end))}</b><br><span class="small mute">${esc(w.names.join(', '))}</span><div class="days7" style="margin-top:6px">${strip}</div></div>
        <a class="ghost sm" href="#/?start=${esc(w.start)}&end=${esc(w.end)}">Plan a trip</a></div>`;
    }).join('') + '<p class="small mute">Orange: holiday. Blue: weekend. Peach: leave day.</p>';
  };
  $('#lv').addEventListener('change', draw);
  $('#h-add').addEventListener('click', () => { const d = $('#h-d').value, n = $('#h-n').value.trim() || 'Holiday'; if (!d) return; S.setHolidaysExtra([...extra.filter(x => x.date !== d), { date: d, name: n }]); toast('Added'); render(el); });
  el.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { S.setHolidaysExtra(extra.filter(x => x.date !== b.dataset.rm)); render(el); } });
  draw();
}
