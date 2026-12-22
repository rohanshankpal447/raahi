// Getting around a city by public transport: the network map (from Wikidata and Wikimedia Commons),
// the official site, and hours, fares and cards from the trip brief. Shown only for cities where the
// brief says public transport is worth it; in small towns autos, cabs and walking are the way.
import { esc } from '../ui.js';
import { icon } from '../icons.js';

const cache = new Map();
const wd = async q => { const r = await fetch(`https://www.wikidata.org/w/api.php?${q}&format=json&origin=*`); if (!r.ok) throw new Error('wikidata'); return r.json(); };
const val = (j, p) => j?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value;

// { map, mapPage, site } for a network such as "Delhi Metro" or "BTS Skytrain". Empty when unknown.
export function networkInfo(system) {
  if (!system) return Promise.resolve({});
  if (!cache.has(system)) cache.set(system, (async () => {
    const s = await wd(`action=wbsearchentities&search=${encodeURIComponent(system)}&language=en&limit=1&type=item`);
    const id = s.search?.[0]?.id; if (!id) return {};
    const c = await wd(`action=wbgetclaims&entity=${id}`);
    const file = val(c, 'P15') || val(c, 'P242');
    const site = val(c, 'P856') || '';
    return file ? { map: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=900`, mapPage: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file)}`, site } : { site };
  })().catch(() => ({})));
  return cache.get(system);
}

// The transit card for one city. info: networkInfo(); town: { lat, lng } for the Google transit layer.
export function transitCard(t, info = {}, town = null) {
  const gmap = town ? `https://www.google.com/maps/@${(+town.lat).toFixed(4)},${(+town.lng).toFixed(4)},13z/data=!5m1!1e2` : '';
  return `<div class="card transitc"><h3>${icon('bus')}${esc(t.city)}${t.system ? `: ${esc(t.system)}` : ''}</h3>
    ${info.map ? `<a class="tmap" href="${esc(info.mapPage)}" target="_blank" rel="noopener" title="Open the full network map"><img src="${esc(info.map)}" alt="${esc(t.system || t.city)} network map" loading="lazy"></a>` : ''}
    <ul class="clean small">${[['Hours', t.hours], ['Fares', t.fares], ['Card or app', t.card]].filter(([, v]) => v).map(([k, v]) => `<li><b>${k}:</b> ${esc(v)}</li>`).join('')}</ul>
    ${t.tips ? `<p class="small">${esc(t.tips)}</p>` : ''}
    <p class="row small">${gmap ? `<a class="ghost sm" href="${esc(gmap)}" target="_blank" rel="noopener">Transit map on Google Maps</a>` : ''}${info.site ? `<a class="ghost sm" href="${esc(info.site)}" target="_blank" rel="noopener">Official site</a>` : ''}${info.mapPage ? `<a class="ghost sm" href="${esc(info.mapPage)}" target="_blank" rel="noopener">Full map</a>` : ''}</p>
  </div>`;
}

// Cards for every city in the brief that has public transport worth using; fills in maps as they arrive.
export async function fillTransit(box, brief, towns) {
  const list = (brief?.transit || []).filter(t => t.has);
  if (!box) return;
  if (!list.length) { box.innerHTML = brief ? '<p class="small mute">No metro or city buses worth planning around in these towns: autos, cabs and walking are the way. Each ride on the map has a Bus or metro link anyway.</p>' : ''; return; }
  const townOf = t => towns.find(x => x.name.toLowerCase().includes(t.city.toLowerCase().split(' ')[0])) || null;
  box.innerHTML = `<div class="grid g2">${list.map(t => transitCard(t, {}, townOf(t))).join('')}</div>`;
  const infos = await Promise.all(list.map(t => networkInfo(t.system)));
  box.innerHTML = `<div class="grid g2">${list.map((t, i) => transitCard(t, infos[i], townOf(t))).join('')}</div><p class="small mute">Network maps from Wikimedia Commons; hours and fares written by an AI travel agent, so check the official site.</p>`;
}
