// Quick answers to common asks about a plan, with Raahi's own rules: instant, free, and there when the AI is not.
// Same shape as the AI's answer: { answer, remove: [ids], add: [{ id, date }], pace: 'keep' | 'light' | 'medium' | 'intense', rules: true }.

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const STOPW = new Set(['the', 'a', 'an', 'and', 'of', 'in', 'at', 'to', 'please', 'day', 'visit', 'trip', 'place', 'from', 'on', 'it', 'this', 'that']);
const words = s => norm(s).split(' ').filter(w => w.length > 2 && !STOPW.has(w));
const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const hrs = m => { const h = Math.round(m / 30) / 2; return `${h % 1 ? h.toFixed(1) : h} h`; };

// The place a phrase names, among a list: every word of the phrase must appear in the name, or the name's main word in the phrase.
function findPlace(phrase, list) {
  const w = words(phrase); if (!w.length) return null;
  let best = null, bestN = 0;
  for (const p of list) {
    const n = norm(p.name), nw = words(p.name);
    const hits = w.filter(x => n.includes(x)).length;
    const all = hits === w.length || (nw[0] && w.includes(nw[0]));
    if (all && hits > bestN) { best = p; bestN = hits; }
  }
  return best;
}

const CLIMB = /\b(fort|garh|trek|hike|climb|stepwell|baori|bawdi|kund|hill|peak|summit|tower|stairs|steps|cave|waterfall|falls)\b/i;

export function askRules(q, { days, options = [], pace = 'medium', townName = x => x, fmtDay = x => x }) {
  const t = norm(q);
  const inPlan = days.flatMap(d => d.items.filter(x => x.place).map(x => ({ ...x.place, date: d.date, s: x.s })));
  const dayLabel = d => `Day ${days.indexOf(d) + 1} (${fmtDay(d.date)})`;
  const out = { answer: '', remove: [], add: [], pace: 'keep', rules: true };

  // Remove: "skip Taragarh", "remove the stepwell walk", "no Garh Palace".
  const rm = t.match(/\b(?:skip|remove|drop|cut|delete|no more|without|dont want|don t want|not interested in)\s+(.+)/);
  if (rm) {
    const p = findPlace(rm[1], inPlan);
    if (p) return { ...out, answer: `${p.name} comes out of ${dayLabel(days.find(d => d.date === p.date))}, and the day closes the gap.`, remove: [p.id] };
  }
  // Add: "add Sukh Mahal", "can we see Dabhai Kund", "include the lake".
  const ad = t.match(/\b(?:add|include|squeeze in|fit in|can we see|can we visit|want to see|want to visit|also see|also visit)\s+(.+)/);
  if (ad) {
    // Already on the plan (a place can sit in two towns' lists): say where, change nothing.
    const hit = findPlace(ad[1], inPlan);
    if (hit) return { ...out, answer: `${hit.name} is already on ${dayLabel(days.find(d => d.date === hit.date))} at ${hm(hit.s)}.` };
    const p = findPlace(ad[1], options);
    if (p) {
      const d = days.find(x => x.to === p.town && !x.rest) || days.find(x => x.to === p.town) || days.find(x => x.from === p.town) || days[0];
      return { ...out, answer: `${p.name} goes on ${dayLabel(d)}, in ${townName(d.to)}. The day is rebuilt around it.`, add: [{ id: p.id, date: d.date }] };
    }
  }
  // Parents, knees, kids in prams: fewer climbs and a gentler pace.
  if (/\b(parents|elderly|old|older|senior|knee|knees|wheelchair|pram|stroller|cant climb|can t climb|cannot climb|not climb|no climbing|stairs|mobility|walk much|walking)\b/.test(t)) {
    const hard = inPlan.filter(p => CLIMB.test(p.name) || /adventure/.test(p.cat || ''));
    const list = hard.slice(0, 4);
    return { ...out, answer: list.length ? `${list.map(p => p.name).join(', ')} ${list.length > 1 ? 'involve' : 'involves'} steep steps or a climb. I would take ${list.length > 1 ? 'them' : 'it'} out and slow the pace; forts usually have a lower courtyard you can still enjoy by car.` : 'Nothing on the plan needs a real climb. A lighter pace keeps the days easy.',
      remove: list.map(p => p.id), pace: pace === 'light' ? 'keep' : 'light' };
  }
  // Too packed? Look at each day's hours of sights and its first start.
  if (/\b(packed|too much|too full|full|busy|tiring|tired|exhaust\w*|rushed|hectic|overloaded|relax\w*|slow\w*|lighter|chill|easy|easier)\b/.test(t)) {
    const heavy = days.filter(d => !d.rest && ((d.used || 0) > 390 || ((d.used || 0) > 300 && d.items.some(x => x.place && x.s < 7 * 60))));
    const wantSlow = /\b(relax\w*|slow\w*|lighter|chill|easy|easier)\b/.test(t);
    if (!heavy.length && !wantSlow) return { ...out, answer: `No day is too packed: the fullest is ${(() => { const d = days.slice().sort((a, b) => (b.used || 0) - (a.used || 0))[0]; return d ? `${dayLabel(d)} with about ${hrs(d.used || 0)} of sights` : 'light'; })()}, and every day has a long lunch.` };
    return { ...out, answer: heavy.length ? `${heavy.map(d => `${dayLabel(d)} has about ${hrs(d.used || 0)} of sights${d.items.some(x => x.place && x.s < 7 * 60) ? ' and an early start' : ''}`).join('; ')}. A lighter pace keeps the must-sees and drops the extras.` : 'A lighter pace keeps the must-sees, drops the extras and gives you longer lunches.',
      pace: pace === 'light' ? 'keep' : 'light' };
  }
  // More in each day.
  if (/\b(see more|more places|fit more|pack more|more sights|faster|intense|bored|free time|empty)\b/.test(t)) {
    return { ...out, answer: 'A fuller pace adds the good places that did not fit, about two more hours of sights a day.', pace: pace === 'intense' ? 'keep' : 'intense' };
  }
  return null;
}
