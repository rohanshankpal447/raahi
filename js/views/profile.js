import * as S from '../store.js';
import { esc, $, $$, toast, download, chipify, removeWithUndo } from '../ui.js';
import { icon } from '../icons.js';
import { DIET_LABEL } from '../crave.js';
import { travelStats } from '../stats.js';

const Q_INTERESTS = { heritage: 'Forts, palaces, ruins', nature: 'Lakes, hills, waterfalls', wildlife: 'Safaris and birds', food: 'Local food', spiritual: 'Temples and rituals', adventure: 'Climbs and treks', shopping: 'Markets and crafts', photography: 'Sunrises and views', art: 'Murals, museums, craft villages' };

function quiz(el, p) {
  const opt = (name, val, label, sub, on) => `<label class="card" style="cursor:pointer;display:grid;gap:2px"><span class="row"><input type="radio" name="${name}" value="${val}" ${on ? 'checked' : ''} style="width:auto;min-height:auto"> <b>${label}</b></span>${sub ? `<span class="small mute">${sub}</span>` : ''}</label>`;
  el.innerHTML = `
  <section class="hero"><div class="wrap"><h1>Your travel style</h1><p>Seven quick questions. Raahi uses the answers for every plan, and learns from the stops you remove.</p></div></section>
  <form class="band" id="qz"><div class="wrap grid" style="gap:26px;max-width:860px">
    <div><h3>1. How full should a day be?</h3><div class="grid g3">${opt('pace', 'light', 'Light', 'About 5 hours of sights, long lunches', p.pace === 'light')}${opt('pace', 'medium', 'Balanced', 'About 7.5 hours, a sunset most days', p.pace === 'medium')}${opt('pace', 'intense', 'Packed', 'Up to 10 hours, dawn to dinner', p.pace === 'intense')}</div></div>
    <div><h3>2. Starting before 7 AM for a sunrise or a safari?</h3><div class="grid g2">${opt('early', '1', 'Happily', '', p.earlyRiser)}${opt('early', '0', 'Rather not', '', !p.earlyRiser)}</div></div>
    <div><h3>3. Famous icons or places locals love?</h3><div class="grid g3">${opt('gems', 'icons', 'Icons first', '', !p.gems)}${opt('gems', 'mix', 'A mix', '', false)}${opt('gems', 'gems', 'Hidden gems', '', p.gems)}</div></div>
    <div><h3>4. Pick up to four things you love</h3><div class="grid g3">${Object.entries(Q_INTERESTS).map(([k, l]) => `<label class="card row" style="cursor:pointer"><input type="checkbox" name="int" value="${k}" ${p.weights[k] >= 0.7 ? 'checked' : ''} style="width:auto;min-height:auto"> ${l}</label>`).join('')}</div><p class="small mute" id="qz-n"></p></div>
    <div><h3>5. Where do you like to sleep?</h3><div class="grid g3">${opt('budget', 'budget', 'Simple and clean', 'Guesthouses, homestays', p.budget === 'budget')}${opt('budget', 'mid', 'Comfortable', 'Good hotels, heritage havelis', p.budget === 'mid')}${opt('budget', 'premium', 'Special', 'Palaces, top resorts', p.budget === 'premium')}</div></div>
    <div><h3>6. Food</h3><div class="grid g4">${['any', 'nonveg', 'halal', 'vegetarian', 'eggetarian', 'jain', 'vegan'].map(x => opt('diet', x, DIET_LABEL[x], '', p.diet === x)).join('')}</div></div>
    <div><h3>7. Places you have already been (optional)</h3><textarea id="qz-vis" placeholder="Jaipur&#10;Udaipur">${esc((p.visited || []).join('\n'))}</textarea><p class="small mute">Raahi skips these when it plans.</p></div>
    <div class="row"><button class="btn" type="submit">Save my style</button><a class="ghost" href="#/profile">Edit in detail instead</a></div>
  </div></form>`;
  const boxes = $$('input[name=int]');
  const cap = () => { const n = boxes.filter(b => b.checked).length; boxes.forEach(b => b.disabled = !b.checked && n >= 4); $('#qz-n').textContent = `${n} of 4 picked`; };
  boxes.forEach(b => b.addEventListener('change', cap)); cap();
  $('#qz').addEventListener('submit', e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const picked = f.getAll('int');
    const g = f.get('gems');
    p.pace = f.get('pace') || 'medium'; p.earlyRiser = f.get('early') === '1'; p.gems = g !== 'icons'; p.budget = f.get('budget') || 'mid'; p.diet = f.get('diet') || 'any'; p.dietSet = true;
    S.INTERESTS.forEach(k => p.weights[k] = picked.includes(k) ? 0.9 : g === 'gems' && k === 'photography' ? 0.6 : 0.4);
    p.visited = $('#qz-vis').value.split('\n').map(x => x.trim()).filter(Boolean);
    p.quizDone = true;
    S.upsertProfile(p); toast('Saved. Your next plan uses this style'); location.hash = '#/';
  });
}

export async function render(el, r = { query: {} }) {
  const p = S.active();
  if (r.query?.quiz) return quiz(el, p);
  const names = p.feedbackNames || {};
  const liked = Object.keys(p.feedback || {}).filter(k => p.feedback[k] === 'like').map(k => names[k] || k);
  const skipped = Object.keys(p.feedback || {}).filter(k => p.feedback[k] === 'skip').map(k => names[k] || k);
  const st = travelStats(S.trips());
  const opt = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const sw = (id, on, label) => `<label class="setrow swrow"><span>${esc(label)}</span><span class="switch sm"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span class="track" aria-hidden="true"></span></span></label>`;
  el.innerHTML = `
  <section class="band zone"><div class="wrap setwrap">
    <h1>Your travel style</h1>
    <p class="mute">Every plan uses this. Removing a stop nudges it, so the next plan fits better.</p>
    ${st.trips ? `<div class="card footprint"><div class="fp-n">${[[st.trips, st.trips === 1 ? 'trip' : 'trips'], [st.days, st.days === 1 ? 'day' : 'days'], [st.towns.length, st.towns.length === 1 ? 'town' : 'towns'], [st.km, 'km']].map(([n, l]) => `<span><b>${esc(String(n))}</b>${esc(l)}</span>`).join('')}</div>${st.towns.length ? `<p class="small mute">${esc(st.towns.slice(0, 12).join(', '))}${st.towns.length > 12 ? ` and ${st.towns.length - 12} more` : ''}</p>` : ''}</div>` : ''}
    <a class="setgroup setrow nav quizrow" href="#/profile?quiz=1"><span><b>${p.quizDone ? 'Retake the quiz' : 'Seven quick questions'}</b><span class="small mute">Set your style in about a minute</span></span>${icon('chev')}</a>
    <form id="pf">
      <h2 class="set-h">You</h2>
      <div class="setgroup">
        <label class="setrow f">Name<input id="p-name" value="${esc(p.name)}"></label>
        <label class="setrow f">Home city<input id="p-home" value="${esc(p.home)}"></label>
      </div>
      <h2 class="set-h">How you travel</h2>
      <div class="setgroup">
        <label class="setrow f">Pace<select id="p-pace">${opt([['light', 'Light'], ['medium', 'Balanced'], ['intense', 'Full days']], p.pace)}</select></label>
        <label class="setrow f">Where you sleep<select id="p-budget">${opt([['budget', 'Simple'], ['mid', 'Comfortable'], ['premium', 'Premium']], p.budget)}</select></label>
        <label class="setrow f">Food<select id="p-diet">${opt(['any', 'nonveg', 'halal', 'vegetarian', 'eggetarian', 'jain', 'vegan'].map(x => [x, DIET_LABEL[x]]), p.diet)}</select></label>
        ${sw('p-early', p.earlyRiser, 'Happy to start before 7 AM')}
        ${sw('p-gems', p.gems, 'Hidden gems over crowded icons')}
      </div>
      ${liked.length || skipped.length ? `<h2 class="set-h">Learned from your trips</h2><div class="setgroup">${liked.length ? `<p class="setrow"><span><b>Loved</b><span class="small mute">${esc(liked.join(', '))}</span></span></p>` : ''}${skipped.length ? `<p class="setrow"><span><b>Not for me</b><span class="small mute">${esc(skipped.join(', '))}</span></span></p>` : ''}</div>` : ''}
      <details class="setadv"><summary class="set-h">Fine-tune: interests, home codes, places visited</summary>
        <p class="small mute">Each stop scores higher when it matches what you love. Must-sees still make the cut.</p>
        <div class="setgroup"><div class="setrow f">${S.INTERESTS.map(k => `<label class="sl"><span>${esc(k)}</span><input type="range" min="0" max="100" value="${Math.round((p.weights[k] ?? .5) * 100)}" data-w="${k}"><output>${Math.round((p.weights[k] ?? .5) * 100)}</output></label>`).join('')}</div></div>
        <div class="setgroup">
          <label class="setrow f">Home station code<input id="p-rail" value="${esc(p.homeRail)}"></label>
          <label class="setrow f">Home airport code<input id="p-air" value="${esc(p.homeAir)}"></label>
          <label class="setrow f">UPI ID for settling up<input id="p-upi" value="${esc(p.upi || '')}" placeholder="name@okhdfcbank"></label>
          <label class="setrow f">Places already visited, one per line<textarea id="p-vis">${esc((p.visited || []).join('\n'))}</textarea></label>
        </div>
      </details>
    </form>
    <h2 class="set-h">Backup</h2>
    <div class="setgroup"><div class="setrow"><span class="small mute">Profiles, trips and expense groups live in this browser. Save a copy before switching phones.</span></div>
      <div class="setrow"><div class="row"><button class="ghost sm" id="bk" type="button">Download backup</button><label class="ghost sm" for="rs">Restore</label><input id="rs" type="file" accept="application/json" hidden></div></div></div>
    <p><button class="linkbtn danger" id="p-del" type="button">Delete this profile</button></p>
  </div></section>`;
  chipify(el);

  $$('[data-w]').forEach(r => r.addEventListener('input', () => r.nextElementSibling.textContent = r.value));
  $('#pf').addEventListener('submit', e => {
    e.preventDefault();
    Object.assign(p, { name: $('#p-name').value.trim() || p.name, home: $('#p-home').value.trim(), homeRail: $('#p-rail').value.trim().toUpperCase(), homeAir: $('#p-air').value.trim().toUpperCase(), upi: $('#p-upi').value.trim(), pace: $('#p-pace').value, budget: $('#p-budget').value, diet: $('#p-diet').value, dietSet: true, earlyRiser: $('#p-early').checked, gems: $('#p-gems').checked, visited: $('#p-vis').value.split('\n').map(x => x.trim()).filter(Boolean) });
    $$('[data-w]').forEach(r => p.weights[r.dataset.w] = +r.value / 100);
    S.upsertProfile(p); dispatchEvent(new Event('raahi:profiles')); if (!e.quiet) toast('Saved');
  });
  // Changes save as they happen, like a phone's settings.
  let saveT = 0;
  $('#pf').addEventListener('change', () => { clearTimeout(saveT); saveT = setTimeout(() => { const ev = new Event('submit', { cancelable: true }); $('#pf').dispatchEvent(ev); }, 250); });
  $('#p-del').addEventListener('click', () => { if (S.profiles().length < 2) { toast('Keep at least one profile'); return; } const keep = JSON.parse(JSON.stringify(p)); removeWithUndo(p.name, () => { S.deleteProfile(p.id); dispatchEvent(new Event('raahi:profiles')); render(document.getElementById('view')); }, () => { S.upsertProfile(keep); dispatchEvent(new Event('raahi:profiles')); render(document.getElementById('view')); }); });
  $('#bk').addEventListener('click', () => download('raahi-backup.json', S.exportAll(), 'application/json'));
  $('#rs').addEventListener('change', async e => { try { S.importAll(await e.target.files[0].text()); dispatchEvent(new Event('raahi:profiles')); toast('Restored'); render(el); } catch (err) { toast(err.message); } });
}
