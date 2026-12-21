// Expense maths, kept free of browser APIs so it can be unit tested.
export const round2 = n => Math.round(n * 100) / 100;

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
