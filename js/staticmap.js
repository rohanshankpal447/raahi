// A small map as plain HTML: map tiles placed side by side, with the route and numbered stops drawn on top.
// No map library, so it prints into the PDF and costs a handful of tile requests.
// points: [{ lat, lng, n (label), home }] in visiting order.
const TILE = 256;
const TILES = (z, x, y) => `https://${'abc'[(x + y) % 3]}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`;
const px = (lat, lng, z) => {
  const s = TILE * 2 ** z, r = Math.PI / 180;
  return [(lng + 180) / 360 * s, (1 - Math.log(Math.tan(lat * r) + 1 / Math.cos(lat * r)) / Math.PI) / 2 * s];
};

export function staticMap(points, { w = 240, h = 160, pad = 22, maxZoom = 15, line = true, title = 'Map' } = {}) {
  const pts = points.filter(p => p && Number.isFinite(+p.lat) && Number.isFinite(+p.lng));
  if (!pts.length) return '';
  // The closest zoom at which every point fits inside the box, with room for the pins.
  let z = maxZoom;
  for (; z > 2; z--) {
    const xy = pts.map(p => px(+p.lat, +p.lng, z));
    const xs = xy.map(a => a[0]), ys = xy.map(a => a[1]);
    if (Math.max(...xs) - Math.min(...xs) <= w - pad * 2 && Math.max(...ys) - Math.min(...ys) <= h - pad * 2) break;
  }
  if (pts.length === 1) z = Math.min(z, 12);
  const xy = pts.map(p => px(+p.lat, +p.lng, z));
  const cx = (Math.max(...xy.map(a => a[0])) + Math.min(...xy.map(a => a[0]))) / 2, cy = (Math.max(...xy.map(a => a[1])) + Math.min(...xy.map(a => a[1]))) / 2;
  const x0 = cx - w / 2, y0 = cy - h / 2, n = 2 ** z;
  const tiles = [];
  for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + w) / TILE); tx++) {
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + h) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      tiles.push(`<img src="${TILES(z, wx, ty)}" alt="" style="left:calc(50% + ${Math.round(tx * TILE - x0 - w / 2)}px);top:calc(50% + ${Math.round(ty * TILE - y0 - h / 2)}px)" loading="eager" decoding="async">`);
    }
  }
  const loc = xy.map(([x, y]) => [Math.round(x - x0), Math.round(y - y0)]);
  const path = line && loc.length > 1 ? `<polyline points="${loc.map(a => a.join(',')).join(' ')}" fill="none" stroke="#141a3a" stroke-width="2.5" stroke-dasharray="6 4" stroke-linecap="round" opacity=".75"/>` : '';
  const pins = pts.map((p, i) => {
    const [x, y] = loc[i];
    return p.home ? `<g><circle cx="${x}" cy="${y}" r="8" fill="#fff" stroke="#141a3a" stroke-width="2"/><path d="M${x - 4} ${y + 1}l4-4 4 4M${x - 2.6} ${y}v3.4h5.2V${y}" fill="none" stroke="#141a3a" stroke-width="1.5"/></g>`
      : `<g><circle cx="${x}" cy="${y}" r="9" fill="#3355ff" stroke="#fff" stroke-width="2"/><text x="${x}" y="${y + 3.6}" text-anchor="middle" font-size="10" font-weight="700" fill="#ffffff" font-family="sans-serif">${String(p.n ?? i + 1).slice(0, 2)}</text></g>`;
  }).join('');
  // Placed from the centre, so a narrower box (a phone) crops both sides evenly.
  return `<figure class="smap" style="width:${w}px;height:${h}px" role="img" aria-label="${String(title).replace(/"/g, '&quot;')}">${tiles.join('')}<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="left:calc(50% - ${w / 2}px);top:calc(50% - ${h / 2}px)">${path}${pins}</svg><figcaption>© OpenStreetMap, © CARTO</figcaption></figure>`;
}
