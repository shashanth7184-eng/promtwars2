const PATHS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  alert: '<path d="M12 3 L22 20 H2 Z"/><path d="M12 10 V14"/><path d="M12 17.5v.5"/>',
  box: '<path d="M3 8 L12 3 L21 8 V16 L12 21 L3 16 Z"/><path d="M3 8 L12 13 L21 8"/><path d="M12 13 V21"/>',
  truck: '<path d="M2 6 H14 V16 H2 Z"/><path d="M14 9 H19 L22 13 V16 H14 Z"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4a3 3 0 0 1 6 0"/><path d="M8.5 11h7M8.5 15h5"/>',
  pin: '<path d="M12 21 C12 21 5 14.5 5 9.5 A7 7 0 0 1 19 9.5 C19 14.5 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="10" y="10" width="4" height="4"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M4 12.5 L10 18 L20 6.5"/>',
  x: '<path d="M5 5 L19 19M19 5 L5 19"/>',
  play: '<path d="M7 4 L20 12 L7 20 Z"/>',
  download: '<path d="M12 3v12"/><path d="M6 10l6 6 6-6"/><path d="M4 21h16"/>',
  shield: '<path d="M12 3 L20 6 V12 C20 17 16.5 20.5 12 22 C7.5 20.5 4 17 4 12 V6 Z"/>',
};

export function icon(name, cls = "icon") {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || PATHS.grid}</svg>`;
}
