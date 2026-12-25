import { state, save, replaceState, resetTiles, cleanUrl, nameFromUrl, uid, MODES, isWindows, isIOS, APPS, appChoices, setAppChoice, targetOf } from './store.js';
import { mediaView, mountPlayer, placeEmbed, parseEmbed, playEmbed, pauseEmbed, toggleEmbed, skipEmbed, hasEmbed, hasRemote, onEmbedStart } from './embeds.js';
import { h, button, iconButton, toast, sheet, confirmSheet, moveFocus, clockText, isBusy } from './ui.js';
import { icon } from './icons.js';
import { getPlayer, getSlideshow, recentVideos } from './media.js';
import { workView, tick as timerTick } from './work.js';
import { weather, useMyLocation, searchCity } from './weather.js';
import { glassesView, remoteView, onRemote } from './glasses.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const MODE_NAMES = { movies: 'Movies', games: 'Games', work: 'Work', travel: 'Travel' };
const MODE_ICONS = { movies: 'film', games: 'game', work: 'briefcase', travel: 'plane' };
const SECTIONS = { home: ['Home', 'home'], media: ['Media', 'captions'], player: ['Files', 'folder'], photos: ['Photos', 'photos'], desk: ['Focus', 'work'], glasses: ['Glasses', 'glasses'], settings: ['Settings', 'settings'] };
let editing = false;
let remoteNavigation = false;
let lastWeather = null;

const route = () => location.hash.slice(1) || 'home';
const go = (name) => { if (route() === name) render(); else location.hash = name; };
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const transition = (fn) => {
  if (document.startViewTransition && !reducedMotion.matches && document.visibilityState === 'visible') document.startViewTransition(fn);
  else fn();
};

// One tap for larger text and tiles, kept further from the edges of the lenses.
function fit(text, tile, margin) {
  Object.assign(state.settings, { text, tile, margin });
  save();
  applySettings();
  render();
}

function applySettings() {
  const s = state.settings;
  const root = document.documentElement.style;
  root.setProperty('--scale', s.text);
  root.setProperty('--tile', s.tile);
  root.setProperty('--margin', s.margin);
  root.setProperty('--accent', s.accent);
  root.setProperty('--subscale', s.subscale);
  document.documentElement.classList.toggle('no-glow', !s.glow);
  $('dim').style.opacity = s.dim / 100;
}

// ---------- header and dock ----------
function renderChrome() {
  $('modes').replaceChildren(...MODES.map((m) => button(MODE_NAMES[m], () => setMode(m), { 'aria-current': route() === 'home' && state.mode === m ? 'page' : 'false' })));
  $('dock').replaceChildren(...Object.entries(SECTIONS).map(([id, [name, glyph]]) =>
    h('button', { type: 'button', onclick: () => go(id), 'aria-current': route() === id ? 'page' : 'false', 'aria-label': name }, icon(glyph), h('span', {}, name))));
  const remote = route() === 'remote';
  $('top').hidden = remote;
  $('dock').hidden = remote;
}

function setMode(mode) {
  state.mode = mode;
  editing = false;
  save();
  if (route() === 'home') transition(render); else go('home');
}

function updateClock() {
  const now = new Date();
  $('clock').textContent = clockText(now, state.settings.hour12);
  if (!$('ambient').hidden) $('ambient-time').textContent = $('clock').textContent;
}

async function updateWeather(force) {
  const chip = $('weather');
  if (!state.location) { chip.replaceChildren(icon('pin')); chip.title = 'Set location'; chip.setAttribute('aria-label', 'Set location'); lastWeather = null; return; }
  const w = lastWeather = await weather(force);
  chip.textContent = w ? `${w.icon} ${w.temp}°` : 'Offline';
  chip.title = w ? `${state.location.name}: ${w.text}, feels ${w.feels}°, high ${w.high}°, low ${w.low}°${w.stale ? ' (saved)' : ''}` : 'Weather unavailable';
  chip.setAttribute('aria-label', chip.title);
  $('ambient-info').textContent = w ? `${w.icon} ${w.temp}° ${w.text}` : '';
  const line = $('hero-line');
  if (line) line.textContent = heroLine();
}
$('search').append(icon('search'));
$('search').addEventListener('click', () => openPalette());
$('weather').addEventListener('click', () => {
  if (!state.location) return go('settings');
  updateWeather(true).then(() => toast($('weather').title, 5000));
});

// ---------- home ----------
const hue = (name) => [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
const hostOf = (url) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : 'Desktop app'; } catch { return ''; } };
const badge = (name) => h('span', { class: 'badge', 'aria-hidden': 'true' }, [...name][0]?.toUpperCase() || '?');

// A tile that points at one video or playlist plays inside the app.
function playHere(tile) {
  const embed = parseEmbed(tile.url);
  if (!embed) return false;
  go('media');
  playEmbed(embed, tile.name);
  return true;
}

function openTile(tile) {
  if (playHere(tile)) return;
  const href = targetOf(tile);
  if (!/^https?:/.test(href) || remoteNavigation) location.assign(href);
  else window.open(href, '_blank', 'noopener,noreferrer');
}

function tileElement(tile, i, list) {
  const href = targetOf(tile);
  const web = /^https?:/.test(href);
  const face = [badge(tile.name), h('span', { class: 'tile-name' }, h('b', {}, tile.name), h('small', {}, hostOf(href)))];
  const attrs = { class: 'btn tile', style: `--hue:${hue(tile.name)}` };
  const wrap = { class: 'tile-wrap', style: `--i:${Math.min(i, 16)}` };
  if (!editing) {
    return h('div', wrap, h('a', {
      ...attrs, href, ...(web && { target: '_blank', rel: 'noopener noreferrer' }),
      // A command from the laptop remote cannot open new tabs, so use this window.
      onclick: (e) => {
        if (playHere(tile)) e.preventDefault();
        else if (remoteNavigation && web) { e.preventDefault(); location.assign(href); }
      },
    }, ...face));
  }
  const move = (d) => () => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    save();
    render();
    view.querySelectorAll('.tile-wrap')[j]?.querySelector(d < 0 ? '[data-move="-1"]' : '[data-move="1"]')?.focus();
  };
  return h('div', wrap,
    button(face, () => tileForm(tile), attrs),
    h('div', { class: 'tile-tools' },
      iconButton('left', `Move ${tile.name} earlier`, move(-1), { 'data-move': '-1' }),
      iconButton('trash', `Remove ${tile.name}`, () => removeTile(list, i)),
      iconButton('right', `Move ${tile.name} later`, move(1), { 'data-move': '1' })));
}

// Removing is instant, with Undo, instead of asking first.
function removeTile(list, i) {
  const [gone] = list.splice(i, 1);
  save();
  render();
  toast(`Removed ${gone.name}`, 6000, { label: 'Undo', run: () => { list.splice(i, 0, gone); save(); render(); } });
}

function tileForm(tile, preset = '') {
  const link = h('input', { value: tile?.url || preset, placeholder: 'netflix.com', required: true, inputmode: 'url', autocapitalize: 'off', autocomplete: 'off' });
  const name = h('input', { value: tile?.name || '', placeholder: 'Filled in from the link', maxlength: 40 });
  const win = h('input', { value: tile?.win || '', placeholder: 'e.g. steam://open/bigpicture', autocapitalize: 'off', autocomplete: 'off' });
  const list = state.tiles[state.mode];
  let close;
  const form = h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const url = cleanUrl(link.value);
      if (!url) return toast('That does not look like a link. Try something like youtube.com');
      const app = cleanUrl(win.value);
      if (win.value.trim() && !app) return toast('That app link type is not supported.');
      const next = { id: tile?.id || uid(), name: name.value.trim() || nameFromUrl(url), url, ...(app && { win: app }) };
      const at = list.findIndex((x) => x.id === tile?.id);
      if (at >= 0) list[at] = next; else list.push(next);
      save();
      close();
      render();
      toast(at >= 0 ? `Saved ${next.name}` : `Added ${next.name}`);
    },
  },
    h('label', { class: 'setting' }, 'Link', link),
    h('label', { class: 'setting' }, 'Name (optional)', name),
    h('label', { class: 'setting' }, 'On Windows, open this app instead (optional)', win),
    h('div', { class: 'row end' }, button('Cancel', () => close()), h('button', { type: 'submit', class: 'primary' }, 'Save')));
  close = sheet(tile ? `Edit ${tile.name}` : `Add to ${MODE_NAMES[state.mode]}`, form);
  link.focus();
}

const greeting = () => { const hr = new Date().getHours(); return hr < 5 ? 'Good night' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening'; };
function heroLine() {
  const date = new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  return lastWeather ? `${date}  ·  ${lastWeather.text} ${lastWeather.temp}°, high ${lastWeather.high}°  ·  ${state.location.name}` : date;
}

const action = (glyph, title, sub, run) => h('button', { type: 'button', class: 'action', onclick: run }, icon(glyph), h('span', {}, title, h('small', {}, sub)));

function homeView() {
  const list = state.tiles[state.mode];
  const recent = recentVideos()[0];
  const actions = {
    movies: [recent && action('play', 'Continue watching', recent.name, () => go('player')), action('folder', 'Play a file', 'Video or music on this device', () => go('player')), action('photos', 'Photo slideshow', 'Big-screen memories', () => go('photos'))],
    games: [action('screen', 'Picture tests', 'Edges, sharpness, colour', () => go('glasses')), !isIOS && action('remote', 'Laptop as remote', 'Play on the glasses, steer from here', () => go('glasses'))],
    work: [action('work', 'Focus timer', 'Timer, to-do list and notes', () => go('desk'))],
    travel: [action('folder', 'Offline files', 'Works without internet', () => go('player')), action('photos', 'Photo slideshow', 'From this device', () => go('photos'))],
  }[state.mode].filter(Boolean);

  return h('div', { class: `layout-${state.settings.layout}${editing ? ' editing' : ''}` },
    h('div', { class: 'page-head hero' },
      h('div', {}, h('p', { class: 'eyebrow', id: 'hero-line' }, heroLine()), h('h1', {}, greeting())),
      h('button', { type: 'button', class: 'search-btn', onclick: openPalette }, icon('search'), 'Search or paste a link', h('kbd', {}, '/'))),
    !state.welcomed && h('div', { class: 'card', style: 'margin-bottom:1rem' },
      h('h2', {}, 'Welcome to Glasses Hub'),
      h('p', { class: 'muted' }, 'Allow your location or type a city to get local weather. Everything stays on this device.'),
      h('div', { class: 'row' },
        iconButton('pin', 'Use my location', async () => { if (await useMyLocation()) { state.welcomed = true; save(); await updateWeather(true); render(); } }, { class: 'primary' }, true),
        button('Type a city', () => { state.welcomed = true; save(); go('settings'); }),
        button('Not now', () => { state.welcomed = true; save(); render(); }, { class: 'ghost' }))),
    h('div', { class: 'section-head', style: 'margin-top:0' },
      h('h2', { class: 'row' }, icon(MODE_ICONS[state.mode]), MODE_NAMES[state.mode]),
      iconButton(editing ? 'check' : 'edit', editing ? 'Done' : 'Edit', () => { editing = !editing; render(); }, { 'aria-pressed': String(editing) }, true)),
    h('div', { class: 'tiles' },
      list.map((tile, i) => tileElement(tile, i, list)),
      h('div', { class: 'tile-wrap', style: `--i:${Math.min(list.length, 16)}` }, h('button', { type: 'button', class: 'tile tile-add', style: '--hue:220', onclick: () => tileForm() }, icon('plus'), h('span', {}, 'Add a link')))),
    h('div', { class: 'section-head' }, h('h2', {}, 'Jump in')),
    h('div', { class: 'actions' }, actions));
}

// ---------- search / command palette ----------
function openPalette() {
  const everything = () => [
    ...MODES.flatMap((m) => state.tiles[m].map((t) => ({ label: t.name, hint: MODE_NAMES[m], mark: badge(t.name), hue: hue(t.name), run: () => openTile(t) }))),
    ...Object.entries(SECTIONS).map(([id, [name, glyph]]) => ({ label: name, hint: 'Screen', mark: icon(glyph), run: () => go(id) })),
    ...MODES.map((m) => ({ label: `${MODE_NAMES[m]} mode`, hint: 'Mode', mark: icon(MODE_ICONS[m]), run: () => setMode(m) })),
    { label: 'Dim the screen', hint: 'Action', mark: icon('down'), run: () => dim(20) },
    { label: 'Brighten the screen', hint: 'Action', mark: icon('up'), run: () => dim(-20) },
  ];
  const input = h('input', { placeholder: 'Search apps, screens and actions, or paste a link', 'aria-label': 'Search', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'go' });
  const results = h('ul', { class: 'list results' });
  let shown = [];
  let active = 0;
  let close;
  const run = (item) => { close(); item.run(); };
  const mark = () => results.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('active', i === active); if (i === active) b.scrollIntoView({ block: 'nearest' }); });
  function draw() {
    const q = input.value.trim().toLowerCase();
    const seen = new Set();
    shown = everything().filter((x) => x.label.toLowerCase().includes(q) && !seen.has(x.label) && seen.add(x.label))
      .sort((a, b) => b.label.toLowerCase().startsWith(q) - a.label.toLowerCase().startsWith(q)).slice(0, 30);
    const url = /[.:]/.test(q) && !/\s/.test(q) ? cleanUrl(input.value) : '';
    if (url) shown.unshift({ label: `Add ${nameFromUrl(url)} to ${MODE_NAMES[state.mode]}`, hint: 'New tile', mark: icon('plus'), run: () => tileForm(null, url) });
    active = 0;
    results.replaceChildren(...(shown.length ? shown.map((item) => h('li', {}, h('button', { type: 'button', style: item.hue !== undefined ? `--hue:${item.hue}` : null, onclick: () => run(item) }, item.mark, h('span', {}, item.label), h('small', {}, item.hint)))) : [h('li', { class: 'muted' }, 'Nothing found.')]));
    mark();
  }
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); active = (active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % (shown.length || 1); mark(); }
    if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) run(shown[active]); }
  });
  close = sheet('Search', h('div', { class: 'card', style: 'background:none;border:0;padding:0;min-height:0' }, input, results), { className: 'palette' });
  draw();
  input.focus();
}

// ---------- settings ----------
function settingsView() {
  const s = state.settings;
  const set = (key, value) => { s[key] = value; save(); applySettings(); };
  const slider = (key, label, min, max, step, show) => {
    const out = h('output', {}, show(s[key]));
    const input = h('input', { type: 'range', min, max, step, value: s[key], 'aria-label': label });
    const paint = () => input.style.setProperty('--p', `${((input.value - min) / (max - min)) * 100}%`);
    input.addEventListener('input', () => { set(key, +input.value); out.textContent = show(s[key]); paint(); });
    paint();
    return h('label', { class: 'setting' }, h('span', {}, label, out), input);
  };
  const choice = (key, label, options, after) => {
    const group = h('div', { class: 'seg', role: 'group', 'aria-label': label });
    const draw = () => group.replaceChildren(...options.map(([v, text]) => button(text, () => { set(key, v); draw(); group.querySelector('[aria-pressed="true"]').focus(); after?.(); }, { 'aria-pressed': String(s[key] === v) })));
    draw();
    return h('div', { class: 'setting' }, h('span', {}, label), group);
  };
  const toggle = (key, label) => {
    const btn = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(s[key]) }, h('span', {}, label), h('i', {}));
    btn.addEventListener('click', () => { set(key, !s[key]); btn.setAttribute('aria-checked', String(s[key])); });
    return btn;
  };
  const percent = (v) => `${Math.round(v * 100)}%`;
  const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Highlight colour' });
  const drawSwatches = () => swatches.replaceChildren(...[['#ffd60a', 'Yellow'], ['#64d2ff', 'Blue'], ['#30d158', 'Green'], ['#ff9f0a', 'Orange'], ['#ff6fb5', 'Pink'], ['#bf9bff', 'Violet'], ['#ffffff', 'White']]
    .map(([v, name]) => button('', () => { set('accent', v); drawSwatches(); swatches.querySelector('[aria-pressed="true"]').focus(); }, { style: `--c:${v}`, 'aria-label': name, title: name, 'aria-pressed': String(s.accent === v) })));
  drawSwatches();

  const results = h('div', { class: 'row' });
  const city = h('input', { class: 'grow', placeholder: 'City name', 'aria-label': 'City name' });
  const picked = async () => { await updateWeather(true); render(); };

  const file = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async () => {
      try {
        const data = JSON.parse(await file.files[0].text());
        if (data?.app !== 'glasses-hub') throw new Error('not a backup');
        confirmSheet('Import backup?', 'This replaces the tiles, settings, notes and tasks on this device.', 'Import', () => {
          replaceState(data.data);
          applySettings();
          updateWeather(true);
          render();
          toast('Backup imported');
        });
      } catch { toast('That file is not a Glasses Hub backup.'); }
      finally { file.value = ''; }
    },
  });

  function exportBackup() {
    const json = JSON.stringify({ app: 'glasses-hub', version: 1, data: state }, null, 2);
    const name = `glasses-hub-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const share = new File([json], name, { type: 'application/json' });
    if (isIOS && navigator.canShare?.({ files: [share] })) { navigator.share({ files: [share] }).catch(() => {}); return; }
    const a = h('a', { href: URL.createObjectURL(share), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return h('div', {},
    h('div', { class: 'page-head' }, h('div', {}, h('p', { class: 'eyebrow' }, 'Saved on this device'), h('h1', {}, 'Settings'))),
    h('div', { class: 'cols' },
      h('div', { class: 'card' }, h('h3', {}, 'Size and layout'),
        slider('text', 'Text size', 0.8, 1.8, 0.05, percent),
        slider('tile', 'Tile size', 0.7, 1.8, 0.05, percent),
        slider('margin', 'Edge margin', 0, 12, 1, (v) => `${v}%`),
        choice('layout', 'Tile layout', [['grid', 'Grid'], ['row', 'Row'], ['list', 'List']]),
        h('p', { class: 'muted' }, 'Hard to read, or edges cut off in the glasses?'),
        h('div', { class: 'row' }, button('Fit for glasses', () => fit(1.25, 1.15, 7), { class: 'primary' }), button('Standard size', () => fit(1, 1, 4), { class: 'ghost' }))),
      h('div', { class: 'card' }, h('h3', {}, 'Comfort and style'),
        slider('dim', 'Night dimming', 0, 80, 5, (v) => `${v}%`),
        h('div', { class: 'setting' }, h('span', {}, 'Highlight colour'), swatches),
        toggle('glow', 'Colour glow behind the page'),
        choice('idle', 'Drifting clock after', [[0, 'Off'], [2, '2 min'], [5, '5 min'], [15, '15 min']])),
      h('div', { class: 'card' }, h('h3', {}, 'Clock and weather'),
        choice('hour12', 'Clock', [[true, '12 hour'], [false, '24 hour']], updateClock),
        choice('unit', 'Temperature', [['fahrenheit', '°F'], ['celsius', '°C']], () => updateWeather(true)),
        h('p', {}, state.location ? `Location: ${state.location.name}` : 'No location set.'),
        h('div', { class: 'row' }, iconButton('pin', 'Use my location', async () => { if (await useMyLocation()) picked(); }, {}, true),
          state.location && button('Forget', () => { state.location = null; save(); picked(); }, { class: 'ghost' })),
        h('form', { class: 'row', onsubmit: async (e) => {
          e.preventDefault();
          if (!city.value.trim()) return;
          const found = await searchCity(city.value.trim());
          results.replaceChildren(...(found.length ? found.map((r) => button(r.label, () => { r.choose(); picked(); })) : [h('p', {}, 'No matches.')]));
        } }, city, h('button', { type: 'submit' }, 'Search')),
        results,
        h('p', { class: 'muted' }, 'Weather data by Open-Meteo.com (CC BY 4.0).')),
      isWindows && h('div', { class: 'card' }, h('h3', {}, 'Apps on this computer'),
        h('p', { class: 'muted' }, 'Turn on the ones you have installed and their tiles open the app. Off opens the website.'),
        APPS.map(([id, label]) => {
          const btn = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(appChoices()[id]) }, h('span', {}, label), h('i', {}));
          btn.addEventListener('click', () => { const on = !appChoices()[id]; setAppChoice(id, on); btn.setAttribute('aria-checked', String(on)); });
          return btn;
        })),
      h('div', { class: 'card' }, h('h3', {}, 'Move to another device'),
        h('p', { class: 'muted' }, 'Export a backup, send it to your other device (AirDrop, email, Drive), then import it there. It includes notes, tasks and saved location.'),
        h('div', { class: 'row' }, iconButton('download', 'Export', exportBackup, {}, true), iconButton('upload', 'Import', () => file.click(), {}, true)),
        iconButton('reset', 'Restore default tiles', () => confirmSheet('Restore default tiles?', 'Your own tiles will be replaced.', 'Restore', () => { resetTiles(); toast('Default tiles restored'); }), { class: 'ghost' }, true),
        file)));
}

// ---------- router ----------
const VIEWS = {
  home: homeView,
  player: () => getPlayer().view(),
  media: mediaView,
  photos: () => getSlideshow().root,
  desk: workView,
  glasses: glassesView,
  settings: settingsView,
  remote: remoteView,
};

function render() {
  const name = VIEWS[route()] ? route() : 'home';
  const scroll = view.dataset.route === name ? view.scrollTop : 0;
  view.dataset.route = name;
  const screenKey = `${name}:${name === 'home' ? state.mode : ''}`;
  view.classList.toggle('enter', view.dataset.key !== screenKey);
  view.dataset.key = screenKey;
  renderChrome();
  view.replaceChildren(VIEWS[name]());
  placeEmbed(name === 'media', name === 'remote');
  view.scrollTop = scroll;
}
window.addEventListener('hashchange', () => transition(() => {
  editing = false;
  document.querySelector('.pattern')?.close();
  document.querySelector('dialog')?.shut();
  if (route() !== 'photos') getSlideshow().stop();
  render();
  view.querySelector('.tile, .stage, button, a')?.focus({ preventScroll: true });
}));

// The page light and tile sheen follow whatever you point at or focus.
const lightUp = (el) => {
  const tile = el.closest?.('.tile:not(.tile-add)');
  if (tile) document.documentElement.style.setProperty('--glow-hue', tile.style.getPropertyValue('--hue'));
};
document.addEventListener('focusin', (e) => lightUp(e.target));
document.addEventListener('pointerover', (e) => lightUp(e.target));
view.addEventListener('pointermove', (e) => {
  const tile = e.target.closest('.tile');
  if (!tile) return;
  const r = tile.getBoundingClientRect();
  tile.style.setProperty('--mx', `${e.clientX - r.left}px`);
  tile.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });

// Swipe sideways on the home screen to change mode.
let swipe = null;
view.addEventListener('touchstart', (e) => { swipe = route() === 'home' && !e.target.closest('.layout-row .tiles') ? e.touches[0] : null; }, { passive: true });
view.addEventListener('touchend', (e) => {
  if (!swipe) return;
  const dx = e.changedTouches[0].clientX - swipe.clientX;
  const dy = e.changedTouches[0].clientY - swipe.clientY;
  swipe = null;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) cycleMode(dx < 0 ? 1 : -1);
}, { passive: true });

// Paste a link anywhere on the home screen to add it.
document.addEventListener('paste', (e) => {
  if (route() !== 'home' || e.target.closest('input, textarea, dialog')) return;
  const url = cleanUrl(e.clipboardData.getData('text'));
  if (url) tileForm(null, url);
});

// ---------- input: keyboard, gamepad, remote ----------
function dim(by) {
  state.settings.dim = Math.min(80, Math.max(0, state.settings.dim + by));
  save();
  applySettings();
  toast(`Dimming ${state.settings.dim}%`, 1200);
}

function back() {
  const dialog = document.querySelector('dialog');
  if (dialog) return dialog.shut();
  const overlay = document.querySelector('.pattern');
  if (overlay) return overlay.close();
  if (route() === 'player' && getPlayer().stage.classList.contains('full')) return getPlayer().fullscreen();
  if (route() === 'photos' && getSlideshow().stage.classList.contains('full')) return getSlideshow().fullscreen();
  if (editing) { editing = false; return render(); }
  if (route() !== 'home') go('home');
}

function cycleMode(d) {
  setMode(MODES[(MODES.indexOf(state.mode) + d + MODES.length) % MODES.length]);
}

function command(cmd) {
  wake();
  // Arrows seek or change photo while the picture itself is selected.
  const active = document.activeElement;
  const onStage = active?.classList.contains('stage') || (document.querySelector('.stage.full') && active === document.body);
  if (onStage && route() === 'player') {
    getPlayer().poke();
    if (cmd === 'left') return getPlayer().skip(-10);
    if (cmd === 'right') return getPlayer().skip(30);
    if (cmd === 'ok') return getPlayer().toggle();
  }
  if (onStage && route() === 'photos') {
    if (cmd === 'left') return getSlideshow().step(-1);
    if (cmd === 'right') return getSlideshow().step(1);
    if (cmd === 'ok') return getSlideshow().toggle();
  }
  if (['up', 'down', 'left', 'right'].includes(cmd)) { if (route() === 'player') getPlayer().poke(); return moveFocus(cmd); }
  if (cmd === 'ok') return active?.click();
  if (cmd === 'back') return back();
  if (cmd === 'home') return go('home');
  if (cmd === 'search') return openPalette();
  if (cmd === 'photos') return go('photos');
  if (cmd === 'modeprev') return cycleMode(-1);
  if (cmd === 'modenext') return cycleMode(1);
  // Play and seek go to whatever is playing: photos, the online player, or a local file.
  const online = hasEmbed() && route() !== 'player';
  if (cmd === 'playpause') return route() === 'photos' ? getSlideshow().toggle() : online ? toggleEmbed() : getPlayer().toggle();
  if (cmd === 'rew') return online && hasRemote() ? skipEmbed(-10) : getPlayer().skip(-10);
  if (cmd === 'ffw') return online && hasRemote() ? skipEmbed(30) : getPlayer().skip(30);
  if (cmd === 'dimmer') return dim(10);
  if (cmd === 'brighter') return dim(-10);
}

onRemote((cmd) => {
  if (route() === 'remote') return;
  remoteNavigation = true;
  try { command(cmd); } finally { remoteNavigation = false; }
});

document.addEventListener('keydown', (e) => {
  if (wake()) { e.preventDefault(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return openPalette(); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const el = document.activeElement;
  const typing = el?.matches('textarea, select, input:not([type="range"])');
  if (e.key === 'Escape') { if (document.querySelector('dialog')) return; if (typing) el.blur(); else back(); return; }
  if (typing) return;
  const arrow = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
  if (arrow) {
    if (el?.type === 'range' && (arrow === 'left' || arrow === 'right')) return;
    e.preventDefault();
    return command(arrow);
  }
  if (document.querySelector('dialog')) return;
  if (e.key === 'Backspace') return back();
  if (e.key === '/') { e.preventDefault(); return openPalette(); }
  if (/^[1-4]$/.test(e.key) && route() === 'home') return setMode(MODES[e.key - 1]);
  if (el?.classList.contains('stage') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return command('ok'); }
  if (route() === 'player' && e.key === ' ' && !el?.matches('button, a')) { e.preventDefault(); getPlayer().toggle(); }
  if (e.key === 'f' && route() === 'player') getPlayer().fullscreen();
  if (e.key === 'f' && route() === 'photos') getSlideshow().fullscreen();
});

// Standard gamepad layout (Xbox, PlayStation, MFi).
const PAD = { 0: 'ok', 1: 'back', 2: 'playpause', 3: 'search', 4: 'modeprev', 5: 'modenext', 9: 'home', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const held = {};
let polling = false;
function poll(now) {
  const pads = [...navigator.getGamepads()].filter(Boolean);
  if (!pads.length) { polling = false; return; }
  for (const [index, cmd] of Object.entries(PAD)) {
    const pad = pads[0];
    const stick = (cmd === 'left' && pad.axes[0] < -0.6) || (cmd === 'right' && pad.axes[0] > 0.6) || (cmd === 'up' && pad.axes[1] < -0.6) || (cmd === 'down' && pad.axes[1] > 0.6);
    const down = pad.buttons[index]?.pressed || stick;
    if (!down) delete held[index];
    else if (document.hasFocus() && (!held[index] || now > held[index])) {
      const repeat = Number(index) >= 12;
      held[index] = held[index] ? now + 150 : now + (repeat ? 450 : 1e9);
      command(cmd);
    }
  }
  requestAnimationFrame(poll);
}
window.addEventListener('gamepadconnected', () => {
  if (window.chrome?.webview) return; // the Windows app handles the controller itself
  toast('Controller connected. Y opens search.');
  if (!polling) { polling = true; requestAnimationFrame(poll); }
});

// ---------- idle clock (also protects the OLED panels from burn-in) ----------
let lastInput = Date.now();
let pointer = '';
function wake() {
  lastInput = Date.now();
  const was = !$('ambient').hidden;
  $('ambient').hidden = true;
  return was;
}
['pointerdown', 'wheel', 'touchstart'].forEach((t) => document.addEventListener(t, () => wake(), { passive: true }));
document.addEventListener('pointermove', (e) => { const p = `${e.clientX},${e.clientY}`; if (p !== pointer) { pointer = p; wake(); } });

let drift = 0;
setInterval(() => {
  updateClock();
  const idle = state.settings.idle;
  const ambient = $('ambient');
  if (idle && ambient.hidden && !isBusy() && route() !== 'remote' && !document.querySelector('dialog') && Date.now() - lastInput > idle * 60000) {
    ambient.hidden = false;
    updateClock();
  }
  if (!ambient.hidden && ++drift % 20 === 0) {
    $('ambient-box').style.left = `${8 + Math.random() * 50}%`;
    $('ambient-box').style.top = `${8 + Math.random() * 60}%`;
  }
}, 1000);

// ---------- start ----------
mountPlayer(() => go('media'));
// Only one thing makes sound at a time.
onEmbedStart(() => getPlayer().video.pause());
getPlayer().video.addEventListener('play', pauseEmbed);
applySettings();
updateClock();
timerTick();
render();
updateWeather();
setInterval(() => updateWeather(), 15 * 60000);
window.addEventListener('online', () => updateWeather(true));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
