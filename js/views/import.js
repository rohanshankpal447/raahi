// Bring your own itinerary: paste any plan, Raahi reads the days and places, finds them on the map,
// and opens the trip map where every stop can be dragged, moved, reordered or removed.
import * as S from '../store.js';
import { esc, $, toast, whyChip, today } from '../ui.js';
import { parseItinerary, newCustomTrip, icsToText } from '../custom.js';
import { findStops } from '../live/findstops.js';
import { aiOn, claude } from '../live/ai.js';
import { go } from '../app.js';

const SAMPLE = `Day 1 (Jaipur): Amber Fort 9am, Jal Mahal, lunch at LMB, Hawa Mahal 4pm, dinner at Chokhi Dhani
Day 2: Drive to Pushkar. Brahma Temple, Pushkar Lake sunset
Day 3 Udaipur: City Palace, boat ride on Lake Pichola, Bagore ki Haveli 7pm`;

export async function render(el) {
  const ai = await aiOn();
  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <p class="small mute"><a href="#/">Plan</a> / Your own itinerary</p>
    <h1>Map my itinerary</h1>
    <p class="mute">Paste the plan you already have, from a note, a travel agent's mail or a chat. Raahi finds every place, connects them in order with the time and rough cost of each ride, and lets you change it right on the map.</p>
  </div></section>
  <section class="band"><div class="wrap grid g21">
    <form class="card grid" id="imp">
      <label class="f">Your itinerary ${whyChip(['Start a day with "Day 1" or leave a blank line between days.', 'Write the town after the day ("Day 2 Udaipur:"), then places separated by commas.', 'Times like 9am or 19:30 are kept; the rest are worked out from visit and travel times.', ai ? 'Claude reads messy or mixed-language text when the simple reader misses things.' : 'Plain keywords work best: place names, meals and times.'])}
        <textarea id="imp-t" rows="10" placeholder="${esc(SAMPLE)}"></textarea></label>
      <label class="small">Or open a file: a note (.txt) or a calendar (.ics) <input id="imp-f" type="file" accept=".txt,.md,.ics,text/plain,text/calendar" style="min-height:auto"></label>
      <div class="grid g3">
        <label class="f">First day<input id="imp-d" type="date" value="${esc(today())}"></label>
        <label class="f">Trip name (optional)<input id="imp-n" placeholder="Rajasthan with family"></label>
      </div>
      ${ai ? '<label class="chip"><input type="checkbox" id="imp-ai" checked style="width:auto;min-height:auto"> Let Claude read it (better with messy text, costs a fraction of a cent)</label>' : ''}
      <div class="row"><button class="btn" type="submit">Put it on the map</button><button class="ghost" type="button" id="imp-s">Try an example</button></div>
      <p class="small mute" id="imp-st" role="status"></p>
    </form>
    <div class="card"><h3>What you can do on the map</h3><ul class="clean">
      <li>Watch the day play out: arrows run stop to stop, thicker for longer rides, coloured by cost.</li>
      <li>Drag a pin to the exact spot, or tap the map to add a stop.</li>
      <li>Move a stop up, down or to another day, or remove it.</li>
      <li>Find restaurants near each day's stops that suit your diet, and make one lunch or dinner.</li>
    </ul></div>
  </div></section>`;

  $('#imp-s').addEventListener('click', () => { $('#imp-t').value = SAMPLE; });
  $('#imp-f').addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 400000) { toast('That file is too big. Paste the itinerary part instead.'); return; }
    const raw = await f.text();
    const text = /BEGIN:VCALENDAR/i.test(raw) ? icsToText(raw) : raw;
    if (!text.trim()) { toast('No events with dates found in that file'); return; }
    $('#imp-t').value = text.slice(0, 8000);
    const first = text.match(/^(\d{4}-\d{2}-\d{2})/m); if (first) $('#imp-d').value = first[1];
    toast(/BEGIN:VCALENDAR/i.test(raw) ? 'Calendar read: one line per day. Check it, then put it on the map.' : 'File read. Check it, then put it on the map.');
  });
  $('#imp').addEventListener('submit', async e => {
    e.preventDefault();
    const text = $('#imp-t').value.trim(), start = $('#imp-d').value || today();
    if (text.length < 5) { toast('Paste your itinerary first'); return; }
    const st = $('#imp-st'), btn = e.submitter || $('#imp button[type=submit]');
    btn.disabled = true;
    let parsed = parseItinerary(text, start), title = $('#imp-n').value.trim();
    if ($('#imp-ai')?.checked) {
      st.textContent = 'Claude is reading your itinerary';
      try {
        const j = await claude('parse', { text, start });
        if (j.result.days.some(d => d.stops.length)) { parsed = { days: j.result.days.map((d, i) => ({ ...d, date: d.date || parsed.days[i]?.date || null })) }; title ||= j.result.title; }
      } catch (err) { st.textContent = `${err.message}. Using the simple reader.`; }
    }
    if (!parsed.days.some(d => d.stops.length)) { st.textContent = 'No places found in that text. Put place names separated by commas, one day per line.'; btn.disabled = false; return; }
    const prof = S.active();
    const trip = newCustomTrip(title, parsed, S.uid(), prof.id);
    trip.custom.days.forEach((d, i) => { if (!d.date) d.date = null; d.i = i; });
    try {
      const { missed } = await findStops(trip, m => { st.textContent = m; });
      S.saveTrip(trip);
      toast(missed ? `${missed} place${missed > 1 ? 's' : ''} could not be found: drag ${missed > 1 ? 'them' : 'it'} to the right spot` : 'Every place found');
      go(`#/map/${trip.id}?day=0`);
    } catch (err) { st.textContent = err.message || 'Place search is busy. Try again in a minute.'; btn.disabled = false; }
  });
}
