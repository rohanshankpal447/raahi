import { esc, fresh } from '../ui.js';
import { icon } from '../icons.js';

export async function render(el) {
  el = fresh(el);
  el.innerHTML = `
  <section class="band zone"><div class="wrap">
    <h1>About Raahi</h1>
    <div class="dev card">
      <span class="dev-av" aria-hidden="true">R</span>
      <div>
        <p class="hl-k">Made by</p>
        <h2>Rohan Shankhpal</h2>
        <p>Rohan works in finance and strategy at a fintech in Mumbai and is a PhD scholar in finance, studying how retail investors in India make decisions. He travels often, mostly by train, and kept planning trips across ten tabs: maps, train sites, hotel sites, safari permits, a notes app and a WhatsApp group. Raahi is the tool he wanted: tell it the trip the way you would tell a friend, and get a day by day plan that starts and ends at home, with the bookings, food, stays and maps in one place.</p>
        <p>It is free, works on a phone, keeps your trips on your device, and gets better from what travellers tell him.</p>
        <p class="row"><a class="btn sm" href="#/feedback">${icon('mic')}Send feedback</a><a class="ghost sm" href="#/">Plan a trip</a></p>
      </div>
    </div>
  </div></section>
  <section class="band" style="padding-bottom:0"><div class="wrap"><h2>How Raahi works</h2>
    <p>Raahi is a free web app that runs in your browser. Your trips, profiles and keys stay on your device. It installs as an app from the browser menu.</p></div></section>
  <section class="band"><div class="wrap faqs">
    <details class="faq"><summary>Where the places come from</summary>
      <ol>
        <li>Type any place. Raahi finds it on the map, then reads <b>OpenStreetMap</b> for sights and hours, <b>Wikivoyage</b> for what travellers recommend, and <b>Wikipedia</b> for photos and short descriptions.</li>
        <li>With a Google key, it adds <b>Google ratings, review counts, opening hours and photos</b>, and spots hidden gems: places locals rate highly that few tourists review.</li>
        <li>Each place gets a type, time on site, best time of day and a priority. Each choice records its reasons: tap any stop to see them.</li>
        <li>Your <b>profile</b> sets pace, early starts, budget and interests. The planner fixes what is fixed (arrival, departure, events), assigns nights, then fills each day: timed things first, then the best matches for you, within your daily cap.</li>
        <li>Removing a stop nudges your interests, so the next plan fits better.</li>
        <li>A destination is fetched once and kept on your device for two weeks, so plans open instantly and work offline.</li>
      </ol></details>
    <details class="faq"><summary>Which sites it opens</summary>
      <p>Flights, stays, tours and trains open on the sites you pick in <a href="#/settings">Settings</a> (Skyscanner, Google Flights, MakeMyTrip, Agoda, Booking.com, Airbnb, Klook, GetYourGuide, Viator, Tripadvisor, IRCTC), with your dates and guests filled in.</p>
    </details>
    <details class="faq"><summary>What needs a key or a partner account</summary>
      <ul>
        <li><b>Prices inside Raahi.</b> Flight fares come in with a free Travelpayouts token, tours with a Viator partner key. Hotel room prices need an approved hotel partner account; until then, prices show on each booking site.</li>
        <li><b>Ratings and reviews.</b> Need a Google Maps key (Google gives a monthly free allowance).</li>
        <li><b>Booking inside Raahi.</b> Every booking completes on the partner's site, which keeps payment and cancellation safe.</li>
      </ul>
    </details>
    <details class="faq"><summary>Shortcuts and power tools</summary>
      <ul>
        <li><b>Search everything:</b> Ctrl K, Cmd K or / opens one box for your trips, their days, every page and any place on the map. Type a whole trip there to start planning.</li>
        <li><b>On a trip:</b> 1, 2 and 3 switch between Plan, Book and Essentials; J and K jump a day; P plays the trip; A asks the AI; M opens the map; ? lists them all.</li>
        <li><b>Play the trip:</b> the button under a trip's title plays it as full-screen stories, a day at a time. After you are back it becomes Relive the trip.</li>
        <li><b>Rain plan:</b> when rain is likely on a day (a forecast of 50 percent or more, or a wet date last year), the day offers an indoor plan that swaps open-air stops for covered ones in the same town. One tap switches it back.</li>
        <li><b>Stops on the way:</b> on drives of 120 km or more, well-known sights within a few km of the road can join the drive day, with the detour in their reason.</li>
        <li><b>Start from a group chat:</b> paste a WhatsApp chat into the box (or More ways to start, From a group chat). Raahi counts who is in it, picks the place named most and reads the latest dates, length and budget.</li>
        <li><b>Getting there:</b> tap the line between two stops for the walk or ride, a fair auto fare from city meter rates (so nobody pays three times the meter), directions and ride apps with both ends filled in.</li>
        <li><b>Booking dates in your calendar:</b> on the Book tab, Remind me on each date saves when train tickets open (08:00, 60 days ahead), when Tatkal opens, and when permits and stays should be booked, each with an alarm.</li>
        <li><b>Busy days:</b> public holidays and the long weekends around them get a quiet line: expect crowds, go early.</li>
        <li><b>Send today to family:</b> in Share, one message with where you will be, the night stop and a check-in time.</li>
        <li><b>Small signals:</b> Golden hour on stops you reach around sunset, the walk or drive between stops, and about how many steps each day takes. All are estimates; tap the i to see how.</li>
        <li><b>Undo:</b> removing a stop or deleting a trip shows Undo for a few seconds.</li>
        <li><b>Take it anywhere:</b> add every stop to your calendar, copy a day or the whole plan as text for a group chat, or make a copy to try another version.</li>
        <li><b>From Explore:</b> any place in a town your trip visits can go straight onto one of its days.</li>
        <li><b>On any stop:</b> swap it for something similar, move it to another day (Raahi checks it fits first), or add a note such as a booking number; notes print in the PDF.</li>
      </ul>
    </details>
    <details class="faq"><summary>Limits worth knowing</summary>
      <ul>
        <li>Opening hours are often missing for smaller places. When Raahi assumes hours, the stop says so when you tap it.</li>
        <li>Fare and cost comparisons without keys are rough estimates from distance.</li>
        <li>UPI buttons open your UPI app on a phone; some apps restrict person-to-person payments started from a link, so a QR code is shown too.</li>
      </ul>
    </details>
      <p class="small mute">Map data from OpenStreetMap contributors (ODbL). Text and photos from Wikivoyage and Wikipedia (CC BY-SA). Weather from Open-Meteo.</p>
  </div></section>`;
}
