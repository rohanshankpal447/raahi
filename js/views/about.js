import { esc, fresh } from '../ui.js';

export async function render(el) {
  el = fresh(el);
  el.innerHTML = `
  <section class="band zone"><div class="wrap"><h1>How Raahi works</h1>
    <p>Raahi is a free web app that runs in your browser. Your trips, profiles and keys stay on your device. It installs as an app from the browser menu.</p></div></section>
  <section class="band"><div class="wrap grid g2">
    <div>
      <h2>Live, not preloaded</h2>
      <ol>
        <li>Type any place. Raahi finds it on the map, then reads <b>OpenStreetMap</b> for sights and hours, <b>Wikivoyage</b> for what travellers recommend, and <b>Wikipedia</b> for photos and short descriptions.</li>
        <li>With a Google key, it adds <b>Google ratings, review counts, opening hours and photos</b>, and spots hidden gems: places locals rate highly that few tourists review.</li>
        <li>Each place gets a type, time on site, best time of day and a priority. Each choice records its reasons, which the <b>Why</b> chips show.</li>
        <li>Your <b>profile</b> sets pace, early starts, budget and interests. The planner fixes what is fixed (arrival, departure, events), assigns nights, then fills each day: timed things first, then the best matches for you, within your daily cap.</li>
        <li>"Loved it" and "Not for me" adjust your interests for next time.</li>
        <li>A destination is fetched once and kept on your device for two weeks, so plans open instantly and work offline.</li>
      </ol>
    </div>
    <div>
      <h2>Your sites, your order</h2>
      <p>Flights, stays, tours and trains open on the sites you pick in <a href="#/settings">Connectors</a> (Skyscanner, Google Flights, MakeMyTrip, Agoda, Booking.com, Airbnb, Klook, GetYourGuide, Viator, Tripadvisor, IRCTC), with your dates and guests filled in.</p>
      <h2>What needs a key or a partner account</h2>
      <ul>
        <li><b>Prices inside Raahi.</b> Flight fares come in with a free Travelpayouts token, tours with a Viator partner key. Hotel room prices need an approved hotel partner account; until then, prices show on each booking site.</li>
        <li><b>Ratings and reviews.</b> Need a Google Maps key (Google gives a monthly free allowance).</li>
        <li><b>Booking inside Raahi.</b> Every booking completes on the partner's site, which keeps payment and cancellation safe.</li>
      </ul>
      <h2>Limits worth knowing</h2>
      <ul>
        <li>Opening hours are often missing for smaller places. When Raahi assumes hours, the Why chip says so.</li>
        <li>Fare and cost comparisons without keys are rough estimates from distance.</li>
        <li>UPI buttons open your UPI app on a phone; some apps restrict person-to-person payments started from a link, so a QR code is shown too.</li>
      </ul>
      <p class="small mute">Map data from OpenStreetMap contributors (ODbL). Text and photos from Wikivoyage and Wikipedia (CC BY-SA). Weather from Open-Meteo.</p>
    </div>
  </div></section>`;
}
