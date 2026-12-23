import * as S from '../store.js';
import { esc, $, $$, toast, download, whyChip } from '../ui.js';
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
  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <h1>${esc(p.name)}'s travel style</h1>
    <p><a class="ghost" href="#/profile?quiz=1">Take the 7-question quiz</a></p>
    <p class="mute">Raahi uses this to decide pace, what to include and where to stay. Removing a stop from a plan nudges these numbers, so the next plan fits better.</p>
  </div></section>
  ${(st => st.trips ? `<section class="band" style="padding-bottom:0"><div class="wrap"><div class="card footprint"><h3>Your travel footprint</h3>
    <div class="fp-n">${[[st.trips, st.trips === 1 ? 'trip' : 'trips'], [st.days, st.days === 1 ? 'day on the road' : 'days on the road'], [st.towns.length, st.towns.length === 1 ? 'town' : 'towns'], [st.states.length, st.states.length === 1 ? 'state' : 'states'], [st.countries.length, st.countries.length === 1 ? 'country' : 'countries'], [st.km.toLocaleString('en-IN'), 'km between towns']].map(([n, l]) => `<span><b>${esc(n)}</b>${esc(l)}</span>`).join('')}</div>
    ${st.states.length ? `<p class="small mute">States: ${esc(st.states.join(', '))}</p>` : ''}${st.towns.length ? `<p class="small mute">Towns: ${esc(st.towns.slice(0, 30).join(', '))}</p>` : ''}</div></div></section>` : '')(travelStats(S.trips()))}
  <section class="band"><div class="wrap grid g2">
    <form class="card grid" id="pf">
      <div class="grid g2"><label class="f">Name<input id="p-name" value="${esc(p.name)}"></label><label class="f">Home city<input id="p-home" value="${esc(p.home)}"></label>
      <label class="f">Home station code<input id="p-rail" value="${esc(p.homeRail)}"></label><label class="f">Home airport code<input id="p-air" value="${esc(p.homeAir)}"></label>
      <label class="f">UPI ID for settling up<input id="p-upi" value="${esc(p.upi || '')}" placeholder="name@okhdfcbank"></label>
      <label class="f">Pace<select id="p-pace">${['light', 'medium', 'intense'].map(x => `<option ${x === p.pace ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Stay budget<select id="p-budget">${['budget', 'mid', 'premium'].map(x => `<option ${x === p.budget ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Food<select id="p-diet">${['any', 'nonveg', 'halal', 'vegetarian', 'eggetarian', 'jain', 'vegan'].map(x => `<option value="${x}" ${x === p.diet ? 'selected' : ''}>${DIET_LABEL[x]}</option>`).join('')}</select></label></div>
      <label class="row"><input type="checkbox" id="p-early" style="width:auto;min-height:auto" ${p.earlyRiser ? 'checked' : ''}> Happy to start before 7 AM (sunrise spots, morning safaris)</label>
      <label class="row"><input type="checkbox" id="p-gems" style="width:auto;min-height:auto" ${p.gems ? 'checked' : ''}> Prefer hidden gems over crowded icons</label>
      <h3>Interests ${whyChip(['Each stop scores higher when its categories match your interests. Must-sees still make the cut.'])}</h3>
      <div class="grid" style="gap:8px">${S.INTERESTS.map(k => `<label class="sl"><span>${k}</span><input type="range" min="0" max="100" value="${Math.round((p.weights[k] ?? .5) * 100)}" data-w="${k}"><output>${Math.round((p.weights[k] ?? .5) * 100)}</output></label>`).join('')}</div>
      <label class="f">Places already visited, one per line (towns or sights)<textarea id="p-vis">${esc((p.visited || []).join('\n'))}</textarea></label>
      <div class="row"><button class="btn" type="submit">Save</button><button class="ghost" id="p-del" type="button">Delete profile</button></div>
    </form>
    <div class="grid" style="align-content:start">
      <div class="card"><h3>Learned from your feedback</h3>
        <p><b>Loved:</b> ${liked.length ? esc(liked.join(', ')) : '<span class="mute">nothing yet</span>'}</p>
        <p><b>Not for me:</b> ${skipped.length ? esc(skipped.join(', ')) : '<span class="mute">nothing yet</span>'}</p></div>
      <div class="card"><h3>Backup</h3><p class="small mute">Profiles, trips and expense groups live in this browser. Download a backup before switching phones.</p>
        <div class="row"><button class="ghost" id="bk" type="button">Download backup</button><label class="ghost" for="rs">Restore backup</label><input id="rs" type="file" accept="application/json" hidden></div></div>
    </div>
  </div></section>`;

  $$('[data-w]').forEach(r => r.addEventListener('input', () => r.nextElementSibling.textContent = r.value));
  $('#pf').addEventListener('submit', e => {
    e.preventDefault();
    Object.assign(p, { name: $('#p-name').value.trim() || p.name, home: $('#p-home').value.trim(), homeRail: $('#p-rail').value.trim().toUpperCase(), homeAir: $('#p-air').value.trim().toUpperCase(), upi: $('#p-upi').value.trim(), pace: $('#p-pace').value, budget: $('#p-budget').value, diet: $('#p-diet').value, dietSet: true, earlyRiser: $('#p-early').checked, gems: $('#p-gems').checked, visited: $('#p-vis').value.split('\n').map(x => x.trim()).filter(Boolean) });
    $$('[data-w]').forEach(r => p.weights[r.dataset.w] = +r.value / 100);
    S.upsertProfile(p); dispatchEvent(new Event('raahi:profiles')); toast('Saved');
  });
  $('#p-del').addEventListener('click', () => { if (S.profiles().length < 2) { toast('Keep at least one profile'); return; } if (confirm(`Delete ${p.name}?`)) { S.deleteProfile(p.id); dispatchEvent(new Event('raahi:profiles')); render(el); } });
  $('#bk').addEventListener('click', () => download('raahi-backup.json', S.exportAll(), 'application/json'));
  $('#rs').addEventListener('change', async e => { try { S.importAll(await e.target.files[0].text()); dispatchEvent(new Event('raahi:profiles')); toast('Restored'); render(el); } catch (err) { toast(err.message); } });
}
