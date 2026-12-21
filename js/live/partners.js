// Partner APIs that need the user's own key. Calls go through this site's Netlify Function,
// which only forwards to the listed partner hosts and never stores the key.
import { cfg } from '../connectors.js';

const PROXY = '/.netlify/functions/proxy';

async function viaProxy(provider, url, { method = 'GET', body } = {}) {
  const key = cfg().keys[provider];
  if (!key) throw new Error('Add your key in Settings');
  const r = await fetch(`${PROXY}?provider=${provider}&u=${encodeURIComponent(url)}`, { method: body ? 'POST' : method, headers: { 'x-raahi-key': key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 404) throw new Error('The partner proxy runs only on the live site');
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || `HTTP ${r.status}`);
  return j;
}

// Travelpayouts (Aviasales data): cheapest fares seen in the last days, per date.
export async function cheapFares(from, to, dep, ret) {
  const qs = new URLSearchParams({ origin: from, destination: to, departure_at: dep, currency: cfg().currency.toLowerCase(), sorting: 'price', limit: '12', one_way: ret ? 'false' : 'true', unique: 'false' });
  if (ret) qs.set('return_at', ret);
  const j = await viaProxy('travelpayouts', `https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${qs}`);
  const marker = cfg().ids.travelpayouts || '';
  return (j.data || []).map(f => ({
    price: f.price, airline: f.airline, flight: `${f.airline}${f.flight_number || ''}`, dep: f.departure_at, ret: f.return_at, stops: f.transfers ?? 0,
    mins: f.duration_to || f.duration || 0, url: f.link ? `https://www.aviasales.com${f.link}${marker ? (f.link.includes('?') ? '&' : '?') + 'marker=' + encodeURIComponent(marker) : ''}` : ''
  }));
}

// Viator Partner API: free-text product search.
export async function viatorSearch(text) {
  const j = await viaProxy('viator', 'https://api.viator.com/partner/search/freetext', { body: { searchTerm: text, currency: cfg().currency, searchTypes: [{ searchType: 'PRODUCTS', pagination: { start: 1, count: 9 } }] } });
  const cur = cfg().currency;
  return (j.products?.results || []).map(p => ({
    title: p.title, url: p.productUrl || `https://www.viator.com/searchResults/all?text=${encodeURIComponent(p.title)}`,
    photo: p.images?.[0]?.variants?.find(v => v.width >= 360)?.url || p.images?.[0]?.variants?.[0]?.url || '',
    rating: p.reviews?.combinedAverageRating || 0, reviews: p.reviews?.totalReviews || 0,
    price: p.pricing?.summary?.fromPrice ? `${cur} ${Math.round(p.pricing.summary.fromPrice).toLocaleString('en-IN')}` : '',
    duration: p.duration?.fixedDurationInMinutes ? `${Math.round(p.duration.fixedDurationInMinutes / 60 * 10) / 10} h` : ''
  }));
}
