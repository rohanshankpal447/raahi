// Turn opening-hours text into the planner's shape: { open, close } or { sessions }, plus closed weekdays.
const DAYS = { su: 0, mo: 1, tu: 2, we: 3, th: 4, fr: 5, sa: 6 };
const DAYNAMES = [['sun', 0], ['mon', 1], ['tue', 2], ['wed', 3], ['thu', 4], ['fri', 5], ['sat', 6]];
const pad = n => String(n).padStart(2, '0');

function to24(h, m, ap) {
  h = +h; m = +(m || 0);
  if (ap) { ap = ap.toLowerCase(); if (ap.startsWith('p') && h < 12) h += 12; if (ap.startsWith('a') && h === 12) h = 0; }
  return `${pad(h)}:${pad(m)}`;
}

function expandDays(spec) {
  const out = new Set();
  spec.split(',').forEach(part => {
    const [a, b] = part.trim().toLowerCase().split('-');
    if (!(a in DAYS)) return;
    if (!b) { out.add(DAYS[a]); return; }
    for (let d = DAYS[a]; ; d = (d + 1) % 7) { out.add(d); if (d === DAYS[b] || out.size > 7) break; }
  });
  return out;
}

// OpenStreetMap opening_hours, common simple forms: "Mo-Su 09:00-17:00", "Tu-Su 10:00-13:00,14:00-17:00; Mo off", "24/7".
export function parseOsm(oh) {
  if (!oh) return null;
  const s = oh.trim();
  if (s === '24/7') return { open: '00:00', close: '23:59', closed: [] };
  const openDays = new Set(); let sessions = null;
  for (const rule of s.split(';')) {
    const m = rule.trim().match(/^((?:[A-Z][a-z](?:-[A-Z][a-z])?,?)+)?\s*(.*)$/);
    if (!m) continue;
    const days = m[1] ? expandDays(m[1]) : new Set([0, 1, 2, 3, 4, 5, 6]);
    const times = m[2].trim();
    if (/^off|closed/i.test(times)) { days.forEach(d => openDays.delete(d)); continue; }
    const spans = [...times.matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)].map(x => [`${pad(x[1])}:${x[2]}`, `${pad(x[3])}:${x[4]}`]);
    if (!spans.length) continue;
    days.forEach(d => openDays.add(d));
    if (!sessions) sessions = spans;
  }
  if (!sessions) return null;
  const closed = [0, 1, 2, 3, 4, 5, 6].filter(d => !openDays.has(d));
  return sessions.length > 1 ? { sessions, closed } : { open: sessions[0][0], close: sessions[0][1], closed };
}

// Free text such as "Daily 9AM-5PM, closed Mondays" or "10:00-13:00 and 15:00-18:00".
export function parseText(txt) {
  if (!txt) return null;
  const t = txt.replace(/\u00a0/g, ' ');
  const re = /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*(?:-|to|until)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/gi;
  const spans = [...t.matchAll(re)].map(x => {
    let close = to24(x[4], x[5], x[6]);
    const open = to24(x[1], x[2], x[3] || (!x[6] ? '' : (+x[1] > +x[4] ? 'am' : x[6])));
    if (!x[6] && !x[3] && +x[4] < +x[1] && +x[4] < 12) close = to24(+x[4] + 12, x[5]);
    return [open, close];
  }).filter(([a, b]) => a < b);
  if (!spans.length) return null;
  const closed = [];
  const lower = t.toLowerCase();
  DAYNAMES.forEach(([n, i]) => { if (new RegExp(`closed[^.;]*\\b${n}`).test(lower)) closed.push(i); });
  return spans.length > 1 ? { sessions: spans.slice(0, 2), closed } : { open: spans[0][0], close: spans[0][1], closed };
}

// Google Places regularOpeningHours.periods: [{ open: { day, hour, minute }, close: {...} }]
export function parseGoogle(periods) {
  if (!periods?.length) return null;
  if (periods.length === 1 && !periods[0].close) return { open: '00:00', close: '23:59', closed: [] };
  const byDay = {};
  periods.forEach(p => { if (!p.open || !p.close) return; (byDay[p.open.day] ||= []).push([`${pad(p.open.hour)}:${pad(p.open.minute || 0)}`, `${pad(p.close.hour)}:${pad(p.close.minute || 0)}`]); });
  const days = Object.keys(byDay).map(Number);
  if (!days.length) return null;
  const closed = [0, 1, 2, 3, 4, 5, 6].filter(d => !days.includes(d));
  const counts = {};
  days.forEach(d => { const k = JSON.stringify(byDay[d].sort()); counts[k] = (counts[k] || 0) + 1; });
  const spans = JSON.parse(Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]).map(([a, b]) => [a, b === '00:00' ? '23:59' : b]);
  return spans.length > 1 ? { sessions: spans.slice(0, 2), closed } : { open: spans[0][0], close: spans[0][1], closed };
}
