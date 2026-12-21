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
