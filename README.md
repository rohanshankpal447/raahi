# Raahi trip planner

**Live:** https://raahi-sai7.netlify.app

A free, installable web app for planning Indian trips around your own travel style.

- **Planner**: day-by-day itinerary built from a destination pack and your profile. Every choice has a **Why** chip that explains it.
- **Profiles that learn**: pace, early starts, budget, interests and places already visited. "Loved it" and "Not for me" adjust the next plan. Several travellers blend into one style.
- **Flights and trains**: one search, opened on Skyscanner, Google Flights or MakeMyTrip; IRCTC booking-window calculator with calendar reminders; train vs flight vs car comparison.
- **Stays**: search one site or all (Agoda, Booking.com, MakeMyTrip, Airbnb, Google Maps); curated stays per town in list or map view, sortable, with Google rating links.
- **Split**: Splitwise-style expenses, fewest settle-up payments, UPI pay links and QR codes, share link for friends.
- **Long weekends**: 2027 holidays plus your own, with the fewest leave days to join them.
- **Destinations so far**: Hadoti (Bundi, Ranthambore, Chittorgarh), Hampi and Badami, Kutch.
- **Edit any plan**: remove a stop, add one to a chosen day, or make a day a rest day; the planner rebuilds around you.
- **Google My Maps export**: one CSV of every planned stop, ready to import into a shareable map.
- Works offline once opened, and installs to the home screen.

No build step, no server, no paid services. Plain HTML, CSS and JavaScript modules.

---

## 1. Run it on your computer (optional)

```
cd raahi
python3 -m http.server 8000
```
Open http://localhost:8000. (Opening `index.html` directly from the file system will not work, because the app loads its data files.)

## 2. Put it on GitHub

1. Sign in at github.com. Click **New** (top left) to create a repository.
2. Name it `raahi`. Choose **Private** or **Public**. Do not add a README. Click **Create repository**.
3. On the empty repository page click **uploading an existing file**.
4. Unzip `raahi.zip` on your computer, open the folder, select everything inside it (not the folder itself) and drag it onto the GitHub page. Folders upload too in Chrome and Edge.
5. Type a message such as "First version" and click **Commit changes**.

## 3. Publish it free on Netlify

1. Go to app.netlify.com and sign up with your GitHub account.
2. Click **Add new project** (older screens say **Add new site**), then **Import an existing project**, then **GitHub**. Allow Netlify to see the `raahi` repository.
3. Settings: branch `main`, build command **empty**, publish directory `.` (a single dot). Click **Deploy**.
4. In **Project configuration > Change project name**, pick a name, for example `raahi-rohan`. Your site is now at `https://raahi-rohan.netlify.app`.
5. From now on, every commit to `main` publishes automatically in under a minute.

**Free-plan limit to know:** Netlify's free plan gives 300 credits a month and each production deploy costs 15 credits, so about 20 live updates a month (bandwidth uses credits too). Deploy previews from other branches are free. Work on a `dev` branch, check the preview link, and merge to `main` in batches. If you outgrow it, the same folder runs unchanged on Cloudflare Pages or GitHub Pages.

## 4. Let Claude edit the live site

1. In claude.ai go to **Settings > Connectors**, connect **GitHub**, and give the Claude GitHub App access to the `raahi` repository.
2. In any Claude chat: "Attach my raahi repo and add a Hampi destination pack." Claude commits to a branch or to `main`; Netlify publishes it.
3. For hands-off work on your own PC, use Claude Code in this folder; `CLAUDE.md` tells it the project rules.

## 5. Install it as an app

- **Android (Chrome):** open the site, menu, **Install app**.
- **iPhone (Safari):** open the site, Share, **Add to Home Screen**.
- **Desktop (Chrome or Edge):** the install icon in the address bar, or the **Install app** button in the footer.

## 6. Add destinations

Open **How this works > Add a destination**, copy the prompt, paste it into Claude, and paste the JSON reply back. That pack is saved in your browser. To publish it for everyone, ask Claude to save it to `data/packs/` and list it in `data/packs/index.json`. The format is in `docs/PACK_FORMAT.md`.

## Project layout

```
index.html              App shell
assets/styles.css       All styles
js/app.js               Router and header
js/store.js             Profiles, trips, groups (browser storage)
js/engine.js            Itinerary engine with reasons
js/links.js             Deep links: maps, flights, trains, hotels, UPI, calendar
js/packs.js             Destination pack loader and checker
js/views/*.js           One file per page
data/packs/*.json       Destination packs
data/holidays-2027.json Gazetted holidays
manifest.webmanifest    Install details
sw.js                   Offline cache
netlify.toml            Hosting settings
docs/                   Roadmap and pack format
```

## Honest limits

- Prices are not fetched into the app yet; links open each site with your search filled in. See `docs/ROADMAP.md` for the partner APIs that would add live prices.
- Data stays in one browser. Use **Profile > Download backup** before switching devices. Shared expense groups travel as links, not live sync.
- Map pins marked approximate are close but not exact; the Google Maps links search by name.
- Timings, fees and rules in packs change. Each pack has an `updated` date and sources.
