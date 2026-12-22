// Big libraries load only on the pages that use them, once.
const once = {};
const css = href => { if (!document.querySelector(`link[href="${href}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); } };
const js = (src, ok) => once[src] ||= ok() ? Promise.resolve() : new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = src; s.async = true;
  s.onload = () => res(); s.onerror = () => { delete once[src]; rej(new Error('A map library did not load. Check the connection and try again.')); };
  document.head.append(s);
});
export function needLeaflet() {
  css('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css');
  return js('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js', () => !!window.L);
}
export const needQR = () => js('https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js', () => !!window.QRCode);
