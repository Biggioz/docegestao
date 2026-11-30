const paths = {
  oven: '<rect x="3" y="3" width="18" height="19" rx="2"/><path d="M3 8h18M7 5h.01M11 5h.01M15 5h.01"/><rect x="6" y="11" width="12" height="8" rx="1"/>',
  flame:
    '<path d="M12 2c4 6-1 6 3 10 1-2 2-3 3-4 6 10-1 15-6 14C3 21 2 14 8 8c0 4 2 5 3 5-3-5 1-7 1-11z"/>',
  edit: '<path d="m16 3 5 5M4 15 16 3l5 5L9 20l-6 1z"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/>',
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  'eye-off':
    '<path d="m3 3 18 18M9 5c6-2 11 5 13 7-1 2-2 3-4 4M6 6c-2 2-3 4-4 6 3 5 8 8 13 6M10 10a3 3 0 0 0 4 4"/>',
  cart: '<path d="M2 3h3l3 13h11l3-9H6M9 21h.01M18 21h.01"/>',
  chef: '<path d="M7 15a5 5 0 1 1 1-10 5 5 0 0 1 8 0 5 5 0 1 1 1 10v6H7zM7 17h10M12 11v6"/>',
  box: '<path d="m12 2 10 5v10l-10 5-10-5V7zM2 7l10 5 10-5M12 12v10M7 4.5l10 5"/>',
  book: '<path d="M12 5c-4-3-8-2-10-1v16c3-2 7-2 10 0 3-2 7-2 10 0V4c-3-1-7-2-10 1zM12 5v15M5 8h3M5 12h3M16 8h3M16 12h3"/>',
  wallet: '<path d="M20 8V4H4a2 2 0 0 0 0 4h17v12H4a2 2 0 0 1-2-2V6M16 12h6v4h-6z"/>',
  sparkle: '<path d="m12 2 2.8 7.2L22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8zM20 2v4M18 4h4"/>',
  calendar:
    '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3M14 15h3"/>',
  users:
    '<circle cx="9" cy="7" r="4"/><path d="M1 21v-3c0-5 16-5 16 0v3M17 3a4 4 0 0 1 0 8M20 14c2 1 3 2 3 5v2"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 6 6"/>',
  bell: '<path d="M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zM10 21h4M12 1v2"/>',
  settings:
    '<path d="m9 2-1 3-3 1-3 3 2 3-1 4 3 3h4l2 3 3-2 4-1 2-4-2-3V8l-3-2-2-4z"/><circle cx="12" cy="12" r="3"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9 8a3 3 0 1 1 5 3c-2 1-2 2-2 3M12 18h.01"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  check: '<path d="m5 12 4 4L20 5"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  alert: '<path d="m12 2 11 19H1zM12 8v6M12 18h.01"/>',
  camera: '<path d="M8 5 6 8H2v13h20V8h-4l-2-3z"/><circle cx="12" cy="14" r="4"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  receipt: '<path d="M5 2 8 4l4-2 4 2 3-2v20l-3-2-4 2-4-2-3 2zM8 8h8M8 12h8M8 16h4"/>',
  trend: '<path d="m2 18 7-7 4 4 9-11M15 4h7v7"/>',
  leaf: '<path d="M21 3C5 1 1 10 6 16c6 5 15 1 15-13zM3 21 16 8"/>',
  logout: '<path d="M9 3H3v18h6M8 12h14m-5-5 5 5-5 5"/>',
  shield: '<path d="m12 2 9 4v7c0 5-9 9-9 9s-9-4-9-9V6zM8 12l3 3 5-6"/>',
  cupcake:
    '<path d="M5 12h14l-2 10H7zM5 12a4 4 0 0 1 1-8 4 4 0 0 1 8-1 4 4 0 1 1 5 9M9 15l1 4M15 15l-1 4M10 1h.01"/>',
};
export function icon(name, cls = '') {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[name] || paths.sparkle}</svg>`;
}
