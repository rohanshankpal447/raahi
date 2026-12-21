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
- [x] Destination import through a Claude prompt
- [x] Edit a plan: remove a stop, add a leftover to a chosen day, undo
- [x] Weather per night's town (Open-Meteo forecast, or the same dates last year) and a per-person cost estimate
- [x] Unit tests and a GitHub Actions check on every push
- [x] Packs: Hadoti, Hampi and Badami, Kutch
- [x] Rest days, split opening hours, travel-style quiz
- [ ] More packs: Coorg, Spiti, Meghalaya, Konkan coast

## Phase 2, live data
- **Hotel prices with taxes on the first page:** needs a partner API. Apply to Agoda Partners, the Booking.com affiliate programme or an aggregator such as Travelpayouts. Terms and approval vary; check before building.
- **Flight prices:** Skyscanner's API is partner-only. Aggregator affiliate APIs are the realistic route for an individual.
- **Trains:** IRCTC has no open API; keep deep links and the booking-window calculator.
- **Google ratings inside Raahi:** Google Places API with your own key and billing account. Google's terms require attribution and limit caching, so ratings must be fetched live, not stored in packs.
- **Coupons and bank offers:** most sites show them only at checkout; a curated, dated offers list per site is the honest version.

- **Weather:** Open-Meteo is free for non-commercial use. If Raahi earns money, switch to their paid plan with an API key.

## Phase 3, sharing
- Supabase (free tier) for sign-in, shared trips, shared expense groups that update live, and profile sync.
- Netlify Function that calls the Claude API to build a destination pack on demand (your API key, paid per use).

## Phase 4, stores
- Capacitor wrapper, store listings, push reminders for booking windows.
