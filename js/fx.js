// Currency: every rupee amount can also show in a second currency, and a small converter.
// Rates are live from free, keyless sources (ExchangeRate-API open access, then Frankfurter, which
// publishes European Central Bank rates), cached on the device for 12 hours.
const KEY = 'raahi.fx', TTL = 12 * 36e5;

export const CURRENCIES = {
  INR: ['₹', 'Indian rupee'], USD: ['US$', 'US dollar'], EUR: ['€', 'Euro'], GBP: ['£', 'British pound'],
  AED: ['AED ', 'UAE dirham'], SGD: ['S$', 'Singapore dollar'], AUD: ['A$', 'Australian dollar'], CAD: ['C$', 'Canadian dollar'],
  JPY: ['¥', 'Japanese yen'], THB: ['฿', 'Thai baht'], MYR: ['RM ', 'Malaysian ringgit'], IDR: ['Rp ', 'Indonesian rupiah'],
  LKR: ['Rs ', 'Sri Lankan rupee'], NPR: ['NPR ', 'Nepalese rupee'], VND: ['₫', 'Vietnamese dong'], CHF: ['CHF ', 'Swiss franc'],
  NZD: ['NZ$', 'New Zealand dollar'], HKD: ['HK$', 'Hong Kong dollar'], CNY: ['CN¥', 'Chinese yuan'], KRW: ['₩', 'South Korean won'],
  TRY: ['₺', 'Turkish lira'], SAR: ['SAR ', 'Saudi riyal'], QAR: ['QAR ', 'Qatari riyal'], ZAR: ['R ', 'South African rand'],
  MVR: ['MVR ', 'Maldivian rufiyaa'], BTN: ['Nu ', 'Bhutanese ngultrum'], PHP: ['₱', 'Philippine peso'], EGP: ['E£', 'Egyptian pound']
};

// Country (as place search writes it) to its currency, for the converter on the road.
const BY_COUNTRY = {
  india: 'INR', 'united states': 'USD', usa: 'USD', 'united kingdom': 'GBP', uk: 'GBP', 'united arab emirates': 'AED', uae: 'AED',
  singapore: 'SGD', australia: 'AUD', canada: 'CAD', japan: 'JPY', thailand: 'THB', malaysia: 'MYR', indonesia: 'IDR',
  'sri lanka': 'LKR', nepal: 'NPR', vietnam: 'VND', 'viet nam': 'VND', switzerland: 'CHF', 'new zealand': 'NZD', 'hong kong': 'HKD',
  china: 'CNY', 'south korea': 'KRW', korea: 'KRW', turkey: 'TRY', 'türkiye': 'TRY', 'saudi arabia': 'SAR', qatar: 'QAR',
  'south africa': 'ZAR', maldives: 'MVR', bhutan: 'BTN', philippines: 'PHP', egypt: 'EGP',
  france: 'EUR', germany: 'EUR', italy: 'EUR', spain: 'EUR', portugal: 'EUR', netherlands: 'EUR', greece: 'EUR', austria: 'EUR',
  belgium: 'EUR', ireland: 'EUR', finland: 'EUR', croatia: 'EUR', slovenia: 'EUR', slovakia: 'EUR', estonia: 'EUR', latvia: 'EUR',
  lithuania: 'EUR', luxembourg: 'EUR', malta: 'EUR', cyprus: 'EUR'
};
export const currencyOf = region => {
  const c = String(region || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean).pop() || '';
  return BY_COUNTRY[c] || null;
};

let show = 'INR', rates = null;
try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c?.rates) rates = c; } catch { /* no cache yet */ }

export const shown = () => show;
export const rateInfo = () => rates ? { at: rates.t, source: rates.source } : null;
export function setShown(code) { show = CURRENCIES[code] ? code : 'INR'; if (show !== 'INR') loadRates(); }

// One unit of INR in each currency.
export async function loadRates(force = false) {
  if (!force && rates && Date.now() - rates.t < TTL) return rates;
  const tries = [
    ['ExchangeRate-API', 'https://open.er-api.com/v6/latest/INR', j => j.result === 'success' && j.rates],
    ['Frankfurter (ECB)', 'https://api.frankfurter.dev/v1/latest?base=INR', j => j.rates && { ...j.rates, INR: 1 }],
    ['Frankfurter (ECB)', 'https://api.frankfurter.app/latest?from=INR', j => j.rates && { ...j.rates, INR: 1 }]
  ];
  for (const [source, url, pick] of tries) {
    try {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
      const j = await fetch(url, { signal: ctl.signal }).then(r => r.ok ? r.json() : null); clearTimeout(tm);
      const r = j && pick(j);
      if (r && r.USD) {
        rates = { t: Date.now(), source, rates: r };
        try { localStorage.setItem(KEY, JSON.stringify(rates)); } catch { /* storage full */ }
        dispatchEvent(new Event('raahi-fx'));
        return rates;
      }
    } catch { /* next source */ }
  }
  return rates;
}

export const canConvert = code => code === 'INR' || !!rates?.rates?.[code];
// Amount in `from` to `to`, through INR. Null when a rate is missing.
export function convert(v, from = 'INR', to = show) {
  if (from === to) return v;
  const r = rates?.rates; if (!r) return null;
  const inINR = from === 'INR' ? v : r[from] ? v / r[from] : null;
  if (inINR == null) return null;
  return to === 'INR' ? inINR : r[to] ? inINR * r[to] : null;
}

export function fmt(v, code) {
  const sym = CURRENCIES[code]?.[0] ?? code + ' ';
  const a = Math.abs(v);
  const dp = a === 0 || a >= 100 || ['JPY', 'KRW', 'IDR', 'VND'].includes(code) ? 0 : a >= 10 ? 1 : 2;
  const n = v.toLocaleString(code === 'INR' ? 'en-IN' : 'en-US', { minimumFractionDigits: 0, maximumFractionDigits: dp });
  return sym + n;
}

// A rupee amount, plus the chosen second currency when one is set and a rate is known.
export function money(v) {
  const base = '₹' + Math.round(v).toLocaleString('en-IN');
  if (show === 'INR' || !v) return base;
  const c = convert(v, 'INR', show);
  return c == null ? base : `${base} (${fmt(c, show)})`;
}
