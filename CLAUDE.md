# Raahi: rules for Claude

Owner: Rohan. Static PWA hosted on Netlify from this repo's `main` branch.

## Conventions
- No build step and no frameworks. Plain ES modules in `js/`, one view per file in `js/views/`, styles in `assets/styles.css`.
- Never use en dashes or em dashes anywhere (code, comments, UI text, docs). Use "to", commas or colons.
- Escape every value that comes from data or the user with `esc()` before it goes into HTML.
- Dates are local `YYYY-MM-DD` strings; use helpers in `js/ui.js`, never `toISOString()` for dates.
- Every planner decision must carry a reason string so the UI can show a Why chip (a small i).
- Keep screens calm: one main action per screen, secondary actions in a More menu, low-priority detail folded or in small type.
- Keep the app light. `SHELL` in `sw.js` holds only what the home page needs; every other file is cached the first time it is used. Bump `CACHE` on every change. Load big libraries (Leaflet, QR) through `js/lazy.js` on the pages that use them, never in `index.html`.

## Live data
- No preloaded destination data. Places come from `js/live/` at runtime; see `docs/LIVE_DATA.md`.
- New outside sites go in `js/connectors.js` (link providers) or `js/live/` (data sources). Prefer a connector to bundled data. Keyed partner calls go through `netlify/functions/proxy.mjs`, which must allowlist the host.
- Never put secret keys in the repo. `js/config.js` holds only browser-safe values (referrer-restricted Google key, affiliate IDs).
- When a value is assumed rather than fetched (hours, durations, costs), say so in the reason string.
- AI lives behind `/api/chat` (`netlify/functions/chat.mjs`): the trip chat plus tasks in `netlify/lib/ai-tasks.mjs`. Free keys first (Groq, own Gemini), Netlify AI Gateway last with a daily cap. Every AI fact shown to travellers says it came from AI and may need checking; AI coordinates are checked against the map.
- Feedback from travellers: `feedback/INBOX.md` on the `feedback` branch (or `#/inbox` with the key). Read it at the start of a work session.
- Tests mock every network call: `node --test tests/engine.test.mjs tests/live.test.mjs tests/features.test.mjs`.

## Before committing
1. `python3 -m http.server 8000` and open each route: `#/` (the travel agent), `#/?tab=form` and the other search tabs, a trip, `#/kit/<id>`, `#/doc/<id>`, `#/live`, `#/reels`, `#/explore`, `#/travel`, `#/stays`, `#/settings`, `#/split`, `#/weekends`, `#/profile`, `#/about`.
2. No console errors; no horizontal scroll at 390 px wide.
3. Prefer committing to `dev` and opening a pull request; merge to `main` in batches (Netlify free plan counts production deploys).
