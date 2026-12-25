// Everything is saved on this device only, in localStorage.
const KEY = 'glasseshub.v1';

export const MODES = ['movies', 'games', 'work', 'travel'];
const SAFE_SCHEMES = ['http:', 'https:', 'steam:', 'battlenet:', 'com.epicgames.launcher:', 'spotify:', 'steamlink:', 'xbox:', 'discord:', 'zoommtg:', 'msteams:', 'slack:', 'mailto:', 'music:', 'musics:', 'web+disneyplus:'];

export const isWindows = /Windows/.test(navigator.userAgent);
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const uid = () => Math.random().toString(36).slice(2, 10);

// Turns whatever someone pasted into a safe link, or '' if it isn't allowed.
export function cleanUrl(input) {
  let text = String(input || '').trim();
  if (!text) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text) || /^[a-z0-9.-]+:\d+(\/|$)/i.test(text)) text = 'https://' + text;
  try {
    const url = new URL(text);
    if (!SAFE_SCHEMES.includes(url.protocol)) return '';
    if (/^https?:$/.test(url.protocol) && !/\.|^localhost$/.test(url.hostname)) return '';
    return url.href;
  } catch { return ''; }
}

export function nameFromUrl(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return u.protocol.slice(0, -1);
    const parts = u.hostname.replace(/^(www|app|play|m|web)\./, '').split('.');
    const name = parts.length > 1 ? parts[parts.length - 2] : parts[0];
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch { return 'Link'; }
}

const t = (name, url, win) => ({ id: uid(), name, url, ...(win && { win }) });

function defaultTiles() {
  return {
    movies: [
      t('Netflix', 'https://www.netflix.com'), t('YouTube', 'https://www.youtube.com'), t('Disney+', 'https://www.disneyplus.com'),
      t('Max', 'https://www.hbomax.com'), t('Prime Video', 'https://www.primevideo.com'), t('Hulu', 'https://www.hulu.com'),
      t('Apple TV+', 'https://tv.apple.com'), t('Peacock', 'https://www.peacocktv.com'), t('Paramount+', 'https://www.paramountplus.com'),
      t('Crunchyroll', 'https://www.crunchyroll.com'), t('Tubi', 'https://tubitv.com'), t('Twitch', 'https://www.twitch.tv'),
    ],
    games: [
      t('Steam', 'https://store.steampowered.com', 'steam://open/bigpicture'),
      t('Battle.net', 'https://shop.battle.net', 'battlenet://'),
      t('Epic Games', 'https://store.epicgames.com', 'com.epicgames.launcher://apps'),
      t('GeForce NOW', 'https://play.geforcenow.com'), t('Xbox Cloud', 'https://www.xbox.com/play'), t('Amazon Luna', 'https://luna.amazon.com'),
    ],
    work: [
      t('Gmail', 'https://mail.google.com'), t('Calendar', 'https://calendar.google.com'), t('Drive', 'https://drive.google.com'),
      t('Outlook', 'https://outlook.live.com'), t('Office', 'https://www.office.com'), t('GitHub', 'https://github.com'),
    ],
    travel: [
      t('Maps', 'https://www.google.com/maps'), t('Flights', 'https://www.google.com/travel/flights'), t('Translate', 'https://translate.google.com'),
      t('Spotify', 'https://open.spotify.com'), t('Apple Music', 'https://music.apple.com'), t('Podcasts', 'https://podcasts.apple.com'),
    ],
  };
}

function defaults() {
  return {
    settings: { text: 1, tile: 1, margin: 4, layout: 'grid', accent: '#ffd60a', dim: 0, hour12: true, unit: 'fahrenheit', idle: 5, subscale: 1, focusMin: 25, breakMin: 5, slideSec: 8, glow: true },
    mode: 'movies', location: null, welcomed: false, tiles: defaultTiles(), notes: '', todos: [], library: [],
  };
}

const num = (v, min, max, fallback) => (Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : fallback);
const str = (v, max) => String(v ?? '').slice(0, max);

// Used for both saved data and imported backups, so nothing unexpected gets in.
export function normalize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const s = raw.settings || {};
  const ranges = { text: [0.8, 1.8], tile: [0.7, 1.8], margin: [0, 12], dim: [0, 80], idle: [0, 60], subscale: [0.7, 2.5], focusMin: [1, 180], breakMin: [1, 60], slideSec: [2, 120] };
  for (const [k, [min, max]] of Object.entries(ranges)) d.settings[k] = num(s[k], min, max, d.settings[k]);
  if (['grid', 'row', 'list'].includes(s.layout)) d.settings.layout = s.layout;
  if (/^#[0-9a-f]{6}$/i.test(s.accent)) d.settings.accent = s.accent;
  if (typeof s.hour12 === 'boolean') d.settings.hour12 = s.hour12;
  if (typeof s.glow === 'boolean') d.settings.glow = s.glow;
  if (['fahrenheit', 'celsius'].includes(s.unit)) d.settings.unit = s.unit;
  if (MODES.includes(raw.mode)) d.mode = raw.mode;
  d.welcomed = !!raw.welcomed;
  const loc = raw.location;
  if (loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lon)) d.location = { lat: loc.lat, lon: loc.lon, name: str(loc.name, 60) };
  for (const mode of MODES) {
    const list = raw.tiles?.[mode];
    if (!Array.isArray(list)) continue;
    d.tiles[mode] = list.slice(0, 100).flatMap((x) => {
      const url = cleanUrl(x?.url);
      if (!url) return [];
      const win = cleanUrl(x.win);
      return [{ id: uid(), name: str(x.name, 40) || nameFromUrl(url), url, ...(win && { win }) }];
    });
  }
  if (Array.isArray(raw.library)) d.library = raw.library.slice(0, 200).flatMap((x) => { const url = cleanUrl(x?.url); return url.startsWith('https:') ? [{ name: str(x.name, 60) || nameFromUrl(url), url }] : []; });
  d.notes = str(raw.notes, 100000);
  if (Array.isArray(raw.todos)) d.todos = raw.todos.slice(0, 500).map((x) => ({ id: uid(), text: str(x?.text, 300), done: !!x?.done }));
  return d;
}

function load() {
  try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return defaults(); }
}

export const state = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private browsing or full storage */ }
}

export function replaceState(next) {
  Object.assign(state, normalize(next));
  save();
}

export const resetTiles = () => { state.tiles = defaultTiles(); save(); };

// Desktop apps a tile can open instead of the website. A web page cannot detect what is
// installed, so this is your choice, kept per device (not part of backups).
export const APPS = [
  ['steam', 'Steam', 'store.steampowered.com', 'steam://open/bigpicture', true],
  ['battlenet', 'Battle.net', 'shop.battle.net', 'battlenet://', true],
  ['epic', 'Epic Games', 'store.epicgames.com', 'com.epicgames.launcher://apps', true],
  ['applemusic', 'Apple Music', 'music.apple.com', 'musics://music.apple.com', false],
  ['disney', 'Disney+', 'www.disneyplus.com', 'web+disneyplus://', false],
  ['spotify', 'Spotify', 'open.spotify.com', 'spotify:', false],
];
const APPS_KEY = 'glasseshub.apps';
export const appChoices = () => {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(APPS_KEY)) || {}; } catch { /* use defaults */ }
  return Object.fromEntries(APPS.map(([id, , , , on]) => [id, typeof saved[id] === 'boolean' ? saved[id] : on]));
};
export function setAppChoice(id, on) {
  try { localStorage.setItem(APPS_KEY, JSON.stringify({ ...appChoices(), [id]: on })); } catch { /* ignore */ }
}

// Where a tile should go on this device. iPhone and iPad pick the app themselves for web links.
export function targetOf(tile) {
  if (!isWindows) return tile.url;
  const choices = appChoices();
  let host = '';
  try { host = new URL(tile.url).hostname; } catch { /* not a web link */ }
  const known = APPS.find(([, , h, link]) => h === host || (tile.win && link.split(':')[0] === tile.win.split(':')[0]));
  if (known) return choices[known[0]] ? tile.win || known[3] : tile.url;
  return tile.win || tile.url;
}
