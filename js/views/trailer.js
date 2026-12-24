// The trip trailer: the plan played as full-screen stories, one day at a time, before you go
// (a preview) or after you are back (relive it). Tap the right side for next, the left for back,
// hold to pause, Esc to close. Loaded only when someone presses play.
import { esc, fmtDay, today } from '../ui.js';
import { icon } from '../icons.js';
import { goldenHour, daySteps } from '../extras.js';

const DUR = 5200;
// Wikimedia thumbnails come in set widths: ask for one about as wide as a phone held upright, or a laptop.
const big = src => (/wikimedia\.org/.test(src) && /\/\d+px-/.test(src) ? src.replace(/\/\d+px-/, `/${innerWidth > 900 ? 1280 : 960}px-`) : src);

function slides(trip, pack, plan) {
  const town = id => pack.towns.find(t => t.id === id);
  const used = new Set();
  const rank = it => (it.place.prio || 0) * 10 + (it.place.score || 0) + (it.pinned ? 5 : 0);
  const out = [];
  let lastPhoto = trip.cover || '';
  const places = plan.days.flatMap(d => d.items.filter(x => x.kind === 'place' && x.place));
  const towns = new Set(plan.days.map(d => d.to));
  const roadKm = plan.days.flatMap(d => d.items).filter(x => x.kind === 'travel').reduce((s, x) => s + (+(String(x.title).match(/\((\d[\d,]*) km/) || [])[1]?.replace(/,/g, '') || 0), 0);
  const past = trip.end?.date && trip.end.date < today();
  out.push({ kind: 'intro', photo: trip.cover || places.find(x => x.place.photo)?.place.photo || '', kicker: past ? 'Relive' : 'Your trip', title: trip.title,
    line: `${fmtDay(trip.start.date)} to ${fmtDay(trip.end.date)}`, stats: [[plan.days.length, plan.days.length === 1 ? 'day' : 'days'], [towns.size, towns.size === 1 ? 'town' : 'towns'], [places.length, places.length === 1 ? 'place' : 'places']] });
  plan.days.forEach((d, i) => {
    const stops = d.items.filter(x => x.kind === 'place' && x.place && x.place.kind !== 'meal');
    const hero = stops.filter(x => x.place.photo && !used.has(x.place.photo)).sort((a, b) => rank(b) - rank(a))[0] || stops.slice().sort((a, b) => rank(b) - rank(a))[0];
    if (hero?.place.photo) { used.add(hero.place.photo); lastPhoto = hero.place.photo; }
    const where = d.from && d.from !== d.to ? `${town(d.from)?.name || d.from} to ${town(d.to)?.name || d.to}` : (town(d.to)?.name || d.to);
    const ev = d.items.find(x => x.kind === 'event');
    const gold = stops.map(x => ({ x, g: goldenHour(x, town(x.place.town), d.date) })).find(y => y.g?.kind === 'sunset');
    const rest = stops.filter(x => x !== hero).slice(0, 3).map(x => x.place.name + (gold && gold.x === x ? ' at golden hour' : ''));
    const drive = d.items.find(x => x.kind === 'travel' && /km/.test(x.title));
    const tr = d.items.find(x => x.kind === 'travel');
    const arrive = !hero && !ev && tr ? `${String(tr.title).replace(/\s*\([^)]*\)\s*$/, '')}, in by ${String(Math.floor(tr.e / 60) % 24).padStart(2, '0')}:${String(Math.round(tr.e % 60)).padStart(2, '0')}` : '';
    const st = daySteps(d);
    out.push({ kind: 'day', photo: hero?.place.photo || lastPhoto, kicker: `Day ${i + 1}, ${fmtDay(d.date)}`, where,
      title: hero ? hero.place.name : ev ? (ev.title || 'Your event') : d.rest ? 'A slow day' : `Arrive in ${town(d.to)?.name || where}`,
      line: rest.length ? `Then ${rest.join(', ')}` : ev && hero ? ev.title : d.rest ? 'Nothing fixed: rest, wander, eat well' : arrive ? arrive : '',
      foot: [drive ? String(drive.title).replace(/^Drive /, 'Drive ').replace(/\s*\(([\d,]+ km)[^)]*\)/, ', $1') : '', st && st.steps >= 1500 ? `About ${st.steps.toLocaleString('en-IN')} steps` : ''].filter(Boolean) });
  });
  out.push({ kind: 'outro', photo: lastPhoto, kicker: past ? 'Until the next one' : 'Ready when you are', title: past ? 'What a trip' : 'See you there',
    stats: [[places.length, 'places'], ...(roadKm ? [[roadKm.toLocaleString('en-IN'), 'km by road']] : []), [plan.days.length, plan.days.length === 1 ? 'day' : 'days']] });
  return out;
}

export function playTrailer(trip, pack, plan, { onShare, onStory } = {}) {
  const list = slides(trip, pack, plan);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const back = document.activeElement;
  const box = document.createElement('div');
  box.className = 'trailer';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', `${trip.title}, trailer`); box.tabIndex = -1;
  box.innerHTML = `<div class="tr-stage"></div><div class="tr-shade"></div>
    <div class="tr-bars">${list.map(() => '<i><b></b></i>').join('')}</div>
    <button class="tr-x" type="button" aria-label="Close">${icon('close')}</button>
    <div class="tr-copy" aria-live="polite"></div>
    <button class="tr-nav prev" type="button" aria-label="Back"></button><button class="tr-nav next" type="button" aria-label="Next"></button>`;
  document.body.append(box);
  document.documentElement.classList.add('tr-open');
  const stage = box.querySelector('.tr-stage'), copyEl = box.querySelector('.tr-copy'), bars = [...box.querySelectorAll('.tr-bars b')];
  let at = -1, t0 = 0, held = 0, paused = false, raf = 0, n = 0;

  const preload = i => { const s = list[i]; if (s?.photo) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = big(s.photo); } };
  const show = i => {
    if (i < 0) i = 0;
    if (i >= list.length) { close(); return; }
    at = i; t0 = performance.now(); held = 0;
    const s = list[i];
    bars.forEach((b, k) => { b.style.width = k < i ? '100%' : '0%'; });
    // The new photo fades in over the last one, drifting slowly (Ken Burns), alternating direction.
    const layer = document.createElement('div');
    layer.className = `tr-img${calm ? '' : ` kb${(n++) % 2}`}`;
    if (s.photo) {
      const im = document.createElement('img'); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.src = big(s.photo);
      im.onerror = () => { if (im.src !== s.photo) im.src = s.photo; else layer.classList.add('none'); };
      layer.append(im);
    } else layer.classList.add('none');
    stage.append(layer);
    requestAnimationFrame(() => layer.classList.add('in'));
    [...stage.children].slice(0, -2).forEach(x => x.remove());
    copyEl.className = `tr-copy k-${s.kind}`;
    copyEl.innerHTML = `<p class="tr-k">${esc(s.kicker)}</p>${s.where && !s.title.includes(s.where) ? `<p class="tr-w">${esc(s.where)}</p>` : ''}<h2 class="tr-h">${esc(s.title)}</h2>${s.line ? `<p class="tr-l">${esc(s.line)}</p>` : ''}
      ${s.stats ? `<dl class="tr-stats">${s.stats.map(([v, l]) => `<div><dt>${esc(v)}</dt><dd>${esc(l)}</dd></div>`).join('')}</dl>` : ''}
      ${s.foot?.length ? `<p class="tr-f">${s.foot.map(esc).join('<span aria-hidden="true"> / </span>')}</p>` : ''}
      ${s.kind === 'outro' ? `<div class="tr-acts"><button type="button" class="btn" data-tr="story">${icon('camera')} Story picture</button><button type="button" class="btn ghost" data-tr="share">${icon('share')} Share the plan</button><button type="button" class="btn ghost" data-tr="again">${icon('play')} Again</button></div>` : ''}`;
    if (!calm) { copyEl.classList.remove('rise'); void copyEl.offsetWidth; copyEl.classList.add('rise'); }
    preload(i + 1);
  };
  const tick = now => {
    raf = requestAnimationFrame(tick);
    if (paused || at < 0) { t0 = now - held; return; }
    held = now - t0;
    // The last card waits for you: it has the share button.
    if (list[at].kind === 'outro') { bars[at].style.width = '100%'; return; }
    bars[at].style.width = `${Math.min(100, held / DUR * 100)}%`;
    if (held >= DUR) show(at + 1);
  };
  const close = () => {
    cancelAnimationFrame(raf);
    removeEventListener('keydown', key, true);
    document.removeEventListener('visibilitychange', vis);
    document.documentElement.classList.remove('tr-open');
    box.classList.add('out');
    setTimeout(() => box.remove(), calm ? 0 : 260);
    back?.focus?.();
  };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); show(at + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); show(at - 1); }
  };
  addEventListener('keydown', key, true);
  // Hold anywhere to pause (like stories); a short tap on either side moves.
  let downAt = 0;
  box.addEventListener('pointerdown', e => { if (e.target.closest('.tr-x, [data-tr]')) return; downAt = performance.now(); paused = true; box.classList.add('held'); });
  const up = () => { paused = false; box.classList.remove('held'); };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('pointerleave', up);
  box.addEventListener('click', e => {
    if (e.target.closest('.tr-x')) { close(); return; }
    const a = e.target.closest('[data-tr]');
    if (a) { if (a.dataset.tr === 'again') show(0); else if (a.dataset.tr === 'story') { close(); onStory?.(); } else { close(); onShare?.(); } return; }
    if (performance.now() - downAt > 350) return; // that was a hold, not a tap
    const nav = e.target.closest('.tr-nav');
    if (nav) show(at + (nav.classList.contains('prev') ? -1 : 1));
  });
  // Hidden tab: stop the clock.
  const vis = () => { paused = document.hidden; };
  document.addEventListener('visibilitychange', vis);
  box.focus();
  show(0);
  raf = requestAnimationFrame(tick);
  return { close, slides: list };
}

export { slides as trailerSlides };
