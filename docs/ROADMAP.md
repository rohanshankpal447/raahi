# Roadmap

## Website or app?

Build one web app that installs like an app (a PWA). That is what this repo is. One codebase serves the website, the Android home-screen app and the iPhone home-screen app. Wrap it for the stores only when you need a store listing.

| Option | What you get | Effort in Claude (rough, conversation tokens) | Running cost |
|---|---|---|---|
| PWA, this repo | Website plus installable app, offline | About 150k to 250k, done | Free |
| PWA plus Supabase sync | Profiles and expense groups shared live across phones | Plus 80k to 150k | Supabase free tier |
| Live prices through partner APIs | Hotel and flight prices inside Raahi | Plus 100k to 200k, after approval | Free or commission based |
| Capacitor wrapper | Play Store and App Store listing of the same code | Plus 40k to 80k | Google Play $25 once, Apple $99 a year |
| Native rewrite (React Native or Flutter) | Fully native screens | 500k to 1M or more | Same store fees |

Token figures are estimates for planning, not quotes.

## Phase 1, now
- [x] Planner engine with reasons, profiles, learning from feedback, blended group profiles
- [x] Flights and trains deep links, IRCTC window calculator, mode comparison
- [x] Stays: aggregator dropdown, all-sites search, curated list, map, sort, budget fit
- [x] Splitter with UPI links and QR, settle-up, share link, CSV
- [x] Long weekends 2027 with custom holidays
- [x] Google My Maps CSV export, day route links
- [x] Edit a plan: remove a stop, add a leftover to a chosen day, undo
- [x] Weather per night's town (Open-Meteo forecast, or the same dates last year) and a per-person cost estimate
- [x] Unit tests and a GitHub Actions check on every push
- [x] Rest days, split opening hours, travel-style quiz

## Phase 2, live superapp (done in v2)
- [x] Any destination, live: OpenStreetMap, Wikivoyage, Wikipedia; Google Places with a key
- [x] Explore pages: sights, hidden gems, things to do, food, map, getting there
- [x] Connectors page: sites on or off, in each user's order, keys, affiliate IDs
- [x] Flights: nearest airports found automatically, recent fares with a Travelpayouts token
- [x] Stays: live list and map, one tap to price on each site
- [x] Tours: Klook, GetYourGuide, Viator, Tripadvisor links; Viator tours inside with a key; GetYourGuide widget with a partner ID
- [x] Claude refines plans with the user's own key
- [ ] Hotel room prices on the first page: needs an approved hotel partner account (Agoda, Booking.com or Travelpayouts hotels)
- [ ] Coupons and bank offers: most sites reveal them only at checkout; a dated offers list per site is the honest version
- [ ] Trains: IRCTC has no open API; keep links and booking windows
- [ ] Weather: Open-Meteo is free for non-commercial use; switch to its paid plan if Raahi earns money

## Phase 3, sharing
- Supabase (free tier) for sign-in, shared trips, shared expense groups that update live, and profile sync.
- Shared Google key in `js/config.js` so visitors get ratings without their own key (watch the monthly free allowance).

## Phase 4, stores
- Capacitor wrapper, store listings, push reminders for booking windows.
