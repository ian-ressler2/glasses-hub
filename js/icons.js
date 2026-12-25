// Original line icons on a 24×24 grid.
const P = {
  home: 'M4 11l8-7 8 7M6 10v10h4v-6h4v6h4V10',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8 5v14M16 5v14',
  photos: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9h.01',
  work: 'M12 8v5l3 2M12 4a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 2h6',
  glasses: 'M3 13a4 3.5 0 1 0 8 0 4 3.5 0 1 0-8 0M13 13a4 3.5 0 1 0 8 0 4 3.5 0 1 0-8 0M11 13q1-1.5 2 0M3 13l2-7M21 13l-2-7',
  settings: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4M4 12h13M20 12h0',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  check: 'M5 12l5 5 9-10',
  close: 'M6 6l12 12M18 6L6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  back10: 'M9 4L5 8l4 4M5 8h8a6 6 0 1 1-6 7',
  fwd30: 'M15 4l4 4-4 4M19 8h-8a6 6 0 1 0 6 7',
  prev: 'M6 5v14M19 5L9 12l10 7z',
  next: 'M18 5v14M5 5l10 7-10 7z',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  folder: 'M3 6h6l2 3h10v10H3z',
  captions: 'M3 5h18v14H3zM7 14h4M13 14h4M7 10h2M11 10h6',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  shuffle: 'M4 6h3l10 12h3M4 18h3l3-4M14 10l3-4h3M18 4l2 2-2 2M18 16l2 2-2 2',
  pin: 'M12 21s7-6 7-12a7 7 0 1 0-14 0c0 6 7 12 7 12M12 9h.01',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  upload: 'M12 16V5M7 9l5-5 5 5M5 20h14',
  remote: 'M8 2h8v20H8zM12 7h.01M12 12h.01M12 17h.01',
  screen: 'M3 4h18v12H3zM8 20h8M12 16v4',
  reset: 'M5 12a7 7 0 1 0 2-5L4 10M4 4v6h6',
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
  game: 'M7 8h10a5 5 0 0 1 4 8c-1 2-3 2-5-1H8c-2 3-4 3-5 1a5 5 0 0 1 4-8M8 10v4M6 12h4M16 11h.01M18 13h.01',
  briefcase: 'M3 8h18v12H3zM9 8V4h6v4M3 13h18',
  plane: 'M21 3L3 11l7 3 3 7zM10 14l5-5',
};

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', P[name] || P.plus);
  svg.append(path);
  return svg;
}
