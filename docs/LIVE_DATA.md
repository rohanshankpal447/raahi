# Live data

Raahi keeps no destination data in the repo. When someone searches a place, `js/live/build.js` assembles it from these sources and caches it in the browser for 14 days (`raahi.cache`). Public map servers are sometimes busy, so every source is optional: a town builds from whatever answers, and a partial result is cached for one day instead.

| Source | Used for | Key | File |
|---|---|---|---|
| Photon, then Open-Meteo place search; Nominatim only on submit | Place search and coordinates | None | `js/live/geo.js` |
| Wikipedia nearby articles | The reliable base list of sights, with coordinates, photos and how well documented each is | None | `js/live/wiki.js` |
| Wikidata | Airports with IATA codes and Indian railway station codes | None | `js/live/wikidata.js` |
| OpenStreetMap Overpass (four public servers) | Extra sights, opening hours, stays; optional, with a 20 second budget | None | `js/live/osm.js` |
| Wikivoyage | Places travellers recommend, food picks, hours and prices in text | None | `js/live/wikivoyage.js` |
| Wikipedia summaries | Two-line descriptions and photos for guide picks | None | `js/live/wiki.js` |
| Google Places (New), Maps JavaScript API | Ratings, review counts, hours, photos, hidden gems | User or site key | `js/live/google.js` |
| Claude | Durations, best times, tips, on request | User key | `js/live/ai.js` |
| Trip chat AI (Groq, Gemini, Pollinations or Netlify AI Gateway) | Reads the travel agent chat into a trip | Site env vars, see README section 8 | `js/live/chat.js`, `netlify/functions/chat.mjs` |
| Travelpayouts (Aviasales data) | Recent flight fares | User token, via relay | `js/live/partners.js` |
| Viator Partner API | Tours with prices and ratings | User key, via relay | `js/live/partners.js` |
| Open-Meteo | Forecast or last year's weather for trip dates | None | `js/weather.js` |
| ExchangeRate-API open access, then Frankfurter (European Central Bank rates) | Currency rates for the second currency and the converter; cached 12 hours | None | `js/fx.js` |
| Nominatim reverse, then BigDataCloud client lookup | State and country of a point, for phrases, money and emergency numbers in live mode and the PDF | None | `js/live/where.js` |
| Open-Meteo current | Weather now and sunset in live travel mode | None | `js/views/live.js` |
| Instagram link previews (`/api/reel`) | The public title and caption of a reel, when Instagram shows one to link previews; otherwise the traveller pastes the caption | None | `netlify/functions/reel.mjs`, `js/views/reels.js` |
| Wikivoyage region pages | Towns and other destinations of a state or country, offered by the travel agent | None | `js/live/wikivoyage.js` |
| REST Countries | Capital, currency, languages, calling code, driving side and time zones for trips abroad (Trip kit) | None | `js/live/country.js` |
| Nager.Date | Public holidays on your dates for trips abroad (Trip kit) | None | `js/live/country.js` |
| OSRM on OpenStreetMap (FOSSGIS server, then the OSRM demo server) | Road routes drawn on the trip map, with real road distance for ride time and fare; cached 30 days on the device; straight lines if both fail | None | `js/live/route.js` |

## How a place becomes a plan item

1. Candidates from every source are merged by name (spelling-tolerant) and distance.
2. `classify()` sets categories, time on site, best time of day, and safari slots for national parks, each with a reason.
3. Hours come from Google, then OpenStreetMap `opening_hours`, then Wikivoyage text. If none, typical hours are assumed and flagged.
4. A score from guide mentions, Wikipedia presence and Google reviews sets priority: up to five must-sees per town, then good, then optional.
5. Hidden gems: high Google rating from relatively few reviews, a hit on the "local favourites" search, or a documented place missing from travel guides (marked as possible).
6. Sunrise and sunset are computed from coordinates and dates.

## Licences

OpenStreetMap data is ODbL; Wikivoyage and Wikipedia text and photos are CC BY-SA. Credits appear on each plan and on the How this works page. Google data may be cached only as its terms allow; Raahi caches it in the user's own browser for up to 14 days.
