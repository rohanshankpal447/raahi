// Wikipedia: short description and a photo for places that have an article (up to 20 per call).
export async function summaries(titles) {
  const list = [...new Set(titles.filter(Boolean))].slice(0, 20);
  if (!list.length) return {};
  const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts|pageimages&exintro=1&explaintext=1&exsentences=2&exlimit=20&piprop=thumbnail&pithumbsize=480&redirects=1&format=json&origin=*&titles=${encodeURIComponent(list.join('|'))}`;
  const j = await (await fetch(url)).json();
  const map = {};
  const back = {};
  (j.query?.normalized || []).forEach(n => back[n.to] = n.from);
  (j.query?.redirects || []).forEach(n => back[n.to] = back[n.from] || n.from);
  Object.values(j.query?.pages || {}).forEach(p => {
    if (p.missing !== undefined) return;
    const v = { extract: p.extract || '', photo: p.thumbnail?.source || '', url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}` };
    map[p.title] = v; if (back[p.title]) map[back[p.title]] = v;
  });
  return map;
}

// Wikipedia articles near a point (radius up to 10 km), with short description, size and photo.
const API = 'https://en.wikipedia.org/w/api.php';
const getJ = async u => { const r = await fetch(u, { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined }); if (!r.ok) throw new Error('Wikipedia ' + r.status); return r.json(); };
export async function nearby(lat, lng, radius = 10000, limit = 200) {
  const gs = await getJ(`${API}?action=query&list=geosearch&gscoord=${lat}|${lng}&gsradius=${Math.min(10000, Math.round(radius))}&gslimit=${limit}&format=json&formatversion=2&origin=*`);
  const list = gs.query?.geosearch || [];
  const batches = [];
  for (let i = 0; i < list.length; i += 50) batches.push(list.slice(i, i + 50));
  const pages = (await Promise.all(batches.map(b => getJ(`${API}?action=query&prop=pageimages|description|info&piprop=thumbnail&pithumbsize=480&pilimit=50&format=json&formatversion=2&origin=*&titles=${encodeURIComponent(b.map(x => x.title).join('|'))}`)
    .then(j => j.query?.pages || []).catch(() => [])))).flat();
  const at = Object.fromEntries(list.map(x => [x.title, x]));
  return pages.filter(p => at[p.title]).map(p => ({ title: p.title, desc: p.description || '', length: p.length || 0, photo: p.thumbnail?.source || '', lat: at[p.title].lat, lng: at[p.title].lon, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}` }));
}
