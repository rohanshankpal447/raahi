// Small line icons drawn inline (no icon font, no network). Usage: icon('plane').
const P = {
  plane: '<path d="M2.5 13.5l8-3.2L14 3.2c.4-.9 1.8-.7 1.9.3l.3 6.3 5.3 2.1c.8.3.8 1.5 0 1.8l-5.3 2.1-.3 3.7 2.1 1.4v1.3l-3.8-1-3.8 1v-1.3l2.1-1.4-.3-3.7-8-3.2z"/>',
  train: '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 10h14M9 16l-3 5M15 16l3 5M8.5 13h.01M15.5 13h.01"/>',
  bed: '<path d="M3 18V6M3 13h18v5M21 13a3 3 0 00-3-3h-7v3"/><circle cx="7" cy="10" r="1.6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  ticket: '<path d="M4 7h16v3a2 2 0 000 4v3H4v-3a2 2 0 000-4z"/><path d="M14 7v10" stroke-dasharray="2 2"/>',
  route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h7a3 3 0 000-6H9a3 3 0 010-6h7"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  food: '<path d="M7 3v8M4.5 3v5a2.5 2.5 0 005 0V3M7 11v10M17 21V3c-2.5 1.5-3.5 4-3.5 7h3.5"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 9h15M16 14h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 01-12 0zM12 17v4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5M3 16h18v3H3zM7 19v2M17 19v2"/><path d="M7.5 13.5h.01M16.5 13.5h.01"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  castle: '<path d="M4 21V9l2 1V7l2 1V5l2 1V4h4v2l2-1v3l2-1v3l2-1v12zM10 21v-4a2 2 0 014 0v4"/>',
  leaf: '<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15M5 19l7-7"/>',
  paw: '<circle cx="7" cy="9" r="1.8"/><circle cx="11" cy="6" r="1.8"/><circle cx="15" cy="7" r="1.8"/><circle cx="18" cy="11" r="1.8"/><path d="M8 17c0-3 2-5 4.5-5S17 14 17 17c0 2-2 3-4 2.5-1-.3-1.8-.3-2.8 0C9.5 19.8 8 19 8 17z"/>',
  temple: '<path d="M12 3l2 3h-4zM8 9h8l-1-3H9zM6 12h12l-2-3H8zM5 12v9h14v-9M10 21v-4a2 2 0 014 0v4"/>',
  brush: '<path d="M14 4l6 6-8 8-6-6zM6 12c-2 0-3 1.5-3 3.5S2 20 2 20s4.5.5 6-1 1-3.5 1-3.5"/>',
  bag: '<path d="M5 8h14l-1 13H6zM9 8V6a3 3 0 016 0v2"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  mountain: '<path d="M2 20l7-12 4 6 3-4 6 10z"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  minus: '<path d="M6 12h12"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  send: '<path d="M4 12l16-8-6 16-2.5-6.5z"/>',
  bus: '<rect x="5" y="3.5" width="14" height="14" rx="3"/><path d="M5 11h14M8 20.5v-3M16 20.5v-3"/><circle cx="8.5" cy="14.5" r=".9"/><circle cx="15.5" cy="14.5" r=".9"/>',
  home: '<path d="M4 11l8-6.5 8 6.5M6.5 9.5V19.5h11V9.5"/>',
  reel: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M3.5 8.5h17M8 3.5l2.5 5M13.5 3.5l2.5 5M10.5 12v5l4.5-2.5z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  close: '<path d="M7 7l10 10M17 7L7 17"/>',
  grip: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'
};
export const icon = (name, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name] || P.pin}</svg>`;

const CAT = { heritage: 'castle', nature: 'leaf', wildlife: 'paw', spiritual: 'temple', art: 'brush', shopping: 'bag', food: 'food', photography: 'camera', adventure: 'mountain' };
export const catIcon = cat => CAT[cat] || 'pin';
