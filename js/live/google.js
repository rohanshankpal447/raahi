// Google Places (New) through the Maps JavaScript API. Needs a browser key restricted to this site.
import { googleKey } from '../connectors.js';
import { parseGoogle } from './hours.js';

let loading = null;
function load() {
  const key = googleKey();
  if (!key) return Promise.reject(new Error('No Google key'));
  if (window.google?.maps?.importLibrary) return Promise.resolve();
  if (!loading) loading = new Promise((ok, fail) => {
    window.__raahiMaps = ok;
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&callback=__raahiMaps`;
    s.async = true; s.onerror = () => { loading = null; fail(new Error('Google Maps did not load: check the key and its allowed websites')); };
    document.head.append(s);
  });
  return loading;
}

const FIELDS = ['id', 'displayName', 'location', 'rating', 'userRatingCount', 'regularOpeningHours', 'googleMapsURI', 'types', 'priceLevel', 'editorialSummary', 'photos'];
const PRICE = { FREE: 0, INEXPENSIVE: 1, MODERATE: 2, EXPENSIVE: 3, VERY_EXPENSIVE: 4 };

export async function textSearch(query, center, max = 20) {
  await load();
  const { Place } = await google.maps.importLibrary('places');
  const req = { textQuery: query, fields: FIELDS, maxResultCount: max, language: 'en' };
  if (center) req.locationBias = { lat: center.lat, lng: center.lng };
  const { places } = await Place.searchByText(req);
  return (places || []).map(p => ({
    gid: p.id, name: p.displayName, lat: p.location?.lat(), lng: p.location?.lng(),
    rating: p.rating ?? null, reviews: p.userRatingCount ?? 0, url: p.googleMapsURI || '', types: p.types || [],
    price: PRICE[p.priceLevel] ?? null, summary: p.editorialSummary || '',
    hours: parseGoogle(p.regularOpeningHours?.periods), hoursText: p.regularOpeningHours?.weekdayDescriptions || [],
    photo: p.photos?.[0]?.getURI?.({ maxWidth: 480 }) || ''
  }));
}
