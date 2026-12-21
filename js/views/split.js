import * as S from '../store.js';
import { esc, $, $$, inr, today, toast, copy, enc, dec, download, whyChip } from '../ui.js';
import { upi } from '../links.js';
import { go } from '../app.js';

const CATS = ['Travel', 'Stay', 'Food', 'Tickets', 'Safari', 'Shopping', 'Other'];
const round2 = n => Math.round(n * 100) / 100;

export function balances(g) {
  const net = Object.fromEntries(g.members.map(m => [m.id, 0]));
  g.expenses.forEach(x => {
    net[x.paidBy] = (net[x.paidBy] || 0) + x.amount;
    const owed = x.mode === 'exact' ? x.shares : Object.fromEntries(x.among.map(id => [id, x.amount / x.among.length]));
    Object.entries(owed).forEach(([id, v]) => net[id] = (net[id] || 0) - v);
  });
  (g.settlements || []).forEach(s => { net[s.from] += s.amount; net[s.to] -= s.amount; });
  Object.keys(net).forEach(k => net[k] = round2(net[k]));
  return net;
}

// Fewest transfers: repeatedly match the biggest debtor with the biggest creditor.
export function settleUp(net) {
  const debt = Object.entries(net).filter(([, v]) => v < -0.5).map(([id, v]) => ({ id, v: -v })).sort((a, b) => b.v - a.v);
  const cred = Object.entries(net).filter(([, v]) => v > 0.5).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
  const out = [];
  while (debt.length && cred.length) {
    const d = debt[0], c = cred[0], amt = round2(Math.min(d.v, c.v));
    out.push({ from: d.id, to: c.id, amount: amt });
    d.v = round2(d.v - amt); c.v = round2(c.v - amt);
    if (d.v < 0.5) debt.shift(); if (c.v < 0.5) cred.shift();
    debt.sort((a, b) => b.v - a.v); cred.sort((a, b) => b.v - a.v);
  }
  return out;
}

export async function render(el, r) {
  if (r.id === 'import') {
    try { const g = dec(r.query.d); g.id = S.uid(); S.saveGroup(g); toast('Group added'); go(`#/split/${g.id}`); }
    catch (e) { toast('That link is not valid'); go('#/split'); }
    return;
  }
  if (r.id) { const g = S.getGroup(r.id); if (g) return group(el, g, r); }
  return list(el, r);
}

function list(el, r) {
  const trip = r.query.trip ? S.getTrip(r.query.trip) : null;
  const me = S.active();
  el.innerHTML = `
  <section class="hero"><div class="wrap"><h1>Split trip costs</h1>
    <p>Log who paid, split equally or by exact amounts, and settle with the fewest UPI payments.</p></div></section>
  <section class="band"><div class="wrap grid g2">
    <div><h2>Your groups</h2>${S.groups().map(g => `<a class="card" style="display:block;text-decoration:none;color:inherit;margin-bottom:10px" href="#/split/${esc(g.id)}"><h3>${esc(g.name)}</h3><p class="small mute">${g.members.length} people · ${g.expenses.length} expenses</p></a>`).join('') || '<p class="mute">No groups yet.</p>'}</div>
    <form class="card grid" id="gf"><h2>New group</h2>
      <label class="f">Name<input id="g-name" value="${esc(trip ? trip.title : 'Trip')}" required></label>
      <label class="f">People, one per line: name, UPI ID (optional)<textarea id="g-mem">${esc(me.name)}${me.upi ? ', ' + esc(me.upi) : ''}\n</textarea></label>
      <button class="btn" type="submit">Create group</button>
    </form>
  </div></section>`;
  $('#gf').addEventListener('submit', e => {
    e.preventDefault();
    const members = $('#g-mem').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [name, vpa] = l.split(',').map(x => x.trim()); return { id: S.uid(), name, upi: vpa || '' }; });
    if (members.length < 2) { toast('Add at least two people'); return; }
    const g = { id: S.uid(), name: $('#g-name').value.trim(), tripId: trip?.id || null, members, expenses: [], settlements: [], created: Date.now() };
    S.saveGroup(g); go(`#/split/${g.id}`);
  });
}

function group(el, g, r) {
  const name = id => g.members.find(m => m.id === id)?.name || '?';
  const net = balances(g), plan = settleUp(net);
  const total = g.expenses.reduce((s, x) => s + x.amount, 0);
  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <p class="small mute"><a href="#/split">Split</a></p><h1>${esc(g.name)}</h1>
    <p>${inr(total)} spent · ${g.members.length} people · ${inr(total / Math.max(1, g.members.length))} each on average</p>
    <div class="row"><button class="ghost" id="share" type="button">Copy share link</button><button class="ghost" id="csv" type="button">Download CSV</button><button class="ghost" id="del" type="button">Delete group</button></div>
  </div></section>
  <section class="band"><div class="wrap grid g2">
    <div>
      <form class="card grid" id="xf"><h2>Add expense</h2>
        <div class="grid g3"><label class="f">What<input id="x-desc" placeholder="Safari gypsy" required></label>
        <label class="f">Amount ₹<input id="x-amt" type="number" min="1" step="0.01" inputmode="decimal" required></label>
        <label class="f">Paid by<select id="x-by">${g.members.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select></label>
        <label class="f">Category<select id="x-cat">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label>
        <label class="f">Date<input id="x-date" type="date" value="${esc(today())}"></label>
        <label class="f">Split<select id="x-mode"><option value="equal">Equally</option><option value="exact">Exact amounts</option></select></label></div>
        <fieldset style="border:0;padding:0"><legend class="small" style="font-weight:600">Between</legend>
          <div class="grid g3" id="x-among">${g.members.map(m => `<label class="row" style="gap:6px"><input type="checkbox" value="${esc(m.id)}" checked style="width:auto;min-height:auto"> ${esc(m.name)} <input class="x-ex" data-id="${esc(m.id)}" type="number" step="0.01" placeholder="₹" style="display:none;width:100px"></label>`).join('')}</div></fieldset>
        <button class="btn" type="submit">Add</button>
      </form>
      <h2 style="margin-top:22px">Expenses</h2>
      ${g.expenses.length ? `<div class="scroll"><table><thead><tr><th>What</th><th>Paid by</th><th class="num">Amount</th><th></th></tr></thead><tbody>${g.expenses.map(x => `<tr><td>${esc(x.desc)}<br><span class="small mute">${esc(x.cat)} · ${esc(x.date)} · ${x.mode === 'exact' ? 'exact split' : 'split ' + x.among.length + ' ways'}</span></td><td>${esc(name(x.paidBy))}</td><td class="num">${inr(x.amount)}</td><td><button class="ghost sm" data-rm="${esc(x.id)}" type="button">Remove</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mute">Nothing logged yet.</p>'}
    </div>
    <div>
      <div class="card"><h2>Balances</h2>${g.members.map(m => `<div class="bal"><span>${esc(m.name)}${m.upi ? `<br><span class="small mute">${esc(m.upi)}</span>` : ''}</span><span class="${net[m.id] >= 0 ? 'pos' : 'neg'}">${net[m.id] >= 0 ? 'gets ' : 'owes '}${inr(Math.abs(net[m.id]))}</span></div>`).join('')}</div>
      <div class="card" style="margin-top:14px"><h2>Settle up ${whyChip(['These are the fewest payments that clear every balance.', 'UPI links open GPay, PhonePe or Paytm on a phone with the amount filled in. Some apps limit person-to-person payments opened from a link; scanning the QR code is the reliable fallback.'])}</h2>
        ${plan.length ? plan.map((p, i) => { const to = g.members.find(m => m.id === p.to); return `<div class="settle"><span><b>${esc(name(p.from))}</b> pays <b>${esc(to.name)}</b><br><span class="small mute">${inr(p.amount)}</span></span><span class="row">${to.upi ? `<a class="btn" href="${esc(upi({ vpa: to.upi, name: to.name, amount: p.amount, note: g.name }))}">Pay by UPI</a><button class="ghost sm" data-qr="${i}" type="button">QR</button>` : '<span class="small mute">Add their UPI ID to pay here</span>'}<button class="ghost sm" data-paid="${i}" type="button">Mark paid</button></span></div>`; }).join('') : '<p class="mute">Everyone is square.</p>'}
      </div>
      <details class="card" style="margin-top:14px"><summary><b>People and UPI IDs</b></summary>
        <div class="grid" style="margin-top:10px">${g.members.map(m => `<div class="grid g2"><input class="m-name" data-id="${esc(m.id)}" value="${esc(m.name)}" aria-label="Name"><input class="m-upi" data-id="${esc(m.id)}" value="${esc(m.upi)}" placeholder="name@okaxis" aria-label="UPI ID"></div>`).join('')}
        <div class="row"><input id="m-new" placeholder="New person, upi@id"><button class="ghost" id="m-add" type="button">Add</button><button class="btn ind" id="m-save" type="button">Save</button></div></div>
      </details>
    </div>
  </div></section>
  <dialog id="qrd"><h3 id="qr-t"></h3><div class="qr" id="qr-box"></div><p class="small mute">Scan with any UPI app.</p><form method="dialog"><button class="btn">Close</button></form></dialog>`;

  const save = () => { S.saveGroup(g); group(el, g, r); };
  $('#x-mode').addEventListener('change', e => $$('.x-ex').forEach(i => i.style.display = e.target.value === 'exact' ? '' : 'none'));
  $('#xf').addEventListener('submit', e => {
    e.preventDefault();
    const amount = round2(+$('#x-amt').value);
    const among = $$('#x-among input[type=checkbox]').filter(c => c.checked).map(c => c.value);
    const mode = $('#x-mode').value;
    if (!among.length) { toast('Pick at least one person'); return; }
    const x = { id: S.uid(), desc: $('#x-desc').value.trim(), amount, paidBy: $('#x-by').value, among, mode, cat: $('#x-cat').value, date: $('#x-date').value };
    if (mode === 'exact') {
      x.shares = Object.fromEntries(among.map(id => [id, round2(+document.querySelector(`.x-ex[data-id="${id}"]`).value || 0)]));
      const sum = round2(Object.values(x.shares).reduce((s, v) => s + v, 0));
      if (Math.abs(sum - amount) > 0.5) { toast(`Exact amounts add up to ${inr(sum)}, not ${inr(amount)}`); return; }
    }
    g.expenses.unshift(x); save();
  });
  el.addEventListener('click', e => {
    const rm = e.target.closest('[data-rm]'); if (rm) { g.expenses = g.expenses.filter(x => x.id !== rm.dataset.rm); save(); return; }
    const pd = e.target.closest('[data-paid]'); if (pd) { const p = plan[+pd.dataset.paid]; g.settlements = [...(g.settlements || []), { ...p, date: today() }]; toast('Recorded'); save(); return; }
    const qr = e.target.closest('[data-qr]');
    if (qr) {
      const p = plan[+qr.dataset.qr], to = g.members.find(m => m.id === p.to);
      $('#qr-t').textContent = `${name(p.from)} pays ${to.name} ${inr(p.amount)}`;
      $('#qr-box').innerHTML = '';
      if (window.QRCode) new QRCode($('#qr-box'), { text: upi({ vpa: to.upi, name: to.name, amount: p.amount, note: g.name }), width: 220, height: 220 });
      else $('#qr-box').textContent = 'QR library did not load.';
      $('#qrd').showModal();
    }
  });
  $('#m-add').addEventListener('click', () => { const [n, v] = $('#m-new').value.split(',').map(x => x.trim()); if (!n) return; g.members.push({ id: S.uid(), name: n, upi: v || '' }); save(); });
  $('#m-save').addEventListener('click', () => { $$('.m-name').forEach(i => g.members.find(m => m.id === i.dataset.id).name = i.value.trim()); $$('.m-upi').forEach(i => g.members.find(m => m.id === i.dataset.id).upi = i.value.trim()); toast('Saved'); save(); });
  $('#share').addEventListener('click', () => copy(`${location.origin}${location.pathname}#/split/import?d=${enc(g)}`));
  $('#csv').addEventListener('click', () => download(`${g.name}.csv`, ['Date,What,Category,Paid by,Amount', ...g.expenses.map(x => [x.date, `"${x.desc.replace(/"/g, '""')}"`, x.cat, name(x.paidBy), x.amount].join(','))].join('\n'), 'text/csv'));
  $('#del').addEventListener('click', () => { if (confirm('Delete this group?')) { S.deleteGroup(g.id); go('#/split'); } });
}
