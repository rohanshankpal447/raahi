# Raahi: rules for Claude

Owner: Rohan. Static PWA hosted on Netlify from this repo's `main` branch.

## Conventions
- No build step and no frameworks. Plain ES modules in `js/`, one view per file in `js/views/`, styles in `assets/styles.css`.
- Never use en dashes or em dashes anywhere (code, comments, UI text, docs). Use "to", commas or colons.
- Escape every value that comes from data or the user with `esc()` before it goes into HTML.
- Dates are local `YYYY-MM-DD` strings; use helpers in `js/ui.js`, never `toISOString()` for dates.
- Every planner decision must carry a reason string so the UI can show a Why chip.
- When you add a JS or data file, add it to the `SHELL` list in `sw.js` and bump `CACHE`.

## Destination packs
- Format: `docs/PACK_FORMAT.md`. Register new packs in `data/packs/index.json`.
- Verify opening hours, fees, permit windows and train timings with a web search; put sources in `sources` and set `updated`.
- Mark approximate coordinates with `"approx": true`.

## Before committing
1. `python3 -m http.server 8000` and open each route: `#/`, a trip, `#/travel`, `#/stays`, `#/split`, `#/weekends`, `#/profile`, `#/about`.
2. No console errors; no horizontal scroll at 390 px wide.
3. Prefer committing to `dev` and opening a pull request; merge to `main` in batches (Netlify free plan counts production deploys).
