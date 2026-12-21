import * as S from '../store.js';
import { esc, $, $$, toast, download, whyChip } from '../ui.js';
import { getPack, listPacks } from '../packs.js';

export async function render(el) {
  const p = S.active();
  const packs = await listPacks();
  const liked = [], skipped = [];
  for (const meta of packs) {
    const pack = await getPack(meta.id).catch(() => null);
    pack?.places.forEach(x => { if (p.feedback[x.id] === 'like') liked.push(x.name); if (p.feedback[x.id] === 'skip') skipped.push(x.name); });
  }
  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <h1>${esc(p.name)}'s travel style</h1>
    <p class="mute">Raahi uses this to decide pace, what to include and where to stay. Tapping "Loved it" or "Not for me" on a plan nudges these numbers, so the next plan fits better.</p>
  </div></section>
  <section class="band"><div class="wrap grid g2">
    <form class="card grid" id="pf">
      <div class="grid g2"><label class="f">Name<input id="p-name" value="${esc(p.name)}"></label><label class="f">Home city<input id="p-home" value="${esc(p.home)}"></label>
      <label class="f">Home station code<input id="p-rail" value="${esc(p.homeRail)}"></label><label class="f">Home airport code<input id="p-air" value="${esc(p.homeAir)}"></label>
      <label class="f">UPI ID for settling up<input id="p-upi" value="${esc(p.upi || '')}" placeholder="name@okhdfcbank"></label>
      <label class="f">Pace<select id="p-pace">${['light', 'medium', 'intense'].map(x => `<option ${x === p.pace ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Stay budget<select id="p-budget">${['budget', 'mid', 'premium'].map(x => `<option ${x === p.budget ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Food<select id="p-diet">${['any', 'vegetarian', 'jain', 'vegan'].map(x => `<option ${x === p.diet ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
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
    Object.assign(p, { name: $('#p-name').value.trim() || p.name, home: $('#p-home').value.trim(), homeRail: $('#p-rail').value.trim().toUpperCase(), homeAir: $('#p-air').value.trim().toUpperCase(), upi: $('#p-upi').value.trim(), pace: $('#p-pace').value, budget: $('#p-budget').value, diet: $('#p-diet').value, earlyRiser: $('#p-early').checked, gems: $('#p-gems').checked, visited: $('#p-vis').value.split('\n').map(x => x.trim()).filter(Boolean) });
    $$('[data-w]').forEach(r => p.weights[r.dataset.w] = +r.value / 100);
    S.upsertProfile(p); dispatchEvent(new Event('raahi:profiles')); toast('Saved');
  });
  $('#p-del').addEventListener('click', () => { if (S.profiles().length < 2) { toast('Keep at least one profile'); return; } if (confirm(`Delete ${p.name}?`)) { S.deleteProfile(p.id); dispatchEvent(new Event('raahi:profiles')); render(el); } });
  $('#bk').addEventListener('click', () => download('raahi-backup.json', S.exportAll(), 'application/json'));
  $('#rs').addEventListener('change', async e => { try { S.importAll(await e.target.files[0].text()); dispatchEvent(new Event('raahi:profiles')); toast('Restored'); render(el); } catch (err) { toast(err.message); } });
}
