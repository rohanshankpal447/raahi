// Paste a booking confirmation (email, SMS, PDF text) and Raahi pulls out what matters:
// train number and PNR, flight number and booking reference, hotel, dates and times.
// Everything stays on this device.

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
const AIRLINES = ['6E', 'AI', 'UK', 'SG', 'QP', 'IX', 'I5', '9I', 'S5', 'G8', 'EK', 'QR', 'EY', 'SQ', 'TG', 'MH', 'UL', 'BA', 'LH', 'AF', 'KL', 'TK', 'FZ', 'WY', 'GF', 'SV', 'CX', 'NH', 'JL', 'VS', 'AA', 'UA', 'DL', 'QF', 'KU', 'J9', 'FD', 'AK', 'TR', '3K', 'VJ', 'H1', 'BG', 'U4', 'KB'];

// Every date in the text as YYYY-MM-DD, in order of appearance.
export function datesIn(text) {
  const out = [];
  const add = (i, y, m, d) => { y = +y < 100 ? 2000 + +y : +y; if (m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2020 && y <= 2100) out.push([i, `${y}-${pad(m)}-${pad(d)}`]); };
  for (const x of text.matchAll(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/g)) add(x.index, x[1], +x[2], +x[3]);
  for (const x of text.matchAll(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](20\d\d|\d\d)\b/g)) add(x.index, x[3], +x[2], +x[1]);
  for (const x of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})[,\s-]+(20\d\d)\b/g)) { const m = MON[x[2].toLowerCase().slice(0, x[2].toLowerCase().startsWith('sept') ? 4 : 3)]; if (m) add(x.index, x[3], m, +x[1]); }
  for (const x of text.matchAll(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d\d)\b/g)) { const m = MON[x[1].toLowerCase().slice(0, 3)]; if (m) add(x.index, x[3], m, +x[2]); }
  return [...new Map(out.sort((a, b) => a[0] - b[0]).map(([, d]) => [d, d])).keys()];
}

export function parseConfirmation(raw) {
  const text = String(raw || '').replace(/\r/g, '');
  const flat = text.replace(/\s+/g, ' ');
  const r = { kind: 'note', title: '', date: '', time: '', pnr: '', train: '', flight: '', ref: '', from: '', to: '', checkin: '', checkout: '' };
  const dates = datesIn(text);
  const times = [...flat.matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)].map(x => `${pad(x[1])}:${x[2]}`);

  const pnr10 = flat.match(/PNR(?:\s*(?:no|number)\.?)?[^0-9A-Za-z]{0,12}(\d{10})\b/i);
  const train = flat.match(/\b(?:train|trn)\b[^0-9]{0,24}(\d{5})\b/i) || (pnr10 && flat.match(/\b(\d{5})\s*[\/-]\s*[A-Z][A-Z .]{3,}/));
  const fl = [...flat.matchAll(/\b([A-Z0-9]{2})[\s-]?(\d{2,4})\b/g)].find(x => AIRLINES.includes(x[1]) && /[A-Z]/.test(x[1]));
  const ref = flat.match(/(?:PNR|booking (?:ref(?:erence)?|code|id)|confirmation (?:no\.?|number|code)|reservation (?:no\.?|number|code)|itinerary (?:no\.?|number))[^A-Za-z0-9]{0,12}([A-Z0-9][A-Z0-9-]{4,19})\b/i);
  const route = flat.match(/\bfrom\s*:?\s*([A-Za-z][A-Za-z .()]{1,40}?)\s+to\s*:?\s*([A-Za-z][A-Za-z .()]{1,40}?)(?=\s*(?:[,.|;]|$|on |date|dep|departure|\d))/i) || flat.match(/\b([A-Z][a-z]{2,20})\s+to\s+([A-Z][a-z]{2,20})\b/);
  const stay = text.split('\n').map(l => l.trim()).find(l => /\b(hotel|resort|haveli|homestay|hostel|villa|palace|inn|lodge|guest ?house|camp|retreat|zostel)\b/i.test(l) && l.length < 90 && !/check|booking|policy|cancel/i.test(l));
  const cin = flat.match(/check[\s-]?in[^0-9A-Za-z]{0,6}((?:[A-Za-z]{3,9},?\s+)?[^|]{6,24}?20\d\d)/i), cout = flat.match(/check[\s-]?out[^0-9A-Za-z]{0,6}((?:[A-Za-z]{3,9},?\s+)?[^|]{6,24}?20\d\d)/i);

  if (pnr10 || train) {
    Object.assign(r, { kind: 'train', pnr: pnr10?.[1] || '', train: train?.[1] || '', date: dates[0] || '', time: times[0] || '' });
    r.title = `Train ${r.train || ''}`.trim();
  } else if (fl) {
    Object.assign(r, { kind: 'flight', flight: `${fl[1]} ${fl[2]}`, ref: ref && !/^\d{10}$/.test(ref[1]) ? ref[1].toUpperCase() : '', date: dates[0] || '', time: times[0] || '' });
    r.title = `Flight ${r.flight}`;
  } else if (stay || cin) {
    const ci = cin ? datesIn(cin[1])[0] : '', co = cout ? datesIn(cout[1])[0] : '';
    Object.assign(r, { kind: 'stay', title: stay || 'Stay', checkin: ci || dates[0] || '', checkout: co || dates[1] || '', ref: ref ? ref[1] : '' });
    r.date = r.checkin;
  } else {
    Object.assign(r, { title: text.split('\n').map(l => l.trim()).find(Boolean)?.slice(0, 60) || 'Booking', date: dates[0] || '', time: times[0] || '', ref: ref ? ref[1] : '' });
  }
  if (route) { r.from = route[1].trim(); r.to = route[2].trim(); if (r.kind !== 'stay') r.title += ` · ${r.from} to ${r.to}`; }
  return r;
}
