// A trip as one tall picture (1080 by 1920, the size of a phone story): its photo, title, dates,
// route and numbers, drawn on a canvas. Shared through the phone's share sheet, or downloaded.
import { fmtDay } from './ui.js';

const W = 1080, H = 1920, GOLD = '#d9b97f', PALE = '#f1dcae', NIGHT = '#0b1026';

// Wikimedia sends the header that lets a page draw its photos onto a canvas; others may not, so a photo is optional.
function photo(src) {
  return new Promise(res => {
    if (!src) return res(null);
    const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer';
    const t = setTimeout(() => res(null), 8000);
    im.onload = () => { clearTimeout(t); res(im); }; im.onerror = () => { clearTimeout(t); res(null); };
    im.src = /wikimedia\.org/.test(src) && /\/\d+px-/.test(src) ? src.replace(/\/\d+px-/, '/1280px-') : src;
  });
}

function cover(ctx, im, x, y, w, h) {
  const r = Math.max(w / im.width, h / im.height), iw = im.width * r, ih = im.height * r;
  ctx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function lines(ctx, text, max) {
  const out = []; let cur = '';
  String(text).split(/\s+/).forEach(w => { const t = cur ? `${cur} ${w}` : w; if (ctx.measureText(t).width > max && cur) { out.push(cur); cur = w; } else cur = t; });
  if (cur) out.push(cur);
  return out;
}

export async function storyCard(trip, pack, plan) {
  const serif = '"Instrument Serif", "Iowan Old Style", Georgia, serif', sans = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  try { await document.fonts.load(`120px "Instrument Serif"`); } catch { /* the fallback serif is fine */ }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, W, H);
  const im = await photo(trip.cover);
  if (im) { cover(ctx, im, 0, 0, W, H * 0.78); }
  else { const g = ctx.createRadialGradient(W * 0.2, H * 0.12, 40, W * 0.4, H * 0.4, H * 0.8); g.addColorStop(0, '#24357f'); g.addColorStop(1, NIGHT); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  // Night falls from the middle down, so the words sit on dark.
  const sh = ctx.createLinearGradient(0, H * 0.28, 0, H * 0.8);
  sh.addColorStop(0, 'rgba(11,16,38,0)'); sh.addColorStop(1, 'rgba(11,16,38,1)');
  ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H);
  const top = ctx.createLinearGradient(0, 0, 0, 260); top.addColorStop(0, 'rgba(11,16,38,.55)'); top.addColorStop(1, 'rgba(11,16,38,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, 260);

  // The wordmark, small, top left.
  ctx.fillStyle = '#fff'; ctx.font = `64px ${serif}`; ctx.textBaseline = 'alphabetic';
  ctx.fillText('Raahi', 80, 140);
  const mw = ctx.measureText('Raahi').width;
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(80 + mw + 14, 128, 7, 0, Math.PI * 2); ctx.fill();

  // Title, set large; the dates under a gold hairline.
  const towns = [...new Set(plan.days.map(d => d.to))].map(id => pack.towns.find(t => t.id === id)?.name || id);
  const places = plan.days.flatMap(d => d.items.filter(x => x.kind === 'place' && x.place && x.place.kind !== 'meal')).length;
  const roadKm = plan.days.flatMap(d => d.items).filter(x => x.kind === 'travel').reduce((s, x) => s + (+(String(x.title).match(/\((\d[\d,]*) km/) || [])[1]?.replace(/,/g, '') || 0), 0);
  let size = 150; ctx.font = `${size}px ${serif}`;
  let tl = lines(ctx, trip.title, W - 160);
  while (tl.length > 3 && size > 96) { size -= 12; ctx.font = `${size}px ${serif}`; tl = lines(ctx, trip.title, W - 160); }
  let y = 1240 - (tl.length - 1) * size * 0.98;
  ctx.fillStyle = '#fff';
  tl.slice(0, 4).forEach(l => { ctx.fillText(l, 80, y); y += size * 0.98; });
  y -= size * 0.98;
  const hl = ctx.createLinearGradient(80, 0, 480, 0); hl.addColorStop(0, GOLD); hl.addColorStop(0.5, PALE); hl.addColorStop(1, 'rgba(217,185,127,0)');
  ctx.fillStyle = hl; ctx.fillRect(80, y + 44, 400, 2);
  ctx.fillStyle = 'rgba(255,255,255,.86)'; ctx.font = `500 40px ${sans}`;
  ctx.fillText(`${fmtDay(trip.start.date)} to ${fmtDay(trip.end.date)}`, 80, y + 116);

  // The route: one dot a town on a gold line, names under them.
  const ry = y + 230, shown = towns.slice(0, 5), gap = shown.length > 1 ? (W - 160 - 40) / (shown.length - 1) : 0;
  if (shown.length > 1) { ctx.strokeStyle = 'rgba(217,185,127,.75)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(100, ry); ctx.lineTo(100 + gap * (shown.length - 1), ry); ctx.stroke(); }
  shown.forEach((t, i) => {
    const x = 100 + gap * i;
    ctx.fillStyle = NIGHT; ctx.beginPath(); ctx.arc(x, ry, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = GOLD; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `600 30px ${sans}`;
    ctx.textAlign = shown.length === 1 ? 'left' : i === 0 ? 'left' : i === shown.length - 1 ? 'right' : 'center';
    const name = t.length > 14 && shown.length > 3 ? `${t.slice(0, 13)}.` : t;
    ctx.fillText(name, shown.length === 1 ? x - 13 : i === 0 ? x - 13 : i === shown.length - 1 ? x + 13 : x, ry + 62);
  });
  ctx.textAlign = 'left';

  // The trip in numbers.
  const stats = [[plan.days.length, plan.days.length === 1 ? 'day' : 'days'], [places, places === 1 ? 'place' : 'places'], ...(roadKm ? [[roadKm.toLocaleString('en-IN'), 'km by road']] : [[towns.length, towns.length === 1 ? 'town' : 'towns']])];
  let sx = 80; const sy = ry + 230;
  stats.forEach(([v, l]) => {
    ctx.fillStyle = PALE; ctx.font = `110px ${serif}`; ctx.fillText(String(v), sx, sy);
    const vw = ctx.measureText(String(v)).width;
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = `500 30px ${sans}`; ctx.fillText(l, sx, sy + 48);
    sx += Math.max(vw, ctx.measureText(l).width) + 90;
  });

  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `500 28px ${sans}`;
  ctx.fillText(`Planned on Raahi, ${location.host || 'raahi'}`, 80, H - 80);
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', 0.9));
}

// Share the picture where the phone can, else save it.
export async function shareStory(trip, pack, plan) {
  const blob = await storyCard(trip, pack, plan);
  if (!blob) throw new Error('Could not draw the picture');
  const name = `${String(trip.title).replace(/[^A-Za-z0-9 ]+/g, '').trim().replace(/\s+/g, '-') || 'trip'}-story.jpg`;
  const file = new File([blob], name, { type: 'image/jpeg' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: trip.title }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'saved';
}
