// Speak instead of typing: a mic button for any text box, using the browser's own speech
// recognition (Chrome, Edge, Safari). Nothing is sent to Raahi; the browser does the listening.
import { icon } from './icons.js';

const SR = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const canSpeak = () => !!SR;
export const micButton = (forId, label = 'Speak instead of typing') => SR ? `<button type="button" class="mic" data-mic="${forId}" aria-label="${label}" title="${label}">${icon('mic')}</button>` : '';

let live = null;
// One handler per page. When speech ends the box fires 'voice-done', so a page can send it on.
export function bindMics(root) {
  if (!SR) return;
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-mic]'); if (!b) return;
    e.preventDefault();
    if (live) { live.stop(); return; }
    const box = document.getElementById(b.dataset.mic); if (!box) return;
    const rec = new SR();
    rec.lang = navigator.language?.startsWith('en') ? navigator.language : 'en-IN';
    rec.interimResults = true; rec.continuous = false;
    const base = box.value.trim() ? box.value.trim() + ' ' : '';
    rec.onresult = ev => {
      const said = [...ev.results].map(r => r[0].transcript).join('');
      box.value = base + said;
      box.dispatchEvent(new Event('input', { bubbles: true }));
    };
    rec.onerror = ev => { if (ev.error === 'not-allowed') box.placeholder = 'Microphone is blocked: allow it in the browser to speak'; };
    rec.onend = () => { live = null; b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); if (box.value.trim()) box.dispatchEvent(new Event('voice-done', { bubbles: true })); };
    live = rec; b.classList.add('on'); b.setAttribute('aria-pressed', 'true');
    try { rec.start(); } catch { live = null; b.classList.remove('on'); }
  });
}
