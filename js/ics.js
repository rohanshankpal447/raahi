// Calendar file (.ics) for a trip: one event per stop with a time, in the destination's local time.
// Works with Google Calendar, Apple Calendar and Outlook. No account or key needed.
const pad = n => String(n).padStart(2, '0');
const esc = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const stamp = (date, min) => `${date.replace(/-/g, '')}T${pad(Math.floor(min / 60) % 24)}${pad(min % 60)}00`;
// Lines longer than 75 bytes are folded with a leading space, as the format requires.
function fold(line) {
  const out = []; let cur = '';
  for (const ch of line) {
    if (new TextEncoder().encode(cur + ch).length > 74) { out.push(cur); cur = ' ' + ch; } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n');
}

// days: [{ date, stops: [{ name, at (minutes), end?, kind, lat, lng, note?, mine? (the traveller's own note) }] }]
export function tripIcs(title, days, now = new Date()) {
  const dt = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Raahi//Trip planner//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(title)}`];
  let n = 0;
  for (const d of days) {
    if (!d.date) continue;
    const stops = d.stops.filter(s => s.at != null && s.kind !== 'stay');
    stops.forEach((s, i) => {
      const next = stops[i + 1];
      const dur = s.end != null && s.end > s.at ? s.end - s.at : s.kind === 'meal' || s.eat ? 60 : Math.max(30, Math.min(120, next ? next.at - s.at - 10 : 60));
      const loc = s.lat != null ? `${(+s.lat).toFixed(5)},${(+s.lng).toFixed(5)}` : '';
      lines.push('BEGIN:VEVENT', `UID:raahi-${d.date}-${i}-${++n}@raahi`, `DTSTAMP:${dt}`,
        `DTSTART:${stamp(d.date, s.at)}`, `DTEND:${stamp(d.date, Math.min(s.at + dur, 23 * 60 + 59))}`,
        `SUMMARY:${esc(s.name)}`);
      if (loc) lines.push(`LOCATION:${esc(s.name)}`, `GEO:${loc.replace(',', ';')}`,
        `DESCRIPTION:${esc(`${s.mine ? s.mine + '\n' : ''}${s.note ? s.note + '\n' : ''}Map: https://www.google.com/maps/search/?api=1&query=${loc}&hl=en`)}`);
      lines.push('END:VEVENT');
    });
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
