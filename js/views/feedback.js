// Feedback: travellers say or type what worked, what broke and what they wish Raahi did.
// It goes to the site owner's inbox (/api/feedback), and from there into the next round of work.
import { esc, $, toast, fresh } from '../ui.js';
import { micButton, bindMics } from '../voice.js';
import { icon } from '../icons.js';

const KINDS = [['idea', 'An idea'], ['bug', 'Something broke'], ['confusing', 'Confusing'], ['love', 'I love this'], ['other', 'Other']];

export async function render(el, r) {
  el = fresh(el);
  const from = (() => { try { return sessionStorage.getItem('raahi.lastPage') || ''; } catch { return ''; } })();
  let kind = r.query.kind && KINDS.some(k => k[0] === r.query.kind) ? r.query.kind : 'idea', voice = false;
  el.innerHTML = `
  <section class="band zone"><div class="wrap" style="max-width:760px">
    <h1>Tell us what to make better</h1>
    <p class="mute">Say it or type it, in any language. Every message is read, and the good ideas go into the next version of Raahi.</p>
    <form class="card fb" id="fb" autocomplete="off">
      <div class="quick fb-kinds" role="radiogroup" aria-label="What kind of feedback">${KINDS.map(([v, l]) => `<button type="button" class="qr${v === kind ? ' on' : ''}" role="radio" aria-checked="${v === kind}" data-kind="${v}">${esc(l)}</button>`).join('')}</div>
      <div class="withmic"><label class="sr" for="fb-text">Your feedback</label><textarea id="fb-text" rows="5" maxlength="4000" placeholder="Tap the mic and talk, or type. For example: the train times for Bundi were wrong, or: let me add a stop by voice while I travel"></textarea>${micButton('fb-text', 'Say your feedback')}</div>
      <details class="fold" style="margin-top:10px"><summary><b>Add your name or contact</b><span class="small mute">Only if you want a reply</span></summary>
        <div class="grid g2"><label class="f">Name<input id="fb-name" maxlength="80"></label><label class="f">Email or phone<input id="fb-contact" maxlength="120"></label></div></details>
      <p class="small mute">${from ? `Sent with the page you were on (${esc(from)}) and your screen size, to help find the problem.` : 'Sent with your screen size, to help find the problem.'} Nothing else from your device.</p>
      <div class="row"><button class="btn" type="submit">${icon('send')}Send feedback</button></div>
    </form>
    <div id="fb-done" hidden class="card"><h3>${icon('check')}Thank you</h3><p>Your feedback is in. <a href="#/feedback">Send more</a> or <a href="#/">plan a trip</a>.</p></div>
  </div></section>`;
  bindMics(el);
  $('#fb-text', el).addEventListener('voice-done', () => { voice = true; });
  el.addEventListener('click', e => {
    const k = e.target.closest('[data-kind]'); if (!k) return;
    kind = k.dataset.kind;
    el.querySelectorAll('[data-kind]').forEach(b => { b.classList.toggle('on', b === k); b.setAttribute('aria-checked', String(b === k)); });
  });
  $('#fb', el).addEventListener('submit', async e => {
    e.preventDefault();
    const text = $('#fb-text', el).value.trim();
    if (text.length < 3) { toast('Write or say a little more first'); return; }
    const btn = e.submitter || $('#fb button[type=submit]', el); btn.disabled = true;
    try {
      const res = await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, text, voice, page: from, name: $('#fb-name', el).value, contact: $('#fb-contact', el).value, device: `${innerWidth}x${innerHeight}, ${navigator.userAgent.slice(0, 120)}`, version: document.querySelector('meta[name=raahi-version]')?.content || '' }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `The server answered ${res.status}`);
      $('#fb', el).hidden = true; $('#fb-done', el).hidden = false;
    } catch (err) { toast(err.message || 'Could not send: try again'); btn.disabled = false; }
  });
}
