import { state, save, replaceState, resetTiles, cleanUrl, nameFromUrl, uid, MODES, isWindows, isIOS } from './store.js';
import { h, button, toast, moveFocus, clockText, isBusy } from './ui.js';
import { getPlayer, getSlideshow } from './media.js';
import { workView, tick as timerTick } from './work.js';
import { weather, useMyLocation, searchCity } from './weather.js';
import { glassesView, remoteView, onRemote } from './glasses.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const MODE_NAMES = { movies: 'Movies', games: 'Games', work: 'Work', travel: 'Travel' };
const SECTIONS = { home: 'Home', player: 'Player', photos: 'Photos', desk: 'Notes & Timer', glasses: 'Glasses', settings: 'Settings' };
let editing = false;
let remoteNavigation = false;

const route = () => location.hash.slice(1) || 'home';
const go = (name) => { if (route() === name) render(); else location.hash = name; };

function applySettings() {
  const s = state.settings;
  const root = document.documentElement.style;
  root.setProperty('--scale', s.text);
  root.setProperty('--tile', s.tile);
  root.setProperty('--margin', s.margin);
  root.setProperty('--accent', s.accent);
  root.setProperty('--subscale', s.subscale);
  $('dim').style.opacity = s.dim / 100;
}

// ---------- header ----------
function renderChrome() {
  $('modes').replaceChildren(...MODES.map((m) => button(MODE_NAMES[m], () => { state.mode = m; editing = false; save(); go('home'); }, { 'aria-current': route() === 'home' && state.mode === m ? 'page' : 'false' })));
  $('dock').replaceChildren(...Object.entries(SECTIONS).map(([id, name]) => button(name, () => go(id), { 'aria-current': route() === id ? 'page' : 'false' })));
  const remote = route() === 'remote';
  $('top').hidden = remote;
  $('dock').hidden = remote;
}

function updateClock() {
  const now = new Date();
  $('clock').textContent = clockText(now, state.settings.hour12);
  if (!$('ambient').hidden) $('ambient-time').textContent = $('clock').textContent;
}

async function updateWeather(force) {
  const chip = $('weather');
  if (!state.location) { chip.textContent = 'Set location'; return; }
  const w = await weather(force);
  chip.textContent = w ? `${w.icon} ${w.temp}°` : 'Weather offline';
  chip.title = w ? `${state.location.name}: ${w.text}, feels ${w.feels}°, high ${w.high}°, low ${w.low}°${w.stale ? ' (saved)' : ''}` : '';
  $('ambient-info').textContent = w ? `${w.icon} ${w.temp}° ${w.text}` : '';
}
$('weather').addEventListener('click', () => {
  if (!state.location) return go('settings');
  updateWeather(true).then(() => toast($('weather').title || 'Weather is unavailable right now', 5000));
});

// ---------- home ----------
const hue = (name) => [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);

function tileElement(tile, i, list) {
  const useApp = isWindows && tile.win;
  const href = useApp ? tile.win : tile.url;
  const web = /^https?:/.test(href);
  const face = [h('b', { 'aria-hidden': 'true' }, [...tile.name][0]?.toUpperCase() || '?'), h('span', {}, tile.name)];
  const attrs = { class: 'btn tile', style: `--hue:${hue(tile.name)}` };
  if (!editing) {
    return h('div', { class: 'tile-wrap' }, h('a', {
      ...attrs, href, ...(web && { target: '_blank', rel: 'noopener noreferrer' }),
      // A command from the laptop remote cannot open new tabs, so use this window.
      onclick: (e) => { if (remoteNavigation && web) { e.preventDefault(); location.assign(href); } },
    }, ...face));
  }
  const move = (d) => () => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; save(); render(); };
  return h('div', { class: 'tile-wrap' },
    button(face, () => tileForm(tile), attrs),
    h('div', { class: 'tile-tools' },
      button('◀', move(-1), { 'aria-label': `Move ${tile.name} earlier` }),
      button('✕', () => { if (confirm(`Remove ${tile.name}?`)) { list.splice(i, 1); save(); render(); } }, { 'aria-label': `Remove ${tile.name}` }),
      button('▶', move(1), { 'aria-label': `Move ${tile.name} later` })));
}

function tileForm(tile) {
  const link = h('input', { value: tile?.url || '', placeholder: 'Paste a link, e.g. netflix.com', required: true, inputmode: 'url', autocapitalize: 'off', autocomplete: 'off' });
  const name = h('input', { value: tile?.name || '', placeholder: 'Optional', maxlength: 40 });
  const win = h('input', { value: tile?.win || '', placeholder: 'Optional, e.g. steam://open/bigpicture', autocapitalize: 'off', autocomplete: 'off' });
  view.replaceChildren(h('form', {
    class: 'card',
    onsubmit: (e) => {
      e.preventDefault();
      const url = cleanUrl(link.value);
      if (!url) return toast('That does not look like a link. Try something like youtube.com');
      const app = cleanUrl(win.value);
      if (win.value.trim() && !app) return toast('That app link type is not supported.');
      const next = { id: tile?.id || uid(), name: name.value.trim() || nameFromUrl(url), url, ...(app && { win: app }) };
      const list = state.tiles[state.mode];
      const at = list.findIndex((x) => x.id === tile?.id);
      if (at >= 0) list[at] = next; else list.push(next);
      save();
      render();
    },
  },
    h('h2', {}, tile ? `Edit ${tile.name}` : `Add to ${MODE_NAMES[state.mode]}`),
    h('label', { class: 'field' }, 'Link', link),
    h('label', { class: 'field' }, 'Name', name),
    h('label', { class: 'field' }, 'Open this app instead on Windows', win),
    h('div', { class: 'row' }, h('button', { type: 'submit', class: 'primary' }, 'Save'), button('Cancel', render))));
  link.focus();
}

function homeView() {
  const list = state.tiles[state.mode];
  const extras = {
    movies: [['Play a file', 'player'], ['Photos', 'photos']],
    games: [['Picture tests', 'glasses']],
    work: [['Notes, to-do & timer', 'desk']],
    travel: [['Offline files', 'player'], ['Photos', 'photos']],
  }[state.mode];
  return h('section', { class: `layout-${state.settings.layout}` },
    !state.welcomed && h('div', { class: 'card' },
      h('h2', {}, 'Welcome to Glasses Hub'),
      h('p', {}, 'For weather, allow your location or type a city. Everything stays on this device.'),
      h('div', { class: 'row' },
        button('Use my location', async () => { if (await useMyLocation()) { state.welcomed = true; save(); updateWeather(true); render(); } }, { class: 'primary' }),
        button('Type a city', () => { state.welcomed = true; save(); go('settings'); }),
        button('Not now', () => { state.welcomed = true; save(); render(); }))),
    h('div', { class: 'tiles' },
      list.map((tile, i) => tileElement(tile, i, list)),
      editing && h('div', { class: 'tile-wrap' }, button([h('b', {}, '+'), h('span', {}, 'Add a link')], () => tileForm(), { class: 'tile tile-add', style: '--hue:0' }))),
    h('div', { class: 'controls' },
      !editing && extras.map(([label, to]) => button(label, () => go(to))),
      h('span', { class: 'grow' }),
      button(editing ? 'Done editing' : 'Edit tiles', () => { editing = !editing; render(); }, { 'aria-pressed': String(editing) })));
}

// ---------- settings ----------
function settingsView() {
  const s = state.settings;
  const set = (key, value) => { s[key] = value; save(); applySettings(); };
  const slider = (key, label, min, max, step, show) => {
    const out = h('span', {}, show(s[key]));
    return h('label', { class: 'field' }, h('span', {}, `${label}: `, out),
      h('input', { type: 'range', min, max, step, value: s[key], oninput: (e) => { set(key, +e.target.value); out.textContent = show(s[key]); } }));
  };
  const select = (key, label, options, after) => h('label', { class: 'field' }, label,
    h('select', { onchange: (e) => { set(key, options.find(([v]) => String(v) === e.target.value)[0]); after?.(); } },
      options.map(([v, text]) => h('option', { value: v, selected: s[key] === v }, text))));
  const percent = (v) => `${Math.round(v * 100)}%`;

  const results = h('div', { class: 'row' });
  const city = h('input', { class: 'grow', placeholder: 'City name', 'aria-label': 'City name' });
  const picked = () => { updateWeather(true); render(); };

  const file = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async () => {
      try {
        const data = JSON.parse(await file.files[0].text());
        if (data?.app !== 'glasses-hub') throw new Error('not a backup');
        if (!confirm('Replace this device’s tiles, settings, notes and tasks with the backup?')) return;
        replaceState(data.data);
        applySettings();
        updateWeather(true);
        render();
        toast('Backup imported');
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

  return h('section', { class: 'cols' },
    h('div', { class: 'card' }, h('h3', {}, 'Look'),
      slider('text', 'Text size', 0.8, 1.8, 0.05, percent),
      slider('tile', 'Tile size', 0.7, 1.8, 0.05, percent),
      slider('margin', 'Edge margin', 0, 12, 1, (v) => `${v}%`),
      slider('dim', 'Night dimming', 0, 80, 5, (v) => `${v}%`),
      select('layout', 'Tile layout', [['grid', 'Grid'], ['row', 'Single row'], ['list', 'List']]),
      select('accent', 'Highlight colour', [['#ffd60a', 'Yellow'], ['#64d2ff', 'Blue'], ['#30d158', 'Green'], ['#ff9f0a', 'Orange'], ['#ffffff', 'White']]),
      select('idle', 'Drifting clock when idle', [[0, 'Off'], [2, 'After 2 minutes'], [5, 'After 5 minutes'], [15, 'After 15 minutes']])),
    h('div', { class: 'card' }, h('h3', {}, 'Clock and weather'),
      select('hour12', 'Clock', [[true, '12 hour'], [false, '24 hour']], updateClock),
      select('unit', 'Temperature', [['fahrenheit', 'Fahrenheit'], ['celsius', 'Celsius']], () => updateWeather(true)),
      h('p', {}, state.location ? `Location: ${state.location.name}` : 'No location set.'),
      h('div', { class: 'row' }, button('Use my location', async () => { if (await useMyLocation()) picked(); }),
        state.location && button('Forget location', () => { state.location = null; save(); picked(); })),
      h('form', { class: 'row', style: 'margin-top:.6rem', onsubmit: async (e) => {
        e.preventDefault();
        if (!city.value.trim()) return;
        const found = await searchCity(city.value.trim());
        results.replaceChildren(...(found.length ? found.map((r) => button(r.label, () => { r.choose(); picked(); })) : [h('p', {}, 'No matches.')]));
      } }, city, h('button', { type: 'submit' }, 'Search')),
      results,
      h('p', { class: 'muted' }, 'Weather data by Open-Meteo.com (CC BY 4.0).')),
    h('div', { class: 'card' }, h('h3', {}, 'Move to another device'),
      h('p', {}, 'Export a backup, send it to your other device (AirDrop, email, Drive), then import it there.'),
      h('div', { class: 'row' }, button('Export backup', exportBackup), button('Import backup', () => file.click())),
      h('p', { class: 'muted' }, 'The file includes your notes, tasks and saved location.'),
      button('Restore default tiles', () => { if (confirm('Replace all tiles with the defaults?')) { resetTiles(); toast('Default tiles restored'); } }),
      file));
}

// ---------- router ----------
const VIEWS = {
  home: homeView,
  player: () => getPlayer().root,
  photos: () => getSlideshow().root,
  desk: workView,
  glasses: glassesView,
  settings: settingsView,
  remote: remoteView,
};

function render() {
  const name = VIEWS[route()] ? route() : 'home';
  renderChrome();
  view.replaceChildren(VIEWS[name]());
}
window.addEventListener('hashchange', () => {
  editing = false;
  document.querySelector('.pattern')?.close();
  if (route() !== 'photos') getSlideshow().stop();
  render();
  view.scrollTop = 0;
  view.querySelector('a, button, [tabindex]')?.focus({ preventScroll: true });
});

// ---------- input: keyboard, gamepad, remote ----------
function back() {
  const overlay = document.querySelector('.pattern');
  if (overlay) return overlay.close();
  if (route() === 'player' && getPlayer().stage.classList.contains('full')) return getPlayer().fullscreen();
  if (route() === 'photos' && getSlideshow().stage.classList.contains('full')) return getSlideshow().fullscreen();
  if (editing) { editing = false; return render(); }
  if (route() !== 'home') go('home');
}

function cycleMode(d) {
  state.mode = MODES[(MODES.indexOf(state.mode) + d + MODES.length) % MODES.length];
  editing = false;
  save();
  go('home');
  view.querySelector('a, button')?.focus();
}

function command(cmd) {
  wake();
  const stage = document.activeElement?.classList.contains('stage') ? document.activeElement : document.querySelector('.stage.full');
  if (stage && route() === 'player') {
    if (cmd === 'left') return getPlayer().skip(-10);
    if (cmd === 'right') return getPlayer().skip(30);
    if (cmd === 'ok') return getPlayer().toggle();
  }
  if (stage && route() === 'photos') {
    if (cmd === 'left') return getSlideshow().step(-1);
    if (cmd === 'right') return getSlideshow().step(1);
    if (cmd === 'ok') return getSlideshow().toggle();
  }
  if (['up', 'down', 'left', 'right'].includes(cmd)) return moveFocus(cmd);
  if (cmd === 'ok') return document.activeElement?.click();
  if (cmd === 'back') return back();
  if (cmd === 'home') return go('home');
  if (cmd === 'photos') return go('photos');
  if (cmd === 'modeprev') return cycleMode(-1);
  if (cmd === 'modenext') return cycleMode(1);
  if (cmd === 'playpause') return route() === 'photos' ? getSlideshow().toggle() : getPlayer().toggle();
  if (cmd === 'rew') return getPlayer().skip(-10);
  if (cmd === 'ffw') return getPlayer().skip(30);
  if (cmd === 'dimmer' || cmd === 'brighter') {
    state.settings.dim = Math.min(80, Math.max(0, state.settings.dim + (cmd === 'dimmer' ? 10 : -10)));
    save();
    applySettings();
  }
}

onRemote((cmd) => {
  if (route() === 'remote') return;
  remoteNavigation = true;
  try { command(cmd); } finally { remoteNavigation = false; }
});

document.addEventListener('keydown', (e) => {
  if (wake()) { e.preventDefault(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const el = document.activeElement;
  const typing = el?.matches('textarea, select, input:not([type="range"]):not([type="checkbox"])');
  if (e.key === 'Escape') { if (typing) el.blur(); else back(); return; }
  if (typing) return;
  const arrow = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
  if (arrow) {
    if (el?.type === 'range' && (arrow === 'left' || arrow === 'right')) return;
    e.preventDefault();
    return command(arrow);
  }
  if (e.key === 'Backspace') return back();
  if (el?.classList.contains('stage') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return command('ok'); }
  if (route() === 'player' && e.key === ' ' && !el?.matches('button, a')) { e.preventDefault(); getPlayer().toggle(); }
  if (e.key === 'f' && route() === 'player') getPlayer().fullscreen();
  if (e.key === 'f' && route() === 'photos') getSlideshow().fullscreen();
});

// Standard gamepad layout (Xbox, PlayStation, MFi).
const PAD = { 0: 'ok', 1: 'back', 2: 'playpause', 4: 'modeprev', 5: 'modenext', 9: 'home', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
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
  toast('Controller connected');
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
  if (idle && ambient.hidden && !isBusy() && route() !== 'remote' && Date.now() - lastInput > idle * 60000) {
    ambient.hidden = false;
    updateClock();
  }
  if (!ambient.hidden && ++drift % 20 === 0) {
    $('ambient-box').style.left = `${8 + Math.random() * 50}%`;
    $('ambient-box').style.top = `${8 + Math.random() * 60}%`;
  }
}, 1000);

// ---------- start ----------
applySettings();
updateClock();
updateWeather();
setInterval(() => updateWeather(), 15 * 60000);
window.addEventListener('online', () => updateWeather(true));
timerTick();
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
