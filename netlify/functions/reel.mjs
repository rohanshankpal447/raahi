// Reads the public preview of one Instagram reel or post (title and caption, as shown in link
// previews), so Raahi can find the places in it. Only instagram.com reel, post and tv links.
// Instagram often hides previews from servers; the app then asks the traveller to paste the caption.
const OK = /^https:\/\/(www\.)?instagram\.com\/(reel|reels|p|tv)\/[A-Za-z0-9_-]{5,40}\/?/;
const meta = (html, prop) => {
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'));
  return m ? m[1].replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&#064;/g, '@').replace(/&#x([0-9a-f]+);/gi, (x, h) => String.fromCodePoint(parseInt(h, 16))) : '';
};
export default async (req) => {
  const u = new URL(req.url).searchParams.get('u') || '';
  const m = u.match(OK);
  if (!m) return json(400, { error: 'Not an Instagram reel or post link' });
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(m[0], { signal: ctl.signal, redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (compatible; RaahiLinkPreview/1.0; +https://raahi-sai7.netlify.app)', 'Accept-Language': 'en' } });
    clearTimeout(t);
    const html = (await r.text()).slice(0, 400000);
    const out = { title: meta(html, 'og:title'), text: meta(html, 'og:description') || meta(html, 'description'), image: meta(html, 'og:image') };
    if (!out.title && !out.text) return json(200, { hidden: true });
    return json(200, out);
  } catch { return json(200, { hidden: true }); }
};
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=86400' } });
export const config = { path: '/api/reel' };
