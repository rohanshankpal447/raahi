import * as S from '../store.js';
import { esc, $, toast, copy, fresh } from '../ui.js';
import { validatePack } from '../packs.js';

export const packPrompt = (dest, notes) => `Build a Raahi destination pack as one JSON object for: ${dest}.
${notes ? 'Traveller notes: ' + notes + '\n' : ''}
Search the web for current facts (opening hours, ticket rules, permit windows, fees, drive times) and cite them in "sources".
Format (keys and meaning):
- id (short slug), name, region, summary, bestMonths [month numbers], updated (YYYY-MM-DD), center [lat,lng], loop [town ids in a sensible travel order]
- sun: { rise: [12 HH:MM, Jan to Dec], set: [12 HH:MM] } for the region
- towns: [{ id, name, full, lat, lng, rail (station code), airport (IATA), q (Google Maps search text) }]
- legs: [{ a, b, km, hrs, route (optional id shared by places on this road) }] for every pair of towns a traveller would drive between
- places: [{ id, town, name, cat [heritage|nature|wildlife|food|spiritual|adventure|shopping|photography|art], prio (3 must-see, 2 good, 1 optional), dur (hours), open, close (HH:MM), best (sunrise|morning|afternoon|sunset|evening, optional), closed [weekday numbers, Sun=0], slots [[HH:MM,HH:MM]] for fixed-time things, slotsByMonth {"month": slots} if they change, closedMonths, seasonMonths, gem (true for places locals love and tours skip), onRoute (route id if it sits on a drive between towns), permit (true if advance booking is needed), lat, lng, approx (true if coordinates are approximate), q, tip, why }]
- stays: [{ town, name, type, band (budget|mid|upper|luxury), note, q }]
- bands: { budget: [min,max], mid: [...], upper: [...], luxury: [...] } typical per-night rupees
- bookings: [{ what, for (place id), leadDays, url, rule, fees }]
- compare: { from (city), rows: [{ mode, best, hrs, cost (per person, rupees), lost (daylight hours lost), note }], caveat }
- trains: [{ no, name, from, to, dep, arr, dir (out|back), days }]
- tips: [short strings], sources: [strings]
Rules: include 15 to 30 places and at least 4 hidden gems; never invent hotels, trains or fees you cannot verify; mark estimates in tips; no en or em dashes. Reply with the JSON only.`;

export async function render(el, r) {
  el = fresh(el);
  el.innerHTML = `
  <section class="band zone"><div class="wrap"><h1>How Raahi works</h1>
    <p>Raahi is a free, static web app: everything runs in your browser and your data stays on your device. It installs as an app from the browser menu.</p></div></section>
  <section class="band"><div class="wrap grid g2">
    <div>
      <h2>The planner</h2>
      <ol>
        <li>Each destination is a <b>pack</b>: towns, drive times, places with opening hours, best time of day, hidden gems and booking rules.</li>
        <li>Your <b>profile</b> sets pace, early starts, budget and interest weights.</li>
        <li>Raahi fixes what is fixed (arrival, departure, events), assigns nights to towns, then fills each day: timed things first (safari slots, sunrise, sunset), then the best matches for your interests, within your pace's daily cap.</li>
        <li>Every placement records its reasons. That is what the <b>Why</b> chips show.</li>
        <li>"Loved it" and "Not for me" adjust your interest weights for next time.</li>
      </ol>
      <h2>What is live and what is not</h2>
      <ul>
        <li>Flights, trains and hotels open on the booking sites with your search filled in. Prices are not pulled into Raahi yet: that needs partner APIs.</li>
        <li>Booking windows (IRCTC 60 days at 08:00, Tatkal, safari permits) are calculated and can be added to Google Calendar.</li>
        <li>UPI buttons open your UPI app on a phone. Some apps restrict person-to-person payments started from a link; the QR code is the fallback.</li>
      </ul>
    </div>
    <div class="card grid" id="addpack" style="align-content:start">
      <h2>Add a destination</h2>
      <p class="mute">Generate a prompt, paste it into Claude, then paste Claude's JSON reply here. The pack is saved in this browser. To share it with everyone, ask Claude to add it to the GitHub repo.</p>
      <label class="f">Destination<input id="ap-dest" placeholder="Hampi and Badami, Karnataka"></label>
      <label class="f">Notes (optional)<input id="ap-notes" placeholder="3 days in December, love ruins and bouldering"></label>
      <button class="ghost" id="ap-copy" type="button">Copy prompt for Claude</button>
      <label class="f">Paste the JSON pack<textarea id="ap-json" placeholder='{"id":"hampi", ...}'></textarea></label>
      <button class="btn" id="ap-import" type="button">Import pack</button>
      <div id="ap-err" class="small"></div>
      ${S.customPacks().length ? `<h3>Imported packs</h3><ul>${S.customPacks().map(p => `<li>${esc(p.name)} <button class="ghost sm" data-rm="${esc(p.id)}" type="button">Remove</button></li>`).join('')}</ul>` : ''}
    </div>
  </div></section>`;
  if (r.query.want === 'pack') $('#ap-dest').focus();
  $('#ap-copy').addEventListener('click', () => { const d = $('#ap-dest').value.trim(); if (!d) { toast('Type a destination first'); return; } copy(packPrompt(d, $('#ap-notes').value.trim())); });
  $('#ap-import').addEventListener('click', () => {
    let p; try { p = JSON.parse($('#ap-json').value.replace(/^```json|```$/g, '').trim()); } catch (e) { $('#ap-err').textContent = 'That is not valid JSON.'; return; }
    const errs = validatePack(p);
    if (errs.length) { $('#ap-err').innerHTML = '<b>Fix these:</b><br>' + errs.slice(0, 8).map(esc).join('<br>'); return; }
    S.saveCustomPack(p); toast(`${p.name} added`); location.hash = '#/';
  });
  el.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { S.deleteCustomPack(b.dataset.rm); render(el, r); } });
}
